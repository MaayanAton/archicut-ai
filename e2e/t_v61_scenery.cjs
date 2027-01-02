// Version 6.1: what lies far around a project, in a real browser: landscapes with real houses by day and at night.
const { check, start, openProject, done } = require('./lib.cjs');
const { atLevel, to3d, state, calm, look, diff } = require('./view_lib.cjs');
const OUT = process.env.SHOTS || '';

(async () => {
  const { browser, page, errors } = await start({ width: 1366, height: 768 });
  page.setDefaultTimeout(15000);
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/scenery-${n}.png`, timeout: 60000 }); };
  await atLevel(page);
  await openProject(page, 'הדגמה: בית פרטי דו־קומתי');
  await to3d(page);
  await calm(page);
  await page.getByRole('button', { name: /סביבה ותאורה/ }).first().click();
  const land = page.getByRole('combobox', { name: 'נוף' }).first(), hour = page.getByRole('slider', { name: 'שעה ביום' }).first();
  await page.getByRole('radio', { name: 'דרום', exact: true }).first().click();
  const seen = {};
  for (const id of ['open', 'neighborhood', 'urban', 'med', 'rural']) { await land.selectOption(id); await page.waitForTimeout(700); await calm(page); seen[id] = await look(page); }
  const names = Object.keys(seen), least = Math.min(...names.flatMap((a, i) => names.slice(i + 1).map((b) => diff(seen[a], seen[b]))));
  check(least > 1, `five landscapes, five pictures (the closest two differ by ${least.toFixed(1)})`);
  await land.selectOption('neighborhood');
  await page.waitForTimeout(700); await calm(page);
  await shot('suburb');
  check(Number((await state(page)).calls) < 260, `a whole suburb of houses takes few drawing calls (${(await state(page)).calls})`);
  /** Bright warm points above the middle of the picture: windows of far houses. */
  const windows = () => page.locator('canvas[data-state]').first().evaluate((c) => {
    const o = document.createElement('canvas'); o.width = 480; o.height = 270;
    const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, 480, 270);
    const d = g.getImageData(0, 0, 480, 150).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 90 && d[i] > d[i + 2] * 1.35) n++;
    return n;
  });
  await hour.fill('22');
  await page.waitForTimeout(900); await calm(page);
  const town = await windows();
  await shot('suburb-night');
  await land.selectOption('open');
  await page.waitForTimeout(900); await calm(page);
  const field = await windows();
  check(town > field + 15, `at night the windows of the suburb are lit (${town} bright points, ${field} in the open field)`);
  await done(errors);
  await browser.close();
})().catch((e) => { console.error(String(e).slice(0, 900)); process.exit(1); });
