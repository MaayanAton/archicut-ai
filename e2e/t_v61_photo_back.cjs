// 6.1: the studio can be opened from every kind of view (a parallel one, in a walk, over the dollhouse, with neighbours),
// shows its angles there, and gives the view back as it was.
const { check, start, openProject, done } = require('./lib.cjs');
const { atLevel, to3d, calm, lit, hood, look, mean } = require('./view_lib.cjs');
const { openPhoto, pictures, names, choose, follow, framed, shift } = require('./photo_lib.cjs');

const NAME = 'הדגמה: בית פרטי דו־קומתי';
(async () => {
  const { browser, page, errors } = await start({ width: 1536, height: 730 });
  page.setDefaultTimeout(30000);
  await atLevel(page);
  await openProject(page, NAME); await to3d(page); await lit(page);
  const bar = page.locator('.view3d-bar'), shown = async (name) => { await bar.getByRole('button', { name: 'תצוגה', exact: true }).click(); await page.getByRole('radio', { name, exact: true }).click(); await page.waitForTimeout(300); await bar.getByRole('button', { name: 'תצוגה', exact: true }).click(); await page.waitForTimeout(900); await calm(page); };
  const same = async (a, what) => { const s = shift(a, await look(page), 48, 27); check(s[0] === 0 && s[1] === 0 && s[2] > 0.9, `${what}: the closed studio gives it back (${s[2].toFixed(3)} at ${s[0]}, ${s[1]})`); };
  const shut = async () => { await page.getByLabel('סגירת הסטודיו').click(); await page.waitForTimeout(600); await lit(page); };
  /** Opens the studio, takes a room, and closes it again. */
  const called = () => bar.evaluate((b) => [...b.querySelectorAll('[role=radio][aria-checked=true], button[aria-pressed=true]')].map((x) => x.textContent.trim()).join());
  const visit = async (what, shot, watch) => {
    const before = await look(page), name = await called();
    await openPhoto(page);
    await page.waitForTimeout(600); await calm(page);
    const at = mean(await framed(page));
    await page.screenshot({ path: `shots/back-${shot}-open.png` });
    const room = (await names(page)).find((n) => /סלון/.test(n));
    if (watch) {
      // (From outside into a room: its light is worked out again there, and the picture must not wait for it in the sun's brightness.)
      const b = await follow(page, room), end = b.at(-1), most = Math.max(...b.slice(1));
      check(most < end * 1.25 + 8, `${what}: into a room, never much brighter than in the end (${b.map(Math.round).join(' ')})`);
    }
    await choose(page, room);
    await page.screenshot({ path: `shots/back-${shot}-room.png` });
    const lens = await page.getByTestId('lens').count();
    check(at > 20 && lens === 1, `${what}: the studio shows it, and a room with a lens`);
    await shut();
    await same(before, what);
    check(await called() === name, `and the bar tells what it is: ${name || 'nothing'}`);
  };

  await visit('the whole house', 'whole', true);
  await shown('מקבילי');
  await visit('a parallel view', 'flat');
  await shown('פרספקטיבה');
  const doll = bar.getByRole('button', { name: /בית בובות/ }), closed = await look(page);
  await doll.click(); await page.waitForTimeout(1200); await lit(page);
  await visit('the dollhouse', 'doll');
  check(await doll.getAttribute('aria-pressed') === 'true', 'the dollhouse is still open');
  await doll.click(); await page.waitForTimeout(1200); await lit(page);
  const again = shift(closed, await look(page), 48, 27);
  check(again[0] === 0 && again[1] === 0 && again[2] > 0.95 && await doll.getAttribute('aria-pressed') === 'false', `pressed again, the house is closed and seen as before (${again[2].toFixed(3)})`);
  await bar.getByRole('button', { name: /^סיור/ }).click(); await page.waitForTimeout(1500); await lit(page);
  await visit('a walk', 'walk');
  check(await page.locator('.walk-card').count() === 1, 'and the walk goes on');
  await page.keyboard.press('Escape'); await page.waitForTimeout(900);

  // ---------- with neighbours
  await bar.getByRole('button', { name: /סביבה ותאורה/ }).click();
  await page.locator('label', { hasText: 'שכונה עם רחוב ובתים שכנים' }).first().click();
  check(await hood(page) >= 0, 'neighbours around the house');
  await page.getByLabel('סגירת לוח הסביבה').click(); await page.waitForTimeout(400); await lit(page);
  await openPhoto(page);
  const ms = await pictures(page), list = await names(page);
  check(ms >= 0, `small pictures of its angles with them after ${ms} ms: ${list.join(', ')}`);
  await page.screenshot({ path: 'shots/back-hood.png' });
  await choose(page, list[0]);
  await page.screenshot({ path: 'shots/back-hood-front.png' });
  const wide = await page.locator('.photo-panel').evaluate((e) => e.scrollWidth - e.clientWidth);
  check(wide <= 0, 'nothing sticks out of the panel');
  const strip = await page.evaluate(() => { const a = document.querySelector('.viz-hud').getBoundingClientRect(), b = document.querySelector('.photo-panel').getBoundingClientRect(); return { free: a.left - b.right, chips: [...document.querySelectorAll('.viz-hud .chip')].filter((c) => c.getBoundingClientRect().width > 0).length }; });
  check(strip.free > 0 && strip.chips === 7, `the strip of the hour lies beside the panel, with all ${strip.chips} hours`);
  await page.setViewportSize({ width: 1280, height: 600 }); await page.waitForTimeout(900); await calm(page);
  const pick = page.locator('.viz-hud').getByLabel('שעות מוכנות').last();
  check(await page.locator('.viz-hud .chip').first().isHidden() && await pick.isVisible(), 'on a small window the hours are in a list');
  const day = mean(await framed(page));
  await pick.selectOption({ label: 'לילה' }); await page.waitForTimeout(900); await lit(page);
  const night = mean(await framed(page));
  check(night < day * 0.7, `night from the list: ${day.toFixed(0)} → ${night.toFixed(0)}`);
  await page.screenshot({ path: 'shots/back-small-night.png' });

  done(errors);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
