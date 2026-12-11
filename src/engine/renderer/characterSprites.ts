import {
  DIR8_VECTORS,
  type AnimAction,
  type Direction8,
} from '@/engine/renderer/animator';

export interface KitPalette {
  id: string;
  outline: string;
  hair: string;
  skin: string;
  skinShadow: string;
  jersey: string;
  jerseyShadow: string;
  trim: string;
  shorts: string;
  socks: string;
  boots: string;
  gloves?: string;
}

export const KIT_PLAYER_TRAINING: KitPalette = {
  id: 'player-br',
  outline: '#14181f',
  hair: '#241812',
  skin: '#e6ae7e',
  skinShadow: '#c28554',
  jersey: '#f4c41f',
  jerseyShadow: '#c9960c',
  trim: '#167a32',
  shorts: '#1c4fb8',
  socks: '#f4f6f0',
  boots: '#181c24',
};

/** Uniforme dourado/grafite exclusivo do Atleta de Teste OVR 99 na Arena */
export const KIT_TEST_PLAYER_99: KitPalette = {
  id: 'test-player-99',
  outline: '#090d14',
  hair: '#e2e8f0',
  skin: '#e0a679',
  skinShadow: '#b87d50',
  jersey: '#111827',
  jerseyShadow: '#030712',
  trim: '#facc15',
  shorts: '#facc15',
  socks: '#111827',
  boots: '#facc15',
};

export const KIT_GOALKEEPER: KitPalette = {
  id: 'gk-sky',
  outline: '#14181f',
  hair: '#382315',
  skin: '#ebb98d',
  skinShadow: '#c89062',
  jersey: '#3bb4e5',
  jerseyShadow: '#1e82b0',
  trim: '#182230',
  shorts: '#1a2230',
  socks: '#3bb4e5',
  boots: '#181c24',
  gloves: '#f2f7ec',
};

export const KIT_GOALKEEPER_HOME: KitPalette = {
  id: 'gk-orange',
  outline: '#14181f',
  hair: '#221814',
  skin: '#dfb086',
  skinShadow: '#ba8458',
  jersey: '#f97316',
  jerseyShadow: '#c2410c',
  trim: '#111827',
  shorts: '#18202c',
  socks: '#f97316',
  boots: '#181c24',
  gloves: '#f8fafc',
};

export const KIT_MATCH_AWAY: KitPalette = {
  id: 'match-away-red',
  outline: '#14181f',
  hair: '#1b1616',
  skin: '#cf9468',
  skinShadow: '#a66b42',
  jersey: '#c81e1e',
  jerseyShadow: '#8e1313',
  trim: '#f8fafc',
  shorts: '#f1f5f9',
  socks: '#c81e1e',
  boots: '#181c24',
};

export const KIT_WALL_DEFENDER: KitPalette = {
  id: 'wall-red',
  outline: '#14181f',
  hair: '#1e1717',
  skin: '#c9885b',
  skinShadow: '#a3643b',
  jersey: '#d62828',
  jerseyShadow: '#9e1919',
  trim: '#f4f6f0',
  shorts: '#1b202b',
  socks: '#d62828',
  boots: '#181c24',
};

export const KIT_COACH_HOME: KitPalette = {
  id: 'coach-home',
  outline: '#14181f',
  hair: '#5c5552',
  skin: '#e2ab7e',
  skinShadow: '#be8356',
  jersey: '#1d3557',
  jerseyShadow: '#112138',
  trim: '#f4f6f0',
  shorts: '#1f242d',
  socks: '#1f242d',
  boots: '#14181f',
};

export const KIT_COACH_AWAY: KitPalette = {
  id: 'coach-away',
  outline: '#14181f',
  hair: '#261e1a',
  skin: '#d99e70',
  skinShadow: '#b57a4e',
  jersey: '#b82424',
  jerseyShadow: '#851515',
  trim: '#f4f6f0',
  shorts: '#1f242d',
  socks: '#1f242d',
  boots: '#14181f',
};

