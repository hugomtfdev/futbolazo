import { PITCH } from '@/engine/match/pitch';
import { type BallState, kickBall, type KickParams } from '@/engine/physics/ball';
import {
  classifyGait,
  rotateAngleToward,
  type LocomotionGait,
} from '@/engine/physics/locomotion';
import { distance, normalize, type Vec2 } from '@/engine/physics/vector2';
import {
  angleToDir8,
  angleToDir8Hysteresis,
  type Direction8,
} from '@/engine/renderer/animator';

export { rotateAngleToward };

export type ShotStyle = 'low' | 'normal' | 'finesse' | 'chip';

export interface PlayerSkillAttributes {
  pace: number;
  curve: number;
  passing: number;
  shooting: number;
  dribbling: number;
}

export const DEFAULT_PLAYER_SKILLS: PlayerSkillAttributes = {
  pace: 65,
  curve: 65,
  passing: 65,
  shooting: 65,
  dribbling: 65,
};

/** Atributos maximizados (99) usados exclusivamente no modo de teste da Arena de Treino */
export const MAXED_TEST_PLAYER_SKILLS: PlayerSkillAttributes = {
  pace: 99,
  curve: 99,
  passing: 99,
  shooting: 99,
  dribbling: 99,
};

/**
 * Ponto de impacto clicado na bola 2D (Faltas / Pênaltis):
 * - `x`: -1 (esquerda da bola -> curva p/ direita) .. +1 (direita da bola -> curva p/ esquerda)
 * - `y`: -1 (parte superior -> chute rasteiro/topspin) .. +1 (parte inferior -> chute alto/por cima da barreira)
 */
export interface BallImpactPoint {
  x: number;
  y: number;
}

