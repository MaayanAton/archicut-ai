// 6.1: where a photographer of buildings would put the camera: the front and the corners of a house at the height of the
// eyes, from above, the best places in its rooms, its garden and its street; or the places of a site. Each is found
// from the project itself, with a clear view of what it shows. Millimetres.

import { type Vec2, v2 } from '../geometry/vec';
import type { BuildingModel } from '../building/model';
import type { Outside } from '../building/outside';
import type { BuildingData } from '../building/types';
import { roomUseOf, type RoomUse } from '../building/roomUse';
import { gardenItems } from '../building/tour';
import { roomViews } from '../building/viewpoints';
import type { Air, Point3, Whole } from '../film/air';
import { type FilmSource, fromAbove } from '../film/source';
import { centroid, pointInPoly } from '../site/poly';
import { linAt } from '../site/prims';
import type { Sight } from '../site/views';

export interface Angle {
  id: string; name: string;
  eye: Point3; target: Point3;
  /** The lens: mm, of a camera with film 36 mm wide. */
  mm: number;
  /** Upright lines stay upright (the lens is moved instead of tilting the camera). */
  upright: boolean;
  /** Someone stands there: the camera turns its head, and does not go around what it looks at. */
  foot: boolean;
  /** Of the house without its roof and ceilings, and only up to this storey. */
  open?: 'bare'; upTo?: string;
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
  // At eye level, and where a hedge or a wall would hide the garden and the foot of the house, as from a tall tripod.
  for (const [up, less] of [[EYE, 0], [3300, 0.06], [4800, 0.1]]) {
    if (best && best.free > 0.72) break;
    for (const mm of [32, 28, 24, 20, 17]) {
      const far = Math.max(...pts.map((_, i) => deep[i] + Math.abs(side[i] - mid) / (wide(mm) * 0.84)), face + high / (1.24 * tall(mm)), face + 5000), x = w.c.x + o.x * far + t.x * mid, y = w.c.y + o.y * far + t.y * mid, z = air.ground(x, y) + up;
      // The ground takes the lower fifth of the picture, where the house begins.
      const at = far - face, mitte: Point3 = [w.c.x + o.x * face + t.x * mid, w.c.y + o.y * face + t.y * mid, w.ground + 2 * tall(mm) * at * 0.29];
      if (!air.free(x, y, z, 400)) continue;
      const to = (s: number) => { const q = mid + s * (Math.max(...side) - mid); return [w.c.x + o.x * face + t.x * q - x, w.c.y + o.y * face + t.y * q - y]; };
      let n = 0, clear = 0, low = 0;
      for (const h of [z, w.ground + high * 0.7]) for (const s of [-0.7, 0, 0.7]) for (let k = 0.06; k < 0.9; k += 0.06) {
        const [dx, dy] = to(s);
        n++;
        if (air.free(x + dx * k, y + dy * k, z + (h - z) * k, 120)) clear++;
      }
      // What stands on the first half of the way: does it only cover ground at the lower edge of the picture, or the house?
      const edge = Math.min(0, (mitte[2] - z) / at - tall(mm) * 0.94) * at, foot = w.ground + 300 - z;
      for (const s of [-0.9, -0.45, 0, 0.45, 0.9]) {
        const [dx, dy] = to(s);
        let hit = 0;
        for (let k = 250 / at; k < 0.55 && hit < 1; k += 250 / at) {
          const px = x + dx * k, py = y + dy * k, over = air.ground(px, py) + 905;
          if (!air.free(px, py, Math.max(over, z + foot * k), 60)) hit = 1;
          else if (!hit && k < 0.47 && !air.free(px, py, Math.max(over, z + edge * k), 60)) hit = 0.35;
        }
        low += hit / 5;
      }
      const r = { eye: [Math.round(x), Math.round(y), Math.round(z)] as Point3, target: mitte.map(Math.round) as Point3, mm, free: clear / n - 0.45 * low - less };
      if (r.free > 0.93) return r;
      if (!best || r.free > best.free + 0.04) best = r;
    }
  }
  return best;
}

const WORTH: Partial<Record<RoomUse, number>> = { living: 10, kitchen: 8, dining: 7.5, bedroom: 6, balcony: 4.5, bath: 4, kids: 3.5, office: 3, hall: 1.5, other: 1, wc: 0.2 };
/** From above. right: rather from the right of who looks at the front (-1: from the left). */
const above = (id: string, name: string, w: Whole, air: Air, more: Partial<Angle> = {}, right = 1, see?: (eye: Point3) => number): Angle => { const v = fromAbove(w, air, 45, [0.6 * right, -0.6 * right, 0.15], 0.8, see); return { id, name, eye: v.eye, target: v.target, mm: 24.5, upright: false, foot: false, ...more }; };

