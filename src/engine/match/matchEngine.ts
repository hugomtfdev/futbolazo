import { PITCH } from '@/engine/match/pitch';
import {
  createBall,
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
  stepFormationActors,
  USER_STRIKER_KICKOFF,
  type MatchFieldActor,
} from '@/engine/ai/formations';
import {
  createPassRequestState,
  stepTeammateAi,
  triggerPassRequest,
  type PassRequestState,
} from '@/engine/ai/teammateAi';
import { stepOpponentAi } from '@/engine/ai/opponentAi';
import {
  createMatchRulesState,
  enterSetPiecePhase,
  registerMatchGoal,
  resumeFromSetPiece,
  startSecondHalf,
  stepMatchRules,
  type MatchPhase,
  type MatchRulesState,
  type TeamSide,
} from '@/engine/match/matchRules';
import {
  createSetPieceSetup,
  detectOutOfBounds,
  enforceSetPiecePlayerConstraints,
  executeSetPieceDelivery,
  SET_PIECE_CONSTANTS,
  stepSetPieceActors,
  type OutOfBoundsDecision,
  type SetPieceKind,
  type SetPieceState,
} from '@/engine/match/setPieces';
import {
  classifyUserKick,
  createPlayerMatchStats,
  recordPlayerMatchEvent,
  snapshotPlayerMatchStats,
  type MatchStatEventKind,
  type PlayerMatchStats,
} from '@/engine/match/matchRating';
import {
  renderArena,
  type CameraState,
  type FloatingCallout,
  type Particle,
} from '@/engine/renderer/arenaRenderer';
import { SoundEngine } from '@/audio/soundEngine';
import { type Vec2 } from '@/engine/physics/vector2';

export interface MatchClubInfo {
  name: string;
  shortName: string;
  badgeColor: string;
}

export interface MatchHudSnapshot {
  homeClub: MatchClubInfo;
  awayClub: MatchClubInfo;
  homeScore: number;
  awayScore: number;
  half: 1 | 2;
  displayMinute: number;
  phase: MatchPhase;
  setPiece: { kind: SetPieceKind; team: TeamSide } | null;
  stats: PlayerMatchStats;
  stamina: number;
  curveSetting: number;
  shotStyle: ShotStyle;
  ballSpeedKmh: number;
  muted: boolean;
  fps: number;
}

const FIXED_DT = 1 / 60;

const DEFAULT_HOME_CLUB: MatchClubInfo = {
  name: 'Atlético da Serra',
  shortName: 'ATS',
  badgeColor: '#ca8a04',
};

const DEFAULT_AWAY_CLUB: MatchClubInfo = {
  name: 'União do Cerrado',
  shortName: 'UCE',
  badgeColor: '#b91c1c',
};

/**
 * Motor da Partida em Tempo Real (Sprint 2.1 — Base 11v11):
 * - 22 atletas em campo (usuário centroavante #9 + 9 companheiros + 10 adversários + 2 goleiros)
 * - Blocos táticos em formação 4-4-2 que sobem, descem e basculam acompanhando a bola
 * - Relógio escalado (2 tempos de 90s reais = 0'-45' e 45'-90'), placar, saída de bola e intervalo
 * - Zero React no loop 60 FPS
 */
