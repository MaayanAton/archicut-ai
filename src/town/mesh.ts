// 6.1: the triangles of a house of the neighbourhood (form.ts), in three levels of detail: 0 far away (walls with windows
// in them), 1 (openings with depth, frames, sills, railings), 2 near and in the final render (profiles, slats, bars,
// gutters, real roof tiles). One mesh per kind of surface; the colours are in the corners, so that all houses of a street
// share a few materials. Plain numbers in, triangles out; mm in the house's frame.

import type { Vec2 } from '../geometry/vec';
import { v2 } from '../geometry/vec';
import { TILE, type RoofKind } from '../materials/roofTile';
import { coverRoof } from '../render6/roof/cover';
import { signedArea, triangulate } from '../site/poly';
import { type Block, type Face, type Form, type Hole, outline, type Rail, ROOF_T, type Skin, type Slope, spring, wingWidth } from './form';

/** The kinds of surfaces: each is one material. */
export type Stuff = 'plaster' | 'stone' | 'wood' | 'timber' | 'flat' | 'metal' | 'gloss' | 'roof' | 'tiles' | 'gravel' | 'window' | 'glass' | 'haze' | 'glow' | 'lamp'
  /** Gardens: canvas and cushions, fire, water, earth, sand, and the finish that was chosen for the piece. */
  | 'cloth' | 'fire' | 'water' | 'earth' | 'sand' | 'spray' | 'own'
  /** A lamp with another light: its colour and strength, or 'off'. */
  | `lamp:${string}`;
export type Detail = 0 | 1 | 2;
/** What is painted: the skins of the house, and the parts of its openings. */
export type Coat = Skin | 'frame' | 'door' | 'gate' | 'lamp';
/** Linear colours. */
export type Paints = Record<Coat, [number, number, number]>;

const STUFF: Record<Coat, Stuff> = {
  wall: 'plaster', wall2: 'plaster', white: 'plaster', slab: 'plaster', stone: 'stone', wood: 'wood', roof: 'roof', gravel: 'gravel', trim: 'flat', metal: 'metal', dark: 'flat', panel: 'gloss', cloth: 'flat', shutter: 'flat',
  frame: 'flat', door: 'flat', gate: 'flat', lamp: 'glow',
};

export class Sheet { pos: number[] = []; nor: number[] = []; /** mm on the surface; the windows: their place in the picture of windows. */ uv: number[] = []; col: number[] = []; idx: number[] = [] }
export type HouseMesh = Partial<Record<Exclude<Stuff, `lamp:${string}`>, Sheet>> & { [own: `lamp:${string}`]: Sheet };

type V3 = [number, number, number];
const cross = (a: V3, b: V3, c: V3): V3 => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; };
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** How deep the windows and doors lie in the walls, and the widths of their profiles. */
const DEEP = 150, FRAME = 60, BAR = 90;
/** The picture of windows: cells in a row, rows (see windows.ts). */
export const CELLS = 4;

class Builder {
  readonly out: HouseMesh = {};
  private paint: Paints;
  private k: Detail;
  constructor(paint: Paints, detail: Detail) { this.paint = paint; this.k = detail; }

  sheet(s: Stuff): Sheet { return (this.out[s] ??= new Sheet()); }

