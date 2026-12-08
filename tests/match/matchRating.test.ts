import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import {
  classifyUserKick,
  computePassAccuracy,
  createPlayerMatchStats,
  getRatingVerdict,
  MATCH_RATING_CONSTANTS,
  recordPlayerMatchEvent,
  snapshotPlayerMatchStats,
} from '@/engine/match/matchRating';

describe('match rating & player statistics engine (Sprint 2.5)', () => {
  it('starts at base rating 6.0 with zeroed counters', () => {
    const stats = createPlayerMatchStats();
    expect(stats.rating).toBe(MATCH_RATING_CONSTANTS.BASE_RATING);
    expect(stats.goals).toBe(0);
    expect(stats.assists).toBe(0);
    expect(stats.shotsOnTarget).toBe(0);
    expect(stats.shotsOffTarget).toBe(0);
    expect(stats.passesCompleted).toBe(0);
    expect(stats.passesMissed).toBe(0);
    expect(stats.tacklesWon).toBe(0);
    expect(stats.possessionsLost).toBe(0);
    expect(computePassAccuracy(stats)).toBeNull();
  });

  it('applies positive and negative event deltas accurately and computes pass accuracy', () => {
    const stats = createPlayerMatchStats();

    recordPlayerMatchEvent(stats, 'goal', 14); // 6.0 + 1.2 = 7.2
    recordPlayerMatchEvent(stats, 'assist', 28); // 7.2 + 0.8 = 8.0
    recordPlayerMatchEvent(stats, 'shot_on_target', 34); // 8.0 + 0.25 = 8.25
    recordPlayerMatchEvent(stats, 'pass_completed', 41); // 8.25 + 0.08 = 8.33
    recordPlayerMatchEvent(stats, 'pass_completed', 52); // 8.33 + 0.08 = 8.41
    recordPlayerMatchEvent(stats, 'pass_missed', 60); // 8.41 - 0.10 = 8.31
    recordPlayerMatchEvent(stats, 'tackle_won', 68); // 8.31 + 0.25 = 8.56
    recordPlayerMatchEvent(stats, 'interception', 72); // 8.56 + 0.25 = 8.81
    recordPlayerMatchEvent(stats, 'shot_off_target', 79); // 8.81 - 0.15 = 8.66
    recordPlayerMatchEvent(stats, 'possession_lost', 84); // 8.66 - 0.15 = 8.51

    expect(stats.rating).toBeCloseTo(8.51, 2);
    expect(stats.goals).toBe(1);
    expect(stats.assists).toBe(1);
    expect(stats.shotsOnTarget).toBe(2); // 1 gol + 1 chute no gol defendido
    expect(stats.shotsOffTarget).toBe(1);
    expect(stats.passesCompleted).toBe(2);
    expect(stats.passesMissed).toBe(1);
    expect(stats.tacklesWon).toBe(2); // 1 desarme + 1 interceptação
    expect(stats.possessionsLost).toBe(1);
    expect(computePassAccuracy(stats)).toBe(67);
    expect(stats.timeline.length).toBe(10);
    expect(stats.recentEvents.length).toBe(MATCH_RATING_CONSTANTS.MAX_RECENT_EVENTS);
  });

  it('clamps rating strictly within 0.0 to 10.0 and produces isolated snapshots', () => {
    const high = createPlayerMatchStats();
    for (let i = 0; i < 6; i++) {
      recordPlayerMatchEvent(high, 'goal', 10 + i * 10);
    }
    expect(high.rating).toBe(10.0);
    expect(getRatingVerdict(high.rating).tier).toBe('legend');

    const low = createPlayerMatchStats();
    for (let i = 0; i < 60; i++) {
      recordPlayerMatchEvent(low, 'possession_lost', i);
    }
    expect(low.rating).toBe(0.0);
    expect(getRatingVerdict(low.rating).tier).toBe('poor');

    const snap = snapshotPlayerMatchStats(high);
    recordPlayerMatchEvent(high, 'pass_missed', 88);
    expect(snap.passesMissed).toBe(0);
    expect(high.passesMissed).toBe(1);
  });

  it('classifies attacking kicks toward the North goal as shots and midfield switches as passes', () => {
    // Chute forte da entrada da área rumo ao Gol Norte -> shot
    expect(classifyUserKick('shot', PITCH.centerX, 20, 1.2, -24)).toBe('shot');
    // Chute colocado levemente para fora da trave -> ainda conta como finalização (shot)
    expect(classifyUserKick('shot', PITCH.centerX, 18, 6.5, -22)).toBe('shot');
    // Inversão de jogo lateral no meio-campo com clique esquerdo -> pass
    expect(classifyUserKick('shot', 14, 58, 22, -4)).toBe('pass');
    // Passe rápido com botão direito perto do gol -> sempre pass
    expect(classifyUserKick('pass', PITCH.centerX, 18, 0, -18)).toBe('pass');
  });
});
