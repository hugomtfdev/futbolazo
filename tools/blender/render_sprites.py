r"""
Futbolazo — Pipeline Automatizado Blender 5.3 (3D -> 2D Spritesheets + Máscara RGB)

Uso (Windows PowerShell):
  & "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python tools/blender/render_sprites.py

Entrada esperada em tools/blender/mixamo/:
  - idle.fbx      (1 frame  — atleta parado/pronto)
  - run.fbx       (6 frames — ciclo de corrida atlética com "In Place" marcado)
  - kick.fbx      (3 frames — chute/passe)
  - gk_ready.fbx  (1 frame  — goleiro posicionado; opcional, usa idle se ausente)
  - gk_dive.fbx   (1 frame  — mergulho lateral do goleiro; opcional)

Saída gerada automaticamente em public/assets/sprites/:
  - athlete_shading.png   (iluminação 3D realista PBR em tons neutros)
  - athlete_mask.png      (máscara pura de zonas: camisa, calção, meião, chuteira, pele, cabelo)
  - gk_dive_shading.png   (se gk_dive.fbx existir)
  - gk_dive_mask.png      (se gk_dive.fbx existir)
  - manifest.json         (metadados do grid e ações para o motor 2D)
"""

from __future__ import annotations

import json
import math
import sys
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bpy
import numpy as np
from mathutils import Vector

# Caminhos relativos à raiz do repositório
SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
MIXAMO_DIR = SCRIPT_DIR / "mixamo"
OUT_DIR = REPO_ROOT / "public" / "assets" / "sprites"

# Resolução de cada célula do spritesheet (render supersampled para nitidez HD no campo)
CELL_W = 96
CELL_H = 112
ATHLETE_ORTHO_SCALE = 2.75
DIVE_W = 144
DIVE_H = 96

# 8 direções na mesma ordem canônica do src/engine/renderer/animator.ts
# Ângulos em graus ao redor do eixo Z (assumindo personagem inicialmente olhando para -Y = 'S')
DIRECTIONS: List[Tuple[str, float]] = [
    ("E", 90.0),
    ("SE", 45.0),
    ("S", 0.0),
    ("SW", -45.0),
    ("W", -90.0),
    ("NW", -135.0),
    ("N", 180.0),
    ("NE", 135.0),
]

# Sequência completa de ações M3 no sheet principal (44 colunas x 8 direções)
# (nome_acao, arquivo_fbx, lista_de_frames_curados)
ACTIONS_SPEC: List[Tuple[str, str, List[int]]] = [
    ("idle", "offensive idle.fbx", [10, 90, 175, 255]),
    ("jog", "jog forward.fbx", [1, 5, 9, 13, 17, 21]),
    ("run", "run.fbx", [1, 4, 7, 10, 13, 17]),
    ("jockey", "jog strafe left.fbx", [1, 6, 12, 17]),
    ("kick", "kick.fbx", [12, 17, 21]),
    ("pass", "kick soccerball.fbx", [4, 9, 14]),
    ("receive", "receive soccerball.fbx", [25, 48, 72]),
    ("header", "header soccerball.fbx", [14, 22, 30, 40]),
    ("tackle_stand", "soccer tackle (2).fbx", [12, 22, 34]),
    ("tackle_slide", "soccer tackle.fbx", [18, 28, 40, 54]),
    ("throw_in", "throw in.fbx", [24, 42, 58]),
    ("gk_ready", "gk_ready.fbx", [10]),
]

# Cores puras da máscara de regiões (RGB 0..1)
MASK_COLORS: Dict[str, Tuple[float, float, float]] = {
    "jersey": (1.0, 0.0, 0.0),   # Vermelho  -> Camisa
    "shorts": (0.0, 1.0, 0.0),   # Verde     -> Calção
    "socks": (0.0, 0.0, 1.0),    # Azul      -> Meião
    "boots": (1.0, 1.0, 0.0),    # Amarelo   -> Chuteira
    "skin": (0.0, 1.0, 1.0),     # Ciano     -> Pele (rosto, antebraço, joelho)
    "hair": (1.0, 0.0, 1.0),     # Magenta   -> Cabelo
    "gloves": (1.0, 1.0, 1.0),   # Branco    -> Luvas (goleiro)
}

