import { PITCH } from '@/engine/match/pitch';
import { type TeamSide } from '@/engine/match/matchRules';
import {
  BALL_CONSTANTS,
  type BallState,
  type KickParams,
} from '@/engine/physics/ball';
import { distance, normalize, type Vec2 } from '@/engine/physics/vector2';

export interface BallTrajectorySample {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  t: number;
}

export interface BallTrajectoryPlan {
  samples: BallTrajectorySample[];
  /** Primeiro ponto onde uma bola aérea retorna a altura dominável (z <= 1.35m) */
  landingPoint: BallTrajectorySample | null;
  /** Primeiro ponto onde uma bola aérea fica em janela de cabeceio (1.2m..2.35m) descendo */
  headerPoint: BallTrajectorySample | null;
}

export interface InterceptionSolution {
  /** Tempo estimado em segundos até o atleta interceptar a bola */
  time: number;
  /** Posição ótima de interceptação no gramado */
  point: Vec2;
  /** Altura da bola no instante da interceptação */
  ballZ: number;
  /** True se o atleta consegue alcançar dentro do horizonte previsto */
  reachable: boolean;
}

export type PassIntentKind =
  | 'short'
  | 'driven'
  | 'through'
  | 'switch'
  | 'cross'
  | 'lob';

export interface DynamicPassEvaluation {
  viable: boolean;
  intent: PassIntentKind;
  targetPoint: Vec2;
  params: KickParams;
  /** Tempo estimado de voo/rolamento da bola até o ponto de recepção (s) */
  travelTime: number;
  /** Menor margem temporal (tOpp - tBall) de qualquer adversário ao longo da linha do passe (s) */
  minInterceptMarginSec: number;
  /** Espaço livre ao redor do ponto de recepção (m) */
  receiverSpaceM: number;
  /** Qualidade geral normalizada (0..1) */
  quality: number;
}

