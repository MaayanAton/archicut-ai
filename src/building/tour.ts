// 6.1: where a walk can lead: the rooms of all floors, balconies, the front of the house and its garden, with the best
// place to stand in each and what to look at there; and a guided tour through all of them. The 3D view walks it live,
// and the video of a tour is made from the same plan.

import { type Vec2, v2 } from '../geometry/vec';
import { centroid, pointInPoly, polyArea } from '../site/poly';
import { lib } from '../site/library';
import { sidewalkAt } from '../site/streets';
import type { BuildingModel, OpeningModel } from './model';
import type { Outside } from './outside';
import type { BuildingData } from './types';
import { type Place, walkRooms, type WalkWorld } from './walk';
import type { Leg, Point3 } from './walker';
import { roomViews } from './viewpoints';

/** Somewhere to go. */
export interface Goal {
  id: string;
  kind: 'room' | 'balcony' | 'front' | 'garden' | 'street';
  name: string;
  /** null: outside. */
  levelId: string | null;
}
/** Where one stands there, and what one looks at. */
export interface Stand { place: Place; look: Point3 }
export interface Stop extends Goal, Stand { /** How long the tour stays, seconds. */ stay: number }

/** Rooms and balconies floor by floor from the lowest, then the outside. (out: what lies around the house.) */
export function goals(d: BuildingData, m: BuildingModel, out: Outside | null = null): { levelId: string | null; name: string; list: Goal[] }[] {
  const rooms = new Map(walkRooms(m).map((x) => [x.level.id, x.rooms])), all: { levelId: string | null; name: string; list: Goal[] }[] = [];
  for (const lm of [...m.levels].sort((a, b) => a.level.elevation - b.level.elevation)) {
    const { id: levelId, name } = lm.level;
    const list: Goal[] = (rooms.get(levelId) ?? []).map((r) => ({ id: r.room.id, kind: 'room', name: r.room.name || 'חדר', levelId }));
    const open = d.slabs.filter((s) => s.levelId === levelId && s.kind === 'balcony' && polyArea(s.pts) > 2.5e6 && m.solids.some((x) => x.id === s.id));
    open.forEach((s, i) => list.push({ id: s.id, kind: 'balcony', name: open.length > 1 ? `מרפסת ${i + 1}` : 'מרפסת', levelId }));
    if (list.length) all.push({ levelId, name, list });
  }
  const yard: Goal[] = [{ id: 'front', kind: 'front', name: 'חזית הבית', levelId: null }];
  if (gardenItems(d, m, out).length > 2) yard.push({ id: 'garden', kind: 'garden', name: 'הגינה', levelId: null });
  if (out?.around) yard.push({ id: 'street', kind: 'street', name: 'הרחוב', levelId: null });
  all.push({ levelId: null, name: 'בחוץ', list: yard });
  return all;
}

/** Something in the garden that is worth a look: where, how much, and at what height. */
interface Sight { p: Vec2; worth: number; z: number }
/** What stands outside on the plot: items of the house, and what is drawn or laid out in its garden. */
function gardenItems(d: BuildingData, m: BuildingModel, out: Outside | null = null): Sight[] {
  const ground = d.groundLevel ?? 0, low = m.levels.filter((l) => Math.abs(l.level.elevation - ground) < 1300);
  const own = d.furniture.filter((f) => low.some((l) => l.level.id === f.levelId) && !low.some((l) => l.gross.some((g) => pointInPoly(f.p, g)))).map((f) => ({ p: f.p, worth: Math.min(3, 0.6 + (f.w * f.d) / 4e6), z: ground + Math.min(900, f.h / 2) }));
  for (const { e, s } of out?.own?.items ?? []) {
    const L = lib(e.kind), g = e.geom, tree = e.kind.startsWith('tree-') || e.kind === 'palm';
    if (s.car || /^(bollard|lamp|bin|gate|fence|wall|railing|curb|string)/.test(e.kind) || !(['furniture', 'leisure', 'play', 'water', 'built'].includes(L.category) || tree || /^(veg-bed|rock)/.test(e.kind))) continue;
    if (g.type === 'point') own.push({ p: g.p, worth: tree ? 0.35 : Math.min(3, 0.8 + ((e.params.w ?? 1000) * (e.params.d ?? 1000)) / 4e6), z: ground + 600 }); else if (g.type === 'area') own.push({ p: centroid(g.pts), worth: 1.5, z: ground + 100 });
  }
  return own;
}

