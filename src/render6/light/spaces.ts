// 6.1: the enclosed spaces of a building, as light sees them: which place of the plan belongs to which space, found from
// the walls themselves (rooms do not have to be marked), and an even grid of points in every space at which the light
// is worked out (see bake.ts). Pure arithmetic, no three.js.

import type { Sheet } from './cloth';
import type { Vec2 } from '../../geometry/vec';

/** An opening that one can walk or look through: the light of the two spaces goes over smoothly here. */
export interface Gate { c: Vec2; /** Along the wall and across it. */ u: Vec2; n: Vec2; /** Half its width and half the thickness of the wall, mm. */ hw: number; t: number }

export interface SpaceLevel {
  /** Height of the floor, and of the ceiling above it, mm. */
  z: number; h: number;
  /** Outlines and axes of the walls. Doors and windows count as wall. */
  walls: { poly: Vec2[]; a: Vec2; b: Vec2 }[];
  /** Outlines of the rooms: used where the walls leave a side open. */
  rooms: Vec2[][];
  gates: Gate[];
}

export interface Space { id: number; level: number; x0: number; y0: number; x1: number; y1: number; /** mm² */ area: number }

export interface SpaceMap {
  /** Corner of the first cell, size of a cell (mm) and number of cells. */
  x: number; y: number; cell: number; w: number; h: number;
  /** From the lowest to the highest. */
  levels: { z: number; h: number }[];
  /** The space of every cell, level after level (0 = outside). Cells in walls belong to the nearest space. */
  id: Uint16Array;
  /** Near a gate: the space on its other side, and how much its light counts here (65535 = all). */
  other: Uint16Array; share: Uint16Array;
  /** The free cell that a cell in a wall goes by (its place in the level; free cells: itself). */
  from: Int32Array;
  spaces: Space[];
}

/** Calls fn for every row of cells whose centres are inside a polygon: row, first and last cell. */
function fill(poly: Vec2[], m: { x: number; y: number; cell: number; w: number; h: number }, fn: (y: number, x0: number, x1: number) => void) {
  let lo = Infinity, hi = -Infinity;
  for (const p of poly) { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); }
  const j0 = Math.max(0, Math.ceil((lo - m.y) / m.cell - 0.5)), j1 = Math.min(m.h - 1, Math.floor((hi - m.y) / m.cell - 0.5));
  const xs: number[] = [];
  for (let j = j0; j <= j1; j++) {
    const y = m.y + (j + 0.5) * m.cell;
    xs.length = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if ((a.y > y) !== (b.y > y)) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const a = Math.max(0, Math.ceil((xs[i] - m.x) / m.cell - 0.5)), b = Math.min(m.w - 1, Math.floor((xs[i + 1] - m.x) / m.cell - 0.5));
      if (a <= b) fn(j, a, b);
    }
  }
}

/** Every cell that a line touches, without diagonal gaps. */
function trace(a: Vec2, b: Vec2, m: { x: number; y: number; cell: number; w: number; h: number }, fn: (i: number) => void) {
  const x = (a.x - m.x) / m.cell, y = (a.y - m.y) / m.cell;
  const ex = (b.x - m.x) / m.cell, ey = (b.y - m.y) / m.cell;
  let i = Math.floor(x), j = Math.floor(y);
  const n = Math.abs(Math.floor(ex) - i) + Math.abs(Math.floor(ey) - j), dx = ex - x, dy = ey - y, si = Math.sign(dx), sj = Math.sign(dy);
  let tx = dx ? ((si > 0 ? i + 1 : i) - x) / dx : Infinity, ty = dy ? ((sj > 0 ? j + 1 : j) - y) / dy : Infinity;
  for (let k = 0; k <= n; k++) {
    if (i >= 0 && j >= 0 && i < m.w && j < m.h) fn(j * m.w + i);
    if (tx < ty) { i += si; tx += Math.abs(1 / dx); } else { j += sj; ty += Math.abs(1 / dy); }
  }
}

const smooth = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

/** How far beyond the wall the light of the next space reaches over a gate, mm. */
const OVER = 450;
/** Smaller spaces (shafts, gaps between two walls) are not worked out, mm². */
const SMALL = 2.5e5;

