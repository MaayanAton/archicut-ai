// 6.1: heights of levels. Changing the clear height of a level moves what stands on it or hangs from its ceiling:
// the levels above, the roof, ceiling lamps, drawn ceilings and stairs that lead up.

import type { BuildingData } from './types';

/** The lowest clear height a level may have, mm. */
export const MIN_CEILING = 500;

/** Raises (or lowers) the ceiling of a level by some mm, together with everything above it. */
export function raiseCeiling(d: BuildingData, levelId: string, by: number): BuildingData {
  const lv = d.levels.find((l) => l.id === levelId);
  if (!lv || !by || lv.ceilingHeight + by < MIN_CEILING) return d;
  const old = lv.ceilingHeight, top = lv.elevation + old;
  // Levels whose floor is at this ceiling or above it (a mezzanine inside the level stays).
  const above = new Set(d.levels.filter((l) => l.id !== lv.id && l.elevation - l.slabThickness > top - 30).map((l) => l.id));
  const next = Math.min(...d.levels.filter((l) => above.has(l.id)).map((l) => l.elevation));
  const here = (x: { levelId: string }) => x.levelId === lv.id;
  return {
    ...d,
    levels: d.levels.map((l) => (l.id === lv.id ? { ...l, ceilingHeight: old + by } : above.has(l.id) ? { ...l, elevation: l.elevation + by } : l)),
    roofs: d.roofs.map((r) => (here(r) && r.base > old - 30 ? { ...r, base: r.base + by } : r)),
    slabs: d.slabs.map((s) => (here(s) && s.kind === 'ceiling' && s.top > old - 30 ? { ...s, top: s.top + by } : s)),
    furniture: d.furniture.map((f) => (here(f) && f.elev > 0 && Math.abs(f.elev + f.h - old) < 5 ? { ...f, elev: f.elev + by } : f)),
    stairs: d.stairs.map((s) => (here(s) && Math.abs(lv.elevation + s.rise - next) < 5 ? { ...s, rise: s.rise + by } : s)),
  };
}
