import { PITCH } from '@/engine/match/pitch';
import { type PlayerState } from '@/engine/match/player';
import { type MatchFieldActor } from '@/engine/ai/formations';
import {
  computeObstacleAvoidanceDribble,
  computeSmartShotDecision,
  evaluatePassLane,
  selectSmartPassTarget,
  type PassOptionCandidate,
} from '@/engine/ai/tactics';
import { kickBall, type BallState } from '@/engine/physics/ball';
import {
  applyActorFirstTouch,
  stepActorLocomotion,
  stepActorPhysicalDribble,
} from '@/engine/physics/locomotion';
import { distance, normalize, type Vec2 } from '@/engine/physics/vector2';
import { angleToDir8Hysteresis } from '@/engine/renderer/animator';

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
  AUTO_PASS_HOLD_TIME: 1.35,
  PRESSURED_PASS_DISTANCE: 3.8,
  SHOOT_RANGE_Y: 22.0,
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
  sprint: boolean,
  dt: number,
  speedMultiplier?: number,
): void {
  stepActorLocomotion(actor, target, dt, {
    sprint,
    speedMultiplier,
  });
}

function executePass(
  carrier: MatchFieldActor,
  ball: BallState,
  targetPos: Vec2,
  targetVel: Vec2,
  useLob = false,
): number {
  const dist = distance(carrier, targetPos);
  const speed = useLob
    ? Math.max(13.5, Math.min(23.5, 10.8 + dist * 0.34))
    : computePassSpeed(dist);
  const leadTarget = computeLeadPassTarget(carrier, targetPos, targetVel, speed);
  const dir = normalize({
    x: leadTarget.x - ball.x,
    y: leadTarget.y - ball.y,
  });

  // Lançamento alto (lob) supera bloqueio intermediário com backspin para frear na queda
  const loft = useLob
    ? Math.max(4.6, Math.min(6.4, 4.1 + dist * 0.065))
    : dist > 23
      ? Math.min(4.2, (dist - 20) * 0.22)
      : 0.25;
  const topspin = useLob ? -0.36 : 0.06;

  kickBall(ball, {
    direction: dir,
    speed,
    loft,
    spin: 0,
    topspin,
  });

  carrier.hasBall = false;
  carrier.holdBallTimer = 0;
  carrier.kickCooldown = 0.48;
  carrier.kickAnimTimer = 0.26;
  carrier.kickAnimKind = 'pass';
  carrier.facing = Math.atan2(dir.y, dir.x);
  carrier.facingDir8 = angleToDir8Hysteresis(carrier.facing, carrier.facingDir8);
  return Math.min(1, speed / 26);
}

