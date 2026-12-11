import { PITCH } from '@/engine/match/pitch';
import {
  createBall,
  stepBallPhysics,
  type BallState,
} from '@/engine/physics/ball';
import {
  resolveBodyCollisions,
  type PhysicsBody,
} from '@/engine/physics/collisions';
import {
  createPlayer,
  DEFAULT_PLAYER_SKILLS,
  MAXED_TEST_PLAYER_SKILLS,
  PLAYER_CONSTANTS,
  stepPlayer,
  type BallImpactPoint,
  type PlayerSkillAttributes,
  type PlayerState,
  type ShotStyle,
} from '@/engine/match/player';
import {
  createGoalkeeper,
  enforceGoalkeeperPossessionBubble,
  resolveWallCollisions,
  stepGoalkeeper,
  type GoalkeeperState,
  type WallDummy,
} from '@/engine/ai/goalkeeper';
import {
  renderArena,
  type BallStyleId,
  type CameraState,
  type FloatingCallout,
  type Particle,
} from '@/engine/renderer/arenaRenderer';
import {
  KIT_TEST_PLAYER_99,
  type KitPalette,
} from '@/engine/renderer/characterSprites';
import { SoundEngine } from '@/audio/soundEngine';
import { type Vec2 } from '@/engine/physics/vector2';

export type TrainingDrill = 'freeplay' | 'freekick' | 'penalty';

export interface ArenaHudSnapshot {
  goals: number;
  shots: number;
  saves: number;
  streak: number;
  bestStreak: number;
  stamina: number;
  chargeRatio: number;
  curveSetting: number; // -1..1
  shotStyle: ShotStyle;
  ballImpact: BallImpactPoint;
  ballSpeedKmh: number;
  drill: TrainingDrill;
  muted: boolean;
  maxedTestPlayer: boolean;
  activeSkills: PlayerSkillAttributes;
}

export interface TrainingArenaConfig {
  ballStyle?: BallStyleId;
  playerSkills?: PlayerSkillAttributes;
  homeKit?: KitPalette;
  playerJerseyNumber?: number;
}

const FIXED_DT = 1 / 60;

