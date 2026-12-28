// 6.0: design by style. A style is a set of finishes, colours and furniture choices; applying it to a room (or to
// the whole house) changes only finishes: room floors, the wall sides that look into the room, a room's ceiling
// finish, the materials of the furniture in the room and the colour of its lights. Walls, openings, rooms and every
// position and size stay exactly as they are. Automatic furnishing (furnish6.ts) uses the style's furniture choices.
// Design alternatives keep copies of the finishes and the furniture so that they can be compared and restored.

import type { Vec2 } from '../geometry/vec';
import { pointInPoly } from '../site/poly';
import { matById } from '../materials/catalog';
import type { Layout } from '../materials/catalog';
import type { BuildingData, CeilingDesign, DesignAlt, FloorFinish, Furniture, Room } from './types';
import type { BuildingModel } from './model';
import { richFloor, richWall } from './factories';
import { defaultMats, furn } from './furniture';
import { applySurfaceFinish, wallSurfaces, type SurfRef } from './surfaces';
import { isWet, roomUseOf, type RoomUse } from './roomUse';
import { designOf, type Design, type DesignSlot } from '../library/designs';
import { lookSet } from './looks61';

export interface FloorSpec { mat: string; color?: string; layout?: Layout }
export interface MatColor { mat: string; color?: string }

export interface StyleDef {
  id: string;
  label: string;
  /** One line for the style card. */
  desc: string;
  floor: { main: FloorSpec; wet: FloorSpec; bed: FloorSpec; kitchen?: FloorSpec };
  wall: MatColor;
  /** One wall side of a living room or bedroom (behind the sofa or the bed, or the longest side without openings). */
  accent?: MatColor;
  /** Wall sides of bathrooms and toilets. */
  wet: MatColor;
  ceiling?: { color: string; beams?: { color: string } };
  uph: MatColor;
  bedding: MatColor;
  wood: string;
  metal: string;
  /** Tops of tables (dining, coffee, side tables). */
  top: string;
  worktop: string;
  front: MatColor;
  curtain: { kind: string; mat: string; color?: string; sheer: string };
  rug: string;
  light: 'warm' | 'neutral' | 'cold';
  /** Furniture chosen by automatic furnishing. */
  pick: { sofa: string; armchair: string; coffee: string; dining: string; chair: string; bed: string; lamp: string; rug: string; decor: string[] };
}

const P = (sofa: string, armchair: string, coffee: string, dining: string, chair: string, bed: string, lamp: string, rug: string, decor: string[]) => ({ sofa, armchair, coffee, dining, chair, bed, lamp, rug, decor });

