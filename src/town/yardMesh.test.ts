import { describe, expect, it } from 'vitest';
import { lib, makeElement } from '../site/library';
import { emptySite } from '../site/migrate';
import { elementSolids, type Prim } from '../site/prims';
import { linAt } from '../site/prims';
import { buildTerrain } from '../site/terrain';
import type { SiteElement } from '../site/types';
import { inYard, yardMesh } from './yardMesh';

const T = buildTerrain(emptySite());
const line = (kind: string, params = {}, o = {}, pts = [{ x: 0, y: 0 }, { x: 6000, y: 0 }]) => makeElement(kind, { type: 'line', pts, curved: false }, 'e', { params: { ...lib(kind).params, ...params }, ...o });
const point = (kind: string, params = {}, o = {}) => makeElement(kind, { type: 'point', p: { x: 500, y: 700 }, rot: 0 }, 'e', { params: { ...lib(kind).params, ...params }, ...o });
const shape = (e: SiteElement, detail: 0 | 1 | 2 = 1) => yardMesh(e, elementSolids(e, T), 0, detail);
function size(m: NonNullable<ReturnType<typeof yardMesh>>) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let faces = 0;
  for (const s of Object.values(m.mesh)) { s.pos.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }); faces += s.idx.length / 3; }
  return { lo, hi, faces };
}

describe('6.1 garden pieces in 3D', () => {
  it('keep the length and the height of the element', () => {
    for (const kind of ['fence', 'fence-wood', 'fence-glass', 'railing']) for (const style of [0, 1, 2]) {
      const e = line(kind, { style }), z = size(shape(e)!), h = e.params.h ?? lib(kind).params.h;
      expect(z.lo[0], kind).toBeGreaterThan(-60); expect(z.hi[0], kind).toBeLessThan(6060);
      expect(z.hi[2], kind).toBeGreaterThan(h - 90); expect(z.hi[2], kind).toBeLessThan(h + 45);
      expect(z.lo[2], kind).toBeGreaterThanOrEqual(-1);
    }
  });
  it('point pieces stand on the ground inside their measure', () => {
    for (const kind of ['gate', 'bench', 'bench-backless', 'lamp', 'lamp-double', 'lamp-garden', 'bollard-light', 'bin']) for (const d of [0, 1, 2] as const) {
      const e = point(kind), m = shape(e, d)!, z = size(m), h = e.params.h ?? lib(kind).params.h;
      expect(m.at).toMatchObject({ x: 500, y: 700 });
      expect(z.lo[2], kind).toBeGreaterThanOrEqual(-1); expect(z.hi[2], kind).toBeGreaterThan(h * 0.9); expect(z.hi[2], kind).toBeLessThan(h + 110);
    }
  });
  it('need fewer triangles from far', () => {
    for (const kind of ['fence', 'railing']) expect(size(shape(line(kind), 0)!).faces).toBeLessThan(size(shape(line(kind), 1)!).faces / 2);
    expect(shape(line('fence-wood'), 0)).toBeNull();
  });
  it('all numbers are whole and all faces have a direction', () => {
    for (const e of [line('fence', {}, {}, [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 4000 }]), line('fence-wood', { style: 2 }), point('lamp-garden'), point('bin'), point('bench', { h: 0 })]) for (const s of Object.values(shape(e, 2)!.mesh)) {
      expect(s.pos.every(Number.isFinite)).toBe(true); expect(s.col.every((v) => v >= 0 && Number.isFinite(v))).toBe(true);
      for (let i = 0; i < s.nor.length; i += 3) expect(Math.hypot(s.nor[i], s.nor[i + 1], s.nor[i + 2])).toBeCloseTo(1, 3);
      expect(Math.max(...s.idx)).toBeLessThan(s.pos.length / 3);
    }
  });
  it('leave it to the plain solids when a material was chosen that they alone can show', () => {
    expect(shape(line('fence', {}, { finish: { material: 'brick', color: '#aa5544' } }))).toBeNull();
    expect(shape(line('fence-wood', {}, { finish: { material: 'fw-walnut', color: '#5a4030' } }))).not.toBeNull();
    expect(inYard('wall')).toBe(false);
  });
});

describe('6.1 the coping of a wall', () => {
  const top = (p: Prim[]) => Math.max(...p.map((q) => (q.t === 'prism' ? linAt(q.z1, q.poly[0]) : 0)));
  it('is part of its height, and only there when it was asked for', () => {
    const plain = elementSolids(line('wall', { h: 1200 }), T).prims, capped = elementSolids(line('wall', { h: 1200, cap: 1 }), T).prims;
    expect(plain).toHaveLength(1); expect(capped).toHaveLength(2);
    expect(top(plain)).toBe(1200); expect(top(capped)).toBe(1200);
    const wide = (q: Prim) => (q.t === 'prism' ? Math.max(...q.poly.map((v) => v.y)) - Math.min(...q.poly.map((v) => v.y)) : 0);
    expect(wide(capped[1])).toBeCloseTo(wide(capped[0]) + 70, 5);
  });
});
