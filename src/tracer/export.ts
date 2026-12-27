// 6.1: a finished render as a file: full size, PNG or JPEG, with its print size written into it (300 dots per inch for
// an A4 or A3 picture), so that Word, Photoshop and print shops place it at the right size.

import { develop, type Aids, type Develop, type Picture } from './picture';

let crcTable: Uint32Array | null = null;
function crc(b: Uint8Array): number {
  if (!crcTable) { crcTable = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Writes the print density into a PNG or JPEG file. Other data is returned as it is. */
export function withDpi(file: Uint8Array, dpi: number): Uint8Array {
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file.length > 33 && v.getUint32(0) === 0x89504e47) {
    // PNG: a "pHYs" part (dots per metre) right after the header part.
    const part = new Uint8Array(21), p = new DataView(part.buffer), n = Math.round(dpi / 0.0254);
    p.setUint32(0, 9); part.set([0x70, 0x48, 0x59, 0x73], 4); p.setUint32(8, n); p.setUint32(12, n); part[16] = 1;
    p.setUint32(17, crc(part.subarray(4, 17)));
    const out = new Uint8Array(file.length + 21);
    out.set(file.subarray(0, 33)); out.set(part, 33); out.set(file.subarray(33), 54);
    return out;
  }
  if (file.length > 20 && v.getUint32(0) === 0xffd8ffe0 && file[6] === 0x4a && file[7] === 0x46) {
    // JPEG: the density fields of its first part ("JFIF").
    const out = file.slice(), d = new DataView(out.buffer);
    out[13] = 1; d.setUint16(14, Math.round(dpi)); d.setUint16(16, Math.round(dpi));
    return out;
  }
  return file;
}

/** The picture at full size as a file. `step` is called with the share done. */
export async function pictureFile(pic: Picture, d: Develop, aids: Aids | null, type: 'image/png' | 'image/jpeg', dpi: number | null, step?: (share: number) => void): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = pic.w; c.height = pic.h;
  const g = c.getContext('2d', { alpha: false })!;
  for (let y = 0; y < pic.h; y += 64) {
    const h = Math.min(64, pic.h - y), img = g.createImageData(pic.w, h);
    develop(pic, 0, y, pic.w, h, d, aids, img.data);
    g.putImageData(img, 0, y);
    step?.((y + h) / pic.h);
    if ((y >> 6) % 4 === 3) await new Promise((r) => { setTimeout(r, 0); });
  }
  const blob = await new Promise<Blob | null>((r) => { c.toBlob(r, type, 0.95); });
  c.width = c.height = 0;
  if (!blob) throw new Error('memory');
  return dpi ? new Blob([withDpi(new Uint8Array(await blob.arrayBuffer()), dpi) as BlobPart], { type }) : blob;
}
