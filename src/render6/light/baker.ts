// 6.1: works out the light in the rooms in the background: first quickly for the whole house, then better, room by
// room. The daylight that comes through the windows, the sun on the floor, the lamps and everything that surfaces throw
// back come from the same simulation of light as the professional render (native/tracer.c). A change of the hour or of
// a lamp keeps the building; a change of the building starts again.

import { packPortals, PROBE, type TracePortal, type TraceScene } from '../../tracer/core';
import type { BakeShape } from './bakeScene';
import type { BakeAnswer, BakeLight, BakeOrder } from './bakeWorker';
import { before, behind, sheetGrid, SHEETS, type Sheet } from './cloth';
import { fillGaps, flatTops, floorOf, gridsOf, spaceAt, type Grid, type SpaceMap } from './spaces';

export interface BakePort { postMessage(o: BakeOrder, move?: Transferable[]): void; onmessage: ((e: MessageEvent<BakeAnswer>) => void) | null; onerror?: ((e: ErrorEvent) => void) | null; terminate(): void }

/**
 * Numbers per point: for red, green and blue the light on white surfaces that face along x, y and z (the mean of both
 * ways, "either"), and half of what one way has more than the other ("more"): either + more falls on a surface that
 * faces +x, either − more on one that faces −x. Exact for walls, floors and ceilings.
 */
export const SH = 18;

export interface RoomsLight {
  map: SpaceMap;
  /** Height at which every cell of the map ends, mm. */
  tops: Float32Array;
  grids: Grid[];
  /** SH numbers for every point of all grids. */
  sh: Float32Array;
}

interface Task { grid: number; from: number; count: number; pass: number }

/** Samples per point in each pass. Every pass replaces the one before: what the simulation knows by then is better. */
export const PASSES = [32, 96, 384];
/** Points per order: some ten milliseconds. */
const PART = [96, 48, 20];
/** A ceiling this close under the next floor, mm: only the slab is between them. */
const SLAB = 700;

export class Baker {
  private ports: BakePort[] = [];
  private make: () => BakePort;
  private most: number;
  private light: RoomsLight | null = null;
  private pts: Float32Array = new Float32Array(0);
  private place: Uint8Array = new Uint8Array(0);
  /** Sums as they come, for the pass that is running in each grid. */
  private raw = new Float32Array(0);
  private queue: Task[] = [];
  private left: number[] = [];
  private owner: number[] = [];
  private jobs = new Map<number, { done: (out: Float32Array) => void; gen: number; port: number }>();
  private next = 1;
  /** Counts the changes: answers to older questions are thrown away. */
  private gen = 0;
  private waitingLight: BakeLight | null = null;
  private firstPass = 0;
  /** Something new to show, and the pass it comes from: 0 = the first quick light, in all rooms at once; then better light in one of them. */
  onLight: ((l: RoomsLight, pass: number) => void) | null = null;
  onFail: ((message: string) => void) | null = null;
  /** Milliseconds from the change to the first light and to the final one (for measuring). */
  times = { first: 0, all: 0 };
  private t0 = 0;

  constructor(make: () => BakePort, most: number) { this.make = make; this.most = most; }

  get busy() { return this.queue.length > 0 || this.jobs.size > 0 || !!this.waitingLight; }

  /** A new building (or other things shown of it). near: the space to begin with; sheets: its curtains of thick cloth. */
  setBuilding(map: SpaceMap | null, shape: BakeShape, portals: TracePortal[], inside: TraceScene['inside'], light: BakeLight, near = 0, uneven?: Set<number>, sheets: Sheet[] = []) {
    this.gen++; this.queue = []; this.waitingLight = null; this.jobs.clear();
    if (!map || !map.spaces.length) { this.light = null; this.stop(); return; }
    this.t0 = performance.now();
    while (this.ports.length < this.most) this.add();
    const scene: TraceScene = { ...shape, portals: packPortals(portals), inside, ...light };
    for (const p of this.ports) p.postMessage({ t: 'scene', scene });
    // How high every cell is open: asked in rows, by all threads at once.
    const N = map.w * map.h, tops = flatTops(map), low = tops.slice(), cells: number[] = [];
    map.id.forEach((id, i) => { if (id && map.from[i] === i % N) cells.push(i); });
    const part = Math.ceil(cells.length / this.ports.length), gen = this.gen;
    let open = 0;
    for (let a = 0; a < cells.length; a += part) {
      const some = cells.slice(a, a + part), pts = new Float32Array(some.length * 3);
      some.forEach((i, k) => { const j = i % N, x = j % map.w, l = map.levels[(i - j) / N]; pts[k * 3] = map.x + (x + 0.5) * map.cell; pts[k * 3 + 1] = map.y + ((j - x) / map.w + 0.5) * map.cell; pts[k * 3 + 2] = l.z + 150; });
      open++;
      this.ask(open - 1, (id) => ({ t: 'above', id, pts, none: -1e9 }), (out) => {
        some.forEach((i, k) => { if (out[2 * k] > -1e8) low[i] = out[2 * k] + 10; if (out[2 * k + 1] > -1e8) tops[i] = out[2 * k + 1] + 10; });
        if (--open === 0 && gen === this.gen) this.begin(map, tops, low, near, uneven, sheets);
      });
    }
  }

