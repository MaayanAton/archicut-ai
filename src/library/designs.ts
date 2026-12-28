// 6.1: designs ("דגמים"): the detailed models an item of the library can take. An item keeps its kind (a sofa is a sofa in
// the tables, the plan and the automatic furnishing) and may carry the id of a design; without one it is drawn as before.
// This file holds what is needed at once: names, sizes, materials, the blocks that the plan, the sections and the
// elevations draw, and the rule by which a design fills the size of its item. The shapes and pictures themselves are in
// public/library and come when they are needed (store.ts). designs.json is written by scripts/library/index.mjs.

import raw from './designs.json';
import type { Part, PartColor } from '../building/furniture';

export type SlotFamily = 'fabric' | 'leather' | 'wood' | 'metal' | 'stone' | 'glass' | 'ceramic' | 'plastic' | 'rattan' | 'bedding' | 'mirror' | 'glow' | 'art' | 'concrete' | 'leaf';
export interface DesignSlot {
  family: SlotFamily;
  label: string;
  /** Mean colour, roughness and metal of the model as it was made. */
  color: string; rough: number; metal: number;
}

export interface Design {
  id: string;
  /** Items of the library it is a design of; the first one is its place in the library. */
  kinds: string[];
  label: string;
  slots: DesignSlot[];
  /** The size it was made in, mm. */
  w: number; d: number; h: number;
  styles: string[];
  /** Its left and right are not the same (a sofa with a chaise longue), so it can be mirrored. */
  side: boolean;
  /** The picture has gaps (fringe, weave). */
  cut: boolean;
  /** Lamps: where the light is, as parts of the width, the depth (from the middle) and the height. */
  light?: [number, number, number];
  /** Lamps whose shade does not shine itself: where their bulbs are. */
  bulbs?: [number, number, number][];
  /** The shade lets nothing through: the light goes down only. */
  down?: boolean;
  /** Hanging lamps: the cable or rod, from and to, as parts of the height. Under it is the lamp, above it the plate on the ceiling. */
  hang?: [number, number];
  /** Where the model comes from, for the credits. */
  source: 'abo' | 'polyhaven';
  /** Upright blocks: material, bottom, top, outline and holes, in thousandths of the size. */
  blocks?: Block[];
}
type Block = [number, number, number, ...number[][]];
interface Raw { id: string; k: string[]; n: string; s: [SlotFamily, string, string, number, number][]; z: [number, number, number]; t?: string; side?: 1; cut?: 1; flat?: 1; ph?: 1; l?: [number, number, number]; b?: [number, number, number][]; dn?: 1; hang?: [number, number]; p?: Block[] }

export const DESIGNS: Design[] = (raw as unknown as Raw[]).map((r) => ({
  id: r.id, kinds: r.k, label: r.n, slots: r.s.map(([family, label, color, rough, metal]) => ({ family, label, color, rough, metal })), w: r.z[0], d: r.z[1], h: r.z[2],
  styles: (r.t ?? '').split(' ').filter(Boolean), side: !!r.side, cut: !!r.cut, source: r.ph ? 'polyhaven' : 'abo',
  ...(r.l ? { light: r.l } : {}), ...(r.b?.length ? { bulbs: r.b } : {}), ...(r.dn ? { down: true } : {}), ...(r.hang ? { hang: r.hang } : {}), ...(r.p ? { blocks: r.p } : {}),
}));

const BY_ID = new Map(DESIGNS.map((d) => [d.id, d]));
const BY_KIND = new Map<string, Design[]>();
for (const d of DESIGNS) for (const k of d.kinds) { const l = BY_KIND.get(k); if (l) l.push(d); else BY_KIND.set(k, [d]); }

export const designById = (id: string | undefined): Design | undefined => (id ? BY_ID.get(id) : undefined);
/** The designs of a kind; the ones that belong to it first of all come first. */
export const designsFor = (kind: string): Design[] => BY_KIND.get(kind) ?? [];
/** The design an item shows (none when it has no design, or one that does not fit its kind). */
export function designOf(f: { kind: string; model?: string }): Design | undefined {
  const d = designById(f.model);
  return d && d.kinds.includes(f.kind) ? d : undefined;
}

/** Style tags of the designs. */
export const DESIGN_STYLES: { id: string; label: string }[] = [
  { id: 'modern', label: 'מודרני' }, { id: 'scandi', label: 'נורדי' }, { id: 'minimal', label: 'מינימליסטי' }, { id: 'industrial', label: 'תעשייתי' }, { id: 'mid', label: 'רטרו' },
  { id: 'classic', label: 'קלאסי' }, { id: 'country', label: 'כפרי' }, { id: 'boho', label: 'בוהו' }, { id: 'glam', label: 'יוקרתי' }, { id: 'kids', label: 'ילדים' },
];

// ---------------------------------------------------------------- size

const tidy = (v: number) => (v >= 100 ? Math.round(v / 10) * 10 : Math.max(1, Math.round(v)));
/** The size an item takes with a design, mm. Hanging lamps get a cable of ordinary length. */
export function designSize(x: Design): { w: number; d: number; h: number } {
  const own = x.hang ? x.h * (1 - x.hang[1] + x.hang[0]) : x.h;
  return { w: tidy(x.w), d: tidy(x.d), h: tidy(x.hang ? Math.min(x.h, Math.max(own + 180, 700)) : x.h) };
}

