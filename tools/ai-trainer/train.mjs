import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..', '..');
const srcRoot = path.join(projectRoot, 'src');

function resolveTsFile(basePath) {
  for (const c of [basePath, `${basePath}.ts`, `${basePath}.tsx`, path.join(basePath, 'index.ts')]) {
    if (existsSync(c)) return pathToFileURL(c).href;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const url = resolveTsFile(path.join(srcRoot, specifier.slice(2)));
      if (url) return { url, shortCircuit: true };
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const url = resolveTsFile(path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier));
      if (url) return { url, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

function parseArgs(argv) {
  const defaultWorkers = Math.max(1, Math.min(os.cpus().length, 8));
  const o = {
    mode: 'vs-base',
    generations: 6,
    population: 10,
    workers: defaultWorkers,
    fastPairs: 2,
    fullPairs: 4,
    fastMatches: 4,
    fullMatches: 8,
    fastHalf: 60,
    half: 90,
    holdout: 12,
    seed: 7,
    fixedSeed: false,
    subset: 'all',
    preset: null,
    base: null,
    reg: 1.0,
    promoteRatio: 0.45,
    resume: false,
    out: path.join(__dirname, 'output', 'best-profile.json'),
  };

  for (const a of argv) {
    if (a === '--fixed-seed') {
      o.fixedSeed = true;
      continue;
    }
    if (a === '--rotate-seeds') {
      o.fixedSeed = false;
      continue;
    }
    if (a === '--resume') {
      o.resume = true;
      continue;
    }
    const eqIdx = a.indexOf('=');
    if (eqIdx < 0) continue;
    const rawKey = a.slice(0, eqIdx).replace(/^--/, '');
    const v = a.slice(eqIdx + 1);

    if (rawKey === 'mode' && ['vs-base', 'league', 'mirror'].includes(v)) {
      o.mode = v;
    } else if (rawKey === 'subset' && ['all', 'attack', 'defense', 'passing'].includes(v)) {
      o.subset = v;
    } else if (rawKey === 'base') {
      o.base = v;
    } else if (rawKey === 'preset') {
      o.preset = v;
    } else if (rawKey === 'out') {
      o.out = path.resolve(projectRoot, v);
    } else if (rawKey === 'reg' || rawKey === 'promote-ratio') {
      const f = Number.parseFloat(v);
      if (Number.isFinite(f)) {
        if (rawKey === 'reg') o.reg = Math.max(0, f);
        else o.promoteRatio = Math.max(0.2, Math.min(1, f));
      }
    } else {
      const n = Number.parseInt(v, 10);
      if (!Number.isFinite(n)) continue;
      if (rawKey === 'generations') o.generations = Math.max(1, n);
      else if (rawKey === 'population') o.population = Math.max(3, n);
      else if (rawKey === 'workers') o.workers = Math.max(1, n);
      else if (rawKey === 'fast-pairs') o.fastPairs = Math.max(1, n);
      else if (rawKey === 'full-pairs') o.fullPairs = Math.max(1, n);
      else if (rawKey === 'fast-matches') o.fastMatches = Math.max(1, n);
      else if (rawKey === 'full-matches') o.fullMatches = Math.max(1, n);
      else if (rawKey === 'fast-half') o.fastHalf = Math.max(15, n);
      else if (rawKey === 'half') o.half = Math.max(15, n);
      else if (rawKey === 'holdout') o.holdout = Math.max(2, n);
      else if (rawKey === 'seed') o.seed = n;
      else if (rawKey === 'matches') {
        o.fullMatches = Math.max(1, n);
        o.fullPairs = Math.max(1, Math.floor(n / 2));
      }
    }
  }
  return o;
}

const args = parseArgs(process.argv.slice(2));
const { evolveProfilesAsync, hashProfile, getTunableParams } = await import('@/engine/sim/evolution');
const { aggregateBatchMetrics } = await import('@/engine/sim/matchMetrics');
const {
  buildLeagueOpponents,
  computeCompositeFitness,
  computeMirrorFitness,
  evaluateAcceptanceGate,
} = await import('@/engine/sim/trainerFitness');
const { DEFAULT_AI_PROFILE } = await import('@/engine/ai/aiProfile');
const { buildPresetProfile } = await import('@/engine/ai/aiPresets');
const { TrainerWorkerPool } = await import('./workerPool.mjs');

let baseProfile = DEFAULT_AI_PROFILE;
if (args.preset) {
  const [tierRaw, styleRaw = 'balanced'] = args.preset.split(':');
  const tier = tierRaw.toUpperCase();
  if (!['D', 'C', 'B', 'A'].includes(tier)) {
    throw new Error(`Tier inválido em --preset=${args.preset}. Use D, C, B ou A.`);
  }
  baseProfile = buildPresetProfile(tier, styleRaw);
}
if (args.base) {
  const raw = JSON.parse(readFileSync(path.resolve(projectRoot, args.base), 'utf8'));
  baseProfile = raw.profile ?? raw;
}

const outDir = path.dirname(args.out);
const checkpointPath = path.join(outDir, 'checkpoint.json');
mkdirSync(outDir, { recursive: true });

let initialState;
if (args.resume && existsSync(checkpointPath)) {
  const cpRaw = JSON.parse(readFileSync(checkpointPath, 'utf8'));
  if (
    cpRaw?.version === 2 &&
    cpRaw?.meta?.mode === args.mode &&
    cpRaw?.meta?.seed === args.seed &&
    cpRaw?.meta?.subset === args.subset &&
    cpRaw?.checkpoint?.generation < args.generations
  ) {
    initialState = cpRaw.checkpoint;
    console.log(
      `Retomando checkpoint da geração ${initialState.generation}/${args.generations} (sigma=${initialState.sigmaScale.toFixed(2)})...`,
    );
  }
}

const leagueOpponents = args.mode === 'league' ? buildLeagueOpponents(baseProfile) : [];
const evalCache = new Map();
let cacheHits = 0;
let totalSimulatedMatches = 0;

function mergeMatchupBatches(matchups) {
  const allResults = [];
  let wall = 0;
  for (const m of matchups) {
    allResults.push(...m.batch.results);
    wall += m.batch.wallTimeMs;
  }
  return aggregateBatchMetrics(allResults, wall);
}

async function evaluateCandidates(pool, profiles, evalSeed, stage) {
  const isFast = stage === 'fast';
  const half = isFast ? args.fastHalf : args.half;
  const pairs =
    stage === 'holdout'
      ? Math.max(1, Math.floor(args.holdout / 2))
      : isFast
        ? args.fastPairs
        : args.fullPairs;
  const matches =
    stage === 'holdout'
      ? args.holdout
      : isFast
        ? args.fastMatches
        : args.fullMatches;

  const outputs = new Array(profiles.length);
  const pendingJobs = [];

  for (let i = 0; i < profiles.length; i++) {
    const profile = profiles[i];
    const cacheKey = `${stage}:${args.mode}:${evalSeed}:${pairs}:${matches}:${half}:${hashProfile(profile)}`;
    const cached = evalCache.get(cacheKey);
    if (cached) {
      cacheHits++;
      outputs[i] = cached;
      continue;
    }

    if (args.mode === 'mirror') {
      const promise = pool
        .run({
          kind: 'batch',
          payload: {
            matches,
            baseSeed: evalSeed,
            halfDurationSeconds: half,
            aiProfile: profile,
          },
        })
        .then((batch) => {
          totalSimulatedMatches += batch.matches;
          const breakdown = computeMirrorFitness(batch, {
            baseProfile,
            candidateProfile: profile,
            regularizationWeight: args.reg,
          });
          const entry = {
            fitness: breakdown.total,
            breakdown,
            batch,
            matchups: [],
          };
          evalCache.set(cacheKey, entry);
          outputs[i] = entry;
        });
      pendingJobs.push(promise);
    } else if (args.mode === 'vs-base') {
      const promise = pool
        .run({
          kind: 'matchup',
          payload: {
            candidate: profile,
            opponent: baseProfile,
            pairs,
            baseSeed: evalSeed,
            halfDurationSeconds: half,
          },
        })
        .then((matchup) => {
          totalSimulatedMatches += matchup.matches;
          const breakdown = computeCompositeFitness([matchup], {
            baseProfile,
            candidateProfile: profile,
            regularizationWeight: args.reg,
          });
          const entry = {
            fitness: breakdown.total,
            breakdown,
            batch: matchup.batch,
            matchups: [matchup],
          };
          evalCache.set(cacheKey, entry);
          outputs[i] = entry;
        });
      pendingJobs.push(promise);
    } else {
      // Modo league: enfrenta os 4 estilos preservando o goleiro base
      const pairsPerOpp = Math.max(1, Math.ceil(pairs / 2));
      const oppPromises = leagueOpponents.map((opponent, oppIdx) =>
        pool.run({
          kind: 'matchup',
          payload: {
            candidate: profile,
            opponent,
            pairs: pairsPerOpp,
            baseSeed: evalSeed + oppIdx * 1009,
            halfDurationSeconds: half,
          },
        }),
      );
      const promise = Promise.all(oppPromises).then((matchups) => {
        for (const m of matchups) totalSimulatedMatches += m.matches;
        const breakdown = computeCompositeFitness(matchups, {
          baseProfile,
          candidateProfile: profile,
          regularizationWeight: args.reg,
        });
        const entry = {
          fitness: breakdown.total,
          breakdown,
          batch: mergeMatchupBatches(matchups),
          matchups,
        };
        evalCache.set(cacheKey, entry);
        outputs[i] = entry;
      });
      pendingJobs.push(promise);
    }
  }

  await Promise.all(pendingJobs);
  return outputs;
}

function summarizeMatchups(matchups) {
  if (!matchups || matchups.length === 0) return null;
  let matches = 0;
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  let xgFor = 0;
  let xgAgainst = 0;
  let passAccWeighted = 0;
  let progWeighted = 0;
  let thirdWeighted = 0;
  let xgShotWeighted = 0;

  for (const m of matchups) {
    matches += m.matches;
    wins += m.wins;
    draws += m.draws;
    losses += m.losses;
    goalsFor += m.goalsFor;
    goalsAgainst += m.goalsAgainst;
    xgFor += m.xgFor;
    xgAgainst += m.xgAgainst;
    passAccWeighted += m.passAccuracyPct * m.matches;
    progWeighted += m.progressivePassesPerMatch * m.matches;
    thirdWeighted += m.finalThirdEntriesPerMatch * m.matches;
    xgShotWeighted += m.avgXgPerShot * m.matches;
  }

  return {
    matches,
    wins,
    draws,
    losses,
    pointsPerMatch: (wins * 3 + draws) / Math.max(1, matches),
    goalsFor,
    goalsAgainst,
    xgFor,
    xgAgainst,
    xgDiffPerMatch: (xgFor - xgAgainst) / Math.max(1, matches),
    avgXgPerShot: xgShotWeighted / Math.max(1, matches),
    passAccuracyPct: passAccWeighted / Math.max(1, matches),
    progressivePassesPerMatch: progWeighted / Math.max(1, matches),
    finalThirdEntriesPerMatch: thirdWeighted / Math.max(1, matches),
  };
}

function printComparisonReport(baseEval, bestEval, h2hHoldout, baseProf, bestProf) {
  const bBatch = baseEval.batch;
  const tBatch = bestEval.batch;
  const bAgg = summarizeMatchups(baseEval.matchups);
  const tAgg = summarizeMatchups(bestEval.matchups);

  const row = (label, a, b) =>
    console.log(`  ${label.padEnd(26)} ${String(a).padStart(14)}  ->  ${String(b).padStart(14)}`);

  console.log('\n------------------- COMPARATIVO HOLD-OUT (BASE -> TREINADO) -------------------');
  row('Aptidão Composta', baseEval.fitness.toFixed(2), bestEval.fitness.toFixed(2));
  row('  • Competitivo (45%)', baseEval.breakdown.competitiveScore.toFixed(1), bestEval.breakdown.competitiveScore.toFixed(1));
  row('  • Decisão (35%)', baseEval.breakdown.decisionScore.toFixed(1), bestEval.breakdown.decisionScore.toFixed(1));
  row('  • Saúde Arcade (20%)', baseEval.breakdown.arcadeHealthScore.toFixed(1), bestEval.breakdown.arcadeHealthScore.toFixed(1));
  row('  • Penal. Estabil./Reg.', `${baseEval.breakdown.stabilityPenalty.toFixed(1)}/${baseEval.breakdown.regularizationPenalty.toFixed(1)}`, `${bestEval.breakdown.stabilityPenalty.toFixed(1)}/${bestEval.breakdown.regularizationPenalty.toFixed(1)}`);

  if (bAgg && tAgg) {
    row('Desempenho (V/E/D)', `${bAgg.wins}/${bAgg.draws}/${bAgg.losses}`, `${tAgg.wins}/${tAgg.draws}/${tAgg.losses}`);
    row('Pontos / jogo', bAgg.pointsPerMatch.toFixed(2), tAgg.pointsPerMatch.toFixed(2));
    row('Saldo xG / jogo', ((bAgg.xgFor - bAgg.xgAgainst) / bAgg.matches).toFixed(2), tAgg.xgDiffPerMatch.toFixed(2));
    row('xG / chute (time)', bAgg.avgXgPerShot.toFixed(3), tAgg.avgXgPerShot.toFixed(3));
    row('Passes prog. / jogo', bAgg.progressivePassesPerMatch.toFixed(1), tAgg.progressivePassesPerMatch.toFixed(1));
    row('Entradas últ. terço', bAgg.finalThirdEntriesPerMatch.toFixed(1), tAgg.finalThirdEntriesPerMatch.toFixed(1));
  } else {
    row('xG / chute (lote)', bBatch.avgXgPerShot.toFixed(3), tBatch.avgXgPerShot.toFixed(3));
    row('Passes prog. / jogo', bBatch.avgProgressivePassesPerMatch.toFixed(1), tBatch.avgProgressivePassesPerMatch.toFixed(1));
    row('Entradas últ. terço', bBatch.avgFinalThirdEntriesPerMatch.toFixed(1), tBatch.avgFinalThirdEntriesPerMatch.toFixed(1));
  }

  if (h2hHoldout) {
    console.log(
      `  H2H Direto vs Base:       ${h2hHoldout.wins}V ${h2hHoldout.draws}E ${h2hHoldout.losses}D | ${h2hHoldout.pointsPerMatch.toFixed(2)} pts/jogo | Gols ${h2hHoldout.goalsFor}-${h2hHoldout.goalsAgainst} | xG ${h2hHoldout.xgFor.toFixed(2)}-${h2hHoldout.xgAgainst.toFixed(2)}`,
    );
  }

  row('Gols / jogo (lote)', bBatch.avgGoalsPerMatch.toFixed(2), tBatch.avgGoalsPerMatch.toFixed(2));
  row('Precisão de passe', `${bBatch.avgPassAccuracyPct}%`, `${tBatch.avgPassAccuracyPct}%`);
  row('Save Rate GK', `${bBatch.avgGkSaveRatePct}%`, `${tBatch.avgGkSaveRatePct}%`);
  row('Deadlock p90 / média', `${bBatch.p90DeadlockSeconds}s/${bBatch.avgDeadlockSeconds}s`, `${tBatch.p90DeadlockSeconds}s/${tBatch.avgDeadlockSeconds}s`);
  row('Arcade Quality Score', bBatch.arcadeQualityScore.toFixed(1), tBatch.arcadeQualityScore.toFixed(1));

  console.log('\n----------------------------- DIFF DOS GENES ALTERADOS -----------------------------');
  const activeParams = getTunableParams(args.subset);
  let changes = 0;
  for (const spec of activeParams) {
    const a = baseProf[spec.key];
    const b = bestProf[spec.key];
    if (Math.abs(a - b) < 1e-4) continue;
    changes++;
    const pct = Math.abs(a) > 1e-6 ? (((b - a) / Math.abs(a)) * 100).toFixed(1) : 'n/a';
    const sign = b >= a ? '+' : '';
    console.log(`  ${spec.key.padEnd(22)} ${a.toFixed(3).padStart(8)} -> ${b.toFixed(3).padStart(8)}  (${sign}${pct}%)`);
  }
  if (changes === 0) {
    console.log('  (Nenhum gene alterado em relação ao perfil base)');
  }
}

console.log('\n=== TREINADOR EVOLUTIVO FUTBOLAZO v2 ===');
console.log(
  `Modo: ${args.mode} | Base: ${baseProfile.name} | Subset: ${args.subset} | Workers: ${args.workers}`,
);
console.log(
  `Gerações: ${args.generations} | População: ${args.population} (promote ${(args.promoteRatio * 100).toFixed(0)}%) | ${args.fixedSeed ? 'Semente fixa' : 'CRN rotativo'} | seed ${args.seed}`,
);
if (args.mode === 'mirror') {
  console.log(
    `Fidelidade: rápido ${args.fastMatches}x${args.fastHalf * 2}s -> completo ${args.fullMatches}x${args.half * 2}s | Hold-out ${args.holdout}x${args.half * 2}s`,
  );
} else {
  console.log(
    `Fidelidade: rápido ${args.fastPairs} pares (${args.fastHalf * 2}s) -> completo ${args.fullPairs} pares (${args.half * 2}s) | Hold-out ${Math.floor(args.holdout / 2)} pares (${args.half * 2}s)`,
  );
}

const pool = new TrainerWorkerPool(args.workers);
const start = performance.now();

try {
  const [baseInitial] = await evaluateCandidates(pool, [baseProfile], args.seed * 1000, 'full');
  console.log(
    `\nBase (${baseProfile.name}) — aptidão inicial: ${baseInitial.fitness.toFixed(2)} (Comp ${baseInitial.breakdown.competitiveScore.toFixed(1)} | Dec ${baseInitial.breakdown.decisionScore.toFixed(1)} | Arc ${baseInitial.breakdown.arcadeHealthScore.toFixed(1)})\n`,
  );

  const result = await evolveProfilesAsync({
    seed: args.seed,
    generations: args.generations,
    population: args.population,
    base: baseProfile,
    subset: args.subset,
    fixedEvalSeed: args.fixedSeed,
    initialStrength: args.base || args.preset ? 0.75 : 1.3,
    promoteRatio: args.promoteRatio,
    initialState,
    evaluateFastBatch: async (profiles, evalSeed) => {
      const res = await evaluateCandidates(pool, profiles, evalSeed, 'fast');
      return res.map((r) => r.fitness);
    },
    evaluateFullBatch: async (profiles, evalSeed) => {
      const res = await evaluateCandidates(pool, profiles, evalSeed, 'full');
      return res.map((r) => r.fitness);
    },
    onGeneration: (g) => {
      const pctSucc = g.successRate !== undefined ? `${(g.successRate * 100).toFixed(0)}%` : '-';
      console.log(
        `Geração ${String(g.generation).padStart(2)}: melhor ${g.bestFitness.toFixed(2)} | média ${g.meanFitness.toFixed(2)} | promovidos ${g.promotedCount ?? args.population} | sigma ${(g.sigmaScale ?? 1).toFixed(2)} (sucesso ${pctSucc})`,
      );
    },
    onCheckpoint: (cp) => {
      writeFileSync(
        checkpointPath,
        JSON.stringify(
          {
            version: 2,
            savedAt: new Date().toISOString(),
            meta: {
              mode: args.mode,
              seed: args.seed,
              subset: args.subset,
              baseName: baseProfile.name,
            },
            checkpoint: cp,
          },
          null,
          2,
        ),
      );
    },
  });

  // Hold-out independente pareado
  const holdoutSeed = args.seed * 1000 + 99991;
  const holdoutPairs = Math.max(1, Math.floor(args.holdout / 2));
  const holdoutEvalPromise = evaluateCandidates(
    pool,
    [baseProfile, result.best],
    holdoutSeed,
    'holdout',
  );
  const h2hPromise =
    args.mode === 'vs-base'
      ? Promise.resolve(null)
      : pool
          .run({
            kind: 'matchup',
            payload: {
              candidate: result.best,
              opponent: baseProfile,
              pairs: holdoutPairs,
              baseSeed: holdoutSeed + 5003,
              halfDurationSeconds: args.half,
            },
          })
          .then((m) => {
            totalSimulatedMatches += m.matches;
            return m;
          });

  const [[baseHold, bestHold], extraH2h] = await Promise.all([
    holdoutEvalPromise,
    h2hPromise,
  ]);
  const h2hHoldout = args.mode === 'vs-base' ? bestHold.matchups[0] : extraH2h;

  const gate = evaluateAcceptanceGate({
    baseFitness: baseHold.fitness,
    candidateFitness: bestHold.fitness,
    h2hMatchup: h2hHoldout,
    candidateBatch: bestHold.batch,
    baseBatch: baseHold.batch,
  });

  printComparisonReport(baseHold, bestHold, h2hHoldout, baseProfile, result.best);

  const payload = {
    trainedAt: new Date().toISOString(),
    options: args,
    baseFitness: baseHold.fitness,
    bestFitness: bestHold.fitness,
    baseBreakdown: baseHold.breakdown,
    bestBreakdown: bestHold.breakdown,
    h2hHoldout: h2hHoldout
      ? {
          matches: h2hHoldout.matches,
          wins: h2hHoldout.wins,
          draws: h2hHoldout.draws,
          losses: h2hHoldout.losses,
          pointsPerMatch: h2hHoldout.pointsPerMatch,
          goalDiffPerMatch: h2hHoldout.goalDiffPerMatch,
          xgDiffPerMatch: h2hHoldout.xgDiffPerMatch,
        }
      : null,
    accepted: gate.accepted,
    reasons: gate.reasons,
    profile: result.best,
  };

  writeFileSync(args.out, JSON.stringify(payload, null, 2));
  const elapsedSec = ((performance.now() - start) / 1000).toFixed(1);
  console.log(
    `\nTempo: ${elapsedSec}s | Partidas simuladas: ${totalSimulatedMatches} | Cache hits: ${cacheHits}`,
  );
  console.log(
    `Decisão do portão: ${gate.accepted ? 'ACEITO' : 'REJEITADO'}`,
  );
  for (const reason of gate.reasons) {
    console.log(`  • ${reason}`);
  }
  console.log(`Salvo em ${path.relative(projectRoot, args.out)}`);
} finally {
  await pool.close();
}
