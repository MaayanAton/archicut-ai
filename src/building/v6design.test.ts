// 6.0 smart design: styles change only finishes; automatic furnishing places real items that fit the room, keep
// doors and windows free and leave space in front of them; alternatives restore a design.
import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { emptyBuilding } from './migrate';
import { buildModel } from './model';
import { newOpening, newRoom, newWall, newFurniture } from './factories';
import { isKnownFurniture, furn } from './furniture';
import { isKnownMat, matById } from '../materials/catalog';
import { STYLES6, applyStyle, styleMaterialIds, makeAlternative, restoreAlternative, alternativeDiff, slotRole } from './styles6';
import { furnishRoom, checkRoomLayout } from './furnish6';
import { roomUseOf } from './roomUse';
import { demoSeasideHouse } from './demo6';
import type { BuildingData } from './types';

let n = 0;
const id = () => `t${++n}`;

/** A 10 × 6 m flat: living room (6 × 6) and bedroom (4 × 6) with a door between them, windows, an entrance door. */
function flat(): BuildingData {
  const d = emptyBuilding('L1');
  const ext = (a: [number, number], b: [number, number]) => newWall(id(), 'L1', v2(...a), v2(...b), { kind: 'exterior', thickness: 200 });
  const s = ext([0, 0], [10000, 0]), e = ext([10000, 0], [10000, 6000]), nn = ext([10000, 6000], [0, 6000]), w = ext([0, 6000], [0, 0]);
  const mid = newWall(id(), 'L1', v2(6000, 0), v2(6000, 6000), { kind: 'interior', thickness: 100 });
  d.walls.push(s, e, nn, w, mid);
  d.openings.push(newOpening(id(), s.id, 'window', 3000, { width: 1800 }));
  d.openings.push(newOpening(id(), s.id, 'window', 8000, { width: 1200 }));
  d.openings.push(newOpening(id(), w.id, 'door-entry', 4800));
  d.openings.push(newOpening(id(), mid.id, 'door', 5000));
  d.rooms.push(newRoom('living', 'L1', 'סלון', v2(3000, 3000)), newRoom('bed', 'L1', 'חדר שינה', v2(8000, 3000)));
  return d;
}

