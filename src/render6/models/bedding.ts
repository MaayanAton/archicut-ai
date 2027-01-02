// 6.1: a bed that is made: the simulated duvet laid over this bed's own mattress, pillows against the headboard, softer
// ones in front of them and a blanket across the foot. The cloth keeps its folds; only its flat middle is stretched.

import * as THREE from 'three';
import { linenNow, SIM, SIM_DROP, SIM_FOLD, type Linen, type Sheet } from '../../library/cloth';
import { ACCENTS, type Mattress } from '../../building/beds61';
import { finishMaterial, finishRepeat, v6 } from '../../materials/three';
import { richFinish, type FinishLike } from '../../materials/finish';

type Role = 'duvet' | 'flap' | 'pillow' | 'accent' | 'throw';
export interface Cloth { role: Role; g: THREE.BufferGeometry }

type Move = (x: number, y: number, z: number, out: THREE.Vector3) => void;
const T = new THREE.Vector3();

/** A sheet as a surface, every k-th point, moved; its picture coordinates are mm along the cloth. rows = part of it. */
function surface(s: Sheet, k: number, move: Move, rows?: [number, number]): THREE.BufferGeometry {
  const pick = (a: number, b: number) => { const o: number[] = []; for (let i = a; i < b; i += k) o.push(i); if (o[o.length - 1] !== b) o.push(b); return o; };
  const I = pick(0, s.n[0] - 1), J = pick(rows ? rows[0] : 0, rows ? rows[1] : s.n[1] - 1), pos = new Float32Array(I.length * J.length * 3), uv = new Float32Array(I.length * J.length * 2), idx: number[] = [];
  J.forEach((j, b) => I.forEach((i, a) => {
    const q = (j * s.n[0] + i) * 3, o = b * I.length + a;
    move(s.p[q], s.p[q + 1], s.p[q + 2], T);
    pos.set([T.x, T.y, T.z], o * 3); uv.set([i * s.step[0], (j + s.from) * s.step[1]], o * 2);
    if (a && b) { const c = o - I.length; if (s.back) idx.push(c - 1, o, c, c - 1, o - 1, o); else idx.push(c - 1, c, o, c - 1, o, o - 1); }
  }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Everything that lies on one mattress. far = 0 all points, 1 every second, 2 every third. */
export function bedding(l: Linen, m: Mattress, o: { throw: boolean; far: 0 | 1 | 2; seed: number }): Cloth[] {
  const out: Cloth[] = [], W = m.x1 - m.x0, L = m.y1 - m.y0, cx = (m.x0 + m.x1) / 2, id = W < 1250 ? 'single' : 'duvet', k = o.far + 1, half = SIM[id].half;
  // ---- the duvet: its middle is stretched, the last hand's breadth at the edges and the fold at the head are not
  const H = W / 2 + 7, E = 90, wide = (H - E) / (half - E), fold = Math.min(1500, L - 540), A = 110, B = 420, long = (fold - A - B) / (SIM_FOLD - A - B);
  const tight = m.rails ? 0.05 : 1, ks = Math.min(1.05, m.side / SIM_DROP), kf = Math.min(1.05, m.foot / SIM_DROP), ox = tight * Math.min(0.85, 0.25 + ks * 0.6), oy = m.tuck || m.rails ? 0.05 : Math.min(0.85, 0.25 + kf * 0.6);
  const lay: Move = (x, y, z, q) => {
    const s = Math.sign(x), a = Math.abs(x), ex = Math.max(0, a - half), ey = Math.max(0, -y);
    q.x = cx + s * (a <= half - E ? a * wide : a <= half ? H - (half - a) : H + ex * ox);
    q.y = m.y0 - 7 + (y < 0 ? y * oy : y < A ? y : y < SIM_FOLD - B ? A + (y - A) * long : fold - (SIM_FOLD - y));
    // Hanging parts: as far down as the frame lets them; the corners, which hang lowest, are gathered up.
    const t = z < -SIM_DROP ? -SIM_DROP + (z + SIM_DROP) * 0.3 : z, w = ex + ey > 1 ? (ex * ks + ey * kf) / (ex + ey) : Math.max(ks, kf);
    q.z = m.top + 3 + (t < 0 ? t * w : t);
  };
  const [top, flap] = l[id];
  out.push({ role: 'duvet', g: surface(top, k, lay) }, { role: 'flap', g: surface(flap, k, lay) });
  if (o.throw) {
    // A blanket over the duvet: a band of its surface, a little above it, closed at its two edges.
    const at = (mm: number) => Math.round((mm + 260) / top.step[1] / k) * k, r0 = at(230), r1 = at(620), g = surface(top, k, lay, [r0, r1]);
    g.computeVertexNormals();
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), u = g.getAttribute('uv'), cols = Math.ceil((top.n[0] - 1) / k) + 1, rows = p.count / cols, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const ring = (j: number, lift: number) => { for (let i = 0; i < cols; i++) { const q = j * cols + i; pos.push(p.getX(q) + n.getX(q) * lift, p.getY(q) + n.getY(q) * lift, p.getZ(q) + n.getZ(q) * lift); uv.push(u.getX(q), u.getY(q) + (lift < 5 ? (j ? 12 : -12) : 0)); } };
    ring(0, 1); for (let j = 0; j < rows; j++) ring(j, j === 0 || j === rows - 1 ? 9 : 12); ring(rows - 1, 1);
    for (let j = 1; j < rows + 2; j++) for (let i = 1; i < cols; i++) { const q = j * cols + i, c = q - cols; idx.push(c - 1, c, q, c - 1, q, q - 1); }
    const t = new THREE.BufferGeometry(); t.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); t.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); t.setIndex(idx); t.computeVertexNormals();
    out.push({ role: 'throw', g: t }); g.dispose();
  }
  // ---- pillows
  const pk = Math.min(3, k + (o.far ? 1 : 0)) as 1 | 2 | 3, n = id === 'single' ? 1 : 2, pw = Math.min(760, (W - 40) / n - 10);
  const put = (role: Role, x: number, y: number, tilt: number, w: number, d: number, turn: number, mirror: boolean, up = 0) => {
    const mat = new THREE.Matrix4().makeRotationZ(turn).multiply(new THREE.Matrix4().makeRotationX(tilt)).setPosition(x, y, m.top + up), kx = (w / 720) * (mirror ? -1 : 1), ky = d / 500;
    // The pillow stands on its lower edge, y = 0; it is thinner than the simulated one when it is small.
    const kz = Math.min(1.12, Math.max(0.8, d / 480));
    for (const s of l.pillow) out.push({ role, g: surface(mirror ? { ...s, back: !s.back } : s, pk, (X, Y, Z, q) => { q.set(X * kx, (Y + 250) * ky, Z * kz).applyMatrix4(mat); }) });
  };
  // Between rails one pillow lies flat.
  if (m.rails) { put('pillow', cx, m.y1 - 500, 0.1, Math.min(620, W - 90), 430, 0.04, false, 6); return out; }
  for (let i = 0; i < n; i++) {
    const x = cx + (n === 1 ? 0 : (i ? 1 : -1) * (pw / 2 + 4)), j = (i ? 1 : -1) * 0.03 * (1 + (o.seed % 3) * 0.4);
    if (!m.own) put('pillow', x, m.y1 - 330, 0.72, pw, 490, j, i === 1);
    put('accent', x - j * 300, m.y1 - (m.own ? 430 : 500), m.own ? 0.62 : 0.66, pw * 0.94, 460, -j * 1.6, i === 0, 8);
  }
  if (n === 2 && W > 1500) put('throw', cx + 20, m.y1 - 600, 0.78, 520, 340, 0.05, false, 10);
  return out;
}

