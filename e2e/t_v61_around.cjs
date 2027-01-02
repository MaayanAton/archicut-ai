// Version 6.1: the surroundings of a house in a real browser: a neighbourhood and a garden with one tick each, in 3D, in the
// plan, in elevations and on a sheet with PDF; other kinds, other houses, hiding what stands before the house, undo, and a
// reload.
const fs = require('fs');
const { check, start, openProject, done } = require('./lib.cjs');
const { atLevel, to3d, state, calm, hood, look, diff, again } = require('./view_lib.cjs');
const OUT = process.env.SHOTS || '', NAME = 'הדגמה: בית פרטי דו־קומתי';

(async () => {
  const { browser, page, errors } = await start({ width: 1440, height: 860 });
  page.setDefaultTimeout(15000);
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/around-${n}.png`, timeout: 60000 }); };
  const tab = async (name) => { await page.getByRole('tab', { name, exact: typeof name === 'string' }).first().click(); await page.waitForTimeout(700); };
  const count = (sel) => page.locator(sel).evaluateAll((l) => l.reduce((n, e) => n + e.querySelectorAll('*').length, 0));
  await atLevel(page);
  await openProject(page, NAME);
  await to3d(page);
  await page.getByRole('button', { name: /סביבה ותאורה/ }).first().click();
  const box = page.getByTestId('around-fields');
  const tick = (name) => box.getByRole('checkbox', { name });
  await calm(page);
  const bare = await look(page);
  check(!(await tick(/שכונה עם רחוב/).isChecked()) && (await state(page)).around === '', 'a project that was made before has no neighbours');

  // ---- one tick
  await tick(/שכונה עם רחוב/).check();
  const ms = await hood(page);
  check(ms >= 0, `one tick brings a street with neighbours (${(ms / 1000).toFixed(1)} s)`);
  check(await box.getByRole('radio').count() >= 6 && await tick(/גינה לבית/).isChecked(), 'six kinds to choose from, and the house has a garden too');
  await calm(page);
  const seen = await look(page), s1 = await state(page);
  check(diff(bare, seen) > 6, `the picture is another one (${diff(bare, seen).toFixed(1)})`);
  await shot('villas');
  await box.getByTestId('around-more').locator('summary').click();
  const hide = tick(/להסתיר שכנים/);
  check(await hide.isChecked() && Number(s1.aside) > 0, `what stands between the view and the house is left out (${s1.aside} things)`);
  await hide.uncheck();
  const all = await page.waitForFunction(() => document.querySelector('canvas[data-state]')?.dataset.aside === '0', null, { timeout: 15000 }).then(() => true, () => false);
  await calm(page);
  check(all && (await state(page)).aside === '0', 'and comes back without that tick');
  await hide.check();
  await calm(page);
  const one = await look(page);

  // ---- other houses, another kind, and back
  await box.getByTestId('around-next').click();
  check(await hood(page, 'coming', 8000) >= 0 && await hood(page) >= 0, 'other houses of the same kind');
  await calm(page);
  const two = await look(page);
  check(diff(one, two) > 1.5, `they look different (${diff(one, two).toFixed(1)})`);
  await box.getByRole('button', { name: 'חזרה לקודמים' }).click();
  await page.waitForTimeout(500); await hood(page); await calm(page);
  const back = diff(one, await look(page));
  check(back < 1, `the houses from before come back just as they were (${back.toFixed(2)})`);
  await box.getByTestId('around-stone').click();
  await page.waitForTimeout(500); await hood(page); await calm(page);
  check(await box.getByTestId('around-stone').getAttribute('aria-checked') === 'true' && diff(one, await look(page)) > 1.5, 'stone houses instead of villas');
  await box.getByTestId('garden-med').scrollIntoViewIfNeeded();
  await box.getByTestId('garden-med').click();
  await calm(page);
  await shot('stone');
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  await page.waitForTimeout(400);
  check(await box.getByTestId('around-villas').getAttribute('aria-checked') === 'true', 'undo brings the villas back');
  await page.keyboard.press('Control+y'); await page.keyboard.press('Control+y');
  await page.waitForTimeout(400);
  check(await box.getByTestId('around-stone').getAttribute('aria-checked') === 'true' && await box.getByTestId('garden-med').getAttribute('aria-checked') === 'true', 'redo the stone houses and the garden');

  // ---- drawings
  await tab(/^תוכנית/);
  const nodes = await count('[data-testid="outside-plan"]');
  check(nodes > 150, `the plan shows the garden around the house (${nodes} lines and shapes)`);
  await shot('plan');
  await tab('חתכים וחזיתות');
  await page.locator('.sec-list .choice', { hasText: 'חזית' }).first().click().catch(() => {});
  await page.waitForTimeout(900);
  check(await count('[data-testid="outside-behind"]') > 20, 'an elevation shows garden and neighbours behind the house');
  await shot('elevation');

  // ---- a sheet of the surroundings
  await tab('גיליונות הגשה');
  await page.getByRole('button', { name: /גיליון סביבה/ }).click();
  // (The picture is taken first, then the new sheet is shown.)
  const sheet = page.getByTestId('bsheet-preview').locator('svg').first();
  await sheet.getByTestId('outside-plan').first().waitFor({ state: 'attached', timeout: 60000 });
  const svg = await sheet.evaluate((s) => s.outerHTML);
  check(/data:image\/(png|jpeg)/.test(svg) && /outside-behind/.test(svg), 'a sheet of the surroundings: a plan, the street with the house, and a picture');
  await shot('sheet');
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.getByRole('button', { name: 'PDF', exact: true }).first().click()]);
  const size = fs.statSync(await file.path()).size;
  check(size > 60000, `and can be saved as PDF (${Math.round(size / 1024)} KB)`);

  // ---- saved and opened again
  await again(page);
  await to3d(page);
  check(await hood(page) >= 0, 'after a reload the neighbours are there again');
  await page.getByRole('button', { name: /סביבה ותאורה/ }).first().click();
  check(await box.getByTestId('around-stone').getAttribute('aria-checked') === 'true' && await box.getByTestId('garden-med').getAttribute('aria-checked') === 'true', 'the same kind and the same garden');

  // ---- and without them
  await tick(/שכונה עם רחוב/).uncheck();
  check(await hood(page, '', 20000) >= 0, 'without the tick the neighbours are gone');
  await done(errors);
  await browser.close();
})().catch((e) => { console.error(String(e).slice(0, 900)); process.exit(1); });
