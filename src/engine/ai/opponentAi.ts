import { PITCH } from '@/engine/match/pitch';
import { type PlayerState } from '@/engine/match/player';
import { type MatchFieldActor } from '@/engine/ai/formations';
import { computeLeadPassTarget } from '@/engine/ai/teammateAi';
import { kickBall, type BallState } from '@/engine/physics/ball';
import { isBodyShieldingBall } from '@/engine/physics/collisions';
import { distance, normalize, type Vec2 } from '@/engine/physics/vector2';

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
  TACKLE_IMMUNITY_SECONDS: 0.6,
  AUTO_PASS_HOLD_TIME: 1.3,
  PRESSURED_PASS_DISTANCE: 3.5,
  SHOOT_RANGE_FROM_SOUTH_GOAL: 23.5,
} as const;

function steerActorToward(
  actor: MatchFieldActor,
  target: Vec2,
  maxSpeed: number,
  dt: number,
): void {
  const dx = target.x - actor.x;
  const dy = target.y - actor.y;
  const dist = Math.hypot(dx, dy);

  let desiredVx = 0;
  let desiredVy = 0;
  if (dist > 0.14) {
    const spd = Math.min(maxSpeed, dist * 4.4);
    desiredVx = (dx / dist) * spd;
    desiredVy = (dy / dist) * spd;
  }

  const accel = Math.min(1, 12.5 * dt);
  actor.vx += (desiredVx - actor.vx) * accel;
  actor.vy += (desiredVy - actor.vy) * accel;

  actor.x = Math.max(1.5, Math.min(PITCH.width - 1.5, actor.x + actor.vx * dt));
  actor.y = Math.max(1.5, Math.min(PITCH.height - 1.5, actor.y + actor.vy * dt));

  const speed = Math.hypot(actor.vx, actor.vy);
  if (speed > 0.45) {
    actor.stridePhase += speed * dt * 2.1;
    actor.facing = Math.atan2(actor.vy, actor.vx);
  }
}

function computeAwayPassSpeed(dist: number): number {
  const clamped = Math.max(5, Math.min(40, dist));
  return Math.max(15, Math.min(26, 12.5 + clamped * 0.38));
}

function executeAwayPass(
  carrier: MatchFieldActor,
  ball: BallState,
  receiver: MatchFieldActor,
): number {
  const dist = distance(carrier, receiver);
  const speed = computeAwayPassSpeed(dist);
  const lead = computeLeadPassTarget(
    carrier,
    { x: receiver.x, y: receiver.y },
    { x: receiver.vx, y: receiver.vy },
    speed,
  );
  const dir = normalize({
    x: lead.x - ball.x,
    y: lead.y - ball.y,
  });
  const loft = dist > 22 ? Math.min(3.8, (dist - 20) * 0.2) : 0.25;

  kickBall(ball, {
    direction: dir,
    speed,
    loft,
    spin: 0,
  });

  carrier.hasBall = false;
  carrier.holdBallTimer = 0;
  carrier.kickCooldown = 0.5;
  carrier.kickAnimTimer = 0.26;
  carrier.facing = Math.atan2(dir.y, dir.x);
  return Math.min(1, speed / 26);
}

function executeShotOnSouthGoal(carrier: MatchFieldActor, ball: BallState): number {
  // Mira um dos cantos do Gol Sul (y = 105)
  const aimOffset = carrier.x < PITCH.centerX ? 2.25 : -2.25;
  const target: Vec2 = {
    x: PITCH.centerX + aimOffset,
    y: PITCH.bottomGoal.lineY,
  };
  const dir = normalize({
    x: target.x - ball.x,
    y: target.y - ball.y,
  });

  const shotSpeed = 24.0;
  kickBall(ball, {
    direction: dir,
    speed: shotSpeed,
    loft: 2.2,
    spin: carrier.x < PITCH.centerX ? 0.25 : -0.25,
  });

  carrier.hasBall = false;
  carrier.holdBallTimer = 0;
  carrier.kickCooldown = 0.55;
  carrier.kickAnimTimer = 0.28;
  carrier.facing = Math.atan2(dir.y, dir.x);
  return 0.78;
}

function selectBestAwayPassTarget(
  carrier: MatchFieldActor,
  awayActors: MatchFieldActor[],
): MatchFieldActor | null {
  let bestScore = -Infinity;
  let best: MatchFieldActor | null = null;

  for (const ally of awayActors) {
    if (ally.id === carrier.id) continue;
    const dist = distance(carrier, ally);
    if (dist < 6 || dist > 32) continue;

    // Progresso em direção ao Gol Sul (+Y)
    const progressSouth = ally.y - carrier.y;
    if (progressSouth < 2.5) continue;

    const score = progressSouth * 1.35 - Math.abs(dist - 16) * 0.35;
    if (score > bestScore) {
      bestScore = score;
      best = ally;
    }
  }

  return best;
}

