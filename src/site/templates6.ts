// 6.0 template library (sites): a private garden with a pool, a green lane between houses, a small neighbourhood
// and a residential compound. Real, editable elements made with the ordinary library and the 6.0 generators
// (scatter plants, street trees and lamps, parking, neighbourhood). Invented sample values; concept planning only.

import { v2, type Vec2 } from '../geometry/vec';
import { makeElement, lib } from './library';
import { elementPath } from './outline';
import { alongPath } from './streets';
import { emptySite } from './migrate';
import type { SiteData, SiteElement, SiteGeom } from './types';
import { DEFAULT_NEIGHBOURHOOD, dice, fillParking, furnishStreet, neighbourhood } from './urban';
import { scatterElements } from './scatter';
import { richFinish } from '../materials/finish';
import { inDress } from '../town/dress';
import type { HouseStyle } from '../town/form';
import { houseKind } from '../town/house';
import { homePlot, TASTE, Yard } from '../town/plots';

type Id = () => string;
const R = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
const P = (...xy: number[]): Vec2[] => { const out: Vec2[] = []; for (let i = 0; i < xy.length; i += 2) out.push(v2(xy[i], xy[i + 1])); return out; };

class S {
  d: SiteData = emptySite();
  id: Id;
  constructor(id: Id) { this.id = id; }
  add(kind: string, geom: SiteGeom, o: Partial<SiteElement> & { params?: Record<string, number>; tex?: string } = {}): SiteElement {
    const e = makeElement(kind, geom, this.id());
    const { params, tex, ...rest } = o;
    const finish = tex ? richFinish(tex) : e.finish;
    const el = { ...e, ...(finish ? { finish, color: finish.color } : {}), ...rest, params: { ...e.params, ...(params ?? {}) } };
    this.d.elements.push(el);
    return el;
  }
  area(kind: string, pts: Vec2[], o: Parameters<S['add']>[2] = {}, curved = false) { return this.add(kind, { type: 'area', pts, curved }, o); }
  line(kind: string, pts: Vec2[], o: Parameters<S['add']>[2] = {}, curved = false) { return this.add(kind, { type: 'line', pts, curved }, o); }
  pt(kind: string, x: number, y: number, rot = 0, o: Parameters<S['add']>[2] = {}) { return this.add(kind, { type: 'point', p: v2(x, y), rot }, o); }
  push(els: SiteElement[]) { this.d.elements.push(...els); }
  /** Plants scattered over an area by the 6.0 scatter tool (seeded, so the template is always the same). */
  scatter(area: SiteElement, plant: string, spacing: number, seed: number) {
    this.push(scatterElements(this.d, area, { plant, spacing, margin: 600, vary: 0.25, seed, avoid: true }, this.id));
  }
}

