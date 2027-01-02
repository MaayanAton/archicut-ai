// Version 4.0 educational demonstrations for the building module: a modern apartment with a study ממ״ד, a luxury
// house with an arched entrance, columns, claddings, a stair and a garden, and a materials showroom. All sizes are
// invented sample values for learning the app. They are not approved plans, not taken from any course exercise, and
// the ממ״ד is a study illustration only (see SAFE_ROOM_NOTE): it is not a certified or buildable design.

import { type Vec2, v2 } from '../geometry/vec';
import type { BuildingData, CeilingDesign, Finish, FloorFinish, Furniture, Opening, Room, Wall } from './types';
import { newLevel } from './migrate';
import { newFloorZone, newRoof, newSlab, newStair, newWallZone, presetOpening, richFloor, richWall } from './factories';
import { OPENING_PRESETS } from './openings';
import { applyRoomFinish } from './design';
import { buildModel } from './model';
import { B } from './demo';
import { richFinish } from '../materials/finish';
import { STAIR_LOOKS } from './stairTools';

export const DEMO4_APARTMENT_NAME = 'הדגמה 4.0: דירה מודרנית עם ממ״ד';
export const DEMO4_HOUSE_NAME = 'הדגמה 4.0: בית יוקרה עם כניסה מקושתת';
export const DEMO4_SHOWROOM_NAME = 'הדגמה 4.0: תצוגת חומרים וטקסטורות';

type Id = () => string;

const R = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
const floor = (m: string, o: Partial<FloorFinish> = {}): FloorFinish => ({ ...richFloor(m), ...o });
const ceiling = (m: string, o: Partial<CeilingDesign> = {}): CeilingDesign => ({ finish: richWall(m), drop: 0, beams: 0, beamW: 150, beamH: 200, beamDir: 0, beamColor: '#7a5233', ...o });

/** The 4.0 builder: designed openings, wall zones, floor zones and finishes of whole rooms. */
export class B4 extends B {
  /** An opening of a designed preset centred at p on the nearest wall; doors swing towards `toward`. */
  preset(p: Vec2, presetId: string, o: { toward?: Vec2; hinge?: 'start' | 'end'; level?: string } & Partial<Opening> = {}): Opening {
    const { toward, hinge, level, ...rest } = o;
    const pr = OPENING_PRESETS.find((x) => x.id === presetId);
    if (!pr) throw new Error(`demo: no preset ${presetId}`);
    const { w, s } = this.at(p, level ?? this.L);
    const op = { ...presetOpening(this.id(), w.id, pr, Math.round(s), { side: this.sideOf(w, toward), hinge, phase: w.phase }), ...rest };
    this.d.openings.push(op);
    return op;
  }
  /** A partial finish on one face of a wall, given by world x or y limits along the wall (null = to the end). */
  zone(w: Wall, side: 'L' | 'R', finish: Finish, o: { from?: Vec2; to?: Vec2; z0?: number; z1?: number | null; name?: string } = {}) {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
    const along = (p: Vec2) => Math.round((p.x - w.a.x) * ux + (p.y - w.a.y) * uy);
    let s0 = o.from ? along(o.from) : null, s1 = o.to ? along(o.to) : null;
    if (s0 !== null && s1 !== null && s0 > s1) [s0, s1] = [s1, s0];
    (w.zones ??= []).push(newWallZone(this.id(), side, finish, { s0, s1, z0: o.z0 ?? 0, z1: o.z1 === undefined ? null : o.z1, ...(o.name ? { name: o.name } : {}) }));
  }
  floorZone(name: string, pts: Vec2[], f: FloorFinish, level = this.L) {
    (this.d.floorZones ??= []).push(newFloorZone(this.id(), level, pts, f, name));
  }
  /** Every face of a room gets the finish (tiles in a bathroom), through the same code as the "apply to the room's walls" button. */
  roomFaces(room: Room, f: Finish) {
    this.d = applyRoomFinish(this.d, buildModel(this.d, 'proposed'), room, f, { kind: 'face' }).data;
  }
  /** The exterior face of the four outside walls of a level (rectWalls go counter-clockwise, so outside is on the right). */
  outside(ws: Wall[], f: Finish) { for (const w of ws) w.right = structuredClone(f); }
  item(kind: string, x: number, y: number, rot = 0, o: Partial<Furniture> & { level?: string } = {}): Furniture { return this.furn(kind, x, y, rot, o); }
  text(p: Vec2, text: string, size = 3, level = this.L) { this.d.annotations.push({ id: this.id(), levelId: level, type: 'text', p, text, size }); }
}

