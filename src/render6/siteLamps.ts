// The lamps of a site (streets, paths, gardens) as lights of the 3D view.

import { baseLevel } from '../site/prims';
import type { SiteModel } from '../site/section';
import type { LampDef } from './engine';

export function siteLamps(model: SiteModel): LampDef[] {
  const out: LampDef[] = [];
  for (const it of model.items) {
    const g = it.e.geom;
    // (A post that only blocks the way has no light.)
    if (g.type !== 'point' || !/lamp|light/.test(it.e.kind)) continue;
    const h = it.e.params.h ?? 4000;
    // (Its own housing does not shade it.)
    out.push({ id: it.e.id, x: g.p.x, y: g.p.y, z: baseLevel(it.e, model.terrain) + h - 150, color: '#ffd9a0', power: h > 2000 ? 2.4 : 0.5, type: 'point' });
  }
  return out;
}
