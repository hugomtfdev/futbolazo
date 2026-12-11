import { PITCH, type GoalBounds } from '@/engine/match/pitch';
import { type MatchFieldActor } from '@/engine/ai/formations';
import { type KickParams } from '@/engine/physics/ball';
import { distance, normalize, type Vec2 } from '@/engine/physics/vector2';

export interface PassLaneAssessment {
  /** 0 = bloqueada por marcador, 1 = corredor completamente livre */
  openness: number;
  /** Menor distância perpendicular de um marcador ao segmento do passe */
  minBlockerDist: number;
  /** Distância do marcador mais próximo do ponto de recepção */
  receiverSpace: number;
  /** Recomenda lançamento por cima (lob) para superar bloqueio intermediário */
  recommendLob: boolean;
  /** Posição do principal marcador obstruindo o corredor, se houver */
  blockerPos: Vec2 | null;
}

export interface SmartShotDecision {
  shouldShoot: boolean;
  params: KickParams;
  power: number;
  target: Vec2;
}

export interface JockeyPositionResult {
  target: Vec2;
  /** true quando o marcador deve fechar para o bote real em vez de apenas cercar */
  commitTackle: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Avalia se a linha de passe entre `origin` e `target` está aberta, bloqueada
 * ou se pede um lançamento por cima (lob) para superar interceptadores no corredor.
 */
export function evaluatePassLane(
  origin: Vec2,
  target: Vec2,
  opponents: readonly Vec2[],
): PassLaneAssessment {
  const segX = target.x - origin.x;
  const segY = target.y - origin.y;
  const segLen = Math.hypot(segX, segY);

  if (segLen < 0.5) {
    return {
      openness: 1,
      minBlockerDist: 99,
      receiverSpace: 99,
      recommendLob: false,
      blockerPos: null,
    };
  }

  const segLenSq = segLen * segLen;
  let minBlockerDist = 99;
  let minMidBlockerDist = 99;
  let receiverSpace = 99;
  let blockerPos: Vec2 | null = null;
  let worstBlockSeverity = 0;

  for (const opp of opponents) {
    const distToReceiver = distance(opp, target);
    if (distToReceiver < receiverSpace) {
      receiverSpace = distToReceiver;
    }

    const relX = opp.x - origin.x;
    const relY = opp.y - origin.y;
    const t = (relX * segX + relY * segY) / segLenSq;

    // Considera marcadores ao longo do trajeto do passe (ignorando quem está atrás do passador)
    if (t < 0.06 || t > 0.96) continue;

    const projX = origin.x + segX * t;
    const projY = origin.y + segY * t;
    const perpDist = Math.hypot(opp.x - projX, opp.y - projY);

    // Corredor de interceptação alarga conforme a bola demora mais para percorrer o trecho
    const corridorWidth = 1.45 + t * Math.min(1.85, segLen * 0.055);

    if (perpDist < minBlockerDist) {
      minBlockerDist = perpDist;
      blockerPos = opp;
    }

    if (t >= 0.16 && t <= 0.8 && perpDist < minMidBlockerDist) {
      minMidBlockerDist = perpDist;
    }

    if (perpDist < corridorWidth) {
      const severity = 1 - perpDist / corridorWidth;
      if (severity > worstBlockSeverity) {
        worstBlockSeverity = severity;
      }
    }
  }

  // Pressão muito colada no receptor reduz a segurança da recepção
  const receiverPenalty =
    receiverSpace < 2.2 ? (2.2 - receiverSpace) * 0.22 : 0;

  const openness = clamp(1 - worstBlockSeverity * 0.92 - receiverPenalty, 0, 1);

  // Lob recomendado quando há marcador bloqueando o corredor intermediário em passe médio/longo,
  // mas o receptor tem espaço razoável para dominar na queda
  const recommendLob =
    segLen >= 11.5 &&
    segLen <= 42 &&
    minMidBlockerDist < 1.85 &&
    receiverSpace >= 2.2;

  return {
    openness,
    minBlockerDist,
    receiverSpace,
    recommendLob,
    blockerPos,
  };
}

/**
 * Calcula alvo de condução com desvio dinâmico de obstáculos:
 * em vez de correr em linha reta contra o marcador, o portador busca o corredor
 * lateral com mais espaço livre enquanto progride em direção ao gol adversário.
 */
export function computeObstacleAvoidanceDribble(
  carrier: Pick<MatchFieldActor, 'x' | 'y' | 'team'>,
  opponents: readonly Vec2[],
): Vec2 {
  const attackDirY = carrier.team === 'home' ? -1 : 1;
  const distToGoalY =
    carrier.team === 'home' ? carrier.y : PITCH.height - carrier.y;

  // Puxa gradualmente para o eixo do gol ao se aproximar do último terço
  const centerPull = distToGoalY < 34 ? 0.36 : 0.1;
  let desiredX = carrier.x + (PITCH.centerX - carrier.x) * centerPull;
  let desiredY = carrier.y + attackDirY * 13.5;

  let avoidX = 0;
  let avoidY = 0;
  let nearestThreatDist = 99;

  for (const opp of opponents) {
    const dx = opp.x - carrier.x;
    const dy = opp.y - carrier.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.05 || dist > 9.5) continue;

    // Apenas desvios de marcadores à frente ou ao lado no corredor de condução
    const forwardProj = dy * attackDirY;
    if (forwardProj < -1.2) continue;

    if (dist < nearestThreatDist) {
      nearestThreatDist = dist;
    }

    const lateralGap = Math.abs(dx);
    if (lateralGap > 4.6) continue;

    const urgency = Math.pow(1 - dist / 9.5, 1.5);

    // Escolhe lado de evasão favorecendo quem tem mais campo livre (evita se encurralar na lateral)
    let evadeSide: number;
    if (lateralGap > 0.65) {
      evadeSide = dx > 0 ? -1 : 1;
    } else {
      const spaceLeft = carrier.x - 5.5;
      const spaceRight = PITCH.width - 5.5 - carrier.x;
      evadeSide = spaceRight >= spaceLeft ? 1 : -1;
    }

    // Se já está perto da linha lateral do lado escolhido, inverte para dentro
    if (evadeSide < 0 && carrier.x < 9.5) evadeSide = 1;
    if (evadeSide > 0 && carrier.x > PITCH.width - 9.5) evadeSide = -1;

    avoidX += evadeSide * urgency * 7.2;
    // Se o marcador está colado de frente, reduz um pouco o avanço vertical para cortar pelo lado
    if (dist < 3.6 && lateralGap < 1.6) {
      avoidY -= attackDirY * urgency * 3.8;
    }
  }