/** The 14 styles asked for in 6.0, in the order of the request. */
export const STYLES6: StyleDef[] = [
  {
    id: 'modern', label: 'מודרני', desc: 'אריחים גדולים, קירות לבנים, עץ אלון ופלדה שחורה',
    floor: { main: { mat: 'porcelain-large', color: '#d8d4cc' }, wet: { mat: 'tile-concretelook' }, bed: { mat: 'oak-light' } },
    wall: { mat: 'paint', color: '#f2f0eb' }, accent: { mat: 'wood-slats', color: '#a67b52' }, wet: { mat: 'porcelain-large', color: '#e8e5df' },
    uph: { mat: 'fabric', color: '#8f9497' }, bedding: { mat: 'linen', color: '#eeebe4' }, wood: 'fw-oak', metal: 'steel-black', top: 'sl-quartz-white', worktop: 'sl-quartz-white',
    front: { mat: 'mdf-matte', color: '#e9e6e0' }, curtain: { kind: 'curtain-wave', mat: 'cu-linen-white', color: '#f1eee8', sheer: 'cu-chiffon-white' }, rug: '#b9b4aa', light: 'neutral',
    pick: P('sofa-3', 'armchair-modern', 'coffee-square', 'dining-table', 'dining-chair', 'bed-queen', 'pendant', 'rug', ['plant-large', 'wall-art']),
  },
  {
    id: 'luxury', label: 'יוקרתי', desc: 'שיש לבן עם עורקי זהב, קטיפה, אגוז ופליז',
    floor: { main: { mat: 'marble-white', color: '#f1eee8' }, wet: { mat: 'marble-white' }, bed: { mat: 'oak-dark', layout: 'herringbone' } },
    wall: { mat: 'paint-satin', color: '#efe9df' }, accent: { mat: 'marble-cladding', color: '#f2efe9' }, wet: { mat: 'marble-cladding' },
    ceiling: { color: '#fbf9f5' },
    uph: { mat: 'velvet', color: '#2f4a5a' }, bedding: { mat: 'linen', color: '#f3efe8' }, wood: 'fw-walnut', metal: 'gold-brushed', top: 'sl-calacatta-gold', worktop: 'sl-calacatta-gold',
    front: { mat: 'lacquer-gloss', color: '#f3f1ec' }, curtain: { kind: 'curtain-double', mat: 'cu-blackout-beige', color: '#cbbfa8', sheer: 'cu-chiffon-ivory' }, rug: '#a89c8c', light: 'warm',
    pick: P('sofa-3', 'armchair-modern', 'coffee-round', 'dining-table', 'dining-chair-uph', 'bed-king', 'chandelier', 'rug', ['sculpture-floor', 'mirror-deco']),
  },
  {
    id: 'minimal', label: 'מינימליסטי', desc: 'בטון מוחלק, לבן נקי, מעט פריטים ובדים בהירים',
    floor: { main: { mat: 'concrete-polished', color: '#cfccc6' }, wet: { mat: 'tile-concretelook', color: '#d6d3cd' }, bed: { mat: 'oak-white' } },
    wall: { mat: 'paint', color: '#f7f6f3' }, wet: { mat: 'porcelain-large', color: '#f0efec' },
    uph: { mat: 'boucle', color: '#ebe6dd' }, bedding: { mat: 'linen', color: '#f7f6f2' }, wood: 'fw-ash', metal: 'nickel-brushed', top: 'sl-quartz-white-matte', worktop: 'sl-quartz-white-matte',
    front: { mat: 'mdf-matte', color: '#f2f1ee' }, curtain: { kind: 'curtain-sheer', mat: 'cu-voile', color: '#f7f6f2', sheer: 'cu-voile' }, rug: '#dedad2', light: 'neutral',
    pick: P('sofa-3', 'armchair-modern', 'coffee-oval', 'dining-round', 'dining-chair', 'bed-queen', 'ceiling-flush', 'rug', ['plant-snake']),
  },
  {
    id: 'med', label: 'ים תיכוני', desc: 'אבן טרוורטין, טיח שליכט לבן, פשתן ועץ טבעי',
    floor: { main: { mat: 'travertine', color: '#e2d6c0' }, wet: { mat: 'tile-painted' }, bed: { mat: 'oak-light' } },
    wall: { mat: 'shlicht', color: '#f6f1e7' }, accent: { mat: 'shlicht', color: '#e7d7bd' }, wet: { mat: 'tile-painted' },
    uph: { mat: 'linen', color: '#e9e1d2' }, bedding: { mat: 'linen', color: '#f4efe6' }, wood: 'fw-natural', metal: 'black-matte', top: 'travertine', worktop: 'sl-porcelain-stone',
    front: { mat: 'fw-painted-cream', color: '#efe6d4' }, curtain: { kind: 'curtain-flow', mat: 'cu-linen-white', color: '#f4f1ea', sheer: 'cu-chiffon-white' }, rug: '#d7c7a6', light: 'warm',
    pick: P('sofa-3', 'armchair-modern', 'coffee-table', 'dining-table', 'dining-chair', 'bed-queen', 'pendant', 'rug', ['plant-large', 'vase']),
  },
  {
    id: 'rustic', label: 'כפרי', desc: 'עץ כפרי, קורות עץ בתקרה, טיח חם ובדי כותנה',
    floor: { main: { mat: 'wood-rustic' }, wet: { mat: 'tile-terracotta' }, bed: { mat: 'wood-rustic' }, kitchen: { mat: 'tile-terracotta' } },
    wall: { mat: 'plaster', color: '#efe6d6' }, accent: { mat: 'stone-cladding' }, wet: { mat: 'tile-cream' },
    ceiling: { color: '#f3ece0', beams: { color: '#6b4a33' } },
    uph: { mat: 'linen', color: '#cdbfa6' }, bedding: { mat: 'linen', color: '#efe8dc' }, wood: 'fw-oak-dark', metal: 'black-matte', top: 'fw-oak', worktop: 'sl-crema',
    front: { mat: 'fw-painted-sage', color: '#9fb39a' }, curtain: { kind: 'curtain-pleat', mat: 'cu-cotton', color: '#e8e1d2', sheer: 'cu-chiffon-ivory' }, rug: '#a8876a', light: 'warm',
    pick: P('sofa-3', 'armchair-classic', 'coffee-table', 'dining-table', 'dining-chair', 'bed-queen', 'pendant', 'rug', ['basket', 'plant-large']),
  },
  {
    id: 'scandi', label: 'סקנדינבי', desc: 'אלון מולבן, לבן ומרווה רכה, צמר ואפור בהיר',
    floor: { main: { mat: 'oak-white' }, wet: { mat: 'tile-hex', color: '#f2f1ed' }, bed: { mat: 'oak-white' } },
    wall: { mat: 'paint', color: '#f5f4f0' }, accent: { mat: 'paint', color: '#c9d3cc' }, wet: { mat: 'tile-metro', color: '#f4f3ef' },
    uph: { mat: 'fabric', color: '#c5c7c4' }, bedding: { mat: 'linen', color: '#f2f0ea' }, wood: 'fw-ash', metal: 'black-matte', top: 'fw-oak-light', worktop: 'sl-quartz-white-matte',
    front: { mat: 'mdf-matte', color: '#f4f3ef' }, curtain: { kind: 'curtain-wave', mat: 'cu-linen-white', color: '#f3f1ec', sheer: 'cu-chiffon-white' }, rug: '#e3ded4', light: 'warm',
    pick: P('sofa-3', 'armchair-modern', 'coffee-oval', 'dining-round', 'dining-chair', 'bed-queen', 'pendant', 'rug', ['plant-snake', 'shelf-books']),
  },
  {
    id: 'industrial', label: 'תעשייתי', desc: 'בטון, לבנים חשופות, עור קוניאק ופלדה שחורה',
    floor: { main: { mat: 'concrete-polished', color: '#9e9b95' }, wet: { mat: 'tile-concretelook', color: '#8e8c88' }, bed: { mat: 'oak-dark' } },
    wall: { mat: 'paint', color: '#d9d6d0' }, accent: { mat: 'brick-exposed' }, wet: { mat: 'tile-metro', color: '#3a3f45' },
    ceiling: { color: '#b9b7b2' },
    uph: { mat: 'leather', color: '#7a4e32' }, bedding: { mat: 'linen', color: '#a7a197' }, wood: 'fw-oak-dark', metal: 'steel-black', top: 'fw-oak-dark', worktop: 'sl-concrete-dark',
    front: { mat: 'fw-black', color: '#2b2b2b' }, curtain: { kind: 'curtain-wave', mat: 'cu-linen-natural', color: '#b9ad97', sheer: 'cu-chiffon-gray' }, rug: '#6f6a63', light: 'warm',
    pick: P('sofa-3', 'armchair', 'coffee-square', 'dining-table', 'dining-chair', 'bed-queen', 'pendant', 'rug', ['wall-shelving', 'plant-large']),
  },
  {
    id: 'classic', label: 'קלאסי', desc: 'פרקט אדרה (הרינגבון), טפט מדליונים, קטיפה ופליז',
    floor: { main: { mat: 'oak-natural', layout: 'herringbone' }, wet: { mat: 'tile-marblelook' }, bed: { mat: 'oak-natural', layout: 'herringbone' } },
    wall: { mat: 'paint-satin', color: '#ece4d6' }, accent: { mat: 'wp-medallion' }, wet: { mat: 'tile-marblelook' },
    ceiling: { color: '#faf7f1' },
    uph: { mat: 'velvet', color: '#8c6f5a' }, bedding: { mat: 'linen', color: '#f3ede2' }, wood: 'fw-cherry', metal: 'brass', top: 'marble-white', worktop: 'sl-carrara',
    front: { mat: 'lacquer', color: '#f1ece2' }, curtain: { kind: 'curtain-tie', mat: 'cu-velvet-bordeaux', color: '#6e2f35', sheer: 'cu-chiffon-ivory' }, rug: '#8b5e4a', light: 'warm',
    pick: P('sofa-3', 'armchair-classic', 'coffee-round', 'dining-table', 'dining-chair-uph', 'bed-king', 'chandelier', 'rug', ['mirror-deco', 'flowers-vase']),
  },
  {
    id: 'boho', label: 'בוהו', desc: 'עץ בגוון דבש, טרקוטה, ראטן, טקסטיל וצמחים',
    floor: { main: { mat: 'wood-honey' }, wet: { mat: 'tile-geo' }, bed: { mat: 'wood-honey' } },
    wall: { mat: 'paint', color: '#efe3d3' }, accent: { mat: 'paint-deco', color: '#c96f5a' }, wet: { mat: 'tile-geo' },
    uph: { mat: 'linen', color: '#d8c3a5' }, bedding: { mat: 'linen', color: '#e8d9c4' }, wood: 'fw-teak', metal: 'brass', top: 'fw-teak', worktop: 'sl-crema',
    front: { mat: 'fw-natural', color: '#d9b98f' }, curtain: { kind: 'curtain-flow', mat: 'cu-chiffon-sand', color: '#e6d9c2', sheer: 'cu-chiffon-sand' }, rug: '#b5654a', light: 'warm',
    pick: P('sofa-3', 'armchair-modern', 'coffee-round', 'dining-round', 'dining-chair', 'bed-queen', 'pendant', 'rug', ['plant-large', 'basket', 'plant-snake']),
  },
  {
    id: 'japandi', label: 'ג׳פנדי (Japandi)', desc: 'אלון בהיר, סרגלי עץ, בוקלה ושחור מט, רגוע ונמוך',
    floor: { main: { mat: 'oak-light' }, wet: { mat: 'tile-stonelook', color: '#cfc8bd' }, bed: { mat: 'oak-light' } },
    wall: { mat: 'shlicht', color: '#ece6dc' }, accent: { mat: 'wood-slats', color: '#c49a68' }, wet: { mat: 'tile-stonelook', color: '#d6cfc4' },
    uph: { mat: 'boucle', color: '#e6dfd3' }, bedding: { mat: 'linen', color: '#ddd5c8' }, wood: 'fw-oak', metal: 'black-matte', top: 'fw-oak', worktop: 'sl-dekton-stone',
    front: { mat: 'fw-oak-light' }, curtain: { kind: 'curtain-sheer', mat: 'cu-chiffon-sand', color: '#ece3d3', sheer: 'cu-chiffon-sand' }, rug: '#cdbfa9', light: 'warm',
    pick: P('sofa-3', 'armchair-modern', 'coffee-oval', 'dining-table', 'dining-chair', 'bed-queen', 'pendant', 'rug', ['plant-snake', 'vase']),
  },
  {
    id: 'natural', label: 'טבעי', desc: 'אלון טבעי, חיפוי אבן, פשתן, טרוורטין וצמחים',
    floor: { main: { mat: 'oak-natural' }, wet: { mat: 'tile-stonelook' }, bed: { mat: 'oak-natural' } },
    wall: { mat: 'plaster', color: '#ece5d8' }, accent: { mat: 'stone-cladding' }, wet: { mat: 'tile-stonelook' },
    uph: { mat: 'linen', color: '#cdbfa8' }, bedding: { mat: 'linen', color: '#e6dfd2' }, wood: 'fw-oak', metal: 'black-matte', top: 'travertine', worktop: 'sl-porcelain-stone',
    front: { mat: 'fw-oak' }, curtain: { kind: 'curtain-wave', mat: 'cu-linen-natural', color: '#d7cbb5', sheer: 'cu-chiffon-sand' }, rug: '#c2b49a', light: 'warm',
    pick: P('sofa-3', 'armchair-modern', 'coffee-table', 'dining-table', 'dining-chair', 'bed-queen', 'pendant', 'rug', ['plant-large', 'plant-snake', 'basket']),
  },
  {
    id: 'warm', label: 'עיצוב חם', desc: 'טיק, טרקוטה, קטיפה חלודה ואגוז, אור חם',
    floor: { main: { mat: 'teak' }, wet: { mat: 'tile-beige' }, bed: { mat: 'teak' } },
    wall: { mat: 'paint', color: '#efe2cf' }, accent: { mat: 'paint-deco', color: '#b5654a' }, wet: { mat: 'tile-beige' },
    uph: { mat: 'velvet', color: '#a8643c' }, bedding: { mat: 'linen', color: '#e9dcc8' }, wood: 'fw-walnut', metal: 'brass', top: 'fw-walnut', worktop: 'sl-crema',
    front: { mat: 'fw-walnut' }, curtain: { kind: 'curtain-wave', mat: 'cu-linen-natural', color: '#d7cbb5', sheer: 'cu-chiffon-sand' }, rug: '#9c5a3c', light: 'warm',
    pick: P('sofa-3', 'armchair-swivel', 'coffee-round', 'dining-table', 'dining-chair-uph', 'bed-queen', 'pendant', 'rug', ['lamp-floor', 'plant-large']),
  },
  {
    id: 'light', label: 'גוונים בהירים', desc: 'טראצו בהיר, לבן, תכלת עדין, שיפון וכרום',
    floor: { main: { mat: 'terrazzo-chips' }, wet: { mat: 'tile-white' }, bed: { mat: 'oak-white' } },
    wall: { mat: 'paint', color: '#fbfaf7' }, accent: { mat: 'paint', color: '#e4ecef' }, wet: { mat: 'tile-white' },
    uph: { mat: 'boucle', color: '#f1ede6' }, bedding: { mat: 'linen', color: '#fbfaf6' }, wood: 'fw-painted-white', metal: 'chrome', top: 'marble-white', worktop: 'sl-quartz-white',
    front: { mat: 'lacquer-gloss', color: '#f8f8f6' }, curtain: { kind: 'curtain-sheer', mat: 'cu-chiffon-white', color: '#fbfaf8', sheer: 'cu-chiffon-white' }, rug: '#eeeae3', light: 'neutral',
    pick: P('sofa-3', 'armchair-modern', 'coffee-round', 'dining-round', 'dining-chair', 'bed-queen', 'pendant', 'rug', ['plant-large', 'vase']),
  },
  {
    id: 'dark', label: 'גוונים כהים', desc: 'אלון כהה, פחם, שיש שחור, קטיפה וזהב מוברש',
    floor: { main: { mat: 'oak-dark' }, wet: { mat: 'tile-black' }, bed: { mat: 'oak-dark' } },
    wall: { mat: 'paint', color: '#4a4f55' }, accent: { mat: 'wp-marble-dark' }, wet: { mat: 'marble-black' },
    ceiling: { color: '#d8d6d2' },
    uph: { mat: 'velvet', color: '#2f3a44' }, bedding: { mat: 'linen', color: '#5f6a74' }, wood: 'fw-black', metal: 'gold-brushed', top: 'sl-nero', worktop: 'sl-nero',
    front: { mat: 'fw-black' }, curtain: { kind: 'curtain-wave', mat: 'cu-velvet-gray', color: '#55585c', sheer: 'cu-chiffon-gray' }, rug: '#3a3f45', light: 'warm',
    pick: P('sofa-3', 'armchair-modern', 'coffee-square', 'dining-table', 'dining-chair-uph', 'bed-king', 'pendant', 'rug', ['sculpture-floor', 'plant-large']),
  },
];

