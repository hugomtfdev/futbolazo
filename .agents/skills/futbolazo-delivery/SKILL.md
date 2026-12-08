---
name: futbolazo-delivery
description: >-
  Standard end-to-end delivery workflow for Futbolazo sprints and slices:
  context recovery in a new chat, scoped planning, layered implementation,
  Vitest/Vite validation on Windows PowerShell, living docs update, playtest
  checklist, and explicit commit/push confirmation. Use whenever starting a new
  conversation, resuming a sprint, or delivering a feature slice.
---

# Futbolazo — Fluxo Padrão de Entrega (Vibe Coding Estruturado)

Use este runbook em toda nova conversa ou entrega de fatia do projeto.

## 1. Retomada Rápida de Contexto (Novo Chat)
1. Leia `docs/ROADMAP.md` e as primeiras 60 linhas de `docs/DEVLOG.md`.
2. Rode no PowerShell:
   ```powershell
   git status -s; git log -n 5 --oneline
   ```
3. Se houver alterações não commitadas de uma entrega anterior, avise o usuário e pergunte se deseja testar/commitar antes de abrir outra entrega.
4. Se o usuário pedir para avançar uma sprint inteira, proponha fatiar em entregas pequenas (1 funcionalidade testável por vez) antes de editar código.

## 2. Implementação Limpa em Camadas
- **Motor (`src/engine/`):** TypeScript estrito, loop 60 FPS (*fixed timestep*), zero React.
- **Simulação (`src/simulation/`):** Funções puras sem DOM/Canvas.
- **Interface (`src/ui/`, `src/store/`):** HUD leve e telas React consumindo snapshots do motor via callbacks ou Zustand.
- **Testes (`tests/`):** Toda nova regra de física, IA, formação ou simulação deve ganhar testes unitários em Vitest (sem usar APIs Node que quebrem `tsc -b` — para JSONs estáticos, importe diretamente via ES import).

## 3. Documentação Viva & Validação Obrigatória
1. Atualize `docs/ROADMAP.md` (marcando `[x]` na fatia entregue) e adicione entrada concisa no topo de `docs/DEVLOG.md`.
2. Execute no Windows PowerShell:
   ```powershell
   npm.cmd run test; if ($LASTEXITCODE -eq 0) { npm.cmd run build }
   ```
3. Só entregue ao usuário com **100% dos testes passando** e **`tsc -b && vite build` limpo**.

## 4. Fechamento, Playtest e Git
Ao concluir a entrega, apresente de forma objetiva:
1. **O que foi entregue** (com links clicáveis para os arquivos criados/alterados);
2. **Resultado da validação** (`X/X` testes e build limpo);
3. **Roteiro curto de playtest** (2 a 3 passos concretos para testar em `npm.cmd run dev`);
4. **Pergunta explícita de Git:** pergunte se está aprovado para fazer o **commit local** e se deseja também **enviar para `origin/main`** (ou deixar para o usuário enviar).
