// Version 6.1 round roofs in a real browser: a vault, a dome and a cone with their curvature controls, windows and
// skylights that are added, edited and dragged in the plan, a glass roof (all of it and a part), the under side's
// finish, the drawings, 3D, undo and a reload.
const { check, start, done } = require('./lib.cjs');
const { clickWorld, setField, fieldValue, canvasInk, viewOf } = require('./site_lib.cjs');
const OUT = process.env.SHOTS || '';
const P = 'bld-plan';

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => { localStorage.setItem('archicut-6-quality', 'performance'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  const tool = (name) => page.locator('.toolbar').getByRole('button', { name, exact: true }).click();
  const aside = page.locator('aside').first();
  const esc = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); };
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/${n}.png` }); };
  const form = async (name) => { await page.getByTestId('roof-forms').getByRole('radio', { name, exact: true }).click(); await page.waitForTimeout(200); };

  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('button', { name: /תכנון מבנים ועיצוב פנים/ }).click();
  await page.getByRole('button', { name: 'בית חדש במידות חוץ' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'רוחב (מזרח–מערב)' }).fill('10');
  await dlg.getByRole('textbox', { name: 'עומק (צפון–דרום)' }).fill('6');
  await dlg.getByRole('button', { name: 'יצירה' }).click();
  await page.waitForTimeout(400);
  await esc();
  await tool('גג');
  for (const [x, y] of [[0, 0], [10000, 0], [10000, 6000], [0, 6000]]) await clickWorld(page, x, y, P);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  check(await page.getByTestId('roof-forms').count() === 1, 'the new roof is selected and shows its forms');

  // ---- a vault: curvature ----
  await form('קשת (קמור)');
  const curve = page.getByTestId('roof-curve');
  check(await curve.count() === 1, 'a round roof has a curvature section');
  const rise = page.getByTestId('roof-rise');
  check(await rise.inputValue() === '100', 'a vault starts as a half circle (100%)');
  await rise.focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(150);
  const r1 = Number(await fieldValue(page, 'גובה הקשת'));
  check(await rise.inputValue() === '70' && r1 > 2 && r1 < 2.2, `the slider makes it flatter (rise ${r1} m)`);
  await curve.getByRole('radio', { name: 'פרבולה' }).click();
  check(await curve.getByRole('radio', { name: 'פרבולה' }).getAttribute('aria-checked') === 'true', 'the profile can be a parabola');

  // ---- windows ----
  const wins = page.getByTestId('roof-windows');
  await wins.locator('summary').first().click();
  await page.getByTestId('add-roof-fixed').click();
  await page.waitForTimeout(250);
  await page.getByTestId('add-roof-window').click();
  await page.waitForTimeout(250);
  const inPlan = page.locator(`[data-testid="${P}"] [data-roof-window]`);
  check(await page.getByTestId('roof-window').count() === 2 && await inPlan.count() === 2, 'two windows are added and drawn in the plan');
  await setField(page, 'רוחב החלון', '1.2');
  check(await fieldValue(page, 'רוחב החלון') === '1.2', 'a window can be resized');
  const mid = async (i) => { const b = await inPlan.nth(i).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const a = await mid(1), v = await viewOf(page, P);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  await page.mouse.move(a.x - 40, a.y - 5, { steps: 4 }); await page.mouse.move(a.x - 1000 * v.k, a.y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  await shot('roof-windows-plan');
  const b = await mid(1);
  check(Math.abs((b.x - a.x) / v.k + 1000) < 60 && Math.abs(b.y - a.y) < 4, `dragging moves the window along the roof (${Math.round((a.x - b.x) / v.k)} mm)`);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  check(Math.abs((await mid(1)).x - a.x) < 3, 'one undo returns it');
  await page.getByTestId('roof-window').first().getByRole('button', { name: /מחיקת/ }).click();
  await page.waitForTimeout(200);
  check(await inPlan.count() === 1, 'a window can be deleted');

  // ---- 3D and drawings ----
  await page.getByRole('tab', { name: 'חתכים וחזיתות' }).click();
  await page.getByRole('button', { name: 'חזית מערבית' }).first().click();
  await page.waitForTimeout(500);
  const smooth = await page.locator('[data-testid="bld-section"] svg').last().evaluate((s) => s.querySelectorAll('path').length);
  check(smooth > 40, `the west elevation draws the vault (${smooth} paths)`);
  await shot('roof-elevation');
  await page.getByRole('tab', { name: /תוכנית/ }).first().click();
  await page.waitForTimeout(300);

  // ---- a dome of glass ----
  await form('כיפה');
  const glass = page.getByTestId('roof-glass');
  await glass.locator('summary').click();
  await glass.getByRole('radio', { name: 'כל הגג' }).click();
  await page.waitForTimeout(200);
  check(await curve.getByRole('checkbox').isChecked(), 'a glass dome opens to the room below it');
  await glass.getByRole('radio', { name: 'החלק האמצעי' }).click();
  await page.waitForTimeout(200);
  check(await page.locator(`[data-testid="${P}"] [data-roof-glass]`).count() === 1, 'a partly glazed roof shows its glass part in the plan');
  await page.getByTestId('glass-share').focus();
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
  check(await page.getByTestId('glass-share').inputValue() === '60', 'its share can be changed');
  await glass.getByRole('combobox', { name: 'סוג הזכוכית של הגג' }).selectOption('tinted');
  await curve.getByRole('radio', { name: '8 צלעות' }).click();
  await page.waitForTimeout(300);
  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForSelector('[data-testid="bld-3d"] canvas', { timeout: 60000 });
  await page.waitForTimeout(2500);
  check((await canvasInk(page, '[data-testid="bld-3d"]')) > 0.05, 'the 3D view draws the glass dome');
  await shot('roof-3d');

  // ---- reload ----
  await page.waitForTimeout(700);
  await page.reload();
  await page.waitForSelector(`[data-testid="${P}"], .proj-card`);
  if (await page.locator('.proj-card').count()) await page.locator('.proj-card .name').first().click();
  await page.waitForSelector(`[data-testid="${P}"]`);
  await page.waitForTimeout(500);
  check(await page.locator(`[data-testid="${P}"] [data-roof-glass]`).count() === 1 && await inPlan.count() === 1, 'the glass and the window are still there after a reload');
  // Clicks on one spot go through what lies there: the room, then the roof above it.
  for (let i = 0; i < 5 && !(await page.getByTestId('roof-forms').count()); i++) await clickWorld(page, 2500, 2000, P);
  check(await page.getByTestId('roof-forms').count() === 1 && await curve.getByRole('radio', { name: '8 צלעות' }).getAttribute('aria-checked') === 'true' && await page.getByTestId('glass-share').inputValue() === '60', 'its settings were saved');

  // ---- a roof of an older project: its walls end below it, and one click brings them up ----
  await form('גמלון (דו־שיפועי)');
  const up = page.getByRole('checkbox', { name: 'הקירות מגיעים עד הגג, גם בין החדרים' }), note = page.getByTestId('roof-walls');
  const more = page.locator('details', { hasText: 'הקירות מגיעים עד הגג' }).first();
  if (!(await more.evaluate((d) => d.open))) await more.locator('summary').first().click();
  check(await up.isChecked() && await note.count() === 0, 'the walls of a new roof reach it');
  await up.uncheck();
  await page.waitForTimeout(200);
  check(await note.count() === 1 && /רווח/.test(await note.innerText()), 'without that (as in older projects) a note says that there is a gap over the walls');
  await note.getByRole('button', { name: 'להעלות אותם עד הגג' }).click();
  await page.waitForTimeout(200);
  check(await up.isChecked() && await note.count() === 0, 'its button brings the walls up to the roof');

  await browser.close();
  done(errors);
})();
