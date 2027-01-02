// 6.1: what the air does to sunlight. A clear sky is computed from physics (air molecules, dust and ozone scatter and
// absorb the light on its way), after S. Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering
// Technique" (2020), written for this app to run on the processor: small tables that take a few milliseconds.
// One model gives the colour of the sky in every direction, the colour of the sun, the light of the sky on the ground
// and the haze over far land, for every hour, so they always belong together.
// All colours are linear RGB. Sunlight above the air is 1; distances are kilometres; heights are above the ground.

export type RGB = [number, number, number];

const GROUND = 6360, TOP = 6460;
/**
 * The spectrum is followed at four wavelengths (640, 580, 520 and 440 nm): with three, evening skies turn purple. The
 * matrix that makes linear sRGB of them was fitted on several hundred colours of the sun and of skies (error under 1%).
 */
const SUN4 = [0.9775, 1.0619, 1.111, 1.0671];
const TO_RGB = [0.6221305, 0.9084189, -0.4709197, 0.049967, -0.0420905, 0.363141, 0.6417472, -0.0737709, 0.0014834, -0.1558574, 0.2157324, 0.7798472];
/** A camera set for daylight: sun and sky together at noon are white. */
const BALANCE: RGB = [0.8994, 1.0206, 1.149];
/** Scattering by air molecules (1/km at the ground) and how high the air reaches. */
const RAY = [7.306e-3, 10.917e-3, 17.044e-3, 33.697e-3], RAY_H = 8;
/** Dust and moisture: how it changes with the wavelength, how high it reaches, and the part that scatters (the rest is absorbed). */
const MIE = [0.846, 0.943, 1.064, 1.278], MIE_H = 1.2, MIE_S = 0.93;
/** Ozone only absorbs, in a layer around 25 km. */
const OZONE = [1.761e-3, 2.75e-3, 1.094e-3, 0.068e-3];
/** How strongly dust throws light forward (the glow around the sun). */
export const MIE_G = 0.78;
/** The sun's radius as it is seen from here, radians. */
const SUN_R = 0.00465;

const PI = Math.PI;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

/** Distance along a ray to the top of the air (from inside), and to the ground (Infinity when it misses). r: distance from the earth's centre, mu: sine of the ray's height. */
const toTop = (r: number, mu: number) => -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + TOP * TOP));
const toGround = (r: number, mu: number) => { const d = r * r * (mu * mu - 1) + GROUND * GROUND; return mu < 0 && d >= 0 ? -r * mu - Math.sqrt(d) : Infinity; };

/** Part of the light that arrives, stored for every height and angle. */
const TW = 96, TH = 32;
/** Light that was scattered more than once: small and smooth. */
const MW = 24, MH = 12;

/** The size of the picture of the sky: around (from the sun's side to the other) and up. */
export const SKY_W = 48, SKY_H = 80;
/** Lowest direction in the picture, degrees below the horizon (for an eye on a hill or a tower). */
export const SKY_LOW = 4;

/** Linear sRGB of light at the four wavelengths. */
const rgb = (v: ArrayLike<number>, out: { [i: number]: number }, at = 0) => {
  for (let c = 0; c < 3; c++) out[at + c] = BALANCE[c] * (TO_RGB[c * 4] * v[0] + TO_RGB[c * 4 + 1] * v[1] + TO_RGB[c * 4 + 2] * v[2] + TO_RGB[c * 4 + 3] * v[3]);
};

export class Atmosphere {
  /** Dust in the air: the part of the light it takes on the way straight down (0.04: after rain, 0.08: a clear day, 0.4: haze). */
  readonly dust: number;
  private readonly T = new Float32Array(TW * TH * 4);
  private readonly M = new Float32Array(MW * MH * 4);

  constructor(dust = 0.08) {
    this.dust = dust;
    this.fillT();
    this.fillM();
  }

  /** What one kilometre of air at a height scatters (molecules 0–3, dust 4–7) and takes away (8–11), for each wavelength. */
  private air(h: number, o: Float64Array) {
    const a = Math.exp(-h / RAY_H), m = (Math.exp(-h / MIE_H) * this.dust) / MIE_H, z = Math.max(0, 1 - Math.abs(h - 25) / 15);
    for (let c = 0; c < 4; c++) {
      const r = RAY[c] * a, e = MIE[c] * m;
      o[c] = r; o[c + 4] = e * MIE_S; o[c + 8] = r + e + OZONE[c] * z;
    }
  }

