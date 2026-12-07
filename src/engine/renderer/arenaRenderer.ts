import { PITCH, type GoalBounds } from '@/engine/match/pitch';
import { type BallState, predictBallPath } from '@/engine/physics/ball';
import {
  buildShotParams,
  PLAYER_CONSTANTS,
  type PlayerState,
} from '@/engine/match/player';
import { type GoalkeeperState, type WallDummy } from '@/engine/ai/goalkeeper';
import { type Vec2 } from '@/engine/physics/vector2';
import {
  angleToFacing,
  getBallSprite,
  getFanSprite,
  getGoalkeeperDiveSprite,
  getPlayerSprite,
  KIT_GOALKEEPER,
  KIT_PLAYER_TRAINING,
  KIT_WALL_DEFENDER,
  type PlayerAnimFrame,
} from '@/engine/renderer/pixelSprites';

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
  /** Quantos pixels virtuais representam 1 metro de campo */
  virtualPpm: number;
  /** Fator de ampliação inteira do buffer pixelado na tela (ex.: 3x ou 4x) */
  pixelScale: number;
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
  netRippleTop: number;
  netRippleBottom: number;
  celebrationTimer: number;
  particles: Particle[];
  callout: FloatingCallout | null;
  time: number;
}

export const VIRTUAL_PPM = 8; // 8 pixels virtuais por metro

// Buffer pixelado reutilizado entre frames
let pixelBuffer: HTMLCanvasElement | null = null;
let pixelCtx: CanvasRenderingContext2D | null = null;

// Cache do gramado estático pixel art (evita redesenhar milhares de pixels de grama por frame)
let bakedPitchCanvas: HTMLCanvasElement | null = null;
const PITCH_ORIGIN_OFFSET_X = PITCH.margin + 8; // metros extras para arquibancadas
const PITCH_ORIGIN_OFFSET_Y = PITCH.margin + 10;

interface SpectatorSeed {
  x: number; // em metros relativos ao campo
  y: number;
  shirt: number;
  skin: number;
  phase: number;
}

const SPECTATORS: SpectatorSeed[] = (() => {
  const list: SpectatorSeed[] = [];
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Arquibancada NORTE (atrás do gol de ataque — 4 fileiras)
  for (let row = 0; row < 4; row++) {
    const y = -6.2 - row * 1.45;
    for (let x = -3; x <= PITCH.width + 3; x += 1.15) {
      if (rand() < 0.14) continue;
      list.push({
        x: x + (rand() - 0.5) * 0.3,
        y: y + (rand() - 0.5) * 0.15,
        shirt: Math.floor(rand() * 5),
        skin: Math.floor(rand() * 3),
        phase: rand() * Math.PI * 2,
      });
    }
  }

  // Arquibancadas LATERAIS (esquerda e direita — 3 fileiras)
  for (const side of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      const x = side < 0 ? -5.8 - row * 1.4 : PITCH.width + 5.8 + row * 1.4;
      for (let y = 0; y <= PITCH.height; y += 1.3) {
        if (rand() < 0.18) continue;
        list.push({
          x: x + (rand() - 0.5) * 0.2,
          y: y + (rand() - 0.5) * 0.25,
          shirt: Math.floor(rand() * 5),
          skin: Math.floor(rand() * 3),
          phase: rand() * Math.PI * 2,
        });
      }
    }
  }

  return list;
})();

