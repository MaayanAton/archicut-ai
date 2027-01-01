// 6.1: the houses of a landscape. Every kind of house is one of the houses of the neighbourhoods (src/town): it is
// photographed from its four sides and from above, and out there only its main shapes are drawn, with these pictures on
// them. A whole town then costs little, and its windows do not flicker in the distance. Where they stand: settle.ts.

import * as THREE from 'three';
import { mat } from '../../materials/catalog';
import { type Face, type Form, houseForm, type HouseStyle } from '../../town/form';
import { usualColors } from '../../town/house';
import { houseMesh, type Sheet, type Stuff } from '../../town/mesh';
import { housePaints } from '../../town/paints';
import { windowPictures } from '../../town/windows';
import { triangulate } from '../../site/poly';
import { alsoAwait } from '../../surface/store';
import { linear } from '../../surface/compose';
import type { QualityMode } from '../quality';
import { LAND_LIGHT_GLSL, SKY_AIR_GLSL, SKY_UNIFORMS_GLSL, type SkyUniforms } from '../sky';
import type { Home, Plan } from './settle';
import { landMatrix, type LandPlace } from './view';

/** The kinds of houses of a town. */
export type Town = 'suburb' | 'city' | 'village' | 'coast' | 'farm';
export interface Sort extends Plan { style: HouseStyle; look: number; floors: number; mirror?: boolean; shops?: boolean }
const S = (style: HouseStyle, look: number, w: number, d: number, floors: number, share: number, more: Partial<Sort> = {}): Sort => ({ style, look, w, d, floors, share, ...more });
export const TOWNS: Record<Town, Sort[]> = {
  suburb: [S('tiled', 0, 11.5, 9.5, 2, 3), S('modern', 0, 12.5, 9.5, 2, 3), S('tiled', 2, 12.5, 9, 1, 2), S('modern', 1, 11, 9.5, 2, 2, { mirror: true }), S('stone', 1, 11, 9.5, 2, 1.5), S('tiled', 3, 10.5, 9.5, 2, 2, { mirror: true }), S('modern', 2, 13.5, 10, 1, 1.5)],
  city: [S('flats', 0, 21, 13, 5, 3), S('flats', 1, 18, 12.5, 7, 3, { mirror: true }), S('flats', 2, 23, 13, 4, 2, { shops: true }), S('flats', 3, 19, 13, 9, 2), S('tower', 0, 20, 20, 16, 2, { tall: true }), S('tower', 1, 22, 20, 24, 2, { tall: true }), S('tower', 2, 19, 19, 12, 1.5, { tall: true })],
  village: [S('stone', 0, 10.5, 9, 2, 3), S('stone', 1, 11.5, 9.5, 1, 2), S('stone', 2, 9.5, 8.5, 2, 2, { mirror: true }), S('tiled', 0, 10.5, 9, 2, 2), S('farm', 1, 10, 8.5, 1, 1)],
  coast: [S('modern', 0, 12, 9.5, 2, 3), S('stone', 1, 10.5, 9, 2, 2), S('tiled', 1, 11, 9, 2, 2), S('modern', 1, 11, 9.5, 2, 2, { mirror: true })],
  farm: [S('farm', 0, 12.5, 8.5, 1, 3), S('farm', 1, 11, 8.5, 2, 2), S('farm', 2, 14.5, 9, 1, 2, { mirror: true })],
};

// ------------------------------------------------------------------ their main shapes

type Side = Face | 'top' | 'dull';
/** Corners in mm in the house's frame, with the side whose picture lies on them. */
export interface Hull { pos: number[]; nor: number[]; side: Side[]; idx: number[] }
type V3 = [number, number, number];

