import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { anchorsFor } from '../measure/anchor';
import type { Measure } from '../measure/model';
import { measureSnap } from '../measure/snap';
import { dist } from '../site/poly';
import { deleteIds, duplicateIds, hitTestAll, moveWallEnd, rectWalls, rotateIds, translateIds } from './edit';
import { newFurniture, newOpening, newRoom, newStair, newWall } from './factories';
import { sectionPlace, setDistance } from './measureEdit';
import { autoDims, autoDimSides, bakeMeasures, buildingLook, chainDims, clearOfName, levelMeasures, planLines, planSnap, roomDims, sectionMeasures } from './measures';
import { sectionLines, sectionSnap } from '../measure/shapes';
import { emptyBuilding, migrateBuilding } from './migrate';
import { buildModel } from './model';
import { autoBSheet, bFitItem, buildBSheet } from './render/sheet';
import { computeBSection } from './section';
import type { BldSection, BuildingData } from './types';

let n = 0;
const id = () => `i${++n}`;

/** A 10 × 6 m house (outside), walls 20 cm, a partition at x = 4 m, a window and a door in the south wall. */
function house(): { d: BuildingData; part: string; win: string; door: string; south: string } {
  n = 0;
  const base = emptyBuilding('L'), w0 = newWall('x', 'L', v2(0, 0), v2(1, 0), { kind: 'exterior' });
  const outer = rectWalls(0, 0, 10000, 6000, 200, 'L', w0, id, true);
  const part = { ...newWall('part', 'L', v2(4000, 100), v2(4000, 5900), { kind: 'interior' }), thickness: 100 };
  const win = newOpening('win', outer[0].id, 'window', 1900, { width: 1200, height: 1200, sill: 900 }), door = newOpening('door', outer[0].id, 'door', 6900, { width: 1000 });
  const d: BuildingData = { ...base, walls: [...outer, part], openings: [win, door], rooms: [newRoom('r1', 'L', 'סלון', v2(2000, 3000)), newRoom('r2', 'L', 'חדר', v2(7000, 3000))], furniture: [newFurniture('sofa', 'L', 'sofa-3', v2(7000, 5000), 0, 'new')] };
  return { d, part: 'part', win: 'win', door: 'door', south: outer[0].id };
}
const withM = (d: BuildingData, ...ms: Partial<Measure>[]): BuildingData => ({ ...d, measures: ms.map((x, i) => ({ id: `m${i}`, levelId: 'L', kind: 'dist', pts: [], ...x })) });
/** A distance as the tool makes it: attached to the edges its points sit on. */
const attached = (d: BuildingData, a: [number, number], b: [number, number]): Partial<Measure> => { const l = planLines(d, buildModel(d), 'L'), pts = [v2(...a), v2(...b)]; return { kind: 'dist', pts, on: pts.map((p) => { const x = anchorsFor(p, l); return x.length ? x : null; }) }; };
const main = (d: BuildingData, i = 0) => levelMeasures(d, buildModel(d), 'L')[i].geo?.main;

