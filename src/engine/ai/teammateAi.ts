import { PITCH } from '@/engine/match/pitch';
import { type PlayerState } from '@/engine/match/player';
import { type MatchFieldActor } from '@/engine/ai/formations';
import { kickBall, type BallState } from '@/engine/physics/ball';
import { distance, normalize, type Vec2 } from '@/engine/physics/vector2';

export interface PassRequestState {
  /** Tempo restante de pedido ativo (segundos) */
  activeTimer: number;
  /** Cooldown curto para evitar repetição instantânea de som/efeito */
  cooldown: number;
}

export interface TeammateAiStepResult {
  /** IDs dos atletas atualmente controlados pela IA com bola (chaser/carrier) */
  activeActorIds: Set<string>;
  /** ID do companheiro que está conduzindo a bola neste instante (ou null) */
  carrierId: string | null;
  kicked: boolean;
  kickPower: number;
  kickKind: 'pass' | 'shot' | null;
  passToUser: boolean;
}

export const TEAMMATE_AI_CONSTANTS = {
  PASS_REQUEST_DURATION: 0.85,
  PASS_REQUEST_COOLDOWN: 0.35,
  CONTROL_DISTANCE: 1.05,
  MAX_CONTROL_HEIGHT: 1.35,
  DRIBBLE_OFFSET: 0.68,
  CHASE_MAX_DISTANCE: 34,
  USER_PRIORITY_DISTANCE: 2.2,
  MIN_HOLD_BEFORE_USER_PASS: 0.16,
  AUTO_PASS_HOLD_TIME: 1.45,
  SHOOT_RANGE_Y: 20.5,
  MAX_PASS_DISTANCE: 44,
} as const;

export function createPassRequestState(): PassRequestState {
  return {
    activeTimer: 0,
    cooldown: 0,
  };
}

/**
 * Dispara o pedido de passe do jogador (Espaço ou Clique Esquerdo sem a bola).
 * Retorna true se o pedido foi aceito (fora de cooldown).
 */
export function triggerPassRequest(req: PassRequestState): boolean {
  if (req.cooldown > 0) return false;
  req.activeTimer = TEAMMATE_AI_CONSTANTS.PASS_REQUEST_DURATION;
  req.cooldown = TEAMMATE_AI_CONSTANTS.PASS_REQUEST_COOLDOWN;
  return true;
}

/**
 * Calcula velocidade ideal do passe conforme a distância (curto, médio ou lançamento).
 */
export function computePassSpeed(dist: number): number {
  const clamped = Math.max(4, Math.min(42, dist));
  return Math.max(12.5, Math.min(24.5, 10.5 + clamped * 0.36));
}

/**
 * Calcula ponto futuro (passe na corrida / lead pass) para um receptor em movimento.
 */
export function computeLeadPassTarget(
  passerPos: Vec2,
  receiverPos: Vec2,
  receiverVel: Vec2,
  passSpeed: number,
): Vec2 {
  const dist = distance(passerPos, receiverPos);
  const travelTime = Math.min(1.15, dist / Math.max(8, passSpeed));
  // Fator 0.68 entrega a bola ligeiramente à frente da passada sem exagerar em sprints
  const rawX = receiverPos.x + receiverVel.x * travelTime * 0.68;
  const rawY = receiverPos.y + receiverVel.y * travelTime * 0.68;

  return {
    x: Math.max(2.5, Math.min(PITCH.width - 2.5, rawX)),
    y: Math.max(2.5, Math.min(PITCH.height - 2.5, rawY)),
  };
}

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
  if (dist > 0.15) {
    const spd = Math.min(maxSpeed, dist * 4.2);
    desiredVx = (dx / dist) * spd;
    desiredVy = (dy / dist) * spd;
  }

  const accel = Math.min(1, 12 * dt);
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

