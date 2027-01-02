// 6.1: how a view from outside frames what stands there: as near as it can be, with all of it in the free part of the picture.

import * as THREE from 'three';

/** Shares of half the picture that stay free: beside what is shown, above it (the hint) and below it (the time of day). */
const SIDE = 0.05, TOP = 0.12, LOW = 0.2;

/** Where points are for a camera that looks along −dir: across the picture, up it, and towards the camera. */
function look(pts: THREE.Vector3[], c: THREE.Vector3, dir: THREE.Vector3) {
  const right = new THREE.Vector3(0, 0, 1).cross(dir);
  if (right.lengthSq() < 1e-9) right.set(1, 0, 0);
  right.normalize();
  const top = new THREE.Vector3().crossVectors(dir, right).normalize(), q = new THREE.Vector3();
  const all = pts.map((p) => { q.subVectors(p, c); return { x: q.dot(right), y: q.dot(top), near: q.dot(dir) }; });
  /** The point that the camera looks at, moved by x and y in the picture; from a high camera it stays at the height of c. */
  const at = (x: number, y: number) => { const t = c.clone().addScaledVector(right, x).addScaledVector(top, y); return dir.z > 0.2 ? t.addScaledVector(dir, (c.z - t.z) / dir.z) : t; };
  return { all, right, top, at };
}

/** Where the camera stands and what it looks at (dir: the way from there to the camera, one unit long) to have every point in its picture. */
export function standOff(pts: THREE.Vector3[], c: THREE.Vector3, dir: THREE.Vector3, fov: number, aspect: number): { eye: THREE.Vector3; target: THREE.Vector3 } {
  const v = Math.tan(THREE.MathUtils.degToRad(fov / 2)), h = v * aspect * (1 - SIDE), up = v * (1 - TOP), down = v * (1 - LOW), { all, right, top, at } = look(pts, c, dir);
  // A point is in the picture when it is less than hi above its middle, and less than lo below, per mm of its distance.
  const fit = (k: 'x' | 'y', lo: number, hi: number) => {
    const a = Math.max(...all.map((q) => q[k] / hi + q.near)), b = Math.max(...all.map((q) => q.near - q[k] / lo));
    return { least: (a * hi + b * lo) / (hi + lo), mid: (d: number) => (hi * (a - d) + lo * (d - b)) / 2 };
  };
  if (!all.length) return { eye: c.clone().addScaledVector(dir, 1000), target: c.clone() };
  const X = fit('x', h, h), Y = fit('y', down, up), d = Math.max(1000, X.least, Y.least), x = X.mid(d), y = Y.mid(d);
  return { eye: c.clone().addScaledVector(right, x).addScaledVector(top, y).addScaledVector(dir, d), target: at(x, y) };
}

/** The same for a parallel camera: half the height of its picture, and what it looks at. */
export function halfHeight(pts: THREE.Vector3[], c: THREE.Vector3, dir: THREE.Vector3, aspect: number): { half: number; target: THREE.Vector3 } {
  const { all, at } = look(pts, c, dir), up = 1 - TOP, down = 1 - LOW, w = aspect * (1 - SIDE);
  if (!all.length) return { half: 500, target: c.clone() };
  const ends = (k: 'x' | 'y') => [Math.min(...all.map((q) => q[k])), Math.max(...all.map((q) => q[k]))], [x0, x1] = ends('x'), [y0, y1] = ends('y');
  const half = Math.max(500, (x1 - x0) / (2 * w), (y1 - y0) / (up + down));
  return { half, target: at((x0 + x1) / 2, (y1 - up * half + y0 + down * half) / 2) };
}
