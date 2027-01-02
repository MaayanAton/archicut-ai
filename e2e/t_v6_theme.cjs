// Version 6.0 dark mode: the switch, keeping the choice, readable contrast, and drawings that stay on white paper.
const { check, start, openProject, done, BASE } = require('./lib.cjs');

const lum = (rgb) => { const [r, g, b] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

(async () => {
  const { browser, page, errors } = await start();
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const bodyBg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check(await theme() === 'light', 'the app opens in the light look by default (as in 5.0)');
  check(await bodyBg() === 'rgb(244, 243, 239)', `the light look keeps the 5.0 colours (${await bodyBg()})`);

  await page.getByTestId('theme-toggle').click();
  check(await theme() === 'dark', 'the moon button switches to the dark look');
  const c = await page.evaluate(() => {
    const v = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    const probe = (col) => { const d = document.createElement('div'); d.style.color = col; document.body.appendChild(d); const r = getComputedStyle(d).color; d.remove(); return r; };
    return { bg: probe(v('--bg')), surface: probe(v('--surface')), ink: probe(v('--ink')), ink2: probe(v('--ink-2')), ink3: probe(v('--ink-3')), accent: probe(v('--accent')), danger: probe(v('--danger')), warn: probe(v('--warn')), warnBg: probe(v('--warn-bg')) };
  });
  const pairs = [['ink', 'bg', 7], ['ink2', 'surface', 4.5], ['ink3', 'surface', 4.5], ['accent', 'surface', 4.5], ['danger', 'surface', 4.5], ['warn', 'warnBg', 4.5]];
  for (const [f, b, min] of pairs) { const r = contrast(c[f], c[b]); check(r >= min, `dark contrast ${f} on ${b}: ${r.toFixed(1)}:1 (at least ${min}:1)`); }

  await page.reload();
  await page.waitForTimeout(500);
  check(await theme() === 'dark', 'the choice is kept after reloading');

  await openProject(page, 'מול הים');
  await page.waitForTimeout(800);
  const paper = await page.evaluate(() => getComputedStyle(document.querySelector('.canvas-wrap')).backgroundColor);
  check(lum(paper) > 0.8, `the drawing board stays paper in the dark look (${paper})`);
  check(await page.getByTestId('theme-toggle').count() === 1, 'the switch is also in the project bar');
  await page.getByRole('tab', { name: /גיליונות/ }).first().click();
  await page.waitForTimeout(1200);
  const sheetBg = await page.evaluate(() => { const r = document.querySelector('[data-testid="bsheet-preview"] svg > rect'); return r ? r.getAttribute('fill') : null; });
  check(sheetBg === '#fff', `the submission sheet stays white (${sheetBg})`);

  await page.getByTestId('theme-toggle').click();
  check(await theme() === 'light', 'the sun button switches back to the light look');
  await page.goto(BASE);
  await page.waitForTimeout(500);
  check(await theme() === 'light' && await bodyBg() === 'rgb(244, 243, 239)', 'back to the light look after reloading');

  done(errors);
  await browser.close();
})();