function executePass(
  carrier: MatchFieldActor,
  ball: BallState,
  targetPos: Vec2,
  targetVel: Vec2,
): number {
  const dist = distance(carrier, targetPos);
  const speed = computePassSpeed(dist);
  const leadTarget = computeLeadPassTarget(carrier, targetPos, targetVel, speed);
  const dir = normalize({
    x: leadTarget.x - ball.x,
    y: leadTarget.y - ball.y,
  });

  // Lançamentos mais longos ganham leve elevação (loft) realista
  const loft = dist > 22 ? Math.min(4.2, (dist - 20) * 0.22) : 0.25;

  kickBall(ball, {
    direction: dir,
    speed,
    loft,
    spin: 0,
  });

  carrier.hasBall = false;
  carrier.holdBallTimer = 0;
  carrier.kickCooldown = 0.48;
  carrier.kickAnimTimer = 0.26;
  carrier.facing = Math.atan2(dir.y, dir.x);
  return Math.min(1, speed / 26);
}

function executeShotOnNorthGoal(carrier: MatchFieldActor, ball: BallState): number {
  // Mira levemente deslocada do centro do gol (canto esquerdo ou direito conforme posição X)
  const aimOffset = carrier.x < PITCH.centerX ? 2.1 : -2.1;
  const target: Vec2 = {
    x: PITCH.centerX + aimOffset,
    y: PITCH.topGoal.lineY,
  };
  const dir = normalize({
    x: target.x - ball.x,
    y: target.y - ball.y,
  });

  const shotSpeed = 24.5;
  kickBall(ball, {
    direction: dir,
    speed: shotSpeed,
    loft: 2.3,
    spin: carrier.x < PITCH.centerX ? -0.25 : 0.25,
  });

  carrier.hasBall = false;
  carrier.holdBallTimer = 0;
  carrier.kickCooldown = 0.55;
  carrier.kickAnimTimer = 0.28;
  carrier.facing = Math.atan2(dir.y, dir.x);
  return 0.78;
}

function selectBestAutoPassTarget(
  carrier: MatchFieldActor,
  homeActors: MatchFieldActor[],
  player: PlayerState,
): { pos: Vec2; vel: Vec2; isUser: boolean } | null {
  let bestScore = -Infinity;
  let best: { pos: Vec2; vel: Vec2; isUser: boolean } | null = null;

  // Avalia o usuário (Centroavante #9) com bônus de protagonismo quando bem posicionado
  const userDist = distance(carrier, player);
  if (userDist >= 5 && userDist <= 34) {
    const progressNorth = carrier.y - player.y; // positivo = usuário está mais à frente
    const score = progressNorth * 1.4 + 12 - Math.abs(userDist - 14) * 0.35;
    if (progressNorth > -4 && score > bestScore) {
      bestScore = score;
      best = {
        pos: { x: player.x, y: player.y },
        vel: { x: player.vx, y: player.vy },
        isUser: true,
      };
    }
  }

  // Avalia outros companheiros avançando pelo campo
  for (const ally of homeActors) {
    if (ally.id === carrier.id) continue;
    const dist = distance(carrier, ally);
    if (dist < 6 || dist > 30) continue;

    const progressNorth = carrier.y - ally.y;
    if (progressNorth < 3) continue; // passe automático busca progredir no campo

    const score = progressNorth * 1.25 - Math.abs(dist - 15) * 0.35;
    if (score > bestScore) {
      bestScore = score;
      best = {
        pos: { x: ally.x, y: ally.y },
        vel: { x: ally.vx, y: ally.vy },
        isUser: false,
      };
    }
  }

  return best;
}

/**
 * Executa a IA dos companheiros do time da casa com a bola:
 * - Busca bolas livres (sem roubar do jogador quando ele está em cima da bola)
 * - Conduz em direção ao Gol Norte
 * - Responde imediatamente ao pedido de passe do usuário com passe na corrida (lead pass)
 * - Troca passes progressivos e finaliza perto da grande área
 */
