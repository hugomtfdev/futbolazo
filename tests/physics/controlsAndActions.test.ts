import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import { createBall, stepBallPhysics } from '@/engine/physics/ball';
import {
  buildPassParams,
  buildShotParams,
  createPlayer,
  findAssistedPassTarget,
  stepPlayer,
} from '@/engine/match/player';
import { createMatchFieldActors } from '@/engine/ai/formations';
import { stepOpponentAi } from '@/engine/ai/opponentAi';

describe('Stage G2 — Expressive Controls, Shots, Passes, Headers, Knock-on & Lunge Tackle', () => {
  it('differentiates low driven, normal, and chip shots with realistic loft and topspin/backspin', () => {
    const player = createPlayer(PITCH.centerX, 24);
    const aim = { x: PITCH.centerX, y: 0 };

    const low = buildShotParams(player, aim, 0.8, 0, 'low');
    const normal = buildShotParams(player, aim, 0.8, 0, 'normal');
    const chip = buildShotParams(player, aim, 0.55, 0, 'chip');

    expect(low.loft).toBeLessThan(0.8);
    expect(low.speed).toBeGreaterThan(normal.speed);
    expect(low.topspin).toBeGreaterThan(0.3);

    expect(chip.loft).toBeGreaterThan(6.0);
    expect(chip.speed).toBeLessThan(normal.speed * 0.7);
    expect(chip.topspin).toBeLessThan(-0.5);
  });

  it('finds best assisted pass target inside aim cone and scales chargeable pass speed', () => {
    const origin = { x: 34, y: 55 };
    const candidates = [
      { id: 'ally-front', x: 36, y: 38, vx: 0, vy: -4 },
      { id: 'ally-side', x: 58, y: 55, vx: 0, vy: 0 },
    ];

    const target = findAssistedPassTarget(origin, { x: 37, y: 35 }, candidates, 0.4);
    expect(target).not.toBeNull();
    expect(target?.id).toBe('ally-front');
    // Lead target projeta levemente à frente na direção da corrida (-Y)
    expect(target!.leadY).toBeLessThan(38);

    const player = createPlayer(origin.x, origin.y);
    const shortPass = buildPassParams(player, { x: 34, y: 40 }, 0, 0.1, null);
    const longPass = buildPassParams(player, { x: 34, y: 15 }, 0, 0.95, null);
    expect(longPass.speed).toBeGreaterThan(shortPass.speed + 8);
  });

  it('executes a lobbed through pass with high loft and backspin', () => {
    const player = createPlayer(34, 52);
    player.hasBall = true;
    const ball = createBall(34, 51.3);

    const res = stepPlayer(
      player,
      ball,
      {
        moveX: 0,
        moveY: 0,
        sprint: false,
        aimWorld: { x: 46, y: 26 },
        chargingShot: false,
        releaseShot: false,
        quickPass: false,
        lobPass: true,
        curveSetting: 0.2,
      },
      1 / 60,
    );

    expect(res.kicked).toBe(true);
    expect(res.kickKind).toBe('lob_pass');
    expect(ball.vz).toBeGreaterThan(4.5);
    expect(ball.topspin).toBeLessThan(0);
  });

  it('buffers a first-time shot before the ball arrives and fires automatically on arrival', () => {
    const player = createPlayer(34, 24);
    // Bola vindo em direção ao jogador a 2.8m de distância
    const ball = createBall(34, 26.8);
    ball.vy = -12;

    // 1. Pré-carrega o chute enquanto a bola ainda se aproxima
    for (let i = 0; i < 6; i++) {
      stepBallPhysics(ball, 1 / 60);
      stepPlayer(
        player,
        ball,
        {
          moveX: 0,
          moveY: 0,
          sprint: false,
          aimWorld: { x: 34, y: 0 },
          chargingShot: true,
          releaseShot: false,
          quickPass: false,
          shotStyle: 'low',
          curveSetting: 0,
        },
        1 / 60,
      );
    }

    // 2. Solta o botão ligeiramente antes de a bola chegar -> entra no input buffer
    stepBallPhysics(ball, 1 / 60);
    const releaseRes = stepPlayer(
      player,
      ball,
      {
        moveX: 0,
        moveY: 0,
        sprint: false,
        aimWorld: { x: 34, y: 0 },
        chargingShot: false,
        releaseShot: true,
        quickPass: false,
        shotStyle: 'low',
        curveSetting: 0,
      },
      1 / 60,
    );

    let firedFirstTime = releaseRes.kicked && releaseRes.kickKind === 'shot';
    if (!firedFirstTime) {
      expect(player.bufferedAction).not.toBeNull();
      for (let i = 0; i < 15; i++) {
        stepBallPhysics(ball, 1 / 60);
        const stepRes = stepPlayer(
          player,
          ball,
          {
            moveX: 0,
            moveY: 0,
            sprint: false,
            aimWorld: { x: 34, y: 0 },
            chargingShot: false,
            releaseShot: false,
            quickPass: false,
            shotStyle: 'low',
            curveSetting: 0,
          },
          1 / 60,
        );
        if (stepRes.kicked && stepRes.kickKind === 'shot') {
          firedFirstTime = true;
          break;
        }
      }
    }

    expect(firedFirstTime).toBe(true);
    expect(ball.vy).toBeLessThan(-12);
    expect(player.bufferedAction).toBeNull();
  });

  it('performs an aerial header jump on high crosses above ground control height', () => {
    const player = createPlayer(34, 12);
    const ball = createBall(34.6, 11.6);
    ball.z = 1.95; // acima do domínio no chão (1.25m), dentro da janela de cabeceio
    ball.vx = -6;

    // Carrega rapidamente e solta o chute no ar
    for (let i = 0; i < 5; i++) {
      stepPlayer(
        player,
        ball,
        {
          moveX: 0,
          moveY: 0,
          sprint: false,
          aimWorld: { x: 34, y: 0 },
          chargingShot: true,
          releaseShot: false,
          quickPass: false,
          curveSetting: 0,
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
        aimWorld: { x: 34, y: 0 },
        chargingShot: false,
        releaseShot: true,
        quickPass: false,
        curveSetting: 0,
      },
      1 / 60,
    );

    expect(res.kicked).toBe(true);
    expect(res.kickKind).toBe('header');
    expect(player.headerJumpTimer).toBeGreaterThan(0);
    expect(ball.vy).toBeLessThan(-14);
  });

  it('executes a knock-on burst dribble when pressing Space with the ball', () => {
    const player = createPlayer(34, 50);
    player.hasBall = true;
    const ball = createBall(34, 49.3);

    const res = stepPlayer(
      player,
      ball,
      {
        moveX: 1,
        moveY: -1,
        sprint: false,
        aimWorld: { x: 40, y: 40 },
        chargingShot: false,
        releaseShot: false,
        quickPass: false,
        knockOn: true,
        curveSetting: 0,
      },
      1 / 60,
    );

    expect(res.knockedOn).toBe(true);
    expect(player.hasBall).toBe(false);
    expect(player.stamina).toBeLessThan(100);
    expect(ball.vx).toBeGreaterThan(5);
    expect(ball.vy).toBeLessThan(-5);
  });

  it('performs a physical lunge tackle without the ball and pokes the ball loose at max reach', () => {
    const player = createPlayer(34, 52);
    const ball = createBall(34, 50.6);

    const lungeRes = stepPlayer(
      player,
      ball,
      {
        moveX: 0,
        moveY: -1,
        sprint: false,
        aimWorld: { x: 34, y: 40 },
        chargingShot: false,
        releaseShot: false,
        quickPass: false,
        tackleLunge: true,
        curveSetting: 0,
      },
      1 / 60,
      true,
    );

    expect(lungeRes.tackleStarted).toBe(true);
    expect(player.tackleTimer).toBeGreaterThan(0);
    expect(player.vy).toBeLessThan(-9);
    expect(player.stamina).toBeLessThan(100);

    // Dividida lateral no limite do alcance contra portador adversário -> bola espirra viva!
    const actors = createMatchFieldActors();
    const awayCarrier = actors.find((a) => a.team === 'away' && a.role === 'RCM')!;
    awayCarrier.x = 34;
    awayCarrier.y = 50.6;
    awayCarrier.hasBall = true;
    awayCarrier.tackleImmunityTimer = 0;

    const tackleBall = createBall(34, 51.2);
    player.x = 35.15;
    player.y = 50.8; // bote lateral (sem shielding): distUser ≈ 1.17 (< 1.55), distUserToBall ≈ 1.22 (> 1.12)
    player.kickCooldown = 0;

    const oppRes = stepOpponentAi(actors, player, tackleBall, 1 / 60, false);
    expect(oppRes.tackledBy).toBe('user');
    expect(awayCarrier.hasBall).toBe(false);
    expect(Math.hypot(tackleBall.vx, tackleBall.vy)).toBeGreaterThan(5);
  });
});