export interface MovingEntity {
  id?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  maxSpeed?: number;
  sprintSpeed?: number;
  team?: TeamSide;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Simula a trajetória física futura da bola (arrasto na grama/ar, gravidade, quique,
 * efeito Magnus e topspin/backspin) uma única vez por tick para todos os 22 atletas.
 */
export function predictBallTrajectory(
  ball: BallState,
  horizonSec = 2.2,
  stepDt = 0.08,
): BallTrajectoryPlan {
  const samples: BallTrajectorySample[] = [];
  let x = ball.x;
  let y = ball.y;
  let z = ball.z;
  let vx = ball.vx;
  let vy = ball.vy;
  let vz = ball.vz;
  let spin = ball.spin;
  let topspin = ball.topspin;

  const steps = Math.max(1, Math.ceil(horizonSec / stepDt));
  let landingPoint: BallTrajectorySample | null = null;
  let headerPoint: BallTrajectorySample | null = null;
  const startedHigh = z > 1.35 || vz > 1.6;

  samples.push({ x, y, z, vx, vy, vz, t: 0 });

  for (let i = 1; i <= steps; i++) {
    const hSpeed = Math.hypot(vx, vy);
    if (hSpeed > 0.5 && Math.abs(spin) > 0.005) {
      const perpX = -vy / hSpeed;
      const perpY = vx / hSpeed;
      const airFactor = z > 0.05 ? 1.0 : 0.48;
      const magnus = spin * BALL_CONSTANTS.MAGNUS_STRENGTH * hSpeed * airFactor;
      vx += perpX * magnus * stepDt;
      vy += perpY * magnus * stepDt;
    }

    x += vx * stepDt;
    y += vy * stepDt;

    if (z > 0 || vz > 0) {
      const topspinAccel =
        z > 0.04 && hSpeed > 0.8
          ? topspin * BALL_CONSTANTS.TOPSPIN_GRAVITY * hSpeed
          : 0;
      vz -= (BALL_CONSTANTS.GRAVITY + topspinAccel) * stepDt;
      z += vz * stepDt;

      if (z <= 0) {
        z = 0;
        if (Math.abs(vz) > 1.2) {
          vz = -vz * BALL_CONSTANTS.BOUNCE_RESTITUTION;
          const kickFactor = clamp(0.91 + topspin * 0.09, 0.74, 1.04);
          vx *= kickFactor;
          vy *= kickFactor;
          topspin *= 0.55;
        } else {
          vz = 0;
        }
      }
    }

    const airborne = z > 0.02;
    const drag = airborne ? BALL_CONSTANTS.AIR_DRAG : BALL_CONSTANTS.GROUND_DRAG;
    const dragFactor = Math.exp(-drag * stepDt);
    vx *= dragFactor;
    vy *= dragFactor;

    const spinDecay = airborne
      ? BALL_CONSTANTS.SPIN_DECAY_AIR
      : BALL_CONSTANTS.SPIN_DECAY_GROUND;
    spin *= Math.exp(-spinDecay * stepDt);
    const topspinDecay = airborne
      ? BALL_CONSTANTS.TOPSPIN_DECAY_AIR
      : BALL_CONSTANTS.TOPSPIN_DECAY_GROUND;
    topspin *= Math.exp(-topspinDecay * stepDt);

    const sample: BallTrajectorySample = {
      x: clamp(x, 0.5, PITCH.width - 0.5),
      y: clamp(y, 0.5, PITCH.height - 0.5),
      z,
      vx,
      vy,
      vz,
      t: i * stepDt,
    };
    samples.push(sample);

    if (startedHigh) {
      if (!headerPoint && vz <= 0 && z >= 1.2 && z <= 2.35) {
        headerPoint = sample;
      }
      if (!landingPoint && vz <= 0 && z <= 1.3) {
        landingPoint = sample;
      }
    }

    // Se a bola parou no chão, não precisa continuar simulando pontos idênticos
    if (!airborne && Math.hypot(vx, vy) < 0.25) {
      break;
    }
  }

  return { samples, landingPoint, headerPoint };
}

/**
 * Calcula o Tempo até Interceptação (TTI) e o ponto ótimo onde o atleta alcança a bola,
 * considerando velocidade real do atleta, inércia de reação e altura jogável (rasteira ou aérea).
 */
export function solveTimeToIntercept(
  actor: MovingEntity,
  trajectory: BallTrajectoryPlan,
  maxControlHeight = 1.38,
): InterceptionSolution {
  const topSpeed = Math.max(4.5, actor.sprintSpeed ?? actor.maxSpeed ?? 6.8);
  const reachPad = 0.85;
  const reactionLag = 0.08;

  for (const s of trajectory.samples) {
    if (s.z > maxControlHeight) continue;

    // Estima deslocamento com leve vantagem se o atleta já está correndo na direção do ponto
    const dx = s.x - actor.x;
    const dy = s.y - actor.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= reachPad) {
      return {
        time: s.t,
        point: { x: s.x, y: s.y },
        ballZ: s.z,
        reachable: true,
      };
    }

    const dirX = dx / dist;
    const dirY = dy / dist;
    const alignedSpeed = Math.max(0, actor.vx * dirX + actor.vy * dirY);
    const effectiveTime = Math.max(0, s.t - reactionLag);
    const maxCover =
      reachPad +
      effectiveTime * (topSpeed * 0.92 + alignedSpeed * 0.08);

    if (dist <= maxCover) {
      return {
        time: s.t,
        point: { x: s.x, y: s.y },
        ballZ: s.z,
        reachable: true,
      };
    }
  }

  // Bola fora do alcance no horizonte: aponta para o ponto final / landing spot
  const fallback =
    trajectory.landingPoint ?? trajectory.samples[trajectory.samples.length - 1];
  const distEnd = distance(actor, fallback);
  const estTime = Math.max(fallback.t, distEnd / topSpeed);
  return {
    time: estTime,
    point: { x: fallback.x, y: fallback.y },
    ballZ: fallback.z,
    reachable: false,
  };
}

