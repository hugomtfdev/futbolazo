import { PITCH } from '@/engine/match/pitch';
import { type TeamSide } from '@/engine/match/matchRules';
import { type Vec2 } from '@/engine/physics/vector2';

export type FieldRole =
  | 'LB'
  | 'LCB'
  | 'RCB'
  | 'RB'
  | 'LM'
  | 'LCM'
  | 'RCM'
  | 'RM'
  | 'LS'
  | 'RS';

export type TacticalLine = 'def' | 'mid' | 'fwd';

export interface MatchFieldActor {
  id: string;
  team: TeamSide;
  role: FieldRole;
  line: TacticalLine;
  jerseyNumber: number;
  anchorX: number;
  anchorY: number;
  kickoffX: number;
  kickoffY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  stridePhase: number;
  maxSpeed: number;
  hasBall: boolean;
  kickCooldown: number;
  kickAnimTimer: number;
  holdBallTimer: number;
  tackleImmunityTimer: number;
}

interface FormationSlot {
  role: FieldRole;
  line: TacticalLine;
  jerseyNumber: number;
  anchorX: number;
  anchorY: number;
  kickoffX: number;
  kickoffY: number;
  maxSpeed: number;
}

/**
 * Posição inicial de saída de bola do atleta do usuário (Centroavante #9 do time da casa).
 */
export const USER_STRIKER_KICKOFF: Vec2 = {
  x: PITCH.centerX,
  y: PITCH.centerY + 1.35,
};

/**
 * 9 companheiros de linha (4-4-2, com o usuário ocupando a vaga de Centroavante RS #9).
 * Time da casa ataca para o Norte (y = 0) e defende o Gol Sul (y = 105).
 */
const HOME_OUTFIELD_SLOTS: readonly FormationSlot[] = [
  { role: 'LB', line: 'def', jerseyNumber: 6, anchorX: 12, anchorY: 79, kickoffX: 12, kickoffY: 76, maxSpeed: 6.1 },
  { role: 'LCB', line: 'def', jerseyNumber: 3, anchorX: 26, anchorY: 83, kickoffX: 26, kickoffY: 79, maxSpeed: 5.7 },
  { role: 'RCB', line: 'def', jerseyNumber: 4, anchorX: 42, anchorY: 83, kickoffX: 42, kickoffY: 79, maxSpeed: 5.7 },
  { role: 'RB', line: 'def', jerseyNumber: 2, anchorX: 56, anchorY: 79, kickoffX: 56, kickoffY: 76, maxSpeed: 6.1 },
  { role: 'LM', line: 'mid', jerseyNumber: 11, anchorX: 11, anchorY: 59, kickoffX: 12, kickoffY: 62, maxSpeed: 6.4 },
  { role: 'LCM', line: 'mid', jerseyNumber: 5, anchorX: 26, anchorY: 63, kickoffX: 25, kickoffY: 64, maxSpeed: 6.0 },
  { role: 'RCM', line: 'mid', jerseyNumber: 8, anchorX: 42, anchorY: 63, kickoffX: 43, kickoffY: 64, maxSpeed: 6.0 },
  { role: 'RM', line: 'mid', jerseyNumber: 7, anchorX: 57, anchorY: 59, kickoffX: 56, kickoffY: 62, maxSpeed: 6.4 },
  { role: 'LS', line: 'fwd', jerseyNumber: 10, anchorX: 24, anchorY: 40, kickoffX: 24, kickoffY: 54.6, maxSpeed: 6.5 },
];

/**
 * 10 atletas de linha adversários (4-4-2 espelhado).
 * Time visitante ataca para o Sul (y = 105) e defende o Gol Norte (y = 0).
 * No kickoff todos ficam no campo Norte e fora do círculo central (raio 9.15m).
 */
