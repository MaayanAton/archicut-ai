// 6.1: the bridge from the 3D view to the light simulation: the engine's camera, lamps, windows, sun and sky.

import * as THREE from 'three';
import type { VizEngine } from '../render6/engine';
import { coneOf, DOWN, lampI } from '../render6/engine';
import type { GroundHole } from '../render6/groundHoles';
import type { TraceCamera, TracePortal, TraceScene } from './core';
import { rgb9e5 } from './core';
import type { TraceInput } from './extract';
import { halfTable } from './half';
import type { JobSpec } from './job';

const v3 = (v: THREE.Vector3): [number, number, number] => [v.x, v.y, v.z];

/** The camera of the view for a picture of w × h pixels. lens: radius of the opening in mm (0 = everything sharp). */
export function traceCamera(cam: THREE.PerspectiveCamera | THREE.OrthographicCamera, w: number, h: number, lens = 0, focus = 5000): TraceCamera {
  cam.updateMatrixWorld();
  const e = cam.matrixWorld.elements;
  const right = new THREE.Vector3(e[0], e[1], e[2]).normalize(), up = new THREE.Vector3(e[4], e[5], e[6]).normalize(), fwd = new THREE.Vector3(-e[8], -e[9], -e[10]).normalize();
  const c = cam.clone();
  c.clearViewOffset();
  if ((c as THREE.PerspectiveCamera).isPerspectiveCamera) (c as THREE.PerspectiveCamera).aspect = w / h;
  c.updateProjectionMatrix();
  const P = c.projectionMatrix.elements, persp = (c as THREE.PerspectiveCamera).isPerspectiveCamera;
  const base = { right: v3(right), up: v3(up), fwd: v3(fwd), w, h, lens: persp ? lens : 0, focus };
  if (persp) return { type: 0, pos: [e[12], e[13], e[14]], ax: 1 / P[0], bx: P[8] / P[0], ay: 1 / P[5], by: P[9] / P[5], ...base };
  return { type: 1, pos: [e[12], e[13], e[14]], ax: 1 / P[0], bx: -P[12] / P[0], ay: 1 / P[5], by: -P[13] / P[5], ...base };
}

/** The 360° camera at the view's position, looking level in the view's direction. */
export function panoCamera(cam: THREE.Camera, w: number): TraceCamera {
  const f = cam.getWorldDirection(new THREE.Vector3()).setZ(0).normalize(), r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 0, 1));
  return { type: 2, pos: v3(cam.getWorldPosition(new THREE.Vector3())), right: v3(r), up: [0, 0, 1], fwd: v3(f), ax: 1, bx: 0, ay: 1, by: 0, lens: 0, focus: 1000, w, h: w >> 1 };
}

/**
 * The sky and landscape as light (see VizEngine.skyMap), brightness limited so that no single point outshines a lamp. At
 * night the upper half also gives the faint light by which the view shows what no lamp reaches.
 */
export function envPicture(eng: VizEngine, width: number): TraceScene['env'] {
  const { w, h, data } = eng.skyMap(width), H = halfTable(), px = new Uint32Array(w * h), { fill } = eng.lightState;
  const k = (0.35 + 0.65 * (1 - eng.night)) * eng.env.skyPower, faint = fill.color.toArray().map((c) => (c * fill.intensity) / Math.PI / Math.max(1e-3, k));
  // The first row of the read-back picture is v = 0, which skyMap() draws as straight up.
  for (let i = 0; i < w * h; i++) { const up = i < (w * h) / 2 ? 1 : 0, c = (n: number) => Math.min(60, H[data[i * 4 + n]]) + faint[n] * up; px[i] = rgb9e5(c(0), c(1), c(2)); }
  return { w, h, px, k };
}

export function portalsOf(eng: VizEngine): TracePortal[] {
  return eng.lightState.windows.map((q) => {
    const n = q.n.clone().normalize(), a = Math.abs(n.z) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1).cross(n).normalize(), b = new THREE.Vector3().crossVectors(n, a).normalize();
    return { c: v3(q.c), n: v3(n), a: v3(a), b: v3(b), hw: q.w / 2, hh: q.h / 2 };
  });
}