describe('measuring a plan', () => {
  it('snaps to wall corners, opening jambs and furniture', () => {
    const { d } = house(), g = planSnap(d, buildModel(d), 'L');
    const has = (x: number, y: number) => g.corners.some((p) => dist(p, v2(x, y)) < 0.01);
    expect(has(0, 0) && has(200, 200) && has(3950, 200) && has(4050, 5800)).toBe(true);
    // The window starts 1300 mm along the centre line of the wall, which starts at x = 100.
    expect(has(1400, 0) && has(1400, 200) && has(2600, 0)).toBe(true);
    const s = d.furniture[0];
    expect(has(7000 - s.w / 2, 5000 - s.d / 2)).toBe(true);
  });
  it('knows the sizes of rooms and items', () => {
    const { d, win } = house(), look = buildingLook(d, buildModel(d)), of = (ref: string, kind: Measure['kind'] = 'item') => look({ id: '', levelId: 'L', kind, pts: [], ref })!;
    const r = of('r1', 'room');
    expect(r.facts.map((f) => f.text)).toEqual(['21 מ״ר', '18.7 מ׳', '5.6 × 3.75', '2.7 מ׳']);
    expect(of(win).sides.map((s) => dist(s.a, s.b))).toEqual([1200]);
    expect(of(win).facts.map((f) => f.text)).toEqual(['1.2 מ׳', '0.9 מ׳']);
    expect(of('part').sides.map((s) => Math.round(dist(s.a, s.b)))).toEqual([5600, 100]);
    expect(look({ id: '', levelId: 'L', kind: 'item', pts: [], ref: 'gone' })).toBeNull();
  });
  it('the label of a measured room stands clear of its name', () => {
    const net = [v2(0, 0), v2(4000, 0), v2(4000, 3000), v2(0, 3000)], r = { net, center: v2(2000, 1500) };
    // (10 mm per pixel: the name and the area take about 50 of them.)
    expect(clearOfName(r, v2(600, 2700), 10)).toEqual(v2(600, 2700));
    expect(clearOfName(r, v2(2000, 2400), 10)).toEqual(v2(2000, 2400));
    for (const p of [v2(2000, 1500), v2(2300, 1350), v2(1700, 1750)]) expect(clearOfName(r, p, 10)).toEqual(v2(p.x, 1000));
    // No room under the name: over it. No room at all: where it was clicked.
    expect(clearOfName({ net, center: v2(2000, 500) }, v2(2000, 500), 10)).toEqual(v2(2000, 820));
    expect(clearOfName({ net, center: v2(2000, 1500) }, v2(2000, 1500), 60)).toEqual(v2(2000, 1500));
  });
  it('stays true when walls and openings change', () => {
    const { d } = house();
    // Between the faces of the west wall and the partition; the window's width; the partition to the window's jamb.
    const e = withM(d, attached(d, [200, 3000], [3950, 3000]), attached(d, [1400, 0], [2600, 0]), attached(d, [3950, 200], [2600, 200]), { kind: 'room', ref: 'r1', pts: [v2(1000, 1000)] });
    expect([0, 1, 2, 3].map((i) => main(e, i))).toEqual(['3.75 מ׳', '1.2 מ׳', '1.35 מ׳', '21 מ״ר']);
    const moved = translateIds(e, ['part'], v2(500, 0));
    expect([0, 1, 2, 3].map((i) => main(moved, i))).toEqual(['4.25 מ׳', '1.2 מ׳', '1.85 מ׳', '23.8 מ״ר']);
    const wide = { ...moved, openings: moved.openings.map((o) => (o.id === 'win' ? { ...o, width: 1600 } : o)) };
    expect([1, 2].map((i) => main(wide, i))).toEqual(['1.6 מ׳', '1.65 מ׳']);
    // Thicker partition: measured from its face.
    expect(main({ ...e, walls: e.walls.map((w) => (w.id === 'part' ? { ...w, thickness: 300 } : w)) })).toBe('3.65 מ׳');
  });
  it('typing a number moves the wall, the opening or changes the size', () => {
    const { d, south } = house();
    const e = withM(d, attached(d, [200, 3000], [3950, 3000]), attached(d, [1400, 0], [2600, 0]), attached(d, [3950, 200], [2600, 200]));
    const set = (i: number, mm: number, end: 0 | 1) => { const m = buildModel(e), r = setDistance(e, m, levelMeasures(e, m, 'L')[i].m, mm, end); if ('error' in r) throw new Error(r.error); return r.data; };
    const a = set(0, 4000, 1);
    expect(a.walls.find((w) => w.id === 'part')!.a.x).toBe(4250);
    expect(main(a)).toBe('4 מ׳');
    // From the other end: the west wall moves out and the walls joined to it stretch.
    const b = set(0, 4000, 0);
    expect(main(b)).toBe('4 מ׳');
    expect(Math.min(...b.walls.find((w) => w.id === south)!.a.x === -150 ? [1] : [0])).toBe(1);
    const c = set(1, 1500, 1), o = c.openings.find((x) => x.id === 'win')!;
    expect([o.width, o.pos]).toEqual([1500, 2050]);
    expect(main(c, 1)).toBe('1.5 מ׳');
    const f = set(2, 1000, 1);
    expect(f.openings.find((x) => x.id === 'win')!.pos).toBe(2250);
    expect(() => set(1, 6000, 1)).toThrow(/מקום/);
    const locked = { ...e, walls: e.walls.map((w) => (w.id === 'part' ? { ...w, locked: true } : w)) }, lm = buildModel(locked);
    expect(setDistance(locked, lm, levelMeasures(locked, lm, 'L')[0].m, 4000, 1)).toHaveProperty('error');
  });
  it('is moved, copied and deleted like other elements', () => {
    const { d } = house(), e = withM(d, attached(d, [200, 3000], [3950, 3000]), { kind: 'item', ref: 'sofa', pts: [v2(7000, 5000)] });
    // Together with everything it measures: it stays attached.
    const all = translateIds(e, [...e.walls.map((w) => w.id), 'm0'], v2(1000, 0));
    expect(all.measures![0].on).toEqual(e.measures![0].on);
    expect(main(all)).toBe('3.75 מ׳');
    // Alone: it is let go. From where it is now, not from where it was drawn.
    const after = translateIds(e, ['part'], v2(500, 0)), alone = translateIds(bakeMeasures(after, buildModel(after)), ['m0'], v2(0, 100));
    expect(alone.measures![0]).toMatchObject({ pts: [v2(200, 3100), v2(4450, 3100)] });
    expect(alone.measures![0].on).toBeUndefined();
    const dup = duplicateIds(e, ['m1', 'sofa'], v2(0, -2000), id), copy = dup.data.measures![2];
    expect(copy.ref).toBe(dup.data.furniture[1].id);
    expect(rotateIds(e, ['m0'], 90, v2(200, 3000)).measures![0].pts[1].y).toBeCloseTo(6750, 6);
    expect(deleteIds(e, ['sofa']).measures!.map((x) => x.id)).toEqual(['m0']);
    const o = withM(d, { kind: 'item', ref: 'win', pts: [v2(0, 0)] });
    expect(deleteIds(o, [house().south]).measures).toEqual([]);
    // Picked by its line, before the floor below.
    expect(hitTestAll(e, buildModel(e), 'L', v2(2000, 3010), 60)[0]).toBe('m0');
    expect(hitTestAll({ ...e, measureView: { hide: true } }, buildModel(e), 'L', v2(2000, 3010), 60)[0]).toBe('r1');
  });
  it('follows a wall whose end is dragged', () => {
    const base = emptyBuilding('L'), d: BuildingData = { ...base, walls: [{ ...newWall('w', 'L', v2(0, 0), v2(5000, 0), {}), thickness: 200 }] };
    const e = withM(d, attached(d, [0, 100], [5000, 100]));
    expect(e.measures![0].on).toEqual([[['w', 'L'], ['w', 'a']], [['w', 'L'], ['w', 'b']]]);
    expect(main(moveWallEnd(e, 'w', 'b', v2(6200, 0)))).toBe('6.2 מ׳');
    // Turned: still the length of the wall.
    expect(main(moveWallEnd(e, 'w', 'b', v2(3000, 4000)))).toBe('5 מ׳');
  });
});

