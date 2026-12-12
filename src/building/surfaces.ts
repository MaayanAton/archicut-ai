// 5.0: wall surfaces. Each side of a wall is one surface, or, when that side looks into several rooms (a long wall
// running past a living room, a kitchen and a bedroom), one surface per room. A surface is designed on its own:
// the whole side keeps its finish in Wall.left / Wall.right (as in 3.0 and 4.0), and a room's part of a shared side
// is a full-height zone tied to the room (WallZone.room, seg). Such a zone follows the room when walls move: its
// extents are computed again from the room outline every time the model is built. Its stored s0 / s1 are the
// extents when it was last applied, so 4.0 (which knows nothing of rooms on zones) still shows it in place.

import type { Vec2 } from '../geometry/vec';
import type { BuildingData, Finish, Wall, WallZone } from './types';
import type { BuildingModel } from './model';
import { faceInRoom, type Side } from './design';
import { faceRange } from './wall4';
import { wallLength } from './openings';
import type { FinishLike } from '../materials/finish';

export interface SurfRef { wallId: string; side: Side; room: string | null }

export const sameSurf = (a: SurfRef, b: SurfRef) => a.wallId === b.wallId && a.side === b.side && a.room === b.room;

export interface WallSurface extends SurfRef {
  /** Parts of the side along the wall (mm from its start). */
  parts: [number, number][];
  len: number;
  /** "קיר הסלון" etc. */
  roomName: string | null;
  finish: FinishLike;
  /** The room zone holding this surface's finish, when it has its own. */
  zoneId: string | null;
  /** The surface is the whole side (its finish is Wall.left / Wall.right). */
  whole: boolean;
}

let sn = 0;
const sid = () => `s${Date.now().toString(36)}${(sn++).toString(36)}`;

const clipTo = (parts: [number, number][], face: [number, number]): [number, number][] =>
  parts.map(([a, b]) => [Math.max(a, face[0]), Math.min(b, face[1])] as [number, number]).filter(([a, b]) => b - a > 20);

/** The zones of a wall as drawn: room zones get the current extents of their room (one zone per part). */
export function effectiveZones(w: Wall, nets: Map<string, Vec2[] | null>, outline: Vec2[] | null): WallZone[] {
  const zones = w.zones ?? [];
  if (!zones.some((z) => z.seg && z.room)) return zones;
  const out: WallZone[] = [];
  for (const z of zones) {
    const net = z.seg && z.room ? nets.get(z.room) : null;
    if (!net) { out.push(z); continue; }
    const face = outline ? faceRange(outline, w, z.side) : [0, wallLength(w)] as [number, number];
    const parts = clipTo(faceInRoom(w, z.side, net), face);
    if (!parts.length) { out.push(z); continue; }
    parts.forEach(([a, b], i) => out.push({ ...z, id: i ? `${z.id}~${i}` : z.id, s0: Math.round(a), s1: Math.round(b) }));
  }
  return out;
}

/** Room outlines of a wall's level, by room id. */
export function roomNets(m: BuildingModel, levelId: string): Map<string, Vec2[] | null> {
  const lm = m.levels.find((l) => l.level.id === levelId);
  return new Map((lm?.rooms ?? []).map((r) => [r.room.id, r.net]));
}

