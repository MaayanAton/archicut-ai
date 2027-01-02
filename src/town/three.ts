// 6.1: the houses of a neighbourhood in the 3D view and in the final render.

import * as THREE from 'three';
import { type FinishLike, resolveFinish, richFinish } from '../materials/finish';
import type { RoofKind } from '../materials/roofTile';
import { finishMaterial, finishRepeat } from '../materials/three';
import { type Car, carFar, carMesh } from './cars';
import { houseForm } from './form';
import type { House } from './house';
import { type Detail, houseMesh, type HouseMesh, type Sheet, type Stuff } from './mesh';
import { townMaterial } from './mats';
import { housePaints } from './paints';

/** One sheet of triangles as a geometry whose picture is `w` × `h` mm. */
export function sheetGeometry(s: Sheet, w: number, h: number, colors: boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), n = s.pos.length / 3, uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { uv[i * 2] = s.uv[i * 2] / w; uv[i * 2 + 1] = s.uv[i * 2 + 1] / h; }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(s.pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(s.nor), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (colors) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(s.col), 3));
  g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(s.idx), 1) : new THREE.BufferAttribute(new Uint16Array(s.idx), 1));
  return g;
}

const sizeOf = (f: FinishLike) => { const { w, h } = finishRepeat(f); return { w, h }; };
/** Meshes of the kinds of surfaces, in the frame of the house. own: the finish of the parts called 'own'. */
export function townMeshes(m: HouseMesh, roof: RoofKind, own?: FinishLike): THREE.Mesh[] {
  return (Object.entries(m) as [Stuff, Sheet][]).filter(([, s]) => s.idx.length).map(([k, s]) => {
    const t = k === 'own' && own ? { mat: finishMaterial(own), ...sizeOf(own), colors: false, shadow: true } : townMaterial(k, roof), o = new THREE.Mesh(sheetGeometry(s, t.w, t.h, t.colors), t.mat);
    o.castShadow = t.shadow; o.receiveShadow = true; o.name = `town-${k}`;
    return o;
  });
}

const kept = new Map<string, HouseMesh>();
/** The triangles of a house; houses that look the same share them. */
export function houseTriangles(h: House, detail: Detail): HouseMesh {
  const roof = h.roof ?? 'marseille', key = `${detail}|${h.style}|${JSON.stringify(h.size)}|${JSON.stringify(h.colors)}|${roof}`;
  let m = kept.get(key);
  if (!m) {
    const t = resolveFinish(richFinish(`roof-${roof}`)).spec;
    m = houseMesh(houseForm(h.style, h.size), housePaints(h.colors, roof), detail, { kind: roof, tw: Math.max(60, t.tw), th: Math.max(60, t.th) });
    if (kept.size > 120) kept.clear();
    kept.set(key, m);
  }
  return m;
}

const cars = new Map<string, HouseMesh>();
/** A parked car in its own frame: its front looks to -y, the road is at 0. detail -1: far down the street. */
export function carGroup(c: Car, detail: Detail | -1): THREE.Group {
  const key = `${detail}|${JSON.stringify(c)}`, g = new THREE.Group();
  let m = cars.get(key);
  if (!m) { m = detail < 0 ? carFar(c) : carMesh(c, detail as Detail); if (cars.size > 160) cars.clear(); cars.set(key, m); }
  g.add(...townMeshes(m, 'marseille'));
  return g;
}

/** A house in its own frame: its front looks to -y. */
export function houseGroup(h: House, detail: Detail): THREE.Group {
  const g = new THREE.Group();
  g.add(...townMeshes(houseTriangles(h, detail), h.roof ?? 'marseille'));
  return g;
}