export function stepTeammateAi(
  actors: MatchFieldActor[],
  player: PlayerState,
  ball: BallState,
  passRequest: PassRequestState,
  dt: number,
  opponentHasBall = false,
): TeammateAiStepResult {
  const activeActorIds = new Set<string>();
  let kicked = false;
  let kickPower = 0;
  let kickKind: 'pass' | 'shot' | null = null;
  let passToUser = false;

  // Atualiza timers do pedido de passe
  if (passRequest.activeTimer > 0) {
    passRequest.activeTimer = Math.max(0, passRequest.activeTimer - dt);
  }
  if (passRequest.cooldown > 0) {
    passRequest.cooldown = Math.max(0, passRequest.cooldown - dt);
  }

  // Atualiza cooldowns, imunidade de bote e animações de chute de todos os atletas IA
  for (const actor of actors) {
    if (actor.kickCooldown > 0) {
      actor.kickCooldown = Math.max(0, actor.kickCooldown - dt);
    }
    if (actor.kickAnimTimer > 0) {
      actor.kickAnimTimer = Math.max(0, actor.kickAnimTimer - dt);
    }
    if (actor.tackleImmunityTimer > 0) {
      actor.tackleImmunityTimer = Math.max(0, actor.tackleImmunityTimer - dt);
    }
  }

  const homeActors = actors.filter((a) => a.team === 'home');

  // Se o usuário, um adversário está com a bola ou a bola entrou no gol, nenhum companheiro segura a bola
  if (player.hasBall || opponentHasBall || ball.inGoal !== null) {
    for (const actor of homeActors) {
      actor.hasBall = false;
      actor.holdBallTimer = 0;
    }
    if (player.hasBall) {
      passRequest.activeTimer = 0;
    }
    return {
      activeActorIds,
      carrierId: null,
      kicked,
      kickPower,
      kickKind,
      passToUser,
    };
  }

  // 1. Verifica se algum companheiro já tem a posse
  let carrier = homeActors.find((a) => a.hasBall) ?? null;
  if (carrier) {
    const distBall = distance(carrier, ball);
    if (
      carrier.kickCooldown > 0 ||
      ball.z > TEAMMATE_AI_CONSTANTS.MAX_CONTROL_HEIGHT ||
      distBall > TEAMMATE_AI_CONSTANTS.CONTROL_DISTANCE * 1.9
    ) {
      carrier.hasBall = false;
      carrier.holdBallTimer = 0;
      carrier = null;
    }
  }

  // 2. Se ninguém tem a posse, o companheiro mais próximo corre atrás da bola livre
  if (!carrier) {
    const userDistToBall = distance(player, ball);
    const userIsRightOnBall = userDistToBall <= TEAMMATE_AI_CONSTANTS.USER_PRIORITY_DISTANCE;

    let chaser: MatchFieldActor | null = null;
    let bestDist: number = TEAMMATE_AI_CONSTANTS.CHASE_MAX_DISTANCE;

    if (!userIsRightOnBall) {
      for (const ally of homeActors) {
        if (ally.kickCooldown > 0) continue;
        const d = distance(ally, ball);
        if (d < bestDist) {
          bestDist = d;
          chaser = ally;
        }
      }
    }

    if (chaser) {
      // Só persegue se estiver mais perto ou comparável ao usuário (evita competir com o jogador na mesma bola)
      const chaserShouldContest =
        bestDist <= userDistToBall + 2.5 || userDistToBall > 5.5;

      if (chaserShouldContest) {
        activeActorIds.add(chaser.id);
        const interceptTarget: Vec2 = {
          x: Math.max(1.8, Math.min(PITCH.width - 1.8, ball.x + ball.vx * 0.22)),
          y: Math.max(1.8, Math.min(PITCH.height - 1.8, ball.y + ball.vy * 0.22)),
        };
        steerActorToward(chaser, interceptTarget, chaser.maxSpeed * 1.12, dt);

        // Checa domínio
        const distAfter = distance(chaser, ball);
        if (
          distAfter <= TEAMMATE_AI_CONSTANTS.CONTROL_DISTANCE &&
          ball.z <= TEAMMATE_AI_CONSTANTS.MAX_CONTROL_HEIGHT
        ) {
          chaser.hasBall = true;
          chaser.holdBallTimer = 0;
          chaser.tackleImmunityTimer = 0.45;
          carrier = chaser;
        }
      }
    }
  }

  // 3. Condução e decisão de passe/chute do companheiro portador
  if (carrier) {
    activeActorIds.add(carrier.id);
    carrier.holdBallTimer += dt;

    // Conduz progressivamente rumo ao ataque Norte (puxando levemente para o corredor central perto da área)
    const targetX =
      carrier.y < 32
        ? carrier.x + (PITCH.centerX - carrier.x) * 0.35
        : carrier.x;
    const dribbleTarget: Vec2 = {
      x: Math.max(6, Math.min(PITCH.width - 6, targetX)),
      y: Math.max(12, carrier.y - 14),
    };
    steerActorToward(carrier, dribbleTarget, carrier.maxSpeed * 0.9, dt);

    // Mantém a bola rolando naturalmente à frente dos pés durante a condução
    const targetBallX = carrier.x + Math.cos(carrier.facing) * TEAMMATE_AI_CONSTANTS.DRIBBLE_OFFSET;
    const targetBallY = carrier.y + Math.sin(carrier.facing) * TEAMMATE_AI_CONSTANTS.DRIBBLE_OFFSET;
    const pull = Math.min(1, 14 * dt);
    ball.x += (targetBallX - ball.x) * pull;
    ball.y += (targetBallY - ball.y) * pull;
    ball.vx = carrier.vx;
    ball.vy = carrier.vy;
    ball.z = Math.max(0, ball.z - 8 * dt);
    ball.vz = 0;
    ball.spin *= 0.72;
    ball.topspin *= 0.72;
    ball.rotation += Math.hypot(carrier.vx, carrier.vy) * 0.56 * dt;

    // Prioridade 1: Usuário pediu passe (Espaço ou Clique Esq. sem a bola)!
    const distToUser = distance(carrier, player);
    if (
      passRequest.activeTimer > 0 &&
      carrier.holdBallTimer >= TEAMMATE_AI_CONSTANTS.MIN_HOLD_BEFORE_USER_PASS &&
      distToUser >= 2.6 &&
      distToUser <= TEAMMATE_AI_CONSTANTS.MAX_PASS_DISTANCE
    ) {
      kickPower = executePass(
        carrier,
        ball,
        { x: player.x, y: player.y },
        { x: player.vx, y: player.vy },
      );
      kicked = true;
      kickKind = 'pass';
      passToUser = true;
      passRequest.activeTimer = 0;
      carrier = null;
    } else if (
      // Prioridade 2: Chegou na zona de finalização perto da área adversária
      carrier.holdBallTimer >= 0.45 &&
      carrier.y <= TEAMMATE_AI_CONSTANTS.SHOOT_RANGE_Y &&
      Math.abs(carrier.x - PITCH.centerX) <= 15
    ) {
      kickPower = executeShotOnNorthGoal(carrier, ball);
      kicked = true;
      kickKind = 'shot';
      carrier = null;
    } else if (carrier.holdBallTimer >= TEAMMATE_AI_CONSTANTS.AUTO_PASS_HOLD_TIME) {
      // Prioridade 3: Passe automático natural para o usuário ou outro companheiro avançado
      const bestTarget = selectBestAutoPassTarget(carrier, homeActors, player);
      if (bestTarget) {
        kickPower = executePass(carrier, ball, bestTarget.pos, bestTarget.vel);
        kicked = true;
        kickKind = 'pass';
        passToUser = bestTarget.isUser;
        carrier = null;
      } else {
        // Sem opção melhor no momento — continua conduzindo mais um pouco
        carrier.holdBallTimer = 0.7;
      }
    }
  }

  return {
    activeActorIds,
    carrierId: carrier ? carrier.id : null,
    kicked,
    kickPower,
    kickKind,
    passToUser,
  };
}
