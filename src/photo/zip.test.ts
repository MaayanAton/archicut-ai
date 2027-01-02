import { describe, expect, it } from 'vitest';
import { crc32, fileSafe, zipOf } from './zip';

const text = (b: Uint8Array) => new TextDecoder().decode(b);

/** Reads a ZIP file the way other programs do: from the list at its end. */
async function read(zip: Blob) {
  const b = new Uint8Array(await zip.arrayBuffer()), v = new DataView(b.buffer), end = b.length - 22;
  expect(v.getUint32(end, true)).toBe(0x06054b50);
  const n = v.getUint16(end + 10, true), out: { name: string; data: Uint8Array; utf8: boolean; time: number; day: number }[] = [];
  let at = v.getUint32(end + 16, true);
  expect(at + v.getUint32(end + 12, true)).toBe(end);
  for (let i = 0; i < n; i++) {
    expect(v.getUint32(at, true)).toBe(0x02014b50);
    const size = v.getUint32(at + 24, true), called = v.getUint16(at + 28, true), from = v.getUint32(at + 42, true), name = text(b.subarray(at + 46, at + 46 + called));
    expect(v.getUint32(from, true)).toBe(0x04034b50);
    expect(v.getUint16(from + 8, true)).toBe(0);
    expect(text(b.subarray(from + 30, from + 30 + v.getUint16(from + 26, true)))).toBe(name);
    const data = b.slice(from + 30 + called, from + 30 + called + size);
    expect(v.getUint32(from + 18, true)).toBe(size);
    expect(v.getUint32(from + 14, true)).toBe(crc32(data));
    expect(v.getUint32(at + 16, true)).toBe(crc32(data));
    out.push({ name, data, utf8: !!(v.getUint16(from + 6, true) & 0x800), time: v.getUint16(from + 10, true), day: v.getUint16(from + 12, true) });
    at += 46 + called;
  }
  return out;
}

describe('6.1 several pictures in one file', () => {
  it('knows the check sum of ZIP and PNG files', () => {
    expect(crc32(new TextEncoder().encode('The quick brown fox jumps over the lazy dog'))).toBe(0x414fa339);
    expect(crc32(new Uint8Array(0))).toBe(0);
  });

  it('holds every picture as it is, under its Hebrew name', async () => {
    const a = Uint8Array.from({ length: 5000 }, (_, i) => (i * 37) & 255), b = new Uint8Array([1, 2, 3]);
    const got = await read(await zipOf([{ name: '01 סלון.png', blob: new Blob([a]) }, { name: '02 מטבח.png', blob: new Blob([b]) }], new Date(2027, 0, 2, 13, 45, 30)));
    expect(got.map((f) => f.name)).toEqual(['01 סלון.png', '02 מטבח.png']);
    expect(got.every((f) => f.utf8)).toBe(true);
    expect(got[0].data).toEqual(a);
    expect(got[1].data).toEqual(b);
    expect([got[0].time >> 11, (got[0].time >> 5) & 63, (got[0].time & 31) * 2]).toEqual([13, 45, 30]);
    expect([(got[0].day >> 9) + 1980, (got[0].day >> 5) & 15, got[0].day & 31]).toEqual([2027, 1, 2]);
  });

  it('gives a second file of the same name another one', async () => {
    const x = new Blob(['x']), got = await read(await zipOf([{ name: 'חדר.png', blob: x }, { name: 'חדר.png', blob: x }, { name: 'חדר.png', blob: x }, { name: 'בלי סוג', blob: x }, { name: 'בלי סוג', blob: x }]));
    expect(got.map((f) => f.name)).toEqual(['חדר.png', 'חדר 2.png', 'חדר 3.png', 'בלי סוג', 'בלי סוג 2']);
  });

  it('leaves out of a name what Windows does not allow in it', () => {
    expect(fileSafe('בית: סלון/מטבח? "יפה" <1>|*')).toBe('בית סלון מטבח יפה 1');
    expect(fileSafe('  קומה 1...  ')).toBe('קומה 1');
  });
});
