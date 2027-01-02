// 6.1: curtains of thick cloth. The light on their two sides is different: the room's on one, the window's on the other,
// only some centimetres apart, where the grid of the room (a point every 65 cm) knows a single light. So every such
// curtain gets points of its own right behind it, and points of the room that lie in its folds or behind it do not count.
// Millimetres, z up. Curtains that one sees through are left to the grid of the room.

import type { BSolid } from '../../building/model';
import { averageOf } from '../../materials/average';
import { linAt } from '../../site/prims';
import type { Grid } from './spaces';

/** An item that hangs somewhere: its middle, how it is turned, degrees, and its depth (its back is at the wall). */
export interface Hung { x: number; y: number; rot: number; d: number }

/** A piece of thick cloth, as wide as it hangs now. */
export interface Sheet {
  /** A lower corner of the plane of its points, and the way along it; the window lies to the left of that way. */
  x: number; y: number; z: number; ux: number; uy: number;
  w: number; h: number;
  /** How far the folds reach from that plane into the room. */
  deep: number;
}

/** Most of them in one room (the widest count); numbers of one in the table of the rooms ÷ 4. */
export const SHEETS = 10, PER_SHEET = 3;
/** Cloth that lets more than this of the picture behind it through is no thick one. */
const THICK = 0.3;
/** The points: how far behind the cloth, and from the wall at least; from each other, and from the edges. */
const BEHIND = 25, WALL = 12, GAP = 300;
export const RIM = 50;

/** The thick curtains among some solids. hung: where an item hangs, if it is a curtain. */
export function sheetsOf(solids: BSolid[], hung: (id: string) => Hung | undefined): Sheet[] {
  const out: Sheet[] = [];
  for (const s of solids) {
    const at = s.type === 'furniture' ? hung(s.id) : undefined;
    if (!at) continue;
    const r = (at.rot * Math.PI) / 180, ux = Math.cos(r), uy = Math.sin(r);
    // (Cloth is a strip of many points, in bands one above the other; rods, rings and the hem on the floor are not meant.)
    const bands = s.prims.flatMap((p) => {
      if (p.t !== 'prism' || p.poly.length <= 12 || (p.tex && averageOf(p.tex).clear > THICK)) return [];
      const a = p.poly.map((q) => (q.x - at.x) * ux + (q.y - at.y) * uy), b = p.poly.map((q) => (q.y - at.y) * ux - (q.x - at.x) * uy), z0 = linAt(p.z0, p.poly[0]), z1 = linAt(p.z1, p.poly[0]);
      return z1 - z0 < 30 ? [] : [{ a0: Math.min(...a), a1: Math.max(...a), b0: Math.min(...b), b1: Math.max(...b), z0, z1 }];
    }).sort((p, q) => p.a0 - q.a0);
    const panels: typeof bands = [];
    for (const b of bands) {
      const l = panels[panels.length - 1];
      if (!l || b.a0 > l.a1 + 60) panels.push({ ...b });
      else Object.assign(l, { a1: Math.max(l.a1, b.a1), b0: Math.min(l.b0, b.b0), b1: Math.max(l.b1, b.b1), z0: Math.min(l.z0, b.z0), z1: Math.max(l.z1, b.z1) });
    }
    for (const p of panels) if (p.a1 - p.a0 > 150 && p.z1 - p.z0 > 300) {
      const back = Math.min(p.b1 + BEHIND, Math.max(at.d / 2 - WALL, p.b1 - 40));
      out.push({ x: at.x + ux * p.a0 - uy * back, y: at.y + uy * p.a0 + ux * back, z: p.z0, ux, uy, w: p.a1 - p.a0, h: p.z1 - p.z0, deep: back - p.b0 });
    }
  }
  return out;
}

/** Where a point is, seen from a sheet: along it, towards the window from the plane of its points, and up. */
export const onSheet = (s: Sheet, x: number, y: number, z: number): [number, number, number] => [(x - s.x) * s.ux + (y - s.y) * s.uy, (y - s.y) * s.ux - (x - s.x) * s.uy, z - s.z];

/** Does a point lie in the folds of a thick curtain, or between it and the wall? */
export const behind = (list: Sheet[], x: number, y: number, z: number): boolean => list.some((s) => { const [a, b, c] = onSheet(s, x, y, z); return a > -10 && a < s.w + 10 && b > -s.deep - 20 && b < 450 && c > -30 && c < s.h + 30; });

/** The middle of a sheet, a hand's breadth in front of it: in which room it hangs. */
export const before = (s: Sheet): [number, number, number] => { const a = s.w / 2, b = s.deep + 100; return [s.x + s.ux * a + s.uy * b, s.y + s.uy * a - s.ux * b, s.z + s.h / 2]; };

/** The points behind a sheet: along it (x of the grid) and upwards (its y). at: where they start in the list. */
export function sheetGrid(s: Sheet, space: number, at: number): { grid: Grid; pts: number[] } {
  const many = (l: number) => Math.max(2, Math.round((l - 2 * RIM) / GAP) + 1), n: Grid['n'] = [many(s.w), many(s.h), 1], step: Grid['step'] = [(s.w - 2 * RIM) / (n[0] - 1), (s.h - 2 * RIM) / (n[1] - 1), 1], pts: number[] = [];
  for (let k = 0; k < n[1]; k++) for (let i = 0; i < n[0]; i++) { const a = RIM + i * step[0]; pts.push(s.x + s.ux * a, s.y + s.uy * a, s.z + RIM + k * step[1], space); }
  return { grid: { space, n, o: [s.x, s.y, s.z], step, at, sheet: s }, pts };
}
