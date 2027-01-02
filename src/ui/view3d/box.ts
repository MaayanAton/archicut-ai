// 6.1: where the frame of a picture or a film lies in a 3D view: as large as it fits beside the panel of the studio, or
// above it on a narrow screen.

import type { Box } from '../../film/paint';

const EDGE = 12;

/** view, panel: where they are on the page; low: how much of the view is taken at its bottom, px. In px of the view. */
export function frameBox(view: DOMRect, panel: DOMRect | null | undefined, low: number, aspect: number): Box {
  const W = view.width, H = view.height;
  const fit = (x: number, y: number, w: number, h: number): Box => { const fw = Math.max(40, Math.min(w, h * aspect)), fh = fw / aspect; return { x: x + (w - fw) / 2, y: y + (h - fh) / 2, w: fw, h: fh }; };
  if (!panel?.width) return fit(0, 0, W, H);
  const side = panel.right - view.left, right = fit(side + EDGE, EDGE, W - side - 2 * EDGE, H - low - 2 * EDGE), above = fit(EDGE, EDGE, W - 2 * EDGE, panel.top - view.top - 2 * EDGE);
  return right.w > above.w ? right : above;
}
