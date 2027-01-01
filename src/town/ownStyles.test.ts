import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../geometry/vec';
import { lib } from '../site/library';
import { elementOutline } from '../site/outline';
import { closestOnSegment, pointInPoly, rotatePt } from '../site/poly';
import type { SiteElement } from '../site/types';
import { type OwnHouse, ownGarden, type OwnPlot } from './own';
import { GARDEN_LOOKS, type GardenLook } from './ownStyles';

const sq = (a: number, b: number, c: number, d: number): Vec2[] => [{ x: a, y: b }, { x: c, y: b }, { x: c, y: d }, { x: a, y: d }];
const wide: OwnPlot = { o: { x: 0, y: -15000 }, rot: 0, w: 24000, d: 30000, lot: sq(-12000, -15000, 12000, 15000), walk: 2400, shared: ['left', 'right'], open: [] };
const plain: OwnHouse = { walls: [sq(-6000, -6000, 6000, 4000)], things: [], door: { c: { x: -1500, y: -6000 }, out: { x: 0, y: -1 }, w: 1100 }, glass: [{ c: { x: 1000, y: 4000 }, out: { x: 0, y: 1 }, w: 3000 }] };
/** A house with its door at the side, a deck and a pool, and the sea behind it. */
const pool = sq(-4000, 7500, 4000, 11500), deck = sq(-6000, 4000, 2000, 6500);
const sea: OwnHouse = { walls: [sq(-6000, -6000, 6000, 4000)], things: [pool, deck], floors: [deck], door: { c: { x: 6000, y: -2000 }, out: { x: 1, y: 0 }, w: 1000 }, glass: [{ c: { x: 4000, y: 4000 }, out: { x: 0, y: 1 }, w: 2400 }] };
/** A small plot. */
const small: OwnPlot = { ...wide, w: 15000, d: 19000, lot: sq(-7500, -15000, 7500, 4000) };
const little: OwnHouse = { walls: [sq(-4500, -10000, 4500, -3000)], things: [], door: { c: { x: 0, y: -10000 }, out: { x: 0, y: -1 }, w: 1000 }, glass: [{ c: { x: -2000, y: -3000 }, out: { x: 0, y: 1 }, w: 2000 }] };
/** The first one, turned by 30 degrees. */
const spin = (q: Vec2) => rotatePt(q, 30), turned: OwnPlot = { ...wide, rot: 30, o: spin(wide.o), lot: wide.lot.map(spin) };
const way = (w: OwnHouse['glass'][number]) => ({ ...w, c: spin(w.c), out: spin(w.out) });
const askew: OwnHouse = { ...plain, walls: plain.walls.map((w) => w.map(spin)), door: way(plain.door!), glass: plain.glass.map(way) };
const CASES: [string, OwnPlot, OwnHouse][] = [['wide', wide, plain], ['sea', { ...wide, open: ['back'] }, sea], ['small', small, little], ['turned', turned, askew]];

const make = (p: OwnPlot, h: OwnHouse, look: GardenLook, turn = 0) => { let n = 0; return ownGarden(p, h, 'villas', 1, () => `g${n++}`, look, turn); };
const plant = (e: SiteElement) => lib(e.kind).category === 'plants' && e.geom.type === 'point';
/** How far a point lies from an outline; less than 0 inside it. */
const apart = (q: Vec2, poly: Vec2[]) => { const d = Math.min(...poly.map((a, i) => closestOnSegment(q, a, poly[(i + 1) % poly.length]).d)); return pointInPoly(q, poly) ? -d : d; };
/** Points every 200 mm along a line. */
const along = (pts: Vec2[]) => pts.slice(1).flatMap((b, i) => { const a = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 200)); return Array.from({ length: n + 1 }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n })); });

