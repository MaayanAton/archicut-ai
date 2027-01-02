// 6.1: which surface sheet, cut and relief every material of the catalogue is made of. A recipe is plain data in mm: it is
// the key of the picture in the caches and all that a worker needs to compose it.

import type { MatDef } from '../materials/catalog';
import type { Resolved } from '../materials/finish';
import { roofKind, TILE, type RoofKind } from '../materials/roofTile';
import { plankRatio, repeatMM, type TexSpec } from '../materials/texture';
import type { Cut, Dye, Look, Recipe, RGB } from './compose';
import { linear } from './compose';
import { SHEETS, type SheetId } from './sheets';

/** Wood sheet of a material and how strong its grain shows. */
const WOOD: Record<string, [SheetId, number]> = {
  parquet: ['oak', 0.8], laminate: ['oak', 0.7], wood: ['pine', 1], 'wood-cladding': ['teak', 0.7],
  'oak-natural': ['oak', 0.8], 'oak-light': ['oak', 0.65], 'oak-dark': ['smoked', 0.8], 'oak-white': ['oak', 0.5], walnut: ['walnut', 0.9], maple: ['beech', 0.9], teak: ['teak', 0.8], pine: ['pine', 0.75],
  'wood-gray': ['smoked', 0.6], 'wood-black': ['smoked', 0.7], 'wood-honey': ['beech', 1.3], 'wood-red': ['walnut', 0.7], 'wood-rustic': ['pine', 1.15], 'wood-aged': ['smoked', 0.8], 'laminate-oak': ['oak', 0.65], 'deck-wood': ['teak', 0.85],
  'tile-woodlook': ['oak', 0.6], vinyl: ['smoked', 0.45], 'rustic-cladding': ['pine', 1.2], 'wood-ceiling': ['beech', 1.3], 'wood-slats': ['oak', 0.7], 'wp-wood': ['pine', 0.8], 'wp-veneer': ['oak', 0.8],
  'fw-oak-light': ['oak', 0.65], 'fw-oak': ['oak', 0.85], 'fw-oak-dark': ['oak', 0.9], 'fw-walnut': ['walnut', 0.9], 'fw-natural': ['beech', 1.5], 'fw-teak': ['teak', 0.75], 'fw-cherry': ['beech', 1.4], 'fw-ash': ['oak', 0.55], 'fw-maple': ['beech', 0.9], 'fw-gray': ['smoked', 0.6], 'fw-black': ['oak', 0.8],
};
const MARBLE: Record<string, SheetId> = {
  marble: 'carrara', 'marble-white': 'statuario', 'marble-black': 'blackgold', 'tile-marblelook': 'calacatta', 'marble-cladding': 'calacatta', 'wp-marble': 'carrara', 'wp-marble-dark': 'blackgold',
  'sl-carrara': 'carrara', 'sl-carrara-honed': 'carrara', 'sl-statuario': 'calacatta', 'sl-calacatta-gold': 'calacatta', 'sl-gold-fine': 'carrara', 'sl-nero': 'blackgold', 'sl-nero-honed': 'blackgold', 'sl-black-gold': 'blackgold',
  'sl-crema': 'carrara', 'sl-emperador': 'blackgold', 'sl-verde': 'blackgold', 'sl-rosa': 'calacatta', 'sl-quartz-marble': 'calacatta', 'sl-porcelain-marble': 'calacatta',
};
/** Cloth: sheet, strength, relief (mm). */
const CLOTH: Record<string, [SheetId, number, number]> = {
  fabric: ['basket', 0.6, 0.5], linen: ['linen', 0.8, 0.4], velvet: ['velvet', 0.6, 0.12], boucle: ['boucle', 0.6, 1.2], rattan: ['cane', 0.9, 1],
  'cu-linen-natural': ['linen', 0.7, 0.35], 'cu-linen-white': ['linen', 0.5, 0.35], 'cu-cotton': ['cotton', 0.8, 0.15], 'cu-velvet-green': ['velvet', 0.6, 0.12], 'cu-velvet-navy': ['velvet', 0.6, 0.12], 'cu-velvet-bordeaux': ['velvet', 0.6, 0.12], 'cu-velvet-gray': ['velvet', 0.6, 0.12],
  'cu-blackout-gray': ['twill', 0.35, 0.2], 'cu-blackout-beige': ['twill', 0.35, 0.2],
};
const CONCRETE: Record<string, SheetId> = { 'concrete-polished': 'smooth', 'tile-concretelook': 'cement', 'industrial-cladding': 'cast', 'concrete-exposed': 'cast', 'concrete-deco': 'cement', 'sl-porcelain-cement': 'cement', 'sl-concrete': 'cement', 'sl-concrete-dark': 'cement', 'wp-concrete': 'cement', 'wp-formwork': 'cast' };

