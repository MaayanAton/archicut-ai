// 6.1: where to stand to photograph a room. Every place in the room and every direction gets a mark: how deep the
// view is, how much of the furniture is seen and not hidden, windows in the picture, and nothing big right in front of
// the lens. The pictures of the best of them are then judged as a whole (framing.ts). The templates use the best one for
// their saved cameras, and the photo mode offers the best few of a room.

import { type Vec2, v2 } from '../geometry/vec';
import type { BuildingData } from './types';
import { judge, leaves, type Mark, stageOf, worthOf } from './framing';
import { columnOutline, furnitureOutline, shownEl, type BuildingModel } from './model';
import { pointInPoly, polyArea } from '../site/poly';
import { openAmount } from './doors61';
import { openingDef } from './openings';

export interface Viewpoint { pos: [number, number, number]; target: [number, number, number]; fov: number; score: number; /** The lens with which it was judged, mm. */ mm?: number }

interface Seg { ax: number; ay: number; bx: number; by: number; /** Parts of the wall that are glass, as shares of its length. */ glass: [number, number][] }
interface Thing { poly: Vec2[]; c: Vec2; z0: number; z1: number; r: number; /** Farthest corner from the middle. */ far: number }
const farOf = (t: Omit<Thing, 'far'>): Thing => ({ ...t, far: t.poly.reduce((m, q) => Math.max(m, Math.hypot(q.x - t.c.x, q.y - t.c.y)), 0) + 1 });
/** A spot that a picture should show, with the worth of the piece of furniture around it. */
interface Spot { x: number; y: number; r: number; worth: number; /** Where its front looks, for what is best seen from the front. */ fx: number; fy: number }

/** The eyes, and how much lower than them the middle of the picture is at 3.5 m. */
const EYE = 1450, DOWN = 330, STEP = 5, HALF = 38, LENS = 23, WIDE = 18, WIDEST = 16;
/** How much steeper a picture of a small room may look down, so that what stands low in it is seen, and what that costs. */
const STEEP: [slope: number, less: number][] = [[DOWN / 3500, 0], [0.2, 0.02], [0.3, 0.05]];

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

export interface ViewOpts {
  /** Only places that someone can walk to (for the walk and the film). */
  fits?: (x: number, y: number) => boolean;
  /** For a photo: a small room is also looked at from its doors, and with a wider lens. */
  photo?: boolean;
}

