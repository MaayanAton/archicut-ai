import { describe, expect, it } from 'vitest';
import { AROUND_USUAL } from './around61';
import { demoHouse } from './demo';
import { demoLuxuryHouse } from './demo4';
import { demoSeasideHouse } from './demo6';
import { buildModel } from './model';
import { type Outside, outsideOf, usualSide } from './outside';
import { BUILDING_TEMPLATES } from './templates6';
import { goals, planTour, standAt } from './tour';
import type { AroundSettings, BuildingData } from './types';
import { type Place, whereAt, type WalkWorld } from './walk';
import { houseWorld, onPlot } from './walkOut';
import { WalkPath } from './walker';

const set = (make: (id: () => string) => BuildingData, a: Partial<AroundSettings>) => {
  let n = 0;
  const d = make(() => `t${n++}`), m = buildModel(d);
  d.around = { ...AROUND_USUAL, on: true, garden: true, side: usualSide(d, m), ...a };
  const o = outsideOf(d, m) as Outside;
  return { d, m, o, w: houseWorld(d, m, o) };
};
/** Does a way lead through walls, fences or water? */
const clean = (w: WalkWorld, way: Place[]) => way.slice(1).every((q, i) => { const p = way[i], k = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 100)); for (let j = 0; j <= k; j++) { const t = j / k; if (!w.free(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, Math.max(p.z, q.z), false, 60)) return false; } return true; });
const house = (id: string) => (make: () => string) => BUILDING_TEMPLATES.find((t) => t.id === id)!.make(make);

describe('6.1 walking from the street into the house and its garden', () => {
  it('a tour begins in the street and ends in the garden, and never goes through a wall, a fence or a neighbour', () => {
    for (const [name, make, a] of [['demo', demoHouse, { look: 'modern' }], ['luxury', demoLuxuryHouse, { look: 'family', kind: 'city' }], ['sea', demoSeasideHouse, { look: 'med' }], ['new', house('house-modern'), { look: 'flowers', kind: 'rows' }]] as const) {
      const { d, m, o, w } = set(make, a as Partial<AroundSettings>), parts = planTour(d, m, w, o), stops = parts.flatMap((p) => p.stops);
      expect(stops[0].kind, name).toBe('street');
      expect(stops[1].kind, name).toBe('front');
      expect(stops.at(-1)!.kind, name).toBe('garden');
      expect(new Set(stops.map((s) => s.id)), name).toEqual(new Set(goals(d, m, o).flatMap((g) => g.list.map((x) => x.id))));
      expect(onPlot(o, stops[0].place), name).toBe(false);
      expect(onPlot(o, stops.at(-1)!.place), name).toBe(true);
      // All in one go: every room is reached from the street on foot.
      expect(parts, name).toHaveLength(1);
      for (const l of parts[0].legs) expect(clean(w, l.way), `${name}: ${JSON.stringify(l.way[0])}`).toBe(true);
      const path = new WalkPath(parts[0].legs, { eye: 1600, speed: 1400 });
      for (let t = 0; t < path.end; t += 0.1) { const c = path.at(t); expect(w.free(c.x, c.y, c.z - 1540, false, 40), `${name}: at ${t.toFixed(1)} s`).toBe(true); }
    }
  }, 60000);

  it('ways lead home from far away, and nobody walks on the roof of a car', () => {
    const { d, m, o, w } = set(demoHouse, { look: 'dry' }), [x0, y0, x1, y1] = w.bounds;
    expect(x1 - x0).toBeGreaterThan(100000);
    const room = standAt(d, m, w, goals(d, m, o)[0].list[0], 0, o)!;
    let came = 0;
    for (const [x, y] of [[x0 + 25000, (y0 + y1) / 2], [(x0 + x1) / 2, y1 - 25000], [x1 - 40000, y0 + 40000]]) {
      const from = w.near(x, y, 0, 8000), way = from && w.route(from, room.place);
      expect(way, `${x}, ${y}`).toBeTruthy();
      expect(whereAt(m, way!.at(-1)!).levelId).not.toBeNull();
      came++;
    }
    expect(came).toBe(3);
    for (const { e, s } of o.around!.model.items) if (s.car && e.geom.type === 'point') expect(w.free(e.geom.p.x, e.geom.p.y, 0)).toBe(false);
  }, 30000);

  it('without surroundings nothing changes, and the neighbours are only read once', () => {
    let n = 0;
    const d = demoHouse(() => `t${n++}`), m = buildModel(d), w = houseWorld(d, m, null);
    expect(houseWorld(d, m, null)).toBe(w);
    expect(goals(d, m).at(-1)!.list.map((g) => g.id)).not.toContain('street');
    const a = set(demoHouse, { look: 'modern' });
    expect(houseWorld(a.d, a.m, a.o)).toBe(a.w);
  });
});
