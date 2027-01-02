// 6.1: fences, railings, gates, street lamps, benches and bins in the 3D view and in the final render: posts with rails and
// bars, boards with gaps between them, glass in clamps, slatted seats, lamps with a shade. The plan, the sections and the
// tables keep their plain solids, so no size changes. Numbers in, triangles out (mm).

import { mat } from '../materials/catalog';
import type { FinishLike } from '../materials/finish';
import { lib, prm } from '../site/library';
import { hasStrip, lampStuff, NOSE, SEAT_CAP, stepsOf } from '../site/lights';
import { woodColor } from '../site/look';
import { elementOutline, elementPath } from '../site/outline';
import { insetPolygon, offsetPath, segmentQuads, signedArea } from '../site/poly';
import { seedOf } from '../render6/vegetation';
import type { ElementSolids } from '../site/prims';
import { linAt } from '../site/prims';
import type { SiteElement } from '../site/types';
import { linear } from '../surface/compose';
import { v2 } from '../geometry/vec';
import type { Detail, HouseMesh, Stuff } from './mesh';
import { bulbs, DARK, GARDEN, type Item, type Make, raisedBed, STEEL, stoneOutline, WOOD } from './garden';
import { add, Pieces, type V3, vary } from './pieces';
import { PARK } from './park';
import { PLAY } from './play';

// ------------------------------------------------------------------ along a line

/** A line on the ground with its height, and places along it. */
class Way {
  readonly pts: V3[]; readonly s: number[] = [0];
  constructor(pts: V3[]) { this.pts = pts; for (let i = 1; i < pts.length; i++) this.s.push(this.s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); }
  at(s: number): { p: V3; t: [number, number] } {
    let i = 0;
    while (i + 2 < this.pts.length && s > this.s[i + 1]) i++;
    const a = this.pts[i], b = this.pts[i + 1], l = this.s[i + 1] - this.s[i] || 1, k = Math.max(0, Math.min(1, (s - this.s[i]) / l));
    return { p: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], t: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] };
  }
  /** Its straight or gently curved pieces, from bend to bend. */
  runs(): [number, number][] {
    const out: [number, number][] = [], n = this.pts.length, dir = (i: number) => Math.atan2(this.pts[i + 1][1] - this.pts[i][1], this.pts[i + 1][0] - this.pts[i][0]);
    let from = 0;
    for (let i = 1; i + 1 < n; i++) { const d = Math.abs(Math.atan2(Math.sin(dir(i) - dir(i - 1)), Math.cos(dir(i) - dir(i - 1)))); if (d > 0.4) { out.push([from, this.s[i]]); from = this.s[i]; } }
    out.push([from, this.s[n - 1]]);
    return out.filter(([a, b]) => b - a > 60);
  }
  /** Posts at both ends of every piece and between them; and where the bars between two posts stand. */
  posts(every: number): { posts: number[]; fields: [number, number][] } {
    const posts: number[] = [], fields: [number, number][] = [];
    for (const [a, b] of this.runs()) { const n = Math.max(1, Math.round((b - a) / every)); for (let i = 0; i < n; i++) { const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 1)) / n; posts.push(p); fields.push([p, q]); } posts.push(b); }
    return { posts, fields };
  }
  /** Something between the points of the line, at a height over the ground. */
  rail(k: Pieces, z: number, w: number, h: number, c: V3, s: Stuff, leave = '', aside = 0) {
    for (let i = 0; i + 1 < this.pts.length; i++) {
      const a = this.pts[i], b = this.pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n: V3 = [(-(b[1] - a[1]) / l) * aside, ((b[0] - a[0]) / l) * aside, z], last = i + 2 === this.pts.length;
      k.beam(add(a, n), add(b, n), w, h, c, s, `${leave}${i ? 'u' : ''}${last ? '' : 'U'}`);
    }
  }
}
/** The line that the solids of a line element stand on. */
function wayOf(s: ElementSolids): { way: Way; h: number } | null {
  const pts: V3[] = [];
  let h = 0;
  for (const p of s.prims) {
    if (p.t !== 'prism' || p.poly.length !== 4) return null;
    const [a, b, c, d] = p.poly, A = v2((a.x + d.x) / 2, (a.y + d.y) / 2), B = v2((b.x + c.x) / 2, (b.y + c.y) / 2);
    if (!pts.length) pts.push([A.x, A.y, linAt(p.z0, A)]);
    pts.push([B.x, B.y, linAt(p.z0, B)]); h = linAt(p.z1, A) - linAt(p.z0, A);
  }
  return pts.length > 1 && h > 100 ? { way: new Way(pts), h } : null;
}

