# Futbolazo — Roadmap de Desenvolvimento

> Acompanhamento vivo das sprints da nossa startup indie.  
> Legenda: `[x]` Concluído · `[~]` Em andamento · `[ ]` Planejado

---

## Sprint 0 — Fundação & Documentação *(Concluída)*
- [x] Inicializar repositório Git (`main`) e conectar ao GitHub
- [x] Configurar Vite + React + TypeScript + Tailwind CSS + Zustand + Vitest
- [x] Criar estrutura modular de pastas (`engine/`, `simulation/`, `data/`, `store/`, `ui/`, `audio/`, `tests/`)
- [x] Criar documentação viva (`GDD.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `BALANCE.md`, `DEVLOG.md`)
- [x] Validar build, testes automatizados e tela inicial de status no navegador

---

## Sprint 1 — O "Brinquedo" da Bola *(Concluída)*
*Objetivo: validar que movimentar o jogador, conduzir a bola, mirar e chutar com força/curva/altura é viciante.*
- [x] Motor de loop 60 FPS (*fixed timestep*) + câmera suave no Canvas 2D
- [x] Física 2.5D da bola (`x, y, z`, gravidade, quique, atrito na grama, curva/efeito Magnus)
- [x] Controle do jogador em tempo real (`WASD`, sprint + barra de stamina, condução da bola)
- [x] Mecânica de chute/passe com mouse (barra de força + controle de efeito/curva + indicador visual)
- [x] Campo completo com linhas, traves, rede reativa, área e goleiro básico com defesa
- [x] Arena de treino jogável (modos Livre, Falta c/ Barreira e Pênalti) + áudio procedural + testes unitários de física

---

## Sprint 1.5 — Direção de Arte Pixel Art & Campo Vertical *(Concluída)*
*Objetivo: estabelecer identidade visual autêntica (estilo NSS 5 / 16-bit) e migrar a partida para orientação vertical nativa antes da IA de 22 jogadores.*
- [x] Criar Guia de Direção de Arte (`docs/ART_DIRECTION.md`)
- [x] Migrar campo (`68m x 105m`), física de gol/traves e goleiro para orientação vertical (ataque para cima)
- [x] Criar motor de sprites Pixel Art 3/4 inclinado com troca dinâmica de paleta e animações frame a frame
- [x] Reescrever renderizador em buffer pixel-perfect (dia ensolarado, gramado texturizado, placas retrô e torcida pixelada animada)
- [x] Reformular Menu Principal e HUD da Arena em estilo esportivo retrô pixelado (removendo visual genérico de web app)
- [x] Atualizar testes unitários para eixo vertical e validar build

---

## Sprint 1.6 — Refinamento Visual Autêntico (Padrão NSS 5 PC) *(Concluída)*
*Objetivo: alinhar 100% da estética em campo e dos menus às referências reais do New Star Soccer 5 PC antes de entrarmos na Sprint 2 (partida 11v11).*
- [x] **Etapa 1 — Análise de Referências:** Desconstrução dos 14 prints reais do NSS 5 PC e atualização de `docs/ART_DIRECTION.md` (v2.0)
- [x] **Etapa 2 — Motor de Sprites & Animações 8 Direções (`characterSprites.ts` + `animator.ts`):**
  - Substituir sprites blocão 14x18 por sprites nítidos HD proporcionais ao campo amplo
  - Implementar **8 direções reais** (N, NE, L, SE, S, SO, O, NO) com sombra diagonal suave
  - Adicionar máquina de estados de animação: `idle`, `run` (6 frames fluidos), `kick`, `gk_ready` e `gk_dive`
  - Manter troca dinâmica de uniforme (camisa, calção, meião, pele, cabelo) para os clubes brasileiros
- [x] **Etapa 3 — Gramado Xadrez, Estádio Detalhado & Câmera Ampla (`arenaRenderer.ts` + `trainingArenaEngine.ts`):**
  - Migrar do buffer 8-bit `3x/4x` para renderização **HD nítida 1:1** com câmera ampla mostrando largura total do campo
  - Implementar gramado **xadrez verde-limão vivo** com manchas sutis de desgaste/terra, linhas finas brancas e marca d'água `FUTBOLAZO` atrás do gol
  - Adicionar bancos de reservas + área técnica tracejada na lateral esquerda, fotógrafos/gandulas atrás do gol, placas publicitárias e arquibancadas densas com corredores claros
  - Gol com **sombra diagonal realista** no gramado e rede fina branca retangular
  - HUD diegético em campo: **seta verde direcional** sob o atleta, **barra fina acima da cabeça**, **halo/estrela sob a bola** e **minimapa/radar** na lateral esquerda central
- [x] **Etapa 4 — UI Clássica de PC (Moldura de Estádio + Glossy Sports UI):**
  - Criar componente `StadiumFrame` (moldura aérea do estádio envolvendo os menus)
  - Substituir fonte `Press Start 2P` por tipografia esportiva condensada limpa (`Barlow Condensed` / `Inter`)
  - Criar fundo clássico de menu (céu azul hexagonal + nuvens + grama + bola) com painéis metálicos prata/grafite, barras verde-limão e estrelas douradas
  - Novo HUD da partida (placar TV compacto no canto superior esquerdo + controles discretos + overlay translúcido de resumo)
- [x] **Etapa 5 — Validação & Devlog:** Atualizar `docs/DEVLOG.md`, rodar testes Vitest, validar `tsc -b && vite build` e registrar commit da Sprint 1.6

---

## Sprint 1.7 — Identidade Visual Original 2.5D & Atletas Blender 3D→2D *(Concluída)*
*Objetivo: abandonar visuais genéricos e "bonecos de brinquedo", trazendo profundidade real aos dois gols, gramado HD detalhado e atletas com anatomia real.*
- [x] **Etapa A — Norte Estético:** Definição da estética 2D ortográfica semi-realista própria do Futbolazo com câmera aberta
- [x] **Etapa B — Dois Gols 2.5D (`goalRenderer.ts`):** Projeção ortográfica real para Gol Norte e Gol Sul, estacas traseiras, sombras solares ajustadas, estufamento localizado da rede e z-ordering real da bola
- [x] **Etapa C — Gramado HD & Estádio Brasileiro (`stadiumRenderer.ts`):** Bake em alta densidade (`24 px/m`), micro-fibras de grama, desgaste orgânico, cal texturizado, concreto, bancos 3D de acrílico, fotógrafos, placas e arquibancadas nos 4 lados
- [x] **Etapa D & D.2 — Atletas e Goleiro via Blender 5.3 + Mixamo (`render_sprites.py`, `render_goalkeeper.py`, `spriteAtlas.ts`):** Spritesheets 3D→2D com máscara RGB para clubes brasileiros, 8 direções + spritesheet dedicado do goleiro (sidestep lateral sem tremulação + mergulho em 5 frames)

---

## Sprint 2 — Vertical Slice da Partida em Tempo Real *(Concluída)*
*Objetivo: jogar uma partida completa controlando apenas o seu atleta.*
- [x] **2.1 — Base da Partida 11v11:** `MatchEngine` separado da Arena, 22 atletas em formação 4-4-2 com deslocamento por zona, dois goleiros reativos, relógio escalado 0'–90' (2×90s reais), placar, saída de bola, intervalo e botão "Partida Rápida" no menu
- [x] **2.2 — IA de companheiros com a bola:** domínio de bola livre, condução ao ataque, passes progressivos/chute e resposta ao pedido de passe (`Espaço` / Clique Esq. sem bola) com passe na corrida (*lead pass*) e anel diegético `PASSE!`
- [x] **2.3 — IA de adversários:** marcação por papel (1 pressão + 1 cobertura sem enxame), desarme justo, bote defensivo do usuário, interceptação de passes, transição ofensiva e finalização no Gol Sul
- [x] **2.4 — Bola parada e regras de campo:** laterais, escanteios e tiros de meta
- [x] **2.5 — HUD completo & Nota da Partida (0.0 a 10.0):** eventos (gols, assistências, passes, finalizações, erros) e resumo pós-jogo

---

## Sprint 2.6 — Overhaul de Gameplay (Base Física & IA 2.0) *(Concluída — evoluída para Sprint 2.7)*
*Objetivo: estabelecer física 2.5D, colisões, controles expressivos e primeira geração tática antes do overhaul completo da Sprint 2.7.*
- [x] **G1 — Física da Bola 2.0, Sub-stepping, Condução Real & Colisões:** Sub-stepping 4× contra *tunneling*, topspin/backspin, rede externa sólida, colisões corpo-a-corpo (22 atletas), desvios/bloqueios bola-corpo contínuos, proteção corporal e condução dinâmica com inércia de giro e primeiro toque real
- [x] **G2 — Controles Expressivos, Chutes/Passes, Drible & Bote Real:** Input buffering/chute de primeira, cabeceio aéreo, rasteiro vs colocado vs cavadinha (mantendo curva por Scroll/`Q`/`E`), passe carregável com assistência direcional, enfiada/lançamento alto, adiantada de drible e bote físico com impulso (*lunge*)
- [x] **G3 — IA dos 21 Jogadores 2.0:** Análise de linha de passe (bloqueio/lob/desafogo), movimentação ofensiva sem bola (facão, triangulação, *overlap*, área), marcação *jockey* coordenada, condução com desvio de obstáculos e finalização inteligente
- [x] **G4 — IA do Goleiro 2.0:** Previsão física real (com curva e altura), encaixe vs espalmada lateral, posse e reposição viva, saída 1v1 (*sweeper*) e hitbox de cápsula no mergulho

---

## Sprint 2.7 — Gameplay Arcade Definitiva, Animações 3D→2D & IA 3.0 Treinável *(Concluída)*
*Objetivo: elevar locomoção, animações, IA dos 21 atletas e goleiro ao nível arcade responsivo (referência de fluidez NSS 5 modernizada), sustentado por simulação headless e treinamento evolutivo/ML de parâmetros antes de abrir a Sprint 3.*
- [x] **M1 — Simulador Headless & Raio-X Tático (`F3`):** Extrair `MatchSimulation` pura (zero DOM/Canvas) do `MatchEngine`, criar runner headless IA vs IA (`npm run sim:ai`) com métricas futebolísticas (gols, passes, defesas, posse, aglomeração, score arcade) e overlay visual de debug (`F3`) em partida
- [x] **M2 — Locomoção Atlética, Drible Arcade & Controles (DNA NSS 5):** Condução física real para os 22 atletas (fim da bola-ímã na IA), rebalanceamento de velocidades/stamina IA vs usuário, inércia angular + histerese direcional (zero tremulação), marchas (`trote`/`corrida`/`sprint`/`jockey`), corte seco/finta, proteção corporal ativa, bote em pé vs carrinho, câmera *look-ahead* e ergonomia simplificada
- [x] **M3 — Pacote Completo de Animações 3D→2D (Blender + Mixamo):** Expandir `render_sprites.py` (`idle` animado, `jog`, `sprint`, `strafe`/`jockey`, `pass`/`kick`, `receive`, `header`, `standing tackle`, `slide tackle`, `trip`/`get_up`, `throw_in`) e `render_goalkeeper.py` (`run_sweeper`, `dive_low`, `dive_high`, `catch`, `smother`, `throw`, `drop_kick`) + máquina de estados completa em `animator.ts` e `spriteAtlas.ts`
- [x] **M4 — IA 3.0 dos 21 Jogadores (Percepção Espacial + Utility AI + Diretor Tático):** *Time-to-Intercept* (rasteiro e aéreo), *Space/Influence Map* 14×20, Diretor Tático de fases/papéis coordenados (cruzamentos, marcação na área, tabela 1-2 com o usuário) e Utility AI com *commitment*/histerese e personalidades por posição/atributos
- [x] **M5 — Goleiro 3.0 (Split-Step, Solver 2.5D, 1v1 Abafa & Saída Aérea):** Arco/bissetriz dinâmica, *split-step* pré-chute, reação humana parametrizável por atributo, solver analítico (`step_catch`, `dive_low`, `dive_high`, `smother_1v1`, `claim_cross`) e reposição rápida com a mão ou chutão
- [x] **M6 — Treinador Evolutivo da IA (Auto-Tuning + xPass/xG) & Fluxo Completo de Partida (G5)** *(fatiada em 2 entregas)*:
  - [x] **M6.1 — Treinador Evolutivo + xG/xPass + Presets:** `npm run ai:train` (`tools/ai-trainer/`, núcleo puro em `src/engine/sim/evolution.ts`) com portão de aceitação em hold-out, estimadores `xG`/`xPass` (`src/engine/ai/expectedGoals.ts`, `xG` na telemetria headless) e presets Série D → A × 5 estilos (`src/engine/ai/aiPresets.ts`)
  - [x] **M6.2 — Fluxo Completo de Partida (G5):** faltas com barreira real de 9.15m, pênaltis em partida (usuário e IA), kickoff autêntico (2 atletas no círculo + toque inicial + defensores fora de 9.15m) e *hitstop*/áudio procedural por tipo de impacto

---

## Sprint 2.8 — Evolução do Treinador da IA (Otimização Eficaz & Competitiva) *(Concluída)*
*Objetivo: tornar o treinamento evolutivo (`npm run ai:train`) competitivo (confronto direto), guiado por qualidade de decisão tática, mais rápido (multi-fidelidade + worker threads) e resistente a overfitting.*
- [x] **T1 — Partidas Assimétricas, Calibração de xG & Métricas de Decisão:** perfis separados (`homeAiProfile` vs `awayAiProfile`), confrontos pareados ida/volta (`runHeadlessMatchup`), `estimateShotXg` calibrado (`~1.37 xG/jogo` vs `1.33 gols/jogo`), passes progressivos, entradas no último terço, *turnovers*, `p90DeadlockSeconds` e `scoreStdDev`
- [x] **T2 — Função de Aptidão Composta (`trainerFitness.ts`):** 3 pilares sem platô plano (45% Competitivo + 35% Decisão Tática + 20% Saúde Arcade), penalidade de pior-caso (`p90DeadlockSeconds` e `scoreStdDev`), regularização L2, liga de 4 estilos (`buildLeagueOpponents`) e portão de aceitação no hold-out (`evaluateAcceptanceGate`)
- [x] **T3 — Otimizador Evolutivo v2 (`evolution.ts`):** `passPowerScale` integrado (15 genes), subconjuntos (`--subset=all|attack|defense|passing`), `evolveProfilesAsync` com avaliação multi-fidelidade (triagem rápida → confirmação completa), CRN rotativo, adaptação de passo 1/5 de Rechenberg, `hashProfile` e checkpoint/resume
- [x] **T4 — Paralelização (`worker_threads`), Cache, Checkpoint & Relatório (`tools/ai-trainer/`):** pool paralelo (`worker.mjs` + `workerPool.mjs`), cache de avaliação, `--resume`, modos `vs-base`/`league`/`mirror`, `--preset=<tier>:<style>` e relatório comparativo `Base vs Treinado` com diff de genes

---

## Sprint 3 — Loop de Carreira & Liga Brasileira Fictícia *(Concluída)*
*Objetivo: transformar a partida em um jogo de carreira contínuo.*
- [x] **3.1 — 16 Clubes da Série D + Motor Puro da Liga (`brazilianLeague.ts`, `leagueEngine.ts`):** banco completo de 16 clubes fictícios nacionais (OVR 47–57, uniformes, estilo tático e artilheiros), calendário turno/returno de 30 rodadas (240 jogos), simulador automático dos outros jogos da rodada, tabela pelos critérios brasileiros (Pts → V → SG → GP) e artilharia
- [x] **3.2 — Criação de Atleta, Modelo de Carreira & Persistência (`career.ts`, `gameStore.ts`, `CreatePlayerScreen.tsx`):** atleta de 16 anos (nome, camisa, posição `ATA`/`MEI`/`VOL`/`ZAG`, tom de pele, cabelo, prévia do uniforme, OVR inicial 46–49, escolha entre os 16 clubes da Série D) e persistência automática em `localStorage`
- [x] **3.3 — Hub Semanal, Tabela/Artilharia Reais & Treino de Atributos (`App.tsx`, `StadiumFrame.tsx`):** agenda do próximo jogo da rodada, tabela completa dos 16 clubes (com G4 destacado), resultados da rodada, artilharia, treinos semanais (2/semana com custo progressivo de energia), fisioterapia e pagamento de salários + bônus
- [x] **3.4 — Integração Partida 11v11 ↔ Carreira (`matchEngine.ts`, `QuickMatchScreen.tsx`):** uniformes reais dos dois clubes via máscara RGB (`buildClubKitPalette`), perfis táticos de IA por clube (`buildPresetProfile`), fôlego inicial da carreira, fechamento da rodada pós-apito com simulação automática dos outros 7 jogos e resumo de fim de temporada

---

## Sprint 4 — Vida Fora de Campo (DNA NSS 5) *(Concluída)*
*Objetivo: adicionar o tempero de RPG fora das quatro linhas.*
- [x] **4.1 — 5 Relacionamentos + Loja de Estilo de Vida e Equipamentos (`careerLife.ts`, `career.ts`, `StadiumFrame.tsx`, `App.tsx`):** 5 pilares (`Técnico`, `Companheiros`, `Torcida`, `Parceiro(a)`, `Patrocinador`) com impacto real em campo (`userPassPriorityBonus`), status no elenco e bônus por jogo + Loja (chuteiras equipáveis com bônus de atributos, recuperação e estilo de vida) + migração de saves antigos
- [x] **4.2 — Motor de Dilemas e Eventos Semanais (`dilemmas.ts`, `career.ts`, `App.tsx`):** catálogo brasileiro de dilemas semanais (coletiva, festa, treino extra, patrocinador, churrasco do elenco, escolinha, família, podcast) com 2–3 escolhas e impactos concretos em dinheiro, energia, fama, felicidade e relacionamentos
- [x] **4.3 — Jornal Esportivo Pós-Rodada (`newspaper.ts`, `NewspaperModal.tsx`):** edição dinâmica da *Gazeta da Bola* após cada rodada com manchete principal reagindo a hat-trick/gols/nota/vitória/derrota, destaque individual e giro da Série D (liderança, maior placar e artilharia)
- [x] **4.4 — Sistema Completo de Save/Load (`saveSystem.ts`, `SaveManagerModal.tsx`, `gameStore.ts`):** 3 slots de carreira com auto-save e resumo + Exportar/Importar JSON validado + migração automática do save único da Sprint 3 para o Slot 1

---

## Sprint 5 — Expansão & Polimento Web *(Em andamento)*
*Objetivo: expandir a carreira até a elite brasileira e polir a experiência Web (empacotamento desktop `.exe` adiado para depois).*
- [x] **5.1 — Pirâmide Completa de Divisões (Série D → C → B → A) & Transição de Temporada (`brazilianLeague.ts`, `leagueEngine.ts`, `career.ts`, `App.tsx`):** 64 clubes brasileiros fictícios (16 por divisão, OVR 47–90), G4 de acesso e Z4 de rebaixamento, escala real de IA por divisão (`buildPresetProfile(division, style)`), histórico/troféus e botão de avanço para nova temporada
- [x] **5.2 — Mercado de Transferências, Agentes & Negociação de Contratos (`transfers.ts`, `career.ts`, `gameStore.ts`, `TransferNegotiationModal.tsx`, `App.tsx`):** 4 empresários contratáveis (comissão + bônus de teto salarial + paciência), contrato detalhado (duração, bônus por gol pago na rodada, multa rescisória), propostas de clubes e renovações nas janelas/sondagem e negociação interativa de contraproposta com paciência da diretoria
- [x] **5.3 — Copa Nacional & Convocação para a Seleção (`cupAndNationalTeam.ts`, `career.ts`, `gameStore.ts`, `StadiumFrame.tsx`, `App.tsx`):** mata-mata de 16 clubes (Oitavas → Quartas → Semifinal → Final misturando Séries A–D, decisão por pênaltis em empate, premiações e troféu `Campeão Copa Nacional`) + convocações em Datas FIFA (Sub-20 e Seleção Brasileira Principal vestindo a amarelinha em campo contra seleções internacionais)
- [ ] **5.4 — Áudio Completo (Torcida, Apitos, Efeitos de UI) & Polimento Visual**
- [ ] *(Adiado)* Empacotamento Desktop Windows (`.exe`) via Tauri ou Electron
