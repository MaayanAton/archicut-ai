// Version 6.1: light. LED strips hidden in furniture (under the wall units and in the plinth of kitchens, behind
// headboards, screens and mirrors, in shelves), lamps whose light is aimed, and lights for outside. Every light is given
// in its item's own frame: x across, the front at −y, z up. The 3D view, the light in the rooms and the professional
// render use the same lights, so a strip shines from where it is.

import type { FurnItem, FurnOpt, FurnOptValues, ItemLight, LightDef, Part, PartColor, Probe } from './furniture';
import { choice, kitchenLook, kitchenPlan, PLINTH, TOP, turnPoint, UPPER, type KitchenKind } from './kitchen61';

type V3 = [number, number, number];
const UP: V3 = [0, 0, 1], DOWN: V3 = [0, 0, -1];

/** Strength of a metre of LED strip: over a worktop, behind things on a wall, near the floor. */
const TASK = 0.15, BACK = 0.07, FOOT = 0.045;
/** A strip lies this far in front of the bar that is drawn for it. */
export const BAR = 5;

/** A strip of light from a to b. dir: the side it shines to. */
function line(a: V3, b: V3, dir: V3 | undefined, perMetre: number, ex: Partial<ItemLight> = {}): ItemLight {
  const half = [0, 1, 2].map((k) => (b[k] - a[k]) / 2) as V3, l = dir ? Math.hypot(...dir) || 1 : 1;
  return { type: 'strip', at: [0, 1, 2].map((k) => (a[k] + b[k]) / 2) as V3, half, ...(dir ? { dir: dir.map((v) => v / l) as V3 } : {}), power: (perMetre * 2 * Math.hypot(...half)) / 1000, ...ex };
}
const long = (l: ItemLight) => 2 * Math.hypot(...(l.half ?? [0, 0, 0])) > 60;

const box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: PartColor = 1): Part => ({ t: 'box', x0, y0, x1, y1, z0, z1, c });
const bc = (cx: number, cy: number, w: number, d: number, z0: number, z1: number, c: PartColor = 1): Part => box(cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2, z0, z1, c);
const cyl = (cx: number, cy: number, r: number, z0: number, z1: number, c: PartColor = 1): Part => ({ t: 'cyl', cx, cy, r, z0, z1, c });

/** The bars that are seen of an item's strips, as parts (plans leave them out). */
export function barParts(lights: ItemLight[]): Part[] {
  return lights.flatMap((l): Part[] => {
    if (!l.bar || !l.half) return [];
    const c = l.at.map((v, k) => v - (l.dir?.[k] ?? 0) * BAR), e = l.half.map((v) => Math.abs(v) + 4);
    return [{ t: 'box', x0: c[0] - e[0], x1: c[0] + e[0], y0: c[1] - e[1], y1: c[1] + e[1], z0: c[2] - e[2], z1: c[2] + e[2], c: 'lamp', hidePlan: true }];
  });
}

/** What an item is like at a spot, from its parts (see Probe). */
export function probeOf(parts: Part[]): Probe {
  const inside = (p: Part, x: number, y: number): boolean => {
    if (p.t === 'box' || p.t === 'slice') return x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1;
    if (p.t === 'cyl') return Math.hypot(x - p.cx, y - p.cy) <= p.r;
    let c = false;
    for (let i = 0, j = p.pts.length - 1; i < p.pts.length; j = i++) { const [ax, ay] = p.pts[i], [bx, by] = p.pts[j]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) c = !c; }
    return c;
  };
  const zs = (p: Part): [number, number] => (p.t === 'slice' ? [Math.min(p.b0, p.b1), Math.max(p.t0, p.t1)] : [p.z0, p.z1]);
  const at = (x: number, y: number) => parts.filter((p) => inside(p, x, y)).map(zs);
  return {
    top: (x, y) => at(x, y).reduce((m, z) => Math.max(m, z[1]), 0),
    low: (x, y) => at(x, y).reduce((m, z) => Math.min(m, z[0]), Infinity),
    round: (w, h) => { // Nothing in the corners of its front: a disc.
      const y = parts.reduce((s, p) => s + (p.t === 'cyl' ? p.cy : p.t === 'poly' ? p.pts[0][1] : (p.y0 + p.y1) / 2), 0) / Math.max(1, parts.length);
      return [-1, 1].every((s) => { const x = s * w * 0.46, q = at(x, y); return !q.length || Math.max(...q.map((z) => z[1])) - Math.min(...q.map((z) => z[0])) < h * 0.62; });
    },
  };
}

// ---------------------------------------------------------------- strips hidden in furniture

type Fn = NonNullable<LightDef['lights']>;
const led = (label: string, choices: [string, string][], ex: Partial<FurnOpt> = {}): FurnOpt => choice('led', label, 'none', [['none', 'בלי'], ...choices], ex);
const has = (o: FurnOptValues, k: string) => o.led === k || o.led === 'both';

/** Light around a flat thing on a wall: strips behind its edges shine on the wall and away from it. */
function halo(w: number, h: number, y: number, p: Probe | null, floor = false): ItemLight[] {
  if (p?.round(w, h)) {
    const n = 10;
    return Array.from({ length: n }, (_, i) => {
      const at = (k: number): V3 => { const a = (k * 2 * Math.PI) / n; return [Math.cos(a) * (w / 2 + BAR), y, h / 2 + Math.sin(a) * (h / 2 + BAR)]; }, a = at(i), b = at(i + 1), l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      return line(a, b, [((b[2] - a[2]) / l) * 0.8, 0.6, ((a[0] - b[0]) / l) * 0.8], BACK);
    });
  }
  const x = w / 2 + BAR, a = Math.min(50, w / 6), b = Math.min(50, h / 6);
  return [
    line([-w / 2 + a, y, h + BAR], [w / 2 - a, y, h + BAR], [0, 0.6, 0.8], BACK),
    ...(floor ? [] : [line([-w / 2 + a, y, -BAR], [w / 2 - a, y, -BAR], [0, 0.6, -0.8], BACK)]),
    line([-x, y, b], [-x, y, h - b], [-0.8, 0.6, 0], BACK), line([x, y, b], [x, y, h - b], [0.8, 0.6, 0], BACK),
  ].filter(long);
}