function ensureBakedPitch(): HTMLCanvasElement {
  if (bakedPitchCanvas) return bakedPitchCanvas;

  const ppm = VIRTUAL_PPM;
  const totalWidthM = PITCH.width + PITCH_ORIGIN_OFFSET_X * 2;
  const totalHeightM = PITCH.height + PITCH_ORIGIN_OFFSET_Y * 2;

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(totalWidthM * ppm);
  canvas.height = Math.ceil(totalHeightM * ppm);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const ox = Math.round(PITCH_ORIGIN_OFFSET_X * ppm);
  const oy = Math.round(PITCH_ORIGIN_OFFSET_Y * ppm);
  const pw = Math.round(PITCH.width * ppm);
  const ph = Math.round(PITCH.height * ppm);

  // 1. Concreto/escadaria do estádio ao redor
  ctx.fillStyle = '#5a6988';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Degraus das arquibancadas (norte e laterais)
  for (let row = 0; row < 5; row++) {
    ctx.fillStyle = row % 2 === 0 ? '#7384a3' : '#657594';
    const ry = oy - Math.round((5.4 + row * 1.45) * ppm);
    ctx.fillRect(ox - Math.round(9 * ppm), ry - 10, pw + Math.round(18 * ppm), 12);
  }
  for (let row = 0; row < 4; row++) {
    ctx.fillStyle = row % 2 === 0 ? '#7384a3' : '#657594';
    const leftX = ox - Math.round((5.2 + row * 1.4) * ppm);
    const rightX = ox + pw + Math.round((4.0 + row * 1.4) * ppm);
    ctx.fillRect(leftX - 8, oy - 36, 11, ph + 72);
    ctx.fillRect(rightX, oy - 36, 11, ph + 72);
  }

  // Pista/área de escape verde-escuro ao redor do gramado
  const pad = Math.round(4.4 * ppm);
  ctx.fillStyle = '#2d6e24';
  ctx.fillRect(ox - pad, oy - pad, pw + pad * 2, ph + pad * 2);

  // 2. Placas de publicidade retrô brasileiras (atrás do gol norte e laterais)
  const adColors = ['#1b2e4b', '#d93b3b', '#f7c948', '#1e7e34', '#2b7de9'];
  const adY = oy - Math.round(4.6 * ppm);
  const boardW = 48;
  for (let x = ox - pad; x < ox + pw + pad; x += boardW) {
    const idx = Math.floor((x - ox + pad) / boardW) % adColors.length;
    ctx.fillStyle = '#181425';
    ctx.fillRect(x, adY - 1, boardW, 10);
    ctx.fillStyle = adColors[idx];
    ctx.fillRect(x + 1, adY, boardW - 2, 8);
    // Detalhe de texto pixelado estilizado na placa
    ctx.fillStyle = idx === 2 ? '#181425' : '#f4f4e8';
    ctx.fillRect(x + 6, adY + 3, boardW - 14, 2);
  }

  // Placas laterais esquerda e direita
  const leftAdX = ox - Math.round(4.6 * ppm);
  const rightAdX = ox + pw + Math.round(4.0 * ppm);
  for (let y = oy; y < oy + ph; y += 36) {
    const idx = Math.floor((y - oy) / 36) % adColors.length;
    ctx.fillStyle = '#181425';
    ctx.fillRect(leftAdX, y, 6, 36);
    ctx.fillRect(rightAdX, y, 6, 36);
    ctx.fillStyle = adColors[idx];
    ctx.fillRect(leftAdX + 1, y + 1, 4, 34);
    ctx.fillRect(rightAdX + 1, y + 1, 4, 34);
  }

  // 3. Faixas horizontais de grama cortada (clássico futebol vertical 16-bit)
  const stripeCount = 16;
  const stripeH = ph / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#4ea832' : '#409429';
    ctx.fillRect(ox, Math.round(oy + i * stripeH), pw, Math.ceil(stripeH));
  }

  // 4. Textura granulada pixel art no gramado (dithering sutil determinístico)
  let gSeed = 1337;
  const gRand = () => {
    gSeed = (gSeed * 48271) % 2147483647;
    return (gSeed - 1) / 2147483646;
  };
  for (let i = 0; i < 4200; i++) {
    const gx = ox + Math.floor(gRand() * pw);
    const gy = oy + Math.floor(gRand() * ph);
    const stripeIdx = Math.floor((gy - oy) / stripeH);
    ctx.fillStyle =
      gRand() > 0.5
        ? stripeIdx % 2 === 0
          ? '#5ab83c'
          : '#49a130'
        : stripeIdx % 2 === 0
          ? '#43962a'
          : '#358020';
    ctx.fillRect(gx, gy, 1, 1);
  }

  // 5. Linhas brancas de giz (pixel nítido de 2px)
  const drawPixelRect = (x: number, y: number, w: number, h: number) => {
    const rx = Math.round(x);
    const ry = Math.round(y);
    const rw = Math.round(w);
    const rh = Math.round(h);
    ctx.fillStyle = '#f4f4e8';
    ctx.fillRect(rx, ry, rw, 2);
    ctx.fillRect(rx, ry + rh - 2, rw, 2);
    ctx.fillRect(rx, ry, 2, rh);
    ctx.fillRect(rx + rw - 2, ry, 2, rh);
  };

  // Perímetro do campo
  drawPixelRect(ox, oy, pw, ph);

  // Linha de meio-campo
  ctx.fillStyle = '#f4f4e8';
  ctx.fillRect(ox, Math.round(oy + ph / 2) - 1, pw, 2);

  // Círculo central pixelado
  const drawPixelCircle = (cx: number, cy: number, r: number, startA = 0, endA = Math.PI * 2) => {
    ctx.fillStyle = '#f4f4e8';
    const steps = Math.max(48, Math.round(r * 10));
    for (let i = 0; i <= steps; i++) {
      const a = startA + ((endA - startA) * i) / steps;
      const px = Math.round(cx + Math.cos(a) * r);
      const py = Math.round(cy + Math.sin(a) * r);
      ctx.fillRect(px, py, 2, 2);
    }
  };

  const cx = ox + pw / 2;
  const cy = oy + ph / 2;
  drawPixelCircle(cx, cy, PITCH.centerCircleRadius * ppm);
  ctx.fillRect(Math.round(cx) - 2, Math.round(cy) - 2, 4, 4);

  // Grande área e pequena área (TOPO e BASE)
  const paW = PITCH.penaltyAreaWidth * ppm;
  const paD = PITCH.penaltyAreaDepth * ppm;
  const gaW = PITCH.goalAreaWidth * ppm;
  const gaD = PITCH.goalAreaDepth * ppm;
  const penDist = PITCH.penaltySpotDistance * ppm;

  // TOPO (gol de ataque)
  drawPixelRect(cx - paW / 2, oy, paW, paD);
  drawPixelRect(cx - gaW / 2, oy, gaW, gaD);
  ctx.fillRect(Math.round(cx) - 1, Math.round(oy + penDist) - 1, 3, 3);
  drawPixelCircle(cx, oy + penDist, PITCH.centerCircleRadius * ppm, 0.65, Math.PI - 0.65);

  // BASE (gol de defesa)
  drawPixelRect(cx - paW / 2, oy + ph - paD, paW, paD);
  drawPixelRect(cx - gaW / 2, oy + ph - gaD, gaW, gaD);
  ctx.fillRect(Math.round(cx) - 1, Math.round(oy + ph - penDist) - 1, 3, 3);
  drawPixelCircle(
    cx,
    oy + ph - penDist,
    PITCH.centerCircleRadius * ppm,
    Math.PI + 0.65,
    Math.PI * 2 - 0.65,
  );

  // Arcos de escanteio
  drawPixelCircle(ox, oy, ppm, 0, Math.PI / 2);
  drawPixelCircle(ox + pw, oy, ppm, Math.PI / 2, Math.PI);
  drawPixelCircle(ox + pw, oy + ph, ppm, Math.PI, Math.PI * 1.5);
  drawPixelCircle(ox, oy + ph, ppm, Math.PI * 1.5, Math.PI * 2);

  bakedPitchCanvas = canvas;
  return canvas;
}

