import { PITCH } from '@/engine/match/pitch';
import { type TeamSide } from '@/engine/match/matchRules';
import { type MatchFieldActor } from '@/engine/ai/formations';
import { type AiTuningProfile } from '@/engine/ai/aiProfile';
import {
  solveTimeToIntercept,
  type BallTrajectoryPlan,
  type MovingEntity,
  type SpaceControlGrid,
} from '@/engine/ai/spatialAnalysis';
import {
  computeCoverDefenderTarget,
  computeJockeyTarget,
} from '@/engine/ai/tactics';
import { isBodyShieldingBall } from '@/engine/physics/collisions';
import { type BallState } from '@/engine/physics/ball';
import { distance, type Vec2 } from '@/engine/physics/vector2';

export type TeamPhase =
  | 'BUILD_UP'
  | 'PROGRESSION'
  | 'FINAL_THIRD'
  | 'COUNTER_ATTACK'
  | 'HIGH_PRESS'
  | 'MID_BLOCK'
  | 'LOW_BLOCK'
  | 'LOOSE_BALL';

export type DirectorRole =
  | 'CARRIER'
  | 'RECEIVER'
  | 'CHASER'
  | 'PRESSER'
  | 'TACKLER'
  | 'COVER'
  | 'LANE_CUT'
  | 'MAN_MARK'
  | 'DEF_LINE'
  | 'OUTLET'
  | 'SUPPORT'
  | 'WIDE_WING'
  | 'DEEP_RUN'
  | 'BOX_TARGET'
  | 'REST_DEF';

export interface ActorTacticalAssignment {
  actorId: string;
  role: DirectorRole;
  target: Vec2;
  sprint: boolean;
  jockey: boolean;
  lookAt: Vec2;
  commitTackle?: boolean;
}

export interface TeamTacticalPlan {
  team: TeamSide;
  phase: TeamPhase;
  assignments: Map<string, ActorTacticalAssignment>;
}

