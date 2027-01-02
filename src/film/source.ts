// 6.1: what there is to film in a project: its places, its saved views, and the air around it; and how the stops that
// someone chose (or that an automatic tour proposes) become places for the camera.

import { type Vec2, v2 } from '../geometry/vec';
import type { BuildingModel } from '../building/model';
import type { Outside } from '../building/outside';
import { entrance, type Goal, goals, planTour, type Stand, standAt, type TourPart } from '../building/tour';
import type { BuildingData, FilmData, FilmStop, SavedCamera } from '../building/types';
import type { WalkWorld } from '../building/walk';
import { houseWorld } from '../building/walkOut';
import { linAt, primTop } from '../site/prims';
import type { SiteModel } from '../site/section';
import { type Nearby, planSiteTour, sitePlaces, siteStand, START, siteStart, siteWorld } from '../site/tour';
import { Air, airOf, type Point3, type Whole } from './air';
import { roomUseOf, type RoomUse } from '../building/roomUse';
import { convexHull } from '../site/poly';
import { PAUSES, STAY, TITLE } from './data';
import { Film, type Stop } from './plan';

export interface FilmSource {
  world: WalkWorld; air: Air; whole: Whole | null;
  /** Places to choose from, in groups. */
  places: { name: string; list: Goal[] }[];
  stand(g: Goal, n: number): Stand | null;
  /** The guided tour (made when it is asked for). */
  tour(): TourPart[];
}

const around = (pts: Vec2[]) => { const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); return { c: v2((x0 + x1) / 2, (y0 + y1) / 2), r: Math.hypot(x1 - x0, y1 - y0) / 2 }; };
/** The corners of what stands there: on the ground, and the highest one over every two square metres or so. */
class Corners {
  private low: Vec2[] = [];
  private high = new Map<string, Point3>();
  add(p: Vec2, z: number) { const k = `${Math.round(p.x / 1500)},${Math.round(p.y / 1500)}`, old = this.high.get(k); if (!old || z > old[2]) this.high.set(k, [p.x, p.y, z]); }
  ground(pts: Vec2[]) { this.low.push(...pts); }
  all(z: (p: Vec2) => number): Point3[] { return [...(this.low.length > 2 ? convexHull(this.low) : this.low).map((p): Point3 => [p.x, p.y, z(p)]), ...this.high.values()]; }
}

export function houseFilm(d: BuildingData, m: BuildingModel, out: Outside | null): FilmSource {
  const world = houseWorld(d, m, out), ground = d.groundLevel ?? 0, pts = m.levels.flatMap((l) => l.gross.flat());
  const must = new Corners();
  must.ground(pts);
  let top = ground + 2600;
  for (const s of m.solids) if (s.type !== 'furniture') for (const p of s.prims) for (const q of p.t === 'prism' ? p.poly : [p.c]) { const z = p.t === 'prism' ? linAt(p.z1, q) : p.z1; top = Math.max(top, z); must.add(q, z); }
  return {
    world, air: airOf(m.solids, [out?.own, out?.around?.model].flatMap((x) => x ?? []), () => ground),
    whole: pts.length ? { ...around(pts), ground, top, front: entrance(d, m)?.out ?? v2(0, -1), must: must.all(() => ground) } : null,
    places: goals(d, m, out).map((g) => ({ name: g.name, list: g.list })),
    stand: (g, n) => standAt(d, m, world, g, n, out),
    tour: () => planTour(d, m, world, out),
  };
}

