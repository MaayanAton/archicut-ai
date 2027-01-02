// 6.1: how roof coverings are made: the cross-section of one tile, the lower edge that lies on the course below, how the
// courses are laid and what closes the ridge and the edges. The composed pictures (surface/compose.ts) and the real tiles
// in 3D (render6/roof/cover.ts) are both made from these shapes. Heights in mm; places over the width of a tile are 0…1.

export type RoofKind = 'marseille' | 'pantile' | 'mission' | 'flat' | 'slate' | 'shingle' | 'seam';

export interface TileShape {
  /** Height of the surface over the width of a tile. */
  at(u: number): number;
  /** Its lowest and highest places. */
  lo: number; hi: number;
  /** Where the cross-section turns, from the simplest drawing of it to the finest. */
  us: [number[], number[], number[]];
  /** How far the lower edge stands over the course below. */
  nose: number;
  /** Every second course is moved by half a tile. */
  half: boolean;
  /** Half-round tiles over the ridge and the edges, or folded strips. */
  cap: 'round' | 'wings';
  /** How far the lowest course reaches past the edge of the roof. */
  over: number;
  /** Differences between the tiles: brightness and warmth; and uneven laying, mm. */
  tone: number; warm: number; loose: number;
}

const bump = (u: number, c: number, w: number, h: number) => { const t = (u - c) / w; return Math.abs(t) < 1 ? h * Math.cos((t * Math.PI) / 2) ** 2 : 0; };
const arch = (u: number, a: number, b: number, h: number) => { const t = (2 * u - a - b) / (b - a); return h * Math.sqrt(Math.max(0, 1 - t * t)); };
/** Places on an arch from a to b, closer together where it is steep. */
const round = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * (1 - Math.cos((i / n) * Math.PI))) / 2);
const joined = (...l: number[][]) => [...new Set(l.flat().map((v) => Math.round(v * 1e4) / 1e4))].sort((x, y) => x - y);
const shape = (o: Omit<TileShape, 'lo' | 'hi'>): TileShape => { const h = Array.from({ length: 201 }, (_, i) => o.at(i / 200)); return { ...o, lo: Math.min(...h), hi: Math.max(...h) }; };
/** A flat piece with a fine groove along its sides. */
const plate = (drop: number, w: number) => ({ at: (u: number) => (u < w || u > 1 - w ? -drop * (1 - Math.min(u, 1 - u) / w) : 0), us: [[0, w, 1 - w, 1], [0, w, 1 - w, 1], [0, w, 0.5, 1 - w, 1]] as [number[], number[], number[]] });

export const TILE: Record<RoofKind, TileShape> = {
  // The common red tile of the coast: a roll that locks into the neighbour, a rib in the middle, two shallow troughs.
  marseille: shape({
    at: (u) => bump(u, 0.075, 0.08, 23) + bump(u, 0.54, 0.075, 17) + bump(u, 0.97, 0.06, 5),
    us: [[0, 0.035, 0.075, 0.115, 0.155, 0.465, 0.54, 0.615, 1], [0, 0.03, 0.055, 0.075, 0.095, 0.12, 0.155, 0.465, 0.505, 0.54, 0.575, 0.615, 0.91, 1], joined(round(0, 0.155, 9), [0.31], round(0.465, 0.615, 8), [0.76, 0.91, 0.94, 0.97, 1])],
    nose: 24, half: false, cap: 'round', over: 45, tone: 0.13, warm: 0.035, loose: 1.2,
  }),
  pantile: shape({
    at: (u) => (u < 0.46 ? 40 * Math.sin((Math.PI * u) / 0.46) ** 0.85 : -7 * Math.sin((Math.PI * (u - 0.46)) / 0.54)),
    us: [joined(round(0, 0.46, 6), [0.6, 0.8, 1]), joined(round(0, 0.46, 8), [0.55, 0.66, 0.8, 0.92, 1]), joined(round(0, 0.46, 13), round(0.46, 1, 9))],
    nose: 20, half: false, cap: 'round', over: 45, tone: 0.14, warm: 0.04, loose: 1.5,
  }),
  // Half-round tiles, over and under.
  mission: shape({
    at: (u) => (u < 0.6 ? arch(u, 0, 0.6, 66) : -arch(u, 0.6, 1, 24)),
    us: [joined(round(0, 0.6, 7), round(0.6, 1, 3)), joined(round(0, 0.6, 9), round(0.6, 1, 5)), joined(round(0, 0.6, 15), round(0.6, 1, 9))],
    nose: 18, half: false, cap: 'round', over: 55, tone: 0.2, warm: 0.06, loose: 4,
  }),
  flat: shape({ ...plate(6, 0.012), nose: 26, half: true, cap: 'wings', over: 45, tone: 0.05, warm: 0.008, loose: 0.8 }),
  slate: shape({ ...plate(6, 0.014), nose: 9, half: true, cap: 'wings', over: 40, tone: 0.16, warm: 0.02, loose: 2.2 }),
  shingle: shape({ ...plate(4, 0.012), nose: 5, half: true, cap: 'wings', over: 20, tone: 0.17, warm: 0.02, loose: 0 }),
  // Long metal sheets with a standing seam between them.
  seam: shape({ at: (u) => (u < 0.012 || u > 0.988 ? 26 : 0), us: [[0, 0.012, 0.014, 0.986, 0.988, 1], [0, 0.012, 0.014, 0.986, 0.988, 1], [0, 0.0115, 0.014, 0.35, 0.65, 0.986, 0.9885, 1]], nose: 0, half: false, cap: 'wings', over: 35, tone: 0.012, warm: 0, loose: 0 }),
};

/** The kind of tiles of a covering of the catalogue (its material and its pattern have the same name). */
export function roofKind(name: string | undefined): RoofKind | undefined {
  const k = name?.startsWith('roof-') ? name.slice(5) : '';
  return Object.hasOwn(TILE, k) ? (k as RoofKind) : undefined;
}

/** In a picture: the height of a tile at u (over its width) and v (0 at its lower edge, 1 where the next course covers it), and how much light reaches it there. */
export function tileForm(kind: RoofKind, u: number, v: number, th: number): { h: number; light: number } {
  const T = TILE[kind], h = T.at(u) + T.nose * (1 - v), deep = (T.hi - T.at(u)) / Math.max(20, T.hi - T.lo), under = kind === 'seam' ? 0 : Math.max(0, 1 - ((1 - v) * th) / Math.max(12, T.nose * 1.6));
  return { h, light: (1 - 0.22 * Math.min(1, deep) * Math.min(1, (T.hi - T.lo) / 30)) * (1 - 0.5 * under) };
}
