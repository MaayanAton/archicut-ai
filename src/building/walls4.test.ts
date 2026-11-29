// 4.0 wall design: moving and centring a pattern on a wall face (the 3D model and the face preview agree), applying a
// finish to the walls of the whole house, separate designs per room on one face, and the wallpaper library.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { v2 } from '../geometry/vec';
import { emptyBuilding, cleanFinish } from './migrate';
import { buildModel } from './model';
import { computeBSection } from './section';
import { rectWalls } from './edit';
import { solidGroup } from './three';
import { faceFrame } from './wall4';
import { applyHouseFinish, applyRoomFinish, faceRooms, houseFaces, roomZones } from './design';
import { richWall } from './factories';
import { CATALOG, WP_STYLES, searchMats } from '../materials/catalog';
import { repeatMM } from '../materials/texture';
import { resolveFinish, patternAnchor, type FinishLike } from '../materials/finish';
import { centredShift, faceOrigin, faceUV, patternMatrix } from '../materials/preview';
import type { BuildingData, Finish, Wall } from './types';

let n = 0;
const id = () => `w${++n}`;
const paint = { material: 'paint', color: '#ffffff' };
const base = { height: null, kind: 'exterior' as const, phase: 'new' as const, left: paint, right: { ...paint, color: '#eeeeee' }, core: '#cccccc' };
const frac = (v: number) => v - Math.floor(v);
const near = (a: number, b: number, eps = 1e-6) => Math.abs(frac(a - b + 0.5) - 0.5) < eps;

/** One free wall along x, 4 m long, its left face (y > 0) with this finish. */
function oneWall(left: Finish, elevation = 0): BuildingData {
  const d = emptyBuilding('L0');
  d.levels[0].elevation = elevation;
  d.walls = [{ ...base, id: 'w', levelId: 'L0', a: v2(0, 0), b: v2(4000, 0), thickness: 200, left }];
  return d;
}

/** Texture coordinates of the left face's vertices in the 3D model: [x along the face as seen, z from the floor, u, v]. */
function leftFaceUV(d: BuildingData): number[][] {
  const m = buildModel(d);
  const s = m.solids.find((x) => x.id === 'w')!;
  const out: number[][] = [];
  for (const o of solidGroup(s).children) {
    const g = (o as THREE.Mesh).geometry;
    const uv = g.getAttribute('uv');
    if (!uv) continue;
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i) - 100) < 1e-6) out.push([4000 - pos.getX(i), pos.getZ(i) - d.levels[0].elevation, uv.getX(i), uv.getY(i)]);
  }
  return out;
}

/** A 10 × 6 m house: four outer walls, a partition at x = 5 m and two rooms. */
function house(): BuildingData {
  const d = emptyBuilding('L0');
  d.walls = rectWalls(0, 0, 10000, 6000, 250, 'L0', base, id);
  d.walls.push({ ...base, id: 'part', kind: 'partition', levelId: 'L0', a: v2(5000, 0), b: v2(5000, 6000), thickness: 100 });
  const floor = { material: 'parquet', color: '#c89a64', tileW: 1200, tileH: 180, angle: 0 };
  d.rooms = [
    { id: 'r1', levelId: 'L0', name: 'סלון', mode: 'auto', seed: v2(2500, 3000), pts: [], floor, state: 'all', showArea: true },
    { id: 'r2', levelId: 'L0', name: 'חדר שינה', mode: 'auto', seed: v2(7500, 3000), pts: [], floor, state: 'all', showArea: true },
  ];
  return d;
}