export function renderArena(
  displayCtx: CanvasRenderingContext2D,
  viewportWidth: number,
  viewportHeight: number,
  state: ArenaRenderState,
): void {
  const { camera } = state;
  const scale = camera.pixelScale;
  const vw = Math.max(160, Math.ceil(viewportWidth / scale));
  const vh = Math.max(120, Math.ceil(viewportHeight / scale));

  if (!pixelBuffer || pixelBuffer.width !== vw || pixelBuffer.height !== vh) {
    pixelBuffer = document.createElement('canvas');
    pixelBuffer.width = vw;
    pixelBuffer.height = vh;
    pixelCtx = pixelBuffer.getContext('2d')!;
  }
  const ctx = pixelCtx!;
  ctx.imageSmoothingEnabled = false;

  // Shake de câmera em pixels virtuais inteiros
  let shakeX = 0;
  let shakeY = 0;
  if (camera.shakeTime > 0) {
    const mag = camera.shakeIntensity * Math.min(1, camera.shakeTime * 5);
    shakeX = Math.round((Math.random() * 2 - 1) * mag);
    shakeY = Math.round((Math.random() * 2 - 1) * mag);
  }

  const ppm = camera.virtualPpm;
  const camOriginX = Math.round(camera.x * ppm - vw / 2) + shakeX;
  const camOriginY = Math.round(camera.y * ppm - vh / 2) + shakeY;

  const toPxX = (wx: number) => Math.round(wx * ppm - camOriginX);
  const toPxY = (wy: number) => Math.round(wy * ppm - camOriginY);

  // 1. Blit do campo + estádio pré-renderizado
  const pitchImg = ensureBakedPitch();
  ctx.fillStyle = '#5a6988';
  ctx.fillRect(0, 0, vw, vh);
  ctx.drawImage(
    pitchImg,
    Math.round(-PITCH_ORIGIN_OFFSET_X * ppm - camOriginX),
    Math.round(-PITCH_ORIGIN_OFFSET_Y * ppm - camOriginY),
  );

  // 2. Torcida pixelada animada nas arquibancadas visíveis
  drawSpectators(ctx, vw, vh, toPxX, toPxY, state.time, state.celebrationTimer);

  // 3. Bandeirinhas de escanteio animadas
  drawCornerFlags(ctx, toPxX, toPxY, state.time);

  // 4. Prévia de mira e curva no gramado
  drawAimPreview(ctx, state, toPxX, toPxY);

  // 5. Traves/redes (fundo da rede antes das entidades)
  drawGoalBackNet(ctx, PITCH.topGoal, toPxX, toPxY, state.netRippleTop, state.time);
  drawGoalBackNet(ctx, PITCH.bottomGoal, toPxX, toPxY, state.netRippleBottom, state.time);

  // 6. Entidades ordenadas por profundidade Y (3/4 top-down)
  type DrawItem = { sortY: number; draw: () => void };
  const items: DrawItem[] = [];

  // Barreira
  for (const dummy of state.wall) {
    items.push({
      sortY: dummy.y,
      draw: () => drawWallDummy(ctx, dummy, toPxX, toPxY),
    });
  }

  // Goleiro
  items.push({
    sortY: state.goalkeeper.y,
    draw: () => drawGoalkeeper(ctx, state.goalkeeper, toPxX, toPxY, state.time),
  });

  // Jogador
  items.push({
    sortY: state.player.y,
    draw: () => drawPlayer(ctx, state.player, toPxX, toPxY),
  });

  // Bola (rastro + sombra + sprite elevado)
  items.push({
    sortY: state.ball.y + 0.15,
    draw: () => {
      drawBallTrail(ctx, state.ball, toPxX, toPxY);
      drawBall(ctx, state.ball, toPxX, toPxY);
    },
  });

  items.sort((a, b) => a.sortY - b.sortY);
  for (const item of items) {
    item.draw();
  }

  // 7. Travessão superior e postes em primeiro plano (para efeito de bola entrando na rede!)
  drawGoalFrontFrame(ctx, PITCH.topGoal, toPxX, toPxY);
  drawGoalFrontFrame(ctx, PITCH.bottomGoal, toPxX, toPxY);

  // 8. Partículas quadradas pixel art
  drawParticles(ctx, state.particles, toPxX, toPxY);

  // 9. Blit ampliado pixel-perfect na tela principal
  displayCtx.imageSmoothingEnabled = false;
  displayCtx.clearRect(0, 0, viewportWidth, viewportHeight);
  displayCtx.drawImage(pixelBuffer, 0, 0, vw, vh, 0, 0, viewportWidth, viewportHeight);

  // 10. Callout retrô central (GOLAÇO!, NA TRAVE!, DEFENDEU!)
  if (state.callout && state.callout.timer > 0) {
    drawRetroCallout(displayCtx, viewportWidth, viewportHeight, state.callout);
  }
}