/**
 * Calcula a velocidade inicial necessária para a bola percorrer `dist` metros na grama
 * (compensando `BALL_CONSTANTS.GROUND_DRAG`) e chegar viva com `arrivalSpeed` desejada!
 *
 * Física analítica: v(t) = v0 * e^(-k*t), dist(t) = (v0 - v_end) / k  =>  v0 = v_end + k * dist.
 */
export function computePhysicalGroundPassSpeed(
  dist: number,
  desiredArrivalSpeed: number,
  powerScale = 1.0,
): { speed: number; travelTime: number } {
  const k = BALL_CONSTANTS.GROUND_DRAG;
  const safeDist = Math.max(1.5, dist);
  const rawV0 = (desiredArrivalSpeed + k * safeDist) * powerScale;
  // Unificação de potência: passe rasgado/longo usa até a força real da perna (33 m/s)!
  const speed = clamp(rawV0, 15.5, 33.0);
  const vEnd = Math.max(1.5, speed - k * safeDist);
  const travelTime =
    speed > vEnd + 0.05 ? Math.log(speed / vEnd) / k : safeDist / Math.max(6, speed);
  return { speed, travelTime: clamp(travelTime, 0.12, 2.4) };
}

/**
 * Calcula velocidade e loft reais para passe aéreo / lançamento / inversão / cruzamento
 * para a bola aterrissar exatamente na distância `dist` com controle na queda.
 */
export function computePhysicalAerialPass(
  dist: number,
  intent: 'lob' | 'switch' | 'cross',
  powerScale = 1.0,
): { speed: number; loft: number; topspin: number; travelTime: number } {
  const safeDist = clamp(dist, 8, 56);
  const g = BALL_CONSTANTS.GRAVITY;
  const kAir = BALL_CONSTANTS.AIR_DRAG;

  // Tempo de voo desejado conforme intenção:
  // cruzamento é mais tenso e veloz; virada de jogo/lob tem arco mais alto para superar marcadores
  const loft =
    intent === 'cross'
      ? clamp(4.8 + safeDist * 0.075, 5.2, 7.6)
      : intent === 'switch'
        ? clamp(6.0 + safeDist * 0.085, 6.8, 9.6)
        : clamp(5.2 + safeDist * 0.072, 5.5, 8.2);

  const topspin = intent === 'cross' ? 0.18 : -0.32;
  const effGravity = Math.max(10.5, g + topspin * 2.5);
  const flightTime = clamp((2 * loft) / effGravity, 0.62, 1.55);

  // Distância com arrasto exponencial no ar: d = v0 * (1 - e^(-k*T)) / k
  const dragIntegral = (1 - Math.exp(-kAir * flightTime)) / kAir;
  const speed = clamp((safeDist / Math.max(0.35, dragIntegral)) * powerScale, 15.5, 33.0);

  return {
    speed,
    loft,
    topspin,
    travelTime: flightTime,
  };
}

/**
 * Avalia um passe dinamicamente usando TTI (Tempo até Interceptação):
 * verifica se qualquer adversário consegue cortar a trajetória ANTES de a bola passar,
 * considerando velocidade real do passe, movimento do receptor e opção aérea (lob/switch/cross).
 */
