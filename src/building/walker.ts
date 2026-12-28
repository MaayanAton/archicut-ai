// 6.1: someone who walks through the project. Two ways of moving: by the keys (soft starts and stops, walls and steps
// from walk.ts), and along a way that was found (WalkPath): there every moment is worked out beforehand, so that a walk
// is smooth, looks the same each time, and can be filmed frame by frame.
// Millimetres, seconds, radians; z of a pose is the height of the eyes.

import { type Place, type WalkWorld } from './walk';

export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number }
export type Point3 = [number, number, number];

/** A piece of a walk: the way to a place, what to look at there, and for how long. */
export interface Leg { way: Place[]; look?: Point3; stay?: number }

export interface PathOpts {
  /** Eyes over the feet, mm. */ eye: number;
  /** mm a second. */ speed: number;
  /** Where the walker looks, and how fast it goes, when the way begins. */ yaw?: number; pitch?: number; v?: number; z?: number;
}

/** Steps of the way, mm; and of time, a second's part. */
const DS = 50, RATE = 60;
/** The way is rounded over this length to both sides, but moves no farther than CUT from the line that was found. */
const ROUND = 350, CUT = 130;
/** How far ahead one looks when walking, mm. */
const AHEAD = 1400;
/** Turning, radians a second: at most, and where the way is followed around a corner. */
const TURN = 1.6, CORNER = 1.2;

const TAU = Math.PI * 2;
/** The angle nearest to `to` that is the same direction as `a`. */
export const nearAngle = (a: number, to: number) => a + Math.round((to - a) / TAU) * TAU;
const smooth = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

/** A value that follows another one softly (a damped spring without swinging), never faster than `most` a second. */
class Follow {
  v = 0;
  x: number;
  private readonly time: number;
  private readonly most: number;
  constructor(x: number, time: number, most: number) { this.x = x; this.time = time; this.most = most; }
  to(goal: number, dt: number): number {
    const w = 2 / this.time, e = Math.exp(-w * dt), d = Math.max(-this.most * this.time, Math.min(this.most * this.time, this.x - goal)), g = this.x - d, k = (this.v + w * d) * dt;
    this.v = (this.v - w * k) * e;
    this.x = g + (d + k) * e;
    return this.x;
  }
}

/** A walk along a way, from the first moment to the last. */
export class WalkPath {
  /** Length, seconds. */
  readonly end: number;
  /** When the end of each leg is reached (before standing there), seconds. */
  readonly marks: number[] = [];
  /** Length of the way, mm. */
  readonly length: number;
  /** Where it ends (the feet). */
  readonly last: Place;
  /** x, y, z, yaw, pitch, sixty times a second. */
  private readonly m: Float64Array;

