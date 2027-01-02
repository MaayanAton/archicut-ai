// Version 6.0 demonstrations. The flagship is a luxury single-storey house facing the sea: an open living room with a
// six-metre slim-profile glass wall and a sliding insect screen, sheer curtains, oak floors, a travertine wall, an open
// kitchen with an island, a master suite, two bathrooms, a terrace and a pool. All sizes are invented sample values
// for learning the app; this is not an approved plan and not taken from any course exercise.

import { type Vec2, v2 } from '../geometry/vec';
import type { BuildingData, CeilingDesign, FloorFinish, SavedCamera } from './types';
import { newRoof, richFloor, richWall } from './factories';
import { B4 } from './demo4';
import { buildModel } from './model';
import { roomViews } from './viewpoints';

export const DEMO6_SEASIDE_NAME = 'הדגמה 6.0: בית יוקרתי מול הים';
export const DEMO6_APARTMENT_NAME = 'הדגמה 6.0: דירת גן בסגנון ים תיכוני';
export const DEMO6_LOFT_NAME = 'הדגמה 6.0: לופט תעשייתי';

type Id = () => string;

const R = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
const floor = (m: string, o: Partial<FloorFinish> = {}): FloorFinish => ({ ...richFloor(m), ...o });
const ceiling = (m: string, o: Partial<CeilingDesign> = {}): CeilingDesign => ({ finish: richWall(m), drop: 0, beams: 0, beamW: 150, beamH: 200, beamDir: 0, beamColor: '#7a5233', ...o });
const cam = (id: Id, name: string, pos: [number, number, number], target: [number, number, number], fov: number, o: Partial<SavedCamera> = {}): SavedCamera => ({ id: id(), name, pos, target, fov, ...o });

// ------------------------------------------------------------------ 1. luxury house facing the sea (flagship)

