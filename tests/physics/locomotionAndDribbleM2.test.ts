import { describe, expect, it } from 'vitest';
import { createBall } from '@/engine/physics/ball';
import {
  applyActorFirstTouch,
  stepActorLocomotion,
  stepActorPhysicalDribble,
} from '@/engine/physics/locomotion';
import { createMatchFieldActors } from '@/engine/ai/formations';
import { stepOpponentAi } from '@/engine/ai/opponentAi';
import { createPlayer, PLAYER_CONSTANTS, stepPlayer } from '@/engine/match/player';
import { angleToDir8Hysteresis } from '@/engine/renderer/animator';

describe('M2 — Locomoção Atlética, Condução Física IA, Finta, Proteção & Carrinho', () => {
  it('aplica histerese direcional em angleToDir8Hysteresis evitando tremulação na fronteira de 22.5°', () => {
    // Fronteira entre E (0 rad) e SE (PI/4 ≈ 0.785) fica em PI/8 ≈ 0.3927 rad
    const slightlyPastBoundary = Math.PI / 8 + 0.05; // +2.8° além da fronteira -> mantém 'E'
    expect(angleToDir8Hysteresis(slightlyPastBoundary, 'E')).toBe('E');

    const clearlyIntoSE = Math.PI / 8 + 0.22; // +12.6° além da fronteira -> muda para 'SE'
    expect(angleToDir8Hysteresis(clearlyIntoSE, 'E')).toBe('SE');
  });

  it('aplica inércia angular, postura jockey, gestão de stamina e rebalanceamento de velocidades na IA', () => {
    const actors = createMatchFieldActors();
    const defender = actors.find((a) => a.team === 'away' && a.role === 'LCB')!;
    defender.x = 34;
    defender.y = 40;
    defender.facing = -Math.PI / 2; // olhando Norte
    defender.stamina = 100;

    // 1. Giro de 180° para o Sul tem inércia angular suave (não vira instantaneamente em 1 frame)
    stepActorLocomotion(defender, { x: 34, y: 60 }, 1 / 60, { sprint: true });
    expect(Math.abs(defender.facing - Math.PI / 2)).toBeGreaterThan(1.0);

    // 2. Sprint prolongado consome stamina e alcança velocidade de sprint acima da corrida base
    for (let i = 0; i < 60; i++) {
      stepActorLocomotion(defender, { x: 34, y: 90 }, 1 / 60, { sprint: true });
    }
    expect(defender.stamina).toBeLessThan(95);
    expect(Math.hypot(defender.vx, defender.vy)).toBeGreaterThan(defender.maxSpeed * 1.15);
    expect(defender.gait).toBe('sprint');

    // 3. Postura Jockey mantém o corpo voltado para o portador enquanto desloca lateralmente
    const lookTarget = { x: 34, y: 55 };
    for (let i = 0; i < 30; i++) {
      stepActorLocomotion(defender, { x: 42, y: 45 }, 1 / 60, {
        jockey: true,
        lookAt: lookTarget,
      });
    }
    expect(defender.gait).toBe('jockey');
    // Olha para o Sul/Sudoeste (na direção de lookTarget) mesmo correndo para +X
    expect(defender.facing).toBeGreaterThan(0.5);
  });

  it('executa condução física por toques e amortecimento de primeiro toque nos atletas da IA', () => {
    const actors = createMatchFieldActors();
    const winger = actors.find((a) => a.team === 'home' && a.role === 'RM')!;
    winger.x = 50;
    winger.y = 55;
    winger.vx = 0;
    winger.vy = -5;
    winger.facing = -Math.PI / 2;
    winger.hasBall = true;

    const ball = createBall(50, 54.4);
    ball.vx = 12;
    ball.vy = 2;

    const cushioned = applyActorFirstTouch(winger, ball);
    expect(cushioned).toBe(true);
    expect(winger.firstTouchTimer).toBeGreaterThan(0);

    for (let i = 0; i < 30; i++) {
      stepActorLocomotion(winger, { x: 50, y: 20 }, 1 / 60, { sprint: true });
      stepActorPhysicalDribble(winger, ball, 1 / 60);
    }

    const gap = Math.hypot(ball.x - winger.x, ball.y - winger.y);
    expect(ball.rotation).toBeGreaterThan(0.5);
    expect(gap).toBeGreaterThan(0.55);
    expect(gap).toBeLessThan(1.4);
  });

  it('executa corte seco / finta rápida e desestabiliza o marcador em jockey', () => {
    const player = createPlayer(34, 50);
    player.hasBall = true;
    player.vx = 0;
    player.vy = -6.5; // correndo para o Norte
    player.facing = -Math.PI / 2;
    const ball = createBall(34, 49.3);

    // Pressiona Espaço (knockOn) cortando bruscamente para a direita (+X) -> aciona Finta / Corte Seco!
    const res = stepPlayer(
      player,
      ball,
      {
        moveX: 1,
        moveY: 0,
        sprint: false,
        aimWorld: { x: 45, y: 45 },
        chargingShot: false,
        releaseShot: false,
        quickPass: false,
        knockOn: true,
        curveSetting: 0,
      },
      1 / 60,
    );

    expect(res.feinted).toBe(true);
    expect(res.knockedOn).toBe(false);
    expect(player.feintTimer).toBeGreaterThan(0);
    expect(player.hasBall).toBe(true);
    expect(player.vx).toBeGreaterThan(6.5);

    // Marcador colado durante a janela da finta não consegue roubar instantaneamente
    const actors = createMatchFieldActors();
    for (const a of actors) {
      a.x = 5;
      a.y = 5;
    }
    const presser = actors.find((a) => a.team === 'away')!;
    presser.x = player.x + 0.7;
    presser.y = player.y - 0.3;

    const oppRes = stepOpponentAi(actors, player, ball, 1 / 60, false);
    expect(oppRes.tackledBy).toBeNull();
    expect(player.hasBall).toBe(true);
  });

  it('ativa proteção corporal (C) virando de costas para o marcador e bloqueando desarme', () => {
    const player = createPlayer(34, 50);
    player.hasBall = true;
    player.facing = -Math.PI / 2;
    const ball = createBall(34, 49.3);

    // Marcador está ao Norte (y = 48.2): segurar C vira o portador para o Sul (costas pro marcador)
    for (let i = 0; i < 25; i++) {
      stepPlayer(
        player,
        ball,
        {
          moveX: 0,
          moveY: -1,
          sprint: true,
          shield: true,
          nearestThreatPos: { x: 34, y: 48.2 },
          aimWorld: { x: 34, y: 0 },
          chargingShot: false,
          releaseShot: false,
          quickPass: false,
          curveSetting: 0,
        },
        1 / 60,
      );
    }

    expect(player.isShielding).toBe(true);
    expect(Math.hypot(player.vx, player.vy)).toBeLessThanOrEqual(
      PLAYER_CONSTANTS.SHIELD_SPEED + 0.25,
    );
    expect(player.facing).toBeGreaterThan(0.5); // virou para o Sul protegendo a bola
  });

  it('diferencia bote em pé de carrinho deslizante com maior alcance e fase de recuperação', () => {
    const standPlayer = createPlayer(34, 52);
    const slidePlayer = createPlayer(34, 52);
    const ball = createBall(34, 50.2);

    const standRes = stepPlayer(
      standPlayer,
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

    const slideRes = stepPlayer(
      slidePlayer,
      ball,
      {
        moveX: 0,
        moveY: -1,
        sprint: true,
        aimWorld: { x: 34, y: 40 },
        chargingShot: false,
        releaseShot: false,
        quickPass: false,
        slideTackle: true,
        curveSetting: 0,
      },
      1 / 60,
      true,
    );

    expect(standRes.tackleKind).toBe('stand');
    expect(slideRes.tackleKind).toBe('slide');
    expect(Math.abs(slidePlayer.vy)).toBeGreaterThan(Math.abs(standPlayer.vy));
    expect(slidePlayer.tackleTimer).toBeGreaterThan(standPlayer.tackleTimer);
    expect(slidePlayer.gait).toBe('slide');

    // Após o término do carrinho, entra na janela breve de recuperação
    for (let i = 0; i < 25; i++) {
      stepPlayer(
        slidePlayer,
        ball,
        {
          moveX: 0,
          moveY: -1,
          sprint: false,
          aimWorld: { x: 34, y: 40 },
          chargingShot: false,
          releaseShot: false,
          quickPass: false,
          curveSetting: 0,
        },
        1 / 60,
        true,
      );
    }
    expect(slidePlayer.tackleTimer).toBe(0);
    expect(slidePlayer.tackleRecoverTimer).toBeGreaterThan(0);
  });
});
