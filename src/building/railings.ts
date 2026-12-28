// 6.1: railings: along the sides of a stair and its landing, around the opening it comes up through, on balconies and
// around openings in a floor. Bars, glass, cables, flat rails or a built wall, with or without a handrail.
// A railing stands along a line; its height counts from the front edges of the steps, or from the floor.

import { type Vec2, v2 } from '../geometry/vec';
import { add, closestOnSegment, dist, dot, mul, norm, perpL, segmentQuads, signedArea, sub } from '../site/poly';
import { flat, linAlong } from '../site/prims';
import { richFinish } from '../materials/finish';
import type { BPrim } from './model';
import { buildOf, goingOf, treadOf, type Flight, type StairGeom } from './stairs';
import { BEAM, both, CLEAR, lookOf, noPieces, waistOf, type Edges, type Look, type Pieces, type V3 } from './stairs61';
import type { RailDesign, RailKind, Stair, StairRail } from './types';

/** A wall that can take the place of a railing: its line, its thickness, and how high it reaches (Infinity: to the ceiling). */
export interface NearWall { a: Vec2; b: Vec2; t: number; top: number }

/** A railing as the plans draw it and as one bumps into it: its line, the heights it counts from, its height and thickness. */
export interface RailLine { pts: Vec2[]; z: number[]; h: number; t: number }

/** A short piece of the line of a railing. */
interface Bit {
  a: Vec2; b: Vec2;
  /** At a and at b: the height the railing counts from, what is under it, and how far down glass or a built wall goes. */
  z: Pair; foot: Pair; low: Pair;
  /** The step it stands on: every step gets the same bars. */
  step?: number;
  /** Only the handrail goes on here. */
  bare?: true;
}
type Pair = [number, number];

/** A railing without gaps. */
interface Run {
  bits: Bit[];
  /** Its ends that belong to a corner or meet another railing: a post stands right there. */
  pin: [boolean, boolean];
  /** What holds its glass: a shoe on the floor, a beam, or fittings on the steps, which are to the left or the right of the line. */
  held: 'floor' | 'beam' | 'left' | 'right';
}
type Posts = { p: Vec2; u: Vec2; foot: number; top: number }[];

/** Thickness of what stands on the line, and its distance from the edge of the steps and from the edge of a floor. */
const THICK: Record<RailKind, number> = { bars: 40, cables: 40, slats: 40, glass: 12, wall: 100 };
const EDGE: Record<RailKind, number> = { bars: 40, cables: 40, slats: 40, glass: 9, wall: 50 };
export const FLOOR_EDGE = 50;
/** Bars are closer than this, posts and panes of glass are not longer than these; a post, a bar. */
const GAP = 112, POSTS = 1200, PANE = 1300, POST = 36, BAR = 6;

const metalOf = () => richFinish('steel-black');
/** What a new railing looks like. */
export const newRail = (kind: RailKind = 'bars'): RailDesign => ({ kind, h: 1050, grip: kind === 'wall' ? 'flat' : 'round', gripFin: kind === 'glass' || kind === 'cables' ? metalOf() : richFinish('fw-oak'), metalFin: metalOf(), ...(kind === 'wall' ? { wallFin: richFinish('plaster', '#f1eee8') } : {}) });
export const newStairRail = (kind: RailKind = 'bars'): StairRail => ({ ...newRail(kind), sides: 'auto', top: true });

// ---------------------------------------------------------------- things along a line

const up = (p: Vec2, z: number): V3 => [p.x, p.y, z];
const size = (b: Bit) => dist(b.a, b.b), dirOf = (b: Bit) => norm(sub(b.b, b.a)), rise = (b: Bit, k: 'z' | 'low') => (b[k][1] - b[k][0]) / Math.max(1e-6, size(b));

/** Outlines at the points of a line. sec: to its left and up; round: square to its slope, not upright. */
function rings(pts: V3[], sec: (i: number) => [number, number][], round = false): V3[][] {
  const P = pts.map((p) => v2(p[0], p[1])), way = P.slice(1).map((p, i) => norm(sub(p, P[i]))), steep = pts.slice(1).map((p, i) => Math.hypot(1, (p[2] - pts[i][2]) / Math.max(1, dist(P[i], P[i + 1]))));
  return pts.map((p, i) => {
    const a = way[i - 1], b = way[i], s = a && b ? add(a, b) : (b ?? a), n = perpL(Math.hypot(s.x, s.y) > 1e-6 ? norm(s) : (b ?? a)), k = 1 / Math.max(0.35, dot(n, perpL(b ?? a)));
    const f = round ? ((steep[i - 1] ?? steep[i]) + (steep[i] ?? steep[i - 1])) / 2 : 1;
    return sec(i).map(([u, h]) => [p[0] + n.x * u * k, p[1] + n.y * u * k, p[2] + h * f]);
  });
}
const circle = (r: number, n: number): [number, number][] => Array.from({ length: n }, (_, i) => [r * Math.cos(((i + 0.5) / n) * 2 * Math.PI), r * Math.sin(((i + 0.5) / n) * 2 * Math.PI)]);
const bar = (w: number, h: number): [number, number][] => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];

