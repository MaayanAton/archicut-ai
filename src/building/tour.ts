// 6.1: where a walk can lead: the rooms of all floors, balconies, the front of the house and its garden, with the best
// place to stand in each and what to look at there; and a guided tour through all of them. The 3D view walks it live,
// and the video of a tour is made from the same plan.

import { type Vec2, v2 } from '../geometry/vec';
import { centroid, pointInPoly, polyArea } from '../site/poly';
import type { BuildingModel, OpeningModel } from './model';
import type { BuildingData } from './types';
import { type Place, walkRooms, type WalkWorld } from './walk';
import type { Leg, Point3 } from './walker';
import { roomViews } from './viewpoints';

/** Somewhere to go. */
export interface Goal {
  id: string;
  kind: 'room' | 'balcony' | 'front' | 'garden';
  name: string;
  /** null: outside. */
  levelId: string | null;
}
/** Where one stands there, and what one looks at. */
export interface Stand { place: Place; look: Point3 }
export interface Stop extends Goal, Stand { /** How long the tour stays, seconds. */ stay: number }

/** Rooms and balconies floor by floor from the lowest, then the outside. */
export function goals(d: BuildingData, m: BuildingModel): { levelId: string | null; name: string; list: Goal[] }[] {
  const rooms = new Map(walkRooms(m).map((x) => [x.level.id, x.rooms])), out: { levelId: string | null; name: string; list: Goal[] }[] = [];
  for (const lm of [...m.levels].sort((a, b) => a.level.elevation - b.level.elevation)) {
    const { id: levelId, name } = lm.level;
    const list: Goal[] = (rooms.get(levelId) ?? []).map((r) => ({ id: r.room.id, kind: 'room', name: r.room.name || 'חדר', levelId }));
    const open = d.slabs.filter((s) => s.levelId === levelId && s.kind === 'balcony' && polyArea(s.pts) > 2.5e6 && m.solids.some((x) => x.id === s.id));
    open.forEach((s, i) => list.push({ id: s.id, kind: 'balcony', name: open.length > 1 ? `מרפסת ${i + 1}` : 'מרפסת', levelId }));
    if (list.length) out.push({ levelId, name, list });
  }
  const yard: Goal[] = [{ id: 'front', kind: 'front', name: 'חזית הבית', levelId: null }];
  if (gardenItems(d, m).length > 2) yard.push({ id: 'garden', kind: 'garden', name: 'הגינה', levelId: null });
  out.push({ levelId: null, name: 'בחוץ', list: yard });
  return out;
}

/** Items that stand outside, on the ground. */
function gardenItems(d: BuildingData, m: BuildingModel): Vec2[] {
  const low = m.levels.filter((l) => Math.abs(l.level.elevation - (d.groundLevel ?? 0)) < 1300);
  return d.furniture.filter((f) => low.some((l) => l.level.id === f.levelId) && !low.some((l) => l.gross.some((g) => pointInPoly(f.p, g)))).map((f) => f.p);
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

/** The best place to stand at a goal. null: there is nowhere to stand. n: another view of the same room. */
export function standAt(d: BuildingData, m: BuildingModel, w: WalkWorld, g: Goal, n = 0): Stand | null {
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
  if (g.kind === 'front') {
    const e = entrance(d, m), c = e?.c ?? v2(h.c.x, h.y0), out = e?.out ?? v2(0, -1), side = v2(-out.y, out.x);
    // Far enough to see the house, a little to the side, so that it is not seen flat.
    const far = Math.min(12000, Math.max(5500, h.h * 1.15 + 3000));
    for (const k of [1, 0.85, 0.7, 0.55, 0.4]) for (const a of [0.32, -0.32, 0]) {
      const x = c.x + out.x * far * k + side.x * far * k * a, y = c.y + out.y * far * k + side.y * far * k * a, place = w.near(x, y, h.ground, 900);
      if (place && Math.abs(place.z - h.ground) < 500 && Math.hypot(place.x - x, place.y - y) < 1200) return { place, look: [c.x, c.y, h.ground + Math.min(3000, h.h * 0.42)] };
    }
    return null;
  }
  const items = gardenItems(d, m);
  if (!items.length) return null;
  const c = v2(items.reduce((s, p) => s + p.x, 0) / items.length, items.reduce((s, p) => s + p.y, 0) / items.length);
  // The garden with the house behind it: from where most things lie between the place and the house.
  let best: Stand | null = null, high = -Infinity;
  for (let i = 0; i < 12; i++) for (const r of [4500, 6500, 8500]) {
    const a = (i * Math.PI) / 6, x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r, place = w.near(x, y, h.ground, 700);
    if (!place || Math.abs(place.z - h.ground) > 500 || Math.hypot(place.x - x, place.y - y) > 900) continue;
    const to = v2(h.c.x - place.x, h.c.y - place.y), l = Math.hypot(to.x, to.y) || 1;
    let mark = -Math.abs(l - Math.hypot(h.x1 - h.x0, h.y1 - h.y0) * 0.95) / 6000;
    for (const p of items) { const ex = p.x - place.x, ey = p.y - place.y, f = (ex * to.x + ey * to.y) / l, q = Math.abs(ex * to.y - ey * to.x) / l; if (f > 1200 && q < f * 0.62) mark += 2 / items.length; }
    if (mark > high) { high = mark; best = { place, look: [(c.x + h.c.x) / 2, (c.y + h.c.y) / 2, h.ground + 1200] }; }
  }
  return best;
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
 * From the front of the house through all rooms, floor by floor, with the balconies on the way, and at last into the
 * garden. Large rooms are seen from two places.
 */
export function planTour(d: BuildingData, m: BuildingModel, w: WalkWorld): TourPart[] {
  const stops: Stop[] = [], again = new Map<Stop, Stop>(), outside: Stop[] = [];
  for (const { list } of goals(d, m)) for (const g of list) {
    const area = g.kind === 'room' ? m.levels.flatMap((l) => l.rooms).find((r) => r.room.id === g.id)!.area : 0;
    if (g.kind === 'room' && area < 2.2e6) continue;
    const s = standAt(d, m, w, g);
    if (!s) continue;
    const stop: Stop = { ...g, ...s, stay: g.kind === 'room' ? stayIn(area) : g.kind === 'balcony' ? 3 : 2.6 }, other = area > 28e6 ? standAt(d, m, w, g, 1) : null;
    (g.levelId ? stops : outside).push(stop);
    if (other) again.set(stop, { ...g, ...other, stay: 3 });
  }
  const front = outside.find((s) => s.kind === 'front'), garden = outside.find((s) => s.kind === 'garden'), first = front ?? stops[0] ?? garden;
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
  while (left.length) {
    const next = w.nearest(at, left.map((s) => s.place)), i = next?.to ?? 0;
    go(left.splice(i, 1)[0], next?.way ?? null);
  }
  if (garden && garden !== first) go(garden, w.route(at, garden.place));
  return parts;
}