  /** A flat face that looks along n; its corners go around it. shade: per corner; uv: per corner, in the units of its sheet. */
  face(coat: Coat, p: V3[], n: V3, o: { shade?: number[] | number; uv?: [number, number][]; stuff?: Stuff; soft?: V3[]; color?: V3 } = {}) {
    const s = this.sheet(o.stuff ?? STUFF[coat]), c = o.color ?? this.paint[coat], at = s.pos.length / 3, x = cross(p[0], p[1], p[2]), turn = x[0] * n[0] + x[1] * n[1] + x[2] * n[2] < 0;
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), up = Math.abs(n[2]) > 0.75;
    p.forEach((q, i) => {
      const k = typeof o.shade === 'number' ? o.shade : (o.shade?.[i] ?? 1), m = o.soft?.[i] ?? n;
      s.pos.push(q[0], q[1], q[2]); s.nor.push(m[0], m[1], m[2]); s.col.push(c[0] * k, c[1] * k, c[2] * k);
      if (o.uv) s.uv.push(o.uv[i][0], o.uv[i][1]); else if (up) s.uv.push(q[0], q[1]); else s.uv.push(ay >= ax ? (n[1] < 0 ? q[0] : -q[0]) : n[0] > 0 ? q[1] : -q[1], q[2]);
    });
    for (let i = 1; i + 1 < p.length; i++) turn ? s.idx.push(at, at + i + 1, at + i) : s.idx.push(at, at + i, at + i + 1);
  }

  box(coat: Coat, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, o: { shade?: number; skip?: string } = {}) {
    if (x1 <= x0 || y1 <= y0 || z1 <= z0) return;
    const s = o.skip ?? '', q = { shade: o.shade ?? 1 };
    if (!s.includes('s')) this.face(coat, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], q);
    if (!s.includes('n')) this.face(coat, [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]], [0, 1, 0], q);
    if (!s.includes('e')) this.face(coat, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0], q);
    if (!s.includes('w')) this.face(coat, [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]], [-1, 0, 0], q);
    if (!s.includes('t')) this.face(coat, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], q);
    if (!s.includes('b') && z0 > 5) this.face(coat, [[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]], [0, 0, -1], q);
  }

  // ---- walls and what is in them

  block(b: Block) {
    for (const f of ['s', 'e', 'n', 'w'] as Face[]) this.side(b, f);
    const { x0, y0, x1, y1, z1 } = b, e = b.edge ?? 0, t = 200;
    if (b.top) {
      if (e) {
        const z = z1 - e, i: V3[] = [[x0 + t, y0 + t, z], [x1 - t, y0 + t, z], [x1 - t, y1 - t, z], [x0 + t, y1 - t, z]], up = (p: V3): V3 => [p[0], p[1], z1];
        this.face(b.top, i, [0, 0, 1]);
        const n: V3[] = [[0, 1, 0], [-1, 0, 0], [0, -1, 0], [1, 0, 0]], o: V3[] = [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
        for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; this.face(b.skin === 'stone' ? 'stone' : 'white', [i[k], i[j], up(i[j]), up(i[k])], n[k], { shade: 0.93 }); this.face('slab', [o[k], o[j], up(i[j]), up(i[k])], [0, 0, 1]); }
      } else this.face(b.top, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
    }
    if (b.under) this.face('white', [[x0, y0, b.z0], [x1, y0, b.z0], [x1, y1, b.z0], [x0, y1, b.z0]], [0, 0, -1]);
  }

  private side(b: Block, f: Face) {
    const along = f === 's' || f === 'n', a0 = along ? b.x0 : b.y0, a1 = along ? b.x1 : b.y1, n: V3 = f === 's' ? [0, -1, 0] : f === 'n' ? [0, 1, 0] : f === 'e' ? [1, 0, 0] : [-1, 0, 0], T: V3 = along ? [1, 0, 0] : [0, 1, 0];
    // A place on this side: along it, its height, and how deep in the wall.
    const at = (a: number, z: number, d = 0): V3 => (f === 's' ? [a, b.y0 + d, z] : f === 'n' ? [a, b.y1 - d, z] : f === 'e' ? [b.x1 - d, a, z] : [b.x0 + d, a, z]);
    const holes = [...b.holes[f].filter((h) => h.kind !== 'through' || f === 's'), ...(f === 'n' ? b.holes.s.filter((h) => h.kind === 'through') : [])];
    const skin = b.sides?.[f] ?? b.skin, arcs = this.k === 0 ? 4 : this.k === 1 ? 8 : 16, foot = b.z0 < 1 && this.k > 0 ? 380 : 0;
    const us = [a0, a1], zs = [b.z0, b.z1];
    for (const h of holes) { us.push(h.a, h.b); zs.push(h.z0, h.z1); if (h.arch) { us.push((h.a + h.b) / 2); zs.push(spring(h)); } }
    if (foot) zs.push(b.z0 + foot);
    if (b.base) zs.push(b.z0 + b.base.h);
    const sort = (l: number[], lo: number, hi: number) => l.filter((v) => v >= lo && v <= hi).sort((p, q) => p - q).filter((v, i, m) => i === 0 || v - m[i - 1] > 0.5), U = sort(us, a0, a1), Z = sort(zs, b.z0, b.z1);
    // Rain and dust: walls are a little darker near the ground.
    const dust = (z: number) => (foot ? 0.8 + 0.2 * Math.min(1, (z - b.z0) / foot) : 1), coat = (z: number): Coat => (b.base && z < b.z0 + b.base.h ? b.base.skin : skin);
    for (let j = 0; j + 1 < Z.length; j++) for (let i = 0; i + 1 < U.length; i++) {
      const u = (U[i] + U[i + 1]) / 2, z = (Z[j] + Z[j + 1]) / 2;
      if (holes.some((h) => u > h.a && u < h.b && z > h.z0 && z < h.z1)) continue;
      const lo = dust(Z[j]), hi = dust(Z[j + 1]);
      this.face(coat(z), [at(U[i], Z[j]), at(U[i + 1], Z[j]), at(U[i + 1], Z[j + 1]), at(U[i], Z[j + 1])], n, { shade: [lo, lo, hi, hi] });
    }
    for (const h of holes) {
      const line = outline(h, arcs);
      if (h.arch) {
        // Between the round top and the wall over it.
        const m = (h.a + h.b) / 2;
        for (let i = 1; i + 2 < line.length; i++) { const p = line[i], q = line[i + 1], c = (p[0] + q[0]) / 2 < m ? h.a : h.b; this.face(coat(h.z1), [at(c, h.z1), at(p[0], p[1]), at(q[0], q[1])], n); }
        for (const c of [h.a, h.b]) if (h.z1 - line[Math.round((line.length - 1) / 2)][1] > 1) this.face(coat(h.z1), [at(c, h.z1), at(m, h.z1), at(m, line[Math.round((line.length - 1) / 2)][1])], n);
      }
      if (h.kind === 'through') { if (f === 's') this.reveal(line, b.y1 - b.y0, at, T, skin, true); continue; }
      this.opening(h, line, at, n, T, f, skin);
    }
  }

  /** The sides of a hole, from the face of the wall inwards. */
  private reveal(line: [number, number][], deep: number, at: (a: number, z: number, d?: number) => V3, T: V3, coat: Coat, open = false) {
    const c = [(line[0][0] + line[line.length - 1][0]) / 2, (line[0][1] + Math.max(...line.map((p) => p[1]))) / 2];
    for (let i = 0; i < line.length - (open ? 1 : 0); i++) {
      const p = line[i], q = line[(i + 1) % line.length], sill = i === line.length - 1; let na = -(q[1] - p[1]), nz = q[0] - p[0]; const l = Math.hypot(na, nz) || 1; na /= l; nz /= l;
      if (na * (c[0] - p[0]) + nz * (c[1] - p[1]) < 0) { na = -na; nz = -nz; }
      this.face(sill ? 'slab' : coat, [at(p[0], p[1]), at(q[0], q[1]), at(q[0], q[1], deep), at(p[0], p[1], deep)], [T[0] * na, T[1] * na, nz], { shade: [1, 1, 0.82, 0.82] });
    }
  }

  private opening(h: Hole, line: [number, number][], at: (a: number, z: number, d?: number) => V3, n: V3, T: V3, f: Face, skin: Coat) {
    const k = this.k, w = h.b - h.a, H = h.z1 - h.z0, turn = f === 'n' || f === 'w', L = Math.max(1, h.leaves ?? 1);
    // The picture of what is behind the glass.
    const cell = Math.min(CELLS * CELLS - 1, Math.floor(h.look * CELLS * CELLS)), cu = cell % CELLS, cv = Math.floor(cell / CELLS), m = 0.03;
    const uv = (a: number, z: number): [number, number] => { const s = (a - h.a) / w, t = (z - h.z0) / H; return [(cu + m + (1 - 2 * m) * (turn ? 1 - s : s)) / CELLS, (cv + m + (1 - 2 * m) * t) / CELLS]; };
    const pane = (l: [number, number][], d: number) => { const p = l.length > 4 ? l.slice() : l; this.face('dark', p.map(([a, z]) => at(a, z, d)), n, { stuff: 'window', uv: p.map(([a, z]) => uv(a, z)), color: [1, 1, 1] }); };
    if (k === 0) { if (h.kind === 'window') pane(line, 0); else this.face(h.kind === 'door' ? 'door' : 'gate', line.map(([a, z]) => at(a, z)), n); return; }
    const deep = h.kind === 'garage' ? DEEP + 30 : DEEP;
    this.reveal(line, deep, at, T, skin === 'wood' ? 'wood' : skin);
    /** A flat bar on the plane of the opening; with its sides when it is near. */
    const bar = (coat: Coat, a0: number, z0: number, a1: number, z1: number, d: number, thick: number, shade = 1) => {
      this.face(coat, [at(a0, z0, d), at(a1, z0, d), at(a1, z1, d), at(a0, z1, d)], n, { shade });
      if (k < 2 || thick <= 0) return;
      const e = d + thick;
      this.face(coat, [at(a0, z0, d), at(a0, z1, d), at(a0, z1, e), at(a0, z0, e)], [-T[0], -T[1], 0], { shade: shade * 0.9 }); this.face(coat, [at(a1, z0, d), at(a1, z1, d), at(a1, z1, e), at(a1, z0, e)], [T[0], T[1], 0], { shade: shade * 0.9 });
      this.face(coat, [at(a0, z1, d), at(a1, z1, d), at(a1, z1, e), at(a0, z1, e)], [0, 0, 1], { shade }); this.face(coat, [at(a0, z0, d), at(a1, z0, d), at(a1, z0, e), at(a0, z0, e)], [0, 0, -1], { shade: shade * 0.8 });
    };
    /** The frame along the outline of the opening. */
    const ring = (coat: Coat, width: number, d: number, thick: number) => {
      const c = (h.a + h.b) / 2, inner = line.map(([a, z], i): [number, number] => {
        if (!h.arch) return [a < c ? a + width : a - width, z < (h.z0 + h.z1) / 2 ? z + width : z - width];
        if (i === 0 || i === line.length - 1) return [a < c ? a + width : a - width, z + width];
        const rx = w / 2, rz = h.z1 - spring(h), t = Math.atan2((z - spring(h)) / rz, (a - c) / rx); return [c + Math.cos(t) * (rx - width), spring(h) + Math.sin(t) * (rz - width)];
      });
      for (let i = 0; i < line.length; i++) {
        const j = (i + 1) % line.length, p = line[i], q = line[j], P = inner[i], Q = inner[j];
        this.face(coat, [at(p[0], p[1], d), at(q[0], q[1], d), at(Q[0], Q[1], d), at(P[0], P[1], d)], n);
        if (k === 2 && thick > 0) { let na = -(Q[1] - P[1]), nz = Q[0] - P[0]; const l = Math.hypot(na, nz) || 1; na /= l; nz /= l; const mz = (h.z0 + h.z1) / 2; if (na * (c - P[0]) + nz * (mz - P[1]) < 0) { na = -na; nz = -nz; } this.face(coat, [at(P[0], P[1], d), at(Q[0], Q[1], d), at(Q[0], Q[1], d + thick), at(P[0], P[1], d + thick)], [T[0] * na, T[1] * na, nz], { shade: 0.88 }); }
      }
    };
    /** Top of the opening at a place along it. */
    const topAt = (a: number) => { if (!h.arch) return h.z1; const s = (a - (h.a + h.b) / 2) / (w / 2); return spring(h) + (h.z1 - spring(h)) * Math.sqrt(Math.max(0, 1 - s * s)); };

    if (h.kind === 'garage') {
      const n5 = 5, hh = H / n5;
      if (k === 1) bar('gate', h.a, h.z0, h.b, h.z1, deep, 0);
      else for (let i = 0; i < n5; i++) { const z = h.z0 + i * hh; bar('gate', h.a, z + 8, h.b, z + hh - 8, deep, 14); this.face('dark', [at(h.a, z - 8, deep + 14), at(h.b, z - 8, deep + 14), at(h.b, z + 8, deep + 14), at(h.a, z + 8, deep + 14)], n, { shade: 0.6 }); }
      ring('gate', 50, deep - 25, 25);
      return;
    }
    if (h.kind === 'door') {
      const wide = w > 1250, c = (h.a + h.b) / 2, hx = wide ? c + 70 : h.b - FRAME - 80;
      ring('frame', FRAME, deep - 40, 40);
      this.face('door', line.map(([a, z]) => at(a, z, deep)), n);
      if (k === 2) {
        for (const [a0, a1] of wide ? [[h.a + FRAME, c - 4], [c + 4, h.b - FRAME]] : [[h.a + FRAME, h.b - FRAME]]) for (const [z0, z1] of [[0.1, 0.42], [0.5, 0.86]]) {
          // Raised fields.
          const x0 = a0 + 130, x1 = a1 - (wide ? 110 : 170); if (x1 - x0 < 120) continue;
          bar('door', x0, h.z0 + H * z0, x1, Math.min(h.z0 + H * z1, topAt(x0) - 110, topAt(x1) - 110), deep - 14, 14, 1.04);
        }
        if (wide) bar('dark', c - 4, h.z0 + FRAME, c + 4, h.z1 - FRAME, deep - 2, 0, 0.5);
      }
      bar('metal', hx - 14, h.z0 + 850, hx + 14, h.z0 + 1250, deep - 55, 30);
      return;
    }

    // ---- a window
    const glass = deep + 45, inset = FRAME - 10;
    ring('frame', FRAME, deep, 45);
    if (h.arch || L === 1) {
      const c = (h.a + h.b) / 2;
      pane(line.map(([a, z], i): [number, number] => (h.arch && i > 0 && i < line.length - 1 ? [c + (a - c) * (1 - inset / (w / 2)), spring(h) + (z - spring(h)) * (1 - inset / (h.z1 - spring(h)))] : [a < c ? a + inset : a - inset, z < (h.z0 + h.z1) / 2 ? z + inset : z - inset])), glass);
    } else for (let i = 0; i < L; i++) {
      const a0 = h.a + (i ? (w * i) / L : inset), a1 = i < L - 1 ? h.a + (w * (i + 1)) / L : h.b - inset;
      pane([[a0, h.z0 + inset], [a0, h.z1 - inset], [a1, h.z1 - inset], [a1, h.z0 + inset]], glass);
    }
    for (let i = 1; i < L; i++) { const a = h.a + (w * i) / L; bar('frame', a - BAR / 2, h.z0 + FRAME, a + BAR / 2, topAt(a) - FRAME, deep + 5, 40); }
    if (h.bar) { const z = h.z0 + H * h.bar; bar('frame', h.a + FRAME, z - 35, h.b - FRAME, z + 35, deep + 8, 37); }
    if (h.shut) {
      // A rolling shutter, down to its share of the height.
      const z = h.z1 - h.shut * (H - 30), d = deep - 45, a0 = h.a + 25, a1 = h.b - 25, slat = 55;
      if (k === 1 || h.arch) { if (!h.arch) bar('trim', a0, z, a1, h.z1, d, 0, 0.95); } else {
        for (let t = z + 70; t < h.z1; t += slat) { const e = Math.min(h.z1, t + slat); this.face('trim', [at(a0, t, d - 5), at(a1, t, d - 5), at(a1, e, d + 5), at(a0, e, d + 5)], unit([n[0], n[1], 0.18]), { shade: [1, 1, 0.8, 0.8] }); this.face('trim', [at(a0, t, d - 5), at(a1, t, d - 5), at(a1, t, d + 6), at(a0, t, d + 6)], [0, 0, -1], { shade: 0.5 }); }
        bar('trim', a0, z, a1, z + 70, d - 8, 20, 0.9);
      }
    }
    // A stone sill outside, but not where one walks through.
    if (H < 2250) {
      const a0 = h.a - 60, a1 = h.b + 60, z = h.z0, o = -45, t = 45;
      this.face('slab', [at(a0, z - t, o), at(a1, z - t, o), at(a1, z, o), at(a0, z, o)], n);
      this.face('slab', [at(a0, z, o), at(a1, z, o), at(a1, z, 5), at(a0, z, 5)], [0, 0, 1]);
      if (k === 2) { this.face('slab', [at(a0, z - t, o), at(a1, z - t, o), at(a1, z - t, 0), at(a0, z - t, 0)], [0, 0, -1], { shade: 0.7 }); for (const [a, s] of [[a0, -1], [a1, 1]]) this.face('slab', [at(a, z - t, o), at(a, z, o), at(a, z, 0), at(a, z - t, 0)], [T[0] * s, T[1] * s, 0]); }
    }
    if (h.arch && skin === 'stone') this.surround(h, line, at, n, T);
    if (h.wings) this.wings(h, at, n, T);
  }

  /** Cut stones around a round-topped opening. */
  private surround(h: Hole, line: [number, number][], at: (a: number, z: number, d?: number) => V3, n: V3, T: V3) {
    const w = (h.b - h.a) / 2, c = (h.a + h.b) / 2, s = spring(h), rz = h.z1 - s, g = 170, out = line.map(([a, z], i): [number, number] => {
      if (i === 0 || i === line.length - 1) return [a < c ? a - g : a + g, z];
      const t = Math.atan2((z - s) / rz, (a - c) / w); return [c + Math.cos(t) * (w + g), s + Math.sin(t) * (rz + g)];
    });
    for (let i = 0; i + 1 < line.length; i++) {
      const p = line[i], q = line[i + 1], P = out[i], Q = out[i + 1], tone = this.k === 2 && i % 2 ? 1.06 : 1.13;
      this.face('stone', [at(p[0], p[1], -22), at(q[0], q[1], -22), at(Q[0], Q[1], -22), at(P[0], P[1], -22)], n, { shade: tone });
      if (this.k < 2) continue;
      let na = -(Q[1] - P[1]), nz = Q[0] - P[0]; const l = Math.hypot(na, nz) || 1; na /= l; nz /= l; if (na * (P[0] - c) + nz * (P[1] - (h.z0 + s) / 2) < 0) { na = -na; nz = -nz; }
      this.face('stone', [at(P[0], P[1], -22), at(Q[0], Q[1], -22), at(Q[0], Q[1], 0), at(P[0], P[1], 0)], [T[0] * na, T[1] * na, nz], { shade: 1.05 }); this.face('stone', [at(p[0], p[1], -22), at(q[0], q[1], -22), at(q[0], q[1], 0), at(p[0], p[1], 0)], [-T[0] * na, -T[1] * na, -nz], { shade: 0.95 });
    }
  }

  /** Wooden shutters, open, on both sides of a window. */
  private wings(h: Hole, at: (a: number, z: number, d?: number) => V3, n: V3, T: V3) {
    const w = wingWidth(h), z0 = h.z0 + 10, z1 = (h.arch ? spring(h) + (h.z1 - spring(h)) * 0.55 : h.z1) - 10, near = -20, far = -62;
    for (const [a0, a1] of [[h.a - w - 25, h.a - 25], [h.b + 25, h.b + w + 25]]) {
      const F = (p: V3[], m: V3, shade = 1) => this.face('shutter', p, m, { shade }), e = 65;
      F([at(a0, z0, far), at(a0, z0, near), at(a0, z1, near), at(a0, z1, far)], [-T[0], -T[1], 0], 0.85); F([at(a1, z0, far), at(a1, z0, near), at(a1, z1, near), at(a1, z1, far)], [T[0], T[1], 0], 0.85); F([at(a0, z1, far), at(a1, z1, far), at(a1, z1, near), at(a0, z1, near)], [0, 0, 1]);
      if (this.k < 2) { F([at(a0, z0, far), at(a1, z0, far), at(a1, z1, far), at(a0, z1, far)], n, 0.92); continue; }
      const m = (z0 + z1) / 2;
      for (const [u0, v0, u1, v1] of [[a0, z0, a0 + e, z1], [a1 - e, z0, a1, z1], [a0 + e, z0, a1 - e, z0 + e], [a0 + e, z1 - e, a1 - e, z1], [a0 + e, m - e / 2, a1 - e, m + e / 2]]) F([at(u0, v0, far), at(u1, v0, far), at(u1, v1, far), at(u0, v1, far)], n);
      for (const [lo, hi] of [[z0 + e, m - e / 2], [m + e / 2, z1 - e]]) { const c = Math.max(1, Math.round((hi - lo) / 62)), t = (hi - lo) / c; for (let i = 0; i < c; i++) F([at(a0 + e, lo + i * t, far + 6), at(a1 - e, lo + i * t, far + 6), at(a1 - e, lo + (i + 1) * t, far + 30), at(a0 + e, lo + (i + 1) * t, far + 30)], unit([n[0], n[1], 0.4]), 0.86); }
    }
  }

  // ---- roofs

  /** The slopes with their under sides and edges; `tiles`: covered with tiles that are really there. */
  roofs(f: Form, kind: RoofKind | null, tile: { tw: number; th: number }) {
    if (!f.roofs.length) return;
    const list = f.roofs.map((r) => ({ poly: r.outer, holes: r.holes, top: { c: r.slope.c, cx: r.slope.cx, cy: r.slope.cy }, thick: ROOF_T }));
    const cover = this.k === 2 && kind ? coverRoof(list, TILE[kind], { ...tile, detail: 1, seed: 5 + Math.round(f.w) % 90 }) : null;
    if (cover) {
      const s = this.sheet('tiles'), at = s.pos.length / 3, c = this.paint.roof;
      for (const v of cover.pos) s.pos.push(v);
      for (const v of cover.nor) s.nor.push(v);
      for (const v of cover.uv) s.uv.push(v);
      for (let i = 0; i < cover.col.length; i++) s.col.push(cover.col[i] * c[i % 3]);
      for (const i of cover.idx) s.idx.push(at + i);
    }
    f.roofs.forEach((r, i) => {
      const S = r.slope, z = (p: Vec2, d = 0) => S.c + S.cx * p.x + S.cy * p.y - d, t = Math.hypot(S.cx, S.cy), l = Math.hypot(1, t), n: V3 = [-S.cx / l, -S.cy / l, 1 / l], sink = cover?.sink[i] ?? 0;
      // Along the slope: u level, v upwards, both in mm on it.
      const E = v2(S.cx / (t || 1), S.cy / (t || 1)), uv = (p: Vec2): [number, number] => [p.x * E.y - p.y * E.x, (p.x * E.x + p.y * E.y) * l], poly = signedArea(r.outer) > 0 ? r.outer : r.outer.slice().reverse();
      const flat = (down: boolean) => { for (const q of r.holes.length ? withHoles(poly, r.holes) : triangulate(poly).map((k) => k.map((j) => poly[j]))) this.face(down ? 'white' : 'roof', q.map((p): V3 => [p.x, p.y, z(p, down ? ROOF_T : sink)]), down ? [-n[0], -n[1], -n[2]] : n, down ? { shade: 0.95 } : { uv: q.map(uv) }); };
      flat(false); flat(true);
      poly.forEach((a, k) => {
        const b = poly[(k + 1) % poly.length], m = v2((a.x + b.x) / 2, (a.y + b.y) / 2), d = Math.hypot(b.x - a.x, b.y - a.y); if (d < 1) return;
        const o = v2((b.y - a.y) / d, -(b.x - a.x) / d), q = v2(m.x + o.x * 5, m.y + o.y * 5);
        if (f.roofs.some((s, j) => j !== i && Math.abs(s.slope.c + s.slope.cx * m.x + s.slope.cy * m.y - z(m)) < 40 && inside(q, s.outer))) return;
        this.face('trim', [[a.x, a.y, z(a, ROOF_T)], [b.x, b.y, z(b, ROOF_T)], [b.x, b.y, z(b, sink)], [a.x, a.y, z(a, sink)]], [o.x, o.y, 0]);
        // A gutter along the low edge.
        if (this.k > 0 && o.x * E.x + o.y * E.y < -0.98 && t > 0.1) this.gutter(a, b, o, z(m, 60));
      });
    });
    if (!cover && this.k > 0) for (const [x0, y0, z0, x1, y1, z1] of f.ridges) this.ridge([x0, y0, z0], [x1, y1, z1]);
  }

  private gutter(a: Vec2, b: Vec2, o: Vec2, z: number) {
    const g = 110, h = 90, P = (p: Vec2, d: number, y: number): V3 => [p.x + o.x * d, p.y + o.y * d, z + y], up: V3 = [0, 0, 1];
    this.face('trim', [P(a, g, -h), P(b, g, -h), P(b, g, 0), P(a, g, 0)], [o.x, o.y, 0]); this.face('trim', [P(a, 0, -h), P(b, 0, -h), P(b, g, -h), P(a, g, -h)], [0, 0, -1], { shade: 0.8 });
    this.face('dark', [P(a, 0, -20), P(b, 0, -20), P(b, g, -20), P(a, g, -20)], up);
  }

  /** The bent tiles on a ridge or a hip. */
  private ridge(a: V3, b: V3) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 50) return;
    const s: V3 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l, 0], w = 135, up = 55, dn = 45, line = (p: V3): V3[] => [[p[0] - s[0] * w, p[1] - s[1] * w, p[2] - dn], [p[0] - s[0] * w * 0.5, p[1] - s[1] * w * 0.5, p[2] + up * 0.72], [p[0], p[1], p[2] + up], [p[0] + s[0] * w * 0.5, p[1] + s[1] * w * 0.5, p[2] + up * 0.72], [p[0] + s[0] * w, p[1] + s[1] * w, p[2] - dn]], A = line(a), B = line(b);
    const N = [-1, -0.55, 0, 0.55, 1].map((k): V3 => unit([s[0] * k, s[1] * k, 1 - Math.abs(k) * 0.6]));
    for (let i = 0; i < 4; i++) this.face('roof', [A[i], A[i + 1], B[i + 1], B[i]], unit([N[i][0] + N[i + 1][0], N[i][1] + N[i + 1][1], N[i][2] + N[i + 1][2]]), { soft: [N[i], N[i + 1], N[i + 1], N[i]], uv: [[0, i * 70], [0, i * 70 + 70], [l, i * 70 + 70], [l, i * 70]], shade: 0.94 });
  }

  // ---- small things

  rail(r: Rail) {
    for (let i = 0; i + 1 < r.pts.length; i++) {
      const [x0, y0] = r.pts[i], [x1, y1] = r.pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0); if (l < 60) continue;
      const t = v2((x1 - x0) / l, (y1 - y0) / l), o: V3 = [t.y, -t.x, 0], P = (a: number, d: number, z: number): V3 => [x0 + t.x * a + o[0] * d, y0 + t.y * a + o[1] * d, r.z + z];
      /** A bar along the railing. */
      const long = (a0: number, a1: number, z0: number, z1: number, d: number, coat: Coat) => {
        const N: V3 = [-o[0], -o[1], 0];
        this.face(coat, [P(a0, d, z0), P(a1, d, z0), P(a1, d, z1), P(a0, d, z1)], o); this.face(coat, [P(a0, -d, z0), P(a1, -d, z0), P(a1, -d, z1), P(a0, -d, z1)], N);
        this.face(coat, [P(a0, -d, z1), P(a1, -d, z1), P(a1, d, z1), P(a0, d, z1)], [0, 0, 1]);
        if (this.k === 2) { this.face(coat, [P(a0, -d, z0), P(a1, -d, z0), P(a1, d, z0), P(a0, d, z0)], [0, 0, -1]); this.face(coat, [P(a0, -d, z0), P(a0, d, z0), P(a0, d, z1), P(a0, -d, z1)], [-t.x, -t.y, 0]); this.face(coat, [P(a1, -d, z0), P(a1, d, z0), P(a1, d, z1), P(a1, -d, z1)], [t.x, t.y, 0]); }
      };
      const thin = (z0: number, z1: number, stuff: Stuff) => { for (const s of [1, -1]) this.face('dark', [P(20, s * 6, z0), P(l - 20, s * 6, z0), P(l - 20, s * 6, z1), P(20, s * 6, z1)], [o[0] * s, o[1] * s, 0], { stuff, color: [1, 1, 1] }); };
      if (r.kind === 'glass') { long(0, l, r.h - 40, r.h, 22, 'metal'); long(0, l, 0, 90, 25, 'metal'); thin(80, r.h - 38, 'glass'); continue; }
      long(-18, l + 18, r.h - 40, r.h, 22, 'dark');
      if (this.k < 2) { thin(60, r.h - 40, 'haze'); if (this.k) long(0, l, 80, 110, 12, 'dark'); continue; }
      long(0, l, 80, 112, 15, 'dark');
      const n = Math.max(1, Math.round(l / 115));
      for (let k = 0; k <= n; k++) { const a = (l * k) / n, post = k === 0 || k === n || k % 12 === 0, w = post ? 20 : 7; long(a - w, a + w, post ? 0 : 112, r.h - 40, w, 'dark'); }
    }
  }

  rod(x: number, y: number, z0: number, z1: number, r: number, coat: Coat) {
    const n = [7, 12, 24][this.k], c = (i: number): V3 => { const t = (i / n) * Math.PI * 2; return [Math.cos(t), Math.sin(t), 0]; };
    for (let i = 0; i < n; i++) {
      const a = c(i), b = c(i + 1), p = (q: V3, z: number): V3 => [x + q[0] * r, y + q[1] * r, z];
      this.face(coat, [p(a, z0), p(b, z0), p(b, z1), p(a, z1)], unit([a[0] + b[0], a[1] + b[1], 0]), { soft: [a, b, b, a], uv: [[(i / n) * 6.283 * r, z0], [((i + 1) / n) * 6.283 * r, z0], [((i + 1) / n) * 6.283 * r, z1], [(i / n) * 6.283 * r, z1]] });
      this.face(coat, [p(a, z1), p(b, z1), [x, y, z1]], [0, 0, 1]);
    }
  }

  tank(t: Form['tanks'][number]) {
    const n = [8, 14, 24][this.k], c = (i: number): V3 => { const a = (i / n) * Math.PI * 2; return [0, Math.cos(a), Math.sin(a)]; };
    for (let i = 0; i < n; i++) {
      const a = c(i), b = c(i + 1), p = (q: V3, x: number): V3 => [x, t.y + q[1] * t.r, t.z + q[2] * t.r];
      this.face('white', [p(a, t.x0), p(b, t.x0), p(b, t.x1), p(a, t.x1)], unit([0, a[1] + b[1], a[2] + b[2]]), { soft: [a, b, b, a], stuff: 'flat' });
      this.face('white', [p(a, t.x0), p(b, t.x0), [t.x0, t.y, t.z]], [-1, 0, 0], { stuff: 'flat' }); this.face('white', [p(a, t.x1), p(b, t.x1), [t.x1, t.y, t.z]], [1, 0, 0], { stuff: 'flat' });
    }
  }

  /** Collectors of a solar water heater: dark glass in a metal frame. */
  tilt(t: Form['tilts'][number]) {
    const s = (t.z1 - t.z0) / (t.y1 - t.y0), n = unit([0, -s, 1]), Z = (y: number) => t.z0 + (y - t.y0) * s, P = (x: number, y: number, d = 0): V3 => [x, y, Z(y) + d], g = 45, th = 85;
    const m = Math.max(1, Math.round((t.x1 - t.x0) / 1050));
    this.face('metal', [P(t.x0, t.y0), P(t.x1, t.y0), P(t.x1, t.y1), P(t.x0, t.y1)], n);
    for (let i = 0; i < m; i++) { const a = t.x0 + ((t.x1 - t.x0) * i) / m + g, b = t.x0 + ((t.x1 - t.x0) * (i + 1)) / m - g; this.face('panel', [P(a, t.y0 + g, 6), P(b, t.y0 + g, 6), P(b, t.y1 - g, 6), P(a, t.y1 - g, 6)], n); }
    this.face('metal', [P(t.x0, t.y0, -th), P(t.x1, t.y0, -th), P(t.x1, t.y0), P(t.x0, t.y0)], [0, -1, 0]); this.face('metal', [P(t.x0, t.y1, -th), P(t.x1, t.y1, -th), P(t.x1, t.y1), P(t.x0, t.y1)], [0, 1, 0]);
    this.face('metal', [P(t.x0, t.y0, -th), P(t.x0, t.y1, -th), P(t.x0, t.y1), P(t.x0, t.y0)], [-1, 0, 0]); this.face('metal', [P(t.x1, t.y0, -th), P(t.x1, t.y1, -th), P(t.x1, t.y1), P(t.x1, t.y0)], [1, 0, 0]);
    this.face('metal', [P(t.x0, t.y0, -th), P(t.x1, t.y0, -th), P(t.x1, t.y1, -th), P(t.x0, t.y1, -th)], [0, s / Math.hypot(1, s), -1 / Math.hypot(1, s)]);
  }
}

