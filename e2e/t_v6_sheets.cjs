// Version 6.0 submission sheets in a real browser: a studio image (rendered from the project by the 3D engine) added
// to the sheet as a picture that stays as it is, and a big sheet exported at true size on A4 pages to tape together
// (a first page with the grid of pages, then one page per window).
const fs = require('fs');
const { check, start, openProject, done } = require('./lib.cjs');
const OUT = process.env.SHOTS || '';

(async () => {
  const { browser, page, errors } = await start();
  page.setDefaultTimeout(60000);
  await page.addInitScript(() => { localStorage.setItem('archicut-6-quality', 'performance'); localStorage.setItem('archicut-6-quality-auto', '0'); });
  await openProject(page, 'מול הים');

  // ---- studio still → sheet ----
  await page.getByRole('tab', { name: /תלת/ }).first().click();
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /סטודיו להדמיה/ }).click();
  await page.getByRole('radiogroup', { name: 'שיטת הרינדור' }).getByRole('radio', { name: /מהיר/ }).click();
  await page.getByRole('radiogroup', { name: 'איכות הרינדור', exact: true }).getByRole('radio', { name: 'מיידי' }).click();
  await page.getByRole('button', { name: /יצירת תמונה/ }).click();
  await page.getByTestId('studio-result').waitFor({ timeout: 180000 });
  await page.getByTestId('studio-to-sheet').click();
  await page.waitForTimeout(800);
  const t = (await page.locator('.toast').allInnerTexts()).join(' ');
  check(/התמונה נוספה לגיליון/.test(t), `the studio image is added to a sheet (${t.slice(0, 80)})`);
  await page.getByRole('button', { name: 'סגירת הסטודיו' }).click();

  await page.getByRole('tab', { name: /גיליונות/ }).first().click();
  await page.waitForTimeout(1500);
  const hrefs = await page.locator('[data-testid="bsheet-preview"] image').evaluateAll((l) => l.map((i) => (i.getAttribute('href') || '').slice(0, 23)));
  check(hrefs.some((h) => h.startsWith('data:image/jpeg')), `the sheet shows the studio image (${hrefs.length} pictures)`);
  if (OUT) await page.screenshot({ path: `${OUT}/sheet-studio.png` });

  // the picture is kept: it is not replaced by a model snapshot
  const prev = page.getByTestId('bsheet-preview');
  const box = await prev.boundingBox();
  const imgBox = await page.locator('[data-testid="bsheet-preview"] image').last().boundingBox();
  await page.mouse.click(imgBox.x + imgBox.width / 2, imgBox.y + imgBox.height / 2);
  await page.waitForTimeout(400);
  check(await page.getByTestId('studio-image-note').count() === 1, 'the sheet item says it is a studio image and how to update it');
  check(box.width > 100, 'the sheet preview is shown');

  // ---- true size on A4 pages ----
  const btn = page.getByTestId('export-tiles');
  const label = await btn.innerText();
  const n = Number((label.match(/\((\d+) דפים\)/) || [])[1] || 0);
  check(n > 1, `the sheet can be printed on A4 pages (${label})`);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), btn.click()]);
  const file = `out/${dl.suggestedFilename()}`;
  await dl.saveAs(file);
  const pdf = fs.readFileSync(file).toString('latin1');
  const pages = (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length;
  check(pdf.startsWith('%PDF'), `a PDF is made (${dl.suggestedFilename()})`);
  check(pages === n + 1, `it has one page per A4 window plus the assembly page (${pages} = ${n} + 1)`);
  const a4 = (pdf.match(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\]/g) || []).map((m) => m.match(/([\d.]+) ([\d.]+)\]/).slice(1).map(Number).map((v) => Math.round(v / 72 * 25.4)));
  check(a4.length >= pages && a4.every(([w, h]) => (w === 210 && h === 297) || (w === 297 && h === 210)), `every page is A4 (${[...new Set(a4.map((x) => x.join('×')))].join(', ')})`);

  done(errors);
  await browser.close();
})();
