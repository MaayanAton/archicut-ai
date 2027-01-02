// 6.1: items and their designs: giving an item a design or taking it back, choosing a design that suits a style and a
// size, looking for designs by words, and offering designs for the furniture of a project that was made before 6.1.

import { v2 } from '../geometry/vec';
import { DESIGN_STYLES, DESIGNS, designOf, designPatch, designSize, designsFor, type Design, type SlotFamily } from '../library/designs';
import { matById, matchesQuery, rankByLabel } from '../materials/catalog';
import type { BuildingData, Furniture } from './types';
import { FURN_CATEGORIES, defaultMats, furn } from './furniture';

/** What stands with its back to a wall keeps its back in place when its depth changes; the rest keeps its middle. */
const BACK = /^(sofa|bed-(?!bench)|headboard|wardrobe|dresser|nightstand|tv-unit|sideboard|bookcase|wall-|shelf|desk|work-desk|vanity|bath-cabinet|mirror|sconce|poster|garden-sofa)/;

/** A design that stands on the floor does so also as an item that usually hangs on the wall (a ladder for towels). */
export const standing = (kind: string, x: Design | null | undefined) => !!x && furn(kind).mount === 'wall' && (furn(x.kinds[0]).mount ?? 'floor') === 'floor';

/** The patch that gives an item a design, or its basic shape back (null). A size that was changed by hand stays. */
export function withDesign(f: Furniture, x: Design | null): Partial<Furniture> {
  const it = furn(f.kind), old = designOf(f), was = old ? designSize(old) : it;
  const own = f.w === was.w && f.d === was.d && f.h === was.h, to = x ? designSize(x) : { w: it.w, d: it.d, h: it.h };
  const size = own ? { w: to.w, d: to.d, h: to.h } : { w: f.w, d: f.d, h: f.h };
  const look: Partial<Furniture> = x ? designPatch(x, false)
    : { model: undefined, flip: undefined, color: it.color, color2: it.color2, color3: it.color3, mats: defaultMats(it), fins: undefined };
  const out: Partial<Furniture> = { ...look, ...size };
  if (size.d !== f.d && BACK.test(f.kind)) {
    const r = (f.rot * Math.PI) / 180, k = (f.d - size.d) / 2;
    out.p = v2(f.p.x - Math.sin(r) * k, f.p.y + Math.cos(r) * k);
  }
  // What hangs from the ceiling stays attached to it.
  if (it.mount === 'ceiling' && size.h !== f.h) out.elev = Math.max(0, f.elev + f.h - size.h);
  if (standing(f.kind, x)) out.elev = 0; else if (standing(f.kind, old)) out.elev = it.elev;
  return out;
}

/** The item with its design changed (fields that are no longer needed are removed). */
export function changeDesign(f: Furniture, x: Design | null): Furniture {
  const o = { ...f, ...withDesign(f, x) } as unknown as Record<string, unknown>;
  for (const k of ['model', 'flip', 'mats', 'fins', 'color3']) if (o[k] === undefined) delete o[k];
  return o as unknown as Furniture;
}

/** What the first part of an item is made of now, for comparing with the parts of a design. */
function familyOf(f: Furniture): SlotFamily | null {
  const id = f.mats?.[0] ?? f.material, m = matById(id);
  return /leather/.test(id) ? 'leather' : m?.cat === 'fabric' ? 'fabric' : m?.cat === 'wood' || m?.cat === 'furnwood' ? 'wood' : m?.cat === 'metal' ? 'metal' : m?.cat === 'stone' || m?.cat === 'slab' ? 'stone' : null;
}
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** A design of a kind that suits a style and is close to a size and to the look of an item (without a size: the first ones of the style take turns by `turn`). */
export function designFor(kind: string, o: { style?: string; size?: { w: number; d: number; h: number }; like?: Furniture; turn?: number } = {}): Design | null {
  const all = designsFor(kind);
  if (!all.length) return null;
  const own = all.filter((x) => x.kinds[0] === kind), list = own.length && !o.like ? own : all, has = (l: Design[]) => l.filter((x) => x.styles.includes(o.style!));
  const fit = !o.style ? list : has(list).length ? has(list) : has(all).length ? has(all) : list;
  if (!o.size) return fit[(o.turn ?? 0) % fit.length];
  const { w, d, h } = o.size, off = (x: Design) => { const z = designSize(x); return Math.abs(Math.log(z.w / w)) + Math.abs(Math.log(z.d / d)) + 0.6 * Math.abs(Math.log(z.h / h)); };
  const fam = o.like && familyOf(o.like), c = o.like && rgb(o.like.color);
  const unlike = (x: Design) => { const s = x.slots[0], q = rgb(s.color); return (fam && fam !== s.family ? 0.35 : 0) + (c ? Math.hypot(c[0] - q[0], c[1] - q[1], c[2] - q[2]) / 500 : 0); };
  return [...fit].sort((a, b) => off(a) + unlike(a) - off(b) - unlike(b))[0];
}

