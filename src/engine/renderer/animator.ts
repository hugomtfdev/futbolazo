export type Direction8 = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export type AnimAction = 'idle' | 'run' | 'kick' | 'gk_ready' | 'gk_dive';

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
): { action: AnimAction; frame: number } {
  if (kickAnimTimer > 0) {
    // 3 frames de chute sincronizados com o kickAnimTimer (0.28 -> 0)
    const progress = 1 - Math.min(1, kickAnimTimer / 0.28);
    const frame = Math.min(2, Math.floor(progress * 3));
    return { action: 'kick', frame };
  }

  if (speed > 0.45) {
    // Ciclo fluido de 6 frames de corrida
    const frame = Math.floor(stridePhase * 1.45) % 6;
    return { action: 'run', frame };
  }

  return { action: 'idle', frame: 0 };
}
