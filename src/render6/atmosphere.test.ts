import { describe, expect, it } from 'vitest';
import { adapt, Atmosphere, colAz, glow, lum, rowAlt, SKY_H, SKY_LOW, SKY_W, skyTable } from './atmosphere';

const air = new Atmosphere(), noon = skyTable(air, 70), evening = skyTable(air, 2), dusk = skyTable(air, -6), night = skyTable(air, -18);
const rad = (d: number) => (d * Math.PI) / 180;
/** The sky (without the glow of dust) in one direction of a table: height above the horizon and angle from the sun's side, degrees. */
const at = (t: typeof noon, alt: number, az: number) => {
  let j = 0, i = 0;
  while (j < SKY_H - 1 && rowAlt((j + 0.5) / SKY_H) < rad(alt)) j++;
  while (i < SKY_W - 1 && colAz((i + 0.5) / SKY_W) < rad(az)) i++;
  const p = (j * SKY_W + i) * 4;
  return [t.px[p], t.px[p + 1], t.px[p + 2]] as [number, number, number];
};

describe('the computed sky', () => {
  it('holds sound numbers from noon to deep night', () => {
    for (const t of [noon, evening, dusk, night]) {
      expect(t.px).toHaveLength(SKY_W * SKY_H * 2 * 4);
      // (The purest orange of a low sun lies a trace outside sRGB; the shader cuts it off.)
      expect(t.px.every((x) => Number.isFinite(x) && x > -0.002)).toBe(true);
      for (const c of [...t.onGround, ...t.sun, ...t.sunUp, ...t.horizon]) { expect(Number.isFinite(c)).toBe(true); expect(c).toBeGreaterThanOrEqual(0); }
    }
  });

  it('is blue overhead and paler at the horizon by day', () => {
    const up = at(noon, 85, 90), low = at(noon, 2, 90);
    expect(up[2]).toBeGreaterThan(up[0] * 2);
    expect(low[2] / low[0]).toBeLessThan(up[2] / up[0]);
    expect(lum(low)).toBeGreaterThan(lum(up));
  });

  it('gives sun and sky together a white light at noon, and a warm sun that is weaker in the evening', () => {
    const both = noon.sun.map((s, c) => s * Math.sin(rad(70)) + noon.onGround[c]);
    expect(Math.max(...both) / Math.min(...both)).toBeLessThan(1.1);
    expect(evening.sun[0]).toBeGreaterThan(evening.sun[2] * 3);
    expect(lum(evening.sun)).toBeLessThan(lum(noon.sun) * 0.4);
  });

  it('grows darker as the sun goes down, while the clouds still see it for a while', () => {
    const light = [noon, evening, dusk, night].map((t) => lum(t.onGround));
    for (let i = 1; i < light.length; i++) expect(light[i]).toBeLessThan(light[i - 1]);
    const set = skyTable(air, -1);
    expect(lum(set.sunUp)).toBeGreaterThan(lum(set.sun));
  });

  it('an eye gets used to less light, though an evening stays darker than noon', () => {
    const shown = (t: typeof noon) => (0.55 * lum(t.sun) + lum(t.onGround)) * adapt(t);
    expect(adapt(evening)).toBeGreaterThan(adapt(noon));
    expect(shown(evening)).toBeLessThan(shown(noon));
  });

  it('dust glows around the sun, and haze lets less of the sun through', () => {
    expect(glow(1)).toBeGreaterThan(glow(0.9)); expect(glow(0.9)).toBeGreaterThan(glow(0));
    expect(lum(new Atmosphere(0.4).sun(30))).toBeLessThan(lum(air.sun(30)));
  });

  it('the rows reach from a little below the horizon to the zenith', () => {
    expect(rowAlt(0)).toBeCloseTo(-rad(SKY_LOW), 6);
    expect(rowAlt(1)).toBeCloseTo(Math.PI / 2, 6);
    expect(colAz(1)).toBeCloseTo(Math.PI, 6);
  });
});
