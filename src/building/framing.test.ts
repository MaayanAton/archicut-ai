import { describe, expect, it } from 'vitest';
import '../site/library';
import { judge, leaves, postsAt, type Stage, stageOf, worthOf } from './framing';
import { demoFamilyHouse } from './demo61';
import { pointInPoly } from '../site/poly';
import { type BuildingModel, buildModel } from './model';
import { BUILDING_TEMPLATES } from './templates6';
import type { BuildingData, Opening, Wall } from './types';
import { roomUseOf } from './roomUse';
import { roomViews, type Viewpoint } from './viewpoints';

let k = 0;
const make = (t: string) => BUILDING_TEMPLATES.find((x) => x.id === t)!.make(() => `f${k++}`);

describe('6.1 a picture of a room is judged before it is drawn', () => {
  it('values what a picture of a room is about', () => {
    expect(worthOf('sofa-3', 2200, 950, 800)).toBeGreaterThan(worthOf('armchair', 850, 850, 800));
    expect(worthOf('bed-double', 1600, 2000, 900)).toBeGreaterThan(worthOf('wardrobe', 2000, 600, 2400));
    for (const kind of ['rug', 'curtain-sheer', 'mirror-round', 'wall-art-1']) expect(worthOf(kind, 2000, 1500, 1500)).toBe(0);
  });

  it('a door leaf that stands open is where the plan draws it', () => {
    const w = { id: 'w', a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thickness: 100 } as Wall, o = { id: 'o', wallId: 'w', kind: 'door', pos: 2000, width: 800, height: 2050, sill: 0, hinge: 'start', side: 'L', open: 1 } as unknown as Opening;
    const [leaf] = leaves(o, w);
    // It turns around the jamb at 1600 and reaches 800 into the room on the left.
    expect(Math.min(...leaf.map((p) => p.x))).toBeGreaterThan(1500);
    expect(Math.max(...leaf.map((p) => p.x))).toBeLessThan(1700);
    expect(Math.max(...leaf.map((p) => p.y))).toBeCloseTo(850, -1);
    expect(leaves({ ...o, open: 0 } as Opening, w)).toEqual([]);
  });

  it('likes the sofa with the room behind it better than a blank wall, and than standing right before something', () => {
    const d = make('room-living'), m = buildModel(d), lm = m.levels[0], net = lm.rooms[0].net!, s = stageOf(d, m, lm, net);
    expect(s.total).toBeGreaterThan(1);
    const v = roomViews(d, m, d.rooms[0].id, 1)[0], dir = Math.atan2(v.target[1] - v.pos[1], v.target[0] - v.pos[0]), eye = v.pos[2] - lm.level.elevation;
    const slope = (v.pos[2] - v.target[2]) / Math.hypot(v.target[0] - v.pos[0], v.target[1] - v.pos[1]);
    const good = judge(s, v.pos[0], v.pos[1], eye, dir, slope, 23), sofa = d.furniture.find((f) => /^sofa/.test(f.kind))!;
    // (The chosen place looks into the room, so the other way there is the wall at its back.)
    expect(judge(s, v.pos[0], v.pos[1], eye, dir + Math.PI, slope, 23).score).toBeLessThan(good.score - 0.5);
    const a = (sofa.rot * Math.PI) / 180, by = sofa.d / 2 + 150, x = sofa.p.x + Math.sin(a) * by, y = sofa.p.y - Math.cos(a) * by;
    expect(judge(s, x, y, 1000, Math.atan2(sofa.p.y - y, sofa.p.x - x), 0.1, 23).score).toBeLessThan(good.score);
    // A longer lens from the same place shows less.
    const sum = (q: Float32Array) => q.reduce((n, e) => n + e, 0);
    expect(sum(judge(s, v.pos[0], v.pos[1], eye, dir, slope, 60).seen)).toBeLessThan(sum(good.seen));
  });

  it('the end of a wall at the edge of a picture is in the way, a wall that runs along the edge is not', () => {
    const n = 36, far = Array.from({ length: n }, () => 5000), x = (i: number) => (((i + 0.5) / n) * 2 - 1) * 0.78;
    expect(postsAt(far)).toBe(0);
    // A wall half a metre beside the camera, on the right.
    expect(postsAt(far.map((t, i) => (x(i) > 0 ? Math.min(t, 500 / x(i)) : t)))).toBe(0);
    // The end of a wall close by, over a sixth of the picture; the same far away; and on the left.
    const post = (t0: number, a: number, b: number) => far.map((t, i) => (i >= a && i < b ? t0 : t));
    expect(postsAt(post(900, 30, 36))).toBeCloseTo(6 / 36, 2);
    expect(postsAt(post(900, 0, 6))).toBeCloseTo(6 / 36, 2);
    expect(postsAt(post(2600, 30, 36))).toBe(0);
    expect(postsAt(post(1700, 30, 36))).toBeGreaterThan(0.02);
  });

  it('small rooms are also seen from their doorway, with a wider lens', () => {
    const d = make('apartment'), m = buildModel(d), small = d.rooms.filter((r) => m.levels.some((l) => l.rooms.some((x) => x.room.id === r.id && x.area < 18e6)));
    expect(small.length).toBeGreaterThan(0);
    expect(small.flatMap((r) => roomViews(d, m, r.id, 3, { photo: true })).some((v) => (v.mm ?? 23) < 20)).toBe(true);
    expect(small.flatMap((r) => roomViews(d, m, r.id, 3)).every((v) => (v.mm ?? 23) === 23)).toBe(true);
    // And never where someone who walks could not stand, when that is asked for.
    const no = roomViews(d, m, small[0].id, 2, { fits: () => false });
    expect(no).toEqual([]);
  });

  it('sees nothing through a window that it looks along: only the side of the opening', () => {
    // A wall half a metre beside the camera, with a window of 1.2 m; behind it something to look at.
    const stage = (half: number): Stage => ({
      high: 2700, total: 1, walls: [{ ax: -6000, ay: 350, bx: 6000, by: 350, half, holes: [{ s0: 0.45, s1: 0.55, z0: 800, z1: 2200, out: true, door: false }] }],
      boxes: [{ poly: [{ x: 300, y: 650 }, { x: 1700, y: 650 }, { x: 1700, y: 1000 }, { x: 300, y: 1000 }], z0: 700, z1: 2000, c: { x: 1000, y: 825 }, far: 740, worth: 1, fx: 0, fy: 0, of: 0, here: true }],
    });
    const along = (half: number) => judge(stage(half), -1600, 0, 1450, 0.25, 0.09, 23).seen[0], before = (half: number) => judge(stage(half), 700, -2500, 1450, Math.PI / 2, 0.09, 23).seen[0];
    expect(along(0)).toBeGreaterThan(0.1);
    expect(along(150)).toBeLessThan(0.02);
    expect(before(150)).toBeGreaterThan(before(0) * 0.7);
    expect(before(150)).toBeGreaterThan(0.1);
  });

  const shown = (d: BuildingData, m: BuildingModel, roomId: string, v: Viewpoint) => {
    const lm = m.levels.find((l) => l.rooms.some((r) => r.room.id === roomId))!, s = stageOf(d, m, lm, lm.rooms.find((r) => r.room.id === roomId)!.net!);
    const { seen } = judge(s, v.pos[0], v.pos[1], v.pos[2] - lm.level.elevation, Math.atan2(v.target[1] - v.pos[1], v.target[0] - v.pos[0]), (v.pos[2] - v.target[2]) / 3500, v.mm!);
    return { s, seen, share: s.boxes.reduce((q, b, i) => q + (b.here ? seen[i] : 0), 0) / s.total };
  };

  it('a picture of a small room shows what stands in it: from a corner or with the back to a wall, looking a little lower', () => {
    const all: number[] = [];
    for (const t of BUILDING_TEMPLATES) {
      const d = make(t.id), m = buildModel(d);
      for (const lm of m.levels) for (const r of lm.rooms) {
        if (!r.net || r.area > 12e6 || !/^(bath|bedroom|kids|office)$/.test(roomUseOf(r.room.name)) || !d.furniture.some((f) => f.levelId === lm.level.id && pointInPoly(f.p, r.net!))) continue;
        const v = roomViews(d, m, r.room.id, 1, { photo: true })[0];
        expect(v, `${t.id} ${r.room.name}`).toBeTruthy();
        const { share } = shown(d, m, r.room.id, v);
        expect(share, `${t.id} ${r.room.name}`).toBeGreaterThan(0.25);
        all.push(share);
      }
    }
    expect(all.length).toBeGreaterThan(8);
    expect(all.reduce((a, b) => a + b, 0) / all.length).toBeGreaterThan(0.42);
  }, 30_000);

  it('the picture of a hall with a stair is a picture of the stair', () => {
    const d = demoFamilyHouse(() => `s${k++}`), m = buildModel(d), hall = d.rooms.find((r) => r.name === 'מבואת כניסה ומדרגות')!;
    const v = roomViews(d, m, hall.id, 1, { photo: true })[0], { s, seen } = shown(d, m, hall.id, v), stair = s.boxes.map((b, i) => [b, i] as const).filter(([b]) => b.many);
    expect(stair.length).toBeGreaterThan(10);
    expect(stair.reduce((q, [, i]) => q + seen[i], 0)).toBeGreaterThan(0.8);
  });
});