const same = (v: number): RGB => [v, v, v];
const look = (o: Partial<Look> & { dye: Dye }, s: TexSpec): Look => ({ c1: s.color, c2: s.color2, k: same(1), relief: 0, rough: 0.6, uneven: 0, zoom: 1, ...o });
const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Strength per colour channel that leads from colour 1 to colour 2 at the dark places of a sheet. */
function towards(c1: string, c2: string, sheet: SheetId, k: number): RGB {
  if (c1.toLowerCase() === c2.toLowerCase()) return same(k);
  const I = SHEETS[sheet], a = linear(c1), b = linear(c2), m = 0.2126 * I.mean[0] + 0.7152 * I.mean[1] + 0.0722 * I.mean[2], dark = Math.log(Math.max(0.05, I.lo / m));
  return a.map((v, i) => Math.round(clampN(Math.log(Math.max(0.004, b[i]) / Math.max(0.004, v)) / dark, -1.4, 1.7) * 20) / 20) as RGB;
}
/** Light colours cannot get much lighter: less strength keeps the picture from burning out. */
function calm(color: string, k: number): number { const c = linear(color), m = Math.max(c[0], c[1], c[2]); return m < 0.45 ? k : k * clampN(1.35 - m * 0.95, 0.35, 1); }

/** The whole number of repeats of `rep` that is closest to about `want` mm (a power of two for pictures drawn by code). */
const times = (rep: number, want: number, pow = false) => { const n = Math.max(1, Math.round(want / rep)); return pow ? 2 ** Math.max(0, Math.round(Math.log2(want / rep))) : n; };

/** One picture of a surface without pieces: a whole number of sheets. */
function whole(L: Look, want: number, d: number, seed: number, o: Partial<Recipe> = {}): Recipe {
  const I = SHEETS[L.sheet!], mw = I.mm[0] * L.zoom * (I.mirror?.includes('x') ? 2 : 1), mh = I.mm[1] * L.zoom * (I.mirror?.includes('y') ? 2 : 1), w = mw * 2 ** Math.max(0, Math.round(Math.log2(want / mw))), h = mh * 2 ** Math.max(0, Math.round(Math.log2(want / mh)));
  return { w, h, dx: d, dy: d, cut: { k: 'whole' }, a: L, gap: null, edge: { w: 0, drop: 0, ragged: 0, dark: 0 }, tone: 0, warm: 0, flat: false, tint: null, seed, ...o };
}
/** The colour of the picture is grey of this brightness; the material brings the real colour (see Recipe.tint). */
const GREY = '#c8c8c8', GREY_LIGHT = linear(GREY)[0];
/** Colour of the material over a picture made with `tint`. */
export const tintOf = (hex: string): RGB => linear(hex).map((v) => v / GREY_LIGHT) as RGB;
/** Lets one picture serve every colour, where the look allows it. */
function neutral(r: Recipe): Recipe {
  if (r.a.dye !== 'tint' || r.gap || r.a.from) return r;
  return { ...r, tint: r.a.c1, a: { ...r.a, c1: GREY, c2: GREY } };
}

const GROUND = new Set(['grass', 'soil', 'sand', 'gravel', 'pebbles', 'woodchips', 'groundcover', 'flowerbed', 'asphalt']);
const seedOf = (id: string) => { let h = 7; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973; return h; };

/** The recipe of a finish; null = no picture (lacquer, glass, water, polished metal, the user's own images). */
export function recipeOf(r: Resolved): Recipe | null {
  const { def, spec: s } = r;
  if (r.img || def.cat === 'glass' || def.cat === 'water' || s.pattern === 'glass-deco') return null;
  if (s.pattern === 'plain') return def.cat === 'paint' || def.cat === 'ceiling' ? coat(def, s, r.rough) : null;
  // Polished metal is a mirror without any grain.
  if (s.pattern === 'metal' && r.rough < 0.2) return null;
  const o = build(def, s, r.rough), wall = def.cat === 'wallpaper';
  if (!o) return null;
  if (wall) {
    // Printed paper: the picture of the thing, with hardly any relief.
    const p = 0.22, L = (l: Look): Look => ({ ...l, relief: l.relief * p, rough: r.rough, uneven: 0 });
    return { ...o, a: L(o.a), gap: o.gap ? { ...o.gap, depth: o.gap.depth * p, rough: r.rough, ...(o.gap.look ? { look: L(o.gap.look) } : {}) } : null, edge: { ...o.edge, drop: o.edge.drop * p } };
  }
  return neutral(o);
}

