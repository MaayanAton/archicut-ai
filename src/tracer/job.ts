// 6.1: one professional render from start to finish: it hands the picture out to the threads in tiles, first a quick
// small look (which also measures the light and the computer's speed), then round after round of finer sampling where
// the picture still needs it, and at the end the cleaning. It can pause, finish early with what there is, or stop.

import type { TraceCamera, TraceScene } from './core';
import { lightScale } from './denoise';
import { Film } from './film';
import { halfTable } from './half';
import { Picture, castOf, meter, prepare, type Aids, type Cast } from './picture';
import type { Answer, Order } from './worker';

/** A web worker, or something that acts like one (tests). */
export interface Thread { postMessage(o: Order, move?: Transferable[]): void; onmessage: ((e: { data: Answer }) => void) | null; onerror?: ((e: unknown) => void) | null; terminate(): void }

export interface JobSpec {
  w: number; h: number;
  scene: TraceScene;
  /** The camera for a picture of a given size (same shape as w × h). */
  camera(w: number, h: number): TraceCamera;
  /** The background of a part of a picture of W × H pixels: light, 3 numbers per pixel, rows from the top. */
  plate(W: number, H: number, x: number, y: number, w: number, h: number): Float32Array | null;
  /** Most samples per pixel, and how settled a spot must be before it needs no more. */
  samples: number; settle: number;
  /** Most bounces of light. */
  depth: number;
  threads: number; spawn(): Thread;
  /** The cleaning network's weights, or null for a picture with its natural grain. */
  weights: Promise<Uint8Array> | null;
  /** Most pixels held at full detail at once; larger pictures are made in bands of rows. */
  band?: number;
  /** The exposure is measured on the picture; how much of it is used (a dark room looks darker than a lit one), and how far it goes at most (night stays night). */
  dim?: number; most?: number;
}

export type Phase = 'scene' | 'look' | 'render' | 'clean' | 'done' | 'failed' | 'stopped';

/** Longest side of the quick look, px. */
const LOOK = 512;
const TILE = 64;
/** Rows (and columns) around a tile that the cleaning needs to see. */
const EDGE = 64;
const BAND = 4_300_000;

/** A piece of work; its order is written when a thread is free for it (large tiles do not pile up in memory). */
interface Task { make(): Order; done(px: Float32Array, ms: number): void }
interface Slot { th: Thread; tasks: Map<number, Task>; ready: boolean; dead: boolean }

const pause = () => new Promise<void>((r) => { setTimeout(r, 0); });

export class RenderJob {
  readonly spec: JobSpec;
  phase: Phase = 'scene';
  error = '';
  /** The finished (or growing) picture, and the quick small one. */
  readonly pic: Picture;
  look: Picture | null = null;
  exposure = 1;
  /** The tint of the light (see castOf). */
  cast: Cast = [0, 0];
  aids: Aids | null = null;
  /** Share of the work done (0…1), estimated time left (ms), time worked so far (ms, without pauses). */
  progress = 0; left = 0; worked = 0;
  /** Average samples per pixel so far, threads at work, and rows finished for good. */
  spp = 0; threads = 0;
  paused = false;
  /** Called when something changed; tiles come with the part of `pic` that is new. */
  onChange: () => void = () => {};
  onTile: (x: number, y: number, w: number, h: number) => void = () => {};

  private slots: Slot[] = [];
  private queue: Task[] = [];
  private nextId = 1;
  private hurry = false;
  private stopped = false;
  private began = 0;
  /** Speed of one thread: pixels × samples per ms, and cleaned pixels per ms. */
  private rate = 0; private cleanRate = 0;
  private scale = 1;
  /** Most threads that worked together, and average samples per pixel over all bands so far. */
  private crew = 1; private total = 0;
  private wake: (() => void) | null = null;

  constructor(spec: JobSpec) { this.spec = spec; this.pic = new Picture(spec.w, spec.h); }

  // ------------------------------------------------------------ control

