// 6.1: lesson 13 of the guide, step by step with the names that are written there: a template, a pocket door, measuring,
// hidden light, a street with neighbours, the walk, a professional render, a film, and everything there after a reload.
const fs = require('fs');
const path = require('path');
const { check, start, done } = require('./lib.cjs');
const { clickWorld } = require('./site_lib.cjs');
const { atLevel, lit, hood, again } = require('./view_lib.cjs');
const { record } = require('./film_lib.cjs');
const P = 'bld-plan';

/** The names in bold of the lesson, as the guide writes them. */
const LESSON = (() => {
  const all = fs.readFileSync(path.join(__dirname, '../docs/guide-he.md'), 'utf8'), from = all.indexOf('### שיעור 13');
  return all.slice(from, all.indexOf('\n## ', from));
})();
const used = new Set();
/** A name from the lesson. */
const L = (name) => { used.add(name); if (!LESSON.includes(`**${name}**`)) throw new Error(`the lesson does not mention ${name}`); return name; };

(async () => {
  const { browser, page, errors } = await start({ width: 1536, height: 730 });
  page.setDefaultTimeout(30000);
  await atLevel(page);
  const saved = (name) => page.evaluate(async (n) => {
    const open = indexedDB.open('archicut-ai'), db = await new Promise((r) => { open.onsuccess = () => r(open.result); });
    const all = await new Promise((r) => { const q = db.transaction('projects').objectStore('projects').getAll(); q.onsuccess = () => r(q.result); });
    return all.filter((x) => x?.name?.startsWith?.(n) && x.data?.walls).sort((a, b) => b.updatedAt - a.updatedAt)[0]?.data ?? null;
  }, name);
  const aside = page.locator('aside').first(), wait = (ms) => page.waitForTimeout(ms);
  /** Yes, close it without saving. */
  const sure = async () => { const b = page.locator('button.btn.primary, button.btn.danger', { hasText: /^סגירה$/ }); if (await b.count()) await b.first().click(); await wait(200); };
  const esc = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await wait(150); };

  // 1. a house from a template
  await page.getByRole('button', { name: new RegExp(L('תבניות והשראה')) }).click();
  const gallery = page.getByRole('dialog', { name: 'תבניות והשראה' });
  await gallery.getByRole('radio', { name: L('בתים ודירות') }).click();
  await gallery.locator('.tpl6-card', { hasText: L('בית מודרני') }).first().getByRole('button', { name: new RegExp(L('פרויקט חדש מהתבנית')) }).click();
  await page.waitForSelector(`[data-testid="${P}"]`); await wait(1500);
  const d = await saved('בית מודרני');
  check(!!d, `a house from the template: ${d?.walls.length} walls, ${d?.rooms.length} rooms`);

  // 2. a pocket door
  const inner = d.openings.filter((o) => o.kind === 'door').map((o) => { const w = d.walls.find((x) => x.id === o.wallId), l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y); return { id: o.id, x: w.a.x + ((w.b.x - w.a.x) * o.pos) / l, y: w.a.y + ((w.b.y - w.a.y) * o.pos) / l }; });
  let pocket = false, tries = 0;
  for (const o of inner) {
    tries++;
    await clickWorld(page, o.x, o.y, P); await wait(250);
    const panel = aside.getByTestId('door61');
    if (await panel.count()) {
      check(tries > 1 || (await aside.innerText()).includes(L('דלת כיס (נכנסת לתוך הקיר)')), 'a door has its settings');
      await panel.getByRole('radio', { name: L('כנף אחת') }).click(); await wait(250);
      if (!(await aside.locator('.notice.warn').count())) pocket = true;
      else { await panel.getByRole('radio', { name: L('לצד סוף הקיר') }).click().catch(() => {}); await wait(250); pocket = !(await aside.locator('.notice.warn').count()); }
      if (pocket) { await aside.getByTestId('open-state').getByRole('radio', { name: L('חצי פתוחה'), exact: true }).click(); await wait(200); break; }
      await panel.getByRole('radio', { name: 'ללא' }).click();
    }
    await esc();
  }
  check(pocket && await page.locator(`[data-testid="${P}"] [data-pocket]`).count() === 1, `door ${tries} of ${inner.length} goes into the wall, and is drawn so in the plan`);
  await esc();

  // 3. measuring
  await page.keyboard.press('m'); await wait(200);
  const tool = page.getByTestId('measure-panel');
  await tool.getByRole('radio', { name: L('חדר שלם') }).click();
  const living = d.rooms.find((r) => /סלון/.test(r.name)), at = living.seed;
  await clickWorld(page, at.x, at.y, P); await wait(300);
  check(/מ״ר/.test(await tool.getByTestId('measure-list').innerText()), `the living room is measured with one click (${(await tool.getByTestId('measure-list').innerText()).replace(/\s+/g, ' ').trim()})`);
  const lines = () => page.locator(`[data-testid="${P}"] text`).count(), few = await lines();
  await tool.getByLabel(L('שרשראות מידה מחוץ לבית (פינות ופתחים)')).check(); await wait(300);
  const more = await lines();
  check(more > few + 8, `the chains of measures come by themselves (${few} → ${more} texts)`);
  await tool.getByRole('button', { name: L('סיום') }).click(); await esc();

  // 4. hidden light in the ceiling
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/plan.png` });
  check((await aside.innerText()).includes(L('ריצוף החדרים')), 'the rooms are listed beside the plan');
  await aside.getByRole('button', { name: 'ריצוף סלון' }).first().click(); await wait(300);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/room.png` });
  check(await aside.getByTestId('cove').count() === 1 && (await aside.getByTestId('cove').innerText()).includes(L('תאורה נסתרת בתקרה')), 'the living room shows its ceiling');
  await aside.getByTestId('cove').getByRole('radio', { name: L('הנמכה היקפית') }).click(); await wait(200);
  await esc();

  // 5. the neighbourhood
  await page.getByRole('tab', { name: L('תלת־ממד') }).click();
  await lit(page);
  const bar = page.locator('.view3d-bar');
  await bar.getByRole('button', { name: L('סביבה ותאורה') }).click();
  const env = page.locator('.env-panel').first();
  await env.getByLabel(L('שכונה עם רחוב ובתים שכנים')).check();
  const ms = await hood(page);
  check(ms >= 0, `the house stands in a street (${(ms / 1000).toFixed(1)} s)`);
  await env.getByRole('button', { name: 'סגירת לוח הסביבה' }).click();
  await lit(page);

  // 6. the walk
  await bar.getByRole('button', { name: /^סיור/ }).click(); L('סיור'); await wait(800);
  const card = page.getByTestId('walk-card');
  await card.getByRole('button', { name: L('סיור אוטומטי') }).click(); await wait(2500);
  check(/\d+\/\d+/.test(await card.getByTestId('walk-task').innerText()), `the tour is on its way: ${(await card.getByTestId('walk-task').innerText()).replace(/\s+/g, ' ')}`);
  await page.keyboard.press('Escape'); await wait(500);
  check(await card.count() === 1 && await card.getByTestId('walk-task').count() === 0, 'Escape stops the tour');
  await page.keyboard.press('Escape'); await wait(900);
  check(await card.count() === 0 && await bar.getByRole('radio', { name: 'איזומטרי' }).getAttribute('aria-checked') === 'true', 'and once more ends the walk: the house is seen from outside');
  await lit(page);

  // 7. a picture
  await bar.getByRole('button', { name: L('סטודיו להדמיה') }).click();
  await page.waitForSelector('.photo-panel .shot');
  const photo = page.locator('.photo-panel');
  check((await photo.innerText()).includes(L('זוויות מומלצות')), 'the studio has angles of this house');
  await photo.locator('.shot', { hasText: /סלון/ }).first().click(); await wait(900); await lit(page);
  await page.locator('.viz-hud').getByRole('button', { name: L('לילה') }).click(); await wait(900); await lit(page);
  check(await page.locator('.viz-hud').getByRole('button', { name: 'לילה' }).getAttribute('aria-pressed') === 'true', 'the living room at night, with the hidden light');
  await photo.getByTestId('shot-save').click(); L('שמירת הזווית'); await wait(400);
  await photo.getByRole('radiogroup', { name: 'איכות הרינדור הסופי' }).getByRole('radio', { name: L('נמוכה') }).click();
  await photo.getByLabel('גודל הרינדור').selectOption('1280');
  await photo.getByTestId('pro-start').click(); L('התחלת רינדור');
  await page.waitForSelector('.pro-window[data-phase=render]', { timeout: 120000 });
  await page.getByRole('button', { name: 'סיום עכשיו' }).click();
  await page.getByRole('button', { name: L('המשך עבודה') }).click().catch(() => {});
  await page.waitForFunction(() => /מוכן|מוכנה/.test(document.querySelector('[data-testid=pro-tag], .pro-tag')?.textContent ?? document.querySelector('.pro-window')?.textContent ?? ''), null, { timeout: 120000 });
  if (await page.getByTestId('pro-tag').count()) await page.getByTestId('pro-tag').click();
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByTestId('pro-save').click()]);
  const pic = `${process.env.SHOTS || '.'}/lesson.png`; await file.saveAs(pic);
  check(fs.statSync(pic).size > 60000, `the render is a file (${Math.round(fs.statSync(pic).size / 1024)} KB)`);
  await page.getByRole('button', { name: 'סגירת הרינדור' }).click(); await wait(300);
  await sure();

  // 8. a film
  await page.getByRole('radio', { name: L('סרטון'), exact: true }).click();
  await page.waitForFunction(() => +document.querySelector('[data-testid=film-bar] input')?.max > 1, null, { timeout: 60000 });
  await page.getByRole('radio', { name: L('קצר'), exact: true }).click(); await page.getByLabel(L('כותרת פתיחה')).check(); await wait(1200);
  await page.getByTestId('film-play').click(); await wait(2500);
  check(Number(await page.getByLabel('מקום בסרטון').inputValue()) > 0.5, 'the film plays');
  await page.getByRole('button', { name: 'השהיית הסרטון' }).click();
  await page.getByRole('radiogroup', { name: 'איכות הסרטון' }).getByRole('radio', { name: 'נמוכה' }).click();
  await page.getByRole('radio', { name: '720p' }).click();
  check((await page.getByTestId('film-start').innerText()).includes(L('יצירת הסרטון')), 'and can be made');
  await record(page, { pictures: 8 });
  check((await page.getByTestId('film-save').innerText()).includes(L('הורדת הסרטון')), 'the film is ready to be saved');
  await page.getByRole('button', { name: 'סגירת הסרטון' }).click(); await wait(300);
  await sure();

  // and everything is there after a reload
  await again(page);
  await page.waitForSelector(`[data-testid="${P}"], canvas[data-state]`);
  const e = await saved('בית מודרני');
  const room = e.rooms.find((r) => r.id === living.id);
  check(e.openings.filter((o) => o.pocket).length === 1 && e.measures?.length === 1 && !!room.ceiling?.cove && !!e.around?.on && e.cameras?.length === (d.cameras?.length ?? 0) + 1 && !!e.film,
    `after a reload: pocket door, measure, hidden light, neighbourhood, angle and film (${[e.openings.filter((o) => o.pocket).length, e.measures?.length, !!room.ceiling?.cove, !!e.around?.on, e.cameras?.length, !!e.film].join()})`);
  const bold = [...new Set([...LESSON.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => m[1]))].filter((b) => !/:$/.test(b) && !used.has(b));
  check(bold.length <= 8, `the names of the lesson were used as they are written (left: ${bold.join(', ') || 'none'})`);

  done(errors);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
