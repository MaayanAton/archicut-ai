// 6.1: where a walk through a site can lead: squares and areas, water, play and sports, structures, streets, with the
// best place to stand at each and what to look at there; what a place is called; and a guided tour through what is most
// worth seeing. (building/tour.ts does the same for a house.)
// Millimetres.

import { type Vec2, v2 } from '../geometry/vec';
import type { Goal, Stand, Stop, TourPart } from '../building/tour';
import { type Box, type Place, WalkWorld } from '../building/walk';
import type { Leg } from '../building/walker';
import { DRESSABLE, dressed } from '../town/dress';
import { lib } from './library';
import { orderOf } from './order';
import { elementOutline, elementPath } from './outline';
import { centroid, closestOnSegment, pointInPoly, polyArea } from './poly';
import { primTop } from './prims';
import type { SiteModel } from './section';
import { alongPath, pathPart, sidewalkAt } from './streets';
import type { SiteElement } from './types';
import { type Crown, crownsOf, eyesAt, thingsOf, throughCrowns, viewsOver } from './views';
import { joinParts, siteParts } from './walk';

type Group = 'places' | 'water' | 'play' | 'built' | 'street';
const GROUPS: [Group, string][] = [['places', 'אזורים ורחבות'], ['water', 'מים'], ['play', 'משחק וספורט'], ['built', 'מבנים והצללה'], ['street', 'רחובות']];

/** A goal of a site. */
export interface SiteGoal extends Goal {
  group: Group;
  outline: Vec2[];
  c: Vec2;
  /** Half its size. */
  r: number;
  /** How much it is worth seeing. */
  worth: number;
  /** One stands in it and looks around (a square, a lawn, a street), not before it. */
  within: boolean;
  /** How high over the ground one looks. */
  aim: number;
  e: SiteElement | null;
}

/** What is worth going to, by kind: its group, and how much. */
const WORTH: Record<string, [Group, number]> = {
  pond: ['water', 2], pool: ['water', 2], 'pool-kids': ['water', 1.2], fountain: ['water', 2], 'fountain-tiered': ['water', 2.3], 'fountain-wall': ['water', 1.4], 'splash-pad': ['water', 1.3],
  pergola: ['built', 1.6], gazebo: ['built', 1.7], 'shade-sail': ['built', 0.8], amphitheater: ['built', 1.9], kiosk: ['built', 1.1], toilets: ['built', 0.3], 'shelter-above': ['built', 0.4], 'shelter-under': ['built', 0.4],
  'gate-arch': ['built', 1.3], 'gate-triumphal': ['built', 1.9], 'gate-pointed': ['built', 1.5], 'gate-colonnade': ['built', 1.6], 'gate-portal': ['built', 1.3], building: ['built', 1.3], massing: ['built', 0.45],
  sport: ['play', 1.2], fitness: ['play', 0.7], pingpong: ['play', 0.5], 'pullup-bars': ['play', 0.5],
  plaza: ['places', 1.2], seating: ['places', 1], deck: ['places', 0.9], terrace: ['places', 0.8], lawn: ['places', 0.5], zone: ['places', 1], bbq: ['places', 0.8], 'fire-pit': ['places', 1], 'garden-corner': ['places', 0.9], 'garden-sofa': ['places', 0.8], 'zone-open': ['places', 1.1],
};
/** One stands in these. */
const WITHIN = new Set(['plaza', 'seating', 'deck', 'terrace', 'lawn', 'zone', 'zone-open', 'sport']);
/** Named only when they have a name of their own. */
const NAMED = new Set(['zone', 'terrace', 'lawn', 'deck', 'building']);
const YARD = new Set(['plaza', 'pergola', 'deck', 'terrace', 'seating', 'bbq', 'garden-corner', 'garden-sofa', 'fire-pit', 'shade-sail', 'gazebo', 'pool']);
const PLAY = new Set(['play', 'swing', 'slide', 'seesaw', 'carousel', 'sandbox', 'climbing-dome', 'spring-rider', 'playhouse', 'balance-beam', 'trampoline']);
/** Play equipment up to this far from each other is one playground. */
const PLAYGROUND = 9000;
/** Houses without a name are only goals while there are no more of them than this; streets: the longest ones. */
const HOUSES = 10, STREETS = 8;

const size = (o: Vec2[], c: Vec2) => o.reduce((m, p) => Math.max(m, Math.hypot(p.x - c.x, p.y - c.y)), 0);
const bare = (name: string) => name.replace(/^ייעוד: /, '').replace(/ \(.*\)$/, '').trim();
const lengthOf = (p: Vec2[]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - p[i].x, q.y - p[i].y), 0);

