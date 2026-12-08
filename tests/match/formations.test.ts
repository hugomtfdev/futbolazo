import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import {
  computeZoneTarget,
  createMatchFieldActors,
  resetActorsToKickoff,
  stepFormationActors,
} from '@/engine/ai/formations';
import { createGoalkeeper, stepGoalkeeper } from '@/engine/ai/goalkeeper';
import { createBall, kickBall, stepBallPhysics } from '@/engine/physics/ball';

describe('4-4-2 match formations and dual goalkeepers (Sprint 2.1)', () => {
  it('creates 19 AI outfield actors (9 home + 10 away) completing 22 players with user and 2 GKs', () => {
    const actors = createMatchFieldActors();
    const home = actors.filter((a) => a.team === 'home');
    const away = actors.filter((a) => a.team === 'away');

    expect(actors).toHaveLength(19);
    expect(home).toHaveLength(9);
    expect(away).toHaveLength(10);
  });

  it('places both teams legally in their own halves on kickoff with away players outside center circle', () => {
    const actors = createMatchFieldActors();
    resetActorsToKickoff(actors);

    for (const actor of actors) {
      if (actor.team === 'home') {
        expect(actor.y).toBeGreaterThan(PITCH.centerY);
      } else {
        expect(actor.y).toBeLessThan(PITCH.centerY);
        const distCenter = Math.hypot(actor.x - PITCH.centerX, actor.y - PITCH.centerY);
        expect(distCenter).toBeGreaterThan(PITCH.centerCircleRadius);
      }
    }
  });

  it('shifts tactical blocks vertically and horizontally following the ball position', () => {
    const actors = createMatchFieldActors();
    const mid = actors.find((a) => a.team === 'home' && a.role === 'LCM')!;

    const targetNorthRight = computeZoneTarget(mid, { x: PITCH.width - 8, y: 12 });
    const targetSouthLeft = computeZoneTarget(mid, { x: 8, y: PITCH.height - 12 });

    expect(targetNorthRight.y).toBeLessThan(targetSouthLeft.y - 20);
    expect(targetNorthRight.x).toBeGreaterThan(targetSouthLeft.x + 8);

    // Simula alguns passos de deslocamento em bloco
    const startY = mid.y;
    for (let i = 0; i < 60; i++) {
      stepFormationActors(actors, { x: PITCH.centerX, y: 10 }, 1 / 60);
    }
    expect(mid.y).toBeLessThan(startY - 2);
  });

  it('supports home goalkeeper guarding the South goal (y = 105) and deflecting downward shots', () => {
    const homeGk = createGoalkeeper('bottom');
    expect(homeGk.side).toBe('bottom');
    expect(homeGk.y).toBeGreaterThan(PITCH.height - 5);

    const ball = createBall(PITCH.centerX, PITCH.height - 14);
    kickBall(ball, { direction: { x: 0, y: 1 }, speed: 20, loft: 0.7, spin: 0 });

    let saved = false;
    for (let i = 0; i < 60; i++) {
      stepBallPhysics(ball, 1 / 60);
      const res = stepGoalkeeper(homeGk, ball, 1 / 60);
      if (res.saved) {
        saved = true;
        break;
      }
    }

    expect(saved).toBe(true);
    expect(ball.inGoal).toBeNull();
    expect(ball.vy).toBeLessThan(0);
  });
});
