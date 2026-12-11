# Futbolazo — Devlog (Diário de Desenvolvimento)

Registro cronológico das decisões, entregas e aprendizados da nossa dupla indie.

---

## [2026-12-11] — Sprint 5.3: Copa Nacional (Mata-Mata 16 Clubes) & Convocação para a Seleção Brasileira
### Entregas Realizadas
- **Motor Puro da Copa Nacional & Seleção (`src/simulation/cupAndNationalTeam.ts`):**
  - **Copa Nacional (16 clubes das Séries A–D):** chaveamento mata-mata completo (*Oitavas* na Rod. 5 → *Quartas* na Rod. 12 → *Semifinal* na Rod. 19 → *Grande Final* na Rod. 26), desempate automático por pênaltis, premiações progressivas (`R$ 600` → `R$ 6.000`), simulação dos demais confrontos (inclusive até a final caso o usuário seja eliminado) e troféu `Campeão Copa Nacional (ANO)`.
  - **Seleção Brasileira (Sub-20 & Principal):** elegibilidade por OVR, idade, fama, média e divisão; convocações automáticas nas Datas FIFA (Rodadas 10 e 22) contra 6 seleções internacionais fictícias com uniformes e estilos próprios (*Albiceleste*, *Celeste Oriental*, *Cafetera*, *La Roja Andina*, *Fúria Ibérica* e *Squadra Azzurra*).
- **Integração Carreira, Store & Partidas 11v11 (`src/simulation/career.ts`, `src/store/gameStore.ts`, `src/ui/App.tsx`, `src/ui/components/StadiumFrame.tsx`):**
  - Novas telas `cup_match` e `national_match` reutilizando o motor 11v11 (`QuickMatchScreen`) com escala real da IA da divisão do adversário na Copa e uniforme oficial da Seleção Brasileira (amarelinha `#facc15` + calção azul `#1d4ed8`) nas convocações.
  - Nova aba **Copa** no dock inferior (com badge dourado de pendências) + banner clicável no Hub Semanal + migração automática de saves antigos em `normalizeCareerState`.
- **Validação (`tests/simulation/cupAndNationalTeam.test.ts`):** **29/29 suítes, 159/159 testes passando** e `tsc -b && vite build` limpo.

---

## [2026-12-11] — Sprint 5.2: Mercado de Transferências, Agentes & Negociação de Contratos
### Entregas Realizadas
- **Motor Puro de Mercado & Negociação (`src/simulation/transfers.ts`):**
  - **4 Empresários Contratáveis (`AGENTS_CATALOG`):** *Sem Empresário* (`0%`), *Zé Roberto* (`R$ 800`, `5%`, `+8%` teto, `+1` paciência), *Carla Mendes* (`R$ 4.500`, `8%`, `+16%` teto, `+2` paciência, OVR 56+/Fama 28+) e *Dr. Ricardo Silva* (`R$ 15.000`, `10%`, `+25%` teto, `+2` paciência, OVR 68+/Fama 52+, acesso direto à Série A).
  - **Propostas & Renovação (`generateTransferOffers`):** geração determinística de 2–4 propostas de clubes compatíveis (incluindo divisões acima conforme OVR/fama/agente) + renovação do clube atual no fim da temporada ou último ano de contrato.
  - **Contraproposta Interativa (`evaluateCounterOffer`):** avalia salário semanal, bônus por gol, luvas e duração frente ao teto secreto do clube + paciência da diretoria (aceita dentro do teto, contra-oferta intermediária com `-1` paciência ou encerra em pedida abusiva).
- **Integração Carreira, Store & Saves (`src/simulation/career.ts`, `src/store/gameStore.ts`):**
  - Adicionados `agentId`, `contract` (`seasonsRemaining`, `goalBonus`, `signingBonus`, `releaseClause`), `transferOffers` e `marketScoutUsedWeek` com migração automática de saves antigos em `normalizeCareerState`.
  - Bônus por gol do contrato somado ao pagamento de cada partida em `completeCareerMatch`; propostas geradas automaticamente na Rodada 15 (janela de meio de temporada) e no encerramento da temporada; assinatura de transferência imediata (mesma divisão ou salto de divisão) e renovação no clube atual.
- **UI em Tela Cheia (`src/ui/components/StadiumFrame.tsx`, `src/ui/components/TransferNegotiationModal.tsx`, `src/ui/App.tsx`):**
  - Nova aba **Mercado** no dock inferior (com badge de propostas ativas), exibindo contrato atual, catálogo de empresários, sondagem ativa e modal interativo de negociação com barra de paciência e cálculo de luvas líquidas pós-comissão.
- **Validação (`tests/simulation/transfers.test.ts`):** **28/28 suítes, 154/154 testes passando** e `tsc -b && vite build` limpo.

---

## [2026-12-11] — Sprint 5.1: Pirâmide Completa (Série D → C → B → A) & Transição de Temporada
### Entregas Realizadas
- **64 Clubes Brasileiros Fictícios (`src/data/brazilianLeague.ts`):**
  - Adicionados 48 novos clubes nas Séries **C (`OVR 58–67`)**, **B (`OVR 68–77`)** e **A (`OVR 78–90`)**, totalizando `ALL_CLUBS` com 64 clubes únicos (IDs, siglas, uniformes, estádios, estilos táticos e 3 artilheiros cada) + `DIVISION_META` com salários-base por divisão (`R$ 450` → `R$ 1.100` → `R$ 2.800` → `R$ 6.500`).
- **Acesso, Rebaixamento & Nova Temporada (`src/simulation/leagueEngine.ts`, `src/simulation/career.ts`, `src/store/gameStore.ts`):**
  - `LeagueSeasonState` agora carrega `division: 'D' | 'C' | 'B' | 'A'` e `clubIds` dinâmicos (`getSeasonClubs`, `buildDivisionRosterWithClub`, `computeSeasonOutcome`).
  - `startNextSeason` envelhece o atleta `+1 ano`, aplica promoção (G4) ou rebaixamento (Z4), registra troféus (`Campeão Série X`) e histórico de temporadas (`careerHistory`), reajusta salário pela nova divisão e gera o novo calendário de 30 rodadas.
- **Integração IA & UI (`src/ui/App.tsx`, `src/simulation/newspaper.ts`, `src/simulation/saveSystem.ts`, `src/ui/components/SaveManagerModal.tsx`):**
  - Partidas oficiais escalam a dificuldade real da IA conforme a divisão atual (`buildPresetProfile(season.division, style)`).
  - Tabela destaca **G4** (verde) e **Z4** (vermelho) conforme a divisão; Hub exibe troféus, nome dinâmico da divisão e botão **"INICIAR 2027 (SÉRIE X)"** no fim da temporada.
- **Validação (`tests/simulation/pyramid.test.ts`):** **27/27 suítes, 149/149 testes passando** e `tsc -b && vite build` limpo.

---

## [2026-12-11] — Sprint 4.2–4.4: Dilemas Semanais, Jornal "Gazeta da Bola" & Save/Load em 3 Slots + JSON
### Entregas Realizadas
- **Motor de Dilemas Semanais (`src/simulation/dilemmas.ts`, `src/simulation/career.ts`, `src/ui/App.tsx`):**
  - Catálogo com 8 dilemas brasileiros (zona mista, festa na véspera, treino extra de faltas, campanha do patrocinador, churrasco do elenco, escolinha do bairro, aniversário em família e podcast esportivo), seleção determinística sem repetição consecutiva e resolução com efeitos reais em dinheiro, energia, fama, felicidade e nos 5 relacionamentos.
- **Jornal Esportivo Pós-Rodada (`src/simulation/newspaper.ts`, `src/ui/components/NewspaperModal.tsx`):**
  - Geração automática da edição da *Gazeta da Bola* ao encerrar cada rodada (aberta automaticamente no pós-jogo e reabrível pelo botão `Jornal`), com manchete principal reativa (hat-trick, show em campo, vitória, empate ou tropeço), destaque do atleta e giro real da Série D.
- **Sistema Completo de Save/Load (`src/simulation/saveSystem.ts`, `src/ui/components/SaveManagerModal.tsx`, `src/store/gameStore.ts`, `src/ui/screens/CreatePlayerScreen.tsx`):**
  - **3 slots de carreira** (`Slot 1`, `Slot 2`, `Slot 3`) com resumo (nome, clube, temporada, rodada, OVR, saldo), auto-save no slot ativo, migração automática do save único da Sprint 3 para o Slot 1 e **Exportar / Importar JSON** validado.
- **Validação (`tests/simulation/careerLife.test.ts`):** **26/26 suítes, 146/146 testes passando** e `tsc -b && vite build` limpo.

### Marco Concluído
- **Sprint 4 — Vida Fora de Campo (DNA NSS 5) 100% concluída!** Próxima fronteira: **Sprint 5 — Expansão, Polimento & Build Desktop PC**.

---

## [2026-12-11] — Sprint 4.1: 5 Relacionamentos & Loja de Estilo de Vida e Equipamentos
### Entregas Realizadas
- **5 Relacionamentos (`src/simulation/careerLife.ts`, `src/simulation/career.ts`):**
  - Pilares `Técnico` (define status `Reserva`/`Titular`/`Capitão`), `Companheiros` (escala `userPassPriorityBonus` na IA 3.0 em campo), `Torcida` (fama/moral), `Parceiro(a)` (felicidade) e `Patrocinador` (bônus em R$ pago a cada partida oficial).
  - Atualização automática pós-partida conforme nota, gols, assistências e resultado + 2 ações sociais semanais no Hub (`Relações`).
