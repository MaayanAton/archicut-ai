// 6.1: several pictures in one file: a ZIP file without compression (pictures are packed already), written here.

let table: Uint32Array | null = null;
/** The check sum of PNG and ZIP files. */
export function crc32(b: Uint8Array): number {
  if (!table) { table = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (const v of b) c = table[(c ^ v) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A name that every system accepts for a file. */
export const fileSafe = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\.+$/, '');

/** One ZIP file that holds these files. The names may be in Hebrew; of two equal ones the second gets a number. */
export async function zipOf(files: { name: string; blob: Blob }[], at = new Date()): Promise<Blob> {
  const parts: BlobPart[] = [], list: BlobPart[] = [], names = new Set<string>();
  const time = (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1), day = ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate();
  let pos = 0, size = 0;
  for (const f of files) {
    let name = f.name;
    for (let n = 2; names.has(name.toLowerCase()); n++) name = f.name.replace(/(\.[^.]*)?$/, ` ${n}$1`);
    names.add(name.toLowerCase());
    const called = new TextEncoder().encode(name), n = f.blob.size, sum = crc32(new Uint8Array(await f.blob.arrayBuffer()));
    // These fields stand before the file, and once more in the list at the end. (0x800: the name is written in UTF-8.)
    const same = (v: DataView, o: number) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 6, time, true); v.setUint16(o + 8, day, true); v.setUint32(o + 10, sum, true); v.setUint32(o + 14, n, true); v.setUint32(o + 18, n, true); v.setUint16(o + 22, called.length, true); };
    const head = new DataView(new ArrayBuffer(30)), line = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x04034b50, true); same(head, 4);
    line.setUint32(0, 0x02014b50, true); line.setUint16(4, 20, true); same(line, 6); line.setUint32(42, pos, true);
    parts.push(head.buffer as ArrayBuffer, called, f.blob);
    list.push(line.buffer as ArrayBuffer, called);
    pos += 30 + called.length + n; size += 46 + called.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, pos, true);
  return new Blob([...parts, ...list, end.buffer as ArrayBuffer], { type: 'application/zip' });
}
