// 6.1: what a stair is made of. Its steps are cast, held by beams at the sides, by one beam in the middle, or float;
// curved and spiral stairs are made the same way along their curve. Light can come from under the steps.
// The railings are in railings.ts. Heights here are absolute (mm above the zero of the building).

import { type Vec2 } from '../geometry/vec';
import { flat, linAlong, type Lin } from '../site/prims';
import { isRich, type FinishLike } from '../materials/finish';
import { mat } from '../materials/catalog';
import type { BPrim, BRole, SceneLight } from './model';
import { bandPoly, buildOf, goingOf, treadOf, type Flight, type StairGeom } from './stairs';
import type { Finish, RailKind, Stair } from './types';

export type V3 = [number, number, number];

/** Something long with a small section (a handrail, a cable, a pane of glass) by its outline at places along it. The 3D view draws it; drawings take the prisms that stand for it. */
export interface Loft { rings: V3[][]; color: string; role: BRole; tex?: FinishLike; /** Cut off at this height. */ top?: number }

/** The pieces of one element: for drawings, for the 3D view, and what only the 3D view has. */
export interface Pieces { prims: BPrim[]; view: BPrim[]; lofts: Loft[] }
export const noPieces = (): Pieces => ({ prims: [], view: [], lofts: [] });
export const both = (o: Pieces, ...p: BPrim[]) => { o.prims.push(...p); o.view.push(...p); };

export interface Look { color: string; role: BRole; tex?: FinishLike; grain?: number; smooth?: boolean }
export const lookOf = (f: Finish, role: BRole): Look => ({ color: f.color, role, ...(isRich(f) ? { tex: f as FinishLike } : {}) });
const GRAIN = /^(woodgrain|slab-|plank)/;
/** The same look with its grain along a direction, when it has one. */
export const along = (l: Look, a: Vec2, b: Vec2): Look => (l.tex && GRAIN.test(mat(l.tex.material).pattern) ? { ...l, grain: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI } : l);

/** The plane through three points, as heights over the plan. */
export function through(A: V3, B: V3, C: V3): Lin {
  const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2], det = ux * vy - uy * vx;
  if (Math.abs(det) < 1e-6) return flat(A[2]);
  const cx = (uz * vy - uy * vz) / det, cy = (ux * vz - uz * vx) / det;
  return { c: A[2] - cx * A[0] - cy * A[1], cx, cy };
}

type Height = (t: number) => number;

/** A piece of a run from t0 to t1, between vr (right) and vl (left) and between two heights that change evenly along it. */
function band(f: Flight, t0: number, t1: number, vr: number, vl: number, zb: Height, zt: Height, look: Look, out: BPrim[]) {
  const b0 = zb(t0), b1 = zb(t1), h0 = zt(t0), h1 = zt(t1);
  if (t1 - t0 < 1e-6 || vl - vr < 0.5) return;
  if (Math.abs(b0 - b1) < 0.01 && Math.abs(h0 - h1) < 0.01) { out.push({ t: 'prism', poly: bandPoly(f, t0, t1, vr, vl), z0: flat(b0), z1: flat(h0), ...look }); return; }
  if (f.parts === 1) { const a = f.at(t0, 0), b = f.at(t1, 0); out.push({ t: 'prism', poly: bandPoly(f, t0, t1, vr, vl), z0: linAlong(a, b, b0, b1), z1: linAlong(a, b, h0, h1), ...look }); return; }
  // Along a curve a sloping face is twisted: two triangles for every slice of it.
  const m = Math.max(1, Math.round((t1 - t0) * f.parts));
  for (let i = 0; i < m; i++) {
    const a = t0 + ((t1 - t0) * i) / m, b = t0 + ((t1 - t0) * (i + 1)) / m, ra = f.at(a, vr), rb = f.at(b, vr), la = f.at(a, vl), lb = f.at(b, vl);
    for (const tri of [[[ra, a], [rb, b], [lb, b]], [[ra, a], [lb, b], [la, a]]] as [Vec2, number][][]) {
      const on = (z: Height) => through(...(tri.map(([p, t]) => [p.x, p.y, z(t)]) as [V3, V3, V3]));
      out.push({ t: 'prism', poly: tri.map(([p]) => p), z0: on(zb), z1: on(zt), ...look, smooth: true });
    }
  }
}

