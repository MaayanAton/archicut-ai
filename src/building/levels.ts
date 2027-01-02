// 6.1: heights of levels. Changing the clear height of a level moves what stands on it or hangs from its ceiling:
// the levels above, the roof, ceiling lamps, drawn ceilings and stairs that lead up. A level can be copied on top of the building.

import { v2 } from '../geometry/vec';
import { intersection } from '../geometry/polybool';
import { polyArea } from '../site/poly';
import { duplicateIds } from './edit';
import { buildModel, sortedLevels } from './model';
import { roofGeom } from './roofs';
import { continued } from './stairTools';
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

/** A copy of a level on top of the building. A roof that would now stand in it goes up with it, and stairs that led to
 *  the last level go on to the new one. */
export function duplicateLevel(d: BuildingData, levelId: string, id: string, newId: () => string): { data: BuildingData; roofs: number; stairs: number } {
  const cur = d.levels.find((l) => l.id === levelId)!, top = sortedLevels(d).at(-1)!, elevation = top.elevation + top.ceilingHeight + cur.slabThickness;
  const ids = [...d.walls, ...d.rooms, ...d.furniture, ...d.columns, ...d.beams, ...d.slabs].filter((x) => x.levelId === levelId).map((x) => x.id);
  const r = duplicateIds(d, ids, v2(0, 0), newId), made = new Set(r.ids), over = buildModel(d).levels.find((l) => l.level.id === levelId)?.gross ?? [];
  const up = <T extends { id: string; levelId: string }>(l: T[]) => l.map((x) => (made.has(x.id) ? { ...x, levelId: id } : x));
  const covers = (q: BuildingData['roofs'][number]) => {
    if (q.levelId !== top.id || q.base < top.ceilingHeight - 30) return false;
    const o = roofGeom(q, 0).outline, part = over.flatMap((g) => intersection(o, g)).reduce((a, x) => a + polyArea(x.outer), 0);
    return part > polyArea(o) / 2;
  };
  const roofs = new Set(d.roofs.filter(covers).map((q) => q.id));
  const data: BuildingData = {
    ...r.data, levels: [...r.data.levels, { ...cur, id, name: `${cur.name} (עותק)`, elevation, background: null }],
    walls: up(r.data.walls), furniture: up(r.data.furniture), columns: up(r.data.columns), beams: up(r.data.beams), slabs: up(r.data.slabs),
    rooms: up(r.data.rooms).map((x) => (made.has(x.id) ? { ...x, name: x.name.replace(/ \(עותק\)$/, '') } : x)),
    roofs: r.data.roofs.map((q) => (roofs.has(q.id) ? { ...q, levelId: id, base: q.base - top.ceilingHeight + cur.ceilingHeight } : q)),
  };
  const more = d.stairs.map((s) => continued(data, s, newId())).filter((s) => !!s).filter((s) => s.levelId === top.id);
  return { data: more.length ? { ...data, stairs: [...data.stairs, ...more] } : data, roofs: roofs.size, stairs: more.length };
}
