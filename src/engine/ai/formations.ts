import { PITCH } from '@/engine/match/pitch';
import { type TeamSide } from '@/engine/match/matchRules';
import {
  stepActorLocomotion,
  type LocomotionGait,
} from '@/engine/physics/locomotion';
import { distance, type Vec2 } from '@/engine/physics/vector2';
import { angleToDir8, type Direction8 } from '@/engine/renderer/animator';

export interface TacticalFormationContext {
  possessionTeam: TeamSide | null;
  carrierPos: Vec2 | null;
  carrierId?: string | null;
  userPos?: Vec2;
}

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
  facingDir8: Direction8;
  stridePhase: number;
  maxSpeed: number;
  sprintSpeed: number;
  stamina: number;
  gait: LocomotionGait;
  hasBall: boolean;
  dribbleTouchTimer: number;
  firstTouchTimer: number;
  kickCooldown: number;
  kickAnimTimer: number;
  kickAnimKind: 'shot' | 'pass' | 'throw_in';
  headerJumpTimer: number;
  holdBallTimer: number;
  tackleImmunityTimer: number;
  /** Bote em pé ou carrinho deslizante ativo da IA */
  tackleTimer: number;
  tackleKind: 'stand' | 'slide';
  tackleCooldown: number;
  tackleDirX: number;
  tackleDirY: number;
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
  sprintSpeed: number;
}

/**
 * Posição inicial de saída de bola do atleta do usuário (Centroavante #9 do time da casa).
 */
export const USER_STRIKER_KICKOFF: Vec2 = {
  x: PITCH.centerX,
  y: PITCH.centerY + 0.95,
};

/**
 * Posição do usuário (#9) quando o adversário dá a saída de bola (fora do círculo central de 9.15m).
 */
export const USER_STRIKER_KICKOFF_DEFEND: Vec2 = {
  x: PITCH.centerX + 6.4,
  y: PITCH.centerY + 7.6,
};

/**
 * 9 companheiros de linha (4-4-2, com o usuário ocupando a vaga de Centroavante RS #9).
 * Time da casa ataca para o Norte (y = 0) e defende o Gol Sul (y = 105).
 */
const HOME_OUTFIELD_SLOTS: readonly FormationSlot[] = [
  { role: 'LB', line: 'def', jerseyNumber: 6, anchorX: 12, anchorY: 79, kickoffX: 12, kickoffY: 76, maxSpeed: 5.8, sprintSpeed: 7.1 },
  { role: 'LCB', line: 'def', jerseyNumber: 3, anchorX: 26, anchorY: 83, kickoffX: 26, kickoffY: 79, maxSpeed: 5.4, sprintSpeed: 6.7 },
  { role: 'RCB', line: 'def', jerseyNumber: 4, anchorX: 42, anchorY: 83, kickoffX: 42, kickoffY: 79, maxSpeed: 5.4, sprintSpeed: 6.7 },
  { role: 'RB', line: 'def', jerseyNumber: 2, anchorX: 56, anchorY: 79, kickoffX: 56, kickoffY: 76, maxSpeed: 5.8, sprintSpeed: 7.1 },
  { role: 'LM', line: 'mid', jerseyNumber: 11, anchorX: 11, anchorY: 59, kickoffX: 12, kickoffY: 62, maxSpeed: 5.9, sprintSpeed: 7.3 },
  { role: 'LCM', line: 'mid', jerseyNumber: 5, anchorX: 26, anchorY: 63, kickoffX: 25, kickoffY: 64, maxSpeed: 5.6, sprintSpeed: 6.9 },
  { role: 'RCM', line: 'mid', jerseyNumber: 8, anchorX: 42, anchorY: 63, kickoffX: 43, kickoffY: 64, maxSpeed: 5.6, sprintSpeed: 6.9 },
  { role: 'RM', line: 'mid', jerseyNumber: 7, anchorX: 57, anchorY: 59, kickoffX: 56, kickoffY: 62, maxSpeed: 5.9, sprintSpeed: 7.3 },
  { role: 'LS', line: 'fwd', jerseyNumber: 10, anchorX: 24, anchorY: 40, kickoffX: 24, kickoffY: 54.6, maxSpeed: 5.9, sprintSpeed: 7.2 },
];

/**
 * 10 atletas de linha adversários (4-4-2 espelhado).
 * Time visitante ataca para o Sul (y = 105) e defende o Gol Norte (y = 0).
 * No kickoff todos ficam no campo Norte e fora do círculo central (raio 9.15m).
 */
