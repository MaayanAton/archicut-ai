// Writes src/library/designs.json from the list of models (models.mjs) and the cooked files (public/library/models):
// names, sizes, materials with their mean colours, the place of the light in lamps, and the shape of each model as a few
// upright blocks with real outlines. The plan, the sections and the elevations draw those blocks, exactly as they draw the
// parts of every other item, so a chosen model looks the same in 2D and in 3D.
//
//   node scripts/library/index.mjs [debug.svg]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPack } from '../../src/library/pack.ts';
import { MODELS } from './models.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), dir = path.join(here, '../../public/library/models'), G = 240;
/** Items whose outline matters in the plan. The others (cupboards, beds, hanging lamps…) keep the drawing of their kind. */
const SHAPED = /^(sofa|arm|chaise|pouf|bench|coffee|side-|desk|office|dine|chair|stool|vase|pot-|garden|lounger|fire|bistro|cart|wine|bowl|jar|heater|candle|lantern|basket|tote|plant)/;
const LAMP = /^(floor|table|pend|island|chand|ceil|wall|vanity)-/, HANGS = /^(pend|chand|island)-/;

/** Highest and lowest surface over a grid seen from above, with the material seen from each side. */
function columns(p) {
  const [W, D, H] = p.size, k = G / Math.max(W, D), nx = Math.max(4, Math.round(W * k)), ny = Math.max(4, Math.round(D * k)), n = nx * ny;
  const top = new Float32Array(n).fill(-1), low = new Float32Array(n).fill(1e9), st = new Int8Array(n).fill(-1), sl = new Int8Array(n).fill(-1);
  p.slots.forEach((s, q) => {
    for (let t = s.a[0]; t < s.a[0] + s.a[1]; t += 3) {
      const v = [0, 1, 2].map((j) => p.index[t + j]), X = v.map((i) => (p.pos[i * 3] + W / 2) * k), Y = v.map((i) => (p.pos[i * 3 + 1] + D / 2) * k), Z = v.map((i) => p.pos[i * 3 + 2]);
      const put = (x, y, z) => { if (x < 0 || y < 0 || x >= nx || y >= ny) return; const o = y * nx + x; if (z > top[o]) { top[o] = z; st[o] = q; } if (z < low[o]) { low[o] = z; sl[o] = q; } };
      const A = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
      if (Math.abs(A) > 1e-6) for (let y = Math.floor(Math.min(...Y)); y <= Math.max(...Y); y++) for (let x = Math.floor(Math.min(...X)); x <= Math.max(...X); x++) {
        const px = x + 0.5, py = y + 0.5, u = ((px - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (py - Y[0])) / A, w = ((X[1] - X[0]) * (py - Y[0]) - (px - X[0]) * (Y[1] - Y[0])) / A;
        if (u >= -0.001 && w >= -0.001 && u + w <= 1.001) put(x, y, Z[0] * (1 - u - w) + Z[1] * u + Z[2] * w);
      }
      // thin things: along the edges
      for (let j = 0; j < 3; j++) { const i = (j + 1) % 3, m = Math.max(1, Math.ceil(Math.hypot(X[i] - X[j], Y[i] - Y[j]))); for (let s2 = 0; s2 <= m; s2++) { const f = s2 / m; put(Math.floor(X[j] + (X[i] - X[j]) * f), Math.floor(Y[j] + (Y[i] - Y[j]) * f), Z[j] + (Z[i] - Z[j]) * f); } }
    }
  });
  return { nx, ny, top, low, st, sl, H };
}

/** Up to `max` heights that the tops gather around (weighted by area). */
function levels(vals, H, max) {
  const s = Float32Array.from(vals).sort(); let best = null;
  for (let k = 1; k <= max; k++) {
    let c = Array.from({ length: k }, (_, i) => s[Math.floor(((i + 0.5) / k) * s.length)]);
    for (let r = 0; r < 30; r++) { const a = c.map(() => [0, 0]); for (const v of s) { let b = 0; for (let j = 1; j < k; j++) if (Math.abs(v - c[j]) < Math.abs(v - c[b])) b = j; a[b][0] += v; a[b][1]++; } c = c.map((v, j) => (a[j][1] ? a[j][0] / a[j][1] : v)); }
    let e = 0; for (const v of s) e += Math.min(...c.map((q) => (v - q) ** 2)); e = Math.sqrt(e / s.length);
    best = [...new Set(c.map((v) => Math.round(v)))].sort((a, b) => a - b); if (e < Math.max(12, H * 0.045)) break;
  }
  // heights nearer than a tenth of the item are one
  const out = []; for (const v of best) if (out.length && v - out.at(-1) < H * 0.09) out[out.length - 1] = (v + out.at(-1)) / 2; else out.push(v);
  return out;
}

/** Outlines of the cells of a mask, simplified; every outline with the holes in it. Cells smaller than `least` are left out. */
function outlines(m, nx, ny, least, tol) {
  const at = (x, y) => x >= 0 && y >= 0 && x < nx && y < ny && m[y * nx + x] === 1, next = new Map(), loops = [];
  const add = (x0, y0, x1, y1) => { const k = y0 * (nx + 1) + x0, l = next.get(k); if (l) l.push([x1, y1]); else next.set(k, [[x1, y1]]); };
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) if (at(x, y)) { if (!at(x, y - 1)) add(x, y, x + 1, y); if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1); if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1); if (!at(x - 1, y)) add(x, y + 1, x, y); }
  while (next.size) {
    const [k0] = next.keys(); let x = k0 % (nx + 1), y = Math.floor(k0 / (nx + 1)), dx = 0, dy = 0; const l = [];
    for (;;) {
      const k = y * (nx + 1) + x, o = next.get(k); if (!o) break;
      let i = 0; if (o.length > 1) i = Math.max(0, o.findIndex(([a, b]) => dx * (b - y) - dy * (a - x) > 0)); // corners that touch: keep to the same area
      const [a, b] = o[i]; if (o.length > 1) o.splice(i, 1); else next.delete(k);
      l.push([x, y]); dx = a - x; dy = b - y; x = a; y = b;
    }
    loops.push(l);
  }
  const area = (l) => l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
  const outer = [], inner = [];
  for (const l of loops) { const a = area(l); if (Math.abs(a) < least) continue; const s = simple(l, tol); if (s.length >= 3) (a > 0 ? outer : inner).push(s); }
  const inside = (p, l) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i][1] > p[1] !== l[j][1] > p[1] && p[0] < ((l[j][0] - l[i][0]) * (p[1] - l[i][1])) / (l[j][1] - l[i][1]) + l[i][0]) c = !c; return c; };
  return outer.map((o) => ({ o, h: inner.filter((h) => { const c = [h.reduce((s, p) => s + p[0], 0) / h.length, h.reduce((s, p) => s + p[1], 0) / h.length]; return inside(h[0], o) || inside(c, o); }) }));
}