ZONE_NAMES = list(MASK_COLORS.keys())


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def normalize_bone_name(name: str) -> str:
    return name.split(":")[-1].lower()


def create_shading_material() -> bpy.types.Material:
    mat = bpy.data.materials.new(name="Futbolazo_Shading")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.86, 0.86, 0.86, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.72
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.32
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def create_mask_materials() -> Dict[str, bpy.types.Material]:
    mats: Dict[str, bpy.types.Material] = {}
    for zone, rgb in MASK_COLORS.items():
        mat = bpy.data.materials.new(name=f"Mask_{zone}")
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        links = mat.node_tree.links
        nodes.clear()
        out = nodes.new("ShaderNodeOutputMaterial")
        em = nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
        em.inputs["Strength"].default_value = 1.0
        links.new(em.outputs["Emission"], out.inputs["Surface"])
        mats[zone] = mat
    return mats


def classify_vertex_zone(
    v_co: Vector,
    bone_name: str,
    bone_head: Optional[Vector],
    bone_tail: Optional[Vector],
    is_gk: bool,
) -> str:
    b = normalize_bone_name(bone_name)

    def along_bone() -> float:
        if bone_head is None or bone_tail is None:
            return 0.5
        seg = bone_tail - bone_head
        length_sq = seg.length_squared
        if length_sq < 1e-6:
            return 0.5
        return max(0.0, min(1.0, (v_co - bone_head).dot(seg) / length_sq))

    if "foot" in b or "toe" in b:
        return "boots"

    if "hand" in b or "finger" in b or "thumb" in b or "index" in b or "middle" in b or "ring" in b or "pinky" in b:
        return "gloves" if is_gk else "skin"

    if "forearm" in b:
        return "jersey" if (is_gk and along_bone() < 0.75) else "skin"

    if "arm" in b and "forearm" not in b:
        # Manga curta até ~52% do braço (goleiro usa manga longa!)
        return "jersey" if (is_gk or along_bone() < 0.52) else "skin"

    if "shoulder" in b or "spine" in b or "chest" in b:
        return "jersey"

    if "hips" in b or "pelvis" in b:
        return "shorts"

    if "upleg" in b or "thigh" in b:
        # Calção cobre ~68% da coxa; joelho descoberto mostra pele
        return "shorts" if along_bone() < 0.68 else "skin"

    if "leg" in b or "shin" in b or "calf" in b:
        # Topo do joelho mostra pele; resto da canela é meião
        return "skin" if along_bone() < 0.16 else "socks"

    if "neck" in b:
        return "skin"

    if "head" in b:
        if bone_head is not None and bone_tail is not None:
            t = along_bone()
            # Metade superior ou parte traseira (+Y no rest pose olhando -Y) = cabelo
            rel_y = v_co.y - bone_head.y
            if t > 0.42 or (t > 0.12 and rel_y > 0.015):
                return "hair"
        return "skin"

    return "jersey"


