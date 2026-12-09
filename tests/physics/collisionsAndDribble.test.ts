import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import {
  createBall,
  kickBall,
  stepBallPhysics,
  type BallEvent,
} from '@/engine/physics/ball';
import {
  isBodyShieldingBall,
  resolveBallBodyCollisions,
  resolveBodyCollisions,
  type PhysicsBody,
} from '@/engine/physics/collisions';
import { createPlayer, PLAYER_CONSTANTS, stepPlayer } from '@/engine/match/player';
import { createMatchFieldActors } from '@/engine/ai/formations';
import { stepOpponentAi } from '@/engine/ai/opponentAi';

describe('Stage G1 — Ball Physics 2.0, Collisions & Dynamic Dribble', () => {
  it('prevents goalpost tunneling on ultra-fast shots via sub-stepping', () => {
    const leftPostX = PITCH.topGoal.leftX;
    const ball = createBall(leftPostX, 1.2);
    // 36 m/s (130 km/h) percorreria 0.60m em 1 tick sem sub-stepping (> 0.38m de soma dos raios)
    kickBall(ball, { direction: { x: 0, y: -1 }, speed: 36, loft: 0.4, spin: 0 });

    const events: BallEvent[] = [];
    for (let i = 0; i < 10; i++) {
      events.push(...stepBallPhysics(ball, 1 / 60));
    }

    expect(events.some((e) => e.type === 'post_hit')).toBe(true);
    expect(ball.vy).toBeGreaterThan(0);
    expect(ball.inGoal).toBeNull();
  });

  it('applies topspin dip and backspin float/brake physics distinctly', () => {
    const topspinBall = createBall(PITCH.centerX, 40);
    const backspinBall = createBall(PITCH.centerX, 40);

    kickBall(topspinBall, {
      direction: { x: 0, y: -1 },
      speed: 22,
      loft: 6.5,
      spin: 0,
      topspin: 1.0,
    });
    kickBall(backspinBall, {
      direction: { x: 0, y: -1 },
      speed: 22,
      loft: 6.5,
      spin: 0,
      topspin: -1.0,
    });

    let maxZTop = 0;
    let maxZBack = 0;
    for (let i = 0; i < 45; i++) {
      stepBallPhysics(topspinBall, 1 / 60);
      stepBallPhysics(backspinBall, 1 / 60);
      maxZTop = Math.max(maxZTop, topspinBall.z);
      maxZBack = Math.max(maxZBack, backspinBall.z);
    }

    // Backspin flutua mais alto; topspin mergulha antes
    expect(maxZBack).toBeGreaterThan(maxZTop + 0.15);
  });

  it('blocks balls from entering the goal net from the outside side/back', () => {
    const ball = createBall(PITCH.topGoal.leftX - 1.2, -1.2);
    kickBall(ball, { direction: { x: 1, y: 0 }, speed: 14, loft: 0.3, spin: 0 });

    for (let i = 0; i < 20; i++) {
      stepBallPhysics(ball, 1 / 60);
    }

    expect(ball.inGoal).toBeNull();
    expect(ball.x).toBeLessThanOrEqual(PITCH.topGoal.leftX);
    expect(ball.vx).toBeLessThan(0);
  });

  it('separates overlapping player bodies with shoulder-to-shoulder collision response', () => {
    const bodies: PhysicsBody[] = [
      {
        id: 'a',
        team: 'home',
        x: 34,
        y: 50,
        vx: 4,
        vy: 0,
        radius: PLAYER_CONSTANTS.RADIUS,
      },
      {
        id: 'b',
        team: 'away',
        x: 34.4,
        y: 50,
        vx: -4,
        vy: 0,
        radius: PLAYER_CONSTANTS.RADIUS,
      },
    ];

    const contacts = resolveBodyCollisions(bodies, 2);
    const finalDist = Math.hypot(bodies[1].x - bodies[0].x, bodies[1].y - bodies[0].y);

    expect(contacts).toBeGreaterThan(0);
    expect(finalDist).toBeGreaterThanOrEqual(PLAYER_CONSTANTS.RADIUS * 2 - 0.04);
    expect(bodies[0].vx).toBeLessThan(4);
    expect(bodies[1].vx).toBeGreaterThan(-4);
  });

  it('deflects fast shots off defender bodies while allowing slow passes to be controlled', () => {
    const defender: PhysicsBody = {
      id: 'away-LCB',
      team: 'away',
      x: 34,
      y: 25,
      vx: 0,
      vy: 0,
      radius: PLAYER_CONSTANTS.RADIUS,
    };

    // Chute forte direto no zagueiro -> bloqueio / desvio físico
    const shotBall = createBall(34, 27);
    kickBall(shotBall, { direction: { x: 0, y: -1 }, speed: 28, loft: 1.0, spin: 0 });

    let deflection = null;
    for (let i = 0; i < 10; i++) {
      const prev = { x: shotBall.x, y: shotBall.y };
      stepBallPhysics(shotBall, 1 / 60);
      deflection = resolveBallBodyCollisions(shotBall, prev, [defender]);
      if (deflection) break;
    }

    expect(deflection).not.toBeNull();
    expect(deflection?.bodyId).toBe('away-LCB');
    expect(deflection?.team).toBe('away');
    expect(shotBall.vy).toBeGreaterThan(0);

    // Passe rasteiro lento -> não quica na canela, fica disponível para domínio
    const passBall = createBall(34, 25.5);
    passBall.vx = 0;
    passBall.vy = -7;
    const prevSlow = { x: 34, y: 25.65 };
    const slowDeflection = resolveBallBodyCollisions(passBall, prevSlow, [defender]);
    expect(slowDeflection).toBeNull();
  });

  it('detects body shielding and prevents tackling straight through the carrier back', () => {
    // Portador em (34, 40) com a bola à frente em (34, 39.25) e marcador atrás em (34, 40.88)
    const carrierPos = { x: 34, y: 40 };
    const ballPos = { x: 34, y: 39.25 };
    const tacklerBehind = { x: 34, y: 40.88 };
    const tacklerFront = { x: 34, y: 38.8 };

    expect(isBodyShieldingBall(carrierPos, ballPos, tacklerBehind)).toBe(true);
    expect(isBodyShieldingBall(carrierPos, ballPos, tacklerFront)).toBe(false);

    // Integração com stepOpponentAi: marcador nas costas não rouba atravessando o usuário
    const actors = createMatchFieldActors();
    for (const a of actors) {
      a.x = 5;
      a.y = 5;
    }
    const presser = actors.find((a) => a.team === 'away')!;
    presser.x = 34;
    presser.y = 40.92;

    const player = createPlayer(34, 40);
    player.hasBall = true;
    player.facing = -Math.PI / 2;
    const ball = createBall(34, 39.25);

    const res = stepOpponentAi(actors, player, ball, 1 / 60, false);
    expect(res.tackledBy).toBeNull();
    expect(player.hasBall).toBe(true);
  });

  it('applies smooth turn inertia, directional first touch, and dynamic dribble roll', () => {
    const player = createPlayer(34, 50);
    player.facing = -Math.PI / 2; // olhando para o Norte

    // 1. Passe rápido chegando ao usuário que segura direita (+X) -> primeiro toque direcional
    const ball = createBall(34, 50.8);
    ball.vx = 0;
    ball.vy = -13;

    const firstRes = stepPlayer(
      player,
      ball,
      {
        moveX: 1,
        moveY: 0,
        sprint: false,
        aimWorld: { x: 40, y: 50 },
        chargingShot: false,
        releaseShot: false,
        quickPass: false,
        curveSetting: 0,
      },
      1 / 60,
    );

    expect(firstRes.firstTouch).toBe(true);
    expect(player.hasBall).toBe(true);
    expect(player.firstTouchTimer).toBeGreaterThan(0);
    expect(ball.vx).toBeGreaterThan(0.5);

    // 2. Giro de 180° (de Norte para Sul) tem inércia angular suave em vez de snap em 1 frame
    const playerTurn = createPlayer(34, 50);
    playerTurn.facing = -Math.PI / 2;
    const ballTurn = createBall(34, 49.3);
    playerTurn.hasBall = true;

    stepPlayer(
      playerTurn,
      ballTurn,
      {
        moveX: 0,
        moveY: 1,
        sprint: false,
        aimWorld: { x: 34, y: 60 },
        chargingShot: false,
        releaseShot: false,
        quickPass: false,
        curveSetting: 0,
      },
      1 / 60,
    );
    // Após 1 único frame, ainda não completou 180° instantaneamente
    expect(Math.abs(playerTurn.facing - Math.PI / 2)).toBeGreaterThan(1.0);

    // 3. Condução em sprint gera rotação real na bola e adianta levemente à frente do pé
    const sprinter = createPlayer(34, 50);
    sprinter.facing = -Math.PI / 2;
    const sprintBall = createBall(34, 49.3);
    for (let i = 0; i < 25; i++) {
      stepPlayer(
        sprinter,
        sprintBall,
        {
          moveX: 0,
          moveY: -1,
          sprint: true,
          aimWorld: { x: 34, y: 0 },
          chargingShot: false,
          releaseShot: false,
          quickPass: false,
          curveSetting: 0,
        },
        1 / 60,
      );
    }

    const dribbleGap = Math.hypot(sprintBall.x - sprinter.x, sprintBall.y - sprinter.y);
    expect(sprinter.hasBall).toBe(true);
    expect(sprintBall.rotation).toBeGreaterThan(0.5);
    expect(dribbleGap).toBeGreaterThan(0.6);
    expect(dribbleGap).toBeLessThan(1.45);
  });
});
