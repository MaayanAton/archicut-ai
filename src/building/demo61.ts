// Version 6.1 demonstration: a family house in its street. It shows what 6.1 added, in one project that can be changed:
// pocket doors, a barrel vault with skylights and a glass end, a glass dome over a curved stair of floating steps, a
// ceiling with hidden light, light under the cabinets, a spa tub and a fire table on the deck, a garden and neighbours.
// All sizes are invented sample values for learning the app; this is not an approved plan and not taken from any exercise.

import { type Vec2, v2 } from '../geometry/vec';
import { richFinish } from '../materials/finish';
import { AROUND_USUAL } from './around61';
import { B4 } from './demo4';
import { inDetail } from './designItem';
import { newBeam, newRoof, newSlab, newStair, richFloor, richWall } from './factories';
import { furnishRoom } from './furnish6';
import { newLevel } from './migrate';
import { buildModel } from './model';
import { ROOF_GLASS } from './roofGlass';
import { roomUseOf } from './roomUse';
import { STAIR_LOOKS } from './stairTools';
import { applyStyle } from './styles6';
import type { BuildingData, Finish, FloorFinish, SavedCamera } from './types';
import { roomViews } from './viewpoints';

export const DEMO61_FAMILY_NAME = 'הדגמה 6.1: בית משפחה עם גג מעוגל וכיפת זכוכית';

type Id = () => string;

const R = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
const floor = (m: string, o: Partial<FloorFinish> = {}): FloorFinish => ({ ...richFloor(m), ...o });
const cam = (id: Id, name: string, pos: [number, number, number], target: [number, number, number], fov: number, o: Partial<SavedCamera> = {}): SavedCamera => ({ id: id(), name, pos, target, fov, ...o });

