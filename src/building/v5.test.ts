// Version 5.0: flooring selection, sinks set into worktops, wall surfaces per room, roof forms, furniture wood and
// worktop slabs, taps, curtains, and compatibility of the new fields.
import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { emptyBuilding, migrateBuilding } from './migrate';
import { buildModel, type BPrim } from './model';
import { computeBSection } from './section';
import { floorAt, hitTestAll, rectWalls } from './edit';
import { newFurniture, newRoof } from './factories';
import { FURNITURE, LIBRARY, furn, defaultMats, itemParts, optOf } from './furniture';
import { placeItem, repairSinks, surfaceTop } from './place';
import { applySurfaceFinish, clearSurfaceFinish, effectiveZones, roomNets, surfaceFromPoint, wallSurfaces } from './surfaces';
import { ROOF_FORMS, roofGeom } from './roofs';
import { curtainParts, CURTAIN_DEFAULTS, type CurtainStyle } from './curtains';
import { TAP_STYLES } from './fixtures';
import { CATALOG, mat } from '../materials/catalog';
import { richFinish } from '../materials/finish';
import { repeatMM, SEAMLESS5 } from '../materials/texture';
import type { BldSection, BuildingData, Roof } from './types';

let n = 0;
const id = () => `t${++n}`;
const wallBase = { height: null, kind: 'exterior' as const, phase: 'new' as const, left: { material: 'paint', color: '#ffffff' }, right: { material: 'paint', color: '#eeeeee' }, core: '#cccccc' };
const room = (rid: string, name: string, x: number, y: number) => ({ id: rid, levelId: 'L0', name, mode: 'auto' as const, seed: v2(x, y), pts: [], floor: { material: 'parquet', color: '#c89a64', tileW: 1200, tileH: 180, angle: 0 }, state: 'all' as const, showArea: true });

/** A 10 × 6 m house; with split, a partition at x = 5 m makes two rooms (the south wall runs past both). */
function house(split = false): BuildingData {
  const d = emptyBuilding('L0');
  d.walls = rectWalls(0, 0, 10000, 6000, 250, 'L0', wallBase, id);
  d.rooms = [room('r1', 'סלון', 2500, 3000)];
  if (split) {
    d.walls.push({ id: 'wp', levelId: 'L0', a: v2(5000, 0), b: v2(5000, 6000), thickness: 100, ...wallBase, kind: 'interior' });
    d.rooms.push(room('r2', 'מטבח', 7500, 3000));
  }
  return d;
}
const prisms = (m: ReturnType<typeof buildModel>, sid: string) => (m.solids.find((s) => s.id === sid)?.prims ?? []).filter((p): p is Extract<BPrim, { t: 'prism' }> => p.t === 'prism');

describe('5.0 flooring: a click on the floor selects the room', () => {
  it('a ceiling lamp over the room does not hide the floor (only a click near the lamp picks it)', () => {
    const d = house();
    d.furniture.push(newFurniture('lamp', 'L0', 'ceiling-flush', v2(5000, 3000), 0, 'new', { elev: 2580 }));
    const m = buildModel(d);
    expect(hitTestAll(d, m, 'L0', v2(5150, 3150), 50)[0]).toBe('r1');
    expect(hitTestAll(d, m, 'L0', v2(5000, 3000), 50)[0]).toBe('lamp');
    expect(hitTestAll(d, m, 'L0', v2(5000, 3000), 50)).toContain('r1');
    expect(floorAt(d, m, 'L0', v2(5000, 3000))).toBe('r1');
  });
  it('each room keeps its own floor finish through save and load', () => {
    const d = house(true);
    d.rooms[0].floor = { material: 'oak-natural', color: '#c29a6b', v: 4, tileW: 1200, tileH: 180, angle: 90, layout: 'herringbone' } as never;
    d.rooms[1].floor = { material: 'tile-white', color: '#f2f1ed', v: 4, tileW: 600, tileH: 600, angle: 45 } as never;
    const back = migrateBuilding(JSON.parse(JSON.stringify(d)), id).data;
    expect(back.rooms.map((r) => [r.floor.material, r.floor.angle])).toEqual([['oak-natural', 90], ['tile-white', 45]]);
    expect((back.rooms[0].floor as { layout?: string }).layout).toBe('herringbone');
  });
});