describe('moving a pattern on a wall face', () => {
  it('keeps the 3D look of every finish that was never moved (world anchor, as before)', () => {
    const f = richWall('wp-geo');
    expect(patternAnchor(f, 1234, 3000)).toEqual({ ox: 0, oy: 0 });
    const rep = repeatMM(resolveFinish(f).spec);
    const pts = leftFaceUV(oneWall(f, 3000));
    expect(pts.length).toBeGreaterThan(0);
    // Before 4.0 wall design: u = position along the face's direction (−x on the left face), v = height above 0.
    for (const [x, z, u, v] of pts) { expect(u).toBeCloseTo((x - 4000) / rep.w, 6); expect(v).toBeCloseTo((z + 3000) / rep.h, 6); }
  });

  it('starts a moved pattern at its shift from the face\'s left edge and the floor, also turned and on an upper level', () => {
    for (const [angle, elev] of [[0, 0], [30, 3000], [-90, 2800]]) {
      const f: Finish = { ...richWall('wp-geo'), angle, ox: 150, oy: 420 };
      const rep = repeatMM(resolveFinish(f).spec);
      const pts = leftFaceUV(oneWall(f, elev));
      expect(pts.length).toBeGreaterThan(0);
      for (const [x, z, u, v] of pts) {
        const [eu, ev] = faceUV(angle, rep.w, rep.h, { x: 150, z: 420 }, x, z);
        expect(u).toBeCloseTo(eu, 6); expect(v).toBeCloseTo(ev, 6);
      }
    }
  });

  it('measures a face from its left edge as seen standing in front of it', () => {
    const w = oneWall(paint).walls[0];
    const outline = buildModel(oneWall(paint)).levels[0].walls[0].outline;
    const L = faceFrame(outline, w, 'L'), R = faceFrame(outline, w, 'R');
    expect(L.len).toBeCloseTo(4000, 6); expect(R.len).toBeCloseTo(4000, 6);
    expect(L.xOf(0)).toBeCloseTo(4000, 6); expect(L.xOf(4000)).toBeCloseTo(0, 6);
    expect(R.xOf(0)).toBeCloseTo(0, 6); expect(R.xOf(4000)).toBeCloseTo(4000, 6);
    expect(L.sOf(L.xOf(1234))).toBeCloseTo(1234, 6);
  });

  it('draws the face preview with exactly the texture coordinates of the 3D model', () => {
    const cases: [FinishLike, number, number][] = [[richWall('wp-geo'), 1500, 0], [{ ...richWall('wp-floral'), angle: 30, ox: -80, oy: 1210 }, 900, 3000], [{ ...richWall('tile-metro'), angle: 90, ox: 33 }, -400, 0]];
    for (const [f, a0, zl] of cases) {
      const r = resolveFinish(f), rep = repeatMM(r.spec), o = faceOrigin(f, a0, zl);
      const cw = 256, ch = 192, k = 0.05, H = 2700;
      const m = patternMatrix(r.angle, rep.w, rep.h, cw, ch, k, H, o);
      const M = new THREE.Matrix3().set(m.a, m.c, m.e, m.b, m.d, m.f, 0, 0, 1).invert();
      for (const [x, z] of [[0, 0], [1234, 777], [3999, 2650], [50, 2000]]) {
        const p = new THREE.Vector3(k * x, k * (H - z), 1).applyMatrix3(M);
        // The image's top row is the top of the repeat (as the 3D texture reads it).
        const [u, v] = faceUV(r.angle, rep.w, rep.h, o, x, z);
        expect(near(p.x / cw, u)).toBe(true);
        expect(near(-p.y / ch, v)).toBe(true);
      }
    }
  });

  it('centres one repeat of the pattern on the middle of a face or a zone', () => {
    for (const angle of [0, 15, 90]) {
      const sh = centredShift(angle, 530, 640, 1800, 1350);
      const [u, v] = faceUV(angle, 530, 640, { x: sh.ox, z: sh.oy }, 1800, 1350);
      expect(near(u, 0.5, 0.004)).toBe(true);
      expect(near(v, 0.5, 0.004)).toBe(true);
      expect(Math.hypot(sh.ox, sh.oy)).toBeLessThan(530 + 640);
    }
  });

  it('keeps the shift in saved projects and drops values that are not numbers', () => {
    const fb = { material: 'paint', color: '#ffffff' };
    expect(cleanFinish({ ...richWall('wp-geo'), ox: 120, oy: -40 }, fb)).toMatchObject({ ox: 120, oy: -40 });
    const bad = cleanFinish({ ...richWall('wp-geo'), ox: 'x', oy: null }, fb) as Record<string, unknown>;
    expect('ox' in bad || 'oy' in bad).toBe(false);
  });
});

describe('applying a finish to the walls of the whole house', () => {
  it('changes every face that looks into a room, and never an outer face', () => {
    const d = house(), m = buildModel(d);
    const fin = richWall('paint-satin', '#d9e4dc');
    const plan = houseFaces(d, m, { walls: 'all', levelId: null });
    expect(plan.faces.length).toBe(6);
    expect(plan.rooms).toBe(2);
    expect(plan.faces.every((f) => f.full)).toBe(true);
    const res = applyHouseFinish(d, m, fin, { walls: 'all', levelId: null });
    expect(res.faces).toBe(6);
    expect(res.walls).toBe(5);
    const outer = res.data.walls.filter((w) => w.kind === 'exterior');
    // Each outer wall: one face changed (inside), the other kept (outside).
    for (const w of outer) expect([w.left, w.right].filter((f) => f.color === '#d9e4dc').length).toBe(1);
    const part = res.data.walls.find((w) => w.id === 'part')!;
    expect(part.left.color).toBe('#d9e4dc'); expect(part.right.color).toBe('#d9e4dc');
    expect(res.data.walls.every((w) => !w.zones)).toBe(true);
  });

  it('can be limited to interior walls, skips locked and demolished walls, keeps zones, and leaves the data untouched until applied', () => {
    const d = house();
    const before = JSON.stringify(d);
    const m = buildModel(d);
    expect(houseFaces(d, m, { walls: 'interior', levelId: null }).faces.length).toBe(2);
    expect(JSON.stringify(d)).toBe(before);
    // A wall drawn with the default type (outer wall) but with rooms on both sides is an interior wall too.
    const d2 = house();
    d2.walls[4] = { ...d2.walls[4], kind: 'exterior' };
    expect(houseFaces(d2, buildModel(d2), { walls: 'interior', levelId: null }).faces.length).toBe(2);
    d.walls[0] = { ...d.walls[0], locked: true, zones: [{ id: 'z', side: 'L', s0: null, s1: null, z0: 0, z1: 1200, finish: richWall('tile-metro'), name: 'חיפוי' }] };
    d.walls[1] = { ...d.walls[1], zones: [{ id: 'z2', side: 'R', s0: null, s1: null, z0: 0, z1: 1200, finish: richWall('tile-metro'), name: 'חיפוי' }] };
    d.walls[2] = { ...d.walls[2], phase: 'demolish' };
    const res = applyHouseFinish(d, buildModel(d), richWall('paint-satin', '#d9e4dc'), { walls: 'all', levelId: null });
    expect(res.locked).toBe(1);
    expect(res.data.walls[0]).toEqual(d.walls[0]);
    expect(res.data.walls[1].zones).toEqual(d.walls[1].zones);
    expect(res.data.walls[2]).toEqual(d.walls[2]);
    expect(houseFaces(d, buildModel(d), { walls: 'all', levelId: 'no-such-level' }).faces.length).toBe(0);
  });
});

