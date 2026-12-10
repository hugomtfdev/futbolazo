import { PITCH } from '@/engine/match/pitch';
import { type TeamSide } from '@/engine/match/matchRules';
import {
  buildShotParams,
  PLAYER_CONSTANTS,
  type PlayerState,
  type ShotStyle,
} from '@/engine/match/player';
import { type MatchFieldActor } from '@/engine/ai/formations';
import {
  GK_CONSTANTS,
  triggerGoalkeeperActionAnim,
  type GoalkeeperState,
} from '@/engine/ai/goalkeeper';
import { computeLeadPassTarget } from '@/engine/ai/teammateAi';
import { kickBall, type BallState } from '@/engine/physics/ball';
import { distance, normalize, type Vec2 } from '@/engine/physics/vector2';
import { angleToDir8 } from '@/engine/renderer/animator';

export type SetPieceKind =
  | 'throw_in'
  | 'corner'
  | 'goal_kick'
  | 'free_kick'
  | 'penalty';

export interface OutOfBoundsDecision {
  kind: SetPieceKind;
  team: TeamSide;
  spot: Vec2;
  side: 'left' | 'right';
}

export interface SetPieceState {
  kind: SetPieceKind;
  team: TeamSide;
  spot: Vec2;
  side: 'left' | 'right';
  /** ID do atleta de linha cobrador (ou null quando o goleiro ou o usuário cobra) */
  takerActorId: string | null;
  takerIsGoalkeeper: boolean;
  /** True quando o usuário (#9) controla diretamente a mira e o chute da falta/pênalti */
  userIsTaker: boolean;
  /** True quando a falta está em distância de finalização direta (barreira armada a 9.15m) */
  isDirectFreeKick: boolean;
  /** IDs dos defensores que formam a barreira oficial de 9.15m */
  wallActorIds: string[];
  elapsed: number;
  duration: number;
  actorTargets: Record<string, Vec2>;
}

export interface SetPieceDeliveryResult {
  kind: SetPieceKind;
  team: TeamSide;
  power: number;
  targetedUser: boolean;
  kickKind?: 'shot' | 'pass' | 'lob_pass';
  shotStyle?: ShotStyle;
}

export const SET_PIECE_CONSTANTS = {
  THROW_IN_DURATION: 1.25,
  CORNER_DURATION: 1.55,
  GOAL_KICK_DURATION: 1.3,
  FREE_KICK_AI_DURATION: 1.6,
  PENALTY_AI_DURATION: 1.45,
  USER_SET_PIECE_TIMEOUT: 18.0,
  MIN_EARLY_TRIGGER: 0.36,
  THROW_IN_MARGIN_Y: 2.2,
  CORNER_INSET: 0.52,
  GOAL_KICK_Y_OFFSET: 5.1,
  GOAL_KICK_X_OFFSET: 4.5,
  OPPONENT_THROW_RESPECT_DIST: 3.4,
  OPPONENT_CORNER_RESPECT_DIST: 5.5,
  FREE_KICK_WALL_DIST: 9.15,
  FREE_KICK_DIRECT_RANGE: 38.0,
  USER_FREE_KICK_TAKE_MAX_Y: 40.0,
  PENALTY_ARC_CLEARANCE: 9.65,
} as const;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Detecta se a bola saiu completamente pelas linhas laterais ou linhas de fundo
 * e determina a bola parada correta conforme o último toque.
 *
 * Orientação do campo:
 * - Time da casa ('home') ataca o Gol Norte (y = 0) e defende o Gol Sul (y = 105).
 * - Time visitante ('away') ataca o Gol Sul (y = 105) e defende o Gol Norte (y = 0).
 */
export function detectOutOfBounds(
  ball: BallState,
  lastTouchTeam: TeamSide | null,
): OutOfBoundsDecision | null {
  if (ball.inGoal !== null) return null;

  const r = ball.radius;
  const overshootLeft = -r - ball.x;
  const overshootRight = ball.x - (PITCH.width + r);
  const overshootTop = -r - ball.y;
  const overshootBottom = ball.y - (PITCH.height + r);

  const maxOverX = Math.max(overshootLeft, overshootRight);
  const maxOverY = Math.max(overshootTop, overshootBottom);

  if (maxOverX <= 0 && maxOverY <= 0) {
    return null;
  }

  const touch: TeamSide = lastTouchTeam ?? 'home';
  const opposite: TeamSide = touch === 'home' ? 'away' : 'home';

  // Saiu pela linha lateral (X) antes da linha de fundo (Y)
  if (maxOverX >= maxOverY) {
    const side: 'left' | 'right' = overshootLeft >= overshootRight ? 'left' : 'right';
    const spotX = side === 'left' ? 0 : PITCH.width;
    const spotY = clamp(
      ball.y,
      SET_PIECE_CONSTANTS.THROW_IN_MARGIN_Y,
      PITCH.height - SET_PIECE_CONSTANTS.THROW_IN_MARGIN_Y,
    );
    return {
      kind: 'throw_in',
      team: opposite,
      spot: { x: spotX, y: spotY },
      side,
    };
  }

  // Saiu pela linha de fundo Norte (y < -r, gol defendido pelo time visitante)
  const side: 'left' | 'right' = ball.x < PITCH.centerX ? 'left' : 'right';
  if (overshootTop >= overshootBottom) {
    if (touch === 'away') {
      // Último toque da defesa/goleiro visitante -> Escanteio para o time da casa!
      return {
        kind: 'corner',
        team: 'home',
        spot: {
          x: side === 'left'
            ? SET_PIECE_CONSTANTS.CORNER_INSET
            : PITCH.width - SET_PIECE_CONSTANTS.CORNER_INSET,
          y: SET_PIECE_CONSTANTS.CORNER_INSET,
        },
        side,
      };
    }

    // Último toque do ataque da casa -> Tiro de meta para o time visitante
    return {
      kind: 'goal_kick',
      team: 'away',
      spot: {
        x: PITCH.centerX + (side === 'left' ? -SET_PIECE_CONSTANTS.GOAL_KICK_X_OFFSET : SET_PIECE_CONSTANTS.GOAL_KICK_X_OFFSET),
        y: SET_PIECE_CONSTANTS.GOAL_KICK_Y_OFFSET,
      },
      side,
    };
  }

  // Saiu pela linha de fundo Sul (y > height + r, gol defendido pelo time da casa)
  if (touch === 'home') {
    // Último toque da defesa/goleiro da casa -> Escanteio para o time visitante!
    return {
      kind: 'corner',
      team: 'away',
      spot: {
        x: side === 'left'
          ? SET_PIECE_CONSTANTS.CORNER_INSET
          : PITCH.width - SET_PIECE_CONSTANTS.CORNER_INSET,
        y: PITCH.height - SET_PIECE_CONSTANTS.CORNER_INSET,
      },
      side,
    };
  }

  // Último toque do ataque visitante -> Tiro de meta para o time da casa
  return {
    kind: 'goal_kick',
    team: 'home',
    spot: {
      x: PITCH.centerX + (side === 'left' ? -SET_PIECE_CONSTANTS.GOAL_KICK_X_OFFSET : SET_PIECE_CONSTANTS.GOAL_KICK_X_OFFSET),
      y: PITCH.height - SET_PIECE_CONSTANTS.GOAL_KICK_Y_OFFSET,
    },
    side,
  };
}

/**
 * Verifica se um ponto está dentro da grande área defendida por `defendingTeam`:
 * - 'away' defende o Gol Norte (y = 0 .. 16.5)
 * - 'home' defende o Gol Sul (y = 88.5 .. 105)
 */
export function isInsideTeamPenaltyArea(
  pos: Vec2,
  defendingTeam: TeamSide,
): boolean {
  const halfBoxW = PITCH.penaltyAreaWidth * 0.5;
  const inX = Math.abs(pos.x - PITCH.centerX) <= halfBoxW;
  if (!inX) return false;
  if (defendingTeam === 'away') {
    return pos.y >= 0 && pos.y <= PITCH.penaltyAreaDepth;
  }
  return pos.y >= PITCH.height - PITCH.penaltyAreaDepth && pos.y <= PITCH.height;
}

/**
 * Converte uma infração cometida por `offendingTeam` em `spot` na decisão oficial
 * de bola parada: Pênalti (dentro da grande área defensiva) ou Falta direta/indireta.
 */
export function createFoulDecision(
  offendingTeam: TeamSide,
  spot: Vec2,
): OutOfBoundsDecision {
  const awardedTeam: TeamSide = offendingTeam === 'home' ? 'away' : 'home';
  const side: 'left' | 'right' = spot.x < PITCH.centerX ? 'left' : 'right';

  if (isInsideTeamPenaltyArea(spot, offendingTeam)) {
    return {
      kind: 'penalty',
      team: awardedTeam,
      spot: {
        x: PITCH.centerX,
        y:
          awardedTeam === 'home'
            ? PITCH.penaltySpotDistance
            : PITCH.height - PITCH.penaltySpotDistance,
      },
      side,
    };
  }

  return {
    kind: 'free_kick',
    team: awardedTeam,
    spot: {
      x: clamp(spot.x, 3.0, PITCH.width - 3.0),
      y: clamp(spot.y, 4.0, PITCH.height - 4.0),
    },
    side,
  };
}

