import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { rectAround } from '../site/poly';
import { covers, holds, sightOf, type Tall } from './inTheWay';

const house = new THREE.Box3(new THREE.Vector3(-5000, -4000, 0), new THREE.Vector3(5000, 4000, 7000));
const thing = (x: number, y: number, w: number, d: number, top: number): Tall => ({ hull: rectAround(v2(x, y), w, d, 0), c: v2(x, y), r: Math.hypot(w, d) / 2, top });
const look = (from: [number, number, number], at: [number, number, number] = [0, 0, 3000]) => { const c = new THREE.PerspectiveCamera(45); c.up.set(0, 0, 1); c.position.set(...from); c.lookAt(...at); c.updateMatrixWorld(); return c; };
const flat = (dir: [number, number, number]) => { const c = new THREE.OrthographicCamera(-1e4, 1e4, 1e4, -1e4, -1e5, 1e5); c.up.set(0, 0, 1); c.position.set(-dir[0] * 4e4, -dir[1] * 4e4, -dir[2] * 4e4); c.lookAt(0, 0, 0); c.updateMatrixWorld(); return c; };

describe('6.1 what stands between the camera and the house', () => {
  const across = thing(0, -20000, 9000, 8000, 7000), beside = thing(20000, 0, 9000, 8000, 7000), behind = thing(0, 20000, 9000, 8000, 9000), wall = thing(0, -7000, 16000, 200, 1000), hedge = thing(0, -6000, 16000, 600, 1900);

  it('is the house across the street when one looks from there', () => {
    const s = sightOf(look([0, -35000, 4000]), house, 0)!;
    expect(covers(s, across)).toBe(true); expect(covers(s, beside)).toBe(false); expect(covers(s, behind)).toBe(false);
    // A low wall may cover the foot of the house, a high hedge right before it may not.
    expect(covers(s, wall)).toBe(false); expect(covers(s, hedge)).toBe(true);
  });

  it('is nothing when one looks down from high enough', () => {
    const s = sightOf(look([0, -30000, 40000]), house, 0)!;
    expect([across, beside, behind, wall, hedge].map((t) => covers(s, t))).toEqual([false, false, false, false, false]);
    expect(sightOf(look([0, -100, 40000]), house, 0)).toBeNull();
  });

  it('is the house in which the camera stands', () => {
    const s = sightOf(look([1000, -20000, 5000]), house, 0)!;
    expect(covers(s, across)).toBe(true);
    // From above its roof it does not matter.
    expect(covers(sightOf(look([1000, -20000, 26000]), house, 0)!, across)).toBe(false);
    // (Also when it looks somewhere else, or all around.)
    expect([across, beside].map((t) => holds(t, new THREE.Vector3(1000, -20000, 5000)))).toEqual([true, false]);
    expect(holds(across, new THREE.Vector3(1000, -20000, 7500))).toBe(false); expect(holds(across, new THREE.Vector3(4600, -24100, 2000))).toBe(false);
  });

  it('takes only the part of a long fence that is in the way', () => {
    const side = thing(9000, -10000, 200, 40000, 1800);
    // Seen from the right and high up, the line of sight passes over the fence.
    expect(covers(sightOf(look([30000, 0, 12000]), house, 0)!, side)).toBe(false);
    expect(covers(sightOf(look([30000, 0, 1700]), house, 0)!, side)).toBe(true);
    // From the front it runs beside the view.
    expect(covers(sightOf(look([0, -45000, 1700]), house, 0)!, side)).toBe(false);
  });

  it('works for drawings in parallel, and not when one looks away', () => {
    const s = sightOf(flat([0, 1, 0]), house, 0)!;
    expect(covers(s, across)).toBe(true); expect(covers(s, behind)).toBe(false); expect(covers(s, wall)).toBe(false);
    expect(sightOf(flat([0, 0, -1]), house, 0)).toBeNull();
    expect(covers(sightOf(flat([0, 0.6, -0.8]), house, 0)!, across)).toBe(false);
    expect(sightOf(look([0, -35000, 4000], [0, -60000, 4000]), house, 0)).toBeNull();
    expect(sightOf(look([0, 0, 1600], [0, 5000, 1600]), house, 0)).toBeNull();
    expect(sightOf(look([0, -35000, 4000]), new THREE.Box3(), 0)).toBeNull();
  });
});
