import { describe, expect, it } from 'vitest';
import { leafLevels } from './sheet';

/** A sheet of 2 × 2 cards, 64 pixels each: a round leaf, thin needles, a full card and an empty one. */
function sheet() {
  const n = 128, col = new Uint8Array(n * n * 4), nor = new Uint8Array(n * n * 4).fill(128);
  const put = (x: number, y: number, a: number) => { const p = (y * n + x) * 4; col[p] = a ? 60 : 0; col[p + 1] = a ? 120 : 0; col[p + 2] = a ? 30 : 0; col[p + 3] = a; };
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    put(x, y, Math.hypot(x - 31.5, y - 31.5) < 24 ? 255 : 0);
    put(64 + x, y, x % 4 === 0 ? 255 : 0);
    put(x, 64 + y, 255);
    put(64 + x, 64 + y, 0);
  }
  return { n, col, nor };
}
/** The share of a card that is drawn when everything under half opacity is cut away. */
const drawn = (c: Uint8Array, n: number, cx: number, cy: number) => {
  const w = n / 2; let k = 0;
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) if (c[((cy * w + y) * n + cx * w + x) * 4 + 3] >= 128) k++;
  return k / (w * w);
};

describe('smaller copies of the sheet of leaves', () => {
  const s = sheet(), levels = leafLevels(s.col, s.nor, s.n, 2);

  it('halve in size down to a single pixel', () => {
    expect(levels.map((l) => l.n)).toEqual([128, 64, 32, 16, 8, 4, 2, 1]);
    for (const l of levels) { expect(l.col).toHaveLength(l.n * l.n * 4); expect(l.slope).toHaveLength(l.n * l.n * 2); }
  });

  it('keep the covered share of every card, so that a tree does not grow thin far away', () => {
    for (const l of levels.slice(0, 4)) {
      expect(Math.abs(drawn(l.col, l.n, 0, 0) - drawn(s.col, s.n, 0, 0))).toBeLessThan(0.08);
      expect(drawn(l.col, l.n, 0, 1)).toBe(1);
      expect(drawn(l.col, l.n, 1, 1)).toBe(0);
    }
    // Plain averages would make the needles (a quarter of their card) vanish at the next size.
    expect(drawn(levels[1].col, 64, 1, 0)).toBeGreaterThan(0.2);
  });

  it('give empty places the colour of the leaves, so that no edge turns dark', () => {
    const { n, col } = levels[2];
    for (const [x, y] of [[0, 0], [n - 1, n - 1]]) {
      const p = (y * n + x) * 4;
      expect(col[p + 1]).toBeGreaterThan(90);
      expect(col[p + 1]).toBeGreaterThan(col[p]); expect(col[p]).toBeGreaterThan(col[p + 2]);
    }
  });

  it('a flat leaf has no slope', () => {
    for (const l of levels) for (const v of l.slope) expect(Math.abs(v - 127.5)).toBeLessThan(2);
  });
});