// ------------------------------------------------------------------ 1. modern apartment with a study ממ״ד (96 m² gross)

export function demoModernApartment(id: Id): BuildingData {
  const b = new B4(id);
  b.d.levels[0].name = 'קומת הדירה';
  // Outside 12.00 × 8.00 m. Exterior walls 25 cm (outer faces at 0 and 12.00 / 8.00), interior walls 10 cm.
  const ext = b.rect(0, 0, 12000, 8000, 250);
  b.outside(ext, richWall('plaster', '#ece7dd'));
  const w1 = b.wall(v2(125, 4300), v2(4150, 4300));
  // The ממ״ד (study illustration): walls of 30 cm on its three inner sides, a protected door and window, a vent.
  const ms = b.wall(v2(4150, 4300), v2(6950, 4300), { t: 300 });
  const mw = b.wall(v2(4150, 4300), v2(4150, 7875), { t: 300 });
  const me = b.wall(v2(6950, 4300), v2(6950, 7875), { t: 300 });
  for (const w of [ms, mw, me]) w.core = '#bdbab3';
  b.wall(v2(6950, 4300), v2(11875, 4300));
  const wb = b.wall(v2(9000, 4300), v2(9000, 7875));

  // Doors.
  b.preset(v2(125, 3200), 'door-entry-deco', { toward: v2(1000, 3200), hinge: 'end' });
  b.preset(v2(3500, 4300), 'door-white', { toward: v2(3500, 5000), hinge: 'end' });
  b.preset(v2(4700, 4300), 'door-protected', { toward: v2(4700, 3000), hinge: 'start' });
  b.preset(v2(7600, 4300), 'door-white', { toward: v2(7600, 5000) });
  b.preset(v2(9600, 4300), 'door-white', { toward: v2(9600, 5000) });
  // Windows.
  b.preset(v2(3000, 125), 'win-panoramic');
  b.preset(v2(6400, 125), 'win-sliding');
  b.preset(v2(10000, 125), 'win-rect', { width: 1200, height: 1100, sill: 1050 });
  b.preset(v2(2100, 7875), 'win-rect', { width: 1400 });
  b.preset(v2(5550, 7875), 'win-rect', { width: 800, height: 800, sill: 1100, variant: 'protected', color: '#5d6166', preset: undefined });
  b.preset(v2(7500, 7875), 'win-rect', { width: 600, height: 700, sill: 1500 });
  b.preset(v2(10400, 7875), 'win-rect', { width: 1200 });

  // Rooms. The living space is one room; the kitchen part has its own floor zone.
  const living = b.room('סלון, פינת אוכל ומטבח', v2(3000, 2000), 'parquet', { floor: floor('oak-natural', { layout: 'herringbone' }), ceiling: ceiling('gypsum', { drop: 120 }) });
  b.floorZone('מטבח', R(8200, 250, 11750, 4250), floor('tile-concretelook'));
  b.room('חדר שינה הורים', v2(2100, 6000), 'parquet', { floor: floor('oak-light', { layout: 'chevron' }), ceiling: ceiling('wood-ceiling') });
  b.room('ממ״ד (להמחשה)', v2(5550, 6100), 'porcelain', { safeRoom: true, floor: { material: 'tile-gray-light', color: '#cfccc4', tileW: 600, tileH: 600, angle: 0, v: 4, grout: '#a9a59c', groutW: 2, layout: 'grid' } });
  const bath = b.room('חדר רחצה', v2(8000, 6000), 'ceramic', { floor: floor('tile-hex') });
  b.room('חדר ילדים', v2(10400, 6000), 'laminate', { floor: floor('laminate-oak') });
  void living;

  // Wall design: a slatted wood wall behind the sideboard, metro tiles behind the kitchen, wallpapers in the bedrooms.
  w1.right = richWall('wood-slats');
  ms.right = richWall('paint-satin', '#e4ddd1');
  b.zone(ext[1], 'L', richWall('tile-metro'), { from: v2(11875, 250), to: v2(11875, 4250), z0: 900, z1: 1500, name: 'חיפוי מטבח' });
  b.zone(ext[2], 'L', richWall('wp-luxury'), { from: v2(3100, 7875), to: v2(1100, 7875), name: 'טפט מאחורי המיטה' });
  wb.right = richWall('wp-kids');
  mw.right = richWall('paint', '#f1efe9'); me.left = richWall('paint', '#f1efe9'); ms.left = richWall('paint', '#f1efe9');
  b.roomFaces(bath, richWall('tile-marblelook'));

  // Living and dining.
  b.item('sofa-modular', 5800, 2000, 180, { mats: ['boucle', 'fabric'] });
  b.item('rug-round', 5800, 2800);
  b.item('coffee-oval', 5800, 3050);
  b.item('tv-unit', 6100, 3925, 0);
  b.item('led-strip', 6100, 4130, 0, { elev: 2300 });
  b.item('side-table', 3950, 2000);
  b.item('lamp-table', 3950, 2000, 0, { elev: 550 });
  b.item('sideboard', 2000, 4020, 0, { mats: ['walnut', 'brass'] });
  b.item('wall-art', 2000, 4234, 0);
  b.item('plant-large', 700, 700);
  b.item('dining-oval', 2700, 2000);
  for (const x of [2100, 2700, 3300]) { b.item('dining-chair-uph', x, 1270, 180); b.item('dining-chair-uph', x, 2730, 0); }
  b.item('pendant', 2300, 2000); b.item('pendant', 3100, 2000);
  for (const [x, y] of [[5000, 1000], [6600, 1000], [5000, 3300], [6600, 3300]]) b.item('downlight', x, y);
  // Kitchen along the east wall, with an island and stools.
  b.item('fridge-double', 11385, 705, -90);
  b.item('kitchen-straight', 11445, 2700, -90, { w: 3000 });
  b.item('hood', 11495, 2700, -90);
  b.item('island', 9600, 2300, 90);
  b.item('island-pendants', 9600, 2300, 90);
  for (const y of [1700, 2300, 2900]) b.item('bar-stool', 8850, y);
  // Parents' bedroom.
  b.item('bed-queen', 2100, 6730, 0, { mats: ['linen', 'oak-natural'] });
  b.item('nightstand', 1090, 7545); b.item('nightstand', 3110, 7545);
  b.item('pendant', 1090, 7545); b.item('pendant', 3110, 7545);
  b.item('wardrobe-sliding', 1500, 4680, 180);
  // The ממ״ד as a study room (it stays usable as a small room).
  b.item('bed-single', 5305, 7200, 90);
  b.item('safe-sign', 4312, 6100, 90, { elev: 1500 });
  b.item('safe-vent', 6400, 7623, 0);
  b.item('desk', 6100, 4755, 180);
  b.item('chair', 6100, 5300, 0);
  // Bathroom.
  b.item('shower-rect', 8345, 7345, 0);
  b.item('toilet-wall', 7375, 6300, 90);
  b.item('basin-double', 8695, 5900, -90);
  b.item('mirror-lit', 8925, 5900, -90);
  b.item('towel-rail', 7145, 5600, 90);
  // Children's room.
  b.item('bed-kids', 9550, 6795, 0);
  b.item('desk-computer', 11395, 6250, -90);
  b.item('office-chair', 10700, 6250, 90);
  b.item('wardrobe', 10930, 4665, 180, { w: 1600 });
  b.item('ceiling-flush', 10400, 6000);

  b.section('A', v2(5500, -1500), v2(5500, 9500), 1, 15000);
  b.section('B', v2(-1500, 6000), v2(13500, 6000), -1, 9000);
  b.elevations(['south']);
  b.sheet('גיליון 1 – תוכנית, חתכים וחזית', 'A1', 'דירה מודרנית עם ממ״ד – הדגמה לימודית');
  return b.d;
}

