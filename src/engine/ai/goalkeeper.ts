import { PITCH } from '@/engine/match/pitch';
import {
  BALL_CONSTANTS,
  kickBall,
  type BallState,
} from '@/engine/physics/ball';
import { distance, normalize, type Vec2 } from '@/engine/physics/vector2';

export type GoalkeeperAnimAction =
  | 'idle'
  | 'sidestep_right'
  | 'sidestep_left'
  | 'dive_right'
  | 'dive_left'
  | 'run_forward'
  | 'catch'
  | 'smother'
  | 'throw'
  | 'drop_kick';

export type GoalkeeperSpecialAnim = 'none' | 'catch' | 'smother' | 'throw' | 'drop_kick';

export type GoalkeeperIntentMode =
  | 'ANGLE'
  | 'SET_READY'
  | 'TRACK'
  | 'DIVE_LOW'
  | 'DIVE_HIGH'
  | 'SWEEPER'
  | 'CLAIM_CROSS'
  | 'HOLD';

export interface GoalkeeperSkillProfile {
  /** Atraso humano de reação ao início de um chute (s) */
  reactionDelaySec: number;
  /** Fração da curva Magnus prevista pelo goleiro (0.35..0.85) */
  curveReadFactor: number;
  /** Impulso lateral máximo no mergulho (m/s) */
  maxDiveSpeed: number;
  /** Escala da hitbox de defesa (0.8..1.15) */
  reachScale: number;
}

export const DEFAULT_GK_SKILL: GoalkeeperSkillProfile = {
  reactionDelaySec: 0.275,
  curveReadFactor: 0.45,
  maxDiveSpeed: 4.12,
  reachScale: 0.86,
};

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
  /** M5: velocidade horizontal calibrada para este mergulho específico */
  diveSpeed: number;
  /** M5: altura-alvo do mergulho (rasteiro vs ponte aérea no ângulo) */
  diveHeightMode: 'low' | 'high';
  saveCooldown: number;
  /** G4: goleiro está com a bola encaixada nas mãos aguardando reposição viva */
  hasBall: boolean;
  /** Tempo segurando a bola antes de repor */
  holdTimer: number;
  /** true quando o goleiro está saindo em 1v1 (sweeper) para encurtar ângulo */
  sweeperActive: boolean;
  /** M5: true quando o goleiro está saindo em cruzamento aéreo na pequena área */
  claimingCross: boolean;
  /** M5: postura Split-Step armada quando atacante prepara finalização */
  setPositionReady: boolean;
  /** M5: atraso humano de reação pendente ao detectar um novo chute */
  shotReactionTimer: number;
  /** M5: flag indicando se já está reagindo à ameaça atual de chute */
  trackingThreat: boolean;
  /** M5: modo de decisão atual (usado no comportamento e no Raio-X F3) */
  intentMode: GoalkeeperIntentMode;
  /** Estado de locomoção com histerese para evitar tremulação/fantasma */
  moveAnimState: 'idle' | 'sidestep_right' | 'sidestep_left';
  animPhase: number;
  /** M3: animação especial pontual (encaixe, abafa, arremesso ou chutão) */
  actionAnim: GoalkeeperSpecialAnim;
  actionAnimTimer: number;
  actionAnimDuration: number;
}

export interface WallDummy {
  x: number;
  y: number;
  radius: number;
  height: number;
  jumpOffset: number;
}

export interface GoalkeeperContext {
  /** Companheiros de linha do goleiro para escolher alvo de reposição viva */
  allies?: readonly Vec2[];
  /** Adversários em campo (para avaliar espaço de reposição e saída 1v1) */
  opponents?: readonly Vec2[];
  /** Posição do portador adversário (se houver) para ativar saída 1v1 sweeper */
  opponentCarrierPos?: Vec2 | null;
  /** Posição do usuário (#9) quando este goleiro é do time da casa */
  userPos?: Vec2 | null;
  /** true se o usuário pediu a bola durante a posse do goleiro da casa */
  userRequestedPass?: boolean;
  /** Se true, permite encaixar e repor a bola viva (padrão true em partidas) */
  allowCatchAndDistribute?: boolean;
  /** M5: true quando o atacante adversário está carregando chute ou armado para finalizar */
  shooterCharging?: boolean;
  /** M5: perfil de atributos/reflexo do goleiro (parametrizável na M6/Carreira) */
  skill?: Partial<GoalkeeperSkillProfile>;
}

export interface GoalLinePrediction {
  time: number;
  x: number;
  z: number;
  speedAtLine: number;
  onTarget: boolean;
}

export interface GoalkeeperStepResult {
  saved: boolean;
  saveKind: 'catch' | 'parry' | null;
  saveIntensity: number;
  distributed: boolean;
  distributePower: number;
}

export const GK_CONSTANTS = {
  RADIUS: 0.5,
  BASE_Y: 1.85,
  MIN_Y: 1.05,
  MAX_Y: 4.9,
  SWEEPER_MAX_Y: 14.2,
  MOVE_SPEED: 5.4,
  SWEEPER_SPEED: 6.4,
  DIVE_SPEED: 4.12,
  DIVE_DURATION: 0.56,
  BASE_REACH: 0.64,
  DIVE_REACH: 1.06,
  DIVE_CAPSULE_HAND_EXTENT: 0.98,
  DIVE_CAPSULE_FOOT_EXTENT: 0.48,
  DIVE_CAPSULE_RADIUS: 0.35,
  MAX_SAVE_HEIGHT: 2.56,
  CATCH_MAX_SPEED: 19.0,
  CATCH_MAX_HEIGHT: 2.3,
  HOLD_BEFORE_DISTRIBUTE: 0.85,
  HOLD_EARLY_ON_REQUEST: 0.42,
  POSSESSION_BUBBLE_RADIUS: 2.4,
} as const;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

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
    diveSpeed: GK_CONSTANTS.DIVE_SPEED,
    diveHeightMode: 'low',
    saveCooldown: 0,
    hasBall: false,
    holdTimer: 0,
    sweeperActive: false,
    claimingCross: false,
    setPositionReady: false,
    shotReactionTimer: 0,
    trackingThreat: false,
    intentMode: 'ANGLE',
    moveAnimState: 'idle',
    animPhase: 0,
    actionAnim: 'none',
    actionAnimTimer: 0,
    actionAnimDuration: 0.36,
  };
}

