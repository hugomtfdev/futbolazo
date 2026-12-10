import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import { MatchSimulation } from '@/engine/match/matchSimulation';
import { estimatePassCompletion, estimateShotXg, goalMouthAngle } from '@/engine/ai/expectedGoals';
import { ALL_STYLES, ALL_TIERS, buildPresetProfile } from '@/engine/ai/aiPresets';
import { DEFAULT_AI_PROFILE } from '@/engine/ai/aiProfile';
import {
  createRng,
  evolveProfiles,
  evolveProfilesAsync,
  getTunableParams,
  hashProfile,
  mutateProfile,
  TUNABLE_PARAMS,
  type EvolutionCheckpoint,
} from '@/engine/sim/evolution';
import { runHeadlessMatch, runHeadlessMatchup } from '@/engine/sim/headlessRunner';
import { aggregateBatchMetrics, type MatchMetrics } from '@/engine/sim/matchMetrics';
import {
  buildLeagueOpponents,
  computeArcadeHealthScore,
  computeCompetitiveScore,
  computeCompositeFitness,
  computeDecisionScore,
  evaluateAcceptanceGate,
} from '@/engine/sim/trainerFitness';

describe('M6.1 — xG / xPass', () => {
  it('xG cresce perto do gol/ângulo aberto e cai para cabeceio e longa distância', () => {
    const close = estimateShotXg({ x: PITCH.centerX, y: 7, attackingNorth: true });
    const edge = estimateShotXg({ x: PITCH.centerX, y: 17, attackingNorth: true });
    const far = estimateShotXg({ x: PITCH.centerX, y: 27, attackingNorth: true });
    const tight = estimateShotXg({ x: 12, y: 4, attackingNorth: true });
    const header = estimateShotXg({ x: PITCH.centerX, y: 7, attackingNorth: true, isHeader: true });
    expect(close).toBeGreaterThan(edge);
    expect(edge).toBeGreaterThan(far);
    expect(close).toBeGreaterThan(tight);
    expect(header).toBeLessThan(close);
    expect(far).toBeLessThan(0.1);
    // Simetria Norte/Sul
    const south = estimateShotXg({ x: PITCH.centerX, y: PITCH.height - 7, attackingNorth: false });
    expect(south).toBeCloseTo(close, 6);
    expect(goalMouthAngle(PITCH.centerX, 6, true)).toBeGreaterThan(goalMouthAngle(PITCH.centerX, 20, true));
  });

  it('xPass reage a distância, abertura da linha, espaço do receptor e bola aérea', () => {
    const easy = estimatePassCompletion({ distance: 8, openness: 1, receiverSpace: 5 });
    const long = estimatePassCompletion({ distance: 40, openness: 1, receiverSpace: 5 });
    const blocked = estimatePassCompletion({ distance: 8, openness: 0.1, receiverSpace: 1 });
    const aerial = estimatePassCompletion({ distance: 8, openness: 1, receiverSpace: 5, aerial: true });
    expect(easy).toBeGreaterThan(0.85);
    expect(long).toBeLessThan(easy);
    expect(blocked).toBeLessThan(easy - 0.3);
    expect(aerial).toBeLessThan(easy);
  });
});

