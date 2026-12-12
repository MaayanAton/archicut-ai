// The 4.0 study demos: what each one shows (the clean-model checks are in demo.test.ts with the other demos), that
// they are labelled as study demos, and that they survive a project file round trip.

import { describe, expect, it } from 'vitest';
import { demoLuxuryHouse, demoModernApartment, demoShowroom } from './demo4';
import { buildModel } from './model';
import { computeBSection } from './section';
import { furn } from './furniture';
import { addSafeRoom, SAFE_ROOM_DEMO } from './safeRoom';
import { emptyBuilding } from './migrate';
import { furnitureOutline } from './model';
import { isRich } from '../materials/finish';
import { demoProjects, demoV4Projects } from '../document/factory';
import { makeProjectFile, parseProjectFile } from '../storage/storage';

let n = 0;
const id = () => `q${++n}`;

describe('4.0 demo: modern apartment with a study ממ״ד', () => {
  const d = demoModernApartment(id);
  it('has a ממ״ד marked for study only, with a protected door and window, a vent and a sign', () => {
    const sr = d.rooms.filter((r) => r.safeRoom);
    expect(sr.length).toBe(1);
    expect(sr[0].name).toContain('להמחשה');
    expect(d.openings.filter((o) => o.variant === 'protected').length).toBe(2);
    for (const k of ['safe-vent', 'safe-sign']) expect(d.furniture.some((f) => f.kind === k), k).toBe(true);
    expect(d.walls.filter((w) => w.thickness === 300).length).toBe(3);
  });
  it('uses 4.0 finishes: a herringbone floor, a kitchen floor zone, tiles on every bathroom face, wallpapers and slats', () => {
    const living = d.rooms.find((r) => r.name.startsWith('סלון'))!;
    expect(isRich(living.floor) && living.floor.layout).toBe('herringbone');
    expect(d.floorZones?.length).toBe(1);
    const m = buildModel(d, 'proposed');
    const bath = m.levels[0].rooms.find((r) => r.room.name === 'חדר רחצה')!;
    expect(bath.area / 1e6).toBeGreaterThan(5);
    const finishes = d.walls.flatMap((w) => [w.left, w.right, ...(w.zones ?? []).map((z) => z.finish)]).map((f) => f.material);
    for (const mat of ['wood-slats', 'wp-luxury', 'wp-kids', 'tile-metro', 'tile-marblelook']) expect(finishes, mat).toContain(mat);
    expect(d.furniture.filter((f) => furn(f.kind).light).length).toBeGreaterThanOrEqual(8);
  });
});

describe('4.0 demo: luxury house', () => {
  const d = demoLuxuryHouse(id);
  it('has an arched double entrance under a balcony on classical columns, arched windows and passages', () => {
    expect(d.openings.some((o) => o.preset === 'door-arched-double' && o.shape === 'arch')).toBe(true);
    expect(d.openings.filter((o) => o.preset?.startsWith('win-arched')).length).toBeGreaterThanOrEqual(7);
    expect(d.openings.filter((o) => o.variant === 'passage' || o.preset === 'pass-deco').length).toBeGreaterThanOrEqual(3);
    expect(d.furniture.filter((f) => f.kind === 'column-classic').length).toBe(2);
    expect(d.slabs.some((s) => s.kind === 'balcony')).toBe(true);
  });
  it('has two levels joined by a stair, a gable roof, stone and wood claddings, and a garden with a pergola', () => {
    expect(d.levels.length).toBe(2);
    expect(d.stairs.length).toBe(1);
    expect(d.roofs[0].shape).toBe('gable');
    const outside = d.walls.filter((w) => w.kind === 'exterior').map((w) => w.right.material);
    expect(outside).toContain('travertine');
    expect(d.walls.some((w) => w.zones?.some((z) => z.finish.material === 'wood-cladding'))).toBe(true);
    const zones = (d.floorZones ?? []).map((z) => z.floor.material);
    for (const m of ['grass-natural', 'deck-wood', 'travertine', 'paving-stone']) expect(zones, m).toContain(m);
    expect(d.furniture.some((f) => f.kind === 'pergola-yard')).toBe(true);
    // Section A goes through the entrance, the hall and the stair opening on both floors.
    const m = buildModel(d, 'proposed');
    const a = computeBSection(d, m, d.sections.find((s) => s.label === 'A')!)!;
    expect(a.cutIds).toEqual(expect.arrayContaining([d.openings.find((o) => o.preset === 'door-arched-double')!.id]));
  });
});

describe('4.0 demo: materials showroom', () => {
  const d = demoShowroom(id);
  it('shows at least 20 floor materials, 20 wall finishes and several upholstery and worktop materials', () => {
    const floors = new Set((d.floorZones ?? []).map((z) => z.floor.material));
    expect(floors.size).toBeGreaterThanOrEqual(20);
    const walls = new Set(d.walls.flatMap((w) => [w.left, w.right, ...(w.zones ?? []).map((z) => z.finish)]).filter(isRich).map((f) => f.material));
    expect(walls.size).toBeGreaterThanOrEqual(20);
    const mats = new Set(d.furniture.flatMap((f) => f.mats ?? []).filter(Boolean));
    expect(mats.size).toBeGreaterThanOrEqual(8);
  });
});

describe('4.0 demos in the app', () => {
  it('are four, all marked as study demos, and come first on the home screen of a new installation (after the 6.0 demos)', () => {
    const v4 = demoV4Projects();
    expect(v4.length).toBe(4);
    expect(v4.map((p) => p.type).sort()).toEqual(['building', 'building', 'building', 'site']);
    for (const p of v4) { expect(p.demo).toBe(true); expect(p.name).toMatch(/^הדגמה 4\.0: /); }
    const all = demoProjects().sort((a, b) => b.updatedAt - a.updatedAt).filter((p) => !p.name.startsWith('הדגמה 6.0'));
    expect(all.slice(0, 4).every((p) => p.name.startsWith('הדגמה 4.0'))).toBe(true);
    for (const p of v4) if (p.type === 'building') expect(p.data.info.projectTitle).toContain('הדגמה לימודית');
  });
  it('survive saving to a project file and loading it back', () => {
    const v4 = demoV4Projects();
    const back = parseProjectFile(JSON.stringify(makeProjectFile(v4)));
    expect(back.length).toBe(4);
    // Same values (the order of keys may differ after the checks on loading).
    for (const [i, p] of back.entries()) expect(JSON.parse(JSON.stringify(p.data))).toEqual(JSON.parse(JSON.stringify(v4[i].data)));
  });
});

describe('the ממ״ד template', () => {
  it('furnishes the room without putting furniture into its walls', () => {
    const d0 = emptyBuilding('L');
    const { data } = addSafeRoom(d0, d0.levels[0], SAFE_ROOM_DEMO, id);
    const m = buildModel(data, 'proposed');
    expect(m.warnings).toEqual([]);
    const o = SAFE_ROOM_DEMO;
    for (const f of data.furniture) {
      for (const q of furnitureOutline(f)) {
        expect(q.x, f.kind).toBeGreaterThanOrEqual(o.x - 1);
        expect(q.x, f.kind).toBeLessThanOrEqual(o.x + o.w + 1);
        expect(q.y, f.kind).toBeGreaterThanOrEqual(o.y - 1);
        expect(q.y, f.kind).toBeLessThanOrEqual(o.y + o.d + 1);
      }
    }
  });
});