/** The main shapes of a house. level 0: with balconies and canopies; 1: walls and roofs; 2: one box with a roof. */
export function hull(f: Form, level: 0 | 1 | 2): Hull {
  const h: Hull = { pos: [], nor: [], side: [], idx: [] };
  const face = (side: Side, p: V3[]) => {
    const a = p[0], b = p[1], c = p[2], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]), at = h.side.length;
    if (l < 1) return;
    for (const q of p) { h.pos.push(...q); h.nor.push(n[0] / l, n[1] / l, n[2] / l); h.side.push(side); }
    for (let i = 2; i < p.length; i++) h.idx.push(at, at + i - 1, at + i);
  };
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, top: Side | null) => {
    face('s', [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]); face('e', [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]);
    face('n', [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]]); face('w', [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]]);
    if (top) face(top, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
  };
  const size = (b: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }) => (b.x1 - b.x0) * (b.y1 - b.y0) * (b.z1 - b.z0), most = Math.max(...f.blocks.map(size)), main = f.blocks.filter((b) => level === 0 || size(b) > most * (level === 1 ? 0.06 : 0.3));
  /** The walls go down into the ground, so that no house floats on a slope. */
  const foot = (b: { x0: number; x1: number; y0: number; y1: number }) => {
    const { x0, x1, y0, y1 } = b, z = -2600;
    face('dull', [[x0, y0, z], [x1, y0, z], [x1, y0, 0], [x0, y0, 0]]); face('dull', [[x1, y0, z], [x1, y1, z], [x1, y1, 0], [x1, y0, 0]]); face('dull', [[x1, y1, z], [x0, y1, z], [x0, y1, 0], [x1, y1, 0]]); face('dull', [[x0, y1, z], [x0, y0, z], [x0, y0, 0], [x0, y1, 0]]);
  };
  const rise = (p: { x: number; y: number }, s: { c: number; cx: number; cy: number }) => s.c + s.cx * p.x + s.cy * p.y;
  if (level === 2) {
    const x0 = Math.min(...main.map((b) => b.x0)), x1 = Math.max(...main.map((b) => b.x1)), y0 = Math.min(...main.map((b) => b.y0)), y1 = Math.max(...main.map((b) => b.y1)), z1 = Math.max(...main.map((b) => b.z1 + (b.edge ?? 0)));
    const on = f.roofs.flatMap((r) => r.outer.map((p) => ({ ...p, z: rise(p, r.slope) })));
    foot({ x0, x1, y0, y1 });
    box(x0, y0, 0, x1, y1, z1, on.length ? null : 'top');
    if (on.length) {
      const a = Math.min(...on.map((p) => p.x)), b = Math.max(...on.map((p) => p.x)), c = Math.min(...on.map((p) => p.y)), d = Math.max(...on.map((p) => p.y)), lo = z1 - 150, hi = Math.max(...on.map((p) => p.z));
      if (b - a >= d - c) { const m = (c + d) / 2, i = (d - c) * 0.32; face('top', [[a, c, lo], [b, c, lo], [b - i, m, hi], [a + i, m, hi]]); face('top', [[b, d, lo], [a, d, lo], [a + i, m, hi], [b - i, m, hi]]); face('top', [[b, c, lo], [b, d, lo], [b - i, m, hi]]); face('top', [[a, d, lo], [a, c, lo], [a + i, m, hi]]); }
      else { const m = (a + b) / 2, i = (b - a) * 0.32; face('top', [[b, c, lo], [b, d, lo], [m, d - i, hi], [m, c + i, hi]]); face('top', [[a, d, lo], [a, c, lo], [m, c + i, hi], [m, d - i, hi]]); face('top', [[a, c, lo], [b, c, lo], [m, c + i, hi]]); face('top', [[b, d, lo], [a, d, lo], [m, d - i, hi]]); }
    }
    return h;
  }
  for (const b of main) { if (b.z0 < 300) foot(b); box(b.x0, b.y0, b.z0 < 300 ? 0 : b.z0, b.x1, b.y1, b.z1 + (b.edge ?? 0), b.top === null ? null : 'top'); }
  for (const g of f.gables) {
    const nx = g.b.y - g.a.y, ny = -(g.b.x - g.a.x);
    face(Math.abs(ny) > Math.abs(nx) ? (ny < 0 ? 's' : 'n') : nx > 0 ? 'e' : 'w', [[g.a.x, g.a.y, g.z], [g.b.x, g.b.y, g.z], [(g.a.x + g.b.x) / 2, (g.a.y + g.b.y) / 2, g.top]]);
  }
  for (const r of f.roofs) for (const t of triangulate(r.outer)) face('top', t.map((i): V3 => [r.outer[i].x, r.outer[i].y, rise(r.outer[i], r.slope)]));
  if (level === 0) for (const b of f.bits) {
    const w = b.x1 - b.x0, d = b.y1 - b.y0;
    if (b.from > 1 || w * d < 2.2e6 || Math.min(w, d) < 800) continue;
    box(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, b.z1 > f.h * 0.8 ? 'top' : 'dull');
    face('dull', [[b.x0, b.y1, b.z0], [b.x1, b.y1, b.z0], [b.x1, b.y0, b.z0], [b.x0, b.y0, b.z0]]);
  }
  return h;
}

