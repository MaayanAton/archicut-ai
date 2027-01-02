// Three.js scene of a building, built only from the model's solids (the same model as the plan and sections).
// Z is up, units are millimetres. Walls with openings are separate prisms around each opening, so the holes are real.

import * as THREE from 'three';
import { type Vec2, v2 } from '../geometry/vec';
import { linAt } from '../site/prims';
import { presetDir, setupLights, type ViewPreset } from '../site/three';
import { signedArea } from '../site/poly';
import type { BuildingData, FloorFinish } from './types';
import { skinOf, type BPrim, type BSolid, type BuildingModel } from './model';
import type { Loft, V3 } from './stairs61';
import { material as matDef } from './materials';
import { isRich, type FinishLike } from '../materials/finish';
import { finishMaterial, finishRepeat, inFinalMaterials, setV6, v6 } from '../materials/three';
import { surfacesOf } from '../surface/store';
import { mirrorGlass, screenMaterial, thinGlass, type GlassType } from '../render6/pbr';
import { holesOf, setGroundHoles, withHoles } from '../render6/groundHoles';
import { waterMaterial } from '../render6/water';
import { lampGlow } from '../render6/light/glow';
import { lawnOf, type Lawn } from '../render6/land/lawn';
import { roofTiles, tileDetail } from '../render6/roof';
import { stays, viewOpened } from '../render6/release';

// ---------------------------------------------------------------- 6.0 look

/**
 * 6.0: the realistic look (physically based materials, smooth curved surfaces, relief maps, thin glass). Off, the
 * 5.0 look is kept exactly (used by the "performance" quality and by older views). Geometry is the same either way.
 */
export const bV6 = { on: false, fresh: false };
/**
 * 6.1: runs `fn` in the look of the final render (relief, fine textures), whatever the working quality of the view is.
 * Objects made in it are new ones and are not kept: they are only read by the professional render.
 */
export function inFinalLook<T>(fn: () => T): T {
  const on = bV6.on;
  bV6.on = true; bV6.fresh = true;
  try { return inFinalMaterials(fn); } finally { bV6.on = on; bV6.fresh = false; }
}
/** on: the materials of 6.0; sky: the view has a sky around it for metals to reflect (without one they get a small studio of their own); lite: the same materials without relief. */
export function setBuildingLook(on: boolean, sky = false, lite = false) {
  if (bV6.on === on && v6.sceneEnv === sky && v6.lite === lite) return;
  bV6.on = on;
  setV6({ on, sceneEnv: sky, lite });
  matCache.clear();
  floorMatCache.clear();
  clearGroupCache();
}

/** 6.1: plain walls, ceilings and columns are painted: the fine relief that a roller leaves. */
const painted = (color: string): FinishLike => ({ material: 'paint', color });
const PAINT_REP = () => finishRepeat(PAINT).w, PAINT = painted('#ffffff');

function v6Material(color: string, role: string, gt?: string): THREE.Material {
  if (role === 'glass') return thinGlass((gt as GlassType) || 'clear', color);
  if (role === 'railing') return thinGlass('clear', color);
  if (role === 'screen') return screenMaterial(color);
  if (role === 'water') return waterMaterial(color, 0.5, false);
  if (role === 'lamp') return lampGlow(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.2, roughness: 0.4 }));
  if (role === 'metal') return new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.9 });
  if (role === 'wall' || role === 'ceiling' || role === 'column' || role === 'beam' || role === 'slab') return finishMaterial(painted(color));
  const m = new THREE.MeshPhysicalMaterial({
    color,
    roughness: role === 'frame' ? 0.42 : role === 'leaf' ? 0.5 : role === 'roof' ? 0.82 : role === 'stair' ? 0.6 : role === 'furniture' ? 0.62 : 0.9,
    metalness: role === 'frame' ? 0.35 : 0,
    clearcoat: role === 'leaf' ? 0.25 : 0,
  });
  return m;
}

// ---------------------------------------------------------------- materials

const matCache = new Map<string, THREE.Material>();
export function bMaterial(color: string, role: string, gt?: string, smooth = false): THREE.Material {
  const key = `${bV6.on ? 6 : 5}|${color}|${role}|${gt ?? ''}${smooth && !bV6.on ? '|s' : ''}`;
  // 6.1: mirrors mirror wherever there is something around them.
  if (gt === 'mirror') { if (v6.sceneEnv) return mirrorGlass(); gt = undefined; }
  let m = matCache.get(key);
  if (!m && bV6.on) { m = v6Material(color, role, gt); matCache.set(key, m); }
  if (!m) {
    if (role === 'screen') m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide });
    else if (role === 'glass' || role === 'railing')
      m = new THREE.MeshStandardMaterial({ color, roughness: 0.1, metalness: 0.1, transparent: true, opacity: role === 'glass' ? 0.32 : 0.45, depthWrite: false, side: THREE.DoubleSide });
    else if (role === 'water') m = new THREE.MeshStandardMaterial({ color, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.72, depthWrite: false });
    else if (role === 'metal') m = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.6 });
    else if (role === 'lamp') m = lampGlow(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.4 }));
    else m = new THREE.MeshStandardMaterial({ color, roughness: role === 'roof' ? 0.9 : 0.8, metalness: 0, flatShading: !smooth });
    matCache.set(key, m);
  }
  return m;
}

