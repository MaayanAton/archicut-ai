// 6.1: walking through a building. What one can stand on (floors, steps, balconies, the ground around the house), what
// stands in the way (walls, railings, furniture) and the way from one place to another, up and down the stairs and out
// into the garden. No drawing here: the 3D view asks where the walker is and where it may go.
// Millimetres; z is the height of the feet.

import { type Vec2, v2 } from '../geometry/vec';
import { polyArea } from '../site/poly';
import { linAt } from '../site/prims';
import { canOpen, openAmount } from './doors61';
import type { BPrim, BuildingModel, OpeningModel } from './model';
import { openingDef } from './openings';
import { openingSolids } from './openingSolids';
import { sunkOutline } from './sunken';
import type { BuildingData } from './types';

export interface Place { x: number; y: number; z: number }

/** Half the width of a person, and how close one gets to furniture. */
export const BODY = 230, NEAR = 130;
/** The highest step, and from the garden to a door whose steps were not drawn. */
export const STEP_UP = 450, SILL = 950;
/** What is lower than this over the feet does not stop, what is higher than this passes over the head. */
export const LOW = 120, HEAD = 1700;
/** Things up to this height can be seen over. */
const SEEN = 1050;
/** How far one can go around the house. */
const YARD = 16000;

/** Something flat to stand on. */
export interface Floor { poly: Vec2[]; holes: Vec2[][]; z: number }
/** A line that is in the way: a wall or a railing, r to both sides, with its heights at both ends. */
export interface Line { a: Vec2; b: Vec2; r: number; lo: [number, number]; hi: [number, number] }
/**
 * An area that is in the way.
 *   hard   never to be walked through (columns, steps that are too high, water)
 *   pane   the same, but one can stand close to it (the closed half of a sliding door)
 *   thing  furniture: it stops the walker when that is wanted
 *   leaf   a door that stands open: only the ways that are looked for go around it
 */
export interface Area { poly: Vec2[]; lo: number; hi: number; kind: 'hard' | 'pane' | 'thing' | 'leaf'; /** One can climb it. */ steps?: true; /** It belongs to the surroundings of a house, or to a site. */ out?: true }
/** A door that is closed: it opens for the walker. c: the middle of the opening, n: across the wall, hw: half its width. */
export interface WalkDoor { id: string; levelId: string; c: Vec2; n: Vec2; hw: number; z: number }

/** What a world is made of. */
export interface WalkParts {
  floors: Floor[]; lines: Line[]; areas: Area[]; doors: WalkDoor[];
  /** Where there is no ground: under the rooms that stand on it, and below them. */
  dug: Vec2[][];
  ground: (x: number, y: number) => number;
  /** Paths, carriageways and flower beds on the ground, the later ones over the earlier; everything else is grass. (Without any all ground is alike.) */
  ways?: { poly: Vec2[]; as: 'path' | 'road' | 'bed' }[];
}

export type Box = [number, number, number, number];
/** How far one can go (x0, y0, x1, y1), and the part of it where ways are found to the nearest 10 cm; farther away (null: everywhere) they are found more coarsely. */
export interface Reach { all: Box; fine: Box | null }
const boxOf = (p: Vec2[], by = 0): Box => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of p) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); } return [x0 - by, y0 - by, x1 + by, y1 + by]; };
/** Even-odd test: is the place inside the outline? */
const inside = (x: number, y: number, p: Vec2[]) => {
  let on = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) on = !on; }
  return on;
};
/** Distance from a place to a segment, and where on it (0 … 1). */
const toLine = (x: number, y: number, a: Vec2, b: Vec2): [number, number] => {
  const ex = b.x - a.x, ey = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey || 1)));
  return [Math.hypot(x - a.x - ex * t, y - a.y - ey * t), t];
};
const edgeOf = (x: number, y: number, p: Vec2[]) => { let m = Infinity; for (let i = 0; i < p.length; i++) m = Math.min(m, toLine(x, y, p[i], p[(i + 1) % p.length])[0]); return m; };

/** Things by their place, so that only those nearby are looked at. */
class Near<T> {
  private cells = new Map<number, T[]>();
  private static key = (i: number, j: number) => (i + 4000) * 8192 + (j + 4000);
  private static SIZE = 1000;
  add(t: T, [x0, y0, x1, y1]: Box) {
    const s = Near.SIZE;
    for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) for (let j = Math.floor(y0 / s); j <= Math.floor(y1 / s); j++) {
      const k = Near.key(i, j), l = this.cells.get(k);
      if (l) l.push(t); else this.cells.set(k, [t]);
    }
  }
  at(x: number, y: number): readonly T[] { return this.cells.get(Near.key(Math.floor(x / Near.SIZE), Math.floor(y / Near.SIZE))) ?? NONE; }
}
const NONE: never[] = [];

// ---------------------------------------------------------------- what a building is made of

const flatTop = (p: BPrim): p is Extract<BPrim, { t: 'prism' }> => p.t === 'prism' && !p.z1.cx && !p.z1.cy;
const ring = (c: Vec2, r: number, n = 10) => Array.from({ length: n }, (_, i) => v2(c.x + r * Math.cos((i * 2 * Math.PI) / n), c.y + r * Math.sin((i * 2 * Math.PI) / n)));
/** Outline of a piece in plan, and the heights it takes up. */
function areaOf(p: BPrim): { poly: Vec2[]; lo: number; hi: number } {
  if (p.t === 'cyl') return { poly: ring(p.c, p.r), lo: p.z0, hi: p.z1 };
  return { poly: p.poly, lo: Math.min(...p.poly.map((q) => linAt(p.z0, q))), hi: Math.max(...p.poly.map((q) => linAt(p.z1, q))) };
}

