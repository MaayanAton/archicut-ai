// Doors and windows as solids: frames, leaves, glass, screens and arched openings, from the opening's own data. The plan
// symbol, the sections and the 3D view all follow these solids. 6.1: pocket doors (the leaf slides into the wall), how far
// a door stands open, and a material for the leaf.

import { type Vec2, v2 } from '../geometry/vec';
import { add, mul } from '../site/poly';
import { flat } from '../site/prims';
import { openAmount, pocketOf, type Pocket } from './doors61';
import type { FinishLike } from '../materials/finish';
import { rectPoly, zPair, type BPrim, type BRole, type OpeningModel } from './model';
import { holeAt } from './wall4';

const LEAF_T = 40;

/** What a leaf is made of: a plain colour, a material, or a frame with glass. */
function leafLook(om: OpeningModel) {
  const { o, def } = om;
  return { color: o.leaf ?? o.color, glass: o.glass ?? '#a9cde0', tex: o.leafFin as FinishLike | undefined, pane: !!o.leafGlass && !def.glass, solidGlass: def.glass, gt: o.glassType && o.glassType !== 'clear' ? o.glassType : undefined };
}

/**
 * One rectangular door leaf standing on the line from p along e (unit vectors), with its thickness towards f. A leaf with
 * glass has stiles, rails and glazing bars around real panes.
 */
function leafSolid(om: OpeningModel, out: BPrim[], p: Vec2, e: Vec2, f: Vec2, len: number, th: number, z0: number, z1: number) {
  const k = leafLook(om);
  const deg = (Math.atan2(e.y, e.x) * 180) / Math.PI;
  const Q = (a: number, b: number, c: number, d: number): Vec2[] => { const at = (x: number, y: number) => add(p, add(mul(e, x), mul(f, y))); return [at(a, c), at(b, c), at(b, d), at(a, d)]; };
  const put = (a: number, b: number, c: number, d: number, lo: number, hi: number, role: BRole = 'leaf') => {
    if (b - a < 1 || hi - lo < 1) return;
    if (role === 'glass') out.push({ t: 'prism', poly: Q(a, b, c, d), z0: flat(lo), z1: flat(hi), role, color: k.glass, ...(k.gt ? { gt: k.gt } : {}) });
    else out.push({ t: 'prism', poly: Q(a, b, c, d), z0: flat(lo), z1: flat(hi), role, color: k.color, ...(k.tex ? { tex: k.tex, grain: deg } : {}) });
  };
  if (k.solidGlass) { put(0, len, 0, th, z0, z1, 'glass'); return; }
  if (!k.pane) { put(0, len, 0, th, z0, z1); return; }
  const st = Math.min(110, len * 0.18), rail = Math.min(200, (z1 - z0) * 0.12);
  put(0, st, 0, th, z0, z1); put(len - st, len, 0, th, z0, z1);
  put(st, len - st, 0, th, z0, z0 + rail); put(st, len - st, 0, th, z1 - st, z1);
  const g0 = z0 + rail, g1 = z1 - st, nx = Math.max(1, Math.round(om.o.divV ?? 0) + 1), nz = Math.max(1, Math.round(om.o.divH ?? 0) + 1);
  put(st, len - st, th / 2 - 4, th / 2 + 4, g0, g1, 'glass');
  for (let i = 1; i < nx; i++) { const x = st + ((len - 2 * st) * i) / nx; put(x - 12, x + 12, th * 0.2, th * 0.8, g0, g1); }
  for (let i = 1; i < nz; i++) { const z = g0 + ((g1 - g0) * i) / nz; put(st, len - st, th * 0.2, th * 0.8, z - 12, z + 12); }
}

