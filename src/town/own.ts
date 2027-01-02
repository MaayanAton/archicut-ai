// 6.1: a garden for the project's own plot, laid around a house of any shape: a path from the street to the door that
// goes around whatever stands in its way, a place for a car, an edge along the street with a gate, lawn, beds along the
// walls, a terrace at the glass doors, trees and garden lamps. Ordinary elements of a site again, and the same numbers
// give the same garden. What the owner put outside (a pool, a terrace, trees) stays free.

import { type Vec2, v2 } from '../geometry/vec';
import { closestOnSegment, pointInPoly, signedArea } from '../site/poly';
import { lib } from '../site/library';
import { elementOutline } from '../site/outline';
import type { SiteElement } from '../site/types';
import { dice } from '../site/urban';
import { type Corner, GARDEN_LOOKS, type GardenLook, type Look, LOOKS, petals, SMALLER } from './ownStyles';
import { earth, type Edge, made, park, type Rect, streetEdge, TASTE, type Taste, type XY, Yard } from './plots';

/** The plot of a project in the frame of its street: the middle of its edge there, and its size. */
export interface OwnPlot {
  o: Vec2; rot: number; w: number; d: number; lot: Vec2[];
  /** Width of the sidewalk in front of it; 0: there is no street. */
  walk: number;
  /** Edges with a neighbour behind them who has a wall or a hedge there already; and those that stay open to the view. */
  shared: Side[]; open: Side[];
}
export type Side = 'left' | 'right' | 'back' | 'front';
export interface Way { c: Vec2; /** Out of the house. */ out: Vec2; w: number }
export interface OwnHouse {
  /** The outlines of the house on the ground. */
  walls: Vec2[][];
  /** Everything else that stands there: terraces, pools, stairs, garden furniture, trees. */
  things: Vec2[][];
  /** Those of them that one walks on: a deck, a paved yard. */
  floors?: Vec2[][];
  /** The crowns of the trees that stand there. */
  crowns?: { c: Vec2; r: number }[];
  /** The way in, and the other doors to the garden. */
  door: Way | null; glass: Way[];
}

const CELL = 400;
/** A path keeps so far from walls and things (its middle line). */
const CLEAR = 900;

/** The plot as squares: how far each is from the house and from what stands there, and whether it belongs to the plot. */
class Ground {
  readonly nx: number; readonly ny: number; readonly x0: number;
  readonly far: Float32Array; readonly inside: Uint8Array;
  private readonly things: XY[][]; private readonly lot: XY[];
  constructor(w: number, d: number, things: XY[][], lot: XY[]) {
    this.nx = Math.max(1, Math.ceil(w / CELL)); this.ny = Math.max(1, Math.ceil(d / CELL)); this.x0 = -w / 2; this.things = things; this.lot = lot;
    this.far = new Float32Array(this.nx * this.ny); this.inside = new Uint8Array(this.nx * this.ny);
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) { const [x, y] = this.mid(i, j), k = j * this.nx + i; this.far[k] = this.room(x, y); this.inside[k] = this.within(x, y) ? 1 : 0; }
  }
  mid(i: number, j: number): XY { return [this.x0 + (i + 0.5) * CELL, (j + 0.5) * CELL]; }
  cell(x: number, y: number): [number, number] { return [Math.max(0, Math.min(this.nx - 1, Math.floor((x - this.x0) / CELL))), Math.max(0, Math.min(this.ny - 1, Math.floor(y / CELL)))]; }
  within(x: number, y: number): boolean { return pointInPoly(v2(x, y), this.lot.map(([a, b]) => v2(a, b))); }
  /** How far a place is from the nearest thing (0: in it). */
  room(x: number, y: number): number {
    let best = 1e6;
    const p = v2(x, y);
    for (const t of this.things) {
      if (pointInPoly(p, t.map(([a, b]) => v2(a, b)))) return 0;
      for (let i = 0; i < t.length; i++) { const [ax, ay] = t[i], [bx, by] = t[(i + 1) % t.length]; best = Math.min(best, closestOnSegment(p, v2(ax, ay), v2(bx, by)).d); }
    }
    return best;
  }
  /** How far it is from the edge of the plot. */
  margin(x: number, y: number): number { let best = 1e6; this.lot.forEach((a, i) => { const b = this.lot[(i + 1) % this.lot.length]; best = Math.min(best, closestOnSegment(v2(x, y), v2(...a), v2(...b)).d); }); return best; }
}

