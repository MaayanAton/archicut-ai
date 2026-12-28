// 6.1: a file of the library (public/library). On the site it is fetched when it is needed; in the offline file all of
// them are inside the page as blocks of base64 text (see vite.config.ts).

function inPage(name: string): Uint8Array | null {
  const t = typeof document === 'undefined' ? null : document.getElementById(`lib:${name}`)?.textContent;
  if (!t) return null;
  const s = atob(t), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}

/** name: its path inside the library, such as models/chair.acm. */
export async function libraryFile(name: string): Promise<ArrayBuffer> {
  const own = inPage(name);
  if (own) return own.buffer as ArrayBuffer;
  const r = await fetch(`${import.meta.env.BASE_URL}library/${name}`);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.arrayBuffer();
}
