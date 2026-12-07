import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import {
  createBall,
  kickBall,
  predictBallPath,
  stepBallPhysics,
  type BallEvent,
} from '@/engine/physics/ball';

describe('2.5D vertical pitch ball physics', () => {
  it('uses official FIFA dimensions in native vertical orientation (68m x 105m)', () => {
    expect(PITCH.width).toBe(68);
    expect(PITCH.height).toBe(105);
    expect(PITCH.topGoal.lineY).toBe(0);
    expect(PITCH.bottomGoal.lineY).toBe(105);
  });

  it('slows a rolling ball via ground friction and eventually stops', () => {
    const ball = createBall(PITCH.centerX, PITCH.centerY);
    kickBall(ball, { direction: { x: 0, y: -1 }, speed: 10, loft: 0, spin: 0 });

    const initialVy = ball.vy;
    for (let i = 0; i < 60; i++) {
      stepBallPhysics(ball, 1 / 60);
    }

    expect(ball.y).toBeLessThan(PITCH.centerY);
    expect(Math.abs(ball.vy)).toBeLessThan(Math.abs(initialVy));

    for (let i = 0; i < 360; i++) {
      stepBallPhysics(ball, 1 / 60);
    }
    expect(ball.vx).toBe(0);
    expect(ball.vy).toBe(0);
  });

  it('applies gravity and bounces when hitting the grass', () => {
    const ball = createBall(PITCH.centerX, PITCH.centerY);
    kickBall(ball, { direction: { x: 0, y: -1 }, speed: 12, loft: 7, spin: 0 });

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

  it('curves trajectory right (+X) for positive spin and left (-X) for negative spin when shooting upward', () => {
    const rightCurve = createBall(PITCH.centerX, PITCH.centerY);
    const leftCurve = createBall(PITCH.centerX, PITCH.centerY);

    kickBall(rightCurve, { direction: { x: 0, y: -1 }, speed: 24, loft: 3, spin: 0.9 });
    kickBall(leftCurve, { direction: { x: 0, y: -1 }, speed: 24, loft: 3, spin: -0.9 });

    for (let i = 0; i < 60; i++) {
      stepBallPhysics(rightCurve, 1 / 60);
      stepBallPhysics(leftCurve, 1 / 60);
    }

    expect(rightCurve.x).toBeGreaterThan(PITCH.centerX + 1.5);
    expect(leftCurve.x).toBeLessThan(PITCH.centerX - 1.5);
  });

  it('registers a top goal when crossing y = 0 below the crossbar', () => {
    const ball = createBall(PITCH.centerX, 8);
    kickBall(ball, { direction: { x: 0, y: -1 }, speed: 22, loft: 1.5, spin: 0 });

    const allEvents: BallEvent[] = [];
    for (let i = 0; i < 60; i++) {
      allEvents.push(...stepBallPhysics(ball, 1 / 60));
    }

    expect(ball.inGoal).toBe('top');
    expect(allEvents.some((e) => e.type === 'goal' && e.side === 'top')).toBe(true);
  });

  it('does not register a goal when shooting high over the crossbar', () => {
    const ball = createBall(PITCH.centerX, 6);
    ball.z = 3.2;
    kickBall(ball, { direction: { x: 0, y: -1 }, speed: 24, loft: 6, spin: 0 });

    const allEvents: BallEvent[] = [];
    for (let i = 0; i < 40; i++) {
      allEvents.push(...stepBallPhysics(ball, 1 / 60));
    }

    expect(ball.inGoal).toBeNull();
    expect(allEvents.some((e) => e.type === 'goal')).toBe(false);
  });

  it('emits post_hit and deflects when striking the top-left goalpost', () => {
    const leftPostX = PITCH.topGoal.leftX;
    const ball = createBall(leftPostX, 3);
    kickBall(ball, { direction: { x: 0, y: -1 }, speed: 20, loft: 0.5, spin: 0 });

    const allEvents: BallEvent[] = [];
    for (let i = 0; i < 30; i++) {
      allEvents.push(...stepBallPhysics(ball, 1 / 60));
    }

    expect(allEvents.some((e) => e.type === 'post_hit')).toBe(true);
    expect(ball.vy).toBeGreaterThan(0);
  });

  it('predicts curved preview points matching shot spin upward', () => {
    const points = predictBallPath(
      PITCH.centerX,
      PITCH.centerY,
      { direction: { x: 0, y: -1 }, speed: 22, loft: 2, spin: 0.8 },
      15,
      0.03,
    );

    expect(points).toHaveLength(15);
    expect(points[points.length - 1].y).toBeLessThan(PITCH.centerY - 5);
    expect(points[points.length - 1].x).toBeGreaterThan(PITCH.centerX + 0.4);
  });
});
