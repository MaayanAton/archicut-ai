// 6.1: the styles of a garden that the project's own house can have: modern, mediterranean, flowering, saving water, for a
// family. A style says what the ground, the way, the edges and the plants are made from, how the terrace is furnished, and
// which corners (a fire, a pergola, a fountain, a place to play, vegetables…) find their place where there is room.

import type { Edge, Taste, XY, Yard } from './plots';
import { earth, made } from './plots';

export type GardenLook = 'modern' | 'med' | 'flowers' | 'dry' | 'family';
export const GARDEN_LOOKS: readonly GardenLook[] = ['modern', 'med', 'flowers', 'dry', 'family'];

/** A place with a use of its own. Its frame: y = 0 is its front, which looks to the house; x to the right, y away from the house. */
export interface Corner {
  id: string; w: number; d: number;
  /** Where it likes to be: near the house, far from it, or with its back to the edge of the plot. */
  near: 'house' | 'far' | 'edge';
  /** Higher than the eye: it stays out of the middle of a view. */
  tall?: boolean;
  /** Stones in the lawn lead to it. */
  join?: boolean;
  make: (F: Yard) => void;
}
/** Plants along the edges of the plot: high ones behind, low ones before them. */
export interface Border { tall: string[]; low: string[]; soil: string | null; depth: number; share: number; most: number; row?: { kind: string; dia: number; step: number } }
export interface Look extends Taste {
  /** What the whole plot is covered with. */
  ground: [string, string?, string?];
  way: 'plain' | 'slabs' | 'curved';
  /** Stepping stones: their look (0 slabs, 1 natural, 2 round), width and step. */
  stones: [0 | 1 | 2, number, number];
  terraceMake: (F: Yard, w: number, d: number) => void;
  corners: Corner[]; most: number;
  border: Border;
  /** What stands on both sides of the front door: w = half the free width, in a frame that looks out of the house. */
  entry: (F: Yard, half: number) => void;
}

/** Colours of flowers that go together. */
const PETALS = ['#d4507f', '#e9a23b', '#f3eee4', '#8d5fb0', '#c93f4a', '#e58fb1'];
export const petals = (F: Yard) => F.pick(PETALS);
const circle = (x: number, y: number, r: number, n = 20): XY[] => Array.from({ length: n }, (_, i) => [x + r * Math.cos((i / n) * 2 * Math.PI), y + r * Math.sin((i / n) * 2 * Math.PI)]);
/** A bed with a soft outline: an egg that is pushed in on its front. */
const blob = (F: Yard, x: number, y: number, w: number, d: number): XY[] => { const s = F.between(0.75, 0.95); return [[-0.5, 0.05], [-0.34, -0.38], [0, -0.5 + (1 - s)], [0.33, -0.44], [0.5, -0.02], [0.36, 0.42], [0.02, 0.5 * s], [-0.34, 0.45]].map(([a, b]): XY => [x + a * w, y + b * d]); };
const size = (kind: 'dia' | 'w', v: number, h: number, d?: number) => ({ params: { [kind]: Math.round(v), h: Math.round(h), ...(d ? { d } : {}) } });
/** Three or five of a kind, close together. */
function group(F: Yard, kind: string, x: number, y: number, n: number, dia: number, h: number, color?: string) {
  for (let i = 0; i < n; i++) { const a = i * 2.4 + F.rnd() * 0.5, r = i ? dia * (0.5 + 0.42 * Math.sqrt(i)) : 0, k = F.between(0.82, 1.12); F.point(kind, x + r * Math.cos(a), y + r * Math.sin(a) * 0.8, { ...size('dia', dia * k, h * k), ...(color ? { color } : {}) }, Math.floor(F.rnd() * 360)); }
}
/** Bark that a few winters have greyed. */
const CHIPS = earth('woodchips');
const fruit = (F: Yard, x: number, y: number, dia: number) => { F.area('ground-woodchips', circle(x, y, 620), CHIPS); F.point('tree-citrus', x, y, { params: { dia: Math.round(dia), h: Math.round(dia * 1.1), trunkH: Math.round(dia * 0.3), trunkD: Math.round(dia * 0.06) } }, Math.floor(F.rnd() * 360)); };
/** A table with a chair at every place. */
function dining(F: Yard, x: number, y: number, table: string, chair: string, w: number, d: number) {
  F.point(table, x, y, { params: { w, d } });
  const n = Math.max(1, Math.round(w / 800));
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) F.point(chair, x + ((i + 0.5) / n - 0.5) * (w - 100), y + s * (d / 2 + 190), {}, s > 0 ? 0 : 180);
}
/** Lights on a cord over the outer edge of a terrace. */
const festoon = (F: Yard, w: number, d: number) => { F.line('string-lights', [[-w / 2 + 120, 260], [-w / 2 + 120, d - 120], [w / 2 - 120, d - 120], [w / 2 - 120, 260]], { params: { h: 2700 } }); };