const STEP: XY[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
interface Search { /** Kept from the house and from things. */ clear: number; /** May it pass there? */ open?: (k: number) => boolean; /** Where it may end. */ goal?: (k: number) => boolean }
/** The shortest way with few bends from a place to the street (y = 0), or to another goal, around the house; null: there is none. */
function wayOut(G: Ground, from: XY, first: XY, o: Search = { clear: CLEAR }): XY[] | null {
  const { nx, ny } = G, N = nx * ny * 4, cost = new Float32Array(N).fill(Infinity), back = new Int32Array(N).fill(-1), done = new Uint8Array(N), [si, sj] = G.cell(...from), heap: [number, number][] = [];
  const push = (k: number, c: number) => { let i = heap.push([c, k]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; for (let i = 0; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  STEP.forEach(([dx, dy], q) => { const k = (sj * nx + si) * 4 + q, c = 900 * (1 - (dx * first[0] + dy * first[1])); cost[k] = c; push(k, c); });
  let end = -1;
  while (heap.length) {
    const [c, k] = pop();
    if (done[k]) continue;
    done[k] = 1;
    const at = k >> 2, q = k & 3, i = at % nx, j = (at - i) / nx;
    if (o.goal ? o.goal(at) : j === 0 && q === 0) { end = k; break; }
    STEP.forEach(([dx, dy], t) => {
      if ((t + 2) % 4 === q) return;
      const a = i + dx, b = j + dy;
      if (a < 1 || b < 0 || a >= nx - 1 || b >= ny) return;
      const to = b * nx + a, near = Math.hypot(a - si, b - sj) * CELL < 1700, room = G.far[to];
      if (!G.inside[to] || (room < o.clear && !(near && room > 450)) || (o.open && !o.open(to) && !o.goal?.(to))) return;
      const n = c + CELL + (t === q ? 0 : 1800) + (room < 1300 ? 250 : 0), m = to * 4 + t;
      if (n < cost[m]) { cost[m] = n; back[m] = k; push(m, n); }
    });
  }
  if (end < 0) return null;
  const cells: XY[] = [];
  for (let k = end; k >= 0; k = back[k]) { const at = k >> 2, i = at % nx; cells.push(G.mid(i, (at - i) / nx)); }
  cells.reverse();
  // Only the bends count.
  return cells.filter((p, i) => !i || i === cells.length - 1 || (cells[i + 1][0] - p[0]) * (p[1] - cells[i - 1][1]) !== (cells[i + 1][1] - p[1]) * (p[0] - cells[i - 1][0]));
}

/** Pieces of a wall (from 0 to L) where `ok` holds, at least `min` long. */
function stretches(L: number, min: number, ok: (s: number) => boolean): [number, number][] {
  const out: [number, number][] = [], step = 250;
  let from = -1;
  for (let s = step / 2; ; s += step) { const on = s < L && ok(s); if (on && from < 0) from = s - step / 2; if (!on && from >= 0) { if (s - step / 2 - from >= min) out.push([from, s - step / 2]); from = -1; } if (s >= L) return out; }
}

/** A line without the points that lie on a straight part of it. */
const bends = (line: XY[]) => line.filter((p, i) => { const a = line[i - 1], b = line[i + 1]; return !a || !b || Math.abs((b[0] - p[0]) * (p[1] - a[1]) - (b[1] - p[1]) * (p[0] - a[0])) > 2000; });
/** A way of large slabs on a bed of pebbles, with a square one at every bend. */
function slabs(Y: Yard, line: XY[], w: number, bed: ReturnType<typeof made>) {
  Y.line('path', line, { params: { width: w }, ...made('pebbles', '#98958d') });
  const s = w - 160, each = s * 0.6 + 130;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i], [bx, by] = line[i + 1], len = Math.hypot(bx - ax, by - ay) || 1, u: XY = [(bx - ax) / len, (by - ay) / len], from = i ? s / 2 + 130 : 60, to = len - (i + 2 < line.length ? s / 2 + 130 : 0);
    // (The stones lie in the middle of equal steps, so the row fills the whole stretch.)
    const n = Math.max(1, Math.round((to - from) / each));
    if (to - from > s * 0.6) Y.line('path-stepping', [[ax + u[0] * from, ay + u[1] * from], [ax + u[0] * to, ay + u[1] * to]], { params: { width: s, spacing: Math.floor((to - from) / n) }, ...bed });
    if (i) { const h = s / 2; Y.rect('plaza', [ax - h, ay - h, ax + h, ay + h], { params: { thick: 60 }, ...bed }); }
  }
}
/** A way with soft bends: its corners are cut, and long straight parts swing a little to a side where there is room. */
function winding(G: Ground, line: XY[], w: number, left: () => boolean): XY[] {
  const out: XY[] = [line[0]];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), u: XY = [(b[0] - a[0]) / (len || 1), (b[1] - a[1]) / (len || 1)], cut = Math.min(1300, len * 0.35), at = (s: number, o = 0): XY => [a[0] + u[0] * s - u[1] * o, a[1] + u[1] * s + u[0] * o];
    if (i) out.push(at(cut));
    const n = len > 11000 ? 2 : len > 5500 ? 1 : 0; let side = left() ? 1 : -1;
    for (let k = 1; k <= n; k++, side = -side) { const s = (len * k) / (n + 1), far = Math.min(900, len * 0.075), fit = [side, -side].find((q) => G.room(...at(s, q * far)) > w / 2 + 350 && G.within(...at(s, q * (far + w)))); if (fit) { out.push(at(s, fit * far)); side = fit; } }
    // (It meets the door and the street squarely.)
    if (i + 2 < line.length) out.push(at(len - cut)); else if (n) out.push(at(len - Math.min(1100, len * 0.12)));
    if (!i && n) out.splice(1, 0, at(Math.min(900, len * 0.1)));
  }
  out.push(line[line.length - 1]);
  return out;
}
/** Plants along an edge: the high ones behind, groups of low ones before them. Returns how many. */
function border(F: Yard, s0: number, s1: number, y0: number, o: Look['border'], most: number): number {
  if (o.soil) F.rect('planting', [s0, y0, s1, y0 + o.depth], earth(o.soil));
  let n = 0;
  const row = (kinds: string[], y: number, loose: number) => {
    let k = Math.floor(F.rnd() * kinds.length);
    for (let s = s0 + 100; kinds.length && n < most;) {
      const kind = kinds[k++ % kinds.length], P = lib(kind).params, many = kind === 'flowers' ? 3 : F.chance(0.5) ? 2 : 1, color = kind === 'flowers' ? petals(F) : undefined;
      for (let i = 0; i < many && n < most; i++) {
        const dia = Math.min(P.dia, o.depth * 1.05) * F.between(0.78, 1.05);
        if (s + dia * 0.9 > s1) return;
        F.point(kind, s + dia / 2, y + F.between(-0.08, 0.08) * o.depth, { params: { dia: Math.round(dia), h: Math.round(P.h * (dia / P.dia) * F.between(0.85, 1.1)) }, ...(color ? { color } : {}) }, Math.floor(F.rnd() * 360));
        n++; s += dia * F.between(1.02, 1.2);
      }
      s += loose * F.between(0.2, 1);
    }
  };
  row(o.tall, y0 + o.depth * (o.low.length ? 0.36 : 0.5), 500); row(o.low, y0 + o.depth * 0.78, 350);
  return n;
}