/** Upright walls along a line, mitred at its corners. */
const upright = (P: Vec2[], w: number, lo: (i: number) => Pair, hi: (i: number) => Pair, look: Look, smooth: boolean): BPrim[] =>
  segmentQuads(P, w).map((q, i) => ({ t: 'prism', poly: q.quad, z0: linAlong(q.a, q.b, ...lo(i)), z1: linAlong(q.a, q.b, ...hi(i)), ...look, ...(smooth ? { smooth } : {}) }));

/** Bits in one straight line become one. */
function legsOf(bits: Bit[]): Bit[] {
  const out: Bit[] = [];
  for (const b of bits) {
    const l = out[out.length - 1];
    if (l && !!l.bare === !!b.bare && dot(dirOf(l), dirOf(b)) > 0.99999 && (['z', 'low'] as const).every((k) => Math.abs(l[k][1] - b[k][0]) < 0.5 && Math.abs(rise(l, k) - rise(b, k)) < 1e-3)) { l.b = b.b; l.z = [l.z[0], b.z[1]]; l.low = [l.low[0], b.low[1]]; l.foot = [l.foot[0], b.foot[1]]; } else out.push({ ...b });
  }
  return out;
}
const mix = (b: Bit, k: number): Bit => { const m = ([x, y]: Pair): Pair => { const v = x + (y - x) * k; return [v, v]; }, p = v2(b.a.x + (b.b.x - b.a.x) * k, b.a.y + (b.b.y - b.a.y) * k); return { ...b, a: p, b: p, z: m(b.z), foot: m(b.foot), low: m(b.low) }; };
/** The part of a bit between two places along it (0 to 1). */
function partOf(b: Bit, k0: number, k1: number): Bit {
  const p = mix(b, k0), q = mix(b, k1);
  return { ...b, a: p.a, b: q.a, z: [p.z[0], q.z[0]], foot: [p.foot[0], q.foot[0]], low: [p.low[0], q.low[0]] };
}
/** Lower edges stop at the ground. */
function aboveGround(b: Bit, ground: number): Bit[] {
  const [x, y] = b.low.map((v) => v - ground), cut = x * y < 0 ? x / (x - y) : 0;
  const clamp = (q: Bit): Bit => ({ ...q, low: [Math.max(q.low[0], ground), Math.max(q.low[1], ground)] });
  return cut > 1e-3 && cut < 0.999 ? [clamp(partOf(b, 0, cut)), clamp(partOf(b, cut, 1))] : [clamp(b)];
}
/** The part of a line of bits between two distances along it. */
function between(bits: Bit[], s0: number, s1: number): Bit[] {
  const out: Bit[] = [];
  let at = 0;
  for (const b of bits) { const l = size(b), a = Math.max(0, (s0 - at) / l), e = Math.min(1, (s1 - at) / l); if (e - a > 1e-4) out.push(partOf(b, a, e)); at += l; }
  return out;
}
const total = (bits: Bit[]) => bits.reduce((s, b) => s + size(b), 0);
const pointsOf = (bits: Bit[]) => [bits[0].a, ...bits.map((b) => b.b)];

// ---------------------------------------------------------------- one railing