/** Light on the floor around an item that stands with its back to a wall. */
const skirt = (w: number, d: number, z: number): ItemLight[] => [
  line([-w / 2 + 40, -d / 2 - 6, z], [w / 2 - 40, -d / 2 - 6, z], [0, -0.5, -0.87], FOOT),
  line([-w / 2 - 6, -d / 2 + 40, z], [-w / 2 - 6, d / 2 - 60, z], [-0.5, 0, -0.87], FOOT), line([w / 2 + 6, -d / 2 + 40, z], [w / 2 + 6, d / 2 - 60, z], [0.5, 0, -0.87], FOOT),
].filter(long);

/** A strip on the rear edge of an item, up along the wall behind it. */
const behind = (w: number, d: number, p: Probe, perMetre: number): ItemLight[] => { const y = d / 2 - 34, z = p.top(0, y); return z > 0 ? [line([-w / 2 + 70, y, z + BAR + 1], [w / 2 - 70, y, z + BAR + 1], [0, 0.3, 0.95], perMetre, { bar: true })].filter(long) : []; };

const kitchen = (kind: KitchenKind): Fn => (w, d, h, o) => {
  const k = kitchenLook(o), out: ItemLight[] = [];
  if (!o.led || o.led === 'none') return out;
  for (const r of kitchenPlan(kind, w, d, h, o).runs) {
    const M = turnPoint(r), back = r.y + r.d;
    const put = (x0: number, x1: number, y: number, z: number, out1: number, up: number, perMetre: number) => {
      const [ax, ay] = M(x0, y), [bx, by] = M(x1, y), [ex, ey] = M(x0, y + 1);
      if (x1 - x0 > 150) out.push(line([ax, ay, z], [bx, by, z], [(ex - ax) * out1, (ey - ay) * out1, up], perMetre, { bar: true }));
    };
    if (has(o, 'top') && r.upper && k.upper !== 'none') {
      const y = back - (k.upper === 'shelves' ? 215 : UPPER.d - 55), hood = r.hob !== null && r.hob - 300 >= r.x0 - 1 && r.hob + 300 <= r.x1 + 1;
      for (const [a, b] of hood ? [[r.x0, r.hob! - 300], [r.hob! + 300, r.x1]] : [[r.x0, r.x1]]) put(a + 25, b - 25, y, UPPER.z0 - BAR - 4, 0, -1, TASK);
    }
    if (has(o, 'foot')) put(r.f0 + 15, r.f1 - 15, r.y + 46, PLINTH - BAR - 4, -0.5, -0.87, FOOT);
    if ((kind === 'island' || kind === 'peninsula') && has(o, 'over')) put(r.x0 + 25, r.x1 - 25, back + 24, h - TOP - BAR - 4, 0, -1, BACK);
  }
  return out;
};

const FEET: [string, string] = ['foot', 'בצוקל, מעל הרצפה'], KITCHEN_LED = led('תאורת לד', [['top', 'מתחת לארונות העליונים'], FEET, ['both', 'בשניהם']]);
const HALO = led('תאורת לד מאחור', [['halo', 'הילת אור על הקיר']], { design: true });
const SHELF_LED = led('תאורת לד', [['in', 'בתוך המדפים']], { design: true }), UNDER_LED = led('תאורת לד', [['under', 'מתחת']]);
const halos: Fn = (w, d, h, o, p) => (o.led === 'halo' ? halo(w, h, d / 2 - Math.min(32, d * 0.7), p()) : []);
const lowBoy: { opt: FurnOpt; lights: Fn } = {
  opt: led('תאורת לד', [['under', 'מתחת, על הרצפה'], ['back', 'מאחור, על הקיר'], ['both', 'בשניהם']], { design: true }),
  lights: (w, d, _h, o, p) => [...(has(o, 'under') ? skirt(w, d, 45) : []), ...(has(o, 'back') ? behind(w, d, p(), BACK) : [])],
};
const bed: { opt: FurnOpt; lights: Fn } = {
  opt: led('תאורת לד', [['back', 'מאחורי ראש המיטה'], ['under', 'סביב המיטה, על הרצפה'], ['both', 'בשניהם']], { design: true }),
  lights: (w, d, _h, o, p) => [...(has(o, 'back') ? behind(w, d, p(), 0.1) : []), ...(has(o, 'under') ? skirt(w, d, 70) : [])],
};
const cupboard: { opt: FurnOpt; lights: Fn } = {
  opt: led('תאורת לד', [['under', 'מתחת לארון']]),
  lights: (w, d, _h, o, p) => { const z = p().low(0, 0); return o.led === 'under' && z > 60 && z < Infinity ? [line([-w / 2 + 40, -d / 2 + 55, z - BAR - 4], [w / 2 - 40, -d / 2 + 55, z - BAR - 4], DOWN, BACK, { bar: true })] : []; },
};
/** Upright strips behind the front corners of a case: every shelf gets its light from the sides. */
const inCase: Fn = (w, d, h, o) => (o.led === 'in' ? [-1, 1].map((s) => line([s * (w / 2 - 36), -d / 2 + 22, 45], [s * (w / 2 - 36), -d / 2 + 22, h - 45], [-s * 0.45, 0.89, 0], BACK, { bar: true, within: w + d / 2 })) : []);
/** A strip under the front edge of every shelf of a bookcase (whose shelves stand as its parts do); one with a design gets its light from the sides. */
const inShelves: Fn = (w, d, h, o, p) => {
  if (o.led !== 'in' || p().design) return inCase(w, d, h, o, p);
  const n = Math.max(2, Math.round(h / 380)), step = (h - 25) / n;
  return Array.from({ length: n }, (_, i) => { const y = -d / 2 + 14, z = step * (i + 1) - BAR - 4; return line([-w / 2 + 40, y, z], [w / 2 - 40, y, z], [0, 0.6, -0.8], BACK * 0.8, { bar: true, within: step }); });
};

