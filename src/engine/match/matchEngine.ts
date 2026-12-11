import { PITCH } from '@/engine/match/pitch';
import {
  PLAYER_CONSTANTS,
  type BallImpactPoint,
  type PlayerSkillAttributes,
  type ShotStyle,
} from '@/engine/match/player';
import {
  type MatchPhase,
  type TeamSide,
} from '@/engine/match/matchRules';
import {
  SET_PIECE_CONSTANTS,
  type SetPieceKind,
} from '@/engine/match/setPieces';
import {
  snapshotPlayerMatchStats,
  type PlayerMatchStats,
} from '@/engine/match/matchRating';
import {
  MatchSimulation,
  type MatchSimEvent,
} from '@/engine/match/matchSimulation';
import { type AiTuningProfile } from '@/engine/ai/aiProfile';
import { type TacticalDebugSnapshot } from '@/engine/ai/tacticalDebug';
import { type KitPalette } from '@/engine/renderer/characterSprites';
import {
  renderArena,
  type BallStyleId,
  type CameraState,
  type FloatingCallout,
  type Particle,
} from '@/engine/renderer/arenaRenderer';
import { SoundEngine, type KickSoundVariant } from '@/audio/soundEngine';
import { type Vec2 } from '@/engine/physics/vector2';

export interface MatchClubInfo {
  name: string;
  shortName: string;
  badgeColor: string;
}

export interface MatchEngineConfig {
  homeClub?: MatchClubInfo;
  awayClub?: MatchClubInfo;
  homeKit?: KitPalette;
  awayKit?: KitPalette;
  homeAiProfile?: AiTuningProfile;
  awayAiProfile?: AiTuningProfile;
  playerJerseyNumber?: number;
  initialPlayerStamina?: number;
  playerSkills?: PlayerSkillAttributes;
  ballStyle?: BallStyleId;
}

/** Constrói uma KitPalette compatível com a máscara RGB 3D->2D a partir das cores do clube. */
export function buildClubKitPalette(
  club: {
    id: string;
    primaryColor: string;
    secondaryColor: string;
    shortsColor: string;
    socksColor: string;
  },
  appearance?: { skinTone: string; skinShadow: string; hairColor: string },
): KitPalette {
  return {
    id: `club-${club.id}`,
    outline: '#14181f',
    hair: appearance?.hairColor ?? '#1b1614',
    skin: appearance?.skinTone ?? '#e0a679',
    skinShadow: appearance?.skinShadow ?? '#b87d50',
    jersey: club.primaryColor,
    jerseyShadow: club.primaryColor,
    trim: club.secondaryColor,
    shorts: club.shortsColor,
    socks: club.socksColor,
    boots: '#181c24',
  };
}

export interface MatchHudSnapshot {
  homeClub: MatchClubInfo;
  awayClub: MatchClubInfo;
  homeScore: number;
  awayScore: number;
  half: 1 | 2;
  displayMinute: number;
  phase: MatchPhase;
  setPiece: { kind: SetPieceKind; team: TeamSide; userIsTaker?: boolean } | null;
  stats: PlayerMatchStats;
  stamina: number;
  curveSetting: number;
  shotStyle: ShotStyle;
  ballImpact: BallImpactPoint;
  ballSpeedKmh: number;
  muted: boolean;
  fps: number;
  tacticalDebugEnabled: boolean;
  tacticalSummary: {
    possessionTeam: TeamSide | null;
    ballZone: 'DEF_HOME' | 'MIDFIELD' | 'ATT_HOME';
    crowdingPairs: number;
    homeSpreadM: number;
    awaySpreadM: number;
    awayGkIntent: string;
    homeGkIntent: string;
  } | null;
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
 * Wrapper visual/áudio/input da Partida em Tempo Real (60 FPS).
 * Delega toda a física, regras, bolas paradas e IA para `MatchSimulation` (núcleo puro sem DOM).
 */
export class MatchEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudUpdate: (snapshot: MatchHudSnapshot) => void;
  private sound = new SoundEngine();
  private sim: MatchSimulation;
  private homeClub: MatchClubInfo;
  private awayClub: MatchClubInfo;
  private homeKit?: KitPalette;
  private awayKit?: KitPalette;
  private playerJerseyNumber?: number;
  private initialPlayerStamina?: number;
  private playerSkills?: PlayerSkillAttributes;
  private ballStyle: BallStyleId = 'classic_br';

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private hudEmitTimer = 0;
  private smoothedFps = 60;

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
  private hitstopTimer = 0;

