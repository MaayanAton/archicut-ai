// 6.1: collects the triangles of things in gardens, on playgrounds and along streets, by kind of surface, with a colour in every
// corner. Flat faces, blocks, bars, round tubes, turned shapes, cushions, sheets of cloth and plates of any outline. Numbers
// in, triangles out (mm); the materials are in mats.ts.

import { triangulate } from '../site/poly';
import { type HouseMesh, Sheet, type Stuff } from './mesh';

export type V3 = [number, number, number];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (u: V3, v: V3): V3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
export const long = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => { const l = long(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A place and a direction of its own: its origin and where its three axes point. */
export interface Frame { o: V3; x: V3; y: V3; z: V3 }
/** Turned around one of the axes (0 x, 1 y, 2 z) by an angle, with its origin at a point. */
export function turnedAt(o: V3, axis: 0 | 1 | 2, deg: number): Frame {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return axis === 0 ? { o, x: [1, 0, 0], y: [0, c, s], z: [0, -s, c] } : axis === 1 ? { o, x: [c, 0, -s], y: [0, 1, 0], z: [s, 0, c] } : { o, x: [c, s, 0], y: [-s, c, 0], z: [0, 0, 1] };
}
const turnIn = (f: Frame, p: V3): V3 => [f.x[0] * p[0] + f.y[0] * p[1] + f.z[0] * p[2], f.x[1] * p[0] + f.y[1] * p[1] + f.z[1] * p[2], f.x[2] * p[0] + f.y[2] * p[1] + f.z[2] * p[2]];

/** The same colour, a little darker or lighter from board to board. */
export const vary = (c: V3, i: number): V3 => { const k = 0.88 + 0.2 * ((((Math.round(i) * 7919) % 97) + 97) % 97) / 97; return [c[0] * k, c[1] * k, c[2] * k]; };

/** Collects triangles by kind of surface. */
export class Pieces {
  readonly out: HouseMesh = {};
  private f: Frame | null = null;
  /** Another kind of surface in the place of the usual one: a piece in the finish that was chosen for it. */
  as: Partial<Record<Stuff, Stuff>> = {};
  private sheet(s: Stuff): Sheet { return (this.out[this.as[s] ?? s] ??= new Sheet()); }
  private put(k: Sheet, p: V3, n: V3, c: V3, u: number, v: number) {
    if (this.f) { p = add(this.f.o, turnIn(this.f, p)); n = turnIn(this.f, n); }
    k.pos.push(...p); k.nor.push(...n); k.col.push(...c); k.uv.push(u, v);
  }
  /** Everything that `make` adds is described in the frame f. */
  within(f: Frame, make: () => void) {
    const was = this.f;
    this.f = was ? { o: add(was.o, turnIn(was, f.o)), x: turnIn(was, f.x), y: turnIn(was, f.y), z: turnIn(was, f.z) } : f;
    make();
    this.f = was;
  }

  /** A flat four-sided face; it is seen from the side its corners go around to the left. The grain of wood runs along its longer side. */
  quad(p: [V3, V3, V3, V3], c: V3, s: Stuff, uv: [number, number] = [0, 0], soft?: V3[]) {
    const k = this.sheet(s), at = k.pos.length / 3, e = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]] as V3, f = [p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]] as V3, n = unit(cross(e, f)), a = long(e), b = long(f);
    const turn = s === 'timber' && b > a;
    p.forEach((q, i) => {
      const m = soft?.[i] ?? n, x = i === 1 || i === 2 ? a : 0, y = i > 1 ? b : 0;
      this.put(k, q, m, c, uv[0] + (turn ? y : x), uv[1] + (turn ? x : y));
    });
    k.idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }

  /** A block from a corner along three edges (right-handed: u × v looks along w). leave: faces left out, from 'uvwUVW' (the far ones are capitals). */
  block(o: V3, u: V3, v: V3, w: V3, c: V3, s: Stuff, leave = '') {
    const shift: [number, number] = [Math.abs(o[0] * 0.37 + o[1] * 0.71 + o[2] * 1.3) % 900, Math.abs(o[2] * 0.9 + o[1] * 0.13) % 500], U = add(o, u), V = add(o, v), W = add(o, w), UV = add(U, v), UW = add(U, w), VW = add(V, w), UVW = add(UV, w);
    if (!leave.includes('v')) this.quad([o, U, UW, W], c, s, shift);
    if (!leave.includes('V')) this.quad([V, VW, UVW, UV], c, s, shift);
    if (!leave.includes('w')) this.quad([o, V, UV, U], c, s, shift);
    if (!leave.includes('W')) this.quad([W, UW, UVW, VW], c, s, shift);
    if (!leave.includes('u')) this.quad([o, W, VW, V], c, s, shift);
    if (!leave.includes('U')) this.quad([U, UV, UVW, UW], c, s, shift);
  }

  /** An upright post in the middle of (x, y), turned so that its width lies along t. */
  post(p: V3, t: [number, number], w: number, d: number, h: number, c: V3, s: Stuff, leave = 'w') {
    const u: V3 = [t[0] * w, t[1] * w, 0], v: V3 = [-t[1] * d, t[0] * d, 0];
    this.block(add(add(p, u, -0.5), v, -0.5), u, v, [0, 0, h], c, s, leave);
  }

  /** A straight piece from a to b, w across and h high, its middle on the line. */
  beam(a: V3, b: V3, w: number, h: number, c: V3, s: Stuff, leave = '') {
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(u[0], u[1]);
    if (l < 1) return;
    const v: V3 = [(-u[1] / l) * w, (u[0] / l) * w, 0];
    this.block([a[0] - v[0] / 2, a[1] - v[1] / 2, a[2] - h / 2], u, v, [0, 0, h], c, s, leave);
  }

  /** Rings around an axis, one over the other: [radius, height] from below; turns: how many sides. cap: closed at the top, the bottom. Soft where the line bends a little. */
  lathe(p: V3, line: [number, number][], sides: number, c: V3, s: Stuff, cap = '') {
    const ring = (r: number, z: number, i: number): V3 => { const a = (i / sides) * Math.PI * 2; return [p[0] + r * Math.cos(a), p[1] + r * Math.sin(a), p[2] + z]; };
    const up = line.slice(1).map(([r1, z1], k) => Math.atan2(line[k][0] - r1, z1 - line[k][1])), bend = (k: number, q: number) => { const a = up[k], b = up[q]; return b === undefined || Math.abs(a - b) > 0.62 ? a : (a + b) / 2; };
    let run = 0;
    for (let k = 0; k + 1 < line.length; k++) {
      const [r0, z0] = line[k], [r1, z1] = line[k + 1], u0 = bend(k, k - 1), u1 = bend(k, k + 1), wide = 2 * Math.max(r0, 1) * Math.sin(Math.PI / sides);
      for (let i = 0; i < sides; i++) {
        const n = (j: number, u: number): V3 => { const a = (j / sides) * Math.PI * 2; return [Math.cos(a) * Math.cos(u), Math.sin(a) * Math.cos(u), Math.sin(u)]; };
        this.quad([ring(r0, z0, i), ring(r0, z0, i + 1), ring(r1, z1, i + 1), ring(r1, z1, i)], c, s, [i * wide, run], [n(i, u0), n(i + 1, u0), n(i + 1, u1), n(i, u1)]);
      }
      run += Math.hypot(r1 - r0, z1 - z0);
    }
    for (const top of [true, false]) if (cap.includes(top ? 't' : 'b')) {
      const [r, z] = line[top ? line.length - 1 : 0], m: V3 = [p[0], p[1], p[2] + z];
      for (let i = 0; i < sides; i += 2) { const a = ring(r, z, i), b = ring(r, z, i + 1), q = ring(r, z, i + 2); if (top) this.quad([m, a, b, q], c, s); else this.quad([m, q, b, a], c, s); }
    }
  }

  /** A rectangular bar from a to b in any direction: w wide along `across`, t thick. */
  bar(a: V3, b: V3, across: V3, w: number, t: number, c: V3, s: Stuff, leave = '') {
    const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], d = unit(u), q = add(across, d, -dot(across, d)), v = unit(q), n = cross(d, v);
    this.block(add(add(a, v, -w / 2), n, -t / 2), u, [v[0] * w, v[1] * w, v[2] * w], [n[0] * t, n[1] * t, n[2] * t], c, s, leave);
  }

  /** A round bar along a path, of one radius or one per point, smooth around; its ends are closed. */
  tube(path: V3[], r: number | number[], sides: number, c: V3, s: Stuff, cap = true) {
    const k = this.sheet(s), at = k.pos.length / 3, N = path.length, R = (i: number) => (typeof r === 'number' ? r : r[i]), T = path.map((_, i) => unit(add(path[Math.min(N - 1, i + 1)], path[Math.max(0, i - 1)], -1)));
    let u = unit(cross(Math.abs(T[0][2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], T[0])), run = 0;
    const ends: V3[][] = [];
    const around = (i: number, j: number): V3 => { const a = (j / sides) * Math.PI * 2, w = cross(T[i], u); return [u[0] * Math.cos(a) + w[0] * Math.sin(a), u[1] * Math.cos(a) + w[1] * Math.sin(a), u[2] * Math.cos(a) + w[2] * Math.sin(a)]; };
    for (let i = 0; i < N; i++) {
      if (i) { u = unit(add(u, T[i], -dot(u, T[i]))); run += long(add(path[i], path[i - 1], -1)); }
      for (let j = 0; j <= sides; j++) { const n = around(i, j), x = (j / sides) * Math.PI * 2 * R(i); this.put(k, add(path[i], n, R(i)), n, c, s === 'timber' ? run : x, s === 'timber' ? x : run); }
      if (i) for (let j = 0; j < sides; j++) { const a = at + (i - 1) * (sides + 1) + j, b = a + sides + 1; k.idx.push(a, a + 1, b + 1, a, b + 1, b); }
      if (!i || i === N - 1) ends.push(Array.from({ length: sides }, (_, j) => add(path[i], around(i, j), R(i))));
    }
    if (cap) ends.forEach((e, q) => {
      const i = q ? N - 1 : 0, o = k.pos.length / 3, n = q ? T[i] : ([-T[i][0], -T[i][1], -T[i][2]] as V3);
      if (R(i) <= 1) return;
      for (const x of e) this.put(k, x, n, c, 0, 0);
      for (let j = 1; j + 1 < sides; j++) if (q) k.idx.push(o, o + j, o + j + 1); else k.idx.push(o, o + j + 1, o + j);
    });
  }

  /** A cushion, a stone, a rounded block: flat in the middle, soft at its edges (round: 0 a box, 1 an egg). */
  pad(a: V3, b: V3, c: V3, s: Stuff, o: { round?: number; side?: number; nu?: number; nv?: number } = {}) {
    const k = this.sheet(s), at = k.pos.length / 3, { nu = 20, nv = 8 } = o, e1 = Math.max(0.12, o.round ?? 0.45), e2 = Math.max(0.08, o.side ?? 0.28), pw = (x: number, e: number) => Math.sign(x) * Math.abs(x) ** e, h: V3 = [(b[0] - a[0]) / 2, (b[1] - a[1]) / 2, (b[2] - a[2]) / 2], m = mix(a, b, 0.5);
    for (let i = 0; i <= nv; i++) for (let j = 0; j <= nu; j++) {
      const f = ((i / nv) - 0.5) * Math.PI, g = (j / nu) * Math.PI * 2, cf = Math.max(0, Math.cos(f)), q: V3 = [h[0] * pw(cf, e1) * pw(Math.cos(g), e2), h[1] * pw(cf, e1) * pw(Math.sin(g), e2), h[2] * pw(Math.sin(f), e1)];
      const n = unit([pw(cf, 2 - e1) * pw(Math.cos(g), 2 - e2) / h[0], pw(cf, 2 - e1) * pw(Math.sin(g), 2 - e2) / h[1], pw(Math.sin(f), 2 - e1) / h[2]]);
      this.put(k, add(m, q), cf < 1e-6 ? [0, 0, Math.sign(f)] : n, c, q[0] + q[2] * 0.5, q[1] + q[2] * 0.5);
      if (i && j) { const x = at + (i - 1) * (nu + 1) + j - 1, y = x + nu + 1; k.idx.push(x, x + 1, y + 1, x, y + 1, y); }
    }
  }

  /** A smooth surface through rows of points; seen from both sides unless one is enough (from where the rows go to the left and up). */
  cloth(rows: V3[][], c: V3, s: Stuff, both = true) {
    const m = rows.length, n = rows[0].length, P = (i: number, j: number) => rows[Math.max(0, Math.min(m - 1, i))][Math.max(0, Math.min(n - 1, j))], N = rows.map((r, i) => r.map((_, j) => unit(cross(add(P(i, j + 1), P(i, j - 1), -1), add(P(i + 1, j), P(i - 1, j), -1)))));
    for (const side of both ? [1, -1] : [1]) {
      const k = this.sheet(s), at = k.pos.length / 3;
      let v = 0;
      for (let i = 0; i < m; i++) {
        let u = 0;
        if (i) v += long(add(P(i, n >> 1), P(i - 1, n >> 1), -1));
        for (let j = 0; j < n; j++) { if (j) u += long(add(P(i, j), P(i, j - 1), -1)); const q = N[i][j]; this.put(k, P(i, j), [q[0] * side, q[1] * side, q[2] * side], c, u, v); }
        if (i) for (let j = 0; j + 1 < n; j++) { const a = at + (i - 1) * n + j, b = a + n; if (side > 0) k.idx.push(a, a + 1, b + 1, a, b + 1, b); else k.idx.push(a, b + 1, a + 1, a, b, b + 1); }
      }
    }
  }

  /** A plate of any outline (to the left around) between two heights. soft: its edge is round; bevel: its upper edge is broken; under: its lower side is seen. */
  plate(pts: [number, number][], z0: number, z1: number, c: V3, s: Stuff, o: { soft?: boolean; bevel?: number; under?: boolean } = {}) {
    const n = pts.length, b = Math.min(o.bevel ?? 0, (z1 - z0) * 0.9), dir = pts.map((p, i) => { const q = pts[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, (p[0] - q[0]) / l]; });
    // The way out at a corner, so long that both its edges move by one.
    const out = pts.map((_, i) => { const a = dir[(i + n - 1) % n], d = dir[i], x = a[0] + d[0], y = a[1] + d[1], l = Math.max(0.5, 1 + a[0] * d[0] + a[1] * d[1]); return [x / l, y / l]; }), inner = pts.map(([x, y], i): [number, number] => [x - out[i][0] * b, y - out[i][1] * b]);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, N = (q: number, up: number): V3 => { const v = o.soft ? out[q] : dir[i]; return unit([v[0], v[1], up]); }, A = pts[i], B = pts[j], Ai = inner[i], Bi = inner[j];
      this.quad([[A[0], A[1], z0], [B[0], B[1], z0], [B[0], B[1], z1 - b], [A[0], A[1], z1 - b]], c, s, [0, 0], [N(i, 0), N(j, 0), N(j, 0), N(i, 0)]);
      if (b) this.quad([[A[0], A[1], z1 - b], [B[0], B[1], z1 - b], [Bi[0], Bi[1], z1], [Ai[0], Ai[1], z1]], c, s, [0, 0], [N(i, 0.9), N(j, 0.9), N(j, 0.9), N(i, 0.9)]);
    }
    const k = this.sheet(s), faces = triangulate(inner.map(([x, y]) => ({ x, y })));
    for (const up of o.under ? [1, -1] : [1]) {
      const at = k.pos.length / 3;
      for (const [x, y] of up > 0 ? inner : pts) this.put(k, [x, y, up > 0 ? z1 : z0], [0, 0, up], c, x, y);
      for (const [x, y, z] of faces) if (up > 0) k.idx.push(at + x, at + y, at + z); else k.idx.push(at + x, at + z, at + y);
    }
  }
}