export const styleById = (id: string | undefined): StyleDef | undefined => STYLES6.find((s) => s.id === id);

/** Every catalogue id a style refers to (checked by the tests). */
export function styleMaterialIds(s: StyleDef): string[] {
  return [s.floor.main.mat, s.floor.wet.mat, s.floor.bed.mat, s.floor.kitchen?.mat, s.wall.mat, s.accent?.mat, s.wet.mat, s.uph.mat, s.bedding.mat, s.wood, s.metal, s.top, s.worktop, s.front.mat, s.curtain.mat, s.curtain.sheer].filter((x): x is string => !!x);
}

// ---------------------------------------------------------------- what a style gives each part

export type SlotRole = 'uph' | 'bedding' | 'wood' | 'metal' | 'top' | 'worktop' | 'front' | 'curtain' | 'sheer' | 'keep';

/** Items that are part of the architecture or the garden: a style never changes them. */
const KEEP_CATS = new Set(['arch', 'safe', 'outdoor']);

/** The role of one slot of an item, from the slot's name and its current (or default) material. */
export function slotRole(kind: string, slot: number, matId: string | null): SlotRole {
  const it = furn(kind);
  if (KEEP_CATS.has(it.cat) || kind.startsWith('tap-') || kind === 'faucet') return 'keep';
  const name = it.slots?.[slot] ?? '';
  // 3.0 items have no slot materials: the main slot follows the item's material.
  const id = matId ?? (slot === 0 && !it.mats ? it.material : null);
  if (!id) return 'keep';
  const md = matById(id);
  if (!md) return 'keep';
  const top = /משטח/.test(name);
  switch (md.cat) {
    case 'curtain': return md.opacity < 1 ? 'sheer' : 'curtain';
    case 'fabric': return /מצעים/.test(name) ? 'bedding' : /מראה/.test(name) ? 'keep' : 'uph';
    case 'wood': case 'furnwood': return top && it.cat === 'kitchen' && !/^dining|^bar/.test(kind) ? 'worktop' : top ? 'top' : 'wood';
    case 'metal': return 'metal';
    case 'stone': case 'slab': return top ? (it.cat === 'kitchen' && !/^dining/.test(kind) ? 'worktop' : 'top') : 'keep';
    case 'counter': return top ? (it.cat === 'kitchen' && !/^dining/.test(kind) ? 'worktop' : 'top') : 'front';
    default: return 'keep';
  }
}

