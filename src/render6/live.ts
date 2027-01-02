// 6.1: the working mode: decides what a 3D view draws and when, so that it answers at once on a modest computer and
// looks its best when it is left alone.
//   moving   the camera, an object or the light keeps changing: the scene without effects, with as many pixels as the
//            graphics card can fill in time (the rest are enlarged);
//   rest     a moment after the last change: one full frame with everything the chosen quality has;
//   finer    then a series of slightly moved frames is averaged: smooth edges, soft shadows, contact shadows. Any
//            change stops it at once.
// Water and curtains move while someone is at the view and the machine has time for it.

import type { VizEngine } from './engine';

/** How long frames take, and what follows from it: the share of pixels drawn in motion, and whether the level fits. */
export class Pace {
  /** Share of the width and height that is drawn while the view moves. */
  scale = 1;
  /** Time between two pictures of the screen, ms. */
  screen = 16.7;
  readonly goal: number;
  readonly least: number;
  private last: number[] = [];
  private ok = 0; private wait = 45; private tried = 0;
  /** How long the view moved lately, and how much of it too slowly or easily, ms. */
  private slow = 0; private fast = 0; private seen = 0;

  constructor(goal = 12, least = 0.5) { this.goal = goal; this.least = least; }

  /**
   * A frame in motion: how long the graphics card worked on it (null: the browser does not tell), how long it took to
   * describe it (cpu), and the time since the frame before it (more than 3 s: there was a pause). scale: the share it
   * was drawn with.
   */
  add(f: { gpu: number | null; cpu: number; gap: number; scale: number }) {
    if (f.gap > 3000) return;
    this.seen += f.gap;
    // Without the card's own clock: a frame that came late is a busy card, unless the time went into describing it.
    const late = f.gap > this.screen * 1.5 && f.cpu < f.gap * 0.6;
    const cost = f.gpu ?? (late ? Math.max(this.goal * 1.3, f.gap - f.cpu) : null);
    const least = f.scale <= this.least + 0.01, full = f.scale > 0.99;
    if (f.cpu > 34 || (least && (f.gpu !== null ? f.gpu > 28 : late && f.gap > 40))) this.slow += f.gap;
    if (full && f.cpu < 9 && (f.gpu !== null ? f.gpu < 5.5 : f.gap < this.screen * 1.25)) this.fast += f.gap;
    if (Math.abs(f.scale - this.scale) > 0.01) return;
    if (cost === null) {
      // It fits. After a while a little more is tried; when that was too much, the next try waits longer.
      this.last = [];
      if (this.scale < 1 && ++this.ok >= this.wait) { this.ok = 0; this.tried = this.scale; this.set(this.scale + 0.1); }
      return;
    }
    this.ok = 0;
    this.last.push(cost);
    if (this.last.length < 3) return;
    const m = this.last.slice().sort((a, b) => a - b)[this.last.length >> 1];
    if (m > this.goal * 1.15) {
      if (f.gpu === null && this.tried) { this.wait = Math.min(1500, this.wait * 2); this.set(this.tried); this.tried = 0; return; }
      this.set(this.scale * Math.max(0.6, Math.sqrt(this.goal / m)));
    } else if (f.gpu !== null && m < this.goal * 0.78 && this.scale < 1) this.set(this.scale * Math.min(1.25, Math.sqrt((this.goal * 0.95) / m)));
    else if (this.last.length > 8) this.last.shift();
  }

  private set(k: number) {
    this.scale = Math.round(Math.min(1, Math.max(this.least, k)) * 20) / 20;
    this.last = [];
  }

  /** After a movement: −1 = the quality level is too heavy for this machine, 1 = a higher one would fit, 0 = stay. */
  verdict(): -1 | 0 | 1 {
    if (this.slow > 1000 && this.slow > this.seen * 0.5) return -1;
    if (this.fast > 2000 && this.fast > this.seen * 0.9) return 1;
    // Old movements count less and less.
    if (this.seen > 10000) { this.seen /= 2; this.slow /= 2; this.fast /= 2; }
    return 0;
  }
}