/** Can one walk through this opening once it is open? */
const isWay = (om: OpeningModel) => om.o.sill < 150 && om.o.height > HEAD && om.o.variant !== 'niche' && (openingDef(om.o.kind).door || om.o.kind === 'vitrine' || om.o.variant === 'passage' || canOpen(om.o, om.def));

/** The parts of a level's walls between the ways through them, and what is left in those ways when their doors are open. */
function wallParts(lm: BuildingModel['levels'][number], to: WalkParts) {
  const z = lm.level.elevation;
  for (const wm of lm.walls) {
    const { a, thickness: t } = wm.w, u = v2((wm.w.b.x - a.x) / wm.length, (wm.w.b.y - a.y) / wm.length), at = (s: number) => v2(a.x + u.x * s, a.y + u.y * s);
    let from = 0;
    const put = (s: number) => { if (s > from + 1) to.lines.push({ a: at(from), b: at(s), r: t / 2, lo: [z, z], hi: [z + wm.height, z + wm.height] }); };
    for (const om of wm.openings.filter(isWay).sort((p, q) => p.s0 - q.s0)) {
      put(om.s0); from = Math.max(from, om.s1);
      if (om.o.variant === 'passage') continue;
      const opens = canOpen(om.o, om.def), now = openAmount(om.o, om.def), shut = opens && now < 0.7;
      if (shut) to.doors.push({ id: om.o.id, levelId: lm.level.id, c: at((om.s0 + om.s1) / 2), n: om.n, hw: (om.s1 - om.s0) / 2, z });
      for (const p of openingSolids(shut ? { ...om, o: { ...om.o, open: 1 } } : om, z, t)) {
        const q = areaOf(p), [x0, y0, x1, y1] = boxOf(q.poly);
        if (q.hi < z + LOW || q.lo > z + HEAD || Math.max(x1 - x0, y1 - y0) < 60) continue;
        // (Glass that does not open is walked through when there is no other way, as before.)
        to.areas.push({ ...q, kind: opens && q.poly.every((c) => Math.abs((c.x - a.x) * om.n.x + (c.y - a.y) * om.n.y) < t / 2 + 70) ? 'pane' : 'leaf' });
      }
    }
    put(wm.length);
  }
}

/** A railing without its first bit at the foot of a stair: one comes onto the first step from the side as well. */
function fromFoot(pts: Vec2[], z: number[]): { pts: Vec2[]; z: number[] } {
  const P = [...pts], Z = [...z];
  for (let left = 300; P.length > 1 && Z[1] > Z[0] + 20 && left > 0; ) {
    const l = Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y);
    if (l <= left) { P.shift(); Z.shift(); left -= l; continue; }
    const k = left / l;
    P[0] = v2(P[0].x + (P[1].x - P[0].x) * k, P[0].y + (P[1].y - P[0].y) * k); Z[0] += (Z[1] - Z[0]) * k; left = 0;
  }
  return { pts: P, z: Z };
}

/** What one can walk on in a building project, and what is in the way there. */
export function buildingParts(d: BuildingData, m: BuildingModel): WalkParts {
  const ground = d.groundLevel ?? 0, o: WalkParts = { floors: [], lines: [], areas: [], doors: [], dug: [], ground: () => ground };
  const steps = (l: { poly: Vec2[]; z: number; low: number }[]) => { for (const t of l) { o.floors.push({ poly: t.poly, holes: [], z: t.z }); o.areas.push({ poly: t.poly, lo: t.low, hi: t.z, kind: 'hard', steps: true }); } };
  for (const lm of m.levels) {
    const z = lm.level.elevation;
    wallParts(lm, o);
    if (z < ground + 300) o.dug.push(...lm.gross);
    let any = false;
    for (const s of m.solids) {
      if (s.levelId !== lm.level.id || (s.type !== 'slab' && s.type !== 'room')) continue;
      for (const p of s.prims) if (flatTop(p) && (s.type === 'room' || p.role === 'slab')) { o.floors.push({ poly: p.poly, holes: p.holes ?? [], z: p.z1.c }); any = true; }
    }
    // Walls alone: one stands on the level.
    if (!any) for (const g of lm.gross) o.floors.push({ poly: g, holes: [], z });
    for (const { g } of lm.stairs) steps([...g.treads, ...(g.plate ? [{ poly: g.plate, top: g.treads[g.treads.length - 1].top }] : [])].map((t) => ({ poly: t.poly, z: z + t.top, low: z + t.top - g.riser - 260 })));
    for (const r of lm.rails) { const { pts, z: h } = fromFoot(r.pts, r.z); pts.slice(1).forEach((b, i) => o.lines.push({ a: pts[i], b, r: r.t / 2, lo: [h[i] - 400, h[i + 1] - 400], hi: [h[i] + r.h, h[i + 1] + r.h] })); }
  }
  for (const s of m.solids) if (s.type === 'column') for (const p of s.prims) o.areas.push({ ...areaOf(p), kind: 'hard' });
  const items = new Map(d.furniture.map((f) => [f.id, f]));
  for (const s of m.solids) {
    const f = s.type === 'furniture' ? items.get(s.id) : undefined;
    if (!f || /^(rug|curtain|blind|cushions|throw)/.test(f.kind)) continue;
    const z = d.levels.find((l) => l.id === f.levelId)?.elevation ?? 0, pool = sunkOutline(f);
    if (pool) o.areas.push({ poly: pool, lo: -1e6, hi: z + 1000, kind: 'hard' });
    else if (/^stair-/.test(f.kind)) steps(s.prims.filter(flatTop).map((p) => ({ poly: p.poly, z: p.z1.c, low: areaOf(p).lo })));
    else if (f.kind.startsWith('tree')) o.areas.push({ poly: ring(f.p, 160), lo: z, hi: z + f.h, kind: 'thing' });
    else for (const p of s.prims) { const a = areaOf(p); if (a.hi > z + LOW && a.lo < z + HEAD) o.areas.push({ ...a, kind: 'thing' }); }
  }
  return o;
}

