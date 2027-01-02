// The four elevations of a house: a line on each side of it, looking at the house.

import type { BuildingModel } from './model';
import { buildingBox } from './render/plan';
import { elevationLine } from './section';
import type { BldSection, BuildingData } from './types';

export type ElevationDir = 'south' | 'north' | 'east' | 'west';
export interface ElevationPreset { dir: ElevationDir; name: string; sec: Omit<BldSection, 'id'> }

const NAMES: [ElevationDir, string, string][] = [
  ['south', 'חזית דרומית', 'חזית תחתונה'], ['north', 'חזית צפונית', 'חזית עליונה'], ['east', 'חזית מזרחית', 'חזית ימנית'], ['west', 'חזית מערבית', 'חזית שמאלית'],
];

/** Named by the compass when north is up, by the sides of the drawing when it was turned. */
export function elevationPresets(d: BuildingData, model: BuildingModel): ElevationPreset[] {
  const b = buildingBox(d, model);
  if (!Number.isFinite(b.minX)) return [];
  const compass = Math.abs(d.north) < 1e-9, W = b.maxX - b.minX, H = b.maxY - b.minY;
  return NAMES.map(([dir, name, alt]) => {
    const l = elevationLine(b, dir), depth = (dir === 'south' || dir === 'north' ? H : W) + 6000, label = compass ? name : alt;
    return { dir, name: label, sec: { label, mode: 'elevation', a: l.a, b: l.b, side: l.side, depth, showDims: true, showLevels: true, showFurniture: false } };
  });
}

/** 6.1: the elevation that looks at the house from a side (degrees in the plan: -90 = from below, 0 = from the right): one of the project's own, or a new one. */
export function elevationFrom(d: BuildingData, model: BuildingModel, side: number): { own: BldSection | null; made: Omit<BldSection, 'id'> | null } {
  const turn = (((Math.round(side / 90) * 90) % 360) + 360) % 360, dir: ElevationDir = turn === 0 ? 'east' : turn === 90 ? 'north' : turn === 180 ? 'west' : 'south';
  const p = elevationPresets(d, model).find((x) => x.dir === dir);
  if (!p) return { own: null, made: null };
  const looks = (s: Pick<BldSection, 'a' | 'b' | 'side'>) => { const L = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) || 1; return { x: (-(s.b.y - s.a.y) / L) * s.side, y: ((s.b.x - s.a.x) / L) * s.side }; }, want = looks(p.sec);
  return { own: d.sections.find((s) => s.mode === 'elevation' && looks(s).x * want.x + looks(s).y * want.y > 0.99) ?? null, made: p.sec };
}
