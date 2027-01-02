// Helpers for the film tab of the studio in browser tests: opening it, its moments, its stops, and the file it makes.
const { execFileSync } = require('child_process');
const fs = require('fs');

const press = (page, name) => page.getByRole('radio', { name, exact: true }).click();
/** Opens the studio's film tab and waits for the film. */
async function openFilm(page) {
  await page.getByRole('button', { name: /סטודיו להדמיה/ }).first().click();
  await press(page, 'סרטון');
  await page.waitForFunction(() => +document.querySelector('[data-testid=film-bar] input')?.max > 1, null, { timeout: 60000 });
}
const bar = (page) => page.getByLabel('מקום בסרטון');
const length = async (page) => Number(await bar(page).getAttribute('max'));
const now = async (page) => Number(await bar(page).inputValue());
/** The stops of the film, as they are written. */
const stops = (page) => page.locator('.film-stops li').evaluateAll((l) => l.map((x) => ({ name: x.querySelector('b').textContent, way: x.querySelector('small').textContent, at: x.querySelector('.film-stop span').textContent, on: x.className === 'on' })));
/** Goes to stop i and opens it. */
async function toStop(page, i) { await page.locator('.film-stops li .film-stop').nth(i).click(); await page.waitForFunction((n) => document.querySelectorAll('.film-stops li')[n]?.className === 'on', i, { timeout: 10000 }); }
/** What the film's frame shows, as 48 × 27 points (or turned): the view with the names and titles over it. */
const frame = (page, w = 48, h = 27) => page.evaluate(([W, H]) => {
  const view = document.querySelector('canvas[data-state]'), sheet = document.querySelector('.film-sheet'), [x, y, fw, fh] = sheet.dataset.frame.split(' ').map(Number), o = document.createElement('canvas');
  o.width = W; o.height = H;
  const g = o.getContext('2d', { willReadFrequently: true });
  for (const c of [view, sheet]) { const k = c.width / c.clientWidth; g.drawImage(c, x * k, y * k, fw * k, fh * k, 0, 0, W, H); }
  return [...g.getImageData(0, 0, W, H).data].filter((_, i) => i % 4 < 3);
}, [w, h]);
/** The same of the finished film, at a moment of it. */
const filmed = (page, t, w = 48, h = 27) => page.evaluate(async ([T, W, H]) => {
  const v = document.querySelector('[data-testid=film-out]');
  v.pause();
  if (v.readyState < 2) await new Promise((ok) => { v.onloadeddata = ok; });
  await new Promise((ok) => { v.onseeked = ok; v.currentTime = T; });
  const o = document.createElement('canvas'); o.width = W; o.height = H;
  const g = o.getContext('2d', { willReadFrequently: true });
  g.drawImage(v, 0, 0, W, H);
  return [...g.getImageData(0, 0, W, H).data].filter((_, i) => i % 4 < 3);
}, [t, w, h]);
/** Records, and waits for the file. pictures: 'סיום עכשיו' is pressed after so many. Returns what was shown while it worked. */
async function record(page, { pictures = 0, ms = 240000 } = {}) {
  await page.getByTestId('film-start').click();
  const win = page.locator('.film-window');
  await page.waitForSelector('.film-window[data-phase=film]', { timeout: 120000 });
  const said = (await win.locator('.pro-side').innerText()).replace(/\s+/g, ' ');
  if (pictures) {
    await page.waitForFunction((n) => +(/תמונה (\d+)/.exec(document.querySelector('.film-window').innerText)?.[1] ?? 0) >= n, pictures, { timeout: ms });
    await page.getByRole('button', { name: 'סיום עכשיו' }).click();
  }
  await page.waitForSelector('.film-window[data-phase=done]', { timeout: ms });
  return said;
}
/** Downloads the film. Returns its path and the name it was given. */
async function keep(page, to) {
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId('film-save').click()]);
  await d.saveAs(to);
  return d.suggestedFilename();
}
/** What is in the file, as another program reads it (null: there is no ffprobe here). */
function probe(file) {
  try {
    const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' }));
    return { ...j.streams[0], format: j.format, size: fs.statSync(file).size };
  } catch { return null; }
}

module.exports = { press, openFilm, bar, length, now, stops, toStop, frame, filmed, record, keep, probe };
