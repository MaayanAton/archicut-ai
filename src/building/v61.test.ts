import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { pointInPoly, polyArea } from '../site/poly';
import { linAt } from '../site/prims';
import { emptyBuilding, migrateBuilding } from './migrate';
import { newFurniture, newWall, presetOpening } from './factories';
import { OPENING_PRESETS, checkWallOpenings, fitOpening, openingDef } from './openings';
import { openAmount, pocketOf, pocketReach } from './doors61';
import { placeOpening } from './edit';
import { buildModel, type BPrim } from './model';
import { computeBSection } from './section';
import type { BuildingData, Opening } from './types';

let k = 0;
const id = () => `t${++k}`;
const preset = (p: string) => OPENING_PRESETS.find((x) => x.id === p)!;

function house(t = 150): BuildingData {
  const d = emptyBuilding('L0');
  d.walls = [newWall('w1', 'L0', v2(0, 0), v2(8000, 0), { thickness: t }), newWall('w2', 'L0', v2(8000, 0), v2(8000, 5000), { thickness: t }), newWall('w3', 'L0', v2(8000, 5000), v2(0, 5000), { thickness: t }), newWall('w4', 'L0', v2(0, 5000), v2(0, 0), { thickness: t })];
  return d;
}
const door = (d: BuildingData, p: string, pos: number, o: Partial<Opening> = {}, wall = 'w1') => { const x = { ...presetOpening(id(), wall, preset(p), pos), ...o }; d.openings.push(x); return x; };
const volume = (ps: BPrim[]) => ps.reduce((a, p) => { if (p.t !== 'prism') return a; const c = p.poly.reduce((s, q) => ({ x: s.x + q.x / p.poly.length, y: s.y + q.y / p.poly.length }), { x: 0, y: 0 }); return a + polyArea(p.poly) * (linAt(p.z1, c) - linAt(p.z0, c)); }, 0);

