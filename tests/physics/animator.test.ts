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

  it('resolves all M3 field actions: header, slide/stand tackle, pass, throw_in, receive, jockey, jog, and animated idle', () => {
    expect(resolvePlayerAnim(2, 0, 0, { headerJumpTimer: 0.3 })).toEqual({
      action: 'header',
      frame: 0,
    });
    expect(
      resolvePlayerAnim(8, 0, 0, { tackleTimer: 0.25, tackleKind: 'slide' }),
    ).toEqual({
      action: 'tackle_slide',
      frame: 1,
    });
    expect(
      resolvePlayerAnim(6, 0, 0, { tackleTimer: 0.18, tackleKind: 'stand' }),
    ).toEqual({
      action: 'tackle_stand',
      frame: 0,
    });
    expect(
      resolvePlayerAnim(2, 0, 0.15, { kickAnimKind: 'throw_in' }),
    ).toEqual({
      action: 'throw_in',
      frame: 1,
    });
    expect(resolvePlayerAnim(4, 0, 0.2, { kickAnimKind: 'pass' })).toEqual({
      action: 'pass',
      frame: 0,
    });
    expect(resolvePlayerAnim(3, 0, 0, { firstTouchTimer: 0.15 })).toEqual({
      action: 'receive',
      frame: 0,
    });
    expect(resolvePlayerAnim(3, 2, 0, { gait: 'jockey' }).action).toBe('jog');
    expect(resolvePlayerAnim(4.5, 2, 0, { gait: 'jockey' }).action).toBe('run');
    expect(resolvePlayerAnim(3.2, 2, 0, { gait: 'jog' }).action).toBe('jog');
    expect(resolvePlayerAnim(0, 0, 0, { time: 1.0 }).action).toBe('idle');
    expect(resolvePlayerAnim(0, 0, 0, { time: 1.0 }).frame).toBeGreaterThan(0);
  });
});
