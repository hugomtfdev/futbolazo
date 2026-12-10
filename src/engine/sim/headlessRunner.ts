import {
  IDLE_MATCH_INPUT,
  MatchSimulation,
} from '@/engine/match/matchSimulation';
import { type AiTuningProfile } from '@/engine/ai/aiProfile';
import {
  aggregateBatchMetrics,
  MatchTelemetryTracker,
  type BatchMetricsSummary,
  type MatchMetrics,
} from '@/engine/sim/matchMetrics';

export interface HeadlessMatchOptions {
  seed?: number;
  /** Duração real de cada tempo em segundos (padrão 90s = partida completa 0'-90') */
  halfDurationSeconds?: number;
  /** Timestep fixo em segundos (padrão 1/60) */
  dt?: number;
  /** Limite máximo de segurança em segundos simulados */
  maxSimulatedSeconds?: number;
  /** M6: perfil de IA (treinado/preset) usado pelos dois times */
  aiProfile?: AiTuningProfile;
  /** Perfil específico da IA do time da casa (sobrescreve `aiProfile`) */
  homeAiProfile?: AiTuningProfile;
  /** Perfil específico da IA do time visitante (sobrescreve `aiProfile`) */
  awayAiProfile?: AiTuningProfile;
}

export interface HeadlessBatchOptions {
  matches: number;
  baseSeed?: number;
  halfDurationSeconds?: number;
  dt?: number;
  aiProfile?: AiTuningProfile;
  homeAiProfile?: AiTuningProfile;
  awayAiProfile?: AiTuningProfile;
}

export interface HeadlessMatchupOptions {
  candidate: AiTuningProfile;
  opponent: AiTuningProfile;
  /** Número de pares ida+volta (cada par roda 2 jogos na mesma semente invertendo lados) */
  pairs: number;
  baseSeed?: number;
  halfDurationSeconds?: number;
  dt?: number;
}

export interface HeadlessMatchupSummary {
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  winRatePct: number;
  pointsPerMatch: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiffPerMatch: number;
  xgFor: number;
  xgAgainst: number;
  xgDiffPerMatch: number;
  avgXgPerShot: number;
  passAccuracyPct: number;
  progressivePassesPerMatch: number;
  finalThirdEntriesPerMatch: number;
  turnoversPerMatch: number;
  batch: BatchMetricsSummary;
}

const DEFAULT_DT = 1 / 60;

/**
 * Executa uma partida 11v11 completa (IA vs IA) sem DOM/Canvas/Audio
 * e retorna o relatório completo de métricas futebolísticas.
 */
export function runHeadlessMatch(
  options: HeadlessMatchOptions = {},
): MatchMetrics {
  const seed = options.seed ?? 1;
  const dt = options.dt ?? DEFAULT_DT;
  const halfDurationSeconds = options.halfDurationSeconds ?? 90;
  const maxSimulatedSeconds =
    options.maxSimulatedSeconds ?? halfDurationSeconds * 2 + 120;

  const sim = new MatchSimulation({
    mode: 'ai_vs_ai',
    seed,
    halfDurationSeconds,
    aiProfile: options.aiProfile,
    homeAiProfile: options.homeAiProfile,
    awayAiProfile: options.awayAiProfile,
  });
  const tracker = new MatchTelemetryTracker(seed);

  const maxTicks = Math.ceil(maxSimulatedSeconds / dt);

  for (let tick = 0; tick < maxTicks; tick++) {
    const events = sim.step(dt, IDLE_MATCH_INPUT);
    tracker.recordStep(sim, events, dt);

    if (sim.rules.phase === 'halftime') {
      sim.continueSecondHalf();
    } else if (sim.rules.phase === 'fulltime') {
      break;
    }
  }

  return tracker.finalize(sim);
}

/**
 * Executa um lote de N partidas IA vs IA em modo headless com sementes sequenciais
 * e agrega métricas estatísticas + diagnósticos automáticos.
 */
