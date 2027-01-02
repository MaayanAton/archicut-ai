// 6.1: the building as the light in its rooms sees it: the plain blocks of the model (not the detailed furniture) with
// the average colour of every finish, and the ground around. Light that comes back from surfaces is so soft that it does
// not notice more, and so a whole house is worked out in the background in about a second.

import type { BPrim, BSolid } from '../../building/model';
import type { Vec2 } from '../../geometry/vec';
import { solidFaces, solidKey } from '../../building/three';
import { averageOf, PAINT, through } from '../../materials/average';
import { linear, type RGB } from '../../surface/compose';
import { MAT, packInst, packMats, type TraceMat, type TraceScene } from '../../tracer/core';
import { GLASS } from '../../tracer/extract';
import type { GroundHole } from '../groundHoles';

/** The part of the scene that stays the same whatever the hour is and whichever lamps are lit. */
export type BakeShape = Omit<TraceScene, 'lamps' | 'portals' | 'env' | 'sun' | 'inside'>;

export interface Ground { /** Height of the ground, mm, and its colour (linear). */ z: number; color: RGB; /** The building, mm: the ground is left out here when `below` (it has a floor under the ground). */ x0: number; y0: number; x1: number; y1: number; below: boolean; holes: GroundHole[] }

interface Piece { pos: Float32Array; mat: string; m: TraceMat }
const pieces = new Map<string, Piece[]>();

/** How a surface answers light. soft: cloth that lets some light through (curtains). */
function matOf(color: string, role: string, tex: Parameters<typeof averageOf>[0] | undefined, glass: string | undefined, soft: boolean): TraceMat {
  if (glass === 'mirror') return { base: [0.8, 0.82, 0.83], rough: 0.9, spec: 0 };
  if (role === 'glass' || role === 'railing') {
    const g = GLASS[(role === 'glass' && glass) || 'clear'] ?? GLASS.clear, c = linear(color);
    return { base: g.tint ? c.map((v) => Math.sqrt(0.15 + 0.85 * v)) as RGB : g.t, rough: g.rough, f0: g.f0, flags: MAT.GLASS | (g.rough > 0.1 ? MAT.FROST : 0) };
  }
  const a = tex ? averageOf(tex) : { color: linear(color), clear: 0, rough: 0.8, metal: 0 };
  // (All of the light that comes back, also the little that every surface mirrors.)
  const base = a.color.map((v) => (a.metal > 0.5 ? v : v * PAINT * 0.98 + 0.025)) as RGB, m: TraceMat = { base, rough: 0.9, spec: 0 };
  if (role === 'screen') return { ...m, opacity: 0.34, flags: MAT.ALPHA };
  if (role === 'lamp') return { ...m, trans: 0.5 };
  // The blocks are closed: light meets every pane and every piece of cloth twice.
  if (a.clear > 0.02) return { ...m, opacity: 1 - Math.sqrt(a.clear), flags: MAT.ALPHA, ...(soft ? { trans: through(true) } : {}) };
  if (!soft) return m;
  const t = through(false), two = base.map((v) => { const T = v * t, r = (v * (1 - t)) / (1 + T); return [r, Math.sqrt(T * (1 - r * r))]; }), sum = (k: number) => two[0][k] + two[1][k] + two[2][k];
  return { ...m, base: two.map(([r, q]) => Math.min(0.97, r + q)) as RGB, trans: sum(1) / (sum(0) + sum(1)) };
}

const size = (p: Vec2[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a.x * b.y - b.x * a.y; }, 0));
/** The legs of a table or a chair: the model has them as a thin fence around an empty middle, but one sees through between them. */
const isFrame = (p: BPrim) => p.t === 'prism' && !!p.holes?.length && p.holes.reduce((s, h) => s + size(h), 0) > size(p.poly) * 0.5 && p.z1.c - p.z0.c > 100;

/** Bars and posts of railings: light passes between them. */
const isThin = (p: BPrim) => (p.t === 'cyl' ? p.r < 15 : p.role === 'frame' && size(p.poly) < 2000);