  private fillT() {
    const H = Math.sqrt(TOP * TOP - GROUND * GROUND), o = new Float64Array(12), N = 48, s = new Float64Array(4);
    for (let j = 0; j < TH; j++) {
      const rho = H * (j / (TH - 1)), r = Math.sqrt(rho * rho + GROUND * GROUND), lo = TOP - r, hi = rho + H;
      for (let i = 0; i < TW; i++) {
        const d = lo + (hi - lo) * (i / (TW - 1)), mu = d === 0 ? 1 : clamp((H * H - rho * rho - d * d) / (2 * r * d), -1, 1);
        s.fill(0);
        // More steps where the air is dense: near the start.
        for (let k = 0, x0 = 0; k < N; k++) {
          const x1 = d * ((k + 1) / N) ** 1.6, x = (x0 + x1) / 2;
          this.air(Math.max(0, Math.sqrt(r * r + x * x + 2 * r * mu * x) - GROUND), o);
          for (let c = 0; c < 4; c++) s[c] += o[c + 8] * (x1 - x0);
          x0 = x1;
        }
        for (let c = 0; c < 4; c++) this.T[(j * TW + i) * 4 + c] = Math.exp(-s[c]);
      }
    }
  }

  /** Part of the sun's light that arrives at a height from an angle (sine of the sun's height). Nothing through the earth; the edge of the sun's disc makes it soft. */
  private through(r: number, mu: number, out: Float64Array) {
    const H = Math.sqrt(TOP * TOP - GROUND * GROUND), rho = Math.sqrt(Math.max(0, r * r - GROUND * GROUND)), lo = TOP - r, hi = rho + H;
    const edge = -Math.sqrt(Math.max(0, 1 - (GROUND / r) ** 2)), see = clamp((mu - edge) / (2 * SUN_R) + 0.5, 0, 1);
    if (see <= 0) { out[0] = out[1] = out[2] = out[3] = 0; return; }
    const m = Math.max(mu, edge + 1e-4), d = toTop(r, m);
    const x = clamp((d - lo) / (hi - lo), 0, 1) * (TW - 1), y = clamp(rho / H, 0, 1) * (TH - 1);
    const i = Math.min(TW - 2, x | 0), j = Math.min(TH - 2, y | 0), fx = x - i, fy = y - j, q = (j * TW + i) * 4, w = TW * 4, T = this.T;
    const s = see * see * (3 - 2 * see), k00 = s * (1 - fx) * (1 - fy), k10 = s * fx * (1 - fy), k01 = s * (1 - fx) * fy, k11 = s * fx * fy;
    for (let c = 0; c < 4; c++) out[c] = T[q + c] * k00 + T[q + 4 + c] * k10 + T[q + w + c] * k01 + T[q + w + 4 + c] * k11;
  }

