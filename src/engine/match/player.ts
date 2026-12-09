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
  /** Temporizador entre toques naturais de condução (dribble rhythm) */
  dribbleTouchTimer: number;
  /** Janela de amortecimento do primeiro toque ao dominar bola rápida/alta */
  firstTouchTimer: number;
}

export const PLAYER_CONSTANTS = {
  RADIUS: 0.48,
  BASE_SPEED: 6.4, // m/s (trote/corrida normal)
  SPRINT_SPEED: 9.2, // m/s (arrancada)
  DRIBBLE_SPEED_FACTOR: 0.91,
  ACCELERATION: 26,
  DECELERATION: 20,
  TURN_RATE_FREE: 18.0, // rad/s sem bola
  TURN_RATE_DRIBBLE: 12.5, // rad/s conduzindo
  TURN_RATE_SPRINT_DRIBBLE: 9.2, // rad/s conduzindo em sprint
  TURN_RATE_AIM: 16.5, // rad/s virando para a mira
  STAMINA_DRAIN_PER_SEC: 24,
  STAMINA_REGEN_PER_SEC: 14,
  CONTROL_DISTANCE: 1.05,
  MAX_CONTROL_HEIGHT: 1.25,
  DRIBBLE_OFFSET: 0.66,
  DRIBBLE_SPRINT_OFFSET: 1.04,
  DRIBBLE_TOUCH_INTERVAL_WALK: 0.17,
  DRIBBLE_TOUCH_INTERVAL_SPRINT: 0.22,
  FIRST_TOUCH_SPEED_THRESHOLD: 6.5,
  HARD_FIRST_TOUCH_REBOUND_SPEED: 22.0,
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
    dribbleTouchTimer: 0,
    firstTouchTimer: 0,
  };
}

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
  /** True quando o jogador acabou de amortecer uma bola rápida/alta no primeiro toque */
  firstTouch: boolean;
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
  let firstTouch = false;

  if (player.kickCooldown > 0) {
    player.kickCooldown = Math.max(0, player.kickCooldown - dt);
  }
  if (player.kickAnimTimer > 0) {
    player.kickAnimTimer = Math.max(0, player.kickAnimTimer - dt);
  }
  if (player.dribbleTouchTimer > 0) {
    player.dribbleTouchTimer = Math.max(0, player.dribbleTouchTimer - dt);
  }
  if (player.firstTouchTimer > 0) {
    player.firstTouchTimer = Math.max(0, player.firstTouchTimer - dt);
  }

  // 1. Movimentação suave + Sprint / Stamina + Frenagem natural em cortes secos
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
  let maxSpeed = player.hasBall
    ? baseMax * PLAYER_CONSTANTS.DRIBBLE_SPEED_FACTOR
    : baseMax;

  // Leve desaceleração natural ao cortar bruscamente de direção enquanto corre
  const prevSpeed = Math.hypot(player.vx, player.vy);
  if (isMoving && prevSpeed > 2.2) {
    const curDirX = player.vx / prevSpeed;
    const curDirY = player.vy / prevSpeed;
    const turnDot = curDirX * moveDir.x + curDirY * moveDir.y;
    if (turnDot < 0.35) {
      const turnPenalty = 0.78 + Math.max(-1, turnDot) * 0.14;
      maxSpeed *= Math.max(0.68, Math.min(1, turnPenalty));
    }
  }

  const targetVx = moveDir.x * maxSpeed;
  const targetVy = moveDir.y * maxSpeed;

  const accel = isMoving ? PLAYER_CONSTANTS.ACCELERATION : PLAYER_CONSTANTS.DECELERATION;
  const lerpAlpha = Math.min(1, accel * dt);
  player.vx += (targetVx - player.vx) * lerpAlpha;
  player.vy += (targetVy - player.vy) * lerpAlpha;

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  // Limites da arena/estádio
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

  // Orientação com inércia angular realista (sem teleporte instantâneo de 180°)
  let targetFacing = player.facing;
  let turnRate = PLAYER_CONSTANTS.TURN_RATE_FREE;
  if (input.chargingShot) {
    const aimDx = input.aimWorld.x - player.x;
    const aimDy = input.aimWorld.y - player.y;
    if (Math.hypot(aimDx, aimDy) > 0.2) {
      targetFacing = Math.atan2(aimDy, aimDx);
      turnRate = PLAYER_CONSTANTS.TURN_RATE_AIM;
    }
  } else if (player.hasBall) {
    if (isMoving) {
      targetFacing = Math.atan2(moveDir.y, moveDir.x);
      turnRate = canSprint
        ? PLAYER_CONSTANTS.TURN_RATE_SPRINT_DRIBBLE
        : PLAYER_CONSTANTS.TURN_RATE_DRIBBLE;
    } else {
      const aimDx = input.aimWorld.x - player.x;
      const aimDy = input.aimWorld.y - player.y;
      if (Math.hypot(aimDx, aimDy) > 0.2) {
        targetFacing = Math.atan2(aimDy, aimDx);
        turnRate = PLAYER_CONSTANTS.TURN_RATE_DRIBBLE;
      }
    }
  } else if (currentSpeed > 0.4) {
    targetFacing = Math.atan2(player.vy, player.vx);
    turnRate = PLAYER_CONSTANTS.TURN_RATE_FREE;
  }

  player.facing = rotateAngleToward(player.facing, targetFacing, turnRate * dt);

  // 2. Domínio, Primeiro Toque Real (First Touch) e Condução Dinâmica
  const wasHavingBall = player.hasBall;
  const distToBall = distance(player, ball);
  if (blockBallControl) {
    player.hasBall = false;
    player.firstTouchTimer = 0;
  } else if (
    player.kickCooldown <= 0 &&
    ball.inGoal === null &&
    ball.z <= PLAYER_CONSTANTS.MAX_CONTROL_HEIGHT &&
    distToBall <= PLAYER_CONSTANTS.CONTROL_DISTANCE
  ) {
    if (!wasHavingBall) {
      // Calcula impacto de chegada da bola para aplicar primeiro toque realista
      const relSpeed = Math.hypot(ball.vx - player.vx, ball.vy - player.vy);
      const isHardBall =
        relSpeed >= PLAYER_CONSTANTS.FIRST_TOUCH_SPEED_THRESHOLD || ball.z > 0.42;

      if (isHardBall) {
        firstTouch = true;
        // Direção escolhida para o primeiro toque: direção de WASD ou frente do atleta
        const touchDirX = isMoving ? moveDir.x : Math.cos(player.facing);
        const touchDirY = isMoving ? moveDir.y : Math.sin(player.facing);

        // Bola extremamente rápida chegando enquanto está em sprint -> primeiro toque mais longo (rebote controlado)
        if (
          relSpeed >= PLAYER_CONSTANTS.HARD_FIRST_TOUCH_REBOUND_SPEED &&
          canSprint
        ) {
          const pushSpeed = Math.min(11.5, currentSpeed * 0.72 + relSpeed * 0.24);
          ball.vx = touchDirX * pushSpeed;
          ball.vy = touchDirY * pushSpeed;
          ball.vz = Math.min(2.4, ball.z * 0.9 + 0.6);
          ball.spin *= 0.25;
          ball.topspin *= 0.25;
          player.hasBall = false;
          player.kickCooldown = 0.14;
        } else {
          // Amortecimento direcional: bola mantém leve inércia na direção do controle
          const cushionPush = Math.min(
            canSprint ? 9.8 : 7.4,
            currentSpeed * 0.85 + relSpeed * (canSprint ? 0.22 : 0.14),
          );
          ball.vx = touchDirX * cushionPush;
          ball.vy = touchDirY * cushionPush;
          ball.vz = ball.z > 0.35 ? Math.min(1.8, Math.abs(ball.vz) * 0.28) : 0;
          ball.spin *= 0.35;
          ball.topspin *= 0.35;
          player.hasBall = true;
          player.firstTouchTimer = canSprint ? 0.19 : 0.14;
          player.dribbleTouchTimer = 0.16;
        }
      } else {
        player.hasBall = true;
        player.firstTouchTimer = 0;
        player.dribbleTouchTimer = 0.08;
      }
    }
  } else if (distToBall > PLAYER_CONSTANTS.CONTROL_DISTANCE * 1.75) {
    player.hasBall = false;
    player.firstTouchTimer = 0;
  }

  if (player.hasBall) {
    const faceX = Math.cos(player.facing);
    const faceY = Math.sin(player.facing);
    const dribbleDist = canSprint
      ? PLAYER_CONSTANTS.DRIBBLE_SPRINT_OFFSET
      : PLAYER_CONSTANTS.DRIBBLE_OFFSET + (currentSpeed > 1.2 ? 0.12 : 0);
    const targetBallX = player.x + faceX * dribbleDist;
    const targetBallY = player.y + faceY * dribbleDist;

    if (player.firstTouchTimer > 0) {
      // Durante o amortecimento do primeiro toque, a bola rola e quica naturalmente até se acomodar
      const drag = Math.exp(-3.4 * dt);
      ball.vx *= drag;
      ball.vy *= drag;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      const gentlePull = Math.min(1, 6.2 * dt);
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
    } else if (currentSpeed < 0.45 || player.isCharging) {
      // Parado ou preparando chute/falta/pênalti: controle próximo, firme e preciso
      const pull = Math.min(1, 14 * dt);
      const prevBx = ball.x;
      const prevBy = ball.y;
      ball.x += (targetBallX - ball.x) * pull;
      ball.y += (targetBallY - ball.y) * pull;
      ball.vx = (ball.x - prevBx) / Math.max(0.001, dt);
      ball.vy = (ball.y - prevBy) / Math.max(0.001, dt);
      ball.z = Math.max(0, ball.z - 9 * dt);
      ball.vz = 0;
      ball.spin *= 0.72;
      ball.topspin *= 0.72;
      ball.rotation += Math.hypot(ball.vx, ball.vy) * 0.45 * dt;
    } else {
      // Condução dinâmica por toques: a bola rola livre na grama entre os toques da passada
      const errX = targetBallX - ball.x;
      const errY = targetBallY - ball.y;
      const errDist = Math.hypot(errX, errY);

      if (player.dribbleTouchTimer <= 0 || errDist > 0.52) {
        // Toque rítmico de condução projetando a bola suavemente à frente na direção da corrida
        const leadSpeedBoost = canSprint ? 1.14 : 1.07;
        const desiredBallVx = player.vx * leadSpeedBoost + errX * (canSprint ? 5.2 : 6.4);
        const desiredBallVy = player.vy * leadSpeedBoost + errY * (canSprint ? 5.2 : 6.4);
        const touchBlend = canSprint ? 0.62 : 0.72;
        ball.vx += (desiredBallVx - ball.vx) * touchBlend;
        ball.vy += (desiredBallVy - ball.vy) * touchBlend;
        player.dribbleTouchTimer = canSprint
          ? PLAYER_CONSTANTS.DRIBBLE_TOUCH_INTERVAL_SPRINT
          : PLAYER_CONSTANTS.DRIBBLE_TOUCH_INTERVAL_WALK;
      } else {
        // Entre um toque e outro: atrito real da grama + correção lateral suave para acompanhar curvas
        const grassDrag = Math.exp(-1.75 * dt);
        ball.vx *= grassDrag;
        ball.vy *= grassDrag;
        const guide = Math.min(1, (canSprint ? 4.2 : 5.8) * dt);
        ball.vx += (player.vx + errX * 3.8 - ball.vx) * guide;
        ball.vy += (player.vy + errY * 3.8 - ball.vy) * guide;
      }

      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      // Impede que a bola fique presa atrás das costas ou muito longe em giros bruscos
      const postDist = distance(player, ball);
      const maxTether = canSprint ? 1.38 : 1.08;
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

    // Garante que a bola conduzida respeite as placas externas
    const ballMinX = -PITCH.margin + 3.2;
    const ballMaxX = PITCH.width + PITCH.margin - 3.2;
    const ballMinY = -PITCH.margin + 3.8;
    const ballMaxY = PITCH.height + PITCH.margin - 3.8;
    ball.x = Math.max(ballMinX, Math.min(ballMaxX, ball.x));
    ball.y = Math.max(ballMinY, Math.min(ballMaxY, ball.y));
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
      player.firstTouchTimer = 0;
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
    player.firstTouchTimer = 0;
    player.kickCooldown = 0.22;
    player.kickAnimTimer = 0.22;
    player.isCharging = false;
    player.chargeTime = 0;
    kicked = true;
    kickKind = 'pass';
    kickPower = 0.42;
  }

  return { kicked, kickKind, kickPower, firstTouch };
}