/** 6.1: a pocket door: jambs and a head split around the slot, and leaves that slide into the wall. */
function pocketSolids(om: OpeningModel, base: number, t: number, pk: Pocket, out: BPrim[]) {
  const { o, wall, s0, s1, u, n } = om;
  const A = wall.a, z0 = base + o.sill, z1 = z0 + o.height;
  const fw = pk.fw, half = t / 2, c = pk.cavity / 2;
  const F = (a: number, b: number, lo: number, hi: number, za: number, zb: number, color = o.color) => { if (b - a > 0.5 && hi - lo > 0.5) out.push({ t: 'prism', poly: rectPoly(A, u, n, a, b, lo, hi), z0: flat(za), z1: flat(zb), role: 'frame', color }); };
  // The jamb where the leaf disappears and the head are open in the middle; the other jamb is whole.
  const jamb = (a: number, b: number, split: boolean) => { if (split) { F(a, b, c, half, z0, z1); F(a, b, -half, -c, z0, z1); } else F(a, b, -half, half, z0, z1); };
  jamb(s0, s0 + fw, pk.spans.some((q) => q.at === 'start'));
  jamb(s1 - fw, s1, pk.spans.some((q) => q.at === 'end'));
  F(s0 + fw, s1 - fw, c, half, z1 - fw, z1); F(s0 + fw, s1 - fw, -half, -c, z1 - fw, z1);
  F(s0 + fw, s1 - fw, -c, c, z1 - 14, z1, '#4a4f55'); // the track
  for (const q of pk.spans) {
    leafSolid(om, out, add(A, add(mul(u, q.a), mul(n, -pk.leafT / 2))), u, n, q.b - q.a, pk.leafT, z0 + 8, z1 - 16);
    // A flush pull on both faces, near the edge that meets the other side.
    const at = q.at === 'end' ? q.a + 65 : q.b - 65, zh = z0 + 1000;
    if (o.height > 1300 && q.b - q.a > 250) for (const sg of [1, -1]) {
      const y = (sg * pk.leafT) / 2;
      F(at - 20, at + 20, Math.min(y, y + sg * 2.5), Math.max(y, y + sg * 2.5), zh - 80, zh + 80, '#3a3f45');
    }
  }
}