/** Paint laid with a roller, or a plastered wall: one picture for every colour, nearly all of it relief. */
function coat(def: MatDef, s: TexSpec, rough: number): Recipe {
  const p = def.id === 'plaster', L = look({ sheet: p ? 'stucco' : 'roller', dye: 'tint', k: same(p ? 0.18 : 0.05), relief: p ? 0.4 : 0.35, rough, uneven: 0.02, mono: true, zoom: p ? 0.62 : 1 }, s);
  return neutral(whole(L, p ? 700 : 400, p ? 1.1 : 0.9, seedOf(p ? 'plaster' : 'paint')));
}

function build(def: MatDef, s: TexSpec, rough: number): Recipe | null {
  const id = def.id, p = s.pattern, seed = seedOf(id), rep = repeatMM(s), g = Math.max(0, s.groutW), min = Math.min(s.tw, s.th);
  const scale = clampN((s.tw || def.w || 1) / (def.w || s.tw || 1), 0.25, 4);
  const cut = (c: Cut, L: Look, want: number, d: number, e: Partial<Recipe['edge']>, x: Partial<Recipe> = {}, unit = rep, pow = false): Recipe => ({
    w: unit.w * times(unit.w, want, pow), h: unit.h * times(unit.h, want, pow), dx: d, dy: d, cut: c, a: L,
    gap: { w: g, color: s.grout, depth: 1, rough: 0.92 }, edge: { w: 1.5, drop: 0.5, ragged: 0, dark: 0.15, ...e }, tone: 0.02, warm: 0.004, flat: false, tint: null, seed, ...x,
  });
  /** Large pieces need a larger picture to look different from each other; small ones need more pixels per mm. */
  const want = min >= 280 ? 2400 : min >= 140 ? 1800 : min >= 60 ? 1300 : 900, dens = min >= 280 ? 0.45 : min >= 140 ? 0.6 : 0.8;
  switch (p) {
    case 'plank': {
      const [sheet, k] = WOOD[id] ?? ['oak', 0.8], deck = id === 'deck-wood', raw = id === 'rustic-cladding' || id === 'wood-rustic' || id === 'wood-aged', lay = s.layout === 'herringbone' || s.layout === 'chevron' || s.layout === 'basket' || s.layout === 'staggered' ? s.layout : 'straight';
      const L = look({ sheet, dye: 'tint', k: towards(s.color, s.color2, sheet, calm(s.color, k)), relief: raw ? 0.9 : deck ? 0.6 : id === 'tile-woodlook' ? 0.25 : 0.22, rough, uneven: 0.1, stretch: clampN((s.tw * 1.01) / SHEETS[sheet].mm[0], 1, 1.35) }, s);
      const joint = id === 'tile-woodlook' ? g : Math.max(g, 0.8), n = plankRatio(s), long = lay === 'straight' || lay === 'staggered';
      const c = cut({ k: 'planks', tw: s.tw, th: s.th, lay, n }, L, 2400, 0.45, deck ? { w: 5, drop: 2.5, dark: 0.35 } : raw ? { w: 4, drop: 1.6, ragged: 0.8, dark: 0.3 } : { w: 2.2, drop: 0.7, dark: 0.3 },
        { gap: { w: deck ? Math.max(joint, 5) : joint, color: s.grout, depth: deck ? 9 : raw ? 3 : 0.8, rough: 0.9 }, tone: raw ? 0.13 : 0.085, warm: raw ? 0.03 : 0.012 });
      // The grain runs along the plank: more pixels are needed across it.
      return long ? { ...c, dx: 0.42, dy: 0.85 } : { ...c, dx: 0.6, dy: 0.6 };
    }
    case 'tile': case 'acoustic': {
      const clay = id === 'tile-terracotta', out = id === 'paving-concrete', quiet = p === 'acoustic', metro = id === 'tile-metro';
      const L = quiet ? look({ sheet: 'dressed', dye: 'tint', k: same(0.22), relief: 0.5, rough }, s)
        : clay ? look({ sheet: 'sandstone', dye: 'tint', k: same(0.5), relief: 0.5, rough, uneven: 0.05 }, s)
          : out ? look({ sheet: 'cement', dye: 'tint', k: same(1.4), relief: 0.35, rough, uneven: 0.05, mono: true }, s)
            : look({ sheet: metro ? 'roller' : 'cement', dye: 'tint', k: same(calm(s.color, metro ? 1 : 0.45)), relief: metro ? 0.35 : rough < 0.42 ? 0 : 0.03, rough, uneven: metro ? 0 : 0.05, mono: true }, s);
      return cut({ k: 'tiles', tw: s.tw, th: s.th, half: s.layout === 'offset' }, L, want, dens, quiet ? { w: 7, drop: 5, dark: 0.1 } : out ? { w: 5, drop: 2, dark: 0.12 } : clay ? { w: 4, drop: 1.2, ragged: 0.5 } : { w: metro ? 7 : 2, drop: metro ? 2 : 0.6 },
        { gap: { w: quiet ? Math.max(g, 1.5) : g, color: s.grout, depth: quiet ? 5 : out ? 5 : metro ? 2.4 : 1.4, rough: 0.92 }, tone: clay ? 0.09 : out ? 0.05 : quiet ? 0.006 : 0.018, warm: clay ? 0.03 : 0.004 });
    }
    case 'stone': {
      const smooth = id === 'tile-stonelook', L = look({ sheet: smooth ? 'quartzite' : 'dressed', dye: 'tint', k: same(smooth ? 1.6 : 0.42), relief: smooth ? 0.25 : 0.8, rough, uneven: 0.06, cloud: 0 }, s);
      return cut({ k: 'tiles', tw: s.tw, th: s.th, half: s.layout === 'offset' }, L, Math.max(want, 2000), 0.55, smooth ? { w: 2, drop: 0.7 } : { w: 7, drop: 3, ragged: 1.6, dark: 0.2 },
        { gap: { w: Math.max(g, smooth ? 2 : 5), color: s.grout, depth: smooth ? 1.4 : 4, rough: 0.95 }, tone: smooth ? 0.04 : 0.1, warm: smooth ? 0.015 : 0.035 });
    }
    case 'brick': {
      const rustic = id === 'brick-exposed', L = look({ sheet: 'sandstone', dye: 'tint', k: same(rustic ? 0.85 : 0.6), relief: rustic ? 1.8 : 1.1, rough, uneven: 0.05 }, s);
      return cut({ k: 'tiles', tw: s.tw, th: s.th, half: s.layout !== 'grid' }, L, 1500, 0.85, { w: 5, drop: 2.6, ragged: rustic ? 2.2 : 1.1, dark: 0.22 },
        { gap: { w: Math.max(g, 8), color: s.grout, depth: 5.5, rough: 0.96 }, tone: s.color === s.color2 ? 0.17 : 0.24, warm: 0.07 });
    }
    case 'marble': case 'travertine': case 'granite': {
      const L = p === 'marble' ? look({ sheet: MARBLE[id] ?? 'carrara', dye: 'vein', k: same(MARBLE[id] === 'blackgold' ? 1.5 : 1.1), rough }, s) : p === 'granite' ? look({ sheet: 'granite', dye: 'grain', k: same(1), rough, zoom: 0.6 }, s) : look({ sheet: 'travertine', dye: 'tint', k: same(calm(s.color, 0.42)), relief: 0.7, rough, uneven: 0.12 }, s);
      return cut({ k: 'tiles', tw: s.tw, th: s.th, half: s.layout === 'offset' }, L, 2400, 0.5, { w: 1.5, drop: 0.5, dark: 0.1 }, { gap: { w: g, color: s.grout, depth: 0.8, rough: 0.9 }, tone: p === 'travertine' ? 0.06 : 0.02, warm: 0.008 });
    }
    case 'hex': return cut({ k: 'hex', r: s.tw / 2 }, look({ sheet: 'cement', dye: 'tint', k: same(calm(s.color, 0.5)), relief: 0.03, rough, uneven: 0.05, mono: true }, s), 1600, 0.6, { w: 2, drop: 0.7 }, { tone: 0.03, gap: { w: g, color: s.grout, depth: 1.4, rough: 0.92 } });
    case 'mosaic': return cut({ k: 'tiles', tw: s.tw / 10, th: s.th / 10, half: false }, look({ sheet: 'roller', dye: 'tint', k: same(1), c1: mixHex(s.color, s.color2, 0.5), relief: 0.5, rough }, s), 900, 1, { w: 2.2, drop: 0.9, dark: 0.1 }, { gap: { w: Math.max(g, 1.6), color: s.grout, depth: 1.4, rough: 0.92 }, tone: 0.2, warm: 0.04 });
    case 'flagstone': return cut({ k: 'stones', tw: s.tw, th: s.th }, look({ sheet: 'sandstone', dye: 'tint', k: same(0.75), relief: 2.6, rough, uneven: 0.04 }, s), 2400, 0.45, { w: 10, drop: 5, ragged: 4, dark: 0.25 }, { gap: { w: Math.max(g, 10), color: s.grout, depth: 7, rough: 0.96 }, tone: 0.15, warm: 0.05 });
    case 'concrete': {
      if (id === 'corten') return whole(look({ sheet: 'rust', dye: 'tint', k: same(1), relief: 0.35, rough, uneven: 0.08, blend: true, zoom: scale }, s), 1800, 0.5, seed);
      const polished = id === 'concrete-polished';
      return whole(look({ sheet: CONCRETE[id] ?? 'cement', dye: 'tint', k: same(polished ? 2 : id === 'tile-concretelook' ? 1 : 1.5), relief: polished ? 0 : 0.25, rough, uneven: polished ? 0.12 : 0.05, cloud: polished ? 0.07 : 0.05, zoom: scale, mono: true }, s), 1500, 0.5, seed, { flat: polished });
    }
    case 'concrete-deco': return cut({ k: 'tiles', tw: s.tw, th: s.th, half: false }, look({ sheet: CONCRETE[id] ?? 'cast', dye: 'tint', k: same(id === 'concrete-deco' ? 1.3 : 1.6), relief: 0.35, rough, uneven: 0.06, mono: true }, s), 2400, 0.45, { w: 5, drop: 2.2, dark: 0.18 },
      { gap: { w: Math.max(g, 3), color: s.grout, depth: 5, rough: 0.92 }, form: id === 'concrete-deco' ? undefined : 'cast', tone: 0.05, warm: 0.01 });
    case 'terrazzo': {
      const quartz = def.cat === 'counter', L = quartz ? look({ sheet: 'quartz', dye: 'grain', k: same(0.8), rough }, s) : look({ sheet: 'terrazzo', dye: 'chips', rough, zoom: id === 'terrazzo' ? 0.7 : 1 }, s);
      if (g <= 0 || quartz) return whole(L, 900, 0.8, seed, { flat: true });
      return cut({ k: 'tiles', tw: s.tw, th: s.th, half: false }, L, 1600, 0.65, { w: 1.5, drop: 0.4, dark: 0.1 }, { gap: { w: g, color: s.grout, depth: 0.8, rough: 0.9 }, tone: 0.012, warm: 0.003 });
    }
    case 'carpet': return id === 'boucle' ? cloth(def, s, rough) : whole(look({ sheet: 'carpet', dye: 'tint', k: same(0.55), relief: 1, rough, zoom: scale, blend: true, cloud: 0.04 }, s), 1000, 1, seed);
    case 'rubber': return whole(look({ sheet: 'granite', dye: 'grain', k: same(0.55), relief: 0.5, rough, zoom: 0.7 * scale }, s), 600, 1.2, seed);
    case 'leather': return whole(look({ sheet: id === 'leather-light' ? 'nappa' : 'leather', dye: 'tint', k: same(id === 'leather-light' ? 1.6 : 0.55), relief: id === 'leather-light' ? 0.25 : 0.35, rough, uneven: 0.12, zoom: scale }, s), 520, 1.7, seed);
    case 'weave': return cloth(def, s, rough);
    case 'sheer': return whole(look({ sheet: 'cotton', dye: 'tint', k: same(0.5), relief: 0.08, rough, zoom: 0.7 }, s), 250, 1.7, seed, { flat: true });
    case 'slats': {
      const L = look({ sheet: 'oak', dye: 'tint', c2: s.color, k: same(0.7), relief: 0.2, rough, uneven: 0.1 }, s);
      return cut({ k: 'slats', tw: s.tw }, L, 1200, 0.85, { w: 3, drop: 1.6, dark: 0.25 }, { gap: { w: 0, color: s.color2, depth: 14, rough: 0.95 }, tone: 0.07, warm: 0.02, h: 2400, dy: 0.42 }, { w: s.tw, h: 2400 });
    }
    case 'panels': return cut({ k: 'tiles', tw: s.tw, th: s.th, half: false }, look({ sheet: 'roller', dye: 'tint', c2: s.color, k: same(1), relief: 0.12, rough }, s), 1300, 0.8, { w: 3, drop: 1.2, dark: 0.12 }, { gap: { w: 2, color: s.color2, depth: 3, rough: 0.8 }, form: 'panel', tone: 0.004, warm: 0 });
    case 'plaster-deco': {
      // Textured render outdoors: an even grain. Decorative plaster indoors: soft patches of its two colours.
      if (id === 'shlicht') return whole(look({ sheet: 'stucco', dye: 'tint', k: same(0.34), relief: 1, rough, uneven: 0.04, mono: true, cloud: 0.012, zoom: scale }, s), 1000, 1, seed);
      return whole(look({ sheet: 'render', dye: 'tint', k: towards(s.color, s.color2, 'render', 1).map((v) => clampN(v * 0.8, -0.8, 0.8)) as RGB, relief: 0.35, rough, uneven: 0.08, blend: true, mono: true, zoom: scale }, s), 2000, 0.5, seed);
    }
    case 'metal': return whole(look({ sheet: 'brushed', dye: 'tint', k: same(1), rough, uneven: 0.14 }, s), 400, 1.3, seed, { flat: true });
    case 'metal-corrugated': return cut({ k: 'tiles', tw: s.tw, th: s.th, half: false }, look({ sheet: 'smooth', dye: 'tint', k: same(1), rough, uneven: 0.1 }, s), 600, 0.9, { w: 0.1, drop: 0, dark: 0 }, { gap: { w: 0, color: s.color, depth: 0, rough }, form: 'wave', tone: 0, warm: 0 });
    case 'woodgrain': {
      if (id.startsWith('fw-painted')) return whole(look({ sheet: 'oak', dye: 'tint', k: same(0.12), relief: 0.1, rough, uneven: 0.05 }, s), 1000, 0.9, seed);
      const [sheet, k] = WOOD[id] ?? ['oak', 0.85];
      return whole(look({ sheet, dye: 'tint', k: towards(s.color, s.color2, sheet, calm(s.color, k)).map((v) => clampN(v * 0.8, -1.2, 1.2)) as RGB, relief: 0.14, rough, uneven: 0.12, mono: true, zoom: clampN(s.tw / 2400, 0.4, 2) }, { ...s, color: mixHex(s.color, s.color2, 0.22) }), 700, 0.85, seed);
    }
    case 'slab-marble': case 'slab-marble-bold': return whole(look({ sheet: MARBLE[id] ?? (p === 'slab-marble' ? 'carrara' : 'calacatta'), dye: 'vein', k: same(id === 'sl-crema' || id === 'sl-rosa' || id === 'sl-porcelain-marble' ? 1.5 : p === 'slab-marble' ? 1.1 : 0.85), rough, uneven: rough > 0.4 ? 0.05 : 0 }, s), 2600, 0.45, seed, { flat: true });
    case 'slab-granite': return whole(look({ sheet: 'granite', dye: 'grain', k: same(1), rough, zoom: 0.55 }, s), 900, 1.1, seed, { flat: true });
    case 'slab-quartz': return whole(look({ sheet: 'quartz', dye: 'grain', k: same(0.9), rough, zoom: 0.8 }, s), 900, 1.1, seed, { flat: true });
    case 'slab-concrete': return whole(look({ sheet: 'cement', dye: 'tint', k: towards(s.color, s.color2, 'cement', 1.4), rough, uneven: 0.07, cloud: 0.05, mono: true }, s), 1500, 0.65, seed, { flat: true });
    case 'slab-dekton': return whole(look({ sheet: id.includes('stone') ? 'quartzite' : 'smooth', dye: 'tint', k: same(calm(s.color, id.includes('stone') ? 2 : 2.2)), rough, uneven: 0.05, cloud: 0.05, mono: true }, s), 1400, 0.6, seed, { flat: true });
    case 'pavers': {
      // Laid as herringbone, two stones' widths to a length (as in the plan).
      const u = s.tw / 2, L = look({ sheet: 'cement', dye: 'tint', c1: mixHex(s.color, s.color2, 0.5), k: same(1.8), relief: 0.7, rough, uneven: 0.04, mono: true }, s);
      return cut({ k: 'planks', tw: 2 * u, th: u, lay: 'herringbone', n: 2 }, L, 1600, 0.65, { w: 7, drop: 3.4, dark: 0.22 }, { gap: { w: Math.max(g, 4), color: s.grout, depth: 7, rough: 0.97 }, tone: 0.15, warm: 0.035 }, { w: 4 * u, h: 4 * u });
    }
    case 'paving-geo': return cut({ k: 'triangles', tw: s.tw, th: s.th }, look({ sheet: 'cement', dye: 'tint', k: same(1.2), relief: 0.3, rough, uneven: 0.05, mono: true }, s), 2400, 0.45, { w: 4, drop: 1.8, dark: 0.18 }, { gap: { w: Math.max(g, 5), color: s.grout, depth: 5, rough: 0.96 }, tone: 0.05, warm: 0.012 });
    case 'paving-green': case 'stepping': {
      const steps = p === 'stepping', stone = look({ sheet: steps ? 'sandstone' : 'cement', dye: 'tint', k: same(steps ? 0.7 : 1.4), relief: steps ? 1.6 : 0.4, rough, uneven: 0.04 }, s), lawn: Look = { ...ground('grass', s, rough), c1: s.color2, c2: s.color2, from: '#83b25e' };
      return cut(steps ? { k: 'steps', tw: s.tw, th: s.th } : { k: 'islands', tw: s.tw, th: s.th }, stone, 2400, 0.45, { w: 9, drop: 5, ragged: steps ? 5 : 1.5, dark: 0.25 }, { gap: { w: 0, color: s.color2, depth: -6, rough: 0.95, look: lawn }, tone: 0.09, warm: 0.03 });
    }
    case 'roof-marseille': case 'roof-pantile': case 'roof-mission': case 'roof-flat': case 'roof-slate': case 'roof-shingle': case 'roof-seam': {
      const kind = roofKind(p) ?? 'marseille', T = TILE[kind], L = tileLook(kind, s, rough), c = linear(s.color).map((v) => v * 0.35);
      const dark = `#${c.map((v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')).join('')}`;
      if (kind === 'seam') return cut({ k: 'tiles', tw: s.tw, th: 1200, half: false }, L, 1500, 0.9, { w: 0.1, drop: 0, dark: 0 }, { gap: { w: 0, color: dark, depth: 0, rough }, form: kind, tone: 0, warm: 0, dy: 0.4 }, { w: 2 * s.tw, h: 1200 });
      return cut({ k: 'tiles', tw: s.tw, th: s.th, half: T.half }, L, 2400, 0.55, { w: 2, drop: 1.2, dark: 0.12 }, { gap: { w: kind === 'shingle' ? 2 : 1.2, color: dark, depth: 5, rough: 0.95 }, form: kind, tone: T.tone * 0.9, warm: T.warm });
    }
    case 'roof-felt': return cut({ k: 'tiles', tw: s.tw, th: s.th, half: true }, look({ sheet: 'gravel', dye: 'tint', k: same(0.2), relief: 0.12, rough, mono: true, zoom: 0.4, cloud: 0.05 }, s), 3600, 0.4, { w: 14, drop: 3, dark: 0.1 }, { gap: { w: 3, color: mixHex(s.color, '#4a4a48', 0.55), depth: 3, rough: 0.95 }, tone: 0.03, warm: 0.012 });
    case 'glass': case 'glass-deco': case 'plain': case 'water': return null;
  }
  if (GROUND.has(p)) {
    const fine = p === 'gravel' || p === 'asphalt' ? 0.75 : p === 'pebbles' || p === 'woodchips' ? 0.6 : 0.5;
    return whole({ ...ground(p, s, rough), zoom: scale * (p === 'asphalt' ? 0.5 : id === 'grass-synthetic' ? 0.7 : 1) }, p === 'gravel' || p === 'asphalt' ? 1200 : 2000, fine, seed);
  }
  // Decorated tiles and wallpapers: the picture drawn by code, on glazed clay or paper.
  const tile = p === 'tile-deco' || p === 'tile-geo' || p === 'tile-painted', deep = p === 'wp-3d' || p === 'wp-fluted' || p === 'wp-waves' || p === 'wp-pyramids' || p === 'wp-ledger';
  const L = look({ dye: 'print', relief: tile ? 0.05 : deep ? 7 : 0.5, rough }, s);
  if (tile) return cut({ k: 'tiles', tw: s.tw, th: s.th, half: false }, L, 800, 1.1, { w: 2, drop: 0.7, dark: 0 }, { gap: { w: g, color: s.grout, depth: 1.4, rough: 0.92 }, tone: 0, warm: 0 }, rep, true);
  return { w: rep.w * times(rep.w, 500, true), h: rep.h * times(rep.h, 500, true), dx: 1, dy: 1, cut: { k: 'whole' }, a: L, gap: null, edge: { w: 0, drop: 0, ragged: 0, dark: 0 }, tone: 0, warm: 0, flat: false, tint: null, seed };
}