/**
 * Regra geométrica pura para avaliar se um bote ou carrinho atingiu o portador
 * de forma imprudente (por trás ou sem alcançar a bola primeiro), caracterizando falta.
 */
export function isRecklessTackleFoul(params: {
  tackler: Vec2;
  victim: Vec2 & { facing: number };
  ball: Vec2;
  tackleKind: 'stand' | 'slide';
  victimShielding: boolean;
  tackleDir?: Vec2;
}): { foul: boolean; severe: boolean } {
  const { tackler, victim, ball, tackleKind, victimShielding, tackleDir } = params;
  const distToVictim = distance(tackler, victim);
  const distToBall = distance(tackler, ball);

  const approach = tackleDir
    ? normalize(tackleDir)
    : normalize({ x: victim.x - tackler.x, y: victim.y - tackler.y });
  const victimFwd = { x: Math.cos(victim.facing), y: Math.sin(victim.facing) };
  // > 0 indica chegada pelas costas do portador (mesmo sentido que o portador corre/olha)
  const fromBehindDot = approach.x * victimFwd.x + approach.y * victimFwd.y;

  if (tackleKind === 'slide') {
    if (distToVictim <= 1.24) {
      // Carrinho que acerta o jogador longe da bola ou pelas costas sem limpar a bola
      if (distToBall > 1.38) {
        return { foul: true, severe: true };
      }
      if (fromBehindDot > 0.35 && distToBall > 0.96) {
        return { foul: true, severe: true };
      }
    }
    return { foul: false, severe: false };
  }

  // Bote em pé: só é falta se vier claramente pelas costas/atropelando escudo sem chegar na bola
  if (distToVictim <= 1.02 && distToBall > 0.88) {
    if ((victimShielding && fromBehindDot > 0.3) || fromBehindDot > 0.62) {
      return { foul: true, severe: false };
    }
  }
  return { foul: false, severe: false };
}

function selectFreeKickTaker(
  actors: MatchFieldActor[],
  team: TeamSide,
  spot: Vec2,
): MatchFieldActor | null {
  const candidates = actors.filter((a) => a.team === team);
  if (candidates.length === 0) return null;

  const preferredOrder = ['LS', 'RS', 'LCM', 'RCM', 'LM', 'RM'];
  const attackingNorth = team === 'home';
  const goalY = attackingNorth ? 0 : PITCH.height;
  const distToGoal = Math.hypot(spot.x - PITCH.centerX, spot.y - goalY);

  if (distToGoal <= SET_PIECE_CONSTANTS.FREE_KICK_DIRECT_RANGE) {
    for (const role of preferredOrder) {
      const found = candidates.find((a) => a.role === role);
      if (found) return found;
    }
  }

  // Falta longe no campo de defesa: o defensor/meia mais próximo cobra rápido
  let best = candidates[0];
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = distance(c, spot);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

function selectPenaltyTaker(
  actors: MatchFieldActor[],
  team: TeamSide,
): MatchFieldActor | null {
  const candidates = actors.filter((a) => a.team === team);
  if (candidates.length === 0) return null;
  for (const role of ['RS', 'LS', 'RCM', 'LCM']) {
    const found = candidates.find((a) => a.role === role);
    if (found) return found;
  }
  return candidates[0];
}

function selectThrowInTaker(
  actors: MatchFieldActor[],
  team: TeamSide,
  spot: Vec2,
  side: 'left' | 'right',
): MatchFieldActor | null {
  const candidates = actors.filter((a) => a.team === team);
  if (candidates.length === 0) return null;

  // Preferência natural pelos laterais e pontas do lado correspondente
  const preferredRoles =
    team === 'home'
      ? side === 'left'
        ? ['LB', 'LM']
        : ['RB', 'RM']
      : side === 'left'
        ? ['RB', 'RM']
        : ['LB', 'LM'];

  let best: MatchFieldActor = candidates[0];
  let bestScore = Infinity;

  for (const actor of candidates) {
    const dist = distance(actor, spot);
    const roleBonus = preferredRoles.includes(actor.role) ? -14 : 0;
    const score = dist + roleBonus;
    if (score < bestScore) {
      bestScore = score;
      best = actor;
    }
  }

  return best;
}

function selectCornerTaker(
  actors: MatchFieldActor[],
  team: TeamSide,
  side: 'left' | 'right',
): MatchFieldActor | null {
  const candidates = actors.filter((a) => a.team === team);
  if (candidates.length === 0) return null;

  const preferredOrder =
    team === 'home'
      ? side === 'left'
        ? ['LM', 'LCM', 'LB']
        : ['RM', 'RCM', 'RB']
      : side === 'left'
        ? ['RM', 'RCM', 'RB']
        : ['LM', 'LCM', 'LB'];

  for (const role of preferredOrder) {
    const found = candidates.find((a) => a.role === role);
    if (found) return found;
  }

  return candidates[0];
}

function resetGoalkeeperForSetPiece(gk: GoalkeeperState, x: number, y: number, lookAt: Vec2): void {
  gk.x = x;
  gk.y = y;
  gk.vx = 0;
  gk.vy = 0;
  gk.diving = false;
  gk.diveTimer = 0;
  gk.diveDirX = 0;
  gk.saveCooldown = 0;
  gk.hasBall = false;
  gk.holdTimer = 0;
  gk.sweeperActive = false;
  gk.moveAnimState = 'idle';
  gk.reach = GK_CONSTANTS.BASE_REACH;
  gk.facing = Math.atan2(lookAt.y - y, lookAt.x - x);
}

function snapActor(actor: MatchFieldActor, pos: Vec2, lookAt: Vec2): void {
  actor.x = pos.x;
  actor.y = pos.y;
  actor.vx = 0;
  actor.vy = 0;
  actor.hasBall = false;
  actor.holdBallTimer = 0;
  actor.kickCooldown = 0;
  actor.kickAnimTimer = 0;
  actor.firstTouchTimer = 0;
  actor.dribbleTouchTimer = 0;
  actor.headerJumpTimer = 0;
  actor.tackleImmunityTimer = 0;
  actor.tackleTimer = 0;
  actor.tackleCooldown = 0;
  actor.gait = 'idle';
  actor.facing = Math.atan2(lookAt.y - pos.y, lookAt.x - pos.x);
  actor.facingDir8 = angleToDir8(actor.facing);
}

function buildCornerPositions(
  decision: OutOfBoundsDecision,
  actors: MatchFieldActor[],
  takerId: string | null,
): Record<string, Vec2> {
  const targets: Record<string, Vec2> = {};
  const attackingNorth = decision.team === 'home';
  const boxSign = attackingNorth ? 1 : -1;
  const goalY = attackingNorth ? 0 : PITCH.height;
  const sideSign = decision.side === 'left' ? -1 : 1;

  // Slots de ataque na área (1º pau, marca do pênalti, 2º pau, entrada da área, cobertura defensiva)
  const attackSlots: Vec2[] = [
    { x: PITCH.centerX + sideSign * 4.2, y: goalY + boxSign * 8.2 },
    { x: PITCH.centerX, y: goalY + boxSign * 11.4 },
    { x: PITCH.centerX - sideSign * 5.2, y: goalY + boxSign * 9.5 },
    { x: PITCH.centerX + sideSign * 2.2, y: goalY + boxSign * 15.8 },
    { x: PITCH.centerX - sideSign * 7.8, y: goalY + boxSign * 15.0 },
    { x: PITCH.centerX + sideSign * 11.5, y: goalY + boxSign * 17.5 },
    { x: PITCH.centerX - 11, y: goalY + boxSign * 36 },
    { x: PITCH.centerX + 11, y: goalY + boxSign * 36 },
    { x: PITCH.centerX, y: goalY + boxSign * 46 },
  ];

  // Slots de defesa na área (trave perto, pequena área, marcação zona central, rebote e 1-2 contra-ataque)
  const defendSlots: Vec2[] = [
    { x: PITCH.centerX + sideSign * 3.8, y: goalY + boxSign * 5.2 },
    { x: PITCH.centerX, y: goalY + boxSign * 7.4 },
    { x: PITCH.centerX - sideSign * 4.5, y: goalY + boxSign * 6.8 },
    { x: PITCH.centerX + sideSign * 1.6, y: goalY + boxSign * 10.6 },
    { x: PITCH.centerX - sideSign * 2.6, y: goalY + boxSign * 12.2 },
    { x: PITCH.centerX + sideSign * 7.5, y: goalY + boxSign * 12.0 },
    { x: PITCH.centerX - sideSign * 7.5, y: goalY + boxSign * 13.8 },
    { x: PITCH.centerX, y: goalY + boxSign * 17.8 },
    { x: PITCH.centerX - 9, y: goalY + boxSign * 34 },
    { x: PITCH.centerX + 9, y: goalY + boxSign * 38 },
  ];

  let atkIdx = 0;
  let defIdx = 0;

  // Zagueiros/atacantes vão para dentro da área; laterais cobrem contra-ataque
  const attackers = actors
    .filter((a) => a.team === decision.team && a.id !== takerId)
    .sort((a, b) => {
      const rank = (m: MatchFieldActor) =>
        m.line === 'fwd' ? 0 : m.role === 'LCB' || m.role === 'RCB' ? 1 : m.line === 'mid' ? 2 : 3;
      return rank(a) - rank(b);
    });

  for (const actor of attackers) {
    const slot = attackSlots[Math.min(atkIdx, attackSlots.length - 1)];
    targets[actor.id] = { x: slot.x, y: slot.y };
    atkIdx++;
  }

  const defenders = actors
    .filter((a) => a.team !== decision.team)
    .sort((a, b) => {
      const rank = (m: MatchFieldActor) =>
        m.line === 'def' ? 0 : m.line === 'mid' ? 1 : 2;
      return rank(a) - rank(b);
    });

  for (const actor of defenders) {
    const slot = defendSlots[Math.min(defIdx, defendSlots.length - 1)];
    targets[actor.id] = { x: slot.x, y: slot.y };
    defIdx++;
  }

  return targets;
}

function buildGoalKickPositions(
  decision: OutOfBoundsDecision,
  actors: MatchFieldActor[],
): Record<string, Vec2> {
  const targets: Record<string, Vec2> = {};
  const kickFromNorth = decision.team === 'away';

  for (const actor of actors) {
    const isKickingTeam = actor.team === decision.team;
    let targetX = actor.anchorX;
    let targetY = actor.anchorY;

    if (kickFromNorth) {
      // Tiro de meta visitante (Norte -> Sul)
      if (isKickingTeam) {
        if (actor.line === 'def') {
          targetY = 17.5;
          targetX = actor.anchorX < PITCH.centerX ? Math.max(8, actor.anchorX - 3) : Math.min(PITCH.width - 8, actor.anchorX + 3);
        } else if (actor.line === 'mid') {
          targetY = 38;
        } else {
          targetY = 55;
        }
      } else {
        // Time da casa aguarda fora da grande área Norte (y >= 20)
        if (actor.line === 'fwd') {
          targetY = 23;
        } else if (actor.line === 'mid') {
          targetY = 44;
        } else {
          targetY = 66;
        }
      }
    } else {
      // Tiro de meta da casa (Sul -> Norte)
      if (isKickingTeam) {
        if (actor.line === 'def') {
          targetY = PITCH.height - 17.5;
          targetX = actor.anchorX < PITCH.centerX ? Math.max(8, actor.anchorX - 3) : Math.min(PITCH.width - 8, actor.anchorX + 3);
        } else if (actor.line === 'mid') {
          targetY = PITCH.height - 38;
        } else {
          targetY = PITCH.height - 55;
        }
      } else {
        // Time visitante aguarda fora da grande área Sul (y <= 85)
        if (actor.line === 'fwd') {
          targetY = PITCH.height - 23;
        } else if (actor.line === 'mid') {
          targetY = PITCH.height - 44;
        } else {
          targetY = PITCH.height - 66;
        }
      }
    }

    targets[actor.id] = {
      x: clamp(targetX, 5, PITCH.width - 5),
      y: clamp(targetY, 6, PITCH.height - 6),
    };
  }

  return targets;
}

function buildThrowInPositions(
  decision: OutOfBoundsDecision,
  actors: MatchFieldActor[],
  takerId: string | null,
): Record<string, Vec2> {
  const targets: Record<string, Vec2> = {};
  const inwardDir = decision.side === 'left' ? 1 : -1;
  const attackDirY = decision.team === 'home' ? -1 : 1;

  // 3 opções de linha de passe para o cobrador da lateral
  const teammates = actors
    .filter((a) => a.team === decision.team && a.id !== takerId)
    .sort((a, b) => distance(a, decision.spot) - distance(b, decision.spot));

  const optionOffsets: Vec2[] = [
    { x: inwardDir * 7.5, y: attackDirY * 5.8 }, // opção pela linha à frente
    { x: inwardDir * 11.5, y: attackDirY * 0.5 }, // opção por dentro
    { x: inwardDir * 7.5, y: -attackDirY * 6.5 }, // opção de segurança atrás
  ];

  teammates.forEach((ally, idx) => {
    if (idx < optionOffsets.length) {
      const off = optionOffsets[idx];
      targets[ally.id] = {
        x: clamp(decision.spot.x + off.x, 4.5, PITCH.width - 4.5),
        y: clamp(decision.spot.y + off.y, 6, PITCH.height - 6),
      };
    } else {
      // Demais companheiros basculam suavemente para o lado da bola
      const shiftX = (decision.spot.x - PITCH.centerX) * 0.25;
      const shiftY = (decision.spot.y - PITCH.centerY) * 0.35;
      targets[ally.id] = {
        x: clamp(ally.anchorX + shiftX, 5, PITCH.width - 5),
        y: clamp(ally.anchorY + shiftY, 7, PITCH.height - 7),
      };
    }
  });

  // Adversários acompanham a basculação respeitando distância mínima do lateral
  const opponents = actors.filter((a) => a.team !== decision.team);
  for (const opp of opponents) {
    const shiftX = (decision.spot.x - PITCH.centerX) * 0.28;
    const shiftY = (decision.spot.y - PITCH.centerY) * 0.36;
    let tx = clamp(opp.anchorX + shiftX, 5, PITCH.width - 5);
    let ty = clamp(opp.anchorY + shiftY, 7, PITCH.height - 7);

    const dx = tx - decision.spot.x;
    const dy = ty - decision.spot.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 6.0) {
      tx = clamp(decision.spot.x + inwardDir * 6.8, 5, PITCH.width - 5);
      ty = clamp(decision.spot.y + (dy >= 0 ? 2.5 : -2.5), 7, PITCH.height - 7);
    }

    targets[opp.id] = { x: tx, y: ty };
  }

  return targets;
}