export function siteFilm(model: SiteModel, near: Nearby | null): FilmSource {
  const world = siteWorld(model, near), z = (x: number, y: number) => model.terrain.z(v2(x, y)), dom = model.terrain.domain, high: Vec2[] = [], must = new Corners();
  let top = -Infinity, ground = Infinity;
  for (const { s } of model.items) for (const p of s.prims) {
    if (p.role === 'void' || p.t === 'sheet') continue;
    const c = p.t === 'prism' ? p.poly[0] : p.c, g = model.terrain.z(c), h = primTop(p);
    if (h - g < 1200) continue;
    top = Math.max(top, h); ground = Math.min(ground, g);
    const own = p.t === 'prism' ? p.poly : [v2(c.x - p.r, c.y), v2(c.x + p.r, c.y), v2(c.x, c.y - p.r), v2(c.x, c.y + p.r)];
    high.push(...own); must.ground(own);
    for (const q of own) must.add(q, h);
  }
  const all = high.length > 2 ? around(high) : around([v2(dom.minX, dom.minY), v2(dom.maxX, dom.maxY)]), g = Number.isFinite(ground) ? ground : z(all.c.x, all.c.y), start = siteStart(model, siteWorld(model)), l = Math.hypot(start.place.x - all.c.x, start.place.y - all.c.y) || 1;
  return {
    world, air: airOf([], [model, near?.around.model].flatMap((x) => x ?? []), z),
    whole: { ...all, r: Math.max(6000, all.r), ground: g, top: Math.max(g + 3000, top), front: v2((start.place.x - all.c.x) / l, (start.place.y - all.c.y) / l), ...(high.length > 2 ? { must: must.all((q) => model.terrain.z(q)) } : {}) },
    places: sitePlaces(model),
    stand: (q, n) => (q.id === START.id ? start : siteStand(model, q, n)),
    tour: () => planSiteTour(model),
  };
}

/**
 * The whole project from above: as low as it can still be seen over what stands around it. see: how much there is to
 * see from a place (0 to 1), when that matters: then as low as enough of it is seen.
 */
export function fromAbove(w: Whole, air: Air, fov = 45, turns = [0.55, -0.55, 0.15], close = 1, see?: (eye: Point3) => number): { eye: Point3; target: Point3; fov: number } {
  const half = (Math.max(w.r, (w.top - w.ground) * 0.7) + 1500) * close, far = half / Math.sin((fov * Math.PI) / 360), target: Point3 = [w.c.x, w.c.y, w.ground + (w.top - w.ground) * 0.35], from = Math.atan2(w.front.y, w.front.x);
  // (What is long and narrow is not seen from as far as its length asks for in every direction. Along the picture's width
  // and its height every point leaves a range for the middle of the picture: where the ranges just meet, all of it is in
  // the picture, and in the middle of it.)
  const tall = Math.tan((fov * Math.PI) / 360) * (close < 1 ? 0.9 : 0.84), wide = tall * 1.45, must = w.must ?? [];
  const from3 = (at: Point3, a: number, h: number, dist: number): Point3 => [at[0] + Math.cos(a) * Math.cos(h) * dist, at[1] + Math.sin(a) * Math.cos(h) * dist, at[2] + Math.sin(h) * dist];
  const fit = (a: number, h: number): { eye: Point3; at: Point3; dist: number } => {
    if (!must.length) return { eye: from3(target, a, h, far), at: target, dist: far };
    const ca = Math.cos(a), sa = Math.sin(a), ch = Math.cos(h), sh = Math.sin(h);
    let x0 = -Infinity, x1 = Infinity, y0 = -Infinity, y1 = Infinity;
    const seen: Point3[] = [];
    for (const p of must) {
      const x = p[0] - target[0], y = p[1] - target[1], z = p[2] - target[2], out = x * ca + y * sa, near = out * ch + z * sh, right = y * ca - x * sa, up = z * ch - out * sh;
      x0 = Math.max(x0, right + wide * near); x1 = Math.min(x1, right - wide * near); y0 = Math.max(y0, up + tall * near); y1 = Math.min(y1, up - tall * near);
      seen.push([right, up, near]);
    }
    // Where there is room to spare it is the same on both sides, and a little more above than below.
    const away = Math.max((x0 - x1) / (2 * wide), (y0 - y1) / (2 * tall), far * 0.45), even = (k: 0 | 1, lo: number, hi: number, more: number) => {
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; let a = -Infinity, b = Infinity; for (const q of seen) { const v = (q[k] - m) / (away - q[2]); a = Math.max(a, v); b = Math.min(b, v); } if (a + b > more) lo = m; else hi = m; }
      return (lo + hi) / 2;
    }, dx = even(0, x0 - wide * away, x1 + wide * away, 0), dy = even(1, y0 - tall * away, y1 + tall * away, -tall * 0.12);
    const eye = from3([target[0] - sa * dx - ca * sh * dy, target[1] + ca * dx - sa * sh * dy, target[2] + ch * dy], a, h, away), dist = (eye[2] - target[2]) / sh;
    // (What is looked at lies at its usual height on the line of sight.)
    return { eye, at: from3(eye, a, h, -dist), dist };
  };
  let best: { eye: Point3; at: Point3; seen: number } | null = null;
  for (const up of see ? [38, 46, 54, 62] : [30, 38, 46, 55]) for (const turn of turns) {
    const a = from + turn, h = (up * Math.PI) / 180, { eye, at, dist } = fit(a, h);
    // How much of the way to the house is free (the last part of it is the house itself).
    let n = 0;
    const free = 1 - Math.min(0.9, half / dist);
    for (let i = 0; i < 24; i++) { const k = (i / 24) * free; if (air.free(eye[0] + (target[0] - eye[0]) * k, eye[1] + (target[1] - eye[1]) * k, eye[2] + (target[2] - eye[2]) * k, 300)) n++; }
    const much = see ? see(eye) : 1;
    if (n === 24 && much >= ENOUGH) return { eye, target: at, fov };
    if (!best || n + 24 * much > best.seen + 0.5) best = { eye, at, seen: n + 24 * much };
  }
  return { eye: best!.eye, target: best!.at, fov };
}

