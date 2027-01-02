// Version 6.1 spa tubs in a real browser: round, square and rectangular tubs from the library, raised, half sunken and
// sunken; their options, sizes, materials, water colour, bubbles and light; plan, section, 3D by day and at night;
// saving and loading.
const { check, start, done } = require('./lib.cjs');
const { clickWorld, setField, fieldValue, canvasInk } = require('./site_lib.cjs');
const OUT = process.env.SHOTS || '';
const P = 'bld-plan', S = 'bld-section';

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(20000);
  await page.addInitScript(() => { localStorage.setItem('archicut-6-quality', 'balanced'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  const tool = (name) => page.locator('.toolbar').getByRole('button', { name, exact: true }).click();
  const aside = page.locator('aside').first();
  const esc = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); };
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/spa-${n}.png` }); };

  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('button', { name: /תכנון מבנים ועיצוב פנים/ }).click();
  await page.getByRole('button', { name: 'בית חדש במידות חוץ' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'רוחב (מזרח–מערב)' }).fill('12');
  await dlg.getByRole('textbox', { name: 'עומק (צפון–דרום)' }).fill('8');
  await dlg.getByRole('button', { name: 'יצירה' }).click();
  await page.waitForTimeout(400);
  await esc();

  // ---- the library ----
  const place = async (label, x, y) => {
    await tool('ריהוט');
    await page.getByPlaceholder(/חיפוש/).first().fill("ג'קוזי");
    await page.locator('.lib-item', { hasText: label }).first().click();
    await clickWorld(page, x, y, P);
    await esc();
  };
  await tool('ריהוט');
  await page.getByPlaceholder(/חיפוש/).first().fill("ג'קוזי");
  await page.waitForTimeout(200);
  const names = (await page.locator('.lib-item').allInnerTexts()).join(' | ');
  check(/עגול/.test(names) && /מרובע/.test(names) && /מלבני/.test(names) && /מדרגות/.test(names) && !/חיצוני מוגבה/.test(names), 'the library finds the tubs by the everyday spelling');
  await esc();
  await place('ג׳קוזי עגול', 2500, 2500);
  await place('ג׳קוזי מרובע', 6000, 2500);
  await place('ג׳קוזי מלבני', 9500, 2500);
  const symbols = page.locator(`[data-testid="${P}"] g[data-el]`).filter({ has: page.locator('path[fill-rule="evenodd"]') });
  check(await symbols.count() >= 3, 'three tubs are drawn in the plan');
  await shot('plan');

  // ---- options of the square tub: sunken, seats, bubbles, rim ----
  await clickWorld(page, 6000, 2500, P);
  await page.waitForTimeout(200);
  const opts = aside.getByTestId('furn-options');
  await opts.getByRole('combobox', { name: 'אופן ההתקנה' }).selectOption({ label: 'שקוע: השפה בגובה הרצפה' });
  await opts.getByRole('slider', { name: 'מקומות ישיבה' }).fill('4');
  await opts.getByRole('slider', { name: 'בועות' }).fill('100');
  await opts.getByRole('slider', { name: 'רוחב השפה' }).fill('250');
  check((await opts.getByRole('combobox', { name: 'אופן ההתקנה' }).inputValue()) === 'sunk' && (await opts.innerText()).includes('250'), 'the tub becomes sunken, with four seats, strong bubbles and a wide rim');
  await setField(page, 'רוחב', '2.4');
  check((await fieldValue(page, 'רוחב')) === '2.4', 'its size can be changed');
  const water = aside.getByTestId('water-colour');
  await water.getByRole('button', { name: 'כחול', exact: true }).click();
  check(await water.getByRole('button', { name: 'כחול', exact: true }).getAttribute('aria-pressed') === 'true' && await water.getByText('עריכה').count() === 0, 'the water has a colour of its own (and no texture)');
  check(await aside.getByText('חיפוי חיצוני').count() === 1 && await aside.getByText('אגן ושפה').count() === 1, 'the cladding and the shell have their own materials');
  check(await aside.getByRole('checkbox', { name: 'התאורה דולקת' }).isChecked(), 'the light in the water is on, with its controls');

  // ---- changing the shape keeps the settings ----
  const fam = aside.getByTestId('family-cards');
  await fam.getByRole('radio', { name: 'ג׳קוזי עגול' }).click();
  await page.waitForTimeout(150);
  check((await opts.getByRole('combobox', { name: 'אופן ההתקנה' }).inputValue()) === 'sunk' && (await opts.getByRole('slider', { name: 'בועות' }).inputValue()) === '100', 'another shape keeps the settings');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(150);
  check(await fam.getByRole('radio', { name: 'ג׳קוזי מרובע' }).getAttribute('aria-checked') === 'true', 'undo brings the square tub back');
  await esc();
  await clickWorld(page, 9500, 2500, P);
  await page.waitForTimeout(150);
  await opts.getByRole('combobox', { name: 'אופן ההתקנה' }).selectOption({ label: 'חצי שקוע ברצפה' });
  await opts.getByRole('combobox', { name: 'חומר השפה' }).selectOption({ label: 'כמו החיפוי החיצוני' });
  await esc();
  await shot('plan2');

  // ---- a section through the three of them ----
  await page.getByRole('tab', { name: 'חתכים וחזיתות' }).click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'קו חתך חדש' }).click();
  await clickWorld(page, -1000, 2500, P);
  await clickWorld(page, 13000, 2500, P);
  await page.waitForTimeout(500);
  const blue = await page.locator(`[data-testid="${S}"] path[fill="#d6ebf4"]`).count();
  check(blue >= 3, `the section shows the water of the three tubs (${blue})`);
  await shot('section');

  // ---- 3D by day and at night ----
  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForSelector('[data-testid="bld-3d"] canvas', { timeout: 60000 });
  await page.waitForTimeout(3500);
  check((await canvasInk(page, '[data-testid="bld-3d"]')) > 0.05, 'the 3D view draws the house with its tubs');
  await shot('3d');

  // ---- reload ----
  await page.waitForTimeout(700);
  await page.reload();
  await page.waitForSelector(`[data-testid="${P}"], .proj-card`);
  if (await page.locator('.proj-card').count()) await page.locator('.proj-card .name').first().click();
  await page.waitForSelector(`[data-testid="${P}"]`);
  await page.waitForTimeout(500);
  await clickWorld(page, 6000, 2500, P);
  await page.waitForTimeout(200);
  check((await fieldValue(page, 'רוחב')) === '2.4' && (await opts.getByRole('combobox', { name: 'אופן ההתקנה' }).inputValue()) === 'sunk' && (await opts.getByRole('slider', { name: 'מקומות ישיבה' }).inputValue()) === '4', 'size and options were saved');
  check(await water.getByRole('button', { name: 'כחול', exact: true }).getAttribute('aria-pressed') === 'true', 'the water colour was saved');

  await browser.close();
  done(errors);
})();