function roleMat(s: StyleDef, r: SlotRole): MatColor | null {
  switch (r) {
    case 'uph': return s.uph;
    case 'bedding': return s.bedding;
    case 'wood': return { mat: s.wood };
    case 'metal': return { mat: s.metal };
    case 'top': return { mat: s.top };
    case 'worktop': return { mat: s.worktop };
    case 'front': return s.front;
    case 'curtain': return { mat: s.curtain.mat, color: s.curtain.color };
    case 'sheer': return { mat: s.curtain.sheer };
    default: return null;
  }
}

const colorOf = (mc: MatColor) => mc.color ?? matById(mc.mat)?.color ?? '#cccccc';

// ---- 6.1: items with a detailed design

/** Works in themselves, which a style does not dye. */
const OWN_LOOK = /^(rug|cushions|throw|basket|candles|vase|bowl|books|wall-art|poster|plant|sculpture|wall-clock|frame-table|coat-rack|mirror)/;

/** The colour a style gives to a part of a design (null: the part stays as it was made). */
function slotColor(s: StyleDef, slot: DesignSlot, lamp: boolean): string | null {
  switch (slot.family) {
    case 'fabric': return lamp ? null : colorOf(s.uph);
    case 'leather': return s.uph.mat === 'leather' ? colorOf(s.uph) : null;
    case 'bedding': return colorOf(s.bedding);
    case 'wood': return colorOf({ mat: s.wood });
    case 'metal': return colorOf({ mat: s.metal });
    default: return null;
  }
}
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** Two colours that nobody would call the same. */
const differ = (a: string, b: string) => { const p = rgb(a), q = rgb(b); return Math.hypot((p[0] - q[0]) * 1.4, (p[1] - q[1]) * 2, (p[2] - q[2]) * 1.7) > 60; };

