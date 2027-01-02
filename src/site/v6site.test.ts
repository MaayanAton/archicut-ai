// 6.0 site 3D: basins are cut out of the ground exactly (straight edges, no saw-tooth of whole triangles), and
// swimming pools are dug out too (their water was hidden under the ground before 6.0).
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { v2 } from '../geometry/vec';
import { emptySite } from './migrate';
import { makeElement } from './library';
import { buildSiteModel } from './section';
import { terrainGroup } from './three';
import { insetPolygon, pointInPoly } from './poly';
import { elementOutline } from './outline';

let n = 0;
const id = () => `t${++n}`;
const rect = (x0: number, y0: number, x1: number, y1: number) => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];

function groundTris(kind: string) {
  const lot = makeElement('lot', { type: 'area', pts: rect(0, 0, 40000, 30000), curved: false }, id());
  const basin = makeElement(kind, { type: 'area', pts: [v2(12000, 9000), v2(22000, 8000), v2(26000, 14000), v2(20000, 20000), v2(13000, 18000)], curved: false }, id());
  const d = { ...emptySite(), elements: [lot, basin] };
  const model = buildSiteModel(d);
  const { group } = terrainGroup(d, model);
  const top = group.children.find((o) => o.userData.terrain) as THREE.Mesh;
  const hole = insetPolygon(elementOutline(basin), kind === 'pond' ? 150 : 300);
  return { pos: top.geometry.getAttribute('position'), hole };
}

describe('6.0 basins in the site ground', () => {
  for (const kind of ['pond', 'pool', 'pool-kids']) {
    it(`${kind}: no ground inside the basin, and the ground reaches its edge`, () => {
      const { pos, hole } = groundTris(kind);
      let inside = 0, near = 0;
      for (let i = 0; i < pos.count; i += 3) {
        const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
        if (pointInPoly(v2(cx, cy), hole)) inside++;
      }
      // Every corner of the basin is a vertex of the ground mesh (an exact cut).
      for (const h of hole) {
        let best = Infinity;
        for (let i = 0; i < pos.count; i++) best = Math.min(best, Math.hypot(pos.getX(i) - h.x, pos.getY(i) - h.y));
        if (best < 1) near++;
      }
      expect(inside).toBe(0);
      expect(near).toBe(hole.length);
    });
  }
});
