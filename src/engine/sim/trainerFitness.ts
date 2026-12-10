import { buildPresetProfile, type TacticalStyle } from '@/engine/ai/aiPresets';
import { type AiTuningProfile } from '@/engine/ai/aiProfile';
import { TUNABLE_PARAMS } from '@/engine/sim/evolution';
import { type HeadlessMatchupSummary } from '@/engine/sim/headlessRunner';
import {
  aggregateBatchMetrics,
  type BatchMetricsSummary,
  type MatchMetrics,
} from '@/engine/sim/matchMetrics';

export interface FitnessBreakdown {
  total: number;
  competitiveScore: number;
  decisionScore: number;
  arcadeHealthScore: number;
  stabilityPenalty: number;
  regularizationPenalty: number;
}

export interface TrainerFitnessOptions {
  baseProfile?: AiTuningProfile;
  candidateProfile?: AiTuningProfile;
  /** Peso da regularização L2 em relação ao baseProfile (padrão 0) */
  regularizationWeight?: number;
  /** Quando true (modo mirror), redistribui os pesos para Decisão (55%) + Saúde Arcade (45%) */
  mirrorOnly?: boolean;
}

export interface DecisionMetricInputs {
  avgXgPerShot: number;
  passAccuracyPct: number;
  progressivePassesPerMatch: number;
  finalThirdEntriesPerMatch: number;
  turnoversPerMatch: number;
  avgPossessionDurationSec: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

/** Curva gaussiana contínua centrada em `ideal`, sem platô plano. */
export function gaussianPeak(value: number, ideal: number, width: number): number {
  const safeWidth = Math.max(1e-6, width);
  const diff = (value - ideal) / safeWidth;
  return Math.exp(-0.5 * diff * diff);
}

/** 1.0 até `idealMax`, depois decai suavemente em sino gaussiano. */
export function lowerIsBetter(
  value: number,
  idealMax: number,
  tolerance: number,
): number {
  if (value <= idealMax) return 1;
  return gaussianPeak(value, idealMax, tolerance);
}

/** Curva crescente suave sem platô duro até próximo de `target`. */
export function higherIsBetter(
  value: number,
  target: number,
  width: number,
): number {
  const safeTarget = Math.max(1e-6, target);
  const safeWidth = Math.max(1e-6, width);
  return clamp(sigmoid((value - safeTarget * 0.55) / safeWidth), 0, 1);
}

/**
 * Pilar Competitivo (0..100): mede pontos conquistados, saldo de gols e saldo de xG
 * nos confrontos diretos pareados (ida e volta).
 */
export function computeCompetitiveScore(
  matchups: readonly HeadlessMatchupSummary[],
): number {
  if (matchups.length === 0) return 0;

  let totalMatches = 0;
  let pointsSum = 0;
  let goalDiffSum = 0;
  let xgDiffSum = 0;

  for (const m of matchups) {
    const w = Math.max(1, m.matches);
    totalMatches += w;
    pointsSum += m.pointsPerMatch * w;
    goalDiffSum += m.goalDiffPerMatch * w;
    xgDiffSum += m.xgDiffPerMatch * w;
  }

  const avgPoints = pointsSum / totalMatches;
  const avgGoalDiff = goalDiffSum / totalMatches;
  const avgXgDiff = xgDiffSum / totalMatches;

  const ptsNorm = clamp(avgPoints / 3, 0, 1);
  const gdNorm = sigmoid(avgGoalDiff * 0.85);
  const xgdNorm = sigmoid(avgXgDiff * 1.15);

  return round2((ptsNorm * 0.45 + gdNorm * 0.25 + xgdNorm * 0.3) * 100);
}

/**
 * Pilar de Qualidade de Decisão Tática (0..100):
 * premia seleção de chutes (xG/chute), precisão e progressão de passes,
 * entradas no último terço, retenção sob pressão e duração saudável da posse.
 */
export function computeDecisionScore(stats: DecisionMetricInputs): number {
  const sXgShot = gaussianPeak(stats.avgXgPerShot, 0.22, 0.11);
  const sPassAcc = gaussianPeak(stats.passAccuracyPct, 74, 14);
  const sProgPass = higherIsBetter(stats.progressivePassesPerMatch, 8.5, 2.6);
  const sFinalThird = higherIsBetter(stats.finalThirdEntriesPerMatch, 12.0, 3.5);
  const sTurnovers = lowerIsBetter(stats.turnoversPerMatch, 18, 12);
  const sPossDur = gaussianPeak(stats.avgPossessionDurationSec, 1.65, 0.65);

  const score =
    (sXgShot * 0.25 +
      sPassAcc * 0.2 +
      sProgPass * 0.2 +
      sFinalThird * 0.15 +
      sTurnovers * 0.1 +
      sPossDur * 0.1) *
    100;

  return round2(clamp(score, 0, 100));
}

/**
 * Pilar de Saúde Arcade & Estabilidade (0..100 + penalidade de pior-caso):
 * substitui o platô largo do `arcadeQualityScore` por gradientes contínuos
 * e penaliza travamentos extremos (p90DeadlockSeconds) e alta variância.
 */
export function computeArcadeHealthScore(batch: BatchMetricsSummary): {
  score: number;
  stabilityPenalty: number;
} {
  const sGoals = gaussianPeak(batch.avgGoalsPerMatch, 3.0, 1.8);
  const sShots = gaussianPeak(batch.avgShotsPerMatch, 14.0, 6.5);
  const sGk = gaussianPeak(batch.avgGkSaveRatePct, 57.0, 18.0);
  const sLoose = gaussianPeak(batch.avgLooseBallPct, 28.0, 16.0);
  const sCrowd = lowerIsBetter(batch.avgCrowdingPairs, 1.6, 1.5);
  const sDeadlock = lowerIsBetter(batch.avgDeadlockSeconds, 0.8, 3.2);

  const score =
    (sGoals * 0.22 +
      sShots * 0.18 +
      sGk * 0.18 +
      sLoose * 0.14 +
      sCrowd * 0.14 +
      sDeadlock * 0.14) *
    100;

  let stabilityPenalty = 0;
  if (batch.p90DeadlockSeconds > 4.0) {
    stabilityPenalty += Math.min(12, (batch.p90DeadlockSeconds - 4.0) * 1.4);
  }
  if (batch.scoreStdDev > 8.0) {
    stabilityPenalty += Math.min(4, (batch.scoreStdDev - 8.0) * 0.4);
  }

  return {
    score: round2(clamp(score, 0, 100)),
    stabilityPenalty: round2(stabilityPenalty),
  };
}

/** Distância L2 normalizada (0..1) nos genes tunáveis entre dois perfis. */
export function computeProfileDistanceL2(
  a: AiTuningProfile,
  b: AiTuningProfile,
): number {
  let sumSq = 0;
  for (const spec of TUNABLE_PARAMS) {
    const range = Math.max(1e-6, spec.max - spec.min);
    const diff = (a[spec.key] - b[spec.key]) / range;
    sumSq += diff * diff;
  }
  return Math.sqrt(sumSq / TUNABLE_PARAMS.length);
}

function combineMatchupBatches(
  matchups: readonly HeadlessMatchupSummary[],
): BatchMetricsSummary {
  const allResults: MatchMetrics[] = [];
  let totalWall = 0;
  for (const m of matchups) {
    allResults.push(...m.batch.results);
    totalWall += m.batch.wallTimeMs;
  }
  return aggregateBatchMetrics(allResults, totalWall);
}

function computeRegularizationPenalty(options?: TrainerFitnessOptions): number {
  if (
    !options?.baseProfile ||
    !options?.candidateProfile ||
    !options.regularizationWeight ||
    options.regularizationWeight <= 0
  ) {
    return 0;
  }
  const dist = computeProfileDistanceL2(
    options.candidateProfile,
    options.baseProfile,
  );
  return round2(dist * options.regularizationWeight * 10);
}

/**
 * Aptidão composta (0..100) para treino competitivo (vs-base ou liga):
 * 45% Competitivo + 35% Decisão Tática + 20% Saúde Arcade - Penalidades.
 */
export function computeCompositeFitness(
  matchups: readonly HeadlessMatchupSummary[],
  options?: TrainerFitnessOptions,
): FitnessBreakdown {
  if (matchups.length === 0) {
    return {
      total: 0,
      competitiveScore: 0,
      decisionScore: 0,
      arcadeHealthScore: 0,
      stabilityPenalty: 0,
      regularizationPenalty: 0,
    };
  }

  const combinedBatch = combineMatchupBatches(matchups);
  let totalMatches = 0;
  let xgShotSum = 0;
  let passAccSum = 0;
  let progPassSum = 0;
  let finalThirdSum = 0;
  let turnoverSum = 0;

  for (const m of matchups) {
    const w = Math.max(1, m.matches);
    totalMatches += w;
    xgShotSum += m.avgXgPerShot * w;
    passAccSum += m.passAccuracyPct * w;
    progPassSum += m.progressivePassesPerMatch * w;
    finalThirdSum += m.finalThirdEntriesPerMatch * w;
    turnoverSum += m.turnoversPerMatch * w;
  }

  const competitiveScore = computeCompetitiveScore(matchups);
  const decisionScore = computeDecisionScore({
    avgXgPerShot: xgShotSum / totalMatches,
    passAccuracyPct: passAccSum / totalMatches,
    progressivePassesPerMatch: progPassSum / totalMatches,
    finalThirdEntriesPerMatch: finalThirdSum / totalMatches,
    turnoversPerMatch: turnoverSum / totalMatches,
    avgPossessionDurationSec: combinedBatch.avgPossessionDurationSec,
  });
  const { score: arcadeHealthScore, stabilityPenalty } =
    computeArcadeHealthScore(combinedBatch);
  const regularizationPenalty = computeRegularizationPenalty(options);

  const raw = options?.mirrorOnly
    ? decisionScore * 0.55 + arcadeHealthScore * 0.45
    : competitiveScore * 0.45 +
      decisionScore * 0.35 +
      arcadeHealthScore * 0.2;

  const total = round2(
    clamp(raw - stabilityPenalty - regularizationPenalty, 0, 100),
  );

  return {
    total,
    competitiveScore,
    decisionScore,
    arcadeHealthScore,
    stabilityPenalty,
    regularizationPenalty,
  };
}

/**
 * Aptidão para modo espelho (mirror): avalia Decisão (55%) + Saúde Arcade (45%)
 * sobre os dois times médios do lote.
 */
export function computeMirrorFitness(
  batch: BatchMetricsSummary,
  options?: TrainerFitnessOptions,
): FitnessBreakdown {
  const n = Math.max(1, batch.results.length);
  let turnoversSum = 0;
  for (const r of batch.results) {
    turnoversSum += (r.turnoversHome + r.turnoversAway) / 2;
  }

  const decisionScore = computeDecisionScore({
    avgXgPerShot: batch.avgXgPerShot,
    passAccuracyPct: batch.avgPassAccuracyPct,
    progressivePassesPerMatch: batch.avgProgressivePassesPerMatch / 2,
    finalThirdEntriesPerMatch: batch.avgFinalThirdEntriesPerMatch / 2,
    turnoversPerMatch: turnoversSum / n,
    avgPossessionDurationSec: batch.avgPossessionDurationSec,
  });
  const { score: arcadeHealthScore, stabilityPenalty } =
    computeArcadeHealthScore(batch);
  const regularizationPenalty = computeRegularizationPenalty(options);

  const total = round2(
    clamp(
      decisionScore * 0.55 +
        arcadeHealthScore * 0.45 -
        stabilityPenalty -
        regularizationPenalty,
      0,
      100,
    ),
  );

  return {
    total,
    competitiveScore: 0,
    decisionScore,
    arcadeHealthScore,
    stabilityPenalty,
    regularizationPenalty,
  };
}

/**
 * Gera 4 oponentes táticos (equilibrado, posse, contra-ataque e pressão)
 * preservando exatamente as habilidades de goleiro do perfil base.
 */
export function buildLeagueOpponents(base: AiTuningProfile): AiTuningProfile[] {
  const styles: TacticalStyle[] = ['possession', 'counter', 'press'];
  const ref = buildPresetProfile('B', 'balanced', base);
  const opponents: AiTuningProfile[] = [
    { ...base, name: `${base.name}-balanced` },
  ];

  for (const style of styles) {
    const styled = buildPresetProfile('B', style, base);
    const merged: AiTuningProfile = {
      ...base,
      name: `${base.name}-${style}`,
    };
    for (const spec of TUNABLE_PARAMS) {
      if (styled[spec.key] !== ref[spec.key]) {
        merged[spec.key] = styled[spec.key];
      }
    }
    opponents.push(merged);
  }

  return opponents;
}

export interface AcceptanceGateInput {
  baseFitness: number;
  candidateFitness: number;
  h2hMatchup?: HeadlessMatchupSummary | null;
  candidateBatch: BatchMetricsSummary;
  baseBatch?: BatchMetricsSummary | null;
  minMargin?: number;
}

export interface AcceptanceGateResult {
  accepted: boolean;
  reasons: string[];
}

/**
 * Portão estatístico de aceitação no hold-out:
 * exige ganho real de aptidão, desempenho mínimo em confronto direto (quando aplicável)
 * e zero regressão crítica em precisão de passe, taxa de defesas e deadlock p90.
 */
export function evaluateAcceptanceGate(
  input: AcceptanceGateInput,
): AcceptanceGateResult {
  const reasons: string[] = [];
  const margin = input.minMargin ?? 0.8;

  if (input.candidateFitness <= input.baseFitness + margin) {
    reasons.push(
      `Aptidão no hold-out (${input.candidateFitness.toFixed(2)}) não superou o base (${input.baseFitness.toFixed(2)}) pela margem mínima (+${margin.toFixed(1)}).`,
    );
  }

  if (input.h2hMatchup) {
    const { pointsPerMatch, xgDiffPerMatch } = input.h2hMatchup;
    const h2hOk =
      pointsPerMatch >= 1.5 ||
      (pointsPerMatch >= 1.35 && xgDiffPerMatch >= 0.05);
    if (!h2hOk) {
      reasons.push(
        `Confronto direto insuficiente vs base (${pointsPerMatch.toFixed(2)} pts/jogo, saldo xG ${xgDiffPerMatch >= 0 ? '+' : ''}${xgDiffPerMatch.toFixed(2)}).`,
      );
    }
  }

  if (input.candidateBatch.avgPassAccuracyPct < 58) {
    reasons.push(
      `Regressão crítica na precisão de passe (${input.candidateBatch.avgPassAccuracyPct}% < 58%).`,
    );
  }

  if (
    input.candidateBatch.avgGkSaveRatePct < 36 ||
    input.candidateBatch.avgGkSaveRatePct > 82
  ) {
    reasons.push(
      `Taxa de defesas dos goleiros fora da faixa saudável (${input.candidateBatch.avgGkSaveRatePct}%).`,
    );
  }

  const maxAllowedP90Deadlock = input.baseBatch
    ? Math.max(input.baseBatch.p90DeadlockSeconds + 2.0, 5.5)
    : 5.5;
  if (input.candidateBatch.p90DeadlockSeconds > maxAllowedP90Deadlock) {
    reasons.push(
      `Deadlock p90 elevado (${input.candidateBatch.p90DeadlockSeconds.toFixed(2)}s > ${maxAllowedP90Deadlock.toFixed(2)}s).`,
    );
  }

  return {
    accepted: reasons.length === 0,
    reasons,
  };
}
