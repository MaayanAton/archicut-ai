// 5.0: kitchen sinks and taps, shared by the kitchen runs, the sink items and the tap library.
// A sink is a thin deck on the worktop with real bowls going down into it: the worktop (and the cabinet under it)
// gets a matching cut-out, so the sink is never hidden inside the worktop, whatever the worktop material is.
// Local frame as in furniture.ts: x across, y across the depth (front at -y, back at +y), z up.

import type { Part, PartColor } from './furniture';

export type P2 = [number, number];

const box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: PartColor): Part => ({ t: 'box', x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z0, z1, c });
const cyl = (cx: number, cy: number, r: number, z0: number, z1: number, c: PartColor): Part => ({ t: 'cyl', cx, cy, r, z0, z1, c });

/** A rectangle with rounded corners (counter-clockwise). */
export function rrect(x0: number, y0: number, x1: number, y1: number, r: number, n = 4): P2[] {
  const rr = Math.max(0, Math.min(r, (x1 - x0) / 2 - 0.5, (y1 - y0) / 2 - 0.5));
  if (rr < 1) return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const out: P2[] = [];
  const corners: [number, number, number][] = [[x1 - rr, y0 + rr, -Math.PI / 2], [x1 - rr, y1 - rr, 0], [x0 + rr, y1 - rr, Math.PI / 2], [x0 + rr, y0 + rr, Math.PI]];
  for (const [cx, cy, a0] of corners) for (let i = 0; i <= n; i++) { const a = a0 + (i * Math.PI) / 2 / n; out.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]); }
  return out;
}

/** An ellipse (counter-clockwise). */
export function ellipse(cx: number, cy: number, rx: number, ry: number, n = 24): P2[] {
  return Array.from({ length: n }, (_, i) => [cx + rx * Math.cos((i * 2 * Math.PI) / n), cy + ry * Math.sin((i * 2 * Math.PI) / n)] as P2);
}

/** The same shape moved inwards by t (for the rounded rectangles and ellipses above: scaled about its centre). */
export function inset(pts: P2[], t: number): P2[] {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const hw = (Math.max(...xs) - Math.min(...xs)) / 2, hh = (Math.max(...ys) - Math.min(...ys)) / 2;
  const kx = hw > t ? (hw - t) / hw : 0.5, ky = hh > t ? (hh - t) / hh : 0.5;
  return pts.map(([x, y]) => [cx + (x - cx) * kx, cy + (y - cy) * ky]);
}

export type SinkBowls = 'single' | 'double' | 'one-half';

export interface SinkSpec {
  /** Centre of the sink deck. */
  cx: number;
  cy: number;
  /** Outer size of the deck. */
  w: number;
  d: number;
  /** Height of the worktop surface (the deck sits on it). */
  z: number;
  bowls?: SinkBowls;
  /** Depth of the bowls under the worktop surface. */
  depth?: number;
  /** Strip at the back of the deck for the tap. */
  deck?: number;
  /** Colour slots: deck, bowl inside. */
  c?: PartColor;
  inner?: PartColor;
}

/** Bowl outlines of a sink (local coordinates): also the cut-out of the worktop under it. n = pieces per corner. */
export function sinkBowls(s: SinkSpec, n = 4): P2[][] {
  const m = 30, deck = s.deck ?? 90;
  const x0 = s.cx - s.w / 2 + m, x1 = s.cx + s.w / 2 - m, y0 = s.cy - s.d / 2 + m, y1 = s.cy + s.d / 2 - deck;
  if (y1 - y0 < 60 || x1 - x0 < 60) return [];
  const r = Math.min(45, (y1 - y0) / 4);
  const bowls = s.bowls ?? 'single';
  if (bowls === 'single') return [rrect(x0, y0, x1, y1, r, n)];
  const gap = 40;
  const split = bowls === 'double' ? (x0 + x1) / 2 : x0 + (x1 - x0) * 0.62;
  return [rrect(x0, y0, split - gap / 2, y1, r, n), rrect(split + gap / 2, y0, x1, y1, r, n)];
}