describe('6.0 styles', () => {
  it('has the 14 styles of the request, each with known materials and library items', () => {
    expect(STYLES6.map((s) => s.label)).toEqual(['מודרני', 'יוקרתי', 'מינימליסטי', 'ים תיכוני', 'כפרי', 'סקנדינבי', 'תעשייתי', 'קלאסי', 'בוהו', 'ג׳פנדי (Japandi)', 'טבעי', 'עיצוב חם', 'גוונים בהירים', 'גוונים כהים']);
    expect(new Set(STYLES6.map((s) => s.id)).size).toBe(14);
    for (const s of STYLES6) {
      for (const m of styleMaterialIds(s)) expect(isKnownMat(m), `${s.id}: ${m}`).toBe(true);
      for (const k of [s.pick.sofa, s.pick.armchair, s.pick.coffee, s.pick.dining, s.pick.chair, s.pick.bed, s.pick.lamp, s.pick.rug, s.curtain.kind, ...s.pick.decor]) expect(isKnownFurniture(k), `${s.id}: ${k}`).toBe(true);
      expect(matById(s.floor.main.mat)!.use).toContain('floor');
      expect(matById(s.curtain.mat)!.cat).toBe('curtain');
    }
  });

  it('guesses room uses from Hebrew names', () => {
    expect(['סלון', 'סלון ומטבח', 'מטבח', 'חדר הורים', 'חדר ילדים', 'חדר רחצה', 'שירותי אורחים', 'מרפסת שמש', 'חדר עבודה', 'מבואת כניסה', 'ממ״ד'].map(roomUseOf))
      .toEqual(['living', 'living', 'kitchen', 'bedroom', 'kids', 'bath', 'wc', 'balcony', 'office', 'hall', 'other']);
  });

  it('classifies item parts: upholstery, bedding, wood, metal, worktops, fronts, curtains; keeps architecture', () => {
    expect(slotRole('sofa-modular', 0, 'boucle')).toBe('uph');
    expect(slotRole('bed-queen', 0, 'linen')).toBe('bedding');
    expect(slotRole('kitchen-straight', 0, 'lacquer-gloss')).toBe('front');
    expect(slotRole('kitchen-straight', 1, 'quartz')).toBe('worktop');
    expect(slotRole('coffee-oval', 0, 'marble-white')).toBe('top');
    expect(slotRole('sideboard', 2, 'brass')).toBe('metal');
    expect(slotRole('curtain-double', 1, 'cu-chiffon-white')).toBe('sheer');
    expect(slotRole('arch-gate', 0, 'stone')).toBe('keep');
    expect(slotRole('pool-rect', 0, 'mosaic')).toBe('keep');
  });

  it('applying a style changes floors, wall sides and item materials, never geometry', () => {
    const d = flat();
    d.furniture.push(newFurniture('sofa', 'L1', 'sofa-modular', v2(3000, 5400), 180));
    const m = buildModel(d);
    const r = applyStyle(d, m, ['living', 'bed'], 'japandi');
    expect(r.rooms).toBe(2);
    expect(r.surfaces).toBeGreaterThanOrEqual(8);
    const out = r.data;
    expect(out.rooms.find((x) => x.id === 'living')!.floor.material).toBe('oak-light');
    // Geometry untouched: walls, openings, rooms' seeds, item positions and sizes.
    expect(out.walls.map((w) => [w.a, w.b, w.thickness, w.height])).toEqual(d.walls.map((w) => [w.a, w.b, w.thickness, w.height]));
    expect(out.openings).toEqual(d.openings);
    const sofa = out.furniture[0];
    expect([sofa.p, sofa.rot, sofa.w, sofa.d, sofa.h]).toEqual([d.furniture[0].p, d.furniture[0].rot, d.furniture[0].w, d.furniture[0].d, d.furniture[0].h]);
    expect(sofa.mats?.[0]).toBe('boucle');
    // The exterior face of the outer walls is not a room surface: it keeps its finish.
    const south = out.walls[0];
    expect(south.right).toEqual(d.walls[0].right);
    // An accent wall: the side behind the sofa gets the slats.
    expect(out.walls.some((w) => [w.left, w.right, ...(w.zones ?? []).map((z) => z.finish)].some((f) => f.material === 'wood-slats'))).toBe(true);
    expect(buildModel(out).warnings).toEqual(buildModel(d).warnings);
  });

  it('a second style replaces the first (no piling up of zones), rustic beams go away with the next style', () => {
    const d = flat();
    const m = buildModel(d);
    const a = applyStyle(d, m, ['living', 'bed'], 'rustic').data;
    expect(a.rooms.find((x) => x.id === 'living')!.ceiling?.beams).toBeGreaterThan(0);
    const b = applyStyle(a, buildModel(a), ['living', 'bed'], 'modern').data;
    expect(b.rooms.find((x) => x.id === 'living')!.ceiling).toBeUndefined();
    const zones = (x: BuildingData) => x.walls.reduce((s, w) => s + (w.zones?.length ?? 0), 0);
    expect(zones(b)).toBe(zones(a));
  });

  it('only the chosen room changes; the other side of a shared wall keeps its finish', () => {
    const d = flat();
    const m = buildModel(d);
    const out = applyStyle(d, m, ['living'], 'dark').data;
    expect(out.rooms.find((x) => x.id === 'bed')!.floor).toEqual(d.rooms.find((x) => x.id === 'bed')!.floor);
    const mid = out.walls[4];
    // The partition at x = 6000 runs north: its left side (west) looks into the living room.
    expect(mid.left.material === 'paint' && mid.left.color === '#4a4f55').toBe(true);
    expect(mid.right).toEqual(d.walls[4].right);
  });
});

