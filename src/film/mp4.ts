// 6.1: an MP4 file around the pictures that the browser's own video encoder has packed: one track, the table of contents
// first (so the film starts at once wherever it is played), nothing else. ISO/IEC 14496-12 and -15.

/** One packed picture, in the order the encoder gave them. Times in millionths of a second. */
export interface Packed { data: Blob | Uint8Array; size: number; key: boolean; time: number }
export interface Track {
  w: number; h: number;
  /** Pictures a second. */ fps: number;
  /** avc: H.264 with its settings (avcC); vp9: VP9 with its settings (see vpcC). */
  kind: 'avc' | 'vp9';
  config: Uint8Array;
  /** The colours, as the numbers of ISO/IEC 23091-2: primaries, curve, matrix; and whether the full range is used. */
  color?: [number, number, number, boolean];
}

const text = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const u8 = (...v: number[]) => Uint8Array.from(v);
const u16 = (...v: number[]) => { const b = new DataView(new ArrayBuffer(v.length * 2)); v.forEach((x, i) => b.setUint16(i * 2, x)); return new Uint8Array(b.buffer); };
const u32 = (...v: number[]) => { const b = new DataView(new ArrayBuffer(v.length * 4)); v.forEach((x, i) => b.setUint32(i * 4, x)); return new Uint8Array(b.buffer); };
const join = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const box = (type: string, ...parts: Uint8Array[]) => { const body = join(parts); return join([u32(body.length + 8), text(type), body]); };
const full = (type: string, version: number, flags: number, ...parts: Uint8Array[]) => box(type, u8(version, flags >> 16, flags >> 8, flags), ...parts);
/** No turning and no scaling. */
const PLAIN = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/** VP9's settings for the file: its code's own numbers (vp09.PP.LL.DD…). */
export function vpcC(codec: string, color: Track['color'] = [1, 1, 1, false]): Uint8Array {
  const [, profile = '0', level = '40', depth = '8'] = codec.split('.');
  return full('vpcC', 1, 0, u8(Number(profile), Number(level), (Number(depth) << 4) | (1 << 1) | (color[3] ? 1 : 0), color[0], color[1], color[2]), u16(0));
}

/** The film as the parts of a file. */
export function mp4(track: Track, film: Packed[], title = ''): (Blob | Uint8Array)[] {
  const { w, h, fps } = track, n = film.length, SCALE = 90000, step = Math.round(SCALE / fps), long = step * n, MS = 1000, lasts = Math.round((long / SCALE) * MS);
  // Where the encoder keeps pictures in another order than they are shown, each one says by how much.
  const first = Math.min(...film.map((p) => p.time)), shown = film.map((p) => Math.round(((p.time - first) / 1e6) * SCALE)), late = Math.max(0, ...shown.map((t, i) => i * step - t)), moved = shown.some((t, i) => Math.abs(t - i * step) > step / 2);
  const entry = box(track.kind === 'avc' ? 'avc1' : 'vp09',
    u8(0, 0, 0, 0, 0, 0), u16(1), new Uint8Array(16), u16(w, h), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff),
    track.kind === 'avc' ? box('avcC', track.config) : track.config,
    ...(track.color ? [box('colr', text('nclx'), u16(track.color[0], track.color[1], track.color[2]), u8(track.color[3] ? 0x80 : 0))] : []),
    box('pasp', u32(1, 1)));
  // Pictures lie together in pieces of one second.
  const per = Math.max(1, Math.round(fps)), chunks = Math.ceil(n / per), sizes = new Uint32Array(n), keys: number[] = [], at: number[] = [];
  let sum = 0;
  film.forEach((p, i) => { if (i % per === 0) at.push(sum); sizes[i] = p.size; sum += p.size; if (p.key) keys.push(i + 1); });
  const last = n - per * (chunks - 1);
  const moov = (base: number) => box('moov',
    full('mvhd', 0, 0, u32(0, 0, MS, lasts, 0x10000), u16(0x100, 0), u32(0, 0), PLAIN, new Uint8Array(24), u32(2)),
    box('trak',
      full('tkhd', 0, 3, u32(0, 0, 1, 0, lasts, 0, 0), u16(0, 0, 0, 0), PLAIN, u32(w * 65536, h * 65536)),
      ...(moved && late ? [box('edts', full('elst', 0, 0, u32(1, lasts, late), u16(1, 0)))] : []),
      box('mdia',
        full('mdhd', 0, 0, u32(0, 0, SCALE, long), u16(0x55c4, 0)),
        full('hdlr', 0, 0, u32(0), text('vide'), u32(0, 0, 0), text('ArchiCut\0')),
        box('minf',
          full('vmhd', 0, 1, u16(0, 0, 0, 0)),
          box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl',
            full('stsd', 0, 0, u32(1), entry),
            full('stts', 0, 0, u32(1, n, step)),
            ...(moved ? [full('ctts', 0, 0, u32(n, ...shown.flatMap((t, i) => [1, t - i * step + late])))] : []),
            full('stss', 0, 0, u32(keys.length, ...keys)),
            full('stsc', 0, 0, chunks > 1 && last !== per ? u32(2, 1, per, 1, chunks, last, 1) : u32(1, 1, chunks > 1 ? per : n, 1)),
            full('stsz', 0, 0, u32(0, n, ...sizes)),
            // (A film of more than 4 GB needs wider numbers.)
            base + sum < 2 ** 32 ? full('stco', 0, 0, u32(chunks, ...at.map((a) => a + base))) : full('co64', 0, 0, u32(chunks, ...at.flatMap((a) => [Math.floor((a + base) / 2 ** 32), (a + base) % 2 ** 32]))),
          )))),
    ...(title ? [box('udta', full('meta', 0, 0, full('hdlr', 0, 0, u32(0), text('mdir'), text('appl'), u32(0, 0), u8(0)), box('ilst', box('\u00a9nam', box('data', u32(1, 0), new TextEncoder().encode(title))))))] : []),
  );
  const ftyp = box('ftyp', text(track.kind === 'avc' ? 'isom' : 'iso2'), u32(0x200), text('isomiso2'), text(track.kind === 'avc' ? 'avc1' : 'vp09'), text('mp41'));
  const wide = sum + 8 >= 2 ** 32, head = wide ? join([u32(1), text('mdat'), u32(Math.floor((sum + 16) / 2 ** 32), (sum + 16) % 2 ** 32)]) : join([u32(sum + 8), text('mdat')]);
  // The length of the table does not depend on the places in it.
  const base = ftyp.length + moov(0).length + head.length, toc = moov(base);
  if (ftyp.length + toc.length + head.length !== base) return [ftyp, moov(base + 4 * chunks), head, ...film.map((p) => p.data)];
  return [ftyp, toc, head, ...film.map((p) => p.data)];
}
