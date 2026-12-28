import { describe, expect, it } from 'vitest';
import { v2, type Vec2 } from '../geometry/vec';
import { demoApartment, demoHouse, demoRenovation } from './demo';
import { demoLuxuryHouse, demoModernApartment, demoShowroom } from './demo4';
import { demoSeasideHouse } from './demo6';
import { newFurniture, newOpening, newSlab, newStair, newWall } from './factories';
import { emptyBuilding, newLevel } from './migrate';
import { buildModel } from './model';
import { newRail, newStairRail } from './railings';
import { BUILDING_TEMPLATES } from './templates6';
import { goals, planTour, standAt } from './tour';
import type { BuildingData, Stair } from './types';
import { BODY, type Place, STEP_UP, walkRooms, walkWorld, whereAt } from './walk';
import { nearAngle, WalkPath, Walker } from './walker';

let n = 0;
const id = () => `i${n++}`;
const at = (x: number, y: number, z = 0): Place => ({ x, y, z });
const world = (d: BuildingData) => walkWorld(d, buildModel(d));
const long = (way: Place[]) => way.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - way[i].x, p.y - way[i].y), 0);

/** Two rooms of 5 × 4 m side by side, with a wall at x = 5000 between them. */
function rooms(more?: (d: BuildingData) => void): BuildingData {
  const d = emptyBuilding('L0'), c = [v2(0, 0), v2(10000, 0), v2(10000, 4000), v2(0, 4000)];
  c.forEach((q, i) => d.walls.push(newWall(`o${i}`, 'L0', q, c[(i + 1) % 4], { thickness: 200 })));
  d.walls.push(newWall('mid', 'L0', v2(5000, 0), v2(5000, 4000), { thickness: 100 }));
  more?.(d);
  return d;
}
/** A house of two storeys with a stair. */
function storeys(p: Partial<Stair>): BuildingData {
  const d = emptyBuilding('L0');
  Object.assign(d.levels[0], { ceilingHeight: 2800 });
  d.levels.push({ ...newLevel('L1', 'קומה א׳', 3000, 'upper'), ceilingHeight: 2800, slabThickness: 200 });
  const c = [v2(0, 0), v2(10000, 0), v2(10000, 8000), v2(0, 8000)];
  for (const l of d.levels) c.forEach((q, i) => d.walls.push(newWall(`${l.id}w${i}`, l.id, q, c[(i + 1) % 4], { thickness: 200 })));
  d.stairs = [{ ...newStair('s', d, d.levels[0], v2(3500, 4000), 0), ...p }];
  return d;
}

describe('6.1 walking: one step after the other', () => {
  it('stops at a wall, half a body before it, and slides along it', () => {
    const w = world(rooms()), p = w.step(at(3000, 2000), 5000, 0), q = w.step(at(3000, 1500), 3000, 1200);
    expect(p.x).toBeGreaterThan(5000 - 50 - BODY - 80); expect(p.x).toBeLessThanOrEqual(5000 - 50 - BODY + 1); expect(p.y).toBeCloseTo(2000, 0);
    expect(q.x).toBeLessThanOrEqual(5000 - 50 - BODY + 1); expect(q.y).toBeGreaterThan(2300);
  });

  it('goes through an open doorway, and through a door that opens for it, but not through a window', () => {
    const open = rooms((d) => { d.openings.push({ ...newOpening('p', 'mid', 'door', 2000, { width: 900, height: 2100 }) }); });
    expect(world(open).step(at(3500, 2000), 3000, 0).x).toBeGreaterThan(6300);
    const slide = rooms((d) => { d.openings.push(newOpening('p', 'mid', 'door-sliding', 2000, { width: 1200, height: 2200 })); });
    const w = world(slide);
    expect(w.doors.map((x) => x.id)).toEqual(['p']);
    // (One half of it slides over the other: one goes through on that side.)
    expect(Math.max(...[1700, 2300].map((y) => w.step(at(3500, y), 3000, 0).x))).toBeGreaterThan(6300);
    expect(w.route(at(3000, 2000), at(7000, 2000))).not.toBeNull();
    const window = rooms((d) => { d.openings.push(newOpening('p', 'mid', 'window', 2000, { width: 1500, height: 1200, sill: 900 })); });
    expect(world(window).step(at(3500, 2000), 3000, 0).x).toBeLessThan(4800);
  });

  it('is stopped by furniture only when it should be', () => {
    const d = rooms((x) => { x.furniture.push(newFurniture('f', 'L0', 'sofa-3', v2(3000, 2000), 90)); }), w = world(d);
    expect(w.step(at(1000, 2000), 3500, 0).x).toBeLessThan(2700);
    expect(w.step(at(1000, 2000), 3500, 0, false).x).toBeGreaterThan(4000);
  });

  it('never falls: it stops at the edge of an opening in the floor, and of a storey', () => {
    const d = storeys({ p: v2(1500, 1200) });
    d.slabs.push(newSlab('v', 'L1', 'void', [v2(5000, 3000), v2(8000, 3000), v2(8000, 6000), v2(5000, 6000)], d.levels[1]));
    const w = world(d), p = w.step(at(4000, 4500, 3000), 3000, 0);
    expect(p.z).toBe(3000); expect(p.x).toBeLessThanOrEqual(5001); expect(p.x).toBeGreaterThan(4600);
    d.slabs[0].rail = newRail('bars');
    // With a railing it stops before it.
    expect(world({ ...d, slabs: [{ ...d.slabs[0] }] }).step(at(4000, 4500, 3000), 3000, 0).x).toBeLessThan(5000 - 100);
  });
});

