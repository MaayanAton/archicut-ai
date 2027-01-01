// 6.1: measurements kept with a drawing: distances, chains, rectangles, areas, angles, and measurements that belong to a
// room or an item and follow it. One model for plans (points are x, y) and for sections and elevations (points are the
// distance along the drawing and the level). Everything is in mm; texts are written in the project's unit.

import { fmt, type Vec2, v2 } from '../geometry/vec';
import { add, centroid, closestOnSegment, dist, dot, mul, norm, perpL, pointInPoly, polyArea, polylineLength, signedArea, sub } from '../site/poly';
import { dimText, fmtArea, fmtLenU, fmtLevel, type Units } from '../site/units';
import { type Anchor, type LineOf, resolvePoint } from './anchor';

export type MeasureKind = 'dist' | 'path' | 'rect' | 'area' | 'angle' | 'room' | 'item' | 'slope';

export interface Measure {
  id: string;
  /** The level whose plan it is drawn on; '' for one drawn on a section or an elevation. */
  levelId: string;
  /** The section or elevation it is drawn on. */
  sectionId?: string;
  kind: MeasureKind;
  /**
   * dist: both ends. path: its points. rect: two opposite corners. area: its corners. angle: the corner, then a point
   * on each side. slope (sites): two points on the ground. room, item: one point (where the label stands), and ref.
   */
  pts: Vec2[];
  /** The edges each point sits on: the point follows them when the plan changes. */
  on?: (Anchor[] | null)[];
  /** The room or the item that is measured. */
  ref?: string;
  /** dist: distance of the dimension line from the measured points, mm (to the left of a→b). item: from the item. */
  off?: number;
  /** angle: the outer angle (360° less the inner one). */
  outer?: boolean;
  name?: string;
  color?: string;
  hidden?: boolean;
  locked?: boolean;
}

export interface KindInfo { id: MeasureKind; label: string; steps: string[]; inSection: boolean }
export const MEASURE_KINDS: KindInfo[] = [
  { id: 'dist', label: 'מרחק', steps: ['לחצי על הנקודה הראשונה.', 'לחצי על הנקודה השנייה, או הקלידי מרחק ולחצי Enter.'], inSection: true },
  { id: 'path', label: 'רצף מידות', steps: ['לחצי על הנקודה הראשונה.', 'לחצי על הנקודות הבאות. לחיצה נוספת על הנקודה האחרונה (או Enter) מסיימת.'], inSection: true },
  { id: 'rect', label: 'אורך ורוחב', steps: ['לחצי על פינה אחת.', 'לחצי על הפינה הנגדית.'], inSection: true },
  { id: 'area', label: 'שטח והיקף', steps: ['לחצי על הפינה הראשונה של השטח.', 'לחצי על הפינות הבאות. לחיצה על הפינה הראשונה (או Enter) סוגרת.'], inSection: true },
  { id: 'room', label: 'חדר שלם', steps: ['לחצי בתוך חדר: השטח וההיקף שלו מתעדכנים לבד כשהקירות זזים.'], inSection: false },
  { id: 'angle', label: 'זווית', steps: ['לחצי על פינת הזווית (הקודקוד).', 'לחצי על נקודה בצלע הראשונה.', 'לחצי על נקודה בצלע השנייה.'], inSection: true },
  { id: 'item', label: 'פריט', steps: ['לחצי על קיר, פתח, רהיט, מדרגות או גג: האורך, הרוחב והגובה שלו.'], inSection: true },
];
const kindOf = (k: MeasureKind) => MEASURE_KINDS.find((x) => x.id === k)!;
/** What is measured in a site: whole surfaces instead of rooms, and slopes of the ground. */
export const SITE_KINDS: KindInfo[] = [
  kindOf('dist'), kindOf('path'), kindOf('rect'), kindOf('area'),
  { id: 'room', label: 'משטח שלם', steps: ['לחצי בתוך מגרש, מדשאה, רחבה, אזור או בריכה: השטח וההיקף מתעדכנים לבד כשהצורה משתנה.'], inSection: false },
  kindOf('angle'),
  { id: 'slope', label: 'שיפוע', steps: ['לחצי על הנקודה הראשונה.', 'לחצי על הנקודה השנייה: יוצגו המרחק, הפרש הגובה והשיפוע של הקרקע.'], inSection: false },
  { id: 'item', label: 'פריט', steps: ['לחצי על גדר, קיר, מבנה, עץ, ספסל או כל פריט אחר: המידות והגובה שלו.'], inSection: true },
];
export const measureKind = (k: MeasureKind, kinds = MEASURE_KINDS): KindInfo => kinds.find((x) => x.id === k) ?? SITE_KINDS.find((x) => x.id === k)!;

