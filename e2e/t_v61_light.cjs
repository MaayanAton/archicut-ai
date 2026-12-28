// Version 6.1: light in and around the house: light hidden in a ceiling, strips in furniture, new lamps inside and
// outside; on and off, strength and tone; how they look in the plan, in a section and at night in 3D; saving.
const { check, start, done } = require('./lib.cjs');
const { clickWorld, setField, fieldValue } = require('./site_lib.cjs');
const OUT = process.env.SHOTS || '';
const P = 'bld-plan';

(async () => {
  const { browser, page, errors } = await start({ width: 1440, height: 900 });
  page.setDefaultTimeout(15000);
  await page.evaluate(() => { localStorage.setItem('archicut-6-quality', 'performance'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  await page.reload();
  const tool = (name) => page.locator('.toolbar').getByRole('button', { name, exact: true }).click();
  const aside = page.locator('aside').first(), opts = aside.getByTestId('furn-options');
  const esc = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); };
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/light-${n}.png`, timeout: 60000 }); };
  const pick = async (x, y) => { await esc(); await clickWorld(page, x, y, P); await page.waitForTimeout(250); };
  const place = async (search, label, x, y) => {
    await tool('ריהוט');
    await page.getByPlaceholder(/חיפוש/).first().fill(search);
    await page.locator('.lib-item', { hasText: label }).first().click();
    await clickWorld(page, x, y, P);
    await esc();
  };
  const plan = async () => { await page.getByRole('tab', { name: /^תוכנית/ }).first().click(); await page.waitForTimeout(500); };

  // A living room: 6.5 × 5 m.
  await page.getByRole('button', { name: /שרטוט חדש/ }).click();
  await page.getByRole('button', { name: /תבנית/ }).first().click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('radio', { name: 'חדרים' }).click();
  await dlg.getByTestId('tpl-room-living').getByRole('button', { name: /פרויקט חדש מהתבנית/ }).click();
  await page.waitForTimeout(1000);
  await plan();

  // ---- light hidden in the ceiling
  const dashed = () => page.locator(`[data-testid="${P}"] [stroke-dasharray]`).count(), lines = await dashed();
  await pick(3200, 4700);
  const cove = page.getByTestId('cove');
  await cove.getByRole('radio', { name: 'הנמכה היקפית' }).click();
  await page.waitForTimeout(300);
  check(await dashed() > lines, 'the lowered ceiling is drawn in the plan with dashed lines');
  check(await cove.getByRole('checkbox', { name: 'התאורה דולקת' }).isChecked() && /פס לד מוסתר/.test(await cove.innerText()), 'its light is on, and the panel says how it is built');
  await setField(page, 'רוחב ההנמכה', '0.6', cove);
  check((await fieldValue(page, 'רוחב ההנמכה', cove)) === '0.6', 'its width can be changed');
  await cove.getByRole('radio', { name: 'תקרה צפה' }).click();
  check(await cove.getByText('מרחק מהקירות').count() === 1, 'or the middle of the ceiling comes down');
  await cove.getByRole('radio', { name: 'הנמכה היקפית' }).click();
  await shot('cove');

  // ---- strips in furniture
  await place('מזנון', 'מזנון גבוה', 3300, 3300);
  await pick(3300, 3300);
  await shot('item');
  const led = opts.getByRole('combobox', { name: 'תאורת לד' });
  check(await led.count() === 1 && await aside.getByRole('checkbox', { name: 'התאורה דולקת' }).count() === 0, 'a sideboard can hold light strips, and has no light without them');
  console.log(await led.locator('option').allInnerTexts());
  await led.selectOption('both');
  await page.waitForTimeout(200);
  check(await aside.getByRole('checkbox', { name: 'התאורה דולקת' }).isChecked(), 'with them come the settings of its light');
  await aside.getByRole('slider', { name: 'עוצמת התאורה' }).fill('0.5');
  await aside.getByRole('radiogroup', { name: 'גוון האור' }).getByRole('radio', { name: 'קרה' }).click();
  await led.selectOption('none');
  await page.waitForTimeout(200);
  check(await aside.getByRole('checkbox', { name: 'התאורה דולקת' }).count() === 0, 'without strips the settings go again');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  check((await led.inputValue()) === 'both' && (await aside.getByRole('slider', { name: 'עוצמת התאורה' }).inputValue()) === '0.5', 'undo brings the strips back, with the strength that was chosen');

  // ---- new lamps
  await place('תאורת חוץ', 'עמודון תאורה', -1300, 1000);
  await place('תאורת חוץ', 'עמודון תאורה', -1300, 3500);
  await place('לד', 'פאנל קיר מואר', 300, 2500);
  await pick(-1300, 1000);
  check(await aside.getByRole('checkbox', { name: 'התאורה דולקת' }).isChecked(), 'a bollard for the garden is on when it is placed');
  await opts.getByRole('combobox', { name: 'מאיר' }).selectOption({ label: 'לצד אחד' });
  await shot('plan');

  // ---- at night, in 3D
  const canvas = page.locator('[data-testid="bld-3d"] canvas');
  const calm = async (ms = 45000) => { for (const end = Date.now() + ms; Date.now() < end;) { const d = await canvas.evaluate((c) => ({ ...c.dataset })); if (d.light === 'here' && /^(rest|fine)/.test(d.state ?? '')) return true; await page.waitForTimeout(150); } return false; };
  const settle = async () => { await page.waitForTimeout(500); const ok = await calm(); await page.waitForTimeout(400); await calm(); return ok; };
  /** The view: its brightness, how warm its light is, and how bright its top (the ceiling) is beside the rest. */
  const picture = () => canvas.evaluate((c) => { const o = document.createElement('canvas'); o.width = 64; o.height = 40; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, 64, 40); const d = g.getImageData(0, 0, 64, 40).data; let r = 0, gr = 0, b = 0, t = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gr += d[i + 1]; b += d[i + 2]; if (i < 64 * 4 * 6) t += d[i] + d[i + 1] + d[i + 2]; } const n = d.length / 4; return { light: (r + gr + b) / 3 / n, warm: r / Math.max(1, b), top: (t / (r + gr + b)) * (40 / 6) }; });
  const say = (p) => `${p.light.toFixed(1)}, warmth ${p.warm.toFixed(2)}, ceiling ${p.top.toFixed(2)}`;
  const in3d = async (x, y) => { await plan(); await pick(x, y); await page.getByRole('tab', { name: /תלת/ }).first().click(); await canvas.waitFor(); };
  const eye = async () => { await page.getByRole('button', { name: /מצלמות/ }).first().click(); await page.locator('.cams-panel .cam-list li button').first().click(); await page.getByRole('button', { name: 'סגירת המצלמות' }).click(); await settle(); };
  await in3d(-1300, 1000);
  await page.getByRole('slider', { name: 'שעה ביום' }).first().fill('22');
  check(await settle(), 'the light of the rooms is worked out');
  const on = await picture();
  await shot('out');
  await aside.getByRole('checkbox', { name: 'התאורה דולקת' }).uncheck();
  await settle();
  const off = await picture();
  check(off.light < on.light - 0.3, `the garden is darker without a bollard (${say(on)}; ${say(off)})`);
  await in3d(3200, 4700);
  await eye();
  const lit = await picture();
  await shot('in');
  await cove.getByRole('checkbox', { name: 'התאורה דולקת' }).uncheck();
  await settle();
  const less = await picture();
  // (The eye gets used to a darker room: what tells is the ceiling beside the rest of the picture.)
  check(less.top < lit.top * 0.9, `the ceiling is dark without the light in it (${say(lit)}; ${say(less)})`);
  await cove.getByRole('checkbox', { name: 'התאורה דולקת' }).check();
  await cove.getByRole('radiogroup', { name: 'גוון האור' }).getByRole('radio', { name: 'קרה' }).click();
  await settle();
  const cold = await picture();
  await shot('in-cold');
  check(cold.warm < lit.warm - 0.05, `and its colour can be changed (${say(cold)})`);

  // ---- saved and opened again
  await page.waitForTimeout(900);
  await page.reload();
  await page.waitForTimeout(1200);
  await plan();
  await pick(3300, 3300);
  check((await led.inputValue()) === 'both' && (await aside.getByRole('slider', { name: 'עוצמת התאורה' }).inputValue()) === '0.5' && await aside.getByRole('radio', { name: 'קרה' }).getAttribute('aria-checked') === 'true', 'the strips of the sideboard are saved, with their strength and colour');
  await pick(-1300, 1000);
  check((await opts.getByRole('combobox', { name: 'מאיר' }).inputValue()) === 'front' && !(await aside.getByRole('checkbox', { name: 'התאורה דולקת' }).isChecked()), 'so is the bollard, that was switched off');
  await pick(3200, 4700);
  check(await cove.getByRole('radio', { name: 'הנמכה היקפית' }).getAttribute('aria-checked') === 'true' && (await fieldValue(page, 'רוחב ההנמכה', cove)) === '0.6', 'and the ceiling');

  // ---- a section through the ceiling
  await tool('קו חתך');
  await clickWorld(page, 3250, -500, P);
  await clickWorld(page, 3250, 5500, P);
  await esc();
  await page.getByRole('tab', { name: 'חתכים וחזיתות' }).click();
  await page.waitForTimeout(900);
  await shot('section');
  await done(errors);
  await browser.close();
})().catch((e) => { console.error(String(e).slice(0, 900)); process.exit(1); });