const AWAY_OUTFIELD_SLOTS: readonly FormationSlot[] = [
  { role: 'RB', line: 'def', jerseyNumber: 2, anchorX: 12, anchorY: 26, kickoffX: 12, kickoffY: 29, maxSpeed: 6.0 },
  { role: 'RCB', line: 'def', jerseyNumber: 4, anchorX: 26, anchorY: 22, kickoffX: 26, kickoffY: 26, maxSpeed: 5.6 },
  { role: 'LCB', line: 'def', jerseyNumber: 3, anchorX: 42, anchorY: 22, kickoffX: 42, kickoffY: 26, maxSpeed: 5.6 },
  { role: 'LB', line: 'def', jerseyNumber: 6, anchorX: 56, anchorY: 26, kickoffX: 56, kickoffY: 29, maxSpeed: 6.0 },
  { role: 'RM', line: 'mid', jerseyNumber: 7, anchorX: 11, anchorY: 46, kickoffX: 12, kickoffY: 43, maxSpeed: 6.3 },
  { role: 'RCM', line: 'mid', jerseyNumber: 8, anchorX: 26, anchorY: 42, kickoffX: 25, kickoffY: 41, maxSpeed: 5.9 },
  { role: 'LCM', line: 'mid', jerseyNumber: 5, anchorX: 42, anchorY: 42, kickoffX: 43, kickoffY: 41, maxSpeed: 5.9 },
  { role: 'LM', line: 'mid', jerseyNumber: 11, anchorX: 57, anchorY: 46, kickoffX: 56, kickoffY: 43, maxSpeed: 6.3 },
  { role: 'LS', line: 'fwd', jerseyNumber: 10, anchorX: 24, anchorY: 65, kickoffX: 23.2, kickoffY: 46.2, maxSpeed: 6.4 },
  { role: 'RS', line: 'fwd', jerseyNumber: 9, anchorX: 44, anchorY: 65, kickoffX: 44.8, kickoffY: 46.2, maxSpeed: 6.4 },
];

function createActorFromSlot(team: TeamSide, slot: FormationSlot): MatchFieldActor {
  return {
    id: `${team}-${slot.role}`,
    team,
    role: slot.role,
    line: slot.line,
    jerseyNumber: slot.jerseyNumber,
    anchorX: slot.anchorX,
    anchorY: slot.anchorY,
    kickoffX: slot.kickoffX,
    kickoffY: slot.kickoffY,
    x: slot.kickoffX,
    y: slot.kickoffY,
    vx: 0,
    vy: 0,
    facing: team === 'home' ? -Math.PI / 2 : Math.PI / 2,
    stridePhase: 0,
    maxSpeed: slot.maxSpeed,
    hasBall: false,
    kickCooldown: 0,
    kickAnimTimer: 0,
    holdBallTimer: 0,
    tackleImmunityTimer: 0,
  };
}

/**
 * Cria os 19 atletas de linha controlados por IA (9 companheiros + 10 adversários).
 * Somados ao usuário (1) e aos dois goleiros (2), formam os 22 atletas da partida.
 */
export function createMatchFieldActors(): MatchFieldActor[] {
  return [
    ...HOME_OUTFIELD_SLOTS.map((slot) => createActorFromSlot('home', slot)),
    ...AWAY_OUTFIELD_SLOTS.map((slot) => createActorFromSlot('away', slot)),
  ];
}

export function resetActorsToKickoff(actors: MatchFieldActor[]): void {
  for (const actor of actors) {
    actor.x = actor.kickoffX;
    actor.y = actor.kickoffY;
    actor.vx = 0;
    actor.vy = 0;
    actor.facing = Math.atan2(PITCH.centerY - actor.y, PITCH.centerX - actor.x);
    actor.stridePhase = 0;
    actor.hasBall = false;
    actor.kickCooldown = 0;
    actor.kickAnimTimer = 0;
    actor.holdBallTimer = 0;
    actor.tackleImmunityTimer = 0;
  }
}

/**
 * Calcula a posição tática alvo de um atleta em função da bola (bloco sobe, desce e bascula).
 */
