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
  outline: '#181425',
  hair: '#2b1b17',
  skin: '#e8b282',
  skinShadow: '#c78a58',
  jersey: '#f7c948',
  jerseyShadow: '#d99e1e',
  trim: '#1e7e34',
  shorts: '#1e4ea8',
  socks: '#f4f4e8',
  boots: '#181425',
};

export const KIT_GOALKEEPER: KitPalette = {
  id: 'gk-sky',
  outline: '#181425',
  hair: '#3b2416',
  skin: '#f0c095',
  skinShadow: '#cf9668',
  jersey: '#2998e3',
  jerseyShadow: '#1a6fb3',
  trim: '#181425',
  shorts: '#1c2438',
  socks: '#2998e3',
  boots: '#181425',
  gloves: '#a3e635',
};

export const KIT_WALL_DEFENDER: KitPalette = {
  id: 'wall-red',
  outline: '#181425',
  hair: '#1f1818',
  skin: '#c9885b',
  skinShadow: '#a3643b',
  jersey: '#d93b3b',
  jerseyShadow: '#a82323',
  trim: '#f4f4e8',
  shorts: '#1c2438',
  socks: '#d93b3b',
  boots: '#181425',
};

export type FacingDir = 'up' | 'down' | 'left' | 'right';
export type PlayerAnimFrame = 0 | 1 | 2; // 0 = parado, 1 = passada A, 2 = passada B

/**
 * Legenda das matrizes de pixel art (14x18 para atletas em 3/4 top-down):
 * '.' transparente
 * 'O' contorno (#181425)
 * 'H' cabelo
 * 'S' pele / 's' sombra pele
 * 'J' camisa / 'j' sombra camisa / 'T' detalhe/gola/número
 * 'P' calção
 * 'K' meião
 * 'B' chuteira
 * 'G' luvas (ou pele se não for goleiro)
 */

const PLAYER_UP_IDLE = [
  '....OOOOOO....',
  '...OHHHHHHO...',
  '...OHHHHHHO...',
  '...OHHHHHHO...',
  '...OsHHHHsO...',
  '....OOOOOO....',
  '..OOTTTTTTOO..',
  '.OJJJJJJJJJJO.',
  '.OJJJTTTTJJJO.',
  '.OSJJJJJJJJSO.',
  '.OGjJJJJJJjGO.',
  '..OOPPPPPPOO..',
  '...OPPPPPPO...',
  '...OPO..OPO...',
  '...OKO..OKO...',
  '...OBO..OBO...',
  '....O....O....',
  '..............',
];

const PLAYER_UP_RUN1 = [
  '....OOOOOO....',
  '...OHHHHHHO...',
  '...OHHHHHHO...',
  '...OHHHHHHO...',
  '...OsHHHHsO...',
  '....OOOOOO....',
  '..OOTTTTTTOO..',
  '.OGJJJJJJJJJO.',
  '.OSJJTTTTJJJO.',
  '..OJJJJJJJJSO.',
  '..OjJJJJJJjGO.',
  '..OOPPPPPPOO..',
  '...OPPPPPPO...',
  '..OPO....OPO..',
  '..OKO.....OKO.',
  '..OBO.....OBO.',
  '...O..........',
  '..............',
];

const PLAYER_UP_RUN2 = [
  '....OOOOOO....',
  '...OHHHHHHO...',
  '...OHHHHHHO...',
  '...OHHHHHHO...',
  '...OsHHHHsO...',
  '....OOOOOO....',
  '..OOTTTTTTOO..',
  '.OJJJJJJJJJGO.',
  '.OJJJTTTTJJSO.',
  '.OSJJJJJJJJO..',
  '.OGjJJJJJJjO..',
  '..OOPPPPPPOO..',
  '...OPPPPPPO...',
  '..OPO....OPO..',
  '.OKO.....OKO..',
  '.OBO.....OBO..',
  '..........O...',
  '..............',
];

const PLAYER_DOWN_IDLE = [
  '....OOOOOO....',
  '...OHHHHHHO...',
  '...OHSSSSHO...',
  '...OSOSOSOO...',
  '...OSSSSSSO...',
  '....OssssO....',
  '..OOTTTTTTOO..',
  '.OJJJJJJJJJJO.',
  '.OJJJTTJJJJJO.',
  '.OSJJJJJJJJSO.',
  '.OGjJJJJJJjGO.',
  '..OOPPPPPPOO..',
  '...OPPPPPPO...',
  '...OPO..OPO...',
  '...OKO..OKO...',
  '...OBO..OBO...',
  '....O....O....',
  '..............',
];