describe('automatic dimensions', () => {
  it('chains outside the walls: openings, and the whole side', () => {
    const { d } = house(), m = buildModel(d), c = chainDims(d, m.levels[0]), south = c.filter((x) => Math.abs(x.a.y) < 1 && Math.abs(x.b.y) < 1);
    expect(south.filter((x) => x.row === -6).map((x) => Math.round(dist(x.a, x.b)))).toEqual([1400, 1200, 3900, 1000, 2500]);
    expect(south.filter((x) => x.row === -12).map((x) => dist(x.a, x.b))).toEqual([10000]);
    // The three sides without openings have their length only.
    expect(c.length - south.length).toBe(3);
    // What the chains take on paper beside the house: two rows below it, one on each other side, nothing when there are none.
    expect(autoDimSides(c)).toEqual({ l: 11, r: 11, t: 11, b: 17 });
    expect(autoDimSides(roomDims(m.levels[0]))).toEqual({ l: 0, r: 0, t: 0, b: 0 });
  });
  it('an L-shaped house: recessed walls are in the chain, once', () => {
    const base = emptyBuilding('L'), pts = [[0, 0], [8000, 0], [8000, 4000], [3000, 4000], [3000, 9000], [0, 9000]].map(([x, y]) => v2(x, y));
    const d: BuildingData = { ...base, walls: pts.map((p, i) => ({ ...newWall(`w${i}`, 'L', p, pts[(i + 1) % 6], { kind: 'exterior' }), thickness: 200 })) };
    const c = chainDims(d, buildModel(d).levels[0]), north = c.filter((x) => Math.abs(x.a.y - 9100) < 1 && Math.abs(x.b.y - 9100) < 1);
    expect(north.map((x) => [Math.round(dist(x.a, x.b)), x.row]).sort((a, b) => a[0] - b[0])).toEqual([[3200, -6], [5000, -6], [8200, -12]]);
  });
  it('the inside of rooms, and nothing when hidden', () => {
    const { d } = house(), m = buildModel(d);
    expect(roomDims(m.levels[0]).map((x) => Math.round(dist(x.a, x.b)))).toEqual([3750, 5600, 5750, 5600]);
    expect(autoDims({ ...d, measureView: { rooms: true } }, m, 'L')).toHaveLength(4);
    expect(autoDims({ ...d, measureView: { rooms: true, hide: true } }, m, 'L')).toEqual([]);
  });
});