const kept = new WeakMap<SiteModel, SiteGoal[]>();
/** Everything in a site one may want to go to. */
export function siteSights(model: SiteModel): SiteGoal[] {
  const hit = kept.get(model);
  if (hit) return hit;
  const out: SiteGoal[] = [], houses = model.items.filter((i) => i.s.house || i.e.kind === 'massing').length, toys: { e: SiteElement; o: Vec2[]; c: Vec2 }[] = [];
  const called = (e: SiteElement) => (e.kind === 'massing' || e.kind === 'building' ? 'בניין' : bare(lib(e.kind).label));
  const put = (e: SiteElement, name: string, group: Group, worth: number, more: Partial<SiteGoal> = {}) => {
    const outline = elementOutline(e), c = more.c ?? (e.geom.type === 'point' ? e.geom.p : centroid(outline));
    if (outline.length > 2) out.push({ id: e.id, kind: 'place', levelId: null, name, group, outline, c, r: size(outline, c), worth, within: WITHIN.has(e.kind), aim: 0, e, ...more });
  };
  for (const { e, s } of model.items) {
    const own = (e.name ?? '').trim();
    if (PLAY.has(e.kind)) { const o = elementOutline(e); if (o.length > 2) toys.push({ e, o, c: centroid(o) }); continue; }
    if (s.house) { if (own || houses <= HOUSES) put(e, own || called(e), 'built', own ? 1.4 : 0.9, { aim: DRESSABLE.has(e.kind) ? Math.max(2600, Math.min(6000, (Math.max(...s.prims.map((p) => primTop(p))) - model.terrain.z(elementOutline(e)[0])) * 0.45)) : 2600 }); continue; }
    // (The patio and the pergola behind each of several houses are nobody's goal, unless they have a name.)
    if (!own && houses > 1 && YARD.has(e.kind) && polyArea(elementOutline(e)) < 7e7) continue;
    const w = WORTH[e.kind];
    if (!w || (NAMED.has(e.kind) && !own) || (e.kind === 'massing' && !own && houses > HOUSES)) continue;
    const g = model.terrain.z(e.geom.type === 'point' ? e.geom.p : elementOutline(e)[0] ?? v2(0, 0)), high = Math.max(0, ...s.prims.filter((p) => p.role !== 'void').map((p) => primTop(p) - g));
    put(e, own || called(e), w[0], w[1] + (own ? 0.4 : 0), { aim: Math.min(6000, high * 0.45) });
  }
  // A playground: everything to play with that stands together.
  const left = new Set(toys);
  for (const t of toys) {
    if (!left.delete(t)) continue;
    const all = [t];
    for (let i = 0; i < all.length; i++) for (const q of left) if (Math.hypot(q.c.x - all[i].c.x, q.c.y - all[i].c.y) < PLAYGROUND) { left.delete(q); all.push(q); }
    const c = v2(all.reduce((s, q) => s + q.c.x, 0) / all.length, all.reduce((s, q) => s + q.c.y, 0) / all.length), one = all.length === 1 && t.e.kind !== 'play';
    put(t.e, (all.find((q) => q.e.name)?.e.name ?? '').trim() || (one ? bare(lib(t.e.kind).label) : 'גן המשחקים'), 'play', one ? 0.8 : Math.min(2.4, 1.4 + all.length * 0.15), { c, r: Math.max(...all.map((q) => Math.hypot(q.c.x - c.x, q.c.y - c.y) + size(q.o, q.c))), aim: 900 });
  }
  // The longest streets.
  const streets = model.items.flatMap(({ e }) => (STREET.test(e.kind) && e.geom.type === 'line' ? [{ e, path: elementPath(e), l: lengthOf(elementPath(e)) }] : [])).filter((s) => s.l > 20000 || s.e.name).sort((a, b) => Number(!!b.e.name) - Number(!!a.e.name) || b.l - a.l).slice(0, STREETS);
  for (const { e, path, l } of streets) put(e, (e.name ?? '').trim() || (e.kind === 'road' ? 'רחוב' : 'סמטה'), 'street', 0.8 + Math.min(0.6, l / 200000), { c: alongPath(path, l / 2).q, r: l / 2, within: true });
  // A named play area and the playground in it are one place.
  for (const a of out) {
    const in_ = /משחק/.test(a.name) && a.within && a.e ? out.find((b) => b !== a && b.e && PLAY.has(b.e.kind) && pointInPoly(b.c, a.outline)) : null;
    if (in_) { a.worth = Math.max(a.worth, in_.worth); a.group = 'play'; out.splice(out.indexOf(in_), 1); }
  }
  // A square in an area of the same name is the same place.
  const same = out.filter((a) => !out.some((b) => b !== a && b.name === a.name && b.e!.kind === 'zone' && a.e!.kind !== 'zone' && pointInPoly(a.c, b.outline)));
  // Things of one name are numbered.
  const times = new Map<string, number>(), nth = new Map<string, number>();
  for (const s of same) times.set(s.name, (times.get(s.name) ?? 0) + 1);
  for (const s of same) if (times.get(s.name)! > 1) { const n = (nth.get(s.name) ?? 0) + 1; nth.set(s.name, n); s.name = `${s.name} ${n}`; }
  kept.set(model, same);
  return same;
}

/** The goals for the list of the walk, by groups. */
export function siteGoals(model: SiteModel): { levelId: string | null; name: string; list: SiteGoal[] }[] {
  const all = siteSights(model);
  return GROUPS.flatMap(([g, name]) => { const list = all.filter((s) => s.group === g); return list.length ? [{ levelId: g, name, list }] : []; });
}

// ---------------------------------------------------------------- the world