/** Fewer points (Douglas–Peucker on a closed line), then nearly straight-on edges made exactly so. */
function simple(l, tol) {
  const far = (a, b, i, j) => { let m = 0, k = -1; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; for (let q = i + 1; q < j; q++) { const p = l[q % l.length], d = L > 1 || a !== b ? Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L : 0; if (d > m) { m = d; k = q; } } return [m, k]; };
  let i0 = 0, best = -1; const c = [l.reduce((s, p) => s + p[0], 0) / l.length, l.reduce((s, p) => s + p[1], 0) / l.length];
  l.forEach((p, i) => { const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2; if (d > best) { best = d; i0 = i; } });
  let i1 = i0; best = -1; l.forEach((p, i) => { const d = (p[0] - l[i0][0]) ** 2 + (p[1] - l[i0][1]) ** 2; if (d > best) { best = d; i1 = i; } }); if (i1 < i0) i1 += l.length;
  const keep = new Set([i0, i1]), run = (i, j) => { if (j - i < 2) return; const [m, k] = far(l[i % l.length], l[j % l.length], i, j); if (m > tol) { keep.add(k); run(i, k); run(k, j); } };
  run(i0, i1); run(i1, i0 + l.length);
  let r = [...keep].sort((a, b) => a - b).map((i) => [...l[i % l.length]]);
  for (let n = 0; n < 2; n++) r.forEach((p, i) => { const q = r[(i + 1) % r.length], dx = Math.abs(p[0] - q[0]), dy = Math.abs(p[1] - q[1]); if (dx <= 2.2 && dy > 6) p[0] = q[0] = (p[0] + q[0]) / 2; else if (dy <= 2.2 && dx > 6) p[1] = q[1] = (p[1] + q[1]) / 2; });
  r = r.filter((p, i) => { const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length]; return Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) > 1e-6; });
  return r;
}

const median = (a) => { const s = Float32Array.from(a).sort(); return s[s.length >> 1] ?? 0; };
const most = (a) => { const c = new Map(); let b = 0, n = 0; for (const v of a) { const k = (c.get(v) ?? 0) + 1; c.set(v, k); if (k > n) { n = k; b = v; } } return b; };

