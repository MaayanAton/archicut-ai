import { describe, expect, it } from 'vitest';
import { averageOf, through } from './average';
import { AVERAGES } from './averages';
import { CATALOG } from './catalog';

describe('6.1: average colours', () => {
  it('every finish has one that a real surface can have', () => {
    for (const m of CATALOG) for (const v of averageOf({ material: m.id, color: m.color }).color) { expect(v, m.id).toBeGreaterThanOrEqual(0); expect(v, m.id).toBeLessThanOrEqual(1); }
  });
  it('measured finishes are in the catalogue', () => {
    const ids = new Set(CATALOG.map((m) => m.id));
    for (const id of Object.keys(AVERAGES)) expect(ids.has(id), id).toBe(true);
  });
  it('veins, grain and a colour of the user count', () => {
    const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], of = (material: string, color?: string) => lum(averageOf({ material, color: color ?? CATALOG.find((m) => m.id === material)!.color }).color);
    // White veins make black marble lighter than black; the grooves between slats make wood darker.
    expect(of('sl-nero')).toBeGreaterThan(0.05);
    expect(of('wood-slats')).toBeLessThan(0.2);
    expect(of('paint', '#ffffff')).toBeGreaterThan(of('paint', '#808080') * 3);
  });
  it('sheer cloth lets more light through than thick cloth', () => { expect(through(true)).toBeGreaterThan(through(false)); });
});