  constructor(legs: Leg[], o: PathOpts) {
    const out: number[] = [], first = legs[0]?.way[0] ?? { x: 0, y: 0, z: 0 };
    const yaw = new Follow(o.yaw ?? firstYaw(legs) ?? 0, 0.36, TURN), pitch = new Follow(o.pitch ?? -0.05, 0.45, 1.2), dt = 1 / RATE;
    // (Whoever is not yet at the height of the way's first place comes to it softly.)
    let v = o.v ?? 0, lift = (o.z ?? first.z + o.eye) - first.z - o.eye, len = 0;
    for (const leg of legs) {
      const L = line(leg.way), { n, S } = L, end = leg.look, at = { x: L.x[n - 1], y: L.y[n - 1], z: L.z[n - 1] };
      len += S;
      const top = L.slope.map((q, i) => Math.min(o.speed * (1 - Math.min(0.5, Math.abs(q) * 0.75)), Math.max(o.speed * 0.3, CORNER / Math.max(1e-6, L.bend[i]))));
      const acc = o.speed * 1.1, brake = o.speed * 0.8;
      // Slower in good time before every corner, and at the end.
      top[n - 1] = Math.min(top[n - 1], 40);
      for (let i = n - 2; i >= 0; i--) top[i] = Math.min(top[i], Math.sqrt(top[i + 1] ** 2 + 2 * brake * L.ds));
      const lookFrom = (x: number, y: number, z: number): [number, number] => (end ? [Math.atan2(end[1] - y, end[0] - x), Math.atan2(end[2] - z, Math.hypot(end[0] - x, end[1] - y))] : [L.yaw[n - 1], -0.05]);
      let s = 0;
      const put = () => {
        const [x, y, z] = L.at(s);
        lift *= Math.exp(-dt / 0.25);
        const eyes = z + o.eye + lift, left = S - s;
        // Where the way goes a little farther on; at the end, what there is to see.
        const [ax, ay] = L.at(Math.min(S, s + Math.max(500, Math.min(AHEAD, left)))), far = Math.hypot(ax - x, ay - y);
        let goal = far > 120 ? Math.atan2(ay - y, ax - x) : L.yaw[n - 1], tilt = -0.05 + Math.atan(L.rise(s)) * 0.42;
        const near = end ? smooth(1 - (left - 250) / 1500) : 0;
        if (near) { const [a, b] = lookFrom(x, y, eyes); goal = nearAngle(goal, yaw.x); goal += (nearAngle(a, goal) - goal) * near; tilt += (b - tilt) * near; }
        yaw.to(nearAngle(goal, yaw.x), dt); pitch.to(tilt, dt);
        out.push(x, y, eyes, yaw.x, pitch.x);
        // One does not walk sideways: first a turn, then on.
        const off = Math.abs(nearAngle(L.dir(s), yaw.x) - yaw.x);
        return near > 0.3 ? 1 : Math.max(0.06, Math.min(1, (Math.cos(off) + 0.15) / 1.05));
      };
      if (S > 1) for (let guard = 0; s < S - 0.5 && guard < 60 * 1200; guard++) {
        const face = put(), i = Math.min(n - 2, Math.floor(s / L.ds)), k = s / L.ds - i;
        v = Math.max(30, Math.min(v + acc * dt, Math.sqrt(top[i] ** 2 + (top[i + 1] ** 2 - top[i] ** 2) * k) * face));
        s = Math.min(S, s + v * dt);
      }
      s = S; v = 0;
      this.marks.push(out.length / 5 / RATE);
      // Standing there: the turn comes to its end, then a look to both sides.
      const stay = leg.stay ?? 0, [ya, pa] = lookFrom(at.x, at.y, at.z + o.eye), from = yaw.x, side = Math.sign(nearAngle(ya, from) - from) || 1;
      for (let t = 0, still = 0; t < 4 + stay; t += dt) {
        if (end || stay) { yaw.to(nearAngle(ya, yaw.x) + side * 0.34 * Math.sin((Math.min(1, still / Math.max(0.1, stay)) * TAU)), dt); pitch.to(pa, dt); } else { yaw.to(yaw.x, dt); pitch.to(pitch.x, dt); }
        lift *= Math.exp(-dt / 0.25);
        out.push(at.x, at.y, at.z + o.eye + lift, yaw.x, pitch.x);
        const calm = Math.abs(yaw.v) < 0.02 && Math.abs(pitch.v) < 0.02 && Math.abs(lift) < 1;
        if (still > 0 || calm) still += dt;
        if (still > 0 && (still >= stay)) { if (calm || still > stay + 1) break; }
      }
    }
    this.length = len;
    const l = legs[legs.length - 1]?.way;
    this.last = l?.[l.length - 1] ?? first;
    this.m = Float64Array.from(out);
    this.end = Math.max(0, out.length / 5 - 1) / RATE;
  }

  at(t: number): Pose {
    const n = this.m.length / 5, f = Math.max(0, Math.min(n - 1, t * RATE)), i = Math.min(n - 2, Math.floor(f)), k = f - i, { m } = this;
    if (n < 2) return { x: m[0] ?? 0, y: m[1] ?? 0, z: m[2] ?? 0, yaw: m[3] ?? 0, pitch: m[4] ?? 0 };
    const q = (j: number) => m[i * 5 + j] + (m[i * 5 + 5 + j] - m[i * 5 + j]) * k;
    return { x: q(0), y: q(1), z: q(2), yaw: q(3), pitch: q(4) };
  }
}