/** Parts of a sink: the deck around the bowls, bowl walls, bowl bottoms and drains. */
export function sinkParts(s: SinkSpec): Part[] {
  const depth = s.depth ?? 200, c = s.c ?? 'steel', inner = s.inner ?? 'steel2', t = 6;
  const bowls = sinkBowls(s);
  const out: Part[] = [{ t: 'poly', pts: rrect(s.cx - s.w / 2, s.cy - s.d / 2, s.cx + s.w / 2, s.cy + s.d / 2, 18), holes: bowls, z0: s.z, z1: s.z + 3, c }];
  for (const b of bowls) {
    const ins = inset(b, t);
    out.push({ t: 'poly', pts: b, holes: [ins], z0: s.z - depth, z1: s.z, c: inner });
    out.push({ t: 'poly', pts: ins, z0: s.z - depth - t, z1: s.z - depth, c: inner });
    const xs = b.map((p) => p[0]), ys = b.map((p) => p[1]);
    out.push(cyl((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, 32, s.z - depth, s.z - depth + 1.5, 'dark'));
  }
  return out;
}

// ---------------------------------------------------------------- wash basins (6.0)

/** Outline of a wash-basin bowl in a top: an oval, or a rounded rectangle (counter-clockwise). */
export function basinOutline(cx: number, cy: number, rx: number, ry: number, shape: 'oval' | 'rect' = 'oval'): P2[] {
  return shape === 'oval' ? ellipse(cx, cy, rx, ry, 32) : rrect(cx - rx, cy - ry, cx + rx, cy + ry, Math.min(rx, ry) * 0.35, 5);
}

/**
 * 6.0: a ceramic bowl going down from the top surface z: its wall, its bottom and a drain. The top it sits in must
 * have the outline as a hole (the basin items do it themselves; a basin set into a worktop cuts it out).
 */
export function basinParts(outline: P2[], z: number, depth = 150, c: PartColor = 1): Part[] {
  const t = 8, ins = inset(outline, t);
  const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
  return [
    { t: 'poly', pts: outline, holes: [ins], z0: z - depth, z1: z, c },
    { t: 'poly', pts: ins, z0: z - depth - t, z1: z - depth, c },
    cyl((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, 22, z - depth, z - depth + 1.5, 'metal'),
  ];
}

// ---------------------------------------------------------------- taps

export type TapStyle = 'modern' | 'arc' | 'pullout' | 'minimal' | 'classic' | 'square' | 'round' | 'basin' | 'bath-wall' | 'bath-floor';

export const TAP_STYLES: { id: TapStyle; label: string }[] = [
  { id: 'modern', label: 'מודרני למטבח' },
  { id: 'arc', label: 'גבוה מעוגל (צוואר אווז)' },
  { id: 'pullout', label: 'נשלף' },
  { id: 'minimal', label: 'מינימליסטי' },
  { id: 'classic', label: 'קלאסי' },
  { id: 'square', label: 'מרובע' },
  { id: 'round', label: 'עגול' },
  { id: 'basin', label: 'לכיור רחצה' },
  { id: 'bath-wall', label: 'לאמבטיה (מהקיר)' },
  { id: 'bath-floor', label: 'לאמבטיה (עומד)' },
];

/** A round tube bent in the y-z plane (an arc of centre (cy, cz) from angle a0 to a1), as short boxes. */
function tubeArc(cy: number, cz: number, R: number, a0: number, a1: number, t: number, c: PartColor, n = 18): Part[] {
  const out: Part[] = [];
  for (let i = 0; i < n; i++) {
    const p = (k: number) => { const a = a0 + ((a1 - a0) * k) / n; return [cy + R * Math.cos(a), cz + R * Math.sin(a)]; };
    const [ya, za] = p(i), [yb, zb] = p(i + 1);
    out.push(box(-t / 2, Math.min(ya, yb) - t / 2, t / 2, Math.max(ya, yb) + t / 2, Math.min(za, zb) - t / 2, Math.max(za, zb) + t / 2, c));
  }
  return out;
}

/** Nominal size of each tap (w across, d from the back to the spout end, h). */
export const TAP_SIZE: Record<TapStyle, [number, number, number]> = {
  modern: [70, 240, 290], arc: [60, 260, 400], pullout: [70, 230, 420], minimal: [40, 210, 320], classic: [200, 200, 260],
  square: [50, 230, 270], round: [60, 200, 250], basin: [50, 150, 180], 'bath-wall': [220, 200, 110], 'bath-floor': [160, 300, 1000],
};

/**
 * Parts of a tap standing on (0, 0) — or with its back against a wall at +y for 'bath-wall' — with the spout
 * towards -y. Scaled to the size w × d × h (the nominal size of the style when omitted).
 */
export function tapParts(style: TapStyle, c: PartColor = 1, size?: { w: number; d: number; h: number }): Part[] {
  const [W, D, H] = TAP_SIZE[style];
  const sx = size ? size.w / W : 1, sy = size ? size.d / D : 1, sz = size ? size.h / H : 1;
  const yb = D / 2 - 30; // the body stands near the back of its box
  const out: Part[] = [];
  const lever = (z: number) => out.push(box(18, yb - 8, 62, yb + 8, z, z + 14, c));
  switch (style) {
    case 'modern':
      out.push(cyl(0, yb, 30, 0, 8, c), cyl(0, yb, 22, 8, H - 25, c), box(-15, yb - D + 40, 15, yb + 15, H - 25, H, c), cyl(0, yb - D + 55, 13, H - 55, H - 25, c));
      lever(H * 0.55);
      break;
    case 'arc': {
      const R = (D - 60) / 2;
      out.push(cyl(0, yb, 28, 0, 10, c), cyl(0, yb, 18, 10, H - R - 10, c), ...tubeArc(yb - R, H - R - 10, R, 0, Math.PI, 30, c), cyl(0, yb - 2 * R, 15, H - R - 80, H - R - 10, c));
      lever(H * 0.32);
      break;
    }
    case 'pullout': {
      const R = (D - 70) / 2;
      out.push(cyl(0, yb, 30, 0, 10, c), cyl(0, yb, 24, 10, H - R - 10, c), ...tubeArc(yb - R, H - R - 10, R, 0, Math.PI * 0.95, 34, c), cyl(0, yb - 2 * R, 23, H - R - 140, H - R - 30, c), cyl(0, yb - 2 * R, 27, H - R - 40, H - R - 28, 'dark'));
      lever(H * 0.3);
      break;
    }
    case 'minimal':
      out.push(cyl(0, yb, 14, 0, H - 12, c), box(-10, yb - D + 40, 10, yb + 10, H - 12, H - 2, c), cyl(0, yb, 8, H - 2, H + 20, c));
      break;
    case 'classic': {
      const R = 70;
      out.push(box(-W / 2, yb - 25, W / 2, yb + 25, 0, 14, c), cyl(0, yb, 22, 14, H - R - 20, c), ...tubeArc(yb - R, H - R - 20, R, 0, Math.PI * 0.75, 28, c, 9));
      for (const x of [-W / 2 + 32, W / 2 - 32]) out.push(cyl(x, yb, 16, 14, 70, c), box(x - 32, yb - 6, x + 32, yb + 6, 70, 80, c), box(x - 6, yb - 32, x + 6, yb + 32, 70, 80, c), cyl(x, yb, 9, 80, 92, 'white'));
      break;
    }
    case 'square':
      out.push(box(-22, yb - 22, 22, yb + 22, 0, H - 30, c), box(-20, yb - D + 40, 20, yb + 22, H - 30, H, c), box(-10, yb - 60, 10, yb + 10, H, H + 12, c));
      break;
    case 'round': {
      const R = 75;
      out.push(cyl(0, yb, 26, 0, H - R, c), cyl(0, yb, 20, H - R, H - R + 18, c), ...tubeArc(yb - R, H - R, R, 0, Math.PI / 2, 26, c, 8), cyl(0, yb - R - 4, 14, H - R - 40, H - R + 10, c), cyl(0, yb, 12, H - R + 18, H - R + 40, c));
      break;
    }
    case 'basin':
      out.push(cyl(0, yb, 24, 0, 6, c), cyl(0, yb, 18, 6, H - 22, c), box(-13, yb - D + 30, 13, yb + 12, H - 22, H, c), box(-6, yb + 4, 6, yb + 50, H - 8, H + 6, c));
      break;
    case 'bath-wall': {
      const yw = D / 2;
      out.push(box(-W / 2, yw - 12, W / 2, yw, 0, H, c), box(-W / 2 + 15, yw - 60, W / 2 - 15, yw - 12, 30, 80, c), box(-18, -D / 2, 18, yw - 60, 25, 55, c));
      for (const x of [-W / 2 + 30, W / 2 - 30]) out.push(cyl(x, yw - 70, 20, 80, 100, c));
      break;
    }
    case 'bath-floor': {
      const R = 120;
      out.push(cyl(0, yb, 45, 0, 20, c), cyl(0, yb, 24, 20, H - R, c), ...tubeArc(yb - R, H - R, R, 0, Math.PI * 0.9, 30, c), cyl(0, yb - 2 * R + 6, 16, H - R - 60, H - R, c), cyl(48, yb, 13, H * 0.62, H * 0.62 + 230, c), cyl(48, yb, 22, H * 0.62 + 230, H * 0.62 + 290, c), lever2(yb, H * 0.55, c));
      break;
    }
  }
  if (!size) return out;
  const k = Math.min(sx, sy);
  return out.map((p) => p.t === 'box' ? { ...p, x0: p.x0 * sx, x1: p.x1 * sx, y0: p.y0 * sy, y1: p.y1 * sy, z0: p.z0 * sz, z1: p.z1 * sz }
    : p.t === 'cyl' ? { ...p, cx: p.cx * sx, cy: p.cy * sy, r: p.r * k, z0: p.z0 * sz, z1: p.z1 * sz } : p);
}

function lever2(yb: number, z: number, c: PartColor): Part { return box(-62, yb - 8, -20, yb + 8, z, z + 14, c); }

/** Moves parts in plan (any rotation by a multiple of 90° or a mirror keeps boxes as boxes). */
export function mapParts(parts: Part[], f: (x: number, y: number) => P2): Part[] {
  return parts.map((p) => {
    if (p.t === 'box') { const [ax, ay] = f(p.x0, p.y0), [bx, by] = f(p.x1, p.y1); return { ...p, x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: Math.min(ay, by), y1: Math.max(ay, by) }; }
    if (p.t === 'cyl') { const [cx, cy] = f(p.cx, p.cy); return { ...p, cx, cy }; }
    if (p.t === 'poly') return { ...p, pts: p.pts.map(([x, y]) => f(x, y)), holes: p.holes?.map((h) => h.map(([x, y]) => f(x, y))) };
    const [ax] = f(p.x0, 0), [bx] = f(p.x1, 0);
    return { ...p, x0: Math.min(ax, bx), x1: Math.max(ax, bx) }; // slices are only moved along x
  });
}

/** Moves parts by (dx, dy, dz). */
export function moveParts(parts: Part[], dx: number, dy: number, dz = 0): Part[] {
  return mapParts(parts, (x, y) => [x + dx, y + dy]).map((p) => (p.t === 'slice' ? { ...p, b0: p.b0 + dz, b1: p.b1 + dz, t0: p.t0 + dz, t1: p.t1 + dz } : { ...p, z0: p.z0 + dz, z1: p.z1 + dz }));
}

/** A tap standing at (x, y) on a surface at height z, spout towards -y (its body is placed exactly at x, y). */
export function tapAt(style: TapStyle, x: number, y: number, z: number, c: PartColor): Part[] {
  const yb = TAP_SIZE[style][1] / 2 - 30;
  return moveParts(tapParts(style, c), x, y - yb, z);
}