/** The outline of the house in plan and how high it is. */
function houseOf(d: BuildingData, m: BuildingModel) {
  const pts = m.levels.flatMap((l) => l.gross.flat()), ground = d.groundLevel ?? 0;
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return { c: v2((x0 + x1) / 2, (y0 + y1) / 2), x0, y0, x1, y1, h: Math.max(2600, ...m.levels.map((l) => l.level.elevation + l.level.ceilingHeight - ground)), ground };
}

/** The way in: the entrance door, else the outer door or glass door that suits best; and the direction that leads out of it. */
export function entrance(d: BuildingData, m: BuildingModel): { c: Vec2; out: Vec2; z: number } | null {
  let best: { c: Vec2; out: Vec2; z: number } | null = null, high = 0;
  const ground = d.groundLevel ?? 0;
  for (const lm of m.levels) {
    if (lm.level.elevation < ground - 300 || lm.level.elevation > ground + 1500) continue;
    const nets = lm.rooms.flatMap((r) => (r.net ? [r.net] : [])), inside = (p: Vec2) => nets.some((n) => pointInPoly(p, n)) || lm.gross.some((g) => pointInPoly(p, g));
    for (const wm of lm.walls) for (const om of wm.openings) {
      const worth = wayIn(om);
      if (!worth) continue;
      const s = (om.s0 + om.s1) / 2, c = v2(wm.w.a.x + om.u.x * s, wm.w.a.y + om.u.y * s), off = wm.w.thickness / 2 + 300;
      const L = inside(v2(c.x + om.n.x * off, c.y + om.n.y * off)), R = inside(v2(c.x - om.n.x * off, c.y - om.n.y * off));
      if (L === R) continue;
      const k = L ? -1 : 1, mark = worth + Math.min(3000, om.s1 - om.s0) / 1e4;
      if (mark > high) { high = mark; best = { c, out: v2(om.n.x * k, om.n.y * k), z: lm.level.elevation }; }
    }
  }
  return best;
}
const wayIn = ({ o, def }: OpeningModel) => (o.sill > 150 || o.height < 1700 || o.variant === 'niche' ? 0 : o.kind === 'door-entry' ? 4 : def.door && !def.glass ? 3 : def.door ? 2 : o.kind === 'vitrine' || o.variant === 'passage' ? 1 : 0);