const fire: Corner = { id: 'fire', w: 4600, d: 4500, near: 'far', join: true, make: (F) => {
  F.rect('plaza', [-2300, 0, 2300, 4500], made('paving-concrete', '#b9b6ae'));
  F.point('fire-pit', 0, 2050, size('dia', 1050, 360));
  F.point('garden-sofa', 0, 3850); F.point('garden-armchair', -1750, 2100, {}, 90); F.point('garden-armchair', 1750, 2100, {}, -90);
} };
const waterWall: Corner = { id: 'water', w: 4200, d: 2200, near: 'edge', tall: true, make: (F) => {
  F.rect('ground-pebbles', [-2100, 200, 2100, 2200]);
  F.point('fountain-wall', 0, 1500, { params: { w: 2400, d: 900, h: 1700 } });
  for (const s of [-1, 1]) { F.point('shrub-boxwood', s * 1660, 1550, size('dia', 800, 780)); F.point('grass-ornamental', s * 1700, 720, size('dia', 620, 760)); }
} };
const balls: Corner = { id: 'balls', w: 3800, d: 2300, near: 'far', make: (F) => {
  F.area('ground-pebbles', blob(F, 0, 1150, 3700, 2200), {}, true);
  F.point('shrub-boxwood', -800, 1350, size('dia', 1200, 1150)); F.point('shrub-boxwood', 320, 1500, size('dia', 860, 820)); F.point('shrub-boxwood', -60, 720, size('dia', 620, 580));
  group(F, 'grass-ornamental', 1150, 1150, 3, 620, 820); F.point('rock', -1420, 640, size('dia', 620, 380));
} };
const arbour: Corner = { id: 'pergola', w: 4800, d: 4000, near: 'house', tall: true, join: true, make: (F) => {
  F.rect('plaza', [-2200, 150, 2200, 3750], made('paving-stone'));
  F.point('pergola', 0, 1950, { params: { w: 3900, d: 3100, h: 2600, spacing: 330 } }); dining(F, 0, 1950, 'table', 'chair-outdoor', 1700, 850);
  for (const s of [-1, 1]) { F.point('shrub-bougainvillea', s * 2120, 3600, size('dia', 1150, 2150)); F.point('urn', s * 1950, 460, size('dia', 520, 700)); }
} };
const fountain: Corner = { id: 'fountain', w: 4600, d: 4600, near: 'house', join: true, make: (F) => {
  F.area('gravel', circle(0, 2300, 2250, 28), made('gravel', '#d8ccb2'));
  F.point('fountain-tiered', 0, 2300, { params: { dia: 1750, h: 1650 } });
  for (const a of [35, 145, 215, 325]) { const x = Math.cos((a * Math.PI) / 180) * 1720, y = 2300 + Math.sin((a * Math.PI) / 180) * 1720; group(F, 'shrub-lavender', x, y, 3, 480, 430); }
} };
const orchard = (n: 2 | 3): Corner => ({ id: `orchard-${n}`, w: n === 3 ? 8200 : 5400, d: 3000, near: 'edge', tall: true, make: (F) => { for (let i = 0; i < n; i++) fruit(F, (i - (n - 1) / 2) * 2700, 1500 + (i % 2 ? 250 : -150), F.between(2300, 2700)); } });
const shade: Corner = { id: 'tree-seat', w: 5200, d: 5000, near: 'far', tall: true, join: true, make: (F) => {
  F.area('gravel', circle(0, 2500, 1900, 24), made('gravel', '#d8ccb2'));
  F.point('tree-jacaranda', 0, 2500, { params: { dia: 5000, h: 5900, trunkH: 2300, trunkD: 280 } }); F.point('bench-tree', 0, 2500, size('dia', 2300, 450));
  for (const a of [20, 65, 110, 155]) group(F, 'flowers', Math.cos((a * Math.PI) / 180) * 2250, 2500 + Math.sin((a * Math.PI) / 180) * 2150, 2, 560, 380, petals(F));
} };
const island: Corner = { id: 'island', w: 5200, d: 2900, near: 'far', make: (F) => {
  F.area('planting', blob(F, 0, 1450, 5000, 2700), earth('soil'), true);
  F.point('shrub-oleander', -300, 1850, size('dia', 1300, 1500)); F.point('shrub-rosemary', 1200, 1750, size('dia', 850, 700)); F.point('shrub-lavender', -1500, 1700, size('dia', 700, 520));
  for (const [x, y] of [[-1550, 900], [-650, 720], [350, 800], [1250, 850], [1750, 1500]]) group(F, 'flowers', x, y, 3, 520, 370, petals(F));
} };
const swing: Corner = { id: 'swing-bench', w: 3800, d: 2600, near: 'far', join: true, make: (F) => {
  F.area('gravel', circle(0, 1300, 1500, 22), made('gravel', '#d8ccb2')); F.point('swing-bench', 0, 1450);
  for (const s of [-1, 1]) group(F, 'shrub-lavender', s * 1560, 1900, 3, 560, 460);
} };
const bistro: Corner = { id: 'bistro', w: 3400, d: 3400, near: 'house', join: true, make: (F) => {
  F.area('plaza', circle(0, 1700, 1550, 26), made('pavers', '#c3b7a4')); F.point('bistro-set', 0, 1700, {}, 90); F.point('umbrella', 0, 2500, { params: { dia: 2500, h: 2450 }, color: '#efe6d2' });
} };
const rocks = (n: number): Corner => ({ id: `rocks-${n}`, w: 4400, d: 3100, near: n ? 'far' : 'house', make: (F) => {
  F.area('planting', blob(F, 0, 1550, 4200, 2900), made('sand', '#d2bf9a'), true);
  F.point('rock', -700, 1900, size('dia', 1250, 800), 20); F.point('rock', 260, 2150, size('dia', 800, 480), 130); F.point('rock', -1350, 1250, size('dia', 620, 330), 75);
  F.point('agave', 750, 1500, size('dia', 1050, 820)); F.point('agave', -250, 850, size('dia', 760, 600)); F.point('cactus', -1150, 2250, size('dia', 620, 1700)); if (F.chance(0.6)) F.point('cactus', 1350, 2050, size('dia', 480, 1150));
  group(F, 'grass-ornamental', 1350, 1150, 3, 560, 680);
} });
const stream: Corner = { id: 'stream', w: 8400, d: 2400, near: 'edge', make: (F) => {
  F.line('path', [[-4000, 700], [-2300, 1500], [-300, 950], [1700, 1550], [4000, 900]], { params: { width: 850 }, ...made('pebbles', '#8f8d88') }, true);
  for (const [x, y, r] of [[-3300, 500, 620], [-1700, 1950, 820], [-900, 620, 480], [700, 1750, 700], [2500, 850, 560], [3400, 1700, 780]] as const) F.point('rock', x, y, size('dia', r, r * 0.55), Math.floor(F.rnd() * 360));
  for (const x of [-2600, 0, 2900]) group(F, 'grass-ornamental', x, 2050, 2, 600, 760);
} };
const greens: Corner = { id: 'green', w: 5000, d: 3800, near: 'house', make: (F) => { F.rect('ground-synthetic', [-2400, 150, 2400, 3650]); } };
const lounge: Corner = { id: 'lounge', w: 4000, d: 3000, near: 'house', join: true, make: (F) => {
  F.rect('deck', [-1900, 150, 1900, 2850], { params: { h: 120 } }); for (const s of [-1, 1]) F.point('sun-lounger', s * 850, 1600, { elev: 120 }, 0); F.point('umbrella', 0, 2350, { params: { dia: 2400, h: 2450 }, elev: 120, color: '#e9dfc9' });
} };
const hang: Corner = { id: 'hammock', w: 4000, d: 2200, near: 'far', join: true, make: (F) => { F.point('hammock', 0, 1100); group(F, 'grass-ornamental', -1750, 1650, 2, 560, 720); } };
const playground: Corner = { id: 'play', w: 6400, d: 5200, near: 'house', tall: true, join: true, make: (F) => {
  F.rect('ground-woodchips', [-3150, 50, 3150, 5150], CHIPS);
  F.point('swing', -1050, 3950, { params: { w: 3200, d: 1700, h: 2200 } }); F.point('slide', 2450, 2650, { params: { w: 650, d: 3900, h: 1450 } }); F.point('sandbox', -1900, 1350, { params: { w: 2000, d: 2000, h: 300 } }); F.point('spring-rider', 650, 1350, {}, 30);
} };
const toddlers: Corner = { id: 'play-small', w: 4200, d: 3900, near: 'house', join: true, make: (F) => {
  F.rect('ground-woodchips', [-2050, 50, 2050, 3850], CHIPS);
  F.point('sandbox', -900, 1250, { params: { w: 1800, d: 1800, h: 300 } }); F.point('playhouse', 950, 2850, {}, 180); F.point('spring-rider', -900, 3100, {}, 200); F.point('spring-rider', 1150, 950, { color: '#4f8f5b' }, 90);
} };
const vegetables: Corner = { id: 'vegetables', w: 3600, d: 3500, near: 'edge', join: true, make: (F) => { F.rect('gravel', [-1700, 50, 1700, 3450], made('gravel', '#cfc4ad')); for (const y of [800, 2550]) F.point('veg-bed', 0, y, { params: { w: 2500, d: 950, h: 400 } }, 180); F.point('urn', 1480, 1680, size('dia', 420, 560)); } };
const store: Corner = { id: 'shed', w: 3000, d: 2700, near: 'edge', tall: true, make: (F) => { F.rect('gravel', [-900, 0, 900, 700], made('gravel', '#cfc4ad')); F.point('garden-shed', 0, 1600, { params: { w: 2300, d: 1800, h: 2350 } }); } };
const goal: Corner = { id: 'goal', w: 3600, d: 1800, near: 'edge', make: (F) => { F.point('football-goal', 0, 900, { params: { w: 3000, d: 1100, h: 1700 } }); } };

