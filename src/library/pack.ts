// 6.1: a detailed model as it is stored (public/library/models/*.acm): a short JSON head, the shape as differences of
// whole numbers (packed with deflate, which the browser unpacks by itself), and its pictures as WebP. Read in any place
// that needs the shape or the pictures: the working view, the professional render, tests.

/** One material of a model. a, b: first corner and number of corners in the index list, in full and with fewer triangles. */
export interface PackSlot { a: [number, number]; b: [number, number]; /** Mean colour, roughness, metal and cover (below 1: see-through). */ c: string; ro: number; me: number; al: number }

export interface Pack {
  id: string;
  /** Size the model was made in, mm: width, depth, height. */
  size: [number, number, number];
  slots: PackSlot[];
  /** Points in mm (centre of the width and depth at 0, bottom at 0, front at −y), directions, places in the pictures. */
  pos: Float32Array; nrm: Float32Array; uv: Float32Array;
  index: Uint16Array;
  /** Colours (sRGB). */
  color: Blob | null;
  /** One above the other in grey: direction x, direction y, roughness. */
  relief: Blob | null;
  colorSize: number; reliefSize: number;
  /** The picture has gaps (a woven basket, the fringe of a rug). */
  cut: boolean;
}

interface Head { v: number; id: string; size: [number, number, number]; n: number; i: number; uv: [number, number, number, number]; slots: PackSlot[]; geo: [number, number]; c?: [number, number, number, number]; nr?: [number, number, number, number]; cut?: number }

const unzip = async (b: Uint8Array): Promise<Uint8Array> => new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());

/** Differences of 16-bit numbers (all high bytes, then all low bytes) back to the numbers. */
function numbers(d: Uint8Array, at: number, n: number): Uint16Array {
  const o = new Uint16Array(n);
  for (let i = 0, p = 0; i < n; i++) { const z = (d[at + i] << 8) | d[at + n + i]; p = (p + ((z >>> 1) ^ -(z & 1))) & 0xffff; o[i] = p; }
  return o;
}

export async function readPack(buf: ArrayBuffer): Promise<Pack> {
  const u8 = new Uint8Array(buf), view = new DataView(buf);
  if (view.getUint32(0, false) !== 0x41434d31) throw new Error('not a model');
  const len = view.getUint32(4, true), h = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + len))) as Head, base = 8 + len;
  const part = (r: number[]) => u8.subarray(base + r[0], base + r[0] + r[1]);
  const d = await unzip(part(h.geo)), n = h.n;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const lo = [-h.size[0] / 2, -h.size[1] / 2, 0];
  for (let k = 0; k < 3; k++) { const q = numbers(d, k * 2 * n, n); for (let i = 0; i < n; i++) pos[i * 3 + k] = lo[k] + (q[i] / 65535) * h.size[k]; }
  for (let k = 0; k < 2; k++) { const q = numbers(d, (3 + k) * 2 * n, n); for (let i = 0; i < n; i++) uv[i * 2 + k] = h.uv[k] + (q[i] / 65535) * h.uv[k + 2]; }
  let at = 10 * n;
  const oct = new Uint8Array(n * 2);
  for (let k = 0; k < 2; k++, at += n) for (let i = 0, p = 0; i < n; i++) { const z = d[at + i]; p = (p + ((z >>> 1) ^ -(z & 1))) & 255; oct[i * 2 + k] = p; }
  for (let i = 0; i < n; i++) {
    let x = oct[i * 2] / 127.5 - 1, y = oct[i * 2 + 1] / 127.5 - 1;
    const z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) { const a = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1), b = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = a; y = b; }
    const l = Math.hypot(x, y, z) || 1;
    nrm[i * 3] = x / l; nrm[i * 3 + 1] = y / l; nrm[i * 3 + 2] = z / l;
  }
  const index = new Uint16Array(h.i);
  for (let i = 0, top = 0; i < h.i; i++) { const z = (d[at + i] << 8) | d[at + h.i + i], v = top - ((z >>> 1) ^ -(z & 1)); index[i] = v; if (v === top) top++; }
  const pic = (r?: number[]) => (r ? new Blob([part(r) as BlobPart], { type: 'image/webp' }) : null);
  return { id: h.id, size: h.size, slots: h.slots, pos, nrm, uv, index, color: pic(h.c), relief: pic(h.nr), colorSize: h.c?.[2] ?? 0, reliefSize: h.nr?.[2] ?? 0, cut: !!h.cut };
}