// ------------------------------------------------------------------ their pictures

const SIDES: Side[] = ['s', 'e', 'n', 'w', 'top', 'dull'];
interface Cell { x: number; y: number; w: number; h: number }
/** What is seen of a house in its pictures: its box (mm), and where each picture lies (points, with a margin of PAD). */
interface Shots { box: { x0: number; y0: number; x1: number; y1: number; h: number }; cells: Record<Side, Cell>; px: number }
const PAD = 3;
/** Points per metre of the pictures. Towers are looked at from farther away. */
const SHARP: Record<QualityMode, number> = { performance: 9, balanced: 13, high: 18, pro: 18 };

/** Lays the pictures of all houses side by side. */
export function layOut(forms: Form[], hulls: Hull[], sorts: Sort[], sharp: number): { w: number; h: number; shots: Shots[] } {
  const shots = forms.map((_, i): Shots => {
    const p = hulls[i].pos, box = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, h: 0 }, px = sharp * (sorts[i].tall ? 0.5 : sorts[i].style === 'flats' ? 0.7 : 1);
    for (let k = 0; k < p.length; k += 3) { box.x0 = Math.min(box.x0, p[k]); box.x1 = Math.max(box.x1, p[k]); box.y0 = Math.min(box.y0, p[k + 1]); box.y1 = Math.max(box.y1, p[k + 1]); box.h = Math.max(box.h, p[k + 2]); }
    const size = (w: number, h: number): Cell => ({ x: 0, y: 0, w: Math.ceil((w / 1000) * px) + 2 * PAD, h: Math.ceil((h / 1000) * px) + 2 * PAD }), w = box.x1 - box.x0, d = box.y1 - box.y0;
    return { box, px, cells: { s: size(w, box.h), e: size(d, box.h), n: size(w, box.h), w: size(d, box.h), top: size(w, d), dull: { x: 0, y: 0, w: 4 + 2 * PAD, h: 4 + 2 * PAD } } };
  });
  const all = shots.flatMap((s) => SIDES.map((k) => s.cells[k])).sort((a, b) => b.h - a.h || b.w - a.w), area = all.reduce((a, c) => a + c.w * c.h, 0), W = Math.max(256, Math.min(4096, Math.ceil(Math.max(Math.sqrt(area * 1.15), ...all.map((c) => c.w)) / 64) * 64));
  let x = 0, y = 0, row = 0;
  for (const c of all) { if (x + c.w > W) { x = 0; y += row; row = 0; } c.x = x; c.y = y; x += c.w; row = Math.max(row, c.h); }
  return { w: W, h: Math.ceil((y + row) / 4) * 4, shots };
}

/** Where a corner lies in the pictures (points). */
function spot(s: Shots, side: Side, x: number, y: number, z: number): [number, number] {
  const b = s.box, c = s.cells[side], k = s.px / 1000, v = Math.max(0, z);
  const [u, w] = side === 's' ? [x - b.x0, v] : side === 'n' ? [b.x1 - x, v] : side === 'e' ? [y - b.y0, v] : side === 'w' ? [b.y1 - y, v] : side === 'top' ? [x - b.x0, y - b.y0] : [2 / k, 2 / k];
  return [c.x + PAD + u * k, c.y + PAD + w * k];
}

/** Colours of pictures that are only toned by the houses, and the share of glass of a surface. */
const TONED: Partial<Record<Stuff, string>> = { stone: 'stone-cladding', wood: 'wood-cladding', timber: 'fw-natural', roof: 'roof-marseille' };
const GLASS: Partial<Record<Stuff, number>> = { window: 1, glass: 0.55, gloss: 0.8 };
const PATTERN: Partial<Record<Stuff, number>> = { stone: 1, roof: 2, wood: 3, window: 4 };