/** The colour of wooden parts; the picture of the wood only adds its grain. */
const woodTone = (e: SiteElement): V3 => linear(woodColor(e.finish?.color ?? e.color));

/** Bars that stand between two rails. */
function bars(k: Pieces, way: Way, fields: [number, number][], z0: number, z1: number, c: V3, detail: Detail) {
  const gap = detail ? 115 : 230, w = detail ? 14 : 27;
  for (const [a, b] of fields) {
    const n = Math.max(1, Math.round((b - a) / gap));
    for (let i = 1; i < n; i++) {
      const { p, t } = way.at(a + ((b - a) * i) / n), foot: V3 = [p[0], p[1], p[2] + z0];
      if (detail) k.post(foot, t, w, w, z1 - z0, c, 'flat', 'wW');
      else for (const q of [1, -1]) { const u: V3 = [t[0] * w * q, t[1] * w * q, 0], o = add(foot, u, -0.5); k.quad([o, add(o, u), add(add(o, u), [0, 0, z1 - z0]), add(o, [0, 0, z1 - z0])], c, 'flat'); }
    }
  }
}

function metalFence(k: Pieces, way: Way, h: number, c: V3, style: number, detail: Detail) {
  const { posts, fields } = way.posts(2300);
  for (const s of posts) { const { p, t } = way.at(s); k.post(p, t, 50, 50, h + 15, c, 'flat'); if (detail === 2) k.post(p, t, 110, 90, 10, c, 'flat'); }
  if (style === 1) {
    // Level slats, close together.
    const each = detail ? 98 : 196, n = Math.max(1, Math.floor((h - 40) / each));
    for (let i = 0; i < n; i++) way.rail(k, 60 + (each - 18) / 2 + i * each, 20, each - 18, c, 'flat', detail ? '' : 'wuU');
  } else if (style === 2) way.rail(k, h / 2 + 30, 40, h - 80, c, 'flat');
  else { way.rail(k, h - 14, 40, 28, c, 'flat'); way.rail(k, 95, 34, 28, c, 'flat'); bars(k, way, fields, 100, h - 20, c, detail); }
}

function woodFence(k: Pieces, way: Way, h: number, e: SiteElement, detail: Detail) {
  const style = Math.round(e.params.style ?? 0), c = woodTone(e), { posts, fields } = way.posts(style ? 2000 : 1800), T = 18;
  for (const s of posts) { const { p, t } = way.at(s), side: V3 = [-t[1] * 40, t[0] * 40, 0]; k.post(style ? add(p, side) : p, t, 75, 75, h + (style ? -80 : 40), vary(c, s), 'timber'); }
  if (!style) {
    // Level boards on both faces of nothing but the posts.
    const each = 107, n = Math.max(1, Math.round((h - 50) / each)), step = (h - 50) / n;
    for (let i = 0; i < n; i++) way.rail(k, 50 + step * (i + 0.5), T, step - 12, vary(c, i * 13 + 5), 'timber', '', -40);
    return;
  }
  way.rail(k, h * 0.78, 34, 60, vary(c, 3), 'timber', '', 18); way.rail(k, h * 0.22, 34, 60, vary(c, 8), 'timber', '', 18);
  const w = style === 2 ? 72 : 96, gap = style === 2 ? 58 : 12;
  for (const [a, b] of fields) {
    const n = Math.max(1, Math.round((b - a) / (w + gap)));
    for (let i = 0; i < n; i++) {
      const { p, t } = way.at(a + ((b - a) * (i + 0.5)) / n), q: V3 = [p[0] + t[1] * 8, p[1] - t[0] * 8, p[2] + 45], cc = vary(c, a + i * 31), H = h - 45;
      if (style !== 2 || detail < 1) { k.post(q, t, w, T, H, cc, 'timber'); continue; }
      // A picket: its top is a point.
      const u: V3 = [t[0] * w, t[1] * w, 0], v: V3 = [-t[1] * T, t[0] * T, 0], o = add(add(q, u, -0.5), v, -0.5), low: V3 = [0, 0, H - 50], tip = add(add(o, u, 0.5), [0, 0, H]);
      k.block(o, u, v, low, cc, 'timber', 'wW');
      const A = add(o, low), B = add(A, u), At = add(A, v), Bt = add(B, v), tt = add(tip, v);
      k.quad([A, B, tip, tip], cc, 'timber'); k.quad([Bt, At, tt, tt], cc, 'timber'); k.quad([B, Bt, tt, tip], cc, 'timber'); k.quad([At, A, tip, tt], cc, 'timber');
    }
  }
}

