// 6.1: short breaks in long work, in which the page answers the person. A tab that is not seen (another one is open, or
// Chrome lies behind another program) runs its timers only once a second, and after some minutes once a minute: work with
// many breaks would hardly go on. There a message to oneself does the same, and nobody slows it down.

const waiting: (() => void)[] = [];
let port: MessagePort | null = null;
const unseen = () => typeof document !== 'undefined' && document.hidden;

/** Everything else that waits has its turn first. */
export function turn(): Promise<void> {
  if (!port) { const c = new MessageChannel(); c.port1.onmessage = () => waiting.shift()?.(); port = c.port2; }
  return new Promise((ok) => { waiting.push(ok); port!.postMessage(0); });
}

/** A short break. */
export const breathe = (): Promise<void> => (unseen() ? turn() : new Promise((ok) => { setTimeout(ok, 0); }));

/** Waits for a while. (Waits that follow each other are not a chain of timers for the browser: in a tab that is not seen each takes a second at most.) */
export const pause = async (ms: number): Promise<void> => {
  await new Promise<void>((ok) => { setTimeout(ok, ms); });
  if (unseen()) await turn();
};