export function openingSolids(om: OpeningModel, base: number, t: number): BPrim[] {
  const { o, def, wall, s0, s1, u, n } = om;
  const out: BPrim[] = [];
  const A = wall.a;
  const z0 = base + o.sill, z1 = base + o.sill + o.height;
  const variant = o.variant;
  // An arched passage or a niche is only a hole: no frame, no leaf.
  if (variant === 'passage' || variant === 'niche') return decoFrame(om, base, t, out);
  const fw = variant === 'protected' ? 90 : Math.max(20, Math.min(150, o.frameW ?? 50)); // frame width (6.0: per opening)
  // 6.0: glass pieces carry the opening's glass type (clear when not set).
  const gt = o.glassType && o.glassType !== 'clear' ? { gt: o.glassType } : {};
  const P = (poly: Vec2[], a: number, b: number, role: BRole, color: string) => out.push({ t: 'prism', poly, z0: flat(a), z1: flat(b), role, color, ...(role === 'glass' ? gt : {}) });
  const fd = Math.min(t, variant === 'protected' ? t : 80); // frame depth
  const glassColor = o.glass ?? '#a9cde0';
  const curve = holeAt(o);
  if (curve) return curvedOpening(om, base, t, curve, fw, fd, out);
  const pk = pocketOf(o, wall);
  if (pk) { pocketSolids(om, base, t, pk, out); return decoFrame(om, base, t, out); }
  const open = openAmount(o, def);
  // Frame: two jambs and a head (and a sill bar for windows).
  P(rectPoly(A, u, n, s0, s0 + fw, -fd / 2, fd / 2), z0, z1, 'frame', o.color);
  P(rectPoly(A, u, n, s1 - fw, s1, -fd / 2, fd / 2), z0, z1, 'frame', o.color);
  P(rectPoly(A, u, n, s0, s1, -fd / 2, fd / 2), z1 - fw, z1, 'frame', o.color);
  if (!def.door) P(rectPoly(A, u, n, s0, s1, -fd / 2, fd / 2), z0, z0 + fw, 'frame', o.color);
  const i0 = s0 + fw, i1 = s1 - fw, top = z1 - fw, bot = def.door ? z0 : z0 + fw;
  const side = o.side === 'L' ? 1 : -1;
  const leafT = variant === 'protected' ? 70 : 40;
  if (variant === 'barn') {
    // Barn door: one leaf hanging on the face, slid open beside the opening, and its rail above.
    const w = s1 - s0, dir = o.hinge === 'start' ? -1 : 1;
    const a0 = dir > 0 ? s1 - 60 : s0 - w + 60, a1 = a0 + w + 60;
    const off = (side * t) / 2;
    // 6.1: closed, the leaf hangs in front of the opening (30 mm over each side of it).
    const slide = (dir > 0 ? s0 - 30 - a0 : s0 - 30 - a0) * (1 - open);
    leafSolid(om, out, add(A, add(mul(u, a0 + slide), mul(n, off + side * 15))), u, mul(n, side), w + 60, LEAF_T, z0 + 10, z1 + 40);
    P(rectPoly(A, u, n, Math.min(s0, a0) - 40, Math.max(s1, a1) + 40, off + side * 5, off + side * 25), z1 + 60, z1 + 110, 'frame', '#3a3f45');
    return decoFrame(om, base, t, out);
  }
  if (variant === 'pivot') {
    // Pivot door: the leaf turns about an axis near its middle, drawn at 90°.
    const m = i0 + (i1 - i0) * 0.35, len = i1 - i0;
    const a = (open * Math.PI) / 2, e = add(mul(u, Math.cos(a)), mul(n, Math.sin(a))), f = add(mul(u, Math.sin(a)), mul(n, -Math.cos(a)));
    // Closed, the leaf stands in the middle of the wall's thickness; open, it turns about its axis.
    const c = add(A, add(mul(u, m), mul(f, -leafT / 2 * (1 - open))));
    leafSolid(om, out, add(c, mul(e, -len * 0.35)), e, f, len, leafT, bot, top);
    return decoFrame(om, base, t, out);
  }
  if (def.style === 'swing' || def.style === 'swing2') {
    // Leaves towards the swing side, as drawn in the plan: at 90° unless the opening says how far they stand open.
    const leaves: [number, number][] = def.style === 'swing2' ? [[i0, (i1 - i0) / 2], [i1, -(i1 - i0) / 2]] : o.hinge === 'start' ? [[i0, i1 - i0]] : [[i1, -(i1 - i0)]];
    for (const [h, len] of leaves) {
      const hinge = add(A, add(mul(u, h), mul(n, (side * t) / 2)));
      const [e, f] = swingAxes(u, n, Math.sign(len), side, open);
      leafSolid(om, out, hinge, e, f, Math.abs(len), leafT, bot, top);
    }
  } else if (def.style === 'sliding') {
    // Two leaves on two tracks; opening slides the second one over the first.
    const mid = (i0 + i1) / 2, go = -(mid - i0 - 40) * open;
    leafSolid(om, out, add(A, add(mul(u, i0), mul(n, -20))), u, n, mid + 40 - i0, LEAF_T, bot, top);
    leafSolid(om, out, add(A, add(mul(u, mid - 40 + go), mul(n, side * 25))), u, mul(n, side), i1 - mid + 40, LEAF_T, bot, top);
  } else {
    // Windows: glass panes in the middle of the wall; sliding windows have two overlapping sashes.
    const nLeaves = Math.max(0, Math.min(8, Math.round(o.leaves ?? 0)));
    if (open > 0 && (def.style === 'window-sliding' || o.fold) && nLeaves !== 1) {
      slidGlass(om, t, i0, i1, bot, top, fw, open, out);
    } else if (nLeaves >= 2 && (def.style === 'window-sliding' || o.fold)) {
      // 6.0: several leaves. Sliding: sashes on alternating tracks, each with its own stiles. Folding: panels in one
      // plane with a slight zig-zag and a stile at every fold.
      const W = i1 - i0, step = W / nLeaves, sw = Math.min(45, fw);
      for (let k = 0; k < nLeaves; k++) {
        const a = i0 + k * step, b = i0 + (k + 1) * step;
        const fold = !!o.fold;
        const off = fold ? (k % 2 ? 6 : -6) : (k % 2 ? 15 : -15);
        const ov = fold ? 0 : 25;
        const sa = Math.max(i0, a - (k > 0 ? ov : 0)), sb = Math.min(i1, b + (k < nLeaves - 1 ? ov : 0));
        P(rectPoly(A, u, n, sa + sw, sb - sw, off - 6, off + 6), bot + sw, top - sw, 'glass', glassColor);
        P(rectPoly(A, u, n, sa, sa + sw, off - 14, off + 14), bot, top, 'frame', o.color);
        P(rectPoly(A, u, n, sb - sw, sb, off - 14, off + 14), bot, top, 'frame', o.color);
        P(rectPoly(A, u, n, sa + sw, sb - sw, off - 14, off + 14), bot, bot + sw, 'frame', o.color);
        P(rectPoly(A, u, n, sa + sw, sb - sw, off - 14, off + 14), top - sw, top, 'frame', o.color);
      }
    } else if (def.style === 'window-sliding' && nLeaves !== 1) {
      const mid = (i0 + i1) / 2;
      P(rectPoly(A, u, n, i0, mid + 30, -22, -8), bot, top, 'glass', glassColor);
      P(rectPoly(A, u, n, mid - 30, i1, 8, 22), bot, top, 'glass', glassColor);
      P(rectPoly(A, u, n, mid - 25, mid + 25, -fd / 2, fd / 2), bot, top, 'frame', o.color);
    } else {
      P(rectPoly(A, u, n, i0, i1, -10, 10), bot, top, 'glass', glassColor);
      if (def.style === 'window') P(rectPoly(A, u, n, (i0 + i1) / 2 - 25, (i0 + i1) / 2 + 25, -fd / 2, fd / 2), bot, top, 'frame', o.color);
    }
    if (!(open > 0) && (variant === 'grid' || (o.divV ?? 0) > 0 || (o.divH ?? 0) > 0)) {
      // Decorative glazing bars: a grid of thin bars in the glass plane (6.0: or the number of divisions asked for).
      const nx = variant === 'grid' && !o.divV ? Math.max(1, Math.round((i1 - i0) / 450)) : Math.max(1, Math.round(o.divV ?? 0) + 1);
      const nz = variant === 'grid' && !o.divH ? Math.max(1, Math.round((top - bot) / 450)) : Math.max(1, Math.round(o.divH ?? 0) + 1);
      for (let k = 1; k < nx; k++) { const x = i0 + ((i1 - i0) * k) / nx; P(rectPoly(A, u, n, x - 12, x + 12, -14, 14), bot, top, 'frame', o.color); }
      for (let k = 1; k < nz; k++) { const z = bot + ((top - bot) * k) / nz; P(rectPoly(A, u, n, i0, i1, -14, 14), z - 12, z + 12, 'frame', o.color); }
    }
  }
  if (o.screen) screenSolids(om, t, i0, i1, bot, top, out);
  return decoFrame(om, base, t, out);
}

