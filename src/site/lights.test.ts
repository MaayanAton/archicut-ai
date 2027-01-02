import { describe, expect, it } from 'vitest';
import { v2 } from '../geometry/vec';
import { siteLamps } from '../render6/siteLamps';
import { hiddenStrip, yardMesh } from '../town/yardMesh';
import { makeElement } from './library';
import { aimed, givesLight, lampStuff, runs } from './lights';
import { emptySite, migrateSite } from './migrate';
import { buildSiteModel } from './section';
import type { SiteElement } from './types';

const point = (kind: string, x = 0, y = 0, params: Record<string, number> = {}, rot = 0): SiteElement => { const e = makeElement(kind, { type: 'point', p: v2(x, y), rot }, `${kind}-${x}-${y}`); return { ...e, params: { ...e.params, ...params } }; };
const line = (kind: string, pts: [number, number][], params: Record<string, number> = {}): SiteElement => { const e = makeElement(kind, { type: 'line', pts: pts.map(([x, y]) => v2(x, y)), curved: false }, kind); return { ...e, params: { ...e.params, ...params } }; };
const model = (...elements: SiteElement[]) => buildSiteModel({ ...emptySite(), elements });

describe('lights of sites and gardens', () => {
  it('every lamp can be off, dimmed and of another colour; by itself it shines as before', () => {
    const e = point('lamp'), [a] = siteLamps(model(e));
    expect(a).toMatchObject({ color: '#ffd9a0', power: 2.4, type: 'point', z: 4350 });
    const [b] = siteLamps(model({ ...e, light: { on: true, dim: 0.5, temp: 'cold' } }));
    expect(b.power).toBeCloseTo(1.2); expect(b.color).toBe('#e3ecff');
    expect(siteLamps(model({ ...e, light: { on: false, dim: 1, temp: 'warm' } }))).toHaveLength(0);
    expect(lampStuff(e)).toBe('lamp'); expect(lampStuff({ ...e, light: { on: true, dim: 1, temp: 'warm' } })).toBe('lamp');
    expect(lampStuff({ ...e, light: { on: true, dim: 0.5, temp: '#ff0000' } })).toBe('lamp:#ff0000:0.50'); expect(lampStuff({ ...e, light: { on: false, dim: 1, temp: 'warm' } })).toBe('lamp:off');
    expect(siteLamps(model(point('lamp-double', 0, 0, {}, 90))).map((l) => Math.round(l.y))).toEqual([-800, 800]);
  });
  it('the setting is saved, and what cannot be right is replaced', () => {
    const e = { ...point('lamp'), light: { on: true, dim: 7, temp: 'green' } }, back = migrateSite(JSON.parse(JSON.stringify({ ...emptySite(), elements: [e, { ...point('bench'), light: 5 }] }))).data.elements;
    expect(back[0].light).toEqual({ on: true, dim: 1, temp: 'warm' }); expect('light' in back[1]).toBe(false);
  });
  it('a strip along a path: pieces that follow its bends, and as much light for every metre', () => {
    const bend = Array.from({ length: 31 }, (_, i) => v2(6000 * Math.cos((i / 30) * Math.PI), 6000 * Math.sin((i / 30) * Math.PI))), r = runs(bend);
    expect(r.length).toBeLessThan(16);
    for (const [a, b] of r) { const m = v2((a.x + b.x) / 2, (a.y + b.y) / 2); expect(6000 - Math.hypot(m.x, m.y)).toBeLessThan(80); }
    expect(r[0][0]).toEqual(bend[0]); expect(r[r.length - 1][1].x).toBeCloseTo(-6000, 3);
    expect(runs([v2(0, 0), v2(20000, 0)])).toHaveLength(3);
    const l = siteLamps(model(line('light-line', [[0, 0], [12000, 0]])));
    expect(l).toHaveLength(2); expect(l.reduce((s, q) => s + q.power, 0)).toBeCloseTo(0.05 * 12, 5); expect(l[0].half![0]).toBeCloseTo(3000, 0);
  });
  it('a hidden strip only where it was asked for: at both sides of a seat, and under every step', () => {
    const seat = line('seat-wall', [[0, 0], [5000, 0]]);
    expect(givesLight(seat)).toBe(false); expect(siteLamps(model(seat))).toHaveLength(0);
    const on = line('seat-wall', [[0, 0], [5000, 0]], { led: 1 }), l = siteLamps(model(on));
    expect(l.map((q) => Math.round(q.y)).sort((a, b) => a - b)).toEqual([-238, 238]);
    for (const q of l) { expect(q.z).toBeLessThan(450 - 52); expect(Math.sign(q.dir![1])).toBe(Math.sign(q.y)); expect(q.dir![2]).toBeLessThan(0); expect(q.shaded).toBe(true); }
    const steps = point('stairs', 0, 0, { led: 1 }, 90), k = siteLamps(model(steps));
    expect(k).toHaveLength(6); k.forEach((q, i) => { expect(q.z).toBeCloseTo(150 * (i + 1) - 44, 3); expect(Math.hypot(...q.dir!)).toBeCloseTo(1, 1); });
    // The stairs go up to −x when they are turned by 90°: the light falls back down the flight.
    expect(k[0].x).toBeGreaterThan(k[5].x); expect(k[0].dir![0]).toBeGreaterThan(0.3);
  });
  it('the edge over a hidden strip lies on the seat, and its strips under it', () => {
    for (const e of [line('seat-wall', [[0, 0], [5000, 0], [5000, 4000]], { led: 1 }), point('stairs', 3000, 2000, { led: 1 }, 30)]) {
      const m = model(e), s = m.items[0].s, h = hiddenStrip(e, s, 0, 1)!;
      const zs = (k: 'lamp' | 'rest') => Object.entries(h.mesh).flatMap(([name, sh]) => (name.startsWith('lamp') === (k === 'lamp') ? sh.pos.filter((_, i) => i % 3 === 2) : []));
      expect(zs('lamp').length).toBeGreaterThan(20); expect(Math.max(...zs('rest')) - Math.max(...zs('lamp'))).toBeGreaterThan(30);
      expect(Math.max(...zs('rest'))).toBeLessThan((e.kind === 'stairs' ? 900 : 450) + 4);
    }
  });
  it('one click aims a light at the nearest tree', () => {
    const tree = point('tree-round', 3000, 4000, { dia: 4000, h: 6000 }), e = point('light-spike', 0, 0), m = model(tree, e), a = aimed(e, m)!;
    expect(a.name).toBe('עץ צמרת עגולה'); const [l] = siteLamps(model(a.e));
    // The ray passes near the middle of the crown.
    const t = 5000 / Math.hypot(l.dir![0], l.dir![1]);
    expect(Math.hypot(l.x + l.dir![0] * t - 3000, l.y + l.dir![1] * t - 4000)).toBeLessThan(160); expect(Math.abs(l.z + l.dir![2] * t - 3720)).toBeLessThan(200);
    const g = aimed(point('light-ground', 2200, 3000), m)!; expect(g.e.params.tilt).toBeGreaterThan(5); expect(g.e.params.tilt).toBeLessThanOrEqual(40);
    expect(aimed(point('light-spike', 90000, 0), m)).toBeNull(); expect(aimed(point('bench'), m)).toBeNull();
  });
  it('the new lights have shapes at every distance', () => {
    for (const e of [point('light-ground'), point('light-spike', 0, 0, { tilt: 45 }), line('light-line', [[0, 0], [3000, 0], [4000, 2000]])]) for (const d of [0, 1, 2] as const) {
      const m = model(e), y = yardMesh(e, m.items[0].s, 0, d)!;
      expect(y.mesh.lamp!.idx.length).toBeGreaterThan(0);
      for (const sh of Object.values(y.mesh)) for (const v of sh.pos) expect(Number.isFinite(v)).toBe(true);
    }
  });
});
