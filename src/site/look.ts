// 6.1: what the parts of a site are made of in 3D when no finish was chosen for them: a lawn is grass, a path paving
// stones, a bench wood. A colour that was chosen shows as chosen; the usual colours of the plan stand for the natural ones.

import { mat } from '../materials/catalog';
import { richFinish, type FinishLike } from '../materials/finish';
import { lib, MATERIALS } from './library';
import type { MaterialId } from './types';

/** Surfaces that lie on the ground. */
const GROUND: Partial<Record<MaterialId, string>> = { grass: 'grass-natural', planting: 'groundcover', soil: 'soil', gravel: 'gravel', concrete: 'concrete', paving: 'pavers', stone: 'paving-stone', wood: 'deck-wood', rubber: 'rubber-safety' };
const GROUND_OF: Record<string, string> = { path: 'pavers', plaza: 'paving-stone', seating: 'paving-concrete', terrace: 'paving-stone' };
/** Wood that stands in gardens: the usual brown of the plan is this one in 3D. */
const GARDEN_WOOD = '#9c7650';
/** The colour a wooden part has when nobody chose one. */
export const woodColor = (color: string) => (color.toLowerCase() === MATERIALS.wood.color ? GARDEN_WOOD : color);
/** Everything that stands on it. */
const BODY: Partial<Record<MaterialId, string>> = { concrete: 'concrete', paving: 'concrete', stone: 'stone', wood: 'fw-natural', soil: 'soil', plaster: 'shlicht' };

const kept = new Map<string, FinishLike | null>();
/** The finish of a part without one of its own; null: a plain colour. */
export function siteLook(part: 'ground' | 'body', kind: string, material: MaterialId, color: string): FinishLike | null {
  const key = `${part}|${kind}|${material}|${color}`, hit = kept.get(key);
  if (hit !== undefined) return hit;
  const id = part === 'ground' ? GROUND_OF[kind] && material === lib(kind)?.material ? GROUND_OF[kind] : GROUND[material] : kind === 'deck' && material === 'wood' ? 'deck-wood' : BODY[material], usual = part === 'ground' || id === 'deck-wood' ? (lib(kind)?.color ?? MATERIALS[material].color) : null;
  if (part === 'body' && material === 'wood' && id !== 'deck-wood') color = woodColor(color);
  const f = id ? richFinish(id, usual && color.toLowerCase() === usual.toLowerCase() ? mat(id).color : color) : null;
  kept.set(key, f);
  return f;
}
