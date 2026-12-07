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
  angleToDir8,
  resolvePlayerAnim,
} from '@/engine/renderer/animator';
import {
  getCharacterSprite,
  getGoalkeeperDiveSprite,
  KIT_COACH_AWAY,
  KIT_COACH_HOME,
  KIT_GOALKEEPER,
  KIT_PLAYER_TRAINING,
  KIT_WALL_DEFENDER,
} from '@/engine/renderer/characterSprites';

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
  netRippleTop: number;
  netRippleBottom: number;
  celebrationTimer: number;
  particles: Particle[];
  callout: FloatingCallout | null;
  time: number;
}

// Pré-renderização do gramado + estádio em resolução fixa nítida (12 px/m -> ~1200x1600px)
const BAKED_PPM = 12;
const EXTRA_LEFT = 16;
const EXTRA_RIGHT = 16;
const EXTRA_TOP = 16;
const EXTRA_BOTTOM = 14;

let bakedStadiumCanvas: HTMLCanvasElement | null = null;

function ensureBakedStadium(): HTMLCanvasElement {
  if (bakedStadiumCanvas) return bakedStadiumCanvas;

  const ppm = BAKED_PPM;
  const totalW = Math.ceil((PITCH.width + EXTRA_LEFT + EXTRA_RIGHT) * ppm);
  const totalH = Math.ceil((PITCH.height + EXTRA_TOP + EXTRA_BOTTOM) * ppm);

  const canvas = document.createElement('canvas');
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d')!;

  const ox = EXTRA_LEFT * ppm;
  const oy = EXTRA_TOP * ppm;
  const pw = PITCH.width * ppm;
  const ph = PITCH.height * ppm;

  // 1. Pista / concreto claro ao redor do campo (como nos prints do NSS 5)
  ctx.fillStyle = '#f2efe4';
  ctx.fillRect(0, 0, totalW, totalH);

  // 2. Arquibancadas densas (Norte, Esquerda e Direita) com fileiras e corredores claros
  drawBakedGrandstands(ctx, ox, oy, pw, ph, ppm);

  // 3. Margem verde externa do gramado (beirada entre linhas e placas)
  const turfPadX = 6.2 * ppm;
  const turfPadTop = 5.4 * ppm;
  const turfPadBottom = 5.4 * ppm;

  ctx.fillStyle = '#539e0c';
  ctx.fillRect(
    ox - turfPadX,
    oy - turfPadTop,
    pw + turfPadX * 2,
    ph + turfPadTop + turfPadBottom,
  );

  // 4. Gramado Xadrez (faixas horizontais + verticais cruzadas — marca registrada do NSS 5!)
  const cols = 12;
  const rows = 18;
  const cellW = pw / cols;
  const cellH = ph / rows;

  // Estende o xadrez suavemente na beirada externa
  for (let r = -1; r <= rows; r++) {
    for (let c = -1; c <= cols; c++) {
      const rx = ox + c * cellW;
      const ry = oy + r * cellH;
      const clampedX = Math.max(ox - turfPadX, rx);
      const clampedY = Math.max(oy - turfPadTop, ry);
      const clampedW = Math.min(ox + pw + turfPadX, rx + cellW) - clampedX;
      const clampedH = Math.min(oy + ph + turfPadBottom, ry + cellH) - clampedY;
      if (clampedW <= 0 || clampedH <= 0) continue;

      const rowEven = ((r % 2) + 2) % 2 === 0;
      const colEven = ((c % 2) + 2) % 2 === 0;

      if (rowEven && colEven) ctx.fillStyle = '#62b312';
      else if (rowEven && !colEven) ctx.fillStyle = '#5aa80f';
      else if (!rowEven && colEven) ctx.fillStyle = '#55a00d';
      else ctx.fillStyle = '#4e960b';

      ctx.fillRect(clampedX, clampedY, clampedW + 0.5, clampedH + 0.5);
    }
  }

  // 5. Manchas sutis de desgaste/terra na grama (como nos prints 3, 4 e 5)
  let seed = 7741;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 42; i++) {
    const sx = ox + (4 + rand() * (PITCH.width - 8)) * ppm;
    const sy = oy + (4 + rand() * (PITCH.height - 8)) * ppm;
    const rw = (0.5 + rand() * 1.1) * ppm;
    const rh = (0.25 + rand() * 0.45) * ppm;
    const rot = (rand() - 0.5) * 0.8;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);
    ctx.fillStyle = `rgba(138, 108, 42, ${0.12 + rand() * 0.14})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 6. Marca d'água sutil na grama atrás da linha de fundo norte (estilo ★ NSG do print 5!)
  ctx.save();
  ctx.font = `900 ${Math.round(2.4 * ppm)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fillText('★ FUTBOLAZO', ox + 17 * ppm, oy - 2.6 * ppm);
  ctx.fillText('★ FUTBOLAZO', ox + (PITCH.width - 17) * ppm, oy - 2.6 * ppm);
  ctx.restore();

  // 7. Faixa contínua de placas de publicidade atrás do gol norte (como no print 5!)
  drawBakedAdBoards(ctx, ox, oy, pw, turfPadX, turfPadTop, ppm);

  // 8. Linhas brancas finas e nítidas FIFA
  ctx.strokeStyle = 'rgba(248, 250, 245, 0.92)';
  ctx.lineWidth = Math.max(1.5, 0.13 * ppm);

  // Perímetro
  ctx.strokeRect(ox, oy, pw, ph);

  // Meio-campo e círculo central
  ctx.beginPath();
  ctx.moveTo(ox, oy + ph / 2);
  ctx.lineTo(ox + pw, oy + ph / 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(ox + pw / 2, oy + ph / 2, PITCH.centerCircleRadius * ppm, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f8faf5';
  ctx.beginPath();
  ctx.arc(ox + pw / 2, oy + ph / 2, 0.22 * ppm, 0, Math.PI * 2);
  ctx.fill();

  // Grandes áreas, pequenas áreas, marcas de pênalti e meia-luas (Topo e Base)
  const paW = PITCH.penaltyAreaWidth * ppm;
  const paD = PITCH.penaltyAreaDepth * ppm;
  const gaW = PITCH.goalAreaWidth * ppm;
  const gaD = PITCH.goalAreaDepth * ppm;
  const penDist = PITCH.penaltySpotDistance * ppm;
  const cx = ox + pw / 2;

  // Topo
  ctx.strokeRect(cx - paW / 2, oy, paW, paD);
  ctx.strokeRect(cx - gaW / 2, oy, gaW, gaD);
  ctx.beginPath();
  ctx.arc(cx, oy + penDist, 0.2 * ppm, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, oy + penDist, PITCH.centerCircleRadius * ppm, 0.65, Math.PI - 0.65);
  ctx.stroke();

  // Base
  ctx.strokeRect(cx - paW / 2, oy + ph - paD, paW, paD);
  ctx.strokeRect(cx - gaW / 2, oy + ph - gaD, gaW, gaD);
  ctx.beginPath();
  ctx.arc(cx, oy + ph - penDist, 0.2 * ppm, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(
    cx,
    oy + ph - penDist,
    PITCH.centerCircleRadius * ppm,
    Math.PI + 0.65,
    Math.PI * 2 - 0.65,
  );
  ctx.stroke();

  // Arcos de escanteio
  const cr = 1.0 * ppm;
  ctx.beginPath();
  ctx.arc(ox, oy, cr, 0, Math.PI / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ox + pw, oy, cr, Math.PI / 2, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ox + pw, oy + ph, cr, Math.PI, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ox, oy + ph, cr, Math.PI * 1.5, Math.PI * 2);
  ctx.stroke();

  // 9. Bancos de reservas e áreas técnicas tracejadas na lateral esquerda (como prints 2 e 4!)
  drawTechnicalBenches(ctx, ox, oy, ppm);

  // 10. Fotógrafos / gandulas sentados atrás da linha de fundo norte (como print 5!)
  drawSidelinePhotographers(ctx, ox, oy, ppm);

  bakedStadiumCanvas = canvas;
  return canvas;
}

function drawBakedGrandstands(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  pw: number,
  ph: number,
  ppm: number,
): void {
  const fanColors = ['#c92424', '#1d4ea8', '#e5e7eb', '#232933', '#f0b918', '#1f7a38'];
  const skinColors = ['#ecc096', '#d8a175', '#a97149'];
  let seed = 9182;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Arquibancada NORTE (atrás do gol)
  const northBottomY = oy - 6.8 * ppm;
  const northTopY = 0;
  ctx.fillStyle = '#dddad0';
  ctx.fillRect(0, northTopY, ox * 2 + pw, northBottomY);

  // Blocos de torcida norte separados por corredores claros
  const aisleWidth = 2.1 * ppm;
  const blockWidth = 14.5 * ppm;
  const startX = ox - 2 * ppm;
  const endX = ox + pw + 2 * ppm;

  for (let bx = startX; bx < endX; bx += blockWidth + aisleWidth) {
    const bw = Math.min(blockWidth, endX - bx);
    // Degraus horizontais
    for (let ry = northBottomY - 6; ry > northTopY + 4; ry -= 7.5) {
      ctx.fillStyle = '#c8c5bc';
      ctx.fillRect(bx, ry + 3, bw, 2);

      for (let fx = bx + 3; fx < bx + bw - 3; fx += 6.2) {
        if (rand() < 0.08) continue;
        const shirt = fanColors[Math.floor(rand() * fanColors.length)];
        const skin = skinColors[Math.floor(rand() * skinColors.length)];
        // Corpo / camisa
        ctx.fillStyle = shirt;
        ctx.fillRect(fx - 2, ry - 1, 4.4, 4.2);
        // Cabeça
        ctx.fillStyle = skin;
        ctx.beginPath();
        ctx.arc(fx + 0.2, ry - 2.2, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Arquibancadas LATERAIS (esquerda e direita)
  const leftRightX = ox - 8.6 * ppm;
  const rightLeftX = ox + pw + 8.6 * ppm;
  const sideBlockH = 19 * ppm;
  const sideAisleH = 2.4 * ppm;

  for (const side of ['left', 'right'] as const) {
    const standX = side === 'left' ? 0 : rightLeftX;
    const standW = side === 'left' ? leftRightX : EXTRA_RIGHT * ppm - 8.6 * ppm;
    if (standW <= 8) continue;

    ctx.fillStyle = '#e5e2d9';
    ctx.fillRect(standX, oy - 2 * ppm, standW, ph + 4 * ppm);

    for (let by = oy; by < oy + ph; by += sideBlockH + sideAisleH) {
      const bh = Math.min(sideBlockH, oy + ph - by);
      // Corredor / escada
      ctx.fillStyle = '#f4f2ea';
      ctx.fillRect(standX, by + bh, standW, sideAisleH);

      for (let colX = standX + 5; colX < standX + standW - 4; colX += 7.2) {
        ctx.fillStyle = '#cbc8bf';
        ctx.fillRect(colX + 3, by, 1.5, bh);

        for (let fy = by + 3; fy < by + bh - 3; fy += 6.2) {
          if (rand() < 0.09) continue;
          const shirt = fanColors[Math.floor(rand() * fanColors.length)];
          const skin = skinColors[Math.floor(rand() * skinColors.length)];
          ctx.fillStyle = shirt;
          ctx.fillRect(colX - 2, fy - 2, 4.2, 4.2);
          ctx.fillStyle = skin;
          ctx.beginPath();
          ctx.arc(colX + (side === 'left' ? 1.5 : -1.5), fy, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Borda/mureta separando arquibancada da pista
  ctx.fillStyle = '#b9b6ad';
  ctx.fillRect(0, northBottomY, ox * 2 + pw, 3);
  ctx.fillRect(leftRightX, oy - 2 * ppm, 3, ph + 4 * ppm);
  ctx.fillRect(rightLeftX - 3, oy - 2 * ppm, 3, ph + 4 * ppm);
}

function drawBakedAdBoards(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  pw: number,
  turfPadX: number,
  turfPadTop: number,
  ppm: number,
): void {
  const boards = [
    { bg: '#1e3a8a', fg: '#ffffff', text: 'FUTBOLAZO' },
    { bg: '#b91c1c', fg: '#ffffff', text: 'SERIE D BRASIL' },
    { bg: '#0f766e', fg: '#fef08a', text: 'GUARANA SUL' },
    { bg: '#1f2937', fg: '#38bdf8', text: 'BANCO REAL' },
    { bg: '#ca8a04', fg: '#111827', text: 'CHUTEIRA 10' },
  ];

  const boardY = oy - turfPadTop - 1.15 * ppm;
  const boardH = 1.15 * ppm;
  const boardW = 10.5 * ppm;
  const startX = ox - turfPadX;
  const endX = ox + pw + turfPadX;

  ctx.save();
  ctx.font = `800 ${Math.round(boardH * 0.62)}px "Barlow Condensed", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let idx = 0;
  for (let x = startX; x < endX; x += boardW) {
    const w = Math.min(boardW, endX - x);
    const b = boards[idx % boards.length];
    idx++;

    // Fundo + brilho superior glossy estilo placa 2010
    ctx.fillStyle = b.bg;
    ctx.fillRect(x, boardY, w - 1.5, boardH);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(x, boardY, w - 1.5, boardH * 0.35);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, boardY, w - 1.5, boardH);

    if (w > 40) {
      ctx.fillStyle = b.fg;
      ctx.fillText(b.text, x + w / 2, boardY + boardH * 0.56);
    }
  }
  ctx.restore();
}

function drawTechnicalBenches(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  ppm: number,
): void {
  const benchPositionsY = [PITCH.centerY - 12, PITCH.centerY + 12];

  ctx.save();
  for (let i = 0; i < benchPositionsY.length; i++) {
    const by = oy + benchPositionsY[i] * ppm;
    const areaX = ox - 4.8 * ppm;
    const areaW = 3.8 * ppm;
    const areaH = 9.2 * ppm;

    // Área técnica tracejada branca
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(areaX, by - areaH / 2, areaW, areaH);
    ctx.setLineDash([]);

    // Cobertura do banco de reservas (translúcido azulado/prata)
    const roofX = ox - 5.1 * ppm;
    const roofW = 1.6 * ppm;
    const roofH = 6.2 * ppm;
    ctx.fillStyle = 'rgba(180, 198, 224, 0.78)';
    ctx.fillRect(roofX, by - roofH / 2, roofW, roofH);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(roofX, by - roofH / 2, roofW, roofH);

    // Técnico na área técnica
    const coachSprite = getCharacterSprite(
      i === 0 ? KIT_COACH_HOME : KIT_COACH_AWAY,
      'E',
      'idle',
      0,
    );
    const drawW = 1.55 * ppm;
    const drawH = 1.8 * ppm;
    ctx.drawImage(
      coachSprite,
      ox - 2.4 * ppm - drawW / 2,
      by - drawH * 0.7,
      drawW,
      drawH,
    );
  }
  ctx.restore();
}

function drawSidelinePhotographers(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  ppm: number,
): void {
  // Pequenos fotógrafos/gandulas atrás da linha de fundo norte (esquerda e direita do gol)
  const xs = [11, 13.5, 16.5, 20, 48, 51.5, 54.5, 57];
  const vestColors = ['#d97706', '#2563eb', '#475569', '#16a34a'];

  xs.forEach((mx, i) => {
    const px = ox + mx * ppm;
    const py = oy - 4.7 * ppm;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(px + 2, py + 3, 4.5, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = vestColors[i % vestColors.length];
    ctx.beginPath();
    ctx.arc(px, py, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#e6b88a';
    ctx.beginPath();
    ctx.arc(px, py - 1.2, 2.3, 0, Math.PI * 2);
    ctx.fill();

    // Câmera escura apontada para o campo
    ctx.fillStyle = '#111827';
    ctx.fillRect(px - 1.5, py + 2.5, 3, 3.2);
  });
}

export function renderArena(
  ctx: CanvasRenderingContext2D,
  viewportWidth: number,
  viewportHeight: number,
  state: ArenaRenderState,
): void {
  const { camera } = state;
  const ppm = camera.pixelsPerMeter;

  let shakeX = 0;
  let shakeY = 0;
  if (camera.shakeTime > 0) {
    const mag = camera.shakeIntensity * Math.min(1, camera.shakeTime * 5);
    shakeX = (Math.random() * 2 - 1) * mag;
    shakeY = (Math.random() * 2 - 1) * mag;
  }

  ctx.save();
  ctx.fillStyle = '#e5e2d9';
  ctx.fillRect(0, 0, viewportWidth, viewportHeight);

  // Transformação Mundo -> Tela (HD nítido 1:1)
  ctx.translate(viewportWidth / 2 + shakeX, viewportHeight / 2 + shakeY);
  ctx.scale(ppm, ppm);
  ctx.translate(-camera.x, -camera.y);

  // 1. Estádio + Gramado Xadrez pré-renderizado
  const stadiumImg = ensureBakedStadium();
  ctx.drawImage(
    stadiumImg,
    -EXTRA_LEFT,
    -EXTRA_TOP,
    PITCH.width + EXTRA_LEFT + EXTRA_RIGHT,
    PITCH.height + EXTRA_TOP + EXTRA_BOTTOM,
  );

  // 2. Bandeirinhas de escanteio vermelhas (como no print 5!)
  drawCornerFlags(ctx, state.time);

  // 3. Prévia discreta de curva/mira quando mirando/carregando chute
  drawAimPreview(ctx, state);

  // 4. Fundo da rede dos gols (com sombra diagonal realista no gramado!)
  drawGoalShadowAndNet(ctx, PITCH.topGoal, state.netRippleTop, state.time);
  drawGoalShadowAndNet(ctx, PITCH.bottomGoal, state.netRippleBottom, state.time);

  // 5. Indicador diegético da bola no chão (halo/estrela sutil estilo NSS 5!)
  drawBallGroundHalo(ctx, state.ball);

  // 6. Seta verde direcional nos pés do jogador (assinatura visual do NSS 5!)
  drawPlayerGreenArrow(ctx, state.player, state.aimWorld);

  // 7. Entidades ordenadas por profundidade Y (3/4 top-down)
  type DrawItem = { sortY: number; draw: () => void };
  const items: DrawItem[] = [];

  for (const dummy of state.wall) {
    items.push({
      sortY: dummy.y,
      draw: () => drawWallDummy(ctx, dummy),
    });
  }

  items.push({
    sortY: state.goalkeeper.y,
    draw: () => drawGoalkeeper(ctx, state.goalkeeper, state.time),
  });

  items.push({
    sortY: state.player.y,
    draw: () => drawPlayer(ctx, state.player),
  });

  items.push({
    sortY: state.ball.y + 0.12,
    draw: () => {
      drawBallTrail(ctx, state.ball);
      drawBall(ctx, state.ball);
    },
  });

  items.sort((a, b) => a.sortY - b.sortY);
  for (const item of items) {
    item.draw();
  }

  // 8. Barra fina flutuando acima da cabeça do atleta (Stamina + Força do chute)
  drawPlayerOverheadBars(ctx, state.player);

  // 9. Traves e travessão em primeiro plano
  drawGoalFrontFrame(ctx, PITCH.topGoal);
  drawGoalFrontFrame(ctx, PITCH.bottomGoal);

  // 10. Partículas sutis
  drawParticles(ctx, state.particles);

  ctx.restore();

  // 11. Minimapa / Radar verde translúcido na lateral esquerda central (como nos prints 3, 4 e 5!)
  drawMinimapRadar(ctx, viewportHeight, state);

  // 12. Banner central de evento (GOLAÇO!, NA TRAVE!, DEFENDEU!)
  if (state.callout && state.callout.timer > 0) {
    drawSportsCallout(ctx, viewportWidth, viewportHeight, state.callout);
  }
}

function drawCornerFlags(ctx: CanvasRenderingContext2D, time: number): void {
  const wave = Math.sin(time * 7) * 0.12;
  const corners = [
    { x: 0, y: 0 },
    { x: PITCH.width, y: 0 },
    { x: 0, y: PITCH.height },
    { x: PITCH.width, y: PITCH.height },
  ];

  for (const c of corners) {
    // Sombra
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(c.x + 0.65, c.y + 0.35);
    ctx.stroke();

    // Haste
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(c.x, c.y - 0.95);
    ctx.stroke();

    // Bandeirinha vermelha
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - 0.95);
    ctx.lineTo(c.x + 0.55, c.y - 0.78 + wave);
    ctx.lineTo(c.x, c.y - 0.58);
    ctx.closePath();
    ctx.fill();
  }
}

function drawGoalShadowAndNet(
  ctx: CanvasRenderingContext2D,
  goal: GoalBounds,
  ripple: number,
  time: number,
): void {
  const w = goal.rightX - goal.leftX;
  const depth = Math.abs(goal.backY - goal.lineY);
  const topY = Math.min(goal.lineY, goal.backY);
  const wave = ripple > 0.02 ? Math.sin(time * 28) * ripple * 0.25 : 0;

  ctx.save();

  // Sombra diagonal realista do gol projetada no gramado (para direita-baixo, como no print 5!)
  if (goal.side === 'top') {
    ctx.fillStyle = 'rgba(15, 32, 8, 0.28)';
    ctx.beginPath();
    ctx.moveTo(goal.leftX, goal.lineY);
    ctx.lineTo(goal.leftX + 1.15, goal.lineY - 1.35);
    ctx.lineTo(goal.rightX + 1.15, goal.lineY - 1.35);
    ctx.lineTo(goal.rightX, goal.lineY);
    ctx.closePath();
    ctx.fill();

    // Sombra dos postes para a direita
    ctx.strokeStyle = 'rgba(15, 32, 8, 0.34)';
    ctx.lineWidth = 0.18;
    ctx.beginPath();
    ctx.moveTo(goal.rightX, goal.lineY);
    ctx.lineTo(goal.rightX + 1.25, goal.lineY - 1.4);
    ctx.moveTo(goal.rightX, goal.backY);
    ctx.lineTo(goal.rightX + 1.25, goal.backY - 0.4);
    ctx.stroke();
  }

  // Sombra interna leve da rede
  ctx.fillStyle = 'rgba(18, 28, 14, 0.2)';
  ctx.fillRect(goal.leftX, topY, w, depth);

  // Malha fina retangular branca da rede
  ctx.strokeStyle = 'rgba(245, 248, 242, 0.62)';
  ctx.lineWidth = 0.05;

  const cols = 16;
  for (let i = 1; i < cols; i++) {
    const x = goal.leftX + (w * i) / cols;
    ctx.beginPath();
    ctx.moveTo(x, topY + wave * 0.5);
    ctx.lineTo(x, topY + depth);
    ctx.stroke();
  }

  const rows = 5;
  for (let j = 1; j < rows; j++) {
    const y = topY + (depth * j) / rows + wave * (1 - j / rows);
    ctx.beginPath();
    ctx.moveTo(goal.leftX, y);
    ctx.lineTo(goal.rightX, y);
    ctx.stroke();
  }

  ctx.restore();
}

function drawGoalFrontFrame(ctx: CanvasRenderingContext2D, goal: GoalBounds): void {
  const barLift = goal.side === 'top' ? 0.55 : -0.55;

  ctx.save();
  // Base traseira escura da rede
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.11;
  ctx.beginPath();
  ctx.moveTo(goal.leftX, goal.lineY);
  ctx.lineTo(goal.leftX, goal.backY);
  ctx.lineTo(goal.rightX, goal.backY);
  ctx.lineTo(goal.rightX, goal.lineY);
  ctx.stroke();

  // Traves e travessão brancos com contorno nítido
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(goal.leftX, goal.lineY);
  ctx.lineTo(goal.leftX, goal.lineY - barLift);
  ctx.lineTo(goal.rightX, goal.lineY - barLift);
  ctx.lineTo(goal.rightX, goal.lineY);
  ctx.stroke();

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 0.13;
  ctx.beginPath();
  ctx.moveTo(goal.leftX, goal.lineY);
  ctx.lineTo(goal.leftX, goal.lineY - barLift);
  ctx.lineTo(goal.rightX, goal.lineY - barLift);
  ctx.lineTo(goal.rightX, goal.lineY);
  ctx.stroke();
  ctx.restore();
}

function drawAimPreview(ctx: CanvasRenderingContext2D, state: ArenaRenderState): void {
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
    player.isCharging ? 20 : 12,
    0.032,
  );

  ctx.save();
  path.forEach((pt, idx) => {
    const alpha = (1 - idx / path.length) * (player.isCharging ? 0.78 : 0.35);
    const radius = Math.max(0.08, 0.16 - idx * 0.004);
    ctx.fillStyle = player.isCharging
      ? `rgba(255, 224, 51, ${alpha})`
      : `rgba(255, 255, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y - pt.z * 0.35, radius, 0, Math.PI * 2);
    ctx.fill();
  });

  // Retícula sutil na posição do cursor
  ctx.strokeStyle = player.isCharging
    ? 'rgba(255, 224, 51, 0.85)'
    : 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  ctx.arc(aimWorld.x, aimWorld.y, 0.52, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawPlayerGreenArrow(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  aimWorld: Vec2,
): void {
  const aimAngle = Math.atan2(aimWorld.y - player.y, aimWorld.x - player.x);

  ctx.save();
  ctx.translate(player.x, player.y + 0.1);
  ctx.rotate(aimAngle);

  // Seta verde vibrante com contorno escuro (igual aos prints 3, 4 e 5 do NSS 5!)
  ctx.beginPath();
  ctx.moveTo(1.75, 0);
  ctx.lineTo(0.85, -0.62);
  ctx.lineTo(0.85, -0.26);
  ctx.lineTo(0.15, -0.26);
  ctx.lineTo(0.15, 0.26);
  ctx.lineTo(0.85, 0.26);
  ctx.lineTo(0.85, 0.62);
  ctx.closePath();

  ctx.fillStyle = '#25e61e';
  ctx.fill();
  ctx.strokeStyle = '#0c290b';
  ctx.lineWidth = 0.11;
  ctx.stroke();
  ctx.restore();
}

function drawPlayerOverheadBars(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
): void {
  const barW = 2.4;
  const barH = 0.34;
  const bx = player.x - barW / 2;
  const by = player.y - 2.35;

  // Barra de Stamina fina acima da cabeça (fundo preto + preenchimento verde vivo, igual prints 3-5!)
  ctx.fillStyle = '#090d0a';
  ctx.fillRect(bx - 0.08, by - 0.08, barW + 0.16, barH + 0.16);

  const staminaRatio = Math.max(0, Math.min(1, player.stamina / 100));
  ctx.fillStyle =
    staminaRatio > 0.5 ? '#25e61e' : staminaRatio > 0.25 ? '#facc15' : '#ef4444';
  ctx.fillRect(bx, by, barW * staminaRatio, barH);

  // Barra de força logo abaixo quando segurando o chute
  if (player.isCharging) {
    const ratio = Math.min(1, player.chargeTime / PLAYER_CONSTANTS.MAX_CHARGE_TIME);
    const pby = by + barH + 0.18;
    ctx.fillStyle = '#090d0a';
    ctx.fillRect(bx - 0.08, pby - 0.08, barW + 0.16, barH + 0.16);
    ctx.fillStyle = ratio < 0.55 ? '#fde047' : ratio < 0.85 ? '#fb923c' : '#ef4444';
    ctx.fillRect(bx, pby, barW * ratio, barH);
  }
}

function drawCastShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  ctx.fillStyle = 'rgba(12, 24, 6, 0.32)';
  ctx.beginPath();
  ctx.ellipse(x + 0.28, y + 0.22, rx, ry, 0.25, 0, Math.PI * 2);
  ctx.fill();
}

function drawWallDummy(ctx: CanvasRenderingContext2D, dummy: WallDummy): void {
  drawCastShadow(ctx, dummy.x, dummy.y, 0.55, 0.32);
  const sprite = getCharacterSprite(KIT_WALL_DEFENDER, 'S', 'idle', 0);
  const drawW = 1.65;
  const drawH = 1.92;
  ctx.drawImage(sprite, dummy.x - drawW / 2, dummy.y - drawH * 0.78, drawW, drawH);
}

function drawGoalkeeper(
  ctx: CanvasRenderingContext2D,
  gk: GoalkeeperState,
  time: number,
): void {
  if (gk.diving) {
    drawCastShadow(ctx, gk.x, gk.y, 1.15, 0.38);
    const diveSprite = getGoalkeeperDiveSprite(KIT_GOALKEEPER, gk.diveDirX);
    const drawW = 2.4;
    const drawH = 1.2;
    ctx.drawImage(diveSprite, gk.x - drawW / 2, gk.y - drawH * 0.62, drawW, drawH);
  } else {
    drawCastShadow(ctx, gk.x, gk.y, 0.55, 0.34);
    const moving = Math.hypot(gk.vx, gk.vy) > 0.6;
    const action = moving ? 'run' : 'gk_ready';
    const frame = moving ? Math.floor(time * 10) % 6 : 0;
    const dir = moving ? (gk.vx > 0 ? 'SE' : 'SW') : 'S';
    const sprite = getCharacterSprite(KIT_GOALKEEPER, dir, action, frame);
    const drawW = 1.7;
    const drawH = 1.98;
    ctx.drawImage(sprite, gk.x - drawW / 2, gk.y - drawH * 0.78, drawW, drawH);
  }
}

function drawPlayer(ctx: CanvasRenderingContext2D, player: PlayerState): void {
  drawCastShadow(ctx, player.x, player.y, 0.56, 0.34);

  const speed = Math.hypot(player.vx, player.vy);
  const dir8 = angleToDir8(player.facing);
  const { action, frame } = resolvePlayerAnim(
    speed,
    player.stridePhase,
    player.kickAnimTimer,
  );

  const sprite = getCharacterSprite(KIT_PLAYER_TRAINING, dir8, action, frame);
  const drawW = 1.72;
  const drawH = 2.0;
  ctx.drawImage(sprite, player.x - drawW / 2, player.y - drawH * 0.78, drawW, drawH);
}

function drawBallGroundHalo(ctx: CanvasRenderingContext2D, ball: BallState): void {
  // Estrela / halo sutil sob a bola no gramado (igual aos prints 4 e 5 do NSS 5!)
  const rOuter = 0.72 + Math.min(0.4, ball.z * 0.08);
  const rInner = rOuter * 0.42;

  ctx.save();
  ctx.translate(ball.x, ball.y);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBallTrail(ctx: CanvasRenderingContext2D, ball: BallState): void {
  if (ball.trail.length < 2) return;
  const hasStrongSpin = Math.abs(ball.spin) > 0.22;

  ctx.save();
  for (let i = 1; i < ball.trail.length; i++) {
    const prev = ball.trail[i - 1];
    const curr = ball.trail[i];
    const progress = i / ball.trail.length;
    const alpha = progress * 0.42;

    ctx.strokeStyle = hasStrongSpin
      ? `rgba(255, 226, 74, ${alpha})`
      : `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = Math.max(0.05, progress * 0.22);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y - prev.z * 0.42);
    ctx.lineTo(curr.x, curr.y - curr.z * 0.42);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBall(ctx: CanvasRenderingContext2D, ball: BallState): void {
  const baseRadius = 0.3;
  const heightScale = 1 + Math.min(0.55, ball.z * 0.12);
  const drawRadius = baseRadius * heightScale;
  const liftY = ball.z * 0.42;

  ctx.save();
  // Sombra no gramado
  const shadowScale = Math.max(0.42, 1 - ball.z * 0.08);
  const shadowAlpha = Math.max(0.14, 0.36 - ball.z * 0.04);
  ctx.fillStyle = `rgba(10, 22, 6, ${shadowAlpha})`;
  ctx.beginPath();
  ctx.ellipse(
    ball.x + 0.14 + ball.z * 0.16,
    ball.y + 0.14 + ball.z * 0.1,
    baseRadius * shadowScale * 1.1,
    baseRadius * shadowScale * 0.78,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Bola clássica branca com gomos pretos girando
  ctx.translate(ball.x, ball.y - liftY);
  ctx.rotate(ball.rotation);

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0, 0, drawRadius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(drawRadius * 0.34, -drawRadius * 0.1, drawRadius * 0.28, 0, Math.PI * 2);
  ctx.arc(-drawRadius * 0.32, drawRadius * 0.25, drawRadius * 0.22, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  ctx.arc(0, 0, drawRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawMinimapRadar(
  ctx: CanvasRenderingContext2D,
  viewportHeight: number,
  state: ArenaRenderState,
): void {
  const mapW = 72;
  const mapH = 110;
  const x0 = 14;
  const y0 = Math.round(viewportHeight * 0.44);

  ctx.save();
  // Retângulo verde translúcido (igual aos prints 3, 4 e 5!)
  ctx.fillStyle = 'rgba(128, 224, 118, 0.52)';
  ctx.fillRect(x0, y0, mapW, mapH);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x0, y0, mapW, mapH);

  // Meio-campo, círculo central e áreas no minimapa
  ctx.beginPath();
  ctx.moveTo(x0, y0 + mapH / 2);
  ctx.lineTo(x0 + mapW, y0 + mapH / 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x0 + mapW / 2, y0 + mapH / 2, 10, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeRect(x0 + mapW * 0.22, y0, mapW * 0.56, 17);
  ctx.strokeRect(x0 + mapW * 0.22, y0 + mapH - 17, mapW * 0.56, 17);

  const toMapX = (wx: number) =>
    x0 + Math.max(0, Math.min(1, wx / PITCH.width)) * mapW;
  const toMapY = (wy: number) =>
    y0 + Math.max(0, Math.min(1, wy / PITCH.height)) * mapH;

  // Barreira
  ctx.fillStyle = '#dc2626';
  for (const d of state.wall) {
    ctx.beginPath();
    ctx.arc(toMapX(d.x), toMapY(d.y), 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Goleiro
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.arc(toMapX(state.goalkeeper.x), toMapY(state.goalkeeper.y), 2.8, 0, Math.PI * 2);
  ctx.fill();

  // Jogador (destaque azul-escuro com borda amarela)
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(toMapX(state.player.x), toMapY(state.player.y), 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Bola
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(toMapX(state.ball.x), toMapY(state.ball.y), 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.restore();
}

function drawSportsCallout(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  callout: FloatingCallout,
): void {
  const progress = 1 - callout.timer / callout.maxTimer;
  const alpha =
    progress < 0.14 ? progress / 0.14 : progress > 0.78 ? (1 - progress) / 0.22 : 1;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

  // Faixa horizontal translúcida estilo transmissão do NSS 5 (print 2)
  const bandY = Math.round(height * 0.24);
  const grad = ctx.createLinearGradient(0, bandY - 40, 0, bandY + 46);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.0)');
  grad.addColorStop(0.25, 'rgba(240, 246, 240, 0.82)');
  grad.addColorStop(0.75, 'rgba(218, 226, 218, 0.82)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, bandY - 40, width, 86);

  ctx.font = 'italic 900 40px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.lineWidth = 5;
  ctx.strokeStyle = '#102412';
  ctx.strokeText(callout.text, width / 2, bandY - 4);
  ctx.fillStyle = callout.color;
  ctx.fillText(callout.text, width / 2, bandY - 4);

  if (callout.subtext) {
    ctx.font = '700 16px "Barlow Condensed", Arial, sans-serif';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeText(callout.subtext, width / 2, bandY + 26);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(callout.subtext, width / 2, bandY + 26);
  }

  ctx.restore();
}
