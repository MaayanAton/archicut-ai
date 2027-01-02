// 6.1: what gives light in a site or a garden: lamps, lights in the ground that shine up into trees, strips of LED along
// paths, and strips that are hidden under the edge of a seat or of the steps. Each can be off, dimmed, warmer or cooler.

import { lightColor } from '../building/light';
import type { LightState } from '../building/types';
import { type Vec2, v2 } from '../geometry/vec';
import type { LampDef } from '../render6/engine';
import type { Stuff } from '../town/mesh';
import { lib, prm } from './library';
import { elementPath } from './outline';
import { closestOnSegment, offsetPath } from './poly';
import { baseLevel } from './prims';
import type { SiteModel } from './section';
import type { TerrainModel } from './terrain';
import type { SiteElement } from './types';

type V3 = [number, number, number];
const rad = (d: number) => (d * Math.PI) / 180;

export const LIGHT_NEW: LightState = { on: true, dim: 1, temp: 'warm' };
/** Pieces that are there to give light. */
const LAMPS = new Set(['lamp', 'lamp-double', 'lamp-garden', 'bollard-light', 'string-lights', 'light-ground', 'light-spike', 'light-line']);
/** Pieces under whose edge a strip can be hidden (params.led = 1), and how that is said. */
export const HIDES: Record<string, string> = { 'seat-wall': 'פס לד נסתר מתחת לשפת המושב', stairs: 'פס לד נסתר מתחת לכל מדרגה' };
/** Lights that are aimed: half the angle of their light (params.cone), and where they point (params.tilt and the way the piece is turned). */
export const AIMED = new Set(['light-ground', 'light-spike']);
/** Most that a light in the ground leans, degrees. */
export const LEAN = 40;

export const isLamp = (kind: string) => LAMPS.has(kind);
export const hasStrip = (e: SiteElement) => e.kind in HIDES && (e.params.led ?? 0) > 0;
export const givesLight = (e: SiteElement) => isLamp(e.kind) || hasStrip(e);
export const lightOf = (e: SiteElement): LightState => e.light ?? LIGHT_NEW;
/** The colour of its light; every kind has a warm light of its own. */
const toneOf = (e: SiteElement) => { const t = lightOf(e).temp; return t !== 'warm' ? lightColor(t) : e.kind === 'string-lights' ? '#ffcf8f' : e.kind.startsWith('light-') ? '#ffdcab' : '#ffd9a0'; };
/** The lit parts of its shape: the usual lamp, one of another colour or strength, or one that is off. */
export function lampStuff(e: SiteElement): Stuff {
  const l = e.light;
  return !l || (l.on && l.dim === 1 && l.temp === 'warm') ? 'lamp' : l.on ? `lamp:${l.temp === 'warm' ? '#ffd7a1' : toneOf(e)}:${l.dim.toFixed(2)}` : 'lamp:off';
}

// ------------------------------------------------------------ where the strips are

/** A line in pieces for strips of light: as long as it is nearly straight, and up to 8 m. */
export function runs(pts: Vec2[], most = 8000, off = 50): [Vec2, Vec2][] {
  const out: [Vec2, Vec2][] = [];
  for (let i = 0; i + 1 < pts.length;) {
    const a = pts[i];
    let j = i + 1;
    while (j + 1 < pts.length && Math.hypot(pts[j + 1].x - a.x, pts[j + 1].y - a.y) <= most && pts.slice(i + 1, j + 1).every((q) => closestOnSegment(q, a, pts[j + 1]).d <= off)) j++;
    const b = pts[j], L = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(L / most));
    if (L > 20) for (let k = 0; k < n; k++) out.push([v2(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n), v2(a.x + ((b.x - a.x) * (k + 1)) / n, a.y + ((b.y - a.y) * (k + 1)) / n)]);
    i = j;
  }
  return out;
}

