import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement } from 'react';
import { type Vec2, v2 } from '../geometry/vec';
import { makeView } from '../drawing/viewport';
import { closestOnSegment, dist, pointInPoly, polyArea } from '../site/poly';
import { linAt } from '../site/prims';
import { richFinish } from '../materials/finish';
import { newOpening, newRoom, newSlab, newStair, newWall, riseToNext } from './factories';
import { duplicateLevel } from './levels';
import { buildModel, type BPrim, type BuildingModel } from './model';
import { emptyBuilding, migrateBuilding, newLevel, RAIL_HEIGHT } from './migrate';
import { quantities } from './quantities';
import { newRail, newStairRail } from './railings';
import { renderBuildingPlan } from './render/plan';
import { breakOf } from './render/stairPlan';
import { goingOf, platformOf, stairCheck, stairGeom, treadOf } from './stairs';
import { comfortable, continued, hasLook, levelAbove, STAIR_LOOKS, STAIR_TYPES, typeOf, withType } from './stairTools';
import type { BuildingData, Stair } from './types';

let n = 0;
const id = () => `i${n++}`;
/** A house of 9 × 7 m with two or three levels, one room on each, and a stair in the middle of it. */
function house(p: Partial<Stair> = {}, levels = 2): { d: BuildingData; s: Stair } {
  const d = emptyBuilding('L0');
  Object.assign(d.levels[0], { ceilingHeight: 2800 });
  for (let i = 1; i < levels; i++) d.levels.push({ ...newLevel(`L${i}`, `קומה ${i}`, 3000 * i, 'upper'), ceilingHeight: 2800, slabThickness: 200 });
  const c = [v2(0, 0), v2(9000, 0), v2(9000, 7000), v2(0, 7000)];
  for (const l of d.levels) {
    c.forEach((q, i) => d.walls.push(newWall(`${l.id}w${i}`, l.id, q, c[(i + 1) % 4], { thickness: 200 })));
    d.rooms.push(newRoom(`${l.id}r`, l.id, 'סלון', v2(500, 500)));
  }
  const s = { ...newStair('s', d, d.levels[0], v2(2500, 3500), 0), ...p };
  d.stairs = [s];
  return { d, s };
}
const FORMS: Partial<Stair>[] = [{}, { shape: 'L' }, { shape: 'U' }, { form: 'curved', sweep: 180, radius: 700 }, { form: 'spiral', sweep: 375, radius: 70, width: 830 }];
const solidsOf = (m: BuildingModel, type: string, level?: string) => m.solids.filter((x) => x.type === type && (!level || x.levelId === level));
const covers = (p: BPrim, q: Vec2) => p.t === 'prism' && pointInPoly(q, p.poly) && !p.holes?.some((h) => pointInPoly(q, h));
const heights = (p: BPrim): [number, number] => {
  if (p.t === 'cyl') return [p.z0, p.z1];
  return [Math.min(...p.poly.map((q) => linAt(p.z0, q))), Math.max(...p.poly.map((q) => linAt(p.z1, q)))];
};
const mid = (p: Vec2[]) => v2(p.reduce((a, q) => a + q.x, 0) / p.length, p.reduce((a, q) => a + q.y, 0) / p.length);
const along = (a: Vec2, b: Vec2, step = 100) => { const k = Math.max(1, Math.ceil(dist(a, b) / step)); return Array.from({ length: k + 1 }, (_, i) => v2(a.x + ((b.x - a.x) * i) / k, a.y + ((b.y - a.y) * i) / k)); };