function glassFence(k: Pieces, way: Way, h: number, detail: Detail) {
  const { fields } = way.posts(1300);
  for (const [a, b] of fields) {
    const p = way.at(a + 12), q = way.at(b - 12), t = p.t, side: V3 = [-t[1] * 12, t[0] * 12, 0], z0: V3 = [0, 0, 70], z1: V3 = [0, 0, h - 30];
    k.quad([add(p.p, z0), add(q.p, z0), add(q.p, z1), add(p.p, z1)], [1, 1, 1], 'glass'); k.quad([add(q.p, z0), add(p.p, z0), add(p.p, z1), add(q.p, z1)], [1, 1, 1], 'glass');
    const edge = linear('#5d8276');
    k.block(add(add(p.p, side, -0.5), z1), [q.p[0] - p.p[0], q.p[1] - p.p[1], q.p[2] - p.p[2]], side, [0, 0, 3], edge, 'flat', 'w');
    if (detail) for (const m of [0.18, 0.82]) { const c = way.at(a + (b - a) * m); k.post(c.p, c.t, 60, 50, 150, STEEL, 'metal'); }
  }
  way.rail(k, h - 14, 45, 28, STEEL, 'metal');
}

function railing(k: Pieces, way: Way, h: number, c: V3, style: number, detail: Detail) {
  const { posts, fields } = way.posts(1250);
  for (const s of posts) { const { p, t } = way.at(s); k.post(p, t, 14, 45, h - 25, c, 'flat', 'wW'); if (detail === 2) k.post(p, t, 90, 90, 8, c, 'flat'); }
  way.rail(k, h - 20, 48, 40, c, 'flat');
  if (style === 1) for (let i = 1; i < 6; i++) way.rail(k, ((h - 40) * i) / 6 + 10, 12, 12, STEEL, 'metal', detail ? '' : 'w');
  else { way.rail(k, 90, 30, 12, c, 'flat'); bars(k, way, fields, 92, h - 38, c, detail); }
}

// ------------------------------------------------------------------ things that stand at a point, their front to -y

function gate(k: Pieces, e: SiteElement, c: V3, detail: Detail) {
  const w = prm(e, 'w'), h = prm(e, 'h'), style = Math.round(e.params.style ?? 0), T: [number, number] = [1, 0], way = new Way([[-w / 2 + 20, 0, 0], [w / 2 - 20, 0, 0]]), wood = style === 1;
  for (const s of [-1, 1]) { k.post([s * (w / 2 + 60), 0, 0], T, 120, 120, h + 80, c, 'flat'); k.post([s * (w / 2 + 60), 0, h + 80], T, 140, 140, 20, c, 'flat', ''); }
  const x = w / 2 - 20;
  for (const s of [-1, 1]) k.post([s * (x - 20), 0, 90], T, 40, 40, h - 100, c, 'flat', '');
  const one = new Way([[-x, 0, 0], [x, 0, 0]]);
  one.rail(k, h - 30, 40, 40, c, 'flat'); one.rail(k, 110, 40, 40, c, 'flat');
  if (wood) {
    const n = Math.max(2, Math.round((2 * x - 80) / 105)), step = (2 * x - 80) / n, tint = linear(e.color2 ?? mat('wood-slats').color);
    for (let i = 0; i < n; i++) k.post([-x + 40 + step * (i + 0.5), 0, 130], T, step - 8, 22, h - 180, vary(tint, i * 17 + 3), 'timber');
  } else bars(k, way, [[20, 2 * x - 20]], 130, h - 50, c, detail);
  // The lock and its handle.
  if (detail) { const z = Math.min(h - 150, 950); k.post([x - 75, 0, z - 90], T, 70, 46, 180, c, 'flat', ''); for (const s of [-1, 1]) { k.post([x - 75, s * 45, z], T, 16, 50, 16, STEEL, 'metal', ''); k.beam([x - 75, s * 62, z + 8], [x - 200, s * 62, z + 8], 16, 16, STEEL, 'metal'); } }
}