/** Null: there are no walls at all. fine: size of a cell, mm; most: cells along the longer side. */
export function findSpaces(list: SpaceLevel[], fine = 50, most = 1024): SpaceMap | null {
  const sorted = list.slice().sort((a, b) => a.z - b.z);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of sorted) for (const p of [...l.walls.map((w) => w.poly), ...l.rooms].flat()) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  if (!(x1 > x0) || !(y1 > y0)) return null;
  const cell = Math.max(fine, Math.max(x1 - x0, y1 - y0) / (most - 8)), w = Math.ceil((x1 - x0) / cell) + 6, h = Math.ceil((y1 - y0) / cell) + 6, N = w * h;
  const m = { x: x0 - 3 * cell, y: y0 - 3 * cell, cell, w, h };
  const map: SpaceMap = { ...m, levels: sorted.map(({ z, h: H }) => ({ z, h: H })), id: new Uint16Array(N * sorted.length), other: new Uint16Array(N * sorted.length), share: new Uint16Array(N * sorted.length), from: new Int32Array(N * sorted.length), spaces: [] };
  const wall = new Uint8Array(N), seen = new Uint8Array(N), queue = new Int32Array(N);
  sorted.forEach((l, L) => {
    const id = map.id.subarray(L * N, (L + 1) * N), from = map.from.subarray(L * N, (L + 1) * N);
    wall.fill(0); seen.fill(0);
    for (const q of l.walls) { fill(q.poly, m, (y, a, b) => wall.fill(1, y * w + a, y * w + b + 1)); trace(q.a, q.b, m, (i) => { wall[i] = 1; }); }
    // One connected piece of free cells after the other: first the outside, then what the walls enclose.
    const spread = (start: number, mark: number): number => {
      let head = 0, tail = 0;
      queue[tail++] = start; seen[start] = 1;
      while (head < tail) {
        const i = queue[head++], x = i % w;
        id[i] = mark;
        if (x > 0 && !wall[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; queue[tail++] = i - 1; }
        if (x < w - 1 && !wall[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; queue[tail++] = i + 1; }
        if (i >= w && !wall[i - w] && !seen[i - w]) { seen[i - w] = 1; queue[tail++] = i - w; }
        if (i < N - w && !wall[i + w] && !seen[i + w]) { seen[i + w] = 1; queue[tail++] = i + w; }
      }
      return tail;
    };
    spread(0, 0);
    const enclosed = (n: number) => n * cell * cell >= SMALL;
    const add = () => { const s: Space = { id: map.spaces.length + 1, level: L, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, area: 0 }; map.spaces.push(s); return s.id; };
    for (let i = 0; i < N; i++) if (!wall[i] && !seen[i]) {
      const mark = map.spaces.length + 1, n = spread(i, mark);
      if (enclosed(n)) add(); else for (let k = 0; k < n; k++) { wall[queue[k]] = 1; id[queue[k]] = 0; }
    }
    // A room with an open side: its own outline closes it, if most of it has walls.
    for (const r of l.rooms) {
      let all = 0, open = 0;
      fill(r, m, (y, a, b) => { for (let i = y * w + a; i <= y * w + b; i++) if (!wall[i]) { all++; if (!id[i]) open++; } });
      if (!enclosed(open) || open < all * 0.5) continue;
      let edge = 0, held = 0;
      const turn = r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p.x * q.y - q.x * p.y; }, 0) > 0 ? 1 : -1;
      for (let i = 0; i < r.length; i++) {
        const p = r[i], q = r[(i + 1) % r.length], len = Math.hypot(q.x - p.x, q.y - p.y), n = Math.ceil(len / 100);
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n, out = cell * 1.2 * turn;
          const cx = Math.floor((p.x + (q.x - p.x) * t + ((q.y - p.y) / len) * out - m.x) / cell), cy = Math.floor((p.y + (q.y - p.y) * t - ((q.x - p.x) / len) * out - m.y) / cell);
          edge++; if (cx >= 0 && cy >= 0 && cx < w && cy < h && wall[cy * w + cx]) held++;
        }
      }
      if (held < edge * 0.55) continue;
      const mark = add();
      fill(r, m, (y, a, b) => { for (let i = y * w + a; i <= y * w + b; i++) if (!wall[i] && !id[i]) id[i] = mark; });
    }
    for (let i = 0; i < N; i++) if (!wall[i] && id[i]) {
      const s = map.spaces[id[i] - 1], x = i % w, y = (i - x) / w;
      s.area += cell * cell; s.x0 = Math.min(s.x0, m.x + x * cell); s.x1 = Math.max(s.x1, m.x + (x + 1) * cell); s.y0 = Math.min(s.y0, m.y + y * cell); s.y1 = Math.max(s.y1, m.y + (y + 1) * cell);
    }
    // Every cell in a wall goes by the nearest free cell (the reveal of a window belongs to its room as far as its middle).
    let head = 0, tail = 0;
    for (const inside of [true, false]) for (let i = 0; i < N; i++) if (!wall[i] && !!id[i] === inside) { from[i] = i; const x = i % w; if ((x > 0 && wall[i - 1]) || (x < w - 1 && wall[i + 1]) || (i >= w && wall[i - w]) || (i < N - w && wall[i + w])) queue[tail++] = i; }
    const take = (to: number, i: number) => { if (wall[to] !== 1) return; wall[to] = 2; id[to] = id[i]; from[to] = from[i]; queue[tail++] = to; };
    while (head < tail) {
      const i = queue[head++], x = i % w;
      if (x > 0) take(i - 1, i); if (x < w - 1) take(i + 1, i); if (i >= w) take(i - w, i); if (i < N - w) take(i + w, i);
    }
    const other = map.other.subarray(L * N, (L + 1) * N), share = map.share.subarray(L * N, (L + 1) * N);
    const at = (x: number, y: number) => { const i = Math.floor((x - m.x) / cell), j = Math.floor((y - m.y) / cell); return i < 0 || j < 0 || i >= w || j >= h ? 0 : id[j * w + i]; };
    for (const g of l.gates) {
      const A = at(g.c.x + g.n.x * (g.t + cell * 1.6), g.c.y + g.n.y * (g.t + cell * 1.6)), B = at(g.c.x - g.n.x * (g.t + cell * 1.6), g.c.y - g.n.y * (g.t + cell * 1.6));
      if (!A || !B || A === B) continue;
      const a = g.hw + 250, d = g.t + OVER, P = [[-a, -d], [a, -d], [a, d], [-a, d]].map(([s, t]) => ({ x: g.c.x + g.u.x * s + g.n.x * t, y: g.c.y + g.u.y * s + g.n.y * t }));
      fill(P, m, (y, x0c, x1c) => {
        for (let x = x0c; x <= x1c; x++) {
          const i = y * w + x, own = id[i];
          if (own !== A && own !== B) continue;
          const px = m.x + (x + 0.5) * cell - g.c.x, py = m.y + (y + 0.5) * cell - g.c.y, s = px * g.n.x + py * g.n.y, t = Math.abs(px * g.u.x + py * g.u.y);
          // (On the wrong side of the middle, as in a corner where three rooms meet: left alone.)
          if ((s > 0) !== (own === A) && Math.abs(s) > cell) continue;
          const k = Math.round(65535 * 0.5 * (1 - smooth(Math.abs(s) / d)) * (1 - smooth((t - g.hw) / 250)));
          if (k > share[i]) { share[i] = k; other[i] = own === A ? B : A; }
        }
      });
    }
  });
  return map;
}