/** How much of the floors one wants to see of a house without its roof. */
const ENOUGH = 0.6;

/** What a short film shows first of all. */
const WORTH: Partial<Record<RoomUse, number>> = { living: 10, kitchen: 8, dining: 7, bedroom: 6, balcony: 5, bath: 4, kids: 3.5, office: 3, hall: 1.5, other: 1, wc: 0 };
const MOST = 6;

/**
 * The stops of an automatic film. full: from above, then the whole guided tour on foot. Otherwise a short one: from
 * above to the front, then the main places one after the other, each melting into the next, and the garden.
 */
export function autoStops(src: FilmSource, full = false): FilmStop[] {
  const above: FilmStop[] = src.whole ? [{ k: 'air', stay: 2.5 }] : [], tour = src.tour().flatMap((p) => p.stops), times = new Map<string, number>();
  if (full) return [...above, ...tour.map((s): FilmStop => { const n = times.get(s.id) ?? 0; times.set(s.id, n + 1); return { k: 'goal', id: s.id, ...(n ? { n } : {}), stay: Math.round(s.stay * 2) / 2 }; })];
  const once = tour.filter((s, i) => tour.findIndex((q) => q.id === s.id) === i), site = once.some((s) => s.kind === 'place');
  const worth = (s: (typeof once)[number]) => (site ? s.stay : s.kind === 'balcony' ? WORTH.balcony! : (WORTH[roomUseOf(s.name)] ?? 1) + s.stay / 10), within = once.filter((s) => s.kind === 'room' || s.kind === 'balcony' || (s.kind === 'place' && s.id !== START.id));
  const main = new Set([...within].sort((a, b) => worth(b) - worth(a)).filter((s, i, all) => worth(s) > 0.6 && (roomUseOf(s.name) !== 'bath' || all.findIndex((q) => roomUseOf(q.name) === 'bath') === i)).slice(0, MOST).map((s) => s.id));
  // (First from the street or the front, whichever the tour begins with; then the others that were chosen, in its order.)
  const goes = once.filter((s) => main.has(s.id) || s.kind === 'front' || s.kind === 'street' || s.kind === 'garden' || s.id === START.id);
  return [...above, ...goes.map((s, i): FilmStop => (main.has(s.id) || s.kind === 'garden' ? { k: 'goal', id: s.id, stay: 4.5, join: 'melt' } : i ? { k: 'goal', id: s.id, stay: 3.5, join: 'melt' } : { k: 'goal', id: s.id, stay: 2 }))];
}
/** A film through the saved views, in their order. (Views into the open house are not part of a film.) */
export const camStops = (cams: SavedCamera[]): FilmStop[] => cams.filter((c) => !/ללא גג/.test(c.name)).map((c) => ({ k: 'cam', id: c.id, stay: 2.5 }));

