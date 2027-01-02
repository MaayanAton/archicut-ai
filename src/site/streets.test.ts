import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { type Vec2, v2 } from '../geometry/vec';
import { intersection, union } from '../geometry/polybool';
import { cutSheet } from '../render6/land/cut';
import { centroid, dist, pointInPoly, polyArea, rectAround } from './poly';
import { KERB, nearestOn, streetNet, type StreetIn, type StreetNet } from './streets';

const road = (id: string, path: [number, number][], o: Partial<StreetIn> = {}): StreetIn => ({ id, path: path.map(([x, y]) => v2(x * 1000, y * 1000)), width: 7000, walk: 2500, curb: 150, lanes: 2, park: 0, ...o });
const area = (list: Vec2[][]) => list.reduce((n, p) => n + polyArea(p), 0);
const overlap = (a: Vec2[][], b: Vec2[][]) => a.flatMap((p) => b.flatMap((q) => intersection(p, q))).reduce((n, r) => n + polyArea(r.outer), 0);
const all = (n: StreetNet) => [...n.streets.values()];
/** Every part of the network is covered once: the pieces of the streets do not lie on each other. */
function separate(n: StreetNet) {
  const s = all(n);
  for (let i = 0; i < s.length; i++) for (let j = i; j < s.length; j++) {
    if (i !== j) { expect(overlap(s[i].carriage, s[j].carriage)).toBeLessThan(5e3); expect(overlap(s[i].walks, s[j].walks)).toBeLessThan(5e3); }
    expect(overlap(s[i].walks, s[j].carriage)).toBeLessThan(5e3);
    expect(overlap(s[i].ramps.map((r) => r.outline), s[j].walks)).toBeLessThan(5e3);
  }
}

