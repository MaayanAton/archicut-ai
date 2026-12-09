// 5.0: curtains with real folds. The fabric is a thin wavy sheet hung from a rod or a track: each horizontal band
// of it is a thin prism over the fold curve, so plan, 3D, sections and elevations all show the same folds. The fold
// depth follows the fabric: when a curtain is drawn open its folds get deeper (the same fabric in less width),
// a tie-back pinches the panel, and "natural movement" varies the folds and lets the hem sway a little.
// Local frame as every library item: x across the width, the wall at +d/2 (back), the room at -d/2, z up.

import type { FurnOpt, FurnOptValues, Part, PartColor } from './furniture';

export type CurtainStyle = 'wave' | 'pleat' | 'sheer' | 'tie' | 'double' | 'flow';

const box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: PartColor): Part => ({ t: 'box', x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z0, z1, c });
const cyl = (cx: number, cy: number, r: number, z0: number, z1: number, c: PartColor): Part => ({ t: 'cyl', cx, cy, r, z0, z1, c });

/** Deterministic noise in -1..1 for fold k (the same curtain always looks the same). */
const jit = (k: number, s: number) => { const v = Math.sin(k * 127.1 + s * 311.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };

interface Sheet {
  /** Outer (fixed) edge and closed width of the panel: the panel spans from x0 towards x0 + dir × width. */
  x0: number; dir: 1 | -1; closedW: number;
  /** Width of the panel at relative height t (0 = top, 1 = hem), mm. */
  width: (t: number) => number;
  /** Fold pitch when closed, and fold depth (peak to peak) when closed, mm. */
  pitch: number; depth: number;
  /** Rod line (centre of the folds) and the wall behind it. */
  y: number; wallY: number;
  z0: number; z1: number;
  /** Folds tighter at the top (pleated header): 0 = even. */
  header: number;
  sway: number; seed: number; thick: number; c: PartColor;
  bands: number; seg: number;
}

/**
 * The bands of one fabric panel: a sewn header, the body and the hem (a tie-back needs many bands, since its width
 * changes all the way down). Band 0 (the top) is the one drawn in plan.
 */
function sheet(s: Sheet): Part[] {
  const out: Part[] = [];
  const n = Math.max(2, Math.round(s.closedW / s.pitch));
  const p0 = s.closedW / n, A0 = s.depth / 2;
  // Fabric length of one fold (a zig-zag of pitch p0 and depth 2·A0); it stays the same when the panel is gathered.
  const Lf = Math.sqrt(p0 * p0 + 16 * A0 * A0);
  // Real folds are never all alike: each fold gets its own width (and a depth to match), the same all the way
  // down, so the folds run down the whole curtain.
  const vary = 0.16 + 0.3 * s.sway;
  const fw = Array.from({ length: n }, (_, k) => Math.max(0.45, 1 + vary * jit(k, s.seed)));
  const sum = fw.reduce((a, b) => a + b, 0);
  const cum = [0];
  for (const v of fw) cum.push(cum[cum.length - 1] + v / sum);
  const H = s.z1 - s.z0;
  // Band edges (top to bottom) and the relative height used for each band's width and folds.
  const edges = s.bands > 3 ? Array.from({ length: s.bands + 1 }, (_, i) => s.z1 - (H * i) / s.bands) : [s.z1, s.z1 - Math.min(110, H * 0.08), s.z0 + Math.min(90, H * 0.06), s.z0];
  for (let b = 0; b < edges.length - 1; b++) {
    const zt = edges[b], zb = edges[b + 1];
    const many = s.bands > 3;
    const t = many ? (b + 0.5) / s.bands : b === 0 ? 0 : b === 1 ? 0.5 : 1;
    const hem = !many && b === 2;
    const W = Math.max(n * 12, s.width(t));
    const p = W / n;
    let A = Math.sqrt(Math.max(0, Lf * Lf - p * p)) / 4;
    // A pleated header holds the folds tight; the hem opens a little and, with natural movement, sways.
    A = Math.min(A, A0 * 2.2, p * 1.2) * (t === 0 && !many ? 1 - s.header * 0.6 : 1) * (hem ? 1.06 + 0.15 * s.sway : 1);
    const drift = hem ? s.sway * 0.03 * Math.min(W, 1200) * jit(3, s.seed) : 0;
    const yc = Math.min(s.y, s.wallY - 12 - A * (1 + vary));
    const N = n * s.seg;
    const front: [number, number][] = [], back: [number, number][] = [];
    let k = 0;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      while (k < n - 1 && u > cum[k + 1]) k++;
      const fr = Math.min(1, (u - cum[k]) / (cum[k + 1] - cum[k]));
      const a = A * fw[k] * (hem ? 1 + 0.35 * s.sway * jit(k + 11, s.seed) : 1);
      const th = 2 * Math.PI * (k + fr) + (hem ? s.sway * 0.5 * jit(k + 7, s.seed) * Math.sin(Math.PI * fr) : 0);
      const x = s.x0 + s.dir * u * W + drift * Math.sin(Math.PI * u);
      const y = yc - a * Math.sin(th);
      // Normal of the curve (dy/dx of the sine over this fold's width), for the fabric thickness.
      const dydx = -(a * Math.cos(th) * 2 * Math.PI) / ((cum[k + 1] - cum[k]) * W * s.dir);
      const l = Math.hypot(1, dydx), nx = -dydx / l, ny = 1 / l;
      front.push([x - (nx * s.thick) / 2, y - (ny * s.thick) / 2]);
      back.push([x + (nx * s.thick) / 2, y + (ny * s.thick) / 2]);
    }
    const last = edges.length - 2;
    const open = b === 0 ? 'bottom' as const : b === last ? 'top' as const : 'both' as const;
    out.push({ t: 'poly', pts: [...front, ...back.reverse()], z0: zb, z1: zt, c: s.c, ...(b > 0 ? { hidePlan: true as const } : {}), open });
  }
  return out;
}