export function evaluateDynamicPass(params: {
  origin: Vec2;
  receiver: MovingEntity;
  opponents: readonly MovingEntity[];
  attackDirY: -1 | 1;
  safetyMarginSec?: number;
  powerScale?: number;
  forceIntent?: PassIntentKind;
  leadFactor?: number;
}): DynamicPassEvaluation {
  const {
    origin,
    receiver,
    opponents,
    attackDirY,
    safetyMarginSec = 0.14,
    powerScale = 1.0,
    forceIntent,
    leadFactor = 0.65,
  } = params;

  const baseDist = distance(origin, receiver);
  const lateralDelta = Math.abs(receiver.x - origin.x);
  const progressY = (receiver.y - origin.y) * attackDirY;

  // Determina a intenção natural do passe quando não forçada
  let baseIntent: PassIntentKind = forceIntent ?? 'short';
  if (!forceIntent) {
    if (lateralDelta >= 28 && baseDist >= 30) {
      baseIntent = 'switch';
    } else if (progressY >= 6.5 && baseDist >= 11 && Math.hypot(receiver.vx, receiver.vy) > 2.0) {
      baseIntent = 'through';
    } else if (baseDist >= 15) {
      baseIntent = 'driven';
    } else {
      baseIntent = 'short';
    }
  }

  // Peso de chegada calibrado pela física real de arrasto (chega firme e dominável no pé/espaço!):
  // Um passe de 14m com arrivalSpeed = 6.8 sai a ~28.5 m/s (tenso e rápido) e chega macio a 6.8 m/s!
  const arrivalSpeed =
    baseIntent === 'driven'
      ? 7.8
      : baseIntent === 'short'
        ? 6.4
        : baseIntent === 'through'
          ? 5.0
          : 6.2;

  const aerialIntent: 'lob' | 'switch' | 'cross' | null =
    baseIntent === 'lob' || baseIntent === 'switch' || baseIntent === 'cross'
      ? baseIntent
      : null;

  // Estima tempo inicial para projetar o ponto futuro (lead pass)
  const preEstimate = aerialIntent
    ? computePhysicalAerialPass(baseDist, aerialIntent, powerScale).travelTime
    : computePhysicalGroundPassSpeed(baseDist, arrivalSpeed, powerScale).travelTime;

  const effectiveLead =
    baseIntent === 'through'
      ? Math.min(1.05, preEstimate * 0.85)
      : baseIntent === 'cross'
        ? Math.min(0.85, preEstimate * 0.72)
        : Math.min(0.75, preEstimate * leadFactor);

  const targetPoint: Vec2 = {
    x: clamp(receiver.x + receiver.vx * effectiveLead, 2.8, PITCH.width - 2.8),
    y: clamp(receiver.y + receiver.vy * effectiveLead, 3.2, PITCH.height - 3.2),
  };

  const dist = Math.max(1.5, distance(origin, targetPoint));
  const dir = normalize({
    x: targetPoint.x - origin.x,
    y: targetPoint.y - origin.y,
  });

  // Avalia espaço no ponto de recepção
  let receiverSpaceM = 99;
  for (const opp of opponents) {
    const d = distance(opp, targetPoint);
    if (d < receiverSpaceM) receiverSpaceM = d;
  }

  // Função auxiliar para calcular menor margem TTI dos adversários num passe rasteiro
  const checkGroundMargin = (
    v0: number,
    tTotal: number,
  ): { minMargin: number; blockedMid: boolean } => {
    const k = BALL_CONSTANTS.GROUND_DRAG;
    let minMargin = 99;
    let blockedMid = false;
    const samples = 6;

    for (let i = 1; i <= samples; i++) {
      const frac = i / (samples + 0.5);
      const tBall = tTotal * frac;
      const distAtT = (v0 * (1 - Math.exp(-k * tBall))) / k;
      const px = origin.x + dir.x * Math.min(dist, distAtT);
      const py = origin.y + dir.y * Math.min(dist, distAtT);

      for (const opp of opponents) {
        const oppSpeed = opp.sprintSpeed ?? opp.maxSpeed ?? 6.9;
        // Considera inércia/posição futura imediata do marcador
        const oppDist = Math.hypot(opp.x - px, opp.y - py);
        const tOpp = Math.max(0, (oppDist - 0.82) / Math.max(4.5, oppSpeed)) + 0.09;
        const margin = tOpp - tBall;
        if (margin < minMargin) {
          minMargin = margin;
        }
        if (frac >= 0.16 && frac <= 0.82 && margin < safetyMarginSec) {
          blockedMid = true;
        }
      }
    }
    return { minMargin, blockedMid };
  };

  // Se for passe aéreo explícito (switch/cross/lob), checa interceptação apenas perto da origem e da queda!
  if (aerialIntent) {
    const aerial = computePhysicalAerialPass(dist, aerialIntent, powerScale);
    let minMargin = 99;
    for (const opp of opponents) {
      const oppSpeed = opp.sprintSpeed ?? opp.maxSpeed ?? 6.9;
      // Adversário precisa estar perto do ponto de queda (bola voa acima de 1.8m no meio do caminho!)
      const dEnd = distance(opp, targetPoint);
      const tOppEnd = Math.max(0, (dEnd - 1.0) / oppSpeed) + 0.1;
      const marginEnd = tOppEnd - aerial.travelTime;
      if (marginEnd < minMargin) minMargin = marginEnd;
    }

    // Efeito sutil em cruzamentos para fechar na área
    const spin =
      baseIntent === 'cross'
        ? (origin.x < PITCH.centerX ? -0.32 : 0.32) * (attackDirY === -1 ? 1 : -1)
        : 0;

    const spaceScore = clamp(receiverSpaceM / 6.5, 0, 1);
    const marginScore = clamp((minMargin + 0.15) / 0.75, 0, 1);
    const quality = clamp(spaceScore * 0.45 + marginScore * 0.55, 0, 1);

    return {
      viable: minMargin >= -0.06 && receiverSpaceM >= 2.2,
      intent: baseIntent,
      targetPoint,
      params: {
        direction: dir,
        speed: aerial.speed,
        loft: aerial.loft,
        spin,
        topspin: aerial.topspin,
      },
      travelTime: aerial.travelTime,
      minInterceptMarginSec: minMargin,
      receiverSpaceM,
      quality,
    };
  }

  // Passe rasteiro / tenso / enfiada: calcula força física exata e verifica margem TTI
  const ground = computePhysicalGroundPassSpeed(dist, arrivalSpeed, powerScale);
  const { minMargin, blockedMid } = checkGroundMargin(ground.speed, ground.travelTime);

  // Só promove para lançamento por cima (lob) quando a linha rasteira está realmente fechada
  // num passe longo/progressivo e o receptor tem bastante espaço para dominar na queda (evita "futevôlei")
  if (
    blockedMid &&
    dist >= 15 &&
    dist <= 40 &&
    progressY >= 5.5 &&
    receiverSpaceM >= 4.2 &&
    !forceIntent
  ) {
    return evaluateDynamicPass({
      origin,
      receiver,
      opponents,
      attackDirY,
      safetyMarginSec,
      powerScale,
      forceIntent: 'lob',
      leadFactor,
    });
  }

  // Se a margem está apertada mas não totalmente fechada, bate um passe mais tenso (driven)
  let finalSpeed = ground.speed;
  let finalTime = ground.travelTime;
  let finalMargin = minMargin;
  let finalIntent: PassIntentKind = baseIntent;

  if (minMargin < safetyMarginSec && minMargin > -0.14 && dist >= 7 && dist <= 28) {
    const driven = computePhysicalGroundPassSpeed(dist, 9.6, powerScale);
    const drivenCheck = checkGroundMargin(driven.speed, driven.travelTime);
    if (drivenCheck.minMargin > finalMargin) {
      finalSpeed = driven.speed;
      finalTime = driven.travelTime;
      finalMargin = drivenCheck.minMargin;
      finalIntent = 'driven';
    }
  }

  const marginScore = clamp((finalMargin - (safetyMarginSec - 0.25)) / 0.7, 0, 1);
  const spaceScore = clamp(receiverSpaceM / 5.5, 0, 1);
  const quality = clamp(marginScore * 0.68 + spaceScore * 0.32, 0, 1);

  return {
    viable: finalMargin >= safetyMarginSec * 0.35 && receiverSpaceM >= 1.5,
    intent: finalIntent,
    targetPoint,
    params: {
      direction: dir,
      speed: finalSpeed,
      loft: dist > 26 ? 1.4 : 0.16,
      spin: 0,
      topspin: finalIntent === 'driven' ? 0.22 : 0.08,
    },
    travelTime: finalTime,
    minInterceptMarginSec: finalMargin,
    receiverSpaceM,
    quality,
  };
}