describe('6.1 pocket doors', () => {
  it('keeps the leaf in the opening when closed and inside the wall when open', () => {
    const d = house();
    const o = door(d, 'door-pocket', 3000, { hinge: 'end' });
    const at = (open: number) => pocketOf({ ...o, open }, d.walls[0])!.spans[0];
    const closed = at(0), open = at(1);
    // Clear opening: 900 wide less two 50 mm jambs.
    expect(closed.a).toBeCloseTo(2600, 6); expect(closed.b).toBeCloseTo(3415, 6);
    // Fully open, the whole leaf is past the opening and inside the cavity.
    expect(open.a).toBeGreaterThanOrEqual(3400);
    expect(open.b).toBeLessThanOrEqual(open.c1);
    expect(pocketReach(o)[0]).toBe(0);
    expect(pocketReach({ ...o, hinge: 'start' })).toEqual([pocketReach(o)[1], 0]);
    expect(openAmount({ ...o, open: undefined }, openingDef('door-sliding'))).toBe(0);
  });

  it('splits a double door into two leaves with a pocket on each side', () => {
    const d = house();
    const o = door(d, 'door-pocket-double', 4000, { open: 1 });
    const pk = pocketOf(o, d.walls[0])!;
    expect(pk.spans.map((s) => s.at)).toEqual(['start', 'end']);
    expect(pk.spans[0].b).toBeLessThanOrEqual(3250); expect(pk.spans[1].a).toBeGreaterThanOrEqual(4750);
    expect(pk.spans[0].c0).toBeLessThan(pk.spans[0].a); expect(pk.spans[1].c1).toBeGreaterThan(pk.spans[1].b);
  });

  it('leaves a real cavity in the wall, seen in sections, and a whole wall in 3D', () => {
    const d = house();
    const full = buildModel({ ...d }).solids.find((s) => s.id === 'w1')!;
    door(d, 'door-pocket', 3000, { hinge: 'end', open: 0 });
    const m = buildModel({ ...d });
    const w = m.solids.find((s) => s.id === 'w1')!;
    const [, reach] = pocketReach(d.openings[0]);
    const opening = 900 * 2100 * 150, cavity = reach * 2100 * 70;
    expect(volume(full.prims) - volume(w.prims)).toBeCloseTo(opening + cavity, -3);
    expect(volume(full.prims) - volume(w.view!)).toBeCloseTo(opening, -3);
    // A cut through the pocket shows two skins with a gap of 70 mm between them.
    const x = 3000 + 450 + reach / 2;
    const sec = computeBSection(d, m, { id: 's', label: 'A', mode: 'section', a: v2(x, -1000), b: v2(x, 1000), side: 1, depth: 500, showDims: true, showLevels: true, showFurniture: true })!;
    const low = sec.cut.filter((c) => c.id === 'w1').map((c) => { const s = c.poly.map((q) => q.s), z = c.poly.map((q) => q.z); return { s0: Math.min(...s), s1: Math.max(...s), z0: Math.min(...z) }; }).filter((c) => c.z0 < 100).sort((a, b) => a.s0 - b.s0);
    expect(low.length).toBe(2);
    expect(low[1].s0 - low[0].s1).toBeCloseTo(70, 3);
  });

  it('reserves the room of the pocket: no overlaps, and the other side is tried when placing', () => {
    const d = house();
    const o = door(d, 'door-pocket', 3000, { hinge: 'end' });
    const win = presetOpening('win', 'w1', preset('win-rect'), 4300);
    expect(checkWallOpenings(d.walls[0], [o, win], 2700).filter((p) => p.severe).map((p) => p.id)).toEqual([o.id]);
    expect(checkWallOpenings(d.walls[0], [{ ...o, hinge: 'start' }, win], 2700).filter((p) => p.severe)).toEqual([]);
    // Near the end of the wall there is only room for a leaf that goes back towards its start.
    const e = house();
    const base = { ...presetOpening('p', 'w1', preset('door-pocket'), 0), hinge: 'end' as const };
    const r = placeOpening(e, e.walls[0], base, 7500);
    expect('o' in r && r.o.hinge).toBe('start');
    expect('o' in r && r.o.pos).toBe(7500);
    // A wall with no room at all says so.
    e.walls[0] = { ...e.walls[0], b: v2(1500, 0) };
    const none = placeOpening(e, e.walls[0], base, 700);
    expect('error' in none && none.error).toMatch(/דלת כיס/);
    expect(fitOpening(d.walls[0], [o], 1200, 4400)).toBeCloseTo(3000 + 450 + pocketReach(o)[1] + 600, 6);
    expect(checkWallOpenings({ ...d.walls[0], thickness: 80 }, [o], 2700).some((p) => !p.severe && /10 ס״מ/.test(p.msg))).toBe(true);
  });

  it('opens and closes the other doors too, and keeps the 6.0 shape when nothing is set', () => {
    const d = house();
    const o = door(d, 'door-white', 2000);
    const leaf = (open?: number) => { const dd = { ...d, openings: [{ ...o, ...(open === undefined ? {} : { open }) }] }; return buildModel(dd).solids.find((s) => s.id === o.id)!.prims.filter((p) => p.role === 'leaf')[0] as Extract<BPrim, { t: 'prism' }>; };
    const ys = (p: { poly: { y: number }[] }) => p.poly.map((q) => q.y);
    expect(leaf()).toEqual(leaf(1));
    expect(Math.max(...ys(leaf(1)))).toBeCloseTo(75 + 700, 6);
    expect(Math.max(...ys(leaf(0)))).toBeCloseTo(75, 6); // closed: flush with the wall face
    expect(polyArea(leaf(0.4).poly)).toBeCloseTo(polyArea(leaf(1).poly), 6);
  });

  it('keeps the new fields on save and load, and drops wrong ones', () => {
    const d = house();
    door(d, 'door-pocket-wood', 3000);
    door(d, 'door-pocket-glass', 5000, {}, 'w3');
    const back = migrateBuilding(JSON.parse(JSON.stringify(d)), id).data;
    expect(back.openings).toEqual(JSON.parse(JSON.stringify(d.openings)));
    expect(back.openings[0].leafFin?.material).toBe('fw-oak');
    const bad = JSON.parse(JSON.stringify(d));
    Object.assign(bad.openings[0], { pocket: 'triple', open: 'yes', leafFin: 3, leafGlass: 1 });
    const c = migrateBuilding(bad, id).data.openings[0];
    expect([c.pocket, c.open, c.leafFin, c.leafGlass]).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe('6.1 floors', () => {
  const sq = (x0: number, y0: number, x1: number, y1: number) => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
  const area = (ps: BPrim[]) => ps.reduce((a, p) => a + (p.t === 'prism' ? polyArea(p.poly) - (p.holes ?? []).reduce((h, q) => h + polyArea(q), 0) : 0), 0);
  const flatIn = (ps: BPrim[], q: { x: number; y: number }) => ps.some((p) => p.t === 'prism' && pointInPoly(q, p.poly) && !(p.holes ?? []).some((h) => pointInPoly(q, h)));

  it('shows one floor finish at every spot: a later zone cuts the earlier ones', () => {
    const d = house(200);
    const fz = (n: string, pts: { x: number; y: number }[], material: string) => ({ id: n, levelId: 'L0', name: n, pts, floor: { material, color: '#88aa66', dir: 0, tile: 600, joint: 0 } });
    d.rooms = [{ id: 'r', levelId: 'L0', name: 'חדר', mode: 'seed', seed: v2(4000, 2500), pts: [], phase: 'existing', floor: { material: 'oak', color: '#c9a77c', dir: 0, tile: 200, joint: 0 } } as unknown as BuildingData['rooms'][number]];
    d.floorZones = [fz('lawn', sq(1000, 1000, 7000, 4000), 'grass'), fz('path', sq(3000, 0, 4000, 5000), 'gravel')] as unknown as BuildingData['floorZones'];
    const m = buildModel(d);
    const by = (n: string) => m.solids.find((s) => s.id === n)!;
    const on = v2(3500, 2500);
    expect(flatIn(by('path').view!, on)).toBe(true);
    expect(flatIn(by('lawn').view!, on)).toBe(false);
    expect(flatIn(by('r').view!, on)).toBe(false);
    expect(area(by('lawn').prims)).toBeCloseTo(6000 * 3000 - 1000 * 3000, 0);
    expect(area(by('r').view!) + area(by('lawn').view!) + area([{ ...(by('path').view![0] as Extract<BPrim, { t: 'prism' }>), poly: sq(3000, 100, 4000, 4900) }])).toBeCloseTo(7800 * 4800, 0);
    expect(area(by('r').prims)).toBeCloseTo(7800 * 4800, 0); // sections and tables: as before
  });

  it('opens the floor, its zones and the slab over a sunken pool', () => {
    const d = house(200);
    const pool = newFurniture('p1', 'L0', 'pool-rect', v2(4000, 2500));
    d.furniture = [{ ...pool, w: 4000, d: 2600, rot: 0 }];
    const m = buildModel(d);
    const slab = m.solids.find((s) => s.type === 'slab')!;
    expect(flatIn(slab.prims, v2(4000, 2500))).toBe(false);
    expect(flatIn(slab.prims, v2(1000, 1000))).toBe(true);
    d.furniture[0] = { ...d.furniture[0], kind: 'garden-table' };
    expect(flatIn(buildModel({ ...d }).solids.find((s) => s.type === 'slab')!.prims, v2(4000, 2500))).toBe(true);
  });
});
