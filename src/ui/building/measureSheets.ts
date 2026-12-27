// 6.1: a level's plan, or a section, as drawings that can be measured: what to snap to, what lies under a point, and
// where a new measurement is kept.

import { uid } from '../../document/factory';
import { type Vec2, v2 } from '../../geometry/vec';
import { hitTestAll, findEl, type ElType } from '../../building/edit';
import { buildingLook, inWall, planLines, planSnap, sectionLines, sectionSnap } from '../../building/measures';
import type { BuildingModel } from '../../building/model';
import type { BSectionResult } from '../../building/section';
import type { BuildingData } from '../../building/types';
import { innerPoint, type Looked, type Measure } from '../../measure/model';
import { add, dist, mul, norm, perpL, pointInPoly, sub } from '../../site/poly';
import type { MeasureSheet } from '../measure/measuring';
import type { SetB } from './PlanEditor';

const once = <T,>(f: () => T) => { let v: { x: T } | null = null; return () => (v ??= { x: f() }).x; };
const MEASURED = new Set<ElType>(['wall', 'opening', 'furniture', 'stair', 'column', 'beam', 'slab', 'roof', 'floorZone']);

/** Where an item's label stands: in the middle of a wide item, beside a narrow one (away from its dimension lines). */
export function labelSpot(l: Looked): Vec2 {
  const o = l.outline, c = innerPoint(o), xs = o.map((p) => p.x), ys = o.map((p) => p.y);
  if (o.length !== 4) return c;
  const a = dist(o[0], o[1]), b = dist(o[1], o[2]), thin = Math.min(a, b);
  if (thin >= 700 && Math.max(...xs) - Math.min(...xs) >= 900 && Math.max(...ys) - Math.min(...ys) >= 700) return c;
  // The dimension lines run along sides 0-1 and 1-2; the label goes beyond the opposite long side.
  const u = a >= b ? norm(sub(o[1], o[0])) : norm(sub(o[2], o[1]));
  return add(c, mul(perpL(u), thin / 2 + 420));
}

const addTo = (setData: SetB, where: Pick<Measure, 'levelId' | 'sectionId'>) => (m: Pick<Measure, 'kind' | 'pts' | 'on' | 'ref' | 'off'>) => {
  setData((dd) => {
    // A new measurement is always seen: hidden dimensions are shown again.
    const { measureView: v, ...rest } = dd, { hide: _h, ...shown } = v ?? {};
    return { ...rest, ...(Object.keys(shown).length ? { measureView: shown } : {}), measures: [...(dd.measures ?? []), { id: uid(), ...where, ...m }] };
  });
};

export function planSheet(d: BuildingData, model: BuildingModel, levelId: string, setData: SetB): MeasureSheet {
  const lm = model.levels.find((l) => l.level.id === levelId), look = buildingLook(d, model);
  const probe = (ref: string): Looked | null => look({ id: '', levelId, kind: 'item', pts: [], ref });
  return {
    key: `p${levelId}`, vertical: false, units: d.units ?? 'm', grid: d.grid.snap && d.grid.size > 0 ? d.grid.size : null,
    snap: once(() => planSnap(d, model, levelId)), lines: once(() => planLines(d, model, levelId)), solid: inWall(model, levelId), look,
    pick(kind, p, tol) {
      if (kind === 'room') {
        const r = lm?.rooms.find((x) => x.net && pointInPoly(p, x.net));
        return r ? { ref: r.room.id, at: p } : { error: 'כאן אין חדר מוגדר. יוצרים חדר בכלי "חדר", ואז מודדים אותו.' };
      }
      const id = hitTestAll(d, model, levelId, p, tol).find((x) => MEASURED.has(findEl(d, x)!.type)), l = id ? probe(id) : null;
      return id && l ? { ref: id, at: labelSpot(l), off: 450 } : { error: 'לחצי על קיר, דלת, חלון, רהיט, מדרגות או גג.' };
    },
    onAdd: addTo(setData, { levelId }),
  };
}

export function sectionSheet(d: BuildingData, model: BuildingModel, res: BSectionResult, sectionId: string, setData: SetB): MeasureSheet {
  const look = buildingLook(d, model, res), shapes = [...res.beyond, ...res.cut];
  return {
    key: `s${sectionId}`, vertical: true, units: d.units ?? 'm', grid: null,
    snap: once(() => sectionSnap(res)), lines: once(() => sectionLines(res)), look,
    solid: (p) => shapes.some((c) => !c.line && c.type !== 'opening' && c.type !== 'furniture' && pointInPoly(p, c.poly.map((q) => v2(q.s, q.z)))),
    pick(_kind, p) {
      for (let i = shapes.length - 1; i >= 0; i--) {
        const c = shapes[i];
        if (c.line || !pointInPoly(p, c.poly.map((q) => v2(q.s, q.z)))) continue;
        const l = look({ id: '', levelId: '', sectionId, kind: 'item', pts: [], ref: c.id });
        if (l) return { ref: c.id, at: labelSpot(l), off: 350 };
      }
      return { error: 'לחצי על חלק של הבניין: קיר, חלון, דלת, גג או רהיט.' };
    },
    onAdd: addTo(setData, { levelId: '', sectionId }),
  };
}
