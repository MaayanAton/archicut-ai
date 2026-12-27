import { describe, expect, it } from 'vitest';
import { v2, type Vec2 } from '../geometry/vec';
import { pointInPoly, polyArea } from '../site/poly';
import { linAt } from '../site/prims';
import { emptyBuilding, migrateBuilding } from './migrate';
import { newFurniture, newRoof, newWall, presetOpening } from './factories';
import { OPENING_PRESETS, checkWallOpenings, fitOpening, openingDef } from './openings';
import { openAmount, pocketOf, pocketReach } from './doors61';
import { placeOpening } from './edit';
import { buildModel, type BPrim } from './model';
import { computeBSection, elevationLine } from './section';
import { roofGeom, type RoofGeom, type RoofPrim } from './roofs';
import { windowSpot } from './roofGlass';
import { richFinish } from '../materials/finish';
import type { BuildingData, Opening, Roof, RoofForm, RoofGlass, RoofWindow } from './types';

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

describe('6.1 round roofs', () => {
  const rect = [v2(0, 0), v2(10000, 0), v2(10000, 6000), v2(0, 6000)];
  const roof = (o: Partial<Roof>): Roof => ({ ...newRoof('r', 'L0', rect, emptyBuilding('L0').levels[0]), base: 2700, ...o });
  const tops = (g: RoofGeom, part = 'roof') => g.prims.filter((p) => p.part === part && p.smooth);
  const highest = (ps: RoofPrim[], q: Vec2) => Math.max(...ps.filter((p) => pointInPoly(q, p.poly)).map((p) => linAt(p.z1, q)));

  it('a vault has one thickness all along its curve and no tall band at its foot', () => {
    const t = 250, g = roofGeom(roof({ form: 'vault', shape: 'gable', thickness: t }), 0), ps = tops(g);
    // Square distance from the outer face to the inner curve (an ellipse with half axes 2750 × 3000).
    for (const y of [3000, 2000, 1000, 400, 120]) {
      const z = highest(ps, v2(5000, y)) - 2700, x = 3000 - y;
      let d = Infinity;
      for (let a = 0; a <= Math.PI / 2; a += 0.0005) d = Math.min(d, Math.hypot(x - 2750 * Math.sin(a), z - 3000 * Math.cos(a)));
      expect(Math.abs(d - t)).toBeLessThan(4);
    }
    // The outer face comes down to the wall line; neighbouring strips meet exactly.
    expect(highest(ps, v2(5000, 3)) - 2700).toBeLessThan(450);
    for (const p of ps) for (const q of p.poly) for (const o of ps) if (o !== p && o.poly.some((k) => Math.hypot(k.x - q.x, k.y - q.y) < 0.01)) expect(Math.abs(linAt(o.z1, q) - linAt(p.z1, q))).toBeLessThan(0.01);
    expect(g.top).toBeCloseTo(2700 + 3000 + t, 3);
    // Even turning: neighbouring strips differ by a few degrees only, also at the steep sides.
    const slopes = [...new Set(ps.map((p) => Math.round(Math.atan(p.z1.cy) * 1e4) / 1e4))].sort((a, b) => a - b);
    for (let i = 1; i < slopes.length; i++) expect(slopes[i] - slopes[i - 1]).toBeLessThan(0.09);
  });

  it('a dome is as smooth at its foot as at its top, and opens to the room below on request', () => {
    const g = roofGeom(roof({ form: 'dome', radius: 2500 }), 0), base = 2700 + 250;
    // At the foot the height rises steadily from the flat roof: no upright band (it used to be four thicknesses tall).
    expect(highest(tops(g), v2(5000, 3000 - 2745)) - base).toBeLessThan(200);
    expect(highest(tops(g), v2(5000, 3000)) - base).toBeCloseTo(2500 + 250, 0);
    const slab = (x: RoofGeom) => x.prims.find((p) => p.part === 'roof' && !p.smooth)!;
    expect(slab(g).holes).toBeUndefined();
    expect(polyArea(slab(roofGeom(roof({ form: 'dome', radius: 2500, openBelow: true }), 0)).holes![0])).toBeGreaterThan(Math.PI * 2500 * 2500 * 0.97);
  });

  it('curvature, profile and flat sides change the shape', () => {
    const h = (o: Partial<Roof>) => roofGeom(roof({ form: 'vault', shape: 'gable', ...o }), 0).top - 2950;
    expect(h({ rise: 900 })).toBeCloseTo(900, 3);
    expect(h({ rise: 4500 })).toBeCloseTo(4500, 3); // higher than a half circle: still closed at the walls
    const y = 1200, at = (o: Partial<Roof>) => highest(tops(roofGeom(roof({ form: 'vault', shape: 'gable', rise: 3000, ...o }), 0)), v2(5000, y));
    expect(at({})).toBeGreaterThan(at({ profile: 'parabola' }) + 100);
    expect(at({ profile: 'parabola' })).toBeGreaterThan(at({ profile: 'pointed' }) - 400);
    expect(new Set(tops(roofGeom(roof({ form: 'dome', sides: 8 }), 0)).map((p) => Math.round(Math.atan2(p.z1.cy, p.z1.cx) * 1000))).size).toBe(8);
  });

  it('glass: all of the roof, its middle or a side; bars stay slim at the steep foot', () => {
    const glass: RoofGlass = { part: 'all', share: 0.5, bar: '#333333', barW: 60, stepA: 1200, stepB: 1500 };
    const plan = (ps: RoofPrim[]) => ps.reduce((a, p) => a + polyArea(p.poly), 0);
    for (const form of ['vault', 'dome', 'cone', 'gable', 'hip', 'flat'] as RoofForm[]) {
      const all = roofGeom(roof({ form, shape: 'gable', glass }), 0);
      expect(all.prims.filter((p) => p.part === 'glass').length).toBeGreaterThan(0);
      expect(all.prims.filter((p) => p.part === 'bar').length).toBeGreaterThan(5);
      expect(all.prims.filter((p) => p.part === 'roof' && (form !== 'dome' || p.smooth)).length).toBe(0);
      const side = roofGeom(roof({ form, shape: 'gable', glass: { ...glass, part: 'side1' } }), 0);
      const g = plan(side.prims.filter((p) => p.part === 'glass')), o = plan(side.prims.filter((p) => p.part === 'roof' && (form !== 'dome' || p.smooth)));
      expect(g / (g + o)).toBeGreaterThan(0.4); expect(g / (g + o)).toBeLessThan(0.6);
    }
    // A cut across the glass vault: every bar is a small square to the surface, never a tall plate.
    const rings = roofGeom(roof({ form: 'vault', shape: 'gable', glass }), 0).prims.filter((p) => p.part === 'bar' && Math.max(...p.poly.map((q) => q.x)) - Math.min(...p.poly.map((q) => q.x)) > 5000);
    for (const p of rings) for (const q of p.poly) expect(linAt(p.z1, q) - linAt(p.z0, q)).toBeLessThan(190);
  });

  it('windows are cut in any roof and sit on its slope', () => {
    const win: RoofWindow = { id: 'w', kind: 'window', x: 0.4, y: 0.25, w: 800, h: 1200, color: '#444444', open: 0 };
    for (const o of [{ form: 'gable', shape: 'gable', slope: 35 }, { form: 'flat' }, { form: 'vault', shape: 'gable' }, { shape: 'gable', slope: 30 }] as Partial<Roof>[]) {
      const bare = roofGeom(roof(o), 0), g = roofGeom(roof({ ...o, windows: [win] }), 0);
      const C = v2(4000, 1500), solidAt = (x: RoofGeom) => x.prims.some((p) => p.part === 'roof' && pointInPoly(C, p.poly) && !(p.holes ?? []).some((h) => pointInPoly(C, h)));
      expect(solidAt(bare)).toBe(true); expect(solidAt(g)).toBe(false);
      expect(g.prims.some((p) => p.part === 'glass' && pointInPoly(C, p.poly))).toBe(true);
      expect(g.windows![0].id).toBe('w');
      expect(g.notes).toEqual(bare.notes);
    }
    // The clear size is measured on the slope: in plan it is shorter by the cosine.
    const g = roofGeom(roof({ form: 'gable', shape: 'gable', slope: 35, windows: [win] }), 0), pane = g.prims.find((p) => p.part === 'glass')!;
    const ys = pane.poly.map((q) => q.y), xs = pane.poly.map((q) => q.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(800, 3);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(1200 * Math.cos((35 * Math.PI) / 180), 3);
    // Open: the lower edge lifts off the roof.
    const up = roofGeom(roof({ form: 'gable', shape: 'gable', slope: 35, windows: [{ ...win, open: 1 }] }), 0).prims.find((p) => p.part === 'glass')!;
    expect(Math.hypot(up.z1.cx, up.z1.cy)).toBeLessThan(0.35);
    expect(roofGeom(roof({ form: 'flat', windows: [{ ...win, x: 0.99 }] }), 0).notes.length).toBe(1);
    // Free places: three windows, no overlap.
    let r = roof({ form: 'gable', shape: 'gable', slope: 35 });
    for (let i = 0; i < 3; i++) { const w = { ...win, id: `n${i}` }; r = { ...r, windows: [...(r.windows ?? []), { ...w, ...windowSpot(r, (x) => roofGeom(x, 0), w) }] }; }
    expect(roofGeom(r, 0).notes).toEqual([]);
    expect(new Set(r.windows!.map((w) => `${w.x}|${w.y}`)).size).toBe(3);
  });

  it('elevations draw a round roof by its outline, and sections show glass and frames', () => {
    const d = house(250);
    d.roofs = [roof({ form: 'dome', radius: 2000 })];
    const m = buildModel(d), box = { minX: 0, minY: 0, maxX: 10000, maxY: 6000 }, l = elevationLine(box, 'south');
    const el = computeBSection(d, m, { id: 'e', label: 'E', mode: 'elevation', ...l, depth: 30000, showDims: false, showLevels: false, showFurniture: true })!;
    const lines = el.beyond.filter((x) => x.line);
    expect(el.beyond.filter((x) => x.smooth).length).toBeGreaterThan(200);
    // The outline of the dome and the ring of its foot (72 wedges); its 1200 faces show no edges of their own.
    expect(lines.length).toBeGreaterThan(20); expect(lines.length).toBeLessThan(260);
    // A window on the near slope is drawn in front of the roof; one on the far slope stays behind it.
    const w = house(250);
    w.roofs = [roof({ form: 'gable', shape: 'gable', slope: 30, windows: [{ id: 'n', kind: 'fixed', x: 0.3, y: 0.25, w: 1000, h: 1000, color: '#444444' }, { id: 'f', kind: 'fixed', x: 0.7, y: 0.75, w: 1000, h: 1000, color: '#555555' }] })];
    const eb = computeBSection(w, buildModel(w), { id: 'e', label: 'E', mode: 'elevation', ...l, depth: 30000, showDims: false, showLevels: false, showFurniture: true })!.beyond;
    const at = (test: (x: (typeof eb)[number]) => boolean) => eb.map((x, i) => (test(x) ? i : -1)).filter((i) => i >= 0);
    const near = Math.max(...at((x) => x.id === 'r' && x.role === 'roof'));
    expect(Math.min(...at((x) => x.id === 'r' && x.role === 'frame' && x.color === '#444444'))).toBeGreaterThan(near);
    expect(Math.max(...at((x) => x.id === 'r' && x.role === 'frame' && x.color === '#555555'))).toBeLessThan(near);
    const e = house(250);
    e.roofs = [roof({ form: 'gable', shape: 'gable', slope: 30, windows: [{ id: 'w', kind: 'fixed', x: 0.5, y: 0.25, w: 1000, h: 1000, color: '#444444' }] })];
    const s = computeBSection(e, buildModel(e), { id: 's', label: 'A', mode: 'section', a: v2(5000, -1000), b: v2(5000, 7000), side: 1, depth: 500, showDims: true, showLevels: true, showFurniture: true })!;
    expect(s.cut.some((c) => c.id === 'r' && c.role === 'glass')).toBe(true);
    expect(s.cut.filter((c) => c.id === 'r' && c.role === 'frame').length).toBeGreaterThanOrEqual(2);
  });

  it('roof fields are saved and checked', () => {
    const d = house();
    d.roofs = [roof({ form: 'dome', shape: 'flat', sides: 8, profile: 'pointed', openBelow: true, under: richFinish('oak', '#c9a77c'), glass: { part: 'middle', share: 0.4, type: 'tinted', bar: '#222222', barW: 50, stepA: 900, stepB: 900 }, windows: [{ id: 'w', kind: 'bubble', x: 0.5, y: 0.5, w: 900, h: 900, color: '#ffffff' }] })];
    const back = migrateBuilding(JSON.parse(JSON.stringify(d)), id).data.roofs[0];
    expect(back).toEqual(JSON.parse(JSON.stringify(d.roofs[0])));
    const bad = JSON.parse(JSON.stringify(d));
    Object.assign(bad.roofs[0], { profile: 'zig', sides: 'many', windows: [{ id: 'x', kind: 'door' }, 5], glass: { part: 'most' }, under: 7, openBelow: 'yes' });
    const c = migrateBuilding(bad, id).data.roofs[0];
    expect([c.profile, c.sides, c.windows, c.glass, c.under, c.openBelow]).toEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
  });
});
