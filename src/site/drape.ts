// 6.1: the ground of a site and everything that lies on it (lawns, paving, paths, roads) as one consistent set of
// triangles. The ground is a grid; a surface is that same grid cut along the surface's outline, so two surfaces can
// never cross each other however the ground bends. Where a surface lies over another one (a path over a lawn) the lower
// one is cut away, so nothing grows through a path. Each surface has a thin edge that closes it down to the ground.

import * as THREE from 'three';
import { type Vec2, v2 } from '../geometry/vec';
import { signedArea, triangulate } from './poly';
import type { TerrainModel } from './terrain';

/** Pieces smaller than this are dropped (mm²): they only come from rounding along shared edges. */
const TINY = 0.5;

const area2 = (p: Vec2[]) => {
  let a = 0;
  for (let i = 0, n = p.length; i < n; i++) { const q = p[i], r = p[(i + 1) % n]; a += q.x * r.y - r.x * q.y; }
  return a;
};

/** The part of a convex polygon left of the line a→b. */
function leftOf(p: Vec2[], a: Vec2, b: Vec2): Vec2[] {
  const nx = -(b.y - a.y), ny = b.x - a.x;
  const out: Vec2[] = [];
  for (let i = 0, n = p.length; i < n; i++) {
    const q = p[i], r = p[(i + 1) % n];
    const fq = (q.x - a.x) * nx + (q.y - a.y) * ny, fr = (r.x - a.x) * nx + (r.y - a.y) * ny;
    if (fq >= 0) out.push(q);
    if ((fq >= 0) !== (fr >= 0)) { const t = fq / (fq - fr); out.push(v2(q.x + (r.x - q.x) * t, q.y + (r.y - q.y) * t)); }
  }
  return out;
}

/** Convex a ∩ convex b (b counter-clockwise). Empty when they do not overlap. */
export function clipConvex(a: Vec2[], b: Vec2[]): Vec2[] {
  let p = a;
  for (let i = 0; i < b.length && p.length; i++) p = leftOf(p, b[i], b[(i + 1) % b.length]);
  return p.length >= 3 && Math.abs(area2(p)) / 2 > TINY ? p : [];
}

/** Convex a minus convex b (b counter-clockwise), as convex pieces. */
export function subtractConvex(a: Vec2[], b: Vec2[]): Vec2[][] {
  if (!clipConvex(a, b).length) return [a];
  const out: Vec2[][] = [];
  let rest = a;
  for (let i = 0; i < b.length && rest.length; i++) {
    const p = b[i], q = b[(i + 1) % b.length];
    const cut = leftOf(rest, q, p);
    if (cut.length >= 3 && Math.abs(area2(cut)) / 2 > TINY) out.push(cut);
    rest = leftOf(rest, p, q);
  }
  return out;
}

/** The cells of the grid a polygon covers: wholly (true), or partly, with the triangles of the polygon there. */
interface Coverage { tris: Vec2[][]; cells: Map<number, true | number[]> }

const BIG = 1 << 21; // cell indices are kept within ±2^20
const keyOf = (i: number, j: number) => (i + (BIG >> 1)) * BIG + (j + (BIG >> 1));

export class GroundGrid {
  readonly step: number;
  /** The whole ground is level: one big cell is enough. */
  readonly level: boolean;
  private readonly x0: number;
  private readonly y0: number;
  private readonly t: TerrainModel;
  private zs = new Map<number, number>();
  private cov = new WeakMap<Vec2[], Coverage>();

  constructor(t: TerrainModel, step: number) {
    this.t = t;
    this.level = !t.tris.length && !t.mounds.length && !t.pads.length;
    this.step = this.level ? 4e6 : step;
    // Level ground: the grid is moved so that the site lies inside one half of one cell.
    this.x0 = this.level ? (t.domain.minX + t.domain.maxX) / 2 - this.step * 0.7 : t.domain.minX;
    this.y0 = this.level ? (t.domain.minY + t.domain.maxY) / 2 - this.step * 0.2 : t.domain.minY;
  }

  /** Height of the ground at a grid point (without the streets sunk into it: those are cut out along their edges). */
  private h(i: number, j: number): number {
    if (this.level) return this.t.base;
    const k = keyOf(i, j);
    let z = this.zs.get(k);
    if (z === undefined) { z = this.t.land(v2(this.x0 + i * this.step, this.y0 + j * this.step)).z; this.zs.set(k, z); }
    return z;
  }

  /** Height of the drawn ground at a point: linear on each half cell. */
  z(p: Vec2): number {
    if (this.level) return this.t.base;
    const fx = (p.x - this.x0) / this.step, fy = (p.y - this.y0) / this.step;
    const i = Math.floor(fx), j = Math.floor(fy);
    return this.zIn(i, j, fx - i >= fy - j, p);
  }

