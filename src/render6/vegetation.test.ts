import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { coniferGeometry, crownGeometry, foliageAttrs, seedOf } from './vegetation';

function extent(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position');
  let maxR = 0, minZ = Infinity, maxZ = -Infinity;
  return { p, scan(cx: number, cy: number) { for (let i = 0; i < p.count; i++) { maxR = Math.max(maxR, Math.hypot(p.getX(i) - cx, p.getY(i) - cy)); minZ = Math.min(minZ, p.getZ(i)); maxZ = Math.max(maxZ, p.getZ(i)); } return { maxR, minZ, maxZ }; } };
}

describe('6.0 vegetation keeps the plant sizes', () => {
  const cases = [
    { r: 4500, rz: 3250, clipped: false }, // oak-like
    { r: 700, rz: 4400, clipped: false }, // columnar
    { r: 3000, rz: 900, clipped: false }, // flat umbrella
    { r: 450, rz: 450, clipped: true }, // clipped ball
  ];
  for (const c of cases) {
    it(`crown r=${c.r} rz=${c.rz} stays inside its ellipsoid and fills it`, () => {
      const g = crownGeometry({ cx: 1000, cy: -2000, zc: 5000, r: c.r, rz: c.rz, seed: 7, clipped: c.clipped })!;
      const e = extent(g).scan(1000, -2000);
      expect(e.maxR).toBeLessThanOrEqual(c.r + 0.5);
      expect(e.maxR).toBeGreaterThan(c.r * 0.97);
      expect(e.minZ).toBeGreaterThanOrEqual(5000 - c.rz - 0.5);
      expect(e.maxZ).toBeLessThanOrEqual(5000 + c.rz + 0.5);
      expect(e.maxZ - e.minZ).toBeGreaterThan(c.rz * 1.95);
      expect(g.getAttribute('color').count).toBe(g.getAttribute('position').count);
      expect(g.getAttribute('sway').count).toBe(g.getAttribute('position').count);
    });
  }
  it('conifer stays inside its cone', () => {
    const z0 = 1500, z1 = 9000, r = 2000;
    const g = coniferGeometry(0, 0, z0, z1, r, 3)!;
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i);
      expect(z).toBeGreaterThanOrEqual(z0 - 0.5);
      expect(z).toBeLessThanOrEqual(z1 + 0.5);
      expect(Math.hypot(p.getX(i), p.getY(i))).toBeLessThanOrEqual(r * (1 - (z - z0) / (z1 - z0)) + r * 0.2 + 1);
    }
  });
  it('the same plant gets the same shape every time', () => {
    const a = crownGeometry({ cx: 0, cy: 0, zc: 3000, r: 2000, rz: 1500, seed: seedOf('tree-1') })!;
    const b = crownGeometry({ cx: 0, cy: 0, zc: 3000, r: 2000, rz: 1500, seed: seedOf('tree-1') })!;
    expect(Array.from(a.getAttribute('position').array)).toEqual(Array.from(b.getAttribute('position').array));
  });
  it('plain foliage shapes get the shared attributes', () => {
    const g = foliageAttrs(new THREE.BoxGeometry(1, 1, 1));
    expect(g.getAttribute('color')).toBeTruthy();
    expect(g.getAttribute('sway')).toBeTruthy();
    expect(g.getAttribute('uv')).toBeFalsy();
  });
});