const H = (front: [Edge, number][], frontH: [number, number], side: [Edge, number][], sideH: [number, number]) => ({ front, frontH, side, sideH });
const COMMON = { court: 0, terrace: 1, pergola: 0, pool: 0, cars: 0.7 };

export const LOOKS: Record<GardenLook, Look> = {
  modern: {
    ...COMMON, ...H([['wall', 5], ['bars', 2], ['wood', 2]], [1000, 1400], [['wall', 4], ['hedge', 3]], [1600, 1900]),
    trees: ['tree-olive', 'palm', 'tree-olive'], back: ['tree-olive', 'tree-round', 'palm'], shrubs: [['grass-ornamental', 'shrub-boxwood'], ['shrub-boxwood', 'grass-ornamental', 'grass-ornamental'], ['agave', 'grass-ornamental']],
    soil: 'pebbles', path: [['paving-concrete', '#bdbab2']], drive: [['paving-concrete', '#b2afa8'], ['pavers', '#8f8d88']],
    ground: ['lawn'], way: 'slabs', stones: [0, 1000, 820], corners: [fire, waterWall, balls, lounge, hang], most: 4,
    terraceMake: (F, w, d) => {
      F.rect('deck', [-w / 2, 0, w / 2, d], { params: { h: 110 } });
      F.point('garden-corner', -w / 2 + 1350, d - 1150, { elev: 110 }); if (w > 4600) { F.point('fire-table', w / 2 - 1250, d * 0.56, { elev: 110 }); F.point('planter-box', w / 2 - 480, d - 420, { params: { w: 760, d: 500, h: 600 }, elev: 110 }); }
    },
    border: { tall: ['grass-ornamental', 'grass-ornamental', 'shrub-boxwood'], low: [], soil: 'pebbles', depth: 1000, share: 0.85, most: 36, row: { kind: 'tree-cypress', dia: 1000, step: 1900 } },
    entry: (F, half) => { for (const s of [-1, 1]) F.point('planter-box', s * (half + 380), 420, { params: { w: 560, d: 560, h: 620 } }); },
  },
  med: {
    ...COMMON, ...H([['stone', 9], ['hedge', 1]], [900, 1250], [['stone', 4], ['hedge', 3]], [1400, 1700]),
    trees: ['tree-olive', 'tree-citrus', 'tree-olive'], back: ['tree-olive', 'tree-citrus', 'tree-pine'], shrubs: [['shrub-lavender', 'shrub-rosemary'], ['shrub-rosemary', 'shrub-lavender', 'shrub-lavender'], ['shrub-bougainvillea', 'shrub-lavender', 'shrub-rosemary']],
    soil: 'gravel', path: [['paving-stone'], ['stone-natural', '#cdbf9f']], drive: [['paving-stone'], ['gravel', '#cfc2a6']],
    ground: ['lawn'], way: 'plain', stones: [1, 720, 720], corners: [arbour, fountain, orchard(3), bistro, orchard(2)], most: 4,
    terraceMake: (F, w, d) => { F.rect('plaza', [-w / 2, 0, w / 2, d], made('paving-stone')); dining(F, 0, d * 0.52, 'table', 'chair-outdoor', Math.min(2000, w * 0.42), 850); for (const s of [-1, 1]) F.point('urn', s * (w / 2 - 420), d - 420, size('dia', 560, 760)); },
    border: { tall: ['shrub-rosemary', 'shrub-oleander'], low: ['shrub-lavender'], soil: 'gravel', depth: 1300, share: 0.9, most: 48, row: { kind: 'tree-cypress', dia: 1150, step: 2300 } },
    entry: (F, half) => { for (const s of [-1, 1]) F.point('urn', s * (half + 420), 430, size('dia', 600, 820)); },
  },
  flowers: {
    ...COMMON, ...H([['wood', 4], ['hedge', 3], ['stone', 1]], [850, 1050], [['hedge', 5], ['wood', 2]], [1400, 1700]),
    trees: ['tree-jacaranda', 'tree-citrus', 'tree-round'], back: ['tree-jacaranda', 'tree-round', 'tree-citrus'], shrubs: [['flowers', 'flowers', 'shrub-lavender'], ['shrub-oleander', 'flowers', 'flowers'], ['shrub-lavender', 'flowers', 'shrub-rosemary']],
    soil: 'soil', path: [['pavers', '#c3b7a4'], ['paving-stone'], ['brick', '#b07a5c']], drive: [['pavers', '#b9ad9a'], ['paving-green']],
    ground: ['lawn'], way: 'curved', stones: [1, 700, 700], corners: [island, shade, bistro, { ...island, id: 'island-2', near: 'far' }, swing], most: 5,
    terraceMake: (F, w, d) => { F.rect('plaza', [-w / 2, 0, w / 2, d], made('pavers', '#c3b7a4')); F.point('bistro-set', -w * 0.16, d * 0.52, {}, 90); for (const s of [-1, 1]) F.point('planter-round', s * (w / 2 - 480), d - 480, size('dia', 700, 480)); festoon(F, w, d); },
    border: { tall: ['shrub-oleander', 'shrub-bougainvillea', 'shrub-rosemary', 'shrub'], low: ['flowers', 'flowers', 'shrub-lavender'], soil: 'soil', depth: 1700, share: 0.95, most: 76 },
    entry: (F, half) => { for (const s of [-1, 1]) F.point('planter-round', s * (half + 420), 430, size('dia', 680, 460)); },
  },
  dry: {
    ...COMMON, ...H([['stone', 4], ['wall', 2], ['none', 2]], [600, 900], [['stone', 3], ['wall', 3], ['hedge', 1]], [1400, 1700]),
    trees: ['tree-olive', 'tree-olive', 'tree-citrus'], back: ['tree-olive', 'tree-olive', 'tree-pine'], shrubs: [['agave', 'grass-ornamental', 'shrub-rosemary'], ['shrub-rosemary', 'shrub-lavender', 'agave'], ['cactus', 'agave', 'grass-ornamental']],
    soil: 'sand', path: [['stone-natural', '#cdbf9f'], ['paving-stone']], drive: [['pavers', '#c0b49f'], ['paving-green']],
    ground: ['gravel', 'gravel', '#d3c8b1'], way: 'plain', stones: [1, 760, 740], corners: [rocks(0), lounge, greens, rocks(1), stream, hang], most: 5,
    terraceMake: (F, w, d) => { F.rect('deck', [-w / 2, 0, w / 2, d], { params: { h: 110 } }); for (const s of [0, 1]) F.point('sun-lounger', -w / 2 + 900 + s * 1050, d * 0.52, { elev: 110 }, 180); if (w > 4200) F.point('bistro-set', w / 2 - 1150, d * 0.5, { elev: 110 }); },
    border: { tall: ['shrub-rosemary', 'grass-ornamental', 'agave'], low: ['grass-ornamental', 'shrub-lavender'], soil: null, depth: 1500, share: 0.65, most: 32 },
    entry: (F, half) => { F.point('rock', -half - 620, 560, size('dia', 760, 480)); F.point('agave', half + 560, 520, size('dia', 820, 660)); F.point('agave', -half - 1250, 620, size('dia', 620, 480)); },
  },
  family: {
    ...COMMON, ...H([['hedge', 4], ['wood', 4], ['wall', 2]], [1150, 1400], [['hedge', 5], ['wood', 3]], [1500, 1800]),
    trees: ['tree-round', 'tree-citrus', 'tree-olive'], back: ['tree-round', 'tree-ficus', 'tree-citrus'], shrubs: [['shrub', 'flowers'], ['shrub-oleander', 'shrub-rosemary'], ['shrub', 'shrub-lavender']],
    soil: 'woodchips', path: [['pavers', '#b6b2a8'], ['paving-concrete'], ['pavers']], drive: [['pavers', '#b6b2a8'], ['paving-green']],
    ground: ['lawn'], way: 'plain', stones: [2, 560, 640], corners: [playground, vegetables, store, orchard(2), goal, hang], most: 5,
    terraceMake: (F, w, d) => { F.rect('plaza', [-w / 2, 0, w / 2, d], made('paving-concrete', '#c6c1b6')); dining(F, -w * 0.12, d * 0.54, 'garden-table', 'garden-armchair', Math.min(1700, w * 0.4), 900); if (w > 4400) F.point('bbq', w / 2 - 480, d * 0.52, { params: { w: 1400 } }, -90); festoon(F, w, d); },
    border: { tall: ['shrub', 'shrub-oleander', 'shrub'], low: ['flowers'], soil: 'woodchips', depth: 1200, share: 0.6, most: 30 },
    entry: (F, half) => { F.point('planter-round', half + 430, 430, size('dia', 680, 460)); },
  },
};
/** What takes the place of a corner that finds no room. */
export const SMALLER: Record<string, Corner> = { play: toddlers };
