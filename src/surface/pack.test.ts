import { describe, expect, it } from 'vitest';
import { Packer } from './pack';

const WT = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];
/** Reads BC7 blocks of mode 6 the way a graphics card does. */
function read7(b: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h * 4), bw = Math.ceil(w / 4);
  for (let i = 0; i < b.length / 16; i++) {
    let v = 0n;
    for (let k = 15; k >= 0; k--) v = (v << 8n) | BigInt(b[i * 16 + k]);
    let at = 0;
    const get = (n: number) => { const r = Number((v >> BigInt(at)) & ((1n << BigInt(n)) - 1n)); at += n; return r; };
    expect(get(7)).toBe(64);
    const e: number[][] = [[], []];
    for (let k = 0; k < 4; k++) { e[0].push(get(7)); e[1].push(get(7)); }
    const p = [get(1), get(1)], ix: number[] = [];
    for (let k = 0; k < 16; k++) ix.push(get(k ? 4 : 3));
    for (let k = 0; k < 16; k++) {
      const x = (i % bw) * 4 + (k & 3), y = Math.floor(i / bw) * 4 + (k >> 2);
      if (x >= w || y >= h) continue;
      for (let c = 0; c < 4; c++) out[(y * w + x) * 4 + c] = ((64 - WT[ix[k]]) * (e[0][c] * 2 + p[0]) + WT[ix[k]] * (e[1][c] * 2 + p[1]) + 32) >> 6;
    }
  }
  return out;
}
function read5(b: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h * 2), bw = Math.ceil(w / 4);
  for (let i = 0; i < b.length / 8; i++) {
    const c = i & 1, block = i >> 1, r0 = b[i * 8], r1 = b[i * 8 + 1];
    let v = 0n;
    for (let k = 7; k >= 2; k--) v = (v << 8n) | BigInt(b[i * 8 + k]);
    for (let k = 0; k < 16; k++) {
      const q = Number((v >> BigInt(3 * k)) & 7n), x = (block % bw) * 4 + (k & 3), y = Math.floor(block / bw) * 4 + (k >> 2);
      const t = r0 > r1 ? [r0, r1, ...[1, 2, 3, 4, 5, 6].map((j) => ((7 - j) * r0 + j * r1) / 7)] : [r0, r1, ...[1, 2, 3, 4].map((j) => ((5 - j) * r0 + j * r1) / 5), 0, 255];
      if (x < w && y < h) out[(y * w + x) * 2 + c] = Math.round(t[q]);
    }
  }
  return out;
}
const rms = (a: Uint8Array, b: Uint8Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s / a.length); };

/** Something like a wood floor: soft tones, fine lines and dark joints. */
function sample(w: number, h: number) {
  const col = new Uint8Array(w * h * 4), slope = new Uint8Array(w * h * 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, j = y % 32 === 0 ? 0.35 : 1, t = (0.75 + 0.15 * Math.sin(y * 0.7 + Math.sin(x * 0.03) * 3) + 0.05 * Math.sin(x * 1.3 + y)) * j;
    col.set([200 * t, 155 * t, 110 * t, 140 + 40 * Math.sin(x * 0.2)], i * 4);
    slope.set([128 + 20 * Math.sin(x * 0.4), y % 32 === 0 ? 230 : 128 + 8 * Math.cos(y * 0.7)], i * 2);
  }
  return { col, slope };
}

describe('6.1 surface pictures for the graphics card', () => {
  it('packs colours, roughness and slopes with hardly any loss', async () => {
    const p = await Packer.create(), w = 128, h = 96, { col, slope } = sample(w, h);
    const L = p.levels(col, slope, w, h, 1, true);
    expect(L.map((l) => [l.w, l.h]).slice(0, 4)).toEqual([[128, 96], [64, 48], [32, 24], [16, 12]]);
    expect(L[L.length - 1]).toMatchObject({ w: 1, h: 1 });
    expect(L[0].col.length).toBe((w * h) / 16 * 16);
    expect(rms(read7(L[0].col, w, h), col)).toBeLessThan(4);
    expect(rms(read5(L[0].slope!, w, h), slope)).toBeLessThan(2.5);
  });
  it('one flat colour stays exactly that colour', async () => {
    const p = await Packer.create();
    for (const c of [[255, 255, 255, 255], [0, 0, 0, 0], [201, 154, 100, 153], [244, 241, 234, 230]]) {
      const a = new Uint8Array(8 * 8 * 4).map((_, i) => c[i & 3]), b = read7(p.levels(a, null, 8, 8, 1, true)[0].col, 8, 8);
      for (let k = 0; k < 4; k++) expect(Math.abs(b[k] - c[k])).toBeLessThanOrEqual(1);
    }
  });
  it('small copies keep the average light, and lost relief becomes roughness', async () => {
    const p = await Packer.create(), w = 64, h = 64, col = new Uint8Array(w * h * 4), slope = new Uint8Array(w * h * 2);
    for (let i = 0; i < w * h; i++) { const on = (i + (i >> 6)) & 1; col.set(on ? [255, 255, 255, 51] : [0, 0, 0, 51], i * 4); slope.set([on ? 168 : 88, 128], i * 2); }
    const L = p.levels(col, slope, w, h, 1, false);
    // Half black, half white is middle grey in light, not in numbers: 188.
    expect(Math.abs(L[1].col[0] - 188)).toBeLessThanOrEqual(1);
    expect(L[1].slope![0]).toBe(128);
    // Slopes of 40/127 up and down: much rougher than the 0.2 of the smooth surface.
    expect(L[1].col[3] / 255).toBeGreaterThan(0.5);
    expect(L[3].col[3]).toBe(L[1].col[3]);
    const flat = p.levels(col, new Uint8Array(w * h * 2).fill(128), w, h, 1, false);
    expect(flat[2].col[3]).toBe(51);
  });
});