describe('measuring sections and elevations', () => {
  const sec: BldSection = { id: 's', label: 'A', mode: 'elevation', a: v2(-1000, -1000), b: v2(11000, -1000), side: 1, depth: 20000, showDims: true, showLevels: true, showFurniture: true };
  it('snaps to what is seen and follows changes of height', () => {
    const { d } = house(), m = buildModel(d), r = computeBSection(d, m, sec)!, g = sectionSnap(r);
    const at = (s: number, z: number) => g.corners.findIndex((p, i) => dist(p, v2(s, z)) < 0.01 && !g.hiddenCorner!(i));
    // The window: 1400–2600 along the house (which starts 1000 into the section), 900–2100 high.
    expect(at(2400, 900)).toBeGreaterThanOrEqual(0);
    expect(at(3600, 2100)).toBeGreaterThanOrEqual(0);
    // The partition's top corner is behind the south wall.
    expect(g.corners.some((p) => dist(p, v2(4950, 2700)) < 0.01)).toBe(true);
    expect(at(4950, 2700)).toBe(-1);
    const l = sectionLines(r), pts = [v2(3000, 900), v2(3000, 2100)], on = pts.map((p) => anchorsFor(p, l));
    expect(on).toEqual([[['win', 'z0']], [['win', 'z1']]]);
    const e: BuildingData = { ...d, sections: [sec], measures: [{ id: 'h', levelId: '', sectionId: 's', kind: 'dist', pts, on }, { id: 'i', levelId: '', sectionId: 's', kind: 'item', ref: 'win', pts: [v2(3000, 1500)] }] };
    const show = (x: BuildingData) => { const mm = buildModel(x); return sectionMeasures(x, mm, computeBSection(x, mm, sec)!, 's').map((y) => y.geo!.main); };
    expect(show(e)).toEqual(['1.2 מ׳', '1.2 × 1.2']);
    expect(show({ ...e, openings: e.openings.map((o) => (o.id === 'win' ? { ...o, height: 1500 } : o)) })).toEqual(['1.5 מ׳', '1.2 × 1.5']);
  });
});

