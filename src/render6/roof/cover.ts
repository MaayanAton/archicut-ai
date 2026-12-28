// 6.1: real roof tiles. On every flat slope of a roof the tiles are laid in courses from the lower edge up to the ridge, a
// whole number of them where the slope is a rectangle, and cut at hips, valleys and roof windows. Half-round tiles or
// folded strips close the ridge, the hips and the sides. The size of the roof does not change: the tiles lie inside its
// thickness, and only their rolls stand a few mm over the drawn line. Plain numbers in, triangles out. mm.

import * as THREE from 'three';
import { type Vec2, v2 } from '../../geometry/vec';
import { dot, pointInPoly, signedArea } from '../../site/poly';
import { linAt, type Lin } from '../../site/prims';
import type { TileShape } from '../../materials/roofTile';
import { rng } from '../noise';

export interface CoverPiece { poly: Vec2[]; holes?: Vec2[][]; top: Lin; /** Upright thickness of the roof there. */ thick: number }
export interface CoverSize { tw: number; th: number; detail: 0 | 1 | 2; seed: number }
export interface Cover { pos: number[]; nor: number[]; /** mm on the surface. */ uv: number[]; col: number[]; idx: number[]; /** How far the roof under every piece goes down to make room for the tiles (upright). */ sink: number[]; tiles: number }

type V3 = [number, number, number];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const d3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Slopes flatter than this hold no tiles. */
export const LEAST = 0.05;
/** More triangles than this are not worth it: the roof shows the picture of its tiles instead. */
const MOST = 700_000;
/** The tiles lie this far over the roof under them, and their highest places this far over the drawn line of the roof. */
const AIR = 6, PROUD = 8;

type Kind = 'eave' | 'top' | 'side' | 'crease' | 'valley' | 'inner' | 'window';
interface Edge { a: Vec2; b: Vec2; /** Outwards. */ o: Vec2; kind: Kind; other: number }
/** A slope: a plane with its directions along the level line (U) and up (E, in the plan), and all pieces that lie in it. */
interface Slope { T: Lin; cos: number; U: Vec2; E: Vec2; N: V3; sink: number; list: number[]; edges: Edge[] }

const planeOf = (T: Lin) => { const t = Math.hypot(T.cx, T.cy), cos = 1 / Math.hypot(1, t), E = v2(T.cx / t, T.cy / t); return { cos, E, U: v2(E.y, -E.x), N: [-T.cx * cos, -T.cy * cos, cos] as V3 }; };
const inside = (p: Vec2, c: CoverPiece) => pointInPoly(p, c.poly) && !c.holes?.some((h) => pointInPoly(p, h));
const ring = (p: Vec2[], ccw: boolean) => (signedArea(p) > 0 === ccw ? p : p.slice().reverse());

/** Finds out what lies beyond every edge of the pieces. */
function slopesOf(list: CoverPiece[]): Slope[] {
  const out: Slope[] = [], of: number[] = [];
  list.forEach((c, i) => {
    let k = out.findIndex((s) => Math.hypot(s.T.cx - c.top.cx, s.T.cy - c.top.cy) < 1e-3 && Math.abs(linAt(s.T, c.poly[0]) - linAt(c.top, c.poly[0])) < 3);
    if (k < 0) { k = out.length; out.push({ T: c.top, ...planeOf(c.top), sink: 0, list: [], edges: [] }); }
    out[k].list.push(i); of[i] = k;
  });
  list.forEach((c, i) => {
    const s = out[of[i]];
    [ring(c.poly, true), ...(c.holes ?? []).map((h) => ring(h, false))].forEach((r, hole) => r.forEach((a, k) => {
      const b = r[(k + 1) % r.length], l = Math.hypot(b.x - a.x, b.y - a.y); if (l < 1) return;
      const d = v2((b.x - a.x) / l, (b.y - a.y) / l), o = v2(d.y, -d.x), m = v2((a.x + b.x) / 2, (a.y + b.y) / 2), q = v2(m.x + o.x * 4, m.y + o.y * 4), z = linAt(c.top, m);
      let kind: Kind | null = null, other = -1;
      for (let j = 0; j < list.length && !kind; j++) {
        if (j === i || Math.abs(linAt(list[j].top, m) - z) > 40 || !inside(q, list[j])) continue;
        other = j; const f = v2(m.x + o.x * 50, m.y + o.y * 50);
        kind = of[j] === of[i] ? 'inner' : linAt(list[j].top, f) < linAt(c.top, f) - 0.5 ? 'crease' : 'valley';
      }
      if (!kind) { const up = dot(d, s.E), over = dot(o, s.E); kind = hole ? 'window' : Math.abs(up) < 0.17 ? (over < 0 ? 'eave' : 'top') : 'side'; }
      s.edges.push({ a, b, o, kind, other });
    }));
  });
  return out;
}