/** A rod with brackets and end caps (or a flat ceiling track), across the width at height z. */
function rod(w: number, y: number, wallY: number, z: number, track: boolean, c: PartColor): Part[] {
  if (track) return [box(-w / 2 - 30, y - 22, w / 2 + 30, y + 22, z, z + 26, c)];
  const r = 12;
  return [
    box(-w / 2 - 70, y - r, w / 2 + 70, y + r, z - r, z + r, c),
    cyl(-w / 2 - 70, y, 22, z - 22, z + 22, c), cyl(w / 2 + 70, y, 22, z - 22, z + 22, c),
    box(-w / 2 - 40, y, -w / 2 - 25, wallY, z - 8, z + 8, c), box(w / 2 + 25, y, w / 2 + 40, wallY, z - 8, z + 8, c),
  ];
}

/** A hem lying on the floor (the fabric "pools" forward by `len` mm). */
function puddle(x0: number, x1: number, y: number, len: number, c: PartColor): Part {
  const pts: [number, number][] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; pts.push([x, y - len * (0.75 + 0.25 * Math.sin(i * 1.7))]); }
  pts.push([x1, y + 10], [x0, y + 10]);
  return { t: 'poly', pts, z0: 0, z1: 6, c, hidePlan: true };
}

export interface CurtainDef { style: CurtainStyle; folds: number; depth: number; sway: number; open: number; puddle: number; header: number; split: boolean; track: boolean; tie?: boolean }

export const CURTAIN_DEFAULTS: Record<CurtainStyle, CurtainDef> = {
  wave: { style: 'wave', folds: 7, depth: 120, sway: 10, open: 0, puddle: 0, header: 0, split: true, track: true },
  pleat: { style: 'pleat', folds: 9, depth: 130, sway: 20, open: 0, puddle: 0, header: 1, split: true, track: false },
  sheer: { style: 'sheer', folds: 11, depth: 90, sway: 45, open: 0, puddle: 0, header: 0.4, split: false, track: false },
  tie: { style: 'tie', folds: 8, depth: 120, sway: 20, open: 50, puddle: 0, header: 0.6, split: true, track: false, tie: true },
  double: { style: 'double', folds: 8, depth: 120, sway: 20, open: 60, puddle: 0, header: 0.5, split: true, track: false },
  flow: { style: 'flow', folds: 8, depth: 130, sway: 60, open: 0, puddle: 120, header: 0.3, split: true, track: false },
};

