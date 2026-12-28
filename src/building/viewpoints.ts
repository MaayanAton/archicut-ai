// 6.1: where to stand to photograph a room. Every place in the room and every direction gets a mark: how deep the
// view is, how much of the furniture is seen and not hidden, windows in the picture, and nothing big right in front of
// the lens. The templates use the best one for their saved cameras, and the photo mode offers the best few of a room.

import { type Vec2, v2 } from '../geometry/vec';
import type { BuildingData, Opening, Wall } from './types';
import { openAmount } from './doors61';
import { openingDef } from './openings';
import { columnOutline, furnitureOutline, shownEl, type BuildingModel } from './model';
import { pointInPoly } from '../site/poly';

export interface Viewpoint { pos: [number, number, number]; target: [number, number, number]; fov: number; score: number }

interface Seg { ax: number; ay: number; bx: number; by: number; /** Parts of the wall that are glass, as shares of its length. */ glass: [number, number][] }
interface Thing { poly: Vec2[]; c: Vec2; z0: number; z1: number; r: number; /** Farthest corner from the middle. */ far: number }
const farOf = (t: Omit<Thing, 'far'>): Thing => ({ ...t, far: t.poly.reduce((m, q) => Math.max(m, Math.hypot(q.x - t.c.x, q.y - t.c.y)), 0) + 1 });
/** A spot that a picture should show, with the worth of the piece of furniture around it. */
interface Spot { x: number; y: number; r: number; worth: number; /** Where its front looks, for what is best seen from the front. */ fx: number; fy: number }

const EYE = 1450, STEP = 5, HALF = 38;

/** Distance along a ray to a segment (Infinity: not met), and where on it. */
function hit(ox: number, oy: number, dx: number, dy: number, ax: number, ay: number, bx: number, by: number): [number, number] {
  const ex = bx - ax, ey = by - ay, k = dx * ey - dy * ex;
  if (Math.abs(k) < 1e-9) return [Infinity, 0];
  const t = ((ax - ox) * ey - (ay - oy) * ex) / k, s = ((ax - ox) * dy - (ay - oy) * dx) / k;
  return t > 1 && s >= 0 && s <= 1 ? [t, s] : [Infinity, 0];
}
const polyHit = (ox: number, oy: number, dx: number, dy: number, p: Vec2[]) => { let t = Infinity; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; t = Math.min(t, hit(ox, oy, dx, dy, p[i].x, p[i].y, q.x, q.y)[0]); } return t; };
const edgeDist = (x: number, y: number, p: Vec2[]) => {
  let m = Infinity;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], ex = b.x - a.x, ey = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey || 1))); m = Math.min(m, Math.hypot(x - a.x - ex * t, y - a.y - ey * t)); }
  return m;
};

/** What a picture of a room should show: the worth of an item in it. */
function worthOf(kind: string, w: number, d: number, h: number): number {
  if (/^rug|^curtain|^blind|^wall-art|^downlight|^ceiling|^spots|^led|^mirror/.test(kind)) return 0;
  return Math.min(2.6, Math.sqrt(Math.max(w, d) * Math.max(h, Math.min(w, d))) / 1000) * (/^wardrobe|^bookcase|^fridge|^plant|^tree|^lamp/.test(kind) ? 0.35 : /^bed|^sofa|^kitchen|^bath|^dining-(table|round|oval)/.test(kind) ? 1.4 : 1);
}