/** The space at a point (0 = outside) and the level it is on. tops: height at which each cell of the map ends, mm. */
export function spaceAt(m: SpaceMap, tops: Float32Array, x: number, y: number, z: number): number {
  const i = Math.floor((x - m.x) / m.cell), j = Math.floor((y - m.y) / m.cell);
  if (i < 0 || j < 0 || i >= m.w || j >= m.h) return 0;
  for (let l = m.levels.length - 1; l >= 0; l--) {
    if (z < floorOf(m, l)) continue;
    const k = (l * m.h + j) * m.w + i;
    if (m.id[k] && z < tops[k]) return m.id[k];
  }
  return 0;
}

/** From which height on a level counts, mm: its floor; the lowest one also holds what is sunk into it (a pool, a pit). */
export const floorOf = (m: SpaceMap, level: number) => m.levels[level].z - (level ? 10 : 3000);

/** The ceiling's height for every cell when nothing else is known. */
export function flatTops(m: SpaceMap): Float32Array {
  const N = m.w * m.h, out = new Float32Array(N * m.levels.length);
  m.levels.forEach((l, i) => out.fill(l.z + l.h + 10, i * N, (i + 1) * N));
  return out;
}

export interface Grid {
  space: number;
  /** Points along x, y and z, the first of them (mm), the way from one to the next, and where they start in the list. */
  n: [number, number, number]; o: [number, number, number]; step: [number, number, number]; at: number;
  /** The points behind a curtain of thick cloth in that space (cloth.ts), not those of the space itself. */
  sheet?: Sheet;
}

/**
 * Points of light in every space, about `gap` mm apart (more in a very large building: `most` in all). uneven: spaces
 * where the light changes quickly from the floor to the ceiling (light hidden in the ceiling) have them closer above each other.
 * pts: x, y, z and the space of each point. ok: 0 = the point has no place (it is outside its space).
 */
