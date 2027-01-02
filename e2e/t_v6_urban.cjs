// Version 6.0 urban concept tools in a real browser: a new site with a large lot, the neighbourhood generator
// (streets with sidewalks, residential plots, gardens, building masses), the land-use table with its disclaimer,
// trees and lamps along a street, parking spaces in an area, undo, the plan and the 3D view.
const { check, start, done } = require('./lib.cjs');
const { clickWorld, planIds, canvasInk } = require('./site_lib.cjs');
const OUT = process.env.SHOTS || '';

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(20000);
  await page.addInitScript(() => { localStorage.setItem('archicut-6-quality', 'balanced'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('button', { name: /תכנון אדריכלי ומתחמים/ }).click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'מגרש מלבני במידות' }).click();
  const dlg = page.getByRole('dialog', { name: 'מגרש מלבני במידות' });
  await dlg.getByRole('textbox', { name: 'רוחב (לאורך X)' }).fill('220');
  await dlg.getByRole('textbox', { name: 'עומק (לאורך Y)' }).fill('130');
  await dlg.getByRole('button', { name: 'יצירת המגרש' }).click();
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');

  // ---- the urban group in the library ----
  const panel = () => page.locator('aside.site-panel');
  const cats = await panel().locator('.lib-cat-head').allInnerTexts();
  check(cats.some((c) => c.includes('תכנון עירוני')), 'the library has an urban planning group');

  // ---- select the lot and generate a neighbourhood ----
  await clickWorld(page, 110000, 300);
  let head = await page.locator('[data-testid="site-props"] h3').first().innerText().catch(() => '');
  if (!head.includes('מגרש')) { await clickWorld(page, 300, 65000); head = await page.locator('[data-testid="site-props"] h3').first().innerText().catch(() => ''); }
  check(head.includes('מגרש'), `the lot is selected (${head})`);
  const before = (await planIds(page)).length;
  const gen = page.locator('[data-testid="neighbourhood-gen"]');
  await gen.getByRole('button', { name: /מחולל שכונה/ }).click();
  await page.waitForTimeout(300);
  const txt = await gen.locator('[data-testid="hood-count"]').innerText();
  const nums = (txt.match(/\d[\d,]*/g) || []).map((x) => Number(x.replace(/,/g, '')));
  check(nums[0] > 4 && nums[1] > 2 && nums[3] > 3, `the generator previews streets, plots, gardens and buildings (${txt})`);
  check((await gen.locator('.note-demo').innerText()).includes('תכנון רעיוני'), 'the generator says it is concept planning only');
  await gen.getByRole('button', { name: 'יצירת השכונה' }).click();
  await page.waitForTimeout(800);
  const after = (await planIds(page)).length;
  check(after > before + 20, `the neighbourhood is added as elements (${before} → ${after})`);
  if (OUT) await page.screenshot({ path: `${OUT}/urban-plan.png` });

  // ---- land-use table ----
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const zt = page.locator('[data-testid="zoning-table"]');
  check(await zt.count() === 1, 'the land-use table appears');
  const ztText = await zt.innerText();
  check(ztText.includes('מגורים') && ztText.includes('דרך') && ztText.includes('שטח ציבורי פתוח'), 'it lists residential, roads and open space');
  check(/יחידות דיור/.test(ztText) && ztText.includes('אינו אישור הנדסי'), 'it gives built area, dwellings and the disclaimer');
  if (OUT) await zt.screenshot({ path: `${OUT}/urban-table.png` });

  // ---- undo removes the whole neighbourhood, redo brings it back ----
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(400);
  check((await planIds(page)).length === before, 'one undo removes the whole neighbourhood');
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(400);
  check((await planIds(page)).length === after, 'redo brings it back');

  // ---- a street: trees and lamps ----
  // Main streets run along the short side; the first one is at the left of the grid. Click its carriageway.
  const ids0 = await planIds(page);
  let picked = '';
  for (const [x, y] of [[40000, 65000], [45000, 65000], [35000, 65000], [110000, 40000], [110000, 90000]]) {
    await clickWorld(page, x, y);
    picked = await page.locator('[data-testid="site-props"] h3').first().innerText().catch(() => '');
    if (picked.includes('רחוב')) break;
  }
  check(picked.includes('רחוב'), `a street is selected (${picked})`);
  const sf = page.locator('[data-testid="street-furnish"]');
  await sf.getByRole('button', { name: /עצים, תאורה/ }).click();
  await page.waitForTimeout(300);
  const st = await sf.locator('[data-testid="street-count"]').innerText();
  const sn = (st.match(/\d+/g) || []).map(Number);
  check(sn[0] > 4 && sn[1] > 1, `trees, lamps and cars along the street are counted (${st})`);
  await sf.getByRole('button', { name: 'הוספה לאורך הרחוב' }).click();
  await page.waitForTimeout(500);
  check((await planIds(page)).length === ids0.length + sn[0] + sn[1], 'they are added');

  await page.keyboard.press('Escape');

  // ---- 3D ----
  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForSelector('[data-testid="site-3d"] canvas');
  await page.waitForTimeout(5000);
  const ink = await canvasInk(page, '[data-testid="site-3d"]');
  check(ink > 0.3, `the neighbourhood draws in 3D (${(ink * 100).toFixed(0)}%)`);
  if (OUT) await page.screenshot({ path: `${OUT}/urban-3d.png` });
  await page.getByRole('button', { name: /סיור בגובה העיניים/ }).click();
  await page.waitForTimeout(2500);
  if (OUT) await page.screenshot({ path: `${OUT}/urban-walk.png` });
  await page.keyboard.press('Escape');

  done(errors);
  await browser.close();
})();
