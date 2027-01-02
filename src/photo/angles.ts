// 6.1: where a photographer of buildings would put the camera: the front and the corners of a house at the height of the
// eyes, from above, the best places in its rooms, its garden and its street; or the places of a site. Each is found
// from the project itself, with a clear view of what it shows. Millimetres.

import { type Vec2, v2 } from '../geometry/vec';
import type { BuildingModel } from '../building/model';
import type { BuildingData } from '../building/types';
import { roomUseOf, type RoomUse } from '../building/roomUse';
import { roomViews } from '../building/viewpoints';
import type { Air, Point3, Whole } from '../film/air';
import { type FilmSource, fromAbove } from '../film/source';

export interface Angle {
  id: string; name: string;
  eye: Point3; target: Point3;
  /** The lens: mm, of a camera with film 36 mm wide. */
  mm: number;
  /** Upright lines stay upright (the lens is moved instead of tilting the camera). */
  upright: boolean;
  /** Someone stands there: the camera turns its head, and does not go around what it looks at. */
  foot: boolean;
}
export interface AngleGroup { name: string; list: Angle[] }
export interface Angles { /** The first few to offer. */ best: Angle[]; groups: AngleGroup[] }

/** What a lens sees to each side and up, as slopes, in a picture of 16:9. */
const wide = (mm: number) => 18 / mm, tall = (mm: number) => (wide(mm) * 9) / 16;
const EYE = 1600;

/**
 * The house from a place on the ground. turn: degrees from its front, to the right of who looks at it. Takes the
 * longest lens with which there is room enough to stand, and nothing in between. free: how much of the way is clear.
 */
export function fromGround(pts: Vec2[], w: Whole, air: Air, turn: number): { eye: Point3; target: Point3; mm: number; free: number } | null {
  const a = Math.atan2(w.front.y, w.front.x) + (turn * Math.PI) / 180, o = v2(Math.cos(a), Math.sin(a)), t = v2(-o.y, o.x), high = Math.max(2600, w.top - w.ground);
  const side = pts.map((p) => (p.x - w.c.x) * t.x + (p.y - w.c.y) * t.y), deep = pts.map((p) => (p.x - w.c.x) * o.x + (p.y - w.c.y) * o.y), mid = (Math.min(...side) + Math.max(...side)) / 2, face = Math.max(...deep);
  let best: { eye: Point3; target: Point3; mm: number; free: number } | null = null;
  for (const mm of [32, 28, 24, 20, 17]) {
    const far = Math.max(...pts.map((_, i) => deep[i] + Math.abs(side[i] - mid) / (wide(mm) * 0.84)), face + high / (1.24 * tall(mm)), face + 5000), x = w.c.x + o.x * far + t.x * mid, y = w.c.y + o.y * far + t.y * mid, z = air.ground(x, y) + EYE;
    // The ground takes the lower fifth of the picture, where the house begins.
    const at = far - face, mitte: Point3 = [w.c.x + o.x * face + t.x * mid, w.c.y + o.y * face + t.y * mid, w.ground + 2 * tall(mm) * at * 0.29];
    if (!air.free(x, y, z, 400)) continue;
    let n = 0, clear = 0;
    for (const up of [z, w.ground + high * 0.7]) for (const s of [-0.7, 0, 0.7]) for (let k = 0.06; k < 0.9; k += 0.06) {
      const q = mid + s * (Math.max(...side) - mid);
      n++;
      if (air.free(x + (w.c.x + o.x * face + t.x * q - x) * k, y + (w.c.y + o.y * face + t.y * q - y) * k, z + (up - z) * k, 120)) clear++;
    }
    const r = { eye: [Math.round(x), Math.round(y), Math.round(z)] as Point3, target: mitte.map(Math.round) as Point3, mm, free: clear / n };
    if (r.free > 0.93) return r;
    if (!best || r.free > best.free + 0.04) best = r;
  }
  return best;
}

const WORTH: Partial<Record<RoomUse, number>> = { living: 10, kitchen: 8, dining: 7.5, bedroom: 6, balcony: 4.5, bath: 4, kids: 3.5, office: 3, hall: 1.5, other: 1, wc: 0.2 };
const above = (id: string, name: string, w: Whole, air: Air): Angle => { const v = fromAbove(w, air); return { id, name, eye: v.eye, target: v.target, mm: 24.5, upright: false, foot: false }; };
const stands = (src: FilmSource, kinds: string[], most = 99): Angle[] => src.places.flatMap((p) => p.list).filter((g) => kinds.includes(g.kind)).slice(0, most).flatMap((g): Angle[] => {
  const s = src.stand(g, 0);
  return s ? [{ id: g.id, name: g.name, eye: [s.place.x, s.place.y, s.place.z + EYE], target: s.look, mm: 24, upright: true, foot: true }] : [];
});