function piecesOf(s: BSolid, soft: boolean): Piece[] {
  const key = `${soft ? 's' : ''}${solidKey(s)}`, hit = pieces.get(key);
  if (hit) return hit;
  if (s.lofts) s = { ...s, prims: s.prims.filter((p) => !isThin(p)) };
  const by = new Map<string, { pos: number[]; m: TraceMat }>(), frames = s.type === 'furniture' ? s.prims.filter(isFrame) : [];
  for (const airy of frames.length ? [false, true] : [false]) solidFaces(frames.length ? { ...s, prims: airy ? frames : s.prims.filter((p) => !isFrame(p)) } : s, (pos, color, role, tex, glass) => {
    let m = matOf(color, role, tex, glass, soft);
    if (airy && !m.flags) m = { ...m, opacity: 0.15, flags: MAT.ALPHA };
    const k = [m.flags ?? 0, m.opacity ?? 1, m.trans ?? 0, m.f0 ?? 0, m.rough, ...m.base.map((v) => v.toFixed(3))].join('|'), b = by.get(k);
    if (b) for (const v of pos) b.pos.push(v); else by.set(k, { pos: pos.slice(), m });
  });
  const out = [...by].map(([mat, b]) => ({ mat, m: b.m, pos: Float32Array.from(b.pos) }));
  if (pieces.size > 4000) for (const k of pieces.keys()) { pieces.delete(k); if (pieces.size < 2500) break; }
  pieces.set(key, out);
  return out;
}

/** Kinds of solids that close a room from above. */
const COVER = new Set(['slab', 'ceiling', 'roof', 'stair', 'beam', 'wall', 'room']);

/** lamps: ids of the items that are lamps (they do not shade their own light); soft: is it a curtain? */
export function bakeShape(solids: BSolid[], o: { ground: Ground; lamps: Set<string>; soft: (id: string) => boolean }): { shape: BakeShape; ids: Map<string, number> } {
  const list: { p: Piece; obj: number }[] = [], ids = new Map<string, number>(), objFlag = new Uint8Array(65536);
  for (const s of solids) {
    // Lamps and the lamp in its shade: one object, so that the shade lets its own light out.
    const name = s.hang ? `${s.id}|low` : s.id;
    let obj = ids.get(name);
    if (obj === undefined) { obj = Math.min(65000, ids.size + 1); ids.set(name, obj); }
    if (o.lamps.has(s.id)) objFlag[obj] |= 1;
    // (2: closes a room from above; 4: but the room goes on over it; 8: and it is not part of the shell of the house.)
    if (COVER.has(s.type)) objFlag[obj] |= s.type === 'stair' ? 14 : s.hang ? 6 : 2;
    for (const p of piecesOf(s, s.type === 'furniture' && o.soft(s.id))) list.push({ p, obj });
  }
  // The ground: far enough that the land in the picture of the sky takes over.
  const g = o.ground, F = 60000, X0 = g.x0 - F, Y0 = g.y0 - F, X1 = g.x1 + F, Y1 = g.y1 + F, floor: number[] = [];
  const quad = (a: number, b: number, c: number, d: number) => { if (c > a && d > b) floor.push(a, b, g.z, c, b, g.z, c, d, g.z, a, b, g.z, c, d, g.z, a, d, g.z); };
  if (g.below) { quad(X0, Y0, X1, g.y0); quad(X0, g.y1, X1, Y1); quad(X0, g.y0, g.x0, g.y1); quad(g.x1, g.y0, X1, g.y1); } else quad(X0, Y0, X1, Y1);
  list.push({ p: { pos: Float32Array.from(floor), mat: 'ground', m: { base: g.color, rough: 0.95, spec: 0, flags: g.holes.length ? MAT.HOLES : 0 } }, obj: 0 });

  const mats: TraceMat[] = [], ix = new Map<string, number>();
  let n = 0;
  for (const { p } of list) { n += p.pos.length / 9; if (!ix.has(p.mat)) ix.set(p.mat, mats.push(p.m) - 1); }
  const pos = new Float32Array(n * 9), tri = new Uint32Array(n * 3), tmat = new Uint16Array(n), tobj = new Uint16Array(n);
  let at = 0;
  for (const { p, obj } of list) { const k = p.pos.length / 9; pos.set(p.pos, at * 9); tmat.fill(ix.get(p.mat)!, at, at + k); tobj.fill(obj, at, at + k); at += k; }
  for (let i = 0; i < tri.length; i++) tri[i] = i;
  const holes = new Float32Array(g.holes.length * 8);
  g.holes.forEach((h, i) => holes.set([h.cx, h.cy, h.hw, h.hh, Math.cos(h.rot), Math.sin(h.rot), h.round ? 1 : 0, h.r], i * 8));
  return {
    ids,
    shape: { pos, nrm: new Int16Array(n * 6).fill(-32768), uv: new Float32Array(n * 6), col: new Uint8Array(0), tri, tmat, tobj, meshes: new Uint32Array([0, n]), inst: packInst([]), mats: packMats(mats), objFlag, texInfo: new Int32Array(0), texPx: new Uint8Array(0), holes },
  };
}