  desiredX += avoidX;
  desiredY += avoidY;

  const minY = carrier.team === 'home' ? 10 : 12;
  const maxY = carrier.team === 'home' ? PITCH.height - 12 : PITCH.height - 10;

  return {
    x: clamp(desiredX, 5.2, PITCH.width - 5.2),
    y: clamp(desiredY, minY, maxY),
  };
}

/**
 * Avalia o ângulo de finalização, posição do goleiro e bloqueios de zagueiros
 * para escolher o canto mais aberto e o estilo de chute (rasteiro, colocado com curva ou cobertura).
 */
export function computeSmartShotDecision(
  carrier: Pick<MatchFieldActor, 'x' | 'y' | 'team'>,
  ballPos: Vec2,
  goal: GoalBounds,
  goalkeeperPos: Vec2 | null,
  opponents: readonly Vec2[],
): SmartShotDecision {
  const isNorth = goal.side === 'top';
  const distToGoalLine = isNorth ? carrier.y : PITCH.height - carrier.y;
  const lateralFromCenter = Math.abs(carrier.x - PITCH.centerX);

  const leftCorner: Vec2 = { x: goal.leftX + 0.48, y: goal.lineY };
  const rightCorner: Vec2 = { x: goal.rightX - 0.48, y: goal.lineY };

  const leftLane = evaluatePassLane(ballPos, leftCorner, opponents);
  const rightLane = evaluatePassLane(ballPos, rightCorner, opponents);

  // Avalia abertura real de cada canto considerando distância do goleiro + bloqueio de zagueiros
  const gkX = goalkeeperPos ? goalkeeperPos.x : PITCH.centerX;
  const leftGkGap = Math.abs(leftCorner.x - gkX);
  const rightGkGap = Math.abs(rightCorner.x - gkX);

  // Pequena preferência por chute cruzado quando o goleiro está no meio
  const crossBiasLeft = carrier.x > PITCH.centerX ? 0.35 : 0;
  const crossBiasRight = carrier.x < PITCH.centerX ? 0.35 : 0;

  const leftScore = leftGkGap * 1.45 + leftLane.openness * 2.8 + crossBiasLeft;
  const rightScore = rightGkGap * 1.45 + rightLane.openness * 2.8 + crossBiasRight;

  const chooseLeft = leftScore >= rightScore;
  const chosenLane = chooseLeft ? leftLane : rightLane;

  // Variação natural e determinística de precisão da finalização (chute no cantinho vs meia-distância sob pressão)
  const shotHash = Math.abs(Math.sin(ballPos.x * 12.9898 + ballPos.y * 78.233)) % 1;
  const pressureSpread = clamp(1 - chosenLane.openness, 0, 1) * 0.48;
  const distSpread = clamp((distToGoalLine - 10) / 16, 0, 1) * 0.36;
  const cornerInset = clamp(0.38 + shotHash * (0.56 + pressureSpread + distSpread), 0.38, 1.42);
  const chosenTarget: Vec2 = {
    x: chooseLeft ? goal.leftX + cornerInset : goal.rightX - cornerInset,
    y: goal.lineY,
  };

  const rawShotDist = distance(ballPos, chosenTarget);

  // Verifica se há zagueiro colado na linha de chute bloqueando ambos os cantos
  const bothBlockedClose =
    leftLane.minBlockerDist < 0.72 &&
    rightLane.minBlockerDist < 0.72 &&
    distToGoalLine > 10.5;

  const shouldShoot =
    distToGoalLine <= 25.0 &&
    lateralFromCenter <= (distToGoalLine > 19.0 ? 15.0 : 17.0) &&
    (!bothBlockedClose || chosenLane.openness >= 0.35);

  // Checa se o goleiro adiantou muito (oportunidade de cavadinha/cobertura)
  const gkAdvance = goalkeeperPos
    ? isNorth
      ? goalkeeperPos.y - goal.lineY
      : goal.lineY - goalkeeperPos.y
    : 2.0;
  const useChip = gkAdvance >= 4.8 && rawShotDist >= 10 && rawShotDist <= 18.5;

  let speed: number;
  let loft: number;
  let spin: number;
  let topspin: number;
  let aimTarget: Vec2 = chosenTarget;

  if (useChip) {
    speed = clamp(18.5 + rawShotDist * 0.22, 19.5, 23.2);
    loft = 5.4;
    spin = 0;
    topspin = -0.45;
  } else if (rawShotDist <= 16.5) {
    // Curta/média distância (dentro da área): alterna chute rasteiro seco cruzado e chapada alta no ângulo
    speed = clamp(27.5 + (16.5 - rawShotDist) * 0.28, 27.5, 32.0);
    const goHigh = rawShotDist >= 10.5 && Math.abs(carrier.x - PITCH.centerX) <= 5.5;
    if (goHigh) {
      const flightT = clamp(rawShotDist / (speed * 0.92), 0.28, 0.65);
      // Balística real para chegar no ângulo superior (~1.55m-1.90m de altura) sem isolar!
      const targetZ = 1.65;
      loft = clamp((targetZ + 0.5 * 14.5 * flightT * flightT) / flightT, 3.4, 6.2);
      topspin = 0.08;
    } else {
      loft = 0.72;
      topspin = 0.34;
    }
    spin = 0;
  } else {
    // Média distância (entrada da área): chute colocado com curva compensada mirando o canto
    speed = clamp(28.2 + (rawShotDist - 16) * 0.35, 28.2, 32.8);
    const flightT = clamp(rawShotDist / (speed * 0.88), 0.52, 0.88);
    const goHigh = Math.abs(carrier.x - PITCH.centerX) <= 6.5;
    const targetZ = goHigh ? 1.65 : 0.75;
    loft = clamp((targetZ + 0.5 * 14.5 * flightT * flightT) / flightT, 3.2, 6.6);
    const spinMag = 0.26;
    const curveDirX = chooseLeft ? -1 : 1;
    // Compensa o desvio Magnus na mira inicial para que a curva termine exatamente dentro da trave
    const curveOffset = clamp(0.5 * (spinMag * 0.62 * speed * 0.72) * flightT * flightT, 0.35, 1.3);
    aimTarget = {
      x: clamp(chosenTarget.x - curveDirX * curveOffset, goal.leftX + 0.48, goal.rightX - 0.48),
      y: chosenTarget.y,
    };
    spin = curveDirX * (isNorth ? 1 : -1) * spinMag;
    topspin = 0.1;
  }

  const dir = normalize({
    x: aimTarget.x - ballPos.x,
    y: aimTarget.y - ballPos.y,
  });

  return {
    shouldShoot,
    params: {
      direction: dir,
      speed,
      loft,
      spin,
      topspin,
    },
    power: clamp(speed / 30, 0.65, 0.96),
    target: chosenTarget,
  };
}

