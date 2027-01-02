// 6.1: the lamps outside. Every square of the plan knows which of them reach it. So all the lamps of a garden, a park or
// a street shine at the same time, and a point is lit only by the few that matter there (roomShader.ts reads this).

type V3 = [number, number, number];
/** A lamp: where it is, what it gives off (as the shader gets it), and half its length when it is a strip. */
export interface FieldLamp { x: number; y: number; rgb: V3 | number[]; half?: V3 }

/** Lamps that shine outside at the same time, those that reach one square, and the size of a square, mm. */
export const LAMPS = 255, IN_CELL = 12, CELL = 3000;
/** Most squares; longer strips are cut into pieces of this, mm. */
const SQUARES = 16000;
/** The light of a lamp ends at this × the fourth root of its strength, mm: a street lamp at 17 m, a low one at 12 m. */
export const REACH = 296;
export const reachOf = (rgb: ArrayLike<number>) => REACH * Math.max(rgb[0], rgb[1], rgb[2], 0) ** 0.25;

export interface Field {
  /** Corner of the plan, side of a square, squares along x and y. */
  x: number; y: number; cell: number; w: number; h: number;
  /** Four numbers for each square, three lamps in each (8 bits; 255: none), the strongest first. */
  cells: Float32Array;
}

/** lamps: at most LAMPS of them. null: no lamp shines. */
export function fieldOf(lamps: FieldLamp[]): Field | null {
  const all = lamps.slice(0, LAMPS).map((l) => ({ x: l.x, y: l.y, hx: l.half?.[0] ?? 0, hy: l.half?.[1] ?? 0, r: reachOf(l.rgb), k: Math.max(l.rgb[0], l.rgb[1], l.rgb[2]) }));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of all) if (l.k > 0) {
    const a = Math.abs(l.hx) + l.r, b = Math.abs(l.hy) + l.r;
    x0 = Math.min(x0, l.x - a); x1 = Math.max(x1, l.x + a); y0 = Math.min(y0, l.y - b); y1 = Math.max(y1, l.y + b);
  }
  if (!(x1 > x0)) return null;
  const cell = Math.max(CELL, Math.sqrt(((x1 - x0) * (y1 - y0)) / SQUARES) * 1.01), w = Math.ceil((x1 - x0) / cell), h = Math.ceil((y1 - y0) / cell);
  const near: { i: number; k: number }[][] = Array.from({ length: w * h }, () => []);
  all.forEach((l, i) => {
    if (!(l.k > 0)) return;
    const from = (v: number, o: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor((v - o) / cell)));
    for (let b = from(l.y - Math.abs(l.hy) - l.r, y0, h); b <= from(l.y + Math.abs(l.hy) + l.r, y0, h); b++) for (let a = from(l.x - Math.abs(l.hx) - l.r, x0, w); a <= from(l.x + Math.abs(l.hx) + l.r, x0, w); a++) {
      // How far the square is from the lamp (a strip: from its line; a little less for a slanting one, which does no harm).
      const X = x0 + a * cell, Y = y0 + b * cell, mx = X + cell / 2, my = Y + cell / 2, L2 = l.hx * l.hx + l.hy * l.hy, t = L2 ? Math.max(-1, Math.min(1, ((mx - l.x) * l.hx + (my - l.y) * l.hy) / L2)) : 0;
      let px = l.x + t * l.hx, py = l.y + t * l.hy, d = Math.hypot(Math.max(X - px, 0, px - X - cell), Math.max(Y - py, 0, py - Y - cell));
      if (L2) d = Math.max(0, Math.min(d, Math.hypot(mx - px, my - py) - cell * Math.SQRT1_2));
      if (d >= l.r) continue;
      px = Math.hypot(mx - px, my - py);
      near[b * w + a].push({ i, k: l.k / (px * px + 4e6) });
    }
  });
  const cells = new Float32Array(w * h * 4);
  near.forEach((list, c) => {
    list.sort((p, q) => q.k - p.k);
    for (let n = 0; n < 4; n++) { const at = (j: number) => list[n * 3 + j]?.i ?? 255; cells[c * 4 + n] = at(0) + at(1) * 256 + at(2) * 65536; }
  });
  return { x: x0, y: y0, cell, w, h, cells };
}

/** The lamps that the shader finds for a point (the same rule, for tests). */
export function lampsAt(f: Field, x: number, y: number): number[] {
  const a = Math.floor((x - f.x) / f.cell), b = Math.floor((y - f.y) / f.cell), out: number[] = [];
  if (a < 0 || b < 0 || a >= f.w || b >= f.h) return out;
  for (let i = 0; i < IN_CELL; i++) { const q = (f.cells[(b * f.w + a) * 4 + Math.floor(i / 3)] >> (8 * (i % 3))) & 255; if (q === 255) break; out.push(q); }
  return out;
}
