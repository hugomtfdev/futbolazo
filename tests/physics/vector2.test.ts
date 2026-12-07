import { describe, expect, it } from 'vitest';
import { add, distance, length, normalize, scale, sub, vec2 } from '@/engine/physics/vector2';

describe('vector2 math primitives', () => {
  it('adds and subtracts vectors accurately', () => {
    expect(add(vec2(3, 4), vec2(1, -2))).toEqual({ x: 4, y: 2 });
    expect(sub(vec2(5, 7), vec2(2, 3))).toEqual({ x: 3, y: 4 });
  });

  it('scales, measures length, distance and normalizes safely', () => {
    expect(scale(vec2(2, -3), 2)).toEqual({ x: 4, y: -6 });
    expect(length(vec2(3, 4))).toBe(5);
    expect(distance(vec2(0, 0), vec2(6, 8))).toBe(10);
    expect(normalize(vec2(0, 0))).toEqual({ x: 0, y: 0 });

    const unit = normalize(vec2(3, 4));
    expect(unit.x).toBeCloseTo(0.6);
    expect(unit.y).toBeCloseTo(0.8);
  });
});
