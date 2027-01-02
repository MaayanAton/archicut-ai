// 6.1: the pictures of the photo tab: what is in the frame is what is in the file, quick and professional; a page to
// print; and a series of saved angles, one after the other, kept in one ZIP file.
const fs = require('fs');
const { execFileSync } = require('child_process');
const { check, start, openProject, done } = require('./lib.cjs');
const { atLevel, to3d, calm, lit, diff, mean } = require('./view_lib.cjs');
const { press, openPhoto, pictures, names, choose, framed, points, alike, shift } = require('./photo_lib.cjs');

const phase = (page) => page.evaluate(() => document.querySelector('.pro-window')?.dataset.phase ?? '');
const until = (page, want, ms) => page.waitForFunction((w) => w.includes(document.querySelector('.pro-window')?.dataset.phase ?? ''), want, { timeout: ms });

(async () => {
  const { browser, page, errors } = await start({ width: 1536, height: 760 });
  page.setDefaultTimeout(30000);
  await atLevel(page);
  await openProject(page, 'הדגמה 6.0: בית יוקרתי מול הים');
  await to3d(page); await lit(page);
  await openPhoto(page);
  await page.getByRole('radio', { name: 'השמורות (6)' }).click();
  // (While its small pictures are made, the canvas shows those; a picture of the view itself lies over them.)
  check(await pictures(page) >= 0, 'the six saved angles of the demo have small pictures');
  await choose(page, 'מטבח ופינת אוכל');
  const seen = await framed(page);

  // ---------- quick
  await press(page, 'מהיר, כמו בתצוגה'); await press(page, 'מיידי');
  await page.getByRole('button', { name: 'יצירת תמונה' }).click();
  await page.waitForSelector('[data-testid=studio-result] img', { timeout: 120000 });
  const quick = await points(page, '[data-testid=studio-result] img');
  check(quick.w === 1920 && quick.h === 1080 && alike(seen, quick.px) > 0.96, `quick: ${quick.w}×${quick.h}, the same picture as in the frame (${alike(seen, quick.px).toFixed(3)})`);
  check(Math.abs(mean(quick.px) - mean(seen)) < 20, `and as bright: ${mean(seen).toFixed(0)} and ${mean(quick.px).toFixed(0)}`);
  await calm(page);
  check(diff(seen, await framed(page)) < 3, 'the view is as it was');

  // ---------- professional, on a page that is printed upright
  await press(page, 'רינדור מקצועי'); await press(page, 'נמוכה');
  await page.getByLabel('גודל הרינדור').selectOption('a4'); await press(page, 'לאורך'); await page.waitForTimeout(400); await calm(page);
  await lit(page);
  const tall = await framed(page, 76, 108);
  await page.getByTestId('pro-start').click();
  await until(page, ['render', 'clean', 'done'], 180000);
  // (Its first small look is enough for this: the same camera.)
  await page.waitForTimeout(1500);
  const first = await points(page, '.pro-canvas canvas', 76, 108), says = await page.locator('.pro-side').textContent(), off = shift(tall, first.px, 76, 108);
  check(/2480×3508/.test(says) && /300 DPI/.test(says) && Math.abs(first.w / first.h - 2480 / 3508) < 0.01, `professional, A4 upright: 2480×3508 at 300 DPI`);
  check(off[0] === 0 && off[1] === 0 && off[2] > 0.5, `the same camera: every edge is where it was in the frame (${off[2].toFixed(3)} at ${off[0]}, ${off[1]})`);
  await page.screenshot({ path: 'shots/photo-a4.png' });
  // Keys belong to the window: nothing happens to the project behind it.
  await page.keyboard.press('m'); await page.waitForTimeout(150);
  check(await page.locator('.photo-panel').count() === 1, 'keys do nothing to what lies behind the window');
  await page.getByRole('button', { name: 'סגירת הרינדור' }).click();
  await page.waitForTimeout(300);
  const ask = page.getByRole('button', { name: 'ביטול הרינדור' });
  if (await ask.count()) await ask.click();
  await page.waitForTimeout(300);
  check(!(await phase(page)), 'the render is called off');

  // ---------- a series
  await page.getByLabel('גודל הרינדור').selectOption('1280');
  await page.getByTestId('series-pick').click();
  const tiles = page.locator('.shot[role=checkbox]'), list = await names(page);
  check(await tiles.count() === 6 && await page.locator('.shot[aria-checked=true]').count() === 6, 'a series: all saved angles are picked at first');
  for (const i of [0, 1, 2, 5]) await tiles.nth(i).click();
  check(/רינדור 2 תמונות/.test(await page.getByTestId('series-start').textContent()), `two are left: ${list[3]}, ${list[4]}`);
  await page.getByTestId('series-start').click();
  await until(page, ['render'], 120000);
  check(await page.getByTestId('series-name').textContent() === list[3] && /1.*2/.test(await page.locator('.pro-side h2').textContent()), 'the first one is being made, and the window tells which');
  check(await page.getByRole('button', { name: 'המשך עבודה' }).count() === 0, 'the view is needed: the window stays');
  // "Finish now" finishes this picture, and the series goes on.
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'סיום עכשיו' }).click();
  await page.waitForFunction((n) => document.querySelector('[data-testid=series-name]')?.textContent === n, list[4], { timeout: 120000 });
  check(await page.locator('.pro-side .shots img').count() === 1, 'the first picture is kept, the second begins');
  await until(page, ['render'], 120000); await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'סיום עכשיו' }).click();
  await page.waitForSelector('.series-window', { timeout: 120000 });
  await page.waitForTimeout(300);
  const one = await points(page, '[data-testid=series-out]');
  await page.locator('.series-window .shot').nth(1).click(); await page.waitForTimeout(300);
  const two = await points(page, '[data-testid=series-out]');
  check(one.w === 1280 && two.w === 1280 && diff(one.px, two.px) > 10, `both are ready, ${one.w}×${one.h}, and differ`);
  await page.screenshot({ path: 'shots/photo-series.png' });
  // The second was saved without the roof, from above.
  const save = async (what) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByTestId(what).click()]); const f = `out/${what}`; await d.saveAs(f); return { f, name: d.suggestedFilename() }; };
  const zip = await save('series-zip');
  const inside = JSON.parse(execFileSync('python3', ['-I', '-c', 'import zipfile,sys,json\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps([z.testzip(),[[i.filename,z.read(i)[:8].hex()] for i in z.infolist()]]))', zip.f]).toString());
  check(inside[0] === null && inside[1].length === 2 && inside[1].every(([n, head]) => /\.png$/.test(n) && head === '89504e470d0a1a0a'), `one ZIP file with both: ${inside[1].map((x) => x[0]).join(', ')}`);
  check(inside[1][0][0].startsWith('01 ') && inside[1][0][0].includes(list[3].replace(/[–]/g, '–')) && /\.zip$/.test(zip.name), 'in order, under their Hebrew names');
  await press(page, 'JPEG');
  const jpg = await save('series-save'), head = fs.readFileSync(jpg.f).subarray(0, 3).toString('hex');
  check(head === 'ffd8ff' && /\.jpg$/.test(jpg.name), `one of them as a JPEG: ${jpg.name}`);
  await page.getByTestId('series-sheet').click();
  await page.waitForFunction(() => /נוספה לגיליון/.test(document.body.textContent), null, { timeout: 30000 });
  check(true, 'and on a submission sheet');
  await page.getByRole('button', { name: 'סגירת הסדרה' }).click(); await page.waitForTimeout(400);
  check(await page.locator('.pro-window').count() === 0 && await page.locator('.photo-panel').count() === 1, 'saved: it closes without a question');

  // ---------- a series that is stopped
  await page.getByTestId('series-pick').click();
  await page.getByTestId('series-start').click();
  await page.waitForSelector('.pro-window'); await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'עצירת הסדרה' }).first().click(); await page.waitForTimeout(300);
  await page.locator('.overlay').getByRole('button', { name: 'עצירת הסדרה' }).click();
  await page.waitForSelector('.series-window', { timeout: 60000 });
  check(/נעצרה/.test(await page.locator('.series-window h2').textContent()), 'stopped at once: there are no pictures');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  check(await page.locator('.pro-window').count() === 0, 'and the studio is back');

  done(errors);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
