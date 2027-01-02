import { describe, expect, it } from 'vitest';
import { detectPlan, otsu, type Gray } from './detect6';
import { v2 } from '../geometry/vec';

/** A synthetic scanned plan: world mm → image pixels at s mm per pixel, with a 1 m margin. */
function canvas(wMm: number, hMm: number, s: number) {
  const m = 1000, w = Math.round((wMm + 2 * m) / s), h = Math.round((hMm + 2 * m) / s);
  const px = new Uint8Array(w * h).fill(250);
  const X = (x: number) => Math.round((x + m) / s), Y = (y: number) => Math.round((hMm + m - y) / s);
  const rect = (x0: number, y0: number, x1: number, y1: number, v = 20) => {
    for (let y = Y(y1); y < Y(y0); y++) for (let x = X(x0); x < X(x1); x++) if (x >= 0 && y >= 0 && x < w && y < h) px[y * w + x] = v;
  };
  const hline = (x0: number, x1: number, y: number) => { const yy = Y(y); for (let x = X(x0); x < X(x1); x++) px[yy * w + x] = 30; };
  const vline = (x: number, y0: number, y1: number) => { const xx = X(x); for (let y = Y(y1); y < Y(y0); y++) px[y * w + xx] = 30; };
  const g: Gray = { w, h, px };
  return { g, rect, hline, vline, origin: v2(-m, -m) };
}

/** 10 × 8 m house, 250 mm outside walls, a 100 mm wall at x 6000–6100 with a door, a 120 mm wall at y 4000–4120,
 *  a window (three glazing lines) in the south wall and an empty entrance gap in the north wall. */
function house(s = 20, outlined = false) {
  const c = canvas(10000, 8000, s);
  const R = (x0: number, y0: number, x1: number, y1: number) => {
    if (!outlined) return c.rect(x0, y0, x1, y1);
    c.hline(x0, x1, y0); c.hline(x0, x1, y1 - s); c.vline(x0, y0, y1); c.vline(x1 - s, y0, y1);
  };
  // south wall with a window 2000–3800
  R(0, 0, 2000, 250); R(3800, 0, 10000, 250);
  for (const y of [40, 125, 210]) c.hline(2000, 3800, y);
  // north wall with an entrance 7000–7900
  R(0, 7750, 7000, 8000); R(7900, 7750, 10000, 8000);
  R(0, 0, 250, 8000); R(9750, 0, 10000, 8000);
  // interior: door 2000–2900 in the 100 mm wall
  R(6000, 250, 6100, 2000); R(6000, 2900, 6100, 7750);
  R(6100, 4000, 9750, 4120);
  // noise: a dimension line with ticks below, a sofa outline, a "text" blob
  c.hline(0, 10000, -600); for (const x of [0, 6000, 10000]) c.vline(x, -700, -500);
  c.hline(1000, 3000, 5000); c.hline(1000, 3000, 5900); c.vline(1000, 5000, 5900); c.vline(3000, 5000, 5900);
  c.rect(4000, 6000, 4060, 6200);
  return c;
}

const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

describe('6.0 plan import: draft walls from a calibrated image', () => {
  it('finds the ink / paper threshold', () => {
    const px = new Uint8Array(1000);
    px.fill(240); px.fill(15, 0, 100);
    const t = otsu(px);
    expect(t).toBeGreaterThanOrEqual(15);
    expect(t).toBeLessThan(240);
  });

  it('reads the walls of a filled plan with their thickness, joined at corners and junctions', () => {
    const s = 20, c = house(s);
    const d = detectPlan(c.g, s, c.origin);
    expect(d.walls.length).toBe(6);
    const ext = d.walls.filter((w) => w.kind === 'exterior');
    expect(ext.length).toBe(4);
    for (const w of ext) expect(near(w.t, 250, s)).toBe(true);
    const south = d.walls.find((w) => w.a.y === w.b.y && near(w.a.y, 125, s))!;
    expect(south).toBeTruthy();
    expect(near(Math.min(south.a.x, south.b.x), 125, s)).toBe(true);
    expect(near(Math.max(south.a.x, south.b.x), 9875, s)).toBe(true);
    const mid = d.walls.find((w) => w.a.x === w.b.x && near(w.a.x, 6050, s))!;
    expect(mid).toBeTruthy();
    expect(near(mid.t, 100, s)).toBe(true);
    expect(near(Math.min(mid.a.y, mid.b.y), 125, s)).toBe(true);
    expect(near(Math.max(mid.a.y, mid.b.y), 7875, s)).toBe(true);
    const hall = d.walls.find((w) => w.a.y === w.b.y && near(w.a.y, 4060, s))!;
    expect(near(hall.t, 120, s)).toBe(true);
    expect(near(Math.min(hall.a.x, hall.b.x), 6050, s)).toBe(true);
    expect(near(Math.max(hall.a.x, hall.b.x), 9875, s)).toBe(true);
    // the dimension line, the sofa outline and the blob are not walls
    expect(d.walls.some((w) => near(w.a.y, -600, 200))).toBe(false);
  });

  it('finds the door and the window and where they are along their wall', () => {
    const s = 20, c = house(s);
    const d = detectPlan(c.g, s, c.origin);
    expect(d.openings.length).toBe(3);
    const on = (o: (typeof d.openings)[number]) => d.walls[o.wall];
    const win = d.openings.find((o) => o.kind === 'window')!;
    expect(win).toBeTruthy();
    expect(near(on(win).a.y, 125, s)).toBe(true);
    expect(near(win.width, 1800, 2 * s)).toBe(true);
    const ax = on(win).a.x, cx = ax + (on(win).b.x > ax ? win.pos : -win.pos);
    expect(near(cx, 2900, 2 * s)).toBe(true);
    const doors = d.openings.filter((o) => o.kind === 'door');
    expect(doors.length).toBe(2);
    const inner = doors.find((o) => near(on(o).a.x, 6050, s))!;
    const ay = on(inner).a.y, cy = ay + (on(inner).b.y > ay ? inner.pos : -inner.pos);
    expect(near(cy, 2450, 2 * s)).toBe(true);
    expect(near(inner.width, 900, 2 * s)).toBe(true);
  });

  it('gives a seed point inside every closed room', () => {
    const s = 20, c = house(s);
    const d = detectPlan(c.g, s, c.origin);
    expect(d.rooms.length).toBe(3);
    const areas = d.rooms.map((r) => r.area / 1e6).sort((a, b) => a - b);
    expect(near(areas[2], 5.75 * 7.5, 1.5)).toBe(true);
    for (const r of d.rooms) expect(r.seed.x > 250 && r.seed.x < 9750 && r.seed.y > 250 && r.seed.y < 7750).toBe(true);
  });

  it('works at another resolution and with walls drawn as two thin lines', () => {
    const d1 = detectPlan(house(10).g, 10, house(10).origin);
    expect(d1.walls.length).toBe(6);
    const c = house(20, true);
    const d2 = detectPlan(c.g, 20, c.origin, { outlined: true });
    expect(d2.walls.length).toBeGreaterThanOrEqual(5);
    expect(d2.walls.filter((w) => w.kind === 'exterior').length).toBe(4);
  });

  it('says so when nothing is found, and never invents walls on an empty page', () => {
    const c = canvas(5000, 5000, 20);
    const d = detectPlan(c.g, 20, c.origin);
    expect(d.walls.length).toBe(0);
    expect(d.openings.length).toBe(0);
    expect(d.notes.join(' ')).toContain('לא נמצאו קירות');
  });
});
