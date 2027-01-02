// 6.1: glass in roofs: a glass roof (all of it or a part) between bars, and windows and skylights set into any roof.
// Works on the finished pieces of a roof of any form, so plans, sections, elevations and 3D show the same openings.

import { type Vec2, v2 } from '../geometry/vec';
import { boxesMeet, difference, intersection } from '../geometry/polybool';
import { distToPolyline, pointInPoly, polyArea } from '../site/poly';
import { linAt, type Lin } from '../site/prims';
import type { Roof, RoofForm, RoofGlass, RoofWindow } from './types';
import { roofFrame, type RoofGeom, type RoofPrim } from './roofs';
import { PROUD } from './roofShell';

export const ROOF_GLASS: RoofGlass = { part: 'all', share: 0.5, type: 'clear', bar: '#e9eaeb', barW: 60, stepA: 1200, stepB: 1500 };

/** Number of bars around a round roof for a wanted distance between them. */
export const barStep = (around: number, step: number) => Math.max(6, Math.min(48, Math.round(around / Math.max(300, step))));

const mix = (a: Lin, b: Lin, k: number): Lin => ({ c: a.c + (b.c - a.c) * k, cx: a.cx + (b.cx - a.cx) * k, cy: a.cy + (b.cy - a.cy) * k });
const up = (l: Lin, h: number): Lin => ({ ...l, c: l.c + h });

/** The part of a convex polygon where f ≥ 0. */
export function clipBy(poly: Vec2[], f: (p: Vec2) => number): Vec2[] {
  const out: Vec2[] = [];
  const v = poly.map(f);
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    if (v[i] >= 0) out.push(poly[i]);
    if ((v[i] > 1e-7 && v[j] < -1e-7) || (v[i] < -1e-7 && v[j] > 1e-7)) { const t = v[i] / (v[i] - v[j]); out.push(v2(poly[i].x + (poly[j].x - poly[i].x) * t, poly[i].y + (poly[j].y - poly[i].y) * t)); }
  }
  return out.length >= 3 && polyArea(out) > 20 ? out : [];
}

/** A long rectangle where lo ≤ l ≤ hi. */
function band(l: Lin, lo: number, hi: number, near: Vec2): Vec2[] {
  const g = Math.hypot(l.cx, l.cy);
  if (g < 1e-9) return [];
  const n = v2(l.cx / g, l.cy / g), at = linAt(l, near), R = 2e5;
  const P = (val: number, s: number) => v2(near.x + (n.x * (val - at)) / g - n.y * s, near.y + (n.y * (val - at)) / g + n.x * s);
  return [P(lo, -R), P(lo, R), P(hi, R), P(hi, -R)].reverse();
}

/** Texture-like coordinates of a flat facet: along its level line and along its slope, in real mm. */
function facetUV(z: Lin, u: Vec2, v: Vec2): [Lin, Lin] {
  const g = Math.hypot(z.cx, z.cy);
  if (g < 0.01) return [{ c: 0, cx: u.x, cy: u.y }, { c: 0, cx: v.x, cy: v.y }];
  const k = Math.hypot(1, g) / g;
  return [{ c: 0, cx: -z.cy / g, cy: z.cx / g }, { c: 0, cx: z.cx * k, cy: z.cy * k }];
}

export const glassLook = (gl: RoofGlass) => ({ color: gl.tint ?? '#a9cde0', gt: gl.type ?? 'clear' });

/** For glass on one side or one end of a roof: the distance (mm in plan) from its straight edge into the glass. */
export function glassCut(r: Roof): (q: Vec2) => number {
  const gl = r.glass!, f = roofFrame(r.pts), k = Math.max(0.05, Math.min(1, gl.share));
  const L = f.u1 - f.u0, B = f.v1 - f.v0;
  const a = (q: Vec2) => (q.x - f.p0.x) * f.u.x + (q.y - f.p0.y) * f.u.y, b = (q: Vec2) => (q.x - f.p0.x) * f.v.x + (q.y - f.p0.y) * f.v.y;
  if (gl.part === 'side1') return (q) => f.v0 + k * B - b(q);
  if (gl.part === 'side2') return (q) => b(q) - (f.v1 - k * B);
  if (gl.part === 'end1') return (q) => f.u0 + k * L - a(q);
  return (q) => a(q) - (f.u1 - k * L);
}

