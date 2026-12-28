import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { AROUND_USUAL } from '../building/around61';
import { demoHouse } from '../building/demo';
import { buildModel } from '../building/model';
import { type Outside, outsideOf } from '../building/outside';
import type { AroundSettings } from '../building/types';
import { OutsideView, type OutsideLook } from './outside';
import { AROUND } from './wideShadow';

const look: OutsideLook = { mode: 'balanced', wind: false, key: '' };
let seen: (o: Partial<AroundSettings>) => Outside;
beforeAll(() => {
  let n = 0;
  const d = demoHouse(() => `t${n++}`), m = buildModel(d, 'proposed');
  seen = (o) => outsideOf({ ...d, around: { ...AROUND_USUAL, size: 1, ...o } }, m)!;
});
const meshes = (g: THREE.Object3D) => { const l: THREE.Mesh[] = []; g.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh) l.push(o as THREE.Mesh); }); return l; };
const triangles = (l: THREE.Mesh[]) => l.reduce((s, m) => s + ((m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3) * ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1), 0);

describe('6.1 the surroundings in the 3D view of a house', () => {
  it('are made in short steps, and shown when they are whole', () => {
    const v = new OutsideView(), o = seen({});
    let told = 0, steps = 0;
    v.onTown = () => told++;
    v.set(o, look);
    // The garden is there at once, the neighbours follow.
    expect(meshes(v.group).length).toBeGreaterThan(5); expect(v.now).toBeNull(); expect(v.pending).toBe(true);
    while (v.pending && steps < 5000) { v.work(0); steps++; }
    expect(steps).toBeGreaterThan(o.around!.model.items.length / 4); expect(told).toBe(1);
    const t = v.now!, hull = t.area.hull;
    expect(t.lamps.length).toBeGreaterThan(2); expect(t.cuts.length).toBeGreaterThan(0); expect(t.area.top).toBeGreaterThan(5000);
    expect(Math.max(...hull.map((p) => p.x)) - Math.min(...hull.map((p) => p.x))).toBeGreaterThan(60e3);
    // Everything around the project is on its own layer, so the pointer does not touch it; the garden can be touched.
    const around = meshes(v.group).filter((m) => m.layers.mask === 1 << AROUND), own = meshes(v.group).filter((m) => m.layers.mask === 1);
    expect(around.length + own.length).toBe(meshes(v.group).length); expect(own.length).toBeGreaterThan(5);
    // Few drawing calls for hundreds of things.
    expect(o.around!.model.items.length).toBeGreaterThan(200); expect(around.length).toBeLessThan(170);
    expect(around.some((m) => m.userData.lawn)).toBe(true); expect(around.some((m) => (m as THREE.InstancedMesh).isInstancedMesh)).toBe(true);
    v.dispose(); expect(meshes(v.group).filter((m) => m.layers.mask === 1 << AROUND)).toEqual([]);
  }, 30000);

  it('stay as they are while the house is worked on, and follow a new choice', () => {
    const v = new OutsideView(), o = seen({});
    v.set(o, look); v.finish();
    const first = meshes(v.group);
    v.set(seen({}), look); expect(v.pending).toBe(false); expect(meshes(v.group)).toEqual(first);
    // Another choice: the old neighbours stay in view until the new ones are ready.
    v.set(seen({ kind: 'stone' }), look); expect(v.pending).toBe(true); expect(v.now).not.toBeNull();
    v.finish(); expect(meshes(v.group)[0]).not.toBe(first[0]);
    let told = 0; v.onTown = () => told++;
    v.set(null, look); expect(v.now).toBeNull(); expect(told).toBe(1); v.finish(); expect(meshes(v.group)).toEqual([]);
    v.dispose();
  }, 30000);

  it('are drawn more plainly on the lowest level', () => {
    const of = (mode: OutsideLook['mode']) => { const v = new OutsideView(); v.set(seen({}), { ...look, mode }); v.finish(); const l = meshes(v.group), t = triangles(l); v.dispose(); return t; };
    const low = of('performance'), mid = of('balanced'), high = of('high');
    expect(low).toBeLessThan(mid * 0.8); expect(mid).toBeLessThan(high * 0.9); expect(low).toBeLessThan(260e3);
  }, 60000);
});