/** What roof tiles are made of. */
function tileLook(kind: RoofKind, s: TexSpec, rough: number): Look {
  switch (kind) {
    case 'flat': return look({ sheet: 'cement', dye: 'tint', k: same(1.3), relief: 0.4, rough, uneven: 0.05, mono: true, zoom: 0.6 }, s);
    case 'slate': return look({ sheet: 'sandstone', dye: 'tint', k: same(0.9), relief: 1.6, rough, uneven: 0.12, mono: true, zoom: 0.6 }, s);
    case 'shingle': return look({ sheet: 'gravel', dye: 'tint', k: same(0.55), relief: 0.25, rough, mono: true, zoom: 0.35 }, s);
    case 'seam': return look({ sheet: 'smooth', dye: 'tint', k: same(0.25), rough, uneven: 0.06, mono: true, zoom: 0.6 }, s);
    default: return look({ sheet: 'sandstone', dye: 'tint', k: same(kind === 'mission' ? 0.9 : 0.6), relief: kind === 'mission' ? 1 : 0.6, rough, uneven: 0.05, zoom: 0.6 }, s);
  }
}
/** The surface of one roof tile, for tiles that are really there in 3D (render6/roof); null for any other finish. */
export function pieceRecipe(r: Resolved): Recipe | null {
  const kind = r.img ? undefined : roofKind(r.def.pattern);
  return kind ? neutral(whole(tileLook(kind, r.spec, r.rough), 900, 0.8, seedOf(r.def.id), { flat: kind === 'seam' })) : null;
}