/** What is known about a measured room or item in the drawing. */
export interface Looked {
  /** Outline that is measured. */
  outline: Vec2[];
  /** Its sides that get a dimension line. */
  sides: { a: Vec2; b: Vec2; label: string }[];
  /** More facts for the label and the panel (height, sill, area). */
  facts: { label: string; text: string }[];
  title: string;
}

/** A measurement ready to draw: dimension lines, an outline, an arc and a label, and its values for the panel. */
export interface MeasureGeo {
  dims: { a: Vec2; b: Vec2; off: number; text: string }[];
  outline: Vec2[] | null;
  closed: boolean;
  arc: { c: Vec2; a0: number; a1: number; reach: number } | null;
  rays: [Vec2, Vec2][];
  label: { p: Vec2; lines: string[]; head: number; /** Where it goes when the item is too small for it (labelAt). */ away?: Vec2 } | null;
  /** A slope: the head of its arrow, which points downhill, and the levels at its ends. */
  arrow?: { from: Vec2; to: Vec2 };
  marks?: { p: Vec2; text: string }[];
  values: { label: string; text: string }[];
  /** The main value, for lists. */
  main: string;
}

/** A measurement as it is now: its points on their edges, and what to draw. geo is null when its item was deleted. */
export interface DrawnMeasure { m: Measure; geo: MeasureGeo | null }

/** What happens at an end of a distance when its number changes. D: the kind of project. */
export interface Change<D> {
  id: string;
  label: string;
  /** In words, for the side panel. */
  note: string;
  /** The project with the distance set to mm, or why it cannot be. */
  apply: (mm: number) => D | string;
}

/** A point inside a polygon, as far as possible from its edges: a good place for a label. */
export function innerPoint(pts: Vec2[]): Vec2 {
  const c = centroid(pts);
  const clear = (p: Vec2) => (pointInPoly(p, pts) ? Math.min(...pts.map((a, i) => closestOnSegment(p, a, pts[(i + 1) % pts.length]).d)) : -1);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  let best = c, bd = clear(c);
  if (bd > Math.min(x1 - x0, y1 - y0) * 0.3) return c;
  const N = 14;
  for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) { const p = v2(x0 + ((x1 - x0) * i) / N, y0 + ((y1 - y0) * j) / N), d = clear(p); if (d > bd * 1.05) { best = p; bd = d; } }
  return best;
}

const deg = (v: number) => `${fmt(v, 1)}°`;

/** Angle (degrees, 0–180) between the sides of an angle measurement. */
export function angleOf(pts: Vec2[]): number {
  const a = sub(pts[1], pts[0]), b = sub(pts[2], pts[0]);
  const d = Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y));
  return (d * 180) / Math.PI;
}

/** How steep the ground is from a to b, for the panel. */
const steep = (L: number, dz: number) => (L < 1 ? '–' : `\u200e${fmt((Math.abs(dz) / L) * 100, 1)}%${Math.abs(dz) > 1 ? ` (1:${fmt(L / Math.abs(dz), 1)})` : ''}`);

/**
 * Works out what to draw. look: finds the measured room or item (null when it no longer exists). vertical: a section.
 * level: the height of the ground at a point of a site's plan.
 */