function buildFreeKickPositions(
  decision: OutOfBoundsDecision,
  actors: MatchFieldActor[],
  takerId: string | null,
): { targets: Record<string, Vec2>; wallActorIds: string[]; isDirect: boolean } {
  const targets: Record<string, Vec2> = {};
  const wallActorIds: string[] = [];

  const attackingNorth = decision.team === 'home';
  const goalY = attackingNorth ? 0 : PITCH.height;
  const goalCenter: Vec2 = { x: PITCH.centerX, y: goalY };
  const toGoal = { x: goalCenter.x - decision.spot.x, y: goalCenter.y - decision.spot.y };
  const distToGoal = Math.hypot(toGoal.x, toGoal.y);
  const dirToGoal = normalize(toGoal);
  const perp = { x: -dirToGoal.y, y: dirToGoal.x };

  const isDirect = distToGoal <= SET_PIECE_CONSTANTS.FREE_KICK_DIRECT_RANGE;
  const minRespectDist = SET_PIECE_CONSTANTS.FREE_KICK_WALL_DIST;

  const defenders = actors.filter((a) => a.team !== decision.team);
  const attackers = actors.filter(
    (a) => a.team === decision.team && a.id !== takerId,
  );

  // 1. Barreira oficial de defensores a 9.15m quando a falta está em zona de perigo
  if (isDirect && distToGoal > 11.5) {
    const lateralAngle = Math.abs(decision.spot.x - PITCH.centerX);
    const wallSize =
      distToGoal <= 23 && lateralAngle <= 12
        ? 4
        : distToGoal <= 30 && lateralAngle <= 18
          ? 3
          : 2;

    // Prefere meias e atacantes ou defensores próximos para compor a barreira
    const wallCandidates = [...defenders].sort((a, b) => {
      const rank = (m: MatchFieldActor) => (m.line === 'mid' ? 0 : m.line === 'def' ? 1 : 2);
      const rDiff = rank(a) - rank(b);
      if (rDiff !== 0) return rDiff;
      return distance(a, decision.spot) - distance(b, decision.spot);
    });

    const chosenWall = wallCandidates.slice(0, Math.min(wallSize, wallCandidates.length));
    const wallDist = Math.min(minRespectDist, Math.max(6.2, distToGoal - 3.2));
    // Desloca levemente a barreira para cobrir o 1º pau (lado da bola)
    const nearPostBias = decision.spot.x < PITCH.centerX ? -0.45 : 0.45;
    const wallCenter: Vec2 = {
      x: clamp(decision.spot.x + dirToGoal.x * wallDist + nearPostBias, 4, PITCH.width - 4),
      y: clamp(decision.spot.y + dirToGoal.y * wallDist, 3.2, PITCH.height - 3.2),
    };
    const spacing = 0.86;
    const midIdx = (chosenWall.length - 1) * 0.5;

    chosenWall.forEach((def, idx) => {
      const offset = (idx - midIdx) * spacing;
      wallActorIds.push(def.id);
      targets[def.id] = {
        x: clamp(wallCenter.x + perp.x * offset, 3.0, PITCH.width - 3.0),
        y: clamp(wallCenter.y + perp.y * offset, 2.8, PITCH.height - 2.8),
      };
    });
  }

  // 2. Demais defensores marcam área/rebote respeitando >= 9.15m da bola
  const boxSign = attackingNorth ? 1 : -1;
  const remainingDefs = defenders.filter((d) => !wallActorIds.includes(d.id));
  remainingDefs.forEach((def, idx) => {
    let tx = def.anchorX;
    let ty = def.anchorY;
    if (isDirect) {
      const spreadX = (idx - (remainingDefs.length - 1) * 0.5) * 6.2;
      tx = clamp(PITCH.centerX + spreadX, 7, PITCH.width - 7);
      ty = clamp(goalY + boxSign * (8.5 + (idx % 3) * 3.8), 5, PITCH.height - 5);
    } else {
      const shiftY = (decision.spot.y - PITCH.centerY) * 0.35;
      ty = clamp(def.anchorY + shiftY, 7, PITCH.height - 7);
    }

    const dx = tx - decision.spot.x;
    const dy = ty - decision.spot.y;
    const d = Math.hypot(dx, dy);
    if (d < minRespectDist + 0.4) {
      const pushDir = d > 0.01 ? { x: dx / d, y: dy / d } : dirToGoal;
      tx = clamp(decision.spot.x + pushDir.x * (minRespectDist + 0.9), 4, PITCH.width - 4);
      ty = clamp(decision.spot.y + pushDir.y * (minRespectDist + 0.9), 4, PITCH.height - 4);
    }
    targets[def.id] = { x: tx, y: ty };
  });

  // 3. Companheiros do cobrador: opção curta ao lado + alvos na área + cobertura defensiva
  attackers.forEach((ally, idx) => {
    if (idx === 0) {
      // Opção curta para cobrança ensaiada/toque
      const sideSign = decision.spot.x < PITCH.centerX ? 1 : -1;
      targets[ally.id] = {
        x: clamp(decision.spot.x + sideSign * 6.5, 5, PITCH.width - 5),
        y: clamp(decision.spot.y + (attackingNorth ? 1.5 : -1.5), 6, PITCH.height - 6),
      };
    } else if (isDirect && idx <= 4) {
      // Presença para rebote ou cruzamento na grande área
      const slotX = PITCH.centerX + (idx - 2.5) * 5.6;
      const slotY = goalY + boxSign * (9.5 + (idx % 2) * 4.5);
      targets[ally.id] = {
        x: clamp(slotX, 7, PITCH.width - 7),
        y: clamp(slotY, 5.5, PITCH.height - 5.5),
      };
    } else {
      const shiftY = (decision.spot.y - PITCH.centerY) * 0.3;
      targets[ally.id] = {
        x: clamp(ally.anchorX, 6, PITCH.width - 6),
        y: clamp(ally.anchorY + shiftY, 7, PITCH.height - 7),
      };
    }
  });

  return { targets, wallActorIds, isDirect };
}

