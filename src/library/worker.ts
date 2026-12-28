// 6.1: unpacks model files away from the page, so that the 3D view keeps moving while furniture comes in.
import { decode, transfers, type Job } from './decode';

const self_ = self as unknown as { onmessage: ((e: MessageEvent<Job>) => void) | null; postMessage(m: unknown, t?: Transferable[]): void };
self_.onmessage = (e) => {
  decode(e.data).then((d) => self_.postMessage(d, transfers(d)), (x: unknown) => self_.postMessage({ id: e.data.id, max: e.data.max, error: String(x) }));
};