- **Loja de Estilo de Vida & Equipamentos (`careerLife.ts`, `src/store/gameStore.ts`, `src/ui/App.tsx`, `src/ui/components/StadiumFrame.tsx`):**
  - Desbloqueadas as abas **Relações** e **Loja** no `StadiumFrame`.
  - Catálogo com chuteiras (bônus reais somados aos atributos em campo via `getEffectiveMatchSkills`), consumíveis de energia e itens de estilo de vida/luxo + `normalizeCareerState` para migrar saves antigos da Sprint 3 sem perda.
- **Validação (`tests/simulation/careerLife.test.ts`):** **26/26 suítes, 143/143 testes passando** e `tsc -b && vite build` limpo.

---

## [2026-12-11] — Arena de Treino: Atleta de Teste OVR 99 (Exclusivo para Testes)
### Entregas Realizadas
- **Atleta Maximizado na Arena (`src/engine/match/player.ts`, `src/engine/renderer/characterSprites.ts`, `src/engine/match/trainingArenaEngine.ts`, `src/ui/screens/TrainingArenaScreen.tsx`):**
  - Exportado `MAXED_TEST_PLAYER_SKILLS` (`99` em `pace`, `curve`, `passing`, `shooting`, `dribbling`) e conectada também a escala de `dribbling` na velocidade de condução e giro.
  - Adicionado botão **`Teste OVR 99 (T)`** e atalho **`T`** exclusivos da Arena de Treino: equipa o uniforme especial preto/dourado `#99` (`KIT_TEST_PLAYER_99`), aplica atributos em `99` com fôlego infinito e exibe os atributos ativos ao vivo sob o placar (sem afetar a Carreira nem a Partida Rápida).
- **Validação (`tests/match/gameplayPolish.test.ts`):** **25/25 suítes, 139/139 testes passando** e `tsc -b && vite build` limpo.

---

## [2026-12-11] — Refinamento de Gameplay: Física Orgânica da Bola, Bola 2.5D Personalizável, Chute Colocado FIFA/PES & Barra Ágil
### Entregas Realizadas
- **Física Orgânica de Rolamento & Passes Naturais (`src/engine/physics/ball.ts`, `src/engine/match/player.ts`, `src/engine/ai/spatialAnalysis.ts`):**
  - Reduzido `GROUND_DRAG` de `1.55` → **`0.78`** e adicionada resistência linear suave de rolamento (`GROUND_ROLL_FRICTION = 0.55 m/s²` abaixo de `6 m/s`, `STOP_SPEED_THRESHOLD = 0.06`), eliminando a sensação de "disco de hóquei" que parava bruscamente na grama.
  - Recalibradas as velocidades de passes do usuário (`11.5–23.5 m/s`) e da IA (`10.5–23.5 m/s` rasteiro, `12.0–24.5 m/s` aéreo), deixando a bola viajar em ritmo futebolístico natural e dominável.
- **Visual 2.5D da Bola & Personalização (`src/engine/renderer/arenaRenderer.ts`, `src/store/gameStore.ts`, `src/ui/App.tsx`):**
  - `drawBall` reescrito com tamanho ideal (`baseRadius = 0.36`), sombreamento radial esférico 3D, pentágonos rolando na direção real da velocidade e **4 estilos personalizáveis** (*Clássica BR*, *Neon Pro*, *Copa Ouro*, *Retrô Laranja*) selecionáveis no Hub e persistidos em `localStorage`.
- **Chute Colocado FIFA/PES, Barra Ágil & Atributos em Campo (`src/engine/match/player.ts`, `src/engine/match/matchEngine.ts`, `src/ui/screens/QuickMatchScreen.tsx`):**
  - Removido o controle manual de curva estilo "sinuca" (`Q`/`E`/Scroll + bolinha vermelha) do HUD em bola rolando — mantendo o `BallImpactPicker` intacto em **Faltas e Pênaltis**.
  - Novo controle em bola rolando: **Clique Esq.** (Chute Normal), **`Q` + Clique Esq.** (**Chute Colocado** com curva automática para o 2º pau escalada pelo atributo `Categoria/Curva`) e **`E` + Clique Esq.** (**Cavadinha**).
  - Barra de força ~2× mais responsiva (`MAX_CHARGE_TIME: 0.95s → 0.48s`, `MAX_PASS_CHARGE_TIME: 0.65s → 0.38s`) e atributos reais da carreira (`pace`, `curve`, `passing`, `shooting`, `dribbling`) conectados à física em campo.
- **Validação (`tests/match/gameplayPolish.test.ts`, `tests/match/ai3M4.test.ts`):** **25/25 suítes, 138/138 testes passando**, `tsc -b && vite build` limpo e `npm run sim:ai -- --matches=10 --seed=1000` com **zero alertas** (`88/100`, `1.7` gols/jogo, `67.4%` Save Rate, `1.60s` posse média, **`0s` parada/jogo**).

---

## [2026-12-11] — Sprint 3.2–3.4: Criação de Atleta, Hub Semanal, Treino & Partidas Oficiais da Carreira
### Entregas Realizadas
- **Modelo Puro de Carreira & Persistência (`src/simulation/career.ts`, `src/store/gameStore.ts`):**
  - Criado o núcleo puro da carreira (zero DOM/Canvas): atleta de 16 anos com posição (`ATA`/`MEI`/`VOL`/`ZAG`), aparência (tom de pele, cabelo, número), 7 atributos (OVR inicial `46–49` conforme `BALANCE.md`), valor de mercado dinâmico, fama, felicidade, saldo em R$ e salário semanal (`R$ 450`).
  - Curva progressiva de treino semanal (`MAX_TRAININGS_PER_WEEK = 2`), sessão de fisioterapia (`+25%` energia por `R$ 200`) e `completeCareerMatch` integrando placar/gols/assistências/nota, simulação automática dos outros 7 jogos da rodada, artilharia e pagamento de salário + bônus.
  - Estado conectado ao `useGameStore` com persistência automática em `localStorage`.
- **Tela Criar Atleta & Hub Semanal (`src/ui/screens/CreatePlayerScreen.tsx`, `src/ui/App.tsx`, `src/ui/components/StadiumFrame.tsx`):**
  - Fluxo completo dentro do `StadiumFrame`: criação de atleta com prévia do uniforme e escolha entre os 16 clubes da Série D; Hub Semanal vivo com agenda da próxima rodada, resumo pós-jogo, tabela completa de 16 clubes (com G4 destacado), resultados da rodada, artilharia e aba de treinos semanais.
- **Integração 11v11 ↔ Carreira (`src/engine/match/matchEngine.ts`, `src/ui/screens/QuickMatchScreen.tsx`):**
  - `MatchEngine` agora aceita `MatchEngineConfig` com `homeClub`/`awayClub`, uniformes reais via máscara RGB (`buildClubKitPalette`), perfis de IA tática por clube (`buildPresetProfile('D', style)`), número da camisa e fôlego inicial da semana.
  - Overlay de apito final em modo carreira fecha a rodada oficialmente (`Finalizar Rodada & Receber Salário`), atualizando tabela, artilharia e avançando para a próxima semana (até o encerramento das 30 rodadas).
- **Validação (`tests/simulation/career.test.ts`):** **25/25 suítes, 137/137 testes passando** e `tsc -b && vite build` limpo.

### Marco Concluído
- **Sprint 3 — Loop de Carreira & Liga Brasileira Fictícia 100% concluída!** Próxima fronteira: **Sprint 4 — Vida Fora de Campo (DNA NSS 5)**.

---

## [2026-12-11] — Sprint 3.1: 16 Clubes Brasileiros (Série D) & Motor Puro da Liga
### Entregas Realizadas
- **Banco de 16 Clubes da Série D (`src/data/brazilianLeague.ts`):**
  - Expandido para `SERIES_D_CLUBS` com 16 clubes fictícios representativos das 5 regiões do Brasil (`OVR 47–57`), cada um com cores de camisa/calção/meião, estádio, estilo tático da IA (`balanced`/`possession`/`counter`/`direct`/`press`) e 3 artilheiros base (mantendo `SERIES_D_PREVIEW_CLUBS` retrocompatível).
- **Motor Puro da Liga (`src/simulation/leagueEngine.ts`):**
  - Zero DOM/Canvas: `generateRoundRobinSchedule` (método de Berger determinístico: 30 rodadas × 8 jogos = 240 partidas, turno e returno com inversão de mando), `simulateAiFixture` (Poisson ponderado por OVR, mando de campo e estilo + artilheiros/minutos), `recordMatchResult`, `simulateRemainingRoundFixtures` (avanço automático de rodada/fim de temporada), `computeStandings` (critérios oficiais brasileiros: Pontos → Vitórias → Saldo → Gols Pró + sequência dos últimos 5 jogos) e `computeTopScorers`.
- **Validação (`tests/simulation/leagueEngine.test.ts`):** 5 novos testes cobrindo integridade dos 16 clubes, calendário completo de 240 jogos, simulação de temporada inteira (30 rodadas), critérios de desempate e registro de partida do usuário + artilharia (**24/24 suítes, 134/134 testes passando**, `tsc -b && vite build` limpo).

---

