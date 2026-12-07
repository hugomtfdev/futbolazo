# Mixamo FBX Input — Futbolazo (Etapa D)

Coloque aqui os arquivos `.fbx` gratuitos baixados em [mixamo.com](https://www.mixamo.com/):

1. `idle.fbx` — Animação **Idle** (ou *Soccer Idle*)
2. `run.fbx` — Animação **Running** (ou *Fast Run*) — **marque a caixinha `In Place`** antes de baixar!
3. `kick.fbx` — Animação **Soccer Penalty Kick** (ou *Soccer Pass*)
4. `gk_ready.fbx` *(opcional)* — Animação **Goalkeeper Idle** (se não colocar, o script usa `idle.fbx` com luvas)
5. `gk_dive.fbx` *(opcional)* — Animação **Goalkeeper Diving Save** (mergulho para a direita)

## Configurações obrigatórias no botão Download do Mixamo
- **Format:** `FBX Binary (.fbx)`
- **Frames per Second:** `30`
- **Skin:** `With Skin`
- **Keyframe Reduction:** `none`

Depois de salvar os arquivos nesta pasta, basta rodar na raiz do projeto (PowerShell):

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python tools/blender/render_sprites.py
```
