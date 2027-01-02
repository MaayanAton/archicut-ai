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

  it('tells where it is turned to, also when it is held level', () => {
    const target = new THREE.Vector3(6000, 9000, 5200), to = target.clone().sub(new THREE.Vector3(0, 0, 1600)).normalize();
    for (const c of [cam(false), cam(true)]) expect(c.aim().distanceTo(to)).toBeLessThan(1e-9);
    expect(cam(true).getWorldDirection(new THREE.Vector3()).z).toBeCloseTo(0, 6);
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

describe('a picture beside a panel', () => {
  it('has its middle where it is put, and the whole lens with it', () => {
    const W = 1000, H = 500, box = { x: 400, y: 100, w: 480, h: 270 }, fov = 50;
    // The film's own camera, and the view around its frame.
    const own = new LensCamera(fov, box.w / box.h, 1, 1000), all = new LensCamera(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * H / box.h)), W / H, 1, 1000);
    all.seat.x = ((box.x + box.w / 2) / W) * 2 - 1; all.seat.y = 1 - ((box.y + box.h / 2) / H) * 2;
    for (const c of [own, all]) { c.position.set(3, 4, 5); c.lookAt(0, 1, 2); c.upright = true; c.updateProjectionMatrix(); c.updateMatrixWorld(); }
    for (const p of [[0, 1, 2], [1, -1, 0.5], [-2, 2, 2.5]] as const) {
      const a = new THREE.Vector3(...p).project(own), b = new THREE.Vector3(...p).project(all);
      expect(((b.x + 1) / 2) * W).toBeCloseTo(box.x + ((a.x + 1) / 2) * box.w, 6);
      expect(((1 - b.y) / 2) * H).toBeCloseTo(box.y + ((1 - a.y) / 2) * box.h, 6);
    }
    // A part of that view (a picture made in parts) shows the same.
    all.setViewOffset(W, H, 250, 50, 500, 250);
    const q = new THREE.Vector3(1, -1, 0.5), a = q.clone().project(own), b = q.clone().project(all);
    expect(250 + ((b.x + 1) / 2) * 500).toBeCloseTo(box.x + ((a.x + 1) / 2) * box.w, 6);
    expect(50 + ((1 - b.y) / 2) * 250).toBeCloseTo(box.y + ((1 - a.y) / 2) * box.h, 6);
    all.clearViewOffset(); all.seat.x = all.seat.y = 0; all.upright = false; all.updateMatrixWorld(); all.updateProjectionMatrix();
    expect(all.projectionMatrix.elements[8]).toBeCloseTo(0, 12); expect(all.projectionMatrix.elements[9]).toBeCloseTo(0, 12);
  });
});
