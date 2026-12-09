import { PITCH } from '@/engine/match/pitch';
import { type TeamSide } from '@/engine/match/matchRules';
import { type BallState } from '@/engine/physics/ball';
import { type Vec2 } from '@/engine/physics/vector2';

export interface PhysicsBody {
  id: string;
  team: TeamSide;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  height?: number;
  mass?: number;
  hasBall?: boolean;
  isShielding?: boolean;
  kickCooldown?: number;
  isGoalkeeper?: boolean;
  isUser?: boolean;
}

export interface BallDeflectionEvent {
  bodyId: string;
  team: TeamSide;
  isUser: boolean;
  intensity: number;
  x: number;
  y: number;
}

export const COLLISION_CONSTANTS = {
  DEFAULT_PLAYER_HEIGHT: 1.85,
  BODY_SEPARATION_SLOP: 0.01,
  BODY_RESTITUTION: 0.18,
  /** Velocidade horizontal mínima (m/s) para a bola desviar/bloquear num corpo em vez de ser dominada suavemente */
  DEFLECTION_MIN_SPEED: 11.5,
  /** Altura acima da qual a bola bate no peito/cabeça mesmo em velocidade moderada */
  AERIAL_DEFLECTION_MIN_Z: 1.28,
  /** Velocidade horizontal mínima para bola aérea rebater num corpo */
  AERIAL_DEFLECTION_MIN_SPEED: 5.5,
  /** Fator mínimo do produto escalar para considerar que o portador está protegendo a bola de costas */
  SHIELDING_ALIGNMENT_MIN: 0.38,
} as const;

/**
 * Resolve colisões físicas corpo-a-corpo entre todos os atletas (ombro-a-ombro),
 * separando sobreposições proporcionalmente à massa e amortecendo a velocidade normal.
 * Retorna o número de contatos resolvidos.
 */
export function resolveBodyCollisions(
  bodies: PhysicsBody[],
  iterations = 2,
): number {
  const count = bodies.length;
  if (count < 2) return 0;

  let contacts = 0;
  const minX = -PITCH.margin + 1.4;
  const maxX = PITCH.width + PITCH.margin - 1.4;
  const minY = -PITCH.margin + 1.4;
  const maxY = PITCH.height + PITCH.margin - 1.4;

  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < count; i++) {
      const a = bodies[i];
      for (let j = i + 1; j < count; j++) {
        const b = bodies[j];

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;
        const distSq = dx * dx + dy * dy;

        if (distSq >= minDist * minDist) continue;

        let dist = Math.sqrt(distSq);
        let nx = 1;
        let ny = 0;
        if (dist > 0.0001) {
          nx = dx / dist;
          ny = dy / dist;
        } else {
          // Desempate determinístico caso estejam exatamente sobrepostos
          const angle = ((i * 7 + j * 13) % 16) * ((Math.PI * 2) / 16);
          nx = Math.cos(angle);
          ny = Math.sin(angle);
          dist = 0;
        }

        const penetration = minDist - dist;
        if (penetration <= COLLISION_CONSTANTS.BODY_SEPARATION_SLOP) continue;

        contacts++;

        // Massa efetiva: goleiro ou atleta protegendo a bola com o corpo têm estabilidade extra sólida
        const massA =
          (a.mass ?? 1) *
          (a.isGoalkeeper ? 1.35 : a.isShielding ? 1.48 : a.hasBall ? 1.12 : 1);
        const massB =
          (b.mass ?? 1) *
          (b.isGoalkeeper ? 1.35 : b.isShielding ? 1.48 : b.hasBall ? 1.12 : 1);
        const invMassA = 1 / massA;
        const invMassB = 1 / massB;
        const invMassSum = invMassA + invMassB;

        const correction = (penetration - COLLISION_CONSTANTS.BODY_SEPARATION_SLOP) * 0.85;
        a.x -= nx * correction * (invMassA / invMassSum);
        a.y -= ny * correction * (invMassA / invMassSum);
        b.x += nx * correction * (invMassB / invMassSum);
        b.y += ny * correction * (invMassB / invMassSum);

        // Resposta de velocidade normal (empurrão ombro-a-ombro apenas se estiverem se aproximando)
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;

        if (velAlongNormal < 0) {
          const impulseMag =
            (-(1 + COLLISION_CONSTANTS.BODY_RESTITUTION) * velAlongNormal) /
            invMassSum;
          const ix = impulseMag * nx;
          const iy = impulseMag * ny;

          a.vx -= ix * invMassA;
          a.vy -= iy * invMassA;
          b.vx += ix * invMassB;
          b.vy += iy * invMassB;
        }
      }
    }
  }

  for (const b of bodies) {
    b.x = Math.max(minX, Math.min(maxX, b.x));
    b.y = Math.max(minY, Math.min(maxY, b.y));
  }

  return contacts;
}

/**
 * Calcula o ponto mais próximo no segmento AB em relação a um ponto P e retorna t em [0, 1].
 */
function closestPointTOnSegment(ax: number, ay: number, bx: number, by: number, px: number, py: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq < 1e-8) return 0;
  const t = ((px - ax) * abx + (py - ay) * aby) / abLenSq;
  return Math.max(0, Math.min(1, t));
}

/**
 * Resolve colisões contínuas (segmento prevPos -> pos) entre a bola em movimento e os atletas de linha.
 * - Chutes fortes e bolas aéreas batendo no corpo geram bloqueios e desvios físicos reais.
 * - Passes rasteiros suaves permanecem domináveis pelo controle/primeiro toque (não quicam na canela).
 * - Ignora goleiros (que usam stepGoalkeeper) e quem acabou de chutar (kickCooldown > 0.12).
 */
