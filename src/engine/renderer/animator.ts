import { type LocomotionGait } from '@/engine/physics/locomotion';

export type Direction8 = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export type AnimAction =
  | 'idle'
  | 'jog'
  | 'run'
  | 'jockey'
  | 'kick'
  | 'pass'
  | 'receive'
  | 'header'
  | 'tackle_stand'
  | 'tackle_slide'
  | 'throw_in'
  | 'gk_ready'
  | 'gk_dive';

export interface PlayerAnimContext {
  gait?: LocomotionGait;
  kickAnimKind?: 'shot' | 'pass' | 'throw_in';
  firstTouchTimer?: number;
  headerJumpTimer?: number;
  tackleTimer?: number;
  tackleKind?: 'stand' | 'slide';
  time?: number;
}

export interface DirectionVector {
  dx: number;
  dy: number;
  angle: number;
}

export const DIR8_VECTORS: Record<Direction8, DirectionVector> = {
  E: { dx: 1, dy: 0, angle: 0 },
  SE: { dx: 0.7071, dy: 0.7071, angle: Math.PI * 0.25 },
  S: { dx: 0, dy: 1, angle: Math.PI * 0.5 },
  SW: { dx: -0.7071, dy: 0.7071, angle: Math.PI * 0.75 },
  W: { dx: -1, dy: 0, angle: Math.PI },
  NW: { dx: -0.7071, dy: -0.7071, angle: -Math.PI * 0.75 },
  N: { dx: 0, dy: -1, angle: -Math.PI * 0.5 },
  NE: { dx: 0.7071, dy: -0.7071, angle: -Math.PI * 0.25 },
};

const ORDERED_DIRS: Direction8[] = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];

/**
 * Converte qualquer ângulo em radianos para uma das 8 direções cardeais/diagonais reais.
 */
export function angleToDir8(angleRad: number): Direction8 {
  const twoPi = Math.PI * 2;
  const normalized = ((angleRad % twoPi) + twoPi) % twoPi;
  const index = Math.round(normalized / (Math.PI / 4)) % 8;
  return ORDERED_DIRS[index];
}

/**
 * Converte ângulo em radianos para Direction8 aplicando margem de histerese (~8° padrão)
 * ao redor das fronteiras de 45°, eliminando tremulação/flicker de sprites em giros suaves.
 */
export function angleToDir8Hysteresis(
  angleRad: number,
  prevDir: Direction8 | undefined,
  marginRad = 0.14,
): Direction8 {
  if (!prevDir) return angleToDir8(angleRad);
  const prevVec = DIR8_VECTORS[prevDir];
  if (!prevVec) return angleToDir8(angleRad);

  let diff = angleRad - prevVec.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  // Fronteira nominal entre duas direções é PI/8 (22.5°). Só troca ao ultrapassar PI/8 + marginRad.
  const keepThreshold = Math.PI / 8 + marginRad;
  if (Math.abs(diff) <= keepThreshold) {
    return prevDir;
  }
  return angleToDir8(angleRad);
}

export function resolvePlayerAnim(
  speed: number,
  stridePhase: number,
  kickAnimTimer: number,
  context?: PlayerAnimContext,
): { action: AnimAction; frame: number } {
  // 1. Cabeceio aéreo (4 frames)
  if (context?.headerJumpTimer && context.headerJumpTimer > 0) {
    const progress = 1 - Math.min(1, context.headerJumpTimer / 0.34);
    const frame = Math.min(3, Math.floor(progress * 4));
    return { action: 'header', frame };
  }

  // 2. Carrinho deslizante (4 frames) ou Bote em pé (3 frames)
  if (context?.tackleTimer && context.tackleTimer > 0) {
    if (context.tackleKind === 'slide') {
      const progress = 1 - Math.min(1, context.tackleTimer / 0.38);
      const frame = Math.min(3, Math.floor(progress * 4));
      return { action: 'tackle_slide', frame };
    }
    const progress = 1 - Math.min(1, context.tackleTimer / 0.22);
    const frame = Math.min(2, Math.floor(progress * 3));
    return { action: 'tackle_stand', frame };
  }

  // 3. Chute, Passe ou Cobrança de Lateral (3 frames)
  if (kickAnimTimer > 0) {
    const duration =
      context?.kickAnimKind === 'throw_in'
        ? 0.3
        : context?.kickAnimKind === 'pass'
          ? 0.26
          : 0.28;
    const progress = 1 - Math.min(1, kickAnimTimer / duration);
    const frame = Math.min(2, Math.floor(progress * 3));
    if (context?.kickAnimKind === 'throw_in') {
      return { action: 'throw_in', frame };
    }
    if (context?.kickAnimKind === 'pass') {
      return { action: 'pass', frame };
    }
    return { action: 'kick', frame };
  }

  // 4. Primeiro toque / amortecimento (3 frames)
  if (context?.firstTouchTimer && context.firstTouchTimer > 0) {
    const progress = 1 - Math.min(1, context.firstTouchTimer / 0.19);
    const frame = Math.min(2, Math.floor(progress * 3));
    return { action: 'receive', frame };
  }

  // 5. Pressão / marcação em movimento: usa corrida (`run`) ou trote (`jog`) em vez da pose agachada de goleiro
  if (context?.gait === 'jockey' && speed > 0.35) {
    const frame = Math.floor(stridePhase * 1.45) % 6;
    return { action: speed >= 3.4 ? 'run' : 'jog', frame };
  }

  // 6. Trote / condução controlada (jog — 6 frames) vs Corrida/Sprint (run — 6 frames)
  if (speed > 0.45) {
    const frame = Math.floor(stridePhase * 1.45) % 6;
    if (context?.gait === 'jog') {
      return { action: 'jog', frame };
    }
    return { action: 'run', frame };
  }

  // 7. Parado com respiração viva (4 frames quando `time` é informado; 0 caso contrário)
  const idleFrame =
    context?.time !== undefined ? Math.floor(context.time * 2.4) % 4 : 0;
  return { action: 'idle', frame: idleFrame };
}