export function measureGeo(m: Measure, o: { units: Units; vertical?: boolean; look?: (m: Measure) => Looked | null; level?: (p: Vec2) => number }): MeasureGeo | null {
  const U = o.units, V = !!o.vertical;
  const signed = (mm: number) => `\u200e${mm > 0.5 ? '+' : mm < -0.5 ? '−' : ''}${fmtLenU(Math.abs(mm), U)}`;
  const geo = (p: Partial<MeasureGeo>): MeasureGeo => ({ dims: [], outline: null, closed: false, arc: null, rays: [], label: null, values: [], main: '', ...p });
  const nm = m.name?.trim();
  const named = (t: string) => (nm ? `${nm} ${t}` : t);
  switch (m.kind) {
    case 'dist': {
      const [a, b] = m.pts;
      if (!a || !b) return null;
      const L = dist(a, b), dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
      const slanted = dx > 0.5 && dy > 0.5;
      let ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      ang = ang < 0 ? ang + 180 : ang;
      // On the plan of a site: how much higher the ground is at the other end.
      const rise = o.level && !V ? o.level(b) - o.level(a) : 0;
      return geo({
        dims: [{ a, b, off: m.off ?? 0, text: named(dimText(L, U)) }], main: fmtLenU(L, U),
        values: [
          { label: V && dx <= 0.5 ? 'גובה' : V && dy <= 0.5 ? 'רוחב' : 'מרחק', text: fmtLenU(L, U, 3) },
          ...(slanted ? [{ label: V ? 'מרחק אופקי' : 'בכיוון האופקי', text: fmtLenU(dx, U, 3) }, { label: V ? 'הפרש גובה' : 'בכיוון האנכי', text: fmtLenU(dy, U, 3) }, { label: 'זווית הקו', text: deg(ang) }] : []),
          ...(Math.abs(rise) > 1 && L > 1 ? [{ label: 'הפרש גובה בקרקע', text: signed(rise) }, { label: 'שיפוע בקרקע', text: steep(L, rise) }] : []),
        ],
      });
    }
    case 'path': {
      if (m.pts.length < 2) return null;
      const dims = m.pts.slice(1).map((b, i) => ({ a: m.pts[i], b, off: 0, text: dimText(dist(m.pts[i], b), U) }));
      const L = polylineLength(m.pts), e = m.pts[m.pts.length - 1];
      return geo({ dims, label: dims.length > 1 ? { p: e, lines: [named(`סה״כ ${fmtLenU(L, U)}`)], head: 1 } : null, main: fmtLenU(L, U), values: [{ label: 'אורך כולל', text: fmtLenU(L, U, 3) }, { label: 'קטעים', text: String(dims.length) }] });
    }
    case 'rect': {
      const [p, q] = m.pts;
      if (!p || !q) return null;
      const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y), w = x1 - x0, h = y1 - y0;
      const pts = [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
      return geo({
        outline: pts, closed: true, dims: [{ a: pts[0], b: pts[1], off: -(m.off ?? 0), text: dimText(w, U) }, { a: pts[1], b: pts[2], off: -(m.off ?? 0), text: dimText(h, U) }],
        // Below the middle, where a room's own name usually stands.
        label: { p: v2((x0 + x1) / 2, y0 + h * 0.28), lines: [...(nm ? [nm] : []), fmtArea(w * h)], head: nm ? 1 : 0 }, main: `${dimText(w, U)} × ${dimText(h, U)}`,
        values: [{ label: 'רוחב', text: fmtLenU(w, U, 3) }, { label: V ? 'גובה' : 'אורך', text: fmtLenU(h, U, 3) }, { label: 'שטח', text: fmtArea(w * h) }, { label: 'היקף', text: fmtLenU(2 * (w + h), U) }, { label: 'אלכסון', text: fmtLenU(Math.hypot(w, h), U) }],
      });
    }
    case 'area': {
      if (m.pts.length < 3) return null;
      const A = polyArea(m.pts), P = polylineLength(m.pts, true);
      return geo({ outline: m.pts, closed: true, label: { p: innerPoint(m.pts), lines: [...(nm ? [nm] : []), fmtArea(A), `היקף ${fmtLenU(P, U)}`], head: nm ? 1 : 0 }, main: fmtArea(A), values: [{ label: 'שטח', text: fmtArea(A) }, { label: 'היקף', text: fmtLenU(P, U) }] });
    }
    case 'angle': {
      if (m.pts.length < 3) return null;
      const [c, a, b] = m.pts, inner = angleOf(m.pts), v = m.outer ? 360 - inner : inner;
      let a0 = Math.atan2(a.y - c.y, a.x - c.x), a1 = Math.atan2(b.y - c.y, b.x - c.x);
      // Counter-clockwise from a0 to a1 along the measured side.
      const ccw = (((a1 - a0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      if ((ccw > Math.PI) !== !!m.outer) [a0, a1] = [a1, a0];
      if (a1 < a0) a1 += 2 * Math.PI;
      return geo({ arc: { c, a0, a1, reach: Math.min(dist(c, a), dist(c, b)) }, rays: [[c, a], [c, b]], main: deg(v), values: [{ label: 'זווית', text: deg(v) }, { label: m.outer ? 'הזווית הפנימית' : 'הזווית החיצונית', text: deg(360 - v) }], label: { p: c, lines: [named(deg(v))], head: 1 } });
    }
    case 'slope': {
      const [a, b] = m.pts;
      if (!a || !b || !o.level) return null;
      const L = dist(a, b), za = o.level(a), zb = o.level(b), dz = zb - za, text = L < 1 ? '–' : `\u200e${fmt((Math.abs(dz) / L) * 100, 1)}%`;
      return geo({
        rays: [[a, b]], ...(Math.abs(dz) > 1 && L > 1 ? { arrow: dz > 0 ? { from: b, to: a } : { from: a, to: b } } : {}), marks: [{ p: a, text: fmtLevel(za) }, { p: b, text: fmtLevel(zb) }],
        label: { p: mul(add(a, b), 0.5), lines: [...(nm ? [nm] : []), Math.abs(dz) > 1 ? `שיפוע ${text}` : 'מישורי'], head: nm ? 1 : 0 }, main: text,
        values: [{ label: 'שיפוע', text: steep(L, dz) }, { label: 'הפרש גובה', text: signed(dz) }, { label: 'מרחק אופקי', text: fmtLenU(L, U, 3) }, { label: 'גובה בנקודה הראשונה', text: fmtLevel(za) }, { label: 'גובה בנקודה השנייה', text: fmtLevel(zb) }],
      });
    }
    case 'room': case 'item': {
      const l = o.look?.(m);
      if (!l) return null;
      const out = signedArea(l.outline) >= 0 ? -1 : 1, at = m.pts[0] ?? innerPoint(l.outline);
      const off = m.off ?? 0;
      return geo({
        outline: l.outline, closed: true, dims: m.kind === 'item' ? l.sides.map((s) => ({ a: s.a, b: s.b, off: out * off, text: dimText(dist(s.a, s.b), U) })) : [],
        label: { p: at, ...(m.kind === 'item' && !m.pts[0] ? { away: awayFrom(l, at) } : {}), lines: [...(nm ? [nm] : []), ...l.facts.slice(0, 2).map((f) => (m.kind === 'room' && f.label === 'שטח' ? f.text : `${f.label} ${f.text}`))], head: nm ? 1 : 0 },
        main: m.kind === 'room' ? l.facts[0]?.text ?? '' : l.sides.map((s) => dimText(dist(s.a, s.b), U)).join(' × '),
        values: [...(m.kind === 'item' ? l.sides.map((s) => ({ label: s.label, text: fmtLenU(dist(s.a, s.b), U, 3) })) : []), ...l.facts],
      });
    }
  }
}

/** How a new distance is placed: away from the wall when it runs along one, else right between its points. */
export function autoOffset(a: Vec2, b: Vec2, edges: [Vec2, Vec2][], solid: (p: Vec2) => boolean, gap = 450): number {
  const L = dist(a, b);
  if (L < 1) return 0;
  const u = norm(sub(b, a)), n = perpL(u), mid = mul(add(a, b), 0.5);
  const along = edges.some(([p, q]) => {
    const e = sub(q, p), l = Math.hypot(e.x, e.y);
    if (l < 1 || Math.abs(u.x * e.y - u.y * e.x) / l > 0.02) return false;
    return [0.2, 0.5, 0.8].some((k) => { const m = add(a, mul(sub(b, a), k)); return closestOnSegment(m, p, q).d < 5; });
  });
  if (!along) return 0;
  const left = solid(add(mid, mul(n, 60))), right = solid(add(mid, mul(n, -60)));
  return left && !right ? -gap : gap;
}

/** The measurement with its points where the edges they sit on are now. */
export function resolveMeasure(m: Measure, line: LineOf): Measure {
  if (!m.on?.some((a) => a?.length)) return m;
  const pts = m.pts.map((p, i) => resolvePoint(p, m.on![i], line));
  return pts.every((p, i) => p === m.pts[i]) ? m : { ...m, pts };
}

/** Points of a measurement that can be dragged. */
export const measureHandles = (m: Measure): Vec2[] => (m.kind === 'room' || m.kind === 'item' ? [] : m.pts);

/** Away from the dimension lines of an item: across its longer side, to the other side of it. */
function awayFrom(l: Looked, p: Vec2): Vec2 | undefined {
  if (!l.sides.length || l.sides.length > 2) return undefined;
  const s = [...l.sides].sort((a, b) => dist(b.a, b.b) - dist(a.a, a.b))[0], n = perpL(norm(sub(s.b, s.a)));
  return mul(n, dot(n, sub(p, s.a)) < 0 ? -1 : 1);
}

/** Where the middle of a label is drawn when a unit of the paper is u mm: in the middle of a large item, or beside one that is too small for the words. */
export function labelAt(g: MeasureGeo, u: number): Vec2 {
  const l = g.label!, o = g.outline;
  if (!l.away || !o) return l.p;
  const size = 2.7 * u, w = Math.max(...l.lines.map((t) => t.length)) * size * 0.52, h = l.lines.length * size * 1.35;
  const wide = Math.max(...o.map((q) => q.x)) - Math.min(...o.map((q) => q.x)), high = Math.max(...o.map((q) => q.y)) - Math.min(...o.map((q) => q.y));
  if (wide > w + 2 * u && high > h + 2 * u) return l.p;
  const far = Math.max(...o.map((q) => dot(sub(q, l.p), l.away!)));
  return add(l.p, mul(l.away, far + 1.2 * u + (Math.abs(l.away.x) * w + Math.abs(l.away.y) * h) / 2));
}

/** Distance (mm) from p to a drawn measurement: its lines, or its label. labelR: how near the label counts, mm (14.4 px on the screen, where a unit of the paper is 4 px). */
export function measureHit(g: MeasureGeo, p: Vec2, labelR: number): number {
  let d = Infinity;
  for (const x of g.dims) { const L = dist(x.a, x.b) || 1, n = v2((-(x.b.y - x.a.y) / L) * x.off, ((x.b.x - x.a.x) / L) * x.off); d = Math.min(d, closestOnSegment(p, add(x.a, n), add(x.b, n)).d); }
  if (g.outline) { const k = g.outline.length; for (let i = 0; i < (g.closed ? k : k - 1); i++) d = Math.min(d, closestOnSegment(p, g.outline[i], g.outline[(i + 1) % k]).d); }
  for (const [a, b] of g.rays) d = Math.min(d, closestOnSegment(p, a, b).d);
  if (g.label) d = Math.min(d, Math.max(0, dist(p, labelAt(g, labelR / 3.6)) - labelR));
  return d;
}

/** Changes a measurement's points. It stays attached only to elements that change with it (keep). */
export function mapMeasure(m: Measure, f: (p: Vec2) => Vec2, keep: (id: string) => boolean = () => false): Measure {
  const { on, ...rest } = m;
  const left = on?.map((a) => (a?.length && a.every(([id]) => keep(id)) ? a : null));
  return { ...rest, pts: m.pts.map(f), ...(left?.some((a) => a) ? { on: left } : {}) };
}

/** Points for the box that holds a measurement on a sheet. */
export function measurePts(g: MeasureGeo): Vec2[] {
  const out: Vec2[] = [...(g.outline ?? []), ...g.rays.flat()];
  for (const x of g.dims) { const L = dist(x.a, x.b) || 1, n = v2((-(x.b.y - x.a.y) / L) * x.off, ((x.b.x - x.a.x) / L) * x.off); out.push(x.a, x.b, add(x.a, n), add(x.b, n)); }
  if (g.label) out.push(g.label.p);
  return out;
}

const isV = (p: unknown): p is Vec2 => !!p && typeof p === 'object' && Number.isFinite((p as Vec2).x) && Number.isFinite((p as Vec2).y);

/** Keeps the valid measurements of a stored project. ok: does the level or the section exist? */
export function cleanMeasures(raw: unknown, ok: (m: Measure) => boolean): Measure[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const need: Record<MeasureKind, number> = { dist: 2, path: 2, rect: 2, area: 3, angle: 3, room: 1, item: 0, slope: 2 };
  const out: Measure[] = [];
  for (const x of raw as Measure[]) {
    if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !(x.kind in need) || !Array.isArray(x.pts) || x.pts.length < need[x.kind] || !x.pts.every(isV)) continue;
    if (typeof x.levelId !== 'string' || !ok(x) || ((x.kind === 'room' || x.kind === 'item') && typeof x.ref !== 'string')) continue;
    const m = { ...x };
    if (m.off !== undefined && !Number.isFinite(m.off)) delete m.off;
    if (m.on !== undefined) {
      const pair = (a: unknown): a is Anchor => Array.isArray(a) && a.length === 2 && typeof a[0] === 'string' && typeof a[1] === 'string';
      const on = Array.isArray(m.on) ? m.pts.map((_, i) => { const a = m.on![i]; return Array.isArray(a) && a.length && a.length <= 2 && a.every(pair) ? a : null; }) : [];
      if (on.some((a) => a)) m.on = on; else delete m.on;
    }
    if (m.color !== undefined && !/^#[0-9a-f]{6}$/i.test(m.color)) delete m.color;
    if (m.name !== undefined && typeof m.name !== 'string') delete m.name;
    for (const k of ['outer', 'hidden', 'locked'] as const) if (m[k] !== undefined && typeof m[k] !== 'boolean') delete m[k];
    out.push(m);
  }
  return out;
}
