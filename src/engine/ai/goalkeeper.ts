import { PITCH } from '@/engine/match/pitch';
import { type BallState } from '@/engine/physics/ball';
import { distance } from '@/engine/physics/vector2';

export interface GoalkeeperState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  radius: number;
  reach: number;
  diving: boolean;
  diveTimer: number;
  diveDirY: number;
  saveCooldown: number;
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
  BASE_X: PITCH.width - 1.9,
  MIN_X: PITCH.width - 5.2,
  MAX_X: PITCH.width - 1.1,
  MOVE_SPEED: 5.9,
  DIVE_SPEED: 9.6,
  DIVE_DURATION: 0.52,
  BASE_REACH: 0.85,
  DIVE_REACH: 1.35,
  MAX_SAVE_HEIGHT: 2.35,
};

export function createGoalkeeper(): GoalkeeperState {
  return {
    x: GK_CONSTANTS.BASE_X,
    y: PITCH.centerY,
    vx: 0,
    vy: 0,
    facing: Math.PI,
    radius: GK_CONSTANTS.RADIUS,
    reach: GK_CONSTANTS.BASE_REACH,
    diving: false,
    diveTimer: 0,
    diveDirY: 0,
    saveCooldown: 0,
  };
}

export interface GoalkeeperStepResult {
  saved: boolean;
  saveIntensity: number;
}

/**
 * IA do goleiro protegendo o gol direito na Arena de Treino:
 * posiciona-se fechando o ângulo e mergulha em chutes perigosos.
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

  const goal = PITCH.rightGoal;
  const ballHeadingToGoal = ball.vx > 5.5 && ball.x > PITCH.centerX - 5 && ball.inGoal === null;

  // Predição linear simples de onde a bola cruzará a linha do gol
  let predictedY = PITCH.centerY;
  let timeToLine = 99;

  if (ballHeadingToGoal) {
    timeToLine = (goal.lineX - ball.x) / ball.vx;
    if (timeToLine > 0 && timeToLine < 1.35) {
      predictedY = ball.y + ball.vy * timeToLine;
      // Leve leitura parcial do efeito (spin) — mas curva forte engana o goleiro!
      predictedY += ball.spin * 1.4 * timeToLine;
    }
  }

  const threatOnTarget =
    ballHeadingToGoal &&
    timeToLine > 0.04 &&
    timeToLine < 0.85 &&
    predictedY >= goal.topY - 0.8 &&
    predictedY <= goal.bottomY + 0.8;

  if (gk.diving) {
    gk.diveTimer -= dt;
    gk.y += gk.diveDirY * GK_CONSTANTS.DIVE_SPEED * dt;
    gk.y = Math.max(goal.topY - 0.5, Math.min(goal.bottomY + 0.5, gk.y));
    gk.vx = 0;
    gk.vy = gk.diveDirY * GK_CONSTANTS.DIVE_SPEED;
    gk.reach = GK_CONSTANTS.DIVE_REACH;

    if (gk.diveTimer <= 0) {
      gk.diving = false;
      gk.diveDirY = 0;
      gk.reach = GK_CONSTANTS.BASE_REACH;
    }
  } else if (threatOnTarget && Math.abs(predictedY - gk.y) > 0.85 && timeToLine < 0.58) {
    // Mergulho reativo!
    gk.diving = true;
    gk.diveTimer = GK_CONSTANTS.DIVE_DURATION;
    gk.diveDirY = Math.sign(predictedY - gk.y);
    gk.reach = GK_CONSTANTS.DIVE_REACH;
  } else {
    // Posicionamento inteligente fechando o ângulo
    const clampedBallY = Math.max(goal.topY - 4, Math.min(goal.bottomY + 4, ball.y));
    const offsetRatio = (clampedBallY - PITCH.centerY) / (PITCH.height * 0.5);
    const targetY =
      PITCH.centerY + offsetRatio * (PITCH.goalWidth * 0.42);
    const clampedTargetY = Math.max(
      goal.topY + 0.65,
      Math.min(goal.bottomY - 0.65, targetY),
    );

    const distFromGoal = Math.max(0, goal.lineX - ball.x);
    const targetX =
      distFromGoal < 18
        ? Math.max(GK_CONSTANTS.MIN_X, GK_CONSTANTS.BASE_X - (18 - distFromGoal) * 0.16)
        : GK_CONSTANTS.BASE_X;

    const dx = targetX - gk.x;
    const dy = clampedTargetY - gk.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.05) {
      const stepDist = Math.min(dist, GK_CONSTANTS.MOVE_SPEED * dt);
      gk.vx = (dx / dist) * (stepDist / dt);
      gk.vy = (dy / dist) * (stepDist / dt);
      gk.x += (dx / dist) * stepDist;
      gk.y += (dy / dist) * stepDist;
    } else {
      gk.vx = 0;
      gk.vy = 0;
    }

    gk.x = Math.max(GK_CONSTANTS.MIN_X, Math.min(GK_CONSTANTS.MAX_X, gk.x));
    gk.facing = Math.atan2(ball.y - gk.y, ball.x - gk.x);
  }

  // Checagem de defesa
  if (
    gk.saveCooldown <= 0 &&
    ball.inGoal === null &&
    ball.z <= GK_CONSTANTS.MAX_SAVE_HEIGHT
  ) {
    const distToBall = distance(gk, ball);
    const ballSpeed = Math.hypot(ball.vx, ball.vy);

    if (distToBall <= gk.reach + ball.radius && (ballSpeed > 2.2 || ball.vx > 0)) {
      // Espalma para frente/fora da área!
      const deflectDirY = ball.y >= gk.y ? 1 : -1;
      const reboundSpeed = Math.max(6.5, Math.min(16, ballSpeed * 0.46));

      ball.vx = -Math.abs(reboundSpeed * 0.82);
      ball.vy = deflectDirY * reboundSpeed * 0.58 + (ball.vy * 0.2);
      ball.vz = Math.max(1.8, Math.min(4.2, ball.vz * 0.4 + 2.1));
      ball.spin *= -0.25;
      ball.x = gk.x - (gk.reach + ball.radius + 0.08);

      gk.saveCooldown = 0.35;
      saved = true;
      saveIntensity = Math.min(1, ballSpeed / 26);
    }
  }

  return { saved, saveIntensity };
}

/**
 * Colisão simples da bola com a barreira (usada no modo Cobrança de Falta).
 */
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
