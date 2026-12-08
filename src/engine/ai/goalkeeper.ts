import { PITCH } from '@/engine/match/pitch';
import { type BallState } from '@/engine/physics/ball';
import { distance } from '@/engine/physics/vector2';

export type GoalkeeperAnimAction =
  | 'idle'
  | 'sidestep_right'
  | 'sidestep_left'
  | 'dive_right'
  | 'dive_left';

export interface GoalkeeperState {
  side: 'top' | 'bottom';
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  radius: number;
  reach: number;
  diving: boolean;
  diveTimer: number;
  diveDuration: number;
  diveDirX: number; // -1 esquerda, +1 direita
  saveCooldown: number;
  /** Estado de locomoção com histerese para evitar tremulação/fantasma */
  moveAnimState: 'idle' | 'sidestep_right' | 'sidestep_left';
  animPhase: number;
}

export interface WallDummy {
  x: number;
  y: number;
  radius: number;
  height: number;
  jumpOffset: number;
}

export const GK_CONSTANTS = {
  RADIUS: 0.5,
  BASE_Y: 1.9,
  MIN_Y: 1.1,
  MAX_Y: 5.2,
  MOVE_SPEED: 7.4,
  DIVE_SPEED: 9.6,
  DIVE_DURATION: 0.58,
  BASE_REACH: 0.85,
  DIVE_REACH: 1.38,
  MAX_SAVE_HEIGHT: 2.35,
};

export function createGoalkeeper(side: 'top' | 'bottom' = 'top'): GoalkeeperState {
  const isTop = side === 'top';
  return {
    side,
    x: PITCH.centerX,
    y: isTop ? GK_CONSTANTS.BASE_Y : PITCH.height - GK_CONSTANTS.BASE_Y,
    vx: 0,
    vy: 0,
    facing: isTop ? Math.PI / 2 : -Math.PI / 2,
    radius: GK_CONSTANTS.RADIUS,
    reach: GK_CONSTANTS.BASE_REACH,
    diving: false,
    diveTimer: 0,
    diveDuration: GK_CONSTANTS.DIVE_DURATION,
    diveDirX: 0,
    saveCooldown: 0,
    moveAnimState: 'idle',
    animPhase: 0,
  };
}

/**
 * Resolve ação e frame atual do goleiro (5 frames de mergulho, 6 de sidestep, 4 de idle).
 */
export function resolveGoalkeeperAnim(gk: GoalkeeperState): {
  action: GoalkeeperAnimAction;
  frame: number;
} {
  if (gk.diving) {
    const duration = Math.max(0.01, gk.diveDuration);
    const progress = 1 - Math.max(0, Math.min(1, gk.diveTimer / duration));
    const frame = Math.min(4, Math.floor(progress * 5));
    return {
      action: gk.diveDirX >= 0 ? 'dive_right' : 'dive_left',
      frame,
    };
  }

  if (gk.moveAnimState !== 'idle') {
    return {
      action: gk.moveAnimState,
      frame: Math.floor(gk.animPhase) % 6,
    };
  }

  return {
    action: 'idle',
    frame: Math.floor(gk.animPhase) % 4,
  };
}

export interface GoalkeeperStepResult {
  saved: boolean;
  saveIntensity: number;
}

/**
 * IA do goleiro protegendo o gol SUPERIOR (y = 0) ou INFERIOR (y = 105) no campo vertical:
 * desloca-se lateralmente no eixo X fechando o ângulo e mergulha em chutes perigosos.
 */