function inside(p: Vec2, l: Vec2[]): boolean { let r = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i].y > p.y !== l[j].y > p.y && p.x < ((l[j].x - l[i].x) * (p.y - l[i].y)) / (l[j].y - l[i].y) + l[i].x) r = !r; return r; }
/** A polygon with holes as triangles: each hole is joined to the outline by a cut. */
function withHoles(outer: Vec2[], holes: Vec2[][]): Vec2[][] {
  let p = outer.slice();
  for (const h0 of holes) {
    const h = signedArea(h0) > 0 ? h0.slice().reverse() : h0;
    let best = Infinity, a = 0, b = 0;
    p.forEach((q, i) => h.forEach((s, j) => { const d = (q.x - s.x) ** 2 + (q.y - s.y) ** 2; if (d < best) { best = d; a = i; b = j; } }));
    p = [...p.slice(0, a + 1), ...h.slice(b), ...h.slice(0, b + 1), ...p.slice(a)];
  }
  return triangulate(p).map((t) => t.map((i) => p[i]));
}

/** What the tiles of a roof are, for real ones (detail 2). */
export interface Tiles { kind: RoofKind; tw: number; th: number }

/** A house as triangles. */
export function houseMesh(f: Form, paint: Paints, detail: Detail, tiles: Tiles | null = null): HouseMesh {
  const m = new Builder(paint, detail);
  for (const b of f.blocks) m.block(b);
  for (const b of f.bits) if (b.from <= detail) m.box(b.skin, b.x0, b.y0, b.z0, b.x1, b.y1, b.z1);
  for (const r of f.rods) if (r.from <= detail) m.rod(r.x, r.y, r.z0, r.z1, r.r, r.skin);
  for (const r of f.rails) m.rail(r);
  for (const t of f.tanks) m.tank(t);
  for (const t of f.tilts) m.tilt(t);
  for (const g of f.gables) {
    const l = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y), n: V3 = [(g.b.y - g.a.y) / l, -(g.b.x - g.a.x) / l, 0];
    m.face(g.skin, [[g.a.x, g.a.y, g.z], [g.b.x, g.b.y, g.z], [(g.a.x + g.b.x) / 2, (g.a.y + g.b.y) / 2, g.top]], n);
  }
  m.roofs(f, tiles?.kind ?? null, tiles ?? { tw: 205, th: 345 });
  if (detail > 0) for (const [x, y, z] of f.lamps) { m.box('dark', x - 45, y - 60, z - 110, x + 45, y + 70, z + 110); m.box('lamp', x - 30, y - 66, z - 85, x + 30, y - 60, z + 85); }
  return m.out;
}

/** Slope of a roof on the drawings: its steepest direction. */
export const downhill = (s: Slope) => { const l = Math.hypot(s.cx, s.cy) || 1; return v2(-s.cx / l, -s.cy / l); };