describe('6.1 the geometry of stairs', () => {
  it('climbs step by step to the floor above, in every form', () => {
    for (const p of FORMS) {
      const { s } = house(p), g = stairGeom(s);
      expect(g.errors).toEqual([]);
      expect(g.treads).toHaveLength(s.risers - 1);
      g.treads.forEach((t, i) => expect(t.top).toBeCloseTo(((i + 1) * s.rise) / s.risers, 6));
      expect(g.treads.every((t) => polyArea(t.poly) > 0)).toBe(true);
      expect(g.flights.reduce((a, f) => a + f.k, 0) + (g.landing ? 1 : 0)).toBe(s.risers - 1);
      // One steps from the last step onto the floor over the line "arrive".
      const last = g.treads[g.treads.length - 1];
      if (!g.plate) expect(dist(mid(g.arrive), mid(last.poly))).toBeLessThan(s.width);
    }
  });
  it('measures a turning stair where one walks', () => {
    const { s } = house({ form: 'curved', sweep: 180, radius: 700, width: 1000, risers: 18 }), g = stairGeom(s);
    expect(goingOf(s)).toBeCloseTo((Math.PI * 1200) / 17, 3);
    expect(g.run).toBeCloseTo(Math.PI * 1200, 3);
    // The path of the plan lies on that circle.
    expect(Math.max(...g.path.map((q) => Math.abs(dist(q, g.centre!) - 1200)))).toBeLessThan(0.01);
    // Turning the other way mirrors it.
    const b = stairGeom({ ...s, turn: s.turn === 'left' ? 'right' : 'left' });
    expect(b.centre!.y - s.p.y).toBeCloseTo(s.p.y - g.centre!.y, 6);
    expect(stairCheck({ ...s, sweep: 5 }).errors).toHaveLength(1);
  });
  it('gives a spiral stair a round opening, a platform to its edge and a warning when the next turn is too low', () => {
    const { s } = house({ form: 'spiral', sweep: 375, radius: 70, width: 830 }), g = stairGeom(s);
    expect(g.pole).toBe(70);
    expect(Math.min(...g.hole!.map((q) => dist(q, g.centre!)))).toBeGreaterThan(900);
    expect(platformOf(s)).toBeGreaterThan(375);
    expect(platformOf(house({ shape: 'U' }).s)).toBe(0);
    expect(stairCheck({ ...s, sweep: 720, risers: 17 }).notes.join()).toContain('גובה הראש');
  });
});

describe('6.1 the body of stairs', () => {
  it('leaves stairs of older versions exactly as they were', () => {
    const { d, s } = house({ build: undefined, treadFin: undefined, bodyFin: undefined, rail: undefined, cutLine: undefined }), m = buildModel(d), g = stairGeom(s), [x, ...more] = solidsOf(m, 'stair');
    expect(more).toHaveLength(0);
    expect(x.lofts).toBeUndefined(); expect(x.view).toBeUndefined();
    expect(x.prims).toHaveLength(17);
    x.prims.forEach((p, i) => { const [a, b] = heights(p); expect(b).toBeCloseTo(g.treads[i].top, 6); expect(a).toBeCloseTo(Math.max(0, g.treads[i].top - g.riser - 180), 6); expect(p.color).toBe(s.color); });
    expect(m.levels.every((l) => l.rails.length === 0)).toBe(true);
  });
  it('has a step at the right height for every riser, whatever it is built of', () => {
    for (const f of FORMS) for (const build of ['solid', 'sides', 'mono', 'float'] as const) {
      const { d, s } = house({ ...f, build, rail: undefined, treadFin: richFinish('fw-walnut') }), m = buildModel(d), g = stairGeom(s), x = solidsOf(m, 'stair', 'L0')[0], what = `${typeOf(s)} ${build}`;
      expect(m.warnings, what).toEqual([]);
      for (const t of g.treads) {
        const at = t.landing ? v2((t.poly[0].x + t.poly[1].x + t.poly[2].x) / 3, (t.poly[0].y + t.poly[1].y + t.poly[2].y) / 3) : mid(t.poly);
        const on = x.prims.filter((p) => covers(p, at) && Math.abs(heights(p)[1] - t.top) < 0.5);
        expect(on.length, `${what} ${t.top}`).toBeGreaterThan(0);
        // Nothing of the stair stands above the step where one puts the foot.
        const here = (p: BPrim) => (p.t === 'cyl' ? [p.z0, p.z1] : [linAt(p.z0, at), linAt(p.z1, at)]);
        expect(x.prims.filter((p) => covers(p, at) && here(p)[0] < t.top + 1900 && here(p)[1] > t.top + 1).length, `${what} ${t.top}`).toBe(0);
      }
      // Nothing reaches under the floor it stands on.
      expect(Math.min(...x.prims.map((p) => heights(p)[0])), what).toBeGreaterThan(-1);
    }
  });
  it('has the thickness and the material that were asked for', () => {
    const { d, s } = house({ build: 'float', tread: 90, treadFin: richFinish('marble-white'), rail: undefined }), g = stairGeom(s), x = solidsOf(buildModel(d), 'stair', 'L0')[0];
    const step = x.prims.find((p) => covers(p, mid(g.treads[4].poly)) && Math.abs(heights(p)[1] - g.treads[4].top) < 0.5)!;
    expect(heights(step)[1] - heights(step)[0]).toBeCloseTo(90, 3);
    expect(step.t === 'prism' && step.tex?.material).toBe('marble-white');
    expect(treadOf(s)).toBe(90);
  });
});

