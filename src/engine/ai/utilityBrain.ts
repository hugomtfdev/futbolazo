import { PITCH } from '@/engine/match/pitch';
import { type MatchFieldActor } from '@/engine/ai/formations';
import { type AiTuningProfile } from '@/engine/ai/aiProfile';
import {
  evaluateDynamicPass,
  type DynamicPassEvaluation,
  type MovingEntity,
  type PassIntentKind,
  type SpaceControlGrid,
} from '@/engine/ai/spatialAnalysis';
import {
  computeObstacleAvoidanceDribble,
  computeSmartShotDecision,
} from '@/engine/ai/tactics';
import { kickBall, type BallState, type KickParams } from '@/engine/physics/ball';
import { distance, normalize, type Vec2 } from '@/engine/physics/vector2';
import { angleToDir8Hysteresis } from '@/engine/renderer/animator';

export type CarrierActionKind =
  | 'CARRY'
  | 'PASS'
  | 'CROSS'
  | 'SHOOT'
  | 'CLEAR';

export interface ActorBrainMemory {
  committedAction: CarrierActionKind;
  commitTimer: number;
  evalCooldown: number;
  lastPassTarget: Vec2 | null;
  lastPassOpenness: number | null;
  lastPassIntent: PassIntentKind | null;
}

export interface PassCandidateInfo extends MovingEntity {
  id: string;
  isUser: boolean;
  role: string;
}

export interface CarrierDecisionResult {
  action: CarrierActionKind;
  /** Alvo de condução quando `action === 'CARRY'` */
  dribbleTarget: Vec2;
  /** True quando o portador deve acelerar em sprint na condução */
  dribbleSprint: boolean;
  /** Parâmetros de chute/passe/cruzamento/afastamento quando `action !== 'CARRY'` */
  kickParams?: KickParams;
  kickPower?: number;
  kickKind?: 'pass' | 'shot';
  /** ID do receptor escolhido (para acionar corrida de recepção ativa no Diretor Tático!) */
  receiverId?: string | null;
  receiverPoint?: Vec2 | null;
  passToUser?: boolean;
  passIntent?: PassIntentKind;
  utilityScore: number;
}

