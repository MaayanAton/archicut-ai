// The land around a project: the same for the same project, level where the project stands, water where it belongs, and
// nothing that grows in the water, in the project or in front of it.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { mat } from '../../materials/catalog';
import { SHEETS } from '../../surface/sheets';
import { Land, type LandKind } from './land';
import { lawnOf } from './lawn';
import { blades } from './meadow';
import { standing } from './trees';
import { WAVE_SLOPE, WAVE_SQUARE, wavePatch } from './waves';

const R0 = 60, KINDS: LandKind[] = ['open', 'sea', 'beach', 'med', 'mountains', 'forest', 'hills', 'fields', 'rural', 'garden', 'park', 'urban', 'neighborhood', 'desert', 'lake', 'river'];
const land = (kind: LandKind, seed = 7) => new Land({ kind, seed, r0: R0, plateau: 40 });
const around = (r: number, n = 24) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 2 * Math.PI) * r, Math.sin((i / n) * 2 * Math.PI) * r]).flat();

describe('the land around a project', () => {
  it('is the same for the same project, and another one for another number', () => {
    const a = land('hills'), b = land('hills'), c = land('hills', 8);
    expect(a.net(16, 12)).toEqual(b.net(16, 12));
    expect(a.pictures(64, 32)).toEqual(b.pictures(64, 32));
    expect(a.net(16, 12)).not.toEqual(c.net(16, 12));
  });

  it('joins the flat ground of the project without a step, in every landscape', () => {
    for (const k of KINDS) {
      const l = land(k), na = 72, edge = l.net(na, 10).subarray(0, (na + 1) * 3);
      let worst = 0;
      // (In front of water the ground ends at a bank of its own.)
      for (let i = 0; i <= na; i++) if (l.water === null || edge[i * 3] < 0) worst = Math.max(worst, Math.abs(edge[i * 3 + 2]));
      expect(worst, k).toBeLessThan(0.35);
      for (const v of l.net(24, 40)) expect(Number.isFinite(v), k).toBe(true);
    }
  });

  it('has the same height in its net and at a single place', () => {
    for (const k of ['mountains', 'river', 'med'] as LandKind[]) {
      const l = land(k), net = l.net(20, 16), uv = Array.from({ length: net.length / 3 }, (_, i) => [net[i * 3], net[i * 3 + 1]]).flat(), q = l.places(uv);
      let worst = 0;
      for (let i = 0; i < net.length / 3; i++) { const r = Math.hypot(net[i * 3], net[i * 3 + 1]); if (r < 1500 && r > R0 * 1.1) worst = Math.max(worst, Math.abs(q[i * 5] - net[i * 3 + 2]) / (1 + r * 0.01)); }
      expect(worst, k).toBeLessThan(0.6);
    }
  });

  it('has water where the view goes to water, below the project', () => {
    for (const k of KINDS) {
      const l = land(k), wet = ['sea', 'beach', 'lake', 'river'].includes(k);
      if (!wet) continue;
      expect(l.water, k).not.toBeNull();
      expect(l.water!, k).toBeLessThan(0);
      // Straight ahead somewhere under water, straight behind dry land.
      const ahead = l.places(Array.from({ length: 60 }, (_, i) => [45 * 1.09 ** i, 0]).flat()), behind = l.places(Array.from({ length: 40 }, (_, i) => [-70 * 1.05 ** i, 0]).flat());
      expect(Math.min(...Array.from({ length: 60 }, (_, i) => ahead[i * 5])), k).toBeLessThan(l.water!);
      expect(Math.min(...Array.from({ length: 40 }, (_, i) => behind[i * 5])), k).toBeGreaterThan(l.water!);
    }
    expect(land('mountains').water).toBeNull();
    expect(land('garden').water).toBeNull();
  });

  it('gives shares and colours that are shares and colours', () => {
    for (const k of KINDS) {
      const l = land(k), q = l.places([...around(120), ...around(600), ...around(3000)]), c = l.near([...around(5), ...around(40)]);
      for (let i = 0; i < q.length / 5; i++) { expect(Number.isFinite(q[i * 5]), k).toBe(true); expect(q[i * 5 + 1], k).toBeGreaterThanOrEqual(0); for (const m of [2, 3, 4]) { expect(q[i * 5 + m], k).toBeGreaterThanOrEqual(0); expect(q[i * 5 + m], k).toBeLessThanOrEqual(1); } }
      for (const v of c) { expect(v, k).toBeGreaterThan(0); expect(v, k).toBeLessThan(1); }
    }
  });
});

