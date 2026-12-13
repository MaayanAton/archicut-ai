// 6.0 plan import: a DRAFT of walls, openings and rooms read from a calibrated background image (a scanned or
// exported plan). Local and free: plain image processing in the browser, no service, no AI model.
//
// How it works, in pixels of the image:
//   1. Ink / paper threshold by Otsu's method (dark drawing on light paper).
//   2. Optional "closing" for walls drawn as two thin lines with no fill, so the band between them becomes solid.
//   3. Wall pixels are ink pixels whose run across is a wall thickness and whose run along is long: horizontal walls
//      (thin vertically, long horizontally) and vertical walls. Thin lines (dimensions, hatching, furniture), text and
//      big filled areas drop out.
//   4. Connected pieces become straight segments with a measured thickness; pieces on one line are merged across
//      short gaps. A gap with ink across it is a junction; an empty gap is a door; a gap with a few thin lines is a
//      window.
//   5. Ends are joined to the centre line of a perpendicular wall nearby (corners and T junctions).
//   6. Closed light areas inside the walls give the seed points of rooms.
// Only straight horizontal and vertical walls are found. Every size comes from the image and its calibration;
// nothing is invented, and the result is a draft that must be checked against the plan.

import { type Vec2, v2 } from '../geometry/vec';

export interface Gray { w: number; h: number; px: Uint8Array }

export interface DetectOpts {
  /** Walls drawn as two thin lines without fill (closes the band between them). */
  outlined?: boolean;
  /** Thinnest and thickest wall to look for, mm. */
  minT?: number;
  maxT?: number;
  /** Shortest wall piece, mm. */
  minLen?: number;
  /** Longest gap that is still an opening in one wall (longer gaps leave two walls), mm. */
  maxGap?: number;
}

export interface DraftWall { a: Vec2; b: Vec2; t: number; kind: 'exterior' | 'interior' }
export interface DraftOpening { wall: number; pos: number; width: number; kind: 'door' | 'window' }
export interface DraftRoom { seed: Vec2; area: number }
export interface PlanDraft { walls: DraftWall[]; openings: DraftOpening[]; rooms: DraftRoom[]; threshold: number; inkShare: number; notes: string[] }

/** Otsu's threshold of a grey image (0 black … 255 white). */
export function otsu(px: Uint8Array): number {
  const hist = new Float64Array(256);
  for (let i = 0; i < px.length; i++) hist[px[i]]++;
  const n = px.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, th = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = n - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; th = t; }
  }
  return th;
}

/** Square dilation (op 'max') or erosion (op 'min') of a 0/1 mask with radius r, via a summed-area table. */
function morph(m: Uint8Array, w: number, h: number, r: number, op: 'max' | 'min'): Uint8Array {
  const S = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += m[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row; }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const s = S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0];
      out[y * w + x] = op === 'max' ? (s > 0 ? 1 : 0) : (s === (y1 - y0) * (x1 - x0) ? 1 : 0);
    }
  }
  return out;
}

/** Length of the horizontal (dir 'h') or vertical run of ink through every pixel. */
function runs(m: Uint8Array, w: number, h: number, dir: 'h' | 'v'): Uint16Array {
  const out = new Uint16Array(w * h);
  const [outer, inner] = dir === 'h' ? [h, w] : [w, h];
  const at = dir === 'h' ? (o: number, i: number) => o * w + i : (o: number, i: number) => i * w + o;
  for (let o = 0; o < outer; o++) {
    let i = 0;
    while (i < inner) {
      if (!m[at(o, i)]) { i++; continue; }
      let j = i;
      while (j < inner && m[at(o, j)]) j++;
      const len = Math.min(j - i, 65535);
      for (let k = i; k < j; k++) out[at(o, k)] = len;
      i = j;
    }
  }
  return out;
}

interface Seg { dir: 'h' | 'v'; c: number; s0: number; s1: number; t: number }

/** Connected pieces of a mask as straight segments along dir, with their mean thickness. */
function pieces(m: Uint8Array, w: number, h: number, dir: 'h' | 'v', lenMin: number, tMin: number, tMax: number): Seg[] {
  const lab = new Int32Array(w * h);
  const out: Seg[] = [];
  const stack: number[] = [];
  let id = 0;
  for (let i0 = 0; i0 < m.length; i0++) {
    if (!m[i0] || lab[i0]) continue;
    id++;
    let n = 0, minX = w, maxX = 0, minY = h, maxY = 0, sx = 0, sy = 0;
    stack.push(i0); lab[i0] = id;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w, y = (i - x) / w;
      n++; sx += x; sy += y;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (x > 0 && m[i - 1] && !lab[i - 1]) { lab[i - 1] = id; stack.push(i - 1); }
      if (x < w - 1 && m[i + 1] && !lab[i + 1]) { lab[i + 1] = id; stack.push(i + 1); }
      if (y > 0 && m[i - w] && !lab[i - w]) { lab[i - w] = id; stack.push(i - w); }
      if (y < h - 1 && m[i + w] && !lab[i + w]) { lab[i + w] = id; stack.push(i + w); }
    }
    const len = dir === 'h' ? maxX - minX + 1 : maxY - minY + 1;
    const t = n / len;
    if (len < lenMin || t < tMin || t > tMax) continue;
    out.push(dir === 'h' ? { dir, c: sy / n + 0.5, s0: minX, s1: maxX + 1, t } : { dir, c: sx / n + 0.5, s0: minY, s1: maxY + 1, t });
  }
  return out;
}

