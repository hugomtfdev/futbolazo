import { PITCH, type GoalBounds } from '@/engine/match/pitch';
import { length, normalize, type Vec2 } from '@/engine/physics/vector2';

export interface BallTrailPoint {
  x: number;
  y: number;
  z: number;
  age: number;
}

export interface BallState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /**
   * Efeito lateral (spin): valores positivos curvam para a direita da trajetória,
   * negativos curvam para a esquerda. Faixa típica: -1.0 a +1.0 (multiplicado internamente).
   */
  spin: number;
  radius: number;
  rotation: number;
  inGoal: 'left' | 'right' | null;
  trail: BallTrailPoint[];
}

export type BallEvent =
  | { type: 'bounce'; intensity: number }
  | { type: 'post_hit'; intensity: number; x: number; y: number }
  | { type: 'goal'; side: 'left' | 'right'; speed: number };

export const BALL_CONSTANTS = {
  RADIUS: 0.24,
  GRAVITY: 14.5, // Levemente ajustado para sensação arcade responsiva em 2D top-down
  BOUNCE_RESTITUTION: 0.58,
  GROUND_DRAG: 1.55, // Desaceleração exponencial no gramado
  AIR_DRAG: 0.34, // Arrasto aerodinâmico no ar
  MAGNUS_STRENGTH: 0.62, // Intensidade da curva proporcional à velocidade
  SPIN_DECAY_AIR: 0.45,
  SPIN_DECAY_GROUND: 2.4,
  STOP_SPEED_THRESHOLD: 0.12,
  MAX_TRAIL_POINTS: 26,
};

export function createBall(x = PITCH.centerX, y = PITCH.centerY): BallState {
  return {
    x,
    y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
    radius: BALL_CONSTANTS.RADIUS,
    rotation: 0,
    inGoal: null,
    trail: [],
  };
}

export interface KickParams {
  direction: Vec2;
  speed: number; // m/s (ex.: 14 para passe, 26-34 para chute forte)
  loft: number; // velocidade vertical inicial vz (m/s)
  spin: number; // -1..1 (curva lateral)
}

export function kickBall(ball: BallState, params: KickParams): void {
  const dir = normalize(params.direction);
  ball.vx = dir.x * params.speed;
  ball.vy = dir.y * params.speed;
  ball.vz = Math.max(0, params.loft);
  ball.spin = Math.max(-1.2, Math.min(1.2, params.spin));
  ball.inGoal = null;
}

function resolvePostCollision(
  ball: BallState,
  postX: number,
  postY: number,
  events: BallEvent[],
): void {
  if (ball.z > PITCH.goalHeight + ball.radius) return;

  const dx = ball.x - postX;
  const dy = ball.y - postY;
  const dist = Math.hypot(dx, dy);
  const minDist = ball.radius + PITCH.postRadius;

  if (dist > 0 && dist < minDist) {
    const nx = dx / dist;
    const ny = dy / dist;

    // Empurra para fora da trave
    ball.x = postX + nx * minDist;
    ball.y = postY + ny * minDist;

    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      const restitution = 0.78;
      ball.vx -= (1 + restitution) * vn * nx;
      ball.vy -= (1 + restitution) * vn * ny;
      ball.spin *= -0.4;
      events.push({
        type: 'post_hit',
        intensity: Math.min(1, Math.abs(vn) / 22),
        x: postX,
        y: postY,
      });
    }
  }
}

function checkGoalCrossing(
  ball: BallState,
  prevX: number,
  goal: GoalBounds,
  events: BallEvent[],
): void {
  if (ball.inGoal !== null) return;

  const crossedRight =
    goal.side === 'right' && prevX <= goal.lineX && ball.x > goal.lineX;
  const crossedLeft =
    goal.side === 'left' && prevX >= goal.lineX && ball.x < goal.lineX;

  if (!crossedRight && !crossedLeft) return;

  const withinPosts =
    ball.y > goal.topY + ball.radius * 0.4 &&
    ball.y < goal.bottomY - ball.radius * 0.4;

  if (!withinPosts) return;

  // Travessão (colisão se bater na faixa da barra superior)
  const crossbarMin = goal.height - 0.14;
  const crossbarMax = goal.height + 0.24;
  if (ball.z >= crossbarMin && ball.z <= crossbarMax) {
    ball.x = goal.side === 'right' ? goal.lineX - ball.radius : goal.lineX + ball.radius;
    ball.vx = -ball.vx * 0.65;
    ball.vz = Math.abs(ball.vz) * 0.5 + 2.5;
    events.push({
      type: 'post_hit',
      intensity: Math.min(1, Math.hypot(ball.vx, ball.vy) / 20),
      x: goal.lineX,
      y: ball.y,
    });
    return;
  }

  // Bola entrou abaixo do travessão -> GOL!
  if (ball.z < crossbarMin) {
    ball.inGoal = goal.side;
    events.push({
      type: 'goal',
      side: goal.side,
      speed: Math.hypot(ball.vx, ball.vy, ball.vz),
    });
  }
}

function confineInsideGoalNet(ball: BallState, goal: GoalBounds): void {
  const netDamping = 0.32;

  if (goal.side === 'right' && ball.x > goal.backX - ball.radius) {
    ball.x = goal.backX - ball.radius;
    ball.vx = -Math.abs(ball.vx) * netDamping;
    ball.vy *= 0.55;
  }
  if (goal.side === 'left' && ball.x < goal.backX + ball.radius) {
    ball.x = goal.backX + ball.radius;
    ball.vx = Math.abs(ball.vx) * netDamping;
    ball.vy *= 0.55;
  }

  if (ball.y < goal.topY + ball.radius) {
    ball.y = goal.topY + ball.radius;
    ball.vy = Math.abs(ball.vy) * netDamping;
  }
  if (ball.y > goal.bottomY - ball.radius) {
    ball.y = goal.bottomY - ball.radius;
    ball.vy = -Math.abs(ball.vy) * netDamping;
  }

  if (ball.z > goal.height - ball.radius) {
    ball.z = goal.height - ball.radius;
    ball.vz = -Math.abs(ball.vz) * netDamping;
  }
}

