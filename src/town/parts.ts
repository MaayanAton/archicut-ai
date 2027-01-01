// 6.1: a house of the neighbourhood as solids for the drawings (sections, elevations, the plan of its roof): walls with
// floors between them, slopes of the roof, balconies, and its openings as thin sheets on the walls. Taken from the same
// shape as the 3D model, in the house's own frame (mm).

import { union } from '../geometry/polybool';
import { type Vec2, v2 } from '../geometry/vec';
import type { Lin } from '../site/prims';
import type { MaterialId } from '../site/types';
import { type Block, type Face, type Form, type Hole, outline, ROOF_T, type Skin, type Slope, wingWidth } from './form';
import type { HouseColors } from './paints';

export type HousePart =
  | { t: 'prism'; poly: Vec2[]; z0: Lin; z1: Lin; color: string; material: MaterialId }
  | { t: 'cyl'; c: Vec2; r: number; z0: number; z1: number; color: string; material: MaterialId }
  /** An upright sheet from a to b: its outline as (distance from a, height), and the ends of the wall it is on. */
  | { t: 'sheet'; a: Vec2; b: Vec2; face: [number, number][]; host: [Vec2, Vec2] | null; color: string; material: MaterialId };

const WALL = 220, SLAB = 220;
const flat = (c: number): Lin => ({ c, cx: 0, cy: 0 });
const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];

const PLAIN: Partial<Record<Skin, [string, MaterialId]>> = {
  stone: ['#d9cdb4', 'stone'], wood: ['#a97b50', 'wood'], slab: ['#d2cdc1', 'concrete'], white: ['#f0ede6', 'plaster'], trim: ['#e9e6de', 'plaster'],
  metal: ['#a6abaf', 'metal'], dark: ['#4a4e52', 'metal'], gravel: ['#cfcac0', 'gravel'], panel: ['#33425c', 'glass'],
};
/** Colour and material of a part of a house in the drawings. */
export function skinInk(skin: Skin, c: HouseColors): [string, MaterialId] {
  switch (skin) {
    case 'wall': return [c.wall, 'plaster'];
    case 'wall2': return [c.wall2, 'plaster'];
    case 'roof': return [c.roof, 'stone'];
    case 'cloth': return [c.cloth, 'rubber'];
    case 'shutter': return [c.shutter, 'wood'];
    default: return PLAIN[skin]!;
  }
}
const GLASS: [string, MaterialId] = ['#9fb6c6', 'glass'];

/** Both ends of a side of a block, from left to right for somebody who looks at it from outside. */
function side(b: Block, f: Face): { ends: [Vec2, Vec2]; at: (u: number, out: number) => Vec2 } {
  switch (f) {
    case 's': return { ends: [v2(b.x0, b.y0), v2(b.x1, b.y0)], at: (u, o) => v2(u, b.y0 - o) };
    case 'n': return { ends: [v2(b.x1, b.y1), v2(b.x0, b.y1)], at: (u, o) => v2(u, b.y1 + o) };
    case 'e': return { ends: [v2(b.x1, b.y0), v2(b.x1, b.y1)], at: (u, o) => v2(b.x1 + o, u) };
    case 'w': return { ends: [v2(b.x0, b.y1), v2(b.x0, b.y0)], at: (u, o) => v2(b.x0 - o, u) };
  }
}
const FACES: Face[] = ['s', 'e', 'n', 'w'];

