import { PITCH } from '@/engine/match/pitch';
import { type BallState } from '@/engine/physics/ball';
import { distance, type Vec2 } from '@/engine/physics/vector2';
import { angleToDir8Hysteresis, type Direction8 } from '@/engine/renderer/animator';

export type LocomotionGait = 'idle' | 'jog' | 'run' | 'sprint' | 'jockey' | 'slide';

export interface LocomotionActor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  facingDir8: Direction8;
  stridePhase: number;
  maxSpeed: number;
  sprintSpeed: number;
  stamina: number;
  gait: LocomotionGait;
  hasBall: boolean;
  dribbleTouchTimer: number;
  firstTouchTimer: number;
}

export interface ActorLocomotionOptions {
  /** Solicita corrida em velocidade máxima (consome stamina) */
  sprint?: boolean;
  /** Postura defensiva lateral/contenção (encara `lookAt` enquanto desloca) */
  jockey?: boolean;
  /** Ponto para o qual o corpo deve olhar quando parado ou em jockey */
  lookAt?: Vec2;
  /** Fator multiplicador opcional (ex.: 0.92 conduzindo) */
  speedMultiplier?: number;
}

export const LOCOMOTION_CONSTANTS = {
  ACCELERATION: 15.0,
  DECELERATION: 13.0,
  TURN_RATE_FREE: 13.8,
  TURN_RATE_DRIBBLE: 10.6,
  TURN_RATE_SPRINT: 8.6,
  TURN_RATE_JOCKEY: 15.5,
  AI_STAMINA_DRAIN: 14.5,
  AI_STAMINA_REGEN_JOG: 7.5,
  AI_STAMINA_REGEN_IDLE: 13.5,
  DRIBBLE_OFFSET: 0.68,
  DRIBBLE_SPRINT_OFFSET: 0.96,
  DRIBBLE_TOUCH_WALK: 0.17,
  DRIBBLE_TOUCH_SPRINT: 0.22,
  FIRST_TOUCH_SPEED_THRESHOLD: 6.8,
} as const;

/**
 * Gira suavemente um ângulo atual rumo ao ângulo alvo respeitando taxa angular máxima (rad/s).
 */
export function rotateAngleToward(
  current: number,
  target: number,
  maxDelta: number,
): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}

/**
 * Classifica a marcha atual do atleta a partir da velocidade e contexto (usada no game feel e M3).
 */
export function classifyGait(
  speed: number,
  maxBaseSpeed: number,
  isJockey: boolean,
  isSliding = false,
): LocomotionGait {
  if (isSliding) return 'slide';
  if (isJockey && speed > 0.3) return 'jockey';
  if (speed <= 0.4) return 'idle';
  if (speed < maxBaseSpeed * 0.68) return 'jog';
  if (speed <= maxBaseSpeed * 1.04) return 'run';
  return 'sprint';
}

/**
 * Locomoção atlética compartilhada para os atletas de linha da IA:
 * - Aceleração e desaceleração suaves com penalidade realista em cortes bruscos
 * - Inércia angular suave (zero giro instantâneo de 180°) + histerese em `facingDir8`
 * - Gestão real de stamina em sprints urgentes vs trote/zona
 * - Postura `jockey` mantendo o corpo voltado para o portador/bola
 */