  private fillM() {
    const N = 20, D = 32, o = new Float64Array(12), s = new Float64Array(4), t = new Float64Array(4), L = new Float64Array(4), F = new Float64Array(4), dirs: RGB[] = [];
    for (let k = 0; k < D; k++) { const z = 1 - (2 * k + 1) / D, a = k * 2.39996323, q = Math.sqrt(1 - z * z); dirs.push([q * Math.cos(a), q * Math.sin(a), z]); }
    for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) {
      const mu = this.muOf(i / (MW - 1)), r = GROUND + 0.02 + (TOP - GROUND - 0.04) * (j / (MH - 1)) ** 2, sx = Math.sqrt(1 - mu * mu);
      L.fill(0); F.fill(0);
      for (const [dx, , dz] of dirs) {
        const g = toGround(r, dz), d = Math.min(g, toTop(r, dz)), nu = dx * sx + dz * mu, dt = d / N;
        t.fill(1);
        for (let k = 0; k < N; k++) {
          const x = (k + 0.4) * dt, rr = Math.sqrt(r * r + x * x + 2 * r * dz * x);
          this.air(Math.max(0, rr - GROUND), o); this.through(rr, (r * mu + x * nu) / rr, s);
          for (let c = 0; c < 4; c++) {
            const ex = o[8 + c], tr = Math.exp(-ex * dt), f = ((t[c] * (1 - tr)) / ex) * (o[c] + o[c + 4]);
            L[c] += (f * s[c]) / (4 * PI); F[c] += f; t[c] *= tr;
          }
        }
        if (g < Infinity) {
          // Light that comes back from the ground.
          const rr = GROUND + 0.001, ms = (r * mu + g * nu) / rr;
          this.through(rr, ms, s);
          for (let c = 0; c < 4; c++) L[c] += (t[c] * s[c] * 0.2 * Math.max(0, ms)) / PI;
        }
      }
      for (let c = 0; c < 4; c++) this.M[(j * MW + i) * 4 + c] = L[c] / D / (1 - F[c] / D);
    }
  }

  /** Angles of the sun in the table of repeated scattering: denser around the horizon. */
  private muOf(x: number) { const y = x * 2 - 1; return Math.sign(y) * y * y; }

  private many(r: number, mu: number, out: Float64Array) {
    const y0 = Math.sign(mu) * Math.sqrt(Math.abs(mu)), x = ((y0 + 1) / 2) * (MW - 1), y = Math.sqrt(clamp((r - GROUND - 0.02) / (TOP - GROUND - 0.04), 0, 1)) * (MH - 1);
    const i = clamp(x | 0, 0, MW - 2), j = clamp(y | 0, 0, MH - 2), fx = clamp(x - i, 0, 1), fy = clamp(y - j, 0, 1), q = (j * MW + i) * 4, w = MW * 4, M = this.M;
    for (let c = 0; c < 4; c++) out[c] = (M[q + c] * (1 - fx) + M[q + 4 + c] * fx) * (1 - fy) + (M[q + w + c] * (1 - fx) + M[q + w + 4 + c] * fx) * fy;
  }

  /** The sun's light (its colour) that arrives at a height (km) for a sun at an altitude (degrees). */
  sun(alt: number, height = 0.05): RGB {
    const o = new Float64Array(4), out: RGB = [0, 0, 0];
    this.through(GROUND + height, Math.sin((alt * PI) / 180), o);
    for (let c = 0; c < 4; c++) o[c] *= SUN4[c];
    rgb(o, out);
    return [Math.max(0, out[0]), Math.max(0, out[1]), Math.max(0, out[2])];
  }

  /**
   * Light from a direction (altitude, and azimuth from the sun; radians), linear RGB: `sky` is what air scatters, `dust`
   * what dust scatters once, still without its strong dependence on the angle to the sun (multiply by `glow(angle)`).
   * steps: along the ray. far: only the air up to this distance (km), for the haze over land.
   */
  ray(alt: number, az: number, sunAlt: number, sky: Float64Array, dust: Float64Array, steps = 28, far = Infinity, height = 0.05) {
    const r = GROUND + height, dz = Math.sin(alt), dx = Math.cos(alt) * Math.cos(az), mu = Math.sin(sunAlt), sx = Math.cos(sunAlt), nu = dx * sx + dz * mu;
    const d = Math.min(toGround(r, dz), toTop(r, dz), far), pr = (3 / (16 * PI)) * (1 + nu * nu), { o, s, m, t, A, B } = this.work;
    A.fill(0); B.fill(0); t.fill(1);
    for (let k = 0, x0 = 0; k < steps; k++) {
      const x1 = d * ((k + 1) / steps) ** 2, dt = x1 - x0, x = x0 + dt * 0.45, rr = Math.sqrt(r * r + x * x + 2 * r * dz * x), ms = (r * mu + x * nu) / rr;
      x0 = x1;
      this.air(Math.max(0, rr - GROUND), o); this.through(rr, ms, s); this.many(rr, ms, m);
      for (let c = 0; c < 4; c++) {
        const ex = o[8 + c], tr = Math.exp(-ex * dt), w = (t[c] * (1 - tr)) / ex;
        A[c] += w * (o[c] * pr * s[c] + (o[c] + o[c + 4]) * m[c]);
        B[c] += w * o[c + 4] * s[c];
        t[c] *= tr;
      }
    }
    for (let c = 0; c < 4; c++) { A[c] *= SUN4[c]; B[c] *= SUN4[c]; }
    rgb(A, sky); rgb(B, dust);
  }
  private readonly work = { o: new Float64Array(12), s: new Float64Array(4), m: new Float64Array(4), t: new Float64Array(4), A: new Float64Array(4), B: new Float64Array(4) };

  /** Part of the light of a thing that comes through the air to the eye, for one kilometre along the ground. */
  clear(): RGB {
    const o = new Float64Array(12);
    this.air(0.1, o);
    return [Math.exp(-o[8]), Math.exp(-o[10]), Math.exp(-o[11])];
  }
}

