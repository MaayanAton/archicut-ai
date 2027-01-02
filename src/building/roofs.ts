// Roofs as simple solids: a flat slab with an optional parapet, a shed roof (one pitch) or a gable roof (two pitches
// meeting at a ridge along pts[0]→pts[1]). Pitched roofs use the rectangle along the first edge of the outline.

import { type Vec2, v2 } from '../geometry/vec';
import { dot, insetPolygon, norm, perpL, segmentQuads, signedArea, sub } from '../site/poly';
import { flat, linAlong, type Lin } from '../site/prims';
import type { Roof, RoofForm } from './types';
import { clipHalfPlane } from '../site/poly';
import { glassShell, profileCurve, revolveCells, shellOf, vaultCells, xAtShare, type Shell, type ShellCell, type Sweep, type XZ } from './roofShell';
import { addRoofWindows, barStep, clipBy, glassCut, glassLook, glazeRoof } from './roofGlass';

export interface RoofPrim {
  poly: Vec2[]; z0: Lin; z1: Lin;
  /** 6.1: glass, bar (between panes), frame and lining (roof windows). */
  part: 'roof' | 'parapet' | 'gable' | 'glass' | 'bar' | 'frame' | 'lining';
  holes?: Vec2[][];
  /** 6.1: a piece of a curved surface: shaded smoothly with its neighbours. */
  smooth?: boolean;
  /** 6.1: texture coordinates of the top, mm (along the level line, down the slope). */
  uv?: [Lin, Lin];
  /** 6.1: colour, glass and owner (a roof window's id) of glass, bars and frames. */
  color?: string; gt?: string; win?: string;
  /** 6.1: the roof's face it sits on (T, and its under side U for a window), so that drawings put it in front of it. */
  on?: { id: string; T: Lin; U?: Lin };
}

export interface RoofGeom {
  prims: RoofPrim[]; notes: string[]; top: number; outline: Vec2[]; ridge: [Vec2, Vec2] | null;
  /** 5.0: ridges, hips and valleys for the plan. */
  lines?: [Vec2, Vec2][];
  /** 6.1: outlines of the roof windows and of the glass part, for the plan. */
  windows?: { id: string; poly: Vec2[]; /** Not on the roof (or on another window): not built. */ off?: boolean }[];
  glass?: Vec2[][];
}

/** Rectangle frame along the first edge: origin, axis u (ridge direction), v (across), length, depth. */
export function roofFrame(pts: Vec2[]) {
  const p0 = pts[0], p1 = pts[1];
  const u = norm(sub(p1, p0));
  let v = perpL(u);
  // Depth: the furthest point across the first edge, on the side where the outline lies.
  const ds = pts.map((p) => dot(sub(p, p0), v));
  if (Math.max(...ds) < -Math.min(...ds)) { v = v2(-v.x, -v.y); }
  const us = pts.map((p) => dot(sub(p, p0), u)), vs = pts.map((p) => dot(sub(p, p0), v));
  const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
  const isRect = pts.length === 4 && Math.abs(Math.abs(signedArea(pts)) - (u1 - u0) * (v1 - v0)) < 1;
  return { p0, u, v, u0, u1, v0, v1, isRect };
}

const at = (f: ReturnType<typeof roofFrame>, a: number, b: number) => v2(f.p0.x + f.u.x * a + f.v.x * b, f.p0.y + f.u.y * a + f.v.y * b);