/** The angles of a house. */
export function houseAngles(d: BuildingData, m: BuildingModel, src: FilmSource): Angles {
  const { whole: w, air } = src, pts = m.levels.flatMap((l) => l.gross.flat()), out: Angle[] = [], rooms: (Angle & { worth: number; n: number })[] = [];
  if (w && pts.length > 2) {
    const from = (id: string, name: string, turns: number[], least = 0.55) => {
      const r = turns.map((t) => fromGround(pts, w, air, t)).reduce((a, b) => (b && (!a || b.free > a.free + 0.05) ? b : a), null);
      if (r && r.free >= least) out.push({ id, name, eye: r.eye, target: r.target, mm: r.mm, upright: true, foot: false });
    };
    from('front', 'חזית הבית', [0, 8, -8]);
    from('right', 'פינת הבית, מימין', [38, 48, 28]);
    from('left', 'פינת הבית, משמאל', [-38, -48, -28]);
    from('back', 'הבית מאחור', [180, 145, -145], 0.7);
    out.push(above('above', 'הבית מלמעלה', w, air), above('above-back', 'מלמעלה, מאחור', { ...w, front: v2(-w.front.x, -w.front.y) }, air));
  }
  for (const g of src.places.flatMap((p) => p.list)) if (g.kind === 'room') {
    const worth = WORTH[roomUseOf(g.name)] ?? 1;
    roomViews(d, m, g.id, worth > 5 ? 3 : worth > 1 ? 2 : 1).forEach((v, n) => rooms.push({ id: n ? `${g.id}|${n}` : g.id, name: n ? `${g.name} (זווית ${n + 1})` : g.name, eye: v.pos, target: v.target, mm: 23, upright: true, foot: true, worth: worth - n * 1.2 + Math.min(1, v.score) * 0.5, n }));
  }
  const yard = stands(src, ['balcony', 'garden', 'street']);
  const first = rooms.filter((r) => !r.n).sort((a, b) => b.worth - a.worth), of = (id: string) => out.filter((x) => x.id === id);
  // A house is first seen from outside; of a flat (nothing above its ceilings) it is the rooms that matter.
  const house = m.solids.some((s) => s.type === 'roof'), view = [...of('front'), ...[...of('right'), ...of('left')].slice(0, 1)];
  const best = house ? [...view, ...first.slice(0, 3), ...of('above')] : [...first.slice(0, 5), ...of('above')];
  const clean = (l: (Angle & { worth?: number; n?: number })[]): Angle[] => l.map(({ id, name, eye, target, mm, upright, foot }) => ({ id, name, eye, target, mm, upright, foot }));
  return {
    best: clean(best.length < 6 ? [...best, ...[...first, ...yard, ...out].filter((x) => !best.includes(x))].slice(0, 6) : best),
    groups: [{ name: 'החדרים', list: clean(rooms) }, { name: 'הבית מבחוץ', list: out }, { name: 'מרפסות, גינה ורחוב', list: yard }].filter((g) => g.list.length),
  };
}

/** The angles of a site: from above, and where one stands in front of what there is to see. */
export function siteAngles(src: FilmSource): Angles {
  const { whole: w, air } = src, high = w ? [above('above', 'מבט מלמעלה', w, air), above('above-back', 'מלמעלה, מהצד השני', { ...w, front: v2(-w.front.x, -w.front.y) }, air)] : [], once = new Set<string>();
  const main = src.tour().flatMap((p) => p.stops).filter((s) => !once.has(s.id) && once.add(s.id)).map((s): Angle => ({ id: s.id, name: s.name, eye: [s.place.x, s.place.y, s.place.z + EYE], target: s.look, mm: 24, upright: true, foot: true }));
  const rest = stands(src, ['place'], 30).filter((a) => !once.has(a.id));
  return { best: [...high.slice(0, 1), ...main].slice(0, 6), groups: [{ name: 'מהאוויר', list: high }, { name: 'בשטח', list: [...main, ...rest] }].filter((g) => g.list.length) };
}