/** The same, where nothing goes below lo or above hi. */
function bandIn(f: Flight, t0: number, t1: number, vr: number, vl: number, zb: Height, zt: Height, lo: number, hi: number, look: Look, out: BPrim[]) {
  const cuts = [t0, t1];
  for (const z of [zb, zt]) for (const at of [lo, hi]) {
    const a = z(t0) - at, b = z(t1) - at;
    if (a * b < 0) cuts.push(t0 + ((t1 - t0) * a) / (a - b));
  }
  cuts.sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1], m = (a + b) / 2;
    if (b - a < 1e-4) continue;
    const bot: Height = zb(m) < lo ? () => lo : zb, top: Height = zt(m) > hi ? () => hi : zt;
    if (top(m) - bot(m) > 0.5) band(f, a, b, vr, vl, bot, top, look, out);
  }
}

/** A cast flight is this thick, square to its slope; the steps reach this far over the ones below; boards that close the gaps. */
const WAIST = 150, BOARD = 15;
export const NOSE = 30;
/** Side beams: width, how far they rise over the front edges of the steps, how far they go under them. */
export const BEAM = { w: 50, over: 30, under: 55 };
const MONO = { w: 160, h: 230 };
/** Height of a cast flight's thickness as it is measured upright. */
export const waistOf = (g: StairGeom, going: number) => WAIST * Math.hypot(1, g.riser / Math.max(100, going));

/** How much the steps end before the edge of the stair, to leave room for a railing there. */
export const CLEAR: Record<RailKind, number> = { bars: 0, cables: 0, slats: 0, glass: 35, wall: 100 };

/** Which sides have a railing that stands in the way of the steps: by run and step, and at the landing. */
export interface Edges {
  /** Free width taken at the right and the left of a step, mm. */
  step(run: number, i: number): [number, number];
  /** And at the sides of the landing: x1 (far), y0, y1. */
  land: { x1: number; y0: number; y1: number };
  /** Is there a wall beside this place that can carry the stair? */
  held(p: Vec2): boolean;
}

