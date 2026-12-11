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
   * Efeito lateral (spin): valores positivos curvam para a direita da trajetória
   * (ao chutar para cima/norte, +spin curva para +X / direita; -spin curva para -X / esquerda).
   */
  spin: number;
  /**
   * Efeito vertical (topspin / backspin):
   * - positivo = topspin (bola mergulha mais rápido no ar e acelera levemente no quique)
   * - negativo = backspin (bola flutua mais e freia mais no quique — ideal para cavadinhas)
   */
  topspin: number;
  radius: number;
  rotation: number;
  inGoal: 'top' | 'bottom' | null;
  trail: BallTrailPoint[];
}

export type BallEvent =
  | { type: 'bounce'; intensity: number }
  | { type: 'post_hit'; intensity: number; x: number; y: number }
  | { type: 'goal'; side: 'top' | 'bottom'; speed: number };

export const BALL_CONSTANTS = {
  RADIUS: 0.24,
  SUBSTEPS: 4,
  GRAVITY: 14.5,
  BOUNCE_RESTITUTION: 0.6,
  GROUND_DRAG: 0.78,
  GROUND_ROLL_FRICTION: 0.55,
  AIR_DRAG: 0.3,
  MAGNUS_STRENGTH: 0.68,
  TOPSPIN_GRAVITY: 0.24,
  SPIN_DECAY_AIR: 0.45,
  SPIN_DECAY_GROUND: 2.1,
  TOPSPIN_DECAY_AIR: 0.38,
  TOPSPIN_DECAY_GROUND: 2.8,
  STOP_SPEED_THRESHOLD: 0.06,
  MAX_TRAIL_POINTS: 24,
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
    topspin: 0,
    radius: BALL_CONSTANTS.RADIUS,
    rotation: 0,
    inGoal: null,
    trail: [],
  };
}

export interface KickParams {
  direction: Vec2;
  speed: number;
  loft: number;
  spin: number;
  topspin?: number;
}