describe('M6.1 — Treinador evolutivo', () => {
  it('mutação respeita limites e coerência dos genes', () => {
    const rng = createRng(3);
    let p = DEFAULT_AI_PROFILE;
    for (let i = 0; i < 60; i++) p = mutateProfile(p, rng, 2);
    for (const spec of TUNABLE_PARAMS) {
      expect(p[spec.key]).toBeGreaterThanOrEqual(spec.min - 1e-9);
      expect(p[spec.key]).toBeLessThanOrEqual(spec.max + 1e-9);
    }
    expect(p.carryCommitMaxSec).toBeGreaterThanOrEqual(p.carryCommitMinSec + 0.4 - 1e-9);
  });

  it('evolui rumo ao ótimo de uma função sintética e é determinístico por seed', () => {
    const target = { shootWeight: 2.1, tackleAggression: 0.7, crossWeight: 1.3 } as const;
    const evaluate = (p: typeof DEFAULT_AI_PROFILE) =>
      100 -
      40 * Math.abs(p.shootWeight - target.shootWeight) -
      40 * Math.abs(p.tackleAggression - target.tackleAggression) -
      40 * Math.abs(p.crossWeight - target.crossWeight);

    const run = () => evolveProfiles({ seed: 11, generations: 12, population: 10, evaluate });
    const a = run();
    const b = run();
    expect(a.best).toEqual(b.best);
    expect(a.bestFitness).toBeGreaterThan(evaluate(DEFAULT_AI_PROFILE) + 5);
    expect(a.history[a.history.length - 1].bestFitness).toBeGreaterThanOrEqual(a.history[0].bestFitness);
  });

  it('presets Série D → A escalam o goleiro e os estilos alteram o comportamento', () => {
    const d = buildPresetProfile('D');
    const a = buildPresetProfile('A');
    expect(d.gkReactionDelaySec).toBeGreaterThan(a.gkReactionDelaySec);
    expect(d.gkMaxDiveSpeed).toBeLessThan(a.gkMaxDiveSpeed);
    expect(buildPresetProfile('B', 'press').tackleAggression).toBeGreaterThan(buildPresetProfile('B', 'possession').tackleAggression);
    expect(buildPresetProfile('B', 'possession').shortPassWeight).toBeGreaterThan(buildPresetProfile('B', 'direct').shortPassWeight);
    expect(ALL_TIERS.length * ALL_STYLES.length).toBe(20);
  });

  it('simulação headless aceita perfil customizado e reporta xG e métricas de decisão', () => {
    const m = runHeadlessMatch({
      seed: 5,
      halfDurationSeconds: 20,
      aiProfile: buildPresetProfile('A', 'direct'),
    });
    expect(m.xgTotal).toBeGreaterThanOrEqual(0);
    expect(m.xgHome + m.xgAway).toBeCloseTo(m.xgTotal, 1);
    expect(m.shotsHome + m.shotsAway > 0 ? m.xgTotal > 0 : true).toBe(true);
    expect(m.progressivePassesHome).toBeGreaterThanOrEqual(0);
    expect(m.progressivePassesAway).toBeGreaterThanOrEqual(0);
    expect(m.finalThirdEntriesHome).toBeGreaterThanOrEqual(0);
    expect(m.finalThirdEntriesAway).toBeGreaterThanOrEqual(0);
    expect(m.turnoversHome).toBeGreaterThanOrEqual(0);
    expect(m.turnoversAway).toBeGreaterThanOrEqual(0);
  });

  it('MatchSimulation aplica homeAiProfile e awayAiProfile de forma independente', () => {
    const home = buildPresetProfile('A', 'possession');
    const away = buildPresetProfile('D', 'press');
    const sim = new MatchSimulation({
      mode: 'ai_vs_ai',
      seed: 12,
      homeAiProfile: home,
      awayAiProfile: away,
    });
    expect(sim.ai.homeProfile.name).toBe(home.name);
    expect(sim.ai.awayProfile.name).toBe(away.name);
    expect(sim.ai.getProfileForTeam('home')).toEqual(home);
    expect(sim.ai.getProfileForTeam('away')).toEqual(away);
    expect(sim.ai.homeProfile.gkReactionDelaySec).toBeLessThan(
      sim.ai.awayProfile.gkReactionDelaySec,
    );
  });

  it('runHeadlessMatchup é determinístico e simétrico para perfis idênticos', () => {
    const profile = buildPresetProfile('B', 'balanced');
    const matchupA = runHeadlessMatchup({
      candidate: profile,
      opponent: profile,
      pairs: 2,
      baseSeed: 42,
      halfDurationSeconds: 20,
    });
    const matchupB = runHeadlessMatchup({
      candidate: profile,
      opponent: profile,
      pairs: 2,
      baseSeed: 42,
      halfDurationSeconds: 20,
    });
    expect(matchupA.matches).toBe(4);
    expect(matchupA.wins).toBe(matchupA.losses);
    expect(matchupA.goalsFor).toBe(matchupA.goalsAgainst);
    expect(matchupA.goalDiffPerMatch).toBe(0);
    expect(matchupA.xgDiffPerMatch).toBe(0);
    expect(matchupA.batch.p90DeadlockSeconds).toBeGreaterThanOrEqual(0);
    expect(matchupA.batch.scoreStdDev).toBeGreaterThanOrEqual(0);
    expect({
      ...matchupA,
      batch: { ...matchupA.batch, wallTimeMs: 0, speedupFactor: 0 },
    }).toEqual({
      ...matchupB,
      batch: { ...matchupB.batch, wallTimeMs: 0, speedupFactor: 0 },
    });
  });
});