/** Makes the glass part of a roof of flat facets: panes near the top of its thickness, bars between and around them. */
export function glazeRoof(r: Roof, form: RoofForm, g: RoofGeom): RoofGeom {
  const gl = r.glass!;
  const f = roofFrame(r.pts);
  const { u0, u1, v0, v1 } = f;
  const L = u1 - u0, B = v1 - v0, k = gl.part === 'all' ? 1 : Math.max(0.05, Math.min(1, gl.share)), far = 1e5;
  const W = (a: number, b: number) => v2(f.p0.x + f.u.x * a + f.v.x * b, f.p0.y + f.u.y * a + f.v.y * b);
  const box = (a0: number, a1: number, b0: number, b1: number) => [W(a0, b0), W(a1, b0), W(a1, b1), W(a0, b1)];
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2, ridged = form === 'gable' || form === 'multi' || form === 'butterfly';
  const region = gl.part === 'all' ? null : gl.part === 'side1' ? box(-far, far, -far, v0 + k * B) : gl.part === 'side2' ? box(-far, far, v1 - k * B, far)
    : gl.part === 'end1' ? box(-far, u0 + k * L, -far, far) : gl.part === 'end2' ? box(u1 - k * L, far, -far, far)
    : ridged ? box(-far, far, vm - (k * B) / 2, vm + (k * B) / 2) : box(um - (k * L) / 2, um + (k * L) / 2, vm - (k * B) / 2, vm + (k * B) / 2);
  const t = Math.max(r.thickness, 1), bw = Math.max(20, Math.min(300, gl.barW));
  const pane = [Math.min(0.5, 16 / t), Math.min(0.9, 40 / t)], bar = Math.min(0.96, 150 / t);
  const glassOf = (p: RoofPrim, poly: Vec2[], holes?: Vec2[][]): RoofPrim => ({ poly, holes, z0: mix(p.z1, p.z0, pane[1]), z1: mix(p.z1, p.z0, pane[0]), part: 'glass', ...glassLook(gl) });
  const barOf = (p: RoofPrim, poly: Vec2[], id: string): RoofPrim => ({ poly, z0: mix(p.z1, p.z0, bar), z1: mix(p.z1, p.z0, -Math.min(0.2, 10 / t)), part: 'bar', color: gl.bar, on: { id, T: p.z1 } });
  const out: RoofPrim[] = [], area: Vec2[][] = [], onEdge = (q: Vec2) => distToPolyline(q, g.outline, true) < 1;
  for (const p of g.prims) {
    if (p.part !== 'roof') { out.push(p); continue; }
    const parts = region ? intersection(p.poly, region) : [{ outer: p.poly, holes: [] as Vec2[][] }];
    if (region) for (const q of difference(p.poly, [region])) out.push({ ...p, poly: q.outer, holes: q.holes.length ? q.holes : undefined });
    const [U, V] = facetUV(p.z1, f.u, f.v);
    for (const q of parts) {
      const pane0 = `pane${out.length}`;
      out.push(glassOf(p, q.outer, q.holes.length ? q.holes : undefined));
      if (region) area.push(q.outer);
      const us = q.outer.map((x) => linAt(U, x)), vs = q.outer.map((x) => linAt(V, x));
      const u00 = Math.min(...us), u11 = Math.max(...us), v00 = Math.min(...vs), v11 = Math.max(...vs);
      const bars: Vec2[][] = [];
      // Along every edge, inside it; a bar keeps its width on the slope.
      for (let i = 0; i < q.outer.length; i++) {
        const a = q.outer[i], b = q.outer[(i + 1) % q.outer.length], l = Math.hypot(b.x - a.x, b.y - a.y);
        if (l < 1) continue;
        const n = v2(-(b.y - a.y) / l, (b.x - a.x) / l), w = bw / Math.hypot(1, p.z1.cx * n.x + p.z1.cy * n.y);
        bars.push([a, b, v2(b.x + n.x * w, b.y + n.y * w), v2(a.x + n.x * w, a.y + n.y * w)]);
        // At the edge of the roof it stands a little before the wall under it.
        if (onEdge(a) && onEdge(b) && onEdge(v2((a.x + b.x) / 2, (a.y + b.y) / 2))) out.push(barOf(p, [v2(a.x - n.x * PROUD, a.y - n.y * PROUD), v2(b.x - n.x * PROUD, b.y - n.y * PROUD), b, a], pane0));
      }
      const nu = Math.max(1, Math.round((u11 - u00) / Math.max(300, gl.stepA))), nv = Math.max(1, Math.round((v11 - v00) / Math.max(300, gl.stepB)));
      for (let i = 1; i < nu; i++) { const x = u00 + ((u11 - u00) * i) / nu; bars.push(band(U, x - bw / 2, x + bw / 2, q.outer[0])); }
      for (let i = 1; i < nv; i++) { const x = v00 + ((v11 - v00) * i) / nv; bars.push(band(V, x - bw / 2, x + bw / 2, q.outer[0])); }
      for (const b of bars) for (const piece of intersection(q.outer, b)) if (polyArea(piece.outer) > 200) out.push(barOf(p, piece.outer, pane0));
    }
  }
  return { ...g, prims: out, glass: area };
}

