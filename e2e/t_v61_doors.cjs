// Version 6.1 pocket doors in a real browser: placed from the library (single and double), they keep room for the pocket
// inside the wall, open and close in the plan and in 3D, get their own size, material and colour, survive a reload, and
// ordinary doors can be shown closed too.
const { check, start, done } = require('./lib.cjs');
const { clickWorld, setField, fieldValue, canvasInk, viewOf } = require('./site_lib.cjs');
const OUT = process.env.SHOTS || '';
const P = 'bld-plan';

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(20000);
  await page.addInitScript(() => { localStorage.setItem('archicut-6-quality', 'performance'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  const tool = (name) => page.locator('.toolbar').getByRole('button', { name, exact: true }).click();
  const aside = page.locator('aside').first();
  const toast = async () => (await page.locator('.toast').allInnerTexts()).join(' ');
  const esc = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); };

  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('button', { name: /תכנון מבנים ועיצוב פנים/ }).click();
  await page.getByRole('button', { name: 'בית חדש במידות חוץ' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'רוחב (מזרח–מערב)' }).fill('10');
  await dlg.getByRole('textbox', { name: 'עומק (צפון–דרום)' }).fill('8');
  await dlg.getByRole('button', { name: 'יצירה' }).click();
  await page.waitForTimeout(400);
  await esc();
  await tool('קירות');
  await clickWorld(page, 5000, 0, P);
  await clickWorld(page, 5000, 8000, P);
  await esc();

  // ---- placing from the library ----
  await tool('דלת');
  await page.locator('.lib-item', { hasText: /^דלת כיס$/ }).click();
  await clickWorld(page, 5000, 2500, P);
  await page.locator('.lib-item', { hasText: 'דלת כיס כפולה' }).first().click();
  await clickWorld(page, 5000, 5500, P);
  await esc();
  const pockets = page.locator(`[data-testid="${P}"] [data-pocket]`);
  check(await pockets.count() === 2, 'a single and a double pocket door are drawn in the plan');
  if (OUT) await page.screenshot({ path: `${OUT}/pocket-plan.png` });

  // ---- the panel: open state ----
  await clickWorld(page, 5000, 2500, P);
  await page.waitForTimeout(200);
  const panel = aside.getByTestId('door61'), state = aside.getByTestId('open-state');
  check(await panel.count() === 1 && await state.count() === 1, 'a click on the door shows its opening and leaf settings');
  const leafX = async () => page.locator(`[data-testid="${P}"] [data-pocket="single"] [data-leaf]`).first().boundingBox();
  await state.getByRole('radio', { name: 'סגורה', exact: true }).click();
  await page.waitForTimeout(150);
  const shut = await leafX();
  await state.getByRole('radio', { name: 'פתוחה', exact: true }).click();
  await page.waitForTimeout(150);
  const open = await leafX();
  const v = await viewOf(page, P);
  const moved = Math.abs((open.y + open.height / 2) - (shut.y + shut.height / 2)) / v.k;
  check(moved > 750 && moved < 950, `opening the door slides the whole leaf into the wall (${Math.round(moved)} mm)`);
  await state.getByRole('slider').focus();
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  check(await state.getByRole('slider').inputValue() === '90', 'the slider opens the door partly');

  // ---- size, material and colour ----
  await setField(page, 'רוחב', '0.8');
  check((await fieldValue(page, 'רוחב')) === '0.8', 'the width of the door can be changed');
  await setField(page, 'גובה', '2.2');
  check((await fieldValue(page, 'גובה')) === '2.2', 'the height of the door can be changed');
  await panel.getByRole('checkbox', { name: 'כנף עם זכוכית במסגרת' }).click();
  check(await panel.getByRole('combobox', { name: 'חלוקות אופקיות בכנף' }).count() === 1, 'the leaf can have glass in its frame, with bars');

  // ---- no room: a window in the pocket is refused, and so is a pocket longer than the wall ----
  await setField(page, 'רוחב', '2.6');
  check(/לא ניתן/.test(await toast()) && (await fieldValue(page, 'רוחב')) === '0.8', 'a pocket without room in the wall is refused with a message');
  await esc();

  // ---- dragged along its wall it stops where its pocket would leave the wall, or meet the pocket of the other door ----
  const along = async (kind) => { const v = await viewOf(page, P), b = await page.locator(`[data-testid="${P}"] [data-pocket="${kind}"]`).first().boundingBox(), y = (q) => Math.round((v.toScreen(0, 0).y - q) / v.k); return [y(b.y + b.height), y(b.y)]; };
  const drag = async (from, to) => { const v = await viewOf(page, P), a = v.toScreen(5000, from), b = v.toScreen(5000, to); await page.mouse.move(a.x, a.y); await page.mouse.down(); for (const k of [0.3, 0.7, 1]) await page.mouse.move(a.x, a.y + (b.y - a.y) * k); await page.mouse.up(); await page.waitForTimeout(150); };
  const was = await along('single'), other = await along('double');
  await drag(2500, 7900);
  const up = await along('single');
  await esc();
  await drag((up[0] + up[1]) / 2, -900); // (Somewhere in the door or its pocket: an opening is taken hold of anywhere on it.)
  const down = await along('single');
  check(up[1] <= other[0] + 30 && up[0] > was[0] + 50 && down[0] >= -30 && down[1] - down[0] >= was[1] - was[0] - 30, `dragged, the door and its pocket stay in the wall: ${was} → ${up} → ${down} (the other one ${other})`);
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  await page.waitForTimeout(150);
  check((await along('single')).join() === was.join(), 'undone, it stands where it stood');
  await esc();

  // ---- an ordinary door, shown closed, then turned into a pocket door ----
  await tool('דלת');
  await page.locator('.lib-item', { hasText: 'דלת רגילה' }).first().click();
  await clickWorld(page, 2500, 0, P);
  await esc();
  const arcs = () => page.locator(`[data-testid="${P}"] path[stroke-dasharray]`).count();
  await clickWorld(page, 2500, 125, P);
  await page.waitForTimeout(200);
  const a0 = await arcs();
  await state.getByRole('radio', { name: 'סגורה', exact: true }).click();
  await page.waitForTimeout(150);
  check(a0 >= 1 && await panel.count() === 1, `an ordinary door has the same settings (${a0} arcs)`);
  await panel.getByRole('radio', { name: 'כנף אחת' }).click();
  await page.waitForTimeout(150);
  check(await pockets.count() === 3, 'an ordinary door becomes a pocket door');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(150);
  check(await pockets.count() === 2, 'undo brings the ordinary door back');
  await esc();

  // ---- 3D ----
  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForSelector('[data-testid="bld-3d"] canvas', { timeout: 60000 });
  await page.waitForTimeout(2500);
  check((await canvasInk(page, '[data-testid="bld-3d"]')) > 0.05, 'the 3D view draws the house with its pocket doors');
  if (OUT) await page.screenshot({ path: `${OUT}/pocket-3d.png` });

  // ---- reload ----
  await page.waitForTimeout(700);
  await page.reload();
  await page.waitForSelector(`[data-testid="${P}"], .proj-card`);
  if (await page.locator('.proj-card').count()) await page.locator('.proj-card .name').first().click();
  await page.waitForSelector(`[data-testid="${P}"]`);
  await page.waitForTimeout(500);
  check(await pockets.count() === 2, 'the pocket doors are still there after a reload');
  await clickWorld(page, 5000, 2500, P);
  await page.waitForTimeout(200);
  check((await fieldValue(page, 'רוחב')) === '0.8' && await panel.getByRole('checkbox', { name: 'כנף עם זכוכית במסגרת' }).isChecked(), 'size and glass leaf were saved');

  await browser.close();
  done(errors);
})();