/** A tile / plank / stone pattern drawn once per (material, colour) on a canvas: one texture repeat = one tile. */
const texCache = new Map<string, THREE.Texture | null>();
function patternTexture(f: FloorFinish): THREE.Texture | null {
  const def = matDef(f.material);
  const key = `${def.pattern}|${f.color}|${f.tileW > 0 ? (f.tileW / f.tileH).toFixed(2) : 1}`;
  if (texCache.has(key)) return texCache.get(key)!;
  let tex: THREE.Texture | null = null;
  if (typeof document !== 'undefined' && (def.pattern === 'tile' || def.pattern === 'plank' || def.pattern === 'stone' || def.pattern === 'concrete')) {
    const ratio = f.tileW > 0 && f.tileH > 0 ? f.tileW / f.tileH : 1;
    const W = 256, H = Math.max(16, Math.min(512, Math.round(256 / ratio)));
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    if (g) {
      const base = new THREE.Color(f.color);
      const shade = (k: number) => { const x = base.clone(); x.offsetHSL(0, 0, k); return `#${x.getHexString()}`; };
      g.fillStyle = f.color;
      g.fillRect(0, 0, W, H);
      // A fixed pseudo-random sequence, so the look is the same every time.
      let seed = 7;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      if (def.pattern === 'plank') {
        for (let i = 0; i < 14; i++) { g.strokeStyle = shade((rnd() - 0.5) * 0.08); g.lineWidth = 1 + rnd() * 2; const y = rnd() * H; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(W / 3, y + (rnd() - 0.5) * 6, (2 * W) / 3, y + (rnd() - 0.5) * 6, W, y); g.stroke(); }
      } else if (def.pattern === 'stone' || def.pattern === 'concrete') {
        for (let i = 0; i < 900; i++) { g.fillStyle = shade((rnd() - 0.5) * (def.pattern === 'stone' ? 0.12 : 0.06)); const r = 1 + rnd() * (def.pattern === 'stone' ? 5 : 2); g.fillRect(rnd() * W, rnd() * H, r, r); }
      }
      if (def.pattern !== 'concrete') {
        // Joints along two edges (the neighbouring tile draws the other two).
        g.fillStyle = shade(-0.22);
        const j = def.pattern === 'plank' ? 1.5 : 3;
        g.fillRect(0, 0, W, j);
        g.fillRect(0, 0, j, H);
      }
      tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
    }
  }
  texCache.set(key, tex);
  return tex;
}

const floorMatCache = new Map<string, THREE.Material>();
function floorMaterial(f: FloorFinish): THREE.Material {
  const tex = patternTexture(f);
  if (!tex) return bMaterial(f.color, 'finish');
  const key = `${f.material}|${f.color}|${f.tileW}|${f.tileH}`;
  let m = floorMatCache.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0 }); floorMatCache.set(key, m); }
  return m;
}

// ---------------------------------------------------------------- geometry

interface Buckets { add(color: string, role: string, pos: number[], uv?: number[], floor?: FloorFinish, tex?: FinishLike, gt?: string, smooth?: boolean): void }

/** Key of a 4.0 finish's material (everything but the texture angle, which lives in the texture coordinates). */
const finishKey = (f: FinishLike) => [f.material, f.color, f.color2, f.tw ?? f.tileW, f.th ?? f.tileH, f.layout, f.grout, f.groutW, f.rough, f.metal, f.opacity, f.img].join('|');

/** 4.0 texture coordinates: one unit per texture repeat, turned by the finish's angle. (a, b) are mm in the face plane. */
function uvOf(f: FinishLike, a: number, b: number): [number, number] {
  const rep = finishRepeat(f);
  const ang = ((f.angle ?? 0) * Math.PI) / 180, ca = Math.cos(ang), sa = Math.sin(ang);
  // 4.0: a moved pattern (wall faces) carries its start point in ox / oy (see patternAnchor).
  a -= f.ox ?? 0; b -= f.oy ?? 0;
  return [(a * ca + b * sa) / rep.w, (-a * sa + b * ca) / rep.h];
}

// 6.1: a solid is often made of pieces that touch (a wall around its openings, the strips of a vault, the slices of an
// arch). Faces hidden between two pieces are left out, and pieces that share an edge share its points, so no seams or
// light lines show between them.

const SEE_THROUGH = new Set(['glass', 'railing', 'screen', 'lamp']);
const solidPiece = (pr: Extract<BPrim, { t: 'prism' }>) => !SEE_THROUGH.has(pr.role) && !pr.open && (pr.tex?.opacity ?? 1) > 0.99;
const ptKey = (p: Vec2) => `${Math.round(p.x * 5)},${Math.round(p.y * 5)}`;

interface Touch {
  /** Side faces by their directed plan edge: heights at its start and end. */
  sides: Map<string, { i: number; b0: number; t0: number; b1: number; t1: number }[]>;
  /** Heights of the pieces' corners over each plan point. */
  posts: Map<string, number[]>;
}