  /** tops: up to where each cell belongs to its room; low: the lowered part of a ceiling, or a stair, that is in the way before that. */
  private begin(map: SpaceMap, tops: Float32Array, low: Float32Array, near: number, uneven: Set<number> | undefined, sheets: Sheet[]) {
    const N = map.w * map.h;
    // Seen up through the opening of a stair: from the floor above on, its own space counts. The slab between two rooms
    // belongs to the lower one, so that nothing at the edge of an opening counts as outside.
    for (let l = 0; l + 1 < map.levels.length; l++) for (let j = 0, end = floorOf(map, l + 1) + 10; j < N; j++) if (map.id[(l + 1) * N + j]) {
      const i = l * N + j;
      if (tops[i] > end - SLAB) tops[i] = end;
      if (low[i] > end) low[i] = end;
    }
    // Cells in walls end where the free cell next to them does.
    for (let i = 0; i < tops.length; i++) { const j = i % N; if (map.from[i] !== j) tops[i] = tops[i - j + map.from[i]]; }
    const { grids, pts, ok } = this.hang(gridsOf(map, low, undefined, undefined, uneven), map, tops, sheets);
    this.pts = pts; this.place = ok;
    this.raw = new Float32Array((pts.length / 4) * PROBE);
    this.light = { map, tops, grids, sh: new Float32Array((pts.length / 4) * SH) };
    // Each room always goes to the same thread, which remembers the light of its surfaces.
    const load = this.ports.map(() => 0), size = (g: Grid) => g.n[0] * g.n[1] * g.n[2];
    this.owner = grids.map(() => 0);
    grids.flatMap((g, i) => (g.sheet ? [] : [{ i, n: size(g) }])).sort((a, b) => b.n - a.n).forEach(({ i, n }) => { const k = load.indexOf(Math.min(...load)); this.owner[i] = k; load[k] += n; });
    grids.forEach((g, i) => { if (g.sheet) this.owner[i] = this.owner[grids.findIndex((q) => q.space === g.space)]; });
    this.start(near);
  }

  /** Gives the curtains of thick cloth points of their own, and takes those of the rooms away that lie in or behind them. */
  private hang(all: { grids: Grid[]; pts: Float32Array; ok: Uint8Array }, map: SpaceMap, tops: Float32Array, sheets: Sheet[]): typeof all {
    const in_ = new Map<number, Sheet[]>();
    for (const s of sheets) { const id = spaceAt(map, tops, ...before(s)), have = in_.get(id); if (!id) continue; if (have) have.push(s); else in_.set(id, [s]); }
    if (!in_.size) return all;
    const grids = all.grids.slice(), more: number[] = [], ok = all.ok.slice();
    for (const g of all.grids) {
      const mine = in_.get(g.space)?.sort((a, b) => b.w - a.w).slice(0, SHEETS);
      if (!mine) continue;
      const n = g.n[0] * g.n[1] * g.n[2], out: number[] = [];
      let left = 0;
      for (let i = g.at; i < g.at + n; i++) if (ok[i]) { if (behind(mine, all.pts[i * 4], all.pts[i * 4 + 1], all.pts[i * 4 + 2])) out.push(i); else left++; }
      if (left > 3) for (const i of out) ok[i] = 0;
      for (const s of mine) { const { grid, pts } = sheetGrid(s, g.space, ok.length + more.length / 4); grids.push(grid); more.push(...pts); }
    }
    const pts = new Float32Array(all.pts.length + more.length), good = new Uint8Array(pts.length / 4).fill(1);
    pts.set(all.pts); pts.set(more, all.pts.length); good.set(ok);
    return { grids, pts, ok: good };
  }