/**
 * Calcula posicionamento de marcação Jockey (contenção pelo lado do gol)
 * e decide o momento certo de avançar para o bote físico.
 */
export function computeJockeyTarget(
  defender: Vec2,
  carrierPos: Vec2,
  carrierVel: Vec2,
  ballPos: Vec2,
  defendingGoal: GoalBounds,
  carrierShielding: boolean,
): JockeyPositionResult {
  const goalCenter: Vec2 = { x: PITCH.centerX, y: defendingGoal.lineY };
  const toGoal = normalize({
    x: goalCenter.x - carrierPos.x,
    y: goalCenter.y - carrierPos.y,
  });

  const carrierSpeed = Math.hypot(carrierVel.x, carrierVel.y);
  const distToCarrier = distance(defender, carrierPos);
  const distToBall = distance(defender, ballPos);

  // Gatilho de bote: só abandona o Jockey pelo lado do gol quando está em alcance real
  // de ataque à bola, evitando correr de longe sem contenção.
  const distCarrierToGoal = Math.abs(carrierPos.y - defendingGoal.lineY);
  const inStrikeRange = distToCarrier <= 3.6 || distToBall <= 3.1;
  const commitTackle =
    inStrikeRange &&
    !carrierShielding &&
    (distToBall <= 2.6 ||
      (carrierSpeed < 3.8 && distToCarrier <= 3.3) ||
      (distCarrierToGoal <= 18.0 && distToBall <= 2.8));

  if (commitTackle) {
    // Fecha diretamente na bola com leve vantagem pelo lado do gol
    const target: Vec2 = {
      x: clamp(ballPos.x + toGoal.x * 0.22, 2, PITCH.width - 2),
      y: clamp(ballPos.y + toGoal.y * 0.22, 2.2, PITCH.height - 2.2),
    };
    return { target, commitTackle: true };
  }

  // Contenção (Jockey): posiciona-se ~1.9m entre o portador e o gol,
  // empurrando levemente para a linha lateral (fecha o eixo central)
  const sidePushX = carrierPos.x < PITCH.centerX ? 0.35 : -0.35;
  const jockeyDist = 1.95;
  const leadX = carrierPos.x + carrierVel.x * 0.16;
  const leadY = carrierPos.y + carrierVel.y * 0.16;

  return {
    target: {
      x: clamp(leadX + toGoal.x * jockeyDist + sidePushX, 2.5, PITCH.width - 2.5),
      y: clamp(leadY + toGoal.y * jockeyDist, 3, PITCH.height - 3),
    },
    commitTackle: false,
  };
}