/** The glow of dust around the sun: how much light it throws at an angle (cosine) from the sun's direction. */
export const glow = (cos: number, g = MIE_G) => ((3 / (8 * PI)) * ((1 - g * g) * (1 + cos * cos))) / ((2 + g * g) * (1 + g * g - 2 * g * cos) ** 1.5);

/** Altitude (radians) of a row of the sky's picture (0..1): most rows are near the horizon, where the colours change fast. */
export const rowAlt = (v: number) => { const lo = (SKY_LOW * PI) / 180; return -lo + (PI / 2 + lo) * v * v; };
/** Azimuth from the sun (radians) of a column (0..1): more columns on the sun's side. */
export const colAz = (u: number) => PI * u * (0.5 + 0.5 * u);

/** The sky of one moment: a picture of all directions, and the light it gives. */
export interface SkyTable {
  /** SKY_W × (2 × SKY_H) numbers RGBA: the lower half `sky`, the upper half `dust`. */
  px: Float32Array;
  /** Light of the whole sky on level ground, and the average light from the sky's half sphere. */
  onGround: RGB;
  /** Light of the sun on a surface that faces it. */
  sun: RGB;
  /** The sun as the clouds see it, two kilometres up: it still shines there after sunset. */
  sunUp: RGB;
  /** The sky just above the horizon, averaged around. */
  horizon: RGB;
}

export function skyTable(air: Atmosphere, altDeg: number, w = SKY_W, h = SKY_H, steps = 24): SkyTable {
  const px = new Float32Array(w * h * 2 * 4), sa = (altDeg * PI) / 180, a = new Float64Array(3), b = new Float64Array(3), sum: RGB = [0, 0, 0], hor: RGB = [0, 0, 0];
  let hw = 0;
  for (let j = 0; j < h; j++) {
    const v = (j + 0.5) / h, el = rowAlt(v), z = Math.sin(el);
    // Size of the rows and columns as parts of the half sphere.
    const dEl = 2 * v * (PI / 2 + (SKY_LOW * PI) / 180) / h;
    for (let i = 0; i < w; i++) {
      const u = (i + 0.5) / w, az = colAz(u), dAz = (PI * (0.5 + u)) / w;
      air.ray(el, az, sa, a, b, steps);
      const p = (j * w + i) * 4, q = p + w * h * 4;
      px[p] = a[0]; px[p + 1] = a[1]; px[p + 2] = a[2]; px[p + 3] = 1;
      px[q] = b[0]; px[q + 1] = b[1]; px[q + 2] = b[2]; px[q + 3] = 1;
      if (el < 0) continue;
      const g = glow(Math.cos(el) * Math.cos(az) * Math.cos(sa) + z * Math.sin(sa)), k = 2 * z * Math.cos(el) * dEl * dAz;
      for (let c = 0; c < 3; c++) sum[c] += (a[c] + b[c] * g) * k;
      if (el < 0.05) { for (let c = 0; c < 3; c++) hor[c] += (a[c] + b[c] * Math.min(g, 0.4)) * dAz; hw += dAz; }
    }
  }
  return { px, onGround: sum, sun: air.sun(altDeg), sunUp: air.sun(altDeg, 2), horizon: [hor[0] / hw, hor[1] / hw, hor[2] / hw] };
}

export const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/**
 * How much brighter the scene is shown than it is: an eye (and a camera) gets used to less light, though not fully,
 * so an evening stays a little darker than noon and can still be seen.
 */
export function adapt(t: Pick<SkyTable, 'sun' | 'onGround'>): number {
  const e = 0.55 * lum(t.sun) + lum(t.onGround);
  return Math.pow(0.56 / Math.max(1e-5, e), 0.74);
}
