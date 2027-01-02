// 6.1: a simple building of a site (a box, or a mass of floors) shown as a detailed one of the same size: windows,
// balconies, a roof. Its outline, its floors and everything that is counted from them stay those of the simple one, and
// so does its symbol in the plan. What is kept in the project: `dress` (the place of the style in DRESSES, 0 or missing:
// a plain volume), `face` (the side of the outline that is its front) and the numbers of a house (look, mirror, shops,
// cover). Older versions show the plain volume.

import { type Vec2, v2 } from '../geometry/vec';
import { lib, prm } from '../site/library';
import { elementOutline } from '../site/outline';
import type { SiteElement } from '../site/types';
import { HOUSE_SIZES, type HouseStyle } from './form';
import { houseKind, ROOFED, usualColors } from './house';

export const DRESSABLE: ReadonlySet<string> = new Set(['building', 'massing']);
/** The styles in the order in which the project counts them, from 1. */
export const DRESSES: HouseStyle[] = ['modern', 'tiled', 'stone', 'row', 'farm', 'flats', 'tower'];

export interface Box { c: Vec2; w: number; d: number; rot: number }

/** A four-cornered outline with right angles, seen from the side number `face` (null: another shape). */
export function boxOf(poly: Vec2[], face = 0): Box | null {
  // Points in the middle of a straight side do not count.
  const q = poly.filter((p, i) => {
    const a = poly[(i + poly.length - 1) % poly.length], b = poly[(i + 1) % poly.length], ux = p.x - a.x, uy = p.y - a.y, vx = b.x - p.x, vy = b.y - p.y, l = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    return l > 1 && Math.abs(ux * vy - uy * vx) > 0.02 * l;
  });
  if (q.length !== 4) return null;
  let area = 0;
  for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; area += a.x * b.y - b.x * a.y; }
  if (area < 0) q.reverse();
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], e = q[(i + 2) % 4], ux = b.x - a.x, uy = b.y - a.y, vx = e.x - b.x, vy = e.y - b.y;
    if (Math.abs(ux * vx + uy * vy) > 0.02 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) return null;
  }
  const k = ((Math.round(face) % 4) + 4) % 4, a = q[k], b = q[(k + 1) % 4], e = q[(k + 2) % 4];
  return { c: v2((a.x + e.x) / 2, (a.y + e.y) / 2), w: Math.hypot(b.x - a.x, b.y - a.y), d: Math.hypot(e.x - b.x, e.y - b.y), rot: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI };
}

/** The side that is the front as long as nobody chose one: the longest (of two, the first). */
function frontOf(e: SiteElement, poly: Vec2[]): number {
  if (Number.isFinite(e.params.face)) return e.params.face;
  const b = boxOf(poly, 0);
  return b && b.d > b.w * 1.02 ? 1 : 0;
}

/** Floors and their height: as they are in a mass, from the height of a plain building (its roof and parapet take some of it). */
export function floorsOf(e: SiteElement): { floors: number; floorH: number } {
  if (e.kind === 'massing') return { floors: Math.max(1, Math.round(prm(e, 'floors'))), floorH: prm(e, 'floorH') };
  const h = Math.max(2600, prm(e, 'h')), floors = Math.max(1, Math.round((h - 300) / 3150));
  return { floors, floorH: Math.max(2600, Math.min(5000, (h - 350) / floors)) };
}

/** Can a building be shown in a style? Its outline, its size and its floors have to allow it. */
export function fitsDress(e: SiteElement, style: HouseStyle): boolean {
  if (!DRESSABLE.has(e.kind) || e.geom.type !== 'area' || e.geom.curved) return false;
  const poly = elementOutline(e), b = boxOf(poly, frontOf(e, poly)), S = HOUSE_SIZES[style], { floors } = floorsOf(e);
  return !!b && b.w >= S.w[0] - 1 && b.d >= (S.least ?? S.d[0]) - 1 && b.w <= Math.max(60000, S.w[1] * 2) && b.d <= Math.max(30000, S.d[1] * 1.5) && floors >= S.floors[0] && floors <= S.floors[2];
}

/** The style that a simple building is shown in (null: a plain volume). */
export function dressStyle(e: SiteElement): HouseStyle | null {
  if (!DRESSABLE.has(e.kind)) return null;
  return DRESSES[Math.round(e.params.dress ?? 0) - 1] ?? null;
}

/** The detailed building that a simple one is shown as (null: a plain volume, or the style does not fit it any more). */
export function dressed(e: SiteElement): SiteElement | null {
  const style = dressStyle(e);
  if (!style || !fitsDress(e, style)) return null;
  const poly = elementOutline(e), b = boxOf(poly, frontOf(e, poly))!, look = Math.max(0, Math.round(e.params.look ?? 0)), usual = usualColors(style, look), { floors, floorH } = floorsOf(e);
  return {
    ...e, kind: houseKind(style), geom: { type: 'point', p: b.c, rot: b.rot },
    params: { w: b.w, d: b.d, floors, floorH, look, mirror: e.params.mirror ?? 0, shops: e.params.shops ?? 0, cover: e.params.cover ?? 0 },
    // A colour that somebody chose stays; the usual one of a simple building makes room for those of the style.
    color: e.color === lib(e.kind).color ? usual.wall : e.color, color2: e.color2 ?? (ROOFED.has(style) ? usual.roof : usual.wall2),
  };
}

/** The styles that fit a building, and the next side as its front. */
export const dressesOf = (e: SiteElement): HouseStyle[] => DRESSES.filter((s) => fitsDress(e, s));
export const turnedFront = (e: SiteElement): SiteElement => ({ ...e, params: { ...e.params, face: (frontOf(e, elementOutline(e)) + 1) % 4 } });
/** An element shown in a style (null: a plain volume). */
export const inDress = (e: SiteElement, style: HouseStyle | null, more: Record<string, number> = {}): SiteElement => ({ ...e, params: { ...e.params, dress: style ? DRESSES.indexOf(style) + 1 : 0, ...more } });

/** The usual style of a building of this size, number k of many; null when none fits. */
export function usualDress(e: SiteElement, k = 0): HouseStyle | null {
  const { floors } = floorsOf(e), wide = boxOf(elementOutline(e), frontOf(e, elementOutline(e)))?.w ?? 0;
  const like: HouseStyle[] = floors >= 4 ? ['flats', 'tower'] : wide > 17000 ? (floors > 1 ? ['row', 'flats'] : ['farm', 'modern']) : floors === 1 ? ['modern', 'stone', 'tiled', 'farm'] : ['tiled', 'modern', 'stone'];
  const fit = like.filter((s) => fitsDress(e, s));
  return fit.length ? (wide > 17000 || floors >= 4 ? fit[0] : fit[k % fit.length]) : null;
}
