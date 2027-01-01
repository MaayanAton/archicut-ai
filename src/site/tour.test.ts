import { describe, expect, it } from 'vitest';
import { type Vec2, v2 } from '../geometry/vec';
import { WalkPath } from '../building/walker';
import { demoParkData } from './demo';
import { demoGrandParkData } from './demo4';
import { makeElement } from './library';
import { emptySite } from './migrate';
import { buildSiteModel, type SiteModel } from './section';
import { planSiteTour, shortest, siteGoals, siteSights, siteStand, siteStart, siteWhere, siteWorld } from './tour';
import { SITE_TEMPLATES } from './templates6';
import type { SiteData, SiteElement } from './types';

let n = 0;
const id = () => `t${n++}`;
const point = (kind: string, x: number, y: number, name = ''): SiteElement => ({ ...makeElement(kind, { type: 'point', p: v2(x, y), rot: 0 }, id()), ...(name ? { name } : {}) });
const line = (kind: string, pts: Vec2[], name = ''): SiteElement => ({ ...makeElement(kind, { type: 'line', pts, curved: false }, id()), ...(name ? { name } : {}) });
const area = (kind: string, pts: Vec2[], name = ''): SiteElement => ({ ...makeElement(kind, { type: 'area', pts, curved: false }, id()), ...(name ? { name } : {}) });
const box = (x0: number, y0: number, x1: number, y1: number) => [v2(x0, y0), v2(x1, y0), v2(x1, y1), v2(x0, y1)];
const site = (elements: SiteElement[]): SiteModel => buildSiteModel({ ...emptySite(), elements: [area('lot', box(0, 0, 60000, 40000)), ...elements] });
const names = (m: SiteModel) => siteGoals(m).map((g) => `${g.name}: ${g.list.map((s) => s.name).join(', ')}`);
const samples: [string, SiteData][] = [['park', demoParkData(id)], ['grand park', demoGrandParkData(id)], ...SITE_TEMPLATES.map((t): [string, SiteData] => [t.id, t.make(id)])];

