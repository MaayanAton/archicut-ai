import { describe, expect, it } from 'vitest';
import { emptySite } from '../site/migrate';
import { lib, makeElement } from '../site/library';
import { buildSiteModel, computeSection } from '../site/section';
import { elementOutline } from '../site/outline';
import { linAt } from '../site/prims';
import { pointInPoly, polyArea } from '../site/poly';
import type { SiteData } from '../site/types';
import { v2 } from '../geometry/vec';
import { type Face, type Form, houseForm, HOUSE_SIZES, type HouseSize, type HouseStyle } from './form';
import { COVERS, houseKind, houseOf, houseStyle, usualColors } from './house';
import { type Detail, houseMesh } from './mesh';
import { housePaints } from './paints';
import { houseParts, housePlan } from './parts';

const STYLES = Object.keys(HOUSE_SIZES) as HouseStyle[];
const sizes = (s: HouseStyle): HouseSize[] => {
  const S = HOUSE_SIZES[s], out: HouseSize[] = [];
  for (const look of [0, 1, 2, 3, 4, 5]) for (const mirror of [false, true]) {
    const wide = look % 3 === 0 ? S.w[1] : look % 3 === 1 ? S.w[0] : S.w[1] * 1.6;
    out.push({ w: wide, d: look % 2 ? S.d[1] : S.d[0], floors: S.floors[look % 3], floorH: S.floorH, look, mirror, shops: look % 2 === 0 });
  }
  return out;
};
const every = (fn: (f: Form, s: HouseStyle, z: HouseSize) => void) => { for (const s of STYLES) for (const z of sizes(s)) fn(houseForm(s, z), s, z); };
const FACES: Face[] = ['s', 'e', 'n', 'w'];

describe('shapes of the houses', () => {
  it('have openings inside their walls that do not run into each other', () => {
    every((f, s, z) => {
      const at = `${s} ${JSON.stringify(z)}`;
      for (const b of f.blocks) {
        expect(b.x1 - b.x0, at).toBeGreaterThan(100); expect(b.y1 - b.y0, at).toBeGreaterThan(100); expect(b.z1 - b.z0, at).toBeGreaterThan(100);
        for (const side of FACES) {
          const along = side === 's' || side === 'n', lo = along ? b.x0 : b.y0, hi = along ? b.x1 : b.y1, list = b.holes[side];
          list.forEach((h, i) => {
            expect(h.a >= lo && h.b <= hi && h.b - h.a > 300 && h.z1 > h.z0 && h.z0 >= b.z0 - 1 && h.z1 <= b.z1, `${at} ${side} ${JSON.stringify(h)}`).toBe(true);
            for (const q of list.slice(i + 1)) expect(q.a < h.b && q.b > h.a && q.z0 < h.z1 && q.z1 > h.z0, `${at} overlap`).toBe(false);
          });
        }
      }
      for (const b of f.bits) expect(b.x1 >= b.x0 && b.y1 >= b.y0 && b.z1 >= b.z0, at).toBe(true);
    });
  });
  it('stay close to the footprint that the plan shows', () => {
    every((f, s, z) => {
      const over = Math.max(0, ...f.blocks.flatMap((b) => [-f.w / 2 - b.x0, b.x1 - f.w / 2, -f.d / 2 - b.y0, b.y1 - f.d / 2]));
      expect(over, `${s} ${JSON.stringify(z)}`).toBeLessThan(700);
      expect(f.h).toBeGreaterThan(f.floors * f.floorH * 0.9);
    });
  });
  it('have their ridges on the slopes of the roof', () => {
    every((f, s, z) => {
      for (const r of f.ridges) for (const [x, y, h] of [[r[0], r[1], r[2]], [r[3], r[4], r[5]]]) expect(Math.min(...f.slopes.map((q) => Math.abs(q.c + q.cx * x + q.cy * y - h))), `${s} ${JSON.stringify(z)}`).toBeLessThan(2);
    });
  });
  it('are the same each time, and the other hand is a mirror image', () => {
    const S = HOUSE_SIZES.modern, a = houseForm('modern', { w: S.w[1], d: S.d[1], floors: 2, floorH: S.floorH, look: 3 }), b = houseForm('modern', { w: S.w[1], d: S.d[1], floors: 2, floorH: S.floorH, look: 3, mirror: true });
    expect(b.blocks.length).toBe(a.blocks.length);
    a.blocks.forEach((p, i) => { expect(b.blocks[i].x0).toBeCloseTo(-p.x1, 6); expect(b.blocks[i].holes.e.length).toBe(p.holes.w.length); });
  });
});

