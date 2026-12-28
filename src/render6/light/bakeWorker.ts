// 6.1: one thread that works out the light in the rooms (see baker.ts). It holds a copy of the building and answers for
// points in space.

import { TraceCore, type TraceScene } from '../../tracer/core';

export type BakeLight = Pick<TraceScene, 'lamps' | 'env' | 'sun'>;
export type BakeOrder =
  | { t: 'scene'; scene: TraceScene }
  | { t: 'light'; light: BakeLight }
  | { t: 'above'; id: number; pts: Float32Array; none: number }
  | { t: 'bake'; id: number; pts: Float32Array; s0: number; n: number };
export type BakeAnswer = { t: 'done'; id: number; out: Float32Array; ms: number } | { t: 'failed'; id: number; message: string };

/** Size of the cells in which the light of the surfaces is remembered, mm (not larger than an outer wall is thick). */
const CELL = 200;

export function makeBakeThread(send: (a: BakeAnswer, move?: Transferable[]) => void): (o: BakeOrder) => Promise<void> {
  let core: TraceCore | null = null, last: Promise<void> = Promise.resolve();
  const work = async (o: BakeOrder) => {
    const id = 'id' in o ? o.id : -1, t0 = performance.now();
    try {
      if (o.t === 'scene') { core = null; core = await TraceCore.create(o.scene); core.options(400, 8, 1); core.cache(CELL); }
      else if (o.t === 'light') { core!.relight(o.light); core!.cache(CELL); }
      else {
        const out = o.t === 'above' ? core!.above(o.pts, o.none) : core!.bake(o.pts, o.s0, o.n, 77);
        send({ t: 'done', id, out, ms: performance.now() - t0 }, [out.buffer as ArrayBuffer]);
      }
    } catch (e) { send({ t: 'failed', id, message: e instanceof Error ? e.message : String(e) }); }
  };
  return (o) => (last = last.then(() => work(o)));
}

if (typeof window === 'undefined' && typeof self !== 'undefined' && 'importScripts' in self) {
  const post = self.postMessage.bind(self) as (m: BakeAnswer, t: Transferable[]) => void;
  const thread = makeBakeThread((a, move) => post(a, move ?? []));
  self.onmessage = (e: MessageEvent<BakeOrder>) => { void thread(e.data); };
}