export function resolveBallBodyCollisions(
  ball: BallState,
  prevBallPos: Vec2,
  bodies: PhysicsBody[],
  lastTouchTeam: TeamSide | null = null,
): BallDeflectionEvent | null {
  if (ball.inGoal !== null) return null;

  const horizSpeed = Math.hypot(ball.vx, ball.vy);
  const isFastShotOrPass = horizSpeed >= COLLISION_CONSTANTS.DEFLECTION_MIN_SPEED;
  const isAerialHit =
    ball.z >= COLLISION_CONSTANTS.AERIAL_DEFLECTION_MIN_Z &&
    horizSpeed >= COLLISION_CONSTANTS.AERIAL_DEFLECTION_MIN_SPEED;

  if (!isFastShotOrPass && !isAerialHit) {
    return null;
  }

  let bestHit: {
    body: PhysicsBody;
    t: number;
    hitX: number;
    hitY: number;
    nx: number;
    ny: number;
  } | null = null;

  for (const body of bodies) {
    if (body.isGoalkeeper) continue;
    // Evita que quem acabou de chutar bloqueie o próprio chute no frame seguinte
    if ((body.kickCooldown ?? 0) > 0.12) continue;
    // Passes firmes/rasgados do próprio time em altura dominável são amortecidos pelo receptor (não quicam na canela!)
    if (
      lastTouchTeam !== null &&
      body.team === lastTouchTeam &&
      ball.z <= 1.38 &&
      horizSpeed < 26.5
    ) {
      continue;
    }

    const bodyHeight = body.height ?? COLLISION_CONSTANTS.DEFAULT_PLAYER_HEIGHT;
    if (ball.z > bodyHeight + ball.radius) continue;

    const minDist = body.radius + ball.radius;
    const t = closestPointTOnSegment(
      prevBallPos.x,
      prevBallPos.y,
      ball.x,
      ball.y,
      body.x,
      body.y,
    );
    const closestX = prevBallPos.x + (ball.x - prevBallPos.x) * t;
    const closestY = prevBallPos.y + (ball.y - prevBallPos.y) * t;

    const dx = closestX - body.x;
    const dy = closestY - body.y;
    const dist = Math.hypot(dx, dy);

    if (dist < minDist) {
      let nx: number;
      let ny: number;
      if (dist > 0.0001) {
        nx = dx / dist;
        ny = dy / dist;
      } else {
        const spd = Math.max(0.001, horizSpeed);
        nx = -ball.vx / spd;
        ny = -ball.vy / spd;
      }

      // Só colide se a bola está se aproximando do corpo
      const relVx = ball.vx - body.vx;
      const relVy = ball.vy - body.vy;
      if (relVx * nx + relVy * ny >= 0) continue;

      if (!bestHit || t < bestHit.t) {
        bestHit = {
          body,
          t,
          hitX: body.x + nx * (minDist + 0.02),
          hitY: body.y + ny * (minDist + 0.02),
          nx,
          ny,
        };
      }
    }
  }

  if (!bestHit) return null;

  const { body, hitX, hitY, nx, ny } = bestHit;
  const relVx = ball.vx - body.vx;
  const relVy = ball.vy - body.vy;
  const vn = relVx * nx + relVy * ny;

  // Restituição orgânica: perna/tronco absorvem boa parte da energia (bola viva, não pino de pinball)
  const restitution = ball.z > 0.95 ? 0.36 : 0.48;
  const tangentDamping = 0.72;

  const tx = -ny;
  const ty = nx;
  const vt = relVx * tx + relVy * ty;

  const newRelVn = -vn * restitution;
  const newRelVt = vt * tangentDamping;

  ball.x = hitX;
  ball.y = hitY;
  ball.vx = body.vx + nx * newRelVn + tx * newRelVt;
  ball.vy = body.vy + ny * newRelVn + ty * newRelVt;

  // Impacto forte levanta levemente a bola (bate-rebate realista na área)
  const impactSpeed = Math.abs(vn);
  ball.vz = Math.max(ball.vz * 0.45, Math.min(5.2, 1.1 + impactSpeed * 0.14));
  ball.spin *= -0.3;
  ball.topspin *= 0.25;

  return {
    bodyId: body.id,
    team: body.team,
    isUser: Boolean(body.isUser),
    intensity: Math.min(1, impactSpeed / 24),
    x: hitX,
    y: hitY,
  };
}

/**
 * Verifica se o portador está interpondo o próprio corpo entre o marcador e a bola
 * (proteção de bola de costas para o adversário).
 */
export function isBodyShieldingBall(
  carrierPos: Vec2,
  ballPos: Vec2,
  tacklerPos: Vec2,
): boolean {
  const toBallX = ballPos.x - carrierPos.x;
  const toBallY = ballPos.y - carrierPos.y;
  const toBallLen = Math.hypot(toBallX, toBallY);

  const toTacklerX = tacklerPos.x - carrierPos.x;
  const toTacklerY = tacklerPos.y - carrierPos.y;
  const toTacklerLen = Math.hypot(toTacklerX, toTacklerY);

  if (toBallLen < 0.08 || toTacklerLen < 0.08) return false;

  // Se o marcador está no lado oposto ao da bola em relação ao centro do portador,
  // o produto escalar será fortemente negativo (<= -SHIELDING_ALIGNMENT_MIN).
  const dot =
    (toBallX / toBallLen) * (toTacklerX / toTacklerLen) +
    (toBallY / toBallLen) * (toTacklerY / toTacklerLen);

  return dot <= -COLLISION_CONSTANTS.SHIELDING_ALIGNMENT_MIN;
}
