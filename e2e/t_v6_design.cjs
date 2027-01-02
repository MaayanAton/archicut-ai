// Version 6.0 smart design in a real browser: the 14 style cards, a before / after preview rendered from the project,
// applying a style to the whole house (finishes change, walls and openings do not), undo in one step, a saved
// alternative that can be compared and restored, rule-based furnishing of a room with the layout check, and the
// template gallery (real previews rendered from each template, a new ordinary project made from one).
const { check, start, openProject, done } = require('./lib.cjs');
const OUT = process.env.SHOTS || '';

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(30000);
  await page.addInitScript(() => { localStorage.setItem('archicut-6-quality', 'performance'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  await openProject(page, 'מול הים');

  const floors = async () => (await page.getByTestId('floors-panel').innerText()).replace(/\s+/g, ' ');
  const panel = page.getByTestId('design6');
  await panel.scrollIntoViewIfNeeded();
  check(await panel.locator('.style6-card').count() === 14, 'the design panel shows 14 style cards');
  for (const l of ['מודרני', 'יוקרתי', 'מינימליסטי', 'ים תיכוני', 'כפרי', 'סקנדינבי', 'תעשייתי', 'קלאסי', 'בוהו', 'Japandi', 'טבעי', 'עיצוב חם', 'גוונים בהירים', 'גוונים כהים'])
    check((await panel.locator('.style6-grid').innerText()).includes(l), `style "${l}" is offered`);
  const scope = await panel.getByRole('combobox', { name: 'היקף העיצוב' }).locator('option').allInnerTexts();
  check(scope.length >= 3 && scope.some((s) => s.includes('כל')), `the scope can be the whole house or one room (${scope.length} options)`);

  // ---- preview ----
  const f0 = await floors();
  await panel.getByTestId('style-japandi').click();
  check(await panel.getByTestId('style-japandi').getAttribute('aria-pressed') === 'true', 'a click picks the style');
  await panel.getByRole('button', { name: /תצוגה מקדימה/ }).click();
  await page.waitForSelector('[data-testid="compare6"]', { timeout: 120000 });
  const imgs = await page.locator('[data-testid="compare6"] img').evaluateAll((l) => l.map((i) => i.naturalWidth));
  check(imgs.length === 2 && imgs.every((w) => w > 100), `the preview shows a before and an after picture (${imgs})`);
  check(await floors() === f0, 'a preview changes nothing in the project');
  if (OUT) await page.getByRole('dialog').screenshot({ path: `${OUT}/design-preview.png` });
  await page.getByRole('dialog').getByRole('button', { name: 'החלת הסגנון' }).click();
  await page.waitForTimeout(600);
  const msg = await panel.getByTestId('style-msg').innerText();
  check(/הוחל על \d+ חדרים/.test(msg), `the style is applied to the rooms (${msg})`);
  const f1 = await floors();
  check(f1 !== f0, 'room floors changed');
  check(await panel.getByTestId('alt-row').count() === 1, 'the design before the change was kept as an alternative');

  // ---- undo is one step ----
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(400);
  check(await floors() === f0, 'one undo returns the floors as before');
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(400);
  check(await floors() === f1, 'redo applies the style again');

  // ---- alternatives ----
  const alts = panel.getByTestId('alts6');
  await alts.getByTestId('alt-row').first().getByRole('button', { name: 'השוואה' }).click();
  await page.waitForSelector('[data-testid="compare6"]', { timeout: 120000 });
  check(await page.getByRole('slider', { name: 'השוואה לפני ואחרי' }).count() === 1, 'an alternative can be compared with the current design');
  await page.keyboard.press('Escape');
  await alts.getByRole('button', { name: 'שחזור' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'שחזור' }).click();
  await page.waitForTimeout(500);
  check(await floors() === f0, 'restoring the alternative brings back the earlier floors');

  // ---- furnishing a room ----
  const fs = panel.getByTestId('furnish6');
  const rooms = await fs.getByRole('combobox', { name: 'חדר לריהוט' }).locator('option').allInnerTexts();
  check(rooms.length >= 5, `the furnishing list has the rooms (${rooms.length})`);
  const target = rooms.find((r) => r.includes('אורחים')) || rooms[rooms.length - 1];
  await fs.getByRole('combobox', { name: 'חדר לריהוט' }).selectOption({ label: target });
  const uses = await fs.getByRole('combobox', { name: 'ייעוד החדר' }).locator('option').allInnerTexts();
  check(uses.length >= 9, `room uses are offered (${uses.length})`);
  await fs.getByRole('combobox', { name: 'ייעוד החדר' }).selectOption('office');
  await fs.getByTestId('furnish-room').click();
  await page.waitForTimeout(400);
  const fm = await fs.getByTestId('furnish-msg').innerText();
  const added = Number((fm.match(/נוספו (\d+)/) || [])[1] || 0);
  check(added >= 3, `the room is furnished as an office (${fm.slice(0, 80)})`);
  await fs.getByTestId('check-room').click();
  await page.waitForTimeout(300);
  const issues = await fs.getByTestId('layout-issues').innerText();
  check(!/חוסם דלת|מחוץ לחדר|חפיפה/.test(issues), `the layout check finds no blocked door, overlap or item outside (${issues.slice(0, 80)})`);
  if (OUT) await page.screenshot({ path: `${OUT}/design-furnished.png` });

  // ---- template gallery ----
  await page.goto(page.url().split('#')[0]);
  await page.waitForSelector('.proj-card');
  const cards0 = await page.locator('.proj-card').count();
  await page.getByRole('button', { name: /תבניות והשראה/ }).click();
  const dlg = page.getByRole('dialog', { name: 'תבניות והשראה' });
  let total = 0, pics = 0;
  for (const g of ['בתים ודירות', 'חדרים', 'גינות, פארקים ושכונות']) {
    await dlg.getByRole('radio', { name: g }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('.tpl6-card .tpl6-img')].every((e) => !e.querySelector('.spin6')), null, { timeout: 240000 });
    total += await dlg.locator('.tpl6-card').count();
    pics += (await dlg.locator('.tpl6-card img').evaluateAll((l) => l.filter((i) => i.naturalWidth > 100))).length;
  }
  check(total === 15, `the gallery has 15 templates: 14 of 6.0 and the house of 6.1 (${total})`);
  check(pics === total, `every template has a picture rendered from its project (${pics})`);
  check((await dlg.innerText()).includes('תכנון רעיוני בלבד'), 'the neighbourhood templates say they are concept planning only');
  if (OUT) await dlg.screenshot({ path: `${OUT}/templates.png` });
  await dlg.getByTestId('tpl-compound').getByRole('button', { name: /פרויקט חדש מהתבנית/ }).click();
  await page.waitForTimeout(1500);
  check(/#\/p\//.test(page.url()), 'a template opens as a project');
  check((await page.locator('header').innerText()).includes('מתחם מגורים'), 'the new project is named after the template');
  await page.goto(page.url().split('#')[0]);
  await page.waitForSelector('.proj-card');
  check(await page.locator('.proj-card').count() === cards0 + 1, 'one new project was added');
  const card = page.locator('.proj-card', { hasText: 'מתחם מגורים' }).first();
  check(await card.locator('.badge').count() === 0, 'the new project is an ordinary project, not a demo');
  await page.getByRole('button', { name: /תבניות והשראה/ }).click();
  await dlg.getByRole('radio', { name: 'חדרים' }).click();
  await dlg.getByTestId('tpl-room-living').getByRole('button', { name: /פרויקט חדש מהתבנית/ }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('tab', { name: /תלת/ }).first().click().catch(() => {});
  await page.waitForTimeout(2500);
  if (OUT) await page.screenshot({ path: `${OUT}/template-living-3d.png` });
  check((await page.locator('canvas').count()) > 0, 'the room template opens in 3D');

  done(errors);
  await browser.close();
})();
