import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { rectAround } from '../site/poly';
import { covers, holds, inside, shades, sightOf, type Tall } from './inTheWay';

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

  it('keeps its shadow when that reaches the house', () => {
    const plot = [rectAround(v2(0, 0), 20000, 16000, 0)], sun = (az: number, alt: number) => { const a = (az * Math.PI) / 180, b = (alt * Math.PI) / 180; return new THREE.Vector3(Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)); };
    // A house of 7 m whose wall stands 8 m south of the plot, with the sun in the south: 7 / tan(alt) long.
    expect(shades(across, sun(-90, 50), 0, plot)).toBe(false); expect(shades(across, sun(-90, 35), 0, plot)).toBe(true);
    // The sun from the other side, or from the east: it falls beside the plot.
    expect(shades(across, sun(90, 10), 0, plot)).toBe(false); expect(shades(across, sun(0, 10), 0, plot)).toBe(false); expect(shades(across, sun(-90, -3), 0, plot)).toBe(true);
    // A tower does it at every hour of a winter day, and what stands on the plot itself always.
    expect(shades(thing(0, -30000, 15000, 15000, 40000), sun(-90, 35), 0, plot)).toBe(true); expect(shades(thing(9000, 0, 300, 300, 4000), sun(0, 89), 0, plot)).toBe(true);
    // Less than 3 m over the edge of a garden does not count.
    expect(inside(plot[0]).map((p) => [Math.abs(p.x), Math.abs(p.y)])).toEqual(Array(4).fill([7000, 5000])); expect(inside(rectAround(v2(0, 0), 5000, 50000, 30))).toEqual([]);
    expect(shades(across, sun(-90, 35), 0, [inside(plot[0])])).toBe(false); expect(shades(across, sun(-90, 25), 0, [inside(plot[0])])).toBe(true);
    expect(shades(across, sun(-90, 10), 0, [])).toBe(false); expect(shades(beside, sun(0, 20), 0, [rectAround(v2(-50000, 0), 1000, 1000, 0), plot[0]])).toBe(true);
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
