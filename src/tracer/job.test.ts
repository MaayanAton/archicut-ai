// A whole professional render without a browser: threads that run in the test itself, the rounds, the cleaning, bands
// of a large picture, pausing, finishing early, stopping, and a thread that breaks down in the middle.
import { describe, expect, it } from 'vitest';
import { CHANNELS } from './core';
import { Denoiser, lightScale, loadWeights } from './denoise';
import { Film } from './film';
import { halfTable, toHalf } from './half';
import { RenderJob, order, rounds, type JobSpec, type Thread } from './job';
import { withDpi } from './export';
import { Picture, castOf, develop, meter, prepare } from './picture';
import { box, look, quad, sceneOf } from './testing';
import { makeThread, type Answer, type Order } from './worker';

/** A thread of its own kind: the same code as the web worker, one message at a time. breakAfter: fails at its n-th tile. */
function thread(breakAfter = Infinity): Thread {
  const t: Thread = { onmessage: null, postMessage: () => {}, terminate: () => { dead = true; } };
  let dead = false, tiles = 0;
  const work = makeThread((a: Answer) => { if (!dead) setTimeout(() => { if (!dead) t.onmessage?.({ data: a }); }, 0); });
  t.postMessage = (o: Order) => {
    if (o.t === 'tile' && ++tiles > breakAfter) { setTimeout(() => t.onmessage?.({ data: { t: 'failed', id: o.id, message: 'memory' } }), 0); return; }
    void work(structuredClone(o));
  };
  return t;
}

// A grey room, open on one side, with a white box in it, under an even sky.
const room = sceneOf([...quad([-2000, -2000, 0], [2000, -2000, 0], [2000, 2000, 0], [-2000, 2000, 0], 0), ...quad([-2000, 2000, 0], [2000, 2000, 0], [2000, 2000, 3000], [-2000, 2000, 3000], 0), ...box(-400, -300, 0, 400, 500, 900, 1)],
  { env: [1, 1, 1], mats: [{ base: [0.5, 0.5, 0.5], spec: 0 }, { base: [0.9, 0.9, 0.9], spec: 0 }] });
const spec = (o: Partial<JobSpec> = {}): JobSpec => ({
  w: 128, h: 96, scene: room, camera: (w, h) => ({ ...look([0, -5000, 2200], [0, 0, 600], 16, 0.5), w, h, ay: 0.5 * (h / w) }),
  plate: (_W, _H, _x, _y, w, h) => new Float32Array(w * h * 3).fill(1), samples: 16, settle: 0, depth: 5, threads: 2, spawn: () => thread(), weights: null, ...o,
});
const mean = (p: Picture) => { const H = halfTable(); let s = 0; for (const v of p.px) s += H[v]; return s / p.px.length; };
const rms = (a: Picture, b: Picture) => { const H = halfTable(); let s = 0; a.px.forEach((v, i) => { s += (H[v] - H[b.px[i]]) ** 2; }); return Math.sqrt(s / a.px.length); };