/** A whole house as one shape for its pictures: colour and share of glass in the corners. */
function subject(sort: Sort): { form: Form; geo: THREE.BufferGeometry; wall: THREE.Color } {
  const form = houseForm(sort.style, { w: sort.w * 1000, d: sort.d * 1000, floors: sort.floors, floorH: sort.style === 'stone' ? 3300 : 3100, look: sort.look, mirror: sort.mirror, shops: sort.shops }), colors = usualColors(sort.style, sort.look);
  const sheets = houseMesh(form, housePaints(colors), 1), pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const [k, s] of Object.entries(sheets) as [Stuff, Sheet][]) {
    if (k === 'haze') continue;
    const at = pos.length / 3, n = s.pos.length / 3, tone = TONED[k] ? linear(mat(TONED[k]!).color) : null, glass = GLASS[k] ?? 0, pattern = PATTERN[k] ?? 0;
    for (let i = 0; i < n; i++) {
      const c = k === 'window' ? [1, 1, 1] : k === 'glass' ? [0.35, 0.4, 0.42] : s.col.length ? [s.col[i * 3], s.col[i * 3 + 1], s.col[i * 3 + 2]] : [0.5, 0.5, 0.5];
      pos.push(s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]); col.push(...c.map((v, q) => v * (tone ? tone[q] : 1)), glass); uv.push(s.uv[i * 2] ?? 0, s.uv[i * 2 + 1] ?? 0, pattern);
    }
    for (const i of s.idx) idx.push(at + i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('tone', new THREE.Float32BufferAttribute(col, 4)); geo.setAttribute('place', new THREE.Float32BufferAttribute(uv, 3)); geo.setIndex(idx);
  return { form, geo, wall: new THREE.Color().setRGB(...linear(colors.wall)) };
}

/** What the pictures are taken with: kept for every renderer. */
interface Kit { paint: THREE.ShaderMaterial; small: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> }
const KITS = new WeakMap<THREE.WebGLRenderer, Kit>();
const MORE = 3;
function kitOf(r: THREE.WebGLRenderer): Kit {
  let k = KITS.get(r);
  if (k) return k;
  const paint = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { rooms: { value: null } },
    vertexShader: 'attribute vec4 tone; attribute vec3 place; varying vec4 vTone; varying vec3 vPlace; void main() { vTone = tone; vPlace = place; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D rooms; varying vec4 vTone; varying vec3 vPlace;
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** Stones, tiles and boards: each has a shade of its own. */
float each(vec2 size) { float row = floor(vPlace.y / size.y); return h21(vec2(floor(vPlace.x / size.x + 0.5 * mod(row, 2.0)), row)); }
void main() {
  vec3 c = vTone.rgb; int k = int(vPlace.z + 0.5);
  if (k == 1) c *= 0.84 + 0.32 * each(vec2(430.0, 250.0));
  if (k == 2) c *= (0.78 + 0.3 * each(vec2(205.0, 345.0))) * (0.78 + 0.34 * fract(vPlace.y / 345.0));
  if (k == 3) c *= 0.8 + 0.4 * each(vec2(2400.0, 120.0));
  if (k == 4) c *= texture2D(rooms, vPlace.xy).rgb * 0.8;
  gl_FragColor = vec4(c, vTone.a);
}`,
  });
  // Makes the large picture smaller, and darkens what lies behind other parts: niches of windows, walls under balconies and eaves.
  const small = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { map: { value: null }, depth: { value: null }, corner: { value: new THREE.Vector2() }, size: { value: new THREE.Vector2() }, reach: { value: 1 }, step: { value: 1 }, wall: { value: new THREE.Color() } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform highp sampler2D map; uniform highp sampler2D depth; uniform vec2 corner; uniform vec2 size; uniform float reach; uniform float step; uniform vec3 wall;
void main() {
  ivec2 p = ivec2(floor(gl_FragCoord.xy - corner)) * ${MORE}, top = ivec2(size) - 1; vec4 c = vec4(0.0); float z = 0.0, n = 0.0;
  for (int i = 0; i < ${MORE}; i++) for (int j = 0; j < ${MORE}; j++) { ivec2 q = min(p + ivec2(i, j), top); float d = texelFetch(depth, q, 0).r; if (d < 1.0) { c += texelFetch(map, q, 0); z += d; n += 1.0; } }
  if (n < 0.5) { gl_FragColor = vec4(wall, 0.0); return; }
  c /= n; z /= n;
  float dark = 0.0;
  for (int k = 0; k < 20; k++) {
    float a = float(k) * 2.39996, r = k < 10 ? 380.0 : 1500.0;
    ivec2 q = clamp(p + ivec2(vec2(cos(a), sin(a)) * r * (0.55 + 0.45 * float(k % 3) * 0.5) / step), ivec2(0), top);
    float d = (z - texelFetch(depth, q, 0).r) * reach;
    dark += clamp(d / r, 0.0, 1.0) * smoothstep(4.0, 2.0, d / r) * (0.75 + 0.5 * sin(a));
  }
  gl_FragColor = vec4(c.rgb * (1.0 - 0.62 * min(1.0, dark / 20.0 * 1.5)), c.a);
}`,
  }));
  small.frustumCulled = false;
  KITS.set(r, k = { paint, small });
  return k;
}

