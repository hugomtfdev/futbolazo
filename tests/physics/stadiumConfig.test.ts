import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import {
  computeStadiumDimensions,
  STADIUM_LAYOUT,
} from '@/engine/renderer/stadiumRenderer';

describe('HD Brazilian stadium layout and turf dimensions', () => {
  it('bakes the stadium at high density (24 px/m) covering the full pitch plus margins', () => {
    const dims = computeStadiumDimensions();

    expect(STADIUM_LAYOUT.BAKED_PPM).toBeGreaterThanOrEqual(24);
    expect(dims.worldWidth).toBe(
      PITCH.width + STADIUM_LAYOUT.EXTRA_LEFT + STADIUM_LAYOUT.EXTRA_RIGHT,
    );
    expect(dims.worldHeight).toBe(
      PITCH.height + STADIUM_LAYOUT.EXTRA_TOP + STADIUM_LAYOUT.EXTRA_BOTTOM,
    );
    expect(dims.widthPx).toBe(dims.worldWidth * STADIUM_LAYOUT.BAKED_PPM);
    expect(dims.heightPx).toBe(dims.worldHeight * STADIUM_LAYOUT.BAKED_PPM);
  });

  it('keeps ad boards and stands safely clear of both North and South goal depth', () => {
    // A margem do gramado externo precisa comportar a profundidade do gol (2.4m) + estacas + folga
    expect(STADIUM_LAYOUT.TURF_PAD_TOP).toBeGreaterThan(PITCH.goalDepth + 2);
    expect(STADIUM_LAYOUT.TURF_PAD_BOTTOM).toBeGreaterThan(PITCH.goalDepth + 2);

    // As placas e arquibancadas ficam atrás da margem do gramado sem invadir o campo nem os gols
    const adBoardOuterDist =
      STADIUM_LAYOUT.TURF_PAD_TOP +
      STADIUM_LAYOUT.AD_BOARD_OFFSET +
      STADIUM_LAYOUT.AD_BOARD_HEIGHT;
    expect(STADIUM_LAYOUT.STAND_OFFSET_Y).toBeGreaterThanOrEqual(adBoardOuterDist);
    expect(STADIUM_LAYOUT.STAND_OFFSET_X).toBeGreaterThan(STADIUM_LAYOUT.TURF_PAD_X + 2);
  });

  it('positions home and away technical benches symmetrically around midfield', () => {
    expect(STADIUM_LAYOUT.BENCH_Y_OFFSETS).toHaveLength(2);
    expect(STADIUM_LAYOUT.BENCH_Y_OFFSETS[0]).toBe(-STADIUM_LAYOUT.BENCH_Y_OFFSETS[1]);
  });
});