describe('waves', () => {
  it('make a patch with the strength that its slopes are told to have, and that repeats', () => {
    const n = 128, w = wavePatch(n), at = (i: number, j: number, k: number) => w[(((j + n) % n) * n + ((i + n) % n)) * 4 + k];
    let sx = 0, sy = 0, sq = 0, own = 0, cut = 0;
    for (let i = 0; i < n * n; i++) {
      const x = (w[i * 4] / 255 - 0.5) * 2 * WAVE_SLOPE, y = (w[i * 4 + 1] / 255 - 0.5) * 2 * WAVE_SLOPE;
      sx += x; sy += y; sq += x * x + y * y; own += (w[i * 4 + 2] / 255) * WAVE_SQUARE;
      if (w[i * 4] % 255 === 0 || w[i * 4 + 1] % 255 === 0) cut++;
    }
    const N = n * n;
    expect(Math.abs(sx / N)).toBeLessThan(0.02);
    expect(Math.abs(sy / N)).toBeLessThan(0.02);
    expect(sq / N).toBeGreaterThan(0.93);
    expect(sq / N).toBeLessThan(1.05);
    expect(own / N).toBeGreaterThan(0.9);
    expect(cut / N).toBeLessThan(0.01);
    // Steps over the border are no larger than inside.
    let border = 0, inside = 0;
    for (let i = 0; i < n; i++) { border += Math.abs(at(0, i, 3) - at(-1, i, 3)); inside += Math.abs(at(n / 2, i, 3) - at(n / 2 - 1, i, 3)); }
    expect(border).toBeLessThan(inside * 1.8);
  });
});

describe('trees of a landscape', () => {
  const grown = (k: LandKind, seed = 7) => {
    const l = land(k, seed), kinds = ['oak', 'pine'] as const, height = (u: number, v: number) => l.places([u, v])[0];
    const list = standing(l, { heightAt: height }, { woods: [['pine', 1]], lone: [['oak', 2], ['pine', 1]], many: 300, alone: 60, close: 6 }, { r0: R0, density: 1, seed, kinds: [...kinds], edge: () => R0, free: (u, v) => Math.hypot(u, v) > 25 });
    return { l, list };
  };
  it('stand on dry ground beside the project, never in it or in front of it', () => {
    for (const k of ['forest', 'lake', 'garden'] as LandKind[]) {
      const { l, list } = grown(k);
      expect(list.length, k).toBeGreaterThan(20);
      for (const t of list) {
        expect(Math.hypot(t.u, t.v), k).toBeGreaterThan(25);
        if (t.flat) { expect(t.u / t.r, k).toBeLessThanOrEqual(0.12); expect(t.h, k).toBeCloseTo(-0.05, 5); } else if (l.water !== null) expect(t.h, k).toBeGreaterThan(l.water);
        expect(t.size, k).toBeGreaterThan(0.6); expect(t.size, k).toBeLessThan(1.4);
      }
      expect(list.map((t) => t.r), k).toEqual([...list.map((t) => t.r)].sort((a, b) => a - b));
    }
  });
  it('are the same for the same project', () => { expect(grown('forest').list).toEqual(grown('forest').list); });
});

describe('blades of grass', () => {
  it('fill a square evenly, the first ones too', () => {
    const n = 2000, b = blades(n);
    expect(b.position.length).toBe(n * 15);
    for (const many of [40, 400, n]) {
      const quarter = [0, 0, 0, 0];
      for (let i = 0; i < many; i++) { const x = b.root[i * 20], y = b.root[i * 20 + 1]; expect(Math.abs(x)).toBeLessThanOrEqual(0.6); expect(Math.abs(y)).toBeLessThanOrEqual(0.6); quarter[(x > 0 ? 1 : 0) + (y > 0 ? 2 : 0)]++; }
      for (const q of quarter) expect(Math.abs(q / many - 0.25)).toBeLessThan(0.08);
    }
  });
  it('are three triangles near and one far, each of corners of its own blade', () => {
    const n = 50, b = blades(n);
    expect(b.near.length).toBe(n * 9); expect(b.far.length).toBe(n * 3);
    b.near.forEach((v, i) => expect(Math.floor(v / 5)).toBe(Math.floor(i / 9)));
    b.far.forEach((v, i) => expect(Math.floor(v / 5)).toBe(Math.floor(i / 3)));
    // Roots on the ground, tips above, and no blade longer than its length.
    for (let i = 0; i < n; i++) { expect(b.position[i * 15 + 2]).toBe(0); expect(b.position[i * 15 + 14]).toBeGreaterThan(0.6); expect(new THREE.Vector3().fromArray(b.position, i * 15 + 12).length()).toBeLessThanOrEqual(1.02); }
  });
  it('grow on lawns only, in the colour of the lawn', () => {
    expect(lawnOf({ material: 'plaster-white', color: '#ffffff' })).toBeNull();
    const usual = lawnOf({ material: 'grass-natural', color: mat('grass-natural').color })!, dark = lawnOf({ material: 'grass-natural', color: '#20401a' })!;
    expect(usual.color.map((v, i) => v / SHEETS.grass.mean[i])).toEqual([expect.closeTo(1.2, 5), expect.closeTo(1.2, 5), expect.closeTo(1.2, 5)]);
    expect(dark.color[1]).toBeLessThan(usual.color[1]);
    expect(lawnOf({ material: 'grass-synthetic', color: '#4a9a3a' })!.length).toBeLessThan(usual.length);
  });
});
