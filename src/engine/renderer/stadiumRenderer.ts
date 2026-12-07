import { PITCH } from '@/engine/match/pitch';
import {
  getCharacterSprite,
  KIT_COACH_AWAY,
  KIT_COACH_HOME,
} from '@/engine/renderer/characterSprites';
import {
  getAtlasAthleteSlice,
  onAthleteAtlasReady,
} from '@/engine/renderer/spriteAtlas';
import { PROJECTION_25D } from '@/engine/renderer/goalRenderer';

/**
 * Configuração geométrica e de resolução do Estádio HD do Futbolazo.
 * - BAKED_PPM = 24 garante 4x mais densidade de pixels que a v0.3.0 (12 px/m),
 *   mantendo fibras de grama, cal, concreto e arquibancadas nítidos em 1080p/2K.
 */
export const STADIUM_LAYOUT = {
  BAKED_PPM: 24,
  EXTRA_LEFT: 16,
  EXTRA_RIGHT: 16,
  EXTRA_TOP: 16,
  EXTRA_BOTTOM: 16,
  TURF_PAD_X: 5.8,
  TURF_PAD_TOP: 5.2,
  TURF_PAD_BOTTOM: 5.2,
  AD_BOARD_OFFSET: 1.45,
  AD_BOARD_HEIGHT: 1.35,
  STAND_OFFSET_Y: 8.8,
  STAND_OFFSET_X: 8.8,
  BENCH_Y_OFFSETS: [-12, 12] as const,
} as const;

export interface StadiumDimensions {
  widthPx: number;
  heightPx: number;
  worldWidth: number;
  worldHeight: number;
  originX: number;
  originY: number;
}

export function computeStadiumDimensions(): StadiumDimensions {
  const ppm = STADIUM_LAYOUT.BAKED_PPM;
  const worldWidth = PITCH.width + STADIUM_LAYOUT.EXTRA_LEFT + STADIUM_LAYOUT.EXTRA_RIGHT;
  const worldHeight = PITCH.height + STADIUM_LAYOUT.EXTRA_TOP + STADIUM_LAYOUT.EXTRA_BOTTOM;
  return {
    widthPx: Math.ceil(worldWidth * ppm),
    heightPx: Math.ceil(worldHeight * ppm),
    worldWidth,
    worldHeight,
    originX: STADIUM_LAYOUT.EXTRA_LEFT * ppm,
    originY: STADIUM_LAYOUT.EXTRA_TOP * ppm,
  };
}

function createRng(seedInit: number): () => number {
  let seed = seedInit;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

let bakedStadiumCanvas: HTMLCanvasElement | null = null;
let atlasHookRegistered = false;

/**
 * Tile 256x256 sem emenda de micro-fibras de grama (ruído granular + lâminas finas).
 */
function createGrassGrainTile(): HTMLCanvasElement {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  const rand = createRng(7129);

  const img = g.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const grain = (rand() - 0.5) * 46;
    const base = 128 + grain;
    d[i] = Math.max(0, Math.min(255, base * 0.9));
    d[i + 1] = Math.max(0, Math.min(255, base * 1.1));
    d[i + 2] = Math.max(0, Math.min(255, base * 0.72));
    d[i + 3] = 34;
  }
  g.putImageData(img, 0, 0);

  // Micro-lâminas de grama em múltiplas direções sutis
  for (let i = 0; i < 1900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 2.0 + rand() * 3.5;
    const tilt = (rand() - 0.5) * 2.4;
    g.strokeStyle =
      rand() > 0.46 ? 'rgba(225, 255, 165, 0.11)' : 'rgba(18, 56, 8, 0.12)';
    g.lineWidth = 0.85;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + tilt, y - len);
    g.stroke();
  }

  return c;
}

/**
 * Tile 256x256 sem emenda de concreto texturizado da pista ao redor do gramado.
 */
function createConcreteGrainTile(): HTMLCanvasElement {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  const rand = createRng(3319);

  const img = g.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * 32;
    const v = 148 + n;
    d[i] = Math.max(0, Math.min(255, v));
    d[i + 1] = Math.max(0, Math.min(255, v * 0.97));
    d[i + 2] = Math.max(0, Math.min(255, v * 0.92));
    d[i + 3] = 28;
  }
  g.putImageData(img, 0, 0);

  // Pequenas manchas minerais sutis
  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.5 + rand() * 4;
    g.fillStyle = rand() > 0.5 ? 'rgba(255, 252, 244, 0.06)' : 'rgba(72, 64, 54, 0.06)';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  return c;
}