/** A design in a style: the ones of the style's own set as they were made (or dyed, where the set says so); others are dyed where their colour is far from the style's. */
function styleDesign(f: Furniture, x: Design, s: StyleDef): Furniture {
  const it = furn(f.kind), set = [...lookSet(s.id).values()].find((l) => l.x === x);
  if (KEEP_CATS.has(it.cat) || (!set && OWN_LOOK.test(f.kind))) return f;
  const made = !!set && !set.dye, was = [f.color, f.color2, f.color3 ?? f.color2], mats = x.slots.map((_, i) => f.mats?.[i] ?? null);
  const col = x.slots.map((slot, i) => {
    if (made) { mats[i] = null; return slot.color; }
    const to = slotColor(s, slot, it.cat === 'lighting');
    if (!to) return was[i];
    mats[i] = null;
    return differ(slot.color, to) ? to : slot.color;
  });
  const { mats: _m, fins: _f, ...rest } = f, any = mats.some(Boolean);
  return { ...rest, color: col[0], color2: col[1] ?? col[0], color3: col[2] ?? col[1] ?? col[0], ...(any ? { mats, ...(f.fins ? { fins: f.fins.map((v, i) => (mats[i] ? v : null)) } : {}) } : {}) };
}

/** An item in a style: its slot materials and colours (sizes, options and position unchanged). */
export function styleItem(f: Furniture, s: StyleDef, parts: { furniture: boolean; curtains: boolean; lights: boolean }): Furniture {
  const it = furn(f.kind);
  const curtain = /^curtain/.test(f.kind) || f.kind === 'blind-roller';
  let out = f;
  const own = designOf(f);
  if (own) { if (parts.furniture) out = styleDesign(f, own, s); }
  else if (curtain ? parts.curtains : parts.furniture) {
    const n = Math.max(it.slots?.length ?? 2, f.mats?.length ?? 0, 1);
    const cur = f.mats ?? defaultMats(it) ?? [];
    const mats: (string | null)[] = [], cols = [f.color, f.color2, f.color3 ?? f.color2];
    const fins = f.fins ? [...f.fins] : undefined;
    let changed = false;
    for (let i = 0; i < n; i++) {
      const m = cur[i] ?? null;
      const mc = roleMat(s, slotRole(f.kind, i, m));
      if (!mc || (curtain && !parts.curtains)) { mats.push(m); continue; }
      mats.push(mc.mat);
      if (i < 3) cols[i] = colorOf(mc);
      if (fins && i < fins.length) fins[i] = null;
      changed = true;
    }
    if (changed) out = { ...out, mats, color: cols[0], color2: cols[1], ...(n > 2 || f.color3 ? { color3: cols[2] } : {}), ...(fins ? { fins } : {}) };
  }
  if (parts.lights && f.light) out = { ...out, light: { ...f.light, temp: s.light } };
  return out;
}

