// 4.0 wall design in a real browser: the live preview of a wall face (it shows a material before it is applied, and
// openings stay open), the optional "choose, then apply" mode, moving and centring a wallpaper on the face, keeping
// its proportions, the same finish on both faces, a separate design for each room on one long face, the wallpaper
// styles (46 wallpapers, stone-like included), one finish for the walls of the whole house after a confirmation
// (locked walls and outer faces are left alone, and it can be undone), and everything kept in 3D, after a refresh and
// in the project file.
const fs = require('fs');
const { check, start, done, BASE } = require('./lib.cjs');
const { clickWorld, setField, fieldValue, canvasInk } = require('./site_lib.cjs');
// 5.0: the 4.0 face designer is in a section that opens on request (a click on a wall surface comes first).
const openAdv = async (page) => { const a = page.getByTestId('adv-faces'); if (await a.count() && await a.getAttribute('open') === null) { await a.locator('summary').click(); await page.waitForTimeout(250); } };

const P = 'bld-plan';
const tool = (page, name) => page.locator('.toolbar').getByRole('button', { name, exact: true }).click();
const aside = (page) => page.locator('aside').first();
const toastText = async (page) => (await page.locator('.toast').allInnerTexts()).join(' ');
const esc = async (page) => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(150); };
/** A short fingerprint of a canvas's pixels (equal pictures give equal numbers). */
/** Pixels of a canvas, read from a copy (so the page's own canvas is never read back). */
const PIX = (c) => { const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0); return g.getImageData(0, 0, o.width, o.height).data; };
const canvasHash = (loc) => loc.evaluate((c, src) => { const d = new Function('return ' + src)()(c); let h = 7; for (let i = 0; i < d.length; i += 8) h = (h * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) >>> 0; return h; }, PIX.toString());
/** Number of canvas pixels of one colour (± tol). */
const countColor = (loc, rgb, tol = 4) => loc.evaluate((c, [r, g, b, t, src]) => { const d = new Function('return ' + src)()(c); let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) <= t && Math.abs(d[i + 1] - g) <= t && Math.abs(d[i + 2] - b) <= t) n++; return n; }, [...rgb, tol, PIX.toString()]);
// 5.0: the aside also lists the materials of the open surface picker, so a check looks at what the faces have.
const facesText = async (page) => (await page.locator('[data-testid="face-L"] .mat-current, [data-testid="face-R"] .mat-current, [data-testid^="face-"] .mat-current').allInnerTexts()).join(' ');
const current = async (scope) => (await scope.locator('.mat-current').first().innerText()).replace(/\s+/g, ' ');
async function openPicker(scope) { const b = scope.getByRole('button', { name: 'בחירת חומר' }); if (await b.count()) await b.first().click(); }
async function pickMaterial(scope, query, label) {
  await openPicker(scope);
  await scope.getByRole('textbox', { name: /חיפוש חומר/ }).first().fill(query);
  await scope.locator('.mat-item', { hasText: label }).first().click();
}

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(15000);

  // ---- a 10 × 8 m house, a partition and two rooms ----
  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('button', { name: /תכנון מבנים ועיצוב פנים/ }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'בית חדש במידות חוץ' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'רוחב (מזרח–מערב)' }).fill('10');
  await dlg.getByRole('textbox', { name: 'עומק (צפון–דרום)' }).fill('8');
  await dlg.getByRole('button', { name: 'יצירה' }).click();
  await page.waitForTimeout(400);
  await esc(page);
  await tool(page, 'קירות');
  await clickWorld(page, 5000, 0, P);
  await clickWorld(page, 5000, 8000, P);
  await esc(page);
  await tool(page, 'חדר');
  await clickWorld(page, 2500, 4000, P);
  await tool(page, 'חדר');
  await clickWorld(page, 7500, 4000, P);
  await page.waitForTimeout(250);
  await esc(page);
  await clickWorld(page, 7500, 4000, P);
  await page.waitForTimeout(250);
  await aside(page).getByRole('textbox', { name: 'שם החדר' }).fill('חדר שינה');
  await esc(page);
  await clickWorld(page, 2500, 4000, P);
  await page.waitForTimeout(250);
  await aside(page).getByRole('textbox', { name: 'שם החדר' }).fill('סלון');
  await esc(page);
  // A window in the long south wall.
  await tool(page, 'חלון');
  await clickWorld(page, 1300, 125, P);
  await esc(page);

  // ---- the face preview ----
  await clickWorld(page, 2500, 125, P);
  await page.waitForTimeout(300);
  await openAdv(page);
  const inner = page.locator('[data-testid^="face-"]', { hasText: 'פונה אל:' }).first();
  const outer = page.locator('[data-testid^="face-"]', { hasText: 'פונה החוצה' }).first();
  check(await inner.count() === 1 && await outer.count() === 1, 'the south wall shows its inner and outer faces');
  const prev = inner.locator('canvas');
  check(await prev.count() === 1 && await page.locator('[data-testid^="wall-face-preview-"]').count() === 2, 'each face has a live preview drawing');
  const len = Number(await prev.getAttribute('data-len'));
  check(len > 9000 && len < 10000, `the preview is as long as the inner face (${len} mm)`);
  const WIN = [213, 229, 239];
  const win0 = await countColor(prev, WIN);
  check(win0 > 100, `the window is drawn open in the preview (${win0} px)`);

  // hover shows a material before it is applied
  const facePicker = inner.locator('.mat-picker').first();
  await openPicker(facePicker);
  await facePicker.getByRole('textbox', { name: /חיפוש חומר/ }).fill('פרחוני');
  const h0 = await canvasHash(prev);
  await facePicker.locator('.mat-item', { hasText: 'טפט פרחוני' }).first().hover();
  await page.waitForTimeout(250);
  check(await prev.getAttribute('data-preview') === '1' && /תצוגה מקדימה – עוד לא הוחל/.test(await inner.innerText()), 'pointing at a wallpaper shows it on the face preview, marked "not applied yet"');
  check(await canvasHash(prev) !== h0 && !/טפט פרחוני/.test(await current(facePicker)), 'the preview changes but the wall keeps its material');
  await page.mouse.move(5, 5);
  await page.waitForTimeout(250);
  check(await prev.getAttribute('data-preview') === '0' && await canvasHash(prev) === h0, 'moving away ends the preview and the face looks as before');

  // two steps: choose, then apply
  await facePicker.getByLabel(/לבחור קודם ולהחיל/).check();
  await facePicker.getByRole('textbox', { name: /חיפוש חומר/ }).fill('גאומטרי');
  await facePicker.locator('.mat-item', { hasText: 'טפט גאומטרי' }).first().click();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(250);
  check(await facePicker.getByTestId('mat-pending').count() === 1 && !/טפט גאומטרי/.test(await current(facePicker)) && await prev.getAttribute('data-preview') === '1', 'in two-step mode a click only chooses: the face shows it as a preview and nothing changes yet');
  check(await page.evaluate(() => localStorage.getItem('archicut-mat-two-step')) === '1', 'the two-step setting is remembered in this browser');
  await facePicker.getByTestId('mat-pending').getByRole('button', { name: 'החלה' }).click();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);
  const cur1 = await current(facePicker), pv1 = await prev.getAttribute('data-preview');
  check(/טפט גאומטרי/.test(cur1) && pv1 === '0', `"החלה" applies the geometric wallpaper (${cur1}; preview ${pv1})`);
  check(await countColor(prev, WIN) === win0, 'the wallpaper does not cover the window');
  await facePicker.getByLabel(/לבחור קודם ולהחיל/).uncheck();
  await facePicker.getByRole('button', { name: 'סגירה' }).click();

  // keep the proportions
  const lock = facePicker.getByLabel(/שמירת פרופורציות/);
  check(await lock.isChecked(), 'keeping proportions is on for wallpapers');
  await setField(page, 'רוחב אריח / דוגמה', '0.8', facePicker);
  check(await fieldValue(page, 'גובה אריח / דוגמה', facePicker) === '0.8', 'changing the width of a 40 × 40 wallpaper to 80 cm makes it 80 × 80 (no stretching)');
  await lock.uncheck();
  await setField(page, 'רוחב אריח / דוגמה', '0.6', facePicker);
  check(await fieldValue(page, 'גובה אריח / דוגמה', facePicker) === '0.8', 'with the lock off, width and height can differ (60 × 80)');
  await setField(page, 'רוחב אריח / דוגמה', '0.8', facePicker);
  await lock.check();

  // move and centre the pattern
  const m0 = await canvasHash(prev);
  await setField(page, 'הזזת הדוגמה – אופקית', '0.1', facePicker);
  await setField(page, 'הזזת הדוגמה – אנכית', '0.05', facePicker);
  const m1 = await canvasHash(prev);
  check(m1 !== m0, 'moving the wallpaper by 10 cm across and 5 cm up moves it in the preview');
  await facePicker.getByRole('button', { name: 'מרכוז הדוגמה' }).click();
  await page.waitForTimeout(200);
  const cx = await fieldValue(page, 'הזזת הדוגמה – אופקית', facePicker);
  check(await canvasHash(prev) !== m1 && cx !== '0.1', `"מרכוז הדוגמה" centres the pattern on the face (shift ${cx} m)`);
  await facePicker.getByRole('button', { name: 'ביטול ההזזה' }).click();
  await page.waitForTimeout(200);
  check(await canvasHash(prev) === m0 && await fieldValue(page, 'הזזת הדוגמה – אופקית', facePicker) === '0', 'cancelling the shift brings back exactly the original placement');
  await setField(page, 'הזזת הדוגמה – אופקית', '0.1', facePicker);
  await setField(page, 'הזזת הדוגמה – אנכית', '0.05', facePicker);
  check(await countColor(prev, WIN) === win0, 'the moved wallpaper still leaves the window open');
  await inner.screenshot({ path: 'shots/v4_walls_face.png' });

  // the same finish on the other face, and undo
  const outerBefore = await current(outer);
  const otherBtn = inner.getByRole('button', { name: /^החלה גם על פן/ });
  await otherBtn.click();
  await page.waitForTimeout(300);
  check(/טפט גאומטרי/.test(await current(outer)), 'one click puts the same wallpaper on the other face too');
  await page.getByRole('button', { name: 'ביטול פעולה' }).click();
  await page.waitForTimeout(300);
  check(await current(outer) === outerBefore && /טפט גאומטרי/.test(await current(inner)), 'undo takes it off the other face only');

  // a separate design for each room on the long face
  const chips = inner.locator('[data-testid^="room-chips-"]');
  check(await chips.count() === 1 && /סלון/.test(await chips.innerText()) && /חדר שינה/.test(await chips.innerText()), 'the face looks into two rooms, and offers a separate design for each');
  await chips.getByRole('button', { name: 'חדר שינה' }).click();
  await page.waitForTimeout(300);
  const zone = inner.getByTestId('zone-row');
  check(await zone.count() === 1 && /חדר שינה/.test(await zone.innerText()), 'a zone for the bedroom part of the face is added');
  await pickMaterial(zone, 'פסים אנכיים', 'טפט פסים אנכיים');
  await page.waitForTimeout(300);
  check(/טפט פסים אנכיים/.test(await current(zone)) && /טפט גאומטרי/.test(await current(facePicker)), 'the bedroom part gets striped wallpaper, the living room part keeps the geometric one');
  check(await zone.getByTestId('pattern-move').count() === 1, 'the zone\'s pattern can be moved and centred too');
  await prev.screenshot({ path: 'shots/v4_walls_zone.png' });

  // the wallpaper library and its styles
  await openPicker(facePicker);
  await facePicker.getByRole('textbox', { name: /חיפוש חומר/ }).fill('');
  await facePicker.getByRole('tab', { name: 'טפטים' }).click();
  await page.waitForTimeout(300);
  const items = facePicker.locator('.mat-item');
  const nWp = await items.count();
  const srcs = await items.locator('img').evaluateAll((im) => im.map((x) => x.getAttribute('src') || ''));
  check(nWp === 46 && new Set(srcs).size === 46 && srcs.every((s) => s.length > 200), `46 wallpapers, each with its own preview picture (${nWp}, ${new Set(srcs).size} different)`);
  const styles = facePicker.getByTestId('wp-styles');
  check(await styles.count() === 1 && (await styles.getByRole('tab').count()) === 15, 'wallpapers can be filtered by style (14 styles)');
  await facePicker.screenshot({ path: 'shots/v4_walls_library.png' });
  await styles.getByRole('tab', { name: 'דמוי אבן ולבנים' }).click();
  const stone = await items.allInnerTexts();
  check(stone.length === 4 && stone.some((t) => /אבן ירושלמית/.test(t)) && stone.some((t) => /אבן פראית/.test(t)) && stone.some((t) => /צפחה/.test(t)), `stone-like wallpapers: ${stone.join(', ')}`);
  await styles.getByRole('tab', { name: 'חדרי ילדים' }).click();
  const kids = await items.allInnerTexts();
  check(kids.length === 4 && kids.some((t) => /עננים/.test(t)), `wallpapers for children's rooms: ${kids.join(', ')}`);
  await styles.getByRole('tab', { name: 'כל הסגנונות' }).click();
  await facePicker.getByRole('textbox', { name: /חיפוש חומר/ }).fill('צפחה');
  check((await items.allInnerTexts()).some((t) => /טפט דמוי אבן צפחה/.test(t)), 'Hebrew search finds the slate-like wallpaper');
  await facePicker.getByRole('button', { name: 'סגירה' }).click();

  // the project file keeps the shift
  await esc(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'שמירת קובץ פרויקט לגיבוי' }).click()]);
  await dl.saveAs('out/v4-walls.archicut');
  const bd = JSON.parse(fs.readFileSync('out/v4-walls.archicut', 'utf8')).projects[0].data;
  check(bd.walls.some((w) => [w.left, w.right].some((f) => f.material === 'wp-geo' && f.ox === 100 && f.oy === 50 && f.tw === 800 && f.th === 800)), 'the project file keeps the wallpaper, its 80 × 80 size and its 10 / 5 cm shift');
  check(bd.walls.some((w) => (w.zones || []).some((z) => z.name === 'חדר שינה' && z.finish.material === 'wp-stripes-v' && z.s0 !== null)), 'the project file keeps the bedroom zone on the shared face');

  // ---- one finish for the walls of the whole house ----
  await clickWorld(page, 125, 4000, P);
  await page.waitForTimeout(300);
  await aside(page).getByRole('button', { name: /נעילה/ }).click();
  await esc(page);
  const house = page.getByTestId('house-walls');
  check(await house.count() === 1, 'with nothing selected, the panel offers a design for the walls of the whole house');
  await pickMaterial(house.locator('.mat-picker'), 'פרחוני', 'טפט פרחוני');
  await house.getByRole('radio', { name: 'רק קירות פנימיים' }).click();
  await house.getByRole('button', { name: 'החלה על קירות הבית…' }).click();
  let text = await page.getByRole('dialog').innerText();
  check(/2 פנים של קירות/.test(text), 'limited to interior walls, it would change the 2 faces of the partition');
  await page.getByRole('dialog').getByRole('button', { name: 'ביטול' }).click();
  await house.getByRole('radio', { name: 'כל הקירות מבפנים' }).click();
  await house.getByRole('button', { name: 'החלה על קירות הבית…' }).click();
  text = await page.getByRole('dialog').innerText();
  await page.screenshot({ path: 'shots/v4_walls_house.png' });
  check(/5 פנים של קירות/.test(text) && /2 חדרים/.test(text) && /קיר נעול אחד לא ישתנה/.test(text) && /הצד החיצוני/.test(text), 'the confirmation says how many faces change (5), that the locked wall and the outer faces stay as they are');
  await page.getByRole('dialog').getByRole('button', { name: 'ביטול' }).click();
  await clickWorld(page, 5000, 4000, P);
  await page.waitForTimeout(300);
  check(!/טפט פרחוני/.test(await facesText(page)) && (await facesText(page)).length > 0, 'cancelling the confirmation changes nothing');
  await esc(page);
  check(/טפט פרחוני/.test(await current(house)), 'the chosen material is still there after selecting a wall and coming back');
  await house.getByRole('button', { name: 'החלה על קירות הבית…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'החלה על כל הקירות' }).click();
  await page.waitForTimeout(400);
  check(/על 5 פנים/.test(await toastText(page)), `confirmed: ${await toastText(page)}`);
  await clickWorld(page, 5000, 4000, P);
  await page.waitForTimeout(300);
  const partFaces = page.locator('[data-testid="face-L"], [data-testid="face-R"]');
  check(/טפט פרחוני/.test(await current(partFaces.nth(0))) && /טפט פרחוני/.test(await current(partFaces.nth(1))), 'both faces of the partition got the floral wallpaper');
  await esc(page);
  await clickWorld(page, 125, 4000, P);
  await page.waitForTimeout(300);
  check(!/טפט פרחוני/.test(await facesText(page)) && (await facesText(page)).length > 0, 'the locked wall was left as it was');
  await esc(page);
  await clickWorld(page, 2500, 7875, P);
  await page.waitForTimeout(300);
  check(/טפט פרחוני/.test(await current(page.locator('[data-testid^="face-"]', { hasText: 'פונה אל:' }))) && !/טפט פרחוני/.test(await current(page.locator('[data-testid^="face-"]', { hasText: 'פונה החוצה' }))), 'an outer wall changed inside only');
  await esc(page);
  await clickWorld(page, 2500, 125, P);
  await page.waitForTimeout(300);
  check(await page.locator('[data-testid^="face-"]', { hasText: 'פונה אל:' }).getByTestId('zone-row').count() === 1, 'the bedroom zone on the south wall is kept on top');
  await esc(page);
  await page.getByRole('button', { name: 'ביטול פעולה' }).click();
  await page.waitForTimeout(300);
  await clickWorld(page, 5000, 4000, P);
  await page.waitForTimeout(300);
  check(!/טפט פרחוני/.test(await facesText(page)) && (await facesText(page)).length > 0, 'one undo takes the whole-house design back');
  await esc(page);

  // ---- 3D, refresh ----
  await page.getByRole('tab', { name: /תלת/ }).click();
  await page.waitForTimeout(1500);
  check(await canvasInk(page, '[data-testid="bld-3d"]') > 0.05, 'the designed walls draw in 3D');
  await page.reload();
  await page.waitForSelector(`[data-testid="${P}"], .proj-card`);
  if (await page.locator('.proj-card').count()) {
    const names = await page.locator('.proj-card .name').allInnerTexts();
    const mine = names.find((n) => /מבנה|תכנון/.test(n) && !/הדגמה/.test(n));
    await page.locator('.proj-card .name', { hasText: mine }).first().click();
  }
  await page.waitForTimeout(800);
  if (await page.getByRole('tab', { name: /תוכנית/ }).count()) await page.getByRole('tab', { name: /תוכנית/ }).first().click();
  await page.waitForTimeout(300);
  await clickWorld(page, 2500, 125, P);
  await page.waitForTimeout(300);
  await openAdv(page);
  const after = page.locator('[data-testid^="face-"]', { hasText: 'פונה אל:' }).first();
  check(/טפט גאומטרי/.test(await current(after)) && await fieldValue(page, 'הזזת הדוגמה – אופקית', after.locator('.mat-picker').first()) === '0.1', 'after a refresh the south wall keeps its wallpaper and its shift');

  done(errors);
  await browser.close();
})().catch((e) => { console.log('FAIL exception: ' + e.message.split('\n').slice(0, 12).join(' | ') + ' ' + ((e.stack || '').match(/t_v4_walls\.cjs:\d+/) || [''])[0]); process.exitCode = 1; process.exit(1); });