/** The cable or rod of a hanging lamp: the longest stretch in which the lamp is thin, as parts of its height. */
function cable(p) {
  const [W, D, H] = p.size, N = 200, r = new Float32Array(N), R = Math.max(W, D) / 2;
  for (const s of p.slots) for (let t = s.a[0]; t < s.a[0] + s.a[1]; t += 3) {
    const v = [0, 1, 2].map((j) => p.index[t + j] * 3), z = v.map((i) => p.pos[i + 2]), m = Math.max(1, Math.ceil(((Math.max(...z) - Math.min(...z)) / H) * N * 1.5));
    for (let j = 0; j < 3; j++) { const a = v[j], b = v[(j + 1) % 3]; for (let k = 0; k <= m; k++) { const f = k / m, q = [0, 1, 2].map((c) => p.pos[a + c] * (1 - f) + p.pos[b + c] * f), i = Math.min(N - 1, Math.floor((q[2] / H) * N)); r[i] = Math.max(r[i], Math.hypot(q[0], q[1])); } }
  }
  let best = [0, 0];
  for (let i = 0; i < N; i++) { let j = i; while (j < N && r[j] < Math.max(17, R * 0.09)) j++; if (j - i > best[1] - best[0]) best = [i, j]; i = j; }
  return best[1] - best[0] > N * 0.15 ? best.map((v) => +(v / N).toFixed(3)) : null;
}

/** The blocks of a model: [material, bottom, top, outline, holes…], all in thousandths of the item's size. */
function blocks(p, max) {
  const c = columns(p), { nx, ny, top, low, H } = c, n = nx * ny, cover = []; for (let i = 0; i < n; i++) if (top[i] >= 0) cover.push(i);
  const lv = levels(cover.map((i) => top[i]), H, max); let reg = new Int8Array(n).fill(-1);
  for (const i of cover) { let b = 0; for (let j = 1; j < lv.length; j++) if (Math.abs(top[i] - lv[j]) < Math.abs(top[i] - lv[b])) b = j; reg[i] = b; }
  // specks take the area around them
  for (let r = 0; r < 4; r++) { const o = reg.slice(); for (const i of cover) { const x = i % nx, y = (i / nx) | 0, h = new Int32Array(lv.length); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < nx && Y < ny && reg[Y * nx + X] >= 0) h[reg[Y * nx + X]]++; } let m = reg[i]; for (let j = 0; j < h.length; j++) if (h[j] > h[m]) m = j; o[i] = m; } reg = o; }
  const least = Math.max(5, cover.length * 0.006), out = [], seen = new Uint8Array(n);
  for (const i of cover) { // small islands join the neighbour they touch most
    if (seen[i]) continue; const st = [i], isl = []; seen[i] = 1; const near = new Map();
    while (st.length) { const q = st.pop(), x = q % nx, y = (q / nx) | 0; isl.push(q); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= nx || Y >= ny) continue; const o = Y * nx + X; if (reg[o] === reg[i]) { if (!seen[o]) { seen[o] = 1; st.push(o); } } else if (reg[o] >= 0) near.set(reg[o], (near.get(reg[o]) ?? 0) + 1); } }
    if (isl.length < least * 2.2 && near.size) { const to = [...near].sort((a, b) => b[1] - a[1])[0][0]; for (const q of isl) reg[q] = to; }
  }
  const nz = (v) => Math.round((v / H) * 1000), pt = ([x, y]) => [Math.round((x / nx) * 1000) - 500, Math.round((y / ny) * 1000) - 500], put = (q, z0, z1, mask, l) => { for (const { o, h } of outlines(mask, nx, ny, l, 1.15)) out.push([q, nz(z0), nz(z1), o.flatMap(pt), ...h.map((x) => x.flatMap(pt))]); };
  const legs = [];
  lv.forEach((_, j) => {
    const cells = cover.filter((i) => reg[i] === j); if (cells.length < 4) return;
    const mask = new Uint8Array(n); for (const i of cells) mask[i] = 1;
    const z1 = median(cells.map((i) => top[i])); let z0 = median(cells.map((i) => low[i])); if (z0 < H * 0.05 || z1 - z0 < 4) z0 = z1 - z0 < 4 ? Math.max(0, z1 - 20) : 0;
    put(most(cells.map((i) => c.st[i])), z0, z1, mask, least);
    if (z0 > H * 0.05) { const l = cells.filter((i) => low[i] < H * 0.04); if (l.length > 3) legs.push([z0, l]); }
  });
  for (const [z0, l] of legs) { const mask = new Uint8Array(n); for (const i of l) mask[i] = 1; put(most(l.map((i) => c.sl[i])), 0, z0, mask, 3); }
  return out;
}