export function triggerGoalkeeperActionAnim(
  gk: GoalkeeperState,
  anim: GoalkeeperSpecialAnim,
  duration = 0.36,
): void {
  gk.actionAnim = anim;
  gk.actionAnimTimer = duration;
  gk.actionAnimDuration = duration;
}

/**
 * Resolve ação e frame atual do goleiro (M3: 10 ações no mesmo spritesheet 3.15m).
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

  if (gk.actionAnim !== 'none' && gk.actionAnimTimer > 0) {
    const totalFrames =
      gk.actionAnim === 'throw' || gk.actionAnim === 'drop_kick' ? 3 : 4;
    const duration = Math.max(0.01, gk.actionAnimDuration);
    const progress = 1 - Math.max(0, Math.min(1, gk.actionAnimTimer / duration));
    const frame = Math.min(totalFrames - 1, Math.floor(progress * totalFrames));
    return {
      action: gk.actionAnim,
      frame,
    };
  }

  const speed = Math.hypot(gk.vx, gk.vy);
  if (
    (gk.sweeperActive || gk.claimingCross) &&
    speed > 1.2 &&
    Math.abs(gk.vy) >= Math.abs(gk.vx) * 0.85
  ) {
    return {
      action: 'run_forward',
      frame: Math.floor(gk.animPhase * 0.9) % 4,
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

/**
 * G4: Previsão física real da trajetória da bola até a linha de interceptação `targetY`,
 * integrando efeito Magnus (curva com ~78% de leitura humana), gravidade, quique,
 * topspin/backspin e arrasto para saber exatamente X e altura Z na chegada.
 */
