// 6.1: beds that are made: what lies on the mattress, in which colour, and where the mattress of every bed design is.

import type { FurnOpt } from './furniture';

export const BED_OPTS: FurnOpt[] = [
  { key: 'linen', label: 'מצעים', kind: 'choice', def: 'made', design: true, choices: [{ v: 'made', label: 'שמיכה וכריות' }, { v: 'throw', label: 'שמיכה, כריות וכיסוי רגליים' }, { v: 'bare', label: 'מזרן בלבד' }] },
  { key: 'accent', label: 'גוון כריות הנוי', kind: 'choice', def: 'auto', design: true, when: (o) => o.linen !== 'bare', choices: [
    { v: 'auto', label: 'מתאים למיטה' }, { v: 'white', label: 'לבן' }, { v: 'sand', label: 'חול' }, { v: 'sage', label: 'ירוק מרווה' }, { v: 'terracotta', label: 'טרקוטה' }, { v: 'blue', label: 'כחול אפור' }, { v: 'navy', label: 'כחול כהה' }, { v: 'plum', label: 'שזיף' }, { v: 'mustard', label: 'חרדל' }, { v: 'gray', label: 'אפור כהה' },
  ] },
];
/** Newly placed beds get the full set. */
export const BED_START = { linen: 'throw' };
export const ACCENTS: Record<string, string> = { white: '#efece6', sand: '#b9a789', sage: '#7c8673', terracotta: '#9a5f47', blue: '#6d7c8b', navy: '#2f3d50', plum: '#5e424d', mustard: '#a5823f', gray: '#5f6164' };

/** Where a mattress lies, mm: x from side to side, y from the foot to the head, its top; how far the cloth may fall. */
export interface Mattress {
  x0: number; x1: number; y0: number; y1: number; top: number;
  /** Below the top: the frame along the sides, and at the foot. */
  side: number; foot: number;
  /** There is a board at the foot: the cloth is tucked in. */
  tuck?: boolean;
  /** The bed stands between rails (bunk): tucked in on all sides. */
  rails?: boolean;
  /** The model has sleeping pillows of its own. */
  own?: boolean;
}
/** Measured on the models (mm, in the model's own size). */
export const MATTRESS: Record<string, Mattress[]> = {
  'bed-wing': [{ x0: -960, x1: 950, y0: -1080, y1: 1050, top: 718, side: 195, foot: 87, own: true }],
  'bed-low': [{ x0: -750, x1: 740, y0: -1060, y1: 970, top: 514, side: 280, foot: 280 }],
  'bed-walnut': [{ x0: -740, x1: 740, y0: -1030, y1: 970, top: 702, side: 222, foot: 222, own: true }],
  'bed-tufted': [{ x0: -900, x1: 900, y0: -980, y1: 850, top: 561, side: 183, foot: 183, own: true }],
  'bed-velvet': [{ x0: -990, x1: 1000, y0: -1040, y1: 990, top: 628, side: 280, foot: 200, tuck: true }],
  'bed-metal': [{ x0: -950, x1: 940, y0: -990, y1: 1000, top: 653, side: 205, foot: 200, tuck: true, own: true }],
  'bed-oak': [{ x0: -950, x1: 960, y0: -1010, y1: 1000, top: 539, side: 262, foot: 262 }],
  'bed-country': [{ x0: -920, x1: 910, y0: -1050, y1: 1050, top: 686, side: 245, foot: 105, tuck: true, own: true }],
  'bed-single-white': [{ x0: -480, x1: 480, y0: -1040, y1: 1000, top: 418, side: 60, foot: 60 }],
  'bed-kids-round': [{ x0: -460, x1: 470, y0: -960, y1: 950, top: 449, side: 60, foot: 60, tuck: true }],
  'bed-bunk-house': [{ x0: -505, x1: 478, y0: -940, y1: 940, top: 261, side: 70, foot: 70, rails: true }, { x0: -505, x1: 470, y0: -940, y1: 940, top: 1043, side: 70, foot: 70, rails: true }],
};