/** The best place to stand at a goal. null: there is nowhere to stand. n: another view of the same room or garden. */
export function standAt(d: BuildingData, m: BuildingModel, w: WalkWorld, g: Goal, n = 0, around: Outside | null = null): Stand | null {
  if (g.kind === 'room') {
    const lm = m.levels.find((l) => l.level.id === g.levelId), r = lm?.rooms.find((x) => x.room.id === g.id);
    if (!lm || !r?.net) return null;
    const views = roomViews(d, m, g.id, n + 1), v = views[n];
    if (n && !v) return null;
    const c = v ? v2(v.pos[0], v.pos[1]) : r.center, place = w.near(c.x, c.y, lm.level.elevation, 3000);
    return place && pointInPoly(place, r.net) ? { place, look: v?.target ?? [place.x, place.y + 3000, place.z + 1300] } : null;
  }
  if (g.kind === 'balcony') {
    const s = d.slabs.find((x) => x.id === g.id), lm = m.levels.find((l) => l.level.id === g.levelId);
    if (!s || !lm) return null;
    // In its middle, looking away from the house.
    const z = lm.level.elevation + s.top, c = centroid(s.pts), house = lm.gross.length ? lm.gross.reduce((a, b) => (polyArea(a) > polyArea(b) ? a : b)) : null, place = w.near(c.x, c.y, z, 2500);
    if (!place || Math.abs(place.z - z) > 300) return null;
    const near = house ? closest(c, house) : v2(c.x, c.y + 1000), l = Math.hypot(c.x - near.x, c.y - near.y) || 1;
    return { place, look: [place.x + ((c.x - near.x) / l) * 6000, place.y + ((c.y - near.y) / l) * 6000, z + 1100] };
  }
  const h = houseOf(d, m);
  if (!h) return null;
  const e = entrance(d, m), door = e?.c ?? v2(h.c.x, h.y0), to = e?.out ?? v2(0, -1), side = v2(-to.y, to.x), eyes = (p: Place) => ({ ...p, z: p.z + EYE });
  if (g.kind === 'front') {
    // Far enough to see the house, a little to the side, so that it is not seen flat; and with nothing before it.
    const far = Math.min(12000, Math.max(5500, h.h * 1.15 + 3000)), look: Point3 = [door.x, door.y, h.ground + Math.min(3000, h.h * 0.42)];
    let some: Stand | null = null;
    for (const k of [1, 0.85, 0.7, 0.55, 0.4]) for (const a of [0.32, -0.32, 0]) {
      const x = door.x + to.x * far * k + side.x * far * k * a, y = door.y + to.y * far * k + side.y * far * k * a, place = w.near(x, y, h.ground, 900);
      if (!place || Math.abs(place.z - h.ground) >= 500 || Math.hypot(place.x - x, place.y - y) >= 1200) continue;
      some ??= { place, look };
      if (!around || w.hidden(eyes(place), { x: door.x + to.x * 300, y: door.y + to.y * 300, z: h.ground + 1900 }) < 1) return { place, look };
    }
    return some;
  }
  if (g.kind === 'street') {
    // On the sidewalk or in the street some way off, with as much of the house in sight as the trees and hedges allow.
    const net = around?.around?.model.terrain.streets;
    if (!net) return null;
    const a0 = ((around!.around!.made.plot.rot - 90) * Math.PI) / 180, u = v2(Math.cos(a0), Math.sin(a0)), v = v2(-u.y, u.x), hw = Math.abs(v.x) * (h.x1 - h.x0) * 0.5 + Math.abs(v.y) * (h.y1 - h.y0) * 0.5, hd = Math.abs(u.x) * (h.x1 - h.x0) * 0.5 + Math.abs(u.y) * (h.y1 - h.y0) * 0.5;
    const seen = [-0.75, 0, 0.75].flatMap((k) => [0.35, 0.75].map((z): Place => ({ x: h.c.x + u.x * (hd + 200) + v.x * hw * k, y: h.c.y + u.y * (hd + 200) + v.y * hw * k, z: h.ground + h.h * z }))), leaves = crowns(around!, h);
    let best: Stand | null = null, high = -Infinity;
    for (const r of [0, 4000, 8000, 12000, 17000, 23000]) for (let a = -66; a <= 66; a += 6) {
      const t = a0 + (a * Math.PI) / 180, l = hd + 9000 + r, x = h.c.x + Math.cos(t) * l, y = h.c.y + Math.sin(t) * l, place = w.near(x, y, h.ground, 900);
      if (!place || Math.hypot(place.x - x, place.y - y) > 1200 || Math.abs(place.z - h.ground) > 400) continue;
      const walk = sidewalkAt(net, place), road = place.z < h.ground - 90;
      if (!road && !(walk && walk.kerb > 0 && walk.edge > 0)) continue;
      const eye = eyes(place), cover = seen.reduce((s, q) => s + Math.min(1, w.hidden(eye, q) / 3 + through(eye, q, leaves) / 1500), 0) / seen.length, wide = (2 * hw + 1000) / Math.hypot(place.x - h.c.x, place.y - h.c.y);
      // (Not flat from the front, the house as wide as the picture allows, no parked car right before one, and rather not in the middle of the road.)
      const k = 6000 / Math.hypot(place.x - h.c.x, place.y - h.c.y), close = w.hidden(eye, { x: place.x + (h.c.x - place.x) * k, y: place.y + (h.c.y - place.y) * k, z: place.z + 500 });
      const mark = -cover * 4 - Math.min(1, close / 5) * 0.8 - Math.max(0, Math.abs(Math.abs(a) - 30) - 8) / 40 - Math.max(0, wide - 0.95) * 2 - Math.max(0, 0.6 - wide) * 1.5 - (road ? 0.35 : 0);
      if (mark > high) { high = mark; best = { place, look: [h.c.x + u.x * hd * 0.5, h.c.y + u.y * hd * 0.5, h.ground + h.h * 0.42] }; }
    }
    return best;
  }
  return gardenViews(d, m, w, h, around)[n] ?? null;
}
/** The crowns of the trees around a house, as upright drums; below them one sees past. */
function crowns(out: Outside, h: { c: Vec2; ground: number }): { c: Vec2; r: number; lo: number; hi: number }[] {
  return [...(out.around?.model.items ?? []), ...(out.own?.items ?? [])].flatMap(({ e }) => {
    if (e.geom.type !== 'point' || lib(e.kind).category !== 'plants' || Math.hypot(e.geom.p.x - h.c.x, e.geom.p.y - h.c.y) > 60000) return [];
    const q = { ...lib(e.kind).params, ...e.params };
    return q.trunkH > 800 ? [{ c: e.geom.p, r: q.dia * 0.42, lo: h.ground + q.trunkH * 0.9, hi: h.ground + q.h }] : [];
  });
}
/** How much of a line of sight lies in crowns, mm. */
function through(a: Place, b: Place, list: ReturnType<typeof crowns>): number {
  const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
  let sum = 0;
  for (const { c, r, lo, hi } of list) {
    const s = ((c.x - a.x) * dx + (c.y - a.y) * dy) / l, q = Math.abs((c.x - a.x) * dy - (c.y - a.y) * dx) / l, z = a.z + ((b.z - a.z) * s) / l;
    if (q < r && s > -r && s < l + r && z > lo && z < hi) sum += Math.min(l, s + Math.sqrt(r * r - q * q)) - Math.max(0, s - Math.sqrt(r * r - q * q));
  }
  return sum;
}
/** Height of the eyes while a place is looked for, mm. */
const EYE = 1600;

