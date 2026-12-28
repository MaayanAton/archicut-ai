// Version 6.1 stairs in a real browser: every type and look from the panel, sizes and comfortable sizes, railings, light
// under the steps, the drawing in the plans of all levels, a level copied on top that takes the stairs along, sections and
// 3D, a reload, and a project whose stairs come from an older version.
const { BASE, check, start, done } = require('./lib.cjs');
const { clickWorld, setField, fieldValue, canvasInk } = require('./site_lib.cjs');
const fs = require('fs');
const OUT = process.env.SHOTS || '';
const P = 'bld-plan';

(async () => {
  const { browser, page, errors } = await start({ width: 1536, height: 864 });
  page.setDefaultTimeout(20000);
  await page.addInitScript(() => { localStorage.setItem('archicut-6-quality', 'performance'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  const tool = (name) => page.locator('.toolbar').getByRole('button', { name, exact: true }).click();
  const esc = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); };
  const inPlan = (sel) => page.locator(`[data-testid="${P}"] ${sel}`), panel = page.getByTestId('stair-panel'), wait = (ms = 200) => page.waitForTimeout(ms);
  /** Makes a level the active one: 0 is the lowest. */
  const pick = async (i) => { const rows = page.locator('.level-row'); await rows.nth(await rows.count() - 1 - i).click(); await wait(300); };
  const open = async (id) => { const d = page.getByTestId(id); if (!(await d.evaluate((e) => e.open))) await d.locator('summary').first().click(); return d; };

  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('button', { name: /תכנון מבנים ועיצוב פנים/ }).click();
  await page.getByRole('button', { name: 'בית חדש במידות חוץ' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'רוחב (מזרח–מערב)' }).fill('11');
  await dlg.getByRole('textbox', { name: 'עומק (צפון–דרום)' }).fill('9');
  await dlg.getByRole('button', { name: 'יצירה' }).click();
  await wait(400);
  await esc();
  await page.getByRole('button', { name: /הוספה/ }).first().click();
  await wait(300);
  await pick(0);
  await tool('מדרגות');
  await clickWorld(page, 2500, 4500, P);
  await wait(300);

  // ---- a new stair ----
  check(await panel.count() === 1 && await panel.locator('.stair-looks .on').getAttribute('data-testid') === 'look-classic', 'a new stair has its panel, and the wood and iron look');
  check(await inPlan('[data-break]').count() === 1 && await inPlan('[data-rail]').count() === 2, 'the plan shows it cut by a break line, with a railing on both sides');
  check(await page.getByText(/אינם מאושרים/).count() === 1, 'the panel says that stairs and railings are not approved');

  // ---- types ----
  for (const [t, what] of [['L', 'an L-shaped'], ['U', 'a U-shaped'], ['curved', 'a curved'], ['spiral', 'a spiral'], ['straight', 'a straight']]) {
    await panel.getByTestId(`stair-${t}`).click();
    await wait();
    const round = t === 'curved' || t === 'spiral';
    check(await inPlan('[data-break]').count() === 1 && (await panel.getByRole('textbox', { name: 'זווית הסיבוב' }).count() === 1) === round && await panel.locator('.notice.warn').count() === 0, `one click makes it ${what} stair without errors`);
    if (OUT) await page.screenshot({ path: `${OUT}/stairs-${t}.png` });
  }

  // ---- looks ----
  for (const l of ['float', 'mono', 'marble', 'concrete', 'beams', 'classic']) {
    await panel.getByTestId(`look-${l}`).click();
    await wait(80);
    const img = await panel.getByTestId(`look-${l}`).locator('img').evaluate((e) => e.complete && e.naturalWidth);
    if (await panel.getByTestId(`look-${l}`).getAttribute('aria-pressed') !== 'true' || !(img >= 100)) check(false, `the look ${l} is chosen and has a picture`);
  }
  check(await panel.locator('.stair-looks .on').count() === 1, 'all six looks can be chosen, and each has its picture');

  // ---- sizes ----
  const rise = await fieldValue(page, 'הפרש גובה', panel), risers = String(Math.ceil(Number(rise) / 0.175 - 1e-6));
  await setField(page, 'רוחב', '1.2', panel);
  check(await fieldValue(page, 'רוחב', panel) === '1.2', 'the width can be changed');
  await setField(page, 'מספר רומים', '12', panel);
  check(/גבוה מהמקובל/.test(await panel.innerText()), 'too few steps bring up a note');
  await panel.getByTestId('stair-comfort').click();
  await wait();
  check(await fieldValue(page, 'מספר רומים', panel) === risers && !/גבוה מהמקובל/.test(await panel.innerText()) && await panel.getByTestId('stair-comfort').count() === 0, 'one click gives sizes that are comfortable to walk');
  await setField(page, 'הפרש גובה', '2.5', panel);
  check(await panel.getByTestId('stair-fit').count() === 1, 'a stair that does not reach the next level offers to fit it');
  await panel.getByTestId('stair-fit').click();
  await wait();
  check(await panel.getByTestId('stair-fit').count() === 0 && await fieldValue(page, 'הפרש גובה', panel) === rise, `and then it reaches the floor above (${rise} m, ${risers} risers)`);

  // ---- the railing ----
  const rail = await open('stair-rail'), kind = rail.getByRole('combobox', { name: 'סוג המעקה' });
  await kind.selectOption({ label: 'זכוכית' });
  await setField(page, 'גובה המעקה', '0.95', rail);
  await rail.getByRole('combobox', { name: 'באיזה צד המעקה' }).selectOption('right');
  await wait();
  check(await fieldValue(page, 'גובה המעקה', rail) === '0.95' && await inPlan('[data-rail]').count() === 1, 'the railing can be glass, have its own height and stand on one side');
  await kind.selectOption({ label: 'ללא' });
  await wait();
  check(await inPlan('[data-rail]').count() === 0, 'or there is none');
  await kind.selectOption({ label: 'כבלים' });
  await wait();
  check(await inPlan('[data-rail]').count() === 2, 'and it comes back');

  // ---- how it is built, and light ----
  const build = await open('stair-build');
  await build.getByRole('radio', { name: 'מרחפות' }).click();
  await setField(page, 'עובי המדרגה', '0.1', build);
  check(await fieldValue(page, 'עובי המדרגה', build) === '0.1' && await panel.locator('.stair-looks .on').count() === 0, 'floating steps with a thickness of their own');
  const led = await open('stair-led');
  await led.getByRole('checkbox', { name: /פס לד/ }).click();
  await wait();
  check(await led.locator('input[type=range]').count() >= 1, 'light under the steps has its strength and tone');

  // ---- the levels ----
  const levels = await open('stair-levels');
  check(/המדרגות עולות מ/.test(await levels.innerText()) && await levels.getByTestId('stair-continue').count() === 0, 'the panel says which levels it joins');
  await esc();
  await pick(1);
  check(await inPlan('[data-stair-opening]').count() === 1 && await inPlan('[data-break]').count() === 0 && /ירידה/.test(await inPlan('').first().evaluate((e) => e.closest('svg, div').textContent)), 'the level above shows the opening with the way down');
  const guard = await inPlan('[data-rail]').count();
  check(guard >= 1, `and the railing around it (${guard})`);
  await page.getByRole('button', { name: 'שכפול קומה' }).click();
  await wait(500);
  check(/המדרגות ממשיכות/.test((await page.locator('.toast').allInnerTexts()).join(' ')), 'copying the top level says that the stairs go on to it');
  check(await inPlan('[data-stair-opening]').count() === 1, 'the new level has the opening of the new stair');
  await pick(1);
  check(await inPlan('[data-break]').count() === 1 && await inPlan('[data-stair-opening]').count() === 1, 'the level in between shows one stair going up and one going down');
  if (OUT) await page.screenshot({ path: `${OUT}/stairs-between.png` });

  // ---- a higher ceiling takes along what is above ----
  const high = Number(await fieldValue(page, 'גובה תקרה (נטו)'));
  await setField(page, 'גובה תקרה (נטו)', String(high + 0.2));
  await wait(300);
  check(/הקומות שמעל עלו ב־0.2/.test((await page.locator('.toast').allInnerTexts()).join(' ')), 'a higher ceiling lifts the level above it');
  await page.keyboard.press('Control+z');
  await wait(300);

  // ---- 3D and a section ----
  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForSelector('[data-testid="bld-3d"] canvas', { timeout: 60000 });
  await wait(2500);
  check((await canvasInk(page, '[data-testid="bld-3d"]')) > 0.05, 'the 3D view draws the house with its stairs');
  if (OUT) await page.screenshot({ path: `${OUT}/stairs-3d.png` });
  await page.getByRole('tab', { name: 'חתכים וחזיתות' }).click();
  await wait(900);
  if (OUT) await page.screenshot({ path: `${OUT}/stairs-section.png` });
  await page.getByRole('tab', { name: /טבלאות/ }).click();
  await wait(400);
  const tables = await page.locator('body').innerText();
  check(tables.includes(`2 × ישרות (${risers} רומים)`) && /מעקות/.test(tables), 'the tables count the stairs and the length of the railings');

  // ---- reload ----
  await wait(700);
  await page.reload();
  await page.waitForSelector(`[data-testid="${P}"], .proj-card`);
  if (await page.locator('.proj-card').count()) await page.locator('.proj-card .name').first().click();
  await page.waitForSelector(`[data-testid="${P}"]`);
  await wait(500);
  await pick(0);
  await clickWorld(page, 4000, 4500, P);
  await wait(300);
  check(await panel.count() === 1 && await fieldValue(page, 'רוחב', panel) === '1.2' && /כבלים/.test(await page.getByTestId('stair-rail').locator('summary').innerText()) && /דולקת/.test(await page.getByTestId('stair-led').locator('summary').innerText()), 'after a reload the stair has its width, railing and light');

  // ---- a project from an older version ----
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'שמירת קובץ פרויקט לגיבוי' }).click()]);
  await dl.saveAs('out/v61-stairs.archicut');
  const pf = JSON.parse(fs.readFileSync('out/v61-stairs.archicut', 'utf8')), bd = pf.projects[0].data;
  check(bd.stairs.length === 2 && bd.stairs.every((s) => s.build === 'float' && s.rail.kind === 'cables' && s.led.on), 'the project file holds both stairs');
  pf.projects[0].name = 'מדרגות מגרסה קודמת';
  bd.stairs = bd.stairs.map(({ build, tread, treadFin, bodyFin, rail: r, led: l, cutLine, form, sweep, radius, closed, ...old }) => old);
  fs.writeFileSync('out/v5-stairs.archicut', JSON.stringify(pf));
  await page.goto(BASE);
  await page.waitForSelector('.proj-card');
  await page.locator('input[type=file][accept*=archicut]').setInputFiles('out/v5-stairs.archicut');
  await wait(900);
  await page.locator('.proj-card .name', { hasText: 'מדרגות מגרסה קודמת' }).first().click();
  await page.waitForSelector(`[data-testid="${P}"]`);
  await wait(500);
  await pick(0);
  await clickWorld(page, 4000, 4500, P);
  await wait(300);
  check(/מדרגות מגרסה קודמת\./.test(await panel.innerText()) && await inPlan('[data-break]').count() === 0 && await inPlan('[data-rail]').count() === 0, 'stairs of an older version look as they did');
  await panel.getByTestId('look-marble').click();
  await wait(300);
  check(await inPlan('[data-break]').count() === 1 && await inPlan('[data-rail]').count() === 2 && await fieldValue(page, 'רוחב', panel) === '1.2', 'choosing a look gives them steps, a railing and the cut line, in the same size');

  await browser.close();
  done(errors);
})().catch((e) => { console.log('FAIL ' + String(e.stack || e).slice(0, 900)); process.exit(1); });
