import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { traceCamera } from '../tracer/input';
import { fovOfLens, LensCamera, lensMm, shiftOf } from './lens';

const cam = (upright: boolean, target = new THREE.Vector3(6000, 9000, 5200)) => {
  const c = new LensCamera(50, 1.6, 30, 4e5);
  c.up.set(0, 0, 1); c.upright = upright;
  c.position.set(0, 0, 1600); c.lookAt(target); c.updateMatrixWorld();
  return c;
};
const at = (c: THREE.Camera, x: number, y: number, z: number) => new THREE.Vector3(x, y, z).project(c);

describe('the camera of the photo mode', () => {
  it('keeps upright lines upright, and the middle of the picture where it was', () => {
    const target = new THREE.Vector3(6000, 9000, 5200), a = cam(false), b = cam(true);
    for (const c of [a, b]) { const m = at(c, target.x, target.y, target.z); expect(Math.abs(m.x) + Math.abs(m.y)).toBeLessThan(1e-9); }
    // The corner of a house, at its foot and at its top.
    const lean = (c: THREE.Camera) => Math.abs(at(c, 4000, 9000, 0).x - at(c, 4000, 9000, 7000).x);
    expect(lean(a)).toBeGreaterThan(0.03);
    expect(lean(b)).toBeLessThan(1e-9);
    // A point and its ray belong together (clicks).
    const p = at(b, 4000, 9000, 7000), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(p.x, p.y), b);
    expect(ray.ray.distanceToPoint(new THREE.Vector3(4000, 9000, 7000))).toBeLessThan(0.01);
  });

  it('a level view and a view from high above are not changed', () => {
    for (const t of [new THREE.Vector3(6000, 9000, 1600), new THREE.Vector3(600, 900, -3000)]) {
      const a = cam(false, t), b = cam(true, t);
      b.matrixWorld.elements.forEach((v, i) => expect(v).toBeCloseTo(a.matrixWorld.elements[i], 6));
      b.projectionMatrix.elements.forEach((v, i) => expect(v).toBeCloseTo(a.projectionMatrix.elements[i], 6));
    }
    expect(shiftOf(0.3)).toBe(0.3);
    expect(shiftOf(-0.9)).toBe(-0);
  });

  it('turning it back gives the plain view again, and a copy is the same', () => {
    const a = cam(false), b = cam(true), c = b.clone();
    expect(c.upright).toBe(true); c.updateMatrixWorld();
    expect(c.projectionMatrix.elements).toEqual(b.projectionMatrix.elements);
    b.upright = false; b.updateMatrixWorld();
    b.projectionMatrix.elements.forEach((v, i) => expect(v).toBeCloseTo(a.projectionMatrix.elements[i], 9));
    b.matrixWorldInverse.elements.forEach((v, i) => expect(v).toBeCloseTo(a.matrixWorldInverse.elements[i], 9));
  });

  it('a picture made in parts shows the same, and so does the light simulation', () => {
    const c = cam(true), w = 1600, h = 1000, whole = at(c, 4000, 9000, 6000);
    const px = ((whole.x + 1) / 2) * w, py = ((1 - whole.y) / 2) * h;
    c.setViewOffset(w, h, 0, 0, 800, 500);
    const part = at(c, 4000, 9000, 6000);
    expect(((part.x + 1) / 2) * 800).toBeCloseTo(px, 3); expect(((1 - part.y) / 2) * 500).toBeCloseTo(py, 3);
    c.clearViewOffset();
    const t = traceCamera(c, w, h), x = whole.x * t.ax + t.bx, y = whole.y * t.ay + t.by;
    const dir = new THREE.Vector3(...t.fwd).addScaledVector(new THREE.Vector3(...t.right), x).addScaledVector(new THREE.Vector3(...t.up), y).normalize(), to = new THREE.Vector3(4000, 9000, 6000 - 1600).normalize();
    expect(dir.distanceTo(to)).toBeLessThan(1e-4);
  });

  it('lenses by their millimetres', () => {
    expect(lensMm(fovOfLens(24, 16 / 9), 16 / 9)).toBeCloseTo(24, 6);
    // 24 mm on a wide picture: 73.7° from side to side; upright the same along the tall side.
    expect(fovOfLens(24, 0.5)).toBeCloseTo(73.74, 1);
    expect(2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(fovOfLens(24, 1.5) / 2)) * 1.5))).toBeCloseTo(73.74, 1);
  });
});