def assign_football_zones(
    armature: bpy.types.Object,
    meshes: List[bpy.types.Object],
    mask_mats: Dict[str, bpy.types.Material],
    is_gk: bool,
) -> Dict[bpy.types.Object, List[int]]:
    """
    Classifica automaticamente cada polígono dos meshes importados em zonas de uniforme
    usando os vertex groups (ossos Mixamo) e posição anatômica em Rest Pose.
    """
    arm_mat = armature.matrix_world
    bone_spans: Dict[str, Tuple[Vector, Vector]] = {}
    for bone in armature.data.bones:
        h = arm_mat @ bone.head_local
        t = arm_mat @ bone.tail_local
        bone_spans[bone.name] = (h, t)

    poly_zone_indices: Dict[bpy.types.Object, List[int]] = {}

    for obj in meshes:
        mesh = obj.data
        obj_mat = obj.matrix_world
        vg_names = {vg.index: vg.name for vg in obj.vertex_groups}

        # Determina a zona de cada vértice
        vert_zones: List[str] = []
        for v in mesh.vertices:
            best_bone = ""
            best_w = -1.0
            for g in v.groups:
                if g.weight > best_w and g.group in vg_names:
                    best_w = g.weight
                    best_bone = vg_names[g.group]

            world_co = obj_mat @ v.co
            head_co, tail_co = bone_spans.get(best_bone, (None, None))
            zone = classify_vertex_zone(world_co, best_bone, head_co, tail_co, is_gk)
            vert_zones.append(zone)

        # Configura os slots de material de máscara no objeto
        mesh.materials.clear()
        for z_name in ZONE_NAMES:
            mesh.materials.append(mask_mats[z_name])

        # Para cada polígono, escolhe a zona majoritária entre seus vértices
        z_indices: List[int] = []
        for poly in mesh.polygons:
            counts: Dict[str, int] = {}
            for vi in poly.vertices:
                z = vert_zones[vi]
                counts[z] = counts.get(z, 0) + 1
            best_zone = max(counts.items(), key=lambda kv: kv[1])[0]
            z_idx = ZONE_NAMES.index(best_zone)
            poly.material_index = z_idx
            z_indices.append(z_idx)

        poly_zone_indices[obj] = z_indices

    return poly_zone_indices


def apply_material_mode(
    meshes: List[bpy.types.Object],
    mode: str,
    shading_mat: bpy.types.Material,
    mask_mats: Dict[str, bpy.types.Material],
    poly_zone_indices: Dict[bpy.types.Object, List[int]],
) -> None:
    for obj in meshes:
        mesh = obj.data
        mesh.materials.clear()
        if mode == "shading":
            mesh.materials.append(shading_mat)
            for poly in mesh.polygons:
                poly.material_index = 0
        else:
            for z_name in ZONE_NAMES:
                mesh.materials.append(mask_mats[z_name])
            indices = poly_zone_indices[obj]
            for poly, idx in zip(mesh.polygons, indices):
                poly.material_index = idx