export function runHeadlessBatch(
  options: HeadlessBatchOptions,
): BatchMetricsSummary {
  const count = Math.max(1, Math.floor(options.matches));
  const baseSeed = options.baseSeed ?? 100;
  const start = performance.now();

  const results: MatchMetrics[] = [];
  for (let i = 0; i < count; i++) {
    results.push(
      runHeadlessMatch({
        seed: baseSeed + i * 7919,
        halfDurationSeconds: options.halfDurationSeconds,
        dt: options.dt,
        aiProfile: options.aiProfile,
        homeAiProfile: options.homeAiProfile,
        awayAiProfile: options.awayAiProfile,
      }),
    );
  }

  const elapsedMs = performance.now() - start;
  return aggregateBatchMetrics(results, elapsedMs);
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/**
 * Executa um confronto direto pareado (`pairs` x ida e volta na mesma semente)
 * entre `candidate` e `opponent`, eliminando viés de lado Norte/Sul.
 */
export function runHeadlessMatchup(
  options: HeadlessMatchupOptions,
): HeadlessMatchupSummary {
  const pairs = Math.max(1, Math.floor(options.pairs));
  const baseSeed = options.baseSeed ?? 100;
  const start = performance.now();

  const results: MatchMetrics[] = [];
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  let xgFor = 0;
  let xgAgainst = 0;
  let shotsFor = 0;
  let passesFor = 0;
  let passesCompletedFor = 0;
  let progressivePassesFor = 0;
  let finalThirdEntriesFor = 0;
  let turnoversFor = 0;

  for (let i = 0; i < pairs; i++) {
    const seed = baseSeed + i * 7919;

    // Ida: candidato joga em casa (ataca Norte)
    const homeLeg = runHeadlessMatch({
      seed,
      halfDurationSeconds: options.halfDurationSeconds,
      dt: options.dt,
      homeAiProfile: options.candidate,
      awayAiProfile: options.opponent,
    });
    results.push(homeLeg);
    if (homeLeg.homeGoals > homeLeg.awayGoals) wins++;
    else if (homeLeg.homeGoals < homeLeg.awayGoals) losses++;
    else draws++;
    goalsFor += homeLeg.homeGoals;
    goalsAgainst += homeLeg.awayGoals;
    xgFor += homeLeg.xgHome;
    xgAgainst += homeLeg.xgAway;
    shotsFor += homeLeg.shotsHome;
    passesFor += homeLeg.passesHome;
    passesCompletedFor += homeLeg.passesCompletedHome;
    progressivePassesFor += homeLeg.progressivePassesHome;
    finalThirdEntriesFor += homeLeg.finalThirdEntriesHome;
    turnoversFor += homeLeg.turnoversHome;

    // Volta: candidato joga como visitante (ataca Sul) na mesma semente
    const awayLeg = runHeadlessMatch({
      seed,
      halfDurationSeconds: options.halfDurationSeconds,
      dt: options.dt,
      homeAiProfile: options.opponent,
      awayAiProfile: options.candidate,
    });
    results.push(awayLeg);
    if (awayLeg.awayGoals > awayLeg.homeGoals) wins++;
    else if (awayLeg.awayGoals < awayLeg.homeGoals) losses++;
    else draws++;
    goalsFor += awayLeg.awayGoals;
    goalsAgainst += awayLeg.homeGoals;
    xgFor += awayLeg.xgAway;
    xgAgainst += awayLeg.xgHome;
    shotsFor += awayLeg.shotsAway;
    passesFor += awayLeg.passesAway;
    passesCompletedFor += awayLeg.passesCompletedAway;
    progressivePassesFor += awayLeg.progressivePassesAway;
    finalThirdEntriesFor += awayLeg.finalThirdEntriesAway;
    turnoversFor += awayLeg.turnoversAway;
  }

  const elapsedMs = performance.now() - start;
  const batch = aggregateBatchMetrics(results, elapsedMs);
  const matches = results.length;

  return {
    matches,
    wins,
    draws,
    losses,
    winRatePct: round1((wins / matches) * 100),
    pointsPerMatch: round2((wins * 3 + draws) / matches),
    goalsFor,
    goalsAgainst,
    goalDiffPerMatch: round2((goalsFor - goalsAgainst) / matches),
    xgFor: round2(xgFor),
    xgAgainst: round2(xgAgainst),
    xgDiffPerMatch: round2((xgFor - xgAgainst) / matches),
    avgXgPerShot: shotsFor > 0 ? round3(xgFor / shotsFor) : 0,
    passAccuracyPct: passesFor > 0 ? round1((passesCompletedFor / passesFor) * 100) : 0,
    progressivePassesPerMatch: round1(progressivePassesFor / matches),
    finalThirdEntriesPerMatch: round1(finalThirdEntriesFor / matches),
    turnoversPerMatch: round1(turnoversFor / matches),
    batch,
  };
}