export interface PassAssistCandidate {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface PassAssistTarget {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  leadX: number;
  leadY: number;
  dist: number;
}

export interface BufferedKickAction {
  kind: 'shot' | 'pass' | 'lob_pass';
  chargeRatio: number;
  shotStyle: ShotStyle;
  aimWorld: Vec2;
  curveSetting: number;
  timer: number;
}

export interface PlayerInput {
  moveX: number; // -1..1
  moveY: number; // -1..1
  sprint: boolean;
  aimWorld: Vec2;
  chargingShot: boolean;
  releaseShot: boolean;
  quickPass: boolean;
  curveSetting: number; // -1..1
  /** Estilo de finalização selecionado (rasteiro, normal ou cavadinha) */
  shotStyle?: ShotStyle;
  /** Ponto de impacto clicado na bola 2D (Faltas / Pênaltis) */
  ballImpact?: BallImpactPoint | null;
  /** Carregamento progressivo de passe (Botão Direito segurado) */
  chargingPass?: boolean;
  /** Soltura do passe carregado */
  releasePass?: boolean;
  /** Enfiada / lançamento por cima (tecla X) */
  lobPass?: boolean;
  /** Adiantada / drible rápido (Espaço com a bola) */
  knockOn?: boolean;
  /** Finta / corte seco rápido (tecla V ou Espaço ao cortar direção em movimento) */
  skillCut?: boolean;
  /** Bote defensivo com impulso físico (Botão Direito sem a bola) */
  tackleLunge?: boolean;
  /** Força carrinho deslizante (Shift + Botão Direito sem a bola) */
  slideTackle?: boolean;
  /** Companheiro selecionado pela assistência direcional de passe */
  passAssistTarget?: PassAssistTarget | null;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number; // radianos
  facingDir8: Direction8;
  gait: LocomotionGait;
  radius: number;
  stamina: number; // 0..100
  hasBall: boolean;
  /** Proteção corporal ativa de costas para o marcador */
  isShielding: boolean;
  kickCooldown: number;
  kickAnimTimer: number;
  kickAnimKind: 'shot' | 'pass' | 'throw_in';
  chargeTime: number; // segundos segurando o chute (0..MAX_CHARGE_TIME)
  isCharging: boolean;
  /** Carregamento progressivo do passe */
  passChargeTime: number;
  isChargingPass: boolean;
  /** Ação em buffer (input buffering para chute/passe de primeira e cabeceio) */
  bufferedAction: BufferedKickAction | null;
  stridePhase: number;
  jerseyNumber: number;
  /** Temporizador entre toques naturais de condução (dribble rhythm) */
  dribbleTouchTimer: number;
  /** Janela de amortecimento do primeiro toque ao dominar bola rápida/alta */
  firstTouchTimer: number;
  /** Cooldown da adiantada de drible (knock-on) */
  knockOnCooldown: number;
  /** Janela ativa da finta / corte seco (quebra inércia do marcador em jockey) */
  feintTimer: number;
  feintCooldown: number;
  /** Temporizador ativo do bote defensivo físico (standing vs slide tackle) */
  tackleTimer: number;
  tackleKind: 'stand' | 'slide';
  tackleRecoverTimer: number;
  tackleCooldown: number;
  tackleDirX: number;
  tackleDirY: number;
  /** Temporizador do salto de cabeceio (elevação visual + física aérea) */
  headerJumpTimer: number;
  /** Atributos do atleta (1..99) usados para escalar força, curva colocada, velocidade e passe */
  skills: PlayerSkillAttributes;
}

export const PLAYER_CONSTANTS = {
  RADIUS: 0.48,
  BASE_SPEED: 5.5, // m/s (corrida controlada — ritmo arcade cadenciado)
  SPRINT_SPEED: 7.4, // m/s (arrancada explosiva)
  SHIELD_SPEED: 3.6, // m/s (proteção de corpo firme com a bola)
  DRIBBLE_SPEED_FACTOR: 0.92,
  ACCELERATION: 21,
  DECELERATION: 17,
  TURN_RATE_FREE: 18.0, // rad/s sem bola
  TURN_RATE_DRIBBLE: 13.0, // rad/s conduzindo
  TURN_RATE_SPRINT_DRIBBLE: 9.6, // rad/s conduzindo em sprint
  TURN_RATE_AIM: 17.0, // rad/s virando para a mira
  STAMINA_DRAIN_PER_SEC: 22,
  STAMINA_REGEN_PER_SEC: 15,
  CONTROL_DISTANCE: 1.05,
  MAX_CONTROL_HEIGHT: 1.25,
  HEADER_MIN_HEIGHT: 1.15,
  HEADER_MAX_HEIGHT: 2.55,
  HEADER_RANGE: 1.72,
  DRIBBLE_OFFSET: 0.66,
  DRIBBLE_SPRINT_OFFSET: 1.02,
  DRIBBLE_TOUCH_INTERVAL_WALK: 0.17,
  DRIBBLE_TOUCH_INTERVAL_SPRINT: 0.22,
  FIRST_TOUCH_SPEED_THRESHOLD: 6.5,
  HARD_FIRST_TOUCH_REBOUND_SPEED: 22.0,
  MAX_CHARGE_TIME: 0.48, // tempo ágil estilo FIFA/PES para 100% da força do chute
  MAX_PASS_CHARGE_TIME: 0.38, // tempo ágil para 100% da força do passe
  INPUT_BUFFER_WINDOW: 0.35, // segundos de input buffering para chute/passe de primeira
  PRE_CHARGE_BALL_RANGE: 5.0, // distância máxima da bola para já iniciar carregamento antes dela chegar
  MIN_SHOT_SPEED: 12.5,
  MAX_SHOT_SPEED: 28.5,
  MIN_PASS_SPEED: 11.5,
  MAX_PASS_SPEED: 23.5,
  PASS_SPEED: 15.5,
  KNOCK_ON_BALL_SPEED: 10.2,
  KNOCK_ON_STAMINA_COST: 10,
  KNOCK_ON_COOLDOWN: 0.55,
  FEINT_DURATION: 0.32,
  FEINT_COOLDOWN: 0.52,
  FEINT_STAMINA_COST: 8,
  FEINT_BURST_SPEED: 7.2,
  TACKLE_LUNGE_SPEED: 9.4,
  TACKLE_DURATION: 0.22,
  TACKLE_COOLDOWN: 0.5,
  TACKLE_STAMINA_COST: 9,
  SLIDE_TACKLE_SPEED: 10.8,
  SLIDE_TACKLE_DURATION: 0.38,
  SLIDE_TACKLE_RECOVER: 0.22,
  SLIDE_TACKLE_COOLDOWN: 0.85,
  SLIDE_TACKLE_STAMINA_COST: 16,
};

export function createPlayer(x = PITCH.centerX, y = PITCH.centerY): PlayerState {
  const initialFacing = -Math.PI / 2;
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    facing: initialFacing,
    facingDir8: angleToDir8(initialFacing),
    gait: 'idle',
    radius: PLAYER_CONSTANTS.RADIUS,
    stamina: 100,
    hasBall: false,
    isShielding: false,
    kickCooldown: 0,
    kickAnimTimer: 0,
    kickAnimKind: 'shot',
    chargeTime: 0,
    isCharging: false,
    passChargeTime: 0,
    isChargingPass: false,
    bufferedAction: null,
    stridePhase: 0,
    jerseyNumber: 10,
    dribbleTouchTimer: 0,
    firstTouchTimer: 0,
    knockOnCooldown: 0,
    feintTimer: 0,
    feintCooldown: 0,
    tackleTimer: 0,
    tackleKind: 'stand',
    tackleRecoverTimer: 0,
    tackleCooldown: 0,
    tackleDirX: 0,
    tackleDirY: -1,
    headerJumpTimer: 0,
    skills: { ...DEFAULT_PLAYER_SKILLS },
  };
}

/**
 * Seleciona o melhor companheiro no cone da mira para assistência direcional de passe.
 */
export function findAssistedPassTarget(
  origin: Vec2,
  aimWorld: Vec2,
  candidates: readonly PassAssistCandidate[],
  chargeRatio = 0.35,
): PassAssistTarget | null {
  const aimDx = aimWorld.x - origin.x;
  const aimDy = aimWorld.y - origin.y;
  const aimLen = Math.hypot(aimDx, aimDy);
  if (aimLen < 0.4 || candidates.length === 0) return null;

  const aimDirX = aimDx / aimLen;
  const aimDirY = aimDy / aimLen;
  // Cone de ~33° (cos(33°) ≈ 0.84) para assistência precisa e natural
  const minCos = 0.84;
  const preferredDist = 10 + Math.max(0, Math.min(1, chargeRatio)) * 28;

  let best: PassAssistTarget | null = null;
  let bestScore = -Infinity;

  for (const c of candidates) {
    const dx = c.x - origin.x;
    const dy = c.y - origin.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 3.2 || dist > 52) continue;

    const dirX = dx / dist;
    const dirY = dy / dist;
    const cosAngle = dirX * aimDirX + dirY * aimDirY;
    if (cosAngle < minCos) continue;

    // Quanto mais alinhado com a mira e próximo da distância desejada pelo carregamento, maior o score
    const angleScore = (cosAngle - minCos) / (1 - minCos); // 0..1
    const distMatch = 1 - Math.min(1, Math.abs(dist - preferredDist) / 28);
    const cursorProximity = 1 - Math.min(1, distance(c, aimWorld) / 24);
    const score = angleScore * 2.5 + distMatch * 0.8 + cursorProximity * 0.7;

    if (score > bestScore) {
      bestScore = score;
      // Velocidade física real do passe (compensando arrasto da grama) para lead preciso
      const estSpeed = Math.max(16.5, Math.min(31.5, 11.5 + dist * 0.78));
      const travelTime = Math.min(0.88, dist / estSpeed);
      const leadX = Math.max(2.0, Math.min(PITCH.width - 2.0, c.x + c.vx * travelTime * 0.68));
      const leadY = Math.max(2.0, Math.min(PITCH.height - 2.0, c.y + c.vy * travelTime * 0.68));
      best = {
        id: c.id,
        x: c.x,
        y: c.y,
        vx: c.vx,
        vy: c.vy,
        leadX,
        leadY,
        dist,
      };
    }
  }

  return best;
}