export function createActorBrainMemory(): ActorBrainMemory {
  return {
    committedAction: 'CARRY',
    commitTimer: 0,
    evalCooldown: 0,
    lastPassTarget: null,
    lastPassOpenness: null,
    lastPassIntent: null,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Utility AI 3.0 com Commitment & Histerese (M4):
 * - Acaba com timers artificiais de passe (`1.35s`) e passes precipitados
 * - Conduz com convicção quando há espaço livre no Space Map
 * - Usa avaliação TTI temporal e potência real da perna (até 33 m/s) em passes, inversões e cruzamentos
 * - Respeita pedido de passe do usuário (#9) com resposta limpa (rasteiro, tenso ou lob)
 */
export function decideCarrierAction(params: {
  carrier: MatchFieldActor;
  memory: ActorBrainMemory;
  ball: BallState;
  allies: readonly PassCandidateInfo[];
  opponents: readonly MovingEntity[];
  opponentGkPos: Vec2 | null;
  spaceGrid: SpaceControlGrid;
  userRequestActive: boolean;
  profile: AiTuningProfile;
  dt: number;
}): CarrierDecisionResult {
  const {
    carrier,
    memory,
    ball,
    allies,
    opponents,
    opponentGkPos,
    spaceGrid,
    userRequestActive,
    profile,
    dt,
  } = params;

  const isHome = carrier.team === 'home';
  const attackDirY: -1 | 1 = isHome ? -1 : 1;
  const attackGoal = isHome ? PITCH.topGoal : PITCH.bottomGoal;
  const distToAttackGoalY = isHome ? carrier.y : PITCH.height - carrier.y;
  const distToOwnGoalY = isHome ? PITCH.height - carrier.y : carrier.y;

  if (memory.commitTimer > 0) {
    memory.commitTimer = Math.max(0, memory.commitTimer - dt);
  }
  if (memory.evalCooldown > 0) {
    memory.evalCooldown = Math.max(0, memory.evalCooldown - dt);
  }

  // Calcula ameaça imediata e espaço livre à frente no Space Map
  let nearestOppDist = 99;
  let frontThreatDist = 99;
  for (const opp of opponents) {
    const d = distance(carrier, opp);
    if (d < nearestOppDist) nearestOppDist = d;
    const forwardProj = (opp.y - carrier.y) * attackDirY;
    if (forwardProj > -0.5 && Math.abs(opp.x - carrier.x) < 4.5 && d < frontThreatDist) {
      frontThreatDist = d;
    }
  }

  const underImmediatePressure = nearestOppDist <= profile.pressureRadius;
  const aheadProbeX = clamp(
    carrier.x + (PITCH.centerX - carrier.x) * (distToAttackGoalY < 32 ? 0.25 : 0.08),
    6,
    PITCH.width - 6,
  );
  const aheadProbeY = clamp(
    carrier.y + attackDirY * 11,
    8,
    PITCH.height - 8,
  );
  const openSpaceAhead = spaceGrid.sampleControl(aheadProbeX, aheadProbeY, carrier.team);

  // Calcula vetor de condução evasiva inteligente (ponta busca linha de fundo; meia/atacante busca espaço)
  let dribbleTarget = computeObstacleAvoidanceDribble(carrier, opponents);
  if ((carrier.role === 'LM' || carrier.role === 'RM') && distToAttackGoalY > 14 && distToAttackGoalY < 48) {
    // Ponta gosta de avançar pelo corredor lateral até a zona de cruzamento antes de cortar
    const wideBiasX = carrier.x < PITCH.centerX ? 8.5 : PITCH.width - 8.5;
    dribbleTarget = {
      x: clamp(dribbleTarget.x * 0.6 + wideBiasX * 0.4, 4.5, PITCH.width - 4.5),
      y: dribbleTarget.y,
    };
  }
  const dribbleSprint = frontThreatDist > 5.8 && openSpaceAhead > 0.46;

  // === PRIORIDADE 1: Pedido explícito de passe do usuário (#9) ===
  if (isHome && userRequestActive && carrier.holdBallTimer >= 0.14) {
    const userCand = allies.find((c) => c.isUser);
    if (userCand) {
      const distUser = distance(carrier, userCand);
      if (distUser >= 2.8 && distUser <= 48) {
        const evalUser = evaluateDynamicPass({
          origin: { x: ball.x, y: ball.y },
          receiver: userCand,
          opponents,
          attackDirY,
          safetyMarginSec: profile.passSafetyMarginSec * 0.7,
          powerScale: profile.passPowerScale,
        });
        memory.lastPassTarget = evalUser.targetPoint;
        memory.lastPassOpenness = evalUser.quality;
        memory.lastPassIntent = evalUser.intent;

        return {
          action: 'PASS',
          dribbleTarget,
          dribbleSprint: false,
          kickParams: evalUser.params,
          kickPower: clamp(evalUser.params.speed / 32, 0.4, 0.98),
          kickKind: 'pass',
          receiverId: 'user',
          receiverPoint: evalUser.targetPoint,
          passToUser: true,
          passIntent: evalUser.intent,
          utilityScore: 1.0,
        };
      }
    }
  }

  // === COMMITMENT / HISTERESE: evita passes precipitados quando já está conduzindo limpo ===
  const canHonorCarryCommit =
    memory.committedAction === 'CARRY' &&
    memory.commitTimer > 0 &&
    !underImmediatePressure &&
    distToAttackGoalY > 25.5 &&
    carrier.holdBallTimer < profile.carryCommitMaxSec;

  if (canHonorCarryCommit) {
    return {
      action: 'CARRY',
      dribbleTarget,
      dribbleSprint,
      utilityScore: 0.72,
    };
  }

  // Throttle leve para reavaliação completa (a cada ~0.10s, ou imediato sob pressão)
  if (memory.evalCooldown > 0 && !underImmediatePressure && distToAttackGoalY > 22) {
    return {
      action: 'CARRY',
      dribbleTarget,
      dribbleSprint,
      utilityScore: 0.65,
    };
  }
  memory.evalCooldown = 0.1;

  // === AVALIAÇÃO DE UTILIDADES (0..1+) ===

  // 1. UTILIDADE DE CONDUZIR (CARRY — incentiva condução confiante quando há corredor livre!)
  const spaceFactor = clamp((openSpaceAhead - 0.22) / 0.65, 0, 1);
  const threatFactor = clamp((frontThreatDist - 2.3) / 6.5, 0, 1);
  const holdDecay =
    carrier.holdBallTimer > profile.carryCommitMaxSec
      ? Math.max(0.15, 1 - (carrier.holdBallTimer - profile.carryCommitMaxSec) * 0.55)
      : 1.0;
  // Zagueiro evita driblar na própria área; meias/pontas/atacantes gostam de carregar para dentro do campo rival!
  const roleCarryBonus =
    carrier.line === 'def' && distToOwnGoalY < 32
      ? -0.22
      : carrier.role === 'LM' || carrier.role === 'RM' || carrier.line === 'fwd'
        ? 0.2
        : 0.08;
  const carryUtility = clamp(
    (0.36 + spaceFactor * 0.42 + threatFactor * 0.36 + roleCarryBonus) *
      holdDecay *
      profile.carrySpaceWeight,
    0.05,
    1.25,
  );

  // 2. UTILIDADE DE FINALIZAR (SHOOT — valoriza entrada da área / cara a cara com chute firme)
  let shootUtility = 0;
  let shotDecision: ReturnType<typeof computeSmartShotDecision> | null = null;
  if (distToAttackGoalY <= profile.maxShotDistance && Math.abs(carrier.x - PITCH.centerX) <= 17.5) {
    shotDecision = computeSmartShotDecision(
      carrier,
      ball,
      attackGoal,
      opponentGkPos,
      opponents,
    );
    if (shotDecision.shouldShoot) {
      const distQuality = clamp(1 - (distToAttackGoalY - 6) / 18, 0.18, 1.0);
      const centralQuality = clamp(1 - Math.abs(carrier.x - PITCH.centerX) / 17, 0.18, 1.0);
      // Dentro da área (<= 18m) finalização tem prioridade altíssima; de fora chuta quando tem ângulo limpo
      const inBox = distToAttackGoalY <= 18.5;
      const inBoxBonus = inBox ? 0.46 : 0;
      shootUtility = Math.max(
        0,
        (0.46 + distQuality * 0.44 + centralQuality * 0.28 + inBoxBonus) *
          profile.shootWeight,
      );
    }
  }

  // 3. UTILIDADE DE CRUZAMENTO (CROSS — corredor lateral no último terço com alvos na área!)
  let bestCrossUtility = 0;
  let bestCrossEval: DynamicPassEvaluation | null = null;
  let bestCrossCand: PassCandidateInfo | null = null;
  const inCrossZone =
    distToAttackGoalY <= 23 && Math.abs(carrier.x - PITCH.centerX) >= 14.5;

  if (inCrossZone) {
    for (const cand of allies) {
      if (cand.id === carrier.id) continue;
      const candDistGoalY = isHome ? cand.y : PITCH.height - cand.y;
      if (candDistGoalY > 20 || Math.abs(cand.x - PITCH.centerX) > 15) continue;

      const crossEval = evaluateDynamicPass({
        origin: { x: ball.x, y: ball.y },
        receiver: cand,
        opponents,
        attackDirY,
        safetyMarginSec: 0.04,
        powerScale: profile.passPowerScale,
        forceIntent: 'cross',
      });
      const userBonus = cand.isUser ? profile.userPassPriorityBonus : 0;
      const u =
        (0.42 + crossEval.quality * 0.45 + userBonus) * profile.crossWeight;
      if (u > bestCrossUtility) {
        bestCrossUtility = u;
        bestCrossEval = crossEval;
        bestCrossCand = cand;
      }
    }
  }

  // 4. UTILIDADE DE PASSE (CURTO, TENSO, ENFIADA, INVERSÃO OU LOB)
  let bestPassUtility = 0;
  let bestPassEval: DynamicPassEvaluation | null = null;
  let bestPassCand: PassCandidateInfo | null = null;

  for (const cand of allies) {
    if (cand.id === carrier.id) continue;
    const dist = distance(carrier, cand);
    if (dist < 5.5 || dist > 46) continue;

    const evalPass = evaluateDynamicPass({
      origin: { x: ball.x, y: ball.y },
      receiver: cand,
      opponents,
      attackDirY,
      safetyMarginSec: profile.passSafetyMarginSec,
      powerScale: profile.passPowerScale,
    });

    if (!evalPass.viable && !underImmediatePressure) continue;

    const progress = (evalPass.targetPoint.y - carrier.y) * attackDirY;
    const lateralSpan = Math.abs(evalPass.targetPoint.x - carrier.x);
    const targetOpenSpace = spaceGrid.sampleControl(
      evalPass.targetPoint.x,
      evalPass.targetPoint.y,
      carrier.team,
    );

    const progressScore = clamp((progress + 3) / 24, 0, 1);
    const spaceAdvantage = clamp(targetOpenSpace - openSpaceAhead + 0.3, 0, 1);
    const userBonus = cand.isUser ? profile.userPassPriorityBonus : 0;
    // Bônus extra de verticalidade quando o passe quebra linhas entrando no último terço
    const targetDistGoalY = isHome
      ? evalPass.targetPoint.y
      : PITCH.height - evalPass.targetPoint.y;
    const attackZoneBonus =
      targetDistGoalY <= 30 && progress > 4 ? 0.18 : 0;

    let intentWeight = profile.shortPassWeight;
    if (evalPass.intent === 'through' || evalPass.intent === 'lob') {
      intentWeight = profile.throughPassWeight;
    } else if (evalPass.intent === 'switch' || lateralSpan >= 24) {
      intentWeight = profile.switchPlayWeight;
    }

    // Penaliza fortemente passes laterais/recuados quando NÃO está pressionado (evita "tiki-taka estéril" no meio!)
    const backwardPenalty =
      progress < 1.5 && !underImmediatePressure
        ? progress < -3
          ? 0.42
          : 0.22
        : 0;

    // Sob pressão imediata, qualquer passe seguro ganha forte bônus de desafogo
    const reliefBonus = underImmediatePressure && evalPass.viable ? 0.3 : 0;

    const u =
      (evalPass.quality * 0.4 +
        progressScore * 0.38 +
        spaceAdvantage * 0.22 +
        attackZoneBonus +
        userBonus +
        reliefBonus -
        backwardPenalty) *
      intentWeight;

    if (u > bestPassUtility) {
      bestPassUtility = u;
      bestPassEval = evalPass;
      bestPassCand = cand;
    }
  }

  // Atualiza metadados de diagnóstico para o Raio-X (F3)
  memory.lastPassTarget = bestCrossEval
    ? bestCrossEval.targetPoint
    : bestPassEval
      ? bestPassEval.targetPoint
      : null;
  memory.lastPassOpenness = bestCrossEval
    ? bestCrossEval.quality
    : bestPassEval
      ? bestPassEval.quality
      : null;
  memory.lastPassIntent = bestCrossEval
    ? 'cross'
    : bestPassEval
      ? bestPassEval.intent
      : null;

  // 5. UTILIDADE DE AFASTAR / CHUTÃO DE SEGURANÇA (CLEAR — zagueiro sufocado na própria área!)
  let clearUtility = 0;
  if (
    distToOwnGoalY <= 20 &&
    nearestOppDist <= 2.9 &&
    bestPassUtility < 0.55
  ) {
    clearUtility = 0.88;
  }

  // === SELEÇÃO COM HISTERESE ===
  const carryWithHysteresis =
    carryUtility + (memory.committedAction === 'CARRY' ? profile.utilityHysteresis : 0);

  if (shootUtility >= Math.max(carryWithHysteresis, bestPassUtility, bestCrossUtility, clearUtility) && shotDecision && shootUtility >= 0.58) {
    memory.committedAction = 'SHOOT';
    memory.commitTimer = 0;
    return {
      action: 'SHOOT',
      dribbleTarget,
      dribbleSprint: false,
      kickParams: shotDecision.params,
      kickPower: shotDecision.power,
      kickKind: 'shot',
      receiverId: null,
      receiverPoint: null,
      utilityScore: shootUtility,
    };
  }

  if (clearUtility >= Math.max(carryWithHysteresis, bestPassUtility, bestCrossUtility)) {
    const clearSide = carrier.x < PITCH.centerX ? -0.35 : 0.35;
    const clearDir = normalize({ x: clearSide, y: attackDirY });
    memory.committedAction = 'CLEAR';
    memory.commitTimer = 0;
    return {
      action: 'CLEAR',
      dribbleTarget,
      dribbleSprint: false,
      kickParams: {
        direction: clearDir,
        speed: 28.5,
        loft: 7.2,
        spin: 0,
        topspin: -0.2,
      },
      kickPower: 0.92,
      kickKind: 'pass',
      receiverId: null,
      receiverPoint: null,
      utilityScore: clearUtility,
    };
  }

  if (bestCrossEval && bestCrossCand && bestCrossUtility >= Math.max(carryWithHysteresis, bestPassUtility) && bestCrossUtility >= 0.56) {
    memory.committedAction = 'CROSS';
    memory.commitTimer = 0;
    return {
      action: 'CROSS',
      dribbleTarget,
      dribbleSprint: false,
      kickParams: bestCrossEval.params,
      kickPower: clamp(bestCrossEval.params.speed / 32, 0.55, 0.95),
      kickKind: 'pass',
      receiverId: bestCrossCand.id,
      receiverPoint: bestCrossEval.targetPoint,
      passToUser: bestCrossCand.isUser,
      passIntent: 'cross',
      utilityScore: bestCrossUtility,
    };
  }

  if (bestPassEval && bestPassCand && bestPassUtility >= carryWithHysteresis && bestPassUtility >= 0.48) {
    memory.committedAction = 'PASS';
    memory.commitTimer = 0;
    return {
      action: 'PASS',
      dribbleTarget,
      dribbleSprint: false,
      kickParams: bestPassEval.params,
      kickPower: clamp(bestPassEval.params.speed / 32, 0.42, 0.98),
      kickKind: 'pass',
      receiverId: bestPassCand.id,
      receiverPoint: bestPassEval.targetPoint,
      passToUser: bestPassCand.isUser,
      passIntent: bestPassEval.intent,
      utilityScore: bestPassUtility,
    };
  }

  // Decide continuar conduzindo e renova o commitment!
  memory.committedAction = 'CARRY';
  if (memory.commitTimer <= 0) {
    memory.commitTimer = profile.carryCommitMinSec + openSpaceAhead * 0.55;
  }

  return {
    action: 'CARRY',
    dribbleTarget,
    dribbleSprint,
    utilityScore: carryUtility,
  };
}

/**
 * Executa um duelo aéreo / cabeceio real da IA quando uma bola alta cai em janela alcançável.
 * - No ataque perto do gol: cabeceia mirando o canto aberto;
 * - Na própria área defensiva: rebate firme para longe;
 * - No meio-campo: ajeita para frente/companheiro.
 */
export function tryActorAerialHeader(
  actor: MatchFieldActor,
  ball: BallState,
  opponentGkPos: Vec2 | null,
): { headed: boolean; kind: 'shot' | 'pass'; power: number } {
  if (actor.kickCooldown > 0 || ball.inGoal !== null) {
    return { headed: false, kind: 'pass', power: 0 };
  }
  if (ball.z < 1.22 || ball.z > 2.42) {
    return { headed: false, kind: 'pass', power: 0 };
  }
  if (distance(actor, ball) > 1.38) {
    return { headed: false, kind: 'pass', power: 0 };
  }

  const isHome = actor.team === 'home';
  const attackDirY = isHome ? -1 : 1;
  const attackGoal = isHome ? PITCH.topGoal : PITCH.bottomGoal;
  const distAttackGoal = isHome ? actor.y : PITCH.height - actor.y;
  const distOwnGoal = isHome ? PITCH.height - actor.y : actor.y;

  // No meio-campo, o atleta deixa a bola baixar para dominar no pé (cabeceios focados nas duas áreas!)
  if (distAttackGoal > 18 && distOwnGoal > 20) {
    return { headed: false, kind: 'pass', power: 0 };
  }

  let dir: Vec2;
  let speed: number;
  let loft: number;
  let kind: 'shot' | 'pass';

  if (distAttackGoal <= 16.5 && Math.abs(actor.x - PITCH.centerX) <= 13.5) {
    // Cabeceio ofensivo mirando o canto mais distante do goleiro
    const gkX = opponentGkPos ? opponentGkPos.x : PITCH.centerX;
    const targetX =
      Math.abs(attackGoal.leftX + 1.0 - gkX) >= Math.abs(attackGoal.rightX - 1.0 - gkX)
        ? attackGoal.leftX + 1.0
        : attackGoal.rightX - 1.0;
    dir = normalize({ x: targetX - ball.x, y: attackGoal.lineY - ball.y });
    speed = 19.5;
    loft = 0.85;
    kind = 'shot';
  } else if (distOwnGoal <= 20) {
    // Corte defensivo de cabeça afastando para longe da área
    const side = actor.x < PITCH.centerX ? -0.45 : 0.45;
    dir = normalize({ x: side, y: attackDirY });
    speed = 18.5;
    loft = 4.6;
    kind = 'pass';
  } else {
    // Casquinha / ajeitada no meio-campo na direção do ataque
    dir = normalize({
      x: (PITCH.centerX - actor.x) * 0.05,
      y: attackDirY,
    });
    speed = 14.5;
    loft = 2.1;
    kind = 'pass';
  }

  kickBall(ball, {
    direction: dir,
    speed,
    loft,
    spin: 0,
    topspin: kind === 'shot' ? 0.45 : 0.05,
  });

  actor.hasBall = false;
  actor.holdBallTimer = 0;
  actor.kickCooldown = 0.45;
  actor.kickAnimTimer = 0.3;
  actor.kickAnimKind = kind === 'shot' ? 'shot' : 'pass';
  actor.headerJumpTimer = 0.34;
  actor.facing = Math.atan2(dir.y, dir.x);
  actor.facingDir8 = angleToDir8Hysteresis(actor.facing, actor.facingDir8);

  return { headed: true, kind, power: clamp(speed / 28, 0.45, 0.85) };
}
