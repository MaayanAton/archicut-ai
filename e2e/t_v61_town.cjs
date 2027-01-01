// Version 6.1: a demo park among houses with one tick, in a real browser: 3D, plan, a sheet with PDF, a walk, making the
// neighbours part of the project, undo, and a reload.
const fs = require('fs');
const { check, start, openProject, done } = require('./lib.cjs');
const { planIds } = require('./site_lib.cjs');
const { atLevel, to3d, calm, hood, look, diff, again } = require('./view_lib.cjs');
const OUT = process.env.SHOTS || '', P = 'site-plan';

(async () => {
  const { browser, page, errors } = await start({ width: 1440, height: 860 });
  page.setDefaultTimeout(15000);
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/town-${n}.png`, timeout: 60000 }); };
  const plan = async () => { await page.getByRole('tab', { name: /^תוכנית/ }).first().click(); await page.waitForTimeout(500); };
  await atLevel(page);

  // ---- a park among houses, with one tick
  await openProject(page, 'פארק ציבורי לדוגמה');
  await page.waitForSelector(`[data-testid="${P}"]`);
  const all = (await planIds(page)).length;
  await to3d(page);
  await calm(page);
  const bare = await look(page);
  await page.getByRole('button', { name: /סביבה ותאורה/ }).first().click();
  const box = page.getByTestId('around-fields');
  await box.getByRole('checkbox', { name: /שכונה עם רחובות/ }).check();
  const ms = await hood(page);
  await calm(page);
  check(ms >= 0 && diff(bare, await look(page)) > 5, `one tick puts the park among streets and houses (${(ms / 1000).toFixed(1)} s)`);
  await shot('park');
  await box.getByTestId('around-more').locator('summary').click();
  await box.getByRole('checkbox', { name: 'להציג את השכונה גם בתוכנית' }).check();
  await page.getByRole('button', { name: 'סגירת לוח הסביבה' }).click();
  await plan();
  const pale = await page.getByTestId('outside-plan').evaluateAll((l) => l.reduce((n, e) => n + e.querySelectorAll('*').length, 0));
  check(pale > 500 && (await planIds(page)).filter((id) => !id.startsWith('~')).length >= all, `the plan shows the neighbours around the park (${pale} lines and shapes)`);
  await shot('park-plan');

  // ---- a sheet
  await page.getByRole('tab', { name: /גיליונות/ }).click();
  const sheet = page.getByTestId('sheet-preview').locator('svg').first();
  await sheet.waitFor({ timeout: 30000 });
  await page.waitForTimeout(1500);
  // (The plan is the largest drawing of the sheet; one of these places lies on it.)
  const reach = page.getByRole('combobox', { name: 'כמה מהשכונה מראים' }), b = await page.getByTestId('sheet-preview').boundingBox();
  for (const [x, y] of [[0.6, 0.3], [0.45, 0.35], [0.3, 0.3], [0.6, 0.6], [0.3, 0.6]]) { if (await reach.count()) break; await page.mouse.click(b.x + b.width * x, b.y + b.height * y); await page.waitForTimeout(250); }
  check(await reach.count() === 1, 'a plan on a sheet can show the neighbourhood');
  const one = (await sheet.evaluate((s) => s.outerHTML)).length;
  await reach.selectOption('10000');
  await page.waitForTimeout(700);
  check((await sheet.evaluate((s) => s.outerHTML)).length > one + 2000, 'as much of it as one chooses');
  // (At the scale of the sheet it may cover other drawings; the app says so and asks.)
  const ask = page.getByRole('dialog', { name: 'יש בעיות בגיליון' }), saved = page.waitForEvent('download', { timeout: 60000 });
  await page.getByRole('button', { name: 'PDF', exact: true }).first().click();
  await page.waitForTimeout(400);
  if (await ask.count()) await ask.getByRole('button', { name: 'המשך' }).click();
  const file = await saved;
  check(fs.statSync(await file.path()).size > 50000, `and is saved as PDF (${Math.round(fs.statSync(await file.path()).size / 1024)} KB)`);

  // ---- a walk from the street
  await to3d(page);
  await hood(page);
  await page.getByRole('button', { name: /סיור בגובה העיניים/ }).click();
  const card = page.getByTestId('walk-card');
  await card.waitFor();
  await page.waitForTimeout(900);
  const where = async () => (await page.getByTestId('walk-place').innerText()).replace(/\s+/g, ' ');
  check((await card.getByRole('combobox', { name: 'מעבר אל מקום' }).locator('option').count()) > 3, `one can walk from place to place (${await where()})`);
  await calm(page);
  await shot('park-walk');
  await page.keyboard.press('Escape');

  // ---- the neighbours become part of the project, and back
  await page.getByRole('button', { name: /סביבה ותאורה/ }).first().click();
  await box.getByTestId('around-more').locator('summary').click();
  await box.getByTestId('around-keep').click();
  await page.getByRole('dialog', { name: 'השכונה תהפוך לחלק מהפרויקט' }).getByRole('button', { name: 'להוסיף לפרויקט' }).click();
  await page.waitForTimeout(900);
  await plan();
  const many = (await planIds(page)).length;
  check(many > all + 300, `on request the neighbours become elements that can be changed (${all} → ${many})`);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(900);
  check((await planIds(page)).filter((id) => !id.startsWith('~')).length < all + 300 && await page.getByTestId('outside-plan').count() > 0, 'undo makes them neighbours again');
  await again(page);
  await to3d(page);
  check(await hood(page) >= 0, 'after a reload the neighbourhood is there');
  await done(errors);
  await browser.close();
})().catch((e) => { console.error(String(e).slice(0, 900)); process.exit(1); });