function touching(prims: BPrim[]): Touch | null {
  if (prims.length < 2) return null;
  const sides: Touch['sides'] = new Map(), posts: Touch['posts'] = new Map();
  prims.forEach((pr, i) => {
    if (pr.t !== 'prism' || !solidPiece(pr) || pr.poly.length < 3) return;
    const holes = (pr.holes ?? []).filter((h) => h.length >= 3);
    const rings = [signedArea(pr.poly) < 0 ? pr.poly.slice().reverse() : pr.poly, ...holes.map((h) => (signedArea(h) > 0 ? h.slice().reverse() : h))];
    for (const ring of rings) {
      const ks = ring.map(ptKey), zb = ring.map((p) => linAt(pr.z0, p)), zt = ring.map((p) => linAt(pr.z1, p));
      ring.forEach((_, a) => {
        const b = (a + 1) % ring.length, k = `${ks[a]}>${ks[b]}`;
        const at = sides.get(k), f = { i, b0: zb[a], t0: zt[a], b1: zb[b], t1: zt[b] };
        if (at) at.push(f); else sides.set(k, [f]);
        const po = posts.get(ks[a]);
        if (po) po.push(zb[a], zt[a]); else posts.set(ks[a], [zb[a], zt[a]]);
      });
    }
  });
  return { sides, posts };
}

/** The parts of a side face that no touching piece hides: heights at its start (b0…t0) and its end (b1…t1). */
function openParts(tch: Touch | null, i: number, p: Vec2, q: Vec2, own: { b0: number; t0: number; b1: number; t1: number }): { b0: number; t0: number; b1: number; t1: number }[] {
  const near = tch?.sides.get(`${ptKey(q)}>${ptKey(p)}`)?.filter((f) => f.i !== i);
  if (!near?.length) return [own];
  let parts = [own];
  for (const f of near) {
    // The neighbour runs the other way: its end is our start.
    const nb0 = f.b1, nt0 = f.t1, nb1 = f.b0, nt1 = f.t0;
    parts = parts.flatMap((o) => {
      if (Math.min(nt0 - o.b0, nt1 - o.b1) < 0.05 && Math.max(nt0 - o.b0, nt1 - o.b1) < 0.05) return [o];
      if (Math.min(o.t0 - nb0, o.t1 - nb1) < 0.05 && Math.max(o.t0 - nb0, o.t1 - nb1) < 0.05) return [o];
      const cl = (z: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, z));
      const lower = { b0: o.b0, t0: cl(nb0, o.b0, o.t0), b1: o.b1, t1: cl(nb1, o.b1, o.t1) };
      const upper = { b0: cl(nt0, o.b0, o.t0), t0: o.t0, b1: cl(nt1, o.b1, o.t1), t1: o.t1 };
      return [lower, upper].filter((x) => Math.max(x.t0 - x.b0, x.t1 - x.b1) > 0.05);
    });
  }
  return parts;
}

/** Heights on one vertical edge between z0 and z1: its ends and the corners of touching pieces between them. */
function chain(tch: Touch | null, p: Vec2, z0: number, z1: number): number[] {
  const mids = tch?.posts.get(ptKey(p))?.filter((z) => z > z0 + 0.05 && z < z1 - 0.05);
  if (!mids?.length) return [z0, z1];
  const out = [z0];
  for (const z of mids.sort((a, b) => a - b)) if (z - out[out.length - 1] > 0.05) out.push(z);
  out.push(z1);
  return out;
}

/**
 * How far the faces of a wall go on past their edges where they are drawn, mm. Where a face meets others that are divided
 * elsewhere (the ceiling, the floor, a band of tiles, the curve of a roof), a graphics card leaves pinholes along the
 * edge, and the bright sky shines through them as white dots.
 */
const LAP = 0.5;

