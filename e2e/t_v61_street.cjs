// Version 6.1: a street with parking, a house and a car drawn by hand in a site project, in a real browser: their settings in the
// plan, undo right after a tick, 3D, and a reload.
const { check, start, done } = require('./lib.cjs');
const { clickWorld, setField, fieldValue, planIds } = require('./site_lib.cjs');
const { atLevel, to3d, state, calm, again } = require('./view_lib.cjs');
const OUT = process.env.SHOTS || '', P = 'site-plan';

(async () => {
  const { browser, page, errors } = await start({ width: 1440, height: 860 });
  page.setDefaultTimeout(15000);
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/street-${n}.png`, timeout: 60000 }); };
  const side = page.locator('aside.site-panel');
  const esc = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(150); };
  const place = async (name, pts, end) => {
    await esc();
    await side.getByRole('textbox', { name: 'חיפוש בספרייה' }).fill(name);
    await side.locator('.lib-item').filter({ hasText: name }).first().click();
    for (const [x, y] of pts) await clickWorld(page, x, y);
    if (end) await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    await esc();
  };
  await atLevel(page);

  // ---- a street with a house and a car, by hand
  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('button', { name: /תכנון אדריכלי ומתחמים/ }).click();
  await page.getByRole('button', { name: 'מגרש מלבני במידות' }).click();
  const dlg = page.getByRole('dialog', { name: 'מגרש מלבני במידות' });
  await dlg.getByRole('textbox', { name: 'רוחב (לאורך X)' }).fill('40');
  await dlg.getByRole('textbox', { name: 'עומק (לאורך Y)' }).fill('30');
  await dlg.getByRole('button', { name: 'יצירת המגרש' }).click();
  await page.waitForTimeout(400);
  await place('רחוב עם מדרכות', [[1000, 5000], [39000, 5000]], true);
  await clickWorld(page, 20000, 5000);
  const svg = () => page.locator(`[data-testid="${P}"] g[data-el]`).evaluateAll((l) => l.map((e) => e.outerHTML).join(''));
  const street = page.getByTestId('street-panel'), park = street.getByRole('radiogroup', { name: 'חניה לאורך הרחוב' }), before = (await svg()).length;
  await park.getByRole('radio', { name: 'צד אחד' }).click();
  await page.waitForTimeout(250);
  check((await svg()).length > before + 200, 'a street with parking along one side: its bays are drawn');
  await street.getByRole('checkbox', { name: /אבני שפה צבועות/ }).check();
  await esc();
  await place('בית עם גג רעפים', [[14000, 19000]]);
  await place('מכונית סדאן', [[30000, 3600]]);
  await clickWorld(page, 14000, 19000);
  const house = page.getByTestId('house-panel');
  check(await house.count() === 1, 'a house has settings of its own');
  const plain = await svg();
  await house.getByRole('button', { name: 'העיצוב הבא' }).click();
  await page.waitForTimeout(250);
  check(await svg() !== plain && /2 \/ 24/.test((await house.innerText()).replace(/\u200e/g, '')), 'another look is another plan');
  await house.getByLabel('צבע הקירות').fill('#c9d6e4');
  await setField(page, 'מספר קומות', '3', side);
  await house.getByRole('checkbox', { name: /תמונת ראי/ }).check();
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(250);
  check(!(await house.getByRole('checkbox', { name: /תמונת ראי/ }).isChecked()), 'Ctrl+Z works right after a tick');
  await shot('hand');
  const ids = (await planIds(page)).length;
  await again(page);
  await clickWorld(page, 14000, 19000);
  check((await planIds(page)).length === ids && await fieldValue(page, 'מספר קומות', side) === '3' && /2 \/ 24/.test((await house.innerText()).replace(/\u200e/g, '')) && await house.getByLabel('צבע הקירות').inputValue() === '#c9d6e4', 'after a reload the house has the same look, storeys and colour');
  await esc();
  await clickWorld(page, 20000, 5000);
  check(await park.getByRole('radio', { name: 'צד אחד' }).getAttribute('aria-checked') === 'true' && await street.getByRole('checkbox', { name: /אבני שפה צבועות/ }).isChecked(), 'and the street its parking and its painted kerbs');
  await to3d(page);
  await calm(page);
  await shot('hand-3d');
  check(Number((await state(page)).triangles) > 1500, `all of it stands in the 3D view (${(await state(page)).triangles} triangles)`);

  await done(errors);
  await browser.close();
})().catch((e) => { console.error(String(e).slice(0, 900)); process.exit(1); });