function makeSyntheticBatch(overrides: Partial<MatchMetrics> = {}) {
  const m: MatchMetrics = {
    seed: 1,
    simulatedSeconds: 180,
    homeGoals: 2,
    awayGoals: 1,
    totalGoals: 3,
    shotsHome: 8,
    shotsAway: 6,
    postHits: 0,
    xgTotal: 3.0,
    xgHome: 1.8,
    xgAway: 1.2,
    avgXgPerShotHome: 0.225,
    avgXgPerShotAway: 0.2,
    passesHome: 30,
    passesAway: 28,
    passesCompletedHome: 23,
    passesCompletedAway: 20,
    progressivePassesHome: 9,
    progressivePassesAway: 7,
    passAccuracyPct: 74,
    gkSavesHome: 4,
    gkSavesAway: 4,
    gkCatches: 3,
    gkParries: 5,
    gkSaveRatePct: 58,
    tacklesHome: 10,
    tacklesAway: 10,
    interceptionsHome: 6,
    interceptionsAway: 6,
    turnoversHome: 15,
    turnoversAway: 16,
    finalThirdEntriesHome: 14,
    finalThirdEntriesAway: 11,
    deflections: 2,
    throwIns: 3,
    corners: 2,
    goalKicks: 2,
    freeKicks: 1,
    penalties: 0,
    homePossessionPct: 36,
    awayPossessionPct: 34,
    looseBallPct: 30,
    avgPossessionDurationSec: 1.65,
    ballZoneDefHomePct: 25,
    ballZoneMidfieldPct: 48,
    ballZoneAttHomePct: 27,
    avgCrowdingPairs: 1.3,
    maxCrowdingPairs: 3,
    avgOutfieldSpeedMs: 5.1,
    aerialBallPct: 12,
    deadlockSeconds: 0.5,
    arcadeQualityScore: 93,
    ...overrides,
  };
  return aggregateBatchMetrics([m], 10);
}