/** The roofs of 3.0 and 4.0 (flat, shed, gable with the slope): kept exactly as they were. */
function legacyRoof(r: Roof, levelElevation: number): RoofGeom {
  const notes: string[] = [];
  const base = levelElevation + r.base;
  const t = Math.max(r.thickness, 1);
  const o = Math.max(0, r.overhang);
  const prims: RoofPrim[] = [];
  if (r.pts.length < 3) return { prims, notes: ['לגג חסר קו מתאר.'], top: base, outline: [], ridge: null };
  if (r.shape === 'flat') {
    const poly = o > 0 ? grow(r.pts, o) : r.pts;
    prims.push({ poly, z0: flat(base), z1: flat(base + t), part: 'roof' });
    if (r.parapet > 0) {
      const inner = insetPolygon(poly, 75);
      for (const q of segmentQuads([...inner, inner[0]], 150)) prims.push({ poly: q.quad, z0: flat(base + t), z1: flat(base + t + r.parapet), part: 'parapet' });
    }
    return { prims, notes, top: base + t + Math.max(0, r.parapet), outline: poly, ridge: null };
  }
  const f = roofFrame(r.pts);
  if (!f.isRect) notes.push('גג משופע נבנה על המלבן החוסם של קו המתאר (לאורך הצלע הראשונה).');
  const tan = Math.tan((Math.min(Math.max(r.slope, 0), 75) * Math.PI) / 180);
  const cosA = Math.cos((Math.min(Math.max(r.slope, 0), 75) * Math.PI) / 180);
  const tv = t / Math.max(cosA, 0.2); // vertical thickness of a pitched slab
  const U0 = f.u0 - o, U1 = f.u1 + o;
  const outline = [at(f, U0, f.v0 - o), at(f, U1, f.v0 - o), at(f, U1, f.v1 + o), at(f, U0, f.v1 + o)];
  if (r.shape === 'shed') {
    // Rises from the first edge (v0) towards the opposite edge (v1).
    const zAt = (vv: number) => base + (vv - f.v0) * tan;
    const A = at(f, 0, f.v0 - o), B = at(f, 0, f.v1 + o);
    const bottom = linAlong(A, B, zAt(f.v0 - o), zAt(f.v1 + o));
    prims.push({ poly: outline, z0: bottom, z1: { ...bottom, c: bottom.c + tv }, part: 'roof' });
    if (r.gableWalls) {
      const wt = 200;
      const Ag = at(f, 0, f.v0), Bg = at(f, 0, f.v1);
      const topLin = linAlong(Ag, Bg, zAt(f.v0), zAt(f.v1));
      prims.push({ poly: [at(f, f.u0, f.v0), at(f, f.u0 + wt, f.v0), at(f, f.u0 + wt, f.v1), at(f, f.u0, f.v1)], z0: flat(base), z1: topLin, part: 'gable' });
      prims.push({ poly: [at(f, f.u1 - wt, f.v0), at(f, f.u1, f.v0), at(f, f.u1, f.v1), at(f, f.u1 - wt, f.v1)], z0: flat(base), z1: topLin, part: 'gable' });
      prims.push({ poly: [at(f, f.u0 + wt, f.v1 - wt), at(f, f.u1 - wt, f.v1 - wt), at(f, f.u1 - wt, f.v1), at(f, f.u0 + wt, f.v1)], z0: flat(base), z1: topLin, part: 'gable' });
    }
    return { prims, notes, top: zAt(f.v1 + o) + tv, outline, ridge: null };
  }
  // Gable: ridge in the middle, along u.
  const vm = (f.v0 + f.v1) / 2, D = (f.v1 - f.v0) / 2;
  const zAt = (vv: number) => base + (D - Math.abs(vv - vm)) * tan;
  const half = (va: number, vb: number) => {
    const A = at(f, 0, va), B = at(f, 0, vb);
    const bottom = linAlong(A, B, zAt(va), zAt(vb));
    prims.push({ poly: [at(f, U0, va), at(f, U1, va), at(f, U1, vb), at(f, U0, vb)], z0: bottom, z1: { ...bottom, c: bottom.c + tv }, part: 'roof' });
  };
  half(f.v0 - o, vm);
  half(vm, f.v1 + o);
  if (r.gableWalls) {
    const wt = 200;
    for (const [ua, ub] of [[f.u0, f.u0 + wt], [f.u1 - wt, f.u1]]) {
      for (const [va, vb] of [[f.v0, vm], [vm, f.v1]]) {
        const top = linAlong(at(f, 0, va), at(f, 0, vb), zAt(va), zAt(vb));
        prims.push({ poly: [at(f, ua, va), at(f, ub, va), at(f, ub, vb), at(f, ua, vb)], z0: flat(base), z1: top, part: 'gable' });
      }
    }
  }
  return { prims, notes, top: zAt(vm) + tv, outline, ridge: [at(f, U0, vm), at(f, U1, vm)] };
}