const PLAYER_DOWN_RUN1 = [
  '....OOOOOO....',
  '...OHHHHHHO...',
  '...OHSSSSHO...',
  '...OSOSOSOO...',
  '...OSSSSSSO...',
  '....OssssO....',
  '..OOTTTTTTOO..',
  '.OGJJJJJJJJJO.',
  '.OSJJTTJJJJJO.',
  '..OJJJJJJJJSO.',
  '..OjJJJJJJjGO.',
  '..OOPPPPPPOO..',
  '...OPPPPPPO...',
  '..OPO....OPO..',
  '..OKO.....OKO.',
  '..OBO.....OBO.',
  '...O..........',
  '..............',
];

const PLAYER_DOWN_RUN2 = [
  '....OOOOOO....',
  '...OHHHHHHO...',
  '...OHSSSSHO...',
  '...OSOSOSOO...',
  '...OSSSSSSO...',
  '....OssssO....',
  '..OOTTTTTTOO..',
  '.OJJJJJJJJJGO.',
  '.OJJJTTJJJJSO.',
  '.OSJJJJJJJJO..',
  '.OGjJJJJJJjO..',
  '..OOPPPPPPOO..',
  '...OPPPPPPO...',
  '..OPO....OPO..',
  '.OKO.....OKO..',
  '.OBO.....OBO..',
  '..........O...',
  '..............',
];

const PLAYER_RIGHT_IDLE = [
  '....OOOOOO....',
  '...OHHHHHHO...',
  '...OHHHSSSO...',
  '...OHHSSOSO...',
  '...OHSSSSSO...',
  '....OssssO....',
  '...OOTTTTOO...',
  '...OJJJJJJO...',
  '...OJJTSJJO...',
  '...OJJjGJjO...',
  '...OJJJJjO....',
  '...OOPPPPOO...',
  '....OPPPPO....',
  '....OPOOPO....',
  '....OKOOKO....',
  '....OBOOBO....',
  '.....O..O.....',
  '..............',
];

const PLAYER_RIGHT_RUN1 = [
  '....OOOOOO....',
  '...OHHHHHHO...',
  '...OHHHSSSO...',
  '...OHHSSOSO...',
  '...OHSSSSSO...',
  '....OssssO....',
  '...OOTTTTOO...',
  '..OJJJJJJJGO..',
  '..OSJJTJJJSO..',
  '...OJJJJjO....',
  '...OJJJJjO....',
  '...OOPPPPOO...',
  '...OPPPPPPO...',
  '..OPO...OPO...',
  '.OKO.....OKO..',
  '.OBO......OBO.',
  '..............',
  '..............',
];

const PLAYER_RIGHT_RUN2 = [
  '....OOOOOO....',
  '...OHHHHHHO...',
  '...OHHHSSSO...',
  '...OHHSSOSO...',
  '...OHSSSSSO...',
  '....OssssO....',
  '...OOTTTTOO...',
  '...OJJJJJJO...',
  '..OGJJTJJJO...',
  '..OSJJJJjO....',
  '...OJJJJjO....',
  '...OOPPPPOO...',
  '....OPPPPO....',
  '...OPO.OPO....',
  '...OKO..OKO...',
  '...OBO..OBO...',
  '..............',
  '..............',
];

// Goleiro mergulhando para a DIREITA (22x12) — espelhado para a esquerda
const GK_DIVE_RIGHT = [
  '......................',
  '.............OOOO.....',
  '............OHHHHO....',
  '....OOOOOO.OOHSSSO.OO.',
  '..OOBBKKPPPOJJJJJOGGO.',
  '.OBBKKPPPPJJJJTTJJGGO.',
  '..OOBBKKPPPOjjjjjOGGO.',
  '....OOOOOO..OOOOOO.OO.',
  '......................',
  '......................',
];

// Bola de futebol pixelada 7x7 (4 frames de rotação)
const BALL_FRAMES: string[][] = [
  [
    '..OOO..',
    '.OWWWWO',
    'OWOOWWO',
    'OWOOWCO',
    'OWWWCCO',
    '.OCCCO.',
    '..OOO..',
  ],
  [
    '..OOO..',
    '.OWOWWO',
    'OWWWOWO',
    'OWWWWCO',
    'OWOWCCO',
    '.OCCCO.',
    '..OOO..',
  ],
  [
    '..OOO..',
    '.OWWWWO',
    'OWWWOWO',
    'OWOOWCO',
    'OWWWCCO',
    '.OCOCO.',
    '..OOO..',
  ],
  [
    '..OOO..',
    '.OWOWWO',
    'OWOOWWO',
    'OWWWWCO',
    'OWWCCOO',
    '.OCCCO.',
    '..OOO..',
  ],
];

// Torcedor pixelado (6x8) — frame 0 (normal) e frame 1 (braços pro alto comemorando!)
const FAN_IDLE = [
  '.OOOO.',
  '.OSSO.',
  '.OSSO.',
  'OJJJJO',
  'OJJJJO',
  'OjjjjO',
  '.OOOO.',
  '......',
];

