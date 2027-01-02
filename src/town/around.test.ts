import { describe, expect, it } from 'vitest';
import { intersection } from '../geometry/polybool';
import { type Vec2, v2 } from '../geometry/vec';
import { elementOutline, elementPath } from '../site/outline';
import { pointInPoly, polyArea, ribbon } from '../site/poly';
import type { SiteElement } from '../site/types';
import { AROUND_KINDS, type AroundPlace, type AroundSpec, neighbourhoodAround } from './around';

const ids = () => { let n = 0; return () => `n${n++}`; };
const turned = (pts: Vec2[], deg: number, dx = 0, dy = 0) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return pts.map((p) => v2(p.x * c - p.y * s + dx, p.x * s + p.y * c + dy)); };
const LOT = [v2(-10000, -14000), v2(10000, -14000), v2(10000, 14000), v2(-10000, 14000)], HOUSE = [v2(-6000, -8000), v2(6000, -8000), v2(6000, 2000), v2(-6000, 2000)];
const place = (o: Partial<AroundPlace> = {}): AroundPlace => ({ lot: LOT, house: HOUSE, open: [], ...o });
const spec = (o: Partial<AroundSpec> = {}): AroundSpec => ({ kind: 'villas', size: 2, side: -90, seed: 1, ...o });
const isHouse = (e: SiteElement) => e.kind.startsWith('house-');
const overlap = (a: Vec2[], b: Vec2[]) => intersection(a, b).reduce((s, r) => s + polyArea(r.outer) - r.holes.reduce((q, h) => q + polyArea(h), 0), 0);
const far = (a: Vec2[], b: Vec2[]) => { const box = (p: Vec2[]) => [Math.min(...p.map((q) => q.x)), Math.min(...p.map((q) => q.y)), Math.max(...p.map((q) => q.x)), Math.max(...p.map((q) => q.y))], x = box(a), y = box(b); return x[0] > y[2] || y[0] > x[2] || x[1] > y[3] || y[1] > x[3]; };

describe('the neighbourhood around a project', () => {
  for (const kind of AROUND_KINDS) for (const size of [1, 2, 3] as const) it(`${kind} ${size}: houses stand clear of each other, of the streets and of the project`, () => {
    const a = neighbourhoodAround(place(), spec({ kind, size, seed: size * 7 }), ids()), houses = a.elements.filter(isHouse).map((e) => elementOutline(e));
    expect(a.houses).toBe(houses.length);
    expect(houses.length).toBeGreaterThanOrEqual(size === 1 ? 9 : 17);
    const roads = a.elements.filter((e) => e.kind === 'road').map((e) => ribbon(elementPath(e), e.params.width + 2 * e.params.sidewalk - 40));
    houses.forEach((h, i) => {
      houses.forEach((q, j) => { if (j > i && !far(h, q)) expect(overlap(h, q)).toBeLessThan(1); });
      for (const r of roads) if (!far(h, r)) expect(overlap(h, r)).toBeLessThan(1);
      if (!far(h, LOT)) expect(overlap(h, LOT)).toBeLessThan(1);
    });
    // Nothing is put on the plot of the project.
    for (const e of a.elements) { const o = elementOutline(e); if (o.length > 2 && !/^(tree|shrub|palm)/.test(e.kind) && !far(o, LOT)) expect([e.kind, Math.round(overlap(o, LOT) / 1e4)]).toEqual([e.kind, 0]); }
    for (const e of a.elements) for (const p of elementPath(e)) { expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true); expect(Math.hypot(p.x - a.center.x, p.y - a.center.y)).toBeLessThan(a.radius + 8000); }
    expect(new Set(a.elements.map((e) => e.id)).size).toBe(a.elements.length);
  });

  it('comes out the same for the same numbers, and otherwise for another seed', () => {
    const a = neighbourhoodAround(place(), spec(), ids()), b = neighbourhoodAround(place(), spec(), ids()), c = neighbourhoodAround(place(), spec({ seed: 2 }), ids());
    expect(b).toEqual(a);
    expect(c.elements).not.toEqual(a.elements);
  });

  it('leaves the direction of the view open', () => {
    for (const dir of [90, 180, 0, -90]) for (const size of [1, 2] as const) {
      const a = neighbourhoodAround(place({ open: [dir] }), spec({ size }), ids()), c = v2(0, -3000);
      for (const h of a.elements.filter(isHouse)) for (const p of elementOutline(h)) {
        const turn = Math.abs((((((Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI - dir + 180) % 360) + 360) % 360) - 180);
        expect(turn, `${dir} ${size}`).toBeGreaterThan(20);
      }
      expect(a.houses).toBeGreaterThan(4);
    }
  });

  it('follows the edge of a turned plot, and lays a plot around a house without one', () => {
    const t = neighbourhoodAround(place({ lot: turned(LOT, 25, 40000, 7000), house: turned(HOUSE, 25, 40000, 7000) }), spec(), ids()), street = t.elements.find((e) => e.kind === 'road')!;
    const path = elementPath(street), dirs = path.slice(1).map((p, i) => ({ l: Math.hypot(p.x - path[i].x, p.y - path[i].y), a: (Math.atan2(p.y - path[i].y, p.x - path[i].x) * 180) / Math.PI })).sort((x, y) => y.l - x.l);
    expect((((dirs[0].a - 25) % 90) + 90) % 90).toBeLessThan(0.1);
    const f = neighbourhoodAround(place({ lot: [] }), spec({ side: 0 }), ids()), xs = f.lot.map((p) => p.x), ys = f.lot.map((p) => p.y);
    expect(f.lot).toHaveLength(4);
    expect(Math.max(...xs)).toBe(12000); // six metres of front garden towards the street on the right
    expect(Math.min(...xs)).toBeLessThanOrEqual(-13000);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThanOrEqual(18000);
  });

  it('leaves no empty strip behind a short plot, and no neighbour on a deep one', () => {
    const lot = (d: number) => [v2(-9000, -9000), v2(9000, -9000), v2(9000, d - 9000), v2(-9000, d - 9000)], of = (d: number) => neighbourhoodAround(place({ lot: lot(d) }), spec(), ids()).elements;
    const lawnAt = (l: SiteElement[], p: Vec2) => l.some((e) => e.kind === 'lawn' && pointInPoly(p, elementOutline(e)));
    // 16 m deep among plots of 27 m and more.
    const short = of(16000); for (const y of [7500, 9000, 11000]) for (const x of [-8000, 0, 8000]) expect(lawnAt(short, v2(x, y))).toBe(true);
    const deep = of(52000); for (const e of deep.filter(isHouse)) expect(overlap(elementOutline(e), lot(52000))).toBeLessThan(1);
    // Beside the deep plot, behind the shorter plots of the neighbours.
    for (const x of [-12000, 12000]) expect(lawnAt(deep, v2(x, 41500))).toBe(true);
  });

  it('parks cars on driveways and in bays, none of them in a house', () => {
    const a = neighbourhoodAround(place(), spec({ kind: 'rows' }), ids()), houses = a.elements.filter(isHouse).map((e) => elementOutline(e)), cars = a.elements.filter((e) => e.kind.startsWith('car-'));
    expect(cars.length).toBeGreaterThan(25);
    for (const c of cars) for (const h of houses) { const o = elementOutline(c); if (!far(o, h)) expect(overlap(o, h) / polyArea(o)).toBeLessThan(0.1); }
  });
});