// ---------------------------------------------------------------- walking

export class WalkWorld {
  /** Doors that are closed, to be opened for the walker. */
  readonly doors: WalkDoor[];
  /** Where one can go: x0, y0, x1, y1. */
  readonly bounds: Box;
  private readonly parts: WalkParts;
  private floors = new Near<Floor>();
  private lines = new Near<Line>();
  private areas = new Near<Area>();
  private dug: { poly: Vec2[]; box: Box }[];
  private nav: Nav | null = null;
  private far: Nav | null = null;
  /** Where the fine net of ways reaches. */
  private readonly fine: Box | null;

  constructor(parts: WalkParts, reach: number | Reach = YARD) {
    this.parts = { ...parts, floors: parts.floors.filter((f) => f.poly.length > 2), areas: parts.areas.filter((a) => a.poly.length > 2) };
    this.doors = parts.doors;
    this.dug = parts.dug.map((poly) => ({ poly, box: boxOf(poly) }));
    if (typeof reach === 'number') { const pts = [...parts.dug.flat(), ...this.parts.floors.flatMap((f) => f.poly)]; this.bounds = this.fine = boxOf(pts.length ? pts : [v2(0, 0)], reach); } else { this.bounds = reach.all; this.fine = reach.fine; }
    for (const f of this.parts.floors) this.floors.add(f, boxOf(f.poly));
    for (const l of this.parts.lines) this.lines.add(l, boxOf([l.a, l.b], l.r + BODY + 100));
    for (const a of this.parts.areas) this.areas.add(a, boxOf(a.poly, BODY + 100));
  }

  /** The ground at a place; null: under a house, or too far away. */
  private groundAt(x: number, y: number): number | null {
    const [x0, y0, x1, y1] = this.bounds;
    if (x <= x0 || x >= x1 || y <= y0 || y >= y1) return null;
    return this.dug.some(({ poly, box: b }) => x > b[0] && x < b[2] && y > b[1] && y < b[3] && inside(x, y, poly)) ? null : this.parts.ground(x, y);
  }

  /** The height one stands at here, coming with the feet at z: the highest floor or step that can be reached. Null: a fall. */
  stand(x: number, y: number, z: number): number | null {
    let best = -Infinity;
    const g = this.groundAt(x, y), here = this.parts.ground(x, y), up = z + (Math.abs(z - here) < 60 ? SILL : STEP_UP);
    for (const f of this.floors.at(x, y)) if (f.z > best && f.z <= up && inside(x, y, f.poly) && !f.holes.some((h) => inside(x, y, h))) best = f.z;
    if (g !== null && g > best && g <= up) return z - g <= SILL ? g : null;
    return best > -Infinity && z - best <= STEP_UP + 1 ? best : null;
  }

