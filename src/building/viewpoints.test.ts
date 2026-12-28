import { describe, expect, it } from 'vitest';
import { BUILDING_TEMPLATES } from './templates6';
import { buildModel } from './model';
import { roomViews } from './viewpoints';
import { pointInPoly } from '../site/poly';

let k = 0;
const make = (t: string) => BUILDING_TEMPLATES.find((x) => x.id === t)!.make(() => `v${k++}`);

describe('6.1 places to photograph a room from', () => {
  it('stands inside the room, at eye level, and sees most of the furniture', () => {
    const d = make('room-living'), m = buildModel(d), r = d.rooms[0], net = m.levels[0].rooms[0].net!;
    const v = roomViews(d, m, r.id, 3);
    expect(v.length).toBeGreaterThan(0);
    for (const x of v) {
      expect(pointInPoly({ x: x.pos[0], y: x.pos[1] }, net)).toBe(true);
      expect(x.pos[2]).toBeGreaterThan(1200);
      expect(x.pos[2]).toBeLessThan(1700);
    }
    // The sofa is in the first picture: inside the angle of the lens.
    const sofa = d.furniture.find((f) => /^sofa/.test(f.kind))!, a = Math.atan2(v[0].target[1] - v[0].pos[1], v[0].target[0] - v[0].pos[0]), b = Math.atan2(sofa.p.y - v[0].pos[1], sofa.p.x - v[0].pos[0]);
    expect(Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))).toBeLessThan(0.7);
    // The best comes first, and the next ones look from elsewhere.
    for (let i = 1; i < v.length; i++) expect(v[i].score).toBeLessThanOrEqual(v[i - 1].score);
  });

  it('works in every room of a house, quickly, and gives nothing for a room that does not exist', () => {
    const d = make('house-modern'), m = buildModel(d), t0 = performance.now();
    for (const r of d.rooms) expect(roomViews(d, m, r.id, 2).length).toBeGreaterThan(0);
    expect(performance.now() - t0).toBeLessThan(4000);
    expect(roomViews(d, m, 'none')).toEqual([]);
  });

  it('templates save an eye-level camera of their rooms', () => {
    const d = make('house-med');
    expect(d.cameras!.filter((c) => c.eye).map((c) => c.name)).toEqual(['סלון – גובה העיניים', 'מטבח ופינת אוכל', 'חדר הורים']);
  });
});

describe('6.1 furnishing an open plan', () => {
  it('hangs things and wall cabinets only where there is a wall', () => {
    for (const t of ['house-modern', 'house-med', 'house-rustic', 'apartment']) {
      const d = make(t);
      const near = (p: { x: number; y: number }) => d.walls.some((w) => {
        const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L, s = (p.x - w.a.x) * ux + (p.y - w.a.y) * uy, off = Math.abs(-(p.x - w.a.x) * uy + (p.y - w.a.y) * ux);
        return s > -100 && s < L + 100 && off < w.thickness / 2 + 420;
      });
      const hung = d.furniture.filter((f) => /^wall-art|^mirror-(deco|lit|round)|^kitchen-straight|^tv$|^towel/.test(f.kind));
      expect(hung.length).toBeGreaterThan(1);
      for (const f of hung) expect(near(f.p), `${t}: ${f.kind} at ${Math.round(f.p.x)}, ${Math.round(f.p.y)}`).toBe(true);
      expect(d.furniture.some((f) => /^kitchen-/.test(f.kind))).toBe(true);
    }
  });
});
