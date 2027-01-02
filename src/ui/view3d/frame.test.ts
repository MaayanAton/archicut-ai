import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { halfHeight, standOff } from './frame';

describe('framing what stands on a site', () => {
  const box = [-20000, 20000].flatMap((x) => [-15000, 15000].flatMap((y) => [-500, 6000].map((z) => new THREE.Vector3(x, y, z)))), c = new THREE.Vector3(0, 0, 2000);
  const seen = (cam: THREE.Camera) => { cam.updateMatrixWorld(true); return box.map((p) => p.clone().project(cam)); };
  for (const [name, d] of [['at an angle', [-0.6, -0.7, 0.6]], ['from above', [0, -0.0001, 1]], ['from the south', [0, -1, 0.12]]] as const) for (const aspect of [1.6, 0.5]) {
    it(`${name}, ${aspect > 1 ? 'on a wide screen' : 'on a phone'}: all of it is in the free part of the picture, and close`, () => {
      const dir = new THREE.Vector3(...d).normalize(), p = new THREE.PerspectiveCamera(45, aspect, 10, 1e7), a = standOff(box, c, dir, 45, aspect);
      p.up.set(0, 0, 1);
      p.position.copy(a.eye);
      p.lookAt(a.target);
      const r = halfHeight(box, c, dir, aspect), o = new THREE.OrthographicCamera(-r.half * aspect, r.half * aspect, r.half, -r.half, -1e7, 1e7);
      o.up.set(0, 0, 1);
      o.position.copy(r.target).addScaledVector(dir, 1e5);
      o.lookAt(r.target);
      for (const q of [seen(p), seen(o)]) {
        const x0 = Math.min(...q.map((t) => t.x)), x1 = Math.max(...q.map((t) => t.x)), y0 = Math.min(...q.map((t) => t.y)), y1 = Math.max(...q.map((t) => t.y));
        expect(x0).toBeGreaterThan(-0.951); expect(x1).toBeLessThan(0.951); expect(y1).toBeLessThan(0.881); expect(y0).toBeGreaterThan(-0.801);
        // It fills the free part from side to side, or from the top to the bottom.
        expect(x1 - x0 > 1.89 || y1 - y0 > 1.67).toBe(true);
      }
      // The way the camera looks is the one that was asked for, and what it turns around stays at its height when seen from above.
      expect(p.position.clone().sub(a.target).normalize().dot(dir)).toBeCloseTo(1, 6);
      if (dir.z > 0.2) { expect(a.target.z).toBeCloseTo(c.z, 3); expect(r.target.z).toBeCloseTo(c.z, 3); }
    });
  }
  it('nothing there', () => { const a = standOff([], c, new THREE.Vector3(0, 0, 1), 45, 1.5); expect(a.target).toEqual(c); expect(halfHeight([], c, new THREE.Vector3(0, 0, 1), 1.5).half).toBe(500); });
});