/** Top, bottom and sides of a prism (with holes, and with linear top / bottom heights for sloped roofs). lap: see LAP. */
function prismInto(pr: Extract<BPrim, { t: 'prism' }>, out: Buckets, index = -1, tch: Touch | null = null, lap = 0) {
  if (tch && !solidPiece(pr)) tch = null;
  let poly = pr.poly;
  if (poly.length < 3) return;
  if (signedArea(poly) < 0) poly = poly.slice().reverse();
  const holes = (pr.holes ?? []).filter((h) => h.length >= 3).map((h) => (signedArea(h) > 0 ? h.slice().reverse() : h));
  const all = [poly, ...holes].flat();
  // Every triangle counter-clockwise seen from above, so the top faces up and the bottom faces down.
  const tris = THREE.ShapeUtils.triangulateShape(poly.map((p) => new THREE.Vector2(p.x, p.y)), holes.map((h) => h.map((p) => new THREE.Vector2(p.x, p.y))))
    .map(([i, j, k]) => ((all[j].x - all[i].x) * (all[k].y - all[i].y) - (all[j].y - all[i].y) * (all[k].x - all[i].x) >= 0 ? [i, j, k] : [i, k, j]));
  const zb = all.map((p) => linAt(pr.z0, p)), zt = all.map((p) => linAt(pr.z1, p));
  const caps: number[] = [], top: number[] = [], uv: number[] = [];
  // 5.0: bands of one sheet (curtains) leave out the faces where they meet. 6.1: a sheet is its top face alone.
  const sheet = pr.open === 'sheet';
  const noTop = pr.open === 'top' || pr.open === 'both', noBot = pr.open === 'bottom' || pr.open === 'both' || sheet;
  for (const [i, j, k] of noTop && noBot ? [] : tris) {
    if (!noTop) top.push(all[i].x, all[i].y, zt[i], all[j].x, all[j].y, zt[j], all[k].x, all[k].y, zt[k]);
    if (!noBot) caps.push(all[i].x, all[i].y, zb[i], all[k].x, all[k].y, zb[k], all[j].x, all[j].y, zb[j]);
  }
  // 6.1: floors of 3.0 show their real material too in the realistic look, in their own colour, size and direction.
  const texAll: FinishLike | undefined = pr.tex ?? (pr.floor && (isRich(pr.floor) || bV6.on) ? pr.floor : undefined);
  if (texAll) {
    // 4.0: the finish on the top and bottom faces, in plan coordinates (5.0: a grain turned along the part).
    const tTop = pr.grain !== undefined ? { ...texAll, angle: (texAll.angle ?? 0) + pr.grain } : texAll;
    // 6.1: a curved surface has its own coordinates, measured along it.
    const at = pr.uv ? (q: Vec2) => uvOf(tTop, linAt(pr.uv![0], q), linAt(pr.uv![1], q)) : (q: Vec2) => uvOf(tTop, q.x, q.y);
    if (top.length) {
      for (const [i, j, k] of tris) for (const q of [all[i], all[j], all[k]]) uv.push(...at(q));
      out.add(pr.color, pr.role, top, uv, undefined, texAll, undefined, pr.smooth);
    }
    if (caps.length && !pr.under) {
      const uvb: number[] = [];
      for (const [i, j, k] of tris) for (const q of [all[i], all[k], all[j]]) uvb.push(...at(q));
      out.add(pr.color, pr.role, caps, uvb, undefined, texAll, undefined, pr.smooth);
    }
  } else if (pr.floor) {
    // Texture coordinates: one unit per tile, turned by the laying angle.
    const a = (-pr.floor.angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    const tw = pr.floor.tileW || 1000, th = pr.floor.tileH || 1000;
    for (const [i, j, k] of tris) for (const q of [all[i], all[j], all[k]]) uv.push((q.x * ca - q.y * sa) / tw, (q.x * sa + q.y * ca) / th);
    out.add(pr.color, 'finish', top, uv, pr.floor);
  } else out.add(pr.color, pr.role, top, undefined, undefined, undefined, pr.gt, pr.smooth);
  if (pr.under && caps.length) {
    // 6.1: the under side of a roof has its own finish.
    const ut = pr.under.tex, uvb: number[] = [];
    if (ut) for (const [i, j, k] of tris) for (const q of [all[i], all[k], all[j]]) uvb.push(...(pr.uv ? uvOf(ut, linAt(pr.uv[0], q), linAt(pr.uv[1], q)) : uvOf(ut, q.x, q.y)));
    out.add(pr.under.color, 'ceiling', caps, ut ? uvb : undefined, undefined, ut, undefined, pr.smooth);
  } else if (!texAll) out.add(pr.color, pr.role, caps, undefined, undefined, undefined, pr.gt, pr.smooth);
  if (sheet) return;
  // Sides: outer ring counter-clockwise, holes clockwise, so every side faces out of the solid.
  let off = 0;
  for (const ring of [poly, ...holes]) {
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const p = ring[i], q = ring[(i + 1) % n];
      const ip = off + i, iq = off + ((i + 1) % n);
      let color = pr.color;
      let tex: FinishLike | undefined = texAll;
      const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) || 1;
      if (pr.side || pr.sideTex) {
        // Outward normal of this side (right of p→q for a counter-clockwise ring).
        const nx = dy / len, ny = -dx / len;
        const sn = (pr.side ?? pr.sideTex)!.n;
        const dt = nx * sn.x + ny * sn.y;
        if (dt > 0.7) { if (pr.side) color = pr.side.L; tex = pr.sideTex?.L ?? tex; }
        else if (dt < -0.7) { if (pr.side) color = pr.side.R; tex = pr.sideTex?.R ?? tex; }
      }
      // 6.1: the plaster or the cladding of a wall goes on over the edge of a floor in its face.
      const skin = pr.skins && skinOf(pr.skins, p, q, v2(dy / len, -dx / len));
      if (skin) { color = skin.color; tex = skin.tex; }
      // Along the side (projected on its direction, so that pieces of one wall continue the pattern) and up.
      const ex = dx / len, ey = dy / len;
      const sp = p.x * ex + p.y * ey, sq = q.x * ex + q.y * ey;
      // 5.0: on a side taller than it is long (a cabinet door, a tall panel) the grain runs up.
      const tS = tex && pr.grain !== undefined && Math.max(zt[ip], zt[iq]) - Math.min(zb[ip], zb[iq]) > len * 1.15 ? { ...tex, angle: (tex.angle ?? 0) + 90 } : tex;
      for (const w of openParts(tch, index, p, q, { b0: zb[ip], t0: zt[ip], b1: zb[iq], t1: zt[iq] })) {
        const cp = chain(tch, p, w.b0, w.t0), cq = chain(tch, q, w.b1, w.t1);
        const pos: number[] = [], uvs: number[] = [];
        const put = (onQ: boolean, z: number) => { const o = onQ ? q : p, k = onQ ? lap : -lap; pos.push(o.x + ex * k, o.y + ey * k, z); if (tS) uvs.push(...uvOf(tS, (onQ ? sq : sp) + k, z)); };
        if (lap) for (const c of [cp, cq]) { c[0] -= lap; c[c.length - 1] += lap; }
        // A ladder of triangles between the two vertical edges.
        let a = 0, b = 0;
        while (a < cp.length - 1 || b < cq.length - 1) {
          const goQ = a === cp.length - 1 || (b < cq.length - 1 && cq[b + 1] <= cp[a + 1]);
          if (goQ) { if (cq[b + 1] - cq[b] > 1e-6) { put(false, cp[a]); put(true, cq[b]); put(true, cq[b + 1]); } b++; }
          else { if (cp[a + 1] - cp[a] > 1e-6) { put(false, cp[a]); put(true, cq[b]); put(false, cp[a + 1]); } a++; }
        }
        if (!pos.length) continue;
        if (tex) out.add(color, pr.role, pos, uvs, undefined, tex, undefined, pr.smooth);
        else out.add(color, pr.role, pos, undefined, undefined, undefined, pr.gt, pr.smooth);
      }
    }
    off += n;
  }
}