function cloth(def: MatDef, s: TexSpec, rough: number): Recipe {
  const [sheet, k, relief] = CLOTH[def.id] ?? ['basket', 0.6, 0.5];
  return whole(look({ sheet, dye: 'tint', k: same(k), relief, rough, uneven: 0.03, zoom: clampN(s.tw / (def.w || s.tw), 0.4, 3) }, s), 300, 1.7, seedOf(def.id));
}
function ground(p: string, s: TexSpec, rough: number): Look {
  const G: Record<string, [SheetId, number, number]> = { grass: ['grass', 0.85, 0.5], soil: ['soil', 1, 6], sand: ['sand', 0.6, 0.45], gravel: ['gravel', 0.8, 0.55], pebbles: ['pebbles', 0.75, 0.5], woodchips: ['woodchips', 0.8, 0.6], groundcover: ['leaves', 0.8, 0.45], flowerbed: ['flowers', 1, 0.45], asphalt: ['gravel', 0.3, 0.12] };
  const [sheet, k, relief] = G[p] ?? G.soil;
  const from = p === 'grass' ? '#83b25e' : p === 'groundcover' ? '#5f8f47' : p === 'flowerbed' ? '#6f9a50' : undefined;
  return look({ sheet, dye: p === 'flowerbed' ? 'bloom' : 'tint', k: same(k), relief, rough, uneven: p === 'asphalt' ? 0 : 0.02, blend: true, cloud: p === 'asphalt' ? 0 : 0.06, ...(from ? { from } : {}) }, s);
}
function mixHex(a: string, b: string, t: number): string {
  const f = (h: string) => { const v = /^#?([0-9a-f]{6})$/i.exec(h)?.[1] ?? '999999'; return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)); }, x = f(a), y = f(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
export const recipeKey = (r: Recipe) => JSON.stringify(r, (k, v) => (k === 'tint' ? undefined : typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));

const POT = (v: number) => 2 ** Math.round(Math.log2(v));
/**
 * Picture size in pixels: about `fine` times the density that suits the surface, a power of two each way (so every
 * smaller copy stays whole), and not more than `max` pixels all together.
 */
export function sizeOf(r: Recipe, fine: number, max: number, side = 2048): [number, number] {
  let w = Math.min(side, Math.max(64, POT(r.w * r.dx * fine))), h = Math.min(side, Math.max(64, POT(r.h * r.dy * fine)));
  while (w * h > max) { if (w / (r.w * r.dx) >= h / (r.h * r.dy)) w /= 2; else h /= 2; }
  return [w, h];
}
