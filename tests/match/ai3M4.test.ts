import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import { createBall, kickBall } from '@/engine/physics/ball';
import { DEFAULT_AI_PROFILE } from '@/engine/ai/aiProfile';
import { createMatchFieldActors } from '@/engine/ai/formations';
import {
  computePhysicalGroundPassSpeed,
  evaluateDynamicPass,
  predictBallTrajectory,
  solveTimeToIntercept,
  SpaceControlGrid,
} from '@/engine/ai/spatialAnalysis';
import { computeTeamTacticalPlan } from '@/engine/ai/teamDirector';
import {
  createActorBrainMemory,
  decideCarrierAction,
  tryActorAerialHeader,
} from '@/engine/ai/utilityBrain';
import { createPlayer } from '@/engine/match/player';
import { createPassRequestState } from '@/engine/ai/teammateAi';
import { MatchAiCoordinator } from '@/engine/ai/teamAi3';

describe('M4 — IA 3.0 dos 21 Jogadores (TTI, Space Map, Diretor Tático & Utility AI)', () => {
  it('calcula força física de passe compensando arrasto na grama em velocidades futebolísticas naturais', () => {
    const shortPass = computePhysicalGroundPassSpeed(8, 6.4);
    const mediumPass = computePhysicalGroundPassSpeed(16, 7.2);
    const longDrivenPass = computePhysicalGroundPassSpeed(26, 7.8);

    expect(shortPass.speed).toBeGreaterThanOrEqual(11);
    expect(shortPass.speed).toBeLessThanOrEqual(16);
    expect(mediumPass.speed).toBeGreaterThan(shortPass.speed + 4);
    expect(longDrivenPass.speed).toBeGreaterThanOrEqual(22);
    expect(longDrivenPass.speed).toBeLessThanOrEqual(24);
  });

  it('prevê trajetória 2.5D com ponto de queda (landingPoint) e resolve TTI de interceptação', () => {
    const ball = createBall(20, 60);
    kickBall(ball, {
      direction: { x: 1, y: -0.4 },
      speed: 18,
      loft: 6.4,
      spin: 0,
      topspin: -0.3,
    });

    const traj = predictBallTrajectory(ball, 2.2, 0.08);
    expect(traj.samples.length).toBeGreaterThan(6);
    expect(traj.landingPoint).not.toBeNull();
    expect(traj.landingPoint!.x).toBeGreaterThan(26);
    expect(traj.landingPoint!.t).toBeGreaterThan(0.4);

    const chaser = { x: traj.landingPoint!.x, y: traj.landingPoint!.y + 2.5, vx: 0, vy: 0, sprintSpeed: 7.2 };
    const sol = solveTimeToIntercept(chaser, traj, 1.38);
    expect(sol.reachable).toBe(true);
    expect(sol.time).toBeGreaterThan(0.2);
    expect(Math.hypot(sol.point.x - traj.landingPoint!.x, sol.point.y - traj.landingPoint!.y)).toBeLessThan(4.5);
  });

  it('avalia linha de passe por TTI e promove passe longo bloqueado no meio para lançamento alto (lob)', () => {
    const origin = { x: 34, y: 70 };
    const receiver = { x: 34, y: 45, vx: 0, vy: -3.5, sprintSpeed: 7.2 };

    const openEval = evaluateDynamicPass({
      origin,
      receiver,
      opponents: [{ x: 12, y: 55, vx: 0, vy: 0, sprintSpeed: 6.8 }],
      attackDirY: -1,
    });
    expect(openEval.viable).toBe(true);
    expect(openEval.intent).not.toBe('lob');

    const blockedEval = evaluateDynamicPass({
      origin,
      receiver,
      opponents: [{ x: 34, y: 58, vx: 0, vy: 0, sprintSpeed: 7.0 }],
      attackDirY: -1,
    });
    expect(blockedEval.intent).toBe('lob');
    expect(blockedEval.params.loft).toBeGreaterThan(5.0);
  });

  it('mapeia controle espacial (SpaceControlGrid) e encontra bolsos de espaço livre', () => {
    const grid = new SpaceControlGrid();
    // Concentra adversários na esquerda e deixa o corredor direito aberto
    const awayLeft = [
      { x: 12, y: 30 },
      { x: 16, y: 36 },
      { x: 20, y: 28 },
      { x: 14, y: 44 },
    ];
    const home = [
      { x: 52, y: 40 },
      { x: 50, y: 55 },
    ];
    grid.update(home, awayLeft);

    const leftControl = grid.sampleControl(15, 34, 'home');
    const rightControl = grid.sampleControl(52, 34, 'home');
    expect(rightControl).toBeGreaterThan(leftControl + 0.35);

    const pocket = grid.findBestOpenPocket('home', {
      minX: 8,
      maxX: 60,
      minY: 22,
      maxY: 44,
    });
    expect(pocket.point.x).toBeGreaterThan(38);
  });

  it('Diretor Tático coordena papéis sem conflito no ataque, na defesa e no receptor de passe ativo', () => {
    const actors = createMatchFieldActors(true);
    const homeActors = actors.filter((a) => a.team === 'home');
    const awayActors = actors.filter((a) => a.team === 'away');
    const ball = createBall(34, 42);
    const traj = predictBallTrajectory(ball);
    const grid = new SpaceControlGrid();
    grid.update(homeActors, awayActors);

    const carrier = homeActors.find((a) => a.role === 'RCM')!;
    carrier.x = 34;
    carrier.y = 42;
    carrier.hasBall = true;

    const homePlan = computeTeamTacticalPlan({
      team: 'home',
      teamActors: homeActors,
      opponentActors: awayActors,
      allActors: actors,
      ball,
      trajectory: traj,
      spaceGrid: grid,
      possessionTeam: 'home',
      carrierPos: carrier,
      carrierVel: { x: 0, y: -3 },
      carrierId: carrier.id,
      activePass: null,
      userPos: null,
      userDistToBall: Infinity,
      profile: DEFAULT_AI_PROFILE,
    });

    const roles = Array.from(homePlan.assignments.values()).map((a) => a.role);
    expect(roles.filter((r) => r === 'CARRIER')).toHaveLength(1);
    expect(roles.some((r) => r === 'DEEP_RUN' || r === 'BOX_TARGET')).toBe(true);
    expect(roles.some((r) => r === 'WIDE_WING')).toBe(true);
    expect(roles.some((r) => r === 'SUPPORT')).toBe(true);

    // Passe em voo ativa exatamente 1 RECEIVER correndo ao encontro da bola
    const receiver = homeActors.find((a) => a.role === 'RS')!;
    const passPlan = computeTeamTacticalPlan({
      team: 'home',
      teamActors: homeActors,
      opponentActors: awayActors,
      allActors: actors,
      ball,
      trajectory: traj,
      spaceGrid: grid,
      possessionTeam: null,
      carrierPos: ball,
      carrierVel: { x: 0, y: 0 },
      carrierId: null,
      activePass: {
        team: 'home',
        passerId: carrier.id,
        receiverId: receiver.id,
        targetPoint: { x: receiver.x, y: receiver.y - 4 },
        timer: 1.5,
      },
      userPos: null,
      userDistToBall: Infinity,
      profile: DEFAULT_AI_PROFILE,
    });

    expect(passPlan.assignments.get(receiver.id)?.role).toBe('RECEIVER');
  });

  it('Utility AI conduz com commitment em espaço aberto (sem passe precipitado) e responde ao pedido do usuário', () => {
    const actors = createMatchFieldActors(false);
    const homeActors = actors.filter((a) => a.team === 'home');
    const carrier = homeActors.find((a) => a.role === 'LCM')!;
    carrier.x = 34;
    carrier.y = 60;
    carrier.hasBall = true;
    carrier.holdBallTimer = 0.25;

    const ball = createBall(34, 59.3);
    const mem = createActorBrainMemory();
    mem.committedAction = 'CARRY';
    mem.commitTimer = 0.8;

    const farOpponents = [{ x: 10, y: 20, vx: 0, vy: 0, sprintSpeed: 6.8 }];
    const grid = new SpaceControlGrid();
    grid.update(homeActors, farOpponents);

    const allies = [
      { id: 'user', x: 34, y: 38, vx: 0, vy: -3, maxSpeed: 5.5, sprintSpeed: 7.4, isUser: true, role: 'RS' },
      ...homeActors
        .filter((a) => a.id !== carrier.id)
        .map((a) => ({
          id: a.id,
          x: a.x,
          y: a.y,
          vx: a.vx,
          vy: a.vy,
          maxSpeed: a.maxSpeed,
          sprintSpeed: a.sprintSpeed,
          isUser: false,
          role: a.role,
        })),
    ];

    // 1. Sem pedido do usuário e com corredor aberto -> mantém condução (zero passe precipitado!)
    const carryDecision = decideCarrierAction({
      carrier,
      memory: mem,
      ball,
      allies,
      opponents: farOpponents,
      opponentGkPos: { x: PITCH.centerX, y: 2 },
      spaceGrid: grid,
      userRequestActive: false,
      profile: DEFAULT_AI_PROFILE,
      dt: 1 / 60,
    });
    expect(carryDecision.action).toBe('CARRY');

    // 2. Com pedido de passe do usuário -> executa passe firme imediatamente
    const passDecision = decideCarrierAction({
      carrier,
      memory: mem,
      ball,
      allies,
      opponents: farOpponents,
      opponentGkPos: { x: PITCH.centerX, y: 2 },
      spaceGrid: grid,
      userRequestActive: true,
      profile: DEFAULT_AI_PROFILE,
      dt: 1 / 60,
    });
    expect(passDecision.action).toBe('PASS');
    expect(passDecision.passToUser).toBe(true);
    expect(passDecision.kickParams!.speed).toBeGreaterThan(18);
  });

  it('executa cabeceio ofensivo da IA dentro da área e evita futevôlei no meio-campo', () => {
    const actors = createMatchFieldActors(true);
    const striker = actors.find((a) => a.team === 'home' && a.role === 'RS')!;

    // 1. No meio-campo (y = 52), prefere esperar a bola baixar para dominar no pé
    striker.x = 34;
    striker.y = 52;
    const midBall = createBall(34.3, 51.8);
    midBall.z = 1.85;
    expect(tryActorAerialHeader(striker, midBall, { x: 34, y: 2 }).headed).toBe(false);

    // 2. Dentro da grande área ofensiva (y = 10), salta e cabeceia firme no canto aberto!
    striker.x = 34;
    striker.y = 10;
    const boxBall = createBall(34.2, 9.7);
    boxBall.z = 1.9;
    const res = tryActorAerialHeader(striker, boxBall, { x: 36.2, y: 2 });
    expect(res.headed).toBe(true);
    expect(res.kind).toBe('shot');
    expect(striker.headerJumpTimer).toBeGreaterThan(0);
    expect(boxBall.vy).toBeLessThan(-14);

    // Integração rápida com MatchAiCoordinator
    const coordinator = new MatchAiCoordinator();
    const player = createPlayer(34, 60);
    const stepRes = coordinator.step({
      actors,
      player,
      ball: createBall(34, 52),
      passRequest: createPassRequestState(),
      dt: 1 / 60,
      gkHasBall: null,
      awayGoalkeeperPos: { x: 34, y: 2 },
      homeGoalkeeperPos: { x: 34, y: 103 },
      userTackleAttempt: false,
      aiOnly: true,
      lastTouchTeam: 'home',
    });
    expect(coordinator.lastHomePlan).not.toBeNull();
    expect(coordinator.lastAwayPlan).not.toBeNull();
    expect(stepRes.tackledBy).toBeNull();
  });

  it('drena firstTouchTimer e dribbleTouchTimer de bots sem bola para nunca travar animação de receive', () => {
    const actors = createMatchFieldActors(true);
    const runner = actors.find((a) => a.team === 'home' && a.role === 'LS')!;
    runner.hasBall = false;
    runner.firstTouchTimer = 0.15;
    runner.dribbleTouchTimer = 0.16;

    const coordinator = new MatchAiCoordinator();
    const player = createPlayer(34, 60);
    const ball = createBall(34, 52);

    for (let i = 0; i < 15; i++) {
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
        aiOnly: true,
        lastTouchTeam: 'home',
      });
    }

    expect(runner.firstTouchTimer).toBe(0);
    expect(runner.dribbleTouchTimer).toBe(0);
  });
});
