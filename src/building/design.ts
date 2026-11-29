// 4.0: interior design operations on walls and rooms: which room a wall face looks at, applying a finish to all the
// faces of a room (only the part of each face inside the room) or of the whole house, copying the design of a wall,
// and wall presets.

import type { Vec2 } from '../geometry/vec';
import { add, mul, norm, perpL, segmentInsideIntervals, sub } from '../site/poly';
import type { BuildingData, Finish, Room, Wall, WallZone } from './types';
import type { BuildingModel } from './model';
import { wallLength } from './openings';
import { faceRange } from './wall4';

export type Side = 'L' | 'R';

let zn = 0;
const zid = () => `z${Date.now().toString(36)}${(zn++).toString(36)}`;

/** Parts of a wall face (along the wall, mm from its start) that lie inside a room. */
export function faceInRoom(w: Wall, side: Side, net: Vec2[]): [number, number][] {
  const L = wallLength(w);
  if (L < 1 || net.length < 3) return [];
  const u = norm(sub(w.b, w.a)), n = perpL(u);
  const off = (side === 'L' ? 1 : -1) * (w.thickness / 2 + 30);
  const a = add(w.a, mul(n, off)), b = add(w.b, mul(n, off));
  return segmentInsideIntervals(a, b, net).map(([t0, t1]) => [t0 * L, t1 * L] as [number, number]).filter(([s0, s1]) => s1 - s0 > 50);
}

/** Names of the rooms a wall face looks at (longest part first, comma separated), or null (outside / no room). */
export function faceRoomName(m: BuildingModel, w: Wall, side: Side): string | null {
  const lm = m.levels.find((l) => l.level.id === w.levelId);
  if (!lm) return null;
  const found: { name: string; len: number }[] = [];
  for (const r of lm.rooms) {
    if (!r.net) continue;
    const len = faceInRoom(w, side, r.net).reduce((s, [a, b]) => s + b - a, 0);
    if (len > 0) found.push({ name: r.room.name, len });
  }
  return found.length ? found.sort((a, b) => b.len - a.len).map((f) => f.name).join(', ') : null;
}

/** The rooms a wall face looks at, with the parts of the face inside each one (longest first). */
export function faceRooms(m: BuildingModel, w: Wall, side: Side): { room: Room; parts: [number, number][]; len: number }[] {
  const lm = m.levels.find((l) => l.level.id === w.levelId);
  if (!lm) return [];
  const out: { room: Room; parts: [number, number][]; len: number }[] = [];
  for (const r of lm.rooms) {
    if (!r.net) continue;
    const parts = faceInRoom(w, side, r.net);
    const len = parts.reduce((s, [a, b]) => s + b - a, 0);
    if (len > 0) out.push({ room: r.room, parts, len });
  }
  return out.sort((a, b) => b.len - a.len);
}

/** Full-height zones over the parts of a face inside a room (a room's own finish on a face shared with other rooms). */
export function roomZones(side: Side, parts: [number, number][], finish: Finish, name: string): WallZone[] {
  return parts.map(([s0, s1]) => ({ id: zid(), side, s0: Math.round(s0), s1: Math.round(s1), z0: 0, z1: null, finish: structuredClone(finish), name }));
}

/** The faces of the walls around a room: wall, side and the part of the face inside the room. */
export function roomFaces(d: BuildingData, m: BuildingModel, room: Room): { w: Wall; side: Side; parts: [number, number][]; full: boolean }[] {
  const rm = m.levels.flatMap((l) => l.rooms).find((x) => x.room.id === room.id);
  if (!rm?.net) return [];
  const out: { w: Wall; side: Side; parts: [number, number][]; full: boolean }[] = [];
  for (const w of d.walls.filter((x) => x.levelId === room.levelId)) {
    for (const side of ['L', 'R'] as const) {
      const parts = faceInRoom(w, side, rm.net);
      if (!parts.length) continue;
      const L = wallLength(w);
      const cover = parts.reduce((s, [a, b]) => s + b - a, 0);
      out.push({ w, side, parts, full: parts.length === 1 && cover >= L - 2 * w.thickness - 120 });
    }
  }
  return out;
}


