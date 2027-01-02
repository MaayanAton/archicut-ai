import { describe, expect, it } from 'vitest';
import { designById, designSize } from '../library/designs';
import { GARDEN_LIBRARY } from '../site/gardenLib';
import { designsIn, homeOf } from '../site/homeItems';
import { lib, makeElement } from '../site/library';
import { emptySite } from '../site/migrate';
import { elementSolids, linAt, type Prim } from '../site/prims';
import { buildSiteModel } from '../site/section';
import { buildTerrain } from '../site/terrain';
import type { SiteElement } from '../site/types';
import { siteLamps } from '../render6/siteLamps';
import { GARDEN } from './garden';
import { PARK } from './park';
import { Pieces, type V3 } from './pieces';
import { PLAY } from './play';
import { inYard, stonesOf, yardMesh } from './yardMesh';

const T = buildTerrain(emptySite());
const point = (kind: string, o = {}): SiteElement => makeElement(kind, { type: 'point', p: { x: 0, y: 0 }, rot: 0 }, 'e1', o);
const line = (kind: string, params = {}): SiteElement => makeElement(kind, { type: 'line', pts: [{ x: 0, y: 0 }, { x: 5000, y: 0 }], curved: false }, 'e1', { params: { ...lib(kind).params, ...params } });
const KINDS = Object.keys({ ...GARDEN, ...PLAY, ...PARK });
type Mesh = NonNullable<ReturnType<typeof yardMesh>>['mesh'];
const box = (prims: Prim[]) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], put = (x: number, y: number, z: number) => [x, y, z].forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); });
  for (const p of prims) {
    if (p.t === 'prism') for (const q of p.poly) { put(q.x, q.y, linAt(p.z0, q)); put(q.x, q.y, linAt(p.z1, q)); }
    else if (p.t === 'ell') { put(p.c.x - p.r, p.c.y - p.r, p.zc - p.rz); put(p.c.x + p.r, p.c.y + p.r, p.zc + p.rz); } else if (p.t !== 'sheet') { put(p.c.x - p.r, p.c.y - p.r, p.z0); put(p.c.x + p.r, p.c.y + p.r, p.z1); }
  }
  return { lo, hi };
};
const size = (m: Mesh) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let faces = 0;
  for (const s of Object.values(m)) { for (let i = 0; i < s.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], s.pos[i]); hi[i % 3] = Math.max(hi[i % 3], s.pos[i]); } faces += s.idx.length / 3; }
  return { lo, hi, faces };
};
/** Faults of a mesh: numbers that are none, normals that are not of length 1, faces that look away from their normals. */
function faults(m: Mesh): string[] {
  const out: string[] = [];
  for (const [name, s] of Object.entries(m)) {
    if (!s.pos.every(Number.isFinite) || !s.uv.every(Number.isFinite) || !s.col.every((v) => Number.isFinite(v) && v >= 0)) out.push(`${name}: numbers`);
    if (s.idx.some((i) => i < 0 || i >= s.pos.length / 3)) out.push(`${name}: index`);
    const N = (i: number): V3 => [s.nor[i * 3], s.nor[i * 3 + 1], s.nor[i * 3 + 2]], P = (i: number): V3 => [s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]];
    let bad = 0, away = 0;
    for (let i = 0; i < s.nor.length / 3; i++) if (Math.abs(Math.hypot(...N(i)) - 1) > 1e-3) bad++;
    for (let i = 0; i < s.idx.length; i += 3) {
      const [a, b, c] = [P(s.idx[i]), P(s.idx[i + 1]), P(s.idx[i + 2])], u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
      if (l < 1) continue;
      const q = [0, 1, 2].map((k) => N(s.idx[i])[k] + N(s.idx[i + 1])[k] + N(s.idx[i + 2])[k]);
      if ((n[0] * q[0] + n[1] * q[1] + n[2] * q[2]) / l < 0) away++;
    }
    if (bad) out.push(`${name}: ${bad} normals`);
    if (away) out.push(`${name}: ${away} of ${s.idx.length / 3} faces look away`);
  }
  return out;
}