const list = [], dbg = [];
for (const m of MODELS) {
  const p = await readPack(new Uint8Array(fs.readFileSync(path.join(dir, m.id + '.acm'))).buffer), [w, d, h] = p.size;
  const e = { id: m.id, k: m.kinds, n: m.label, s: m.slots.map(([f, n], i) => [f, n, p.slots[i].c, p.slots[i].ro, p.slots[i].me]), z: [w, d, h].map((v) => Math.round(v)), t: m.st };
  if (m.side) e.side = 1; if (p.cut) e.cut = 1; if (m.flat) e.flat = 1; if (!m.src.startsWith('B0')) e.ph = 1;
  if (LAMP.test(m.id)) { // the light is in the middle of the shade
    const k = Math.max(0, m.slots.findIndex((s) => s[0] === 'glow')), s = p.slots[k]; let A = 0; const c = [0, 0, 0], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let t = s.a[0]; t < s.a[0] + s.a[1]; t += 3) {
      const q = [0, 1, 2].map((j) => { const i = p.index[t + j] * 3; return [p.pos[i], p.pos[i + 1], p.pos[i + 2]]; }), u = q[1].map((v, i) => v - q[0][i]), v = q[2].map((x, i) => x - q[0][i]), a = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
      A += a; for (let i = 0; i < 3; i++) { c[i] += (a * (q[0][i] + q[1][i] + q[2][i])) / 3; for (const x of q) { lo[i] = Math.min(lo[i], x[i]); hi[i] = Math.max(hi[i], x[i]); } }
    }
    e.l = [+(c[0] / A / w).toFixed(3), +(c[1] / A / d).toFixed(3), +(c[2] / A / h).toFixed(3)];
    // Lamps without a shining part show their bulbs.
    if (m.bulbs?.length) e.l = [0, 1, 2].map((i) => +(m.bulbs.reduce((a, b) => a + b[i], 0) / m.bulbs.length).toFixed(3));
    if (!m.slots.some((s) => s[0] === 'glow')) e.b = m.bulbs ?? [e.l];
    // A shade that lets nothing through: the light goes down only.
    if (e.b?.length && /^(metal|concrete|stone)$/.test(m.slots[0][0])) e.dn = 1;
    const c2 = HANGS.test(m.id) ? m.hang ?? cable(p) : null; if (c2) e.hang = c2; // only the cable gets longer or shorter
  }
  if (SHAPED.test(m.id) && !m.flat) { e.p = blocks(p, /^(vase|pot|bowl|jar|candle|pouf|plant)/.test(m.id) ? 2 : 4); }
  list.push(e); dbg.push(e);
}
const file = path.join(here, '../../src/library/designs.json');
fs.writeFileSync(file, '[\n' + list.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n');
console.log(list.length, 'models,', (fs.statSync(file).size / 1024).toFixed(0), 'KB; blocks', list.reduce((a, x) => a + (x.p?.length ?? 0), 0), 'points', list.reduce((a, x) => a + (x.p ?? []).reduce((b, q) => b + q.slice(3).reduce((s, l) => s + l.length / 2, 0), 0), 0));
if (process.argv[2]) { // the plan of every model, to look at
  const S = 150, cols = 12, L = dbg.filter((x) => x.p), FC = ['#9db7e0', '#e8b98f', '#a5d3a8'];
  const one = (x, i) => { const [w, d] = x.z, k = (S - 26) / Math.max(w, d), P = (l) => { let s = ''; for (let j = 0; j < l.length; j += 2) s += `${j ? 'L' : 'M'}${((l[j] / 1000) * w * k).toFixed(1)} ${((-l[j + 1] / 1000) * d * k).toFixed(1)}`; return s + 'Z'; }; return `<g transform="translate(${(i % cols) * S + S / 2},${Math.floor(i / cols) * S + S / 2 - 6})">${[...x.p].sort((a, b) => a[2] - b[2]).map((q) => `<path d="${q.slice(3).map(P).join('')}" fill="${FC[q[0]] ?? '#ccc'}" fill-rule="evenodd" stroke="#222" stroke-width=".8"/>`).join('')}<text y="${S / 2 - 2}" text-anchor="middle" font-size="10" font-family="sans-serif">${x.id}</text></g>`; };
  fs.writeFileSync(process.argv[2], `<svg xmlns="http://www.w3.org/2000/svg" width="${cols * S}" height="${Math.ceil(L.length / cols) * S}"><rect width="100%" height="100%" fill="#fff"/>${L.map(one).join('')}</svg>`);
}
