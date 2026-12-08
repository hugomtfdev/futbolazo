---
name: blender-sprites-pipeline
description: >-
  Automated Blender 5.3 + Mixamo Soccer Game Pack 3D-to-2D spritesheet and RGB
  kit mask pipeline for Futbolazo. Use when adding new player or goalkeeper
  animations (e.g., tackle, header, throw-in, receive, scissor kick), tuning
  sprite framing/lighting, or regenerating PNG atlases in public/assets/sprites/.
---

# Futbolazo — Pipeline Blender 5.3 (3D → 2D + Máscara RGB)

Use este runbook sempre que precisar adicionar ou regenerar animações 3D→2D de atletas ou goleiros.

## 1. Ambiente & Caminhos
- **Blender CLI:** `C:\Program Files\Blender Foundation\Blender 5.3\blender.exe`
- **Engine disponível:** `BLENDER_EEVEE` (com `numpy` embutido, sem `PIL`; usar `bpy.data.images` + `numpy`).
- **Assets Mixamo locais (ignorados no Git):** `tools/blender/mixamo/` (contém `Y Bot.fbx` em T-Pose + animações do *Mixamo Soccer Game Pack*: `soccer tackle`, `header soccerball`, `throw in`, `receive soccerball`, `scissor kick`, `goalkeeper catch`, etc.).
- **Scripts existentes:**
  - `tools/blender/render_sprites.py` → gera `athlete_shading.png`, `athlete_mask.png` e `manifest.json` (8 direções `E, SE, S, SW, W, NW, N, NE`).
  - `tools/blender/render_goalkeeper.py` → gera `gk_shading.png`, `gk_mask.png` e `gk_manifest.json` (2 direções `S` e `N`, 26 frames: `idle 4f`, `sidestep 6f`, `dive 5f`).
- **Saída versionada:** `public/assets/sprites/`.

## 2. Regras Técnicas Críticas (Armadilhas Já Resolvidas)
1. **Compatibilidade Blender 5.x Action Slots:** ao anexar uma `Action` de um FBX de animação sobre `Y Bot.fbx`, sempre atribuir `base_arm.animation_data.action_slot = action.slots[0]` quando `action.slots` existir.
2. **Root Motion:** sempre chamar `center_armature_xy_on_hips(armature)` após `frame_set(frame)` para impedir que animações com deslocamento (chute, carrinho, mergulho) saiam do centro da célula.
3. **Máscara RGB limpa:** renderizar o passe `mask` com materiais `Emission` (strength `1.0`), `filter_size = 0.01`, `taa_render_samples = 1` e `view_transform = "Standard"`.
   - Legenda: `jersey=#ff0000`, `shorts=#00ff00`, `socks=#0000ff`, `boots=#ffff00`, `skin=#00ffff`, `hair=#ff00ff`, `gloves=#ffffff`.
4. **Orientação Gol Sul (`N`, 180°):** na linha `'N'` do goleiro, esquerda/direita locais invertem na tela; o mapeamento já é tratado em `mapGoalkeeperActionForFacing` no `arenaRenderer.ts`.
5. **Inspeção visual obrigatória:** após rodar o Blender, sempre abra os PNGs gerados com `read_file` para conferir enquadramento, direção e máscara antes de integrar no `spriteAtlas.ts`.

## 3. Comandos de Execução (Windows PowerShell)
```powershell
# Atletas de linha (8 direções)
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python tools/blender/render_sprites.py

# Goleiro dedicado (S e N)
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python tools/blender/render_goalkeeper.py
```

## 4. Integração & Validação
1. Atualize `src/engine/renderer/spriteAtlas.ts` e `tests/physics/spriteAtlas.test.ts` se adicionar novas ações ao manifest.
2. Rode `npm.cmd run test` e `npm.cmd run build`.
3. Nunca adicione arquivos `.fbx` ou `tools/blender/__pycache__/` ao Git.