function railing(run: Run, R: RailDesign, ground: number, o: Pieces, posts: Posts) {
  const { bits, pin } = run, L = total(bits);
  if (L < 1) return;
  const { kind } = R, glass = kind === 'glass', wall = kind === 'wall', framed = !glass && !wall;
  const metal = lookOf(R.metalFin ?? metalOf(), 'frame'), wood = lookOf(R.gripFin ?? R.metalFin ?? metalOf(), 'frame');
  const grip = framed && R.grip === 'none' ? 'bar' : R.grip, gh = { round: 42, flat: 30, bar: 10, none: 0 }[grip];
  const from: number[] = [], legs = legsOf(bits), curved = legs.some((b, i) => { const c = i ? dot(dirOf(b), dirOf(legs[i - 1])) : 1; return c < 0.99999 && c > 0.94; });
  bits.reduce((s, b, i) => { from[i] = s; return s + size(b); }, 0);
  const at = (s: number) => { let i = bits.length - 1; while (i > 0 && from[i] > s) i--; return { ...mix(bits[i], Math.max(0, Math.min(1, (s - from[i]) / size(bits[i])))), i }; };

  /** A bar with one section along the railing, dz over the line it counts from. */
  const along = (ls: Bit[], dz: number, sec: [number, number][], w: number, h: number, look: Look, round = false) => {
    o.lofts.push({ rings: rings([up(ls[0].a, ls[0].z[0] + dz), ...ls.map((l) => up(l.b, l.z[1] + dz))], () => sec, round), ...look });
    o.prims.push(...upright(pointsOf(ls), w, (i) => [ls[i].z[0] + dz - h / 2, ls[i].z[1] + dz - h / 2], (i) => [ls[i].z[0] + dz + h / 2, ls[i].z[1] + dz + h / 2], look, curved));
  };
  if (grip === 'round') along(legs, R.h - 21, circle(21, 12), 42, 42, wood, true);
  if (grip === 'flat') along(legs, R.h - 15, bar(wall ? 140 : 64, 30), wall ? 140 : 64, 30, wood);
  if (grip === 'bar') along(legs, R.h - 5, bar(40, 10), 40, 10, metal);

  // Corners.
  const turns: number[] = [];
  legs.reduce((s, b, i) => { if (i && dot(dirOf(b), dirOf(legs[i - 1])) < 0.94) turns.push(s); return s + size(b); }, 0);
  const isTurn = (s: number) => turns.some((t) => Math.abs(t - s) < 1);
  /** The under side of the handrail, a little lower where it slopes. */
  const under = (s: number) => { const q = at(s); return q.z[0] + R.h - (grip === 'round' ? 21 : gh) - Math.abs(rise(bits[q.i], 'z')) * (POST / 2); };
  const stood: number[] = [];
  if (framed) {
    const pad = Math.min(45, L / 4), stops = [pin[0] ? 0 : pad, ...turns, pin[1] ? L : L - pad];
    stops.slice(1).forEach((end, j) => {
      const start = stops[j], n = Math.max(1, Math.ceil((end - start) / POSTS));
      for (let k = j ? 1 : 0; k <= n; k++) {
        let s = start + ((end - start) * k) / n;
        const q = at(s), fixed = isTurn(s) || (pin[0] && s < 1) || (pin[1] && s > L - 1);
        // On a stair they stand in the middle of a step.
        if (q.step !== undefined && !fixed) { const own = bits.flatMap((b, i) => (b.step === q.step ? [from[i], from[i] + size(b)] : [])); s = (Math.min(...own) + Math.max(...own)) / 2; }
        if (stood.some((t) => Math.abs(t - s) < 1)) continue;
        stood.push(s);
        const p = at(s), had = posts.find((x) => dist(x.p, p.a) < POST), top = under(s);
        if (had) { had.top = Math.max(had.top, top); had.foot = Math.min(had.foot, p.foot[0]); } else posts.push({ p: p.a, u: dirOf(bits[p.i]), foot: p.foot[0], top });
      }
    });
    stood.sort((a, b) => a - b);
  }

  // What belongs together: a step, or what is level between two corners.
  const cells: { s0: number; s1: number; step: boolean }[] = [];
  bits.forEach((b, i) => {
    if (b.bare) return;
    const q = bits[i - 1], c = cells[cells.length - 1], end = from[i] + size(b);
    if (c && q && !q.bare && q.step === b.step && !isTurn(from[i])) c.s1 = end; else cells.push({ s0: from[i], s1: end, step: b.step !== undefined });
  });

  if (kind === 'bars') {
    const stand = (s: number) => { const q = at(s); if (!stood.some((t) => Math.abs(t - s) < POST / 2 + BAR + 6)) both(o, { t: 'cyl', c: q.a, r: BAR, z0: q.foot[0], z1: under(s) + 4, ...metal }); };
    for (const { s0, s1, step } of cells) {
      if (step) { const m = Math.max(1, Math.ceil((s1 - s0) / GAP)); for (let j = 0; j < m; j++) stand(s0 + ((s1 - s0) * (j + 0.5)) / m); continue; }
      const ends = [s0, ...stood.filter((s) => s > s0 + 1 && s < s1 - 1), s1];
      ends.slice(1).forEach((e, k) => { const m = Math.ceil((e - ends[k]) / GAP); for (let j = 1; j < m; j++) stand(ends[k] + ((e - ends[k]) * j) / m); });
    }
  }

  // Parts between the pieces that only carry the handrail; glass and built walls also end at corners and where the slope changes, but follow a curve.
  const parts: Bit[][] = [];
  const cut = legs.flatMap((l) => (glass || wall ? aboveGround(l, ground) : [l]));
  cut.forEach((b, i) => {
    const q = cut[i - 1], last = parts[parts.length - 1], c = q ? dot(dirOf(b), dirOf(q)) : 0;
    if (b.bare) return;
    const on = last && last[last.length - 1] === q && (glass ? c > 0.94 && Math.abs(q.low[1] - b.low[0]) < 1 && (c < 0.99999 || Math.abs(rise(q, 'z') - rise(b, 'z')) < 1e-3) : true);
    if (on) last.push(b); else parts.push([b]);
  });
  if (kind === 'cables' || kind === 'slats') {
    const cab = kind === 'cables', lo = cab ? 90 : 110, hi = R.h - gh - (cab ? 70 : 90), n = Math.max(1, Math.round((hi - lo) / (cab ? 100 : 125)));
    for (const ls of parts) for (let j = 0; j <= n; j++) { const dz = lo + ((hi - lo) * j) / n; if (cab) along(ls, dz, circle(3, 6), 6, 6, metal, true); else along(ls, dz, bar(10, 40), 10, 40, metal); }
  }
  if (wall) for (const ls of parts) both(o, ...upright(pointsOf(ls), THICK.wall, (i) => ls[i].low, (i) => [ls[i].z[0] + R.h - (grip === 'round' ? 100 : gh), ls[i].z[1] + R.h - (grip === 'round' ? 100 : gh)], lookOf(R.wallFin ?? richFinish('plaster', '#f1eee8'), 'stair'), curved));
  if (wall && grip === 'round') for (let k = 0, n = Math.max(1, Math.round(L / 900)); k <= n; k++) { const s = 60 + ((L - 120) * k) / n, q = at(s); both(o, { t: 'cyl', c: q.a, r: 8, z0: q.z[0] + R.h - 120, z1: under(s), ...metal }); }
  if (glass) for (const ls of parts) {
    const T = total(ls), n = Math.ceil((T - 1) / PANE), look: Look = { color: R.tint ?? '#cfe3e8', role: 'railing' }, floor = run.held === 'floor', hi = R.h - (gh ? gh - 8 : 0);
    for (let j = 0; j < n; j++) {
      const q = between(ls, (T * j) / n + (T > 60 ? 6 : 0), (T * (j + 1)) / n - (T > 60 ? 6 : 0));
      if (!q.length) continue;
      const P = pointsOf(q), low = [q[0].low[0], ...q.map((b) => b.low[1])], ref = [q[0].z[0], ...q.map((b) => b.z[1])], w = THICK.glass / 2;
      o.lofts.push({ rings: rings(P.map((p) => up(p, 0)), (i) => [[-w, low[i]], [w, low[i]], [w, ref[i] + hi], [-w, ref[i] + hi]]), ...look });
      o.prims.push(...upright(P, THICK.glass, (i) => q[i].low, (i) => [q[i].z[0] + hi, q[i].z[1] + hi], look, curved));
    }
    if (floor) both(o, ...upright(pointsOf(ls), 50, (i) => ls[i].foot, (i) => [ls[i].foot[0] + 80, ls[i].foot[1] + 80], metal, curved));
  }
  if (glass && (run.held === 'left' || run.held === 'right')) for (const { s0, s1, step } of cells) {
    for (let k = 0, n = step ? 1 : Math.max(1, Math.round((s1 - s0) / 600)); k < n; k++) {
      const q = at(s0 + ((s1 - s0) * (k + 0.5)) / n), side = mul(perpL(dirOf(bits[q.i])), run.held === 'left' ? 1 : -1), z = q.foot[0] - 60;
      o.lofts.push({ rings: rings([up(add(q.a, mul(side, CLEAR.glass - EDGE.glass)), z), up(add(q.a, mul(side, -THICK.glass / 2 - 4)), z)], () => circle(20, 10)), ...metal });
    }
  }
}

