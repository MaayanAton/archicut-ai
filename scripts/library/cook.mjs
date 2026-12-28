// Makes the small model files of the library from the original models (6.1).
//
//   mkdir /tmp/tools && cd /tmp/tools && npm init -y && npm i @gltf-transform/core @gltf-transform/extensions \
//     @gltf-transform/functions meshoptimizer sharp draco3dgltf
//   node cook.mjs <folder of originals> <folder for the .acm files> [id…]
//
// The originals are not part of the repository (3 GB). ABO models: <ID>.glb from 3dmodels/original/ of the data set
// (the path of an ID is in 3dmodels/metadata/3dmodels.csv.gz). Poly Haven models: the .glb files of the npm package
// fitout-assets. For every model of models.mjs: one list of triangles in millimetres (front at −y, z up), its parts told
// apart by colour, roughness and metal, fewer triangles (in full and for far away), smaller pictures, and a compact file
// that src/library/pack.ts reads. Run from the folder with the tools (they are not dependencies of the app).
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { MODELS } from './models.mjs';

const need = createRequire(path.join(process.cwd(), 'x.js')), load = (n) => import(pathToFileURL(need.resolve(n)).href);
const { NodeIO } = await load('@gltf-transform/core'), { ALL_EXTENSIONS } = await load('@gltf-transform/extensions');
const { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } = await load('meshoptimizer');
const draco3d = (await load('draco3dgltf')).default, sharp = (await load('sharp')).default;
const [from, out, ...only] = process.argv.slice(2);
const DEF = [[/^sofa/, 7000, 1024], [/^(arm|chaise)/, 6000, 1024], [/^(pouf|bench)/, 3500, 768], [/^(coffee|side)-/, 2200, 768], [/^(tv|sideboard|book|shelf|dresser|night|robe)-/, 3500, 1024], [/^bed/, 8000, 1024], [/^desk/, 4500, 1024], [/^office/, 7000, 768], [/^dine/, 2500, 1024], [/^chair/, 4500, 768], [/^stool/, 4000, 512], [/^(floor|table|pend|island|chand|ceil|wall)-/, 3500, 512], [/^(mirror|clock|pot|vase)/, 2500, 512], [/^plant/, 9000, 1024], [/^art/, 2000, 768], [/./, 4000, 768]];
const list = MODELS.filter((x) => !only.length || only.includes(x.id)).map((x) => { const d = DEF.find(([r]) => r.test(x.id)); return { tris: d[1], tex: d[2], ...x, src: path.join(from, x.src + '.glb') }; });
fs.mkdirSync(out, { recursive: true });
await MeshoptSimplifier.ready; await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'draco3d.decoder': await draco3d.createDecoderModule() });
const s2l = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), l2s = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const hex = (c) => '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, l2s(v))) * 255).toString(16).padStart(2, '0')).join('');
const lab = (r, g, b) => { // linear rgb → L a b
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
};
async function raw(tex, size, ch) { // pixels of a texture at size × size
  if (!tex) return null;
  const { data, info } = await sharp(tex.getImage(), { limitInputPixels: false }).ensureAlpha().resize(size, size, { kernel: 'lanczos3', fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  return { px: data, w: info.width, h: info.height };
}
const sample = (t, u, v, k) => { const x = Math.min(t.w - 1, Math.floor((u - Math.floor(u)) * t.w)), y = Math.min(t.h - 1, Math.floor((v - Math.floor(v)) * t.h)); return t.px[(y * t.w + x) * 4 + k] / 255; };

/** WebP of a picture that fits a number of bytes: a little less quality first, then fewer pixels. */
async function fit(px, w, h, ch, size, tall, budget, q0) {
  let best = null;
  for (const s of [size, Math.round(size * 0.75), size / 2].filter((v) => v >= 256)) for (const q of [q0, q0 - 14]) {
    const data = await sharp(px, { raw: { width: w, height: h, channels: ch }, limitInputPixels: false }).resize(s, Math.round(s * tall), { kernel: 'lanczos3', fit: 'fill' }).webp({ quality: q, alphaQuality: 70, effort: 6, smartSubsample: ch > 1 }).toBuffer();
    best = { w: s, h: Math.round(s * tall), data }; if (data.length <= budget * 1024) return best;
  }
  return best;
}

/** A rug: its picture as seen from above (with the gaps of the fringe) and a flat slab in place of its many threads. */
async function flatten(P, T, I, tex) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
  const W = hi[0] - lo[0], D = hi[1] - lo[1], H = Math.max(4, Math.min(14, hi[2] - lo[2])), w = 2048, h = Math.round((w * D) / W), k = w / W, src = await raw(tex, 4096);
  const px = Buffer.alloc(w * h * 4, 0), zb = new Float32Array(w * h).fill(-1e9);
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]], X = [a, b, c].map((i) => (P[i * 3] - lo[0]) * k), Y = [a, b, c].map((i) => (hi[1] - P[i * 3 + 1]) * k);
    const A = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (Math.abs(A) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(...Y))); y <= Math.min(h - 1, Math.ceil(Math.max(...Y))); y++) for (let x = Math.max(0, Math.floor(Math.min(...X))); x <= Math.min(w - 1, Math.ceil(Math.max(...X))); x++) {
      const u = ((x + 0.5 - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (y + 0.5 - Y[0])) / A, v = ((X[1] - X[0]) * (y + 0.5 - Y[0]) - (x + 0.5 - X[0]) * (Y[1] - Y[0])) / A; if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue;
      const z = P[a * 3 + 2] * (1 - u - v) + P[b * 3 + 2] * u + P[c * 3 + 2] * v, o = y * w + x; if (z <= zb[o]) continue; zb[o] = z;
      const tu = T[a * 2] * (1 - u - v) + T[b * 2] * u + T[c * 2] * v, tv = T[a * 2 + 1] * (1 - u - v) + T[b * 2 + 1] * u + T[c * 2 + 1] * v;
      for (let q = 0; q < 3; q++) px[o * 4 + q] = sample(src, tu, tv, q) * 255; px[o * 4 + 3] = 255;
    }
  }
  // the slab: a top with a soft edge, 5 mm in
  const e = 5, q = []; const at = (x, y, z, n) => q.push([x, y, z, n]);
  for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) at(lo[0] + (i ? W - e : e), lo[1] + (j ? D - e : e), H, [0, 0, 1]);
  for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const l = Math.SQRT2; at(lo[0] + i * W, lo[1] + j * D, 0, [(i ? 1 : -1) * 0.5 / l, (j ? 1 : -1) * 0.5 / l, 0.866]); }
  const I2 = [0, 1, 2, 0, 2, 3]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; I2.push(4 + i, 4 + j, j, 4 + i, j, i); }
  return { P: q.flatMap((v) => v.slice(0, 3)), N: q.flatMap((v) => v[3]), T: q.flatMap((v) => [(v[0] - lo[0]) / W, (hi[1] - v[1]) / D]), I: I2, pic: { px, w, h } };
}

