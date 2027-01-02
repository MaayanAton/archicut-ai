// 6.1: curved roofs as smooth shells of even thickness: a vault across the roof, and domes and round roofs around their
// middle. The curve is divided by its turning angle (not by equal widths in plan), so its steep sides are as smooth as
// its top, and its outer face is the inner one moved out by the thickness, so no band shows along its foot.
// Pieces are still prisms with straight tops and undersides, so plans, sections, elevations and 3D read the same solid.

import { type Vec2, v2 } from '../geometry/vec';
import type { RoofProfile } from './types';

/** A straight line of the shell's section: x from the middle outwards, z above the eaves. */
export interface XZ { x: number; z: number }

/** Inner curve from the crown (x = 0, z = H) to the foot (x = D, z = 0). flatArc: low curves are parts of a circle. */
export function profileCurve(profile: RoofProfile | 'straight', D: number, H: number, n: number, flatArc: boolean): XZ[] {
  const at = (f: (t: number) => XZ) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  if (profile === 'straight') return [{ x: 0, z: H }, { x: D, z: 0 }];
  if (profile === 'parabola') {
    const end = Math.atan((2 * H) / D);
    return at((t) => { const x = (D * D * Math.tan(end * t)) / (2 * H); return { x, z: H * (1 - (x / D) ** 2) }; });
  }
  if (profile === 'bell') return at((t) => { const x = D * t; return { x, z: H * (1 - t) ** 1.8 }; });
  if (profile === 'pointed') {
    // One arc on each side, bulging as much as it can without leaning out past the foot.
    const beta = Math.atan2(H, D), ch = Math.hypot(D, H);
    const sag = ch * Math.min(0.2, Math.tan((Math.PI / 2 - beta) / 2) / 2);
    if (sag < ch * 0.004) return at((t) => ({ x: D * t, z: H * (1 - t) }));
    const R = (ch * ch) / (8 * sag) + sag / 2, half = Math.asin(Math.min(1, ch / (2 * R)));
    const mx = D / 2, mz = H / 2, nx = H / ch, nz = D / ch;
    const cx = mx - nx * (R - sag), cz = mz - nz * (R - sag), mid = Math.atan2(nz, nx);
    return at((t) => { const a = mid + half * (1 - 2 * t); return { x: cx + R * Math.cos(a), z: cz + R * Math.sin(a) }; });
  }
  if (flatArc && H < D * 0.999) {
    const R = (D * D + H * H) / (2 * H), end = Math.asin(D / R);
    return at((t) => ({ x: R * Math.sin(end * t), z: R * Math.cos(end * t) - (R - H) }));
  }
  return at((t) => ({ x: D * Math.sin((t * Math.PI) / 2), z: H * Math.cos((t * Math.PI) / 2) }));
}

/** The two faces of the shell as heights over x: under side and top, and where the shell ends. */
export interface Shell { xs: number[]; lo: (x: number) => number; hi: (x: number) => number; end: number; /** Length along the top from the crown. */ len: (x: number) => number }

const interp = (p: XZ[]) => (x: number) => {
  if (x <= p[0].x) return p[0].z;
  let a = 0, b = p.length - 1;
  if (x >= p[b].x) return p[b].z;
  while (b - a > 1) { const m = (a + b) >> 1; if (p[m].x <= x) a = m; else b = m; }
  const w = p[b].x - p[a].x;
  return w < 1e-9 ? p[b].z : p[a].z + ((p[b].z - p[a].z) * (x - p[a].x)) / w;
};

/**
 * Shell of thickness t over an inner curve. eave: how far past the foot the shell goes on (an overhang); a steep curve
 * stands on a level foot instead. extra: more places to divide at (the edge of a glass part).
 */