// ---------------------------------------------------------------- words

const FAMILY_WORDS: Record<SlotFamily, string> = {
  fabric: 'בד', leather: 'עור', wood: 'עץ', metal: 'מתכת', stone: 'אבן שיש', glass: 'זכוכית', ceramic: 'קרמיקה', plastic: 'פלסטיק', rattan: 'ראטן קש', bedding: 'מצעים', mirror: 'מראה', glow: 'אור', art: 'תמונה', concrete: 'בטון', leaf: 'עלים ירוק',
};
/** Everything a design can be found by: its name, the item's name and words, style and materials. */
export function designWords(x: Design): string {
  const its = x.kinds.slice(0, 2).map(furn);
  return [x.label, ...its.map((i) => `${i.label} ${i.keywords} ${i.sub ?? ''}`), FURN_CATEGORIES.find((c) => c.id === its[0].cat)?.label ?? '',
    ...x.styles.map((s) => DESIGN_STYLES.find((t) => t.id === s)?.label ?? ''), ...new Set(x.slots.map((s) => FAMILY_WORDS[s.family]))].join(' ');
}
let words: Map<string, string> | null = null;
export function searchDesigns(q: string): Design[] {
  if (!q.trim()) return [];
  words ??= new Map(DESIGNS.map((x) => [x.id, designWords(x)]));
  return rankByLabel(DESIGNS.filter((x) => matchesQuery(words!.get(x.id)!, q)), q, (x) => x.label);
}

// ---------------------------------------------------------------- projects made before 6.1

/** Two sizes are alike enough for a design to fill the item without looking stretched. */
const near = (a: number, b: number, k: number) => a / b < k && b / a < k;

/** What the app itself draws in detail since 6.1 (plants that are grown, pictures on walls, garden seats): a design would only be another one, and is not offered. */
const DETAILED = new Set(['plant', 'plant-small', 'plant-large', 'plant-snake', 'wall-art', 'poster', 'garden-sofa', 'garden-armchair', 'garden-table']);

/** Items whose basic shape can be replaced by a design of about the same proportions (kinds, places and sizes stay). */
export function upgradable(d: BuildingData, only?: Set<string>): { f: Furniture; x: Design }[] {
  const out: { f: Furniture; x: Design }[] = [], chosen = new Map<string, Design>();
  for (const f of d.furniture) {
    if (f.model || DETAILED.has(f.kind) || (only && !only.has(f.id)) || f.locked) continue;
    const key = `${f.kind}|${f.w}|${f.d}|${f.h}|${f.color}|${f.mats?.[0] ?? f.material}`, x = chosen.get(key) ?? designFor(f.kind, { size: f, like: f });
    if (!x) continue;
    chosen.set(key, x);
    const z = designSize(x), flat = z.h < 60;
    if (near(f.w, z.w, 1.6) && near(f.d, z.d, 1.7) && (flat || near(f.h, z.h, 1.7))) out.push({ f, x });
  }
  return out;
}

/** Gives designs to these items; each keeps its size and place, and a colour that was chosen by hand goes on to the design. */
export function upgradeItems(d: BuildingData, list: { f: Furniture; x: Design }[]): BuildingData {
  const to = new Map(list.map((u) => [u.f.id, u.x]));
  return { ...d, furniture: d.furniture.map((f) => {
    const x = to.get(f.id);
    if (!x) return f;
    const it = furn(f.kind), soft = x.slots[0]?.family === 'fabric' || x.slots[0]?.family === 'leather', own = f.color.toLowerCase() !== it.color.toLowerCase() && !f.mats?.[0];
    const g = { ...f, ...designPatch(x, false), ...(own && soft ? { color: f.color } : {}) } as unknown as Record<string, unknown>;
    for (const k of ['flip', 'mats', 'fins']) if (g[k] === undefined) delete g[k];
    return g as unknown as Furniture;
  }) };
}
/** A project in which everything that has a design of its size has one: new demos and templates. */
export const inDetail = (d: BuildingData): BuildingData => upgradeItems(d, upgradable(d));