function buildPenaltyPositions(
  decision: OutOfBoundsDecision,
  actors: MatchFieldActor[],
  takerId: string | null,
): Record<string, Vec2> {
  const targets: Record<string, Vec2> = {};
  const attackingNorth = decision.team === 'home';
  const boxEdgeY = attackingNorth
    ? PITCH.penaltyAreaDepth + 1.4
    : PITCH.height - PITCH.penaltyAreaDepth - 1.4;
  const minArcDist = SET_PIECE_CONSTANTS.PENALTY_ARC_CLEARANCE;

  const others = actors.filter((a) => a.id !== takerId);
  const homeOthers = others.filter((a) => a.team === decision.team);
  const awayOthers = others.filter((a) => a.team !== decision.team);

  const placeOnArcLine = (list: MatchFieldActor[], xStart: number, xStep: number, rowOffsetY: number) => {
    list.forEach((actor, idx) => {
      let tx = clamp(xStart + idx * xStep, 6, PITCH.width - 6);
      let ty = boxEdgeY + (attackingNorth ? rowOffsetY : -rowOffsetY);
      const dx = tx - decision.spot.x;
      const dy = ty - decision.spot.y;
      const dist = Math.hypot(dx, dy);
      if (dist < minArcDist) {
        const pushY = Math.sqrt(Math.max(0.1, minArcDist * minArcDist - dx * dx));
        ty = decision.spot.y + (attackingNorth ? pushY + 0.35 : -pushY - 0.35);
      }
      targets[actor.id] = {
        x: clamp(tx, 5, PITCH.width - 5),
        y: clamp(ty, 5, PITCH.height - 5),
      };
    });
  };

  // Atacantes e defensores alinhados na meia-lua fora da área esperando rebote
  placeOnArcLine(homeOthers.slice(0, 5), PITCH.centerX - 16, 8.0, 0.2);
  placeOnArcLine(homeOthers.slice(5), PITCH.centerX - 12, 8.0, 9.5);
  placeOnArcLine(awayOthers.slice(0, 6), PITCH.centerX - 18, 7.2, 1.3);
  placeOnArcLine(awayOthers.slice(6), PITCH.centerX - 10, 6.8, 7.2);

  return targets;
}

/**
 * Configura instantaneamente a bola, o cobrador e o posicionamento tático
 * para lateral, escanteio, tiro de meta, falta (com barreira) ou pênalti.
 */
