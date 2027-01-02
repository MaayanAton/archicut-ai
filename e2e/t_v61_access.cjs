// 6.1: the app can be read and used by everyone: secondary text has enough contrast in both themes, projects open with the
// keyboard alone, a window takes the keyboard, lists of tabs hold tabs only, and the home screen tells what happens to data.
const { check, start, openProject, done, BASE } = require('./lib.cjs');

/** Texts of the page whose contrast with what is behind them is below 4.5 : 1 (3 : 1 for large ones). Not over pictures. */
const faint = (page) => page.evaluate(() => {
  const rgb = (s) => { const m = s.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]; return [m[0], m[1], m[2], m[3] ?? 1]; };
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const over = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3]));
  const out = new Map(); let n = 0;
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('svg, canvas, [aria-hidden=true], :disabled, [data-preview], .toast') || ![...e.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim())) continue;
    const s = getComputedStyle(e), b = e.getBoundingClientRect();
    if (!b.width || !b.height || s.visibility !== 'visible') continue;
    const layers = []; let picture = false, fade = 1;
    for (let x = e; x; x = x.parentElement) { const q = getComputedStyle(x); fade *= +q.opacity; if (q.backgroundImage !== 'none') picture = true; const c = rgb(q.backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] === 1) break; }
    if (picture || fade < 1) continue;
    n++;
    const back = layers.reduceRight((under, c) => over(c, under), [255, 255, 255]), front = over(rgb(s.color), back);
    const [hi, lo] = [lum(front), lum(back)].sort((p, q) => q - p), k = (hi + 0.05) / (lo + 0.05), px = parseFloat(s.fontSize), large = px >= 24 || (px >= 18.66 && +s.fontWeight >= 700);
    if (k < (large ? 3 : 4.5) - 0.01) out.set(`${s.color} on ${back.map(Math.round)} ${k.toFixed(2)}`, e.textContent.trim().slice(0, 40));
  }
  return { n, out: [...out].map((x) => x.join(': ')) };
});

(async () => {
  const { browser, page, errors } = await start({ width: 1536, height: 730 });
  page.setDefaultTimeout(20000);
  const clear = async (what) => { const r = await faint(page); check(r.n > 20 && !r.out.length, `${what}: ${r.n} texts can be read ${r.out.slice(0, 4).join(' | ')}`); };
  const tab = (name) => page.getByRole('tab', { name, exact: true }).click();
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => localStorage.setItem('archicut-theme', t), theme);
    await page.goto(BASE); await page.reload(); await page.waitForSelector('.proj-card');
    await clear(`${theme}, home`);
    await openProject(page, 'הדגמה 6.1: בית משפחה');
    await clear(`${theme}, plan`);
    for (const t of ['ריהוט', 'מדידות']) { await page.locator('.toolbar').getByRole('button', { name: t, exact: true }).click(); await page.waitForTimeout(300); await clear(`${theme}, ${t}`); }
    for (const t of ['טבלאות שטחים וכמויות', 'גיליונות הגשה', 'פיתוח שטח']) { await tab(t); await page.waitForTimeout(700); await clear(`${theme}, ${t}`); }
  }
  const odd = await page.getByRole('tablist').evaluateAll((l) => l.flatMap((e) => [...e.children].filter((c) => c.getAttribute('role') !== 'tab').map((c) => c.tagName)));
  check(!odd.length, `a list of tabs holds tabs only ${odd.join()}`);

  // ---- by the keyboard
  await page.goto(BASE); await page.waitForSelector('.proj-card');
  const first = await page.locator('.proj-card .name').first().innerText(), at = () => page.evaluate(() => document.activeElement.className + '|' + document.activeElement.textContent);
  let n = 0;
  while (n < 40 && !(await at()).startsWith('name|')) { await page.keyboard.press('Tab'); n++; }
  check((await at()) === `name|${first}`, `the first project is reached with ${n} presses of Tab`);
  await page.keyboard.press('Enter'); await page.waitForTimeout(900);
  check(await page.locator('.site-tabs, .workspace').count() > 0, 'and Enter opens it');

  // ---- what happens to data
  await page.goto(BASE); await page.waitForSelector('.proj-card');
  await page.getByRole('button', { name: 'פרטיות', exact: true }).click();
  const box = page.getByRole('dialog', { name: 'פרטיות' });
  check(await box.getByRole('listitem').count() === 5 && /נשמרים רק בדפדפן של המכשיר הזה/.test(await box.innerText()), 'the home screen tells where projects are kept');
  check(await box.evaluate((e) => e.contains(document.activeElement)), 'a window that opens takes the keyboard');
  await page.screenshot({ path: 'shots/privacy.png' });
  await page.keyboard.press('Escape');
  check(await box.count() === 0, 'and Escape closes it');
  await page.waitForTimeout(100);
  check(await page.evaluate(() => document.activeElement.textContent) === 'פרטיות', 'the keyboard is back at the button that opened it');
  const kept = await page.evaluate(() => document.cookie);
  check(kept === '', 'no cookies');
  done(errors);
  await browser.close();
})();
