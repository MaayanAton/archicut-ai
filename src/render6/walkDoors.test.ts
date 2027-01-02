import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { newOpening, newWall } from '../building/factories';
import { emptyBuilding } from '../building/migrate';
import { buildModel } from '../building/model';
import { walkWorld } from '../building/walk';
import { v2 } from '../geometry/vec';
import { Batcher } from './batch';
import { leadsThrough, WalkDoors } from './walkDoors';

function house() {
  const d = emptyBuilding('L0'), c = [v2(0, 0), v2(10000, 0), v2(10000, 4000), v2(0, 4000)];
  c.forEach((q, i) => d.walls.push(newWall(`o${i}`, 'L0', q, c[(i + 1) % 4], { thickness: 200 })));
  d.walls.push(newWall('mid', 'L0', v2(5000, 0), v2(5000, 4000), { thickness: 100 }));
  d.openings.push(newOpening('p', 'mid', 'door-sliding', 2000, { width: 1600, height: 2200 }));
  return d;
}

describe('6.1 doors that open for the walker', () => {
  const at = (x: number, y: number, z = 0) => ({ x, y, z }), d = house(), m = buildModel(d), w = walkWorld(d, m), door = w.doors[0];

  it('knows which door a way leads through', () => {
    expect(leadsThrough(door, at(4000, 2000), at(6000, 2100))).toBe(true);
    expect(leadsThrough(door, at(4000, 2000), at(4800, 2000))).toBe(false);
    expect(leadsThrough(door, at(4000, 200), at(6000, 200))).toBe(false);
    expect(leadsThrough(door, at(4000, 2000, 3000), at(6000, 2000, 3000))).toBe(false);
  });

  it('opens them on the way, shuts them behind, and leaves the project as it is', () => {
    const content = new THREE.Group(), b = new Batcher(content), doors = new WalkDoors(b, content), before = JSON.stringify(d), o = { quality: 'performance' } as never;
    const own = new THREE.Group(); own.userData.id = 'p'; own.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial())); content.add(own);
    const go = (path: ReturnType<typeof at>[], s: number) => { let any = false; for (let i = 0; i < s * 30; i++) any = doors.frame(1 / 30, d, m, w.doors, path, o) || any; return any; };
    // Far away nothing moves.
    expect(go([at(1000, 1000)], 0.5)).toBe(false);
    expect(doors.group.children.length).toBe(0);
    expect(go([at(4200, 2000), at(5600, 2000)], 1.2)).toBe(true);
    const shown = () => doors.group.children.filter((x) => x.visible).length;
    expect(shown()).toBeGreaterThan(0);
    // It stands open: no more frames are needed.
    expect(go([at(4900, 2000), at(5600, 2000)], 0.5)).toBe(false);
    expect(go([at(9000, 2000)], 4)).toBe(true);
    expect(shown()).toBe(0);
    expect(JSON.stringify(d)).toBe(before);
  });
});
