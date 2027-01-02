// 6.0: a big sheet (A3–A1) printed at true size on A4 pages that are taped together. Every page shows a window of
// the sheet at 1:1 with an overlap strip, cut lines, registration crosses, its place in the grid (A1, B1…) and a
// 50 mm check bar. A first page shows the whole sheet with the grid of pages.

export interface Tile { r: number; c: number; x0: number; y0: number; label: string; n: number }
export interface TilePlan {
  pageW: number; pageH: number; margin: number; overlap: number;
  /** Usable window of a page (inside the margins) and the step from one page to the next. */
  useW: number; useH: number; stepX: number; stepY: number;
  cols: number; rows: number; tiles: Tile[]; landscape: boolean;
}

const COLS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function plan(paper: { w: number; h: number }, pageW: number, pageH: number, margin: number, overlap: number): TilePlan {
  const useW = pageW - 2 * margin, useH = pageH - 2 * margin - 8; // room for the footer line
  const stepX = useW - overlap, stepY = useH - overlap;
  const cols = Math.max(1, Math.ceil((paper.w - overlap) / stepX - 1e-6)), rows = Math.max(1, Math.ceil((paper.h - overlap) / stepY - 1e-6));
  const tiles: Tile[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) tiles.push({ r, c, x0: c * stepX, y0: r * stepY, label: `${COLS[c] ?? c + 1}${r + 1}`, n: tiles.length + 1 });
  return { pageW, pageH, margin, overlap, useW, useH, stepX, stepY, cols, rows, tiles, landscape: pageW > pageH };
}

/** The pages for a sheet: portrait or landscape A4, whichever needs fewer pages. */
export function planTiles(paper: { w: number; h: number }, margin = 10, overlap = 10): TilePlan {
  const p = plan(paper, 210, 297, margin, overlap), l = plan(paper, 297, 210, margin, overlap);
  return l.tiles.length < p.tiles.length ? l : p;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

type Align = 'right' | 'left' | 'center';
/** Hebrew text as the sheets write it (direction rtl), so the PDF step puts it in visual order. x is the right edge for 'right'. */
export function rtlText(x: number, y: number, s: string, size = 3, align: Align = 'right', bold = false, fill = '#222'): string {
  const anchor = align === 'right' ? 'start' : align === 'left' ? 'end' : 'middle';
  return `<text x="${x}" y="${y}" font-size="${size}" font-family="Rubik" direction="rtl" text-anchor="${anchor}"${bold ? ' font-weight="700"' : ''} fill="${fill}">${esc(s)}</text>`;
}

/** Marks drawn over one page (in page millimetres). */
export function tileMarks(t: TilePlan, tile: Tile, title: string): string {
  const { margin: m, overlap: o, useW, useH, pageW, cols, rows } = t;
  const out: string[] = [];
  const line = (x1: number, y1: number, x2: number, y2: number, w = 0.25, dash = '') => out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#222" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`);
  const text = (x: number, y: number, s: string, size = 3, align: Align = 'center', bold = false) => out.push(rtlText(x, y, s, size, align, bold));
  const cross = (x: number, y: number) => { line(x - 3, y, x + 3, y, 0.2); line(x, y - 3, x, y + 3, 0.2); out.push(`<circle cx="${x}" cy="${y}" r="1.4" fill="none" stroke="#222" stroke-width="0.2"/>`); };
  // corner marks outside the window
  for (const [x, y, sx, sy] of [[m, m, -1, -1], [m + useW, m, 1, -1], [m, m + useH, -1, 1], [m + useW, m + useH, 1, 1]]) { line(x, y + sy * 1, x, y + sy * 6, 0.2); line(x + sx * 1, y, x + sx * 6, y, 0.2); }
  // overlap strips: the right / bottom strip is covered by the next page (shaded); the left / top edge of the
  // next page is its cut line
  if (tile.c < cols - 1) { out.push(`<rect x="${m + useW - o}" y="${m}" width="${o}" height="${useH}" fill="#000" fill-opacity="0.06"/>`); text(m + useW - o / 2, m + useH / 2, 'הדבקה', 2.6); }
  if (tile.r < rows - 1) { out.push(`<rect x="${m}" y="${m + useH - o}" width="${useW}" height="${o}" fill="#000" fill-opacity="0.06"/>`); text(m + useW / 2, m + useH - o / 2 + 1, 'הדבקה', 2.6); }
  if (tile.c > 0) { line(m + o, m - 4, m + o, m + useH + 4, 0.3, '2 1'); text(m + o + 1.5, m - 1.5, '✂ חיתוך', 2.4, 'left'); }
  if (tile.r > 0) { line(m - 4, m + o, m + useW + 4, m + o, 0.3, '2 1'); }
  // registration crosses in every overlap strip (they fall on the same sheet point on both pages)
  for (const f of [0.25, 0.75]) {
    if (tile.c < cols - 1) cross(m + useW - o / 2, m + useH * f);
    if (tile.c > 0) cross(m + o / 2, m + useH * f);
    if (tile.r < rows - 1) cross(m + useW * f, m + useH - o / 2);
    if (tile.r > 0) cross(m + useW * f, m + o / 2);
  }
  // footer: where the page goes, and a check bar for true-size printing
  const fy = m + useH + 5;
  text(pageW - m, fy, `דף ${tile.label} (${tile.n} מתוך ${t.tiles.length}) · ${title}`, 3, 'right', true);
  line(m, fy - 1, m + 50, fy - 1, 0.35); line(m, fy - 2.5, m, fy + 0.5, 0.35); line(m + 50, fy - 2.5, m + 50, fy + 0.5, 0.35);
  text(m + 25, fy + 2.6, '50 מ״מ: הדפסה בגודל אמיתי (100%)', 2.2);
  return out.join('');
}

/** The first page: the whole sheet, scaled to fit, with the grid of pages. */
export function overviewMarks(t: TilePlan, paper: { w: number; h: number }, k: number, ox: number, oy: number): string {
  const out: string[] = [];
  for (const tile of t.tiles) {
    const x = ox + tile.x0 * k, y = oy + tile.y0 * k, w = Math.min(t.useW, paper.w - tile.x0) * k, h = Math.min(t.useH, paper.h - tile.y0) * k;
    out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#c0392b" stroke-width="0.35" stroke-dasharray="1.5 1"/>`);
    out.push(`<text x="${x + w / 2}" y="${y + h / 2 + 2}" font-size="7" font-family="Rubik" font-weight="700" text-anchor="middle" fill="#c0392b" fill-opacity="0.8">${tile.label}</text>`);
  }
  return out.join('');
}