/** The places from which the garden is seen best: most of what stands in it lies in sight, if possible with the house behind it. A second one shows other things. */
function gardenViews(d: BuildingData, m: BuildingModel, w: WalkWorld, h: NonNullable<ReturnType<typeof houseOf>>, out: Outside | null): Stand[] {
  const items = gardenItems(d, m, out);
  if (!items.length) return [];
  const on = out && (out.around || d.lot.length > 2) ? out.lot : null, xs = on ? on.map((p) => p.x) : items.map((i) => i.p.x), ys = on ? on.map((p) => p.y) : items.map((i) => i.p.y), by = on ? -700 : 5500, step = 2000;
  const x0 = Math.min(...xs) - by, x1 = Math.max(...xs) + by, y0 = Math.min(...ys) - by, y1 = Math.max(...ys) + by, places: { place: Place; seen: { i: number; a: number; worth: number }[] }[] = [];
  for (let y = y0; y <= y1; y += Math.max(step, (y1 - y0) / 24)) for (let x = x0; x <= x1; x += Math.max(step, (x1 - x0) / 24)) {
    if (on && !pointInPoly(v2(x, y), on)) continue;
    const place = w.near(x, y, h.ground, 500);
    if (!place || Math.abs(place.z - h.ground) > 500 || Math.hypot(place.x - x, place.y - y) > 700) continue;
    const seen = items.flatMap((q, i) => {
      const l = Math.hypot(q.p.x - place.x, q.p.y - place.y);
      if (l < 1800 || l > 20000) return [];
      // (What one looks at does not hide itself.)
      const k = Math.max(0, 1 - 900 / l), cover = w.hidden({ ...place, z: place.z + EYE }, { x: place.x + (q.p.x - place.x) * k, y: place.y + (q.p.y - place.y) * k, z: place.z + EYE + (q.z - place.z - EYE) * k });
      return cover > 5 ? [] : [{ i, a: Math.atan2(q.p.y - place.y, q.p.x - place.x), worth: (q.worth * Math.min(1, l / 3500) * Math.min(1, 9000 / l)) / (1 + cover) }];
    });
    if (seen.length) places.push({ place, seen });
  }
  const views: Stand[] = [], used = new Set<number>();
  for (let n = 0; n < 2; n++) {
    let best: { place: Place; a: number; got: number[] } | null = null, high = 0;
    for (const { place, seen } of places) {
      if (views.some((v) => Math.hypot(v.place.x - place.x, v.place.y - place.y) < 6000)) continue;
      const home = Math.atan2(h.c.y - place.y, h.c.x - place.x);
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8, off = (b: number) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
        let mark = Math.max(0, 1 - off(home) / 1) * 1.1;
        const got: number[] = [];
        for (const s of seen) if (off(s.a) < 0.62) { mark += s.worth * (1 - 0.35 * (off(s.a) / 0.62)) * (used.has(s.i) ? 0.1 : 1); if (!used.has(s.i)) got.push(s.i); }
        if (got.length && mark > high) { high = mark; best = { place, a, got }; }
      }
    }
    if (!best || (n && best.got.length < 2)) break;
    for (const i of best.got) used.add(i);
    views.push({ place: best.place, look: [best.place.x + Math.cos(best.a) * 7000, best.place.y + Math.sin(best.a) * 7000, h.ground + 900] });
  }
  return views;
}
const closest = (p: Vec2, poly: Vec2[]): Vec2 => {
  let m = Infinity, out = poly[0];
  poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], ex = b.x - a.x, ey = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / (ex * ex + ey * ey || 1))), q = v2(a.x + ex * t, a.y + ey * t), l = Math.hypot(p.x - q.x, p.y - q.y); if (l < m) { m = l; out = q; } });
  return out;
};