const kept = new WeakMap<Form, Map<string, HousePart[]>>();
/** The solids of a house (kept: houses that look the same share them; not to be changed). */
export function houseParts(f: Form, c: HouseColors): HousePart[] {
  let of = kept.get(f);
  if (!of) kept.set(f, (of = new Map()));
  const key = JSON.stringify(c), hit = of.get(key);
  if (hit) return hit;
  const out: HousePart[] = [];
  const prism = (poly: Vec2[], z0: number, z1: number, skin: Skin) => { if (z1 - z0 < 1) return; const [color, material] = skinInk(skin, c); out.push({ t: 'prism', poly, z0: flat(z0), z1: flat(z1), color, material }); };
  const sheet = (b: Block, face: Face, line: [number, number][], off: number, [color, material]: [string, MaterialId]) => {
    const s = side(b, face), us = line.map((p) => p[0]), lo = Math.min(...us), hi = Math.max(...us), turn = face === 'n' || face === 'w', a = s.at(turn ? hi : lo, off), z = s.at(turn ? lo : hi, off);
    out.push({ t: 'sheet', a, b: z, face: line.map(([u, h]) => [turn ? hi - u : u - lo, h]), host: s.ends, color, material });
  };
  const box4 = (a: number, b: number, z0: number, z1: number): [number, number][] => [[a, z0], [a, z1], [b, z1], [b, z0]];

  for (const b of f.blocks) {
    const w = b.x1 - b.x0, d = b.y1 - b.y0, roof = b.z1 - (b.edge ?? 0), thin = Math.min(w, d) < WALL * 3, ways = FACES.flatMap((s) => b.holes[s].filter((h) => h.kind === 'through'));
    const up = (poly: Vec2[], z0: number, z1: number, skin: Skin) => {
      const h = b.base ? Math.max(z0, Math.min(z1, b.z0 + b.base.h)) : z0;
      if (b.base) prism(poly, z0, h, b.base.skin);
      prism(poly, h, z1, skin);
    };
    if (ways.length) {
      // A wall of arches: pillars, and what is over the openings.
      const cuts = [...ways].sort((p, q) => p.a - q.a);
      let x = b.x0;
      for (const h of cuts) { up(rect(x, b.y0, h.a, b.y1), b.z0, b.z1, b.skin); prism(rect(h.a, b.y0, h.b, b.y1), h.z1, b.z1, b.skin); x = h.b; }
      up(rect(x, b.y0, b.x1, b.y1), b.z0, b.z1, b.skin);
    } else if (thin) up(rect(b.x0, b.y0, b.x1, b.y1), b.z0, b.z1, b.skin);
    else {
      const o = rect(b.x0, b.y0, b.x1, b.y1), i = rect(b.x0 + WALL, b.y0 + WALL, b.x1 - WALL, b.y1 - WALL);
      FACES.forEach((s, k) => { const n = (k + 1) % 4; up([o[k], o[n], i[n], i[k]], b.z0, b.z1, b.sides?.[s] ?? b.skin); });
      if (b.z0 < 1) prism(i, -SLAB, 0, 'slab');
      else if (b.under) prism(i, b.z0, b.z0 + SLAB, 'slab');
      for (let k = 1; k * f.floorH < roof - 800; k++) if (k * f.floorH > b.z0 + 400) prism(i, k * f.floorH - SLAB, k * f.floorH, 'slab');
      if (b.top) prism(i, roof - SLAB, roof, b.top);
    }
    for (const s of FACES) for (const h of b.holes[s]) {
      if (h.kind === 'through') continue;
      openings(h, (line, off, ink) => sheet(b, s, line, off, ink), box4, c);
    }
  }
  for (const b of f.bits) if (b.from < 2) prism(rect(b.x0, b.y0, b.x1, b.y1), b.z0, b.z1, b.skin);
  for (const r of f.rods) if (r.from < 2) { const [color, material] = skinInk(r.skin, c); out.push({ t: 'cyl', c: v2(r.x, r.y), r: r.r, z0: r.z0, z1: r.z1, color, material }); }
  for (const r of f.roofs) if (r.outer.length > 2) { const l = plane(r.slope); out.push({ t: 'prism', poly: r.outer, z0: { ...l, c: l.c - ROOF_T }, z1: l, color: c.roof, material: 'stone' }); }
  for (const g of f.gables) {
    const dx = g.b.x - g.a.x, dy = g.b.y - g.a.y, L = Math.hypot(dx, dy), u = v2(dx / L, dy / L), n = v2(u.y, -u.x), m = v2((g.a.x + g.b.x) / 2, (g.a.y + g.b.y) / 2), k = (g.top - g.z) / (L / 2), [color, material] = skinInk(g.skin, c);
    const inn = (p: Vec2) => v2(p.x - n.x * WALL, p.y - n.y * WALL), rise = (from: Vec2, dir: number): Lin => ({ c: g.z - (from.x * u.x + from.y * u.y) * dir * k, cx: u.x * dir * k, cy: u.y * dir * k });
    out.push({ t: 'prism', poly: [g.a, m, inn(m), inn(g.a)], z0: flat(g.z), z1: rise(g.a, 1), color, material }, { t: 'prism', poly: [m, g.b, inn(g.b), inn(m)], z0: flat(g.z), z1: rise(g.b, -1), color, material });
    out.push({ t: 'sheet', a: v2(g.a.x + n.x * 8, g.a.y + n.y * 8), b: v2(g.b.x + n.x * 8, g.b.y + n.y * 8), face: [[0, g.z], [L / 2, g.top], [L, g.z]], host: [g.a, g.b], color, material });
  }
  for (const t of f.tanks) prism(rect(t.x0, t.y - t.r, t.x1, t.y + t.r), t.z - t.r, t.z + t.r, 'white');
  for (const t of f.tilts) { const k = (t.z1 - t.z0) / (t.y1 - t.y0), z: Lin = { c: t.z0 - t.y0 * k, cx: 0, cy: k }, [color, material] = skinInk('panel', c); out.push({ t: 'prism', poly: rect(t.x0, t.y0, t.x1, t.y1), z0: { ...z, c: z.c - 90 }, z1: z, color, material }); }
  for (const r of f.rails) {
    const ink: [string, MaterialId] = r.kind === 'glass' ? ['#c3d3dc', 'glass'] : r.kind === 'wall' ? skinInk('wall', c) : ['#c4c7ca', 'metal'];
    for (let i = 0; i + 1 < r.pts.length; i++) {
      const a = v2(r.pts[i][0], r.pts[i][1]), b = v2(r.pts[i + 1][0], r.pts[i + 1][1]), L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L > 60) out.push({ t: 'sheet', a, b, face: [[0, r.z], [0, r.z + r.h], [L, r.z + r.h], [L, r.z]], host: null, color: ink[0], material: ink[1] });
    }
  }
  of.set(key, out);
  return out;
}
const plane = (s: Slope): Lin => ({ c: s.c, cx: s.cx, cy: s.cy });