describe('professional render', () => {
  it('covers every pixel once with its tiles, and every sample once with its rounds', () => {
    const seen = new Uint8Array(200 * 130);
    for (const q of order(200, 130, 64)) for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) seen[y * 200 + x]++;
    expect(seen.every((v) => v === 1)).toBe(true);
    for (const n of [1, 4, 12, 48, 160, 500]) expect(rounds(n).reduce((a, b) => a + b, 0)).toBe(n);
  });

  it('renders, shows its progress, and reaches the same light with one band as with several', async () => {
    const a = new RenderJob(spec()), phases: string[] = [];
    let p = 0, back = 0;
    a.onChange = () => { if (phases.at(-1) !== a.phase) phases.push(a.phase); if (a.progress < p - 1e-9) back++; p = a.progress; };
    await a.run();
    expect(phases).toEqual(['scene', 'look', 'render', 'done']);
    expect([back, a.progress, a.left]).toEqual([0, 1, 0]);
    const b = new RenderJob(spec({ band: 128 * 40 }));
    await b.run();
    expect(b.phase).toBe('done');
    // The same samples: identical pictures, whatever the order of the work.
    expect(rms(a.pic, b.pic)).toBeLessThan(1e-3);
    expect(mean(a.pic)).toBeGreaterThan(0.2);
  }, 30000);

  it('puts every band of a tall picture in its own place', async () => {
    // Bands far enough down that their rows of border no longer reach the top of the picture. (One thread: with more, the
    // grain also depends on which of them did a tile.)
    const tall = { w: 64, h: 384, samples: 8, threads: 1 }, a = new RenderJob(spec(tall)), b = new RenderJob(spec({ ...tall, band: 64 * 64 }));
    await a.run(); await b.run();
    expect([a.phase, b.phase]).toEqual(['done', 'done']);
    expect(rms(a.pic, b.pic)).toBeLessThan(1e-3);
    // (The picture itself changes from top to bottom, or the comparison would say nothing.)
    const part = (p: Picture, k: number) => { const H = halfTable(), n = p.px.length / 6; let s = 0; for (let i = 0; i < n; i++) s += H[p.px[k * n + i]]; return s / n; };
    expect(Math.max(...[0, 1, 2, 3, 4, 5].map((k) => part(a.pic, k))) - Math.min(...[0, 1, 2, 3, 4, 5].map((k) => part(a.pic, k)))).toBeGreaterThan(0.1);
  }, 30000);

  it('shows a place no brighter than it is seen: dark rooms stay dark, and so does the night', async () => {
    const run = async (o: Partial<JobSpec>) => { const j = new RenderJob(spec({ samples: 4, ...o })); await j.run(); expect(j.phase).toBe('done'); return j; };
    const [free, dim, most, far] = await Promise.all([run({}), run({ dim: 0.5 }), run({ dim: 0.5, most: 0.05 }), run({ most: 1000 })]);
    expect(free.exposure).toBeGreaterThan(0.1);
    expect(dim.exposure / free.exposure).toBeCloseTo(0.5, 5); expect(most.exposure).toBe(0.05); expect(far.exposure).toBeCloseTo(free.exposure, 5);
  }, 30000);

  it('cleans the grain and keeps the brightness', async () => {
    const weights = loadWeights();
    const rough = new RenderJob(spec({ samples: 2 })), clean = new RenderJob(spec({ samples: 2, weights })), good = new RenderJob(spec({ samples: 256 }));
    await Promise.all([rough.run(), clean.run(), good.run()]);
    expect(clean.phase).toBe('done');
    expect(rms(clean.pic, good.pic)).toBeLessThan(rms(rough.pic, good.pic) * 0.7);
    expect(mean(clean.pic) / mean(good.pic)).toBeCloseTo(1, 1);
  }, 60000);

  it('goes on after a pause, finishes early on request, and stops at once', async () => {
    const a = new RenderJob(spec({ samples: 64 }));
    let seen = 0;
    a.onTile = () => { if (++seen === 3) { a.pause(); const at = seen; setTimeout(() => { expect(seen - at).toBeLessThanOrEqual(4); a.resume(); }, 60); } };
    await a.run();
    expect([a.phase, Math.round(a.spp)]).toEqual(['done', 64]);
    const b = new RenderJob(spec({ samples: 4000 }));
    b.onTile = () => { if (b.spp > 20) b.finish(); };
    await b.run();
    expect(b.phase).toBe('done'); expect(b.spp).toBeLessThan(200);
    const c = new RenderJob(spec({ samples: 4000 }));
    c.onTile = () => { if (c.spp > 6) c.stop(); };
    await c.run();
    expect(c.phase).toBe('stopped');
  }, 60000);

  it('gives the work of a broken thread to the others, and says when none is left', async () => {
    let k = 0;
    const a = new RenderJob(spec({ spawn: () => thread(k++ ? Infinity : 6) }));
    await a.run();
    expect([a.phase, a.threads]).toEqual(['done', 1]);
    const ref = new RenderJob(spec());
    await ref.run();
    expect(rms(a.pic, ref.pic)).toBeLessThan(0.02);
    const b = new RenderJob(spec({ spawn: () => thread(3) }));
    await b.run();
    expect([b.phase, b.error]).toEqual(['failed', 'memory']);
  }, 60000);

  it('spends fewer samples where the picture has settled', async () => {
    const all = new RenderJob(spec({ samples: 256 })), some = new RenderJob(spec({ samples: 256, settle: 0.02 }));
    await Promise.all([all.run(), some.run()]);
    expect(some.spp).toBeLessThan(all.spp * 0.8);
    expect(rms(some.pic, all.pic)).toBeLessThan(0.02);
  }, 60000);
});

