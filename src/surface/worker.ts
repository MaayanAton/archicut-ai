// 6.1: composes and packs the pictures of the finishes away from the page, so that the 3D view keeps moving meanwhile.
import { Painter, transfers, type Job } from './paint';

const self_ = self as unknown as { onmessage: ((e: MessageEvent<{ file: string; data: ArrayBuffer } | { job: Job } | { leaves: [ArrayBuffer, ArrayBuffer]; size: number; packed: boolean }>) => void) | null; postMessage(m: unknown, t?: Transferable[]): void };
const painter = new Painter();
let last: Promise<void> = Promise.resolve();
self_.onmessage = (e) => {
  const m = e.data;
  if ('file' in m) { painter.files.set(m.file, m.data); return; }
  if ('leaves' in m) { painter.leaves(m.leaves[0], m.leaves[1], m.size, m.packed).then((d) => self_.postMessage(d, transfers(d)), (x: unknown) => self_.postMessage({ id: 0, error: String(x) })); return; }
  last = last.then(() => painter.paint(m.job)).then((d) => self_.postMessage(d, transfers(d)), (x: unknown) => self_.postMessage({ id: m.job.id, error: String(x) }));
};
