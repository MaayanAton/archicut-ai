// Version 6.1: the film of a house in a real browser: it is there at once, plays and stops, its stops are changed, and it
// is recorded into an MP4 file that another program reads; the project keeps it, and the view is given back.
const fs = require('fs');
const { check, start, openProject, done } = require('./lib.cjs');
const { atLevel, to3d, state, calm, lit, look, diff, mean, again } = require('./view_lib.cjs');
const { press, openFilm, bar, length, now, stops, toStop, frame, filmed, record, keep, probe } = require('./film_lib.cjs');
const OUT = process.env.SHOTS || '', NAME = 'הדגמה 4.0: דירה מודרנית עם ממ״ד';

(async () => {
  const { browser, page, errors } = await start({ width: 1100, height: 640 });
  page.setDefaultTimeout(20000);
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/film-${n}.png`, timeout: 60000 }); };
  await atLevel(page);
  await openProject(page, NAME);
  await to3d(page);
  await lit(page);
  const before = await state(page), home = await look(page);

  // ---- it is there at once
  await openFilm(page);
  const first = await stops(page), short = await length(page);
  check(first.length >= 5 && first[0].name === 'מבט מלמעלה' && first[1].name === 'חזית הבית' && short > 20 && short < 70, `a film of the project is ready: ${first.length} stops, ${short.toFixed(0)} s`);
  check(first[1].way === 'במעוף' && first.slice(2).every((s) => s.way === 'במעבר רך'), 'it flies down to the front, and room melts into room');
  const beside = await page.evaluate(() => { const [x, , w] = document.querySelector('.film-sheet').dataset.frame.split(' ').map(Number), s = document.querySelector('.film-sheet').getBoundingClientRect(), p = document.querySelector('.film-panel').getBoundingClientRect(); return { left: s.left + x - p.right, right: s.right - s.left - x - w, w }; });
  check(beside.left > 4 && beside.right > 4 && beside.w > 300, 'nothing lies over the film: its picture is beside the panel');
  check(await page.locator('.viz-hud').count() === 0, 'the controls of the view make room for it');

  // ---- to its moments
  await calm(page);
  const air = await frame(page);
  await toStop(page, 2);
  await calm(page);
  const room = await frame(page), at2 = await now(page);
  check(diff(air, room) > 20 && at2 > 5, `a click on a stop goes there (${at2.toFixed(1)} s)`);
  await shot('room');
  await page.getByTestId('film-play').click();
  await page.waitForTimeout(2600);
  check(await page.getByTestId('film-play').count() === 0, 'it plays');
  await page.keyboard.press('Space');
  const t1 = await now(page);
  await page.waitForTimeout(400);
  check(t1 - at2 > 0.8 && t1 - at2 < 5 && await now(page) === t1 && await page.getByTestId('film-play').count() === 1, `about as fast as the clock (${(t1 - at2).toFixed(1)} s), and Space stops it`);

  // ---- the whole tour, on foot
  await press(page, 'סיור מלא');
  await page.waitForFunction((s) => +document.querySelector('[data-testid=film-bar] input').max > s + 5, short);
  const full = await length(page), ways = (await stops(page)).map((s) => s.way);
  check(full > short * 1.3 && ways.filter((w) => w === 'בהליכה').length >= 3, `the whole tour walks from room to room (${full.toFixed(0)} s)`);
  await page.getByLabel('מהירות התנועה בסרטון').fill('2.4');
  await page.waitForFunction((s) => +document.querySelector('[data-testid=film-bar] input').max < s - 2, full);
  check(await length(page) < full * 0.95, `faster steps make it shorter (${(await length(page)).toFixed(0)} s)`);
  await page.getByLabel('מהירות התנועה בסרטון').fill('1.2');

  // ---- a film of one's own
  await press(page, 'קצר');
  await page.waitForFunction((s) => Math.abs(+document.querySelector('[data-testid=film-bar] input').max - s) < 0.1, short);
  for (let i = first.length - 1; i >= 0; i--) if (i !== 2 && i !== 3) { await toStop(page, i); await page.locator('.film-stops li.on').getByRole('button', { name: /מהסרטון$/ }).click(); await page.waitForTimeout(120); }
  const own = await stops(page);
  check(own.length === 2 && own[0].name === first[2].name && await page.getByRole('radio', { name: 'בבחירתי' }).getAttribute('aria-checked') === 'true', `stops are taken out: ${own.map((s) => s.name).join(', ')}`);
  await page.getByLabel('הוספת תחנה לסרטון').selectOption({ label: 'הקפה מסביב' });
  await page.waitForTimeout(150);
  const three = await stops(page);
  check(three.length === 3 && three.some((s) => s.name === 'הקפה מסביב'), 'and put in, where one is');
  await page.getByRole('button', { name: 'ביטול פעולה' }).first().click().catch(() => page.keyboard.press('Control+z'));
  await page.waitForTimeout(200);
  check((await stops(page)).length === 2, 'undo takes it back');
  for (const i of [0, 1]) { await toStop(page, i); await page.locator('.film-stops li.on input[type=number]').fill('0.6'); await page.waitForTimeout(100); }
  const melt = await length(page);
  await page.locator('.film-stops li.on .film-melt input').uncheck();
  await page.waitForTimeout(150);
  const walk = await length(page);
  check((await stops(page))[1].way === 'בהליכה' && walk > melt + 1, `instead of melting it walks there (${walk.toFixed(1)} s instead of ${melt.toFixed(1)} s)`);
  await page.locator('.film-stops li.on .film-melt input').check();
  await page.waitForTimeout(150);

  // ---- title and names
  await toStop(page, 1);
  await calm(page);
  const named = await frame(page);
  await page.getByLabel('שמות המקומות בסרטון').uncheck();
  await page.waitForTimeout(300);
  const plain = await frame(page);
  check(diff(named, plain) > 0.4, 'the names of the places are shown, or not');
  await page.getByLabel('שמות המקומות בסרטון').check();
  await page.getByLabel('כותרת פתיחה').check();
  check(await page.getByLabel('כותרת הסרטון').inputValue() === NAME, 'the title begins with the name of the project');
  await page.getByLabel('כותרת הסרטון').fill('הבית שלנו');
  await page.waitForTimeout(300);
  const titled = await length(page);
  check(titled > melt + 2.5, `the title has its own time (${titled.toFixed(1)} s)`);
  await shot('title');
  await page.getByLabel('כותרת פתיחה').uncheck();
  await page.waitForTimeout(200);

  // ---- the file
  await press(page, 'נמוכה'); await press(page, '720p');
  await page.locator('.film-panel details summary').last().click();
  await press(page, '24');
  const film = await length(page), times = [0.3, film - 0.35], want = [];
  for (const t of times) { await bar(page).fill(`${Math.round(t * 20) / 20}`); await calm(page); want.push(await frame(page)); }
  check(/720/.test(await page.getByTestId('film-plan').textContent()), await page.getByTestId('film-plan').textContent());
  const said = await record(page);
  check(/תמונה \d+ מתוך \d+/.test(said), 'the window tells how far it is');
  const got = [];
  for (const t of times) got.push(await filmed(page, t));
  await shot('done');
  const off = got.map((g, i) => diff(g, want[i]));
  check(off.every((d) => d < 14) && mean(got[0]) > 20, `the file shows what the preview showed (${off.map((d) => d.toFixed(1)).join(', ')} of 255)`);
  const file = `${process.cwd()}/out/film.mp4`, name = await keep(page, file), p = probe(file), frames = Math.round(film * 24);
  check(/\.mp4$|^download$/.test(name) && fs.statSync(file).size > 20000, `it is saved (${Math.round(fs.statSync(file).size / 1000)} KB)`);
  if (p) {
    check(p.codec_name === 'h264' && p.width === 1280 && p.height === 720 && /^yuvj?420p$/.test(p.pix_fmt), `H.264, ${p.width}×${p.height}, ${p.pix_fmt}, ${p.color_space}`);
    check(Math.abs(Number(p.nb_read_frames) - frames) <= 1 && p.r_frame_rate === '24/1' && Math.abs(Number(p.duration) - film) < 0.1, `${p.nb_read_frames} pictures, 24 a second, ${Number(p.duration).toFixed(2)} s`);
  }
  await page.getByRole('button', { name: 'סגירת הסרטון' }).click();
  await page.waitForSelector('.film-window', { state: 'detached' });
  await calm(page);
  check((await state(page)).mode !== 'high' && await page.evaluate(() => localStorage.getItem('archicut-6-quality')) === 'performance', 'the view keeps its own quality');

  // ---- calling it off
  await page.getByTestId('film-start').click();
  await page.waitForSelector('.film-window[data-phase=film]', { timeout: 60000 });
  await page.locator('.film-window').getByRole('button', { name: 'ביטול' }).click();
  await page.waitForSelector('.film-window', { state: 'detached' });
  check(await page.getByTestId('film-start').isVisible(), 'a recording can be called off');

  // ---- the view is given back
  await page.getByRole('button', { name: 'סגירת הסטודיו' }).click();
  await calm(page);
  const after = await state(page), back = await look(page);
  const same = (a, b) => a.split(' ').every((v, i) => Math.abs(v - b.split(' ')[i]) < Math.max(1e-3, Math.abs(v) * 1e-3));
  check(same(before.vp, after.vp) && diff(home, back) < 4 && await page.locator('.viz-hud').count() === 1, `the view is as it was before (${diff(home, back).toFixed(1)})`);
  await openFilm(page);
  await page.getByRole('radio', { name: 'מבט על' }).click();
  await page.waitForTimeout(600);
  check(await page.getByTestId('film-bar').count() === 0, 'choosing another view leaves the film');

  // ---- kept in the project
  await again(page);
  await to3d(page);
  await calm(page);
  await openFilm(page);
  const kept = await stops(page);
  check(kept.length === 2 && kept.map((s) => s.name).join() === own.map((s) => s.name).join() && Math.abs(await length(page) - film) < 0.1, 'after a reload the film is as it was left');

  done(errors);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
