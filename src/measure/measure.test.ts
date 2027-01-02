import { describe, expect, it } from 'vitest';
import { type Vec2, v2 } from '../geometry/vec';
import { dimText, fmtLenU, lengthText, parseLength } from '../site/units';
import { anchorsFor, lineIndex, resolvePoint, type NamedLine } from './anchor';
import { angleOf, autoOffset, cleanMeasures, labelAt, measureGeo, measureHit, type Measure } from './model';
import { measureSnap } from './snap';

const M = (kind: Measure['kind'], pts: [number, number][], x: Partial<Measure> = {}): Measure => ({ id: 'm', levelId: 'l', kind, pts: pts.map(([a, b]) => v2(a, b)), ...x });

describe('units', () => {
  it('reads metres, centimetres and a unit written after the number, exactly', () => {
    expect(parseLength('2.5', 'm')).toBe(2500);
    expect(parseLength('250', 'cm')).toBe(2500);
    expect(parseLength('12.345', 'm')).toBe(12345);
    expect(parseLength('0.1', 'cm')).toBe(1);
    for (const t of ['250 ס״מ', '250 סמ', "250 ס'מ", '250cm', '2.5 מ׳', '2.5m', '2,5 מטר', '2500 מ״מ', '2 מ׳ 50 ס״מ', '2m 50cm']) for (const u of ['m', 'cm'] as const) expect(parseLength(t, u), `${t} in ${u}`).toBe(2500);
    expect(parseLength('-1.2 מ׳', 'cm')).toBe(-1200);
    expect(parseLength('', 'm')).toBeNull();
    for (const t of ['abc', '2..5', '2 3', '1.2 ק״מ', '-', '.']) expect(parseLength(t, 'm'), t).toBe('invalid');
  });
  it('writes lengths back in the same unit', () => {
    for (const mm of [1, 12.5, 100, 2345, 12345.6]) for (const u of ['m', 'cm'] as const) expect(parseLength(lengthText(mm, u), u)).toBeCloseTo(mm, 6);
    expect([dimText(3450), dimText(3450, 'cm'), dimText(125, 'cm'), fmtLenU(3450, 'cm'), fmtLenU(3450)]).toEqual(['3.45', '345', '12.5', '345 ס״מ', '3.45 מ׳']);
  });
});