/** The neighbours of a site, for its walk: what stands there, and the plot they stand around. */
export interface Nearby { lot: Vec2[]; around: { model: SiteModel } }
const worlds = new WeakMap<SiteModel, WalkWorld>(), wide = new WeakMap<SiteModel, { near: Nearby; w: WalkWorld }>();
/** The site as a world to walk in: as far as its ground reaches, and as far as its neighbours do. */
export function siteWorld(model: SiteModel, near: Nearby | null = null): WalkWorld {
  if (near) {
    const hit = wide.get(model);
    if (hit?.near === near) return hit.w;
    const own = siteParts(model), far = siteParts(near.around.model), all = [...siteWorld(model).bounds] as Box, B = 2500;
    for (const l of [...far.dug, ...far.areas.map((a) => a.poly)]) for (const p of l) { all[0] = Math.min(all[0], p.x - B); all[1] = Math.min(all[1], p.y - B); all[2] = Math.max(all[2], p.x + B); all[3] = Math.max(all[3], p.y + B); }
    // On the plot the ground is that of the site, and around it that of the neighbours.
    const w = new WalkWorld({ ...joinParts(own, far), ground: (x, y) => (pointInPoly(v2(x, y), near.lot) ? own : far).ground(x, y) }, { all, fine: null });
    wide.set(model, { near, w });
    return w;
  }
  let w = worlds.get(model);
  if (!w) {
    const d = model.terrain.domain, all: Box = [d.minX, d.minY, d.maxX, d.maxY], net = model.terrain.streets, lim = 40000;
    // (Streets and paths may lead a little farther than the plot.)
    for (const p of [...(net?.streets.values() ?? [])].flatMap((s) => [...s.carriage, ...s.walks]).concat(model.items.filter((i) => i.e.kind === 'path').map((i) => elementOutline(i.e)))) for (const q of p) {
      all[0] = Math.min(all[0], Math.max(d.minX - lim, q.x)); all[1] = Math.min(all[1], Math.max(d.minY - lim, q.y)); all[2] = Math.max(all[2], Math.min(d.maxX + lim, q.x)); all[3] = Math.max(all[3], Math.min(d.maxY + lim, q.y));
    }
    worlds.set(model, w = new WalkWorld(siteParts(model), { all, fine: null }));
  }
  return w;
}

/** Does the ground itself rise between an eye and what it looks at? */
function buried(model: SiteModel, a: Place, b: Place): boolean {
  const t = model.terrain;
  if (!t.tris.length && !t.mounds.length && !t.pads.length) return false;
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 1000);
  for (let i = 1; i < n; i++) { const k = i / n; if (t.z(v2(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k)) > a.z + (b.z - a.z) * k + 60) return true; }
  return false;
}

// ---------------------------------------------------------------- where one stands

/** Streets and paths a walk can begin on. */
const WALKWAYS = new Set(['road', 'street-shared', 'path', 'path-stepping']);
const STREET = /^(road|street-shared)$/;
/** The place where a walk through a site begins. */
export const START: Goal = { id: 'start', kind: 'place', levelId: null, name: 'תחילת הסיור' };
/** All places one can go to in a site, in groups, with its beginning. */
export function sitePlaces(model: SiteModel): { levelId: string | null; name: string; list: Goal[] }[] {
  const l = siteGoals(model);
  return l.length ? [{ ...l[0], list: [START, ...l[0].list] }, ...l.slice(1)] : [{ levelId: 'places', name: 'באתר', list: [START] }];
}
/** Ways shorter than this lead to a door or a corner of a garden: no walk begins on them where there are longer ones. */
const SHORT = 9000;
/**
 * Where a walk begins: in a street of houses at its end, looking along it; else on the path nearest to the middle of the
 * south edge, looking along it into the site; in a garden without such a path, from where most of it lies in sight.
 */
