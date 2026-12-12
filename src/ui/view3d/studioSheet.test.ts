import { describe, expect, it } from 'vitest';
import { addStillToSheets, freeSpot, STUDIO_KEY } from './studioSheet';

type It = { id: string; type: string; x: number; y: number; w: number; h: number };
type Sh = { id: string; name: string; paper: 'A3'; orientation: 'landscape'; blackWhite: boolean; frame: boolean; ruler: boolean; items: It[] };
const area = { x: 12, y: 12, w: 396, h: 273 };
let n = 0;
const id = () => `n${++n}`;
const place = (s: Sh) => ({ area, taken: s.items.map((i) => ({ x: i.x, y: i.y, w: i.w, h: i.h })) });
const overlap = (a: It, b: It) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const img = { dataUrl: 'data:image/jpeg;base64,AA', w: 1600, h: 900 };

describe('studio image on a sheet', () => {
  it('finds a free place clear of other drawings', () => {
    const at = freeSpot(area, [{ x: 200, y: 12, w: 208, h: 150 }], 100, 60)!;
    expect(at).not.toBeNull();
    expect(at.x + 100 <= 200 - 3 || at.y >= 12 + 150 + 3).toBe(true);
    expect(freeSpot(area, [{ x: 0, y: 0, w: 500, h: 400 }], 100, 60)).toBeNull();
  });

  it('never covers what is already on the sheet and moves nothing', () => {
    const items: It[] = [{ id: 'p', type: 'plan', x: 12, y: 12, w: 250, h: 200 }, { id: 'i', type: 'info', x: 300, y: 230, w: 108, h: 55 }];
    const sheets: Sh[] = [{ id: 's1', name: 'גיליון 1', paper: 'A3', orientation: 'landscape', blackWhite: false, frame: true, ruler: false, items }];
    const r = addStillToSheets(sheets, img, 'הדמיה', id, place);
    expect(r.sheet.id).toBe('s1');
    const added = r.sheet.items[2] as It & { imageKey: string; image: string };
    expect(added.imageKey).toBe(STUDIO_KEY);
    expect(added.image).toBe(img.dataUrl);
    expect(r.sheet.items.slice(0, 2)).toEqual(items);
    for (const o of items) expect(overlap({ ...added, h: added.h + 8 }, o)).toBe(false);
    expect(Math.abs(added.w / added.h - 16 / 9)).toBeLessThan(0.05);
  });

  it('opens a new sheet when no sheet has room', () => {
    const full: Sh[] = [{ id: 's1', name: 'גיליון 1', paper: 'A3', orientation: 'landscape', blackWhite: false, frame: true, ruler: false, items: [{ id: 'p', type: 'plan', x: 12, y: 12, w: 396, h: 273 }] }];
    const r = addStillToSheets(full, img, 'הדמיה', id, place);
    expect(r.sheets).toHaveLength(2);
    expect(r.sheet.name).toBe('גיליון הדמיה');
    expect(r.sheets[0]).toBe(full[0]);
    const r2 = addStillToSheets([...r.sheets.slice(0, 1), { ...r.sheet, items: [...r.sheet.items, { id: 'x', type: 'plan', x: 12, y: 12, w: 396, h: 273 }] }], img, 'הדמיה', id, place);
    expect(r2.sheet.name).toBe('גיליון הדמיה 2');
  });
});