function bench(k: Pieces, e: SiteElement, detail: Detail) {
  const back = e.kind === 'bench', w = prm(e, 'w'), d = prm(e, 'd'), h = prm(e, 'h'), sh = back ? Math.min(prm(e, 'seatH'), h) : h, high = back && h - sh > 120, sd = high ? d * 0.8 : d, c = woodTone(e), y0 = -d / 2;
  const slat = 95, n = Math.max(2, Math.round((sd + 14) / (slat + 14))), step = (sd + 14) / n;
  for (let i = 0; i < n; i++) k.block([-w / 2, y0 + i * step, sh - 38], [w, 0, 0], [0, step - 14, 0], [0, 0, 38], vary(c, i * 11 + 2), 'timber');
  const legs = Math.max(2, Math.round(w / 1500) + 1), y1 = d / 2;
  for (let i = 0; i < legs; i++) {
    const x = -w / 2 + 220 + ((w - 440) * i) / (legs - 1), T: [number, number] = [1, 0];
    k.post([x, y0 + 70, 0], T, 12, 70, sh - 50, DARK, 'flat', 'wW'); k.post([x, y0 + sd - 90, 0], T, 12, 70, sh - 50, DARK, 'flat', 'wW');
    k.block([x - 6, y0 + 30, sh - 78], [12, 0, 0], [0, sd - 60, 0], [0, 0, 40], DARK, 'flat');
    if (detail) k.block([x - 40, y0 + 25, 0], [80, 0, 0], [0, sd - 60, 0], [0, 0, 12], DARK, 'flat', 'w');
    if (high) k.block([x - 6, y1 - 135, sh - 60], [12, 0, 0], [0, 45, 0], [0, 88, h - sh + 50], DARK, 'flat');
  }
  if (high) {
    const m = Math.max(1, Math.round((h - sh - 60) / 120)), up = (h - sh - 60) / m, lean = 88 / (h - sh + 50);
    for (let i = 0; i < m; i++) { const z = sh + 60 + i * up, y = y1 - 160 + (z - sh + 60) * lean; k.block([-w / 2, y, z], [w, 0, 0], [0, 26, 0], [0, (up - 16) * lean, up - 16], vary(c, i * 19 + 7), 'timber'); }
  }
}