/** The posts, once all railings that share them are known. */
function putPosts(posts: Posts, R: RailDesign, o: Pieces) {
  const metal = lookOf(R.metalFin ?? metalOf(), 'frame'), h = POST / 2;
  for (const { p, u, foot, top } of posts) {
    const n = perpL(u), at = (a: number, b: number) => v2(p.x + u.x * a + n.x * b, p.y + u.y * a + n.y * b);
    both(o, { t: 'prism', poly: [at(-h, -h), at(h, -h), at(h, h), at(-h, h)], z0: flat(foot), z1: flat(top), ...metal });
  }
}

const lineOf = (r: Run, R: RailDesign): RailLine => { const l = legsOf(r.bits); return { pts: pointsOf(l), z: [l[0].z[0], ...l.map((b) => b.z[1])], h: R.h, t: THICK[R.kind] }; };

// ---------------------------------------------------------------- where railings are needed

/** Is there a wall beside this place, instead of a railing? */
const walled = (walls: NearWall[], p: Vec2, z: number, reach = 120) => walls.some((w) => w.top > z + 500 && closestOnSegment(p, w.a, w.b).d <= w.t / 2 + reach);

/** The free parts of a closed outline, moved to its outside by off (inside when negative). free: does the edge need a railing here? out: the way to the outside. */
function edgeLines(outline: Vec2[], off: number, free: (p: Vec2, out: Vec2) => boolean): Vec2[][] {
  const ring = signedArea(outline) < 0 ? outline.slice().reverse() : outline, n = ring.length, way = ring.map((p, i) => norm(sub(ring[(i + 1) % n], p))), out = way.map((d) => v2(d.y, -d.x));
  const corner = ring.map((p, i) => { const a = out[(i + n - 1) % n], b = out[i], m = norm(add(a, b)); return add(p, mul(m, off / Math.max(0.3, dot(m, b)))); });
  const spans = ring.map((p, i) => {
    const l = dist(p, ring[(i + 1) % n]), m = Math.max(1, Math.ceil(l / 100)), list: [number, number][] = [];
    for (let j = 0; j < m; j++) if (free(add(p, mul(way[i], (l * (j + 0.5)) / m)), out[i])) { const q = list[list.length - 1]; if (q && q[1] === j / m) q[1] = (j + 1) / m; else list.push([j / m, (j + 1) / m]); }
    return list;
  });
  const whole = (i: number) => spans[i].length === 1 && spans[i][0][0] === 0 && spans[i][0][1] === 1;
  if (ring.every((_, i) => whole(i))) return [[...corner, corner[0]]];
  // Start after a gap, so that no line is broken where the outline begins.
  const first = ring.findIndex((_, i) => { const q = spans[i][spans[i].length - 1]; return !q || q[1] < 1; }), lines: Vec2[][] = [];
  let open: Vec2[] | null = null;
  for (let k = 1; k <= n; k++) {
    const i = (first + k) % n, a = ring[i], l = dist(a, ring[(i + 1) % n]), side = mul(out[i], off);
    for (const [u0, u1] of spans[i]) {
      if (!(open && u0 === 0)) { open = [add(add(a, mul(way[i], l * u0)), side)]; lines.push(open); }
      const next = spans[(i + 1) % n][0];
      open.push(u1 === 1 && next?.[0] === 0 ? corner[(i + 1) % n] : add(add(a, mul(way[i], l * u1)), side));
      if (u1 < 1 || next?.[0] !== 0) open = null;
    }
    if (!spans[i].length) open = null;
  }
  return lines;
}

