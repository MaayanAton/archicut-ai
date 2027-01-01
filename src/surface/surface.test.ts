// The surfaces that are composed for the materials: every material of the catalogue has one (or needs none), pieces keep
// the sizes and places they always had, colours stay the chosen ones, and pictures join themselves on every side.
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../materials/catalog';
import { resolveFinish, richFinish } from '../materials/finish';
import { repeatMM } from '../materials/texture';
import { sampleOf, spanOf, tileOf } from './card';
import { compose, grown, LIN, enc, newSheet, type Picture, type Sheet } from './compose';
import { recipeKey, recipeOf, sizeOf, tintOf } from './recipes';
import { SHEETS, type SheetId } from './sheets';

/** Stands in for a photographed sheet: soft speckles with the average colour and the contrast of the real one. */
const made = new Map<SheetId, Sheet>();
function sheet(id: SheetId): Sheet {
  let s = made.get(id);
  if (s) return s;
  const I = SHEETS[id], w = 64, h = 64, col = new Uint8Array(w * h * 4), hgt = new Uint8Array(w * h * 4), m = 0.2126 * I.mean[0] + 0.7152 * I.mean[1] + 0.0722 * I.mean[2];
  let seed = 11, sum = 0;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, l = Array.from({ length: w * h }, () => { const v = I.lo + (I.hi - I.lo) * (rnd() + rnd()) * 0.5; sum += v; return v; });
  l.forEach((v, i) => { const k = (v * w * h) / sum; for (let c = 0; c < 3; c++) col[i * 4 + c] = enc(I.mean[c] * k); col[i * 4 + 3] = 255; hgt[i * 4] = 128 + ((v / m - 1) * 40); });
  s = newSheet(id, { w, h, data: col }, I.top ? { w, h, data: hgt } : null);
  made.set(id, s);
  return s;
}
const all = CATALOG.map((m) => { const r = resolveFinish(richFinish(m.id)); return { m, r, recipe: recipeOf(r) }; });
const paint = (id: string, px = 40000): Picture => { const { recipe } = all.find((x) => x.m.id === id)!, [w, h] = sizeOf(recipe!, 1, px); return compose(recipe!, w, h, sheet); };
const mean = (p: Picture) => { const t = [0, 0, 0]; for (let i = 0; i < p.col.length; i += 4) for (let c = 0; c < 3; c++) t[c] += LIN[p.col[i + c]]; return t.map((v) => v / (p.w * p.h)); };