/** The colour of the soft pillows and the blanket: the chosen one, or one that goes with the bed's own cover. */
function accentOf(choice: string, cover: string | null, seed: number): string {
  if (ACCENTS[choice]) return ACCENTS[choice];
  const c = new THREE.Color(cover ?? '#888888'), q = { h: 0, s: 0, l: 0 }; c.getHSL(q, THREE.SRGBColorSpace);
  if (cover && q.s > 0.13 && q.l > 0.06) return `#${c.setHSL(q.h, Math.min(0.42, q.s * 0.8), Math.min(0.68, Math.max(0.36, q.l + (q.l < 0.4 ? 0.16 : -0.04))), THREE.SRGBColorSpace).getHexString()}`;
  return Object.values(ACCENTS)[1 + (seed % 5)];
}

export interface Made { linen: string; accent: string; sheet: FinishLike; /** Colour of the headboard, when it is covered with cloth. */ cover: string | null; seed: number; fine: boolean; simple?: boolean }
/** The linen of a bed as meshes, or null while it is on its way (it is drawn again when it arrives). */
export function bedMeshes(beds: Mattress[], o: Made, id: string): THREE.Mesh[] | null {
  if (o.linen === 'bare') return [];
  const l = linenNow();
  if (!l) return null;
  const accent = accentOf(o.accent, o.cover, o.seed), fresh = o.fine, far = o.simple ? 2 : fresh || v6.texPx >= 1024 ? 0 : v6.texPx >= 512 ? 1 : 2, out: THREE.Mesh[] = [];
  const soft = new THREE.Color(o.sheet.color).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l;
  const look: Record<Role, FinishLike> = { duvet: o.sheet, flap: soft > 0.8 ? richFinish('cu-cotton', accent) : richFinish('cu-cotton', '#f3f1ec'), pillow: richFinish('cu-cotton', '#f6f4ef'), accent: o.sheet, throw: richFinish('boucle', accent) };
  for (const m of beds) for (const c of bedding(l, m, { throw: o.linen === 'throw', far, seed: o.seed })) {
    const f = look[c.role], rep = finishRepeat(f), uv = c.g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / rep.w, uv.getY(i) / rep.h);
    const mesh = new THREE.Mesh(c.g, finishMaterial(f, THREE.DoubleSide)); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.id = id;
    out.push(mesh);
  }
  return out;
}
