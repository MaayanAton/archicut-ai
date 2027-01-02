// Version 6.1: a house among its neighbours in pictures, in a real browser: a professional one (nothing black where a house
// before it is left out) and a panorama.
const { check, start, openProject, done } = require('./lib.cjs');
const { atLevel, to3d, calm, hood } = require('./view_lib.cjs');
const OUT = process.env.SHOTS || '';

(async () => {
  const { browser, page, errors } = await start({ width: 1366, height: 768 });
  page.setDefaultTimeout(15000);
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/pictures-${n}.png`, timeout: 60000 }); };
  await atLevel(page);
  await openProject(page, 'הדגמה: בית פרטי דו־קומתי');
  await to3d(page);
  await page.getByRole('button', { name: /סביבה ותאורה/ }).first().click();
  await page.getByTestId('around-fields').getByRole('checkbox', { name: /שכונה עם רחוב/ }).check();
  check(await hood(page) >= 0, 'neighbours around the house');
  await page.getByRole('button', { name: 'סגירת לוח הסביבה' }).click();
  await page.getByRole('radio', { name: 'איזומטרי', exact: true }).first().click();
  await calm(page);
  await page.getByRole('button', { name: /סטודיו להדמיה/ }).click();
  const st = page.getByRole('dialog', { name: 'סטודיו להדמיה' }), win = page.getByRole('dialog', { name: 'רינדור מקצועי' });
  const phase = (w, ms) => page.waitForFunction((x) => document.querySelector('.pro-window')?.getAttribute('data-phase') === x, w, { timeout: ms });
  await st.getByRole('radiogroup', { name: 'איכות הרינדור הסופי' }).getByRole('radio', { name: 'נמוכה' }).click();
  await st.getByRole('combobox', { name: 'גודל הרינדור' }).selectOption('1280');
  const t0 = Date.now();
  await st.getByTestId('pro-start').click();
  await phase('render', 90000);
  await page.waitForTimeout(4000);
  const stop = win.getByRole('button', { name: 'סיום עכשיו' });
  if (await stop.count()) await stop.click().catch(() => {});
  await phase('done', 90000);
  await page.waitForTimeout(400);
  const pic = await win.locator('canvas').first().evaluate((c) => {
    const o = document.createElement('canvas'); o.width = 320; o.height = 180;
    const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, 320, 180);
    const d = g.getImageData(0, 0, 320, 180).data; let black = 0, sum = 0;
    for (let i = 0; i < d.length; i += 4) { const l = d[i] * 0.3 + d[i + 1] * 0.6 + d[i + 2] * 0.1; sum += l; if (l < 7) black++; }
    return { black: black / (d.length / 4), light: sum / (d.length / 4) };
  });
  await shot('final');
  check(pic.light > 50 && pic.black < 0.01, `a professional picture of the house among its neighbours (${Math.round((Date.now() - t0) / 1000)} s), without black patches (${(pic.black * 100).toFixed(2)}%)`);
  await win.getByRole('button', { name: 'סגירת הרינדור' }).click();
  await page.getByRole('dialog', { name: 'לסגור את התמונה?' }).getByRole('button', { name: 'סגירה', exact: true }).last().click();
  if (!(await st.count())) await page.getByRole('button', { name: /סטודיו להדמיה/ }).click();
  await st.getByRole('radio', { name: 'מהיר, כמו בתצוגה' }).click();
  await st.getByRole('button', { name: /פנורמה 360/ }).click();
  await page.waitForFunction(() => !!document.querySelector('[data-testid="studio-result"] img'), null, { timeout: 80000 });
  const wide = await page.locator('[data-testid="studio-result"] img').first().evaluate(async (e) => { await e.decode(); return e.naturalWidth / e.naturalHeight; });
  check(Math.abs(wide - 2) < 0.01, `and a panorama of everything around (${wide.toFixed(2)} : 1)`);
  await done(errors);
  await browser.close();
})().catch((e) => { console.error(String(e).slice(0, 900)); process.exit(1); });