function drawSpectators(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  toPxX: (x: number) => number,
  toPxY: (y: number) => number,
  time: number,
  celebrationTimer: number,
): void {
  const isGoalCelebration = celebrationTimer > 0;

  for (const fan of SPECTATORS) {
    const px = toPxX(fan.x) - 3;
    const py = toPxY(fan.y) - 6;
    if (px < -8 || px > vw + 8 || py < -10 || py > vh + 10) continue;

    const wave = Math.sin(time * (isGoalCelebration ? 14 : 2.5) + fan.phase);
    const cheering = isGoalCelebration ? wave > -0.2 : wave > 0.88;
    const hopY = isGoalCelebration && wave > 0 ? -2 : 0;

    const sprite = getFanSprite(fan.shirt, fan.skin, cheering);
    ctx.drawImage(sprite, px, py + hopY);
  }
}

function drawCornerFlags(
  ctx: CanvasRenderingContext2D,
  toPxX: (x: number) => number,
  toPxY: (y: number) => number,
  time: number,
): void {
  const flutter = Math.floor(time * 5) % 2;
  const corners = [
    { x: 0, y: 0 },
    { x: PITCH.width, y: 0 },
    { x: 0, y: PITCH.height },
    { x: PITCH.width, y: PITCH.height },
  ];

  for (const c of corners) {
    const px = toPxX(c.x);
    const py = toPxY(c.y);
    ctx.fillStyle = '#181425';
    ctx.fillRect(px, py - 9, 1, 9);
    ctx.fillStyle = '#f4f4e8';
    ctx.fillRect(px, py - 8, 1, 7);
    ctx.fillStyle = '#f7c948';
    ctx.fillRect(px + 1, py - 9 + flutter, 4, 2);
    ctx.fillStyle = '#d93b3b';
    ctx.fillRect(px + 1, py - 7 + flutter, 3, 1);
  }
}

