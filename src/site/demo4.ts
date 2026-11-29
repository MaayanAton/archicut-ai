// Version 4.0 site demonstration: "פארק עירוני מורחב" (90 × 60 m) with a monumental gate inspired by triumphal
// arches, a main axis, a fountain plaza, a playground, sports courts, a leisure hill with an amphitheatre, a water
// garden, toilets and a kiosk, an above-ground and an underground public shelter shown for illustration only,
// parking, topography, sections and a sheet. Every number is an invented sample value for trying the app: it is not
// a real design, not survey data, not taken from any course exercise, and nothing here is an engineering, safety or
// regulatory approval.

import { v2, type Vec2 } from '../geometry/vec';
import { makeElement } from './library';
import { emptySite } from './migrate';
import { buildSiteModel } from './section';
import { autoSheet } from './render/sheet';
import { richFinish } from '../materials/finish';
import type { SiteData, SiteElement, SiteGeom } from './types';

export const DEMO4_PARK_NAME = 'פארק עירוני מורחב עם שער מונומנטלי';

const R = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
const P = (...xy: number[]): Vec2[] => {
  const out: Vec2[] = [];
  for (let i = 0; i < xy.length; i += 2) out.push(v2(xy[i], xy[i + 1]));
  return out;
};
const ring = (cx: number, cy: number, r: number, n: number, a0 = 0): Vec2[] => Array.from({ length: n }, (_, i) => v2(Math.round(cx + r * Math.cos(a0 + (i * 2 * Math.PI) / n)), Math.round(cy + r * Math.sin(a0 + (i * 2 * Math.PI) / n))));