export function siteStart(model: SiteModel, w = siteWorld(model)): Stand {
  const dom = model.terrain.domain, from = v2((dom.minX + dom.maxX) / 2, dom.minY + 1500), mid = v2((dom.minX + dom.maxX) / 2, (dom.minY + dom.maxY) / 2), net = model.terrain.streets;
  const all = model.items.flatMap(({ e }) => (WALKWAYS.has(e.kind) && e.geom.type === 'line' ? [{ e, path: elementPath(e), l: lengthOf(elementPath(e)) }] : [])), long = all.filter((q) => q.l > SHORT);
  const streets = long.filter((q) => (STREET.test(q.e.kind) ? q.l > 20000 : q.l > 40000)), homes = model.items.filter((i) => i.s.house || i.e.kind === 'massing' || i.e.kind === 'building').length;
  const nearest = (list: typeof all) => {
    let best: { p: Vec2; u: Vec2; d: number; e: SiteElement; l: number } | null = null;
    for (const { e, path, l: whole } of list) for (let i = 0; i + 1 < path.length; i++) {
      const c = closestOnSegment(from, path[i], path[i + 1]), l = Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y) || 1;
      if (best && c.d >= best.d) continue;
      let u = v2((path[i + 1].x - path[i].x) / l, (path[i + 1].y - path[i].y) / l);
      if (u.x * (mid.x - c.q.x) + u.y * (mid.y - c.q.y) < 0) u = v2(-u.x, -u.y);
      best = { p: c.q, u, d: c.d, e, l: whole };
    }
    return best;
  };
  const home = homes > 1 ? nearest(streets) : null, off = home ? Math.min(6000, home.l * 0.12) : 0, street = home && inStreet(model, w, home.e, [[off, 1], [home.l - off, -1]]);
  if (street) return street;
  const best = nearest(long.length ? long : all);
  if (!long.length) { const v = overAll(model, w, mid); if (v) return v; }
  const at = best?.p ?? from;
  let u = best?.u ?? v2(0, 1), p = at;
  // In a street one starts on its sidewalk, to the right.
  if (best?.e.kind === 'road' && net) {
    const half = (best.e.params.width ?? lib('road').params.width ?? 7000) / 2, walk = best.e.params.sidewalk ?? lib('road').params.sidewalk ?? 1500;
    for (const s of [1, -1]) { const q = v2(at.x + u.y * s * (half + walk * 0.5), at.y - u.x * s * (half + walk * 0.5)); if (sidewalkAt(net, q) && w.near(q.x, q.y, model.terrain.z(q), 400)) { p = q; break; } }
  }
  const z = model.terrain.z(p), place = w.near(p.x, p.y, z, 6000) ?? { x: p.x, y: p.y, z }, full = (v: Vec2) => crowded(w, eyesAt(place), Math.atan2(v.y, v.x));
  // (Not against a wall right before one, when the other way is open.)
  if (full(u) > full(v2(-u.x, -u.y)) + 0.35) u = v2(-u.x, -u.y);
  return { place, look: [place.x + u.x * 12000, place.y + u.y * 12000, place.z + 1000] };
}

/** In a garden: from where most of what stands in it lies in sight, over its middle. */
function overAll(model: SiteModel, w: WalkWorld, mid: Vec2): Stand | null {
  const dom = model.terrain.domain, step = Math.max(1500, Math.max(dom.maxX - dom.minX, dom.maxY - dom.minY) / 16), places: Place[] = [];
  for (let y = dom.minY + step / 2; y < dom.maxY; y += step) for (let x = dom.minX + step / 2; x < dom.maxX; x += step) { const p = placeAt(model, w, x, y, 600); if (p) places.push(p); }
  const things = thingsOf(model).map((q) => ({ ...q, z: q.z + model.terrain.z(q.p) }));
  for (const { e, s } of model.items) if (s.house && e.geom.type === 'point') things.push({ p: e.geom.p, worth: 3, z: model.terrain.z(e.geom.p) + 2500 });
  const open = places.filter((p) => { const to = Math.atan2(mid.y - p.y, mid.x - p.x); return crowded(w, eyesAt(p), to) < 0.25; });
  return viewsOver(w, open.length ? open : places, things, { home: (p) => (Math.hypot(mid.x - p.x, mid.y - p.y) > 2500 ? Math.atan2(mid.y - p.y, mid.x - p.x) : null), most: 1 })[0] ?? null;
}

/** How far from a path a place is. */
const closestTo = (path: Vec2[], p: Vec2) => path.reduce((m, a, i) => (i ? Math.min(m, closestOnSegment(p, path[i - 1], a).d) : m), Infinity);
/** How far from an outline a place is (0: inside). */
const away = (p: Vec2, o: Vec2[]) => (pointInPoly(p, o) ? 0 : o.reduce((m, a, i) => Math.min(m, closestOnSegment(p, a, o[(i + 1) % o.length]).d), Infinity));
/** The place nearest to these coordinates, if there is one close by. */
const placeAt = (model: SiteModel, w: WalkWorld, x: number, y: number, reach = 700): Place | null => { const p = w.near(x, y, model.terrain.z(v2(x, y)), reach); return p && Math.hypot(p.x - x, p.y - y) <= reach && w.free(p.x, p.y, p.z) ? p : null; };

const onWays = new WeakMap<SiteModel, Vec2[]>();
/** Places on paths, squares and sidewalks, a step or two apart. */
function wayPlaces(model: SiteModel): Vec2[] {
  let all = onWays.get(model);
  if (all) return all;
  all = [];
  const line = (path: Vec2[], off: number) => { const l = lengthOf(path); for (let s = 800; s < l; s += 1700) { const { q, u } = alongPath(path, s); all!.push(v2(q.x + u.y * off, q.y - u.x * off)); } };
  for (const { e } of model.items) {
    if ((e.kind === 'path' || e.kind === 'street-shared') && e.geom.type === 'line') line(elementPath(e), 0);
    else if (e.kind === 'road' && e.geom.type === 'line') { const P = { ...lib('road').params, ...e.params }; if (P.sidewalk > 600) for (const k of [1, -1]) line(elementPath(e), k * ((P.width ?? 7000) / 2 + P.sidewalk * 0.5)); } else if (e.kind === 'plaza' && e.geom.type === 'area') {
      const o = elementOutline(e), xs = o.map((p) => p.x), ys = o.map((p) => p.y), step = Math.max(1700, Math.sqrt(polyArea(o)) / 12);
      for (let y = Math.min(...ys) + step / 2; y < Math.max(...ys); y += step) for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step) if (pointInPoly(v2(x, y), o)) all.push(v2(x, y));
    }
  }
  onWays.set(model, all);
  return all;
}