const pause = () => new Promise<void>((ok) => { setTimeout(ok, 0); });

/** Photographs the houses; one picture holds all of them. */
async function photograph(r: THREE.WebGLRenderer, list: { form: Form; geo: THREE.BufferGeometry; wall: THREE.Color }[], plan: ReturnType<typeof layOut>, alive: () => boolean): Promise<THREE.WebGLRenderTarget | null> {
  const out = new THREE.WebGLRenderTarget(plan.w, plan.h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  out.texture.colorSpace = THREE.SRGBColorSpace; out.texture.anisotropy = 4;
  const cells = plan.shots.flatMap((s) => SIDES.map((k) => s.cells[k])), W = Math.max(...cells.map((c) => c.w)) * MORE, H = Math.max(...cells.map((c) => c.h)) * MORE;
  const big = new THREE.WebGLRenderTarget(W, H, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  big.texture.colorSpace = THREE.SRGBColorSpace; big.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
  const { paint, small } = kitOf(r), u = small.material.uniforms, scene = new THREE.Scene(), flat = new THREE.Scene(), cam = new THREE.OrthographicCamera(), clear = new THREE.Color(), D = 200000;
  flat.add(small); paint.uniforms.rooms.value = windowPictures(512)?.day ?? null;
  for (const [i, x] of list.entries()) {
    if (!alive()) break;
    const s = plan.shots[i], b = s.box, k = 1000 / s.px, old = r.getRenderTarget(), auto = r.autoClear, alpha = r.getClearAlpha(); r.getClearColor(clear);
    r.autoClear = false; r.setClearColor(0x000000, 0);
    const mesh = new THREE.Mesh(x.geo, paint); mesh.frustumCulled = false; scene.clear(); scene.add(mesh);
    for (const side of SIDES) {
      const c = s.cells[side], w = c.w * MORE, h = c.h * MORE, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      big.viewport.set(0, 0, w, h); big.scissor.copy(big.viewport); big.scissorTest = true; r.setRenderTarget(big); r.clear();
      if (side !== 'dull') {
        // The frame of the picture with its margin, seen from each side.
        const e = PAD * k, wide = c.w * k, high = c.h * k, mid: V3 = [cx, cy, 0], eye: V3 = side === 's' ? [cx, cy - D / 2, 0] : side === 'n' ? [cx, cy + D / 2, 0] : side === 'e' ? [cx + D / 2, cy, 0] : side === 'w' ? [cx - D / 2, cy, 0] : [cx, cy, D / 2], half = side === 's' || side === 'n' || side === 'top' ? (b.x1 - b.x0) / 2 : (b.y1 - b.y0) / 2;
        cam.left = -half - e; cam.right = cam.left + wide; cam.bottom = side === 'top' ? -(b.y1 - b.y0) / 2 - e : -e; cam.top = cam.bottom + high; cam.near = 1000; cam.far = D; cam.updateProjectionMatrix();
        cam.up.set(0, side === 'top' ? 1 : 0, side === 'top' ? 0 : 1); cam.position.set(...eye); cam.lookAt(...mid); cam.updateMatrixWorld();
        r.render(scene, cam);
      }
      u.map.value = big.texture; u.depth.value = big.depthTexture; u.corner.value.set(c.x, c.y); u.size.value.set(w, h); u.reach.value = D - 1000; u.step.value = k / MORE; u.wall.value.copy(x.wall);
      out.viewport.set(c.x, c.y, c.w, c.h); out.scissor.copy(out.viewport); out.scissorTest = true;
      out.texture.generateMipmaps = i === list.length - 1 && side === SIDES[SIDES.length - 1];
      r.setRenderTarget(out); r.render(flat, cam);
    }
    r.setRenderTarget(old); r.autoClear = auto; r.setClearColor(clear, alpha);
    await pause();
  }
  big.depthTexture.dispose(); big.dispose(); u.map.value = u.depth.value = null; paint.uniforms.rooms.value = null;
  if (!alive()) { out.dispose(); return null; }
  return out;
}

// ------------------------------------------------------------------ drawing them

const TO_LAND = 'vec2 toLand(vec2 d) { return vec2(d.x * landTurn.x + d.y * landTurn.y, d.y * landTurn.x - d.x * landTurn.y); }';
const homeVert = /* glsl */ `
attribute vec4 foot;   // place (u, v), height, turn
attribute vec3 look;   // brightness, warmth, a number of its own
attribute vec2 spot;
uniform vec2 landTurn;
varying vec2 vSpot;
varying vec3 vN;
varying vec3 vEye;
varying vec4 vAir;
varying vec3 vSky;
varying vec3 vTint;
varying vec3 vHere;
flat varying float vOwn;
${SKY_UNIFORMS_GLSL}
${SKY_AIR_GLSL}
void main() {
  float c = cos(foot.w), s = sin(foot.w);
  vec3 p = vec3(position.x * c - position.y * s, position.x * s + position.y * c, position.z) + foot.xyz;
  vN = vec3(normal.x * c - normal.y * s, normal.x * s + normal.y * c, normal.z);
  vec4 w = modelMatrix * vec4(p, 1.0);
  vec3 g = w.xyz - cameraPosition; float far = length(g); g /= far;
  vAir = vec4(skyHaze(g), far); vEye = g;
  // What the windows mirror: the sky low over the horizon on the other side.
  vec3 n = vec3(vN.x * landTurn.x - vN.y * landTurn.y, vN.x * landTurn.y + vN.y * landTurn.x, vN.z), m = reflect(g, n);
  vSky = mix(skyHaze(m), skyClear(normalize(vec3(m.xy, max(m.z, 0.05)))) * (1.0 - dusk) * skyIntensity, smoothstep(0.02, 0.5, m.z));
  vSpot = spot; vTint = look.x * (1.0 + look.y * vec3(1.0, 0.2, -0.8)); vHere = position; vOwn = look.z;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const homeFrag = /* glsl */ `
precision highp float;
uniform sampler2D map;
uniform float landFog;
uniform vec2 landTurn;
varying vec2 vSpot;
varying vec3 vN;
varying vec3 vEye;
varying vec4 vAir;
varying vec3 vSky;
varying vec3 vTint;
varying vec3 vHere;
flat varying float vOwn;
${SKY_UNIFORMS_GLSL}
${LAND_LIGHT_GLSL}
${TO_LAND}
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
void main() {
  vec4 t = texture2D(map, vSpot);
  vec3 N = normalize(vN), sun = vec3(toLand(landDir.xy), landDir.z);
  float lit = smoothstep(-0.02, 0.05, sun.z), glass = t.a;
  // The sun, the sky, and what the ground throws back.
  vec3 e = landSun * lit * max(dot(N, sun), 0.0) + landSky * (0.56 + 0.44 * N.z) + (landSun * max(sun.z, 0.0) + landSky) * 0.17 * (0.5 - 0.5 * N.z);
  vec3 col = t.rgb * vTint * e * 0.31830989;
  float F = 0.06 + 0.94 * pow(1.0 - min(abs(dot(vEye, vec3(N.x * landTurn.x - N.y * landTurn.y, N.x * landTurn.y + N.y * landTurn.x, N.z))), 1.0), 5.0);
  col = col * (1.0 - 0.35 * glass) + vSky * glass * min(1.0, F * 1.7);
  if (night > 0.01 && abs(N.z) < 0.5) {
    // Some rooms are lit; every room has its own light.
    vec3 room = vec3(floor((abs(N.x) > abs(N.y) ? vN.x * 7.0 : 0.0) + vec2(vHere.x + vHere.y * 0.37, vHere.z) / vec2(3.1, 3.1)), vOwn * 91.0);
    float a = h31(room), on = smoothstep(0.62, 0.66, a);
    col += glass * on * night * mix(vec3(1.0, 0.62, 0.28), vec3(1.0, 0.8, 0.56), fract(a * 37.0)) * (0.35 + 0.75 * fract(a * 71.0)) * 0.8;
  }
  gl_FragColor = vec4(landDim * landAir(col, vAir.rgb, vAir.a * landFog), 1.0);
}`;

/** The shadow of a house: the outline of its foot and of its top, where the sun throws them on the ground. */
const shadeVert = /* glsl */ `
attribute vec2 corner;
attribute vec4 foot;
attribute vec4 size;   // half width, half depth, height
attribute vec2 tilt;
uniform vec2 landTurn;
varying float vFar;
${SKY_UNIFORMS_GLSL}
${TO_LAND}
void main() {
  float c = cos(foot.w), s = sin(foot.w), up = clamp(landDir.z, 0.08, 0.99);
  vec2 m = -normalize(toLand(landDir.xy) + 1e-5) * min(size.z * sqrt(1.0 - up * up) / up, size.z * 6.0), q = vec2(m.x * c + m.y * s, m.y * c - m.x * s);
  int i = int(corner.x + 0.5), k = corner.y < 0.5 ? (i + 3) % 4 : i;
  vec2 p = (i == 0 ? vec2(-1.0) : i == 1 ? vec2(1.0, -1.0) : i == 2 ? vec2(1.0) : vec2(-1.0, 1.0)) * size.xy;
  vec2 n = k == 0 ? vec2(0.0, -1.0) : k == 1 ? vec2(1.0, 0.0) : k == 2 ? vec2(0.0, 1.0) : vec2(-1.0, 0.0);
  if (dot(n, q) > 0.0) p += q;
  vec2 g = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  vec4 w = modelMatrix * vec4(foot.xy + g, foot.z + dot(tilt, g) + 0.15, 1.0);
  vFar = length(w.xyz - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const shadeFrag = /* glsl */ `
precision highp float;
uniform float landFog;
varying float vFar;
${SKY_UNIFORMS_GLSL}
void main() {
  vec3 k = landSun * max(landDir.z, 0.0) / max(landSun * max(landDir.z, 0.0) + landSky, vec3(1e-5));
  gl_FragColor = vec4(1.0 - k * 0.86 * exp(-vFar * landFog * 1.2) * smoothstep(0.02, 0.09, landDir.z), 1.0);
}`;

/** Up to these distances (m) houses have their balconies, and their own walls and roofs. */
const LEVELS: Record<QualityMode, [number, number]> = { performance: [110, 320], balanced: [180, 520], high: [280, 800], pro: [320, 1000] };

/** The houses of a landscape, as a part of its far layer. */
export class Homes {
  readonly far = new THREE.Group();
  onReady: (() => void) | null = null;
  private gone = false;
  private bin: { dispose(): void }[] = [];

  constructor(list: Home[], sorts: Sort[], renderer: THREE.WebGLRenderer | null, place: LandPlace, sky: SkyUniforms, fog: number, mode: QualityMode) {
    if (!list.length || !renderer) return;
    alsoAwait(this.build(list, sorts, renderer, place, sky, fog, mode).catch((e) => console.warn('homes', e)));
  }

  private async build(list: Home[], sorts: Sort[], renderer: THREE.WebGLRenderer, place: LandPlace, sky: SkyUniforms, fog: number, mode: QualityMode) {
    const things: ReturnType<typeof subject>[] = [];
    for (const s of sorts) { things.push(subject(s)); await pause(); if (this.gone) return; }
    const hulls = things.map((t) => ([0, 1, 2] as const).map((l) => hull(t.form, l))), plan = layOut(things.map((t) => t.form), hulls.map((h) => h[0]), sorts, SHARP[mode]);
    const map = await photograph(renderer, things, plan, () => !this.gone);
    for (const t of things) t.geo.dispose();
    if (!map) return;
    const uniforms = { ...sky, map: { value: map.texture }, landTurn: { value: new THREE.Vector2(Math.cos(place.dir), Math.sin(place.dir)) }, landFog: { value: 1.6 / fog } }, M = landMatrix(place);
    const walls = new THREE.ShaderMaterial({ name: 'far-homes', vertexShader: homeVert, fragmentShader: homeFrag, uniforms });
    const shade = new THREE.ShaderMaterial({ name: 'far-homes-shade', vertexShader: shadeVert, fragmentShader: shadeFrag, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
    this.bin.push(map, walls, shade);
    const add = (g: THREE.InstancedBufferGeometry, m: THREE.Material, name: string, order: number) => { const x = new THREE.Mesh(g, m); x.matrixAutoUpdate = false; x.matrix.copy(M); x.frustumCulled = false; x.name = name; x.renderOrder = order; x.userData.viewOnly = true; this.far.add(x); this.bin.push(g); };
    const foot = (l: Home[]) => { const a = new Float32Array(l.length * 4); l.forEach((t, i) => a.set([t.u, t.v, t.h, t.turn], i * 4)); return new THREE.InstancedBufferAttribute(a, 4); };
    const [n0, n1] = LEVELS[mode];
    for (const [k] of sorts.entries()) for (const level of [0, 1, 2] as const) {
      const mine = list.filter((t) => t.kind === k && (t.r < n0 ? 0 : t.r < n1 * (sorts[k].tall ? 1.8 : 1) ? 1 : 2) === level);
      if (!mine.length) continue;
      const h = hulls[k][level], s = plan.shots[k], g = new THREE.InstancedBufferGeometry(), at = new Float32Array(h.side.length * 2), look = new Float32Array(mine.length * 3);
      h.side.forEach((side, i) => { const [x, y] = spot(s, side, h.pos[i * 3], h.pos[i * 3 + 1], h.pos[i * 3 + 2]); at[i * 2] = x / plan.w; at[i * 2 + 1] = y / plan.h; });
      mine.forEach((t, i) => look.set([t.bright, t.warm, t.seed], i * 3));
      g.setAttribute('position', new THREE.Float32BufferAttribute(h.pos.map((v) => v / 1000), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(h.nor, 3)); g.setAttribute('spot', new THREE.BufferAttribute(at, 2)); g.setIndex(h.idx);
      g.setAttribute('foot', foot(mine)); g.setAttribute('look', new THREE.InstancedBufferAttribute(look, 3)); g.instanceCount = mine.length;
      add(g, walls, 'far-homes', 0);
    }
    // Their shadows on the ground, as far as they can be told apart.
    const close = list.filter((t) => t.r < 1500);
    if (close.length) {
      const g = new THREE.InstancedBufferGeometry(), size = new Float32Array(close.length * 4), tilt = new Float32Array(close.length * 2);
      close.forEach((t, i) => { const f = things[t.kind].form, eaves = Math.max(...f.blocks.map((b) => b.z1 + (b.edge ?? 0))); size.set([sorts[t.kind].w / 2, sorts[t.kind].d / 2, (eaves + 0.55 * Math.max(0, f.h - eaves)) / 1000, 0], i * 4); tilt.set([t.du, t.dv], i * 2); });
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(24).fill(0), 3)); g.setAttribute('corner', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 1, 1, 2, 0, 2, 1, 3, 0, 3, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);
      g.setAttribute('foot', foot(close)); g.setAttribute('size', new THREE.InstancedBufferAttribute(size, 4)); g.setAttribute('tilt', new THREE.InstancedBufferAttribute(tilt, 2)); g.instanceCount = close.length;
      add(g, shade, 'far-homes-shade', 2);
    }
    this.onReady?.();
  }

  dispose() { this.gone = true; for (const b of this.bin) b.dispose(); this.far.clear(); }
}