function lamp(k: Pieces, e: SiteElement, c: V3, detail: Detail) {
  const n = [6, 10, 16][detail], h = prm(e, 'h'), O: V3 = [0, 0, 0];
  if (e.kind === 'lamp') {
    // A pole with a light under a flat round roof.
    const r = Math.max(30, prm(e, 'poleD') / 2), R = Math.max(r * 1.6, prm(e, 'dia') / 2);
    k.lathe(O, [[r * 1.7, 0], [r * 1.7, 18], [r * 1.02, 26], [r, 900], [r * 0.72, h - 330]], n, c, 'flat');
    k.lathe([0, 0, h - 330], [[r * 0.72, 0], [R * 0.62, 25], [R * 0.62, 45]], n, c, 'flat');
    k.lathe([0, 0, h - 285], [[R * 0.56, 0], [R * 0.6, 200]], n, [1, 1, 1], 'lamp');
    k.lathe([0, 0, h - 85], [[R * 0.6, 0], [R, 20], [R, 45], [R * 0.3, 85]], n + 4, c, 'flat', 't');
    return;
  }
  if (e.kind === 'lamp-double') {
    const w = prm(e, 'w'), d = prm(e, 'd'), r = 70;
    k.lathe(O, [[r * 1.7, 0], [r * 1.7, 20], [r * 1.05, 30], [r, 1000], [r * 0.6, h - 40]], n, c, 'flat', 't');
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - d / 2);
      k.beam([0, 0, h - 330], [x, 0, h - 120], 45, 45, c, 'flat');
      k.block([x - d * 0.75, -d / 2, h - 150], [d * 1.5, 0, 0], [0, d, 0], [0, 0, 60], c, 'flat'); k.block([x - d * 0.65, -d * 0.4, h - 156], [d * 1.3, 0, 0], [0, d * 0.8, 0], [0, 0, 7], [1, 1, 1], 'lamp', 'W');
    }
    return;
  }
  if (e.kind === 'lamp-garden') {
    // A classic lantern: four panes that open upwards, under a roof with a knob.
    const R = prm(e, 'dia') / 2, z0 = h - 560, z1 = h - 175, T: [number, number] = [1, 0];
    k.lathe(O, [[165, 0], [165, 60], [120, 90], [105, 430], [75, 500], [52, 540], [40, z0 - 180], [62, z0 - 150], [46, z0 - 110], [46, z0 - 40], [R * 0.6, z0 - 10], [R * 0.6, z0]], n, c, 'flat', 't');
    const a = R * 0.5, b = R * 0.82, at = (q: number, z: number): V3[] => [[-q, -q, z], [q, -q, z], [q, q, z], [-q, q, z]], lo = at(a, z0), hi = at(b, z1);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; k.quad([lo[i], lo[j], hi[j], hi[i]], [1, 1, 1], 'lamp'); }
    for (let i = 0; i < 4; i++) { const u: V3 = [16, 0, 0], v: V3 = [0, 16, 0]; k.block(add(lo[i], [-8, -8, 0]), u, v, [hi[i][0] - lo[i][0], hi[i][1] - lo[i][1], z1 - z0], c, 'flat', 'wW'); }
    const roof = at(R, z1), top = at(R * 0.28, h - 70);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; k.quad([roof[i], roof[j], top[j], top[i]], c, 'flat'); }
    k.quad([roof[3], roof[2], roof[1], roof[0]], c, 'flat'); k.post([0, 0, h - 72], T, R * 0.56, R * 0.56, 14, c, 'flat', ''); k.lathe([0, 0, h - 60], [[10, 0], [26, 20], [22, 45], [4, 60]], 8, c, 'flat', 't');
    return;
  }
  // A low lamp: the light comes out between rings under its head.
  const r = prm(e, 'dia') / 2, zl = h - 190;
  k.lathe(O, [[r * 1.25, 0], [r * 1.25, 12], [r, 14], [r, zl]], n, c, 'flat', 't'); k.lathe([0, 0, zl], [[r * 0.66, 0], [r * 0.66, 150]], n, [1, 1, 1], 'lamp');
  if (detail) for (const q of [35, 75, 115]) k.lathe([0, 0, zl + q], [[r * 0.7, 0], [r * 1.0, 0], [r * 1.0, 10], [r * 0.7, 22]], n, c, 'flat');
  k.lathe([0, 0, h - 40], [[r * 0.6, 0], [r * 1.02, 0], [r * 1.02, 34], [r * 0.5, 40]], n, c, 'flat', 't');
}

function bin(k: Pieces, e: SiteElement, c: V3, detail: Detail) {
  const n = [8, 14, 22][detail], r = prm(e, 'dia') / 2, h = prm(e, 'h');
  k.lathe([0, 0, 0], [[r * 0.86, 0], [r * 0.86, 40], [r * 0.94, 45], [r, h - 90], [r * 1.03, h - 85], [r * 1.03, h - 45], [r * 0.8, h], [r * 0.52, h]], n, c, 'flat');
  // Looking into it: its inner side goes down to a dark floor.
  k.lathe([0, 0, h - 200], [[r * 0.52, 200], [r * 0.52, 0]], n, [0.01, 0.01, 0.011], 'flat'); k.lathe([0, 0, h - 200], [[r * 0.52, 0]], n, [0.01, 0.01, 0.011], 'flat', 't');
}