describe('6.1 openings for stairs', () => {
  it('open the slab, the floor finish, floor areas and a designed ceiling, all at the same place', () => {
    for (const f of FORMS) {
      const { d, s } = house(f), g = stairGeom(s), at = [mid(g.treads[3].poly), mid(g.treads[g.treads.length - 1].poly)];
      d.floorZones = [{ id: 'z', levelId: 'L1', name: 'שטיח', pts: [v2(1000, 1000), v2(8000, 1000), v2(8000, 6500), v2(1000, 6500)], floor: d.rooms[1].floor }];
      d.rooms[0].ceiling = { finish: richFinish('paint'), drop: 150, beams: 0, beamW: 150, beamH: 200, beamDir: 0, beamColor: '#7a5238' };
      const m = buildModel(d), inWay = [...solidsOf(m, 'slab', 'L1'), ...solidsOf(m, 'room', 'L1'), ...solidsOf(m, 'ceiling', 'L0')];
      expect(inWay.length).toBeGreaterThan(3);
      for (const q of at) expect(inWay.flatMap((x) => x.prims.filter((p) => covers(p, q))).length, typeOf(s)).toBe(0);
      // Beside the stair the floor and the ceiling are there.
      expect(inWay.filter((x) => x.prims.some((p) => covers(p, v2(8500, 6400)))).length).toBeGreaterThan(1);
      const shut = buildModel({ ...d, stairs: [{ ...s, cutUpper: false }] });
      expect(solidsOf(shut, 'slab', 'L1').some((x) => x.prims.some((p) => covers(p, at[1])))).toBe(true);
    }
  });
  it('cut the floor also where they lie partly over its edge', () => {
    // The stair starts outside the house and ends in it.
    const { d, s } = house({ p: v2(-1500, 3500) }), g = stairGeom(s), m = buildModel(d), floor = solidsOf(m, 'slab', 'L1')[0];
    expect(floor.prims.some((p) => covers(p, mid(g.treads[12].poly)))).toBe(false);
    expect(floor.prims.some((p) => covers(p, v2(6000, 1000)))).toBe(true);
  });
});