describe('6.1 the styles of a garden', () => {
  it('stay on the plot and off the house and its things', () => {
    for (const [name, p, h] of CASES) for (const look of GARDEN_LOOKS) for (const turn of [0, 1, 2]) for (const e of make(p, h, look, turn)) {
      const say = `${name} ${look} ${turn} ${e.kind} ${JSON.stringify(e.geom)}`;
      if (plant(e) && e.geom.type === 'point') { const q = e.geom.p; expect(apart(q, p.lot), say).toBeLessThan(0); for (const o of [...h.walls, ...h.things]) expect(apart(q, o), say).toBeGreaterThan(150); continue; }
      if (e.geom.type !== 'point' || e.kind === 'curb-ramp') continue;
      for (const q of elementOutline(e)) { expect(apart(q, p.lot), say).toBeLessThan(1); for (const o of [...h.walls, ...h.things]) expect(apart(q, o), say).toBeGreaterThan(-1); }
    }
  });
  it('lead to their corners by stones that cross nothing', () => {
    let ways = 0;
    for (const [name, p, h] of CASES) for (const look of GARDEN_LOOKS) for (const turn of [0, 1, 2]) {
      const els = make(p, h, look, turn), solid = els.filter((e) => e.geom.type === 'point' && !plant(e) && !/light|curb/.test(e.kind)).map(elementOutline);
      for (const e of els) if (e.kind === 'path-stepping' && e.geom.type === 'line') {
        ways++;
        for (const q of along(e.geom.pts)) { const say = `${name} ${look} ${turn} ${JSON.stringify(e.geom.pts)}`; expect(apart(q, p.lot), say).toBeLessThan(1); for (const o of [...h.walls, h.things[0] ?? []]) if (o.length) expect(apart(q, o), say).toBeGreaterThan(0); for (const o of solid) expect(apart(q, o), say).toBeGreaterThan(-1); }
      }
    }
    expect(ways).toBeGreaterThan(40);
  });
  it('have what their names promise', () => {
    const has = (look: GardenLook, ...kinds: RegExp[]) => { const els = make(wide, plain, look); for (const k of kinds) expect(els.some((e) => k.test(e.kind)), `${look} ${k}`).toBe(true); return els; };
    has('modern', /^deck$/, /^fire-pit$/, /^grass-ornamental$/, /^path-stepping$/);
    has('med', /^pergola$/, /^fountain/, /^urn$/, /^shrub-lavender$/, /^tree-olive$/);
    expect(has('flowers', /^string-lights$/, /^bench-tree$/).filter((e) => e.kind === 'flowers').length).toBeGreaterThan(25);
    expect(has('dry', /^gravel$/, /^rock$/, /^agave$/).some((e) => e.kind === 'lawn')).toBe(false);
    has('family', /^swing$/, /^sandbox$/, /^veg-bed$/, /^garden-shed$/, /^garden-table$/);
  });
  it('are the same garden for the same numbers, and another one for the next', () => {
    for (const look of GARDEN_LOOKS) { const one = make(wide, plain, look); expect(make(wide, plain, look)).toEqual(one); expect(make(wide, plain, look, 1)).not.toEqual(one); expect(one.length).toBeLessThan(220); }
  });
  it('furnish a terrace before the widest door, where the house has none', () => {
    for (const look of GARDEN_LOOKS) {
      const floor = make(wide, plain, look).filter((e) => (e.kind === 'plaza' || e.kind === 'deck') && e.geom.type === 'area' && pointInPoly({ x: 1000, y: 5500 }, e.geom.pts));
      expect(floor, look).toHaveLength(1);
      // (None where the deck and the pool of the house are.)
      for (const e of make({ ...wide, open: ['back'] }, sea, look)) if (e.geom.type === 'area' && /^(plaza|deck)$/.test(e.kind)) expect(e.geom.pts.some((q) => apart(q, pool) < 0), look).toBe(false);
    }
  });
  it('do without doors, on a plot of any shape', () => {
    const lot = [{ x: -12000, y: -15000 }, { x: 9000, y: -15000 }, { x: 13000, y: 9000 }, { x: -3000, y: 15000 }];
    for (const look of GARDEN_LOOKS) for (const e of make({ ...wide, lot, shared: [], walk: 0 }, { ...plain, door: null, glass: [] }, look)) if (e.geom.type === 'point') expect(apart(e.geom.p, lot), `${look} ${e.kind}`).toBeLessThan(0);
  });
});
