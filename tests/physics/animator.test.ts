import { describe, expect, it } from 'vitest';
import { angleToDir8, resolvePlayerAnim } from '@/engine/renderer/animator';

describe('8-direction character animator', () => {
  it('maps radians accurately to all 8 compass directions', () => {
    expect(angleToDir8(0)).toBe('E');
    expect(angleToDir8(Math.PI * 0.25)).toBe('SE');
    expect(angleToDir8(Math.PI * 0.5)).toBe('S');
    expect(angleToDir8(Math.PI * 0.75)).toBe('SW');
    expect(angleToDir8(Math.PI)).toBe('W');
    expect(angleToDir8(-Math.PI * 0.75)).toBe('NW');
    expect(angleToDir8(-Math.PI * 0.5)).toBe('N');
    expect(angleToDir8(-Math.PI * 0.25)).toBe('NE');
  });

  it('prioritizes kick animation, then 6-frame run cycle, then idle', () => {
    expect(resolvePlayerAnim(0, 0, 0)).toEqual({ action: 'idle', frame: 0 });

    const run = resolvePlayerAnim(6.5, 2.1, 0);
    expect(run.action).toBe('run');
    expect(run.frame).toBeGreaterThanOrEqual(0);
    expect(run.frame).toBeLessThan(6);

    const kickStart = resolvePlayerAnim(5, 1, 0.26);
    const kickImpact = resolvePlayerAnim(5, 1, 0.14);
    const kickFollow = resolvePlayerAnim(5, 1, 0.03);
    expect(kickStart).toEqual({ action: 'kick', frame: 0 });
    expect(kickImpact).toEqual({ action: 'kick', frame: 1 });
    expect(kickFollow).toEqual({ action: 'kick', frame: 2 });
  });
});