/** The stops of a project's film, by the plan that was chosen. */
export const stopsOf = (f: FilmData | undefined, src: FilmSource, cams: SavedCamera[]): FilmStop[] => (f?.plan === 'own' && f.stops ? f.stops : f?.plan === 'cams' ? camStops(cams) : autoStops(src, f?.plan === 'full'));

/** The film of a project. eye: height of the eyes, mm; night: the hour of views that were saved at night. */
export function filmOf(f: FilmData | undefined, list: FilmStop[], src: FilmSource, cams: SavedCamera[], o: { eye: number; night?: number }): Film {
  const stops = toStops(list, src, cams, { names: f?.names, hours: f?.hours, pause: f?.pause ? PAUSES[f.pause] : 1, night: o.night });
  return new Film(stops, src.world, src.air, src.whole, { speed: (f?.speed ?? 1.2) * 1000, eye: o.eye, fov: 66, title: f?.title ? TITLE : 0, flow: f?.pause === 'none' });
}

/** The name of a stop in the list. '': it is no longer there. */
export function stopName(s: FilmStop, src: FilmSource, cams: SavedCamera[]): string {
  if (s.k === 'air') return 'מבט מלמעלה';
  if (s.k === 'round') return 'הקפה מסביב';
  if (s.k === 'cam') return cams.find((c) => c.id === s.id)?.name ?? '';
  const g = src.places.flatMap((p) => p.list).find((x) => x.id === s.id);
  return g ? g.name + (s.n ? ' (מצד שני)' : '') : '';
}

/** The stops as places for the camera. What is no longer in the project is left out. (night: the hour of views that were saved at night.) */
export function toStops(list: FilmStop[], src: FilmSource, cams: SavedCamera[], o: { names?: boolean; pause?: number; hours?: boolean; night?: number } = {}): Stop[] {
  const all = src.places.flatMap((p) => p.list);
  const out = list.flatMap((s, i): Stop[] => {
    // (A place that only melts in and out again would not be seen at all without a stay.)
    const k = o.pause ?? 1, stay = s.k === 'round' ? s.stay ?? STAY.round : (s.stay ?? STAY[s.k]) * (s.join === 'melt' && s.k === 'goal' ? Math.max(0.6, k) : k), id = `${i}`, by = s.join === 'melt' ? { melt: true as const } : {};
    if (s.k === 'air') return src.whole ? [{ id, name: '', stay, view: fromAbove(src.whole, src.air), ...by }] : [];
    if (s.k === 'round') return src.whole ? [{ id, name: '', stay, round: true, ...by }] : [];
    if (s.k === 'goal') {
      const g = all.find((x) => x.id === s.id), stand = g && src.stand(g, s.n ?? 0);
      return g && stand ? [{ id, name: o.names === false || s.n || g.id === START.id ? '' : g.name, stay, stand, ...by }] : [];
    }
    const c = cams.find((x) => x.id === s.id);
    if (!c) return [];
    // Views of someone who stands somewhere are walked to; names that nobody gave are not shown.
    const name = o.names === false || /^מבט \d+$/.test(c.name) ? '' : c.name, hour = o.hours === false || c.hour === undefined ? {} : { hour: c.night ? o.night ?? 21.5 : c.hour }, [x, y, z] = c.pos;
    const foot = src.world.below(x, y, z), on = c.eye && Math.abs(z - foot - 1600) < 450 ? src.world.near(x, y, foot, 500) : null;
    if (on && Math.hypot(on.x - x, on.y - y) < 350) return [{ id, name, stay, stand: { place: on, look: c.target }, ...hour, ...by }];
    return [{ id, name, stay, view: { eye: c.pos, target: c.target, fov: c.fov, ...(c.upright ? { upright: true } : {}) }, ...hour, ...by }];
  });
  // Where no view says another hour, the day stands still: as at the stop before, or (at the beginning) as at the first that has one.
  let hour = out.find((s) => s.hour !== undefined)?.hour;
  if (hour !== undefined) for (const s of out) hour = s.hour ??= hour;
  return out;
}