/** The outline of a piece, moved outwards by `d` mm (in the plan) at its lower edges. */
function reach(c: CoverPiece, s: Slope, d: number): Vec2[] {
  const r = ring(c.poly, true), n = r.length;
  const low = (i: number) => { const a = r[i], b = r[(i + 1) % n], e = s.edges.find((x) => x.a === a && x.b === b); return e?.kind === 'eave' ? e : null; };
  return r.map((p, i) => {
    const e0 = low((i + n - 1) % n), e1 = low(i); if (!e0 && !e1) return p;
    const line = (k: number, e: Edge | null) => { const a = r[k], b = r[(k + 1) % n], m = e ? d : 0, o = e?.o ?? v2(0, 0); return { x: a.x + o.x * m, y: a.y + o.y * m, dx: b.x - a.x, dy: b.y - a.y }; };
    const A = line((i + n - 1) % n, e0), B = line(i, e1), det = A.dx * B.dy - A.dy * B.dx, o = (e1 ?? e0)!.o;
    if (Math.abs(det) < 1e-3 * Math.hypot(A.dx, A.dy) * Math.hypot(B.dx, B.dy)) return v2(p.x + o.x * d, p.y + o.y * d);
    const t = ((B.x - A.x) * B.dy - (B.y - A.y) * B.dx) / det, q = v2(A.x + A.dx * t, A.y + A.dy * t);
    return Math.hypot(q.x - p.x, q.y - p.y) < d * 4 ? q : v2(p.x + o.x * d, p.y + o.y * d);
  });
}

/** One corner of a triangle while it is cut: place on the slope (u, v), height, straight-up direction, picture and colour. */
type Corner = number[]; // u, v, n, nu, nv, nn, s, t, r, g, b
/** Cuts a polygon to the left side of the line a → b. */
function cut(p: Corner[], ax: number, ay: number, bx: number, by: number): Corner[] {
  const l = Math.hypot(bx - ax, by - ay) || 1, out: Corner[] = [], side = (q: Corner) => { const d = ((bx - ax) * (q[1] - ay) - (by - ay) * (q[0] - ax)) / l; return Math.abs(d) < 0.02 ? 0 : d; };
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], da = side(a), db = side(b);
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const t = da / (da - db); out.push(a.map((v, k) => v + (b[k] - v) * t)); }
  }
  return out;
}

/** Does the segment pass through the box? */
function meets(ax: number, ay: number, bx: number, by: number, x0: number, y0: number, x1: number, y1: number): boolean {
  if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) return false;
  const dx = bx - ax, dy = by - ay, s = (x: number, y: number) => dx * (y - ay) - dy * (x - ax), q = [s(x0, y0), s(x1, y0), s(x1, y1), s(x0, y1)];
  return Math.min(...q) <= 0 && Math.max(...q) >= 0;
}