/** The cap of a seat reaches this far over its sides and is this thick; its strips hang at its sides. mm. */
export const SEAT_CAP = { over: 40, t: 52, led: 13 };
/** The edge of a step: how far it reaches over the step below, and how thick it is, mm. */
export const NOSE = { over: 26, t: 32, side: 40 };
/** Light of a strip for every metre: along a path, under a seat, under a step. */
const PER_M = { line: 0.05, seat: 0.07, step: 0.045 };

/** The steps of a flight of stairs in its own frame: where each begins (y) and its top (z). */
export function stepsOf(e: SiteElement): { y: number; z: number }[] {
  const d = prm(e, 'd'), rise = prm(e, 'rise'), n = Math.max(1, Math.round(prm(e, 'n')));
  return Array.from({ length: n }, (_, i) => ({ y: -d / 2 + (d / n) * i, z: (rise * (i + 1)) / n }));
}

// ------------------------------------------------------------ the lights

/** Which way an aimed light shines, in the frame of the piece (its front is −y). */
export function aimOf(e: SiteElement): V3 {
  const t = rad(prm(e, 'tilt'));
  return e.kind === 'light-ground' ? [0, -Math.sin(t), Math.cos(t)] : [0, -Math.cos(t), Math.sin(t)];
}

/** The lights of one element as the 3D view wants them. */
export function lightsOf(e: SiteElement, t: TerrainModel, cord: { x: number; y: number; z: number }[] = []): LampDef[] {
  const g = e.geom, l = lightOf(e), color = toneOf(e), id = e.id, dim = l.dim;
  if (g.type === 'point' && e.kind === 'fire-pit') return [{ id, x: g.p.x, y: g.p.y, z: baseLevel(e, t) + (e.params.h ?? 400) + 250, color: '#ff9a4d', power: 0.55, type: 'point', fire: true }];
  if (!givesLight(e) || !l.on || dim <= 0) return [];
  const ground = (q: Vec2) => (e.elevMode === 'absolute' ? e.elev : t.z(q) + e.elev);
  if (e.kind === 'string-lights') {
    // A light for every few bulbs.
    return cord.slice(1).flatMap((b, i) => {
      const a = cord[i], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 2600));
      return Array.from({ length: n }, (_, j): LampDef => { const q = (j + 0.5) / n; return { id, x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q, z: a.z + (b.z - a.z) * q - 380, color, power: 0.22 * dim, type: 'point' }; });
    });
  }
  const strip = (a: Vec2, b: Vec2, up: number, per: number, o: Partial<LampDef> = {}): LampDef => {
    const za = ground(a) + up, zb = ground(b) + up;
    return { id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (za + zb) / 2, half: [(b.x - a.x) / 2, (b.y - a.y) / 2, (zb - za) / 2], color, power: (per * dim * Math.hypot(b.x - a.x, b.y - a.y)) / 1000, type: 'strip', body: 0, ...o };
  };
  if (e.kind === 'light-line') return runs(elementPath(e)).map(([a, b]) => strip(a, b, 62, PER_M.line));
  if (e.kind === 'seat-wall') {
    const path = elementPath(e), w = prm(e, 'width') / 2 + SEAT_CAP.led;
    return [1, -1].flatMap((s) => runs(offsetPath(path, s * w)).map(([a, b]) => {
      const L = Math.hypot(b.x - a.x, b.y - a.y), nx = (-(b.y - a.y) / L) * s, ny = ((b.x - a.x) / L) * s;
      return strip(a, b, prm(e, 'h') - SEAT_CAP.t - 14, PER_M.seat, { dir: [nx * 0.5, ny * 0.5, -0.866], shaded: true });
    }));
  }
  if (g.type !== 'point') return [];
  const c = Math.cos(rad(g.rot)), s = Math.sin(rad(g.rot)), base = baseLevel(e, t), turn = ([x, y, z]: V3): V3 => [x * c - y * s, x * s + y * c, z], at = (q: V3) => { const [x, y, z] = turn(q); return { x: g.p.x + x, y: g.p.y + y, z: base + z }; };
  if (e.kind === 'stairs') {
    const w = prm(e, 'w') / 2 - NOSE.side;
    return w < 60 || prm(e, 'rise') / prm(e, 'n') < 60 ? [] : stepsOf(e).map((q): LampDef => ({ id, ...at([0, q.y - 12, q.z - NOSE.t - 12]), half: turn([w, 0, 0]), dir: turn([0, -0.34, -0.94]), color, power: (PER_M.step * dim * 2 * w) / 1000, type: 'strip', body: 0, shaded: true }));
  }
  if (AIMED.has(e.kind)) {
    const dir = aimOf(e), out = e.kind === 'light-ground' ? 46 : 84, z = e.kind === 'light-ground' ? 0 : prm(e, 'h');
    return [{ id, ...at([dir[0] * out, dir[1] * out, z + dir[2] * out]), dir: turn(dir), cone: prm(e, 'cone'), color, power: 0.34 * dim, type: 'spot', body: 0 }];
  }
  const h = prm(e, 'h');
  if (e.kind === 'lamp-double') { const x = prm(e, 'w') / 2 - prm(e, 'd') / 2; return [-1, 1].map((k): LampDef => ({ id, ...at([k * x, 0, h - 200]), color, power: 1.5 * dim, type: 'point' })); }
  // (Its own housing does not shade it.)
  return [{ id, x: g.p.x, y: g.p.y, z: base + h - 150, color, power: (h > 2000 ? 2.4 : 0.5) * dim, type: 'point' }];
}

