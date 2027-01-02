// Version 6.1 professional render in a real browser: started from the studio at a final quality of its own, shown while
// it takes shape, put aside while the project is edited, adjusted at once afterwards, saved as a file with its size, and
// added to a sheet; pause, finish now and cancel; a second render after the first.
const fs = require('fs');
const { check, start, openProject, done } = require('./lib.cjs');
const OUT = process.env.SHOTS || '';

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(60000);
  await page.addInitScript(() => { localStorage.setItem('archicut-6-quality', 'performance'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  await openProject(page, 'מול הים');
  await page.getByRole('tab', { name: /תלת/ }).first().click();
  await page.waitForTimeout(2500);
  // An interior view saved in the project.
  await page.getByRole('button', { name: /מצלמות/ }).click();
  await page.locator('.cam-list button').first().click();
  await page.waitForTimeout(1500);

  await page.getByRole('button', { name: /סטודיו להדמיה/ }).click();
  const studio = page.getByRole('dialog', { name: 'סטודיו להדמיה' });
  const level = studio.getByRole('radiogroup', { name: 'איכות הרינדור הסופי' });
  check((await level.getByRole('radio').allInnerTexts()).join() === 'נמוכה,בינונית,גבוהה,אולטרה', 'the final picture has four quality levels of its own');
  await level.getByRole('radio', { name: 'נמוכה' }).click();
  const size = studio.getByRole('combobox', { name: 'גודל הרינדור' });
  await size.selectOption('a3');
  check(/4961×3508/.test(await studio.innerText()), 'an A3 sheet at 300 DPI can be chosen');
  await studio.getByRole('radio', { name: 'לאורך' }).click();
  check(/3508×4961/.test(await studio.innerText()), 'also upright');
  await studio.getByRole('radio', { name: 'לרוחב' }).click();
  await size.selectOption('1280');
  if (OUT) await page.screenshot({ path: `${OUT}/render-studio.png` });

  // ---- the render takes shape ----
  await studio.getByTestId('pro-start').click();
  const win = page.getByRole('dialog', { name: 'רינדור מקצועי' });
  await win.waitFor();
  const phase = () => win.getAttribute('data-phase');
  await page.waitForFunction(() => document.querySelector('.pro-window')?.getAttribute('data-phase') === 'render', null, { timeout: 90000 });
  check(await win.locator('canvas').count() === 1 && await win.evaluate((e) => e.contains(document.activeElement)), 'the picture is shown while it is being made, in a window that has the keyboard');
  await page.waitForTimeout(700);
  if (OUT) await page.screenshot({ path: `${OUT}/render-running.png` });
  const pct = async () => Number(await win.locator('progress').getAttribute('value'));
  await win.getByRole('button', { name: 'השהיה' }).click();
  await page.waitForTimeout(1500);
  const a = await pct();
  await page.waitForTimeout(1500);
  check(await pct() === a && /בהשהיה/.test(await win.innerText()), `a pause stops the work (${a}%)`);
  await win.getByRole('button', { name: 'המשך', exact: true }).click();

  // ---- put aside: the project can be edited meanwhile ----
  await win.getByRole('button', { name: 'המשך עבודה' }).click();
  const tag = page.getByTestId('pro-tag');
  await tag.waitFor();
  check(/%/.test(await tag.innerText()), `a small tag shows the progress (${(await tag.innerText()).replace(/\s+/g, ' ')})`);
  await page.getByRole('button', { name: 'סגירת הסטודיו' }).click();
  await page.getByRole('tab', { name: /תוכנית/ }).first().click();
  await page.waitForTimeout(600);
  check(await page.getByTestId('bld-plan').isVisible(), 'the plan can be opened while the render goes on');
  if (OUT) await page.screenshot({ path: `${OUT}/render-tag.png` });
  await page.waitForFunction(() => /מוכנה/.test(document.querySelector('[data-testid="pro-tag"]')?.textContent ?? ''), null, { timeout: 180000 });
  await tag.click();
  check(await phase() === 'done' && await pct() === 100, 'it is finished in the background');
  if (OUT) await page.screenshot({ path: `${OUT}/render-done.png` });

  // ---- the look of the photo, without another render ----
  const light = () => win.locator('canvas').evaluate((c) => { const g = document.createElement('canvas'); g.width = 64; g.height = 36; const x = g.getContext('2d'); x.drawImage(c, 0, 0, 64, 36); const d = x.getImageData(0, 0, 64, 36).data; let s = 0, r = 0, b = 0; for (let i = 0; i < d.length; i += 4) { s += d[i] + d[i + 1] + d[i + 2]; r += d[i]; b += d[i + 2]; } return { l: s / (64 * 36 * 3), t: r / b }; });
  const l0 = await light();
  check(l0.l > 60 && l0.l < 215, `the exposure is measured from the picture (mean ${l0.l.toFixed(0)})`);
  await win.getByRole('slider', { name: 'חשיפה בתמונה' }).fill('1');
  await page.waitForTimeout(500);
  const l1 = await light();
  check(l1.l > l0.l + 12, `more exposure is brighter at once (${l0.l.toFixed(0)} → ${l1.l.toFixed(0)})`);
  await win.getByRole('button', { name: 'עוד כוונונים' }).click();
  await win.getByRole('slider', { name: 'חום הצבע בתמונה' }).fill('1');
  await page.waitForTimeout(500);
  check((await light()).t > l1.t * 1.05, 'warmer colours');
  await win.getByRole('button', { name: 'איפוס' }).click();
  await page.waitForTimeout(500);
  check(Math.abs((await light()).l - l0.l) < 1.5, 'the first look comes back');

  // ---- file and sheet ----
  const [dl] = await Promise.all([page.waitForEvent('download'), win.getByTestId('pro-save').click()]);
  const f = fs.readFileSync(await dl.path());
  check(f.readUInt32BE(0) === 0x89504e47 && f.readUInt32BE(16) === 1280 && f.readUInt32BE(20) === 720, `the file is a PNG of 1280×720 (${(f.length / 1e6).toFixed(1)} MB)`);
  if (OUT) fs.writeFileSync(`${OUT}/render-file.png`, f);
  await win.getByTestId('pro-sheet').click();
  await page.waitForFunction(() => /התמונה נוספה לגיליון/.test(document.querySelector('.toast')?.textContent ?? ''), null, { timeout: 30000 });
  check(true, 'the picture is added to a sheet');
  await win.getByRole('button', { name: 'סגירת הרינדור' }).click();
  await page.getByRole('dialog', { name: 'לסגור את התמונה?' }).getByRole('button', { name: 'סגירה', exact: true }).last().click();
  check(await win.count() === 0 && await tag.count() === 0, 'closing removes the picture');

  // ---- a high quality render, finished early; then one that is cancelled ----
  await page.getByRole('tab', { name: /תלת/ }).first().click();
  await page.waitForTimeout(2000);
  await page.getByRole('button', { name: /סטודיו להדמיה/ }).click();
  check(/במחשב הזה (כ|שעה)/.test(await studio.innerText()), 'the studio now knows how long a render takes on this computer');
  await level.getByRole('radio', { name: 'גבוהה' }).click();
  await size.selectOption('1280');
  await studio.getByTestId('pro-start').click();
  await page.waitForFunction(() => document.querySelector('.pro-window')?.getAttribute('data-phase') === 'render', null, { timeout: 90000 });
  await win.getByRole('button', { name: 'סיום עכשיו' }).click();
  await page.waitForFunction(() => document.querySelector('.pro-window')?.getAttribute('data-phase') === 'done', null, { timeout: 120000 });
  check(true, '"finish now" gives a finished picture early');
  if (OUT) await page.screenshot({ path: `${OUT}/render-early.png` });
  await win.getByRole('button', { name: 'סגירת הרינדור' }).click();
  await page.getByRole('dialog', { name: 'לסגור את התמונה?' }).getByRole('button', { name: 'סגירה', exact: true }).last().click();
  await studio.getByTestId('pro-start').click();
  await win.waitFor();
  await win.getByRole('button', { name: 'סגירת הרינדור' }).click();
  await page.waitForTimeout(1500);
  check(await win.count() === 0 && await tag.count() === 0, 'a render can be cancelled while it is being prepared');
  await browser.close();
  done(errors);
})().catch((e) => { console.error(e); process.exit(1); });