export function stepActorLocomotion(
  actor: LocomotionActor,
  target: Vec2,
  dt: number,
  options: ActorLocomotionOptions = {},
): void {
  const dx = target.x - actor.x;
  const dy = target.y - actor.y;
  const dist = Math.hypot(dx, dy);

  const wantsSprint = Boolean(options.sprint) && !options.jockey && dist > 1.4;
  const canSprint = wantsSprint && actor.stamina > 8;

  // Fator leve de fadiga quando a stamina cai abaixo de 25%
  const fatigueFactor = actor.stamina < 25 ? 0.86 + (actor.stamina / 25) * 0.14 : 1.0;
  const rawCap = (canSprint ? actor.sprintSpeed : actor.maxSpeed) * fatigueFactor;
  const mult = options.speedMultiplier ?? (actor.hasBall ? 0.92 : 1.0);
  let topSpeed = rawCap * mult;

  let desiredVx = 0;
  let desiredVy = 0;
  let isMoving = false;

  if (dist > 0.16) {
    isMoving = true;
    const dirX = dx / dist;
    const dirY = dy / dist;

    // Desaceleração natural ao fazer cortes secos (> 70°) em velocidade
    const prevSpeed = Math.hypot(actor.vx, actor.vy);
    if (prevSpeed > 2.4) {
      const turnDot = (actor.vx / prevSpeed) * dirX + (actor.vy / prevSpeed) * dirY;
      if (turnDot < 0.35) {
        const turnPenalty = 0.78 + Math.max(-1, turnDot) * 0.14;
        topSpeed *= Math.max(0.66, Math.min(1, turnPenalty));
      }
    }

    const arriveGain = options.jockey ? 4.8 : canSprint ? 4.4 : 3.4;
    const desiredSpeed = Math.min(topSpeed, dist * arriveGain);
    desiredVx = dirX * desiredSpeed;
    desiredVy = dirY * desiredSpeed;
  }

  const accelRate = isMoving
    ? LOCOMOTION_CONSTANTS.ACCELERATION
    : LOCOMOTION_CONSTANTS.DECELERATION;
  const blend = Math.min(1, accelRate * dt);
  actor.vx += (desiredVx - actor.vx) * blend;
  actor.vy += (desiredVy - actor.vy) * blend;

  const speed = Math.hypot(actor.vx, actor.vy);
  if (speed < 0.08 && !isMoving) {
    actor.vx = 0;
    actor.vy = 0;
  }

  actor.x = Math.max(0.45, Math.min(PITCH.width - 0.45, actor.x + actor.vx * dt));
  actor.y = Math.max(0.45, Math.min(PITCH.height - 0.45, actor.y + actor.vy * dt));

  // Gestão de stamina da IA
  if (canSprint && speed > actor.maxSpeed * 0.95) {
    actor.stamina = Math.max(0, actor.stamina - LOCOMOTION_CONSTANTS.AI_STAMINA_DRAIN * dt);
  } else {
    const regen =
      speed > 0.5
        ? LOCOMOTION_CONSTANTS.AI_STAMINA_REGEN_JOG
        : LOCOMOTION_CONSTANTS.AI_STAMINA_REGEN_IDLE;
    actor.stamina = Math.min(100, actor.stamina + regen * dt);
  }

  if (speed > 0.42) {
    actor.stridePhase += speed * dt * 2.1;
  }

  // Orientação suave com inércia angular
  let targetFacing = actor.facing;
  let turnRate: number = LOCOMOTION_CONSTANTS.TURN_RATE_FREE;

  if (options.jockey && options.lookAt) {
    targetFacing = Math.atan2(options.lookAt.y - actor.y, options.lookAt.x - actor.x);
    turnRate = LOCOMOTION_CONSTANTS.TURN_RATE_JOCKEY;
  } else if (speed > 0.45) {
    targetFacing = Math.atan2(actor.vy, actor.vx);
    turnRate = actor.hasBall
      ? canSprint
        ? LOCOMOTION_CONSTANTS.TURN_RATE_SPRINT
        : LOCOMOTION_CONSTANTS.TURN_RATE_DRIBBLE
      : LOCOMOTION_CONSTANTS.TURN_RATE_FREE;
  } else if (options.lookAt) {
    targetFacing = Math.atan2(options.lookAt.y - actor.y, options.lookAt.x - actor.x);
    turnRate = LOCOMOTION_CONSTANTS.TURN_RATE_DRIBBLE;
  }

  actor.facing = rotateAngleToward(actor.facing, targetFacing, turnRate * dt);
  actor.facingDir8 = angleToDir8Hysteresis(actor.facing, actor.facingDir8);
  actor.gait = classifyGait(speed, actor.maxSpeed, Boolean(options.jockey));
}

/**
 * Aplica amortecimento físico de primeiro toque quando um atleta IA domina uma bola rápida/alta.
 */
export function applyActorFirstTouch(
  actor: LocomotionActor,
  ball: BallState,
): boolean {
  const relSpeed = Math.hypot(ball.vx - actor.vx, ball.vy - actor.vy);
  const isHard = relSpeed >= LOCOMOTION_CONSTANTS.FIRST_TOUCH_SPEED_THRESHOLD || ball.z > 0.42;

  if (!isHard) {
    actor.firstTouchTimer = 0;
    actor.dribbleTouchTimer = 0.08;
    return false;
  }

  const speed = Math.hypot(actor.vx, actor.vy);
  const dirX = speed > 0.6 ? actor.vx / speed : Math.cos(actor.facing);
  const dirY = speed > 0.6 ? actor.vy / speed : Math.sin(actor.facing);

  const cushionPush = Math.min(7.8, speed * 0.85 + relSpeed * 0.16);
  ball.vx = dirX * cushionPush;
  ball.vy = dirY * cushionPush;
  ball.vz = ball.z > 0.35 ? Math.min(1.6, Math.abs(ball.vz) * 0.25) : 0;
  ball.spin *= 0.35;
  ball.topspin *= 0.35;

  actor.firstTouchTimer = 0.15;
  actor.dribbleTouchTimer = 0.16;
  return true;
}

/**
 * Condução física por toques para atletas da IA (fim da bola-ímã colada nos pés!):
 * a bola rola livre na grama entre toques rítmicos sincronizados com a passada.
 */