/** Polygon grown outwards by d (mitred). */
function grow(pts: Vec2[], d: number): Vec2[] {
  const ccw = signedArea(pts) > 0;
  const n = pts.length;
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
    const e1 = norm(sub(p1, p0)), e2 = norm(sub(p2, p1));
    const n1 = ccw ? v2(e1.y, -e1.x) : v2(-e1.y, e1.x), n2 = ccw ? v2(e2.y, -e2.x) : v2(-e2.y, e2.x);
    const bx = n1.x + n2.x, by = n1.y + n2.y;
    const bl = Math.hypot(bx, by) || 1;
    const c = (n1.x * bx + n1.y * by) / bl;
    const k = d / Math.max(c, 0.2);
    out.push(v2(p1.x + (bx / bl) * k, p1.y + (by / bl) * k));
  }
  return out;
}


// ---------------------------------------------------------------- 5.0: more roof forms

/** Roof forms of 5.0, with the 3.0 / 4.0 shape kept in Roof.shape for older versions of the app. */
export const ROOF_FORMS: { id: RoofForm; label: string; shape: Roof['shape'] }[] = [
  { id: 'flat', label: 'שטוח', shape: 'flat' },
  { id: 'shed', label: 'משופע (חד־שיפועי)', shape: 'shed' },
  { id: 'gable', label: 'גמלון (דו־שיפועי)', shape: 'gable' },
  { id: 'hip', label: 'ארבעה שיפועים', shape: 'gable' },
  { id: 'pyramid', label: 'פירמידה', shape: 'gable' },
  { id: 'spire', label: 'מחודד (צריח)', shape: 'gable' },
  { id: 'cone', label: 'עגול (חרוטי)', shape: 'gable' },
  { id: 'dome', label: 'כיפה', shape: 'flat' },
  { id: 'vault', label: 'קשת (קמור)', shape: 'gable' },
  { id: 'multi', label: 'רב־שיאי', shape: 'gable' },
  { id: 'butterfly', label: 'פרפר (שיפוע פנימה)', shape: 'gable' },
  { id: 'free', label: 'צורה משתנה (גובה לכל פינה)', shape: 'flat' },
];

export const roofForm = (r: Pick<Roof, 'shape' | 'form'>): RoofForm => r.form ?? r.shape;

const geomCache = new WeakMap<Roof, { z: number; g: RoofGeom }>();

/** The roof's geometry: 3.0 / 4.0 roofs exactly as before; 5.0 forms and heights with the new builder. */
export function roofGeom(r: Roof, levelElevation: number): RoofGeom {
  const hit = geomCache.get(r);
  if (hit && hit.z === levelElevation) return hit.g;
  const g = buildRoof(r, levelElevation);
  geomCache.set(r, { z: levelElevation, g });
  return g;
}

function buildRoof(r: Roof, levelElevation: number): RoofGeom {
  const form = roofForm(r);
  const legacy = !r.form || ((form === 'flat' || form === 'shed' || form === 'gable') && (r.rise === undefined || r.rise === null));
  let g = legacy ? legacyRoof(r.form ? { ...r, shape: form as Roof['shape'] } : r, levelElevation) : formRoof(r, form, levelElevation);
  if (r.pts.length >= 3) {
    if (r.glass && form !== 'vault' && form !== 'dome' && form !== 'cone') g = glazeRoof(r, form, g);
    if (r.windows?.length) g = addRoofWindows(r, g);
  }
  return g;
}

/** z = c + ka·a + kb·b, in the roof's frame (a along the first edge, b across), above the eaves. */
interface Plane { c: number; ka: number; kb: number }
const zOf = (p: Plane, a: number, b: number) => p.c + p.ka * a + p.kb * b;

/** The region of a polygon (frame coordinates) where plane i is the lowest (min = true) or highest of all. */
function facetOf(poly: Vec2[], planes: Plane[], i: number, min: boolean): Vec2[] {
  let out = poly;
  const pi = planes[i];
  for (let j = 0; j < planes.length && out.length >= 3; j++) {
    if (j === i) continue;
    const pj = planes[j];
    const sg = min ? 1 : -1;
    const n = v2(sg * (pj.ka - pi.ka), sg * (pj.kb - pi.kb)), dc = sg * (pj.c - pi.c);
    const nn = n.x * n.x + n.y * n.y;
    if (nn < 1e-12) { if (dc < 0) out = []; continue; }
    out = clipHalfPlane(out, v2((-dc * n.x) / nn, (-dc * n.y) / nn), n);
  }
  return out;
}