// ---------------------------------------------------------------- applying a style

export interface StyleParts { floors: boolean; walls: boolean; furniture: boolean; curtains: boolean; lights: boolean }
export const ALL_PARTS: StyleParts = { floors: true, walls: true, furniture: true, curtains: true, lights: true };

/** Direction of the longest edge of a room, degrees (planks are laid along it). */
function longAngle(net: Vec2[]): number {
  let best = 0, ang = 0;
  for (let i = 0; i < net.length; i++) {
    const a = net[i], b = net[(i + 1) % net.length];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L > best) { best = L; ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI; }
  }
  ang = ((ang % 180) + 180) % 180;
  return Math.round(ang * 10) / 10;
}

function floorFor(s: StyleDef, use: RoomUse, net: Vec2[]): FloorFinish {
  const spec = isWet(use) ? s.floor.wet : use === 'kitchen' ? s.floor.kitchen ?? s.floor.main : use === 'bedroom' || use === 'kids' ? s.floor.bed : s.floor.main;
  const md = matById(spec.mat);
  const angle = md && md.pattern === 'plank' ? longAngle(net) : 0;
  const f = richFloor(spec.mat, spec.color, angle);
  return spec.layout ? { ...f, layout: spec.layout } : f;
}

const inRoom = (f: Furniture, room: Room, net: Vec2[]) => f.levelId === room.levelId && pointInPoly(f.p, net);

