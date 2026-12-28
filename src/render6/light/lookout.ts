// 6.1: from where a room is looked at all around, for the picture that its shiny things mirror (around.ts): away from the
// walls and from what stands in it, near the middle, at the height of the eyes. Pure arithmetic, no three.js.

import type { BSolid } from '../../building/model';
import { linAt } from '../../site/prims';
import type { SpaceMap } from './spaces';

export type P3 = [number, number, number];
/** A box: from, to. */
export type Box = [P3, P3];
export interface Lookout { at: P3; /** The box of the room. */ lo: P3; hi: P3 }

/** The boxes of what stands or hangs in the rooms. */
export function thingsOf(solids: BSolid[]): Box[] {
  return solids.flatMap((s) => (s.type !== 'furniture' && s.type !== 'column' && s.type !== 'stair' && s.type !== 'beam' ? [] : s.prims.map((p): Box => {
    if (p.t === 'cyl') return [[p.c.x - p.r, p.c.y - p.r, p.z0], [p.c.x + p.r, p.c.y + p.r, p.z1]];
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const q of p.poly) {
      const lo = linAt(p.z0, q), hi = linAt(p.z1, q);
      x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); z0 = Math.min(z0, lo); z1 = Math.max(z1, hi);
    }
    return [[x0, y0, z0], [x1, y1, z1]];
  })));
}

/** Heights above the floor that are tried, and the distance from everything that is enough, mm. */
const HIGH = [1450, 1200, 1700], FREE = 1100;

/** Null: there is no such room. */
export function lookout(m: SpaceMap, tops: Float32Array, id: number, things: Box[]): Lookout | null {
  const s = m.spaces[id - 1];
  if (!s) return null;
  const base = s.level * m.w * m.h, z = m.levels[s.level].z, own = (x: number, y: number) => {
    const i = Math.floor((x - m.x) / m.cell), j = Math.floor((y - m.y) / m.cell), c = j * m.w + i;
    return i >= 0 && j >= 0 && i < m.w && j < m.h && m.id[base + c] === id && m.from[base + c] === c;
  };
  let top = z;
  for (let j = Math.floor((s.y0 - m.y) / m.cell); j < Math.min(m.h, (s.y1 - m.y) / m.cell); j++) for (let i = Math.floor((s.x0 - m.x) / m.cell); i < Math.min(m.w, (s.x1 - m.x) / m.cell); i++) {
    const c = j * m.w + i;
    if (m.id[base + c] === id && m.from[base + c] === c) top = Math.max(top, tops[base + c]);
  }
  const lo: P3 = [s.x0, s.y0, z], hi: P3 = [s.x1, s.y1, Math.max(z + 600, top - 10)], cx = (s.x0 + s.x1) / 2, cy = (s.y0 + s.y1) / 2;
  const near = things.filter(([a, b]) => a[0] < s.x1 && b[0] > s.x0 && a[1] < s.y1 && b[1] > s.y0 && a[2] < hi[2] && b[2] > z);
  const nx = Math.max(1, Math.min(9, Math.round((s.x1 - s.x0) / 500))) | 1, ny = Math.max(1, Math.min(9, Math.round((s.y1 - s.y0) / 500))) | 1;
  let best: P3 = [cx, cy, Math.min(z + HIGH[0], (z + hi[2]) / 2)], most = -Infinity;
  for (const up of HIGH) {
    const h = Math.min(z + up, hi[2] - 300);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = s.x0 + ((s.x1 - s.x0) * (i + 0.5)) / nx, y = s.y0 + ((s.y1 - s.y0) * (j + 0.5)) / ny;
      if (!own(x, y)) continue;
      let free = Math.min(FREE, hi[2] - h, h - z);
      for (let a = 0; a < 16 && free > 100; a++) for (let d = 100; d < free; d += 100) if (!own(x + Math.cos((a * Math.PI) / 8) * d, y + Math.sin((a * Math.PI) / 8) * d)) free = d - 50;
      for (const [a, b] of near) { const dx = Math.max(a[0] - x, 0, x - b[0]), dy = Math.max(a[1] - y, 0, y - b[1]), dz = Math.max(a[2] - h, 0, h - b[2]); free = Math.min(free, Math.hypot(dx, dy, dz)); }
      const good = free - 0.12 * Math.hypot(x - cx, y - cy);
      if (good > most) { most = good; best = [x, y, h]; }
    }
  }
  return { at: best, lo, hi };
}