const AWAY_OUTFIELD_SLOTS: readonly FormationSlot[] = [
  { role: 'RB', line: 'def', jerseyNumber: 2, anchorX: 12, anchorY: 26, kickoffX: 12, kickoffY: 29, maxSpeed: 5.7, sprintSpeed: 7.0 },
  { role: 'RCB', line: 'def', jerseyNumber: 4, anchorX: 26, anchorY: 22, kickoffX: 26, kickoffY: 26, maxSpeed: 5.3, sprintSpeed: 6.6 },
  { role: 'LCB', line: 'def', jerseyNumber: 3, anchorX: 42, anchorY: 22, kickoffX: 42, kickoffY: 26, maxSpeed: 5.3, sprintSpeed: 6.6 },
  { role: 'LB', line: 'def', jerseyNumber: 6, anchorX: 56, anchorY: 26, kickoffX: 56, kickoffY: 29, maxSpeed: 5.7, sprintSpeed: 7.0 },
  { role: 'RM', line: 'mid', jerseyNumber: 7, anchorX: 11, anchorY: 46, kickoffX: 12, kickoffY: 43, maxSpeed: 5.8, sprintSpeed: 7.2 },
  { role: 'RCM', line: 'mid', jerseyNumber: 8, anchorX: 26, anchorY: 42, kickoffX: 25, kickoffY: 41, maxSpeed: 5.5, sprintSpeed: 6.8 },
  { role: 'LCM', line: 'mid', jerseyNumber: 5, anchorX: 42, anchorY: 42, kickoffX: 43, kickoffY: 41, maxSpeed: 5.5, sprintSpeed: 6.8 },
  { role: 'LM', line: 'mid', jerseyNumber: 11, anchorX: 57, anchorY: 46, kickoffX: 56, kickoffY: 43, maxSpeed: 5.8, sprintSpeed: 7.2 },
  { role: 'LS', line: 'fwd', jerseyNumber: 10, anchorX: 24, anchorY: 65, kickoffX: 23.2, kickoffY: 46.2, maxSpeed: 5.8, sprintSpeed: 7.1 },
  { role: 'RS', line: 'fwd', jerseyNumber: 9, anchorX: 44, anchorY: 65, kickoffX: 44.8, kickoffY: 46.2, maxSpeed: 5.8, sprintSpeed: 7.1 },
];

function createActorFromSlot(team: TeamSide, slot: FormationSlot): MatchFieldActor {
  const initialFacing = team === 'home' ? -Math.PI / 2 : Math.PI / 2;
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
    facing: initialFacing,
    facingDir8: angleToDir8(initialFacing),
    stridePhase: 0,
    maxSpeed: slot.maxSpeed,
    sprintSpeed: slot.sprintSpeed,
    stamina: 100,
    gait: 'idle',
    hasBall: false,
    dribbleTouchTimer: 0,
    firstTouchTimer: 0,
    kickCooldown: 0,
    kickAnimTimer: 0,
    kickAnimKind: 'shot',
    headerJumpTimer: 0,
    holdBallTimer: 0,
    tackleImmunityTimer: 0,
    tackleTimer: 0,
    tackleKind: 'stand',
    tackleCooldown: 0,
    tackleDirX: 0,
    tackleDirY: 0,
  };
}

const HOME_STRIKER_SLOT: FormationSlot = {
  role: 'RS',
  line: 'fwd',
  jerseyNumber: 9,
  anchorX: 44,
  anchorY: 40,
  kickoffX: USER_STRIKER_KICKOFF.x,
  kickoffY: USER_STRIKER_KICKOFF.y,
  maxSpeed: 5.9,
  sprintSpeed: 7.2,
};

/**
 * Cria os atletas de linha controlados por IA:
 * - Modo humano (`includeHomeStriker = false`): 19 atletas (9 companheiros + 10 adversários),
 *   que somados ao usuário (#9) e aos 2 goleiros formam 22 atletas.
 * - Modo IA vs IA (`includeHomeStriker = true`): 20 atletas (10 casa + 10 visitante) + 2 goleiros = 22.
 */
