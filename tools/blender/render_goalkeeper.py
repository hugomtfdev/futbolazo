r"""
Futbolazo — Renderizador Dedicado do Goleiro (Blender 5.3 + Mixamo Soccer Game Pack)

Gera um spritesheet unificado de alta precisão para o goleiro com todas as animações
na mesma escala ortográfica (zero salto de tamanho ou tremulação entre estados):
  - idle           (4 frames — respiração/prontidão)
  - sidestep_right (6 frames — deslocamento lateral para direita)
  - sidestep_left  (6 frames — deslocamento lateral para esquerda)
  - dive_right     (5 frames — impulsão -> voo esticado -> aterrissagem à direita)
  - dive_left      (5 frames — impulsão -> voo esticado -> aterrissagem à esquerda)

Renderiza 2 linhas:
  - Row 0: 'S' (Goleiro no Gol Norte olhando para o Sul)
  - Row 1: 'N' (Goleiro no Gol Sul olhando para o Norte — pronto para Sprint 2 11v11)

Uso (Windows PowerShell):
  & "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python tools/blender/render_goalkeeper.py
"""

from __future__ import annotations

import json
import math
import sys
import tempfile
from pathlib import Path
from typing import Dict, List, Tuple

import bpy
import numpy as np
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent.parent
MIXAMO_DIR = SCRIPT_DIR / "mixamo"
OUT_DIR = REPO_ROOT / "public" / "assets" / "sprites"

# Reutiliza utilitários de iluminação, máscara de zonas e câmera do pipeline principal
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from render_sprites import (  # noqa: E402
    apply_material_mode,
    assign_football_zones,
    center_armature_xy_on_hips,
    clear_scene,
    configure_render,
    create_mask_materials,
    create_shading_material,
    render_to_numpy,
    save_numpy_png,
    setup_camera_and_lights,
)

GK_CELL_W = 144
GK_CELL_H = 112
GK_ORTHO_SCALE = 3.15

# 2 orientações de gol: S (Gol Norte) e N (Gol Sul)
GK_DIRECTIONS: List[Tuple[str, float]] = [
    ("S", 0.0),
    ("N", 180.0),
]

# Sequência curada M3 de ações do goleiro (44 frames x 2 direções S/N na mesma câmera 3.15m)
GK_ACTIONS: List[Tuple[str, str, List[int]]] = [
    ("idle", "goalkeeper idle.fbx", [10, 45, 80, 115]),
    ("sidestep_right", "goalkeeper sidestep.fbx", [1, 4, 7, 10, 13, 15]),
    ("sidestep_left", "goalkeeper sidestep (2).fbx", [1, 4, 6, 9, 12, 14]),
    ("dive_right", "goalkeeper diving save.fbx", [23, 28, 33, 37, 43]),
    ("dive_left", "goalkeeper diving save (2).fbx", [22, 27, 31, 35, 41]),
    ("run_forward", "jog forward.fbx", [2, 8, 14, 20]),
    ("catch", "goalkeeper catch (2).fbx", [6, 12, 18, 24]),
    ("smother", "goalkeeper body block.fbx", [18, 30, 44, 58]),
    ("throw", "goalkeeper overhand throw.fbx", [26, 42, 56]),
    ("drop_kick", "goalkeeper drop kick.fbx", [36, 54, 72]),
]


def import_base_ybot() -> Tuple[bpy.types.Object, List[bpy.types.Object]]:
    base_fbx = MIXAMO_DIR / "Y Bot.fbx"
    if not base_fbx.exists():
        raise FileNotFoundError(f"Modelo base Y Bot.fbx não encontrado em: {base_fbx}")

    bpy.ops.import_scene.fbx(filepath=str(base_fbx), automatic_bone_orientation=False)
    armature = None
    meshes: List[bpy.types.Object] = []
    for obj in bpy.context.scene.objects:
        if obj.type == "ARMATURE":
            armature = obj
        elif obj.type == "MESH":
            meshes.append(obj)

    if armature is None or not meshes:
        raise RuntimeError("Y Bot.fbx não contém rig/malha válidos.")

    bpy.context.view_layer.update()
    min_z = float("inf")
    max_z = float("-inf")
    for obj in meshes:
        for corner in obj.bound_box:
            w = obj.matrix_world @ Vector(corner)
            min_z = min(min_z, w.z)
            max_z = max(max_z, w.z)

    scale_factor = 1.80 / max(0.01, max_z - min_z)
    armature.scale = (
        armature.scale.x * scale_factor,
        armature.scale.y * scale_factor,
        armature.scale.z * scale_factor,
    )
    bpy.context.view_layer.update()

    min_z2 = float("inf")
    for obj in meshes:
        for corner in obj.bound_box:
            w = obj.matrix_world @ Vector(corner)
            min_z2 = min(min_z2, w.z)
    armature.location.z -= min_z2
    bpy.context.view_layer.update()

    return armature, meshes