/** A window, a door or a garage as sheets on its wall. */
function openings(h: Hole, put: (line: [number, number][], off: number, ink: [string, MaterialId]) => void, box: (a: number, b: number, z0: number, z1: number) => [number, number][], c: HouseColors) {
  const line = outline(h, 10);
  if (h.kind === 'door') { put(line, 12, [c.door, 'wood']); return; }
  if (h.kind === 'garage') { put(line, 12, ['#d9d6cf', 'metal']); return; }
  put(line, 12, GLASS);
  const n = Math.max(1, h.leaves ?? 1);
  if (!h.arch) for (let i = 1; i < n; i += 2) { const s = (h.b - h.a) / n; put(box(h.a + s * i, h.a + s * Math.min(n, i + 1), h.z0, h.z1), 14, GLASS); }
  if (h.shut && !h.arch) put(box(h.a, h.b, h.z1 - (h.z1 - h.z0) * h.shut, h.z1), 16, [c.shutter, 'wood']);
  if (h.wings) { const w = wingWidth(h), top = h.arch ? h.z1 - (h.z1 - h.z0) * 0.12 : h.z1; put(box(h.a - w, h.a, h.z0, top), 14, [c.shutter, 'wood']); put(box(h.b, h.b + w, h.z0, top), 14, [c.shutter, 'wood']); }
}

/** One layer of the roof plan: paths in the house's frame, to be drawn from the first to the last. */
export interface PlanShape { d: string; fill: string | null; /** Colour of the line (null: none) and its width in mm of paper. */ line: string | null; w: number }

