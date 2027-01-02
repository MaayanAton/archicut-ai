import { describe, expect, it } from 'vitest';
import { mp4, type Packed, vpcC } from './mp4';

const bytes = (parts: (Blob | Uint8Array)[]) => { const p = parts as Uint8Array[], out = new Uint8Array(p.reduce((s, x) => s + x.length, 0)); let at = 0; for (const x of p) { out.set(x, at); at += x.length; } return out; };
/** The boxes inside a piece of the file: type, where its content begins, its end. */
function boxes(b: Uint8Array, from = 0, to = b.length) {
  const v = new DataView(b.buffer, b.byteOffset), out: { type: string; at: number; end: number }[] = [];
  for (let i = from; i + 8 <= to;) { const n = v.getUint32(i); expect(n).toBeGreaterThanOrEqual(8); out.push({ type: String.fromCharCode(...b.slice(i + 4, i + 8)), at: i + 8, end: i + n }); i += n; }
  return out;
}
const find = (b: Uint8Array, path: string) => { let at = 0, end = b.length; for (const t of path.split('/')) { const x = boxes(b, at, end).find((q) => q.type === t); if (!x) return null; at = x.at; end = x.end; } return { at, end, v: new DataView(b.buffer, b.byteOffset + at, end - at) }; };
const film = (n: number, order?: number[]): Packed[] => Array.from({ length: n }, (_, i) => ({ data: new Uint8Array(10 + i).fill(i + 1), size: 10 + i, key: i % 30 === 0, time: Math.round(((order?.[i] ?? i) * 1e6) / 30) + 500 }));
const track = { w: 1280, h: 720, fps: 30, kind: 'avc' as const, config: Uint8Array.from([1, 100, 0, 40, 255]), color: [1, 1, 1, false] as [number, number, number, boolean] };

describe('the film file', () => {
  it('has its table of contents first, and every picture where the table says', () => {
    const f = film(70), b = bytes(mp4(track, f));
    expect(boxes(b).map((x) => x.type)).toEqual(['ftyp', 'moov', 'mdat']);
    expect(boxes(b).at(-1)!.end).toBe(b.length);
    const st = 'moov/trak/mdia/minf/stbl/', co = find(b, `${st}stco`)!.v, sz = find(b, `${st}stsz`)!.v, sc = find(b, `${st}stsc`)!.v, ss = find(b, `${st}stss`)!.v;
    expect(co.getUint32(4)).toBe(3); expect(sz.getUint32(8)).toBe(70);
    // Two pieces of 30 pictures, and one of 10.
    expect([sc.getUint32(4), sc.getUint32(8), sc.getUint32(12), sc.getUint32(20), sc.getUint32(24)]).toEqual([2, 1, 30, 3, 10]);
    let i = 0;
    for (let c = 0; c < 3; c++) { let at = co.getUint32(8 + c * 4); for (let k = 0; k < (c < 2 ? 30 : 10); k++, i++) { expect(sz.getUint32(12 + i * 4)).toBe(f[i].size); expect(b[at]).toBe(i + 1); expect(b[at + f[i].size - 1]).toBe(i + 1); at += f[i].size; } }
    expect([ss.getUint32(4), ss.getUint32(8), ss.getUint32(12), ss.getUint32(16)]).toEqual([3, 1, 31, 61]);
    // 70 pictures at 30 a second.
    expect(find(b, 'moov/mvhd')!.v.getUint32(16)).toBe(2333);
    expect(find(b, `${st}ctts`)).toBeNull(); expect(find(b, 'moov/trak/edts')).toBeNull();
    const head = find(b, 'moov/trak/tkhd')!.v;
    expect([head.getUint32(76) / 65536, head.getUint32(80) / 65536]).toEqual([1280, 720]);
  });

  it('pictures that are kept in another order than they are shown say so', () => {
    const order = [0, 2, 1, 4, 3, 5], b = bytes(mp4(track, film(6, order))), c = find(b, 'moov/trak/mdia/minf/stbl/ctts')!.v, e = find(b, 'moov/trak/edts/elst')!.v;
    const late = e.getUint32(12), when = order.map((_, i) => i * 3000 + c.getUint32(8 + i * 8 + 4) - late);
    expect(when).toEqual(order.map((o) => o * 3000));
  });

  it('a title, and the settings of VP9', () => {
    const b = bytes(mp4({ ...track, kind: 'vp9', config: vpcC('vp09.00.40.08') }, film(3), 'בית')), d = find(b, 'moov/udta')!;
    expect(new TextDecoder().decode(b.slice(d.at, d.end))).toContain('בית');
    expect(Array.from(vpcC('vp09.00.40.08')).slice(8)).toEqual([1, 0, 0, 0, 0, 40, 130, 1, 1, 1, 0, 0]);
    const st = find(b, 'moov/trak/mdia/minf/stbl/stsd')!;
    expect(String.fromCharCode(...b.slice(st.at + 12, st.at + 16))).toBe('vp09');
  });
});