export function stepActorPhysicalDribble(
  actor: LocomotionActor,
  ball: BallState,
  dt: number,
): void {
  if (actor.dribbleTouchTimer > 0) {
    actor.dribbleTouchTimer = Math.max(0, actor.dribbleTouchTimer - dt);
  }
  if (actor.firstTouchTimer > 0) {
    actor.firstTouchTimer = Math.max(0, actor.firstTouchTimer - dt);
  }

  const currentSpeed = Math.hypot(actor.vx, actor.vy);
  const isSprinting = actor.gait === 'sprint' || currentSpeed > actor.maxSpeed * 1.02;
  const faceX = Math.cos(actor.facing);
  const faceY = Math.sin(actor.facing);
  const dribbleDist = isSprinting
    ? LOCOMOTION_CONSTANTS.DRIBBLE_SPRINT_OFFSET
    : LOCOMOTION_CONSTANTS.DRIBBLE_OFFSET + (currentSpeed > 1.2 ? 0.1 : 0);

  const targetBallX = actor.x + faceX * dribbleDist;
  const targetBallY = actor.y + faceY * dribbleDist;

  if (actor.firstTouchTimer > 0) {
    const drag = Math.exp(-3.4 * dt);
    ball.vx *= drag;
    ball.vy *= drag;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    const gentlePull = Math.min(1, 6.4 * dt);
    ball.x += (targetBallX - ball.x) * gentlePull;
    ball.y += (targetBallY - ball.y) * gentlePull;

    if (ball.z > 0 || ball.vz > 0) {
      ball.vz -= 14.5 * dt;
      ball.z += ball.vz * dt;
      if (ball.z <= 0) {
        ball.z = 0;
        ball.vz = Math.abs(ball.vz) > 1.4 ? -ball.vz * 0.35 : 0;
      }
    }
    ball.rotation += Math.hypot(ball.vx, ball.vy) * 0.55 * dt;
  } else if (currentSpeed < 0.45) {
    const pull = Math.min(1, 13 * dt);
    const prevX = ball.x;
    const prevY = ball.y;
    ball.x += (targetBallX - ball.x) * pull;
    ball.y += (targetBallY - ball.y) * pull;
    ball.vx = (ball.x - prevX) / Math.max(0.001, dt);
    ball.vy = (ball.y - prevY) / Math.max(0.001, dt);
    ball.z = Math.max(0, ball.z - 9 * dt);
    ball.vz = 0;
    ball.spin *= 0.72;
    ball.topspin *= 0.72;
    ball.rotation += Math.hypot(ball.vx, ball.vy) * 0.45 * dt;
  } else {
    const errX = targetBallX - ball.x;
    const errY = targetBallY - ball.y;
    const errDist = Math.hypot(errX, errY);

    if (actor.dribbleTouchTimer <= 0 || errDist > 0.54) {
      const leadBoost = isSprinting ? 1.13 : 1.07;
      const desiredBallVx = actor.vx * leadBoost + errX * (isSprinting ? 5.2 : 6.4);
      const desiredBallVy = actor.vy * leadBoost + errY * (isSprinting ? 5.2 : 6.4);
      const touchBlend = isSprinting ? 0.62 : 0.72;
      ball.vx += (desiredBallVx - ball.vx) * touchBlend;
      ball.vy += (desiredBallVy - ball.vy) * touchBlend;
      actor.dribbleTouchTimer = isSprinting
        ? LOCOMOTION_CONSTANTS.DRIBBLE_TOUCH_SPRINT
        : LOCOMOTION_CONSTANTS.DRIBBLE_TOUCH_WALK;
    } else {
      const grassDrag = Math.exp(-1.75 * dt);
      ball.vx *= grassDrag;
      ball.vy *= grassDrag;
      const guide = Math.min(1, (isSprinting ? 4.4 : 5.8) * dt);
      ball.vx += (actor.vx + errX * 3.8 - ball.vx) * guide;
      ball.vy += (actor.vy + errY * 3.8 - ball.vy) * guide;
    }

    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    const postDist = distance(actor, ball);
    const maxTether = isSprinting ? 1.32 : 1.06;
    if (postDist > maxTether && postDist > 0.001) {
      const pullBack = Math.min(1, 14 * dt);
      ball.x += (targetBallX - ball.x) * pullBack;
      ball.y += (targetBallY - ball.y) * pullBack;
    }

    ball.z = Math.max(0, ball.z - 9 * dt);
    ball.vz = 0;
    ball.spin *= 0.78;
    ball.topspin *= 0.78;
    ball.rotation += Math.hypot(ball.vx, ball.vy) * 0.58 * dt;
  }

  ball.x = Math.max(-PITCH.margin + 3.2, Math.min(PITCH.width + PITCH.margin - 3.2, ball.x));
  ball.y = Math.max(-PITCH.margin + 3.8, Math.min(PITCH.height + PITCH.margin - 3.8, ball.y));
}
