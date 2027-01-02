// 6.0 template library (buildings). Each template is a real, editable project: walls, openings and rooms drawn with
// the ordinary tools, then furnished by the rule-based furnisher and finished in one of the 14 styles, with view
// settings and saved cameras. All sizes are invented sample values for learning; none is an approved plan.

import { type Vec2, v2 } from '../geometry/vec';
import type { BuildingData, SavedCamera, VizData } from './types';
import { buildModel } from './model';
import { newRoof, newSlab, richFloor, richWall } from './factories';
import { richFinish } from '../materials/finish';
import { B4 } from './demo4';
import { furnishRoom } from './furnish6';
import { applyStyle } from './styles6';
import { roomUseOf } from './roomUse';
import { roomViews } from './viewpoints';

type Id = () => string;

const R = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
const cam = (id: Id, name: string, pos: [number, number, number], target: [number, number, number], fov: number, o: Partial<SavedCamera> = {}): SavedCamera => ({ id: id(), name, pos, target, fov, ...o });

/** 6.1: a saved camera at the best place of a room, by its furniture (or the given one, when the room has no good place). */
function eyeCam(id: Id, d: BuildingData, room: string, name: string, or: SavedCamera): SavedCamera {
  const r = d.rooms.find((x) => x.name === room), v = r && roomViews(d, buildModel(d), r.id, 1)[0];
  return v ? cam(id, name, v.pos, v.target, v.fov, { eye: true }) : { ...or, name };
}

/** Furnishes every room for its use and finishes the whole project in a style. */
export function furnishAll(d: BuildingData, style: string): BuildingData {
  const m = buildModel(d);
  let out = d;
  for (const r of d.rooms) out = furnishRoom(out, m, r.id, roomUseOf(r.name), style).data;
  return applyStyle(out, m, d.rooms.map((r) => r.id), style).data;
}

type HouseVariant = 'modern' | 'med' | 'rustic' | 'pool';

/**
 * A single-storey house of 15.00 × 10.00 m (outside): an open living room and kitchen facing south, a master suite,
 * two bedrooms, two bathrooms and an entrance hall. The variants differ in openings, roof, outside and style.
 */
