import { PITCH } from '@/engine/match/pitch';

/**
 * M6 — Estimadores leves xG / xPass (regressão logística com coeficientes calibrados à mão).
 * Pura (zero DOM/Canvas): usada na telemetria headless, no treinador evolutivo e, futuramente,
 * na nota de atuação e no Utility AI.
 */

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

export interface ShotXgInput {
  x: number;
  y: number;
  /** true quando o time ataca o gol Norte (y = 0), false para o gol Sul (y = height) */
  attackingNorth: boolean;
  isHeader?: boolean;
  /** Distância do defensor mais próximo ao chutador (m) — opcional */
  nearestDefenderDist?: number;
}

/** Ângulo (rad) subtendido pelas duas traves a partir do ponto de chute. */
export function goalMouthAngle(x: number, y: number, attackingNorth: boolean): number {
  const depth = Math.max(0.3, attackingNorth ? y : PITCH.height - y);
  const lateral = Math.abs(x - PITCH.centerX);
  const w = PITCH.goalWidth;
  const denom = depth * depth + lateral * lateral - (w / 2) * (w / 2);
  return Math.atan2(w * depth, denom);
}

/** Probabilidade esperada de gol (0..1) para uma finalização. */
export function estimateShotXg(input: ShotXgInput): number {
  const depth = Math.max(0.3, input.attackingNorth ? input.y : PITCH.height - input.y);
  const lateral = Math.abs(input.x - PITCH.centerX);
  const dist = Math.hypot(depth, lateral);
  const angle = goalMouthAngle(input.x, input.y, input.attackingNorth);

  let logit = -0.65 + 2.55 * angle - 0.088 * dist;
  if (input.isHeader) logit -= 0.65;
  if (input.nearestDefenderDist !== undefined) {
    logit += clamp((input.nearestDefenderDist - 2) * 0.12, -0.5, 0.3);
  }
  return clamp(sigmoid(logit), 0.005, 0.95);
}

export interface PassXpInput {
  distance: number;
  /** 0 = linha bloqueada, 1 = totalmente livre */
  openness: number;
  /** Distância do marcador mais próximo ao ponto de recepção (m) */
  receiverSpace: number;
  aerial?: boolean;
}

/** Probabilidade esperada de conclusão de passe (0..1). */
export function estimatePassCompletion(input: PassXpInput): number {
  let logit =
    2.3 -
    0.045 * input.distance +
    3.4 * (clamp(input.openness, 0, 1) - 0.5) +
    0.16 * clamp(input.receiverSpace - 2.5, -2.5, 4);
  if (input.aerial) logit -= 0.55;
  return clamp(sigmoid(logit), 0.03, 0.985);
}