export function gridsOf(m: SpaceMap, tops: Float32Array, gap = 650, most = 7000, uneven?: Set<number>): { grids: Grid[]; pts: Float32Array; ok: Uint8Array } {
  const N = m.w * m.h, high = new Float32Array(m.spaces.length + 1);
  for (let i = 0; i < m.id.length; i++) if (m.from[i] === i % N && tops[i] > high[m.id[i]]) high[m.id[i]] = tops[i];
  const EDGE = 110, FOOT = 100;
  const plan = (k: number): Grid[] => {
    let at = 0;
    return m.spaces.map((s) => {
      const z = m.levels[s.level].z, H = Math.min(9000, Math.max(600, high[s.id] - 10 - z));
      const along = (len: number, d: number): [number, number] => { const n = Math.max(1, Math.round(len / d)); return [n + 1, len / n]; };
      const [nx, sx] = along(Math.max(100, s.x1 - s.x0 - 2 * EDGE), gap * k), [ny, sy] = along(Math.max(100, s.y1 - s.y0 - 2 * EDGE), gap * k), [nz, sz] = along(H - 2 * FOOT, gap * (uneven?.has(s.id) ? 0.7 : 1.3) * Math.sqrt(k));
      const g: Grid = { space: s.id, n: [nx, ny, nz], o: [s.x0 + EDGE, s.y0 + EDGE, z + FOOT], step: [sx, sy, sz], at };
      at += nx * ny * nz;
      return g;
    });
  };
  const count = (g: Grid[]) => (g.length ? g[g.length - 1].at + g[g.length - 1].n[0] * g[g.length - 1].n[1] * g[g.length - 1].n[2] : 0);
  let grids = plan(1), k = 1;
  while (count(grids) > most && k < 8) grids = plan(k *= 1.15);
  const pts = new Float32Array(count(grids) * 4), ok = new Uint8Array(count(grids));
  for (const g of grids) {
    const L = m.spaces[g.space - 1].level, base = L * N;
    // Is a cell free, of this space, and not right at a wall?
    const free = (x: number, y: number) => x >= 0 && y >= 0 && x < m.w && y < m.h && m.id[base + y * m.w + x] === g.space && m.from[base + y * m.w + x] === y * m.w + x;
    const good = (x: number, y: number) => free(x, y) && free(x - 1, y) && free(x + 1, y) && free(x, y - 1) && free(x, y + 1);
    let i = g.at;
    const R = Math.ceil((Math.max(g.step[0], g.step[1]) * 0.55) / m.cell);
    const [nx, ny, nz] = g.n, base2: number[] = [];
    for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) {
      const x = g.o[0] + a * g.step[0], y = g.o[1] + b * g.step[1], cx = Math.floor((x - m.x) / m.cell), cy = Math.floor((y - m.y) / m.cell);
      let px = x, py = y, cell = -1;
      if (good(cx, cy)) cell = cy * m.w + cx;
      else {
        // In a wall or in another room: the nearest place that is in this one.
        let best = Infinity;
        for (let q = -R; q <= R; q++) for (let p = -R; p <= R; p++) { const d = p * p + q * q; if (d < best && d <= R * R && good(cx + p, cy + q)) { best = d; cell = (cy + q) * m.w + cx + p; px = m.x + (cx + p + 0.5) * m.cell; py = m.y + (cy + q + 0.5) * m.cell; } }
      }
      base2.push(px, py, cell);
    }
    for (let c = 0; c < nz; c++) for (let q = 0; q < nx * ny; q++, i++) {
      const px = base2[q * 3], py = base2[q * 3 + 1], cell = base2[q * 3 + 2];
      let z = g.o[2] + c * g.step[2];
      // (Right under a step, or inside one, there is no place for a point.)
      const top = cell < 0 || tops[base + cell] < m.levels[L].z + 500 ? -Infinity : tops[base + cell] - 90;
      // Under a low part of a sloped ceiling the points move down a little.
      const put = z <= top || z - top < g.step[2] * 0.6;
      if (z > top) z = Math.max(g.o[2], top);
      pts.set([px, py, put ? z : g.o[2], g.space], i * 4);
      ok[i] = top > -Infinity && put ? 1 : 0;
    }
  }
  return { grids, pts, ok };
}

/** Gives the points without light of their own the average of their neighbours, step by step. v: `size` numbers for each point. */
export function fillGaps(g: Grid, v: Float32Array, size: number, ok: Uint8Array) {
  const [nx, ny, nz] = g.n, n = nx * ny * nz, have = ok.slice(g.at, g.at + n);
  if (have.every((k) => k) || !have.some((k) => k)) return;
  const next = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]], sum = new Float32Array(size);
  for (let round = 0; round < nx + ny + nz && have.some((k) => !k); round++) {
    const done: number[] = [];
    for (let c = 0; c < nz; c++) for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) {
      const i = (c * ny + b) * nx + a;
      if (have[i]) continue;
      let k = 0; sum.fill(0);
      for (const [p, q, r] of next) {
        const A = a + p, B = b + q, C = c + r;
        if (A < 0 || B < 0 || C < 0 || A >= nx || B >= ny || C >= nz) continue;
        const j = (C * ny + B) * nx + A;
        if (have[j] !== 1) continue;
        for (let s = 0; s < size; s++) sum[s] += v[(g.at + j) * size + s];
        k++;
      }
      if (k) { for (let s = 0; s < size; s++) v[(g.at + i) * size + s] = sum[s] / k; done.push(i); }
    }
    for (const i of done) have[i] = 1;
    if (!done.length) break;
  }
}