/** Directions of a swinging leaf: along it from its hinge, and through its thickness (open: 0 closed … 1 at 90°). */
function swingAxes(u: Vec2, n: Vec2, dirU: number, side: number, open: number): [Vec2, Vec2] {
  const a = (open * Math.PI) / 2, c = open === 1 ? 0 : Math.cos(a), s = open === 1 ? 1 : Math.sin(a);
  const du = mul(u, dirU), dn = mul(n, side);
  return [add(mul(du, c), mul(dn, s)), add(mul(du, s), mul(dn, -c))];
}

/** 6.1: glass sashes that stand open: sliding ones stacked over each other, folding ones gathered like an accordion. */
function slidGlass(om: OpeningModel, t: number, i0: number, i1: number, bot: number, top: number, fw: number, open: number, out: BPrim[]) {
  const { o, wall, u, n } = om;
  const A = wall.a, N = Math.max(2, Math.min(8, Math.round(o.leaves ?? 2))), W = i1 - i0, step = W / N, sw = Math.min(45, fw);
  const gt = o.glassType && o.glassType !== 'clear' ? { gt: o.glassType } : {};
  const sash = (p: Vec2, e: Vec2, f: Vec2, len: number) => {
    const at = (x: number, y: number) => add(p, add(mul(e, x), mul(f, y)));
    const bar = (a: number, b: number, lo: number, hi: number, y = 14, role: BRole = 'frame', color = o.color) => out.push({ t: 'prism', poly: [at(a, -y), at(b, -y), at(b, y), at(a, y)], z0: flat(lo), z1: flat(hi), role, color, ...(role === 'glass' ? gt : {}) });
    bar(0, sw, bot, top); bar(len - sw, len, bot, top); bar(sw, len - sw, bot, bot + sw); bar(sw, len - sw, top - sw, top);
    bar(sw, len - sw, bot + sw, top - sw, 6, 'glass', o.glass ?? '#a9cde0');
    const nx = Math.max(1, Math.round(o.divV ?? 0) + 1), nz = Math.max(1, Math.round(o.divH ?? 0) + 1);
    if (nz > 1) for (let k = 1; k < nz; k++) { const z = bot + ((top - bot) * k) / nz; bar(sw, len - sw, z - 12, z + 12, 13); }
    if (nx > 1 && N <= 2) for (let k = 1; k < nx; k++) { const x = (len * k) / nx; bar(x - 12, x + 12, bot + sw, top - sw, 13); }
  };
  if (o.fold) {
    // Every pair of panels folds towards the opening side; the stack gathers at the start of the opening.
    const side = o.side === 'L' ? 1 : -1, a = open * 1.48, c = Math.cos(a), sn = Math.sin(a);
    for (let k = 0; k < N; k++) {
      const s = i0 + k * step * c, up = k % 2 === 0;
      const p = add(A, add(mul(u, s), mul(n, up ? 0 : side * step * sn)));
      const e = add(mul(u, c), mul(n, (up ? side : -side) * sn));
      sash(p, e, v2(-e.y, e.x), step);
    }
    return;
  }
  // Sliding: up to three sashes stack at the start; four and more part in the middle and stack at both ends.
  const both = N >= 4, lim = Math.max(15, t / 2 - 18);
  for (let k = 0; k < N; k++) {
    const right = both && k >= Math.ceil(N / 2);
    const order = right ? N - 1 - k : k; // place in its stack, from the fixed sash
    const home = i0 + k * step, stacked = right ? i1 - step : i0;
    const s = home + (stacked - home) * open;
    const off = Math.max(-lim, Math.min(lim, -15 + 30 * order));
    sash(add(A, add(mul(u, Math.max(i0, s - (order ? 25 : 0))), mul(n, off))), u, n, Math.min(step + 25, i1 - s));
  }
}