// ---------------------------------------------------------------- windows

export const ROOF_WINDOWS: { id: string; label: string; w: Omit<RoofWindow, 'id' | 'x' | 'y'> }[] = [
  { id: 'window', label: 'חלון גג נפתח', w: { kind: 'window', w: 780, h: 1180, color: '#4a4f55', open: 0 } },
  { id: 'fixed', label: 'סקיילייט קבוע', w: { kind: 'fixed', w: 1000, h: 1000, color: '#e9eaeb' } },
  { id: 'round', label: 'סקיילייט עגול', w: { kind: 'fixed', w: 1000, h: 1000, round: true, color: '#e9eaeb' } },
  { id: 'bubble', label: 'כיפת אור', w: { kind: 'bubble', w: 1000, h: 1000, color: '#e9eaeb' } },
  { id: 'long', label: 'רצועת אור', w: { kind: 'fixed', w: 3000, h: 700, color: '#4a4f55' } },
];

const LINING = 25, FRAME = 65;

/** Where a window sits: its centre, directions along the level line and up the slope, and the roof's plane there. */
export function windowFrame(r: Roof, g: RoofGeom, w: RoofWindow) {
  const f = roofFrame(r.pts);
  const a = f.u0 + w.x * (f.u1 - f.u0), b = f.v0 + w.y * (f.v1 - f.v0);
  const C = v2(f.p0.x + f.u.x * a + f.v.x * b, f.p0.y + f.u.y * a + f.v.y * b);
  let hit: RoofPrim | null = null;
  for (const p of g.prims) {
    if (p.win || (p.part !== 'roof' && p.part !== 'glass') || !pointInPoly(C, p.poly) || p.holes?.some((h) => pointInPoly(C, h))) continue;
    if (!hit || linAt(p.z1, C) > linAt(hit.z1, C)) hit = p;
  }
  if (!hit) return null;
  const s = Math.hypot(hit.z1.cx, hit.z1.cy), cos = 1 / Math.hypot(1, s);
  const e2 = s > 0.02 ? v2(hit.z1.cx / s, hit.z1.cy / s) : f.v, e1 = s > 0.02 ? v2(e2.y, -e2.x) : f.u;
  return { C, e1, e2, cos, sin: s > 0.02 ? s * cos : 0, T: hit.z1, hit, z: linAt(hit.z1, C) };
}

