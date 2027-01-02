// 6.1: what lies outside a house: the neighbourhood around it, a garden for its plot, and what its owner drew there. It is
// kept as a few numbers (`around`) and a list of own elements (`yard`); everything is made of the elements of a site, on
// level ground, so the plan, the sections, the elevations, the 3D view, the walk and the final render draw it with the
// same code as a site project. The same numbers give the same surroundings, and they are made again only when something
// they depend on has changed: moving a wall does not move the neighbours.

import { type Vec2, v2 } from '../geometry/vec';
import { type Around, type AroundPlace, neighbourhoodAround, plotAlone } from '../town/around';
import { type OwnHouse, ownGarden, type OwnPlot, type Way } from '../town/own';
import { emptySite } from '../site/migrate';
import { boxesMeet, difference } from '../geometry/polybool';
import { polyArea, rectAround } from '../site/poly';
import { buildSiteModel, type SiteModel } from '../site/section';
import type { SiteData, SiteElement } from '../site/types';
import { AROUND_USUAL } from './around61';
import type { AroundSettings, BuildingData } from './types';
import type { BuildingModel, LevelModel } from './model';
import { entrance } from './tour';
import { furn } from './furniture';
import { sunkOutline } from './sunken';

/** Landscapes with water, whose side stays open. */
export const WATER_VIEWS: readonly string[] = ['sea', 'beach', 'med', 'sunset-sea', 'lake', 'river'];

export interface Outside {
  /** The neighbours with their streets; null when they are switched off. */
  around: { made: Around; model: SiteModel } | null;
  /** The garden of the plot that was made, and what the owner drew there. */
  garden: SiteElement[]; yard: SiteElement[];
  /** Both together; null when there is nothing. */
  own: SiteModel | null;
  /** The plot, and the ground that the house covers there: no lawn or path is drawn in it. */
  lot: Vec2[]; covered: Vec2[][];
  /** The middle of the house and how far it reaches from there. */
  house: { c: Vec2; r: number };
  /** It lies around a whole site (site/around.ts), not around a house. */
  site?: true;
}

/** A site of these elements on level ground. */
export const levelSite = (elements: SiteElement[], ground: number, north = 0): SiteData => { const s = emptySite(); return { ...s, elements, north, terrain: { ...s.terrain, base: ground } }; };
const site = (elements: SiteElement[], ground: number): SiteModel => buildSiteModel(levelSite(elements, ground));

/** Levels whose floor is near the ground. */
const low = (d: BuildingData, m: BuildingModel) => m.levels.filter((l) => l.level.elevation > d.groundLevel - 700 && l.level.elevation < d.groundLevel + 1700);
const round = (p: Vec2, by: number) => v2(Math.round(p.x / by) * by, Math.round(p.y / by) * by);
const DOORS = new Set(['door', 'door-double', 'door-sliding', 'door-entry', 'door-glass', 'vitrine']);

/** Slabs that lie on the ground (not a ceiling above it, and not an opening). */
const onGround = (d: BuildingData, ids: Set<string>) => d.slabs.filter((s) => ids.has(s.levelId) && s.kind !== 'ceiling' && s.kind !== 'void' && s.pts.length >= 3).map((s) => s.pts);
/** Floors of the house outside its walls: a deck, a paved yard, the paving around a pool. */
function paved(d: BuildingData, near: LevelModel[], walls: Vec2[][]): Vec2[][] {
  const ids = new Set(near.map((l) => l.level.id)), floors = [...(d.floorZones ?? []).filter((z) => ids.has(z.levelId) && z.pts.length >= 3).map((z) => z.pts), ...near.flatMap((l) => l.rooms.flatMap((r) => (r.net && r.room.mode === 'manual' ? [r.net] : [])))];
  return beyond(floors, walls);
}
/** What of these floors lies outside the walls. */
const beyond = (floors: Vec2[][], walls: Vec2[][]) => floors.flatMap((f) => { const over = walls.filter((w) => boxesMeet(f, w)); return over.length ? difference(f, over).map((r) => r.outer) : [f]; }).filter((p) => polyArea(p) > 3e5);