/** 6.1: something long by its outlines: a skin from each to the next, and its two ends. */
function loftInto(l: Loft, out: Buckets) {
  const pos: number[] = [], uvs: number[] = [], cap = l.top ?? Infinity, rings = l.rings.map((r) => r.map(([x, y, z]): V3 => [x, y, Math.min(z, cap)])), n = rings[0].length;
  const mid = (r: V3[]): V3 => [0, 1, 2].map((k) => r.reduce((s, p) => s + p[k], 0) / n) as V3, far = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const round = [0];
  for (let j = 0; j < n; j++) round.push(round[j] + far(rings[0][j], rings[0][(j + 1) % n]));
  const face = (...q: [V3, number, number][]) => { for (const [p, u, v] of q) { pos.push(...p); if (l.tex) uvs.push(...uvOf(l.tex, u, v)); } };
  let s = 0;
  for (let i = 0; i + 1 < rings.length; i++) {
    const a = rings[i], b = rings[i + 1], t = s + far(mid(a), mid(b));
    for (let j = 0; j < n; j++) { const k = (j + 1) % n, [v0, v1] = [round[j], round[j + 1]]; face([a[j], s, v0], [a[k], s, v1], [b[k], t, v1]); face([a[j], s, v0], [b[k], t, v1], [b[j], t, v0]); }
    s = t;
  }
  const [a, b] = [rings[0], rings[rings.length - 1]];
  for (let j = 1; j + 1 < n; j++) { face([a[0], 0, 0], [a[j + 1], 0, round[j + 1]], [a[j], 0, round[j]]); face([b[0], 0, 0], [b[j], 0, round[j]], [b[j + 1], 0, round[j + 1]]); }
  out.add(l.color, l.role, pos, l.tex ? uvs : undefined, undefined, l.tex);
}

/** Builds one group per solid: one mesh per material. Groups are cached by their content. */
const groupCache = new Map<string, THREE.Group>();
/** Drops the cached groups (after the texture quality changes). */
export function clearGroupCache() { for (const g of groupCache.values()) g.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); groupCache.clear(); }
const primKeys = new WeakMap<BPrim[], string>();
const keyOf = (p: BPrim[]) => { let k = primKeys.get(p); if (k === undefined) { k = JSON.stringify(p); primKeys.set(p, k); } return k; };

/** The content of a solid as a word: equal for solids that look the same. */
export const solidKey = (s: BSolid) => s.key ?? (s.lofts?.length ? `${keyOf(s.prims)}|${loftKey(s.lofts)}` : keyOf(s.prims));
const loftKeys = new WeakMap<Loft[], string>();
const loftKey = (l: Loft[]) => { let k = loftKeys.get(l); if (k === undefined) { k = JSON.stringify(l); loftKeys.set(l, k); } return k; };

/** 6.1: the faces of a solid as plain triangles (their corners, one after the other), by colour, finish and role: for the light in the rooms. */
export function solidFaces(s: BSolid, add: (pos: number[], color: string, role: string, tex?: FinishLike, glass?: string) => void): void {
  const out: Buckets = { add: (color, role, pos, _uv, floor, tex, gt) => { if (pos.length) add(pos, color, role, tex ?? floor, gt); } };
  const tch = touching(s.prims);
  s.prims.forEach((pr, i) => {
    if (pr.t === 'prism') { prismInto(pr, out, i, tch); return; }
    if (pr.z1 <= pr.z0 || pr.r <= 0) return;
    const g = new THREE.CylinderGeometry(pr.r, pr.r, pr.z1 - pr.z0, 10).toNonIndexed();
    g.rotateX(Math.PI / 2); g.translate(pr.c.x, pr.c.y, (pr.z0 + pr.z1) / 2);
    out.add(pr.color, pr.role, Array.from(g.getAttribute('position').array), undefined, undefined, pr.tex);
    g.dispose();
  });
}