describe('picture', () => {
  it('keeps light as half floats', () => {
    const H = halfTable();
    for (const v of [0, 1e-6, 0.001, 0.18, 1, 3.7, 900, 65000]) expect(Math.abs(H[toHalf(v)] - v)).toBeLessThanOrEqual(v * 0.0006 + 4e-8);
    expect([toHalf(-3), toHalf(NaN), H[toHalf(1e9)]]).toEqual([0, 0, 65504]);
  });

  it('measures the exposure and develops grey as grey, brighter with more exposure, with even steps in the dark', () => {
    const p = new Picture(64, 32);
    p.put(0, 0, 64, 32, new Float32Array(64 * 32 * 3).fill(0.05));
    const ex = meter(p);
    expect(ex).toBeCloseTo(4, 1);
    const d = { exposure: ex, balance: 0.5, white: 0.4, glow: 0.5, grade: { brightness: 0, contrast: 0, saturation: 0, warmth: 0, vignette: 0 } };
    const shot = (e: number) => { const o = new Uint8ClampedArray(64 * 32 * 4); develop(p, 0, 0, 64, 32, { ...d, exposure: e }, prepare(p, e), o); let s = 0, c = 0; for (let i = 0; i < o.length; i += 4) { s += o[i + 1]; c = Math.max(c, Math.abs(o[i] - o[i + 2])); } return { mean: s / (64 * 32), tint: c }; };
    const a = shot(ex), b = shot(ex * 2);
    expect(a.mean).toBeGreaterThan(95); expect(a.mean).toBeLessThan(150);
    expect(b.mean).toBeGreaterThan(a.mean + 15);
    expect(a.tint).toBeLessThanOrEqual(3);
    expect(p.smaller(4)).toMatchObject({ w: 16, h: 8 });
  });

  it('keeps the edge of a dark frame in front of a bright sky even, and glass as clear as it is', () => {
    const w = 8, h = 3, plate = new Uint16Array(w * h * 3).fill(toHalf(5)), film = new Film(w, h, plate), px = new Float32Array(w * h * CHANNELS);
    // From left to right: frame, a pixel that is 30% open, then glass that lets 80% through (with a reflection of 0.1).
    const open = [0, 0, 0.24, 0.8, 0.8, 0.8, 0.8, 0.8], light = [0.01, 0.01, 0.037, 0.1, 0.1, 0.1, 0.1, 0.1];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const l = light[x], b = open[x]; px.set([l, l, l, 0.5, 0.5, 0.5, 0, 0, 1, b, b, b], (y * w + x) * CHANNELS); }
    film.add(0, 0, w, h, 1, px, false);
    const row = () => Array.from({ length: w }, (_, x) => film.view(0, 1, w, 1)[x * 3]), linear = row();
    expect(linear[2]).toBeCloseTo(0.037 + 0.24 * 5, 2);
    film.exposure = 1;
    const seen = row(), look = (v: number) => v / (v + 0.7);
    expect(seen[0]).toBeCloseTo(0.01, 4);
    expect(seen[4]).toBeCloseTo(0.1 + 0.8 * 5, 1);
    // 30% open: about 30% of the way from the frame's look to the sky's look (as light it would be 63% of the way).
    const at = (look(seen[2]) - look(seen[0])) / (look(seen[4]) - look(seen[0]));
    expect(at).toBeGreaterThan(0.27); expect(at).toBeLessThan(0.36);
  });

  it('sees the tint of the light, not of the walls, and takes a part of it out', () => {
    const w = 40, h = 20, scene = (light: number[], wall: number[]) => {
      const film = new Film(w, h), px = new Float32Array(w * h * CHANNELS), p = new Picture(w, h), rgb = new Float32Array(w * h * 3);
      for (let i = 0; i < w * h; i++) { const c = light.map((v, q) => v * wall[q]); px.set([...c, ...wall, 0, 0, 1, 0, 0, 0], i * CHANNELS); rgb.set(c, i * 3); }
      film.add(0, 0, w, h, 1, px, false); p.put(0, 0, w, h, rgb);
      return { p, cast: castOf(p, film, 1) };
    };
    for (const v of scene([0.5, 0.5, 0.5], [0.8, 0.6, 0.4]).cast) expect(Math.abs(v)).toBeLessThan(0.02);
    const warm = scene([0.6, 0.45, 0.25], [0.7, 0.7, 0.7]);
    expect(warm.cast[0]).toBeCloseTo(Math.log(0.6 / 0.25) / 2, 1);
    const tint = (white: number) => { const o = new Uint8ClampedArray(w * h * 4); develop(warm.p, 0, 0, w, h, { exposure: 0.6, balance: 0, white, glow: 0, grade: { brightness: 0, contrast: 0, saturation: 0, warmth: 0, vignette: 0 } }, prepare(warm.p, 0.6, warm.cast), o); return [o[0] - o[2], 0.2126 * o[0] + 0.7152 * o[1] + 0.0722 * o[2]]; };
    expect(tint(0.4)[0]).toBeLessThan(tint(0)[0] * 0.8);
    expect(tint(1)[0]).toBeLessThan(tint(0)[0] * 0.3);
    expect(Math.abs(tint(1)[1] - tint(0)[1])).toBeLessThan(12);
    // The green light that a lawn throws into a room is seen as such, and most of it goes.
    const lawn = scene([0.32, 0.4, 0.26], [0.8, 0.8, 0.8]), o = (white: number) => { const q = new Uint8ClampedArray(w * h * 4); develop(lawn.p, 0, 0, w, h, { exposure: 0.6, balance: 0, white, glow: 0, grade: { brightness: 0, contrast: 0, saturation: 0, warmth: 0, vignette: 0 } }, prepare(lawn.p, 0.6, lawn.cast), q, false); return q[1] - (q[0] + q[2]) / 2; };
    expect(lawn.cast[1]).toBeCloseTo(Math.log(0.4) - (Math.log(0.32) + Math.log(0.26)) / 2, 1);
    expect(o(0.4)).toBeLessThan(o(0) * 0.4);
  });

  it('writes the print density into PNG and JPEG files', () => {
    const png = new Uint8Array(60); new DataView(png.buffer).setUint32(0, 0x89504e47); png[8 + 3] = 13; png[33] = 7;
    const a = withDpi(png, 300), v = new DataView(a.buffer);
    expect(a.length).toBe(81);
    expect(String.fromCharCode(...a.subarray(37, 41))).toBe('pHYs');
    expect([v.getUint32(33), v.getUint32(41), v.getUint32(45), a[49], a[54]]).toEqual([9, 11811, 11811, 1, 7]);
    // The checksum of this part for 300 dots per inch, as other programs write it.
    expect(v.getUint32(50)).toBe(0x78a53f76);
    const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xdb]), b = withDpi(jpg, 300);
    expect([b.length, b[13], b[14] * 256 + b[15], b[16] * 256 + b[17]]).toEqual([jpg.length, 1, 300, 300]);
    expect(withDpi(Uint8Array.from([1, 2, 3]), 300)).toEqual(Uint8Array.from([1, 2, 3]));
  });

  it('cleans tiles without a seam between them', async () => {
    const den = await Denoiser.create(await loadWeights()), w = 320, h = 96, film = new Film(w, h);
    let s = 5; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const px = new Float32Array(w * h * CHANNELS);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * CHANNELS, v = (0.2 + (0.5 * x) / w) * (r() < 0.25 ? 4 : 0); px.set([v, v * 0.9, v * 0.8, 0.5, 0.5, 0.5, 0, 0, 1, 0, 0, 0], o); }
    film.add(0, 0, w, h, 1, px, false);
    const k = lightScale(film), whole = den.clean(film.features(0, 0, w, h), w, h, k);
    const left = den.clean(film.features(0, 0, 224, h), 224, h, k), right = den.clean(film.features(96, 0, 224, h), 224, h, k);
    let d = 0, n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const t = x < 160 ? left[(y * 224 + x) * 3] : right[(y * 224 + x - 96) * 3]; d += (t / whole[(y * w + x) * 3] - 1) ** 2; n++; }
    expect(Math.sqrt(d / n)).toBeLessThan(0.02);
    // The ramp of light itself is still there.
    expect(whole[(48 * w + 300) * 3] / whole[(48 * w + 20) * 3]).toBeGreaterThan(2);
  }, 30000);
});