  /** Other light over the same building. Asked for again and again (a slider is moved), it takes the newest each time a quick pass is done. */
  setLight(light: BakeLight, near = 0) {
    this.near = near;
    if (!this.light || this.firstPass > 0) { this.waitingLight = light; return; }
    this.relight(light);
  }
  private near = 0;

  private relight(light: BakeLight) {
    this.waitingLight = null;
    this.t0 = performance.now();
    this.gen++; this.queue = [];
    // What the threads are still working on is thrown away when it comes; they go on with the new light after it.
    this.jobs.clear();
    for (const p of this.ports) p.postMessage({ t: 'light', light });
    this.start(this.near);
  }

  private start(near: number) {
    const L = this.light!, order = L.grids.map((_, i) => i).sort((a, b) => (L.grids[a].space === near ? -1 : 0) - (L.grids[b].space === near ? -1 : 0));
    this.raw.fill(0);
    this.queue = [];
    this.left = L.grids.map(() => 0);
    const put = (g: number, pass: number) => { const n = L.grids[g].n[0] * L.grids[g].n[1] * L.grids[g].n[2]; for (let a = 0; a < n; a += PART[pass]) this.queue.push({ grid: g, from: a, count: Math.min(PART[pass], n - a), pass }); };
    for (const g of order) put(g, 0);
    this.firstPass = this.queue.length;
    for (const g of order) for (let p = 1; p < PASSES.length; p++) put(g, p);
    for (const q of this.queue) if (q.pass === 0) this.left[q.grid]++;
    this.feed();
  }

  /** Two orders per thread: one it works on, one that waits there. */
  private feed() {
    for (let i = 0; i < this.ports.length; i++) {
      let mine = 0;
      for (const j of this.jobs.values()) if (j.port === i) mine++;
      while (mine < 2) {
        const at = this.queue.findIndex((q) => this.owner[q.grid] === i);
        if (at < 0) break;
        const q = this.queue[at];
        this.queue.splice(at, 1);
        const g = this.light!.grids[q.grid], a = (g.at + q.from) * 4, pts = this.pts.slice(a, a + q.count * 4);
        const s0 = PASSES.slice(0, q.pass).reduce((x, y) => x + y, 0);
        this.ask(i, (id) => ({ t: 'bake', id, pts, s0, n: PASSES[q.pass] }), (out) => this.take(q, out));
        mine++;
      }
    }
  }

  private take(q: Task, out: Float32Array) {
    const L = this.light!, g = L.grids[q.grid], n = g.n[0] * g.n[1] * g.n[2];
    this.raw.set(out, (g.at + q.from) * PROBE);
    if (q.pass === 0) this.firstPass--;
    if (--this.left[q.grid] === 0) {
      this.finish(q.grid, q.pass);
      if (q.pass + 1 < PASSES.length) this.left[q.grid] = Math.ceil(n / PART[q.pass + 1]);
      if (q.pass > 0) this.onLight?.(L, q.pass);
    }
    // The first light is shown when every room has it: the house changes at once, not room by room.
    if (this.firstPass === 0 && q.pass === 0) { this.times.first = performance.now() - this.t0; this.onLight?.(L, 0); }
    if (this.firstPass === 0 && this.waitingLight) { this.relight(this.waitingLight); return; }
    this.feed();
    if (!this.busy) this.times.all = performance.now() - this.t0;
  }

  /** From sums to light: gaps are filled from their neighbours, and the few samples of the first passes are evened out. */
  private finish(k: number, pass: number) {
    const L = this.light!, g = L.grids[k], [nx, ny, nz] = g.n, n = nx * ny * nz, ok = this.place.slice(g.at, g.at + n);
    const v = new Float32Array(n * SH), one: Grid = { ...g, at: 0 };
    for (let i = 0; i < n; i++) {
      const r = (g.at + i) * PROBE, w = this.raw[r + 13];
      if (!w || this.raw[r + 12] > w * 0.25) { ok[i] = 0; continue; }
      for (let k = 0; k < 9; k++) { const at = i * SH + Math.floor(k / 3) * 6 + (k % 3); v[at] = (2 * this.raw[r + 14 + k]) / w; v[at + 3] = (2 * this.raw[r + 3 + k]) / w; }
    }
    fillGaps(one, v, SH, ok);
    if (pass === 0) even(v, nx, ny, nz);
    // Two passes tell how far off the light still is.
    const before = this.kept.get(k);
    this.kept.set(k, v);
    L.sh.set(pass && before ? calm(v, before, PASSES[pass] / PASSES[pass - 1], nx, ny, nz) : v, g.at * SH);
  }
  /** The light of each room as the last pass gave it. */
  private kept = new Map<number, Float32Array>();

