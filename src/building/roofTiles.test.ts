import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { richFinish } from '../materials/finish';
import { emptyBuilding } from './migrate';
import { newRoof } from './factories';
import { buildModel } from './model';
import { computeBSection } from './section';
import type { BldSection, BuildingData, Roof } from './types';

const withRoof = (o: Partial<Roof>): BuildingData => {
  const d = emptyBuilding('l'), level = d.levels[0];
  return { ...d, walls: [], roofs: [{ ...newRoof('r', level.id, [v2(0, 0), v2(8000, 0), v2(8000, 5000), v2(0, 5000)], level), form: 'gable', shape: 'gable', slope: 30, overhang: 0, ...o }] };
};
const look = (d: BuildingData, a: [number, number], b: [number, number]) => computeBSection(d, buildModel(d), { id: 's', label: 'A', name: '', a: v2(...a), b: v2(...b), side: 1, depth: 50000, mode: 'elevation', showFurniture: true } as unknown as BldSection)!;

describe('roof tiles in elevations', () => {
  it('a slope that looks at the viewer shows its courses and rows at their real distances', () => {
    const r = look(withRoof({ finish: richFinish('roof-marseille') }), [-1000, -3000], [9000, -3000]), faces = r.beyond.filter((c) => c.tiles);
    expect(faces).toHaveLength(1);
    const { across, up, da, du } = faces[0].tiles!, slope = 2500 / Math.cos(Math.PI / 6);
    expect(up).toHaveLength(Math.round(8000 / 205) - 1);
    expect(across).toHaveLength(Math.round(slope / 345) - 1);
    expect(du).toBeCloseTo(8000 / Math.round(8000 / 205), 3);
    expect(da).toBeCloseTo((slope / Math.round(slope / 345)) * 0.5, 3);
    // Courses are level; rows go straight up; all inside the drawn face.
    const zs = faces[0].poly.map((p) => p.z), ss = faces[0].poly.map((p) => p.s);
    for (const [p, q] of across.flat()) expect(p.z).toBeCloseTo(q.z, 6);
    for (const [p, q] of up.flat()) expect(p.s).toBeCloseTo(q.s, 6);
    for (const p of [...across, ...up].flat(2)) { expect(p.z).toBeGreaterThan(Math.min(...zs) - 1); expect(p.z).toBeLessThan(Math.max(...zs) + 1); expect(p.s).toBeGreaterThan(Math.min(...ss) - 1); expect(p.s).toBeLessThan(Math.max(...ss) + 1); }
  });

  it('nothing on a roof seen from its end, and nothing on a plain roof', () => {
    expect(look(withRoof({ finish: richFinish('roof-marseille') }), [11000, -1000], [11000, 6000]).beyond.some((c) => c.tiles)).toBe(false);
    expect(look(withRoof({}), [-1000, -3000], [9000, -3000]).beyond.some((c) => c.tiles)).toBe(false);
  });

  it('slates show their courses, metal sheets their seams', () => {
    const a = look(withRoof({ finish: richFinish('roof-slate') }), [-1000, -3000], [9000, -3000]).beyond.find((c) => c.tiles)!.tiles!, b = look(withRoof({ finish: richFinish('roof-seam') }), [-1000, -3000], [9000, -3000]).beyond.find((c) => c.tiles)!.tiles!;
    expect(a.up).toHaveLength(0); expect(a.across.length).toBeGreaterThan(8);
    expect(b.across).toHaveLength(0); expect(b.up).toHaveLength(15);
  });
});
