import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { AROUND_USUAL } from '../building/around61';
import { demoHouse } from '../building/demo';
import { buildModel } from '../building/model';
import { type Outside, outsideOf } from '../building/outside';
import type { AroundSettings } from '../building/types';
import { finalOutside, OutsideView, type OutsideLook } from './outside';
import { AROUND, SHADE } from './wideShadow';

const look: OutsideLook = { mode: 'balanced', wind: false, key: '' };
let seen: (o: Partial<AroundSettings>) => Outside;
beforeAll(() => {
  let n = 0;
  const d = demoHouse(() => `t${n++}`), m = buildModel(d, 'proposed');
  seen = (o) => outsideOf({ ...d, around: { ...AROUND_USUAL, size: 1, ...o } }, m)!;
});
/** What the views see (not what only gives a shadow). */
const meshes = (g: THREE.Object3D) => { const l: THREE.Mesh[] = []; g.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh && o.layers.mask !== 1 << SHADE) l.push(o as THREE.Mesh); }); return l; };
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
    const t = v.now!, hull = v.area!.hull;
    expect(t.lamps.length).toBeGreaterThan(2); expect(t.cuts.length).toBeGreaterThan(0); expect(v.area!.top).toBeGreaterThan(5000);
    expect(Math.max(...hull.map((p) => p.x)) - Math.min(...hull.map((p) => p.x))).toBeGreaterThan(60e3);
    // Everything around the project is on its own layer, so the pointer does not touch it; the garden can be touched.
    const around = meshes(v.group).filter((m) => m.layers.mask & (1 << AROUND)), own = meshes(v.group).filter((m) => m.layers.mask === 1);
    expect(around.length + own.length).toBe(meshes(v.group).length); expect(own.length).toBeGreaterThan(5);
    // Few drawing calls for hundreds of things.
    expect(o.around!.model.items.length).toBeGreaterThan(200); expect(around.length).toBeLessThan(170);
    expect(around.some((m) => m.userData.lawn)).toBe(true); expect(around.some((m) => (m as THREE.InstancedMesh).isInstancedMesh)).toBe(true);
    v.dispose(); expect(meshes(v.group).filter((m) => m.layers.mask & (1 << AROUND))).toEqual([]);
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

  it('step out of the way of a view from outside; only the shadows that reach the project stay', () => {
    const v = new OutsideView(), o = seen({}), c = o.house.c, r = o.house.r;
    v.set(o, look); v.finish();
    const box = new THREE.Box3(new THREE.Vector3(c.x - r * 0.7, c.y - r * 0.7, 0), new THREE.Vector3(c.x + r * 0.7, c.y + r * 0.7, 7000)), cam = new THREE.PerspectiveCamera(45);
    cam.up.set(0, 0, 1);
    const from = (x: number, y: number, z: number) => { cam.position.set(c.x + x, c.y + y, z); cam.lookAt(c.x, c.y, 3000); cam.updateMatrixWorld(); return v.open(cam, box, 0, sun); };
    // First a low sun behind the camera: the shadows of the houses across the street reach the garden.
    const sun = new THREE.Vector3(0, -1, 0.12).normalize(); let told = 0;
    v.onShade = () => told++;
    /** The triangles that are really there: those that are left out have no size. */
    const real = (l: THREE.Mesh[]) => l.reduce((s, m) => {
      const i = m as THREE.InstancedMesh, ix = m.geometry.index;
      if (i.isInstancedMesh) { let n = 0; for (let k = 0; k < i.count; k++) if (i.instanceMatrix.array[k * 16 + 15]) n++; return s + (n * ix!.count) / 3; }
      if (!ix) return s + m.geometry.getAttribute('position').count / 3;
      let n = 0; for (let k = 0; k < ix.count; k += 3) if (ix.getX(k) !== ix.getX(k + 1)) n++;
      return s + n;
    }, 0);
    const all = meshes(v.group), shades: THREE.Mesh[] = []; v.group.traverse((x) => { if (x.layers.mask === 1 << SHADE) shades.push(x as THREE.Mesh); });
    const whole = real(all), shadow = real(shades);
    expect(shades.length).toBeGreaterThan(10); expect(shades.every((m) => m.castShadow && m.userData.viewOnly)).toBe(true);
    // From the street, across the neighbours' gardens.
    expect(from(0, -60000, 2500)).toBe(true); expect(v.left).toBeGreaterThan(2); expect(real(all)).toBeLessThan(whole - 1000);
    const n = v.left, low = real(shades); expect(from(0, -60000, 2500)).toBe(false); expect(v.left).toBe(n);
    // Then the sun of noon: what is not seen has no shadow either. And from behind the house: nothing of them is lost.
    sun.set(0, -0.5, 1).normalize(); told = 0; expect(from(0, -60000, 2500)).toBe(true); expect(told).toBe(1); expect(v.left).toBe(n); expect(real(shades)).toBeLessThan(low - 1000); expect(low).toBeGreaterThan(real(all) - whole + shadow);
    // From above, and for a walk or a photo, everything is there again.
    from(0, -30000, 60000); expect(v.left).toBe(0); expect(real(all)).toBe(whole); expect(real(shades)).toBe(shadow);
    from(60000, 0, 2500); expect(v.left).toBeGreaterThan(0); expect(v.open(null, box, 0, sun)).toBe(true); expect(real(all)).toBe(whole); expect(real(shades)).toBe(shadow);
    v.dispose();
  }, 30000);

  it('come into a professional render as fine as the camera sees them; what the view leaves out stays as a shadow on the project', async () => {
    const o = seen({}), c = o.house.c, r = o.house.r, box = new THREE.Box3(new THREE.Vector3(c.x - r * 0.7, c.y - r * 0.7, 0), new THREE.Vector3(c.x + r * 0.7, c.y + r * 0.7, 7000)), cam = new THREE.PerspectiveCamera(45);
    const from = async (at: [number, number, number], to: [number, number, number], all = false, hide = true, alt = 0.06) => {
      cam.up.set(0, 0, 1); cam.position.set(c.x + at[0], c.y + at[1], at[2]); cam.lookAt(c.x + to[0], c.y + to[1], to[2]); cam.updateMatrixWorld();
      const l: THREE.Mesh[] = [];
      for (const g of await finalOutside(o, cam, { all, hide, house: box, ground: 0, sun: new THREE.Vector3(0, -1, alt).normalize() })) g.traverse((x) => { if ((x as THREE.Mesh).isMesh) l.push(x as THREE.Mesh); });
      const named = (m: THREE.Object3D): THREE.Object3D | null => (m.userData.id ? m : m.parent && named(m.parent)), past = l.filter((m) => named(m)?.userData.unseen);
      return { all: triangles(l), past: triangles(past), garden: past.some((m) => !/^(past |~)/.test(named(m)!.userData.id as string)) };
    };
    const street = await from([0, -60000, 2500], [0, 0, 3000]), open = await from([0, -60000, 2500], [0, 0, 3000], false, false), round = await from([0, -60000, 2500], [0, 0, 3000], true), high = await from([0, -90000, 250000], [0, 0, 0]);
    // The same things in all of them; only the camera looks past some.
    expect(street.past).toBeGreaterThan(5000); expect(street.garden).toBe(false); expect(Math.abs(street.all - open.all)).toBeLessThan(open.all * 0.02); expect(open.past).toBe(0); expect(round.past).toBeLessThan(street.past);
    // At noon no shadow of them reaches the plot, and they are not there at all.
    const noon = await from([0, -60000, 2500], [0, 0, 3000], false, true, 3);
    expect(noon.past).toBeLessThan(street.past * 0.2); expect(noon.all).toBeLessThan(street.all - street.past * 0.8);
    // From far away the plain shapes do.
    expect(high.past).toBe(0); expect(high.all).toBeLessThan(street.all * 0.8);
  }, 60000);

  it('wait until the graphics card is ready, and are made again after it was reset', () => {
    const v = new OutsideView(); let ready = false, asked = 0;
    v.ahead = (g) => { asked++; expect(meshes(g).length).toBeGreaterThan(20); return ready; };
    v.set(seen({}), look); expect(v.area).not.toBeNull(); expect(v.yard!.max.z).toBeGreaterThan(1000);
    for (let i = 0; i < 4000 && asked < 3; i++) v.work(50);
    expect(asked).toBe(3); expect(v.pending).toBe(true); expect(v.now).toBeNull();
    ready = true; v.work(5); expect(v.now).not.toBeNull(); expect(v.pending).toBe(false);
    const first = meshes(v.group).filter((m) => m.layers.mask & (1 << AROUND));
    v.restored(); expect(v.now).toBeNull(); v.finish(); expect(v.now).not.toBeNull();
    expect(meshes(v.group).filter((m) => m.layers.mask & (1 << AROUND)).length).toBe(first.length);
    v.dispose();
  }, 30000);

  it('are drawn more plainly on the lowest level', () => {
    const of = (mode: OutsideLook['mode']) => { const v = new OutsideView(); v.set(seen({}), { ...look, mode }); v.finish(); const l = meshes(v.group), t = triangles(l); v.dispose(); return t; };
    const low = of('performance'), mid = of('balanced'), high = of('high');
    expect(low).toBeLessThan(mid * 0.8); expect(mid).toBeLessThan(high * 0.9); expect(low).toBeLessThan(260e3);
  }, 60000);
});
