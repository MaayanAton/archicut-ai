import { describe, expect, it } from 'vitest';
import { v2, type Vec2 } from '../geometry/vec';
import { type Place, WalkWorld } from '../building/walk';
import { makeElement } from './library';
import { emptySite } from './migrate';
import { buildSiteModel } from './section';
import type { SiteData, SiteElement } from './types';
import { joinParts, siteParts } from './walk';

let n = 0;
const point = (kind: string, x: number, y: number, rot = 0, params: Record<string, number> = {}): SiteElement => makeElement(kind, { type: 'point', p: v2(x, y), rot }, `p${n++}`, Object.keys(params).length ? { params: { ...makeElement(kind, { type: 'point', p: v2(x, y), rot }, 'x').params, ...params } } : undefined);
const line = (kind: string, pts: Vec2[]): SiteElement => makeElement(kind, { type: 'line', pts, curved: false }, `l${n++}`);
const area = (kind: string, pts: Vec2[]): SiteElement => makeElement(kind, { type: 'area', pts, curved: false }, `a${n++}`);
const box = (x0: number, y0: number, x1: number, y1: number) => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
const world = (elements: SiteElement[], more: Partial<SiteData> = {}) => new WalkWorld(siteParts(buildSiteModel({ ...emptySite(), elements, ...more })), { all: [-20000, -20000, 20000, 20000], fine: [-20000, -20000, 20000, 20000] });
/** Walks straight on for so many mm. */
const walk = (w: WalkWorld, from: Place, dx: number, dy: number, things = true) => { let p = from; const k = Math.ceil(Math.hypot(dx, dy) / 50); for (let i = 0; i < k; i++) p = w.step(p, dx / k, dy / k, things); return p; };
const at = (x: number, y: number, z = 0): Place => ({ x, y, z });