export interface YardMesh {
  mesh: HouseMesh;
  /** Its place, when it is not given in the plan's own coordinates. */
  at?: { x: number; y: number; z: number; rot: number };
  /** The finish of its parts called 'own'. */
  own?: FinishLike;
}

const MAKE: Partial<Record<string, Make>> = { ...GARDEN, ...PLAY, ...PARK };
const LINES = new Set(['fence', 'fence-wood', 'fence-glass', 'railing']);
const POINTS = new Set(['gate', 'bench', 'bench-backless', 'lamp', 'lamp-double', 'lamp-garden', 'bollard-light', 'bin', ...Object.keys(MAKE)]);
/** Pieces that lie on the ground of the plan: stones of a path, lights on a cord, a bed between beams. */
const PLACED = new Set(['path-stepping', 'string-lights', 'light-line', 'bed']);
export const inYard = (kind: string) => LINES.has(kind) || POINTS.has(kind) || PLACED.has(kind);

const kept = new Map<string, HouseMesh>();
/** Whether the detailed shape shows the chosen material: the usual one, or another wood where the boards are. */
function shows(e: SiteElement): boolean {
  const f = e.finish?.material;
  return !f || e.kind in MAKE || PLACED.has(e.kind) || f === lib(e.kind).finish || ((e.kind === 'fence-wood' || e.kind.startsWith('bench')) && /^(fw-|wood-|deck-)/.test(f)) || (!e.kind.startsWith('bench') && mat(f).cat === 'metal');
}

/** Which parts take the finish that was chosen for the piece: the boards of a wooden one, the blocks of one of stone. A wood only changes the colour of the boards, a metal that of a frame. */
function dress(k: Pieces, e: SiteElement): FinishLike | undefined {
  const f = e.finish, L = lib(e.kind), cat = f && mat(f.material).cat;
  if (!f || f.material === L.finish) return undefined;
  if (L.material === 'wood' || e.kind === 'bed') { if (cat === 'furnwood' || /^(fw-|wood-|deck-)/.test(f.material)) return undefined; k.as = { timber: 'own' }; return f; }
  if (L.material === 'metal') { if (cat === 'metal' || cat === 'paint') return undefined; k.as = { flat: 'own' }; return f; }
  k.as = { stone: 'own', gravel: 'own' };
  return f;
}

/** The colours of a piece, as its solids have them. */
function itemOf(e: SiteElement, detail: Detail): Item {
  const L = lib(e.kind), one = e.finish?.color ?? e.color, two = e.color2 ?? L.color2;
  return { p: (key) => prm(e, key), c: linear(L.material === 'wood' ? woodColor(one) : one), c2: linear(two ?? one), n: detail, seed: seedOf(e.id) % 1000 };
}

