import { describe, expect, it } from 'vitest';
import { PITCH } from '@/engine/match/pitch';
import {
  computeGoalGeometry,
  computeNetDisplacement,
  PROJECTION_25D,
  project25D,
  projectSunShadow,
} from '@/engine/renderer/goalRenderer';

describe('2.5D orthographic goal projection (North and South goals)', () => {
  it('lifts elevated Z coordinates upward (-Y) consistently in both North and South goals', () => {
    const north = computeGoalGeometry(PITCH.topGoal);
    const south = computeGoalGeometry(PITCH.bottomGoal);

    const expectedLift = PITCH.goalHeight * PROJECTION_25D.Z_LIFT;

    // Gol Norte: travessão (flt/frt) projeta para cima da linha do gol (y = 0)
    expect(north.flb.y).toBe(0);
    expect(north.flt.y).toBeCloseTo(-expectedLift, 4);
    expect(north.frt.y).toBeCloseTo(-expectedLift, 4);

    // Gol Sul: câmera mantém mesma inclinação olhando para o Norte, logo o travessão
    // também projeta para cima (sobre a pequena área, y < 105) e o teto da rede desce até atrás da linha
    expect(south.flb.y).toBe(PITCH.height);
    expect(south.flt.y).toBeCloseTo(PITCH.height - expectedLift, 4);
    expect(south.frt.y).toBeCloseTo(PITCH.height - expectedLift, 4);
    expect(south.blt.y).toBeGreaterThan(south.flt.y);
    expect(south.blb.y).toBe(PITCH.bottomGoal.backY);
  });

  it('preserves official FIFA goal width and depth proportions without distortion', () => {
    const north = computeGoalGeometry(PITCH.topGoal);
    const south = computeGoalGeometry(PITCH.bottomGoal);

    expect(north.frb.x - north.flb.x).toBeCloseTo(PITCH.goalWidth, 4);
    expect(south.frb.x - south.flb.x).toBeCloseTo(PITCH.goalWidth, 4);
    expect(Math.abs(north.blb.y - north.flb.y)).toBeCloseTo(PITCH.goalDepth, 4);
    expect(Math.abs(south.blb.y - south.flb.y)).toBeCloseTo(PITCH.goalDepth, 4);

    // Estacas externas ficam fora da largura dos postes
    expect(north.stanchionLBase.x).toBeLessThan(north.flb.x);
    expect(north.stanchionRBase.x).toBeGreaterThan(north.frb.x);
  });

  it('projects consistent bottom-right sunlight shadows for both goals', () => {
    const north = computeGoalGeometry(PITCH.topGoal);
    const south = computeGoalGeometry(PITCH.bottomGoal);

    expect(north.shadowFlt.x).toBeGreaterThan(north.flb.x);
    expect(north.shadowFlt.y).toBeGreaterThan(north.flb.y);
    expect(south.shadowFlt.x).toBeGreaterThan(south.flb.x);
    expect(south.shadowFlt.y).toBeGreaterThan(south.flb.y);

    const p = project25D(10, 20, 2);
    const s = projectSunShadow(10, 20, 2);
    expect(p.x).toBe(10);
    expect(p.y).toBeCloseTo(20 - 2 * PROJECTION_25D.Z_LIFT, 4);
    expect(s.x).toBeCloseTo(10 + 2 * PROJECTION_25D.SUN_DX, 4);
    expect(s.y).toBeCloseTo(20 + 2 * PROJECTION_25D.SUN_DY, 4);
  });

  it('computes localized net bulge peaking near impact point and pinned at posts', () => {
    const atLeftPost = computeNetDisplacement(0, 0.3, 1.0, 0.05);
    const atRightPost = computeNetDisplacement(1, 0.3, 1.0, 0.05);
    const nearImpact = computeNetDisplacement(0.3, 0.3, 1.0, 0.05);
    const farFromImpact = computeNetDisplacement(0.85, 0.3, 1.0, 0.05);

    expect(Math.abs(atLeftPost)).toBeLessThan(1e-6);
    expect(Math.abs(atRightPost)).toBeLessThan(1e-6);
    expect(nearImpact).toBeGreaterThan(farFromImpact);
    expect(computeNetDisplacement(0.5, 0.5, 0, 1)).toBe(0);
  });
});