describe('6.1 detailed pieces of gardens, playgrounds and parks', () => {
  it('are all in the library', () => { for (const k of KINDS) expect(lib(k).kind, k).toBe(k); });
  it('are sound meshes at every detail', () => {
    for (const k of KINDS) for (const d of [0, 1, 2] as const) { const e = point(k), m = yardMesh(e, elementSolids(e, T), 0, d)!; expect(faults(m.mesh), `${k} ${d}`).toEqual([]); expect(size(m.mesh).faces, k).toBeLessThan(d === 2 ? 30000 : d ? 14000 : 5000); }
  }, 30_000);
  it('keep the size that the plan, the sections and the tables have', () => {
    // What stands out at the top or lies deeper: logs, sand toys, stakes for tomatoes, a tap, the foot of a boulder.
    const more: Record<string, number> = { 'fire-pit': 90, sandbox: 95, 'veg-bed': 990, drink: 105, rock: 130 }, wrong: string[] = [];
    for (const k of KINDS) {
      const e = point(k), s = elementSolids(e, T), want = box(s.prims.filter((p) => p.role !== 'foliage' && p.role !== 'void')), { fire: _fire, ...solid } = yardMesh(e, s, 0, 1)!.mesh, got = size(solid), shift = k === 'fountain' ? want.lo[2] : 0;
      for (let i = 0; i < 3; i++) {
        // A piece may be a little smaller than its solids, never clearly larger. (Cloth, netting, handles and lids may stand out a little.)
        const L = want.hi[i] - want.lo[i], over = Math.max(70, L * 0.06, i === 2 ? more[k] ?? 0 : 0), b = i === 2 ? shift : 0, a0 = Math.round(got.lo[i] + b - want.lo[i]), a1 = Math.round(got.hi[i] + b - want.hi[i]);
        if (a0 < -over || a1 > over || got.hi[i] - got.lo[i] < L * 0.72) wrong.push(`${k} ${'xyz'[i]}: ${Math.round(want.lo[i])}…${Math.round(want.hi[i])} is ${a0}, ${a1}`);
      }
    }
    expect(wrong).toEqual([]);
  });
  it('follow their measures, also small and large ones', () => {
    for (const k of KINDS) for (const f of [0.55, 1.8]) {
      const L = lib(k), params = Object.fromEntries(Object.entries(L.params).map(([key, v]) => { const fd = L.fields.find((x) => x.key === key); return [key, fd?.unit === 'm' ? Math.max(fd.min ?? 0, Math.min(fd.max ?? Infinity, v * f)) : v]; })), e = point(k, { params });
      const m = yardMesh(e, elementSolids(e, T), 0, 1)!;
      expect(faults(m.mesh), `${k} × ${f}`).toEqual([]);
    }
  }, 30_000);
  it('take a finish of their own where it can show', () => {
    const wood = point('table', { finish: { material: 'marble', color: '#eeeeee' } }), m = yardMesh(wood, elementSolids(wood, T), 0, 1)!;
    expect(m.own?.material).toBe('marble'); expect(m.mesh.own).toBeTruthy(); expect(m.mesh.timber).toBeUndefined();
    const oak = point('table', { finish: { material: 'fw-walnut', color: '#5a4030' } }), o = yardMesh(oak, elementSolids(oak, T), 0, 1)!;
    expect(o.own).toBeUndefined(); expect(o.mesh.timber).toBeTruthy();
  });
  it('round bars have their ends closed and every ring in its place', () => {
    const k = new Pieces(); k.tube([[0, 0, 0], [0, 0, 500], [0, 300, 900]], 20, 8, [1, 1, 1], 'flat');
    const s = k.out.flat!, far = (i: number) => Math.min(...[[0, 0, 0], [0, 0, 500], [0, 300, 900]].map((p) => Math.hypot(s.pos[i * 3] - p[0], s.pos[i * 3 + 1] - p[1], s.pos[i * 3 + 2] - p[2])));
    for (let i = 0; i < s.pos.length / 3; i++) expect(far(i)).toBeCloseTo(20, 3);
    expect(faults(k.out)).toEqual([]);
    // No face is longer than the step from ring to ring (they used to be joined to the wrong ring).
    for (let i = 0; i < s.idx.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const p = s.idx[i + a] * 3, q = s.idx[i + b] * 3; expect(Math.hypot(s.pos[p] - s.pos[q], s.pos[p + 1] - s.pos[q + 1], s.pos[p + 2] - s.pos[q + 2])).toBeLessThan(560); }
  });
});

