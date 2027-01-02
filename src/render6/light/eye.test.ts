import { describe, expect, it } from 'vitest';
import { eyeIn, lightOf, LIT } from './eye';

const grey = (l: number) => [l, l, l];
/** How bright a room is shown in the end. */
const shown = (l: number, e: { exposure: number; night: number }) => l * eyeIn(grey(l), e).gain * e.exposure;

describe('the eye in a room', () => {
  const day = { exposure: 0.55, night: 0 }, night = { exposure: 1.75, night: 1 };

  it('by day every room is shown as bright as another, as long as there is light at all', () => {
    for (const l of [0.03, 0.1, 0.4, 2]) { expect(shown(l, day)).toBeCloseTo(0.2 / 0.55, 5); expect(eyeIn(grey(l), day).dim).toBe(1); }
    // (Also one behind closed curtains, where hardly a hundredth of the light is left; a room with no light at all stays dark.)
    expect(shown(0.004, day)).toBeCloseTo(0.2 / 0.55, 5);
    expect(eyeIn(grey(0), day).gain).toBe(256); expect(eyeIn(grey(0), night).gain).toBeCloseTo(32, 5); expect(eyeIn(grey(50), day).gain).toBe(0.25);
  });

  it('at night a lit room looks as by day, dimmed lamps look dimmer, and a dark room stays dark', () => {
    expect(shown(LIT, night)).toBeCloseTo(shown(LIT, day), 5); expect(shown(LIT * 2, night)).toBeCloseTo(shown(LIT, day), 5);
    // A quarter of the light: half as bright. A hundredth: a tenth.
    expect(shown(LIT / 4, night) / shown(LIT, night)).toBeCloseTo(0.5, 5); expect(shown(LIT / 100, night) / shown(LIT, night)).toBeCloseTo(0.1, 5);
    expect(eyeIn(grey(LIT / 4), night).dim).toBeCloseTo(0.5, 5);
    // It comes gradually with the evening, and always the same way.
    const seen = [0, 0.25, 0.5, 0.75, 1].map((n) => eyeIn(grey(LIT / 10), { exposure: 1, night: n }).dim);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeLessThan(seen[i - 1]);
  });

  it('weighs colours as the eye does', () => { expect(lightOf([0, 1, 0])).toBeGreaterThan(lightOf([1, 0, 0])); expect(lightOf([1, 0, 0])).toBeGreaterThan(lightOf([0, 0, 1])); expect(lightOf([0, 0, 0])).toBeGreaterThan(0); });
});