export function demoSeasideHouse(id: Id): BuildingData {
  const b = new B4(id);
  const G = b.L;
  const g = b.d.levels[0];
  g.name = 'קומת הקרקע';
  g.ceilingHeight = 3000;
  g.slabThickness = 300;
  b.d.groundLevel = 0;
  // The sea lies towards the bottom of the plan, which is west (north points to the left), so the sun sets over it.
  b.d.north = 90;
  b.d.lot = R(-6000, -14000, 24000, 18000);

  // ---- outside 18.00 × 12.00 m, walls of 30 cm, interior walls of 15 cm ----
  const ext = b.rect(0, 0, 18000, 12000, 300, 'new', G);
  b.outside(ext, richWall('shlicht', '#f3f0ea'));
  const wMid = b.wall(v2(150, 6500), v2(17850, 6500), { t: 150 });
  b.wall(v2(13500, 150), v2(13500, 6500), { t: 150 });
  b.wall(v2(6000, 6500), v2(6000, 11850), { t: 150 });
  b.wall(v2(9000, 6500), v2(9000, 11850), { t: 150 });
  b.wall(v2(12500, 6500), v2(12500, 11850), { t: 150 });

  // ---- openings ----
  // The sea front: a 6 m slim-profile glass wall with a sliding screen, a folding glass wall to the dining area and a
  // floor-to-ceiling window in the master bedroom.
  b.preset(v2(4200, 150), 'win-vitrine-slim', { width: 6000, height: 2700 });
  b.preset(v2(10800, 150), 'door-folding-glass', { width: 4000, height: 2600 });
  b.preset(v2(15750, 150), 'win-floor-ceiling', { width: 2400, height: 2700 });
  b.preset(v2(150, 3400), 'win-floor-ceiling', { width: 1600, height: 2700 });
  b.preset(v2(17850, 1500), 'win-sliding-screen', { width: 1400 });
  b.preset(v2(7500, 11850), 'door-pivot', { toward: v2(7500, 10000) });
  b.preset(v2(3000, 11850), 'win-sliding-screen');
  b.preset(v2(10750, 11850), 'win-bath-textured');
  b.preset(v2(15250, 11850), 'win-bath-textured', { width: 1200 });
  b.preset(v2(7500, 6500), 'pass-rect', { width: 1600, height: 2500 });
  b.preset(v2(6000, 8000), 'door-white', { toward: v2(4000, 8000) });
  b.preset(v2(9000, 7300), 'door-glass-frosted', { toward: v2(10500, 7300) });
  b.preset(v2(13500, 5300), 'door-white', { toward: v2(15000, 5300), hinge: 'end' });
  b.preset(v2(15000, 6500), 'door-glass-frosted', { toward: v2(15000, 8000) });

  // ---- rooms and finishes ----
  const oak = floor('oak-natural', { tileW: 2200, tileH: 220 });
  b.manual('סלון מול הים', R(300, 300, 8200, 6425), 'parquet', { floor: oak, ceiling: ceiling('gypsum') });
  b.manual('מטבח ופינת אוכל', R(8200, 300, 13425, 6425), 'parquet', { floor: oak, ceiling: ceiling('gypsum') });
  b.room('חדר הורים', v2(15600, 3300), 'parquet', { floor: floor('oak-light', { layout: 'herringbone' }), ceiling: ceiling('gypsum') });
  b.room('חדר אורחים', v2(3000, 9200), 'parquet', { floor: floor('oak-natural'), ceiling: ceiling('gypsum') });
  b.room('מבואת כניסה', v2(7500, 9200), 'marble', { floor: floor('travertine'), ceiling: ceiling('gypsum') });
  const bath = b.room('חדר רחצה', v2(10750, 9200), 'ceramic', { floor: floor('tile-stonelook'), ceiling: ceiling('gypsum') });
  const mbath = b.room('חדר רחצה הורים', v2(15250, 9200), 'ceramic', { floor: floor('tile-marblelook'), ceiling: ceiling('gypsum') });
  b.zone(wMid, 'R', richWall('travertine'), { from: v2(300, 6500), to: v2(6650, 6500), name: 'קיר טרוורטין בסלון' });
  b.zone(wMid, 'R', richWall('marble-cladding'), { from: v2(9800, 6500), to: v2(13400, 6500), z0: 900, z1: 2300, name: 'חיפוי שיש במטבח' });
  b.zone(ext[3], 'L', richWall('wood-slats'), { from: v2(150, 6650), to: v2(150, 11700), name: 'סרגלי עץ בחדר האורחים' });
  b.roomFaces(bath, richWall('tile-stonelook'));
  b.roomFaces(mbath, richWall('marble-white'));

  // ---- terrace, pool and garden ----
  b.floorZone('מרפסת עץ', R(-1500, -4200, 18000, 0), floor('deck-wood'));
  b.floorZone('ריצוף סביב הבריכה – צפון', R(3500, -5000, 14500, -4200), floor('travertine'));
  b.floorZone('ריצוף סביב הבריכה – דרום', R(3500, -12500, 14500, -9000), floor('travertine'));
  b.floorZone('ריצוף סביב הבריכה – מערב', R(3500, -9000, 4500, -5000), floor('travertine'));
  b.floorZone('ריצוף סביב הבריכה – מזרח', R(13500, -9000, 14500, -5000), floor('travertine'));
  b.item('pool-rect', 9000, -7000, 0, { w: 9000, d: 4000 });
  for (const x of [5600, 6600, 11400, 12400]) b.item('sun-lounger', x, -10900, 0);
  b.item('parasol', 9000, -11300);
  b.item('garden-sofa', 4200, -2700, 0);
  b.item('garden-armchair', 6500, -2400, -60);
  b.item('garden-armchair', 1900, -2400, 60);
  b.item('garden-table', 15800, -2100, 0);
  for (const x of [15200, 16400]) { b.item('dining-chair', x, -1450, 0, { mats: ['fw-teak'] }); b.item('dining-chair', x, -2750, 180, { mats: ['fw-teak'] }); }
  b.item('pergola-yard', 15800, -2100, 0);
  b.item('tree-olive', -3200, -7500);
  b.item('tree-palm', 16800, -7800);
  b.item('tree-palm', 20300, -3200);
  b.item('tree-citrus', 20500, 4000);
  b.item('hedge', -3200, 3000, 90, { w: 6000 });
  for (const x of [600, 17400]) b.item('planter-box', x, -350, 0);
  for (const [x, y] of [[4000, -4600], [14000, -4600], [-1000, -4000]]) b.item('outdoor-lamp', x, y);

  // ---- furniture: living room facing the sea ----
  b.item('curtain-wave', 4200, 330, 180, { w: 6400, h: 2950, mats: ['cu-chiffon-white', 'steel-black'], color: '#f6f3ee', opt: { open: 72, clear: 55, folds: 9 } });
  b.item('sofa-modular', 4200, 3700, 0, { w: 3400, mats: ['boucle', 'fw-oak', null], color: '#e9e3d8' });
  b.item('rug', 4200, 2700, 0, { w: 3600, d: 2600, color: '#d8cfc0' });
  b.item('coffee-oval', 4200, 2600, 0, { mats: ['sl-crema', 'fw-oak'] });
  b.item('armchair-modern', 2100, 2400, 90, { mats: ['leather-light', 'fw-oak'], color: '#c49a6c' });
  b.item('armchair-modern', 6300, 2400, -90, { mats: ['leather-light', 'fw-oak'], color: '#c49a6c' });
  b.item('lamp-arc', 1700, 4300, 90);
  b.item('side-table', 2100, 3500, 0);
  b.item('plant-large', 900, 900);
  b.item('plant-large', 7600, 900);
  b.item('sideboard', 3500, 6200, 0, { w: 2400, mats: ['fw-walnut', 'brass', 'brass'] });
  b.item('wall-art', 3500, 6410, 0, { w: 1600, h: 1000, elev: 1250 });
  b.item('vase', 2700, 6200, 0, { elev: 800 });
  b.item('cushions', 4200, 3650, 0, { elev: 420, color: '#c8b79c', color2: '#e7dfd0', color3: '#8f8372' });
  b.item('pendant', 4200, 2600, 0, { elev: 2000 });
  for (const [x, y] of [[1600, 1600], [6800, 1600], [1600, 5200], [6800, 5200]]) b.item('downlight', x, y, 0, { elev: 2980 });

  // ---- kitchen and dining ----
  b.item('kitchen-straight', 11200, 6125, 0, { w: 3000, mats: ['fw-oak', 'sl-calacatta-gold', 'brass'] });
  b.item('kitchen-tall', 9100, 6125, 0, { w: 1200, mats: ['fw-oak', null] });
  b.item('fridge-double', 13050, 6085, 0, { w: 700 });
  b.item('island', 11100, 4300, 0, { w: 2600, mats: ['fw-painted-sage', 'sl-calacatta-gold'] });
  for (const x of [10400, 11100, 11800]) b.item('bar-stool', x, 3500, 180);
  b.item('island-pendants', 11100, 4300, 0, { w: 2000 });
  b.item('dining-oval', 10200, 1900, 0, { w: 2200, mats: ['fw-oak', 'fw-oak'] });
  for (const x of [9600, 10800]) { b.item('dining-chair-uph', x, 1250, 180, { color: '#cbbba3' }); b.item('dining-chair-uph', x, 2550, 0, { color: '#cbbba3' }); }
  b.item('dining-chair-uph', 8950, 1900, 90, { color: '#cbbba3' }); b.item('dining-chair-uph', 11450, 1900, -90, { color: '#cbbba3' });
  b.item('chandelier', 10200, 1900, 0, { elev: 2100 });
  b.item('plant-large', 12900, 800);

  // ---- master bedroom ----
  b.item('curtain-wave', 15750, 330, 180, { w: 3000, h: 2950 });
  b.item('bed-king', 16685, 3400, -90, { mats: ['linen', 'fw-oak-light'], color: '#e8e2d6' });
  b.item('nightstand', 17450, 2150, -90); b.item('nightstand', 17450, 4650, -90);
  b.item('lamp-table', 17450, 2150, -90, { elev: 550 }); b.item('lamp-table', 17450, 4650, -90, { elev: 550 });
  b.item('wardrobe-sliding', 13900, 2800, 90, { w: 2400 });
  b.item('rug-oval', 15900, 3400, 90);
  b.item('armchair-swivel', 14600, 1200, 45);
  b.item('throw', 16300, 3400, -90, { elev: 520 });

  // ---- guest room, entry, bathrooms ----
  b.item('bed-queen', 1350, 9200, 90, { mats: ['linen', 'fw-walnut'], color: '#d6cdbf' });
  b.item('nightstand', 525, 8150, 90); b.item('nightstand', 525, 10250, 90);
  b.item('desk-computer', 5500, 10600, -90);
  b.item('sideboard', 8700, 9500, -90, { w: 1400, d: 400, mats: ['fw-walnut', 'brass', 'brass'] });
  b.item('mirror-round', 8905, 9500, -90, { elev: 1300 });
  b.item('plant-large', 6500, 7100);
  b.item('bath-free', 11300, 11000, 0);
  b.item('basin-double', 10750, 6850, 180, { mats: ['fw-oak', null, 'brass'] });
  b.item('mirror-lit', 10750, 6600, 180, { elev: 1150 });
  b.item('toilet-wall', 9400, 9200, 90);
  b.item('shower-rect', 9800, 11250, 0, { w: 1200, d: 900 });
  b.item('bath-free', 15250, 11000, 0);
  b.item('basin-double', 17400, 9200, -90, { mats: ['fw-walnut', null, 'gold-brushed'] });
  b.item('mirror-lit', 17675, 9200, -90, { elev: 1150 });
  b.item('shower-rect', 13300, 11150, 0, { w: 1300, d: 1000 });
  b.item('toilet-wall', 12850, 8000, 90);

  // ---- roof, sections, sheets ----
  b.d.roofs.push({ ...newRoof(id(), G, R(-300, -300, 18300, 12300), g), shape: 'flat', thickness: 350, parapet: 0, color: '#e9e6df', material: 'concrete', overhang: 0 });
  b.section('A', v2(4200, -12000), v2(4200, 14000), 1, 20000);
  b.section('B', v2(-4000, 3300), v2(22000, 3300), -1, 14000);
  b.elevations(['south', 'west']);
  b.sheet('גיליון 1 – תוכנית, חתכים וחזיתות', 'A1', 'בית יוקרתי מול הים – הדגמה לימודית');

  // ---- 6.0: the view settings and saved cameras of the project ----
  const master = b.d.rooms.find((r) => r.name === 'חדר הורים'), best = master && roomViews(b.d, buildModel(b.d), master.id, 1)[0];
  b.d.viz = { landscape: 'sea', viewDir: -90, hour: 17.6, day: 230, lat: 32, clouds: 0.2 };
  b.d.cameras = [
    cam(id, 'סלון מול הים – גובה העיניים', [7600, 5700, 1450], [2500, 200, 1150], 58, { eye: true }),
    cam(id, 'מטבח ופינת אוכל', [13100, 1300, 1550], [9300, 5700, 1000], 60, { eye: true }),
    cam(id, 'חדר הורים', best?.pos ?? [14000, 5900, 1500], best?.target ?? [16400, 500, 1100], best?.fov ?? 62, { eye: true }),
    cam(id, 'מרפסת ובריכה', [-2500, -13000, 1700], [9000, -2000, 1300], 55),
    cam(id, 'מבט על הבית – ללא גג', [9000, -17000, 18000], [9000, 4500, 0], 42),
    cam(id, 'שקיעה מול הים', [3000, 3600, 1350], [3200, -30000, 2500], 55, { eye: true, hour: 18.45 }),
  ];
  return b.d;
}