describe('5.0 sinks set into worktops', () => {
  const kitchen = (top: string) => {
    const d = house();
    d.furniture.push(newFurniture('kb', 'L0', 'kitchen-base', v2(3000, 1000), 0, 'new', { mats: [null, top] }));
    const pl = placeItem(d, null, d.levels[0], 'kitchen-sink', v2(2600, 1000), 0);
    d.furniture.push(newFurniture('ks', 'L0', 'kitchen-sink', pl.p, 0, 'new', { elev: pl.elev }));
    return { d, pl };
  };
  it('the sink is placed on the worktop and cuts its bowl out of it, whatever the worktop material', () => {
    for (const top of ['quartz', 'sl-quartz-white', 'sl-carrara', 'sl-granite-black', 'marble-white', 'sl-dekton-concrete']) {
      const { d, pl } = kitchen(top);
      expect(pl.elev).toBe(900);
      const m = buildModel(d);
      const cut = prisms(m, 'kb').filter((p) => p.holes?.length);
      expect(cut.length, top).toBeGreaterThan(0);
      expect(prisms(m, 'ks').length + (m.solids.find((s) => s.id === 'ks')?.prims.length ?? 0), top).toBeGreaterThan(3);
    }
  });
  it('the bowl and the tap are still there in a section through the sink', () => {
    const { d } = kitchen('sl-quartz-white');
    const m = buildModel(d);
    const sec: BldSection = { id: 's', label: 'A', mode: 'section', a: v2(2600, -1000), b: v2(2600, 3000), side: 1, depth: 20000, showDims: true, showLevels: true, showFurniture: true };
    const r = computeBSection(d, m, sec);
    expect(JSON.stringify(r).length).toBeGreaterThan(100);
    const sink = m.solids.find((s) => s.id === 'ks')!;
    const zs = sink.prims.flatMap((p) => (p.t === 'prism' ? [p.z0.c, p.z1.c] : [p.z0, p.z1]));
    expect(Math.min(...zs)).toBeLessThan(900 - 100); // the bowl goes down into the cabinet
    expect(Math.max(...zs)).toBeGreaterThan(900 + 150); // the tap stands above the worktop
  });
  it('surfaceTop finds the worktop under wall cabinets, and old projects get their floating sinks repaired', () => {
    const d = house();
    const run = newFurniture('kr', 'L0', 'kitchen-straight', v2(3000, 1000), 0, 'new');
    d.furniture.push(run);
    expect(surfaceTop(run, v2(3000 + 300, 1000))).toBe(900);
    d.furniture.push(newFurniture('ks', 'L0', 'sink-double', v2(3000 + 300, 1000), 0, 'new', { elev: 2250 }));
    const top = Math.max(...itemParts(run).map((p) => (p.t === 'slice' ? Math.max(p.t0, p.t1) : p.z1)));
    d.furniture[d.furniture.length - 1].elev = top;
    expect(repairSinks(d)).toBe(1);
    expect(d.furniture.find((f) => f.id === 'ks')!.elev).toBe(900);
  });
});

