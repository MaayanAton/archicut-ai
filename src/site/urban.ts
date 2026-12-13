// 6.0: urban concept tools: a land-use and floor-area table, and generators that lay out real, editable elements
// (trees and lamps along a street, parking spaces in an area, a small neighbourhood of streets, plots and building
// masses). Concept planning only: no statutory plan, code check or engineering approval is implied.

import { type Vec2, v2 } from '../geometry/vec';
import type { SiteData, SiteElement } from './types';
import { lib, makeElement, prm } from './library';
import { elementOutline, elementPath } from './outline';
import { closestOnSegment, offsetPath, pointInPoly, polyArea, ribbon } from './poly';
import { ZONING_USES, USE_OF, isZoning } from './urbanLib';

export const URBAN_DISCLAIMER = 'תכנון רעיוני להמחשה בלבד. אינו תוכנית מאושרת, אינו בדיקת התאמה לתקנות, לתב״ע או לתקן חניה, ואינו אישור הנדסי.';

// ------------------------------------------------------------------ land-use table

export interface ZoningRow { kind: string; label: string; color: string; area: number; share: number; footprint: number; gfa: number; coverage: number; far: number; units: number; count: number }

const centroidOf = (pts: Vec2[]) => { let x = 0, y = 0; for (const p of pts) { x += p.x; y += p.y; } return v2(x / pts.length, y / pts.length); };

/**
 * Areas by land use (m² in mm²), with the building masses whose centre lies in each zone: footprint, built area
 * (footprint × floors), coverage, floor-area ratio and estimated dwellings. Hidden layers are left out.
 */
export function zoningTable(d: SiteData): { rows: ZoningRow[]; total: number; base: number; massGfa: number; massUnits: number; outside: number } {
  const hidden = new Set(d.layers.filter((l) => !l.visible).map((l) => l.id));
  const els = d.elements.filter((e) => !hidden.has(e.layer));
  const zones = els.filter((e) => isZoning(e.kind) && e.geom.type === 'area').map((e) => ({ e, poly: elementOutline(e) })).filter((z) => z.poly.length >= 3);
  const masses = els.filter((e) => e.kind === 'massing' && e.geom.type === 'area').map((e) => ({ e, poly: elementOutline(e) })).filter((m) => m.poly.length >= 3);
  const rows = new Map<string, ZoningRow>();
  for (const u of ZONING_USES) rows.set(u.kind, { kind: u.kind, label: u.label, color: u.color, area: 0, share: 0, footprint: 0, gfa: 0, coverage: 0, far: 0, units: 0, count: 0 });
  for (const z of zones) { const r = rows.get(z.e.kind)!; r.area += polyArea(z.poly); r.count++; }
  let massGfa = 0, massUnits = 0, outside = 0;
  for (const m of masses) {
    const fp = polyArea(m.poly), floors = Math.max(1, Math.round(prm(m.e, 'floors'))), gfa = fp * floors;
    const unit = prm(m.e, 'unitSize');
    const units = unit > 0 ? Math.floor(gfa / 1e6 / unit) : 0;
    massGfa += gfa; massUnits += units;
    const c = centroidOf(m.poly);
    const z = zones.find((q) => pointInPoly(c, q.poly));
    if (!z) { outside++; continue; }
    const r = rows.get(z.e.kind)!;
    r.footprint += fp; r.gfa += gfa; r.units += units;
  }
  const total = [...rows.values()].reduce((a, r) => a + r.area, 0);
  const lots = els.filter((e) => e.kind === 'lot' && e.geom.type === 'area').reduce((a, e) => a + polyArea(elementOutline(e)), 0);
  const base = lots > 0 ? lots : total;
  for (const r of rows.values()) {
    r.share = base > 0 ? r.area / base : 0;
    r.coverage = r.area > 0 ? r.footprint / r.area : 0;
    r.far = r.area > 0 ? r.gfa / r.area : 0;
  }
  return { rows: [...rows.values()].filter((r) => r.count > 0 || r.gfa > 0), total, base, massGfa, massUnits, outside };
}