export class TrainingArenaEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudUpdate: (snapshot: ArenaHudSnapshot) => void;
  private sound = new SoundEngine();

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private elapsedTime = 0;
  private hudEmitTimer = 0;
  private autoResetTimer = 0;
  private celebrationTimer = 0;

  private ball: BallState = createBall();
  private player: PlayerState = createPlayer();
  private goalkeeper: GoalkeeperState = createGoalkeeper();
  private wall: WallDummy[] = [];
  private camera: CameraState = {
    x: PITCH.centerX,
    y: 22,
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

  // Estatísticas
  private drill: TrainingDrill = 'freeplay';
  private goals = 0;
  private shots = 0;
  private saves = 0;
  private streak = 0;
  private bestStreak = 0;
  private shotInFlight = false;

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
  private curveSetting = 0;
  private shotStyle: ShotStyle = 'normal';
  private ballImpact: BallImpactPoint = { x: 0, y: 0.25 };
  private ballStyle: BallStyleId = 'classic_br';
  private playerSkills?: PlayerSkillAttributes;
  private homeKit?: KitPalette;
  private playerJerseyNumber?: number;
  private useMaxedTestPlayer = false;

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snapshot: ArenaHudSnapshot) => void,
    config?: TrainingArenaConfig,
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Não foi possível inicializar o contexto 2D do Canvas.');
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;
    this.ballStyle = config?.ballStyle ?? 'classic_br';
    this.playerSkills = config?.playerSkills;
    this.homeKit = config?.homeKit;
    this.playerJerseyNumber = config?.playerJerseyNumber;

    this.setupDrill('freeplay');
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

  public setDrill(drill: TrainingDrill): void {
    this.setupDrill(drill);
    this.emitHud();
  }

  public resetCurrentDrill(): void {
    this.setupDrill(this.drill);
    this.emitHud();
  }

  public toggleMute(): void {
    this.sound.setMuted(!this.sound.isMuted());
    this.emitHud();
  }

  public toggleTestPlayer(): void {
    this.useMaxedTestPlayer = !this.useMaxedTestPlayer;
    this.applyActivePlayerProfile();
    this.showCallout(
      this.useMaxedTestPlayer ? 'ATLETA TESTE 99!' : 'ATLETA PADRÃO',
      this.useMaxedTestPlayer
        ? 'Todos os atributos em 99 + fôlego infinito (só na Arena)'
        : 'Atributos da carreira/treino restaurados',
      this.useMaxedTestPlayer ? '#facc15' : '#4ade80',
      1.6,
    );
    this.emitHud();
  }

  private applyActivePlayerProfile(): void {
    if (this.useMaxedTestPlayer) {
      this.player.skills = { ...MAXED_TEST_PLAYER_SKILLS };
      this.player.jerseyNumber = 99;
      this.player.stamina = 100;
    } else {
      this.player.skills = this.playerSkills
        ? { ...this.playerSkills }
        : { ...DEFAULT_PLAYER_SKILLS };
      this.player.jerseyNumber = this.playerJerseyNumber ?? 10;
    }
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
    this.ballImpact = { x: 0, y: this.drill === 'freekick' ? 0.25 : 0 };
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

  private setupDrill(drill: TrainingDrill): void {
    this.drill = drill;
    this.autoResetTimer = 0;
    this.shotInFlight = false;
    this.goalkeeper = createGoalkeeper();
    this.wall = [];

    if (drill === 'freeplay') {
      this.player = createPlayer(PITCH.centerX, 30);
      this.ball = createBall(PITCH.centerX, 28.6);
      this.player.facing = -Math.PI / 2;
      this.camera.x = PITCH.centerX;
      this.camera.y = 22;
    } else if (drill === 'freekick') {
      const kickX = PITCH.centerX - 4.8;
      const kickY = 23.5;
      this.player = createPlayer(kickX - 0.5, kickY + 1.2);
      this.ball = createBall(kickX, kickY);
      this.player.facing = Math.atan2(0 - kickY, PITCH.centerX - kickX);
      this.camera.x = PITCH.centerX;
      this.camera.y = 14;

      const wallY = kickY - 8.6;
      const wallCenterX = kickX + 1.6;
      this.wall = [-0.95, 0, 0.95].map((offset) => ({
        x: wallCenterX + offset,
        y: wallY,
        radius: 0.46,
        height: 1.85,
        jumpOffset: 0,
      }));
    } else if (drill === 'penalty') {
      const spotY = PITCH.penaltySpotDistance;
      this.player = createPlayer(PITCH.centerX, spotY + 1.3);
      this.ball = createBall(PITCH.centerX, spotY);
      this.player.facing = -Math.PI / 2;
      this.camera.x = PITCH.centerX;
      this.camera.y = 10;
    }

    this.applyActivePlayerProfile();
  }

  private loop = (timestamp: number): void => {
    const rawDt = Math.min(0.05, Math.max(0, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;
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

    this.updateAimWorld();

    const moveX =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const moveY =
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0);

    const gkHasBall = this.goalkeeper.hasBall;
    const isSetPieceDrill = this.drill === 'freekick' || this.drill === 'penalty';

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
        skillCut: this.pendingSkillCut,
        shotStyle: this.getEffectiveShotStyle(),
        ballImpact: isSetPieceDrill ? this.ballImpact : null,
        curveSetting: isSetPieceDrill ? this.curveSetting : 0,
      },
      dt,
      gkHasBall,
    );

    if (this.useMaxedTestPlayer) {
      this.player.stamina = 100;
    }

    this.pendingReleaseShot = false;
    this.pendingReleasePass = false;
    this.pendingQuickPass = false;
    this.pendingLobPass = false;
    this.pendingKnockOn = false;
    this.pendingSkillCut = false;

    if (playerResult.firstTouch) {
      this.sound.playBounce(0.28);
      this.spawnGrassBurst(this.ball.x, this.ball.y, 4);
    }

    if (playerResult.knockedOn) {
      this.sound.playKick(0.32);
      this.spawnGrassBurst(this.ball.x, this.ball.y, 7);
    }

    if (playerResult.feinted) {
      this.sound.playBounce(0.34);
      this.spawnGrassBurst(this.player.x, this.player.y, 9);
    }

    if (playerResult.kicked) {
      this.sound.playKick(playerResult.kickPower);
      this.spawnGrassBurst(this.ball.x, this.ball.y, 6);
      if (playerResult.kickKind === 'shot' || playerResult.kickKind === 'header') {
        this.shots += 1;
        this.shotInFlight = true;
      }
    }

    if (!this.player.hasBall && !gkHasBall) {
      const events = stepBallPhysics(this.ball, dt);
      for (const evt of events) {
        if (evt.type === 'bounce') {
          this.sound.playBounce(evt.intensity);
        } else if (evt.type === 'post_hit') {
          this.sound.playPostHit(evt.intensity);
          this.triggerShake(0.22, 5 * evt.intensity);
          this.spawnSparks(evt.x, evt.y, '#f8fafc', 12);
          this.showCallout('NA TRAVE!', 'Por um triz!', '#facc15', 1.25);
        } else if (evt.type === 'goal') {
          this.handleGoal(evt.side, evt.speed);
        }
      }

      if (this.wall.length > 0 && resolveWallCollisions(this.wall, this.ball)) {
        this.sound.playSave(0.5);
        this.showCallout('NA BARREIRA!', 'Use curva (Q/E) ou mais força', '#ef4444', 1.2);
      }
    }

    const gkResult = stepGoalkeeper(this.goalkeeper, this.ball, dt, {
      allies: [{ x: this.player.x, y: Math.max(24, this.player.y) }],
      opponentCarrierPos: this.player.hasBall
        ? { x: this.player.x, y: this.player.y }
        : null,
      shooterCharging: this.player.isCharging,
      allowCatchAndDistribute: this.drill === 'freeplay',
    });
    if (gkResult.saved) {
      if (this.player.hasBall) {
        this.player.hasBall = false;
        this.player.kickCooldown = Math.max(this.player.kickCooldown, 0.45);
      }
      const wasCatch = gkResult.saveKind === 'catch';
      this.sound.playSave(gkResult.saveIntensity);
      this.saves += 1;
      if (this.shotInFlight) {
        this.streak = 0;
        this.shotInFlight = false;
      }
      if (!wasCatch) {
        this.triggerShake(0.14, 3.5);
      }
      this.spawnSparks(this.ball.x, this.ball.y, '#38bdf8', wasCatch ? 6 : 10);
      this.showCallout(
        wasCatch ? 'ENCAIXOU!' : 'DEFENDEU!',
        wasCatch ? 'Defesa segura do goleiro' : 'Belo reflexo do goleiro',
        '#38bdf8',
        1.1,
      );
    }
    if (gkResult.distributed) {
      this.sound.playKick(gkResult.distributePower);
      this.spawnGrassBurst(this.ball.x, this.ball.y, 5);
    }

    // Colisão corpo-a-corpo do jogador contra goleiro e barreira na Arena de Treino
    const arenaBodies: PhysicsBody[] = [
      {
        id: 'user',
        team: 'home',
        x: this.player.x,
        y: this.player.y,
        vx: this.player.vx,
        vy: this.player.vy,
        radius: this.player.radius,
        hasBall: this.player.hasBall,
        isUser: true,
      },
      {
        id: 'gk',
        team: 'away',
        x: this.goalkeeper.x,
        y: this.goalkeeper.y,
        vx: this.goalkeeper.vx,
        vy: this.goalkeeper.vy,
        radius: this.goalkeeper.radius,
        isGoalkeeper: true,
      },
      ...this.wall.map((dummy, idx) => ({
        id: `wall-${idx}`,
        team: 'away' as const,
        x: dummy.x,
        y: dummy.y,
        vx: 0,
        vy: 0,
        radius: dummy.radius,
        mass: 100,
      })),
    ];
    resolveBodyCollisions(arenaBodies, 2);
    this.player.x = arenaBodies[0].x;
    this.player.y = arenaBodies[0].y;
    this.player.vx = arenaBodies[0].vx;
    this.player.vy = arenaBodies[0].vy;

    if (this.goalkeeper.hasBall) {
      enforceGoalkeeperPossessionBubble(this.goalkeeper, this.player);
    }

    const ballSpeed = Math.hypot(this.ball.vx, this.ball.vy);
    if (this.autoResetTimer > 0) {
      this.autoResetTimer -= dt;
      if (this.autoResetTimer <= 0) {
        this.setupDrill(this.drill);
      }
    } else if (
      this.drill !== 'freeplay' &&
      this.shotInFlight &&
      this.ball.inGoal === null &&
      (ballSpeed < 0.8 || this.ball.y < -2.6 || this.ball.y > this.player.y + 12)
    ) {
      this.streak = 0;
      this.shotInFlight = false;
      this.autoResetTimer = 1.2;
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
    if (this.hudEmitTimer >= 0.06) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private handleGoal(side: 'top' | 'bottom', speed: number): void {
    this.sound.playGoal();
    this.goals += 1;
    this.streak += 1;
    if (this.streak > this.bestStreak) {
      this.bestStreak = this.streak;
    }
    this.shotInFlight = false;
    this.celebrationTimer = 2.4;

    if (side === 'top') {
      this.netRippleTop = 1.0;
      this.netImpactTopX = this.ball.x;
    } else {
      this.netRippleBottom = 1.0;
      this.netImpactBottomX = this.ball.x;
    }

    const kmh = Math.round(speed * 3.6);
    const hasCurve = Math.abs(this.ball.spin) > 0.25;
    const title = hasCurve ? 'GOLAÇO DE CURVA!' : kmh > 95 ? 'BOMBAÇO! GOL!' : 'GOOOOL!';
    this.showCallout(title, `${kmh} km/h • Sequência: ${this.streak}`, '#26e31c', 1.9);
    this.triggerShake(0.3, 6.5);
    this.spawnGoalConfetti(this.ball.x, this.ball.y);
    this.autoResetTimer = 2.1;
    this.emitHud();
  }

  private updateCamera(dt: number): void {
    // Câmera ampla estilo NSS 5 PC: acompanha suavemente mantendo leitura tática da largura do campo
    let targetX = this.player.x * 0.55 + this.ball.x * 0.25 + PITCH.centerX * 0.2;
    let targetY = this.player.y * 0.56 + this.ball.y * 0.44 - 5.5;

    if (this.drill !== 'freeplay') {
      targetX = PITCH.centerX;
      targetY = this.drill === 'penalty' ? 10 : 14;
    }

    const smooth = Math.min(1, 5.2 * dt);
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
      ballStyle: this.ballStyle,
      homeKit: this.useMaxedTestPlayer ? KIT_TEST_PLAYER_99 : this.homeKit,
      player: this.player,
      goalkeeper: this.goalkeeper,
      wall: this.wall,
      camera: this.camera,
      aimWorld: this.aimWorld,
      curveSetting:
        this.drill === 'freekick' || this.drill === 'penalty'
          ? this.curveSetting
          : 0,
      shotStyle: this.getEffectiveShotStyle(),
      netRippleTop: this.netRippleTop,
      netRippleBottom: this.netRippleBottom,
      netImpactTopX: this.netImpactTopX,
      netImpactBottomX: this.netImpactBottomX,
      celebrationTimer: this.celebrationTimer,
      particles: this.particles,
      callout: this.callout,
      time: this.elapsedTime,
    });
  }

  private emitHud(): void {
    const speedMs = Math.hypot(this.ball.vx, this.ball.vy, this.ball.vz);
    this.onHudUpdate({
      goals: this.goals,
      shots: this.shots,
      saves: this.saves,
      streak: this.streak,
      bestStreak: this.bestStreak,
      stamina: Math.round(this.player.stamina),
      chargeRatio: this.player.isCharging
        ? this.player.chargeTime / PLAYER_CONSTANTS.MAX_CHARGE_TIME
        : 0,
      curveSetting: this.curveSetting,
      shotStyle: this.getEffectiveShotStyle(),
      ballImpact: { ...this.ballImpact },
      ballSpeedKmh: Math.round(speedMs * 3.6),
      drill: this.drill,
      muted: this.sound.isMuted(),
      maxedTestPlayer: this.useMaxedTestPlayer,
      activeSkills: { ...this.player.skills },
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

    // Enquadramento amplo estilo NSS 5 PC: cobre ~84m de largura (campo 68m + bordas/arquibancadas)
    this.camera.pixelsPerMeter = Math.max(11.5, Math.min(20, width / 84));
  }

  private handleResize = (): void => {
    this.resizeCanvas();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);

    if (e.code === 'KeyR') {
      this.resetCurrentDrill();
    } else if (e.code === 'Digit1') {
      this.setDrill('freeplay');
    } else if (e.code === 'Digit2') {
      this.setDrill('freekick');
    } else if (e.code === 'Digit3') {
      this.setDrill('penalty');
    } else if (e.code === 'KeyC' && !this.player.hasBall) {
      this.resetCurve();
    } else if (e.code === 'KeyV' && !e.repeat && this.player.hasBall) {
      this.pendingSkillCut = true;
    } else if (e.code === 'KeyT' && !e.repeat) {
      this.toggleTestPlayer();
    } else if (e.code === 'KeyF' && !e.repeat) {
      this.cycleShotStyle();
    } else if (e.code === 'KeyX' && !e.repeat) {
      this.pendingLobPass = true;
    } else if (e.code === 'Space' && this.player.hasBall) {
      e.preventDefault();
      this.pendingKnockOn = true;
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
    if (e.button === 0) {
      this.leftMouseDown = true;
    } else if (e.button === 2) {
      this.rightMouseDown = true;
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
