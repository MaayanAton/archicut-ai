// 6.1: the real edges of flat faces in sections and elevations. A wall is built of pieces around its openings, and two
// walls in one line are two elements: between such pieces, which lie in one plane and look the same, there is no line
// on the building, so none is drawn and measurements do not snap to one.

import { type Vec2, v2 } from '../geometry/vec';
import { segmentInsideIntervals } from '../site/poly';
import type { BRole } from './model';
import type { SPt, SShape } from './section';

const FLAT = new Set<BRole>(['wall', 'slab', 'ceiling', 'column', 'beam', 'frame']);

const ccw = (p: SPt[]): Vec2[] => {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q.s * r.z - r.s * q.z; }
  const v = p.map((q) => v2(q.s, q.z));
  return a >= 0 ? v : v.reverse();
};

/** Finds the edges and corners that remain when pieces in one plane join: sets lines and corners on them. */
export function joinFlat(shapes: SShape[], sameLook: (c: SShape) => string) {
  const groups = new Map<string, SShape[]>();
  for (const c of shapes) {
    if (!c.flat || c.smooth || c.line || c.holes || !FLAT.has(c.role) || c.poly.length < 3) continue;
    const k = sameLook(c), g = groups.get(k);
    if (g) g.push(c); else groups.set(k, [c]);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => a.depth - b.depth);
    // Pieces at one depth (1 mm).
    for (let i = 0; i < g.length;) {
      let j = i + 1;
      while (j < g.length && g[j].depth - g[j - 1].depth < 1) j++;
      if (j - i > 1) joinPlane(g.slice(i, j));
      i = j;
    }
  }
}

function joinPlane(list: SShape[]) {
  const all = list.map((c) => {
    const p = ccw(c.poly), x = p.map((q) => q.x), y = p.map((q) => q.y);
    return { c, p, x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y), touched: false, lines: [] as Vec2[][] };
  }).sort((a, b) => a.x0 - b.x0);
  const near = all.map(() => [] as number[]);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length && all[j].x0 <= all[i].x1 + 1; j++) {
    if (all[j].y0 <= all[i].y1 + 1 && all[j].y1 >= all[i].y0 - 1) { near[i].push(j); near[j].push(i); }
  }
  /** Directions in which edges leave each point: a point with two opposite ones is on a straight edge. */
  const dirs = new Map<string, Vec2[]>(), key = (p: Vec2) => `${Math.round(p.x)},${Math.round(p.y)}`;
  const leave = (p: Vec2, d: Vec2) => {
    const k = key(p), have = dirs.get(k) ?? [];
    if (!have.some((q) => q.x * d.x + q.y * d.y > 0.9999)) have.push(d);
    dirs.set(k, have);
  };
  all.forEach((a, i) => {
    const n = a.p.length;
    let open: Vec2[] | null = null;
    for (let e = 0; e < n; e++) {
      const p = a.p[e], q = a.p[(e + 1) % n], L = Math.hypot(q.x - p.x, q.y - p.y);
      if (L < 0.5) continue;
      const u = v2((q.x - p.x) / L, (q.y - p.y) / L), out = v2(u.y, -u.x);
      // Just outside the edge: covered by another piece of the same plane = no edge there.
      const P = v2(p.x + out.x, p.y + out.y), Q = v2(q.x + out.x, q.y + out.y);
      const iv = near[i].flatMap((j) => segmentInsideIntervals(P, Q, all[j].p)).sort((x, y) => x[0] - y[0]);
      let t = 0;
      const keep: [number, number][] = [];
      for (const [t0, t1] of iv) { if ((t0 - t) * L > 1.5) keep.push([t, t0]); t = Math.max(t, t1); }
      if ((1 - t) * L > 1.5) keep.push([t, 1]);
      if (iv.length) a.touched = true;
      const at = (x: number) => (x === 0 ? p : x === 1 ? q : v2(p.x + u.x * x * L, p.y + u.y * x * L));
      if (!keep.length || keep[0][0] > 0) open = null;
      for (const [t0, t1] of keep) {
        const from = at(t0), to = at(t1);
        leave(from, u); leave(to, v2(-u.x, -u.y));
        if (t0 === 0 && open) open.push(to); else { open = [from, to]; a.lines.push(open); }
        if (t1 !== 1) open = null;
      }
    }
  });
  // An end that lies along another piece's edge: that edge passes through it.
  all.forEach((a, i) => {
    for (const q of a.lines.flat()) for (const j of near[i]) for (const l of all[j].lines) for (let k = 1; k < l.length; k++) {
      const b = l[k - 1], c = l[k], L = Math.hypot(c.x - b.x, c.y - b.y), u = v2((c.x - b.x) / L, (c.y - b.y) / L);
      const t = (q.x - b.x) * u.x + (q.y - b.y) * u.y;
      if (t > 1 && t < L - 1 && Math.abs((q.x - b.x) * u.y - (q.y - b.y) * u.x) < 0.6) { leave(q, u); leave(q, v2(-u.x, -u.y)); }
    }
  });
  const done = new Set<string>();
  for (const a of all) {
    if (!a.touched) continue;
    a.c.lines = a.lines.map((l) => l.map((q) => ({ s: q.x, z: q.y })));
    a.c.corners = [];
    for (const q of a.lines.flat()) {
      const k = key(q), d = dirs.get(k)!;
      if (done.has(k) || (d.length === 2 && d[0].x * d[1].x + d[0].y * d[1].y < -0.9999)) continue;
      done.add(k);
      a.c.corners.push({ s: q.x, z: q.y });
    }
  }
}
