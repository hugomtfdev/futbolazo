import { PITCH } from '@/engine/match/pitch';
import { type BallState, kickBall, type KickParams } from '@/engine/physics/ball';
import { distance, normalize, type Vec2 } from '@/engine/physics/vector2';

export interface PlayerInput {
  moveX: number; // -1..1
  moveY: number; // -1..1
  sprint: boolean;
  aimWorld: Vec2;
  chargingShot: boolean;
  releaseShot: boolean;
  quickPass: boolean;
  curveSetting: number; // -1..1
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number; // radianos
  radius: number;
  stamina: number; // 0..100
  hasBall: boolean;
  kickCooldown: number;
  kickAnimTimer: number;
  chargeTime: number; // segundos segurando o chute (0..MAX_CHARGE_TIME)
  isCharging: boolean;
  stridePhase: number;
  jerseyNumber: number;
}

export const PLAYER_CONSTANTS = {
  RADIUS: 0.48,
  BASE_SPEED: 6.4, // m/s (trote/corrida normal)
  SPRINT_SPEED: 9.2, // m/s (arrancada)
  DRIBBLE_SPEED_FACTOR: 0.91,
  ACCELERATION: 26,
  DECELERATION: 20,
  STAMINA_DRAIN_PER_SEC: 24,
  STAMINA_REGEN_PER_SEC: 14,
  CONTROL_DISTANCE: 1.05,
  MAX_CONTROL_HEIGHT: 1.25,
  DRIBBLE_OFFSET: 0.68,
  MAX_CHARGE_TIME: 0.95, // tempo para 100% da força
  MIN_SHOT_SPEED: 13,
  MAX_SHOT_SPEED: 34,
  PASS_SPEED: 18.5,
};

export function createPlayer(x = PITCH.centerX, y = PITCH.centerY): PlayerState {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    facing: -Math.PI / 2,
    radius: PLAYER_CONSTANTS.RADIUS,
    stamina: 100,
    hasBall: false,
    kickCooldown: 0,
    kickAnimTimer: 0,
    chargeTime: 0,
    isCharging: false,
    stridePhase: 0,
    jerseyNumber: 10,
  };
}

export function buildShotParams(
  player: PlayerState,
  aimWorld: Vec2,
  chargeRatio: number,
  curveSetting: number,
): KickParams {
  const clampedCharge = Math.max(0.08, Math.min(1, chargeRatio));
  const dir = normalize({
    x: aimWorld.x - player.x,
    y: aimWorld.y - player.y,
  });

  const safeDir =
    dir.x === 0 && dir.y === 0
      ? { x: Math.cos(player.facing), y: Math.sin(player.facing) }
      : dir;

  const speed =
    PLAYER_CONSTANTS.MIN_SHOT_SPEED +
    (PLAYER_CONSTANTS.MAX_SHOT_SPEED - PLAYER_CONSTANTS.MIN_SHOT_SPEED) * clampedCharge;

  // Altura cresce de forma progressiva: chutes fracos vão rasteiros, chutes fortes sobem
  const loft = clampedCharge < 0.25 ? 0.5 : 1.4 + Math.pow(clampedCharge, 1.55) * 7.8;

  // Curva mais efetiva em chutes colocados/médios-fortes
  const spin = curveSetting * (0.65 + clampedCharge * 0.5);

  return {
    direction: safeDir,
    speed,
    loft,
    spin,
  };
}

export function buildPassParams(
  player: PlayerState,
  aimWorld: Vec2,
  curveSetting: number,
): KickParams {
  const dir = normalize({
    x: aimWorld.x - player.x,
    y: aimWorld.y - player.y,
  });

  const safeDir =
    dir.x === 0 && dir.y === 0
      ? { x: Math.cos(player.facing), y: Math.sin(player.facing) }
      : dir;

  return {
    direction: safeDir,
    speed: PLAYER_CONSTANTS.PASS_SPEED,
    loft: 0.2,
    spin: curveSetting * 0.35,
  };
}

export interface PlayerStepResult {
  kicked: boolean;
  kickKind: 'shot' | 'pass' | null;
  kickPower: number; // 0..1
}

