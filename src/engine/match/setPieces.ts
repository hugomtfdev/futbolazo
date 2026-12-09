import { PITCH } from '@/engine/match/pitch';
import { type TeamSide } from '@/engine/match/matchRules';
import { type PlayerState } from '@/engine/match/player';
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

export type SetPieceKind = 'throw_in' | 'corner' | 'goal_kick';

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
  /** ID do atleta de linha cobrador (ou null quando o goleiro cobra o tiro de meta) */
  takerActorId: string | null;
  takerIsGoalkeeper: boolean;
  elapsed: number;
  duration: number;
  actorTargets: Record<string, Vec2>;
}

export interface SetPieceDeliveryResult {
  kind: SetPieceKind;
  team: TeamSide;
  power: number;
  targetedUser: boolean;
}

export const SET_PIECE_CONSTANTS = {
  THROW_IN_DURATION: 1.25,
  CORNER_DURATION: 1.55,
  GOAL_KICK_DURATION: 1.3,
  MIN_EARLY_TRIGGER: 0.36,
  THROW_IN_MARGIN_Y: 2.2,
  CORNER_INSET: 0.52,
  GOAL_KICK_Y_OFFSET: 5.1,
  GOAL_KICK_X_OFFSET: 4.5,
  OPPONENT_THROW_RESPECT_DIST: 3.4,
  OPPONENT_CORNER_RESPECT_DIST: 5.5,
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

/**
 * Configura instantaneamente a bola, o cobrador e o posicionamento tático
 * para lateral, escanteio ou tiro de meta.
 */
export function createSetPieceSetup(
  decision: OutOfBoundsDecision,
  actors: MatchFieldActor[],
  player: PlayerState,
  awayGoalkeeper: GoalkeeperState,
  homeGoalkeeper: GoalkeeperState,
  ball: BallState,
): SetPieceState {
  // Posiciona a bola parada no ponto oficial
  ball.x = decision.spot.x;
  ball.y = decision.spot.y;
  ball.z = decision.kind === 'throw_in' ? 1.1 : 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.spin = 0;
  ball.inGoal = null;
  ball.trail = [];

  // Limpa posse e carregamento do jogador
  player.hasBall = false;
  player.isCharging = false;
  player.chargeTime = 0;
  player.vx = 0;
  player.vy = 0;

  let takerActorId: string | null = null;
  let takerIsGoalkeeper = false;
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
      actor.facing = Math.atan2(
        PITCH.centerY - actor.y,
        PITCH.centerX - actor.x,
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

  const minDist =
    setPiece.kind === 'corner'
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
