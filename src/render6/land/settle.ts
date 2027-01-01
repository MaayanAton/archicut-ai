// 6.1: where the houses of a landscape stand: in rows along the streets of a suburb or of a city (the streets that
// native/land.c draws), in villages on the hills, and as single farms. Plain numbers in metres, u along the main view.

import { rng } from '../noise';

export type Layout = 'suburb' | 'city' | 'village' | 'farm';
/** A kind of house as its place sees it: its size on the ground, and how often it is taken. tall: a tower. */
export interface Plan { w: number; d: number; share: number; tall?: boolean }
export interface Home {
  u: number; v: number; /** Height of the ground at its middle. */ h: number; /** Its front looks to -y of its own frame. */ turn: number; kind: number;
  bright: number; warm: number; seed: number; r: number; /** Slope of the ground. */ du: number; dv: number;
}
export interface Ground {
  /** The houses begin and end at these distances. */
  r0: number; r1: number;
  /** About how many, in villages and farms. */
  many: number; seed: number;
  /** Height, steepness, rock, wood, bare ground of places (Land.places). */
  places: (uv: number[]) => ArrayLike<number>;
  heightAt: (u: number, v: number) => number;
  water: number | null;
  where?: (u: number, v: number, h: number) => boolean;
}

/** Distance of the streets, and the width of a street with its sidewalks (native/land.c, URBAN and NEIGHBORHOOD). */
export const STREETS: Partial<Record<Layout, number>> = { suburb: 70, city: 120 };
export const STREET = 10.8;

const choose = (k: Plan[], x: number, ok: (p: Plan) => boolean): number => {
  const total = k.reduce((a, p) => a + (ok(p) ? p.share : 0), 0);
  let s = total * x, last = 0;
  for (let i = 0; i < k.length; i++) { if (!ok(k[i])) continue; last = i; s -= k[i].share; if (s <= 0) return i; }
  return last;
};

