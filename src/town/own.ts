// 6.1: a garden for the project's own plot, laid around a house of any shape: a path from the street to the door that
// goes around whatever stands in its way, a place for a car, an edge along the street with a gate, lawn, beds along the
// walls, a terrace at the glass doors, trees and garden lamps. Ordinary elements of a site again, and the same numbers
// give the same garden. What the owner put outside (a pool, a terrace, trees) stays free.

import { type Vec2, v2 } from '../geometry/vec';
import { closestOnSegment, pointInPoly, signedArea } from '../site/poly';
import type { SiteElement } from '../site/types';
import { dice } from '../site/urban';
import { type Edge, made, park, type Rect, streetEdge, TASTE, type Taste, type XY, Yard } from './plots';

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
/** The shortest way with few bends from a place to the street (y = 0), around the house; null: there is none. */
function wayOut(G: Ground, from: XY, first: XY): XY[] | null {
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
    if (j === 0 && q === 0) { end = k; break; }
    STEP.forEach(([dx, dy], t) => {
      if ((t + 2) % 4 === q) return;
      const a = i + dx, b = j + dy;
      if (a < 1 || b < 0 || a >= nx - 1 || b >= ny) return;
      const to = b * nx + a, near = Math.hypot(a - si, b - sj) * CELL < 1700, room = G.far[to];
      if (!G.inside[to] || (room < CLEAR && !(near && room > 450))) return;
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

export function ownGarden(p: OwnPlot, house: OwnHouse, kind: string, seed: number, newId: () => string): SiteElement[] {
  const T: Taste = TASTE[kind as keyof typeof TASTE] ?? TASTE.villas, Y = new Yard(p.o, p.rot, dice(seed * 1319 + 7), newId), a = (p.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), W = p.w / 2;
  const local = (q: Vec2): XY => [(q.x - p.o.x) * c + (q.y - p.o.y) * s, -(q.x - p.o.x) * s + (q.y - p.o.y) * c], turn = (q: Vec2): XY => [q.x * c + q.y * s, -q.x * s + q.y * c];
  const walls = house.walls.map((w) => w.map(local)), things = house.things.map((w) => w.map(local)), lot = p.lot.map(local), all = [...walls, ...things], G = new Ground(p.w, p.d, all, lot), seen = (w: Side) => p.open.includes(w);
  const pts = walls.flat(), box: Rect = pts.length ? [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1]))] : [-W / 2, p.d * 0.3, W / 2, p.d * 0.7];
  Y.area('lawn', lot);

  // ---- the way to the door ----
  const pw = Y.pick([1300, 1400, 1500]), path = Y.pick(T.path), gaps: [number, number][] = [];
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
        line = [at, ...way.slice(0, -1), [last[0], last[1]], [last[0], 0]];
      }
    }
    if (line) {
      gate = line[line.length - 1][0];
      Y.line('path', line, { params: { width: w }, ...made(...path) });
      for (let i = 0; i + 1 < line.length; i++) Y.keep([Math.min(line[i][0], line[i + 1][0]) - w / 2, Math.min(line[i][1], line[i + 1][1]) - w / 2, Math.max(line[i][0], line[i + 1][0]) + w / 2, Math.max(line[i][1], line[i + 1][1]) + w / 2]);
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
    if (best && (wide === 3000 || Y.chance(0.5))) break;
    if (wide === 5400) best = null;
  }
  if (best && p.d > 8000) { park(Y, best.r[0], best.r[2], best.r[3], p.walk, Y.pick(T.drive), T.cars); gaps.push([best.r[0], best.r[2]]); }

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
  for (const g of glass.slice(0, 3)) {
    const F = Y.inner(g.at[0], g.at[1], (Math.atan2(g.out[1], g.out[0]) * 180) / Math.PI - 90), tw = Math.max(3600, Math.min(7000, g.w + 1200)), td = 3200;
    let ok = true;
    // (In the frame of the door: x along the wall, y out into the garden.)
    for (let y = 500; ok && y <= td; y += 450) for (let x = -tw / 2 + 100; ok && x <= tw / 2; x += tw / 8) { const q = local(F.at(x, y)); ok = G.within(...q) && Y.free(q[0], q[1], 150) && G.room(...q) > (y < 900 ? 150 : 350); }
    if (!ok) continue;
    F.rect('plaza', [-tw / 2, 0, tw / 2, td], made(...path));
    if (Y.chance(0.5)) F.point('picnic', tw * 0.22, td * 0.55, {}, 90);
    Y.out.push(...F.out);
    const four = [[-tw / 2, 0], [tw / 2, 0], [tw / 2, td], [-tw / 2, td]].map(([x, y]) => local(F.at(x, y)));
    Y.keep([Math.min(...four.map((q) => q[0])), Math.min(...four.map((q) => q[1])), Math.max(...four.map((q) => q[0])), Math.max(...four.map((q) => q[1]))]);
    break;
  }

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
  const free = Math.max(0, p.w * p.d - (box[2] - box[0]) * (box[3] - box[1])), many = Math.max(2, Math.min(9, Math.round(free / 9e7)));
  for (let k = 0, left = many; k < many * 14 && left > 0; k++) {
    const dia = Y.between(2800, 4400), before = Y.chance(0.4), x = Y.between(-W + 1400, W - 1400), y = before ? Y.between(1700, Math.max(1900, box[1])) : Y.between(Math.min(box[1], p.d - 2000), p.d - 1500);
    if (!G.within(x, y) || G.margin(x, y) < 1100 || G.room(x, y) < dia / 2 + 300) continue;
    if (gate !== null && y < box[1] && Math.abs(x - gate) < 2300) continue;
    if ((seen('back') && y > box[3] && Math.abs(x) < W * 0.72) || (seen('left') && x < box[0]) || (seen('right') && x > box[2]) || (seen('front') && y < box[1] && Math.abs(x) < W * 0.72)) continue;
    if (Y.tree(Y.pick(y < box[1] ? T.trees : T.back), x, y, dia, 750)) left--;
  }
  return Y.out;
}