// ------------------------------------------------------------ aiming

/** The tree, or other tall thing, that stands nearest to a light that is aimed (within 15 m), and the height to light. */
function targetOf(e: SiteElement, model: SiteModel): { p: Vec2; z: number; name: string } | null {
  if (e.geom.type !== 'point') return null;
  const o = e.geom.p;
  let best: { p: Vec2; z: number; name: string; d: number } | null = null;
  for (const { e: x } of model.items) {
    if (x.id === e.id || x.geom.type !== 'point') continue;
    const L = lib(x.kind), tree = L.symbol === 'tree';
    if (!tree && L.symbol !== 'shrub' && !/^(fountain|sculpture|gazebo|arch|statue)/.test(x.kind)) continue;
    const h = x.params.h ?? 0;
    if (h < 900) continue;
    // (A tree is worth a longer look than a bush that stands a little nearer.)
    const d = Math.hypot(x.geom.p.x - o.x, x.geom.p.y - o.y) * (tree ? 1 : 2.5);
    if (d < 15000 && (!best || d < best.d)) best = { p: x.geom.p, z: baseLevel(x, model.terrain) + h * (tree ? 0.62 : 0.5), name: L.label, d };
  }
  return best;
}

/** The same light, aimed at the nearest tree (null: there is none near it). */
export function aimed(e: SiteElement, model: SiteModel): { e: SiteElement; name: string } | null {
  const to = AIMED.has(e.kind) ? targetOf(e, model) : null;
  if (!to || e.geom.type !== 'point') return null;
  const dx = to.p.x - e.geom.p.x, dy = to.p.y - e.geom.p.y, far = Math.hypot(dx, dy), up = to.z - baseLevel(e, model.terrain) - (e.kind === 'light-spike' ? prm(e, 'h') : 0), deg = (r: number) => Math.round((r * 180) / Math.PI);
  const tilt = e.kind === 'light-ground' ? Math.min(LEAN, deg(Math.atan2(far, Math.max(1, up)))) : Math.max(0, Math.min(90, deg(Math.atan2(up, Math.max(1, far)))));
  return { e: { ...e, geom: { ...e.geom, rot: far < 1 ? e.geom.rot : deg(Math.atan2(dx, -dy)) }, params: { ...e.params, tilt } }, name: to.name };
}
