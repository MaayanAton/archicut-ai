// The light simulation checked against cases with a known answer: brightness of a white room, sun on a floor, a lamp's
// fall-off with distance, glass, windows, shared objects and the search tree itself.
import { describe, expect, it } from 'vitest';
import { CHANNELS, MAT, PROBE, TraceCore, octNormal, rgb9e5, type TraceCamera, type TraceInst, type TraceLamp, type TraceMat, type TracePortal, type TraceScene } from './core';
import { block, box, floor, look, quad, sceneOf, type P3, type Tri } from './testing';
import { Packer } from '../surface/pack';

async function shoot(s: TraceScene, cam: TraceCamera, spp = 64, depth = 8) {
  const c = await TraceCore.create(s);
  c.camera(cam); c.options(1e9, depth, 1);
  const o = c.tile(0, 0, cam.w, cam.h, 0, spp), n = cam.w * cam.h * spp;
  const mean = new Array<number>(CHANNELS).fill(0);
  o.forEach((v, i) => { mean[i % CHANNELS] += v / n; });
  return { l: mean.slice(0, 3), albedo: mean.slice(3, 6), normal: mean.slice(6, 9), back: mean.slice(9, 12), core: c };
}
describe('light simulation', () => {
  it('finds the same surfaces as a plain search over all triangles', async () => {
    let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const tris: Tri[] = [];
    for (let i = 0; i < 1500; i++) { const c: P3 = [r() * 4000, r() * 4000, r() * 4000], q = (): P3 => [c[0] + r() * 500 - 250, c[1] + r() * 500 - 250, c[2] + r() * 500 - 250]; tris.push({ a: q(), b: q(), c: q(), m: 0 }); }
    const c = await TraceCore.create(sceneOf(tris));
    let bad = 0, hits = 0;
    for (let k = 0; k < 400; k++) {
      const o: P3 = [r() * 4000, r() * 4000, r() * 4000], e: P3 = [r() - 0.5, r() - 0.5, r() - 0.5], l = Math.hypot(...e), d: P3 = [e[0] / l, e[1] / l, e[2] / l];
      let best = Infinity;
      for (const t of tris) {
        const e1 = [t.b[0] - t.a[0], t.b[1] - t.a[1], t.b[2] - t.a[2]], e2 = [t.c[0] - t.a[0], t.c[1] - t.a[1], t.c[2] - t.a[2]];
        const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
        const tv = [o[0] - t.a[0], o[1] - t.a[1], o[2] - t.a[2]], u = (tv[0] * p[0] + tv[1] * p[1] + tv[2] * p[2]) / det;
        const q = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2], tv[0] * e1[1] - tv[1] * e1[0]], v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
        const tt = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
        if (u >= 0 && v >= 0 && u + v <= 1 && tt > 0 && tt < best) best = tt;
      }
      const got = c.probe(o, d);
      if (best === Infinity ? got !== -1 : Math.abs(got - best) > 0.5) bad++;
      if (best !== Infinity) hits++;
    }
    expect(hits).toBeGreaterThan(200);
    expect(bad).toBe(0);
  });

  it('keeps the light of an even white sky on a white floor (nothing lost, nothing added)', async () => {
    const r = await shoot(sceneOf(floor(), { env: [1, 1, 1] }), look([0, -2000, 1500], [0, 0, 0]), 64);
    r.l.forEach((v) => expect(v).toBeCloseTo(1, 1));
    expect(Math.abs(r.l[0] - 1)).toBeLessThan(0.02);
    expect(r.normal[2]).toBeCloseTo(1, 2);
    expect(r.back[0]).toBe(0);
  });

  it('gives a sunlit floor its albedo · light · cos / π', async () => {
    const dir: P3 = [0, Math.sin(Math.PI / 3), Math.cos(Math.PI / 3)];
    const r = await shoot(sceneOf(floor(), { mats: [{ base: [0.5, 0.25, 0.8], spec: 0 }], sun: { dir, e: [3, 3, 3] } }), look([0, -2000, 1500], [0, 0, 0]), 16);
    [0.5, 0.25, 0.8].forEach((a, i) => expect(r.l[i]).toBeCloseTo((a * 3 * 0.5) / Math.PI, 2));
  });

  it('lets a lamp fade with the square of the distance, and shades it', async () => {
    const lamp = (z: number): TraceLamp => ({ p: [0, 0, z], r: 5, i: [1e6, 1e6, 1e6], type: 'point', obj: 9 });
    const at = async (z: number, extra: Tri[] = []) => (await shoot(sceneOf([...floor(), ...extra], { lamps: [lamp(z)] }), look([1500, 0, 300], [0, 0, 0], 8, 0.002), 32)).l[0];
    expect(await at(1000)).toBeCloseTo(1 / Math.PI, 2);
    expect(await at(2000)).toBeCloseTo(0.25 / Math.PI, 2);
    expect(await at(2000, quad([-200, -200, 900], [200, -200, 900], [200, 200, 900], [-200, 200, 900], 0))).toBeLessThan(0.004);
  });

  it('fills a closed white room with bounced light', async () => {
    // Only what enters through the open side lights the room; a grey room is darker than a white one, and both are lit in the corners.
    const room = (m: number) => box(0, 0, 0, 4000, 4000, 2700, m).filter((t) => !(t.a[1] === 0 && t.b[1] === 0 && t.c[1] === 0));
    const portal: TracePortal = { c: [2000, 0, 1350], n: [0, 1, 0], a: [1, 0, 0], b: [0, 0, 1], hw: 2000, hh: 1350 };
    const run = async (a: number, portals: TracePortal[]) => (await shoot(sceneOf(room(0), { mats: [{ base: [a, a, a], spec: 0 }], env: [1, 1, 1], portals, inside: [0, 0, 0, 4000, 4000, 2700] }), look([2000, 1000, 1500], [200, 3900, 2600], 16), 128)).l[0];
    const white = await run(0.8, [portal]), grey = await run(0.4, [portal]), plain = await run(0.8, []);
    expect(white).toBeGreaterThan(0.2);
    expect(white).toBeGreaterThan(grey * 2.2);
    // Aiming at the window must not change the result, only the noise.
    expect(Math.abs(white - plain) / plain).toBeLessThan(0.03);
  });

  it('shows the background through clear glass, tinted by the pane', async () => {
    const pane = quad([-5000, 0, -5000], [5000, 0, -5000], [5000, 0, 5000], [-5000, 0, 5000], 0);
    const r = await shoot(sceneOf(pane, { mats: [{ base: [0.5, 0.8, 1], f0: 0.04, flags: MAT.GLASS }], env: [0, 0, 0] }), look([0, -2000, 0], [0, 0, 0]), 32);
    [0.48, 0.768, 0.96].forEach((v, i) => expect(r.back[i]).toBeCloseTo(v, 2));
  });

  it('draws a shared object the same as its own triangles', async () => {
    const chair = box(-200, -200, 0, 200, 200, 450, 1, 1), mats: TraceMat[] = [{ base: [0.7, 0.7, 0.7], spec: 0 }, { base: [0.8, 0.2, 0.1], rough: 0.4 }];
    const a = Math.PI / 6, moved = (t: Tri): Tri => { const q = (p: P3): P3 => [p[0] * Math.cos(a) - p[1] * Math.sin(a) + 300, p[0] * Math.sin(a) + p[1] * Math.cos(a) - 100, p[2]]; return { ...t, a: q(t.a), b: q(t.b), c: q(t.c) }; };
    const light = { env: [0.4, 0.5, 0.7] as P3, sun: { dir: [0.3, -0.5, 0.8] as P3, e: [3, 2.8, 2.5] as P3 }, mats };
    const cam = look([1500, -2500, 1400], [300, -100, 200], 24, 0.25);
    const own = await shoot(sceneOf([...floor(), ...chair.map(moved)], light), cam, 48);
    const shared = await shoot(sceneOf(floor(), { ...light, shared: chair, inst: [{ mesh: 1, obj: 1, m: [Math.cos(a), -Math.sin(a), 0, 300, Math.sin(a), Math.cos(a), 0, -100, 0, 0, 1, 0] }] }), cam, 48);
    own.l.forEach((v, i) => expect(Math.abs(v - shared.l[i]) / v).toBeLessThan(0.01));
    own.albedo.forEach((v, i) => expect(shared.albedo[i]).toBeCloseTo(v, 3));
  });

  it('looks past what the view leaves out, and keeps its shadow', async () => {
    const mats: TraceMat[] = [{ base: [0.5, 0.5, 0.5], spec: 0 }, { base: [0.8, 0.1, 0.1], spec: 0 }], sun = { dir: [0, -0.8, 0.6] as P3, e: [3, 3, 3] as P3 }, light = { mats, sun, env: [0.2, 0.2, 0.2] as P3 };
    // A wall between the camera and the place it looks at; the sun stands behind the camera, so the place is in its shadow.
    const wall = block(-3000, -1300, 0, 3000, -1000, 4000, 1, 1), cam = look([0, -6000, 1500], [0, 0, 0], 16, 0.02), flat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] as TraceInst['m'];
    const open = await shoot(sceneOf(floor(), light), cam, 64), hidden = await shoot(sceneOf([...floor(), ...wall], light), cam, 64), past = await shoot(sceneOf([...floor(), ...wall], { ...light, flag: [0, 8, 0, 0] }), cam, 64);
    const many = new Array<number>(65536).fill(0); many[1] = 8; many[65535] = 8;
    const placed = await shoot(sceneOf(floor(), { ...light, flag: many, shared: wall.map((t) => ({ ...t, obj: 65535 })), inst: [{ mesh: 1, obj: 1, m: flat }] }), cam, 64);
    expect(hidden.albedo[0]).toBeCloseTo(0.8, 2);
    for (const r of [past, placed]) { expect(r.albedo[0]).toBeCloseTo(0.5, 2); expect(r.l[0]).toBeLessThan(open.l[0] * 0.4); expect(r.l[0]).toBeGreaterThan(0.01); }
  });

  it('the ground under a house that is left out lies in its shadow, but is not black', async () => {
    const mats: TraceMat[] = [{ base: [0.5, 0.5, 0.5], spec: 0 }, { base: [0.8, 0.1, 0.1], spec: 0 }], light = { mats, sun: { dir: [0, -0.8, 0.6] as P3, e: [3, 3, 3] as P3 }, env: [0.2, 0.2, 0.2] as P3 };
    const house = block(-4000, -4000, 0, 4000, 4000, 3000, 1, 1), cam = look([0, -12000, 6000], [0, 0, 0], 16, 0.02);
    const shut = await shoot(sceneOf([...floor(), ...house], { ...light, flag: [0, 8, 0, 0] }), cam, 64);
    expect(shut.albedo[0]).toBeCloseTo(0.5, 2);
    // The whole sky reaches it (0.2 · 0.5), the sun does not.
    expect(shut.l[0]).toBeGreaterThan(0.085); expect(shut.l[0]).toBeLessThan(0.115);
  });

  it('never gives back more light than a surface gets (shiny, metal, coated, fabric)', async () => {
    const looks: TraceMat[] = [{ base: [1, 1, 1], rough: 0.3 }, { base: [1, 1, 1], rough: 0.25, metal: 1 }, { base: [1, 1, 1], rough: 0.6, cc: 1, ccRough: 0.05 }, { base: [1, 1, 1], rough: 0.95, sheen: 0.8, sheenC: [0.8, 0.8, 0.8] }, { base: [1, 1, 1], rough: 0.02, metal: 1 }, { base: [1, 1, 1], trans: 0.5, spec: 0 }];
    for (const m of looks) {
      const r = await shoot(sceneOf(floor(), { mats: [m], env: [1, 1, 1] }), look([0, -2000, 1500], [0, 0, 0]), 128);
      expect(r.l[0]).toBeGreaterThan(m.trans ? 0.9 : 0.85);
      expect(r.l[0]).toBeLessThan(1.04);
    }
  });

  it('reads the packed pictures of composed surfaces: colour, roughness and relief', async () => {
    // Two colours side by side, an even roughness of a half and an even slope to the right.
    const n = 32, col = new Uint8Array(n * n * 4), slope = new Uint8Array(n * n * 2), A = [200, 120, 60], B = [40, 90, 180];
    for (let i = 0; i < n * n; i++) { col.set([...(i % n < n / 2 ? A : B), 128], i * 4); slope.set([192, 128], i * 2); }
    const { col: c, slope: d } = (await Packer.create()).levels(col, slope, n, n, 1, true)[0], px = new Uint8Array(c.length + d!.length);
    px.set(c); px.set(d!, c.length);
    const lin = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
    const env = (x: number, _: number, z: number): P3 => { const v = z > 0.8 && x > 0 ? 6 : 0.2; return [v, v, v]; };
    const at = (x: number, m: TraceMat, flip = 1) => {
      const s = sceneOf(quad([-1000, -1000, 0], [1000, -1000, 0], [1000, 1000, 0], [-1000, 1000, 0], 0), { mats: [m], env });
      s.uv.set([0, 0, flip, 0, flip, 1, 0, 0, flip, 1, 0, 1]);
      s.texInfo = new Int32Array([0, n, n, 4, c.length, n, n, 5]); s.texPx = px;
      return shoot(s, look([x, -300, 2000], [x, 0, 0], 8, 0.02), 256, 3);
    };
    const surf: TraceMat = { base: [1, 1, 1], spec: 0.5, rough: 0.8, bump: 0.75, flags: MAT.SURF, tex: 0, stex: 1 };
    const left = await at(-500, surf), right = await at(500, surf);
    A.forEach((v, i) => expect(left.albedo[i]).toBeCloseTo(lin(v), 1));
    B.forEach((v, i) => expect(right.albedo[i]).toBeCloseTo(lin(v), 1));
    const k = 0.75 * (64 / 127), l = Math.hypot(k, 1);
    expect(left.normal[0]).toBeCloseTo(k / l, 2); expect(left.normal[1]).toBeCloseTo(0, 2); expect(left.normal[2]).toBeCloseTo(1 / l, 2);
    // A picture that runs the other way leans the other way.
    expect((await at(500, surf, -1)).normal[0]).toBeCloseTo(-k / l, 2);
    // Its roughness counts as roughness and not as see-through.
    const flat = await at(-500, { ...surf, bump: 0 }), same = await at(-500, { base: A.map(lin) as P3, spec: 0.5, rough: 0.8 * (128 / 255) });
    expect(flat.back[0]).toBe(0);
    flat.l.forEach((v, i) => expect(Math.abs(v / same.l[i] - 1)).toBeLessThan(0.03));
    const dull = await at(-500, { base: A.map(lin) as P3, spec: 0.5, rough: 0.8 });
    expect(Math.abs(dull.l[2] / same.l[2] - 1)).toBeGreaterThan(0.06);
  });

  it('cuts a leaf out of its card, and lets light shine through it warmer and greener than it comes back', async () => {
    // The left half of the card is leaf, the right half is empty; the sun stands straight above, the eye above or below.
    const n = 16, px = new Uint8Array(n * n * 4).fill(255), base: P3 = [0.2, 0.4, 0.1], trans = 0.36, E = 3, up = 1;
    for (let i = 0; i < n * n; i++) px[i * 4 + 3] = i % n < n / 2 ? 255 : 0;
    const at = (x: number, side: number) => {
      const card = side === up ? quad([-1000, -1000, 0], [1000, -1000, 0], [1000, 1000, 0], [-1000, 1000, 0], 0) : quad([-1000, -1000, 0], [-1000, 1000, 0], [1000, 1000, 0], [1000, -1000, 0], 0);
      const s = sceneOf(card, { mats: [{ base, spec: 0, trans, tex: 0, flags: MAT.LEAF | MAT.CUT }], sun: { dir: [0, 0, 1], e: [E, E, E] } });
      s.uv.set(side === up ? [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1] : [0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0]);
      s.texInfo = new Int32Array([0, n, n, 0]); s.texPx = px;
      return shoot(s, look([x, 0, side * 2000], [x, 0, 0], 8, 0.02), 16, 3);
    };
    const empty = await at(500, up), lit = await at(-500, up), through = await at(-500, -up);
    expect(empty.back[0]).toBeCloseTo(1, 3); expect(empty.l[1]).toBe(0);
    expect(lit.back[0]).toBe(0);
    base.forEach((c, i) => {
      expect(lit.l[i]).toBeCloseTo((c * (1 - trans) * E) / Math.PI, 3);
      expect(through.l[i]).toBeCloseTo((c * [1.25, 1.15, 0.55][i] * trans * E) / Math.PI, 3);
    });
  });

  describe('light at points in space', () => {
    /** Mean light and its first moment (per colour x y z) at each point. */
    const bake = async (s: TraceScene, pts: number[][], n = 256, cell = 200) => {
      const c = await TraceCore.create(s);
      c.options(1e6, 8, 1); c.cache(cell);
      const p = new Float32Array(pts.flatMap((q) => [q[0], q[1], q[2], q[3] ?? 0]));
      c.bake(p, 0, 32, 5); c.bake(p, 32, 96, 5);
      const o = c.bake(p, 128, n, 5);
      return pts.map((_, i) => { const q = [...o.slice(i * PROBE, i * PROBE + PROBE)], k = 1 / q[13]; return { mean: q.slice(0, 3).map((v) => v * k), dir: [0, 1, 2].map((a) => q.slice(3 + a * 3, 6 + a * 3).map((v) => v * k)), back: q[12] * k, ax: q.slice(14, 23).map((v) => v * k) }; });
    };
    /** What falls on a surface that faces along axis a (0 … 2), one way or the other (1, −1), from the numbers of a point: red. */
    const falls = (q: { dir: number[][]; ax: number[] }, a: number, way: number) => 2 * (q.ax[a] + way * q.dir[0][a]);
    /** The same from a picture all around under an even sky, every path followed to its end: the mean, and what falls on the six ways a surface can face. */
    const around = async (s: TraceScene, p: P3) => {
      const c = await TraceCore.create(s), w = 40, h = 20;
      c.camera({ type: 2, pos: p, right: [1, 0, 0], up: [0, 0, 1], fwd: [0, 1, 0], ax: 1, bx: 0, ay: 1, by: 0, lens: 0, focus: 1000, w, h }); c.options(1e6, 16, 1);
      const o = c.tile(0, 0, w, h, 0, 128);
      let sum = 0, all = 0;
      const on = [[0, 0], [0, 0], [0, 0]];
      for (let j = 0; j < h; j++) {
        const k = Math.sin(((j + 0.5) / h) * Math.PI), z = Math.cos(((j + 0.5) / h) * Math.PI);
        for (let i = 0; i < w; i++) {
          const at = (j * w + i) * CHANNELS, l = ((o[at] + o[at + 9]) / 128) * k, t = (((i + 0.5) / w) * 2 - 1) * Math.PI;
          sum += l; all += k;
          [k * Math.sin(t), k * Math.cos(t), z].forEach((c, a) => { on[a][c > 0 ? 0 : 1] += l * Math.abs(c) * 4; });
        }
      }
      return { mean: sum / all, on: on.map((q) => q.map((v) => v / all)) };
    };

    it('is the sky itself in the open, and half of it is the ground above a floor', async () => {
      const free = (await bake(sceneOf(quad([0, 0, -9e5], [1, 0, -9e5], [1, 1, -9e5], [0, 1, -9e5], 0), { env: [1, 0.5, 0.25] }), [[0, 0, 1000]]))[0];
      [1, 0.5, 0.25].forEach((v, i) => expect(free.mean[i]).toBeCloseTo(v, 2));
      free.dir[0].forEach((v) => expect(Math.abs(v)).toBeLessThan(0.01));
      const above = (await bake(sceneOf(floor(), { env: [1, 1, 1], mats: [{ base: [0.5, 0.5, 0.5], spec: 0 }] }), [[0, 0, 1000]]))[0];
      expect(above.mean[0]).toBeCloseTo(0.75, 1); expect(Math.abs(above.mean[0] - 0.75)).toBeLessThan(0.02);
      expect(Math.abs(above.dir[0][2] - 0.125)).toBeLessThan(0.01);
      expect(above.back).toBe(0);
    });

    it('agrees with a picture all around in a room with a window', async () => {
      const W = 200, walls = [...block(-W, -W, -W, 5000 + W, 4000 + W, 0, 0), ...block(-W, -W, 2700, 5000 + W, 4000 + W, 2700 + W, 0), ...block(-W, 0, 0, 0, 4000, 2700, 0), ...block(5000, 0, 0, 5000 + W, 4000, 2700, 0), ...block(-W, 4000, 0, 5000 + W, 4000 + W, 2700, 0)];
      const front = [...block(-W, -W, 0, 5000 + W, 0, 900, 0), ...block(-W, -W, 2100, 5000 + W, 0, 2700, 0), ...block(-W, -W, 900, 1700, 0, 2100, 0), ...block(3300, -W, 900, 5000 + W, 0, 2100, 0)];
      const s = sceneOf([...walls, ...front], { mats: [{ base: [0.75, 0.75, 0.75], spec: 0 }], env: [1, 1, 1], portals: [{ c: [2500, 0, 1500], n: [0, 1, 0], a: [1, 0, 0], b: [0, 0, 1], hw: 800, hh: 600 }], inside: [0, 0, 0, 5000, 4000, 2700], sun: { dir: [0, -Math.SQRT1_2, Math.SQRT1_2], e: [3, 3, 3] } });
      const pts: P3[] = [[2500, 900, 1400], [2500, 3300, 1400], [600, 3500, 2300], [600, 500, 400]], more: P3[] = [];
      for (let x = 400; x < 5000; x += 700) for (let y = 400; y < 4000; y += 640) for (let z = 200; z < 2700; z += 760) more.push([x, y, z]);
      const got = await bake(s, [...pts, ...more], 384);
      for (let i = 0; i < pts.length; i++) { const want = await around(s, pts[i]); expect(Math.abs(got[i].mean[0] / want.mean - 1)).toBeLessThan(0.1);
        // The wall under the window, the floor, the ceiling: what falls on each of them is known, not only where most of the light comes from.
        want.on.forEach((q, a) => q.forEach((v, back) => expect(Math.abs(falls(got[i], a, back ? -1 : 1) - v)).toBeLessThan(0.02 + v * 0.12)));
      }
      // Near the window most of the light comes from there.
      expect(got[0].dir[0][1]).toBeLessThan(-0.02);
      expect(got[0].mean[0]).toBeGreaterThan(got[1].mean[0]);
      // A point inside a wall notices where it is.
      expect(got[0].back).toBe(0);
      expect((await bake(s, [[-100, 2000, 1500]], 64))[0].back).toBeGreaterThan(0.95);
    });

    it('knows the light that comes from a narrow bright band on the ceiling', async () => {
      const pts: P3[] = [[500, 900, 300], [2000, 1500, 1300], [3500, 2600, 2100]], more: P3[] = [];
      for (let x = 300; x < 4000; x += 850) for (let y = 300; y < 3000; y += 800) for (let z = 200; z < 2400; z += 700) more.push([x, y, z]);
      const got = await bake(channel('strip'), [...pts, ...more].map((p) => [...p, 1]), 384), row = channel('row');
      for (let i = 0; i < pts.length; i++) expect(Math.abs(got[i].mean[0] / (await around(row, pts[i])).mean - 1)).toBeLessThan(0.1);
    }, 30000);

    it('leaves out the lamps of the same room and lets those of the next room in', async () => {
      const lamp: TraceLamp = { p: [0, 0, 3000], r: 5, i: [1e6, 1e6, 1e6], type: 'point', obj: 9, space: 2 };
      const s = sceneOf(floor(), { mats: [{ base: [0, 0, 0], spec: 0 }], lamps: [lamp] });
      const [same, next] = await bake(s, [[0, 0, 1000, 2], [0, 0, 1000, 1]], 64);
      expect(same.mean[0]).toBeLessThan(1e-4);
      expect(next.mean[0]).toBeCloseTo(0.25 / (4 * Math.PI), 4);
      expect(next.dir[0][2]).toBeCloseTo(0.25 / (4 * Math.PI), 4);
    });
  });

  it('a strip of light shines as its length says, all round or to one side', async () => {
    const h = 400, L = 4000, I = 5e5, base = 0.5;
    const at = async (x: number, dir?: P3, spp = 256) => {
      const s = sceneOf(floor(), { mats: [{ base: [base, base, base], spec: 0 }], lamps: [{ p: [0, 0, h], r: 1, i: [I, I, I], type: 'strip', ax: [L / 2, 0, 0], dir, obj: 9 }] }), c = await TraceCore.create(s);
      c.options(1e6, 1, 1);
      c.camera({ type: 0, pos: [x, 0, h / 2], right: [1, 0, 0], up: [0, 1, 0], fwd: [0, 0, -1], ax: 0.001, bx: 0, ay: 0.001, by: 0, lens: 0, focus: 1000, w: 4, h: 4 } as TraceCamera);
      const o = c.tile(0, 0, 4, 4, 0, spp);
      let sum = 0; for (let i = 0; i < 16; i++) sum += o[i * CHANNELS] / spp / 16;
      return (sum * Math.PI) / base;
    };
    // Light on the floor under a line: every bit of it sends I / L, by the square of the distance and the slant at which it arrives.
    const want = (x: number, lobe: (d: number) => number) => { let s = 0; const n = 4000; for (let k = 0; k < n; k++) { const t = -L / 2 + ((k + 0.5) / n) * L - x, d = Math.hypot(t, h); s += ((I / n) * lobe(d) * (h / d)) / (d * d); } return s; };
    for (const x of [0, 1500, 2600]) {
      expect((await at(x)) / want(x, () => 1)).toBeCloseTo(1, 1);
      expect((await at(x, [0, 0, -1])) / want(x, (d) => (4 * h) / d)).toBeCloseTo(1, 1);
    }
    expect(await at(0, [0, 0, 1])).toBe(0);
  });

  /** A closed room with a channel along one wall, open to the ceiling above it, and light in it: a strip, or a row of lamps that gives as much. */
  const channel = (kind: 'strip' | 'row') => {
    const W = 200, I = 2e6, N = 64, one = { r: 1, obj: 9, space: 1 }, walls = [block(-W, -W, -W, 4000 + W, 3000 + W, 0, 0), block(-W, -W, 2600, 4000 + W, 3000 + W, 2600 + W, 0), block(-W, 0, 0, 0, 3000, 2600, 0), block(4000, 0, 0, 4000 + W, 3000, 2600, 0), block(-W, 3000, 0, 4000 + W, 3000 + W, 2600, 0), block(-W, -W, 0, 4000 + W, 0, 2600, 0)];
    const lamps: TraceLamp[] = kind === 'strip' ? [{ ...one, p: [2000, 200, 2445], i: [I, I, I], type: 'strip', ax: [1900, 0, 0] }] : Array.from({ length: N }, (_, i) => ({ ...one, p: [100 + (3800 * (i + 0.5)) / N, 200, 2445], i: [I / N, I / N, I / N], type: 'point' }));
    return sceneOf([...walls.flat(), ...block(0, 0, 2400, 4000, 300, 2420, 0), ...block(0, 285, 2420, 4000, 300, 2460, 0)], { mats: [{ base: [0.7, 0.7, 0.7], spec: 0 }], lamps });
  };
  it('light that a strip in a channel throws into a room is as much as that of a row of lamps in its place', async () => {
    // The floor, the wall across, and the ceiling with the light on it.
    for (const [pos, to] of [[[2000, 1500, 1500], [2000, 1700, 0]], [[2000, 1500, 1200], [2100, 3000, 1300]], [[2000, 2500, 1200], [2000, 500, 2600]]] as [P3, P3][]) {
      const cam = look(pos, to, 24, 0.5), [p, q] = [await shoot(channel('strip'), cam, 64, 12), await shoot(channel('row'), cam, 512, 12)];
      expect(Math.abs(p.l[0] / q.l[0] - 1)).toBeLessThan(0.05);
    }
  }, 30000);

  it('packs normals and colours without visible loss', () => {
    const o = new Int16Array(2);
    octNormal(0.3, -0.5, -0.8, o, 0);
    expect(o[0]).not.toBe(-32768);
    const v = rgb9e5(3.2, 0.5, 0.01), k = 2 ** ((v >>> 27) - 24);
    expect((v & 511) * k).toBeCloseTo(3.2, 1);
    expect(((v >>> 9) & 511) * k).toBeCloseTo(0.5, 2);
  });
});