function drawConcreteApron(
  ctx: CanvasRenderingContext2D,
  totalW: number,
  totalH: number,
  ox: number,
  oy: number,
  pw: number,
  ph: number,
  ppm: number,
): void {
  // Base de concreto quente ensolarado
  ctx.fillStyle = '#cfc7bc';
  ctx.fillRect(0, 0, totalW, totalH);

  // Textura granular de concreto
  const concretePattern = ctx.createPattern(createConcreteGrainTile(), 'repeat');
  if (concretePattern) {
    ctx.fillStyle = concretePattern;
    ctx.fillRect(0, 0, totalW, totalH);
  }

  // Juntas de dilatação em placas retangulares (estilo estádio real da referência)
  ctx.save();
  ctx.strokeStyle = 'rgba(76, 68, 58, 0.16)';
  ctx.lineWidth = 1.1;
  const slabSize = 4.2 * ppm;
  for (let x = ox % slabSize; x < totalW; x += slabSize) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, totalH);
    ctx.stroke();
  }
  for (let y = oy % slabSize; y < totalH; y += slabSize) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(totalW, y);
    ctx.stroke();
  }

  // Faixa de meio-fio fino em volta do gramado
  const padX = STADIUM_LAYOUT.TURF_PAD_X * ppm;
  const padTop = STADIUM_LAYOUT.TURF_PAD_TOP * ppm;
  const padBottom = STADIUM_LAYOUT.TURF_PAD_BOTTOM * ppm;

  ctx.strokeStyle = 'rgba(70, 64, 56, 0.35)';
  ctx.lineWidth = 2.2;
  ctx.strokeRect(
    ox - padX - 1,
    oy - padTop - 1,
    pw + padX * 2 + 2,
    ph + padTop + padBottom + 2,
  );
  ctx.restore();
}