/** The body of a stair with its steps. ground: height it stands on; top: the floor it leads to, when there is one, and the thickness of that floor. */
export function stairBody(s: Stair, g: StairGeom, z: number, top: { z: number; slab: number } | null, edges: Edges, going: number): BPrim[] {
  const out: BPrim[] = [], build = buildOf(s), plain: Finish = { material: s.material, color: s.color };
  // The blocks of older versions.
  if (!build) return g.treads.map((t) => ({ t: 'prism', poly: t.poly, z0: flat(z + Math.max(0, t.top - g.riser - 180)), z1: flat(z + t.top), color: s.color, role: 'stair' }));
  const w = s.width, r = g.riser, th = treadOf(s), step = lookOf(s.treadFin ?? plain, 'stair'), body = lookOf(s.bodyFin ?? plain, 'stair'), hi = z + s.rise, cast = build === 'solid';
  const waist = waistOf(g, going), inner = build === 'sides' ? BEAM.w : 0, L = g.landing;

  g.flights.forEach((f, n) => {
    const base = z + f.z;
    for (let i = 0; i < f.k; i++) {
      const [er, el] = edges.step(n, i), vr = -w / 2 + inner + (inner ? 0 : er), vl = w / 2 - inner - (inner ? 0 : el), h = base + (i + 1) * r, board = cast && !s.closed ? 0 : BOARD;
      const nose = (v: number, d: number) => i - d / f.deep(v);
      // The step, a little over the one below it. Its front stays parallel to the edge on a curve too.
      const poly = bandPoly(f, i, i + 1, vr, vl);
      if (f.parts === 1) { poly[0] = f.at(nose(vr, NOSE), vr); poly[3] = f.at(nose(vl, NOSE), vl); } else { const m = poly.length; poly[0] = f.at(nose(vr, NOSE), vr); poly[m - 1] = f.at(nose(vl, NOSE), vl); }
      out.push({ t: 'prism', poly, z0: flat(h - th), z1: flat(h), ...along(step, f.at(i + 0.5, vr), f.at(i + 0.5, vl)) });
      if (cast) bandIn(f, i, i + 1, vr, vl, (t) => base + t * r - waist, () => h - th, n ? -Infinity : z, Infinity, body, out);
      // A board in front of the riser (cast steps), or one that closes the gap.
      if (s.closed && board) out.push({ t: 'prism', poly: [f.at(nose(vr, board), vr), f.at(i, vr), f.at(i, vl), f.at(nose(vl, board), vl)], z0: flat(base + i * r), z1: flat(h - th), ...along(cast ? step : body, f.at(i, vr), f.at(i, vl)) });
    }
    const a = f.at(0, 0), b = f.at(f.k, 0), long = f.parts === 1 ? along(body, a, b) : body;
    // Where the flight ends, its under side goes on until it meets the floor (or the landing) above.
    const end = n === g.flights.length - 1 ? top && { z: top.z, slab: top.slab } : L && { z: z + L.z, slab: waist };
    if (cast && end && f.k > 0) {
      const [er, el] = edges.step(n, f.k - 1), under = (t: number) => base + t * r - waist, to = (end.z - end.slab - base + waist) / r;
      if (to > f.k + 0.02 && to < f.k + 3) bandIn(f, f.k, to, -w / 2 + er, w / 2 - el, under, () => end.z - end.slab, z, Infinity, body, out);
    }
    if (build === 'sides') for (const v of [-w / 2, w / 2 - BEAM.w]) bandIn(f, n ? 0 : -NOSE / f.deep(0), f.k, v, v + BEAM.w, (t) => base + t * r - th - BEAM.under, (t) => base + (t + 1) * r + BEAM.over, z, n === g.flights.length - 1 ? hi : z + (L?.z ?? 0) + BEAM.over, long, out);
    if (build === 'mono' && f.k > 0) {
      const tall = MONO.h * Math.hypot(1, r / going), over = (t: number) => base + t * r - th - 6;
      bandIn(f, 0, f.k, -MONO.w / 2, MONO.w / 2, (t) => over(t) - tall, over, z, Infinity, long, out);
      // It goes on until it has met the beam of the landing.
      if (n === 0 && L) { const low = z + L.z - th - MONO.h; bandIn(f, f.k, f.k + 1 + (6 + tall - MONO.h) / r, -MONO.w / 2, MONO.w / 2, (t) => over(t) - tall, () => low, z, Infinity, long, out); }
      // A bracket carries every step, and a plate fixes the beam to the floor above.
      for (let i = 0; i < f.k; i++) bandIn(f, i + 0.12, i + 0.94, -MONO.w / 2 + 25, MONO.w / 2 - 25, over, () => base + (i + 1) * r - th, z, Infinity, long, out);
      if (n === g.flights.length - 1) bandIn(f, f.k - 14 / going, f.k, -MONO.w / 2 - 40, MONO.w / 2 + 40, () => over(f.k) - tall, () => hi - 25, z, Infinity, body, out);
    }
  });

  if (L) landing(s, g, z, edges, going, { step, body, th, waist }, out);
  if (g.centre && s.form === 'spiral') out.push({ t: 'cyl', c: g.centre, r: g.pole ?? 60, z0: z, z1: hi + (s.rail && s.rail.sides !== 'none' ? s.rail.h : 100), color: body.color, role: 'stair', ...(body.tex ? { tex: body.tex } : {}) });
  if (g.plate) out.push({ t: 'prism', poly: g.plate, z0: flat(hi - Math.max(th, cast ? 120 : th)), z1: flat(hi), ...step });
  return out;
}

