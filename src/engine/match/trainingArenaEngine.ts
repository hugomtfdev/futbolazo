import { PITCH } from '@/engine/match/pitch';
import {
  createBall,
  stepBallPhysics,
  type BallState,
} from '@/engine/physics/ball';
import {
  createPlayer,
  PLAYER_CONSTANTS,
  stepPlayer,
  type PlayerState,
} from '@/engine/match/player';
import {
  createGoalkeeper,
  resolveWallCollisions,
  stepGoalkeeper,
  type GoalkeeperState,
  type WallDummy,
} from '@/engine/ai/goalkeeper';
import {
  renderArena,
  VIRTUAL_PPM,
  type CameraState,
  type FloatingCallout,
  type Particle,
} from '@/engine/renderer/arenaRenderer';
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
  ballSpeedKmh: number;
  drill: TrainingDrill;
  muted: boolean;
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
    virtualPpm: VIRTUAL_PPM,
    pixelScale: 3,
    shakeTime: 0,
    shakeIntensity: 0,
  };

  private particles: Particle[] = [];
  private callout: FloatingCallout | null = null;
  private netRippleTop = 0;
  private netRippleBottom = 0;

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
  private pendingReleaseShot = false;
  private pendingQuickPass = false;
  private curveSetting = 0;

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snapshot: ArenaHudSnapshot) => void,
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Não foi possível inicializar o contexto 2D do Canvas.');
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;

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

  private setupDrill(drill: TrainingDrill): void {
    this.drill = drill;
    this.autoResetTimer = 0;
    this.shotInFlight = false;
    this.goalkeeper = createGoalkeeper();
    this.wall = [];

    if (drill === 'freeplay') {
      this.player = createPlayer(PITCH.centerX, 29);
      this.ball = createBall(PITCH.centerX, 27.6);
      this.player.facing = -Math.PI / 2;
      this.camera.x = PITCH.centerX;
      this.camera.y = 21;
    } else if (drill === 'freekick') {
      // Cobrança de falta vertical perto da meia-lua atacando o gol superior
      const kickX = PITCH.centerX - 4.8;
      const kickY = 23.5;
      this.player = createPlayer(kickX - 0.5, kickY + 1.2);
      this.ball = createBall(kickX, kickY);
      this.player.facing = Math.atan2(0 - kickY, PITCH.centerX - kickX);
      this.camera.x = PITCH.centerX - 1.5;
      this.camera.y = 14;

      // Barreira de 3 defensores a ~8.8m fechando o canto próximo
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
      this.camera.y = 8;
    }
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

    if (this.keys.has('KeyQ')) {
      this.curveSetting = Math.max(-1, this.curveSetting - 1.35 * dt);
    }
    if (this.keys.has('KeyE')) {
      this.curveSetting = Math.min(1, this.curveSetting + 1.35 * dt);
    }

    this.updateAimWorld();

    const moveX =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const moveY =
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0);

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
        curveSetting: this.curveSetting,
      },
      dt,
    );

    this.pendingReleaseShot = false;
    this.pendingQuickPass = false;

    if (playerResult.kicked) {
      this.sound.playKick(playerResult.kickPower);
      this.spawnGrassBurst(this.ball.x, this.ball.y, 6);
      if (playerResult.kickKind === 'shot') {
        this.shots += 1;
        this.shotInFlight = true;
      }
    }

    if (!this.player.hasBall) {
      const events = stepBallPhysics(this.ball, dt);
      for (const evt of events) {
        if (evt.type === 'bounce') {
          this.sound.playBounce(evt.intensity);
        } else if (evt.type === 'post_hit') {
          this.sound.playPostHit(evt.intensity);
          this.triggerShake(0.22, 2.5 * evt.intensity);
          this.spawnSparks(evt.x, evt.y, '#f4f4e8', 12);
          this.showCallout('NA TRAVE!', 'POR UM TRIZ!', '#f7c948', 1.25);
        } else if (evt.type === 'goal') {
          this.handleGoal(evt.side, evt.speed);
        }
      }

      if (this.wall.length > 0 && resolveWallCollisions(this.wall, this.ball)) {
        this.sound.playSave(0.5);
        this.showCallout('NA BARREIRA!', 'USE CURVA (Q/E) OU MAIS FORCA', '#ff6b6b', 1.2);
      }
    }

    const gkResult = stepGoalkeeper(this.goalkeeper, this.ball, dt);
    if (gkResult.saved) {
      this.sound.playSave(gkResult.saveIntensity);
      this.saves += 1;
      if (this.shotInFlight) {
        this.streak = 0;
        this.shotInFlight = false;
      }
      this.triggerShake(0.14, 1.8);
      this.spawnSparks(this.ball.x, this.ball.y, '#2998e3', 10);
      this.showCallout('DEFENDEU!', 'BELO REFLEXO DO GOLEIRO', '#5fcde4', 1.2);
    }

    // Auto-reset em bola parada (falta / pênalti) se a bola perder força fora do gol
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
    } else {
      this.netRippleBottom = 1.0;
    }

    const kmh = Math.round(speed * 3.6);
    const hasCurve = Math.abs(this.ball.spin) > 0.25;
    const title = hasCurve ? 'GOLACO DE CURVA!' : kmh > 95 ? 'BOMBACO! GOL!' : 'GOOOOL!';
    this.showCallout(title, `${kmh} KM/H • SEQUENCIA: ${this.streak}`, '#38b764', 1.9);
    this.triggerShake(0.3, 3.2);
    this.spawnGoalConfetti(this.ball.x, this.ball.y);
    this.autoResetTimer = 2.1;
    this.emitHud();
  }

  private updateCamera(dt: number): void {
    // Câmera vertical suave priorizando visão à frente (para o gol superior)
    let targetX = this.player.x * 0.65 + this.ball.x * 0.35;
    let targetY = this.player.y * 0.58 + this.ball.y * 0.42 - 4.5;

    if (this.drill !== 'freeplay') {
      targetX = targetX * 0.72 + PITCH.centerX * 0.28;
      targetY = Math.min(targetY, this.drill === 'penalty' ? 7.5 : 13.5);
    }

    const smooth = Math.min(1, 5.8 * dt);
    this.camera.x += (targetX - this.camera.x) * smooth;
    this.camera.y += (targetY - this.camera.y) * smooth;

    const effPpm = this.camera.virtualPpm * this.camera.pixelScale;
    const halfViewW = this.canvas.clientWidth / (2 * effPpm);
    const halfViewH = this.canvas.clientHeight / (2 * effPpm);

    const minX = -6 + Math.min(halfViewW, PITCH.width * 0.45);
    const maxX = PITCH.width + 6 - Math.min(halfViewW, PITCH.width * 0.45);
    const minY = -10 + Math.min(halfViewH, PITCH.height * 0.35);
    const maxY = PITCH.height + 6 - Math.min(halfViewH, PITCH.height * 0.35);

    if (minX < maxX) {
      this.camera.x = Math.max(minX, Math.min(maxX, this.camera.x));
    }
    if (minY < maxY) {
      this.camera.y = Math.max(minY, Math.min(maxY, this.camera.y));
    }
  }

  private updateAimWorld(): void {
    const viewW = this.canvas.clientWidth;
    const viewH = this.canvas.clientHeight;
    const effPpm = this.camera.virtualPpm * this.camera.pixelScale;
    this.aimWorld = {
      x: this.camera.x + (this.mouseScreen.x - viewW / 2) / effPpm,
      y: this.camera.y + (this.mouseScreen.y - viewH / 2) / effPpm,
    };
  }

  private render(): void {
    const viewW = this.canvas.clientWidth;
    const viewH = this.canvas.clientHeight;
    renderArena(this.ctx, viewW, viewH, {
      ball: this.ball,
      player: this.player,
      goalkeeper: this.goalkeeper,
      wall: this.wall,
      camera: this.camera,
      aimWorld: this.aimWorld,
      curveSetting: this.curveSetting,
      netRippleTop: this.netRippleTop,
      netRippleBottom: this.netRippleBottom,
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
      ballSpeedKmh: Math.round(speedMs * 3.6),
      drill: this.drill,
      muted: this.sound.isMuted(),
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
        color: '#a7f070',
        size: 0.25,
        life: 0.35,
        maxLife: 0.35,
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
        life: 0.45,
        maxLife: 0.45,
      });
    }
  }

  private spawnGoalConfetti(x: number, y: number): void {
    const colors = ['#38b764', '#f7c948', '#2998e3', '#f4f4e8', '#d93b3b'];
    for (let i = 0; i < 40; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 3 + Math.random() * 11;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        color: colors[i % colors.length],
        size: 0.4,
        life: 0.9 + Math.random() * 0.5,
        maxLife: 1.4,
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
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    // Canvas em resolução CSS 1:1 para manter o pixel buffer nítido sem borrão subpixel
    this.canvas.width = Math.max(1, width);
    this.canvas.height = Math.max(1, height);
    this.ctx.imageSmoothingEnabled = false;

    // Escala inteira pixel-perfect conforme tamanho da janela
    this.camera.pixelScale = width >= 1500 ? 4 : width >= 960 ? 3 : 2;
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
    } else if (e.code === 'KeyC') {
      this.resetCurve();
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
      this.pendingQuickPass = true;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0 && this.leftMouseDown) {
      this.leftMouseDown = false;
      this.pendingReleaseShot = true;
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