describe('what a measurement shows', () => {
  const m = { units: 'm' as const }, cm = { units: 'cm' as const };
  it('distance, with its parts when it is slanted', () => {
    const g = measureGeo(M('dist', [[0, 0], [3000, 4000]], { name: 'אלכסון' }), m)!;
    expect(g.main).toBe('5 מ׳');
    expect(g.dims[0].text).toBe('אלכסון 5');
    expect(g.values.map((x) => x.text)).toEqual(['5 מ׳', '3 מ׳', '4 מ׳', '53.1°']);
    expect(measureGeo(M('dist', [[0, 0], [0, 2100]]), { units: 'cm', vertical: true })!.values).toEqual([{ label: 'גובה', text: '210 ס״מ' }]);
  });
  it('chain, rectangle and area with perimeter', () => {
    expect(measureGeo(M('path', [[0, 0], [1000, 0], [1000, 2500]]), cm)!.dims.map((x) => x.text)).toEqual(['100', '250']);
    expect(measureGeo(M('path', [[0, 0], [1000, 0], [1000, 2500]]), cm)!.main).toBe('350 ס״מ');
    const r = measureGeo(M('rect', [[4000, 3000], [0, 0]]), m)!;
    expect(r.values.map((x) => x.text)).toEqual(['4 מ׳', '3 מ׳', '12 מ״ר', '14 מ׳', '5 מ׳']);
    const a = measureGeo(M('area', [[0, 0], [4000, 0], [4000, 1000], [1000, 1000], [1000, 3000], [0, 3000]]), m)!;
    expect(a.label!.lines).toEqual(['6 מ״ר', 'היקף 14 מ׳']);
    // The label is inside the L, not in its empty corner.
    expect(a.label!.p.x < 1000 || a.label!.p.y < 1000).toBe(true);
  });
  it('angles, inner and outer', () => {
    const pts: [number, number][] = [[0, 0], [1000, 0], [0, 1000]];
    expect(angleOf(M('angle', pts).pts)).toBeCloseTo(90, 9);
    const i = measureGeo(M('angle', pts), m)!, o = measureGeo(M('angle', pts, { outer: true }), m)!;
    expect([i.main, o.main]).toEqual(['90°', '270°']);
    expect(i.arc!.a1 - i.arc!.a0).toBeCloseTo(Math.PI / 2, 9);
    expect(o.arc!.a1 - o.arc!.a0).toBeCloseTo((3 * Math.PI) / 2, 9);
    // The order of the sides does not matter.
    expect(measureGeo(M('angle', [[0, 0], [0, 1000], [1000, 0]]), m)!.arc!.a0).toBeCloseTo(i.arc!.a0, 9);
  });
  it('the words of an item stand in it when it is large, and beside it, away from its lines, when it is small', () => {
    const box = [v2(0, 0), v2(12000, 0), v2(12000, 200), v2(0, 200)], look = () => ({ outline: box, sides: [{ a: box[0], b: box[1], label: 'אורך' }], title: 'קיר', facts: [{ label: 'רוחב', text: '0.2 מ׳' }, { label: 'גובה', text: '1.2 מ׳' }] });
    const g = measureGeo(M('item', [], { ref: 'a', off: 600 }), { ...m, look })!;
    // Its dimension line is below it, so the words are above: higher the smaller the scale.
    expect(g.dims[0].off).toBe(-600);
    const at50 = labelAt(g, 50), at200 = labelAt(g, 200);
    expect([at50.x, at200.x]).toEqual([g.label!.p.x, g.label!.p.x]);
    expect(at50.y).toBeGreaterThan(200 + 50 * 3);
    expect(at200.y).toBeGreaterThan(200 + 200 * 3);
    expect(labelAt(g, 5)).toEqual({ x: g.label!.p.x, y: expect.any(Number) });
    const big = measureGeo(M('item', [], { ref: 'a' }), { ...m, look: () => ({ ...look(), outline: [v2(0, 0), v2(12000, 0), v2(12000, 9000), v2(0, 9000)] }) })!;
    expect(labelAt(big, 100)).toEqual(big.label!.p);
    // One that was dragged stays where it was put, and a click on the words picks the measurement.
    expect(labelAt(measureGeo(M('item', [[5000, -900]], { ref: 'a' }), { ...m, look })!, 200)).toEqual(v2(5000, -900));
    expect(measureHit(g, labelAt(g, 100), 360)).toBe(0);
    expect(cleanMeasures([M('item', [], { ref: 'a' })], () => true)?.length).toBe(1);
  });
  it('is picked by its line and its text, not by the area inside', () => {
    const g = measureGeo(M('area', [[0, 0], [4000, 0], [4000, 4000], [0, 4000]]), m)!;
    expect(measureHit(g, v2(2000, 5), 100)).toBeCloseTo(5, 6);
    expect(measureHit(g, v2(2000, 2050), 100)).toBe(0);
    expect(measureHit(g, v2(1000, 1000), 100)).toBeGreaterThan(900);
  });
});