/** Adds the windows: cuts their openings in the roof and builds lining, frame and glass on the roof's slope there. */
export function addRoofWindows(r: Roof, g: RoofGeom): RoofGeom {
  let prims = g.prims;
  const notes = [...g.notes], windows: NonNullable<RoofGeom['windows']> = [];
  let top = g.top;
  for (const w of r.windows ?? []) {
    const fr = windowFrame(r, { ...g, prims }, w);
    if (!fr) {
      // Off the roof, or on top of another window: only its outline is drawn (in red), so that it can be dragged back.
      notes.push('חלון גג אחד נמצא מחוץ לגג או על חלון אחר, ולכן אינו נבנה. אפשר לגרור אותו בתוכנית.');
      const f = roofFrame(r.pts), a = f.u0 + w.x * (f.u1 - f.u0), b = f.v0 + w.y * (f.v1 - f.v0);
      const Q = (x: number, y: number) => v2(f.p0.x + f.u.x * (a + x) + f.v.x * (b + y), f.p0.y + f.u.y * (a + x) + f.v.y * (b + y));
      windows.push({ id: w.id, poly: [Q(-w.w / 2, -w.h / 2), Q(w.w / 2, -w.h / 2), Q(w.w / 2, w.h / 2), Q(-w.w / 2, w.h / 2)], off: true });
      continue;
    }
    const { C, e1, e2, cos, sin, T } = fr, vf = 1 / cos;
    const hw = w.w / 2, hh = w.h / 2;
    const P = (x: number, y: number) => v2(C.x + e1.x * x + e2.x * y * cos, C.y + e1.y * x + e2.y * y * cos);
    const ring = (m: number) => (w.round ? Array.from({ length: 32 }, (_, i) => P((hw + m) * Math.cos((i * Math.PI) / 16), (hh + m) * Math.sin((i * Math.PI) / 16))) : [P(-hw - m, -hh - m), P(hw + m, -hh - m), P(hw + m, hh + m), P(-hw - m, hh + m)]);
    const clear = ring(0), hole = ring(LINING), outer = ring(LINING + FRAME);
    // How far the curved roof falls away under the flat window, and whether the roof holds all of the opening.
    const mine = prims.filter((p) => !p.win && (p.part === 'roof' || p.part === 'glass' || p.part === 'bar') && !!p.smooth === !!fr.hit.smooth && boxesMeet(p.poly, outer));
    let drop = 0, rise = 0, area = 0;
    for (const p of mine) if (p.part !== 'bar') for (const q of intersection(p.poly, outer)) { area += polyArea(q.outer); for (const x of q.outer) { const d = linAt(T, x) - linAt(p.z1, x); drop = Math.max(drop, d); rise = Math.max(rise, -d); } }
    if (area < polyArea(outer) * 0.97) notes.push('חלון גג אחד בולט מעבר לקצה הגג או נחתך בחלון אחר. אפשר להזיז או להקטין אותו.');
    else if (sin > 0.97) notes.push('חלון גג אחד נמצא בחלק תלול מאוד של הגג. כדאי להעלות אותו לכיוון הראש.');
    const cutSet = new Set(mine);
    prims = prims.flatMap((p) => (cutSet.has(p) ? difference(p.poly, [...(p.holes ?? []), hole]).map((q) => ({ ...p, poly: q.outer, holes: q.holes.length ? q.holes : undefined })) : [p]));
    const curb = rise + 70 * vf, under = fr.z - linAt(fr.hit.z0, C);
    const on = { id: w.id, T, U: up(T, -under) };
    const add = (p: Omit<RoofPrim, 'win' | 'on'>) => { prims.push({ ...p, win: w.id, on }); for (const q of p.poly) top = Math.max(top, linAt(p.z1, q)); };
    add({ poly: outer, holes: [hole], z0: up(T, -drop - 60 * vf), z1: up(T, curb), part: 'frame', color: w.color, smooth: w.round });
    add({ poly: hole, holes: [clear], z0: up(T, -drop - under - 12), z1: up(T, curb - 4), part: 'lining', color: '#f3f1ec', smooth: w.round });
    const gc = { part: 'glass' as const, color: w.tint ?? '#a9cde0', gt: w.glassType ?? 'clear' };
    if (w.kind === 'bubble') {
      // A clear dome over the curb, as small triangles shaded together.
      const N = 8, bump = Math.min(w.w, w.h) * 0.2;
      const pt = (i: number, j: number): [number, number] => {
        const x = (2 * i) / N - 1, y = (2 * j) / N - 1;
        if (!w.round) return [x * (hw + LINING), y * (hh + LINING)];
        return [x * Math.sqrt(1 - (y * y) / 2) * (hw + LINING), y * Math.sqrt(1 - (x * x) / 2) * (hh + LINING)];
      };
      const zAt = (i: number, j: number) => { const x = (2 * i) / N - 1, y = (2 * j) / N - 1; return bump * vf * Math.pow((1 - x ** 4) * (1 - y ** 4), 0.55); };
      const V = (i: number, j: number) => { const [x, y] = pt(i, j), q = P(x, y); return { q, z: linAt(T, q) + curb + 6 + zAt(i, j) }; };
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (const t of [[V(i, j), V(i + 1, j), V(i + 1, j + 1)], [V(i, j), V(i + 1, j + 1), V(i, j + 1)]]) {
        if (polyArea(t.map((k) => k.q)) < 5) continue;
        const l = linThrough(t[0], t[1], t[2]);
        add({ ...gc, poly: t.map((k) => k.q), z0: up(l, -6), z1: l, smooth: true });
      }
      add({ poly: outer, holes: [clear], z0: up(T, curb), z1: up(T, curb + 14 * vf), part: 'frame', color: w.color, smooth: w.round });
    } else {
      // The sash: a frame with its glass, turned up around its upper edge when it is open.
      const a = w.kind === 'window' && !w.round ? Math.max(0, Math.min(1, w.open ?? 0)) * (Math.PI / 4) : 0, ca = Math.cos(a), sa = Math.sin(a);
      const y0 = hh + LINING + FRAME - 6;
      const S = (x: number, y: number) => { const l = y0 - y, yy = y0 - l * ca, nn = l * sa; const q = v2(C.x + e1.x * x + e2.x * (yy * cos - nn * sin), C.y + e1.y * x + e2.y * (yy * cos - nn * sin)); return { q, z: fr.z + yy * sin + nn * cos + curb }; };
      const l = linThrough(S(-hw, -hh), S(hw, -hh), S(0, y0)), tv = Math.min(4, Math.hypot(1, Math.hypot(l.cx, l.cy)));
      const sring = (m: number) => (w.round ? Array.from({ length: 32 }, (_, i) => S((hw + m) * Math.cos((i * Math.PI) / 16), (hh + m) * Math.sin((i * Math.PI) / 16)).q) : [S(-hw - m, -hh - m), S(hw + m, -hh - m), S(hw + m, hh + m), S(-hw - m, hh + m)].map((k) => k.q));
      const so = sring(LINING + FRAME - 6), si = sring(0);
      add({ poly: so, holes: [si], z0: l, z1: up(l, 26 * tv), part: 'frame', color: w.color, smooth: w.round });
      add({ ...gc, poly: si, z0: up(l, 8 * tv), z1: up(l, 14 * tv) });
      // Wide panes are divided.
      const nb = w.round ? 1 : Math.max(1, Math.round(w.w / 1300));
      for (let i = 1; i < nb; i++) { const x = -hw + (w.w * i) / nb; add({ poly: [S(x - 20, -hh), S(x + 20, -hh), S(x + 20, hh), S(x - 20, hh)].map((k) => k.q), z0: l, z1: up(l, 22 * tv), part: 'frame', color: w.color }); }
    }
    windows.push({ id: w.id, poly: ring(LINING + FRAME) });
  }
  return { ...g, prims, notes, top, windows };
}

