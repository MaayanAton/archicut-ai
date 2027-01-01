// 6.1: garden items that are designs of the house library (a sofa, a fire table, a heater): the furniture item that stands
// for a site element, so that both are drawn by the same detailed model in the same size, place and colours.

import type { BSolid } from '../building/model';
import type { Furniture } from '../building/types';
import { type Design, designById } from '../library/designs';
import { lib, prm } from './library';
import type { SiteModel } from './section';
import type { SiteElement } from './types';

const designFor = (e: SiteElement): Design | undefined => { const id = lib(e.kind).design; return id ? designById(id) : undefined; };

/** The furniture item that an element shows, or null: it is no such item. */
export function homeOf(e: SiteElement): Furniture | null {
  const x = designFor(e);
  if (!x || e.geom.type !== 'point') return null;
  return {
    id: e.id, levelId: '', kind: x.kinds[0], name: e.name, p: e.geom.p, rot: e.geom.rot, w: prm(e, 'w'), d: prm(e, 'd'), h: prm(e, 'h'), elev: 0, phase: 'new', material: e.material, model: x.id,
    color: e.color, color2: e.color2 ?? x.slots[1]?.color ?? e.color, color3: x.slots[2]?.color ?? e.color,
    ...(e.finish ? { mats: [e.finish.material], fins: [e.finish] } : {}),
  } as Furniture;
}
/** (Its blocks come from the design, so nothing is cut.) */
export const NO_SOLID = { id: '', type: 'furniture', levelId: '', phase: 'new', prims: [] } as unknown as BSolid;

/** The designs that a site shows. */
export function designsIn(model: SiteModel | null | undefined): Set<string> {
  const ids = new Set<string>();
  for (const it of model?.items ?? []) { const x = designFor(it.e); if (x) ids.add(x.id); }
  return ids;
}