function drawGoalBackNet(
  ctx: CanvasRenderingContext2D,
  goal: GoalBounds,
  toPxX: (x: number) => number,
  toPxY: (y: number) => number,
  ripple: number,
  time: number,
): void {
  const left = toPxX(goal.leftX);
  const right = toPxX(goal.rightX);
  const lineY = toPxY(goal.lineY);
  const backY = toPxY(goal.backY);
  const w = right - left;
  const topY = Math.min(lineY, backY);
  const h = Math.abs(backY - lineY);

  const waveOffset = ripple > 0.02 ? Math.round(Math.sin(time * 28) * ripple * 2) : 0;

  // Sombra interna da rede
  ctx.fillStyle = 'rgba(24, 20, 37, 0.34)';
  ctx.fillRect(left, topY - (goal.side === 'top' ? 6 : 0), w, h + 6);

  // Malha pixelada da rede (linhas de 1px)
  ctx.fillStyle = 'rgba(244, 244, 232, 0.55)';
  for (let x = left + 3; x < right; x += 4) {
    ctx.fillRect(x, topY - (goal.side === 'top' ? 6 : 0) + waveOffset, 1, h + 6);
  }
  for (let y = topY - (goal.side === 'top' ? 6 : 0); y <= Math.max(lineY, backY); y += 4) {
    ctx.fillRect(left, y + waveOffset, w, 1);
  }
}