  private zIn(i: number, j: number, lower: boolean, p: Vec2): number {
    const u = (p.x - this.x0) / this.step - i, v = (p.y - this.y0) / this.step - j;
    const a = this.h(i, j), c = this.h(i + 1, j + 1);
    if (lower) { const b = this.h(i + 1, j); return a + (b - a) * u + (c - b) * v; }
    const d = this.h(i, j + 1);
    return a + (c - d) * u + (d - a) * v;
  }

  /** Slope of the ground at a grid point (for smooth shading). */
  private slope(i: number, j: number): [number, number] {
    if (this.level) return [0, 0];
    return [(this.h(i + 1, j) - this.h(i - 1, j)) / (2 * this.step), (this.h(i, j + 1) - this.h(i, j - 1)) / (2 * this.step)];
  }

  private corner(i: number, j: number): Vec2 { return v2(this.x0 + i * this.step, this.y0 + j * this.step); }

  /** Calls f for every cell that a convex polygon (or a segment) touches, row by row. */
  private touch(p: Vec2[], f: (i: number, j: number) => void) {
    const s = this.step, e = s * 1e-7;
    let lo = Infinity, hi = -Infinity;
    for (const q of p) { lo = Math.min(lo, q.y); hi = Math.max(hi, q.y); }
    const j0 = Math.floor((lo - e - this.y0) / s), j1 = Math.floor((hi + e - this.y0) / s);
    for (let j = j0; j <= j1; j++) {
      const ya = this.y0 + j * s - e, yb = this.y0 + (j + 1) * s + e;
      let xa = Infinity, xb = -Infinity;
      for (let k = 0; k < p.length; k++) {
        const q = p[k], r = p[(k + 1) % p.length];
        if (q.y >= ya && q.y <= yb) { xa = Math.min(xa, q.x); xb = Math.max(xb, q.x); }
        for (const y of [ya, yb]) if ((q.y < y) !== (r.y < y)) { const x = q.x + ((y - q.y) / (r.y - q.y)) * (r.x - q.x); xa = Math.min(xa, x); xb = Math.max(xb, x); }
      }
      if (xa > xb) continue;
      const i0 = Math.floor((xa - e - this.x0) / s), i1 = Math.floor((xb + e - this.x0) / s);
      for (let i = i0; i <= i1; i++) f(i, j);
    }
  }

  private coverage(poly: Vec2[]): Coverage {
    let c = this.cov.get(poly);
    if (c) return c;
    const pts = signedArea(poly) < 0 ? poly.slice().reverse() : poly;
    const tris = triangulate(pts).map(([a, b, d]) => [pts[a], pts[b], pts[d]]).filter((t) => Math.abs(area2(t)) / 2 > TINY);
    for (const t of tris) if (area2(t) < 0) t.reverse();
    const cells: Coverage['cells'] = new Map();
    for (let k = 0; k < pts.length; k++) this.touch([pts[k], pts[(k + 1) % pts.length]], (i, j) => { const q = keyOf(i, j); if (!cells.has(q)) cells.set(q, []); });
    tris.forEach((t, n) => this.touch(t, (i, j) => {
      const q = keyOf(i, j), at = cells.get(q);
      // No side of the outline passes here, so the cell is wholly inside.
      if (at === undefined) cells.set(q, true);
      else if (at !== true) at.push(n);
    }));
    c = { tris, cells };
    this.cov.set(poly, c);
    return c;
  }

