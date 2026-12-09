import { PITCH } from '@/engine/match/pitch';
import { type PlayerState } from '@/engine/match/player';
import { type MatchFieldActor } from '@/engine/ai/formations';
import { computeLeadPassTarget } from '@/engine/ai/teammateAi';
import {
  computeCoverDefenderTarget,
  computeJockeyTarget,
  computeObstacleAvoidanceDribble,
  computeSmartShotDecision,
  selectSmartPassTarget,
  type PassOptionCandidate,
} from '@/engine/ai/tactics';
import { kickBall, type BallState } from '@/engine/physics/ball';
import { isBodyShieldingBall } from '@/engine/physics/collisions';
import {
  applyActorFirstTouch,
  stepActorLocomotion,
  stepActorPhysicalDribble,
} from '@/engine/physics/locomotion';
import { distance, normalize, type Vec2 } from '@/engine/physics/vector2';
import { angleToDir8Hysteresis } from '@/engine/renderer/animator';

export interface OpponentAiStepResult {
  /** IDs dos atletas (adversários ou marcador da casa) atualmente em ação direta */
  activeActorIds: Set<string>;
  /** ID do adversário portador da bola (ou null) */
  carrierId: string | null;
  kicked: boolean;
  kickPower: number;
  kickKind: 'pass' | 'shot' | null;
  tackledBy: 'away' | 'home' | 'user' | null;
  intercepted: boolean;
}

export const OPPONENT_AI_CONSTANTS = {
  PRESS_ENGAGE_DISTANCE: 24,
  COVER_ENGAGE_DISTANCE: 26,
  CHASE_MAX_DISTANCE: 28,
  CONTROL_DISTANCE: 1.05,
  INTERCEPT_DISTANCE: 0.94,
  MAX_CONTROL_HEIGHT: 1.35,
  DRIBBLE_OFFSET: 0.68,
  TACKLE_RANGE_VS_USER: 0.96,
  TACKLE_RANGE_VS_AI: 0.98,
  USER_TACKLE_RANGE_PASSIVE: 1.12,
  USER_TACKLE_RANGE_ACTIVE: 1.55,
  USER_SLIDE_TACKLE_RANGE: 1.94,
  TACKLE_IMMUNITY_SECONDS: 0.6,
  AUTO_PASS_HOLD_TIME: 1.28,
  PRESSURED_PASS_DISTANCE: 3.8,
  SHOOT_RANGE_FROM_SOUTH_GOAL: 24.0,
} as const;

function steerActorToward(
  actor: MatchFieldActor,
  target: Vec2,
  dt: number,
  options: { sprint?: boolean; jockey?: boolean; lookAt?: Vec2; speedMultiplier?: number } = {},
): void {
  stepActorLocomotion(actor, target, dt, options);
}

function computeAwayPassSpeed(dist: number): number {
  const clamped = Math.max(5, Math.min(40, dist));
  return Math.max(15, Math.min(26, 12.5 + clamped * 0.38));
}

function executeAwayPass(
  carrier: MatchFieldActor,
  ball: BallState,
  targetPos: Vec2,
  targetVel: Vec2,
  useLob = false,
): number {
  const dist = distance(carrier, targetPos);
  const speed = useLob
    ? Math.max(14, Math.min(23.5, 11.2 + dist * 0.34))
    : computeAwayPassSpeed(dist);
  const lead = computeLeadPassTarget(carrier, targetPos, targetVel, speed);
  const dir = normalize({
    x: lead.x - ball.x,
    y: lead.y - ball.y,
  });
  const loft = useLob
    ? Math.max(4.6, Math.min(6.4, 4.1 + dist * 0.065))
    : dist > 23
      ? Math.min(3.8, (dist - 20) * 0.2)
      : 0.25;

  kickBall(ball, {
    direction: dir,
    speed,
    loft,
    spin: 0,
    topspin: useLob ? -0.36 : 0.06,
  });

  carrier.hasBall = false;
  carrier.holdBallTimer = 0;
  carrier.kickCooldown = 0.5;
  carrier.kickAnimTimer = 0.26;
  carrier.kickAnimKind = 'pass';
  carrier.facing = Math.atan2(dir.y, dir.x);
  carrier.facingDir8 = angleToDir8Hysteresis(carrier.facing, carrier.facingDir8);
  return Math.min(1, speed / 26);
}

