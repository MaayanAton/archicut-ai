// 6.1: the plants of the building library: trees, palms, shrubs and hedges of a garden, and what grows in a pot or a
// planter. Their plan symbols and sections are simple crowns; in 3D they grow (render6/models/garden61.ts). Sizes are
// common, editable defaults.

import type { FurnItem, FurnOpt, Part, PartColor } from './furniture';
import type { PlantKind } from '../render6/plants/grow';

export type PotPlant = 'shrubs' | 'areca' | 'ficus' | 'olive' | 'snake' | 'leaves' | 'bamboo' | 'grass' | 'lavender' | 'rosemary' | 'flowers' | 'agave' | 'cactus';
export const POT_PLANTS: Record<PotPlant, string> = {
  shrubs: 'שיחים עגולים גזומים', areca: 'דקל בית (ארקה)', ficus: 'פיקוס', olive: 'עץ זית קטן', snake: 'סנסיווריה', leaves: 'צמח עלים', bamboo: 'במבוק', grass: 'עשב נוי', lavender: 'לבנדר', rosemary: 'רוזמרין', flowers: 'פרחים', agave: 'אגבה', cactus: 'קקטוס',
};
/** The option of an item that holds plants: which ones. */
export const potOption = (def: PotPlant, of: PotPlant[]): FurnOpt => ({ key: 'plant', label: 'צמח', kind: 'choice', def, choices: of.map((v) => ({ v, label: POT_PLANTS[v] })) });
export const IN_A_BOX: PotPlant[] = ['shrubs', 'leaves', 'grass', 'lavender', 'rosemary', 'flowers', 'bamboo', 'snake', 'agave', 'olive'];
export const IN_A_POT: PotPlant[] = ['areca', 'ficus', 'olive', 'snake', 'leaves', 'bamboo', 'shrubs', 'grass', 'lavender', 'flowers', 'agave', 'cactus'];

const cyl = (cx: number, cy: number, r: number, z0: number, z1: number, c: PartColor = 1): Part => ({ t: 'cyl', cx, cy, r, z0, z1, c });
const oval = (rx: number, ry: number, z0: number, z1: number, c: PartColor = 1, n = 24): Part => ({ t: 'poly', pts: Array.from({ length: n }, (_, i) => [rx * Math.cos((i * 2 * Math.PI) / n), ry * Math.sin((i * 2 * Math.PI) / n)] as [number, number]), z0, z1, c });

type Form = 'round' | 'flat' | 'column' | 'cone' | 'bush' | 'low';
/** How wide the crown is at a height (0…1 from its foot to its top). */
const WIDE: Record<Form, (t: number) => number> = {
  round: (t) => Math.sqrt(Math.max(0.08, 1 - (2 * t - 1) ** 2)), flat: (t) => Math.sin(Math.PI * Math.min(1, 0.25 + 0.62 * t)), column: (t) => 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, 0.15 + 0.85 * t)),
  cone: (t) => 1 - 0.9 * t, bush: (t) => Math.sqrt(Math.max(0.1, 1 - (t * 0.96) ** 2)), low: (t) => 1 - 0.35 * t,
};
/** Trunk and crown for the plan and the sections. */
const crown = (form: Form, n: number, trunk?: (h: number, w: number) => [number, number]) => (w: number, d: number, h: number): Part[] => {
  const [th, td] = trunk?.(h, w) ?? [0, 0], out: Part[] = th ? [cyl(0, 0, td / 2, 0, th + (h - th) * 0.3, 2)] : [];
  for (let i = 0; i < n; i++) { const k = WIDE[form]((i + 0.5) / n); out.push(oval((w / 2) * k, (d / 2) * k, th + ((h - th) * i) / n, th + ((h - th) * (i + 1)) / n)); }
  return out;
};
/** Branches in the plan symbol. */
const spokes = (n: number, from = 0.08, to = 0.44) => (w: number, d: number): [number, number, number, number][] => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI + 0.3, x = Math.cos(a), y = Math.sin(a), k = to * (i % 2 ? 0.8 : 1); return [x * w * from, y * d * from, x * w * k, y * d * k]; });

export interface GardenPlant {
  kind: string; label: string; words: string; size: [number, number, number];
  /** Colour of the leaves in the plan (the natural one in 3D), and of the bark. */
  color: string; bark?: string;
  grows: PlantKind; form: Form;
  /** Height and thickness of the trunk. */
  trunk?: (h: number, w: number) => [number, number];
  /** Already in the library of 6.0, with its own symbol. */
  had?: boolean; note?: string;
}
const tree = (th: number, td: number) => (h: number, w: number): [number, number] => [h * th, w * td];

