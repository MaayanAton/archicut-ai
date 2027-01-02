// What a user sees first: in the demonstrations and the templates nothing stands in the way of a door, and no wardrobe or
// wall cabinet hides a window (6.1).
import { describe, expect, it } from 'vitest';
import '../site/library';
import { demoApartment, demoHouse, demoRenovation } from './demo';
import { demoLuxuryHouse, demoModernApartment, demoShowroom } from './demo4';
import { demoSeasideHouse } from './demo6';
import { demoFamilyHouse } from './demo61';
import { BUILDING_TEMPLATES } from './templates6';
import { UPPER } from './kitchen61';
import { furnitureOutline, shownEl } from './model';
import type { BuildingData } from './types';

const ids = () => { let n = 0; return () => `i${++n}`; };
const ALL: [string, () => BuildingData][] = [
  ['apartment', () => demoApartment(ids())], ['house', () => demoHouse(ids())], ['renovation', () => demoRenovation(ids())],
  ['modern', () => demoModernApartment(ids())], ['luxury', () => demoLuxuryHouse(ids())], ['showroom', () => demoShowroom(ids())], ['sea', () => demoSeasideHouse(ids())], ['family', () => demoFamilyHouse(ids())],
  ...BUILDING_TEMPLATES.map((t) => [`template ${t.id}`, () => t.make(ids())] as [string, () => BuildingData]),
];

/** Furniture that stands at an opening's wall, in front of it, and is too high for it. */
function inTheWay(d: BuildingData): string[] {
  const out: string[] = [], lights = /curtain|blind|sheer|plant|pendant|lamp|light|led|chandel|^rug/;
  const now = (e: { phase: string }) => e.phase !== 'demolish';
  for (const o of d.openings) {
    const w = d.walls.find((q) => q.id === o.wallId);
    if (!w || !shownEl(d, o) || !now(o) || !now(w)) continue;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, door = o.sill < 100;
    for (const f of d.furniture) {
      if (f.levelId !== w.levelId || !now(f) || lights.test(f.kind) || (f.kind.startsWith('shower') && o.sill >= 1400)) continue;
      const pts = furnitureOutline(f), s = pts.map((p) => (p.x - w.a.x) * ux + (p.y - w.a.y) * uy), q = pts.map((p) => Math.abs(-(p.x - w.a.x) * uy + (p.y - w.a.y) * ux));
      const over = Math.min(Math.max(...s), o.pos + o.width / 2) - Math.max(Math.min(...s), o.pos - o.width / 2);
      if (over < 150 || Math.min(...q) > w.thickness / 2 + 130) continue;
      // (The head of a bed may reach a little over a sill; wall cabinets are counted with their kitchen.)
      const hung = /^kitchen-(straight|l|u)$/.test(f.kind) && f.opt?.upper !== 'none' && o.sill + o.height > UPPER.z0;
      const top = hung ? UPPER.z1 : f.elev + f.h, low = f.elev;
      if (low < o.sill + o.height - 60 && top > (door ? 60 : o.sill + 250)) out.push(`${o.kind} at ${Math.round(w.a.x + ux * o.pos)},${Math.round(w.a.y + uy * o.pos)}: ${f.kind} at ${Math.round(f.p.x)},${Math.round(f.p.y)}`);
    }
  }
  return out;
}

describe('the demonstrations and templates', () => {
  for (const [name, make] of ALL) it(`${name}: doors are free, windows are not hidden`, () => { expect(inTheWay(make())).toEqual([]); });
});