export function demoFamilyHouse(id: Id): BuildingData {
  const b = new B4(id);
  const G = b.L, g = b.d.levels[0];
  g.name = 'קומת הקרקע';
  g.ceilingHeight = 2900;
  g.slabThickness = 300;
  const U = id(), up = { ...newLevel(U, 'קומה א׳', 3200, 'upper'), ceilingHeight: 2700, slabThickness: 300 };
  b.d.levels.push(up);
  b.d.groundLevel = -150;
  b.d.lot = R(-5000, -12000, 20000, 15500);

  // ---- ground floor: the house of 10.00 × 10.00 m, and to the east a lower wing of 5.00 × 5.60 m for the kitchen ----
  const white = richWall('shlicht', '#f4f1ea'), dark = '#2f3236';
  const out = (a: Vec2, c: Vec2) => b.wall(a, c, { t: 250, kind: 'exterior' });
  const outer = [
    out(v2(125, 125), v2(14875, 125)), out(v2(14875, 125), v2(14875, 5475)), out(v2(14875, 5475), v2(9875, 5475)),
    out(v2(9875, 5475), v2(9875, 9875)), out(v2(9875, 9875), v2(125, 9875)), out(v2(125, 9875), v2(125, 125)),
  ];
  b.outside(outer, white);
  for (const i of [1, 2]) outer[i].right = richWall('wood-slats');
  // The entrance: a strip of wood from the ground to the roof, with the door, a canopy and the tall window of the stair.
  const entrance = { from: v2(7200, 9875), to: v2(5100, 9875), name: 'חיפוי עץ בכניסה' };
  b.zone(outer[4], 'R', richWall('wood-slats'), entrance);
  const inner = { t: 120 };
  b.wall(v2(125, 5500), v2(9875, 5500), inner);
  b.wall(v2(2900, 5500), v2(2900, 9875), inner);
  b.wall(v2(7100, 5500), v2(7100, 9875), inner);
  b.wall(v2(7100, 7540), v2(9875, 7540), inner);
  // The east wall of the upper floor stands on a beam, between the table and the kitchen.
  b.d.beams.push({ ...newBeam(id(), G, v2(9875, 250), v2(9875, 5350)), w: 250, h: 350, color: '#f4f1ea' });

  b.preset(v2(3250, 125), 'win-vitrine-slim', { width: 4500, height: 2500 });
  b.preset(v2(8350, 125), 'door-sliding-4', { width: 2600, height: 2500 });
  b.preset(v2(12300, 125), 'win-panoramic', { width: 2600, height: 1500, sill: 950 });
  b.preset(v2(14875, 2500), 'win-sliding', { width: 1800, height: 1000, sill: 1150, color: dark });
  b.preset(v2(6150, 9875), 'door-pivot', { toward: v2(6150, 9000) });
  b.preset(v2(1550, 9875), 'win-panoramic', { width: 1900, height: 1500, sill: 800 });
  b.preset(v2(8500, 9875), 'win-bath-textured', { width: 900, color: dark });
  b.preset(v2(9875, 6500), 'win-rect', { width: 800, height: 700, sill: 1500, color: dark });
  b.preset(v2(6200, 5500), 'pass-rect', { width: 1500, height: 2400 });
  // Doors that slide into the wall: two leaves of glass to the study, single ones to the bathroom and the laundry.
  b.preset(v2(1545, 5500), 'door-pocket-double-glass', { width: 1200, height: 2300 });
  b.preset(v2(7100, 8350), 'door-pocket', { width: 800, hinge: 'end' });
  b.preset(v2(8800, 5500), 'door-pocket', { width: 800, hinge: 'start' });

  b.manual('סלון', R(250, 250, 6900, 5440), 'parquet');
  b.manual('פינת אוכל', R(6900, 250, 9875, 5440), 'parquet');
  b.manual('מטבח', R(9875, 250, 14750, 5350), 'parquet');
  b.room('חדר עבודה', v2(1500, 7700), 'parquet');
  b.room('מבואת כניסה ומדרגות', v2(6300, 7700), 'marble');
  b.room('חדר רחצה אורחים', v2(8500, 8700), 'ceramic');
  b.room('חדר כביסה', v2(8500, 6500), 'ceramic');

  // ---- the stair: half a turn of floating steps, with light under each and a railing of glass ----
  b.d.stairs.push({
    ...newStair(id(), b.d, g, v2(5040, 6155), 180), ...STAIR_LOOKS.find((l) => l.id === 'float')!.look(),
    form: 'curved', sweep: 180, radius: 1000, width: 1000, risers: 19, turn: 'right', led: { on: true, dim: 0.6, temp: 'warm' },
  });

  // ---- upper floor ----
  const high = b.rect(0, 0, 10000, 10000, 250, 'new', U), iu = { t: 120, level: U };
  b.outside(high, white);
  b.zone(high[2], 'R', richWall('wood-slats'), entrance);
  b.wall(v2(125, 5500), v2(9875, 5500), iu);
  b.wall(v2(5960, 125), v2(5960, 5500), iu);
  b.wall(v2(2900, 5500), v2(2900, 9875), iu);
  b.wall(v2(7100, 5500), v2(7100, 9875), iu);
  const on = { level: U };
  b.preset(v2(2900, 125), 'door-sliding-4', { width: 3200, height: 2300, ...on });
  b.preset(v2(125, 2800), 'win-panoramic', { width: 2400, height: 1400, sill: 900, ...on });
  b.preset(v2(7900, 125), 'win-sliding', { width: 1800, height: 1400, sill: 850, color: dark, ...on });
  b.preset(v2(9875, 2700), 'win-rect', { width: 1200, color: dark, ...on });
  b.preset(v2(1500, 9875), 'win-bath-textured', { width: 1000, color: dark, ...on });
  b.preset(v2(6150, 9875), 'win-tall', { width: 1100, height: 2000, sill: 350, color: dark, ...on });
  b.preset(v2(8500, 9875), 'win-bath-textured', { width: 1000, color: dark, ...on });
  b.preset(v2(5450, 5500), 'door-white', { toward: v2(5450, 4500), hinge: 'end', ...on });
  b.preset(v2(6600, 5500), 'door-white', { toward: v2(6600, 4500), ...on });
  b.preset(v2(1900, 5500), 'door-pocket-wood', { width: 800, hinge: 'start', ...on });
  b.preset(v2(7100, 8350), 'door-pocket', { width: 800, hinge: 'end', ...on });
  b.room('חדר הורים', v2(3000, 2800), 'parquet', { levelId: U });
  b.room('חדר ילדים', v2(7900, 2800), 'parquet', { levelId: U });
  b.room('חדר רחצה הורים', v2(1500, 7700), 'ceramic', { levelId: U });
  b.room('מבואה עליונה', v2(6300, 7700), 'parquet', { levelId: U });
  b.room('חדר רחצה', v2(8500, 7700), 'ceramic', { levelId: U });
  b.d.slabs.push(newSlab(id(), U, 'balcony', R(900, -1500, 5400, 0), up));

  // ---- roofs: a vault over the bedrooms, a flat roof with a glass dome over the stair, a low one over the kitchen ----
  const light = (x: number, y: number, w = 1000, h = 1000) => ({ id: id(), kind: 'fixed' as const, x, y, w, h, color: '#4a4f55' });
  b.d.roofs.push(
    {
      ...newRoof(id(), U, R(0, 0, 10000, 5500), up), shape: 'gable', form: 'vault', radius: 3250, thickness: 220, overhang: 0, color: '#8d9297', finish: richFinish('roof-seam'),
      under: richFinish('wood-ceiling'), glass: { ...ROOF_GLASS, part: 'end1', share: 0.42, bar: '#2b2e31', barW: 50, stepA: 850, stepB: 900 },
      windows: [light(0.53, 0.74), light(0.7, 0.74), light(0.86, 0.74)],
    },
    { ...newRoof(id(), U, R(0, 5500, 10000, 10000), up), form: 'dome', radius: 1650, thickness: 300, color: '#eeebe4', openBelow: true, glass: { ...ROOF_GLASS, part: 'all', share: 1, bar: '#e9eaeb', barW: 50, stepA: 700, stepB: 900 } },
    { ...newRoof(id(), G, R(10000, 0, 15000, 5600), g), thickness: 250, parapet: 250, color: '#eeebe4', windows: [light(0.48, 0.34, 1200, 900), light(0.48, 0.62, 1200, 900)] },
  );

  // ---- furniture of the open floor: the sitting group looks at the garden and the television ----
  b.item('sofa-3', 4750, 2650, -90);
  b.item('armchair-modern', 3150, 4450, 8);
  b.item('coffee-table', 3350, 2650, 90);
  b.item('rug', 3500, 2650, 90, { w: 3200, d: 2400 });
  b.item('tv-unit', 480, 2650, 90, { opt: { led: 'under' } });
  b.item('tv', 292, 2650, 90, { elev: 950 });
  b.item('lamp-floor', 5440, 1620, -30);
  b.item('side-table', 4800, 4150, 0);
  b.item('lamp-table', 4800, 4150, 0, { elev: 550 });
  b.item('plant-large', 560, 560, 0, { w: 600, d: 600 });
  b.item('plant-snake', 520, 4250);
  b.item('curtain-sheer', 3250, 375, 180, { w: 4700, h: 2800, opt: { open: 78 } });
  b.item('dining-table', 8350, 2750, 0, { w: 2200, d: 1000 });
  for (const x of [7650, 8350, 9050]) { b.item('dining-chair', x, 2050, 180); b.item('dining-chair', x, 3450, 0); }
  b.item('linear-pendant', 8350, 2750, 0, { elev: 1700, h: 1200 });
  b.item('flowers-vase', 8350, 2750, 0, { elev: 750 });
  b.item('kitchen-straight', 14450, 2500, -90, { w: 3800, opt: { upper: 'none', led: 'foot' } });
  b.item('fridge-double', 11500, 4990, 0);
  b.item('kitchen-tall', 12900, 5050, 0, { w: 1800 });
  b.item('island', 12250, 2300, 90, { w: 2400, d: 1000, opt: { led: 'both' } });
  for (const y of [1600, 2300, 3000]) b.item('bar-stool', 11450, y, 90);
  b.item('island-pendants', 12250, 2300, 90, { w: 1800 });
  for (const [x, y] of [[1400, 1100], [1400, 4300], [5800, 1100], [5800, 4300], [10900, 900], [13700, 900], [10900, 4300], [13700, 4300]]) b.item('downlight', x, y, 0, { elev: 2880 });
  b.item('sideboard', 6845, 7210, -90, { w: 1200, d: 380 });
  b.item('mirror-deco', 7018, 7210, -90);
  b.item('vase', 6850, 6900, -90, { elev: 800 });
  // (It hangs from the top of the glass dome.)
  b.item('ring-chandelier', 5000, 7750, 0, { elev: 5300, h: 2450 });
  b.item('washer', 7470, 7170, 0);
  b.item('dryer', 8080, 7170, 0);
  b.item('kitchen-base', 9100, 7170, 0, { w: 1200 });
  b.item('pantry', 7470, 6050, 90);
  b.item('plant-snake', 6800, 9500, 0, { level: U });

  // ---- on the deck ----
  b.floorZone('דק עץ', R(0, -4200, 15000, 0), floor('deck-wood'));
  b.item('garden-sofa', 3000, -1500, 0);
  b.item('garden-armchair', 1300, -2900, 90);
  b.item('garden-armchair', 4700, -2900, -90);
  b.item('fire-table', 3000, -3000);
  b.item('pergola-yard', 8350, -2000, 0, { w: 4200, d: 3200 });
  b.item('garden-table', 8350, -2000, 0);
  for (const x of [7800, 8900]) { b.item('dining-chair', x, -1350, 0, { mats: ['fw-teak'] }); b.item('dining-chair', x, -2650, 180, { mats: ['fw-teak'] }); }
  b.item('jacuzzi-round', 12900, -2200);
  b.item('jacuzzi-steps', 12900, -3620, 0);
  b.item('planter-box', 14500, -450, 0, { w: 900 });
  b.item('planter-box', 11200, -450, 0);
  for (const x of [600, 5700, 14700]) b.item('out-updown', x, -70, 0);
  for (const x of [-400, 15400]) b.item('outdoor-lamp', x, -4000);
  b.item('canopy', 6150, 10600, 180, { w: 2100, elev: 2450 });
  for (const x of [4650, 7650]) b.item('out-updown', x, 10070, 180);

  // ---- the other rooms furnished by the app, everything in one style, and then the finishes of this house ----
  let d = b.d, m = buildModel(d);
  const open = new Set(['סלון', 'פינת אוכל', 'מטבח', 'מבואת כניסה ומדרגות', 'מבואה עליונה']);
  for (const r of d.rooms) if (!open.has(r.name)) d = furnishRoom(d, m, r.id, roomUseOf(r.name), 'natural').data;
  m = buildModel(d);
  d = applyStyle(d, m, d.rooms.map((r) => r.id), 'natural').data;
  const room = (name: string) => d.rooms.find((r) => r.name === name)!;
  const plain: Finish = richWall('plaster', '#f6f3ec');
  for (const name of ['סלון', 'פינת אוכל', 'מטבח']) room(name).ceiling = { finish: plain, drop: 0, beams: 0, beamW: 150, beamH: 200, beamDir: 0, beamColor: '#7a5233' };
  room('סלון').ceiling = { ...room('סלון').ceiling!, drop: 60, cove: { kind: 'border', band: 550, depth: 140, on: true, dim: 0.8, temp: 'warm' } };
  for (const f of d.furniture) if (/^bed-(king|queen|double)$/.test(f.kind)) f.opt = { ...f.opt, led: 'under' };
  d = inDetail(d); // what was placed by hand, like what the app furnished

  // ---- view, surroundings, drawings ----
  d.viz = { landscape: 'hills', viewDir: -90, hour: 16.6, day: 130, lat: 32, clouds: 0.3 };
  d.measureView = { outer: true, chain: true };
  b.d = d;
  b.section('A', v2(4300, -7000), v2(4300, 14000), -1, 16000);
  b.section('B', v2(-3000, 2700), v2(18000, 2700), 1, 14000);
  b.elevations(['south', 'north', 'east', 'west']);
  b.sheet('גיליון 1 – תוכניות, חתכים וחזיתות', 'A1', 'בית משפחה עם גג מעוגל – הדגמה לימודית');
  d = b.d;
  // (Last, because working out the neighbourhood takes a while; the sheet shows it behind the sections.)
  d.around = { ...AROUND_USUAL, on: true, kind: 'villas', size: 1, side: 90, seed: 4, garden: true, look: 'flowers' };
  for (const i of d.sheets[0].items) if (i.type === 'section') i.behind = true;
  const best = (name: string, title: string, or: SavedCamera): SavedCamera => {
    const v = roomViews(d, m, room(name).id, 1)[0];
    return v ? cam(id, title, v.pos, v.target, v.fov, { eye: true }) : or;
  };
  d.cameras = [
    best('סלון', 'הסלון מול הגינה', cam(id, 'הסלון מול הגינה', [6500, 5000, 1500], [1500, 500, 1100], 60, { eye: true })),
    cam(id, 'המדרגות מתחת לכיפת הזכוכית', [6700, 9500, 1600], [4200, 6500, 2300], 75, { eye: true }),
    best('מטבח', 'המטבח והאי', cam(id, 'המטבח והאי', [10300, 4900, 1500], [13900, 700, 1000], 62, { eye: true })),
    best('חדר הורים', 'חדר ההורים מתחת לקמרון', cam(id, 'חדר ההורים מתחת לקמרון', [5500, 600, 4700], [500, 4600, 4400], 65, { eye: true })),
    cam(id, 'המרפסת והג׳קוזי בשקיעה', [17200, -7600, 1650], [7600, -400, 1900], 52, { eye: true, hour: 18.7 }),
    cam(id, 'הבית מהגינה', [-2500, -11000, 1700], [7300, 2500, 2300], 52),
    cam(id, 'מבט מלמעלה', [17500, -15000, 13500], [6800, 4200, 1500], 42),
  ];
  return d;
}
