// Version 6.0 site module in a real browser: the 3D view on the new engine (quality, time of day, landscape,
// walkthrough, night lamps), leafy plants in the 6.0 look, and scattering plants over a lawn (preview on the plan,
// one undo step, real editable plants).
const { check, start, openProject, done } = require('./lib.cjs');
const { clickWorld, planIds, canvasInk } = require('./site_lib.cjs');

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(20000);
  await page.addInitScript(() => { localStorage.setItem('archicut-6-quality', 'balanced'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  await openProject(page, 'פארק ציבורי לדוגמה');

  // ---- scatter plants over the central lawn ----
  const before = (await planIds(page)).length;
  await clickWorld(page, 23000, 30000);
  const props = page.locator('[data-testid="site-props"]');
  check((await props.locator('h3').first().innerText()).includes('מדשאה'), 'clicking the central lawn selects it');
  const sc = page.locator('[data-testid="scatter6"]');
  await sc.getByRole('button', { name: /פיזור צמחייה באזור/ }).click();
  await page.waitForTimeout(300);
  const n1 = Number(((await sc.locator('[data-testid="scatter-count"]').innerText()).match(/(\d+)/) || [])[1]);
  check(n1 > 3, `the scatter panel says how many plants it would add (${n1})`);
  const dots = await page.locator('[data-testid="site-plan"] circle[stroke="#2f7a32"]').count();
  check(dots === n1, `the plan shows each planned plant as a green circle (${dots})`);
  await sc.getByRole('combobox', { name: 'צמח לפיזור' }).selectOption('mix-meadow');
  await page.waitForTimeout(300);
  const n2 = Number(((await sc.locator('[data-testid="scatter-count"]').innerText()).match(/(\d+)/) || [])[1]);
  check(n2 > n1, `small flowers and grasses fit more plants than shrubs (${n2} > ${n1})`);
  await sc.getByRole('button', { name: 'פיזור באזור', exact: true }).click();
  await page.waitForTimeout(500);
  const after = (await planIds(page)).length;
  check(after === before + n2, `the plants are added to the plan as elements (${before} → ${after})`);
  await page.locator('header').first().click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(400);
  check((await planIds(page)).length === before, 'one undo removes the whole scatter');
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(400);
  const redo = (await planIds(page)).length;
  check(redo === after, `redo brings it back (${redo})`);

  // ---- 3D on the new engine ----
  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForSelector('[data-testid="site-3d"] canvas');
  await page.waitForTimeout(4000);
  await page.getByRole('button', { name: 'תצוגה', exact: true }).click();
  check(await page.getByRole('combobox', { name: 'איכות תלת־ממד' }).inputValue() === 'balanced', 'the quality choice is kept (balanced)');
  await page.keyboard.press('Escape');
  const ink = await canvasInk(page, '[data-testid="site-3d"]');
  check(ink > 0.3, `the site draws in 3D (${(ink * 100).toFixed(0)}% of the view)`);
  check(await page.getByRole('slider', { name: 'שעה ביום' }).count() === 1, 'the time-of-day bar is shown');
  check(await page.getByRole('combobox', { name: 'נוף' }).inputValue() === 'park', 'a site starts with the park landscape');
  await page.getByRole('slider', { name: 'שעה ביום' }).fill('7');
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: /סיור בגובה העיניים/ }).click();
  await page.waitForTimeout(1500);
  check((await page.locator('.three-hint').first().innerText()).includes('1.60'), 'the walkthrough starts at eye height 1.60 m');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  check(!(await page.locator('.three-hint').first().innerText()).includes('W/A/S/D'), 'Esc leaves the walkthrough');
  await page.getByRole('button', { name: 'לילה', exact: true }).click();
  await page.waitForTimeout(2000);
  const ink2 = await canvasInk(page, '[data-testid="site-3d"]');
  check(ink2 > 0.1, 'night mode draws (lamps on)');
  await page.getByRole('button', { name: 'לילה', exact: true }).click();

  // ---- the plan and sections still use the plain shapes; the data saved is the same kind of element ----
  await page.getByRole('tab', { name: /תוכנית/ }).click();
  await page.waitForTimeout(500);
  check((await planIds(page)).length === after, 'the plan still lists every element after the 3D view');

  done(errors);
  await browser.close();
})();
