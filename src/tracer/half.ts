// 6.1: 16-bit floating point numbers: finished pictures are kept in them (half the memory, more than enough detail).

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);

/** The nearest half float (as its 16 bits) of a number ≥ 0; larger than 65504 becomes 65504, anything odd becomes 0. */
export function toHalf(x: number): number {
  if (!(x > 0)) return 0;
  if (x >= 65504) return 0x7bff;
  if (x < 6.103515625e-5) return Math.round(x * 16777216); // below the normal range: steps of 2^−24
  f32[0] = x;
  const b = u32[0], h = ((b >>> 23) - 112) << 10 | (b >>> 13) & 1023;
  return h + ((b >>> 12) & 1);
}

/** The same for any number (directions). */
export const toHalfSigned = (x: number) => (x < 0 ? toHalf(-x) | 0x8000 : toHalf(x));

let table: Float32Array | null = null;
/** Values of all half floats (infinite and undefined ones as the largest number), by their bits. */
export function halfTable(): Float32Array {
  if (table) return table;
  table = new Float32Array(65536);
  for (let i = 0; i < 32768; i++) {
    const e = i >> 10, m = i & 1023, v = e === 0 ? m / 16777216 : e === 31 ? 65504 : 2 ** (e - 15) * (1 + m / 1024);
    table[i] = v; table[i + 32768] = -v;
  }
  return table;
}
