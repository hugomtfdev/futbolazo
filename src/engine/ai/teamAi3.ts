import { PITCH } from '@/engine/match/pitch';
import { type TeamSide } from '@/engine/match/matchRules';
import { type PlayerState } from '@/engine/match/player';
import { type MatchFieldActor } from '@/engine/ai/formations';
import { type PassRequestState } from '@/engine/ai/teammateAi';
import {
  DEFAULT_AI_PROFILE,
  type AiTuningProfile,
} from '@/engine/ai/aiProfile';
import {
  predictBallTrajectory,
  SpaceControlGrid,
  type BallTrajectoryPlan,
  type MovingEntity,
} from '@/engine/ai/spatialAnalysis';
import {
  computeTeamTacticalPlan,
  type ActivePassFlight,
  type TeamTacticalPlan,
} from '@/engine/ai/teamDirector';
import {
  createActorBrainMemory,
  decideCarrierAction,
  tryActorAerialHeader,
  type ActorBrainMemory,
  type PassCandidateInfo,
} from '@/engine/ai/utilityBrain';
import { kickBall, type BallState } from '@/engine/physics/ball';
import { isBodyShieldingBall } from '@/engine/physics/collisions';
import { shouldAttemptSmartSlideTackle } from '@/engine/ai/tactics';
import { isRecklessTackleFoul } from '@/engine/match/setPieces';
import {
  applyActorFirstTouch,
  stepActorLocomotion,
  stepActorPhysicalDribble,
} from '@/engine/physics/locomotion';
import { angleToDir8 } from '@/engine/renderer/animator';
import { distance, normalize, type Vec2 } from '@/engine/physics/vector2';
import { angleToDir8Hysteresis } from '@/engine/renderer/animator';

export interface MatchAiFoulEvent {
  offendingTeam: TeamSide;
  victimIsUser: boolean;
  spot: Vec2;
  severe: boolean;
}

export interface MatchAi3StepResult {
  carrierTeam: TeamSide | null;
  carrierId: string | null;
  kicked: boolean;
  kickTeam: TeamSide | null;
  kickPower: number;
  kickKind: 'pass' | 'shot' | 'header' | null;
  tackledBy: 'away' | 'home' | 'user' | null;
  interceptedBy: TeamSide | null;
  passToUser: boolean;
  foul: MatchAiFoulEvent | null;
}

const AI3_CONSTANTS = {
  CONTROL_DISTANCE: 1.06,
  MAX_CONTROL_HEIGHT: 1.38,
  TACKLE_RANGE_VS_USER: 0.96,
  TACKLE_RANGE_VS_AI: 0.96,
  USER_TACKLE_RANGE_PASSIVE: 1.12,
  USER_TACKLE_RANGE_ACTIVE: 1.55,
  USER_SLIDE_TACKLE_RANGE: 1.94,
  TACKLE_IMMUNITY_SECONDS: 0.65,
  MIN_SEPARATION: 2.3,
} as const;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Coordenador Simétrico da IA 3.0 (M4):
 * Gerencia SpaceControlGrid (10 Hz), previsão de trajetória TTI, Diretores Táticos dos 2 times,
 * Utility AI com commitment/histerese, receptor ativo de passe e duelos aéreos.
 */
export class MatchAiCoordinator {
  public readonly spaceGrid = new SpaceControlGrid();
  public homeProfile: AiTuningProfile;
  public awayProfile: AiTuningProfile;
  public activePass: ActivePassFlight | null = null;
  public lastHomePlan: TeamTacticalPlan | null = null;
  public lastAwayPlan: TeamTacticalPlan | null = null;
  public lastTrajectory: BallTrajectoryPlan | null = null;

  private readonly memories = new Map<string, ActorBrainMemory>();
  private gridTimer = 0;

  constructor(
    homeProfile: AiTuningProfile = DEFAULT_AI_PROFILE,
    awayProfile: AiTuningProfile = homeProfile,
  ) {
    this.homeProfile = homeProfile;
    this.awayProfile = awayProfile;
  }

  public get profile(): AiTuningProfile {
    return this.homeProfile;
  }

  public set profile(p: AiTuningProfile) {
    this.homeProfile = p;
    this.awayProfile = p;
  }