  /** What is in the way of someone with the feet at z: how deep one is in it, and the way out. */
  private *hits(x: number, y: number, z: number, body: number, things: boolean): Generator<[number, number, number]> {
    for (const l of this.lines.at(x, y)) {
      const [d, t] = toLine(x, y, l.a, l.b), over = l.r + body - d;
      if (over <= 0 || l.hi[0] + (l.hi[1] - l.hi[0]) * t < z + LOW || l.lo[0] + (l.lo[1] - l.lo[0]) * t > z + HEAD) continue;
      const cx = l.a.x + (l.b.x - l.a.x) * t, cy = l.a.y + (l.b.y - l.a.y) * t, k = Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y) || 1;
      yield d > 1 ? [over, (x - cx) / d, (y - cy) / d] : [over, -(l.b.y - l.a.y) / k, (l.b.x - l.a.x) / k];
    }
    for (const a of this.areas.at(x, y)) {
      if (a.kind === 'leaf' || (a.kind === 'thing' && !things) || a.hi < z + (a.steps ? STEP_UP + 1 : LOW) || a.lo > z + HEAD) continue;
      const r = a.kind !== 'hard' || a.steps ? Math.min(body, NEAR) : body, on = inside(x, y, a.poly);
      let m = Infinity, nx = 0, ny = 0;
      for (let i = 0, p = a.poly; i < p.length; i++) {
        const A = p[i], B = p[(i + 1) % p.length], [d, t] = toLine(x, y, A, B);
        if (d >= m) continue;
        m = d;
        const cx = A.x + (B.x - A.x) * t, cy = A.y + (B.y - A.y) * t, s = on ? -1 : 1;
        if (d > 0.5) { nx = (s * (x - cx)) / d; ny = (s * (y - cy)) / d; } else { const k = Math.hypot(B.x - A.x, B.y - A.y) || 1; nx = (B.y - A.y) / k; ny = -(B.x - A.x) / k; }
      }
      const over = on ? r + m : r - m;
      if (over > 0) yield [over, nx, ny];
    }
  }

  /** Is there room for a person here? body: half its width. */
  free(x: number, y: number, z: number, things = true, body = BODY - 20): boolean {
    for (const [over] of this.hits(x, y, z, body, things)) if (over > 1) return false;
    return true;
  }

  /**
   * One step: from a place, a move by (dx, dy). Walls, railings and furniture are walked along, steps are climbed, and at
   * the edge of a floor one stops.
   */
  step(p: Place, dx: number, dy: number, things = true): Place {
    let at = p;
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 70));
    for (let i = 0; i < n; i++) { const q = this.move(at, dx / n, dy / n, things); if (q === at) break; at = q; }
    return at;
  }

  private move(p: Place, dx: number, dy: number, things: boolean): Place {
    // Who stands in something already (it was put there, or the walk began there) walks out of it freely.
    const deep = this.depth(p.x, p.y, p.z, things), stuck = deep > 60;
    // Straight on; else ever more to one side.
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.35, -1.35]) {
      const c = Math.cos(turn), s = Math.sin(turn), k = turn ? c : 1, x = p.x + (dx * c - dy * s) * k, y = p.y + (dx * s + dy * c) * k;
      const q = stuck ? { x, y } : this.out(x, y, p.z, things);
      if (!q || (stuck && this.depth(x, y, p.z, things) > deep + 1)) continue;
      const z = this.stand(q.x, q.y, p.z);
      if (z === null || (q.x - p.x) * dx + (q.y - p.y) * dy < 0) continue;
      return { ...q, z };
    }
    return p;
  }
  private depth(x: number, y: number, z: number, things: boolean) { let m = 0; for (const [over] of this.hits(x, y, z, BODY, things)) m = Math.max(m, over); return m; }
  /** A place pushed out of everything it touches; null where there is no room. */
  private out(x: number, y: number, z: number, things: boolean): Vec2 | null {
    for (let k = 0; k < 5; k++) {
      let m = 0.5, nx = 0, ny = 0;
      for (const [over, a, b] of this.hits(x, y, z, BODY, things)) if (over > m) { m = over; nx = a; ny = b; }
      if (m <= 0.5) return v2(x, y);
      x += nx * (m + 0.2); y += ny * (m + 0.2);
    }
    return null;
  }

  /** What is under a place in the air: a floor, else the ground. */
  below(x: number, y: number, z: number): number {
    let best = this.groundAt(x, y) ?? -Infinity;
    for (const f of this.floors.at(x, y)) if (f.z > best && f.z <= z && inside(x, y, f.poly) && !f.holes.some((h) => inside(x, y, h))) best = f.z;
    return best > -Infinity ? best : this.parts.ground(x, y);
  }

  /** How much stands between an eye and what it looks at, in steps of 15 cm (0: nothing). Thin posts and trunks hardly count. */
  hidden(a: Place, b: Place): number {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 150);
    let sum = 0;
    for (let i = 1; i < n; i++) {
      const k = i / n, x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k;
      for (const l of this.lines.at(x, y)) { const [d, t] = toLine(x, y, l.a, l.b); if (d < l.r + 40 && z < l.hi[0] + (l.hi[1] - l.hi[0]) * t && z > l.lo[0] + (l.lo[1] - l.lo[0]) * t) sum++; }
      for (const q of this.areas.at(x, y)) if (q.kind !== 'leaf' && z < q.hi && z > q.lo && inside(x, y, q.poly)) { const [x0, y0, x1, y1] = boxOf(q.poly); sum += Math.max(x1 - x0, y1 - y0) < 700 ? 0.15 : 1; }
    }
    return sum;
  }

  /** How far a look from an eye goes (d: its direction, of length 1) until it meets something of the surroundings; Infinity: nothing before `far`. */
  meets(o: Place, d: Place, far: number): number {
    const flat = Math.hypot(d.x, d.y);
    if (flat > 1e-3) for (let s = 300; s < far && s < 400000; s += 120 / flat) {
      const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s;
      for (const a of this.areas.at(x, y)) if (a.out && a.kind !== 'leaf' && z > a.lo && z < a.hi && inside(x, y, a.poly)) return s;
    }
    return Infinity;
  }

  /** Where a look meets the ground or a floor, or a little before the first thing in its way; null: nowhere in reach. */
  aims(o: Place, d: Place, far = 250000): Place | null {
    const flat = Math.hypot(d.x, d.y), met = Math.min(far, this.meets(o, d, far)), [x0, y0, x1, y1] = this.bounds, step = 110 / Math.max(0.05, Math.min(1, flat));
    for (let s = 0; s < met; s += step) {
      const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s, g = this.below(x, y, z + step * Math.abs(d.z) + 60);
      if (z <= g) return { x: Math.max(x0 + 500, Math.min(x1 - 500, x)), y: Math.max(y0 + 500, Math.min(y1 - 500, y)), z: g };
    }
    if (met >= far) return null;
    const s = Math.max(0, met - 650 / (flat || 1)), x = o.x + d.x * s, y = o.y + d.y * s;
    return { x, y, z: this.below(x, y, Math.max(this.parts.ground(x, y) + 400, o.z - 1200)) };
  }

  /** Is this a path, a sidewalk, a square? (Not: a floor of something built.) */
  paved(p: Place): boolean { return this.netAt([p]).paved(p); }
  /** The nearest place with room to stand, at about the height z; null: there is none within reach. */
  near(x: number, y: number, z: number, reach = 2000): Place | null { return this.netAt([v2(x, y)]).near(x, y, z, reach); }
  /** The way from one place to another as a line of places; null: there is none. */
  route(from: Place, to: Place): Place[] | null { const net = this.netAt([from, to]); return net.route(from, to) ?? (net === this.nav && this.wider ? this.wide.route(from, to) : null); }
  /** The place that is reached first (another floor counts as farther), and the way to it; null: none can be reached. */
  nearest(from: Place, stops: Place[]): { to: number; way: Place[] } | null { return this.netAt([from, ...stops]).nearest(from, stops); }

  /** The net of ways is made when it is first needed (about a tenth of a second). */
  get graph(): Nav { return this.fine ? (this.nav ??= new Nav(this.parts, this.fine)) : this.wide; }
  /** Can one go farther than the fine net? Then a coarser one leads there. */
  private get wider() { const { fine } = this; return !fine || this.bounds.some((v, i) => Math.abs(v - fine[i]) > 1); }
  private get wide(): Nav { return (this.far ??= new Nav(this.parts, this.bounds, MOST_FAR, 150)); }
  private netAt(places: Vec2[]): Nav { const { fine } = this; if (!fine) return this.wide; const [x0, y0, x1, y1] = fine, by = 400; return !this.wider || places.every((p) => p.x > x0 + by && p.x < x1 - by && p.y > y0 + by && p.y < y1 - by) ? this.graph : this.wide; }
}