function house(id: Id, v: HouseVariant): BuildingData {
  const b = new B4(id);
  const G = b.L, g = b.d.levels[0];
  g.name = 'קומת הקרקע';
  g.ceilingHeight = v === 'rustic' ? 2800 : 3000;
  b.d.north = 0;
  b.d.lot = R(-6000, -14000, 21000, 16000);
  const ext = b.rect(0, 0, 15000, 10000, 250, 'new', G);
  b.outside(ext, richWall(v === 'rustic' ? 'stone-cladding' : 'shlicht', v === 'med' ? '#f6f1e6' : v === 'pool' ? '#f4f2ee' : undefined));
  b.wall(v2(125, 5500), v2(14875, 5500), { t: 120 });
  b.wall(v2(9500, 125), v2(9500, 5500), { t: 120 });
  for (const x of [4000, 6500, 9500, 12500]) b.wall(v2(x, 5500), v2(x, 9875), { t: 120 });

  // ---- openings ----
  if (v === 'med') {
    b.preset(v2(1900, 125), 'door-arched-glass', { width: 1600 });
    b.preset(v2(4300, 125), 'door-arched-glass', { width: 1600 });
    b.preset(v2(7700, 125), 'win-arched', { width: 1200 });
    b.preset(v2(12200, 125), 'door-arched-glass', { width: 1600 });
  } else if (v === 'rustic') {
    b.preset(v2(3000, 125), 'door-garden', { width: 2400 });
    b.preset(v2(7700, 125), 'win-grid', { width: 1400 });
    b.preset(v2(12200, 125), 'win-grid', { width: 1600 });
  } else {
    b.preset(v2(3000, 125), 'win-vitrine-slim', { width: 4600, height: 2700 });
    b.preset(v2(7700, 125), 'door-sliding-4', { width: 2400 });
    b.preset(v2(12200, 125), 'win-floor-ceiling', { width: 2200, height: 2700 });
  }
  b.preset(v2(14875, 2800), v === 'med' ? 'win-arched' : 'win-sliding-screen', { width: 1400 });
  b.open(v2(8000, 9875), 'door-entry', { toward: v2(8000, 8500), hinge: 'end' });
  b.preset(v2(2100, 9875), v === 'med' ? 'win-arched' : v === 'rustic' ? 'win-grid' : 'win-sliding-screen', { width: 1400 });
  b.preset(v2(5250, 9875), 'win-bath-textured');
  b.preset(v2(11000, 9875), v === 'med' ? 'win-arched' : v === 'rustic' ? 'win-grid' : 'win-sliding-screen', { width: 1400 });
  b.preset(v2(13700, 9875), 'win-bath-textured', { width: 900 });
  b.open(v2(3000, 5500), 'door', { toward: v2(3000, 6500), hinge: 'end' });
  b.open(v2(5250, 5500), 'door', { w: 800, toward: v2(5250, 6500) });
  b.preset(v2(8000, 5500), v === 'med' ? 'pass-arch' : 'pass-rect', { width: 1600, height: 2400 });
  b.open(v2(9500, 6500), 'door', { toward: v2(10500, 6500) });
  b.open(v2(9500, 4600), 'door', { toward: v2(10500, 4600), hinge: 'end' });
  b.open(v2(13700, 5500), 'door', { w: 800, toward: v2(13700, 6500) });

  // ---- rooms ----
  b.manual('סלון', R(250, 250, 5800, 5440), 'parquet');
  b.manual('מטבח ופינת אוכל', R(5800, 250, 9440, 5440), 'parquet');
  b.room('חדר הורים', v2(12200, 2800), 'parquet');
  b.room('חדר שינה', v2(2100, 7700), 'parquet');
  b.room('חדר רחצה', v2(5250, 7700), 'ceramic');
  b.room('מבואת כניסה', v2(8000, 7700), 'marble');
  b.room('חדר ילדים', v2(11000, 7700), 'parquet');
  b.room('חדר רחצה הורים', v2(13700, 7700), 'ceramic');

  // ---- roof ----
  if (v === 'rustic') b.d.roofs.push({ ...newRoof(id(), G, R(-125, -125, 15125, 10125), g), shape: 'gable', slope: 30, thickness: 250, overhang: 500, gableWalls: true, color: '#9a4f35', material: 'concrete', finish: richFinish('roof-marseille') });
  else b.d.roofs.push({ ...newRoof(id(), G, R(-125, -125, 15125, 10125), g), shape: 'flat', thickness: 300, parapet: 300, color: '#e9e6df', material: 'concrete', overhang: 0 });

  // ---- outside ----
  b.floorZone(v === 'pool' ? 'דק עץ' : 'מרפסת', R(-1000, -3500, 15000, 0), v === 'med' ? richFloor('terrazzo', '#e8dcc6') : richFloor('deck-wood'));
  if (v === 'pool') {
    b.item('pool-rect', 7500, -7500, 0, { w: 9000, d: 4000 });
    for (const x of [4200, 5200, 9800, 10800]) b.item('sun-lounger', x, -11200, 0);
    b.item('parasol', 7500, -11500);
    b.item('tree-palm', 16800, -6000);
    b.item('tree-palm', -3000, -9000);
  }
  b.item('tree-olive', -3500, 3000);
  b.item('planter-box', 600, -300, 0);
  b.item('planter-box', 14400, -300, 0);
  b.item('garden-sofa', 3500, -2300, 0);
  b.item('garden-table', 11500, -1900, 0);
  if (v !== 'pool') b.item(v === 'med' ? 'tree-citrus' : 'tree-olive', 17500, -4000);
  for (const [x, y] of [[-500, -3200], [15500, -3200]]) b.item('outdoor-lamp', x, y);

  b.section('A', v2(3000, -9000), v2(3000, 13000), 1, 16000);
  b.elevations(['south', 'north']);
  const style = v === 'modern' ? 'modern' : v === 'med' ? 'med' : v === 'rustic' ? 'rustic' : 'light';
  const names: Record<HouseVariant, string> = { modern: 'בית מודרני', med: 'בית ים תיכוני', rustic: 'בית כפרי', pool: 'בית עם בריכה' };
  b.sheet('גיליון 1 – תוכנית, חתך וחזיתות', 'A1', `${names[v]} – תבנית לימודית`);
  const d = furnishAll(b.d, style);
  const land: Record<HouseVariant, VizData> = {
    modern: { landscape: 'hills', viewDir: -90, hour: 16.5, day: 140, lat: 32, clouds: 0.25 },
    med: { landscape: 'med', viewDir: -90, hour: 17.2, day: 200, lat: 32, clouds: 0.15 },
    rustic: { landscape: 'rural', viewDir: -90, hour: 10.5, day: 120, lat: 32, clouds: 0.35 },
    pool: { landscape: 'garden', viewDir: -90, hour: 15.5, day: 210, lat: 32, clouds: 0.1 },
  };
  d.viz = land[v];
  d.cameras = [
    eyeCam(id, d, 'סלון', 'סלון – גובה העיניים', cam(id, '', [5600, 5000, 1500], [1500, 300, 1100], 60, { eye: true })),
    eyeCam(id, d, 'מטבח ופינת אוכל', 'מטבח ופינת אוכל', cam(id, '', [9000, 5000, 1550], [6500, 800, 950], 60, { eye: true })),
    eyeCam(id, d, 'חדר הורים', 'חדר הורים', cam(id, '', [10200, 5000, 1500], [13500, 800, 1000], 62, { eye: true })),
    cam(id, 'מבט על – ללא גג', [7500, -13000, 17000], [7500, 4500, 0], 42),
    cam(id, 'החזית והגינה', [-4000, -15000, 2000], [7500, 2000, 1800], 55),
  ];
  return d;
}

