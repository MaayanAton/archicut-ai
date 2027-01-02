// Helpers for the photo tab of the studio in browser tests: opening it, its angles, and what lies in its frame.
const { VIEW, calm, lit } = require('./view_lib.cjs');

const press = (page, name) => page.getByRole('radio', { name, exact: true }).click();
/** Opens the studio's photo tab and waits for the list of angles. */
async function openPhoto(page) {
  await page.getByRole('button', { name: /סטודיו להדמיה/ }).first().click();
  await page.waitForSelector('.photo-panel .shot', { timeout: 30000 });
}
/** Waits until every angle that is listed has its small picture. Ms, or -1. */
async function pictures(page, ms = 100000) {
  const t = Date.now();
  return page.waitForFunction(() => { const l = [...document.querySelectorAll('.photo-panel .shot')]; return l.length > 0 && l.every((b) => b.querySelector('img')); }, null, { timeout: ms }).then(() => Date.now() - t, () => -1);
}
const names = (page) => page.locator('.photo-panel .shot').evaluateAll((l) => l.map((b) => b.title));
/** Goes to an angle of the list, and waits until the view stands there with its light (what is mirrored there may come a moment later). */
async function choose(page, name) {
  await page.locator(`.photo-panel .shot[title="${name}"]`).first().click();
  for (const ms of [500, 700]) { await page.waitForTimeout(ms); await lit(page); }
}
/**
 * Goes to an angle and follows how bright its picture is to whoever looks (the cover, while the small pictures are made),
 * until the light, the small pictures and the view are all there. The brightnesses on the way, 0 to 255, the last one last.
 */
async function follow(page, name, ms = 90000) {
  await page.locator(`.photo-panel .shot[title="${name}"]`).first().click();
  const seen = [];
  for (const t = Date.now(); Date.now() - t < ms;) {
    await page.waitForTimeout(400);
    const [bright, ready] = await page.evaluate((v) => {
      const c = document.querySelector(v), over = document.querySelector('.photo-cover'), e = over ?? c, o = document.createElement('canvas');
      const a = e.getBoundingClientRect(), f = document.querySelector('[data-testid=shot-frame]').getBoundingClientRect(), k = e.width / a.width, g = o.getContext('2d', { willReadFrequently: true });
      o.width = 64; o.height = 36; g.imageSmoothingQuality = 'high';
      g.drawImage(e, (f.left - a.left) * k, (f.top - a.top) * k, f.width * k, f.height * k, 0, 0, 64, 36);
      const d = g.getImageData(0, 0, 64, 36).data; let s = 0;
      for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      return [s / (64 * 36), !over && c.dataset.light === 'here' && c.dataset.state !== 'moving' && [...document.querySelectorAll('.photo-panel .shot')].every((b) => b.querySelector('img'))];
    }, VIEW);
    seen.push(bright);
    if (ready && seen.length > 3) break;
  }
  return seen;
}
/** A part of an <img> or a canvas as w × h points, each the mean of all that lies in it (drawImage alone leaves out a lot). */
const READ = `async ([selector, frame, W, H]) => {
  const e = document.querySelector(selector), K = 6, o = document.createElement('canvas');
  if (e.decode) await e.decode();
  const w = e.naturalWidth ?? e.width, h = e.naturalHeight ?? e.height; let part = [0, 0, w, h];
  if (frame) { const a = e.getBoundingClientRect(), f = document.querySelector(frame).getBoundingClientRect(), k = w / a.width; part = [(f.left - a.left) * k, (f.top - a.top) * k, f.width * k, f.height * k]; }
  o.width = W * K; o.height = H * K;
  const g = o.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(e, ...part, 0, 0, W * K, H * K);
  const d = g.getImageData(0, 0, W * K, H * K).data, px = new Array(W * H * 3).fill(0);
  for (let y = 0; y < H * K; y++) for (let x = 0; x < W * K; x++) for (let c = 0; c < 3; c++) px[3 * (Math.floor(y / K) * W + Math.floor(x / K)) + c] += d[4 * (y * W * K + x) + c] / (K * K);
  return { w, h, px };
}`;
const read = (page, ...a) => page.evaluate(`(${READ})(${JSON.stringify(a)})`);
/** What lies in the frame of the picture, as w × h points. */
const framed = async (page, w = 48, h = 27) => (await read(page, VIEW, '[data-testid=shot-frame]', w, h)).px;
/** A picture of the page (an <img> or a canvas) as points, and its full size. */
const points = (page, selector, w = 48, h = 27) => read(page, selector, null, w, h);
const grey = (p) => Array.from({ length: p.length / 3 }, (_, i) => 0.2126 * p[3 * i] + 0.7152 * p[3 * i + 1] + 0.0722 * p[3 * i + 2]);
/** How alike two lists of numbers are, whatever their strength (1: the same). */
function match(x, y) {
  const m = (q) => q.reduce((s, v) => s + v, 0) / q.length, mx = m(x), my = m(y);
  let xy = 0, xx = 0, yy = 0;
  for (let i = 0; i < x.length; i++) { const p = x[i] - mx, q = y[i] - my; xy += p * q; xx += p * p; yy += q * q; }
  return xy / Math.sqrt(xx * yy || 1);
}
/** How alike the shapes in two pictures are, whatever their brightness (1: the same). */
const alike = (a, b) => match(grey(a), grey(b));
/**
 * How far picture b lies from picture a, in points: the shift at which the edges in both meet best, and how well.
 * 0, 0: the same camera, also where the light is another one (the professional render has the sun on the floor).
 */
function shift(a, b, w, h, reach = 4) {
  const edges = (p) => { const g = grey(p), e = new Array(w * h).fill(0); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; e[i] = Math.sqrt(Math.hypot(g[i + 1] - g[i - 1], g[i + w] - g[i - w])); } return e; };
  const p = edges(a), q = edges(b); let best = [0, 0, -2];
  for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
    const x = [], y = [];
    for (let j = reach; j < h - reach; j++) for (let i = reach; i < w - reach; i++) { x.push(p[j * w + i]); y.push(q[(j + dy) * w + i + dx]); }
    const k = match(x, y); if (k > best[2]) best = [dx, dy, k];
  }
  return best;
}
const lens = async (page) => Number(await page.getByTestId('lens').textContent());
/** The height of the camera that the panel tells, m. */
const height = async (page) => Number.parseFloat(await page.locator('.shot-steps output').textContent());
/** The frame and the panel on the page. */
const places = (page) => page.evaluate((v) => { const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom }; }; return { view: r(v), frame: r('[data-testid=shot-frame]'), panel: r('.photo-panel'), hud: document.querySelector('.viz-hud') ? r('.viz-hud') : null }; }, VIEW);

module.exports = { press, openPhoto, pictures, names, choose, follow, framed, points, alike, shift, lens, height, places, calm };