export function predictBallAtLine(
  ball: BallState,
  targetY: number,
  isTop: boolean,
  curveReadFactor = DEFAULT_GK_SKILL.curveReadFactor,
): GoalLinePrediction | null {
  if (ball.inGoal !== null) return null;
  // Aceita inclusive chutes diagonais/laterais rente à linha de fundo (vy menor, vx alto)
  const headingToGoal = isTop ? ball.vy < -0.55 : ball.vy > 0.55;
  if (!headingToGoal) return null;

  const goal = isTop ? PITCH.topGoal : PITCH.bottomGoal;
  let x = ball.x;
  let y = ball.y;
  let z = ball.z;
  let vx = ball.vx;
  let vy = ball.vy;
  let vz = ball.vz;
  // M5: Goleiro lê uma fração humana da curva Magnus (curvas fortes colocadas podem enganá-lo!)
  let spin = ball.spin * clamp(curveReadFactor, 0.25, 0.9);
  let topspin = ball.topspin;

  const simDt = 0.03;
  const maxSteps = 58; // ~1.74s de horizonte

  for (let i = 1; i <= maxSteps; i++) {
    const prevX = x;
    const prevY = y;
    const prevZ = z;

    const hSpeed = Math.hypot(vx, vy);
    if (hSpeed > 0.5 && Math.abs(spin) > 0.005) {
      const perpX = -vy / hSpeed;
      const perpY = vx / hSpeed;
      const airFactor = z > 0.05 ? 1.0 : 0.48;
      const magnus = spin * BALL_CONSTANTS.MAGNUS_STRENGTH * hSpeed * airFactor;
      vx += perpX * magnus * simDt;
      vy += perpY * magnus * simDt;
    }

    x += vx * simDt;
    y += vy * simDt;

    if (z > 0 || vz > 0) {
      const topspinAccel =
        z > 0.04 && hSpeed > 0.8
          ? topspin * BALL_CONSTANTS.TOPSPIN_GRAVITY * hSpeed
          : 0;
      vz -= (BALL_CONSTANTS.GRAVITY + topspinAccel) * simDt;
      z += vz * simDt;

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
    const dragFactor = Math.exp(-drag * simDt);
    vx *= dragFactor;
    vy *= dragFactor;

    const spinDecay = airborne
      ? BALL_CONSTANTS.SPIN_DECAY_AIR
      : BALL_CONSTANTS.SPIN_DECAY_GROUND;
    spin *= Math.exp(-spinDecay * simDt);

    const topspinDecay = airborne
      ? BALL_CONSTANTS.TOPSPIN_DECAY_AIR
      : BALL_CONSTANTS.TOPSPIN_DECAY_GROUND;
    topspin *= Math.exp(-topspinDecay * simDt);

    const crossed = isTop ? prevY >= targetY && y <= targetY : prevY <= targetY && y >= targetY;
    if (crossed) {
      const denom = y - prevY;
      const alpha = Math.abs(denom) > 1e-5 ? clamp((targetY - prevY) / denom, 0, 1) : 1;
      const hitX = prevX + (x - prevX) * alpha;
      const hitZ = prevZ + (z - prevZ) * alpha;
      const time = (i - 1 + alpha) * simDt;
      const speedAtLine = Math.hypot(vx, vy, vz);
      const onTarget =
        hitX >= goal.leftX - 0.85 &&
        hitX <= goal.rightX + 0.85 &&
        hitZ <= PITCH.goalHeight + 0.42;

      return { time, x: hitX, z: hitZ, speedAtLine, onTarget };
    }

    // Se a bola parou ou inverteu direção, encerra previsão
    if (isTop ? vy >= -0.12 : vy <= 0.12) break;
  }

  return null;
}

/**
 * G4: Distância da bola até a hitbox de cápsula do goleiro em mergulho
 * (segmento horizontal dos pés até as mãos estendidas na direção `diveDirX`).
 */
export function distanceToGoalkeeperHitbox(
  gk: GoalkeeperState,
  ballPos: Vec2,
  reachScale = 1.0,
): { dist: number; maxReachRadius: number; fromHands: boolean } {
  if (!gk.diving || gk.diveDirX === 0) {
    return {
      dist: distance(gk, ballPos),
      maxReachRadius: gk.reach,
      fromHands: false,
    };
  }

  const ax = gk.x - gk.diveDirX * GK_CONSTANTS.DIVE_CAPSULE_FOOT_EXTENT;
  const ay = gk.y;
  const bx = gk.x + gk.diveDirX * GK_CONSTANTS.DIVE_CAPSULE_HAND_EXTENT * reachScale;
  const by = gk.y;

  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;
  const t =
    abLenSq > 1e-6
      ? clamp(((ballPos.x - ax) * abx + (ballPos.y - ay) * aby) / abLenSq, 0, 1)
      : 0.5;

  const closestX = ax + abx * t;
  const closestY = ay + aby * t;
  const dist = Math.hypot(ballPos.x - closestX, ballPos.y - closestY);

  return {
    dist,
    maxReachRadius: GK_CONSTANTS.DIVE_CAPSULE_RADIUS,
    fromHands: t > 0.65,
  };
}

function updateGoalkeeperMoveAnim(gk: GoalkeeperState, dt: number): void {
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

function executeGoalkeeperDistribution(
  gk: GoalkeeperState,
  ball: BallState,
  context?: GoalkeeperContext,
): number {
  const isTop = gk.side === 'top';
  const outDirY = isTop ? 1 : -1;
  const allies = context?.allies ?? [];
  const opponents = context?.opponents ?? [];

  // Ponto de saída à frente do goleiro
  ball.x = gk.x;
  ball.y = gk.y + outDirY * 0.75;
  ball.z = 0.6;

  // Se for o goleiro da casa e o usuário pediu passe dentro de um alcance jogável, busca o usuário!
  if (!isTop && context?.userRequestedPass && context.userPos) {
    const userDist = distance(gk, context.userPos);
    if (userDist >= 10 && userDist <= 62) {
      const dir = normalize({
        x: context.userPos.x - ball.x,
        y: context.userPos.y - ball.y,
      });
      const speed = clamp(15 + userDist * 0.24, 17.5, 27.5);
      const loft = userDist > 22 ? clamp(4.4 + (userDist - 22) * 0.08, 4.6, 7.0) : 0.7;
      kickBall(ball, {
        direction: dir,
        speed,
        loft,
        spin: 0,
        topspin: userDist > 22 ? -0.3 : 0.05,
      });
      gk.hasBall = false;
      gk.holdTimer = 0;
      gk.saveCooldown = 0.45;
      gk.facing = Math.atan2(dir.y, dir.x);
      triggerGoalkeeperActionAnim(gk, userDist > 22 ? 'drop_kick' : 'throw', 0.36);
      return clamp(speed / 28, 0.45, 0.92);
    }
  }

  // Procura opção segura de saída curta (lateral/volante livre) antes de dar chutão
  let bestShort: Vec2 | null = null;
  let bestShortScore = -Infinity;
  let bestLong: Vec2 | null = null;
  let bestLongScore = -Infinity;

  for (const ally of allies) {
    const d = distance(gk, ally);
    if (d < 8 || d > 58) continue;

    let nearestOpp = 99;
    for (const opp of opponents) {
      const od = distance(ally, opp);
      if (od < nearestOpp) nearestOpp = od;
    }

    const forwardProgress = (ally.y - gk.y) * outDirY;
    if (forwardProgress < 4) continue;

    if (d <= 28 && nearestOpp >= 5.5) {
      const score = nearestOpp * 1.6 + forwardProgress * 0.4 - Math.abs(d - 18) * 0.25;
      if (score > bestShortScore) {
        bestShortScore = score;
        bestShort = ally;
      }
    } else if (d > 24) {
      const score = forwardProgress * 0.9 + Math.min(10, nearestOpp) * 1.1;
      if (score > bestLongScore) {
        bestLongScore = score;
        bestLong = ally;
      }
    }
  }

  const chosen = bestShort ?? bestLong ?? {
    x: clamp(PITCH.centerX + (gk.x < PITCH.centerX ? 10 : -10), 12, PITCH.width - 12),
    y: isTop ? 46 : PITCH.height - 46,
  };

  const dist = distance({ x: ball.x, y: ball.y }, chosen);
  const isLong = dist > 26;
  const dir = normalize({ x: chosen.x - ball.x, y: chosen.y - ball.y });
  const speed = isLong
    ? clamp(21.5 + dist * 0.14, 23.5, 27.8)
    : clamp(12.5 + dist * 0.32, 14.5, 21.0);
  const loft = isLong ? clamp(5.2 + dist * 0.04, 5.4, 7.2) : 0.95;

  kickBall(ball, {
    direction: dir,
    speed,
    loft,
    spin: 0,
    topspin: isLong ? -0.32 : 0.05,
  });

  gk.hasBall = false;
  gk.holdTimer = 0;
  gk.saveCooldown = 0.45;
  gk.facing = Math.atan2(dir.y, dir.x);
  triggerGoalkeeperActionAnim(gk, isLong ? 'drop_kick' : 'throw', isLong ? 0.38 : 0.34);
  return clamp(speed / 28, 0.45, 0.92);
}

function shouldActivateSweeper(
  gk: GoalkeeperState,
  ball: BallState,
  context?: GoalkeeperContext,
): Vec2 | null {
  // Nunca persegue a bola logo após uma defesa/reposição (evita loop de espalmadas)
  if (gk.saveCooldown > 0) return null;

  const isTop = gk.side === 'top';
  const goal = isTop ? PITCH.topGoal : PITCH.bottomGoal;
  const ballDistToGoal = isTop ? ball.y - goal.lineY : goal.lineY - ball.y;
  const ballSpeed = Math.hypot(ball.vx, ball.vy);

  // Caso 1: Bola livre dentro da grande área em velocidade alcançável (somente se puder encaixar/repor)
  if (
    context?.allowCatchAndDistribute === true &&
    !context?.opponentCarrierPos &&
    ballDistToGoal > 0.25 &&
    ballDistToGoal <= 14.2 &&
    Math.abs(ball.x - PITCH.centerX) <= 15.5 &&
    ballSpeed < 10.5 &&
    ball.z <= 1.8 &&
    ball.inGoal === null
  ) {
    const inSixYardBox = ballDistToGoal <= 6.2 && Math.abs(ball.x - PITCH.centerX) <= 9.5;
    const allies = context?.allies ?? [];
    const allyCloser = allies.some((a) =>
      inSixYardBox
        ? distance(a, ball) < 1.6
        : distance(a, ball) + 1.8 < distance(gk, ball),
    );
    if (!allyCloser) {
      return { x: ball.x, y: ball.y };
    }
  }

  // Caso 2: Atacante adversário dentro da grande área — abafa diretamente se perto/parado ou fecha ângulo 1v1
  const attacker = context?.opponentCarrierPos;
  if (attacker) {
    const atkDistToGoal = isTop ? attacker.y - goal.lineY : goal.lineY - attacker.y;
    const atkInBoxX = Math.abs(attacker.x - PITCH.centerX) <= 15.5;
    const distGkToBall = distance(gk, ball);

    // Se o atacante está na cara do goleiro ou dentro da zona crítica da área, vai direto tomar a bola!
    if (
      atkDistToGoal >= 0.5 &&
      atkDistToGoal <= 14.5 &&
      atkInBoxX &&
      (distGkToBall <= 8.5 || atkDistToGoal <= 9.0)
    ) {
      return {
        x: clamp(ball.x, PITCH.centerX - 15, PITCH.centerX + 15),
        y: isTop
          ? clamp(ball.y, GK_CONSTANTS.MIN_Y, GK_CONSTANTS.SWEEPER_MAX_Y)
          : clamp(
              ball.y,
              PITCH.height - GK_CONSTANTS.SWEEPER_MAX_Y,
              PITCH.height - GK_CONSTANTS.MIN_Y,
            ),
      };
    }

    if (
      atkDistToGoal > 9.0 &&
      atkDistToGoal <= 18.5 &&
      Math.abs(attacker.x - PITCH.centerX) <= 14.5
    ) {
      const allies = context?.allies ?? [];
      const defenderBetween = allies.some((a) => {
        const allyDistToGoal = isTop ? a.y - goal.lineY : goal.lineY - a.y;
        return allyDistToGoal < atkDistToGoal - 0.8 && Math.abs(a.x - attacker.x) < 6.5;
      });

      if (!defenderBetween) {
        // Fecha rapidamente na bissetriz encurtando o ângulo 1v1
        const outDirY = isTop ? 1 : -1;
        const rushDepth = clamp(atkDistToGoal * 0.68, 3.5, GK_CONSTANTS.SWEEPER_MAX_Y);
        const targetX = PITCH.centerX + (attacker.x - PITCH.centerX) * 0.65;
        const targetY = goal.lineY + outDirY * rushDepth;
        return {
          x: clamp(targetX, PITCH.centerX - 12, PITCH.centerX + 12),
          y: targetY,
        };
      }
    }
  }

  return null;
}

/**
 * M5: Detecta se um cruzamento ou bola alta está caindo dentro da pequena área alcançável
 * para o goleiro sair cortando/encaixando pelo alto (`CLAIM_CROSS`).
 */
export function findClaimableCrossPoint(
  gk: GoalkeeperState,
  ball: BallState,
): Vec2 | null {
  if (gk.saveCooldown > 0 || ball.inGoal !== null) return null;
  // Precisa ser bola aérea (cruzamento / escanteio / lançamento) e não chute foguete direto
  const horizSpeed = Math.hypot(ball.vx, ball.vy);
  if ((ball.z < 1.35 && ball.vz < 2.8) || horizSpeed > 25) return null;

  const isTop = gk.side === 'top';
  const goal = isTop ? PITCH.topGoal : PITCH.bottomGoal;

  let x = ball.x;
  let y = ball.y;
  let z = ball.z;
  let vx = ball.vx;
  let vy = ball.vy;
  let vz = ball.vz;
  const stepDt = 0.05;

  for (let i = 1; i <= 28; i++) {
    x += vx * stepDt;
    y += vy * stepDt;
    vz -= BALL_CONSTANTS.GRAVITY * stepDt;
    z += vz * stepDt;
    const drag = Math.exp(-BALL_CONSTANTS.AIR_DRAG * stepDt);
    vx *= drag;
    vy *= drag;

    if (vz <= 0 && z <= 2.35 && z >= 0.4) {
      const distGoalY = isTop ? y - goal.lineY : goal.lineY - y;
      const inClaimBox =
        distGoalY >= 1.2 &&
        distGoalY <= 7.8 &&
        Math.abs(x - PITCH.centerX) <= 10.5;
      if (!inClaimBox) continue;

      const t = i * stepDt;
      const distToPoint = Math.hypot(x - gk.x, y - gk.y);
      // Só sai para cortar se conseguir chegar antes da bola cair!
      if (distToPoint <= GK_CONSTANTS.SWEEPER_SPEED * t + 1.1) {
        return { x, y };
      }
      continue;
    }
    if (z <= 0) break;
  }

  return null;
}

/**
 * M5: Posicionamento geométrico no arco da bissetriz do gol.
 * Fecha prioritariamente o 1º pau em jogadas pela lateral da área / linha de fundo
 * sem nunca ficar atrás da bola nem cair no centro do gol em ângulos fechados.
 */
export function computeBisectorPosition(
  ballPos: Vec2,
  isTop: boolean,
): Vec2 {
  const goal = isTop ? PITCH.topGoal : PITCH.bottomGoal;
  const distFromGoalY = isTop
    ? Math.max(0.2, ballPos.y - goal.lineY)
    : Math.max(0.2, goal.lineY - ballPos.y);
  const distToGoalCenter = Math.hypot(
    ballPos.x - PITCH.centerX,
    ballPos.y - goal.lineY,
  );

  // Vetores da bola até cada trave -> bissetriz apontando da bola PARA o gol
  const leftVec = normalize({ x: goal.leftX - ballPos.x, y: goal.lineY - ballPos.y });
  const rightVec = normalize({ x: goal.rightX - ballPos.x, y: goal.lineY - ballPos.y });
  const bisector = normalize({
    x: leftVec.x + rightVec.x,
    y: leftVec.y + rightVec.y,
  });

  // Ponto onde a bissetriz cruza a linha do gol (âncora base)
  let anchorX = PITCH.centerX;
  if (Math.abs(bisector.y) > 0.08) {
    const tLine = (goal.lineY - ballPos.y) / bisector.y;
    if (tLine > 0 && tLine < 80) {
      anchorX = ballPos.x + bisector.x * tLine;
    }
  }

  // Em ângulos fechados (lateral da área perto da linha de fundo), fecha firmemente o 1º pau!
  const lateralOffset = ballPos.x - PITCH.centerX;
  const angleSeverity = clamp(
    (Math.abs(lateralOffset) - 3.6) / Math.max(4.5, distFromGoalY + 3.5),
    0,
    1,
  );
  const nearPostAnchorX =
    lateralOffset < 0 ? goal.leftX + 0.52 : goal.rightX - 0.52;
  anchorX =
    anchorX * (1 - angleSeverity * 0.65) + nearPostAnchorX * (angleSeverity * 0.65);
  anchorX = clamp(anchorX, goal.leftX + 0.42, goal.rightX - 0.42);

  // Avança ao longo do vetor (âncora -> bola) formando um arco real em frente à meta
  const outVec = normalize({
    x: ballPos.x - anchorX,
    y: ballPos.y - goal.lineY,
  });

  const advance = distToGoalCenter < 20 ? (20 - distToGoalCenter) * 0.15 : 0;
  const arcDist = clamp(
    GK_CONSTANTS.BASE_Y + advance * (1 - angleSeverity * 0.45),
    GK_CONSTANTS.MIN_Y,
    GK_CONSTANTS.MAX_Y,
  );

  const targetX = clamp(
    anchorX + outVec.x * arcDist,
    goal.leftX - 0.35,
    goal.rightX + 0.35,
  );
  const rawY = goal.lineY + outVec.y * arcDist;
  const targetY = isTop
    ? clamp(
        rawY,
        GK_CONSTANTS.MIN_Y,
        Math.min(GK_CONSTANTS.MAX_Y, Math.max(GK_CONSTANTS.MIN_Y, ballPos.y - 0.4)),
      )
    : clamp(
        rawY,
        Math.max(
          PITCH.height - GK_CONSTANTS.MAX_Y,
          Math.min(PITCH.height - GK_CONSTANTS.MIN_Y, ballPos.y + 0.4),
        ),
        PITCH.height - GK_CONSTANTS.MIN_Y,
      );

  return { x: targetX, y: targetY };
}

/**
 * IA do Goleiro 3.0 (M5):
 * - Arco/bissetriz geométrica fechando o 1º pau
 * - Split-Step pré-chute (`SET_READY`) quando o atacante arma finalização
 * - Reação humana parametrizada (`reactionDelaySec` + leitura parcial de Magnus)
 * - Solver Analítico 2.5D escolhendo `TRACK` (step & catch), `DIVE_LOW`, `DIVE_HIGH`,
 *   `SWEEPER` (1v1 abafa) e `CLAIM_CROSS` (saída aérea em cruzamentos)
 * - Impulso lateral do mergulho calibrado para a distância real até a bola
 */
export function stepGoalkeeper(
  gk: GoalkeeperState,
  ball: BallState,
  dt: number,
  context?: GoalkeeperContext,
): GoalkeeperStepResult {
  let saved = false;
  let saveKind: 'catch' | 'parry' | null = null;
  let saveIntensity = 0;
  let distributed = false;
  let distributePower = 0;

  const skill: GoalkeeperSkillProfile = {
    reactionDelaySec: context?.skill?.reactionDelaySec ?? DEFAULT_GK_SKILL.reactionDelaySec,
    curveReadFactor: context?.skill?.curveReadFactor ?? DEFAULT_GK_SKILL.curveReadFactor,
    maxDiveSpeed: context?.skill?.maxDiveSpeed ?? DEFAULT_GK_SKILL.maxDiveSpeed,
    reachScale: context?.skill?.reachScale ?? DEFAULT_GK_SKILL.reachScale,
  };

  if (gk.saveCooldown > 0) {
    gk.saveCooldown = Math.max(0, gk.saveCooldown - dt);
  }
  if (gk.actionAnimTimer > 0) {
    gk.actionAnimTimer = Math.max(0, gk.actionAnimTimer - dt);
    if (gk.actionAnimTimer <= 0) {
      gk.actionAnim = 'none';
    }
  }

  const isTop = gk.side === 'top';
  const goal = isTop ? PITCH.topGoal : PITCH.bottomGoal;
  const outDirY = isTop ? 1 : -1;

  // === MODO 0: GOLEIRO COM A BOLA ENCAIXADA NAS MÃOS (POSSE + REPOSIÇÃO VIVA) ===
  if (gk.hasBall) {
    gk.sweeperActive = false;
    gk.claimingCross = false;
    gk.setPositionReady = false;
    gk.trackingThreat = false;
    gk.shotReactionTimer = 0;
    gk.diving = false;
    gk.intentMode = 'HOLD';
    gk.holdTimer += dt;

    // Caminha calmamente para a entrada da pequena área preparando a reposição
    const readyY = isTop ? 5.2 : PITCH.height - 5.2;
    const dx = PITCH.centerX - gk.x;
    const dy = readyY - gk.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.25) {
      const spd = Math.min(2.8, dist * 3.0);
      gk.vx = (dx / dist) * spd;
      gk.vy = (dy / dist) * spd;
      gk.x += gk.vx * dt;
      gk.y += gk.vy * dt;
    } else {
      gk.vx = 0;
      gk.vy = 0;
    }
    gk.facing = isTop ? Math.PI / 2 : -Math.PI / 2;
    updateGoalkeeperMoveAnim(gk, dt);

    // Mantém a bola segura nas mãos à frente do corpo
    ball.x = gk.x + Math.cos(gk.facing) * 0.42;
    ball.y = gk.y + Math.sin(gk.facing) * 0.42;
    ball.z = 0.92;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.spin = 0;
    ball.topspin = 0;

    const holdLimit =
      !isTop && context?.userRequestedPass
        ? GK_CONSTANTS.HOLD_EARLY_ON_REQUEST
        : GK_CONSTANTS.HOLD_BEFORE_DISTRIBUTE;

    if (gk.holdTimer >= holdLimit) {
      distributePower = executeGoalkeeperDistribution(gk, ball, context);
      distributed = true;
    }

    return { saved, saveKind, saveIntensity, distributed, distributePower };
  }

  // === MODO 1: PERCEPÇÃO FÍSICA + REAÇÃO HUMANA + SOLVER DE DEFESA 2.5D ===
  // Quando a bola vem da lateral bem perto da linha de fundo, prevê na linha entre a bola e o gol
  const interceptY = isTop
    ? Math.min(gk.y, Math.max(0.45, ball.y - 0.25))
    : Math.max(gk.y, Math.min(PITCH.height - 0.45, ball.y + 0.25));
  const prediction = predictBallAtLine(ball, interceptY, isTop, skill.curveReadFactor);
  const ballHorizSpeed = Math.hypot(ball.vx, ball.vy);
  const threatOnTarget =
    prediction !== null &&
    prediction.onTarget &&
    prediction.time > 0.03 &&
    prediction.time < 1.35 &&
    ballHorizSpeed > 5.5;

  // Gerencia atraso humano de reação quando um novo chute perigoso começa!
  if (threatOnTarget) {
    if (!gk.trackingThreat) {
      gk.trackingThreat = true;
      // Split-step armado (`setPositionReady`) reduz em 25% o tempo de reação humana!
      const splitStepBonus = gk.setPositionReady ? 0.75 : 1.0;
      gk.shotReactionTimer = skill.reactionDelaySec * splitStepBonus;
    } else if (gk.shotReactionTimer > 0) {
      gk.shotReactionTimer = Math.max(0, gk.shotReactionTimer - dt);
    }
  } else {
    gk.trackingThreat = false;
    gk.shotReactionTimer = 0;
  }

  const reactedToShot = threatOnTarget && gk.shotReactionTimer <= 0;

  if (gk.diving) {
    gk.sweeperActive = false;
    gk.claimingCross = false;
    gk.setPositionReady = false;
    gk.intentMode = gk.diveHeightMode === 'high' ? 'DIVE_HIGH' : 'DIVE_LOW';
    gk.diveTimer -= dt;
    const progress =
      1 - Math.max(0, Math.min(1, gk.diveTimer / Math.max(0.01, gk.diveDuration)));
    const speedProfile =
      progress < 0.14
        ? 0.52 + (progress / 0.14) * 0.5
        : progress < 0.58
          ? 1.02
          : Math.max(0.16, 1 - (progress - 0.58) * 2.15);
    const currentDiveSpeed = gk.diveSpeed * speedProfile;

    gk.x += gk.diveDirX * currentDiveSpeed * dt;
    gk.x = clamp(
      gk.x,
      PITCH.centerX - PITCH.penaltyAreaWidth * 0.48,
      PITCH.centerX + PITCH.penaltyAreaWidth * 0.48,
    );
    gk.vx = gk.diveDirX * currentDiveSpeed;
    gk.vy = 0;
    gk.reach = GK_CONSTANTS.DIVE_REACH * skill.reachScale;

    if (gk.diveTimer <= 0) {
      gk.diving = false;
      gk.diveDirX = 0;
      gk.vx = 0;
      gk.vy = 0;
      gk.moveAnimState = 'idle';
      gk.reach = GK_CONSTANTS.BASE_REACH * skill.reachScale;
    }
  } else if (
    reactedToShot &&
    prediction &&
    // Nunca mergulha pro lado quando o chute vem em cima/no meio (<= 0.85m): permanece firme no centro!
    Math.abs(prediction.x - gk.x) > 0.85 &&
    (Math.abs(prediction.x - gk.x) > 1.12 ||
      prediction.time < 0.38 ||
      prediction.z > 1.55) &&
    prediction.time < 0.54
  ) {
    // Solver Analítico de Mergulho 2.5D: calibra impulso exato pela distância até o ponto de interceptação!
    const latDist = Math.abs(prediction.x - gk.x);
    const neededDiveSpeed = clamp(
      Math.max(0.25, latDist - 0.5) / Math.max(0.16, prediction.time),
      3.8,
      skill.maxDiveSpeed,
    );
    gk.sweeperActive = false;
    gk.claimingCross = false;
    gk.setPositionReady = false;
    gk.diving = true;
    gk.diveDuration = GK_CONSTANTS.DIVE_DURATION;
    gk.diveTimer = GK_CONSTANTS.DIVE_DURATION;
    gk.diveDirX = Math.sign(prediction.x - gk.x) || (prediction.x >= PITCH.centerX ? 1 : -1);
    gk.diveSpeed = neededDiveSpeed;
    gk.diveHeightMode = prediction.z >= 1.15 ? 'high' : 'low';
    gk.intentMode = gk.diveHeightMode === 'high' ? 'DIVE_HIGH' : 'DIVE_LOW';
    gk.reach = GK_CONSTANTS.DIVE_REACH * skill.reachScale;
  } else {
    // Avalia saída aérea em cruzamento (`CLAIM_CROSS`), saída 1v1 (`SWEEPER`), `TRACK` ou arco bissetriz (`ANGLE` / `SET_READY`)
    const crossTarget =
      !threatOnTarget && context?.allowCatchAndDistribute === true
        ? findClaimableCrossPoint(gk, ball)
        : null;
    const atkPos = context?.opponentCarrierPos ?? null;
    const atkDistToGoalLine = atkPos
      ? isTop
        ? atkPos.y - goal.lineY
        : goal.lineY - atkPos.y
      : Infinity;
    // Se o atacante está armando chute fora da pequena área (> 9m), planta os pés em Split-Step em vez de sair correndo!
    const holdForSplitStep = Boolean(context?.shooterCharging) && atkDistToGoalLine > 9.0;
    const sweeperTarget =
      !crossTarget && !threatOnTarget && !holdForSplitStep
        ? shouldActivateSweeper(gk, ball, context)
        : null;

    gk.claimingCross = crossTarget !== null;
    gk.sweeperActive = sweeperTarget !== null;

    // Split-step pré-chute somente quando o atacante está efetivamente armando/carregando a finalização
    const shouldSetPosition =
      !gk.claimingCross &&
      !gk.sweeperActive &&
      !reactedToShot &&
      Boolean(context?.shooterCharging);

    let targetX: number;
    let targetY: number;

    if (crossTarget) {
      targetX = crossTarget.x;
      targetY = crossTarget.y;
      gk.intentMode = 'CLAIM_CROSS';
      gk.setPositionReady = false;
    } else if (sweeperTarget) {
      targetX = sweeperTarget.x;
      targetY = sweeperTarget.y;
      gk.intentMode = 'SWEEPER';
      gk.setPositionReady = false;
    } else if (reactedToShot && prediction) {
      // Bola na direção do gol alcançável de pé: ajusta X com precisão para encaixar (`step_catch`)
      targetX = clamp(prediction.x, goal.leftX + 0.55, goal.rightX - 0.55);
      const bisector = computeBisectorPosition(ball, isTop);
      // Em chute alto, recua para perto da linha do gol para interceptar a bola já na descida do arco
      targetY =
        prediction.z >= 1.25
          ? isTop
            ? GK_CONSTANTS.MIN_Y + 0.35
            : PITCH.height - (GK_CONSTANTS.MIN_Y + 0.35)
          : bisector.y;
      gk.intentMode = 'TRACK';
      gk.setPositionReady = false;
    } else {
      // Posicionamento no arco da bissetriz do gol (se há chute alto em voo, não avança deixando encobrir)
      const bisector = computeBisectorPosition(ball, isTop);
      targetX = bisector.x;
      targetY =
        prediction && prediction.z >= 1.25
          ? isTop
            ? GK_CONSTANTS.MIN_Y + 0.35
            : PITCH.height - (GK_CONSTANTS.MIN_Y + 0.35)
          : bisector.y;

      const distToBisector = Math.hypot(targetX - gk.x, targetY - gk.y);
      gk.setPositionReady = shouldSetPosition && distToBisector < 1.15;
      gk.intentMode = gk.setPositionReady ? 'SET_READY' : 'ANGLE';
    }

    const dx = targetX - gk.x;
    const dy = targetY - gk.y;
    const dist = Math.hypot(dx, dy);

    // Durante o atraso humano de reação (antes de reagir ao chute) ou em Split-Step, deslocamento lateral é contido
    const waitingReaction = threatOnTarget && gk.shotReactionTimer > 0;
    const maxSpd =
      gk.sweeperActive || gk.claimingCross
        ? GK_CONSTANTS.SWEEPER_SPEED
        : waitingReaction
          ? GK_CONSTANTS.MOVE_SPEED * 0.25
          : gk.setPositionReady
            ? GK_CONSTANTS.MOVE_SPEED * 0.45
            : GK_CONSTANTS.MOVE_SPEED;

    let desiredVx = 0;
    let desiredVy = 0;
    if (dist > 0.08) {
      const desiredSpeed = Math.min(maxSpd, dist * 7.2);
      desiredVx = (dx / dist) * desiredSpeed;
      desiredVy = (dy / dist) * desiredSpeed;
    }

    const smooth = Math.min(1, 16 * dt);
    gk.vx += (desiredVx - gk.vx) * smooth;
    gk.vy += (desiredVy - gk.vy) * smooth;

    if (Math.hypot(gk.vx, gk.vy) < 0.04 && dist <= 0.08) {
      gk.vx = 0;
      gk.vy = 0;
    }

    gk.x += gk.vx * dt;
    gk.y += gk.vy * dt;

    // Limite físico fixo na grande área (zero teleporte ao sair do modo sweeper/cross)
    if (isTop) {
      gk.y = clamp(gk.y, GK_CONSTANTS.MIN_Y, PITCH.penaltyAreaDepth);
    } else {
      gk.y = clamp(
        gk.y,
        PITCH.height - PITCH.penaltyAreaDepth,
        PITCH.height - GK_CONSTANTS.MIN_Y,
      );
    }
    gk.facing = Math.atan2(ball.y - gk.y, ball.x - gk.x);
    updateGoalkeeperMoveAnim(gk, dt);
  }

  // === MODO 2: CHECAGEM DE DEFESA 2.5D COM HITBOX DE CÁPSULA & PERFIL VERTICAL ===
  const diveProgress = gk.diving
    ? 1 - clamp(gk.diveTimer / Math.max(0.01, gk.diveDuration), 0, 1)
    : 0;

  // Alcance vertical realista:
  // - Mergulho rasteiro (DIVE_LOW) não pega chute no ângulo superior!
  // - Mergulho alto (DIVE_HIGH) alcança o ângulo no pico do voo (0.15..0.72), premiando finalizações na gaveta!
  let maxHeightNow: number = GK_CONSTANTS.MAX_SAVE_HEIGHT;
  if (gk.diving) {
    if (gk.diveHeightMode === 'low') {
      maxHeightNow = diveProgress > 0.78 ? 1.15 : 1.58;
    } else {
      maxHeightNow =
        diveProgress >= 0.08 && diveProgress <= 0.85
          ? GK_CONSTANTS.MAX_SAVE_HEIGHT
          : 1.98;
    }
  } else if (gk.claimingCross) {
    // Saída aérea com braços esticados alcança cruzamentos até 2.55m!
    maxHeightNow = 2.55;
  }

  if (
    gk.saveCooldown <= 0 &&
    ball.inGoal === null &&
    ball.z <= maxHeightNow
  ) {
    const hitbox = distanceToGoalkeeperHitbox(gk, ball, skill.reachScale);
    const scaledReach = hitbox.maxReachRadius * skill.reachScale;
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    const movingTowardGoal = isTop ? ball.vy < 0 : ball.vy > 0;
    const withinReach = hitbox.dist <= scaledReach + ball.radius;
    const insidePenaltyArea =
      Math.abs(gk.x - PITCH.centerX) <= PITCH.penaltyAreaWidth * 0.5 &&
      (isTop ? gk.y <= PITCH.penaltyAreaDepth : gk.y >= PITCH.height - PITCH.penaltyAreaDepth);

    const canEngageBall =
      ballSpeed > 2.2 || movingTowardGoal || insidePenaltyArea;

    if (withinReach && canEngageBall) {
      const allowCatch = context?.allowCatchAndDistribute === true;
      const sweeperPickup = (gk.sweeperActive || gk.claimingCross) && ballSpeed < 13.5;
      const canCatchCleanly =
        allowCatch &&
        insidePenaltyArea &&
        ball.z <= (gk.claimingCross ? 2.55 : GK_CONSTANTS.CATCH_MAX_HEIGHT) &&
        (sweeperPickup ||
          (!hitbox.fromHands &&
            ballSpeed < GK_CONSTANTS.CATCH_MAX_SPEED &&
            (!gk.diving || ballSpeed < 16.0)));

      if (canCatchCleanly) {
        // Encaixe seguro: goleiro segura a bola para reposição viva!
        const wasSweeper = gk.sweeperActive;
        gk.hasBall = true;
        gk.holdTimer = 0;
        gk.diving = false;
        gk.sweeperActive = false;
        gk.claimingCross = false;
        gk.setPositionReady = false;
        gk.trackingThreat = false;
        gk.shotReactionTimer = 0;
        gk.diveDirX = 0;
        gk.vx = 0;
        gk.vy = 0;
        gk.intentMode = 'HOLD';
        gk.reach = GK_CONSTANTS.BASE_REACH * skill.reachScale;
        triggerGoalkeeperActionAnim(gk, wasSweeper ? 'smother' : 'catch', 0.36);
        ball.vx = 0;
        ball.vy = 0;
        ball.vz = 0;
        ball.spin = 0;
        ball.topspin = 0;
        ball.z = 0.92;
        saved = true;
        saveKind = 'catch';
        saveIntensity = clamp(ballSpeed / 22, 0.25, 0.75);
      } else {
        // Espalmada lateral consciente: desvia para longe do corredor central!
        const sideDir =
          gk.diving && gk.diveDirX !== 0
            ? gk.diveDirX
            : ball.x >= PITCH.centerX
              ? 1
              : -1;
        const reboundSpeed = clamp(ballSpeed * 0.48, 7.5, 16.5);

        ball.vx = sideDir * reboundSpeed * 0.84 + ball.vx * 0.14;
        ball.vy = outDirY * Math.max(4.8, reboundSpeed * 0.56);
        ball.vz = clamp(ball.vz * 0.38 + 2.0, 1.6, 4.2);
        ball.spin *= -0.25;
        ball.topspin *= 0.25;
        ball.x = gk.x + sideDir * (GK_CONSTANTS.BASE_REACH + ball.radius + 0.12);
        ball.y = gk.y + outDirY * (GK_CONSTANTS.BASE_REACH + ball.radius + 0.15);

        gk.saveCooldown = 0.55;
        gk.trackingThreat = false;
        gk.shotReactionTimer = 0;
        saved = true;
        saveKind = 'parry';
        saveIntensity = clamp(ballSpeed / 26, 0.25, 1.0);
      }
    }
  }

  return { saved, saveKind, saveIntensity, distributed, distributePower };
}

/**
 * Regra 12 FIFA: enquanto o goleiro está com a bola segura nas mãos (`gk.hasBall`),
 * nenhum atacante adversário pode invadir seu espaço imediato para chutar ou obstruir a reposição.
 */
export function enforceGoalkeeperPossessionBubble(
  gk: GoalkeeperState,
  attacker: { x: number; y: number; vx: number; vy: number },
): void {
  if (!gk.hasBall) return;
  const dx = attacker.x - gk.x;
  const dy = attacker.y - gk.y;
  const dist = Math.hypot(dx, dy);
  const minDist = GK_CONSTANTS.POSSESSION_BUBBLE_RADIUS;

  if (dist < minDist) {
    const outY = gk.side === 'top' ? 1 : -1;
    const nx = dist > 0.001 ? dx / dist : 0;
    const ny = dist > 0.001 ? dy / dist : outY;
    attacker.x = clamp(gk.x + nx * minDist, 1.5, PITCH.width - 1.5);
    attacker.y = clamp(gk.y + ny * minDist, 1.5, PITCH.height - 1.5);

    // Zera componente de velocidade que aponta para dentro do goleiro
    const inwardVel = attacker.vx * nx + attacker.vy * ny;
    if (inwardVel < 0) {
      attacker.vx -= inwardVel * nx;
      attacker.vy -= inwardVel * ny;
    }
  }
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
