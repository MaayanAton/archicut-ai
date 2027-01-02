import { describe, expect, it } from 'vitest';
import '../site/library';
import { demoHouse } from '../building/demo';
import { buildModel } from '../building/model';
import { outsideOf } from '../building/outside';
import { emptyBuilding } from '../building/migrate';
import type { BuildingData, FilmStop } from '../building/types';
import { buildSiteModel } from '../site/section';
import { demoParkData } from '../site/demo';
import { circle, Film, type FilmOpts, type Moment } from './plan';
import { autoStops, camStops, type FilmSource, fromAbove, houseFilm, siteFilm, stopName, toStops } from './source';

const ids = () => { let n = 0; return () => `t${++n}`; };
const O: FilmOpts = { speed: 1200, eye: 1600, fov: 66 };
const house = () => { const d = demoHouse(ids()), m = buildModel(d); return { d, m, src: houseFilm(d, m, null) }; };
const film = (src: FilmSource, list: FilmStop[], cams: BuildingData['cameras'] = [], o: Partial<FilmOpts> = {}) => new Film(toStops(list, src, cams), src.world, src.air, src.whole, { ...O, ...o });
const away = (a: Moment, b: Moment) => Math.hypot(a.pose.x - b.pose.x, a.pose.y - b.pose.y, a.pose.z - b.pose.z);

/** Goes through a whole film at 30 pictures a second: no jumps, no sudden turns, nothing flown through. */
function watch(f: Film, src: FilmSource) {
  let fastest = 0, spin = 0, jerk = 0, before: Moment | null = null, v = 0;
  for (let i = 0; i <= Math.ceil(f.end * 30); i++) {
    const t = i / 30, q = f.at(t);
    if (before && !q.over && !before.over) {
      const step = away(q, before) * 30;
      fastest = Math.max(fastest, step); jerk = Math.max(jerk, Math.abs(step - v)); v = step;
      spin = Math.max(spin, Math.abs(Math.sin((q.pose.yaw - before.pose.yaw) / 2)) * 60, Math.abs(q.pose.pitch - before.pose.pitch) * 30);
      if (!q.feet) expect(src.air.free(q.pose.x, q.pose.y, q.pose.z, 30), `in the air at ${t.toFixed(2)} s`).toBe(true);
    } else v = 0;
    before = q;
  }
  return { fastest, spin, jerk };
}