/** Furniture that can hold strips: the option that puts them there, and the strips. Without a choice everything stays as it was. */
export const HIDDEN: Record<string, { opt: FurnOpt; lights: Fn }> = {
  'kitchen-straight': { opt: KITCHEN_LED, lights: kitchen('kitchen-straight') }, 'kitchen-l': { opt: KITCHEN_LED, lights: kitchen('kitchen-l') }, 'kitchen-u': { opt: KITCHEN_LED, lights: kitchen('kitchen-u') },
  'kitchen-base': { opt: led('תאורת לד', [FEET]), lights: kitchen('kitchen-base') }, 'kitchen-drawers': { opt: led('תאורת לד', [FEET]), lights: kitchen('kitchen-drawers') },
  'kitchen-upper': {
    opt: led('תאורת לד', [['top', 'מתחת לארונות']]),
    lights: (w, d, _h, o) => (o.led === 'top' ? [line([-w / 2 + 25, o.upper === 'shelves' ? d / 2 - 215 : -d / 2 + 55, -BAR - 4], [w / 2 - 25, o.upper === 'shelves' ? d / 2 - 215 : -d / 2 + 55, -BAR - 4], DOWN, TASK, { bar: true })] : []),
  },
  island: { opt: led('תאורת לד', [FEET, ['over', 'מתחת לשפת המשטח'], ['both', 'בשניהם']]), lights: kitchen('island') }, peninsula: { opt: led('תאורת לד', [FEET, ['over', 'מתחת לשפת המשטח'], ['both', 'בשניהם']]), lights: kitchen('peninsula') },
  'bed-single': bed, 'bed-double': bed, 'bed-queen': bed, 'bed-king': bed,
  headboard: { opt: HALO, lights: (w, d, h, o) => (o.led === 'halo' ? halo(w, h, d / 2 - 30, null, true) : []) },
  tv: { opt: HALO, lights: halos }, mirror: { opt: HALO, lights: halos }, 'mirror-round': { opt: HALO, lights: halos },
  'tv-unit': lowBoy, sideboard: lowBoy,
  'vanity-cabinet': cupboard, 'basin-double': cupboard,
  bookcase: { opt: SHELF_LED, lights: inShelves }, 'vitrine-cab': { opt: SHELF_LED, lights: inCase },
  'wall-shelving': { opt: led('תאורת לד', [['under', 'מתחת לכל מדף']]), lights: (w, d, h, o) => (o.led === 'under' ? Array.from({ length: 5 }, (_, i) => { const z = 200 + ((h - 230) * i) / 4 - BAR - 4; return line([-w / 2 + 40, -d / 2 + 40, z], [w / 2 - 40, -d / 2 + 40, z], DOWN, FOOT, { bar: true, ...(i ? { within: (h - 230) / 4 } : {}) }); }) : []) },
  shelf: { opt: UNDER_LED, lights: (w, _d, _h, o) => (o.led === 'under' ? [line([-w / 2 + 30, 0, -BAR - 4], [w / 2 - 30, 0, -BAR - 4], DOWN, BACK, { bar: true })] : []) },
  'shelf-books': { opt: UNDER_LED, lights: (w, _d, _h, o) => (o.led === 'under' ? [line([-w / 2 + 30, 0, -BAR - 4], [w / 2 - 30, 0, -BAR - 4], DOWN, BACK, { bar: true })] : []) },
};

// ---------------------------------------------------------------- lamps of earlier versions: more choices, the same start

const rad = (deg: unknown) => (Number(deg) * Math.PI) / 180;
/** How wide a spot shines, degrees from its middle. */
const CONES: Record<string, number> = { narrow: 14, medium: 26, wide: 45, full: 60 };
const coneOpt = (def: string, full = false): FurnOpt => choice('cone', 'רוחב האלומה', def, [['narrow', 'צרה'], ['medium', 'בינונית'], ['wide', 'רחבה'], ...(full ? [['full', 'רחבה מאוד'] as [string, string]] : [])]);