export function createSetPieceSetup(
  decision: OutOfBoundsDecision,
  actors: MatchFieldActor[],
  player: PlayerState,
  awayGoalkeeper: GoalkeeperState,
  homeGoalkeeper: GoalkeeperState,
  ball: BallState,
  aiOnly = false,
): SetPieceState {
  // Posiciona a bola parada no ponto oficial
  ball.x = decision.spot.x;
  ball.y = decision.spot.y;
  ball.z = decision.kind === 'throw_in' ? 1.1 : 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.spin = 0;
  ball.topspin = 0;
  ball.inGoal = null;
  ball.trail = [];

  // Limpa posse e carregamento do jogador
  player.hasBall = false;
  player.isCharging = false;
  player.chargeTime = 0;
  player.isChargingPass = false;
  player.passChargeTime = 0;
  player.bufferedAction = null;
  player.tackleTimer = 0;
  player.tackleRecoverTimer = 0;
  player.vx = 0;
  player.vy = 0;

  let takerActorId: string | null = null;
  let takerIsGoalkeeper = false;
  let userIsTaker = false;
  let isDirectFreeKick = false;
  let wallActorIds: string[] = [];
  let duration: number = SET_PIECE_CONSTANTS.THROW_IN_DURATION;
  let actorTargets: Record<string, Vec2> = {};

  if (decision.kind === 'throw_in') {
    duration = SET_PIECE_CONSTANTS.THROW_IN_DURATION;
    const taker = selectThrowInTaker(actors, decision.team, decision.spot, decision.side);
    if (taker) {
      takerActorId = taker.id;
      const takerPos: Vec2 = {
        x: decision.side === 'left' ? -0.7 : PITCH.width + 0.7,
        y: decision.spot.y,
      };
      const lookIntoField: Vec2 = {
        x: PITCH.centerX,
        y: decision.spot.y,
      };
      snapActor(taker, takerPos, lookIntoField);
    }

    actorTargets = buildThrowInPositions(decision, actors, takerActorId);
    for (const actor of actors) {
      if (actor.id === takerActorId) continue;
      const target = actorTargets[actor.id];
      if (target) {
        snapActor(actor, target, decision.spot);
      }
    }

    // Reposiciona usuário se estiver colado em lateral adversário ou fora do campo
    player.x = clamp(player.x, 2.2, PITCH.width - 2.2);
    player.y = clamp(player.y, 2.2, PITCH.height - 2.2);
    if (decision.team === 'away') {
      const dist = distance(player, decision.spot);
      if (dist < SET_PIECE_CONSTANTS.OPPONENT_THROW_RESPECT_DIST) {
        const inward = decision.side === 'left' ? 1 : -1;
        player.x = clamp(
          decision.spot.x + inward * (SET_PIECE_CONSTANTS.OPPONENT_THROW_RESPECT_DIST + 0.8),
          3,
          PITCH.width - 3,
        );
      }
    }

    resetGoalkeeperForSetPiece(
      awayGoalkeeper,
      PITCH.centerX,
      GK_CONSTANTS.BASE_Y,
      decision.spot,
    );
    resetGoalkeeperForSetPiece(
      homeGoalkeeper,
      PITCH.centerX,
      PITCH.height - GK_CONSTANTS.BASE_Y,
      decision.spot,
    );
  } else if (decision.kind === 'corner') {
    duration = SET_PIECE_CONSTANTS.CORNER_DURATION;
    const taker = selectCornerTaker(actors, decision.team, decision.side);
    const boxCenter: Vec2 = {
      x: PITCH.centerX,
      y: decision.team === 'home' ? 10.5 : PITCH.height - 10.5,
    };

    if (taker) {
      takerActorId = taker.id;
      const takerPos: Vec2 = {
        x: decision.side === 'left' ? -0.45 : PITCH.width + 0.45,
        y: decision.team === 'home' ? -0.45 : PITCH.height + 0.45,
      };
      snapActor(taker, takerPos, boxCenter);
    }

    actorTargets = buildCornerPositions(decision, actors, takerActorId);
    for (const actor of actors) {
      if (actor.id === takerActorId) continue;
      const target = actorTargets[actor.id];
      if (target) {
        snapActor(actor, target, decision.spot);
      }
    }

    // Posiciona o usuário em ponto emocionante na área (se for escanteio a favor e estiver longe)
    if (decision.team === 'home') {
      if (player.y > 24 || Math.abs(player.x - PITCH.centerX) > 22) {
        player.x = PITCH.centerX + (decision.side === 'left' ? 2.5 : -2.5);
        player.y = 13.8;
      } else {
        player.x = clamp(player.x, 6, PITCH.width - 6);
        player.y = clamp(player.y, 4.5, 22);
      }
    } else {
      player.x = clamp(player.x, 3, PITCH.width - 3);
      player.y = clamp(player.y, 3, PITCH.height - 4);
      if (distance(player, decision.spot) < SET_PIECE_CONSTANTS.OPPONENT_CORNER_RESPECT_DIST) {
        player.x = PITCH.centerX;
        player.y = PITCH.height - 20;
      }
    }
    player.facing = Math.atan2(decision.spot.y - player.y, decision.spot.x - player.x);

    resetGoalkeeperForSetPiece(
      awayGoalkeeper,
      PITCH.centerX + (decision.team === 'home' && decision.side === 'left' ? -1.4 : decision.team === 'home' ? 1.4 : 0),
      GK_CONSTANTS.BASE_Y + (decision.team === 'home' ? 0.5 : 0),
      decision.spot,
    );
    resetGoalkeeperForSetPiece(
      homeGoalkeeper,
      PITCH.centerX + (decision.team === 'away' && decision.side === 'left' ? -1.4 : decision.team === 'away' ? 1.4 : 0),
      PITCH.height - GK_CONSTANTS.BASE_Y - (decision.team === 'away' ? 0.5 : 0),
      decision.spot,
    );
  } else if (decision.kind === 'free_kick') {
    const attackingNorth = decision.team === 'home';
    const goalY = attackingNorth ? 0 : PITCH.height;
    const goalCenter: Vec2 = { x: PITCH.centerX, y: goalY };
    const dirToGoal = normalize({
      x: goalCenter.x - decision.spot.x,
      y: goalCenter.y - decision.spot.y,
    });

    // Em falta ofensiva a favor da casa (no modo humano), o usuário (#9) assume a cobrança!
    const userTakesFk =
      !aiOnly &&
      decision.team === 'home' &&
      decision.spot.y <= SET_PIECE_CONSTANTS.USER_FREE_KICK_TAKE_MAX_Y;

    if (userTakesFk) {
      userIsTaker = true;
      duration = SET_PIECE_CONSTANTS.USER_SET_PIECE_TIMEOUT;
      player.x = clamp(decision.spot.x - dirToGoal.x * 1.45, 2.2, PITCH.width - 2.2);
      player.y = clamp(decision.spot.y - dirToGoal.y * 1.45, 2.2, PITCH.height - 2.2);
      player.facing = Math.atan2(dirToGoal.y, dirToGoal.x);
      player.facingDir8 = angleToDir8(player.facing);
    } else {
      duration = SET_PIECE_CONSTANTS.FREE_KICK_AI_DURATION;
      const taker = selectFreeKickTaker(actors, decision.team, decision.spot);
      if (taker) {
        takerActorId = taker.id;
        const takerPos: Vec2 = {
          x: clamp(decision.spot.x - dirToGoal.x * 1.4, 2.2, PITCH.width - 2.2),
          y: clamp(decision.spot.y - dirToGoal.y * 1.4, 2.2, PITCH.height - 2.2),
        };
        snapActor(taker, takerPos, goalCenter);
      }
    }

    const fkLayout = buildFreeKickPositions(decision, actors, takerActorId);
    actorTargets = fkLayout.targets;
    wallActorIds = fkLayout.wallActorIds;
    isDirectFreeKick = fkLayout.isDirect;

    for (const actor of actors) {
      if (actor.id === takerActorId) continue;
      const target = actorTargets[actor.id];
      if (target) {
        snapActor(actor, target, decision.spot);
      }
    }

    if (!userTakesFk) {
      player.x = clamp(player.x, 3, PITCH.width - 3);
      player.y = clamp(player.y, 4, PITCH.height - 4);
      if (decision.team === 'away') {
        // Respeita a distância regulamentar de 9.15m em faltas adversárias
        const dx = player.x - decision.spot.x;
        const dy = player.y - decision.spot.y;
        const d = Math.hypot(dx, dy);
        if (d < SET_PIECE_CONSTANTS.FREE_KICK_WALL_DIST + 0.4) {
          const pushDir =
            d > 0.01 ? { x: dx / d, y: dy / d } : { x: 0, y: -1 };
          player.x = clamp(
            decision.spot.x + pushDir.x * (SET_PIECE_CONSTANTS.FREE_KICK_WALL_DIST + 0.8),
            3.5,
            PITCH.width - 3.5,
          );
          player.y = clamp(
            decision.spot.y + pushDir.y * (SET_PIECE_CONSTANTS.FREE_KICK_WALL_DIST + 0.8),
            4.5,
            PITCH.height - 4.5,
          );
        }
      }
      player.facing = Math.atan2(decision.spot.y - player.y, decision.spot.x - player.x);
      player.facingDir8 = angleToDir8(player.facing);
    }

    // Goleiro que defende falta direta desloca levemente para cobrir o canto aberto da barreira
    const farPostShift = isDirectFreeKick
      ? decision.spot.x < PITCH.centerX
        ? 1.15
        : -1.15
      : 0;
    resetGoalkeeperForSetPiece(
      awayGoalkeeper,
      PITCH.centerX + (decision.team === 'home' ? farPostShift : 0),
      GK_CONSTANTS.BASE_Y,
      decision.spot,
    );
    resetGoalkeeperForSetPiece(
      homeGoalkeeper,
      PITCH.centerX + (decision.team === 'away' ? farPostShift : 0),
      PITCH.height - GK_CONSTANTS.BASE_Y,
      decision.spot,
    );
  } else if (decision.kind === 'penalty') {
    const attackingNorth = decision.team === 'home';
    const goalCenter: Vec2 = {
      x: PITCH.centerX,
      y: attackingNorth ? 0 : PITCH.height,
    };

    if (!aiOnly && decision.team === 'home') {
      userIsTaker = true;
      duration = SET_PIECE_CONSTANTS.USER_SET_PIECE_TIMEOUT;
      player.x = decision.spot.x;
      player.y = decision.spot.y + 1.6;
      player.facing = -Math.PI / 2;
      player.facingDir8 = angleToDir8(player.facing);
    } else {
      duration = SET_PIECE_CONSTANTS.PENALTY_AI_DURATION;
      const taker = selectPenaltyTaker(actors, decision.team);
      if (taker) {
        takerActorId = taker.id;
        snapActor(
          taker,
          {
            x: decision.spot.x,
            y: decision.spot.y + (attackingNorth ? 1.6 : -1.6),
          },
          goalCenter,
        );
      }
    }

    actorTargets = buildPenaltyPositions(decision, actors, takerActorId);
    for (const actor of actors) {
      if (actor.id === takerActorId) continue;
      const target = actorTargets[actor.id];
      if (target) {
        snapActor(actor, target, decision.spot);
      }
    }

    if (!userIsTaker) {
      // No pênalti adversário, mantém o usuário fora da área Sul aguardando rebote/contra-ataque
      player.x = PITCH.centerX - 8;
      player.y = PITCH.height - PITCH.penaltyAreaDepth - 4.0;
      player.facing = Math.atan2(decision.spot.y - player.y, decision.spot.x - player.x);
      player.facingDir8 = angleToDir8(player.facing);
    }

    // Goleiro defensor cravado na linha do gol, centralizado
    resetGoalkeeperForSetPiece(
      awayGoalkeeper,
      PITCH.centerX,
      attackingNorth ? 0.68 : GK_CONSTANTS.BASE_Y,
      decision.spot,
    );
    resetGoalkeeperForSetPiece(
      homeGoalkeeper,
      PITCH.centerX,
      attackingNorth ? PITCH.height - GK_CONSTANTS.BASE_Y : PITCH.height - 0.68,
      decision.spot,
    );
  } else {
    // Tiro de meta
    duration = SET_PIECE_CONSTANTS.GOAL_KICK_DURATION;
    takerIsGoalkeeper = true;
    actorTargets = buildGoalKickPositions(decision, actors);

    for (const actor of actors) {
      const target = actorTargets[actor.id];
      if (target) {
        snapActor(actor, target, decision.spot);
      }
    }

    if (decision.team === 'away') {
      // Goleiro visitante cobra no Gol Norte
      resetGoalkeeperForSetPiece(
        awayGoalkeeper,
        decision.spot.x,
        decision.spot.y - 1.1,
        { x: PITCH.centerX, y: PITCH.centerY },
      );
      resetGoalkeeperForSetPiece(
        homeGoalkeeper,
        PITCH.centerX,
        PITCH.height - GK_CONSTANTS.BASE_Y,
        decision.spot,
      );
      // Usuário não pode invadir a grande área adversária no tiro de meta deles
      player.x = clamp(player.x, 5, PITCH.width - 5);
      player.y = Math.max(PITCH.penaltyAreaDepth + 3.0, clamp(player.y, 19.5, PITCH.height - 5));
    } else {
      // Goleiro da casa cobra no Gol Sul
      resetGoalkeeperForSetPiece(
        homeGoalkeeper,
        decision.spot.x,
        decision.spot.y + 1.1,
        { x: PITCH.centerX, y: PITCH.centerY },
      );
      resetGoalkeeperForSetPiece(
        awayGoalkeeper,
        PITCH.centerX,
        GK_CONSTANTS.BASE_Y,
        decision.spot,
      );
      // Traz o centroavante para uma zona jogável do meio-campo se estiver muito colado no fundo
      player.x = clamp(player.x, 5, PITCH.width - 5);
      player.y = clamp(player.y, 26, PITCH.height - 20);
    }
    player.facing = Math.atan2(decision.spot.y - player.y, decision.spot.x - player.x);
  }

  return {
    kind: decision.kind,
    team: decision.team,
    spot: { x: decision.spot.x, y: decision.spot.y },
    side: decision.side,
    takerActorId,
    takerIsGoalkeeper,
    userIsTaker,
    isDirectFreeKick,
    wallActorIds,
    elapsed: 0,
    duration,
    actorTargets,
  };
}