/** look: the style that was chosen for it (none: as in the neighbourhood); turn: another garden of the same style. */
export function ownGarden(p: OwnPlot, house: OwnHouse, kind: string, seed: number, newId: () => string, look?: GardenLook, turn0 = 0): SiteElement[] {
  const L: Look | null = look ? LOOKS[look] : null, T: Taste = L ?? TASTE[kind as keyof typeof TASTE] ?? TASTE.villas, Y = new Yard(p.o, p.rot, dice(seed * 1319 + 7 + turn0 * 7727 + (look ? 101 * (1 + GARDEN_LOOKS.indexOf(look)) : 0)), newId), a = (p.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), W = p.w / 2;
  const local = (q: Vec2): XY => [(q.x - p.o.x) * c + (q.y - p.o.y) * s, -(q.x - p.o.x) * s + (q.y - p.o.y) * c], turn = (q: Vec2): XY => [q.x * c + q.y * s, -q.x * s + q.y * c];
  const walls = house.walls.map((w) => w.map(local)), things = house.things.map((w) => w.map(local)), lot = p.lot.map(local), all = [...walls, ...things], G = new Ground(p.w, p.d, all, lot), seen = (w: Side) => p.open.includes(w);
  const pts = walls.flat(), box: Rect = pts.length ? [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1]))] : [-W / 2, p.d * 0.3, W / 2, p.d * 0.7];
  const crowns = (house.crowns ?? []).map((t) => ({ at: local(t.c), r: t.r }));
  for (const t of crowns) Y.crown(t.at[0], t.at[1], t.r);
  Y.area(L ? L.ground[0] : 'lawn', lot, L?.ground[1] ? made(L.ground[1], L.ground[2]) : {});
  /** What one walks on: stones lead to it. */
  const paved: Rect[] = [];

  /** Does a thing stand free, inside the plot? */
  const fits = (e: SiteElement, gap: number) => elementOutline(e).map(local).every((q) => G.within(...q) && G.room(...q) >= gap);
  // ---- the way to the door ----
  // (In a garden with a style the way and the driveway are where they were in any other: the kerb of the street stays as it is.)
  const pw = L ? 1400 : Y.pick([1300, 1400, 1500]), path = Y.pick(T.path), gaps: [number, number][] = [];
  let gate: number | null = null;
  if (house.door) {
    const at = local(house.door.c), out = turn(house.door.out), w = Math.max(pw, Math.min(2200, house.door.w + 300)), start: XY = [at[0] + out[0] * (w / 2 + 700), at[1] + out[1] * (w / 2 + 700)];
    // Straight on where the door looks to the street and nothing stands there.
    let line: XY[] | null = null;
    if (out[1] < -0.97) { line = [at, [at[0], 0]]; for (let y = at[1] - 1000; y > 0; y -= 300) if (G.room(at[0], y) < CLEAR - 150 && at[1] - y > 1200) { line = null; break; } }
    if (!line && start[1] > 0) {
      const way = wayOut(G, start, out);
      if (way) {
        // It leaves the door squarely, and the first bend lies on the middle line of the door.
        const [b, n] = [way[0], way[1]];
        if (n && Math.abs(out[1]) > 0.97) { b[0] = at[0]; if (Math.abs(n[1] - b[1]) > 1) n[0] = at[0]; } else if (n && Math.abs(out[0]) > 0.97) { b[1] = at[1]; if (Math.abs(n[0] - b[0]) > 1) n[1] = at[1]; }
        const last = way[way.length - 1];
        line = bends([at, ...way, [last[0], 0]]);
      }
    }
    if (line) {
      gate = line[line.length - 1][0];
      if (L?.way === 'slabs') slabs(Y, line, w, made(...path)); else if (L?.way === 'curved') { line = winding(G, line, w, () => Y.chance(0.5)); Y.line('path', line, { params: { width: w }, ...made(...path) }, true); } else Y.line('path', line, { params: { width: w }, ...made(...path) });
      for (let i = 0; i + 1 < line.length; i++) { const r: Rect = [Math.min(line[i][0], line[i + 1][0]) - w / 2, Math.min(line[i][1], line[i + 1][1]) - w / 2, Math.max(line[i][0], line[i + 1][0]) + w / 2, Math.max(line[i][1], line[i + 1][1]) + w / 2]; Y.keep(r); paved.push(r); }
      gaps.push([gate - w / 2, gate + w / 2]);
      // Low lamps beside it, on alternate sides.
      let run = 1500, k = 0;
      for (let i = line.length - 1; i > 0; i--) {
        const [ax, ay] = line[i], [bx, by] = line[i - 1], L = Math.hypot(bx - ax, by - ay), u: XY = [(bx - ax) / (L || 1), (by - ay) / (L || 1)];
        for (; run < L - 700; run += 3400) { const q = k++ % 2 ? 1 : -1, x = ax + u[0] * run - u[1] * q * (w / 2 + 250), y = ay + u[1] * run + u[0] * q * (w / 2 + 250); if (G.room(x, y) > 250 && k < 9) Y.point('bollard-light', x, y); }
        run = Math.max(500, run - L);
      }
    }
  }

  if (L && house.door) { const q = local(house.door.c), out = turn(house.door.out), F = Y.inner(q[0], q[1], (Math.atan2(out[1], out[0]) * 180) / Math.PI - 90); L.entry(F, Math.max(600, house.door.w / 2));
    for (const e of F.out) if (fits(e, 60)) { const o = elementOutline(e).map(local); Y.out.push(e); Y.keep([Math.min(...o.map((p) => p[0])), Math.min(...o.map((p) => p[1])), Math.max(...o.map((p) => p[0])), Math.max(...o.map((p) => p[1]))]); }
  }

  // ---- a place for a car: as far from the path as it can be ----
  let best: { r: Rect; mark: number } | null = null;
  for (const wide of [5400, 3000]) {
    for (let x = -W + 650; x + wide <= W - 650; x += 250) {
      const r: Rect = [x, 0, x + wide, 5600];
      let ok = gate === null || r[2] < gate - pw / 2 - 500 || r[0] > gate + pw / 2 + 500;
      for (let y = 150; ok && y < r[3]; y += 450) for (let q = r[0]; ok && q <= r[2]; q += wide / 6) ok = G.room(q, y) > 200 && G.within(q, y);
      const side = Math.min(x + W, W - x - wide), mark = Math.min(6000, gate === null ? 6000 : Math.abs(x + wide / 2 - gate)) - side * 0.8;
      if (ok && Y.free(x + wide / 2, 2800, wide / 2) && (!best || mark > best.mark)) best = { r, mark };
    }
    if (best && (wide === 3000 || (L ? p.w >= 19000 : Y.chance(0.5)))) break;
    if (wide === 5400) best = null;
  }
  if (best && p.d > 8000) { paved.push(best.r); park(Y, best.r[0], best.r[2], best.r[3], p.walk, Y.pick(T.drive), T.cars); gaps.push([best.r[0], best.r[2]]); }

  // ---- the edges: along the street with its gaps, and where no neighbour has one ----
  const front = Y.draw(T.front), fh = Math.round(Y.between(...T.frontH) / 50) * 50, i = front === 'hedge' ? 350 : 150, square = Math.abs(signedArea(p.lot)) > 0.97 * p.w * p.d;
  const side = (): [Edge, number] => { const k = Y.draw(T.side); return [k === 'none' ? 'hedge' : k, Math.round(Y.between(...T.sideH) / 50) * 50]; };
  if (!seen('front')) {
    if (square) for (const run of streetEdge({ w: p.w, d: p.d, edges: { left: false, right: false, back: false }, walk: p.walk }, i, gaps)) Y.edge(front, run, fh);
    if (front !== 'none' && gate !== null && Y.chance(0.8)) Y.point('gate', gate, i, { params: { w: gaps[0][1] - gaps[0][0], d: 50, h: fh } });
  }
  const at = (x0: number, y0: number, x1: number, y1: number, k: Edge, h: number) => { const m = k === 'hedge' ? 330 : 130, L = Math.hypot(x1 - x0, y1 - y0), n: XY = [-(y1 - y0) / L, (x1 - x0) / L]; Y.edge(k, [[x0 + n[0] * m, y0 + n[1] * m], [x1 + n[0] * m, y1 + n[1] * m]], h); };
  const ring = signedArea(lot.map(([x, y]) => v2(x, y))) > 0 ? lot : [...lot].reverse(), [ek, eh] = side();
  ring.forEach((q, k) => {
    const n = ring[(k + 1) % ring.length], L = Math.hypot(n[0] - q[0], n[1] - q[1]), m: XY = [(q[0] + n[0]) / 2, (q[1] + n[1]) / 2];
    if (L < 1500) return;
    const which: Side = Math.max(q[1], n[1]) < 600 ? 'front' : (n[1] - q[1]) / L > 0.7 ? 'right' : (n[1] - q[1]) / L < -0.7 ? 'left' : m[1] > p.d / 2 ? 'back' : 'front';
    if (which === 'front' ? square || seen('front') : p.shared.includes(which) || seen(which)) return;
    if (which === 'front' && Math.max(q[1], n[1]) < 600) return;
    at(q[0], q[1], n[0], n[1], ek, eh);
  });

  // ---- a terrace at the widest glass door that has none ----
  const glass = house.glass.map((g) => ({ at: local(g.c), out: turn(g.out), w: g.w })).filter((g) => g.w > 1500).sort((x, y) => y.w - x.w);
  let heart: XY = glass.length ? [glass[0].at[0] + glass[0].out[0] * 3000, glass[0].at[1] + glass[0].out[1] * 3000] : [(box[0] + box[2]) / 2, box[3] + 2500];
  const sizes = (g: { w: number }): XY[] => (L ? [[Math.max(4800, Math.min(7200, g.w + 1800)), 3900], [Math.max(4200, Math.min(6400, g.w + 1000)), 3400], [3800, 3000]] : [[Math.max(3600, Math.min(7000, g.w + 1200)), 3200]]);
  laid: for (const g of glass.slice(0, 3)) for (const [tw, td] of sizes(g)) {
    const F = Y.inner(g.at[0], g.at[1], (Math.atan2(g.out[1], g.out[0]) * 180) / Math.PI - 90);
    let ok = true;
    // (In the frame of the door: x along the wall, y out into the garden.)
    for (let y = 500; ok && y <= td; y += 450) for (let x = -tw / 2 + 100; ok && x <= tw / 2; x += tw / 8) { const q = local(F.at(x, y)); ok = G.within(...q) && Y.free(q[0], q[1], 150) && G.room(...q) > (y < 900 ? 150 : 350); }
    if (!ok) continue;
    if (L) L.terraceMake(F, tw, td); else { F.rect('plaza', [-tw / 2, 0, tw / 2, td], made(...path)); if (Y.chance(0.5)) F.point('picnic', tw * 0.22, td * 0.55, {}, 90); }
    Y.out.push(...F.out);
    const four = [[-tw / 2, 0], [tw / 2, 0], [tw / 2, td], [-tw / 2, td]].map(([x, y]) => local(F.at(x, y))), r: Rect = [Math.min(...four.map((q) => q[0])), Math.min(...four.map((q) => q[1])), Math.max(...four.map((q) => q[0])), Math.max(...four.map((q) => q[1]))];
    Y.keep(r); paved.push(r); heart = [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
    break laid;
  }
  if (L) corners(L);

  // ---- beds along the walls ----
  const shrubs = Y.pick(T.shrubs), doors = [...(house.door ? [house.door] : []), ...house.glass].map((g) => ({ at: local(g.c), r: g.w / 2 + 700 }));
  let beds = 0;
  for (const w of walls) {
    const loop = signedArea(w.map(([x, y]) => v2(x, y))) > 0 ? w : [...w].reverse();
    loop.forEach((q, k) => {
      const n = loop[(k + 1) % loop.length], L = Math.hypot(n[0] - q[0], n[1] - q[1]);
      if (L < 1800 || beds > 7) return;
      const u: XY = [(n[0] - q[0]) / L, (n[1] - q[1]) / L], o: XY = [u[1], -u[0]], F = Y.inner(n[0], n[1], (Math.atan2(o[1], o[0]) * 180) / Math.PI - 90);
      // (Seen from the house: from the right end of this wall to its left end, y out into the garden.)
      const spot = (x: number, y: number): XY => [n[0] - u[0] * x + o[0] * y, n[1] - u[1] * x + o[1] * y];
      const share = o[1] < -0.7 ? 0.95 : o[1] > 0.7 ? 0.45 : 0.6;
      for (const [s0, s1] of stretches(L, 1500, (x) => { const [px, py] = spot(x, 500); return G.within(px, py) && G.room(px, py) > 480 && Y.free(px, py, 420) && G.margin(px, py) > 500 && !doors.some((g) => Math.hypot(g.at[0] - px, g.at[1] - py) < g.r); })) {
        if (!Y.chance(share)) continue;
        F.bed([s0 + 150, 60, s1 - 150, 860], shrubs, T.soil); beds++;
      }
      Y.out.push(...F.out);
    });
  }

  // ---- trees: where there is room, away from the front door and from the view ----
  const free = Math.max(0, p.w * p.d - (box[2] - box[0]) * (box[3] - box[1])), many = L ? Math.max(1, Math.min(5, Math.round(free / 1.7e8))) : Math.max(2, Math.min(9, Math.round(free / 9e7)));
  if (L) along(L);
  for (let k = 0, left = many; k < many * 14 && left > 0; k++) {
    const dia = Y.between(2800, 4400), before = Y.chance(0.4), x = Y.between(-W + 1400, W - 1400), y = before ? Y.between(1700, Math.max(1900, box[1])) : Y.between(Math.min(box[1], p.d - 2000), p.d - 1500);
    if (!G.within(x, y) || G.margin(x, y) < 1100 || G.room(x, y) < dia / 2 + 300) continue;
    if (gate !== null && y < box[1] && Math.abs(x - gate) < 2300) continue;
    if ((seen('back') && y > box[3] && Math.abs(x) < W * 0.72) || (seen('left') && x < box[0]) || (seen('right') && x > box[2]) || (seen('front') && y < box[1] && Math.abs(x) < W * 0.72)) continue;
    if (Y.tree(Y.pick(y < box[1] ? T.trees : T.back), x, y, dia, 750)) left--;
  }
  return Y.out;

  /** Finds a place for each corner of the style where there is room, and lays stones that lead to it. */
  function corners(L: Look) {
    const { nx, ny } = G, N = nx * ny, edge = new Float32Array(N), sum = new Int32Array((nx + 1) * (ny + 1)), noise = dice(seed * 77 + turn0 * 13 + 5), doors = [...(house.door ? [house.door] : []), ...house.glass].map((g) => ({ at: local(g.c), r: g.w / 2 + 1100 })), joins: { from: XY; first: XY; skip: Rect }[] = [];
    for (let k = 0; k < N; k++) edge[k] = G.inside[k] ? G.margin(...G.mid(k % nx, Math.floor(k / nx))) : 0;
    const count = () => { for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, [x, y] = G.mid(i, j), bad = !G.inside[k] || G.far[k] < 750 || edge[k] < 800 || !Y.free(x, y, 330) || doors.some((g) => Math.hypot(g.at[0] - x, g.at[1] - y) < g.r) || crowns.some((t) => Math.hypot(t.at[0] - x, t.at[1] - y) < t.r + 250); sum[(j + 1) * (nx + 1) + i + 1] = sum[j * (nx + 1) + i + 1] + sum[(j + 1) * (nx + 1) + i] - sum[j * (nx + 1) + i] + (bad ? 1 : 0); } };
    const find = (c: Corner) => {
      let best: { x: number; y: number; turn: number; mark: number } | null = null;
      for (let q = 0; q < 4; q++) {
        const across = q % 2 ? c.d : c.w, deep = q % 2 ? c.w : c.d, a = Math.ceil(across / CELL), b = Math.ceil(deep / CELL), front = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as XY[])[q];
        for (let j = 0; j + b <= ny; j++) for (let i = 0; i + a <= nx; i++) {
          const w = nx + 1;
          if (sum[(j + b) * w + i + a] - sum[j * w + i + a] - sum[(j + b) * w + i] + sum[j * w + i]) continue;
          const x = G.x0 + (i + a / 2) * CELL, y = (j + b / 2) * CELL, dx = heart[0] - x, dy = heart[1] - y, away = Math.hypot(dx, dy), faces = (front[0] * dx + front[1] * dy) / (away || 1);
          if (faces < 0.2) continue;
          if (c.tall && ((seen('back') && y > box[3] && Math.abs(x) < W * 0.62) || (seen('left') && x < box[0]) || (seen('right') && x > box[2]) || (seen('front') && y < box[1] && Math.abs(x) < W * 0.62))) continue;
          const back = G.margin(x - front[0] * (c.d / 2), y - front[1] * (c.d / 2)), want = c.near === 'house' ? -Math.abs(away - c.d / 2 - 4200) / 900 : c.near === 'far' ? Math.min(away, 13000) / 2400 : -back / 700 - Math.max(0, away - 12000) / 3000;
          const mark = want + faces * 3 - (y < box[1] ? 4 : 0) + noise() * 1.1;
          if (!best || mark > best.mark) best = { x, y, turn: q * 90, mark };
        }
      }
      return best;
    };
    let left = L.most;
    for (const first of L.corners) {
      if (!left) break;
      count();
      let c = first, spot = find(c);
      if (!spot && SMALLER[c.id]) spot = find(c = SMALLER[c.id]);
      if (!spot) continue;
      const a = (spot.turn * Math.PI) / 180, deep: XY = [-Math.sin(a), Math.cos(a)], o: XY = [spot.x - (deep[0] * c.d) / 2, spot.y - (deep[1] * c.d) / 2], F = Y.inner(o[0], o[1], spot.turn), [hw, hd] = spot.turn % 180 ? [c.d / 2, c.w / 2] : [c.w / 2, c.d / 2], r: Rect = [spot.x - hw, spot.y - hd, spot.x + hw, spot.y + hd];
      c.make(F); Y.out.push(...F.out); Y.keep(r); left--;
      // (Other trees leave the sky over it free.)
      const trees = F.out.filter((e) => /^(tree|palm)/.test(e.kind));
      for (const e of trees) if (e.geom.type === 'point') { const q = local(e.geom.p); Y.crown(q[0], q[1], e.params.dia / 2); }
      if (!trees.length) Y.crown(spot.x, spot.y, Math.min(c.w, c.d) * 0.45);
      if (c.join) joins.push({ from: [o[0] - deep[0] * 250, o[1] - deep[1] * 250], first: [-deep[0], -deep[1]], skip: r });
    }
    // Stones from each corner to the nearest terrace, path or door.
    const inside = (r: Rect, x: number, y: number, m: number) => x > r[0] - m && x < r[2] + m && y > r[1] - m && y < r[3] + m, [look0, wide, step] = L.stones;
    const trails: Rect[] = [], on = (x: number, y: number, m: number) => paved.some((r) => inside(r, x, y, m));
    // (A deck of the house itself: the nearest point of its edge, not at its very corners.)
    const floors = (house.floors ?? []).map((f) => f.map((q) => { const [x, y] = local(q); return v2(x, y); })).filter((f) => f.length > 2);
    const deck = (x: number, y: number) => { let q: XY = [0, 0], t = Infinity; for (const f of floors) { if (pointInPoly(v2(x, y), f)) return { q: [x, y] as XY, t: 0 }; f.forEach((a, i) => { const b = f[(i + 1) % f.length], len = Math.hypot(b.x - a.x, b.y - a.y) || 1, m = Math.min(wide / 2 + 250, len / 2) / len, c = closestOnSegment(v2(x, y), v2(a.x + (b.x - a.x) * m, a.y + (b.y - a.y) * m), v2(b.x - (b.x - a.x) * m, b.y - (b.y - a.y) * m)); if (c.d < t) { t = c.d; q = [c.q.x, c.q.y]; } }); } return { q, t }; };
    for (const s of joins) {
      const spot = (k: number) => G.mid(k % nx, Math.floor(k / nx)), half = wide / 2, near = (x: number, y: number) => doors.some((g) => Math.hypot(g.at[0] - x, g.at[1] - y) < 1000);
      const clear = (x: number, y: number) => G.within(x, y) && (G.room(x, y) > half + 120 || deck(x, y).t < half + 200) && (Y.free(x, y, half) || inside(s.skip, x, y, 500) || on(x, y, half + 150)), home = half + 420;
      let line: XY[] | null = null;
      // Right before it, or a search for a way.
      for (let d = 0; d < 3600 && !line; d += 100) { const q: XY = [s.from[0] + s.first[0] * d, s.from[1] + s.first[1] * d]; if (on(...q, 0) || deck(...q).t < 60) line = [s.from, q]; else if (!clear(...q)) break; }
      if (!line) {
        const way = wayOut(G, s.from, s.first, { clear: half + 150, goal: (k) => on(...spot(k), 150) || near(...spot(k)) || deck(...spot(k)).t < home || trails.some((r) => inside(r, ...spot(k), 0)), open: (k) => Y.free(...spot(k), half) || inside(s.skip, ...spot(k), 500) });
        if (!way || way.length < 2) continue;
        const all: XY[] = [s.from, ...way.slice(1)], edge = deck(...all[all.length - 1]), sight = (a: XY, b: XY) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 250); for (let i = 1; i < n; i++) if (!clear(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) return false; return true; };
        if (edge.t > 0 && edge.t < home) all.push(edge.q);
        // Straight on where nothing is in between (slabs keep their right angles).
        line = look0 ? [all[0]] : all;
        if (look0) {
          // (And well into the terrace, not at its very corner.)
          const end = all[all.length - 1], r = paved.find((q) => inside(q, ...end, 160)), mid = (v: number, a: number, b: number) => { const m = Math.min(1000, (b - a) / 2); return Math.max(a + m, Math.min(b - m, v)); };
          if (r) all.push([mid(end[0], r[0], r[2]), mid(end[1], r[1], r[3])]);
          for (let i = 0; i < all.length - 1;) { let j = all.length - 1; while (j > i + 1 && !sight(all[i], all[j])) j--; line.push(all[j]); i = j; }
        }
      }
      // They end where the terrace or the path begins.
      for (let n = line.length; n > 1; n--) {
        const [a, b] = [line[n - 2], line[n - 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]); let d = 0;
        while (d < len && !on(a[0] + ((b[0] - a[0]) * d) / len, a[1] + ((b[1] - a[1]) * d) / len, 60)) d += 50;
        if (d <= 0 && n > 2) { line.pop(); continue; }
        line[n - 1] = [a[0] + ((b[0] - a[0]) * Math.min(d, len)) / (len || 1), a[1] + ((b[1] - a[1]) * Math.min(d, len)) / (len || 1)];
        break;
      }
      const len = line.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - line![i][0], q[1] - line![i][1]), 0), ends = Math.min(deck(...s.from).t, ...paved.map((r) => Math.hypot(Math.max(r[0] - s.from[0], 0, s.from[0] - r[2]), Math.max(r[1] - s.from[1], 0, s.from[1] - r[3]))));
      // (A long way round is no way: nobody would take it.)
      if (len < 450 || len > 24000 || (len > 8000 && len > ends * 1.6 + 1500)) continue;
      Y.line('path-stepping', line, { params: { width: wide, spacing: step, ...(look0 ? { style: look0 } : {}) }, ...(look0 === 1 ? made('stone-natural', '#cbbfa5') : {}) }, look0 > 0 && line.length > 2);
      for (let i = 0; i + 1 < line.length; i++) { const [p0, q0] = [line[i], line[i + 1]], n = Math.max(1, Math.ceil(Math.hypot(q0[0] - p0[0], q0[1] - p0[1]) / 700)); for (let k = 0; k <= n; k++) { const x = p0[0] + ((q0[0] - p0[0]) * k) / n, y = p0[1] + ((q0[1] - p0[1]) * k) / n, r: Rect = [x - half, y - half, x + half, y + half]; Y.keep(r); trails.push(r); } }
      if (len < 1800) continue;
      // A low lamp beside the first stones.
      const side: XY = [-s.first[1], s.first[0]], lx = s.from[0] + side[0] * (wide / 2 + 260) + s.first[0] * 200, ly = s.from[1] + side[1] * (wide / 2 + 260) + s.first[1] * 200;
      if (G.room(lx, ly) > 250 && G.within(lx, ly)) Y.point('bollard-light', lx, ly);
    }
  }
  /** Plants along the edges of the plot, and a row of slim trees at one of them. */
  function along(L: Look) {
    const o = L.border, doors = [...(house.door ? [house.door] : []), ...house.glass].map((g) => ({ at: local(g.c), r: g.w / 2 + 1000 }));
    let rowed = !o.row, left = o.most;
    ring.forEach((q, k) => {
      const n = ring[(k + 1) % ring.length], len = Math.hypot(n[0] - q[0], n[1] - q[1]), m: XY = [(q[0] + n[0]) / 2, (q[1] + n[1]) / 2];
      if (len < 3000) return;
      const which: Side = Math.max(q[1], n[1]) < 600 ? 'front' : (n[1] - q[1]) / len > 0.7 ? 'right' : (n[1] - q[1]) / len < -0.7 ? 'left' : m[1] > p.d / 2 ? 'back' : 'front';
      if (which === 'front' || seen(which)) return;
      const u: XY = [(n[0] - q[0]) / len, (n[1] - q[1]) / len], F = Y.inner(q[0], q[1], (Math.atan2(u[1], u[0]) * 180) / Math.PI), y0 = 720, spot = (s: number, y: number): XY => [q[0] + u[0] * s - u[1] * y, q[1] + u[1] * s + u[0] * y];
      const ok = (s: number) => { const [x, y] = spot(s, y0 + o.depth / 2); return s > 700 && s < len - 700 && G.within(x, y) && G.room(x, y) > o.depth / 2 + 650 && Y.free(x, y, o.depth / 2 + 200) && !doors.some((g) => Math.hypot(g.at[0] - x, g.at[1] - y) < g.r); };
      for (const [s0, s1] of stretches(len, 2200, ok)) {
        if (o.row && !rowed && s1 - s0 > o.row.step * 3.2 && Y.chance(0.85)) {
          rowed = true;
          const many = Math.min(8, Math.floor((s1 - s0) / o.row.step)), gap = (s1 - s0) / many;
          if (o.soil) F.rect('planting', [s0, y0, s1, y0 + o.depth], earth(o.soil));
          for (let i = 0; i < many; i++) { const [x, y] = spot(s0 + gap * (i + 0.5), y0 + o.depth / 2); Y.tree(o.row.kind, x, y, o.row.dia, 0); }
          // (Low plants between the trees.)
          const low = o.low.length ? o.low : o.tall;
          for (let i = 0; i + 1 < many && left > 0; i++) { const kind = low[i % low.length], P = lib(kind).params, dia = Math.min(P.dia, gap * 0.42); F.point(kind, s0 + gap * (i + 1), y0 + o.depth / 2, { params: { dia: Math.round(dia), h: Math.round((P.h * dia) / P.dia) } }, Math.floor(Y.rnd() * 360)); left--; }
        } else if (left > 3 && Y.chance(o.share)) left -= border(F, s0, Math.min(s1, s0 + 9000), y0, o, left);
        const a = spot(s0, y0), b = spot(s1, y0 + o.depth); Y.keep([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]);
      }
      Y.out.push(...F.out);
    });
  }
}