describe('6.0 automatic furnishing', () => {
  it('furnishes a living room: sofa, coffee table, TV unit, curtains, lamp; all inside, nothing in the doorway', () => {
    const d = flat();
    const m = buildModel(d);
    const r = furnishRoom(d, m, 'living', undefined, 'modern');
    expect(r.use).toBe('living');
    const kinds = r.added.map((f) => f.kind);
    for (const k of ['sofa-modular', 'coffee-square', 'tv-unit', 'curtain-wave', 'pendant']) expect(kinds).toContain(k);
    expect(r.added.every((f) => f.auto === r.run)).toBe(true);
    const issues = checkRoomLayout(r.data, buildModel(r.data), 'living');
    expect(issues.filter((i) => i.kind !== 'passage')).toEqual([]);
    // Curtains hang over the windows: one per window of the room.
    expect(kinds.filter((k) => k.startsWith('curtain')).length).toBe(1);
  });

  it('furnishes a bedroom: bed with free space beside it, nightstands, wardrobe; the door zone stays free', () => {
    const d = flat();
    const r = furnishRoom(d, buildModel(d), 'bed', undefined, 'scandi');
    const kinds = r.added.map((f) => f.kind);
    expect(kinds.some((k) => k.startsWith('bed-'))).toBe(true);
    expect(kinds.filter((k) => k === 'nightstand').length).toBeGreaterThanOrEqual(1);
    expect(kinds.some((k) => k.startsWith('wardrobe'))).toBe(true);
    const issues = checkRoomLayout(r.data, buildModel(r.data), 'bed');
    expect(issues.filter((i) => i.kind === 'overlap' || i.kind === 'door' || i.kind === 'outside')).toEqual([]);
  });

  it('every style furnishes every room of the flagship house without clashes or blocked doors', () => {
    const base = demoSeasideHouse(id);
    for (const s of STYLES6) {
      let d: BuildingData = { ...base, furniture: [] };
      for (const room of base.rooms) d = furnishRoom(d, buildModel(d), room.id, undefined, s.id).data;
      const m = buildModel(d);
      expect(d.furniture.length, s.id).toBeGreaterThan(30);
      for (const room of base.rooms) {
        const bad = checkRoomLayout(d, m, room.id).filter((i) => i.kind === 'overlap' || i.kind === 'door' || i.kind === 'outside');
        expect(bad, `${s.id} ${room.name}`).toEqual([]);
      }
      expect(d.furniture.every((f) => isKnownFurniture(f.kind))).toBe(true);
    }
  });

  it('furnishing again replaces only its own items; reports what does not fit', () => {
    const d = flat();
    d.furniture.push(newFurniture('mine', 'L1', 'plant-large', v2(5400, 600), 0));
    const a = furnishRoom(d, buildModel(d), 'living', undefined, 'modern');
    const b = furnishRoom(a.data, buildModel(a.data), 'living', undefined, 'boho', true);
    expect(b.data.furniture.some((f) => f.id === 'mine')).toBe(true);
    expect(b.data.furniture.filter((f) => f.auto === a.run)).toEqual([]);
    expect(b.added.length).toBeGreaterThan(5);
    // A tiny room: no space for a bed is reported, not forced.
    const t = emptyBuilding('L1');
    const W = (a: [number, number], bb: [number, number]) => newWall(id(), 'L1', v2(...a), v2(...bb), { kind: 'interior', thickness: 100 });
    t.walls.push(W([0, 0], [1500, 0]), W([1500, 0], [1500, 1500]), W([1500, 1500], [0, 1500]), W([0, 1500], [0, 0]));
    t.rooms.push(newRoom('tiny', 'L1', 'חדר שינה', v2(700, 700)));
    const r = furnishRoom(t, buildModel(t), 'tiny');
    expect(r.added.some((f) => f.kind.startsWith('bed'))).toBe(false);
    expect(r.missing.length).toBeGreaterThan(0);
  });

  it('the layout check finds a clash, an item through a wall and a blocked door', () => {
    const d = flat();
    d.furniture.push(newFurniture('a', 'L1', 'sofa-3', v2(3000, 3000), 0), newFurniture('b', 'L1', 'armchair', v2(3500, 3000), 0));
    d.furniture.push(newFurniture('c', 'L1', 'bookcase', v2(5900, 2000), 90));
    d.furniture.push(newFurniture('e', 'L1', 'dresser', v2(600, 1200), 90));
    const kinds = checkRoomLayout(d, buildModel(d), 'living').map((i) => i.kind);
    expect(kinds).toContain('overlap');
    expect(kinds).toContain('outside');
    expect(kinds).toContain('door');
  });
});

describe('6.0 design alternatives', () => {
  it('saves a design, restores it after a style, and keeps geometry made after it', () => {
    const d = flat();
    d.furniture.push(newFurniture('sofa', 'L1', 'sofa-modular', v2(3000, 5400), 180));
    const alt = makeAlternative(d, 'מקור');
    const styled = applyStyle(d, buildModel(d), ['living', 'bed'], 'classic').data;
    expect(alternativeDiff(styled, alt).rooms).toBe(2);
    // The user moves a wall afterwards: restoring keeps the new position.
    const moved = { ...styled, walls: styled.walls.map((w, i) => (i === 4 ? { ...w, a: v2(6200, 0), b: v2(6200, 6000) } : w)) };
    const back = restoreAlternative(moved, alt);
    expect(back.walls[4].a).toEqual(v2(6200, 0));
    expect(back.rooms.map((r) => r.floor)).toEqual(d.rooms.map((r) => r.floor));
    expect(back.walls.map((w) => [w.left, w.right])).toEqual(d.walls.map((w) => [w.left, w.right]));
    expect(back.furniture).toEqual(d.furniture);
    expect(alternativeDiff(back, alt)).toEqual({ rooms: 0, walls: 0, furniture: 0 });
    expect(furn(back.furniture[0].kind).label).toBe('ספה מודולרית');
  });
});