  pause() { if (this.paused || this.over) return; this.paused = true; this.clock(); this.onChange(); }
  resume() { if (!this.paused) return; this.paused = false; this.began = performance.now(); this.pump(); this.onChange(); }
  /** Finish soon: what is already good stays, the rest gets the least it needs, and the picture is cleaned. */
  finish() { this.hurry = true; if (this.paused) this.resume(); this.onChange(); }
  stop() {
    if (this.over) return;
    this.stopped = true; this.phase = 'stopped';
    this.close(); this.onChange();
  }
  get over() { return this.phase === 'done' || this.phase === 'failed' || this.phase === 'stopped'; }
  /** Stopped or broken: whatever was waiting must not go on. */
  private gone() { return this.stopped || this.phase === 'failed'; }

  /** What was measured: pixels × samples per ms and cleaned pixels per ms of all threads together, and the share of samples used. */
  speed(): { paint: number; wash: number; used: number } { return { paint: this.rate * this.crew, wash: (this.cleanRate || 1) * this.crew, used: Math.min(1, this.total / this.spec.samples) }; }

  private clock() { if (this.began) { this.worked += performance.now() - this.began; this.began = 0; } }
  private close() {
    this.clock();
    for (const s of this.slots) s.th.terminate();
    this.slots = []; this.queue = [];
    this.wake?.();
  }

  // ------------------------------------------------------------ threads

  private start(): Promise<void> {
    const { scene, threads, spawn, depth } = this.spec;
    return new Promise((ok, no) => {
      let waiting = threads;
      const settled = () => { if (--waiting === 0) { if (this.slots.some((s) => s.ready)) ok(); else no(new Error('memory')); } };
      for (let k = 0; k < threads; k++) {
        const s: Slot = { th: spawn(), tasks: new Map(), ready: false, dead: false };
        this.slots.push(s);
        const drop = () => {
          if (s.dead) return;
          const was = s.ready;
          s.dead = true; s.ready = false; s.th.terminate();
          this.threads = this.slots.filter((x) => x.ready).length;
          // Its open tiles go back to the others.
          this.queue.unshift(...s.tasks.values()); s.tasks.clear();
          if (!was) settled(); else if (!this.threads) this.fail('memory'); else this.pump();
        };
        s.th.onmessage = ({ data }) => {
          if (data.t === 'ready') { s.ready = true; this.threads++; this.crew = Math.max(this.crew, this.threads); settled(); }
          else if (data.t === 'failed') drop();
          else {
            const task = s.tasks.get(data.id);
            s.tasks.delete(data.id);
            this.pump();
            if (task && !this.gone()) task.done(data.px, data.ms);
          }
        };
        s.th.onerror = drop;
        // Bounced light is remembered in cells of 16 cm; every thread gets a copy of the scene.
        s.th.postMessage({ t: 'scene', scene, clamp: 20, depth, seed: k + 1, cell: 160 });
      }
    });
  }

  private fail(message: string) { if (this.over) return; this.error = message; this.phase = 'failed'; this.close(); this.onChange(); }

  private pump() {
    if (this.paused) return;
    for (let deep = 1; deep <= 2; deep++) for (const s of this.slots) {
      if (!s.ready || s.tasks.size >= deep || !this.queue.length) continue;
      const t = this.queue.shift()!, id = this.nextId++;
      s.tasks.set(id, t);
      s.th.postMessage({ ...t.make(), id } as Order);
    }
  }

  private broadcast(o: Order) { for (const s of this.slots) if (s.ready) s.th.postMessage(o); }

  /** Runs tasks and waits for all of them. */
  private all(list: Task[]): Promise<void> {
    if (!list.length) return Promise.resolve();
    return new Promise((ok) => {
      let open = list.length;
      this.wake = ok;
      this.queue.push(...list.map((t) => ({ make: t.make, done: (px: Float32Array, ms: number) => { t.done(px, ms); if (--open === 0) ok(); } })));
      this.pump();
    });
  }

  // ------------------------------------------------------------ the work