export function solidGroup(s: BSolid): THREE.Group {
  const key = `${s.id}|${s.type === 'roof' && bV6.on ? tileDetail(false) : ''}|${solidKey(s)}`;
  const hit = bV6.fresh ? undefined : groupCache.get(key);
  if (hit) return hit;
  const buckets = new Map<string, { mat: THREE.Material; pos: number[]; uv: number[] | null; role: string; smooth: boolean; lawn: Lawn | null }>();
  const out: Buckets = {
    add(color, role, pos, uv, floor, tex, gt, smooth = false) {
      const k = `${tex ? `T|${finishKey(tex)}` : floor ? `F|${floor.material}|${color}|${floor.tileW}|${floor.tileH}` : `${color}|${role}|${gt ?? ''}`}${smooth ? '|s' : ''}`;
      let b = buckets.get(k);
      if (!b) {
        const mat = tex ? finishMaterial(tex) : floor ? floorMaterial(floor) : bMaterial(color, role, gt, smooth);
        const clearTex = tex && (mat as THREE.MeshStandardMaterial).transparent;
        b = { mat, pos: [], uv: floor || tex ? [] : null, role: clearTex ? 'glass' : role, smooth, lawn: tex && bV6.on ? lawnOf(tex) : null };
        buckets.set(k, b);
      }
      b.pos.push(...pos);
      if (b.uv && uv) b.uv.push(...uv);
      else if (b.uv) for (let i = 0; i < pos.length / 3; i++) b.uv.push(0, 0);
    },
  };
  const tch = touching(s.prims), tiles = bV6.on && s.type === 'roof' ? roofTiles(s.prims, bV6.fresh) : null;
  for (const [i, own] of s.prims.entries()) {
    const pr = tiles?.under.get(i) ?? own;
    if (pr.t === 'prism') prismInto(pr, out, i, tch, bV6.on && pr.role === 'wall' ? LAP : 0);
    else {
      const h = pr.z1 - pr.z0;
      if (h <= 0 || pr.r <= 0) continue;
      const g = new THREE.CylinderGeometry(pr.r, pr.r, h, !bV6.on ? 20 : pr.r < 9 ? 10 : 40).toNonIndexed();
      g.rotateX(Math.PI / 2);
      g.translate(pr.c.x, pr.c.y, pr.z0 + h / 2);
      if (pr.tex) {
        // 4.0: around the cylinder and up, in texture repeats.
        const rep = finishRepeat(pr.tex);
        const src = g.getAttribute('uv').array as Float32Array;
        const uvs: number[] = [];
        for (let i = 0; i < src.length; i += 2) uvs.push((src[i] * 2 * Math.PI * pr.r) / rep.w, (src[i + 1] * h) / rep.h);
        out.add(pr.color, pr.role, Array.from(g.getAttribute('position').array as Float32Array), uvs, undefined, pr.tex);
      } else out.add(pr.color, pr.role, Array.from(g.getAttribute('position').array as Float32Array));
      g.dispose();
    }
  }
  for (const l of s.lofts ?? []) loftInto(l, out);
  const group = new THREE.Group();
  group.userData.id = s.id;
  group.userData.type = s.type;
  group.userData.levelId = s.levelId;
  for (const b of buckets.values()) {
    if (!b.pos.length) continue;
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    if (b.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    if (bV6.on) {
      // 6.0: curved surfaces (domes, vaults, arches, columns, curtains) are shaded smoothly across their facets;
      // edges sharper than 35° (wall corners, reveals) stay crisp. Plain surfaces get texture coordinates for the
      // relief of their paint.
      if (!b.uv && (b.mat as THREE.MeshPhysicalMaterial).normalMap) {
        g.computeVertexNormals();
        boxUVmm(g, PAINT_REP());
      }
      creasedNormals(g, 35);
    } else if (b.smooth) creasedNormals(g, 35);
    else g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, b.mat);
    mesh.userData.id = s.id;
    // Blades of grass grow here (render6/land/meadow.ts).
    if (b.lawn) mesh.userData.lawn = b.lawn;
    const clear = (b.role === 'glass' && b.mat !== mirrorGlass()) || b.role === 'railing' || b.role === 'screen' || b.role === 'water';
    mesh.castShadow = !clear;
    // (In a room, glass that is not in the shadow of the walls would shine in the sun.)
    mesh.receiveShadow = !clear || bV6.on;
    if (clear) mesh.renderOrder = 2;
    group.add(mesh);
  }
  if (tiles) { tiles.mesh.userData.id = s.id; tiles.mesh.castShadow = tiles.mesh.receiveShadow = true; group.add(tiles.mesh); }
  if (bV6.fresh) return group;
  if (groupCache.size > 4000) { for (const [k, g] of groupCache) { groupCache.delete(k); g.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); if (groupCache.size < 2500) break; } }
  groupCache.set(key, stays(group));
  return group;
}

/**
 * 6.1: normals of a list of separate triangles, shared between faces that meet at less than the crease angle. Every face
 * counts by its angle at the corner, so the shading of a curved surface does not depend on how it was cut into triangles.
 */