/**
 * Mantém os atletas de linha posicionados nos slots da bola parada durante a contagem,
 * garantindo que o cobrador fique ancorado olhando para o campo.
 */
export function stepSetPieceActors(
  setPiece: SetPieceState,
  actors: MatchFieldActor[],
  dt: number,
): void {
  for (const actor of actors) {
    if (actor.kickAnimTimer > 0) {
      actor.kickAnimTimer = Math.max(0, actor.kickAnimTimer - dt);
    }
    if (actor.firstTouchTimer > 0) {
      actor.firstTouchTimer = Math.max(0, actor.firstTouchTimer - dt);
    }
    if (actor.headerJumpTimer > 0) {
      actor.headerJumpTimer = Math.max(0, actor.headerJumpTimer - dt);
    }

    if (actor.id === setPiece.takerActorId) {
      actor.vx = 0;
      actor.vy = 0;
      actor.gait = 'idle';
      const lookTarget: Vec2 =
        setPiece.kind === 'penalty' || setPiece.kind === 'free_kick'
          ? {
              x: PITCH.centerX,
              y: setPiece.team === 'home' ? 0 : PITCH.height,
            }
          : { x: PITCH.centerX, y: PITCH.centerY };
      actor.facing = Math.atan2(
        lookTarget.y - actor.y,
        lookTarget.x - actor.x,
      );
      actor.facingDir8 = angleToDir8(actor.facing);
      continue;
    }

    const target = setPiece.actorTargets[actor.id];
    if (!target) continue;

    const dx = target.x - actor.x;
    const dy = target.y - actor.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.2) {
      const spd = Math.min(actor.maxSpeed * 0.7, dist * 3.5);
      actor.vx = (dx / dist) * spd;
      actor.vy = (dy / dist) * spd;
      actor.x = clamp(actor.x + actor.vx * dt, 1.8, PITCH.width - 1.8);
      actor.y = clamp(actor.y + actor.vy * dt, 1.8, PITCH.height - 1.8);
      actor.stridePhase += spd * dt * 2.0;
      actor.gait = 'jog';
    } else {
      actor.vx = 0;
      actor.vy = 0;
      actor.gait = 'idle';
    }

    actor.facing = Math.atan2(setPiece.spot.y - actor.y, setPiece.spot.x - actor.x);
    actor.facingDir8 = angleToDir8(actor.facing);
  }
}

/**
 * Impõe distância regulamentar do usuário em bolas paradas do time adversário.
 */
export function enforceSetPiecePlayerConstraints(
  setPiece: SetPieceState,
  player: PlayerState,
): void {
  player.x = clamp(player.x, 1.5, PITCH.width - 1.5);
  player.y = clamp(player.y, 1.5, PITCH.height - 1.5);

  if (setPiece.team !== 'away') return;

  if (setPiece.kind === 'goal_kick') {
    if (player.y < PITCH.penaltyAreaDepth + 2.5) {
      player.y = PITCH.penaltyAreaDepth + 2.5;
      if (player.vy < 0) player.vy = 0;
    }
    return;
  }

  if (setPiece.kind === 'penalty') {
    const maxY = PITCH.height - PITCH.penaltyAreaDepth - 1.2;
    if (player.y > maxY) {
      player.y = maxY;
      if (player.vy > 0) player.vy = 0;
    }
    const dx = player.x - setPiece.spot.x;
    const dy = player.y - setPiece.spot.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.001 && dist < SET_PIECE_CONSTANTS.PENALTY_ARC_CLEARANCE) {
      player.x = clamp(
        setPiece.spot.x + (dx / dist) * SET_PIECE_CONSTANTS.PENALTY_ARC_CLEARANCE,
        2,
        PITCH.width - 2,
      );
      player.y = Math.min(
        maxY,
        setPiece.spot.y + (dy / dist) * SET_PIECE_CONSTANTS.PENALTY_ARC_CLEARANCE,
      );
    }
    return;
  }

  const minDist =
    setPiece.kind === 'free_kick'
      ? SET_PIECE_CONSTANTS.FREE_KICK_WALL_DIST
      : setPiece.kind === 'corner'
        ? SET_PIECE_CONSTANTS.OPPONENT_CORNER_RESPECT_DIST
        : SET_PIECE_CONSTANTS.OPPONENT_THROW_RESPECT_DIST;

  const dx = player.x - setPiece.spot.x;
  const dy = player.y - setPiece.spot.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 0.001 && dist < minDist) {
    player.x = clamp(setPiece.spot.x + (dx / dist) * minDist, 2, PITCH.width - 2);
    player.y = clamp(setPiece.spot.y + (dy / dist) * minDist, 2, PITCH.height - 2);
  }
}

/**
 * Executa a cobrança da lateral, escanteio ou tiro de meta,
 * aplicando física 2.5D realista e garantindo direção sempre para dentro do campo.
 */
