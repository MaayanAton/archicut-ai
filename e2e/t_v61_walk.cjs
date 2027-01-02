// Version 6.1 virtual walk in a real browser: keys, the small map, going to a room, to another floor and outside, a click
// on the floor, the guided tour, the settings, flying, doors that open by themselves, leaving the walk, and a project
// that is the same as before.
const { check, start, openProject, done } = require('./lib.cjs');
const fs = require('fs');
const OUT = process.env.SHOTS || '';

/** Where the camera is and where it looks, from the view's projection. */
function eyeOf(text) {
  const m = text.split(' ').map(Number), row = (i) => [m[i], m[i + 4], m[i + 8], m[i + 12]], A = [row(0), row(1), row(3)];
  const det = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  const col = (k) => A.map((r) => r[k]), T = [col(0), col(1), col(2)], b = A.map((r) => -r[3]), D = det(...T);
  const w = A[2], l = Math.hypot(w[0], w[1], w[2]);
  return { x: det(b, T[1], T[2]) / D, y: det(T[0], b, T[2]) / D, z: det(T[0], T[1], b) / D, dir: [w[0] / l, w[1] / l, w[2] / l] };
}

(async () => {
  const { browser, page, errors } = await start({ width: 1536, height: 864 });
  page.setDefaultTimeout(20000);
  await page.addInitScript(() => { localStorage.setItem('archicut-6-quality', 'performance'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  const wait = (ms) => page.waitForTimeout(ms), card = page.getByTestId('walk-card'), task = page.getByTestId('walk-task'), view = page.getByTestId('bld-3d');
  const eye = async () => eyeOf(await page.locator('canvas[data-vp]').first().getAttribute('data-vp'));
  const place = async () => (await page.getByTestId('walk-place').innerText()).replace(/\s+/g, ' ');
  const arrow = async () => (await page.locator('.m-me').getAttribute('transform')).match(/-?[\d.]+/g).map(Number);
  const hold = async (key, ms) => { await page.keyboard.down(key); await wait(ms); await page.keyboard.up(key); await wait(450); };
  const gone = (l, ms = 60000) => l.waitFor({ state: 'detached', timeout: ms });
  const goals = async () => page.getByLabel('מעבר אל חדר').locator('option').evaluateAll((l) => l.map((o) => [o.value, o.textContent]));
  const goTo = async (re) => { const g = (await goals()).find((x) => re.test(x[1])); await page.getByLabel('מעבר אל חדר').selectOption(g[0]); await wait(250); };
  const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const project = async () => { const [f] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'שמירת קובץ פרויקט לגיבוי' }).click()]); return fs.readFileSync(await f.path(), 'utf8').replace(/"(exportedAt|savedAt|updatedAt|updated)":\s*("[^"]*"|\d+)/g, ''); };

  await openProject(page, 'הדגמה: בית פרטי דו־קומתי');
  const before = await project();
  await page.getByRole('tab', { name: /תלת/ }).first().click();
  await wait(1500);
  const orbit = await eye();
  // (The light of the rooms is worked out while the house is seen from outside.)
  const baked = () => page.locator('canvas[data-baked]').first().evaluate((c) => +c.dataset.baked);
  await page.waitForFunction(() => document.querySelector('canvas[data-light]')?.dataset.light === 'here', null, { timeout: 90000 }).catch(() => {});
  const ready = await baked();
  await page.getByRole('button', { name: /סיור בגובה העיניים/ }).click();
  await card.waitFor();
  await wait(900);

  // ---- the start ----
  const e0 = await eye();
  check(/סלון/.test(await place()) && Math.abs(e0.z - 1600) < 30 && Math.abs(e0.dir[2]) < 0.4, `the walk begins in the living room at the height of the eyes (${await place()}, ${Math.round(e0.z)} mm)`);
  check(await page.locator('.walk-map .m-room').count() >= 2 && await page.locator('.walk-map .m-room.on').count() === 1, 'the small map shows the rooms of the floor and marks this one');
  check(await page.locator('.walk-tip').count() === 1, 'a short hint tells how to walk');
  if (OUT) await page.screenshot({ path: `${OUT}/walk-start.png` });

  // ---- keys ----
  await hold('ArrowLeft', 500);
  const turn = (a, b) => Math.acos(Math.min(1, a.dir[0] * b.dir[0] + a.dir[1] * b.dir[1] + a.dir[2] * b.dir[2]));
  // (The first frames in a new place can be slow.)
  for (let i = 0; i < 6 && turn(e0, await eye()) < 0.15; i++) await hold('ArrowLeft', 500);
  const e1 = await eye(), turned = turn(e0, e1);
  check(turned > 0.1 && far(e0, e1) < 5, `an arrow to the side turns on the spot (${(turned * 57.3).toFixed(0)}°)`);
  check(ready > 0 && (await baked()) === ready, 'the rooms have their light already: a walk does not wait for it');
  const a1 = await arrow();
  await hold('w', 700);
  for (let i = 0; i < 6 && far(e1, await eye()) < 300; i++) await hold('w', 500);
  const e2 = await eye(), a2 = await arrow();
  check(far(e1, e2) > 150 && Math.abs(e2.z - e1.z) < 20 && (Math.abs(a1[0] - a2[0]) > 50 || Math.abs(a1[1] - a2[1]) > 50), `W walks forward (${Math.round(far(e1, e2))} mm), and the arrow of the map moves too`);
  await page.getByRole('button', { name: 'אחורה' }).dispatchEvent('pointerdown'); await wait(500);
  await page.getByRole('button', { name: 'אחורה' }).dispatchEvent('pointerup'); await wait(400);
  check(far(e2, await eye()) > 80, 'the buttons in the picture walk as well');

  // ---- to a room upstairs ----
  const upstairs = (await goals()).map((x) => x[1]);
  check(upstairs.length > 6 && upstairs.some((x) => /חזית/.test(x)), `every room and the outside can be chosen (${upstairs.length - 1})`);
  await goTo(/ילדים/);
  check(await task.count() === 1 && /בדרך אל/.test(await task.innerText()), 'choosing a room sets off to it');
  let climbed = false;
  for (let i = 0; i < 90 && await task.count(); i++) { const e = await eye(); if (e.z > 2300 && e.z < 4000) climbed = true; await wait(350); }
  const e3 = await eye();
  check(climbed && /ילדים/.test(await place()) && e3.z > 4000, `one walks there up the stairs (${await place()}, eyes at ${Math.round(e3.z)} mm)`);
  check(await page.locator('.walk-map [aria-pressed="true"], .walk-map .on').count() > 0, 'the map has turned to that floor');
  if (OUT) await page.screenshot({ path: `${OUT}/walk-upstairs.png` });

  // ---- the map, and skipping the way ----
  await goTo(/מטבח|סלון/);
  await page.getByRole('button', { name: 'דילוג' }).click();
  await gone(task, 5000);
  await wait(500);
  const e4 = await eye();
  check(e4.z < 2000 && /מטבח|סלון/.test(await place()), `the way can be skipped (${await place()})`);
  await page.locator('.walk-map .m-room:not(.on)').first().dispatchEvent('click');
  await wait(300);
  check(await task.count() === 1, 'a room of the map can be clicked');
  await page.getByRole('button', { name: 'עצירה כאן' }).click();
  await wait(200);
  check(await task.count() === 0, 'and one can stop on the way');

  // ---- a click on the floor ----
  const b = await view.boundingBox(), e5 = await eye();
  await page.mouse.click(b.x + b.width * 0.42, b.y + b.height * 0.8);
  await wait(1800);
  check(far(e5, await eye()) > 60, `a click on the floor walks there (${Math.round(far(e5, await eye()))} mm)`);

  // ---- the guided tour ----
  await page.getByRole('button', { name: /סיור אוטומטי/ }).click();
  await wait(1300);
  const t0 = await task.innerText();
  check(/1\s*\/\s*\d+/.test(t0) && /חזית/.test(t0), `the tour starts before the house (${t0.replace(/\s+/g, ' ')})`);
  if (OUT) await page.screenshot({ path: `${OUT}/walk-tour.png` });
  await page.getByLabel('לעצירה הבאה').click(); await wait(900);
  const t1 = await task.innerText();
  check(/2\s*\/\s*\d+/.test(t1) && (await place()) !== 'בחוץ', `on to the next stop (${t1.replace(/\s+/g, ' ')})`);
  await page.keyboard.press('Space'); await wait(900);
  const p0 = await eye(); await wait(900);
  check(await page.getByLabel('המשך הסיור').count() === 1 && far(p0, await eye()) < 1, 'the space bar pauses it');
  await page.keyboard.press('Space'); await wait(200);
  check(await page.getByLabel('השהיית הסיור').count() === 1, 'and continues it');
  await page.getByLabel('לעצירה הקודמת').click(); await wait(900);
  const t2 = await task.innerText();
  check(/[12]\s*\/\s*\d+/.test(t2), `back to an earlier stop (${t2.replace(/\s+/g, ' ')})`);
  await page.keyboard.press('Escape'); await wait(300);
  check(await task.count() === 0 && await card.count() === 1, 'Esc ends the tour, not the walk');

  // ---- settings ----
  await page.getByText('הגדרות הליכה').click();
  await page.getByRole('slider', { name: 'גובה העיניים' }).fill('1200'); await wait(900);
  const low = await eye();
  check(Math.abs((low.z % 3300) - 1200) < 260 || low.z < 1500, `the height of the eyes can be set, to see the house as a child does (${Math.round(low.z)} mm)`);
  await page.getByRole('slider', { name: 'גובה העיניים' }).fill('1600');
  await page.getByRole('radio', { name: 'מהיר' }).or(page.getByRole('button', { name: 'מהיר' })).first().click();
  await page.getByText('מצב מעוף (גם דרך קירות)').click(); await wait(300);
  await page.locator('.walk-place').click();
  const f0 = await eye(); await hold('r', 700); const f1 = await eye();
  check(f1.z - f0.z > 500, `flying rises with R (${Math.round(f1.z - f0.z)} mm)`);
  // Slow pictures make short steps: the key is held until one is through, for a few seconds at most.
  await page.keyboard.down('w');
  for (let i = 0; i < 12 && far(f1, await eye()) <= 900; i++) await wait(500);
  await page.keyboard.up('w');
  check(far(f1, await eye()) > 900, 'and goes through walls');
  await page.getByText('מצב מעוף (גם דרך קירות)').click(); await wait(1200);
  const landed = await eye();
  check(landed.z < f1.z, 'and lands again');

  // ---- leaving ----
  await page.keyboard.press('Escape'); await wait(600);
  check(await card.count() === 0 && await page.locator('.walk-pad').count() === 0, 'Esc ends the walk');
  await page.getByRole('radio', { name: 'איזומטרי', exact: true }).first().click(); await wait(900);
  check((await eye()).z > 4000 && orbit.z > 4000, 'and the view from above is back');
  check(await page.getByRole('button', { name: /ביטול פעולה/ }).first().isDisabled(), 'a walk changes nothing that could be undone');
  check(await project() === before, 'the project file is the same as before the walk');

  // ---- a door that opens by itself ----
  await openProject(page, 'הדגמה 6.0: בית יוקרתי מול הים');
  await page.getByRole('tab', { name: /תלת/ }).first().click();
  await wait(1500);
  await page.getByRole('button', { name: /סיור בגובה העיניים/ }).click();
  await card.waitFor(); await wait(700);
  const doors = async () => Number(await page.locator('canvas[data-vp]').first().getAttribute('data-doors'));
  check(await doors() === 0, 'all doors that were closed are closed at the start');
  await goTo(/הגינה/);
  let most = 0;
  for (let i = 0; i < 120 && await task.count(); i++) { most = Math.max(most, await doors()); await wait(250); }
  check(await place() === 'בחוץ', 'one can walk out into the garden');
  check(most > 0, `the door on the way opens by itself (${most})`);
  let left = most;
  for (let i = 0; i < 24 && left; i++) { await wait(250); left = await doors(); }
  check(left === 0, 'and closes again behind the walker');
  if (OUT) await page.screenshot({ path: `${OUT}/walk-garden.png` });
  await page.getByLabel('סיום הסיור').click(); await wait(300);
  check(await card.count() === 0, 'the walk ends with its button');

  done(errors);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