describe('a separate design for each room on one wall face', () => {
  it('finds the rooms a long face looks into and makes a zone over each room\'s part', () => {
    const d = house(), m = buildModel(d);
    const bottom = d.walls[0] as Wall;
    const side = faceRooms(m, bottom, 'L').length ? 'L' : 'R';
    const rooms = faceRooms(m, bottom, side);
    expect(rooms.map((r) => r.room.name).sort()).toEqual(['חדר שינה', 'סלון']);
    const zs = rooms.flatMap((r) => roomZones(side, r.parts, richWall('wp-floral'), r.room.name));
    expect(zs.length).toBe(2);
    for (const z of zs) { expect(z.s1! - z.s0!).toBeGreaterThan(4000); expect(z.z1).toBeNull(); }
    // The room panel does the same for the room's own part (a shared face gets a zone, not the whole face).
    const res = applyRoomFinish(d, m, d.rooms[0], richWall('wp-floral'), { kind: 'face' });
    expect(res.data.walls[0].zones?.length).toBe(1);
  });
});

describe('wall zones in elevations', () => {
  it('draws a zone (tiles up to 1.20 m) in an elevation, as an area of its colour on top of the face', () => {
    const d = house();
    d.walls[0] = { ...d.walls[0], left: richWall('paint-satin', '#dddddd'), zones: [{ id: 'z', side: 'L', s0: null, s1: null, z0: 0, z1: 1200, finish: richWall('tile-metro', '#123456'), name: 'חיפוי' }] };
    const m = buildModel(d);
    const found = [1, -1].map((side) => {
      const r = computeBSection(d, m, { id: 'e', label: 'E', mode: 'elevation', a: v2(0, 3000), b: v2(10000, 3000), side: side as 1 | -1, depth: 20000, showDims: false, showLevels: false, showFurniture: false })!;
      // The direction that looks at the inside of the south wall shows its inner face colour.
      const zi = r.beyond.findIndex((b) => b.color === '#123456'), wi = r.beyond.findIndex((b) => b.id === d.walls[0].id && b.color === '#dddddd');
      return { zi, wi, z: r.beyond[zi] };
    }).find((x) => x.zi >= 0 && x.wi >= 0)!;
    expect(found).toBeTruthy();
    // Drawn after (over) the face, from the floor to 1.20 m.
    expect(found.zi).toBeGreaterThan(found.wi);
    const zs = found.z.poly.map((q) => q.z);
    expect(Math.min(...zs)).toBeCloseTo(0, 0); expect(Math.max(...zs)).toBeCloseTo(1200, 0);
  });
});

describe('wallpaper library', () => {
  const wps = CATALOG.filter((m) => m.cat === 'wallpaper');
  it('has at least two wallpapers in every style the user asked for, and every wallpaper has a style', () => {
    expect(wps.length).toBeGreaterThanOrEqual(46);
    expect(wps.every((m) => WP_STYLES.some((s) => s.id === m.style))).toBe(true);
    for (const s of WP_STYLES) expect(wps.filter((m) => m.style === s.id).length).toBeGreaterThanOrEqual(2);
  });
  it('finds wallpapers by style name in Hebrew', () => {
    expect(searchMats('טפט דמוי אבן').some((m) => m.id === 'wp-stone')).toBe(true);
    expect(searchMats('מינימליסטי').some((m) => m.id === 'wp-lines')).toBe(true);
    expect(searchMats('ילדים').filter((m) => m.cat === 'wallpaper').length).toBeGreaterThanOrEqual(4);
  });
});
