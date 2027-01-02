// 6.0: a studio still (a realistic image made from the project by the 3D engine) placed on a submission sheet. The
// picture is kept as a JPEG inside the sheet's ordinary "3D view" item, so earlier versions still show it.

import type { SheetPaper } from '../../site/types';

/** The studio image made smaller (long side at most maxSide) and saved as JPEG, for keeping in the project. */
export async function stillForSheet(url: string, maxSide = 1800, q = 0.88): Promise<{ dataUrl: string; w: number; h: number }> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const k = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.round(img.width * k), h = Math.round(img.height * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.drawImage(img, 0, 0, w, h);
  return { dataUrl: c.toDataURL('image/jpeg', q), w, h };
}

interface SheetLike<I> { id: string; name: string; paper: SheetPaper; orientation: 'portrait' | 'landscape'; blackWhite: boolean; frame: boolean; ruler: boolean; items: I[] }
type View3dItem = { id: string; type: 'view3d'; x: number; y: number; w: number; h: number; view: 'iso' | 'persp'; image: string | null; imageKey: string; title: string };

/** Marks a sheet picture that came from the studio (it is not re-taken from the model). */
export const STUDIO_KEY = 'studio';

type Rect = { x: number; y: number; w: number; h: number };
const TITLE_GAP = 8;
const GAP = 3;

/** The first free place (top first, then right to left) for a w×h box inside the area, clear of the taken boxes. */
export function freeSpot(area: Rect, taken: Rect[], w: number, h: number, step = 4): { x: number; y: number } | null {
  if (w > area.w || h > area.h) return null;
  const hit = (x: number, y: number) => taken.some((r) => x < r.x + r.w + GAP && r.x < x + w + GAP && y < r.y + r.h + GAP && r.y < y + h + GAP);
  for (let y = area.y; y + h <= area.y + area.h + 1e-6; y += step) {
    for (let x = area.x + area.w - w; x >= area.x - 1e-6; x -= step) if (!hit(x, y)) return { x, y };
  }
  return null;
}

/**
 * Adds the image to the first sheet that has a free place for it (sized to a sensible width, never over another
 * drawing), or to a new A3 sheet "גיליון הדמיה" when no sheet has room. Nothing that is already on a sheet moves.
 * Returns the sheets and the sheet it went to.
 */
export function addStillToSheets<I extends { type: string }, S extends SheetLike<I>>(sheets: S[], img: { dataUrl: string; w: number; h: number }, title: string, newId: () => string, place: (s: S) => { area: Rect; taken: Rect[] }): { sheets: S[]; sheet: S } {
  const item = (x: number, y: number, w: number, h: number): I => ({ id: newId(), type: 'view3d', x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), view: 'persp', image: img.dataUrl, imageKey: STUDIO_KEY, title } satisfies View3dItem) as unknown as I;
  for (const s of sheets) {
    const { area, taken } = place(s);
    for (const want of [180, 150, 120, 95]) {
      const w = Math.min(want, area.w * 0.5);
      const h = (w * img.h) / img.w;
      const at = freeSpot(area, taken, w, h + TITLE_GAP);
      if (at) {
        const sheet = { ...s, items: [...s.items, item(at.x, at.y, w, h)] } as S;
        return { sheets: sheets.map((x) => (x.id === s.id ? sheet : x)), sheet };
      }
    }
  }
  const names = new Set(sheets.map((s) => s.name));
  let name = 'גיליון הדמיה';
  for (let i = 2; names.has(name); i++) name = `גיליון הדמיה ${i}`;
  const base = { id: newId(), name, paper: 'A3', orientation: 'landscape', blackWhite: false, frame: true, ruler: false, items: [] as I[] } as unknown as S;
  const a = place(base).area;
  let w = a.w - 12;
  let h = (w * img.h) / img.w;
  const maxH = a.h - 12 - TITLE_GAP;
  if (h > maxH) { h = maxH; w = (h * img.w) / img.h; }
  const sheet = { ...base, items: [item(a.x + (a.w - w) / 2, a.y + 6, w, h)] } as S;
  return { sheets: [...sheets, sheet], sheet };
}