export function executeSetPieceDelivery(
  setPiece: SetPieceState,
  actors: MatchFieldActor[],
  player: PlayerState,
  awayGoalkeeper: GoalkeeperState,
  homeGoalkeeper: GoalkeeperState,
  ball: BallState,
  userRequested = false,
  aiOnly = false,
): SetPieceDeliveryResult {
  const taker = setPiece.takerActorId
    ? actors.find((a) => a.id === setPiece.takerActorId) ?? null
    : null;
  const teammates = actors.filter(
    (a) => a.team === setPiece.team && a.id !== setPiece.takerActorId,
  );
  const opponents = actors.filter((a) => a.team !== setPiece.team);

  let targetedUser = false;
  let power = 0.6;

  if (setPiece.kind === 'throw_in') {
    const inwardX = setPiece.side === 'left' ? 0.45 : PITCH.width - 0.45;
    ball.x = inwardX;
    ball.y = setPiece.spot.y;
    ball.z = 1.25;

    let targetPos: Vec2 = {
      x: clamp(inwardX + (setPiece.side === 'left' ? 10 : -10), 6, PITCH.width - 6),
      y: clamp(setPiece.spot.y + (setPiece.team === 'home' ? -4 : 4), 8, PITCH.height - 8),
    };
    let targetVel: Vec2 = { x: 0, y: 0 };

    const userDist = aiOnly ? Infinity : distance(setPiece.spot, player);
    const canThrowToUser =
      !aiOnly &&
      setPiece.team === 'home' &&
      userDist >= 4.0 &&
      userDist <= 22.5 &&
      (userRequested || userDist <= 15);

    if (canThrowToUser) {
      targetPos = { x: player.x, y: player.y };
      targetVel = { x: player.vx, y: player.vy };
      targetedUser = true;
    } else {
      let bestScore = -Infinity;
      for (const ally of teammates) {
        const d = distance(setPiece.spot, ally);
        if (d < 4.5 || d > 23) continue;
        const progress = setPiece.team === 'home' ? setPiece.spot.y - ally.y : ally.y - setPiece.spot.y;
        const nearestOpp = opponents.reduce(
          (min, o) => Math.min(min, distance(ally, o)),
          99,
        );
        const score = progress * 0.65 + Math.min(8, nearestOpp) * 1.1 - Math.abs(d - 11) * 0.4;
        if (score > bestScore) {
          bestScore = score;
          targetPos = { x: ally.x, y: ally.y };
          targetVel = { x: ally.vx, y: ally.vy };
        }
      }
    }

    const dist = distance({ x: ball.x, y: ball.y }, targetPos);
    const speed = clamp(9.5 + dist * 0.34, 10.5, 16.5);
    const lead = computeLeadPassTarget({ x: ball.x, y: ball.y }, targetPos, targetVel, speed);
    // Garante que o arremesso sempre vá para dentro do campo
    const safeTarget: Vec2 = {
      x: clamp(lead.x, 3.5, PITCH.width - 3.5),
      y: clamp(lead.y, 4.0, PITCH.height - 4.0),
    };
    const dir = normalize({ x: safeTarget.x - ball.x, y: safeTarget.y - ball.y });

    kickBall(ball, {
      direction: dir,
      speed,
      loft: clamp(2.4 + dist * 0.08, 2.5, 4.1),
      spin: 0,
    });

    if (taker) {
      taker.kickCooldown = 0.7;
      taker.kickAnimTimer = 0.3;
      taker.kickAnimKind = 'throw_in';
      taker.facing = Math.atan2(dir.y, dir.x);
    }
    power = 0.42;
  } else if (setPiece.kind === 'corner') {
    const isNorth = setPiece.team === 'home';
    ball.x = setPiece.side === 'left' ? 0.65 : PITCH.width - 0.65;
    ball.y = isNorth ? 0.65 : PITCH.height - 0.65;
    ball.z = 0;

    let targetPos: Vec2 = {
      x: PITCH.centerX,
      y: isNorth ? 10.2 : PITCH.height - 10.2,
    };
    let targetVel: Vec2 = { x: 0, y: 0 };

    const userInAttackBox =
      !aiOnly &&
      setPiece.team === 'home' &&
      player.y >= 3.5 &&
      player.y <= 21.5 &&
      Math.abs(player.x - PITCH.centerX) <= 18;

    if (userInAttackBox && (userRequested || player.y <= 16.5)) {
      targetPos = { x: player.x, y: player.y };
      targetVel = { x: player.vx, y: player.vy };
      targetedUser = true;
    } else {
      // Escolhe o atacante/zagueiro melhor posicionado dentro da área
      let bestScore = -Infinity;
      for (const ally of teammates) {
        const inBox = isNorth
          ? ally.y >= 5 && ally.y <= 17.5 && Math.abs(ally.x - PITCH.centerX) <= 16
          : ally.y <= PITCH.height - 5 &&
            ally.y >= PITCH.height - 17.5 &&
            Math.abs(ally.x - PITCH.centerX) <= 16;
        if (!inBox) continue;

        const centerBias = 14 - Math.abs(ally.x - PITCH.centerX);
        const depthBias = isNorth ? 16 - ally.y : ally.y - (PITCH.height - 16);
        const score = centerBias + depthBias * 0.5;
        if (score > bestScore) {
          bestScore = score;
          targetPos = { x: ally.x, y: ally.y };
          targetVel = { x: ally.vx, y: ally.vy };
        }
      }
    }

    const dist = distance({ x: ball.x, y: ball.y }, targetPos);
    const speed = clamp(15.5 + dist * 0.24, 18.5, 23.8);
    const lead = computeLeadPassTarget({ x: ball.x, y: ball.y }, targetPos, targetVel, speed);
    const safeTarget: Vec2 = {
      x: clamp(lead.x, 12, PITCH.width - 12),
      y: isNorth ? clamp(lead.y, 5.5, 19) : clamp(lead.y, PITCH.height - 19, PITCH.height - 5.5),
    };
    const dir = normalize({ x: safeTarget.x - ball.x, y: safeTarget.y - ball.y });

    // Cruzamento com efeito fechado para a pequena área
    const inswingSpin =
      setPiece.team === 'home'
        ? setPiece.side === 'left'
          ? -0.35
          : 0.35
        : setPiece.side === 'left'
          ? 0.35
          : -0.35;

    kickBall(ball, {
      direction: dir,
      speed,
      loft: clamp(4.8 + dist * 0.045, 5.0, 6.6),
      spin: inswingSpin,
    });

    if (taker) {
      taker.kickCooldown = 0.72;
      taker.kickAnimTimer = 0.3;
      taker.kickAnimKind = 'pass';
      taker.facing = Math.atan2(dir.y, dir.x);
    }
    power = 0.78;
  } else if (setPiece.kind === 'free_kick') {
    const attackingNorth = setPiece.team === 'home';
    const goalY = attackingNorth ? 0 : PITCH.height;
    const goalCenter: Vec2 = { x: PITCH.centerX, y: goalY };
    const distToGoal = distance(setPiece.spot, goalCenter);
    ball.x = setPiece.spot.x;
    ball.y = setPiece.spot.y;
    ball.z = 0;

    // Se em zona direta de chute (e não houve pedido de passe do usuário), finaliza por cima/lado da barreira
    const shouldShootDirect =
      setPiece.isDirectFreeKick &&
      distToGoal <= 33.5 &&
      !(userRequested && !aiOnly && setPiece.team === 'home');

    if (shouldShootDirect) {
      const targetCornerX =
        setPiece.spot.x <= PITCH.centerX
          ? PITCH.topGoal.leftX + 1.05
          : PITCH.topGoal.rightX - 1.05;
      // Curva fechando sobre a barreira no canto escolhido
      const curveSign = setPiece.spot.x <= PITCH.centerX ? 1 : -1;
      const spin = (attackingNorth ? -1 : 1) * curveSign * 0.62;
      const aimX = clamp(targetCornerX - curveSign * 1.15, PITCH.topGoal.leftX - 0.5, PITCH.topGoal.rightX + 0.5);
      const dir = normalize({ x: aimX - ball.x, y: goalY - ball.y });
      const speed = clamp(22.5 + (distToGoal - 18) * 0.35, 22.0, 29.5);
      const loft = clamp(4.6 + (distToGoal - 18) * 0.08, 4.4, 6.4);

      kickBall(ball, {
        direction: dir,
        speed,
        loft,
        spin,
        topspin: 0.45, // efeito mergulho por cima da barreira
      });

      if (taker) {
        taker.kickCooldown = 0.72;
        taker.kickAnimTimer = 0.32;
        taker.kickAnimKind = 'shot';
        taker.facing = Math.atan2(dir.y, dir.x);
        taker.facingDir8 = angleToDir8(taker.facing);
      }
      power = clamp((speed - 14) / 20, 0.55, 0.92);
      return {
        kind: setPiece.kind,
        team: setPiece.team,
        power,
        targetedUser: false,
        kickKind: 'shot',
        shotStyle: 'normal',
      };
    }

    // Falta longa ou passe ensaiado: procura o usuário (se pediu/próximo) ou o companheiro mais adiantado livre
    let targetPos: Vec2 = {
      x: PITCH.centerX,
      y: clamp(setPiece.spot.y + (attackingNorth ? -14 : 14), 8, PITCH.height - 8),
    };
    let targetVel: Vec2 = { x: 0, y: 0 };

    const userDist = aiOnly ? Infinity : distance(setPiece.spot, player);
    if (
      !aiOnly &&
      setPiece.team === 'home' &&
      userDist >= 4.5 &&
      userDist <= 38 &&
      (userRequested || userDist <= 22)
    ) {
      targetPos = { x: player.x, y: player.y };
      targetVel = { x: player.vx, y: player.vy };
      targetedUser = true;
    } else {
      let bestScore = -Infinity;
      for (const ally of teammates) {
        const d = distance(setPiece.spot, ally);
        if (d < 5 || d > 40) continue;
        const progress = attackingNorth ? setPiece.spot.y - ally.y : ally.y - setPiece.spot.y;
        const nearestOpp = opponents.reduce((m, o) => Math.min(m, distance(ally, o)), 99);
        const score = progress * 0.7 + Math.min(9, nearestOpp) * 1.1;
        if (score > bestScore) {
          bestScore = score;
          targetPos = { x: ally.x, y: ally.y };
          targetVel = { x: ally.vx, y: ally.vy };
        }
      }
    }

    const dist = distance(setPiece.spot, targetPos);
    const speed = clamp(14.5 + dist * 0.36, 15.5, 27.5);
    const lead = computeLeadPassTarget(setPiece.spot, targetPos, targetVel, speed);
    const dir = normalize({ x: lead.x - ball.x, y: lead.y - ball.y });
    const isLob = dist > 20;

    kickBall(ball, {
      direction: dir,
      speed,
      loft: isLob ? clamp(3.8 + dist * 0.06, 4.2, 6.4) : 0.7,
      spin: 0,
      topspin: isLob ? -0.22 : 0,
    });

    if (taker) {
      taker.kickCooldown = 0.7;
      taker.kickAnimTimer = 0.3;
      taker.kickAnimKind = 'pass';
      taker.facing = Math.atan2(dir.y, dir.x);
      taker.facingDir8 = angleToDir8(taker.facing);
    }
    power = clamp((speed - 12) / 20, 0.4, 0.85);
    return {
      kind: setPiece.kind,
      team: setPiece.team,
      power,
      targetedUser,
      kickKind: isLob ? 'lob_pass' : 'pass',
    };
  } else if (setPiece.kind === 'penalty') {
    const attackingNorth = setPiece.team === 'home';
    const goalY = attackingNorth ? 0 : PITCH.height;
    ball.x = setPiece.spot.x;
    ball.y = setPiece.spot.y;
    ball.z = 0;

    // Escolhe canto esquerdo ou direito de forma determinística a partir do estado atual
    const hash = Math.abs(
      Math.sin((setPiece.elapsed + 1.37) * 19.7 + (taker?.x ?? 34) * 7.3 + (taker?.y ?? 52) * 3.1),
    );
    const cornerSign = hash >= 0.5 ? 1 : -1;
    const cornerOffset = 2.35 + (hash % 0.45) * 1.4; // 2.35..2.98m do centro (trave fica a 3.66m)
    const targetX = clamp(
      PITCH.centerX + cornerSign * cornerOffset,
      PITCH.topGoal.leftX + 0.55,
      PITCH.topGoal.rightX - 0.55,
    );
    const dir = normalize({ x: targetX - ball.x, y: goalY - ball.y });
    const highShot = (hash * 10) % 1 > 0.55;
    const speed = highShot ? 25.5 : 27.2;

    kickBall(ball, {
      direction: dir,
      speed,
      loft: highShot ? 2.55 : 0.65,
      spin: -cornerSign * 0.16 * (attackingNorth ? 1 : -1),
      topspin: highShot ? 0.18 : 0.35,
    });

    if (taker) {
      taker.kickCooldown = 0.72;
      taker.kickAnimTimer = 0.34;
      taker.kickAnimKind = 'shot';
      taker.facing = Math.atan2(dir.y, dir.x);
      taker.facingDir8 = angleToDir8(taker.facing);
    }
    power = 0.84;
    return {
      kind: setPiece.kind,
      team: setPiece.team,
      power,
      targetedUser: false,
      kickKind: 'shot',
      shotStyle: highShot ? 'normal' : 'low',
    };
  } else {
    // Tiro de meta — lançamento longo do goleiro para o meio-campo/ataque
    const kickNorth = setPiece.team === 'home';
    ball.x = setPiece.spot.x;
    ball.y = setPiece.spot.y;
    ball.z = 0;

    let targetPos: Vec2 = {
      x: PITCH.centerX + (setPiece.side === 'left' ? -6 : 6),
      y: kickNorth ? 52 : PITCH.height - 52,
    };

    if (
      !aiOnly &&
      kickNorth &&
      player.y >= 26 &&
      player.y <= 78 &&
      (userRequested || Math.abs(player.x - PITCH.centerX) <= 22)
    ) {
      targetPos = {
        x: clamp(player.x, 10, PITCH.width - 10),
        y: clamp(player.y - 3, 28, 72),
      };
      targetedUser = true;
    } else {
      const midfielders = teammates.filter((a) => a.line === 'mid' || a.line === 'fwd');
      if (midfielders.length > 0) {
        const chosen = midfielders.sort((a, b) =>
          kickNorth ? a.y - b.y : b.y - a.y,
        )[0];
        targetPos = {
          x: clamp(chosen.x, 10, PITCH.width - 10),
          y: clamp(chosen.y, 26, PITCH.height - 26),
        };
      }
    }

    const dist = distance({ x: ball.x, y: ball.y }, targetPos);
    const speed = clamp(20 + dist * 0.16, 23.5, 28.5);
    const dir = normalize({ x: targetPos.x - ball.x, y: targetPos.y - ball.y });

    kickBall(ball, {
      direction: dir,
      speed,
      loft: clamp(5.8 + dist * 0.04, 6.2, 7.8),
      spin: 0,
    });

    const kickingGk = kickNorth ? homeGoalkeeper : awayGoalkeeper;
    kickingGk.saveCooldown = 0.5;
    kickingGk.facing = Math.atan2(dir.y, dir.x);
    triggerGoalkeeperActionAnim(kickingGk, 'drop_kick', 0.38);
    power = 0.9;
  }

  return {
    kind: setPiece.kind,
    team: setPiece.team,
    power,
    targetedUser,
  };
}

