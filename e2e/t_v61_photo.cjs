// 6.1: the photo tab of the studio with a house: the angles that the app finds and their small pictures, the frame, the
// camera (lens, upright walls, steps, focus), saved angles, and the view that is given back afterwards.
const { check, start, openProject, done } = require('./lib.cjs');
const { atLevel, to3d, calm, lit, look, diff, mean, again } = require('./view_lib.cjs');
const { press, openPhoto, pictures, names, choose, framed, points, alike, lens, height, places } = require('./photo_lib.cjs');
const NAME = 'הדגמה: בית פרטי דו־קומתי';

(async () => {
  const { browser, page, errors } = await start({ width: 1536, height: 760 });
  page.setDefaultTimeout(30000);
  await atLevel(page);
  await openProject(page, NAME);
  await to3d(page); await lit(page);
  const before = await look(page);

  // ---------- the angles
  await openPhoto(page);
  await page.waitForTimeout(400); await calm(page);
  const best = await names(page), p = await places(page);
  check(best.length === 6 && new Set(best).size === 6, `six good angles are offered at once: ${best.join(', ')}`);
  check(Math.abs(p.frame.w / p.frame.h - 16 / 9) < 0.01 && p.frame.x >= p.panel.r && p.frame.b <= (p.hud?.y ?? 1e9) && p.frame.r <= p.view.r, `the frame lies beside the panel and above the hour: ${p.frame.w.toFixed(0)}×${p.frame.h.toFixed(0)}`);
  check(p.panel.b <= p.view.b && p.panel.h > 300, `the panel is in the view (${p.panel.h.toFixed(0)} px high)`);
  const ms = await pictures(page);
  check(ms >= 0, `all of them have small pictures after ${ms} ms`);
  check(diff(before, await look(page)) > 1, 'the view has moved into the frame');
  // The small pictures show different things, none of them black or white.
  const small = [];
  for (let i = 0; i < best.length; i++) small.push((await points(page, `.photo-panel li:nth-child(${i + 1}) .shot img`)).px);
  check(small.every((a, i) => mean(a) > 45 && mean(a) < 225 && small.every((b, j) => j <= i || diff(a, b) > 8)), `they are neither dark nor burnt out, and differ: ${small.map((a) => mean(a).toFixed(0)).join(' ')}`);

  // ---------- an angle in a room
  const room = best.find((n) => /סלון/.test(n)) ?? best[2];
  await choose(page, room);
  const inRoom = await framed(page), pic = small[best.indexOf(room)];
  check(alike(inRoom, pic) > 0.93, `"${room}": the view shows what its small picture shows (${alike(inRoom, pic).toFixed(3)})`);
  check(Math.abs(mean(inRoom) - mean(pic)) < 25, `and as bright: ${mean(inRoom).toFixed(0)} and ${mean(pic).toFixed(0)}`);
  check(await page.locator('.shot[aria-pressed=true]').getAttribute('title') === room, 'the chosen angle is marked');
  const h0 = await height(page), l0 = await lens(page);
  check(h0 > 1.1 && h0 < 1.7 && l0 >= 16 && l0 <= 30, `the camera stands at ${h0} m with a lens of ${l0} mm`);
  await page.screenshot({ path: 'shots/photo-room.png' });

  // ---------- the camera
  const slider = page.getByLabel('שדה הראייה');
  await slider.fill(String(Number(await slider.inputValue()) - 6)); await page.waitForTimeout(300); await calm(page);
  const near = await framed(page), l1 = await lens(page);
  check(l1 > l0 * 1.2 && alike(near, inRoom) < 0.9, `a longer lens brings things nearer: ${l0} → ${l1} mm`);
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'המצלמה למעלה' }).click();
  await page.waitForTimeout(300); await calm(page);
  check(Math.abs((await height(page)) - h0 - 0.24) < 0.03, `three steps up: ${h0} → ${await height(page)} m`);
  const wall = page.getByLabel('קירות ישרים (בלי קווים שנוטים)');
  check(await wall.isChecked(), 'upright walls are on for an angle in a room');
  await page.getByLabel('עומק שדה (רקע מטושטש)').check();
  const focus = page.getByLabel('מרחק המיקוד'), f0 = Number(await focus.inputValue());
  check(f0 >= 0.5 && f0 < 40, `what stands in the middle is sharp at first: ${f0} m`);
  const fr = (await places(page)).frame;
  await page.mouse.click(fr.x + fr.w * 0.5, fr.y + fr.h * 0.93); await page.waitForTimeout(300);
  const f1 = Number(await focus.inputValue());
  check(f1 !== f0 && f1 < 6, `a click on the floor in front makes it sharp: ${f0} → ${f1} m`);
  await calm(page);
  await page.screenshot({ path: 'shots/photo-focus.png' });

  // ---------- saving it
  await page.getByTestId('shot-save').click();
  await page.waitForTimeout(300);
  check(await page.getByRole('radio', { name: 'השמורות (1)' }).isChecked(), 'the angle is saved, and the saved ones are shown');
  await page.getByLabel('שם הזווית').fill('הסלון שלנו');
  await page.waitForTimeout(300); await calm(page);
  const saved = await framed(page), l2 = await lens(page);
  // Another shape for the picture, and back to the angle, which brings its own.
  await page.getByLabel('גודל הרינדור').selectOption('a4'); await press(page, 'לאורך'); await page.waitForTimeout(300);
  const a4 = (await places(page)).frame;
  check(Math.abs(a4.w / a4.h - 2480 / 3508) < 0.01, `a page upright: ${a4.w.toFixed(0)}×${a4.h.toFixed(0)}`);
  await page.getByRole('radio', { name: 'זוויות מומלצות' }).click();
  await page.getByRole('button', { name: /^עוד \d+ זוויות/ }).click();
  const all = await names(page), tops = all.filter((n) => /מבט על/.test(n));
  check(all.length > 15 && tops.length >= 2, `all angles: ${all.length}, with every storey from above: ${tops.join(', ')}`);

  // ---------- a storey from above, and the same house with its roof
  await page.getByLabel('גודל הרינדור').selectOption('1280'); await page.waitForTimeout(200);
  await choose(page, tops[0]);
  const top = await framed(page);
  await page.screenshot({ path: 'shots/photo-storey.png' });
  await choose(page, tops[tops.length - 1]);
  const roofless = await framed(page);
  check(diff(top, roofless) > 6, 'the storeys look different from above');
  await choose(page, 'הבית מלמעלה');
  const whole = await framed(page);
  await page.screenshot({ path: 'shots/photo-above.png' });
  await choose(page, 'הבית בלי גג');
  const bare = await framed(page);
  await page.screenshot({ path: 'shots/photo-bare.png' });
  check(diff(whole, bare) > 4, 'with and without its roof');

  // ---------- the former view
  await page.getByTestId('shot-back').click(); await page.waitForTimeout(600); await calm(page);
  check(await page.getByTestId('shot-back').count() === 0, 'back to the view before the first angle');
  await page.getByLabel('סגירת הסטודיו').click(); await page.waitForTimeout(500); await lit(page);
  const after = await look(page);
  check(diff(before, after) < 2.5, `the closed studio leaves the view as it was: ${diff(before, after).toFixed(2)}`);

  // ---------- after the page is opened again
  await again(page);
  await openProject(page, NAME); await to3d(page); await lit(page);
  await openPhoto(page);
  await page.getByRole('radio', { name: 'השמורות (1)' }).click();
  check((await names(page))[0] === 'הסלון שלנו', 'the saved angle is there, under its name');
  await choose(page, 'הסלון שלנו'); await page.waitForTimeout(300); await calm(page);
  const same = await framed(page), depth = page.getByLabel('עומק שדה (רקע מטושטש)');
  check(alike(same, saved) > 0.97 && (await lens(page)) === l2, `and shows the same picture with the same lens: ${alike(same, saved).toFixed(3)}, ${l2} mm`);
  check(await depth.isChecked() && Math.abs(Number(await page.getByLabel('מרחק המיקוד').inputValue()) - f1) < 0.11, 'with what was sharp');
  // Another lens, kept under the same name.
  await slider.fill(String(Number(await slider.inputValue()) + 4)); await page.waitForTimeout(300); await calm(page);
  const l3 = await lens(page);
  await page.getByRole('button', { name: 'עדכון', exact: true }).click(); await page.waitForTimeout(200);
  await page.getByRole('radio', { name: 'זוויות מומלצות' }).click(); await choose(page, 'חזית הבית').catch(() => choose(page, best[0]));
  await page.getByRole('radio', { name: 'השמורות (1)' }).click(); await choose(page, 'הסלון שלנו');
  check(l3 < l2 && (await lens(page)) === l3, `updated: ${l2} → ${l3} mm`);
  await page.getByRole('button', { name: 'מחיקת הסלון שלנו' }).click(); await page.waitForTimeout(200);
  check(await page.getByText('עדיין אין זוויות שמורות').count() === 1, 'and deleted');
  await page.getByRole('button', { name: 'ביטול פעולה' }).first().click(); await page.waitForTimeout(200);
  check(await page.getByRole('radio', { name: 'השמורות (1)' }).count() === 1, 'undo brings it back');

  done(errors);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