  public getProfileForTeam(team: TeamSide): AiTuningProfile {
    return team === 'home' ? this.homeProfile : this.awayProfile;
  }

  public reset(): void {
    this.activePass = null;
    this.lastHomePlan = null;
    this.lastAwayPlan = null;
    this.lastTrajectory = null;
    this.memories.clear();
    this.gridTimer = 0;
  }

  public getActorMemory(actorId: string): ActorBrainMemory {
    let mem = this.memories.get(actorId);
    if (!mem) {
      mem = createActorBrainMemory();
      this.memories.set(actorId, mem);
    }
    return mem;
  }

  public step(params: {
    actors: MatchFieldActor[];
    player: PlayerState;
    ball: BallState;
    passRequest: PassRequestState;
    dt: number;
    gkHasBall: TeamSide | null;
    awayGoalkeeperPos: Vec2;
    homeGoalkeeperPos: Vec2;
    userTackleAttempt: boolean;
    aiOnly: boolean;
    lastTouchTeam: TeamSide | null;
    holdKickoff?: boolean;
    allowFouls?: boolean;
  }): MatchAi3StepResult {
    const {
      actors,
      player,
      ball,
      passRequest,
      dt,
      gkHasBall,
      awayGoalkeeperPos,
      homeGoalkeeperPos,
      userTackleAttempt,
      aiOnly,
      lastTouchTeam,
      holdKickoff = false,
      allowFouls = true,
    } = params;

    const result: MatchAi3StepResult = {
      carrierTeam: null,
      carrierId: null,
      kicked: false,
      kickTeam: null,
      kickPower: 0,
      kickKind: null,
      tackledBy: null,
      interceptedBy: null,
      passToUser: false,
      foul: null,
    };

    // 1. Atualiza timers de pedido de passe, passe em voo e cooldowns de todos os atletas
    if (passRequest.activeTimer > 0) {
      passRequest.activeTimer = Math.max(0, passRequest.activeTimer - dt);
    }
    if (passRequest.cooldown > 0) {
      passRequest.cooldown = Math.max(0, passRequest.cooldown - dt);
    }
    if (this.activePass) {
      this.activePass.timer -= dt;
      if (this.activePass.timer <= 0) {
        this.activePass = null;
      }
    }

    for (const actor of actors) {
      if (actor.kickCooldown > 0) {
        actor.kickCooldown = Math.max(0, actor.kickCooldown - dt);
      }
      if (actor.kickAnimTimer > 0) {
        actor.kickAnimTimer = Math.max(0, actor.kickAnimTimer - dt);
      }
      if (actor.tackleImmunityTimer > 0) {
        actor.tackleImmunityTimer = Math.max(0, actor.tackleImmunityTimer - dt);
      }
      if (actor.headerJumpTimer > 0) {
        actor.headerJumpTimer = Math.max(0, actor.headerJumpTimer - dt);
      }
      if (actor.tackleCooldown > 0) {
        actor.tackleCooldown = Math.max(0, actor.tackleCooldown - dt);
      }
      if (actor.tackleTimer > 0) {
        actor.tackleTimer = Math.max(0, actor.tackleTimer - dt);
      }
      // Garante que bots sem bola nunca fiquem travados em pose de 'receive' após passar ou perder a posse
      if (!actor.hasBall) {
        if (actor.firstTouchTimer > 0) {
          actor.firstTouchTimer = Math.max(0, actor.firstTouchTimer - dt);
        }
        if (actor.dribbleTouchTimer > 0) {
          actor.dribbleTouchTimer = Math.max(0, actor.dribbleTouchTimer - dt);
        }
      }
    }

    // Durante kickoff, segura todos exatamente nas posições oficiais de saída olhando para a bola
    if (holdKickoff) {
      for (const actor of actors) {
        actor.vx = 0;
        actor.vy = 0;
        actor.gait = 'idle';
        actor.facing = Math.atan2(ball.y - actor.y, ball.x - actor.x);
        actor.facingDir8 = angleToDir8Hysteresis(actor.facing, actor.facingDir8);
      }
      return result;
    }

    const homeActors = actors.filter((a) => a.team === 'home');
    const awayActors = actors.filter((a) => a.team === 'away');
    const homeEntities: MovingEntity[] = aiOnly ? homeActors : [player, ...homeActors];
    const awayEntities: MovingEntity[] = awayActors;

    // 2. Atualiza SpaceControlGrid a 10 Hz + Trajectory compartilhada 1x por tick
    this.gridTimer -= dt;
    if (this.gridTimer <= 0) {
      this.gridTimer = 0.1;
      this.spaceGrid.update(homeEntities, awayEntities);
    }
    const trajectory = predictBallTrajectory(ball, 2.0, 0.08);
    this.lastTrajectory = trajectory;

    // Se a bola entrou no gol ou algum goleiro está segurando, ninguém de linha tem a bola
    if (ball.inGoal !== null || gkHasBall !== null) {
      for (const a of actors) {
        a.hasBall = false;
        a.holdBallTimer = 0;
      }
      this.activePass = null;
    }

    // 3. Valida posse atual (garantindo posse única limpa)
    const userHasBall = !aiOnly && player.hasBall && gkHasBall === null && ball.inGoal === null;
    if (userHasBall) {
      for (const a of actors) {
        a.hasBall = false;
        a.holdBallTimer = 0;
      }
      passRequest.activeTimer = 0;
      this.activePass = null;
    }

    let aiCarrier = actors.find((a) => a.hasBall) ?? null;
    if (aiCarrier) {
      const dBall = distance(aiCarrier, ball);
      if (
        aiCarrier.kickCooldown > 0 ||
        ball.z > AI3_CONSTANTS.MAX_CONTROL_HEIGHT ||
        dBall > AI3_CONSTANTS.CONTROL_DISTANCE * 1.95
      ) {
        aiCarrier.hasBall = false;
        aiCarrier.holdBallTimer = 0;
        aiCarrier = null;
      }
    }

    // 3B. Se o adversário tem a posse e o usuário (#9) deu bote / carrinho físico
    if (!aiOnly && gkHasBall === null && ball.inGoal === null) {
      const userSlidingNow = player.tackleTimer > 0 && player.tackleKind === 'slide';
      // Verifica carrinho imprudente do usuário em qualquer adversário sem alcançar a bola
      if (allowFouls && userSlidingNow) {
        for (const opp of awayActors) {
          const foulCheck = isRecklessTackleFoul({
            tackler: player,
            victim: opp,
            ball,
            tackleKind: 'slide',
            victimShielding: isBodyShieldingBall(opp, ball, player),
            tackleDir: { x: player.tackleDirX, y: player.tackleDirY },
          });
          if (foulCheck.foul) {
            result.foul = {
              offendingTeam: 'home',
              victimIsUser: false,
              spot: { x: opp.x, y: opp.y },
              severe: foulCheck.severe,
            };
            return result;
          }
        }
      }
    }

    if (!aiOnly && aiCarrier && aiCarrier.team === 'away' && gkHasBall === null) {
      const distUser = distance(player, aiCarrier);
      const distUserToBall = distance(player, ball);
      const userLunging = userTackleAttempt || player.tackleTimer > 0;
      const userSliding = player.tackleTimer > 0 && player.tackleKind === 'slide';
      const userTackleRange = userSliding
        ? AI3_CONSTANTS.USER_SLIDE_TACKLE_RANGE
        : userLunging
          ? AI3_CONSTANTS.USER_TACKLE_RANGE_ACTIVE
          : AI3_CONSTANTS.USER_TACKLE_RANGE_PASSIVE;
      const awayShielding = isBodyShieldingBall(aiCarrier, ball, player);

      const userCanDispossess =
        (!awayShielding && distUser <= userTackleRange) ||
        distUserToBall <= (userSliding ? 1.55 : userLunging ? 1.25 : 0.82);

      if (
        player.kickCooldown <= 0 &&
        aiCarrier.tackleImmunityTimer <= 0 &&
        userCanDispossess
      ) {
        aiCarrier.hasBall = false;
        aiCarrier.holdBallTimer = 0;
        aiCarrier.kickCooldown = userSliding ? 1.0 : 0.85;

        const pushDir = normalize({
          x: aiCarrier.x - player.x,
          y: aiCarrier.y - player.y,
        });
        const pushForce = userSliding ? 4.2 : 2.8;
        aiCarrier.vx += pushDir.x * pushForce;
        aiCarrier.vy += pushDir.y * pushForce;

        if (userSliding || (userLunging && distUserToBall > 1.12)) {
          const pokeDir =
            player.tackleTimer > 0
              ? { x: player.tackleDirX, y: player.tackleDirY }
              : normalize({ x: ball.x - player.x, y: ball.y - player.y });
          const pokeSpeed = userSliding ? 11.2 : 8.2;
          ball.vx = pokeDir.x * pokeSpeed;
          ball.vy = pokeDir.y * pokeSpeed;
          ball.vz = userSliding ? 1.45 : 1.1;
          player.hasBall = false;
        } else {
          player.hasBall = true;
          player.firstTouchTimer = 0.12;
          player.tackleTimer = 0;
        }
        player.kickAnimTimer = userLunging ? 0.22 : 0;
        this.activePass = null;
        aiCarrier = null;
        result.tackledBy = 'user';
      }
    }

    // 4. Determina posse consolidada e gera os planos dos Diretores Táticos (Casa + Visitante)
    const userHasBallNow = !aiOnly && player.hasBall && gkHasBall === null;
    const possessionTeam: TeamSide | null =
      gkHasBall !== null
        ? gkHasBall
        : userHasBallNow
          ? 'home'
          : aiCarrier
            ? aiCarrier.team
            : null;

    const carrierPos: Vec2 =
      gkHasBall === 'home'
        ? homeGoalkeeperPos
        : gkHasBall === 'away'
          ? awayGoalkeeperPos
          : userHasBallNow
            ? { x: player.x, y: player.y }
            : aiCarrier
              ? { x: aiCarrier.x, y: aiCarrier.y }
              : { x: ball.x, y: ball.y };

    const carrierVel: Vec2 = userHasBallNow
      ? { x: player.vx, y: player.vy }
      : aiCarrier
        ? { x: aiCarrier.vx, y: aiCarrier.vy }
        : { x: ball.vx, y: ball.vy };

    const carrierId = userHasBallNow ? 'user' : aiCarrier?.id ?? null;
    const userDistToBall = aiOnly ? Infinity : distance(player, ball);

    const homePlan = computeTeamTacticalPlan({
      team: 'home',
      teamActors: homeActors,
      opponentActors: awayEntities,
      allActors: actors,
      ball,
      trajectory,
      spaceGrid: this.spaceGrid,
      possessionTeam,
      carrierPos,
      carrierVel,
      carrierId,
      activePass: this.activePass,
      userPos: aiOnly ? null : { x: player.x, y: player.y },
      userDistToBall,
      profile: this.homeProfile,
    });

    const awayPlan = computeTeamTacticalPlan({
      team: 'away',
      teamActors: awayActors,
      opponentActors: homeEntities,
      allActors: actors,
      ball,
      trajectory,
      spaceGrid: this.spaceGrid,
      possessionTeam,
      carrierPos,
      carrierVel,
      carrierId,
      activePass: this.activePass,
      userPos: null,
      userDistToBall: Infinity,
      profile: this.awayProfile,
    });

    this.lastHomePlan = homePlan;
    this.lastAwayPlan = awayPlan;

    // 5. Ação do Portador IA via Utility AI 3.0 (condução física, passe TTI, cruzamento, chute ou clear)
    if (aiCarrier && gkHasBall === null && ball.inGoal === null) {
      aiCarrier.holdBallTimer += dt;
      const isHome = aiCarrier.team === 'home';
      const mem = this.getActorMemory(aiCarrier.id);
      const alliesList: PassCandidateInfo[] = isHome
        ? [
            ...(aiOnly
              ? []
              : [
                  {
                    id: 'user',
                    x: player.x,
                    y: player.y,
                    vx: player.vx,
                    vy: player.vy,
                    maxSpeed: 5.5,
                    sprintSpeed: 7.4,
                    isUser: true,
                    role: 'RS',
                  },
                ]),
            ...homeActors
              .filter((a) => a.id !== aiCarrier!.id)
              .map((a) => ({
                id: a.id,
                x: a.x,
                y: a.y,
                vx: a.vx,
                vy: a.vy,
                maxSpeed: a.maxSpeed,
                sprintSpeed: a.sprintSpeed,
                isUser: false,
                role: a.role,
              })),
          ]
        : awayActors
            .filter((a) => a.id !== aiCarrier!.id)
            .map((a) => ({
              id: a.id,
              x: a.x,
              y: a.y,
              vx: a.vx,
              vy: a.vy,
              maxSpeed: a.maxSpeed,
              sprintSpeed: a.sprintSpeed,
              isUser: false,
              role: a.role,
            }));

      const decision = decideCarrierAction({
        carrier: aiCarrier,
        memory: mem,
        ball,
        allies: alliesList,
        opponents: isHome ? awayEntities : homeEntities,
        opponentGkPos: isHome ? awayGoalkeeperPos : homeGoalkeeperPos,
        spaceGrid: this.spaceGrid,
        userRequestActive: isHome && !aiOnly && passRequest.activeTimer > 0,
        profile: this.getProfileForTeam(aiCarrier.team),
        dt,
      });

      if (decision.action === 'CARRY' || !decision.kickParams) {
        stepActorLocomotion(aiCarrier, decision.dribbleTarget, dt, {
          sprint: decision.dribbleSprint,
          speedMultiplier: 0.92,
        });
        stepActorPhysicalDribble(aiCarrier, ball, dt);
        result.carrierTeam = aiCarrier.team;
        result.carrierId = aiCarrier.id;
      } else {
        // Executa passe, cruzamento, chute ou afastamento com potência física real!
        kickBall(ball, decision.kickParams);
        aiCarrier.hasBall = false;
        aiCarrier.holdBallTimer = 0;
        aiCarrier.kickCooldown = decision.action === 'SHOOT' ? 0.55 : 0.45;
        aiCarrier.kickAnimTimer = decision.action === 'SHOOT' ? 0.28 : 0.26;
        aiCarrier.kickAnimKind = decision.action === 'SHOOT' ? 'shot' : 'pass';
        aiCarrier.facing = Math.atan2(
          decision.kickParams.direction.y,
          decision.kickParams.direction.x,
        );
        aiCarrier.facingDir8 = angleToDir8Hysteresis(
          aiCarrier.facing,
          aiCarrier.facingDir8,
        );

        result.kicked = true;
        result.kickTeam = aiCarrier.team;
        result.kickPower = decision.kickPower ?? 0.65;
        result.kickKind = decision.kickKind ?? 'pass';
        result.passToUser = Boolean(decision.passToUser);

        if (decision.passToUser) {
          passRequest.activeTimer = 0;
        }

        // Registra passe em voo para que o receptor designado ataque o ponto futuro!
        if (
          decision.receiverId &&
          decision.receiverId !== 'user' &&
          decision.receiverPoint
        ) {
          this.activePass = {
            team: aiCarrier.team,
            passerId: aiCarrier.id,
            receiverId: decision.receiverId,
            targetPoint: decision.receiverPoint,
            timer: 1.75,
          };
        } else {
          this.activePass = null;
        }
        aiCarrier = null;
      }
    }

    // 6. Move todos os atletas de linha conforme seus papéis do Diretor Tático (com separação suave)
    for (let i = 0; i < actors.length; i++) {
      const actor = actors[i];
      if (aiCarrier && actor.id === aiCarrier.id) continue;

      const plan = actor.team === 'home' ? homePlan : awayPlan;
      const assignment = plan.assignments.get(actor.id);
      if (!assignment) continue;

      let tx = assignment.target.x;
      let ty = assignment.target.y;

      // Separação leve anti-aglomeração (desligada para chaser/receiver/tackler para não desviar da bola)
      const isBallEngaged =
        assignment.role === 'CHASER' ||
        assignment.role === 'RECEIVER' ||
        assignment.role === 'TACKLER';

      if (!isBallEngaged) {
        for (let j = 0; j < actors.length; j++) {
          if (i === j) continue;
          const other = actors[j];
          const sx = actor.x - other.x;
          const sy = actor.y - other.y;
          const d = Math.hypot(sx, sy);
          if (d > 0.001 && d < AI3_CONSTANTS.MIN_SEPARATION) {
            const push =
              ((AI3_CONSTANTS.MIN_SEPARATION - d) / AI3_CONSTANTS.MIN_SEPARATION) *
              2.1;
            tx += (sx / d) * push;
            ty += (sy / d) * push;
          }
        }
      }

      // Se o bot está no meio de um carrinho deslizante, mantém o deslize físico real na grama
      if (actor.tackleTimer > 0 && actor.tackleKind === 'slide') {
        const progress = 1 - Math.min(1, actor.tackleTimer / 0.36);
        const slideSpeed = 9.2 * (1 - progress * 0.78);
        actor.vx = actor.tackleDirX * slideSpeed;
        actor.vy = actor.tackleDirY * slideSpeed;
        actor.x = clamp(actor.x + actor.vx * dt, 0.5, PITCH.width - 0.5);
        actor.y = clamp(actor.y + actor.vy * dt, 0.5, PITCH.height - 0.5);
        actor.gait = 'slide';
        actor.facing = Math.atan2(actor.tackleDirY, actor.tackleDirX);
        actor.facingDir8 = angleToDir8(actor.facing);
      } else {
        // Se o usuário acabou de executar uma finta/corte seco, desacelera brevemente o marcador direto!
        const fooledByUserFeint =
          !aiOnly &&
          userHasBallNow &&
          actor.team === 'away' &&
          (assignment.role === 'PRESSER' || assignment.role === 'TACKLER') &&
          player.feintTimer > 0;

        stepActorLocomotion(
          actor,
          {
            x: clamp(tx, 1.8, PITCH.width - 1.8),
            y: clamp(ty, 2.0, PITCH.height - 2.0),
          },
          dt,
          {
            sprint: assignment.sprint && !fooledByUserFeint,
            jockey: assignment.jockey || fooledByUserFeint,
            lookAt: assignment.lookAt,
            speedMultiplier: fooledByUserFeint ? 0.62 : 1.0,
          },
        );
      }

      // 6B. Tentativa de desarme (bote em pé ou carrinho deslizante agressivo) sobre portador adversário
      const isPressingOrTackling =
        assignment.role === 'TACKLER' || assignment.role === 'PRESSER';
      const fooledNow =
        !aiOnly &&
        userHasBallNow &&
        actor.team === 'away' &&
        isPressingOrTackling &&
        player.feintTimer > 0;

      if (
        !result.kicked &&
        result.tackledBy === null &&
        isPressingOrTackling &&
        !fooledNow &&
        gkHasBall === null &&
        ball.inGoal === null
      ) {
        const targetVictim =
          userHasBallNow && actor.team === 'away'
            ? {
                isUser: true as const,
                x: player.x,
                y: player.y,
                vx: player.vx,
                vy: player.vy,
                facing: player.facing,
                immune: player.kickCooldown > 0,
              }
            : aiCarrier && aiCarrier.team !== actor.team
              ? {
                  isUser: false as const,
                  x: aiCarrier.x,
                  y: aiCarrier.y,
                  vx: aiCarrier.vx,
                  vy: aiCarrier.vy,
                  facing: aiCarrier.facing,
                  immune: aiCarrier.tackleImmunityTimer > 0,
                }
              : null;

        if (targetVictim && !targetVictim.immune) {
          const postDist = distance(actor, targetVictim);
          const distToBall = distance(actor, ball);
          const shielded = isBodyShieldingBall(targetVictim, ball, actor);
          const actorProfile = this.getProfileForTeam(actor.team);
          const ownPenaltyY =
            actor.team === 'away'
              ? actor.y <= PITCH.penaltyAreaDepth + 1.0
              : actor.y >= PITCH.height - PITCH.penaltyAreaDepth - 1.0;
          const inOwnBox =
            ownPenaltyY && Math.abs(actor.x - PITCH.centerX) <= PITCH.penaltyAreaWidth * 0.52;

          // Gatilho inteligente de CARRINHO DESLIZANTE (tackle_slide) da IA:
          // Evita carrinhos pelas costas, spam em portador parado e pênaltis imprudentes na área
          const canStartSlide =
            actor.tackleTimer <= 0 &&
            actor.tackleCooldown <= 0 &&
            actor.kickCooldown <= 0 &&
            shouldAttemptSmartSlideTackle({
              tackler: actor,
              tacklerRole: actor.role,
              tacklerStamina: actor.stamina,
              victim: targetVictim,
              ball,
              shielded,
              inOwnBox,
              commitTackle: Boolean(assignment.commitTackle),
              tackleAggression: actorProfile.tackleAggression,
            });

          if (canStartSlide) {
            const aimX = ball.x + targetVictim.vx * 0.14 - actor.x;
            const aimY = ball.y + targetVictim.vy * 0.14 - actor.y;
            const dir = normalize({ x: aimX, y: aimY });
            if (dir.x !== 0 || dir.y !== 0) {
              actor.tackleTimer = 0.36;
              actor.tackleKind = 'slide';
              actor.tackleCooldown = inOwnBox ? 3.2 : 2.35;
              actor.tackleDirX = dir.x;
              actor.tackleDirY = dir.y;
              actor.stamina = Math.max(0, actor.stamina - 12);
              actor.facing = Math.atan2(dir.y, dir.x);
              actor.facingDir8 = angleToDir8(actor.facing);
              actor.gait = 'slide';
            }
          }

          const isSliding = actor.tackleTimer > 0 && actor.tackleKind === 'slide';

          // Checagem de falta em bote em pé ou carrinho imprudente por trás / sem tocar na bola
          if (allowFouls && (assignment.commitTackle || isSliding)) {
            const foulCheck = isRecklessTackleFoul({
              tackler: actor,
              victim: targetVictim,
              ball,
              tackleKind: isSliding ? 'slide' : 'stand',
              victimShielding: shielded,
              tackleDir: isSliding
                ? { x: actor.tackleDirX, y: actor.tackleDirY }
                : undefined,
            });
            if (foulCheck.foul) {
              result.foul = {
                offendingTeam: actor.team,
                victimIsUser: targetVictim.isUser,
                spot: { x: targetVictim.x, y: targetVictim.y },
                severe: foulCheck.severe,
              };
              return result;
            }
          }

          const reachDist = isSliding
            ? 1.58
            : targetVictim.isUser
              ? AI3_CONSTANTS.TACKLE_RANGE_VS_USER
              : AI3_CONSTANTS.TACKLE_RANGE_VS_AI;
          const ballReach = isSliding ? 1.24 : 0.78;
          const canReach =
            (assignment.commitTackle || isSliding) &&
            ((!shielded && postDist <= reachDist) || distToBall <= ballReach);

          if (canReach) {
            if (!isSliding) {
              actor.tackleTimer = 0.22;
              actor.tackleKind = 'stand';
              actor.tackleCooldown = 0.65;
            }
            if (targetVictim.isUser) {
              player.hasBall = false;
              player.firstTouchTimer = 0;
              player.isCharging = false;
              player.chargeTime = 0;
              player.kickCooldown = isSliding ? 0.78 : 0.65;
            } else if (aiCarrier) {
              aiCarrier.hasBall = false;
              aiCarrier.holdBallTimer = 0;
              aiCarrier.kickCooldown = isSliding ? 0.88 : 0.78;
            }

            if (isSliding) {
              // Carrinho limpo espirra a bola para longe do portador!
              const pokeDir =
                actor.tackleDirX !== 0 || actor.tackleDirY !== 0
                  ? { x: actor.tackleDirX, y: actor.tackleDirY }
                  : normalize({ x: ball.x - actor.x, y: ball.y - actor.y });
              ball.vx = pokeDir.x * 10.2;
              ball.vy = pokeDir.y * 10.2;
              ball.vz = 1.25;
              actor.hasBall = false;
              aiCarrier = null;
              result.tackledBy = actor.team;
            } else {
              actor.hasBall = true;
              actor.holdBallTimer = 0;
              actor.tackleImmunityTimer = AI3_CONSTANTS.TACKLE_IMMUNITY_SECONDS;
              applyActorFirstTouch(actor, ball);
              aiCarrier = actor;
              result.carrierTeam = actor.team;
              result.carrierId = actor.id;
              result.tackledBy = actor.team;
            }
          }
        }
      }
    }

    // 7. Disputa de Bola Livre: Cabeceio Aéreo Real + Domínio/Interceptação Realista no Chão
    if (
      !result.kicked &&
      !aiCarrier &&
      !userHasBallNow &&
      gkHasBall === null &&
      ball.inGoal === null
    ) {
      // 7A. Duelo aéreo (bola entre 1.22m e 2.42m): o atleta mais próximo disputa de cabeça!
      if (ball.z >= 1.22 && ball.z <= 2.42) {
        let bestHeaderActor: MatchFieldActor | null = null;
        let bestHeaderDist = 1.38;
        for (const actor of actors) {
          if (actor.kickCooldown > 0) continue;
          const d = distance(actor, ball);
          if (d < bestHeaderDist) {
            bestHeaderDist = d;
            bestHeaderActor = actor;
          }
        }
        if (bestHeaderActor) {
          const oppGk =
            bestHeaderActor.team === 'home' ? awayGoalkeeperPos : homeGoalkeeperPos;
          const headRes = tryActorAerialHeader(bestHeaderActor, ball, oppGk);
          if (headRes.headed) {
            this.activePass = null;
            result.kicked = true;
            result.kickTeam = bestHeaderActor.team;
            result.kickKind = headRes.kind === 'shot' ? 'header' : 'pass';
            result.kickPower = headRes.power;
            return result;
          }
        }
      }

      // 7B. Domínio / Interceptação no chão (respeita velocidade real da bola: foguetes não colam magicamente!)
      if (ball.z <= AI3_CONSTANTS.MAX_CONTROL_HEIGHT) {
        const ballSpeed = Math.hypot(ball.vx, ball.vy);
        const userVeryClose = !aiOnly && userDistToBall <= 1.35;

        let winner: MatchFieldActor | null = null;
        let bestScore = Infinity;

        for (const actor of actors) {
          if (actor.kickCooldown > 0) continue;
          // Se o usuário está praticamente em cima da bola, companheiros não roubam a bola dele
          if (actor.team === 'home' && userVeryClose) continue;

          const d = distance(actor, ball);
          const isIntendedReceiver =
            this.activePass !== null && this.activePass.receiverId === actor.id;
          const isSameTeamAsPass =
            this.activePass !== null && this.activePass.team === actor.team;

          // Raio de alcance realista:
          // - Receptor esperado tem leitura corporal completa (até 1.06m mesmo em passe tenso)
          // - Defensor tentando cortar passe rasgado (> 20 m/s) precisa estar realmente na linha (< 0.64m)!
          const reach = isIntendedReceiver
            ? AI3_CONSTANTS.CONTROL_DISTANCE
            : !isSameTeamAsPass && ballSpeed > 20
              ? 0.64
              : !isSameTeamAsPass && ballSpeed > 14
                ? 0.78
                : AI3_CONSTANTS.CONTROL_DISTANCE * 0.94;

          if (d <= reach) {
            const receiverPriority = isIntendedReceiver ? -0.3 : 0;
            const score = d + receiverPriority;
            if (score < bestScore) {
              bestScore = score;
              winner = actor;
            }
          }
        }

        if (winner) {
          const wasOpponentBall =
            lastTouchTeam !== null && lastTouchTeam !== winner.team;
          winner.hasBall = true;
          winner.holdBallTimer = 0;
          winner.tackleImmunityTimer = AI3_CONSTANTS.TACKLE_IMMUNITY_SECONDS;
          applyActorFirstTouch(winner, ball);

          // Reinicia a memória do novo portador para conduzir com naturalidade
          const mem = this.getActorMemory(winner.id);
          mem.committedAction = 'CARRY';
          mem.commitTimer = this.getProfileForTeam(winner.team).carryCommitMinSec;
          mem.evalCooldown = 0.08;

          this.activePass = null;
          result.carrierTeam = winner.team;
          result.carrierId = winner.id;
          if (wasOpponentBall) {
            result.interceptedBy = winner.team;
          }
        }
      }
    }

    return result;
  }
}