/** A line of a railing on a floor. */
const onFloor = (pts: Vec2[], z: number, kind: RailKind): Bit[] => pts.slice(1).flatMap((p, i) => (dist(p, pts[i]) < 1 ? [] : [{ a: pts[i], b: p, z: [z, z] as Pair, foot: [z, z] as Pair, low: (kind === 'glass' ? [z + 15, z + 15] : [z, z]) as Pair }]));

/** Railings along the edges of a floor: of a balcony (inside its edge), or around an opening (outside its edge). */
export function floorRails(outline: Vec2[], hole: boolean, z: number, R: RailDesign, walls: NearWall[], floor?: (p: Vec2) => boolean): { o: Pieces; lines: RailLine[] } {
  const o = noPieces(), posts: Posts = [], lines: RailLine[] = [];
  const free = (p: Vec2, out: Vec2) => !walled(walls, p, z, 60) && (!floor || floor(add(p, mul(out, 120))) === hole);
  for (const pts of edgeLines(outline, hole ? FLOOR_EDGE : -FLOOR_EDGE, free)) {
    const run: Run = { bits: onFloor(pts, z, R.kind), pin: dist(pts[0], pts[pts.length - 1]) < 1 ? [true, true] : [false, false], held: 'floor' };
    if (total(run.bits) < 200) continue;
    railing(run, R, z, o, posts);
    lines.push(lineOf(run, R));
  }
  putPosts(posts, R, o);
  return { o, lines };
}

/** What stands around a stair. upper: the level it leads to; floor: has that level a floor here? */
export interface StairPlace {
  z: number; walls: NearWall[];
  /** starts: the first edges of stairs that go on from there. */
  upper: { z: number; slab: number; walls: NearWall[]; floor(p: Vec2): boolean; starts: [Vec2, Vec2][] } | null;
}
export interface StairRails { edges: Edges; own: Pieces; above: Pieces; lines: RailLine[]; linesAbove: RailLine[] }

