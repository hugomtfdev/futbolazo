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

## Sprint 2 — Vertical Slice da Partida em Tempo Real *(Próxima)*
*Objetivo: jogar uma partida completa controlando apenas o seu atleta.*
- [ ] IA de companheiros (posicionamento tático, condução, resposta ao pedido de passe)
- [ ] IA de adversários (marcação, pressão, transição ofensiva e finalização)
- [ ] Regras da partida (laterais, escanteios, tiros de meta, saída de bola e dois tempos)
- [ ] HUD da partida (placar, relógio escalado 0–90', stamina, radar/minimapa, indicador de pedido de passe)
- [ ] Cálculo de Nota da Partida (0.0 a 10.0) baseado em eventos (gols, assistências, passes, finalizações, erros)

---

## Sprint 3 — Loop de Carreira & Liga Brasileira Fictícia
*Objetivo: transformar a partida em um jogo de carreira contínuo.*
- [ ] Tela de Criação de Atleta (nome, aparência/cor, posição, 16 anos, atributos iniciais)
- [ ] Banco de dados de 16 clubes fictícios inspirados no Brasil (Série D — Liga de Acesso)
- [ ] Calendário de rodadas, tabela de classificação (pontos, vitórias, saldo, gols pró) e artilharia
- [ ] Simulador automático das partidas dos outros clubes da rodada
- [ ] Hub Semanal: agenda do próximo jogo, tela de treino para evoluir atributos e pagamento de salários

---

## Sprint 4 — Vida Fora de Campo (DNA NSS 5)
*Objetivo: adicionar o tempero de RPG fora das quatro linhas.*
- [ ] 5 Relacionamentos (Técnico, Companheiros, Torcida, Parceiro/a, Patrocinador) impactando o jogo
- [ ] Loja de Estilo de Vida e Equipamentos (chuteiras, recuperação, luxo/felicidade)
- [ ] Motor de Dilemas e Eventos semanais com escolhas e consequências
- [ ] Jornal esportivo pós-rodada com manchetes dinâmicas
- [ ] Sistema completo de Save/Load (múltiplos slots + export/import JSON)

---

## Sprint 5 — Expansão, Polimento & Build Desktop PC
*Objetivo: preparar o jogo para lançamento indie.*
- [ ] Pirâmide completa de divisões (Série D → C → B → A) com acesso e rebaixamento
- [ ] Mercado de transferências, agentes e negociação de contratos
- [ ] Copa Nacional e convocação para a Seleção
- [ ] Áudio completo (torcida, apito, chutes, efeitos de UI) e polimento visual
- [ ] Empacotamento Desktop Windows (`.exe`) via Tauri ou Electron