/** A private garden of 26 × 23 m: house, deck, pool, pergola with seating, lawn, beds and trees. */
function garden(id: Id): SiteData {
  const s = new S(id);
  s.area('lot', R(0, 0, 26000, 23000), { name: 'גינה פרטית' });
  s.area('lawn', R(0, 0, 26000, 23000), { name: 'דשא' });
  s.pt(houseKind('modern'), 10000, 17500, 0, { name: 'הבית', params: { w: 14000, d: 9000, floors: 2, look: 0 } });
  s.area('deck', R(3000, 10000, 17000, 13000), { name: 'דק' });
  s.area('plaza', R(4000, 2500, 14500, 9000), { name: 'ריצוף סביב הבריכה', tex: 'travertine' });
  s.area('pool', R(5000, 3500, 13500, 7500), { name: 'בריכה' });
  for (const x of [6000, 7200, 8400]) s.pt('lounger', x, 8200, 0);
  s.pt('umbrella', 10000, 8200);
  s.pt('pergola', 21500, 14500, 0, { params: { w: 5000, d: 4000 } });
  s.area('seating', R(19500, 12800, 23500, 16200), { name: 'פינת ישיבה' });
  s.pt('table', 21500, 14500);
  s.pt('bbq', 24300, 16900);
  const bed = s.area('bed', P(18500, 19500, 25000, 19500, 25000, 21500, 18500, 21500), { name: 'ערוגה' });
  s.scatter(bed, 'mix-shrubs', 900, 7);
  for (const [x, y] of [[2000, 2000], [24000, 2500], [16000, 1800]]) s.pt('tree-olive', x, y, 0, { params: { dia: 4500, h: 5000 } });
  s.pt('palm', 24000, 10500);
  s.pt('tree-citrus', 1800, 11500);
  s.line('hedge', P(500, 500, 25500, 500));
  s.line('hedge', P(500, 500, 500, 22500));
  s.line('hedge', P(25500, 500, 25500, 22500));
  s.line('hedge', P(500, 22500, 25500, 22500));
  s.line('path-stepping', P(17500, 11500, 19000, 10000, 21000, 9500, 21500, 12500), {}, true);
  for (const [x, y] of [[3500, 9500], [15000, 9500], [19000, 12000], [24500, 12000]]) s.pt('lamp-garden', x, y, 0, { params: { h: 2400 } });
  s.d.viz = { landscape: 'hills', hour: 17, day: 200, lat: 32, clouds: 0.15 };
  s.d.cameras = [
    { id: id(), name: 'הבריכה מהבית', pos: [9000, 12500, 1650], target: [9000, 3000, 600], fov: 58, eye: true },
    { id: id(), name: 'מבט על', pos: [13000, -12000, 22000], target: [13000, 10000, 0], fov: 45 },
  ];
  return s.d;
}

/** A green lane of 90 × 47 m: a winding path between six houses with gardens, trees, benches and lamps along it. */
function lane(id: Id): SiteData {
  const s = new S(id);
  s.area('lot', R(0, -7500, 90000, 39500), { name: 'משעול ירוק' });
  s.area('lawn', R(0, 10500, 90000, 21500), { name: 'רצועה ירוקה' });
  const path = s.line('path', P(0, 16000, 15000, 14000, 30000, 17500, 45000, 15000, 60000, 17500, 75000, 14500, 90000, 16000), { name: 'המשעול', params: { width: 2500 }, tex: 'pavers' }, true);
  // Three houses on each side, with their fronts and gates to the lane.
  const styles: HouseStyle[] = ['stone', 'tiled', 'modern', 'tiled', 'stone', 'tiled'];
  for (let i = 0; i < 6; i++) {
    const north = i % 2 === 0, k = Math.floor(i / 2), Y = new Yard(v2(15000 + k * 30000, north ? 21500 : 10500), north ? 0 : 180, dice(41 + i * 13), id);
    homePlot(Y, { w: 30000, d: 18000, edges: { left: k === 0 === north, right: true, back: true }, walk: 0 }, styles[i], i % 3 ? TASTE.villas : TASTE.stone, [3000, 3800], true);
    s.push(Y.out.map((e) => (e.kind.startsWith('house-') ? { ...e, name: `בית ${i + 1}` } : e)));
  }
  // Trees in the bends of the path, where there is most room, and lamps close to its other side.
  const way = elementPath(path), B = new Yard(v2(0, 0), 0, dice(77), id);
  for (let i = 0; i < 12; i++) {
    const { q, u } = alongPath(way, 3800 + i * 7600), side = q.y > 15800 ? -1 : 1, off = (d: number): [number, number] => [q.x - u.y * d, q.y + u.x * d];
    if (i % 2) s.pt('lamp-garden', ...off(-side * 1750)); else B.tree(['tree-jacaranda', 'tree-olive', 'tree-citrus'][(i / 2) % 3], ...off(side * 3500), 3800);
  }
  // Flower borders along the fences, beside the gates.
  const borders = [['shrub-lavender', 'grass-ornamental'], ['shrub-rosemary', 'shrub-lavender', 'flowers'], ['shrub-oleander', 'shrub-lavender']];
  for (let i = 0; i < 3; i++) for (const [n, y] of [10650, 20400].entries()) for (const [k, [a, b]] of [[1500, 9000], [20800, 28300]].entries()) B.bed([i * 30000 + a, y, i * 30000 + b, y + 950], borders[(i + n + k) % 3], 'soil');
  s.push(B.out);
  for (const [x, y, r] of [[22000, 13300, 0], [52000, 18800, 180], [68000, 13500, 0]]) s.pt('bench', x, y, r);
  s.d.viz = { landscape: 'neighborhood', hour: 10, day: 120, lat: 32, clouds: 0.25 };
  s.d.cameras = [
    { id: id(), name: 'הליכה במשעול', pos: [3000, 15800, 1600], target: [20000, 15500, 1400], fov: 60, eye: true },
    { id: id(), name: 'מבט על', pos: [45000, -46000, 46000], target: [45000, 14000, 0], fov: 45 },
  ];
  return s.d;
}

