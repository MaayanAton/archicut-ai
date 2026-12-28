// 6.0: openings in the ground for sunken items (pools): the ground around the building is drawn with these areas left
// out, so the basin below the floor can be seen. Shared by the plain ground (5.0 look) and the landscape's near ground.

import * as THREE from 'three';
import type { BuildingData } from '../building/types';
import { sunkHole } from '../building/sunken';

const MAX = 8;

/** One hole: centre (mm), half sizes, rotation, whether it is round (an ellipse), and its corner radius otherwise. */
export interface GroundHole { cx: number; cy: number; hw: number; hh: number; rot: number; round: boolean; r: number }

const uni = {
  holeA: { value: Array.from({ length: MAX }, () => new THREE.Vector4(0, 0, 0, 0)) },
  holeB: { value: Array.from({ length: MAX }, () => new THREE.Vector4(1, 0, 0, 0)) },
  holeN: { value: 0 },
};

/** The holes of a building: the inner basin of each sunken item on a level at (or below) the ground level. */
export function holesOf(d: BuildingData): GroundHole[] {
  const out: GroundHole[] = [];
  const lv = new Map(d.levels.map((l) => [l.id, l.elevation]));
  for (const f of d.furniture) {
    const h = sunkHole(f);
    if (!h || (lv.get(f.levelId) ?? 0) > d.groundLevel + 200) continue;
    out.push({ cx: f.p.x, cy: f.p.y, hw: h.hw, hh: h.hh, rot: (f.rot * Math.PI) / 180, round: h.round, r: h.r });
  }
  return out.slice(0, MAX);
}

export function setGroundHoles(list: GroundHole[]) {
  uni.holeN.value = Math.min(MAX, list.length);
  list.slice(0, MAX).forEach((h, i) => {
    uni.holeA.value[i].set(h.cx, h.cy, h.hw, h.hh);
    uni.holeB.value[i].set(Math.cos(h.rot), Math.sin(h.rot), h.round ? 1 : 0, h.r);
  });
}

/** Makes a ground material leave out the holes (patched once per material). */
export function withHoles<M extends THREE.Material>(m: M): M {
  if (m.userData.holes) return m;
  m.userData.holes = true;
  // A material with a shader of its own keeps it, and its name.
  const own = m.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? null : m.customProgramCacheKey;
  const prev = m.onBeforeCompile as ((sh: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => void) | undefined;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.uniforms.holeA = uni.holeA; sh.uniforms.holeB = uni.holeB; sh.uniforms.holeN = uni.holeN;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGroundXY;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGroundXY = (modelMatrix * vec4(transformed, 1.0)).xy;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vGroundXY;
uniform vec4 holeA[${MAX}];
uniform vec4 holeB[${MAX}];
uniform int holeN;`)
      .replace('void main() {', `void main() {
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= holeN) break;
    vec2 d = vGroundXY - holeA[i].xy;
    vec2 l = vec2(d.x * holeB[i].x + d.y * holeB[i].y, -d.x * holeB[i].y + d.y * holeB[i].x);
    if (holeB[i].z > 0.5) { if (length(l / holeA[i].zw) < 1.0) discard; }
    else {
      vec2 q = abs(l) - holeA[i].zw + holeB[i].w;
      if (max(q.x, q.y) < holeB[i].w && length(max(q, 0.0)) <= holeB[i].w) discard;
    }
  }`);
  };
  m.customProgramCacheKey = () => `ground-holes2-${MAX}|${own?.call(m) ?? ''}`;
  return m;
}