function drawGoalFrontFrame(
  ctx: CanvasRenderingContext2D,
  goal: GoalBounds,
  toPxX: (x: number) => number,
  toPxY: (y: number) => number,
): void {
  const left = toPxX(goal.leftX);
  const right = toPxX(goal.rightX);
  const lineY = toPxY(goal.lineY);
  const backY = toPxY(goal.backY);
  const w = right - left;
  const barLift = 7; // altura visual 3/4 do travessão

  // Contorno escuro das traves
  ctx.fillStyle = '#181425';
  if (goal.side === 'top') {
    // Postes laterais verticais (perspectiva 3/4)
    ctx.fillRect(left - 2, lineY - barLift - 1, 4, barLift + 3);
    ctx.fillRect(right - 2, lineY - barLift - 1, 4, barLift + 3);
    // Travessão elevado
    ctx.fillRect(left - 2, lineY - barLift - 2, w + 4, 4);
    // Fundo superior da rede
    ctx.fillRect(left - 1, backY - 1, w + 2, 2);

    // Branco das traves
    ctx.fillStyle = '#f4f4e8';
    ctx.fillRect(left - 1, lineY - barLift, 2, barLift + 1);
    ctx.fillRect(right - 1, lineY - barLift, 2, barLift + 1);
    ctx.fillRect(left - 1, lineY - barLift - 1, w + 2, 2);
  } else {
    ctx.fillRect(left - 2, lineY - barLift - 1, 4, barLift + 3);
    ctx.fillRect(right - 2, lineY - barLift - 1, 4, barLift + 3);
    ctx.fillRect(left - 2, lineY - barLift - 2, w + 4, 4);

    ctx.fillStyle = '#f4f4e8';
    ctx.fillRect(left - 1, lineY - barLift, 2, barLift + 1);
    ctx.fillRect(right - 1, lineY - barLift, 2, barLift + 1);
    ctx.fillRect(left - 1, lineY - barLift - 1, w + 2, 2);
  }
}

function drawAimPreview(
  ctx: CanvasRenderingContext2D,
  state: ArenaRenderState,
  toPxX: (x: number) => number,
  toPxY: (y: number) => number,
): void {
  const { player, ball, aimWorld, curveSetting } = state;
  const distToBall = Math.hypot(player.x - ball.x, player.y - ball.y);
  if (!player.hasBall && distToBall > 1.85) return;

  const chargeRatio = player.isCharging
    ? Math.max(0.15, player.chargeTime / PLAYER_CONSTANTS.MAX_CHARGE_TIME)
    : 0.45;

  const previewParams = buildShotParams(player, aimWorld, chargeRatio, curveSetting);
  const path = predictBallPath(
    ball.x,
    ball.y,
    previewParams,
    player.isCharging ? 18 : 11,
    0.032,
  );

  // Pontos quadrados pixelados indicando direção e curva
  path.forEach((pt, idx) => {
    if (idx % 2 === 1 && !player.isCharging) return;
    const px = toPxX(pt.x);
    const py = toPxY(pt.y) - Math.round(pt.z * 3.5);
    ctx.fillStyle = '#181425';
    ctx.fillRect(px - 1, py - 1, 4, 4);
    ctx.fillStyle = player.isCharging ? '#f7c948' : '#f4f4e8';
    ctx.fillRect(px, py, 2, 2);
  });

  // Retícula pixelada no cursor
  const ax = toPxX(aimWorld.x);
  const ay = toPxY(aimWorld.y);
  ctx.fillStyle = '#181425';
  ctx.fillRect(ax - 5, ay - 1, 11, 3);
  ctx.fillRect(ax - 1, ay - 5, 3, 11);
  ctx.fillStyle = player.isCharging ? '#f7c948' : '#f4f4e8';
  ctx.fillRect(ax - 4, ay, 3, 1);
  ctx.fillRect(ax + 2, ay, 3, 1);
  ctx.fillRect(ax, ay - 4, 1, 3);
  ctx.fillRect(ax, ay + 2, 1, 3);
}

function drawPixelShadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  ctx.fillStyle = 'rgba(24, 20, 37, 0.36)';
  ctx.fillRect(cx - rx + 1, cy - ry, (rx - 1) * 2, ry * 2);
  ctx.fillRect(cx - rx, cy - ry + 1, rx * 2, Math.max(1, (ry - 1) * 2));
}

function drawWallDummy(
  ctx: CanvasRenderingContext2D,
  dummy: WallDummy,
  toPxX: (x: number) => number,
  toPxY: (y: number) => number,
): void {
  const px = toPxX(dummy.x);
  const py = toPxY(dummy.y);
  drawPixelShadow(ctx, px, py + 2, 5, 2);
  const sprite = getPlayerSprite(KIT_WALL_DEFENDER, 'down', 0);
  ctx.drawImage(sprite, px - Math.floor(sprite.width / 2), py - sprite.height + 4);
}

function drawGoalkeeper(
  ctx: CanvasRenderingContext2D,
  gk: GoalkeeperState,
  toPxX: (x: number) => number,
  toPxY: (y: number) => number,
  time: number,
): void {
  const px = toPxX(gk.x);
  const py = toPxY(gk.y);

  if (gk.diving) {
    drawPixelShadow(ctx, px, py + 2, 9, 2);
    const diveSprite = getGoalkeeperDiveSprite(KIT_GOALKEEPER, gk.diveDirX);
    ctx.drawImage(
      diveSprite,
      px - Math.floor(diveSprite.width / 2),
      py - Math.floor(diveSprite.height / 2) - 2,
    );
  } else {
    drawPixelShadow(ctx, px, py + 2, 5, 2);
    const moving = Math.hypot(gk.vx, gk.vy) > 0.6;
    const frame: PlayerAnimFrame = moving
      ? ((Math.floor(time * 8) % 2) + 1) as PlayerAnimFrame
      : 0;
    const sprite = getPlayerSprite(KIT_GOALKEEPER, 'down', frame);
    ctx.drawImage(sprite, px - Math.floor(sprite.width / 2), py - sprite.height + 4);
  }
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  toPxX: (x: number) => number,
  toPxY: (y: number) => number,
): void {
  const px = toPxX(player.x);
  const py = toPxY(player.y);

  // Marcador pixelado sob os pés do seu atleta (clássico NSS / Sensible Soccer)
  ctx.fillStyle = player.hasBall ? '#f7c948' : '#f4f4e8';
  ctx.fillRect(px - 6, py + 1, 12, 1);
  ctx.fillRect(px - 7, py + 2, 2, 1);
  ctx.fillRect(px + 5, py + 2, 2, 1);
  ctx.fillRect(px - 6, py + 3, 12, 1);

  drawPixelShadow(ctx, px, py + 2, 5, 2);

  const speed = Math.hypot(player.vx, player.vy);
  const dir = angleToFacing(player.facing);
  let frame: PlayerAnimFrame = 0;
  if (speed > 0.5) {
    frame = (Math.floor(player.stridePhase) % 2 === 0 ? 1 : 2) as PlayerAnimFrame;
  }

  const sprite = getPlayerSprite(KIT_PLAYER_TRAINING, dir, frame);
  ctx.drawImage(sprite, px - Math.floor(sprite.width / 2), py - sprite.height + 4);

  // Setinha retrô amarela acima da cabeça indicando "VOCÊ"
  ctx.fillStyle = '#181425';
  ctx.fillRect(px - 3, py - sprite.height - 3, 7, 3);
  ctx.fillRect(px - 1, py - sprite.height, 3, 2);
  ctx.fillStyle = '#f7c948';
  ctx.fillRect(px - 2, py - sprite.height - 2, 5, 1);
  ctx.fillRect(px - 1, py - sprite.height - 1, 3, 1);
  ctx.fillRect(px, py - sprite.height, 1, 1);

  // Barra de força pixelada acima do jogador ao segurar o chute
  if (player.isCharging) {
    const ratio = Math.min(1, player.chargeTime / PLAYER_CONSTANTS.MAX_CHARGE_TIME);
    const barW = 18;
    const bx = px - Math.floor(barW / 2);
    const by = py + 6;
    ctx.fillStyle = '#181425';
    ctx.fillRect(bx - 1, by - 1, barW + 2, 5);
    ctx.fillStyle = '#2c354d';
    ctx.fillRect(bx, by, barW, 3);

    const fillW = Math.max(1, Math.round(barW * ratio));
    ctx.fillStyle = ratio < 0.5 ? '#38b764' : ratio < 0.82 ? '#f7c948' : '#d93b3b';
    ctx.fillRect(bx, by, fillW, 3);
  }
}

