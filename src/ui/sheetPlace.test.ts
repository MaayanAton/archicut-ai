import { describe, expect, it } from 'vitest';
import { keepMiddle } from './sheetPlace';

const area = { x: 20, y: 10, w: 560, h: 400 };
describe('6.1 a drawing on a sheet that grows or shrinks', () => {
  it('keeps its middle', () => { expect(keepMiddle({ x: 200, y: 150 }, { w: 100, h: 80 }, { w: 140, h: 100 }, area)).toEqual({ x: 180, y: 140 }); expect(keepMiddle({ x: 180, y: 140 }, { w: 140, h: 100 }, { w: 100, h: 80 }, area)).toEqual({ x: 200, y: 150 }); });
  it('stays in the frame when it fits', () => { expect(keepMiddle({ x: 470, y: 15 }, { w: 100, h: 80 }, { w: 200, h: 200 }, area)).toEqual({ x: 380, y: 10 }); });
  it('lies in the middle of the sheet when it is larger', () => { expect(keepMiddle({ x: 20, y: 10 }, { w: 100, h: 80 }, { w: 700, h: 200 }, area)).toEqual({ x: -50, y: 10 }); });
});