/** Parts of a curtain of the given style and options (opt.lod === 'low' for small preview pictures). */
export function curtainParts(style: CurtainStyle, w: number, d: number, h: number, o: FurnOptValues = {}): Part[] {
  const D = CURTAIN_DEFAULTS[style];
  const num = (k: string, def: number) => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? (o[k] as number) : def);
  const folds = Math.max(2, num('folds', D.folds)), depth = Math.max(10, num('depth', D.depth));
  const sway = Math.max(0, Math.min(1, num('sway', D.sway) / 100)), open = Math.max(0, Math.min(0.92, num('open', D.open) / 100));
  const pud = Math.max(0, num('puddle', D.puddle));
  const low = o.lod === 'low';
  const wallY = d / 2;
  const rodZ = h - 40;
  const top = D.track ? h - 30 : rodZ - 14;
  const z0 = pud > 0 ? 0 : Math.min(15, h * 0.01);
  const thick = style === 'sheer' ? 3 : 6;
  const base = { pitch: 1000 / folds, depth, header: D.header, sway, thick, bands: D.tie ? (low ? 8 : 36) : 3, seg: low ? 4 : 8 };
  const out: Part[] = [];
  /** Panels of one layer: one panel (closed, full width) or two drawn to the sides by `op`. */
  const layer = (y: number, op: number, c: PartColor, seed: number, tie: boolean, split: boolean, extra: Partial<Sheet> = {}) => {
    const panels: { x0: number; dir: 1 | -1; closedW: number }[] = split ? [{ x0: -w / 2, dir: 1, closedW: w / 2 }, { x0: w / 2, dir: -1, closedW: w / 2 }] : [{ x0: -w / 2, dir: 1, closedW: w }];
    panels.forEach((pn, i) => {
      const gathered = pn.closedW * Math.max(0.12, 1 - op);
      const tieT = 1 - Math.max(0.2, Math.min(0.8, num('tieH', 1000) / Math.max(1, h)));
      // Tie-back: full at the top, pinched at the tie, a softer flare below it.
      const width = tie
        ? (t: number) => (t < tieT ? gathered + (gathered * 0.55 - gathered) * Math.pow(t / tieT, 1.6) : gathered * 0.55 + (gathered * 0.78 - gathered * 0.55) * Math.sqrt((t - tieT) / Math.max(0.01, 1 - tieT)))
        : () => gathered;
      out.push(...sheet({ ...base, ...pn, width, y, wallY, z0, z1: top, c, seed: seed + i * 13, ...extra }));
      if (tie) {
        // The tie: a band around the pinched panel at the tie height.
        const tz = top - (top - z0) * tieT, wt = gathered * 0.55;
        const xa = pn.x0, xb = pn.x0 + pn.dir * (wt + 30);
        out.push(box(xa, y - depth * 0.9, xb, y + 10, tz - 30, tz + 30, c));
      }
      if (pud > 0) out.push(puddle(pn.x0, pn.x0 + pn.dir * gathered, y, pud, c));
    });
  };
  if (style === 'double') {
    // A sheer curtain closed against the window and fabric panels drawn to the sides in front of it.
    const yS = wallY - 40 - depth * 0.35;
    layer(yS, 0, 2, 5, false, false, { pitch: 1000 / (folds * 1.4), depth: depth * 0.6, thick: 3, header: 0.3 });
    const yF = yS - depth * 0.35 - 70 - depth / 2;
    layer(yF, open, 1, 9, false, true);
    out.push(...rod(w, yS, wallY, rodZ, false, 3), ...rod(w + 120, yF, wallY, rodZ + 50, false, 3));
    return out;
  }
  const y = wallY - 40 - depth / 2;
  layer(y, D.split ? open : 0, 1, 1, !!D.tie, D.split);
  out.push(...rod(w, y, wallY, D.track ? h - 30 : rodZ, D.track, 2));
  return out;
}

/** Options of a curtain style, shown in its properties. */
export function curtainOpts(style: CurtainStyle): FurnOpt[] {
  const D = CURTAIN_DEFAULTS[style];
  const out: FurnOpt[] = [
    { key: 'folds', label: 'צפיפות הקפלים', kind: 'range', min: 3, max: 16, step: 0.5, unit: 'קפלים למטר', def: D.folds },
    { key: 'depth', label: 'עומק הקפלים', kind: 'range', min: 30, max: 250, step: 5, unit: 'מ״מ', def: D.depth, onSet: (v, s) => ({ d: Math.max(s.d, Math.round((v as number) * (style === 'double' ? 1.8 : 1.4) + 120)) }) },
    { key: 'sway', label: 'תנועה טבעית של הבד', kind: 'range', min: 0, max: 100, step: 5, unit: '%', def: D.sway },
  ];
  if (D.split) out.push({ key: 'open', label: style === 'double' ? 'פתיחת הווילון הקדמי' : 'פתיחת הווילון', kind: 'range', min: 0, max: 90, step: 5, unit: '%', def: D.open });
  if (D.tie) out.push({ key: 'tieH', label: 'גובה הקשירה', kind: 'range', min: 500, max: 1600, step: 50, unit: 'מ״מ', def: 1000 });
  out.push({ key: 'puddle', label: 'גלישה על הרצפה', kind: 'range', min: 0, max: 250, step: 10, unit: 'מ״מ', def: D.puddle });
  out.push({ key: 'clear', label: style === 'double' ? 'שקיפות הווילון השקוף' : 'שקיפות הבד', kind: 'range', min: 0, max: 90, step: 5, unit: '%', def: 0 });
  return out;
}