describe('6.1 where a walk through a site can lead', () => {
  it('finds squares, water, play, structures and streets, with names of their own', () => {
    const m = site([area('pond', box(5000, 5000, 11000, 9000)), point('fountain', 20000, 8000), point('fountain', 30000, 8000), point('pergola', 40000, 8000, 'פרגולת הגפנים'), area('lawn', box(2000, 20000, 20000, 30000)), area('lawn', box(30000, 20000, 50000, 30000), 'מדשאת המשחקים'),
      point('swing', 34000, 24000), point('slide', 38000, 25000), line('path', [v2(0, 15000), v2(60000, 15000)]), point('bench', 10000, 14000)]);
    // (A lawn without a name is no goal; the play equipment belongs to the lawn that is named after it.)
    expect(names(m)).toEqual(['מים: בריכת נוי, מזרקה 1, מזרקה 2', 'משחק וספורט: מדשאת המשחקים', 'מבנים והצללה: פרגולת הגפנים']);
  });

  it('play equipment that stands together is one playground, a square in an area of its name one place', () => {
    const m = site([point('swing', 10000, 10000), point('slide', 15000, 10000), point('seesaw', 15000, 16000), point('carousel', 50000, 30000), area('zone', box(20000, 2000, 40000, 12000), 'כיכר הכניסה'), area('plaza', box(21000, 3000, 39000, 11000), 'כיכר הכניסה')]);
    expect(names(m)).toEqual(['אזורים ורחבות: כיכר הכניסה', 'משחק וספורט: גן המשחקים, קרוסלה']);
    const play = siteSights(m).find((s) => s.name === 'גן המשחקים')!;
    expect(play.c.x).toBeCloseTo(13333, -2);
  });

  it.each(samples)('%s: one can stand at every goal, free of everything', (_, d) => {
    const m = buildSiteModel(d), w = siteWorld(m), goals = siteGoals(m).flatMap((g) => g.list);
    expect(goals.length).toBeGreaterThan(0);
    for (const g of goals) {
      const s = siteStand(m, g);
      expect(s, g.name).not.toBeNull();
      expect(w.free(s!.place.x, s!.place.y, s!.place.z), g.name).toBe(true);
      // It looks at the thing: not away from it, and from near enough.
      if (!g.within) expect(Math.hypot(s!.place.x - g.c.x, s!.place.y - g.c.y), g.name).toBeLessThan(45000);
    }
  }, 30000);

  it.each(samples)('%s: the tour walks freely from stop to stop', (_, d) => {
    const m = buildSiteModel(d), w = siteWorld(m), parts = planSiteTour(m), stops = parts.flatMap((p) => p.stops);
    expect(stops[0].id).toBe('start');
    expect(stops.length).toBeGreaterThan(2);
    expect(stops.length).toBeLessThan(14);
    expect(new Set(stops.map((s) => s.id)).size).toBe(stops.length);
    for (const p of parts) {
      expect(p.legs.length).toBe(p.stops.length);
      const path = new WalkPath(p.legs, { eye: 1600, speed: 1400 });
      for (let t = 0; t <= path.end; t += 0.5) { const q = path.at(t); expect(w.free(q.x, q.y, q.z - 1600, false, 90), `${p.stops.map((s) => s.name).join(' > ')} at ${t} s`).toBe(true); }
      // No walk of minutes without a stop.
      for (const l of p.legs) expect(l.way.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - l.way[i].x, q.y - l.way[i].y), 0)).toBeLessThan(47000);
    }
  }, 30000);

  it('a walk begins on a path that leads into the site; in a street on the sidewalk', () => {
    const a = siteStart(site([line('path', [v2(20000, 0), v2(20000, 40000)])]));
    expect(a.place.x).toBeCloseTo(20000, -3);
    expect(a.look[1]).toBeGreaterThan(a.place.y + 5000);
    const m = site([line('road', [v2(0, 5000), v2(60000, 5000)])]), b = siteStart(m);
    expect(Math.abs(b.place.y - 5000)).toBeGreaterThan(3500);
    expect(siteWorld(m).paved(b.place)).toBe(true);
  });

  it('ways keep to the paths where that is not much longer, and out of flower beds', () => {
    const path = line('path', [v2(5000, 5000), v2(30000, 5000), v2(30000, 30000)]), w = siteWorld(site([path])), way = w.route({ x: 5000, y: 5000, z: 0 }, { x: 30000, y: 30000, z: 0 })!;
    expect(Math.min(...way.map((p) => Math.hypot(p.x - 30000, p.y - 5000)))).toBeLessThan(2500);
    const bed = siteWorld(site([area('ground-flowerbed', box(11000, 8000, 19000, 12000))])), round = bed.route({ x: 15000, y: 5000, z: 0 }, { x: 15000, y: 15000, z: 0 })!;
    expect(round.some((p) => p.x < 11000 || p.x > 19000)).toBe(true);
  });

  it('says where one is', () => {
    const m = site([area('plaza', box(2000, 2000, 12000, 12000), 'כיכר העץ'), area('lawn', box(20000, 2000, 40000, 20000)), point('fountain', 30000, 10000), line('path', [v2(0, 30000), v2(60000, 30000)]), line('road', [v2(0, -6000), v2(60000, -6000)])]), at = (x: number, y: number) => siteWhere(m, v2(x, y)).name;
    expect(at(6000, 6000)).toBe('כיכר העץ');
    expect(at(22000, 4000)).toBe('במדשאה');
    expect(at(30000, 13000)).toBe('ליד מזרקה');
    expect(at(50000, 30000)).toBe('בשביל');
    expect(at(50000, 20000)).toBe('בשטח הפתוח');
    expect(at(30000, -6000)).toBe('רחוב');
  });

  it('a click finds the ground, a deck, or stops before what stands in the way', () => {
    const w = siteWorld(site([area('deck', box(20000, 20000, 26000, 26000)), line('hedge', [v2(40000, 0), v2(40000, 40000)])])), eye = { x: 10000, y: 23000, z: 1600 }, to = (x: number, y: number, z: number) => { const d = { x: x - eye.x, y: y - eye.y, z: z - eye.z }, l = Math.hypot(d.x, d.y, d.z); return w.aims(eye, { x: d.x / l, y: d.y / l, z: d.z / l }); };
    const g = to(16000, 23000, 0)!, d = to(23000, 23000, 400)!, h = to(50000, 23000, 1000)!;
    expect(Math.hypot(g.x - 16000, g.y - 23000)).toBeLessThan(300);
    expect(Math.hypot(d.x - 23000, d.y - 23000)).toBeLessThan(700);
    expect(d.z).toBe(400);
    expect(h.x).toBeLessThan(39600);
    expect(h.x).toBeGreaterThan(37500);
    expect(w.aims(eye, { x: 0, y: 1, z: 0.5 })).toBeNull();
  });

  it('an order of places without crossings', () => {
    const p = [v2(0, 10), v2(10, 0), v2(10, 10), v2(20, 0), v2(20, 10), v2(0, 20)], o = shortest(v2(0, 0), p);
    expect([...o].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    const l = o.reduce((s, i, k) => s + Math.hypot(p[i].x - (k ? p[o[k - 1]] : v2(0, 0)).x, p[i].y - (k ? p[o[k - 1]] : v2(0, 0)).y), 0);
    expect(l).toBeLessThan(75);
  });
});
