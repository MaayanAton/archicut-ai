// The lamps of a site (streets, paths, gardens) as lights of the 3D view.

import { baseLevel } from '../site/prims';
import type { SiteModel } from '../site/section';
import type { LampDef } from './engine';

export function siteLamps(model: SiteModel): LampDef[] {
  const out: LampDef[] = [];
  for (const it of model.items) {
    const g = it.e.geom;
    if (it.e.kind === 'string-lights') {
      // A light for every few bulbs.
      const line = it.s.prims.flatMap((p) => (p.t === 'cyl' ? [p] : []));
      for (let i = 0; i + 1 < line.length; i++) {
        const a = line[i], b = line[i + 1], n = Math.max(1, Math.round(Math.hypot(b.c.x - a.c.x, b.c.y - a.c.y) / 2600));
        for (let j = 0; j < n; j++) { const t = (j + 0.5) / n; out.push({ id: it.e.id, x: a.c.x + (b.c.x - a.c.x) * t, y: a.c.y + (b.c.y - a.c.y) * t, z: a.z1 + (b.z1 - a.z1) * t - 380, color: '#ffcf8f', power: 0.22, type: 'point' }); }
      }
      continue;
    }
    if (g.type !== 'point') continue;
    if (it.e.kind === 'fire-pit') { out.push({ id: it.e.id, x: g.p.x, y: g.p.y, z: baseLevel(it.e, model.terrain) + (it.e.params.h ?? 400) + 250, color: '#ff9a4d', power: 0.55, type: 'point', fire: true }); continue; }
    // (A post that only blocks the way has no light.)
    if (!/lamp|light/.test(it.e.kind)) continue;
    const h = it.e.params.h ?? 4000;
    // (Its own housing does not shade it.)
    out.push({ id: it.e.id, x: g.p.x, y: g.p.y, z: baseLevel(it.e, model.terrain) + h - 150, color: '#ffd9a0', power: h > 2000 ? 2.4 : 0.5, type: 'point' });
  }
  return out;
}