export function buildShotParams(
  player: PlayerState,
  aimWorld: Vec2,
  chargeRatio: number,
  curveSetting: number,
  shotStyle: ShotStyle = 'normal',
  ballImpact?: BallImpactPoint | null,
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

  const shootingNorm = Math.max(0, Math.min(1, (player.skills?.shooting ?? 65) / 99));
  const curveNorm = Math.max(0.28, Math.min(1.15, ((player.skills?.curve ?? 65) - 25) / 65));
  const shotPowerMult = 0.9 + shootingNorm * 0.2;

  const baseSpeed =
    (PLAYER_CONSTANTS.MIN_SHOT_SPEED +
      (PLAYER_CONSTANTS.MAX_SHOT_SPEED - PLAYER_CONSTANTS.MIN_SHOT_SPEED) * clampedCharge) *
    shotPowerMult;

  // Se o usuário clicou no Seletor Interativo da Bola (Faltas/Pênaltis), o ponto (x, y) define altura, topspin e curva!
  if (ballImpact) {
    const ix = Math.max(-1, Math.min(1, ballImpact.x));
    const iy = Math.max(-1, Math.min(1, ballImpact.y));
    const heightNorm = (iy + 1) * 0.5; // 0..1
    const loft = 0.35 + Math.pow(heightNorm, 1.15) * (4.6 + clampedCharge * 4.4);
    const spin = -ix * (0.7 + clampedCharge * 0.48) * Math.max(0.72, curveNorm);
    const topspin = -iy * 0.65;
    const speedFactor = 1.04 - heightNorm * 0.2;
    return {
      direction: safeDir,
      speed: Math.max(12, Math.min(31.5, baseSpeed * speedFactor)),
      loft,
      spin,
      topspin,
    };
  }

  if (shotStyle === 'finesse') {
    // Chute Colocado (FIFA/PES): curva automática em direção ao canto oposto do gol escalada pela Categoria/Curva
    let autoSign: number;
    if (Math.abs(curveSetting) > 0.08) {
      autoSign = Math.sign(curveSetting);
    } else if (player.x < PITCH.centerX - 1.5) {
      autoSign = 1; // da esquerda, chapada fechando para a direita (2º pau)
    } else if (player.x > PITCH.centerX + 1.5) {
      autoSign = -1; // da direita, chapada fechando para a esquerda (2º pau)
    } else {
      autoSign = aimWorld.x >= player.x ? 1 : -1;
    }
    const finesseSpin = autoSign * (0.48 + clampedCharge * 0.44) * curveNorm;
    const finesseLoft = 1.15 + Math.pow(clampedCharge, 1.3) * 4.8;
    return {
      direction: safeDir,
      speed: Math.max(12, Math.min(28.5, baseSpeed * 0.91)),
      loft: finesseLoft,
      spin: finesseSpin,
      topspin: 0.24,
    };
  }

  if (shotStyle === 'low') {
    // Chute rasteiro / chapa seca: veloz no chão, quase sem subir, leve topspin para manter baixa
    return {
      direction: safeDir,
      speed: Math.min(31, baseSpeed * 1.04),
      loft: 0.14 + clampedCharge * 0.48,
      spin: curveSetting * (0.45 + clampedCharge * 0.35),
      topspin: 0.42,
    };
  }

  if (shotStyle === 'chip') {
    // Cavadinha (por cobertura): velocidade horizontal moderada, arco alto e backspin forte para frear no quique
    return {
      direction: safeDir,
      speed: Math.max(9.5, baseSpeed * 0.56),
      loft: 5.5 + clampedCharge * 3.6,
      spin: curveSetting * 0.35,
      topspin: -0.78,
    };
  }

  // Chute Normal (peito do pé): toque rápido sai rasteiro; segurado sobe progressivamente com topspin natural
  const loft = clampedCharge < 0.28 ? 0.45 : 1.2 + Math.pow(clampedCharge, 1.55) * 6.8;
  const spin = curveSetting * (0.5 + clampedCharge * 0.4);
  const topspin = clampedCharge > 0.45 ? (clampedCharge - 0.45) * 0.62 : 0.1;

  return {
    direction: safeDir,
    speed: Math.min(31.5, baseSpeed),
    loft,
    spin,
    topspin,
  };
}