export interface SmartSlideTackleInput {
  tackler: Vec2;
  tacklerRole: string;
  tacklerStamina: number;
  victim: Vec2 & { vx: number; vy: number; facing: number };
  ball: Vec2 & { z: number };
  shielded: boolean;
  inOwnBox: boolean;
  commitTackle: boolean;
  tackleAggression: number;
}

/**
 * Avalia se um carrinho deslizante (`tackle_slide`) é taticamente inteligente:
 * - Evita spam em portador parado ou perto demais (prioriza bote em pé com posse)
 * - Bloqueia carrinhos pelas costas e carrinhos imprudentes na própria área
 * - Exige bola acessível no chão e motivação tática (transição em velocidade, bola adiantada ou pressão limpa)
 */
export function shouldAttemptSmartSlideTackle(
  input: SmartSlideTackleInput,
): boolean {
  const {
    tackler,
    tacklerRole,
    tacklerStamina,
    victim,
    ball,
    shielded,
    inOwnBox,
    commitTackle,
    tackleAggression,
  } = input;

  if (tacklerStamina < 22 || ball.z > 0.45 || shielded) {
    return false;
  }

  const postDist = distance(tackler, victim);
  const distToBall = distance(tackler, ball);
  const aggressionFactor = clamp(tackleAggression - 0.5, 0, 1.0);
  const maxSlideDist = inOwnBox
    ? Math.min(2.25, 1.95 + aggressionFactor * 0.35)
    : 2.15 + aggressionFactor * 0.65;

  // Perto demais (< 1.42m): prefere bote em pé limpo para ficar com a posse
  if (postDist < 1.42 || postDist > maxSlideDist) {
    return false;
  }

  // Se a bola está mais longe do defensor do que o corpo do portador, o carrinho só acerta o adversário
  if (distToBall > postDist + 0.12) {
    return false;
  }

  const approach = normalize({ x: ball.x - tackler.x, y: ball.y - tackler.y });
  const victimFwd = { x: Math.cos(victim.facing), y: Math.sin(victim.facing) };
  // > 0 indica chegada pelas costas do portador (mesmo sentido que o portador corre/olha)
  const fromBehindDot = approach.x * victimFwd.x + approach.y * victimFwd.y;

  // Bloqueia carrinhos pelas costas; na própria área exige ângulo frontal/lateral muito limpo
  if (inOwnBox) {
    if (fromBehindDot > 0.1 || distToBall > postDist - 0.12) {
      return false;
    }
  } else if (fromBehindDot > 0.28) {
    return false;
  }

  // Atacantes dão menos carrinhos e apenas quando a bola está claramente exposta fora da área
  const isForward = tacklerRole === 'LS' || tacklerRole === 'RS';
  if (isForward && (inOwnBox || distToBall > postDist - 0.1 || fromBehindDot > 0.15)) {
    return false;
  }

  const carrierSpeed = Math.hypot(victim.vx, victim.vy);
  const ballOffsetFromVictim = distance(victim, ball);

  const fastTransitionCut =
    carrierSpeed >= 3.2 && distToBall <= postDist + 0.05;
  const exposedTouchCut =
    ballOffsetFromVictim >= 0.52 && distToBall <= postDist - 0.05;
  const aggressivePressCut =
    !inOwnBox &&
    tackleAggression >= 1.05 &&
    commitTackle &&
    fromBehindDot <= 0.12 &&
    distToBall <= 2.05;

  return fastTransitionCut || exposedTouchCut || aggressivePressCut;
}