/** How much of what lies right before a camera is free: the share of a fan of short ways. */
function clear(air: Air, x: number, y: number, z: number, dir: number, mm: number): number {
  let n = 0, free = 0;
  for (let i = -4; i <= 4; i++) for (const up of [-0.12, 0.1]) {
    const t = (i / 4) * wide(mm) * 0.95, dx = Math.cos(dir) + Math.sin(dir) * t, dy = Math.sin(dir) - Math.cos(dir) * t;
    n++;
    let ok = true;
    for (let k = 500; k <= 3300 && ok; k += 400) ok = air.free(x + dx * k, y + dy * k, z + up * k, 90);
    if (ok) free++;
  }
  return free / n;
}

const stands = (src: FilmSource, kinds: string[], most = 99, views = 1): Angle[] => src.places.flatMap((p) => p.list).filter((g) => kinds.includes(g.kind)).slice(0, most).flatMap((g): Angle[] => {
  const out: Angle[] = [];
  for (let n = 0; n < views; n++) {
    const s = src.stand(g, n);
    if (!s) break;
    // Not with the trunk of a tree or a post right before the camera: a few steps to the side are enough.
    const dir = Math.atan2(s.look[1] - s.place.y, s.look[0] - s.place.x);
    let { place } = s, best = clear(src.air, place.x, place.y, place.z + EYE, dir, 24);
    if (best < 0.9) for (const r of [900, 1800, 2800, 4000]) for (let a = 0; a < 12; a++) {
      const x = s.place.x + Math.cos((a * Math.PI) / 6) * r, y = s.place.y + Math.sin((a * Math.PI) / 6) * r, p = src.world.near(x, y, s.place.z, 600);
      if (!p || Math.hypot(p.x - x, p.y - y) > 500 || Math.abs(p.z - s.place.z) > 400) continue;
      const c = clear(src.air, p.x, p.y, p.z + EYE, Math.atan2(s.look[1] - p.y, s.look[0] - p.x), 24) - r / 30000;
      if (c > best + 0.08) { best = c; place = p; }
    }
    out.push({ id: n ? `${g.id}|${n}` : g.id, name: n ? `${g.name} (זווית ${n + 1})` : g.name, eye: [place.x, place.y, place.z + EYE], target: s.look, mm: 24, upright: true, foot: true });
  }
  return out;
});

/**
 * What there is to see of a house from a side (a direction that leads away from it): its windows and doors, its
 * balconies, and what stands in the garden before it. 0: nothing but a wall; about 1: a lot.
 */
function facing(d: BuildingData, m: BuildingModel, w: Whole, garden: Sight[]): (o: Vec2) => number {
  const eyes: { n: Vec2; area: number }[] = [], pts = m.levels.flatMap((l) => l.gross.flat());
  for (const lm of m.levels) {
    const inside = (x: number, y: number) => lm.gross.some((g) => pointInPoly(v2(x, y), g));
    for (const x of lm.walls) for (const q of x.openings) {
      const s = (q.s0 + q.s1) / 2, cx = x.w.a.x + q.u.x * s, cy = x.w.a.y + q.u.y * s, by = x.w.thickness / 2 + 250, a = inside(cx + q.n.x * by, cy + q.n.y * by), b = inside(cx - q.n.x * by, cy - q.n.y * by);
      if (a !== b) eyes.push({ n: a ? v2(-q.n.x, -q.n.y) : q.n, area: Math.min(8, (q.o.width * q.o.height) / 1e6) * (q.def.glass ? 1 : 0.7) });
    }
  }
  for (const s of d.slabs) if (s.kind === 'balcony') { const c = centroid(s.pts), l = Math.hypot(c.x - w.c.x, c.y - w.c.y) || 1; eyes.push({ n: v2((c.x - w.c.x) / l, (c.y - w.c.y) / l), area: 3 }); }
  return (o) => {
    const face = Math.max(...pts.map((p) => (p.x - w.c.x) * o.x + (p.y - w.c.y) * o.y)), half = Math.max(...pts.map((p) => Math.abs((p.x - w.c.x) * -o.y + (p.y - w.c.y) * o.x)));
    const glass = eyes.reduce((s, e) => s + Math.max(0, (e.n.x * o.x + e.n.y * o.y - 0.15) / 0.85) * e.area, 0);
    const before = garden.reduce((s, g) => { const far = (g.p.x - w.c.x) * o.x + (g.p.y - w.c.y) * o.y - face, side = Math.abs((g.p.x - w.c.x) * -o.y + (g.p.y - w.c.y) * o.x); return s + (far > -1500 && far < 14000 && side < half + 3000 ? g.worth : 0); }, 0);
    return Math.min(1, glass / 11) + 0.6 * Math.min(1, before / 6);
  };
}