  // Debug tático (F3)
  private tacticalDebugEnabled = false;
  private lastTacticalSnapshot: TacticalDebugSnapshot | null = null;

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
  private pendingSkillCut = false;
  private pendingUserTackle = false;
  private pendingUserSlideTackle = false;
  private pendingEarlySetPiece = false;
  private cameraLookAheadX = 0;
  private cameraLookAheadY = 0;
  private curveSetting = 0;
  private shotStyle: ShotStyle = 'normal';
  private ballImpact: BallImpactPoint = { x: 0, y: 0.25 };

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snapshot: MatchHudSnapshot) => void,
    config?: MatchEngineConfig,
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Não foi possível inicializar o contexto 2D do Canvas.');
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;
    this.homeClub = config?.homeClub ?? DEFAULT_HOME_CLUB;
    this.awayClub = config?.awayClub ?? DEFAULT_AWAY_CLUB;
    this.homeKit = config?.homeKit;
    this.awayKit = config?.awayKit;
    this.playerJerseyNumber = config?.playerJerseyNumber;
    this.initialPlayerStamina = config?.initialPlayerStamina;
    this.playerSkills = config?.playerSkills;
    this.ballStyle = config?.ballStyle ?? 'classic_br';
    this.sim = new MatchSimulation({
      mode: 'human',
      homeAiProfile: config?.homeAiProfile,
      awayAiProfile: config?.awayAiProfile,
    });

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
    this.sim.restartMatch();
    if (this.playerJerseyNumber !== undefined) {
      this.sim.player.jerseyNumber = this.playerJerseyNumber;
    }
    if (this.initialPlayerStamina !== undefined) {
      this.sim.player.stamina = Math.max(40, Math.min(100, this.initialPlayerStamina));
    }
    if (this.playerSkills) {
      this.sim.player.skills = { ...this.playerSkills };
    }
    this.particles = [];
    this.netRippleTop = 0;
    this.netRippleBottom = 0;
    this.celebrationTimer = 0;
    this.hitstopTimer = 0;
    this.clearPendingInputs();
    this.camera.x = PITCH.centerX;
    this.camera.y = PITCH.centerY - 2;
    this.showCallout('1º TEMPO', 'Saída de bola no círculo central', '#facc15', 1.35);
    this.emitHud();
  }

  public continueSecondHalf(): void {
    if (!this.sim.continueSecondHalf()) return;
    this.clearPendingInputs();
    this.camera.x = PITCH.centerX;
    this.camera.y = PITCH.centerY - 2;
    this.showCallout('2º TEMPO', 'Bola rolando para a etapa final!', '#facc15', 1.35);
    this.emitHud();
  }

  public toggleMute(): void {
    this.sound.setMuted(!this.sound.isMuted());
    this.emitHud();
  }

  public toggleTacticalDebug(): void {
    this.tacticalDebugEnabled = !this.tacticalDebugEnabled;
    this.lastTacticalSnapshot = this.tacticalDebugEnabled
      ? this.sim.getTacticalDebugSnapshot()
      : null;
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
    this.ballImpact = { x: 0, y: this.ballImpact.y };
    this.emitHud();
  }

  public setBallImpact(impact: BallImpactPoint): void {
    this.ballImpact = {
      x: Math.max(-1, Math.min(1, impact.x)),
      y: Math.max(-1, Math.min(1, impact.y)),
    };
    this.curveSetting = Number((-this.ballImpact.x).toFixed(2));
    this.emitHud();
  }

  public resetBallImpact(): void {
    const isFreeKick = this.sim.activeSetPiece?.kind === 'free_kick';
    this.ballImpact = { x: 0, y: isFreeKick ? 0.25 : 0 };
    this.curveSetting = 0;
    this.emitHud();
  }

  public setShotStyle(style: ShotStyle): void {
    this.shotStyle = style;
    this.emitHud();
  }

  public cycleShotStyle(): void {
    const order: ShotStyle[] = ['normal', 'finesse', 'low', 'chip'];
    const idx = order.indexOf(this.shotStyle);
    this.shotStyle = order[(idx + 1) % order.length];
    this.emitHud();
  }

  private getEffectiveShotStyle(): ShotStyle {
    if (this.keys.has('KeyQ')) {
      return 'finesse';
    }
    if (this.keys.has('KeyE')) {
      return 'chip';
    }
    if (this.keys.has('ControlLeft') || this.keys.has('ControlRight')) {
      return 'low';
    }
    return this.shotStyle;
  }

  private clearPendingInputs(): void {
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    this.pendingReleaseShot = false;
    this.pendingReleasePass = false;
    this.pendingQuickPass = false;
    this.pendingLobPass = false;
    this.pendingKnockOn = false;
    this.pendingSkillCut = false;
    this.pendingUserTackle = false;
    this.pendingUserSlideTackle = false;
    this.pendingEarlySetPiece = false;
  }

  private loop = (timestamp: number): void => {
    const rawDelta = (timestamp - this.lastTimestamp) / 1000;
    const rawDt = Math.min(0.05, Math.max(0, rawDelta));
    this.lastTimestamp = timestamp;

    if (rawDelta > 0.001 && rawDelta < 0.25) {
      const instantFps = 1 / rawDelta;
      this.smoothedFps = this.smoothedFps * 0.9 + instantFps * 0.1;
    }

    // Hitstop cinético sutil (pausa a simulação por 25–65ms em impactos épicos mantendo tremor e render)
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      if (this.camera.shakeTime > 0) {
        this.camera.shakeTime = Math.max(0, this.camera.shakeTime - rawDt * 0.45);
      }
      this.render();
      this.rafId = requestAnimationFrame(this.loop);
      return;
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
    this.updateAimWorld();

    const moveX =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const moveY =
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0);

    const isUserSetPiece =
      this.sim.activeSetPiece?.userIsTaker &&
      (this.sim.activeSetPiece.kind === 'free_kick' ||
        this.sim.activeSetPiece.kind === 'penalty');

    const events = this.sim.step(dt, {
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
      skillCut: this.pendingSkillCut,
      tackleLunge: this.pendingUserTackle,
      slideTackle: this.pendingUserSlideTackle,
      shotStyle: this.getEffectiveShotStyle(),
      curveSetting: isUserSetPiece ? this.curveSetting : 0,
      ballImpact: isUserSetPiece ? this.ballImpact : null,
      earlySetPieceRequest: this.pendingEarlySetPiece,
    });

    this.pendingReleaseShot = false;
    this.pendingReleasePass = false;
    this.pendingQuickPass = false;
    this.pendingLobPass = false;
    this.pendingKnockOn = false;
    this.pendingSkillCut = false;
    this.pendingUserTackle = false;
    this.pendingUserSlideTackle = false;
    this.pendingEarlySetPiece = false;

    this.processSimulationEvents(events);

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

    if (this.tacticalDebugEnabled) {
      this.lastTacticalSnapshot = this.sim.getTacticalDebugSnapshot();
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.08) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private processSimulationEvents(events: readonly MatchSimEvent[]): void {
    let shouldEmitHud = false;

    for (const evt of events) {
      switch (evt.type) {
        case 'kickoff_start':
          this.sound.playWhistle('short');
          shouldEmitHud = true;
          break;
        case 'reset_kickoff':
          this.camera.x = PITCH.centerX;
          this.camera.y = PITCH.centerY - 2;
          shouldEmitHud = true;
          break;
        case 'halftime':
          this.sound.playWhistle('long');
          this.showCallout(
            'INTERVALO',
            `${evt.homeScore} x ${evt.awayScore}`,
            '#facc15',
            1.8,
          );
          shouldEmitHud = true;
          break;
        case 'fulltime':
          this.sound.playWhistle('long');
          this.showCallout(
            'FIM DE JOGO',
            `${evt.homeScore} x ${evt.awayScore}`,
            '#4ade80',
            2.4,
          );
          shouldEmitHud = true;
          break;
        case 'bounce':
          this.sound.playBounce(evt.intensity);
          break;
        case 'post_hit':
          this.sound.playPostHit(evt.intensity);
          this.sound.playCrowdReaction('ooh');
          if (evt.intensity >= 0.45) {
            this.triggerHitstop(0.055);
          }
          this.triggerShake(0.24, 5.4 * evt.intensity);
          this.spawnSparks(evt.x, evt.y, '#f8fafc', 14);
          this.showCallout('NA TRAVE!', 'Quase gol!', '#facc15', 1.2);
          break;
        case 'goal': {
          this.sound.playGoal();
          this.triggerHitstop(0.065);
          this.celebrationTimer = 2.2;
          if (evt.side === 'top') {
            this.netRippleTop = 1.0;
            this.netImpactTopX = evt.x;
          } else {
            this.netRippleBottom = 1.0;
            this.netImpactBottomX = evt.x;
          }
          const kmh = Math.round(evt.speed * 3.6);
          const clubName =
            evt.scoringTeam === 'home'
              ? this.homeClub.name
              : this.awayClub.name;
          const title = evt.scoringTeam === 'home' ? 'GOOOOL!' : 'GOL ADVERSÁRIO!';
          const color = evt.scoringTeam === 'home' ? '#26e31c' : '#ef4444';
          this.showCallout(
            title,
            `${clubName} • ${this.sim.rules.homeScore} x ${this.sim.rules.awayScore} (${kmh} km/h)`,
            color,
            2.0,
          );
          this.triggerShake(0.3, 6.5);
          this.spawnGoalConfetti(evt.x, evt.y);
          shouldEmitHud = true;
          break;
        }
        case 'deflection':
          this.sound.playBounce(Math.min(1, 0.35 + evt.intensity * 0.65));
          this.spawnGrassBurst(evt.x, evt.y, 6);
          if (evt.intensity > 0.55) {
            this.triggerShake(0.08, 2.0 * evt.intensity);
          }
          break;
        case 'kick': {
          const soundVariant = this.resolveKickSoundVariant(
            evt.kind,
            evt.shotStyle,
            evt.power,
          );
          this.sound.playKick(evt.power, soundVariant);
          if (evt.actor === 'user' && evt.kind === 'shot' && evt.power >= 0.85) {
            this.triggerHitstop(0.026);
            this.triggerShake(0.08, 1.8);
          }
          this.spawnGrassBurst(
            evt.x,
            evt.y,
            evt.kind === 'header' ? 8 : evt.actor === 'user' ? 6 : 5,
          );
          break;
        }
        case 'first_touch':
          this.sound.playBounce(0.28);
          this.spawnGrassBurst(evt.x, evt.y, 4);
          break;
        case 'knock_on':
          this.sound.playKick(0.32, 'pass');
          this.spawnGrassBurst(evt.x, evt.y, 7);
          break;
        case 'feint':
          this.sound.playBounce(0.34);
          this.spawnGrassBurst(evt.x, evt.y, 9);
          break;
        case 'tackle_started':
          this.sound.playTackle(evt.kind, false);
          this.spawnGrassBurst(evt.x, evt.y, evt.kind === 'slide' ? 14 : 8);
          break;
        case 'tackle_won':
          this.sound.playTackle('stand', true);
          this.spawnGrassBurst(evt.x, evt.y, 7);
          if (evt.by === 'away' || evt.by === 'user') {
            this.triggerShake(0.1, 2.2);
          }
          break;
        case 'foul':
          this.sound.playTackle(evt.severe ? 'slide' : 'stand', true);
          this.sound.playWhistle(evt.kind === 'penalty' ? 'penalty' : 'foul');
          if (evt.offendingTeam === 'home') {
            this.sound.playCrowdReaction('boo');
          } else if (evt.kind === 'penalty') {
            this.sound.playCrowdReaction('ooh');
          }
          this.triggerHitstop(evt.kind === 'penalty' ? 0.06 : 0.048);
          this.triggerShake(0.16, evt.severe ? 3.8 : 2.6);
          this.spawnSparks(
            evt.x,
            evt.y,
            evt.kind === 'penalty' ? '#facc15' : '#f87171',
            10,
          );
          shouldEmitHud = true;
          break;
        case 'gk_save': {
          const wasCatch = evt.kind === 'catch';
          this.sound.playSave(evt.intensity, evt.kind);
          if (!wasCatch && evt.intensity >= 0.65) {
            this.triggerHitstop(0.042);
            this.sound.playCrowdReaction('ooh');
          }
          if (!wasCatch) {
            this.triggerShake(0.14, 3.5);
          }
          this.spawnSparks(evt.x, evt.y, '#38bdf8', wasCatch ? 6 : 10);
          this.showCallout(
            wasCatch ? 'ENCAIXOU!' : 'DEFENDEU!',
            wasCatch ? 'Defesa segura do goleiro' : 'Grande defesa do goleiro',
            '#38bdf8',
            1.05,
          );
          break;
        }
        case 'gk_distribute':
          this.sound.playKick(evt.power, evt.power > 0.65 ? 'shot_power' : 'pass');
          this.spawnGrassBurst(evt.x, evt.y, 5);
          break;
        case 'set_piece_start': {
          this.clearPendingInputs();
          if (evt.kind !== 'free_kick' && evt.kind !== 'penalty') {
            this.sound.playWhistle('short');
          }
          const clubName =
            evt.team === 'home' ? this.homeClub.name : this.awayClub.name;
          const color = evt.team === 'home' ? '#4ade80' : '#f87171';
          if (evt.kind === 'throw_in') {
            this.showCallout(
              'LATERAL',
              evt.team === 'home'
                ? `${clubName} • Espaço para pedir a bola`
                : `Posse do ${clubName}`,
              color,
              1.1,
            );
          } else if (evt.kind === 'corner') {
            this.showCallout(
              'ESCANTEIO!',
              evt.team === 'home'
                ? `${clubName} • Posicione-se na área (Espaço cobra)`
                : `${clubName} na bola parada`,
              evt.team === 'home' ? '#facc15' : '#f87171',
              1.35,
            );
          } else if (evt.kind === 'free_kick') {
            this.showCallout(
              'FALTA!',
              evt.userIsTaker
                ? 'Sua cobrança! Esq. chuta c/ curva (Q/E) • Dir. toca curto'
                : evt.team === 'home'
                  ? `${clubName} • Espaço para pedir a bola`
                  : `${clubName} na cobrança de falta`,
              evt.team === 'home' ? '#facc15' : '#f87171',
              evt.userIsTaker ? 2.2 : 1.35,
            );
          } else if (evt.kind === 'penalty') {
            this.showCallout(
              'PÊNALTI!',
              evt.userIsTaker
                ? 'Na marca da cal! Mire no canto e chute (Botão Esq.)'
                : `${clubName} vai cobrar a penalidade!`,
              '#facc15',
              evt.userIsTaker ? 2.4 : 1.5,
            );
          } else {
            this.showCallout(
              'TIRO DE META',
              evt.team === 'home'
                ? `Reposição do ${clubName} • Espaço para pedir`
                : `Reposição do ${clubName}`,
              color,
              1.15,
            );
          }
          shouldEmitHud = true;
          break;
        }
        case 'set_piece_execute': {
          const variant: KickSoundVariant =
            evt.kind === 'throw_in'
              ? 'throw_in'
              : evt.kickKind === 'shot'
                ? this.resolveKickSoundVariant('shot', evt.shotStyle, evt.power)
                : evt.kickKind === 'lob_pass'
                  ? 'lob_pass'
                  : 'pass';
          this.sound.playKick(evt.power, variant);
          if (evt.kind !== 'throw_in') {
            this.spawnGrassBurst(evt.x, evt.y, 7);
          }
          shouldEmitHud = true;
          break;
        }
        case 'stat_recorded':
          shouldEmitHud = true;
          break;
        default:
          break;
      }
    }

    if (shouldEmitHud) {
      this.emitHud();
    }
  }

  private updateCamera(dt: number): void {
    // Câmera Look-Ahead Dinâmica (M2): antecipa corrida do jogador + velocidade da bola + mira ao carregar
    const rawLookX = this.sim.player.vx * 0.42 + this.sim.ball.vx * 0.12;
    const rawLookY = this.sim.player.vy * 0.48 + this.sim.ball.vy * 0.14;
    const aimPull =
      this.sim.player.isCharging || this.sim.player.isChargingPass ? 0.16 : 0;
    const aimLookX = (this.aimWorld.x - this.sim.player.x) * aimPull;
    const aimLookY = (this.aimWorld.y - this.sim.player.y) * aimPull;

    const clampedLookX = Math.max(-5.2, Math.min(5.2, rawLookX + aimLookX));
    const clampedLookY = Math.max(-6.4, Math.min(6.4, rawLookY + aimLookY));
    const lookSmooth = Math.min(1, 3.6 * dt);
    this.cameraLookAheadX += (clampedLookX - this.cameraLookAheadX) * lookSmooth;
    this.cameraLookAheadY += (clampedLookY - this.cameraLookAheadY) * lookSmooth;

    const sp = this.sim.activeSetPiece;
    let targetX: number;
    let targetY: number;
    if (sp && (sp.kind === 'free_kick' || sp.kind === 'penalty')) {
      const targetGoalY = sp.team === 'home' ? 0 : PITCH.height;
      targetX = sp.spot.x * 0.55 + PITCH.centerX * 0.45;
      targetY = sp.spot.y * 0.62 + targetGoalY * 0.38;
    } else if (sp) {
      targetX = this.sim.player.x * 0.45 + this.sim.ball.x * 0.45 + PITCH.centerX * 0.1;
      targetY = this.sim.player.y * 0.48 + this.sim.ball.y * 0.52 - 2.0;
    } else {
      targetX =
        this.sim.player.x * 0.58 +
        this.sim.ball.x * 0.27 +
        PITCH.centerX * 0.15 +
        this.cameraLookAheadX;
      targetY =
        this.sim.player.y * 0.6 +
        this.sim.ball.y * 0.4 -
        3.2 +
        this.cameraLookAheadY;
    }

    const smooth = Math.min(1, 5.6 * dt);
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
    const sp = this.sim.activeSetPiece;
    renderArena(this.ctx, viewW, viewH, {
      ball: this.sim.ball,
      ballStyle: this.ballStyle,
      player: this.sim.player,
      goalkeeper: this.sim.awayGoalkeeper,
      homeGoalkeeper: this.sim.homeGoalkeeper,
      fieldActors: this.sim.fieldActors,
      wall: [],
      camera: this.camera,
      aimWorld: this.aimWorld,
      curveSetting: this.curveSetting,
      shotStyle: this.getEffectiveShotStyle(),
      passAssistTarget: this.sim.passAssistTarget
        ? { x: this.sim.passAssistTarget.x, y: this.sim.passAssistTarget.y }
        : null,
      netRippleTop: this.netRippleTop,
      netRippleBottom: this.netRippleBottom,
      netImpactTopX: this.netImpactTopX,
      netImpactBottomX: this.netImpactBottomX,
      passRequestTimer: this.sim.passRequest.activeTimer,
      activeSetPiece: sp
        ? {
            kind: sp.kind,
            team: sp.team,
            spot: sp.spot,
            progress: Math.min(1, sp.elapsed / Math.max(0.01, sp.duration)),
            canTriggerEarly:
              !sp.userIsTaker &&
              sp.team === 'home' &&
              sp.elapsed >= SET_PIECE_CONSTANTS.MIN_EARLY_TRIGGER,
            userIsTaker: sp.userIsTaker,
            isDirectFreeKick: sp.isDirectFreeKick,
          }
        : null,
      tacticalDebug: this.tacticalDebugEnabled ? this.lastTacticalSnapshot : null,
      celebrationTimer: this.celebrationTimer,
      homeKit: this.homeKit,
      awayKit: this.awayKit,
      particles: this.particles,
      callout: this.callout,
      time: this.sim.elapsedTime,
    });
  }

  private emitHud(): void {
    const speedMs = Math.hypot(
      this.sim.ball.vx,
      this.sim.ball.vy,
      this.sim.ball.vz,
    );
    const snap = this.lastTacticalSnapshot;
    this.onHudUpdate({
      homeClub: this.homeClub,
      awayClub: this.awayClub,
      homeScore: this.sim.rules.homeScore,
      awayScore: this.sim.rules.awayScore,
      half: this.sim.rules.half,
      displayMinute: this.sim.rules.displayMinute,
      phase: this.sim.rules.phase,
      setPiece: this.sim.activeSetPiece
        ? {
            kind: this.sim.activeSetPiece.kind,
            team: this.sim.activeSetPiece.team,
            userIsTaker: this.sim.activeSetPiece.userIsTaker,
          }
        : null,
      stats: snapshotPlayerMatchStats(this.sim.playerStats),
      stamina: Math.round(this.sim.player.stamina),
      curveSetting: this.curveSetting,
      shotStyle: this.getEffectiveShotStyle(),
      ballImpact: { ...this.ballImpact },
      ballSpeedKmh: Math.round(speedMs * 3.6),
      muted: this.sound.isMuted(),
      fps: Math.round(this.smoothedFps),
      tacticalDebugEnabled: this.tacticalDebugEnabled,
      tacticalSummary:
        this.tacticalDebugEnabled && snap
          ? {
              possessionTeam: snap.possessionTeam,
              ballZone: snap.ballZone,
              crowdingPairs: snap.crowdingPairs,
              homeSpreadM: snap.homeSpreadM,
              awaySpreadM: snap.awaySpreadM,
              awayGkIntent: snap.goalkeepers[0].intent,
              homeGkIntent: snap.goalkeepers[1].intent,
            }
          : null,
    });
  }

  private triggerHitstop(duration: number): void {
    this.hitstopTimer = Math.max(this.hitstopTimer, duration);
  }

  private resolveKickSoundVariant(
    kind: 'pass' | 'shot' | 'lob_pass' | 'header',
    shotStyle: ShotStyle | undefined,
    power: number,
  ): KickSoundVariant {
    if (kind === 'header') return 'header';
    if (kind === 'lob_pass') return 'lob_pass';
    if (kind === 'pass') return 'pass';
    if (shotStyle === 'chip') return 'shot_chip';
    if (shotStyle === 'low') return 'shot_low';
    return power >= 0.78 ? 'shot_power' : 'shot_normal';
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

    if (e.code === 'F3' && !e.repeat) {
      e.preventDefault();
      this.toggleTacticalDebug();
    } else if (e.code === 'KeyC' && !this.sim.player.hasBall) {
      this.resetCurve();
    } else if (e.code === 'KeyV' && !e.repeat && this.sim.rules.phase === 'playing') {
      if (this.sim.player.hasBall) {
        this.pendingSkillCut = true;
      }
    } else if (e.code === 'KeyF' && !e.repeat) {
      this.cycleShotStyle();
    } else if (e.code === 'KeyX' && !e.repeat && this.sim.rules.phase === 'playing') {
      this.pendingLobPass = true;
    } else if (e.code === 'Space') {
      e.preventDefault();
      if (this.sim.rules.phase === 'halftime') {
        this.continueSecondHalf();
      } else if (this.sim.rules.phase === 'fulltime') {
        this.restartMatch();
      } else if (
        this.sim.rules.phase === 'set_piece' &&
        this.sim.activeSetPiece?.team === 'home'
      ) {
        if (this.sim.activeSetPiece.userIsTaker) {
          if (this.sim.activeSetPiece.kind === 'free_kick') {
            this.pendingQuickPass = true;
          }
        } else {
          this.pendingEarlySetPiece = true;
          if (this.sim.requestPass()) {
            this.sound.playCallForPass();
          }
        }
      } else if (this.sim.rules.phase === 'playing') {
        if (this.sim.player.hasBall) {
          this.pendingKnockOn = true;
        } else if (this.sim.requestPass()) {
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
    if (this.sim.rules.phase === 'set_piece') {
      const sp = this.sim.activeSetPiece;
      if (sp?.userIsTaker) {
        if (e.button === 0) {
          this.leftMouseDown = true;
        } else if (e.button === 2 && sp.kind === 'free_kick') {
          this.rightMouseDown = true;
        }
        return;
      }
      if (e.button === 0 && sp?.team === 'home') {
        this.pendingEarlySetPiece = true;
        if (this.sim.requestPass()) {
          this.sound.playCallForPass();
        }
      }
      return;
    }
    if (this.sim.rules.phase !== 'playing') return;

    const distToBall = Math.hypot(
      this.sim.player.x - this.sim.ball.x,
      this.sim.player.y - this.sim.ball.y,
    );
    const aiHasBall = this.sim.fieldActors.some((a) => a.hasBall);
    const canPreChargeBall =
      this.sim.player.hasBall ||
      (!aiHasBall && distToBall <= PLAYER_CONSTANTS.PRE_CHARGE_BALL_RANGE);

    if (e.button === 0) {
      if (!canPreChargeBall) {
        if (this.sim.requestPass()) {
          this.sound.playCallForPass();
        }
        return;
      }
      this.leftMouseDown = true;
    } else if (e.button === 2) {
      if (canPreChargeBall) {
        this.rightMouseDown = true;
      } else {
        const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
        if (sprinting) {
          this.pendingUserSlideTackle = true;
        } else {
          this.pendingUserTackle = true;
        }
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