/** The houses of a landscape, the nearest first. */
export function settle(layout: Layout, kinds: Plan[], o: Ground): Home[] {
  const out: Home[] = [], cells = new Map<string, Home[]>(), C = 40;
  const near = (u: number, v: number, kind: number) => {
    const a = Math.floor(u / C), b = Math.floor(v / C), R = Math.hypot(kinds[kind].w, kinds[kind].d) / 2;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of cells.get(`${a + i},${b + j}`) ?? []) if (Math.hypot(q.u - u, q.v - v) < R + Math.hypot(kinds[q.kind].w, kinds[q.kind].d) / 2) return true;
    return false;
  };
  const put = (u: number, v: number, kind: number, turn: number, R: () => number) => {
    const k = kinds[kind], r = Math.hypot(u, v), half = Math.hypot(k.w, k.d) / 2;
    if (r - half < o.r0) return;
    const e = half * 0.7, a = o.heightAt(u + e, v), b = o.heightAt(u - e, v), c = o.heightAt(u, v + e), d = o.heightAt(u, v - e);
    const q: Home = { u, v, h: (a + b + c + d) / 4, turn, kind, bright: 0.9 + 0.2 * R(), warm: (R() - 0.5) * 0.12, seed: R(), r, du: (a - b) / (2 * e), dv: (c - d) / (2 * e) };
    out.push(q);
    const key = `${Math.floor(u / C)},${Math.floor(v / C)}`, l = cells.get(key);
    if (l) l.push(q); else cells.set(key, [q]);
  };

  const G = STREETS[layout];
  if (G) {
    const N = Math.ceil(o.r1 / G) + 1, side = G - STREET;
    for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) {
      const x0 = i * G + STREET, y0 = j * G + STREET, cu = x0 + side / 2, cv = y0 + side / 2, r = Math.hypot(cu, cv);
      if (r > o.r1 || r + side < o.r0) continue;
      const R = rng(((o.seed * 7919 + i * 73856093 + j * 19349663) >>> 0) + 1), what = R(), thin = Math.min(1, 1 - 0.75 * Math.max(0, r / o.r1 - 0.6) / 0.4);
      // Some blocks are a small park.
      if (what < 0.05) { R(); continue; }
      const across = R() < 0.5, tall = layout === 'city' && R() < 0.14 + 0.3 * Math.min(1, Math.max(0, (r - 300) / 900));
      /** A place in the block: a along its streets, b from the street in front of a row. */
      const row = (s: 0 | 1, a: number, b: number, kind: number) => {
        const along = a, deep = s ? side - b : b, u = across ? x0 + deep : x0 + along, v = across ? y0 + along : y0 + deep;
        put(u, v, kind, across ? (s ? Math.PI / 2 : -Math.PI / 2) : s ? Math.PI : 0, R);
      };
      for (const s of [0, 1] as const) {
        const n = layout === 'suburb' ? 3 : tall ? 2 : 4, lot = side / n;
        for (let k = 0; k < n; k++) {
          const pass = R() > thin * (layout === 'suburb' ? 0.95 : tall ? 0.9 : 0.93), kind = choose(kinds, R(), (p) => !!p.tall === tall && p.w < lot - 2), p = kinds[kind], free = (lot - p.w) / 2 - 1;
          const back = (layout === 'suburb' ? 4 + 2.5 * R() : tall ? 10 + 8 * R() : 3.5) + p.d / 2, a = (k + 0.5) * lot + (R() - 0.5) * 1.4 * Math.max(0, Math.min(3, free));
          if (!pass) row(s, a, back, kind); else R();
        }
      }
    }
    return out.sort((a, b) => a.r - b.r);
  }

  // Villages and farms: good places first, then the houses around them.
  const R = rng(o.seed * 13 + 5), wanted = Math.max(0, Math.round(o.many));
  if (!wanted) return out;
  const good = (uv: number[]) => { const q = o.places(uv), ok: boolean[] = []; for (let i = 0; i * 2 < uv.length; i++) ok.push(q[i * 5 + 1] < 0.36 && q[i * 5 + 2] < 0.3 && q[i * 5 + 3] < 0.6 && q[i * 5 + 4] < 0.5 && (o.water === null || q[i * 5] > o.water + 1.5) && (!o.where || o.where(uv[i * 2], uv[i * 2 + 1], q[i * 5]))); return ok; };
  const size = layout === 'farm' ? 1.6 : 22, middles: [number, number][] = [], many = Math.ceil(wanted / size), gap = layout === 'farm' ? 90 : 230, tries: number[] = [];
  for (let i = 0; i < many * 14 + 20; i++) { const a = R() * Math.PI * 2, d = o.r0 * Math.pow(o.r1 / o.r0, R()); tries.push(Math.cos(a) * d, Math.sin(a) * d); }
  for (const [i, ok] of good(tries).entries()) { const u = tries[i * 2], v = tries[i * 2 + 1]; if (ok && middles.length < many && middles.every(([x, y]) => Math.hypot(x - u, y - v) > gap)) middles.push([u, v]); }
  for (const [cu, cv] of middles) {
    const n = layout === 'farm' ? 1 + Math.floor(R() * 2.2) : Math.round(size * (0.5 + R())), uv: number[] = [], phase = R() * 6.28;
    for (let i = 0; i < n * 2; i++) { const a = phase + i * 2.39996, d = layout === 'farm' ? i * 21 : 10.5 * Math.sqrt(i) * (1.15 + 0.35 * R()); uv.push(cu + Math.cos(a) * d, cv + Math.sin(a) * d); }
    const ok = good(uv);
    for (let i = 0, left = n; i < ok.length && left > 0; i++) {
      const u = uv[i * 2], v = uv[i * 2 + 1], kind = choose(kinds, R(), () => true);
      if (!ok[i] || near(u, v, kind)) continue;
      // They look down the hill; on flat ground to the middle of the village.
      const e = 8, du = o.heightAt(u + e, v) - o.heightAt(u - e, v), dv = o.heightAt(u, v + e) - o.heightAt(u, v - e), flat = Math.hypot(du, dv) / (2 * e) < 0.03, x = flat ? cu - u : -du, y = flat ? cv - v : -dv;
      put(u, v, kind, Math.atan2(x, -y) + (R() - 0.5) * 0.35, R);
      left--;
    }
  }
  return out.sort((a, b) => a.r - b.r);
}

/** Whether a place is on a house or closer than `gap` metres to it. */
export function builtUp(homes: Home[], kinds: Plan[]): (u: number, v: number, gap: number) => boolean {
  const C = 40, cells = new Map<string, Home[]>();
  for (const q of homes) { const key = `${Math.floor(q.u / C)},${Math.floor(q.v / C)}`, l = cells.get(key); if (l) l.push(q); else cells.set(key, [q]); }
  return (u, v, gap) => {
    const a = Math.floor(u / C), b = Math.floor(v / C);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of cells.get(`${a + i},${b + j}`) ?? []) {
      const x = u - q.u, y = v - q.v, c = Math.cos(q.turn), s = Math.sin(q.turn), k = kinds[q.kind];
      if (Math.abs(x * c + y * s) < k.w / 2 + gap && Math.abs(y * c - x * s) < k.d / 2 + gap) return true;
    }
    return false;
  };
}