/** The house as its garden sees it: outlines, things that stand outside, and its doors. */
export function houseSeen(d: BuildingData, m: BuildingModel): OwnHouse {
  const near = low(d, m), walls = near.flatMap((l) => l.gross).filter((g) => g.length >= 3), ids = new Set(near.map((l) => l.level.id)), things: Vec2[][] = [];
  const slabs = onGround(d, ids), zones = paved(d, near, walls);
  things.push(...slabs, ...zones);
  for (const s of d.stairs) if (ids.has(s.levelId)) for (const x of m.solids) if (x.id === s.id) for (const p of x.prims) if (p.t === 'prism') things.push(p.poly);
  const crowns: { c: Vec2; r: number }[] = [];
  for (const f of d.furniture) if (ids.has(f.levelId)) {
    const on = furn(f.kind).mount;
    if (on && on !== 'floor') continue;
    // (A tree takes the ground of its stem; its crown keeps other trees and corners away.)
    const tree = f.kind.startsWith('tree-');
    things.push(rectAround(f.p, tree ? Math.min(f.w, 900) : f.w, tree ? Math.min(f.d, 900) : f.d, f.rot));
    if (tree) crowns.push({ c: f.p, r: Math.max(f.w, f.d) / 2 });
  }
  for (const c of d.columns) if (ids.has(c.levelId)) things.push(rectAround(c.p, c.w, c.round ? c.w : c.d, c.rot));
  const inside = (p: Vec2) => walls.some((g) => within(p, g)), door = entrance(d, m), glass: Way[] = [];
  let width = 1000;
  for (const l of near) for (const w of l.walls) for (const o of w.openings) {
    if (!DOORS.has(o.o.kind) || o.o.sill > 150) continue;
    const s = (o.s0 + o.s1) / 2, c = v2(w.w.a.x + o.u.x * s, w.w.a.y + o.u.y * s), off = w.w.thickness / 2 + 300, L = inside(v2(c.x + o.n.x * off, c.y + o.n.y * off)), R = inside(v2(c.x - o.n.x * off, c.y - o.n.y * off));
    if (L === R) continue;
    if (door && Math.hypot(c.x - door.c.x, c.y - door.c.y) < 10) { width = o.s1 - o.s0; continue; }
    glass.push({ c, out: L ? v2(-o.n.x, -o.n.y) : o.n, w: o.s1 - o.s0 });
  }
  return { walls, things, floors: [...beyond(slabs, walls), ...zones], crowns, door: door ? { c: door.c, out: door.out, w: width } : null, glass };
}
function within(p: Vec2, poly: Vec2[]): boolean {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on; }
  return on;
}

/** Remembers the last few answers by what was asked. */
function memo<T>(most: number) {
  const kept = new Map<string, T>();
  return (key: string, make: () => T): T => {
    const hit = kept.get(key);
    if (hit !== undefined) { kept.delete(key); kept.set(key, hit); return hit; }
    const v = make();
    kept.set(key, v);
    if (kept.size > most) kept.delete(kept.keys().next().value!);
    return v;
  };
}
const arounds = memo<Around>(3), towns = memo<{ made: Around; model: SiteModel }>(3), gardens = memo<SiteElement[]>(6);
/** The last models of own elements: the same elements on the same ground are the same model. */
const owns: { garden: SiteElement[]; yard: SiteElement[]; ground: number; model: SiteModel }[] = [];
const NONE: SiteElement[] = [];

type Wish = Pick<AroundSettings, 'kind' | 'size' | 'side' | 'seed'>;
const asked = (place: AroundPlace, w: Wish) => JSON.stringify([place, w.kind, w.size, Math.round(w.side), w.seed]);
/** The neighbours of a plot, remembered: the same wish gives the same neighbours. */
export const neighbours = (place: AroundPlace, w: Wish): Around => arounds(asked(place, w), () => { let n = 0; return neighbourhoodAround(place, { kind: w.kind, size: w.size, side: w.side, seed: w.seed }, () => `~n${n++}`); });
/** The same as a site on level ground. ramps: where the kerb of their street is lowered for the plot. */
export function townOf(place: AroundPlace, w: Wish, ground: number, ramps: SiteElement[] = NONE): { made: Around; model: SiteModel } {
  const made = neighbours(place, w);
  return towns(`${asked(place, w)}|${ground}|${JSON.stringify(ramps.map((r) => [r.geom, r.params]))}`, () => ({ made, model: site([...made.elements, ...ramps], ground) }));
}

/** Where the street in front of a house passes usually: where its entrance looks, but not on the side of a view over water. Degrees in the plan: 0, 90, 180 or −90. */
export function usualSide(d: BuildingData, m: BuildingModel): number {
  const door = houseSeen(d, m).door, turn = (a: number) => ((Math.round(a / 90) * 90 + 540) % 360) - 180, apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
  const side = turn(door ? (Math.atan2(door.out.y, door.out.x) * 180) / Math.PI : AROUND_USUAL.side), view = WATER_VIEWS.includes(d.viz?.landscape ?? '') ? (d.viz?.viewDir ?? -90) : null;
  const s = view !== null && apart(side, view) < 60 ? turn(view + 180) : side;
  return s === -180 ? 180 : s;
}

/** What is set with the first garden of a project: a style, and the side of its street. Nothing where the surroundings were set before. */
export const firstGarden = (d: BuildingData, m: BuildingModel): Partial<AroundSettings> => (d.around ? {} : { look: 'modern', side: usualSide(d, m) });