function drawWearZone(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  intensity: number,
  rand: () => number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);

  // Halo suave de grama rala/terra
  const grad = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
  grad.addColorStop(0, `rgba(134, 108, 52, ${intensity})`);
  grad.addColorStop(0.5, `rgba(126, 104, 46, ${intensity * 0.52})`);
  grad.addColorStop(1, 'rgba(126, 104, 46, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();

  // Granulação orgânica de terra/chuteira dentro da área desgastada
  const specks = Math.round(rx * 1.4);
  for (let i = 0; i < specks; i++) {
    const a = rand() * Math.PI * 2;
    const dist = Math.sqrt(rand()) * rx * 0.78;
    const sx = Math.cos(a) * dist;
    const sy = Math.sin(a) * dist;
    const sr = 1 + rand() * 2.4;
    ctx.fillStyle =
      rand() > 0.45
        ? `rgba(116, 90, 42, ${intensity * 0.55})`
        : `rgba(164, 138, 76, ${intensity * 0.35})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawDetailedTurf(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  pw: number,
  ph: number,
  ppm: number,
): void {
  const padX = STADIUM_LAYOUT.TURF_PAD_X * ppm;
  const padTop = STADIUM_LAYOUT.TURF_PAD_TOP * ppm;
  const padBottom = STADIUM_LAYOUT.TURF_PAD_BOTTOM * ppm;

  const turfX = ox - padX;
  const turfY = oy - padTop;
  const turfW = pw + padX * 2;
  const turfH = ph + padTop + padBottom;

  ctx.save();
  ctx.beginPath();
  ctx.rect(turfX, turfY, turfW, turfH);
  ctx.clip();

  // Base de gramado verde vibrante ensolarado
  ctx.fillStyle = '#4c9514';
  ctx.fillRect(turfX, turfY, turfW, turfH);

  // Corte xadrez natural (12 colunas x 18 linhas — brilho sutil de corte alternado)
  const cols = 12;
  const rows = 18;
  const cellW = pw / cols;
  const cellH = ph / rows;

  for (let r = -1; r <= rows; r++) {
    for (let c = -1; c <= cols; c++) {
      const rx = ox + c * cellW;
      const ry = oy + r * cellH;
      const rowEven = ((r % 2) + 2) % 2 === 0;
      const colEven = ((c % 2) + 2) % 2 === 0;

      if (rowEven && colEven) ctx.fillStyle = '#5ba91a';
      else if (rowEven && !colEven) ctx.fillStyle = '#539e16';
      else if (!rowEven && colEven) ctx.fillStyle = '#4b9313';
      else ctx.fillStyle = '#448a10';

      ctx.fillRect(rx, ry, cellW + 0.6, cellH + 0.6);
    }
  }

  // Sobreposição da textura HD de micro-fibras de grama
  const grassPattern = ctx.createPattern(createGrassGrainTile(), 'repeat');
  if (grassPattern) {
    ctx.fillStyle = grassPattern;
    ctx.fillRect(turfX, turfY, turfW, turfH);
  }

  // Variação sutil de luminosidade solar (canto superior-esquerdo mais iluminado, inferior-direito mais rico)
  const sunGrad = ctx.createLinearGradient(turfX, turfY, turfX + turfW, turfY + turfH);
  sunGrad.addColorStop(0, 'rgba(255, 248, 196, 0.06)');
  sunGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
  sunGrad.addColorStop(1, 'rgba(12, 34, 6, 0.07)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(turfX, turfY, turfW, turfH);

  // Desgaste orgânico nas zonas reais de maior tráfego
  const rand = createRng(7741);
  const cx = ox + pw / 2;

  // Pequena área e frente dos gols (Norte e Sul)
  drawWearZone(ctx, cx, oy + 1.5 * ppm, 3.8 * ppm, 1.8 * ppm, 0.28, rand);
  drawWearZone(ctx, cx, oy + ph - 1.5 * ppm, 3.8 * ppm, 1.8 * ppm, 0.28, rand);

  // Marcas do pênalti (Norte e Sul)
  drawWearZone(ctx, cx, oy + PITCH.penaltySpotDistance * ppm, 1.45 * ppm, 1.2 * ppm, 0.24, rand);
  drawWearZone(
    ctx,
    cx,
    oy + (PITCH.height - PITCH.penaltySpotDistance) * ppm,
    1.45 * ppm,
    1.2 * ppm,
    0.24,
    rand,
  );

  // Centro do campo
  drawWearZone(ctx, cx, oy + ph / 2, 2.2 * ppm, 1.8 * ppm, 0.14, rand);

  // Pequenas marcas orgânicas de jogo/chuteiras pelo gramado
  for (let i = 0; i < 34; i++) {
    const sx = ox + (3 + rand() * (PITCH.width - 6)) * ppm;
    const sy = oy + (3 + rand() * (PITCH.height - 6)) * ppm;
    const rw = (0.65 + rand() * 1.25) * ppm;
    const rh = (0.35 + rand() * 0.65) * ppm;
    drawWearZone(ctx, sx, sy, rw, rh, 0.08 + rand() * 0.09, rand);
  }

  // Marca d'água sutil na grama atrás das linhas de fundo Norte e Sul
  ctx.font = `900 ${Math.round(2.1 * ppm)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.075)';
  ctx.fillText('★ FUTBOLAZO', ox + 17 * ppm, oy - 2.6 * ppm);
  ctx.fillText('★ FUTBOLAZO', ox + (PITCH.width - 17) * ppm, oy - 2.6 * ppm);
  ctx.fillText('★ FUTBOLAZO', ox + 17 * ppm, oy + ph + 2.6 * ppm);
  ctx.fillText('★ FUTBOLAZO', ox + (PITCH.width - 17) * ppm, oy + ph + 2.6 * ppm);

  // Borda interna sutil de sombra onde o gramado encontra o meio-fio
  ctx.strokeStyle = 'rgba(12, 32, 6, 0.22)';
  ctx.lineWidth = 3;
  ctx.strokeRect(turfX + 1.5, turfY + 1.5, turfW - 3, turfH - 3);

  ctx.restore();
}

function drawChalkLines(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  pw: number,
  ph: number,
  ppm: number,
): void {
  const cx = ox + pw / 2;
  const paW = PITCH.penaltyAreaWidth * ppm;
  const paD = PITCH.penaltyAreaDepth * ppm;
  const gaW = PITCH.goalAreaWidth * ppm;
  const gaD = PITCH.goalAreaDepth * ppm;
  const penDist = PITCH.penaltySpotDistance * ppm;
  const cr = 1.0 * ppm;

  const traceAllLines = () => {
    ctx.beginPath();
    // Perímetro
    ctx.rect(ox, oy, pw, ph);
    // Linha central
    ctx.moveTo(ox, oy + ph / 2);
    ctx.lineTo(ox + pw, oy + ph / 2);
    // Grandes e pequenas áreas (Norte e Sul)
    ctx.rect(cx - paW / 2, oy, paW, paD);
    ctx.rect(cx - gaW / 2, oy, gaW, gaD);
    ctx.rect(cx - paW / 2, oy + ph - paD, paW, paD);
    ctx.rect(cx - gaW / 2, oy + ph - gaD, gaW, gaD);
    ctx.stroke();

    // Círculo central
    ctx.beginPath();
    ctx.arc(cx, oy + ph / 2, PITCH.centerCircleRadius * ppm, 0, Math.PI * 2);
    ctx.stroke();

    // Meias-luas das grandes áreas
    ctx.beginPath();
    ctx.arc(cx, oy + penDist, PITCH.centerCircleRadius * ppm, 0.65, Math.PI - 0.65);
    ctx.stroke();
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
  };

  ctx.save();
  // Base de tinta/cal ligeiramente absorvida pela grama
  ctx.strokeStyle = 'rgba(244, 248, 240, 0.84)';
  ctx.lineWidth = Math.max(2.2, 0.135 * ppm);
  ctx.lineJoin = 'miter';
  traceAllLines();

  // Núcleo branco mais fino com leve textura tracejada sutil simulando cal sobre folhas de grama
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.56)';
  ctx.lineWidth = Math.max(1.2, 0.075 * ppm);
  ctx.setLineDash([0.32 * ppm, 0.18 * ppm]);
  traceAllLines();
  ctx.setLineDash([]);

  // Marcas centrais e de pênalti
  ctx.fillStyle = 'rgba(250, 252, 248, 0.92)';
  for (const [px, py, r] of [
    [cx, oy + ph / 2, 0.22 * ppm],
    [cx, oy + penDist, 0.21 * ppm],
    [cx, oy + ph - penDist, 0.21 * ppm],
  ]) {
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawBrazilianAdBoards(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  pw: number,
  ph: number,
  ppm: number,
): void {
  const boards = [
    {
      bg: '#facc15',
      bg2: '#eab308',
      ribbon: '#15803d',
      fg: '#0f172a',
      text: 'FUTBOLAZO',
    },
    {
      bg: '#15803d',
      bg2: '#166534',
      ribbon: '#dc2626',
      fg: '#ffffff',
      text: 'GUARANÁ SUL',
    },
    {
      bg: '#1d4ed8',
      bg2: '#1e3a8a',
      ribbon: '#facc15',
      fg: '#ffffff',
      text: 'SÉRIE D BRASIL',
    },
    {
      bg: '#0f172a',
      bg2: '#1e293b',
      ribbon: '#22c55e',
      fg: '#f8fafc',
      text: 'BANCO REAL',
    },
    {
      bg: '#b91c1c',
      bg2: '#991b1b',
      ribbon: '#facc15',
      fg: '#ffffff',
      text: 'CHUTEIRA 10',
    },
  ];

  const padX = STADIUM_LAYOUT.TURF_PAD_X * ppm;
  const boardH = STADIUM_LAYOUT.AD_BOARD_HEIGHT * ppm;
  const boardW = 14.2 * ppm;
  const gap = 1.6 * ppm;
  const startX = ox - padX + 1.5 * ppm;
  const endX = ox + pw + padX - 1.5 * ppm;

  const rowsY = [
    oy - (STADIUM_LAYOUT.TURF_PAD_TOP + STADIUM_LAYOUT.AD_BOARD_OFFSET) * ppm - boardH,
    oy + ph + (STADIUM_LAYOUT.TURF_PAD_BOTTOM + STADIUM_LAYOUT.AD_BOARD_OFFSET) * ppm,
  ];

  ctx.save();
  ctx.font = `italic 900 ${Math.round(boardH * 0.56)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  rowsY.forEach((boardY, rowIdx) => {
    let idx = rowIdx * 2;
    for (let x = startX; x < endX - 5 * ppm; x += boardW + gap) {
      const w = Math.min(boardW, endX - x);
      const b = boards[idx % boards.length];
      idx++;

      // Sombra projetada da placa no concreto (alinhada à direção solar dos gols!)
      const shDx = 0.45 * PROJECTION_25D.SUN_DX * ppm;
      const shDy = 0.45 * PROJECTION_25D.SUN_DY * ppm;
      ctx.fillStyle = 'rgba(20, 24, 22, 0.24)';
      ctx.fillRect(x + shDx, boardY + shDy, w, boardH);

      // Fundo com degradê limpo
      const grad = ctx.createLinearGradient(x, boardY, x + w, boardY + boardH);
      grad.addColorStop(0, b.bg);
      grad.addColorStop(1, b.bg2);
      ctx.fillStyle = grad;
      ctx.fillRect(x, boardY, w, boardH);

      // Faixa esportiva diagonal brasileira (identidade própria do Futbolazo)
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, boardY, w, boardH);
      ctx.clip();
      ctx.fillStyle = b.ribbon;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.72, boardY);
      ctx.lineTo(x + w * 0.88, boardY);
      ctx.lineTo(x + w * 0.78, boardY + boardH);
      ctx.lineTo(x + w * 0.62, boardY + boardH);
      ctx.closePath();
      ctx.fill();

      // Brilho superior metálico suave
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.fillRect(x, boardY, w, boardH * 0.28);
      ctx.restore();

      // Moldura metálica fina
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(x, boardY, w, boardH);

      if (w > 6 * ppm) {
        ctx.fillStyle = b.fg;
        ctx.fillText(b.text, x + w * 0.44, boardY + boardH * 0.54);
      }
    }
  });

  ctx.restore();
}

function drawDetailedDugouts(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  ppm: number,
): void {
  const benchPositionsY = STADIUM_LAYOUT.BENCH_Y_OFFSETS.map((off) => PITCH.centerY + off);
  const subJersey = ['#f4c41f', '#d62828'];

  ctx.save();
  benchPositionsY.forEach((worldY, i) => {
    const by = oy + worldY * ppm;
    const areaX = ox - 4.8 * ppm;
    const areaW = 3.7 * ppm;
    const areaH = 9.4 * ppm;

    // Área técnica tracejada branca sobre a margem do gramado
    ctx.strokeStyle = 'rgba(248, 250, 245, 0.82)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([0.45 * ppm, 0.32 * ppm]);
    ctx.strokeRect(areaX, by - areaH / 2, areaW, areaH);
    ctx.setLineDash([]);

    // Cobertura 3D de acrílico na pista de concreto à esquerda
    const roofX = ox - 7.9 * ppm;
    const roofW = 1.95 * ppm;
    const roofH = 7.4 * ppm;
    const roofY = by - roofH / 2;

    // Sombra projetada da cobertura de acrílico no concreto
    const shDx = 0.85 * PROJECTION_25D.SUN_DX * ppm;
    const shDy = 0.85 * PROJECTION_25D.SUN_DY * ppm;
    ctx.fillStyle = 'rgba(22, 26, 28, 0.26)';
    ctx.beginPath();
    ctx.roundRect(roofX + shDx, roofY + shDy, roofW, roofH, 0.25 * ppm);
    ctx.fill();

    // Base interna escura + assentos dos reservas
    ctx.fillStyle = '#334155';
    ctx.fillRect(roofX + 0.1 * ppm, roofY + 0.15 * ppm, roofW - 0.2 * ppm, roofH - 0.3 * ppm);

    // 5 jogadores reservas sentados sob o acrílico
    for (let s = 0; s < 5; s++) {
      const sy = roofY + (0.95 + s * 1.38) * ppm;
      const sx = roofX + 0.82 * ppm;
      // Assento
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(roofX + 0.22 * ppm, sy - 0.34 * ppm, 0.85 * ppm, 0.68 * ppm);
      // Ombros/camisa do reserva
      ctx.fillStyle = subJersey[i % subJersey.length];
      ctx.beginPath();
      ctx.ellipse(sx, sy, 0.28 * ppm, 0.36 * ppm, 0, 0, Math.PI * 2);
      ctx.fill();
      // Cabeça
      ctx.fillStyle = '#d9a476';
      ctx.beginPath();
      ctx.arc(sx + 0.08 * ppm, sy, 0.16 * ppm, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cobertura translúcida curvada de acrílico com brilho longitudinal
    const roofGrad = ctx.createLinearGradient(roofX, roofY, roofX + roofW, roofY);
    roofGrad.addColorStop(0, 'rgba(186, 206, 228, 0.72)');
    roofGrad.addColorStop(0.45, 'rgba(241, 248, 255, 0.62)');
    roofGrad.addColorStop(0.7, 'rgba(255, 255, 255, 0.80)');
    roofGrad.addColorStop(1, 'rgba(148, 168, 192, 0.72)');
    ctx.fillStyle = roofGrad;
    ctx.beginPath();
    ctx.roundRect(roofX, roofY, roofW, roofH, 0.28 * ppm);
    ctx.fill();

    // Nervuras metálicas transversais da estrutura
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(roofX, roofY, roofW, roofH, 0.28 * ppm);
    ctx.stroke();

    for (let rib = 1; rib <= 3; rib++) {
      const ry = roofY + (roofH * rib) / 4;
      ctx.beginPath();
      ctx.moveTo(roofX, ry);
      ctx.lineTo(roofX + roofW, ry);
      ctx.stroke();
    }

    // Técnico na área técnica (usa o atlas 3D→2D quando carregado)
    const coachKit = i === 0 ? KIT_COACH_HOME : KIT_COACH_AWAY;
    const coachSlice = getAtlasAthleteSlice(coachKit, 'E', 'idle', 0);
    if (coachSlice) {
      const drawW = 2.25 * ppm;
      const drawH = 2.62 * ppm;
      ctx.drawImage(
        coachSlice.image,
        coachSlice.sx,
        coachSlice.sy,
        coachSlice.sw,
        coachSlice.sh,
        ox - 2.35 * ppm - drawW / 2,
        by - drawH * 0.72,
        drawW,
        drawH,
      );
    } else {
      const coachSprite = getCharacterSprite(coachKit, 'E', 'idle', 0);
      const drawW = 1.55 * ppm;
      const drawH = 1.8 * ppm;
      ctx.drawImage(
        coachSprite,
        ox - 2.35 * ppm - drawW / 2,
        by - drawH * 0.72,
        drawW,
        drawH,
      );
    }
  });
  ctx.restore();
}

function drawDetailedPhotographers(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  ph: number,
  ppm: number,
): void {
  const spots = [
    // Atrás do Gol Norte
    { mx: 15.5, my: -5.45, facingSouth: true, vest: '#ea580c', tripod: false },
    { mx: 20.5, my: -5.55, facingSouth: true, vest: '#334155', tripod: true },
    { mx: 47.5, my: -5.5, facingSouth: true, vest: '#ea580c', tripod: false },
    { mx: 52.5, my: -5.45, facingSouth: true, vest: '#2563eb', tripod: false },
    // Atrás do Gol Sul
    { mx: 16.5, my: PITCH.height + 5.45, facingSouth: false, vest: '#ea580c', tripod: false },
    { mx: 22.0, my: PITCH.height + 5.55, facingSouth: false, vest: '#2563eb', tripod: false },
    { mx: 46.5, my: PITCH.height + 5.5, facingSouth: false, vest: '#334155', tripod: true },
    { mx: 52.0, my: PITCH.height + 5.45, facingSouth: false, vest: '#ea580c', tripod: false },
  ];

  // Evita unused warning se ph mudar
  void ph;

  ctx.save();
  for (const sp of spots) {
    const px = ox + sp.mx * ppm;
    const py = oy + sp.my * ppm;
    const dirY = sp.facingSouth ? 1 : -1;

    // Sombra projetada coerente com a direção solar
    ctx.fillStyle = 'rgba(18, 22, 20, 0.30)';
    ctx.beginPath();
    ctx.ellipse(
      px + 0.34 * ppm,
      py + 0.24 * ppm,
      0.56 * ppm,
      0.36 * ppm,
      0.25,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // Bolsa de equipamento ao lado
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(px - 0.72 * ppm, py - 0.22 * ppm, 0.38 * ppm, 0.32 * ppm, 3);
    ctx.fill();

    if (sp.tripod) {
      // Pernas do tripé de TV
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px, py + dirY * 0.2 * ppm);
      ctx.lineTo(px - 0.42 * ppm, py + dirY * 0.72 * ppm);
      ctx.moveTo(px, py + dirY * 0.2 * ppm);
      ctx.lineTo(px + 0.42 * ppm, py + dirY * 0.72 * ppm);
      ctx.stroke();
    }

    // Corpo/colete visto de cima
    ctx.fillStyle = sp.vest;
    ctx.beginPath();
    ctx.ellipse(px, py, 0.38 * ppm, 0.3 * ppm, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cabeça + cabelo
    ctx.fillStyle = '#ddb085';
    ctx.beginPath();
    ctx.arc(px, py - dirY * 0.06 * ppm, 0.2 * ppm, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#261b14';
    ctx.beginPath();
    ctx.arc(px, py - dirY * 0.1 * ppm, 0.17 * ppm, 0, Math.PI * 2);
    ctx.fill();

    // Lente teleobjetiva (corpo escuro + anel branco) apontada para o campo
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(px - 0.11 * ppm, py + dirY * 0.2 * ppm, 0.22 * ppm, dirY * 0.56 * ppm);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(px - 0.09 * ppm, py + dirY * 0.38 * ppm, 0.18 * ppm, dirY * 0.24 * ppm);
  }
  ctx.restore();
}

function drawDetailedGrandstands(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  pw: number,
  ph: number,
  totalW: number,
  totalH: number,
  ppm: number,
): void {
  const fanShirts = [
    '#eab308',
    '#15803d',
    '#dc2626',
    '#1d4ed8',
    '#f8fafc',
    '#1f2937',
    '#f97316',
    '#0284c7',
  ];
  const skinTones = ['#ecc096', '#d8a175', '#a97149', '#7d4d2c'];
  const hairTones = ['#181414', '#3b2416', '#5e4632', '#9ca3af'];
  const bannerPalettes = [
    { bg: '#15803d', stripe: '#facc15' },
    { bg: '#facc15', stripe: '#15803d' },
    { bg: '#b91c1c', stripe: '#ffffff' },
    { bg: '#1d4ed8', stripe: '#ffffff' },
  ];

  const rand = createRng(9182);

  const drawSpectatorTopDown = (fx: number, fy: number, facingX: number, facingY: number) => {
    const shirt = fanShirts[Math.floor(rand() * fanShirts.length)];
    const skin = skinTones[Math.floor(rand() * skinTones.length)];
    const hair = hairTones[Math.floor(rand() * hairTones.length)];

    // Sombra suave no degrau
    ctx.fillStyle = 'rgba(15, 20, 22, 0.30)';
    ctx.beginPath();
    ctx.ellipse(fx + 2.4, fy + 2.2, 5.2, 4.0, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ombros/camisa (orientados para o campo)
    const isHoriz = Math.abs(facingY) > Math.abs(facingX);
    ctx.fillStyle = shirt;
    ctx.beginPath();
    ctx.ellipse(fx, fy, isHoriz ? 5.2 : 3.7, isHoriz ? 3.7 : 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cabeça + cabelo
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(fx + facingX * 1.4, fy + facingY * 1.4, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.arc(fx - facingX * 0.4, fy - facingY * 0.4, 2.35, 0, Math.PI * 2);
    ctx.fill();
  };

  // --- 1. ARQUIBANCADAS NORTE E SUL ---
  const northEdgeY = oy - STADIUM_LAYOUT.STAND_OFFSET_Y * ppm;
  const southEdgeY = oy + ph + STADIUM_LAYOUT.STAND_OFFSET_Y * ppm;
  const stepSpacing = 0.72 * ppm;
  const seatSpacing = 0.66 * ppm;
  const aisleWidth = 2.0 * ppm;
  const blockWidth = 14.5 * ppm;

  const drawHorizontalStand = (topY: number, bottomY: number, facingDirY: 1 | -1) => {
    const h = bottomY - topY;
    if (h <= 4) return;

    // Base de concreto dos degraus
    ctx.fillStyle = '#9e9990';
    ctx.fillRect(0, topY, totalW, h);

    // Sombra da mureta projetada na pista de concreto
    const wallY = facingDirY === 1 ? bottomY : topY;
    ctx.fillStyle = 'rgba(18, 22, 24, 0.22)';
    ctx.fillRect(0, wallY + (facingDirY === 1 ? 0 : -0.65 * ppm), totalW, 0.65 * ppm);

    for (let bx = ox - 4 * ppm; bx < ox + pw + 4 * ppm; bx += blockWidth + aisleWidth) {
      const bw = Math.min(blockWidth, totalW - bx);

      // Escada / corredor claro entre blocos
      ctx.fillStyle = '#c4bfb6';
      ctx.fillRect(bx + bw, topY, aisleWidth, h);
      ctx.strokeStyle = 'rgba(70, 68, 64, 0.35)';
      ctx.lineWidth = 1;
      for (let sy = topY + stepSpacing * 0.5; sy < bottomY; sy += stepSpacing * 0.5) {
        ctx.beginPath();
        ctx.moveTo(bx + bw, sy);
        ctx.lineTo(bx + bw + aisleWidth, sy);
        ctx.stroke();
      }

      // Fileiras de concreto + torcedores
      for (let ry = topY + stepSpacing * 0.6; ry < bottomY - stepSpacing * 0.3; ry += stepSpacing) {
        ctx.fillStyle = 'rgba(28, 32, 36, 0.22)';
        ctx.fillRect(bx, ry + stepSpacing * 0.32, bw, 2.5);

        for (let fx = bx + seatSpacing * 0.55; fx < bx + bw - seatSpacing * 0.4; fx += seatSpacing) {
          if (rand() < 0.07) continue;
          drawSpectatorTopDown(fx, ry, 0, facingDirY);
        }
      }
    }

    // Mureta / parapeito de concreto + faixas brasileiras de torcida
    const parapetH = 0.58 * ppm;
    const parapetY = facingDirY === 1 ? bottomY - parapetH : topY;
    ctx.fillStyle = '#ddd7ce';
    ctx.fillRect(0, parapetY, totalW, parapetH);
    ctx.fillStyle = '#8b857b';
    ctx.fillRect(0, facingDirY === 1 ? bottomY - 2.5 : topY, totalW, 2.5);

    // Faixas de torcida penduradas ao longo do parapeito
    let bIdx = facingDirY === 1 ? 0 : 2;
    for (let bx = ox + 3 * ppm; bx < ox + pw - 8 * ppm; bx += 12.5 * ppm) {
      const pal = bannerPalettes[bIdx % bannerPalettes.length];
      bIdx++;
      const fw = 6.2 * ppm;
      const fh = parapetH * 0.72;
      const fy = parapetY + (parapetH - fh) / 2;
      ctx.fillStyle = pal.bg;
      ctx.fillRect(bx, fy, fw, fh);
      ctx.fillStyle = pal.stripe;
      ctx.fillRect(bx + 0.5 * ppm, fy + fh * 0.34, fw - 1.0 * ppm, fh * 0.32);
    }
  };

  drawHorizontalStand(0, northEdgeY, 1);
  drawHorizontalStand(southEdgeY, totalH, -1);

  // --- 2. ARQUIBANCADAS LATERAIS (ESQUERDA E DIREITA) ---
  const leftEdgeX = ox - STADIUM_LAYOUT.STAND_OFFSET_X * ppm;
  const rightEdgeX = ox + pw + STADIUM_LAYOUT.STAND_OFFSET_X * ppm;
  const sideBlockH = 19 * ppm;
  const sideAisleH = 2.2 * ppm;

  const drawVerticalStand = (leftX: number, rightX: number, facingDirX: 1 | -1) => {
    const w = rightX - leftX;
    if (w <= 4) return;

    const topY = northEdgeY;
    const bottomY = southEdgeY;
    const h = bottomY - topY;

    ctx.fillStyle = '#a49f96';
    ctx.fillRect(leftX, topY, w, h);

    // Sombra da mureta lateral na pista
    const wallX = facingDirX === 1 ? rightX : leftX;
    ctx.fillStyle = 'rgba(18, 22, 24, 0.22)';
    ctx.fillRect(wallX + (facingDirX === 1 ? 0 : -0.65 * ppm), topY, 0.65 * ppm, h);

    for (let by = topY; by < bottomY; by += sideBlockH + sideAisleH) {
      const bh = Math.min(sideBlockH, bottomY - by);

      // Escada horizontal clara
      ctx.fillStyle = '#c8c3ba';
      ctx.fillRect(leftX, by + bh, w, sideAisleH);

      for (let colX = leftX + stepSpacing * 0.6; colX < rightX - stepSpacing * 0.4; colX += stepSpacing) {
        ctx.fillStyle = 'rgba(28, 32, 36, 0.22)';
        ctx.fillRect(colX + stepSpacing * 0.32, by, 2.5, bh);

        for (let fy = by + seatSpacing * 0.55; fy < by + bh - seatSpacing * 0.4; fy += seatSpacing) {
          if (rand() < 0.08) continue;
          drawSpectatorTopDown(colX, fy, facingDirX, 0);
        }
      }
    }

    // Mureta lateral
    const parapetW = 0.52 * ppm;
    const parapetX = facingDirX === 1 ? rightX - parapetW : leftX;
    ctx.fillStyle = '#ddd7ce';
    ctx.fillRect(parapetX, topY, parapetW, h);
    ctx.fillStyle = '#8b857b';
    ctx.fillRect(facingDirX === 1 ? rightX - 2.5 : leftX, topY, 2.5, h);
  };

  drawVerticalStand(0, leftEdgeX, 1);
  drawVerticalStand(rightEdgeX, totalW, -1);
}

/**
 * Retorna (e guarda em cache) o Canvas offscreen de alta definição do estádio + gramado HD.
 */
export function ensureBakedStadium(): HTMLCanvasElement {
  if (!atlasHookRegistered) {
    atlasHookRegistered = true;
    onAthleteAtlasReady(() => {
      bakedStadiumCanvas = null;
    });
  }
  if (bakedStadiumCanvas) return bakedStadiumCanvas;

  const dims = computeStadiumDimensions();
  const ppm = STADIUM_LAYOUT.BAKED_PPM;
  const ox = dims.originX;
  const oy = dims.originY;
  const pw = PITCH.width * ppm;
  const ph = PITCH.height * ppm;

  const canvas = document.createElement('canvas');
  canvas.width = dims.widthPx;
  canvas.height = dims.heightPx;
  const ctx = canvas.getContext('2d')!;

  // 1. Pista de concreto texturizado com placas de dilatação
  drawConcreteApron(ctx, dims.widthPx, dims.heightPx, ox, oy, pw, ph, ppm);

  // 2. Arquibancadas nos 4 lados com degraus, sombras, muretas e faixas brasileiras
  drawDetailedGrandstands(ctx, ox, oy, pw, ph, dims.widthPx, dims.heightPx, ppm);

  // 3. Gramado HD com micro-fibras, corte xadrez natural e desgaste orgânico
  drawDetailedTurf(ctx, ox, oy, pw, ph, ppm);

  // 4. Linhas de cal FIFA com leve granulação
  drawChalkLines(ctx, ox, oy, pw, ph, ppm);

  // 5. Placas publicitárias brasileiras com volume e sombra (Norte e Sul)
  drawBrazilianAdBoards(ctx, ox, oy, pw, ph, ppm);

  // 6. Bancos de reservas 3D com acrílico translúcido e área técnica (lateral esquerda)
  drawDetailedDugouts(ctx, ox, oy, ppm);

  // 7. Fotógrafos com teleobjetiva, tripé e bolsas atrás dos dois gols
  drawDetailedPhotographers(ctx, ox, oy, ph, ppm);

  bakedStadiumCanvas = canvas;
  return canvas;
}