/**
 * Reads a draft of the plan from the image. mmPerPx is the calibration of THIS image (after any scaling), origin the
 * world position of the image's bottom-left corner. World = origin + (x·s, H − y·s).
 */
export function detectPlan(g: Gray, mmPerPx: number, origin: Vec2, o: DetectOpts = {}): PlanDraft {
  const { w, h, px } = g;
  const s = mmPerPx;
  const notes: string[] = [];
  const minT = o.minT ?? 60, maxT = o.maxT ?? 650, minLen = o.minLen ?? 200, maxGap = o.maxGap ?? 3200;
  const tMin = Math.max(2, minT / s), tMax = Math.max(tMin + 1, maxT / s), lenMin = Math.max(6, minLen / s);
  const th = otsu(px);
  let ink: Uint8Array = new Uint8Array(w * h);
  let nInk = 0;
  for (let i = 0; i < px.length; i++) if (px[i] <= th) { ink[i] = 1; nInk++; }
  const inkShare = nInk / (w * h);
  if (inkShare > 0.5) notes.push('רוב התמונה כהה. הזיהוי מצפה לשרטוט כהה על נייר בהיר.');
  if (o.outlined) {
    const r = Math.max(1, Math.round(Math.min(maxT, 350) / 2 / s));
    ink = morph(morph(ink, w, h, r, 'max'), w, h, r, 'min');
  }
  const hr = runs(ink, w, h, 'h'), vr = runs(ink, w, h, 'v');
  const H = new Uint8Array(w * h), V = new Uint8Array(w * h);
  for (let i = 0; i < ink.length; i++) {
    if (!ink[i]) continue;
    if (vr[i] >= tMin && vr[i] <= tMax && hr[i] >= lenMin) H[i] = 1;
    if (hr[i] >= tMin && hr[i] <= tMax && vr[i] >= lenMin) V[i] = 1;
  }
  let segs = [...pieces(H, w, h, 'h', lenMin, tMin, tMax), ...pieces(V, w, h, 'v', lenMin, tMin, tMax)];

  // ---- merge pieces on one line; gaps become junctions or openings ----
  const inkAt = (x: number, y: number) => { const xi = Math.round(x), yi = Math.round(y); return xi >= 0 && yi >= 0 && xi < w && yi < h ? ink[yi * w + xi] : 0; };
  /** Share of ink in the band of a gap (thin glazing lines → window; empty → door). */
  const gapInk = (dir: 'h' | 'v', c: number, a: number, b: number, half: number) => {
    let n = 0, k = 0;
    for (let u = Math.ceil(a); u < b; u++) for (let v = Math.round(c - half); v <= Math.round(c + half); v++) { n++; k += dir === 'h' ? inkAt(u, v) : inkAt(v, u); }
    return n ? k / n : 0;
  };
  const jt = Math.max(2, 80 / s);
  const merged: (Seg & { gaps: { a: number; b: number; kind: 'door' | 'window' }[]; joins: number; kept?: boolean })[] = [];
  for (const dir of ['h', 'v'] as const) {
    const list = segs.filter((q) => q.dir === dir).sort((p, q) => p.c - q.c || p.s0 - q.s0);
    const used = new Set<Seg>();
    for (const q of list) {
      if (used.has(q)) continue;
      const line = list.filter((r) => !used.has(r) && Math.abs(r.c - q.c) <= Math.max(r.t, q.t) / 2 && r.t / q.t > 0.55 && r.t / q.t < 1.8).sort((p, r) => p.s0 - r.s0);
      let cur: (typeof merged)[number] | null = null;
      for (const r of line) {
        used.add(r);
        if (cur && r.s0 - cur.s1 <= maxGap / s) {
          const a = cur.s1, b = r.s0, L = cur.s1 - cur.s0 + r.s1 - r.s0;
          if (b > a && (b - a) * s >= 450) {
            const c = (cur.c * (cur.s1 - cur.s0) + r.c * (r.s1 - r.s0)) / L, half = Math.max(cur.t, r.t) / 2;
            // a perpendicular wall meeting the line inside the gap makes it a junction, not an opening
            const junction = segs.some((p) => p.dir !== dir && p.c + p.t / 2 >= a - 1 && p.c - p.t / 2 <= b + 1 && Math.min(Math.abs(p.s0 - c), Math.abs(p.s1 - c), p.s0 <= c && p.s1 >= c ? 0 : Infinity) <= half + jt);
            if (!junction) cur.gaps.push({ a, b, kind: gapInk(dir, c, a + 1, b - 1, half - 1) > 0.06 ? 'window' : 'door' });
          }
          cur.c = (cur.c * (cur.s1 - cur.s0) + r.c * (r.s1 - r.s0)) / L;
          cur.t = (cur.t * (cur.s1 - cur.s0) + r.t * (r.s1 - r.s0)) / L;
          cur.s1 = Math.max(cur.s1, r.s1);
        } else {
          cur = { ...r, gaps: [], joins: 0 };
          merged.push(cur);
        }
      }
    }
  }
  segs = merged;

  // ---- join ends to the centre line of a perpendicular wall nearby ----
  const tol = Math.max(2, 120 / s);
  for (const q of merged) {
    for (const end of ['s0', 's1'] as const) {
      const at = q[end];
      let best: (typeof merged)[number] | null = null, bd = Infinity;
      for (const p of merged) {
        if (p.dir === q.dir) continue;
        const d = Math.abs(p.c - at);
        if (d > p.t / 2 + q.t / 2 + tol || d >= bd) continue;
        if (q.c < p.s0 - q.t / 2 - tol || q.c > p.s1 + q.t / 2 + tol) continue;
        // only toward the outside of the piece: never cut a wall short
        if ((end === 's0' && p.c > q.s0 + q.t) || (end === 's1' && p.c < q.s1 - q.t)) continue;
        best = p; bd = d;
      }
      if (!best) continue;
      q.joins++; best.joins++;
      q[end] = best.c;
      if (q.c < best.s0) best.s0 = q.c;
      if (q.c > best.s1) best.s1 = q.c;
    }
  }

  // ---- to world ----
  const Hmm = h * s;
  const W = (x: number, y: number) => v2(Math.round((origin.x + x * s) / 10) * 10, Math.round((origin.y + Hmm - y * s) / 10) * 10);
  const walls: DraftWall[] = [], openings: DraftOpening[] = [];
  for (const q of merged) {
    const a = q.dir === 'h' ? W(q.s0, q.c) : W(q.c, q.s1), b = q.dir === 'h' ? W(q.s1, q.c) : W(q.c, q.s0);
    const t = Math.max(50, Math.round((q.t * s) / 10) * 10);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    // a short piece that meets no other wall is a mark, a letter or a symbol, not a wall
    if (len < minLen || (!q.joins && len < 1000)) continue;
    q.kept = true;
    const wi = walls.length;
    walls.push({ a, b, t, kind: t >= 200 ? 'exterior' : 'interior' });
    for (const gp of q.gaps) {
      // distance from a along the wall: a is the left end (h) or the bottom end (v, image y grows downward)
      const mid = q.dir === 'h' ? ((gp.a + gp.b) / 2 - q.s0) * s : (q.s1 - (gp.a + gp.b) / 2) * s;
      const width = Math.round(((gp.b - gp.a) * s) / 10) * 10;
      if (mid - width / 2 < 0 || mid + width / 2 > len) continue;
      openings.push({ wall: wi, pos: Math.round(mid / 10) * 10, width, kind: gp.kind });
    }
  }

  // ---- rooms: light areas closed by the draft walls ----
  const bar = new Uint8Array(w * h);
  for (const q of merged) {
    if (!q.kept) continue;
    const half = q.t / 2 + 1;
    const [x0, x1, y0, y1] = q.dir === 'h' ? [q.s0 - half, q.s1 + half, q.c - half, q.c + half] : [q.c - half, q.c + half, q.s0 - half, q.s1 + half];
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(h, Math.ceil(y1)); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(w, Math.ceil(x1)); x++) bar[y * w + x] = 1;
  }
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const flood = (i0: number, keep?: number[]) => {
    stack.push(i0); seen[i0] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      keep?.push(i);
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !bar[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
    }
  };
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const i = y * w + x; if (!bar[i] && !seen[i]) flood(i); }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const i = y * w + x; if (!bar[i] && !seen[i]) flood(i); }
  const rooms: DraftRoom[] = [];
  const minRoom = 1.5e6 / (s * s);
  for (let i0 = 0; i0 < w * h; i0++) {
    if (bar[i0] || seen[i0]) continue;
    const pts: number[] = [];
    flood(i0, pts);
    if (pts.length < minRoom) continue;
    let cx = 0, cy = 0;
    for (const i of pts) { cx += i % w; cy += Math.floor(i / w); }
    cx /= pts.length; cy /= pts.length;
    // a pixel of the area nearest to its centre (an L-shaped room's centre can lie outside it)
    let bi = pts[0], bd = Infinity;
    for (const i of pts) { const d = (i % w - cx) ** 2 + (Math.floor(i / w) - cy) ** 2; if (d < bd) { bd = d; bi = i; } }
    rooms.push({ seed: W(bi % w, Math.floor(bi / w)), area: Math.round(pts.length * s * s) });
  }
  if (!walls.length) notes.push('לא נמצאו קירות. כדאי לבדוק את הכיול, לנסות את האפשרות "קירות בשני קווים", או לסובב את התוכנית כך שהקירות יהיו ישרים.');
  return { walls, openings, rooms, threshold: th, inkShare, notes };
}