/** What changes in an item that takes a design: its size and the colours of its parts, as the model was made. */
export function designPatch(x: Design, size = true) {
  const c = x.slots.map((s) => s.color);
  return { model: x.id, ...(size ? designSize(x) : {}), color: c[0], color2: c[1] ?? c[0], color3: c[2] ?? c[1] ?? c[0], mats: undefined, fins: undefined, flip: undefined };
}

/**
 * How a design grows with its item. Arms, legs and boards keep their thickness where that is how furniture is made: the
 * middle gets longer, not the leg wider. x, y: mm from each side that keep their size; top: mm under the top.
 */
const KEEP: [RegExp, { x?: number; y?: number; top?: number }][] = [
  [/^sofa-(loft|nordic|cognac|rolled|leather|bed)|^sofa2-|^garden-sofa/, { x: 240 }],
  [/^(dine-(walnut|slab|steel|concrete|chevron)|garden-table)/, { x: 170, y: 170, top: 90 }],
  [/^desk-(shelf|oak|loft)/, { x: 130, y: 90 }],
  [/^coffee-(oak|steel|glass|planks)/, { x: 110, y: 110, top: 50 }],
  [/^bench-/, { x: 110 }],
  [/^(tv|sideboard)-/, { x: 90 }],
  [/^book-(steel|wide|ladder)/, { x: 45, y: 45 }],
  [/^(mirror-(tall|wood|pill)|art-(landscape|portrait))/, { x: 90, top: 90 }],
];

type Axis = { at: (v: number) => number; by: (v: number) => number };
/** A length L0 becomes L1; the first `a` and the last `b` mm keep their size when there is room for it. */
function axis(L0: number, L1: number, a = 0, b = a): Axis {
  const k = L1 / Math.max(1e-6, L0);
  if (!(a + b) || Math.abs(k - 1) < 0.004 || L1 < (a + b) * 1.2 || L0 <= (a + b) * 1.05) return { at: (v) => v * k, by: () => k };
  const m = (L1 - a - b) / (L0 - a - b);
  return { at: (v) => (v <= a ? v : v >= L0 - b ? L1 - (L0 - v) : a + (v - a) * m), by: (v) => (v > a && v < L0 - b ? m : 1) };
}

export interface Fit {
  /** A point of the model (mm; x and y from the middle, z from the bottom) in the item. */
  x(v: number): number; y(v: number): number; z(v: number): number;
  /** How much the model is stretched there. */
  kx(v: number): number; ky(v: number): number; kz(v: number): number;
}

export function fitDesign(x: Design, w: number, d: number, h: number, flip = false): Fit {
  const keep = KEEP.find(([r]) => r.test(x.id))?.[1] ?? {}, s = flip ? -1 : 1;
  const X = axis(x.w, w, keep.x), Y = axis(x.d, d, keep.y);
  let Z = axis(x.h, h, 0, keep.top);
  if (x.hang) { // the lamp follows the width; the cable takes the rest
    const a = x.h * x.hang[0], b = x.h * x.hang[1], own = a + x.h - b, k = Math.min((w / x.w + d / x.d) / 2, (h * 0.95) / own), m = (h - own * k) / Math.max(1, b - a);
    Z = { at: (v) => (v <= a ? v * k : v >= b ? h - (x.h - v) * k : a * k + (v - a) * m), by: (v) => (v > a && v < b ? m : k) };
  }
  return {
    x: (v) => s * (X.at(v + x.w / 2) - w / 2), y: (v) => Y.at(v + x.d / 2) - d / 2, z: (v) => Z.at(v),
    kx: (v) => s * X.by(v + x.w / 2), ky: (v) => Y.by(v + x.d / 2), kz: (v) => Z.by(v),
  };
}

/** The blocks of a design as the parts of its item (for the plan, sections, elevations and the simplest 3D view). */
export function designParts(x: Design, w: number, d: number, h: number, flip = false): Part[] {
  const f = fitDesign(x, w, d, h, flip), W = x.w / 1000, D = x.d / 1000, H = x.h / 1000;
  const line = (l: number[]): [number, number][] => {
    const o: [number, number][] = [];
    for (let i = 0; i < l.length; i += 2) o.push([Math.round(f.x(l[i] * W) * 10) / 10, Math.round(f.y(l[i + 1] * D) * 10) / 10]);
    return flip ? o.reverse() : o;
  };
  return (x.blocks ?? []).map(([slot, z0, z1, outline, ...holes]) => ({
    t: 'poly' as const, pts: line(outline), z0: f.z(z0 * H), z1: f.z(z1 * H), c: Math.min(3, slot + 1) as PartColor, ...(holes.length ? { holes: holes.map(line) } : {}),
  }));
}

/** Where the light of a lamp is, mm from the item's middle and bottom. */
export function designLight(x: Design, w: number, d: number, h: number, flip = false): [number, number, number] | null {
  if (!x.light) return null;
  const f = fitDesign(x, w, d, h, flip);
  return [f.x(x.light[0] * x.w), f.y(x.light[1] * x.d), f.z(x.light[2] * x.h)];
}