export function computeZoneTarget(actor: MatchFieldActor, ballPos: Vec2): Vec2 {
  const ballNormY = (ballPos.y - PITCH.centerY) / (PITCH.height * 0.5); // -1 Norte .. +1 Sul
  const ballNormX = (ballPos.x - PITCH.centerX) / (PITCH.width * 0.5); // -1 Esq .. +1 Dir

  const verticalRange =
    actor.line === 'def' ? 18 : actor.line === 'mid' ? 23 : 24;
  const horizontalRange =
    actor.line === 'def' ? 8.5 : actor.line === 'mid' ? 10 : 9.5;

  const rawX = actor.anchorX + ballNormX * horizontalRange;
  const rawY = actor.anchorY + ballNormY * verticalRange;

  // Limites seguros por linha para manter compactação sem invadir a pequena área à toa
  const minY = actor.team === 'home' && actor.line === 'def' ? 42 : 6.5;
  const maxY =
    actor.team === 'away' && actor.line === 'def'
      ? PITCH.height - 42
      : PITCH.height - 6.5;

  return {
    x: Math.max(3.5, Math.min(PITCH.width - 3.5, rawX)),
    y: Math.max(minY, Math.min(maxY, rawY)),
  };
}

/**
 * Move os 19 atletas de linha suavemente em direção às suas zonas táticas,
 * aplicando separação leve para evitar sobreposição.
 */
export function stepFormationActors(
  actors: MatchFieldActor[],
  ballPos: Vec2,
  dt: number,
  holdKickoff = false,
  skipIds?: ReadonlySet<string>,
): void {
  const minSeparation = 2.2;

  for (let i = 0; i < actors.length; i++) {
    const actor = actors[i];
    if (skipIds?.has(actor.id)) continue;

    const target = holdKickoff
      ? { x: actor.kickoffX, y: actor.kickoffY }
      : computeZoneTarget(actor, ballPos);

    let dx = target.x - actor.x;
    let dy = target.y - actor.y;

    // Separação suave entre atletas próximos
    if (!holdKickoff) {
      for (let j = 0; j < actors.length; j++) {
        if (i === j) continue;
        const other = actors[j];
        const sx = actor.x - other.x;
        const sy = actor.y - other.y;
        const dist = Math.hypot(sx, sy);
        if (dist > 0.001 && dist < minSeparation) {
          const push = ((minSeparation - dist) / minSeparation) * 2.2;
          dx += (sx / dist) * push;
          dy += (sy / dist) * push;
        }
      }
    }

    const distToTarget = Math.hypot(dx, dy);
    let desiredVx = 0;
    let desiredVy = 0;

    if (distToTarget > 0.35) {
      const desiredSpeed = Math.min(actor.maxSpeed, distToTarget * 2.4);
      desiredVx = (dx / distToTarget) * desiredSpeed;
      desiredVy = (dy / distToTarget) * desiredSpeed;
    }

    const accel = Math.min(1, 9.5 * dt);
    actor.vx += (desiredVx - actor.vx) * accel;
    actor.vy += (desiredVy - actor.vy) * accel;

    const speed = Math.hypot(actor.vx, actor.vy);
    if (speed < 0.08 && distToTarget <= 0.35) {
      actor.vx = 0;
      actor.vy = 0;
    }

    actor.x = Math.max(1.5, Math.min(PITCH.width - 1.5, actor.x + actor.vx * dt));
    actor.y = Math.max(1.5, Math.min(PITCH.height - 1.5, actor.y + actor.vy * dt));

    if (speed > 0.5) {
      actor.stridePhase += speed * dt * 2.1;
      actor.facing = Math.atan2(actor.vy, actor.vx);
    } else {
      // Quando posicionado na zona, acompanha a bola com o olhar
      actor.facing = Math.atan2(ballPos.y - actor.y, ballPos.x - actor.x);
    }
  }
}
