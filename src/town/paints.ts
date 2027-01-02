// 6.1: the colours of the neighbours' houses.

import { CATALOG } from '../materials/catalog';
import { type RoofKind } from '../materials/roofTile';
import { linear } from '../surface/compose';
import type { HouseStyle } from './form';
import type { Coat, Paints } from './mesh';

export interface HouseColors { /** The walls. */ wall: string; /** The second colour of the walls. */ wall2: string; /** The roof tiles. */ roof: string; frame: string; door: string; shutter: string; /** Awnings. */ cloth: string }

const C = (wall: string, wall2: string, roof: string, frame: string, door: string, shutter: string, cloth = '#8a4b3c'): HouseColors => ({ wall, wall2, roof, frame, door, shutter, cloth });
/** Usual sets of colours of every style. */
export const HOUSE_COLORS: Record<HouseStyle, HouseColors[]> = {
  modern: [C('#f2f0ea', '#6d6f72', '#a5614a', '#2e3134', '#7c5638', '#5b5f63'), C('#efeae0', '#b7a58f', '#a5614a', '#35383b', '#565b60', '#7a746b'), C('#f4f3ef', '#3f4246', '#a5614a', '#26282b', '#94683f', '#44474a'), C('#e4dfd5', '#8d8479', '#a5614a', '#4a4d50', '#6a4c35', '#6a645b')],
  tiled: [C('#f0e4cc', '#d9b98c', '#a5614a', '#f3f1ec', '#84583a', '#4f6b57'), C('#f5f0e4', '#cfc3ae', '#9a5540', '#6b4a33', '#7a5236', '#7a5233'), C('#e9d2b2', '#f3ead8', '#b0694e', '#f3f1ec', '#4f7186', '#56728a'), C('#f1d9c7', '#f6eee2', '#a5614a', '#f0ede6', '#84583a', '#8a5a44')],
  stone: [C('#e9e0cd', '#d8cbb2', '#a5614a', '#5a4632', '#7a5135', '#4d6a5a'), C('#efe8d8', '#d5c8ae', '#a5614a', '#e9e5db', '#466a83', '#4c6d88'), C('#e6dcc6', '#cdbf9f', '#a5614a', '#4a4038', '#70492f', '#6b4a32')],
  row: [C('#f3efe6', '#b9917a', '#a5614a', '#3b3e42', '#7a5236', '#6c7175'), C('#eee8db', '#8e979c', '#8f5240', '#f0eee9', '#466578', '#6c7175'), C('#f2ede2', '#c9a77f', '#a5614a', '#45484b', '#5c6166', '#7a6a58')],
  farm: [C('#f3ecdc', '#c9b48f', '#a5614a', '#f3f1ec', '#5d7f6c', '#4d6a5a'), C('#efe2c8', '#b98f63', '#945440', '#6b4a33', '#855235', '#6b4a33'), C('#f6f2e8', '#a8b5b0', '#a5614a', '#f3f1ec', '#547693', '#4f6d86')],
  flats: [C('#ebe4d6', '#b99d82', '#a5614a', '#e9e7e2', '#666b70', '#a9a294'), C('#f0eeea', '#8b9196', '#a5614a', '#4a4e52', '#5a5f63', '#b5b2aa'), C('#e5dccb', '#c6b193', '#a5614a', '#efede8', '#745a45', '#b0a48f'), C('#f2ede3', '#a7644e', '#a5614a', '#5a5d60', '#5f6367', '#bdb6a8')],
  tower: [C('#f2f2f0', '#7f878d', '#a5614a', '#3c4043', '#565b5f', '#9a9fa3'), C('#e2ddd2', '#5f666b', '#a5614a', '#2f3336', '#50565a', '#8a8f92'), C('#dfe2e3', '#b8aa95', '#a5614a', '#4b5054', '#565b5f', '#a4a8aa')],
};

const FIXED: Partial<Record<Coat, string>> = { slab: '#d6d1c5', white: '#f0ede6', trim: '#e9e6de', metal: '#a6abaf', dark: '#33363a', gravel: '#cfcac0', panel: '#0e141d', lamp: '#ffdca8', gate: '#d9d6cf' };
/** Roof coverings in their catalogue colour: the picture of the tiles is dyed from there. */
const roofBase = (kind: RoofKind) => CATALOG.find((m) => m.id === `roof-${kind}`)?.color ?? '#a5614a';

/** Colours of a house for its mesh. Pictures that have colours of their own (stone, wood, tiles) are only toned. */
export function housePaints(c: HouseColors, kind: RoofKind = 'marseille'): Paints {
  const out = {} as Paints, put = (k: Coat, hex: string) => { out[k] = linear(hex); }, over = (hex: string, base: string) => { const a = linear(hex), b = linear(base); return a.map((v, i) => Math.min(1.6, v / Math.max(0.01, b[i]))) as [number, number, number]; };
  for (const [k, v] of Object.entries(FIXED)) put(k as Coat, v!);
  put('wall', c.wall); put('wall2', c.wall2); put('frame', c.frame); put('door', c.door); put('shutter', c.shutter); put('cloth', c.cloth);
  out.roof = over(c.roof, roofBase(kind));
  // Stone and wood keep their picture, a little lighter or darker with the walls.
  const l = linear(c.wall), m = 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  out.stone = [0.93 + 0.12 * m, 0.92 + 0.13 * m, 0.88 + 0.16 * m]; out.wood = [1, 0.97, 0.94];
  return out;
}
