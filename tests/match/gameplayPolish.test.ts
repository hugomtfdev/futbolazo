import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import { createBall, kickBall, stepBallPhysics } from '@/engine/physics/ball';
import {
  buildLobPassParams,
  buildPassParams,
  buildShotParams,
  createPlayer,
  MAXED_TEST_PLAYER_SKILLS,
  stepPlayer,
} from '@/engine/match/player';
import { createGoalkeeper, GK_CONSTANTS, stepGoalkeeper } from '@/engine/ai/goalkeeper';
import { createMatchFieldActors } from '@/engine/ai/formations';
import { createPassRequestState } from '@/engine/ai/teammateAi';
import { MatchAiCoordinator } from '@/engine/ai/teamAi3';
import { shouldAttemptSmartSlideTackle } from '@/engine/ai/tactics';

describe('Polimento de Gameplay — Carrinhos IA, Faltas (BallImpact), Goleiro Aéreo & Passes', () => {
  it('permite escolher altura e curva pelo ponto de impacto clicado na bola (ballImpact)', () => {
    const player = createPlayer(PITCH.centerX, 22);
    const aim = { x: PITCH.centerX, y: 0 };

    const highShot = buildShotParams(player, aim, 0.75, 0, 'normal', { x: 0, y: 0.85 });
    const lowShot = buildShotParams(player, aim, 0.75, 0, 'normal', { x: 0, y: -0.85 });
    const curveRight = buildShotParams(player, aim, 0.75, 0, 'normal', { x: -0.8, y: 0.2 });
    const curveLeft = buildShotParams(player, aim, 0.75, 0, 'normal', { x: 0.8, y: 0.2 });

    expect(highShot.loft).toBeGreaterThan(lowShot.loft + 4.0);
    expect(lowShot.topspin).toBeGreaterThan(0.3);
    expect(curveRight.spin).toBeGreaterThan(0.5);
    expect(curveLeft.spin).toBeLessThan(-0.5);
  });

  it('goleiro em DIVE_HIGH alcança chutes altos na faixa da gaveta (até o travessão 2.44m)', () => {
    expect(GK_CONSTANTS.MAX_SAVE_HEIGHT).toBeGreaterThanOrEqual(PITCH.goalHeight);

    const gk = createGoalkeeper('top');
    // Chute alto da entrada da meia-lua chegando na gaveta (z ~ 2.15m, igual ao cenário da imagem)
    const highCornerBall = createBall(PITCH.centerX, 20);
    kickBall(highCornerBall, {
      direction: { x: -0.11, y: -1 },
      speed: 25,
      loft: 8.6,
      spin: 0,
    });

    let sawHighDive = false;
    let saved = false;
    for (let i = 0; i < 80; i++) {
      stepBallPhysics(highCornerBall, 1 / 60);
      const res = stepGoalkeeper(gk, highCornerBall, 1 / 60, {
        allowCatchAndDistribute: true,
      });
      if (gk.diving && gk.diveHeightMode === 'high') sawHighDive = true;
      if (res.saved) {
        saved = true;
        break;
      }
      if (highCornerBall.inGoal !== null) break;
    }

    expect(sawHighDive).toBe(true);
    expect(saved).toBe(true);
  });

  it('goleiro permanece no meio (sem pular para o lado) e defende chute forte e alto no centro do gol', () => {
    const gk = createGoalkeeper('top');
    const centerRocket = createBall(PITCH.centerX + 0.12, 18);
    kickBall(centerRocket, {
      direction: { x: 0, y: -1 },
      speed: 31,
      loft: 6.4,
      spin: 0,
    });

    let doveSideways = false;
    let saved = false;
    for (let i = 0; i < 65; i++) {
      stepBallPhysics(centerRocket, 1 / 60);
      const res = stepGoalkeeper(gk, centerRocket, 1 / 60, {
        allowCatchAndDistribute: true,
      });
      if (gk.diving) doveSideways = true;
      if (res.saved) {
        saved = true;
        break;
      }
      if (centerRocket.inGoal !== null) break;
    }

    expect(doveSideways).toBe(false);
    expect(saved).toBe(true);
  });

  it('passes do usuário têm força real física e elevação natural em lançamentos longos e tecla X', () => {
    const player = createPlayer(20, 60);
    const shortAssist = {
      id: 'home-LCM',
      x: 34,
      y: 52,
      vx: 0,
      vy: 0,
      leadX: 34,
      leadY: 52,
      dist: 16,
    };

    const firmPass = buildPassParams(player, { x: 34, y: 52 }, 0, 0.85, shortAssist);
    expect(firmPass.speed).toBeGreaterThan(18);
    expect(firmPass.speed).toBeLessThanOrEqual(25);
    expect(firmPass.loft).toBeGreaterThan(1.5); // carga alta eleva naturalmente

    const lowQuickPass = buildPassParams(player, { x: 34, y: 52 }, 0, 0.25, shortAssist);
    expect(lowQuickPass.speed).toBeGreaterThan(12);
    expect(lowQuickPass.speed).toBeLessThan(20);
    expect(lowQuickPass.loft).toBeLessThan(0.5);

    const lobPass = buildLobPassParams(player, { x: 52, y: 35 }, 0, null);
    expect(lobPass.speed).toBeGreaterThan(17);
    expect(lobPass.speed).toBeLessThanOrEqual(24);
    expect(lobPass.loft).toBeGreaterThan(6.5);
  });

  it('chute colocado (finesse) estilo FIFA/PES gera curva automática escalada pelo atributo Categoria e força por Chute', () => {
    const rookie = createPlayer(24, 24); // lado esquerdo atacando Norte
    rookie.skills = { pace: 50, curve: 45, passing: 50, shooting: 48, dribbling: 50 };

    const star = createPlayer(24, 24);
    star.skills = { pace: 85, curve: 92, passing: 85, shooting: 92, dribbling: 88 };

    const aim = { x: PITCH.centerX + 2.5, y: 0 };
    const rookieFinesse = buildShotParams(rookie, aim, 0.7, 0, 'finesse');
    const starFinesse = buildShotParams(star, aim, 0.7, 0, 'finesse');

    // Da esquerda, curva automática é positiva (fecha para a direita no 2º pau) e cresce com atributo Curva
    expect(rookieFinesse.spin).toBeGreaterThan(0.15);
    expect(starFinesse.spin).toBeGreaterThan(rookieFinesse.spin * 1.6);
    expect(starFinesse.speed).toBeGreaterThan(rookieFinesse.speed);

    // Da direita, curva automática inverte para negativa (fecha para a esquerda)
    const fromRight = createPlayer(44, 24);
    const rightFinesse = buildShotParams(fromRight, { x: PITCH.centerX - 2.5, y: 0 }, 0.7, 0, 'finesse');
    expect(rightFinesse.spin).toBeLessThan(-0.2);
  });

  it('bots defensores da IA disparam carrinhos deslizantes (tackle_slide) quando fecham no portador', () => {
    const actors = createMatchFieldActors(false);
    const player = createPlayer(34, 52);
    player.hasBall = true;
    player.vx = 0;
    player.vy = -5.2;
    const ball = createBall(34, 51.2);

    // Posiciona o volante adversário a ~2.2m na diagonal pronto para dar o carrinho
    const defender = actors.find((a) => a.team === 'away' && a.role === 'RCM')!;
    defender.x = 35.6;
    defender.y = 50.2;
    defender.vx = -3.0;
    defender.vy = 1.5;

    const coordinator = new MatchAiCoordinator();
    let startedSlide = false;

    for (let i = 0; i < 20; i++) {
      coordinator.step({
        actors,
        player,
        ball,
        passRequest: createPassRequestState(),
        dt: 1 / 60,
        gkHasBall: null,
        awayGoalkeeperPos: { x: 34, y: 2 },
        homeGoalkeeperPos: { x: 34, y: 103 },
        userTackleAttempt: false,
        aiOnly: false,
        lastTouchTeam: 'home',
      });
      if (actors.some((a) => a.team === 'away' && a.tackleTimer > 0 && a.tackleKind === 'slide')) {
        startedSlide = true;
        break;
      }
    }

    expect(startedSlide).toBe(true);
  });

  it('shouldAttemptSmartSlideTackle bloqueia carrinhos pelas costas, na área sem bola limpa, em bola aérea e perto demais', () => {
    const baseInput = {
      tackler: { x: 35.6, y: 50.2 },
      tacklerRole: 'RCM',
      tacklerStamina: 80,
      victim: { x: 34, y: 52, vx: 0, vy: -5.2, facing: -Math.PI / 2 },
      ball: { x: 34, y: 51.2, z: 0 },
      shielded: false,
      inOwnBox: false,
      commitTackle: true,
      tackleAggression: 0.95,
    };

    // Cenário ideal: diagonal frontal em portador veloz com bola exposta
    expect(shouldAttemptSmartSlideTackle(baseInput)).toBe(true);

    // Recusa carrinho vindo diretamente pelas costas
    expect(
      shouldAttemptSmartSlideTackle({
        ...baseInput,
        tackler: { x: 34, y: 54.1 },
      }),
    ).toBe(false);

    // Recusa carrinho na própria área quando a bola não está claramente mais próxima que o corpo
    expect(
      shouldAttemptSmartSlideTackle({
        ...baseInput,
        tackler: { x: 35.7, y: 52.0 },
        ball: { x: 34.0, y: 51.8, z: 0 },
        inOwnBox: true,
      }),
    ).toBe(false);

    // Recusa carrinho em bola aérea
    expect(
      shouldAttemptSmartSlideTackle({
        ...baseInput,
        ball: { x: 34, y: 51.2, z: 0.9 },
      }),
    ).toBe(false);

    // Recusa carrinho perto demais (< 1.42m): prioriza bote em pé com controle
    expect(
      shouldAttemptSmartSlideTackle({
        ...baseInput,
        tackler: { x: 34.8, y: 51.4 },
      }),
    ).toBe(false);

    // Respeita perfil de agressividade (paciente recusa a distância maior; agressivo aceita)
    const mediumRange = {
      ...baseInput,
      tackler: { x: 36.1, y: 50.6 }, // ~2.52m
    };
    expect(shouldAttemptSmartSlideTackle({ ...mediumRange, tackleAggression: 0.6 })).toBe(false);
    expect(shouldAttemptSmartSlideTackle({ ...mediumRange, tackleAggression: 1.25 })).toBe(true);
  });

  it('atleta maximizado de teste (OVR 99) supera novato em velocidade de condução, chute, passe e curva', () => {
    expect(MAXED_TEST_PLAYER_SKILLS).toEqual({
      pace: 99,
      curve: 99,
      passing: 99,
      shooting: 99,
      dribbling: 99,
    });

    const rookie = createPlayer(24, 30);
    rookie.skills = { pace: 46, curve: 42, passing: 46, shooting: 46, dribbling: 45 };
    rookie.hasBall = true;

    const legend = createPlayer(24, 30);
    legend.skills = { ...MAXED_TEST_PLAYER_SKILLS };
    legend.hasBall = true;

    const rookieBall = createBall(24, 29.4);
    const legendBall = createBall(24, 29.4);

    for (let i = 0; i < 30; i++) {
      const input = {
        moveX: 0,
        moveY: -1,
        sprint: true,
        aimWorld: { x: PITCH.centerX, y: 0 },
        chargingShot: false,
        releaseShot: false,
        quickPass: false,
        curveSetting: 0,
      };
      stepPlayer(rookie, rookieBall, input, 1 / 60);
      stepPlayer(legend, legendBall, input, 1 / 60);
    }

    expect(Math.hypot(legend.vx, legend.vy)).toBeGreaterThan(
      Math.hypot(rookie.vx, rookie.vy) + 0.5,
    );

    const rookiePass = buildPassParams(rookie, { x: 40, y: 20 }, 0, 0.7);
    const legendPass = buildPassParams(legend, { x: 40, y: 20 }, 0, 0.7);
    expect(legendPass.speed).toBeGreaterThan(rookiePass.speed);

    const rookieShot = buildShotParams(rookie, { x: PITCH.centerX + 2, y: 0 }, 0.8, 0, 'finesse');
    const legendShot = buildShotParams(legend, { x: PITCH.centerX + 2, y: 0 }, 0.8, 0, 'finesse');
    expect(legendShot.speed).toBeGreaterThan(rookieShot.speed);
    expect(legendShot.spin).toBeGreaterThan(rookieShot.spin * 1.8);
  });
});
