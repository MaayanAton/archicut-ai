import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../geometry/vec';
import { elementOutline } from '../site/outline';
import { pointInPoly } from '../site/poly';
import { AROUND_KINDS } from './around';
import { type OwnHouse, ownGarden, type OwnPlot } from './own';

const sq = (a: number, b: number, c: number, d: number): Vec2[] => [{ x: a, y: b }, { x: c, y: b }, { x: c, y: d }, { x: a, y: d }];
const plot: OwnPlot = { o: { x: 0, y: -15000 }, rot: 0, w: 24000, d: 30000, lot: sq(-12000, -15000, 12000, 15000), walk: 2400, shared: ['left', 'right'], open: [] };
const house = (o: Partial<OwnHouse> = {}): OwnHouse => ({ walls: [sq(-6000, -6000, 6000, 4000)], things: [], door: { c: { x: 0, y: -6000 }, out: { x: 0, y: -1 }, w: 1100 }, glass: [{ c: { x: 1000, y: 4000 }, out: { x: 0, y: 1 }, w: 3000 }], ...o });
const make = (p: OwnPlot, h: OwnHouse, kind = 'villas', seed = 1) => { let n = 0; return ownGarden(p, h, kind, seed, () => `g${n++}`); };
const line = (els: ReturnType<typeof make>) => { const e = els.find((x) => x.kind === 'path')!; return e.geom.type === 'line' ? e.geom.pts : []; };
/** Does a way pass through a shape? */
const through = (pts: Vec2[], poly: Vec2[]) => pts.slice(1).some((b, i) => { const a = pts[i], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 100); return Array.from({ length: n + 1 }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n })).some((q) => pointInPoly(q, poly)); });

describe('6.1 the garden of the project itself', () => {
  it('leads straight from the street to a door that looks there', () => {
    const p = line(make(plot, house()));
    expect(p).toHaveLength(2); expect(p[0]).toEqual({ x: 0, y: -6000 }); expect(p[1]).toEqual({ x: 0, y: -15000 });
  });
  it('goes around the house, and around what stands in its way', () => {
    const inner = sq(-5950, -5950, 5950, 3950), pool = sq(-11000, -5000, -7500, 1000);
    for (const door of [{ c: { x: 0, y: 4000 }, out: { x: 0, y: 1 }, w: 1000 }, { c: { x: -6000, y: 0 }, out: { x: -1, y: 0 }, w: 1000 }, { c: { x: 6000, y: 0 }, out: { x: 1, y: 0 }, w: 1000 }]) {
      const p = line(make(plot, house({ door, things: [pool] })));
      expect(p.length).toBeGreaterThan(2); expect(p[p.length - 1].y).toBe(-15000);
      expect(through(p, inner)).toBe(false); expect(through(p, pool)).toBe(false);
    }
  });
  it('has a place for a car with a lowered kerb, clear of the path and the house', () => {
    const els = make(plot, house()), ramp = els.find((e) => e.kind === 'curb-ramp')!, x = ramp.geom.type === 'point' ? ramp.geom.p.x : 0;
    expect(Math.abs(x)).toBeGreaterThan(2500);
    const car = els.find((e) => e.kind.startsWith('car'));
    if (car) for (const q of elementOutline(car)) expect(pointInPoly(q, sq(-6000, -6000, 6000, 4000))).toBe(false);
  });
  it('leaves the owner\'s things and the view free', () => {
    const pool = sq(-4000, 7000, 4000, 11000), open: OwnPlot = { ...plot, open: ['back'] };
    for (const seed of [1, 2, 3, 4]) for (const kind of AROUND_KINDS) {
      const els = make(open, house({ things: [pool] }), kind, seed);
      for (const e of els) if (e.geom.type === 'point' && /^(tree|palm|shrub|agave|flowers|grass)/.test(e.kind)) {
        const q = e.geom.p;
        expect(pointInPoly(q, pool)).toBe(false); expect(pointInPoly(q, sq(-6000, -6000, 6000, 4000))).toBe(false); expect(pointInPoly(q, plot.lot)).toBe(true);
        if (/^(tree|palm)/.test(e.kind) && q.y > 4000) expect(Math.abs(q.x)).toBeGreaterThan(8000);
      }
      expect(els.some((e) => /^(hedge|wall|fence)/.test(e.kind) && e.geom.type === 'line' && e.geom.pts.every((q) => q.y > 14000))).toBe(false);
    }
  });
  it('is the same for the same numbers, and another one for another number', () => {
    expect(make(plot, house())).toEqual(make(plot, house())); expect(make(plot, house(), 'villas', 2)).not.toEqual(make(plot, house()));
  });
  it('takes a plot of any shape and a house without doors', () => {
    const lot = [{ x: -12000, y: -15000 }, { x: 9000, y: -15000 }, { x: 13000, y: 9000 }, { x: -3000, y: 15000 }], els = make({ ...plot, lot, shared: [], walk: 0 }, house({ door: null, glass: [] }), 'stone');
    expect(els.some((e) => e.kind === 'path')).toBe(false); expect(els.some((e) => e.kind === 'curb-ramp')).toBe(false); expect(els[0].kind).toBe('lawn');
    for (const e of els) if (e.geom.type === 'point' && e.kind.startsWith('tree')) expect(pointInPoly(e.geom.p, lot)).toBe(true);
  });
});