/** World Lin of a plane given in the frame (plus the eaves height). */
function linOf(f: ReturnType<typeof roofFrame>, p: Plane, z0: number): Lin {
  const up = f.u.x * f.p0.x + f.u.y * f.p0.y, vp = f.v.x * f.p0.x + f.v.y * f.p0.y;
  return { c: z0 + p.c - p.ka * up - p.kb * vp, cx: p.ka * f.u.x + p.kb * f.v.x, cy: p.ka * f.u.y + p.kb * f.v.y };
}

const plane3 = (A: [number, number, number], B: [number, number, number], C: [number, number, number]): Plane => {
  const [x1, y1, z1] = A, [x2, y2, z2] = B, [x3, y3, z3] = C;
  const det = (x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1);
  if (Math.abs(det) < 1e-9) return { c: z1, ka: 0, kb: 0 };
  const ka = ((z2 - z1) * (y3 - y1) - (z3 - z1) * (y2 - y1)) / det;
  const kb = ((x2 - x1) * (z3 - z1) - (x3 - x1) * (z2 - z1)) / det;
  return { c: z1 - ka * x1 - kb * y1, ka, kb };
};

function formRoof(r: Roof, form: RoofForm, levelElevation: number): RoofGeom {
  const notes: string[] = [];
  const prims: RoofPrim[] = [];
  if (r.pts.length < 3) return { prims, notes: ['לגג חסר קו מתאר.'], top: levelElevation + r.base, outline: [], ridge: null };
  if (form === 'flat') return legacyRoof({ ...r, shape: 'flat' }, levelElevation);
  const base = levelElevation + r.base;
  const t = Math.max(r.thickness, 1);
  const o = Math.max(0, r.overhang);
  const f = roofFrame(r.pts);
  if (!f.isRect) notes.push('הגג נבנה על המלבן החוסם של קו המתאר (לאורך הצלע הראשונה).');
  const W = (pa: number, pb: number) => at(f, pa, pb);
  const { u0, u1, v0, v1 } = f;
  const U0 = u0 - o, U1 = u1 + o, V0 = v0 - o, V1 = v1 + o;
  const hu = (u1 - u0) / 2, hv = (v1 - v0) / 2, um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
  const slope = Math.min(Math.max(r.slope, 0), 80);
  const tan = Math.tan((slope * Math.PI) / 180);
  const rise = (auto: number) => (r.rise !== undefined && r.rise !== null && r.rise >= 0 ? r.rise : auto);
  const rect: Vec2[] = [v2(U0, V0), v2(U1, V0), v2(U1, V1), v2(U0, V1)];
  const lines: [Vec2, Vec2][] = [];
  let top = base;
  let outline: Vec2[] = rect.map((q) => W(q.x, q.y));
  /** Facets of planes over a polygon; their inner edges are the roof's ridges and hips. */
  const planar = (poly: Vec2[], planes: Plane[], min = true) => {
    for (let i = 0; i < planes.length; i++) {
      const fp = facetOf(poly, planes, i, min);
      if (fp.length < 3) continue;
      const pl = planes[i];
      const tv = t * Math.sqrt(1 + pl.ka * pl.ka + pl.kb * pl.kb);
      const lin = linOf(f, pl, base);
      prims.push({ poly: fp.map((q) => W(q.x, q.y)), z0: lin, z1: { ...lin, c: lin.c + tv }, part: 'roof' });
      for (const q of fp) top = Math.max(top, base + zOf(pl, q.x, q.y) + tv);
      const xs = poly.map((q) => q.x), ys = poly.map((q) => q.y);
      const ex = [Math.min(...xs), Math.max(...xs)], ey = [Math.min(...ys), Math.max(...ys)];
      const onBoundary = (a: Vec2, b: Vec2) => ex.some((X) => Math.abs(a.x - X) < 1 && Math.abs(b.x - X) < 1) || ey.some((Y) => Math.abs(a.y - Y) < 1 && Math.abs(b.y - Y) < 1);
      for (let k = 0; k < fp.length; k++) { const a = fp[k], b = fp[(k + 1) % fp.length]; if (Math.hypot(a.x - b.x, a.y - b.y) > 50 && !onBoundary(a, b) && i < planes.length) lines.push([W(a.x, a.y), W(b.x, b.y)]); }
    }
  };
  /** A triangle of a curved surface (frame coordinates, heights above the eaves) with the vertical thickness at each
   *  corner, so that neighbours share their corners exactly and the surface is shaded smoothly. */
  const tri = (A: [number, number, number], B: [number, number, number], C: [number, number, number], th: [number, number, number]) => {
    const z1 = plane3([A[0], A[1], A[2] + th[0]], [B[0], B[1], B[2] + th[1]], [C[0], C[1], C[2] + th[2]]);
    prims.push({ poly: [W(A[0], A[1]), W(B[0], B[1]), W(C[0], C[1])], z0: linOf(f, plane3(A, B, C), base), z1: linOf(f, z1, base), part: 'roof', smooth: true });
    top = Math.max(top, base + Math.max(A[2] + th[0], B[2] + th[1], C[2] + th[2]));
  };
  // 6.1: pieces of a smooth shell; the glass part of it is panes between bars (the middle: from the crown down).
  const gl = r.glass, middle = gl?.part === 'middle' ? Math.max(0.05, Math.min(1, gl.share)) : null;
  const glassArea: Vec2[][] = [];
  const curved = (curve: XZ[], eave: number, both: boolean, cells: (s: Shell) => ShellCell[], sw: Sweep, zb: number): Shell => {
    const s0 = shellOf(curve, t, eave, [], both), xg = middle === null ? 0 : xAtShare(s0, middle);
    const sh = middle === null ? s0 : shellOf(curve, t, eave, [xg], both);
    top = Math.max(top, zb + sh.hi(0));
    const cut = gl && gl.part !== 'all' && gl.part !== 'middle' ? glassCut(r) : null;
    // The glass part's outline, for the plan.
    const ring = (x: number) => (sw.t === 'round' ? Array.from({ length: sw.n }, (_, i) => { const q = sw.turn + (i * 2 * Math.PI) / sw.n; return W(sw.um + sw.ka * x * Math.cos(q), sw.vm + sw.kb * x * Math.sin(q)); }) : [W(sw.a0, sw.bm - x), W(sw.a1, sw.bm - x), W(sw.a1, sw.bm + x), W(sw.a0, sw.bm + x)]);
    if (middle !== null) glassArea.push(ring(xg)); else if (cut) glassArea.push(clipBy(ring(sh.end), cut));
    if (gl?.part !== 'all') for (const c of cells(sh)) {
      if (middle !== null && (c.xa + c.xb) / 2 < xg) continue;
      const poly = c.poly.map((q) => W(q.x, q.y)), rest = cut ? clipBy(poly, (q) => -cut(q)) : poly;
      if (rest.length) prims.push({ poly: rest, z0: linOf(f, c.lo, zb), z1: linOf(f, c.hi, zb), part: 'roof', smooth: true, uv: [linOf(f, c.u, 0), linOf(f, c.v, 0)] });
    }
    if (gl) {
      const bw = Math.max(20, Math.min(300, gl.barW));
      for (const g of glassShell(curve, t, middle === null ? Infinity : sh.len(xg), sw, { barW: bw, depth: Math.min(t, 140), stepA: gl.stepA, stepB: gl.stepB })) {
        const poly = g.poly.map((q) => W(q.x, q.y)), z0 = linOf(f, g.lo, zb), z1 = linOf(f, g.hi, zb), look = g.part === 'glass' ? glassLook(gl) : { color: gl.bar };
        const inn = cut ? clipBy(poly, cut) : poly;
        if (inn.length) prims.push({ poly: inn, z0, z1, part: g.part, smooth: g.smooth, ...look });
        // A bar along the straight edge of the glass.
        const edge = cut && g.part === 'glass' ? clipBy(inn, (q) => bw - cut(q)) : [];
        if (edge.length) prims.push({ poly: edge, z0: { ...z0, c: z0.c - 40 }, z1: { ...z1, c: z1.c + 30 }, part: 'bar', smooth: true, color: gl.bar });
      }
    }
    return sh;
  };
  /** Wedges of a round roof: enough for a smooth edge, a multiple of its bars when it is glazed; or its flat sides. */
  const wedges = (D: number) => {
    if (r.sides && r.sides >= 3) { const n = Math.min(24, Math.round(r.sides)); return { n, turn: Math.PI / n, every: 1 }; }
    const smooth = D > 6000 ? 96 : D > 2500 ? 72 : 48;
    if (!r.glass) return { n: smooth, turn: 0, every: 1 };
    const bars = barStep(2 * Math.PI * D, r.glass.stepA);
    return { n: bars * Math.ceil(smooth / bars), turn: 0, every: Math.ceil(smooth / bars) };
  };
  /** Height of the roof above the eaves at a point on the wall line (for gable walls). */
  let zWall: ((pa: number, pb: number) => number) | null = null;
  let creases: number[] = [];
  switch (form) {
    case 'shed': {
      const H = rise((v1 - v0) * tan);
      const pl: Plane = { c: (-v0 * H) / Math.max(1, v1 - v0), ka: 0, kb: H / Math.max(1, v1 - v0) };
      planar(rect, [pl]);
      zWall = (pa, pb) => zOf(pl, pa, pb);
      break;
    }
    case 'gable': case 'butterfly': {
      const H = rise(hv * tan);
      const k = H / Math.max(1, hv);
      const p1: Plane = form === 'gable' ? { c: -k * v0, ka: 0, kb: k } : { c: H + k * v0, ka: 0, kb: -k };
      const p2: Plane = form === 'gable' ? { c: k * v1, ka: 0, kb: -k } : { c: H - k * v1, ka: 0, kb: k };
      planar(rect, [p1, p2], form === 'gable');
      zWall = (pa, pb) => (form === 'gable' ? Math.min(zOf(p1, pa, pb), zOf(p2, pa, pb)) : Math.max(zOf(p1, pa, pb), zOf(p2, pa, pb)));
      creases = [vm];
      break;
    }
    case 'multi': {
      const n = Math.max(2, Math.min(8, Math.round(r.peaks ?? 3)));
      const w = (v1 - v0) / n;
      const H = rise((w / 2) * tan);
      const k = H / Math.max(1, w / 2);
      const strips: { p1: Plane; p2: Plane }[] = [];
      for (let i = 0; i < n; i++) {
        const a0 = v0 + i * w, a1 = a0 + w;
        const p1: Plane = { c: -k * a0, ka: 0, kb: k }, p2: Plane = { c: k * a1, ka: 0, kb: -k };
        strips.push({ p1, p2 });
        planar([v2(U0, i ? a0 : V0), v2(U1, i ? a0 : V0), v2(U1, i < n - 1 ? a1 : V1), v2(U0, i < n - 1 ? a1 : V1)], [p1, p2]);
        creases.push(a0 + w / 2, a1);
        if (i > 0) lines.push([W(U0, a0), W(U1, a0)]);
      }
      zWall = (_pa, pb) => { const i = Math.max(0, Math.min(n - 1, Math.floor((pb - v0) / w))); const s = strips[i]; return Math.min(zOf(s.p1, 0, pb), zOf(s.p2, 0, pb)); };
      break;
    }
    case 'hip': case 'pyramid': case 'spire': {
      // Four planes from the wall line up to a ridge (hip) or an apex (pyramid, spire).
      const short = Math.min(hu, hv);
      const H = form === 'spire' ? rise(Math.max(hu, hv) * 2.4) : form === 'pyramid' ? rise(short * tan) : rise(short * tan);
      const ku = H / Math.max(1, form === 'hip' ? short : hu), kv = H / Math.max(1, form === 'hip' ? short : hv);
      const planes: Plane[] = [
        { c: -kv * v0, ka: 0, kb: kv }, { c: kv * v1, ka: 0, kb: -kv },
        { c: -ku * u0, ka: ku, kb: 0 }, { c: ku * u1, ka: -ku, kb: 0 },
      ];
      planar(rect, planes);
      break;
    }
    case 'cone': {
      // Round roof: over the ellipse through the wall corners (or the given radius), plus the overhang.
      const R0 = r.radius && r.radius > 0 ? r.radius : null;
      const A = R0 ?? hu * Math.SQRT2, B = R0 ?? hv * Math.SQRT2, D = Math.min(A, B);
      const H = Math.max(1, rise(Math.min(hu, hv) * Math.SQRT2 * tan));
      const curve = profileCurve(!r.profile || r.profile === 'round' ? 'straight' : r.profile, D, H, 14, false);
      const { n, turn, every } = wedges(D);
      const ka = (A + o) / (D + o), kb = (B + o) / (D + o);
      const sh = curved(curve, o, true, (s) => revolveCells(s, um, vm, ka, kb, n, turn), { t: 'round', um, vm, ka, kb, n, turn, every }, base);
      outline = Array.from({ length: n }, (_, i) => { const q = turn + (i * 2 * Math.PI) / n; return W(um + ka * sh.end * Math.cos(q), vm + kb * sh.end * Math.sin(q)); });
      if (r.sides && r.sides >= 3) for (const q of outline) lines.push([W(um, vm), q]);
      else for (const q of [0, 1, 2, 3]) lines.push([W(um, vm), W(um + ka * sh.end * Math.cos((q * Math.PI) / 2), vm + kb * sh.end * Math.sin((q * Math.PI) / 2))]);
      break;
    }
    case 'dome': {
      // A flat roof with a dome on it (inside the walls); radius: the dome's, or the largest that fits.
      const zb = base + t;
      const fitR = (h: number) => Math.max(200, h + o - t);
      const R0 = r.radius && r.radius > 0 ? Math.min(r.radius, Math.min(hu, hv)) : null;
      const A = Math.min(R0 ?? hu * 0.9, fitR(hu)), B = Math.min(R0 ?? hv * 0.9, fitR(hv)), D = Math.min(A, B);
      const H = Math.max(1, rise(Math.min(R0 ?? hu * 0.9, R0 ?? hv * 0.9)));
      const curve = profileCurve(r.profile ?? 'round', D, H, 16, false);
      const { n, turn, every } = wedges(D);
      const ka = (A + t) / (D + t), kb = (B + t) / (D + t);
      for (const p of legacyRoof({ ...r, shape: 'flat', parapet: 0 }, levelElevation).prims) {
        // Open to the room below: the flat roof has a hole the size of the dome's inner foot.
        const hole = r.openBelow ? Array.from({ length: n }, (_, i) => { const q = turn + (i * 2 * Math.PI) / n; return W(um + ka * D * Math.cos(q), vm + kb * D * Math.sin(q)); }) : null;
        prims.push(hole ? { ...p, holes: [hole] } : p);
      }
      top = base + t;
      const sh = curved(curve, 0, !!r.openBelow, (s) => revolveCells(s, um, vm, ka, kb, n, turn), { t: 'round', um, vm, ka, kb, n, turn, every }, zb);
      const C = Array.from({ length: n }, (_, i) => { const q = turn + (i * 2 * Math.PI) / n; return W(um + ka * sh.end * Math.cos(q), vm + kb * sh.end * Math.sin(q)); });
      if (r.sides && r.sides >= 3) for (const q of C) lines.push([W(um, vm), q]);
      else for (let i = 0; i < 4; i++) lines.push([W(um, vm), W(um + ka * sh.end * Math.cos((i * Math.PI) / 2), vm + kb * sh.end * Math.sin((i * Math.PI) / 2))]);
      for (let i = 0; i < n; i++) lines.push([C[i], C[(i + 1) % n]]);
      break;
    }
    case 'vault': {
      // Barrel vault across the first edge's depth: an arc of a circle (radius R, rise H), or another curve.
      const R = r.radius && r.radius >= hv && (!r.profile || r.profile === 'round') ? r.radius : null;
      const H = Math.max(1, R ? R - Math.sqrt(R * R - hv * hv) : rise(hv));
      // A steep vault stands on the walls: its outer face ends at the wall line (or the overhang), not past it.
      const first = profileCurve(r.profile ?? 'round', hv, H, 40, true);
      const a = first[first.length - 2], bq = first[first.length - 1];
      const steep = Math.atan2(a.z - bq.z, bq.x - a.x) > Math.PI / 3;
      const D = steep ? Math.max(hv * 0.5, hv - Math.max(0, t - o)) : hv;
      const curve = steep ? profileCurve(r.profile ?? 'round', D, H, 40, true) : first;
      const sh = curved(curve, steep ? hv + o - D : o, true, (s) => vaultCells(s, U0, U1, vm), { t: 'vault', a0: U0, a1: U1, bm: vm }, base);
      lines.push([W(U0, vm), W(U1, vm)]);
      // The gable walls follow the curve in fewer steps and reach a little into the roof, so no gap shows.
      const inner = (x: number) => (x >= D ? 0 : sh.lo(x) + Math.min(14, t * 0.2));
      zWall = (_pa, pb) => inner(Math.abs(pb - vm));
      creases = sh.xs.filter((x, i) => x < D - 1 && i % 3 === 0).flatMap((x) => [vm - x, vm + x]).concat([vm - D, vm + D]);
      outline = [W(U0, vm - sh.end), W(U1, vm - sh.end), W(U1, vm + sh.end), W(U0, vm + sh.end)];
      break;
    }
    case 'free': {
      // Every corner of the walls' rectangle at its own height: a twisted (ruled) surface.
      const c = (r.corners && r.corners.length === 4 ? r.corners : [0, 0, 600, 600]).map((x) => (Number.isFinite(x) ? x : 0));
      const zAt = (pa: number, pb: number) => {
        const s = (pa - u0) / Math.max(1, u1 - u0), q = (pb - v0) / Math.max(1, v1 - v0);
        return c[0] * (1 - s) * (1 - q) + c[1] * s * (1 - q) + c[2] * s * q + c[3] * (1 - s) * q;
      };
      const N = 12;
      const as = Array.from({ length: N + 1 }, (_, i) => U0 + ((U1 - U0) * i) / N), bs = Array.from({ length: N + 1 }, (_, i) => V0 + ((V1 - V0) * i) / N);
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const P = (ii: number, jj: number): [number, number, number] => [as[ii], bs[jj], zAt(as[ii], bs[jj])];
        const th = (ii: number, jj: number) => t * Math.hypot(1, (zAt(as[ii] + 1, bs[jj]) - zAt(as[ii] - 1, bs[jj])) / 2, (zAt(as[ii], bs[jj] + 1) - zAt(as[ii], bs[jj] - 1)) / 2);
        tri(P(i, j), P(i + 1, j), P(i + 1, j + 1), [th(i, j), th(i + 1, j), th(i + 1, j + 1)]);
        tri(P(i, j), P(i + 1, j + 1), P(i, j + 1), [th(i, j), th(i + 1, j + 1), th(i, j + 1)]);
      }
      zWall = zAt;
      creases = Array.from({ length: 9 }, (_, i) => v0 + ((v1 - v0) * i) / 8);
      break;
    }
  }
  // Gable walls: the walls go up to the roof at the ends of gables, vaults, multi-peaks and butterflies (and on
  // all sides of a variable roof), as straight pieces between the roof's creases.
  if (r.gableWalls && zWall) {
    const wt = 200;
    const end = (ua: number, ub: number) => {
      const bsx = [...new Set([v0, ...creases.filter((x) => x > v0 && x < v1), v1].map((x) => Math.round(x * 10) / 10))].sort((a, b) => a - b);
      for (let i = 0; i + 1 < bsx.length; i++) {
        const ba = bsx[i], bb = bsx[i + 1];
        const za = Math.max(0, zWall!(ua, ba)), zb = Math.max(0, zWall!(ua, bb));
        if (za < 1 && zb < 1) continue;
        const topLin = linAlong(W(0, ba), W(0, bb), base + za, base + zb);
        // One wall made of strips: drawings show no lines between them.
        prims.push({ poly: [W(ua, ba), W(ub, ba), W(ub, bb), W(ua, bb)], z0: flat(base), z1: topLin, part: 'gable', ...(bsx.length > 2 ? { smooth: true } : {}) });
      }
    };
    end(u0, u0 + wt); end(u1 - wt, u1);
    if (form === 'free' || form === 'shed') {
      // The long sides too (they are not at the eaves' height everywhere).
      const side = (va: number, vb: number) => {
        const N = form === 'free' ? 8 : 1;
        for (let i = 0; i < N; i++) {
          const aa = u0 + wt + ((u1 - u0 - 2 * wt) * i) / N, ab = u0 + wt + ((u1 - u0 - 2 * wt) * (i + 1)) / N;
          const za = Math.max(0, zWall!(aa, va)), zb = Math.max(0, zWall!(ab, va));
          if (za < 1 && zb < 1) continue;
          prims.push({ poly: [W(aa, va), W(ab, va), W(ab, vb), W(aa, vb)], z0: flat(base), z1: linAlong(W(aa, 0), W(ab, 0), base + za, base + zb), part: 'gable' });
        }
      };
      if (form === 'free') side(v0, v0 + wt);
      side(v1 - wt, v1);
    }
  }
  const ridge = form === 'gable' || form === 'vault' ? [W(U0, vm), W(U1, vm)] as [Vec2, Vec2] : null;
  return { prims, notes, top, outline, ridge, lines, ...(glassArea.length ? { glass: glassArea } : {}) };
}