## [2026-12-10] — Sprint 2.8 (Polimento): Carrinhos & Agressividade Inteligentes da IA
### Entregas Realizadas
- **Decisor Geométrico de Carrinhos (`src/engine/ai/tactics.ts`):**
  - Criado `shouldAttemptSmartSlideTackle`: bloqueia carrinhos pelas costas (`fromBehindDot > 0.28`), carrinhos em bola aérea (`ball.z > 0.45`), contra corpo protegendo a bola (`shielded`) ou perto demais (`< 1.42m`, priorizando bote em pé limpo com posse). Dentro da própria área (`inOwnBox`), exige ângulo frontal/lateral limpo (`<= 0.10`) e bola claramente mais próxima que o corpo (`distToBall <= postDist - 0.12`), eliminando pênaltis imprudentes.
  - Exige motivação tática real (corte em transição de velocidade, bola adiantada/exposta ou pressão agressiva fora da área) e reduz propensão de atacantes (`LS`/`RS`) a dar carrinhos.
  - Refinado `computeJockeyTarget` para não abandonar a contenção pelo lado do gol quando o defensor ainda está longe (`> 3.6m`).
- **Agressividade Contínua & Cooldowns (`src/engine/ai/teamDirector.ts`, `src/engine/ai/teamAi3.ts`):**
  - `profile.tackleAggression` agora escala continuamente tanto a janela de bote em pé (`commitRange`) quanto o alcance máximo de carrinho; `jockey` de contenção ativa apenas abaixo de `4.5m` (de longe o marcador fecha em corrida normal).
  - Cooldown pós-carrinho elevado para `2.35s` (`3.2s` na própria área), stamina `12`, e `tackleDir` repassado corretamente para `isRecklessTackleFoul`.
- **Validação (`tests/match/gameplayPolish.test.ts`):** **23/23 suítes, 129/129 testes passando**, `tsc -b && vite build` limpo e `npm run sim:ai -- --matches=10 --seed=1000` marcando **`91.1 / 100`** (`0.01s` parada/jogo, `3.1` bolas paradas/jogo, `1.56s` posse média, `22.9` desarmes/jogo, `1.4` crowding).

---

## [2026-12-10] — Sprint 2.8 (T2–T4): Aptidão Composta, Otimizador Evolutivo v2 & Treinador Paralelo (`worker_threads`)
### Entregas Realizadas
- **Função de Aptidão Composta (`src/engine/sim/trainerFitness.ts`):**
  - Substituído o platô largo do `arcadeQualityScore` por curvas gaussianas/sigmoides contínuas em 3 pilares: **Competitivo (45%)** (pontos/jogo, saldo de gols e saldo de `xG` em confrontos diretos), **Qualidade de Decisão (35%)** (`xG/chute`, precisão, passes progressivos, entradas no último terço, *turnovers* e duração saudável da posse) e **Saúde Arcade & Estabilidade (20%)** (com penalização para `p90DeadlockSeconds > 4s`, variância `scoreStdDev` e regularização L2 opcional).
  - Adicionados `buildLeagueOpponents` (4 estilos preservando as habilidades de goleiro do perfil base) e `evaluateAcceptanceGate` (margem mínima de aptidão + H2H mínimo + zero regressão crítica em passe/goleiro/deadlock).
- **Otimizador Evolutivo v2 (`src/engine/sim/evolution.ts`):**
  - Incluído `passPowerScale` em `TUNABLE_PARAMS` (15 genes) e suporte a subconjuntos (`getTunableParams`: `all`, `attack`, `defense`, `passing`).
  - Criado `evolveProfilesAsync` com avaliação **multi-fidelidade** (triagem rápida → promoção dos melhores para confirmação completa), **CRN rotativo** por geração, **adaptação de passo 1/5 de Rechenberg** (`sigmaScale`), `hashProfile` para cache e snapshots imutáveis de checkpoint/resume.
- **Treinador Paralelo (`tools/ai-trainer/worker.mjs`, `workerPool.mjs`, `train.mjs`):**
  - Implementado pool de `worker_threads` para paralelizar confrontos entre múltiplos núcleos, cache de avaliação por `(estágio, modo, evalSeed, perfil)`, checkpoint automático com `--resume`, modos `--mode=vs-base|league|mirror`, `--preset=<tier>:<style>` e relatório comparativo `Base vs Treinado` + diff percentual dos genes.
- **Validação (`tests/match/trainerM6.test.ts`):** **23/23 suítes, 128/128 testes passando**, `tsc -b && vite build` limpo e teste de fumaça paralelo do `npm run ai:train` (`36` partidas em `6.1s` com `4` workers).

---

## [2026-12-10] — Sprint 2.8 (T1): Partidas Assimétricas (Home vs Away), Calibração de xG & Métricas de Decisão
### Entregas Realizadas
- **Perfis Separados por Time (`src/engine/ai/teamAi3.ts`, `src/engine/match/matchSimulation.ts`):**
  - `MatchAiCoordinator` agora aceita `homeProfile` e `awayProfile` independentes (mantendo o getter/setter `profile` para retrocompatibilidade), aplicados separadamente em `computeTeamTacticalPlan`, `decideCarrierAction`, memória pós-recepção e nas habilidades dos dois goleiros (`homeGkSkill` e `awayGkSkill`).
  - `MatchSimulationOptions` e `HeadlessMatchOptions`/`HeadlessBatchOptions` passam a suportar `homeAiProfile` e `awayAiProfile`.
- **Calibração do `xG` (`src/engine/ai/expectedGoals.ts`):**
  - Ajustados os coeficientes logísticos de `estimateShotXg` (`-0.65 + 2.55 * angle - 0.088 * dist`, penalidade de cabeceio `-0.65`), alinhando o volume esperado com os gols reais do simulador (`1.37 xG/jogo` vs `1.33 gols/jogo` em `seed=100`, `0.178 xG/chute`).
- **Telemetria de Decisão & Confrontos Pareados (`src/engine/sim/matchMetrics.ts`, `src/engine/sim/headlessRunner.ts`, `tools/sim/runHeadlessSim.mjs`):**
  - Adicionados `xgHome`/`xgAway`, `avgXgPerShotHome`/`Away`, `progressivePassesHome`/`Away` (avanço >= `8m` em direção ao gol adversário), `finalThirdEntriesHome`/`Away`, `turnoversHome`/`Away`, `p90DeadlockSeconds` e `scoreStdDev`.
  - Criado `runHeadlessMatchup` para confrontos diretos pareados em ida e volta na mesma semente (eliminando viés de lado Norte/Sul), além de `--home-profile=<json>` e `--away-profile=<json>` no `sim:ai`.
- **Validação (`tests/match/trainerM6.test.ts`):** **23/23 suítes, 125/125 testes passando**, `tsc -b && vite build` limpo e `npm run sim:ai -- --matches=6 --seed=100` validado (`85/100`, `1.37 xG/jogo`, `11.2` passes progressivos/jogo, `18.8` entradas no último terço/jogo).

---

## [2026-12-10] — Sprint 2.7 (Polimento de Gameplay): Carrinhos IA, Faltas Interativas na Bola, Goleiro Aéreo, Passes & Remoção da Tecla C
### Entregas Realizadas
- **Carrinhos Deslizantes & Agressividade da IA (`src/engine/ai/formations.ts`, `src/engine/ai/teamAi3.ts`, `src/engine/ai/tactics.ts`, `src/engine/ai/aiProfile.ts`, `src/engine/renderer/arenaRenderer.ts`):**
  - `MatchFieldActor` agora possui estado físico de bote/carrinho (`tackleTimer`, `tackleKind`, `tackleCooldown`, `tackleDirX/Y`), disparando carrinhos reais (`tackle_slide` com impulso na grama, rastro visual e animação 3D→2D de 4 frames) e botes em pé (`tackle_stand`) com checagem de falta imprudente (`isRecklessTackleFoul`).
  - Substituída a animação agachada de `jockey` por corrida (`run`) / trote (`jog`) natural em pressão defensiva (`animator.ts`, `arenaRenderer.ts`).
- **Remoção da Habilidade da Tecla `C` (`player.ts`, `matchEngine.ts`, `trainingArenaEngine.ts`, `matchSimulation.ts`, `arenaRenderer.ts`, `QuickMatchScreen.tsx`):** Removida completamente a proteção corporal ativa na tecla `C`, simplificando os controles e limpando o HUD.
- **Seletor Interativo de Ponto de Impacto na Bola em Faltas e Pênaltis (`src/ui/components/BallImpactPicker.tsx`, `player.ts`, `setPieces.ts`, `matchSimulation.ts`, `matchEngine.ts`, `trainingArenaEngine.ts`, `QuickMatchScreen.tsx`, `TrainingArenaScreen.tsx`):**
  - Fluxo em 2 passos nas cobranças de falta/pênalti (Partida Rápida e Arena `[2] Falta` / `[3] Pênalti`): (1) clicar/arrastar diretamente na bola 2D ampliada escolhendo altura (`Rasteira` ↔ `Alta/Cavada`) e curva Magnus (`Esq.`/`Dir.`), sincronizando o preview em campo; (2) segurar e soltar Clique Esquerdo para bater com a física exata de `loft`, `spin` e `topspin` do ponto clicado (`USER_SET_PIECE_TIMEOUT = 18s`).
