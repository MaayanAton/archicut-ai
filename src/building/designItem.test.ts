// 6.1: items and their designs: giving and taking back, finding by words, offering designs to older projects, styles,
// saving and loading, tables.
import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { designById, designOf, designSize, designsFor } from '../library/designs';
import { changeDesign, designFor, searchDesigns, upgradable, upgradeItems, withDesign } from './designItem';
import { newFurniture } from './factories';
import { furn, itemParts } from './furniture';
import { LOOK_STYLES, lookFor, lookSet } from './looks61';
import { emptyBuilding, migrateBuilding } from './migrate';
import { buildModel } from './model';
import { quantities } from './quantities';
import { STYLES6, styleItem } from './styles6';
import type { BuildingData, Furniture } from './types';

const item = (kind: string, o: Partial<Furniture> = {}) => newFurniture('f', 'L1', kind, v2(1000, 2000), 0, 'new', o);
const X = (id: string) => designById(id)!;
const load = (raw: unknown) => migrateBuilding(raw, () => 'new').data;
const ALL = { furniture: true, curtains: true, lights: true };

describe('6.1 giving an item a design', () => {
  it('takes its size and colours; the back of a sofa stays where it was', () => {
    const f = item('sofa-3'), g = changeDesign(f, X('sofa-cognac')), z = designSize(X('sofa-cognac'));
    expect(g).toMatchObject({ model: 'sofa-cognac', w: z.w, d: z.d, h: z.h, color: X('sofa-cognac').slots[0].color });
    expect(g.p.y + g.d / 2).toBeCloseTo(f.p.y + f.d / 2, 6);
    const t = changeDesign({ ...f, rot: 90 }, X('sofa-cognac'));
    expect(t.p.x - t.d / 2).toBeCloseTo(f.p.x - f.d / 2, 6);
  });

  it('a size that was changed by hand stays; the basic shape comes back as it was', () => {
    const f = { ...changeDesign(item('sofa-3'), X('sofa-loft')), w: 2600 };
    expect(changeDesign(f, X('sofa-round')).w).toBe(2600);
    const back = changeDesign(changeDesign(item('sofa-3'), X('sofa-loft')), null);
    expect(back).toEqual(item('sofa-3'));
  });

  it('a hanging lamp stays attached to the ceiling', () => {
    const f = item('pendant', { elev: 1900, h: furn('pendant').h }), g = { ...f, ...withDesign(f, X('pend-dome')) };
    expect(g.elev + g.h).toBeCloseTo(f.elev + f.h, 6);
  });

  it('is drawn from the shape of the design; an unknown design is drawn as the simple item', () => {
    const f = changeDesign(item('dining-round'), X('dine-round-oak'));
    expect(itemParts(f)).not.toEqual(itemParts({ ...f, model: undefined }));
    expect(itemParts({ ...f, model: 'from-the-future' })).toEqual(itemParts({ ...f, model: undefined }));
  });
});

describe('6.1 finding designs', () => {
  it('by words, in both spellings, by material and style', () => {
    expect(searchDesigns('')).toEqual([]);
    expect(searchDesigns('ספה עור').some((x) => x.id === 'sofa-cognac')).toBe(true);
    expect(searchDesigns('כורסא').length).toBeGreaterThan(5);
    expect(searchDesigns('כורסה').length).toBe(searchDesigns('כורסא').length);
    expect(searchDesigns('שטיח').every((x) => x.kinds[0] === 'rug' || /שטיח/.test(x.label))).toBe(true);
    expect(searchDesigns('נורדי').every((x) => x.styles.includes('scandi') || /נורדי/.test(x.label))).toBe(true);
  });

  it('by style and by likeness to an item', () => {
    expect(designFor('sofa-3', { style: 'industrial' })?.styles).toContain('industrial');
    expect(designFor('stair-spiral')).toBeNull();
    const cognac = item('sofa-3', { w: 2200, d: 900, h: 800, color: '#8a5a38', mats: ['leather', null, null] });
    expect(X(designFor('sofa-3', { size: cognac, like: cognac })!.id).slots[0].family).toBe('leather');
  });
});

