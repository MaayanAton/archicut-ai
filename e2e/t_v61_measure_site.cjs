// Version 6.1 measurements in a site project, in a real browser: distances, whole surfaces, items and ground slopes in the
// plan, exact numbers that change the elements, centimetres, a section, show and hide, a sheet with PDF, and a reload.
// Then the garden of a house: its distances from the plot, and measurements that its plan and its sheet show too.
const { check, start, done, openProject } = require('./lib.cjs');
const { clickWorld, setField, viewOf, planIds } = require('./site_lib.cjs');
const { execFileSync } = require('child_process');
const OUT = process.env.SHOTS || '';
const P = 'site-plan', S = 'site-section';

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(8000);
  const side = () => page.locator('aside.site-panel');
  const tool = (name) => page.locator('.toolbar').first().getByRole('button', { name, exact: true }).click();
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/${n}.png` }); };
  const panel = page.getByTestId('measure-panel'), values = () => page.getByTestId('measure-values').innerText().then((t) => t.replace(/\s+/g, ' '));
  const kind = (name) => panel.getByRole('radio', { name, exact: true }).click();
  const rows = () => page.getByTestId('measure-list').locator('.measure-row').evaluateAll((l) => l.map((e) => e.querySelector('.main').innerText.replace(/\s+/g, ' ').replace(/\u200e/g, '').trim()));
  const drawn = (id = P) => page.locator(`[data-testid="${id}"] [data-measure]:not([data-measure="draft"])`);
  const hover = async (x, y, id = P) => { const v = await viewOf(page, id), p = v.toScreen(x, y); await page.mouse.move(p.x, p.y); await page.waitForTimeout(60); };
  const place = async (name, pts, end) => {
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await side().getByRole('textbox', { name: 'חיפוש בספרייה' }).fill(name);
    await side().locator('.lib-item').filter({ hasText: new RegExp(`^${name}$`) }).first().click();
    for (const [x, y] of pts) await clickWorld(page, x, y);
    if (end) await page.keyboard.press('Enter');
    await page.waitForTimeout(120);
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  };
  const row = (i) => panel.locator('.measure-row .main').nth(i).click();

  // A plot of 40 × 30 m with a lawn, a bench and a wall, on ground that rises 5 % to the east.
  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('button', { name: /תכנון אדריכלי ומתחמים/ }).click();
  await page.getByRole('button', { name: 'מגרש מלבני במידות' }).click();
  const dlg = page.getByRole('dialog', { name: 'מגרש מלבני במידות' });
  await dlg.getByRole('textbox', { name: 'רוחב (לאורך X)' }).fill('40');
  await dlg.getByRole('textbox', { name: 'עומק (לאורך Y)' }).fill('30');
  await dlg.getByRole('button', { name: 'יצירת המגרש' }).click();
  await page.waitForTimeout(400);
  await place('מדשאה', [[5000, 5000], [15000, 5000], [15000, 12000], [5000, 12000]], true);
  await place('ספסל', [[22000, 8000]]);
  await place('קיר', [[5000, 20000], [17000, 20000]], true);
  await page.getByRole('tab', { name: /טופוגרפיה/ }).click();
  await side().getByRole('button', { name: /נקודת גובה/ }).click();
  for (const [x, y, z] of [[0, 0, 0], [0, 30000, 0], [40000, 0, 2], [40000, 30000, 2]]) {
    await clickWorld(page, x, y);
    const h = page.getByRole('dialog', { name: 'נקודת גובה' });
    await h.getByRole('textbox', { name: 'גובה (מפלס)' }).fill(String(z));
    await h.getByRole('button', { name: 'הוספה' }).first().click();
    await page.waitForTimeout(150);
  }
  await page.getByRole('tab', { name: /תוכנית/ }).first().click();
  await page.waitForTimeout(300);
  check((await planIds(page)).length === 4, 'a plot with a lawn, a bench and a wall');

  // ---- the plan ----
  await page.keyboard.press('m');
  check(await panel.count() === 1 && await panel.getByRole('radio', { name: 'מרחק' }).getAttribute('aria-checked') === 'true', 'M opens the measuring tool');
  await clickWorld(page, 15080, 8000); await hover(20980, 8000);
  check(/מרחק/.test(await page.getByTestId('measure-live').innerText()), 'the distance is shown while measuring');
  await clickWorld(page, 21080, 8000);
  check((await rows())[0] === 'מרחק 6.1 מ׳', `a distance from the lawn to the bench snaps to their edges (${(await rows())[0]})`);
  await kind('משטח שלם');
  await clickWorld(page, 9000, 9000);
  check((await rows())[1] === 'מדשאה 70 מ״ר', `a whole surface gives its area (${(await rows())[1]})`);
  await kind('פריט');
  await clickWorld(page, 11000, 20000);
  check((await rows())[2] === 'קיר 12', `an item gives its sizes (${(await rows())[2]})`);
  await kind('שיפוע');
  await clickWorld(page, 20000, 25000); await clickWorld(page, 30000, 25000);
  check((await rows())[3] === 'שיפוע 5%', `the slope of the ground (${(await rows())[3]})`);
  await kind('זווית');
  await clickWorld(page, 5000, 5000); await clickWorld(page, 15000, 5000); await clickWorld(page, 5000, 12000);
  check((await rows())[4] === 'זווית 90°', `an angle (${(await rows())[4]})`);
  await shot('measure-site');

  // ---- a number that is typed changes the site ----
  await row(0);
  check(/הפרש גובה בקרקע \+0\.\d+ מ׳/.test((await values()).replace(/\u200e/g, '')), `a distance tells how much the ground rises (${await values()})`);
  check(/הפריט זז/.test(await page.getByTestId('measure-change').innerText()), 'the panel says what a typed number changes');
  await setField(page, 'מידה מדויקת', '4.25');
  check(/^מרחק 4\.25 מ׳/.test(await values()), `typing 4.25 brings the bench to exactly 4.25 m (${await values()})`);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  check(/^מרחק 6\.1 מ׳/.test(await values()), 'one undo returns the bench and the number');
  await page.getByRole('textbox', { name: 'שם המדידה' }).fill('מהדשא לספסל');
  await page.getByRole('textbox', { name: 'שם המדידה' }).blur();
  await page.keyboard.press('m');
  await panel.getByRole('radio', { name: 'ס״מ' }).click();
  check((await rows())[0] === 'מהדשא לספסל 610 ס״מ', `the whole project turns to centimetres (${(await rows())[0]})`);
  await kind('מרחק');
  await clickWorld(page, 5000, 14000); await hover(9000, 14000);
  await page.keyboard.type('333');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  check((await rows())[5] === 'מרחק 333 ס״מ', `a typed length is exact (${(await rows())[5]})`);
  await page.keyboard.press('Escape');

  // ---- choosing and deleting with the pointer ----
  check(await panel.count() === 0, 'Escape ends the tool');
  await clickWorld(page, 6500, 14000);
  check(await page.getByTestId('site-measure').count() === 1, 'a click on a dimension chooses it');
  await page.keyboard.press('Delete');
  await page.waitForTimeout(150);
  check(await drawn().count() === 5 && (await planIds(page)).length === 4, 'Delete removes the measurement and nothing else');

  // ---- a section ----
  await page.getByRole('tab', { name: /חתכים/ }).click();
  await page.getByRole('button', { name: 'קו חתך חדש' }).click();
  await clickWorld(page, 10000, 2000); await clickWorld(page, 10000, 28000);
  await page.waitForTimeout(500);
  await tool('מדידות');
  check(await panel.count() === 1 && await panel.getByRole('radio', { name: 'שיפוע' }).count() === 0, 'a section offers the kinds that fit it');
  await kind('פריט');
  await clickWorld(page, 18000, 1000, S);
  check(/^קיר/.test((await rows())[0] ?? ''), `an item in a section (${(await rows())[0]})`);
  await kind('מרחק');
  const z = 500; // the ground at x = 10 m
  await clickWorld(page, 17800, z, S); await clickWorld(page, 17800, z + 1200, S);
  const wallH = (await rows())[1];
  check(/^מרחק \d+(\.\d)? ס״מ$/.test(wallH), `the height of the wall in the section (${wallH})`);
  await shot('measure-site-section');
  await row(1);
  if (await page.getByTestId('measure-change').count()) {
    await setField(page, 'מידה מדויקת', '150');
    check(/150 ס״מ/.test(await values()), `typing a height in the section changes the wall (${await values()})`);
  } else check(false, 'the height of the wall can be typed in the section');
  await page.keyboard.press('Escape');

  // ---- the 3D view: the ground and a wall ----
  await page.getByRole('tab', { name: /תלת/ }).click();
  const canvas = page.locator('[data-testid="site-3d"] canvas'), card = page.getByTestId('ruler-card'), sizes = async () => (await page.getByTestId('ruler-values').innerText()).replace(/\s+/g, ' ').trim();
  await canvas.waitFor();
  await page.waitForFunction(() => document.querySelector('[data-testid="site-3d"] canvas')?.dataset.vp, null, { timeout: 20000 });
  await page.waitForTimeout(800);
  const px = async (x, y, h) => {
    const [m, b] = await Promise.all([canvas.getAttribute('data-vp'), canvas.boundingBox()]);
    const e = m.split(' ').map(Number), f = (r) => e[r] * x + e[4 + r] * y + e[8 + r] * h + e[12 + r], w = f(3);
    return { x: b.x + ((f(0) / w + 1) / 2) * b.width, y: b.y + ((1 - f(1) / w) / 2) * b.height };
  };
  const click3 = async (x, y, h, dx = 0, dy = 0) => { const p = await px(x, y, h); await page.mouse.move(p.x + dx, p.y + dy); await page.waitForTimeout(140); await page.mouse.click(p.x + dx, p.y + dy); await page.waitForTimeout(160); };
  await page.keyboard.press('m');
  check(await card.isVisible(), 'M opens the ruler of the 3D view of a site');
  await click3(5000, 5000, 250, 4, -3); await click3(15000, 5000, 750, -4, -3);
  check(/^מרחק 1001\.2 ס״מ מרחק אופקי 1000 ס״מ הפרש גובה 50 ס״מ$/.test(await sizes()), `along the edge of a lawn on a slope (${await sizes()})`);
  // (From a little farther: the card of the ruler covers that end of the wall.)
  await page.mouse.move(700, 560); for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(120); } await page.waitForTimeout(700);
  await click3(5000, 19900, 1750, 0, 1); await click3(17000, 19900, 2350, 0, 1);
  check(/^מרחק 1201\.5 ס״מ מרחק אופקי 1200 ס״מ הפרש גובה 60 ס״מ$/.test(await sizes()), `the top of a wall that follows the ground (${await sizes()})`);
  await shot('measure-site-3d');
  await page.keyboard.press('Escape');
  check(await card.count() === 0, 'Escape leaves the ruler');

  // ---- hide and show, a sheet and PDF ----
  await page.getByRole('tab', { name: /תוכנית/ }).first().click();
  await page.keyboard.press('m');
  await panel.getByLabel('הצגת המידות (בשרטוט, בגיליונות ובהדפסה)').uncheck();
  await page.waitForTimeout(150);
  check(await drawn().count() === 0, 'one check hides every measurement');
  await panel.getByLabel('הצגת המידות (בשרטוט, בגיליונות ובהדפסה)').check();
  await page.waitForTimeout(150);
  check(await drawn().count() === 5, 'and shows them again');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: /גיליונות/ }).click();
  await page.getByRole('button', { name: /גיליון אוטומטי/ }).first().click();
  await page.getByTestId('sheet-preview').waitFor();
  await page.waitForTimeout(900);
  const on = async () => new Set(await page.getByTestId('sheet-preview').locator('text').evaluateAll((l) => l.map((e) => e.textContent)));
  const t = await on();
  check(t.has('מהדשא לספסל 610') && t.has('150'), 'the sheet has the measurements of the plan and of the section, in centimetres');
  await shot('measure-site-sheet');
  const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('button', { name: 'PDF', exact: true }).click()]);
  await pdf.saveAs('out/measure-site.pdf');
  const words = execFileSync('pdftotext', ['-raw', 'out/measure-site.pdf', '-']).toString();
  check(/\b610\b/.test(words) && /\b150\b/.test(words), 'the numbers are in the PDF');

  // ---- saving and loading ----
  await page.waitForTimeout(1200);
  const name = await page.locator('.project-name, input[aria-label="שם הפרויקט"]').first().evaluate((e) => e.value ?? e.textContent).catch(() => '');
  await page.reload();
  await page.waitForTimeout(600);
  if (!await page.getByTestId(P).count() && !await page.locator('.site-tab').count()) await openProject(page, name);
  await page.getByRole('tab', { name: /תוכנית/ }).first().click();
  await page.waitForTimeout(400);
  await page.keyboard.press('m');
  check(JSON.stringify(await rows()) === JSON.stringify(['מהדשא לספסל 610 ס״מ', 'מדשאה 70 מ״ר', (await rows())[2], 'שיפוע 5%', 'זווית 90°']), `after a reload everything is there (${(await rows()).join(', ')})`);
  // ---- the garden of a house: a plot of 18 × 18 m, a house of 10 × 8 m ----
  await openProject(page, 'הדגמה: בית פרטי דו־קומתי');
  await page.getByRole('tab', { name: /פיתוח שטח/ }).click();
  await page.waitForTimeout(400);
  await page.getByTestId('yard-make').click();
  await page.waitForTimeout(900);
  await page.keyboard.press('m');
  await panel.getByLabel('מרחקי הבית מגבולות המגרש').check();
  await page.waitForTimeout(200);
  const gap = (await page.getByTestId('plot-dims').locator('text').evaluateAll((l) => [...new Set(l.map((e) => `${e.textContent}@${Math.round(e.getBoundingClientRect().x)}`))].map((t) => t.split('@')[0]))).sort();
  check(gap.join(' ') === '4 4 4 6', `one check shows how far the house is from every side of its plot (${gap.join(' ')})`);
  await clickWorld(page, -3960, 6800); await hover(-60, 6800); await clickWorld(page, -40, 6800);
  check((await rows())[0] === 'מרחק 4 מ׳', `a distance from the plot to a wall of the house (${(await rows())[0]})`);
  check(await panel.getByRole('radio', { name: 'שיפוע' }).count() === 0, 'the level ground of a garden has no slopes to measure');
  await kind('משטח שלם');
  await clickWorld(page, 12500, 4000);
  check((await rows())[1] === 'מדשאה 324 מ״ר', `the lawn of the garden (${(await rows())[1]})`);
  await clickWorld(page, 5000, 4000);
  check(await panel.locator('.measure-row').count() === 3, `a room of the house is measured in the garden too (${(await rows())[2]})`);
  await shot('measure-yard');
  await row(0);
  await page.getByRole('radio', { name: /גבול/ }).first().click();
  await setField(page, 'מידה מדויקת', '5');
  await page.waitForTimeout(200);
  const now = await page.getByTestId('plot-dims').locator('text').evaluateAll((l) => l.map((e) => e.textContent));
  check(/^מרחק 5 מ׳/.test(await values()) && now.includes('5'), `typing 5 moves the side of the plot (${await values()})`);
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'תוכנית' }).first().click();
  await page.waitForTimeout(700);
  check(await page.getByTestId('yard-dims').locator('[data-measure]').count() === 3, 'the plan of the house shows them with the garden');
  await shot('measure-yard-plan');
  await page.getByRole('tab', { name: /גיליונות/ }).click();
  await page.getByRole('button', { name: /גיליון סביבה/ }).first().click();
  await page.getByTestId('bsheet-preview').waitFor();
  await page.getByTestId('bsheet-preview').getByTestId('yard-dims').first().waitFor({ timeout: 40000 });
  const top = await page.getByTestId('bsheet-preview').getByTestId('yard-dims').first().locator('text').evaluateAll((l) => l.map((e) => e.textContent));
  check(top.includes('5') && top.includes('6') && top.includes('342 מ״ר'), `and so does the sheet of the surroundings (${[...new Set(top)].join(' | ')})`);
  await shot('measure-yard-sheet');
  await page.waitForTimeout(900);
  await openProject(page, 'הדגמה: בית פרטי דו־קומתי');
  await page.getByRole('tab', { name: /פיתוח שטח/ }).click();
  await page.waitForTimeout(600);
  await page.keyboard.press('m');
  check(/^מרחק 5 מ׳,מדשאה 342 מ״ר/.test(String(await rows())) && await panel.getByLabel('מרחקי הבית מגבולות המגרש').isChecked(), `after opening the project again they are there (${(await rows()).join(', ')})`);

  done(errors);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