  async run(): Promise<void> {
    this.began = performance.now();
    try {
      await this.work();
      if (this.gone()) return;
      this.phase = 'done'; this.progress = 1; this.left = 0;
      this.close();
    } catch (e) { if (!this.gone()) { console.error(e); this.fail(e instanceof Error ? e.message : String(e)); } }
    this.onChange();
  }

  private async work() {
    const spec = this.spec, { w, h } = spec;
    this.phase = 'scene'; this.onChange();
    const crew = this.start();
    const lk = Math.min(1, LOOK / Math.max(w, h)), lw = Math.max(16, Math.round(w * lk)), lh = Math.max(16, Math.round(h * lk));
    const small = new Picture(lw, lh), bg = spec.plate(lw, lh, 0, 0, lw, lh);
    if (bg) small.put(0, 0, lw, lh, bg);
    // The background: made now, while the 3D view still shows the same place and hour, in strips.
    for (let y = 0; y < h && !this.gone(); y += 512) for (let x = 0; x < w; x += 2048) {
      const tw = Math.min(2048, w - x), th = Math.min(512, h - y), p = spec.plate(w, h, x, y, tw, th);
      if (p) this.pic.put(x, y, tw, th, p);
      await pause();
    }
    await crew;
    if (this.gone()) return;
    if (spec.weights) { const data = await spec.weights; if (this.gone()) return; this.broadcast({ t: 'weights', data }); }

    await this.quickLook(small);
    if (this.gone()) return;

    this.phase = 'render';
    this.broadcast({ t: 'camera', camera: spec.camera(w, h), train: 0 });
    const bandH = Math.max(64, Math.floor((spec.band ?? BAND) / w)), bands = Math.max(1, Math.ceil(h / bandH));
    // Rows of background just above the next band: this band's result is about to replace them.
    let above: Uint16Array | null = null;
    for (let b = 0; b < bands; b++) {
      const y0 = Math.round((b * h) / bands), y1 = Math.round(((b + 1) * h) / bands), t0 = Math.max(0, y0 - EDGE), t1 = Math.min(h, y1 + EDGE);
      const plate = this.pic.px.slice(t0 * w * 3, t1 * w * 3);
      if (above) plate.set(above, 0);
      above = this.pic.px.slice(Math.max(0, y1 - EDGE) * w * 3, y1 * w * 3);
      const film = new Film(w, t1 - t0, plate);
      film.exposure = this.exposure;
      await this.band(film, t0, y0, y1, b / bands, 1 / bands);
      if (this.gone()) return;
    }
  }

  /** A small picture in a few seconds: something to look at, the exposure, and the speed of this computer. */
  private async quickLook(small: Picture) {
    const { spec } = this, { w, h } = small;
    this.phase = 'look'; this.onChange();
    const film = new Film(w, h, small.px.slice()), n = 8;
    this.broadcast({ t: 'camera', camera: spec.camera(w, h), train: 60000 });
    let busy = 0;
    const tiles = order(w, h, 48);
    await this.all(tiles.map((q) => ({
      make: () => ({ t: 'tile', id: 0, ...q, s0: 0, n, skip: null }),
      done: (px, ms) => { busy += ms; film.add(q.x, q.y, q.w, q.h, n, px, false); },
    })));
    if (this.gone()) return;
    this.rate = (w * h * n) / Math.max(1, busy);
    let cleanMs = 0;
    // One brightness scale for all tiles and bands, so that none of them differs from its neighbours.
    this.scale = lightScale(film);
    const light = new Picture(w, h);
    if (spec.weights) {
      await this.clean(film, 0, h, (x, y, tw, th, rgb, m, ms) => { cleanMs += ms; light.put(x, y, tw, th, rgb, m); });
      if (this.gone()) return;
      this.cleanRate = (w * h) / Math.max(1, cleanMs);
    } else light.put(0, 0, w, h, film.features(0, 0, w, h), undefined, 9);
    // The exposure is measured on the whole picture, and then decides how its edges are mixed.
    const H = halfTable(), over = () => small.put(0, 0, w, h, film.overPlate(0, 0, w, h, Float32Array.from(light.px, (v) => H[v])));
    over();
    this.exposure = film.exposure = Math.min(meter(small) * (this.spec.dim ?? 1), this.spec.most ?? Infinity);
    over();
    this.look = small;
    this.cast = castOf(small, film, this.exposure);
    this.aids = prepare(small, this.exposure, this.cast);
    this.estimate(0, 0);
    this.onChange();
  }

