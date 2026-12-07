import { type GoalkeeperAnimAction } from '@/engine/ai/goalkeeper';
import { type AnimAction, type Direction8 } from '@/engine/renderer/animator';
import { type KitPalette } from '@/engine/renderer/characterSprites';

export type KitZone =
  | 'jersey'
  | 'shorts'
  | 'socks'
  | 'boots'
  | 'skin'
  | 'hair'
  | 'gloves';

export interface SpriteAtlasManifest {
  version: number;
  athlete: {
    cellWidth: number;
    cellHeight: number;
    directions: Direction8[];
    actions: Record<string, { startCol: number; frames: number }>;
  };
  gkDive: {
    width: number;
    height: number;
  } | null;
}

export interface GoalkeeperAtlasManifest {
  version: number;
  cellWidth: number;
  cellHeight: number;
  orthoScale: number;
  directions: Array<'S' | 'N'>;
  actions: Record<string, { startCol: number; frames: number }>;
}

export interface SpriteSlice {
  image: HTMLCanvasElement;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

interface LoadedPair {
  width: number;
  height: number;
  shading: Uint8ClampedArray;
  mask: Uint8ClampedArray;
}

const ZONE_CENTERS: ReadonlyArray<{ zone: KitZone; r: number; g: number; b: number }> = [
  { zone: 'jersey', r: 255, g: 0, b: 0 },
  { zone: 'shorts', r: 0, g: 255, b: 0 },
  { zone: 'socks', r: 0, g: 0, b: 255 },
  { zone: 'boots', r: 255, g: 255, b: 0 },
  { zone: 'skin', r: 0, g: 255, b: 255 },
  { zone: 'hair', r: 255, g: 0, b: 255 },
  { zone: 'gloves', r: 255, g: 255, b: 255 },
];

/**
 * Classifica um pixel RGB da máscara gerada pelo Blender em uma das 7 zonas do uniforme.
 * Usa distância euclidiana mínima para ser resistente a pequenas variações de compressão PNG.
 */
export function classifyMaskRgb(r: number, g: number, b: number): KitZone {
  let bestZone: KitZone = 'jersey';
  let bestDist = Infinity;

  for (const c of ZONE_CENTERS) {
    const dr = r - c.r;
    const dg = g - c.g;
    const db = b - c.b;
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      bestZone = c.zone;
    }
  }
  return bestZone;
}

export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Combina a luminância 3D renderizada no Blender com a cor base do clube brasileiro,
 * preservando volume muscular, dobras de tecido e luz solar sem lavar cores escuras.
 */
export function tintSpritePixel(
  shadeLum: number,
  baseRgb: readonly [number, number, number],
): [number, number, number] {
  // Curva calibrada para o render neutro do Blender 5.3 EEVEE (lum típico: 0.35..0.96)
  const factor = Math.max(0.42, Math.min(1.18, 0.42 + shadeLum * 0.78));
  return [
    Math.min(255, Math.max(0, Math.round(baseRgb[0] * factor))),
    Math.min(255, Math.max(0, Math.round(baseRgb[1] * factor))),
    Math.min(255, Math.max(0, Math.round(baseRgb[2] * factor))),
  ];
}

/**
 * Calcula o recorte (sx, sy, sw, sh) de uma célula específica no spritesheet.
 */
export function getAtlasCellRect(
  manifest: SpriteAtlasManifest,
  dir: Direction8,
  action: AnimAction,
  frame: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const { cellWidth, cellHeight, directions, actions } = manifest.athlete;
  const rowIdx = Math.max(0, directions.indexOf(dir));
  const actionMeta = actions[action] ?? actions.idle;
  const safeFrame = actionMeta.frames > 0 ? Math.abs(frame) % actionMeta.frames : 0;
  const colIdx = actionMeta.startCol + safeFrame;

  return {
    sx: colIdx * cellWidth,
    sy: rowIdx * cellHeight,
    sw: cellWidth,
    sh: cellHeight,
  };
}

export function getGoalkeeperAtlasCellRect(
  manifest: GoalkeeperAtlasManifest,
  facing: 'S' | 'N',
  action: GoalkeeperAnimAction,
  frame: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const { cellWidth, cellHeight, directions, actions } = manifest;
  const rowIdx = Math.max(0, directions.indexOf(facing));
  const actionMeta = actions[action] ?? actions.idle;
  const safeFrame = actionMeta.frames > 0 ? Math.abs(frame) % actionMeta.frames : 0;
  const colIdx = actionMeta.startCol + safeFrame;

  return {
    sx: colIdx * cellWidth,
    sy: rowIdx * cellHeight,
    sw: cellWidth,
    sh: cellHeight,
  };
}

