// 6.1: a film of a project, worked out from the first moment to the last before anything is drawn, so that it can be
// played, paused, moved to any moment, and recorded frame by frame on a slow computer without losing its rhythm.
// A film goes from stop to stop. Between two stops one walks where a way leads, flies where the air is free, and where
// neither is possible one picture melts into the next. Millimetres, seconds, radians.

import type { Stand } from '../building/tour';
import type { Place, WalkWorld } from '../building/walk';
import { type Leg, nearAngle, type Pose, WalkPath } from '../building/walker';
import type { Air, Point3, Whole } from './air';

/** A stop of a film, ready to be filmed: a place one stands at, a free view, or a flight around everything. */
export interface Stop {
  id: string;
  /** Shown over the picture; '' shows nothing. */
  name: string;
  /** How long the camera stays, seconds (for a flight around: how long that takes). */
  stay: number;
  stand?: Stand;
  view?: { eye: Point3; target: Point3; fov: number; upright?: boolean };
  round?: true;
  /** One picture melts into this one, even if a way leads there. */
  melt?: true;
  /** The time of day there (a saved view has one). */
  hour?: number;
}
export interface FilmOpts {
  /** Walking, mm a second. */ speed: number;
  /** Eyes over the feet. */ eye: number;
  /** The field of view while walking, degrees. */ fov: number;
  /** Seconds the title stands at the beginning. */ title?: number;
  /** Views from the air that follow each other are one flight that does not stop on its way. */ flow?: boolean;
}

/** What the camera sees at a moment. */
export interface Shot { pose: Pose; fov: number; upright?: boolean; /** Someone walks or stands there (doors open for them): where the feet are now and will be. */ feet?: Place[] }
export interface Moment extends Shot {
  /** Another picture comes over this one: how much of it is there (0 … 1). */
  over?: Shot & { k: number };
  /** The name to be shown, and how much it is there. */
  name?: { text: string; k: number };
  /** The title at the beginning. */
  title?: number;
  /** How dark the picture is: the film ends in the dark. (It does not begin in it: its first picture is the one that phones and folders show.) */
  dark?: number;
  hour?: number;
  /** Which stop this belongs to, and which piece of the film (another number: nothing need remain of the moment before). */
  stop: number; part: number;
}
export type Join = 'walk' | 'fly' | 'melt';

interface Piece { from: number; end: number; at(t: number): Shot; /** Coming over the last moment of what was before. */ melt?: Shot; hour?: [number, number] }