export const LAMPS4: Record<string, { opts: FurnOpt[]; lights: Fn; parts?: FurnItem['parts'] }> = {
  'led-strip': {
    opts: [choice('form', 'סוג הפס', 'bare', [['bare', 'פס גלוי'], ['profile', 'פרופיל עם כיסוי חלבי'], ['hidden', 'מוסתר: רואים רק את האור']]),
      choice('dir', 'לאן מאיר', 'all', [['all', 'לכל הכיוונים'], ['down', 'למטה'], ['up', 'למעלה'], ['room', 'אל החדר'], ['wall', 'אל הקיר']])],
    lights: (w, _d, _h, o) => { const dir = ({ down: DOWN, up: UP, room: [0, -1, 0], wall: [0, 1, 0] } as Record<string, V3>)[o.dir as string]; return [line([-w * 0.47, 0, 0], [w * 0.47, 0, 0], dir, 0.35 / 1.88, { inside: true })]; },
    parts: (w, d, h, o = {}) => (o.form === 'hidden' ? [box(-w / 2, -4, w / 2, 4, h - 6, h, 'white')] : o.form === 'profile' ? [box(-w / 2, -d / 2, w / 2, d / 2, h * 0.3, h, 2), box(-w / 2 + 2, -d / 2 + 4, w / 2 - 2, d / 2 - 4, 0, h * 0.3, 'lamp')] : [box(-w / 2, -d / 2, w / 2, d / 2, 0, h, 'lamp')]),
  },
  spots: {
    opts: [{ key: 'n', label: 'מספר הספוטים', kind: 'range', def: 3, min: 1, max: 6, step: 1 }, { key: 'tilt', label: 'הטיה', kind: 'range', def: 0, min: 0, max: 70, step: 5, unit: '°' },
      choice('aim', 'לאן מוטים', 'front', [['front', 'אל החדר'], ['back', 'אל הקיר']], { when: (o) => Number(o.tilt) > 0 }), coneOpt('full', true)],
    lights: (w, _d, _h, o) => { const n = Number(o.n), a = rad(o.tilt), s = o.aim === 'back' ? 1 : -1, dir: V3 = [0, s * Math.sin(a), -Math.cos(a)]; return spotsAt(w, n).map((x) => ({ type: 'spot', at: [x, dir[1] * 65, 95 + dir[2] * 65], dir, cone: CONES[o.cone as string], power: 0.2, inside: true })); },
    parts: (w, _d, h, o = {}) => { const at = spotsAt(w, Number(o.n ?? 3)); return [bc(0, 0, w, 40, h - 40, h), ...at.map((x) => cyl(x, 0, 40, 40, h - 40)), ...at.map((x) => cyl(x, 0, 30, 30, 40, 'lamp'))]; },
  },
  downlight: {
    opts: [{ key: 'tilt', label: 'הטיה', kind: 'range', def: 0, min: 0, max: 40, step: 5, unit: '°' }, coneOpt('full', true)],
    lights: (_w, _d, _h, o) => { const a = rad(o.tilt); return [{ type: 'spot', at: [0, 0, 0], dir: [0, -Math.sin(a), -Math.cos(a)], cone: CONES[o.cone as string], power: 0.4, inside: true }]; },
  },
};
/** Where the heads of a track are. */
export const spotsAt = (w: number, n: number) => (n === 1 ? [0] : Array.from({ length: n }, (_, i) => -w / 2 + (w * (i + 0.5)) / n));

// ---------------------------------------------------------------- new lamps

const I = (kind: string, label: string, sub: string, keywords: string, [w, d, h]: [number, number, number], elev: number, [color, color2]: [string, string], mats: (string | null)[], slots: string[], parts: FurnItem['parts'], light: Omit<LightDef, 'type' | 'z' | 'power'> & { lights: Fn }, ex: Partial<FurnItem> = {}): FurnItem =>
  ({ kind, label, cat: 'lighting', sub, keywords: `${keywords} תאורה מנורה אור`, w, d, h, elev, color, color2, material: 'metal', mats, slots, parts, light: { type: 'point', z: h / 2, power: 0.3, ...light }, v4: true, v6: true, mount: 'floor', rooms: ['any'], ...ex });
const range = (key: string, label: string, def: number, min: number, max: number, step: number, unit?: string): FurnOpt => ({ key, label, kind: 'range', def, min, max, step, ...(unit ? { unit } : {}) });
const HID = 'תאורה נסתרת ולד', OUT = 'תאורת חוץ', BLACK = ['#2f3134', '#f4f1ea'] as [string, string];

/** How far down a string of lights hangs at t (0…1 along it). */
export const sagAt = (t: number, sag: number) => 4 * sag * t * (1 - t);
/** The bulbs of a string of lights: x and how far below its ends. */
export function stringBulbs(w: number, h: number, o: FurnOptValues): { x: number; z: number }[] {
  const n = Math.max(2, Math.floor((w - 200) / Number(o.gap ?? 400)) + 1), sag = (w * Number(o.sag ?? 8)) / 100;
  return Array.from({ length: n }, (_, i) => { const x = n > 1 ? -((n - 1) * Number(o.gap ?? 400)) / 2 + i * Number(o.gap ?? 400) : 0; return { x, z: h - 40 - sagAt(x / w + 0.5, sag) }; });
}
/** The head of a garden spot: its middle, and where it shines. */
export const spikeHead = (h: number, o: FurnOptValues) => { const a = rad(o.tilt ?? 60); return { z: h - 62, dir: [0, -Math.cos(a), Math.sin(a)] as V3 }; };
export const ringRadii = (w: number, n: number) => Array.from({ length: n }, (_, i) => (w / 2) * (1 - 0.27 * i));

