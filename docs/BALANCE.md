# Futbolazo — Guia de Balanceamento

> Documento vivo com as fórmulas e constantes que controlam a sensação de jogo, progressão e economia.

---

## 1. Física da Bola (Rascunho para Sprint 1)
* **Escala do campo:** `105m x 68m` (padrão FIFA), convertido em pixels/metros no renderer.
* **Atrito no gramado:** desaceleração exponencial suave quando `z === 0` (bola rolando).
* **Efeito (Curva / Magnus):** aceleração perpendicular à velocidade proporcional ao `spin` aplicado no chute e ao atributo **Efeito / Visão** do atleta.
* **Gravidade & Quique:** `g = 9.81 m/s²` (ajustada para sensação arcade responsiva), coeficiente de restituição `~0.58` na grama.

---

## 2. Duração da Partida em Tempo Real
* **Alvo de ritmo:** 2 tempos de **90 segundos reais** (3 minutos totais por partida), escalados visualmente para **0'–45'** e **45'–90'** no placar.
* Ajustável em configurações futuras (Curta: 2 min, Padrão: 3 min, Longa: 5 min).

---

## 3. Nota da Partida (0.0 a 10.0)
* **Nota base ao entrar em campo:** `6.0`
* **Ações positivas (valores iniciais a calibrar na Sprint 2):**
  * Gol marcado: `+1.2`
  * Assistência: `+0.8`
  * Chute no gol: `+0.25`
  * Passe certo: `+0.08`
  * Desarme / Interceptação: `+0.25`
* **Ações negativas:**
  * Passe errado: `-0.10`
  * Chute muito fora / perda de bola perigosa: `-0.15`
  * Falta cometida: `-0.20`

---

## 4. Progressão de Atributos (1 a 99)
* **Início da carreira (16 anos, Série D):** média geral (*Overall*) entre `42` e `50`.
* **Curva de evolução:** ganhar pontos de atributo fica progressivamente mais caro/difícil acima de `75` e `85`.
* **Faixas de referência por divisão:**
  * Série D: `45–58`
  * Série C: `58–68`
  * Série B: `68–78`
  * Série A / Seleção: `78–95`