- **Goleiro em Chutes Altos (`src/engine/ai/goalkeeper.ts`, `src/engine/renderer/arenaRenderer.ts`):**
  - Elevado `MAX_SAVE_HEIGHT` de `2.28m` → **`2.56m`** (alcançando bolas raspando o travessão de `2.44m`), `CATCH_MAX_HEIGHT` para `2.30m`, recuo inteligente em direção à linha do gol ao ler chutes altos (`prediction.z >= 1.25`), sincronia do salto no pico (`prediction.time < 0.54`, janela de ameaça até `1.35s`) e elevação visual de ponte aérea (`diveLiftY`) em `DIVE_HIGH`.
- **Overhaul de Passes do Usuário (`src/engine/match/player.ts`):**
  - `buildPassParams` migrado para a física real de arrasto da grama (`GROUND_DRAG = 1.55`), respeitando a barra de carga (`16.5–33.5 m/s`) e elevando automaticamente passes longos/carregados (`> 58%`) pelo ar; `buildLobPassParams` (`X`) elevado para `17.5–29.5 m/s` com arco firme; cone e *lead* de `findAssistedPassTarget` recalibrados.
- **Validação & Benchmark (`tests/match/gameplayPolish.test.ts`):** **23/23 suítes, 122/122 testes passando**, `tsc -b && vite build` limpo e `npm run sim:ai -- --matches=15 --seed=1000` marcando **`92.3 / 100`** (`70.5%` precisão de passe, `9.2` finalizações/jogo, `24.3` desarmes, `8.8` bolas paradas/jogo, `0.07s` travada/jogo).

---

## [2026-12-09] — Sprint 2.7 (M6.2 / G5): Kickoff Autêntico, Faltas com Barreira, Pênaltis em Partida, Hitstop & Áudio por Impacto
### Entregas Realizadas
- **Kickoff Autêntico (`src/engine/ai/formations.ts`, `src/engine/ai/teamAi3.ts`, `src/engine/match/matchSimulation.ts`):** Formação oficial sensível a `kickoffTeam` (2 atletas do time da saída no círculo central; todos os 10 defensores — inclusive o usuário quando o visitante dá a saída — estritamente no próprio campo e fora do raio de `9.15m`). No apito (`kickoff_start`), o usuário recebe domínio limpo imediato quando a casa sai jogando, e a IA executa o passe curto oficial de abertura ao parceiro central quando o visitante sai (ou em `ai_vs_ai`).
- **Faltas com Barreira Real (9.15m) & Pênaltis em Partida (`src/engine/match/setPieces.ts`, `src/engine/ai/teamAi3.ts`, `src/engine/match/matchSimulation.ts`, `src/engine/match/matchRating.ts`):**
  - Detecção geométrica pura (`isRecklessTackleFoul`, `createFoulDecision`) em carrinhos imprudentes sem bola e botes por trás atropelando escudo corporal (com cooldown global de cadência e eventos `foul_won` / `foul_committed` na nota da partida). Infrações dentro da grande área defensiva convertem automaticamente em **Pênalti** (`11m`).
  - **Falta Direta com Barreira:** arma barreira real com `2–4` defensores a `9.15m` na bissetriz do gol + arco de spray regulamentar no gramado (`arenaRenderer.ts`); em faltas ofensivas a favor da casa, o usuário assume a cobrança (`userIsTaker`) podendo mirar, aplicar curva (`Scroll`/`Q`/`E`), escolher estilo (`F`), chutar direto (`Botão Esq.`) ou tocar curto (`Botão Dir.` / `Espaço`).
  - **Pênaltis em Partida:** bola na marca da cal, goleiro na linha e todos os outros 19 atletas fora da grande área e do arco de `9.65m`; cobrança direta controlada pelo usuário a favor da casa e cobrança decisiva da IA adversária contra o goleiro da casa.
- **Game Feel — Hitstop & Áudio Diferenciado por Impacto (`src/audio/soundEngine.ts`, `src/engine/match/matchEngine.ts`, `src/ui/screens/QuickMatchScreen.tsx`):**
  - Micro-congelamento cinético (*hitstop* `26–65ms`, mantendo câmera/tremor) em gols, bombas na trave, defesas fortes em mergulho, faltas/pênaltis e chutes potentes (`>= 85%`), somado ao enquadramento dedicado da câmera em faltas e pênaltis.
  - Áudio procedural expandido em `SoundEngine`: variações de chute (`shot_power`, `shot_low`, `shot_normal`, `shot_chip`, `pass`, `lob_pass`, `header`, `throw_in`), deslize/dividida em `playTackle`, `playSave` diferenciado (`catch` vs `parry`), apitos de `foul`/`penalty` e reações de torcida (`ooh` na trave/defesaça, `boo` em falta).
- **Validação & Benchmark Headless (`tests/match/matchFlowM62.test.ts`, `src/engine/sim/matchMetrics.ts`):** 5 novos testes unitários (**`118/118`** passando), `tsc -b && vite build` limpo e benchmark headless (`npm run sim:ai -- --matches=10`) marcando **`98.1 / 100`** (`3.1` gols/jogo, `69.2%` passe, `61.1%` Save Rate, `0.02s` travada/jogo).

### Marco Concluído
- **Sprint 2.7 — Gameplay Arcade Definitiva, Animações 3D→2D & IA 3.0 Treinável 100% concluída!** Próxima fronteira: **Sprint 3 — Loop de Carreira & Liga Brasileira Fictícia** (fatiada em entregas testáveis).

---

## [2026-12-09] — Sprint 2.7 (M6.1): Treinador Evolutivo da IA, xG/xPass & Presets Série D → A
### Entregas Realizadas
- **Treinador Evolutivo (`src/engine/sim/evolution.ts`, `tools/ai-trainer/train.mjs`, `npm run ai:train`):** (μ+λ) com elitismo, mutação gaussiana por gene, cruzamento uniforme, ruído comum entre candidatos e 14 genes do `AiTuningProfile`; núcleo puro e determinístico por `seed` (função de aptidão injetada). A CLI avalia no simulador headless e **só aceita** um perfil se ele superar o base por margem `+1.0` em hold-out independente (12 partidas completas); candidatos ficam em `tools/ai-trainer/output/` (fora do Git).
- **xG / xPass (`src/engine/ai/expectedGoals.ts`):** regressão logística leve (ângulo da boca do gol, distância, cabeceio, pressão; distância/abertura/espaço do receptor/bola aérea), integrada à telemetria (`xgTotal`, `avgXgPerMatch`).
- **Presets (`src/engine/ai/aiPresets.ts`):** `buildPresetProfile(tier, style)` com 4 divisões (goleiro, segurança de passe, bote, finalização) × 5 estilos (`balanced`, `possession`, `counter`, `direct`, `press`) = 20 perfis para a Sprint 3.
- **Simulador:** `aiProfile` agora aceito em `runHeadlessMatch/Batch` e `sim:ai --profile=<json>`.
- **Aprendizado honesto do treino:** 1ª rodada (4 jogos/avaliação) "melhorou" no hold-out curto, mas **não se sustentou** em 12 partidas completas (`87.1` base vs `86.3` treinado; passe `69.5%` → `57.2%`, travamento `0.47s` → `7.0s`) — sobreajuste ao ruído (±3–5 pts entre sementes). 2ª rodada (8 jogos/avaliação, hold-out de 12) foi **rejeitada** pelo portão (`77.6` vs `74.8`). **Decisão: manter `arcade-balanced-v3` como padrão** — já é ótimo local dentro do ruído. Pendências para o treino render: aptidão menos ruidosa (mais partidas/sementes) e calibrar o xG (hoje `~0.3` xG/jogo vs `~2` gols, ou seja, subestima as finalizações da IA).
- **Treino Pesado Validado (30 partidas completas, `seed=1000`) & Promoção do `cand-A` (`arcade-balanced-v4-evo`):**
  - Após rodadas pesadas (`10–14` gerações, `14–16` indivíduos, `16–20` jogos/avaliação, `90s`/tempo), todos os 3 candidatos superaram o base (`88.3` → `92.5`, `91.9`, `92.7`).
  - Promovido o **`cand-A`** para `DEFAULT_AI_PROFILE` em `src/engine/ai/aiProfile.ts` (`92.5 / 100`, aceito no hold-out `87.2 → 90.7`, `68.6%` precisão de passe, `58.2%` Save Rate, `0.47s` travada/jogo, `36.2%` bola livre, `1.49s` posse média).
  - Evolução do treinador (`evolution.ts` / `train.mjs`): suporte a `fixedEvalSeed` por padrão (elimina viés de "geração fácil" no elitismo mantendo hold-out independente) e `--base=<json>` para *fine-tuning* com mutação inicial suave (`0.75`).
- **Testes:** 6 novos em `tests/match/trainerM6.test.ts` (`112/112` passando) + `tsc -b && vite build` limpo.

---