/**
 * Seleciona o melhor alvo de cobertura para o 2º marcador defensivo:
 * fecha o corredor de passe para o atacante mais perigoso do time adversário,
 * mantendo sobra pelo lado do gol protegido.
 */
export function computeCoverDefenderTarget(
  carrierPos: Vec2,
  attackingTeamReceivers: readonly Vec2[],
  defendingGoal: GoalBounds,
): Vec2 {
  const isDefendingNorth = defendingGoal.side === 'top';
  let mostDangerous: Vec2 | null = null;
  let bestThreat = -Infinity;

  for (const rec of attackingTeamReceivers) {
    const distFromCarrier = distance(carrierPos, rec);
    if (distFromCarrier < 4.5 || distFromCarrier > 34) continue;

    // Ameaça cresce quanto mais perto do gol defendido o receptor está
    const goalProximity = isDefendingNorth
      ? PITCH.height - rec.y
      : rec.y;
    const centrality = 22 - Math.abs(rec.x - PITCH.centerX) * 0.5;
    const threat = goalProximity * 1.15 + centrality - distFromCarrier * 0.25;

    if (threat > bestThreat) {
      bestThreat = threat;
      mostDangerous = rec;
    }
  }

  if (mostDangerous) {
    // Fica a 58% do caminho entre o portador e o receptor perigoso, levemente pelo lado do gol
    const goalBiasY = isDefendingNorth ? -1.4 : 1.4;
    return {
      x: clamp(carrierPos.x * 0.42 + mostDangerous.x * 0.58, 4.5, PITCH.width - 4.5),
      y: clamp(
        carrierPos.y * 0.42 + mostDangerous.y * 0.58 + goalBiasY,
        5.5,
        PITCH.height - 5.5,
      ),
    };
  }

  // Fallback: sobra defensiva clássica entre a bola e o centro do gol
  const sobraY = isDefendingNorth ? carrierPos.y - 7.5 : carrierPos.y + 7.5;
  return {
    x: clamp(carrierPos.x + (PITCH.centerX - carrierPos.x) * 0.34, 5, PITCH.width - 5),
    y: clamp(sobraY, 6, PITCH.height - 6),
  };
}