/**
 * Mapa de Controle Espacial leve (Space / Influence Grid 10×14):
 * mede rapidamente onde há espaço aberto real (estilo Pitch Control simplificado)
 * para condução, corridas em profundidade e inversões de jogo.
 */
export class SpaceControlGrid {
  public readonly cols = 10;
  public readonly rows = 14;
  private readonly cellW = PITCH.width / 10;
  private readonly cellH = PITCH.height / 14;
  /** Valor em [-1, +1]: positivo = controle do time da casa ('home'), negativo = visitante ('away') */
  private readonly cells = new Float32Array(10 * 14);

  public update(
    homePositions: readonly Vec2[],
    awayPositions: readonly Vec2[],
  ): void {
    const sigmaSq = 72; // raio de influência ~8.5m
    for (let r = 0; r < this.rows; r++) {
      const cy = (r + 0.5) * this.cellH;
      for (let c = 0; c < this.cols; c++) {
        const cx = (c + 0.5) * this.cellW;
        let homeInf = 0;
        let awayInf = 0;

        for (let i = 0; i < homePositions.length; i++) {
          const dx = homePositions[i].x - cx;
          const dy = homePositions[i].y - cy;
          homeInf += Math.exp(-(dx * dx + dy * dy) / sigmaSq);
        }
        for (let i = 0; i < awayPositions.length; i++) {
          const dx = awayPositions[i].x - cx;
          const dy = awayPositions[i].y - cy;
          awayInf += Math.exp(-(dx * dx + dy * dy) / sigmaSq);
        }

        const total = homeInf + awayInf + 0.15;
        this.cells[r * this.cols + c] = (homeInf - awayInf) / total;
      }
    }
  }

