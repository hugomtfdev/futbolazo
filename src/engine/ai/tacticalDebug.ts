import { PITCH } from '@/engine/match/pitch';
import { type TeamSide } from '@/engine/match/matchRules';
import { type PlayerState } from '@/engine/match/player';
import { type SetPieceState } from '@/engine/match/setPieces';
import { type BallState } from '@/engine/physics/ball';
import { isBodyShieldingBall } from '@/engine/physics/collisions';
import { distance, type Vec2 } from '@/engine/physics/vector2';
import {
  computeTacticalTarget,
  type MatchFieldActor,
  type TacticalFormationContext,
} from '@/engine/ai/formations';
import {
  GK_CONSTANTS,
  predictBallAtLine,
  type GoalLinePrediction,
  type GoalkeeperIntentMode,
  type GoalkeeperState,
} from '@/engine/ai/goalkeeper';
import {
  computeCoverDefenderTarget,
  computeJockeyTarget,
  computeObstacleAvoidanceDribble,
  selectSmartPassTarget,
  type PassOptionCandidate,
} from '@/engine/ai/tactics';
import { OPPONENT_AI_CONSTANTS } from '@/engine/ai/opponentAi';
import { TEAMMATE_AI_CONSTANTS } from '@/engine/ai/teammateAi';
import { type MatchAiCoordinator } from '@/engine/ai/teamAi3';
import { type DirectorRole } from '@/engine/ai/teamDirector';

export type ActorDebugIntent =
  | 'CARRY'
  | 'RECEIVER'
  | 'CHASE'
  | 'PRESS'
  | 'TACKLE'
  | 'COVER'
  | 'LANE_CUT'
  | 'MAN_MARK'
  | 'RUN_BOX'
  | 'RUN_DEEP'
  | 'OVERLAP'
  | 'TRIANGLE'
  | 'COMPACT'
  | 'ZONE'
  | 'SET_PIECE';

export interface ActorDebugInfo {
  id: string;
  team: TeamSide;
  role: string;
  jerseyNumber: number;
  x: number;
  y: number;
  intent: ActorDebugIntent;
  target: Vec2 | null;
  urgentRun: boolean;
  /** Quando portador da bola, melhor opção de passe avaliada pela IA */
  plannedPassTarget: Vec2 | null;
  plannedPassOpenness: number | null;
  plannedPassLob: boolean;
}

export type GoalkeeperDebugIntent = GoalkeeperIntentMode;

export interface GoalkeeperDebugInfo {
  side: 'top' | 'bottom';
  x: number;
  y: number;
  intent: GoalkeeperDebugIntent;
  prediction: GoalLinePrediction | null;
  diveCapsule: { ax: number; ay: number; bx: number; by: number; radius: number } | null;
}

export interface TacticalDebugSnapshot {
  possessionTeam: TeamSide | null;
  ballZone: 'DEF_HOME' | 'MIDFIELD' | 'ATT_HOME';
  ballSpeedKmh: number;
  ballHeightM: number;
  crowdingPairs: number;
  homeSpreadM: number;
  awaySpreadM: number;
  homePhase?: string;
  awayPhase?: string;
  actors: ActorDebugInfo[];
  goalkeepers: [GoalkeeperDebugInfo, GoalkeeperDebugInfo];
}

function classifyBallZone(ballY: number): 'DEF_HOME' | 'MIDFIELD' | 'ATT_HOME' {
  if (ballY <= PITCH.height / 3) return 'ATT_HOME';
  if (ballY >= (PITCH.height * 2) / 3) return 'DEF_HOME';
  return 'MIDFIELD';
}

function computeTeamSpread(actors: readonly Vec2[]): number {
  if (actors.length < 2) return 0;
  let cx = 0;
  let cy = 0;
  for (const a of actors) {
    cx += a.x;
    cy += a.y;
  }
  cx /= actors.length;
  cy /= actors.length;
  let total = 0;
  for (const a of actors) {
    total += Math.hypot(a.x - cx, a.y - cy);
  }
  return total / actors.length;
}

export function countCrowdingPairs(
  positions: readonly Vec2[],
  thresholdMeters = 2.8,
): number {
  let pairs = 0;
  const threshSq = thresholdMeters * thresholdMeters;
  for (let i = 0; i < positions.length; i++) {
    for (let j = i + 1; j < positions.length; j++) {
      const dx = positions[i].x - positions[j].x;
      const dy = positions[i].y - positions[j].y;
      if (dx * dx + dy * dy < threshSq) {
        pairs++;
      }
    }
  }
  return pairs;
}