let atlasState: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
let loadedManifest: SpriteAtlasManifest | null = null;
let loadedGkManifest: GoalkeeperAtlasManifest | null = null;
let mainPair: LoadedPair | null = null;
let divePair: LoadedPair | null = null;
let gkPair: LoadedPair | null = null;

const tintedMainCache = new Map<string, HTMLCanvasElement>();
const tintedDiveCache = new Map<string, HTMLCanvasElement>();
const tintedGkCache = new Map<string, HTMLCanvasElement>();
const readyListeners = new Set<() => void>();

export function onAthleteAtlasReady(cb: () => void): () => void {
  if (atlasState === 'ready') {
    cb();
    return () => {};
  }
  readyListeners.add(cb);
  return () => readyListeners.delete(cb);
}

export function isAthleteAtlasReady(): boolean {
  return atlasState === 'ready' && loadedManifest !== null && mainPair !== null;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

function extractImagePixels(img: HTMLImageElement): {
  width: number;
  height: number;
  data: Uint8ClampedArray;
} {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const imgData = ctx.getImageData(0, 0, c.width, c.height);
  return { width: c.width, height: c.height, data: imgData.data };
}

/**
 * Inicia o carregamento assíncrono dos spritesheets 3D→2D gerados pelo Blender.
 * Seguro para chamar múltiplas vezes; no ambiente Node/Vitest sem `Image` ignora silenciosamente.
 */
export function preloadAthleteAtlas(): void {
  if (atlasState !== 'idle') return;
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;

  atlasState = 'loading';
  const baseUrl = `${import.meta.env.BASE_URL ?? '/'}assets/sprites/`;

  (async () => {
    try {
      const manifestRes = await fetch(`${baseUrl}manifest.json`);
      if (!manifestRes.ok) {
        throw new Error(`Manifest HTTP ${manifestRes.status}`);
      }
      const manifest = (await manifestRes.json()) as SpriteAtlasManifest;

      const [mainShadeImg, mainMaskImg] = await Promise.all([
        loadImage(`${baseUrl}athlete_shading.png`),
        loadImage(`${baseUrl}athlete_mask.png`),
      ]);
      const mainShade = extractImagePixels(mainShadeImg);
      const mainMask = extractImagePixels(mainMaskImg);

      mainPair = {
        width: mainShade.width,
        height: mainShade.height,
        shading: mainShade.data,
        mask: mainMask.data,
      };

      if (manifest.gkDive) {
        try {
          const [diveShadeImg, diveMaskImg] = await Promise.all([
            loadImage(`${baseUrl}gk_dive_shading.png`),
            loadImage(`${baseUrl}gk_dive_mask.png`),
          ]);
          const diveShade = extractImagePixels(diveShadeImg);
          const diveMask = extractImagePixels(diveMaskImg);
          divePair = {
            width: diveShade.width,
            height: diveShade.height,
            shading: diveShade.data,
            mask: diveMask.data,
          };
        } catch {
          divePair = null;
        }
      }

      // Carrega também o spritesheet dedicado do goleiro (sidestep + mergulho 5 frames)
      try {
        const gkManifestRes = await fetch(`${baseUrl}gk_manifest.json`);
        if (gkManifestRes.ok) {
          const gkMan = (await gkManifestRes.json()) as GoalkeeperAtlasManifest;
          const [gkShadeImg, gkMaskImg] = await Promise.all([
            loadImage(`${baseUrl}gk_shading.png`),
            loadImage(`${baseUrl}gk_mask.png`),
          ]);
          const gkShade = extractImagePixels(gkShadeImg);
          const gkMask = extractImagePixels(gkMaskImg);
          gkPair = {
            width: gkShade.width,
            height: gkShade.height,
            shading: gkShade.data,
            mask: gkMask.data,
          };
          loadedGkManifest = gkMan;
        }
      } catch {
        gkPair = null;
        loadedGkManifest = null;
      }

      loadedManifest = manifest;
      atlasState = 'ready';
      for (const listener of readyListeners) {
        listener();
      }
      readyListeners.clear();
    } catch {
      atlasState = 'failed';
    }
  })();
}

function buildTintedCanvas(pair: LoadedPair, palette: KitPalette, mirrorX = false): HTMLCanvasElement {
  const zoneColors: Record<KitZone, [number, number, number]> = {
    jersey: parseHexRgb(palette.jersey),
    shorts: parseHexRgb(palette.shorts),
    socks: parseHexRgb(palette.socks),
    boots: parseHexRgb(palette.boots),
    skin: parseHexRgb(palette.skin),
    hair: parseHexRgb(palette.hair),
    gloves: parseHexRgb(palette.gloves ?? palette.skin),
  };

  const canvas = document.createElement('canvas');
  canvas.width = pair.width;
  canvas.height = pair.height;
  const ctx = canvas.getContext('2d')!;
  const out = ctx.createImageData(pair.width, pair.height);
  const dst = out.data;
  const srcShade = pair.shading;
  const srcMask = pair.mask;

  const totalPixels = pair.width * pair.height;
  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    const alpha = srcShade[idx + 3];
    if (alpha < 10) {
      dst[idx + 3] = 0;
      continue;
    }

    const lum =
      (0.299 * srcShade[idx] + 0.587 * srcShade[idx + 1] + 0.114 * srcShade[idx + 2]) / 255;

    // Se a borda anti-aliased do shading tiver máscara fraca, busca o pixel vizinho mais próximo
    let maskIdx = idx;
    if (srcMask[idx + 3] < 40) {
      const px = i % pair.width;
      const py = (i - px) / pair.width;
      const neighbors = [
        px > 0 ? idx - 4 : -1,
        px + 1 < pair.width ? idx + 4 : -1,
        py > 0 ? idx - pair.width * 4 : -1,
        py + 1 < pair.height ? idx + pair.width * 4 : -1,
      ];
      for (const nIdx of neighbors) {
        if (nIdx >= 0 && srcMask[nIdx + 3] >= 40) {
          maskIdx = nIdx;
          break;
        }
      }
    }

    const zone = classifyMaskRgb(
      srcMask[maskIdx],
      srcMask[maskIdx + 1],
      srcMask[maskIdx + 2],
    );
    const [tr, tg, tb] = tintSpritePixel(lum, zoneColors[zone]);
    dst[idx] = tr;
    dst[idx + 1] = tg;
    dst[idx + 2] = tb;
    dst[idx + 3] = alpha;
  }

  ctx.putImageData(out, 0, 0);

  if (!mirrorX) return canvas;

  const flipped = document.createElement('canvas');
  flipped.width = pair.width;
  flipped.height = pair.height;
  const fctx = flipped.getContext('2d')!;
  fctx.translate(pair.width, 0);
  fctx.scale(-1, 1);
  fctx.drawImage(canvas, 0, 0);
  return flipped;
}