/**
 * Applies a finish to the faces of a room's walls. 'face': the whole face (or, for a wall shared with other rooms,
 * a zone over the part inside this room). 'band': a zone from z0 to z1 (z1 null = to the top), e.g. tiles to 1.20 m.
 */
export function applyRoomFinish(d: BuildingData, m: BuildingModel, room: Room, finish: Finish, mode: { kind: 'face' } | { kind: 'band'; z0: number; z1: number | null }): { data: BuildingData; faces: number } {
  const faces = roomFaces(d, m, room);
  if (!faces.length) return { data: d, faces: 0 };
  const byWall = new Map<string, typeof faces>();
  for (const f of faces) { if (!byWall.has(f.w.id)) byWall.set(f.w.id, []); byWall.get(f.w.id)!.push(f); }
  const walls = d.walls.map((w) => {
    const fs = byWall.get(w.id);
    if (!fs) return w;
    let nw: Wall = { ...w };
    for (const f of fs) {
      if (mode.kind === 'face' && f.full) { nw = { ...nw, [f.side === 'L' ? 'left' : 'right']: structuredClone(finish) }; continue; }
      const z0 = mode.kind === 'band' ? mode.z0 : 0, z1 = mode.kind === 'band' ? mode.z1 : null;
      const zones: WallZone[] = [...(nw.zones ?? [])];
      for (const [s0, s1] of f.parts) zones.push({ id: zid(), side: f.side, s0: f.full ? null : Math.round(s0), s1: f.full ? null : Math.round(s1), z0, z1, finish: structuredClone(finish), name: room.name });
      nw = { ...nw, zones };
    }
    return nw;
  });
  return { data: { ...d, walls }, faces: faces.length };
}

/**
 * Which walls a house-wide finish goes to: every face that looks into a room, or only interior walls (walls marked as
 * interior walls or partitions, and any wall with rooms on both sides, whatever its type).
 */
export interface HouseScope { walls: 'all' | 'interior'; levelId: string | null }

export interface HouseFace { w: Wall; side: Side; full: boolean; rooms: { room: Room; parts: [number, number][] }[] }

const wallLocked = (d: BuildingData, w: Wall) => !!w.locked || (!!w.layer && !!d.layers?.some((l) => l.id === w.layer && l.locked));

/** Joins parts of a face; a short gap (where another wall meets this face, between two rooms) counts as covered. */
function mergeParts(parts: [number, number][], gap = 700): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of [...parts].sort((p, q) => p[0] - q[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + gap) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}

/**
 * The wall faces a house-wide finish would change: faces (or the parts of faces) that look into a room. Walls to be
 * demolished and outer faces are never touched; locked walls are counted and left as they are.
 */
export function houseFaces(d: BuildingData, m: BuildingModel, scope: HouseScope): { faces: HouseFace[]; locked: number; rooms: number } {
  const faces: HouseFace[] = [];
  const rooms = new Set<string>();
  let locked = 0;
  for (const w of d.walls) {
    if ((scope.levelId && w.levelId !== scope.levelId) || w.phase === 'demolish') continue;
    const lm = m.levels.find((l) => l.level.id === w.levelId);
    if (!lm) continue;
    const wm = lm.walls.find((x) => x.w.id === w.id);
    const fs: HouseFace[] = [];
    for (const side of ['L', 'R'] as const) {
      const per = lm.rooms.filter((r) => r.net).map((r) => ({ room: r.room, parts: faceInRoom(w, side, r.net!) })).filter((x) => x.parts.length);
      if (!per.length) continue;
      // The whole face looks into rooms when the parts inside rooms join up and reach both of its ends (an end may
      // run into a wall that meets it, up to 400 mm).
      const [f0, f1] = wm ? faceRange(wm.outline, w, side) : [0, wallLength(w)];
      const all = mergeParts(per.flatMap((x) => x.parts));
      fs.push({ w, side, full: all.length === 1 && all[0][0] - f0 <= 400 && f1 - all[0][1] <= 400, rooms: per });
    }
    if (!fs.length || (scope.walls === 'interior' && w.kind === 'exterior' && fs.length < 2)) continue;
    if (wallLocked(d, w)) { locked++; continue; }
    for (const f of fs) { faces.push(f); for (const r of f.rooms) rooms.add(r.room.id); }
  }
  return { faces, locked, rooms: rooms.size };
}