/**
 * Tamanho interno de cada célula do sprite sheet (em px supersampled 2x).
 * Ao renderizar em campo amplo HD (1:1), desenhamos em ~22-26px de altura,
 * garantindo nitidez de jogo 2D de PC estilo New Star Soccer 5.
 */
const CELL_W = 48;
const CELL_H = 56;
const CX = CELL_W / 2;
const FEET_Y = 44;

const spriteCache = new Map<string, HTMLCanvasElement>();

function drawFootAndLeg(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  strideX: number,
  strideY: number,
  lift: number,
  palette: KitPalette,
): void {
  const footX = x + strideX;
  const footY = y + strideY - lift;

  // Perna / meião
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = 5.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y - 4);
  ctx.lineTo(footX, footY);
  ctx.stroke();

  ctx.strokeStyle = palette.socks;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(x, y - 4);
  ctx.lineTo(footX, footY);
  ctx.stroke();

  // Chuteira
  ctx.fillStyle = palette.boots;
  ctx.beginPath();
  ctx.ellipse(footX, footY + 1.2, 2.7, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawArm(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  hx: number,
  hy: number,
  palette: KitPalette,
): void {
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(hx, hy);
  ctx.stroke();

  // Manga da camisa
  const midX = sx + (hx - sx) * 0.45;
  const midY = sy + (hy - sy) * 0.45;
  ctx.strokeStyle = palette.jersey;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(midX, midY);
  ctx.stroke();

  // Antebraço
  ctx.strokeStyle = palette.skin;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(midX, midY);
  ctx.lineTo(hx, hy);
  ctx.stroke();

  // Mão ou luva de goleiro
  ctx.fillStyle = palette.gloves ?? palette.skin;
  ctx.beginPath();
  ctx.arc(hx, hy, palette.gloves ? 2.2 : 1.5, 0, Math.PI * 2);
  ctx.fill();
  if (palette.gloves) {
    ctx.strokeStyle = palette.outline;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
}

function bakeCharacterCell(
  palette: KitPalette,
  dir: Direction8,
  action: AnimAction,
  frame: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CELL_W;
  canvas.height = CELL_H;
  const ctx = canvas.getContext('2d')!;

  const { dx, dy } = DIR8_VECTORS[dir];
  const isSide = Math.abs(dx) > Math.abs(dy) * 0.6;
  const facingNorth = dy < -0.25;
  const facingSouth = dy > 0.25;

  // Parâmetros de ciclo de animação (6 frames de corrida ou 3 de chute)
  let phase = 0;
  let bob = 0;
  let kickRightExtend = 0;

  if (action === 'run') {
    phase = (frame / 6) * Math.PI * 2;
    bob = Math.abs(Math.sin(phase)) * 1.8;
  } else if (action === 'kick') {
    // Frame 0: recuo da perna; Frame 1: impacto; Frame 2: acompanhamento
    kickRightExtend = frame === 0 ? -4.5 : frame === 1 ? 7.5 : 4.2;
    bob = frame === 1 ? 1.5 : 0.4;
  }

  const strideSin = Math.sin(phase);
  const strideAmp = action === 'run' ? 5.2 : 0;

  // Vetor perpendicular (ombros/quadril) em 3/4 top-down
  const sideSpreadX = isSide ? 2.2 : 4.6;
  const hipY = FEET_Y - 10 - bob;
  const torsoY = hipY - 8;
  const headY = torsoY - 8.5;

  // 1. Pernas (traseira e dianteira conforme direção)
  const leftLegStrideX = dx * strideSin * strideAmp;
  const leftLegStrideY = dy * strideSin * strideAmp * 0.65;
  const leftLift = action === 'run' ? Math.max(0, Math.cos(phase)) * 2.4 : 0;

  const rightLegStrideX =
    action === 'kick'
      ? dx * kickRightExtend
      : -dx * strideSin * strideAmp;
  const rightLegStrideY =
    action === 'kick'
      ? dy * kickRightExtend * 0.72
      : -dy * strideSin * strideAmp * 0.65;
  const rightLift =
    action === 'kick'
      ? frame === 1
        ? 3.2
        : 1.5
      : action === 'run'
        ? Math.max(0, -Math.cos(phase)) * 2.4
        : 0;

  drawFootAndLeg(
    ctx,
    CX - sideSpreadX * 0.65,
    FEET_Y - 1,
    leftLegStrideX,
    leftLegStrideY,
    leftLift,
    palette,
  );
  drawFootAndLeg(
    ctx,
    CX + sideSpreadX * 0.65,
    FEET_Y - 1,
    rightLegStrideX,
    rightLegStrideY,
    rightLift,
    palette,
  );

  // 2. Calção
  ctx.fillStyle = palette.shorts;
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(CX, hipY + 1.5, isSide ? 4.8 : 6.4, 4.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 3. Braço traseiro (quando em perfil ou diagonal)
  const armSwing = action === 'run' ? -strideSin * 4.5 : action === 'kick' ? -3 : 0;
  const gkOut = action === 'gk_ready' ? 3.5 : 0;
  drawArm(
    ctx,
    CX - sideSpreadX - 1.2,
    torsoY - 1,
    CX - sideSpreadX - 2.6 - gkOut + dx * armSwing * 0.7,
    torsoY + 5.5 + dy * armSwing * 0.45,
    palette,
  );

  // 4. Tronco / Camisa
  ctx.fillStyle = palette.jersey;
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.ellipse(CX, torsoY, isSide ? 5.6 : 7.4, 6.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sombra sutil na lateral inferior-direita da camisa
  ctx.fillStyle = palette.jerseyShadow;
  ctx.beginPath();
  ctx.ellipse(CX + 1.4, torsoY + 1.8, isSide ? 3.4 : 4.8, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Detalhe da gola / listra
  ctx.fillStyle = palette.trim;
  ctx.fillRect(CX - 3, torsoY - 5.5, 6, 2.2);
  if (facingNorth) {
    // Bloco sutil simulando número nas costas
    ctx.fillStyle = palette.trim;
    ctx.fillRect(CX - 2.2, torsoY - 1.5, 4.4, 4.6);
  }

  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.ellipse(CX, torsoY, isSide ? 5.6 : 7.4, 6.8, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 5. Braço dianteiro
  drawArm(
    ctx,
    CX + sideSpreadX + 1.2,
    torsoY - 1,
    CX + sideSpreadX + 2.6 + gkOut - dx * armSwing * 0.7,
    torsoY + 5.5 - dy * armSwing * 0.45,
    palette,
  );

  // 6. Cabeça + Cabelo (em 8 direções)
  ctx.fillStyle = palette.skin;
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.arc(CX + dx * 0.8, headY, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cabelo cobre o topo e parte de trás conforme direção
  ctx.fillStyle = palette.hair;
  ctx.beginPath();
  if (facingNorth) {
    ctx.arc(CX + dx * 0.8, headY - 0.6, 5.0, 0, Math.PI * 2);
  } else if (facingSouth) {
    ctx.arc(CX + dx * 0.8, headY - 1.4, 4.9, Math.PI * 1.05, Math.PI * 1.95);
    ctx.closePath();
  } else {
    // Perfil / Diagonal
    ctx.arc(CX - dx * 0.9, headY - 1.0, 4.8, 0, Math.PI * 2);
  }
  ctx.fill();

  // Olhos sutis quando virado para o sul ou diagonal sul
  if (facingSouth || (!facingNorth && isSide)) {
    ctx.fillStyle = palette.outline;
    if (facingSouth) {
      ctx.fillRect(CX - 2.2 + dx * 1.2, headY + 0.6, 1.3, 1.5);
      ctx.fillRect(CX + 1.0 + dx * 1.2, headY + 0.6, 1.3, 1.5);
    } else {
      ctx.fillRect(CX + dx * 3.0, headY + 0.3, 1.4, 1.5);
    }
  }

  return canvas;
}

function bakeGoalkeeperDiveCell(
  palette: KitPalette,
  dirX: number,
): HTMLCanvasElement {
  const w = 68;
  const h = 34;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.save();
  if (dirX < 0) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }

  const cy = h / 2;

  // Pernas esticadas atrás
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = 5.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(10, cy - 2);
  ctx.lineTo(25, cy - 1);
  ctx.moveTo(12, cy + 3.5);
  ctx.lineTo(25, cy + 2);
  ctx.stroke();

  ctx.strokeStyle = palette.socks;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(12, cy - 2);
  ctx.lineTo(24, cy - 1);
  ctx.moveTo(14, cy + 3.5);
  ctx.lineTo(24, cy + 2);
  ctx.stroke();

  // Chuteiras
  ctx.fillStyle = palette.boots;
  ctx.fillRect(7, cy - 4, 4, 3.2);
  ctx.fillRect(9, cy + 1.5, 4, 3.2);

  // Calção
  ctx.fillStyle = palette.shorts;
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(27, cy + 0.5, 6, 4.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Tronco / camisa
  ctx.fillStyle = palette.jersey;
  ctx.beginPath();
  ctx.ellipse(39, cy, 8.2, 5.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cabeça
  ctx.fillStyle = palette.skin;
  ctx.beginPath();
  ctx.arc(46, cy - 5.5, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = palette.hair;
  ctx.beginPath();
  ctx.arc(44.8, cy - 6.6, 4.0, Math.PI * 0.85, Math.PI * 2.1);
  ctx.fill();

  // Braços esticados para a bola + luvas brancas/claras
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = 5.0;
  ctx.beginPath();
  ctx.moveTo(45, cy - 1.5);
  ctx.lineTo(60, cy - 2.5);
  ctx.moveTo(45, cy + 2);
  ctx.lineTo(60, cy + 2);
  ctx.stroke();

  ctx.strokeStyle = palette.jersey;
  ctx.lineWidth = 3.0;
  ctx.beginPath();
  ctx.moveTo(45, cy - 1.5);
  ctx.lineTo(58, cy - 2.5);
  ctx.moveTo(45, cy + 2);
  ctx.lineTo(58, cy + 2);
  ctx.stroke();

  ctx.fillStyle = palette.gloves ?? '#f4f6f0';
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(61, cy - 2.5, 2.9, 0, Math.PI * 2);
  ctx.arc(61, cy + 2.2, 2.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
  return canvas;
}

export function getCharacterSprite(
  palette: KitPalette,
  dir: Direction8,
  action: AnimAction,
  frame: number,
): HTMLCanvasElement {
  const fallbackAction: AnimAction =
    action === 'jog' || action === 'jockey'
      ? 'run'
      : action === 'pass' ||
          action === 'receive' ||
          action === 'header' ||
          action === 'tackle_stand' ||
          action === 'tackle_slide' ||
          action === 'throw_in'
        ? 'kick'
        : action;
  const safeFrame =
    fallbackAction === 'run'
      ? frame % 6
      : fallbackAction === 'kick'
        ? frame % 3
        : 0;
  const key = `char:${palette.id}:${dir}:${fallbackAction}:${safeFrame}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const cell = bakeCharacterCell(palette, dir, fallbackAction, safeFrame);
  spriteCache.set(key, cell);
  return cell;
}

export function getGoalkeeperDiveSprite(
  palette: KitPalette,
  dirX: number,
): HTMLCanvasElement {
  const side = dirX < 0 ? 'L' : 'R';
  const key = `gk-dive-hd:${palette.id}:${side}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const cell = bakeGoalkeeperDiveCell(palette, dirX);
  spriteCache.set(key, cell);
  return cell;
}
