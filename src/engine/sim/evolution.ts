import { DEFAULT_AI_PROFILE, type AiTuningProfile } from '@/engine/ai/aiProfile';

/**
 * M6 — Núcleo do treinador evolutivo ((μ+λ) com elitismo, mutação gaussiana e cruzamento uniforme).
 * Puro e determinístico por `seed`; a função de aptidão é injetada (o runner headless na CLI,
 * uma função sintética nos testes).
 */

export type TunableKey = Exclude<keyof AiTuningProfile, 'name'>;

export interface ParamSpec {
  key: TunableKey;
  min: number;
  max: number;
  /** Desvio-padrão da mutação como fração da faixa (max - min) */
  sigma: number;
}

export const TUNABLE_PARAMS: readonly ParamSpec[] = [
  { key: 'carryCommitMinSec', min: 0.4, max: 1.6, sigma: 0.1 },
  { key: 'carryCommitMaxSec', min: 1.4, max: 4.0, sigma: 0.1 },
  { key: 'utilityHysteresis', min: 0.04, max: 0.3, sigma: 0.12 },
  { key: 'carrySpaceWeight', min: 0.7, max: 1.7, sigma: 0.1 },
  { key: 'throughPassWeight', min: 0.6, max: 1.7, sigma: 0.1 },
  { key: 'shortPassWeight', min: 0.6, max: 1.5, sigma: 0.1 },
  { key: 'switchPlayWeight', min: 0.4, max: 1.4, sigma: 0.1 },
  { key: 'crossWeight', min: 0.6, max: 1.8, sigma: 0.1 },
  { key: 'shootWeight', min: 1.0, max: 2.4, sigma: 0.1 },
  { key: 'maxShotDistance', min: 20, max: 32, sigma: 0.1 },
  { key: 'pressureRadius', min: 2.2, max: 4.4, sigma: 0.1 },
  { key: 'passSafetyMarginSec', min: 0.0, max: 0.2, sigma: 0.12 },
  { key: 'tackleAggression', min: 0.5, max: 1.4, sigma: 0.1 },
  { key: 'defensiveLineShift', min: -6, max: 6, sigma: 0.1 },
];

export interface EvolutionOptions {
  seed: number;
  generations: number;
  population: number;
  /** Quantidade de elites preservadas por geração */
  elites?: number;
  base?: AiTuningProfile;
  /** Mantém a mesma `evalSeed` em todas as gerações (elimina viés de "geração fácil" no elitismo) */
  fixedEvalSeed?: boolean;
  /** Força da mutação inicial da população (padrão 1.6; usar ~0.7 em fine-tuning) */
  initialStrength?: number;
  /** Aptidão (maior = melhor). `evalSeed` é igual para todos da mesma geração (ruído comum). */
  evaluate: (profile: AiTuningProfile, evalSeed: number) => number;
  onGeneration?: (info: GenerationInfo) => void;
}

export interface GenerationInfo {
  generation: number;
  bestFitness: number;
  meanFitness: number;
  best: AiTuningProfile;
}

export interface EvolutionResult {
  best: AiTuningProfile;
  bestFitness: number;
  history: GenerationInfo[];
}

export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number): number {
  const u = Math.max(1e-9, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function clampSpec(spec: ParamSpec, v: number): number {
  return Math.max(spec.min, Math.min(spec.max, v));
}

export function mutateProfile(
  parent: AiTuningProfile,
  rng: () => number,
  strength = 1,
): AiTuningProfile {
  const child: AiTuningProfile = { ...parent };
  for (const spec of TUNABLE_PARAMS) {
    // Cada gene muta com 45% de chance para manter passos interpretáveis
    if (rng() > 0.45) continue;
    const range = spec.max - spec.min;
    child[spec.key] = clampSpec(spec, parent[spec.key] + gaussian(rng) * spec.sigma * range * strength);
  }
  // Coerência: condução máxima nunca menor que a mínima
  if (child.carryCommitMaxSec < child.carryCommitMinSec + 0.4) {
    child.carryCommitMaxSec = child.carryCommitMinSec + 0.4;
  }
  return child;
}

export function crossoverProfiles(
  a: AiTuningProfile,
  b: AiTuningProfile,
  rng: () => number,
): AiTuningProfile {
  const child: AiTuningProfile = { ...a };
  for (const spec of TUNABLE_PARAMS) {
    child[spec.key] = rng() < 0.5 ? a[spec.key] : b[spec.key];
  }
  return child;
}

export function roundProfile(profile: AiTuningProfile): AiTuningProfile {
  const out: AiTuningProfile = { ...profile };
  for (const spec of TUNABLE_PARAMS) {
    out[spec.key] = Math.round(profile[spec.key] * 1000) / 1000;
  }
  return out;
}

export function evolveProfiles(options: EvolutionOptions): EvolutionResult {
  const rng = createRng(options.seed);
  const base = options.base ?? DEFAULT_AI_PROFILE;
  const elites = Math.max(1, Math.min(options.elites ?? 2, options.population - 1));
  const initStrength = options.initialStrength ?? 1.6;

  let population: AiTuningProfile[] = [base];
  while (population.length < options.population) {
    population.push(mutateProfile(base, rng, initStrength));
  }

  const history: GenerationInfo[] = [];
  let best = base;
  let bestFitness = -Infinity;

  for (let gen = 0; gen < options.generations; gen++) {
    const evalSeed = options.fixedEvalSeed
      ? options.seed * 1000
      : options.seed * 1000 + gen * 17;
    const scored = population
      .map((profile) => ({ profile, fitness: options.evaluate(profile, evalSeed) }))
      .sort((x, y) => y.fitness - x.fitness);

    const meanFitness = scored.reduce((s, e) => s + e.fitness, 0) / scored.length;
    const top = scored[0];
    if (top.fitness > bestFitness) {
      bestFitness = top.fitness;
      best = top.profile;
    }

    const info: GenerationInfo = {
      generation: gen + 1,
      bestFitness: top.fitness,
      meanFitness,
      best: top.profile,
    };
    history.push(info);
    options.onGeneration?.(info);

    if (gen === options.generations - 1) break;

    const next: AiTuningProfile[] = scored.slice(0, elites).map((e) => e.profile);
    const parentPool = scored.slice(0, Math.max(elites + 1, Math.ceil(scored.length / 2)));
    const strength = 1.2 - 0.7 * (gen / Math.max(1, options.generations - 1));
    while (next.length < options.population) {
      const pa = parentPool[Math.floor(rng() * parentPool.length)].profile;
      const pb = parentPool[Math.floor(rng() * parentPool.length)].profile;
      next.push(mutateProfile(crossoverProfiles(pa, pb, rng), rng, strength));
    }
    population = next;
  }

  return { best: roundProfile({ ...best, name: `${base.name}+evo` }), bestFitness, history };
}