describe('5.0 wall surfaces', () => {
  it('a side that looks into two rooms has one surface per room', () => {
    const d = house(true);
    const m = buildModel(d);
    const south = d.walls.find((w) => Math.abs(w.a.y - 125) < 1 && Math.abs(w.b.y - 125) < 1)!;
    const list = wallSurfaces(m, south);
    const inner = list.filter((s) => s.room);
    expect(inner.map((s) => s.room).sort()).toEqual(['r1', 'r2']);
    expect(list.some((s) => s.room === null)).toBe(true); // the outer side
  });
  it('designing the living room part changes only that part; the kitchen part and the other side keep theirs', () => {
    let d = house(true);
    let m = buildModel(d);
    const south = d.walls.find((w) => Math.abs(w.a.y - 125) < 1 && Math.abs(w.b.y - 125) < 1)!;
    const ref = surfaceFromPoint(m, south, v2(2500, 300))!;
    expect(ref.room).toBe('r1');
    d = applySurfaceFinish(d, m, [ref], richFinish('wp-floral'));
    m = buildModel(d);
    const w2 = d.walls.find((w) => w.id === south.id)!;
    const zones = effectiveZones(w2, roomNets(m, 'L0'), m.levels[0].walls.find((x) => x.w.id === south.id)!.outline);
    expect(zones.filter((z) => z.room === 'r1' && z.finish.material === 'wp-floral').length).toBe(1);
    const surf = wallSurfaces(m, w2);
    expect(surf.find((s) => s.room === 'r1')!.finish.material).toBe('wp-floral');
    expect(surf.find((s) => s.room === 'r2')!.finish.material).toBe('paint');
    expect(surf.find((s) => s.room === null)!.finish.material).toBe('paint');
    // saved and loaded: still there
    const back = migrateBuilding(JSON.parse(JSON.stringify(d)), id).data;
    expect(back.walls.find((w) => w.id === south.id)!.zones!.some((z) => z.room === 'r1' && z.seg)).toBe(true);
    // removing the room's own design shows the side's finish again
    const cleared = clearSurfaceFinish(d, ref);
    expect(cleared.walls.find((w) => w.id === south.id)!.zones ?? []).toEqual([]);
  });
  it('a room zone follows its room when the partition moves', () => {
    let d = house(true);
    let m = buildModel(d);
    const south = d.walls.find((w) => Math.abs(w.a.y - 125) < 1 && Math.abs(w.b.y - 125) < 1)!;
    d = applySurfaceFinish(d, m, [surfaceFromPoint(m, south, v2(2500, 300))!], richFinish('wp-floral'));
    d = { ...d, walls: d.walls.map((w) => (w.id === 'wp' ? { ...w, a: v2(6000, 0), b: v2(6000, 6000) } : w)) };
    m = buildModel(d);
    const z = m.levels[0].walls.find((x) => x.w.id === south.id)!.zones.find((q) => q.room === 'r1')!;
    expect(Math.max(z.s0 ?? 0, z.s1 ?? 0)).toBeGreaterThan(5800);
  });
});

describe('5.0 roofs', () => {
  const base = (): Roof => newRoof('rf', 'L0', [v2(0, 0), v2(10000, 0), v2(10000, 6000), v2(0, 6000)], emptyBuilding('L0').levels[0]);
  it('every form builds a closed roof with finite points, higher than its eaves for the pitched and curved forms', () => {
    for (const f of ROOF_FORMS) {
      const r = { ...base(), form: f.id, shape: f.shape };
      const g = roofGeom(r, 0);
      expect(g.prims.length, f.id).toBeGreaterThan(0);
      const pts = JSON.stringify(g.prims);
      expect(pts.includes('NaN') || pts.includes('null'), f.id).toBe(false);
      if (!['flat', 'free'].includes(f.id)) expect(g.top, f.id).toBeGreaterThan(r.base + r.thickness + 100);
    }
  });
  it('a dome rises by its radius; a set height is respected', () => {
    const g = roofGeom({ ...base(), form: 'dome', radius: 2000 }, 0);
    expect(g.top).toBeGreaterThan(2700 + 1800);
    const h = roofGeom({ ...base(), form: 'pyramid', shape: 'gable', rise: 2500 }, 0);
    expect(Math.abs(h.top - (2700 + 2500)) < 400).toBe(true);
  });
  it('3.0 / 4.0 roofs (no form) are built exactly as before', () => {
    for (const shape of ['flat', 'shed', 'gable'] as const) {
      const r = { ...base(), shape };
      expect(JSON.stringify(roofGeom(r, 0))).toBe(JSON.stringify(roofGeom({ ...r, form: shape }, 0)));
    }
  });
});