  /** Time left, from the speed measured so far. done, of: samples of the current band; share: part of the picture before it. */
  private estimate(share: number, inBand: number) {
    const { w, h, samples, weights } = this.spec, n = Math.max(1, this.threads), px = w * h;
    const paint = (px * samples) / (this.rate * n), wash = weights ? (px * 1.6) / (this.cleanRate * n) : 0, all = paint + wash;
    this.progress = Math.min(0.999, share + inBand);
    this.left = all * (1 - this.progress);
  }

  /** Rows t0 … of the picture at full detail: `film` holds them with a border, y0 … y1 are the band's own. */
  private async band(film: Film, t0: number, y0: number, y1: number, share: number, part: number) {
    const { spec } = this, w = film.w, h = film.h, px = w * h;
    const tiles = order(w, h, TILE), skips = new Map<number, Uint8Array>();
    const cleanPart = spec.weights ? Math.min(0.5, (1.6 / this.cleanRate) / (spec.samples / this.rate + 1.6 / this.cleanRate)) : 0;
    const before = this.total;
    let s0 = 0, round = 0, spent = 0;
    this.phase = 'render';
    for (const step of rounds(spec.samples)) {
      if (this.gone()) return;
      // "Finish now": every spot has at least one good round.
      if (this.hurry && s0 >= 4) break;
      const open = tiles.map((_, i) => i).filter((i) => { const s = skips.get(i); return !s || s.includes(0); });
      if (!open.length) break;
      let doneTiles = 0;
      const odd = round % 2 === 1, at = s0;
      await this.all(open.map((i) => ({
        // The threads know the whole picture's rows; the film starts at row t0 of it.
        make: () => ({ t: 'tile', id: 0, ...tiles[i], y: tiles[i].y + t0, s0: at, n: step, skip: skips.get(i) ?? null }),
        done: (data, ms) => {
          const q = tiles[i];
          film.add(q.x, q.y, q.w, q.h, step, data, odd, skips.get(i));
          const live = skips.get(i) ? 1 - skips.get(i)!.reduce((a, v) => a + v, 0) / skips.get(i)!.length : 1;
          this.rate += ((q.w * q.h * step * live) / Math.max(0.1, ms) - this.rate) * 0.01;
          spent += (q.w * q.h * step * live) / px;
          this.show(film, q.x, q.y, q.w, q.h, t0, y0, y1);
          doneTiles++;
          this.spp = spent; this.total = before + spent * part;
          this.estimate(share, part * (1 - cleanPart) * Math.min(1, (at + (step * doneTiles) / open.length) / spec.samples));
          this.onChange();
        },
      })));
      s0 += step; round++;
      if (s0 >= 16 && s0 < spec.samples && round >= 2) this.settled(film, tiles, skips);
    }
    if (this.gone() || !spec.weights) return;
    this.phase = 'clean'; this.onChange();
    let n = 0;
    await this.clean(film, y0 - t0, y1 - t0, (x, y, tw, th, rgb, m, _ms, of) => {
      this.pic.put(x, t0 + y, tw, th, film.overPlate(x, y, tw, th, rgb), m);
      this.onTile(x + m.l, t0 + y + m.t, tw - m.l - m.r, th - m.t - m.b);
      n++;
      this.estimate(share, part * (1 - cleanPart + (cleanPart * n) / of));
      this.onChange();
    });
    if (part < 1) this.phase = 'render';
  }

