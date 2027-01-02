import { describe, expect, it } from 'vitest';
import { lib, makeElement } from '../site/library';
import { v2, type Vec2 } from '../geometry/vec';
import { buildSiteModel } from '../site/section';
import { emptySite, migrateSite } from '../site/migrate';
import { elementOutline } from '../site/outline';
import { linAt } from '../site/prims';
import type { SiteElement } from '../site/types';
import { zoningTable } from '../site/urban';
import { boxOf, dressed, dressesOf, dressStyle, fitsDress, inDress, turnedFront, usualDress } from './dress';
import { houseOf } from './house';

const R = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
const el = (kind: string, pts: Vec2[], params: Record<string, number> = {}): SiteElement => { const e = makeElement(kind, { type: 'area', pts, curved: false }, `e${kind}`); return { ...e, params: { ...e.params, ...params } }; };
const site = (e: SiteElement) => ({ ...emptySite(), elements: [e] });

describe('6.1 a simple building shown as a detailed one', () => {
  it('reads the box of an outline from any of its sides, turned or with extra points', () => {
    expect(boxOf(R(0, 0, 12000, 9000))).toMatchObject({ w: 12000, d: 9000, rot: 0, c: { x: 6000, y: 4500 } });
    expect(boxOf(R(0, 0, 12000, 9000), 1)).toMatchObject({ w: 9000, d: 12000, rot: 90 });
    expect(boxOf([...R(0, 0, 12000, 9000)].reverse())).toMatchObject({ w: 12000, d: 9000, rot: 0 });
    expect(boxOf([v2(0, 0), v2(6000, 0), v2(12000, 0), v2(12000, 9000), v2(0, 9000)])).toMatchObject({ w: 12000, d: 9000 });
    const a = 0.4, t = R(0, 0, 12000, 9000).map((p) => v2(p.x * Math.cos(a) - p.y * Math.sin(a), p.x * Math.sin(a) + p.y * Math.cos(a)));
    expect(boxOf(t)!.rot).toBeCloseTo((a * 180) / Math.PI, 6);
    // Another shape has no box.
    expect(boxOf([v2(0, 0), v2(12000, 0), v2(12000, 5000), v2(5000, 5000), v2(5000, 9000), v2(0, 9000)])).toBeNull();
    expect(boxOf([v2(0, 0), v2(12000, 0), v2(15000, 9000), v2(0, 9000)])).toBeNull();
  });

  it('is a plain volume until a style is chosen, and again when it does not fit any more', () => {
    const e = el('massing', R(0, 0, 24000, 13000), { floors: 5 });
    expect(dressStyle(e)).toBeNull(); expect(dressed(e)).toBeNull();
    const on = inDress(e, 'flats');
    expect(dressStyle(on)).toBe('flats');
    expect(houseOf(dressed(on)!)).toMatchObject({ style: 'flats', size: { w: 24000, d: 13000, floors: 5, floorH: 3200 } });
    expect(dressed({ ...on, params: { ...on.params, floors: 30 } })).toBeNull();
    expect(fitsDress(el('massing', R(0, 0, 8000, 5000), { floors: 1 }), 'modern')).toBe(false);
    expect(dressesOf(el('building', R(0, 0, 12000, 9000), { h: 6800 }))).toEqual(['modern', 'tiled', 'stone', 'farm']);
    expect(dressed(inDress(on, null))).toBeNull();
    // A tree is never one.
    expect(dressed({ ...makeElement('tree-round', { type: 'point', p: v2(0, 0), rot: 0 }, 't'), params: { dress: 1 } })).toBeNull();
  });

  it('keeps its place, its size in the table and its plan; the front can be turned', () => {
    const e = el('massing', R(5000, 2000, 29000, 15000), { floors: 5 }), on = inDress(e, 'flats'), s = buildSiteModel(site(on)).items[0].s;
    expect(s.house).toMatchObject({ p: { x: 17000, y: 8500 }, rot: 0 });
    expect(elementOutline(on)).toEqual(elementOutline(e));
    expect(zoningTable(site(on)).massGfa).toBe(zoningTable(site(e)).massGfa);
    // It stands inside its outline (balconies and steps may stand out of it a little).
    for (const p of s.prims) if (p.t === 'prism') for (const q of p.poly) { expect(q.x).toBeGreaterThan(5000 - 2200); expect(q.x).toBeLessThan(29000 + 2200); expect(q.y).toBeGreaterThan(2000 - 2200); expect(q.y).toBeLessThan(15000 + 2200); }
    const turned = turnedFront(turnedFront(on));
    expect(dressed(turned)!.geom).toMatchObject({ rot: 180 });
    // The long side is the front until somebody turns it.
    expect(houseOf(dressed(inDress(el('massing', R(0, 0, 13000, 24000), { floors: 5 }), 'flats'))!)!.size.w).toBe(24000);
  });

  it('is saved with the project, and its own colour stays', () => {
    const on = inDress(el('building', R(0, 0, 12000, 9000), { h: 6800 }), 'tiled', { look: 2 });
    const back = migrateSite(JSON.parse(JSON.stringify(site(on)))).data.elements[0];
    expect(dressed(back)).toEqual(dressed(on));
    expect(dressed(on)!.color).not.toBe(lib('building').color);
    expect(dressed({ ...on, color: '#c0d0e0' })!.color).toBe('#c0d0e0');
    // About as tall as the plain building was (the parapet and what stands on the roof come on top).
    const top = (e: SiteElement) => Math.max(...buildSiteModel(site(e)).items[0].s.prims.map((p) => (p.t === 'prism' ? Math.max(...p.poly.map((q) => linAt(p.z1, q))) : 0)));
    expect(Math.abs(top(inDress(el('building', R(0, 0, 12000, 9000), { h: 6800 }), 'modern')) - 6800)).toBeLessThan(1600);
  });

  it('has a usual style for every size', () => {
    expect(usualDress(el('massing', R(0, 0, 28000, 14000), { floors: 5 }))).toBe('flats');
    expect(usualDress(el('massing', R(0, 0, 28000, 11000), { floors: 3 }))).toBe('row');
    expect(['modern', 'tiled', 'stone']).toContain(usualDress(el('building', R(0, 0, 12000, 9000), { h: 6800 }), 4));
    expect(usualDress(el('building', R(0, 0, 4000, 3000)))).toBeNull();
  });
});