function classifyOffBallIntent(
  actor: MatchFieldActor,
  possessionTeam: TeamSide | null,
  carrierPos: Vec2,
): ActorDebugIntent {
  if (possessionTeam === null) return 'ZONE';
  if (possessionTeam !== actor.team) return 'COMPACT';

  const distToGoalY =
    actor.team === 'home' ? carrierPos.y : PITCH.height - carrierPos.y;
  const isLeftSide = actor.anchorX < PITCH.centerX;
  const carrierOnMyFlank = isLeftSide
    ? carrierPos.x < PITCH.centerX - 2
    : carrierPos.x > PITCH.centerX + 2;

  if (distToGoalY <= 33) {
    if (actor.line === 'fwd') return 'RUN_BOX';
    if ((actor.role === 'LM' || actor.role === 'RM') && !carrierOnMyFlank) return 'RUN_BOX';
    if ((actor.role === 'LCM' || actor.role === 'RCM') && carrierOnMyFlank) return 'TRIANGLE';
  }
  if (actor.line === 'fwd' && distToGoalY > 24 && distToGoalY <= 82) {
    return 'RUN_DEEP';
  }
  if (
    (actor.role === 'LB' || actor.role === 'RB') &&
    carrierOnMyFlank &&
    distToGoalY <= 66 &&
    distToGoalY >= 16
  ) {
    return 'OVERLAP';
  }
  if (actor.line === 'mid') {
    const d = distance(actor, carrierPos);
    if (d >= 6 && d <= 28) return 'TRIANGLE';
  }
  return 'ZONE';
}

function buildGoalkeeperDebug(
  gk: GoalkeeperState,
  ball: BallState,
): GoalkeeperDebugInfo {
  const isTop = gk.side === 'top';
  const prediction = predictBallAtLine(ball, gk.y, isTop);
  let intent: GoalkeeperDebugIntent = gk.intentMode ?? 'ANGLE';
  if (gk.hasBall) {
    intent = 'HOLD';
  } else if (gk.diving) {
    intent = gk.diveHeightMode === 'high' ? 'DIVE_HIGH' : 'DIVE_LOW';
  } else if (gk.claimingCross) {
    intent = 'CLAIM_CROSS';
  } else if (gk.sweeperActive) {
    intent = 'SWEEPER';
  } else if (gk.setPositionReady) {
    intent = 'SET_READY';
  } else if (prediction?.onTarget && prediction.time < 0.88) {
    intent = 'TRACK';
  }

  const diveCapsule =
    gk.diving && gk.diveDirX !== 0
      ? {
          ax: gk.x - gk.diveDirX * GK_CONSTANTS.DIVE_CAPSULE_FOOT_EXTENT,
          ay: gk.y,
          bx: gk.x + gk.diveDirX * GK_CONSTANTS.DIVE_CAPSULE_HAND_EXTENT,
          by: gk.y,
          radius: GK_CONSTANTS.DIVE_CAPSULE_RADIUS,
        }
      : null;

  return {
    side: gk.side,
    x: gk.x,
    y: gk.y,
    intent,
    prediction,
    diveCapsule,
  };
}

function mapDirectorRoleToIntent(role: DirectorRole): ActorDebugIntent {
  switch (role) {
    case 'CARRIER':
      return 'CARRY';
    case 'RECEIVER':
      return 'RECEIVER';
    case 'CHASER':
      return 'CHASE';
    case 'PRESSER':
      return 'PRESS';
    case 'TACKLER':
      return 'TACKLE';
    case 'COVER':
      return 'COVER';
    case 'LANE_CUT':
      return 'LANE_CUT';
    case 'MAN_MARK':
      return 'MAN_MARK';
    case 'BOX_TARGET':
      return 'RUN_BOX';
    case 'DEEP_RUN':
      return 'RUN_DEEP';
    case 'WIDE_WING':
      return 'OVERLAP';
    case 'SUPPORT':
      return 'TRIANGLE';
    case 'REST_DEF':
    case 'DEF_LINE':
      return 'COMPACT';
    case 'OUTLET':
    default:
      return 'ZONE';
  }
}

/**
 * Constrói o snapshot completo do Raio-X Tático (overlay F3) sem alterar o estado da partida.
 */