type Kind = 'quick' | 'full' | 'fine';
interface Timed { kind: Kind; scale: number; cpu: number; gap: number }

/** Asks the graphics card how long it worked, without waiting for it. */
class Clock {
  private gl: WebGL2RenderingContext;
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private open: { q: WebGLQuery; of: Timed }[] = [];
  private sync: { s: WebGLSync; t: number; of: Timed } | null = null;
  constructor(gl: WebGL2RenderingContext) { this.gl = gl; this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); }

  /** Runs fn (the commands of one frame) under the clock. */
  time(fn: () => void): (of: Timed) => void {
    const { gl, ext } = this, t = performance.now(), q = ext && this.open.length < 4 ? gl.createQuery() : null;
    if (q) gl.beginQuery(ext!.TIME_ELAPSED_EXT, q);
    fn();
    if (q) gl.endQuery(ext!.TIME_ELAPSED_EXT);
    return (of) => {
      if (q) this.open.push({ q, of });
      // One question at a time: a new one for every frame would never be answered while frames follow each other.
      if (of.kind === 'quick' || this.sync) return;
      const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      this.sync = s && { s, t, of };
      gl.flush();
    };
  }

  /** The browser tells the card's own times. */
  get known() { return !!this.ext; }

  /** The card still works on the last full frame. */
  get busy() { return !!this.sync; }

  /** Frames whose time is known by now: ms of the card's own clock, or since the frame was handed over (rough). */
  poll(got: (of: Timed, ms: number, rough: boolean) => void) {
    const { gl, ext } = this;
    if (this.sync && gl.getSyncParameter(this.sync.s, gl.SYNC_STATUS) === gl.SIGNALED) {
      const x = this.sync;
      gl.deleteSync(x.s);
      this.sync = null;
      if (!ext) got(x.of, performance.now() - x.t, true);
    }
    while (ext && this.open.length && gl.getQueryParameter(this.open[0].q, gl.QUERY_RESULT_AVAILABLE)) {
      const x = this.open.shift()!, ms = gl.getQueryParameter(x.q, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(x.q);
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) got(x.of, ms, false);
    }
  }

  reset() { this.open = []; this.sync = null; this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2'); }
}

export interface LiveView {
  /** Before every frame: the camera's range, what the engine must know about the place. */
  before(): void;
  /** After a frame that is shown: labels and rulers over the picture. */
  after(): void;
  /** At rest: a slice of tidying work (about ms long): 'more' to come, 'done' (the picture is drawn once more), or none. */
  idle?(ms: number): 'more' | 'done' | null;
  /** Automatic quality: the level is too heavy (−1), or a higher one would fit (1). */
  level?(dir: -1 | 1): void;
  /** The graphics card still prepares the next picture (true), or it is there (false). */
  waiting?(on: boolean): void;
}

/** Changes that follow each other faster than this are one movement; it ends this long after the last one, ms. */
const STREAM = 130, END = 170;
/** Moving water and curtains stop this long after the last touch of the view, ms (the picture then gets finer). */
const AWAKE = 25000;
/** The page says that the picture is being prepared after this long, and draws in any case after that long, ms. */
const TELL = 300, GIVE_UP = 20000;

/** When someone last dragged or turned the wheel on another part of the page (the plan beside the view), and how long the resting view then leaves the machine to them, ms. */
let beside = -1e9, heard = false;
const LEAVE = 350;
function listen() {
  if (heard || typeof window === 'undefined') return;
  heard = true;
  const note = (e: PointerEvent | WheelEvent) => { if ((e.type === 'wheel' || e.buttons) && !(e.target as HTMLElement | null)?.dataset?.state) beside = performance.now(); };
  for (const k of ['pointerdown', 'pointermove', 'wheel'] as const) window.addEventListener(k, note, { capture: true, passive: true });
}