/** The lamps that shine now, as the simulation takes them. id: the item that the light passes through; of: the item whose glowing parts show it. */
export function lampsOf(eng: VizEngine): TraceInput['lamps'] {
  return eng.shining.map((l) => {
    const I = lampI(l), [c0, c1] = coneOf(l.cone);
    return {
      id: l.shaded ? undefined : l.item ?? l.id, of: l.item ?? l.id, p: [l.x, l.y, l.z], i: l.rgb.map((c) => c * I) as [number, number, number], range: l.range,
      ...(l.type === 'spot' ? { type: 'spot' as const, r: 35, ax: l.dir ?? DOWN, c0, c1 }
        : l.type === 'strip' && l.half ? { type: 'strip' as const, r: 8, ax: l.half, dir: l.dir } : { type: 'point' as const, r: 55 }),
    };
  });
}

/** The sun or the moon. */
export function sunOf(eng: VizEngine): TraceScene['sun'] {
  const L = eng.lightState, k = L.sun.intensity;
  return { dir: v3(L.sun.position.clone().sub(L.sun.target.position).normalize()), e: [L.sun.color.r * k, L.sun.color.g * k, L.sun.color.b * k], radius: 0.0078 + 0.03 * Math.max(0, eng.env.clouds - 0.4) };
}

/** The box that holds the project, a little smaller: the sky behind a window is looked for outside of it. */
export function insideOf(eng: VizEngine): TraceScene['inside'] {
  const b = eng.lightState.box;
  return b ? [b.min.x + 40, b.min.y + 40, b.min.z - 3000, b.max.x - 40, b.max.y - 40, b.max.z - 40] : [0, 0, 0, 0, 0, 0];
}

export interface InputOpts { roots: THREE.Object3D[]; holes: GroundHole[]; envWidth: number }

export function traceInput(eng: VizEngine, o: InputOpts): TraceInput {
  return {
    roots: [...o.roots, ...(eng.landscape ? [eng.landscape.near] : [])],
    lampK: eng.lightState.lampK, lamps: lampsOf(eng), portals: portalsOf(eng), holes: o.holes, inside: insideOf(eng), env: envPicture(eng, o.envWidth), sun: sunOf(eng),
  };
}

export interface ShotOpts { w: number; h: number; /** Radius of the lens opening and distance of the sharp plane, mm. */ lens: number; focus: number; /** A 360° picture. */ pano?: boolean }

/** The most light a photo lets in, as a multiple of what the view does: by day (a shady yard, a dark corner), and at night (which has to stay night) in a room and outside. */
const MOST = { day: 4, room: 2, night: 1.4 };

/** What a render job needs to know about the view: the camera at any size, the background behind the scene, and how bright the picture may become. */
export function renderSource(eng: VizEngine, view: THREE.PerspectiveCamera | THREE.OrthographicCamera, scene: TraceScene, o: ShotOpts): Pick<JobSpec, 'w' | 'h' | 'scene' | 'camera' | 'plate' | 'dim' | 'most'> {
  const cam = view.clone() as THREE.PerspectiveCamera, seen = eng.seenFrom(cam.getWorldPosition(new THREE.Vector3()));
  let around: { w: number; px: Uint16Array } | null = null;
  return {
    w: o.w, h: o.pano ? o.w >> 1 : o.h, scene,
    dim: seen?.dim, most: seen && seen.exposure * MOST.day * ((seen.inside ? MOST.room : MOST.night) / MOST.day) ** eng.night,
    camera: (w, h) => (o.pano ? panoCamera(cam, w) : traceCamera(cam, w, h, o.lens, o.focus)),
    plate: (W, H, x, y, w, h) => {
      if (!o.pano) {
        // A far point, seen through an open lens, becomes a disc of this radius.
        const blur = o.lens > 0 && cam.isPerspectiveCamera ? (o.lens / o.focus) * (H / 2) / Math.tan(THREE.MathUtils.degToRad(cam.getEffectiveFOV()) / 2) : 0;
        return eng.farPart(cam, W, H, x, y, w, h, blur);
      }
      if (around?.w !== W) around = { w: W, px: eng.farAround(cam, W) };
      const T = halfTable(), out = new Float32Array(w * h * 3);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = ((y + j) * W + x + i) * 4, b = (j * w + i) * 3; out[b] = T[around.px[a]]; out[b + 1] = T[around.px[a + 1]]; out[b + 2] = T[around.px[a + 2]]; }
      return out;
    },
  };
}