export function createMatchFieldActors(includeHomeStriker = false): MatchFieldActor[] {
  const homeSlots = includeHomeStriker
    ? [...HOME_OUTFIELD_SLOTS, HOME_STRIKER_SLOT]
    : HOME_OUTFIELD_SLOTS;
  return [
    ...homeSlots.map((slot) => createActorFromSlot('home', slot)),
    ...AWAY_OUTFIELD_SLOTS.map((slot) => createActorFromSlot('away', slot)),
  ];
}

export function resetActorsToKickoff(
  actors: MatchFieldActor[],
  kickoffTeam: TeamSide = 'home',
): void {
  const minDefendCircleDist = PITCH.centerCircleRadius + 0.55;

  for (const actor of actors) {
    actor.x = actor.kickoffX;
    actor.y = actor.kickoffY;

    const isKickoffTeam = actor.team === kickoffTeam;
    if (isKickoffTeam) {
      // Dois jogadores oficiais no círculo central: cobrador junto à marca + apoio ao lado no próprio campo
      if (actor.role === 'RS') {
        actor.x = PITCH.centerX;
        actor.y = PITCH.centerY + (actor.team === 'home' ? 0.95 : -0.95);
      } else if (actor.role === 'LS') {
        actor.x = PITCH.centerX + (actor.team === 'home' ? -3.6 : 3.6);
        actor.y = PITCH.centerY + (actor.team === 'home' ? 2.3 : -2.3);
      }
    } else {
      // Time defensor: todos no seu próprio campo e estritamente fora do círculo central (9.15m)
      if (actor.role === 'LS') {
        actor.x = PITCH.centerX - 10.6;
        actor.y = PITCH.centerY + (actor.team === 'home' ? 6.4 : -6.4);
      } else if (actor.role === 'RS') {
        actor.x = PITCH.centerX + 10.6;
        actor.y = PITCH.centerY + (actor.team === 'home' ? 6.4 : -6.4);
      }

      const dx = actor.x - PITCH.centerX;
      const dy = actor.y - PITCH.centerY;
      const dist = Math.hypot(dx, dy);
      if (dist < minDefendCircleDist) {
        const angle = dist > 0.01 ? Math.atan2(dy, dx) : actor.team === 'home' ? Math.PI / 2 : -Math.PI / 2;
        actor.x = clamp(PITCH.centerX + Math.cos(angle) * minDefendCircleDist, 3.5, PITCH.width - 3.5);
        actor.y = PITCH.centerY + Math.sin(angle) * minDefendCircleDist;
      }
      if (actor.team === 'home') {
        actor.y = Math.max(PITCH.centerY + 1.2, actor.y);
      } else {
        actor.y = Math.min(PITCH.centerY - 1.2, actor.y);
      }
    }

    actor.vx = 0;
    actor.vy = 0;
    actor.facing = Math.atan2(PITCH.centerY - actor.y, PITCH.centerX - actor.x);
    actor.facingDir8 = angleToDir8(actor.facing);
    actor.stridePhase = 0;
    actor.gait = 'idle';
    actor.hasBall = false;
    actor.dribbleTouchTimer = 0;
    actor.firstTouchTimer = 0;
    actor.kickCooldown = 0;
    actor.kickAnimTimer = 0;
    actor.kickAnimKind = 'shot';
    actor.headerJumpTimer = 0;
    actor.holdBallTimer = 0;
    actor.tackleImmunityTimer = 0;
    actor.tackleTimer = 0;
    actor.tackleKind = 'stand';
    actor.tackleCooldown = 0;
    actor.tackleDirX = 0;
    actor.tackleDirY = 0;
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

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getOpponentBacklineY(
  team: TeamSide,
  allActors: readonly MatchFieldActor[],
): number {
  const oppDefenders = allActors.filter(
    (a) => a.team !== team && a.line === 'def',
  );
  if (oppDefenders.length === 0) {
    return team === 'home' ? 24 : PITCH.height - 24;
  }
  if (team === 'home') {
    // Última linha adversária defendendo o Gol Norte (menor Y)
    return Math.min(...oppDefenders.map((d) => d.y));
  }
  // Última linha da casa defendendo o Gol Sul (maior Y)
  return Math.max(...oppDefenders.map((d) => d.y));
}

function shiftAwayFromMarker(
  target: Vec2,
  opponents: readonly MatchFieldActor[],
): Vec2 {
  let tx = target.x;
  let ty = target.y;

  for (const opp of opponents) {
    const dx = tx - opp.x;
    const dy = ty - opp.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 3.4) {
      // Desmarque lateral para sair da sombra do marcador
      const side = dx >= 0 ? 1 : -1;
      tx += side * (3.6 - dist);
      ty += (dy >= 0 ? 1 : -1) * 0.9;
    }
  }

  return {
    x: clamp(tx, 4.2, PITCH.width - 4.2),
    y: clamp(ty, 6.5, PITCH.height - 6.5),
  };
}

/**
 * Calcula o alvo tático inteligente de cada atleta sem bola (G3 — IA 2.0):
 * - Com a posse: corrida em profundidade ("facão"), triangulação com desmarque,
 *   ultrapassagem lateral (overlap) e presença coordenada na área
 * - Sem a posse: compactação defensiva fechando o funil central entre bola e gol
 */
export function computeTacticalTarget(
  actor: MatchFieldActor,
  ballPos: Vec2,
  context?: TacticalFormationContext,
  allActors?: readonly MatchFieldActor[],
): { target: Vec2; urgentRun: boolean } {
  const base = computeZoneTarget(actor, ballPos);
  if (!context || context.possessionTeam === null) {
    return { target: base, urgentRun: false };
  }

  const attackDirY = actor.team === 'home' ? -1 : 1;
  const carrierPos = context.carrierPos ?? ballPos;
  const actorsList = allActors ?? [];
  const opponents = actorsList.filter((a) => a.team !== actor.team);

  // === FASE SEM POSSE: COMPACTAÇÃO DEFENSIVA ===
  if (context.possessionTeam !== actor.team) {
    // Recua o bloco na direção do próprio gol e fecha o funil central
    const retreatShift =
      actor.line === 'def' ? 4.2 : actor.line === 'mid' ? 6.0 : 7.0;
    const funnelX =
      base.x + (ballPos.x - base.x) * (actor.line === 'def' ? 0.16 : 0.22);
    const compactY = base.y - attackDirY * retreatShift;

    const minY = actor.team === 'home' && actor.line === 'def' ? 48 : 8;
    const maxY =
      actor.team === 'away' && actor.line === 'def'
        ? PITCH.height - 48
        : PITCH.height - 8;

    return {
      target: {
        x: clamp(funnelX, 4.5, PITCH.width - 4.5),
        y: clamp(compactY, minY, maxY),
      },
      urgentRun: false,
    };
  }

  // === FASE COM POSSE: MOVIMENTAÇÃO OFENSIVA SEM BOLA ===
  const distToGoalY =
    actor.team === 'home' ? carrierPos.y : PITCH.height - carrierPos.y;
  const inAttackingThird = distToGoalY <= 33;
  const inBuildUpOrMid = distToGoalY > 24 && distToGoalY <= 82;
  const isLeftSide = actor.anchorX < PITCH.centerX;
  const isFullback = actor.role === 'LB' || actor.role === 'RB';
  const isWinger = actor.role === 'LM' || actor.role === 'RM';
  const isCentralMid = actor.role === 'LCM' || actor.role === 'RCM';
  const carrierOnMyFlank = isLeftSide
    ? carrierPos.x < PITCH.centerX - 2
    : carrierPos.x > PITCH.centerX + 2;

  // 1. PRESENÇA COORDENADA NA ÁREA (último terço)
  if (inAttackingThird) {
    const goalY = actor.team === 'home' ? 0 : PITCH.height;

    if (actor.line === 'fwd') {
      // Ocupa espaço complementar ao usuário (#9) para não aglomerar na área
      let boxX = isLeftSide ? PITCH.centerX - 6.5 : PITCH.centerX + 6.5;
      if (actor.team === 'home' && context.userPos) {
        if (Math.abs(context.userPos.x - boxX) < 5.5) {
          boxX =
            context.userPos.x < PITCH.centerX
              ? PITCH.centerX + 7.2
              : PITCH.centerX - 7.2;
        }
      }
      const boxY = goalY - attackDirY * 10.2;
      return {
        target: shiftAwayFromMarker({ x: boxX, y: boxY }, opponents),
        urgentRun: true,
      };
    }

    if (isWinger && !carrierOnMyFlank) {
      // Ponta do lado oposto fecha no 2º pau para cruzamentos
      const farPostX = isLeftSide ? PITCH.centerX - 9.2 : PITCH.centerX + 9.2;
      const farPostY = goalY - attackDirY * 11.8;
      return {
        target: shiftAwayFromMarker({ x: farPostX, y: farPostY }, opponents),
        urgentRun: true,
      };
    }

    if (isCentralMid && carrierOnMyFlank) {
      // Volante do lado da bola chega na entrada da meia-lua (rebote / chute de fora)
      const edgeX = PITCH.centerX + (isLeftSide ? -4.5 : 4.5);
      const edgeY = goalY - attackDirY * 20.5;
      return {
        target: shiftAwayFromMarker({ x: edgeX, y: edgeY }, opponents),
        urgentRun: false,
      };
    }
  }

  // 2. CORRIDA EM PROFUNDIDADE ("FACÃO" NAS COSTAS DA ZAGA)
  if (actor.line === 'fwd' && inBuildUpOrMid) {
    const oppBacklineY = getOpponentBacklineY(actor.team, actorsList);
    // Ataca a diagonal entre zagueiro e lateral adversário
    let runX =
      carrierPos.x < PITCH.centerX
        ? PITCH.centerX + 8.5
        : PITCH.centerX - 8.5;
    if (actor.team === 'home' && context.userPos) {
      // Evita cruzar o mesmo corredor do usuário (#9)
      if (Math.abs(context.userPos.x - runX) < 6.0) {
        runX =
          context.userPos.x < PITCH.centerX
            ? Math.min(PITCH.width - 10, context.userPos.x + 12)
            : Math.max(10, context.userPos.x - 12);
      }
    }
    const runY = clamp(
      oppBacklineY + attackDirY * 3.8,
      9.5,
      PITCH.height - 9.5,
    );
    return {
      target: shiftAwayFromMarker({ x: runX, y: runY }, opponents),
      urgentRun: true,
    };
  }

  // 3. OVERLAP LATERAL (ultrapassagem do lateral pelo corredor externo)
  if (isFullback && carrierOnMyFlank && distToGoalY <= 66 && distToGoalY >= 16) {
    const wideX = isLeftSide ? 6.2 : PITCH.width - 6.2;
    const overlapY = clamp(
      carrierPos.y + attackDirY * 11.5,
      11.5,
      PITCH.height - 11.5,
    );
    return {
      target: { x: wideX, y: overlapY },
      urgentRun: true,
    };
  }

  // 4. TRIANGULAÇÃO & DESMARQUE (meia/ponta oferecendo linha de passe limpa)
  if (actor.line === 'mid') {
    const distCarrier = distance(actor, carrierPos);
    if (distCarrier >= 6 && distCarrier <= 28) {
      const sideOffset = isLeftSide ? -9.5 : 9.5;
      const triangleX = isWinger
        ? isLeftSide
          ? Math.min(base.x, 12.5)
          : Math.max(base.x, PITCH.width - 12.5)
        : clamp(carrierPos.x + sideOffset, 8, PITCH.width - 8);
      const triangleY = clamp(
        carrierPos.y + attackDirY * (isWinger ? 9.5 : 5.5),
        10,
        PITCH.height - 10,
      );
      return {
        target: shiftAwayFromMarker({ x: triangleX, y: triangleY }, opponents),
        urgentRun: isWinger && !carrierOnMyFlank,
      };
    }
  }

  return { target: base, urgentRun: false };
}

/**
 * Move os 19 atletas de linha suavemente em direção às suas zonas táticas (e corridas ofensivas G3),
 * aplicando separação leve para evitar sobreposição.
 */
export function stepFormationActors(
  actors: MatchFieldActor[],
  ballPos: Vec2,
  dt: number,
  holdKickoff = false,
  skipIds?: ReadonlySet<string>,
  context?: TacticalFormationContext,
): void {
  const minSeparation = 2.2;

  for (let i = 0; i < actors.length; i++) {
    const actor = actors[i];
    if (skipIds?.has(actor.id)) continue;

    const tactical = holdKickoff
      ? { target: { x: actor.kickoffX, y: actor.kickoffY }, urgentRun: false }
      : computeTacticalTarget(actor, ballPos, context, actors);
    const target = tactical.target;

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

    const adjustedTarget: Vec2 = {
      x: clamp(actor.x + dx, 1.5, PITCH.width - 1.5),
      y: clamp(actor.y + dy, 1.5, PITCH.height - 1.5),
    };

    stepActorLocomotion(actor, adjustedTarget, dt, {
      sprint: !holdKickoff && tactical.urgentRun,
      lookAt: ballPos,
    });
  }
}