const MELT = 0.9, NAME = 0.45, DARK = 0.9;
/** Speed of a camera that slides slowly through a room, mm a second, and how far it goes at most. */
const SLIDE = 230, SLIDES = 1500;
const smooth = (k: number) => { const x = Math.min(1, Math.max(0, k)); return x * x * (3 - 2 * x); };
/** From rest to rest: a soft start, an even flight, a softer end. */
const glide = (k: number) => { const x = Math.min(1, Math.max(0, k)), a = 0.3, b = 0.38, top = 1 / (1 - a / 2 - b / 2); return x < a ? (top * x * x) / (2 * a) : x < 1 - b ? top * (x - a / 2) : 1 - (top * (1 - x) ** 2) / (2 * b); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const turnOf = ([x, y, z]: Point3, [a, b, c]: Point3): [number, number] => [Math.atan2(b - y, a - x), Math.atan2(c - z, Math.hypot(a - x, b - y))];

/** The camera of a stop when one has arrived there. */
function first(s: Stop, o: FilmOpts): Shot {
  if (s.stand) { const { place: p, look } = s.stand, [yaw, pitch] = turnOf([p.x, p.y, p.z + o.eye], look); return { pose: { x: p.x, y: p.y, z: p.z + o.eye, yaw, pitch }, fov: o.fov, feet: [p] }; }
  const { eye, target, fov, upright } = s.view!, [yaw, pitch] = turnOf(eye, target);
  return { pose: { x: eye[0], y: eye[1], z: eye[2], yaw, pitch }, fov, ...(upright ? { upright } : {}) };
}

/** A way through the air from one view to another: straight, around the middle of the project, or over it; null: none is free. */
export function flight(a: Pose, b: Pose, air: Air, whole: Whole | null): { at: (k: number) => Point3; length: number; /** How far it goes around the middle, radians. */ turn: number } | null {
  const ways: { at: (k: number) => Point3; turn: number }[] = [{ at: (k) => [mix(a.x, b.x, k), mix(a.y, b.y, k), mix(a.z, b.z, k)], turn: 0 }];
  if (whole) {
    const { c, r, top } = whole, ra = Math.hypot(a.x - c.x, a.y - c.y), rb = Math.hypot(b.x - c.x, b.y - c.y), aa = Math.atan2(a.y - c.y, a.x - c.x), ab = nearAngle(Math.atan2(b.y - c.y, b.x - c.x), aa), d = ab - aa;
    if (ra > r * 0.6 && rb > r * 0.6) for (const turn of [d, d - Math.sign(d || 1) * Math.PI * 2]) for (const out of [1.15, 1.5]) for (const up of [0, 2500, 6000, 12000]) {
      const far = Math.max(0, r * out + 3000 - Math.min(ra, rb));
      ways.push({ turn, at: (k) => { const s = Math.sin(Math.PI * k), q = mix(ra, rb, k) + far * s ** 0.8, t = aa + turn * k; return [c.x + Math.cos(t) * q, c.y + Math.sin(t) * q, mix(a.z, b.z, k) + up * s]; } });
    }
    for (const over of [3500, 8000, 15000]) ways.push({ turn: 0, at: (k) => { const s = Math.sin(Math.PI * k) ** 0.7; return [mix(a.x, b.x, k), mix(a.y, b.y, k), Math.max(mix(a.z, b.z, k), mix(mix(a.z, b.z, k), top + over, s))]; } });
  }
  for (const w of ways) {
    let length = 0, [x, y, z] = w.at(0);
    for (let i = 1; i <= 48; i++) { const p = w.at(i / 48); length += Math.hypot(p[0] - x, p[1] - y, p[2] - z); [x, y, z] = p; }
    if (air.open(w.at, length)) return { ...w, length };
  }
  return null;
}

/** A circle around everything, as low as the air is free; null: nowhere. */
export function circle(whole: Whole, air: Air): { eye: (k: number) => Point3; target: Point3; length: number } | null {
  const { c, r, ground, top, front } = whole, from = Math.atan2(front.y, front.x) + 0.5, high = top - ground, target: Point3 = [c.x, c.y, ground + high * 0.4];
  for (const k of [0.55, 0.9, 1.4, 2, 2.8, 3.8]) for (const far of [1.9, 2.4, 1.6]) {
    const R = r * far + 4500, z = ground + Math.max(3500, high * k + 1500), eye = (t: number): Point3 => { const a = from + t * Math.PI * 2; return [c.x + Math.cos(a) * R, c.y + Math.sin(a) * R, z]; };
    let clear = true;
    // (Not only the camera's own place: also the first part of the way it looks.)
    for (let i = 0; i < 72 && clear; i++) { const p = eye(i / 72); for (const s of [0, 0.15, 0.3]) if (!air.free(mix(p[0], target[0], s), mix(p[1], target[1], s), mix(p[2], target[2], s), 300)) { clear = false; break; } }
    if (clear) return { eye, target, length: R * Math.PI * 2 };
  }
  return null;
}

/** A slow move of the camera in a room someone does not walk through: forward, else to a side, as far as there is room. */
function slideOf(w: WalkWorld, at: Place, [lx, ly]: Point3, stay: number): Place {
  const far = Math.min(SLIDES, SLIDE * stay, Math.hypot(lx - at.x, ly - at.y) * 0.35), a = Math.atan2(ly - at.y, lx - at.x);
  let best = at, most = 250;
  for (const [turn, worth] of [[0, 1], [0.5, 0.95], [-0.5, 0.95], [1.3, 0.7], [-1.3, 0.7]]) {
    let p = at, gone = 0;
    while (gone < far) { const q = w.step(p, Math.cos(a + turn) * 50, Math.sin(a + turn) * 50, true); if (Math.hypot(q.x - p.x, q.y - p.y) < 45 || Math.abs(q.z - at.z) > 40) break; p = q; gone += 50; }
    if (gone * worth > most) { most = gone * worth; best = p; }
  }
  return best;
}

/** One flight through several views that does not stop on its way: when each is passed, and where the camera is. */
function flowOf(views: Shot[], quick: number): { times: number[]; at: (t: number) => Shot } {
  const P = views.map(({ pose: p, fov }) => [p.x, p.y, p.z, p.yaw, p.pitch, fov]), T = [0];
  for (let i = 1; i < P.length; i++) {
    P[i][3] = nearAngle(P[i][3], P[i - 1][3]);
    const far = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]) / 1000, ends = (i === 1 ? 0.6 : 0) + (i === P.length - 1 ? 0.8 : 0);
    T.push(T[i - 1] + (ends + Math.max(2, far / (2.4 + far * 0.085), (Math.abs(P[i][3] - P[i - 1][3]) + Math.abs(P[i][4] - P[i - 1][4])) / 0.6)) / quick);
  }
  // A curve through all of them whose speed has no jumps, from rest to rest.
  const V = P.map((_, i) => (i && i < P.length - 1 ? P[i].map((_v, j) => (P[i + 1][j] - P[i - 1][j]) / (T[i + 1] - T[i - 1])) : P[i].map(() => 0)));
  return {
    times: T,
    at: (t) => {
      let i = 0;
      while (i < T.length - 2 && t > T[i + 1]) i++;
      const h = T[i + 1] - T[i], k = Math.min(1, Math.max(0, (t - T[i]) / h)), k2 = k * k, k3 = k2 * k;
      const [x, y, z, yaw, pitch, fov] = P[i].map((a, j) => (2 * k3 - 3 * k2 + 1) * a + (k3 - 2 * k2 + k) * h * V[i][j] + (3 * k2 - 2 * k3) * P[i + 1][j] + (k3 - k2) * h * V[i + 1][j]);
      return { pose: { x, y, z, yaw, pitch }, fov, ...(views[i].upright || views[i + 1].upright ? { upright: true } : {}) };
    },
  };
}

