import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Programs } from './programs';

/** A renderer that only notes what it was asked to prepare; `done` tells which programs are ready. */
function fake() {
  const props = new Map<THREE.Material, { programs?: Map<string, { isReady(): boolean }> }>();
  const log: string[] = [], done = new Set<string>();
  let target: unknown = null;
  const r = {
    properties: { get: (m: THREE.Material) => props.get(m) ?? {} },
    getRenderTarget: () => target, setRenderTarget: (t: unknown) => { target = t; },
    compile(o: THREE.Object3D) { o.traverse((x) => { const m = (x as THREE.Mesh).material as THREE.Material; log.push(`${m.name}${target ? '' : ' to screen'}`); props.set(m, { programs: new Map([['k', { isReady: () => done.has(m.name) }]]) }); }); },
  };
  return { p: new Programs(r as unknown as THREE.WebGLRenderer), log, done, at: () => target };
}

describe('programs asked for ahead', () => {
  const mat = (name: string) => Object.assign(new THREE.MeshStandardMaterial(), { name });
  const geo = new THREE.BufferGeometry(), cam = new THREE.PerspectiveCamera(), rt = {} as THREE.WebGLRenderTarget;

  it('asks once for each material, and is ready when all of them are', () => {
    const { p, log, done, at } = fake(), a = mat('a'), b = mat('b'), scene = new THREE.Scene();
    scene.add(new THREE.Mesh(geo, a), new THREE.Mesh(geo, a), new THREE.Mesh(geo, b));
    p.ask(scene, scene, cam, rt);
    expect(log).toEqual(['a', 'b']);
    expect(at()).toBe(null);
    expect(p.ready).toBe(false);
    done.add('a');
    expect(p.ready).toBe(false);
    done.add('b');
    expect(p.ready).toBe(true);
    p.ask(scene, scene, cam, rt);
    expect(log.length).toBe(2);
  });

  it('asks for a material once more for rows of the same shape', () => {
    const { p, log } = fake(), a = mat('a'), scene = new THREE.Scene(), row = new THREE.InstancedMesh(geo, a, 3), tinted = new THREE.InstancedMesh(geo, a, 3);
    tinted.setColorAt(0, new THREE.Color());
    scene.add(new THREE.Mesh(geo, a));
    p.ask(scene, scene, cam, rt);
    scene.add(row, new THREE.InstancedMesh(geo, a, 5));
    p.ask(scene, scene, cam, rt);
    expect(log).toEqual(['a', 'a']);
    scene.add(tinted);
    p.ask(scene, scene, cam, rt); p.ask(scene, scene, cam, rt);
    expect(log).toEqual(['a', 'a', 'a']);
  });

  it('asks again for a changed material, for all when the lights changed, and after a reset of the card', () => {
    const { p, log, done } = fake(), a = mat('a'), b = mat('b'), scene = new THREE.Scene();
    done.add('a').add('b');
    scene.add(new THREE.Mesh(geo, a), new THREE.Mesh(geo, b));
    p.ask(scene, scene, cam, null);
    log.length = 0;
    a.needsUpdate = true;
    p.ask(scene, scene, cam, null);
    expect(log).toEqual(['a to screen']);
    p.ask(scene, scene, cam, rt, true);
    expect(log.slice(1)).toEqual(['a', 'b']);
    p.clear();
    p.ask(scene, scene, cam, rt);
    expect(log.slice(3)).toEqual(['a', 'b']);
  });
});
