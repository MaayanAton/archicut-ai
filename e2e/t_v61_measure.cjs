// Version 6.1 measurements in a real browser: every kind in the plan, snapping, typed lengths in metres and centimetres,
// a dimension that follows and moves a wall, automatic dimensions, sections and elevations, show and hide, a sheet with
// PDF and print, undo and a reload.
const { check, start, done } = require('./lib.cjs');
const { clickWorld, setField, fieldValue, viewOf } = require('./site_lib.cjs');
const { execFileSync } = require('child_process');
const OUT = process.env.SHOTS || '';
const P = 'bld-plan', S = 'bld-section';

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => { localStorage.setItem('archicut-6-quality', 'performance'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  const tool = (name) => page.locator('.toolbar').first().getByRole('button', { name, exact: true }).click();
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/${n}.png` }); };
  const panel = page.getByTestId('measure-panel');
  const kind = (name) => panel.getByRole('radio', { name, exact: true }).click();
  const rows = () => page.getByTestId('measure-list').locator('.measure-row').evaluateAll((l) => l.map((e) => e.querySelector('.main').innerText.replace(/\s+/g, ' ').trim()));
  const drawn = (id = P) => page.locator(`[data-testid="${id}"] [data-measure]:not([data-measure="draft"])`);
  const texts = (id = P) => page.locator(`[data-testid="${id}"] text`).evaluateAll((l) => [...new Set(l.map((e) => e.textContent))]);
  const hoverWorld = async (x, y, id = P) => { const v = await viewOf(page, id), p = v.toScreen(x, y); await page.mouse.move(p.x, p.y); await page.waitForTimeout(60); };

  // A 10 × 6 m house, a partition and a window.
  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('button', { name: /תכנון מבנים ועיצוב פנים/ }).click();
  await page.getByRole('button', { name: 'בית חדש במידות חוץ' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'רוחב (מזרח–מערב)' }).fill('10');
  await dlg.getByRole('textbox', { name: 'עומק (צפון–דרום)' }).fill('6');
  await dlg.getByRole('button', { name: 'יצירה' }).click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await tool('קירות');
  await clickWorld(page, 4000, 125, P);
  await hoverWorld(4000, 3000);
  await page.keyboard.type('5.75');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await tool('חלון');
  await clickWorld(page, 2000, 125, P);
  await page.keyboard.press('Escape');

  // ---- the plan ----
  await page.keyboard.press('m');
  check(await panel.count() === 1 && await panel.getByRole('radio', { name: 'מרחק' }).getAttribute('aria-checked') === 'true', 'M opens the measuring tool');
  await hoverWorld(260, 3000);
  await clickWorld(page, 260, 3000, P);
  await hoverWorld(3880, 3030);
  check(await page.getByTestId('measure-live').count() === 1, 'the panel shows the distance while measuring');
  await clickWorld(page, 3880, 3030, P);
  check((await rows())[0] === 'מרחק 3.65 מ׳' && await drawn().count() === 1, `a distance between two walls snaps to their faces (${(await rows())[0]})`);
  await kind('רצף מידות');
  for (const [x, y] of [[125, 250], [4000, 250], [9875, 250]]) await clickWorld(page, x + (x < 200 ? 120 : 0), y + 800, P);
  await page.keyboard.press('Enter');
  check(/^רצף מידות 9\.\d+ מ׳$/.test((await rows())[1]), `a chain has every part and the total (${(await rows())[1]})`);
  await kind('חדר שלם');
  await clickWorld(page, 6950, 2960, P); // (On the room's name.)
  check((await rows())[2] === 'חלל המבנה 31.07 מ״ר', `a room gives its area (${(await rows())[2]})`);
  check((await texts()).some((t) => /^היקף 22\.\d+ מ׳$/.test(t)), 'and its perimeter in the drawing');
  const inRoom = await page.locator(`[data-testid="${P}"] text`).evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return [e.textContent, r.left, r.top, r.right, r.bottom]; }).filter(([t, x, y], i, l) => /חלל המבנה|מ״ר|היקף/.test(t) && l.findIndex((b) => b[0] === t && Math.hypot(b[1] - x, b[2] - y) < 3) === i)); // (Each is written twice, over its own halo.)
  const over = inRoom.flatMap((a, i) => inRoom.slice(i + 1).filter((b) => a[1] < b[3] - 1 && b[1] < a[3] - 1 && a[2] < b[4] - 2 && b[2] < a[4] - 2).map((b) => `${a[0]} × ${b[0]}`));
  check(inRoom.length === 4 && !over.length, `the label of a room that is clicked on its name stands clear of it (${inRoom.length} texts ${over.join()})`);
  await kind('פריט');
  await clickWorld(page, 2000, 125, P);
  check((await rows())[3] === 'חלון הזזה 1.2' || /חלון/.test((await rows())[3]), `an item gives its sizes (${(await rows())[3]})`);
  await kind('זווית');
  await clickWorld(page, 250, 250, P); await clickWorld(page, 3800, 250, P); await clickWorld(page, 250, 5700, P);
  check((await rows())[4] === 'זווית 90°', `an angle (${(await rows())[4]})`);
  await kind('אורך ורוחב');
  await clickWorld(page, 4125, 250, P); await clickWorld(page, 9750, 5750, P);
  check((await rows())[5] === 'אורך ורוחב 5.65 × 5.5', `length and width (${(await rows())[5]})`);
  await kind('שטח והיקף');
  for (const [x, y] of [[5000, 1500], [7000, 1500], [7000, 2500], [5000, 2500]]) await clickWorld(page, x, y, P);
  await clickWorld(page, 5000, 1500, P);
  check((await rows())[6] === 'שטח והיקף 2 מ״ר', `an area closes on its first point (${(await rows())[6]})`);
  await shot('measure-kinds');

  // ---- centimetres, a typed length, automatic dimensions ----
  await panel.getByRole('radio', { name: 'ס״מ' }).click();
  check((await rows())[0] === 'מרחק 365 ס״מ', `the whole project turns to centimetres (${(await rows())[0]})`);
  await kind('מרחק');
  await clickWorld(page, 5000, 3500, P);
  await hoverWorld(6500, 3500);
  await page.keyboard.type('123.5');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  check((await rows())[7] === 'מרחק 123.5 ס״מ', `a typed length is exact (${(await rows())[7]})`);
  await page.keyboard.press('Escape');
  check(await page.getByTestId('measure-panel').count() === 0, 'Escape ends the tool');
  await page.keyboard.press('m');
  await panel.getByLabel('שרשראות מידה מחוץ לבית (פינות ופתחים)').check();
  await panel.getByLabel('מידות פנים של כל חדר').check();
  await page.waitForTimeout(200);
  const auto = await texts();
  check(auto.includes('1000') && auto.includes('600'), 'dimension chains run outside the house');
  await page.getByRole('button', { name: 'התאמה למסך' }).first().click();
  await page.waitForTimeout(200);
  await shot('measure-auto');

  // ---- changing a dimension ----
  await panel.locator('.measure-row .main').first().click();
  await page.waitForTimeout(150);
  const props = page.getByTestId('measure-props');
  check(await props.count() === 1 && await page.getByTestId('measure-handle').count() === 2, 'a measurement chosen in the list shows its settings and its handles');
  await setField(page, 'מידה מדויקת', '4 מ׳');
  check(/400 ס״מ/.test(await page.getByTestId('measure-values').innerText()), 'typing a new number moves the wall: 4 m');
  check((await texts()).includes('530'), 'the room beside it became smaller (5.65 → 5.30 m)');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  check(/365 ס״מ/.test(await page.getByTestId('measure-values').innerText()), 'one undo returns the wall and the number');
  await page.getByRole('textbox', { name: 'שם המדידה' }).fill('פנים הסלון');
  await page.waitForTimeout(150);
  check((await texts()).includes('פנים הסלון 365'), 'a name is written with the number');
  {
    const v = await viewOf(page, P), from = v.toScreen(1200, 3000), to = v.toScreen(1200, 4000);
    await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x, from.y - 15, { steps: 3 }); await page.mouse.move(to.x, to.y, { steps: 5 }); await page.mouse.up();
    await page.waitForTimeout(200);
    check(await fieldValue(page, 'מרחק קו המידה מהנקודות') === '100', `the dimension line is dragged away from its points (${await fieldValue(page, 'מרחק קו המידה מהנקודות')} cm)`);
    const h = v.toScreen(3875, 3000), g = v.toScreen(3040, 3000); // (From 250: 2.79 m, so that a pixel more or less rounds to 2.80.)
    await page.mouse.move(h.x, h.y); await page.mouse.down(); await page.mouse.move(h.x - 20, h.y, { steps: 3 }); await page.mouse.move(g.x, g.y, { steps: 5 }); await page.mouse.up();
    await page.waitForTimeout(200);
    check(/280 ס״מ/.test(await page.getByTestId('measure-values').innerText()), `a handle dragged into the open stops at round lengths (${(await page.getByTestId('measure-values').innerText()).replace(/\n/g, ' ')})`);
  }
  await shot('measure-edit');
  await page.keyboard.press('Delete');
  await page.waitForTimeout(150);
  await page.keyboard.press('m');
  check((await rows()).length === 7, 'Delete removes a measurement');

  // ---- a section and an elevation ----
  await page.getByRole('tab', { name: 'חתכים וחזיתות' }).click();
  await page.getByRole('button', { name: 'חזית דרומית' }).first().click();
  await page.waitForTimeout(400);
  await tool('מדידות');
  check(await panel.getByRole('radio', { name: 'חדר שלם' }).count() === 0, 'a section offers the kinds that fit it');
  // The house starts 3 m along the elevation line; the window is 1.2 × 1.2 m with a sill at 0.9 m.
  await clickWorld(page, 4420, 930, S);
  await hoverWorld(4420, 2070, S);
  check(/120 ס״מ/.test(await page.getByTestId('measure-live').innerText()), 'the height is shown while measuring');
  await clickWorld(page, 4420, 2070, S);
  check((await rows())[0] === 'מרחק 120 ס״מ', `the height of a window in an elevation (${(await rows())[0]})`);
  await kind('פריט');
  await clickWorld(page, 5000, 1500, S);
  check(/^חלון רגיל/.test((await rows())[1]), `an item in an elevation (${(await rows())[1]})`);
  await kind('אורך ורוחב');
  await clickWorld(page, 3020, 20, S); await clickWorld(page, 12980, 2690, S);
  check(/^אורך ורוחב 1000 × 2[67]\d$/.test((await rows())[2]), `length and height of the façade (${(await rows())[2]})`);
  await shot('measure-elevation');
  await panel.locator('.measure-row .main').first().click();
  await setField(page, 'מידה מדויקת', '1.5 מ׳');
  check(/150 ס״מ/.test(await page.getByTestId('measure-values').innerText()), 'typing a height in the elevation changes the window to 1.5 m');
  await page.keyboard.press('Escape');

  // A section through the window: the clear height of the room.
  await page.getByRole('button', { name: 'קו חתך חדש' }).click();
  await clickWorld(page, 2000, -2000, P);
  await clickWorld(page, 2000, 8000, P);
  await page.waitForTimeout(400);
  await tool('מדידות');
  await clickWorld(page, 5000, 20, S);
  await hoverWorld(5000, 2690, S);
  await clickWorld(page, 5000, 2690, S);
  const clear = (await rows())[0];
  check(/^מרחק 2[67]\d(\.\d)? ס״מ$/.test(clear), `the clear height from floor to ceiling in a section (${clear})`);
  await shot('measure-section');
  await page.keyboard.press('Escape');

  // ---- hide and show ----
  await page.getByRole('tab', { name: 'תוכנית' }).click();
  await page.keyboard.press('m');
  const before = await drawn().count();
  await panel.getByLabel('הצגת המידות (בשרטוט, בגיליונות ובהדפסה)').uncheck();
  await page.waitForTimeout(150);
  check(before === 7 && await drawn().count() === 0 && await page.getByTestId('plan-dims').count() === 0, `one check hides every dimension (${before} → ${await drawn().count()})`);
  await panel.getByLabel('הצגת המידות (בשרטוט, בגיליונות ובהדפסה)').check();
  await page.waitForTimeout(150);
  check(await drawn().count() === 7, 'and shows them again');
  await panel.locator('.measure-row').nth(1).getByRole('button', { name: /הסתרת/ }).click();
  await page.waitForTimeout(150);
  check(await drawn().count() === 6, 'a single measurement can be hidden');
  await page.keyboard.press('Escape');

  // ---- a sheet, PDF, SVG and print ----
  await page.getByRole('tab', { name: /גיליונות/ }).click();
  await page.getByRole('button', { name: 'גיליון אוטומטי' }).click();
  await page.getByTestId('bsheet-preview').waitFor();
  await page.waitForTimeout(800);
  const sheet = page.getByTestId('bsheet-preview'), on = async () => new Set(await sheet.locator('text').evaluateAll((l) => l.map((e) => e.textContent)));
  const t = await on();
  check(t.has('565') && t.has('1000') && t.has('150') && [...t].some((x) => /מידות בס״מ/.test(x)), 'the sheet has the measurements of the plan, the elevation and the section, in centimetres');
  check(/נכנסים לגיליון/.test(await page.locator('aside').first().innerText()), 'every drawing fits its sheet with its dimensions');
  await shot('measure-sheet');
  const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('button', { name: 'PDF', exact: true }).click()]);
  await pdf.saveAs('out/measure-sheet.pdf');
  const words = execFileSync('pdftotext', ['-raw', 'out/measure-sheet.pdf', '-']).toString();
  check(/\b565\b/.test(words) && /\b150\b/.test(words) && /\b739\.5\b/.test(words), 'the numbers are in the PDF');
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await page.getByRole('button', { name: 'הדפסה', exact: true }).click();
  await page.waitForTimeout(600);
  check(await page.evaluate(() => window.__printed === 1 && /565/.test(document.getElementById('print-root')?.textContent ?? '')), 'and in the printed page');

  // ---- saved: a reload keeps everything ----
  await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForTimeout(1200);
  if (await page.locator('.proj-card').count()) { await page.locator('.proj-card .name', { hasText: /^תכנון מבנים/ }).first().click(); await page.waitForTimeout(800); }
  await page.getByRole('tab', { name: 'תוכנית' }).click();
  await page.waitForTimeout(300);
  check(await drawn().count() === 6 && (await texts()).includes('739.5'), `after a reload the measurements, the hidden one and the automatic dimensions are the same (${await drawn().count()})`);

  // ---- the measured things move: the numbers follow; what is deleted takes its measurement with it ----
  await tool('בחירה');
  await clickWorld(page, 2000, 125, P);
  await page.keyboard.press('Delete');
  await page.waitForTimeout(200);
  check(await drawn().count() === 5, `deleting the window removes its own measurement (${await drawn().count()})`);
  await browser.close();
  done(errors);
})().catch((e) => { console.error(e); process.exit(1); });