/** Which way a thing faces, if it does: a kiosk, a house and a wall of water by their front, an amphitheatre towards its stage. */
function facing(model: SiteModel, { e }: SiteGoal): number | null {
  const fine = e && dressed(e);
  if (fine?.geom.type === 'point') return ((fine.geom.rot - 90) * Math.PI) / 180;
  if (!e || e.geom.type !== 'point') return null;
  if (e.kind === 'amphitheater') {
    const ps = (model.items.find((i) => i.e === e)?.s.prims ?? []).flatMap((p) => (p.t === 'prism' ? [{ c: centroid(p.poly), z: primTop(p) }] : [])), top = Math.max(...ps.map((p) => p.z)), low = Math.min(...ps.map((p) => p.z)), mean = (by: (z: number) => number) => { const n = ps.reduce((m, p) => m + by(p.z), 0) || 1; return v2(ps.reduce((m, p) => m + p.c.x * by(p.z), 0) / n, ps.reduce((m, p) => m + p.c.y * by(p.z), 0) / n); };
    const a = mean((z) => z - low), b = mean((z) => top - z);
    return ps.length > 1 && Math.hypot(b.x - a.x, b.y - a.y) > 100 ? Math.atan2(b.y - a.y, b.x - a.x) : null;
  }
  return /^(kiosk|toilets|shelter-above|fountain-wall|house-)/.test(e.kind) ? ((e.geom.rot - 90) * Math.PI) / 180 : null;
}
/** How much of the picture is taken up by things right before the eye (0 … 1). */
function crowded(w: WalkWorld, eye: Place, to: number): number {
  let sum = 0;
  for (const a of [-0.42, -0.24, -0.08, 0.08, 0.24, 0.42]) for (const t of [-0.22, 0.02]) { const d = w.meets(eye, { x: Math.cos(to + a) * Math.cos(t), y: Math.sin(to + a) * Math.cos(t), z: Math.sin(t) }, 5200); if (d < 5200) sum += 1 - d / 5200; }
  return sum / 12;
}

/** Where a thing is seen best: in full, near enough, from a path, from its front, with nothing right before one and with the site behind it. */
function before(model: SiteModel, w: WalkWorld, s: SiteGoal, crowns: Crown[]): Stand | null {
  const dom = model.terrain.domain, mid = v2((dom.minX + dom.maxX) / 2, (dom.minY + dom.maxY) / 2), g = model.terrain.z(s.c), large = s.r > 14000 && s.aim > 4500, good = Math.max(3800, Math.min(large ? 36000 : 17000, s.r * (large ? 1.25 : 1.55) + 3200)), others = siteSights(model).filter((q) => q !== s && !q.within), front = facing(model, s);
  const look: Stand['look'] = [s.c.x, s.c.y, g + s.aim], rim = s.outline.filter((_, i, l) => l.length < 9 || i % Math.ceil(l.length / 8) === 0), marks = [[0, 0, s.aim], [0, 0, s.aim * 0.3], ...rim.map((p) => [(p.x - s.c.x) * 0.7, (p.y - s.c.y) * 0.7, s.aim * 0.6])];
  const spots = [1, 1.35, 0.75, 1.8].flatMap((k) => Array.from({ length: 24 }, (_, i) => v2(s.c.x + Math.cos((i * Math.PI) / 12) * good * k, s.c.y + Math.sin((i * Math.PI) / 12) * good * k)));
  let best: Stand | null = null, high = -Infinity;
  for (const q of [...spots, ...wayPlaces(model).filter((p) => { const d = Math.hypot(p.x - s.c.x, p.y - s.c.y); return d > good * 0.5 && d < good * 2.4; })]) {
    const place = placeAt(model, w, q.x, q.y);
    if (!place) continue;
    const d = Math.hypot(place.x - s.c.x, place.y - s.c.y), off = away(place, s.outline);
    if (off < 1300) continue;
    const eye = eyesAt(place), to = Math.atan2(s.c.y - place.y, s.c.x - place.x);
    let more = 0;
    for (const q of others) { const b = Math.atan2(q.c.y - place.y, q.c.x - place.x), far = Math.hypot(q.c.x - place.x, q.c.y - place.y); if (far > d * 1.3 && far < 45000 && Math.abs(Math.atan2(Math.sin(b - to), Math.cos(b - to))) < 0.55) more += q.worth * 0.1; }
    const inward = Math.cos(to - Math.atan2(mid.y - place.y, mid.x - place.x));
    let mark = -Math.abs(Math.log(d / good)) * (large ? 2 : 0.8) + (w.paved(place) ? 0.8 : 0) + Math.min(0.5, more) + inward * 0.3 + (front === null ? 0 : Math.cos(to + Math.PI - front) * (large ? 2.4 : 1));
    // (The rest can only make it worse.)
    if (mark <= high) continue;
    mark -= crowded(w, eye, to) * 5;
    let cover = 0;
    for (const [x, y, z] of marks) {
      // (Up to the thing itself: it does not hide itself.)
      const q: Place = { x: s.c.x + x, y: s.c.y + y, z: g + z }, l = Math.hypot(q.x - eye.x, q.y - eye.y), t = Math.max(0, Math.min(1, (off - 250) / l)), e: Place = { x: eye.x + (q.x - eye.x) * t, y: eye.y + (q.y - eye.y) * t, z: eye.z + (q.z - eye.z) * t };
      cover += buried(model, eye, e) ? 1 : Math.min(1, w.hidden(eye, e) / 3 + throughCrowns(eye, e, crowns) / 1500);
    }
    mark -= (cover / marks.length) * 4;
    if (mark > high) { high = mark; best = { place, look }; }
  }
  return best;
}