/** A four-room flat of 11.00 × 8.50 m with a balcony. */
function apartment(id: Id): BuildingData {
  const b = new B4(id);
  const G = b.L, g = b.d.levels[0];
  g.name = 'קומת הדירה';
  g.ceilingHeight = 2700;
  b.rect(0, 0, 11000, 8500, 250, 'new', G);
  b.wall(v2(125, 4600), v2(10875, 4600));
  b.wall(v2(7600, 125), v2(7600, 4600));
  for (const x of [3800, 5600, 7600]) b.wall(v2(x, 4600), v2(x, 8375));
  b.preset(v2(3200, 125), 'door-sliding-4', { width: 3000 });
  b.open(v2(6500, 125), 'window', { w: 1400, sill: 1050 });
  b.preset(v2(9300, 125), 'win-sliding-screen', { width: 1600 });
  b.preset(v2(1900, 8375), 'win-sliding-screen', { width: 1400 });
  b.preset(v2(4700, 8375), 'win-bath-textured', { width: 700 });
  b.preset(v2(9300, 8375), 'win-sliding-screen', { width: 1400 });
  b.open(v2(6600, 8375), 'door-entry', { toward: v2(6600, 7000) });
  b.open(v2(2900, 4600), 'door', { toward: v2(2900, 5600), hinge: 'end' });
  b.open(v2(4700, 4600), 'door', { w: 700, toward: v2(4700, 5600) });
  b.preset(v2(6600, 4600), 'pass-rect', { width: 1400, height: 2300 });
  b.open(v2(7600, 6000), 'door', { toward: v2(8600, 6000) });
  b.open(v2(7600, 3600), 'door', { toward: v2(8600, 3600), hinge: 'end' });
  b.manual('סלון', R(250, 250, 4800, 4540), 'parquet');
  b.manual('מטבח', R(4800, 250, 7540, 4540), 'parquet');
  b.room('חדר הורים', v2(9300, 2400), 'parquet');
  b.room('חדר ילדים', v2(1900, 6500), 'parquet');
  b.room('חדר רחצה', v2(4700, 6500), 'ceramic');
  b.room('מבואה', v2(6600, 6500), 'parquet');
  b.room('חדר עבודה', v2(9300, 6500), 'parquet');
  // Balcony: a slab outside the living room with a glass railing.
  b.d.slabs.push(newSlab(id(), G, 'balcony', R(0, -1800, 6000, 0), g));
  b.manual('מרפסת', R(0, -1800, 6000, -20), 'ceramic');
  b.item('railing-glass', 3000, -1770, 0, { w: 6000 });
  b.item('railing-glass', 30, -885, 90, { w: 1700 });
  b.item('railing-glass', 5970, -885, 90, { w: 1700 });
  b.d.roofs.push({ ...newRoof(id(), G, R(-125, -125, 11125, 8625), g), shape: 'flat', thickness: 250, parapet: 0, color: '#e2dfd8', material: 'concrete', overhang: 0 });
  b.section('A', v2(3000, -4000), v2(3000, 11000), 1, 12000);
  b.sheet('גיליון 1 – תוכנית הדירה', 'A3', 'דירת מגורים – תבנית לימודית');
  const d = furnishAll(b.d, 'scandi');
  d.viz = { landscape: 'urban', viewDir: -90, hour: 15, day: 120, lat: 32, clouds: 0.3 };
  d.cameras = [
    eyeCam(id, d, 'סלון', 'סלון', cam(id, '', [5200, 4000, 1500], [1500, 300, 1100], 60, { eye: true })),
    cam(id, 'מבט על – ללא גג', [5500, -9000, 13000], [5500, 4000, 0], 42),
  ];
  return d;
}