export function buildPassParams(
  player: PlayerState,
  aimWorld: Vec2,
  curveSetting: number,
  chargeRatio = 0.35,
  assistTarget: PassAssistTarget | null = null,
): KickParams {
  const clampedCharge = Math.max(0.05, Math.min(1, chargeRatio));
  const manualDir = normalize({
    x: aimWorld.x - player.x,
    y: aimWorld.y - player.y,
  });

  let finalDir =
    manualDir.x === 0 && manualDir.y === 0
      ? { x: Math.cos(player.facing), y: Math.sin(player.facing) }
      : manualDir;

  const passingNorm = Math.max(0, Math.min(1, (player.skills?.passing ?? 65) / 99));
  const passPowerMult = 0.94 + passingNorm * 0.12;

  const chargedSpeed =
    (PLAYER_CONSTANTS.MIN_PASS_SPEED +
      (PLAYER_CONSTANTS.MAX_PASS_SPEED - PLAYER_CONSTANTS.MIN_PASS_SPEED) * clampedCharge) *
    passPowerMult;
  let speed = chargedSpeed;
  // Passe carregado acima de 62% eleva naturalmente para lançamentos/inversões pelo alto!
  let loft = clampedCharge >= 0.62 ? 1.6 + (clampedCharge - 0.62) * 8.2 : 0.14;

  if (assistTarget) {
    const assistDir = normalize({
      x: assistTarget.leadX - player.x,
      y: assistTarget.leadY - player.y,
    });
    finalDir = normalize({
      x: assistDir.x * 0.84 + finalDir.x * 0.16,
      y: assistDir.y * 0.84 + finalDir.y * 0.16,
    });
    // Recalibrado para GROUND_DRAG = 0.78: bola rola natural sem sair feito foguete
    const desiredArrival = 4.4 + clampedCharge * 2.4;
    const physicalIdeal = Math.max(
      PLAYER_CONSTANTS.MIN_PASS_SPEED,
      Math.min(PLAYER_CONSTANTS.MAX_PASS_SPEED, desiredArrival + assistTarget.dist * 0.82),
    );
    speed = Math.max(
      Math.min(PLAYER_CONSTANTS.MAX_PASS_SPEED, physicalIdeal * 0.9),
      chargedSpeed * 0.55 + physicalIdeal * 0.45,
    );
    if (assistTarget.dist >= 22 && clampedCharge >= 0.48) {
      loft = Math.max(loft, Math.min(5.6, 2.0 + (assistTarget.dist - 20) * 0.15));
    }
  }

  return {
    direction: finalDir,
    speed: Math.min(PLAYER_CONSTANTS.MAX_PASS_SPEED + 1.5, speed),
    loft,
    spin: curveSetting * 0.28,
    topspin: loft > 1.5 ? -0.18 : 0.08,
  };
}

export function buildLobPassParams(
  player: PlayerState,
  aimWorld: Vec2,
  curveSetting: number,
  assistTarget: PassAssistTarget | null = null,
): KickParams {
  const targetPoint = assistTarget
    ? { x: assistTarget.leadX, y: assistTarget.leadY }
    : aimWorld;
  const dist = Math.max(8, Math.min(48, distance(player, targetPoint)));
  const dir = normalize({
    x: targetPoint.x - player.x,
    y: targetPoint.y - player.y,
  });
  const safeDir =
    dir.x === 0 && dir.y === 0
      ? { x: Math.cos(player.facing), y: Math.sin(player.facing) }
      : dir;

  // Lançamento alto natural e dominável (cobre 15m..45m com arco limpo)
  const speed = Math.max(13.5, Math.min(23.5, 10.5 + dist * 0.34));
  const loft = Math.max(5.2, Math.min(8.4, 4.6 + dist * 0.1));

  return {
    direction: safeDir,
    speed,
    loft,
    spin: curveSetting * 0.35,
    topspin: -0.32,
  };
}

export function buildHeaderParams(
  player: PlayerState,
  aimWorld: Vec2,
  chargeRatio: number,
): KickParams {
  const clampedCharge = Math.max(0.15, Math.min(1, chargeRatio));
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
    speed: 15.5 + clampedCharge * 10.5,
    // Cabeceio firme tende a ir direcionado para o chão/ângulo sem isolar
    loft: 0.35 + clampedCharge * 1.45,
    spin: 0,
    topspin: 0.55,
  };
}

export interface PlayerStepResult {
  kicked: boolean;
  kickKind: 'shot' | 'pass' | 'lob_pass' | 'header' | null;
  kickPower: number; // 0..1
  /** True quando o jogador acabou de amortecer uma bola rápida/alta no primeiro toque */
  firstTouch: boolean;
  /** True quando executou uma adiantada/drible rápido (Espaço com a bola) */
  knockedOn: boolean;
  /** True quando executou uma finta / corte seco rápido */
  feinted: boolean;
  /** True no frame em que iniciou um bote defensivo físico ou carrinho */
  tackleStarted: boolean;
  tackleKind: 'stand' | 'slide' | null;
}

