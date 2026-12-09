import { describe, expect, it } from 'vitest';
import { MatchSimulation } from '@/engine/match/matchSimulation';
import { runHeadlessBatch, runHeadlessMatch } from '@/engine/sim/headlessRunner';
import { computeArcadeQualityScore } from '@/engine/sim/matchMetrics';
import { kickBall } from '@/engine/physics/ball';

describe('M1 — Simulador Headless, Telemetria & Raio-X Tático', () => {
  it('instancia 22 atletas simétricos (10+10 linha + 2 GKs) no modo ai_vs_ai', () => {
    const sim = new MatchSimulation({ mode: 'ai_vs_ai', seed: 42 });
    const homeOutfield = sim.fieldActors.filter((a) => a.team === 'home');
    const awayOutfield = sim.fieldActors.filter((a) => a.team === 'away');

    expect(homeOutfield).toHaveLength(10);
    expect(awayOutfield).toHaveLength(10);
    expect(sim.homeGoalkeeper.side).toBe('bottom');
    expect(sim.awayGoalkeeper.side).toBe('top');
  });

  it('produz simulação determinística para a mesma seed em partidas headless', () => {
    const runA = runHeadlessMatch({ seed: 777, halfDurationSeconds: 20 });
    const runB = runHeadlessMatch({ seed: 777, halfDurationSeconds: 20 });

    expect(runA.homeGoals).toBe(runB.homeGoals);
    expect(runA.awayGoals).toBe(runB.awayGoals);
    expect(runA.passesHome).toBe(runB.passesHome);
    expect(runA.passesAway).toBe(runB.passesAway);
    expect(runA.shotsHome).toBe(runB.shotsHome);
    expect(runA.shotsAway).toBe(runB.shotsAway);
    expect(runA.arcadeQualityScore).toBe(runB.arcadeQualityScore);
  });

  it('gera métricas consistentes e soma de posse próxima de 100% em lote headless', () => {
    const batch = runHeadlessBatch({
      matches: 3,
      baseSeed: 100,
      halfDurationSeconds: 25,
    });

    expect(batch.matches).toBe(3);
    expect(batch.results).toHaveLength(3);
    expect(batch.speedupFactor).toBeGreaterThan(5);
    expect(batch.arcadeQualityScore).toBeGreaterThanOrEqual(0);
    expect(batch.arcadeQualityScore).toBeLessThanOrEqual(100);
    expect(batch.diagnostics.length).toBeGreaterThan(0);

    for (const r of batch.results) {
      const sumPoss = r.homePossessionPct + r.awayPossessionPct + r.looseBallPct;
      expect(sumPoss).toBeGreaterThan(98.5);
      expect(sumPoss).toBeLessThan(101.5);
      expect(Number.isFinite(r.avgCrowdingPairs)).toBe(true);
      expect(Number.isFinite(r.passAccuracyPct)).toBe(true);
    }
  });

  it('calcula Arcade Quality Score alto para métricas dentro da faixa ideal e baixo para extremos', () => {
    const ideal = computeArcadeQualityScore({
      totalGoals: 3.2,
      shotsTotal: 15,
      passAccuracyPct: 74,
      gkSaveRatePct: 58,
      looseBallPct: 26,
      avgCrowdingPairs: 1.1,
      deadlockSeconds: 0.4,
      possessionBalanceGapPct: 6,
    });
    const broken = computeArcadeQualityScore({
      totalGoals: 0,
      shotsTotal: 1,
      passAccuracyPct: 10,
      gkSaveRatePct: 100,
      looseBallPct: 80,
      avgCrowdingPairs: 8,
      deadlockSeconds: 25,
      possessionBalanceGapPct: 60,
    });

    expect(ideal).toBe(100);
    expect(broken).toBeLessThan(25);
  });

  it('gera snapshot de Raio-X Tático (F3) com intenções, linha de passe e previsão/cápsula do goleiro', () => {
    const sim = new MatchSimulation({ mode: 'human' });
    // Avança além do kickoff para a fase playing
    for (let i = 0; i < 90; i++) {
      sim.step(1 / 60);
    }
    expect(sim.rules.phase).toBe('playing');

    // Simula um chute forte na direção do Gol Norte e mergulho do goleiro visitante
    sim.ball.x = 34;
    sim.ball.y = 18;
    sim.ball.z = 0.5;
    kickBall(sim.ball, {
      direction: { x: 0.14, y: -1 },
      speed: 24,
      loft: 1.2,
      spin: 0.2,
    });
    sim.awayGoalkeeper.diving = true;
    sim.awayGoalkeeper.diveDirX = 1;

    const snap = sim.getTacticalDebugSnapshot();
    expect(snap.actors).toHaveLength(19);
    expect(snap.goalkeepers).toHaveLength(2);
    expect(['DIVE_LOW', 'DIVE_HIGH']).toContain(snap.goalkeepers[0].intent);
    expect(snap.goalkeepers[0].diveCapsule).not.toBeNull();
    expect(snap.goalkeepers[0].prediction).not.toBeNull();
    expect(snap.goalkeepers[0].prediction?.onTarget).toBe(true);
    expect(snap.crowdingPairs).toBeGreaterThanOrEqual(0);
  });
});