def setup_camera_and_lights(ortho_scale: float, center_z: float) -> Tuple[bpy.types.Object, bpy.types.Object]:
    scene = bpy.context.scene

    # Câmera ortográfica inclinada ~58° olhando para o Norte (coerente com PROJECTION_25D.Z_LIFT = 0.62)
    cam_data = bpy.data.cameras.new("FutbolazoCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ortho_scale
    cam_data.clip_start = 0.1
    cam_data.clip_end = 100.0
    cam_obj = bpy.data.objects.new("FutbolazoCam", cam_data)
    scene.collection.objects.link(cam_obj)

    cam_dist = 8.0
    tilt_rad = math.radians(58.0)
    cam_obj.location = (
        0.0,
        -cam_dist * math.cos(tilt_rad),
        center_z + cam_dist * math.sin(tilt_rad),
    )
    direction = Vector((0.0, 0.0, center_z)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj

    # Luz solar principal vindo de cima-esquerda-frente (coerente com sombra para baixo-direita!)
    sun_data = bpy.data.lights.new(name="SunKey", type="SUN")
    sun_data.energy = 3.2
    sun_data.angle = math.radians(4.0)
    sun_obj = bpy.data.objects.new("SunKey", sun_data)
    scene.collection.objects.link(sun_obj)
    sun_dir = Vector((0.62, -0.44, -1.0)).normalized()
    sun_obj.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()

    # Luz de preenchimento suave para manter detalhes visíveis nas sombras
    fill_data = bpy.data.lights.new(name="SkyFill", type="SUN")
    fill_data.energy = 1.05
    fill_obj = bpy.data.objects.new("SkyFill", fill_data)
    scene.collection.objects.link(fill_obj)
    fill_dir = Vector((-0.5, 0.4, -0.8)).normalized()
    fill_obj.rotation_euler = fill_dir.to_track_quat("-Z", "Y").to_euler()

    # Ambiente neutro claro
    world = bpy.data.worlds.new("FutbolazoWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.42, 0.44, 0.46, 1.0)
        bg.inputs["Strength"].default_value = 0.65

    return cam_obj, sun_obj


def configure_render(res_w: int, res_h: int, mode: str) -> None:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = res_w
    scene.render.resolution_y = res_h
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"

    if mode == "mask":
        # Máscara sem anti-aliasing borrado e sem distorção de curva tonal
        scene.render.filter_size = 0.01
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = 1
    else:
        scene.render.filter_size = 1.25
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = 8


def import_mixamo_fbx(fbx_path: Path) -> Tuple[bpy.types.Object, List[bpy.types.Object]]:
    bpy.ops.import_scene.fbx(filepath=str(fbx_path), automatic_bone_orientation=False)
    armature = None
    meshes: List[bpy.types.Object] = []
    for obj in bpy.context.scene.objects:
        if obj.type == "ARMATURE":
            armature = obj
        elif obj.type == "MESH":
            meshes.append(obj)

    if armature is None or not meshes:
        raise RuntimeError(f"FBX inválido ou sem rig/malha: {fbx_path}")

    # Normaliza altura do personagem para ~1.80m em mundo Blender e centraliza pés em Z=0
    bpy.context.view_layer.update()
    min_z = float("inf")
    max_z = float("-inf")
    for obj in meshes:
        for corner in obj.bound_box:
            w = obj.matrix_world @ Vector(corner)
            min_z = min(min_z, w.z)
            max_z = max(max_z, w.z)

    height = max(0.01, max_z - min_z)
    scale_factor = 1.80 / height
    armature.scale = (
        armature.scale.x * scale_factor,
        armature.scale.y * scale_factor,
        armature.scale.z * scale_factor,
    )
    bpy.context.view_layer.update()

    # Recomputa base Z após escala para encostar exatamente em Z = 0
    min_z2 = float("inf")
    for obj in meshes:
        for corner in obj.bound_box:
            w = obj.matrix_world @ Vector(corner)
            min_z2 = min(min_z2, w.z)
    armature.location.z -= min_z2
    bpy.context.view_layer.update()

    return armature, meshes


def get_action_frame_range(armature: bpy.types.Object) -> Tuple[int, int]:
    if armature.animation_data and armature.animation_data.action:
        r = armature.animation_data.action.frame_range
        start_f = int(round(r[0]))
        end_f = int(round(r[1]))
        if end_f > start_f:
            return start_f, end_f
    return 1, 24


def center_armature_xy_on_hips(armature: bpy.types.Object) -> None:
    """Mantém o centro do quadril em (X=0, Y=0) em qualquer frame com root motion."""
    armature.location.x = 0.0
    armature.location.y = 0.0
    bpy.context.view_layer.update()

    hips_bone = None
    for pb in armature.pose.bones:
        if "hips" in normalize_bone_name(pb.name):
            hips_bone = pb
            break

    if hips_bone is not None:
        hips_world = armature.matrix_world @ hips_bone.head
        armature.location.x -= hips_world.x
        armature.location.y -= hips_world.y
        bpy.context.view_layer.update()


def render_to_numpy(tmp_path: Path, width: int, height: int) -> np.ndarray:
    scene = bpy.context.scene
    scene.render.filepath = str(tmp_path)
    bpy.ops.render.render(write_still=True)

    img = bpy.data.images.load(str(tmp_path), check_existing=False)
    arr = np.empty(width * height * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    bpy.data.images.remove(img)
    return arr.reshape((height, width, 4))


def save_numpy_png(arr: np.ndarray, out_path: Path) -> None:
    height, width, _ = arr.shape
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img = bpy.data.images.new(name=out_path.stem, width=width, height=height, alpha=True)
    img.pixels.foreach_set(arr.astype(np.float32).ravel())
    img.filepath_raw = str(out_path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def attach_fbx_action(base_arm: bpy.types.Object, anim_fbx: Path) -> bpy.types.Action:
    """Importa apenas a Action de um FBX Mixamo e anexa ao rig base (compatível Blender 5.x)."""
    existing = set(bpy.context.scene.objects)
    bpy.ops.import_scene.fbx(filepath=str(anim_fbx), automatic_bone_orientation=False)
    new_objs = [o for o in bpy.context.scene.objects if o not in existing]
    anim_arm = next((o for o in new_objs if o.type == "ARMATURE"), None)
    if anim_arm is None or not anim_arm.animation_data or not anim_arm.animation_data.action:
        raise RuntimeError(f"Animação não encontrada em: {anim_fbx}")

    action = anim_arm.animation_data.action
    if base_arm.animation_data is None:
        base_arm.animation_data_create()
    base_arm.animation_data.action = action
    if hasattr(base_arm.animation_data, "action_slot") and getattr(action, "slots", None):
        if len(action.slots) > 0:
            base_arm.animation_data.action_slot = action.slots[0]

    for obj in new_objs:
        bpy.data.objects.remove(obj, do_unlink=True)

    return action


def build_main_spritesheets(tmp_dir: Path) -> Dict[str, object]:
    total_cols = sum(len(spec[2]) for spec in ACTIONS_SPEC)
    total_rows = len(DIRECTIONS)
    sheet_w = total_cols * CELL_W
    sheet_h = total_rows * CELL_H

    shading_sheet = np.zeros((sheet_h, sheet_w, 4), dtype=np.float32)
    mask_sheet = np.zeros((sheet_h, sheet_w, 4), dtype=np.float32)

    actions_manifest: Dict[str, Dict[str, int]] = {}
    col_cursor = 0

    base_ybot = MIXAMO_DIR / "Y Bot.fbx"
    if not base_ybot.exists():
        raise FileNotFoundError(f"Modelo base obrigatório não encontrado: {base_ybot}")

    clear_scene()
    base_arm, meshes = import_mixamo_fbx(base_ybot)
    shading_mat = create_shading_material()
    mask_mats = create_mask_materials()
    poly_zones_field = assign_football_zones(base_arm, meshes, mask_mats, is_gk=False)
    poly_zones_gk = assign_football_zones(base_arm, meshes, mask_mats, is_gk=True)
    setup_camera_and_lights(ortho_scale=ATHLETE_ORTHO_SCALE, center_z=0.90)

    for action_name, filename, frames in ACTIONS_SPEC:
        fbx_path = MIXAMO_DIR / filename
        if not fbx_path.exists():
            if action_name == "gk_ready" and (MIXAMO_DIR / "idle.fbx").exists():
                fbx_path = MIXAMO_DIR / "idle.fbx"
            else:
                raise FileNotFoundError(
                    f"Arquivo FBX obrigatório não encontrado: {fbx_path}"
                )

        poly_zones = poly_zones_gk if action_name == "gk_ready" else poly_zones_field
        attach_fbx_action(base_arm, fbx_path)
        num_frames = len(frames)

        actions_manifest[action_name] = {
            "startCol": col_cursor,
            "frames": num_frames,
        }

        print(f"[Futbolazo Blender] Renderizando ação '{action_name}' ({num_frames} frames x 8 direções)...")

        for mode, target_sheet in (("shading", shading_sheet), ("mask", mask_sheet)):
            apply_material_mode(meshes, mode, shading_mat, mask_mats, poly_zones)
            configure_render(CELL_W, CELL_H, mode)

            for row_idx, (dir_name, angle_deg) in enumerate(DIRECTIONS):
                base_arm.rotation_mode = "XYZ"
                base_arm.rotation_euler.z = math.radians(angle_deg)

                for f_idx, frame_num in enumerate(frames):
                    bpy.context.scene.frame_set(frame_num)
                    center_armature_xy_on_hips(base_arm)

                    cell = render_to_numpy(
                        tmp_dir / f"{action_name}_{mode}_{dir_name}_{f_idx}.png",
                        CELL_W,
                        CELL_H,
                    )

                    # Em Blender, y=0 fica embaixo; no Canvas 2D, row 0 fica no TOPO!
                    col = col_cursor + f_idx
                    y_bottom = (total_rows - 1 - row_idx) * CELL_H
                    x_left = col * CELL_W
                    target_sheet[y_bottom : y_bottom + CELL_H, x_left : x_left + CELL_W, :] = cell

        col_cursor += num_frames

    save_numpy_png(shading_sheet, OUT_DIR / "athlete_shading.png")
    save_numpy_png(mask_sheet, OUT_DIR / "athlete_mask.png")

    return {
        "cellWidth": CELL_W,
        "cellHeight": CELL_H,
        "orthoScale": ATHLETE_ORTHO_SCALE,
        "directions": [d[0] for d in DIRECTIONS],
        "actions": actions_manifest,
    }


def build_gk_dive_sheet(tmp_dir: Path) -> Optional[Dict[str, object]]:
    fbx_path = MIXAMO_DIR / "gk_dive.fbx"
    if not fbx_path.exists():
        print("[Futbolazo Blender] gk_dive.fbx não encontrado — pulando sheet de mergulho.")
        return None

    clear_scene()
    armature, meshes = import_mixamo_fbx(fbx_path)
    shading_mat = create_shading_material()
    mask_mats = create_mask_materials()
    poly_zones = assign_football_zones(armature, meshes, mask_mats, is_gk=True)
    setup_camera_and_lights(ortho_scale=3.15, center_z=0.95)

    f_start, f_end = get_action_frame_range(armature)
    # Pico do salto horizontal esticado no ar (~35% da animação gk_dive)
    dive_frame = int(round(f_start + (f_end - f_start) * 0.35))
    bpy.context.scene.frame_set(dive_frame)

    # Goleiro de frente para o sul ('S'), mergulhando para a direita (+X)
    armature.rotation_mode = "XYZ"
    armature.rotation_euler.z = 0.0
    center_armature_xy_on_hips(armature)

    for mode, out_name in (("shading", "gk_dive_shading.png"), ("mask", "gk_dive_mask.png")):
        apply_material_mode(meshes, mode, shading_mat, mask_mats, poly_zones)
        configure_render(DIVE_W, DIVE_H, mode)
        cell = render_to_numpy(tmp_dir / f"gk_dive_{mode}.png", DIVE_W, DIVE_H)
        save_numpy_png(cell, OUT_DIR / out_name)

    return {"width": DIVE_W, "height": DIVE_H}


def main() -> None:
    if not MIXAMO_DIR.exists():
        MIXAMO_DIR.mkdir(parents=True, exist_ok=True)

    required = ["idle.fbx", "run.fbx", "kick.fbx"]
    missing = [f for f in required if not (MIXAMO_DIR / f).exists()]
    if missing:
        print(
            "[Futbolazo Blender] Faltam arquivos FBX em tools/blender/mixamo/:",
            ", ".join(missing),
        )
        sys.exit(2)

    with tempfile.TemporaryDirectory(prefix="futbolazo_sprites_") as tmp:
        tmp_dir = Path(tmp)
        main_meta = build_main_spritesheets(tmp_dir)
        dive_meta = build_gk_dive_sheet(tmp_dir)

    manifest = {
        "version": 2,
        "athlete": main_meta,
        "gkDive": dive_meta,
        "maskLegend": {
            "jersey": "#ff0000",
            "shorts": "#00ff00",
            "socks": "#0000ff",
            "boots": "#ffff00",
            "skin": "#00ffff",
            "hair": "#ff00ff",
            "gloves": "#ffffff",
        },
    }
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"[Futbolazo Blender] Spritesheets gerados com sucesso em: {OUT_DIR}")


if __name__ == "__main__":
    main()