function buildHomePassCandidates(
  carrier: MatchFieldActor,
  homeActors: MatchFieldActor[],
  player: PlayerState,
  aiOnly = false,
): PassOptionCandidate[] {
  const list: PassOptionCandidate[] = aiOnly
    ? []
    : [
        {
          id: 'user',
          pos: { x: player.x, y: player.y },
          vel: { x: player.vx, y: player.vy },
          isUser: true,
        },
      ];
  for (const ally of homeActors) {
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
 * Executa a IA 2.0 dos companheiros do time da casa com a bola (G3):
 * - Busca bolas livres respeitando prioridade do usuário
 * - Conduz desviando dinamicamente de marcadores adversários
 * - Responde ao pedido de passe do usuário analisando linha de passe (rasteiro ou lob)
 * - Seleciona passes com análise de corredor, lançamento alto (lob) ou desafogo sob pressão
 * - Finaliza lendo a posição do goleiro e bloqueios de zagueiros
 */
export function stepTeammateAi(
  actors: MatchFieldActor[],
  player: PlayerState,
  ball: BallState,
  passRequest: PassRequestState,
  dt: number,
  opponentHasBall = false,
  awayGoalkeeperPos: Vec2 | null = null,
  aiOnly = false,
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
  const awayActors = actors.filter((a) => a.team === 'away');

  // Se o usuário, um adversário está com a bola ou a bola entrou no gol, nenhum companheiro segura a bola
  if ((!aiOnly && player.hasBall) || opponentHasBall || ball.inGoal !== null) {
    for (const actor of homeActors) {
      actor.hasBall = false;
      actor.holdBallTimer = 0;
    }
    if (!aiOnly && player.hasBall) {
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
    const userDistToBall = aiOnly ? Infinity : distance(player, ball);
    const userIsRightOnBall = !aiOnly && userDistToBall <= TEAMMATE_AI_CONSTANTS.USER_PRIORITY_DISTANCE;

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
        steerActorToward(chaser, interceptTarget, true, dt);

        // Checa domínio com primeiro toque físico real
        const distAfter = distance(chaser, ball);
        if (
          distAfter <= TEAMMATE_AI_CONSTANTS.CONTROL_DISTANCE &&
          ball.z <= TEAMMATE_AI_CONSTANTS.MAX_CONTROL_HEIGHT
        ) {
          chaser.hasBall = true;
          chaser.holdBallTimer = 0;
          chaser.tackleImmunityTimer = 0.45;
          applyActorFirstTouch(chaser, ball);
          carrier = chaser;
        }
      }
    }
  }

  // 3. Condução evasiva e decisão inteligente de passe/chute do companheiro portador
  if (carrier) {
    activeActorIds.add(carrier.id);
    carrier.holdBallTimer += dt;

    // Pressão adversária próxima (avaliada antes para decidir sprint em campo aberto vs condução controlada)
    let nearestOppDist = 99;
    for (const opp of awayActors) {
      const d = distance(carrier, opp);
      if (d < nearestOppDist) nearestOppDist = d;
    }
    const underPressure = nearestOppDist <= TEAMMATE_AI_CONSTANTS.PRESSURED_PASS_DISTANCE;

    // Condução física real com desvio dinâmico de marcadores (fim da bola-ímã!)
    const dribbleTarget = computeObstacleAvoidanceDribble(carrier, awayActors);
    const hasOpenSpace = nearestOppDist > 6.5;
    steerActorToward(carrier, dribbleTarget, hasOpenSpace, dt, 0.92);
    stepActorPhysicalDribble(carrier, ball, dt);

    // Prioridade 1: Usuário pediu passe (Espaço ou Clique Esq. sem a bola)!
    const distToUser = aiOnly ? Infinity : distance(carrier, player);
    if (
      !aiOnly &&
      passRequest.activeTimer > 0 &&
      carrier.holdBallTimer >= TEAMMATE_AI_CONSTANTS.MIN_HOLD_BEFORE_USER_PASS &&
      distToUser >= 2.6 &&
      distToUser <= TEAMMATE_AI_CONSTANTS.MAX_PASS_DISTANCE
    ) {
      const userPos: Vec2 = { x: player.x, y: player.y };
      const userLane = evaluatePassLane(carrier, userPos, awayActors);
      kickPower = executePass(
        carrier,
        ball,
        userPos,
        { x: player.vx, y: player.vy },
        userLane.recommendLob,
      );
      kicked = true;
      kickKind = 'pass';
      passToUser = true;
      passRequest.activeTimer = 0;
      carrier = null;
    } else if (
      // Prioridade 2: Zona de finalização — analisa goleiro e bloqueios antes de chutar
      carrier.holdBallTimer >= 0.4 &&
      carrier.y <= TEAMMATE_AI_CONSTANTS.SHOOT_RANGE_Y &&
      Math.abs(carrier.x - PITCH.centerX) <= 16.5
    ) {
      const shotDecision = computeSmartShotDecision(
        carrier,
        ball,
        PITCH.topGoal,
        awayGoalkeeperPos,
        awayActors,
      );

      if (shotDecision.shouldShoot) {
        kickBall(ball, shotDecision.params);
        carrier.hasBall = false;
        carrier.holdBallTimer = 0;
        carrier.kickCooldown = 0.55;
        carrier.kickAnimTimer = 0.28;
        carrier.kickAnimKind = 'shot';
        carrier.facing = Math.atan2(
          shotDecision.params.direction.y,
          shotDecision.params.direction.x,
        );
        kickPower = shotDecision.power;
        kicked = true;
        kickKind = 'shot';
        carrier = null;
      } else {
        // Ângulo de chute totalmente bloqueado: tenta servir companheiro/usuário livre na área
        const candidates = buildHomePassCandidates(carrier, homeActors, player, aiOnly);
        const passChoice = selectSmartPassTarget(carrier, candidates, awayActors, true);
        if (passChoice) {
          kickPower = executePass(
            carrier,
            ball,
            passChoice.candidate.pos,
            passChoice.candidate.vel,
            passChoice.useLob,
          );
          kicked = true;
          kickKind = 'pass';
          passToUser = passChoice.candidate.isUser;
          carrier = null;
        }
      }
    } else if (
      (underPressure && carrier.holdBallTimer >= 0.42) ||
      carrier.holdBallTimer >= TEAMMATE_AI_CONSTANTS.AUTO_PASS_HOLD_TIME
    ) {
      // Prioridade 3: Passe automático inteligente (corredor limpo, lob ou desafogo sob pressão)
      const candidates = buildHomePassCandidates(carrier, homeActors, player, aiOnly);
      const passChoice = selectSmartPassTarget(
        carrier,
        candidates,
        awayActors,
        underPressure,
      );
      if (passChoice) {
        kickPower = executePass(
          carrier,
          ball,
          passChoice.candidate.pos,
          passChoice.candidate.vel,
          passChoice.useLob,
        );
        kicked = true;
        kickKind = 'pass';
        passToUser = passChoice.candidate.isUser;
        carrier = null;
      } else {
        carrier.holdBallTimer = 0.68;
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
