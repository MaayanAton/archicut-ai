// Measures the average colour of every finish of the catalogue as it is really painted, and writes how far it is from
// the quick estimate (src/materials/averages.ts), which the light of rooms uses. Run it after changing finishes:
//   npx vite --port 5199 &
//   LAB=http://localhost:5199 node scripts/library/averages.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  await p.goto(`${process.env.LAB || 'http://localhost:5199'}/lab2.html`);
  const list = await p.evaluate(async () => {
    const at = (n) => import(/* @vite-ignore */ `/src/${n}.ts`);
    const [{ Painter, sheetFiles }, { recipeOf, sizeOf, tintOf }, { resolveFinish }, { estimate }, { CATALOG }, { libraryFile }, { LIN }] = await Promise.all(['surface/paint', 'surface/recipes', 'materials/finish', 'materials/average', 'materials/catalog', 'library/file', 'surface/compose'].map(at));
    const painter = new Painter(), jobs = [], out = {};
    for (const m of CATALOG) { const r = resolveFinish({ material: m.id }), q = recipeOf(r); if (q) jobs.push({ m, r, q }); }
    // (Finishes from the same sheets one after the other: only a few sheets are kept.)
    jobs.sort((a, c) => sheetFiles(a.q).join().localeCompare(sheetFiles(c.q).join()));
    for (const { m, r, q } of jobs) {
      for (const f of sheetFiles(q)) if (!painter.files.has(f)) painter.files.set(f, await libraryFile(f));
      const [w, h] = sizeOf(q, 0.5, 2 ** 15), l = (await painter.paint({ id: 0, recipe: q, spec: r.spec, w, h, packed: false })).levels[0], s = [0, 0, 0];
      for (let i = 0; i < l.w * l.h; i++) for (let k = 0; k < 3; k++) s[k] += LIN[l.col[i * 4 + k]];
      const t = q.tint ? tintOf(q.tint) : [1, 1, 1], real = s.map((v, k) => (v / (l.w * l.h)) * t[k]), quick = estimate(r);
      // Darker than the estimate: by which share; lighter: how far on the way to white.
      const d = real.map((v, k) => (v < quick[k] ? v / quick[k] - 1 : (v - quick[k]) / (1 - quick[k])));
      if (Math.max(...real.map((v, k) => Math.abs(v - quick[k]) / Math.max(0.05, v)) ) > 0.03) out[m.id] = d.map((v) => Math.round(v * 100) / 100);
    }
    return out;
  });
  await b.close();
  const rows = Object.entries(list).sort(([a], [c]) => (a < c ? -1 : 1)).map(([id, d]) => `  '${id}': [${d.join(', ')}],`);
  fs.writeFileSync(path.join(__dirname, '../../src/materials/averages.ts'), `// Made by scripts/library/averages.cjs. How far the real average colour of a finish is from the quick estimate (average.ts),
// for red, green and blue: below 0 darker by this share, above 0 this far on the way to white.
export const AVERAGES: Record<string, [number, number, number]> = {
${rows.join('\n')}
};
`);
  console.log(rows.length, 'finishes');
})().catch((e) => { console.error(e); process.exit(1); });