// ------------------------------------------------------------------ 2. luxury house with an arched entrance and a garden

export function demoLuxuryHouse(id: Id): BuildingData {
  const b = new B4(id);
  const G = b.L;
  const g = b.d.levels[0];
  g.ceilingHeight = 3200;
  g.slabThickness = 300;
  const U = id();
  b.d.levels.push({ ...newLevel(U, 'קומה א׳', 3500, 'upper'), ceilingHeight: 2900, slabThickness: 250 });
  const upper = b.d.levels[1];
  b.d.groundLevel = 0;
  b.d.lot = R(-7000, -9000, 21000, 16000);

  // ---- ground floor: outside 14.00 × 10.00 m, stone-clad walls of 30 cm ----
  const ext = b.rect(0, 0, 14000, 10000, 300, 'new', G);
  b.outside(ext, richWall('travertine'));
  const g1 = b.wall(v2(7000, 150), v2(7000, 9850), { t: 150 });
  const g2 = b.wall(v2(7000, 4500), v2(13850, 4500), { t: 150 });
  b.wall(v2(12300, 150), v2(12300, 2200));
  b.wall(v2(12300, 2200), v2(13850, 2200));

  b.preset(v2(9500, 150), 'door-arched-double', { toward: v2(9500, 1500) });
  b.preset(v2(8000, 150), 'win-tall'); b.preset(v2(11000, 150), 'win-tall');
  for (const x of [1500, 3600, 5700]) b.preset(v2(x, 150), 'win-arched-grid');
  b.preset(v2(150, 1500), 'win-tall'); b.preset(v2(150, 4200), 'win-tall');
  b.preset(v2(150, 7500), 'door-sliding-glass');
  b.preset(v2(2000, 9850), 'win-arched'); b.preset(v2(5000, 9850), 'win-arched');
  b.preset(v2(7000, 2500), 'pass-deco');
  b.preset(v2(7000, 6500), 'pass-arch');
  b.preset(v2(7500, 4500), 'door-white', { toward: v2(7500, 5500), hinge: 'start' });
  b.preset(v2(12300, 1300), 'door-white', { toward: v2(13000, 1300) });
  b.preset(v2(13000, 150), 'win-rect', { width: 600, height: 700, sill: 1500 });
  b.preset(v2(13850, 3300), 'win-rect', { width: 1000 });
  b.preset(v2(9000, 9850), 'win-rect', { width: 1600, height: 1300, sill: 1000 });
  b.preset(v2(12000, 9850), 'win-rect', { width: 1600, height: 1300, sill: 1000 });
  b.preset(v2(13850, 7000), 'win-rect', { width: 1200 });

  const stair = { ...newStair(id(), b.d, g, v2(12900, 3900), 180), risers: 20, going: 260, width: 1000, color: '#e2dccf', material: 'travertine', ...STAIR_LOOKS.find((l) => l.id === 'marble')!.look(), treadFin: richFinish('travertine') };
  b.d.stairs.push(stair);

  b.manual('סלון', R(300, 300, 6925, 5400), 'parquet', { floor: floor('oak-natural', { layout: 'herringbone' }), ceiling: ceiling('gypsum', { beams: 5, beamW: 180, beamH: 250, beamDir: 90 }) });
  b.manual('פינת אוכל', R(300, 5400, 6925, 9700), 'parquet', { floor: floor('oak-natural', { layout: 'herringbone' }), ceiling: ceiling('wood-ceiling') });
  b.room('מבואת כניסה ומדרגות', v2(9500, 1500), 'marble', { floor: floor('marble-white') });
  const wc = b.room('שירותי אורחים', v2(13000, 1200), 'ceramic', { floor: floor('terrazzo-chips') });
  b.room('מטבח', v2(10500, 7000), 'porcelain', { floor: floor('tile-concretelook') });

  // Interior design: marble behind the fireplace, a classic wallpaper over wooden panels in the dining area, slats in
  // the hall, metro tiles behind the kitchen, mosaic in the guest toilet.
  b.zone(ext[3], 'L', richWall('marble-cladding'), { from: v2(150, 1900), to: v2(150, 3800), name: 'חיפוי קמין' });
  b.zone(ext[2], 'L', richWall('wp-classic'), { from: v2(6925, 9850), to: v2(300, 9850), name: 'טפט פינת אוכל' });
  b.zone(ext[2], 'L', richWall('panels'), { from: v2(6925, 9850), to: v2(300, 9850), z1: 1000, name: 'פנלים' });
  b.zone(g1, 'R', richWall('wood-slats'), { from: v2(7000, 300), to: v2(7000, 4425), name: 'סרגלי עץ במבואה' });
  b.zone(ext[2], 'L', richWall('tile-metro'), { from: v2(13700, 9850), to: v2(7075, 9850), z0: 900, z1: 1500, name: 'חיפוי מטבח' });
  g2.left = richWall('paint-satin', '#efe9df');
  b.roomFaces(wc, richWall('mosaic-cladding'));

  // Porch with classical columns under the balcony, and the garden around the house.
  b.floorZone('מרפסת כניסה', R(7800, -2200, 11200, 0), floor('travertine'));
  b.item('column-classic', 8100, -1900, 0, { h: 3300 });
  b.item('column-classic', 10900, -1900, 0, { h: 3300 });
  b.floorZone('שביל כניסה', R(8700, -7000, 10300, -2200), floor('paving-stone'));
  b.floorZone('דק עץ', R(-4500, 5000, -1, 10000), floor('deck-wood'));
  b.floorZone('מדשאה מערבית', R(-6500, -3000, -4500, 14500), floor('grass-natural'));
  b.floorZone('מדשאה צפונית', R(-4500, 10500, 14500, 14500), floor('grass-natural'));
  b.floorZone('מדשאה דרומית', R(-4500, -3000, 7500, -500), floor('grass-natural'));
  b.floorZone('ערוגת פרחים', R(11500, -3000, 14500, -500), floor('flowerbed'));
  b.item('pergola-yard', -2250, 7500, 90);
  b.item('dining-table', -2250, 7500, 90);
  for (const y of [7100, 7900]) { b.item('dining-chair', -3000, y, 90); b.item('dining-chair', -1500, y, -90); }
  for (const [x, y] of [[8200, -3500], [8200, -5500], [10800, -3500], [10800, -5500], [-4000, 4300], [-4000, 10600]]) b.item('plant-large', x, y);
  b.item('sculpture-floor', -5500, 2000);
  b.item('sculpture-floor', 3000, 12500);

  // Furniture, ground floor.
  b.item('fireplace', 530, 2850, 90);
  b.item('mirror-deco', 325, 2850, 90, { elev: 1500 });
  b.item('sofa-modular', 3600, 2850, -90, { mats: ['velvet', 'wood'], color: '#5e6f60' });
  b.item('rug', 2300, 2850, 90);
  b.item('coffee-oval', 2300, 2850, 90, { mats: ['marble-white', 'brass'] });
  b.item('armchair-classic', 2300, 1100, 180);
  b.item('armchair-classic', 2300, 4600, 0);
  b.item('chandelier', 2300, 2850);
  b.item('lamp-arc', 4600, 2850, -90);
  b.item('plant-large', 6400, 800);
  b.item('sideboard', 6695, 4300, -90);
  b.item('dining-oval', 3600, 7600);
  for (const x of [3000, 3600, 4200]) { b.item('dining-chair-uph', x, 6870, 180); b.item('dining-chair-uph', x, 8330, 0); }
  b.item('dining-chair-uph', 2330, 7600, 90); b.item('dining-chair-uph', 4870, 7600, -90);
  b.item('chandelier', 3600, 7600);
  b.item('plant-large', 800, 9200);
  b.item('mirror-deco', 7100, 1000, 90, { elev: 1200 });
  b.item('side-table', 7330, 1000);
  b.item('plant-large', 13200, 2700);
  b.item('pendant', 9500, 1800);
  b.item('toilet-wall', 13425, 1300, -90);
  b.item('basin', 13000, 1920, 0);
  b.item('mirror-round', 13000, 2130, 0);
  // (Two windows over the worktop: no wall cabinets in front of them.)
  b.item('kitchen-l', 8680, 8495, 0, { opt: { upper: 'none' } });
  b.item('fridge-double', 13335, 9100, -90);
  b.item('kitchen-tall', 13395, 8300, -90);
  b.item('island', 10300, 6600, 0);
  b.item('island-pendants', 10300, 6600, 0);
  for (const x of [9800, 10300, 10800]) b.item('bar-stool', x, 5650, 180);

  // ---- upper floor ----
  const ue = b.rect(0, 0, 14000, 10000, 300, 'new', U);
  b.outside(ue, richWall('shlicht', '#efe9dc'));
  b.zone(ue[0], 'R', richWall('wood-cladding'), { from: v2(7400, 150), to: v2(11600, 150), name: 'חיפוי עץ סביב המרפסת' });
  b.wall(v2(7000, 150), v2(7000, 9850), { t: 150, level: U });
  b.wall(v2(150, 4000), v2(7000, 4000), { t: 150, level: U });
  b.wall(v2(3500, 150), v2(3500, 4000), { level: U });
  b.wall(v2(7000, 5000), v2(13850, 5000), { t: 150, level: U });
  const u5 = b.wall(v2(10500, 5000), v2(10500, 9850), { level: U });

  b.preset(v2(7000, 6000), 'door-wood', { toward: v2(5000, 6000), level: U });
  b.preset(v2(2500, 4000), 'door-white', { toward: v2(2500, 3000), level: U });
  b.preset(v2(5200, 4000), 'pass-rect', { level: U });
  b.preset(v2(8000, 5000), 'door-white', { toward: v2(8000, 6000), level: U });
  b.preset(v2(11500, 5000), 'door-white', { toward: v2(11500, 6000), level: U });
  b.preset(v2(9500, 150), 'door-double-glass', { toward: v2(9500, 1500), level: U });
  b.preset(v2(2000, 9850), 'win-arched', { level: U }); b.preset(v2(5000, 9850), 'win-arched', { level: U });
  b.preset(v2(150, 7000), 'win-rect', { width: 1400, level: U });
  b.preset(v2(1800, 150), 'win-round', { level: U });
  b.preset(v2(5200, 150), 'win-tall', { level: U });
  b.preset(v2(8000, 150), 'win-tall', { level: U }); b.preset(v2(11000, 150), 'win-tall', { level: U });
  b.preset(v2(13850, 2500), 'win-rect', { level: U });
  b.preset(v2(8700, 9850), 'win-rect', { width: 1400, level: U });
  b.preset(v2(12100, 9850), 'win-rect', { width: 1400, level: U });
  b.preset(v2(13850, 7400), 'win-rect', { level: U });

  const master = b.room('חדר הורים', v2(3500, 7000), 'parquet', { levelId: U, floor: floor('oak-light', { layout: 'chevron' }), ceiling: ceiling('gypsum', { drop: 150 }) });
  void master;
  const mbath = b.room('חדר רחצה הורים', v2(1800, 2000), 'ceramic', { levelId: U, floor: floor('tile-marblelook') });
  b.room('חדר ארונות', v2(5200, 2000), 'parquet', { levelId: U, floor: floor('walnut') });
  b.room('מבואה ומדרגות', v2(10000, 1500), 'marble', { levelId: U, floor: floor('marble-white') });
  b.room('חדר שינה', v2(8700, 7400), 'parquet', { levelId: U, floor: floor('oak-natural') });
  b.room('חדר ילדים', v2(12100, 7400), 'laminate', { levelId: U, floor: floor('laminate-oak') });
  b.zone(ue[2], 'L', richWall('wp-luxury'), { from: v2(4700, 9850), to: v2(2300, 9850), name: 'טפט מאחורי המיטה' });
  u5.right = richWall('wp-kids');
  b.roomFaces(mbath, richWall('marble-white'));

  b.d.slabs.push(newSlab(id(), U, 'balcony', R(7800, -2200, 11200, 0), upper));
  b.d.roofs.push({ ...newRoof(id(), U, R(0, 0, 14000, 10000), upper), shape: 'gable', slope: 25, overhang: 600, color: '#7a3f2e', material: 'concrete', finish: richFinish('roof-pantile') });

  const L = { level: U };
  b.item('bed-king', 3500, 8680, 0, { ...L, mats: ['velvet', 'oak-dark'], color: '#4d5a6b' });
  b.item('nightstand', 2285, 9495, 0, L); b.item('nightstand', 4715, 9495, 0, L);
  b.item('pendant', 2285, 9495, 0, L); b.item('pendant', 4715, 9495, 0, L);
  b.item('chaise', 6200, 8500, 0, L);
  b.item('armchair-modern', 820, 6000, 90, L);
  b.item('side-table', 820, 5300, 0, L);
  b.item('vanity', 6695, 5000, -90, L);
  b.item('rug-oval', 3500, 6800, 0, L);
  b.item('chandelier', 3500, 7000, 0, L);
  b.item('bath-free', 1800, 1100, 0, L);
  b.item('shower-rect', 905, 3520, 0, L);
  b.item('basin-double', 3195, 2000, -90, L);
  b.item('mirror-lit', 3425, 2000, -90, L);
  b.item('toilet-wall', 575, 2300, 90, L);
  b.item('wardrobe-sliding', 3880, 2100, 90, L);
  b.item('wardrobe-sliding', 6595, 2100, -90, L);
  b.item('ottoman', 5200, 2100, 0, L);
  b.item('armchair-swivel', 12000, 1200, 0, L);
  b.item('armchair-swivel', 13000, 1200, 0, L);
  b.item('chandelier', 10400, 2000, 0, L);
  b.item('bed-queen', 8700, 8680, 0, L);
  b.item('nightstand', 7690, 9495, 0, L); b.item('nightstand', 9710, 9495, 0, L);
  b.item('wardrobe-sliding', 10120, 6600, -90, L);
  b.item('bed-kids', 11100, 8745, 0, L);
  b.item('desk-computer', 13345, 7400, -90, L);
  b.item('office-chair', 12600, 7400, 90, L);
  b.item('rug-round', 11800, 6700, 0, L);
  b.item('ceiling-flush', 12100, 7400, 0, L);

  b.section('A', v2(9500, -8000), v2(9500, 15000), 1, 15000);
  b.section('B', v2(-7000, 7500), v2(16000, 7500), -1, 12000);
  b.elevations(['south', 'west']);
  b.sheet('גיליון 1 – תוכניות, חתכים וחזיתות', 'A1', 'בית יוקרה – הדגמה לימודית');
  return b.d;
}

