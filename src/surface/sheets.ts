// 6.1: the surface sheets (public/library/surfaces): photographs and computed pictures of wood, stone, cloth and ground
// that repeat without a seam. Their numbers are written by scripts/library/surfaces/pack.py.

import raw from './sheets.json';

export interface SheetInfo {
  /** Picture size, px, and what it shows, mm. */
  w: number; h: number; mm: number[];
  /** Average colour and the darkest, middle and lightest brightness (2 / 50 / 98 of 100), as light (linear). */
  mean: number[]; lo: number; mid: number; hi: number;
  /** Axes on which the picture goes on mirrored ('x', 'xy'). The others repeat as they are. */
  mirror?: string;
  /** Height range of its height picture, mm (none: no height picture). */
  top?: number;
}
export type SheetId = keyof typeof raw;
export const SHEETS = raw as Record<SheetId, SheetInfo>;
export const sheetPath = (id: SheetId, height = false) => `surfaces/${id}${height ? '-h' : ''}.webp`;
