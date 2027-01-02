// 6.1: a picture of a room as a photographer judges it, before anything is drawn: a small grid of rays through the lens
// tells what fills the frame: how much is seen of every piece of furniture and from which side, what stands large and
// cut off in front of the camera, blank walls close by, and the view through windows. viewpoints.ts picks the best
// places of a room with it. Millimetres; heights above the floor of the storey.

import { type Vec2, v2 } from '../geometry/vec';
import { linAt } from '../site/prims';
import { pointInPoly, polyArea } from '../site/poly';
import type { BuildingData, Opening, Wall } from './types';
import { openAmount } from './doors61';
import { openingDef } from './openings';
import { columnOutline, furnitureOutline, type LevelModel, shownEl, type BuildingModel } from './model';

interface Box {
  poly: Vec2[]; z0: number; z1: number; c: Vec2; /** Farthest corner from the middle. */ far: number;
  /** What it is worth to see it in a picture of the room (0: it is only in the way). */ worth: number;
  /** Where its front looks, for what is best seen from the front. */ fx: number; fy: number;
  /** The piece that it is a part of, and whether that stands in the room itself. */ of: number; here: boolean;
  /** One of many small parts that hide each other: what counts is how much of the picture all of them take. */ many?: boolean;
  /** Panes of glass: one sees through them, but close before the camera they lie like a veil over the picture. */ glass?: boolean;
}
interface Side { ax: number; ay: number; bx: number; by: number; /** Half of its thickness. */ half: number; /** Openings that one sees through: shares of the length, and heights. out: to the outside; door: through a door, where what lies behind is not what the picture is of. */ holes: { s0: number; s1: number; z0: number; z1: number; out: boolean; door: boolean }[] }
/** What can be seen from a room. */
export interface Stage { boxes: Box[]; walls: Side[]; high: number; total: number }

/** What a picture of a room should show: the worth of an item in it. */
export function worthOf(kind: string, w: number, d: number, h: number): number {
  if (/^rug|^curtain|^blind|^wall-art|^downlight|^ceiling|^spots|^led|^mirror|^safe/.test(kind)) return 0;
  const much = /^kitchen-tall|^shower/.test(kind) ? 0.6 : /^bed|^sofa|^kitchen|^island$|^bath|^dining-(table|round|oval)/.test(kind) ? 1.4 : /chair|stool|^wardrobe|^bookcase|^fridge|^plant|^tree|^lamp|pendant|^chandelier|^toilet|^bidet|^towel/.test(kind) && !/^armchair/.test(kind) ? 0.35 : 1;
  return Math.min(2.6, Math.sqrt(Math.max(w, d) * Math.max(h, Math.min(w, d))) / 1000) * much;
}

/** The leaves of a hinged door that stands open, as thin outlines. */
export function leaves(o: Opening, w: Wall): Vec2[][] {
  const def = openingDef(o.kind), open = openAmount(o, def), a90 = (open * Math.PI) / 2;
  if ((def.style !== 'swing' && def.style !== 'swing2') || o.pocket || open < 0.05) return [];
  const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, side = o.side === 'L' ? 1 : -1, s0 = o.pos - o.width / 2, s1 = o.pos + o.width / 2;
  const one = (s: number, len: number) => {
    const hx = w.a.x + ux * s - uy * side * (w.thickness / 2), hy = w.a.y + uy * s + ux * side * (w.thickness / 2), c = len * Math.cos(a90), q = Math.abs(len) * Math.sin(a90) * side;
    const ex = ux * c - uy * q, ey = uy * c + ux * q, l = Math.hypot(ex, ey) || 1, px = (-ey / l) * 25, py = (ex / l) * 25;
    return [v2(hx + px, hy + py), v2(hx + ex + px, hy + ey + py), v2(hx + ex - px, hy + ey - py), v2(hx - px, hy - py)];
  };
  return def.style === 'swing2' ? [one(s0, o.width / 2), one(s1, -o.width / 2)] : o.hinge === 'start' ? [one(s0, o.width)] : [one(s1, -o.width)];
}

