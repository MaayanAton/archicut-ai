import { describe, expect, it } from 'vitest';
import { emptySite } from '../site/migrate';
import { makeElement } from '../site/library';
import { buildSiteModel, computeSection } from '../site/section';
import { elementGroup } from '../site/three';
import { fillParking, furnishStreet, parkCars } from '../site/urban';
import type { SiteData } from '../site/types';
import { localToWorld, pointInPoly, polyArea } from '../site/poly';
import { type Vec2, v2 } from '../geometry/vec';
import { CAR_BODIES, type Car, carBody, carFar, carKind, carMesh, carOf, carParts, carPlan, CARS } from './cars';
import type { Detail } from './mesh';

const usual = (body: (typeof CAR_BODIES)[number]): Car => ({ body, color: '#c6c9cb', w: CARS[body].W, d: CARS[body].L, h: CARS[body].H });
const site = (elements: SiteData['elements']): SiteData => ({ ...emptySite(), elements });
let n = 0;
const id = () => `c${++n}`;

describe('cars', () => {
  it('are only a simple shape from far away, of the same size and colour', () => {
    for (const body of CAR_BODIES) {
      const car = { ...usual(body), color: '#8a1f1f' }, m = carFar(car), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      let count = 0;
      for (const s of Object.values(m)) {
        count += s.idx.length / 3;
        expect(s.pos.length).toBe(s.nor.length); expect(s.pos.length).toBe(s.col.length);
        for (let i = 0; i < s.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], s.pos[i + k]); hi[k] = Math.max(hi[k], s.pos[i + k]); }
        // Every side looks outwards: away from the middle line of the car.
        for (let i = 0; i < s.idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => s.idx[i + k] * 3), x = (s.pos[a] + s.pos[b] + s.pos[c]) / 3; if (Math.abs(s.nor[a]) > 0.7) expect(Math.sign(s.nor[a]), body).toBe(Math.sign(x)); }
      }
      expect(count, body).toBeLessThan(130); expect(lo[2], body).toBeGreaterThan(-1); expect(lo[2], body).toBeLessThan(15);
      expect(hi[2] / CARS[body].H, body).toBeGreaterThan(0.93); expect(hi[2] / CARS[body].H, body).toBeLessThan(1.04);
      expect((hi[1] - lo[1]) / CARS[body].L, body).toBeGreaterThan(0.93); expect((hi[1] - lo[1]) / CARS[body].L, body).toBeLessThan(1.01);
      expect((hi[0] - lo[0]) / CARS[body].W, body).toBeGreaterThan(0.97); expect((hi[0] - lo[0]) / CARS[body].W, body).toBeLessThan(1.03);
    }
  });

  it('stand on their wheels and fill the size they say, without their mirrors', () => {
    for (const body of CAR_BODIES) for (const detail of [0, 1, 2] as Detail[]) {
      const car = usual(body), m = carMesh(car, detail), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      let count = 0;
      for (const s of Object.values(m)) {
        count += s.idx.length / 3;
        expect(s.pos.length).toBe(s.nor.length); expect(s.pos.length).toBe(s.col.length);
        for (const v of [...s.pos, ...s.nor, ...s.col]) if (!Number.isFinite(v)) throw new Error(`${body} ${detail}: not a number`);
        for (let i = 0; i < s.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], s.pos[i + k]); hi[k] = Math.max(hi[k], s.pos[i + k]); }
      }
      expect(count, body).toBeLessThan([1800, 3700, 4800][detail]);
      expect(lo[2], body).toBeGreaterThan(-1); expect(lo[2]).toBeLessThan(2);
      expect(hi[2], body).toBeLessThan(car.h + 30); expect(hi[2]).toBeGreaterThan(car.h - 5);
      expect(hi[1] - lo[1], body).toBeLessThan(car.d + 35); expect(hi[1] - lo[1]).toBeGreaterThan(car.d - 40);
      // Without the mirrors the body is as wide as it says.
      if (detail === 0) expect(Math.abs(hi[0] * 2 - car.w), body).toBeLessThan(12);
    }
  });

  it('show their paint to the outside', () => {
    // The volume enclosed by the painted and glazed skin is positive: its triangles look outwards.
    for (const body of CAR_BODIES) {
      const s = carMesh(usual(body), 1).gloss!, at = (i: number) => s.pos.slice(s.idx[i] * 3, s.idx[i] * 3 + 3);
      let vol = 0, agree = 0;
      for (let i = 0; i < s.idx.length; i += 3) {
        const [a, b, c] = [at(i), at(i + 1), at(i + 2)], q = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]];
        vol += (a[0] * q[0] + a[1] * q[1] + a[2] * q[2]) / 6;
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], w = s.nor.slice(s.idx[i] * 3, s.idx[i] * 3 + 3);
        if (f[0] * w[0] + f[1] * w[1] + f[2] * w[2] >= 0) agree++;
      }
      const box = CARS[body].W * CARS[body].L * CARS[body].H;
      expect(vol / box, body).toBeGreaterThan(0.45); expect(vol / box, body).toBeLessThan(0.95);
      expect(agree / (s.idx.length / 3), body).toBeGreaterThan(0.995);
    }
  });

  it('are drawn in the plan inside their outline', () => {
    for (const body of CAR_BODIES) {
      const p = carPlan(usual(body)), xs = p.outline.map((q) => q.x), ys = p.outline.map((q) => q.y);
      expect(Math.max(...xs) - Math.min(...xs), body).toBeCloseTo(CARS[body].W, -1);
      expect(Math.max(...ys) - Math.min(...ys), body).toBeGreaterThan(CARS[body].L - 40);
      expect(p.glass).toHaveLength(6);
      for (const g of p.glass) { expect(polyArea(g), body).toBeGreaterThan(2e4); for (const q of g) expect(pointInPoly(q, p.outline), `${body} ${JSON.stringify(q)}`).toBe(true); }
    }
  });

  it('are known by their kind, and keep their own size and colour', () => {
    const e = makeElement(carKind('suv'), { type: 'point', p: v2(0, 0), rot: 0 }, 'a', { color: '#123456' });
    expect(carBody('car-suv')).toBe('suv'); expect(carBody('car-park')).toBeNull(); expect(carBody('house-row')).toBeNull();
    expect(carOf({ ...e, params: { ...e.params, d: 4000 } })).toEqual({ body: 'suv', color: '#123456', w: 1855, d: 4000, h: 1675 });
  });

  it('are shown whole in a section, also where the plane passes through them, from every side', () => {
    const e = makeElement(carKind('sedan'), { type: 'point', p: v2(0, 0), rot: 0 }, 'a'), m = buildSiteModel(site([e])), c = CARS.sedan;
    const look = (a: Vec2, b: Vec2, mode: 'section' | 'elevation' = 'section') => {
      const r = computeSection(m, { id: 's', label: 'A', mode, a, b, side: 1, depth: 20000, showDims: false, showLevels: false })!, own = r.beyond.filter((q) => q.id === 'a');
      expect(r.cut.filter((q) => q.id === 'a')).toHaveLength(0);
      const s = own.flatMap((q) => q.poly!.map((v) => v.s)), z = own.flatMap((q) => q.poly!.map((v) => v.z));
      return { n: own.length, w: s.length ? Math.max(...s) - Math.min(...s) : 0, top: z.length ? Math.max(...z) : 0, low: z.length ? Math.min(...z) : 0 };
    };
    const along = look(v2(0, -9000), v2(0, 9000)), across = look(v2(-9000, 0), v2(9000, 0)), far = look(v2(-9000, -6000), v2(9000, -6000), 'elevation'), away = look(v2(-9000, 6000), v2(9000, 6000));
    expect(along.w).toBeCloseTo(c.L, -1); expect(across.w).toBeCloseTo(c.W, -1); expect(far.w).toBeCloseTo(c.W, -1);
    for (const q of [along, across, far]) { expect(q.top).toBeGreaterThan(c.H - 5); expect(q.top).toBeLessThan(c.H + 5); expect(q.low).toBeCloseTo(0, 0); expect(q.n).toBeGreaterThan(5); }
    expect(away.n).toBe(0);
    // One outline for the whole body.
    expect(carParts(usual('sedan')).filter((q) => q.t === 'prism').length).toBeGreaterThan(20);
  });

  it('stand on the slope of the ground under them', () => {
    const d = site([makeElement(carKind('hatch'), { type: 'point', p: v2(0, 0), rot: 0 }, 'a')]);
    d.terrain = { ...d.terrain, points: [v2(-20000, -20000), v2(20000, -20000), v2(20000, 20000), v2(-20000, 20000)].map((p, i) => ({ id: `h${i}`, p, z: p.y > 0 ? 4000 : 0 })) } as never;
    const m = buildSiteModel(d), s = m.items[0].s;
    expect(s.car!.tilt.y).toBeGreaterThan(0.05); expect(Math.abs(s.car!.tilt.x)).toBeLessThan(0.02);
    const g = elementGroup('a', s, m.terrain, 1000, { kind: 'car-hatch', wind: false, detail: 0, houses: 0 });
    g.updateMatrixWorld(true);
    let lo = Infinity;
    g.traverse((o) => { const p = (o as { geometry?: { getAttribute(k: string): { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number } } }).geometry?.getAttribute('position'); if (p) for (let i = 0; i < p.count; i++) { const q = g.children[0].localToWorld((o as never as { position: { clone(): { set(x: number, y: number, z: number): never } } }).position.clone().set(p.getX(i), p.getY(i), p.getZ(i))) as { x: number; y: number; z: number }; lo = Math.min(lo, q.z - m.terrain.z(v2(q.x, q.y))); } });
    expect(Math.abs(lo - 12)).toBeLessThan(25);
  });
});