  /**
   * The ground inside a polygon, lifted, without the parts covered by the `cut` polygons. edge = depth of the thin side
   * that closes the surface down (0 = none).
   */
  surface(poly: Vec2[], lift: number, cut: Vec2[][] = [], edge = 0): THREE.BufferGeometry | null {
    if (poly.length < 3) return null;
    const cov = this.coverage(poly);
    const over = cut.filter((c) => c.length >= 3).map((c) => this.coverage(c));
    const pos: number[] = [], nor: number[] = [];
    const s = this.step;
    const vertex = (i: number, j: number, lower: boolean, p: Vec2) => {
      pos.push(p.x, p.y, this.zIn(i, j, lower, p) + lift);
      if (this.level) { nor.push(0, 0, 1); return; }
      const u = Math.max(0, Math.min(1, (p.x - this.x0) / s - i)), v = Math.max(0, Math.min(1, (p.y - this.y0) / s - j));
      const g = [this.slope(i, j), this.slope(i + 1, j), this.slope(i + 1, j + 1), this.slope(i, j + 1)];
      const w = [(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v];
      let gx = 0, gy = 0;
      for (let k = 0; k < 4; k++) { gx += g[k][0] * w[k]; gy += g[k][1] * w[k]; }
      // Smooth hills, but a sharp step (the side of a level area) keeps its own flat faces.
      const h0 = this.h(i, j), h2 = this.h(i + 1, j + 1);
      const fx = (lower ? this.h(i + 1, j) - h0 : h2 - this.h(i, j + 1)) / s, fy = (lower ? h2 - this.h(i + 1, j) : this.h(i, j + 1) - h0) / s;
      if (Math.hypot(gx - fx, gy - fy) > 0.35) { gx = fx; gy = fy; }
      const l = Math.hypot(gx, gy, 1);
      nor.push(-gx / l, -gy / l, 1 / l);
    };
    for (const [key, at] of cov.cells) {
      const i = Math.floor(key / BIG) - (BIG >> 1), j = (key % BIG) - (BIG >> 1);
      if (at !== true && !at.length) continue;
      // Surfaces above this one in the cell.
      let hidden = false;
      const knives: Vec2[][] = [];
      for (const o of over) {
        const q = o.cells.get(key);
        if (q === true) { hidden = true; break; }
        if (q) for (const n of q) knives.push(o.tris[n]);
      }
      if (hidden) continue;
      const a = this.corner(i, j), b = this.corner(i + 1, j), c = this.corner(i + 1, j + 1), d = this.corner(i, j + 1);
      for (const lower of [true, false]) {
        const half = lower ? [a, b, c] : [a, c, d];
        let pieces: Vec2[][] = at === true ? [half] : at.map((n) => clipConvex(half, cov.tris[n])).filter((p) => p.length);
        for (const k of knives) { if (!pieces.length) break; pieces = pieces.flatMap((p) => subtractConvex(p, k)); }
        for (const p of pieces) for (let k = 1; k + 1 < p.length; k++) {
          vertex(i, j, lower, p[0]); vertex(i, j, lower, p[k]); vertex(i, j, lower, p[k + 1]);
        }
      }
    }
    if (edge > 0) this.edges(poly, lift, edge, pos, nor);
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return g;
  }

  /** Points where a segment passes from one ground triangle to the next, including its ends. */
  breaks(a: Vec2, b: Vec2): Vec2[] {
    if (this.level) return [a, b];
    const ts = [0, 1], s = this.step;
    const lines = (fa: number, fb: number) => {
      const lo = Math.min(fa, fb), hi = Math.max(fa, fb);
      if (hi - lo < 1e-9) return;
      for (let k = Math.ceil(lo); k <= hi; k++) ts.push((k - fa) / (fb - fa));
    };
    const ax = (a.x - this.x0) / s, ay = (a.y - this.y0) / s, bx = (b.x - this.x0) / s, by = (b.y - this.y0) / s;
    lines(ax, bx); lines(ay, by); lines(ax - ay, bx - by);
    ts.sort((p, q) => p - q);
    const out: Vec2[] = [];
    let last = -1;
    for (const t of ts) { if (t < 0 || t > 1 || t - last < 1e-9) continue; out.push(v2(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)); last = t; }
    return out;
  }

  private edges(poly: Vec2[], lift: number, depth: number, pos: number[], nor: number[]) {
    const ccw = signedArea(poly) > 0;
    for (let k = 0; k < poly.length; k++) {
      const a = ccw ? poly[k] : poly[(k + 1) % poly.length], b = ccw ? poly[(k + 1) % poly.length] : poly[k];
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 0.5) continue;
      const nx = (b.y - a.y) / L, ny = -(b.x - a.x) / L;
      const pts = this.breaks(a, b);
      for (let m = 0; m + 1 < pts.length; m++) {
        const p = pts[m], q = pts[m + 1];
        const zp = this.z(p) + lift, zq = this.z(q) + lift;
        pos.push(p.x, p.y, zp - depth, q.x, q.y, zq - depth, q.x, q.y, zq, p.x, p.y, zp - depth, q.x, q.y, zq, p.x, p.y, zp);
        for (let n = 0; n < 6; n++) nor.push(nx, ny, 0);
      }
    }
  }
}

const grids = new WeakMap<TerrainModel, GroundGrid>();
/** The site's ground grid: the same one for the ground, the surfaces and the still images. */
export function groundGrid(t: TerrainModel, step: number): GroundGrid {
  let g = grids.get(t);
  if (!g || (!g.level && Math.abs(g.step - step) > 1e-6)) { g = new GroundGrid(t, step); grids.set(t, g); }
  return g;
}