export function creasedNormals(g: THREE.BufferGeometry, creaseDeg: number) {
  const p = g.getAttribute('position').array as ArrayLike<number>, nv = p.length / 3, nt = nv / 3;
  const fn = new Float32Array(nt * 3), ang = new Float32Array(nv);
  for (let t = 0; t < nt; t++) {
    const i = t * 9;
    const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2];
    const bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    fn[t * 3] = nx; fn[t * 3 + 1] = ny; fn[t * 3 + 2] = nz;
    const cx = bx - ax, cy = by - ay, cz = bz - az;
    const la = Math.hypot(ax, ay, az) || 1, lb = Math.hypot(bx, by, bz) || 1, lc = Math.hypot(cx, cy, cz) || 1;
    const A = Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / (la * lb)))), B = Math.acos(Math.max(-1, Math.min(1, -(ax * cx + ay * cy + az * cz) / (la * lc))));
    ang[t * 3] = A; ang[t * 3 + 1] = B; ang[t * 3 + 2] = Math.max(0, Math.PI - A - B);
  }
  // Corners at the same place (within 0.1 mm).
  const at = new Map<string, number[]>();
  const keys: string[] = new Array(nv);
  for (let v = 0; v < nv; v++) {
    const k = `${Math.round(p[v * 3] * 10)},${Math.round(p[v * 3 + 1] * 10)},${Math.round(p[v * 3 + 2] * 10)}`;
    keys[v] = k;
    const l = at.get(k);
    if (l) l.push(v); else at.set(k, [v]);
  }
  const cosC = Math.cos((creaseDeg * Math.PI) / 180), out = new Float32Array(nv * 3);
  for (let v = 0; v < nv; v++) {
    const t = (v / 3) | 0, fx = fn[t * 3], fy = fn[t * 3 + 1], fz = fn[t * 3 + 2];
    let x = 0, y = 0, z = 0;
    for (const o of at.get(keys[v])!) {
      const s = (o / 3) | 0, gx = fn[s * 3], gy = fn[s * 3 + 1], gz = fn[s * 3 + 2];
      if (fx * gx + fy * gy + fz * gz < cosC) continue;
      x += gx * ang[o]; y += gy * ang[o]; z += gz * ang[o];
    }
    const l = Math.hypot(x, y, z);
    if (l > 1e-9) { out[v * 3] = x / l; out[v * 3 + 1] = y / l; out[v * 3 + 2] = z / l; } else { out[v * 3] = fx; out[v * 3 + 1] = fy; out[v * 3 + 2] = fz; }
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}

/** Box-projected texture coordinates in mm / rep (each face takes the two axes it is most parallel to). */
function boxUVmm(g: THREE.BufferGeometry, rep: number) {
  const p = g.getAttribute('position') as THREE.BufferAttribute, n = g.getAttribute('normal') as THREE.BufferAttribute;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const [u, v] = az >= ax && az >= ay ? [x, y] : ax >= ay ? [y, z] : [x, z];
    uv[i * 2] = u / rep; uv[i * 2 + 1] = v / rep;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// ---------------------------------------------------------------- filtering, bounds, snapshot

export interface View3DOpts {
  /** Levels to show (ids). null = all. */
  levels: Set<string> | null;
  roofs: boolean;
  ceilings: boolean;
  furniture: boolean;
  /** Horizontal cut height (absolute, mm): everything above it is removed. */
  cutZ?: number;
}

export function visibleSolids(m: BuildingModel, o: View3DOpts): BSolid[] {
  const list = m.solids.filter((s) => (!o.levels || o.levels.has(s.levelId)) && (o.roofs || s.type !== 'roof') && (o.ceilings || s.type !== 'ceiling') && (o.furniture || s.type !== 'furniture'))
    .map((s) => (s.view ? { id: s.id, type: s.type, levelId: s.levelId, phase: s.phase, prims: s.view, ...(s.lofts?.length ? { lofts: s.lofts } : {}) } : s));
  return o.cutZ === undefined ? list : list.map((s) => cutSolid(s, o.cutZ!)).filter((s): s is BSolid => !!s);
}

/** A solid cut by a horizontal plane: everything above z is removed and the cut faces are closed (solid caps). */
function cutSolid(s: BSolid, z: number): BSolid | null {
  const prims: BPrim[] = [];
  for (const pr of s.prims) {
    if (pr.t === 'cyl') { if (pr.z0 < z) prims.push({ ...pr, z1: Math.min(pr.z1, z) }); continue; }
    const lo = Math.min(...pr.poly.map((p) => linAt(pr.z0, p)));
    if (lo >= z) continue;
    const hi = Math.max(...pr.poly.map((p) => linAt(pr.z1, p)));
    if (hi <= z) { prims.push(pr); continue; }
    // Sloped tops are not cut exactly; they are flattened at the cut (roofs are hidden in a cut view anyway).
    prims.push({ ...pr, z1: { c: z, cx: 0, cy: 0 } });
  }
  const lofts = s.lofts?.filter((l) => l.rings.some((r) => r.some((p) => p[2] < z))).map((l) => ({ ...l, top: z }));
  return prims.length ? { ...s, prims, ...(lofts ? { lofts } : {}), ...(s.key ? { key: `${s.key}|cut${z}` } : {}) } : null;
}

export function solidsBounds(solids: BSolid[]): { c: THREE.Vector3; R: number; box: THREE.Box3 } {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  const add = (x: number, y: number, z: number) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; };
  for (const s of solids) for (const pr of s.prims) {
    if (pr.t === 'prism') for (const p of pr.poly) { add(p.x, p.y, linAt(pr.z0, p)); add(p.x, p.y, linAt(pr.z1, p)); }
    else { add(pr.c.x - pr.r, pr.c.y - pr.r, pr.z0); add(pr.c.x + pr.r, pr.c.y + pr.r, pr.z1); }
  }
  const box = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
  if (box.isEmpty()) box.set(new THREE.Vector3(-1000, -1000, 0), new THREE.Vector3(10000, 8000, 3000));
  const c = box.getCenter(new THREE.Vector3());
  const R = Math.max(2000, box.getSize(new THREE.Vector3()).length() / 2);
  return { c, R, box };
}

