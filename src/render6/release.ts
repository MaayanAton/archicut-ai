// 6.1: materials, pictures and shapes that are kept ready for the next view remember every view that has drawn them, so
// that they can tell it when they are thrown away. Through them a closed view would stay in memory for good (about 7 MB
// each time the 3D view was opened). So when the last open view closes, everything it has drawn is told to let go of it.
// The things themselves stay ready: the next view brings them to the graphics card again, as it would have to anyway.

import { EventDispatcher, type Object3D } from 'three';

type Target = EventDispatcher<{ dispose: object }>;
let open = 0;
let drawn: WeakRef<Target>[] = [];
const known = new WeakSet<object>();

const listen = EventDispatcher.prototype.addEventListener;
EventDispatcher.prototype.addEventListener = function (this: Target, type: 'dispose', fn: never) {
  if (type === 'dispose' && open && !known.has(this)) { known.add(this); drawn.push(new WeakRef(this)); }
  listen.call(this, type as never, fn);
} as typeof listen;

/** To be called when a view (or a renderer for one picture) has been made; the answer is called when it closes, before its renderer is disposed of. */
export function viewOpened(): () => void {
  open++;
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    // (Another view may still be drawing the same things.)
    if (--open) return;
    const all = drawn; drawn = [];
    for (const r of all) { const t = r.deref(); if (t) { known.delete(t); t.dispatchEvent({ type: 'dispose' }); } }
  };
}

const stored = new WeakSet<Object3D>();
/** Marks a finished group that is kept for the next view. */
export const stays = <T extends Object3D>(g: T): T => { stored.add(g); return g; };
/** Takes the scene of a closed view apart. A kept group stays whole, and no longer knows the scene it stood in: otherwise it would hold on to all of it. */
export function takeApart(o: Object3D): void {
  for (const c of o.children.splice(0)) { c.parent = null; if (!stored.has(c)) takeApart(c); }
}