describe('parked cars', () => {
  const road = (park: number) => makeElement('road', { type: 'line', pts: [v2(-40000, 0), v2(40000, 0)], curved: false }, 'r', { params: { ...makeElement('road', { type: 'line', pts: [], curved: false }, 'x').params, park } });
  const opts = { tree: 'tree-round', treeSpacing: 0, lampSpacing: 0, sides: 'both' as const };

  it('fill a share of the bays of a street and look the way the traffic drives', () => {
    const r = road(3), all = furnishStreet(site([r]), r, { ...opts, cars: 1 }, id), some = furnishStreet(site([r]), r, { ...opts, cars: 0.5 }, id);
    expect(all.length).toBeGreaterThan(12); expect(some.length).toBeGreaterThan(all.length * 0.25); expect(some.length).toBeLessThan(all.length * 0.75);
    expect(furnishStreet(site([road(0)]), road(0), { ...opts, cars: 1 }, id)).toHaveLength(0);
    for (const e of all) {
      if (e.geom.type !== 'point') throw new Error('point');
      const c = CARS[carBody(e.kind)!], nose = localToWorld(e.geom.p, e.geom.rot, v2(0, -c.L / 2)), east = nose.x > e.geom.p.x;
      // Traffic keeps to the right: south of the middle line of a street that runs east, cars look east.
      expect(east, JSON.stringify(e.geom)).toBe(e.geom.p.y < 0);
      expect(Math.abs(e.geom.p.y) + c.W / 2).toBeLessThan(prmOf(r, 'width') / 2);
    }
    // Places that are taken are left out.
    expect(furnishStreet(site([r, ...all]), r, { ...opts, cars: 1 }, id)).toHaveLength(0);
  });

  it('come out the same for a preview and for the project, and fit in their places', () => {
    const places = Array.from({ length: 60 }, (_, i) => ({ p: v2(i * 3000, 0), rot: 0, w: 2500, d: 4700 })), a = parkCars(places, 0.7, 3, id), b = parkCars(places, 0.7, 3, id);
    expect(a.map((e) => [e.kind, e.geom, e.color])).toEqual(b.map((e) => [e.kind, e.geom, e.color]));
    expect(new Set(a.map((e) => e.kind)).size).toBeGreaterThan(2);
    for (const e of a) expect(CARS[carBody(e.kind)!].L).toBeLessThanOrEqual(4600);
    const area = makeElement('parking', { type: 'area', pts: [v2(0, 0), v2(40000, 0), v2(40000, 18000), v2(0, 18000)], curved: false }, 'p'), o = { stallW: 2500, stallD: 5000, aisle: 6000, margin: 500 };
    const plain = fillParking(area, o, id), full = fillParking(area, { ...o, cars: 0.7 }, id);
    expect(plain.every((e) => e.kind === 'parking-space')).toBe(true);
    expect(full.filter((e) => e.kind === 'parking-space')).toHaveLength(plain.length);
    expect(full.length - plain.length).toBeGreaterThan(plain.length * 0.4);
  });
});
const prmOf = (e: { params: Record<string, number> }, k: string) => e.params[k];