export function buildTacticalDebugSnapshot(params: {
  ball: BallState;
  player: PlayerState;
  fieldActors: readonly MatchFieldActor[];
  awayGoalkeeper: GoalkeeperState;
  homeGoalkeeper: GoalkeeperState;
  lastTouchTeam: TeamSide | null;
  activeSetPiece: SetPieceState | null;
  aiOnly?: boolean;
  aiCoordinator?: MatchAiCoordinator;
}): TacticalDebugSnapshot {
  const {
    ball,
    player,
    fieldActors,
    awayGoalkeeper,
    homeGoalkeeper,
    lastTouchTeam,
    activeSetPiece,
    aiOnly = false,
    aiCoordinator,
  } = params;

  const homeActors = fieldActors.filter((a) => a.team === 'home');
  const awayActors = fieldActors.filter((a) => a.team === 'away');
  const homeCarrier = homeActors.find((a) => a.hasBall) ?? null;
  const awayCarrier = awayActors.find((a) => a.hasBall) ?? null;
  const userHasBall = !aiOnly && player.hasBall;

  const possessionTeam: TeamSide | null = userHasBall
    ? 'home'
    : homeGoalkeeper.hasBall
      ? 'home'
      : awayGoalkeeper.hasBall
        ? 'away'
        : homeCarrier
          ? 'home'
          : awayCarrier
            ? 'away'
            : lastTouchTeam;

  const carrierPos: Vec2 = userHasBall
    ? { x: player.x, y: player.y }
    : homeGoalkeeper.hasBall
      ? { x: homeGoalkeeper.x, y: homeGoalkeeper.y }
      : awayGoalkeeper.hasBall
        ? { x: awayGoalkeeper.x, y: awayGoalkeeper.y }
        : homeCarrier
          ? { x: homeCarrier.x, y: homeCarrier.y }
          : awayCarrier
            ? { x: awayCarrier.x, y: awayCarrier.y }
            : { x: ball.x, y: ball.y };

  const carrierVel: Vec2 = userHasBall
    ? { x: player.vx, y: player.vy }
    : homeCarrier
      ? { x: homeCarrier.vx, y: homeCarrier.vy }
      : awayCarrier
        ? { x: awayCarrier.vx, y: awayCarrier.vy }
        : { x: 0, y: 0 };

  const formationContext: TacticalFormationContext = {
    possessionTeam,
    carrierPos,
    carrierId: userHasBall ? 'user' : homeCarrier?.id ?? awayCarrier?.id ?? null,
    userPos: aiOnly ? undefined : { x: player.x, y: player.y },
  };

  // Identifica defensores primário (Jockey/Tackle) e secundário (Cover)
  let primaryDefenderId: string | null = null;
  let primaryDefenderTarget: Vec2 | null = null;
  let primaryCommitTackle = false;
  let coverDefenderId: string | null = null;
  let coverDefenderTarget: Vec2 | null = null;

  if (!activeSetPiece && !awayGoalkeeper.hasBall && !homeGoalkeeper.hasBall) {
    if (userHasBall || homeCarrier) {
      const sortedAway = awayActors
        .filter((a) => a.kickCooldown <= 0)
        .map((a) => ({ actor: a, dist: distance(a, carrierPos) }))
        .sort((a, b) => a.dist - b.dist);
      if (sortedAway[0] && sortedAway[0].dist <= OPPONENT_AI_CONSTANTS.PRESS_ENGAGE_DISTANCE) {
        const presser = sortedAway[0].actor;
        const shielded = isBodyShieldingBall(carrierPos, ball, presser);
        const jockey = computeJockeyTarget(
          presser,
          carrierPos,
          carrierVel,
          ball,
          PITCH.topGoal,
          shielded,
        );
        primaryDefenderId = presser.id;
        primaryDefenderTarget = jockey.target;
        primaryCommitTackle = jockey.commitTackle;
      }
      if (sortedAway[1] && sortedAway[1].dist <= OPPONENT_AI_CONSTANTS.COVER_ENGAGE_DISTANCE) {
        coverDefenderId = sortedAway[1].actor.id;
        const homeReceivers: Vec2[] = aiOnly
          ? homeActors.filter((a) => a.id !== homeCarrier?.id)
          : userHasBall
            ? homeActors
            : [player, ...homeActors.filter((a) => a.id !== homeCarrier?.id)];
        coverDefenderTarget = computeCoverDefenderTarget(
          carrierPos,
          homeReceivers,
          PITCH.topGoal,
        );
      }
    } else if (awayCarrier) {
      const sortedHome = homeActors
        .filter((a) => a.kickCooldown <= 0)
        .map((a) => ({ actor: a, dist: distance(a, awayCarrier) }))
        .sort((a, b) => a.dist - b.dist);
      if (sortedHome[0] && sortedHome[0].dist <= 22) {
        const presser = sortedHome[0].actor;
        const shielded = isBodyShieldingBall(awayCarrier, ball, presser);
        const jockey = computeJockeyTarget(
          presser,
          awayCarrier,
          { x: awayCarrier.vx, y: awayCarrier.vy },
          ball,
          PITCH.bottomGoal,
          shielded,
        );
        primaryDefenderId = presser.id;
        primaryDefenderTarget = jockey.target;
        primaryCommitTackle = jockey.commitTackle;
      }
      if (sortedHome[1] && sortedHome[1].dist <= 26) {
        coverDefenderId = sortedHome[1].actor.id;
        const awayReceivers = awayActors.filter((a) => a.id !== awayCarrier.id);
        coverDefenderTarget = computeCoverDefenderTarget(
          awayCarrier,
          awayReceivers,
          PITCH.bottomGoal,
        );
      }
    }
  }

  // Identifica perseguidores em bola livre
  let homeChaserId: string | null = null;
  let awayChaserId: string | null = null;
  if (!activeSetPiece && !userHasBall && !homeCarrier && !awayCarrier && !awayGoalkeeper.hasBall && !homeGoalkeeper.hasBall) {
    let bestH: number = TEAMMATE_AI_CONSTANTS.CHASE_MAX_DISTANCE;
    for (const a of homeActors) {
      if (a.kickCooldown > 0) continue;
      const d = distance(a, ball);
      if (d < bestH) {
        bestH = d;
        homeChaserId = a.id;
      }
    }
    let bestA: number = OPPONENT_AI_CONSTANTS.CHASE_MAX_DISTANCE;
    for (const a of awayActors) {
      if (a.kickCooldown > 0) continue;
      const d = distance(a, ball);
      if (d < bestA) {
        bestA = d;
        awayChaserId = a.id;
      }
    }
  }

  const interceptPoint: Vec2 = {
    x: Math.max(1.8, Math.min(PITCH.width - 1.8, ball.x + ball.vx * 0.22)),
    y: Math.max(1.8, Math.min(PITCH.height - 1.8, ball.y + ball.vy * 0.22)),
  };

  const actorInfos: ActorDebugInfo[] = fieldActors.map((actor) => {
    if (activeSetPiece) {
      return {
        id: actor.id,
        team: actor.team,
        role: actor.role,
        jerseyNumber: actor.jerseyNumber,
        x: actor.x,
        y: actor.y,
        intent: 'SET_PIECE',
        target: activeSetPiece.actorTargets[actor.id] ?? null,
        urgentRun: false,
        plannedPassTarget: null,
        plannedPassOpenness: null,
        plannedPassLob: false,
      };
    }

    // Se o coordenador da IA 3.0 já computou os planos táticos, exibe diretamente as decisões reais!
    if (aiCoordinator) {
      const plan =
        actor.team === 'home'
          ? aiCoordinator.lastHomePlan
          : aiCoordinator.lastAwayPlan;
      const assignment = plan?.assignments.get(actor.id);
      if (assignment) {
        const mem = actor.hasBall ? aiCoordinator.getActorMemory(actor.id) : null;
        return {
          id: actor.id,
          team: actor.team,
          role: actor.role,
          jerseyNumber: actor.jerseyNumber,
          x: actor.x,
          y: actor.y,
          intent: mapDirectorRoleToIntent(assignment.role),
          target: assignment.target,
          urgentRun: assignment.sprint,
          plannedPassTarget: mem?.lastPassTarget ?? null,
          plannedPassOpenness: mem?.lastPassOpenness ?? null,
          plannedPassLob:
            mem?.lastPassIntent === 'lob' ||
            mem?.lastPassIntent === 'switch' ||
            mem?.lastPassIntent === 'cross',
        };
      }
    }

    if (actor.hasBall) {
      const oppList: Vec2[] =
        actor.team === 'home'
          ? awayActors
          : aiOnly
            ? homeActors
            : [player, ...homeActors];
      const dribbleTarget = computeObstacleAvoidanceDribble(actor, oppList);

      const candidates: PassOptionCandidate[] =
        actor.team === 'home'
          ? [
              ...(aiOnly
                ? []
                : [
                    {
                      id: 'user',
                      pos: { x: player.x, y: player.y },
                      vel: { x: player.vx, y: player.vy },
                      isUser: true,
                    },
                  ]),
              ...homeActors
                .filter((a) => a.id !== actor.id)
                .map((a) => ({
                  id: a.id,
                  pos: { x: a.x, y: a.y },
                  vel: { x: a.vx, y: a.vy },
                  isUser: false,
                })),
            ]
          : awayActors
              .filter((a) => a.id !== actor.id)
              .map((a) => ({
                id: a.id,
                pos: { x: a.x, y: a.y },
                vel: { x: a.vx, y: a.vy },
                isUser: false,
              }));

      let nearestOpp = 99;
      for (const o of oppList) {
        const d = distance(actor, o);
        if (d < nearestOpp) nearestOpp = d;
      }
      const passChoice = selectSmartPassTarget(
        actor,
        candidates,
        oppList,
        nearestOpp <= 3.8,
      );

      return {
        id: actor.id,
        team: actor.team,
        role: actor.role,
        jerseyNumber: actor.jerseyNumber,
        x: actor.x,
        y: actor.y,
        intent: 'CARRY',
        target: dribbleTarget,
        urgentRun: true,
        plannedPassTarget: passChoice ? passChoice.candidate.pos : null,
        plannedPassOpenness: passChoice ? passChoice.lane.openness : null,
        plannedPassLob: passChoice ? passChoice.useLob : false,
      };
    }

    if (actor.id === primaryDefenderId) {
      return {
        id: actor.id,
        team: actor.team,
        role: actor.role,
        jerseyNumber: actor.jerseyNumber,
        x: actor.x,
        y: actor.y,
        intent: primaryCommitTackle ? 'TACKLE' : 'PRESS',
        target: primaryDefenderTarget,
        urgentRun: primaryCommitTackle,
        plannedPassTarget: null,
        plannedPassOpenness: null,
        plannedPassLob: false,
      };
    }

    if (actor.id === coverDefenderId) {
      return {
        id: actor.id,
        team: actor.team,
        role: actor.role,
        jerseyNumber: actor.jerseyNumber,
        x: actor.x,
        y: actor.y,
        intent: 'COVER',
        target: coverDefenderTarget,
        urgentRun: false,
        plannedPassTarget: null,
        plannedPassOpenness: null,
        plannedPassLob: false,
      };
    }

    if (actor.id === homeChaserId || actor.id === awayChaserId) {
      return {
        id: actor.id,
        team: actor.team,
        role: actor.role,
        jerseyNumber: actor.jerseyNumber,
        x: actor.x,
        y: actor.y,
        intent: 'CHASE',
        target: interceptPoint,
        urgentRun: true,
        plannedPassTarget: null,
        plannedPassOpenness: null,
        plannedPassLob: false,
      };
    }

    const tactical = computeTacticalTarget(
      actor,
      { x: ball.x, y: ball.y },
      formationContext,
      fieldActors,
    );
    return {
      id: actor.id,
      team: actor.team,
      role: actor.role,
      jerseyNumber: actor.jerseyNumber,
      x: actor.x,
      y: actor.y,
      intent: classifyOffBallIntent(actor, possessionTeam, carrierPos),
      target: tactical.target,
      urgentRun: tactical.urgentRun,
      plannedPassTarget: null,
      plannedPassOpenness: null,
      plannedPassLob: false,
    };
  });

  const allOutfieldPositions: readonly Vec2[] = aiOnly
    ? fieldActors
    : [player, ...fieldActors];
  const homePositions: readonly Vec2[] = aiOnly ? homeActors : [player, ...homeActors];

  const speedMs = Math.hypot(ball.vx, ball.vy, ball.vz);

  return {
    possessionTeam,
    ballZone: classifyBallZone(ball.y),
    ballSpeedKmh: Math.round(speedMs * 3.6),
    ballHeightM: Number(ball.z.toFixed(2)),
    crowdingPairs: countCrowdingPairs(allOutfieldPositions, 2.8),
    homeSpreadM: Number(computeTeamSpread(homePositions).toFixed(1)),
    awaySpreadM: Number(computeTeamSpread(awayActors).toFixed(1)),
    homePhase: aiCoordinator?.lastHomePlan?.phase,
    awayPhase: aiCoordinator?.lastAwayPlan?.phase,
    actors: actorInfos,
    goalkeepers: [
      buildGoalkeeperDebug(awayGoalkeeper, ball),
      buildGoalkeeperDebug(homeGoalkeeper, ball),
    ],
  };
}