  private ask(port: number, order: (id: number) => BakeOrder, done: (out: Float32Array) => void) {
    const id = this.next++;
    this.jobs.set(id, { done, gen: this.gen, port });
    this.ports[port].postMessage(order(id));
  }

  private add() {
    const p = this.make();
    this.ports.push(p);
    p.onmessage = (e) => {
      const a = e.data, j = this.jobs.get(a.id);
      if (a.t === 'failed') { if (a.id < 0 || j) this.fail(a.message); return; }
      if (!j) return;
      this.jobs.delete(a.id);
      if (j.gen === this.gen) j.done(a.out);
    };
    p.onerror = (e) => { this.fail(e.message ?? 'worker'); };
  }

  private fail(message: string) { this.stop(); this.light = null; this.onFail?.(message); }

  /** Sends the threads home (their memory with them). */
  stop() {
    this.gen++; this.queue = []; this.jobs.clear(); this.waitingLight = null; this.firstPass = 0;
    for (const p of this.ports) p.terminate();
    this.ports = [];
  }
}

/**
 * Takes the grain out of the light in a room without blurring its shape: what a point has more or less than the points
 * around it stays as far as it is more than chance. How much is chance is seen from the pass before, which had `more`
 * times fewer samples.
 */
export function calm(v: Float32Array, before: Float32Array, more: number, nx: number, ny: number, nz: number): Float32Array {
  const n = nx * ny * nz, out = v.slice(), mean = new Float32Array(SH), off = new Float32Array(n);
  // (The difference of two passes holds the grain of both.)
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < SH; k++) { const d = v[i * SH + k] - before[i * SH + k]; s += d * d; } off[i] = s / (1 + more); }
  for (let c = 0; c < nz; c++) for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) {
    const i = (c * ny + b) * nx + a;
    let all = 0, chance = 0, spread = 0;
    mean.fill(0);
    const around = (fn: (j: number, w: number) => void) => {
      for (let r = -1; r <= 1; r++) for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
        const A = a + p, B = b + q, C = c + r;
        if (A >= 0 && B >= 0 && C >= 0 && A < nx && B < ny && C < nz) fn((C * ny + B) * nx + A, (p ? 1 : 2) * (q ? 1 : 2) * (r ? 1 : 2));
      }
    };
    around((j, w) => { all += w; chance += w * off[j]; for (let k = 0; k < SH; k++) mean[k] += w * v[j * SH + k]; });
    for (let k = 0; k < SH; k++) mean[k] /= all;
    around((j, w) => { for (let k = 0; k < SH; k++) { const d = v[j * SH + k] - mean[k]; spread += w * d * d; } });
    const keep = spread > 0 ? Math.max(0, 1 - chance / spread) : 0;
    for (let k = 0; k < SH; k++) out[i * SH + k] = mean[k] + keep * (v[i * SH + k] - mean[k]);
  }
  return out;
}

/** One step of evening out along every axis (1 : 2 : 1). */
function even(v: Float32Array, nx: number, ny: number, nz: number) {
  const run = (n: number, m1: number, m2: number, at: (i: number, a: number, b: number) => number) => {
    const row = new Float32Array(n * SH);
    if (n < 3) return;
    for (let b = 0; b < m2; b++) for (let a = 0; a < m1; a++) {
      for (let i = 0; i < n; i++) { const p = at(i, a, b) * SH; for (let s = 0; s < SH; s++) row[i * SH + s] = v[p + s]; }
      for (let i = 0; i < n; i++) { const p = at(i, a, b) * SH, l = (i ? i - 1 : 0) * SH, r = (i < n - 1 ? i + 1 : i) * SH; for (let s = 0; s < SH; s++) v[p + s] = row[i * SH + s] * 0.5 + (row[l + s] + row[r + s]) * 0.25; }
    }
  };
  run(nx, ny, nz, (i, a, b) => (b * ny + a) * nx + i);
  run(ny, nx, nz, (i, a, b) => (b * ny + i) * nx + a);
  run(nz, nx, ny, (i, a, b) => (i * ny + b) * nx + a);
}