describe('5.0 libraries', () => {
  it('has continuous furniture wood apart from floor parquet, and seamless worktop slabs', () => {
    const fw = CATALOG.filter((m) => m.cat === 'furnwood');
    expect(fw.length).toBeGreaterThanOrEqual(12);
    expect(fw.every((m) => m.pattern === 'woodgrain' && !m.use.includes('floor'))).toBe(true);
    const slabs = CATALOG.filter((m) => m.cat === 'slab');
    for (const kw of ['קררה', 'זהב', 'שחור', 'קוורץ', 'גרניט', 'דקטון', 'פורצלן', 'בטון']) expect(slabs.some((m) => `${m.label} ${m.kw}`.includes(kw)), kw).toBe(true);
    expect(slabs.some((m) => m.rough >= 0.5) && slabs.some((m) => m.rough <= 0.2)).toBe(true); // matte and polished
    for (const m of [...fw, ...slabs]) { expect(SEAMLESS5.has(m.pattern)).toBe(true); expect(repeatMM({ pattern: m.pattern, color: m.color, color2: m.color2, grout: '#000000', groutW: 0, layout: 'grid', tw: m.w, th: m.h }).w).toBeGreaterThanOrEqual(2400); }
  });
  it('new furniture starts with furniture wood and slabs; items already in a project keep theirs', () => {
    expect(defaultMats(furn('kitchen-straight'))).toEqual(['lacquer-gloss', 'sl-quartz-white', 'chrome']);
    expect(newFurniture('a', 'L0', 'dining-oval', v2(0, 0)).mats?.[0]).toBe('fw-oak');
    const old = { ...newFurniture('b', 'L0', 'dining-oval', v2(0, 0)), mats: ['oak-natural', 'steel-black'] };
    const back = migrateBuilding({ ...emptyBuilding('L0'), furniture: [old] }, id).data;
    expect(back.furniture[0].mats).toEqual(['oak-natural', 'steel-black']);
  });
  it('wood grain and slabs follow the long side of each part, also when the item is turned', () => {
    const d = emptyBuilding('L0');
    d.furniture.push(newFurniture('t', 'L0', 'dining-oval', v2(0, 0), 90));
    const top = prisms(buildModel(d), 't').find((p) => p.tex?.material === 'fw-oak')!;
    expect(top.grain).toBe(90);
    const d2 = emptyBuilding('L0');
    d2.furniture.push({ ...newFurniture('t', 'L0', 'dining-oval', v2(0, 0), 0), mats: ['oak-natural', null] });
    expect(prisms(buildModel(d2), 't').find((p) => p.tex)!.grain).toBeUndefined(); // 4.0 planks: unchanged
  });
  it('a part finish keeps its gloss (fins) when it matches the slot material', () => {
    const d = emptyBuilding('L0');
    d.furniture.push({ ...newFurniture('k', 'L0', 'kitchen-straight', v2(0, 0)), fins: [null, { ...richFinish('sl-quartz-white'), rough: 0.9 }, null] });
    const p = prisms(buildModel(d), 'k').find((x) => x.tex?.material === 'sl-quartz-white')!;
    expect(p.tex!.rough).toBe(0.9);
  });
  it('offers ten tap styles with finishes, each tap within its size', () => {
    const taps = LIBRARY.filter((f) => f.family === 'tap');
    expect(taps.length).toBe(TAP_STYLES.length);
    expect(furn('faucet').hidden && furn('faucet').family === 'tap').toBe(true);
    for (const t of taps) {
      expect(t.finishes?.length).toBeGreaterThanOrEqual(5);
      for (const fin of ['chrome', 'black-matte', 'gold-polished', 'copper-polished', 'nickel-brushed']) expect(t.finishes).toContain(fin);
      const parts = t.parts(t.w, t.d, t.h);
      const zs = parts.map((p) => (p.t === 'slice' ? Math.max(p.t0, p.t1) : p.z1));
      expect(Math.max(...zs), t.kind).toBeLessThan(t.h * 1.25);
    }
  });
  it('curtains: folds get deeper when the curtain is drawn open, lower bands are not drawn in plan', () => {
    const depthOf = (style: CurtainStyle, open: number) => {
      const ps = curtainParts(style, 2400, 300, 2600, { open });
      const ys = ps.flatMap((p) => (p.t === 'poly' && !p.pts.some(([x]) => Math.abs(x) > 1300) ? p.pts.map(([, y]) => y) : []));
      return Math.max(...ys) - Math.min(...ys);
    };
    expect(depthOf('wave', 70)).toBeGreaterThan(depthOf('wave', 0) * 1.1);
    const parts = curtainParts('sheer', 2400, 240, 2600, {});
    const bands = parts.filter((p) => p.t === 'poly');
    expect(bands.some((p) => p.t === 'poly' && !p.hidePlan) && bands.some((p) => p.t === 'poly' && p.hidePlan)).toBe(true);
    for (const s of Object.keys(CURTAIN_DEFAULTS) as CurtainStyle[]) expect(JSON.stringify(curtainParts(s, 2000, 300, 2500, {})).includes('NaN'), s).toBe(false);
  });
  it('curtain transparency: the fabric gets the chosen see-through; the material decides when not set', () => {
    const d = emptyBuilding('L0');
    d.furniture.push(newFurniture('c', 'L0', 'curtain-wave', v2(0, 0), 0, 'new', { opt: { clear: 60 } }));
    d.furniture.push(newFurniture('s', 'L0', 'curtain-sheer', v2(4000, 0), 0, 'new'));
    const m = buildModel(d);
    expect(prisms(m, 'c').find((p) => p.tex?.material === 'cu-linen-natural')!.tex!.opacity).toBeCloseTo(0.4);
    const sh = prisms(m, 's').find((p) => p.tex?.material === 'cu-chiffon-white')!;
    expect(sh.tex!.opacity ?? mat('cu-chiffon-white').opacity).toBeLessThan(0.5);
    expect(optOf(furn('curtain-wave')).folds).toBe(CURTAIN_DEFAULTS.wave.folds);
  });
  it('every library item still builds (no item lost), and 5.0 items are marked', () => {
    expect(FURNITURE.length).toBeGreaterThan(LIBRARY.length - 1);
    for (const f of FURNITURE) expect(f.parts(f.w, f.d, f.h).length, f.kind).toBeGreaterThan(0);
    expect(LIBRARY.filter((f) => f.v5).length).toBeGreaterThanOrEqual(16);
  });
});

