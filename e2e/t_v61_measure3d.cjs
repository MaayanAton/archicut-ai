// Version 6.1: measuring between two points in the 3D view: real corners, height, units, leaving the tool.
const { check, start, done } = require('./lib.cjs');
const OUT = process.env.SHOTS || '';

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => { localStorage.setItem('archicut-6-quality', 'performance'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  await page.reload();
  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('button', { name: /תכנון מבנים ועיצוב פנים/ }).click();
  await page.getByRole('button', { name: 'בית חדש במידות חוץ' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'רוחב (מזרח–מערב)' }).fill('10');
  await dlg.getByRole('textbox', { name: 'עומק (צפון–דרום)' }).fill('6');
  await dlg.getByRole('button', { name: 'יצירה' }).click();
  await page.waitForTimeout(300);
  await page.getByRole('tab', { name: 'תלת־ממד' }).click();
  const canvas = page.locator('[data-testid="bld-3d"] canvas');
  await canvas.waitFor();
  await page.waitForTimeout(1500);

  /** Where a point of the model is on the page. */
  const px = async (x, y, z) => {
    const [m, b] = await Promise.all([canvas.getAttribute('data-vp'), canvas.boundingBox()]);
    const e = m.split(' ').map(Number), f = (r) => e[r] * x + e[4 + r] * y + e[8 + r] * z + e[12 + r], w = f(3);
    return { x: b.x + ((f(0) / w + 1) / 2) * b.width, y: b.y + ((1 - f(1) / w) / 2) * b.height };
  };
  const at = async (x, y, z, dx = 0, dy = 0) => { const p = await px(x, y, z); await page.mouse.move(p.x + dx, p.y + dy); await page.waitForTimeout(120); return p; };
  const click = async (x, y, z, dx = 0, dy = 0) => { const p = await at(x, y, z, dx, dy); await page.mouse.click(p.x + dx, p.y + dy); await page.waitForTimeout(150); };
  const card = page.getByTestId('ruler-card'), values = async () => (await page.getByTestId('ruler-values').innerText()).replace(/\s+/g, ' ').trim();
  const svg = page.getByTestId('ruler-3d');

  await page.keyboard.press('m');
  check(await card.isVisible(), 'M opens the ruler of the 3D view');
  // The corner of the house nearest to the camera (its foot is under the controls at the bottom), and the one beside it.
  const near = (await px(0, 0, 0)).y > (await px(10000, 0, 0)).y ? 0 : 10000, far = near ? 0 : 10000, inn = near ? -1 : 1;
  await at(near, 0, 2700, inn * 4, 5);
  check(await svg.locator('[data-snap="corner"]').count() === 1, 'the pointer is drawn to a corner');
  await click(near, 0, 2700, inn * 4, 5);
  check(/2\/2/.test(await card.innerText()), 'the first point is taken');
  await at(far, 0, 2700, -inn * 4, 5);
  check(/מרחק 10 מ׳/.test(await values()), `the length is shown while moving (${await values()})`);
  await click(far, 0, 2700, -inn * 4, 5);
  check(await values() === 'מרחק 10 מ׳ מרחק אופקי 10 מ׳ הפרש גובה 0 מ׳', `the length of the house at the top of its wall (${await values()})`);
  // The height of the wall.
  await click(far, 0, 0, -inn * 3, -5);
  await click(far, 0, 2700, -inn * 3, 5);
  check(await values() === 'מרחק 2.7 מ׳ מרחק אופקי 0 מ׳ הפרש גובה 2.7 מ׳', `the height of the wall (${await values()})`);
  // Across: length, horizontal and height together.
  await click(far, 0, 0, -inn * 3, -5);
  await click(near, 0, 2700, inn * 4, 5);
  const t = await svg.locator('text').allTextContents();
  check(/מרחק 10\.358 מ׳|מרחק 10\.36 מ׳/.test(await values()) && t.includes('10') && t.includes('2.7'), `a diagonal shows how far and how high (${await values()})`);
  if (OUT) await page.screenshot({ path: `${OUT}/measure-3d.png` });
  await card.getByRole('radio', { name: 'ס״מ' }).click();
  await page.waitForTimeout(150);
  check(/מרחק אופקי 1000 ס״מ/.test(await values()), `in centimetres (${await values()})`);
  // Turning the view keeps the lines on the model.
  const before = await svg.locator('line.main').first().getAttribute('x1'), c = await canvas.boundingBox();
  await page.mouse.move(c.x + c.width / 2, c.y + 40); await page.mouse.down(); await page.mouse.move(c.x + c.width / 2 + 120, c.y + 60, { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(300);
  const p = await px(near, 0, 2700), now = await svg.locator('line.main').first().evaluate((l) => ({ x: Number(l.getAttribute('x1')), y: Number(l.getAttribute('y1')) }));
  check(String(before) !== String(now.x) && Math.hypot(p.x - c.x - now.x, p.y - c.y - now.y) < 1.5, 'the lines turn with the model');
  await card.getByRole('button', { name: 'ניקוי' }).click();
  check(await svg.locator('line').count() === 0, 'the lines can be cleared');
  await page.keyboard.press('Escape');
  check(await card.count() === 0, 'Escape leaves the ruler');
  await click(5000, 0, 1500);
  check(/נבחר/.test(await page.locator('.three-hint').innerText()), 'and a click selects again');
  await browser.close();
  done(errors);
})().catch((e) => { console.error(e); process.exit(1); });