/** In a square, an area, a street: from where most of what stands there lies in sight. n: another view. */
function inside(model: SiteModel, w: WalkWorld, s: SiteGoal, n: number): Stand | null {
  const o = s.outline, xs = o.map((p) => p.x), ys = o.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), step = Math.max(1500, Math.max(x1 - x0, y1 - y0) / 14), places: Place[] = [];
  for (let y = y0 + step / 2; y < y1; y += step) for (let x = x0 + step / 2; x < x1; x += step) if (pointInPoly(v2(x, y), o)) { const p = placeAt(model, w, x, y, 600); if (p) places.push(p); }
  // (Over its middle, and into the site rather than out of it.)
  const dom = model.terrain.domain, aim = v2(s.c.x + ((dom.minX + dom.maxX) / 2 - s.c.x) * 0.35, s.c.y + ((dom.minY + dom.maxY) / 2 - s.c.y) * 0.35);
  const near = thingsOf(model).filter((q) => away(q.p, o) < 15000).map((q) => ({ ...q, z: q.z + model.terrain.z(q.p), worth: q.worth * (pointInPoly(q.p, o) ? 1 : 0.5) }));
  const view = viewsOver(w, places, near, { home: (p) => (Math.hypot(aim.x - p.x, aim.y - p.y) > 1500 ? Math.atan2(aim.y - p.y, aim.x - p.x) : null), most: n + 1, apart: Math.min(6000, s.r * 0.8) })[n];
  if (view) return view;
  if (n) return null;
  // Nothing stands there: from its edge over its middle.
  const p = [...places].sort((a, b) => Math.hypot(b.x - s.c.x, b.y - s.c.y) - Math.hypot(a.x - s.c.x, a.y - s.c.y))[0] ?? placeAt(model, w, s.c.x, s.c.y, 3000);
  return p ? { place: p, look: [s.c.x, Math.hypot(s.c.x - p.x, s.c.y - p.y) > 500 ? s.c.y : s.c.y + 5000, p.z + 900] } : null;
}

/** How much of a look along a street is shut by trunks, cars, walls and low crowns (0: nothing). */
function shut(w: WalkWorld, eye: Place, to: number, crowns: Crown[]): number {
  const far = 16000;
  let sum = 0, all = 0;
  for (let k = -5; k <= 5; k++) {
    const part = 1 - Math.abs(k) * 0.1, a = to + k * 0.05, d = w.meets(eye, { x: Math.cos(a), y: Math.sin(a), z: 0 }, far);
    all += part;
    if (d < far) sum += part * (1 - d / far);
  }
  // (And nothing large at the edges of the picture either.)
  let edge = 0;
  for (const a of [-0.62, -0.5, -0.38, 0.38, 0.5, 0.62]) { const d = w.meets(eye, { x: Math.cos(to + a), y: Math.sin(to + a), z: 0 }, 4200); if (d < 4200) edge += 1 - d / 4200; }
  return sum / all + edge * 0.4 + Math.min(1, throughCrowns(eye, { x: eye.x + Math.cos(to) * 25000, y: eye.y + Math.sin(to) * 25000, z: eye.z + 900 }, crowns) / 12000);
}
/** On the sidewalk of a street, looking along it, where the least stands in the way: a step behind a tree rather than before it. from: how far along it, and which way one looks (1: to its end, −1: back). */
function inStreet(model: SiteModel, w: WalkWorld, e: SiteElement, from: [number, 1 | -1][]): Stand | null {
  const path = elementPath(e), l = lengthOf(path), net = model.terrain.streets, P = { ...lib(e.kind).params, ...e.params }, half = (P.width ?? 5000) / 2, walk = P.sidewalk ?? 0, crowns = crownsOf(model, alongPath(path, l / 2).q, l / 2 + 30000);
  const posts = model.items.flatMap(({ e: q, s }) => (q.geom.type === 'point' && !s.house && closestTo(path, q.geom.p) < half + walk + 1500 ? [q.geom.p] : []));
  const tries: { mark: number; s: number; dir: 1 | -1; off: number }[] = [];
  from.forEach(([s0, dir], i) => {
    for (let k = 0; k < 8; k++) {
      const s = s0 + dir * k * 1900, { q, u } = alongPath(path, s), to = Math.atan2(u.y * dir, u.x * dir);
      if (s < 0 || s > l) break;
      for (const side of [1, -1]) (walk > 600 ? [0.5, 0.74, 0.3] : [0.5]).forEach((part, j) => {
        const off = side * (walk > 600 ? half + walk * part : half * part), x = q.x + u.y * off, y = q.y - u.x * off;
        let mark = i * 0.02 + j * 0.01 + k * 0.006;
        for (const p of posts) { const d = Math.hypot(p.x - x, p.y - y), a = Math.atan2(p.y - y, p.x - x) - to, turn = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); if (d < 10000 && turn < 0.75) mark += (1 - d / 10000) * (1 - turn * 0.8); }
        tries.push({ mark, s, dir, off });
      });
    }
  });
  let best: Stand | null = null, least = Infinity;
  for (const { mark: first, s, dir, off } of tries.sort((p, q) => p.mark - q.mark).slice(0, 16)) {
    const { q, u } = alongPath(path, s), end = Math.max(0, Math.min(l, s + dir * 30000)), on = alongPath(path, end), rest = 30000 - Math.abs(end - s), place = placeAt(model, w, q.x + u.y * off, q.y - u.x * off, 900);
    if (!place || (walk > 600 && net && !sidewalkAt(net, place))) continue;
    const aim = v2(on.q.x + on.u.x * dir * rest + on.u.y * off * 0.45, on.q.y + on.u.y * dir * rest - on.u.x * off * 0.45), mark = first + shut(w, eyesAt(place), Math.atan2(aim.y - place.y, aim.x - place.x), crowns);
    if (mark < least) { least = mark; best = { place, look: [aim.x, aim.y, model.terrain.z(on.q) + 1500] }; }
  }
  return best;
}
/** In a street: on its sidewalk, looking along it. */
function along(model: SiteModel, w: WalkWorld, s: SiteGoal): Stand | null {
  const l = lengthOf(elementPath(s.e!));
  return inStreet(model, w, s.e!, [0.16, 0.3, 0.42, 0.55].flatMap((k): [number, 1 | -1][] => [[l * k, 1], [l * (1 - k), -1]]));
}