/** The cross-section as strips: corners with their heights and sideways slant; sharp turns have two corners. */
function section(T: TileShape, d: 0 | 1 | 2, w: number) {
  const us = T.us[d], h = us.map((u) => T.at(u)), ang = us.slice(1).map((u, i) => Math.atan2(h[i + 1] - h[i], (u - us[i]) * w)), strips: { u: [number, number]; h: [number, number]; a: [number, number] }[] = [];
  const at = (i: number, k: number) => { const j = i + k; if (j < 0 || j >= ang.length) return ang[i]; return Math.abs(ang[j] - ang[i]) < 1.05 ? (ang[j] + ang[i]) / 2 : ang[i]; };
  ang.forEach((_, i) => strips.push({ u: [us[i], us[i + 1]], h: [h[i], h[i + 1]], a: [at(i, -1), at(i, 1)] }));
  return strips;
}

/**
 * Lays the tiles of one roof. Returns null when it has no slope that can hold them, or when there would be too many: then
 * the roof keeps its own surface with a picture of the tiles.
 */
export function coverRoof(list: CoverPiece[], T: TileShape, size: CoverSize): Cover | null {
  const slopes = slopesOf(list), out: Cover = { pos: [], nor: [], uv: [], col: [], idx: [], sink: list.map(() => 0), tiles: 0 };
  if (!slopes.length || slopes.some((s) => 1 / s.cos < Math.hypot(1, LEAST) || 1 / s.cos > 12)) return null;
  const high = AIR + T.hi - T.lo + T.nose, R = rng(size.seed * 31 + 7);
  let area = 0;
  for (const s of slopes) {
    s.sink = Math.max(0, Math.min(high - PROUD, 0.45 * s.cos * Math.min(...s.list.map((i) => list[i].thick))));
    for (const i of s.list) { out.sink[i] = s.sink / s.cos; area += (Math.abs(signedArea(list[i].poly)) - (list[i].holes ?? []).reduce((a, h) => a + Math.abs(signedArea(h)), 0)) / s.cos; }
  }
  // Large roofs are drawn more simply.
  const count = (d: 0 | 1 | 2) => (area / (size.tw * (T.nose ? size.th : 2000))) * (T.us[d].length - 1) * 2 * (T.nose ? [2, 3, 4][d] : 1);
  let detail = size.detail; while (detail > 0 && count(detail) > MOST * 0.55) detail = (detail - 1) as 0 | 1;
  if (count(detail) > MOST) return null;

  /** A corner of a slope in space. */
  const put = (s: Slope, c: Corner) => {
    const v = c[1] * s.cos, x = s.U.x * c[0] + s.E.x * v, y = s.U.y * c[0] + s.E.y * v, z = s.T.c + s.T.cx * x + s.T.cy * y, tan = Math.sqrt(1 - s.cos * s.cos);
    out.pos.push(x + s.N[0] * c[2], y + s.N[1] * c[2], z + s.N[2] * c[2]);
    // Up the slope in space: E · cos, sin.
    const e: V3 = [s.E.x * s.cos, s.E.y * s.cos, tan];
    out.nor.push(...unit([s.U.x * c[3] + e[0] * c[4] + s.N[0] * c[5], s.U.y * c[3] + e[1] * c[4] + s.N[1] * c[5], e[2] * c[4] + s.N[2] * c[5]]));
    out.uv.push(c[6], c[7]); out.col.push(c[8], c[9], c[10]);
    return out.pos.length / 3 - 1;
  };
  const face = (s: Slope, p: Corner[]) => { const at = p.map((c) => put(s, c)); for (let i = 1; i + 1 < at.length; i++) out.idx.push(at[0], at[i], at[i + 1]); };
  const soft = (x: number, y: number) => 0.5 + 0.25 * (Math.sin(x * 0.00173 + size.seed) * Math.cos(y * 0.00219 - size.seed * 1.7) + Math.sin((x + y) * 0.00071 + 2.1 * size.seed));
  /** Tone and warmth of a tile at a place of the roof. */
  const paint = (x: number, y: number): V3 => {
    const e = R() + R() - 1, old = R() < 0.05 ? 0.8 : 1, k = Math.exp(e * T.tone * 1.3) * old * (1 + (soft(x, y) - 0.5) * T.tone * 1.4), w = (R() - 0.5) * 2 * T.warm;
    return [k * (1 + w), k, k * (1 - w)];
  };

  for (const s of slopes) {
    const mine = s.list.map((i) => list[i]), n0 = -s.sink + AIR - T.lo;
    const flatOut = (p: Vec2): [number, number] => [dot(p, s.U), dot(p, s.E) / s.cos];
    const shapes = mine.map((c) => { const outer = reach(c, s, T.over * s.cos).map(flatOut), holes = (c.holes ?? []).map((h) => ring(h, false).map(flatOut)), V = (r: [number, number][]) => r.map(([x, y]) => new THREE.Vector2(x, y)), all = [outer, ...holes].flat(); return { outer, holes, tris: THREE.ShapeUtils.triangulateShape(V(outer), holes.map(V)).map((t) => { const [a, b, c] = t.map((i) => all[i]); return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0 ? [a, b, c] : [a, c, b]; }) }; });
    const pts = shapes.flatMap((x) => x.outer), u0 = Math.min(...pts.map((p) => p[0])), u1 = Math.max(...pts.map((p) => p[0])), v0 = Math.min(...pts.map((p) => p[1])), v1 = Math.max(...pts.map((p) => p[1]));
    // The real borders of the slope (seams between pieces of the same slope do not cut any tile).
    const borders: number[][] = [];
    mine.forEach((c, k) => {
      const r = ring(c.poly, true);
      const rim = (pt: [number, number][], src: Vec2[]) => pt.forEach((p, i) => { const e = s.edges.find((x) => x.a === src[i] && x.b === src[(i + 1) % src.length]); if (e && e.kind !== 'inner') { const q = pt[(i + 1) % pt.length]; borders.push([...p, ...q]); } });
      rim(shapes[k].outer, r); (c.holes ?? []).forEach((h, j) => rim(shapes[k].holes[j], ring(h, false)));
    });
    const triangles = shapes.flatMap((x) => x.tris), has = (x: number, y: number) => triangles.some(([a, b, c]) => { const e = (p: number[], q: number[]) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]); return e(a, b) >= 0 && e(b, c) >= 0 && e(c, a) >= 0; });
    const nu = Math.max(1, Math.round((u1 - u0) / size.tw)), w = (u1 - u0) / nu, nv = T.nose ? Math.max(1, Math.round((v1 - v0) / size.th)) : 1, L = (v1 - v0) / nv, strips = section(T, detail, w);

    for (let j = 0; j < nv; j++) for (let i = T.half && j % 2 ? -1 : 0; i < nu; i++) {
      const ua = u0 + (i + (T.half && j % 2 ? 0.5 : 0)) * w, ub = ua + w, va = v0 + j * L, vb = va + L, P = s.U.x * ua + s.E.x * va * s.cos, Q = s.U.y * ua + s.E.y * va * s.cos;
      const tone = paint(P, Q), sx = R() * 4000, sy = R() * 4000, loose = detail ? (R() - 0.5) * 2 * T.loose : 0, slip = detail && j ? (R() - 0.5) * 2 * T.loose : 0;
      const near = borders.filter((b) => meets(b[0], b[1], b[2], b[3], ua + 0.5, va + 0.5, ub - 0.5, vb - 0.5)), whole = !near.length;
      if (whole && !has((ua + ub) / 2, (va + vb) / 2)) continue;
      out.tiles++;
      const parts = whole ? [] : triangles.filter(([a, b, c]) => Math.max(a[0], b[0], c[0]) >= ua && Math.min(a[0], b[0], c[0]) <= ub && Math.max(a[1], b[1], c[1]) >= va - 5 && Math.min(a[1], b[1], c[1]) <= vb);
      const nose = Math.max(0, T.nose + loose), tilt = nose / L, span = Math.max(20, T.hi - T.lo);
      const C = (u: number, v: number, n: number, nx: number, ny: number, nn: number, k: number): Corner => [ua + u * w, va + v, n0 + n, nx, ny, nn, u * w + sx, v + sy, tone[0] * k, tone[1] * k, tone[2] * k];
      const emit = (p: Corner[]) => {
        if (whole) { face(s, p); return; }
        for (const t of parts) { let q = p; for (let k = 0; k < 3 && q.length > 2; k++) q = cut(q, t[k][0], t[k][1], t[(k + 1) % 3][0], t[(k + 1) % 3][1]); if (q.length > 2) face(s, q); }
      };
      for (const { u, h, a } of strips) {
        const deep = (k: 0 | 1) => 1 - 0.3 * Math.min(1, (T.hi - h[k]) / span) * Math.min(1, span / 30), nx = [-Math.sin(a[0]), -Math.sin(a[1])], nn = [Math.cos(a[0]), Math.cos(a[1])];
        const row = (v: number, up: number, k: number): [Corner, Corner] => [C(u[0], v, h[0] + up, nx[0], tilt * nn[0], nn[0], k * deep(0)), C(u[1], v, h[1] + up, nx[1], tilt * nn[1], nn[1], k * deep(1))];
        // The surface, darker where the next course covers it.
        const rows = !T.nose ? [row(0, 0, 1), row(L, 0, 1)] : detail === 0 ? [row(slip, nose, 1), row(L, 0, 0.72)] : detail === 1 ? [row(slip, nose, 1), row(L * 0.86, nose * 0.14, 0.95), row(L, 0, 0.5)] : [row(slip, nose - 3, 0.95), row(slip + 5, nose, 1.02), row(L * 0.88, nose * 0.12, 0.96), row(L, 0, 0.45)];
        for (let k = 0; k + 1 < rows.length; k++) emit([rows[k][0], rows[k][1], rows[k + 1][1], rows[k + 1][0]]);
        if (!T.nose) continue;
        // The lower edge; at the bottom of the roof it goes down to the roof itself.
        const top = detail === 2 ? nose - 3 : nose, foot = (k: 0 | 1) => (j ? h[k] - 3 : T.lo - AIR + 1);
        emit([C(u[0], slip, foot(0), 0, -1, 0, 0.45), C(u[1], slip, foot(1), 0, -1, 0, 0.45), C(u[1], slip, h[1] + top, 0, -1, 0, 0.9), C(u[0], slip, h[0] + top, 0, -1, 0, 0.9)]);
      }
      if (!T.nose && !j) {
        const [a, b] = [C(0, 0, T.lo - AIR + 1, 0, -1, 0, 0.6), C(1, 0, T.lo - AIR + 1, 0, -1, 0, 0.6)], [c, d] = [C(1, 0, 2, 0, -1, 0, 0.9), C(0, 0, 2, 0, -1, 0, 0.9)]; emit([a, b, c, d]);
      }
    }
    // Dark ground under the tiles, so that nothing light shows between two of them.
    for (const [a, b, c] of triangles) face(s, [a, b, c].map((p): Corner => [p[0], p[1], -s.sink + 1, 0, 0, 1, p[0], p[1], 0.28, 0.26, 0.25]));
    // The under side of the lowest course, where it reaches past the roof.
    for (const e of s.edges) if (e.kind === 'eave') {
      const [a, b] = [flatOut(e.a), flatOut(e.b)], d = T.over, k = paint(e.a.x, e.a.y), q = (p: [number, number], v: number): Corner => [p[0], p[1] - v, -s.sink - 1, 0, 0, -1, p[0], v, k[0] * 0.6, k[1] * 0.6, k[2] * 0.6];
      face(s, [q(a, 0), q(b, 0), q(b, d), q(a, d)]);
    }
  }
  closeEdges(slopes, T, detail, out, paint);
  return out.pos.length / 3 && out.idx.length / 3 <= MOST * 1.6 ? out : null;
}