/** The wall side for an accent finish: behind the bed or the sofa, else the longest side with no openings. */
function accentRef(d: BuildingData, m: BuildingModel, room: Room, net: Vec2[], use: RoomUse): SurfRef | null {
  const cands: { ref: SurfRef; len: number; mid: Vec2 }[] = [];
  for (const w of d.walls.filter((x) => x.levelId === room.levelId && !x.locked)) {
    for (const s of wallSurfaces(m, w)) {
      if (s.room !== room.id || s.len < 1800) continue;
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
      const holes = d.openings.some((o) => o.wallId === w.id && s.parts.some(([a, b]) => o.pos + o.width / 2 > a && o.pos - o.width / 2 < b));
      if (holes) continue;
      const t = (s.parts[0][0] + s.parts[s.parts.length - 1][1]) / 2 / L;
      cands.push({ ref: { wallId: w.id, side: s.side, room: s.room }, len: s.len, mid: { x: w.a.x + (w.b.x - w.a.x) * t, y: w.a.y + (w.b.y - w.a.y) * t } });
    }
  }
  if (!cands.length) return null;
  const anchor = d.furniture.find((f) => inRoom(f, room, net) && (use === 'bedroom' || use === 'kids' ? /^bed-|^bed$/.test(f.kind) : /^sofa/.test(f.kind)));
  if (anchor) {
    const a = (anchor.rot * Math.PI) / 180;
    const back = { x: anchor.p.x - Math.sin(a) * (anchor.d / 2), y: anchor.p.y + Math.cos(a) * (anchor.d / 2) };
    const near = cands.map((c) => ({ c, dd: Math.hypot(c.mid.x - back.x, c.mid.y - back.y) })).sort((x, y) => x.dd - y.dd)[0];
    if (near && near.dd < Math.max(near.c.len / 2 + 600, 1500)) return near.c.ref;
  }
  return cands.sort((x, y) => y.len - x.len)[0].ref;
}

export interface StyleResult { data: BuildingData; rooms: number; surfaces: number; items: number }

/**
 * Applies a style to rooms (ids), as one change. Only finishes and colours change; the rest of the project is the
 * same object. Locked walls and locked items are left alone; so are rooms that are not closed by walls.
 */
export function applyStyle(d: BuildingData, m: BuildingModel, roomIds: string[], styleId: string, parts: StyleParts = ALL_PARTS, uses?: Record<string, RoomUse>): StyleResult {
  const s = styleById(styleId);
  if (!s) return { data: d, rooms: 0, surfaces: 0, items: 0 };
  const nets = new Map(m.levels.flatMap((l) => l.rooms).filter((r) => r.net).map((r) => [r.room.id, r.net!]));
  const rooms = d.rooms.filter((r) => roomIds.includes(r.id) && nets.has(r.id));
  let data = d, surfaces = 0, items = 0;
  const kindOf = (r: Room) => uses?.[r.id] ?? roomUseOf(r.name);

  if (parts.floors || parts.walls) {
    data = { ...data, rooms: data.rooms.map((r) => {
      if (!rooms.some((x) => x.id === r.id) || r.locked) return r;
      const net = nets.get(r.id)!;
      let nr: Room = r;
      if (parts.floors) nr = { ...nr, floor: floorFor(s, kindOf(r), net) };
      if (parts.walls) nr = { ...nr, ceiling: ceilingFor(s, r, net) };
      if (!nr.ceiling) { const { ceiling: _c, ...rest } = nr; nr = rest; }
      return nr;
    }) };
  }

  if (parts.walls) {
    for (const r of rooms) {
      const use = kindOf(r), net = nets.get(r.id)!;
      const refs: SurfRef[] = [];
      for (const w of data.walls.filter((x) => x.levelId === r.levelId && !x.locked)) for (const sf of wallSurfaces(m, w)) if (sf.room === r.id) refs.push({ wallId: w.id, side: sf.side, room: sf.room });
      if (!refs.length) continue;
      const main = isWet(use) ? s.wet : s.wall;
      data = applySurfaceFinish(data, m, refs, richWall(main.mat, main.color));
      surfaces += refs.length;
      if (s.accent && (use === 'living' || use === 'bedroom' || use === 'dining')) {
        const ref = accentRef(data, m, r, net, use);
        if (ref) data = applySurfaceFinish(data, m, [ref], richWall(s.accent.mat, s.accent.color));
      }
    }
  }

  if (parts.furniture || parts.curtains || parts.lights) {
    data = { ...data, furniture: data.furniture.map((f) => {
      if (f.locked || !rooms.some((r) => inRoom(f, r, nets.get(r.id)!))) return f;
      const nf = styleItem(f, s, parts);
      if (nf !== f) items++;
      return nf;
    }) };
  }
  return { data, rooms: rooms.length, surfaces, items };
}

