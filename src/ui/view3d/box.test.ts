import { describe, expect, it } from 'vitest';
import { frameBox } from './box';

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

describe('6.1 the frame of a picture in the view', () => {
  const view = rect(0, 164, 1176, 536), panel = rect(12, 174, 330, 516);
  for (const [name, aspect] of [['wide', 16 / 9], ['A4', 3508 / 2480], ['A4 upright', 2480 / 3508], ['square', 1], ['a story', 9 / 16]] as const) it(`${name}: beside the panel, above the bar of the hour, in its own shape`, () => {
    const b = frameBox(view, panel, 62, aspect);
    expect(b.w / b.h).toBeCloseTo(aspect, 6);
    expect(b.x).toBeGreaterThanOrEqual(342 + 12 - 1e-6);
    expect(b.x + b.w).toBeLessThanOrEqual(1176 - 12 + 1e-6);
    expect(b.y).toBeGreaterThanOrEqual(12 - 1e-6);
    expect(b.y + b.h).toBeLessThanOrEqual(536 - 62 - 12 + 1e-6);
    // As large as it can be: it touches the sides or the top and the bottom.
    expect(Math.min(1176 - 342 - 24 - b.w, 536 - 62 - 24 - b.h)).toBeLessThan(1e-6);
  });
  it('on a phone it lies above the panel', () => {
    const b = frameBox(rect(0, 150, 390, 600), rect(12, 400, 366, 330), 0, 16 / 9);
    expect(b.y + b.h).toBeLessThanOrEqual(250 - 12);
    expect(b.w).toBeGreaterThan(300);
  });
  it('without a panel it may fill the view', () => {
    const b = frameBox(rect(0, 0, 1600, 900), null, 0, 16 / 9);
    expect([b.x, b.y, b.w, b.h]).toEqual([0, 0, 1600, 900]);
  });
});