describe('the film of a project', () => {
  it('goes through the whole house by itself: from above, to the front, through the rooms', () => {
    const { src } = house(), list = autoStops(src, true), f = film(src, list);
    expect(list[0].k).toBe('air');
    expect(f.stops.length).toBe(list.length);
    expect(f.joins.length).toBe(list.length - 1);
    expect(f.joins.filter((j) => j === 'walk').length).toBeGreaterThan(list.length * 0.6);
    expect(f.joins[0]).not.toBe('walk');
    const w = watch(f, src);
    expect(w.fastest).toBeLessThan(16000); expect(w.spin).toBeLessThan(2); expect(w.jerk).toBeLessThan(900);
    // Each stop is where it belongs: the picture at its time shows its place.
    for (const s of f.stops) expect(s.to).toBeGreaterThan(s.from);
    for (let i = 1; i < f.stops.length; i++) expect(f.stops[i].from).toBeGreaterThanOrEqual(f.stops[i - 1].to);
    // (Someone who stands comes to rest before the picture ends.)
    expect(f.end - f.stops[f.stops.length - 1].to).toBeLessThan(3);
    expect(f.end).toBeGreaterThan(40); expect(f.end).toBeLessThan(400);
  }, 30000);

  it('shows the main places in a short film: each slides by slowly and melts into the next', () => {
    const { src } = house(), list = autoStops(src), f = film(src, list);
    expect(f.end).toBeGreaterThan(20); expect(f.end).toBeLessThan(70);
    expect(list.slice(0, 2)).toEqual([{ k: 'air', stay: 2.5 }, { k: 'goal', id: 'front', stay: 2 }]);
    expect(f.joins.filter((j) => j === 'melt').length).toBe(list.length - 2);
    const w = watch(f, src);
    expect(w.spin).toBeLessThan(1); expect(w.jerk).toBeLessThan(700);
    // The camera really moves in the rooms, and slowly.
    const room = f.stops[3], a = f.at(room.from + 0.1), b = f.at(room.to - 0.1), gone = Math.hypot(a.pose.x - b.pose.x, a.pose.y - b.pose.y);
    expect(gone).toBeGreaterThan(250); expect(gone).toBeLessThan(1600);
    // It ends in the dark; its first picture (the one that folders and phones show) is there at once.
    expect(f.at(0).dark).toBeUndefined(); expect(f.at(f.end).dark).toBe(1); expect(f.at(f.end / 2).dark).toBeUndefined();
  }, 30000);

  it('flies through saved views without stopping when no stays are wanted', () => {
    const { src } = house(), w = src.whole!, at = (a: number, up: number) => [w.c.x + Math.cos(a) * w.r * 3, w.c.y + Math.sin(a) * w.r * 3, w.ground + up] as [number, number, number], target = [w.c.x, w.c.y, w.ground + 2000] as [number, number, number];
    const cams = [0, 1, 2, 3].map((i) => ({ id: `${i}`, name: `צד ${i}`, pos: at(i * 0.7, 9000 - i * 1500), target, fov: 45 + i * 3, hour: 15 + i })), stops = toStops(camStops(cams), src, cams, { pause: 0 });
    const f = new Film(stops, src.world, src.air, src.whole, { ...O, flow: true });
    expect(f.joins).toEqual(['fly', 'fly', 'fly']);
    const q = watch(f, src);
    expect(q.jerk).toBeLessThan(900);
    // It passes each view on time, with its hour, and never stops before the last.
    f.stops.forEach((s, i) => { const m = f.at(s.from); expect(Math.hypot(m.pose.x - cams[i].pos[0], m.pose.y - cams[i].pos[1], m.pose.z - cams[i].pos[2])).toBeLessThan(5); expect(m.hour).toBeCloseTo(15 + i, 3); });
    for (let t = 1; t < f.end - 1.5; t += 0.2) expect(away(f.at(t), f.at(t + 0.1))).toBeGreaterThan(20);
    // With stays it rests at each of them.
    const rests = new Film(toStops(camStops(cams), src, cams), src.world, src.air, src.whole, { ...O, flow: false });
    expect(rests.end).toBeGreaterThan(f.end + 5);
  }, 30000);

  it('names the places when they are reached, and begins with a title', () => {
    const { src } = house(), list = autoStops(src, true).slice(0, 5), f = film(src, list, [], { title: 3 }), names = new Set<string>();
    expect(f.at(1).title).toBe(1); expect(f.at(0).title).toBe(0); expect(f.at(5).title).toBeUndefined();
    expect(f.stops[0].from).toBe(3);
    expect(f.at(1).name).toBeUndefined();
    for (let t = 0; t < f.end; t += 0.1) { const q = f.at(t); if (q.name) { expect(q.name.k).toBeGreaterThan(0); expect(q.name.k).toBeLessThanOrEqual(1); names.add(q.name.text); } }
    expect([...names]).toEqual(f.stops.map((s) => s.name).filter((n, i, a) => n && a.indexOf(n) === i));
    const quiet = new Film(toStops(list, src, [], { names: false }), src.world, src.air, src.whole, O);
    for (let t = 0; t < quiet.end; t += 0.5) expect(quiet.at(t).name).toBeUndefined();
    // Without a title the film begins with its first place.
    expect(film(src, list).end).toBeCloseTo(f.end - 3, 3);
  }, 30000);

  it('flies around the house, and from there on without touching anything', () => {
    const { src } = house(), w = src.whole!, ring = circle(w, src.air)!, f = film(src, [{ k: 'round', stay: 12 }, { k: 'air', stay: 2 }]);
    expect(ring.length).toBeGreaterThan(Math.PI * 2 * w.r);
    expect(f.stops[0].to - f.stops[0].from).toBeCloseTo(12, 3);
    const a = f.at(0), half = f.at(6);
    expect(Math.hypot(a.pose.x - half.pose.x, a.pose.y - half.pose.y)).toBeGreaterThan(w.r * 2);
    for (const q of [a, f.at(3), half, f.at(9)]) { const toMid = Math.atan2(w.c.y - q.pose.y, w.c.x - q.pose.x); expect(Math.cos(toMid - q.pose.yaw)).toBeGreaterThan(0.999); }
    expect(f.joins).toEqual(['fly']);
    const q = watch(f, src);
    expect(q.spin).toBeLessThan(1.2); expect(q.jerk).toBeLessThan(900);
  }, 30000);

  it('melts one picture into the next where neither a way nor the air leads there', () => {
    const { d, m, src } = house(), rooms = src.places.flatMap((p) => p.list).filter((g) => g.kind === 'room'), view = fromAbove(src.whole!, src.air);
    const cams = [{ id: 'c', name: 'מבט 1', pos: view.eye, target: view.target, fov: 45, hour: 18 }];
    const f = film(src, [{ k: 'goal', id: rooms[0].id, stay: 2 }, { k: 'cam', id: 'c', stay: 2 }], cams);
    expect(f.joins).toEqual(['melt']);
    const s = f.stops[1], mid = f.at(s.from - 0.45);
    expect(mid.over!.k).toBeCloseTo(0.5, 1);
    expect(mid.pose.z).toBeLessThan(m.levels[m.levels.length - 1].level.elevation + d.levels[0].ceilingHeight);
    expect(mid.over!.pose.z).toBeCloseTo(view.eye[2], 0);
    // The name nobody gave is not shown; the hour of the view is kept.
    expect(f.at(s.from + 1).name).toBeUndefined(); expect(f.at(s.from + 1).hour).toBe(18);
  }, 30000);

  it('goes on when things are gone, and when there is nothing at all', () => {
    const { src } = house(), f = film(src, [{ k: 'goal', id: 'gone' }, { k: 'cam', id: 'gone' }, { k: 'goal', id: 'front', stay: 0 }, { k: 'air', stay: 0 }]);
    expect(f.stops.length).toBe(2);
    expect(stopName({ k: 'goal', id: 'gone' }, src, [])).toBe(''); expect(stopName({ k: 'goal', id: 'front' }, src, [])).toBe('חזית הבית');
    for (let t = 0; t <= f.end; t += 0.25) expect(Number.isFinite(f.at(t).pose.x + f.at(t).pose.yaw)).toBe(true);
    const none = emptyBuilding('l'), bare = houseFilm(none, buildModel(none), null), e = film(bare, autoStops(bare));
    expect(e.end).toBe(0); expect(e.at(3).stop).toBe(-1);
    // Twice the same place: the camera simply stays.
    const twice = film(src, [{ k: 'goal', id: 'front', stay: 2 }, { k: 'goal', id: 'front', stay: 2 }]);
    watch(twice, src); expect(twice.end).toBeGreaterThan(3.5);
  }, 30000);

  it('works in a park: from above, from place to place on foot, around it', () => {
    const d = demoParkData(ids()), src = siteFilm(buildSiteModel(d), null), f = film(src, [...autoStops(src, true), { k: 'round' }]);
    expect(f.stops.length).toBeGreaterThan(5); expect(f.joins).toContain('walk');
    const q = watch(f, src);
    expect(q.spin).toBeLessThan(2); expect(q.fastest).toBeLessThan(30000);
  }, 60000);

  it('goes through the saved views in their order, on foot where someone stood', () => {
    const { src } = house(), rooms = src.places.flatMap((p) => p.list).filter((g) => g.kind === 'room'), stand = src.stand(rooms[0], 0)!, view = fromAbove(src.whole!, src.air);
    const cams = [
      { id: 'a', name: 'סלון בערב', pos: [stand.place.x, stand.place.y, stand.place.z + 1600] as [number, number, number], target: stand.look, fov: 60, eye: true },
      { id: 'x', name: 'בית פתוח (ללא גג)', pos: view.eye, target: view.target, fov: 45 },
      { id: 'b', name: 'מבט מהגינה', pos: view.eye, target: view.target, fov: 40, upright: true },
    ];
    expect(camStops(cams)).toEqual([{ k: 'cam', id: 'a', stay: 2.5 }, { k: 'cam', id: 'b', stay: 2.5 }]);
    const stops = toStops(camStops(cams), src, cams);
    expect(stops[0].stand).toBeTruthy(); expect(stops[1].view?.upright).toBe(true); expect(stops[0].name).toBe('סלון בערב');
  }, 30000);

  it('finds its way in a neighbourhood: from above, along the street, into the house and the garden', () => {
    const d = { ...demoHouse(ids()), around: { on: true, garden: true, kind: 'villas', size: 1, look: 'modern', side: 270, seed: 1 } } as BuildingData, m = buildModel(d), out = outsideOf(d, m), src = houseFilm(d, m, out);
    expect(out?.around).toBeTruthy();
    const list = [...autoStops(src, true), { k: 'round' } as FilmStop], f = film(src, list);
    expect(list.some((s) => s.id === 'street')).toBe(true);
    expect(f.stops.length).toBe(list.length);
    const q = watch(f, src);
    expect(q.spin).toBeLessThan(2); expect(q.fastest).toBeLessThan(30000);
  }, 60000);
});