/** The surfaces of a wall: per side, the whole side, or one per room it looks into (plus what is left, if any). */
export function wallSurfaces(m: BuildingModel, w: Wall): WallSurface[] {
  const lm = m.levels.find((l) => l.level.id === w.levelId);
  const wm = lm?.walls.find((x) => x.w.id === w.id);
  const out: WallSurface[] = [];
  for (const side of ['L', 'R'] as const) {
    const face = wm ? faceRange(wm.outline, w, side) : [0, wallLength(w)] as [number, number];
    const base = side === 'L' ? w.left : w.right;
    const rooms = (lm?.rooms ?? []).filter((r) => r.net).map((r) => ({ r, parts: clipTo(faceInRoom(w, side, r.net!), face) })).filter((x) => x.parts.length)
      .map((x) => ({ ...x, len: x.parts.reduce((s, [a, b]) => s + b - a, 0) })).sort((a, b) => b.len - a.len);
    if (rooms.length <= 1) {
      const own = rooms[0] ? (w.zones ?? []).find((z) => fullSeg(z) && z.room === rooms[0].r.room.id && z.side === side) : undefined;
      out.push({ wallId: w.id, side, room: rooms[0]?.r.room.id ?? null, parts: [face], len: face[1] - face[0], roomName: rooms[0]?.r.room.name ?? null, finish: own?.finish ?? base, zoneId: own?.id ?? null, whole: !own });
      continue;
    }
    // Several rooms: the stretch between them (inside crossing walls) stays with the side's own finish.
    for (const { r, parts, len } of rooms) {
      const own = (w.zones ?? []).find((z) => fullSeg(z) && z.room === r.room.id && z.side === side);
      out.push({ wallId: w.id, side, room: r.room.id, parts, len, roomName: r.room.name, finish: own?.finish ?? base, zoneId: own?.id ?? null, whole: false });
    }
    // What is left of the side outside every room (not the short stretches hidden inside crossing walls).
    const cuts = rooms.flatMap((x) => x.parts).sort((a, b) => a[0] - b[0]);
    const rest: [number, number][] = [];
    let at = face[0];
    for (const [a, b] of cuts) { if (a - at > 400) rest.push([at, a]); at = Math.max(at, b); }
    if (face[1] - at > 400) rest.push([at, face[1]]);
    if (rest.length) out.push({ wallId: w.id, side, room: null, parts: rest, len: rest.reduce((t, [a, b]) => t + b - a, 0), roomName: null, finish: base, zoneId: null, whole: false });
  }
  return out;
}

/** The surface of a wall at a point along it (s, mm from its start) on one side. */
export function surfaceAt(m: BuildingModel, w: Wall, side: Side, s: number): WallSurface | null {
  const list = wallSurfaces(m, w).filter((x) => x.side === side);
  return list.find((x) => x.room !== null && x.parts.some(([a, b]) => s >= a - 1 && s <= b + 1)) ?? list.find((x) => x.room === null) ?? list[0] ?? null;
}

/** The surface a reference points at now (rooms and walls may have changed since it was chosen). */
export function findSurface(m: BuildingModel, w: Wall, ref: SurfRef): WallSurface | null {
  const list = wallSurfaces(m, w).filter((x) => x.side === ref.side);
  return list.find((x) => x.room === ref.room) ?? (list.length === 1 ? list[0] : null);
}

/**
 * Applies a finish to surfaces. A whole side gets it as its own finish; a room's part of a shared side gets (or
 * updates) its room zone, placed before the side's partial zones so that a dado or a band stays on top of it.
 */
/** A room's own finish over the full height of its part of a wall side (5.0), as opposed to a 6.0 height band. */
const fullSeg = (z: WallZone) => !!z.seg && z.z0 <= 0 && z.z1 === null;

/** 6.0: a height band for the wall design: from z0 up to z1 (null = up to the top of the wall). */
export interface SurfBand { z0: number; z1: number | null }
export const isFullBand = (b?: SurfBand | null) => !b || (b.z0 <= 0 && b.z1 === null);

/**
 * 6.0: the finish over a height band only (a dado, a band, the part above a height) of the chosen surfaces. A room's
 * band follows the room like its full-height finish; applying the same band again replaces it (nothing piles up).
 * Nothing else changes: not another room, not the other side of the wall.
 */
function applyBand(d: BuildingData, m: BuildingModel, refs: SurfRef[], finish: FinishLike, band: SurfBand): BuildingData {
  const z0 = Math.max(0, Math.round(band.z0)), z1 = band.z1 === null ? null : Math.round(band.z1);
  const label = z1 === null ? `מגובה ${z0}` : z0 <= 0 ? `עד גובה ${z1}` : `${z0}–${z1}`;
  return { ...d, walls: d.walls.map((w) => {
    const rs = refs.filter((r) => r.wallId === w.id);
    if (!rs.length) return w;
    const zones = [...(w.zones ?? [])];
    for (const ref of rs) {
      const sf = findSurface(m, w, ref);
      if (!sf) continue;
      const f = structuredClone(finish) as Finish;
      const s0 = sf.whole ? null : Math.round(Math.min(...sf.parts.map((p) => p[0]))), s1 = sf.whole ? null : Math.round(Math.max(...sf.parts.map((p) => p[1])));
      const same = (z: WallZone) => z.side === sf.side && z.z0 === z0 && z.z1 === z1 && (sf.room && !sf.whole ? !!z.seg && z.room === sf.room : !z.seg && z.s0 === s0 && z.s1 === s1);
      const i = zones.findIndex(same);
      const zone: WallZone = { id: i >= 0 ? zones[i].id : sid(), side: sf.side, s0, s1, z0, z1, finish: f, name: `${sf.roomName ?? 'קיר'} – ${label}`, ...(sf.room && !sf.whole ? { room: sf.room, seg: true as const } : {}) };
      if (i >= 0) zones[i] = zone; else zones.push(zone);
    }
    return { ...w, zones };
  }) };
}