## [2026-12-09] — Sprint 2.7 (M5): Goleiro 3.0 (Bissetriz Dinâmica, Split-Step, Reação Humana, Solver 2.5D & Saída Aérea)
### Entregas Realizadas
- **Goleiro 3.0 Parametrizável (`src/engine/ai/goalkeeper.ts`, `src/engine/ai/aiProfile.ts`, `src/engine/match/matchSimulation.ts`, `src/engine/match/trainingArenaEngine.ts`):**
  - **Posicionamento no Arco da Bissetriz & 8 Direções (`computeBisectorPosition`, `predictBallAtLine`, `drawGoalkeeper`):** Fecha geometricamente o 1º pau em ataques diagonais/laterais e rente à linha de fundo sem cair no centro do gol nem ficar à frente da bola; `predictBallAtLine` detecta inclusive chutes diagonais/quase-horizontais da lateral da área; `drawGoalkeeper` usa o atlas 8-direções (`gk_ready` / `jockey` / `run`) quando o atacante vai para a lateral, virando o goleiro de frente para o atacante (fim do "andar de caranguejo").
  - **Refino pós-playtest (`npm run sim:ai -- --matches=10`):** `Arcade Quality Score` subiu para **`90.7 / 100`** (`2.3` gols/jogo, `47.5%` Save Rate, `68.2%` precisão de passe, `106/106` testes passando).
  - **Split-Step Pré-Chute (`SET_READY`) & Reação Humana (`shotReactionTimer`):** Quando o atacante arma/carrega a finalização fora da pequena área, o goleiro planta os pés (`SET_READY`) em vez de sair correndo, reduzindo em 25% o atraso humano de reação (`gkReactionDelaySec = 0.275s`). Leitura parcial do efeito Magnus (`gkCurveReadFactor = 0.44`) garante que chutes colocados com curva forte realmente enganem o goleiro.
  - **Solver Analítico 2.5D (`TRACK`, `DIVE_LOW`, `DIVE_HIGH`, `SWEEPER`, `CLAIM_CROSS`, `HOLD`):** Calibra o impulso lateral do mergulho (`diveSpeed` com rampa de impulso e desaceleração realista) e o alcance vertical da defesa — mergulho rasteiro (`DIVE_LOW`) não defende chute na gaveta superior, enquanto ponte aérea (`DIVE_HIGH`) alcança o ângulo apenas no pico do voo; cruzamentos aéreos na pequena área acionam saída aérea (`findClaimableCrossPoint` → `CLAIM_CROSS`) com alcance vertical até `2.55m`.
  - **Perfis Preparados para M6/Carreira:** `gkReactionDelaySec`, `gkCurveReadFactor`, `gkMaxDiveSpeed` e `gkReachScale` integrados ao `AiTuningProfile`.
- **Calibração Balística de Finalização & Correção de Deadlock na Linha Lateral (`src/engine/ai/tactics.ts`, `src/engine/ai/utilityBrain.ts`, `src/engine/physics/locomotion.ts`, `src/engine/ai/teamDirector.ts`):**
  - Chutes colocados da IA compensam o desvio Magnus na mira inicial (curva fecha para dentro da trave em vez de abrir para fora), alternam rasteiro seco vs. chapada alta no ângulo com variação determinística de precisão sob pressão.
  - Corrigido o clamp lateral de `1.5m` → `0.45m` e a remoção do corte de `3.4s` no `CHASER` para eliminar travamentos quando a bola parava próxima à linha lateral.
- **Raio-X Tático `F3` (`src/engine/ai/tacticalDebug.ts`, `src/engine/renderer/arenaRenderer.ts`):** Exibe agora o estado real do Goleiro 3.0 (`ANGLE`, `SET_READY`, `TRACK`, `DIVE_LOW`, `DIVE_HIGH`, `SWEEPER`, `CLAIM_CROSS`, `HOLD`).
- **Benchmark Headless (`npm run sim:ai -- --matches=10`, M1 → M2 → M4 → M5):**
  - **Arcade Quality Score:** `59.9` → `75.2` → `83.4` → **`86.1 / 100`**
  - **GK Save Rate:** `96.8%` → `71.4%` → `89.1%` → **`58.7%`** *(no alvo real/arcade de `42%–72%`, zero alerta de goleiro!)*
  - **Gols / jogo:** `0.3` → `2.3` → `0.7` → **`1.3`** (partidas equilibradas: `2V / 3E / 5D`, precisão de passe `66.6%`, `2.14s` parada/jogo).
  - *Próximo foco (M6):* Treinador evolutivo para otimizar infiltração/volume de finalizações (`5.3` → `10–14`/jogo) e perfis Série D → Série A, além do fluxo completo de partida (G5).
- **Testes:** 3 novos testes unitários em `tests/match/goalkeeperAi.test.ts` + atualização em `tests/match/headlessSim.test.ts` (**`105/105`** passando) + `tsc -b && vite build` limpo.

---

## [2026-12-09] — Sprint 2.7 (M4): IA 3.0 dos 21 Jogadores (Percepção Espacial TTI, Space Map, Diretor Tático & Utility AI)
### Entregas Realizadas
- **Percepção Espacial Real & Força/Intenção Unificada de Passe (`src/engine/ai/spatialAnalysis.ts`, `src/engine/match/player.ts`, `src/engine/physics/collisions.ts`):**
  - Previsão compartilhada de trajetória 2.5D (`predictBallTrajectory` com ponto real de queda `landingPoint` e janela de cabeceio `headerPoint`), *Time-to-Intercept* (`solveTimeToIntercept`) e *Space/Influence Grid* `10×14` (`SpaceControlGrid`) para achar bolsos reais de espaço aberto.
  - Cálculo físico de passe compensando arrasto na grama/ar (`computePhysicalGroundPassSpeed`, `computePhysicalAerialPass`), **unificando a potência da perna até `33 m/s`** tanto na IA quanto no passe carregado do usuário (`MAX_PASS_SPEED = 33.0`) — a diferença entre passe curto, passe tenso (*driven*), enfiada, inversão, cruzamento e chute agora é a **intenção** e o peso de chegada.
  - Passes do próprio time em altura dominável não sofrem rebote elástico na canela em `resolveBallBodyCollisions`.
- **Diretor Tático de Time (`src/engine/ai/teamDirector.ts`):** Coordena os 10 atletas de linha por fase (`BUILD_UP`, `PROGRESSION`, `FINAL_THIRD`, `COUNTER_ATTACK`, `HIGH_PRESS`, `MID_BLOCK`, `LOW_BLOCK`) e papéis sem conflito (`CARRIER`, `RECEIVER` ativo correndo ao encontro do passe, `SUPPORT`, `WIDE_WING`, `DEEP_RUN` em bolsos livres, `BOX_TARGET`, `REST_DEF`, `PRESSER`/`TACKLER`, `COVER`, `LANE_CUT`, `MAN_MARK` na área, `DEF_LINE` alinhada e `OUTLET`).
- **Utility AI com *Commitment* & Duelos Aéreos (`src/engine/ai/utilityBrain.ts`, `src/engine/ai/aiProfile.ts`, `src/engine/ai/teamAi3.ts`):**
  - Substituídos os timers artificiais (`1.35s`) por curvas de utilidade com histerese e *commitment* (`DEFAULT_AI_PROFILE` pronto para otimização evolutiva na M6): atletas conduzem com convicção quando têm espaço aberto, cruzam da linha de fundo, verticalizam e respondem imediatamente ao pedido de passe do usuário (`Espaço`) — além de cabeceios reais da IA nas áreas (`headerJumpTimer` integrado à animação 3D→2D M3).
- **Integração & Raio-X `F3` (`src/engine/match/matchSimulation.ts`, `src/engine/ai/tacticalDebug.ts`, `src/engine/renderer/arenaRenderer.ts`):** `MatchSimulation` agora usa `MatchAiCoordinator` simétrico para os dois times, ativa corrida de recepção nos passes do usuário e exibe os papéis reais do Diretor no Raio-X `F3`.
- **Benchmark Headless (`npm run sim:ai -- --matches=10`, M1 → M2 → M4):**
  - **Arcade Quality Score:** `59.9` → `75.2` → **`83.4 / 100`**
  - **Precisão de passe:** `8.8%` → `8.4%` → **`67.5%`** (interceptações irreais caíram de `141.8` → **`10.9/jogo`**)
  - **Duração média da posse:** `0.50s` → `0.47s` → **`1.36s`** (desarmes físicos reais: `0` → **`18.0/jogo`**; bola livre: `58.3%` → **`42.6%`**)
  - *Único gargalo restante apontado pela telemetria:* `Save Rate` dos goleiros em `89.1%` — alvo exato da **Fatia M5 (Goleiro 3.0)**.
- **Testes:** 7 novos testes unitários em `tests/match/ai3M4.test.ts` (`102/102` passando) + `tsc -b && vite build` limpo.

---

## [2026-12-09] — Sprint 2.7 (M3): Pacote Completo de Animações 3D→2D (Blender 5.3 + Mixamo Soccer Pack)
### Entregas Realizadas
- **Atlas Expandido de Atletas de Linha (`tools/blender/render_sprites.py`, `public/assets/sprites/athlete_shading.png`, `athlete_mask.png`, `manifest.json` v2):** Migrado para rig unificado `Y Bot.fbx` + `attach_fbx_action` (compatível com Action Slots do Blender 5.3, `orthoScale = 2.75`), expandindo de 3 ações (11 colunas) para **12 ações em 8 direções (44 colunas = 352 poses)**: `idle` (4f vivo), `jog` (6f), `run` (6f), `jockey` (4f lateral defensivo), `kick` (3f), `pass` (3f), `receive` (3f primeiro toque), `header` (4f cabeceio), `tackle_stand` (3f bote em pé), `tackle_slide` (4f carrinho deslizante), `throw_in` (3f lateral com as mãos) e `gk_ready` (1f).
- **Atlas Expandido do Goleiro (`tools/blender/render_goalkeeper.py`, `public/assets/sprites/gk_shading.png`, `gk_mask.png`, `gk_manifest.json` v2):** Expandido de 5 ações (26 colunas) para **10 ações em `S` e `N` (44 colunas = 88 poses)** na mesma câmera ortográfica (`3.15m`): `idle` (4f), `sidestep_right/left` (6f), `dive_right/left` (5f), **`run_forward`** (4f saída *sweeper* correndo de frente), **`catch`** (4f encaixe), **`smother`** (4f abafa corporal 1v1), **`throw`** (3f arremesso com a mão) e **`drop_kick`** (3f chutão/tiro de meta).
- **Inspeção Visual & Máquina de Estados (`src/engine/renderer/animator.ts`, `src/engine/ai/goalkeeper.ts`, `src/engine/renderer/arenaRenderer.ts`, `src/engine/renderer/characterSprites.ts`, `src/engine/match/player.ts`, `src/engine/ai/formations.ts`, `src/engine/ai/teammateAi.ts`, `src/engine/ai/opponentAi.ts`, `src/engine/match/setPieces.ts`):** Todos os 4 PNGs inspecionados visualmente (enquadramento, 8 direções e máscara RGB limpa); `resolvePlayerAnim` e `resolveGoalkeeperAnim` agora dirigem todas as novas ações com prioridade limpa, `kickAnimKind` (`shot`/`pass`/`throw_in`) e `triggerGoalkeeperActionAnim` (`catch`/`smother`/`throw`/`drop_kick`).
- **Testes:** Cobertura expandida em `tests/physics/animator.test.ts`, `tests/physics/spriteAtlas.test.ts` e `tests/match/goalkeeperAi.test.ts` (`95/95` passando) + `tsc -b && vite build` limpo.