/** The last answers. */
const latest: { told: string; o: Outside }[] = [];
/** Everything outside the house, or null: nothing was asked for. (always: then only its plot, for drawing in it.) */
/**
 * Every element of a garden that makes itself is named by what it is: when the house or the plot changes and the garden
 * is made again, what was measured in it stays on its lawn, its terrace or its tree.
 */
function named(list: SiteElement[]): SiteElement[] {
  const n = new Map<string, number>();
  return list.map((e) => { const i = n.get(e.kind) ?? 0; n.set(e.kind, i + 1); return { ...e, id: `~g-${e.kind}-${i}` }; });
}

export function outsideOf(d: BuildingData, m: BuildingModel, always?: false): Outside | null;
export function outsideOf(d: BuildingData, m: BuildingModel, always: boolean): Outside;
export function outsideOf(d: BuildingData, m: BuildingModel, always = false): Outside | null {
  const a = d.around, yard = d.yard ?? NONE, ground = d.groundLevel;
  if (!always && !a?.on && !a?.garden && !yard.length) return null;
  const house = houseSeen(d, m), spec = a ?? AROUND_USUAL, view = d.viz?.landscape ?? '';
  // Without a drawn plot one is laid around the house; it stays the same while the house changes a little.
  const pts = [...house.walls.flat(), ...house.things.flat()], lot = d.lot.length >= 3 ? d.lot : [], xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), M = 1000;
  const box = pts.length ? [v2(Math.floor(Math.min(...xs) / M) * M, Math.floor(Math.min(...ys) / M) * M), v2(Math.ceil(Math.max(...xs) / M) * M, Math.floor(Math.min(...ys) / M) * M), v2(Math.ceil(Math.max(...xs) / M) * M, Math.ceil(Math.max(...ys) / M) * M), v2(Math.floor(Math.min(...xs) / M) * M, Math.ceil(Math.max(...ys) / M) * M)] : [];
  const place: AroundPlace = { lot, house: lot.length ? lot : box, open: WATER_VIEWS.includes(view) ? [d.viz?.viewDir ?? -90] : [] };
  const wish: Wish = { kind: spec.kind, size: spec.size, side: spec.side, seed: spec.seed }, made = a?.on ? neighbours(place, wish) : null, plot: OwnPlot = made ? made.plot : plotAlone(place, wish);
  const near = (l: Vec2[][]) => l.map((w) => w.map((p) => round(p, 50)));
  // (A garden with a style has a number of its own: it stays when the neighbours change.)
  const like = a?.look ? [a.look, 1, a.turn] : [spec.kind, spec.seed, a?.turn];
  const garden = a?.garden && !yard.length ? gardens(JSON.stringify([plot, like, near(house.walls), near(house.things), house.crowns, house.door, house.glass]), () => named(ownGarden(plot, house, spec.kind, a.look ? 1 : spec.seed, () => '', a.look, a.turn))) : NONE;
  // The kerb of the street is lowered where a driveway of the plot meets it.
  const ramps = made ? [...garden, ...yard].filter((e) => e.kind === 'curb-ramp') : NONE;
  const around = made && townOf(place, wish, ground, ramps);
  let own = garden.length || yard.length ? owns.find((o) => o.garden === garden && o.yard === yard && o.ground === ground) : undefined;
  if (!own && (garden.length || yard.length)) { own = { garden, yard, ground, model: site(garden.length ? garden : yard, ground) }; owns.unshift(own); owns.length = Math.min(owns.length, 4); }
  const [a0, , a1] = box.length ? box : [v2(0, 0), v2(0, 0), v2(0, 0)];
  const o: Outside = { around, garden, yard, own: own?.model ?? null, lot: plot.lot, covered: covers(d, m, house), house: { c: v2((a0.x + a1.x) / 2, (a0.y + a1.y) / 2), r: Math.hypot(a1.x - a0.x, a1.y - a0.y) / 2 } };
  // The same surroundings are the same object, so that a view can tell that nothing changed.
  const told = JSON.stringify([o.covered, o.house, o.lot]), same = latest.find((l) => l.told === told && l.o.around === o.around && l.o.garden === o.garden && l.o.yard === o.yard && l.o.own === o.own);
  if (same) return same.o;
  latest.unshift({ told, o }); latest.length = Math.min(latest.length, 4);
  return o;
}

/** Ground that is covered by the house, its terraces and its pools. */
function covers(d: BuildingData, m: BuildingModel, house: OwnHouse): Vec2[][] {
  const near = low(d, m), ids = new Set(near.map((l) => l.level.id));
  const pools = d.furniture.flatMap((f) => { const o = ids.has(f.levelId) && f.elev < 100 ? sunkOutline(f) : null; return o ? [o] : []; });
  return [...house.walls, ...onGround(d, ids), ...paved(d, near, house.walls), ...pools];
}