/** One room with its walls, a door and its windows, furnished and finished. */
function singleRoom(id: Id, o: { name: string; w: number; h: number; style: string; south: { preset: string; width: number; height?: number }; land: VizData['landscape']; hour: number }): BuildingData {
  const b = new B4(id);
  const G = b.L, g = b.d.levels[0];
  g.name = 'קומה';
  g.ceilingHeight = 2900;
  b.rect(0, 0, o.w, o.h, 250, 'new', G);
  b.preset(v2(o.w / 2, 125), o.south.preset, { width: o.south.width, ...(o.south.height ? { height: o.south.height } : {}) });
  b.open(v2(o.w - 900, o.h - 125), 'door', { toward: v2(o.w - 900, o.h - 1000) });
  b.room(o.name, v2(o.w / 2, o.h / 2), 'parquet');
  b.d.roofs.push({ ...newRoof(id(), G, R(-125, -125, o.w + 125, o.h + 125), g), shape: 'flat', thickness: 250, parapet: 0, color: '#e2dfd8', material: 'concrete', overhang: 0 });
  const d = furnishAll(b.d, o.style);
  d.viz = { landscape: o.land, viewDir: -90, hour: o.hour, day: 200, lat: 32, clouds: 0.2 };
  d.cameras = [
    eyeCam(id, d, o.name, `${o.name} – גובה העיניים`, cam(id, '', [o.w - 700, o.h - 700, 1500], [o.w * 0.35, 400, 1000], 64, { eye: true })),
    cam(id, 'מבט על – ללא גג', [o.w / 2, -o.h * 1.1, o.h * 1.9], [o.w / 2, o.h / 2, 0], 42),
  ];
  return d;
}

export interface BTemplate { id: string; name: string; desc: string; style: string; make: (id: Id) => BuildingData }

export const BUILDING_TEMPLATES: BTemplate[] = [
  { id: 'house-modern', name: 'בית מודרני', desc: 'בית חד־קומתי 15×10 מ׳: סלון עם ויטרינה, מטבח פתוח, 3 חדרי שינה ו־2 חדרי רחצה. סגנון מודרני.', style: 'modern', make: (id) => house(id, 'modern') },
  { id: 'house-med', name: 'בית ים תיכוני', desc: 'אותה תוכנית עם דלתות וחלונות קשתיים, טיח שליכט ואבן טרוורטין. נוף ים תיכוני.', style: 'med', make: (id) => house(id, 'med') },
  { id: 'house-rustic', name: 'בית כפרי', desc: 'חיפוי אבן, גג רעפים דו־שיפועי, קורות עץ בתקרה ופרקט כפרי. נוף כפרי.', style: 'rustic', make: (id) => house(id, 'rustic') },
  { id: 'house-pool', name: 'בית עם בריכה', desc: 'בית בגוונים בהירים עם דק עץ, בריכת שחייה שקועה, מיטות שיזוף ושמשייה.', style: 'light', make: (id) => house(id, 'pool') },
  { id: 'apartment', name: 'דירת מגורים', desc: 'דירת 4 חדרים 11×8.5 מ׳ עם מרפסת ומעקה זכוכית. סגנון סקנדינבי.', style: 'scandi', make: apartment },
  { id: 'room-living', name: 'סלון מודרני', desc: 'סלון 6.5×5 מ׳ עם ויטרינה לגינה, ריהוט מלא וּוילונות.', style: 'modern', make: (id) => singleRoom(id, { name: 'סלון', w: 6500, h: 5000, style: 'modern', south: { preset: 'win-vitrine-slim', width: 4600, height: 2600 }, land: 'garden', hour: 16 }) },
  { id: 'room-kitchen', name: 'מטבח יוקרתי', desc: 'מטבח 5.5×4.5 מ׳ עם שיש קלקטה, חזיתות מבריקות ופינת אוכל.', style: 'luxury', make: (id) => singleRoom(id, { name: 'מטבח', w: 5500, h: 4500, style: 'luxury', south: { preset: 'win-sliding-screen', width: 1800 }, land: 'hills', hour: 11 }) },
  { id: 'room-bedroom', name: 'חדר שינה', desc: 'חדר שינה 4.4×4 מ׳ בסגנון ג׳פנדי: מיטה, שידות, ארון ושטיח.', style: 'japandi', make: (id) => singleRoom(id, { name: 'חדר שינה', w: 4400, h: 4000, style: 'japandi', south: { preset: 'win-floor-ceiling', width: 1800, height: 2500 }, land: 'forest', hour: 9.5 }) },
];