---

## [2026-12-09] — Sprint 2.7 (M2): Locomoção Atlética Unificada, Condução Física IA, Finta, Proteção, Carrinho & Câmera Look-Ahead
### Entregas Realizadas
- **Locomoção Atlética & Condução Física nos 22 Atletas (`src/engine/physics/locomotion.ts`, `src/engine/ai/formations.ts`, `src/engine/ai/teammateAi.ts`, `src/engine/ai/opponentAi.ts`):** Eliminada a bola-ímã da IA — todos os 22 atletas agora compartilham condução por toques físicos, primeiro toque amortecido (`applyActorFirstTouch`), inércia angular suave, gestão real de stamina, postura `jockey` e marchas semânticas (`idle`/`jog`/`run`/`sprint`/`jockey`/`slide`). Velocidades da IA rebalanceadas (`6.6–7.3 m/s` base, `7.9–8.7 m/s` sprint) frente ao usuário (`6.7`/`8.9 m/s`) para duelos 1v1 justos.
- **Histerese Direcional (`src/engine/renderer/animator.ts`, `src/engine/renderer/arenaRenderer.ts`):** Novo `angleToDir8Hysteresis` com margem de `~8°` persistida em `facingDir8` (usuário + 19 IA), eliminando tremulação/flicker de sprites em giros e corridas diagonais.
- **Drible & Defesa Arcade (`src/engine/match/player.ts`, `src/engine/physics/collisions.ts`, `src/engine/match/matchSimulation.ts`, `src/engine/match/trainingArenaEngine.ts`, `src/ui/screens/QuickMatchScreen.tsx`):**
  - **Finta / Corte Seco:** `Espaço` ao cortar direção bruscamente em movimento (ou tecla `V`) executa corte lateral explosivo que desestabiliza o marcador em *jockey* (`feintTimer`).
  - **Proteção Corporal Ativa:** segurar **`C`** com a bola vira as costas para o marcador mais próximo, protege com bônus de massa (`1.48×`) na colisão ombro-a-ombro e bloqueia desarme frontal.
  - **Bote em Pé vs. Carrinho Deslizante:** sem a bola, `Botão Direito` dá bote em pé rápido; **`Shift + Botão Direito`** dispara carrinho deslizante longo (`1.94m` de alcance, bola espirra longe + breve janela de recuperação + rastro visual).
- **Câmera *Look-Ahead* Dinâmica (`src/engine/match/matchEngine.ts`):** Antecipação suave pela velocidade do atleta, direção da bola e mira ao carregar chute/passe.
- **Benchmark Headless (`npm run sim:ai -- --matches=10`, M1 → M2):**
  - **Arcade Quality Score:** `59.9` → **`75.2 / 100`** (+15.3 pts)
  - **Gols / jogo:** `0.3` → **`2.3`** (`Save Rate` dos goleiros: `96.8%` → `71.4%`, `crowding`: `0.93` → `0.77`, `deadlock`: `0.85s` → `0.45s`, velocidade média IA: `4.83` → `5.9 m/s`).
  - *Próximos alvos confirmados pela telemetria:* precisão de passe (`8.4%`) e posse curta (`0.47s`) serão atacados na **M4 (IA 3.0)**, logo após desbloquearmos o pacote completo de animações na **M3**.
- **Testes:** 6 novos testes unitários em `tests/physics/locomotionAndDribbleM2.test.ts` (`93/93` passando) + `tsc -b && vite build` limpo.

---

## [2026-12-09] — Sprint 2.7 (M1): Simulador Headless 11v11, Telemetria Futebolística & Raio-X Tático (`F3`)
### Decisão Criativa & Arquitetural
- Reestruturamos a reta final da gameplay na **Sprint 2.7 (M1–M6)** para atacar de frente movimentação arcade, pacote completo de animações 3D→2D (Mixamo/Blender), IA 3.0 espacial/Utility AI, Goleiro 3.0 e treinamento evolutivo/ML de parâmetros antes de abrir a Sprint 3 (Carreira).

### Entregas Realizadas
- **Núcleo Puro da Partida (`src/engine/match/matchSimulation.ts`, `src/engine/match/matchEngine.ts`, `src/engine/match/matchRules.ts`, `src/engine/ai/formations.ts`, `src/engine/ai/teammateAi.ts`, `src/engine/ai/opponentAi.ts`, `src/engine/match/setPieces.ts`):** Extraído `MatchSimulation` 100% desacoplado de DOM/Canvas/Áudio com suporte aos modos `human` (19 IA + usuário + 2 GKs) e `ai_vs_ai` (20 IA simétricos + 2 GKs, determinístico por `seed`); `MatchEngine` agora atua como wrapper fino de render, áudio e input consumindo `MatchSimEvent[]`.
- **Telemetria Futebolística & Runner Headless (`src/engine/sim/matchMetrics.ts`, `src/engine/sim/headlessRunner.ts`, `tools/sim/runHeadlessSim.mjs`, `package.json`):** Novo comando `npm run sim:ai` rodando 10 partidas 11v11 completas em ~3.8s (~474× tempo real) com cálculo de gols, finalizações, precisão de passes, Save Rate dos goleiros, posse/bola livre, duração média de posse, aglomeração (*crowding*), `Arcade Quality Score (0–100)` e diagnóstico automático.
  - **Baseline oficial medido (10 jogos IA vs IA):** `59.9/100` (`0.3` gols/jogo, `8.8%` precisão de passe, `96.8%` Save Rate dos goleiros, `58.3%` bola livre, `0.5s` duração média de posse) — confirmando numericamente os alvos prioritários de M2, M4 e M5.
- **Raio-X Tático em Campo (`src/engine/ai/tacticalDebug.ts`, `src/engine/renderer/arenaRenderer.ts`, `src/ui/screens/QuickMatchScreen.tsx`):** Tecla **`F3`** (ou botão `IA (F3)` no topo) exibe vetores de intenção, badges de estado (`CARRY`, `PRESS`, `TACKLE`, `COVER`, `RUN_DEEP`, `RUN_BOX`, `OVERLAP`, `TRIANGLE`), linha de passe planejada com `%` de abertura/`LOB`, previsão na linha e cápsula de mergulho dos goleiros + mini painel de telemetria ao vivo.
- **Testes:** 5 novos testes unitários em `tests/match/headlessSim.test.ts` (`87/87` passando) + `tsc -b && vite build` limpo.

---

## [2026-12-09] — Sprint 2.6 (G4): IA do Goleiro 2.0 (Previsão Física, Cápsula de Mergulho, Encaixe/Reposição & Sweeper 1v1)
### Entregas Realizadas
- **Previsão Física Real & Hitbox de Cápsula (`src/engine/ai/goalkeeper.ts`):** `predictBallAtLine` simula a trajetória real da bola até a linha do goleiro integrando efeito Magnus (com leitura humana parcial para que curvas fortes ainda enganem), gravidade, quique, topspin/backspin e altura `z` (evitando mergulhos inúteis em chutes por cima do travessão); `distanceToGoalkeeperHitbox` aplica hitbox de cápsula 2D assimétrica dos pés às mãos estendidas durante o mergulho.
- **Encaixe vs. Espalmada Lateral, Posse & Reposição Viva (`src/engine/ai/goalkeeper.ts`, `src/engine/match/matchEngine.ts`, `src/engine/match/setPieces.ts`, `src/engine/renderer/arenaRenderer.ts`):** Chutes controláveis na área são encaixados (`hasBall = true`, callout `ENCAIXOU!` + anel de posse), protegidos contra roubo na mão e seguidos de reposição viva (saída curta para lateral/volante livre ou lançamento longo — com resposta antecipada se o usuário pedir a bola com `Espaço`); chutes foguetes ou na ponta dos dedos são espalmados lateralmente para longe do corredor central.
- **Saída 1v1 (*Sweeper Keeper*):** Quando o atacante entra cara a cara na área sem cobertura de zagueiro (ou há bola livre alcançável na área), o goleiro ativa `sweeperActive` e sai até `14.2m` encurtando o ângulo na bissetriz.
- **Testes:** 5 novos testes unitários em `tests/match/goalkeeperAi.test.ts` validando todos os pilares da G4 (`79/79` passando).