/**
 * 6.0: an insect screen in the outer part of the opening's reveal (the face opposite the door's swing, which is the
 * outside for openings drawn with the default side). Sliding and pleated screens close from the start of the opening,
 * a roller screen from the top; screenClosed is the part of the opening covered (default 1 = closed).
 */
function screenSolids(om: OpeningModel, t: number, i0: number, i1: number, bot: number, top: number, out: BPrim[]) {
  const { o, wall, u, n } = om;
  const A = wall.a;
  const side = o.side === 'L' ? -1 : 1;
  const d0 = side * (t / 2 - 30), d1 = side * (t / 2 - 24);
  const lo = Math.min(d0, d1), hi = Math.max(d0, d1);
  const k = Math.max(0, Math.min(1, o.screenClosed ?? 1));
  const P = (a: number, b: number, z0: number, z1: number, role: BRole, color: string, l = lo, h = hi) => { if (b - a > 1 && z1 - z0 > 1) out.push({ t: 'prism', poly: rectPoly(A, u, n, a, b, l, h), z0: flat(z0), z1: flat(z1), role, color }); };
  const frame = '#5b6066', mesh = '#2c3135';
  const fl = Math.min(lo, hi) - 8, fh = Math.max(lo, hi) + 8;
  if (o.screen === 'roller') {
    const zc = top - (top - bot) * k;
    P(i0, i1, top - 90, top, 'frame', frame, fl - 20, fh + 20);
    P(i0, i0 + 25, bot, top, 'frame', frame, fl, fh); P(i1 - 25, i1, bot, top, 'frame', frame, fl, fh);
    P(i0 + 25, i1 - 25, zc, top - 90, 'screen', mesh);
    P(i0 + 25, i1 - 25, zc - 30, zc, 'frame', frame, fl, fh);
    return;
  }
  // Fixed, sliding and pleated: a frame around the mesh, which covers the part k of the width.
  P(i0, i1, bot, bot + 25, 'frame', frame, fl, fh); P(i0, i1, top - 25, top, 'frame', frame, fl, fh);
  P(i0, i0 + 25, bot, top, 'frame', frame, fl, fh); P(i1 - 25, i1, bot, top, 'frame', frame, fl, fh);
  const e = o.screen === 'fixed' ? i1 - 25 : i0 + 25 + (i1 - i0 - 50) * k;
  P(i0 + 25, e, bot + 25, top - 25, 'screen', mesh);
  if (o.screen !== 'fixed' && k < 0.99) P(e, e + 30, bot + 25, top - 25, 'frame', frame, fl, fh);
}