export class Live {
  readonly pace = new Pace();
  /** The view is changing now. */
  moving = false;
  /** How many frames the resting picture is made of (0: it is not at rest yet). */
  fine = 0;
  /** What a full frame costs, ms (0: not known yet). */
  full = 0;
  /** What the last three took. The first ones also hand programs and pictures to the card: the shortest one counts. */
  private fulls: number[] = [];
  private eng: VizEngine;
  private view: LiveView;
  private clock: Clock;
  private wanted = true; private sharp = false; private stale = false;
  private changed = 0; private run = 0; private drawn = 0; private touched = 0; private worked = -1; private moved = 0;
  /** Seconds of the moving water: it only runs while it is shown moving. */
  private water = 0;
  private gaps: number[] = []; private ticked = 0;
  /** Pictures of the screen so far, the one with the last quick frame, how long that frame kept the machine busy, and when it was done. */
  private n = 0; private quickAt = -9; private lag = 0; private ended = 0;
  private held = 0; private told = false;

  constructor(eng: VizEngine, view: LiveView) {
    this.eng = eng; this.view = view;
    this.clock = new Clock(eng.renderer.getContext() as WebGL2RenderingContext);
    this.touched = performance.now();
    listen();
  }

  /** How often the view was asked to be drawn again: someone moves it, or something in it is another. */
  asked = 0;

  /** The view changed: draw it again. */
  request() {
    const now = performance.now();
    this.asked++;
    // One click often changes two or three things in a row: that is not yet a movement.
    if (!this.wanted) { this.run = now - this.changed < Math.max(STREAM, this.lag * 1.5) ? this.run + 1 : 0; if (this.run >= 3) this.moving = true; }
    this.changed = this.touched = now;
    this.wanted = true;
    this.fine = 0;
  }

  /** Something in the picture got better by itself (a surface or a model's picture came): the resting view shows it when there is time. */
  renew() { this.stale = true; this.eng.dull(); }

  /** The picture that was asked for is there, with everything the level has. */
  get calm() { return !this.wanted && !this.moving && this.sharp && !this.held; }

  /** What was asked for last is on the screen, perhaps not yet with everything. */
  get shown() { return !this.wanted; }

  /** Someone is at the view (the pointer moves over it). */
  touch() { this.touched = performance.now(); }

  /** After the graphics card was reset, or its settings were changed: old measurements mean nothing. */
  reset() { this.clock.reset(); this.full = 0; this.fulls = []; this.pace.scale = 1; this.request(); }

