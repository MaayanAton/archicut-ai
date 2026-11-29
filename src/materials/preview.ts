// 4.0: the math of the wall-face preview in the wall designer. The preview draws a face as seen standing in front of
// it (x from the face's left edge, z up from the floor, mm), with the pattern placed exactly as the 3D model places
// it: same repeat size, angle and shift. Kept free of the DOM so it can be tested.

import type { FinishLike } from './finish';

/** A 2D affine transform, as DOMMatrix(a, b, c, d, e, f): X = a·px + c·py + e, Y = b·px + d·py + f. */
export interface Affine { a: number; b: number; c: number; d: number; e: number; f: number }

const rad = (deg: number) => (deg * Math.PI) / 180;

/**
 * Where a face's pattern starts, in face coordinates. A pattern the user moved starts at its shift (ox, oy) from the
 * face's left edge and the floor. Other patterns keep the 3D model's world anchor, seen from this face: a0 is the
 * left edge in the 3D mapping (faceFrame) and zLevel the level's elevation.
 */
export function faceOrigin(f: FinishLike, a0: number, zLevel: number): { x: number; z: number } {
  if (f.ox === undefined && f.oy === undefined) return { x: -a0, z: -zLevel };
  return { x: f.ox ?? 0, z: f.oy ?? 0 };
}

/**
 * Transform from one repeat of a texture image (cw × ch px, covering rw × rh mm) to a preview canvas where
 * X = k·x and Y = k·(H − z). The image is read as the 3D model reads it (its top row is the top of the repeat).
 */
export function patternMatrix(angleDeg: number, rw: number, rh: number, cw: number, ch: number, k: number, H: number, origin: { x: number; z: number }): Affine {
  const ca = Math.cos(rad(angleDeg)), sa = Math.sin(rad(angleDeg));
  const sx = (k * rw) / cw, sy = (k * rh) / ch;
  return { a: sx * ca, b: -sx * sa, c: sy * sa, d: sy * ca, e: k * origin.x, f: k * (H - origin.z) };
}

/** Texture coordinates (in repeats) of a face point, as the 3D model computes them, for checks. */
export function faceUV(angleDeg: number, rw: number, rh: number, origin: { x: number; z: number }, x: number, z: number): [number, number] {
  const ca = Math.cos(rad(angleDeg)), sa = Math.sin(rad(angleDeg));
  const a = x - origin.x, b = z - origin.z;
  return [(a * ca + b * sa) / rw, (-a * sa + b * ca) / rh];
}

/**
 * The shift that puts the centre of one repeat on the point (xc, zc) of a face, so that the pattern is symmetric
 * about that point (equal cuts at both edges of a wall or a zone). Reduced to the nearest repeat and rounded to 1 mm.
 */
export function centredShift(angleDeg: number, rw: number, rh: number, xc: number, zc: number): { ox: number; oy: number } {
  const ca = Math.cos(rad(angleDeg)), sa = Math.sin(rad(angleDeg));
  // Centre of a repeat relative to the pattern's start, in face coordinates.
  const dx = 0.5 * rw * ca - 0.5 * rh * sa, dz = 0.5 * rw * sa + 0.5 * rh * ca;
  let ox = xc - dx, oy = zc - dz;
  // Same pattern, smaller numbers: remove whole repeats along the pattern's own axes.
  const p = (ox * ca + oy * sa) / rw, q = (-ox * sa + oy * ca) / rh;
  const fp = p - Math.floor(p), fq = q - Math.floor(q);
  ox = fp * rw * ca - fq * rh * sa; oy = fp * rw * sa + fq * rh * ca;
  return { ox: Math.round(ox), oy: Math.round(oy) };
}
