// 6.1: the bed linen of the library: the file is read whole and lies on every mattress.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { readLinen, SIM } from '../../src/library/cloth';
import { bedding } from '../../src/render6/models/bedding';
import { MATTRESS } from '../../src/building/beds61';

const b = fs.readFileSync(path.join(import.meta.dirname, '../../public/library/cloth/bed.clo'));
const linen = await readLinen(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
const range = (p, k, step = 3) => { let a = Infinity, c = -Infinity; for (let i = k; i < p.length; i += step) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); } return [a, c]; };

describe('6.1 bed linen', () => {
  it('is small and has a pillow and two duvets of two layers', () => {
    expect(b.length).toBeLessThan(80_000);
    for (const id of ['pillow', 'duvet', 'single']) {
      expect(linen[id].length, id).toBe(2);
      for (const s of linen[id]) { expect(s.p.length).toBe(s.n[0] * s.n[1] * 3); expect(s.p.every(Number.isFinite)).toBe(true); }
    }
    const [x0, x1] = range(linen.pillow[0].p, 0); expect(x1 - x0).toBeGreaterThan(650); expect(x1 - x0).toBeLessThan(800);
    expect(range(linen.duvet[0].p, 0)[1]).toBeGreaterThan(SIM.duvet.half);
  });
  it('covers each mattress, stays above it, and is tucked in where there is a board', () => {
    for (const [id, list] of Object.entries(MATTRESS)) for (const m of list) for (const far of [0, 1, 2]) {
      const all = bedding(linen, m, { throw: true, far, seed: 3 }), d = all.find((q) => q.role === 'duvet').g.getAttribute('position').array;
      expect(all.every((q) => q.g.getAttribute('position').array.every(Number.isFinite)), id).toBe(true);
      const [x0, x1] = range(d, 0), [y0] = range(d, 1), [z0, z1] = range(d, 2);
      expect(x0, id).toBeLessThan(m.x0); expect(x1, id).toBeGreaterThan(m.x1); expect(z1).toBeGreaterThan(m.top); expect(z1).toBeLessThan(m.top + 170);
      expect(z0, id).toBeGreaterThan(m.top - Math.max(m.side, m.foot) * 1.7 - 30);
      if (m.tuck || m.rails) expect(m.y0 - y0, id).toBeLessThan(25);
      if (m.rails) { expect(m.x0 - x0, id).toBeLessThan(25); expect(all.filter((q) => q.role === 'pillow').length).toBe(2); }
      // The middle of the bed is covered, never below the mattress.
      let low = Infinity; for (let i = 0; i < d.length; i += 3) if (d[i] > m.x0 + 60 && d[i] < m.x1 - 60 && d[i + 1] > m.y0 + 60) low = Math.min(low, d[i + 2]);
      expect(low, `${id} ${far}`).toBeGreaterThan(m.top - 2);
      for (const q of all) if (q.role === 'pillow' || q.role === 'accent') expect(range(q.g.getAttribute('position').array, 1)[1], id).toBeLessThan(m.y1 + 140);
    }
  });
  it('where the cover is turned back, its layers lie on each other and never cut through', () => {
    const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, 0, -1), at = new THREE.Vector3();
    for (const [id, list] of Object.entries(MATTRESS)) for (const m of list.slice(0, 1)) for (const far of [0, 1, 2]) {
      const mesh = (role, q) => new THREE.Mesh(q.find((c) => c.role === role).g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), all = bedding(linen, m, { throw: false, far, seed: 3 }), top = mesh('duvet', all), flap = mesh('flap', all);
      const [y0, y1] = range(flap.geometry.getAttribute('position').array, 1); let seen = 0, through = 0;
      for (let x = m.x0 + 40; x < m.x1 - 40; x += 37) for (let y = y0 + 8; y < y1 - 20; y += 23) {
        ray.set(at.set(x, y, m.top + 800), down);
        const f = ray.intersectObject(flap)[0], t = ray.intersectObject(top)[0];
        if (f && t) { seen++; if (t.point.z > f.point.z) through++; }
      }
      expect(seen, id).toBeGreaterThan(60); expect(through / seen, `${id} ${far}`).toBeLessThan(0.01);
    }
  });
});
