// 6.1: a house without lamps is dark at night. This finds the rooms that have none and gives each of them real ceiling
// lamps (ordinary items of the library, that can be moved, changed and deleted), and one beside the way in.

import { type Vec2, v2 } from '../geometry/vec';
import { closestOnSegment, dot, pointInPoly } from '../site/poly';
import { newFurniture } from './factories';
import { furn, itemLights } from './furniture';
import { type BPrim, type BuildingModel, furnitureOutline, type LevelModel, type RoomModel, shownEl } from './model';
import { furnitureTop, placeItem } from './place';
import { isOutdoors } from './roomUse';
import { entrance } from './tour';
import type { BuildingData, Furniture } from './types';

export interface DarkRoom { lm: LevelModel; rm: RoomModel; net: Vec2[] }

/** Lights a room: a decorative glow and a fire are not enough. (A lamp that is switched off counts: someone chose that.) */
const isLamp = (f: Furniture) => { const l = furn(f.kind).light; return !!l && !l.decorative && !l.fire && itemLights(f).length > 0; };

/** The rooms of the house (not its balconies and yards) that have no lamp at all. */
export function darkRooms(d: BuildingData, m: BuildingModel): DarkRoom[] {
  const lamps = d.furniture.filter((f) => shownEl(d, f) && isLamp(f)), out: DarkRoom[] = [];
  for (const lm of m.levels) for (const rm of lm.rooms) {
    const net = rm.net;
    if (!net || rm.area < 1e6 || isOutdoors(rm.room.name)) continue;
    const inIt = (levelId: string, x: number, y: number) => levelId === lm.level.id && pointInPoly(v2(x, y), net);
    if (lamps.some((f) => inIt(f.levelId, f.p.x, f.p.y)) || m.lights.some((l) => !l.decorative && !l.fire && inIt(l.levelId, l.x, l.y))) continue;
    out.push({ lm, rm, net });
  }
  return out;
}

/** A lamp for about this much of a room, mm each way. */
const REACH = 3600;
const fromWalls = (p: Vec2, net: Vec2[]) => Math.min(...net.map((a, i) => closestOnSegment(p, a, net[(i + 1) % net.length]).d));

/** Even places for lamps: rows along the longest wall. A room with corners in it gets those of them that are really in it. */
export function lampSpots(net: Vec2[], centre: Vec2): Vec2[] {
  let u = v2(1, 0), long = 0;
  net.forEach((a, i) => { const b = net[(i + 1) % net.length], l = Math.hypot(b.x - a.x, b.y - a.y); if (l > long) { long = l; u = v2((b.x - a.x) / l, (b.y - a.y) / l); } });
  const n = v2(-u.y, u.x), s = net.map((p) => dot(p, u)), t = net.map((p) => dot(p, n));
  const s0 = Math.min(...s), t0 = Math.min(...t), L = Math.max(...s) - s0, W = Math.max(...t) - t0;
  const many = (l: number) => Math.min(6, Math.max(1, Math.round(l / REACH))), cols = many(L), rows = many(W), out: Vec2[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = s0 + (L * (i + 0.5)) / cols, b = t0 + (W * (j + 0.5)) / rows, p = v2(a * u.x + b * n.x, a * u.y + b * n.y);
    if (pointInPoly(p, net) && fromWalls(p, net) > 400) out.push(p);
  }
  return out.length ? out : [centre];
}

/** What is above a place of a storey: the height of its underside over the floor, and whether it is level. None: open to the sky. */
function above(m: BuildingModel, lm: LevelModel, p: Vec2): { h: number; level: boolean } | null {
  const z = lm.level.elevation;
  let best: { h: number; level: boolean } | null = null;
  const look = (q: BPrim) => {
    if (q.t !== 'prism' || !pointInPoly(p, q.poly) || q.holes?.some((o) => pointInPoly(p, o))) return;
    const h = q.z0.c + q.z0.cx * p.x + q.z0.cy * p.y - z;
    if (h > 1900 && (!best || h < best.h)) best = { h, level: Math.abs(q.z0.cx) + Math.abs(q.z0.cy) < 1e-4 };
  };
  for (const s of m.solids) if (s.type === 'ceiling' || s.type === 'slab' || s.type === 'roof' || s.type === 'beam') s.prims.forEach(look);
  return best;
}

const TABLE = /^dining-(table|round|oval)/;