/**
 * Applies a finish to the walls of the whole house (or one level), after the user confirmed it: a face that looks into
 * rooms along its whole length gets the finish as its face finish; a face only partly inside rooms gets zones over
 * those parts. Zones already on the faces (tiles up to 1.20 m...) stay on top.
 */
export function applyHouseFinish(d: BuildingData, m: BuildingModel, finish: Finish, scope: HouseScope): { data: BuildingData; faces: number; walls: number; locked: number; rooms: number } {
  const plan = houseFaces(d, m, scope);
  if (!plan.faces.length) return { data: d, faces: 0, walls: 0, locked: plan.locked, rooms: 0 };
  const byWall = new Map<string, HouseFace[]>();
  for (const f of plan.faces) { if (!byWall.has(f.w.id)) byWall.set(f.w.id, []); byWall.get(f.w.id)!.push(f); }
  const walls = d.walls.map((w) => {
    const fs = byWall.get(w.id);
    if (!fs) return w;
    let nw: Wall = { ...w };
    for (const f of fs) {
      if (f.full) { nw = { ...nw, [f.side === 'L' ? 'left' : 'right']: structuredClone(finish) }; continue; }
      nw = { ...nw, zones: [...(nw.zones ?? []), ...f.rooms.flatMap((r) => roomZones(f.side, r.parts, finish, r.room.name))] };
    }
    return nw;
  });
  return { data: { ...d, walls }, faces: plan.faces.length, walls: byWall.size, locked: plan.locked, rooms: plan.rooms };
}

/** The design of a wall (both faces and their zones), to paste on another wall. */
export interface WallStyle { left: Finish; right: Finish; zones: WallZone[] }

export const wallStyle = (w: Wall): WallStyle => structuredClone({ left: w.left, right: w.right, zones: w.zones ?? [] });

/** Pastes a wall's design: zones keep their heights; zones limited along the wall are scaled to the new length. */
export function pasteWallStyle(w: Wall, s: WallStyle, srcLength: number): Wall {
  const L = wallLength(w), k = srcLength > 0 ? L / srcLength : 1;
  const zones = s.zones.map((z) => ({ ...structuredClone(z), id: zid(), s0: z.s0 === null ? null : Math.round(z.s0 * k), s1: z.s1 === null ? null : Math.round(z.s1 * k) }));
  return { ...w, left: structuredClone(s.left), right: structuredClone(s.right), ...(zones.length ? { zones } : { zones: undefined }) };
}

/** Ready-made zones offered in the wall designer. */
export const ZONE_PRESETS: { id: string; label: string; z0: number; z1: number | null; along?: 'half' }[] = [
  { id: 'dado', label: 'חיפוי תחתון עד 1.20 מ׳', z0: 0, z1: 1200 },
  { id: 'wet', label: 'חיפוי עד 2.20 מ׳ (חדר רחצה)', z0: 0, z1: 2200 },
  { id: 'full', label: 'חיפוי כל גובה הפן', z0: 0, z1: null },
  { id: 'upper', label: 'חלק עליון מ-1.20 מ׳', z0: 1200, z1: null },
  { id: 'band', label: 'רצועה אופקית (0.90–1.10 מ׳)', z0: 900, z1: 1100 },
  { id: 'segment', label: 'מקטע לפי רוחב (חצי הקיר)', z0: 0, z1: null, along: 'half' },
];
