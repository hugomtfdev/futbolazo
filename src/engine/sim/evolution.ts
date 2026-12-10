import { DEFAULT_AI_PROFILE, type AiTuningProfile } from '@/engine/ai/aiProfile';

/**
 * M6 / T3 — Núcleo do treinador evolutivo ((μ+λ) com elitismo, mutação gaussiana,
 * cruzamento uniforme, multi-fidelidade, CRN rotativo e adaptação de passo 1/5).
 * Puro e determinístico por `seed`; a função de aptidão é injetada.
 */

export type TunableKey = Exclude<keyof AiTuningProfile, 'name'>;

export type ParamSubset = 'all' | 'attack' | 'defense' | 'passing';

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
  { key: 'passPowerScale', min: 0.88, max: 1.14, sigma: 0.1 },
  { key: 'tackleAggression', min: 0.5, max: 1.4, sigma: 0.1 },
  { key: 'defensiveLineShift', min: -6, max: 6, sigma: 0.1 },
];

const SUBSET_KEYS: Record<Exclude<ParamSubset, 'all'>, readonly TunableKey[]> = {
  attack: [
    'carryCommitMinSec',
    'carryCommitMaxSec',
    'carrySpaceWeight',
    'throughPassWeight',
    'crossWeight',
    'shootWeight',
    'maxShotDistance',
  ],
  defense: [
    'pressureRadius',
    'tackleAggression',
    'defensiveLineShift',
    'utilityHysteresis',
  ],
  passing: [
    'throughPassWeight',
    'shortPassWeight',
    'switchPlayWeight',
    'crossWeight',
    'passSafetyMarginSec',
    'passPowerScale',
  ],
};

export function getTunableParams(
  subset: ParamSubset = 'all',
): readonly ParamSpec[] {
  if (subset === 'all') return TUNABLE_PARAMS;
  const allowed = new Set<TunableKey>(SUBSET_KEYS[subset]);
  return TUNABLE_PARAMS.filter((spec) => allowed.has(spec.key));
}

export interface EvolutionOptions {
  seed: number;
  generations: number;
  population: number;
  /** Quantidade de elites preservadas por geração */
  elites?: number;
  base?: AiTuningProfile;
  subset?: ParamSubset;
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
  sigmaScale?: number;
  successRate?: number;
  promotedCount?: number;
}

export interface EvolutionResult {
  best: AiTuningProfile;
  bestFitness: number;
  history: GenerationInfo[];
}

export interface EvolutionCheckpoint {
  version: 2;
  generation: number;
  sigmaScale: number;
  population: AiTuningProfile[];
  best: AiTuningProfile;
  bestFitness: number;
  history: GenerationInfo[];
}

export interface AsyncEvolutionOptions {
  seed: number;
  generations: number;
  population: number;
  elites?: number;
  base?: AiTuningProfile;
  subset?: ParamSubset;
  /** Quando false (padrão), usa CRN rotativo por geração; quando true, fixa evalSeed */
  fixedEvalSeed?: boolean;
  initialStrength?: number;
  /** Fração da população promovida da triagem rápida para a avaliação completa (padrão 0.45) */
  promoteRatio?: number;
  initialState?: EvolutionCheckpoint;
  evaluateFastBatch?: (
    profiles: readonly AiTuningProfile[],
    evalSeed: number,
  ) => Promise<number[]>;
  evaluateFullBatch: (
    profiles: readonly AiTuningProfile[],
    evalSeed: number,
  ) => Promise<number[]>;
  onGeneration?: (info: GenerationInfo) => void;
  onCheckpoint?: (checkpoint: EvolutionCheckpoint) => void;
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
  params: readonly ParamSpec[] = TUNABLE_PARAMS,
): AiTuningProfile {
  const child: AiTuningProfile = { ...parent };
  for (const spec of params) {
    // Cada gene muta com 45% de chance para manter passos interpretáveis
    if (rng() > 0.45) continue;
    const range = spec.max - spec.min;
    child[spec.key] = clampSpec(
      spec,
      parent[spec.key] + gaussian(rng) * spec.sigma * range * strength,
    );
  }
  // Coerência: condução máxima nunca menor que a mínima
  if (child.carryCommitMaxSec < child.carryCommitMinSec + 0.4) {
    child.carryCommitMaxSec = Math.min(4.0, child.carryCommitMinSec + 0.4);
  }
  return child;
}