  /** Puts the current state of a tile into the picture (only the band's own rows). */
  private show(film: Film, x: number, y: number, w: number, h: number, t0: number, y0: number, y1: number) {
    const a = Math.max(y, y0 - t0), b = Math.min(y + h, y1 - t0);
    if (b <= a) return;
    this.pic.put(x, t0 + a, w, b - a, film.view(x, a, w, b - a));
    this.onTile(x, t0 + a, w, b - a);
  }

  /** Marks the blocks that are settled: they, and all their neighbours, are close enough to their final look. */
  private settled(film: Film, tiles: Area[], skips: Map<number, Uint8Array>) {
    const bw = Math.ceil(film.w / 8), bh = Math.ceil(film.h / 8), e = new Float32Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) e[y * bw + x] = film.noise(x, y, this.exposure);
    tiles.forEach((q, i) => {
      const w = (q.w + 7) >> 3, h = (q.h + 7) >> 3, s = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const cx = (q.x >> 3) + x, cy = (q.y >> 3) + y;
        let m = e[cy * bw + cx];
        for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const xx = cx + k, yy = cy + j; if (xx >= 0 && yy >= 0 && xx < bw && yy < bh) m = Math.max(m, e[yy * bw + xx] * 0.6); }
        s[y * w + x] = m < this.spec.settle ? 1 : 0;
      }
      skips.set(i, s);
    });
  }

  /** Cleans rows a … b of a film in overlapping tiles (light only, without the background); m is the border of a tile that belongs to its neighbours. */
  private async clean(film: Film, a: number, b: number, take: (x: number, y: number, w: number, h: number, rgb: Float32Array, m: Border, ms: number, of: number) => void) {
    const { w, h } = film, scale = this.scale;
    const nx = Math.max(1, Math.round(w / 480)), ny = Math.max(1, Math.round((b - a) / 480)), parts: (Area & { m: Border })[] = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x0 = Math.round((i * w) / nx), x1 = Math.round(((i + 1) * w) / nx), y0 = a + Math.round((j * (b - a)) / ny), y1 = a + Math.round(((j + 1) * (b - a)) / ny);
      const X0 = Math.max(0, x0 - EDGE), X1 = Math.min(w, x1 + EDGE), Y0 = Math.max(0, y0 - EDGE), Y1 = Math.min(h, y1 + EDGE);
      parts.push({ x: X0, y: Y0, w: X1 - X0, h: Y1 - Y0, m: { l: x0 - X0, t: y0 - Y0, r: X1 - x1, b: Y1 - y1 } });
    }
    await this.all(parts.map((q) => ({
      make: () => ({ t: 'clean', id: 0, px: film.features(q.x, q.y, q.w, q.h), w: q.w, h: q.h, scale }),
      done: (rgb, ms) => take(q.x, q.y, q.w, q.h, rgb, q.m, ms, parts.length),
    })));
  }
}

interface Area { x: number; y: number; w: number; h: number }
interface Border { l: number; t: number; r: number; b: number }

/** Tiles of a picture from the middle outwards (their corners lie on the 8 × 8 blocks). */
export function order(w: number, h: number, size: number): Area[] {
  const out: Area[] = [];
  for (let y = 0; y < h; y += size) for (let x = 0; x < w; x += size) out.push({ x, y, w: Math.min(size, w - x), h: Math.min(size, h - y) });
  const d = (q: Area) => Math.hypot(q.x + q.w / 2 - w / 2, (q.y + q.h / 2 - h / 2) * 1.3);
  return out.sort((a, b) => d(a) - d(b));
}

/** Samples of every round up to a total: small rounds first (a quick first picture), then larger ones. */
export function rounds(total: number): number[] {
  const out: number[] = [];
  let n = 0;
  for (const s of [4, 4, 8, 16]) { if (n >= total) break; const k = Math.min(s, total - n); out.push(k); n += k; }
  while (n < total) { const k = Math.min(32, total - n); out.push(k); n += k; }
  return out;
}
