// Version 6.0 plan import in a real browser: a synthetic plan image (drawn by e2e/fixtures, not a real project) as the
// background of a new building, no detection before calibration, calibration by the 10.00 m dimension line, the
// automatic draft shown dashed over the plan, adding it as ordinary walls, openings and rooms (closed rooms with the
// right areas), and one undo step removing all of it.
const path = require('path');
const { check, start, done } = require('./lib.cjs');
const { clickWorld } = require('./site_lib.cjs');
const P = 'bld-plan';
const OUT = process.env.SHOTS || '';

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(20000);
  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /תכנון מבנים ועיצוב פנים/ }).click();
  await page.waitForTimeout(600);
  await page.locator('input[type=file]').first().setInputFiles(path.join(__dirname, 'fixtures', 'plan-draft.png'));
  await page.waitForTimeout(1200);
  const det = page.getByTestId('detect6');
  check(await det.count() === 1, 'the background panel offers the automatic draft');
  check((await det.innerText()).includes('רק אחרי כיול'), 'before calibration it explains that a calibration is needed');
  check(await det.getByTestId('detect-run').count() === 0, 'and there is no detection button yet');

  // calibrate on the dimension line: image pixels 50 and 550 (y 480 from the top) are 10.00 m apart
  await page.getByRole('button', { name: 'כיול קנה מידה' }).click();
  await clickWorld(page, 50, 20, P);
  await clickWorld(page, 550, 20, P);
  await page.getByRole('dialog').getByRole('textbox', { name: 'המרחק האמיתי' }).fill('10');
  await page.getByRole('dialog').getByRole('button', { name: 'כיול' }).click();
  await page.waitForTimeout(600);

  await det.getByTestId('detect-run').click();
  await det.getByTestId('detect-msg').waitFor();
  const msg = (await det.getByTestId('detect-msg').innerText()).replace(/\s+/g, ' ');
  check(/טיוטה משוערת/.test(msg), `the result is called an approximate draft (${msg.slice(0, 120)})`);
  check(/6 קירות/.test(msg) && /2 דלתות/.test(msg) && /1 חלונות/.test(msg) && /3 חדרים/.test(msg), 'it finds 6 walls, 2 doors, 1 window and 3 rooms');
  check(await page.locator(`[data-testid="${P}"] [data-testid="draft-wall"]`).count() === 6, 'the draft walls are drawn dashed over the plan');
  check(await page.locator(`[data-testid="${P}"] [data-testid="draft-opening"]`).count() === 3, 'the draft openings are marked');
  check((await det.innerText()).includes('אינה מדויקת לחלוטין'), 'the panel says the draft is not fully accurate and must be checked');
  check(await page.getByTestId('floors-panel').count() === 0, 'nothing is added before the user accepts');
  if (OUT) await page.screenshot({ path: `${OUT}/import-draft.png` });

  await det.getByTestId('detect-accept').click();
  await page.waitForTimeout(800);
  check((await page.locator('aside').first().innerText()).includes('6 אלמנטים נבחרו'), 'the 6 added walls are selected for checking');
  if (OUT) await page.screenshot({ path: `${OUT}/import-added.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const rows = await page.getByTestId('floor-row').allInnerTexts();
  check(rows.length === 3, `three rooms were added (${rows.length})`);
  check(rows.every((r) => !r.includes('אינו סגור')), 'every added room is closed by the added walls');
  const planText = await page.locator(`[data-testid="${P}"]`).innerText().catch(() => '');
  const areas = (planText.match(/\d+\.\d+/g) || []).map(Number);
  check(areas.some((a) => Math.abs(a - 43.1) < 1.2), `the large room measures about 43 m² (${areas.slice(0, 8).join(', ')})`);
  check(await page.locator(`[data-testid="${P}"] [data-testid="draft-wall"]`).count() === 0, 'the dashed draft is gone after adding');

  await page.keyboard.press('Control+z');
  await page.waitForTimeout(500);
  check(await page.getByTestId('floors-panel').count() === 0, 'one undo removes all the added walls, openings and rooms');

  done(errors);
  await browser.close();
})();
