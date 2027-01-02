// 6.1: where a camera can fly: everything that stands in and around a project, asked place by place. Millimetres.

import type { Vec2 } from '../geometry/vec';
import type { BPrim, BSolid } from '../building/model';
import { linAt, type Prim } from '../site/prims';
import type { SiteModel } from '../site/section';
import { closestOnSegment, pointInPoly } from '../site/poly';

export type Point3 = [number, number, number];
interface Body { x0: number; y0: number; x1: number; y1: number; lo: number; hi: number; near(x: number, y: number, z: number, by: number): boolean }

const CELL = 4000;

export class Air {
  /** Height of the ground at a place. */
  readonly ground: (x: number, y: number) => number;
  private readonly cells = new Map<string, Body[]>();
  constructor(ground: (x: number, y: number) => number) { this.ground = ground; }

  private put(b: Body) {
    for (let i = Math.floor(b.x0 / CELL); i <= Math.floor(b.x1 / CELL); i++) for (let j = Math.floor(b.y0 / CELL); j <= Math.floor(b.y1 / CELL); j++) { const k = `${i},${j}`, l = this.cells.get(k); if (l) l.push(b); else this.cells.set(k, [b]); }
  }

  add(p: BPrim | Prim) {
    if (p.t === 'sheet' || (p as Prim).role === 'void') return;
    if (p.t !== 'prism') {
      const { c, r } = p, lo = p.t === 'ell' ? p.zc - p.rz : p.z0, hi = p.t === 'ell' ? p.zc + p.rz : p.z1;
      this.put({ x0: c.x - r - 500, y0: c.y - r - 500, x1: c.x + r + 500, y1: c.y + r + 500, lo, hi, near: (x, y, z, by) => z > lo - by && z < hi + by && Math.hypot(x - c.x, y - c.y) < r + by });
      return;
    }
    const { poly } = p, holes = ('holes' in p && p.holes) || [], xs = poly.map((q) => q.x), ys = poly.map((q) => q.y), lo = Math.min(...poly.map((q) => linAt(p.z0, q))), hi = Math.max(...poly.map((q) => linAt(p.z1, q)));
    if (poly.length < 3 || hi - lo < 1) return;
    this.put({
      x0: Math.min(...xs) - 500, y0: Math.min(...ys) - 500, x1: Math.max(...xs) + 500, y1: Math.max(...ys) + 500, lo, hi,
      near: (x, y, z, by) => {
        const q = { x, y };
        if (z < lo - by || z > hi + by || z < linAt(p.z0, q) - by || z > linAt(p.z1, q) + by) return false;
        if (pointInPoly(q, poly) && !holes.some((h) => pointInPoly(q, h))) return true;
        return [poly, ...holes].some((l) => l.some((a, i) => closestOnSegment(q, a, l[(i + 1) % l.length]).d < by));
      },
    });
  }

  /** Is there room for a camera (this much to all sides, up to 50 cm)? */
  free(x: number, y: number, z: number, by = 350): boolean {
    if (z < this.ground(x, y) + 900) return false;
    return !this.cells.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`)?.some((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && z > b.lo - by && z < b.hi + by && b.near(x, y, z, by));
  }

  /** Can it fly this way? (at: 0 … 1. At its ends, where someone has put the camera, it may be close to things.) */
  open(at: (k: number) => Point3, length: number, by = 350): boolean {
    const n = Math.max(2, Math.ceil(length / 200));
    for (let i = 1; i < n; i++) { const k = i / n, [x, y, z] = at(k), end = Math.min(k, 1 - k) * length; if (!this.free(x, y, z, Math.min(by, 40 + end * 0.5))) return false; }
    return true;
  }
}

/** The air around a house (its solids) and the things of a garden, a neighbourhood or a whole site. */
export function airOf(solids: BSolid[], sites: SiteModel[], ground: (x: number, y: number) => number): Air {
  const air = new Air(ground);
  for (const s of solids) for (const p of s.prims) air.add(p);
  for (const m of sites) for (const { s } of m.items) for (const p of s.prims) air.add(p);
  return air;
}

/** The middle of what flies around: the outline and the height of a house, or of everything that stands on a site. */
export interface Whole { c: Vec2; /** Half of the diagonal. */ r: number; ground: number; top: number; /** Where it is looked at from: the side of the entrance or of the street. */ front: Vec2; /** What a picture of all of it has to hold: its outline on the ground, and the highest points over it. */ must?: Point3[] }