/** The pieces that are drawn in the place of the plan. */
function placed(k: Pieces, e: SiteElement, s: ElementSolids, base: number, detail: Detail) {
  if (e.kind === 'path-stepping') {
    const c = linear(e.finish?.color ?? e.color), look = Math.round(e.params.style ?? 0);
    k.as = e.finish && e.finish.material !== lib(e.kind).finish ? { gravel: 'own' } : {};
    stonesOf(s, look).forEach(({ o, turn, pts, z0, z1 }, i) => k.within({ o: [o[0], o[1], 0], x: [Math.cos(turn), Math.sin(turn), 0], y: [-Math.sin(turn), Math.cos(turn), 0], z: [0, 0, 1] }, () => k.plate(pts, z0, z1, vary(c, i * 5 + 1), 'gravel', { soft: look > 0, bevel: look === 1 ? 14 : 6 })));
  } else if (e.kind === 'string-lights') {
    const line = s.prims.flatMap((p): V3[] => (p.t === 'cyl' ? [[p.c.x, p.c.y, p.z0]] : []));
    bulbs(k, line, prm(e, 'h'), linear(e.finish?.color ?? e.color), detail);
  } else if (e.kind === 'light-line') {
    // A flat bar of steel with a strip of light in its middle.
    const c = linear(e.finish?.color ?? e.color), rim = Math.min(7, prm(e, 'width') * 0.15);
    for (const p of s.prims) if (p.t === 'prism' && p.poly.length === 4) {
      const [a, b, d, f] = signedArea(p.poly) > 0 ? p.poly : [p.poly[1], p.poly[0], p.poly[3], p.poly[2]], top = (q: { x: number; y: number }, z = 0): V3 => [q.x, q.y, linAt(p.z1, q) + z], low = (q: { x: number; y: number }): V3 => [q.x, q.y, linAt(p.z0, q) - 20], W = Math.hypot(f.x - a.x, f.y - a.y) || 1, t = rim / W;
      const ab = (q: typeof a, r: typeof a, u: number) => ({ x: q.x + (r.x - q.x) * u, y: q.y + (r.y - q.y) * u });
      k.quad([top(a), top(b), top(d), top(f)], c, 'metal');
      k.quad([top(ab(a, f, t), 0.8), top(ab(b, d, t), 0.8), top(ab(b, d, 1 - t), 0.8), top(ab(a, f, 1 - t), 0.8)], [1, 1, 1], 'lamp');
      if (detail) for (const [q, r] of [[a, b], [b, d], [d, f], [f, a]]) k.quad([low(q), low(r), top(r), top(q)], c, 'metal');
    }
  } else {
    const pts = elementOutline(e), ring = signedArea(pts) < 0 ? pts.slice().reverse() : pts, wood = !e.finish || /^(fw-|wood-|deck-)/.test(e.finish.material), list = (q: { x: number; y: number }[]): [number, number][] => q.map((v) => [v.x, v.y]);
    raisedBed(k, list(ring), list(insetPolygon(ring, wood ? 70 : 140)), base, prm(e, 'h'), e.finish ? linear(e.finish.color ?? e.color) : WOOD, 'timber');
  }
}

/** The stones of a stepping path: where each lies, how it is turned, its outline in its own frame and its heights. */
export function stonesOf(s: ElementSolids, look: number): { o: [number, number]; turn: number; pts: [number, number][]; z0: number; z1: number }[] {
  return s.prims.flatMap((p, i) => {
    if (p.t !== 'prism' || p.poly.length !== 4) return [];
    const [a, b, c] = p.poly, w = Math.hypot(b.x - a.x, b.y - a.y), d = Math.hypot(c.x - b.x, c.y - b.y), o: [number, number] = [(a.x + c.x) / 2, (a.y + c.y) / 2];
    return [{ o, turn: Math.atan2(b.y - a.y, b.x - a.x), pts: stoneOutline(w, d, look, i * 7 + Math.round(Math.abs(o[0] + o[1])) % 97), z0: linAt(p.z0, a), z1: linAt(p.z1, a) }];
  });
}

/**
 * The detailed shape of an element, or null: it is something else, or its owner gave it a material which only its plain
 * solids can show. base: the level it stands on.
 */
export function yardMesh(e: SiteElement, s: ElementSolids, base: number, detail: Detail): YardMesh | null {
  if (!inYard(e.kind) || !shows(e)) return null;
  const c = linear(e.finish && !e.kind.startsWith('bench') && e.kind !== 'fence-wood' ? e.finish.color ?? e.color : e.color), k = new Pieces(), own = e.kind in MAKE || PLACED.has(e.kind) ? dress(k, e) : undefined, lit = lampStuff(e);
  if (lit !== 'lamp') k.as = { ...k.as, lamp: lit };
  if (PLACED.has(e.kind)) { placed(k, e, s, base, detail); return { mesh: k.out, ...(own ? { own } : {}) }; }
  if (LINES.has(e.kind)) {
    if (e.kind === 'fence-wood' && !detail) return null; // far away, a picture of boards does
    const l = wayOf(s);
    if (!l) return null;
    const style = Math.round(e.params.style ?? 0);
    if (e.kind === 'fence') metalFence(k, l.way, l.h, c, style, detail); else if (e.kind === 'fence-wood') woodFence(k, l.way, l.h, e, detail);
    else if (e.kind === 'fence-glass') glassFence(k, l.way, l.h, detail); else railing(k, l.way, l.h, c, style, detail);
    return { mesh: k.out };
  }
  if (e.geom.type !== 'point') return null;
  const at = { x: e.geom.p.x, y: e.geom.p.y, z: base, rot: e.geom.rot }, make = MAKE[e.kind], key = `${detail}|${e.kind}|${lit}|${e.color}|${e.color2 ?? ''}|${e.finish?.color ?? ''}|${own ? 1 : 0}|${make ? seedOf(e.id) % 1000 : ''}|${JSON.stringify(e.params)}`, hit = kept.get(key);
  if (hit) return { mesh: hit, at, ...(own ? { own } : {}) };
  if (make) make(k, itemOf(e, detail)); else if (e.kind === 'gate') gate(k, e, c, detail); else if (e.kind === 'bench' || e.kind === 'bench-backless') bench(k, e, detail); else if (e.kind === 'bin') bin(k, e, c, detail); else lamp(k, e, c, detail);
  if (kept.size > 200) kept.clear();
  kept.set(key, k.out);
  return { mesh: k.out, at, ...(own ? { own } : {}) };
}