/** On a balcony: along it from one of its ends, turned a little outwards, so that the picture shows it, the house and what one sees from there. */
function onBalcony(d: BuildingData, m: BuildingModel, air: Air, id: string): Pick<Angle, 'eye' | 'target'> | null {
  const s = d.slabs.find((x) => x.id === id), lm = s && m.levels.find((l) => l.level.id === s.levelId);
  if (!s || !lm || s.pts.length < 3) return null;
  let u = v2(1, 0), long = 0;
  s.pts.forEach((a, i) => { const b = s.pts[(i + 1) % s.pts.length], l = Math.hypot(b.x - a.x, b.y - a.y); if (l > long) { long = l; u = v2((b.x - a.x) / l, (b.y - a.y) / l); } });
  const c = centroid(s.pts), v = v2(-u.y, u.x), us = s.pts.map((p) => (p.x - c.x) * u.x + (p.y - c.y) * u.y), vs = s.pts.map((p) => (p.x - c.x) * v.x + (p.y - c.y) * v.y);
  const v0 = Math.min(...vs), v1 = Math.max(...vs), deep = v1 - v0, z = lm.level.elevation + s.top + 1500, house = (k: number) => lm.gross.some((g) => pointInPoly(v2(c.x + v.x * k, c.y + v.y * k), g)) ? 1 : 0;
  // The side of the house: where its rooms begin.
  const wall = house(v0 - 400) >= house(v1 + 400) ? v0 : v1, out = wall === v0 ? 1 : -1;
  let best: Pick<Angle, 'eye' | 'target'> | null = null, high = 0.35;
  for (const end of [1, -1]) for (const from of [450, 800, deep / 2]) for (const turn of [16, 28, 40]) {
    const at = end > 0 ? Math.max(...us) - 500 : Math.min(...us) + 500, off = wall + out * Math.min(from, deep / 2), x = c.x + u.x * at + v.x * off, y = c.y + u.y * at + v.y * off, t = (turn * Math.PI) / 180;
    const dx = -end * u.x * Math.cos(t) + out * v.x * Math.sin(t), dy = -end * u.y * Math.cos(t) + out * v.y * Math.sin(t);
    if (!air.free(x, y, z, 200)) continue;
    const q = clear(air, x, y, z, Math.atan2(dy, dx), 21) + Math.min(0.3, long / 20000) - Math.abs(turn - 24) / 200;
    if (q > high) { high = q; best = { eye: [Math.round(x), Math.round(y), Math.round(z)], target: [Math.round(x + dx * 5000), Math.round(y + dy * 5000), Math.round(z - 600)] }; }
  }
  return best;
}