/** Ceiling lamps for the rooms that have none; a hanging lamp over a dining table and under a high or sloping ceiling. */
function lampsFor({ lm, rm, net }: DarkRoom, d: BuildingData, m: BuildingModel, newId: () => string): Furniture[] {
  const level = lm.level, own = d.furniture.filter((f) => f.levelId === level.id && shownEl(d, f));
  const tall = own.filter((f) => furn(f.kind).mount !== 'ceiling' && furnitureTop(f) > level.ceilingHeight - 300).map((f) => furnitureOutline(f));
  const size = rm.area < 6e6 ? 350 : 500, phase = d.renovation ? d.drawPhase : 'new', out: Furniture[] = [];
  const hang = (p: Vec2, h: number, low: number) => { const it = furn('pendant'), H = Math.round(Math.min(2200, Math.max(300, h - low))); out.push(newFurniture(newId(), level.id, 'pendant', p, 0, phase, { w: it.w, d: it.d, h: H, elev: Math.max(0, Math.round(h - H)) })); };
  const tables = own.filter((f) => TABLE.test(f.kind) && pointInPoly(f.p, net));
  for (const t of tables) { const top = above(m, lm, t.p); if (top) hang(t.p, top.h, t.elev + t.h + 850); }
  for (const p of lampSpots(net, rm.center)) {
    if (out.some((f) => Math.hypot(f.p.x - p.x, f.p.y - p.y) < 1700) || tall.some((o) => pointInPoly(p, o))) continue;
    const top = above(m, lm, p);
    // (Nothing above, or a hall two storeys high.)
    if (!top || top.h > 5000) continue;
    if (!top.level || top.h > 3300) { hang(p, top.h, 2150); continue; }
    const it = furn('ceiling-flush');
    out.push(newFurniture(newId(), level.id, 'ceiling-flush', p, 0, phase, { w: size, d: size, elev: Math.max(0, Math.round(top.h - it.h)) }));
  }
  return out;
}

/** A wall lamp on each side of the way in, where there is a wall for it and no lamp is near. */
function porch(d: BuildingData, m: BuildingModel, newId: () => string): Furniture[] {
  const e = entrance(d, m);
  if (!e) return [];
  const lm = m.levels.find((l) => l.level.elevation === e.z && l.walls.some((w) => w.openings.some((o) => at(w.w.a, o, e.c))));
  const wm = lm?.walls.find((w) => w.openings.some((o) => at(w.w.a, o, e.c))), om = wm?.openings.find((o) => at(wm.w.a, o, e.c));
  if (!lm || !wm || !om) return [];
  if (d.furniture.some((f) => f.levelId === lm.level.id && isLamp(f) && dot(v2(f.p.x - e.c.x, f.p.y - e.c.y), e.out) > 0 && Math.hypot(f.p.x - e.c.x, f.p.y - e.c.y) < 3500)) return [];
  const out: Furniture[] = [], kind = 'out-updown', it = furn(kind);
  for (const s of [om.s0 - 380, om.s1 + 380]) {
    // (The whole lamp on this wall, beside its other openings.)
    if (s < 200 || s > wm.length - 200 || wm.openings.some((o) => s > o.s0 - 180 && s < o.s1 + 180)) continue;
    const q = v2(wm.w.a.x + om.u.x * s + e.out.x * (wm.w.thickness / 2 + it.d), wm.w.a.y + om.u.y * s + e.out.y * (wm.w.thickness / 2 + it.d));
    if (lm.gross.some((g) => pointInPoly(q, g))) continue;
    const g = placeItem(d, m, lm.level, kind, q, 0);
    if (!g.note && Math.hypot(g.p.x - q.x, g.p.y - q.y) < 250) out.push(newFurniture(newId(), lm.level.id, kind, g.p, g.rot, d.renovation ? d.drawPhase : 'new', { elev: g.elev }));
  }
  return out;
}
/** Is this the opening whose middle is here? */
const at = (a: Vec2, o: { s0: number; s1: number; u: Vec2 }, c: Vec2) => { const s = (o.s0 + o.s1) / 2; return Math.hypot(a.x + o.u.x * s - c.x, a.y + o.u.y * s - c.y) < 5; };

/** The project with a lamp in every dark room and beside the way in. */
export function lightRooms(d: BuildingData, m: BuildingModel, newId: () => string): { data: BuildingData; rooms: number; lamps: number } {
  const made = darkRooms(d, m).map((r) => lampsFor(r, d, m, newId)).filter((l) => l.length), all = [...made.flat(), ...porch(d, m, newId)];
  return { data: all.length ? { ...d, furniture: [...d.furniture, ...all] } : d, rooms: made.length, lamps: all.length };
}