export interface ActivePassFlight {
  team: TeamSide;
  passerId: string;
  receiverId: string;
  targetPoint: Vec2;
  timer: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function detectTeamPhase(
  team: TeamSide,
  possessionTeam: TeamSide | null,
  ballY: number,
  oppDefLineY: number,
): TeamPhase {
  if (possessionTeam === null) return 'LOOSE_BALL';

  // Progresso da bola rumo ao gol adversário (0 = próprio fundo, 105 = gol rival)
  const attackProgress = team === 'home' ? PITCH.height - ballY : ballY;

  if (possessionTeam === team) {
    // Contra-ataque: bola no meio-campo com zaga adversária ainda alta
    const oppHighLine =
      team === 'home' ? oppDefLineY > 38 : oppDefLineY < PITCH.height - 38;
    if (attackProgress >= 36 && attackProgress <= 72 && oppHighLine) {
      return 'COUNTER_ATTACK';
    }
    if (attackProgress >= 70) return 'FINAL_THIRD';
    if (attackProgress >= 38) return 'PROGRESSION';
    return 'BUILD_UP';
  }

  // Sem posse: bloco alto, médio ou baixo conforme altura da bola
  if (attackProgress >= 66) return 'HIGH_PRESS';
  if (attackProgress >= 34) return 'MID_BLOCK';
  return 'LOW_BLOCK';
}

function getBacklineY(actors: readonly MatchFieldActor[], team: TeamSide): number {
  const defs = actors.filter((a) => a.team === team && a.line === 'def');
  if (defs.length === 0) return team === 'home' ? 78 : 27;
  const sum = defs.reduce((acc, d) => acc + d.y, 0);
  return sum / defs.length;
}

function shiftOutOfShadow(
  target: Vec2,
  opponents: readonly Vec2[],
  minGap = 3.2,
): Vec2 {
  let tx = target.x;
  let ty = target.y;
  for (const opp of opponents) {
    const dx = tx - opp.x;
    const dy = ty - opp.y;
    const d = Math.hypot(dx, dy);
    if (d < minGap) {
      const side = dx >= 0 ? 1 : -1;
      tx += side * (minGap - d + 0.5);
      ty += (dy >= 0 ? 1 : -1) * 0.7;
    }
  }
  return {
    x: clamp(tx, 4.0, PITCH.width - 4.0),
    y: clamp(ty, 5.5, PITCH.height - 5.5),
  };
}

/**
 * Diretor Tático de Time (M4):
 * Coordena os 10 atletas de linha de um time sem conflito de papéis,
 * combinando Space Map, TTI, fase do jogo, receptor ativo de passe e protagonismo do usuário (#9).
 */
export function computeTeamTacticalPlan(params: {
  team: TeamSide;
  teamActors: readonly MatchFieldActor[];
  opponentActors: readonly MovingEntity[];
  allActors: readonly MatchFieldActor[];
  ball: BallState;
  trajectory: BallTrajectoryPlan;
  spaceGrid: SpaceControlGrid;
  possessionTeam: TeamSide | null;
  carrierPos: Vec2;
  carrierVel: Vec2;
  carrierId: string | null;
  activePass: ActivePassFlight | null;
  userPos: Vec2 | null;
  userDistToBall: number;
  profile: AiTuningProfile;
}): TeamTacticalPlan {
  const {
    team,
    teamActors,
    opponentActors,
    allActors,
    ball,
    trajectory,
    spaceGrid,
    possessionTeam,
    carrierPos,
    carrierVel,
    carrierId,
    activePass,
    userPos,
    userDistToBall,
    profile,
  } = params;

  const assignments = new Map<string, ActorTacticalAssignment>();
  const attackDirY: -1 | 1 = team === 'home' ? -1 : 1;
  const attackingGoalY = team === 'home' ? 0 : PITCH.height;
  const defendingGoal = team === 'home' ? PITCH.bottomGoal : PITCH.topGoal;
  const oppTeam: TeamSide = team === 'home' ? 'away' : 'home';
  const oppBacklineY = getBacklineY(allActors, oppTeam);

  const phase = detectTeamPhase(team, possessionTeam, ball.y, oppBacklineY);
  const assigned = new Set<string>();

  const setRole = (
    actor: MatchFieldActor,
    role: DirectorRole,
    target: Vec2,
    sprint: boolean,
    jockey = false,
    lookAt: Vec2 = ball,
    commitTackle = false,
  ): void => {
    const isBallRole = role === 'CHASER' || role === 'RECEIVER' || role === 'PRESSER';
    const marginX = isBallRole ? 0.5 : 2.2;
    const marginY = isBallRole ? 0.5 : 2.5;
    assignments.set(actor.id, {
      actorId: actor.id,
      role,
      target: {
        x: clamp(target.x, marginX, PITCH.width - marginX),
        y: clamp(target.y, marginY, PITCH.height - marginY),
      },
      sprint,
      jockey,
      lookAt,
      commitTackle,
    });
    assigned.add(actor.id);
  };

  // === CASO A: BOLA LIVRE (Ninguém está com a posse) ===
  if (possessionTeam === null) {
    // 1. Se existe um passe em voo deste time destinado a um companheiro específico, ele ataca a recepção!
    if (activePass && activePass.team === team) {
      const receiver = teamActors.find(
        (a) => a.id === activePass.receiverId && a.kickCooldown <= 0,
      );
      if (receiver) {
        const intercept = solveTimeToIntercept(receiver, trajectory, 2.35);
        setRole(receiver, 'RECEIVER', intercept.point, true, false, ball);
      }
    }

    // 2. Elege exatamente 1 BALL_CHASER com o menor TTI real (respeitando prioridade do usuário se muito perto!)
    const userHasPriority =
      team === 'home' && userPos !== null && userDistToBall <= 2.5;

    if (!userHasPriority && assigned.size === 0) {
      let bestActor: MatchFieldActor | null = null;
      let bestTime = Infinity;
      let bestPoint: Vec2 = { x: ball.x, y: ball.y };

      for (const actor of teamActors) {
        if (actor.kickCooldown > 0) continue;
        const sol = solveTimeToIntercept(actor, trajectory, 2.35);
        if (sol.time < bestTime) {
          bestTime = sol.time;
          bestActor = actor;
          bestPoint = sol.point;
        }
      }

      if (bestActor) {
        setRole(bestActor, 'CHASER', bestPoint, true, false, ball);
      }
    }

    // 3. Demais jogadores mantêm estrutura equilibrada pronta para transição
    for (const actor of teamActors) {
      if (assigned.has(actor.id)) continue;
      const ballNormX = (ball.x - PITCH.centerX) / (PITCH.width * 0.5);
      const ballNormY = (ball.y - PITCH.centerY) / (PITCH.height * 0.5);
      const vRange = actor.line === 'def' ? 17 : actor.line === 'mid' ? 22 : 22;
      const hRange = actor.line === 'def' ? 8 : 9.5;
      const tx = actor.anchorX + ballNormX * hRange;
      const ty = actor.anchorY + ballNormY * vRange;
      setRole(actor, 'DEF_LINE', { x: tx, y: ty }, false, false, ball);
    }

    return { team, phase, assignments };
  }

  // === CASO B: TIME COM A POSSE (Ataque Coordenado) ===
  if (possessionTeam === team) {
    // 1. Portador da bola (quando é um atleta IA)
    const carrier = teamActors.find((a) => a.id === carrierId);
    if (carrier) {
      setRole(carrier, 'CARRIER', carrier, false, false, ball);
    }

    const freeAllies = teamActors.filter((a) => !assigned.has(a.id));
    const distCarrierGoalY = Math.abs(carrierPos.y - attackingGoalY);

    // 2. Presença coordenada na área no Último Terço (1º pau, 2º pau, entrada da área)
    if (phase === 'FINAL_THIRD' || distCarrierGoalY <= 34) {
      const boxCandidates = freeAllies
        .filter((a) => a.line === 'fwd' || a.role === 'LM' || a.role === 'RM')
        .sort((a, b) => Math.abs(a.y - attackingGoalY) - Math.abs(b.y - attackingGoalY));

      const carrierLeft = carrierPos.x < PITCH.centerX;
      const boxSlots: Vec2[] = [
        // 1º pau
        {
          x: PITCH.centerX + (carrierLeft ? -5.8 : 5.8),
          y: attackingGoalY - attackDirY * 9.5,
        },
        // 2º pau
        {
          x: PITCH.centerX + (carrierLeft ? 6.6 : -6.6),
          y: attackingGoalY - attackDirY * 11.2,
        },
        // Marca do pênalti / entrada da área
        {
          x: PITCH.centerX + (carrierLeft ? 1.5 : -1.5),
          y: attackingGoalY - attackDirY * 16.8,
        },
      ];

      let slotIdx = 0;
      for (const cand of boxCandidates) {
        if (slotIdx >= boxSlots.length) break;
        // Se for um ponta do mesmo lado do portador perto da linha de fundo, deixe-o dar apoio/amplitude
        const candLeft = cand.anchorX < PITCH.centerX;
        if ((cand.role === 'LM' || cand.role === 'RM') && candLeft === carrierLeft && distance(cand, carrierPos) < 16) {
          continue;
        }
        let slot = boxSlots[slotIdx++];
        // Evita sobrepor o espaço do usuário (#9) na área
        if (team === 'home' && userPos && distance(slot, userPos) < 5.2) {
          slot = {
            x: userPos.x < PITCH.centerX ? PITCH.centerX + 7.2 : PITCH.centerX - 7.2,
            y: slot.y,
          };
        }
        const openSlot = shiftOutOfShadow(slot, opponentActors, 3.0);
        setRole(cand, 'BOX_TARGET', openSlot, true, false, carrierPos);
      }
    }

    // 3. Corrida em profundidade (DEEP_RUN — facão atacando bolso livre no Space Map nas costas da zaga!)
    const deepCandidates = teamActors.filter(
      (a) => !assigned.has(a.id) && (a.line === 'fwd' || a.role === 'LM' || a.role === 'RM'),
    );
    if (deepCandidates.length > 0 && distCarrierGoalY > 22) {
      const runner = deepCandidates[0];
      const runSideMinX = runner.anchorX < PITCH.centerX ? 8 : PITCH.centerX + 2;
      const runSideMaxX = runner.anchorX < PITCH.centerX ? PITCH.centerX - 2 : PITCH.width - 8;
      const targetBandY = clamp(
        oppBacklineY + attackDirY * 4.5,
        10,
        PITCH.height - 10,
      );
      const pocket = spaceGrid.findBestOpenPocket(
        team,
        {
          minX: runSideMinX,
          maxX: runSideMaxX,
          minY: Math.min(targetBandY, targetBandY - attackDirY * 8),
          maxY: Math.max(targetBandY, targetBandY - attackDirY * 8),
        },
        runner,
      );
      let runTarget = pocket.point;
      if (team === 'home' && userPos && distance(runTarget, userPos) < 6.0) {
        runTarget = {
          x: clamp(userPos.x < PITCH.centerX ? userPos.x + 12 : userPos.x - 12, 8, PITCH.width - 8),
          y: runTarget.y,
        };
      }
      setRole(runner, 'DEEP_RUN', runTarget, true, false, carrierPos);
    }

    // 4. Amplitude nas alas (WIDE_WING — pontas e lateral do lado da bola abrem para cruzar/inverter!)
    for (const actor of teamActors) {
      if (assigned.has(actor.id)) continue;
      const isLeft = actor.anchorX < PITCH.centerX;
      const isWinger = actor.role === 'LM' || actor.role === 'RM';
      const isFullback = actor.role === 'LB' || actor.role === 'RB';
      const carrierOnMyFlank = isLeft
        ? carrierPos.x < PITCH.centerX - 3
        : carrierPos.x > PITCH.centerX + 3;

      if (isWinger) {
        const wingX = isLeft ? 7.5 : PITCH.width - 7.5;
        const forwardAdvance = carrierOnMyFlank ? 13.5 : 16.5;
        const wingY = clamp(
          carrierPos.y + attackDirY * forwardAdvance,
          10.5,
          PITCH.height - 10.5,
        );
        setRole(
          actor,
          'WIDE_WING',
          shiftOutOfShadow({ x: wingX, y: wingY }, opponentActors, 3.0),
          phase === 'COUNTER_ATTACK' || distCarrierGoalY < 45,
          false,
          carrierPos,
        );
      } else if (isFullback && carrierOnMyFlank && distCarrierGoalY < 68) {
        // Overlap / apoio largo do lateral do lado da bola
        const fbX = isLeft ? 6.0 : PITCH.width - 6.0;
        const fbY = clamp(
          carrierPos.y + attackDirY * 7.5,
          14,
          PITCH.height - 14,
        );
        setRole(actor, 'WIDE_WING', { x: fbX, y: fbY }, true, false, carrierPos);
      }
    }

    // 5. Apoio em Triângulo (SUPPORT — 2 jogadores sempre oferecendo linha limpa próxima ao portador!)
    const supportCandidates = teamActors
      .filter((a) => !assigned.has(a.id) && a.line !== 'def')
      .sort((a, b) => distance(a, carrierPos) - distance(b, carrierPos));

    const supportOffsets: Vec2[] = [
      // Apoio diagonal à frente
      {
        x: carrierPos.x < PITCH.centerX ? 11.5 : -11.5,
        y: attackDirY * 7.5,
      },
      // Apoio de segurança / desafogo levemente atrás e por dentro
      {
        x: carrierPos.x < PITCH.centerX ? 9.0 : -9.0,
        y: -attackDirY * 7.0,
      },
    ];

    for (let i = 0; i < Math.min(2, supportCandidates.length); i++) {
      const sup = supportCandidates[i];
      const off = supportOffsets[i];
      const raw: Vec2 = {
        x: clamp(carrierPos.x + off.x, 7.5, PITCH.width - 7.5),
        y: clamp(carrierPos.y + off.y, 12, PITCH.height - 12),
      };
      const pocket = spaceGrid.findBestOpenPocket(
        team,
        {
          minX: clamp(raw.x - 6, 6, PITCH.width - 6),
          maxX: clamp(raw.x + 6, 6, PITCH.width - 6),
          minY: clamp(raw.y - 6, 10, PITCH.height - 10),
          maxY: clamp(raw.y + 6, 10, PITCH.height - 10),
        },
        raw,
      );
      setRole(
        sup,
        'SUPPORT',
        shiftOutOfShadow(pocket.point, opponentActors, 3.2),
        false,
        false,
        carrierPos,
      );
    }

    // 6. Rest Defense (zagueiros e lateral do lado oposto mantêm proteção contra contra-ataque)
    const restLineY =
      team === 'home'
        ? clamp(Math.max(48, carrierPos.y + 24), 48, 86)
        : clamp(Math.min(PITCH.height - 48, carrierPos.y - 24), 19, PITCH.height - 48);

    for (const actor of teamActors) {
      if (assigned.has(actor.id)) continue;
      const shiftX = (carrierPos.x - PITCH.centerX) * 0.22;
      const target: Vec2 = {
        x: clamp(actor.anchorX + shiftX, 7, PITCH.width - 7),
        y: actor.line === 'def' ? restLineY : clamp(restLineY + attackDirY * 14, 18, PITCH.height - 18),
      };
      setRole(actor, 'REST_DEF', target, false, false, carrierPos);
    }

    return { team, phase, assignments };
  }

  // === CASO C: TIME SEM POSSE (Defesa Coordenada — Pressão, Cobertura, Linha e Marcação na Área) ===
  const sortedByCarrier = teamActors
    .filter((a) => a.kickCooldown <= 0)
    .map((a) => ({ actor: a, dist: distance(a, carrierPos) }))
    .sort((a, b) => a.dist - b.dist);

  // 1. Marcador Primário (PRESSER / TACKLER em Jockey inteligente)
  const primary = sortedByCarrier[0];
  if (primary && primary.dist <= 26) {
    const presser = primary.actor;
    const shielded = isBodyShieldingBall(carrierPos, ball, presser);
    const jockey = computeJockeyTarget(
      presser,
      carrierPos,
      carrierVel,
      ball,
      defendingGoal,
      shielded,
    );
    // Ajusta agressividade de bote de forma contínua pelo perfil da IA
    const distToBall = distance(presser, ball);
    const commitRange = 1.65 + profile.tackleAggression * 1.15;
    const aggressiveCommit =
      jockey.commitTackle &&
      (!shielded || distToBall <= 1.2) &&
      distToBall <= commitRange;

    setRole(
      presser,
      aggressiveCommit ? 'TACKLER' : 'PRESSER',
      jockey.target,
      aggressiveCommit || primary.dist > 5.0,
      !aggressiveCommit && primary.dist <= 4.5,
      ball,
      aggressiveCommit,
    );
  }

  // 2. Cobertura (COVER — fecha linha de passe para o atacante mais perigoso)
  const secondary = sortedByCarrier.find((item) => !assigned.has(item.actor.id));
  if (secondary && secondary.dist <= 28) {
    const oppReceivers = opponentActors.filter(
      (o) => distance(o, carrierPos) > 2.2,
    );
    const coverTarget = computeCoverDefenderTarget(
      carrierPos,
      oppReceivers,
      defendingGoal,
    );
    setRole(
      secondary.actor,
      'COVER',
      coverTarget,
      secondary.dist > 9,
      false,
      carrierPos,
    );
  }

  // 3. Marcação Individual na Área (MAN_MARK — zagueiros colam em atacantes dentro do último terço defensivo!)
  const dangerousOppsInBox = opponentActors
    .filter((opp) => {
      const distOwnGoal = Math.abs(opp.y - defendingGoal.lineY);
      return (
        distOwnGoal <= 24 &&
        Math.abs(opp.x - PITCH.centerX) <= 22 &&
        distance(opp, carrierPos) > 3.5
      );
    })
    .sort(
      (a, b) =>
        Math.abs(a.y - defendingGoal.lineY) - Math.abs(b.y - defendingGoal.lineY),
    );

  const availableDefs = teamActors.filter(
    (a) => !assigned.has(a.id) && a.line === 'def',
  );
  for (const opp of dangerousOppsInBox) {
    if (availableDefs.length === 0) break;
    availableDefs.sort((a, b) => distance(a, opp) - distance(b, opp));
    const marker = availableDefs.shift()!;
    // Posiciona-se ~1.6m pelo lado do gol defendido (goal-side marking)
    const goalSideY = defendingGoal.side === 'top' ? -1.6 : 1.6;
    const goalSideX = opp.x < PITCH.centerX ? 0.6 : -0.6;
    setRole(
      marker,
      'MAN_MARK',
      { x: opp.x + goalSideX, y: opp.y + goalSideY },
      distance(marker, opp) > 4.5,
      distance(marker, opp) <= 3.5,
      carrierPos,
    );
  }

  // 4. Fechador de corredor central (LANE_CUT — 1 volante fecha o funil entre a bola e a meia-lua)
  const laneCutter = teamActors.find(
    (a) => !assigned.has(a.id) && (a.role === 'LCM' || a.role === 'RCM'),
  );
  if (laneCutter) {
    const goalDir = defendingGoal.side === 'top' ? -1 : 1;
    const cutX = carrierPos.x * 0.55 + PITCH.centerX * 0.45;
    const cutY = clamp(
      carrierPos.y + goalDir * 11.5,
      14,
      PITCH.height - 14,
    );
    setRole(laneCutter, 'LANE_CUT', { x: cutX, y: cutY }, false, false, carrierPos);
  }

  // 5. Válvula de escape para contra-ataque (OUTLET — atacante fica pronto para receber bola longa!)
  const outlet = teamActors.find((a) => !assigned.has(a.id) && a.line === 'fwd');
  if (outlet) {
    const outletY =
      team === 'home'
        ? clamp(Math.min(carrierPos.y - 16, 56), 28, 60)
        : clamp(Math.max(carrierPos.y + 16, PITCH.height - 56), PITCH.height - 60, PITCH.height - 28);
    const outletX = carrierPos.x < PITCH.centerX ? PITCH.centerX + 9 : PITCH.centerX - 9;
    setRole(outlet, 'OUTLET', { x: outletX, y: outletY }, false, false, carrierPos);
  }

  // 6. Linha Defensiva & Bloco Médio Alinhado (DEF_LINE)
  const ballNormX = (ball.x - PITCH.centerX) / (PITCH.width * 0.5);
  const ballNormY = (ball.y - PITCH.centerY) / (PITCH.height * 0.5);
  const blockShiftY = -attackDirY * (5.2 - profile.defensiveLineShift);

  // Altura coerente da última linha defensiva para evitar buracos entre zagueiros e laterais
  const baseDefLineY =
    team === 'home'
      ? clamp(76 + ballNormY * 18 + blockShiftY, 50, 92)
      : clamp(29 + ballNormY * 18 + blockShiftY, 13, 55);

  for (const actor of teamActors) {
    if (assigned.has(actor.id)) continue;
    const funnelX =
      actor.anchorX +
      ballNormX * (actor.line === 'def' ? 7.5 : 9.0) +
      (ball.x - actor.anchorX) * 0.14;

    const targetY =
      actor.line === 'def'
        ? baseDefLineY + (actor.role === 'LB' || actor.role === 'RB' ? attackDirY * 2.2 : 0)
        : clamp(actor.anchorY + ballNormY * 21 + blockShiftY, 12, PITCH.height - 12);

    setRole(
      actor,
      'DEF_LINE',
      { x: funnelX, y: targetY },
      distance(actor, { x: funnelX, y: targetY }) > 12,
      false,
      ball,
    );
  }

  return { team, phase, assignments };
}