/** A guided tour: parts that are walked in one go (between them one appears at the next place at once). */
export interface TourPart { stops: Stop[]; legs: Leg[] }

/** How long to stay in a room, seconds, by its size. */
const stayIn = (area: number) => (area < 6e6 ? 1.6 : area < 14e6 ? 3.2 : 4.4);

/**
 * From the street, if there is one, to the front of the house, through all rooms, floor by floor, with the balconies on
 * the way, and at last into the garden. Large rooms and gardens are seen from two places.
 */
export function planTour(d: BuildingData, m: BuildingModel, w: WalkWorld, around: Outside | null = null): TourPart[] {
  const stops: Stop[] = [], again = new Map<Stop, Stop>(), outside: Stop[] = [];
  for (const { list } of goals(d, m, around)) for (const g of list) {
    const area = g.kind === 'room' ? m.levels.flatMap((l) => l.rooms).find((r) => r.room.id === g.id)!.area : 0;
    if (g.kind === 'room' && area < 2.2e6) continue;
    const s = standAt(d, m, w, g, 0, around);
    if (!s) continue;
    const stop: Stop = { ...g, ...s, stay: g.kind === 'room' ? stayIn(area) : g.kind === 'balcony' ? 3 : 2.6 }, other = area > 28e6 || (g.kind === 'garden' && around?.own) ? standAt(d, m, w, g, 1, around) : null;
    (g.levelId ? stops : outside).push(stop);
    if (other) again.set(stop, { ...g, ...other, stay: 3 });
  }
  const street = outside.find((s) => s.kind === 'street'), front = outside.find((s) => s.kind === 'front'), garden = outside.find((s) => s.kind === 'garden'), first = street ?? front ?? stops[0] ?? garden;
  if (!first) return [];
  const left = stops.filter((s) => s !== first), parts: TourPart[] = [];
  let at = first.place;
  const go = (s: Stop, way: Place[] | null) => {
    const leg: Leg = { way: way ?? [s.place], look: s.look, stay: s.stay }, part = parts[parts.length - 1];
    if (way && part) { part.stops.push(s); part.legs.push(leg); } else parts.push({ stops: [s], legs: [leg] });
    at = s.place;
    const other = again.get(s);
    if (other) { again.delete(s); go(other, w.route(at, other.place)); }
  };
  go(first, null);
  if (street && front) go(front, w.route(at, front.place));
  while (left.length) {
    const next = w.nearest(at, left.map((s) => s.place)), i = next?.to ?? 0;
    go(left.splice(i, 1)[0], next?.way ?? null);
  }
  if (garden && garden !== first) go(garden, w.route(at, garden.place));
  return parts;
}