export function stepPlayer(
  player: PlayerState,
  ball: BallState,
  input: PlayerInput,
  dt: number,
  blockBallControl = false,
): PlayerStepResult {
  let kicked = false;
  let kickKind: 'shot' | 'pass' | 'lob_pass' | 'header' | null = null;
  let kickPower = 0;
  let firstTouch = false;
  let knockedOn = false;
  let feinted = false;
  let tackleStarted = false;
  let tackleKind: 'stand' | 'slide' | null = null;

  const shotStyle: ShotStyle = input.shotStyle ?? 'normal';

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
  if (player.knockOnCooldown > 0) {
    player.knockOnCooldown = Math.max(0, player.knockOnCooldown - dt);
  }
  if (player.feintTimer > 0) {
    player.feintTimer = Math.max(0, player.feintTimer - dt);
  }
  if (player.feintCooldown > 0) {
    player.feintCooldown = Math.max(0, player.feintCooldown - dt);
  }
  if (player.tackleCooldown > 0) {
    player.tackleCooldown = Math.max(0, player.tackleCooldown - dt);
  }
  if (player.tackleTimer > 0) {
    player.tackleTimer = Math.max(0, player.tackleTimer - dt);
    if (player.tackleTimer <= 0 && player.tackleKind === 'slide') {
      player.tackleRecoverTimer = PLAYER_CONSTANTS.SLIDE_TACKLE_RECOVER;
    }
  }
  if (player.tackleRecoverTimer > 0) {
    player.tackleRecoverTimer = Math.max(0, player.tackleRecoverTimer - dt);
  }
  if (player.headerJumpTimer > 0) {
    player.headerJumpTimer = Math.max(0, player.headerJumpTimer - dt);
  }
  if (player.bufferedAction) {
    player.bufferedAction.timer -= dt;
    if (player.bufferedAction.timer <= 0) {
      player.bufferedAction = null;
    }
  }

  // 1. Movimentação suave + Sprint / Stamina + Proteção Corporal + Bote em Pé vs Carrinho
  const moveDir = normalize({ x: input.moveX, y: input.moveY });
  const isMoving = moveDir.x !== 0 || moveDir.y !== 0;
  const prevSpeed = Math.hypot(player.vx, player.vy);

  // Inicia bote em pé (standing tackle) ou carrinho deslizante (slide tackle com Shift)
  const wantsTackle = Boolean(input.tackleLunge || input.slideTackle);
  if (
    wantsTackle &&
    !player.hasBall &&
    player.tackleTimer <= 0 &&
    player.tackleRecoverTimer <= 0 &&
    player.tackleCooldown <= 0 &&
    player.stamina >= 6
  ) {
    const useSlide =
      Boolean(input.slideTackle) || (input.sprint && prevSpeed > 4.2);
    const lungeTargetDir = isMoving
      ? moveDir
      : normalize({ x: ball.x - player.x, y: ball.y - player.y });
    const safeLunge =
      lungeTargetDir.x === 0 && lungeTargetDir.y === 0
        ? { x: Math.cos(player.facing), y: Math.sin(player.facing) }
        : lungeTargetDir;

    player.tackleDirX = safeLunge.x;
    player.tackleDirY = safeLunge.y;
    player.tackleKind = useSlide ? 'slide' : 'stand';
    player.tackleTimer = useSlide
      ? PLAYER_CONSTANTS.SLIDE_TACKLE_DURATION
      : PLAYER_CONSTANTS.TACKLE_DURATION;
    player.tackleCooldown = useSlide
      ? PLAYER_CONSTANTS.SLIDE_TACKLE_COOLDOWN
      : PLAYER_CONSTANTS.TACKLE_COOLDOWN;
    player.kickAnimTimer = player.tackleTimer;
    player.stamina = Math.max(
      0,
      player.stamina -
        (useSlide
          ? PLAYER_CONSTANTS.SLIDE_TACKLE_STAMINA_COST
          : PLAYER_CONSTANTS.TACKLE_STAMINA_COST),
    );
    player.facing = Math.atan2(safeLunge.y, safeLunge.x);
    player.facingDir8 = angleToDir8Hysteresis(player.facing, player.facingDir8);
    const launchSpeed = useSlide
      ? PLAYER_CONSTANTS.SLIDE_TACKLE_SPEED
      : PLAYER_CONSTANTS.TACKLE_LUNGE_SPEED;
    player.vx = safeLunge.x * launchSpeed;
    player.vy = safeLunge.y * launchSpeed;
    tackleStarted = true;
    tackleKind = player.tackleKind;
  }

  const isLunging = player.tackleTimer > 0;
  const isRecoveringSlide = !isLunging && player.tackleRecoverTimer > 0;
  player.isShielding = false;

  const canSprint =
    !isLunging &&
    !isRecoveringSlide &&
    input.sprint &&
    isMoving &&
    player.stamina > 2;

  if (canSprint) {
    player.stamina = Math.max(0, player.stamina - PLAYER_CONSTANTS.STAMINA_DRAIN_PER_SEC * dt);
  } else if (!isLunging) {
    const regenRate = isMoving
      ? PLAYER_CONSTANTS.STAMINA_REGEN_PER_SEC * 0.55
      : PLAYER_CONSTANTS.STAMINA_REGEN_PER_SEC;
    player.stamina = Math.min(100, player.stamina + regenRate * dt);
  }

  if (isLunging) {
    const totalDur =
      player.tackleKind === 'slide'
        ? PLAYER_CONSTANTS.SLIDE_TACKLE_DURATION
        : PLAYER_CONSTANTS.TACKLE_DURATION;
    const baseSpd =
      player.tackleKind === 'slide'
        ? PLAYER_CONSTANTS.SLIDE_TACKLE_SPEED
        : PLAYER_CONSTANTS.TACKLE_LUNGE_SPEED;
    const progress = 1 - player.tackleTimer / Math.max(0.01, totalDur);
    const speedFactor =
      player.tackleKind === 'slide'
        ? progress < 0.45
          ? 1.0
          : Math.max(0.18, 1 - (progress - 0.45) * 1.45)
        : progress < 0.55
          ? 1.0
          : Math.max(0.32, 1 - (progress - 0.55) * 1.6);
    player.vx = player.tackleDirX * baseSpd * speedFactor;
    player.vy = player.tackleDirY * baseSpd * speedFactor;
  } else if (isRecoveringSlide) {
    // Breve desaceleração levantando do carrinho
    const drag = Math.exp(-10 * dt);
    player.vx *= drag;
    player.vy *= drag;
  } else {
    const paceNorm = Math.max(0, Math.min(1, (player.skills?.pace ?? 65) / 99));
    const dribbleNorm = Math.max(0, Math.min(1, (player.skills?.dribbling ?? 65) / 99));
    const paceMult = 0.94 + paceNorm * 0.12;
    const dribbleFactor = 0.88 + dribbleNorm * 0.08;
    const baseMax =
      (canSprint ? PLAYER_CONSTANTS.SPRINT_SPEED : PLAYER_CONSTANTS.BASE_SPEED) *
      paceMult;
    let maxSpeed = player.hasBall ? baseMax * dribbleFactor : baseMax;

    // Leve desaceleração natural ao cortar bruscamente de direção enquanto corre
    if (isMoving && prevSpeed > 2.2 && player.feintTimer <= 0) {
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
  }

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
  if (currentSpeed > 0.3 && !isLunging && !isRecoveringSlide) {
    player.stridePhase += currentSpeed * dt * 2.1;
  }

  // Orientação com inércia angular realista + histerese direcional
  if (!isLunging) {
    let targetFacing = player.facing;
    let turnRate = PLAYER_CONSTANTS.TURN_RATE_FREE;
    if (input.chargingShot || input.chargingPass) {
      const aimDx = input.aimWorld.x - player.x;
      const aimDy = input.aimWorld.y - player.y;
      if (Math.hypot(aimDx, aimDy) > 0.2) {
        targetFacing = Math.atan2(aimDy, aimDx);
        turnRate = PLAYER_CONSTANTS.TURN_RATE_AIM;
      }
    } else if (player.hasBall) {
      const dribbleNorm = Math.max(0, Math.min(1, (player.skills?.dribbling ?? 65) / 99));
      const dribbleTurnMult = 0.88 + dribbleNorm * 0.24;
      if (isMoving) {
        targetFacing = Math.atan2(moveDir.y, moveDir.x);
        turnRate =
          (canSprint
            ? PLAYER_CONSTANTS.TURN_RATE_SPRINT_DRIBBLE
            : PLAYER_CONSTANTS.TURN_RATE_DRIBBLE) * dribbleTurnMult;
      } else {
        const aimDx = input.aimWorld.x - player.x;
        const aimDy = input.aimWorld.y - player.y;
        if (Math.hypot(aimDx, aimDy) > 0.2) {
          targetFacing = Math.atan2(aimDy, aimDx);
          turnRate = PLAYER_CONSTANTS.TURN_RATE_DRIBBLE * dribbleTurnMult;
        }
      }
    } else if (currentSpeed > 0.4) {
      targetFacing = Math.atan2(player.vy, player.vx);
      turnRate = PLAYER_CONSTANTS.TURN_RATE_FREE;
    }

    player.facing = rotateAngleToward(player.facing, targetFacing, turnRate * dt);
    player.facingDir8 = angleToDir8Hysteresis(player.facing, player.facingDir8);
  }

  player.gait = classifyGait(
    currentSpeed,
    PLAYER_CONSTANTS.BASE_SPEED,
    player.isShielding,
    isLunging && player.tackleKind === 'slide',
  );

  // 2. Domínio, Primeiro Toque Real (First Touch) e Condução Dinâmica
  const wasHavingBall = player.hasBall;
  const distToBall = distance(player, ball);
  if (blockBallControl || isLunging) {
    player.hasBall = false;
    player.firstTouchTimer = 0;
    if (blockBallControl) {
      player.isCharging = false;
      player.chargeTime = 0;
      player.isChargingPass = false;
      player.passChargeTime = 0;
      player.bufferedAction = null;
    }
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

  // Finta / Corte Seco Rápido (V explícito, ou Espaço ao cortar direção bruscamente em corrida!)
  const isSharpCutRequest =
    Boolean(input.skillCut) ||
    (Boolean(input.knockOn) &&
      isMoving &&
      prevSpeed > 2.4 &&
      (player.vx / prevSpeed) * moveDir.x + (player.vy / prevSpeed) * moveDir.y < 0.52);

  if (
    isSharpCutRequest &&
    player.hasBall &&
    !blockBallControl &&
    player.feintCooldown <= 0 &&
    player.stamina >= PLAYER_CONSTANTS.FEINT_STAMINA_COST
  ) {
    // Escolhe direção do corte: direção de WASD, ou perpendicular para o lado do cursor se não moveu WASD
    let cutDir: Vec2;
    if (isMoving) {
      cutDir = moveDir;
    } else {
      const aimSide =
        (input.aimWorld.x - player.x) * -Math.sin(player.facing) +
        (input.aimWorld.y - player.y) * Math.cos(player.facing);
      const sideSign = aimSide >= 0 ? 1 : -1;
      cutDir = normalize({
        x: Math.cos(player.facing) * 0.45 - Math.sin(player.facing) * sideSign * 0.9,
        y: Math.sin(player.facing) * 0.45 + Math.cos(player.facing) * sideSign * 0.9,
      });
    }

    player.facing = Math.atan2(cutDir.y, cutDir.x);
    player.facingDir8 = angleToDir8Hysteresis(player.facing, player.facingDir8);
    player.vx = cutDir.x * PLAYER_CONSTANTS.FEINT_BURST_SPEED;
    player.vy = cutDir.y * PLAYER_CONSTANTS.FEINT_BURST_SPEED;
    ball.x = player.x + cutDir.x * 0.78;
    ball.y = player.y + cutDir.y * 0.78;
    ball.vx = cutDir.x * (PLAYER_CONSTANTS.FEINT_BURST_SPEED + 1.2);
    ball.vy = cutDir.y * (PLAYER_CONSTANTS.FEINT_BURST_SPEED + 1.2);
    ball.z = 0;
    ball.vz = 0;
    player.feintTimer = PLAYER_CONSTANTS.FEINT_DURATION;
    player.feintCooldown = PLAYER_CONSTANTS.FEINT_COOLDOWN;
    player.dribbleTouchTimer = 0.14;
    player.firstTouchTimer = 0;
    player.stamina = Math.max(0, player.stamina - PLAYER_CONSTANTS.FEINT_STAMINA_COST);
    feinted = true;
  }

  // Adiantada / Drible Rápido (Espaço com a bola em linha reta ou parado): projeta a bola no espaço + arranque!
  if (
    !feinted &&
    input.knockOn &&
    player.hasBall &&
    !blockBallControl &&
    player.knockOnCooldown <= 0 &&
    player.stamina >= PLAYER_CONSTANTS.KNOCK_ON_STAMINA_COST
  ) {
    const burstDir = isMoving
      ? moveDir
      : { x: Math.cos(player.facing), y: Math.sin(player.facing) };
    const knockSpeed = Math.max(
      PLAYER_CONSTANTS.KNOCK_ON_BALL_SPEED,
      currentSpeed + 3.2,
    );
    kickBall(ball, {
      direction: burstDir,
      speed: knockSpeed,
      loft: 0.12,
      spin: 0,
      topspin: 0.2,
    });
    player.hasBall = false;
    player.firstTouchTimer = 0;
    player.kickCooldown = 0.18;
    player.knockOnCooldown = PLAYER_CONSTANTS.KNOCK_ON_COOLDOWN;
    player.facing = Math.atan2(burstDir.y, burstDir.x);
    player.facingDir8 = angleToDir8Hysteresis(player.facing, player.facingDir8);
    player.vx = burstDir.x * Math.min(PLAYER_CONSTANTS.SPRINT_SPEED * 1.12, currentSpeed + 2.4);
    player.vy = burstDir.y * Math.min(PLAYER_CONSTANTS.SPRINT_SPEED * 1.12, currentSpeed + 2.4);
    player.stamina = Math.max(0, player.stamina - PLAYER_CONSTANTS.KNOCK_ON_STAMINA_COST);
    knockedOn = true;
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
    } else if (currentSpeed < 0.45 || player.isCharging || player.isChargingPass) {
      // Parado ou preparando chute/passe/falta/pênalti: controle próximo, firme e preciso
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

  // 3. Carregamento (com pré-carregamento!), Input Buffering, Cabeceio e Disparo
  const distNow = distance(player, ball);
  const canGroundKickNow =
    !blockBallControl &&
    !isLunging &&
    player.kickCooldown <= 0 &&
    ball.inGoal === null &&
    (player.hasBall || (distNow <= 1.55 && ball.z <= 1.45));

  const canHeaderNow =
    !blockBallControl &&
    !isLunging &&
    player.kickCooldown <= 0 &&
    ball.inGoal === null &&
    distNow <= PLAYER_CONSTANTS.HEADER_RANGE &&
    ball.z >= PLAYER_CONSTANTS.HEADER_MIN_HEIGHT &&
    ball.z <= PLAYER_CONSTANTS.HEADER_MAX_HEIGHT;

  const canPreCharge =
    !blockBallControl &&
    !isLunging &&
    player.kickCooldown <= 0 &&
    ball.inGoal === null &&
    (player.hasBall || distNow <= PLAYER_CONSTANTS.PRE_CHARGE_BALL_RANGE);

  const executeKickAction = (
    kind: 'shot' | 'pass' | 'lob_pass',
    chargeRatio: number,
    style: ShotStyle,
    aim: Vec2,
    curve: number,
  ): void => {
    // Disputa aérea (bola alta entre 1.15m e 2.55m) -> Cabeceio!
    if (canHeaderNow && !player.hasBall && ball.z >= PLAYER_CONSTANTS.HEADER_MIN_HEIGHT) {
      const params = buildHeaderParams(player, aim, chargeRatio);
      kickBall(ball, params);
      player.hasBall = false;
      player.firstTouchTimer = 0;
      player.kickCooldown = 0.28;
      player.kickAnimTimer = 0.24;
      player.headerJumpTimer = 0.34;
      player.facing = Math.atan2(params.direction.y, params.direction.x);
      kicked = true;
      kickKind = 'header';
      kickPower = Math.max(0.35, chargeRatio);
      return;
    }

    if (kind === 'shot') {
      const params = buildShotParams(
        player,
        aim,
        chargeRatio,
        curve,
        style,
        input.ballImpact ?? null,
      );
      kickBall(ball, params);
      player.hasBall = false;
      player.firstTouchTimer = 0;
      player.kickCooldown = 0.24;
      player.kickAnimTimer = 0.28;
      player.kickAnimKind = 'shot';
      player.facing = Math.atan2(params.direction.y, params.direction.x);
      kicked = true;
      kickKind = 'shot';
      kickPower = Math.max(0.15, chargeRatio);
    } else if (kind === 'lob_pass') {
      const params = buildLobPassParams(
        player,
        aim,
        curve,
        input.passAssistTarget ?? null,
      );
      kickBall(ball, params);
      player.hasBall = false;
      player.firstTouchTimer = 0;
      player.kickCooldown = 0.24;
      player.kickAnimTimer = 0.26;
      player.kickAnimKind = 'pass';
      player.facing = Math.atan2(params.direction.y, params.direction.x);
      kicked = true;
      kickKind = 'lob_pass';
      kickPower = 0.62;
    } else {
      const params = buildPassParams(
        player,
        aim,
        curve,
        chargeRatio,
        input.passAssistTarget ?? null,
      );
      kickBall(ball, params);
      player.hasBall = false;
      player.firstTouchTimer = 0;
      player.kickCooldown = 0.22;
      player.kickAnimTimer = 0.24;
      player.kickAnimKind = 'pass';
      player.facing = Math.atan2(params.direction.y, params.direction.x);
      kicked = true;
      kickKind = 'pass';
      kickPower = Math.max(0.25, Math.min(0.95, 0.3 + chargeRatio * 0.65));
    }
  };

  // Carregamento do CHUTE (permite pré-carregar antes de a bola chegar para chute de primeira / cabeceio!)
  if (input.chargingShot && canPreCharge) {
    player.isCharging = true;
    player.isChargingPass = false;
    player.passChargeTime = 0;
    player.chargeTime = Math.min(
      PLAYER_CONSTANTS.MAX_CHARGE_TIME,
      player.chargeTime + dt,
    );
  }

  if (input.releaseShot && player.isCharging) {
    const chargeRatio = player.chargeTime / PLAYER_CONSTANTS.MAX_CHARGE_TIME;
    if (canGroundKickNow || canHeaderNow) {
      executeKickAction('shot', chargeRatio, shotStyle, input.aimWorld, input.curveSetting);
      player.bufferedAction = null;
    } else if (canPreCharge) {
      // Guarda no buffer de 0.35s para executar automaticamente assim que a bola chegar!
      player.bufferedAction = {
        kind: 'shot',
        chargeRatio,
        shotStyle,
        aimWorld: { x: input.aimWorld.x, y: input.aimWorld.y },
        curveSetting: input.curveSetting,
        timer: PLAYER_CONSTANTS.INPUT_BUFFER_WINDOW,
      };
    }
    player.isCharging = false;
    player.chargeTime = 0;
  } else if (!input.chargingShot && player.isCharging) {
    player.isCharging = false;
    player.chargeTime = 0;
  }

  // Carregamento do PASSE (Botão Direito segurado com a bola ou perto dela)
  if (input.chargingPass && !player.isCharging && canPreCharge) {
    player.isChargingPass = true;
    player.passChargeTime = Math.min(
      PLAYER_CONSTANTS.MAX_PASS_CHARGE_TIME,
      player.passChargeTime + dt,
    );
  }

  if (input.releasePass && player.isChargingPass && !kicked) {
    const passRatio = player.passChargeTime / PLAYER_CONSTANTS.MAX_PASS_CHARGE_TIME;
    if (canGroundKickNow || canHeaderNow) {
      executeKickAction('pass', passRatio, shotStyle, input.aimWorld, input.curveSetting);
      player.bufferedAction = null;
    } else if (canPreCharge) {
      player.bufferedAction = {
        kind: 'pass',
        chargeRatio: passRatio,
        shotStyle,
        aimWorld: { x: input.aimWorld.x, y: input.aimWorld.y },
        curveSetting: input.curveSetting,
        timer: PLAYER_CONSTANTS.INPUT_BUFFER_WINDOW,
      };
    }
    player.isChargingPass = false;
    player.passChargeTime = 0;
  } else if (!input.chargingPass && player.isChargingPass) {
    player.isChargingPass = false;
    player.passChargeTime = 0;
  }

  // Enfiada / Lançamento por cima (tecla X)
  if (input.lobPass && !kicked) {
    if (canGroundKickNow || canHeaderNow) {
      executeKickAction('lob_pass', 0.65, shotStyle, input.aimWorld, input.curveSetting);
      player.isCharging = false;
      player.chargeTime = 0;
      player.isChargingPass = false;
      player.passChargeTime = 0;
      player.bufferedAction = null;
    } else if (canPreCharge) {
      player.bufferedAction = {
        kind: 'lob_pass',
        chargeRatio: 0.65,
        shotStyle,
        aimWorld: { x: input.aimWorld.x, y: input.aimWorld.y },
        curveSetting: input.curveSetting,
        timer: PLAYER_CONSTANTS.INPUT_BUFFER_WINDOW,
      };
    }
  }

  // Retrocompatibilidade: passe rápido instantâneo (input.quickPass)
  if (input.quickPass && !kicked) {
    if (canGroundKickNow || canHeaderNow) {
      executeKickAction('pass', 0.35, shotStyle, input.aimWorld, input.curveSetting);
      player.isCharging = false;
      player.chargeTime = 0;
      player.isChargingPass = false;
      player.passChargeTime = 0;
      player.bufferedAction = null;
    } else if (canPreCharge) {
      player.bufferedAction = {
        kind: 'pass',
        chargeRatio: 0.35,
        shotStyle,
        aimWorld: { x: input.aimWorld.x, y: input.aimWorld.y },
        curveSetting: input.curveSetting,
        timer: PLAYER_CONSTANTS.INPUT_BUFFER_WINDOW,
      };
    }
  }

  // Execução de ação em buffer (chute de primeira / passe de primeira / cabeceio!)
  if (!kicked && player.bufferedAction && (canGroundKickNow || canHeaderNow)) {
    const act = player.bufferedAction;
    executeKickAction(act.kind, act.chargeRatio, act.shotStyle, input.aimWorld, act.curveSetting);
    player.bufferedAction = null;
  }

  return {
    kicked,
    kickKind,
    kickPower,
    firstTouch,
    knockedOn,
    feinted,
    tackleStarted,
    tackleKind,
  };
}
