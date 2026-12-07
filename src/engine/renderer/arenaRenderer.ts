import { PITCH, type GoalBounds } from '@/engine/match/pitch';
import { type BallState, predictBallPath } from '@/engine/physics/ball';
import {
  buildShotParams,
  PLAYER_CONSTANTS,
  type PlayerState,
} from '@/engine/match/player';
import { type GoalkeeperState, type WallDummy } from '@/engine/ai/goalkeeper';
import { type Vec2 } from '@/engine/physics/vector2';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

export interface FloatingCallout {
  text: string;
  subtext?: string;
  color: string;
  timer: number;
  maxTimer: number;
}

export interface CameraState {
  x: number;
  y: number;
  pixelsPerMeter: number;
  shakeTime: number;
  shakeIntensity: number;
}

export interface ArenaRenderState {
  ball: BallState;
  player: PlayerState;
  goalkeeper: GoalkeeperState;
  wall: WallDummy[];
  camera: CameraState;
  aimWorld: Vec2;
  curveSetting: number;
  netRippleRight: number;
  netRippleLeft: number;
  particles: Particle[];
  callout: FloatingCallout | null;
  time: number;
}

export function renderArena(
  ctx: CanvasRenderingContext2D,
  viewportWidth: number,
  viewportHeight: number,
  state: ArenaRenderState,
): void {
  const { camera, ball, player, goalkeeper, wall } = state;
  const ppm = camera.pixelsPerMeter;

  // Shake de câmera suave
  let shakeX = 0;
  let shakeY = 0;
  if (camera.shakeTime > 0) {
    const mag = camera.shakeIntensity * Math.min(1, camera.shakeTime * 5);
    shakeX = (Math.random() * 2 - 1) * mag;
    shakeY = (Math.random() * 2 - 1) * mag;
  }

  ctx.save();
  // Fundo externo (área do estádio / concreto)
  ctx.fillStyle = '#0a1612';
  ctx.fillRect(0, 0, viewportWidth, viewportHeight);

  // Transformação Mundo -> Tela
  ctx.translate(viewportWidth / 2 + shakeX, viewportHeight / 2 + shakeY);
  ctx.scale(ppm, ppm);
  ctx.translate(-camera.x, -camera.y);

  drawPitch(ctx);
  drawAimPreview(ctx, state);
  drawGoalNet(ctx, PITCH.leftGoal, state.netRippleLeft, state.time);
  drawGoalNet(ctx, PITCH.rightGoal, state.netRippleRight, state.time);
  drawWallDummies(ctx, wall);
  drawGoalkeeper(ctx, goalkeeper);
  drawPlayer(ctx, player, state.aimWorld);
  drawBallTrail(ctx, ball);
  drawBall(ctx, ball);
  drawGoalFrame(ctx, PITCH.leftGoal);
  drawGoalFrame(ctx, PITCH.rightGoal);
  drawParticles(ctx, state.particles);

  ctx.restore();

  // Banner central animado (GOLAÇO!, NA TRAVE!, DEFENDEU!)
  if (state.callout && state.callout.timer > 0) {
    drawCallout(ctx, viewportWidth, viewportHeight, state.callout);
  }
}