export function kickBall(ball: BallState, params: KickParams): void {
  const dir = normalize(params.direction);
  ball.vx = dir.x * params.speed;
  ball.vy = dir.y * params.speed;
  ball.vz = Math.max(0, params.loft);
  ball.spin = Math.max(-1.2, Math.min(1.2, params.spin));
  ball.topspin = Math.max(-1.2, Math.min(1.2, params.topspin ?? 0));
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
  prevY: number,
  goal: GoalBounds,
  events: BallEvent[],
): void {
  if (ball.inGoal !== null) return;

  const crossedTop =
    goal.side === 'top' && prevY >= goal.lineY && ball.y < goal.lineY;
  const crossedBottom =
    goal.side === 'bottom' && prevY <= goal.lineY && ball.y > goal.lineY;

  if (!crossedTop && !crossedBottom) return;

  const withinPosts =
    ball.x > goal.leftX + ball.radius * 0.4 &&
    ball.x < goal.rightX - ball.radius * 0.4;

  if (!withinPosts) return;

  // Travessão
  const crossbarMin = goal.height - 0.14;
  const crossbarMax = goal.height + 0.24;
  if (ball.z >= crossbarMin && ball.z <= crossbarMax) {
    ball.y = goal.side === 'top' ? goal.lineY + ball.radius : goal.lineY - ball.radius;
    ball.vy = -ball.vy * 0.65;
    ball.vz = Math.abs(ball.vz) * 0.5 + 2.5;
    events.push({
      type: 'post_hit',
      intensity: Math.min(1, Math.hypot(ball.vx, ball.vy) / 20),
      x: ball.x,
      y: goal.lineY,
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

  if (goal.side === 'top' && ball.y < goal.backY + ball.radius) {
    ball.y = goal.backY + ball.radius;
    ball.vy = Math.abs(ball.vy) * netDamping;
    ball.vx *= 0.55;
  }
  if (goal.side === 'bottom' && ball.y > goal.backY - ball.radius) {
    ball.y = goal.backY - ball.radius;
    ball.vy = -Math.abs(ball.vy) * netDamping;
    ball.vx *= 0.55;
  }

  if (ball.x < goal.leftX + ball.radius) {
    ball.x = goal.leftX + ball.radius;
    ball.vx = Math.abs(ball.vx) * netDamping;
  }
  if (ball.x > goal.rightX - ball.radius) {
    ball.x = goal.rightX - ball.radius;
    ball.vx = -Math.abs(ball.vx) * netDamping;
  }

  if (ball.z > goal.height - ball.radius) {
    ball.z = goal.height - ball.radius;
    ball.vz = -Math.abs(ball.vz) * netDamping;
  }
}

function resolveOuterGoalNetCollision(
  ball: BallState,
  prevX: number,
  prevY: number,
  prevZ: number,
  goal: GoalBounds,
): void {
  if (ball.inGoal !== null) return;

  const r = ball.radius;
  const minY = Math.min(goal.lineY, goal.backY);
  const maxY = Math.max(goal.lineY, goal.backY);

  // Só interessa se a bola está dentro da projeção horizontal da caixa do gol (atrás da linha)
  const insideY =
    goal.side === 'top'
      ? ball.y < goal.lineY - 0.02 && ball.y > goal.backY - r
      : ball.y > goal.lineY + 0.02 && ball.y < goal.backY + r;
  const insideX = ball.x > goal.leftX - r && ball.x < goal.rightX + r;

  if (!insideX || !insideY) return;

  const netRestitution = 0.34;

  // 1. Bola caindo no teto externo da rede (depois de passar por cima do travessão)
  if (prevZ >= goal.height + r * 0.5 && ball.z < goal.height + r) {
    ball.z = goal.height + r;
    if (ball.vz < 0) {
      ball.vz = -ball.vz * netRestitution;
    }
    ball.vx *= 0.72;
    ball.vy *= 0.72;
    return;
  }

  // Abaixo da altura do teto da rede: checa redes laterais e rede traseira pelo lado de fora
  if (ball.z >= goal.height + r) return;

  // Lateral esquerda externa
  if (prevX <= goal.leftX - r * 0.5 && ball.x > goal.leftX - r) {
    ball.x = goal.leftX - r;
    if (ball.vx > 0) ball.vx = -ball.vx * netRestitution;
    ball.vy *= 0.65;
    return;
  }

  // Lateral direita externa
  if (prevX >= goal.rightX + r * 0.5 && ball.x < goal.rightX + r) {
    ball.x = goal.rightX + r;
    if (ball.vx < 0) ball.vx = -ball.vx * netRestitution;
    ball.vy *= 0.65;
    return;
  }

  // Rede traseira externa
  if (goal.side === 'top' && prevY <= minY - r * 0.5 && ball.y > minY - r) {
    ball.y = minY - r;
    if (ball.vy > 0) ball.vy = -ball.vy * netRestitution;
    ball.vx *= 0.65;
  } else if (goal.side === 'bottom' && prevY >= maxY + r * 0.5 && ball.y < maxY + r) {
    ball.y = maxY + r;
    if (ball.vy < 0) ball.vy = -ball.vy * netRestitution;
    ball.vx *= 0.65;
  }
}

function stepBallPhysicsSubstep(ball: BallState, dt: number, events: BallEvent[]): void {
  const prevX = ball.x;
  const prevY = ball.y;
  const prevZ = ball.z;

  // 1. Efeito Magnus lateral + Topspin/Backspin vertical
  const horizontalSpeed = length({ x: ball.vx, y: ball.vy });
  if (horizontalSpeed > 0.5 && Math.abs(ball.spin) > 0.005) {
    // Em coordenadas de tela (Y cresce para baixo):
    // perpendicular à direita da direção (vx, vy) é (-vy, vx) / speed
    const perpX = -ball.vy / horizontalSpeed;
    const perpY = ball.vx / horizontalSpeed;
    const airFactor = ball.z > 0.05 ? 1.0 : 0.48;
    const magnusAccel =
      ball.spin * BALL_CONSTANTS.MAGNUS_STRENGTH * horizontalSpeed * airFactor;

    ball.vx += perpX * magnusAccel * dt;
    ball.vy += perpY * magnusAccel * dt;
  }

  // 2. Integração de posição horizontal
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  // 3. Gravidade, topspin/backspin no ar e quique no eixo vertical Z
  if (ball.z > 0 || ball.vz > 0) {
    const topspinAccel =
      ball.z > 0.04 && horizontalSpeed > 0.8
        ? ball.topspin * BALL_CONSTANTS.TOPSPIN_GRAVITY * horizontalSpeed
        : 0;
    ball.vz -= (BALL_CONSTANTS.GRAVITY + topspinAccel) * dt;
    ball.z += ball.vz * dt;

    if (ball.z <= 0) {
      ball.z = 0;
      if (Math.abs(ball.vz) > 1.2) {
        const impact = Math.min(1, Math.abs(ball.vz) / 10);
        // Backspin amortece o quique e freia; topspin dá quique mais vivo
        const bounceHorizFactor = Math.max(
          0.74,
          Math.min(1.04, 0.91 + ball.topspin * 0.09),
        );
        ball.vz = -ball.vz * BALL_CONSTANTS.BOUNCE_RESTITUTION;
        ball.vx *= bounceHorizFactor;
        ball.vy *= bounceHorizFactor;
        ball.topspin *= 0.55;
        events.push({ type: 'bounce', intensity: impact });
      } else {
        ball.vz = 0;
      }
    }
  }

  // 4. Arrasto (grama vs ar), resistência suave de rolamento e decaimento dos spins
  const isAirborne = ball.z > 0.02;
  const drag = isAirborne ? BALL_CONSTANTS.AIR_DRAG : BALL_CONSTANTS.GROUND_DRAG;
  const dragFactor = Math.exp(-drag * dt);
  ball.vx *= dragFactor;
  ball.vy *= dragFactor;

  if (!isAirborne) {
    const rollSpeed = Math.hypot(ball.vx, ball.vy);
    if (rollSpeed > 0 && rollSpeed < 6.0) {
      const reduced = Math.max(0, rollSpeed - BALL_CONSTANTS.GROUND_ROLL_FRICTION * dt);
      const scale = reduced / rollSpeed;
      ball.vx *= scale;
      ball.vy *= scale;
    }
  }

  const spinDecay = isAirborne
    ? BALL_CONSTANTS.SPIN_DECAY_AIR
    : BALL_CONSTANTS.SPIN_DECAY_GROUND;
  ball.spin *= Math.exp(-spinDecay * dt);

  const topspinDecay = isAirborne
    ? BALL_CONSTANTS.TOPSPIN_DECAY_AIR
    : BALL_CONSTANTS.TOPSPIN_DECAY_GROUND;
  ball.topspin *= Math.exp(-topspinDecay * dt);

  const newSpeed = Math.hypot(ball.vx, ball.vy);
  if (!isAirborne && newSpeed < BALL_CONSTANTS.STOP_SPEED_THRESHOLD) {
    ball.vx = 0;
    ball.vy = 0;
    ball.spin = 0;
    ball.topspin = 0;
  }

  ball.rotation += (newSpeed * 0.55 + Math.abs(ball.spin) * 4.5) * dt;

  // 5. Traves, travessão, detecção de gol e rede externa (topo e base)
  for (const goal of [PITCH.topGoal, PITCH.bottomGoal]) {
    resolvePostCollision(ball, goal.leftX, goal.lineY, events);
    resolvePostCollision(ball, goal.rightX, goal.lineY, events);
    checkGoalCrossing(ball, prevY, goal, events);
    resolveOuterGoalNetCollision(ball, prevX, prevY, prevZ, goal);
  }

  if (ball.inGoal === 'top') {
    confineInsideGoalNet(ball, PITCH.topGoal);
  } else if (ball.inGoal === 'bottom') {
    confineInsideGoalNet(ball, PITCH.bottomGoal);
  } else {
    // Placas de publicidade ao redor do campo
    const minX = -PITCH.margin + 3.2;
    const maxX = PITCH.width + PITCH.margin - 3.2;
    const minY = -PITCH.margin + 3.8;
    const maxY = PITCH.height + PITCH.margin - 3.8;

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
}

export function stepBallPhysics(ball: BallState, dt: number): BallEvent[] {
  const events: BallEvent[] = [];
  const substeps = Math.max(1, BALL_CONSTANTS.SUBSTEPS);
  const subDt = dt / substeps;

  for (let s = 0; s < substeps; s++) {
    stepBallPhysicsSubstep(ball, subDt, events);
  }

  // 6. Rastro da bola (1 ponto por tick principal)
  const newSpeed = Math.hypot(ball.vx, ball.vy);
  for (const p of ball.trail) {
    p.age += dt;
  }
  ball.trail = ball.trail.filter((p) => p.age < 0.42);
  if (newSpeed > 4.5 || ball.z > 0.2) {
    ball.trail.push({ x: ball.x, y: ball.y, z: ball.z, age: 0 });
    if (ball.trail.length > BALL_CONSTANTS.MAX_TRAIL_POINTS) {
      ball.trail.shift();
    }
  }

  return events;
}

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
