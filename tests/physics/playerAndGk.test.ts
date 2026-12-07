import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import { createBall, kickBall, stepBallPhysics } from '@/engine/physics/ball';
import { createPlayer, stepPlayer } from '@/engine/match/player';
import { createGoalkeeper, stepGoalkeeper } from '@/engine/ai/goalkeeper';

describe('player controller and goalkeeper AI', () => {
  it('moves player, drains stamina on sprint, and controls nearby ball', () => {
    const player = createPlayer(50, 34);
    const ball = createBall(50.5, 34);

    for (let i = 0; i < 30; i++) {
      stepPlayer(
        player,
        ball,
        {
          moveX: 1,
          moveY: 0,
          sprint: true,
          aimWorld: { x: 80, y: 34 },
          chargingShot: false,
          releaseShot: false,
          quickPass: false,
          curveSetting: 0,
        },
        1 / 60,
      );
    }

    expect(player.x).toBeGreaterThan(52);
    expect(player.stamina).toBeLessThan(100);
    expect(player.hasBall).toBe(true);
    expect(Math.hypot(ball.x - player.x, ball.y - player.y)).toBeLessThan(1.4);
  });

  it('charges and releases a curved shot toward the mouse aim', () => {
    const player = createPlayer(70, 34);
    const ball = createBall(70.6, 34);

    // Carrega o chute por 0.5s
    for (let i = 0; i < 30; i++) {
      stepPlayer(
        player,
        ball,
        {
          moveX: 0,
          moveY: 0,
          sprint: false,
          aimWorld: { x: 105, y: 34 },
          chargingShot: true,
          releaseShot: false,
          quickPass: false,
          curveSetting: 0.75,
        },
        1 / 60,
      );
    }

    const res = stepPlayer(
      player,
      ball,
      {
        moveX: 0,
        moveY: 0,
        sprint: false,
        aimWorld: { x: 105, y: 34 },
        chargingShot: false,
        releaseShot: true,
        quickPass: false,
        curveSetting: 0.75,
      },
      1 / 60,
    );

    expect(res.kicked).toBe(true);
    expect(res.kickKind).toBe('shot');
    expect(player.hasBall).toBe(false);
    expect(ball.vx).toBeGreaterThan(15);
    expect(ball.spin).toBeGreaterThan(0.4);
  });

  it('goalkeeper saves a shot fired straight at the center of the goal', () => {
    const gk = createGoalkeeper();
    const ball = createBall(PITCH.width - 14, PITCH.centerY);
    kickBall(ball, { direction: { x: 1, y: 0 }, speed: 20, loft: 0.8, spin: 0 });

    let saved = false;
    for (let i = 0; i < 60; i++) {
      stepBallPhysics(ball, 1 / 60);
      const gkRes = stepGoalkeeper(gk, ball, 1 / 60);
      if (gkRes.saved) {
        saved = true;
        break;
      }
    }

    expect(saved).toBe(true);
    expect(ball.inGoal).toBeNull();
    expect(ball.vx).toBeLessThan(0);
  });
});