function drawPitch(ctx: CanvasRenderingContext2D): void {
  const m = PITCH.margin;

  // Grama externa (beirada do campo)
  ctx.fillStyle = '#14532d';
  ctx.fillRect(-m, -m, PITCH.width + m * 2, PITCH.height + m * 2);

  // Placas de publicidade / muro da arena
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(
    -m + 0.9,
    -m + 0.9,
    PITCH.width + (m - 0.9) * 2,
    PITCH.height + (m - 0.9) * 2,
  );

  // Faixas alternadas de grama cortada
  const stripeCount = 14;
  const stripeWidth = PITCH.width / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1b7a3d' : '#1f8a45';
    ctx.fillRect(i * stripeWidth, 0, stripeWidth + 0.02, PITCH.height);
  }

  // Linhas brancas oficiais
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.lineWidth = 0.16;

  // Perímetro
  ctx.strokeRect(0, 0, PITCH.width, PITCH.height);

  // Linha de meio-campo
  ctx.beginPath();
  ctx.moveTo(PITCH.centerX, 0);
  ctx.lineTo(PITCH.centerX, PITCH.height);
  ctx.stroke();

  // Círculo central
  ctx.beginPath();
  ctx.arc(PITCH.centerX, PITCH.centerY, PITCH.centerCircleRadius, 0, Math.PI * 2);
  ctx.stroke();

  // Ponto central
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(PITCH.centerX, PITCH.centerY, 0.25, 0, Math.PI * 2);
  ctx.fill();

  // Grandes áreas e pequenas áreas (esquerda e direita)
  const paTop = PITCH.centerY - PITCH.penaltyAreaWidth / 2;
  const gaTop = PITCH.centerY - PITCH.goalAreaWidth / 2;

  // Esquerda
  ctx.strokeRect(0, paTop, PITCH.penaltyAreaDepth, PITCH.penaltyAreaWidth);
  ctx.strokeRect(0, gaTop, PITCH.goalAreaDepth, PITCH.goalAreaWidth);
  ctx.beginPath();
  ctx.arc(PITCH.penaltySpotDistance, PITCH.centerY, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(
    PITCH.penaltySpotDistance,
    PITCH.centerY,
    PITCH.centerCircleRadius,
    -0.65,
    0.65,
  );
  ctx.stroke();

  // Direita
  ctx.strokeRect(
    PITCH.width - PITCH.penaltyAreaDepth,
    paTop,
    PITCH.penaltyAreaDepth,
    PITCH.penaltyAreaWidth,
  );
  ctx.strokeRect(
    PITCH.width - PITCH.goalAreaDepth,
    gaTop,
    PITCH.goalAreaDepth,
    PITCH.goalAreaWidth,
  );
  ctx.beginPath();
  ctx.arc(
    PITCH.width - PITCH.penaltySpotDistance,
    PITCH.centerY,
    0.2,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.beginPath();
  ctx.arc(
    PITCH.width - PITCH.penaltySpotDistance,
    PITCH.centerY,
    PITCH.centerCircleRadius,
    Math.PI - 0.65,
    Math.PI + 0.65,
  );
  ctx.stroke();

  // Arcos de escanteio
  const cornerR = 1.0;
  ctx.beginPath();
  ctx.arc(0, 0, cornerR, 0, Math.PI / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.width, 0, cornerR, Math.PI / 2, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.width, PITCH.height, cornerR, Math.PI, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, PITCH.height, cornerR, Math.PI * 1.5, Math.PI * 2);
  ctx.stroke();
}

function drawGoalNet(
  ctx: CanvasRenderingContext2D,
  goal: GoalBounds,
  ripple: number,
  time: number,
): void {
  const xMin = Math.min(goal.lineX, goal.backX);
  const w = Math.abs(goal.backX - goal.lineX);
  const h = goal.bottomY - goal.topY;

  ctx.save();
  // Sombra dentro da rede
  ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
  ctx.fillRect(xMin, goal.topY, w, h);

  // Malha da rede com leve ondulação quando sai gol
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.35)';
  ctx.lineWidth = 0.06;

  const wave = ripple > 0.01 ? Math.sin(time * 28) * ripple * 0.25 : 0;

  // Linhas verticais da rede
  const cols = 5;
  for (let i = 1; i <= cols; i++) {
    const t = i / cols;
    const x = xMin + w * t + wave * t;
    ctx.beginPath();
    ctx.moveTo(x, goal.topY);
    ctx.lineTo(x, goal.bottomY);
    ctx.stroke();
  }

  // Linhas horizontais da rede
  const rows = 12;
  for (let j = 1; j < rows; j++) {
    const y = goal.topY + (h * j) / rows;
    ctx.beginPath();
    ctx.moveTo(xMin, y);
    ctx.lineTo(xMin + w + wave, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGoalFrame(ctx: CanvasRenderingContext2D, goal: GoalBounds): void {
  ctx.save();
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 0.18;

  // Estrutura traseira e laterais
  ctx.beginPath();
  ctx.moveTo(goal.lineX, goal.topY);
  ctx.lineTo(goal.backX, goal.topY);
  ctx.lineTo(goal.backX, goal.bottomY);
  ctx.lineTo(goal.lineX, goal.bottomY);
  ctx.stroke();

  // Traves (círculos brancos destacados)
  ctx.fillStyle = '#ffffff';
  for (const postY of [goal.topY, goal.bottomY]) {
    ctx.beginPath();
    ctx.arc(goal.lineX, postY, PITCH.postRadius * 1.25, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawAimPreview(ctx: CanvasRenderingContext2D, state: ArenaRenderState): void {
  const { player, ball, aimWorld, curveSetting } = state;
  const distToBall = Math.hypot(player.x - ball.x, player.y - ball.y);
  if (!player.hasBall && distToBall > 1.75) return;

  const chargeRatio = player.isCharging
    ? Math.max(0.15, player.chargeTime / PLAYER_CONSTANTS.MAX_CHARGE_TIME)
    : 0.45;

  const previewParams = buildShotParams(player, aimWorld, chargeRatio, curveSetting);
  const path = predictBallPath(
    ball.x,
    ball.y,
    previewParams,
    player.isCharging ? 20 : 12,
    0.03,
  );

  ctx.save();
  path.forEach((pt, idx) => {
    const alpha = (1 - idx / path.length) * (player.isCharging ? 0.85 : 0.42);
    const r = Math.max(0.08, 0.18 - idx * 0.005);
    ctx.fillStyle = player.isCharging
      ? `rgba(250, 204, 21, ${alpha})`
      : `rgba(255, 255, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y - pt.z * 0.35, r, 0, Math.PI * 2);
    ctx.fill();
  });

  // Retícula de mira sutil no cursor
  ctx.strokeStyle = player.isCharging
    ? 'rgba(250, 204, 21, 0.85)'
    : 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  ctx.arc(aimWorld.x, aimWorld.y, 0.55, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawWallDummies(ctx: CanvasRenderingContext2D, wall: WallDummy[]): void {
  for (const dummy of wall) {
    ctx.save();
    // Sombra
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(dummy.x + 0.14, dummy.y + 0.2, dummy.radius * 1.05, dummy.radius * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    // Corpo do boneco/zagueiro de barreira
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(dummy.x, dummy.y, dummy.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fef2f2';
    ctx.lineWidth = 0.1;
    ctx.stroke();

    // Cabeça
    ctx.fillStyle = '#f5d0a9';
    ctx.beginPath();
    ctx.arc(dummy.x - 0.08, dummy.y, dummy.radius * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawGoalkeeper(ctx: CanvasRenderingContext2D, gk: GoalkeeperState): void {
  ctx.save();
  ctx.translate(gk.x, gk.y);

  // Sombra
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.beginPath();
  ctx.ellipse(
    0.15,
    0.2,
    gk.diving ? gk.radius * 1.1 : gk.radius * 1.15,
    gk.diving ? gk.radius * 1.85 : gk.radius * 0.85,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  if (gk.diving) {
    // Corpo esticado no mergulho
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.ellipse(0, gk.diveDirY * 0.35, gk.radius * 0.78, gk.radius * 1.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 0.1;
    ctx.stroke();

    // Luvas esticadas
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(-0.18, gk.diveDirY * 1.05, 0.23, 0, Math.PI * 2);
    ctx.arc(0.18, gk.diveDirY * 1.05, 0.23, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.rotate(gk.facing);
    // Ombros/camisa de goleiro
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.ellipse(0, 0, gk.radius * 0.85, gk.radius * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 0.1;
    ctx.stroke();

    // Luvas à frente
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(0.42, -0.35, 0.19, 0, Math.PI * 2);
    ctx.arc(0.42, 0.35, 0.19, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cabeça
  ctx.fillStyle = '#e2b48d';
  ctx.beginPath();
  ctx.arc(0, 0, gk.radius * 0.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  _aimWorld: Vec2,
): void {
  ctx.save();
  ctx.translate(player.x, player.y);

  // Anel indicador de controle do jogador (estilo jogo de carreira)
  ctx.strokeStyle = player.hasBall
    ? 'rgba(52, 211, 153, 0.9)'
    : 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 0.11;
  ctx.beginPath();
  ctx.arc(0, 0, player.radius + 0.34, 0, Math.PI * 2);
  ctx.stroke();

  // Arco de força de chute ao redor do jogador quando carregando
  if (player.isCharging) {
    const ratio = Math.min(1, player.chargeTime / PLAYER_CONSTANTS.MAX_CHARGE_TIME);
    const color =
      ratio < 0.5 ? '#4ade80' : ratio < 0.82 ? '#facc15' : '#ef4444';
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.22;
    ctx.beginPath();
    ctx.arc(
      0,
      0,
      player.radius + 0.62,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * ratio,
    );
    ctx.stroke();
  }

  // Sombra
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.beginPath();
  ctx.ellipse(0.14, 0.22, player.radius * 1.05, player.radius * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(player.facing);

  // Chuteiras animadas com a passada
  const stride = Math.sin(player.stridePhase) * 0.22;
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(stride, -0.26, 0.22, 0.12, 0, 0, Math.PI * 2);
  ctx.ellipse(-stride, 0.26, 0.22, 0.12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Camisa (Verde/Amarelo inspirado no Brasil)
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.ellipse(0, 0, player.radius * 0.82, player.radius * 1.12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#15803d';
  ctx.lineWidth = 0.13;
  ctx.stroke();

  // Cabeça
  ctx.fillStyle = '#d99b66';
  ctx.beginPath();
  ctx.arc(0.08, 0, player.radius * 0.52, 0, Math.PI * 2);
  ctx.fill();

  // Cabelo
  ctx.fillStyle = '#1e1b18';
  ctx.beginPath();
  ctx.arc(-0.04, 0, player.radius * 0.44, Math.PI * 0.55, Math.PI * 1.45);
  ctx.fill();

  ctx.restore();
}

function drawBallTrail(ctx: CanvasRenderingContext2D, ball: BallState): void {
  if (ball.trail.length < 2) return;

  ctx.save();
  for (let i = 1; i < ball.trail.length; i++) {
    const prev = ball.trail[i - 1];
    const curr = ball.trail[i];
    const progress = i / ball.trail.length;
    const alpha = progress * 0.48;
    const hasStrongSpin = Math.abs(ball.spin) > 0.25;

    ctx.strokeStyle = hasStrongSpin
      ? `rgba(250, 204, 21, ${alpha})`
      : `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = Math.max(0.06, progress * 0.28);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y - prev.z * 0.42);
    ctx.lineTo(curr.x, curr.y - curr.z * 0.42);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBall(ctx: CanvasRenderingContext2D, ball: BallState): void {
  // Raio visual ligeiramente maior que o físico para ótima legibilidade 2D
  const baseVisualRadius = 0.34;
  const heightScale = 1 + Math.min(0.65, ball.z * 0.14);
  const drawRadius = baseVisualRadius * heightScale;
  const liftY = ball.z * 0.42;

  ctx.save();
  // Sombra no gramado (se afasta e suaviza quando a bola sobe!)
  const shadowScale = Math.max(0.45, 1 - ball.z * 0.08);
  const shadowAlpha = Math.max(0.12, 0.38 - ball.z * 0.04);
  ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
  ctx.beginPath();
  ctx.ellipse(
    ball.x + 0.12 + ball.z * 0.14,
    ball.y + 0.14 + ball.z * 0.08,
    baseVisualRadius * shadowScale * 1.1,
    baseVisualRadius * shadowScale * 0.78,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Corpo da bola elevado pelo Z
  ctx.translate(ball.x, ball.y - liftY);
  ctx.rotate(ball.rotation);

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0, 0, drawRadius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.06;
  ctx.stroke();

  // Gomos escuros girando para evidenciar efeito/rotação
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(drawRadius * 0.38, 0, drawRadius * 0.28, 0, Math.PI * 2);
  ctx.arc(-drawRadius * 0.32, drawRadius * 0.25, drawRadius * 0.22, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawCallout(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  callout: FloatingCallout,
): void {
  const progress = 1 - callout.timer / callout.maxTimer;
  const alpha = progress < 0.15 ? progress / 0.15 : progress > 0.75 ? (1 - progress) / 0.25 : 1;
  const scale = progress < 0.15 ? 0.8 + (progress / 0.15) * 0.25 : 1.0;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(width / 2, height * 0.22);
  ctx.scale(scale, scale);

  ctx.font = '900 44px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.85)';
  ctx.strokeText(callout.text, 0, 0);

  ctx.fillStyle = callout.color;
  ctx.fillText(callout.text, 0, 0);

  if (callout.subtext) {
    ctx.font = '700 16px system-ui, -apple-system, sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeText(callout.subtext, 0, 34);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(callout.subtext, 0, 34);
  }

  ctx.restore();
}
