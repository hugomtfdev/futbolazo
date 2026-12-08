import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import { createBall, stepBallPhysics } from '@/engine/physics/ball';
import { createPlayer } from '@/engine/match/player';
import { createMatchFieldActors } from '@/engine/ai/formations';
import {
  computeLeadPassTarget,
  createPassRequestState,
  stepTeammateAi,
  triggerPassRequest,
} from '@/engine/ai/teammateAi';

describe('teammate ball AI and pass request system (Sprint 2.2)', () => {
  it('computes a lead pass target ahead of a moving receiver within pitch bounds', () => {
    const lead = computeLeadPassTarget(
      { x: 30, y: 60 },
      { x: 40, y: 46 },
      { x: 0, y: -8 },
      18,
    );

    expect(lead.x).toBeCloseTo(40, 2);
    expect(lead.y).toBeLessThan(43.5);
    expect(lead.y).toBeGreaterThanOrEqual(2.5);
  });

  it('chases, controls, and dribbles a loose ball northward when user is far away', () => {
    const actors = createMatchFieldActors();
    const player = createPlayer(10, 25); // Longe da bola
    const ball = createBall(26, 61); // Próximo do LCM da casa (25, 64)
    const req = createPassRequestState();

    let carrierId: string | null = null;
    for (let i = 0; i < 65; i++) {
      const res = stepTeammateAi(actors, player, ball, req, 1 / 60);
      if (res.carrierId) {
        carrierId = res.carrierId;
      } else {
        stepBallPhysics(ball, 1 / 60);
      }
    }

    expect(carrierId).not.toBeNull();
    const carrier = actors.find((a) => a.id === carrierId)!;
    expect(carrier.team).toBe('home');
    expect(ball.y).toBeLessThan(61);
  });

  it('respects user priority when user is right next to a loose ball', () => {
    const actors = createMatchFieldActors();
    const player = createPlayer(26, 62.5);
    const ball = createBall(26, 61.5); // 1m do usuário
    const req = createPassRequestState();

    const res = stepTeammateAi(actors, player, ball, req, 1 / 60);
    expect(res.carrierId).toBeNull();
    expect(res.activeActorIds.size).toBe(0);
  });

  it('responds promptly to user pass request with a lead pass toward moving striker', () => {
    const actors = createMatchFieldActors();
    const carrier = actors.find((a) => a.team === 'home' && a.role === 'LCM')!;
    carrier.x = 28;
    carrier.y = 54;
    carrier.hasBall = true;
    carrier.holdBallTimer = 0.25;

    const ball = createBall(28, 53.4);
    const player = createPlayer(38, 40);
    player.vx = 0;
    player.vy = -7.5; // Centroavante correndo para o Norte!

    const req = createPassRequestState();
    expect(triggerPassRequest(req)).toBe(true);
    // Cooldown evita disparo duplicado imediato
    expect(triggerPassRequest(req)).toBe(false);

    const res = stepTeammateAi(actors, player, ball, req, 1 / 60);

    expect(res.kicked).toBe(true);
    expect(res.kickKind).toBe('pass');
    expect(res.passToUser).toBe(true);
    expect(carrier.hasBall).toBe(false);
    expect(carrier.kickAnimTimer).toBeGreaterThan(0);
    expect(ball.vx).toBeGreaterThan(4);
    expect(ball.vy).toBeLessThan(-10);
  });

  it('shoots at the North goal when a dribbling teammate enters shooting range', () => {
    const actors = createMatchFieldActors();
    const carrier = actors.find((a) => a.team === 'home' && a.role === 'LS')!;
    carrier.x = PITCH.centerX - 4;
    carrier.y = 18;
    carrier.hasBall = true;
    carrier.holdBallTimer = 0.5;

    const ball = createBall(carrier.x, carrier.y - 0.6);
    const player = createPlayer(52, 30);
    const req = createPassRequestState();

    const res = stepTeammateAi(actors, player, ball, req, 1 / 60);
    expect(res.kicked).toBe(true);
    expect(res.kickKind).toBe('shot');
    expect(ball.vy).toBeLessThan(-18);
  });
});