for (const it of list) {
  const t0 = Date.now(), doc = await io.read(it.src), root = doc.getRoot(), scene = root.listScenes()[0];
  const fam = it.slots.map((x) => x[0]);
  // ---- one list of triangles in the app's frame: x across, y depth with the front at −y, z up, millimetres
  let P = [], N = [], T = [], I = [], M = [], pic = null;
  const mats = root.listMaterials();
  scene.traverse((node) => {
    const mesh = node.getMesh(); if (!mesh) return;
    const w = node.getWorldMatrix();
    for (const p of mesh.listPrimitives()) {
      const pos = p.getAttribute('POSITION'), nrm = p.getAttribute('NORMAL'), uv = p.getAttribute('TEXCOORD_0'), idx = p.getIndices(), base = P.length / 3, a = [0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, a); let [x, y, z] = a;
        const X = w[0] * x + w[4] * y + w[8] * z + w[12], Y = w[1] * x + w[5] * y + w[9] * z + w[13], Z = w[2] * x + w[6] * y + w[10] * z + w[14];
        let nx = 0, ny = 1, nz = 0; if (nrm) { nrm.getElement(i, a); nx = w[0] * a[0] + w[4] * a[1] + w[8] * a[2]; ny = w[1] * a[0] + w[5] * a[1] + w[9] * a[2]; nz = w[2] * a[0] + w[6] * a[1] + w[10] * a[2]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; }
        let q = [X, -Z, Y], n = [nx, -nz, ny];
        for (let r = 0; r < (it.rot ?? 0); r++) { q = [-q[1], q[0], q[2]]; n = [-n[1], n[0], n[2]]; }
        P.push(q[0] * 1000, q[1] * 1000, q[2] * 1000); N.push(...n);
        if (uv) { uv.getElement(i, a); T.push(a[0], a[1]); } else T.push(0, 0);
      }
      const m = Math.max(0, mats.indexOf(p.getMaterial())), c = idx ? idx.getCount() : pos.getCount();
      for (let i = 0; i < c; i++) I.push(base + (idx ? idx.getScalar(i) : i));
      for (let i = 0; i < c / 3; i++) M.push(m);
    }
  });
  if (it.flat) { ({ P, N, T, I, pic } = await flatten(P, T, I, mats[0].getBaseColorTexture())); M = I.slice(0, I.length / 3).fill(0); }
  let nv = P.length / 3, nt = I.length / 3;
  if (it.scale) for (let i = 0; i < P.length; i++) P[i] *= it.scale;
  // ---- parts: triangles joined by shared points
  const eps = 0.05, key = new Map(), weld = new Int32Array(nv);
  for (let i = 0; i < nv; i++) { const k = `${Math.round(P[i * 3] / eps)},${Math.round(P[i * 3 + 1] / eps)},${Math.round(P[i * 3 + 2] / eps)}`; let j = key.get(k); if (j === undefined) { j = i; key.set(k, i); } weld[i] = j; }
  const par = Int32Array.from({ length: nv }, (_, i) => i), find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  for (let t = 0; t < nt; t++) { const a = find(weld[I[t * 3]]), b = find(weld[I[t * 3 + 1]]), c = find(weld[I[t * 3 + 2]]); par[b] = a; par[find(c)] = find(a); }
  // ---- look of every triangle, from small versions of the textures
  const TM = [];
  for (const m of mats) TM.push({ m, c: pic ? pic : await raw(m.getBaseColorTexture(), 512), o: await raw(m.getMetallicRoughnessTexture(), 256), cf: m.getBaseColorFactor(), mf: m.getMetallicFactor(), rf: m.getRoughnessFactor(), blend: m.getAlphaMode() !== 'OPAQUE' });
  const tri = [], part = new Map();
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]], x = TM[M[t]] ?? TM[0];
    const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]], e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
    const ar = Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2;
    let r = 0, g = 0, bl = 0, al = 0, ro = 0, me = 0;
    for (const [p, q] of [[1 / 3, 1 / 3], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2]]) {
      const u = T[a * 2] * (1 - p - q) + T[b * 2] * p + T[c * 2] * q, v = T[a * 2 + 1] * (1 - p - q) + T[b * 2 + 1] * p + T[c * 2 + 1] * q;
      r += s2l(x.c ? sample(x.c, u, v, 0) : 1) * x.cf[0] / 4; g += s2l(x.c ? sample(x.c, u, v, 1) : 1) * x.cf[1] / 4; bl += s2l(x.c ? sample(x.c, u, v, 2) : 1) * x.cf[2] / 4;
      al += (x.blend ? (x.c ? sample(x.c, u, v, 3) : 1) * x.cf[3] : 1) / 4; ro += (x.o ? sample(x.o, u, v, 1) : 1) * x.rf / 4; me += (x.o ? sample(x.o, u, v, 2) : 1) * x.mf / 4;
    }
    const q = { ar, r, g, b: bl, al, ro, me, part: find(weld[a]) }; tri.push(q);
    const s = part.get(q.part) ?? { ar: 0, r: 0, g: 0, b: 0, al: 0, ro: 0, me: 0, n: 0 }; for (const k of ['r', 'g', 'b', 'al', 'ro', 'me']) s[k] += q[k] * ar; s.ar += ar; s.n++; part.set(q.part, s);
  }
  // ---- groups of parts that look the same (or of triangles, when a part has several materials)
  const units = []; const byPart = it.by !== 'tri', byMat = it.by === 'mat';
  if (byMat) { for (let i = 0; i < mats.length; i++) units.push({ k: i, ar: 1, r: 0, g: 0, b: 0, al: 1, ro: 0, me: 0 }); }
  else if (byPart) for (const [k, s] of part) { const a = Math.max(1e-9, s.ar); units.push({ k, ar: s.ar, r: s.r / a, g: s.g / a, b: s.b / a, al: s.al / a, ro: s.ro / a, me: s.me / a }); }
  else tri.forEach((q, t) => units.push({ k: t, ...q }));
  const feat = (u) => { const [L, A, B] = lab(u.r, u.g, u.b); return [L * (it.wl ?? 0.6), A * 1.4, B * 1.4, u.ro * (it.wr ?? 25), u.me * (it.wm ?? 45), u.al * 60]; };
  const F = units.map(feat), want = it.k ?? it.slots.length, W = units.map((u) => u.ar);
  // k-means with starting points far apart, weighted by area
  let C = [F[W.indexOf(Math.max(...W))]]; const d2 = (a, b) => a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0);
  while (C.length < want) { let bi = -1, bd = 0; F.forEach((f, i) => { const d = Math.min(...C.map((c) => d2(f, c))) * Math.sqrt(W[i]); if (d > bd) { bd = d; bi = i; } }); if (bi < 0 || Math.min(...C.map((c) => d2(F[bi], c))) < 40) break; C.push(F[bi]); }
  let lab0 = new Int32Array(F.length);
  for (let k = 0; k < 25; k++) {
    F.forEach((f, i) => { let b = 0, bd = Infinity; C.forEach((c, j) => { const d = d2(f, c); if (d < bd) { bd = d; b = j; } }); lab0[i] = b; });
    C = C.map((c, j) => { const s = new Array(c.length).fill(0); let w = 0; F.forEach((f, i) => { if (lab0[i] === j) { f.forEach((v, q) => { s[q] += v * W[i]; }); w += W[i]; } }); return w ? s.map((v) => v / w) : c; });
  }
  let slot;
  if (byMat) { // the slot of a material is the first of the names that fits it
    const of = mats.map((m) => { const j = (it.names ?? ['.']).findIndex((r) => new RegExp(r, 'i').test(m.getName())); return j < 0 ? 0 : j; });
    C = it.slots.map(() => [0]); slot = tri.map((_, t) => of[M[t]]);
  } else { const slotOf = new Map(units.map((u, i) => [u.k, lab0[i]])); slot = tri.map((q, t) => slotOf.get(byPart ? q.part : t)); }
  const lo = [0, 1, 2].map((k) => P.reduce((m, v, i) => (i % 3 === k ? Math.min(m, v) : m), Infinity)), hi = [0, 1, 2].map((k) => P.reduce((m, v, i) => (i % 3 === k ? Math.max(m, v) : m), -Infinity));
  // ---- slots in order of area, their mean look
  const area = C.map(() => 0); slot.forEach((s, t) => { area[s] += tri[t].ar; });
  let order = C.map((_, i) => i).filter((i) => area[i] > 0); if (!byMat) order.sort((a, b) => area[b] - area[a]);
  const rank = new Map(order.map((s, i) => [s, it.merge && !byMat ? it.merge[i] : i])); const S = slot.map((s) => rank.get(s));
  order = [...new Set(rank.values())].sort((a, b) => a - b);
  if (order.length !== it.slots.length) console.log('  !', it.id, order.length, 'slots found,', it.slots.length, 'named');
  const info = order.map((_, k) => { const m = { ar: 0, r: 0, g: 0, b: 0, al: 0, ro: 0, me: 0 }; S.forEach((s, t) => { if (s === k) { for (const q of ['r', 'g', 'b', 'al', 'ro', 'me']) m[q] += tri[t][q] * tri[t].ar; m.ar += tri[t].ar; } }); for (const q of ['r', 'g', 'b', 'al', 'ro', 'me']) m[q] /= m.ar; return m; });
  // ---- one picture for all materials: a material with textures gets a column (two of them) or a quarter
  const usedBy = mats.map((_, i) => S.some((s, t) => M[t] === i && !/glass|mirror/.test(fam[s])));
  const tex = mats.map((m, i) => i).filter((i) => usedBy[i] && (mats[i].getBaseColorTexture() || mats[i].getNormalTexture()));
  if (tex.length > 4) throw new Error(it.id + ' has too many materials');
  const cells = mats.map((m, i) => { const k = tex.indexOf(i); if (k < 0) return null; if (tex.length === 1) return { m, x: 0, y: 0, w: 1, h: 1 }; return tex.length === 2 ? { m, x: k / 2, y: 0, w: 0.5, h: 1 } : { m, x: (k % 2) / 2, y: (k >> 1) / 2, w: 0.5, h: 0.5 }; });
  if (mats.length > 1) {
    const vm = new Int32Array(nv).fill(-1); for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) vm[I[t * 3 + k]] = M[t];
    let out1 = 0; const cl = (v) => { if (v < -0.01 || v > 1.01) out1++; return Math.min(0.998, Math.max(0.002, v)); };
    for (let i = 0; i < nv; i++) { const c = cells[vm[i]]; if (!c) { T[i * 2] = T[i * 2 + 1] = 0; continue; } T[i * 2] = c.x + cl(T[i * 2]) * c.w; T[i * 2 + 1] = c.y + cl(T[i * 2 + 1]) * c.h; }
    if (out1) console.log('  !', it.id, out1, 'texture points outside their picture');
  }
  // ---- place: centred across and in depth, bottom at 0 (hanging things: top at the item's top)
  const cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  for (let i = 0; i < nv; i++) { P[i * 3] -= cx; P[i * 3 + 1] -= cy; P[i * 3 + 2] -= lo[2]; }
  // ---- points at the same place of the picture with nearly the same direction become one (soft edges stay soft, and the
  // triangles around them can be joined)
  if (it.soft ?? 40) {
    const lim = Math.cos(((it.soft ?? 40) * Math.PI) / 180), at = new Map(), to = new Int32Array(nv);
    for (let i = 0; i < nv; i++) {
      const k = `${Math.round(P[i * 3] * 20)},${Math.round(P[i * 3 + 1] * 20)},${Math.round(P[i * 3 + 2] * 20)},${Math.round(T[i * 2] * 4096)},${Math.round(T[i * 2 + 1] * 4096)}`, l = at.get(k) ?? [];
      const g = l.find((q) => { const s = Math.hypot(...q.n); return (q.n[0] * N[i * 3] + q.n[1] * N[i * 3 + 1] + q.n[2] * N[i * 3 + 2]) / s > lim; });
      if (g) { g.n[0] += N[i * 3]; g.n[1] += N[i * 3 + 1]; g.n[2] += N[i * 3 + 2]; to[i] = g.i; } else { l.push({ i, n: [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]] }); at.set(k, l); to[i] = i; }
    }
    for (const l of at.values()) for (const g of l) { const s = Math.hypot(...g.n) || 1; N[g.i * 3] = g.n[0] / s; N[g.i * 3 + 1] = g.n[1] / s; N[g.i * 3 + 2] = g.n[2] / s; }
    for (let i = 0; i < I.length; i++) I[i] = to[I[i]];
  }
  // ---- fewer triangles, slot by slot
  const pos = Float32Array.from(P), scale = MeshoptSimplifier.getScale(pos, 3);
  const attr = new Float32Array(nv * 5); for (let i = 0; i < nv; i++) { attr.set([N[i * 3], N[i * 3 + 1], N[i * 3 + 2], T[i * 2], T[i * 2 + 1]], i * 5); }
  // one vertex per place, normal and texture point
  const idx32 = Uint32Array.from(I), whole = nt, goal = it.tris ?? 6000, parts = [], lods = [];
  // seams of the picture are kept where possible (2 = may move along the seam only)
  const seam = new Uint8Array(nv); { const at = new Map(); for (let i = 0; i < nv; i++) { const k = weld[i], l = at.get(k); if (!l) at.set(k, [i]); else l.push(i); } for (const l of at.values()) if (l.some((i) => Math.abs(T[i * 2] - T[l[0] * 2]) + Math.abs(T[i * 2 + 1] - T[l[0] * 2 + 1]) > 1e-3)) for (const i of l) seam[i] = 2; }
  const wn = it.wn ?? 0.1, wu = it.wu ?? 0.08, run = (index, target, err, lock, flags) => MeshoptSimplifier.simplifyWithAttributes(index, pos, 3, attr, 5, [wn, wn, wn, wu, wu], lock, target, err / scale, flags)[0];
  const thin = (index, target, err, far) => {
    if (index.length <= target) return index;
    let r = run(index, target, err, null, far ? ['Prune'] : []);
    if (r.length > target * 1.15) r = run(index, target, err, seam, far ? ['Permissive', 'Prune'] : ['Permissive']);
    if (r.length > target * 1.5 && (far || it.sloppy)) r = run(index, target, err * 2, null, ['Permissive', 'Prune']);
    return r;
  };
  let used = 0;
  for (let k = 0; k < order.length; k++) {
    const own = []; for (let t = 0; t < nt; t++) if (S[t] === k) own.push(idx32[t * 3], idx32[t * 3 + 1], idx32[t * 3 + 2]);
    const share = own.length / 3 / whole, want0 = Math.max(120, Math.round(goal * Math.max(share, Math.min(0.2, 0.7 * info[k].ar / info.reduce((a, b) => a + b.ar, 0))))) * 3;
    const a = thin(Uint32Array.from(own), want0, it.err ?? 2.5), b = thin(a, Math.max(60, Math.round(a.length / 3 * 0.25)) * 3, it.err1 ?? 14, true);
    parts.push(a); lods.push(b); used += a.length / 3;
  }
  // ---- vertices in the order they are used
  const map = new Map(), vlist = [], push = (i) => { let j = map.get(i); if (j === undefined) { j = vlist.length; map.set(i, j); vlist.push(i); } return j; };
  // identical vertices (same place, normal, uv) become one
  const vk = new Map(), same = (i) => { const k = `${Math.round(P[i * 3] * 10)},${Math.round(P[i * 3 + 1] * 10)},${Math.round(P[i * 3 + 2] * 10)},${Math.round(N[i * 3] * 60)},${Math.round(N[i * 3 + 1] * 60)},${Math.round(N[i * 3 + 2] * 60)},${Math.round(T[i * 2] * 8192)},${Math.round(T[i * 2 + 1] * 8192)}`; const j = vk.get(k); if (j !== undefined) return j; vk.set(k, i); return i; };
  const tidy = (l) => { const o = []; for (let i = 0; i < l.length; i += 3) { const a = same(l[i]), b = same(l[i + 1]), c = same(l[i + 2]); if (a !== b && b !== c && a !== c) o.push(a, b, c); } return Uint32Array.from(o); };
  const cached = (l) => { if (!l.length) return l; const c = l.slice(); const m = new Map(), back = []; for (let i = 0; i < c.length; i++) { let j = m.get(c[i]); if (j === undefined) { j = back.length; m.set(c[i], j); back.push(c[i]); } c[i] = j; } const [remap] = MeshoptEncoder.reorderMesh(c, true, true); const inv = new Uint32Array(remap.length); for (let i = 0; i < back.length; i++) if (remap[i] !== 0xffffffff) inv[remap[i]] = back[i]; return c.map((v) => inv[v]); };
  const ranges = [], all = [];
  const put = (l) => { const s = all.length; for (const i of l) all.push(push(i)); return [s, all.length - s]; };
  parts.forEach((l, k) => { ranges.push({ a: put(cached(tidy(l))) }); }); lods.forEach((l, k) => { ranges[k].b = put(cached(tidy(l))); });
  const n = vlist.length; if (n > 65535) throw new Error(it.id + ' too many vertices ' + n);
  // ---- pictures: colour; and, one above the other in one grey picture, normal x, normal y, roughness
  const tz = it.tex ?? 1024, blobs = {};
  const atlas = async (get) => { // the pictures of all materials in their cells
    if (!cells.some((c) => c && get(c.m))) return null;
    const px = Buffer.alloc(tz * tz * 4, 255);
    for (const c of cells) {
      const t = c && get(c.m); if (!t) continue;
      const w = Math.round(c.w * tz), h = Math.round(c.h * tz), x0 = Math.round(c.x * tz), y0 = Math.round(c.y * tz);
      const d = await sharp(t.getImage(), { limitInputPixels: false }).ensureAlpha().resize(w, h, { kernel: 'lanczos3', fit: 'fill' }).raw().toBuffer();
      for (let y = 0; y < h; y++) d.copy(px, ((y0 + y) * tz + x0) * 4, y * w * 4, (y + 1) * w * 4);
    }
    return px;
  };
  const cT = pic ? null : await atlas((m) => m.getBaseColorTexture()), nT = await atlas((m) => m.getNormalTexture()), oT = await atlas((m) => m.getMetallicRoughnessTexture());
  let holes = 0; if (cT && mats.some((m) => m.getAlphaMode() !== 'OPAQUE')) for (let i = 3; i < cT.length; i += 4) if (cT[i] < 128) holes++;
  const cut = holes > tz * tz * 0.01, max = it.kb ?? (tz >= 1024 ? 84 : tz >= 768 ? 52 : 30);
  if (pic) { let holesP = 0; for (let i = 3; i < pic.px.length; i += 4) if (!pic.px[i]) holesP++; blobs.cut = holesP > pic.w * pic.h * 0.004; blobs.c = await fit(pic.px, pic.w, pic.h, 4, 1024, pic.h / pic.w, it.kb ?? 110, 82); }
  else if (cT) {
    let px = cT, ch = 4;
    if (!cut) { ch = 3; px = Buffer.alloc(tz * tz * 3); for (let i = 0; i < tz * tz; i++) { px[i * 3] = cT[i * 4]; px[i * 3 + 1] = cT[i * 4 + 1]; px[i * 3 + 2] = cT[i * 4 + 2]; } }
    blobs.c = await fit(px, tz, tz, ch, tz, 1, cut ? max * 1.6 : max, 80);
  }
  if (!pic && (nT || oT)) {
    const g = Buffer.alloc(tz * tz * 3, 128), n2 = tz * tz;
    if (nT) for (let i = 0; i < n2; i++) { const x = nT[i * 4] / 127.5 - 1, y = nT[i * 4 + 1] / 127.5 - 1, z = nT[i * 4 + 2] / 127.5 - 1, l = Math.hypot(x, y, z) || 1; g[i] = Math.round((x / l + 1) * 127.5); g[n2 + i] = Math.round((y / l + 1) * 127.5); }
    if (oT) for (let i = 0; i < n2; i++) g[2 * n2 + i] = oT[i * 4 + 1];
    blobs.n = await fit(g, tz, tz * 3, 1, tz, 3, max, 74);
  }
  // ---- geometry: small whole numbers, as differences, high and low bytes apart
  const q16 = (v, a, r) => Math.max(0, Math.min(65535, Math.round(((v - a) / (r || 1)) * 65535)));
  const L = [-size[0] / 2, -size[1] / 2, 0]; let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity; for (const i of vlist) { u0 = Math.min(u0, T[i * 2]); u1 = Math.max(u1, T[i * 2]); v0 = Math.min(v0, T[i * 2 + 1]); v1 = Math.max(v1, T[i * 2 + 1]); }
  const cols = [0, 1, 2].map((k) => vlist.map((i) => q16(P[i * 3 + k], L[k], size[k]))); cols.push(vlist.map((i) => q16(T[i * 2], u0, u1 - u0)), vlist.map((i) => q16(T[i * 2 + 1], v0, v1 - v0)));
  const oct = vlist.map((i) => { let x = N[i * 3], y = N[i * 3 + 1], z = N[i * 3 + 2]; const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= s; y /= s; if (z < 0) { const a = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1), b = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = a; y = b; } return [Math.round((x + 1) * 127.5), Math.round((y + 1) * 127.5)]; });
  const bytes = []; const pushAll = (...ls) => { for (const l of ls) for (const v of l) bytes.push(v); }; const zz = (v) => (v < 0 ? -2 * v - 1 : 2 * v);
  for (const c of cols) { const hiB = [], loB = []; let p = 0; for (const v of c) { let d = v - p; p = v; if (d > 32767) d -= 65536; if (d < -32768) d += 65536; const z = zz(d) & 0xffff; hiB.push(z >> 8); loB.push(z & 255); } pushAll(hiB, loB); }
  for (const k of [0, 1]) { let p = 0; for (const o of oct) { const d = ((o[k] - p + 384) & 255) - 128; p = o[k]; bytes.push(zz(d) & 255); } }
  { const hiB = [], loB = []; let top = 0; for (const i of all) { const d = top - i; if (i === top) top++; const z = zz(d) & 0xffff; hiB.push(z >> 8); loB.push(z & 255); } pushAll(hiB, loB); }
  const geo = zlib.deflateRawSync(Buffer.from(bytes), { level: 9 });
  const head = { v: 1, id: it.id, size: (it.size ?? size).map((v) => +v.toFixed(1)), ...(cut || blobs.cut ? { cut: 1 } : {}), n, i: all.length, uv: [u0, v0, u1 - u0, v1 - v0].map((v) => +v.toFixed(6)), slots: ranges.map((r, k) => ({ a: r.a, b: r.b, c: hex([info[k].r, info[k].g, info[k].b]), ro: +info[k].ro.toFixed(3), me: +info[k].me.toFixed(3), al: +info[k].al.toFixed(3) })) };
  let off = 0; const chunks = []; const add = (b) => { const o = [off, b.length]; chunks.push(b); off += b.length; return o; };
  head.geo = add(geo); if (blobs.c) head.c = [...add(blobs.c.data), blobs.c.w, blobs.c.h]; if (blobs.n) head.nr = [...add(blobs.n.data), blobs.n.w, blobs.n.h];
  const js = Buffer.from(JSON.stringify(head)), h = Buffer.alloc(8); h.write('ACM1', 0); h.writeUInt32LE(js.length, 4);
  fs.writeFileSync(path.join(out, it.id + '.acm'), Buffer.concat([h, js, ...chunks]));
  const kb = (b) => (b / 1024).toFixed(0);
  console.log(`${it.id.padEnd(22)} ${nt}→${used} (${head.slots.reduce((a, s) => a + s.b[1] / 3, 0)}) tris ${n}v  geo ${kb(geo.length)}K col ${blobs.c ? kb(blobs.c.data.length) : '-'}K nr ${blobs.n ? kb(blobs.n.data.length) : '-'}K  ${size.map((v) => v.toFixed(0)).join('×')}  parts ${part.size}  slots ${head.slots.map((s, k) => `${s.c}/${s.ro.toFixed(2)}/${s.me.toFixed(2)}/${s.al < 0.99 ? 'a' + s.al : ''}(${(100 * info[k].ar / info.reduce((a, b) => a + b.ar, 0)).toFixed(0)}%)`).join(' ')}  ${Date.now() - t0}ms`);
}