/** How much of the floors of the topmost storey is seen from a place above it, over its walls: 0 to 1. */
export function floorsSeen(m: BuildingModel): (eye: Point3) => number {
  const lm = [...m.levels].filter((l) => l.rooms.some((r) => r.net)).sort((a, b) => b.level.elevation - a.level.elevation)[0], pts: Vec2[] = [];
  if (!lm) return () => 1;
  for (const r of lm.rooms) if (r.net) { const xs = r.net.map((p) => p.x), ys = r.net.map((p) => p.y), step = 700; for (let x = Math.min(...xs) + 300; x < Math.max(...xs); x += step) for (let y = Math.min(...ys) + 300; y < Math.max(...ys); y += step) if (pointInPoly(v2(x, y), r.net)) pts.push(v2(x, y)); }
  const walls = m.solids.filter((s) => s.type === 'wall' && s.levelId === lm.level.id).flatMap((s) => s.prims.flatMap((p) => (p.t === 'prism' && p.poly.length > 2 ? [p] : []))), z = lm.level.elevation;
  return ([ex, ey, ez]) => {
    let n = 0;
    for (const p of pts) {
      const dx = ex - p.x, dy = ey - p.y;
      if (!walls.some((w) => {
        // Where the way from the floor to the eye is over this piece of a wall, and whether it is lower than its top there.
        let t0 = Infinity, t1 = -Infinity;
        for (let i = 0, j = w.poly.length - 1; i < w.poly.length; j = i++) {
          const a = w.poly[j], gx = w.poly[i].x - a.x, gy = w.poly[i].y - a.y, k = dx * gy - dy * gx;
          if (Math.abs(k) < 1e-9) continue;
          const t = ((a.x - p.x) * gy - (a.y - p.y) * gx) / k, q = ((a.x - p.x) * dy - (a.y - p.y) * dx) / k;
          if (q >= 0 && q <= 1) { t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
        }
        return t1 > 0 && t0 < 1 && [Math.max(0, t0), Math.min(1, t1)].some((t) => z + (ez - z) * t < linAt(w.z1, v2(p.x + dx * t, p.y + dy * t)) - 20 && z + (ez - z) * t > linAt(w.z0, v2(p.x + dx * t, p.y + dy * t)));
      })) n++;
    }
    return pts.length ? n / pts.length : 1;
  };
}

/** The storeys from straight above, without what lies over them: plans in which one sees the rooms as they are. */
function fromTop(m: BuildingModel): Angle[] {
  const all = [...m.levels].filter((l) => l.gross.length && l.rooms.some((r) => r.net)).sort((a, b) => a.level.elevation - b.level.elevation), mm = 40;
  return all.map(({ level, gross }) => {
    const pts = gross.flat(), xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), c = v2((x0 + x1) / 2, (y0 + y1) / 2);
    const high = Math.max(((x1 - x0) * 0.55) / wide(mm), ((y1 - y0) * 0.57) / tall(mm)), top = level.elevation + level.ceilingHeight;
    return { id: `top|${level.id}`, name: all.length > 1 ? `${level.name}, מבט על` : 'מבט על, בלי גג', eye: [c.x, c.y - high * 0.03, top + high], target: [c.x, c.y, level.elevation + 800], mm, upright: false, foot: false, open: 'bare', upTo: level.id };
  });
}

/** The angles of a house. */
export function houseAngles(d: BuildingData, m: BuildingModel, src: FilmSource, outside: Outside | null = null): Angles {
  const { whole: w, air } = src, pts = m.levels.flatMap((l) => l.gross.flat()), out: (Angle & { mark: number; turn: number })[] = [], rooms: (Angle & { worth: number; n: number; score: number })[] = [], high: Angle[] = [], tops = fromTop(m);
  // A house is first seen from outside; of a flat (nothing above its ceilings) it is the rooms that matter.
  const house = m.solids.some((s) => s.type === 'roof');
  if (w && pts.length > 2) {
    const at = (turn: number) => { const a = Math.atan2(w.front.y, w.front.x) + (turn * Math.PI) / 180; return v2(Math.cos(a), Math.sin(a)); }, sees = facing(d, m, w, gardenItems(d, m, outside));
    const from = (id: string, name: string, turns: number[], least = 0.55) => {
      const r = turns.flatMap((t) => { const g = fromGround(pts, w, air, t); return g ? [{ ...g, turn: t }] : []; }).reduce<(ReturnType<typeof fromGround> & { turn: number }) | null>((a, b) => (!a || b.free > a.free + 0.05 ? b : a), null);
      if (!r || r.free < least) return;
      const see = sees(at(r.turn));
      if (id === 'front' || see > (house ? 0.1 : 0.25)) out.push({ id, name, eye: r.eye, target: r.target, mm: r.mm, upright: true, foot: false, mark: see * (0.5 + r.free / 2) + (id === 'front' ? 0.25 : Math.abs(r.turn) % 90 > 20 ? 0.08 : 0), turn: r.turn });
    };
    from('front', 'חזית הבית', [0, 8, -8]);
    from('right', 'פינת הבית, מימין', [38, 48, 28]);
    from('left', 'פינת הבית, משמאל', [-38, -48, -28]);
    from('back', 'הבית מאחור', [180, 172, -172], 0.6);
    from('back-right', 'מאחור, מהפינה הימנית', [-142, -132, -152], 0.6);
    from('back-left', 'מאחור, מהפינה השמאלית', [142, 132, 152], 0.6);
    // From above one wants to see the better one of the two long sides, and with it the better one of the others.
    const [face, right] = [[0, 1], [0, -1], [180, 1], [180, -1]].map(([f, r]) => ({ f, r, see: sees(at(f + r * 34)) + (f ? 0 : 0.25) })).reduce<[number, number, number]>((a, b) => (b.see > a[2] + 0.02 ? [b.f, b.r, b.see] : a), [0, 1, -1]), side = at(face);
    if (house) high.push(above('above', 'הבית מלמעלה', { ...w, front: side }, air, {}, right), above('above-back', 'מלמעלה, מהצד השני', { ...w, front: v2(-side.x, -side.y) }, air, {}, right));
    high.push(above('bare', house ? 'הבית בלי גג' : 'מבט מלמעלה, בלי תקרה', { ...w, front: side }, air, { open: 'bare' }, right, floorsSeen(m)));
  }
  for (const g of src.places.flatMap((p) => p.list)) if (g.kind === 'room') {
    const worth = WORTH[roomUseOf(g.name)] ?? 1;
    roomViews(d, m, g.id, worth > 5 ? 3 : worth > 1 ? 2 : 1, { photo: true }).forEach((v, n) => {
      // (A closet or a small toilet of which no picture can be made.)
      if (v.score > (worth > 1 ? 0.2 : 0.55)) rooms.push({ id: n ? `${g.id}|${n}` : g.id, name: n ? `${g.name} (זווית ${n + 1})` : g.name, eye: v.pos, target: v.target, mm: v.mm ?? 23, upright: true, foot: true, worth: worth - n * 1.2 + Math.min(1, v.score) * 0.5, n, score: v.score });
    });
  }
  const yard = [...stands(src, ['balcony']).map((a): Angle => ({ ...a, ...(onBalcony(d, m, air, a.id) ?? {}), mm: 21 })), ...stands(src, ['garden'], 1, 2), ...stands(src, ['street'])];
  // (A room of which there is no good picture is in the whole list only.)
  const main = rooms.filter((r) => !r.n).sort((a, b) => b.worth - a.worth), first = main.filter((r) => r.score > 0.45), sides = [...out].sort((a, b) => b.mark - a.mark);
  // The best side, and another one that is not the same again.
  const second = sides.find((x) => sides[0] && Math.cos(((x.turn - sides[0].turn) * Math.PI) / 180) < 0.9), view = sides.slice(0, 1).concat(second ?? []);
  const best: Angle[] = house ? [...view, ...first.slice(0, 3), ...high.slice(0, 1)] : [...first.slice(0, 4), ...tops.slice(0, 1), ...high.slice(0, 1)];
  const clean = (l: Angle[]): Angle[] => l.map(({ id, name, eye, target, mm, upright, foot, open, upTo }) => ({ id, name, eye, target, mm, upright, foot, ...(open ? { open } : {}), ...(upTo ? { upTo } : {}) }));
  return {
    best: clean(best.length < 6 ? [...best, ...[...first, ...yard, ...out, ...high, ...main].filter((x) => !best.includes(x))].slice(0, 6) : best),
    groups: [{ name: 'החדרים', list: clean(rooms) }, { name: 'הבית מבחוץ', list: clean([...out, ...high.filter((a) => !a.open)]) }, { name: 'מרפסות, גינה ורחוב', list: yard }, { name: 'מלמעלה, בלי גג', list: clean([...tops, ...high.filter((a) => a.open)]) }].filter((g) => g.list.length),
  };
}