export function stepGoalkeeper(
  gk: GoalkeeperState,
  ball: BallState,
  dt: number,
): GoalkeeperStepResult {
  let saved = false;
  let saveIntensity = 0;

  if (gk.saveCooldown > 0) {
    gk.saveCooldown = Math.max(0, gk.saveCooldown - dt);
  }

  const isTop = gk.side === 'top';
  const goal = isTop ? PITCH.topGoal : PITCH.bottomGoal;
  const ballHeadingToGoal = isTop
    ? ball.vy < -5.5 && ball.y < PITCH.centerY + 8 && ball.inGoal === null
    : ball.vy > 5.5 && ball.y > PITCH.centerY - 8 && ball.inGoal === null;

  let predictedX = PITCH.centerX;
  let timeToLine = 99;

  if (ballHeadingToGoal) {
    timeToLine = (goal.lineY - ball.y) / ball.vy;
    if (timeToLine > 0 && timeToLine < 1.35) {
      predictedX = ball.x + ball.vx * timeToLine;
      // Leve leitura parcial do efeito — mas curvas fortes enganam o goleiro!
      predictedX += (isTop ? 1 : -1) * ball.spin * 1.4 * timeToLine;
    }
  }

  const threatOnTarget =
    ballHeadingToGoal &&
    timeToLine > 0.04 &&
    timeToLine < 0.85 &&
    predictedX >= goal.leftX - 0.8 &&
    predictedX <= goal.rightX + 0.8;

  if (gk.diving) {
    gk.diveTimer -= dt;
    // Curva de velocidade do mergulho: explosivo na decolagem, desacelera suavemente na aterrissagem
    const progress = 1 - Math.max(0, Math.min(1, gk.diveTimer / Math.max(0.01, gk.diveDuration)));
    const speedProfile = progress < 0.65 ? 1.05 : Math.max(0.22, 1 - (progress - 0.65) * 2.1);
    const currentDiveSpeed = GK_CONSTANTS.DIVE_SPEED * speedProfile;

    gk.x += gk.diveDirX * currentDiveSpeed * dt;
    gk.x = Math.max(goal.leftX - 0.5, Math.min(goal.rightX + 0.5, gk.x));
    gk.vx = gk.diveDirX * currentDiveSpeed;
    gk.vy = 0;
    gk.reach = GK_CONSTANTS.DIVE_REACH;

    if (gk.diveTimer <= 0) {
      gk.diving = false;
      gk.diveDirX = 0;
      gk.vx = 0;
      gk.vy = 0;
      gk.moveAnimState = 'idle';
      gk.reach = GK_CONSTANTS.BASE_REACH;
    }
  } else if (
    threatOnTarget &&
    Math.abs(predictedX - gk.x) > 0.85 &&
    timeToLine < 0.58
  ) {
    gk.diving = true;
    gk.diveDuration = GK_CONSTANTS.DIVE_DURATION;
    gk.diveTimer = GK_CONSTANTS.DIVE_DURATION;
    gk.diveDirX = Math.sign(predictedX - gk.x);
    gk.reach = GK_CONSTANTS.DIVE_REACH;
  } else {
    // Posicionamento inteligente fechando o ângulo horizontal com aceleração suave (zero tremulação)
    const clampedBallX = Math.max(goal.leftX - 4, Math.min(goal.rightX + 4, ball.x));
    const offsetRatio = (clampedBallX - PITCH.centerX) / (PITCH.width * 0.5);
    const targetX = PITCH.centerX + offsetRatio * (PITCH.goalWidth * 0.42);
    const clampedTargetX = Math.max(
      goal.leftX + 0.65,
      Math.min(goal.rightX - 0.65, targetX),
    );

    const distFromGoal = isTop
      ? Math.max(0, ball.y - goal.lineY)
      : Math.max(0, goal.lineY - ball.y);
    const advance = distFromGoal < 18 ? (18 - distFromGoal) * 0.16 : 0;
    const targetY = isTop
      ? Math.min(GK_CONSTANTS.MAX_Y, GK_CONSTANTS.BASE_Y + advance)
      : Math.max(PITCH.height - GK_CONSTANTS.MAX_Y, PITCH.height - GK_CONSTANTS.BASE_Y - advance);

    const dx = clampedTargetX - gk.x;
    const dy = targetY - gk.y;
    const dist = Math.hypot(dx, dy);

    let desiredVx = 0;
    let desiredVy = 0;
    if (dist > 0.08) {
      const desiredSpeed = Math.min(GK_CONSTANTS.MOVE_SPEED, dist * 8.0);
      desiredVx = (dx / dist) * desiredSpeed;
      desiredVy = (dy / dist) * desiredSpeed;
    }

    const smooth = Math.min(1, 20 * dt);
    gk.vx += (desiredVx - gk.vx) * smooth;
    gk.vy += (desiredVy - gk.vy) * smooth;

    if (Math.hypot(gk.vx, gk.vy) < 0.04 && dist <= 0.08) {
      gk.vx = 0;
      gk.vy = 0;
    }

    gk.x += gk.vx * dt;
    gk.y += gk.vy * dt;
    if (isTop) {
      gk.y = Math.max(GK_CONSTANTS.MIN_Y, Math.min(GK_CONSTANTS.MAX_Y, gk.y));
    } else {
      gk.y = Math.max(
        PITCH.height - GK_CONSTANTS.MAX_Y,
        Math.min(PITCH.height - GK_CONSTANTS.MIN_Y, gk.y),
      );
    }
    gk.facing = Math.atan2(ball.y - gk.y, ball.x - gk.x);

    // Máquina de estados com histerese para sidestep fluido sem efeito fantasma
    const speed = Math.hypot(gk.vx, gk.vy);
    if (gk.moveAnimState === 'idle') {
      if (gk.vx > 0.95) {
        gk.moveAnimState = 'sidestep_right';
        gk.animPhase = 0;
      } else if (gk.vx < -0.95) {
        gk.moveAnimState = 'sidestep_left';
        gk.animPhase = 0;
      } else if (speed > 1.15) {
        gk.moveAnimState = gk.vx >= 0 ? 'sidestep_right' : 'sidestep_left';
        gk.animPhase = 0;
      } else {
        gk.animPhase += dt * 2.2;
      }
    } else {
      if (speed < 0.35) {
        gk.moveAnimState = 'idle';
        gk.animPhase = 0;
      } else {
        if (gk.moveAnimState === 'sidestep_right' && gk.vx < -0.55) {
          gk.moveAnimState = 'sidestep_left';
        } else if (gk.moveAnimState === 'sidestep_left' && gk.vx > 0.55) {
          gk.moveAnimState = 'sidestep_right';
        }
        gk.animPhase += Math.max(8.5, speed * 3.0) * dt;
      }
    }
  }

  // Checagem de defesa
  if (
    gk.saveCooldown <= 0 &&
    ball.inGoal === null &&
    ball.z <= GK_CONSTANTS.MAX_SAVE_HEIGHT
  ) {
    const distToBall = distance(gk, ball);
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    const movingTowardGoal = isTop ? ball.vy < 0 : ball.vy > 0;

    if (distToBall <= gk.reach + ball.radius && (ballSpeed > 2.2 || movingTowardGoal)) {
      // Espalma para longe do gol!
      const deflectDirX = ball.x >= gk.x ? 1 : -1;
      const reboundSpeed = Math.max(6.5, Math.min(16, ballSpeed * 0.46));
      const outDirY = isTop ? 1 : -1;

      ball.vx = deflectDirX * reboundSpeed * 0.58 + ball.vx * 0.2;
      ball.vy = outDirY * Math.abs(reboundSpeed * 0.82);
      ball.vz = Math.max(1.8, Math.min(4.2, ball.vz * 0.4 + 2.1));
      ball.spin *= -0.25;
      ball.y = gk.y + outDirY * (gk.reach + ball.radius + 0.08);

      gk.saveCooldown = 0.35;
      saved = true;
      saveIntensity = Math.min(1, ballSpeed / 26);
    }
  }

  return { saved, saveIntensity };
}

export function resolveWallCollisions(
  wall: WallDummy[],
  ball: BallState,
): boolean {
  let hit = false;
  for (const dummy of wall) {
    if (ball.z > dummy.height + dummy.jumpOffset) continue;

    const dx = ball.x - dummy.x;
    const dy = ball.y - dummy.y;
    const dist = Math.hypot(dx, dy);
    const minDist = dummy.radius + ball.radius;

    if (dist > 0 && dist < minDist) {
      const nx = dx / dist;
      const ny = dy / dist;
      ball.x = dummy.x + nx * minDist;
      ball.y = dummy.y + ny * minDist;

      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) {
        ball.vx -= 1.55 * vn * nx;
        ball.vy -= 1.55 * vn * ny;
        ball.vz = Math.max(1.2, ball.vz * 0.5);
        ball.spin *= 0.3;
        hit = true;
      }
    }
  }
  return hit;
}
