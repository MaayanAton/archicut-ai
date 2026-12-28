import { describe, expect, it } from 'vitest';
import { v2 } from '../../geometry/vec';
import { signedArea } from '../../site/poly';
import { linAt } from '../../site/prims';
import { TILE, type RoofKind } from '../../materials/roofTile';
import { CATALOG } from '../../materials/catalog';
import { newRoof } from '../../building/factories';
import { emptyBuilding } from '../../building/migrate';
import { roofGeom } from '../../building/roofs';
import type { Level, Roof } from '../../building/types';
import { coverRoof, type Cover, type CoverPiece } from './cover';

const level: Level = emptyBuilding('l').levels[0];
const roof = (o: Partial<Roof>): Roof => ({ ...newRoof('r', 'l', [v2(0, 0), v2(6000, 0), v2(6000, 4000), v2(0, 4000)], level), slope: 30, thickness: 200, overhang: 400, ...o });
const piecesOf = (r: Roof): CoverPiece[] => roofGeom(r, 0).prims.filter((p) => p.part === 'roof' && !p.on).map((p) => ({ poly: p.poly, ...(p.holes?.length ? { holes: p.holes } : {}), top: p.z1, thick: linAt(p.z1, p.poly[0]) - linAt(p.z0, p.poly[0]) }));
const lay = (r: Roof, kind: RoofKind, detail: 0 | 1 | 2 = 0, seed = 3): Cover | null => { const m = CATALOG.find((x) => x.id === `roof-${kind}`)!; return coverRoof(piecesOf(r), TILE[kind], { tw: m.w, th: m.h, detail, seed }); };
const box = (c: Cover) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < c.pos.length; i++) { const k = i % 3; b[k] = Math.min(b[k], c.pos[i]); b[k + 3] = Math.max(b[k + 3], c.pos[i]); } return b; };

describe('roof tiles', () => {
  const kinds = Object.keys(TILE) as RoofKind[];

  it('every kind covers a gable and a hip roof, with sound numbers', () => {
    for (const kind of kinds) for (const shape of ['gable', 'hip'] as const) {
      const c = lay(roof({ form: shape, shape: 'gable' }), kind)!, n = c.pos.length / 3;
      expect(c, `${kind} ${shape}`).not.toBeNull();
      expect(c.tiles).toBeGreaterThan(8);
      expect([c.nor.length / 3, c.uv.length / 2, c.col.length / 3]).toEqual([n, n, n]);
      expect(c.pos.every(Number.isFinite) && c.uv.every(Number.isFinite)).toBe(true);
      expect(c.idx.every((i) => i >= 0 && i < n)).toBe(true);
      for (let i = 0; i < c.nor.length; i += 3) expect(Math.abs(Math.hypot(c.nor[i], c.nor[i + 1], c.nor[i + 2]) - 1)).toBeLessThan(1e-3);
      expect(c.col.every((v) => v >= 0 && v <= 2)).toBe(true);
    }
  });

  it('the roof keeps its size: tiles reach only a little past its edges and over its surface', () => {
    for (const kind of kinds) for (const detail of [0, 2] as const) {
      const r = roof({ form: 'gable' }), top = Math.max(...piecesOf(r).flatMap((p) => p.poly.map((q) => linAt(p.top, q)))), c = lay(r, kind, detail)!, b = box(c);
      const xs = piecesOf(r).flatMap((p) => p.poly.map((q) => q.x)), ys = piecesOf(r).flatMap((p) => p.poly.map((q) => q.y));
      expect(Math.min(...xs) - b[0], kind).toBeLessThan(135);
      expect(b[3] - Math.max(...xs), kind).toBeLessThan(135);
      expect(Math.min(...ys) - b[1], kind).toBeLessThan(75);
      expect(b[4] - Math.max(...ys), kind).toBeLessThan(75);
      // Only the ridge tiles stand clearly over the drawn line.
      expect(b[5] - top, kind).toBeLessThan(110);
    }
  });

  it('whole tiles over the width and the length of a slope', () => {
    const c = lay(roof({ form: 'gable' }), 'marseille')!, m = CATALOG.find((x) => x.id === 'roof-marseille')!;
    const p = piecesOf(roof({ form: 'gable' }))[0], w = Math.max(...p.poly.map((q) => q.x)) - Math.min(...p.poly.map((q) => q.x)), h = (Math.max(...p.poly.map((q) => q.y)) - Math.min(...p.poly.map((q) => q.y))) * Math.hypot(1, p.top.cx, p.top.cy);
    expect(c.tiles).toBe(2 * Math.round(w / m.w) * Math.round((h + TILE.marseille.over) / m.h));
  });

  it('no tile lies over a roof window', () => {
    const plain = roof({ form: 'gable' }), r: Roof = { ...plain, windows: [{ id: 'w', kind: 'window', x: 0.5, y: 0.25, w: 900, h: 1200, color: '#333333' }] as Roof['windows'] };
    const pieces = piecesOf(r), holes = pieces.flatMap((p) => p.holes ?? []), c = lay(r, 'marseille')!;
    // The opening is a hole of its slope, or the slope is made of pieces around it.
    const area = (l: CoverPiece[]) => l.reduce((a, p) => a + Math.abs(signedArea(p.poly)) - (p.holes ?? []).reduce((x, h) => x + Math.abs(signedArea(h)), 0), 0);
    expect(area(piecesOf(plain)) - area(pieces)).toBeGreaterThan(500_000);
    const win = roofGeom(r, 0).prims.filter((p) => p.part === 'glass').flatMap((p) => p.poly), x0 = Math.min(...win.map((q) => q.x)) + 60, x1 = Math.max(...win.map((q) => q.x)) - 60, y0 = Math.min(...win.map((q) => q.y)) + 60, y1 = Math.max(...win.map((q) => q.y)) - 60;
    expect(holes.length + pieces.length).toBeGreaterThan(2);
    let over = 0;
    for (let i = 0; i < c.idx.length; i += 3) { let x = 0, y = 0; for (let k = 0; k < 3; k++) { x += c.pos[c.idx[i + k] * 3] / 3; y += c.pos[c.idx[i + k] * 3 + 1] / 3; } if (x > x0 && x < x1 && y > y0 && y < y1) over++; }
    expect(over).toBe(0);
  });

  it('a flat roof and a wall-like slope hold no tiles; a huge roof is drawn simply or not at all', () => {
    expect(lay(roof({ form: 'flat', shape: 'flat' }), 'marseille')).toBeNull();
    const big = lay({ ...roof({ form: 'gable' }), pts: [v2(0, 0), v2(60000, 0), v2(60000, 40000), v2(0, 40000)] }, 'pantile', 2);
    if (big) expect(big.idx.length / 3).toBeLessThan(1_150_000);
  }, 20000);

  it('the same roof always looks the same', () => {
    const a = lay(roof({ form: 'hip' }), 'mission', 1, 9)!, b = lay(roof({ form: 'hip' }), 'mission', 1, 9)!, o = lay(roof({ form: 'hip' }), 'mission', 1, 10)!;
    expect(b.pos).toEqual(a.pos); expect(b.col).toEqual(a.col); expect(o.col).not.toEqual(a.col);
  });
});
