// 6.1: a patch of rough water that repeats without a seam: waves of many lengths and directions added up (an inverse
// Fourier transform of a wind sea). Its smaller sizes keep the mean square of the slopes, so that water that is too far
// away for its waves to be seen still shines as rough water does.

import * as THREE from 'three';
import { rng } from '../noise';

/** In place, n = 2^k complex numbers at from, from + step, ... */
function transform(re: Float64Array, im: Float64Array, n: number, from: number, step: number) {
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) { const p = from + i * step, q = from + j * step, r = re[p], m = im[p]; re[p] = re[q]; im[p] = im[q]; re[q] = r; im[q] = m; }
  }
  for (let size = 2; size <= n; size *= 2) {
    const h = size / 2, a = (2 * Math.PI) / size;
    for (let k = 0; k < h; k++) {
      const c = Math.cos(a * k), s = Math.sin(a * k);
      for (let i = k; i < n; i += size) { const p = from + i * step, q = p + h * step, r = re[q] * c - im[q] * s, m = re[q] * s + im[q] * c; re[q] = re[p] - r; im[q] = im[p] - m; re[p] += r; im[p] += m; }
    }
  }
}
function transform2(re: Float64Array, im: Float64Array, n: number) { for (let i = 0; i < n; i++) transform(re, im, n, i * n, 1); for (let i = 0; i < n; i++) transform(re, im, n, i, n); }

/** Scale of the packed slopes (their mean square is 1) and of their squares. */
export const WAVE_SLOPE = 2.83, WAVE_SQUARE = 4.8;

/** n × n: slopes along x and y (waves run along x), the square of the slope, and the height. */
export function wavePatch(n = 256, seed = 3): Uint8Array<ArrayBuffer> {
  const r = rng(seed), normal = () => Math.sqrt(-2 * Math.log(1 - r() * 0.999999)) * Math.cos(2 * Math.PI * r());
  const a = new Float64Array(n * n), b = new Float64Array(n * n), c = new Float64Array(n * n), d = new Float64Array(n * n);
  for (let j = -n / 2 + 1; j < n / 2; j++) for (let i = -n / 2 + 1; i < n / 2; i++) {
    const k = Math.hypot(i, j), x = normal(), y = normal();
    if (!k) continue;
    const q = i / k, amp = (Math.exp(-((3.2 / k) ** 2) - (k / (n * 0.2)) ** 2) / k ** 2) * (q > 0 ? 0.25 + q * q : 0.12 + 0.2 * q * q), at = ((j + n) % n) * n + ((i + n) % n), hr = x * amp, hi = y * amp;
    // Height in one transform; both slopes together in the other (one in its real part, one in its imaginary part).
    a[at] = hr; b[at] = hi;
    c[at] = -i * hi - j * hr; d[at] = i * hr - j * hi;
  }
  transform2(a, b, n);
  transform2(c, d, n);
  let ss = 0, hh = 0;
  for (let i = 0; i < n * n; i++) { ss += c[i] ** 2 + d[i] ** 2; hh += a[i] ** 2; }
  const ks = 1 / Math.sqrt(ss / (n * n)), kh = 1 / Math.sqrt(hh / (n * n)), out = new Uint8Array(n * n * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let i = 0; i < n * n; i++) { const x = c[i] * ks, y = d[i] * ks; out[i * 4] = byte(0.5 + (0.5 * x) / WAVE_SLOPE); out[i * 4 + 1] = byte(0.5 + (0.5 * y) / WAVE_SLOPE); out[i * 4 + 2] = byte((x * x + y * y) / WAVE_SQUARE); out[i * 4 + 3] = byte(0.5 + (a[i] * kh) / 6); }
  return out;
}

let tex: THREE.DataTexture | null = null;
/** The patch as a picture for the graphics card (made once). */
export function wavePicture(): THREE.DataTexture {
  if (tex) return tex;
  const n = 256, t = new THREE.DataTexture(wavePatch(n), n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
  t.needsUpdate = true;
  return (tex = t);
}

/**
 * vec4 waves(vec2 p, float t): water at p (m) after t seconds: its slopes, the mean square of the slopes that are too small
 * to be seen from here, and the height (about -1..1). The uniform waveSet[i]: direction × (1 / size of the patch), strength (mean
 * slope), and speed (patches per second).
 */
export const wavesGlsl = (layers: number) => /* glsl */ `
uniform sampler2D waveMap;
uniform vec4 waveSet[${layers}];
uniform float waveBase;
vec4 waves(vec2 p, float t) {
  vec4 o = vec4(0.0, 0.0, waveBase, 0.0);
  for (int i = 0; i < ${layers}; i++) {
    vec4 l = waveSet[i];
    vec4 w = texture2D(waveMap, vec2(dot(p, l.xy) - l.w * t, dot(p, vec2(-l.y, l.x)) + 0.137 * float(i)));
    vec2 m = (w.xy * 2.0 - 1.0) * ${WAVE_SLOPE.toFixed(3)}, d = l.xy * inversesqrt(max(dot(l.xy, l.xy), 1e-12));
    o.xy += vec2(d.x * m.x - d.y * m.y, d.y * m.x + d.x * m.y) * l.z;
    o.z += max(0.0, w.z * ${WAVE_SQUARE.toFixed(3)} - dot(m, m)) * l.z * l.z;
    o.w += (w.w - 0.5) * 3.0 * l.z;
  }
  return o;
}`;

/** One layer of waves: size of the patch (m), direction (radians), mean slope. Longer waves run faster. */
export const waveLayer = (size: number, dir: number, slope: number): THREE.Vector4 =>
  new THREE.Vector4(Math.cos(dir) / size, Math.sin(dir) / size, slope, Math.sqrt((9.81 * size) / 5 / (2 * Math.PI)) / size);