export class Film {
  /** How long it is, seconds. */
  readonly end: number;
  /** When each stop is reached and left. */
  readonly stops: { id: string; name: string; from: number; to: number }[] = [];
  /** How one comes from each stop to the next. */
  readonly joins: Join[] = [];
  private readonly pieces: Piece[] = [];
  private readonly title: number;

  constructor(list: Stop[], w: WalkWorld, air: Air, whole: Whole | null, o: FilmOpts) {
    this.title = o.title ?? 0;
    const quick = o.speed / 1200, { pieces } = this;
    // (A flight around everything is only a stop when there is room for it.)
    const ring = list.some((s) => s.round) && whole ? circle(whole, air) : null, stops = list.filter((s) => s.stand || s.view || (s.round && ring));
    let t = 0;
    const add = (end: number, at: (s: number) => Shot, more: Partial<Piece> = {}) => { const from = t; if (end > 0 || !pieces.length) pieces.push({ from, end: from + end, at: (x) => at(x - from), ...more }); t = from + end; };
    const last = () => { const p = pieces[pieces.length - 1]; return p.at(p.end); };
    const start = (s: Stop) => (s.round ? this.ringShot(ring!, 0) : first(s, o));
    for (let i = 0; i < stops.length; ) {
      const s = stops[i], before = stops[i - 1], stay = s.stay + (i ? 0 : this.title), note = (x: Stop, from: number, to: number) => { this.stops.push({ id: x.id, name: x.name, from: this.stops.length ? from : from + this.title, to }); };
      // How one comes here from the stop before. (Walks join their stops in one go, see below: whoever comes here flies or melts.)
      if (i) {
        const was = last(), here = start(s), fly = s.melt || (was.feet && s.stand) ? null : flight(was.pose, here.pose, air, whole);
        if (fly) {
          const turn = nearAngle(here.pose.yaw, was.pose.yaw + fly.turn) - was.pose.yaw, far = fly.length / 1000, time = Math.max(1.4, far / (2.4 + far * 0.085), (Math.abs(turn) + Math.abs(here.pose.pitch - was.pose.pitch)) / 0.75) / quick;
          add(time, (x) => { const k = glide(x / time), [px, py, pz] = fly.at(k); return { pose: { x: px, y: py, z: pz, yaw: was.pose.yaw + turn * k, pitch: mix(was.pose.pitch, here.pose.pitch, k) }, fov: mix(was.fov, here.fov, k), ...(here.upright || was.upright ? { upright: true } : {}) }; }, { hour: this.hours(before, s) });
          this.joins.push('fly');
        } else { add(MELT, () => here, { melt: was, hour: this.hours(s, s) }); this.joins.push('melt'); }
      }
      if (s.round) { const time = Math.max(8, stay) / quick; note(s, t, t + time); add(time, (x) => this.ringShot(ring!, glide(x / time)), { hour: this.hours(s, s) }); i++; continue; }
      if (s.view) {
        const row = [s];
        if (o.flow) for (let j = i + 1; stops[j]?.view && !stops[j].melt; j++) row.push(stops[j]);
        // (As many of them in one go as the air allows.)
        for (; row.length > 1; row.pop()) {
          const way = flowOf(row.map((x) => first(x, o)), quick), end = way.times[row.length - 1], wait = i ? 0 : this.title;
          let length = 0, was = way.at(0).pose;
          for (let k = 1; k <= 64; k++) { const p = way.at((end * k) / 64).pose; length += Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z); was = p; }
          if (!air.open((k) => { const p = way.at(k * end).pose; return [p.x, p.y, p.z]; }, length)) continue;
          if (wait) add(wait, () => way.at(0));
          row.forEach((x, k) => { note(x, t + way.times[k], t + way.times[k]); if (k) this.joins.push('fly'); });
          for (let k = 1; k < row.length; k++) { const from = way.times[k - 1]; add(way.times[k] - from, (x) => way.at(from + x), { hour: this.hours(row[k - 1], row[k]) }); }
          break;
        }
        if (row.length > 1) { i += row.length; continue; }
        const still = first(s, o);
        note(s, t, t + stay); add(stay, (x) => this.drift(still, s.view!.target, x, stay), { hour: this.hours(s, s) }); i++; continue;
      }
      // Everything from here on that can be walked to is one walk.
      const group = [s], legs: Leg[] = [{ way: [s.stand!.place], look: s.stand!.look, stay }], from = first(s, o);
      for (let j = i + 1, way: Place[] | null; stops[j]?.stand && !stops[j].melt && (way = w.route(stops[j - 1].stand!.place, stops[j].stand!.place)); j++) { group.push(stops[j]); legs.push({ way, look: stops[j].stand!.look, stay: stops[j].stay }); this.joins.push('walk'); }
      if (group.length === 1) {
        // Nobody walks here: the camera slides slowly through the room.
        const { place, look } = s.stand!, to = slideOf(w, place, look, stay), time = Math.max(stay, 0.1);
        note(s, t, t + time);
        add(time, (x) => { const k = glide(x / time), p = { x: mix(place.x, to.x, k), y: mix(place.y, to.y, k), z: mix(place.z, to.z, k) }, [yaw, pitch] = turnOf([p.x, p.y, p.z + o.eye], look); return { pose: { x: p.x, y: p.y, z: p.z + o.eye, yaw, pitch }, fov: o.fov, feet: [p] }; }, { hour: this.hours(s, s) });
        i++; continue;
      }
      const path = new WalkPath(legs, { eye: o.eye, speed: o.speed, yaw: from.pose.yaw, pitch: from.pose.pitch }), base = t;
      group.forEach((g, k) => note(g, base + path.marks[k], base + Math.min(path.end, path.marks[k] + legs[k].stay!)));
      const soon = [0, 0.25, 0.5, 0.75, 1, 1.25];
      add(path.end, (x) => ({ pose: path.at(x), fov: o.fov, feet: soon.map((q) => { const p = path.at(x + q); return { x: p.x, y: p.y, z: p.z - o.eye }; }) }), { hour: this.hours(s, group[group.length - 1]) });
      i += group.length;
    }
    this.end = t;
  }

  private ringShot(ring: NonNullable<ReturnType<typeof circle>>, k: number): Shot { const eye = ring.eye(k), [yaw, pitch] = turnOf(eye, ring.target); return { pose: { x: eye[0], y: eye[1], z: eye[2], yaw, pitch }, fov: 45 }; }
  /** A free view is not quite still: the camera comes a little closer. */
  private drift(s: Shot, target: Point3, x: number, stay: number): Shot {
    const { pose: p } = s, d = Math.hypot(target[0] - p.x, target[1] - p.y, target[2] - p.z), by = Math.min(350, d * 0.03) * glide(stay ? x / stay : 1), f = by / (d || 1);
    return { ...s, pose: { ...p, x: p.x + (target[0] - p.x) * f, y: p.y + (target[1] - p.y) * f, z: p.z + (target[2] - p.z) * f } };
  }
  private hours(a: Stop, b: Stop): [number, number] | undefined { return a.hour !== undefined && b.hour !== undefined ? [a.hour, b.hour] : undefined; }

  /** The last moment of the piece that is shown at this time: a picture never reaches over into the next one. */
  partEnd(time: number): number { const { pieces } = this, p = pieces[this.at(time).part]; return p ? Math.max(Math.min(this.end, Math.max(0, time)), p.end - 1e-6) : 0; }

  at(time: number): Moment {
    const { pieces, stops } = this, t = Math.min(this.end, Math.max(0, time));
    if (!pieces.length) return { pose: { x: 0, y: 0, z: 1600, yaw: 0, pitch: 0 }, fov: 60, stop: -1, part: -1 };
    let lo = 0, hi = pieces.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (pieces[m].from <= t) lo = m; else hi = m - 1; }
    const p = pieces[lo], shot = p.at(t), k = (t - p.from) / (p.end - p.from || 1);
    let stop = 0;
    while (stop + 1 < stops.length && t >= stops[stop + 1].from - 0.8) stop++;
    const s = stops[stop], shown = s?.name ? Math.min(1, smooth((t - s.from + 0.8) / NAME), smooth((Math.max(s.to, s.from + 2.2) + 0.5 - t) / NAME)) : 0;
    const dark = this.end < 3 ? 0 : 1 - smooth((this.end - t) / DARK);
    return {
      ...(p.melt ? { ...p.melt, over: { ...shot, k: smooth(k) } } : shot), stop, part: lo,
      ...(dark > 0.002 ? { dark } : {}),
      ...(shown > 0.01 && t >= this.title ? { name: { text: s.name, k: shown } } : {}),
      ...(t < this.title + 0.6 && this.title ? { title: Math.min(smooth(t / 0.5), smooth((this.title + 0.6 - t) / 0.6)) } : {}),
      ...(p.hour ? { hour: mix(p.hour[0], p.hour[1], k) } : {}),
    };
  }
}