export function getAtlasAthleteSlice(
  palette: KitPalette,
  dir: Direction8,
  action: AnimAction,
  frame: number,
): SpriteSlice | null {
  preloadAthleteAtlas();
  if (!loadedManifest || !mainPair) return null;

  let sheet = tintedMainCache.get(palette.id);
  if (!sheet) {
    sheet = buildTintedCanvas(mainPair, palette, false);
    tintedMainCache.set(palette.id, sheet);
  }

  const rect = getAtlasCellRect(loadedManifest, dir, action, frame);
  return { image: sheet, ...rect };
}

export function getAtlasGoalkeeperDiveSlice(
  palette: KitPalette,
  dirX: number,
): SpriteSlice | null {
  preloadAthleteAtlas();
  if (!loadedManifest || !divePair) return null;

  const mirror = dirX < 0;
  const key = `${palette.id}:${mirror ? 'L' : 'R'}`;
  let sheet = tintedDiveCache.get(key);
  if (!sheet) {
    sheet = buildTintedCanvas(divePair, palette, mirror);
    tintedDiveCache.set(key, sheet);
  }

  return {
    image: sheet,
    sx: 0,
    sy: 0,
    sw: sheet.width,
    sh: sheet.height,
  };
}

/**
 * Retorna a célula do spritesheet dedicado do goleiro (idle 4f, sidestep 6f, dive 5f).
 * Todas as ações compartilham a mesma câmera ortográfica para zero salto de escala.
 */
export function getAtlasGoalkeeperSlice(
  palette: KitPalette,
  facing: 'S' | 'N',
  action: GoalkeeperAnimAction,
  frame: number,
): SpriteSlice | null {
  preloadAthleteAtlas();
  if (!loadedGkManifest || !gkPair) return null;

  let sheet = tintedGkCache.get(palette.id);
  if (!sheet) {
    sheet = buildTintedCanvas(gkPair, palette, false);
    tintedGkCache.set(palette.id, sheet);
  }

  const rect = getGoalkeeperAtlasCellRect(loadedGkManifest, facing, action, frame);
  return { image: sheet, ...rect };
}
