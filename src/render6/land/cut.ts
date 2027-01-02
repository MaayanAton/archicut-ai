// 6.1: the near ground of a landscape without the places where something is sunk into it (the carriageways of streets).
// The sheet of triangles is really cut along the outlines, however many there are and whatever their shape.

import * as THREE from 'three';
import { type Vec2, v2 } from '../../geometry/vec';
import { clipConvex, subtractConvex } from '../../site/drape';
import { signedArea, triangulate } from '../../site/poly';

interface Knife { t: Vec2[]; x0: number; y0: number; x1: number; y1: number }
const boxed = (t: Vec2[]): Knife => { const x = t.map((q) => q.x), y = t.map((q) => q.y); return { t, x0: Math.min(...x), y0: Math.min(...y), x1: Math.max(...x), y1: Math.max(...y) }; };

/** A flat, indexed sheet without the polygons (in its own frame). What the corners carry is carried into the new corners. */
export function cutSheet(g: THREE.BufferGeometry, polys: Vec2[][]): THREE.BufferGeometry {
  const groups = polys.filter((p) => p.length > 2).map((p) => {
    const pts = signedArea(p) < 0 ? [...p].reverse() : p;
    return { ...boxed(pts), knives: triangulate(pts).map(([a, b, c]) => boxed(signedArea([pts[a], pts[b], pts[c]]) < 0 ? [pts[a], pts[c], pts[b]] : [pts[a], pts[b], pts[c]])) };
  });
  if (!groups.length || !g.index) return g;
  const attrs = Object.entries(g.attributes).map(([name, a]) => ({ name, n: a.itemSize, from: a.array as Float32Array, more: [] as number[] }));
  const trace = g.userData.traceColor as THREE.BufferAttribute | undefined, all = trace ? [...attrs, { name: '', n: 3, from: trace.array as Float32Array, more: [] as number[] }] : attrs;
  const pos = g.attributes.position.array as Float32Array, ix = g.index.array, out: number[] = [];
  let next = pos.length / 3;
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, c] = [ix[i], ix[i + 1], ix[i + 2]];
    const ax = pos[a * 3], ay = pos[a * 3 + 1], bx = pos[b * 3], by = pos[b * 3 + 1], cx = pos[c * 3], cy = pos[c * 3 + 1];
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
    const meets = (k: { x0: number; y0: number; x1: number; y1: number }) => k.x0 < x1 && k.x1 > x0 && k.y0 < y1 && k.y1 > y0;
    const near = groups.some(meets) ? groups.filter(meets).flatMap((q) => q.knives.filter(meets)) : [];
    const tri = [v2(ax, ay), v2(bx, by), v2(cx, cy)];
    if (!near.length || !near.some((k) => clipConvex(tri, k.t).length)) { out.push(a, b, c); continue; }
    let pieces: Vec2[][] = [tri];
    for (const k of near) { if (!pieces.length) break; pieces = pieces.flatMap((p) => subtractConvex(p, k.t)); }
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    for (const p of pieces) {
      for (const q of p) {
        const u = ((by - cy) * (q.x - cx) + (cx - bx) * (q.y - cy)) / det, v = ((cy - ay) * (q.x - cx) + (ax - cx) * (q.y - cy)) / det, w = 1 - u - v;
        for (const t of all) for (let k = 0; k < t.n; k++) t.more.push(t.from[a * t.n + k] * u + t.from[b * t.n + k] * v + t.from[c * t.n + k] * w);
      }
      for (let k = 1; k + 1 < p.length; k++) out.push(next, next + k, next + k + 1);
      next += p.length;
    }
  }
  const r = new THREE.BufferGeometry();
  const joined = (t: { n: number; from: Float32Array; more: number[] }) => { const f = new Float32Array(t.from.length + t.more.length); f.set(t.from); f.set(t.more, t.from.length); return new THREE.BufferAttribute(f, t.n); };
  for (const t of attrs) r.setAttribute(t.name, joined(t));
  if (trace) r.userData.traceColor = joined(all[all.length - 1]);
  r.setIndex(out);
  return r;
}