const firstYaw = (legs: Leg[]): number | null => {
  for (const { way } of legs) for (const p of way) { const a = way[0]; if (Math.hypot(p.x - a.x, p.y - a.y) > 300) return Math.atan2(p.y - a.y, p.x - a.x); }
  return null;
};

/** Even steps along a row of places: their number, and how long one is. */
function even(P: { x: ArrayLike<number>; y: ArrayLike<number>; z: ArrayLike<number> }) {
  const m = P.x.length, cum = new Float64Array(m);
  for (let i = 1; i < m; i++) cum[i] = cum[i - 1] + Math.hypot(P.x[i] - P.x[i - 1], P.y[i] - P.y[i - 1]);
  const S = m ? cum[m - 1] : 0, n = Math.max(2, Math.round(S / DS) + 1), ds = S / (n - 1), x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n);
  for (let i = 0, q = 0; i < n; i++) {
    const s = i * ds;
    while (q < m - 2 && cum[q + 1] < s) q++;
    const e = Math.min(m - 1, q + 1), k = e > q ? Math.max(0, Math.min(1, (s - cum[q]) / (cum[e] - cum[q] || 1))) : 0;
    x[i] = P.x[q] + (P.x[e] - P.x[q]) * k; y[i] = P.y[q] + (P.y[e] - P.y[q]) * k; z[i] = P.z[q] + (P.z[e] - P.z[q]) * k;
  }
  return { x, y, z, n, ds, S };
}

/** The way as an even row of places without corners, with its direction, bends and slope. */
function line(way: Place[]) {
  const raw = even({ x: way.map((p) => p.x), y: way.map((p) => p.y), z: way.map((p) => p.z) });
  // The mean of the places around, twice; the window closes toward the ends, which stay where they are.
  const mean = (A: Float64Array, half: number) => {
    const n = A.length, sum = new Float64Array(n + 1), B = new Float64Array(n), h = raw.ds > 0 ? Math.round(half / raw.ds) : 0;
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + A[i];
    for (let i = 0; i < n; i++) { const w = Math.min(h, i, n - 1 - i); B[i] = (sum[i + w + 1] - sum[i - w]) / (2 * w + 1); }
    return B;
  };
  const round = { x: mean(mean(raw.x, ROUND), ROUND), y: mean(mean(raw.y, ROUND), ROUND), z: mean(mean(raw.z, 300), 200) };
  for (let i = 0; i < raw.n; i++) { const dx = round.x[i] - raw.x[i], dy = round.y[i] - raw.y[i], d = Math.hypot(dx, dy); if (d > CUT) { round.x[i] = raw.x[i] + (dx * CUT) / d; round.y[i] = raw.y[i] + (dy * CUT) / d; } }
  const { x, y, z, n, S, ds: one } = even(round), ds = one || 1;
  const yaw = new Float64Array(n), bend = new Float64Array(n), slope = new Float64Array(n), r = Math.max(1, Math.round(150 / DS)), up = Math.round(400 / DS);
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = x[b] - x[a], dy = y[b] - y[a]; yaw[i] = Math.hypot(dx, dy) > 0.01 ? nearAngle(Math.atan2(dy, dx), i ? yaw[i - 1] : 0) : i ? yaw[i - 1] : 0; }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - r), b = Math.min(n - 1, i + r), c = Math.max(0, i - up), e = Math.min(n - 1, i + up);
    bend[i] = Math.abs(yaw[b] - yaw[a]) / Math.max(1, (b - a) * ds);
    slope[i] = (z[e] - z[c]) / Math.max(1, (e - c) * ds);
  }
  const mix = (A: Float64Array, s: number) => { const f = Math.max(0, Math.min(n - 1, s / ds)), i = Math.min(n - 2, Math.floor(f)); return A[i] + (A[i + 1] - A[i]) * (f - i); };
  return {
    x, y, z, yaw, n, ds, S, bend: Array.from(bend), slope: Array.from(slope),
    at: (s: number): Point3 => [mix(x, s), mix(y, s), mix(z, s)],
    dir: (s: number) => mix(yaw, s),
    /** How steep it is a little farther on. */
    rise: (s: number) => mix(slope, s + 500),
  };
}