/**
 * Executa a cobrança direta controlada pelo usuário (#9) em Faltas Ofensivas ou Pênaltis.
 */
export function executeUserSetPieceKick(params: {
  setPiece: SetPieceState;
  player: PlayerState;
  ball: BallState;
  aimWorld: Vec2;
  chargeRatio: number;
  curveSetting: number;
  shotStyle: ShotStyle;
  ballImpact?: import('@/engine/match/player').BallImpactPoint | null;
  isPass?: boolean;
}): SetPieceDeliveryResult {
  const {
    setPiece,
    player,
    ball,
    aimWorld,
    chargeRatio,
    curveSetting,
    shotStyle,
    ballImpact = null,
    isPass = false,
  } = params;

  ball.x = setPiece.spot.x;
  ball.y = setPiece.spot.y;
  ball.z = 0;

  const safeCharge = clamp(chargeRatio, 0.22, 1.0);
  if (isPass && setPiece.kind === 'free_kick') {
    const dir = normalize({ x: aimWorld.x - ball.x, y: aimWorld.y - ball.y });
    const speed =
      PLAYER_CONSTANTS.MIN_PASS_SPEED +
      (PLAYER_CONSTANTS.MAX_PASS_SPEED - PLAYER_CONSTANTS.MIN_PASS_SPEED) *
        clamp(safeCharge * 0.72, 0.2, 0.85);
    kickBall(ball, {
      direction: dir,
      speed,
      loft: 0.45,
      spin: curveSetting * 0.25,
    });
    player.kickCooldown = 0.42;
    player.kickAnimTimer = 0.28;
    player.kickAnimKind = 'pass';
    player.facing = Math.atan2(dir.y, dir.x);
    player.facingDir8 = angleToDir8(player.facing);
    player.isCharging = false;
    player.chargeTime = 0;
    player.isChargingPass = false;
    player.passChargeTime = 0;

    return {
      kind: setPiece.kind,
      team: setPiece.team,
      power: safeCharge * 0.7,
      targetedUser: false,
      kickKind: 'pass',
    };
  }

  // Em pênaltis e faltas diretas, usa buildShotParams (respeitando ponto clicado na bola + estilo/curva)
  const shotParams = buildShotParams(
    { ...player, x: ball.x, y: ball.y },
    aimWorld,
    safeCharge,
    curveSetting,
    shotStyle,
    ballImpact,
  );
  // Em falta direta sem seletor manual customizado, adiciona leve topspin para cair após a barreira
  if (setPiece.kind === 'free_kick' && !ballImpact && shotStyle === 'normal') {
    shotParams.topspin = (shotParams.topspin ?? 0) + 0.32;
  }

  kickBall(ball, shotParams);
  player.kickCooldown = 0.45;
  player.kickAnimTimer = 0.34;
  player.kickAnimKind = 'shot';
  player.facing = Math.atan2(shotParams.direction.y, shotParams.direction.x);
  player.facingDir8 = angleToDir8(player.facing);
  player.isCharging = false;
  player.chargeTime = 0;
  player.isChargingPass = false;
  player.passChargeTime = 0;

  return {
    kind: setPiece.kind,
    team: setPiece.team,
    power: safeCharge,
    targetedUser: false,
    kickKind: 'shot',
    shotStyle,
  };
}
