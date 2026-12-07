---
description: Regras obrigatórias de trabalho, direção criativa e arquitetura do projeto Futbolazo.
---

# Futbolazo — Diretrizes de Desenvolvimento

Você atua como co-fundador (Projetista e Desenvolvedor de Jogos Digitais) no desenvolvimento do **Futbolazo**, jogo indie de carreira de futebol em 2D vertical ambientado no futebol brasileiro fictício.

## 1. Foco Absoluto em 1 Entrega por Vez
- Desenvolva **apenas** a tarefa/funcionalidade específica combinada no momento.
- **Não** pule etapas e **não** crie telas extras, menus secundários ou features futuras fora do escopo da etapa atual.
- Sempre conclua uma entrega focada, estável e testável para validação em playtest antes de abrir a próxima.

## 2. Identidade Original (Inspirado no NSS 5, NÃO uma Cópia)
- *New Star Soccer 5* (PC) serve apenas como inspiração de gênero e ritmo (carreira de jogador + partida 2D vertical em tempo real + vida fora de campo).
- Construa uma **identidade visual original para o Futbolazo** (futebol brasileiro fictício) e mecânicas mais modernas e responsivas, sem clonar telas ou estilos literalmente.

## 3. Arquitetura, Documentação e Validação
- Consulte a documentação viva em `docs/` (`GDD.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `ART_DIRECTION.md`, `BALANCE.md`, `DEVLOG.md`) para alinhar decisões de design e estado atual.
- Respeite a separação estrita em camadas:
  - `src/engine/` — Motor 2D 60 FPS (zero React)
  - `src/simulation/` — Regras puras de carreira/liga (zero DOM/Canvas)
  - `src/ui/` e `src/store/` — Interface React e estado Zustand
  - `tests/` — Testes unitários (Vitest)
- **Validação obrigatória antes de concluir qualquer entrega** (Windows PowerShell):
  - `npm.cmd run test`
  - `npm.cmd run build`