/** The angles of a site: from above, and where one stands in front of what there is to see. */
export function siteAngles(src: FilmSource): Angles {
  const { whole: w, air } = src, high = w ? [above('above', 'מבט מלמעלה', w, air), above('above-back', 'מלמעלה, מהצד השני', { ...w, front: v2(-w.front.x, -w.front.y) }, air)] : [], once = new Set<string>();
  const stops = src.tour().flatMap((p) => p.stops).filter((s) => !once.has(s.id) && once.add(s.id)), main = stops.map((s): Angle => ({ id: s.id, name: s.name, eye: [s.place.x, s.place.y, s.place.z + EYE], target: s.look, mm: 24, upright: true, foot: true }));
  const rest = stands(src, ['place'], 30).filter((a) => !once.has(a.id));
  // The best of them: where the walk begins, then what is most worth seeing, of each kind of place before a second one of a kind.
  const kind = (id: string) => src.places.findIndex((g) => g.list.some((q) => q.id === id)), some = new Set<number>(main.length ? [0] : []), times = new Map<number, number>();
  while (some.size < Math.min(5, main.length)) {
    const mark = (i: number) => stops[i].stay - (times.get(kind(stops[i].id)) ?? 0) * 2, i = stops.map((_, k) => k).filter((k) => !some.has(k)).reduce((a, b) => (mark(b) > mark(a) + 1e-6 ? b : a));
    some.add(i); times.set(kind(stops[i].id), (times.get(kind(stops[i].id)) ?? 0) + 1);
  }
  return { best: [...high.slice(0, 1), ...main.filter((_, i) => some.has(i))], groups: [{ name: 'מהאוויר', list: high }, { name: 'בשטח', list: [...main, ...rest] }].filter((g) => g.list.length) };
}