// ---------------------------------------------------------------- finding the way

/** What a place in the net is like when it is not free (0): narrow, in something one sees over, in something high, not to be walked on. */
const TIGHT = 1, OVER = 2, THROUGH = 3, NEVER = 4;
/** What that costs, against walking freely: a way through furniture is only taken when there is no other. */
const COST = [1, 9, 24, 70];
/** What a free place costs by the room around it, in squares: ways keep to the middle where they can. */
const TIDY = [3, 2.6, 1.9, 1.5, 1.25, 1.1, 1.03, 1];
/** What a place costs by what one walks on: a floor, a path, grass, a carriageway (one rather takes the sidewalk), a flower bed. */
const PATH = 1, GRASS = 2, ROAD = 3, BED = 4, TREAD = [1, 1, 1.9, 2.3, 6];
/** Room for a person beside a wall in the net, a little less than when walking freely; and the least. */
const LEAN = 195, LEAST = 125;
/** To the eight sides. */
const WAYS: [number, number, number][] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
/** Going to another floor counts as this much farther, mm: a tour sees all of one floor first. */
const FLOOR_OFF = 15000;

/** A net has about this many squares at most. */
const MOST = 320000, MOST_FAR = 900000;
/** The net of all places one can stand at, about 10 cm apart, on all floors at once. */
class Nav {
  /** Number of places. */
  readonly size: number;
  private readonly c: number;
  private readonly x0: number;
  private readonly y0: number;
  private readonly w: number;
  private readonly h: number;
  /** For every square: its first place; for every place: the next one in the same square, its square and height, is it on the ground, what it is like, and the room around it in squares (up to 7). */
  private readonly first: Int32Array;
  private readonly next: Int32Array;
  private readonly cell: Int32Array;
  private readonly z: Float32Array;
  private readonly soil: Uint8Array;
  private readonly bar: Uint8Array;
  private readonly room: Uint8Array;
  /** What the ground is like there. */
  private readonly tread: Uint8Array;

