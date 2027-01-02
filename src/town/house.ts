// 6.1: the houses of a neighbourhood as elements of a site: their numbers in the project, and what is made from them.

import type { RoofKind } from '../materials/roofTile';
import type { SiteElement } from '../site/types';
import { HOUSE_SIZES, type HouseSize, type HouseStyle } from './form';
import { HOUSE_COLORS, type HouseColors } from './paints';

export interface House { style: HouseStyle; size: HouseSize; colors: HouseColors; roof?: RoofKind }

const PREFIX = 'house-';
export const houseKind = (s: HouseStyle) => `${PREFIX}${s}`;
/** The style of a house of the library (null: the element is something else). */
export function houseStyle(kind: string): HouseStyle | null {
  const s = kind.startsWith(PREFIX) ? (kind.slice(PREFIX.length) as HouseStyle) : null;
  return s && s in HOUSE_SIZES ? s : null;
}

/** Roof coverings to choose from; the project keeps the place in this list. */
export const COVERS: { roof: RoofKind; label: string }[] = [
  { roof: 'marseille', label: 'רעפי מרסיי' }, { roof: 'pantile', label: 'רעפים גליים' }, { roof: 'mission', label: 'רעפים ספרדיים' }, { roof: 'flat', label: 'רעפים שטוחים' },
  { roof: 'slate', label: 'צפחה' }, { roof: 'shingle', label: 'שינגלס' }, { roof: 'seam', label: 'פח' },
];
/** Styles whose second colour is the one of the roof; the others have a second colour on their walls. */
export const ROOFED: ReadonlySet<HouseStyle> = new Set<HouseStyle>(['tiled', 'farm']);

/** The usual colours of the house number `look` of a style. */
export function usualColors(style: HouseStyle, look: number): HouseColors {
  const l = HOUSE_COLORS[style];
  return l[((Math.round(look) % l.length) + l.length) % l.length];
}

/** The house that an element of the site stands for. */
export function houseOf(e: SiteElement): House | null {
  const style = houseStyle(e.kind);
  if (!style) return null;
  const S = HOUSE_SIZES[style], q = (k: string, or: number) => { const v = e.params[k]; return Number.isFinite(v) ? v : or; }, look = Math.max(0, Math.round(q('look', 0)));
  const colors = { ...usualColors(style, look), wall: e.color };
  if (e.color2) colors[ROOFED.has(style) ? 'roof' : 'wall2'] = e.color2;
  return {
    style, colors, roof: COVERS[Math.max(0, Math.round(q('cover', 0)))]?.roof ?? 'marseille',
    size: { w: q('w', S.w[1]), d: q('d', S.d[1]), floors: q('floors', S.floors[1]), floorH: q('floorH', S.floorH), look, mirror: q('mirror', 0) > 0.5, shops: q('shops', 0) > 0.5 },
  };
}