describe('Sprint 2.8 — Aptidão Composta & Evolução v2', () => {
  it('trainerFitness pontua vitória com saldo xG > empate > derrota e não tem platô plano', () => {
    const batch = makeSyntheticBatch();
    const baseMatchup = {
      matches: 4,
      wins: 2,
      draws: 1,
      losses: 1,
      winRatePct: 50,
      pointsPerMatch: 1.75,
      goalsFor: 6,
      goalsAgainst: 4,
      goalDiffPerMatch: 0.5,
      xgFor: 5.6,
      xgAgainst: 4.1,
      xgDiffPerMatch: 0.375,
      avgXgPerShot: 0.21,
      passAccuracyPct: 74,
      progressivePassesPerMatch: 9,
      finalThirdEntriesPerMatch: 13,
      turnoversPerMatch: 15,
      batch,
    };

    const winScore = computeCompetitiveScore([baseMatchup]);
    const drawScore = computeCompetitiveScore([
      { ...baseMatchup, wins: 0, draws: 4, losses: 0, pointsPerMatch: 1, goalDiffPerMatch: 0, xgDiffPerMatch: 0 },
    ]);
    const lossScore = computeCompetitiveScore([
      { ...baseMatchup, wins: 0, draws: 1, losses: 3, pointsPerMatch: 0.25, goalDiffPerMatch: -1.0, xgDiffPerMatch: -0.6 },
    ]);

    expect(winScore).toBeGreaterThan(drawScore);
    expect(drawScore).toBeGreaterThan(lossScore);

    // Sem platô plano perto do alvo ideal
    const decIdeal = computeDecisionScore({
      avgXgPerShot: 0.22,
      passAccuracyPct: 74,
      progressivePassesPerMatch: 10,
      finalThirdEntriesPerMatch: 14,
      turnoversPerMatch: 14,
      avgPossessionDurationSec: 1.65,
    });
    const decSlightlyOff = computeDecisionScore({
      avgXgPerShot: 0.16,
      passAccuracyPct: 68,
      progressivePassesPerMatch: 10,
      finalThirdEntriesPerMatch: 14,
      turnoversPerMatch: 14,
      avgPossessionDurationSec: 1.65,
    });
    expect(decIdeal).toBeGreaterThan(decSlightlyOff);

    // Deadlock p90 alto gera penalidade de estabilidade
    const stableHealth = computeArcadeHealthScore(makeSyntheticBatch({ deadlockSeconds: 0.6 }));
    const unstableHealth = computeArcadeHealthScore(makeSyntheticBatch({ deadlockSeconds: 8.5 }));
    expect(unstableHealth.stabilityPenalty).toBeGreaterThan(stableHealth.stabilityPenalty);

    const composite = computeCompositeFitness([baseMatchup], {
      baseProfile: DEFAULT_AI_PROFILE,
      candidateProfile: DEFAULT_AI_PROFILE,
      regularizationWeight: 1.0,
    });
    expect(composite.total).toBeGreaterThan(50);
    expect(composite.regularizationPenalty).toBe(0);
  });

  it('buildLeagueOpponents preserva habilidades de goleiro e portão rejeita regressões', () => {
    const base = buildPresetProfile('C', 'balanced');
    const opponents = buildLeagueOpponents(base);
    expect(opponents).toHaveLength(4);
    for (const opp of opponents) {
      expect(opp.gkReactionDelaySec).toBe(base.gkReactionDelaySec);
      expect(opp.gkMaxDiveSpeed).toBe(base.gkMaxDiveSpeed);
    }

    const okBatch = makeSyntheticBatch();
    const badDeadlockBatch = makeSyntheticBatch({ deadlockSeconds: 10.0 });
    const rejected = evaluateAcceptanceGate({
      baseFitness: 72,
      candidateFitness: 75,
      candidateBatch: badDeadlockBatch,
      baseBatch: okBatch,
    });
    expect(rejected.accepted).toBe(false);
    expect(rejected.reasons.some((r) => r.includes('Deadlock p90'))).toBe(true);
  });

  it('evolution v2 inclui passPowerScale, subsets, hash e multi-fidelidade com checkpoint/resume', async () => {
    expect(TUNABLE_PARAMS.some((s) => s.key === 'passPowerScale')).toBe(true);
    const passing = getTunableParams('passing');
    expect(passing.some((s) => s.key === 'passPowerScale')).toBe(true);
    expect(passing.some((s) => s.key === 'shootWeight')).toBe(false);

    const h1 = hashProfile(DEFAULT_AI_PROFILE);
    const h2 = hashProfile({ ...DEFAULT_AI_PROFILE, passPowerScale: 1.05 });
    expect(h1).not.toBe(h2);

    const target = { shootWeight: 2.05, passPowerScale: 1.06 } as const;
    const scoreFn = (p: typeof DEFAULT_AI_PROFILE) =>
      100 -
      35 * Math.abs(p.shootWeight - target.shootWeight) -
      45 * Math.abs(p.passPowerScale - target.passPowerScale);

    const checkpoints: EvolutionCheckpoint[] = [];
    const firstHalf = await evolveProfilesAsync({
      seed: 19,
      generations: 4,
      population: 8,
      promoteRatio: 0.5,
      evaluateFastBatch: async (profiles) => profiles.map(scoreFn),
      evaluateFullBatch: async (profiles) => profiles.map(scoreFn),
      onCheckpoint: (cp) => checkpoints.push(cp),
    });

    expect(checkpoints).toHaveLength(4);
    expect(firstHalf.history.every((h) => (h.promotedCount ?? 0) <= 8)).toBe(true);

    // Retoma do checkpoint da geração 2 até a geração 4
    const resumed = await evolveProfilesAsync({
      seed: 19,
      generations: 4,
      population: 8,
      promoteRatio: 0.5,
      initialState: checkpoints[1],
      evaluateFastBatch: async (profiles) => profiles.map(scoreFn),
      evaluateFullBatch: async (profiles) => profiles.map(scoreFn),
    });
    expect(resumed.history).toHaveLength(4);
    expect(resumed.bestFitness).toBeGreaterThan(scoreFn(DEFAULT_AI_PROFILE));
  });
});