export function stepPlayer(
  player: PlayerState,
  ball: BallState,
  input: PlayerInput,
  dt: number,
  blockBallControl = false,
): PlayerStepResult {
  let kicked = false;
  let kickKind: 'shot' | 'pass' | null = null;
  let kickPower = 0;

  if (player.kickCooldown > 0) {
    player.kickCooldown = Math.max(0, player.kickCooldown - dt);
  }
  if (player.kickAnimTimer > 0) {
    player.kickAnimTimer = Math.max(0, player.kickAnimTimer - dt);
  }

  // 1. Movimentação suave + Sprint / Stamina
  const moveDir = normalize({ x: input.moveX, y: input.moveY });
  const isMoving = moveDir.x !== 0 || moveDir.y !== 0;
  const canSprint = input.sprint && isMoving && player.stamina > 2;

  if (canSprint) {
    player.stamina = Math.max(0, player.stamina - PLAYER_CONSTANTS.STAMINA_DRAIN_PER_SEC * dt);
  } else {
    const regenRate = isMoving
      ? PLAYER_CONSTANTS.STAMINA_REGEN_PER_SEC * 0.55
      : PLAYER_CONSTANTS.STAMINA_REGEN_PER_SEC;
    player.stamina = Math.min(100, player.stamina + regenRate * dt);
  }

  const baseMax = canSprint ? PLAYER_CONSTANTS.SPRINT_SPEED : PLAYER_CONSTANTS.BASE_SPEED;
  const maxSpeed = player.hasBall
    ? baseMax * PLAYER_CONSTANTS.DRIBBLE_SPEED_FACTOR
    : baseMax;

  const targetVx = moveDir.x * maxSpeed;
  const targetVy = moveDir.y * maxSpeed;

  const accel = isMoving ? PLAYER_CONSTANTS.ACCELERATION : PLAYER_CONSTANTS.DECELERATION;
  const lerpAlpha = Math.min(1, accel * dt);
  player.vx += (targetVx - player.vx) * lerpAlpha;
  player.vy += (targetVy - player.vy) * lerpAlpha;

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  // Limites da arena de treino
  const minX = -PITCH.margin + 1.4;
  const maxX = PITCH.width + PITCH.margin - 1.4;
  const minY = -PITCH.margin + 1.4;
  const maxY = PITCH.height + PITCH.margin - 1.4;
  player.x = Math.max(minX, Math.min(maxX, player.x));
  player.y = Math.max(minY, Math.min(maxY, player.y));

  // Animação de passada
  const currentSpeed = Math.hypot(player.vx, player.vy);
  if (currentSpeed > 0.3) {
    player.stridePhase += currentSpeed * dt * 2.1;
  }

  // Orientação (olha para a mira quando está carregando chute ou com bola parado)
  if (input.chargingShot || player.hasBall) {
    const aimDx = input.aimWorld.x - player.x;
    const aimDy = input.aimWorld.y - player.y;
    if (isMoving && !input.chargingShot) {
      player.facing = Math.atan2(player.vy, player.vx);
    } else if (Math.hypot(aimDx, aimDy) > 0.2) {
      player.facing = Math.atan2(aimDy, aimDx);
    }
  } else if (currentSpeed > 0.4) {
    player.facing = Math.atan2(player.vy, player.vx);
  }

  // 2. Domínio e condução da bola
  const distToBall = distance(player, ball);
  if (blockBallControl) {
    player.hasBall = false;
  } else if (
    player.kickCooldown <= 0 &&
    ball.inGoal === null &&
    ball.z <= PLAYER_CONSTANTS.MAX_CONTROL_HEIGHT &&
    distToBall <= PLAYER_CONSTANTS.CONTROL_DISTANCE
  ) {
    player.hasBall = true;
  } else if (distToBall > PLAYER_CONSTANTS.CONTROL_DISTANCE * 1.65) {
    player.hasBall = false;
  }

  if (player.hasBall) {
    // Bola acompanha à frente dos pés do jogador com leve avanço no sprint
    const dribbleDist =
      PLAYER_CONSTANTS.DRIBBLE_OFFSET + (canSprint ? 0.28 : 0.05);
    const targetBallX = player.x + Math.cos(player.facing) * dribbleDist;
    const targetBallY = player.y + Math.sin(player.facing) * dribbleDist;

    const pull = Math.min(1, 18 * dt);
    ball.x += (targetBallX - ball.x) * pull;
    ball.y += (targetBallY - ball.y) * pull;
    ball.vx = player.vx;
    ball.vy = player.vy;
    ball.z = Math.max(0, ball.z - 8 * dt);
    ball.vz = 0;
    ball.spin *= 0.7;
  }

  // 3. Carregamento e disparo de chute / passe
  const canKickNow =
    !blockBallControl &&
    player.kickCooldown <= 0 &&
    (player.hasBall || (distToBall <= 1.55 && ball.z <= 1.45));

  if (input.chargingShot && canKickNow) {
    player.isCharging = true;
    player.chargeTime = Math.min(
      PLAYER_CONSTANTS.MAX_CHARGE_TIME,
      player.chargeTime + dt,
    );
  }

  if (input.releaseShot && player.isCharging) {
    if (canKickNow) {
      const chargeRatio = player.chargeTime / PLAYER_CONSTANTS.MAX_CHARGE_TIME;
      const params = buildShotParams(
        player,
        input.aimWorld,
        chargeRatio,
        input.curveSetting,
      );
      kickBall(ball, params);
      player.hasBall = false;
      player.kickCooldown = 0.24;
      player.kickAnimTimer = 0.28;
      kicked = true;
      kickKind = 'shot';
      kickPower = Math.max(0.15, chargeRatio);
    }
    player.isCharging = false;
    player.chargeTime = 0;
  } else if (!input.chargingShot && player.isCharging) {
    player.isCharging = false;
    player.chargeTime = 0;
  }

  if (input.quickPass && canKickNow && !kicked) {
    const params = buildPassParams(player, input.aimWorld, input.curveSetting);
    kickBall(ball, params);
    player.hasBall = false;
    player.kickCooldown = 0.22;
    player.kickAnimTimer = 0.22;
    player.isCharging = false;
    player.chargeTime = 0;
    kicked = true;
    kickKind = 'pass';
    kickPower = 0.42;
  }

  return { kicked, kickKind, kickPower };
}
