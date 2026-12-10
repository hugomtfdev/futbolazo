import { PITCH } from '@/engine/match/pitch';
import {
  createBall,
  kickBall,
  stepBallPhysics,
  type BallState,
} from '@/engine/physics/ball';
import {
  resolveBallBodyCollisions,
  resolveBodyCollisions,
  type PhysicsBody,
} from '@/engine/physics/collisions';
import {
  createPlayer,
  findAssistedPassTarget,
  PLAYER_CONSTANTS,
  stepPlayer,
  type BallImpactPoint,
  type PassAssistTarget,
  type PlayerState,
  type ShotStyle,
} from '@/engine/match/player';
import {
  createGoalkeeper,
  enforceGoalkeeperPossessionBubble,
  stepGoalkeeper,
  type GoalkeeperState,
} from '@/engine/ai/goalkeeper';
import {
  createMatchFieldActors,
  resetActorsToKickoff,
  USER_STRIKER_KICKOFF,
  USER_STRIKER_KICKOFF_DEFEND,
  type MatchFieldActor,
} from '@/engine/ai/formations';
import {
  createPassRequestState,
  triggerPassRequest,
  type PassRequestState,
} from '@/engine/ai/teammateAi';
import {
  DEFAULT_AI_PROFILE,
  type AiTuningProfile,
} from '@/engine/ai/aiProfile';
import { MatchAiCoordinator } from '@/engine/ai/teamAi3';
import {
  createMatchRulesState,
  enterSetPiecePhase,
  registerMatchGoal,
  resumeFromSetPiece,
  startSecondHalf,
  stepMatchRules,
  type MatchRulesState,
  type TeamSide,
} from '@/engine/match/matchRules';
import {
  createFoulDecision,
  createSetPieceSetup,
  detectOutOfBounds,
  enforceSetPiecePlayerConstraints,
  executeSetPieceDelivery,
  executeUserSetPieceKick,
  SET_PIECE_CONSTANTS,
  stepSetPieceActors,
  type OutOfBoundsDecision,
  type SetPieceKind,
  type SetPieceState,
} from '@/engine/match/setPieces';
import { normalize, type Vec2 } from '@/engine/physics/vector2';
import { angleToDir8 } from '@/engine/renderer/animator';
import {
  classifyUserKick,
  createPlayerMatchStats,
  recordPlayerMatchEvent,
  type MatchStatEventKind,
  type PlayerMatchStats,
} from '@/engine/match/matchRating';
import {
  buildTacticalDebugSnapshot,
  type TacticalDebugSnapshot,
} from '@/engine/ai/tacticalDebug';

export type MatchControlMode = 'human' | 'ai_vs_ai';

export interface MatchSimulationOptions {
  /** 'human' = usuário controla #9 da casa; 'ai_vs_ai' = 22 atletas controlados pela IA */
  mode?: MatchControlMode;
  /** Semente opcional para variação determinística de kickoff/ritmo no modo headless */
  seed?: number;
  /** Duração real de cada tempo em segundos (padrão 90s) */
  halfDurationSeconds?: number;
  /** Perfil de pesos da IA 3.0 compartilhado pelos dois times (M4/M6) */
  aiProfile?: AiTuningProfile;
  /** Perfil específico da IA do time da casa (sobrescreve `aiProfile`) */
  homeAiProfile?: AiTuningProfile;
  /** Perfil específico da IA do time visitante (sobrescreve `aiProfile`) */
  awayAiProfile?: AiTuningProfile;
}

export interface MatchStepInput {
  moveX: number;
  moveY: number;
  sprint: boolean;
  aimWorld: Vec2;
  chargingShot: boolean;
  releaseShot: boolean;
  quickPass: boolean;
  chargingPass: boolean;
  releasePass: boolean;
  lobPass: boolean;
  knockOn: boolean;
  skillCut?: boolean;
  tackleLunge: boolean;
  slideTackle?: boolean;
  shotStyle: ShotStyle;
  curveSetting: number;
  ballImpact?: BallImpactPoint | null;
  earlySetPieceRequest?: boolean;
}

export const IDLE_MATCH_INPUT: MatchStepInput = {
  moveX: 0,
  moveY: 0,
  sprint: false,
  aimWorld: { x: PITCH.centerX, y: 0 },
  chargingShot: false,
  releaseShot: false,
  quickPass: false,
  chargingPass: false,
  releasePass: false,
  lobPass: false,
  knockOn: false,
  tackleLunge: false,
  shotStyle: 'normal',
  curveSetting: 0,
  earlySetPieceRequest: false,
};

export type MatchActorId = 'user' | 'home_ai' | 'away_ai' | 'home_gk' | 'away_gk';

export type MatchSimEvent =
  | { type: 'kickoff_start' }
  | { type: 'reset_kickoff' }
  | { type: 'halftime'; homeScore: number; awayScore: number }
  | { type: 'fulltime'; homeScore: number; awayScore: number }
  | { type: 'bounce'; intensity: number }
  | { type: 'post_hit'; intensity: number; x: number; y: number }
  | {
      type: 'goal';
      side: 'top' | 'bottom';
      scoringTeam: TeamSide;
      speed: number;
      x: number;
      y: number;
    }
  | {
      type: 'deflection';
      team: TeamSide;
      isUser: boolean;
      intensity: number;
      x: number;
      y: number;
    }
  | {
      type: 'kick';
      team: TeamSide;
      actor: MatchActorId;
      kind: 'pass' | 'shot' | 'lob_pass' | 'header';
      shotStyle?: ShotStyle;
      power: number;
      x: number;
      y: number;
    }
  | { type: 'first_touch'; x: number; y: number }
  | { type: 'knock_on'; x: number; y: number }
  | { type: 'feint'; x: number; y: number }
  | { type: 'tackle_started'; kind: 'stand' | 'slide'; x: number; y: number }
  | { type: 'tackle_won'; by: 'away' | 'home' | 'user'; x: number; y: number }
  | { type: 'interception'; team: TeamSide; x: number; y: number }
  | {
      type: 'foul';
      team: TeamSide;
      offendingTeam: TeamSide;
      kind: 'free_kick' | 'penalty';
      x: number;
      y: number;
      severe: boolean;
    }
  | {
      type: 'gk_save';
      side: 'top' | 'bottom';
      team: TeamSide;
      kind: 'catch' | 'parry';
      intensity: number;
      x: number;
      y: number;
    }
  | {
      type: 'gk_distribute';
      side: 'top' | 'bottom';
      team: TeamSide;
      power: number;
      x: number;
      y: number;
    }
  | {
      type: 'set_piece_start';
      kind: SetPieceKind;
      team: TeamSide;
      userIsTaker?: boolean;
    }
  | {
      type: 'set_piece_execute';
      kind: SetPieceKind;
      team: TeamSide;
      power: number;
      kickKind?: 'shot' | 'pass' | 'lob_pass';
      shotStyle?: ShotStyle;
      x: number;
      y: number;
    }
  | { type: 'stat_recorded' };

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Núcleo puro da simulação de partida 11v11 (ZERO DOM, ZERO Canvas, ZERO Audio).
 * Compartilhado entre o `MatchEngine` jogável (60 FPS) e o simulador headless IA vs IA.
 */