describe('5.0 compatibility', () => {
  it('keeps valid new fields and drops broken ones', () => {
    const d = house(true);
    d.roofs.push({ ...newRoof('r1x', 'L0', [v2(0, 0), v2(10000, 0), v2(10000, 6000), v2(0, 6000)], d.levels[0]), form: 'dome', radius: 3000, finish: richFinish('sl-concrete') } as Roof);
    d.roofs.push({ ...newRoof('r2x', 'L0', [v2(0, 0), v2(10000, 0), v2(10000, 6000), v2(0, 6000)], d.levels[0]), form: 'banana' as never, peaks: 'x' as never } as Roof);
    d.furniture.push({ ...newFurniture('f', 'L0', 'curtain-tie', v2(0, 0)), opt: { open: 40, bad: { x: 1 } as never }, fins: [{ material: 'cu-velvet-green', color: '#3e5b4b', rough: 'x' as never }, 7 as never] });
    const back = migrateBuilding(JSON.parse(JSON.stringify(d)), id).data;
    const r1 = back.roofs.find((r) => r.id === 'r1x')!, r2 = back.roofs.find((r) => r.id === 'r2x')!;
    expect([r1.form, r1.radius, r1.finish?.material]).toEqual(['dome', 3000, 'sl-concrete']);
    expect(r2.form).toBeUndefined();
    expect(r2.peaks).toBeUndefined();
    const f = back.furniture.find((x) => x.id === 'f')!;
    expect(f.opt).toEqual({ open: 40 });
    expect(f.fins?.[0]?.material).toBe('cu-velvet-green');
    expect(f.fins?.[0] && 'rough' in f.fins[0]).toBe(false);
    expect(f.fins?.[1]).toBeNull();
  });
});
