/** Keeps the screen on while a render or a film is made (where the browser can). The answer lets it go again. */
export async function stayAwake(): Promise<() => void> {
  try { const l = await navigator.wakeLock.request('screen'); return () => { void l.release().catch(() => {}); }; } catch { return () => {}; }
}