/** The leaves of a hinged door that stands open, as thin outlines. */
function leaves(o: Opening, w: Wall): Vec2[][] {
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

/** The best places to photograph a room from, best first; the others look from another side. */
export function roomViews(d: BuildingData, m: BuildingModel, roomId: string, n = 3): Viewpoint[] {
  const lm = m.levels.find((l) => l.rooms.some((r) => r.room.id === roomId)), net = lm?.rooms.find((r) => r.room.id === roomId)?.net;
  if (!lm || !net) return [];
  const lv = lm.level.id, base = lm.level.elevation, eye = Math.min(EYE, lm.level.ceilingHeight - 500);
  const walls: Seg[] = d.walls.filter((w) => w.levelId === lv && shownEl(d, w)).map((w) => {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
    const glass = d.openings.filter((o) => o.wallId === w.id && shownEl(d, o) && !/^door(?!-glass|-sliding|-garden)/.test(o.kind) && o.sill < eye && o.sill + o.height > eye).map((o): [number, number] => [(o.pos - o.width / 2) / L, (o.pos + o.width / 2) / L]);
    return { ax: w.a.x, ay: w.a.y, bx: w.b.x, by: w.b.y, glass };
  });
  const items = d.furniture.filter((f) => f.levelId === lv && shownEl(d, f) && f.h > 40);
  const things: Thing[] = items.map((f) => farOf({ poly: furnitureOutline(f), c: f.p, z0: f.elev, z1: f.elev + f.h, r: Math.hypot(f.w, f.d) / 2 }));
  for (const c of d.columns.filter((x) => x.levelId === lv)) things.push(farOf({ poly: columnOutline(c), c: c.p, z0: 0, z1: 1e5, r: 0 }));
  for (const w of d.walls.filter((x) => x.levelId === lv && shownEl(d, x))) for (const o of d.openings.filter((x) => x.wallId === w.id && shownEl(d, x))) for (const poly of leaves(o, w)) things.push(farOf({ poly, c: v2((poly[0].x + poly[2].x) / 2, (poly[0].y + poly[2].y) / 2), z0: 0, z1: o.height, r: o.width / 2 }));
  // Long items are looked at in three places, so that a picture with half of a kitchen counts as half.
  const spots: Spot[] = items.filter((f) => pointInPoly(f.p, net)).flatMap((f) => {
    const q = worthOf(f.kind, f.w, f.d, f.h), long = Math.max(f.w, f.d) > 1200, a = ((f.rot + (f.d > f.w ? 90 : 0)) * Math.PI) / 180, L = Math.max(f.w, f.d), r = (f.rot * Math.PI) / 180, k0 = /^bed|^sofa|^kitchen|^armchair|^tv|^basin|^desk|^vanity/.test(f.kind) ? 0.4 : 0;
    return (long ? [-0.36, 0, 0.36] : [0]).map((k) => ({ x: f.p.x + Math.cos(a) * L * k, y: f.p.y + Math.sin(a) * L * k, r: long ? Math.min(f.w, f.d) / 2 + L * 0.14 : Math.hypot(f.w, f.d) / 2, worth: long ? q / 3 : q, fx: Math.sin(r) * k0, fy: -Math.cos(r) * k0 }));
  });
  const total = Math.max(1, spots.reduce((s, x) => s + x.worth, 0));
  // Only what stands (not lamps under the ceiling, nor pictures on a wall) can be in the way.
  const bodies = things.filter((t) => t.z0 < eye + 250 && t.z1 > 600);
  const xs = net.map((p) => p.x), ys = net.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const step = Math.max(250, Math.sqrt(((x1 - x0) * (y1 - y0)) / 380)), rays = 360 / STEP, half = Math.round(HALF / STEP), rad = Math.PI / 180;
  const dirs = Array.from({ length: rays }, (_, i) => [Math.cos(i * STEP * rad), Math.sin(i * STEP * rad)]);
  const all: Viewpoint[] = [];
  for (let y = y0 + 380; y <= y1 - 380 + 1; y += step) for (let x = x0 + 380; x <= x1 - 380 + 1; x += step) {
    const p = v2(x, y);
    if (!pointInPoly(p, net) || walls.some((w) => edgeDist(x, y, [v2(w.ax, w.ay), v2(w.bx, w.by)]) < 420)) continue;
    if (bodies.some((t) => (t.z1 > 1000 || t.z0 > 300) && t.z1 > eye - 500 && (pointInPoly(p, t.poly) || edgeDist(x, y, t.poly) < 450))) continue;
    const on = bodies.some((t) => pointInPoly(p, t.poly)) ? 0.12 : 0;
    // How far every direction sees, and how near something stands that would fill the picture.
    const far = new Float64Array(rays), near = new Float64Array(rays).fill(Infinity), block = new Float64Array(rays).fill(Infinity);
    for (const b of bodies) {
      // Only the directions that a circle around the thing covers can meet it.
      const cx = b.c.x - x, cy = b.c.y - y, dist = Math.hypot(cx, cy), at = Math.atan2(cy, cx) / rad, wide = dist > b.far ? Math.asin(b.far / dist) / rad : 180;
      const high = b.z1 > eye - 250, close = dist < b.r + 1100;
      if (high || close) for (let i = Math.ceil((at - wide) / STEP), k = 0; i * STEP <= at + wide && k < rays; i++, k++) {
        const j = ((i % rays) + rays) % rays, t = polyHit(x, y, dirs[j][0], dirs[j][1], b.poly);
        if (high) block[j] = Math.min(block[j], t);
        if (close) near[j] = Math.min(near[j], t + (b.z1 < eye - 350 ? 350 : 0));
      }
    }
    for (let i = 0; i < rays; i++) {
      let t = 9000, bonus = 0;
      for (const w of walls) { const [q, s] = hit(x, y, dirs[i][0], dirs[i][1], w.ax, w.ay, w.bx, w.by); if (q < t) { t = q; bonus = w.glass.some(([g0, g1]) => s > g0 && s < g1) ? 1600 : 0; } }
      far[i] = Math.min(7500, block[i] < t ? block[i] : t + bonus);
    }
    // Near the lens an item is cut by the edge of the picture; behind a tall one it is not seen.
    const seen = spots.filter((t) => t.worth > 0).map((t) => { const dist = Math.hypot(t.x - x, t.y - y), a = Math.atan2(t.y - y, t.x - x), i = ((Math.round((a * 180) / Math.PI / STEP) % rays) + rays) % rays; return { a, v: far[i] + t.r + 200 < dist ? 0 : t.worth * Math.max(0, Math.min(1, (dist - 900) / 1300)) * (1 + (t.fx * (x - t.x) + t.fy * (y - t.y)) / (dist || 1)) }; });
    for (let i = 0; i < rays; i += 2) {
      let depth = 0, close = 0, cut = 0, w = 0;
      for (let k = -half; k <= half; k++) { const j = (i + k + rays) % rays, q = 1 - 0.4 * Math.abs(k / half); depth += far[j] * q; w += q; close += Math.max(0, 1 - near[j] / 950) * q; if (far[j] < 1400) cut += q; }
      const a0 = (i * STEP * Math.PI) / 180;
      let items = 0;
      for (const s of seen) { let da = Math.abs(s.a - a0); if (da > Math.PI) da = 2 * Math.PI - da; const g = (da * 180) / Math.PI; if (g < HALF) items += s.v * (g < HALF * 0.65 ? 1 : 0.6); }
      const score = 1.6 * (items / total) + (0.8 * depth) / w / 7500 - (close / w) * 1.6 - (cut / w) * 1.1 - on;
      const dir = [Math.cos(a0), Math.sin(a0)];
      all.push({ pos: [Math.round(x), Math.round(y), base + eye], target: [Math.round(x + dir[0] * 3500), Math.round(y + dir[1] * 3500), base + eye - 330], fov: 58, score: Math.round(score * 1000) / 1000 });
    }
  }
  all.sort((a, b) => b.score - a.score);
  const out: Viewpoint[] = [];
  const turn = (v: Viewpoint) => Math.atan2(v.target[1] - v.pos[1], v.target[0] - v.pos[0]);
  for (const v of all) {
    if (out.length >= n || v.score < (out[0]?.score ?? 0) - 0.55) break;
    if (out.every((o) => { let da = Math.abs(turn(o) - turn(v)); if (da > Math.PI) da = 2 * Math.PI - da; return da > 0.9 || Math.hypot(o.pos[0] - v.pos[0], o.pos[1] - v.pos[1]) > Math.max(1800, (x1 - x0 + y1 - y0) / 4); })) out.push(v);
  }
  return out;
}