describe('6.1 walking: stairs', () => {
  const FORMS: [string, Partial<Stair>][] = [['straight', {}], ['L', { shape: 'L' }], ['U', { shape: 'U' }], ['curved', { form: 'curved', sweep: 180, radius: 700 }], ['spiral', { form: 'spiral', sweep: 375, radius: 70, width: 830 }]];
  it('of every form lead up to the next floor and down again, with and without railings', () => {
    for (const [name, p] of FORMS) for (const rail of [undefined, newStairRail('bars')]) {
      const d = storeys({ ...p, ...(rail ? { rail } : {}) }), w = world(d), low = w.near(1000, 1000, 0)!, high = w.near(1000, 7000, 3000)!;
      expect(high.z, name).toBe(3000);
      for (const [a, b] of [[low, high], [high, low]]) {
        const way = w.route(a, b);
        expect(way, `${name} ${rail ? 'rail' : 'open'} ${a.z} → ${b.z}`).not.toBeNull();
        expect(way![0].z).toBeCloseTo(a.z, 0); expect(way![way!.length - 1].z).toBeCloseTo(b.z, 0);
        for (let i = 1; i < way!.length; i++) expect(Math.abs(way![i].z - way![i - 1].z)).toBeLessThanOrEqual(STEP_UP);
      }
    }
  });

  it('are climbed with the keys too', () => {
    const d = storeys({ p: v2(5000, 1500), rot: 90 }), s = d.stairs[0], w = world(d), who = new Walker();
    who.world = w;
    // From the foot of the flight, in its direction.
    const m = buildModel(d), g = m.levels[0].stairs[0].g, a = g.treads[0].poly, b = g.treads[4].poly, c = (q: Vec2[]) => v2(q.reduce((x, y) => x + y.x, 0) / q.length, q.reduce((x, y) => x + y.y, 0) / q.length), p0 = c(a), p1 = c(b), yaw = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    who.place({ x: p0.x - Math.cos(yaw) * 700, y: p0.y - Math.sin(yaw) * 700, z: 1600 }, yaw, 0);
    who.keys.add('f');
    let most = 0, eyes = who.eyes;
    for (let i = 0; i < 60 * 6; i++) { who.frame(1 / 60); most = Math.max(most, Math.abs(who.eyes - eyes)); eyes = who.eyes; }
    expect(who.feet.z).toBe(s.rise > 2999 ? 3000 : who.feet.z);
    expect(who.feet.z).toBeGreaterThan(2900);
    // The eyes rise softly, not in jumps of a step.
    expect(most).toBeLessThan(60);
  });
});

const HOUSES: [string, () => BuildingData][] = [
  ['apartment', () => demoApartment(id)], ['house', () => demoHouse(id)], ['renovation', () => demoRenovation(id)], ['modern', () => demoModernApartment(id)], ['luxury', () => demoLuxuryHouse(id)], ['showroom', () => demoShowroom(id)], ['seaside', () => demoSeasideHouse(id)],
  ...BUILDING_TEMPLATES.map((t): [string, () => BuildingData] => [t.id, () => t.make(id)]),
];