  constructor(o: WalkParts, [x0, y0, x1, y1]: Box, most = MOST, least = 100) {
    // (Coarser for large projects, so that they stay quick.)
    const c = (this.c = Math.max(least, Math.sqrt(((x1 - x0) * (y1 - y0)) / most)));
    this.x0 = x0; this.y0 = y0;
    const w = (this.w = Math.ceil((x1 - x0) / c)), h = (this.h = Math.ceil((y1 - y0) / c));
    const first = (this.first = new Int32Array(w * h).fill(-1)), max = w * h * (1 + o.floors.length);
    let size = Math.min(max, w * h + 60000), n = 0, next = new Int32Array(size), cell = new Int32Array(size), z = new Float32Array(size);
    const add = (i: number, v: number) => {
      for (let k = first[i]; k >= 0; k = next[k]) if (Math.abs(z[k] - v) < 40) { z[k] = Math.max(z[k], v); return; }
      if (n === size) {
        size *= 2;
        const a = new Int32Array(size), b = new Int32Array(size), e = new Float32Array(size);
        a.set(next); b.set(cell); e.set(z); next = a; cell = b; z = e;
      }
      z[n] = v; cell[n] = i; next[n] = first[i]; first[i] = n++;
    };
    for (const f of o.floors) this.fill([f.poly, ...f.holes], (i) => add(i, f.z));
    // The ground, where no house stands on it and no terrace or step covers it.
    const covered = new Uint8Array(w * h), built = n;
    for (const p of o.dug) this.fill([p], (i) => { covered[i] = 1; });
    for (let j = 0, i = 0; j < h; j++) for (let q = 0; q < w; q++, i++) {
      if (covered[i]) continue;
      const g = o.ground(x0 + (q + 0.5) * c, y0 + (j + 0.5) * c);
      let k = first[i];
      while (k >= 0 && !(z[k] > g - 40 && z[k] < g + HEAD)) k = next[k];
      if (k < 0) add(i, g);
    }
    this.size = n; this.next = next.subarray(0, n); this.cell = cell.subarray(0, n); this.z = z.subarray(0, n);
    this.soil = new Uint8Array(n).fill(1, built);
    const bar = (this.bar = new Uint8Array(n)), room = (this.room = new Uint8Array(n)), tread = (this.tread = new Uint8Array(n));
    this.block(o);
    if (o.ways?.length) {
      tread.fill(GRASS, built);
      // (Floors are as good as paths, but a carriageway may be a floor of its own.)
      for (const { poly, as } of o.ways) this.fill([poly], (i) => { for (let k = first[i]; k >= 0; k = this.next[k]) if (as === 'road' ? Math.abs(z[k] - o.ground(x0 + ((i % w) + 0.5) * c, y0 + (Math.floor(i / w) + 0.5) * c)) < 220 : k >= built) tread[k] = as === 'path' ? PATH : as === 'road' ? ROAD : BED; });
    }
    // The room around every place. (Most of the garden is plain: its squares have one place each, all alike.)
    const plain = new Uint8Array(w * h);
    for (let i = 0; i < plain.length; i++) { const k = first[i]; if (k >= built && this.next[k] < 0 && !bar[k]) plain[i] = 1; }
    let edge: number[] = [];
    for (let k = 0; k < n; k++) {
      if (bar[k]) continue;
      const i = this.cell[k], q = i % w;
      if (plain[i] && q && q < w - 1 && i >= w && i < w * (h - 1) && plain[i - 1] && plain[i + 1] && plain[i - w] && plain[i + w] && plain[i - w - 1] && plain[i - w + 1] && plain[i + w - 1] && plain[i + w + 1]) continue;
      if (WAYS.some(([dx, dy]) => { const p = this.beside(k, dx, dy); return p < 0 || bar[p]; })) { room[k] = 1; edge.push(k); }
    }
    for (let r = 2; r < 7; r++) {
      const out: number[] = [];
      for (const k of edge) for (const [dx, dy] of WAYS) { const p = this.beside(k, dx, dy); if (p >= 0 && !room[p] && !bar[p]) { room[p] = r; out.push(p); } }
      edge = out;
    }
    for (let k = 0; k < n; k++) if (!room[k] && !bar[k]) room[k] = 7;
  }

  /** Notes for every place what is in the way there. */
  private block({ lines, areas }: WalkParts) {
    const { c, w, h, x0, y0, first, next, z, bar } = this;
    const around = ([a0, b0, a1, b1]: Box, fn: (i: number, x: number, y: number) => void) => {
      const i0 = Math.max(0, Math.floor((a0 - x0) / c)), i1 = Math.min(w - 1, Math.floor((a1 - x0) / c)), j1 = Math.min(h - 1, Math.floor((b1 - y0) / c));
      for (let j = Math.max(0, Math.floor((b0 - y0) / c)); j <= j1; j++) for (let i = i0; i <= i1; i++) if (first[j * w + i] >= 0) fn(first[j * w + i], x0 + (i + 0.5) * c, y0 + (j + 0.5) * c);
    };
    const put = (k: number, lo: number, hi: number, low: number, v: number) => { for (; k >= 0; k = next[k]) if (v > bar[k] && hi > z[k] + low && lo < z[k] + HEAD) bar[k] = v; };
    for (const l of lines) around(boxOf([l.a, l.b], l.r + LEAN), (k, x, y) => {
      const [d, t] = toLine(x, y, l.a, l.b);
      if (d < l.r + LEAN) put(k, l.lo[0] + (l.lo[1] - l.lo[0]) * t, l.hi[0] + (l.hi[1] - l.hi[0]) * t, LOW, d < l.r + LEAST ? NEVER : TIGHT);
    });
    for (const a of areas) {
      const low = a.steps ? STEP_UP + 1 : LOW, r = a.kind === 'hard' && !a.steps ? LEAN : NEAR;
      around(boxOf(a.poly, r), (k, x, y) => {
        const d = inside(x, y, a.poly) ? 0 : edgeOf(x, y, a.poly);
        if (d >= r) return;
        // (Where there is a step one stands on it, not on the floor under it.)
        if (a.steps) put(k, a.lo, a.hi, d ? low : 40, d ? TIGHT : NEVER);
        else if (a.kind === 'hard' || a.kind === 'pane') put(k, a.lo, a.hi, low, d < LEAST ? NEVER : TIGHT);
        else if (d) put(k, a.lo, a.hi, low, TIGHT);
        else for (let q = k; q >= 0; q = next[q]) if (a.hi > z[q] + LOW && a.lo < z[q] + HEAD) bar[q] = Math.max(bar[q], a.kind === 'leaf' || a.hi > z[q] + SEEN ? THROUGH : OVER);
      });
    }
  }