describe('6.1 stepping stones and lights on a cord', () => {
  it('lay every stone where the plan has it, in three looks', () => {
    for (const look of [0, 1, 2]) {
      const e = line('path-stepping', { style: look }), s = elementSolids(e, T), stones = stonesOf(s, look), m = yardMesh(e, s, 0, 1)!;
      expect(stones).toHaveLength(s.prims.filter((p) => p.t === 'prism').length); expect(stones.length).toBeGreaterThan(4); expect(faults(m.mesh)).toEqual([]);
      const a = box(s.prims), b = size(m.mesh); for (const i of [0, 1]) { expect(b.lo[i]).toBeGreaterThan(a.lo[i] - 40); expect(b.hi[i]).toBeLessThan(a.hi[i] + 40); }
    }
  });
  it('hang bulbs between posts at the points of the line, and light the garden', () => {
    const e = makeElement('string-lights', { type: 'line', pts: [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 5000 }], curved: false }, 'e1', {}), s = elementSolids(e, T), posts = s.prims.filter((p) => p.t === 'cyl');
    expect(posts).toHaveLength(3); expect(box(s.prims).hi[2]).toBeCloseTo(lib('string-lights').params.h, 0);
    const m = yardMesh(e, s, 0, 1)!; expect(m.mesh.lamp).toBeTruthy(); expect(faults(m.mesh)).toEqual([]);
    const lamps = siteLamps(buildSiteModel({ ...emptySite(), elements: [e] }));
    expect(lamps.length).toBeGreaterThan(3); for (const l of lamps) { expect(l.z).toBeGreaterThan(1800); expect(l.power).toBeLessThan(0.5); }
  });
  it('a fire lights its surroundings, whatever the lamps do', () => {
    const lamps = siteLamps(buildSiteModel({ ...emptySite(), elements: [point('fire-pit')] }));
    expect(lamps).toHaveLength(1); expect(lamps[0].fire).toBe(true);
  });
});

describe('6.1 garden furniture of the house library', () => {
  const items = GARDEN_LIBRARY.filter((i) => i.design);
  it('shows designs that exist, in their real sizes', () => {
    expect(items.length).toBeGreaterThan(6);
    for (const i of items) { const x = designById(i.design!)!; expect(x, i.kind).toBeTruthy(); expect(i.params).toMatchObject(designSize(x)); }
  });
  it('is the same thing in the plan, the sections and the 3D view', () => {
    for (const i of items) {
      const e = point(i.kind), f = homeOf(e)!, s = elementSolids(e, T), b = box(s.prims);
      expect(f.model, i.kind).toBe(i.design); expect(s.prims.length).toBeGreaterThan(0);
      for (const [k, key] of (['w', 'd', 'h'] as const).entries()) { expect(f[key]).toBe(e.params[key] ?? i.params[key]); expect(b.hi[k] - b.lo[k], `${i.kind} ${key}`).toBeLessThan(i.params[key] * 1.03 + 5); expect(b.hi[k] - b.lo[k], `${i.kind} ${key}`).toBeGreaterThan(i.params[key] * 0.65); }
    }
    expect([...designsIn(buildSiteModel({ ...emptySite(), elements: [point('garden-sofa'), point('bench')] }))]).toEqual([lib('garden-sofa').design]);
    expect(homeOf(point('bench'))).toBeNull(); expect(inYard('garden-sofa')).toBe(false);
  });
});
