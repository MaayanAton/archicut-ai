// 6.1: the photo tab of the studio with a site: its angles, one of them at night, a saved one after the page is opened
// again, and that quick and professional pictures show what is in the frame.
const { check, start, openProject, done } = require('./lib.cjs');
const { atLevel, to3d, calm, lit, look, diff, mean, again } = require('./view_lib.cjs');
const { press, openPhoto, pictures, names, choose, framed, points, alike, shift, height } = require('./photo_lib.cjs');
const NAME = 'הדגמה: פארק ציבורי לדוגמה';

(async () => {
  const { browser, page, errors } = await start({ width: 1536, height: 760 });
  page.setDefaultTimeout(30000);
  await atLevel(page);
  await openProject(page, NAME);
  await to3d(page); await lit(page);
  const before = await look(page);
  await openPhoto(page);
  const ms = await pictures(page), list = await names(page);
  check(ms >= 0 && list.length >= 4, `angles of the park with their pictures after ${ms} ms: ${list.join(', ')}`);
  const ground = list.find((n) => !/מלמעלה/.test(n));
  const small = await points(page, `.photo-panel .shot[title="${ground}"] img`);
  await choose(page, ground);
  const day = await framed(page), h = await height(page);
  check(alike(day, small.px) > 0.85 && h > 1.3 && h < 2, `"${ground}": as in its small picture (${alike(day, small.px).toFixed(3)}), ${h} m over the ground`);
  await page.screenshot({ path: 'shots/photo-park.png' });
  // What a quick picture shows.
  await press(page, 'מהיר, כמו בתצוגה'); await press(page, 'מיידי');
  await page.getByRole('button', { name: 'יצירת תמונה' }).click();
  await page.waitForSelector('[data-testid=studio-result] img', { timeout: 120000 });
  const quick = await points(page, '[data-testid=studio-result] img');
  check(quick.w === 1920 && alike(day, quick.px) > 0.9, `quick: the same picture as in the frame (${alike(day, quick.px).toFixed(3)})`);
  await calm(page);
  // At night.
  await page.locator('.viz-hud').getByRole('button', { name: 'לילה' }).click(); await page.waitForTimeout(700); await lit(page);
  const night = await framed(page);
  check(mean(night) < mean(day) * 0.6 && mean(night) > 6, `at night it is dark, but not black: ${mean(day).toFixed(0)} → ${mean(night).toFixed(0)}`);
  await page.screenshot({ path: 'shots/photo-park-night.png' });
  await page.getByTestId('shot-save').click(); await page.waitForTimeout(300); await calm(page);
  const saved = await framed(page);
  // By day again, somewhere else, and back to the saved angle: its night comes with it.
  await page.locator('.viz-hud').getByRole('button', { name: 'צהריים', exact: true }).click(); await page.waitForTimeout(500);
  await page.getByRole('radio', { name: 'זוויות מומלצות' }).click();
  await choose(page, list[0]);
  check(mean(await framed(page)) > mean(night) * 1.4, 'by day again');
  await page.getByLabel('סגירת הסטודיו').click(); await page.waitForTimeout(500); await lit(page);
  // (At noon now: the shadows are other ones, the camera is not.)
  const home = shift(before, await look(page), 48, 27);
  check(home[0] === 0 && home[1] === 0 && home[2] > 0.6, `the closed studio gives the former view back (${home[2].toFixed(3)} at ${home[0]}, ${home[1]})`);
  await again(page);
  await openProject(page, NAME); await to3d(page); await lit(page); await openPhoto(page);
  await page.getByRole('radio', { name: 'השמורות (1)' }).click();
  await choose(page, ground);
  const back = await framed(page), fine = await framed(page, 96, 54);
  check(diff(back, saved) < 4, `the saved angle is the same picture after the page was opened again: ${diff(back, saved).toFixed(1)}`);
  // The professional render sees the same.
  await press(page, 'רינדור מקצועי'); await press(page, 'נמוכה');
  await page.getByLabel('גודל הרינדור').selectOption('1280');
  await page.getByTestId('pro-start').click();
  await page.waitForFunction(() => ['render', 'clean', 'done'].includes(document.querySelector('.pro-window')?.dataset.phase ?? ''), null, { timeout: 180000 });
  await page.waitForTimeout(1000);
  const off = shift(fine, (await points(page, '.pro-canvas canvas', 96, 54)).px, 96, 54);
  check(off[0] === 0 && off[1] === 0 && off[2] > 0.5, `the professional render has the same camera: every edge is where it was (${off[2].toFixed(3)} at ${off[0]}, ${off[1]})`);
  await page.screenshot({ path: 'shots/photo-park-pro.png' });
  await page.getByRole('button', { name: 'סגירת הרינדור' }).click(); await page.waitForTimeout(300);
  const ask = page.getByRole('button', { name: 'ביטול הרינדור' });
  if (await ask.count()) await ask.click();

  done(errors);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
