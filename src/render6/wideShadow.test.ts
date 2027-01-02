import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AROUND, patched, SHADE, WideShadow, type WideArea } from './wideShadow';

const HULL = [{ x: -60e3, y: -40e3 }, { x: 80e3, y: -40e3 }, { x: 90e3, y: 30e3 }, { x: -20e3, y: 70e3 }], area: WideArea = { hull: HULL, top: 12e3 };
const sun = (az: number, alt: number) => { const a = (az * Math.PI) / 180, h = (alt * Math.PI) / 180; return new THREE.Vector3(Math.cos(a) * Math.cos(h), Math.sin(a) * Math.cos(h), Math.sin(h)); };
/** Where a point lies in the map: 0…1 across, up and in depth. */
function seen(w: WideShadow, p: THREE.Vector3) {
  const s = w.light.shadow;
  w.light.updateMatrixWorld(); w.light.target.updateMatrixWorld(); s.updateMatrices(w.light);
  return p.clone().applyMatrix4(s.matrix);
}

describe('6.1 the shadows of a neighbourhood', () => {
  it('changes the light of the shaders in this version of three.js', () => {
    expect(patched).toBe(true);
    const light = THREE.ShaderChunk.lights_fragment_begin;
    expect(light).toContain('directLight.color *= wideShadow();');
    // The second light is left out as a light, and the loop can still be written out by three.js.
    expect(light).toMatch(/#pragma unroll_loop_start\s+for \( int i = 0; i < NUM_DIR_LIGHTS; i \+\+ \) \{\s+#if ! defined\( WIDE_SHADOW \) \|\| \( UNROLLED_LOOP_INDEX != 1 \)/);
    expect(light.split('for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {').length).toBe(2);
    expect(THREE.ShaderChunk.shadowmap_pars_fragment).toContain('float wideShadow()');
  });

  it('fits its map to the whole area, wherever the sun stands', () => {
    const w = new WideShadow();
    w.set(area, true, 2048, 2);
    for (const [az, alt] of [[0, 60], [130, 25], [250, 3], [200, 1.2], [90, 89.9], [315, 45]]) {
      w.aim(sun(az, alt), 0);
      for (const h of HULL) for (const z of [0, 6000, 12e3]) for (const v of seen(w, new THREE.Vector3(h.x, h.y, z)).toArray()) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(1); }
      // Towards the sun is nearer: a roof stands in front of the ground in its shadow.
      const roof = new THREE.Vector3(1000, 2000, 6000), ground = roof.clone().addScaledVector(sun(az, alt), -6000 / sun(az, alt).z);
      const a = seen(w, roof), b = seen(w, ground);
      if (alt > 20) { expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-6); expect(b.z - a.z).toBeGreaterThan(-w.light.shadow.bias * 4); }
    }
  });

  it('is drawn again only when the sun or the neighbourhood changes', () => {
    const w = new WideShadow(), s = w.light.shadow, drawn = () => { const d = s.needsUpdate; s.needsUpdate = false; return d; };
    expect(w.on).toBe(false); expect(s.autoUpdate).toBe(false);
    w.set(area, true, 2048, 2); w.aim(sun(180, 40), 0); expect(w.on).toBe(true); expect(drawn()).toBe(true);
    w.set(area, true, 2048, 2); w.aim(sun(180, 40), 0); expect(drawn()).toBe(false);
    w.aim(sun(181, 40), 0); expect(drawn()).toBe(true);
    w.set({ ...area }, true, 2048, 2); expect(drawn()).toBe(true);
    w.set(area, true, 1024, 2); expect(drawn()).toBe(true); expect(s.mapSize.x).toBe(1024);
    w.set(area, false, 1024, 2); expect(w.on).toBe(false);
    w.set(null, true, 1024, 2); expect(w.on).toBe(false);
    w.dispose();
  });

  it('holds only the neighbours, and the map around the project holds everything else', () => {
    const w = new WideShadow(), near = new THREE.DirectionalLight(), all = new THREE.PerspectiveCamera();
    WideShadow.alone(near); all.layers.enable(AROUND);
    // (three.js takes the layers of the view's camera when a shadow camera has only layer 0.)
    const of = (l: THREE.DirectionalLight) => ((l.shadow.camera.layers.mask & 0xfffffffe) !== 0 ? l.shadow.camera.layers : all.layers);
    // (A thing that a view leaves out still gives its shadow.)
    const house = new THREE.Mesh(), neighbour = new THREE.Mesh(), shade = new THREE.Mesh();
    neighbour.layers.set(AROUND); neighbour.layers.enable(SHADE); shade.layers.set(SHADE);
    expect([house, neighbour, shade].map((m) => m.layers.test(of(near)))).toEqual([true, false, false]);
    expect([house, neighbour, shade].map((m) => m.layers.test(of(w.light)))).toEqual([false, true, true]);
    expect([house, neighbour, shade].map((m) => m.layers.test(all.layers))).toEqual([true, true, false]);
    // The pointer touches the project and not its neighbours.
    const ray = new THREE.Raycaster();
    expect([house, neighbour].map((m) => m.layers.test(ray.layers))).toEqual([true, false]);
  });
});