describe('sheets, storage and speed', () => {
  it('a drawing with dimensions is larger on paper, unless the item leaves them out', () => {
    const { d } = house(), e = { ...withM(d, { kind: 'dist', pts: [v2(-3000, 0), v2(0, 0)] }), measureView: { chain: true } };
    const it0 = { id: 'p', type: 'plan' as const, x: 20, y: 20, scale: 100, levelId: 'L', plan: 'plan' as const, dims: false, title: '' };
    const sheet = (x: BuildingData, item: object) => buildBSheet(x, { id: 's', name: '', paper: 'A2', orientation: 'landscape', blackWhite: false, frame: true, ruler: true, items: [{ ...it0, ...item }] }).boxes.get('p')!;
    const plain = sheet(d, {}), dims = sheet(e, {}), off = sheet(e, { measures: false });
    expect(dims.w).toBeGreaterThan(plain.w + 20);
    expect(off).toEqual(plain);
    expect(sheet({ ...e, measureView: { chain: true, hide: true } }, {})).toEqual(plain);
    expect(bFitItem(e, it0, 300, 200)).toBe(50);
    expect(autoBSheet(e, { id: 's', name: '', paper: 'A2', orientation: 'landscape', blackWhite: false, frame: true, ruler: true }, id, null).items.some((x) => x.type === 'plan')).toBe(true);
  });
  it('is saved and loaded, with wrong entries dropped; 6.0 projects stay as they were', () => {
    const { d } = house(), e: BuildingData = { ...withM(d, attached(d, [200, 3000], [3950, 3000]), { kind: 'room', ref: 'r1', pts: [v2(1000, 1000)] }), units: 'cm', measureView: { chain: true } };
    const back = migrateBuilding(JSON.parse(JSON.stringify(e)), id).data;
    expect(back.measures).toEqual(e.measures);
    expect([back.units, back.measureView]).toEqual(['cm', { chain: true }]);
    const bad = migrateBuilding({ ...JSON.parse(JSON.stringify(e)), units: 'inch', measureView: { chain: 1 }, measures: [{ id: 'q', levelId: 'none', kind: 'dist', pts: [v2(0, 0), v2(1, 1)] }] }, id).data;
    expect('units' in bad || 'measures' in bad || 'measureView' in bad).toBe(false);
    const old = migrateBuilding(JSON.parse(JSON.stringify(d)), id).data;
    expect(['units', 'measures', 'measureView'].some((k) => k in old)).toBe(false);
  });
  it('a new measurement does not build the model (and the 3D view) again', () => {
    const { d } = house(), m = buildModel(d);
    expect(buildModel(withM(d, { pts: [v2(0, 0), v2(1000, 0)] }))).toBe(m);
    expect(buildModel({ ...d, units: 'cm', info: { ...d.info, student: 'x' } })).toBe(m);
    expect(buildModel({ ...d, film: { plan: 'full', speed: 2 } as never, cameras: [], viz: { hour: 20 } as never })).toBe(m);
    expect(buildModel({ ...d, walls: [...d.walls] })).not.toBe(m);
  });

  it('typing a number in an elevation or a section changes heights and widths', () => {
    const base = house().d, south: BldSection = { id: 's', label: 'A', mode: 'elevation', a: v2(-1000, -1000), b: v2(11000, -1000), side: 1, depth: 20000, showDims: true, showLevels: true, showFurniture: true };
    const cutLine: BldSection = { ...south, mode: 'section', a: v2(1900, -1000), b: v2(1900, 7000) };
    const set = (d: BuildingData, sec: BldSection, a: [number, number], b: [number, number], mm: number, end: 0 | 1 = 1) => {
      const m = buildModel(d), res = computeBSection(d, m, sec)!, l = sectionLines(res), pts = [v2(...a), v2(...b)];
      const x: Measure = { id: 'q', levelId: '', sectionId: 's', kind: 'dist', pts, on: pts.map((p) => { const q = anchorsFor(p, l); return q.length ? q : null; }) };
      const r = setDistance(d, m, x, mm, end, sectionPlace(res, sec));
      if ('error' in r) throw new Error(r.error);
      const m2 = buildModel(r.data), res2 = computeBSection(r.data, m2, sec)!;
      return { d: r.data, now: sectionMeasures({ ...r.data, measures: [x] }, m2, res2, 's')[0].geo!.main };
    };
    const win = (d: BuildingData) => d.openings.find((o) => o.id === 'win')!;
    // The window (s 2400–3600, z 900–2100): its height from the top and from the bottom, its width, its sill.
    let r = set(base, south, [2400, 900], [2400, 2100], 1500);
    expect([win(r.d).sill, win(r.d).height, r.now]).toEqual([900, 1500, '1.5 מ׳']);
    r = set(base, south, [2400, 900], [2400, 2100], 1500, 0);
    expect([win(r.d).sill, win(r.d).height, r.now]).toEqual([600, 1500, '1.5 מ׳']);
    r = set(base, south, [2400, 900], [3600, 900], 1600);
    expect([win(r.d).width, win(r.d).pos, r.now]).toEqual([1600, 2100, '1.6 מ׳']);
    r = set(base, south, [3000, 0], [3000, 900], 1000);
    expect([win(r.d).sill, win(r.d).height, r.now]).toEqual([1000, 1200, '1 מ׳']);
    expect(() => set(base, south, [2400, 900], [2400, 2100], 2500)).toThrow(/מקום/);
    // The width of the house: the east wall moves, straight, and the walls joined to it follow.
    r = set(base, south, [1000, 1000], [11000, 1000], 11000);
    expect(r.now).toBe('11 מ׳');
    expect(r.d.walls.every((w) => Math.abs(w.a.x - w.b.x) < 1e-6 || Math.abs(w.a.y - w.b.y) < 1e-6)).toBe(true);
    expect(Math.max(...r.d.walls.flatMap((w) => [w.a.x, w.b.x]))).toBe(10900);
    // The same looking from the other side: the drawing runs the other way.
    const north: BldSection = { ...south, a: v2(-1000, 7000), b: v2(11000, 7000), side: -1 };
    r = set(base, north, [1000, 1000], [11000, 1000], 11000);
    expect([r.now, Math.min(...r.d.walls.flatMap((w) => [w.a.x, w.b.x]))]).toEqual(['11 מ׳', -900]);
    // A section: the clear height of the room is the height of the level, for all its walls.
    r = set(base, cutLine, [3000, 0], [3000, 2700], 3000);
    expect([r.d.levels[0].ceilingHeight, r.d.walls.every((w) => w.height === null), r.now]).toEqual([3000, true, '3 מ׳']);
    // What is above goes up with it: the next level, its roof stays on its own level, and the stairs reach the new floor.
    const L2 = { ...base.levels[0], id: 'L2', name: 'קומה 1', elevation: 2950, slabThickness: 250, autoFloor: true }, levels = [{ ...base.levels[0], autoCeiling: false }, L2], stair = newStair('st', { ...base, levels }, levels[0], v2(8000, 1000), 90);
    const two: BuildingData = { ...base, levels, walls: [...base.walls, ...base.walls.filter((w) => w.id !== 'part').map((w) => ({ ...w, id: `u${w.id}`, levelId: 'L2' }))], stairs: [stair] };
    expect(stair.rise).toBe(2950);
    r = set(two, cutLine, [3000, 0], [3000, 2700], 2800);
    expect([r.d.levels.map((l) => [l.elevation, l.ceilingHeight]), r.d.stairs[0].rise, r.now]).toEqual([[[0, 2800], [3050, 2700]], 3050, '2.8 מ׳']);
  });

  it('an elevation has no seams: a wall is one face around its openings, and frames are plain rectangles', () => {
    const { d } = house(), sec = { id: 'e', a: v2(-3000, -3000), b: v2(13000, -3000), side: 1, mode: 'elevation', depth: 20000, showFurniture: false, showDims: true, showLevels: true, label: 'A' } as unknown as BldSection;
    const res = computeBSection(d, buildModel(d), sec)!;
    const front = res.beyond.filter((c) => c.type === 'wall' && Math.abs(c.depth - 3000) < 0.01);
    expect(front.length).toBeGreaterThan(4);
    // Lines of the façade: its outline, and the edges of the window and the door. None runs from an opening to the roof.
    const segs = front.flatMap((c) => (c.lines ?? []).flatMap((l) => l.slice(1).map((q, i) => [l[i], q])));
    const len = segs.reduce((k, [a, b]) => k + Math.hypot(a.s - b.s, a.z - b.z), 0);
    expect(Math.round(len)).toBe(Math.round(2 * 10000 + 2 * 2700 + 4 * 1200 + 2 * d.openings[1].height));
    // The side walls only touch that plane at the corner of their joint, so they are drawn before it.
    const side = res.beyond.filter((c) => c.type === 'wall' && Math.abs(c.depth - 3000.02) < 0.001);
    expect(side.length).toBe(2);
    expect(Math.max(...side.map((c) => res.beyond.indexOf(c)))).toBeLessThan(Math.min(...front.map((c) => res.beyond.indexOf(c))));
    // The corner of the window is found even when the pointer is nearer to the inside of its frame.
    const g = sectionSnap(res);
    expect(measureSnap(g, v2(4410, 930), 200)).toEqual({ p: v2(4400, 900), at: 'corner' });
    expect(measureSnap(g, v2(4450, 2690), 60).at).not.toBe('corner');
  });
});
