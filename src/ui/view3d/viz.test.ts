import { describe, expect, it } from 'vitest';
import type { SavedCamera, VizData } from '../../building/types';
import { dialAt, dialSun, windName } from './SunDial';
import { envOf, lightFrom, lightOf, nightHour, vizFrom } from './viz';

describe('6.1: view settings', () => {
  it('a project without the new settings looks as before', () => {
    const s = vizFrom({ hour: 10, clouds: 0.4 });
    expect(s).toMatchObject({ hour: 10, clouds: 0.4, cloudKind: 'cumulus', lampsIn: true, lampsOut: true, lampPower: 1, lampTone: 0, lampsDay: false });
    expect(s.sunAz).toBeUndefined();
    const e = envOf(s, 20, false);
    expect(e).toMatchObject({ hour: 10, north: 20, cloudKind: 'cumulus' });
    expect(e.sunAz).toBeUndefined();
  });

  it('keeps sane values only', () => {
    const s = vizFrom({ cloudKind: 'tornado', sunAz: 400, sunAlt: 200, lampPower: 99, lampTone: NaN, lampsIn: false } as VizData);
    expect(s).toMatchObject({ cloudKind: 'cumulus', sunAz: 360, sunAlt: 90, lampPower: 3, lampTone: 0, lampsIn: false, lampsOut: true });
    // A direction without a height is no place for the sun.
    expect(vizFrom({ sunAz: 90 }).sunAz).toBeUndefined();
  });

  it('the sun placed by hand wins over the hour, except in the night view', () => {
    const s = vizFrom({ hour: 12, sunAz: 270, sunAlt: 10 });
    expect(envOf(s, 0, false)).toMatchObject({ sunAz: 270, sunAlt: 10 });
    const n = envOf(s, 0, true);
    expect(n.sunAz).toBeUndefined();
    expect(n.hour).toBe(nightHour(s));
  });

  it('a saved camera brings its light back', () => {
    const cam = (x: Partial<SavedCamera>): SavedCamera => ({ id: 'c', name: 'c', pos: [0, 0, 0], target: [1, 0, 0], fov: 50, ...x });
    const s = vizFrom({ hour: 9, landscape: 'sea', sunAz: 100, sunAlt: 30 });
    expect(lightFrom(cam(lightOf(s, false)), vizFrom({ hour: 20 }))).toEqual({ hour: 9, landscape: 'sea', sunAz: 100, sunAlt: 30 });
    // Views of 6.0 have only an hour: the sun goes back to where the hour puts it.
    const old = lightFrom(cam({ hour: 18 }), s);
    expect(old).toMatchObject({ hour: 18, landscape: 'sea' });
    expect(old.sunAz).toBeUndefined();
    expect(lightFrom(cam({}), s)).toEqual({});
    expect(lightOf(s, true).night).toBe(true);
  });

  it('the dial shows the sky from above, turned like the plan', () => {
    // South is down when north is up; the sun overhead is in the middle.
    expect(dialAt(180, 0, 0)[1]).toBeGreaterThan(50);
    expect(Math.hypot(...dialAt(123, 90, 0))).toBeLessThan(1e-9);
    for (const north of [0, 35, -120]) for (const [az, alt] of [[0, 0], [90, 30], [200, 65], [315, 12]]) {
      const [x, y] = dialAt(az, alt, north), b = dialSun(x, y, north);
      expect(b.alt).toBe(alt);
      expect(b.az % 360).toBe(az);
    }
    // Outside of the dial: at the horizon.
    expect(dialSun(500, 0, 0)).toEqual({ az: 90, alt: 0 });
    expect([windName(2), windName(359), windName(225), windName(90)]).toEqual(['צפון', 'צפון', 'דרום־מערב', 'מזרח']);
  });
});
