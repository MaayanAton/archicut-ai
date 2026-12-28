// 6.1: computes the full pictures of a landscape away from the page.
import { Land, type LandShape } from './land';

const self_ = self as unknown as { onmessage: ((e: MessageEvent<{ shape: LandShape; w: number; h: number }>) => void) | null; postMessage(m: unknown, t?: Transferable[]): void };
self_.onmessage = (e) => {
  const { shape, w, h } = e.data;
  try { const p = new Land(shape).pictures(w, h); self_.postMessage(p, [p.col.buffer, p.kind.buffer, p.slope.buffer]); } catch (x) { self_.postMessage({ error: String(x) }); }
};
