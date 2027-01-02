// Version 6.0: the flagship demo, openings with glass types, screens and several leaves, outdoor items with a sunken
// pool, and compatibility of the new optional fields (older versions ignore them).
import { describe, expect, it } from 'vitest';
import { migrateBuilding } from './migrate';
import { buildModel, type BPrim } from './model';
import { computeBSection } from './section';
import { furn, isKnownFurniture, itemParts } from './furniture';
import { FURNITURE6, SUNKEN_KINDS } from './furniture6';
import { OPENING_PRESETS } from './openings';
import { demoSeasideHouse } from './demo6';

let n = 0;
const id = () => `t${++n}`;
const prisms = (m: ReturnType<typeof buildModel>, sid: string) => (m.solids.find((s) => s.id === sid)?.prims ?? []).filter((p): p is Extract<BPrim, { t: 'prism' }> => p.t === 'prism');

describe('6.0 flagship: luxury house facing the sea', () => {
  const d = demoSeasideHouse(id);
  const m = buildModel(d);
  it('builds without warnings about openings or walls, every item is a known library item', () => {
    expect(m.warnings.filter((w) => !/ריהוט|פריט/.test(w.msg))).toEqual([]);
    expect(d.furniture.every((f) => isKnownFurniture(f.kind))).toBe(true);
    expect(m.levels[0].rooms.filter((r) => r.net).length).toBe(7);
  });
  it('the sea front is a 6 m glass wall with three leaves, a sliding screen and saved views', () => {
    const v = d.openings.find((o) => o.preset === 'win-vitrine-slim')!;
    expect([v.width, v.height, v.leaves, v.screen]).toEqual([6000, 2700, 3, 'sliding']);
    const glass = prisms(m, v.id).filter((p) => p.role === 'glass');
    expect(glass.length).toBe(3);
    expect(d.viz?.landscape).toBe('sea');
    expect(d.cameras?.length).toBeGreaterThanOrEqual(5);
  });
  it('frosted glass doors carry their glass type to the 3D pieces; screens are separate see-through pieces', () => {
    const fr = d.openings.find((o) => o.preset === 'door-glass-frosted')!;
    expect(prisms(m, fr.id).some((p) => p.role === 'glass' && p.gt === 'frosted')).toBe(true);
    const sl = d.openings.find((o) => o.preset === 'win-sliding-screen')!;
    expect(prisms(m, sl.id).filter((p) => p.role === 'screen').length).toBe(1);
  });
  it('the pool basin goes below the floor and shows in a section', () => {
    const pool = d.furniture.find((f) => f.kind === 'pool-rect')!;
    const zs = itemParts(pool).map((p) => (p.t === 'slice' ? Math.min(p.b0, p.b1) : p.z0));
    expect(Math.min(...zs)).toBe(-pool.h);
    expect(SUNKEN_KINDS.has(pool.kind)).toBe(true);
    const r = computeBSection(d, m, { id: 'p', label: 'P', mode: 'section', a: { x: 9000, y: -14000 }, b: { x: 9000, y: 2000 }, side: 1, depth: 3000, showDims: true, showLevels: true, showFurniture: true })!;
    const cut = r.cut.filter((c) => c.id === pool.id);
    expect(cut.length).toBeGreaterThan(0);
    expect(Math.min(...cut.flatMap((c) => c.poly.map((p) => p.z)))).toBeLessThan(-1000);
  });
  it('a project with 6.0 fields loads again unchanged (the fields are optional)', () => {
    const back = migrateBuilding(JSON.parse(JSON.stringify(d)), id).data;
    expect(back.viz).toEqual(d.viz);
    expect(back.cameras).toEqual(d.cameras);
    expect(back.openings.find((o) => o.preset === 'door-folding-glass')?.fold).toBe(true);
  });
});

describe('6.0 openings and items', () => {
  it('every new preset has a size and a kind, and the new items are in the catalogue', () => {
    for (const p of OPENING_PRESETS) expect(p.w > 0 && p.h > 0).toBe(true);
    for (const it of FURNITURE6) { expect(furn(it.kind).label).toBe(it.label); expect(it.parts(it.w, it.d, it.h).length).toBeGreaterThan(0); }
  });
});