const FAN_CHEER = [
  'O.OO.O',
  'SOSSOS',
  'OOSSOO',
  '.OJJJO',
  '.OJJJO',
  '.OjjjO',
  '..OOO.',
  '......',
];

const spriteCache = new Map<string, HTMLCanvasElement>();

function bakeGrid(
  grid: string[],
  colorMap: Record<string, string>,
  flipX = false,
): HTMLCanvasElement {
  const height = grid.length;
  const width = grid[0].length;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  for (let y = 0; y < height; y++) {
    const row = grid[y];
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const color = colorMap[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      const drawX = flipX ? width - 1 - x : x;
      ctx.fillRect(drawX, y, 1, 1);
    }
  }
  return canvas;
}

function paletteToMap(p: KitPalette): Record<string, string> {
  return {
    O: p.outline,
    H: p.hair,
    S: p.skin,
    s: p.skinShadow,
    J: p.jersey,
    j: p.jerseyShadow,
    T: p.trim,
    P: p.shorts,
    K: p.socks,
    B: p.boots,
    G: p.gloves ?? p.skin,
  };
}

export function getPlayerSprite(
  palette: KitPalette,
  dir: FacingDir,
  frame: PlayerAnimFrame,
): HTMLCanvasElement {
  const key = `player:${palette.id}:${dir}:${frame}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  let grid: string[];
  let flipX = false;

  if (dir === 'up') {
    grid = frame === 0 ? PLAYER_UP_IDLE : frame === 1 ? PLAYER_UP_RUN1 : PLAYER_UP_RUN2;
  } else if (dir === 'down') {
    grid = frame === 0 ? PLAYER_DOWN_IDLE : frame === 1 ? PLAYER_DOWN_RUN1 : PLAYER_DOWN_RUN2;
  } else {
    grid =
      frame === 0
        ? PLAYER_RIGHT_IDLE
        : frame === 1
          ? PLAYER_RIGHT_RUN1
          : PLAYER_RIGHT_RUN2;
    flipX = dir === 'left';
  }

  const canvas = bakeGrid(grid, paletteToMap(palette), flipX);
  spriteCache.set(key, canvas);
  return canvas;
}

export function getGoalkeeperDiveSprite(
  palette: KitPalette,
  dirX: number,
): HTMLCanvasElement {
  const side = dirX < 0 ? 'left' : 'right';
  const key = `gk-dive:${palette.id}:${side}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const canvas = bakeGrid(GK_DIVE_RIGHT, paletteToMap(palette), side === 'left');
  spriteCache.set(key, canvas);
  return canvas;
}

export function getBallSprite(frameIndex: number): HTMLCanvasElement {
  const safeFrame = ((Math.floor(frameIndex) % BALL_FRAMES.length) + BALL_FRAMES.length) % BALL_FRAMES.length;
  const key = `ball:${safeFrame}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const canvas = bakeGrid(BALL_FRAMES[safeFrame], {
    O: '#181425',
    W: '#f4f4e8',
    C: '#b8c4d4',
  });
  spriteCache.set(key, canvas);
  return canvas;
}

const FAN_SHIRTS: Array<[string, string]> = [
  ['#f7c948', '#d49b1a'], // amarelo
  ['#2e9e4f', '#1c7036'], // verde
  ['#d93b3b', '#9e2121'], // vermelho
  ['#2b7de9', '#1b53a6'], // azul
  ['#f4f4e8', '#c7c2ad'], // branco
];

const FAN_SKINS = ['#f0c095', '#d99a6c', '#9c623c'];

export function getFanSprite(
  shirtIdx: number,
  skinIdx: number,
  cheering: boolean,
): HTMLCanvasElement {
  const sIdx = shirtIdx % FAN_SHIRTS.length;
  const skIdx = skinIdx % FAN_SKINS.length;
  const key = `fan:${sIdx}:${skIdx}:${cheering ? 1 : 0}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  const [jersey, jerseyShadow] = FAN_SHIRTS[sIdx];
  const skin = FAN_SKINS[skIdx];
  const grid = cheering ? FAN_CHEER : FAN_IDLE;

  const canvas = bakeGrid(grid, {
    O: '#181425',
    S: skin,
    J: jersey,
    j: jerseyShadow,
  });
  spriteCache.set(key, canvas);
  return canvas;
}

export function angleToFacing(angleRad: number): FacingDir {
  // Normaliza para -PI..PI
  const a = Math.atan2(Math.sin(angleRad), Math.cos(angleRad));
  if (a >= -Math.PI * 0.75 && a < -Math.PI * 0.25) return 'up';
  if (a >= Math.PI * 0.25 && a < Math.PI * 0.75) return 'down';
  if (a >= -Math.PI * 0.25 && a < Math.PI * 0.25) return 'right';
  return 'left';
}