/** Decorative frame (architrave) around an opening on both faces of the wall, for the 'deco' variant. */
function decoFrame(om: OpeningModel, base: number, t: number, out: BPrim[]): BPrim[] {
  const { o, wall, s0, s1, u, n } = om;
  if (o.variant !== 'deco') return out;
  const A = wall.a, fw = 120, pr = 25, col = o.color;
  const z0 = base + o.sill, z1 = base + o.sill + o.height;
  const curve = holeAt(o);
  for (const sg of [1, -1]) {
    const t0 = sg > 0 ? t / 2 : -t / 2 - pr, t1 = sg > 0 ? t / 2 + pr : -t / 2;
    if (!curve) {
      out.push({ t: 'prism', poly: rectPoly(A, u, n, s0 - fw, s0, t0, t1), z0: flat(z0), z1: flat(z1 + fw), color: col, role: 'frame' });
      out.push({ t: 'prism', poly: rectPoly(A, u, n, s1, s1 + fw, t0, t1), z0: flat(z0), z1: flat(z1 + fw), color: col, role: 'frame' });
      out.push({ t: 'prism', poly: rectPoly(A, u, n, s0, s1, t0, t1), z0: flat(z1), z1: flat(z1 + fw), color: col, role: 'frame' });
    } else {
      const spring = curve(-(s1 - s0) / 2)[1];
      out.push({ t: 'prism', poly: rectPoly(A, u, n, s0 - fw, s0, t0, t1), z0: flat(z0), z1: flat(spring), color: col, role: 'frame' });
      out.push({ t: 'prism', poly: rectPoly(A, u, n, s1, s1 + fw, t0, t1), z0: flat(z0), z1: flat(spring), color: col, role: 'frame' });
      // The band follows the curve, a little wider than the hole.
      const N = 20, a = (s1 - s0) / 2 + fw, c = (s0 + s1) / 2;
      const ext = { ...o, width: 2 * a, height: o.height + fw, sill: o.sill };
      const outer = holeAt(ext)!;
      for (let i = 0; i < N; i++) {
        const xa = -a + (2 * a * i) / N, xb = -a + (2 * a * (i + 1)) / N;
        const inA = Math.abs(xa) < (s1 - s0) / 2 ? curve(xa)[1] : spring, inB = Math.abs(xb) < (s1 - s0) / 2 ? curve(xb)[1] : spring;
        const ta = Math.max(inA + 1, outer(xa)[1]), tb = Math.max(inB + 1, outer(xb)[1]);
        out.push({ t: 'prism', poly: rectPoly(A, u, n, c + xa, c + xb, t0, t1), z0: zPair(A, u, c + xa, c + xb, base + inA, base + inB), z1: zPair(A, u, c + xa, c + xb, base + ta, base + tb), color: col, role: 'frame' });
      }
    }
  }
  return out;
}

