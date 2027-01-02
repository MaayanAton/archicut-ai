import { describe, expect, it } from 'vitest';
import { LIT, mostFor } from './light/eye';
import { typical } from './meter';

describe('6.1 the light meter of a photo', () => {
  it('takes the typical brightness, without the darkest and the brightest parts', () => {
    const wall = Array.from({ length: 84 }, () => -2), lamp = Array.from({ length: 8 }, () => 10), black = Array.from({ length: 8 }, () => -12);
    expect(typical([...wall, ...lamp, ...black])).toBeCloseTo(-2, 6);
    expect(typical([...lamp, ...wall, ...black])).toBeCloseTo(-2, 6);
  });
  it('nothing at all has no brightness', () => {
    expect(typical([])).toBeNull();
    expect(typical([-16, -16, -16])).toBeNull();
  });
  it('by night a photo lets in less extra light than by day: night stays night', () => {
    expect(mostFor(true, 0)).toBe(mostFor(false, 0));
    expect(mostFor(true, 1)).toBeLessThan(mostFor(true, 0));
    expect(mostFor(false, 1)).toBeLessThan(mostFor(true, 1));
    expect(LIT).toBeGreaterThan(0);
  });
});