  /** Every square whose middle lies inside the rings (even-odd). */
  private fill(rings: Vec2[][], fn: (i: number) => void) {
    const [, b0, , b1] = boxOf(rings[0]), { c, w } = this;
    for (let j = Math.max(0, Math.ceil((b0 - this.y0) / c - 0.5)); j < this.h; j++) {
      const y = this.y0 + (j + 0.5) * c;
      if (y >= b1) break;
      const xs: number[] = [];
      for (const p of rings) for (let i = 0, q = p.length - 1; i < p.length; q = i++) { const a = p[i], b = p[q]; if (a.y > y !== b.y > y) xs.push(((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x); }
      xs.sort((a, b) => a - b);
      for (let s = 0; s + 1 < xs.length; s += 2) for (let i = Math.max(0, Math.ceil((xs[s] - this.x0) / c - 0.5)); i < w && this.x0 + (i + 0.5) * c < xs[s + 1]; i++) fn(j * w + i);
    }
  }

  /** The place beside another one that can be stepped to; −1: none. */
  private beside(k: number, dx: number, dy: number): number {
    const { w, h, z, bar, next, soil } = this, i = this.cell[k], a = (i % w) + dx, b = Math.floor(i / w) + dy;
    if (a < 0 || b < 0 || a >= w || b >= h) return -1;
    let best = -1, m = STEP_UP + 1;
    for (let q = this.first[b * w + a]; q >= 0; q = next[q]) { const d = Math.abs(z[q] - z[k]); if (bar[q] < NEVER && d < m) { m = d; best = q; } }
    if (best >= 0) return best;
    // Between a door and the garden.
    for (let q = this.first[b * w + a]; q >= 0; q = next[q]) if (bar[q] < NEVER && Math.abs(z[q] - z[k]) <= SILL && soil[q] !== soil[k]) return q;
    return -1;
  }

  private pos(k: number): Place { const i = this.cell[k]; return { x: this.x0 + ((i % this.w) + 0.5) * this.c, y: this.y0 + (Math.floor(i / this.w) + 0.5) * this.c, z: this.z[k] }; }

  /** tight: how much farther a place without elbow room counts, mm. */
  private find(x: number, y: number, z: number, reach: number, tight = 60): number {
    const { c } = this, a = Math.floor((x - this.x0) / c), b = Math.floor((y - this.y0) / c), R = Math.ceil(reach / c);
    let best = -1, m = Infinity;
    for (let r = 0; r <= R && r * c <= m; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i += Math.abs(j) === r ? 1 : 2 * r || 1) {
      const p = a + i, q = b + j;
      if (p < 0 || q < 0 || p >= this.w || q >= this.h) continue;
      for (let k = this.first[q * this.w + p]; k >= 0; k = this.next[k]) {
        if (this.bar[k] === NEVER) continue;
        // (Better a little farther than in a corner, and much rather than in a piece of furniture.)
        const d = Math.hypot(i, j) * c + 1.5 * Math.abs(this.z[k] - z) + (3 - Math.min(3, this.room[k])) * 40 + [0, tight, 700, 1200][this.bar[k]];
        if (d < m) { m = d; best = k; }
      }
    }
    return m <= reach + 1500 ? best : -1;
  }
  near(x: number, y: number, z: number, reach: number): Place | null { const k = this.find(x, y, z, reach, 400); return k < 0 ? null : this.pos(k); }
  paved(p: Place): boolean { const k = this.find(p.x, p.y, p.z, 300); return k >= 0 && this.tread[k] === PATH; }

  /** Looks for ways from a place (A* with a goal, else to every place) until `done` says it is enough. */
  private search(s: number, goal: number, done: (k: number, cost: number) => boolean): { cost: Float32Array; back: Int32Array } {
    const { size: n, c, z, bar, room, tread } = this, cost = new Float32Array(n).fill(Infinity), back = new Int32Array(n).fill(-1), shut = new Uint8Array(n), heap = new Heap();
    const E = goal >= 0 ? this.pos(goal) : null, w = this.w;
    const left = (k: number) => { if (!E) return 0; const i = this.cell[k]; return Math.hypot(this.x0 + ((i % w) + 0.5) * c - E.x, this.y0 + (Math.floor(i / w) + 0.5) * c - E.y); };
    cost[s] = 0; heap.push(s, left(s));
    while (heap.size) {
      const k = heap.pop();
      if (shut[k]) continue;
      shut[k] = 1;
      if (done(k, cost[k])) break;
      for (const [dx, dy, l] of WAYS) {
        const q = this.beside(k, dx, dy);
        if (q < 0 || shut[q]) continue;
        const v = cost[k] + l * c * (bar[q] ? COST[bar[q]] : TIDY[room[q]]) * TREAD[tread[q]] + 0.6 * Math.abs(z[q] - z[k]);
        if (v < cost[q]) { cost[q] = v; back[q] = k; heap.push(q, v + left(q)); }
      }
    }
    return { cost, back };
  }
  private trace(back: Int32Array, e: number): Place[] { const way: number[] = []; for (let k = e; k >= 0; k = back[k]) way.push(k); return this.smooth(way.reverse()); }

  /** The shortest comfortable way, drawn tight. */
  route(from: Place, to: Place): Place[] | null {
    const s = this.find(from.x, from.y, from.z, 1500), e = this.find(to.x, to.y, to.z, 1500);
    if (s < 0 || e < 0) return null;
    const { back } = this.search(s, e, (k) => k === e);
    return s === e || back[e] >= 0 ? this.trace(back, e) : null;
  }

  nearest(from: Place, stops: Place[]): { to: number; way: Place[] } | null {
    const at = stops.map((p) => this.find(p.x, p.y, p.z, 1500)), s = this.find(from.x, from.y, from.z, 1500);
    if (s < 0) return null;
    let best = -1, m = Infinity;
    const { back } = this.search(s, -1, (k, cost) => {
      if (cost > m) return true;
      at.forEach((e, i) => { if (e !== k) return; const far = cost + (Math.abs(this.z[k] - this.z[s]) > 1500 ? FLOOR_OFF : 0); if (far < m) { m = far; best = i; } });
      return false;
    });
    return best < 0 ? null : { to: best, way: this.trace(back, at[best]) };
  }

  /** Can one walk straight from one place to another, with as much room on both sides? */
  private straight(a: number, b: number): boolean {
    const { w, c, room, bar, tread } = this, rough = Math.max(PATH, tread[a], tread[b]), A = this.pos(a), B = this.pos(b), m = Math.max(1, Math.ceil((Math.hypot(B.x - A.x, B.y - A.y) / c) * 2)), need = Math.min(3, room[a], room[b]), most = Math.max(bar[a], bar[b]);
    let k = a;
    for (let i = 1; i <= m; i++) {
      const x = A.x + ((B.x - A.x) * i) / m, y = A.y + ((B.y - A.y) * i) / m, at = this.cell[k];
      const to = this.beside(k, Math.floor((x - this.x0) / c) - (at % w), Math.floor((y - this.y0) / c) - Math.floor(at / w));
      if (to < 0 || room[to] < need || bar[to] > most || tread[to] > rough) return false;
      k = to;
    }
    return k === b;
  }

  private smooth(way: number[]): Place[] {
    const out = [way[0]], { z } = this, up = (q: number) => Math.abs(z[way[q]] - z[way[q - 1]]) > 30;
    for (let i = 0; i < way.length - 1; ) {
      let j = i + 1;
      for (let q = Math.min(way.length - 1, i + 80); q > i + 1; q--) if (this.straight(way[i], way[q])) { j = q; break; }
      // (On steps the line keeps the height of every one.)
      for (let q = i + 1; q < j; q++) if (up(q) || up(q + 1)) out.push(way[q]);
      out.push(way[j]); i = j;
    }
    return out.map((k) => this.pos(k));
  }
}

/** Smallest first. */
class Heap {
  private k: number[] = [];
  private v: number[] = [];
  get size() { return this.k.length; }
  push(k: number, v: number) {
    let i = this.k.length;
    this.k.push(k); this.v.push(v);
    while (i) { const p = (i - 1) >> 1; if (this.v[p] <= v) break; this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p; }
    this.k[i] = k; this.v[i] = v;
  }
  pop(): number {
    const out = this.k[0], k = this.k.pop()!, v = this.v.pop()!, n = this.k.length;
    if (n) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && this.v[c + 1] < this.v[c]) c++; if (this.v[c] >= v) break; this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c; }
      this.k[i] = k; this.v[i] = v;
    }
    return out;
  }
}

