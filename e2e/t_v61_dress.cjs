// Version 6.1: a building of a compound shown as a house in detail or as a plain body: its panel, its place and size that
// stay, the plan that stays, the view in 3D; the front turned; undo; and a reload.
const { check, start, done } = require('./lib.cjs');
const { clickWorld } = require('./site_lib.cjs');
const { atLevel, to3d, calm, again, lit, look, diff } = require('./view_lib.cjs');
const OUT = process.env.SHOTS || '';

/** The elements of the project that is open, as they are stored. */
const stored = (page) => page.evaluate(async () => {
  const id = location.hash.split('/').pop();
  const open = indexedDB.open('archicut-ai'), db = await new Promise((r) => { open.onsuccess = () => r(open.result); });
  const get = db.transaction('projects').objectStore('projects').get(id), p = await new Promise((r) => { get.onsuccess = () => r(get.result); });
  db.close();
  return p.data.elements;
});

(async () => {
  const { browser, page, errors } = await start({ width: 1440, height: 860 });
  page.setDefaultTimeout(15000);
  const shot = async (n) => { if (OUT) await page.screenshot({ path: `${OUT}/dress-${n}.png`, timeout: 60000 }); };
  const plan = async () => { await page.getByRole('tab', { name: /^תוכנית/ }).first().click(); await page.waitForTimeout(500); };
  await atLevel(page);
  await page.getByRole('button', { name: /תבניות והשראה/ }).click();
  const dlg = page.getByRole('dialog', { name: 'תבניות והשראה' });
  await dlg.getByRole('radio', { name: 'גינות, פארקים ושכונות' }).click();
  await dlg.getByTestId('tpl-compound').getByRole('button', { name: /פרויקט חדש מהתבנית/ }).click();
  await page.waitForSelector('[data-testid="site-plan"]');
  await page.waitForTimeout(1200);

  // A building of the compound that is shown in detail.
  const b = (await stored(page)).find((e) => ['building', 'massing'].includes(e.kind) && e.params.dress > 0), pts = b.geom.pts;
  const mid = { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length };
  await clickWorld(page, mid.x, mid.y);
  const panel = page.getByTestId('dress-panel'), pick = panel.getByRole('combobox', { name: /מראה הבניין/ });
  await panel.waitFor();
  const first = await pick.inputValue(), all = await pick.locator('option').evaluateAll((l) => l.map((o) => o.value));
  check(first !== '' && all[0] === '' && all.length >= 2, `a building of the compound shows how it looks (${first}, ${all.length - 1} looks fit its size)`);
  const drawn = () => page.locator(`[data-testid="site-plan"] g[data-el="${b.id}"] *`).count();
  const roof = await drawn();
  const now = async () => (await stored(page)).find((e) => e.id === b.id);

  // ---- a plain body, in the plan and in 3D
  await pick.selectOption('');
  await page.waitForTimeout(900);
  const plain = await now(), flat = await drawn();
  check(!plain.params.dress && flat === roof, `it can be a plain body again, and the plan stays as it is (${roof} = ${flat} lines and areas)`);
  check(JSON.stringify(plain.geom) === JSON.stringify(b.geom) && plain.params.height === b.params.height && plain.params.floors === b.params.floors, 'its place, size and height are the same');
  await to3d(page); await calm(page); await lit(page);
  const body = await look(page);
  await shot('plain');
  await plan();
  await clickWorld(page, mid.x, mid.y);
  await pick.selectOption(first);
  await page.waitForTimeout(900);
  await to3d(page); await calm(page); await lit(page);
  check(diff(body, await look(page)) > 0.4, 'in 3D it has windows, balconies and a roof again');
  await shot('dressed');

  // ---- the front turned, undo
  await plan();
  await clickWorld(page, mid.x, mid.y);
  const face = (await now()).params.face ?? 0;
  await panel.getByRole('button', { name: 'החזית לצד הבא' }).click();
  await page.waitForTimeout(900);
  const turned = (await now()).params.face;
  check(turned !== face, `its front turns to the next side (${face} → ${turned})`);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(900);
  check(((await now()).params.face ?? 0) === face, 'and back with undo');
  await again(page);
  await page.waitForSelector('[data-testid="site-plan"]');
  await page.waitForTimeout(800);
  await clickWorld(page, mid.x, mid.y);
  check(await pick.inputValue() === first, 'after a reload it looks the same');
  await done(errors);
  await browser.close();
})().catch((e) => { console.error(String(e).slice(0, 900)); process.exit(1); });
