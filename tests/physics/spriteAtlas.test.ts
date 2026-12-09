import { describe, expect, it } from 'vitest';
import rawManifest from '../../public/assets/sprites/manifest.json';
import rawGkManifest from '../../public/assets/sprites/gk_manifest.json';
import {
  classifyMaskRgb,
  getAtlasCellRect,
  getGoalkeeperAtlasCellRect,
  parseHexRgb,
  tintSpritePixel,
  type GoalkeeperAtlasManifest,
  type SpriteAtlasManifest,
} from '@/engine/renderer/spriteAtlas';

describe('Blender 3D-to-2D athlete sprite atlas and RGB kit mask', () => {
  it('classifies all 7 kit mask zones accurately including slight PNG compression variance', () => {
    expect(classifyMaskRgb(255, 0, 0)).toBe('jersey');
    expect(classifyMaskRgb(245, 12, 8)).toBe('jersey');
    expect(classifyMaskRgb(0, 255, 0)).toBe('shorts');
    expect(classifyMaskRgb(0, 0, 255)).toBe('socks');
    expect(classifyMaskRgb(255, 255, 0)).toBe('boots');
    expect(classifyMaskRgb(0, 255, 255)).toBe('skin');
    expect(classifyMaskRgb(255, 0, 255)).toBe('hair');
    expect(classifyMaskRgb(255, 255, 255)).toBe('gloves');
  });

  it('tints club kit colors proportionally to 3D shading luminance without overflowing RGB bounds', () => {
    const yellow = parseHexRgb('#f4c41f');
    expect(yellow).toEqual([244, 196, 31]);

    const darkShadow = tintSpritePixel(0.2, yellow);
    const sunlit = tintSpritePixel(0.95, yellow);

    expect(sunlit[0]).toBeGreaterThan(darkShadow[0]);
    expect(sunlit[1]).toBeGreaterThan(darkShadow[1]);
    for (const ch of [...darkShadow, ...sunlit]) {
      expect(ch).toBeGreaterThanOrEqual(0);
      expect(ch).toBeLessThanOrEqual(255);
    }
  });

  it('loads the generated Blender manifest and resolves valid 8-dir action cell rects', () => {
    const manifest = rawManifest as unknown as SpriteAtlasManifest;

    expect(manifest.athlete.directions).toEqual(['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE']);
    expect(manifest.athlete.actions.idle.frames).toBe(4);
    expect(manifest.athlete.actions.jog.frames).toBe(6);
    expect(manifest.athlete.actions.run.frames).toBe(6);
    expect(manifest.athlete.actions.jockey.frames).toBe(4);
    expect(manifest.athlete.actions.kick.frames).toBe(3);
    expect(manifest.athlete.actions.pass.frames).toBe(3);
    expect(manifest.athlete.actions.receive.frames).toBe(3);
    expect(manifest.athlete.actions.header.frames).toBe(4);
    expect(manifest.athlete.actions.tackle_stand.frames).toBe(3);
    expect(manifest.athlete.actions.tackle_slide.frames).toBe(4);
    expect(manifest.athlete.actions.throw_in.frames).toBe(3);
    expect(manifest.gkDive).not.toBeNull();

    const runNorthF2 = getAtlasCellRect(manifest, 'N', 'run', 2);
    expect(runNorthF2).toEqual({
      sx: (manifest.athlete.actions.run.startCol + 2) * manifest.athlete.cellWidth,
      sy: 6 * manifest.athlete.cellHeight,
      sw: manifest.athlete.cellWidth,
      sh: manifest.athlete.cellHeight,
    });

    const kickEastWrap = getAtlasCellRect(manifest, 'E', 'kick', 4);
    expect(kickEastWrap.sx).toBe(
      (manifest.athlete.actions.kick.startCol + 1) * manifest.athlete.cellWidth,
    );
    expect(kickEastWrap.sy).toBe(0);
  });

  it('loads the dedicated goalkeeper manifest and maps sidestep and 5-frame dives cleanly', () => {
    const gkManifest = rawGkManifest as unknown as GoalkeeperAtlasManifest;

    expect(gkManifest.directions).toEqual(['S', 'N']);
    expect(gkManifest.actions.idle.frames).toBe(4);
    expect(gkManifest.actions.sidestep_right.frames).toBe(6);
    expect(gkManifest.actions.sidestep_left.frames).toBe(6);
    expect(gkManifest.actions.dive_right.frames).toBe(5);
    expect(gkManifest.actions.dive_left.frames).toBe(5);
    expect(gkManifest.actions.run_forward.frames).toBe(4);
    expect(gkManifest.actions.catch.frames).toBe(4);
    expect(gkManifest.actions.smother.frames).toBe(4);
    expect(gkManifest.actions.throw.frames).toBe(3);
    expect(gkManifest.actions.drop_kick.frames).toBe(3);

    const diveRightMid = getGoalkeeperAtlasCellRect(gkManifest, 'S', 'dive_right', 2);
    expect(diveRightMid).toEqual({
      sx: (gkManifest.actions.dive_right.startCol + 2) * gkManifest.cellWidth,
      sy: 0,
      sw: gkManifest.cellWidth,
      sh: gkManifest.cellHeight,
    });
  });
});
