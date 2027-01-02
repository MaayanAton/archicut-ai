// 6.0: scatter plants over an area (lawn, planting bed, zone…). The result is ordinary, editable plant elements:
// each one can be moved, resized or deleted like a plant placed by hand, and the whole scatter is one undo step.

import { type Vec2, v2 } from '../geometry/vec';
import type { SiteData, SiteElement } from './types';
import { LIBRARY, lib, makeElement, prm } from './library';
import { elementOutline, pointSize } from './outline';
import { closestOnSegment, pointInPoly, signedArea } from './poly';
import { rng } from '../render6/noise';

/** Ready-made plant mixes (each point picks one of the kinds). */
export const SCATTER_MIXES: { id: string; label: string; kinds: string[]; spacing: number }[] = [
  { id: 'mix-trees', label: 'תערובת עצי צל', kinds: ['tree-round', 'tree-oak', 'tree-olive', 'tree-jacaranda'], spacing: 7000 },
  { id: 'mix-orchard', label: 'מטע עצי פרי', kinds: ['tree-citrus', 'tree-olive'], spacing: 4500 },
  { id: 'mix-shrubs', label: 'תערובת שיחים', kinds: ['shrub', 'shrub-rosemary', 'shrub-oleander', 'shrub-boxwood'], spacing: 1600 },
  { id: 'mix-meadow', label: 'פרחים ועשבי נוי', kinds: ['flowers', 'shrub-lavender', 'grass-ornamental'], spacing: 900 },
  { id: 'mix-dry', label: 'גינה חסכונית במים', kinds: ['agave', 'grass-ornamental', 'shrub-rosemary', 'cactus', 'shrub-lavender'], spacing: 1400 },
];

/** Areas that plants can be scattered over. */
const AREA_KINDS = new Set(['lot', 'zone', 'terrace', 'gravel', 'plaza', 'seating']);
export const canScatterIn = (e: SiteElement) => e.geom.type === 'area' && (lib(e.kind).category === 'plants' || AREA_KINDS.has(e.kind));

/** Plant kinds that can be scattered one by one (trees, shrubs, flowers). */
export const scatterPlants = () => LIBRARY.filter((l) => l.category === 'plants' && l.geom === 'point');

/** Hard areas and lines that plants keep off (paths, plazas, buildings, water, sport courts). */
const HARD_AREAS = new Set(['plaza', 'seating', 'deck', 'building', 'pond', 'sport']);

export interface ScatterOpts {
  /** A plant kind or a mix id. */
  plant: string;
  /** Distance between plants (mm, at least). */
  spacing: number;
  /** Distance kept from the area's edge (mm). */
  margin: number;
  /** Size variation, 0..0.5 (± share of the library size). */
  vary: number;
  seed: number;
  /** Keep off paths, hard surfaces and the items already in the area. */
  avoid: boolean;
}

export const MAX_SCATTER = 400;

/** Default spacing for a plant or a mix: about the crown width. */
export function defaultSpacing(plant: string): number {
  const mix = SCATTER_MIXES.find((m) => m.id === plant);
  if (mix) return mix.spacing;
  const L = lib(plant);
  const dia = L.params.dia ?? L.params.w ?? 1000;
  return Math.round((dia * (L.sub === 'עצים' ? 0.9 : 1.15)) / 100) * 100;
}

const distToRing = (p: Vec2, pts: Vec2[]) => {
  let d = Infinity;
  for (let i = 0; i < pts.length; i++) d = Math.min(d, closestOnSegment(p, pts[i], pts[(i + 1) % pts.length]).d);
  return d;
};

/** What a scatter keeps off: polygons (hard areas, wide lines) and circles (items already placed). */
export function scatterObstacles(d: SiteData, area: SiteElement): { polys: Vec2[][]; circles: { c: Vec2; r: number }[] } {
  const polys: Vec2[][] = [], circles: { c: Vec2; r: number }[] = [];
  for (const e of d.elements) {
    if (e.id === area.id) continue;
    const L = lib(e.kind);
    if (e.geom.type === 'point') {
      if (!L.solid && e.kind !== 'text') continue;
      if (e.kind === 'text') continue;
      const s = pointSize(e);
      circles.push({ c: e.geom.p, r: Math.max(s.w, s.d) / 2 });
    } else if (e.geom.type === 'line') {
      if (prm(e, 'width') > 0) polys.push(elementOutline(e));
    } else if (e.geom.type === 'area' && HARD_AREAS.has(e.kind)) polys.push(elementOutline(e));
  }
  return { polys, circles };
}

/**
 * Points spread evenly (Poisson disk: no two closer than the spacing) inside the area, away from its edge, outside
 * the obstacles. Deterministic for a seed.
 */