describe('snapping', () => {
  const g = { corners: [v2(0, 0), v2(4000, 0)], edges: [[v2(0, 0), v2(4000, 0)], [v2(1000, 3000), v2(5000, 3000)]] as [ReturnType<typeof v2>, ReturnType<typeof v2>][] };
  it('prefers corners, then the foot of a perpendicular, middles and edges', () => {
    expect(measureSnap(g, v2(40, 30), 100)).toEqual({ p: v2(0, 0), at: 'corner' });
    expect(measureSnap(g, v2(2030, 40), 100).at).toBe('mid');
    expect(measureSnap(g, v2(900, 40), 100)).toEqual({ p: v2(900, 0), at: 'edge' });
    // On something small the corner is always near: the straight line that the pointer is on comes first.
    const small = { corners: [v2(0, 0), v2(0, 120)], edges: [[v2(0, 0), v2(0, 120)]] as [Vec2, Vec2][] };
    expect(measureSnap(small, v2(3, 48), 100, { from: v2(-900, 50) })).toEqual({ p: v2(0, 50), at: 'perp' });
    expect(measureSnap(small, v2(3, 62), 100)).toEqual({ p: v2(0, 60), at: 'mid' });
    expect(measureSnap(small, v2(3, 12), 100, { from: v2(-900, 50) })).toEqual({ p: v2(0, 0), at: 'corner' });
    expect(measureSnap(g, v2(2530, 2960), 100, { from: v2(2500, 0) })).toEqual({ p: v2(2500, 3000), at: 'perp' });
    expect(measureSnap(g, v2(2540, 1500), 100, { from: v2(2500, 0), grid: 100 })).toEqual({ p: v2(2500, 1500), at: 'axis' });
    expect(measureSnap(g, v2(1230, 1260), 50, { grid: 100 })).toEqual({ p: v2(1200, 1300), at: 'grid' });
  });
  it('does not snap to what is hidden', () => {
    expect(measureSnap({ ...g, hiddenCorner: (i) => i === 0, hiddenEdge: () => true }, v2(40, 30), 100).at).toBeNull();
  });
  it('puts a new dimension line on the free side of a wall', () => {
    const inside = (p: { y: number }) => p.y < 0;
    expect(autoOffset(v2(0, 0), v2(3000, 0), g.edges, inside)).toBe(450);
    expect(autoOffset(v2(3000, 0), v2(0, 0), g.edges, inside)).toBe(-450);
    expect(autoOffset(v2(2000, 0), v2(2000, 3000), g.edges, inside)).toBe(0);
  });
});

describe('staying attached', () => {
  const at = (y: number): NamedLine[] => [{ id: 'w', k: 'L', a: v2(0, y), b: v2(4000, y) }, { id: 'v', k: 'R', a: v2(4000, -100), b: v2(4000, 3000) }, { id: 's', k: '0', a: v2(0, y), b: v2(4000, y) }];
  it('a corner follows both edges, a point on an edge only moves with it', () => {
    const c = anchorsFor(v2(4000, 0), at(0)), e = anchorsFor(v2(1500, 0), at(0));
    expect(c).toEqual([['w', 'L'], ['v', 'R']]);
    expect(e).toEqual([['w', 'L']]);
    expect(resolvePoint(v2(4000, 0), c, lineIndex(at(250)))).toEqual(v2(4000, 250));
    expect(resolvePoint(v2(1500, 0), e, lineIndex(at(250)))).toEqual(v2(1500, 250));
    // The element is gone: the point stays.
    expect(resolvePoint(v2(1500, 0), e, lineIndex([]))).toEqual(v2(1500, 0));
    expect(anchorsFor(v2(1500, 700), at(0))).toEqual([]);
  });
});

describe('stored measurements', () => {
  it('keeps valid ones and drops the rest', () => {
    const ok = cleanMeasures([
      M('dist', [[0, 0], [1, 1]], { on: [[['w', 'L']], null], off: 300 }), M('dist', [[0, 0]]), M('room', [[0, 0]]), M('room', [[0, 0]], { ref: 'r' }), { id: 1 }, null,
      { ...M('area', [[0, 0], [1, 0], [1, 1]]), on: 'x', color: 'red', hidden: 1, off: NaN }, M('dist', [[0, 0], [1, 1]], { levelId: 'gone' }),
    ], (m) => m.levelId === 'l')!;
    expect(ok.map((m) => m.kind)).toEqual(['dist', 'room', 'area']);
    expect(ok[0].on).toEqual([[['w', 'L']], null]);
    expect(Object.keys(ok[2]).sort()).toEqual(['id', 'kind', 'levelId', 'pts']);
    expect(cleanMeasures('x', () => true)).toBeUndefined();
  });
});
