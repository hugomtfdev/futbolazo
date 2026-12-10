import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..', '..');
const srcRoot = path.join(projectRoot, 'src');

function resolveTsFile(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    path.join(basePath, 'index.ts'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return pathToFileURL(candidate).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const target = path.join(srcRoot, specifier.slice(2));
      const resolvedUrl = resolveTsFile(target);
      if (resolvedUrl) {
        return { url: resolvedUrl, shortCircuit: true };
      }
    }
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL?.startsWith('file:')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const target = path.resolve(parentDir, specifier);
      const resolvedUrl = resolveTsFile(target);
      if (resolvedUrl) {
        return { url: resolvedUrl, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

function parseArgs(argv) {
  const opts = {
    matches: 10,
    seed: 100,
    halfSeconds: 90,
    json: false,
    profile: null,
    homeProfile: null,
    awayProfile: null,
  };
  for (const arg of argv) {
    if (arg === '--json') {
      opts.json = true;
    } else if (arg.startsWith('--profile=')) {
      opts.profile = arg.slice('--profile='.length);
    } else if (arg.startsWith('--home-profile=')) {
      opts.homeProfile = arg.slice('--home-profile='.length);
    } else if (arg.startsWith('--away-profile=')) {
      opts.awayProfile = arg.slice('--away-profile='.length);
    } else if (arg.startsWith('--matches=')) {
      opts.matches = Math.max(1, Number.parseInt(arg.slice('--matches='.length), 10) || 10);
    } else if (arg.startsWith('--seed=')) {
      opts.seed = Number.parseInt(arg.slice('--seed='.length), 10) || 100;
    } else if (arg.startsWith('--half=')) {
      opts.halfSeconds = Math.max(10, Number.parseInt(arg.slice('--half='.length), 10) || 90);
    }
  }
  return opts;
}

const args = parseArgs(process.argv.slice(2));
const { runHeadlessBatch } = await import('@/engine/sim/headlessRunner');

async function loadProfile(filePath) {
  const { readFileSync } = await import('node:fs');
  const raw = JSON.parse(readFileSync(path.resolve(projectRoot, filePath), 'utf8'));
  return raw.profile ?? raw;
}

let aiProfile;
let homeAiProfile;
let awayAiProfile;
if (args.profile) {
  aiProfile = await loadProfile(args.profile);
  console.log(`Perfil de IA carregado: ${aiProfile.name}`);
}
if (args.homeProfile) {
  homeAiProfile = await loadProfile(args.homeProfile);
  console.log(`Perfil Casa carregado: ${homeAiProfile.name}`);
}
if (args.awayProfile) {
  awayAiProfile = await loadProfile(args.awayProfile);
  console.log(`Perfil Visitante carregado: ${awayAiProfile.name}`);
}

const summary = runHeadlessBatch({
  matches: args.matches,
  baseSeed: args.seed,
  halfDurationSeconds: args.halfSeconds,
  aiProfile,
  homeAiProfile,
  awayAiProfile,
});

if (args.json) {
  console.log(JSON.stringify(summary, null, 2));
  process.exit(0);
}

console.log('');
console.log('===================================================================');
console.log('  FUTBOLAZO — SIMULADOR HEADLESS 11v11 (IA vs IA)');
console.log('===================================================================');
console.log(
  `  Lote: ${summary.matches} partidas (${args.halfSeconds * 2}s/jogo) | Tempo real: ${summary.wallTimeMs} ms | Velocidade: ~${summary.speedupFactor}x`,
);
console.log(
  `  Resultados: Casa ${summary.homeWins}V · ${summary.draws}E · ${summary.awayWins}D Visitante`,
);
console.log('-------------------------------------------------------------------');
console.log(`  Gols / jogo:            ${summary.avgGoalsPerMatch}  (Casa ${summary.avgHomeGoals} x ${summary.avgAwayGoals} Vis.)`);
console.log(
  `  xG / jogo:              ${summary.avgXgPerMatch}  (Casa ${summary.avgXgHome} x ${summary.avgXgAway} Vis. | ${summary.avgXgPerShot} xG/chute)`,
);
console.log(`  Finalizações / jogo:    ${summary.avgShotsPerMatch}`);
console.log(
  `  Passes / jogo:          ${summary.avgPassesPerMatch}  (Precisão: ${summary.avgPassAccuracyPct}% | Prog.: ${summary.avgProgressivePassesPerMatch}/jogo)`,
);
console.log(`  Entradas últ. terço:    ${summary.avgFinalThirdEntriesPerMatch}/jogo`);
console.log(
  `  Goleiros / jogo:        ${summary.avgGkSavesPerMatch} defesas (Save Rate: ${summary.avgGkSaveRatePct}% | Encaixe: ${summary.avgGkCatchRatioPct}%)`,
);
console.log(
  `  Desarmes / Intercep.:   ${summary.avgTacklesPerMatch} desarmes | ${summary.avgInterceptionsPerMatch} interceptações`,
);
console.log(`  Bolas paradas / jogo:   ${summary.avgSetPiecesPerMatch}`);
console.log('-------------------------------------------------------------------');
console.log(
  `  Posse de bola:          Casa ${summary.avgHomePossessionPct}% | Vis. ${summary.avgAwayPossessionPct}% | Bola livre ${summary.avgLooseBallPct}%`,
);
console.log(`  Duração média posse:    ${summary.avgPossessionDurationSec}s`);
console.log(
  `  Zonas da bola:          Def.Casa ${summary.zoneDefHomePct}% | Meio ${summary.zoneMidfieldPct}% | Atq.Casa ${summary.zoneAttHomePct}%`,
);
console.log(
  `  Espaçamento (Crowding): ${summary.avgCrowdingPairs} pares < 2.8m | Vel. média IA: ${summary.avgOutfieldSpeedMs} m/s`,
);
console.log(
  `  Jogo aéreo / Travada:   ${summary.avgAerialBallPct}% bola alta | ${summary.avgDeadlockSeconds}s parada/jogo`,
);
console.log('-------------------------------------------------------------------');
console.log(`  ARCADE QUALITY SCORE:   ${summary.arcadeQualityScore} / 100`);
console.log('-------------------------------------------------------------------');
console.log('  DIAGNÓSTICO AUTOMÁTICO:');
for (const note of summary.diagnostics) {
  console.log(`   • ${note}`);
}
console.log('-------------------------------------------------------------------');
console.log('  Placares individuais:');
const scoreLine = summary.results
  .map((r, i) => `#${i + 1}(${r.homeGoals}-${r.awayGoals})`)
  .join('  ');
console.log(`   ${scoreLine}`);
console.log('===================================================================');
console.log('');