export function demoGrandParkData(ids: () => string): SiteData {
  const d = emptySite();
  const els: SiteElement[] = [];
  type O = Partial<SiteElement> & { params?: Record<string, number>; tex?: string };
  const add = (kind: string, geom: SiteGeom, o: O = {}) => {
    const e = makeElement(kind, geom, ids());
    const { params, tex, ...rest } = o;
    const finish = tex ? richFinish(tex) : e.finish;
    els.push({ ...e, ...(finish ? { finish, color: finish.color } : {}), ...rest, params: { ...e.params, ...(params ?? {}) } });
  };
  const area = (kind: string, pts: Vec2[], o: O = {}, curved = false) => add(kind, { type: 'area', pts, curved }, o);
  const line = (kind: string, pts: Vec2[], o: O = {}, curved = false) => add(kind, { type: 'line', pts, curved }, o);
  const pt = (kind: string, x: number, y: number, rot = 0, o: O = {}) => add(kind, { type: 'point', p: v2(x, y), rot }, o);

  // ---- lot, zones and fence ----
  area('lot', R(0, 0, 90000, 60000), { name: '' });
  area('zone', R(33000, 3200, 57000, 12000), { name: 'כיכר הכניסה' });
  area('zone', R(4000, 8000, 30000, 28000), { name: 'אזור משחקים' });
  area('zone', R(61000, 8000, 87000, 28000), { name: 'מגרשי ספורט' });
  area('zone', R(3000, 33000, 35000, 57500), { name: 'גבעת הפנאי' });
  area('zone', R(55000, 33000, 87000, 57500), { name: 'גן המים' });
  line('fence-wood', P(500, 600, 38900, 600));
  line('fence-wood', P(51100, 600, 89500, 600));
  line('fence-wood', P(500, 600, 500, 59500, 89500, 59500, 89500, 600));

  // ---- the monumental gate and the entrance plaza ----
  pt('gate-triumphal', 45000, 1900, 0, { name: 'שער הפארק', tex: 'travertine' });
  area('plaza', R(33000, 3200, 57000, 12000), { name: 'כיכר הכניסה', tex: 'paving-geo' });
  for (const x of [37000, 53000]) pt('shrub-bougainvillea', x, 4300);
  pt('sign-info', 40000, 5600);
  pt('info-pillar', 50000, 5600);
  pt('bike-shelter', 36500, 9000);
  pt('bin-recycle', 54500, 9300);
  for (const x of [43000, 44000, 45000, 46000, 47000]) pt('bollard', x, 11600);
  for (const x of [34500, 55500]) pt('bollard-light', x, 4000);
  for (const [x, y] of [[38000, 7500], [52000, 7500]]) { pt('tree-grate', x, y); pt('tree-olive', x, y, 0, { params: { dia: 5000, h: 5000 } }); }
  line('seat-wall', P(34000, 11400, 41000, 11400));
  line('seat-wall', P(49000, 11400, 56000, 11400));
  // Services: toilets, kiosk, an above-ground public shelter (illustration) and parking.
  pt('toilets', 62000, 5300, 0, { name: 'שירותים' });
  pt('kiosk', 67500, 5300, 0, { name: 'קיוסק' });
  for (const x of [60000, 61500, 63000, 64500, 66000, 67500, 69000]) pt('bamboo', x, 8000);
  pt('shelter-above', 24000, 5000, 0, { name: 'מקלט ציבורי (להמחשה)' });
  area('parking', R(71000, 1100, 89000, 9000), { name: 'חניה' });
  for (let i = 0; i < 6; i++) pt('parking-space', 73000 + i * 2700, 5000);
  line('curb', P(71000, 9000, 89000, 9000));

  // ---- main axis to the fountain plaza ----
  line('path', P(45000, 12000, 45000, 26500), { params: { width: 6000 }, tex: 'paving-stone' });
  for (let y = 14000; y <= 26000; y += 4000) { pt('tree-cypress', 41000, y); pt('tree-cypress', 49000, y); }
  for (const y of [16000, 24000]) { pt('lamp-double', 42400, y, 90); pt('lamp-double', 47600, y, 90); }
  for (const y of [18000, 22000]) { pt('bench-backless', 42500, y, 90); pt('bench-backless', 47500, y, -90); }
  line('hedge', P(40000, 13000, 40000, 26000), { params: { width: 700, h: 900 } });
  line('hedge', P(50000, 13000, 50000, 26000), { params: { width: 700, h: 900 } });
  area('plaza', ring(45000, 33000, 7500, 8, Math.PI / 8), { name: 'כיכר המזרקה', tex: 'paving-stone' });
  pt('fountain-tiered', 45000, 33000, 0, { params: { dia: 4500, h: 2600 } });
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    pt('bench-curved', 45000 + 5200 * Math.cos(a), 33000 + 5200 * Math.sin(a), (a * 180) / Math.PI + 90);
    area('ground-flowerbed', ring(45000 + 5600 * Math.cos(a - Math.PI / 4), 33000 + 5600 * Math.sin(a - Math.PI / 4), 900, 8));
  }
  for (const [x, y] of [[40600, 37500], [49400, 37500], [40600, 28500], [49400, 28500]]) pt('planter-round', x, y);

  // ---- paths to the zones ----
  line('path', P(38500, 32000, 31000, 29500, 25000, 27500), { params: { width: 3000 }, tex: 'pavers' }, true);
  line('path', P(51500, 32000, 59000, 29500, 65000, 27500), { params: { width: 3000 }, tex: 'pavers' }, true);
  line('path', P(45000, 40500, 44000, 45000, 45000, 49500), { params: { width: 3000 }, tex: 'pavers' }, true);
  line('path', P(44000, 45000, 36000, 46500, 28000, 50000), { params: { width: 2000 }, tex: 'paving-concrete' }, true);
  line('path', P(46000, 45500, 55000, 46000, 60000, 49000), { params: { width: 2000 }, tex: 'paving-concrete' }, true);
  line('path-stepping', P(12000, 30500, 16000, 33500, 20000, 35000));
  for (const [x, y] of [[33000, 30500], [57000, 30500], [42800, 44000], [36500, 47300], [54000, 46900], [25500, 29200], [64500, 29200]]) pt('lamp-garden', x, y);

  // ---- playground ----
  area('sport', R(6000, 10000, 27000, 25000), { name: 'משטח משחק', tex: 'rubber-safety' });
  area('ground-woodchips', R(7000, 11000, 12000, 20000));
  pt('swing', 9500, 13200);
  pt('swing', 9500, 17800);
  pt('slide', 15200, 13000, 90);
  pt('climbing-dome', 21000, 13200);
  pt('carousel', 24800, 13200);
  pt('sandbox', 15500, 21000);
  pt('shade-sail', 15500, 21000, 0, { params: { w: 7000, d: 6000 } });
  pt('seesaw', 21000, 19500);
  pt('spring-rider', 24000, 18800); pt('spring-rider', 25200, 18800, 30);
  pt('playhouse', 9500, 22800);
  pt('balance-beam', 21000, 23200);
  pt('trampoline', 25000, 23200);
  for (const y of [12500, 16500, 20500]) pt('bench', 28400, y, -90);
  pt('bin', 28400, 18500);
  pt('drink', 28400, 24000);
  for (const [x, y] of [[4800, 9500], [4800, 27000], [29000, 9500]]) pt('tree-jacaranda', x, y);
  for (const x of [8000, 14000, 20000, 26000]) pt('shrub-oleander', x, 8600);

  // ---- sports courts ----
  area('ground-synthetic', R(62000, 9000, 86000, 17500), { name: 'מגרש כדורגל קטן' });
  pt('football-goal', 62750, 13250, 90);
  pt('football-goal', 85250, 13250, -90);
  area('sport', R(62000, 19000, 80000, 27000), { name: 'מגרש כדורסל' });
  pt('basketball', 62900, 23000, -90);
  pt('basketball', 79100, 23000, 90);
  pt('pingpong', 83500, 20500, 90); pt('pingpong', 83500, 25000, 90);
  pt('pullup-bars', 59000, 12000, 90);
  pt('fitness', 59000, 16000, 90);
  for (const x of [66000, 72000, 78000]) pt('bench', x, 18250);
  for (const [x, y] of [[87800, 10000], [87800, 18000], [87800, 26000]]) pt('tree-pine', x, y, 0, { params: { dia: 6000, h: 10000, trunkH: 6000 } });
  // A dry garden between the axis and the courts.
  area('ground-pebbles', P(53000, 13000, 58000, 13000, 58000, 18000, 53000, 18000), { name: 'גן יבש' });
  for (const [x, y] of [[54500, 14200], [56800, 16700]]) pt('agave', x, y);
  for (const [x, y] of [[56500, 14000], [54200, 16800]]) pt('cactus', x, y);
  for (const [x, y] of [[55500, 15500], [57300, 15200], [53800, 15300]]) pt('grass-ornamental', x, y);
  // The underground public shelter (illustration): only its entrance stands above the lawn.
  area('lawn', P(51500, 19000, 60000, 19000, 60000, 27000, 51500, 27000));
  pt('shelter-under', 55500, 23000, 0, { name: 'מקלט תת־קרקעי (להמחשה)' });

  // ---- leisure hill: lawn, amphitheatre, picnic, groves ----
  area('lawn', P(3000, 33000, 34000, 33000, 35000, 41000, 34000, 57500, 3000, 57500), { name: 'מדשאת הגבעה' }, true);
  pt('amphitheater', 26000, 44000, 180);
  for (const [x, y] of [[8000, 51000], [12500, 55500]]) pt('tree-oak', x, y);
  for (const [x, y] of [[6000, 38000], [5500, 45000]]) pt('tree-pine', x, y);
  for (const [x, y] of [[30000, 36000], [33000, 39500], [31500, 54000], [27000, 55500]]) pt('tree-olive', x, y);
  for (const [x, y] of [[13000, 37500], [18000, 37000], [21000, 53500]]) pt('picnic-set', x, y, 15);
  pt('bbq', 16000, 40500);
  pt('umbrella', 13000, 37500);
  for (const [x, y] of [[10000, 42000], [11000, 47000]]) { pt('shrub-rosemary', x, y); pt('shrub-lavender', x + 1200, y + 300); }
  area('ground-cover', ring(19000, 47000, 2500, 10), { name: 'כיסוי קרקע' });
  for (const [x, y] of [[3800, 34500], [3800, 56500]]) pt('tree-citrus', x, y);

  // ---- water garden ----
  area('pond', P(66000, 42000, 71000, 40500, 77000, 41500, 79000, 45500, 76000, 49500, 69000, 49500, 66000, 46500), { params: { depth: 700 } }, true);
  pt('tree-willow', 80500, 48500);
  pt('tree-willow', 64500, 40500, 0, { params: { dia: 6000, h: 7000 } });
  line('water-channel', P(56000, 44500, 61000, 44500, 66000, 44500));
  pt('splash-pad', 59500, 38500);
  area('pool-kids', R(57000, 50500, 63000, 55500), { name: 'בריכת פעוטות' });
  for (const x of [57800, 59400, 61000, 62600]) pt('lounger', x, 56700, 180);
  pt('gazebo', 82000, 38500);
  pt('fountain-wall', 85500, 53500, -90);
  pt('pergola', 70000, 54500, 0, { params: { w: 6000, d: 4000, h: 2800 } });
  for (const x of [68500, 71500]) { pt('table', x, 54500); pt('chair-outdoor', x - 600, 53500, 180); pt('chair-outdoor', x + 600, 55500); }
  for (const [x, y] of [[66500, 51000], [74000, 51500], [78000, 39500]]) pt('bench', x, y);
  for (const [x, y] of [[57500, 35500], [63000, 34800], [86000, 35500], [86500, 45500]]) pt('tree-ficus', x, y, 0, { params: { dia: 7000, h: 7000 } });
  // North end of the axis: a gazebo with planters.
  pt('gazebo', 45000, 52500, 0, { params: { dia: 5000, h: 4200 } });
  for (const x of [42000, 48000]) pt('planter-box', x, 50000);
  for (const x of [41000, 49000]) pt('shrub-topiary', x, 52500);
  pt('fire-pit', 45000, 56500);
  for (const [x, y] of [[36000, 50000], [52000, 52500]]) pt('bench-tree', x, y);
  for (const [x, y] of [[36000, 50000], [52000, 52500]]) pt('tree-round', x, y, 0, { params: { dia: 5000, h: 6000 } });
  for (const [x, y] of [[38500, 58000], [51500, 58000], [33500, 58200], [56500, 58200]]) pt('shrub-boxwood', x, y);

  // ---- annotation ----
  add('dim', { type: 'dim', a: v2(0, 0), b: v2(90000, 0), offset: -2200 });
  add('dim', { type: 'dim', a: v2(0, 0), b: v2(0, 60000), offset: 2200 });
  pt('text', 22000, 61800, 0, { name: 'פרויקט הדגמה – נתונים לדוגמה בלבד. המקלטים מוצגים להמחשה בלבד.', params: { size: 3.5 } });

  d.elements = els;

  // ---- topography: manual sample points (not a survey) rising gently to the north, and the leisure hill ----
  const hp = (x: number, y: number, z: number, note: string) => ({ id: ids(), p: v2(x, y), z, source: 'manual' as const, note });
  d.terrain = {
    ...d.terrain,
    base: 0,
    points: [
      hp(45000, 1500, 0, 'מפלס הכניסה (הדגמה)'),
      hp(5000, 5000, 0, 'נתון הדגמה'), hp(85000, 5000, 0, 'נתון הדגמה'),
      hp(5000, 30000, 400, 'נתון הדגמה'), hp(45000, 30000, 300, 'נתון הדגמה'), hp(85000, 30000, 300, 'נתון הדגמה'),
      hp(5000, 57000, 1200, 'נתון הדגמה'), hp(45000, 57000, 1000, 'נתון הדגמה'), hp(85000, 57000, 1500, 'נתון הדגמה'),
    ],
    mounds: [{ id: ids(), c: v2(15000, 46000), r: 9000, h: 2500 }],
    contourStep: 250,
    showContours: true,
    showPoints: true,
  };

  d.sections = [
    { id: ids(), label: 'A', mode: 'section', a: v2(45000, -2000), b: v2(45000, 62000), side: 1, depth: 9000, showDims: true, showLevels: true },
    { id: ids(), label: 'B', mode: 'section', a: v2(-2000, 13250), b: v2(92000, 13250), side: 1, depth: 9000, showDims: true, showLevels: true },
    { id: ids(), label: 'C', mode: 'section', a: v2(-2000, 46000), b: v2(92000, 46000), side: -1, depth: 9000, showDims: true, showLevels: true },
    { id: ids(), label: 'חזית דרומית', mode: 'elevation', a: v2(0, -4000), b: v2(90000, -4000), side: 1, depth: 64000, showDims: true, showLevels: true },
  ];
  d.info = { projectTitle: `${DEMO4_PARK_NAME} (הדגמה)`, student: '', course: '', lecturer: '', institution: '', date: '', sheetNo: '1' };

  const model = buildSiteModel(d);
  d.sheets = [autoSheet(d, model, { id: ids(), name: 'גיליון הגשה לדוגמה', paper: 'A1', orientation: 'landscape', blackWhite: false, frame: true, ruler: true }, ids, '')];
  return d;
}