// ---------------------------------------------------------------- the walker

/** What the keys and buttons say. */
export type Move = 'f' | 'b' | 'l' | 'r' | 'tl' | 'tr' | 'u' | 'd' | 'run';

/** How soon the walker reaches its speed, turns, and has its eyes at the height of the next step, seconds. */
const START = 0.12, SPIN = 0.1, RISE = 0.13;

export class Walker {
  /** Where the feet are. */
  feet: Place = { x: 0, y: 0, z: 0 };
  /** Height of the eyes (it follows the feet softly). */
  eyes = 1600;
  yaw = 0;
  pitch = 0;
  /** Eyes over the feet, mm; speed, mm a second. */
  eye = 1600;
  speed = 1400;
  /** Through the air, and through walls. */
  fly = false;
  /** Furniture stops the walker. */
  things = true;
  world: WalkWorld | null = null;
  readonly keys = new Set<Move>();
  path: WalkPath | null = null;
  /** Where on the path, seconds; and the speed and the height of the eyes it was made for. */
  t = 0;
  private made = { speed: 1400, eye: 1600 };
  /** A path that waits. */
  paused = false;
  /** Called when a path has come to its end. */
  onEnd: (() => void) | null = null;
  private vx = 0; private vy = 0; private vz = 0; private spin = 0;
  /** A look aside while walking along a path. */
  private aside = { yaw: 0, pitch: 0, rest: 0 };
  /** The eyes come down (from flying) or up: how soon. */
  private settle = RISE;

  /** Puts the walker somewhere at once: the eyes are exactly there. */
  place(p: { x: number; y: number; z: number }, yaw: number, pitch: number) {
    this.stop();
    this.eyes = p.z; this.yaw = yaw; this.pitch = pitch;
    this.feet = { x: p.x, y: p.y, z: this.world ? this.world.below(p.x, p.y, p.z) : p.z - this.eye };
    // (A saved view keeps the height it was taken from.)
    this.settle = 0;
  }

  get pose(): Pose { return { x: this.feet.x, y: this.feet.y, z: this.eyes, yaw: this.yaw + this.aside.yaw, pitch: Math.max(-1.35, Math.min(1.35, this.pitch + this.aside.pitch)) }; }
  /** Speed, mm a second. */
  get going() { return Math.hypot(this.vx, this.vy); }

  /** Sets off along a way: from here, on to the end of the last leg. */
  go(legs: Leg[]) {
    const at = this.pose;
    this.path = new WalkPath(legs, { eye: this.eye, speed: this.speed, yaw: at.yaw, pitch: at.pitch, v: this.going, z: at.z });
    this.made = { speed: this.speed, eye: this.eye };
    this.yaw = at.yaw; this.pitch = at.pitch;
    this.t = 0; this.paused = false; this.aside = { yaw: 0, pitch: 0, rest: 0 };
    this.vx = this.vy = this.vz = this.spin = 0;
  }

  /** Stands still, and looks where it looked. */
  stop() {
    const at = this.pose;
    this.yaw = at.yaw; this.pitch = at.pitch;
    this.aside = { yaw: 0, pitch: 0, rest: 0 };
    this.vx = this.vy = this.vz = this.spin = 0;
    if (this.path) { this.path = null; this.settle = RISE; this.feet = { ...this.feet, z: this.world?.below(this.feet.x, this.feet.y, this.eyes - this.eye + 260) ?? this.feet.z }; }
  }