// ------------------------------------------------------------------ trees and lamps along a street

export interface StreetFurnishOpts { tree: string; treeSpacing: number; lampSpacing: number; sides: 'both' | 'left' | 'right'; seedOffset?: number }

/** Points every `spacing` along a path, starting half a spacing in, skipping its ends by `end`. */
function along(path: Vec2[], spacing: number, end: number, start = spacing / 2): Vec2[] {
  const out: Vec2[] = [];
  let total = 0;
  const segs = path.slice(1).map((b, i) => { const a = path[i], L = Math.hypot(b.x - a.x, b.y - a.y); const s = { a, b, L, s0: total }; total += L; return s; });
  for (let s = Math.max(start, end); s <= total - end; s += spacing) {
    const g = segs.find((q) => s >= q.s0 && s <= q.s0 + q.L) ?? segs[segs.length - 1];
    if (!g || g.L < 1) continue;
    const t = (s - g.s0) / g.L;
    out.push(v2(g.a.x + (g.b.x - g.a.x) * t, g.a.y + (g.b.y - g.a.y) * t));
  }
  return out;
}

/** Trees and street lamps on the sidewalks of a street (keeping off other streets' carriageways). */
export function furnishStreet(d: SiteData, road: SiteElement, o: StreetFurnishOpts, newId: () => string): SiteElement[] {
  if (road.kind !== 'road' || road.geom.type !== 'line') return [];
  const path = elementPath(road);
  const w = prm(road, 'width'), sw = prm(road, 'sidewalk');
  if (sw < 800) return [];
  const others = d.elements.filter((e) => e.id !== road.id && (e.kind === 'road' || e.kind === 'street-shared') && e.geom.type === 'line').map((e) => ribbon(elementPath(e), prm(e, 'width') + 2000));
  const taken = d.elements.filter((e) => e.geom.type === 'point').map((e) => (e.geom.type === 'point' ? e.geom.p : v2(0, 0)));
  const free = (p: Vec2, r: number) => !others.some((q) => pointInPoly(p, q)) && !taken.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < r);
  const out: SiteElement[] = [];
  const sides = o.sides === 'both' ? [1, -1] : o.sides === 'left' ? [1] : [-1];
  for (const side of sides) {
    // Trees in the middle of the sidewalk, lamps near the curb, offset half a spacing so they do not meet.
    const treeLine = offsetPath(path, side * (w / 2 + sw / 2));
    const lampLine = offsetPath(path, side * (w / 2 + Math.min(500, sw / 3)));
    // Lamps first (lighting keeps its rhythm); a tree that would stand at a lamp is left out.
    if (o.lampSpacing > 0) for (const p of along(lampLine, o.lampSpacing, 2000, o.lampSpacing / 2 + (side < 0 ? o.lampSpacing / 2 : 0))) if (free(p, 1500)) { out.push(makeElement('lamp', { type: 'point', p, rot: 0 }, newId())); taken.push(p); }
    if (o.treeSpacing > 0) for (const p of along(treeLine, o.treeSpacing, 3000)) if (free(p, 1500)) { out.push(makeElement(o.tree, { type: 'point', p, rot: 0 }, newId())); taken.push(p); }
  }
  return out;
}

// ------------------------------------------------------------------ parking spaces in an area

export interface ParkingOpts { stallW: number; stallD: number; aisle: number; margin: number }

/** Direction of the longest edge of a polygon (radians). */
function mainAngle(poly: Vec2[]): number {
  let best = 0, ang = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L > best) { best = L; ang = Math.atan2(b.y - a.y, b.x - a.x); }
  }
  return ang;
}

const distToRing = (p: Vec2, pts: Vec2[]) => { let dd = Infinity; for (let i = 0; i < pts.length; i++) dd = Math.min(dd, closestOnSegment(p, pts[i], pts[(i + 1) % pts.length]).d); return dd; };

/**
 * Rows of perpendicular parking spaces along the area's longest edge: two rows facing each other across every aisle.
 * Only whole spaces fully inside the area (with the margin) are placed.
 */