export class MatchSimulation {
  public readonly mode: MatchControlMode;
  public readonly aiOnly: boolean;
  private readonly halfDurationSeconds?: number;
  private rng: (() => number) | null;
  private seed: number | undefined;

  public rules: MatchRulesState;
  public ball: BallState;
  public player: PlayerState;
  public awayGoalkeeper: GoalkeeperState;
  public homeGoalkeeper: GoalkeeperState;
  public fieldActors: MatchFieldActor[];
  public ai: MatchAiCoordinator;
  public passRequest: PassRequestState;
  public lastTouchTeam: TeamSide | null = 'home';
  public lastTouchActor: MatchActorId | null = null;
  public activeSetPiece: SetPieceState | null = null;
  public playerStats: PlayerMatchStats;
  public pendingUserAction: { kind: 'pass' | 'shot'; age: number } | null = null;
  public userAssistWindow: { timer: number } | null = null;
  public userInterceptCooldown = 0;
  public foulCooldown = 0;
  public passAssistTarget: PassAssistTarget | null = null;
  public elapsedTime = 0;

  constructor(options: MatchSimulationOptions = {}) {
    this.mode = options.mode ?? 'human';
    this.aiOnly = this.mode === 'ai_vs_ai';
    this.halfDurationSeconds = options.halfDurationSeconds;
    this.seed = options.seed;
    this.rng = options.seed !== undefined ? createMulberry32(options.seed) : null;

    this.rules = createMatchRulesState();
    this.ball = createBall(PITCH.centerX, PITCH.centerY);
    this.player = createPlayer(USER_STRIKER_KICKOFF.x, USER_STRIKER_KICKOFF.y);
    this.awayGoalkeeper = createGoalkeeper('top');
    this.homeGoalkeeper = createGoalkeeper('bottom');
    this.fieldActors = createMatchFieldActors(this.aiOnly);
    const homeProfile = options.homeAiProfile ?? options.aiProfile ?? DEFAULT_AI_PROFILE;
    const awayProfile = options.awayAiProfile ?? options.aiProfile ?? DEFAULT_AI_PROFILE;
    this.ai = new MatchAiCoordinator(homeProfile, awayProfile);
    this.passRequest = createPassRequestState();
    this.playerStats = createPlayerMatchStats();

    this.restartMatch(options.seed);
  }

  public restartMatch(newSeed?: number): void {
    if (newSeed !== undefined) {
      this.seed = newSeed;
    }
    this.rng = this.seed !== undefined ? createMulberry32(this.seed) : null;

    this.rules = createMatchRulesState();
    if (this.halfDurationSeconds !== undefined) {
      this.rules.halfDurationSeconds = this.halfDurationSeconds;
    }
    if (this.aiOnly && this.rng && this.rng() >= 0.5) {
      this.rules.kickoffTeam = 'away';
    }
    this.playerStats = createPlayerMatchStats();
    this.elapsedTime = 0;
    this.fieldActors = createMatchFieldActors(this.aiOnly);

    // Pequena variação individual determinística de ritmo em lotes seeded (evita 20 clones exatos)
    if (this.aiOnly && this.rng) {
      for (const actor of this.fieldActors) {
        const factor = 0.96 + this.rng() * 0.08;
        actor.maxSpeed = Number((actor.maxSpeed * factor).toFixed(3));
      }
    }

    this.setupKickoffPositions();
  }

  public continueSecondHalf(): boolean {
    if (!startSecondHalf(this.rules)) return false;
    this.player.stamina = Math.min(100, this.player.stamina + 35);
    this.setupKickoffPositions();
    return true;
  }

  public requestPass(): boolean {
    if (this.aiOnly) return false;
    return triggerPassRequest(this.passRequest);
  }

  public setupKickoffPositions(): void {
    this.ball = createBall(PITCH.centerX, PITCH.centerY);
    const savedStamina = this.player ? this.player.stamina : 100;
    const kickoffTeam = this.rules.kickoffTeam;
    const userPos =
      kickoffTeam === 'home' ? USER_STRIKER_KICKOFF : USER_STRIKER_KICKOFF_DEFEND;
    this.player = createPlayer(userPos.x, userPos.y);
    this.player.jerseyNumber = 9;
    this.player.stamina =
      this.rules.half === 1 && this.rules.halfElapsedSeconds === 0
        ? 100
        : savedStamina;
    this.player.facing = Math.atan2(
      PITCH.centerY - this.player.y,
      PITCH.centerX - this.player.x,
    );
    this.player.facingDir8 = angleToDir8(this.player.facing);

    this.awayGoalkeeper = createGoalkeeper('top');
    this.homeGoalkeeper = createGoalkeeper('bottom');
    resetActorsToKickoff(this.fieldActors, kickoffTeam);

    if (this.aiOnly && this.rng) {
      // Micro-perturbação determinística no kickoff (preservando cobrador, apoio e círculo central livre para defensores)
      const minDefendCircleDist = PITCH.centerCircleRadius + 0.55;
      for (const actor of this.fieldActors) {
        if (actor.team === kickoffTeam && (actor.role === 'RS' || actor.role === 'LS')) {
          continue;
        }
        const jitterX = (this.rng() - 0.5) * 1.1;
        const jitterY = (this.rng() - 0.5) * 0.9;
        actor.x = Math.max(3, Math.min(PITCH.width - 3, actor.x + jitterX));
        if (actor.team === 'home') {
          actor.y = Math.max(PITCH.centerY + 1.2, Math.min(PITCH.height - 6, actor.y + jitterY));
        } else {
          actor.y = Math.max(6, Math.min(PITCH.centerY - 1.2, actor.y + jitterY));
        }
        if (actor.team !== kickoffTeam) {
          const dx = actor.x - PITCH.centerX;
          const dy = actor.y - PITCH.centerY;
          const d = Math.hypot(dx, dy);
          if (d < minDefendCircleDist) {
            const ang = d > 0.01 ? Math.atan2(dy, dx) : actor.team === 'home' ? Math.PI / 2 : -Math.PI / 2;
            actor.x = Math.max(3, Math.min(PITCH.width - 3, PITCH.centerX + Math.cos(ang) * minDefendCircleDist));
            actor.y = PITCH.centerY + Math.sin(ang) * minDefendCircleDist;
          }
        }
      }
    }

    this.passRequest = createPassRequestState();
    this.ai.reset();
    this.activeSetPiece = null;
    this.lastTouchTeam = this.rules.kickoffTeam;
    this.lastTouchActor = null;
    this.pendingUserAction = null;
    this.userAssistWindow = null;
    this.userInterceptCooldown = 0;
    this.foulCooldown = 2.0;
    this.passAssistTarget = null;
  }