function buildAwayPassCandidates(
  carrier: MatchFieldActor,
  awayActors: MatchFieldActor[],
): PassOptionCandidate[] {
  const list: PassOptionCandidate[] = [];
  for (const ally of awayActors) {
    if (ally.id === carrier.id) continue;
    list.push({
      id: ally.id,
      pos: { x: ally.x, y: ally.y },
      vel: { x: ally.vx, y: ally.vy },
      isUser: false,
    });
  }
  return list;
}

/**
 * Executa a IA 2.0 adversária & coordenação defensiva (G3):
 * - Marcação Jockey coordenada (contenção pelo lado do gol + gatilho de bote + 2º marcador em cobertura de linha de passe)
 * - Mesma marcação coordenada (pressão + cobertura) para defensores da casa quando o adversário ataca
 * - Condução ofensiva com desvio de obstáculos
 * - Passe com análise de linha (rasteiro, lançamento por cima/lob e desafogo sob pressão)
 * - Finalização inteligente lendo goleiro da casa e bloqueios
 */
export function stepOpponentAi(
  actors: MatchFieldActor[],
  player: PlayerState,
  ball: BallState,
  dt: number,
  userTackleAttempt = false,
  homeGoalkeeperPos: Vec2 | null = null,
  aiOnly = false,
): OpponentAiStepResult {
  const activeActorIds = new Set<string>();
  let kicked = false;
  let kickPower = 0;
  let kickKind: 'pass' | 'shot' | null = null;
  let tackledBy: 'away' | 'home' | 'user' | null = null;
  let intercepted = false;

  const awayActors = actors.filter((a) => a.team === 'away');
  const homeActors = actors.filter((a) => a.team === 'home');

  if (ball.inGoal !== null) {
    for (const a of awayActors) {
      a.hasBall = false;
      a.holdBallTimer = 0;
    }
    return {
      activeActorIds,
      carrierId: null,
      kicked,
      kickPower,
      kickKind,
      tackledBy,
      intercepted,
    };
  }

  let awayCarrier = awayActors.find((a) => a.hasBall) ?? null;
  const homeCarrier = homeActors.find((a) => a.hasBall) ?? null;

  // Valida se o portador adversário ainda está próximo da bola
  if (awayCarrier) {
    const distBall = distance(awayCarrier, ball);
    if (
      awayCarrier.kickCooldown > 0 ||
      ball.z > OPPONENT_AI_CONSTANTS.MAX_CONTROL_HEIGHT ||
      distBall > OPPONENT_AI_CONSTANTS.CONTROL_DISTANCE * 2.0
    ) {
      awayCarrier.hasBall = false;
      awayCarrier.holdBallTimer = 0;
      awayCarrier = null;
    }
  }

  // === CASO 1: ADVERSÁRIO TEM A POSSE (ataque rumo ao Gol Sul + defesa coordenada da casa) ===
  if (awayCarrier) {
    // 1A. Usuário tentando dar o bote físico (lunge) / recuperar a bola!
    const distUser = aiOnly ? Infinity : distance(player, awayCarrier);
    if (!aiOnly) {
    const distUserToBall = distance(player, ball);
    const userLunging = userTackleAttempt || player.tackleTimer > 0;
    const userSliding = player.tackleTimer > 0 && player.tackleKind === 'slide';
    const userTackleRange = userSliding
      ? OPPONENT_AI_CONSTANTS.USER_SLIDE_TACKLE_RANGE
      : userLunging
        ? OPPONENT_AI_CONSTANTS.USER_TACKLE_RANGE_ACTIVE
        : OPPONENT_AI_CONSTANTS.USER_TACKLE_RANGE_PASSIVE;
    const awayShielding = isBodyShieldingBall(awayCarrier, ball, player);

    const userCanDispossess =
      (!awayShielding && distUser <= userTackleRange) ||
      distUserToBall <= (userSliding ? 1.55 : userLunging ? 1.25 : 0.82);

    if (
      player.kickCooldown <= 0 &&
      awayCarrier.tackleImmunityTimer <= 0 &&
      userCanDispossess
    ) {
      awayCarrier.hasBall = false;
      awayCarrier.holdBallTimer = 0;
      awayCarrier.kickCooldown = userSliding ? 1.0 : 0.85;

      // Empurrão físico de dividida no adversário desarmado
      const pushDir = normalize({
        x: awayCarrier.x - player.x,
        y: awayCarrier.y - player.y,
      });
      const pushForce = userSliding ? 4.2 : 2.8;
      awayCarrier.vx += pushDir.x * pushForce;
      awayCarrier.vy += pushDir.y * pushForce;

      if (userSliding || (userLunging && distUserToBall > 1.12)) {
        const pokeDir =
          player.tackleTimer > 0
            ? { x: player.tackleDirX, y: player.tackleDirY }
            : normalize({ x: ball.x - player.x, y: ball.y - player.y });
        const pokeSpeed = userSliding ? 11.2 : 8.2;
        ball.vx = pokeDir.x * pokeSpeed;
        ball.vy = pokeDir.y * pokeSpeed;
        ball.vz = userSliding ? 1.45 : 1.1;
        player.hasBall = false;
      } else {
        player.hasBall = true;
        player.firstTouchTimer = 0.12;
        player.tackleTimer = 0;
      }
      player.kickAnimTimer = userLunging ? 0.22 : 0;
      tackledBy = 'user';
      return {
        activeActorIds,
        carrierId: null,
        kicked: false,
        kickPower: 0.45,
        kickKind: null,
        tackledBy,
        intercepted: false,
      };
    }
    }

    // 1B. Defesa coordenada da casa: 1 marcador em Jockey + 1 cobertura de linha de passe
    const sortedHome = homeActors
      .filter((a) => a.kickCooldown <= 0)
      .map((a) => ({ actor: a, dist: distance(a, awayCarrier!) }))
      .sort((a, b) => a.dist - b.dist);

    const bestHomeDist = sortedHome[0] ? sortedHome[0].dist : 99;
    const primaryHome = sortedHome[0];
    if (primaryHome && primaryHome.dist <= 22) {
      const homePresser = primaryHome.actor;
      activeActorIds.add(homePresser.id);

      const shieldedVsHome = isBodyShieldingBall(awayCarrier, ball, homePresser);
      const jockey = computeJockeyTarget(
        homePresser,
        awayCarrier,
        { x: awayCarrier.vx, y: awayCarrier.vy },
        ball,
        PITCH.bottomGoal,
        shieldedVsHome,
      );
      steerActorToward(homePresser, jockey.target, dt, {
        sprint: jockey.commitTackle,
        jockey: !jockey.commitTackle,
        lookAt: ball,
        speedMultiplier: jockey.commitTackle ? 1.02 : 0.94,
      });

      const canSteal =
        jockey.commitTackle &&
        awayCarrier.tackleImmunityTimer <= 0 &&
        ((!shieldedVsHome && distance(homePresser, awayCarrier) <= OPPONENT_AI_CONSTANTS.TACKLE_RANGE_VS_AI) ||
          distance(homePresser, ball) <= 0.78);

      if (canSteal) {
        awayCarrier.hasBall = false;
        awayCarrier.holdBallTimer = 0;
        awayCarrier.kickCooldown = 0.78;
        homePresser.hasBall = true;
        homePresser.holdBallTimer = 0;
        homePresser.tackleImmunityTimer = OPPONENT_AI_CONSTANTS.TACKLE_IMMUNITY_SECONDS;
        tackledBy = 'home';
        return {
          activeActorIds,
          carrierId: null,
          kicked: false,
          kickPower: 0.42,
          kickKind: null,
          tackledBy,
          intercepted: false,
        };
      }
    }

    const secondaryHome = sortedHome[1];
    if (secondaryHome && secondaryHome.dist <= 26) {
      const homeCover = secondaryHome.actor;
      activeActorIds.add(homeCover.id);
      const awayReceivers = awayActors.filter((a) => a.id !== awayCarrier!.id);
      const coverTarget = computeCoverDefenderTarget(
        awayCarrier,
        awayReceivers,
        PITCH.bottomGoal,
      );
      steerActorToward(homeCover, coverTarget, dt, {
        sprint: secondaryHome.dist > 10,
        lookAt: awayCarrier,
        speedMultiplier: 0.96,
      });
    }

    // 1C. Adversário conduz com desvio de obstáculos e decide finalização ou passe inteligente
    activeActorIds.add(awayCarrier.id);
    awayCarrier.holdBallTimer += dt;

    const homeOpponents: Vec2[] = aiOnly ? homeActors : [player, ...homeActors];
    const nearestHomeThreat = Math.min(distUser, bestHomeDist);
    const underPressure = nearestHomeThreat <= OPPONENT_AI_CONSTANTS.PRESSURED_PASS_DISTANCE;

    const dribbleTarget = computeObstacleAvoidanceDribble(awayCarrier, homeOpponents);
    steerActorToward(awayCarrier, dribbleTarget, dt, {
      sprint: nearestHomeThreat > 6.5,
      speedMultiplier: 0.92,
    });
    stepActorPhysicalDribble(awayCarrier, ball, dt);
    const inShootZone =
      awayCarrier.y >= PITCH.height - OPPONENT_AI_CONSTANTS.SHOOT_RANGE_FROM_SOUTH_GOAL &&
      Math.abs(awayCarrier.x - PITCH.centerX) <= 17.0;

    if (inShootZone && awayCarrier.holdBallTimer >= 0.35) {
      const shotDecision = computeSmartShotDecision(
        awayCarrier,
        ball,
        PITCH.bottomGoal,
        homeGoalkeeperPos,
        homeOpponents,
      );

      if (shotDecision.shouldShoot) {
        kickBall(ball, shotDecision.params);
        awayCarrier.hasBall = false;
        awayCarrier.holdBallTimer = 0;
        awayCarrier.kickCooldown = 0.55;
        awayCarrier.kickAnimTimer = 0.28;
        awayCarrier.kickAnimKind = 'shot';
        awayCarrier.facing = Math.atan2(
          shotDecision.params.direction.y,
          shotDecision.params.direction.x,
        );
        kickPower = shotDecision.power;
        kicked = true;
        kickKind = 'shot';
        awayCarrier = null;
      } else {
        const candidates = buildAwayPassCandidates(awayCarrier, awayActors);
        const passChoice = selectSmartPassTarget(awayCarrier, candidates, homeOpponents, true);
        if (passChoice) {
          kickPower = executeAwayPass(
            awayCarrier,
            ball,
            passChoice.candidate.pos,
            passChoice.candidate.vel,
            passChoice.useLob,
          );
          kicked = true;
          kickKind = 'pass';
          awayCarrier = null;
        }
      }
    } else if (
      (underPressure && awayCarrier.holdBallTimer >= 0.4) ||
      awayCarrier.holdBallTimer >= OPPONENT_AI_CONSTANTS.AUTO_PASS_HOLD_TIME
    ) {
      const candidates = buildAwayPassCandidates(awayCarrier, awayActors);
      const passChoice = selectSmartPassTarget(
        awayCarrier,
        candidates,
        homeOpponents,
        underPressure,
      );
      if (passChoice) {
        kickPower = executeAwayPass(
          awayCarrier,
          ball,
          passChoice.candidate.pos,
          passChoice.candidate.vel,
          passChoice.useLob,
        );
        kicked = true;
        kickKind = 'pass';
        awayCarrier = null;
      } else {
        awayCarrier.holdBallTimer = 0.65;
      }
    }

    return {
      activeActorIds,
      carrierId: awayCarrier ? awayCarrier.id : null,
      kicked,
      kickPower,
      kickKind,
      tackledBy,
      intercepted,
    };
  }

  // === CASO 2: TIME DA CASA TEM A POSSE (1 marcador em Jockey + 1 cobertura de linha de passe) ===
  const userHasBall = !aiOnly && player.hasBall;
  if (userHasBall || homeCarrier) {
    const carrierPos: Vec2 = userHasBall
      ? { x: player.x, y: player.y }
      : { x: homeCarrier!.x, y: homeCarrier!.y };
    const carrierVel: Vec2 = userHasBall
      ? { x: player.vx, y: player.vy }
      : { x: homeCarrier!.vx, y: homeCarrier!.vy };

    // Ordena adversários elegíveis por distância ao portador
    const sortedAway = awayActors
      .filter((a) => a.kickCooldown <= 0)
      .map((a) => ({ actor: a, dist: distance(a, carrierPos) }))
      .sort((a, b) => a.dist - b.dist);

    const primary = sortedAway[0];
    if (primary && primary.dist <= OPPONENT_AI_CONSTANTS.PRESS_ENGAGE_DISTANCE) {
      const presser = primary.actor;
      activeActorIds.add(presser.id);

      const shielded =
        isBodyShieldingBall(carrierPos, ball, presser) ||
        (userHasBall && player.isShielding);
      const jockey = computeJockeyTarget(
        presser,
        carrierPos,
        carrierVel,
        ball,
        PITCH.topGoal,
        shielded,
      );

      // Se o usuário acabou de executar uma finta/corte seco, o marcador sente a inércia do corte!
      const fooledByFeint = userHasBall && player.feintTimer > 0;
      const effectiveCommit = jockey.commitTackle && !fooledByFeint;

      steerActorToward(presser, jockey.target, dt, {
        sprint: effectiveCommit,
        jockey: !effectiveCommit,
        lookAt: ball,
        speedMultiplier: fooledByFeint ? 0.62 : effectiveCommit ? 1.02 : 0.94,
      });

      const postDist = distance(presser, carrierPos);
      const distToBall = distance(presser, ball);
      const shieldedAfter =
        isBodyShieldingBall(carrierPos, ball, presser) ||
        (userHasBall && player.isShielding);

      if (userHasBall) {
        const canReachUserBall =
          !fooledByFeint &&
          ((!shieldedAfter && postDist <= OPPONENT_AI_CONSTANTS.TACKLE_RANGE_VS_USER) ||
            (!player.isShielding && distToBall <= 0.76));
        if (player.kickCooldown <= 0 && canReachUserBall) {
          player.hasBall = false;
          player.firstTouchTimer = 0;
          player.isCharging = false;
          player.chargeTime = 0;
          player.kickCooldown = 0.65;
          presser.hasBall = true;
          presser.holdBallTimer = 0;
          presser.tackleImmunityTimer = OPPONENT_AI_CONSTANTS.TACKLE_IMMUNITY_SECONDS;
          awayCarrier = presser;
          tackledBy = 'away';
        }
      } else if (homeCarrier) {
        const canReachAllyBall =
          (!shieldedAfter && postDist <= OPPONENT_AI_CONSTANTS.TACKLE_RANGE_VS_AI) ||
          distToBall <= 0.78;
        if (homeCarrier.tackleImmunityTimer <= 0 && canReachAllyBall) {
          homeCarrier.hasBall = false;
          homeCarrier.holdBallTimer = 0;
          homeCarrier.kickCooldown = 0.78;
          presser.hasBall = true;
          presser.holdBallTimer = 0;
          presser.tackleImmunityTimer = OPPONENT_AI_CONSTANTS.TACKLE_IMMUNITY_SECONDS;
          awayCarrier = presser;
          tackledBy = 'away';
        }
      }
    }

    // 2º marcador faz cobertura inteligente fechando o passe para o atacante mais perigoso
    const secondary = sortedAway[1];
    if (
      !awayCarrier &&
      secondary &&
      secondary.dist <= OPPONENT_AI_CONSTANTS.COVER_ENGAGE_DISTANCE
    ) {
      const cover = secondary.actor;
      activeActorIds.add(cover.id);

      const homeReceivers: Vec2[] = aiOnly
        ? homeActors.filter((a) => a.id !== homeCarrier?.id)
        : userHasBall
          ? homeActors
          : [player, ...homeActors.filter((a) => a.id !== homeCarrier?.id)];

      const coverTarget = computeCoverDefenderTarget(
        carrierPos,
        homeReceivers,
        PITCH.topGoal,
      );
      steerActorToward(cover, coverTarget, dt, {
        sprint: secondary.dist > 10,
        lookAt: carrierPos,
        speedMultiplier: 0.96,
      });
    }

    return {
      activeActorIds,
      carrierId: awayCarrier ? awayCarrier.id : null,
      kicked,
      kickPower,
      kickKind,
      tackledBy,
      intercepted,
    };
  }

  // === CASO 3: BOLA LIVRE (interceptação direta ou perseguição do adversário mais próximo) ===
  if (ball.z <= OPPONENT_AI_CONSTANTS.MAX_CONTROL_HEIGHT) {
    // 3A. Interceptação instantânea se a bola passou rente a qualquer marcador adversário
    for (const opp of awayActors) {
      if (opp.kickCooldown > 0) continue;
      if (distance(opp, ball) <= OPPONENT_AI_CONSTANTS.INTERCEPT_DISTANCE) {
        opp.hasBall = true;
        opp.holdBallTimer = 0;
        opp.tackleImmunityTimer = OPPONENT_AI_CONSTANTS.TACKLE_IMMUNITY_SECONDS;
        applyActorFirstTouch(opp, ball);
        awayCarrier = opp;
        intercepted = true;
        activeActorIds.add(opp.id);
        return {
          activeActorIds,
          carrierId: opp.id,
          kicked,
          kickPower,
          kickKind,
          tackledBy,
          intercepted,
        };
      }
    }

    // 3B. Adversário mais próximo corre para disputar a bola livre
    let chaser: MatchFieldActor | null = null;
    let bestDist: number = OPPONENT_AI_CONSTANTS.CHASE_MAX_DISTANCE;
    for (const opp of awayActors) {
      if (opp.kickCooldown > 0) continue;
      const d = distance(opp, ball);
      if (d < bestDist) {
        bestDist = d;
        chaser = opp;
      }
    }

    if (chaser) {
      activeActorIds.add(chaser.id);
      const interceptPoint: Vec2 = {
        x: Math.max(1.8, Math.min(PITCH.width - 1.8, ball.x + ball.vx * 0.22)),
        y: Math.max(1.8, Math.min(PITCH.height - 1.8, ball.y + ball.vy * 0.22)),
      };
      steerActorToward(chaser, interceptPoint, dt, { sprint: true });

      if (distance(chaser, ball) <= OPPONENT_AI_CONSTANTS.CONTROL_DISTANCE) {
        chaser.hasBall = true;
        chaser.holdBallTimer = 0;
        chaser.tackleImmunityTimer = OPPONENT_AI_CONSTANTS.TACKLE_IMMUNITY_SECONDS;
        applyActorFirstTouch(chaser, ball);
        awayCarrier = chaser;
        intercepted = true;
      }
    }
  }

  return {
    activeActorIds,
    carrierId: awayCarrier ? awayCarrier.id : null,
    kicked,
    kickPower,
    kickKind,
    tackledBy,
    intercepted,
  };
}