function drawBallTrail(
  ctx: CanvasRenderingContext2D,
  ball: BallState,
  toPxX: (x: number) => number,
  toPxY: (y: number) => number,
): void {
  if (ball.trail.length < 2) return;
  const hasStrongSpin = Math.abs(ball.spin) > 0.22;

  for (let i = 0; i < ball.trail.length; i += 2) {
    const pt = ball.trail[i];
    const progress = i / ball.trail.length;
    const size = progress > 0.65 ? 3 : 2;
    const px = toPxX(pt.x);
    const py = toPxY(pt.y) - Math.round(pt.z * 3.8);
    ctx.fillStyle = hasStrongSpin
      ? `rgba(247, 201, 72, ${0.15 + progress * 0.55})`
      : `rgba(244, 244, 232, ${0.15 + progress * 0.5})`;
    ctx.fillRect(px - 1, py - 1, size, size);
  }
}

function drawBall(
  ctx: CanvasRenderingContext2D,
  ball: BallState,
  toPxX: (x: number) => number,
  toPxY: (y: number) => number,
): void {
  const groundX = toPxX(ball.x);
  const groundY = toPxY(ball.y);
  const liftPx = Math.round(ball.z * 4.2);

  // Sombra no gramado
  const shadowRx = Math.max(2, Math.round(3.5 - ball.z * 0.35));
  drawPixelShadow(ctx, groundX + Math.round(ball.z * 0.6), groundY + 2, shadowRx, 2);

  // Sprite 7x7 da bola elevado por Z
  const sprite = getBallSprite(ball.rotation * 2.2);
  ctx.drawImage(sprite, groundX - 3, groundY - 4 - liftPx);
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  particles: Particle[],
  toPxX: (x: number) => number,
  toPxY: (y: number) => number,
): void {
  for (const p of particles) {
    const px = toPxX(p.x);
    const py = toPxY(p.y);
    const sz = Math.max(1, Math.round(p.size * VIRTUAL_PPM * 0.55));
    ctx.fillStyle = p.color;
    ctx.fillRect(px, py, sz, sz);
  }
}

function drawRetroCallout(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  callout: FloatingCallout,
): void {
  const progress = 1 - callout.timer / callout.maxTimer;
  const alpha =
    progress < 0.12 ? progress / 0.12 : progress > 0.8 ? (1 - progress) / 0.2 : 1;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const cx = Math.round(width / 2);
  const cy = Math.round(height * 0.23);

  ctx.font = 'bold 28px "Press Start 2P", "Silkscreen", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Sombra dura pixelada (estilo placa arcade 16-bit)
  ctx.fillStyle = '#181425';
  ctx.fillText(callout.text, cx + 4, cy + 4);
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#181425';
  ctx.strokeText(callout.text, cx, cy);
  ctx.fillStyle = callout.color;
  ctx.fillText(callout.text, cx, cy);

  if (callout.subtext) {
    ctx.font = 'bold 13px "Silkscreen", monospace';
    ctx.fillStyle = '#181425';
    ctx.fillText(callout.subtext, cx + 2, cy + 34);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#181425';
    ctx.strokeText(callout.subtext, cx, cy + 32);
    ctx.fillStyle = '#f4f4e8';
    ctx.fillText(callout.subtext, cx, cy + 32);
  }

  ctx.restore();
}
