import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { v2 } from '../../geometry/vec';
import { rectWalls } from '../../building/edit';
import { newOpening, newWall } from '../../building/factories';
import { emptyBuilding } from '../../building/migrate';
import { buildModel } from '../../building/model';
import { snap3, spanSizes } from './ruler3d';

/** The south wall of a 10 × 6 m house with a window (x 4–5.2 m, z 0.9–2.1 m), seen from the south at 1 px per 10 mm. */
const wall = () => {
  let n = 0;
  const outer = rectWalls(0, 0, 10000, 6000, 200, 'L', newWall('x', 'L', v2(0, 0), v2(1, 0), { kind: 'exterior' }), () => `w${n++}`, true);
  const m = buildModel({ ...emptyBuilding('L'), walls: outer, openings: [newOpening('o', outer[0].id, 'window', 4500, { width: 1200, height: 1200, sill: 900 })] });
  return m.solids.find((s) => s.id === outer[0].id)!;
};
const at = (x: number, z: number, tol = 12) => {
  const s = wall(), ray = new THREE.Ray(new THREE.Vector3(x, -9000, z), new THREE.Vector3(0, 1, 0)), screen = (p: THREE.Vector3) => ({ x: p.x / 10, y: -p.z / 10 });
  return snap3(s.view ?? s.prims, new THREE.Vector3(x, 0, z), ray, { x: x / 10, y: -z / 10 }, screen, (p) => Math.abs(p.y) < 1, tol);
};
const r = (p: THREE.Vector3) => p.toArray().map(Math.round);

describe('measuring in 3D', () => {
  it('snaps to the corners of the wall and of its window, and to its edges', () => {
    expect([at(60, 2650).at, r(at(60, 2650).p)]).toEqual(['corner', [0, 0, 2700]]);
    expect([at(4030, 940).at, r(at(4030, 940).p)]).toEqual(['corner', [4000, 0, 900]]);
    expect([at(2000, 2660).at, r(at(2000, 2660).p)]).toEqual(['edge', [2000, 0, 2700]]);
    expect([at(5170, 1500).at, r(at(5170, 1500).p)]).toEqual(['edge', [5200, 0, 1500]]);
  });
  it('does not snap to the seams between the pieces of a wall', () => {
    // Above and below the window's sides the wall goes on: a flat face.
    expect(at(4010, 2400).at).toBe('face');
    expect(at(5200, 400).at).toBe('face');
    expect(at(4000, 2690).at).toBe('edge');
  });
  it('gives the length, the horizontal distance and the height', () => {
    expect(spanSizes({ a: new THREE.Vector3(0, 0, 0), b: new THREE.Vector3(3000, 0, 4000) })).toEqual({ length: 5000, flat: 3000, rise: 4000 });
  });
});