/** The worth of a stair in the picture of its room. */
const STAIR = 1.8;

const box = (poly: Vec2[], z0: number, z1: number, worth = 0, fx = 0, fy = 0, of = -1, here = false): Box => {
  const c = v2(poly.reduce((s, p) => s + p.x, 0) / poly.length, poly.reduce((s, p) => s + p.y, 0) / poly.length);
  return { poly, z0, z1, c, far: poly.reduce((m, q) => Math.max(m, Math.hypot(q.x - c.x, q.y - c.y)), 1), worth, fx, fy, of, here };
};
/** Is a piece only a top on thin legs, which one sees through? */
const LEGS = /^(dining-(table|round|oval)|table|desk|coffee|side-table|console|outdoor-table|garden-table|bistro)/;
/** Lamps that hang take far less of the picture than their box; through a shower one sees what is behind it. */
const HANGS = /pendant|^chandelier/, GLASS = /^shower/;
/** Pieces around a corner: as the parts they are built of, because their box holds much that is empty. */
const CORNER = /^kitchen-(l|u|p)|corner|-l$/;
const FRONT = /^bed|^sofa|^kitchen|^armchair|^chair|^dining-chair|^bar|^tv|^basin|^desk|^vanity|^wardrobe|^bookcase|^sideboard|^dresser|^lounge/;

/** What stands in and around a room, as simple shapes. */
export function stageOf(d: BuildingData, m: BuildingModel, lm: LevelModel, net: Vec2[]): Stage {
  const lv = lm.level.id, z = lm.level.elevation, boxes: Box[] = [], rooms = lm.rooms.flatMap((r) => (r.net ? [r.net] : []));
  let n = 0;
  for (const f of d.furniture) {
    if (f.levelId !== lv || !shownEl(d, f) || f.h <= 40 || /^rug|^curtain|^blind/.test(f.kind)) continue;
    const worth = worthOf(f.kind, f.w, f.d, f.h), here = pointInPoly(f.p, net) && f.elev < lm.level.ceilingHeight, of = n++, r = (f.rot * Math.PI) / 180, k = FRONT.test(f.kind) ? 1 : 0, top = f.elev + f.h, solid = CORNER.test(f.kind) ? m.solids.find((s) => s.id === f.id) : undefined;
    if (solid) {
      const parts = solid.prims.flatMap((p) => (p.t === 'prism' && p.poly.length > 2 ? [{ b: box(p.poly, linAt(p.z0, p.poly[0]) - z, linAt(p.z1, p.poly[0]) - z), big: polyArea(p.poly) * Math.abs(linAt(p.z1, p.poly[0]) - linAt(p.z0, p.poly[0])) }] : [])).sort((a, b) => b.big - a.big).slice(0, 10), sum = parts.reduce((s, x) => s + x.big, 0) || 1;
      for (const x of parts) boxes.push({ ...x.b, worth: (worth * x.big) / sum, of, here });
      continue;
    }
    const thin = HANGS.test(f.kind) ? 0.5 : 1, poly = furnitureOutline(f).map((q) => v2(f.p.x + (q.x - f.p.x) * thin, f.p.y + (q.y - f.p.y) * thin));
    boxes.push(box(poly, LEGS.test(f.kind) ? Math.max(f.elev, top - 130) : f.elev, GLASS.test(f.kind) ? f.elev + 150 : HANGS.test(f.kind) ? Math.min(top, f.elev + 400) : top, worth, Math.sin(r) * k, -Math.cos(r) * k, of, here));
    if (GLASS.test(f.kind)) boxes.push({ ...box(poly, f.elev + 150, top), glass: true });
  }
  for (const c of d.columns) if (c.levelId === lv && shownEl(d, c)) boxes.push(box(columnOutline(c), 0, lm.level.ceilingHeight));
  // Stairs, those that come up from below included: as the pieces they are built of. A stair that begins in the room
  // is one of the things that its picture is about.
  for (const s of m.solids) {
    if (s.type !== 'stair') continue;
    const parts: { b: Box; big: number }[] = [];
    for (const p of s.prims) if (p.t === 'prism' && p.poly.length > 2) {
      const c = p.poly[0], z0 = Math.min(linAt(p.z0, c), ...p.poly.map((q) => linAt(p.z0, q))) - z, z1 = Math.max(...p.poly.map((q) => linAt(p.z1, q))) - z;
      if (z1 > 60 && z0 < lm.level.ceilingHeight) parts.push({ b: box(p.poly, z0, z1), big: Math.sqrt(polyArea(p.poly)) * Math.sqrt(Math.max(1, z1 - z0)) });
    }
    const own = s.levelId === lv && parts.filter((x) => pointInPoly(x.b.c, net)).length > parts.length * 0.6, of = own ? n++ : -1, sum = parts.reduce((q, x) => q + x.big, 0) || 1;
    for (const x of parts) boxes.push(own ? { ...x.b, worth: (STAIR * x.big) / sum, of, here: true, many: true } : x.b);
  }
  const walls = d.walls.filter((w) => w.levelId === lv && shownEl(d, w)).map((w): Side => {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, nx = -(w.b.y - w.a.y) / L, ny = (w.b.x - w.a.x) / L, holes: Side['holes'] = [];
    for (const o of d.openings) {
      if (o.wallId !== w.id || !shownEl(d, o) || o.variant === 'niche') continue;
      const def = openingDef(o.kind);
      for (const poly of leaves(o, w)) boxes.push(box(poly, 0, o.height));
      if (!def.glass && !o.leafGlass && o.variant !== 'passage' && openAmount(o, def) < 0.5) continue;
      // (It leads outside when there is no room on one of its sides.)
      const x = w.a.x + ((w.b.x - w.a.x) * o.pos) / L, y = w.a.y + ((w.b.y - w.a.y) * o.pos) / L, by = w.thickness / 2 + 120;
      holes.push({ s0: (o.pos - o.width / 2) / L, s1: (o.pos + o.width / 2) / L, z0: o.sill, z1: o.sill + o.height, door: def.door && o.variant !== 'passage', out: [1, -1].some((k) => !rooms.some((r) => pointInPoly(v2(x + nx * by * k, y + ny * by * k), r))) });
    }
    return { ax: w.a.x, ay: w.a.y, bx: w.b.x, by: w.b.y, half: w.thickness / 2, holes };
  });
  return { boxes, walls, high: lm.level.ceilingHeight, total: Math.max(1, boxes.reduce((s, b) => s + (b.here ? b.worth : 0), 0)) };
}