describe('triangles of the houses', () => {
  it('look outwards, are whole and stay few', () => {
    // The most are those of a tower with forty floors.
    const most: Record<Detail, number> = { 0: 25000, 1: 60000, 2: 160000 };
    for (const s of STYLES) for (const z of sizes(s).slice(0, 5)) for (const detail of [0, 1, 2] as Detail[]) {
      const m = houseMesh(houseForm(s, z), housePaints(usualColors(s, z.look)), detail), at = `${s} ${detail} ${JSON.stringify(z)}`;
      let n = 0, wrong = 0;
      for (const sh of Object.values(m)) {
        expect(sh.pos.every(Number.isFinite), at).toBe(true); expect(sh.uv.every(Number.isFinite), at).toBe(true);
        expect(sh.nor.length).toBe(sh.pos.length); expect(Math.max(-1, ...chunkMax(sh.idx))).toBeLessThan(sh.pos.length / 3);
        n += sh.idx.length / 3;
        for (let i = 0; i < sh.idx.length; i += 3) {
          const [a, b, c] = [sh.idx[i] * 3, sh.idx[i + 1] * 3, sh.idx[i + 2] * 3], p = sh.pos;
          const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          if (nx * sh.nor[a] + ny * sh.nor[a + 1] + nz * sh.nor[a + 2] < -1) wrong++;
        }
      }
      expect(wrong, at).toBe(0);
      expect(n, at).toBeGreaterThan(20); expect(n, at).toBeLessThan(most[detail]);
    }
  });
});
/** Largest values of a long list, in pieces (a call takes only so many numbers). */
function chunkMax(l: number[]): number[] { const out: number[] = []; for (let i = 0; i < l.length; i += 5000) out.push(Math.max(...l.slice(i, i + 5000))); return out; }

describe('houses in the drawings', () => {
  it('are closed solids with their openings on the walls', () => {
    every((f, s, z) => {
      const parts = houseParts(f, usualColors(s, z.look)), at = `${s} ${JSON.stringify(z)}`;
      expect(parts.length, at).toBeGreaterThan(10);
      for (const p of parts) {
        if (p.t === 'prism') { expect(polyArea(p.poly), at).toBeGreaterThan(100); for (const q of p.poly) expect(linAt(p.z1, q) - linAt(p.z0, q), at).toBeGreaterThanOrEqual(-0.5); }
        else if (p.t === 'sheet') expect(p.face.every(([u, h]) => u >= -0.5 && u <= Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) + 0.5 && Number.isFinite(h)), at).toBe(true);
      }
      const plan = housePlan(f, usualColors(s, z.look));
      expect(plan.length).toBeGreaterThan(2); expect(plan.every((q) => !q.d.includes('NaN'))).toBe(true);
    });
  });
  const place = (kind: string, rot = 0): { d: SiteData; id: string } => { const e = makeElement(kind, { type: 'point', p: v2(5000, 8000), rot }, 'h1'); return { d: { ...emptySite(), elements: [e] }, id: 'h1' }; };
  it('stand on the plan as elements of the library', () => {
    for (const s of STYLES) {
      const { d } = place(houseKind(s), 30), it0 = buildSiteModel(d).items[0], L = lib(houseKind(s));
      expect(houseStyle(it0.e.kind)).toBe(s); expect(L.fields.length).toBe(4);
      expect(it0.s.house!.house.style).toBe(s); expect(it0.s.house!.foot).toBe(0);
      const out = elementOutline(it0.e), inside = it0.s.prims.filter((p) => p.t === 'prism' && polyArea(p.poly) > 2e6 && p.poly.every((q) => pointInPoly(q, out)));
      expect(inside.length, s).toBeGreaterThan(0);
    }
    expect(houseOf(makeElement('road', { type: 'line', pts: [v2(0, 0), v2(1, 0)], curved: false }, 'r'))).toBeNull();
    expect(COVERS.length).toBe(7);
  });
  it('show their front and its windows in an elevation, and their floors in a section', () => {
    for (const s of STYLES) for (const rot of [0, 25]) {
      const { d } = place(houseKind(s), rot), m = buildSiteModel(d), side = 1 as const;
      const el = computeSection(m, { id: 's', label: 'A', name: '', a: v2(-60000, -40000), b: v2(70000, -40000), side, mode: 'elevation', depth: 90000 } as never)!;
      const glass = el.beyond.filter((q) => q.color === '#9fb6c6');
      expect(glass.length, s).toBeGreaterThan(2);
      // Every window is drawn after the wall it is on.
      const wall = el.beyond.findIndex((q) => q.poly && Math.max(...q.poly.map((p) => p.z)) > 2500);
      expect(el.beyond.indexOf(glass[glass.length - 1]), s).toBeGreaterThan(wall);
      const cut = computeSection(m, { id: 's', label: 'A', name: '', a: v2(-60000, 8000), b: v2(70000, 8000), side, mode: 'section', depth: 1000 } as never)!;
      expect(cut.cutIds).toContain('h1'); expect(cut.cut.length, s).toBeGreaterThan(3);
    }
  });
  it('reach down to the ground on a slope', () => {
    const { d } = place('house-modern');
    d.terrain.points = [{ id: 'a', p: v2(-20000, 0), z: 0 }, { id: 'b', p: v2(30000, 0), z: 5000 }, { id: 'c', p: v2(-20000, 30000), z: 0 }, { id: 'e', p: v2(30000, 30000), z: 5000 }] as never;
    const m = buildSiteModel(d), it0 = m.items[0], low = Math.min(...elementOutline(it0.e).map((q) => m.terrain.z(q)));
    expect(it0.s.house!.foot).toBeGreaterThan(300);
    const p = it0.s.prims[0];
    expect(p.t === 'prism' && p.z0.c).toBeLessThan(low);
  });
});