export function shellOf(inner: XZ[], t: number, eave: number, extra: number[] = [], bothSides = true): Shell {
  const n = inner.length - 1;
  const dir = (i: number) => { const a = inner[i], b = inner[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: (b.x - a.x) / l, z: (b.z - a.z) / l }; };
  // Outer curve: every point moved out along the curve's normal there.
  let outer: XZ[] = inner.map((p, i) => {
    const a = dir(Math.max(0, i - 1)), b = dir(Math.min(n - 1, i));
    let tx = a.x + b.x, tz = a.z + b.z;
    if (i === 0 && Math.abs(b.z) < 0.12) { tx = 1; tz = 0; } // a rounded crown is level
    if (i === n && n > 1) { const c = dir(n - 1), e = dir(n - 2); tx = c.x + (c.x - e.x) / 2; tz = c.z + (c.z - e.z) / 2; }
    const l = Math.hypot(tx, tz) || 1;
    return { x: p.x + (-tz / l) * t, z: p.z + (tx / l) * t };
  });
  if (outer[0].x > 0.01) {
    // A pointed crown: the two sides meet over the middle.
    const o = dir(0);
    outer = [{ x: 0, z: outer[0].z - (o.z / Math.max(1e-6, o.x)) * outer[0].x }, ...outer];
  }
  outer = outer.filter((p, i) => i === 0 || p.x > outer[i - 1].x + 1e-6);
  const last = dir(n - 1), foot = inner[n];
  const steep = -last.z > 0.86; // steeper than 60° at the foot
  let lo = inner.slice();
  let end: number;
  const on = outer[outer.length - 1];
  if (steep) {
    // A level foot on the wall: the outer face comes down to it.
    end = on.z > 0.5 ? on.x + on.z * Math.max(0, last.x / -last.z) : on.x;
    if (on.z > 0.5) outer.push({ x: Math.max(end, on.x + 0.5), z: 0 });
    end = outer[outer.length - 1].x;
    lo.push({ x: Math.max(end, foot.x + 0.5), z: 0 });
    if (eave > end - foot.x + 20) {
      // A level ledge along the foot carries a wider overhang.
      const e = foot.x + eave, h = Math.min(t, 120);
      const k = outer.findIndex((p) => p.z < h);
      const a = outer[Math.max(0, k - 1)], b = outer[k], x = a.z - b.z > 1e-6 ? a.x + ((b.x - a.x) * (a.z - h)) / (a.z - b.z) : b.x;
      outer = [...outer.slice(0, k), { x, z: h }, { x: e, z: h }];
      lo = [...inner, { x: e, z: 0 }];
      end = e;
    }
  } else {
    end = foot.x + Math.max(0, eave);
    const s = last.z / Math.max(1e-6, last.x);
    if (eave > 0.5) lo.push({ x: end, z: foot.z + s * eave });
    if (on.x < end - 0.01) outer.push({ x: end, z: on.z + s * (end - on.x) });
  }
  const loF = interp(lo), hiF = interp(outer);
  const lens = [0];
  for (let i = 1; i < outer.length; i++) lens.push(lens[i - 1] + Math.hypot(outer[i].x - outer[i - 1].x, outer[i].z - outer[i - 1].z));
  const lenF = interp(outer.map((p, i) => ({ x: p.x, z: lens[i] })));
  const all = [0, end, ...outer.map((p) => p.x), ...(bothSides ? lo : [foot]).map((p) => p.x), ...extra].filter((x) => x >= 0 && x <= end + 1e-6).sort((a, b) => a - b);
  const xs: number[] = [];
  for (const x of all) if (!xs.length || x - xs[xs.length - 1] > 0.4) xs.push(x);
  xs[xs.length - 1] = end;
  return { xs, lo: loF, hi: hiF, end, len: lenF };
}

/** x where the length along the top, measured from the crown, reaches a part of its whole length. */
export function xAtShare(s: Shell, share: number): number {
  const L = s.len(s.end) * Math.max(0, Math.min(1, share));
  let a = 0, b = s.end;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (s.len(m) < L) a = m; else b = m; }
  return (a + b) / 2;
}

/** z = c + ka·a + kb·b in the roof's frame. */
export interface FPlane { c: number; ka: number; kb: number }

/** One piece of a shell in the roof's frame. */
export interface ShellCell {
  poly: Vec2[]; lo: FPlane; hi: FPlane;
  /** Texture coordinates on the top, mm: along the level line and down the slope. */
  u: FPlane; v: FPlane;
  /** x of its two level edges. */
  xa: number; xb: number;
}

const along = (z0: number, z1: number, x0: number, x1: number) => { const k = (z1 - z0) / Math.max(1e-9, x1 - x0); return { c: z0 - k * x0, k }; };