/** Ridges, hips and sides. */
function closeEdges(slopes: Slope[], T: TileShape, detail: 0 | 1 | 2, out: Cover, paint: (x: number, y: number) => V3) {
  const of = (i: number) => slopes.find((s) => s.list.includes(i))!;
  const mid = T.lo + (T.hi - T.lo) * 0.45;
  /** A strip with a constant cross-section (x to the right of the way, y up), in lengths of about `len`, each a little narrower at its far end. */
  const along = (A: V3, B: V3, up: V3, line: [number, number][], o: { len: number; taper: number; smooth: boolean; closed: boolean }) => {
    const d = sub(B, A), total = Math.hypot(...d); if (total < 20) return;
    const t = unit(d), right = unit(cross(t, up)), n = Math.max(1, Math.round(total / o.len)), l = total / n;
    const at = (z: number, x: number, y: number): V3 => add(add(add(A, t, z), right, x), up, y), dir = (x: number, y: number): V3 => unit(add([right[0] * x, right[1] * x, right[2] * x], up, y));
    const seg = line.slice(1).map((q, i) => { const dx = q[0] - line[i][0], dy = q[1] - line[i][1], m = Math.hypot(dx, dy) || 1; return [-dy / m, dx / m] as [number, number]; });
    const nrm = (i: number, k: number) => { const a = seg[i], b = seg[i + k]; return !o.smooth || !b || a[0] * b[0] + a[1] * b[1] < 0.5 ? a : ([a[0] + b[0], a[1] + b[1]] as [number, number]); };
    const cx = 0, cy = Math.min(...line.map((q) => q[1]));
    for (let i = 0; i < n; i++) {
      const z0 = i * l, z1 = z0 + l, c = paint(A[0] + t[0] * z0, A[1] + t[1] * z0), sx = (i * 733) % 3000;
      const v = (z: number, q: [number, number], k: number, nn: [number, number], light: number, shift: number) => { const p = at(z, cx + (q[0] - cx) * k, cy + (q[1] - cy) * k); out.pos.push(...p); out.nor.push(...dir(nn[0], nn[1])); out.uv.push(sx + shift, z); out.col.push(c[0] * light, c[1] * light, c[2] * light); return out.pos.length / 3 - 1; };
      let run = 0;
      for (let k = 0; k + 1 < line.length; k++) {
        const p = line[k], q = line[k + 1], w = Math.hypot(q[0] - p[0], q[1] - p[1]), na = nrm(k, -1), nb = nrm(k, 1), far = o.taper < 1 ? 0.7 : 1;
        const a = v(z0, p, 1, na, 1, run), b = v(z0, q, 1, nb, 1, run + w), e = v(z1, q, o.taper, nb, far, run + w), f = v(z1, p, o.taper, na, far, run);
        out.idx.push(a, b, e, a, e, f); run += w;
      }
      // The front of every piece, and the closed ends.
      const cap = (z: number, k: number, s: number, light: number, inner: number) => {
        const N: V3 = [t[0] * s, t[1] * s, t[2] * s], w = (q: [number, number], kk: number) => { out.pos.push(...at(z, cx + (q[0] - cx) * kk, cy + (q[1] - cy) * kk)); out.nor.push(...N); out.uv.push(sx + q[0], q[1]); out.col.push(c[0] * light, c[1] * light, c[2] * light); return out.pos.length / 3 - 1; };
        for (let j = 0; j + 1 < line.length; j++) { const a = w(line[j], k), b = w(line[j + 1], k), e = w(line[j + 1], inner), f = w(line[j], inner); if (s < 0) out.idx.push(a, f, e, a, e, b); else out.idx.push(a, b, e, a, e, f); }
      };
      if (o.closed && i === 0) cap(z0, 1, -1, 0.75, 0); else if (o.taper < 1) cap(z0, 1, -1, 0.7, o.taper);
      if (o.closed && i === n - 1) cap(z1, o.taper, 1, 0.75, 0);
    }
  };
  const arc = (r: number, from: number, to: number, y: number, x = 0): [number, number][] => { const n = [6, 9, 14][detail]; return Array.from({ length: n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return [x + r * Math.sin(a), y + r * Math.cos(a)]; }); };

  const done = new Set<string>();
  for (const s of slopes) for (const e of s.edges) {
    const P = (p: Vec2): V3 => [p.x, p.y, linAt(s.T, p)];
    if (e.kind === 'crease') {
      const o = of(e.other), key = [e.a, e.b].map((p) => `${Math.round(p.x / 20)},${Math.round(p.y / 20)}`).sort().join('|');
      if (done.has(key)) continue; done.add(key);
      let A = P(e.a), B = P(e.b); if (A[2] > B[2] + 1) [A, B] = [B, A];
      const up = unit(add(s.N, o.N)), t = unit(sub(B, A)), right = unit(cross(t, up)), fall = (N: V3) => d3(N, right) / Math.max(0.2, d3(N, up)), kr = Math.max(0, fall(d3(s.N, right) > d3(o.N, right) ? s.N : o.N)), kl = Math.max(0, -fall(d3(s.N, right) > d3(o.N, right) ? o.N : s.N));
      const base = -Math.min(s.sink, o.sink) + AIR - T.lo;
      if (T.cap === 'round') {
        const r = 112, f = 1.36, x = r * Math.sin(f), y = base + mid - x * Math.max(kr, kl) - r * Math.cos(f), line = arc(r, -f, f, y);
        // Where the slopes differ, the higher side is closed down to its tiles.
        along(A, B, up, [...line], { len: 330, taper: 0.93, smooth: true, closed: true });
      } else {
        const w = 140, h = base + T.hi + T.nose * 0.6 + 5, line: [number, number][] = [[-w, h - w * kl - 14], [-w, h - w * kl], [0, h + 4], [w, h - w * kr], [w, h - w * kr - 14]];
        along(A, B, up, line, { len: T.nose > 12 ? 400 : 1500, taper: 1, smooth: false, closed: true });
      }
    } else if (e.kind === 'side' || e.kind === 'top') {
      let A = P(e.a), B = P(e.b); if (A[2] > B[2] + 1) [A, B] = [B, A];
      const up = s.N, t = unit(sub(B, A)), right = unit(cross(t, up)), sg = right[0] * e.o.x + right[1] * e.o.y > 0 ? 1 : -1, base = -s.sink + AIR - T.lo, foot = -s.sink - 45;
      // The lowest course reaches past the roof, and its side with it.
      if (e.kind === 'side') { const low = s.edges.some((q) => q.kind === 'eave' && [q.a, q.b].some((p) => Math.hypot(p.x - A[0], p.y - A[1]) < 5)); if (low) A = add(A, t, -T.over); }
      let line: [number, number][];
      if (T.cap === 'round') { const r = 92, y = base + mid + T.nose * 0.4 - r * 0.12; line = [...arc(r, -1.42, Math.PI / 2, y, -r * 0.42), [r * 0.58, foot]]; }
      else { const h = base + T.hi + T.nose * 0.7 + 4; line = [[-95, h - 12], [-95, h], [12, h], [12, foot]]; }
      if (sg < 0) line = line.map(([x, y]) => [-x, y] as [number, number]).reverse();
      along(A, B, up, line, { len: T.cap === 'round' ? 330 : 2000, taper: T.cap === 'round' ? 0.95 : 1, smooth: T.cap === 'round', closed: true });
    }
  }
}
