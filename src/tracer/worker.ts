// 6.1: one thread of the professional render. Every worker holds its own copy of the scene and answers two kinds of
// orders: light samples for a tile, and (at the end) the cleaning of a tile.

import { TraceCore, type TraceCamera, type TraceScene } from './core';
import { Denoiser } from './denoise';

export type Order =
  | { t: 'scene'; scene: TraceScene; clamp: number; depth: number; seed: number; cell: number }
  | { t: 'camera'; camera: TraceCamera; train: number }
  | { t: 'tile'; id: number; x: number; y: number; w: number; h: number; s0: number; n: number; skip: Uint8Array | null }
  | { t: 'weights'; data: Uint8Array }
  | { t: 'clean'; id: number; px: Float32Array; w: number; h: number; scale: number };
export type Answer =
  | { t: 'ready'; bytes: number }
  | { t: 'done'; id: number; px: Float32Array; ms: number }
  | { t: 'failed'; id: number; message: string };

/** The work of a thread; `send` gives answers back (with the arrays that move along). */
export function makeThread(send: (a: Answer, move?: Transferable[]) => void): (o: Order) => Promise<void> {
  let core: TraceCore | null = null, cleaner: Denoiser | null = null, seed = 0, trained = 0, last: Promise<void> = Promise.resolve();
  const work = async (o: Order) => {
    const id = 'id' in o ? o.id : -1;
    try {
      if (o.t === 'scene') {
        core = await TraceCore.create(o.scene);
        core.options(o.clamp, o.depth, 1);
        core.cache(o.cell);
        seed = o.seed;
        send({ t: 'ready', bytes: core.stats.bytes });
      } else if (o.t === 'camera') {
        core!.camera(o.camera);
        // Every thread learns the bounced light from paths of its own, so their small errors differ and even out.
        if (o.train) { core!.train(seed * 0x1000000 + trained, o.train); trained += o.train; }
      } else if (o.t === 'tile') {
        const t0 = performance.now(), px = core!.tile(o.x, o.y, o.w, o.h, o.s0, o.n, o.skip);
        send({ t: 'done', id, px, ms: performance.now() - t0 }, [px.buffer as ArrayBuffer]);
      } else if (o.t === 'weights') cleaner = await Denoiser.create(o.data);
      else {
        const t0 = performance.now(), px = cleaner!.clean(o.px, o.w, o.h, o.scale);
        send({ t: 'done', id, px, ms: performance.now() - t0 }, [px.buffer as ArrayBuffer]);
      }
    } catch (e) { send({ t: 'failed', id, message: e instanceof Error ? e.message : String(e) }); }
  };
  // One order after the other, also when an order has to wait for something.
  return (o) => (last = last.then(() => work(o)));
}

// Inside a worker there is no window; the tests use makeThread() directly.
if (typeof window === 'undefined' && typeof self !== 'undefined' && 'importScripts' in self) {
  const post = self.postMessage.bind(self) as (m: Answer, t: Transferable[]) => void;
  const thread = makeThread((a, move) => post(a, move ?? []));
  self.onmessage = (e: MessageEvent<Order>) => { void thread(e.data); };
}