export interface PassOptionCandidate {
  pos: Vec2;
  vel: Vec2;
  isUser: boolean;
  id: string;
}

export interface SelectedPassDecision {
  candidate: PassOptionCandidate;
  lane: PassLaneAssessment;
  useLob: boolean;
  isReliefPass: boolean;
}

/**
 * Seleciona o melhor passe analisando progresso, linha de passe livre,
 * espaço do receptor, opção de lançamento alto (lob) e passe de desafogo sob pressão.
 */
export function selectSmartPassTarget(
  carrier: Pick<MatchFieldActor, 'id' | 'x' | 'y' | 'team'>,
  candidates: readonly PassOptionCandidate[],
  opponents: readonly Vec2[],
  underPressure: boolean,
): SelectedPassDecision | null {
  const attackDirY = carrier.team === 'home' ? -1 : 1;

  let bestProgressive: SelectedPassDecision | null = null;
  let bestProgressiveScore = -Infinity;

  let bestRelief: SelectedPassDecision | null = null;
  let bestReliefScore = -Infinity;

  for (const cand of candidates) {
    if (cand.id === carrier.id) continue;
    const dist = distance(carrier, cand.pos);
    if (dist < 5.0 || dist > 36) continue;

    // Progresso positivo na direção do gol adversário
    const progress = (cand.pos.y - carrier.y) * attackDirY;
    const lane = evaluatePassLane(carrier, cand.pos, opponents);

    // Qualidade efetiva considerando possibilidade de passar por cima (lob)
    const effectiveOpenness = lane.recommendLob
      ? Math.max(lane.openness, 0.72)
      : lane.openness;

    // Bônus de protagonismo para o usuário (#9) quando está em posição razoável
    const userBonus = cand.isUser ? 9.5 : 0;
    const idealDistPenalty = Math.abs(dist - 15) * 0.28;
    const spaceBonus = Math.min(8, lane.receiverSpace) * 1.15;

    // 1. Opção progressiva (avançando ou tabelando perto do ataque)
    const minProgress = cand.isUser ? -4 : 2.0;
    if (progress >= minProgress && effectiveOpenness >= 0.32) {
      const score =
        progress * 1.25 +
        effectiveOpenness * 16 +
        spaceBonus +
        userBonus -
        idealDistPenalty;

      if (score > bestProgressiveScore) {
        bestProgressiveScore = score;
        bestProgressive = {
          candidate: cand,
          lane,
          useLob: lane.recommendLob,
          isReliefPass: false,
        };
      }
    }

    // 2. Opção de desafogo / inversão (passe lateral ou recuado seguro quando pressionado)
    if (progress >= -16 && effectiveOpenness >= 0.58 && lane.receiverSpace >= 3.0) {
      const reliefScore =
        effectiveOpenness * 18 +
        spaceBonus * 1.3 +
        (progress * 0.4) +
        (cand.isUser ? 4 : 0) -
        Math.abs(dist - 13) * 0.22;

      if (reliefScore > bestReliefScore) {
        bestReliefScore = reliefScore;
        bestRelief = {
          candidate: cand,
          lane,
          useLob: lane.recommendLob,
          isReliefPass: true,
        };
      }
    }
  }

  // Se houver opção progressiva claramente viável, prefere progredir!
  if (bestProgressive) {
    // Sob forte pressão, se a opção progressiva estiver apertada e houver desafogo muito mais limpo, desafoga
    if (
      underPressure &&
      bestProgressive.lane.openness < 0.42 &&
      !bestProgressive.useLob &&
      bestRelief &&
      bestRelief.lane.openness >= 0.75
    ) {
      return bestRelief;
    }
    return bestProgressive;
  }

  // Sem passe progressivo limpo: sob pressão ou travado, executa desafogo
  if (bestRelief && (underPressure || bestRelief.lane.openness >= 0.7)) {
    return bestRelief;
  }

  return null;
}
