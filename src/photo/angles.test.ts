import '../site/library';
import { describe, expect, it } from 'vitest';
import { AROUND_USUAL } from '../building/around61';
import { demoHouse } from '../building/demo';
import { demoModernApartment } from '../building/demo4';
import { demoFamilyHouse } from '../building/demo61';
import { demoSeasideHouse } from '../building/demo6';
import { buildModel } from '../building/model';
import { outsideOf, usualSide } from '../building/outside';
import type { BuildingData } from '../building/types';
import { houseFilm, siteFilm } from '../film/source';
import type { Vec2 } from '../geometry/vec';
import { demoParkData } from '../site/demo';
import { pointInPoly } from '../site/poly';
import { buildSiteModel } from '../site/section';
import { type Angle, type Angles, floorsSeen, houseAngles, siteAngles } from './angles';

let k = 0;
const id = () => `a${k++}`;
const of = (d: BuildingData) => { const m = buildModel(d), out = outsideOf(d, m); return { d, m, a: houseAngles(d, m, houseFilm(d, m, out), out) }; };
const all = (a: Angles) => a.groups.flatMap((g) => g.list);
const look = (x: Angle) => Math.hypot(x.target[0] - x.eye[0], x.target[1] - x.eye[1], x.target[2] - x.eye[2]);
/** In the room, or in its doorway. */
const near = (p: Vec2, room: Vec2[], by: number) => [[0, 0], [by, 0], [-by, 0], [0, by], [0, -by]].some(([x, y]) => pointInPoly({ x: p.x + x, y: p.y + y }, room));
/** What every list of angles must be. */
function sound(a: Angles) {
  const l = all(a);
  expect(l.length).toBeGreaterThan(0);
  expect(new Set(l.map((x) => x.id)).size).toBe(l.length);
  for (const x of l) {
    expect(x.name.trim()).not.toBe('');
    expect([...x.eye, ...x.target, x.mm].every(Number.isFinite)).toBe(true);
    expect(look(x)).toBeGreaterThan(200);
    expect(x.mm).toBeGreaterThanOrEqual(12);
    expect(x.mm).toBeLessThanOrEqual(120);
  }
  expect(a.best.length).toBeGreaterThan(0);
  for (const x of a.best) expect(l.find((y) => y.id === x.id)?.eye).toEqual(x.eye);
}

describe('6.1 angles to take pictures from', () => {
  it('a house: its rooms from inside them, its sides from outside, and from above', () => {
    const { d, m, a } = of(demoSeasideHouse(id));
    sound(a);
    expect(a.groups[0].name).toBe('החדרים');
    for (const x of a.groups[0].list) {
      expect(x.foot).toBe(true);
      expect(m.levels.some((l) => l.rooms.some((r) => r.net && near({ x: x.eye[0], y: x.eye[1] }, r.net, 700)))).toBe(true);
    }
    // Every room of the house is there.
    for (const r of d.rooms) expect(a.groups[0].list.some((x) => x.name.startsWith(r.name)), r.name).toBe(true);
    const ground = d.groundLevel, out = all(a).filter((x) => /^(front|back|left|right)/.test(x.id));
    expect(out.length).toBeGreaterThan(1);
    for (const x of out) { expect(x.eye[2]).toBeGreaterThan(ground + 500); expect(m.levels.some((l) => l.rooms.some((r) => r.net && pointInPoly({ x: x.eye[0], y: x.eye[1] }, r.net)))).toBe(false); }
    expect(all(a).find((x) => x.id === 'bare')?.open).toBe('bare');
    expect(all(a).find((x) => x.id === 'above')?.open).toBeUndefined();
  }, 30000);

  it('a house of two storeys: every storey from straight above, without what lies over it', () => {
    const { d, m, a } = of(demoHouse(id));
    sound(a);
    const tops = all(a).filter((x) => x.id.startsWith('top|'));
    expect(tops.length).toBe(d.levels.filter((l) => d.rooms.some((r) => r.levelId === l.id)).length);
    for (const x of tops) {
      expect(x.open).toBe('bare');
      expect(Math.hypot(x.eye[0] - x.target[0], x.eye[1] - x.target[1])).toBeLessThan(look(x) * 0.05);
      expect(x.upTo === undefined || d.levels.some((l) => l.id === x.upTo)).toBe(true);
    }
    // Without its roof one looks into its rooms from high enough: the walls reach up to the gables.
    const bare = all(a).find((x) => x.id === 'bare')!, sees = floorsSeen(m), flat = Math.hypot(bare.eye[0] - bare.target[0], bare.eye[1] - bare.target[1]);
    expect(sees(bare.eye)).toBeGreaterThan(0.4);
    expect(sees([bare.eye[0] + (bare.eye[0] - bare.target[0]) * 2, bare.eye[1] + (bare.eye[1] - bare.target[1]) * 2, bare.target[2] + flat])).toBeLessThan(0.2);
    // Its small shower room, behind a pane of glass, is not among the first angles.
    expect(a.best.some((x) => x.name.startsWith('מקלחת'))).toBe(false);
    expect(all(a).some((x) => x.name.startsWith('מקלחת'))).toBe(true);
    // (Nothing lies over the topmost one but the roof.)
    expect(tops.some((x) => x.upTo)).toBe(true);
  }, 30000);

  it('a house with a hedge around its garden: from the street at eye level, from behind over the hedge', () => {
    const { d, a } = of(demoFamilyHouse(id)), ground = d.groundLevel, at = (i: string) => all(a).find((x) => x.id.startsWith(i))!;
    expect(at('front').eye[2] - ground).toBe(1600);
    const back = all(a).filter((x) => /מאחור/.test(x.name) && !/מלמעלה/.test(x.name));
    expect(back.length).toBeGreaterThan(1);
    for (const x of back) { expect(x.eye[2] - ground, x.name).toBeGreaterThan(3000); expect(x.eye[2] - ground, x.name).toBeLessThan(5000); }
  }, 30000);

  it('of a flat the rooms come first, and the whole of it without its ceiling', () => {
    const { a } = of(demoModernApartment(id));
    sound(a);
    expect(a.best.filter((x) => x.foot).length).toBeGreaterThan(2);
    expect(a.best[0].foot).toBe(true);
    // (Nothing lies over its ceilings: from above it would be a plate.)
    expect(all(a).some((x) => x.id === 'above')).toBe(false);
    expect(a.best.some((x) => /^(front|back|left|right)/.test(x.id))).toBe(false);
    expect(all(a).find((x) => x.id === 'bare')?.name).toBe('מבט מלמעלה, בלי תקרה');
  }, 30000);

  it('a house with a street and a garden: these too', () => {
    const d = demoHouse(id);
    d.around = { ...AROUND_USUAL, on: true, garden: true, side: usualSide(d, buildModel(d)) };
    const { a } = of(d);
    sound(a);
    expect(a.groups.find((g) => g.name === 'מרפסות, גינה ורחוב')?.list.length).toBeGreaterThan(0);
  }, 30000);

  it('a park; and nothing at all for an empty house', () => {
    sound(siteAngles(siteFilm(buildSiteModel(demoParkData(id)), null)));
    const d = demoHouse(id), bare: BuildingData = { ...d, walls: [], openings: [], rooms: [], furniture: [], stairs: [], roofs: [], columns: [], beams: [], slabs: [] } as unknown as BuildingData;
    const { a } = of(bare);
    expect(all(a)).toEqual([]);
    expect(a.best).toEqual([]);
  }, 30000);
});