---

## [2026-12-09] — Sprint 2.6 (G3): IA dos 21 Jogadores 2.0 (Linha de Passe, Movimentação Sem Bola, Jockey & Finalização)
### Entregas Realizadas
- **Módulo Tático Compartilhado (`src/engine/ai/tactics.ts`):** Análise geométrica de corredor de passe (`evaluatePassLane` e `selectSmartPassTarget`) diferenciando passe rasteiro aberto, lançamento por cima (`lob` com backspin para superar bloqueio intermediário) e passe de desafogo sob pressão; condução com desvio dinâmico de obstáculos (`computeObstacleAvoidanceDribble`); finalização inteligente lendo posicionamento do goleiro e bloqueios de zagueiros (`computeSmartShotDecision` — rasteiro no canto aberto, colocado com curva ou cavadinha se o goleiro sair muito); contenção *jockey* com gatilho de bote (`computeJockeyTarget`) e cobertura inteligente de linha de passe (`computeCoverDefenderTarget`).
- **Movimentação Ofensiva Sem Bola & Compactação (`src/engine/ai/formations.ts`):** Novo `computeTacticalTarget` integrando 4 padrões ofensivos com posse (corrida em profundidade/"facão" nas costas da zaga, triangulação com desmarque da sombra de marcação, *overlap* do lateral pelo corredor externo e presença coordenada complementar ao `#9` na grande área) além de compactação defensiva sem a posse.
- **Integração na Partida (`src/engine/ai/teammateAi.ts`, `src/engine/ai/opponentAi.ts`, `src/engine/match/matchEngine.ts`):** Companheiros e adversários agora desviam de marcadores, usam *lob* inclusive em pedidos de passe do usuário com linha bloqueada, finalizam mirando o canto oposto ao goleiro e defendem com dupla coordenada (*jockey* + cobertura, tanto casa quanto visitante).
- **Testes:** 6 novos testes unitários em `tests/match/tacticsAi.test.ts` validando todos os pilares da G3 (`74/74` passando).

---

## [2026-12-09] — Sprint 2.6 (G2): Controles Expressivos, Rasteiro/Cavadinha, Passe Assistido, Cabeceio & Bote Físico
### Entregas Realizadas
- **Arsenal de Chutes & Curva Tática (`src/engine/match/player.ts`):** Três estilos selecionáveis via **`F`** (ou atalho `Ctrl` para rasteiro instantâneo), mantendo a curva por **Scroll / `Q` / `E`**: **Rasteiro** (`low`, mais veloz, rente ao gramado com topspin), **Normal/Colocado** (`normal`) e **Cavadinha** (`chip`, arco alto com backspin que freia no quique).
- **Passe Carregável com Assistência Direcional & Enfiada Alta (`src/engine/match/player.ts`, `src/engine/match/matchEngine.ts`):** Botão Direito com a bola agora carrega força progressiva (`13–27.5 m/s`) com seleção inteligente do companheiro no cone do cursor (`findAssistedPassTarget` — 80% assistência + 20% toque manual) e tecla **`X`** dispara lançamento/enfiada por cima (`lob_pass`) com backspin.
- **Input Buffering, Chute de Primeira & Cabeceio Aéreo (`src/engine/match/player.ts`):** Pré-carregamento até `5m` antes de a bola chegar + janela de buffer de `0.35s` para executar voleios/passes de primeira e **cabeceios aéreos** (`z` entre `1.15m` e `2.55m`) com salto visual.
- **Drible Rápido & Bote Físico (*Lunge Tackle*) (`src/engine/match/player.ts`, `src/engine/ai/opponentAi.ts`):** **`Espaço` com a bola** dispara adiantada/arrancada explosiva (*knock-on*); **Botão Direito sem a bola** dispara bote físico com impulso para frente, empurrão na dividida e bola espirrando viva no limite do alcance (sem conflitar com passe).
- **HUD Diegético & UI (`src/engine/renderer/arenaRenderer.ts`, `src/ui/screens/QuickMatchScreen.tsx`, `src/ui/screens/TrainingArenaScreen.tsx`):** Prévia de trajetória adaptada ao estilo de chute, anel ciano sob o companheiro-alvo da assistência de passe, barra de carregamento ciano para passe, elevação do salto de cabeceio, anel de bote e seletor `CHUTE (F)` com ponto de impacto vertical na bola.
- **Testes:** 7 novos testes unitários em `tests/physics/controlsAndActions.test.ts` (`68/68` passando).

---

## [2026-12-08] — Sprint 2.6 (G1): Física da Bola 2.0, Colisões 2.5D & Condução Dinâmica
### Decisão Criativa
- Antes de abrir o loop de carreira (Sprint 3), iniciamos a **Sprint 2.6 — Overhaul de Gameplay (G1–G5)** em estilo **Simulação Arcade Responsiva** para elevar drasticamente física, colisões, controles e IA como principal diferencial frente ao *New Star Soccer 5*.

### Entregas Realizadas
- **Física da Bola 2.0 (`src/engine/physics/ball.ts`):** Sub-stepping `4×` por tick de 60 Hz eliminando *tunneling* em traves/travessão a mais de 130 km/h, suporte completo a **topspin / backspin** (mergulho no ar e aceleração/frenagem no quique) e colisão sólida da **rede externa dos dois gols** (laterais, traseira e teto).
- **Motor de Colisões 2.5D (`src/engine/physics/collisions.ts`):** Colisão corpo-a-corpo ombro a ombro (`resolveBodyCollisions`) para todos os 22 atletas em campo, colisão contínua bola ↔ corpo (`resolveBallBodyCollisions`) gerando bloqueios e desvios físicos realistas em chutes/bolas aéreas sem atrapalhar o domínio de passes rasteiros, e detecção geométrica de proteção de bola de costas (`isBodyShieldingBall`).
- **Condução Dinâmica, Inércia de Giro & Primeiro Toque (`src/engine/match/player.ts`, `src/engine/ai/opponentAi.ts`, `src/engine/ai/teammateAi.ts`):** Fim da bola "colada por ímã" — giro com inércia angular suave (`rotateAngleToward`), frenagem sutil em cortes secos, **primeiro toque direcional** com amortecimento ao receber passes fortes (e rebote controlado em bolas fortíssimas no sprint), toques rítmicos de condução com rotação real da bola (mais adiantada no sprint) e proteção corporal impedindo desarmes atravessando as costas do portador.
- **Integração & Testes (`src/engine/match/matchEngine.ts`, `src/engine/match/trainingArenaEngine.ts`, `tests/physics/collisionsAndDribble.test.ts`):** Desvios em zagueiros atualizam corretamente `lastTouchTeam` (gerando escanteios reais), colisões ativas nos 22 atletas da partida e na barreira/goleiro da Arena; 7 novos testes unitários (61/61 passando).

---

## [2026-12-08] — Sprint 2.5: HUD Completo, Nota da Partida (0.0 a 10.0) & Resumo Pós-Jogo
### Entregas Realizadas
- **Motor puro de nota e estatísticas (`src/engine/match/matchRating.ts`):** Cálculo em tempo real da nota (`0.0` a `10.0`, iniciando em `6.0`) calibrado por `docs/BALANCE.md` — recompensando gols (`+1.20`), assistências (`+0.80`), chutes no gol/trave (`+0.25`), passes certos (`+0.08`) e desarmes/interceptações (`+0.25`), e descontando passes errados (`-0.10`), chutes para fora (`-0.15`) e perdas de posse (`-0.15`) — com veredito de desempenho e classificação inteligente entre finalização ao gol e passe longo.
- **Atribuição de eventos no motor (`src/engine/match/matchEngine.ts`):** Rastreamento do último toque por ator (`user`, `home_ai`, `away_ai`, `home_gk`, `away_gk`), janela de assistência de `6.5s` após passe completado para companheiro, detecção de finalizações defendidas/na trave/para fora, passes certos/interceptados e botes/interceptações sem contagem duplicada.
- **HUD completo & Resumo Pós-Jogo (`src/ui/screens/QuickMatchScreen.tsx`):** Nota ao vivo e mini-contadores (`G`, `A`, `FIN`, `PAS`, `DES`) ao lado do placar TV, feed dinâmico das últimas ações com variação de nota no canto superior direito, barra compacta de fôlego no rodapé, resumo parcial no Intervalo (45') e painel completo de Fim de Jogo (90') com resultado, barra de nota, veredito, estatísticas individuais com `%` de passe e registro cronológico dos eventos.
- **Testes:** Cobertura unitária em `tests/match/matchRating.test.ts` (deltas positivos/negativos, clamping `0.0–10.0`, snapshots isolados, precisão de passes e classificação de chute vs passe).

### Marco Concluído
- **Sprint 2 (Vertical Slice da Partida 11v11 em Tempo Real) 100% concluída!** Próxima etapa: iniciar **Sprint 3 — Loop de Carreira & Liga Brasileira Fictícia** (fatiada em entregas testáveis).

---

