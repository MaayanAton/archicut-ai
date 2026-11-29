// 4.0: a wall face in its own coordinates (as seen standing in front of it), for the face preview of the wall
// designer and for moving or centring a pattern on the face or on one of its zones.

import type { BuildingData, Wall, WallZone } from '../../building/types';
import type { BuildingModel } from '../../building/model';
import { levelOf, wallHeight } from '../../building/model';
import { faceFrame, holeOutline } from '../../building/wall4';

/** A wall face in its own coordinates: x from its left edge (as seen in front of it), z from the floor, mm. */
export interface FaceGeom {
  len: number;
  H: number;
  /** Left edge in the 3D texture mapping, and the level's elevation (where patterns that were never moved start). */
  a0: number;
  zLevel: number;
  /** Ends of the face along the wall axis (s from the wall's start). */
  f0: number; f1: number;
  xOf: (s: number) => number;
  holes: { pts: { x: number; z: number }[]; niche: boolean; door: boolean }[];
}

/** An area of a face (the whole face or a zone), in face coordinates. */
export interface FaceArea { x0: number; x1: number; z0: number; z1: number }

export function faceGeom(d: BuildingData, model: BuildingModel, w: Wall, side: 'L' | 'R'): FaceGeom {
  const level = levelOf(d, w.levelId);
  const wm = model.levels.flatMap((l) => l.walls).find((x) => x.w.id === w.id);
  const fr = faceFrame(wm?.outline ?? [], w, side);
  const sA = fr.sOf(0), sB = fr.sOf(fr.len);
  const ops = wm ? wm.openings.map((om) => om.o) : d.openings.filter((o) => o.wallId === w.id);
  const holes = ops
    // A niche opening on the other face does not cut this one.
    .filter((o) => !(o.variant === 'niche' && o.side !== side))
    .map((o) => ({ pts: holeOutline(o).map((p) => ({ x: fr.xOf(p.s), z: p.z })), niche: o.variant === 'niche', door: o.sill < 50 }));
  return { len: Math.max(1, fr.len), H: wm?.height ?? wallHeight(w, level), a0: fr.a0, zLevel: level.elevation, f0: Math.min(sA, sB), f1: Math.max(sA, sB), xOf: fr.xOf, holes };
}

export const faceArea = (fg: FaceGeom): FaceArea => ({ x0: 0, x1: fg.len, z0: 0, z1: fg.H });

/** The part of a face a zone covers (its along-wall limits, clipped to the face). */
export function zoneArea(fg: FaceGeom, z: WallZone): FaceArea {
  const s0 = Math.max(fg.f0, z.s0 ?? -Infinity), s1 = Math.min(fg.f1, z.s1 ?? Infinity);
  const xa = fg.xOf(s0), xb = fg.xOf(s1);
  return { x0: Math.max(0, Math.min(xa, xb)), x1: Math.min(fg.len, Math.max(xa, xb)), z0: Math.max(0, z.z0), z1: Math.min(fg.H, z.z1 ?? fg.H) };
}