describe('6.1 surfaces of materials', () => {
  it('has a surface for every material that has one in reality', () => {
    const none = all.filter((x) => !x.recipe).map((x) => x.m);
    expect(all.length).toBeGreaterThan(230);
    // Lacquer, glazed china, glass, water and polished metal are smooth: they need no picture.
    for (const m of none) expect(['plain', 'metal', 'glass', 'glass-deco', 'water'], m.id).toContain(m.pattern);
    expect(none.length).toBeLessThan(20);
    for (const { m, recipe: r } of all) if (r) {
      expect(r.w > 0 && r.h > 0 && r.w < 20000 && r.h < 20000, m.id).toBe(true);
      const [w, h] = sizeOf(r, 1, 2 ** 20);
      expect(w % 4 === 0 && h % 4 === 0 && w * h <= 2 ** 20 * 1.05 && Math.max(w, h) <= 2048, `${m.id} ${w}×${h}`).toBe(true);
    }
  });

  it('repeats tiles, boards and bricks where they repeated before', () => {
    for (const { m, r, recipe } of all) {
      if (!recipe || !['tiles', 'planks', 'hex', 'triangles'].includes(recipe.cut.k)) continue;
      const rep = repeatMM(r.spec), nx = recipe.w / rep.w, ny = recipe.h / rep.h;
      expect(Math.abs(nx - Math.round(nx)) < 1e-6 && Math.abs(ny - Math.round(ny)) < 1e-6 && nx > 0.5 && ny > 0.5, `${m.id}: ${nx} × ${ny}`).toBe(true);
    }
  });

  it('keeps the chosen colour on average', () => {
    let n = 0;
    for (const { m, r, recipe } of all) {
      // Surfaces of one colour; the others mix two.
      if (!recipe?.a.sheet || !['tint'].includes(recipe.a.dye) || recipe.a.from || recipe.gap?.look || r.spec.color2.toLowerCase() !== r.spec.color.toLowerCase()) continue;
      const [w, h] = sizeOf(recipe, 1, 12000), t = recipe.tint ? tintOf(recipe.tint) : [1, 1, 1], got = mean(compose({ ...recipe, gap: null, edge: { ...recipe.edge, dark: 0 } }, w, h, sheet)).map((v, i) => v * t[i]), hex = parseInt(r.spec.color.slice(1), 16);
      [hex >> 16, (hex >> 8) & 255, hex & 255].forEach((v, i) => expect(Math.abs(got[i] - LIN[v]), `${m.id} ${got.map((g) => enc(g))} for ${r.spec.color}`).toBeLessThan(0.05 + LIN[v] * 0.16));
      n++;
    }
    expect(n).toBeGreaterThan(40);
  });

  it('stands in for a lawn with the green that its picture will have', () => {
    for (const id of ['grass-natural', 'grass-synthetic', 'groundcover']) {
      const { recipe } = all.find((x) => x.m.id === id)!, [w, h] = sizeOf(recipe!, 1, 12000), got = mean(compose(recipe!, w, h, sheet)), say = grown(recipe!.a);
      expect(recipe!.a.from, id).toBeTruthy();
      say.forEach((v, i) => expect(Math.abs(got[i] - v), `${id} ${got} for ${say}`).toBeLessThan(0.02 + v * 0.15));
    }
  });

  it('comes out the same every time, and joins itself on every side', () => {
    for (const id of ['parquet-oak', 'brick', 'marble', 'concrete', 'fabric', 'paint']) {
      if (!all.find((x) => x.m.id === id)?.recipe) continue;
      const a = paint(id), b = paint(id), { w, h } = a;
      expect(b.col).toEqual(a.col); expect(b.slope).toEqual(a.slope);
      const jump = (i: number, j: number) => { let s = 0; for (let c = 0; c < 3; c++) s += Math.abs(a.col[i * 4 + c] - a.col[j * 4 + c]); return s; };
      let inX = 0, atX = 0, inY = 0, atY = 0;
      for (let y = 0; y < h; y++) { atX += jump(y * w, y * w + w - 1) / h; for (let x = 1; x < w; x += 7) inX += jump(y * w + x, y * w + x - 1) / (h * Math.ceil((w - 1) / 7)); }
      for (let x = 0; x < w; x++) { atY += jump(x, (h - 1) * w + x) / w; for (let y = 1; y < h; y += 7) inY += jump(y * w + x, (y - 1) * w + x) / (w * Math.ceil((h - 1) / 7)); }
      // A joint may lie on the edge of the picture: then the step there is that of a joint.
      expect(atX, `${id} left and right`).toBeLessThan(inX * 4 + 60);
      expect(atY, `${id} top and bottom`).toBeLessThan(inY * 4 + 60);
    }
  });

  it('lays a drawn pattern (wallpaper) over the paper with its own colours', () => {
    const { recipe } = all.find((x) => x.recipe?.a.dye === 'print')!, w = 64, h = 64, print = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) print.set(i % w < 32 ? [200, 40, 40, 255] : [240, 240, 230, 255], i * 4);
    const p = compose(recipe!, w, h, sheet, { w, h, data: print }), at = (x: number) => [...p.col.slice((32 * w + x) * 4, (32 * w + x) * 4 + 3)];
    expect(at(10)[0]).toBeGreaterThan(at(10)[1] * 2.5);
    expect(Math.min(...at(50))).toBeGreaterThan(200);
  });

  it('shares one picture between the colours of a plain material', () => {
    const key = (id: string, color: string) => recipeKey(recipeOf(resolveFinish(richFinish(id, color)))!);
    expect(key('fabric', '#224466')).toBe(key('fabric', '#ddeeff'));
    expect(key('paint', '#ff0000')).toBe(key('paint', '#ffffff'));
    expect(key('parquet', '#224466')).not.toBe(key('parquet', '#c89a64'));
  });

  it('shows in its sample a size at which the material is recognised', () => {
    const span = (id: string) => { const x = all.find((q) => q.m.id === id)!; return spanOf(x.r, x.recipe!); };
    expect(span('fabric')).toBeLessThan(120);
    expect(span('brick')).toBeGreaterThan(250); expect(span('brick')).toBeLessThan(600);
    expect(span('parquet')).toBeGreaterThan(500);
    for (const { m } of all) {
      const s = sampleOf(richFinish(m.id));
      if (m.cat === 'glass' || m.cat === 'water') { expect(s, m.id).toBeNull(); continue; }
      if (s) expect(s.card.mw > 10 && s.card.mw < 4000, `${m.id} ${s.card.mw}`).toBe(true);
    }
    const t = tileOf(richFinish('brick'), 0.2)!;
    expect(t.card.mw).toBe(t.recipe.w); expect(t.card.shine).toBe(0);
  });
});