/** Vault along a (from a0 to a1), its crown at b = bm. */
export function vaultCells(s: Shell, a0: number, a1: number, bm: number): ShellCell[] {
  const out: ShellCell[] = [];
  for (const side of [-1, 1] as const) for (let i = 0; i + 1 < s.xs.length; i++) {
    const xa = s.xs[i], xb = s.xs[i + 1];
    // Heights as a function of b: x = side · (b − bm).
    const f = (za: number, zb: number): FPlane => { const l = along(za, zb, xa, xb); return { c: l.c - l.k * side * bm, ka: 0, kb: l.k * side }; };
    const ba = bm + side * xa, bb = bm + side * xb;
    const lv = f(s.len(xa), s.len(xb));
    out.push({
      poly: side > 0 ? [v2(a0, ba), v2(a1, ba), v2(a1, bb), v2(a0, bb)] : [v2(a0, bb), v2(a1, bb), v2(a1, ba), v2(a0, ba)],
      lo: f(s.lo(xa), s.lo(xb)), hi: f(s.hi(xa), s.hi(xb)), u: { c: 0, ka: 1, kb: 0 }, v: { c: side * lv.c, ka: 0, kb: side * lv.kb }, xa, xb,
    });
  }
  return out;
}

/** A shell turned around the middle (um, vm), stretched by sa and sb: n wedges; turn: the first edge's angle. */
export function revolveCells(s: Shell, um: number, vm: number, sa: number, sb: number, n: number, turn = 0): ShellCell[] {
  const out: ShellCell[] = [];
  const dirAt = (i: number) => { const q = turn + (i * 2 * Math.PI) / n; return v2(sa * Math.cos(q), sb * Math.sin(q)); };
  const segL = Math.hypot(dirAt(1).x - dirAt(0).x, dirAt(1).y - dirAt(0).y) * s.end;
  for (let i = 0; i < n; i++) {
    const p = dirAt(i), q = dirAt(i + 1), det = p.x * q.y - p.y * q.x;
    // X(point) = x of the shell's section there: 1 along both edges per unit length.
    const wa = (q.y - p.y) / det, wb = (p.x - q.x) / det;
    const f = (za: number, zb: number, xa: number, xb: number): FPlane => { const l = along(za, zb, xa, xb); return { c: l.c - l.k * (wa * um + wb * vm), ka: l.k * wa, kb: l.k * wb }; };
    const e = v2(q.x - p.x, q.y - p.y), el = Math.hypot(e.x, e.y);
    const uL: FPlane = { c: i * segL - ((um + p.x * s.end) * e.x + (vm + p.y * s.end) * e.y) / el, ka: e.x / el, kb: e.y / el };
    for (let j = 0; j + 1 < s.xs.length; j++) {
      const xa = s.xs[j], xb = s.xs[j + 1];
      const P = (d: Vec2, x: number) => v2(um + d.x * x, vm + d.y * x);
      const poly = xa < 1e-6 ? [P(p, 0), P(p, xb), P(q, xb)] : [P(p, xa), P(p, xb), P(q, xb), P(q, xa)];
      out.push({ poly, lo: f(s.lo(xa), s.lo(xb), xa, xb), hi: f(s.hi(xa), s.hi(xb), xa, xb), u: uL, v: f(s.len(xa), s.len(xb), xa, xb), xa, xb });
    }
  }
  return out;
}

// ---------------------------------------------------------------- glass between bars on a curved roof

/** A piece of a section: upright at both ends, straight above and below. */
interface Trap { xa: number; xb: number; la: number; lb: number; ha: number; hb: number }

/** Splits a convex shape of the section (x, z) into upright pieces, x ≥ 0. */
function traps(shape: XZ[]): Trap[] {
  const xs = [...new Set([0, ...shape.map((p) => p.x)].filter((x) => x >= 0).map((x) => Math.round(x * 100) / 100))].sort((a, b) => a - b);
  const span = (x: number): [number, number] | null => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < shape.length; i++) {
      const p = shape[i], q = shape[(i + 1) % shape.length];
      if ((p.x < x - 1e-6 && q.x < x - 1e-6) || (p.x > x + 1e-6 && q.x > x + 1e-6)) continue;
      const w = q.x - p.x;
      for (const z of Math.abs(w) < 1e-6 ? [p.z, q.z] : [p.z + ((q.z - p.z) * Math.max(0, Math.min(1, (x - p.x) / w)))]) { lo = Math.min(lo, z); hi = Math.max(hi, z); }
    }
    return lo <= hi ? [lo, hi] : null;
  };
  const out: Trap[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    if (xs[i + 1] - xs[i] < 0.3) continue;
    // Just inside the piece at both ends, so that an upright edge of the shape counts for one side only.
    const e = Math.min(0.05, (xs[i + 1] - xs[i]) / 4), a = span(xs[i] + e), b = span(xs[i + 1] - e);
    if (a && b) out.push({ xa: xs[i], xb: xs[i + 1], la: a[0], lb: b[0], ha: a[1], hb: b[1] });
  }
  return out;
}