describe('6.1 walking in a site', () => {
  it('fences, hedges, cars and trunks stop, flowers, kerbs and paths do not', () => {
    for (const e of [line('fence', [v2(-6000, 0), v2(6000, 0)]), line('hedge', [v2(-6000, 0), v2(6000, 0)]), line('wall', [v2(-6000, 0), v2(6000, 0)]), point('car-sedan', 0, 0, 90)]) expect(walk(world([e]), at(0, -4000), 0, 8000).y, e.kind).toBeLessThan(-200);
    for (const e of [point('flowers', 0, 0), line('curb', [v2(-6000, 0), v2(6000, 0)]), line('path', [v2(-6000, 0), v2(6000, 0)]), area('lawn', box(-6000, -2000, 6000, 2000)), line('path-stepping', [v2(-6000, 0), v2(6000, 0)]), line('water-channel', [v2(-6000, 0), v2(6000, 0)])]) expect(walk(world([e]), at(0, -4000), 0, 8000).y, e.kind).toBeGreaterThan(3900);
    // One goes around a trunk, but not through it, and under its crown.
    const w = world([point('tree-oak', 0, 0)]);
    expect(w.free(0, 0, 0)).toBe(false);
    expect(w.free(1500, 0, 0)).toBe(true);
    expect(walk(w, at(100, -4000), 0, 8000).y).toBeGreaterThan(3000);
  });

  it('furniture stops only when that is wanted, and under a pergola one walks between its posts', () => {
    const t = world([point('picnic-set', 0, 0)]);
    expect(walk(t, at(0, -4000), 0, 8000).y).toBeLessThan(2000);
    expect(walk(t, at(0, -4000), 0, 8000, false).y).toBeGreaterThan(3900);
    const p = world([point('pergola', 0, 0)]);
    expect(walk(p, at(0, -4000), 0, 8000).y).toBeGreaterThan(3900);
    expect(p.free(0, 0, 0)).toBe(true);
    const gate = world([line('wall', [v2(-6000, 0), v2(-800, 0)]), line('wall', [v2(800, 0), v2(6000, 0)]), point('gate', 0, 0)]);
    expect(walk(gate, at(0, -4000), 0, 8000).y).toBeGreaterThan(3900);
  });

  it('water is not walked on', () => {
    for (const e of [area('pool', box(-3000, -2000, 3000, 2000)), area('pond', box(-3000, -2000, 3000, 2000)), point('fountain', 0, 0)]) { const w = world([e]); expect(w.free(0, 0, 0), e.kind).toBe(false); expect(walk(w, at(0, -6000), 0, 6000).y, e.kind).toBeLessThan(-900); }
  });

  it('stairs, ramps, decks and the seats of an amphitheatre are climbed', () => {
    const s = point('stairs', 0, 0), w = world([s]), top = Math.max(...buildSiteModel({ ...emptySite(), elements: [s] }).items[0].s.prims.map((p) => (p.t === 'prism' ? p.z1.c : 0)));
    const ups = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([x, y]) => { let p = at(-x * 2500, -y * 2500), high = 0; for (let i = 0; i < 90; i++) { p = w.step(p, x * 50, y * 50); high = Math.max(high, p.z); } return high; });
    expect(Math.max(...ups)).toBeCloseTo(top, 0);
    const d = world([area('deck', box(-3000, -3000, 3000, 3000))]);
    expect(walk(d, at(0, -6000), 0, 6000).z).toBeCloseTo(400, 0);
    expect(walk(d, at(0, 0, 400), 0, 6000).z).toBe(0);
    const r = world([point('ramp', 0, 0)]), up = walk(r, at(0, -4500), 0, 6500), down = walk(r, at(0, 4500), 0, -6500);
    expect(Math.max(up.z, down.z)).toBeGreaterThan(250);
  });

  it('the carriageway lies a kerb lower, and ways lead across it', () => {
    const w = world([line('road', [v2(-15000, 0), v2(15000, 0)])]);
    expect(w.stand(0, 0, 0)).toBe(-150);
    const p = walk(w, at(0, -9000), 0, 18000);
    expect(p.y).toBeGreaterThan(8900); expect(p.z).toBe(0);
    const way = w.route(at(0, -9000), at(0, 9000))!;
    expect(way.length).toBeGreaterThan(1);
    expect(Math.min(...way.map((q) => q.z))).toBeGreaterThanOrEqual(-150);
  });

  it('follows the ground of a slope, and the edge of a high terrace stops', () => {
    const points = [[-20000, -20000, 0], [20000, -20000, 0], [-20000, 20000, 4000], [20000, 20000, 4000]].map(([x, y, z], i) => ({ id: `h${i}`, p: v2(x, y), z, source: 'manual' as const, note: '' }));
    const w = world([], { terrain: { ...emptySite().terrain, points } });
    expect(walk(w, at(0, -10000, 1000), 0, 12000).z).toBeCloseTo(2200, -2);
    const t = world([area('terrace', box(-5000, 0, 5000, 8000))].map((e) => ({ ...e, params: { ...e.params, level: 1500 } })));
    expect(walk(t, at(0, -3000), 0, 6000).y).toBeLessThan(200);
  });

  it('a look ends at what stands in its way', () => {
    const w = world([line('wall', [v2(-6000, 0), v2(6000, 0)])]), d = { x: 0, y: 1, z: 0 };
    expect(w.meets(at(0, -3000, 800), d, 1e5)).toBeGreaterThan(2700);
    expect(w.meets(at(0, -3000, 800), d, 1e5)).toBeLessThan(3300);
    expect(w.meets(at(0, -3000, 1600), d, 1e5)).toBe(Infinity);
    expect(w.hidden(at(0, -3000, 800), at(0, 3000, 800))).toBeGreaterThan(0);
    expect(w.hidden(at(0, -3000, 1600), at(0, 3000, 1600))).toBe(0);
  });

  it('joins worlds and keeps the ground of the first', () => {
    const a = siteParts(buildSiteModel({ ...emptySite(), elements: [point('bench', 0, 0)] })), b = siteParts(buildSiteModel({ ...emptySite(), elements: [point('bench', 5000, 0), line('road', [v2(-15000, 9000), v2(15000, 9000)])] })), j = joinParts(a, b);
    expect(j.areas).toHaveLength(a.areas.length + b.areas.length);
    expect(j.dug).toHaveLength(b.dug.length);
    expect(j.ground).toBe(a.ground);
  });
});
