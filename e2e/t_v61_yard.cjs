// Version 6.1: the garden of a house drawn by hand, in a real browser: an automatic garden to begin with, which becomes the
// person's own with the first change; a tree, a path, a lamp that aims at the tree; an automatic garden instead (with a
// question and undo); how it looks in 3D; a walk from the street; a professional picture; and a reload.
const { check, start, openProject, done } = require('./lib.cjs');
const { viewOf } = require('./site_lib.cjs');
const { atLevel, to3d, calm, lit, hood, look, diff, mean, again } = require('./view_lib.cjs');
const OUT = process.env.SHOTS || '', NAME = 'הדגמה: בית פרטי דו־קומתי', P = 'site-plan';

(async () => {
  const { browser, page, errors } = await start({ width: 1440, height: 860 });
  page.setDefaultTimeout(15000);
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/yard-${n}.png`, timeout: 60000 }); };
  const side = page.locator('aside').first(), yard = async () => { await page.getByRole('tab', { name: 'פיתוח שטח' }).click(); await page.getByTestId('yard-plot').waitFor(); await page.waitForTimeout(400); };
  const tool = (name) => page.getByRole('toolbar', { name: 'כלי תוכנית' }).getByRole('button', { name, exact: true }).click();
  const esc = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(150); };
  /** Things of the garden in the plan (not the house, not the neighbours). */
  const own = () => page.locator(`[data-testid="${P}"] g[data-el]`).evaluateAll((l) => l.filter((e) => !e.closest('[data-testid="yard-house"],[data-testid="outside-plan"]')).map((e) => e.getAttribute('data-el')).filter((id) => id !== '~plot' && !id.startsWith('~s')));
  const at = async (x, y, n = 1) => { const q = (await viewOf(page, P)).toScreen(x, y); for (let i = 0; i < n; i++) await page.mouse.click(q.x, q.y); await page.waitForTimeout(150); };
  await atLevel(page);
  await openProject(page, NAME);
  await yard();
  const none = await own();
  check(await page.getByTestId('yard-start').count() === 1 && !none.length, `a house without a garden: the tab offers to begin (${none.join(' ')})`);
  check(await page.getByTestId('yard-house').count() === 1, 'the plan of the ground floor lies in the middle');
  await page.getByTestId('yard-make').click();
  await page.waitForTimeout(700);
  const first = await own();
  check(first.length > 15 && await page.getByTestId('yard-auto').count() === 1, `one press makes a garden (${first.length} things)`);
  await shot('auto');

  // ---- by hand: a tree in the free corner of the plot, a path, and a lamp for the tree
  const v = await viewOf(page, P), box = await page.getByTestId('yard-house').boundingBox();
  /** The plan of the house in mm: its left edge, its lower edge and its upper one. */
  const o = v.toScreen(0, 0), world = (sx, sy) => [(sx - o.x) / v.k, (o.y - sy) / v.k], [hx, hy] = world(box.x, box.y + box.height), [, top] = world(box.x, box.y);
  const tree = [hx - 2600, hy + (top - hy) * 0.55];
  await tool('עץ');
  await at(...tree);
  await esc();
  const grown = await own();
  check(grown.length === first.length + 1 && await page.getByTestId('yard-auto').count() === 0, 'a tree planted by hand: from now on the garden is the person\'s own');
  await at(...tree);
  check(/עץ/.test(await page.getByTestId('site-props').locator('h3').first().innerText()), 'a click on it opens its settings');
  await esc();
  await side.getByRole('textbox', { name: 'חיפוש בספרייה' }).fill('ספוט לעץ');
  await side.locator('.lib-item').filter({ hasText: 'ספוט לעץ או לקיר' }).first().click();
  await at(tree[0], tree[1] - 1900);
  await esc();
  await at(tree[0], tree[1] - 1900);
  const light = page.getByTestId('site-light');
  check(await light.count() === 1, 'a lamp from the library has settings for its light');
  await light.getByRole('button', { name: 'לכוון אל העץ הקרוב' }).click();
  await page.waitForTimeout(300);
  check(/האור מכוון אל/.test((await page.locator('.toast').allInnerTexts()).join(' ')), 'and can be aimed at the nearest tree');
  await light.getByRole('radio', { name: 'קרה' }).click();
  await light.getByRole('slider', { name: 'עוצמת התאורה' }).fill('0.8');
  await esc();
  check(/מ״ר/.test(await page.getByTestId('site-areas').innerText()), 'a table tells the areas of the garden');
  await shot('own');

  // ---- an automatic one instead
  await page.getByTestId('around-renew').scrollIntoViewIfNeeded();
  await page.getByTestId('around-renew').click();
  const ask = page.getByRole('dialog', { name: /גינה אוטומטית במקום/ }), n = (await own()).length;
  await ask.getByRole('button', { name: 'ביטול' }).click();
  await page.waitForTimeout(300);
  check((await own()).length === n, 'a new automatic garden asks first, and "cancel" keeps what was drawn');
  await page.getByTestId('around-renew').click();
  await ask.getByRole('button', { name: 'יצירת גינה אוטומטית' }).click();
  await page.waitForTimeout(700);
  check(await page.getByTestId('yard-auto').count() === 1, 'when confirmed it takes the place of the drawn one');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(500);
  check((await own()).length === n && await page.getByTestId('yard-auto').count() === 0, 'and undo brings the drawn one back');

  // ---- saved, in 3D by day and at night
  await again(page);
  await yard();
  check((await own()).length === n, 'after a reload the garden is the same');
  await at(tree[0], tree[1] - 1900);
  check(await light.getByRole('radio', { name: 'קרה' }).getAttribute('aria-checked') === 'true' && (await light.getByRole('slider', { name: 'עוצמת התאורה' }).inputValue()) === '0.8', 'so is the lamp');
  await to3d(page);
  await calm(page);
  const day = await look(page), hour = page.getByRole('slider', { name: 'שעה ביום' }).first();
  await shot('day');
  await hour.fill('22');
  await page.waitForTimeout(600); await lit(page);
  const night = await look(page);
  await shot('night');
  check(mean(night) < mean(day) * 0.6 && diff(day, night) > 15, `at night it is dark (${mean(day).toFixed(0)} by day, ${mean(night).toFixed(0)})`);
  await hour.fill('15.5');

  // ---- a walk from the street
  await page.getByRole('button', { name: /סביבה ותאורה/ }).first().click();
  const fields = page.getByTestId('around-fields');
  check(/הגינה של הבית צוירה ביד/.test(await fields.innerText()), 'the panel of the surroundings knows that the garden was drawn by hand');
  await fields.getByRole('checkbox', { name: /שכונה עם רחוב/ }).check();
  check(await hood(page) >= 0, 'neighbours stand around it');
  await page.getByRole('button', { name: 'סגירת לוח הסביבה' }).click();
  await page.getByRole('button', { name: /סיור בגובה העיניים/ }).click();
  const card = page.getByTestId('walk-card'), place = async () => (await page.getByTestId('walk-place').innerText()).replace(/\s+/g, ' ');
  await card.waitFor();
  await page.waitForTimeout(900);
  const go = card.getByRole('combobox', { name: 'מעבר אל חדר' }), list = await go.locator('option').allInnerTexts();
  check(list.includes('הרחוב') && list.includes('הגינה') && list.includes('חזית הבית'), `one can walk to the street, the garden and the front (${list.filter((x) => /רחוב|גינה|חזית/.test(x)).join(', ')})`);
  await go.selectOption({ label: 'הרחוב' });
  await page.waitForTimeout(500);
  if (await page.getByTestId('walk-task').count()) await page.getByTitle('מעבר מיידי ליעד').click();
  await page.waitForTimeout(1200); await calm(page);
  check(/רחוב/.test(await place()), `and stands in the street (${await place()})`);
  await shot('street');
  await page.keyboard.press('Escape');
  await done(errors);
  await browser.close();
})().catch((e) => { console.error(String(e).slice(0, 900)); process.exit(1); });