/** The ceiling finish of a style: kept as the room's own design when the user made one (only its colour changes). */
function ceilingFor(s: StyleDef, r: Room, net: Vec2[]): CeilingDesign | undefined {
  const cur = r.ceiling;
  if (cur && !cur.auto) return { ...cur, finish: { ...cur.finish, color: s.ceiling?.color ?? cur.finish.color } };
  if (!s.ceiling) return undefined;
  const long = longAngle(net);
  const span = (() => { const a = ((long + 90) * Math.PI) / 180, q = { x: Math.cos(a), y: Math.sin(a) }; const ps = net.map((p) => p.x * q.x + p.y * q.y); return Math.max(...ps) - Math.min(...ps); })();
  const L = (() => { const a = (long * Math.PI) / 180, q = { x: Math.cos(a), y: Math.sin(a) }; const ps = net.map((p) => p.x * q.x + p.y * q.y); return Math.max(...ps) - Math.min(...ps); })();
  const beams = s.ceiling.beams && span > 1500 ? Math.max(2, Math.min(12, Math.round(L / 1000) - 1)) : 0;
  // Beams run across the short direction of the room.
  return { finish: richWall('paint', s.ceiling.color), drop: 0, beams, beamW: 140, beamH: 180, beamDir: Math.round(((long + 90) % 180) * 10) / 10, beamColor: s.ceiling.beams?.color ?? '#6b4a33', auto: true };
}

// ---------------------------------------------------------------- alternatives

let an = 0;
const aid = () => `alt${Date.now().toString(36)}${(an++).toString(36)}`;

export const MAX_ALTERNATIVES = 12;

/** A copy of the design of the project (finishes, floor zones and furniture) as an alternative. */
export function makeAlternative(d: BuildingData, name: string, style?: string, thumb?: string): DesignAlt {
  return {
    id: aid(), name, created: Date.now(), ...(style ? { style } : {}), ...(thumb ? { thumb } : {}),
    data: structuredClone({ walls: d.walls, rooms: d.rooms, furniture: d.furniture, floorZones: d.floorZones ?? [], openings: d.openings }),
  };
}

/**
 * The project with the design of an alternative: wall finishes, room floors and ceilings, opening colours and glass
 * for the elements that still exist, and the alternative's furniture and floor zones on the levels that still exist.
 * Positions and sizes of walls, rooms and openings stay as they are now.
 */
export function restoreAlternative(d: BuildingData, alt: DesignAlt): BuildingData {
  const a = alt.data;
  const levels = new Set(d.levels.map((l) => l.id));
  const W = new Map(a.walls.map((w) => [w.id, w])), R = new Map(a.rooms.map((r) => [r.id, r])), O = new Map(a.openings.map((o) => [o.id, o]));
  const walls = d.walls.map((w) => { const x = W.get(w.id); if (!x) return w; const nw = { ...w, left: structuredClone(x.left), right: structuredClone(x.right) }; if (x.zones) nw.zones = structuredClone(x.zones); else delete nw.zones; return nw; });
  const rooms = d.rooms.map((r) => { const x = R.get(r.id); if (!x) return r; const nr: Room = { ...r, floor: structuredClone(x.floor) }; if (x.ceiling) nr.ceiling = structuredClone(x.ceiling); else delete nr.ceiling; return nr; });
  const openings = d.openings.map((o) => {
    const x = O.get(o.id);
    if (!x) return o;
    return { ...o, color: x.color, material: x.material, glass: x.glass, leaf: x.leaf, glassType: x.glassType };
  });
  const furniture = structuredClone(a.furniture.filter((f) => levels.has(f.levelId)));
  const floorZones = structuredClone((a.floorZones ?? []).filter((z) => levels.has(z.levelId)));
  return { ...d, walls, rooms, openings, furniture, floorZones };
}

/** How much an alternative differs from the project now (for the list). */
export function alternativeDiff(d: BuildingData, alt: DesignAlt): { rooms: number; walls: number; furniture: number } {
  const a = alt.data;
  const R = new Map(a.rooms.map((r) => [r.id, r])), W = new Map(a.walls.map((w) => [w.id, w]));
  const rooms = d.rooms.filter((r) => R.has(r.id) && JSON.stringify([r.floor, r.ceiling]) !== JSON.stringify([R.get(r.id)!.floor, R.get(r.id)!.ceiling])).length;
  const walls = d.walls.filter((w) => W.has(w.id) && JSON.stringify([w.left, w.right, w.zones]) !== JSON.stringify([W.get(w.id)!.left, W.get(w.id)!.right, W.get(w.id)!.zones])).length;
  const F = new Map(a.furniture.map((f) => [f.id, JSON.stringify(f)]));
  const ids = new Set([...d.furniture.map((f) => f.id), ...a.furniture.map((f) => f.id)]);
  let furniture = 0;
  for (const id of ids) { const now = d.furniture.find((f) => f.id === id); if (!now || F.get(id) !== JSON.stringify(now)) furniture++; }
  return { rooms, walls, furniture };
}
