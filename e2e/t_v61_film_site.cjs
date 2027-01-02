// Version 6.1: the film of a site in a real browser: from the air, to its gate and through it on foot; an upright film for
// a phone, ended early; and what a saved view adds.
const fs = require('fs');
const { check, start, openProject, done } = require('./lib.cjs');
const { atLevel, to3d, calm, diff, again } = require('./view_lib.cjs');
const { press, openFilm, bar, length, stops, toStop, frame, filmed, record, keep, probe } = require('./film_lib.cjs');
const OUT = process.env.SHOTS || '', NAME = 'פארק ציבורי לדוגמה';

(async () => {
  const { browser, page, errors } = await start({ width: 1100, height: 640 });
  page.setDefaultTimeout(20000);
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/film_site-${n}.png`, timeout: 60000 }); };
  await atLevel(page);
  await openProject(page, NAME);
  await to3d(page);
  await calm(page);

  // ---- a view of one's own first
  await page.getByRole('radio', { name: 'מדרום' }).click();
  await calm(page);
  await page.getByRole('button', { name: /מצלמות/ }).first().click();
  for (const n of [1, 2]) {
    await page.locator('.cams-panel').getByRole('button', { name: /שמירת/ }).first().click();
    await page.waitForTimeout(200);
    if (n === 1) { await page.getByRole('radio', { name: 'איזומטרי' }).click(); await calm(page); if (!(await page.locator('.cams-panel').count())) await page.getByRole('button', { name: /מצלמות/ }).first().click(); }
  }

  await openFilm(page);
  const list = await stops(page), short = await length(page);
  check(list.length >= 3 && list[0].name === 'מבט מלמעלה' && short > 12 && short < 80, `a film of the site is ready: ${list.map((s) => s.name).join(', ')} (${short.toFixed(0)} s)`);
  await calm(page);
  const air = await frame(page);
  await toStop(page, list.length - 1);
  await calm(page);
  check(diff(air, await frame(page)) > 12, 'from the air and on the ground');
  await shot('ground');
  await press(page, 'סיור מלא');
  await page.waitForFunction((s) => Math.abs(+document.querySelector('[data-testid=film-bar] input').max - s) > 3, short);
  check((await stops(page)).filter((s) => s.way === 'בהליכה').length >= 2, `the whole tour goes on foot (${(await length(page)).toFixed(0)} s)`);

  // ---- through the saved views
  await press(page, 'המבטים שלי');
  await page.waitForTimeout(400);
  const mine = await stops(page);
  check(mine.length === 2 && mine[1].way === 'במעוף', `and a film through the saved views (${mine.map((s) => s.name).join(', ')}; ${(await length(page)).toFixed(0)} s)`);

  // ---- an upright one, ended early
  await press(page, 'נמוכה'); await press(page, '720p');
  await page.locator('.film-panel details summary').last().click();
  await page.getByLabel('צורת הסרטון').selectOption('tall');
  await press(page, '24');
  await calm(page);
  const tall = await page.evaluate(() => document.querySelector('.film-sheet').dataset.frame.split(' ').map(Number));
  check(Math.abs(tall[2] / tall[3] - 9 / 16) < 0.01, 'the frame stands upright');
  await bar(page).fill('0.3');
  await calm(page);
  const want = await frame(page, 27, 48);
  await shot('tall');
  await record(page, { pictures: 12 });
  const got = await filmed(page, 0.3, 27, 48), off = diff(want, got);
  check(off < 14, `the film shows what the frame showed (${off.toFixed(1)} of 255)`);
  await shot('tall-done');
  const file = `${process.cwd()}/out/site.mp4`;
  await keep(page, file);
  const p = probe(file);
  check(fs.statSync(file).size > 10000, 'ended early, it is a film of what was there');
  if (p) check(p.width === 720 && p.height === 1280 && Number(p.nb_read_frames) >= 12 && Number(p.nb_read_frames) < 60, `${p.width}×${p.height}, ${p.nb_read_frames} pictures`);
  await page.getByRole('button', { name: 'סגירת הסרטון' }).click();
  await page.waitForSelector('.film-window', { state: 'detached' });

  // ---- kept
  await again(page);
  await to3d(page);
  await calm(page);
  await openFilm(page);
  check((await stops(page)).length === 2 && await page.getByRole('radio', { name: 'המבטים שלי' }).getAttribute('aria-checked') === 'true', 'after a reload the choice is still there');

  done(errors);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