  /** Once per picture of the screen. */
  tick(now: number) {
    const e = this.eng;
    this.clock.poll((of, ms, rough) => {
      if (of.kind === 'quick') this.pace.add({ gpu: ms, cpu: of.cpu, gap: of.gap, scale: of.scale });
      else if (of.kind === 'full') { this.fulls = [...this.fulls.slice(-2), Math.max(ms, rough ? 0 : of.cpu)]; this.full = Math.min(...this.fulls); }
    });
    // The rhythm of the screen (60, 120… pictures a second).
    const d = now - this.ticked;
    this.ticked = now;
    this.n++;
    this.lag = d > 1000 ? 0 : d;
    if (this.quickAt === this.n - 1) this.ended = performance.now();
    if (d > 3 && d < 40 && !this.moving) { this.gaps.push(d); if (this.gaps.length > 40) { this.pace.screen = Math.min(17, this.gaps.sort((a, b) => a - b)[10]); this.gaps = []; } }
    if (e.busy) return;
    // Nothing changed for this long. On a slow machine the frame itself does not count.
    const quiet = performance.now() - Math.max(this.changed, this.ended);
    // The eye still gets used to the light of the room: the movement goes on until it has.
    if (this.moving && e.settling) this.wanted = true;
    if (this.wanted) {
      // On a slow machine even a single change shows a quick frame first.
      const quick = this.moving || (this.full > 50 && this.drawn > 0);
      if (!this.can(now, quick ? 'quick' : 'full')) return;
      this.wanted = false;
      this.frame(now, quick ? 'quick' : 'full');
      this.sharp = !quick;
      return;
    }
    if (this.moving) {
      if (quiet < END) return;
      this.moving = false;
      const v = this.pace.verdict();
      if (v) this.view.level?.(v);
    }
    // The plan beside it is being worked on: what only makes this picture finer waits.
    const leave = performance.now() - beside < LEAVE;
    if (this.stale && !leave && now - this.drawn > Math.max(350, this.full * 4)) { this.sharp = false; this.fine = 0; }
    if (!this.sharp) { if (quiet >= END && this.can(now, 'full')) { this.frame(now, 'full'); this.sharp = true; } return; }
    if (leave) return;
    // Tidying first: what is joined or added then need not be mirrored twice.
    const tidy = !!this.view.idle && this.worked !== this.changed;
    if (tidy && quiet > 350) {
      const w = this.view.idle!(6);
      if (w !== 'more') this.worked = this.changed;
      if (w === 'done') { this.sharp = false; this.fine = 0; }
      if (w) return;
    }
    // What shiny things in the room mirror: one side of its picture after the other, then the view once more with it.
    if (quiet > 150 && e.mirrorLeft && !(tidy && quiet <= 350)) {
      if (!this.clock.busy && e.ready('full') && e.mirrorStep()) { this.sharp = false; this.fine = 0; }
      return;
    }
    // Moving water and curtains, for as long as someone looks and at most half of the time.
    if (e.animated && !document.hidden && this.full < 45 && now - this.touched < AWAKE) {
      const step = Math.max(32, this.full * 2);
      if (now - this.drawn >= step - 2 && !this.clock.busy) { this.water += Math.min(0.1, (now - this.drawn) / 1000); this.fine = 0; this.frame(now, 'full'); }
      return;
    }
    // Too slow to be made finer, or only the loading at the start? Once or twice more tells.
    if (this.full >= 400 && this.fulls.length < 3 && quiet > 600 && !this.clock.busy && this.can(now, 'full')) { this.frame(now, 'full'); return; }
    if (this.fine < e.q.rest && this.full < 400 && quiet > 260 && !this.clock.busy && e.ready('fine')) this.frame(now, 'fine');
  }

  /** Are the programs of this frame ready? If not, the last picture stays, and after a moment the view says why. */
  private can(now: number, kind: Kind): boolean {
    if (!this.eng.ready(kind) && !(this.held && now - this.held > GIVE_UP)) {
      this.held ||= now;
      if (!this.told && now - this.held > TELL) { this.told = true; this.view.waiting?.(true); }
      return false;
    }
    if (this.told) this.view.waiting?.(false);
    this.held = 0; this.told = false;
    return true;
  }

  private frame(now: number, kind: Kind) {
    const e = this.eng, scale = kind === 'quick' ? this.pace.scale : 1, t0 = performance.now();
    const since = now - this.moved, gap = this.quickAt === this.n - 1 ? since : 1e4;
    if (kind === 'quick') { this.quickAt = this.n; if (since < 200) this.water += since / 1000; }
    this.view.before();
    e.clock = this.water;
    const of = this.clock.time(() => {
      if (kind === 'quick') e.renderQuick(scale);
      else if (kind === 'full') e.render();
      // The first few averaged frames are not shown: they are not yet better than the full frame on the screen.
      else e.refine(this.fine, this.fine >= 3 || this.fine === e.q.rest - 1);
    });
    e.clock = null;
    const cpu = performance.now() - t0;
    of({ kind, scale, cpu, gap });
    if (kind === 'fine') this.fine++;
    else {
      this.drawn = now;
      if (kind === 'quick') this.moved = now; else this.stale = false;
      this.view.after();
      if (kind === 'quick' && !this.clock.known) this.pace.add({ gpu: null, cpu, gap, scale });
    }
    // For tests and for a look at how a machine copes.
    Object.assign(e.canvas.dataset, { state: kind === 'quick' ? 'moving' : kind === 'full' ? 'rest' : `fine ${this.fine}/${e.q.rest}`, scale: String(scale), full: this.full.toFixed(0), light: e.lighting ? 'coming' : 'here', baked: String(e.baked), calls: String(e.stats.calls), triangles: String(e.stats.triangles) });
  }
}