export function stepBallPhysics(ball: BallState, dt: number): BallEvent[] {
  const events: BallEvent[] = [];
  const prevX = ball.x;

  // 1. Efeito Magnus (curva perpendicular ao vetor velocidade horizontal)
  const horizontalSpeed = length({ x: ball.vx, y: ball.vy });
  if (horizontalSpeed > 0.5 && Math.abs(ball.spin) > 0.005) {
    // Vetor perpendicular à direita da direção de movimento: (-vy, vx) / speed
    const perpX = -ball.vy / horizontalSpeed;
    const perpY = ball.vx / horizontalSpeed;
    const airFactor = ball.z > 0.05 ? 1.0 : 0.48;
    const magnusAccel =
      ball.spin * BALL_CONSTANTS.MAGNUS_STRENGTH * horizontalSpeed * airFactor;

    ball.vx += perpX * magnusAccel * dt;
    ball.vy += perpY * magnusAccel * dt;
  }

  // 2. Integração de posição
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  // 3. Gravidade e quique no eixo vertical Z
  if (ball.z > 0 || ball.vz > 0) {
    ball.vz -= BALL_CONSTANTS.GRAVITY * dt;
    ball.z += ball.vz * dt;

    if (ball.z <= 0) {
      ball.z = 0;
      if (Math.abs(ball.vz) > 1.2) {
        const impact = Math.min(1, Math.abs(ball.vz) / 10);
        ball.vz = -ball.vz * BALL_CONSTANTS.BOUNCE_RESTITUTION;
        ball.vx *= 0.91;
        ball.vy *= 0.91;
        events.push({ type: 'bounce', intensity: impact });
      } else {
        ball.vz = 0;
      }
    }
  }

  // 4. Arrasto (grama vs ar) e decaimento do spin
  const isAirborne = ball.z > 0.02;
  const drag = isAirborne ? BALL_CONSTANTS.AIR_DRAG : BALL_CONSTANTS.GROUND_DRAG;
  const dragFactor = Math.exp(-drag * dt);
  ball.vx *= dragFactor;
  ball.vy *= dragFactor;

  const spinDecay = isAirborne
    ? BALL_CONSTANTS.SPIN_DECAY_AIR
    : BALL_CONSTANTS.SPIN_DECAY_GROUND;
  ball.spin *= Math.exp(-spinDecay * dt);

  const newSpeed = Math.hypot(ball.vx, ball.vy);
  if (!isAirborne && newSpeed < BALL_CONSTANTS.STOP_SPEED_THRESHOLD) {
    ball.vx = 0;
    ball.vy = 0;
    ball.spin = 0;
  }

  // Rotação visual da bola proporcional à velocidade + spin
  ball.rotation += (newSpeed * 0.45 + Math.abs(ball.spin) * 4) * dt;

  // 5. Traves e detecção de gol
  for (const goal of [PITCH.leftGoal, PITCH.rightGoal]) {
    resolvePostCollision(ball, goal.lineX, goal.topY, events);
    resolvePostCollision(ball, goal.lineX, goal.bottomY, events);
    checkGoalCrossing(ball, prevX, goal, events);
  }

  if (ball.inGoal === 'right') {
    confineInsideGoalNet(ball, PITCH.rightGoal);
  } else if (ball.inGoal === 'left') {
    confineInsideGoalNet(ball, PITCH.leftGoal);
  } else {
    // Placas de publicidade ao redor do campo na arena de treino
    const minX = -PITCH.margin + 1.2;
    const maxX = PITCH.width + PITCH.margin - 1.2;
    const minY = -PITCH.margin + 1.2;
    const maxY = PITCH.height + PITCH.margin - 1.2;

    if (ball.x < minX) {
      ball.x = minX;
      ball.vx = Math.abs(ball.vx) * 0.55;
    } else if (ball.x > maxX) {
      ball.x = maxX;
      ball.vx = -Math.abs(ball.vx) * 0.55;
    }

    if (ball.y < minY) {
      ball.y = minY;
      ball.vy = Math.abs(ball.vy) * 0.55;
    } else if (ball.y > maxY) {
      ball.y = maxY;
      ball.vy = -Math.abs(ball.vy) * 0.55;
    }
  }

  // 6. Rastro da bola (para leitura visual de curva e força)
  for (const p of ball.trail) {
    p.age += dt;
  }
  ball.trail = ball.trail.filter((p) => p.age < 0.45);
  if (newSpeed > 4.5 || ball.z > 0.2) {
    ball.trail.push({ x: ball.x, y: ball.y, z: ball.z, age: 0 });
    if (ball.trail.length > BALL_CONSTANTS.MAX_TRAIL_POINTS) {
      ball.trail.shift();
    }
  }

  return events;
}

/**
 * Simula uma prévia leve da trajetória inicial da bola para desenhar a mira com curva.
 */
export function predictBallPath(
  originX: number,
  originY: number,
  params: KickParams,
  steps = 22,
  stepDt = 0.032,
): Array<{ x: number; y: number; z: number }> {
  const ghost = createBall(originX, originY);
  kickBall(ghost, params);
  const points: Array<{ x: number; y: number; z: number }> = [];

  for (let i = 0; i < steps; i++) {
    stepBallPhysics(ghost, stepDt);
    points.push({ x: ghost.x, y: ghost.y, z: ghost.z });
  }
  return points;
}