/** A small neighbourhood of 226 × 138 m made by the neighbourhood generator, with street trees and lamps. */
function smallNeighbourhood(id: Id): SiteData {
  const s = new S(id);
  // (As large as its streets: three blocks by two, and the streets around them with their sidewalks.)
  const o = { ...DEFAULT_NEIGHBOURHOOD, blockD: 61000, floors: 4, carriage: 10400 }, edge = o.carriage + 2 * o.sidewalk, lot = s.area('lot', R(0, 0, 3 * o.blockW + edge, 2 * o.blockD + edge), { name: 'שכונה קטנה' });
  // Parking along both sides of the streets, with cars.
  const els = neighbourhood(lot, o, id).map((e) => (e.kind === 'road' ? { ...e, params: { ...e.params, park: 3 } } : e));
  s.push(els);
  for (const r of els.filter((e) => e.kind === 'road')) s.push(furnishStreet(s.d, r, { tree: 'tree-round', treeSpacing: 14000, lampSpacing: 28000, sides: 'both', cars: 0.45 }, id));
  s.d.viz = { landscape: 'hills', hour: 15, day: 120, lat: 32, clouds: 0.2 };
  s.d.cameras = [{ id: id(), name: 'מבט על השכונה', pos: [115000, -90000, 110000], target: [115000, 70000, 0], fov: 45 }];
  return s.d;
}