## [2026-12-08] — Sprint 2.4: Bola Parada e Regras de Campo (Laterais, Escanteios e Tiros de Meta)
### Entregas Realizadas
- **Regras de saída de bola e bola parada (`src/engine/match/setPieces.ts`, `src/engine/match/matchRules.ts`):** Detecção oficial de saída pelas linhas laterais e de fundo (respeitando regra da bola inteira e ignorando gols), rastreamento do último toque (`lastTouchTeam` incluindo chutes, condução, desarmes, interceptações e defesas dos dois goleiros) e fase `set_piece` com pausa automática do relógio da partida.
- **Execução tática & controle do usuário (`src/engine/match/matchEngine.ts`):** Posicionamento instantâneo de cobradores (laterais/pontas no lateral e escanteio; goleiro no tiro de meta), formação de ataque/defesa na área em escanteios, respeito à distância regulamentar em cobranças adversárias, movimentação livre do usuário para se desmarcar e cobrança antecipada para o seu pé/corrida ao pressionar `Espaço` ou Clique Esquerdo nas bolas paradas a favor.
- **Feedback visual & HUD (`src/engine/renderer/arenaRenderer.ts`, `src/ui/screens/QuickMatchScreen.tsx`):** Marcador diegético pulsante no chão com arco de contagem regressiva (`LATERAL`, `ESCANTEIO`, `TIRO DE META`), apito curto, banner de evento e badge contextual ao lado do placar.
- **Testes:** Cobertura unitária em `tests/match/setPieces.test.ts` e `tests/match/matchRules.test.ts` (laterais, escanteios, tiros de meta, último toque, distância regulamentar e pausa do relógio).

---

## [2026-12-08] — Sprint 2.3: IA Adversária (Marcação, Desarme, Interceptação & Ataque)
### Entregas Realizadas
- **IA adversária por papel (`src/engine/ai/opponentAi.ts`):** Marcação tática sem enxame (1 marcador pressiona o portador pelo lado do Gol Norte + 1 marcador faz cobertura/fecha linha de passe), desarme com janela de imunidade anti-ping-pong (`tackleImmunityTimer`), interceptação de passes/bolas livres, condução ofensiva rumo ao Gol Sul (`y = 105`), passes progressivos e finalizações nos cantos exigindo defesas do goleiro da casa.
- **Disputa bidirecional & feedback (`src/engine/match/matchEngine.ts`, `src/engine/renderer/arenaRenderer.ts`, `src/ui/screens/QuickMatchScreen.tsx`):** Usuário pode dar bote defensivo com **Clique Direito** sem a bola (além de 1 companheiro pressionar o portador adversário); anel de posse vermelho sob o adversário portador e dourado sob companheiros.
- **Testes:** Cobertura unitária em `tests/match/opponentAi.test.ts` (pressão limitada a 2 marcadores, desarme adversário, bote ativo do usuário, interceptação e chute no Gol Sul).

---

## [2026-12-08] — Sprint 2.2: IA de Companheiros com a Bola & Pedido de Passe
### Entregas Realizadas
- **IA de companheiros (`src/engine/ai/teammateAi.ts`):** Companheiros mais próximos buscam e dominam bolas livres (respeitando prioridade do usuário quando próximo da bola), conduzem rumo ao ataque Norte, trocam passes progressivos automáticos, finalizam na entrada da área e respondem imediatamente ao pedido de passe com **passe na corrida (*lead pass*)** e elevação proporcional em lançamentos longos.
- **Pedido de passe & feedback diegético (`src/engine/match/matchEngine.ts`, `src/engine/renderer/arenaRenderer.ts`, `src/audio/soundEngine.ts`):** Pressionar `Espaço` (ou Clique Esquerdo sem a bola) dispara anel verde pulsante + rótulo `PASSE!` nos pés do jogador, som sutil de chamada, trava de domínio sobre companheiro portador (`blockBallControl` em `player.ts`) e animação 3D→2D de chute nos companheiros ao passar.
- **Testes:** Cobertura unitária em `tests/match/teammateAi.test.ts` (lead pass, perseguição/condução, prioridade do usuário, resposta ao pedido e finalização).

---

## [2026-12-08] — Sprint 2.1: Base da Partida em Tempo Real (11v11)
### Entregas Realizadas
- **Regras puras da partida (`src/engine/match/matchRules.ts`):** Relógio escalado de 2 tempos de 90s reais (`0'–45'` e `45'–90'`), placar, saída de bola (`kickoff`), comemoração de gol com reposição automática ao centro, intervalo (`halftime`) e fim de jogo (`fulltime`).
- **Formações 4-4-2 e 22 atletas em campo (`src/engine/ai/formations.ts`, `src/engine/ai/goalkeeper.ts`):** 19 atletas de linha controlados por IA (9 companheiros + 10 adversários) deslocando-se em bloco acompanhando a bola (subida, descida e basculação lateral com separação suave), somados ao atleta do jogador (Centroavante `#9`) e aos dois goleiros reativos (Norte e Sul).
- **Novo motor `MatchEngine` & Tela `Partida Rápida` (`src/engine/match/matchEngine.ts`, `src/ui/screens/QuickMatchScreen.tsx`, `src/ui/App.tsx`):** Loop 60 FPS independente da Arena, renderização dos 22 atletas via atlas 3D→2D no `arenaRenderer.ts` + 22 pontos no minimapa, apito procedural no `SoundEngine` e indicador discreto de FPS.
- **Testes:** Cobertura unitária para regras/relógio (`tests/match/matchRules.test.ts`) e formações/dois goleiros (`tests/match/formations.test.ts`).

---

## [2026-12-07] — Sprint 1.7: Identidade Visual 2.5D, Estádio HD & Atletas Blender 3D→2D
### Decisão Criativa
- Evoluímos a identidade visual do Futbolazo para **2D ortográfico semi-realista** com iluminação solar coerente, substituindo gols chapados, gramado liso e bonecos geométricos por projeção 2.5D real, texturas de alta densidade e spritesheets pré-renderizados no **Blender 5.3 + Mixamo**.

### Entregas Realizadas
- **Etapa B — Dois Gols 2.5D (`src/engine/renderer/goalRenderer.ts`):** Projeção ortográfica consistente (`Z_LIFT = 0.62`) para Gol Norte e Gol Sul, postes cilíndricos, estacas traseiras, sombras solares suaves com trama da rede, estufamento localizado no ponto de impacto e z-ordering real da bola.
- **Etapa C — Gramado HD & Estádio Brasileiro (`src/engine/renderer/stadiumRenderer.ts`):** Bake a `24 px/m`, micro-fibras de grama, desgaste orgânico nas áreas/marcas de pênalti, linhas de cal texturizadas, placas brasileiras com sombra, bancos de reservas 3D em acrílico, fotógrafos com teleobjetiva e arquibancadas nos 4 lados.
- **Etapas D & D.2 — Pipeline Blender 5.3 + Mixamo (`tools/blender/render_sprites.py`, `tools/blender/render_goalkeeper.py`, `src/engine/renderer/spriteAtlas.ts`):** Spritesheets 3D→2D em 8 direções com máscara RGB para troca dinâmica de uniformes + spritesheet dedicado do goleiro (idle 4f, sidestep lateral 6f sem tremulação com histerese e mergulho 5f).

---

## [2026-12-07] — Sprint 1.6: Refinamento Visual Autêntico (Padrão NSS 5 PC)
### Decisão Criativa
- Após análise detalhada de 14 screenshots reais do *New Star Soccer 5* PC, abandonamos a estética 8-bit blocão e migramos para a estética autêntica **Classic 2D PC Sports (2010s)**: campo vertical amplo em HD nítido 1:1 + moldura aérea de estádio + Glossy Sports UI.

### Entregas Realizadas
- **Direção de Arte v2.0 (`docs/ART_DIRECTION.md`):** Documentação completa da estética em campo e fora de campo extraída das referências reais.
- **Sprites HD 8 Direções & Animador (`src/engine/renderer/characterSprites.ts`, `src/engine/renderer/animator.ts`):** Sprites articulados supersampled em 8 direções reais (N, NE, L, SE, S, SO, O, NO) com 6 frames de corrida, 3 frames de chute sincronizados (`kickAnimTimer`), mergulho do goleiro, técnicos e troca dinâmica de uniforme.
- **Estádio Completo & Câmera Ampla (`src/engine/renderer/arenaRenderer.ts`, `src/engine/match/trainingArenaEngine.ts`):** Gramado xadrez verde-limão vivo com manchas sutis de terra, marca d'água `★ FUTBOLAZO` atrás do gol, linhas finas brancas, bancos de reservas + área técnica tracejada, fotógrafos atrás do gol, faixa de placas publicitárias, arquibancadas densas com corredores, gol com sombra diagonal realista e HUD diegético completo (seta verde nos pés do atleta, barra de stamina/força sobre a cabeça, estrela/halo no chão sob a bola e minimapa/radar na lateral esquerda).
- **Moldura Aérea de Estádio & UI Glossy (`src/ui/components/StadiumFrame.tsx`, `src/ui/App.tsx`, `src/ui/screens/TrainingArenaScreen.tsx`):** Menus centralizados dentro da moldura de estádio visto de cima, céu azul com nuvens/grama/bola, barras metálicas prata/grafite, barras verde-limão, estrelas douradas nas habilidades, abas funcionais de Perfil/Ligas/Treino e placar compacto estilo TV no canto superior esquerdo da partida.
- **Testes:** 15 testes unitários passando (incluindo cobertura para mapeamento de 8 direções e máquina de estados de animação).

### Próximo Passo
- Playtest comparativo com os prints do NSS 5 PC e início da **Sprint 2 — Vertical Slice da Partida em Tempo Real (IA de companheiros/adversários, pedido de passe, relógio 0–90' e nota 0–10)**.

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