export function scatterPoints(poly: Vec2[], o: { spacing: number; margin: number; seed: number }, obs: { polys: Vec2[][]; circles: { c: Vec2; r: number }[] } = { polys: [], circles: [] }, max = MAX_SCATTER): Vec2[] {
  const sp = Math.max(200, o.spacing);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of poly) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
  if (!Number.isFinite(minX)) return [];
  const R = rng(o.seed);
  const ok = (p: Vec2) => {
    if (!pointInPoly(p, poly) || distToRing(p, poly) < o.margin) return false;
    for (const q of obs.polys) if (pointInPoly(p, q) || distToRing(p, q) < sp * 0.35) return false;
    for (const c of obs.circles) if (Math.hypot(p.x - c.c.x, p.y - c.c.y) < c.r + sp * 0.4) return false;
    return true;
  };
  // Bridson's algorithm on a grid of cells of size sp/√2.
  const cell = sp / Math.SQRT2;
  const gw = Math.ceil((maxX - minX) / cell) + 1, gh = Math.ceil((maxY - minY) / cell) + 1;
  if (gw * gh > 4e6) return [];
  const grid = new Int32Array(gw * gh).fill(-1);
  const out: Vec2[] = [], active: number[] = [];
  const put = (p: Vec2) => { const i = out.length; out.push(p); active.push(i); grid[Math.floor((p.y - minY) / cell) * gw + Math.floor((p.x - minX) / cell)] = i; };
  const far = (p: Vec2) => {
    const gx = Math.floor((p.x - minX) / cell), gy = Math.floor((p.y - minY) / cell);
    for (let y = Math.max(0, gy - 2); y <= Math.min(gh - 1, gy + 2); y++)
      for (let x = Math.max(0, gx - 2); x <= Math.min(gw - 1, gx + 2); x++) {
        const j = grid[y * gw + x];
        if (j >= 0 && Math.hypot(out[j].x - p.x, out[j].y - p.y) < sp) return false;
      }
    return true;
  };
  // Seeds: several tries over the area (an area can be split by paths into separate parts).
  const seedTries = Math.min(4000, Math.max(60, Math.round(((maxX - minX) * (maxY - minY)) / (sp * sp))));
  for (let t = 0; t < seedTries && out.length < max; t++) {
    const p = v2(minX + R() * (maxX - minX), minY + R() * (maxY - minY));
    if (!ok(p) || !far(p)) continue;
    put(p);
    while (active.length && out.length < max) {
      const ai = Math.floor(R() * active.length), base = out[active[ai]];
      let found = false;
      for (let k = 0; k < 24; k++) {
        const a = R() * Math.PI * 2, rr = sp * (1 + R());
        const q = v2(base.x + Math.cos(a) * rr, base.y + Math.sin(a) * rr);
        if (q.x < minX || q.y < minY || q.x > maxX || q.y > maxY) continue;
        if (ok(q) && far(q)) { put(q); found = true; break; }
      }
      if (!found) active.splice(ai, 1);
    }
  }
  return out;
}

/** The plant elements of a scatter (not yet in the project). */
export function scatterElements(d: SiteData, area: SiteElement, o: ScatterOpts, newId: () => string): SiteElement[] {
  if (area.geom.type !== 'area') return [];
  const poly = elementOutline(area);
  if (Math.abs(signedArea(poly)) < 1) return [];
  const obs = o.avoid ? scatterObstacles(d, area) : { polys: [], circles: [] };
  const pts = scatterPoints(poly, o, obs);
  const mix = SCATTER_MIXES.find((m) => m.id === o.plant);
  const kinds = mix ? mix.kinds : [o.plant];
  const R = rng(o.seed * 7 + 3);
  // Plants on a raised bed or a level terrace stand on it, not on the ground below.
  const onLevel = area.kind === 'terrace' ? { elevMode: 'absolute' as const, elev: prm(area, 'level') } : area.kind === 'bed' ? { elevMode: 'ground' as const, elev: prm(area, 'h') } : null;
  return pts.map((p) => {
    const kind = kinds[Math.floor(R() * kinds.length) % kinds.length];
    const L = lib(kind);
    const f = 1 + o.vary * (2 * R() - 1);
    const params = { ...L.params };
    for (const k of ['dia', 'h', 'trunkH', 'trunkD', 'w', 'd']) if (typeof params[k] === 'number') params[k] = Math.round((params[k] * f) / 10) * 10;
    return makeElement(kind, { type: 'point', p, rot: Math.round(R() * 360) }, newId(), { params, ...(onLevel ?? {}) });
  });
}