/** Frame, glass and leaves of an arched, round or oval opening: slices that follow the curve of the hole. */
function curvedOpening(om: OpeningModel, base: number, t: number, curve: (x: number) => [number, number], fw: number, fd: number, out: BPrim[]): BPrim[] {
  const { o, def, wall, s0, s1, u, n } = om;
  const A = wall.a, c = (s0 + s1) / 2, N = 18;
  const leafColor = o.leaf ?? o.color, glassColor = o.glass ?? '#a9cde0';
  const roundish = o.shape === 'round' || o.shape === 'oval';
  const S = (sa: number, sb: number, ta: number, tb: number, ba: number, bb: number, za: number, zb: number, role: BRole, color: string) => {
    if (Math.max(za, zb) - Math.min(ba, bb) < 1) return;
    out.push({ t: 'prism', poly: rectPoly(A, u, n, sa, sb, ta, tb), z0: zPair(A, u, sa, sb, base + ba, base + bb), z1: zPair(A, u, sa, sb, base + za, base + zb), color, role, ...(role === 'glass' && o.glassType && o.glassType !== 'clear' ? { gt: o.glassType } : {}) });
  };
  const half = (s1 - s0) / 2;
  // The frame: a band inside the curve (and the jambs up to the springing line of an arch).
  for (let i = 0; i < N; i++) {
    const xa = -half + (2 * half * i) / N, xb = -half + (2 * half * (i + 1)) / N;
    const [ba, ta] = curve(xa), [bb, tb] = curve(xb);
    S(c + xa, c + xb, -fd / 2, fd / 2, ta - fw, tb - fw, ta, tb, 'frame', o.color);
    if (roundish || !def.door) S(c + xa, c + xb, -fd / 2, fd / 2, ba, bb, ba + fw, bb + fw, 'frame', o.color);
  }
  if (!roundish) {
    const spring = curve(-half)[1];
    S(s0, s0 + fw, -fd / 2, fd / 2, o.sill, o.sill, spring, spring, 'frame', o.color);
    S(s1 - fw, s1, -fd / 2, fd / 2, o.sill, o.sill, spring, spring, 'frame', o.color);
  }
  const inner = (x: number): [number, number] => { const [b, tp] = curve(x); return [def.door && !roundish ? b : b + fw, tp - fw]; };
  const i0 = s0 + fw, i1 = s1 - fw;
  const side = o.side === 'L' ? 1 : -1;
  if (def.door && !def.glass && (def.style === 'swing' || def.style === 'swing2')) {
    // Leaves open at 90°: the top of each leaf follows the curve of the part of the hole it closes.
    const leaves: [number, number][] = def.style === 'swing2' ? [[i0, (i1 - i0) / 2], [i1, -(i1 - i0) / 2]] : o.hinge === 'start' ? [[i0, i1 - i0]] : [[i1, -(i1 - i0)]];
    for (const [h, len] of leaves) {
      const hinge = add(A, add(mul(u, h), mul(n, (side * t) / 2)));
      const dirU = Math.sign(len), L = Math.abs(len);
      const [e, f] = swingAxes(u, n, dirU, side, openAmount(o, def));
      const th = mul(f, LEAF_T), deg = (Math.atan2(e.y, e.x) * 180) / Math.PI;
      for (let i = 0; i < N; i++) {
        const da = (L * i) / N, db = (L * (i + 1)) / N;
        const xa = h + dirU * da - c, xb = h + dirU * db - c;
        const [ba, ta] = inner(Math.max(-half + fw, Math.min(half - fw, xa))), [bb, tb] = inner(Math.max(-half + fw, Math.min(half - fw, xb)));
        const pa = add(hinge, mul(e, da)), pb = add(hinge, mul(e, db));
        if (Math.max(ta, tb) - Math.min(ba, bb) < 1) continue;
        out.push({ t: 'prism', poly: [pa, pb, add(pb, th), add(pa, th)], z0: zPair(pa, e, 0, db - da, base + ba, base + bb), z1: zPair(pa, e, 0, db - da, base + ta, base + tb), color: leafColor, role: 'leaf', ...(o.leafFin ? { tex: o.leafFin, grain: deg } : {}) });
      }
    }
    return decoFrame(om, base, t, out);
  }
  // Glass (windows, glass doors) or a closed leaf (other doors) filling the hole.
  const glass = def.glass;
  for (let i = 0; i < N; i++) {
    const xa = -half + fw + ((2 * (half - fw)) * i) / N, xb = -half + fw + ((2 * (half - fw)) * (i + 1)) / N;
    const [ba, ta] = inner(xa), [bb, tb] = inner(xb);
    S(c + xa, c + xb, glass ? -10 : -20, glass ? 10 : 20, ba, bb, ta, tb, glass ? 'glass' : 'leaf', glass ? glassColor : leafColor);
  }
  if (o.variant === 'grid' && glass) {
    // Radial and horizontal bars of a fanlight-like grid.
    const spring = roundish ? o.sill + o.height / 2 : curve(-half)[1];
    for (const k of [-0.5, 0, 0.5]) { const x = k * (half - fw); const [b, tp] = inner(x); S(c + x - 12, c + x + 12, -14, 14, b, b, tp, tp, 'frame', o.color); }
    S(i0, i1, -14, 14, spring - 12, spring - 12, spring + 12, spring + 12, 'frame', o.color);
  }
  return decoFrame(om, base, t, out);
}

