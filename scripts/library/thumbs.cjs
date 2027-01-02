// Photographs every design of the library in a white studio (the light simulation of the app itself, see `thumb` in
// src/render6/lab2.ts) and writes the pictures of the library's cards: public/library/thumbs/<id>.webp.
// Needs the development server: npx vite --port 5199, then: node scripts/library/thumbs.cjs [ids…]
// (NEW=1: only those that have no picture yet; `stairs`: the ready-made looks of stairs, stair-<look>.webp).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const root = path.join(__dirname, '../..'), out = path.join(root, 'public/library/thumbs');
  fs.mkdirSync(out, { recursive: true });
  const skip = process.env.NEW ? new Set(fs.readdirSync(out).map((f) => f.replace('.webp', ''))) : new Set();
  const all = JSON.parse(fs.readFileSync(path.join(root, 'src/library/designs.json'), 'utf8')).map((d) => d.id).filter((id) => !skip.has(id)), looks = [...fs.readFileSync(path.join(root, 'src/building/stairTools.ts'), 'utf8').matchAll(/\{ id: '(\w+)', label: '[^']+', look:/g)].map((m) => `stair-${m[1]}`);
  const ids = process.argv[2] === 'stairs' ? looks : process.argv.slice(2).length ? process.argv.slice(2) : all;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  let p = null, bytes = 0;
  for (const [i, id] of ids.entries()) {
    if (i % 25 === 0) { // a fresh page now and then, so that memory does not pile up
      await p?.close();
      p = await b.newPage({ viewport: { width: 600, height: 500 } });
      p.on('pageerror', (e) => console.log('pageerror', id, e.message.slice(0, 300)));
      await p.goto(`${process.env.LAB || 'http://localhost:5199'}/lab2.html`);
      await p.waitForFunction(() => window.lab, null, { timeout: 60000 });
    }
    const url = await p.evaluate(async (d) => {
      const big = new Image(); big.src = await (d.startsWith('stair-') ? window.lab.stairThumb(d.slice(6)) : window.lab.thumb(d)); await big.decode();
      const c = document.createElement('canvas'); c.width = 200; c.height = 170;
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, 200, 170);
      return c.toDataURL('image/webp', 0.8);
    }, id);
    const buf = Buffer.from(url.split(',')[1], 'base64');
    fs.writeFileSync(path.join(out, `${id}.webp`), buf); bytes += buf.length;
    if (i % 20 === 19 || i === ids.length - 1) console.log(`${i + 1}/${ids.length}`, Math.round(bytes / 1024), 'KB');
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