const stands = new WeakMap<SiteModel, Map<string, Stand | null>>();
/** The best place to stand at a goal; null: there is none. */
export function siteStand(model: SiteModel, goal: Goal, n = 0): Stand | null {
  const s = siteSights(model).find((q) => q.id === goal.id);
  if (!s) return null;
  let mine = stands.get(model);
  if (!mine) stands.set(model, mine = new Map());
  const key = `${s.id}|${n}`;
  if (!mine.has(key)) {
    const w = siteWorld(model), c = placeAt(model, w, s.c.x, s.c.y, 6000);
    mine.set(key, (s.group === 'street' ? along(model, w, s) : s.within ? inside(model, w, s, n) : n ? null : before(model, w, s, crownsOf(model, s.c, 30000))) ?? (n || !c ? null : { place: c, look: [s.c.x, s.c.y + 4000, c.z + 1200] }));
  }
  return mine.get(key)!;
}

// ---------------------------------------------------------------- the tour

/** At most so many stops; two of them are at least so far apart; longer ways are not walked in full: one appears this far before their end. */
const STOPS = 12, APART = 5000, LONG = 46000, APPROACH = 15000;

/** A walk through what is most worth seeing, in a good order, from the start of the site. */
export function planSiteTour(model: SiteModel): TourPart[] {
  const w = siteWorld(model), first = siteStart(model, w), all = siteSights(model), chosen: { s: SiteGoal; at: Stand }[] = [], [x0, y0, x1, y1] = w.bounds, apart = Math.min(APART, Math.hypot(x1 - x0, y1 - y0) / 10);
  // (An area whose things are goals of their own is seen with them, and where one begins one is already.)
  const whole = all.filter((s) => !(s.within && away(first.place, s.outline) < 2500 && s.worth < 1.8)).filter((s) => s.e?.kind !== 'zone' || all.filter((q) => q !== s && q.worth >= 1 && q.e?.kind !== 'zone' && pointInPoly(q.c, s.outline)).length < 2);
  for (const s of [...whole].sort((a, b) => b.worth - a.worth)) {
    if (chosen.length === STOPS) break;
    if (s.worth < 0.5 || chosen.some((q) => Math.hypot(q.s.c.x - s.c.x, q.s.c.y - s.c.y) < apart)) continue;
    const at = siteStand(model, s);
    // (From nearly the same place the same way: one has seen it.)
    const turn = (x: Stand) => Math.atan2(x.look[1] - x.place.y, x.look[0] - x.place.x);
    if (at && !chosen.some((q) => { const far = Math.hypot(q.at.place.x - at.place.x, q.at.place.y - at.place.y); return far < 1500 || (far < 7000 && Math.cos(turn(q.at) - turn(at)) > 0.7); })) chosen.push({ s, at });
  }
  const order = shortest(first.place, chosen.map((q) => q.at.place)).map((i) => chosen[i]);
  const start: Stop = { id: 'start', kind: 'place', levelId: null, name: 'תחילת הסיור', ...first, stay: 1.6 }, parts: TourPart[] = [{ stops: [start], legs: [{ way: [start.place], look: start.look, stay: start.stay }] }];
  let at = start.place;
  for (const { s, at: stand } of order) {
    const stop: Stop = { id: s.id, kind: 'place', levelId: null, name: s.name, ...stand, stay: s.worth > 1.5 ? 3.4 : 2.6 }, way = w.route(at, stand.place), leg = (x: Place[]): Leg => ({ way: x, look: stand.look, stay: stop.stay }), part = parts[parts.length - 1];
    const l = way ? lengthOf(way) : 0;
    if (!way) parts.push({ stops: [stop], legs: [leg([stand.place])] });
    else if (l > LONG) { const end = lastOf(way, APPROACH), [a, b] = [end[0], alongPath(end, 4000).q]; parts.push({ stops: [stop], legs: [leg(end)], from: { place: a, look: [b.x, b.y, a.z + 1400] } }); } else { part.stops.push(stop); part.legs.push(leg(way)); }
    at = stand.place;
  }
  return parts;
}