/**
 * Executa a IA adversária (Sprint 2.3):
 * - Marcação por papel: 1 marcador pressiona o portador + 1 cobertura fecha linha de passe (sem enxame)
 * - Desarme justo sobre usuário/companheiros e possibilidade do usuário dar o bote de volta
 * - Interceptação de bolas livres/passes errados
 * - Transição ofensiva conduzindo, tabelando e finalizando no Gol Sul (y = 105)
 */
export function stepOpponentAi(
  actors: MatchFieldActor[],
  player: PlayerState,
  ball: BallState,
  dt: number,
  userTackleAttempt = false,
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

  // === CASO 1: ADVERSÁRIO TEM A POSSE (ataque rumo ao Gol Sul + defesa da casa tentando recuperar) ===
  if (awayCarrier) {
    // 1A. Usuário tentando dar o bote físico (lunge) / recuperar a bola!
    const distUser = distance(player, awayCarrier);
    const distUserToBall = distance(player, ball);
    const userLunging = userTackleAttempt || player.tackleTimer > 0;
    const userTackleRange = userLunging
      ? OPPONENT_AI_CONSTANTS.USER_TACKLE_RANGE_ACTIVE
      : OPPONENT_AI_CONSTANTS.USER_TACKLE_RANGE_PASSIVE;
    const awayShielding = isBodyShieldingBall(awayCarrier, ball, player);

    const userCanDispossess =
      (!awayShielding && distUser <= userTackleRange) ||
      distUserToBall <= (userLunging ? 1.25 : 0.82);

    if (
      player.kickCooldown <= 0 &&
      awayCarrier.tackleImmunityTimer <= 0 &&
      userCanDispossess
    ) {
      awayCarrier.hasBall = false;
      awayCarrier.holdBallTimer = 0;
      awayCarrier.kickCooldown = 0.85;

      // Empurrão físico de dividida no adversário desarmado
      const pushDir = normalize({
        x: awayCarrier.x - player.x,
        y: awayCarrier.y - player.y,
      });
      awayCarrier.vx += pushDir.x * 2.8;
      awayCarrier.vy += pushDir.y * 2.8;

      if (userLunging && distUserToBall > 1.12) {
        // Bote no limite do alcance: bola espirra viva na direção do bote (dividida real!)
        const pokeDir =
          player.tackleTimer > 0
            ? { x: player.tackleDirX, y: player.tackleDirY }
            : normalize({ x: ball.x - player.x, y: ball.y - player.y });
        ball.vx = pokeDir.x * 8.2;
        ball.vy = pokeDir.y * 8.2;
        ball.vz = 1.1;
        player.hasBall = false;
      } else {
        // Desarme limpo: usuário ganha a posse imediatamente com controle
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

    // 1B. Um companheiro da casa pressiona o portador adversário
    let homePresser: MatchFieldActor | null = null;
    let bestHomeDist = 20;
    for (const ally of homeActors) {
      if (ally.kickCooldown > 0) continue;
      const d = distance(ally, awayCarrier);
      if (d < bestHomeDist) {
        bestHomeDist = d;
        homePresser = ally;
      }
    }

    if (homePresser) {
      activeActorIds.add(homePresser.id);
      const pressTarget: Vec2 = {
        x: awayCarrier.x,
        y: Math.min(PITCH.height - 2, awayCarrier.y + 0.6),
      };
      steerActorToward(homePresser, pressTarget, homePresser.maxSpeed * 1.05, dt);

      if (
        awayCarrier.tackleImmunityTimer <= 0 &&
        distance(homePresser, awayCarrier) <= OPPONENT_AI_CONSTANTS.TACKLE_RANGE_VS_AI
      ) {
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

    // 1C. Adversário conduz em direção ao Gol Sul (y = 105) e decide passe ou finalização
    activeActorIds.add(awayCarrier.id);
    awayCarrier.holdBallTimer += dt;

    // Puxa gradualmente para o corredor central ao aproximar da grande área Sul
    const targetX =
      awayCarrier.y > PITCH.height - 34
        ? awayCarrier.x + (PITCH.centerX - awayCarrier.x) * 0.35
        : awayCarrier.x;
    const dribbleTarget: Vec2 = {
      x: Math.max(6, Math.min(PITCH.width - 6, targetX)),
      y: Math.min(PITCH.height - 12, awayCarrier.y + 14),
    };
    steerActorToward(awayCarrier, dribbleTarget, awayCarrier.maxSpeed * 0.9, dt);

    const targetBallX =
      awayCarrier.x + Math.cos(awayCarrier.facing) * OPPONENT_AI_CONSTANTS.DRIBBLE_OFFSET;
    const targetBallY =
      awayCarrier.y + Math.sin(awayCarrier.facing) * OPPONENT_AI_CONSTANTS.DRIBBLE_OFFSET;
    const pull = Math.min(1, 14 * dt);
    ball.x += (targetBallX - ball.x) * pull;
    ball.y += (targetBallY - ball.y) * pull;
    ball.vx = awayCarrier.vx;
    ball.vy = awayCarrier.vy;
    ball.z = Math.max(0, ball.z - 8 * dt);
    ball.vz = 0;
    ball.spin *= 0.72;
    ball.topspin *= 0.72;
    ball.rotation += Math.hypot(awayCarrier.vx, awayCarrier.vy) * 0.56 * dt;

    const nearestHomeThreat = Math.min(distUser, bestHomeDist);
    const inShootZone =
      awayCarrier.y >= PITCH.height - OPPONENT_AI_CONSTANTS.SHOOT_RANGE_FROM_SOUTH_GOAL &&
      Math.abs(awayCarrier.x - PITCH.centerX) <= 16.5;

    if (inShootZone && awayCarrier.holdBallTimer >= 0.35) {
      kickPower = executeShotOnSouthGoal(awayCarrier, ball);
      kicked = true;
      kickKind = 'shot';
      awayCarrier = null;
    } else if (
      (nearestHomeThreat <= OPPONENT_AI_CONSTANTS.PRESSURED_PASS_DISTANCE &&
        awayCarrier.holdBallTimer >= 0.42) ||
      awayCarrier.holdBallTimer >= OPPONENT_AI_CONSTANTS.AUTO_PASS_HOLD_TIME
    ) {
      const receiver = selectBestAwayPassTarget(awayCarrier, awayActors);
      if (receiver) {
        kickPower = executeAwayPass(awayCarrier, ball, receiver);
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

  // === CASO 2: TIME DA CASA TEM A POSSE (1 marcador pressiona + 1 faz cobertura) ===
  if (player.hasBall || homeCarrier) {
    const carrierPos: Vec2 = player.hasBall
      ? { x: player.x, y: player.y }
      : { x: homeCarrier!.x, y: homeCarrier!.y };

    // Ordena adversários elegíveis por distância ao portador
    const sortedAway = awayActors
      .filter((a) => a.kickCooldown <= 0)
      .map((a) => ({ actor: a, dist: distance(a, carrierPos) }))
      .sort((a, b) => a.dist - b.dist);

    const primary = sortedAway[0];
    if (primary && primary.dist <= OPPONENT_AI_CONSTANTS.PRESS_ENGAGE_DISTANCE) {
      const presser = primary.actor;
      activeActorIds.add(presser.id);

      // Fecha ângulo ligeiramente pelo lado do Gol Norte para marcar com inteligência
      const pressTarget: Vec2 = {
        x: carrierPos.x,
        y: Math.max(3, carrierPos.y - 0.55),
      };
      steerActorToward(presser, pressTarget, presser.maxSpeed * 1.04, dt);

      const postDist = distance(presser, carrierPos);
      const distToBall = distance(presser, ball);
      const shielded = isBodyShieldingBall(carrierPos, ball, presser);
      if (player.hasBall) {
        const canReachUserBall =
          (!shielded && postDist <= OPPONENT_AI_CONSTANTS.TACKLE_RANGE_VS_USER) ||
          distToBall <= 0.76;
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
          (!shielded && postDist <= OPPONENT_AI_CONSTANTS.TACKLE_RANGE_VS_AI) ||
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

    // 2º marcador faz cobertura / fecha linha de passe entre bola e Gol Norte (ou marca o usuário!)
    const secondary = sortedAway[1];
    if (
      !awayCarrier &&
      secondary &&
      secondary.dist <= OPPONENT_AI_CONSTANTS.COVER_ENGAGE_DISTANCE
    ) {
      const cover = secondary.actor;
      activeActorIds.add(cover.id);

      const coverTarget: Vec2 = homeCarrier
        ? {
            // Fecha a linha de passe para o centroavante do usuário
            x: (carrierPos.x + player.x) * 0.5,
            y: Math.max(6, (carrierPos.y + player.y) * 0.5 - 1.5),
          }
        : {
            // Faz sobra defensiva entre o usuário e o Gol Norte
            x: carrierPos.x + (PITCH.centerX - carrierPos.x) * 0.3,
            y: Math.max(6, carrierPos.y - 7.5),
          };
      steerActorToward(cover, coverTarget, cover.maxSpeed * 0.94, dt);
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
      steerActorToward(chaser, interceptPoint, chaser.maxSpeed * 1.08, dt);

      if (distance(chaser, ball) <= OPPONENT_AI_CONSTANTS.CONTROL_DISTANCE) {
        chaser.hasBall = true;
        chaser.holdBallTimer = 0;
        chaser.tackleImmunityTimer = OPPONENT_AI_CONSTANTS.TACKLE_IMMUNITY_SECONDS;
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