describe('streets as one network', () => {
  it('one street keeps its exact sizes', () => {
    const n = streetNet({ streets: [road('a', [[0, 0], [60, 0]])] }), a = n.streets.get('a')!;
    expect(area(a.carriage)).toBeCloseTo(60000 * 7000, -2);
    expect(area(a.walks)).toBeCloseTo(2 * 60000 * (2500 - KERB), -2);
    expect(a.kerbs.length).toBe(2);
    expect(a.drop).toBe(150);
    for (const k of a.kerbs) for (const p of k.pts) expect(Math.abs(Math.abs(p.y) - 3500)).toBeLessThan(1);
    // Without sidewalks there is no kerb, and the road lies level with the ground.
    const b = streetNet({ streets: [road('b', [[0, 0], [60, 0]], { walk: 0 })] }).streets.get('b')!;
    expect([b.drop, b.kerbs.length, b.walks.length]).toEqual([0, 0, 0]);
  });

  it('a street that ends at another one joins it in rounded corners, and its end is carried on when it was drawn short', () => {
    for (const y of [0, 3.5, 6, 6.8]) {
      const n = streetNet({ streets: [road('a', [[-50, 0], [50, 0]]), road('b', [[0, y], [0, 45]])] }), [a, b] = all(n);
      separate(n);
      // The whole street a, the part of b outside it, and two corners between a square and a quarter of a circle.
      const r = (2500 / Math.SQRT1_2 - 1200) / (Math.SQRT2 - 1);
      expect(area(a.carriage) + area(b.carriage)).toBeCloseTo(100000 * 7000 + (45000 - 3500) * 7000 + 2 * r * r * (1 - Math.PI / 4), -6.5);
      // The kerb runs around the corner in one piece, and nowhere across the mouth of the street.
      const pts = [...a.kerbs, ...b.kerbs].flatMap((k) => k.pts);
      expect(pts.some((p) => Math.abs(p.x) < 3400 && p.y > 0 && p.y < 4000)).toBe(false);
      expect(pts.some((p) => dist(p, v2(3500 + r * (1 - Math.SQRT1_2), 3500 + r * (1 - Math.SQRT1_2))) < 60)).toBe(true);
      // The sidewalk is still wide enough at the corner.
      expect(Math.min(...pts.map((p) => dist(p, v2(6000, 6000))))).toBeGreaterThan(1190);
    }
  });

  it('streets that cross, meet at an angle or end into each other stay one clean network', () => {
    const n = streetNet({ streets: [road('a', [[-40, 0], [40, 10]]), road('b', [[-10, -40], [5, 40]], { width: 6000, walk: 2000 }), road('c', [[20, 5], [40, 38]], { lanes: 4, width: 14000 }), road('d', [[-40, 0], [-45, -40], [0, -44]])] });
    separate(n);
    expect(all(n).every((s) => s.drop === 150)).toBe(true);
    // The wide street does not stick out on the far side of the one it ends at.
    const far = all(n).flatMap((s) => s.carriage.flat()).filter((p) => p.x > 5000 && p.x < 38000 && p.y < p.x / 8 + 5000 - 3500 * 1.0078 - 60);
    expect(far.length).toBe(0);
  });

  it('streets side by side are not joined', () => {
    const n = streetNet({ streets: [road('a', [[0, 0], [50, 0]]), road('b', [[10, 13], [40, 13]])] });
    separate(n);
    expect(area(n.streets.get('b')!.carriage)).toBeCloseTo(30000 * 7000, -2);
  });

  it('a crossing turns to the street, reaches from kerb to kerb and lowers both kerbs', () => {
    const n = streetNet({ streets: [road('a', [[0, 0], [60, 0]])], crossings: [{ id: 'z', c: v2(30500, 900), rot: 25, w: 4000, d: 3000 }] }), a = n.streets.get('a')!, z = n.crossings.get('z')!;
    expect([Math.round(z.c.x), Math.round(z.c.y), z.w, z.d]).toEqual([30500, 0, 7000, 3000]);
    expect(Math.abs(Math.sin((z.rot * Math.PI) / 180))).toBeCloseTo(1, 6);
    expect(a.ramps.length).toBe(2);
    for (const k of a.kerbs) {
      const low = k.pts.filter((_, i) => k.top[i] < -100);
      expect(Math.min(...k.top)).toBeCloseTo(-130, 6); // two centimetres stay
      expect(Math.max(...low.map((p) => p.x)) - Math.min(...low.map((p) => p.x))).toBeCloseTo(3000, 0);
    }
    // The faces of a ramp begin at the lowered stone and end level with the sidewalk.
    for (const f of a.ramps[0].faces) f.p.forEach((p, i) => expect(f.h[i]).toBeCloseTo(Math.abs(Math.abs(p.y) - 3650) < 2 && p.x > 28990 && p.x < 32010 ? -130 : 0, 3));
    separate(n);
  });

  it('a car gets into a plot over a lowered kerb, and no one parks in front of it', () => {
    const n = streetNet({ streets: [road('a', [[0, 0], [80, 0]], { park: 2, width: 8000 })], ramps: [{ id: 'r', c: v2(40000, 5200), w: 3500 }] }), a = n.streets.get('a')!;
    expect(a.ramps.length).toBe(1);
    expect(centroid(a.ramps[0].outline).y).toBeGreaterThan(4000);
    expect(a.bays.length).toBeGreaterThan(8);
    expect(a.bays.every((b) => b.side === 'left' && b.p.y > 0 && Math.abs(b.p.x - 40000) > 1750 + 2850)).toBe(true);
  });

  it('a roundabout: a ring around an island, with the streets running into it', () => {
    const n = streetNet({ streets: [road('a', [[-45, 0], [-14, 0]]), road('b', [[14, 2], [45, 8]])], rounds: [{ id: 'o', c: v2(0, 0), r: 13000, island: 6000, walk: 2500, curb: 150 }] }), o = n.streets.get('o')!;
    separate(n);
    expect(o.island!.length).toBeGreaterThan(20);
    expect(all(n).some((s) => s.carriage.some((p) => pointInPoly(v2(0, 0), p)))).toBe(false);
    expect(all(n).some((s) => s.carriage.some((p) => pointInPoly(v2(-13500, 500), p)))).toBe(true); // open towards the street
    expect(o.kerbs.some((k) => k.closed && k.pts.every((p) => Math.hypot(p.x, p.y) < 6010))).toBe(true);
  });

  it('a lane ends at the kerb with a ramp of its own', () => {
    const n = streetNet({ streets: [road('a', [[-40, 0], [40, 0]])], lanes: [{ id: 'l', path: [v2(5000, 1000), v2(5000, 40000)], width: 4000 }] }), l = n.lanes.get('l')!, a = n.streets.get('a')!;
    expect(l.ramps.length).toBe(1);
    expect(Math.min(...l.paving.flat().map((p) => p.y))).toBeGreaterThan(3500);
    expect(overlap(l.paving, [...a.walks, ...a.carriage])).toBeLessThan(5e3);
  });

  it('a street that runs around a block keeps a hole in the middle', () => {
    const n = streetNet({ streets: [road('e', [[0, 0], [60, 0], [60, 40], [0, 40], [0, 0]], { width: 6000, walk: 2000 })] }), e = n.streets.get('e')!;
    separate(n);
    const hole = v2(30000, 20000);
    expect([...e.carriage, ...e.walks].some((p) => pointInPoly(hole, p))).toBe(false);
    expect(union(e.carriage)[0].holes.length).toBe(1);
  });

  it('cars stop on the right side of the street before a junction', () => {
    const b = streetNet({ streets: [road('a', [[-50, 0], [50, 0]]), road('b', [[0, 0], [0, 45]], { lanes: 2 })] }).streets.get('b')!;
    const line = b.marks.find((m) => { const ys = m.map((p) => p.y); return Math.max(...ys) - Math.min(...ys) < 450; })!;
    // They come from the north and drive south: their right side is the west.
    expect(centroid(line).x).toBeLessThan(-1000);
    expect(nearestOn([v2(0, 0), v2(0, 45000)], centroid(line)).s).toBeLessThan(12000);
  });
});

describe('the ground of the landscape under the streets', () => {
  it('is cut exactly along the outlines, and the new corners carry their colours', () => {
    const g = new THREE.PlaneGeometry(1000, 1000, 10, 10), n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c[i * 3] = g.attributes.position.getX(i);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const holes = [rectAround(v2(30, 20), 420, 110, 20), rectAround(v2(-250, -260), 130, 90, 0)], out = cutSheet(g, holes);
    const p = out.attributes.position, ix = out.index!;
    let sum = 0;
    for (let i = 0; i < ix.count; i += 3) {
      const [a, b, d] = [0, 1, 2].map((k) => v2(p.getX(ix.getX(i + k)), p.getY(ix.getX(i + k)))), m = v2((a.x + b.x + d.x) / 3, (a.y + b.y + d.y) / 3), t = polyArea([a, b, d]);
      sum += t;
      if (t > 0.5) expect(holes.some((h) => pointInPoly(m, h))).toBe(false);
    }
    expect(sum).toBeCloseTo(1e6 - 420 * 110 - 130 * 90, -1);
    for (let i = 0; i < p.count; i++) expect(out.attributes.color.getX(i)).toBeCloseTo(p.getX(i), 2);
    expect(cutSheet(g, [])).toBe(g);
  });
});
