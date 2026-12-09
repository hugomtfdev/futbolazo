import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import { estimatePassCompletion, estimateShotXg, goalMouthAngle } from '@/engine/ai/expectedGoals';
import { ALL_STYLES, ALL_TIERS, buildPresetProfile } from '@/engine/ai/aiPresets';
import { DEFAULT_AI_PROFILE } from '@/engine/ai/aiProfile';
import {
  createRng,
  evolveProfiles,
  mutateProfile,
  TUNABLE_PARAMS,
} from '@/engine/sim/evolution';
import { runHeadlessMatch } from '@/engine/sim/headlessRunner';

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

  it('simulação headless aceita perfil customizado e reporta xG', () => {
    const m = runHeadlessMatch({
      seed: 5,
      halfDurationSeconds: 20,
      aiProfile: buildPresetProfile('A', 'direct'),
    });
    expect(m.xgTotal).toBeGreaterThanOrEqual(0);
    expect(m.shotsHome + m.shotsAway > 0 ? m.xgTotal > 0 : true).toBe(true);
  });
});