describe('6.1 railings', () => {
  it('stand on both sides of a free stair, and only on the open side beside a wall', () => {
    for (const kind of ['bars', 'glass', 'cables', 'slats', 'wall'] as const) {
      const free = house({ rail: newStairRail(kind) }), m = buildModel(free.d);
      const own = m.levels[0].rails.filter((r) => r.id === 's');
      expect(own.length, kind).toBe(2);
      for (const r of own) { expect(r.h).toBe(1050); expect(r.z[0]).toBeGreaterThan(0); expect(r.z[r.z.length - 1]).toBeGreaterThan(2700); }
      const beside = house({ rail: newStairRail(kind), p: v2(2500, 6400) }), one = buildModel(beside.d).levels[0].rails.filter((r) => r.id === 's');
      expect(one.length, kind).toBe(1);
      expect(Math.max(...one[0].pts.map((q) => q.y)), kind).toBeLessThan(6400);
    }
  });
  it('can be chosen by side, or left out', () => {
    const ys = (sides: 'left' | 'right' | 'both' | 'none') => buildModel(house({ rail: { ...newStairRail(), sides, top: false } }).d).levels.flatMap((l) => l.rails.map((r) => Math.sign(r.pts[0].y - 3500)));
    expect(ys('left')).toEqual([1]); expect(ys('right')).toEqual([-1]); expect(ys('both').sort()).toEqual([-1, 1]); expect(ys('none')).toEqual([]);
  });
  it('guard the opening above, but not where one arrives, nor where the next stair starts', () => {
    for (const f of FORMS) {
      const { d, s } = house({ ...f, rail: newStairRail('bars') }, 3), g = stairGeom(s), go = continued(d, s, 's2')!;
      expect(go, typeOf(s)).not.toBeNull();
      const door = along(g.arrive[0], g.arrive[g.arrive.length - 1]), free = (m: BuildingModel, pts: Vec2[]) => Math.min(...pts.flatMap((q) => m.levels[1].rails.flatMap((r) => r.pts.slice(1).map((b, i) => closestOnSegment(q, r.pts[i], b).d))));
      const one = buildModel({ ...d, stairs: [s] });
      expect(one.levels[1].rails.length, typeOf(s)).toBeGreaterThan(0);
      expect(free(one, [mid(door)]), typeOf(s)).toBeGreaterThan(250);
      // Every place at the rim of the opening is guarded, or one arrives there.
      const hole = g.hole ?? g.outline, open = hole.flatMap((a, i) => along(a, hole[(i + 1) % hole.length], 200)).filter((q) => free(one, [q]) > 220 && (g.plate ? !pointInPoly(q, g.plate) && dist(q, mid(g.plate)) > 1100 : Math.min(...door.map((x) => dist(x, q))) > 300));
      expect(open.length, typeOf(s)).toBe(0);
      const two = buildModel({ ...d, stairs: [s, go] }), start = stairGeom(go).flights[0];
      expect(free(two, [start.at(0, 0)]), typeOf(s)).toBeGreaterThan(250);
    }
  });
  it('closes the solid pieces and the handrails: no open edges', () => {
    for (const kind of ['bars', 'glass', 'cables'] as const) for (const f of FORMS) {
      const m = buildModel(house({ ...f, rail: newStairRail(kind) }).d);
      const lofts = m.solids.flatMap((x) => x.lofts ?? []);
      expect(lofts.length).toBeGreaterThan(0);
      for (const l of lofts) { expect(l.rings.length).toBeGreaterThan(1); expect(new Set(l.rings.map((r) => r.length)).size).toBe(1); expect(l.rings.flat(2).every(Number.isFinite)).toBe(true); }
    }
  });
  it('stand on balconies and around openings of a floor, not along the wall of the house', () => {
    const { d } = house();
    d.stairs = [];
    const b = { ...newSlab('b', 'L1', 'balcony', [v2(2000, -1600), v2(7000, -1600), v2(7000, 100), v2(2000, 100)], d.levels[1]), rail: newRail('bars'), railing: 1100 };
    const o = { ...newSlab('o', 'L1', 'void', [v2(3000, 3000), v2(5000, 3000), v2(5000, 5000), v2(3000, 5000)], d.levels[1]), rail: newRail('glass') };
    d.slabs = [b, o];
    const m = buildModel(d), own = m.levels[1].rails.filter((r) => r.id === 'b'), hole = m.levels[1].rails.filter((r) => r.id === 'o');
    expect(own).toHaveLength(1);
    expect(own[0].h).toBe(1100);
    expect(Math.max(...own[0].pts.map((q) => q.y))).toBeLessThan(110);
    // Three sides of the balcony, all four sides of the opening, standing on the floor around it.
    expect(own[0].pts.length).toBe(4);
    expect(hole).toHaveLength(1);
    expect(hole[0].pts.every((q) => !pointInPoly(q, o.pts))).toBe(true);
    // A balcony of an older version keeps its plain panes.
    const old = buildModel({ ...d, slabs: [{ ...b, rail: undefined }] });
    expect(old.levels[1].rails).toHaveLength(0);
    expect(old.solids.find((x) => x.id === 'b')!.prims.filter((p) => p.role === 'railing')).toHaveLength(3);
  });
});

describe('6.1 light under the steps', () => {
  it('has a strip under every step, in the tone and strength that was chosen, and none when it is off', () => {
    const led = { on: true, dim: 0.5, temp: 'warm' as const }, a = house({ led }), m = buildModel(a.d), L = m.lights.filter((l) => l.item === 's');
    expect(L).toHaveLength(17);
    const full = buildModel(house({ led: { ...led, dim: 1 } }).d).lights.filter((l) => l.item === 's');
    expect(L[0].power).toBeCloseTo(full[0].power / 2, 6);
    const g = stairGeom(a.s);
    L.forEach((l, i) => { expect(l.type).toBe('strip'); expect(l.z).toBeLessThan(g.treads[i].top); expect(l.z).toBeGreaterThan(g.treads[i].top - 80); });
    expect(buildModel(house({ led: { ...led, on: false } }).d).lights).toHaveLength(0);
    expect(buildModel(house({ led, build: undefined }).d).lights).toHaveLength(0);
  });
});