  /** Turns the head: while a path is walked it comes back by itself. */
  look(yaw: number, pitch: number) {
    if (this.path && !this.paused) { this.aside = { yaw: this.aside.yaw + yaw, pitch: this.aside.pitch + pitch, rest: 0.8 }; return; }
    this.yaw += yaw;
    this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch + pitch));
  }

  /** Lands after flying. */
  land() {
    this.fly = false;
    if (this.world) this.feet = { ...this.feet, z: this.world.below(this.feet.x, this.feet.y, this.eyes) };
    this.settle = 0.35;
  }

  /** Taller or smaller. */
  grow(eye: number) { if (eye !== this.eye) { this.eye = eye; if (!this.path) this.settle = 0.25; } }

  /** To another moment of the path. */
  jump(t: number) { this.aside = { yaw: 0, pitch: 0, rest: 0 }; this.follow(t); }
  private follow(t: number) {
    if (!this.path) return;
    const p = this.path.at((this.t = t));
    this.feet = { x: p.x, y: p.y, z: p.z - this.made.eye };
    this.eyes = this.feet.z + this.eye; this.yaw = p.yaw; this.pitch = p.pitch;
  }

  /** Where the feet are now and will be in the next second or so, if nothing changes. */
  get ahead(): Place[] {
    const { feet, path } = this;
    if (path) return this.paused ? [feet] : [0, 0.25, 0.5, 0.75, 1, 1.25].map((q) => { const p = path.at(this.t + q); return { x: p.x, y: p.y, z: p.z - this.made.eye }; });
    const v = this.going;
    return v < 80 ? [feet] : [feet, { x: feet.x + (this.vx / v) * (800 + v * 0.75), y: feet.y + (this.vy / v) * (800 + v * 0.75), z: feet.z }];
  }

  /** The next moment. True: something moved. */
  frame(dt: number): boolean {
    const k = this.keys;
    if (this.path) {
      if (k.size && !(k.size === 1 && k.has('run'))) this.stop();
      else if (this.paused) return false;
      else {
        const a = this.aside;
        if (a.rest > 0) a.rest -= dt; else { const e = Math.exp(-dt / 0.6); a.yaw *= e; a.pitch *= e; }
        this.follow(this.t + (dt * this.speed) / this.made.speed);
        if (this.t >= this.path.end) { this.stop(); this.onEnd?.(); }
        return true;
      }
    }
    const has = (m: Move) => (k.has(m) ? 1 : 0), v = this.speed * (k.has('run') ? 2 : 1), f = has('f') - has('b'), r = has('r') - has('l'), l = Math.hypot(f, r) || 1;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), e = 1 - Math.exp(-dt / START);
    this.vx += (((c * f + s * r) / l) * v - this.vx) * e;
    this.vy += (((s * f - c * r) / l) * v - this.vy) * e;
    this.vz += ((this.fly ? has('u') - has('d') : 0) * v - this.vz) * e;
    this.spin += ((has('tl') - has('tr')) * TURN - this.spin) * (1 - Math.exp(-dt / SPIN));
    let moved = false;
    if (Math.abs(this.spin) > 0.004) { this.yaw += this.spin * dt; moved = true; } else this.spin = 0;
    if (Math.hypot(this.vx, this.vy) > 4) {
      const dx = this.vx * dt, dy = this.vy * dt, a = this.feet;
      if (this.fly || !this.world) this.feet = { x: a.x + dx, y: a.y + dy, z: a.z };
      else {
        const q = this.world.step(a, dx, dy, this.things);
        // Against a wall the push ends; along it, it goes on.
        if (Math.hypot(q.x - a.x, q.y - a.y) < Math.hypot(dx, dy) * 0.5) { this.vx = (q.x - a.x) / dt; this.vy = (q.y - a.y) / dt; }
        if (q !== a) { if (!this.settle) this.settle = 0.35; }
        this.feet = q;
      }
      moved = true;
    } else this.vx = this.vy = 0;
    if (this.fly) {
      if (Math.abs(this.vz) > 4) { this.eyes += this.vz * dt; moved = true; } else this.vz = 0;
      this.feet.z = this.eyes - this.eye;
    } else if (this.settle) {
      const d = this.feet.z + this.eye - this.eyes;
      if (Math.abs(d) > 0.5) { this.eyes += d * (1 - Math.exp(-dt / this.settle)); this.settle = Math.max(RISE, this.settle - dt * 0.3); moved = true; } else { this.eyes += d; this.settle = RISE; }
    }
    return moved;
  }
}