/** The bars at the ends of a glass roof stand this much before the wall under them, mm: the wall goes up behind them to the glass. */
export const PROUD = 6;
export interface GlassPiece { poly: Vec2[]; lo: FPlane; hi: FPlane; part: 'glass' | 'bar'; smooth: boolean }
/** How the section goes around: along a from a0 to a1 on both sides of b = bm, or turned around (um, vm). */
export type Sweep = { t: 'vault'; a0: number; a1: number; bm: number } | { t: 'round'; um: number; vm: number; ka: number; kb: number; n: number; turn: number; every: number };

/**
 * Panes and bars of a curved glass roof from the crown down to a length `to` along its top. The bars stand square to
 * the surface, so they are as slim at the steep foot as at the crown.
 */
export function glassShell(inner: XZ[], t: number, to: number, sw: Sweep, o: { barW: number; depth: number; stepA: number; stepB: number }): GlassPiece[] {
  const m = inner.length - 1;
  const norms = inner.map((_, i) => {
    const seg = (j: number) => { const a = inner[j], b = inner[j + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: -(b.z - a.z) / l, z: (b.x - a.x) / l }; };
    const a = seg(Math.max(0, i - 1)), b = seg(Math.min(m - 1, i));
    let x = a.x + b.x, z = a.z + b.z;
    if (i === 0 && m > 1 && b.x < 0.12) { x = 0; z = 1; }
    const l = Math.hypot(x, z) || 1;
    return { x: x / l, z: z / l };
  });
  const off = (d: number): XZ[] => inner.map((p, i) => ({ x: p.x + norms[i].x * d, z: p.z + norms[i].z * d }));
  const Q = off(t), lens = [0];
  for (let i = 1; i <= m; i++) lens.push(lens[i - 1] + Math.hypot(Q[i].x - Q[i - 1].x, Q[i].z - Q[i - 1].z));
  const L = Math.min(to, lens[m]);
  /** The point at a length along the top, moved by d along the normal (from the top face). */
  const at = (len: number, d: number): XZ => {
    let i = 0;
    while (i < m - 1 && lens[i + 1] < len) i++;
    const k = (len - lens[i]) / Math.max(1e-6, lens[i + 1] - lens[i]);
    const mixv = (a: number, b: number) => a + (b - a) * k;
    return { x: mixv(Q[i].x, Q[i + 1].x) + mixv(norms[i].x, norms[i + 1].x) * d, z: mixv(Q[i].z, Q[i + 1].z) + mixv(norms[i].z, norms[i + 1].z) * d };
  };
  // Section pieces: panes and ribs follow the whole curve, a ring is one small rectangle square to it.
  const stops = [0, ...lens.filter((x) => x > 1 && x < L - 1), L];
  const rib = traps([...stops.map((x) => at(x, 8)), ...stops.slice().reverse().map((x) => at(x, -o.depth))]);
  const mid = stops.map((x) => at(x, -20));
  const pane: Trap[] = mid.slice(1).flatMap((b, i) => { const a = mid[i], w = b.x - a.x, v = Math.min(300, 14 * Math.hypot(1, (b.z - a.z) / Math.max(1e-6, w))); return w > 0.3 ? [{ xa: a.x, xb: b.x, la: a.z - v, lb: b.z - v, ha: a.z, hb: b.z }] : []; });
  const nv = Math.max(1, Math.round(L / Math.max(300, o.stepB)));
  const ring = (a: number, b: number) => traps([at(a, 10), at(b, 10), at(b, -o.depth), at(a, -o.depth)]);
  const rings: Trap[] = [];
  for (let j = 0; j <= nv; j++) {
    const x = (L * j) / nv;
    if (j === 0) rings.push(...ring(sw.t === 'round' ? 0 : -o.barW / 2, sw.t === 'round' ? Math.max(o.barW * 1.7, L * 0.03) : o.barW / 2));
    else rings.push(...(j === nv ? ring(L - o.barW, L) : ring(x - o.barW / 2, x + o.barW / 2)));
  }
  const out: GlassPiece[] = [];
  const linear = (tr: Trap, k: (z0: number, z1: number) => FPlane) => ({ lo: k(tr.la, tr.lb), hi: k(tr.ha, tr.hb) });
  if (sw.t === 'vault') {
    const put = (tr: Trap, a0: number, a1: number, part: 'glass' | 'bar') => {
      for (const side of [-1, 1] as const) {
        const k = (z0: number, z1: number): FPlane => { const l = along(z0, z1, tr.xa, tr.xb); return { c: l.c - l.k * side * sw.bm, ka: 0, kb: l.k * side }; };
        const ba = sw.bm + side * tr.xa, bb = sw.bm + side * tr.xb;
        out.push({ poly: side > 0 ? [v2(a0, ba), v2(a1, ba), v2(a1, bb), v2(a0, bb)] : [v2(a0, bb), v2(a1, bb), v2(a1, ba), v2(a0, ba)], ...linear(tr, k), part, smooth: true });
      }
    };
    for (const tr of pane) put(tr, sw.a0, sw.a1, 'glass');
    for (const tr of rings) put(tr, sw.a0, sw.a1, 'bar');
    const nu = Math.max(1, Math.round((sw.a1 - sw.a0) / Math.max(300, o.stepA)));
    for (let i = 0; i <= nu; i++) {
      const x = i === 0 ? sw.a0 + o.barW / 2 : i === nu ? sw.a1 - o.barW / 2 : sw.a0 + ((sw.a1 - sw.a0) * i) / nu;
      for (const tr of rib) put(tr, x - o.barW / 2 - (i ? 0 : PROUD), x + o.barW / 2 + (i === nu ? PROUD : 0), 'bar');
    }
    return out;
  }
  const { um, vm, ka, kb, n, turn, every } = sw;
  const dirAt = (i: number) => { const q = turn + (i * 2 * Math.PI) / n; return v2(ka * Math.cos(q), kb * Math.sin(q)); };
  for (let i = 0; i < n; i++) {
    const p = dirAt(i), q = dirAt(i + 1), det = p.x * q.y - p.y * q.x, wa = (q.y - p.y) / det, wb = (p.x - q.x) / det;
    const put = (tr: Trap, part: 'glass' | 'bar') => {
      const k = (z0: number, z1: number): FPlane => { const l = along(z0, z1, tr.xa, tr.xb); return { c: l.c - l.k * (wa * um + wb * vm), ka: l.k * wa, kb: l.k * wb }; };
      const P = (d: Vec2, x: number) => v2(um + d.x * x, vm + d.y * x);
      out.push({ poly: tr.xa < 1e-6 ? [P(p, 0), P(p, tr.xb), P(q, tr.xb)] : [P(p, tr.xa), P(p, tr.xb), P(q, tr.xb), P(q, tr.xa)], ...linear(tr, k), part, smooth: true });
    };
    for (const tr of pane) put(tr, 'glass');
    for (const tr of rings) put(tr, 'bar');
    if (i % every === 0) {
      // A rib: a straight bar of one width from the crown to the foot.
      const l = Math.hypot(p.x, p.y), e = v2((-p.y / l) * (o.barW / 2), (p.x / l) * (o.barW / 2)), ga = p.x / (l * l), gb = p.y / (l * l);
      for (const tr of rib) {
        const k = (z0: number, z1: number): FPlane => { const f = along(z0, z1, tr.xa, tr.xb); return { c: f.c - f.k * (ga * um + gb * vm), ka: f.k * ga, kb: f.k * gb }; };
        const P = (x: number, s: number) => v2(um + p.x * x + e.x * s, vm + p.y * x + e.y * s);
        out.push({ poly: [P(tr.xa, -1), P(tr.xb, -1), P(tr.xb, 1), P(tr.xa, 1)], ...linear(tr, k), part: 'bar', smooth: true });
      }
    }
  }
  return out;
}