  /**
   * Retorna o índice de abertura espacial (0 = dominado pelo adversário, 1 = amplamente livre para `team`).
   */
  public sampleControl(x: number, y: number, team: TeamSide): number {
    const c = clamp(Math.floor(x / this.cellW), 0, this.cols - 1);
    const r = clamp(Math.floor(y / this.cellH), 0, this.rows - 1);
    const val = this.cells[r * this.cols + c];
    const signed = team === 'home' ? val : -val;
    return clamp((signed + 1) * 0.5, 0, 1);
  }

  /**
   * Procura o melhor bolso de espaço livre dentro de uma janela retangular `[minX..maxX, minY..maxY]`.
   */
  public findBestOpenPocket(
    team: TeamSide,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    preferNear?: Vec2,
  ): { point: Vec2; openness: number } {
    const cMin = clamp(Math.floor(bounds.minX / this.cellW), 0, this.cols - 1);
    const cMax = clamp(Math.floor(bounds.maxX / this.cellW), 0, this.cols - 1);
    const rMin = clamp(Math.floor(bounds.minY / this.cellH), 0, this.rows - 1);
    const rMax = clamp(Math.floor(bounds.maxY / this.cellH), 0, this.rows - 1);

    let bestScore = -Infinity;
    let bestPoint: Vec2 = {
      x: (bounds.minX + bounds.maxX) * 0.5,
      y: (bounds.minY + bounds.maxY) * 0.5,
    };
    let bestOpen = 0.5;

    for (let r = rMin; r <= rMax; r++) {
      const cy = (r + 0.5) * this.cellH;
      for (let c = cMin; c <= cMax; c++) {
        const cx = (c + 0.5) * this.cellW;
        const open = this.sampleControl(cx, cy, team);
        const nearPenalty = preferNear
          ? Math.hypot(cx - preferNear.x, cy - preferNear.y) * 0.012
          : 0;
        const score = open - nearPenalty;
        if (score > bestScore) {
          bestScore = score;
          bestOpen = open;
          bestPoint = { x: cx, y: cy };
        }
      }
    }

    return { point: bestPoint, openness: bestOpen };
  }
}