/** The last piece of a way, of a given length. */
function lastOf(way: Place[], l: number): Place[] {
  const all = lengthOf(way), flat = pathPart(way, Math.max(0, all - l), all), zAt = (p: Vec2) => { let m = Infinity, z = way[0].z; way.slice(1).forEach((b, i) => { const a = way[i], h = closestOnSegment(p, a, b); if (h.d < m) { m = h.d; z = a.z + (b.z - a.z) * h.t; } }); return z; };
  return flat.map((p) => ({ x: p.x, y: p.y, z: zAt(p) }));
}

/** An order in which places are visited without much going back and forth, from a first one on. */
export function shortest(from: Vec2, places: Vec2[]): number[] {
  const left = new Set(places.map((_, i) => i)), way: number[] = [], far = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
  for (let at = from; left.size; ) { let b = -1, m = Infinity; for (const i of left) { const d = far(at, places[i]); if (d < m) { m = d; b = i; } } left.delete(b); way.push(b); at = places[b]; }
  // Crossings of the way are undone by turning the piece between them around.
  const p = (i: number) => (i < 0 ? from : places[way[i]]);
  for (let again = true, guard = 0; again && guard < 50; guard++) {
    again = false;
    for (let i = 0; i < way.length - 1; i++) for (let j = i + 1; j < way.length; j++) {
      const now = far(p(i - 1), p(i)) + (j + 1 < way.length ? far(p(j), p(j + 1)) : 0), then = far(p(i - 1), p(j)) + (j + 1 < way.length ? far(p(i), p(j + 1)) : 0);
      if (then < now - 1) { way.splice(i, j - i + 1, ...way.slice(i, j + 1).reverse()); again = true; }
    }
  }
  return way;
}

// ---------------------------------------------------------------- what a place is called

/** The ground by its kind, said of someone who stands on it. */
const ON: Record<string, string> = { path: 'בשביל', 'path-stepping': 'בשביל', plaza: 'ברחבה', seating: 'באזור הישיבה', lawn: 'במדשאה', 'ground-synthetic': 'במדשאה', sport: 'במגרש', parking: 'בחניה', deck: 'על הדק', gravel: 'על החצץ', terrace: 'במשטח המוגבה', 'ground-sand': 'על החול', 'ground-woodchips': 'על שבבי העץ' };
const areas = new WeakMap<SiteModel, { poly: Vec2[]; kind: string; order: number }[]>();

/** What a place in a site is called, and the goal it belongs to. */
export function siteWhere(model: SiteModel, p: Vec2, beside: Nearby | null = null): { id: string | null; name: string } {
  if (beside && !pointInPoly(p, beside.lot)) { const s = beside.around.model.terrain.streets; return { id: null, name: s && [...s.streets.values()].some((q) => [...q.carriage, ...q.walks].some((c) => pointInPoly(p, c))) ? 'ברחוב' : 'בשכונה' }; }
  const all = siteSights(model);
  let best: SiteGoal | null = null, m = Infinity;
  for (const s of all) if (s.within && s.group !== 'street' && pointInPoly(p, s.outline)) { const a = polyArea(s.outline); if (a < m) { m = a; best = s; } }
  // Beside a thing: that, unless one stands in a small place of its own.
  let near: SiteGoal | null = null, d = 4200;
  for (const s of all) if (!s.within && Math.hypot(p.x - s.c.x, p.y - s.c.y) < s.r + 9000) { const q = away(p, s.outline); if (q < d) { d = q; near = s; } }
  if (near && m > 4e8) return { id: near.id, name: `ליד ${near.name}` };
  if (best) return { id: best.id, name: best.name };
  const net = model.terrain.streets;
  if (net) {
    for (const [id, s] of net.streets) if ([...s.carriage, ...s.walks].some((c) => pointInPoly(p, c))) { const g = all.find((q) => q.id === id); return { id: g?.id ?? null, name: g?.name ?? 'ברחוב' }; }
    for (const [id, l] of net.lanes) if (l.paving.some((c) => pointInPoly(p, c))) { const g = all.find((q) => q.id === id); return { id: g?.id ?? null, name: g?.name ?? 'בסמטה' }; }
  }
  let list = areas.get(model);
  if (!list) areas.set(model, list = model.items.flatMap(({ e, s }) => (ON[e.kind] ? (s.surfaces.length ? s.surfaces.map((x) => x.poly) : [elementOutline(e)]).map((poly) => ({ poly, kind: e.kind, order: orderOf(e) })) : [])).sort((a, b) => b.order - a.order));
  const on = list.find((x) => pointInPoly(p, x.poly));
  return { id: null, name: on ? ON[on.kind] : 'בשטח הפתוח' };
}
