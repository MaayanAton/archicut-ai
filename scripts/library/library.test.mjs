// 6.1: the files of the furniture library: every design has its model and its photo, and the stored models are read whole.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AROUND_LABELS, GARDEN_LABELS } from '../../src/building/around61';
import { STAIR_LOOKS } from '../../src/building/stairTools';
import { DESIGNS, designById } from '../../src/library/designs';
import { readPack } from '../../src/library/pack';

const LIB = path.join(import.meta.dirname, '../../public/library');
const pack = (id) => { const b = fs.readFileSync(path.join(LIB, 'models', `${id}.acm`)); return readPack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };

describe('6.1 the files of the library', () => {
  it('every design has a model and a photo, and nothing is left over', () => {
    for (const x of DESIGNS) {
      expect(fs.statSync(path.join(LIB, 'models', `${x.id}.acm`)).size, x.id).toBeGreaterThan(1000);
      expect(fs.statSync(path.join(LIB, 'thumbs', `${x.id}.webp`)).size, x.id).toBeGreaterThan(300);
    }
    expect(fs.readdirSync(path.join(LIB, 'models')).length).toBe(DESIGNS.length);
    // Besides the designs there are the pictures of the ready-made looks of stairs, neighbourhoods and gardens.
    const cards = [...STAIR_LOOKS.map((l) => `stair-${l.id}`), ...Object.keys(AROUND_LABELS).map((k) => `around-${k}`), ...Object.keys(GARDEN_LABELS).map((k) => `garden-${k}`)];
    for (const c of cards) expect(fs.statSync(path.join(LIB, 'thumbs', `${c}.webp`)).size, c).toBeGreaterThan(300);
    expect(fs.readdirSync(path.join(LIB, 'thumbs')).length).toBe(DESIGNS.length + cards.length);
  });
});

describe('6.1 the stored models', () => {
  it('are read whole: size, triangles of every material in full and in brief, directions, pictures', async () => {
    for (const id of ['sofa-loft', 'chair-shell', 'pend-glass', 'rug-berber', 'plant-ivy', 'bed-metal']) {
      const x = designById(id), p = await pack(id), n = p.pos.length / 3;
      expect(p.id).toBe(id);
      expect(p.size.map(Math.round)).toEqual([x.w, x.d, x.h]);
      expect(p.slots.length, id).toBe(x.slots.length);
      expect(n, id).toBeLessThanOrEqual(65535);
      let far = 0, near = 0;
      for (const s of p.slots) { near += s.a[1]; far += s.b[1]; expect(s.a[1] % 3).toBe(0); expect(s.a[0] + s.a[1], id).toBeLessThanOrEqual(p.index.length); expect(s.b[0] + s.b[1], id).toBeLessThanOrEqual(p.index.length); }
      expect(far, id).toBeLessThanOrEqual(near);
      expect(p.index.every((i) => i < n), id).toBe(true);
      let lo = 1e9, hi = -1e9;
      for (let i = 0; i < n; i++) {
        lo = Math.min(lo, p.pos[i * 3 + 2]); hi = Math.max(hi, p.pos[i * 3 + 2]);
        expect(Math.abs(p.pos[i * 3])).toBeLessThanOrEqual(p.size[0] / 2 + 0.5);
      }
      expect(lo, id).toBeCloseTo(0, 0); expect(hi, id).toBeCloseTo(p.size[2], 0);
      expect(Math.hypot(p.nrm[0], p.nrm[1], p.nrm[2]), id).toBeCloseTo(1, 3);
      expect(p.color && p.color.size > 500, id).toBeTruthy();
    }
  });

  it('something that is not a model is refused', async () => {
    await expect(readPack(new Uint8Array(64).buffer)).rejects.toThrow();
  });
});
