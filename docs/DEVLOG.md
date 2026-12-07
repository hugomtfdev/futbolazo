# Futbolazo — Devlog (Diário de Desenvolvimento)

Registro cronológico das decisões, entregas e aprendizados da nossa dupla indie.

---

## [2026-12-07] — Sprint 1.5: Direção de Arte Pixel Art 16-bit & Campo Vertical
### Decisão Criativa
- Pivot visual aprovado antes da Sprint 2 para eliminar a estética genérica de web app e estabelecer a identidade autêntica do **Futbolazo**: **Pixel Art 16-bit Top-Down 3/4 inclinado**, **dia ensolarado vibrante** e **campo vertical nativo (`68m x 105m`)** atacando para o topo.

### Entregas Realizadas
- **Direção de Arte (`docs/ART_DIRECTION.md`):** Paleta oficial 16-bit ensolarada, regras de resolução pixel-perfect e padrões de UI esportiva retrô.
- **Orientação Vertical Nativa (`pitch.ts`, `ball.ts`, `goalkeeper.ts`, `trainingArenaEngine.ts`):** Campo `68m x 105m`, gol de ataque no topo (`y = 0`), goleiro deslocando/mergulhando no eixo horizontal (`X`) e modos Livre, Falta c/ Barreira e Pênalti reposicionados verticalmente.
- **Motor de Sprites Pixel Art 3/4 (`src/engine/renderer/pixelSprites.ts`):** Sprites desenhados pixel a pixel com troca dinâmica de uniforme, animações de corrida em 4 direções, mergulho do goleiro, bola pixelada girando em 4 frames e torcedores pixelados.
- **Renderizador Pixel-Perfect (`src/engine/renderer/arenaRenderer.ts`):** Buffer virtual de baixa resolução ampliado com `imageSmoothingEnabled = false`, gramado texturizado pré-renderizado, placas de publicidade retrô, bandeirinhas animadas, ordenação de profundidade `Y` e arquibancadas com torcida comemorando gols.
- **UI Retrô Esportiva (`index.html`, `src/index.css`, `src/ui/App.tsx`, `src/ui/screens/TrainingArenaScreen.tsx`):** Tipografia pixel (`Press Start 2P` + `Silkscreen`), painéis com borda sólida e sombra dura (zero blur/glassmorphism), prévia animada em pixel art no menu, placar retrô de TV esportiva, barra de fôlego em blocos e medidor visual de ponto de impacto da curva.
- **Testes:** 13 testes unitários atualizados e passando no eixo vertical.

### Próximo Passo
- Validar visual e sensação de jogo no playtest e iniciar **Sprint 2 — Vertical Slice da Partida em Tempo Real**.

---

## [2026-12-07] — Sprint 1: O "Brinquedo" da Bola (Arena de Treino 2D)
### Entregas Realizadas
- **Campo & Física 2.5D (`src/engine/match/pitch.ts`, `src/engine/physics/ball.ts`):** Dimensões oficiais FIFA (105m x 68m), gravidade, quique com restituição na grama, atrito, **efeito Magnus (curva)**, colisão circular nas traves e travessão, detecção de gol e confinamento na rede.
- **Controlador em Tempo Real (`src/engine/match/player.ts`):** Movimentação suave com aceleração/desaceleração (`WASD`/Setas), sprint com consumo/regeneração de stamina (`Shift`), domínio/condução da bola, passe rasteiro rápido (Clique Direito) e chute carregável com curva ajustável (`Q`/`E` ou Scroll do mouse).
- **IA do Goleiro & Barreira (`src/engine/ai/goalkeeper.ts`):** Posicionamento fechando ângulo, mergulho reativo em finalizações, defesa com rebote e barreira de 3 jogadores para cobranças de falta.
- **Renderizador 2D & Áudio Procedural (`src/engine/renderer/arenaRenderer.ts`, `src/audio/soundEngine.ts`):** Gramado listrado, sombras dinâmicas indicando altura da bola, arco de força, prévia pontilhada de curva, rede reativa, partículas, *screen-shake* e efeitos sonoros via Web Audio API.
- **Arena Jogável (`src/engine/match/trainingArenaEngine.ts`, `src/ui/screens/TrainingArenaScreen.tsx`):** 3 modos instantâneos (`[1]` Livre, `[2]` Falta com Barreira, `[3]` Pênalti) + HUD esportivo com placar, sequência de gols, velocímetro em km/h e medidor visual de ponto de impacto da curva.
- **Testes:** 12 testes unitários cobrindo matemática vetorial, física 2.5D da bola, jogador e defesa do goleiro.

### Próximo Passo
- Iniciar **Sprint 2 — Vertical Slice da Partida em Tempo Real**: partida completa com companheiros e adversários controlados por IA, pedido de passe, placar, relógio escalado (0'–90'), regras básicas e cálculo de nota de atuação (0.0 a 10.0).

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
