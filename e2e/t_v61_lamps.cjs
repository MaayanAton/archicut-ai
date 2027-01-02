// Version 6.1: a house without lamps in a real browser: the first night says so, one press gives every room real lamps,
// undo takes them away again, and they are saved with the project.
const { check, start, openProject, done } = require('./lib.cjs');
const { atLevel, to3d, calm, lit, look, again } = require('./view_lib.cjs');
/** Bright points of a small picture: windows with light behind them. */
const bright = (a) => a.filter((v) => v > 110).length;
const OUT = process.env.SHOTS || '';

(async () => {
  const { browser, page, errors } = await start({ width: 1366, height: 768 });
  page.setDefaultTimeout(15000);
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/lamps-${n}.png`, timeout: 60000 }); };
  await atLevel(page);
  await openProject(page, 'הדגמה: בית פרטי דו־קומתי');
  await to3d(page);
  await calm(page);
  await page.getByRole('button', { name: 'לילה', exact: true }).first().click();
  check(await page.getByText(/בבית אין עדיין מנורות/).first().waitFor({ timeout: 5000 }).then(() => true, () => false), 'the first night of a house without lamps says so');
  await lit(page);
  const dark = bright(await look(page));
  await shot('dark');
  await page.getByRole('button', { name: /סביבה ותאורה/ }).first().click();
  const box = page.getByTestId('unlit');
  check(/ב־7 חדרים אין מנורה/.test(await box.innerText()), 'the panel tells how many rooms are dark');
  await box.getByRole('button', { name: /הוספת מנורות/ }).click();
  const told = await page.getByText(/נוספו \d+ מנורות/).first().innerText();
  check(Number(/\d+/.exec(told)[0]) >= 12, `one press adds lamps (${told.slice(0, 20)})`);
  await box.waitFor({ state: 'detached', timeout: 5000 });
  await lit(page);
  const light = bright(await look(page));
  await shot('lit');
  check(light > dark + 8, `and the house is lit (${dark} → ${light} bright points)`);
  await page.keyboard.press('Control+z');
  check(await box.waitFor({ timeout: 5000 }).then(() => true, () => false), 'one undo takes all of them away');
  await page.keyboard.press('Control+y');
  await box.waitFor({ state: 'detached', timeout: 5000 });
  await again(page);
  await page.getByRole('tab', { name: 'תוכנית', exact: true }).first().click();
  await page.waitForTimeout(500);
  const lamps = await page.locator('[data-el]').evaluateAll((l) => new Set(l.map((e) => e.dataset.el)).size);
  await page.getByRole('tab', { name: /תלת/ }).first().click();
  await page.getByRole('button', { name: /סביבה ותאורה/ }).first().click();
  await page.waitForTimeout(400);
  check(lamps > 0 && (await page.getByTestId('unlit').count()) === 0, 'after saving and opening again every room still has its lamps');
  await done(errors);
  await browser.close();
})().catch((e) => { console.error(String(e).slice(0, 900)); process.exit(1); });
