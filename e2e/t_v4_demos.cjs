// Version 4.0 demonstration projects in a real browser: the four study demos are listed first on the home screen
// next to the older demos, each opens without warnings and says it is a study demo, the ממ״ד shows its notice, the
// luxury house has two floors with a stair, the showroom draws its materials in 3D, and the park's section A-A goes
// through the middle opening of the monumental gate.
const { check, start, openProject, done } = require('./lib.cjs');
const { clickWorld, canvasInk, planIds } = require('./site_lib.cjs');

const P = 'bld-plan';
const aside = (page) => page.locator('aside').first();

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(15000);
  // 6.0: the newer 6.0 demos come before them.
  const names = (await page.locator('.proj-card .name').allInnerTexts()).filter((n) => !n.startsWith('הדגמה 6.0'));
  check(names.slice(0, 4).every((n) => n.startsWith('הדגמה 4.0')), `the four 4.0 demos come first after the 6.0 demos (${names.slice(0, 4).join(' | ')})`);
  check(['דירה מעוצבת', 'שיפוץ דירה קיימת', 'פארק ציבורי לדוגמה', 'היטלי נקודות'].every((n) => names.some((x) => x.includes(n))), 'the demos of versions 1–3 are still there');

  // ---- modern apartment with the study ממ״ד ----
  await openProject(page, 'דירה מודרנית עם ממ״ד');
  let side = await aside(page).innerText();
  check(!/אזהרות/.test(side) && /הדגמה לימודי/.test(side), 'the apartment opens without warnings and is marked as a study demo');
  check(/ממ״ד \(להמחשה בלבד\)/.test(await page.getByTestId(P).innerText()), 'the plan labels the ממ״ד as an illustration only');
  await clickWorld(page, 4800, 5900, P);
  await page.waitForTimeout(300);
  check(await page.getByTestId('safe-note').count() === 1 && /אין להציג את התכנון כתקני/.test(await page.getByTestId('safe-note').innerText()), 'selecting the ממ״ד shows the study notice');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForTimeout(2500);
  check(await canvasInk(page, '[data-testid="bld-3d"]') > 0.05, 'the apartment is drawn in 3D');
  await page.screenshot({ path: 'shots/t-v4-demo-apartment-3d.png' });

  // ---- luxury house ----
  await openProject(page, 'בית יוקרה');
  side = await aside(page).innerText();
  check(!/אזהרות/.test(side) && /הדגמה לימודי/.test(side), 'the luxury house opens without warnings and is marked as a study demo');
  const levels = await page.getByRole('combobox', { name: 'קומה פעילה' }).locator('option').allInnerTexts().catch(() => []);
  check(levels.length === 2 || /קומה א׳/.test(side), `the house has two floors (${levels.join(', ') || 'see the side panel'})`);
  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForTimeout(2500);
  check(await canvasInk(page, '[data-testid="bld-3d"]') > 0.05, 'the house, its garden and its pergola are drawn in 3D');
  await page.screenshot({ path: 'shots/t-v4-demo-house-3d.png' });
  await page.getByRole('tab', { name: /חתכים/ }).click();
  await page.waitForTimeout(800);
  const body = await page.textContent('body');
  check(/A-A/.test(body) && /B-B/.test(body) && /חזית מערבית/.test(body), 'the house has sections A-A and B-B and its elevations');
  await page.screenshot({ path: 'shots/t-v4-demo-house-section.png' });

  // ---- materials showroom ----
  await openProject(page, 'תצוגת חומרים');
  side = await aside(page).innerText();
  check(!/אזהרות/.test(side) && /הדגמה לימודי/.test(side), 'the showroom opens without warnings and is marked as a study demo');
  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForTimeout(3000);
  check(await canvasInk(page, '[data-testid="bld-3d"]') > 0.05, 'the showroom draws its floor samples and display walls in 3D');
  await page.screenshot({ path: 'shots/t-v4-demo-showroom-3d.png' });

  // ---- expanded park ----
  await openProject(page, 'פארק עירוני מורחב');
  await page.waitForSelector('[data-testid="site-plan"]');
  const ids = await planIds(page);
  check(ids.length > 150, `the park plan shows its elements (${ids.length})`);
  check(/פרויקט הדגמה בנתונים לדוגמה בלבד/.test(await page.locator('aside.site-panel, aside.panel').first().innerText()), 'the park is marked as sample data');
  await page.getByRole('tab', { name: /חתכים/ }).click();
  await page.waitForTimeout(500);
  await page.locator('.sec-list .choice').first().click();
  await page.waitForTimeout(600);
  const info = await page.locator('[data-testid="section-info"]').innerText();
  check(/שער מונומנטלי/.test(info), `section A-A cuts the monumental gate (${info.replace(/\s+/g, ' ').slice(0, 80)})`);
  await page.screenshot({ path: 'shots/t-v4-demo-park-section.png' });
  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForTimeout(3000);
  check(await canvasInk(page, '[data-testid="site-3d"]') > 0.05, 'the park is drawn in 3D');
  await page.screenshot({ path: 'shots/t-v4-demo-park-3d.png' });

  done(errors);
  await browser.close();
})().catch((e) => { console.log('FAIL exception: ' + e.message.split('\n')[0]); process.exitCode = 1; process.exit(1); });