describe('6.1 stairs in plans', () => {
  const plan = (d: BuildingData, level: string, o = {}) => { return renderToStaticMarkup(renderBuildingPlan(d, buildModel(d), level, { ...makeView(-500, -500, 0.1, 0, 800), k: 0.1, pu: 5, bw: false, screen: false }, o) as ReactElement); };
  it('are cut 1.20 m above the floor', () => {
    const { s } = house(), g = stairGeom(s), b = breakOf(s, g)!;
    expect(b.run).toBe(0);
    expect((b.left + b.right) / 2).toBeCloseTo(1200 / g.riser, 1);
    // Two runs of nine steps: the break line is still in the first.
    const u = house({ shape: 'U' }).s;
    expect(breakOf(u, stairGeom(u))!.run).toBe(0);
    // A few steps are not cut at all.
    const low = { ...s, rise: 500, risers: 3 };
    expect(breakOf(low, stairGeom(low))).toBeNull();
  });
  it('show the way up below, the way down above, and both on a level in between', () => {
    for (const f of FORMS) {
      const { d, s } = house(f, 3), go = continued(d, s, 's2')!, all = { ...d, stairs: [s, go] }, p0 = plan(all, 'L0'), p1 = plan(all, 'L1'), p2 = plan(all, 'L2');
      expect(p0).toContain('עלייה'); expect(p0).not.toContain('ירידה'); expect(p0).toContain('data-break="s"');
      expect(p1).toContain('עלייה'); expect(p1).toContain('ירידה'); expect(p1).toContain('data-break="s2"'); expect(p1).toContain('data-stair-opening="s"');
      // The stair that comes up is drawn first: the one that goes on covers it.
      expect(p1.indexOf('data-stair-opening="s"')).toBeLessThan(p1.indexOf('data-break="s2"'));
      expect(p2).not.toContain('עלייה'); expect(p2).toContain('ירידה');
      expect(p0).toContain('data-rail="s"');
    }
  });
  it('are drawn as before when they come from an older version', () => {
    const { d } = house({ build: undefined, rail: undefined, cutLine: undefined }), p = plan(d, 'L0');
    expect(p).not.toContain('data-break'); expect(p).toContain('עלייה');
  });
});

describe('6.1 help with stairs', () => {
  it('offers sizes that are comfortable to walk', () => {
    for (const rise of [2600, 2850, 3050, 3300, 3600]) for (const t of STAIR_TYPES) {
      const { s } = house(), a = { ...s, rise }, b = { ...a, ...withType(a, t.id) }, c = { ...b, ...comfortable(b) }, k = stairCheck(c), what = `${t.id} ${rise}`;
      expect(k.errors, what).toEqual([]);
      expect(k.riser, what).toBeLessThanOrEqual(t.id === 'spiral' ? 190 : 175.001);
      expect(goingOf(c), what).toBeGreaterThan(t.id === 'spiral' ? 200 : 255);
      if (t.id !== 'spiral') { expect(k.blondel, what).toBeGreaterThan(590); expect(k.blondel, what).toBeLessThan(680); }
      // Asking again changes nothing.
      const again = comfortable(c);
      for (const [q, v] of Object.entries(again)) expect(c[q as keyof Stair], `${what} ${q}`).toBe(v);
    }
  });
  it('knows its looks', () => {
    const { s } = house();
    for (const l of STAIR_LOOKS) { const x = { ...s, ...l.look() }; expect(STAIR_LOOKS.filter((q) => hasLook(x, q)).map((q) => q.id)).toEqual([l.id]); }
    expect(hasLook(s, STAIR_LOOKS[0])).toBe(true);
    expect(hasLook({ ...s, closed: true }, STAIR_LOOKS[0])).toBe(false);
  });
  it('goes on to the next level where the last stair ends, and only where there is one', () => {
    for (const f of FORMS) {
      const { d, s } = house(f, 3), go = continued(d, s, 's2')!, g = stairGeom(s), q = stairGeom(go);
      expect(levelAbove(d, s)!.id).toBe('L1');
      expect(go.levelId).toBe('L1'); expect(go.rise).toBe(3000);
      expect(q.errors).toEqual([]);
      // The opening of the first stair and the start of the second belong together: one goes around, not across the house.
      expect(dist(go.p, s.p)).toBeLessThan(2 * s.width + 900);
      if (g.centre) expect(dist(q.centre!, g.centre)).toBeLessThan(1);
      expect(continued({ ...d, stairs: [s, go] }, s, 'x')).toBeNull();
      expect(continued({ ...d, stairs: [s, go] }, go, 'x')).toBeNull();
    }
    const one = house({}, 1);
    expect(levelAbove(one.d, one.s)).toBeNull();
    expect(riseToNext(house().d, house().d.levels[0])).toBe(3000);
  });
  it('copies a level on top: the roof goes up, the stairs go on, openings and items come along', () => {
    const { d, s } = house();
    d.openings.push(newOpening(id(), 'L1w0', 'window', 3000));
    const roof = (p: Vec2[], rid: string) => ({ id: rid, levelId: 'L1', shape: 'gable' as const, pts: p, base: 2800, thickness: 200, slope: 25, overhang: 400, parapet: 0, gableWalls: true, color: '#b4553c', material: 'tiles', phase: 'new' as const });
    d.roofs = [roof([v2(0, 0), v2(9000, 0), v2(9000, 7000), v2(0, 7000)], 'big'), roof([v2(12000, 0), v2(15000, 0), v2(15000, 3000), v2(12000, 3000)], 'shed')];
    const r = duplicateLevel(d, 'L1', 'N', id), top = r.data.levels.find((l) => l.id === 'N')!;
    expect(top.elevation).toBe(3000 + 2800 + 200);
    expect([r.roofs, r.stairs]).toEqual([1, 1]);
    expect(r.data.roofs.map((q) => [q.id, q.levelId, q.base])).toEqual([['big', 'N', 2800], ['shed', 'L1', 2800]]);
    expect(r.data.stairs).toHaveLength(2);
    expect(r.data.stairs[1]).toMatchObject({ levelId: 'L1', rise: 3000, p: s.p });
    expect(r.data.walls.filter((w) => w.levelId === 'N')).toHaveLength(4);
    expect(r.data.openings).toHaveLength(2);
    expect(buildModel(r.data).warnings).toEqual([]);
    // The ground floor alone, with no stairs that lead anywhere.
    const single = house({}, 1), q = duplicateLevel(single.d, 'L0', 'N', id);
    expect(q.stairs).toBe(0);
    expect(q.data.levels).toHaveLength(2);
  });
  it('counts stairs and measures railings in the tables', () => {
    const q = quantities(house({ shape: 'U' }).d, buildModel(house({ shape: 'U' }).d)).counts;
    expect(q.find((c) => c.key === 'stairs')!.detail).toBe('בצורת U (18 רומים)');
    const free = house({ rail: { ...newStairRail(), top: false } }).d, r = quantities(free, buildModel(free)).counts.find((c) => c.key === 'rails')!, len = parseFloat(r.detail.replace(/[^\d.]/g, ''));
    // Two railings along a slope of 17 steps.
    expect(r.count).toBe(2);
    expect(len).toBeGreaterThan(2 * 17 * 0.3); expect(len).toBeLessThan(2 * 18.5 * 0.34);
    expect(quantities(house({ rail: undefined }).d, buildModel(house({ rail: undefined }).d)).counts.some((c) => c.key === 'rails')).toBe(false);
  });
});