describe('6.1 walking: ways and tours in all example houses', () => {
  for (const [name, make] of HOUSES) it(`${name}: every room, floor and the outside can be reached on foot`, () => {
    const d = make(), m = buildModel(d), w = walkWorld(d, m), all = goals(d, m).flatMap((g) => g.list);
    const stands = all.map((g) => ({ g, s: standAt(d, m, w, g) }));
    let from = stands.find((x) => x.g.kind === 'front')!.s!.place;
    for (const { g, s } of stands) {
      expect(s, `${g.name}: a place to stand`).not.toBeNull();
      if (g.kind === 'room') expect(whereAt(m, s!.place).roomId, g.name).toBe(g.id);
      // (In the smallest bathrooms there is no more room than that.)
      expect(w.free(s!.place.x, s!.place.y, s!.place.z, true, 60), `${g.name}: free`).toBe(true);
      const way = w.route(from, s!.place);
      expect(way, `a way to ${g.name}`).not.toBeNull();
      from = s!.place;
    }
  });

  it('the guided tour visits everything once, one room beside the other, at the pace of a person', () => {
    for (const [name, make] of [HOUSES[1], HOUSES[4], HOUSES[6]]) {
      const d = make(), m = buildModel(d), w = walkWorld(d, m), parts = planTour(d, m, w), stops = parts.flatMap((p) => p.stops);
      expect(new Set(stops.map((s) => s.id))).toEqual(new Set(goals(d, m).flatMap((g) => g.list.map((x) => x.id))));
      expect(stops[0].kind).toBe('front');
      expect(walkRooms(m).reduce((s, l) => s + l.rooms.length, 0)).toBeLessThanOrEqual(stops.length);
      for (const p of parts) {
        const path = new WalkPath(p.legs, { eye: 1600, speed: 1400 });
        expect(path.marks).toHaveLength(p.legs.length);
        let q = path.at(0), v0 = 0;
        for (let i = 1; i / 60 <= path.end; i++) {
          const c = path.at(i / 60), v = Math.hypot(c.x - q.x, c.y - q.y) * 60;
          expect(v, `${name}: speed`).toBeLessThan(1430);
          if (i > 1) expect(Math.abs(v - v0) * 60, `${name}: at ${(i / 60).toFixed(2)} s`).toBeLessThan(6600);
          expect(Math.abs(c.yaw - q.yaw) * 60, `${name}: turning`).toBeLessThan(1.65);
          expect(Math.abs(c.z - q.z) * 60, `${name}: rising`).toBeLessThan(1500);
          if (i % 6 === 0) expect(w.free(c.x, c.y, c.z - 1540, false, 60), `${name}: in a wall at ${(i / 60).toFixed(1)} s`).toBe(true);
          q = c; v0 = v;
        }
      }
    }
  }, 30000);

  it('takes the short way, and finds none where there is none', () => {
    const d = rooms((x) => { x.openings.push(newOpening('p', 'mid', 'door', 1000, { width: 900, height: 2100 }), newOpening('q', 'mid', 'door', 3200, { width: 900, height: 2100 })); }), w = world(d);
    const way = w.route(at(4000, 3200), at(6000, 3200))!;
    expect(long(way)).toBeLessThan(2300);
    expect(world(rooms()).route(at(4000, 3200), at(6000, 3200))).toBeNull();
  });

  it('is ready quickly', () => {
    const d = demoLuxuryHouse(id), m = buildModel(d), t = performance.now(), w = walkWorld(d, m);
    void w.graph;
    expect(performance.now() - t).toBeLessThan(900);
    expect(walkWorld(d, m)).toBe(w);
  });
});

describe('6.1 the walker', () => {
  it('walks with the keys at its speed, faster when it runs, and stops softly', () => {
    const d = rooms(), who = new Walker();
    who.world = world(d);
    who.place({ x: 700, y: 2000, z: 1600 }, 0, 0);
    who.keys.add('f');
    for (let i = 0; i < 60; i++) who.frame(1 / 60);
    expect(who.feet.x - 700).toBeGreaterThan(1100); expect(who.feet.x - 700).toBeLessThan(1400);
    who.keys.clear();
    const x = who.feet.x;
    for (let i = 0; i < 60; i++) who.frame(1 / 60);
    expect(who.feet.x - x).toBeGreaterThan(50); expect(who.feet.x - x).toBeLessThan(400);
    expect(who.frame(1 / 60)).toBe(false);
  });

  it('keeps looking where it looked when a way is stopped, and says when it has arrived', () => {
    const d = rooms((x) => { x.openings.push(newOpening('p', 'mid', 'door', 2000, { width: 900, height: 2100 })); }), w = world(d), who = new Walker();
    let ends = 0;
    who.world = w; who.onEnd = () => ends++;
    who.place({ x: 1000, y: 1000, z: 1600 }, 1, 0);
    who.go([{ way: w.route(who.feet, at(8000, 3000))!, look: [9000, 3000, 1500] }]);
    for (let i = 0; i < 90; i++) who.frame(1 / 60);
    const before = who.pose;
    who.stop();
    expect(who.pose.yaw).toBeCloseTo(before.yaw, 6); expect(who.pose.x).toBeCloseTo(before.x, 6);
    who.go([{ way: w.route(who.feet, at(8000, 3000))!, look: [9000, 3000, 1500] }]);
    for (let i = 0; i < 60 * 20 && who.path; i++) who.frame(1 / 60);
    expect(ends).toBe(1);
    expect(Math.hypot(who.feet.x - 8000, who.feet.y - 3000)).toBeLessThan(120);
    expect(Math.abs(nearAngle(who.pose.yaw, 0))).toBeLessThan(0.05);
  });

  it('flies through walls and lands on the floor below', () => {
    const who = new Walker();
    who.world = world(rooms()); who.fly = true;
    who.place({ x: 3000, y: 2000, z: 1600 }, 0, 0);
    who.keys.add('f'); who.keys.add('u');
    for (let i = 0; i < 150; i++) who.frame(1 / 60);
    expect(who.feet.x).toBeGreaterThan(5500); expect(who.eyes).toBeGreaterThan(3000);
    who.keys.clear(); who.land();
    for (let i = 0; i < 240; i++) who.frame(1 / 60);
    expect(who.feet.z).toBe(0); expect(who.eyes).toBeCloseTo(1600, 0);
  });
});
