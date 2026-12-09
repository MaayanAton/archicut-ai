// Version 5.0 in a real browser: a click on a room's floor selects it (also under a ceiling lamp) and each room gets
// its own flooring and laying direction; a kitchen worktop changed to a marble slab keeps its sink, with a tap placed
// on the worktop (not on the wall cabinets), its finish and style changed with preview cards, and undo / redo; a wall
// that runs past two rooms designed per room from a click on its side; a dome roof chosen from the roof forms and
// shown in 3D and in a section; a curtain from the library with its fabric options and style switch; everything kept
// after a refresh and in the project file.
const fs = require('fs');
const { check, start, done } = require('./lib.cjs');
const { clickWorld, canvasInk } = require('./site_lib.cjs');

const P = 'bld-plan';
const tool = (page, name) => page.locator('.toolbar').getByRole('button', { name, exact: true }).click();
const aside = (page) => page.locator('aside').first();
const toastText = async (page) => (await page.locator('.toast').allInnerTexts()).join(' ');
const esc = async (page) => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(150); };
async function pickMaterial(scope, query, label) {
  const open = scope.getByRole('button', { name: 'בחירת חומר' });
  if (await open.count()) await open.first().click();
  await scope.getByRole('textbox', { name: /חיפוש חומר/ }).first().fill(query);
  await scope.locator('.mat-item', { hasText: label }).first().click();
}
async function libPlace(page, query, label, x, y) {
  await tool(page, 'ריהוט');
  await page.getByRole('textbox', { name: 'חיפוש רהיטים' }).fill(query);
  await page.locator('.lib-item', { hasText: label }).first().click();
  await clickWorld(page, x, y, P);
  await page.waitForTimeout(200);
}

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(15000);

  // ---- a 10 × 8 m house with two rooms: a living room and a kitchen ----
  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('button', { name: /תכנון מבנים ועיצוב פנים/ }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'בית חדש במידות חוץ' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'רוחב (מזרח–מערב)' }).fill('10');
  await dlg.getByRole('textbox', { name: 'עומק (צפון–דרום)' }).fill('8');
  await dlg.getByRole('button', { name: 'יצירה' }).click();
  await page.waitForTimeout(400);
  await esc(page);
  await tool(page, 'קירות');
  await clickWorld(page, 5000, 0, P);
  await clickWorld(page, 5000, 8000, P);
  await esc(page);
  await tool(page, 'חדר');
  await clickWorld(page, 2500, 4000, P);
  await tool(page, 'חדר');
  await clickWorld(page, 7500, 4000, P);
  await page.waitForTimeout(250);
  await esc(page);
  for (const [x, name] of [[2500, 'סלון'], [7500, 'מטבח']]) {
    await clickWorld(page, x, 4000, P);
    await page.waitForTimeout(250);
    await aside(page).getByRole('textbox', { name: 'שם החדר' }).fill(name);
    await esc(page);
  }

  // ---- 1. flooring: a click on the floor selects the room, also under a ceiling lamp ----
  await libPlace(page, 'מנורת תקרה צמודה', 'מנורת תקרה צמודה', 2500, 4000);
  await esc(page);
  await clickWorld(page, 3100, 4500, P);
  await page.waitForTimeout(300);
  check(await page.getByTestId('picker-floor').count() === 1 && (await aside(page).getByRole('textbox', { name: 'שם החדר' }).inputValue().catch(() => '')) === 'סלון', 'a click on the living-room floor beside the ceiling lamp selects the room and shows its floor first');
  await esc(page);
  await clickWorld(page, 2500, 4000, P);
  await page.waitForTimeout(300);
  check(/מנורת תקרה/.test(await aside(page).innerText()), 'a click on the lamp itself selects the lamp');
  await page.getByTestId('floor-below').click();
  await page.waitForTimeout(300);
  check(await page.getByTestId('picker-floor').count() === 1, '"select the floor below" goes from the lamp to the room floor');
  const fp = page.getByTestId('picker-floor');
  await pickMaterial(fp, 'אלון', 'אלון טבעי');
  await page.waitForTimeout(250);
  await fp.getByRole('radio', { name: 'לרוחב' }).or(fp.getByRole('button', { name: 'לרוחב' })).first().click();
  await page.waitForTimeout(250);
  check(/אלון טבעי/.test(await fp.innerText()), 'the living room floor is natural oak');
  await esc(page);
  await clickWorld(page, 7500, 3000, P);
  await page.waitForTimeout(300);
  await pickMaterial(page.getByTestId('picker-floor'), 'אריח לבן', 'אריח לבן');
  await page.waitForTimeout(250);
  check(/אריח לבן/.test(await page.getByTestId('picker-floor').innerText()), 'the kitchen floor is a white tile (its own floor)');
  await esc(page);
  // the floors list (nothing selected) opens a room's floor
  const rows = page.getByTestId('floor-row');
  check(await rows.count() >= 2, `the floors list shows every room (${await rows.count()})`);
  await rows.filter({ hasText: 'סלון' }).first().click();
  await page.waitForTimeout(300);
  check(/אלון טבעי/.test(await page.getByTestId('picker-floor').innerText().catch(() => '')), 'choosing the living room in the floors list opens its floor');
  await esc(page);

  // ---- 2. kitchen: a marble worktop keeps its sink; a tap on the worktop ----
  await libPlace(page, 'מטבח ישר', 'מטבח ישר', 7500, 7350);
  await esc(page);
  await clickWorld(page, 6200, 7400, P);
  await page.waitForTimeout(300);
  check(/מטבח ישר/.test(await aside(page).innerText()), 'the kitchen run is selected');
  const top = aside(page).locator('.zone-row').nth(1);
  await top.getByRole('button', { name: 'עריכה' }).click();
  const tp = page.getByTestId('picker-slot-1');
  await tp.getByRole('button', { name: 'בחירת חומר' }).click();
  const chips = (await tp.locator('[role=tab]').allInnerTexts()).join(' ');
  check(['שיש', 'קוורץ', 'גרניט', 'דקטון', 'פורצלן', 'בטון מוחלק'].every((c) => chips.includes(c)), `the worktop picker offers marble, quartz, granite, Dekton, porcelain and concrete (${chips})`);
  await tp.locator('[role=tab]', { hasText: /^שיש$/ }).click();
  await tp.locator('.mat-item', { hasText: 'עורקים זהובים' }).first().click();
  await page.waitForTimeout(300);
  await tp.locator('[role=radiogroup][aria-label^="ברק"] [role=radio]', { hasText: /^מט$/ }).click();
  await page.waitForTimeout(250);
  check(/עורקים זהובים/.test(await top.innerText()), 'the worktop is now white marble with gold veins');
  await esc(page);
  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForTimeout(1500);
  const ink1 = await canvasInk(page, '[data-testid="bld-3d"]');
  if (process.env.SHOT) await page.screenshot({ path: 'out/v5-3d-kitchen.png' });
  check(ink1 > 0.05, `the kitchen draws in 3D after the worktop change (${ink1.toFixed(2)})`);
  await page.getByRole('tab', { name: /תוכנית/ }).first().click();
  await page.waitForTimeout(400);
  await libPlace(page, 'ברז נשלף', 'ברז נשלף', 8200, 7500);
  check(/הונח על "מטבח ישר"/.test(await toastText(page)), 'the pull-out tap is placed on the kitchen');
  await esc(page);
  await clickWorld(page, 8200, 7500, P);
  await page.waitForTimeout(300);
  const elev = await aside(page).getByRole('textbox', { name: 'גובה מהרצפה' }).inputValue().catch(() => '?');
  check(/ברז נשלף/.test(await aside(page).innerText()) && Number(elev) > 0.85 && Number(elev) < 0.95, `the tap stands on the worktop, not on the wall cabinets (${elev} m)`);
  check(await page.getByTestId('family-cards').locator('.fam-card svg').count() >= 10, 'tap styles are shown as preview pictures');
  await page.getByTestId('finish-swatches').locator('[data-mat="black-matte"]').click();
  await page.waitForTimeout(250);
  check(await page.getByTestId('finish-swatches').locator('[data-mat="black-matte"]').getAttribute('aria-checked') === 'true', 'the tap finish is matte black');
  await page.getByTestId('family-cards').locator('[data-kind="tap-arc"]').click();
  await page.waitForTimeout(250);
  check(await page.getByTestId('family-cards').locator('[data-kind="tap-arc"]').getAttribute('aria-checked') === 'true', 'the tap is switched to the tall rounded style');
  check(await page.getByTestId('finish-swatches').locator('[data-mat="black-matte"]').getAttribute('aria-checked') === 'true', 'switching the style keeps the finish');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  check(await page.getByTestId('family-cards').locator('[data-kind="tap-pullout"]').getAttribute('aria-checked').catch(() => '') === 'true', 'undo brings back the pull-out tap');
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(300);
  check(await page.getByTestId('family-cards').locator('[data-kind="tap-arc"]').getAttribute('aria-checked').catch(() => '') === 'true', 'redo makes it the tall rounded tap again');
  await esc(page);

  // ---- 3. a wall surface per room: the south wall runs past the living room and the kitchen ----
  await clickWorld(page, 2500, 215, P);
  await page.waitForTimeout(300);
  check(await page.getByTestId('surface-panel').count() === 1 && /הצד הפונה אל סלון/.test(await page.getByTestId('surface-head').innerText()), 'a click on the inner side of the south wall chooses the living-room part of it');
  const sp = page.getByTestId('picker-surface');
  await sp.locator('[role=tab]', { hasText: /^טפט$/ }).click();
  await sp.locator('.mat-item', { hasText: 'טפט ורדים קטנים' }).first().click();
  await page.waitForTimeout(300);
  const surf = async () => page.getByTestId('surface-row').evaluateAll((els) => els.map((e) => `${e.innerText.split('\n')[0]}=${e.querySelector('[title]')?.getAttribute('title')}`));
  const s1 = await surf();
  check(s1.some((x) => /סלון=wp-roses/.test(x)) && s1.some((x) => /מטבח=paint/.test(x)) && s1.some((x) => /החיצוני/.test(x) && !/wp-roses/.test(x)), `only the living-room part got the wallpaper (${s1.join(' | ')})`);
  await esc(page);

  // ---- 4. a dome roof ----
  await tool(page, 'גג');
  for (const [x, y] of [[0, 0], [10000, 0], [10000, 8000], [0, 8000]]) await clickWorld(page, x, y, P);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  await esc(page);
  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForTimeout(1800);
  if (process.env.SHOT) await page.screenshot({ path: 'out/v5-3d-roof.png' });
  const cv = await page.locator('[data-testid="bld-3d"] canvas').first().boundingBox();
  let roof = false;
  for (const [fx, fy] of [[0.5, 0.3], [0.45, 0.35], [0.55, 0.35], [0.5, 0.4], [0.4, 0.3], [0.6, 0.3], [0.5, 0.45]]) {
    await page.mouse.click(cv.x + cv.width * fx, cv.y + cv.height * fy);
    await page.waitForTimeout(350);
    if (await page.getByTestId('roof-forms').count()) { roof = true; break; }
  }
  check(roof, 'a click on the roof in 3D selects it and shows the roof forms');
  if (roof) {
    await page.getByTestId('roof-forms').getByRole('radio', { name: 'כיפה' }).click();
    await page.waitForTimeout(800);
    check(await page.getByTestId('roof-forms').getByRole('radio', { name: 'כיפה' }).getAttribute('aria-checked') === 'true', 'the roof is now a dome');
    check(await canvasInk(page, '[data-testid="bld-3d"]') > 0.05, 'the dome roof draws in 3D');
  }
  await esc(page);
  await page.getByRole('tab', { name: 'חתכים וחזיתות' }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'חזית דרומית' }).first().click();
  await page.waitForTimeout(800);
  if (process.env.SHOT) await page.screenshot({ path: 'out/v5-sections.png' });
  const secShapes = await page.locator('[data-testid="bld-section"]').evaluate((h) => Math.max(0, ...[...h.querySelectorAll('svg')].map((s) => s.querySelectorAll('path, polygon, polyline').length)));
  const secText = await page.locator('[data-testid="bld-section"]').innerText();
  check(secShapes > 20 && /\+6\.80/.test(secText), `the south elevation draws the building with its dome roof (${secShapes} shapes, top +6.80)`);

  // ---- 5. a curtain: fabric options and style switch ----
  await page.getByRole('tab', { name: /תוכנית/ }).first().click();
  await page.waitForTimeout(400);
  await libPlace(page, 'שיפון', 'וילון שיפון שקוף', 2500, 7600);
  await esc(page);
  await clickWorld(page, 2500, 7600, P);
  await page.waitForTimeout(300);
  check(/וילון שיפון שקוף/.test(await aside(page).innerText()), 'the chiffon curtain is placed and selected');
  check(Number(await page.locator('[data-opt="clear"]').inputValue()) >= 60, 'its fabric is see-through (from the chiffon)');
  await page.locator('[data-opt="folds"]').fill('12');
  await page.waitForTimeout(200);
  check(/12 קפלים למטר/.test(await page.getByTestId('furn-options').innerText()), 'the fold density follows the slider');
  await page.getByTestId('family-cards').locator('[data-kind="curtain-double"]').click();
  await page.waitForTimeout(300);
  check(/וילון כפול/.test(await aside(page).innerText()) && await page.locator('[data-opt="open"]').count() === 1 && await aside(page).locator('.zone-row').count() === 3, 'switching to the double curtain shows its layers and the opening option');
  await page.locator('[data-opt="open"]').fill('40');
  await page.waitForTimeout(200);
  await esc(page);
  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForTimeout(1500);
  const ink3 = await canvasInk(page, '[data-testid="bld-3d"]');
  if (process.env.SHOT) await page.screenshot({ path: 'out/v5-3d-curtains.png' });
  check(ink3 > 0.05, `the curtains draw in 3D (${ink3.toFixed(2)})`);

  // ---- 6. kept after a refresh and in the project file ----
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForTimeout(1500);
  if (await page.locator('.proj-card').count()) {
    const names = await page.locator('.proj-card .name').allInnerTexts();
    const mine = names.find((n) => /מבנה|תכנון/.test(n) && !/הדגמה/.test(n));
    await page.locator('.proj-card .name', { hasText: mine }).first().click();
    await page.waitForTimeout(800);
  }
  if (await page.getByRole('tab', { name: /תוכנית/ }).count()) await page.getByRole('tab', { name: /תוכנית/ }).first().click();
  await page.waitForTimeout(400);
  await clickWorld(page, 8200, 7500, P);
  await page.waitForTimeout(300);
  check(/ברז גבוה מעוגל/.test(await aside(page).innerText()) && await page.getByTestId('finish-swatches').locator('[data-mat="black-matte"]').getAttribute('aria-checked').catch(() => '') === 'true', 'after a refresh the tap is still the tall rounded one in matte black');
  await esc(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'שמירת קובץ פרויקט לגיבוי' }).click()]);
  await dl.saveAs('out/v5.archicut');
  const pf = JSON.parse(fs.readFileSync('out/v5.archicut', 'utf8'));
  const bd = pf.projects[0].data;
  const living = bd.rooms.find((r) => r.name === 'סלון'), kitchenRoom = bd.rooms.find((r) => r.name === 'מטבח');
  check(pf.version === 3 && living?.floor?.material === 'oak-natural' && living.floor.angle === 90 && kitchenRoom?.floor?.material === 'tile-white', 'the file keeps a floor per room and the laying direction');
  const run = bd.furniture.find((f) => f.kind === 'kitchen-straight');
  check(run?.mats?.[1] === 'sl-calacatta-gold' && run?.fins?.[1]?.rough === 0.9, `(${JSON.stringify(run?.mats)} ${JSON.stringify(run?.fins)}) the file keeps the marble worktop and its matte finish`);
  check(bd.furniture.some((f) => f.kind === 'tap-arc' && f.mats?.[0] === 'black-matte'), 'the file keeps the tap style and finish');
  check(bd.furniture.some((f) => f.kind === 'curtain-double' && f.opt?.open === 40 && f.opt?.folds === 12), 'the file keeps the curtain type, opening and folds');
  check(bd.walls.some((w) => (w.zones || []).some((z) => z.seg && z.room && z.finish?.material === 'wp-roses')), 'the file keeps the wall surface of the living room');
  check(!roof || bd.roofs.some((r) => r.form === 'dome' && r.shape === 'flat'), 'the file keeps the dome roof (and a plain shape for older versions)');

  done(errors);
  await browser.close();
})();