/** The landing between two flights, and what holds it. */
function landing(s: Stair, g: StairGeom, z: number, edges: Edges, going: number, o: { step: Look; body: Look; th: number; waist: number }, out: BPrim[]) {
  const L = g.landing!, build = buildOf(s), U = s.shape === 'U', r = g.riser, top = z + L.z, { th, step, body } = o, w = s.width, t = build === 'sides' ? BEAM.w : 0;
  const e = t ? { x1: t, y0: t, y1: t } : edges.land, x0 = L.x0, x1 = L.x1 - e.x1, y0 = L.y0 + e.y0, y1 = L.y1 - (U ? e.y1 : 0), X = L.W(0, 0), dx = L.W(1, 0), dy = L.W(0, 1);
  const box = (ax: number, ay: number, bx: number, by: number, za: number, zb: number, look: Look) => {
    if (bx - ax < 0.5 || by - ay < 0.5 || zb - za < 0.5) return;
    out.push({ t: 'prism', poly: [L.W(ax, ay), L.W(bx, ay), L.W(bx, by), L.W(ax, by)], z0: flat(za), z1: flat(zb), ...(look === body ? along(look, X, bx - ax > by - ay ? dx : dy) : look) });
  };
  // Its covering reaches over the first flight like a step, but not into the space beside that flight.
  const first = edges.step(0, g.flights[0].k - 1), mouth = L.y0 + w - (t || first[s.turn === 'left' ? 1 : 0]), across = along(step, X, dy);
  out.push({ t: 'prism', poly: [L.W(x0 - NOSE, y0), L.W(x1, y0), L.W(x1, y1), L.W(x0, y1), ...(mouth < y1 - 0.5 ? [L.W(x0, mouth)] : []), L.W(x0 - NOSE, mouth)], z0: flat(top - th), z1: flat(top), ...across });
  if (build === 'solid') box(x0, y0, x1, y1, top - o.waist, top - th, body);
  if (s.closed) box(x0 - BOARD, y0, x0, mouth, top - r, top - th, build === 'solid' ? across : along(body, X, dy));
  if (build === 'sides') {
    const lo = top - th - BEAM.under - 120, up = top + BEAM.over, under = top - th;
    box(x0, L.y0, L.x1, L.y0 + t, lo, up, body);
    box(L.x1 - t, L.y0 + t, L.x1, L.y1, lo, up, body);
    if (U) box(x0, L.y1 - t, L.x1 - t, L.y1, lo, up, body);
    // Where one walks over them the beams stay under the floor.
    box(x0, L.y0 + t, x0 + t, L.y1 - t, lo, under, body);
    if (!U) box(x0, L.y1 - t, L.x1 - t, L.y1, lo, under, body);
    for (const far of U ? [false, true] : [false]) {
      const y = far ? L.y1 - 70 : L.y0;
      if (!edges.held(L.W(L.x1, y + 35)) && !edges.held(L.W(L.x1 - 35, far ? L.y1 : L.y0))) box(L.x1 - 70, y, L.x1, y + 70, z, lo, body);
    }
  }
  if (build === 'mono') {
    const up = top - th, lo = up - MONO.h, m = MONO.w / 2, from = x0 - 0.1 * going, cx = U ? (L.x0 + L.x1) / 2 : L.x0 + w / 2, far = L.y1 - w / 2, py = U ? far / 2 : 0;
    box(from, -m, cx + m, m, lo, up, body);
    box(cx - m, m, cx + m, U ? far + m : L.y1, lo, up, body);
    if (U) box(from, far - m, cx - m, far + m, lo, up, body);
    box(cx - 60, py - 60, cx + 60, py + 60, z, lo, body);
  }
}

/** Strength of a metre of light under a step. */
const LED = 0.03;
/** The strips of light under the front edges of the steps, and what they light. */
export function stairLight(s: Stair, g: StairGeom, z: number, edges: Edges, color: string): { prims: BPrim[]; lights: SceneLight[] } {
  const prims: BPrim[] = [], lights: SceneLight[] = [], led = s.led;
  if (!led || !buildOf(s)) return { prims, lights };
  const th = treadOf(s), r = g.riser, w = s.width;
  // The working view does not see what stands in the way of a strip: before closed risers its light stays on the next step.
  const within = buildOf(s) === 'solid' || s.closed ? { within: Math.hypot(r - th, goingOf(s)) } : {}, look: Look = led.on ? { color, role: 'lamp' } : { color: '#d9d5cc', role: 'stair' };
  const strip = (at: (d: number, v: number) => Vec2, h: number, vr: number, vl: number) => {
    const y = h - th, a = at(22, vr), b = at(22, vl);
    prims.push({ t: 'prism', poly: [at(27, vr), at(17, vr), at(17, vl), at(27, vl)], z0: flat(y - 7), z1: flat(y), ...look });
    if (led.on) lights.push({ id: `stair:${s.id}#${lights.length}`, levelId: s.levelId, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: y - 12, color, power: (LED * led.dim * Math.hypot(b.x - a.x, b.y - a.y)) / 1000, type: 'strip', decorative: false, half: [(b.x - a.x) / 2, (b.y - a.y) / 2, 0], dir: [0, 0, -1], item: s.id, shaded: true, body: 0, ...within });
  };
  const inner = buildOf(s) === 'sides' ? BEAM.w : 0;
  g.flights.forEach((f, n) => { for (let i = 0; i < f.k; i++) { const [er, el] = edges.step(n, i); strip((d, v) => f.at(i - d / f.deep(v), v), z + f.z + (i + 1) * r, -w / 2 + Math.max(inner, er) + 60, w / 2 - Math.max(inner, el) - 60); } });
  const L = g.landing;
  if (L) strip((d, v) => L.W(L.x0 - d, v), z + L.z, L.y0 + Math.max(inner, edges.land.y0) + 60, L.y0 + w - inner - 60);
  return { prims, lights };
}