/** The plane through three points. */
function linThrough(A: { q: Vec2; z: number }, B: { q: Vec2; z: number }, C: { q: Vec2; z: number }): Lin {
  const x1 = A.q.x, y1 = A.q.y, det = (B.q.x - x1) * (C.q.y - y1) - (C.q.x - x1) * (B.q.y - y1);
  if (Math.abs(det) < 1e-9) return { c: A.z, cx: 0, cy: 0 };
  const cx = ((B.z - A.z) * (C.q.y - y1) - (C.z - A.z) * (B.q.y - y1)) / det, cy = ((B.q.x - x1) * (C.z - A.z) - (C.q.x - x1) * (B.z - A.z)) / det;
  return { c: A.z - cx * x1 - cy * y1, cx, cy };
}

/** A free place for a new window: tries spots over the roof until one holds it without touching the others. */
export function windowSpot(r: Roof, geom: (r: Roof) => RoofGeom, w: Omit<RoofWindow, 'x' | 'y'>): { x: number; y: number } {
  const others = r.windows ?? [];
  const ys = [0.5, 0.3, 0.7, 0.22, 0.78], xs = [0.5, 0.3, 0.7, 0.15, 0.85];
  // On a pitched roof the ridge is in the middle: start on a slope.
  if (geom({ ...r, windows: undefined }).ridge && (r.form ?? r.shape) !== 'vault') ys.shift();
  for (const y of ys) for (const x of xs) {
    const g = geom({ ...r, windows: [...others, { ...w, x, y }] });
    if (g.windows?.length !== others.length + 1 || g.notes.some((n) => n.includes('חלון גג'))) continue;
    const me = g.windows[others.length].poly;
    if (g.windows.slice(0, -1).some((o) => boxesMeet(o.poly, me) && intersection(o.poly, me).length)) continue;
    return { x, y };
  }
  return { x: 0.5, y: 0.5 };
}