export function applySurfaceFinish(d: BuildingData, m: BuildingModel, refs: SurfRef[], finish: FinishLike, band?: SurfBand | null): BuildingData {
  if (!isFullBand(band)) return applyBand(d, m, refs, finish, band!);
  const byWall = new Map<string, SurfRef[]>();
  for (const r of refs) { if (!byWall.has(r.wallId)) byWall.set(r.wallId, []); byWall.get(r.wallId)!.push(r); }
  const walls = d.walls.map((w) => {
    const rs = byWall.get(w.id);
    if (!rs) return w;
    let nw: Wall = { ...w, zones: w.zones ? [...w.zones] : undefined };
    for (const ref of rs) {
      const s = findSurface(m, nw, ref);
      if (!s) continue;
      const f = structuredClone(finish) as Finish;
      if (s.whole || s.room === null) {
        if (!s.whole) {
          // The rest of a shared side: rooms without a finish of their own keep the look they have now.
          const keep = wallSurfaces(m, nw).filter((o) => o.side === s.side && o.room !== null && !o.zoneId);
          const base = (s.side === 'L' ? nw.left : nw.right);
          nw = { ...nw, zones: [...keep.map((o) => ({ id: sid(), side: o.side, s0: Math.round(o.parts[0][0]), s1: Math.round(o.parts[o.parts.length - 1][1]), z0: 0, z1: null, finish: structuredClone(base), name: o.roomName ?? undefined, room: o.room!, seg: true as const })), ...(nw.zones ?? [])] };
        }
        nw = { ...nw, [s.side === 'L' ? 'left' : 'right']: f };
        continue;
      }
      const zones = [...(nw.zones ?? [])];
      const i = zones.findIndex((z) => fullSeg(z) && z.room === s.room && z.side === s.side);
      const s0 = Math.round(Math.min(...s.parts.map((p) => p[0]))), s1 = Math.round(Math.max(...s.parts.map((p) => p[1])));
      if (i >= 0) zones[i] = { ...zones[i], finish: f, s0, s1 };
      else zones.unshift({ id: sid(), side: s.side, s0, s1, z0: 0, z1: null, finish: f, name: s.roomName ?? undefined, room: s.room, seg: true });
      nw = { ...nw, zones };
    }
    return nw;
  });
  return { ...d, walls };
}

/** Removes a room surface's own finish (it shows the side's finish again). */
export function clearSurfaceFinish(d: BuildingData, ref: SurfRef): BuildingData {
  return { ...d, walls: d.walls.map((w) => {
    if (w.id !== ref.wallId || !w.zones) return w;
    const zones = w.zones.filter((z) => !(z.seg && z.room === ref.room && z.side === ref.side));
    return { ...w, zones: zones.length ? zones : undefined };
  }) };
}

/** Name of a surface for lists and titles. */
export function surfaceLabel(s: Pick<WallSurface, 'side' | 'roomName' | 'room'>, wallName?: string): string {
  const where = s.roomName ? `הצד הפונה אל ${s.roomName}` : s.room === null ? 'הצד החיצוני / ללא חדר' : 'צד';
  return wallName ? `${wallName} · ${where}` : where;
}

/** The surface of a wall under a point (plan): the side of the wall the point is on, and the room there. */
export function surfaceFromPoint(m: BuildingModel, w: Wall, p: Vec2): SurfRef | null {
  const L = wallLength(w);
  if (L < 1) return null;
  const ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
  const dx = p.x - w.a.x, dy = p.y - w.a.y;
  const side: Side = dx * -uy + dy * ux >= 0 ? 'L' : 'R';
  const s = surfaceAt(m, w, side, dx * ux + dy * uy);
  return s ? { wallId: w.id, side, room: s.room } : null;
}

/** Adds a surface to a choice, or takes it out when it is already there. */
export const toggleSurf = (list: SurfRef[], r: SurfRef): SurfRef[] => (list.some((x) => sameSurf(x, r)) ? list.filter((x) => !sameSurf(x, r)) : [...list, r]);