export const LIGHTS61: FurnItem[] = [
  // ---- inside
  I('led-cornice', 'קרניז עם תאורה נסתרת', HID, 'קרניז תאורה נסתרת לד עקיפה', [2000, 90, 120], 2350, ['#f7f6f2', '#f4f1ea'], ['paint', null], ['קרניז', 'אור'],
    (w, d, h, o = {}) => { const m = h / 2, up = o.dir !== 'down', dn = o.dir === 'down' || o.dir === 'both', z = o.dir === 'both' ? m : up ? 8 : h - 8, lip = o.dir === 'both' ? m * 0.72 : h * 0.55; return [box(-w / 2, d / 2 - 14, w / 2, d / 2, 0, h), box(-w / 2, -d / 2, w / 2, d / 2 - 14, z - 8, z + 8), ...(up ? [box(-w / 2, -d / 2, w / 2, -d / 2 + 14, z + 8, z + lip)] : []), ...(dn ? [box(-w / 2, -d / 2, w / 2, -d / 2 + 14, z - lip, z - 8)] : [])]; },
    { lights: (w, _d, h, o) => { const both = o.dir === 'both', z = both ? h / 2 : o.dir === 'down' ? h - 8 : 8; return [...(o.dir !== 'down' ? [line([-w / 2 + 20, 4, z + 8 + 13], [w / 2 - 20, 4, z + 8 + 13], UP, 0.13, { bar: true })] : []), ...(both || o.dir === 'down' ? [line([-w / 2 + 20, 4, z - 8 - 13], [w / 2 - 20, 4, z - 8 - 13], DOWN, 0.13, { bar: true })] : [])]; } },
    { mount: 'wall', above: true, material: 'paint', opts: [choice('dir', 'לאן מאיר', 'up', [['up', 'אל התקרה'], ['down', 'אל הקיר, למטה'], ['both', 'לשני הכיוונים']])] }),
  I('panel-lit', 'פאנל קיר מואר מאחור', HID, 'פאנל חיפוי קיר מואר הילה לד', [1200, 60, 2100], 250, ['#a9784a', '#2f3134'], ['fw-oak', 'black-matte'], ['פאנל', 'מאחור'],
    (w, d, h, o = {}) => (o.look === 'slats' ? [box(-w / 2, -d / 2 + 16, w / 2, -d / 2 + 24, 0, h, 2), ...Array.from({ length: Math.round(w / 45) }, (_, i, l = Math.round(w / 45)) => bc(-w / 2 + (w * (i + 0.5)) / l, -d / 2 + 8, (w / l) * 0.62, 16, 0, h))]
      : [box(-w / 2, -d / 2, w / 2, -d / 2 + 22, 0, h), box(-w / 2 + 120, -d / 2 + 22, w / 2 - 120, d / 2, 120, h - 120, 2)]),
    { lights: (w, d, h, o) => { const y = d / 2 - 16, e = 45, all = o.edges !== 'sides', side = o.edges !== 'ends', a = Math.min(60, w / 6), b = Math.min(60, h / 6); return [
      ...(all ? [line([-w / 2 + a, y, h - e], [w / 2 - a, y, h - e], [0, 0.5, 0.87], BACK * 1.5), line([-w / 2 + a, y, e], [w / 2 - a, y, e], [0, 0.5, -0.87], BACK * 1.5)] : []),
      ...(side ? [line([-w / 2 + e, y, b], [-w / 2 + e, y, h - b], [-0.87, 0.5, 0], BACK * 1.5), line([w / 2 - e, y, b], [w / 2 - e, y, h - b], [0.87, 0.5, 0], BACK * 1.5)] : [])].filter(long); } },
    { mount: 'wall', material: 'wood', opts: [choice('look', 'הפאנל', 'flat', [['flat', 'חלק'], ['slats', 'פסים אנכיים']]), choice('edges', 'האור יוצא', 'all', [['all', 'מכל הצדדים'], ['sides', 'מהצדדים'], ['ends', 'מלמעלה ומלמטה']])] }),
  I('linear-pendant', 'מנורת לד קווית תלויה', 'תאורת תקרה', 'מנורה תלויה לד קו פס מעל שולחן אוכל אי משרד', [1400, 60, 1000], 1650, BLACK, ['black-matte', null], ['גוף', 'אור'],
    (w, d, h) => [bc(0, 0, w, d, 12, 72), bc(0, 0, w - 16, d - 16, 6, 12, 'lamp'), ...[-1, 1].flatMap((s) => [cyl(s * w * 0.4, 0, 2, 72, h - 24, 2), cyl(s * w * 0.4, 0, Math.min(d, 56) / 2, h - 24, h)])],
    { lights: (w, _d, _h, o) => [line([-w / 2 + 15, 0, 2], [w / 2 - 15, 0, 2], DOWN, 0.34, { inside: true }), ...(o.up === 'yes' ? [line([-w / 2 + 15, 0, 76], [w / 2 - 15, 0, 76], UP, 0.16, { bar: true })] : [])] },
    { mount: 'ceiling', above: true, rooms: ['dining', 'kitchen', 'office', 'any'], opts: [choice('up', 'מאירה גם את התקרה', 'no', [['no', 'לא'], ['yes', 'כן']])] }),
  I('ring-chandelier', 'נברשת טבעות לד', 'תאורת תקרה', 'נברשת מודרנית טבעות עיגולים לד', [900, 900, 1100], 1600, ['#c9a55a', '#f4f1ea'], ['brass', null], ['טבעות', 'אור'],
    (w, _d, h, o = {}) => { const R = ringRadii(w, Number(o.rings ?? 3)), step = Math.min(230, (h * 0.55) / Math.max(1, R.length)), ring = (r: number, z0: number, z1: number, t: number, c: PartColor): Part => { const c1 = (q: number) => Array.from({ length: 40 }, (_, i): [number, number] => [q * Math.cos((i * Math.PI) / 20), q * Math.sin((i * Math.PI) / 20)]); return { t: 'poly', pts: c1(r), holes: [c1(r - t)], z0, z1, c }; };
      return [...R.flatMap((r, i) => [ring(r, i * step + 10, i * step + 50, 24, 1), ring(r - 3, i * step + 4, i * step + 10, 18, 'lamp')]), cyl(0, 0, 2, R.length * step, h - 40, 2), cyl(0, 0, 90, h - 40, h)]; },
    { lights: (w, _d, h, o) => { const R = ringRadii(w, Number(o.rings ?? 3)), step = Math.min(230, (h * 0.55) / Math.max(1, R.length)), all = R.reduce((a, b) => a + b, 0); return R.map((r, i) => ({ type: 'point' as const, at: [0, 0, i * step + 6] as V3, power: (1.1 * r) / all, inside: true as const })); } },
    { mount: 'ceiling', above: true, rooms: ['living', 'dining', 'hall', 'any'], opts: [range('rings', 'מספר הטבעות', 3, 1, 3, 1)] }),
  I('uplighter', 'מנורת עמידה לתאורה עקיפה', 'תאורה ניידת', 'מנורה עומדת רצפה עקיפה תקרה', [320, 320, 1800], 0, BLACK, ['black-matte', null], ['גוף', 'אור'],
    (w, _d, h) => [cyl(0, 0, w * 0.42, 0, 22), cyl(0, 0, 11, 22, h - 70), cyl(0, 0, w * 0.3, h - 70, h - 40), cyl(0, 0, w / 2, h - 40, h), cyl(0, 0, w / 2 - 14, h - 2, h + 1, 'lamp')],
    { lights: (_w, _d, h) => [{ type: 'spot', at: [0, 0, h + 8], dir: UP, cone: 78, power: 0.75, inside: true }] }, { rooms: ['living', 'bedroom', 'office', 'any'] }),
  I('picture-light', 'מנורה מעל תמונה', 'תאורת קיר', 'מנורת תמונה ציור גלריה', [450, 190, 90], 2050, ['#c9a55a', '#f4f1ea'], ['brass', null], ['גוף', 'אור'],
    (w, d, h) => [bc(0, d / 2 - 8, 120, 16, 0, h), bc(0, d / 2 - 16 - (d - 60) / 2, 14, d - 60, h * 0.55, h * 0.55 + 14), box(-w / 2, -d / 2, w / 2, -d / 2 + 38, h * 0.35, h * 0.35 + 34), box(-w / 2 + 6, -d / 2 + 8, w / 2 - 6, -d / 2 + 34, h * 0.35 - 3, h * 0.35, 'lamp')],
    { lights: (w, d, h) => [line([-w / 2 + 10, -d / 2 + 22, h * 0.35 - 9], [w / 2 - 10, -d / 2 + 22, h * 0.35 - 9], [0, 0.5, -0.87], 0.3)] }, { mount: 'wall', rooms: ['living', 'hall', 'office', 'any'] }),
  // ---- outside
  I('out-bollard', 'עמודון תאורה לשביל', OUT, 'עמודון שביל גינה כניסה חניה', [150, 150, 800], 0, BLACK, ['black-matte', null], ['גוף', 'אור'],
    (w, d, h, o = {}) => (o.form === 'square' ? [bc(0, 0, w, d, 0, h - 130), bc(0, 0, w * 0.86, d * 0.86, h - 130, h - 40, 'lamp'), bc(0, 0, w, d, h - 40, h)] : [cyl(0, 0, w / 2, 0, h - 130), cyl(0, 0, w * 0.43, h - 130, h - 40, 'lamp'), cyl(0, 0, w / 2, h - 40, h)]),
    { lights: (_w, d, h, o) => [o.spread === 'front' ? { type: 'spot', at: [0, -d / 2 - 8, h - 85], dir: [0, -0.5, -0.866], cone: 62, power: 0.3 } : { type: 'spot', at: [0, 0, h - 85], dir: DOWN, cone: 82, power: 0.34, inside: true }] },
    { opts: [choice('form', 'צורה', 'round', [['round', 'עגול'], ['square', 'מרובע']]), choice('spread', 'מאיר', 'all', [['all', 'סביבו'], ['front', 'לצד אחד']])] }),
  I('out-spike', 'ספוט גינה', OUT, 'ספוט גינה יתד עץ צמח הארה', [110, 170, 280], 0, BLACK, ['black-matte', null], ['גוף', 'אור'],
    (w, _d, h, o = {}) => { const { z, dir } = spikeHead(h, o); return [cyl(0, 0, 9, 0, z - 20), cyl(0, 0, w * 0.45, z - 40, z + 40), cyl(0, dir[1] * 45, w * 0.34, z + dir[2] * 45 - 4, z + dir[2] * 45 + 4, 'lamp')]; },
    { lights: (_w, _d, h, o) => { const { z, dir } = spikeHead(h, o); return [{ type: 'spot', at: [0, dir[1] * 78, z + dir[2] * 78], dir, cone: CONES[(o.cone as string) ?? 'medium'], power: 0.3 }]; } },
    { opts: [range('tilt', 'זווית כלפי מעלה', 60, 0, 90, 5, '°'), coneOpt('medium')], note: 'מכוונים את הספוט אל עץ או קיר בעזרת סיבוב הפריט וזווית ההטיה.' }),
  I('out-ground', 'גוף תאורה שקוע בקרקע', OUT, 'שקוע קרקע ריצוף דק הארה מלמטה', [160, 160, 8], 0, ['#c9cdd1', '#f4f1ea'], ['nickel-brushed', null], ['טבעת', 'אור'],
    (w, _d, h) => [cyl(0, 0, w / 2, 0, h), cyl(0, 0, w / 2 - 18, h, h + 1, 'lamp')],
    { lights: (_w, _d, h, o) => { const a = rad(o.tilt ?? 0); return [{ type: 'spot', at: [0, 0, h + 12], dir: [0, -Math.sin(a), Math.cos(a)], cone: CONES[(o.cone as string) ?? 'medium'], power: 0.28 }]; } },
    { opts: [coneOpt('medium'), range('tilt', 'הטיה', 0, 0, 30, 5, '°')] }),
  I('out-updown', 'מנורת קיר מעלה ומטה', OUT, 'מנורת קיר חוץ גינה מרפסת כניסה מעלה מטה', [110, 130, 240], 1800, BLACK, ['black-matte', null], ['גוף', 'אור'],
    (w, d, h, o = {}) => { const r = Math.min(w, d - 30) / 2, y = -d / 2 + r, up = o.dir !== 'down', dn = o.dir !== 'up', body = (z0: number, z1: number, k: number, c: PartColor): Part => (o.form === 'square' ? bc(0, y, 2 * r * k, 2 * r * k, z0, z1, c) : cyl(0, y, r * k, z0, z1, c)); return [bc(0, d / 2 - 6, w * 0.7, 12, h * 0.3, h * 0.7), bc(0, (y + d / 2) / 2, 26, d / 2 - y, h * 0.45, h * 0.55), body(2, h - 2, 1, 1), ...(up ? [body(h - 2, h, 0.84, 'lamp')] : []), ...(dn ? [body(0, 2, 0.84, 'lamp')] : [])]; },
    { lights: (w, d, h, o) => { const y = -d / 2 + Math.min(w, d - 30) / 2, cone = CONES[(o.cone as string) ?? 'medium']; return [...(o.dir !== 'down' ? [{ type: 'spot' as const, at: [0, y, h + 8] as V3, dir: UP, cone, power: 0.2 }] : []), ...(o.dir !== 'up' ? [{ type: 'spot' as const, at: [0, y, -8] as V3, dir: DOWN, cone, power: 0.24 }] : [])]; } },
    { mount: 'wall', opts: [choice('form', 'צורה', 'round', [['round', 'עגולה'], ['square', 'מרובעת']]), choice('dir', 'לאן מאירה', 'both', [['both', 'מעלה ומטה'], ['down', 'מטה'], ['up', 'מעלה']]), coneOpt('medium')] }),
  I('out-lantern', 'פנס קיר', OUT, 'פנס קיר חוץ קלאסי כניסה מרפסת', [200, 240, 380], 1700, BLACK, ['black-matte', null], ['מסגרת', 'אור'],
    (w, d, h) => { const s = w / 2 - 8, y = -d / 2 + w / 2; return [bc(0, d / 2 - 8, w * 0.5, 16, h * 0.45, h * 0.95), bc(0, (y + d / 2) / 2, 18, d / 2 - y, h * 0.9, h * 0.94), bc(0, y, w * 0.8, w * 0.8, 0, 16), ...[-1, 1].flatMap((sx) => [-1, 1].map((sy) => bc(sx * s * 0.8, y + sy * s * 0.8, 12, 12, 16, h * 0.74))), bc(0, y, w, w, h * 0.74, h * 0.79), bc(0, y, w * 0.55, w * 0.55, h * 0.79, h * 0.88), cyl(0, y, 26, h * 0.26, h * 0.5, 'lamp')]; },
    { lights: (w, d, h) => [{ type: 'point', at: [0, -d / 2 + w / 2, h * 0.4], power: 0.32, inside: true }] }, { mount: 'wall' }),
  I('out-string', 'שרשרת אורות', OUT, 'שרשרת אורות נורות תלויות מסיבה פרגולה חצר', [5000, 90, 2600], 0, ['#8a6a48', '#2f3134'], ['fw-teak', null], ['עמודים', 'כבל'],
    (w, _d, h, o = {}) => { const sag = (w * Number(o.sag ?? 8)) / 100, n = 16, out: Part[] = []; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n; out.push({ t: 'slice', x0: -w / 2 + w * a, x1: -w / 2 + w * b, y0: -4, y1: 4, b0: h - 24 - sagAt(a, sag), b1: h - 24 - sagAt(b, sag), t0: h - 16 - sagAt(a, sag), t1: h - 16 - sagAt(b, sag), c: 2 }); }
      return [...(o.posts === 'none' ? [] : [-1, 1].map((s) => bc(s * (w / 2 - 35), 0, 70, 70, 0, h, 1))), ...out, ...stringBulbs(w, h, o).flatMap((b) => [cyl(b.x, 0, 14, b.z - 12, b.z + 14, 2), cyl(b.x, 0, 30, b.z - 72, b.z - 12, 'lamp')])]; },
    { lights: (w, _d, h, o) => { const n = 4, sag = (w * Number(o.sag ?? 8)) / 100, all = stringBulbs(w, h, o).length * 0.05; return Array.from({ length: n }, (_, i): ItemLight => { const p = (t: number): V3 => [-w / 2 + 100 + (w - 200) * t, 0, h - 85 - sagAt(t, sag)], l = line(p(i / n), p((i + 1) / n), undefined, 0, { inside: true }); return { ...l, power: all / n }; }); } },
    { opts: [range('gap', 'מרווח בין הנורות', 400, 200, 800, 50, 'מ״מ'), range('sag', 'צניחה', 8, 2, 20, 1, '%'), choice('posts', 'עמודים', 'two', [['two', 'שני עמודים'], ['none', 'בלי: תלויה בין דברים קיימים']])] }),
  I('out-post', 'עמוד תאורה לגינה', OUT, 'עמוד תאורה פנס גינה חצר שביל', [340, 340, 2500], 0, BLACK, ['black-matte', null], ['עמוד', 'אור'],
    (w, _d, h, o = {}) => [cyl(0, 0, w * 0.3, 0, 30), cyl(0, 0, 34, 30, h - 330), ...(o.head === 'globe' ? [cyl(0, 0, 60, h - 345, h - 320), cyl(0, 0, w * 0.42, h - 320, h - 40, 'lamp')] : o.head === 'lantern' ? [bc(0, 0, w * 0.6, w * 0.6, h - 345, h - 325), cyl(0, 0, 40, h - 300, h - 170, 'lamp'), ...[-1, 1].flatMap((x) => [-1, 1].map((y) => bc(x * w * 0.29, y * w * 0.29, 14, 14, h - 325, h - 90))), bc(0, 0, w, w, h - 90, h - 60), bc(0, 0, w * 0.5, w * 0.5, h - 60, h)] : [cyl(0, 0, 26, h - 330, h - 60), cyl(0, 0, w / 2 - 12, h - 66, h - 60, 'lamp'), cyl(0, 0, w / 2, h - 60, h - 20)])],
    { lights: (_w, _d, h, o) => [o.head === 'globe' || o.head === 'lantern' ? { type: 'point', at: [0, 0, h - (o.head === 'globe' ? 180 : 230)], power: 0.75, inside: true } : { type: 'spot', at: [0, 0, h - 72], dir: DOWN, cone: 76, power: 0.8, inside: true }] },
    { opts: [choice('head', 'ראש', 'disc', [['disc', 'צלחת שטוחה'], ['globe', 'כדור'], ['lantern', 'פנס']])] }),
  I('out-line', 'פס אור בריצוף', OUT, 'פס לד שקוע ריצוף דק שביל קו אור', [2000, 40, 6], 0, ['#c9cdd1', '#f4f1ea'], ['nickel-brushed', null], ['מסגרת', 'אור'],
    (w, d, h) => [box(-w / 2, -d / 2, w / 2, d / 2, 0, h - 1), box(-w / 2 + 4, -d / 2 + 7, w / 2 - 4, d / 2 - 7, h - 1, h, 'lamp')],
    { lights: (w, _d, h) => [line([-w / 2 + 8, 0, h + 5], [w / 2 - 8, 0, h + 5], UP, 0.05)] }),
  I('out-sphere', 'כדור אור לגינה', OUT, 'כדור אור גינה דשא בריכה', [400, 400, 380], 0, ['#f7f5ef', '#f4f1ea'], [null, null], ['כדור', 'אור'],
    (w, _d, h) => Array.from({ length: 7 }, (_, i): Part => { const t = (i + 0.5) / 7; return cyl(0, 0, (w / 2) * Math.sqrt(Math.max(0.05, 1 - (2 * t - 0.92) ** 2)), (h * i) / 7, (h * (i + 1)) / 7, 'lamp'); }),
    { lights: (_w, _d, h) => [{ type: 'point', at: [0, 0, h * 0.55], power: 0.2, inside: true }] }),
  I('out-candle', 'עששית עם נר', OUT, 'עששית נר פנס מרפסת רומנטי', [210, 210, 380], 0, BLACK, ['black-matte', null], ['מסגרת', 'נר'],
    (w, d, h) => { const s = w / 2 - 8; return [bc(0, 0, w, d, 0, 14), ...[-1, 1].flatMap((x) => [-1, 1].map((y) => bc(x * s, y * (d / 2 - 8), 12, 12, 14, h * 0.76))), bc(0, 0, w, d, h * 0.76, h * 0.8), bc(0, 0, w * 0.6, d * 0.6, h * 0.8, h * 0.9), cyl(0, 0, w * 0.17, 14, h * 0.4, 'light'), cyl(0, 0, 9, h * 0.42, h * 0.52, 'lamp')]; },
    { fire: true, temp: '#ffb46b', lights: (_w, _d, h) => [{ type: 'point', at: [0, 0, h * 0.5], power: 0.1, inside: true }] }, { mount: 'surface' }),
  I('step-light', 'תאורת מדרגה שקועה בקיר', OUT, 'תאורת מדרגות שקוע קיר מסדרון חוץ', [220, 14, 75], 250, ['#c9cdd1', '#f4f1ea'], ['nickel-brushed', null], ['מסגרת', 'אור'],
    (w, d, h) => [box(-w / 2, -d / 2 + 4, w / 2, d / 2, 0, h), box(-w / 2 + 12, -d / 2 + 2, w / 2 - 12, -d / 2 + 4, 14, h * 0.62, 'lamp')],
    { lights: (w, d, h) => [line([-w / 2 + 16, -d / 2 - 6, h * 0.4], [w / 2 - 16, -d / 2 - 6, h * 0.4], [0, -0.45, -0.89], 0.3)] }, { mount: 'wall' }),
];

/** Round lamps: the smaller side of their box is their width. */
export const EVEN = ['ring-chandelier', 'uplighter', 'out-ground', 'out-post', 'out-sphere'];
for (const it of LIGHTS61) if (EVEN.includes(it.kind)) {
  const { parts, light } = it, lights = light!.lights!;
  it.parts = (w, d, h, o) => { const s = Math.min(w, d); return parts(s, s, h, o); };
  it.light = { ...light!, lights: (w, d, h, o, p) => { const s = Math.min(w, d); return lights(s, s, h, o, p); } };
}

/** The catalogue item with the strips it can hold, or with the lights of its choices. */
export function withLights(it: FurnItem): FurnItem {
  const a = HIDDEN[it.kind], b = LAMPS4[it.kind];
  if (a) return { ...it, opts: [...(it.opts ?? []), a.opt], light: { type: 'strip', z: 0, power: 0, lights: a.lights, hidden: true } };
  return b ? { ...it, opts: [...(it.opts ?? []), ...b.opts], light: { ...it.light!, lights: b.lights }, ...(b.parts ? { parts: b.parts } : {}) } : it;
}
