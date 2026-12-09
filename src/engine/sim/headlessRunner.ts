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
}

export interface HeadlessBatchOptions {
  matches: number;
  baseSeed?: number;
  halfDurationSeconds?: number;
  dt?: number;
  aiProfile?: AiTuningProfile;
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
      }),
    );
  }

  const elapsedMs = performance.now() - start;
  return aggregateBatchMetrics(results, elapsedMs);
}