/** The best places to photograph a room from, best first; the others look from another side. */
export function roomViews(d: BuildingData, m: BuildingModel, roomId: string, n = 3, o: ViewOpts = {}): Viewpoint[] {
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
    if (o.fits && !o.fits(x, y)) continue;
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
      all.push({ pos: [Math.round(x), Math.round(y), base + eye], target: [Math.round(x + dir[0] * 3500), Math.round(y + dir[1] * 3500), base + eye - DOWN], fov: 58, score: Math.round(score * 1000) / 1000 });
    }
  }
  all.sort((a, b) => b.score - a.score);
  const turn = (v: Viewpoint) => Math.atan2(v.target[1] - v.pos[1], v.target[0] - v.pos[0]), apart = (a: Viewpoint, b: Viewpoint) => { const t = Math.abs(turn(a) - turn(b)); return t > Math.PI ? 2 * Math.PI - t : t; };
  const away = (a: Viewpoint, b: Viewpoint) => Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1]);
  // The pictures themselves, of the best that differ from each other.
  const some: (Viewpoint & { mark: Mark })[] = [], stage = stageOf(d, m, lm, net);
  for (const v of all) {
    if (some.length >= 70 || v.score < all[0].score - 0.9) break;
    if (some.every((o) => away(o, v) > 480 || apart(o, v) > 0.25)) some.push({ ...v, mark: judge(stage, v.pos[0], v.pos[1], eye, turn(v), DOWN / 3500, LENS) });
  }
  const size = polyArea(net);
  if (o.photo && size < 18e6) {
    // In the doorway, and just inside of it.
    for (const w of d.walls) if (w.levelId === lv && shownEl(d, w)) for (const x of d.openings) {
      if (x.wallId !== w.id || !shownEl(d, x) || x.sill > 50 || x.width < 600 || !(x.variant === 'passage' || (openingDef(x.kind).door && openAmount(x, openingDef(x.kind)) > 0.6))) continue;
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1, ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, cx = w.a.x + ux * x.pos, cy = w.a.y + uy * x.pos, by = w.thickness / 2, k = [1, -1].find((q) => pointInPoly(v2(cx - uy * q * (by + 200), cy + ux * q * (by + 200)), net));
      if (!k) continue;
      for (const off of [0, by + 120]) for (let a = -45; a <= 45; a += 9) {
        const at = Math.atan2(ux * k, -uy * k) + a * rad, px = cx - uy * k * off, py = cy + ux * k * off;
        some.push({ pos: [Math.round(px), Math.round(py), base + eye], target: [Math.round(px + Math.cos(at) * 3500), Math.round(py + Math.sin(at) * 3500), base + eye - DOWN], fov: 58, score: 0, mark: judge(stage, px, py, eye, at, DOWN / 3500, LENS) });
      }
    }
    some.sort((a, b) => b.mark.score - a.mark.score);
    for (const v of some.slice(0, 30)) for (const [mm, more] of [[LENS, 0], [WIDE, 0.07], ...(size < 7e6 ? [[WIDEST, 0.12]] : [])]) for (const [slope, less] of STEEP) {
      if (mm === LENS && !less) continue;
      const mark = judge(stage, v.pos[0], v.pos[1], eye, turn(v), slope, mm);
      some.push({ ...v, target: [v.target[0], v.target[1], base + eye - Math.round(slope * 3500)], mm, mark: { ...mark, score: mark.score - more - less } });
    }
  }
  if (o.photo && size < 18e6) {
    // With the back to a wall or right in a corner, as one photographs a small room: its whole depth lies before the lens.
    const turnIn = net.reduce((q, p, i) => { const r = net[(i + 1) % net.length]; return q + p.x * r.y - r.x * p.y; }, 0) > 0 ? 1 : -1, from: ((typeof some)[number] & { at: number })[] = [];
    const take = (p: Vec2, at: number, mm: number, slope: number, less: number) => {
      const mark = judge(stage, p.x, p.y, eye, at, slope, mm);
      return { pos: [Math.round(p.x), Math.round(p.y), base + eye] as Viewpoint['pos'], target: [Math.round(p.x + Math.cos(at) * 3500), Math.round(p.y + Math.sin(at) * 3500), base + eye - Math.round(slope * 3500)] as Viewpoint['target'], fov: 58, score: less, mm, at, mark: { ...mark, score: mark.score - less } };
    };
    for (let i = 0; i < net.length; i++) {
      const a = net[i], b = net[(i + 1) % net.length], L = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / L, uy = (b.y - a.y) / L, n = Math.max(1, Math.ceil((L - 380) / 620));
      if (L < 700) continue;
      const mid = Math.atan2(ux * turnIn, -uy * turnIn);
      for (let k = 0; k <= n; k++) {
        const t = 190 + ((L - 380) * k) / n, p = v2(a.x + ux * t - uy * turnIn * 190, a.y + uy * t + ux * turnIn * 190);
        if (!pointInPoly(p, net) || bodies.some((q) => q.z1 > eye - 350 && (pointInPoly(p, q.poly) || edgeDist(p.x, p.y, q.poly) < 260))) continue;
        const over = bodies.some((q) => pointInPoly(p, q.poly)) ? 0.15 : 0.09;
        for (let q = -75; q <= 75; q += 15) from.push(take(p, mid + q * rad, WIDE, 0.2, over));
      }
    }
    from.sort((a, b) => b.mark.score - a.mark.score);
    for (const v of from.slice(0, 14)) {
      const p = v2(v.pos[0], v.pos[1]);
      for (const q of [-7, 0, 7]) for (const [mm, slope, less] of [[WIDE, 0.3, 0.03], [LENS, 0.2, -0.07], ...(q ? [[WIDE, 0.2, 0]] : []), ...(size < 7e6 ? [[WIDEST, 0.3, 0.08]] : [])]) from.push(take(p, v.at + q * rad, mm, slope, v.score + less));
    }
    from.sort((a, b) => b.mark.score - a.mark.score);
    for (const { at: _, ...v } of from.slice(0, 60)) some.push(v);
  }
  // The best first; each of the next looks from elsewhere, and rather at what has not been seen well yet.
  const out: Viewpoint[] = [], shown = new Float32Array(stage.boxes.length);
  while (out.length < n) {
    let best: (typeof some)[number] | null = null, high = -Infinity;
    for (const v of some) {
      if (!out.every((o) => apart(o, v) > 0.9 || away(o, v) > Math.max(1800, (x1 - x0 + y1 - y0) / 4))) continue;
      let again = 0, sum = 0;
      if (out.length) for (let i = 0; i < shown.length; i++) { again += Math.min(shown[i], v.mark.seen[i]); sum += v.mark.seen[i]; }
      const q = v.mark.score - (sum ? 0.25 * (again / sum) : 0);
      if (q > high) { best = v; high = q; }
    }
    if (!best || (out.length && best.mark.score < out[0].score - 0.5)) break;
    const { mark, ...v } = best;
    out.push({ mm: LENS, ...v, score: Math.round(mark.score * 1000) / 1000 });
    for (let i = 0; i < shown.length; i++) shown[i] = Math.max(shown[i], mark.seen[i]);
  }
  return out;
}