/** Worlds are kept with their model: another view of the same building, or the next walk, uses the same one. */
const kept = new WeakMap<BuildingModel, WalkWorld>();
export function walkWorld(d: BuildingData, m: BuildingModel): WalkWorld {
  let w = kept.get(m);
  if (!w) { w = new WalkWorld(buildingParts(d, m)); kept.set(m, w); }
  return w;
}

/** The level and the room at a place; no level: outside. */
export function whereAt(m: BuildingModel, p: Place): { levelId: string | null; roomId: string | null } {
  let best: { levelId: string | null; roomId: string | null } = { levelId: null, roomId: null }, high = -Infinity;
  for (const lm of m.levels) {
    const z = lm.level.elevation;
    // (Up a stair one is on the level it starts from until the last steps.)
    if (z > p.z + 700 || z < high || p.z > z + Math.max(3200, lm.level.ceilingHeight + 400)) continue;
    const room = lm.rooms.find((r) => r.net && inside(p.x, p.y, r.net));
    if (!room && !lm.gross.some((g) => inside(p.x, p.y, g)) && !m.solids.some((s) => s.levelId === lm.level.id && s.type === 'slab' && s.prims.some((q) => q.t === 'prism' && inside(p.x, p.y, q.poly)))) continue;
    best = { levelId: lm.level.id, roomId: room?.room.id ?? null }; high = z;
  }
  return best;
}

/** The rooms one can go to, level by level from the lowest, the largest first. */
export const walkRooms = (m: BuildingModel) => [...m.levels].sort((a, b) => a.level.elevation - b.level.elevation).map((lm) => ({ level: lm.level, rooms: lm.rooms.filter((r) => r.net && polyArea(r.net) > 1e6).sort((a, b) => b.area - a.area) })).filter((x) => x.rooms.length);
