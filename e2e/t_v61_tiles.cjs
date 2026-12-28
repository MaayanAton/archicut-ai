// Version 6.1 roof coverings in a real browser: chosen by their pictures in the roof panel, their colour, the tile lines
// in an elevation, the real tiles in 3D, undo and a reload.
const { check, start, done } = require('./lib.cjs');
const { clickWorld, canvasInk } = require('./site_lib.cjs');
const OUT = process.env.SHOTS || '';
const P = 'bld-plan';

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(30000);
  await page.evaluate(() => { localStorage.setItem('archicut-6-quality', 'balanced'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  await page.reload();
  await page.waitForSelector('.proj-card');
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/${n}.png` }); };
  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('button', { name: /תכנון מבנים ועיצוב פנים/ }).click();
  await page.getByRole('button', { name: 'בית חדש במידות חוץ' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'רוחב (מזרח–מערב)' }).fill('8');
  await dlg.getByRole('textbox', { name: 'עומק (צפון–דרום)' }).fill('6');
  await dlg.getByRole('button', { name: 'יצירה' }).click();
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.locator('.toolbar').getByRole('button', { name: 'גג', exact: true }).click();
  for (const [x, y] of [[0, 0], [8000, 0], [8000, 6000], [0, 6000]]) await clickWorld(page, x, y, P);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);

  const cover = page.getByTestId('roof-cover'), on = (id) => page.getByTestId(`cover-${id}`).getAttribute('aria-checked');
  check(await cover.count() === 1 && await cover.getByRole('radio').count() === 9, 'the roof panel shows eight coverings and a plain colour');
  check(await cover.getByRole('radio', { name: 'צבע אחיד' }).getAttribute('aria-checked') === 'true', 'a new roof has a plain colour');
  await page.getByTestId('roof-forms').getByRole('radio', { name: 'שטוח', exact: true }).click().catch(() => {});
  await page.getByTestId('cover-roof-marseille').click();
  await page.waitForTimeout(200);
  check(await cover.getByText(/רעפים מונחים על גג משופע/).count() === 1, 'tiles on a flat roof bring a simple explanation');
  await page.getByTestId('roof-forms').getByRole('radio', { name: /שני שיפועים|דו.?שיפועי|גמלון/ }).first().click();
  await page.waitForTimeout(200);
  check(await on('roof-marseille') === 'true' && await cover.getByText(/רעפים מונחים על גג משופע/).count() === 0, 'clay tiles are chosen with one click');
  await cover.getByRole('button', { name: 'צבע #8c4f3d' }).click();
  await page.waitForTimeout(900);
  await shot('cover-panel');
  check(await cover.getByLabel('צבע הכיסוי').inputValue() === '#8c4f3d', 'the covering takes another colour');

  await page.getByRole('tab', { name: 'חתכים וחזיתות' }).click();
  await page.getByRole('button', { name: 'חזית דרומית' }).first().click();
  await page.waitForTimeout(500);
  const lines = page.locator('[data-testid="bld-section"] [data-tiles]');
  check(await lines.count() === 1 && (await lines.first().getAttribute('d')).split('M').length > 12, 'the south elevation shows the lines of the tiles');
  await shot('cover-elevation');

  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForSelector('[data-testid="bld-3d"] canvas', { timeout: 60000 });
  await page.waitForTimeout(6000);
  check((await canvasInk(page, '[data-testid="bld-3d"]')) > 0.05, 'the 3D view draws the house with its tiles');
  await shot('cover-3d');

  await page.getByRole('tab', { name: /תוכנית/ }).first().click();
  await page.waitForTimeout(700);
  await page.reload();
  await page.waitForSelector(`[data-testid="${P}"], .proj-card`);
  if (await page.locator('.proj-card').count()) await page.locator('.proj-card .name').first().click();
  await page.waitForSelector(`[data-testid="${P}"]`);
  await page.waitForTimeout(500);
  for (let i = 0; i < 5 && !(await cover.count()); i++) await clickWorld(page, 2500, 2000, P);
  check(await on('roof-marseille') === 'true' && await cover.getByLabel('צבע הכיסוי').inputValue() === '#8c4f3d', 'the covering and its colour are still there after a reload');
  await page.getByTestId('cover-roof-slate').click();
  await page.waitForTimeout(150);
  check(await on('roof-slate') === 'true', 'another covering replaces it');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(150);
  check(await on('roof-marseille') === 'true', 'one undo returns the clay tiles');
  await cover.getByRole('radio', { name: 'צבע אחיד' }).click();
  await page.waitForTimeout(150);
  check(await cover.getByRole('radio', { name: 'צבע אחיד' }).getAttribute('aria-checked') === 'true', 'and the plain colour can come back');

  await browser.close();
  done(errors);
})();