/** The railings of a stair: on its sides, and around the opening above it. */
export function stairRails(s: Stair, g: StairGeom, at: StairPlace): StairRails {
  const own = noPieces(), above = noPieces(), R = s.rail, held = (p: Vec2) => walled(at.walls, p, at.z, 150);
  const none: StairRails = { edges: { step: () => [0, 0], land: { x1: 0, y0: 0, y1: 0 }, held }, own, above, lines: [], linesAbove: [] };
  if (!R || !g.flights.length) return none;
  const { kind } = R, build = buildOf(s), beam = build === 'sides', w = s.width, r = g.riser, th = treadOf(s), e = beam ? Math.max(25, kind === 'wall' ? 50 : 0) : EDGE[kind], waist = build === 'solid' ? waistOf(g, goingOf(s)) : build ? th + BEAM.under : 180, L = g.landing;
  const glass = kind === 'glass', aside = glass && !beam;
  /** How far down glass and built walls go, from the line of the inner corners of the steps; on a landing, from its floor. */
  const drop = glass ? Math.max(110, th + 30) : waist, dropL = glass ? 200 : waist;

  const flight = (f: Flight, n: number, v: number): Bit[] => Array.from({ length: f.k * f.parts }, (_, j) => {
    const i = Math.floor(j / f.parts), ts = [j / f.parts, (j + 1) / f.parts], base = at.z + f.z, ref = ts.map((t) => base + (t + 1) * r) as Pair, top = base + (i + 1) * r;
    return { a: f.at(ts[0], v), b: f.at(ts[1], v), z: ref, foot: beam ? (ref.map((z) => z + BEAM.over) as Pair) : [top, top], low: ts.map((t, k) => (glass && beam ? ref[k] + BEAM.over + 5 : base + t * r - drop)) as Pair, step: n * 1000 + i };
  });
  const zl = at.z + (L?.z ?? 0);
  /** On the landing, along a line; toward its end the railing already rises to the next flight. */
  const onLanding = (pts: Vec2[], up = 0): Bit[] => {
    const all = pts.slice(1).reduce((a, p, i) => a + dist(p, pts[i]), 0), last = dist(pts[pts.length - 1], pts[pts.length - 2]), start = up ? Math.max(all - last, all - goingOf(s)) : all, out: Bit[] = [], y = (d: number) => zl + (d <= start ? 0 : (up * (d - start)) / Math.max(1, all - start));
    let d = 0;
    pts.slice(1).forEach((q, i) => {
      const p = pts[i], l = dist(p, q);
      if (l < 0.5) return;
      const cuts = [0, l];
      for (let x = 250; x < l - 100; x += 250) cuts.push(x);
      if (start > d + 1 && start < d + l - 1) cuts.push(start - d);
      cuts.sort((a, b) => a - b);
      cuts.slice(1).forEach((c, k) => { const P = (x: number) => add(p, mul(sub(q, p), x / l)), foot = zl + (beam ? BEAM.over : 0), low = glass && beam ? foot + 5 : zl - dropL; if (c - cuts[k] > 0.5) out.push({ a: P(cuts[k]), b: P(c), z: [y(d + cuts[k]), y(d + c)], foot: [foot, foot], low: [low, low] }); });
      d += l;
    });
    return out;
  };

  interface Side { bits: Bit[]; pin: [boolean, boolean] }
  const inner = (left: boolean) => left === (s.turn === 'left'), [f1, f2] = g.flights;
  const linesOf = (left: boolean): Side[] => {
    const v = (left ? 1 : -1) * (w / 2 - e);
    if (s.form === 'spiral' && inner(left)) return [];
    if (!L || !f2) return [{ bits: flight(f1, 0, v), pin: [false, false] }];
    const A = flight(f1, 0, v), B = flight(f2, 1, v), U = s.shape === 'U';
    if (!inner(left)) {
      const y0 = L.y0 + e, x1 = L.x1 - e;
      return [{ bits: [...A, ...onLanding([L.W(L.x0, y0), L.W(x1, y0), ...(U ? [L.W(x1, L.y1 - e), L.W(L.x0, L.y1 - e)] : [L.W(x1, L.y1)])], r), ...B], pin: [false, false] }];
    }
    // The inner side has a corner where both flights meet the landing: each flight brings its own railing there.
    const ya = w / 2 - e, yb = U ? L.y1 - w + e : 0, q = U && aside ? -e : e, start = (b: Vec2): Bit => ({ ...onLanding([b, B[0].a])[0], z: [zl + r * (1 - q / goingOf(s)), zl + r] });
    if (U) {
      const c1 = L.W(L.x0 + q, ya), c2 = L.W(L.x0 + q, yb);
      if (q < 0) { const k = -q / goingOf(s); A[A.length - 1] = partOf(A[A.length - 1], 0, 1 - k); B[0] = partOf(B[0], k, 1); return [{ bits: [...A, ...onLanding([c1, c2])], pin: [false, true] }, { bits: B, pin: [true, false] }]; }
      return [{ bits: [...A, ...onLanding([L.W(L.x0, ya), c1, c2])], pin: [false, true] }, { bits: [start(c2), ...B], pin: [true, false] }];
    }
    if (glass) return [{ bits: A, pin: [false, false] }, { bits: B, pin: [false, false] }];
    const c = L.W(L.x0 + e, ya);
    return [{ bits: [...A, ...onLanding([L.W(L.x0, ya), kind === 'wall' ? L.W(L.x0 + 2 * e, ya) : c])], pin: [false, true] }, { bits: kind === 'wall' ? B : [start(c), ...B], pin: [true, false] }];
  };

  const posts: Posts = [], lines: RailLine[] = [], last = g.flights[g.flights.length - 1];
  const stands = (left: boolean) => (b: Bit) => {
    if (R.sides === 'none' || (R.sides === 'left' && !left) || (R.sides === 'right' && left)) return false;
    if (R.sides !== 'auto') return true;
    const m = mix(b, 0.5).a, side = mul(perpL(dirOf(b)), left ? e : -e);
    return !walled(at.walls, add(m, side), b.foot[0]);
  };
  const taken = new Set<string>(), sideRuns: { run: Run; left: boolean; last: boolean }[] = [];
  for (const left of [true, false]) for (const { bits, pin } of linesOf(left)) {
    const yes = stands(left), flags = bits.map(yes);
    // Short pieces are not worth a railing, and short gaps are closed.
    for (let i = 0; i < bits.length;) { let j = i; while (j < bits.length && flags[j] === flags[i]) j++; if (total(bits.slice(i, j)) < (flags[i] ? 250 : 120) && !(i === 0 && j === bits.length)) for (let k = i; k < j; k++) flags[k] = !flags[k]; i = j; }
    for (let i = 0; i < bits.length;) {
      let j = i;
      while (j < bits.length && flags[j] === flags[i]) j++;
      const part = bits.slice(i, j), ends: [boolean, boolean] = [i === 0 && pin[0], j === bits.length && pin[1]];
      if (flags[i]) {
        sideRuns.push({ run: { bits: part, pin: ends, held: beam ? 'beam' : left ? 'right' : 'left' }, left, last: part[part.length - 1].step === (g.flights.length - 1) * 1000 + last.k - 1 && j === bits.length });
        for (const b of part) {
          if (b.step !== undefined) taken.add(`${b.step}${left ? 'L' : 'R'}`);
          else if (L && !inner(left)) { const d = dirOf(b), X = norm(sub(L.W(1, 0), L.W(0, 0))); taken.add(Math.abs(dot(d, X)) < 0.7 ? 'x1' : dot(d, X) > 0 ? 'y0' : 'y1'); }
        }
      } else if (R.wall && R.sides === 'auto') gripOnWall(part, R, left, own);
      i = j;
    }
  }

  if (R.top && at.upper && s.cutUpper) aroundOpening(s, g, at.upper, R, e, sideRuns, above, none.linesAbove);
  for (const { run } of sideRuns) { railing(run, R, at.z, own, posts); lines.push(lineOf(run, R)); }
  putPosts(posts, R, own);
  const c = beam ? 0 : CLEAR[kind], took = (k: string) => (taken.has(k) ? c : 0);
  return { edges: { step: (n, i) => [took(`${n * 1000 + i}R`), took(`${n * 1000 + i}L`)], land: { x1: took('x1'), y0: took('y0'), y1: took('y1') }, held }, own, above, lines, linesAbove: none.linesAbove };
}

