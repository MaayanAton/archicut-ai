// 6.1: the roofs of the model with real tiles: which pieces of a roof hold them, and the mesh.

import * as THREE from 'three';
import type { BPrim } from '../../building/model';
import { roofKind, TILE } from '../../materials/roofTile';
import { resolveFinish, type FinishLike } from '../../materials/finish';
import { tileMaterial, v6 } from '../../materials/three';
import { coverRoof, LEAST, type CoverPiece } from './cover';

type Prism = Extract<BPrim, { t: 'prism' }>;

/** 0: the working view, 1: the higher levels, 2: the final render. */
export const tileDetail = (final: boolean): 0 | 1 | 2 => (final ? 2 : v6.texPx > 512 ? 1 : 0);

const seedOf = (p: Prism) => Math.abs(Math.round(p.poly[0].x * 0.013 + p.poly[0].y * 0.029)) % 997;

/** The tiles of a roof as a mesh, and its pieces without them (a little lower, with the finish of their under side); null for any other solid. */
export function roofTiles(prims: BPrim[], final: boolean): { mesh: THREE.Mesh; under: Map<number, BPrim> } | null {
  const held: [number, Prism][] = []; let f: FinishLike | null = null;
  prims.forEach((p, i) => { if (p.t === 'prism' && p.role === 'roof' && p.tex && !p.smooth && !p.on && roofKind(p.tex.material) && !p.tex.img) { held.push([i, p]); f = p.tex; } });
  if (!held.length || !f) return null;
  const steep = held.every(([, p]) => Math.hypot(p.z1.cx, p.z1.cy) >= LEAST);
  if (!steep) return null;
  const r = resolveFinish(f), kind = roofKind(r.def.pattern)!, m = tileMaterial(f);
  if (!m) return null;
  const list: CoverPiece[] = held.map(([, p]) => ({ poly: p.poly, holes: p.holes, top: p.z1, thick: Math.max(1, p.z1.c - p.z0.c) }));
  const c = coverRoof(list, TILE[kind], { tw: Math.max(60, r.spec.tw), th: Math.max(60, r.spec.th), detail: tileDetail(final), seed: seedOf(held[0][1]) });
  if (!c) return null;
  const n = c.pos.length / 3, uv = new Float32Array(n * 2), g = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) { uv[i * 2] = c.uv[i * 2] / m.w; uv[i * 2 + 1] = c.uv[i * 2 + 1] / m.h; }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(c.pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(c.nor), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c.col), 3));
  g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(c.idx), 1) : new THREE.BufferAttribute(new Uint16Array(c.idx), 1));
  const under = new Map<number, BPrim>();
  held.forEach(([i, p], k) => {
    const { tex: _tex, uv: _uv, ...rest } = p;
    under.set(i, { ...rest, open: 'top', z1: { ...p.z1, c: p.z1.c - c.sink[k] }, color: p.under?.color ?? '#efece5', ...(p.under?.tex ? { tex: p.under.tex } : {}) });
  });
  return { mesh: new THREE.Mesh(g, m.mat), under };
}