  /**
   * Marca oficialmente uma falta (ou pênalti se dentro da grande área defensiva),
   * entrando em fase de bola parada com barreira/posicionamento regulamentar.
   */
  public awardFoul(
    offendingTeam: TeamSide,
    spot: Vec2,
    severe = false,
    victimIsUser = false,
  ): MatchSimEvent[] {
    const events: MatchSimEvent[] = [];
    this.triggerFoul(offendingTeam, spot, severe, victimIsUser, events);
    return events;
  }

  public getTacticalDebugSnapshot(): TacticalDebugSnapshot {
    return buildTacticalDebugSnapshot({
      ball: this.ball,
      player: this.player,
      fieldActors: this.fieldActors,
      awayGoalkeeper: this.awayGoalkeeper,
      homeGoalkeeper: this.homeGoalkeeper,
      lastTouchTeam: this.lastTouchTeam,
      activeSetPiece: this.activeSetPiece,
      aiOnly: this.aiOnly,
      aiCoordinator: this.ai,
    });
  }

  public step(dt: number, input: MatchStepInput = IDLE_MATCH_INPUT): MatchSimEvent[] {
    const events: MatchSimEvent[] = [];
    this.elapsedTime += dt;

    // 1. Regras de relógio, fases, intervalo e fim de jogo
    const ruleEvents = stepMatchRules(this.rules, dt);
    for (const evt of ruleEvents) {
      if (evt.type === 'kickoff_start') {
        events.push({ type: 'kickoff_start' });
        this.executeAuthenticKickoff(events);
      } else if (evt.type === 'reset_kickoff') {
        this.setupKickoffPositions();
        events.push({ type: 'reset_kickoff' });
      } else if (evt.type === 'halftime') {
        this.player.isCharging = false;
        this.player.chargeTime = 0;
        events.push({
          type: 'halftime',
          homeScore: this.rules.homeScore,
          awayScore: this.rules.awayScore,
        });
      } else if (evt.type === 'fulltime') {
        this.player.isCharging = false;
        this.player.chargeTime = 0;
        events.push({
          type: 'fulltime',
          homeScore: this.rules.homeScore,
          awayScore: this.rules.awayScore,
        });
      }
    }

    const phase = this.rules.phase;
    const isSetPiece = phase === 'set_piece' && this.activeSetPiece !== null;
    const canControlPlayer = phase === 'playing';
    const simulateBallAndGks = phase === 'playing' || phase === 'goal_scored';

    if (isSetPiece && this.activeSetPiece) {
      this.stepSetPiecePhase(dt, input, events);
      return events;
    }

    if (this.userInterceptCooldown > 0) {
      this.userInterceptCooldown = Math.max(0, this.userInterceptCooldown - dt);
    }
    if (canControlPlayer && this.foulCooldown > 0) {
      this.foulCooldown = Math.max(0, this.foulCooldown - dt);
    }
    if (this.userAssistWindow) {
      this.userAssistWindow.timer -= dt;
      if (this.userAssistWindow.timer <= 0) {
        this.userAssistWindow = null;
      }
    }
    if (canControlPlayer && this.pendingUserAction) {
      this.pendingUserAction.age += dt;
      if (this.pendingUserAction.age >= 3.6) {
        if (this.pendingUserAction.kind === 'pass') {
          this.recordStat('pass_missed', events);
        }
        this.pendingUserAction = null;
      }
    }

    const wasUserCarrying = !this.aiOnly && this.player.hasBall;
    const gkInitiallyHasBall =
      this.awayGoalkeeper.hasBall || this.homeGoalkeeper.hasBall;
    const gkBallTeam: TeamSide | null = this.homeGoalkeeper.hasBall
      ? 'home'
      : this.awayGoalkeeper.hasBall
        ? 'away'
        : null;

    // 2. IA 3.0 Simétrica dos 21 Atletas (Percepção TTI + Space Map + Diretor Tático + Utility AI)
    const runAiPhase = phase === 'playing' || phase === 'kickoff';
    const aiResult = runAiPhase
      ? this.ai.step({
          actors: this.fieldActors,
          player: this.player,
          ball: this.ball,
          passRequest: this.passRequest,
          dt,
          gkHasBall: gkBallTeam,
          awayGoalkeeperPos: { x: this.awayGoalkeeper.x, y: this.awayGoalkeeper.y },
          homeGoalkeeperPos: { x: this.homeGoalkeeper.x, y: this.homeGoalkeeper.y },
          userTackleAttempt: !this.aiOnly && (input.tackleLunge || Boolean(input.slideTackle)),
          aiOnly: this.aiOnly,
          lastTouchTeam: this.lastTouchTeam,
          holdKickoff: phase === 'kickoff',
          allowFouls: phase === 'playing' && this.foulCooldown <= 0,
        })
      : {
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

    if (aiResult.foul && this.rules.phase === 'playing') {
      this.triggerFoul(
        aiResult.foul.offendingTeam,
        aiResult.foul.spot,
        aiResult.foul.severe,
        aiResult.foul.victimIsUser,
        events,
      );
      return events;
    }

    if (aiResult.tackledBy === 'user') {
      this.recordStat('tackle_won', events);
      this.userInterceptCooldown = 0.65;
      this.pendingUserAction = null;
      this.userAssistWindow = null;
      this.lastTouchTeam = 'home';
      this.lastTouchActor = 'user';
      events.push({
        type: 'tackle_won',
        by: 'user',
        x: this.ball.x,
        y: this.ball.y,
      });
    } else if (aiResult.tackledBy === 'home') {
      this.pendingUserAction = null;
      this.userAssistWindow = null;
      this.lastTouchTeam = 'home';
      this.lastTouchActor = 'home_ai';
      events.push({
        type: 'tackle_won',
        by: 'home',
        x: this.ball.x,
        y: this.ball.y,
      });
    } else if (aiResult.tackledBy === 'away') {
      if (wasUserCarrying && !this.player.hasBall) {
        this.recordStat('possession_lost', events);
      }
      this.pendingUserAction = null;
      this.userAssistWindow = null;
      this.lastTouchTeam = 'away';
      this.lastTouchActor = 'away_ai';
      events.push({
        type: 'tackle_won',
        by: 'away',
        x: this.ball.x,
        y: this.ball.y,
      });
    }

    if (aiResult.interceptedBy !== null) {
      if (aiResult.interceptedBy === 'away' && this.pendingUserAction) {
        if (this.pendingUserAction.kind === 'pass') {
          this.recordStat('pass_missed', events);
        }
        this.pendingUserAction = null;
      }
      if (aiResult.interceptedBy === 'away') {
        this.userAssistWindow = null;
      }
      this.lastTouchTeam = aiResult.interceptedBy;
      this.lastTouchActor =
        aiResult.interceptedBy === 'home' ? 'home_ai' : 'away_ai';
      events.push({
        type: 'interception',
        team: aiResult.interceptedBy,
        x: this.ball.x,
        y: this.ball.y,
      });
    }

    if (aiResult.carrierTeam === 'home') {
      if (this.pendingUserAction) {
        if (this.pendingUserAction.kind === 'pass') {
          this.recordStat('pass_completed', events);
          this.userAssistWindow = { timer: 6.5 };
        }
        this.pendingUserAction = null;
      }
      this.lastTouchTeam = 'home';
      this.lastTouchActor = 'home_ai';
    } else if (aiResult.carrierTeam === 'away') {
      if (this.pendingUserAction) {
        if (this.pendingUserAction.kind === 'pass') {
          this.recordStat('pass_missed', events);
        }
        this.pendingUserAction = null;
      }
      this.userAssistWindow = null;
      this.lastTouchTeam = 'away';
      this.lastTouchActor = 'away_ai';
    }

    if (aiResult.kicked && aiResult.kickTeam) {
      this.lastTouchTeam = aiResult.kickTeam;
      this.lastTouchActor =
        aiResult.kickTeam === 'home' ? 'home_ai' : 'away_ai';
      events.push({
        type: 'kick',
        team: aiResult.kickTeam,
        actor: aiResult.kickTeam === 'home' ? 'home_ai' : 'away_ai',
        kind:
          aiResult.kickKind === 'header'
            ? 'header'
            : aiResult.kickKind === 'shot'
              ? 'shot'
              : 'pass',
        power: aiResult.kickPower,
        x: this.ball.x,
        y: this.ball.y,
      });
    }

    // Recheca posse atual da IA após possíveis desarmes/chutes no mesmo passo
    const aiHasBall = this.fieldActors.some((a) => a.hasBall);

    // 3. Controle do atleta do usuário (apenas no modo humano)
    if (!this.aiOnly) {
      if (canControlPlayer) {
        const distUserBall = Math.hypot(
          this.player.x - this.ball.x,
          this.player.y - this.ball.y,
        );
        if (
          this.player.hasBall ||
          (!aiHasBall && distUserBall <= PLAYER_CONSTANTS.PRE_CHARGE_BALL_RANGE)
        ) {
          const homeAllies = this.fieldActors.filter((a) => a.team === 'home');
          const passChargeRatio = this.player.isChargingPass
            ? this.player.passChargeTime / PLAYER_CONSTANTS.MAX_PASS_CHARGE_TIME
            : 0.35;
          this.passAssistTarget = findAssistedPassTarget(
            this.player,
            input.aimWorld,
            homeAllies,
            passChargeRatio,
          );
        } else {
          this.passAssistTarget = null;
        }

        const playerResult = stepPlayer(
          this.player,
          this.ball,
          {
            moveX: input.moveX,
            moveY: input.moveY,
            sprint: input.sprint,
            aimWorld: input.aimWorld,
            chargingShot: input.chargingShot,
            releaseShot: input.releaseShot,
            quickPass: input.quickPass,
            chargingPass: input.chargingPass,
            releasePass: input.releasePass,
            lobPass: input.lobPass,
            knockOn: input.knockOn,
            skillCut: input.skillCut,
            tackleLunge: input.tackleLunge,
            slideTackle: input.slideTackle,
            shotStyle: input.shotStyle,
            passAssistTarget: this.passAssistTarget,
            curveSetting: input.curveSetting,
          },
          dt,
          aiHasBall || gkInitiallyHasBall,
        );

        if (!wasUserCarrying && this.player.hasBall) {
          if (
            this.lastTouchActor === 'away_ai' &&
            this.userInterceptCooldown <= 0
          ) {
            this.recordStat('interception', events);
            this.userInterceptCooldown = 0.65;
            events.push({
              type: 'interception',
              team: 'home',
              x: this.ball.x,
              y: this.ball.y,
            });
          }
          this.pendingUserAction = null;
          this.lastTouchTeam = 'home';
          this.lastTouchActor = 'user';
        } else if (this.player.hasBall) {
          this.lastTouchTeam = 'home';
          this.lastTouchActor = 'user';
        }

        if (playerResult.firstTouch) {
          events.push({ type: 'first_touch', x: this.ball.x, y: this.ball.y });
        }

        if (playerResult.knockedOn) {
          this.lastTouchTeam = 'home';
          this.lastTouchActor = 'user';
          events.push({ type: 'knock_on', x: this.ball.x, y: this.ball.y });
        }

        if (playerResult.feinted) {
          this.lastTouchTeam = 'home';
          this.lastTouchActor = 'user';
          events.push({ type: 'feint', x: this.player.x, y: this.player.y });
        }

        if (playerResult.tackleStarted) {
          events.push({
            type: 'tackle_started',
            kind: playerResult.tackleKind ?? 'stand',
            x: this.player.x,
            y: this.player.y,
          });
        }

        if (playerResult.kicked && playerResult.kickKind) {
          const statBaseKind: 'shot' | 'pass' =
            playerResult.kickKind === 'shot' || playerResult.kickKind === 'header'
              ? 'shot'
              : 'pass';
          const actionKind = classifyUserKick(
            statBaseKind,
            this.ball.x,
            this.ball.y,
            this.ball.vx,
            this.ball.vy,
          );
          this.pendingUserAction = { kind: actionKind, age: 0 };
          this.lastTouchTeam = 'home';
          this.lastTouchActor = 'user';
          // Se o usuário tocou para um companheiro assistido, ativa corrida de recepção no Diretor Tático!
          if (
            (playerResult.kickKind === 'pass' || playerResult.kickKind === 'lob_pass') &&
            this.passAssistTarget
          ) {
            this.ai.activePass = {
              team: 'home',
              passerId: 'user',
              receiverId: this.passAssistTarget.id,
              targetPoint: {
                x: this.passAssistTarget.leadX,
                y: this.passAssistTarget.leadY,
              },
              timer: 1.75,
            };
          } else {
            this.ai.activePass = null;
          }
          events.push({
            type: 'kick',
            team: 'home',
            actor: 'user',
            kind: playerResult.kickKind,
            shotStyle:
              playerResult.kickKind === 'shot' ? input.shotStyle : undefined,
            power: playerResult.kickPower,
            x: this.ball.x,
            y: this.ball.y,
          });
        }
      } else {
        this.player.vx *= Math.exp(-8 * dt);
        this.player.vy *= Math.exp(-8 * dt);
        this.player.isCharging = false;
        this.player.chargeTime = 0;
        this.player.isChargingPass = false;
        this.player.passChargeTime = 0;
        this.player.bufferedAction = null;
        this.passAssistTarget = null;
        if (this.player.kickAnimTimer > 0) {
          this.player.kickAnimTimer = Math.max(0, this.player.kickAnimTimer - dt);
        }
        this.passRequest.activeTimer = 0;
      }
    }

    // 4. Física 2.5D da bola (sub-stepping), bloqueios/desvios em corpos e gols (Norte e Sul)
    const userHasBallNow = !this.aiOnly && this.player.hasBall;
    if (simulateBallAndGks && !userHasBallNow && !aiHasBall && !gkInitiallyHasBall) {
      const prevBallPos: Vec2 = { x: this.ball.x, y: this.ball.y };
      const ballEvents = stepBallPhysics(this.ball, dt);
      for (const evt of ballEvents) {
        if (evt.type === 'bounce') {
          events.push({ type: 'bounce', intensity: evt.intensity });
        } else if (evt.type === 'post_hit') {
          if (evt.y < 5 && this.pendingUserAction?.kind === 'shot') {
            this.recordStat('shot_on_target', events, 'Bola na trave');
            this.pendingUserAction = null;
          }
          events.push({
            type: 'post_hit',
            intensity: evt.intensity,
            x: evt.x,
            y: evt.y,
          });
        } else if (evt.type === 'goal') {
          this.handleGoal(evt.side, evt.speed, events);
        }
      }

      if (this.rules.phase === 'playing' && this.ball.inGoal === null) {
        const bodies = this.collectPhysicsBodies();
        const deflection = resolveBallBodyCollisions(
          this.ball,
          prevBallPos,
          bodies,
          this.lastTouchTeam,
        );
        if (deflection) {
          this.lastTouchTeam = deflection.team;
          this.lastTouchActor = deflection.isUser
            ? 'user'
            : deflection.team === 'home'
              ? 'home_ai'
              : 'away_ai';
          if (deflection.team === 'away') {
            this.userAssistWindow = null;
            if (this.pendingUserAction?.kind === 'shot') {
              this.pendingUserAction = null;
            }
          }
          events.push({
            type: 'deflection',
            team: deflection.team,
            isUser: deflection.isUser,
            intensity: deflection.intensity,
            x: deflection.x,
            y: deflection.y,
          });
        }
      }
    }

    // 5. Ambos os goleiros 2.0 (previsão física, encaixe vs espalmada, reposição viva e sweeper 1v1)
    if (simulateBallAndGks) {
      const homeActorsList = this.fieldActors.filter((a) => a.team === 'home');
      const awayActorsList = this.fieldActors.filter((a) => a.team === 'away');
      const homeCarrierActor = homeActorsList.find((a) => a.hasBall) ?? null;
      const awayCarrierActor = awayActorsList.find((a) => a.hasBall) ?? null;

      const homeCarrierPos: Vec2 | null = userHasBallNow
        ? { x: this.player.x, y: this.player.y }
        : homeCarrierActor
          ? { x: homeCarrierActor.x, y: homeCarrierActor.y }
          : null;
      const awayCarrierPos: Vec2 | null = awayCarrierActor
        ? { x: awayCarrierActor.x, y: awayCarrierActor.y }
        : null;

      const allowCatch = this.rules.phase === 'playing';
      const homeSideList: Vec2[] = this.aiOnly
        ? homeActorsList
        : [this.player, ...homeActorsList];
      const awayGkSkill = {
        reactionDelaySec: this.ai.awayProfile.gkReactionDelaySec,
        curveReadFactor: this.ai.awayProfile.gkCurveReadFactor,
        maxDiveSpeed: this.ai.awayProfile.gkMaxDiveSpeed,
        reachScale: this.ai.awayProfile.gkReachScale,
      };
      const homeGkSkill = {
        reactionDelaySec: this.ai.homeProfile.gkReactionDelaySec,
        curveReadFactor: this.ai.homeProfile.gkCurveReadFactor,
        maxDiveSpeed: this.ai.homeProfile.gkMaxDiveSpeed,
        reachScale: this.ai.homeProfile.gkReachScale,
      };
      const homeShooterCharging =
        (!this.aiOnly && this.player.isCharging) ||
        (homeCarrierActor !== null &&
          homeCarrierActor.y <= 17 &&
          Math.abs(homeCarrierActor.x - PITCH.centerX) <= 14 &&
          Math.hypot(homeCarrierActor.vx, homeCarrierActor.vy) < 4.5);
      const awayShooterCharging =
        awayCarrierActor !== null &&
        awayCarrierActor.y >= PITCH.height - 17 &&
        Math.abs(awayCarrierActor.x - PITCH.centerX) <= 14 &&
        Math.hypot(awayCarrierActor.vx, awayCarrierActor.vy) < 4.5;

      const awaySave = stepGoalkeeper(this.awayGoalkeeper, this.ball, dt, {
        allies: awayActorsList,
        opponents: homeSideList,
        opponentCarrierPos: homeCarrierPos,
        allowCatchAndDistribute: allowCatch,
        shooterCharging: homeShooterCharging,
        skill: awayGkSkill,
      });
      const homeSave = stepGoalkeeper(this.homeGoalkeeper, this.ball, dt, {
        allies: homeSideList,
        opponents: awayActorsList,
        opponentCarrierPos: awayCarrierPos,
        userPos: this.aiOnly ? null : { x: this.player.x, y: this.player.y },
        userRequestedPass: !this.aiOnly && this.passRequest.activeTimer > 0,
        allowCatchAndDistribute: allowCatch,
        shooterCharging: awayShooterCharging,
        skill: homeGkSkill,
      });

      if (awaySave.saved) {
        if (this.pendingUserAction?.kind === 'shot') {
          this.recordStat('shot_on_target', events);
          this.pendingUserAction = null;
        }
        if (this.player.hasBall) {
          this.player.hasBall = false;
          this.player.kickCooldown = Math.max(this.player.kickCooldown, 0.45);
        }
        for (const a of this.fieldActors) {
          if (a.hasBall) {
            a.hasBall = false;
            a.kickCooldown = Math.max(a.kickCooldown, 0.45);
          }
        }
        this.lastTouchTeam = 'away';
        this.lastTouchActor = 'away_gk';
        this.userAssistWindow = null;
        events.push({
          type: 'gk_save',
          side: 'top',
          team: 'away',
          kind: awaySave.saveKind ?? 'parry',
          intensity: awaySave.saveIntensity,
          x: this.ball.x,
          y: this.ball.y,
        });
      }
      if (homeSave.saved) {
        if (this.player.hasBall) {
          this.player.hasBall = false;
          this.player.kickCooldown = Math.max(this.player.kickCooldown, 0.45);
        }
        for (const a of this.fieldActors) {
          if (a.hasBall) {
            a.hasBall = false;
            a.kickCooldown = Math.max(a.kickCooldown, 0.45);
          }
        }
        this.lastTouchTeam = 'home';
        this.lastTouchActor = 'home_gk';
        this.userAssistWindow = null;
        events.push({
          type: 'gk_save',
          side: 'bottom',
          team: 'home',
          kind: homeSave.saveKind ?? 'parry',
          intensity: homeSave.saveIntensity,
          x: this.ball.x,
          y: this.ball.y,
        });
      }

      if (awaySave.distributed) {
        this.lastTouchTeam = 'away';
        this.lastTouchActor = 'away_gk';
        events.push({
          type: 'gk_distribute',
          side: 'top',
          team: 'away',
          power: awaySave.distributePower,
          x: this.ball.x,
          y: this.ball.y,
        });
      }
      if (homeSave.distributed) {
        this.lastTouchTeam = 'home';
        this.lastTouchActor = 'home_gk';
        this.passRequest.activeTimer = 0;
        events.push({
          type: 'gk_distribute',
          side: 'bottom',
          team: 'home',
          power: homeSave.distributePower,
          x: this.ball.x,
          y: this.ball.y,
        });
      }
    }

    // 5.5. Regras de campo: saída pelas linhas laterais ou de fundo -> Bola Parada
    if (this.rules.phase === 'playing' && this.ball.inGoal === null) {
      const outDecision = detectOutOfBounds(this.ball, this.lastTouchTeam);
      if (outDecision) {
        this.startSetPiece(outDecision, events);
      }
    }

    // 6. Desaceleração suave durante comemoração/intervalo/fim de jogo (em playing/kickoff a IA 3.0 já moveu todos!)
    if (
      this.rules.phase !== 'playing' &&
      this.rules.phase !== 'kickoff' &&
      this.rules.phase !== 'set_piece'
    ) {
      for (const actor of this.fieldActors) {
        actor.vx *= Math.exp(-8 * dt);
        actor.vy *= Math.exp(-8 * dt);
        if (actor.kickAnimTimer > 0) {
          actor.kickAnimTimer = Math.max(0, actor.kickAnimTimer - dt);
        }
        if (actor.firstTouchTimer > 0) {
          actor.firstTouchTimer = Math.max(0, actor.firstTouchTimer - dt);
        }
        if (actor.headerJumpTimer > 0) {
          actor.headerJumpTimer = Math.max(0, actor.headerJumpTimer - dt);
        }
        const spd = Math.hypot(actor.vx, actor.vy);
        if (spd > 0.42) {
          actor.stridePhase += spd * dt * 2.1;
          actor.gait = 'jog';
        } else {
          actor.gait = 'idle';
        }
      }
    }

    // 6.5. Colisão física corpo-a-corpo (ombro-a-ombro entre os 22 atletas) + proteção de posse do goleiro
    if (this.rules.phase === 'playing') {
      const bodies = this.collectPhysicsBodies();
      resolveBodyCollisions(bodies, 2);
      this.applyPhysicsBodies(bodies);

      if (this.awayGoalkeeper.hasBall) {
        if (!this.aiOnly) {
          enforceGoalkeeperPossessionBubble(this.awayGoalkeeper, this.player);
        }
        for (const a of this.fieldActors) {
          if (a.team === 'home') {
            enforceGoalkeeperPossessionBubble(this.awayGoalkeeper, a);
          }
        }
      }
      if (this.homeGoalkeeper.hasBall) {
        for (const a of this.fieldActors) {
          if (a.team === 'away') {
            enforceGoalkeeperPossessionBubble(this.homeGoalkeeper, a);
          }
        }
      }
    }

    return events;
  }

  private collectPhysicsBodies(): PhysicsBody[] {
    const bodies: PhysicsBody[] = [];

    if (!this.aiOnly) {
      bodies.push({
        id: 'user',
        team: 'home',
        x: this.player.x,
        y: this.player.y,
        vx: this.player.vx,
        vy: this.player.vy,
        radius: this.player.radius,
        hasBall: this.player.hasBall,
        isShielding: this.player.isShielding,
        kickCooldown: this.player.kickCooldown,
        isUser: true,
      });
    }

    for (const actor of this.fieldActors) {
      bodies.push({
        id: actor.id,
        team: actor.team,
        x: actor.x,
        y: actor.y,
        vx: actor.vx,
        vy: actor.vy,
        radius: PLAYER_CONSTANTS.RADIUS,
        hasBall: actor.hasBall,
        kickCooldown: actor.kickCooldown,
      });
    }

    bodies.push(
      {
        id: 'away-gk',
        team: 'away',
        x: this.awayGoalkeeper.x,
        y: this.awayGoalkeeper.y,
        vx: this.awayGoalkeeper.vx,
        vy: this.awayGoalkeeper.vy,
        radius: this.awayGoalkeeper.radius,
        isGoalkeeper: true,
      },
      {
        id: 'home-gk',
        team: 'home',
        x: this.homeGoalkeeper.x,
        y: this.homeGoalkeeper.y,
        vx: this.homeGoalkeeper.vx,
        vy: this.homeGoalkeeper.vy,
        radius: this.homeGoalkeeper.radius,
        isGoalkeeper: true,
      },
    );

    return bodies;
  }

  private applyPhysicsBodies(bodies: PhysicsBody[]): void {
    let offset = 0;
    if (!this.aiOnly) {
      const userBody = bodies[0];
      this.player.x = userBody.x;
      this.player.y = userBody.y;
      this.player.vx = userBody.vx;
      this.player.vy = userBody.vy;
      offset = 1;
    }

    const actorCount = this.fieldActors.length;
    for (let i = 0; i < actorCount; i++) {
      const actor = this.fieldActors[i];
      const b = bodies[offset + i];
      actor.x = b.x;
      actor.y = b.y;
      actor.vx = b.vx;
      actor.vy = b.vy;
    }

    const awayGkBody = bodies[offset + actorCount];
    if (!this.awayGoalkeeper.diving) {
      this.awayGoalkeeper.x = awayGkBody.x;
      this.awayGoalkeeper.y = awayGkBody.y;
    }

    const homeGkBody = bodies[offset + actorCount + 1];
    if (!this.homeGoalkeeper.diving) {
      this.homeGoalkeeper.x = homeGkBody.x;
      this.homeGoalkeeper.y = homeGkBody.y;
    }
  }

  private recordStat(
    kind: MatchStatEventKind,
    events: MatchSimEvent[],
    customLabel?: string,
  ): void {
    if (this.aiOnly) return;
    recordPlayerMatchEvent(
      this.playerStats,
      kind,
      this.rules.displayMinute,
      customLabel,
    );
    events.push({ type: 'stat_recorded' });
  }

  private executeAuthenticKickoff(events: MatchSimEvent[]): void {
    const kickoffTeam = this.rules.kickoffTeam;

    if (!this.aiOnly && kickoffTeam === 'home') {
      // No modo humano com saída da casa, o usuário (#9) recebe domínio limpo imediato no círculo central
      this.player.hasBall = true;
      this.player.firstTouchTimer = 0.08;
      this.player.dribbleTouchTimer = 0.14;
      this.lastTouchTeam = 'home';
      this.lastTouchActor = 'user';
      return;
    }

    // Saída oficial: cobrador (RS) dá passe curto de abertura para o companheiro no círculo central (LS ou LCM)
    const taker =
      this.fieldActors.find((a) => a.team === kickoffTeam && a.role === 'RS') ??
      this.fieldActors.find((a) => a.team === kickoffTeam && a.role === 'LS') ??
      null;
    const partner =
      this.fieldActors.find(
        (a) => a.team === kickoffTeam && a.id !== taker?.id && a.role === 'LS',
      ) ??
      this.fieldActors.find(
        (a) => a.team === kickoffTeam && a.id !== taker?.id && a.role === 'LCM',
      ) ??
      null;

    if (!taker || !partner) return;

    const dir = normalize({
      x: partner.x - this.ball.x,
      y: partner.y - this.ball.y,
    });
    const dist = Math.hypot(partner.x - this.ball.x, partner.y - this.ball.y);
    const speed = Math.max(9.5, Math.min(14.0, dist * 2.45 + 3.2));

    kickBall(this.ball, {
      direction: dir,
      speed,
      loft: 0.14,
      spin: 0,
    });

    taker.kickCooldown = 0.58;
    taker.kickAnimTimer = 0.28;
    taker.kickAnimKind = 'pass';
    taker.facing = Math.atan2(dir.y, dir.x);
    taker.facingDir8 = angleToDir8(taker.facing);

    this.ai.activePass = {
      team: kickoffTeam,
      passerId: taker.id,
      receiverId: partner.id,
      targetPoint: { x: partner.x, y: partner.y },
      timer: 1.4,
    };
    this.lastTouchTeam = kickoffTeam;
    this.lastTouchActor = kickoffTeam === 'home' ? 'home_ai' : 'away_ai';

    events.push({
      type: 'kick',
      team: kickoffTeam,
      actor: this.lastTouchActor,
      kind: 'pass',
      power: 0.32,
      x: this.ball.x,
      y: this.ball.y,
    });
  }

  private triggerFoul(
    offendingTeam: TeamSide,
    spot: Vec2,
    severe: boolean,
    victimIsUser: boolean,
    events: MatchSimEvent[],
  ): void {
    if (this.rules.phase !== 'playing') return;

    this.foulCooldown = 14.0;
    const decision = createFoulDecision(offendingTeam, spot);

    if (!this.aiOnly) {
      if (victimIsUser) {
        this.recordStat(
          'foul_won',
          events,
          decision.kind === 'penalty' ? 'Pênalti sofrido!' : 'Falta sofrida',
        );
      } else if (offendingTeam === 'home') {
        this.recordStat(
          'foul_committed',
          events,
          decision.kind === 'penalty' ? 'Pênalti cometido' : 'Falta cometida',
        );
      }
    }

    events.push({
      type: 'foul',
      team: decision.team,
      offendingTeam,
      kind: decision.kind === 'penalty' ? 'penalty' : 'free_kick',
      x: decision.spot.x,
      y: decision.spot.y,
      severe,
    });

    this.startSetPiece(decision, events, true);
  }

  private startSetPiece(
    decision: OutOfBoundsDecision,
    events: MatchSimEvent[],
    fromFoul = false,
  ): void {
    if (!enterSetPiecePhase(this.rules)) return;

    if (this.pendingUserAction) {
      if (!fromFoul) {
        if (this.pendingUserAction.kind === 'shot') {
          this.recordStat('shot_off_target', events);
        } else {
          this.recordStat('pass_missed', events);
        }
      }
      this.pendingUserAction = null;
    }
    this.userAssistWindow = null;

    this.activeSetPiece = createSetPieceSetup(
      decision,
      this.fieldActors,
      this.player,
      this.awayGoalkeeper,
      this.homeGoalkeeper,
      this.ball,
      this.aiOnly,
    );
    this.passAssistTarget = null;
    this.player.isChargingPass = false;
    this.player.passChargeTime = 0;
    this.player.bufferedAction = null;
    this.passRequest.activeTimer = 0;

    events.push({
      type: 'set_piece_start',
      kind: decision.kind,
      team: decision.team,
      userIsTaker: this.activeSetPiece.userIsTaker,
    });
  }

  private stepSetPiecePhase(
    dt: number,
    input: MatchStepInput,
    events: MatchSimEvent[],
  ): void {
    const sp = this.activeSetPiece;
    if (!sp) return;

    sp.elapsed += dt;

    if (this.passRequest.activeTimer > 0) {
      this.passRequest.activeTimer = Math.max(0, this.passRequest.activeTimer - dt);
    }
    if (this.passRequest.cooldown > 0) {
      this.passRequest.cooldown = Math.max(0, this.passRequest.cooldown - dt);
    }

    this.ball.x = sp.spot.x;
    this.ball.y = sp.spot.y;
    this.ball.z = sp.kind === 'throw_in' ? 1.1 : 0;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;

    stepSetPieceActors(sp, this.fieldActors, dt);

    // Cobrança direta controlada pelo usuário (#9) em Faltas Ofensivas e Pênaltis!
    if (!this.aiOnly && sp.userIsTaker) {
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.gait = 'idle';
      this.player.facing = Math.atan2(
        input.aimWorld.y - this.player.y,
        input.aimWorld.x - this.player.x,
      );
      this.player.facingDir8 = angleToDir8(this.player.facing);

      if (sp.kind === 'free_kick') {
        const homeAllies = this.fieldActors.filter((a) => a.team === 'home');
        const passChargeRatio = this.player.isChargingPass
          ? this.player.passChargeTime / PLAYER_CONSTANTS.MAX_PASS_CHARGE_TIME
          : 0.35;
        this.passAssistTarget = findAssistedPassTarget(
          this.player,
          input.aimWorld,
          homeAllies,
          passChargeRatio,
        );
      } else {
        this.passAssistTarget = null;
      }

      if (input.chargingShot) {
        this.player.isCharging = true;
        this.player.chargeTime = Math.min(
          PLAYER_CONSTANTS.MAX_CHARGE_TIME,
          this.player.chargeTime + dt,
        );
      }
      if (sp.kind === 'free_kick' && input.chargingPass) {
        this.player.isChargingPass = true;
        this.player.passChargeTime = Math.min(
          PLAYER_CONSTANTS.MAX_PASS_CHARGE_TIME,
          this.player.passChargeTime + dt,
        );
      }

      const timedOut = sp.elapsed >= sp.duration;
      const shootNow = input.releaseShot || timedOut;
      const passNow =
        !shootNow &&
        sp.kind === 'free_kick' &&
        (input.releasePass || input.quickPass || Boolean(input.earlySetPieceRequest));

      if (shootNow || passNow) {
        const targetAim =
          passNow && this.passAssistTarget
            ? { x: this.passAssistTarget.leadX, y: this.passAssistTarget.leadY }
            : timedOut
              ? { x: PITCH.centerX + 2.2, y: 0 }
              : input.aimWorld;
        const chargeRatio = passNow
          ? Math.max(0.32, this.player.passChargeTime / PLAYER_CONSTANTS.MAX_PASS_CHARGE_TIME)
          : timedOut
            ? 0.68
            : Math.max(0.28, this.player.chargeTime / PLAYER_CONSTANTS.MAX_CHARGE_TIME);

        const delivery = executeUserSetPieceKick({
          setPiece: sp,
          player: this.player,
          ball: this.ball,
          aimWorld: targetAim,
          chargeRatio,
          curveSetting: input.curveSetting,
          shotStyle: input.shotStyle,
          ballImpact: input.ballImpact ?? null,
          isPass: passNow,
        });

        this.lastTouchTeam = 'home';
        this.lastTouchActor = 'user';
        this.pendingUserAction = { kind: passNow ? 'pass' : 'shot', age: 0 };

        if (passNow && this.passAssistTarget) {
          this.ai.activePass = {
            team: 'home',
            passerId: 'user',
            receiverId: this.passAssistTarget.id,
            targetPoint: {
              x: this.passAssistTarget.leadX,
              y: this.passAssistTarget.leadY,
            },
            timer: 1.75,
          };
        } else {
          this.ai.activePass = null;
        }

        events.push(
          {
            type: 'set_piece_execute',
            kind: delivery.kind,
            team: 'home',
            power: delivery.power,
            kickKind: delivery.kickKind,
            shotStyle: delivery.shotStyle,
            x: this.ball.x,
            y: this.ball.y,
          },
          {
            type: 'kick',
            team: 'home',
            actor: 'user',
            kind: passNow ? 'pass' : 'shot',
            shotStyle: passNow ? undefined : input.shotStyle,
            power: delivery.power,
            x: this.ball.x,
            y: this.ball.y,
          },
        );

        this.activeSetPiece = null;
        this.passAssistTarget = null;
        this.passRequest.activeTimer = 0;
        resumeFromSetPiece(this.rules);
      }
      return;
    }

    if (!this.aiOnly) {
      stepPlayer(
        this.player,
        this.ball,
        {
          moveX: input.moveX,
          moveY: input.moveY,
          sprint: input.sprint,
          aimWorld: input.aimWorld,
          chargingShot: false,
          releaseShot: false,
          quickPass: false,
          curveSetting: input.curveSetting,
        },
        dt,
        true,
      );
      enforceSetPiecePlayerConstraints(sp, this.player);
    }

    const canEarlyTrigger =
      !this.aiOnly &&
      sp.team === 'home' &&
      sp.elapsed >= SET_PIECE_CONSTANTS.MIN_EARLY_TRIGGER;
    const earlyRequested =
      canEarlyTrigger &&
      (Boolean(input.earlySetPieceRequest) || this.passRequest.activeTimer > 0);

    if (earlyRequested || sp.elapsed >= sp.duration) {
      const delivery = executeSetPieceDelivery(
        sp,
        this.fieldActors,
        this.player,
        this.awayGoalkeeper,
        this.homeGoalkeeper,
        this.ball,
        earlyRequested,
        this.aiOnly,
      );
      this.lastTouchTeam = delivery.team;
      this.lastTouchActor =
        delivery.team === 'home'
          ? sp.takerIsGoalkeeper
            ? 'home_gk'
            : 'home_ai'
          : sp.takerIsGoalkeeper
            ? 'away_gk'
            : 'away_ai';

      events.push({
        type: 'set_piece_execute',
        kind: delivery.kind,
        team: delivery.team,
        power: delivery.power,
        kickKind: delivery.kickKind,
        shotStyle: delivery.shotStyle,
        x: this.ball.x,
        y: this.ball.y,
      });
      if (delivery.kickKind === 'shot') {
        events.push({
          type: 'kick',
          team: delivery.team,
          actor: this.lastTouchActor,
          kind: 'shot',
          shotStyle: delivery.shotStyle,
          power: delivery.power,
          x: this.ball.x,
          y: this.ball.y,
        });
      }

      this.activeSetPiece = null;
      this.passRequest.activeTimer = 0;
      resumeFromSetPiece(this.rules);
    }
  }

  private handleGoal(
    netSide: 'top' | 'bottom',
    speed: number,
    events: MatchSimEvent[],
  ): void {
    const scoringTeam = registerMatchGoal(this.rules, netSide);
    if (!scoringTeam) return;

    if (!this.aiOnly && scoringTeam === 'home') {
      if (
        this.lastTouchActor === 'user' ||
        this.pendingUserAction?.kind === 'shot'
      ) {
        this.recordStat('goal', events);
      } else if (
        this.lastTouchActor === 'home_ai' &&
        this.userAssistWindow &&
        this.userAssistWindow.timer > 0
      ) {
        this.recordStat('assist', events);
      }
    }
    this.pendingUserAction = null;
    this.userAssistWindow = null;

    events.push({
      type: 'goal',
      side: netSide,
      scoringTeam,
      speed,
      x: this.ball.x,
      y: this.ball.y,
    });
  }
}