// ------------------------------------------------------------------ 3. materials showroom

export function demoShowroom(id: Id): BuildingData {
  const b = new B4(id);
  const g = b.d.levels[0];
  g.name = 'אולם התצוגה';
  g.ceilingHeight = 3000;
  // A hall 18.00 × 12.00 m with display walls along the north and the south, floor samples in the middle and
  // furniture with different upholstery and worktops along the sides.
  const ext = b.rect(0, 0, 18000, 12000, 300);
  b.outside(ext, richWall('concrete-exposed'));
  b.room('אולם תצוגה', v2(9000, 6000), 'concrete', { floor: floor('concrete-polished'), ceiling: ceiling('acoustic', { beams: 6, beamW: 200, beamH: 300, beamDir: 90 }) });

  // Openings of different designs.
  b.preset(v2(16000, 150), 'door-pivot', { toward: v2(16000, 1500) });
  b.preset(v2(17850, 3000), 'door-arched-glass', { toward: v2(16500, 3000) });
  for (const [x, p] of [[3000, 'win-arched'], [6500, 'win-round'], [10000, 'win-pointed'], [13000, 'win-oval']] as const) b.preset(v2(x, 150), p);
  for (const [x, p] of [[3000, 'win-arched-grid'], [9000, 'win-grid'], [15000, 'win-segment']] as const) b.preset(v2(x, 11850), p);
  b.preset(v2(17850, 6000), 'niche-arch');
  b.preset(v2(17850, 7200), 'niche-rect', { sill: 1000, height: 420 });

  // Inner faces of the outside walls.
  ext[3].left = richWall('wp-dots');
  b.zone(ext[3], 'L', richWall('panels'), { z1: 1000, name: 'פנלים' });
  ext[1].left = richWall('paint-deco');
  b.zone(ext[1], 'L', richWall('tile-painted'), { from: v2(17850, 6800), to: v2(17850, 10400), z0: 900, z1: 1500, name: 'חיפוי מטבח' });

  // Display walls: each face shows one wallpaper or cladding.
  const north: [number, number, string, string][] = [
    [1500, 4000, 'stone-cladding', 'wp-floral'], [5000, 7500, 'wood-slats', 'wp-leaves'], [8500, 11000, 'brick-exposed', 'wp-tropical'],
    [12000, 14500, 'marble-cladding', 'wp-geo'], [15000, 16700, 'mosaic-cladding', 'wp-stripes-v'],
  ];
  for (const [x0, x1, front, back] of north) {
    const w = b.wall(v2(x0, 10000), v2(x1, 10000), { t: 150, kind: 'partition' });
    w.right = richWall(front); w.left = richWall(back); w.height = 2600;
  }
  const south: [number, number, string, string][] = [
    [1500, 4000, 'wp-luxury', 'shlicht'], [5000, 7500, 'wp-classic', 'metal-cladding'], [8500, 11000, 'wp-3d', 'rustic-cladding'], [12000, 14500, 'wp-marble', 'concrete-exposed'],
  ];
  for (const [x0, x1, front, back] of south) {
    const w = b.wall(v2(x0, 2000), v2(x1, 2000), { t: 150, kind: 'partition' });
    w.left = richWall(front); w.right = richWall(back); w.height = 2600;
  }
  // One display wall with a dado of tiles under a wallpaper, to show zones.
  const zw = b.d.walls[b.d.walls.length - 1];
  b.zone(zw, 'L', richWall('tile-geo'), { z1: 1200, name: 'אריחים עד 1.20 מ׳' });

  // Floor samples: 5 × 4 squares of 1.80 × 1.10 m.
  const samples: [string, Partial<FloorFinish>?][] = [
    ['oak-natural', { layout: 'herringbone' }], ['walnut', { layout: 'chevron' }], ['oak-white'], ['teak', { layout: 'basket' }], ['wood-rustic', { layout: 'staggered' }],
    ['tile-hex'], ['tile-deco'], ['tile-geo'], ['tile-terracotta', { angle: 45 }], ['mosaic'],
    ['marble-white'], ['marble-black'], ['travertine', { layout: 'offset' }], ['granite'], ['terrazzo-chips'],
    ['tile-woodlook', { layout: 'staggered' }], ['tile-marblelook'], ['tile-metro'], ['vinyl'], ['carpet'],
  ];
  samples.forEach(([m, o], k) => {
    const i = k % 5, j = Math.floor(k / 5);
    const x0 = 3000 + i * 2400, y0 = 8600 - j * 1400;
    b.floorZone(`דוגמה: ${m}`, R(x0, y0 - 1100, x0 + 1800, y0), floor(m, o ?? {}));
  });

  // Furniture: upholstery along the west, worktops and a kitchen along the east, lights over the samples.
  const upholstery = ['velvet', 'boucle', 'leather-light', 'linen', 'rattan'];
  upholstery.forEach((m, i) => b.item('armchair-modern', 720, 3400 + i * 1300, 90, { mats: [m, 'walnut'] }));
  b.item('sofa-modular', 2300, 9200, 0, { w: 2600, mats: ['velvet', 'fabric'], color: '#6b4f6e' });
  for (const [y, top] of [[4300, 'marble-white'], [5700, 'quartz'], [7100, 'walnut']] as const) b.item('coffee-square', 15800, y, 0, { mats: [top, 'brass'] });
  b.item('kitchen-straight', 17395, 8600, -90, { mats: ['lacquer-gloss', 'quartz', 'brass'] });
  b.item('chandelier', 5400, 6000); b.item('globe-lights', 9000, 6000); b.item('pendant', 12600, 6000);
  for (const x of [4000, 9000, 14000]) b.item('spots', x, 3000);
  b.text(v2(9000, 9300), 'רצפות לדוגמה', 3.5);
  b.text(v2(9000, 10900), 'טפטים וחיפויים', 3.5);
  b.text(v2(9000, 1300), 'טפטים וחיפויים', 3.5);

  b.section('A', v2(9600, -1500), v2(9600, 13500), 1, 20000);
  b.section('B', v2(-1500, 6000), v2(19500, 6000), -1, 13000);
  b.sheet('גיליון 1 – תוכנית וחתכים', 'A1', 'תצוגת חומרים וטקסטורות – הדגמה לימודית');
  return b.d;
}