export function crossoverProfiles(
  a: AiTuningProfile,
  b: AiTuningProfile,
  rng: () => number,
  params: readonly ParamSpec[] = TUNABLE_PARAMS,
): AiTuningProfile {
  const child: AiTuningProfile = { ...a };
  for (const spec of params) {
    child[spec.key] = rng() < 0.5 ? a[spec.key] : b[spec.key];
  }
  if (child.carryCommitMaxSec < child.carryCommitMinSec + 0.4) {
    child.carryCommitMaxSec = Math.min(4.0, child.carryCommitMinSec + 0.4);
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

/** Hash determinístico dos genes e habilidades de goleiro (para cache de avaliação). */
export function hashProfile(profile: AiTuningProfile): string {
  const keys: TunableKey[] = [
    ...TUNABLE_PARAMS.map((s) => s.key),
    'passPowerScale',
    'userPassPriorityBonus',
    'gkReactionDelaySec',
    'gkCurveReadFactor',
    'gkMaxDiveSpeed',
    'gkReachScale',
  ];
  const seen = new Set<TunableKey>();
  const parts: string[] = [];
  for (const k of keys) {
    if (seen.has(k)) continue;
    seen.add(k);
    parts.push(`${k}:${Math.round(profile[k] * 1000)}`);
  }
  return parts.join('|');
}

export function evolveProfiles(options: EvolutionOptions): EvolutionResult {
  const rng = createRng(options.seed);
  const base = options.base ?? DEFAULT_AI_PROFILE;
  const activeParams = getTunableParams(options.subset ?? 'all');
  const elites = Math.max(1, Math.min(options.elites ?? 2, options.population - 1));
  const initStrength = options.initialStrength ?? 1.6;

  let population: AiTuningProfile[] = [base];
  while (population.length < options.population) {
    population.push(mutateProfile(base, rng, initStrength, activeParams));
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
    if (options.fixedEvalSeed ? top.fitness > bestFitness : true) {
      if (!options.fixedEvalSeed || top.fitness > bestFitness) {
        bestFitness = top.fitness;
        best = top.profile;
      }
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
      next.push(
        mutateProfile(
          crossoverProfiles(pa, pb, rng, activeParams),
          rng,
          strength,
          activeParams,
        ),
      );
    }
    population = next;
  }

  return { best: roundProfile({ ...best, name: `${base.name}+evo` }), bestFitness, history };
}

/**
 * Otimizador Evolutivo v2 (T3):
 * - Avaliação em lote assíncrona (pronta para worker_threads)
 * - Multi-fidelidade opcional (triagem rápida -> confirmação completa)
 * - CRN rotativo por geração (reavalia elites na mesma semente dos filhos)
 * - Adaptação de passo pela Regra do 1/5 de Rechenberg + checkpoint/resume
 */
export async function evolveProfilesAsync(
  options: AsyncEvolutionOptions,
): Promise<EvolutionResult> {
  const base = options.base ?? DEFAULT_AI_PROFILE;
  const activeParams = getTunableParams(options.subset ?? 'all');
  const elites = Math.max(1, Math.min(options.elites ?? 2, options.population - 1));
  const initStrength = options.initialStrength ?? 1.35;
  const promoteRatio = Math.max(0.2, Math.min(1, options.promoteRatio ?? 0.45));
  const fixedEvalSeed = options.fixedEvalSeed ?? false;

  const startGen = options.initialState?.generation ?? 0;
  const rng = createRng(options.seed + startGen * 1009);

  let sigmaScale = options.initialState?.sigmaScale ?? 1.0;
  let population: AiTuningProfile[];
  if (options.initialState?.population?.length) {
    population = options.initialState.population.map((p) => ({ ...p }));
  } else {
    population = [base];
    while (population.length < options.population) {
      population.push(mutateProfile(base, rng, initStrength, activeParams));
    }
  }

  const history: GenerationInfo[] = options.initialState
    ? [...options.initialState.history]
    : [];
  let best = options.initialState?.best ?? base;
  let bestFitness = options.initialState?.bestFitness ?? -Infinity;

  for (let gen = startGen; gen < options.generations; gen++) {
    const evalSeed = fixedEvalSeed
      ? options.seed * 1000
      : options.seed * 1000 + gen * 997;

    const eliteCountThisGen = gen === 0 ? 1 : elites;
    let promotedIndices: number[];

    if (options.evaluateFastBatch && population.length > elites + 1) {
      const fastScores = await options.evaluateFastBatch(population, evalSeed);
      const rankedIndices = population
        .map((_, idx) => ({ idx, score: fastScores[idx] ?? -Infinity }))
        .sort((a, b) => b.score - a.score)
        .map((e) => e.idx);

      const targetPromoted = Math.max(
        elites + 1,
        Math.min(population.length, Math.ceil(population.length * promoteRatio)),
      );
      const selected = new Set<number>();
      // Garante que as elites sobrevivam à triagem para manter comparação justa na mesma evalSeed
      for (let i = 0; i < Math.min(eliteCountThisGen, population.length); i++) {
        selected.add(i);
      }
      for (const idx of rankedIndices) {
        if (selected.size >= targetPromoted) break;
        selected.add(idx);
      }
      promotedIndices = Array.from(selected);
    } else {
      promotedIndices = population.map((_, idx) => idx);
    }

    const promotedProfiles = promotedIndices.map((idx) => population[idx]);
    const fullScores = await options.evaluateFullBatch(promotedProfiles, evalSeed);

    const scored = promotedIndices
      .map((popIdx, j) => ({
        popIdx,
        isElite: popIdx < eliteCountThisGen,
        profile: population[popIdx],
        fitness: fullScores[j] ?? -Infinity,
      }))
      .sort((x, y) => y.fitness - x.fitness);

    const meanFitness =
      scored.reduce((s, e) => s + e.fitness, 0) / Math.max(1, scored.length);
    const top = scored[0];

    if (!fixedEvalSeed || top.fitness > bestFitness) {
      bestFitness = top.fitness;
      best = top.profile;
    }

    // Regra do 1/5 de Rechenberg: mede quantos filhos superaram a melhor elite na mesma evalSeed
    const eliteEntries = scored.filter((e) => e.isElite);
    const eliteBaseline =
      eliteEntries.length > 0 ? eliteEntries[0].fitness : meanFitness;
    const totalChildren = Math.max(1, population.length - eliteCountThisGen);
    const improvedChildren = scored.filter(
      (e) => !e.isElite && e.fitness > eliteBaseline,
    ).length;
    const successRate = improvedChildren / totalChildren;

    if (successRate > 0.25) {
      sigmaScale = Math.min(1.8, Math.round(sigmaScale * 1.15 * 1000) / 1000);
    } else if (successRate < 0.15) {
      sigmaScale = Math.max(0.35, Math.round(sigmaScale * 0.85 * 1000) / 1000);
    }

    const info: GenerationInfo = {
      generation: gen + 1,
      bestFitness: top.fitness,
      meanFitness,
      best: top.profile,
      sigmaScale,
      successRate: Math.round(successRate * 1000) / 1000,
      promotedCount: promotedProfiles.length,
    };
    history.push(info);
    options.onGeneration?.(info);

    let nextPopulation: AiTuningProfile[];
    if (gen < options.generations - 1) {
      const next: AiTuningProfile[] = scored
        .slice(0, elites)
        .map((e) => e.profile);
      const parentPool = scored.slice(
        0,
        Math.max(elites + 1, Math.ceil(scored.length / 2)),
      );
      while (next.length < options.population) {
        const pa = parentPool[Math.floor(rng() * parentPool.length)].profile;
        const pb = parentPool[Math.floor(rng() * parentPool.length)].profile;
        next.push(
          roundProfile(
            mutateProfile(
              crossoverProfiles(pa, pb, rng, activeParams),
              rng,
              sigmaScale,
              activeParams,
            ),
          ),
        );
      }
      nextPopulation = next;
    } else {
      nextPopulation = population;
    }

    options.onCheckpoint?.({
      version: 2,
      generation: gen + 1,
      sigmaScale,
      population: nextPopulation.map((p) => ({ ...p })),
      best: roundProfile(best),
      bestFitness,
      history: history.map((h) => ({ ...h, best: { ...h.best } })),
    });

    population = nextPopulation;
  }

  return {
    best: roundProfile({ ...best, name: `${base.name}+evo` }),
    bestFitness,
    history,
  };
}