/** The edge that hides a strip of light, and the strip: over the sides of a seat, or over every step. It has the material of the piece. */
export function hiddenStrip(e: SiteElement, s: ElementSolids, base: number, detail: Detail): YardMesh | null {
  const first = s.prims[0];
  if (!hasStrip(e) || !first) return null;
  const k = new Pieces(), own = first.tex, c = linear(first.color), edge: Stuff = own ? 'own' : 'flat';
  k.as = { lamp: lampStuff(e) };
  if (e.kind === 'stairs') {
    if (e.geom.type !== 'point') return null;
    const w = prm(e, 'w'), { over, t, side } = NOSE;
    for (const q of stepsOf(e)) {
      k.block([-w / 2, q.y - over, q.z - t], [w, 0, 0], [0, over + 2, 0], [0, 0, t + 1], c, edge);
      k.block([-w / 2 + side, q.y - 17, q.z - t - 2], [w - 2 * side, 0, 0], [0, 11, 0], [0, 0, 2], [1, 1, 1], 'lamp');
    }
    return { mesh: k.out, at: { x: e.geom.p.x, y: e.geom.p.y, z: base, rot: e.geom.rot }, ...(own ? { own } : {}) };
  }
  const path = elementPath(e), w = prm(e, 'width'), solid = s.prims.filter((p) => p.t === 'prism'), quads = segmentQuads(path, w + 2 * SEAT_CAP.over), on = (x: number, y: number, i: number) => linAt(solid[Math.min(i, solid.length - 1)].z1, { x, y });
  quads.forEach((q, i) => {
    const top = q.quad.map((v): V3 => [v.x, v.y, on(v.x, v.y, i) + 2]), low = top.map(([x, y, z]): V3 => [x, y, z - SEAT_CAP.t]), up = signedArea(q.quad) > 0 ? [0, 1, 2, 3] : [3, 2, 1, 0];
    const T = up.map((j) => top[j]) as [V3, V3, V3, V3], L = up.map((j) => low[j]) as [V3, V3, V3, V3];
    k.quad(T, c, edge); k.quad([L[3], L[2], L[1], L[0]], c, edge);
    for (let j = 0; j < 4; j++) { const n = (j + 1) % 4; k.quad([L[j], L[n], T[n], T[j]], c, edge); }
  });
  for (const side of [1, -1]) {
    const line = offsetPath(path, side * (w / 2 + SEAT_CAP.led));
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i], b = line[i + 1], L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 30) continue;
      const nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L, n = Math.min(i, quads.length - 1), za = on(a.x, a.y, n) - SEAT_CAP.t, zb = on(b.x, b.y, n) - SEAT_CAP.t;
      k.block([a.x - nx * 6, a.y - ny * 6, za - 2], [b.x - a.x, b.y - a.y, zb - za], [nx * 12, ny * 12, 0], [0, 0, 2], [1, 1, 1], 'lamp', detail ? '' : 'w');
    }
  }
  return { mesh: k.out, ...(own ? { own } : {}) };
}
