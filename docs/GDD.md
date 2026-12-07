# Futbolazo — Game Design Document (GDD)

> **Versão:** 0.1.0 (Sprint 0 — Fundação)  
> **Gênero:** Simulador de Carreira de Futebol / RPG Esportivo / Ação 2D Top-Down  
> **Inspiração principal:** *New Star Soccer 5* (PC)  
> **Ambientação:** Futebol brasileiro fictício (da Série D ao topo do país e do continente)

---

## 1. Visão Geral (Elevator Pitch)
**Futbolazo** coloca você na pele de uma promessa de 16 anos começando na base de um clube pequeno do futebol brasileiro fictício. Dentro de campo, você controla **apenas o seu jogador em tempo real** em partidas 2D top-down dinâmicas, onde posicionamento, stamina, pedido de passe e controle preciso de chute/efeito decidem o jogo. Fora de campo, você administra sua carreira como um RPG: treinos, contratos, finanças, relacionamentos, estilo de vida, dilemas da imprensa e transferências até se tornar uma lenda.

---

## 2. Pilares de Design
1. **Sensação da Bola em Primeiro Lugar (*Game Feel*):** Chutar, dar curva (trivela/colocada), dominar e passar precisa ser gostoso e responsivo. Se o controle da bola diverte sozinho, o resto do jogo brilha.
2. **Você é Um em 22:** Em partidas em tempo real, você não controla o time inteiro — você se desmarca, pede a bola, recompõe na defesa, gerencia seu fôlego e decide quando recebe o passe.
3. **Carreira Viva e Brasileira:** Clubes fictícios com personalidade regional, pressão da torcida, cobertura da imprensa esportiva, escada de divisões (Série D → Série C → Série B → Série A) e dilemas clássicos fora das quatro linhas.
4. **Ciclo Rápido e Viciante:** Cada partida dura poucos minutos em tempo real (ex.: 2 tempos curtos de 90–120s de relógio real escalados para 90 minutos de jogo), mantendo o ritmo "só mais uma rodada".

---

## 3. Core Loop (Ciclo Principal)
1. **Pré-jogo (Hub Semanal):** Gerenciar energia, escolher treino para evoluir atributos, lidar com eventos/dilemas, interagir com relacionamentos ou comprar itens na loja.
2. **Partida em Tempo Real (Canvas 2D):** Entrar em campo (titular ou saindo do banco), jogar controlando apenas o seu atleta, acumular ações positivas (passes certos, assistências, gols, desarmes) e cuidar da stamina.
3. **Pós-jogo:** Receber nota da partida (0.0 a 10.0), salário/bicho, impacto nos relacionamentos (Técnico, Companheiros, Torcida, Imprensa) e ver as manchetes da rodada + atualização da tabela.
4. **Progressão:** Evoluir atributos, conquistar titularidade, negociar contratos melhores, receber propostas de transferência e subir divisões.

---

## 4. Mecânicas da Partida (Tempo Real 2D Vertical — Pixel Art 3/4)
* **Visão:** Campo **vertical (`68m x 105m`)** em **Pixel Art 16-bit Top-Down 3/4 inclinado** (estilo *New Star Soccer 5* / *Sensible Soccer*), atacando para cima sob luz do dia ensolarada, com câmera suave acompanhando o jogador.
* **Controles base (Teclado + Mouse):**
  * `WASD` / Setas: movimentação do jogador em 8 direções / analógico suave.
  * `Shift`: corrida rápida (consome stamina).
  * **Sem a bola:** `Espaço` ou Clique Esquerdo = pedir passe aos companheiros; Clique Direito / `E` = carrinho ou bote de marcação.
  * **Com a bola:** condução automática controlada pelo movimento + velocidade/drible; segurar Clique Esquerdo = carregar força do chute/passe na direção do mouse; movimento lateral / modificador de efeito = aplicar curva (efeito) e altura na bola.
* **Física 2D.5 da Bola:** Posição `(x, y)` no gramado + altura `z`, velocidade `(vx, vy, vz)`, gravidade, quique, atrito da grama e efeito lateral (*spin/Magnus*) para curvas realistas.
* **IA dos 21 Outros Jogadores:**
  * Posicionamento por zona/formação (ex.: 4-4-2 / 4-3-3).
  * Companheiros passam para você quando você pede e está bem posicionado (e respeitam o nível de relacionamento com os companheiros!).
  * Marcadores pressionam o portador da bola e fecham linhas de passe.
  * Goleiros acompanham o ângulo da bola e mergulham conforme reflexo e velocidade do chute.

---

## 5. Atributos do Jogador (RPG)
| Atributo | Efeito dentro de campo |
| :--- | :--- |
| **Velocidade** | Velocidade máxima de corrida e aceleração |
| **Chute** | Potência máxima e precisão de finalizações |
| **Passe** | Precisão e velocidade dos passes curtos e longos |
| **Drible** | Controle da bola em velocidade e agilidade na mudança de direção |
| **Efeito / Visão** | Capacidade de aplicar curva (spin) e visão de jogo |
| **Físico / Stamina** | Capacidade de fôlego, recuperação e resistência em divididas |

---

## 6. Ambientação: Futebol Brasileiro Fictício (MVP)
No MVP (Sprint 3), começaremos com **1 liga completa de 16 clubes fictícios** inspirados em diferentes regiões do Brasil (Série D — *Liga Nacional de Acesso*), com nomes originais, cores de uniforme, estádios e níveis de força. Nas fases seguintes, expandiremos a pirâmide completa (**Série D → Série C → Série B → Série A** + Copa Nacional).

---

## 7. Vida Fora de Campo (DNA NSS 5)
* **5 Pilares de Relacionamento (0 a 100):**
  1. **Técnico:** Define se você é banco, titular ou capitão.
  2. **Companheiros:** Influencia a frequência com que te passam a bola em campo.
  3. **Torcida:** Gera moral, cânticos e valorização de imagem.
  4. **Parceiro(a) / Família:** Impacta felicidade e estabilidade emocional.
  5. **Patrocinador:** Aumenta renda extra por jogo e bônus por metas.
* **Estilo de Vida & Loja:** Chuteiras (bônus em campo), suplementos/recuperação (stamina), imóveis, carros e lazer (felicidade e status).
* **Imprensa & Dilemas:** Escolhas narrativas entre rodadas (entrevista coletiva, festa antes do jogo, proposta duvidosa, lesão leve vs jogar no sacrifício).
