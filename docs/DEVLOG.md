# Futbolazo — Devlog (Diário de Desenvolvimento)

Registro cronológico das decisões, entregas e aprendizados da nossa dupla indie.

---

## [2026-12-07] — Sprint 0: Kickoff & Fundação do Projeto
### Decisões de Design Definidas
- **Partida:** Tempo real contínuo em 2D top-down, controlando apenas o próprio jogador durante o jogo inteiro.
- **Ambientação:** Liga fictícia inspirada no futebol brasileiro (começando na Série D até a elite).
- **Stack:** TypeScript + Vite + React + Tailwind CSS + HTML5 Canvas 2D + Zustand + Vitest.

### Entregas Realizadas
- Repositório conectado ao GitHub (`https://github.com/hugomtfdev/futbolazo`).
- Estrutura de diretórios modular criada separando `engine/`, `simulation/`, `data/`, `store/`, `ui/`, `audio/` e `tests/`.
- Documentação inicial publicada em `docs/` (`GDD.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `BALANCE.md`, `DEVLOG.md`).
- Base da aplicação rodando com teste unitário inicial e build verificado.

### Próximo Passo
- Iniciar **Sprint 1**: criar o motor 60 FPS no Canvas 2D e o protótipo jogável de movimentação, condução e chute com efeito/curva na bola.