export function fillParking(area: SiteElement, o: ParkingOpts, newId: () => string): SiteElement[] {
  if (area.geom.type !== 'area') return [];
  const poly = elementOutline(area);
  if (poly.length < 3) return [];
  const ang = mainAngle(poly), u = v2(Math.cos(ang), Math.sin(ang)), nrm = v2(-u.y, u.x);
  // The polygon in the frame of its longest edge.
  const loc = poly.map((p) => v2(p.x * u.x + p.y * u.y, p.x * nrm.x + p.y * nrm.y));
  const xs = loc.map((p) => p.x), ys = loc.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const W = o.stallW, D = o.stallD, A = o.aisle;
  const out: SiteElement[] = [];
  const toWorld = (x: number, y: number) => v2(x * u.x + y * nrm.x, x * u.y + y * nrm.y);
  const fits = (cx: number, cy: number) => {
    const corners = [[-W / 2, -D / 2], [W / 2, -D / 2], [W / 2, D / 2], [-W / 2, D / 2]].map(([dx, dy]) => toWorld(cx + dx, cy + dy));
    return corners.every((c) => pointInPoly(c, poly) && distToRing(c, poly) >= o.margin - 1e-6);
  };
  const rot = ((ang * 180) / Math.PI) + 0;
  // Module: row (D) + aisle (A) + row (D); modules repeat across the area.
  for (let y = y0 + o.margin; y + D <= y1 - o.margin + 1e-6;) {
    const rows = y + 2 * D + A <= y1 - o.margin + 1e-6 ? [y + D / 2, y + D + A + D / 2] : [y + D / 2];
    for (const cy of rows) for (let x = x0 + o.margin + W / 2; x + W / 2 <= x1 - o.margin + 1e-6; x += W) if (fits(x, cy)) out.push(makeElement('parking-space', { type: 'point', p: toWorld(x, cy), rot }, newId()));
    y += rows.length === 2 ? 2 * D + A + 300 : D + A;
  }
  return out;
}

// ------------------------------------------------------------------ a small neighbourhood

export interface NeighbourhoodOpts {
  /** Block size between street axes (mm). */
  blockW: number;
  blockD: number;
  /** Street: carriageway and each sidewalk. */
  carriage: number;
  sidewalk: number;
  /** Buildings: depth, floors, setback from the plot edge, gap between buildings. */
  bDepth: number;
  floors: number;
  setback: number;
  /** Every n-th block is a public garden (0 = none). */
  parkEvery: number;
  trees: boolean;
}

export const DEFAULT_NEIGHBOURHOOD: NeighbourhoodOpts = { blockW: 70000, blockD: 50000, carriage: 7000, sidewalk: 3000, bDepth: 14000, floors: 5, setback: 5000, parkEvery: 4, trees: true };

/**
 * A grid of streets over an area, along its longest edge: street axes on the block lines, each block a residential
 * plot with building masses along its two long sides (or a public garden), the streets as land use 'road'.
 * Everything is ordinary elements that can be edited or deleted. Blocks that do not fit inside the area are skipped.
 */
