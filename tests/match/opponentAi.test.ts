import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import { createBall } from '@/engine/physics/ball';
import { createPlayer } from '@/engine/match/player';
import { createMatchFieldActors } from '@/engine/ai/formations';
import { stepOpponentAi } from '@/engine/ai/opponentAi';

describe('opponent AI pressing, tackling, interception, and South-goal attack (Sprint 2.3)', () => {
  it('assigns at most 2 away defenders (presser + cover) and wins tackle if carrier stands still', () => {
    const actors = createMatchFieldActors();
    const player = createPlayer(26, 44);
    player.hasBall = true;
    const ball = createBall(26, 43.3);

    const firstStep = stepOpponentAi(actors, player, ball, 1 / 60, false);
    // Sem enxame: no máximo 1 marcador principal + 1 cobertura
    expect(firstStep.activeActorIds.size).toBeLessThanOrEqual(2);
    expect(firstStep.activeActorIds.size).toBeGreaterThanOrEqual(1);

    let tackledByAway = false;
    for (let i = 0; i < 60; i++) {
      const res = stepOpponentAi(actors, player, ball, 1 / 60, false);
      if (res.tackledBy === 'away') {
        tackledByAway = true;
        break;
      }
    }

    expect(tackledByAway).toBe(true);
    expect(player.hasBall).toBe(false);
    expect(actors.some((a) => a.team === 'away' && a.hasBall)).toBe(true);
  });

  it('allows user to win the ball back with an active tackle against an away carrier', () => {
    const actors = createMatchFieldActors();
    const awayCarrier = actors.find((a) => a.team === 'away' && a.role === 'RCM')!;
    awayCarrier.x = 34;
    awayCarrier.y = 50;
    awayCarrier.hasBall = true;
    awayCarrier.tackleImmunityTimer = 0;

    const ball = createBall(34, 50.6);
    const player = createPlayer(34, 51.3); // 1.3m de distância (dentro do alcance de bote ativo)
    player.hasBall = false;
    player.kickCooldown = 0;

    const res = stepOpponentAi(actors, player, ball, 1 / 60, true);
    expect(res.tackledBy).toBe('user');
    expect(player.hasBall).toBe(true);
    expect(awayCarrier.hasBall).toBe(false);
  });

  it('intercepts a loose ball passing close to an away defender', () => {
    const actors = createMatchFieldActors();
    const opp = actors.find((a) => a.team === 'away' && a.role === 'RCB')!;
    opp.x = 26;
    opp.y = 26;
    opp.kickCooldown = 0;

    const ball = createBall(26.4, 26.3);
    const player = createPlayer(40, 50);

    const res = stepOpponentAi(actors, player, ball, 1 / 60, false);
    expect(res.intercepted).toBe(true);
    expect(res.carrierId).toBe(opp.id);
    expect(opp.hasBall).toBe(true);
  });

  it('dribbles southward and shoots at the South goal when entering shooting range', () => {
    const actors = createMatchFieldActors();
    const striker = actors.find((a) => a.team === 'away' && a.role === 'RS')!;
    striker.x = PITCH.centerX + 4;
    striker.y = PITCH.height - 19;
    striker.hasBall = true;
    striker.holdBallTimer = 0.5;
    striker.tackleImmunityTimer = 0.5;

    const ball = createBall(striker.x, striker.y + 0.6);
    const player = createPlayer(12, 40);

    const res = stepOpponentAi(actors, player, ball, 1 / 60, false);
    expect(res.kicked).toBe(true);
    expect(res.kickKind).toBe('shot');
    expect(ball.vy).toBeGreaterThan(18);
    expect(striker.hasBall).toBe(false);
  });
});
