import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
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
  const o = {
    generations: 6,
    population: 8,
    matches: 8,
    half: 60,
    seed: 7,
    holdout: 12,
    base: null,
    rotateSeeds: false,
  };
  for (const a of argv) {
    if (a === '--rotate-seeds') {
      o.rotateSeeds = true;
      continue;
    }
    const eqIdx = a.indexOf('=');
    if (eqIdx < 0) continue;
    const k = a.slice(0, eqIdx).replace(/^--/, '');
    const v = a.slice(eqIdx + 1);
    if (k === 'base') {
      o.base = v;
    } else {
      const n = Number.parseInt(v, 10);
      if (k in o && Number.isFinite(n)) o[k] = n;
    }
  }
  return o;
}

const args = parseArgs(process.argv.slice(2));
const { evolveProfiles } = await import('@/engine/sim/evolution');
const { runHeadlessBatch } = await import('@/engine/sim/headlessRunner');
const { DEFAULT_AI_PROFILE } = await import('@/engine/ai/aiProfile');

/**
 * Aptidão: Arcade Quality Score médio (0..100) sobre `matches` partidas com ruído comum entre candidatos.
 * (xG é apenas reportado: com a calibração atual ele fica longe do alvo e não discrimina perfis.)
 */
function fitness(profile, evalSeed, matches = args.matches) {
  const s = runHeadlessBatch({
    matches,
    baseSeed: evalSeed,
    halfDurationSeconds: args.half,
    aiProfile: profile,
  });
  return s.arcadeQualityScore;
}

let baseProfile = DEFAULT_AI_PROFILE;
if (args.base) {
  const raw = JSON.parse(readFileSync(path.resolve(projectRoot, args.base), 'utf8'));
  baseProfile = raw.profile ?? raw;
}

console.log(`\n=== TREINADOR EVOLUTIVO FUTBOLAZO ===`);
console.log(
  `Gerações: ${args.generations} | População: ${args.population} | ${args.matches} jogos x ${args.half * 2}s por avaliação | seed ${args.seed} | ${args.rotateSeeds ? 'sementes rotativas' : 'semente fixa'}`,
);

const start = performance.now();
const baseFit = fitness(baseProfile, args.seed * 1000);
console.log(`Perfil base (${baseProfile.name}) — aptidão: ${baseFit.toFixed(1)}\n`);

const result = evolveProfiles({
  seed: args.seed,
  generations: args.generations,
  population: args.population,
  base: baseProfile,
  fixedEvalSeed: !args.rotateSeeds,
  initialStrength: args.base ? 0.75 : 1.4,
  evaluate: fitness,
  onGeneration: (g) => {
    console.log(`Geração ${g.generation}: melhor ${g.bestFitness.toFixed(1)} | média ${g.meanFitness.toFixed(1)}`);
  },
});

// Reavalia base e melhor em uma semente independente para evitar viés de seleção
const holdoutSeed = args.seed * 1000 + 99991;
const baseHold = fitness(baseProfile, holdoutSeed, args.holdout);
const bestHold = fitness(result.best, holdoutSeed, args.holdout);
console.log(`\nHold-out (semente independente): base ${baseHold.toFixed(1)} -> treinado ${bestHold.toFixed(1)}`);

const outDir = path.join(__dirname, 'output');
mkdirSync(outDir, { recursive: true });
const payload = {
  trainedAt: new Date().toISOString(),
  options: args,
  baseFitness: baseHold,
  bestFitness: bestHold,
  accepted: bestHold > baseHold + 1.0,
  profile: result.best,
};
writeFileSync(path.join(outDir, 'best-profile.json'), JSON.stringify(payload, null, 2));
console.log(`Tempo: ${((performance.now() - start) / 1000).toFixed(0)}s | ${bestHold > baseHold + 1.0 ? 'ACEITO' : 'REJEITADO (não superou o base com margem de +1.0 no hold-out)'}`);
console.log(`Salvo em tools/ai-trainer/output/best-profile.json`);
console.log(JSON.stringify(result.best, null, 2));