/** A ground plane under the building (at the ground level around it). */
export function groundMesh(d: BuildingData, box: THREE.Box3): THREE.Mesh {
  const size = box.getSize(new THREE.Vector3());
  const pad = Math.max(size.x, size.y) * 0.6 + 4000;
  const c = box.getCenter(new THREE.Vector3());
  const g = new THREE.PlaneGeometry(size.x + pad * 2, size.y + pad * 2);
  // 6.0: the ground is cut open over sunken pools (setGroundHoles is called with the project's pools).
  setGroundHoles(holesOf(d));
  const m = new THREE.Mesh(g, withHoles(new THREE.MeshStandardMaterial({ color: '#dfe5d6', roughness: 1 })));
  m.position.set(c.x, c.y, d.groundLevel - 30);
  m.receiveShadow = true;
  m.userData.ground = true;
  return m;
}

/** The camera of a picture for a sheet: it looks at the middle from a direction, as near as the whole (a ball of radius R) allows. */
export function snapshotCamera(c: THREE.Vector3, R: number, aspect: number, ortho: boolean, dir: THREE.Vector3): THREE.PerspectiveCamera | THREE.OrthographicCamera {
  if (!ortho) {
    const pc = new THREE.PerspectiveCamera(40, aspect, R / 100, R * 20);
    pc.up.set(0, 0, 1);
    pc.position.copy(c).addScaledVector(dir, (R * 0.9) / Math.sin(THREE.MathUtils.degToRad(20)));
    pc.lookAt(c);
    return pc;
  }
  const h = R * 0.78 * Math.max(1, 1.5 / aspect), w = h * aspect;
  const oc = new THREE.OrthographicCamera(-w, w, h, -h, -R * 10, R * 10);
  oc.up.set(0, 0, 1);
  oc.position.copy(c).addScaledVector(dir, R * 3);
  oc.lookAt(c);
  return oc;
}

/** Renders a still image of the building (for submission sheets). Returns a PNG data URL, or null without WebGL. */
export function renderBSnapshot(d: BuildingData, model: BuildingModel, view: ViewPreset, pxW: number, pxH: number, o: View3DOpts, ortho = view !== 'persp', extra: { rich?: boolean; jpeg?: number; focus?: { minX: number; minY: number; maxX: number; maxY: number; z0: number; z1: number }; dir?: [number, number, number]; /** 6.1: another drawing of some solids (null: the usual one). */ solid?: (s: BSolid) => THREE.Object3D | null; /** 6.1: what stands around the house, with its own ground (missing: plain ground). */ around?: THREE.Object3D[]; sun?: { az: number; alt: number } } = {}): string | null {
  let renderer: THREE.WebGLRenderer, closed = () => {};
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    closed = viewOpened();
  } catch {
    return null;
  }
  // The sheets keep the drawing-like 5.0 look whatever the 3D view's quality is (the look is switched back after).
  // 6.0: design previews (styles, alternatives) use the 6.0 materials.
  const was = bV6.on, sky = v6.sceneEnv, lite = v6.lite;
  setBuildingLook(!!extra.rich);
  try {
    renderer.setSize(pxW, pxH, false);
    renderer.setClearColor(0xffffff);
    renderer.shadowMap.enabled = true;
    const scene = new THREE.Scene();
    const solids = visibleSolids(model, o);
    for (const s of solids) {
      const g = (extra.solid?.(s) ?? solidGroup(s)).clone();
      g.traverse((o) => { o.visible = true; }); // the live 3D view may have hidden them behind its joined meshes
      scene.add(g);
    }
    const sb = solidsBounds(solids);
    const { box } = sb;
    let { c, R } = sb;
    // 6.0: a design preview frames the rooms (not the whole garden) from a steeper angle.
    const fo = extra.focus;
    if (fo) {
      c = new THREE.Vector3((fo.minX + fo.maxX) / 2, (fo.minY + fo.maxY) / 2, (fo.z0 + fo.z1) / 2);
      R = Math.max(2000, Math.hypot(fo.maxX - fo.minX, fo.maxY - fo.minY, fo.z1 - fo.z0) / 2);
    }
    // 6.1: grass and trees are dark things; a picture full of them is exposed like a photograph.
    if (extra.around) { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.9; }
    const ground = groundMesh(d, box);
    scene.add(...(extra.around ?? [ground]));
    setupLights(scene, c, R, extra.sun ?? { az: 210, alt: 50 }, true);
    const camera = snapshotCamera(c, R, pxW / pxH, ortho, extra.dir ? new THREE.Vector3(...extra.dir).normalize() : presetDir(view));
    renderer.render(scene, camera);
    return extra.jpeg ? renderer.domElement.toDataURL('image/jpeg', extra.jpeg) : renderer.domElement.toDataURL('image/png');
  } finally {
    closed();
    renderer.dispose();
    renderer.forceContextLoss();
    setBuildingLook(was, sky, lite);
  }
}

/** 6.1: the same picture; one with real materials is taken only when their surfaces have come. */
export async function buildingPicture(...a: Parameters<typeof renderBSnapshot>): Promise<string | null> {
  const [, model, , , , o, , extra] = a;
  if (extra?.rich) {
    const was = bV6.on, sky = v6.sceneEnv, lite = v6.lite;
    let all: THREE.Object3D[] = [];
    setBuildingLook(true);
    try { all = visibleSolids(model, o).map((s) => extra.solid?.(s) ?? solidGroup(s)); } finally { setBuildingLook(was, sky, lite); }
    await surfacesOf(all);
  }
  return renderBSnapshot(...a);
}

export const pt2 = (p: THREE.Vector3): Vec2 => v2(p.x, p.y);
export { presetDir, setupLights };
export type { ViewPreset };