/** A handrail on the wall beside the steps. */
function gripOnWall(bits: Bit[], R: StairRail, left: boolean, o: Pieces) {
  const T = total(bits);
  if (T < 600) return;
  const legs = legsOf(bits), look = lookOf(R.gripFin ?? metalOf(), 'frame'), metal = lookOf(R.metalFin ?? metalOf(), 'frame'), h = Math.min(R.h, 900) - 21;
  const pts = [up(legs[0].a, legs[0].z[0] + h), ...legs.map((l) => up(l.b, l.z[1] + h))];
  o.lofts.push({ rings: rings(pts, () => circle(21, 12), true), ...look });
  o.prims.push(...upright(pointsOf(legs), 42, (i) => [legs[i].z[0] + h - 21, legs[i].z[1] + h - 21], (i) => [legs[i].z[0] + h + 21, legs[i].z[1] + h + 21], look, legs.length > 6));
  for (let k = 0, n = Math.max(1, Math.round(T / 900)); k <= n; k++) {
    const q = between(bits, 100 + ((T - 200) * k) / n - 1, 100 + ((T - 200) * k) / n + 1)[0];
    if (!q) continue;
    const out = mul(perpL(dirOf(q)), left ? 1 : -1), z = q.z[0] + h - 55;
    o.lofts.push({ rings: rings([up(q.a, z), up(add(q.a, mul(out, 165)), z)], () => circle(6, 6)), ...metal });
    both(o, { t: 'cyl', c: q.a, r: 6, z0: z - 6, z1: z + 40, ...metal });
  }
}

