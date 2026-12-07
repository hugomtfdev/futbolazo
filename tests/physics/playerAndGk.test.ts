import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import { createBall, kickBall, stepBallPhysics } from '@/engine/physics/ball';
import { createPlayer, stepPlayer } from '@/engine/match/player';
import {
  createGoalkeeper,
  GK_CONSTANTS,
  resolveGoalkeeperAnim,
  stepGoalkeeper,
} from '@/engine/ai/goalkeeper';

describe('vertical player controller and goalkeeper AI', () => {
  it('moves player upward, drains stamina on sprint, and controls nearby ball', () => {
    const player = createPlayer(PITCH.centerX, 40);
    const ball = createBall(PITCH.centerX, 39.4);

    for (let i = 0; i < 30; i++) {
      stepPlayer(
        player,
        ball,
        {
          moveX: 0,
          moveY: -1,
          sprint: true,
          aimWorld: { x: PITCH.centerX, y: 0 },
          chargingShot: false,
          releaseShot: false,
          quickPass: false,
          curveSetting: 0,
        },
        1 / 60,
      );
    }

    expect(player.y).toBeLessThan(38);
    expect(player.stamina).toBeLessThan(100);
    expect(player.hasBall).toBe(true);
    expect(Math.hypot(ball.x - player.x, ball.y - player.y)).toBeLessThan(1.4);
  });

  it('charges and releases a curved shot upward toward the top goal', () => {
    const player = createPlayer(PITCH.centerX, 28);
    const ball = createBall(PITCH.centerX, 27.4);

    for (let i = 0; i < 30; i++) {
      stepPlayer(
        player,
        ball,
        {
          moveX: 0,
          moveY: 0,
          sprint: false,
          aimWorld: { x: PITCH.centerX, y: 0 },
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
        aimWorld: { x: PITCH.centerX, y: 0 },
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
    expect(ball.vy).toBeLessThan(-15);
    expect(ball.spin).toBeGreaterThan(0.4);
  });

  it('goalkeeper saves a shot fired straight at the top goal center', () => {
    const gk = createGoalkeeper();
    const ball = createBall(PITCH.centerX, 14);
    kickBall(ball, { direction: { x: 0, y: -1 }, speed: 20, loft: 0.8, spin: 0 });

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
    expect(ball.vy).toBeGreaterThan(0);
  });

  it('transitions smoothly between idle, lateral sidestep with hysteresis, and 5-frame dive', () => {
    const gk = createGoalkeeper();
    expect(resolveGoalkeeperAnim(gk).action).toBe('idle');

    // Bola se deslocando bem à direita faz o goleiro entrar em sidestep_right rapidamente
    const ballRight = createBall(PITCH.width - 6, 20);
    for (let i = 0; i < 8; i++) {
      stepGoalkeeper(gk, ballRight, 1 / 60);
    }
    expect(gk.moveAnimState).toBe('sidestep_right');
    const sidestepAnim = resolveGoalkeeperAnim(gk);
    expect(sidestepAnim.action).toBe('sidestep_right');
    expect(sidestepAnim.frame).toBeGreaterThanOrEqual(0);
    expect(sidestepAnim.frame).toBeLessThan(6);

    // Simula mergulho à esquerda e valida progressão completa dos 5 frames (0 -> 4)
    gk.diving = true;
    gk.diveDirX = -1;
    gk.diveDuration = GK_CONSTANTS.DIVE_DURATION;

    gk.diveTimer = GK_CONSTANTS.DIVE_DURATION * 0.95;
    expect(resolveGoalkeeperAnim(gk)).toEqual({ action: 'dive_left', frame: 0 });

    gk.diveTimer = GK_CONSTANTS.DIVE_DURATION * 0.5;
    expect(resolveGoalkeeperAnim(gk)).toEqual({ action: 'dive_left', frame: 2 });

    gk.diveTimer = GK_CONSTANTS.DIVE_DURATION * 0.05;
    expect(resolveGoalkeeperAnim(gk)).toEqual({ action: 'dive_left', frame: 4 });
  });
});
