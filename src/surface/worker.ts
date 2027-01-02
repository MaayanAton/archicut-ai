// 6.1: composes and packs the pictures of the finishes away from the page, so that the 3D view keeps moving meanwhile.
import { Painter, transfers, type Job } from './paint';

const self_ = self as unknown as { onmessage: ((e: MessageEvent<{ file: string; data: ArrayBuffer } | { job: Job } | { leaves: [ArrayBuffer, ArrayBuffer]; size: number; first: number; packed: boolean }>) => void) | null; postMessage(m: unknown, t?: Transferable[]): void };
const painter = new Painter();
let last: Promise<void> = Promise.resolve();
self_.onmessage = (e) => {
  const m = e.data;
  if ('file' in m) { painter.files.set(m.file, m.data); return; }
  if ('leaves' in m) {
    // (A small sheet first: it is ready at once, and the trees are not bare until the full one is.)
    const make = (size: number, packed: boolean) => painter.leaves(m.leaves[0], m.leaves[1], size, packed).then((d) => self_.postMessage(d, transfers(d)));
    make(m.first, false).then(() => make(m.size, m.packed)).catch((x: unknown) => self_.postMessage({ id: 0, error: String(x) }));
    return;
  }
  last = last.then(() => painter.paint(m.job)).then((d) => self_.postMessage(d, transfers(d)), (x: unknown) => self_.postMessage({ id: m.job.id, error: String(x) }));
};