const COLS = 36, ROWS = 20, N = COLS * ROWS, FLOOR = -1, WALL = -2, OUT = -3;
/**
 * The end of a wall or an open door close by, at the edge of a picture: it stands there like a dark post with the room
 * behind it. (A wall that runs away along the edge is what every picture of a room has.) wall: how far the walls are in
 * every column, mm.
 */
export function postsAt(wall: ArrayLike<number>): number {
  const n = wall.length;
  let sum = 0;
  for (const side of [0, 1]) {
    const at = (i: number) => wall[side ? n - 1 - i : i];
    for (let i = 0, near = Infinity; i < n * 0.42; i++) {
      near = Math.min(near, at(i));
      if (at(i + 1) > at(i) * 1.6 + 300) { sum += ((i + 1) / n) * smooth((2300 - near) / 1300); break; }
    }
  }
  return sum;
}
const smooth = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

export interface Mark { score: number; /** How well each thing is shown. */ seen: Float32Array }

/**
 * A picture taken at x, y, from a height, in a direction (radians), with a slope (the middle of the picture, metres
 * down per metre; upright lines stay upright) and a lens (mm).
 */
export function judge(s: Stage, x: number, y: number, eye: number, dir: number, slope: number, mm: number): Mark {
  const fx = Math.cos(dir), fy = Math.sin(dir), rx = fy, ry = -fx, W = 18 / mm, T = (W * 9) / 16, n = s.boxes.length;
  const got = new Uint16Array(n), alone = new Uint16Array(n), near = new Float32Array(n).fill(1e9), seen = new Float32Array(n);
  // Only what can be in the picture.
  const inCone = (b: Box) => { const px = b.c.x - x, py = b.c.y - y, ahead = px * fx + py * fy, aside = Math.abs(px * rx + py * ry); return ahead > -b.far && aside - b.far * Math.hypot(1, W) < Math.max(0, ahead + b.far) * W; };
  const at: number[] = [];
  for (let i = 0; i < n; i++) if (inCone(s.boxes[i])) at.push(i);
  const tin = new Float64Array(at.length), tout = new Float64Array(at.length), hits: { t: number; s: number; /** How far along the wall a ray moves inside of it (half of the way), as a share of its length. */ k: number; w: Side }[] = [];
  // Through an opening one sees only what does not meet its sides: looked at along the wall, a window is a strip of wall.
  const through = (h: (typeof hits)[number], z: number) => h.w.holes.find((q) => h.s - h.k > q.s0 && h.s + h.k < q.s1 && z > q.z0 && z < q.z1);
  const wall = new Float64Array(COLS).fill(9000);
  let blank = 0, out = 0, deep = 0;
  for (let i = 0; i < COLS; i++) {
    const sx = (((i + 0.5) / COLS) * 2 - 1) * W, dx = fx + rx * sx, dy = fy + ry * sx;
    hits.length = 0;
    for (const w of s.walls) {
      const ex = w.bx - w.ax, ey = w.by - w.ay, k = dx * ey - dy * ex;
      if (Math.abs(k) < 1e-9) continue;
      const t = ((w.ax - x) * ey - (w.ay - y) * ex) / k, q = ((w.ax - x) * dy - (w.ay - y) * dx) / k;
      if (t > 1 && q >= 0 && q <= 1) hits.push({ t, s: q, k: Math.abs((w.half * (dx * ex + dy * ey)) / (k * Math.hypot(ex, ey))), w });
    }
    hits.sort((a, b) => a.t - b.t);
    wall[i] = Math.min(9000, hits.find((h) => !through(h, eye))?.t ?? 9000);
    for (let a = 0; a < at.length; a++) {
      const p = s.boxes[at[a]].poly;
      let t0 = Infinity, t1 = -Infinity;
      for (let j = 0, o = p.length - 1; j < p.length; o = j++) {
        const ex = p[j].x - p[o].x, ey = p[j].y - p[o].y, k = dx * ey - dy * ex;
        if (Math.abs(k) < 1e-9) continue;
        const q = ((p[o].x - x) * dy - (p[o].y - y) * dx) / k;
        if (q < 0 || q > 1) continue;
        const t = ((p[o].x - x) * ey - (p[o].y - y) * ex) / k;
        if (t < t0) t0 = t; if (t > t1) t1 = t;
      }
      tin[a] = t1 > 0 ? Math.max(0, t0) : Infinity; tout[a] = t1;
      // The leaf of a door that stands open is like a wall there, tall furniture is a little less in the way.
      const b = s.boxes[at[a]];
      if (b.z0 < eye && b.z1 > eye + 150 && !b.glass) wall[i] = Math.min(wall[i], tin[a] + (b.of < 0 ? 0 : 600));
    }
    for (let j = 0; j < ROWS; j++) {
      const sy = (1 - ((j + 0.5) / ROWS) * 2) * T - slope;
      let best = sy < 0 ? -eye / sy : sy > 0 ? (s.high - eye) / sy : 1e9, kind = FLOOR, leaves = false, door = Infinity;
      for (const h of hits) {
        if (h.t >= best && !leaves) break;
        const hole = through(h, eye + h.t * sy);
        if (hole) { if (hole.out) { leaves = true; best = 1e9; kind = OUT; } else if (hole.door) door = Math.min(door, h.t); continue; }
        if (h.t < best) { best = h.t; kind = WALL; }
        break;
      }
      let veil = Infinity;
      for (let a = 0; a < at.length; a++) {
        const t0 = tin[a];
        if (t0 === Infinity) continue;
        const b = s.boxes[at[a]], z = eye + t0 * sy;
        const t = z >= b.z0 && z <= b.z1 ? t0 : z > b.z1 && sy < 0 ? (b.z1 - eye) / sy : z < b.z0 && sy > 0 ? (b.z0 - eye) / sy : Infinity;
        if (t > tout[a] && t !== t0) continue;
        if (b.glass) { if (t < veil) veil = t; continue; }
        if (b.worth) alone[at[a]]++;
        if (t < best) { best = t; kind = at[a]; }
      }
      if (veil < best && veil < 1900) blank += 0.6 * smooth((1900 - veil) / 1000);
      if (best > door) { deep += Math.min(8000, door); continue; }
      if (kind >= 0) { got[kind]++; if (best < near[kind]) near[kind] = best; }
      if (kind === OUT) out++;
      // A wall, or something plain and tall, right in front of the camera.
      if ((kind === WALL || (kind >= 0 && s.boxes[kind].z1 > eye + 150)) && best < 1700) blank += smooth((1700 - best) / 900);
      deep += Math.min(8000, kind === OUT ? 8000 : best);
    }
  }
  let things = 0, beyond = 0, clutter = 0;
  const whole = new Map<number, number>();
  for (const i of at) { const k = s.boxes[i].of; if (k >= 0) whole.set(k, (whole.get(k) ?? 0) + got[i] / N); }
  for (const i of at) {
    if (!got[i]) continue;
    const b = s.boxes[i], share = got[i] / N;
    // How much of it is inside the frame: its outline at its foot and its top, as it lies on the picture.
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const q of b.poly) { const px = q.x - x, py = q.y - y, f = Math.max(250, px * fx + py * fy), u = (px * rx + py * ry) / f; u0 = Math.min(u0, u); u1 = Math.max(u1, u); for (const z of [b.z0, b.z1]) { const v = (z - eye) / f + slope; v0 = Math.min(v0, v); v1 = Math.max(v1, v); } }
    const cut = (Math.min(W, u1) - Math.max(-W, u0)) * (Math.min(T, v1) - Math.max(-T, v0)), all = (u1 - u0) * (v1 - v0), inside = all > 0 ? Math.max(0, Math.min(1, cut / all)) : 1;
    const px = x - b.c.x, py = y - b.c.y, l = Math.hypot(px, py) || 1, front = b.fx || b.fy ? (px * b.fx + py * b.fy) / l : 0;
    if (b.worth) { seen[i] = b.many ? 1.4 * b.worth * Math.min(1, inside * 1.2) * Math.min(1, whole.get(b.of)! / 0.09) : b.worth * (got[i] / Math.max(1, alone[i])) ** 0.6 * Math.min(1, inside * 1.2) * Math.min(1, whole.get(b.of)! / 0.02) * (front ? (1 + 0.45 * front) / 1.3 : 0.9); if (b.here) things += seen[i]; else beyond += seen[i]; }
    // Something large in front, cut off by the edge of the picture, or seen from behind.
    // (Less so what the room is about: a bed fills most of the picture of a bedroom.)
    const subject = b.here ? Math.min(1, (1.6 * b.worth) / s.total) : 0;
    clutter += Math.max(0, share - 0.045) * smooth((2600 - near[i]) / 1500) * (1 - inside * 0.8) * (1.2 - 0.5 * front) * 3.2 * (1 - 0.45 * subject * (front > -0.2 ? 1 : 0));
  }
  // A view out of the window, or a long empty floor, is worth little when it shows nothing of the room.
  const part = things / s.total, shows = s.total > 1 ? 0.45 + 0.55 * Math.min(1, part / 0.3) : 1;
  return { score: 1.5 * Math.min(1, part) + Math.min(0.2, 0.08 * beyond) + ((0.6 * deep) / N / 8000 + 0.35 * smooth(out / N / 0.16)) * shows - clutter - (1.3 * blank) / N - 1.2 * postsAt(wall), seen };
}