describe('6.1 designs for projects that were made before', () => {
  const old = (): BuildingData => { const d = emptyBuilding('L1'); d.furniture.push({ ...item('sofa-3'), id: 'a' }, { ...item('dining-table'), id: 'b', color: '#123456' }, { ...item('sofa-3', { w: 6000 }), id: 'c' }, { ...item('bed-double'), id: 'e', locked: true }, { ...item('toilet'), id: 'g' }); return d; };

  it('are offered where the proportions suit, never forced', () => {
    const d = old(), l = upgradable(d);
    expect(l.map((u) => u.f.id).sort()).toEqual(['a', 'b']);
    expect(upgradable(d, new Set(['b'])).map((u) => u.f.id)).toEqual(['b']);
    // Plants, pictures and garden seats are drawn in detail by the app itself.
    for (const kind of ['plant-large', 'wall-art', 'garden-sofa'] as const) { const e = emptyBuilding('L1'); e.furniture.push({ ...item(kind), id: 'x' }); expect(upgradable(e)).toEqual([]); expect(designFor(kind)).not.toBeNull(); }
  });

  it('keep place, direction and size; everything else in the project is the same', () => {
    const d = old(), out = upgradeItems(d, upgradable(d));
    for (const f of d.furniture) { const g = out.furniture.find((q) => q.id === f.id)!; expect([g.p, g.rot, g.w, g.d, g.h, g.elev]).toEqual([f.p, f.rot, f.w, f.d, f.h, f.elev]); }
    expect(designOf(out.furniture[0])).toBeDefined();
    expect(out.furniture.slice(2)).toEqual(d.furniture.slice(2));
    expect(out.walls).toBe(d.walls);
    expect(upgradable(out)).toEqual([]);
  });

  it('a chosen colour of a sofa goes on to its design', () => {
    const d = emptyBuilding('L1'); d.furniture.push({ ...item('sofa-3'), id: 'a', color: '#2f5145' });
    expect(upgradeItems(d, upgradable(d)).furniture[0].color).toBe('#2f5145');
  });
});

describe('6.1 designs in files and tables', () => {
  it('are saved and loaded; damaged fields are dropped; older projects stay as they are', () => {
    const d = emptyBuilding('L1');
    d.furniture.push({ ...changeDesign(item('sofa-corner'), X('sofa-chaise')), id: 'a', flip: true }, { ...item('sofa-3'), id: 'b' });
    const back = load(JSON.parse(JSON.stringify(d)));
    expect(back.furniture).toEqual(d.furniture);
    const bad = JSON.parse(JSON.stringify(d)); bad.furniture[0].model = '../../x'; bad.furniture[0].flip = 'yes';
    const fixed = load(bad).furniture[0];
    expect('model' in fixed || 'flip' in fixed).toBe(false);
    // A design of a later version is kept for it.
    const later = JSON.parse(JSON.stringify(d)); later.furniture[0].model = 'sofa-of-7';
    expect(load(later).furniture[0].model).toBe('sofa-of-7');
  });

  it('the tables count each design by itself, with its name', () => {
    const d = emptyBuilding('L1');
    d.furniture.push({ ...changeDesign(item('sofa-3'), X('sofa-loft')), id: 'a' }, { ...changeDesign(item('sofa-3'), X('sofa-loft')), id: 'b' }, { ...item('sofa-3'), id: 'c' });
    const rows = quantities(d, buildModel(d)).furniture;
    expect(rows.find((r) => r.label.includes(X('sofa-loft').label))?.count).toBe(2);
    expect(rows.find((r) => r.label === furn('sofa-3').label)?.count).toBe(1);
  });
});

describe('6.1 styles and designs', () => {
  it('every style has a set, and every design in it fits the kind it is given to', () => {
    expect([...LOOK_STYLES].sort()).toEqual(STYLES6.map((s) => s.id).sort());
    for (const s of STYLES6) {
      const set = lookSet(s.id);
      expect(set.size, s.id).toBeGreaterThan(20);
      for (const [kind, l] of set) expect(designsFor(kind), `${s.id} ${kind}`).toContain(l.x);
      for (const k of [s.pick.sofa, s.pick.armchair, s.pick.coffee, s.pick.dining, s.pick.chair, s.pick.bed, s.pick.rug, s.pick.lamp]) expect(lookFor(s.id, k), `${s.id} ${k}`).not.toBeNull();
    }
    // Paintings and house plants keep the app's own drawing.
    expect(lookFor('modern', 'wall-art')).toBeNull();
  });

  it('a style keeps its own designs as they were made and dyes the others, never sizes or places', () => {
    const s = STYLES6.find((q) => q.id === 'industrial')!;
    const own = styleItem(changeDesign(item('sofa-3'), X('sofa-cognac')), s, ALL);
    expect(own.color).toBe(X('sofa-cognac').slots[0].color);
    const f = changeDesign(item('sofa-3'), X('sofa-round')), g = styleItem(f, s, ALL);
    expect(g.color).not.toBe(f.color);
    expect([g.p, g.w, g.d, g.h, g.model]).toEqual([f.p, f.w, f.d, f.h, f.model]);
    const rug = changeDesign(item('rug'), X('rug-tribal'));
    expect(styleItem(rug, s, ALL)).toBe(rug);
    const garden = changeDesign(item('garden-sofa'), X('garden-sofa-steel'));
    expect(styleItem(garden, s, ALL)).toBe(garden);
  });
});
