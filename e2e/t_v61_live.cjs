// Version 6.1: the working view: quick frames while it moves, a finer picture at rest, four quality levels, the view
// menu, preparing the graphics card's programs without a frozen page, and coming back after a reset of the card.
const { BASE, check, start, done } = require('./lib.cjs');
const SHOTS = process.env.SHOTS || '';

(async () => {
  const { browser, page, errors } = await start({ width: 1200, height: 640 });
  page.setDefaultTimeout(15000);
  await page.addInitScript(() => {
    if (location.protocol === 'about:' || localStorage.getItem('archicut-6-quality')) return;
    localStorage.setItem('archicut-6-quality', 'performance'); localStorage.setItem('archicut-6-quality-auto', '0');
  });
  await page.reload();
  await page.locator('.proj-card .name', { hasText: 'הדגמה 6.0' }).first().click();
  await page.getByRole('tab', { name: /תלת/ }).click();
  const canvas = page.locator('[data-testid="bld-3d"] canvas');
  await canvas.waitFor();
  const data = (k) => canvas.evaluate((c, n) => c.dataset[n] ?? '', k);
  const until = async (re, ms = 30000) => { const end = Date.now() + ms; for (;;) { const s = await data('state'); if (re.test(s)) return s; if (Date.now() > end) return `timeout (${s})`; await page.waitForTimeout(25); } };
  /** Mean colours of the view on a coarse grid: to compare two pictures of it. */
  const picture = () => canvas.evaluate((c) => { const o = document.createElement('canvas'); o.width = 64; o.height = 40; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, 64, 40); return [...g.getImageData(0, 0, 64, 40).data]; });
  const apart = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;

  // ---- at rest, moving, at rest again
  const rest = await until(/^(rest|fine \d+\/\d+)$/);
  check(/rest|fine/.test(rest), `the first picture is a full one (${rest})`);
  const box = await canvas.boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const first = await picture();
  await page.mouse.move(cx, cy + 60);
  await page.mouse.down();
  const seen = new Set();
  for (let i = 1; i <= 24; i++) { await page.mouse.move(cx + i * 9, cy + 60 + i); await page.waitForTimeout(30); seen.add(await data('state')); }
  check(seen.has('moving'), `turning the view draws quick frames (${[...seen].join(', ')})`);
  await page.mouse.up();
  const after = await until(/^(rest|fine \d+\/\d+)$/, 8000);
  check(/rest|fine/.test(after), `a full picture follows when it stops (${after})`);
  check(apart(first, await picture()) > 3, 'the view turned');
  const calls = Number(await data('calls'));
  check(calls > 20 && calls < 320, `the elements are joined by material (${calls} draw calls for the whole house)`);
  // Turned as far up as the hand goes: the eye stops above the ground, which would have no other side.
  await page.mouse.move(cx, cy + 100); await page.mouse.down(); await page.mouse.move(cx + 30, cy - 160, { steps: 12 }); await page.mouse.up();
  await until(/^(rest|fine \d+\/\d+)$/, 8000);
  const low = await picture(), row = (y) => [0, 1, 2].map((i) => { let s = 0; for (let x = 0; x < 64; x++) s += low[(y * 64 + x) * 4 + i]; return Math.round(s / 64); });
  const [sky, soil] = [row(3), row(37)];
  check(sky[2] > sky[0] + 15 && soil[2] < Math.max(soil[0], soil[1]) - 10, `turned too far, the eye stays above the ground (sky ${sky.join()}, below ${soil.join()})`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/view-low.png` });
  await page.locator('.view3d-bar').getByRole('radio', { name: 'איזומטרי' }).click();
  await page.waitForTimeout(900);

  // ---- the menu of the view
  const menu = page.getByRole('button', { name: 'תצוגה', exact: true }), card = page.getByRole('dialog', { name: 'מה מוצג בתצוגה' });
  check(await page.locator('.view3d-bar input[type=checkbox]').count() === 0, 'the toolbar itself holds no check boxes');
  await menu.click();
  check(await card.isVisible() && await menu.getAttribute('aria-expanded') === 'true', 'one button opens what is shown and how');
  const before = await picture();
  await card.getByRole('checkbox', { name: 'גגות' }).uncheck();
  await page.waitForTimeout(900);
  check(await card.isVisible() && apart(before, await picture()) > 0.5, 'taking the roofs off changes the view, and the card stays open');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/view-menu.png` });
  await card.getByRole('checkbox', { name: 'גגות' }).check();
  const [cb, vw] = [await card.boundingBox(), await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])];
  check(cb.x >= 0 && vw[0] <= vw[1], `the card is inside the window (from ${cb.x.toFixed(0)} px, the page is ${vw[0]} of ${vw[1]} px wide)`);
  const q = card.getByRole('combobox', { name: 'איכות תלת־ממד' });
  check((await q.locator('option').allInnerTexts()).slice(1).join() === 'נמוכה,בינונית,גבוהה,אולטרה', `four quality levels and an automatic one (${(await q.locator('option').allInnerTexts()).join(', ')})`);
  check(/סטודיו להדמיה/.test(await card.innerText()), 'the card says that the final picture has its own quality');
  await q.selectOption('performance');
  await page.waitForTimeout(400);
  await until(/^(rest|fine \d+\/8)$/);
  await page.keyboard.press('Escape');
  check(!(await card.isVisible()), 'Escape closes the card');
  await menu.click();
  await page.mouse.click(cx, box.y + box.height - 120);
  check(!(await card.isVisible()), 'a click beside the card closes it');

  // ---- the resting picture gets finer (the lowest level: 8 frames), and any change stops that
  const fine = await until(/^fine 8\/8$/);
  check(fine === 'fine 8/8', `the resting picture is made finer (${fine})`);
  await page.waitForTimeout(500);
  const still = await data('calls'), at = await canvas.evaluate((c) => { let n = 0; const p = WebGL2RenderingContext.prototype, d = p.drawElements; p.drawElements = function (...a) { n++; return d.apply(this, a); }; return new Promise((r) => setTimeout(() => { p.drawElements = d; r(n); }, 600)); });
  check(at === 0, `a finished picture costs nothing (${at} drawing commands in 0.6 s, ${still} calls a frame)`);

  // ---- editing: the picture follows the furniture while it is dragged
  await page.getByRole('button', { name: 'בית בובות' }).click();
  await page.waitForTimeout(600);
  await until(/^fine 8\/8$/);
  const spot = await canvas.evaluate((c) => c.dataset.vp.split(' ').map(Number));
  const px = (x, y, z) => { const f = (r) => spot[r] * x + spot[4 + r] * y + spot[8 + r] * z + spot[12 + r], w = f(3); return { x: box.x + ((f(0) / w + 1) / 2) * box.width, y: box.y + ((1 - f(1) / w) / 2) * box.height }; };
  const target = await page.evaluate(async () => {
    const open = indexedDB.open('archicut-ai');
    const db = await new Promise((r) => { open.onsuccess = () => r(open.result); });
    const all = await new Promise((r) => { const q2 = db.transaction('projects').objectStore('projects').getAll(); q2.onsuccess = () => r(q2.result); });
    const p = all.find((x) => x?.name?.includes?.('הדגמה 6.0') && x.data?.furniture);
    const f = p?.data.furniture.filter((x) => x.w * x.d > 2e6 && (x.elev ?? 0) < 10 && x.h > 300 && x.levelId === p.data.levels[0].id).sort((a, b) => b.w * b.d - a.w * a.d)[0];
    return f ? { x: f.p.x, y: f.p.y, z: f.h * 0.6, kind: f.kind } : null;
  });
  check(!!target, `a large piece of furniture to drag (${target?.kind})`);
  if (target) {
    const p = px(target.x, target.y, target.z);
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(500);
    await until(/^fine 8\/8$/);
    const chosen = await page.locator('.three-hint').first().innerText();
    const a = await picture();
    await page.mouse.move(p.x, p.y); await page.mouse.down();
    const states = new Set();
    for (let i = 1; i <= 16; i++) { await page.mouse.move(p.x + i * 6, p.y); await page.waitForTimeout(30); states.add(await data('state')); }
    const b = await picture();
    await page.mouse.up();
    check(/נבחר/.test(chosen) && states.has('moving') && apart(a, b) > 0.3, `dragging it shows it moving (${chosen.split('·').pop().trim()}, ${[...states].join(', ')}, ${apart(a, b).toFixed(2)})`);
    await until(/^fine 8\/8$/);
    check(apart(b, await picture()) < 2.5, 'the picture after the drag is the one that was shown while dragging');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(600);
    await until(/^fine 8\/8$/);
    check(apart(a, await picture()) < 1.5, `undo brings it back (${apart(a, await picture()).toFixed(2)})`);
  }

  // ---- night from the bar of the hours
  const day = await picture();
  await page.getByRole('button', { name: 'לילה', exact: true }).click();
  await page.waitForTimeout(600);
  await until(/^fine 8\/8$/);
  const dark = await picture();
  check(apart(day, dark) > 15 && await page.getByRole('button', { name: 'לילה', exact: true }).getAttribute('aria-pressed') === 'true', `night in one click (${apart(day, dark).toFixed(1)})`);
  await page.getByRole('button', { name: 'לילה', exact: true }).click();
  await page.waitForTimeout(600);
  await until(/^fine 8\/8$/);
  check(apart(day, await picture()) < 1.5, 'a second click brings back the hour that was chosen');

  // ---- the graphics card is reset (sleep, a driver update)
  const good = await picture();
  await canvas.evaluate((c) => { const gl = c.getContext('webgl2'), x = gl.getExtension('WEBGL_lose_context'); window.__lost = x; x.loseContext(); });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__lost.restoreContext());
  await page.waitForTimeout(800);
  await until(/^fine 8\/8$/);
  const again = await picture();
  check(apart(good, again) < 1.5, `the view comes back after a reset of the graphics card (${apart(good, again).toFixed(2)})`);
  for (let i = errors.length - 1; i >= 0; i--) if (/Context (Lost|Restored)|CONTEXT_LOST|does not belong to this context|too many errors/i.test(errors[i])) errors.splice(i, 1);

  // ---- a card that prepares its programs beside the page (as on Windows): the page answers and says that it prepares
  await page.addInitScript(() => {
    const P = WebGL2RenderingContext.prototype, get = P.getExtension, par = P.getProgramParameter, links = new WeakMap(), link = P.linkProgram;
    window.__slow = 1500;
    P.getExtension = function (n) { return n === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91b1 } : get.call(this, n); };
    P.linkProgram = function (p) { links.set(p, performance.now()); return link.call(this, p); };
    P.getProgramParameter = function (p, k) { return k === 0x91b1 ? performance.now() - (links.get(p) ?? 0) > window.__slow : par.call(this, p, k); };
  });
  await page.goto('about:blank');
  await page.goto(BASE);
  await page.locator('.proj-card .name', { hasText: 'הדגמה 6.0' }).first().click();
  await page.getByRole('tab', { name: /תלת/ }).click();
  const wait = page.getByRole('status').filter({ hasText: 'מכין את התצוגה' });
  await wait.waitFor({ state: 'visible' });
  check(true, 'while the programs are prepared the view says so');
  check(await canvas.evaluate((c) => c.dataset.state ?? '') === '', 'nothing is drawn with programs that are not ready');
  const t0 = Date.now();
  await menu.click();
  check(await card.isVisible() && Date.now() - t0 < 1000, `the page answers in the meantime (${Date.now() - t0} ms)`);
  check((await card.getByRole('combobox', { name: 'איכות תלת־ממד' }).inputValue()) === 'performance', 'the chosen level is kept after a reload');
  await page.keyboard.press('Escape');
  await wait.waitFor({ state: 'hidden', timeout: 60000 });
  const s2 = await until(/^(rest|fine)/);
  check(/rest|fine/.test(s2), `then the picture appears (${s2})`);
  await until(/^fine 8\/8$/);
  // The lamps of the rooms light a table that is there anyway: night needs no new programs.
  const lit = await picture(), t1 = Date.now();
  await page.getByRole('button', { name: 'לילה', exact: true }).click();
  while (apart(lit, await picture()) < 10 && Date.now() - t1 < 15000) await page.waitForTimeout(50);
  const told = await wait.isVisible();
  check(!told && apart(lit, await picture()) > 10, `lighting the lamps needs no preparing (${((Date.now() - t1) / 1000).toFixed(1)} s)`);
  await until(/^fine 8\/8$/);
  const night = await picture();
  await menu.click();
  await card.getByRole('combobox', { name: 'איכות תלת־ממד' }).selectOption('balanced');
  await wait.waitFor({ state: 'visible' });
  check(apart(night, await picture()) < 1, 'another quality level keeps the last picture until its programs are ready');
  await wait.waitFor({ state: 'hidden', timeout: 60000 });
  const s3 = await until(/^(rest|fine)/);
  check(/rest|fine/.test(s3) && apart(lit, await picture()) > 10, `and then the view is there again, still at night (${s3})`);

  done(errors);
  await browser.close();
})();