/** A residential compound of 110 × 80 m: four buildings around a courtyard, a street, parking and a playground. */
function compound(id: Id): SiteData {
  const s = new S(id);
  s.area('lot', R(0, 0, 110000, 80000), { name: 'מתחם מגורים' });
  const road = s.line('road', P(-5000, -6000, 115000, -6000), { name: 'רחוב', params: { ...lib('road').params } });
  s.push(furnishStreet(s.d, road, { tree: 'tree-ficus', treeSpacing: 12000, lampSpacing: 24000, sides: 'left' }, id));
  s.area('zone-res', R(0, 0, 110000, 80000), { name: '' });
  s.area('lawn', R(0, 0, 110000, 80000), { name: 'גינות' });
  // Their fronts look to the courtyard.
  for (const [x0, y0, x1, y1, face] of [[8000, 52000, 50000, 66000, 0], [60000, 52000, 102000, 66000, 0], [8000, 14000, 22000, 46000, 1], [88000, 14000, 102000, 46000, 3]]) s.push([inDress({ ...makeElement('massing', { type: 'area', pts: R(x0, y0, x1, y1), curved: false }, id()), params: { ...lib('massing').params, floors: 6 } }, 'flats', { face, look: 3, mirror: x0 > 55000 ? 1 : 0 })]);
  const court = s.area('lawn', R(26000, 14000, 84000, 48000), { name: 'חצר פנימית' });
  s.line('path', P(55000, 2000, 55000, 31000, 55000, 52000), { params: { width: 3000 }, tex: 'paving-stone' });
  s.line('path', P(24500, 31000, 85500, 31000), { params: { width: 2400 }, tex: 'paving-stone' });
  // A way around the courtyard, from the parking, and from it to every entrance.
  for (const way of [P(18500, 49500, 91500, 49500), P(24500, 22000, 24500, 49500), P(85500, 12000, 85500, 49500)]) s.line('path', way, { params: { width: 2000 }, tex: 'paving-stone' });
  for (const x of [18500, 39500, 70500, 91500]) s.line('path', P(x, 49500, x, 53200), { params: { width: 2000 }, tex: 'paving-stone' });
  for (const y of [22000, 38000]) { s.line('path', P(24500, y, 20800, y), { params: { width: 2000 }, tex: 'paving-stone' }); s.line('path', P(85500, y, 89200, y), { params: { width: 2000 }, tex: 'paving-stone' }); }
  // A hedge and trees along the back of the houses.
  s.line('hedge', P(600, 400, 600, 79400, 109400, 79400, 109400, 400));
  for (let x = 9000; x < 104000; x += 11500) s.pt(Math.round(x / 11500) % 3 === 1 ? 'tree-jacaranda' : 'tree-round', x, 73000);
  for (let y = 10000; y < 70000; y += 7500) for (const x of [3600, 106400]) s.pt('tree-cypress', x, y);
  s.area('plaza', R(49000, 25000, 61000, 37000), { name: 'רחבה', tex: 'paving-geo' });
  s.pt('fountain-tiered', 55000, 31000);
  s.area('sport', R(30000, 36000, 44000, 46000), { name: 'גן משחקים', tex: 'rubber-safety' });
  s.pt('swing', 34000, 41000); s.pt('slide', 40000, 41000); s.pt('sandbox', 37000, 38500);
  const park = s.area('parking', R(66000, 2000, 108000, 12000), { name: 'חניה' });
  s.push(fillParking(park, { stallW: 2500, stallD: 5000, aisle: 6000, margin: 300, cars: 0.6 }, id));
  s.scatter(court, 'mix-trees', 9000, 11);
  for (const [x, y] of [[30000, 18000], [80000, 18000], [30000, 47000], [80000, 47000]]) s.pt('bench', x, y);
  s.d.viz = { landscape: 'urban', hour: 16, day: 150, lat: 32, clouds: 0.2 };
  s.d.cameras = [
    { id: id(), name: 'החצר הפנימית', pos: [40000, 20000, 1650], target: [60000, 34000, 4000], fov: 60, eye: true },
    { id: id(), name: 'מבט על המתחם', pos: [55000, -60000, 75000], target: [55000, 40000, 0], fov: 45 },
  ];
  return s.d;
}

export interface STemplate { id: string; name: string; desc: string; make: (id: Id) => SiteData }

export const SITE_TEMPLATES: STemplate[] = [
  { id: 'garden', name: 'גינה פרטית', desc: 'גינה 26×23 מ׳: בית מודרני, דק, בריכה עם ריצוף טרוורטין, פרגולה ופינת ישיבה, עצי זית ותאורת גן.', make: garden },
  { id: 'lane', name: 'משעול', desc: 'משעול ירוק מתפתל 90 מ׳ בין שישה בתים עם גינות, עצי סיגלון, ספסלים ותאורה לאורכו.', make: lane },
  { id: 'neighbourhood', name: 'שכונה קטנה', desc: 'רשת רחובות עם מדרכות, בנייני מגורים עם גינות, גן ציבורי, עצי רחוב, פנסים ומכוניות. תכנון רעיוני בלבד.', make: smallNeighbourhood },
  { id: 'compound', name: 'מתחם מגורים', desc: 'ארבעה מבנים בני 6 קומות סביב חצר עם גן משחקים ומזרקה, רחוב וחניה. תכנון רעיוני בלבד.', make: compound },
];
