// Version 6.1 detailed designs in a real browser: the shelf of an item in the library, words, favourites, placing in the
// plan, another design for a placed item, mirroring, colours and materials of its parts, plan, 3D, saving and loading.
const { check, start, done } = require('./lib.cjs');
const { clickWorld, setField, fieldValue, canvasInk } = require('./site_lib.cjs');
const OUT = process.env.SHOTS || '';
const P = 'bld-plan';

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(20000);
  await page.addInitScript(() => { localStorage.setItem('archicut-6-quality', 'balanced'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  const tool = (name) => page.locator('.toolbar').getByRole('button', { name, exact: true }).click();
  const aside = page.locator('aside').first();
  const esc = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); };
  const shot = async (n) => { if (OUT) { await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/designs-${n}.png` }); } };

  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('button', { name: /תכנון מבנים ועיצוב פנים/ }).click();
  await page.getByRole('button', { name: 'בית חדש במידות חוץ' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'רוחב (מזרח–מערב)' }).fill('8');
  await dlg.getByRole('textbox', { name: 'עומק (צפון–דרום)' }).fill('6');
  await dlg.getByRole('button', { name: 'יצירה' }).click();
  await page.waitForTimeout(400);
  await esc();

  // ---- the library: an item opens its designs ----
  await tool('ריהוט');
  await shot('1-library');
  const card = page.locator('.lib-item', { hasText: 'ספה תלת־מושבית' }).first();
  check(/\d+ דגמים/.test(await card.innerText()), 'the sofa says how many designs it has');
  await card.click();
  const shelf = page.getByTestId('design-shelf');
  const cards = shelf.locator('.design-card');
  check(await cards.count() >= 9, `the shelf shows the designs (${await cards.count()})`);
  await page.waitForFunction(() => [...document.querySelectorAll('.design-shelf img')].slice(0, 4).every((i) => i.complete && i.naturalWidth > 0));
  check(true, 'the photos of the designs load');
  check(await cards.first().getAttribute('aria-pressed') === 'true', 'the first design is ready to be placed');
  await shot('2-shelf');
  await clickWorld(page, 2200, 1200, P);
  await shelf.locator('[data-design="sofa-cognac"]').click();
  await clickWorld(page, 5800, 1200, P);
  await esc();
  await shot('3-plan');

  // ---- a placed item: its design, another one, the simple shape ----
  await clickWorld(page, 5800, 1200, P);
  const pick = aside.getByTestId('design-picker');
  check(/קוניאק/.test(await pick.innerText()), 'the properties name the design');
  await shot('4-properties');
  const w0 = await fieldValue(page, 'רוחב');
  await pick.getByRole('button', { name: 'החלפת דגם' }).click();
  await shot('5-picker');
  await pick.locator('[data-design="sofa-velvet"]').click();
  await page.waitForTimeout(200);
  check(await pick.locator('[data-design="sofa-velvet"]').getAttribute('aria-pressed') === 'true' && (await fieldValue(page, 'רוחב')) !== w0, 'another design comes with its own size');
  await setField(page, 'רוחב', '2.5');
  await pick.locator('[data-design="sofa-loft"]').click();
  await page.waitForTimeout(200);
  check((await fieldValue(page, 'רוחב')) === '2.5', 'a size that was typed stays when the design changes');
  await pick.getByRole('button', { name: /מידות הדגם/ }).click();
  await page.waitForTimeout(200);
  check((await fieldValue(page, 'רוחב')) !== '2.5', 'and one click gives the design its own size back');

  // ---- colours and materials of its parts ----
  const parts = aside.getByTestId('design-slots');
  await parts.getByRole('button', { name: 'שינוי' }).first().click();
  await parts.getByRole('button', { name: 'טרקוטה' }).click();
  check(/טרקוטה/.test(await parts.innerText()), 'a part takes a new colour');
  await shot('6-parts');
  await parts.getByRole('button', { name: 'חזרה למראה הדגם' }).click();
  check(/כמו בדגם/.test(await parts.innerText()), 'and goes back to the way it was made');
  await parts.getByRole('button', { name: 'חומר אחר מהספרייה' }).click();
  await parts.locator('.mat-item', { hasText: 'בוקלה' }).first().click();
  check(/בוקלה/.test(await parts.innerText()), 'a part takes a material of the catalogue instead of its picture');
  await shot('7-material');

  // ---- mirroring: the plan follows ----
  await esc();
  await tool('ריהוט');
  await page.locator('.lib-item', { hasText: 'ספה פינתית' }).first().click();
  await shelf.locator('[data-design="sofa-chaise"]').click();
  await clickWorld(page, 4000, 3600, P);
  await esc();
  await clickWorld(page, 4400, 4100, P);
  const drawn = () => page.locator(`[data-testid="${P}"]`).evaluate((h) => [...h.querySelectorAll('g[data-el] path')].map((x) => x.getAttribute('d')).join('').length + [...h.querySelectorAll('g[data-el] path')].map((x) => x.getAttribute('d')).join(''));
  const before = await drawn();
  await pick.getByRole('button', { name: 'היפוך ימין ושמאל' }).click();
  await page.waitForTimeout(200);
  check((await drawn()) !== before, 'a corner sofa can be mirrored, and the plan shows it');
  await esc();

  // ---- words and favourites ----
  await tool('ריהוט');
  await page.getByRole('textbox', { name: 'חיפוש רהיטים' }).fill('כורסת עור');
  await page.waitForTimeout(200);
  const found = await page.locator('.design-card').allInnerTexts();
  check(found.length > 0 && found.some((t) => /כורס/.test(t)), `designs are found by words (${found.length})`);
  await page.locator('.design-cell .lib-star').first().click();
  await page.getByRole('textbox', { name: 'חיפוש רהיטים' }).fill('');
  await page.getByRole('button', { name: /מועדפים \(1\)/ }).click();
  check(await page.locator('.design-card').count() === 1, 'a design can be kept as a favourite');
  await page.getByRole('button', { name: 'לפי קטגוריה' }).click();

  // ---- the simple shape, and a detailed design for it later ----
  await page.locator('.lib-item', { hasText: 'כורסה' }).first().click();
  await shelf.locator('[data-design="basic"]').click();
  await clickWorld(page, 1400, 4200, P);
  const offer = page.getByTestId('upgrade-offer');
  check(/לרהיט אחד/.test(await offer.innerText()), 'a simple item is offered a detailed design');
  await shot('8-offer');
  await offer.getByRole('button', { name: 'החלפה לדגמים מפורטים' }).click();
  await page.waitForTimeout(200);
  check(await offer.count() === 0, 'one click gives it the design');
  await esc();
  await page.locator('.bld-tabs, .tabs, header').first().waitFor();

  // ---- 3D ----
  await page.getByRole('tab', { name: 'תלת־ממד' }).or(page.getByRole('button', { name: 'תלת־ממד', exact: true })).first().click();
  const view = page.getByTestId('bld-3d');
  await view.waitFor();
  await page.waitForFunction(() => document.querySelector('[data-testid="bld-3d"]')?.getAttribute('data-models') === '0', null, { timeout: 60000 });
  await page.waitForTimeout(2500);
  check((await canvasInk(page, '[data-testid="bld-3d"]')) > 0.05, 'the 3D view shows the room');
  await page.getByRole('button', { name: /בית בובות/ }).click();
  await page.waitForTimeout(2500);
  await shot('9-doll');

  // ---- tables, saving and loading ----
  await page.getByRole('tab', { name: 'טבלאות שטחים וכמויות' }).or(page.getByRole('button', { name: 'טבלאות שטחים וכמויות', exact: true })).first().click();
  await page.waitForTimeout(400);
  check(/ספה לופט/.test(await page.locator('main, .app, body').first().innerText()), 'the tables name the designs');
  await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForTimeout(1500);
  await page.getByRole('tab', { name: 'תוכנית' }).or(page.getByRole('button', { name: 'תוכנית', exact: true })).first().click();
  await page.waitForTimeout(400);
  await clickWorld(page, 4400, 4100, P);
  check(/ספה/.test(await pick.innerText()) && await pick.getByRole('button', { name: 'היפוך ימין ושמאל' }).getAttribute('aria-pressed') === 'true', 'after loading again the design and its mirroring are there');
  await browser.close();
  done(errors);
})().catch((e) => { console.error(e); process.exit(1); });
