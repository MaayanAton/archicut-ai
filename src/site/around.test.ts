import { describe, expect, it } from 'vitest';
import { AROUND_USUAL } from '../building/around61';
import { v2 } from '../geometry/vec';
import { keepNeighbours, siteOutside, sitePlot } from './around';
import { demoParkData } from './demo';
import { makeElement } from './library';
import { autoSheet, buildSiteSheet, itemSize } from './render/sheet';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { emptySite, migrateSite } from './migrate';
import { elementOutline } from './outline';
import { pointInPoly } from './poly';
import { buildSiteModel } from './section';
import { groundCuts, terrainGroup } from './three';
import { siteWhere, siteWorld } from './tour';
import type { SiteData, SiteElement } from './types';

let n = 0;
const id = () => `i${n++}`;
const area = (kind: string, pts: [number, number][]): SiteElement => makeElement(kind, { type: 'area', pts: pts.map(([x, y]) => v2(x, y)), curved: false }, id());
const LOT: [number, number][] = [[0, 0], [30000, 0], [30000, 24000], [0, 24000]];
const park = (more: SiteElement[] = [], p: Partial<SiteData> = {}): SiteData => ({ ...emptySite(), elements: [area('lot', LOT), area('lawn', [[2000, 2000], [20000, 2000], [20000, 20000]]), ...more], around: { ...AROUND_USUAL, garden: false }, ...p });

describe('a neighbourhood around a site', () => {
  it('stands around the plot, and everything of it stays outside', () => {
    const d = park(), m = buildSiteModel(d), o = siteOutside(d, m)!;
    expect(sitePlot(m)).toEqual(LOT.map(([x, y]) => v2(x, y))); expect(o.around.made.houses).toBeGreaterThan(8);
    for (const { e } of o.around.model.items) if (e.geom.type === 'point') expect(pointInPoly(e.geom.p, o.lot)).toBe(false);
    for (const { e } of o.around.model.items) if (e.kind.startsWith('house') || e.kind === 'road') for (const p of elementOutline(e)) expect(p.x > 10 && p.x < 29990 && p.y > 10 && p.y < 23990).toBe(false);
    expect(siteOutside({ ...d, grid: { ...d.grid } }, m)).toBe(o); // the same answer is the same object
    expect(siteOutside({ ...d, around: { ...d.around!, on: false } }, m)).toBeNull(); expect(siteOutside({ ...d, around: undefined }, m)).toBeNull();
  });
  it('what was drawn outside the plot, and a project without one, get a place of their own', () => {
    const d = park([makeElement('path', { type: 'line', pts: [v2(10000, -9000), v2(10000, 5000)], curved: false }, 'p')]), plot = sitePlot(buildSiteModel(d));
    expect(Math.min(...plot.map((p) => p.y))).toBeLessThanOrEqual(-9000); expect(plot).toHaveLength(4);
    // (The crown of a tree near the edge does not count.)
    expect(sitePlot(buildSiteModel(park([makeElement('tree-round', { type: 'point', p: v2(29500, 5000), rot: 0 }, 't')])))).toEqual(LOT.map(([x, y]) => v2(x, y)));
    const free = { ...d, elements: [area('lawn', [[1200, 300], [15300, 300], [15300, 9100]])] }; expect(sitePlot(buildSiteModel(free))).toEqual([v2(1000, 0), v2(16000, 0), v2(16000, 10000), v2(1000, 10000)]);
  });
  it('its street is as high as the site where they meet; a wall stands where the edge is higher or lower', () => {
    const d = park(), hill: SiteData = { ...d, terrain: { ...d.terrain, points: [[0, 0, 400], [30000, 0, 400], [30000, 24000, 2400], [0, 24000, -600]].map(([x, y, z], i) => ({ id: `h${i}`, p: v2(x, y), z, source: 'survey' as const, note: '' })) } };
    const m = buildSiteModel(hill), o = siteOutside(hill, m)!;
    expect(o.ground).toBe(400); expect(o.around.model.terrain.base).toBe(400);
    const g = terrainGroup(hill, m, true, o.ground).group, rim = g.children.find((c) => c.name === 'rim') as import('three').Mesh;
    rim.geometry.computeBoundingBox(); const b = rim.geometry.boundingBox!; expect(b.max.z).toBeCloseTo(2400, 0); expect(b.min.z).toBeCloseTo(-700, 0);
    expect(terrainGroup(d, buildSiteModel(d), true, 0).group.children.some((c) => c.name === 'rim')).toBe(false); expect(terrainGroup(hill, m, true).group.children.some((c) => c.name === 'rim')).toBe(false);
    for (const c of groundCuts(m)) for (const p of c) expect(p.x > 50 && p.x < 29950 && p.y > 50 && p.y < 23950).toBe(true);
  });
  it('one walks from the park to the street and back', () => {
    const d = { ...demoParkData(id), around: { ...AROUND_USUAL, garden: false } }, m = buildSiteModel(d), o = siteOutside(d, m)!, w = siteWorld(m, o), own = siteWorld(m);
    expect(w.bounds[0]).toBeLessThan(own.bounds[0] - 10000); expect(siteWorld(m, o)).toBe(w);
    const gate = { x: 30000, y: 3000, z: 0 }, { o: at, rot } = o.around.made.plot, t = (rot * Math.PI) / 180, walk = { x: at.x + Math.sin(t) * 1200, y: at.y - Math.cos(t) * 1200, z: 0 };
    const way = w.route(gate, walk); expect(way && way.length).toBeGreaterThan(1);
    expect(siteWhere(m, v2(walk.x, walk.y), o).name).toBe('ברחוב'); expect(siteWhere(m, v2(30000, 3000), o)).toEqual(siteWhere(m, v2(30000, 3000)));
  }, 30000);
  it('a sheet shows as much of it as was asked for', () => {
    const d = park(), m = buildSiteModel(d), base = { id: 's', name: 'x', paper: 'A3' as const, orientation: 'landscape' as const, ruler: false, frame: true, blackWhite: false }, s = autoSheet(d, m, base, id, null), plan = s.items.find((i) => i.type === 'plan')!;
    if (plan.type !== 'plan') throw new Error();
    const svg = (reach?: number) => renderToStaticMarkup(createElement('svg', null, buildSiteSheet(d, m, { ...s, items: [{ ...plan, reach }] }).svg)), size = (reach?: number) => itemSize(d, m, { ...plan, reach }).w * plan.scale;
    expect(svg()).not.toContain('outside-plan'); expect(svg(10000)).toContain('data-testid="outside-plan"'); expect(Math.abs(size(10000) - 50000)).toBeLessThan(1000); expect(size()).toBeLessThan(40000);
  });
  it('is saved as a few numbers, and can become elements of the project', () => {
    const d = park(), back = migrateSite(JSON.parse(JSON.stringify(d))).data; expect(back.around).toEqual({ ...AROUND_USUAL, garden: false });
    expect(migrateSite({ ...d, around: 'x' }).data.around).toBeUndefined(); expect('around' in migrateSite({ ...emptySite() }).data).toBe(false);
    const o = siteOutside(d, buildSiteModel(d))!, k = keepNeighbours(d, o, id);
    expect(k.around!.on).toBe(false); expect(k.elements).toHaveLength(d.elements.length + o.around.made.elements.length); expect(k.elements.slice(-2)).toEqual(d.elements); expect(new Set(k.elements.map((e) => e.id)).size).toBe(k.elements.length);
  });
});