export function neighbourhood(area: SiteElement, o: NeighbourhoodOpts, newId: () => string): SiteElement[] {
  if (area.geom.type !== 'area') return [];
  const poly = elementOutline(area);
  if (poly.length < 3) return [];
  const ang = mainAngle(poly), u = v2(Math.cos(ang), Math.sin(ang)), nrm = v2(-u.y, u.x);
  const loc = poly.map((p) => v2(p.x * u.x + p.y * u.y, p.x * nrm.x + p.y * nrm.y));
  const xs = loc.map((p) => p.x), ys = loc.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const toWorld = (x: number, y: number) => v2(x * u.x + y * nrm.x, x * u.y + y * nrm.y);
  const rect = (ax: number, ay: number, bx: number, by: number) => [toWorld(ax, ay), toWorld(bx, ay), toWorld(bx, by), toWorld(ax, by)];
  const inside = (pts: Vec2[]) => pts.every((p) => pointInPoly(p, poly));
  const half = o.carriage / 2 + o.sidewalk;
  const nx = Math.max(1, Math.floor((x1 - x0) / o.blockW)), ny = Math.max(1, Math.floor((y1 - y0) / o.blockD));
  // Centre the grid in the area.
  const gx0 = x0 + ((x1 - x0) - nx * o.blockW) / 2, gy0 = y0 + ((y1 - y0) - ny * o.blockD) / 2;
  const out: SiteElement[] = [];
  const road = (a: Vec2, b: Vec2) => makeElement('road', { type: 'line', pts: [a, b], curved: false }, newId(), { params: { ...lib('road').params, width: o.carriage, sidewalk: o.sidewalk } });
  const add = (kind: string, pts: Vec2[], params?: Record<string, number>) => out.push(makeElement(kind, { type: 'area', pts, curved: false }, newId(), params ? { params: { ...lib(kind).params, ...params } } : {}));
  // Main streets across the whole grid (their sidewalks run on across the side streets, like raised crossings);
  // side streets between them, ending at the main streets' sidewalks. No two streets overlap.
  const yA = gy0 - half, yB = gy0 + ny * o.blockD + half;
  for (let i = 0; i <= nx; i++) { const x = gx0 + i * o.blockW; out.push(road(toWorld(x, yA), toWorld(x, yB))); add('zone-road', rect(x - half, yA, x + half, yB)); }
  for (let j = 0; j <= ny; j++) {
    const y = gy0 + j * o.blockD;
    for (let i = 0; i < nx; i++) {
      const xa = gx0 + i * o.blockW + half, xb = gx0 + (i + 1) * o.blockW - half;
      if (xb - xa < 1000) continue;
      out.push(road(toWorld(xa, y), toWorld(xb, y)));
      add('zone-road', rect(xa, y - half, xb, y + half));
    }
  }
  let k = 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    k++;
    const bx0 = gx0 + i * o.blockW + half, bx1 = gx0 + (i + 1) * o.blockW - half, by0 = gy0 + j * o.blockD + half, by1 = gy0 + (j + 1) * o.blockD - half;
    if (bx1 - bx0 < 5000 || by1 - by0 < 5000) continue;
    const plot = rect(bx0, by0, bx1, by1);
    if (!inside(plot)) continue;
    const park = o.parkEvery > 0 && k % o.parkEvery === 0;
    add(park ? 'zone-open' : 'zone-res', plot);
    if (park) {
      add('lawn', rect(bx0 + 1500, by0 + 1500, bx1 - 1500, by1 - 1500));
      if (o.trees) for (const [fx, fy] of [[0.25, 0.3], [0.5, 0.7], [0.75, 0.35], [0.3, 0.75], [0.7, 0.8]]) out.push(makeElement('tree-round', { type: 'point', p: toWorld(bx0 + (bx1 - bx0) * fx, by0 + (by1 - by0) * fy), rot: 0 }, newId()));
      continue;
    }
    // Two bars of buildings along the long sides of the plot, a courtyard between them.
    const sb = o.setback, dep = Math.min(o.bDepth, (by1 - by0 - 2 * sb) / 2 - 3000);
    if (dep < 6000 || bx1 - bx0 - 2 * sb < 8000) continue;
    const len = bx1 - bx0 - 2 * sb;
    const nB = Math.max(1, Math.round(len / 32000));
    const gap = nB > 1 ? 6000 : 0, bl = (len - gap * (nB - 1)) / nB;
    for (let b = 0; b < nB; b++) {
      const ax = bx0 + sb + b * (bl + gap);
      add('massing', rect(ax, by0 + sb, ax + bl, by0 + sb + dep), { floors: o.floors });
      add('massing', rect(ax, by1 - sb - dep, ax + bl, by1 - sb), { floors: o.floors });
    }
  }
  return out;
}

/** Labels of the zone kinds (for the generators' summary). */
export const useLabel = (kind: string) => USE_OF.get(kind)?.label ?? lib(kind).label;