const shade = (hex: string, k: number) => { const n = parseInt(hex.replace('#', ''), 16), f = (v: number) => Math.max(0, Math.min(255, Math.round(k <= 1 ? v * k : v + (255 - v) * (k - 1)))); return `#${((1 << 24) | (f((n >> 16) & 255) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).slice(1)}`; };
/** The colour of a sloping roof in a plan (its height rises by cx, cy): light comes from the upper left corner of the sheet, as in every drawn plan. */
export const sunlit = (hex: string, cx: number, cy: number) => { const toward = (cx * 0.6 - cy * 0.8) / (Math.hypot(cx, cy) || 1); return shade(hex, toward > 0 ? 1.42 - 0.2 * (1 - toward) : 1.22 + 0.16 * toward); };
const pathOf = (p: Vec2[]) => `M${p.map((q) => `${Math.round(q.x)} ${Math.round(q.y)}`).join('L')}Z`;

const plans = new WeakMap<Form, Map<string, PlanShape[]>>();
/** The house from above, as architects draw it in a site plan: the slopes of the roof lighter and darker by their direction, ridges, edges of flat roofs, terraces and balconies. */
export function housePlan(f: Form, c: HouseColors): PlanShape[] {
  let of = plans.get(f);
  if (!of) plans.set(f, (of = new Map()));
  const key = `${c.wall}|${c.wall2}|${c.roof}`, hit = of.get(key);
  if (hit) return hit;
  const list: { z: number; d: string; fill: string | null; line: string | null; w: number }[] = [], under: Vec2[][] = [];
  const add = (z: number, poly: Vec2[], fill: string) => { list.push({ z, d: pathOf(poly), fill, line: '#6f6a60', w: 0.13 }); under.push(poly); };
  for (const b of f.blocks) {
    if (b.top) add(b.z1 - (b.edge ?? 0), rect(b.x0, b.y0, b.x1, b.y1), '#f4f1ea');
    // The inner line of the walls that stand over a flat roof.
    if (b.edge && Math.min(b.x1 - b.x0, b.y1 - b.y0) > 1500) list.push({ z: b.z1, d: pathOf(rect(b.x0 + 230, b.y0 + 230, b.x1 - 230, b.y1 - 230)), fill: null, line: '#8d877b', w: 0.1 });
  }
  for (const r of f.roofs) {
    const s = r.slope;
    add(r.outer.reduce((m, q) => m + s.c + s.cx * q.x + s.cy * q.y, 0) / r.outer.length, r.outer, sunlit(c.roof, s.cx, s.cy));
  }
  for (const b of f.bits) if (b.from < 2 && (b.x1 - b.x0) * (b.y1 - b.y0) > 120000) add(b.z1, rect(b.x0, b.y0, b.x1, b.y1), b.skin === 'cloth' ? shade(c.cloth, 1.5) : '#ffffff');
  for (const t of f.tilts) add(t.z1, rect(t.x0, t.y0, t.x1, t.y1), '#c5cedb');
  for (const t of f.tanks) add(t.z + t.r, rect(t.x0, t.y - t.r, t.x1, t.y + t.r), '#ffffff');
  for (const r of f.ridges) list.push({ z: Math.max(r[2], r[5]) + 1, d: `M${Math.round(r[0])} ${Math.round(r[1])}L${Math.round(r[3])} ${Math.round(r[4])}`, fill: null, line: '#5a3b30', w: 0.2 });
  list.sort((p, q) => p.z - q.z);
  const out: PlanShape[] = [];
  list.forEach((q, i) => {
    const last = out[out.length - 1];
    // Neighbours in the same colour and height are one path.
    if (last && last.fill === q.fill && last.line === q.line && q.z - list[i - 1].z < 5) last.d += q.d;
    else out.push({ d: q.d, fill: q.fill, line: q.line, w: q.w });
  });
  // The outline of the whole house.
  out.push({ d: union(under).map((r) => pathOf(r.outer)).join(''), fill: null, line: '#1f1d1a', w: 0.35 });
  of.set(key, out);
  return out;
}