export class MatchEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudUpdate: (snapshot: MatchHudSnapshot) => void;
  private sound = new SoundEngine();

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private elapsedTime = 0;
  private hudEmitTimer = 0;
  private smoothedFps = 60;

  private rules: MatchRulesState = createMatchRulesState();
  private ball: BallState = createBall(PITCH.centerX, PITCH.centerY);
  private player: PlayerState = createPlayer(USER_STRIKER_KICKOFF.x, USER_STRIKER_KICKOFF.y);
  private awayGoalkeeper: GoalkeeperState = createGoalkeeper('top');
  private homeGoalkeeper: GoalkeeperState = createGoalkeeper('bottom');
  private fieldActors: MatchFieldActor[] = createMatchFieldActors();
  private passRequest: PassRequestState = createPassRequestState();
  private lastTouchTeam: TeamSide | null = 'home';
  private lastTouchActor: 'user' | 'home_ai' | 'away_ai' | 'home_gk' | 'away_gk' | null = null;
  private activeSetPiece: SetPieceState | null = null;
  private pendingEarlySetPiece = false;
  private playerStats: PlayerMatchStats = createPlayerMatchStats();
  private pendingUserAction: { kind: 'pass' | 'shot'; age: number } | null = null;
  private userAssistWindow: { timer: number } | null = null;
  private userInterceptCooldown = 0;

  private camera: CameraState = {
    x: PITCH.centerX,
    y: PITCH.centerY,
    pixelsPerMeter: 15,
    shakeTime: 0,
    shakeIntensity: 0,
  };

  private particles: Particle[] = [];
  private callout: FloatingCallout | null = null;
  private netRippleTop = 0;
  private netRippleBottom = 0;
  private netImpactTopX = PITCH.centerX;
  private netImpactBottomX = PITCH.centerX;
  private celebrationTimer = 0;

  // Input
  private keys = new Set<string>();
  private mouseScreen: Vec2 = { x: 0, y: 0 };
  private aimWorld: Vec2 = { x: PITCH.centerX, y: 0 };
  private leftMouseDown = false;
  private rightMouseDown = false;
  private pendingReleaseShot = false;
  private pendingReleasePass = false;
  private pendingQuickPass = false;
  private pendingLobPass = false;
  private pendingKnockOn = false;
  private pendingUserTackle = false;
  private curveSetting = 0;
  private shotStyle: ShotStyle = 'normal';
  private passAssistTarget: PassAssistTarget | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snapshot: MatchHudSnapshot) => void,
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Não foi possível inicializar o contexto 2D do Canvas.');
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;

    this.restartMatch();
  }

  public start(): void {
    this.resizeCanvas();
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.canvas.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);

    this.lastTimestamp = performance.now();
    this.emitHud();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }

  public restartMatch(): void {
    this.rules = createMatchRulesState();
    this.playerStats = createPlayerMatchStats();
    this.particles = [];
    this.netRippleTop = 0;
    this.netRippleBottom = 0;
    this.celebrationTimer = 0;
    this.setupKickoffPositions();
    this.showCallout('1º TEMPO', 'Saída de bola no círculo central', '#facc15', 1.35);
    this.emitHud();
  }

  public continueSecondHalf(): void {
    if (!startSecondHalf(this.rules)) return;
    this.player.stamina = Math.min(100, this.player.stamina + 35);
    this.setupKickoffPositions();
    this.showCallout('2º TEMPO', 'Bola rolando para a etapa final!', '#facc15', 1.35);
    this.emitHud();
  }

  public toggleMute(): void {
    this.sound.setMuted(!this.sound.isMuted());
    this.emitHud();
  }

  public adjustCurve(delta: number): void {
    this.curveSetting = Math.max(
      -1,
      Math.min(1, Number((this.curveSetting + delta).toFixed(2))),
    );
    this.emitHud();
  }

  public resetCurve(): void {
    this.curveSetting = 0;
    this.emitHud();
  }

  public setShotStyle(style: ShotStyle): void {
    this.shotStyle = style;
    this.emitHud();
  }

  public cycleShotStyle(): void {
    const order: ShotStyle[] = ['normal', 'low', 'chip'];
    const idx = order.indexOf(this.shotStyle);
    this.shotStyle = order[(idx + 1) % order.length];
    this.emitHud();
  }

  private getEffectiveShotStyle(): ShotStyle {
    if (this.keys.has('ControlLeft') || this.keys.has('ControlRight')) {
      return 'low';
    }
    return this.shotStyle;
  }

  private setupKickoffPositions(): void {
    this.ball = createBall(PITCH.centerX, PITCH.centerY);
    const savedStamina = this.player ? this.player.stamina : 100;
    this.player = createPlayer(USER_STRIKER_KICKOFF.x, USER_STRIKER_KICKOFF.y);
    this.player.jerseyNumber = 9;
    this.player.stamina = this.rules.half === 1 && this.rules.halfElapsedSeconds === 0
      ? 100
      : savedStamina;
    this.player.facing = -Math.PI / 2;

    this.awayGoalkeeper = createGoalkeeper('top');
    this.homeGoalkeeper = createGoalkeeper('bottom');
    resetActorsToKickoff(this.fieldActors);
    this.passRequest = createPassRequestState();
    this.activeSetPiece = null;
    this.pendingEarlySetPiece = false;
    this.lastTouchTeam = this.rules.kickoffTeam;
    this.lastTouchActor = null;
    this.pendingUserAction = null;
    this.userAssistWindow = null;
    this.userInterceptCooldown = 0;

    this.camera.x = PITCH.centerX;
    this.camera.y = PITCH.centerY - 2;
  }

  private loop = (timestamp: number): void => {
    const rawDelta = (timestamp - this.lastTimestamp) / 1000;
    const rawDt = Math.min(0.05, Math.max(0, rawDelta));
    this.lastTimestamp = timestamp;

    if (rawDelta > 0.001 && rawDelta < 0.25) {
      const instantFps = 1 / rawDelta;
      this.smoothedFps = this.smoothedFps * 0.9 + instantFps * 0.1;
    }

    this.accumulator += rawDt;
    while (this.accumulator >= FIXED_DT) {
      this.fixedUpdate(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }

    this.render();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private fixedUpdate(dt: number): void {
    this.elapsedTime += dt;

    if (this.keys.has('KeyQ')) {
      this.curveSetting = Math.max(-1, this.curveSetting - 1.35 * dt);
    }
    if (this.keys.has('KeyE')) {
      this.curveSetting = Math.min(1, this.curveSetting + 1.35 * dt);
    }

    this.updateAimWorld();

    // 1. Regras de relógio, fases, intervalo e fim de jogo
    const ruleEvents = stepMatchRules(this.rules, dt);
    for (const evt of ruleEvents) {
      if (evt.type === 'kickoff_start') {
        this.sound.playWhistle('short');
        this.emitHud();
      } else if (evt.type === 'reset_kickoff') {
        this.setupKickoffPositions();
        this.emitHud();
      } else if (evt.type === 'halftime') {
        this.sound.playWhistle('long');
        this.player.isCharging = false;
        this.player.chargeTime = 0;
        this.showCallout('INTERVALO', `${this.rules.homeScore} x ${this.rules.awayScore}`, '#facc15', 1.8);
        this.emitHud();
      } else if (evt.type === 'fulltime') {
        this.sound.playWhistle('long');
        this.player.isCharging = false;
        this.player.chargeTime = 0;
        this.showCallout('FIM DE JOGO', `${this.rules.homeScore} x ${this.rules.awayScore}`, '#4ade80', 2.4);
        this.emitHud();
      }
    }

    const phase = this.rules.phase;
    const isSetPiece = phase === 'set_piece' && this.activeSetPiece !== null;
    const canControlPlayer = phase === 'playing';
    const simulateBallAndGks = phase === 'playing' || phase === 'goal_scored';

    if (isSetPiece && this.activeSetPiece) {
      this.stepSetPiecePhase(dt);
    } else {
      if (this.userInterceptCooldown > 0) {
        this.userInterceptCooldown = Math.max(0, this.userInterceptCooldown - dt);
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
            this.recordStat('pass_missed');
          }
          this.pendingUserAction = null;
        }
      }

      const wasUserCarrying = this.player.hasBall;
      const gkInitiallyHasBall =
        this.awayGoalkeeper.hasBall || this.homeGoalkeeper.hasBall;

      // 2. IA de companheiros + IA adversária (posse única coordenada, respeitando posse do goleiro)
      const opponentInitiallyHasBall =
        gkInitiallyHasBall ||
        this.fieldActors.some((a) => a.team === 'away' && a.hasBall);

      const teammateResult = canControlPlayer
        ? stepTeammateAi(
            this.fieldActors,
            this.player,
            this.ball,
            this.passRequest,
            dt,
            opponentInitiallyHasBall,
            { x: this.awayGoalkeeper.x, y: this.awayGoalkeeper.y },
          )
        : {
            activeActorIds: new Set<string>(),
            carrierId: null,
            kicked: false,
            kickPower: 0,
            kickKind: null,
            passToUser: false,
          };

      if (teammateResult.carrierId !== null || teammateResult.kicked) {
        if (this.pendingUserAction) {
          if (this.pendingUserAction.kind === 'pass') {
            this.recordStat('pass_completed');
            this.userAssistWindow = { timer: 6.5 };
          }
          this.pendingUserAction = null;
        }
        this.lastTouchTeam = 'home';
        this.lastTouchActor = 'home_ai';
      }
      if (teammateResult.kicked) {
        this.sound.playKick(teammateResult.kickPower);
        this.spawnGrassBurst(this.ball.x, this.ball.y, 5);
      }

      const opponentResult =
        canControlPlayer && !gkInitiallyHasBall
          ? stepOpponentAi(
              this.fieldActors,
              this.player,
              this.ball,
              dt,
              this.pendingUserTackle,
              { x: this.homeGoalkeeper.x, y: this.homeGoalkeeper.y },
            )
          : {
              activeActorIds: new Set<string>(),
              carrierId: null,
              kicked: false,
              kickPower: 0,
              kickKind: null,
              tackledBy: null,
              intercepted: false,
            };

      if (opponentResult.tackledBy === 'user') {
        this.recordStat('tackle_won');
        this.userInterceptCooldown = 0.65;
        this.pendingUserAction = null;
        this.userAssistWindow = null;
        this.lastTouchTeam = 'home';
        this.lastTouchActor = 'user';
      } else if (opponentResult.tackledBy === 'home') {
        this.pendingUserAction = null;
        this.userAssistWindow = null;
        this.lastTouchTeam = 'home';
        this.lastTouchActor = 'home_ai';
      } else if (opponentResult.tackledBy === 'away') {
        if (wasUserCarrying && !this.player.hasBall) {
          this.recordStat('possession_lost');
        }
        this.pendingUserAction = null;
        this.userAssistWindow = null;
        this.lastTouchTeam = 'away';
        this.lastTouchActor = 'away_ai';
      } else if (
        opponentResult.intercepted ||
        opponentResult.carrierId !== null ||
        opponentResult.kicked
      ) {
        if (this.pendingUserAction) {
          if (this.pendingUserAction.kind === 'pass') {
            this.recordStat('pass_missed');
          }
          this.pendingUserAction = null;
        }
        this.userAssistWindow = null;
        this.lastTouchTeam = 'away';
        this.lastTouchActor = 'away_ai';
      }

      if (opponentResult.kicked) {
        this.sound.playKick(opponentResult.kickPower);
        this.spawnGrassBurst(this.ball.x, this.ball.y, 5);
      }
      if (opponentResult.tackledBy !== null) {
        this.sound.playSave(0.55);
        this.spawnGrassBurst(this.ball.x, this.ball.y, 7);
        if (opponentResult.tackledBy === 'away' || opponentResult.tackledBy === 'user') {
          this.triggerShake(0.1, 2.2);
        }
      }

      // Recheca posse atual da IA após possíveis desarmes no mesmo passo
      const aiHasBall = this.fieldActors.some((a) => a.hasBall);
      const combinedActiveIds = new Set<string>([
        ...teammateResult.activeActorIds,
        ...opponentResult.activeActorIds,
      ]);

      // 3. Controle do atleta do usuário (Centroavante #9)
      if (canControlPlayer) {
        const moveX =
          (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
          (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
        const moveY =
          (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
          (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0);

        const distUserBall = Math.hypot(this.player.x - this.ball.x, this.player.y - this.ball.y);
        if (this.player.hasBall || (!aiHasBall && distUserBall <= PLAYER_CONSTANTS.PRE_CHARGE_BALL_RANGE)) {
          const homeAllies = this.fieldActors.filter((a) => a.team === 'home');
          const passChargeRatio = this.player.isChargingPass
            ? this.player.passChargeTime / PLAYER_CONSTANTS.MAX_PASS_CHARGE_TIME
            : 0.35;
          this.passAssistTarget = findAssistedPassTarget(
            this.player,
            this.aimWorld,
            homeAllies,
            passChargeRatio,
          );
        } else {
          this.passAssistTarget = null;
        }

        const effectiveShotStyle = this.getEffectiveShotStyle();

        const playerResult = stepPlayer(
          this.player,
          this.ball,
          {
            moveX,
            moveY,
            sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
            aimWorld: this.aimWorld,
            chargingShot: this.leftMouseDown,
            releaseShot: this.pendingReleaseShot,
            quickPass: this.pendingQuickPass,
            chargingPass: this.rightMouseDown,
            releasePass: this.pendingReleasePass,
            lobPass: this.pendingLobPass,
            knockOn: this.pendingKnockOn,
            tackleLunge: this.pendingUserTackle,
            shotStyle: effectiveShotStyle,
            passAssistTarget: this.passAssistTarget,
            curveSetting: this.curveSetting,
          },
          dt,
          aiHasBall || gkInitiallyHasBall,
        );

        if (!wasUserCarrying && this.player.hasBall) {
          if (
            this.lastTouchActor === 'away_ai' &&
            this.userInterceptCooldown <= 0
          ) {
            this.recordStat('interception');
            this.userInterceptCooldown = 0.65;
          }
          this.pendingUserAction = null;
          this.lastTouchTeam = 'home';
          this.lastTouchActor = 'user';
        } else if (this.player.hasBall) {
          this.lastTouchTeam = 'home';
          this.lastTouchActor = 'user';
        }

        if (playerResult.firstTouch) {
          this.sound.playBounce(0.28);
          this.spawnGrassBurst(this.ball.x, this.ball.y, 4);
        }

        if (playerResult.knockedOn) {
          this.sound.playKick(0.32);
          this.spawnGrassBurst(this.ball.x, this.ball.y, 7);
          this.lastTouchTeam = 'home';
          this.lastTouchActor = 'user';
        }

        if (playerResult.tackleStarted) {
          this.sound.playBounce(0.45);
          this.spawnGrassBurst(this.player.x, this.player.y, 8);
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
          this.sound.playKick(playerResult.kickPower);
          this.spawnGrassBurst(
            this.ball.x,
            this.ball.y,
            playerResult.kickKind === 'header' ? 8 : 6,
          );
        }
      } else {
        // Desacelera suavemente durante kickoff/comemoração/intervalo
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

      this.pendingReleaseShot = false;
      this.pendingReleasePass = false;
      this.pendingQuickPass = false;
      this.pendingLobPass = false;
      this.pendingKnockOn = false;
      this.pendingUserTackle = false;

      // 4. Física 2.5D da bola (sub-stepping), bloqueios/desvios em corpos e gols (Norte e Sul)
      if (simulateBallAndGks && !this.player.hasBall && !aiHasBall && !gkInitiallyHasBall) {
        const prevBallPos: Vec2 = { x: this.ball.x, y: this.ball.y };
        const events = stepBallPhysics(this.ball, dt);
        for (const evt of events) {
          if (evt.type === 'bounce') {
            this.sound.playBounce(evt.intensity);
          } else if (evt.type === 'post_hit') {
            if (evt.y < 5 && this.pendingUserAction?.kind === 'shot') {
              this.recordStat('shot_on_target', 'Bola na trave');
              this.pendingUserAction = null;
            }
            this.sound.playPostHit(evt.intensity);
            this.triggerShake(0.22, 5 * evt.intensity);
            this.spawnSparks(evt.x, evt.y, '#f8fafc', 12);
            this.showCallout('NA TRAVE!', 'Quase gol!', '#facc15', 1.2);
          } else if (evt.type === 'goal') {
            this.handleGoal(evt.side, evt.speed);
          }
        }

        if (this.rules.phase === 'playing' && this.ball.inGoal === null) {
          const bodies = this.collectPhysicsBodies();
          const deflection = resolveBallBodyCollisions(this.ball, prevBallPos, bodies);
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
            this.sound.playBounce(Math.min(1, 0.35 + deflection.intensity * 0.65));
            this.spawnGrassBurst(deflection.x, deflection.y, 6);
            if (deflection.intensity > 0.55) {
              this.triggerShake(0.08, 2.0 * deflection.intensity);
            }
          }
        }
      }

      // 5. Ambos os goleiros 2.0 (previsão física, encaixe vs espalmada, reposição viva e sweeper 1v1)
      if (simulateBallAndGks) {
        const homeActorsList = this.fieldActors.filter((a) => a.team === 'home');
        const awayActorsList = this.fieldActors.filter((a) => a.team === 'away');
        const homeCarrierActor = homeActorsList.find((a) => a.hasBall) ?? null;
        const awayCarrierActor = awayActorsList.find((a) => a.hasBall) ?? null;

        const homeCarrierPos: Vec2 | null = this.player.hasBall
          ? { x: this.player.x, y: this.player.y }
          : homeCarrierActor
            ? { x: homeCarrierActor.x, y: homeCarrierActor.y }
            : null;
        const awayCarrierPos: Vec2 | null = awayCarrierActor
          ? { x: awayCarrierActor.x, y: awayCarrierActor.y }
          : null;

        const allowCatch = this.rules.phase === 'playing';

        const awaySave = stepGoalkeeper(this.awayGoalkeeper, this.ball, dt, {
          allies: awayActorsList,
          opponents: [this.player, ...homeActorsList],
          opponentCarrierPos: homeCarrierPos,
          allowCatchAndDistribute: allowCatch,
        });
        const homeSave = stepGoalkeeper(this.homeGoalkeeper, this.ball, dt, {
          allies: [this.player, ...homeActorsList],
          opponents: awayActorsList,
          opponentCarrierPos: awayCarrierPos,
          userPos: { x: this.player.x, y: this.player.y },
          userRequestedPass: this.passRequest.activeTimer > 0,
          allowCatchAndDistribute: allowCatch,
        });

        if (awaySave.saved) {
          if (this.pendingUserAction?.kind === 'shot') {
            this.recordStat('shot_on_target');
            this.pendingUserAction = null;
          }
          // Qualquer defesa ou abafa 1v1 do goleiro quebra imediatamente a posse do atacante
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
        }
        if (awaySave.saved || homeSave.saved) {
          const intensity = Math.max(awaySave.saveIntensity, homeSave.saveIntensity);
          const wasCatch = awaySave.saveKind === 'catch' || homeSave.saveKind === 'catch';
          this.sound.playSave(intensity);
          if (!wasCatch) {
            this.triggerShake(0.14, 3.5);
          }
          this.spawnSparks(this.ball.x, this.ball.y, '#38bdf8', wasCatch ? 6 : 10);
          this.showCallout(
            wasCatch ? 'ENCAIXOU!' : 'DEFENDEU!',
            wasCatch ? 'Defesa segura do goleiro' : 'Grande defesa do goleiro',
            '#38bdf8',
            1.05,
          );
        }

        if (awaySave.distributed) {
          this.sound.playKick(awaySave.distributePower);
          this.spawnGrassBurst(this.ball.x, this.ball.y, 5);
          this.lastTouchTeam = 'away';
          this.lastTouchActor = 'away_gk';
        }
        if (homeSave.distributed) {
          this.sound.playKick(homeSave.distributePower);
          this.spawnGrassBurst(this.ball.x, this.ball.y, 5);
          this.lastTouchTeam = 'home';
          this.lastTouchActor = 'home_gk';
          this.passRequest.activeTimer = 0;
        }
      }

      // 5.5. Regras de campo: saída pelas linhas laterais ou de fundo -> Bola Parada
      if (this.rules.phase === 'playing' && this.ball.inGoal === null) {
        const outDecision = detectOutOfBounds(this.ball, this.lastTouchTeam);
        if (outDecision) {
          this.startSetPiece(outDecision);
        }
      }

      // 6. Posicionamento tático 2.0 (facão, triangulação, overlap, área e compactação defensiva)
      if (this.rules.phase === 'playing' || this.rules.phase === 'kickoff') {
        const currentAiCarrier = this.fieldActors.find((a) => a.hasBall) ?? null;
        const possessionTeam: TeamSide | null = this.player.hasBall
          ? 'home'
          : this.homeGoalkeeper.hasBall
            ? 'home'
            : this.awayGoalkeeper.hasBall
              ? 'away'
              : currentAiCarrier
                ? currentAiCarrier.team
                : this.lastTouchTeam;
        const carrierPos: Vec2 | null = this.player.hasBall
          ? { x: this.player.x, y: this.player.y }
          : this.homeGoalkeeper.hasBall
            ? { x: this.homeGoalkeeper.x, y: this.homeGoalkeeper.y }
            : this.awayGoalkeeper.hasBall
              ? { x: this.awayGoalkeeper.x, y: this.awayGoalkeeper.y }
              : currentAiCarrier
                ? { x: currentAiCarrier.x, y: currentAiCarrier.y }
                : { x: this.ball.x, y: this.ball.y };
        const carrierId = this.player.hasBall
          ? 'user'
          : currentAiCarrier?.id ?? null;

        stepFormationActors(
          this.fieldActors,
          { x: this.ball.x, y: this.ball.y },
          dt,
          this.rules.phase === 'kickoff',
          combinedActiveIds,
          {
            possessionTeam,
            carrierPos,
            carrierId,
            userPos: { x: this.player.x, y: this.player.y },
          },
        );
      } else if (this.rules.phase !== 'set_piece') {
        for (const actor of this.fieldActors) {
          actor.vx *= Math.exp(-8 * dt);
          actor.vy *= Math.exp(-8 * dt);
        }
      }

      // 6.5. Colisão física corpo-a-corpo (ombro-a-ombro entre os 22 atletas) + proteção de posse do goleiro
      if (this.rules.phase === 'playing') {
        const bodies = this.collectPhysicsBodies();
        resolveBodyCollisions(bodies, 2);
        this.applyPhysicsBodies(bodies);

        if (this.awayGoalkeeper.hasBall) {
          enforceGoalkeeperPossessionBubble(this.awayGoalkeeper, this.player);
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
    }

    this.netRippleTop = Math.max(0, this.netRippleTop - dt * 1.4);
    this.netRippleBottom = Math.max(0, this.netRippleBottom - dt * 1.4);
    this.celebrationTimer = Math.max(0, this.celebrationTimer - dt);
    if (this.camera.shakeTime > 0) {
      this.camera.shakeTime = Math.max(0, this.camera.shakeTime - dt);
    }
    if (this.callout) {
      this.callout.timer -= dt;
      if (this.callout.timer <= 0) this.callout = null;
    }
    this.updateParticles(dt);
    this.updateCamera(dt);

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.08) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private collectPhysicsBodies(): PhysicsBody[] {
    const bodies: PhysicsBody[] = [
      {
        id: 'user',
        team: 'home',
        x: this.player.x,
        y: this.player.y,
        vx: this.player.vx,
        vy: this.player.vy,
        radius: this.player.radius,
        hasBall: this.player.hasBall,
        kickCooldown: this.player.kickCooldown,
        isUser: true,
      },
    ];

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
    const userBody = bodies[0];
    this.player.x = userBody.x;
    this.player.y = userBody.y;
    this.player.vx = userBody.vx;
    this.player.vy = userBody.vy;

    const actorCount = this.fieldActors.length;
    for (let i = 0; i < actorCount; i++) {
      const actor = this.fieldActors[i];
      const b = bodies[1 + i];
      actor.x = b.x;
      actor.y = b.y;
      actor.vx = b.vx;
      actor.vy = b.vy;
    }

    const awayGkBody = bodies[1 + actorCount];
    if (!this.awayGoalkeeper.diving) {
      this.awayGoalkeeper.x = awayGkBody.x;
      this.awayGoalkeeper.y = awayGkBody.y;
    }

    const homeGkBody = bodies[2 + actorCount];
    if (!this.homeGoalkeeper.diving) {
      this.homeGoalkeeper.x = homeGkBody.x;
      this.homeGoalkeeper.y = homeGkBody.y;
    }
  }

  private recordStat(kind: MatchStatEventKind, customLabel?: string): void {
    recordPlayerMatchEvent(
      this.playerStats,
      kind,
      this.rules.displayMinute,
      customLabel,
    );
    this.emitHud();
  }

  private startSetPiece(decision: OutOfBoundsDecision): void {
    if (!enterSetPiecePhase(this.rules)) return;

    // Resolve ação pendente do usuário que saiu pela linha lateral ou de fundo
    if (this.pendingUserAction) {
      if (this.pendingUserAction.kind === 'shot') {
        this.recordStat('shot_off_target');
      } else {
        this.recordStat('pass_missed');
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
    );
    this.pendingEarlySetPiece = false;
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    this.pendingReleaseShot = false;
    this.pendingReleasePass = false;
    this.pendingQuickPass = false;
    this.pendingLobPass = false;
    this.pendingKnockOn = false;
    this.pendingUserTackle = false;
    this.passAssistTarget = null;
    this.player.isChargingPass = false;
    this.player.passChargeTime = 0;
    this.player.bufferedAction = null;
    this.passRequest.activeTimer = 0;

    this.sound.playWhistle('short');

    const clubName =
      decision.team === 'home' ? DEFAULT_HOME_CLUB.name : DEFAULT_AWAY_CLUB.name;
    const color = decision.team === 'home' ? '#4ade80' : '#f87171';

    if (decision.kind === 'throw_in') {
      this.showCallout(
        'LATERAL',
        decision.team === 'home'
          ? `${clubName} • Espaço para pedir a bola`
          : `Posse do ${clubName}`,
        color,
        1.1,
      );
    } else if (decision.kind === 'corner') {
      this.showCallout(
        'ESCANTEIO!',
        decision.team === 'home'
          ? `${clubName} • Posicione-se na área (Espaço cobra)`
          : `${clubName} na bola parada`,
        decision.team === 'home' ? '#facc15' : '#f87171',
        1.35,
      );
    } else {
      this.showCallout(
        'TIRO DE META',
        decision.team === 'home'
          ? `Reposição do ${clubName} • Espaço para pedir`
          : `Reposição do ${clubName}`,
        color,
        1.15,
      );
    }

    this.emitHud();
  }

  private stepSetPiecePhase(dt: number): void {
    const sp = this.activeSetPiece;
    if (!sp) return;

    sp.elapsed += dt;

    if (this.passRequest.activeTimer > 0) {
      this.passRequest.activeTimer = Math.max(0, this.passRequest.activeTimer - dt);
    }
    if (this.passRequest.cooldown > 0) {
      this.passRequest.cooldown = Math.max(0, this.passRequest.cooldown - dt);
    }

    // Mantém a bola parada na marca oficial até o momento da cobrança
    this.ball.x = sp.spot.x;
    this.ball.y = sp.spot.y;
    this.ball.z = sp.kind === 'throw_in' ? 1.1 : 0;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;

    // Permite ao jogador se desmarcar livremente na área ou na lateral (sem tocar na bola parada)
    const moveX =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const moveY =
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0);

    stepPlayer(
      this.player,
      this.ball,
      {
        moveX,
        moveY,
        sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
        aimWorld: this.aimWorld,
        chargingShot: false,
        releaseShot: false,
        quickPass: false,
        curveSetting: this.curveSetting,
      },
      dt,
      true,
    );
    enforceSetPiecePlayerConstraints(sp, this.player);
    stepSetPieceActors(sp, this.fieldActors, dt);

    this.pendingReleaseShot = false;
    this.pendingReleasePass = false;
    this.pendingQuickPass = false;
    this.pendingLobPass = false;
    this.pendingKnockOn = false;
    this.pendingUserTackle = false;

    const canEarlyTrigger =
      sp.team === 'home' && sp.elapsed >= SET_PIECE_CONSTANTS.MIN_EARLY_TRIGGER;
    const earlyRequested =
      canEarlyTrigger && (this.pendingEarlySetPiece || this.passRequest.activeTimer > 0);

    if (earlyRequested || sp.elapsed >= sp.duration) {
      const delivery = executeSetPieceDelivery(
        sp,
        this.fieldActors,
        this.player,
        this.awayGoalkeeper,
        this.homeGoalkeeper,
        this.ball,
        earlyRequested,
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
      this.sound.playKick(delivery.power);
      if (delivery.kind !== 'throw_in') {
        this.spawnGrassBurst(this.ball.x, this.ball.y, 7);
      }
      this.activeSetPiece = null;
      this.pendingEarlySetPiece = false;
      this.passRequest.activeTimer = 0;
      resumeFromSetPiece(this.rules);
      this.emitHud();
    }
  }

  private handleGoal(netSide: 'top' | 'bottom', speed: number): void {
    const scoringTeam = registerMatchGoal(this.rules, netSide);
    if (!scoringTeam) return;

    if (scoringTeam === 'home') {
      if (
        this.lastTouchActor === 'user' ||
        this.pendingUserAction?.kind === 'shot'
      ) {
        this.recordStat('goal');
      } else if (
        this.lastTouchActor === 'home_ai' &&
        this.userAssistWindow &&
        this.userAssistWindow.timer > 0
      ) {
        this.recordStat('assist');
      }
    }
    this.pendingUserAction = null;
    this.userAssistWindow = null;

    this.sound.playGoal();
    this.celebrationTimer = 2.2;

    if (netSide === 'top') {
      this.netRippleTop = 1.0;
      this.netImpactTopX = this.ball.x;
    } else {
      this.netRippleBottom = 1.0;
      this.netImpactBottomX = this.ball.x;
    }

    const kmh = Math.round(speed * 3.6);
    const clubName =
      scoringTeam === 'home' ? DEFAULT_HOME_CLUB.name : DEFAULT_AWAY_CLUB.name;
    const title = scoringTeam === 'home' ? 'GOOOOL!' : 'GOL ADVERSÁRIO!';
    const color = scoringTeam === 'home' ? '#26e31c' : '#ef4444';

    this.showCallout(
      title,
      `${clubName} • ${this.rules.homeScore} x ${this.rules.awayScore} (${kmh} km/h)`,
      color,
      2.0,
    );
    this.triggerShake(0.3, 6.5);
    this.spawnGoalConfetti(this.ball.x, this.ball.y);
    this.emitHud();
  }

  private updateCamera(dt: number): void {
    const targetX = this.activeSetPiece
      ? this.player.x * 0.45 + this.ball.x * 0.45 + PITCH.centerX * 0.1
      : this.player.x * 0.6 + this.ball.x * 0.25 + PITCH.centerX * 0.15;
    const targetY = this.activeSetPiece
      ? this.player.y * 0.48 + this.ball.y * 0.52 - 2.0
      : this.player.y * 0.62 + this.ball.y * 0.38 - 4.0;

    const smooth = Math.min(1, 5.4 * dt);
    this.camera.x += (targetX - this.camera.x) * smooth;
    this.camera.y += (targetY - this.camera.y) * smooth;

    const ppm = this.camera.pixelsPerMeter;
    const halfViewW = this.canvas.clientWidth / (2 * ppm);
    const halfViewH = this.canvas.clientHeight / (2 * ppm);

    const minX = -12 + halfViewW;
    const maxX = PITCH.width + 12 - halfViewW;
    const minY = -13 + halfViewH;
    const maxY = PITCH.height + 13 - halfViewH;

    if (minX < maxX) {
      this.camera.x = Math.max(minX, Math.min(maxX, this.camera.x));
    } else {
      this.camera.x = PITCH.centerX;
    }

    if (minY < maxY) {
      this.camera.y = Math.max(minY, Math.min(maxY, this.camera.y));
    }
  }

  private updateAimWorld(): void {
    const viewW = this.canvas.clientWidth;
    const viewH = this.canvas.clientHeight;
    const ppm = this.camera.pixelsPerMeter;
    this.aimWorld = {
      x: this.camera.x + (this.mouseScreen.x - viewW / 2) / ppm,
      y: this.camera.y + (this.mouseScreen.y - viewH / 2) / ppm,
    };
  }

  private render(): void {
    const viewW = this.canvas.clientWidth;
    const viewH = this.canvas.clientHeight;
    renderArena(this.ctx, viewW, viewH, {
      ball: this.ball,
      player: this.player,
      goalkeeper: this.awayGoalkeeper,
      homeGoalkeeper: this.homeGoalkeeper,
      fieldActors: this.fieldActors,
      wall: [],
      camera: this.camera,
      aimWorld: this.aimWorld,
      curveSetting: this.curveSetting,
      shotStyle: this.getEffectiveShotStyle(),
      passAssistTarget: this.passAssistTarget
        ? { x: this.passAssistTarget.x, y: this.passAssistTarget.y }
        : null,
      netRippleTop: this.netRippleTop,
      netRippleBottom: this.netRippleBottom,
      netImpactTopX: this.netImpactTopX,
      netImpactBottomX: this.netImpactBottomX,
      passRequestTimer: this.passRequest.activeTimer,
      activeSetPiece: this.activeSetPiece
        ? {
            kind: this.activeSetPiece.kind,
            team: this.activeSetPiece.team,
            spot: this.activeSetPiece.spot,
            progress: Math.min(
              1,
              this.activeSetPiece.elapsed / Math.max(0.01, this.activeSetPiece.duration),
            ),
            canTriggerEarly:
              this.activeSetPiece.team === 'home' &&
              this.activeSetPiece.elapsed >= SET_PIECE_CONSTANTS.MIN_EARLY_TRIGGER,
          }
        : null,
      celebrationTimer: this.celebrationTimer,
      particles: this.particles,
      callout: this.callout,
      time: this.elapsedTime,
    });
  }

  private emitHud(): void {
    const speedMs = Math.hypot(this.ball.vx, this.ball.vy, this.ball.vz);
    this.onHudUpdate({
      homeClub: DEFAULT_HOME_CLUB,
      awayClub: DEFAULT_AWAY_CLUB,
      homeScore: this.rules.homeScore,
      awayScore: this.rules.awayScore,
      half: this.rules.half,
      displayMinute: this.rules.displayMinute,
      phase: this.rules.phase,
      setPiece: this.activeSetPiece
        ? { kind: this.activeSetPiece.kind, team: this.activeSetPiece.team }
        : null,
      stats: snapshotPlayerMatchStats(this.playerStats),
      stamina: Math.round(this.player.stamina),
      curveSetting: this.curveSetting,
      shotStyle: this.getEffectiveShotStyle(),
      ballSpeedKmh: Math.round(speedMs * 3.6),
      muted: this.sound.isMuted(),
      fps: Math.round(this.smoothedFps),
    });
  }

  private triggerShake(duration: number, intensity: number): void {
    this.camera.shakeTime = Math.max(this.camera.shakeTime, duration);
    this.camera.shakeIntensity = Math.max(this.camera.shakeIntensity, intensity);
  }

  private showCallout(
    text: string,
    subtext: string | undefined,
    color: string,
    duration: number,
  ): void {
    this.callout = {
      text,
      subtext,
      color,
      timer: duration,
      maxTimer: duration,
    };
  }

  private spawnGrassBurst(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 1 + Math.random() * 3;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        color: '#a3e635',
        size: 0.25,
        life: 0.32,
        maxLife: 0.32,
      });
    }
  }

  private spawnSparks(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 6;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        color,
        size: 0.3,
        life: 0.42,
        maxLife: 0.42,
      });
    }
  }

  private spawnGoalConfetti(x: number, y: number): void {
    const colors = ['#26e31c', '#facc15', '#38bdf8', '#ffffff', '#ef4444'];
    for (let i = 0; i < 38; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 11;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        color: colors[i % colors.length],
        size: 0.36,
        life: 0.85 + Math.random() * 0.5,
        maxLife: 1.35,
      });
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-3.2 * dt);
      p.vy *= Math.exp(-3.2 * dt);
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  private resizeCanvas(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    this.canvas.width = Math.max(1, Math.floor(width * dpr));
    this.canvas.height = Math.max(1, Math.floor(height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Enquadramento amplo oficial do Futbolazo (~84m de largura)
    this.camera.pixelsPerMeter = Math.max(11.5, Math.min(20, width / 84));
  }

  private handleResize = (): void => {
    this.resizeCanvas();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);

    if (e.code === 'KeyC') {
      this.resetCurve();
    } else if (e.code === 'KeyF' && !e.repeat) {
      this.cycleShotStyle();
    } else if (e.code === 'KeyX' && !e.repeat && this.rules.phase === 'playing') {
      this.pendingLobPass = true;
    } else if (e.code === 'Space') {
      e.preventDefault();
      if (this.rules.phase === 'halftime') {
        this.continueSecondHalf();
      } else if (this.rules.phase === 'fulltime') {
        this.restartMatch();
      } else if (
        this.rules.phase === 'set_piece' &&
        this.activeSetPiece?.team === 'home'
      ) {
        this.pendingEarlySetPiece = true;
        if (triggerPassRequest(this.passRequest)) {
          this.sound.playCallForPass();
        }
      } else if (this.rules.phase === 'playing') {
        if (this.player.hasBall) {
          this.pendingKnockOn = true;
        } else if (triggerPassRequest(this.passRequest)) {
          this.sound.playCallForPass();
        }
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreen = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.rules.phase === 'set_piece') {
      if (e.button === 0 && this.activeSetPiece?.team === 'home') {
        this.pendingEarlySetPiece = true;
        if (triggerPassRequest(this.passRequest)) {
          this.sound.playCallForPass();
        }
      }
      return;
    }
    if (this.rules.phase !== 'playing') return;

    const distToBall = Math.hypot(this.player.x - this.ball.x, this.player.y - this.ball.y);
    const aiHasBall = this.fieldActors.some((a) => a.hasBall);
    const canPreChargeBall =
      this.player.hasBall ||
      (!aiHasBall && distToBall <= PLAYER_CONSTANTS.PRE_CHARGE_BALL_RANGE);

    if (e.button === 0) {
      if (!canPreChargeBall) {
        if (triggerPassRequest(this.passRequest)) {
          this.sound.playCallForPass();
        }
        return;
      }
      this.leftMouseDown = true;
    } else if (e.button === 2) {
      if (canPreChargeBall) {
        this.rightMouseDown = true;
      } else {
        this.pendingUserTackle = true;
      }
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0 && this.leftMouseDown) {
      this.leftMouseDown = false;
      this.pendingReleaseShot = true;
    } else if (e.button === 2 && this.rightMouseDown) {
      this.rightMouseDown = false;
      this.pendingReleasePass = true;
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const step = e.deltaY > 0 ? 0.14 : -0.14;
    this.adjustCurve(step);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };
}