def attach_fbx_action(base_arm: bpy.types.Object, anim_fbx: Path) -> bpy.types.Action:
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
    # Compatibilidade Blender 5.x layered action slots
    if hasattr(base_arm.animation_data, "action_slot") and getattr(action, "slots", None):
        if len(action.slots) > 0:
            base_arm.animation_data.action_slot = action.slots[0]

    for obj in new_objs:
        bpy.data.objects.remove(obj, do_unlink=True)

    return action


def main() -> None:
    missing = [fn for _, fn, _ in GK_ACTIONS if not (MIXAMO_DIR / fn).exists()]
    if missing:
        print("[Futbolazo GK] Faltam FBXs do Soccer Game Pack:", ", ".join(missing))
        sys.exit(2)

    total_cols = sum(len(frames) for _, _, frames in GK_ACTIONS)
    total_rows = len(GK_DIRECTIONS)
    sheet_w = total_cols * GK_CELL_W
    sheet_h = total_rows * GK_CELL_H

    shading_sheet = np.zeros((sheet_h, sheet_w, 4), dtype=np.float32)
    mask_sheet = np.zeros((sheet_h, sheet_w, 4), dtype=np.float32)

    actions_manifest: Dict[str, Dict[str, int]] = {}

    clear_scene()
    base_arm, meshes = import_base_ybot()
    shading_mat = create_shading_material()
    mask_mats = create_mask_materials()
    # Goleiro usa manga longa + luvas brancas
    poly_zones = assign_football_zones(base_arm, meshes, mask_mats, is_gk=True)
    setup_camera_and_lights(ortho_scale=GK_ORTHO_SCALE, center_z=0.90)

    with tempfile.TemporaryDirectory(prefix="futbolazo_gk_") as tmp:
        tmp_dir = Path(tmp)
        col_cursor = 0

        for action_name, filename, frames in GK_ACTIONS:
            anim_path = MIXAMO_DIR / filename
            attach_fbx_action(base_arm, anim_path)

            actions_manifest[action_name] = {
                "startCol": col_cursor,
                "frames": len(frames),
            }
            print(f"[Futbolazo GK] Renderizando '{action_name}' ({len(frames)} frames x 2 direções)...")

            for mode, target_sheet in (("shading", shading_sheet), ("mask", mask_sheet)):
                apply_material_mode(meshes, mode, shading_mat, mask_mats, poly_zones)
                configure_render(GK_CELL_W, GK_CELL_H, mode)

                for row_idx, (dir_name, angle_deg) in enumerate(GK_DIRECTIONS):
                    base_arm.rotation_mode = "XYZ"
                    base_arm.rotation_euler.z = math.radians(angle_deg)

                    for f_idx, frame_num in enumerate(frames):
                        bpy.context.scene.frame_set(frame_num)
                        center_armature_xy_on_hips(base_arm)

                        cell = render_to_numpy(
                            tmp_dir / f"gk_{action_name}_{mode}_{dir_name}_{f_idx}.png",
                            GK_CELL_W,
                            GK_CELL_H,
                        )
                        col = col_cursor + f_idx
                        y_bottom = (total_rows - 1 - row_idx) * GK_CELL_H
                        x_left = col * GK_CELL_W
                        target_sheet[
                            y_bottom : y_bottom + GK_CELL_H,
                            x_left : x_left + GK_CELL_W,
                            :,
                        ] = cell

            col_cursor += len(frames)

    save_numpy_png(shading_sheet, OUT_DIR / "gk_shading.png")
    save_numpy_png(mask_sheet, OUT_DIR / "gk_mask.png")

    gk_manifest = {
        "version": 2,
        "cellWidth": GK_CELL_W,
        "cellHeight": GK_CELL_H,
        "orthoScale": GK_ORTHO_SCALE,
        "directions": [d[0] for d in GK_DIRECTIONS],
        "actions": actions_manifest,
    }
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "gk_manifest.json").write_text(
        json.dumps(gk_manifest, indent=2),
        encoding="utf-8",
    )
    print(f"[Futbolazo GK] Spritesheet do goleiro gerado com sucesso em: {OUT_DIR}")


if __name__ == "__main__":
    main()