describe('6.1 stairs in saved projects', () => {
  it('come back as they were saved', () => {
    for (const f of FORMS) for (const l of STAIR_LOOKS) {
      const { d } = house({ ...f, ...l.look(), led: { on: true, dim: 0.7, temp: '#ffaa55' } });
      d.slabs = [{ ...newSlab('b', 'L1', 'balcony', [v2(0, -1000), v2(3000, -1000), v2(3000, 0)], d.levels[1]), rail: newRail('slats') }];
      const back = migrateBuilding(JSON.parse(JSON.stringify(d)), id);
      expect(back.dropped).toBe(0);
      expect(back.data.stairs).toEqual(JSON.parse(JSON.stringify(d.stairs)));
      expect(back.data.slabs[0].rail).toEqual(JSON.parse(JSON.stringify(d.slabs[0].rail)));
    }
  });
  it('are repaired when a value makes no sense, and older ones get nothing new', () => {
    const { d } = house();
    const raw = JSON.parse(JSON.stringify(d));
    Object.assign(raw.stairs[0], { form: 'zigzag', build: 7, sweep: 'x', tread: -4, rail: { kind: 'lace', h: 9e9, sides: 'up', grip: 4 }, led: 3 });
    const s = migrateBuilding(raw, id).data.stairs[0];
    expect(s.form).toBeUndefined(); expect(s.build).toBeUndefined(); expect(s.sweep).toBeUndefined();
    expect(stairGeom(s).errors).toEqual([]);
    if (s.rail) { expect(['bars', 'glass', 'cables', 'slats', 'wall']).toContain(s.rail.kind); expect(s.rail.h).toBeLessThanOrEqual(RAIL_HEIGHT[1]); }
    const old = { ...s, build: undefined, rail: undefined, treadFin: undefined, bodyFin: undefined, cutLine: undefined, led: undefined, form: undefined };
    const plain = JSON.parse(JSON.stringify({ ...d, stairs: [old] }));
    expect(migrateBuilding(plain, id).data.stairs[0]).toEqual(plain.stairs[0]);
  });
});