export const GARDEN_PLANTS: GardenPlant[] = [
  { kind: 'tree-olive', label: 'עץ זית', words: '', size: [3500, 3500, 4500], color: '#7d8a5a', bark: '#6e5a44', grows: 'olive', form: 'round', trunk: tree(0.34, 0.085), had: true },
  { kind: 'tree-palm', label: 'עץ דקל', words: '', size: [4000, 4000, 7000], color: '#5d8a3e', bark: '#8a7458', grows: 'date', form: 'flat', trunk: (h) => [h - 900, 330], had: true },
  { kind: 'tree-citrus', label: 'עץ הדר (לימון)', words: '', size: [2200, 2200, 3000], color: '#4f7f38', bark: '#6e5a44', grows: 'citrus', form: 'round', trunk: tree(0.28, 0.075), had: true },
  { kind: 'tree-oak', label: 'עץ אלון', words: 'אלון עץ צל גדול', size: [6000, 6000, 6500], color: '#5f8a45', bark: '#6b5844', grows: 'oak', form: 'round', trunk: tree(0.3, 0.07) },
  { kind: 'tree-ficus', label: 'עץ פיקוס', words: 'פיקוס עץ צל רחב', size: [6000, 6000, 5500], color: '#4b7d3e', bark: '#8b8378', grows: 'ficus', form: 'round', trunk: tree(0.3, 0.085) },
  { kind: 'tree-jacaranda', label: 'עץ סיגלון (פורח)', words: 'סיגלון ג׳קרנדה פורח סגול', size: [5000, 5000, 6000], color: '#9b84c9', bark: '#7c6a58', grows: 'jacaranda', form: 'round', trunk: tree(0.34, 0.06) },
  { kind: 'tree-pine', label: 'עץ אורן', words: 'אורן צנובר מחטני', size: [5000, 5000, 7500], color: '#4f7a43', bark: '#7d5a40', grows: 'pine', form: 'flat', trunk: tree(0.6, 0.07) },
  { kind: 'tree-cypress', label: 'ברוש', words: 'ברוש צר גבוה שדרה מסתור', size: [1200, 1200, 6500], color: '#3f6a3c', bark: '#6b5844', grows: 'cypress', form: 'column', trunk: (h) => [Math.min(300, h * 0.06), 180] },
  { kind: 'tree-shade', label: 'עץ נוי', words: 'עץ צל נוי עגול', size: [4000, 4000, 5000], color: '#5b8f4a', bark: '#6e5a44', grows: 'round', form: 'round', trunk: tree(0.36, 0.055) },
  { kind: 'shrub-ball', label: 'שיח עגול גזום', words: 'כדור שמשית טופיארי גזום', size: [900, 900, 900], color: '#4f7f45', grows: 'clipped', form: 'round' },
  { kind: 'shrub-cone', label: 'שיח גזום בצורת חרוט', words: 'טופיארי חרוט גזום כניסה', size: [800, 800, 1600], color: '#46753f', grows: 'cone', form: 'cone' },
  { kind: 'shrub-free', label: 'שיח', words: 'שיח ירוק גינה', size: [1200, 1200, 1000], color: '#5b8f4a', grows: 'shrub', form: 'bush' },
  { kind: 'shrub-oleander', label: 'שיח הרדוף (פורח)', words: 'הרדוף פורח ורוד גבוה', size: [1800, 1800, 2200], color: '#5b8a48', grows: 'oleander', form: 'bush', note: 'צמח רעיל למאכל.' },
  { kind: 'shrub-bougainvillea', label: 'בוגנוויליה', words: 'בוגנוויליה מטפס פורח ורוד', size: [2200, 2200, 2000], color: '#b3477d', grows: 'bougainvillea', form: 'bush' },
  { kind: 'shrub-lavender', label: 'לבנדר', words: 'לבנדר ריחני סגול תבלין', size: [700, 700, 500], color: '#9a8cc4', grows: 'lavender', form: 'low' },
  { kind: 'shrub-rosemary', label: 'רוזמרין', words: 'רוזמרין תבלין נמוך', size: [1000, 1000, 700], color: '#6f8f62', grows: 'rosemary', form: 'bush' },
  { kind: 'grass-ornamental', label: 'עשב נוי', words: 'עשב נוי דגנים פניסטום', size: [800, 800, 900], color: '#b7b07a', grows: 'grass', form: 'low' },
  { kind: 'flower-group', label: 'פרחי גינה', words: 'פרחים עונתיים ערוגה צבעוני', size: [700, 700, 400], color: '#cf4f7f', grows: 'flowers', form: 'low' },
  { kind: 'agave', label: 'אגבה', words: 'אגבה סוקולנט בשרני חסכוני במים', size: [1000, 1000, 750], color: '#7aa0a0', grows: 'agave', form: 'bush' },
  { kind: 'cactus', label: 'קקטוס', words: 'קקטוס צבר מדבר', size: [600, 600, 1700], color: '#5c8c56', grows: 'cactus', form: 'column' },
  { kind: 'bamboo', label: 'במבוק', words: 'במבוק קנים מסתור', size: [1200, 1200, 3800], color: '#7fa04e', grows: 'bamboo', form: 'column' },
];

/** The new ones as items of the library. */
export const PLANT_ITEMS: FurnItem[] = GARDEN_PLANTS.filter((p) => !p.had).map((p) => ({
  kind: p.kind, label: p.label, cat: 'outdoor', sub: 'צמחייה', keywords: `${p.words} צמח גינה`, w: p.size[0], d: p.size[1], h: p.size[2], elev: 0, color: p.color, color2: p.bark ?? '#6e5a44', material: 'plant',
  slots: p.bark ? ['עלווה', 'גזע'] : ['עלווה'], parts: crown(p.form, p.form === 'low' ? 2 : 5, p.trunk), lines: spokes(p.size[0] > 2500 ? 10 : 6), v4: true, v6: true, mount: 'floor', rooms: ['any'], ...(p.note ? { note: p.note } : {}),
}));