/** The railing on the floor above, around the opening: it leaves free where one steps onto that floor, and joins the railings that come up with the stair. */
function aroundOpening(s: Stair, g: StairGeom, upper: NonNullable<StairPlace['upper']>, R: StairRail, e: number, sides: { run: Run; left: boolean; last: boolean }[], o: Pieces, lines: RailLine[]) {
  const { z } = upper, { kind } = R, posts: Posts = [], off = FLOOR_EDGE, last = g.flights[g.flights.length - 1], k = last.k, w = s.width, onto = (p: Vec2) => g.arrive.slice(1).some((q, i) => closestOnSegment(p, g.arrive[i], q).d < 15);
  const goesOn = (p: Vec2) => upper.starts.some(([a, b]) => { const u = norm(sub(b, a)); return closestOnSegment(p, add(a, mul(u, 60)), sub(b, mul(u, 60))).d < 90; });
  const free = (p: Vec2, out: Vec2) => !onto(p) && !goesOn(p) && !walled(upper.walls, p, z) && upper.floor(add(p, mul(out, 120)));
  /** Short pieces around the corner: glass ends before them, the handrail goes on. */
  const bare = (b: Bit): Bit => (kind === 'glass' ? { ...b, bare: true } : b);
  for (const chain of edgeLines(g.hole ?? g.outline, off, free)) {
    let pts = chain, hooks: [number, number] = [0, 0];
    const pin: [boolean, boolean] = [false, false], closed = dist(chain[0], chain[chain.length - 1]) < 1;
    if (closed) pin[0] = pin[1] = true;
    else for (const end of [0, 1] as const) {
      const E = end ? pts[pts.length - 1] : pts[0], add2 = (more: Vec2[]) => { pts = end ? [...pts.slice(0, -1), ...more] : [...more.slice().reverse(), ...pts.slice(1)]; pin[end] = true; hooks = end ? [hooks[0], more.length - 1] : [more.length - 1, hooks[1]]; };
      if (g.plate) {
        // Round openings: the railing of the stair arrives on one side of the platform; on its other side a railing closes it.
        const out = s.turn === 'left' ? -1 : 1, far = out * (dist(g.arrive[0], g.centre!) - dist(last.at(0, 0), g.centre!) + off), t1 = k + (g.arrive.length > 1 ? angle(g.centre!, g.arrive[0], g.arrive[g.arrive.length - 1]) / angle(g.centre!, last.at(0, 0), last.at(1, 0)) : 0);
        if (dist(E, last.at(k, far)) < 250) add2([last.at(k, far), last.at(k, out * (w / 2 - e))]);
        else if (dist(E, last.at(t1, far)) < 250) {
          if (goesOn(last.at(t1, 0))) continue;
          const t = (v: number) => t1 - e / last.deep(v), vi = -out * (w / 2 - e), ends = s.form === 'spiral' ? [last.at(t(-out * (w / 2 - 25)), -out * (w / 2 - 25))] : [last.at(t(vi), vi), ...Array.from({ length: 6 }, (_, i) => last.at(t(vi) + ((k - t(vi)) * (i + 1)) / 6, vi))];
          add2([last.at(t(far), far), ...ends]);
          hooks = end ? [hooks[0], 0] : [0, hooks[1]];
        }
      } else for (const left of [true, false]) {
        const sg = left ? 1 : -1, mine = sides.find((q) => q.left === left && q.last), d = off / last.deep(0);
        if (!mine || dist(E, last.at(k, sg * (w / 2 + off))) > 60) continue;
        const J = last.at(k + d, sg * (w / 2 - e));
        add2([last.at(k + d, sg * (w / 2 + off)), J]);
        const from = mine.run.bits[mine.run.bits.length - 1];
        mine.run.bits.push(...onFloor([from.b, J], z, kind).map(bare));
        mine.run.pin[1] = true;
      }
    }
    const bits = onFloor(pts, z, kind);
    if (total(bits) < 200) continue;
    const run: Run = { bits: bits.map((b, i) => (i < hooks[0] || i >= bits.length - hooks[1] ? bare(b) : b)), pin, held: 'floor' };
    railing(run, R, z, o, posts);
    lines.push(lineOf(run, R));
  }
  putPosts(posts, R, o);
}
/** The angle at c between two places, radians. */
const angle = (c: Vec2, a: Vec2, b: Vec2) => { const u = norm(sub(a, c)), v = norm(sub(b, c)); return Math.acos(Math.max(-1, Math.min(1, dot(u, v)))); };
