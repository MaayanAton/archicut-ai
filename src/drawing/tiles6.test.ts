import { describe, expect, it } from 'vitest';
import { planTiles, tileMarks } from './tiles6';

describe('6.0 A4 tiling of a big sheet', () => {
  it('covers every point of the sheet at true size, with the agreed overlap between neighbours', () => {
    for (const paper of [{ w: 841, h: 594 }, { w: 594, h: 420 }, { w: 420, h: 297 }, { w: 594, h: 841 }]) {
      const t = planTiles(paper);
      expect(t.tiles.length).toBe(t.cols * t.rows);
      for (let x = 0; x <= paper.w; x += paper.w / 40) for (let y = 0; y <= paper.h; y += paper.h / 40)
        expect(t.tiles.some((q) => x >= q.x0 - 1e-6 && x <= q.x0 + t.useW + 1e-6 && y >= q.y0 - 1e-6 && y <= q.y0 + t.useH + 1e-6), `${paper.w}×${paper.h} at ${x},${y}`).toBe(true);
      const a = t.tiles.find((q) => q.r === 0 && q.c === 0)!, b = t.tiles.find((q) => q.r === 0 && q.c === 1);
      if (b) expect(a.x0 + t.useW - b.x0).toBeCloseTo(t.overlap, 6);
      // the window plus margins fits an A4 page
      expect(t.useW + 2 * t.margin).toBeLessThanOrEqual(t.pageW);
      expect(t.useH + 2 * t.margin).toBeLessThanOrEqual(t.pageH);
    }
  });

  it('chooses the page orientation that needs fewer pages', () => {
    expect(planTiles({ w: 841, h: 594 }).tiles.length).toBe(15);
    expect(planTiles({ w: 420, h: 297 }).tiles.length).toBe(4);
    expect(planTiles({ w: 420, h: 297 }).landscape).toBe(true);
  });

  it('labels each page by its place and draws cut lines only where a page is laid over another', () => {
    const t = planTiles({ w: 594, h: 420 });
    expect(t.tiles.map((q) => q.label)).toContain('A1');
    const first = tileMarks(t, t.tiles[0], 'גיליון'), second = tileMarks(t, t.tiles[1], 'גיליון');
    expect(first).toContain(`דף A1 (1 מתוך ${t.tiles.length})`);
    expect(first.includes('חיתוך')).toBe(false);
    expect(second.includes('חיתוך')).toBe(true);
    expect(first).toContain('50 מ״מ');
  });
});
