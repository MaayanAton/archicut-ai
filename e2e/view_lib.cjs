// Helpers for the 3D views in browser tests: their state, small pictures of them to compare, and the neighbourhood.
const VIEW = 'canvas[data-state]';

/** A quality level of its own for the working view, so that software graphics keep up. Before the first project is opened. */
const LEVELS = { נמוכה: 'performance', בינונית: 'balanced', גבוהה: 'high', אולטרה: 'pro' };
async function atLevel(page, level = 'performance') {
  const q = LEVELS[level] ?? level;
  if (!Object.values(LEVELS).includes(q)) throw new Error(`No such level: ${level}`);
  await page.evaluate((x) => { localStorage.setItem('archicut-6-quality', x); localStorage.setItem('archicut-6-quality-auto', '0'); }, q);
  await page.reload();
  await page.waitForSelector('.proj-card');
}
const to3d = async (page) => { await page.getByRole('tab', { name: /תלת/ }).first().click(); await page.waitForFunction((v) => document.querySelector(v)?.dataset.state, VIEW, { timeout: 60000 }); };
const state = (page) => page.locator(VIEW).first().evaluate((c) => ({ ...c.dataset }));
/** Waits until the view rests: a whole frame of what is there now. */
async function calm(page, ms = 45000) {
  await page.waitForTimeout(450);
  return page.waitForFunction((v) => /^(rest|fine)/.test(document.querySelector(v)?.dataset.state ?? ''), VIEW, { timeout: ms }).then(() => true, () => false);
}
/** Waits until the light of the rooms of a house is worked out as well. */
async function lit(page, ms = 45000) {
  await page.waitForFunction((v) => document.querySelector(v)?.dataset.light === 'here', VIEW, { timeout: ms }).catch(() => {});
  return calm(page, ms);
}
/** Waits for the neighbours ('here'), or until they are gone (''). Ms, or -1. */
async function hood(page, want = 'here', ms = 60000) {
  const t = Date.now();
  return page.waitForFunction(([v, w]) => (document.querySelector(v)?.dataset.around ?? '') === w, [VIEW, want], { timeout: ms }).then(() => Date.now() - t, () => -1);
}
/** The view as 48 × 27 points. */
const look = (page) => page.locator(VIEW).first().evaluate((c) => {
  const o = document.createElement('canvas'); o.width = 48; o.height = 27;
  const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, 48, 27);
  return [...g.getImageData(0, 0, 48, 27).data].filter((_, i) => i % 4 < 3);
});
/** How much two such pictures differ, in steps of brightness (0 to 255). */
const diff = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
/** Saves the project (it saves itself a moment after the last change) and opens the page again. */
async function again(page) { await page.waitForTimeout(1200); await page.reload(); await page.waitForTimeout(700); }

module.exports = { VIEW, atLevel, to3d, state, calm, lit, hood, look, diff, mean, again };
