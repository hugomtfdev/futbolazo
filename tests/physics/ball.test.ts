import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import {
  createBall,
  kickBall,
  predictBallPath,
  stepBallPhysics,
  type BallEvent,
} from '@/engine/physics/ball';

describe('2.5D ball physics', () => {
  it('slows a rolling ball via ground friction and eventually stops', () => {
    const ball = createBall(PITCH.centerX, PITCH.centerY);
    kickBall(ball, { direction: { x: 1, y: 0 }, speed: 10, loft: 0, spin: 0 });

    const initialVx = ball.vx;
    for (let i = 0; i < 60; i++) {
      stepBallPhysics(ball, 1 / 60);
    }

    expect(ball.x).toBeGreaterThan(PITCH.centerX);
    expect(ball.vx).toBeLessThan(initialVx);

    for (let i = 0; i < 360; i++) {
      stepBallPhysics(ball, 1 / 60);
    }
    expect(ball.vx).toBe(0);
    expect(ball.vy).toBe(0);
  });

  it('applies gravity and bounces when hitting the grass', () => {
    const ball = createBall(PITCH.centerX, PITCH.centerY);
    kickBall(ball, { direction: { x: 1, y: 0 }, speed: 12, loft: 7, spin: 0 });

    let maxZ = 0;
    let bounceCount = 0;

    for (let i = 0; i < 180; i++) {
      const events = stepBallPhysics(ball, 1 / 60);
      if (ball.z > maxZ) maxZ = ball.z;
      bounceCount += events.filter((e) => e.type === 'bounce').length;
    }

    expect(maxZ).toBeGreaterThan(1.0);
    expect(bounceCount).toBeGreaterThanOrEqual(1);
    expect(ball.z).toBeGreaterThanOrEqual(0);
  });

  it('curves trajectory laterally according to spin sign (Magnus effect)', () => {
    const rightCurve = createBall(PITCH.centerX, PITCH.centerY);
    const leftCurve = createBall(PITCH.centerX, PITCH.centerY);

    kickBall(rightCurve, { direction: { x: 1, y: 0 }, speed: 24, loft: 3, spin: 0.9 });
    kickBall(leftCurve, { direction: { x: 1, y: 0 }, speed: 24, loft: 3, spin: -0.9 });

    for (let i = 0; i < 60; i++) {
      stepBallPhysics(rightCurve, 1 / 60);
      stepBallPhysics(leftCurve, 1 / 60);
    }

    expect(rightCurve.y).toBeGreaterThan(PITCH.centerY + 1.5);
    expect(leftCurve.y).toBeLessThan(PITCH.centerY - 1.5);
  });

  it('registers a goal when crossing the line below the crossbar', () => {
    const ball = createBall(PITCH.width - 8, PITCH.centerY);
    kickBall(ball, { direction: { x: 1, y: 0 }, speed: 22, loft: 1.5, spin: 0 });

    const allEvents: BallEvent[] = [];
    for (let i = 0; i < 60; i++) {
      allEvents.push(...stepBallPhysics(ball, 1 / 60));
    }

    expect(ball.inGoal).toBe('right');
    expect(allEvents.some((e) => e.type === 'goal' && e.side === 'right')).toBe(true);
  });

  it('does not register a goal when shooting high over the crossbar', () => {
    const ball = createBall(PITCH.width - 6, PITCH.centerY);
    ball.z = 3.2; // Acima da altura do travessão (2.44m)
    kickBall(ball, { direction: { x: 1, y: 0 }, speed: 24, loft: 6, spin: 0 });

    const allEvents: BallEvent[] = [];
    for (let i = 0; i < 40; i++) {
      allEvents.push(...stepBallPhysics(ball, 1 / 60));
    }

    expect(ball.inGoal).toBeNull();
    expect(allEvents.some((e) => e.type === 'goal')).toBe(false);
  });

  it('emits post_hit and deflects when striking a goalpost', () => {
    const topPostY = PITCH.rightGoal.topY;
    const ball = createBall(PITCH.width - 3, topPostY);
    kickBall(ball, { direction: { x: 1, y: 0 }, speed: 20, loft: 0.5, spin: 0 });

    const allEvents: BallEvent[] = [];
    for (let i = 0; i < 30; i++) {
      allEvents.push(...stepBallPhysics(ball, 1 / 60));
    }

    expect(allEvents.some((e) => e.type === 'post_hit')).toBe(true);
    expect(ball.vx).toBeLessThan(0);
  });

  it('predicts curved preview points matching shot spin', () => {
    const points = predictBallPath(
      PITCH.centerX,
      PITCH.centerY,
      { direction: { x: 1, y: 0 }, speed: 22, loft: 2, spin: 0.8 },
      15,
      0.03,
    );

    expect(points).toHaveLength(15);
    expect(points[points.length - 1].x).toBeGreaterThan(PITCH.centerX + 5);
    expect(points[points.length - 1].y).toBeGreaterThan(PITCH.centerY + 0.4);
  });
});
