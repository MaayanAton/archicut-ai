// 6.1: the land around a project, computed from layers of noise: eroded mountains, hills, dunes, coasts, lakes, fields and
// streets. It gives heights, colours and kinds of ground for a grid around the project that is fine near it and coarser
// towards the horizon, for single places (where trees and houses stand), and small repeating pictures of the ground's
// fine structure. Lengths are metres; u runs along the main view, v across it, both from the middle of the project.
#include <stdint.h>
#include <wasm_simd128.h>

#define EXPORT(name) __attribute__((export_name(#name))) name
#define INL static inline __attribute__((always_inline))
typedef float f4 __attribute__((vector_size(16)));
typedef int32_t i4 __attribute__((vector_size(16)));
typedef uint32_t u4 __attribute__((vector_size(16)));

extern uint8_t __heap_base;
static uint8_t *top;
void EXPORT(init)(void) { top = (uint8_t *)(((uintptr_t)&__heap_base + 15) & ~(uintptr_t)15); }
uint8_t *EXPORT(alloc)(uint32_t n) {
  uint8_t *p = top; top += (n + 31) & ~15u;
  uint32_t need = (uint32_t)(uintptr_t)top, have = (uint32_t)__builtin_wasm_memory_size(0) << 16;
  if (need > have && __builtin_wasm_memory_grow(0, (need - have + 65535) >> 16) == (__SIZE_TYPE__)-1) return 0;
  return p;
}
void EXPORT(release)(uint8_t *p) { top = p; }
uint8_t *EXPORT(mark)(void) { return top; }
void *memset(void *d, int c, __SIZE_TYPE__ n) { return __builtin_memset(d, c, n); }
void *memcpy(void *d, const void *s, __SIZE_TYPE__ n) { return __builtin_memcpy(d, s, n); }

// ------------------------------------------------------------------ four numbers at a time

INL f4 S(float x) { return (f4){x, x, x, x}; }
INL f4 fl(f4 x) { return (f4)wasm_f32x4_floor((v128_t)x); }
INL f4 ab(f4 x) { return (f4)wasm_f32x4_abs((v128_t)x); }
INL f4 root(f4 x) { return (f4)wasm_f32x4_sqrt((v128_t)x); }
INL f4 mn(f4 a, f4 b) { return (f4)wasm_f32x4_pmin((v128_t)a, (v128_t)b); }
INL f4 mx(f4 a, f4 b) { return (f4)wasm_f32x4_pmax((v128_t)a, (v128_t)b); }
INL f4 sat(f4 x) { return mn(mx(x, S(0)), S(1)); }
INL f4 pick(i4 c, f4 a, f4 b) { return (f4)wasm_v128_bitselect((v128_t)a, (v128_t)b, (v128_t)c); }
INL f4 mix(f4 a, f4 b, f4 t) { return a + (b - a) * t; }
INL f4 smooth(float a, float b, f4 x) { f4 t = sat((x - a) * (1.0f / (b - a))); return t * t * (3.0f - 2.0f * t); }
INL f4 len(f4 x, f4 y) { return root(x * x + y * y); }
INL i4 toi(f4 x) { return (i4)wasm_i32x4_trunc_sat_f32x4((v128_t)x); }
INL f4 tof(i4 x) { return (f4)wasm_f32x4_convert_i32x4((v128_t)x); }
/** Sine of 2πx. */
INL f4 wave(f4 x) { x = x - fl(x + 0.5f); f4 y = 8.0f * x - 16.0f * x * ab(x); return y * (0.775f + 0.225f * ab(y)); }

static uint32_t seed;
static int period; // of the repeating pictures (0: noise that never repeats)
INL f4 hash(i4 x, i4 y, uint32_t s) {
  u4 h = (u4)x * 0x27d4eb2du ^ (u4)y * 0x165667b1u;
  h += s * 0x9e3779b9u + seed; h ^= h >> 15; h *= 0x85ebca6bu; h ^= h >> 13; h *= 0xc2b2ae35u; h ^= h >> 16;
  return tof((i4)(h >> 8)) * (1.0f / 16777216.0f);
}
typedef struct { f4 v, x, y; } Nd;
/** Smooth noise 0..1 and its slopes. */
static Nd noised(f4 x, f4 y, uint32_t s) {
  f4 fx = fl(x), fy = fl(y), u = x - fx, v = y - fy;
  i4 ix = toi(fx), iy = toi(fy), jx = ix + 1, jy = iy + 1;
  f4 ux = u * u * u * (u * (u * 6.0f - 15.0f) + 10.0f), uy = v * v * v * (v * (v * 6.0f - 15.0f) + 10.0f);
  f4 dx = 30.0f * u * u * (u * (u - 2.0f) + 1.0f), dy = 30.0f * v * v * (v * (v - 2.0f) + 1.0f);
  f4 a = hash(ix, iy, s), b = hash(jx, iy, s), c = hash(ix, jy, s), d = hash(jx, jy, s), k = a - b - c + d;
  return (Nd){a + (b - a) * ux + (c - a) * uy + k * ux * uy, dx * (b - a + k * uy), dy * (c - a + k * ux)};
}
static __attribute__((noinline)) f4 noise(f4 x, f4 y, uint32_t s) {
  f4 fx = fl(x), fy = fl(y), u = x - fx, v = y - fy;
  i4 ix = toi(fx), iy = toi(fy), jx = ix + 1, jy = iy + 1;
  if (period) { i4 m = (i4){period, period, period, period} - 1; ix &= m; iy &= m; jx &= m; jy &= m; }
  f4 ux = u * u * u * (u * (u * 6.0f - 15.0f) + 10.0f), uy = v * v * v * (v * (v * 6.0f - 15.0f) + 10.0f);
  f4 a = hash(ix, iy, s), b = hash(jx, iy, s), c = hash(ix, jy, s), d = hash(jx, jy, s);
  a += (b - a) * ux; c += (d - c) * ux; return a + (c - a) * uy;
}

/** Layers of noise, about -1..1; every layer is turned, so that no grid can be seen. */
static f4 fbm(f4 x, f4 y, int n, uint32_t s) {
  f4 sum = S(0); float a = 1, all = 0;
  for (int i = 0; i < n; i++) {
    sum += (noise(x, y, s + (uint32_t)i) - 0.5f) * a; all += a; a *= 0.5f;
    f4 t = x * 1.62f - y * 1.22f + 17.3f; y = x * 1.22f + y * 1.62f + 5.7f; x = t;
  }
  return sum * (2.6f / all);
}
/** Mountains as rain leaves them: the steeper a place already is, the less the finer layers add there. */
static f4 eroded(f4 x, f4 y, int n, uint32_t s) {
  f4 h = S(0), dx = S(0), dy = S(0); float b = 1;
  for (int i = 0; i < n; i++) {
    Nd q = noised(x, y, s + (uint32_t)i);
    dx += q.x; dy += q.y;
    h += b * q.v / (1.0f + 0.9f * (dx * dx + dy * dy)); b *= 0.5f;
    f4 t = x * 1.6f - y * 1.2f + 3.1f; y = x * 1.2f + y * 1.6f + 11.9f; x = t;
  }
  return h;
}
/** Sharp crests, 0..1. */
static f4 ridged(f4 x, f4 y, int n, uint32_t s) {
  f4 sum = S(0), w = S(1); float a = 1, all = 0;
  for (int i = 0; i < n; i++) {
    f4 q = 1.0f - ab(noise(x, y, s + (uint32_t)i) * 2.0f - 1.0f); q *= q;
    sum += q * w * a; all += a; w = sat(q * 1.6f); a *= 0.5f;
    f4 t = x * 1.65f - y * 1.25f + 9.1f; y = x * 1.25f + y * 1.65f + 2.3f; x = t;
  }
  return sum * (1.0f / all);
}

// ------------------------------------------------------------------ the landscapes

enum { NONE, OPEN, SEA, BEACH, MED, MOUNTAINS, FOREST, HILLS, FIELDS, RURAL, GARDEN, PARK, URBAN, NEIGHBORHOOD, DESERT, LAKE, RIVER };
static int id;
static float R0, P, level;       // radius of the flat ground, where it ends in front of water, and the height of the water
static int water;

INL float fmin1(float a, float b) { return a < b ? a : b; }
INL float fmax1(float a, float b) { return a > b ? a : b; }
void EXPORT(land)(int kind, uint32_t sd, float r0, float p) {
  id = kind; seed = sd * 2654435761u; R0 = r0; period = 0;
  P = fmin1(r0 * 0.9f, p);
  water = kind == SEA || kind == BEACH || kind == MED || kind == LAKE || kind == RIVER;
  level = kind == BEACH ? -2.5f : kind == LAKE || kind == RIVER ? -2.2f : -8.0f;
}
float EXPORT(water_level)(void) { return water ? level : -1e9f; }

/** How far the flat ground around the project reaches in a direction (cosine of its angle from the view). */
INL float inner(float c) { return water && c > 0.02f ? fmin1(R0, P / c) : R0; }

/** Where the coast runs. */
INL f4 coastAt(f4 v) {
  f4 far = mx(ab(v) - 500.0f, S(0));
  return P + (id == BEACH ? 46.0f : 36.0f) + (24.0f * fbm(v / 230.0f, S(0.5f), 2, 90) + 7.0f * fbm(v / 47.0f, S(3.5f), 3, 93)) * smooth(10, 160, ab(v)) + 260.0f * fbm(v / 2600.0f, S(7.5f), 3, 96) * smooth(300, 2500, ab(v)) + far * 0.1f;
}
INL f4 riverAt(f4 v) { return P + 58.0f + 34.0f * wave(v / 760.0f) + 22.0f * fbm(v / 300.0f, S(1.5f), 3, 99) * smooth(20, 200, ab(v)); }

/** One field of transverse dunes: a gentle side to the wind and a steep one away from it, each dune with its own length. */
static f4 dunes(f4 x, f4 y, float size, float high, uint32_t s) {
  f4 w = fbm(x / (size * 3.2f), y / (size * 2.4f), 3, s) * 1.15f + fbm(x / (size * 0.9f), y / (size * 0.7f), 2, s + 5) * 0.12f;
  f4 ph = x / size + w, k = fl(ph), f = ph - k;
  f4 up = f / 0.74f, down = (1.0f - f) / 0.26f, p = pick(up < 1.0f, up * up * (3.0f - 2.0f * up) * 0.35f + 0.65f * up, down * (0.75f + 0.25f * down));
  f4 a = noise(y / (size * 2.3f) + k * 7.7f, k * 3.3f, s + 9);
  return p * high * (0.25f + 0.9f * a * a * 1.4f);
}

static f4 height(f4 u, f4 v) {
  f4 r = len(u, v), out = smooth(R0, R0 + 70.0f, r), h;
  switch (id) {
    case MOUNTAINS: {
      h = (18.0f * fbm(u / 420.0f, v / 420.0f, 4, 1) + 14.0f) * out + 1.2f * fbm(u / 60.0f, v / 60.0f, 3, 5) * out;
      // Forested foothills, then the range itself; its crest is higher in some directions than in others.
      f4 foot = smooth(260, 2600, r), rise = smooth(1300, 5600, r), big = 0.62f + 0.5f * noise(u / 5200.0f + 3.3f, v / 5200.0f, 11);
      h += foot * (90.0f + 150.0f * fbm(u / 1500.0f, v / 1500.0f, 5, 13));
      f4 m = eroded(u / 2300.0f + 1.7f, v / 2300.0f, 10, 20);
      return h + rise * (m * 1750.0f * big - 260.0f);
    }
    case HILLS: case LAKE: case FOREST: {
      float amp = id == HILLS ? 150.0f : id == LAKE ? 230.0f : 80.0f, sc = id == HILLS ? 900.0f : id == LAKE ? 1300.0f : 700.0f;
      f4 rise = id == LAKE ? smooth(R0 + 40.0f, 1500.0f, r) : smooth(R0, R0 + 900.0f, r);
      h = amp * rise * (0.5f + 0.5f * fbm(u / sc, v / sc, 3, 1)) * (0.55f + 0.75f * noise(u / 3400.0f, v / 3400.0f + 4.0f, 7)) + amp * 0.13f * rise * fbm(u / 260.0f, v / 260.0f, 4, 5) + 0.7f * out * fbm(u / 42.0f, v / 42.0f, 3, 8);
      h += smooth(4000, 11000, r) * amp * 1.6f * (0.35f + 0.65f * ridged(u / 6500.0f, v / 6500.0f, 4, 30));
      if (id == LAKE) {
        f4 d = len((u - (P + 298.0f)) / 262.0f, v / 560.0f) + 0.10f * fbm(u / 170.0f, v / 170.0f, 4, 40) * smooth(20, 200, ab(v) + mx(u - P - 60.0f, S(0)));
        h = mix(level - 0.4f - 9.0f * sat(1.0f - d), mx(h, level + 0.4f + 11.0f * mn(mx(d - 1.0f, S(0)), S(0.13f))), smooth(0.93f, 1.07f, d));
      }
      return h;
    }
    case RIVER: {
      h = 65.0f * smooth(R0 + 30.0f, 1100.0f, r) * (0.5f + 0.5f * fbm(u / 800.0f, v / 800.0f, 4, 1)) + 0.7f * out * fbm(u / 42.0f, v / 42.0f, 3, 8);
      h += smooth(3500, 10000, r) * 190.0f * (0.3f + 0.7f * ridged(u / 5200.0f, v / 5200.0f, 4, 30));
      f4 d = ab(u - riverAt(v)) + 2.6f * fbm(u / 17.0f, v / 17.0f, 3, 41);
      h = mix(mn(h, 1.5f + d * 0.10f), h, smooth(40, 260, d));
      return mix(level - 1.6f + S(0), h, smooth(8.5f, 19.0f, d));
    }
    case SEA: case BEACH: case MED: {
      f4 c = coastAt(v), d = c - u, inland = smooth(30, 900, d);
      if (id == MED) {
        h = inland * (150.0f * (0.45f + 0.55f * fbm(u / 1100.0f, v / 1100.0f, 3, 1)) + 26.0f * fbm(u / 240.0f, v / 240.0f, 5, 5));
        h += smooth(2200, 7000, r) * inland * 420.0f * (0.25f + 0.75f * eroded(u / 3400.0f, v / 3400.0f, 7, 31));
        // Old terraces on the slopes.
        f4 q = h / 3.4f, s = q - fl(q); h = mix(h, (fl(q) + smooth(0.62f, 0.95f, s)) * 3.4f, smooth(0.05f, 0.4f, noise(u / 420.0f, v / 420.0f, 44) - 0.35f) * inland * 0.85f);
      } else {
        h = inland * (id == BEACH ? 9.0f : 26.0f) * (0.5f + 0.5f * fbm(u / 620.0f, v / 620.0f, 4, 1)) + 1.1f * out * fbm(u / 46.0f, v / 46.0f, 3, 8);
        h += smooth(2500, 8000, d) * 150.0f * (0.3f + 0.7f * ridged(u / 5600.0f, v / 5600.0f, 4, 30));
      }
      h = mx(h, S(-0.6f)) * out;
      if (id == BEACH) {
        // Low dunes, then sand that slides gently under the water.
        h += 1.5f * smooth(75, 45, d) * smooth(24, 40, d) * (0.35f + 0.9f * noise(u / 14.0f, v / 19.0f, 46)) * smooth(P + 2.0f, P + 14.0f, u);
        return mix(h, level - 0.075f * mn(mx(-d, S(-34)), S(220)), smooth(40, 14, d));
      }
      // In front of the house the ground falls away, so that the water is seen over its edge; then rocks and the sea floor.
      f4 slope = smooth(P, P + 27.0f, u) * smooth(700, 300, ab(v));
      h = mix(h, S(level * 0.62f), slope);
      f4 stone = 3.4f * (ridged(u / 13.0f, v / 13.0f, 4, 50) - 0.35f) + 1.5f * (noise(u / 4.1f, v / 4.1f, 56) - 0.5f);
      h += stone * smooth(17, 3, ab(d - 1.0f)) * 0.8f;
      return mix(h, level - 2.4f - 0.06f * mn(mx(-d, S(0)), S(260)) + stone * 0.5f * smooth(-26, -4, d), smooth(7.0f, -7.0f, d));
    }
    case DESERT: {
      f4 k = smooth(R0, R0 + 160.0f, r), x = u * 0.94f + v * 0.34f, y = v * 0.94f - u * 0.34f;
      h = k * (dunes(x, y, 210.0f, 17.0f, 60) + dunes(x * 0.97f + y * 0.24f, y * 0.97f - x * 0.24f, 64.0f, 3.0f, 70));
      h += smooth(900, 3200, r) * dunes(x, y, 720.0f, 62.0f, 80);
      // Tables of rock far away.
      f4 t = fbm(u / 3600.0f + 2.0f, v / 3600.0f, 3, 85) + 0.11f * fbm(u / 330.0f, v / 330.0f, 4, 88);
      f4 far = smooth(2600, 5200, r);
      h = mix(h, 40.0f + h * 0.3f, far * 0.6f);
      return h + far * (190.0f * smooth(0.10f, 0.17f, t) + 130.0f * smooth(0.27f, 0.33f, t) + 55.0f * smooth(-0.12f, 0.12f, t) + 25.0f * smooth(0.0f, 0.3f, t) * fbm(u / 180.0f, v / 180.0f, 4, 89));
    }
    case FIELDS: case RURAL: {
      float amp = id == RURAL ? 46.0f : 20.0f;
      h = amp * smooth(R0, R0 + 700.0f, r) * (0.5f + 0.5f * fbm(u / 1300.0f, v / 1300.0f, 3, 1)) + 0.25f * out * fbm(u / 60.0f, v / 60.0f, 3, 8);
      return h + smooth(4200, 11000, r) * 210.0f * (0.25f + 0.75f * ridged(u / 6200.0f, v / 6200.0f, 4, 30));
    }
    case GARDEN: case PARK:
      h = (id == PARK ? 9.0f : 5.0f) * smooth(R0, R0 + 300.0f, r) * (0.5f + 0.5f * fbm(u / 330.0f, v / 330.0f, 3, 1)) + 0.35f * out * fbm(u / 38.0f, v / 38.0f, 2, 8);
      return h + smooth(3500, 10000, r) * 150.0f * (0.25f + 0.75f * ridged(u / 6200.0f, v / 6200.0f, 4, 30));
    case URBAN: case NEIGHBORHOOD:
      h = (id == URBAN ? 8.0f : 14.0f) * smooth(R0 + 30.0f, R0 + 1200.0f, r) * (0.5f + 0.5f * fbm(u / 1500.0f, v / 1500.0f, 2, 1));
      return h + smooth(4200, 11000, r) * 240.0f * (0.25f + 0.75f * ridged(u / 6200.0f, v / 6200.0f, 4, 30));
    case OPEN:
      h = 7.0f * smooth(R0, R0 + 500.0f, r) * (0.5f + 0.5f * fbm(u / 1100.0f, v / 1100.0f, 3, 1)) + 0.4f * out * fbm(u / 50.0f, v / 50.0f, 3, 8);
      return h + smooth(4500, 12000, r) * 130.0f * (0.25f + 0.75f * ridged(u / 6800.0f, v / 6800.0f, 4, 30));
    default: return S(0);
  }
}

// ------------------------------------------------------------------ colours (light thrown back, linear)

typedef struct { f4 r, g, b; } C3;
typedef struct { C3 c; f4 rock, trees, bare; } Gnd; // kinds of ground: rock, the tops of a wood, sand or bare earth; the rest is grass
#define COL(R, G, B) (C3){S(R), S(G), S(B)}
INL C3 blend(C3 a, C3 b, f4 t) { return (C3){mix(a.r, b.r, t), mix(a.g, b.g, t), mix(a.b, b.b, t)}; }
INL C3 dim(C3 a, f4 k) { return (C3){a.r * k, a.g * k, a.b * k}; }
INL void lay(Gnd *g, C3 c, f4 t, int kind) {
  g->c = blend(g->c, c, t);
  g->rock *= 1.0f - t; g->trees *= 1.0f - t; g->bare *= 1.0f - t;
  if (kind == 1) g->rock += t; else if (kind == 2) g->trees += t; else if (kind == 3) g->bare += t;
}

/** Where woods grow: 0..1, half of the land above 0.5. */
INL f4 groves(f4 u, f4 v, float size) { return 0.5f + 0.42f * fbm(u / size, v / size, 3, 140); }

/** The parcel of farmland that holds a place: its number (0..1), and the distances to its long and short edges. */
static f4 parcel(f4 u, f4 v, f4 *edge, f4 *along) {
  f4 x = u * 0.94f - v * 0.342f + 9.0f * fbm(u / 420.0f, v / 420.0f, 2, 101), y = u * 0.342f + v * 0.94f + 9.0f * fbm(u / 420.0f + 9.0f, v / 420.0f, 2, 104);
  float W = 290.0f, H = 210.0f;
  f4 i = fl(x / W), a = x - i * W; y += hash(toi(i), (i4){7, 7, 7, 7}, 110) * H;
  f4 j = fl(y / H), b = y - j * H, q = hash(toi(i), toi(j), 111), n = 1.0f + fl(hash(toi(i), toi(j), 112) * 3.4f);
  i4 turn = q < 0.5f;
  f4 l = pick(turn, a, b), t = pick(turn, b, a), L = pick(turn, S(W), S(H)), T = pick(turn, S(H), S(W));
  f4 w = T / n, k = fl(t / w), s = t - k * w;
  *edge = mn(mn(s, w - s), mn(l, L - l)); *along = s;
  return hash(toi(i * 7.0f + k), toi(j), 113);
}

static Gnd ground(f4 u, f4 v, f4 h, f4 slope) {
  f4 r = len(u, v), a = fbm(u / 210.0f, v / 210.0f, 3, 120), b = fbm(u / 37.0f, v / 37.0f, 3, 124), c = fbm(u / 7.0f, v / 7.0f, 2, 128);
  f4 t = sat(0.42f + 0.42f * a + 0.3f * b + 0.14f * c), wood = S(0), rw = r * (1.0f + 0.5f * a + 0.12f * b); // rw: distance with a wavy edge
  // Close to the project the ground is looked after: greener and more even than the meadow around it.
  f4 yard = smooth(R0 * 1.15f, R0 * 0.5f, rw); t *= 1.0f - 0.7f * yard;
  Gnd g = {COL(0.088f, 0.128f, 0.041f), S(0), S(0), S(0)};
  const C3 lush = COL(0.080f, 0.129f, 0.037f), dry = COL(0.20f, 0.175f, 0.082f), straw = COL(0.30f, 0.235f, 0.115f), soil = COL(0.17f, 0.12f, 0.078f), stone = COL(0.33f, 0.30f, 0.255f), dark = COL(0.155f, 0.145f, 0.135f);
  const C3 leaves = COL(0.060f, 0.092f, 0.026f), needles = COL(0.042f, 0.066f, 0.025f), scrub = COL(0.070f, 0.083f, 0.038f), sand = COL(0.44f, 0.365f, 0.262f), wet = COL(0.19f, 0.155f, 0.112f);
  f4 crag = slope + 0.22f * fbm(u / 24.0f, v / 24.0f, 3, 132);
  switch (id) {
    case NONE: lay(&g, COL(0.500f, 0.486f, 0.452f), S(1), 3); return g; // an even neutral surface
    case OPEN: case RIVER:
      g.c = blend(lush, dry, t * 0.55f);
      wood = smooth(0.62f, 0.70f, groves(u, v, 640) + 0.08f * b) * smooth(700, 1200, rw);
      wood = mx(wood, smooth(3500, 6500, rw) * smooth(0.40f, 0.55f, groves(v, u, 900)));
      lay(&g, blend(leaves, needles, noise(u / 130.0f, v / 130.0f, 142)), wood, 2);
      break;
    case MOUNTAINS: {
      g.c = blend(lush, dry, sat(t * 0.6f + smooth(300, 900, h) * 0.5f));
      wood = smooth(0.40f, 0.47f, groves(u, v, 560) + 0.07f * b + smooth(300, 1700, rw) * 0.34f - smooth(420, 160, rw) * 0.3f);
      wood *= smooth(1.0f, 0.75f, crag) * (1.0f - smooth(520, 700, h + 130.0f * a));
      lay(&g, blend(needles, leaves, noise(u / 160.0f, v / 160.0f, 142) * 0.5f), wood, 2);
      f4 bareK = mx(smooth(0.72f, 1.02f, crag), smooth(720, 1050, h + 170.0f * b));
      lay(&g, blend(COL(0.215f, 0.20f, 0.18f), dark, sat(0.5f + 0.6f * fbm(u / 90.0f, h / 34.0f, 3, 144))), bareK, 1);
      // Snow stays where the ground is not too steep.
      f4 snow = smooth(1010, 1240, h + 210.0f * fbm(u / 340.0f, v / 340.0f, 4, 146)) * smooth(1.45f, 0.9f, crag);
      g.c = blend(g.c, COL(0.78f, 0.80f, 0.84f), snow); g.rock *= 1.0f - 0.6f * snow;
      return g;
    }
    case FOREST:
      g.c = blend(blend(lush, soil, S(0.35f)), dry, t * 0.35f);
      wood = smooth(R0 + 20.0f, R0 + 60.0f, r) * smooth(0.10f, 0.2f, groves(u, v, 420) + 0.1f * b);
      lay(&g, blend(needles, leaves, noise(u / 130.0f, v / 130.0f, 142) * 0.6f), wood, 2);
      break;
    case HILLS:
      g.c = blend(blend(lush, dry, t), straw, smooth(0.1f, 0.6f, a) * 0.5f * (1.0f - 0.85f * yard));
      wood = smooth(0.60f, 0.68f, groves(u, v, 460) + 0.08f * b) * smooth(200, 420, rw);
      wood = mx(wood, smooth(4000, 8000, rw) * 0.7f * smooth(0.35f, 0.5f, groves(v, u, 900)));
      lay(&g, scrub, wood, 2);
      break;
    case LAKE:
      g.c = blend(lush, dry, t * 0.4f);
      wood = smooth(0.42f, 0.50f, groves(u, v, 520) + 0.08f * b + smooth(300, 1300, rw) * 0.30f - smooth(R0 + 260.0f, R0 + 60.0f, rw) * 0.4f);
      lay(&g, blend(needles, leaves, noise(u / 150.0f, v / 150.0f, 142) * 0.8f), wood, 2);
      break;
    case SEA: case MED: case BEACH: {
      f4 d = coastAt(v) - u;
      g.c = id == MED ? blend(blend(dry, straw, sat(t * 0.9f)), lush, yard * 0.38f) : blend(lush, dry, sat(t * 0.8f + smooth(90, 20, d) * 0.4f * (1.0f - 0.7f * yard)));
      if (id == MED) {
        wood = smooth(0.44f, 0.56f, groves(u, v, 210) + 0.16f * b) * smooth(R0 + 20.0f, R0 + 160.0f, rw) * smooth(30, 80, d) * 0.92f;
        lay(&g, scrub, wood, 2);
        lay(&g, stone, smooth(0.62f, 0.8f, noise(u / 31.0f, v / 31.0f, 150) + 0.2f * c) * 0.8f * smooth(R0 + 5.0f, R0 + 60.0f, r), 1);
      } else {
        wood = smooth(0.60f, 0.68f, groves(u, v, 560) + 0.08f * b) * smooth(300, 700, d + 160.0f * a);
        lay(&g, blend(leaves, scrub, S(0.5f)), wood, 2);
      }
      if (id == BEACH) lay(&g, sand, mx(smooth(72, 50, d + 11.0f * b), smooth(R0 + 70.0f, R0 + 22.0f, rw)), 3); // the project stands on sand
      else { lay(&g, blend(stone, sand, S(0.35f)), smooth(26, 13, d + 7.0f * b), 1); lay(&g, sand, smooth(0.45f, 0.62f, noise(u / 23.0f, v / 23.0f, 152)) * smooth(15, 8, d) * (1.0f - smooth(0.5f, 0.9f, slope)), 3); }
      // Wet and dark where the waves reach, pale sand and weed under the water.
      f4 up = h - level;
      lay(&g, id == BEACH ? wet : blend(wet, dark, S(0.5f)), smooth(0.85f, 0.25f, up + 0.25f * c), id == BEACH ? 3 : 1);
      lay(&g, blend(COL(0.30f, 0.27f, 0.20f), COL(0.05f, 0.06f, 0.04f), smooth(0.45f, 0.62f, noise(u / 26.0f, v / 26.0f, 154) + 0.2f * c) * (id == BEACH ? 0.35f : 0.8f)), smooth(-0.1f, -0.9f, up), 3);
      break;
    }
    case DESERT: {
      g.c = blend(COL(0.47f, 0.305f, 0.168f), COL(0.40f, 0.235f, 0.118f), sat(0.5f + 0.5f * a + 0.25f * b)); g.bare = S(1);
      f4 cliff = smooth(0.42f, 0.7f, slope) * smooth(2300, 3400, r), layer = 0.5f + 0.5f * wave(h / 26.0f + 0.35f * a) * 0.6f + 0.2f * wave(h / 7.3f);
      lay(&g, blend(COL(0.27f, 0.15f, 0.088f), COL(0.40f, 0.27f, 0.175f), sat(layer)), cliff, 1);
      return g;
    }
    case FIELDS: case RURAL: {
      f4 edge, s, q = parcel(u, v, &edge, &s), k = fl(q * 7.0f);
      C3 f = blend(COL(0.075f, 0.125f, 0.030f), COL(0.11f, 0.14f, 0.045f), sat(0.5f + 0.4f * a));      // young crops
      f = blend(f, COL(0.33f, 0.245f, 0.105f), pick(k == 1.0f, S(1), S(0)));                             // ripe grain
      f = blend(f, COL(0.165f, 0.112f, 0.072f), pick(k == 2.0f, S(1), S(0)));                            // ploughed earth
      f = blend(f, COL(0.055f, 0.095f, 0.026f), pick(k == 3.0f, S(1), S(0)));                            // clover
      f = blend(f, COL(0.25f, 0.20f, 0.10f), pick(k == 4.0f, S(1), S(0)));                               // stubble
      // Every field has its rows, and the tracks of the tractor every 24 m.
      f4 row = ab(s / 24.0f - fl(s / 24.0f) - 0.5f) * 24.0f;
      f = dim(f, (1.0f - 0.32f * smooth(1.3f, 0.5f, row)) * (1.0f + 0.10f * b + 0.05f * c));
      f4 in = smooth(R0 + 6.0f, R0 + 34.0f, r);
      g.c = blend(blend(lush, dry, t * 0.6f), f, in * smooth(1.5f, 3.4f, edge));
      g.bare = in * smooth(1.5f, 3.4f, edge) * pick(k == 2.0f, S(1), S(0));
      // Hedges and small woods along some of the borders, dirt roads along others.
      f4 hedge = in * smooth(3.4f, 2.2f, edge) * smooth(0.46f, 0.52f, noise(u / 190.0f, v / 190.0f, 160));
      lay(&g, blend(leaves, scrub, S(0.4f)), mx(hedge, smooth(0.68f, 0.74f, groves(u, v, 560) + 0.06f * b) * smooth(350, 700, rw)), 2);
      lay(&g, COL(0.27f, 0.22f, 0.155f), in * smooth(2.2f, 1.2f, edge) * (1.0f - smooth(0.40f, 0.46f, noise(u / 190.0f, v / 190.0f, 160))), 3);
      break;
    }
    case GARDEN: case PARK:
      g.c = blend(COL(0.092f, 0.156f, 0.042f), dry, t * 0.24f);
      wood = smooth(0.56f, 0.64f, groves(u, v, 380) + 0.08f * b) * smooth(450, 900, rw);
      lay(&g, leaves, wood, 2);
      break;
    case URBAN: case NEIGHBORHOOD: {
      float G = id == URBAN ? 120.0f : 70.0f;
      f4 x = u - fl(u / G) * G, y = v - fl(v / G) * G;
      g.c = blend(COL(0.092f, 0.150f, 0.043f), dry, sat(t * 0.45f));
      if (id == URBAN) lay(&g, COL(0.27f, 0.26f, 0.24f), smooth(260, 420, r) * 0.65f, 3);
      f4 in = smooth(R0 + 10.0f, R0 + 22.0f, r);
      lay(&g, COL(0.30f, 0.29f, 0.27f), in * smooth(0.25f, -0.05f, mn(x, y) - 10.8f), 3);
      lay(&g, COL(0.062f, 0.062f, 0.064f), in * smooth(0.12f, -0.12f, mx(1.8f - mn(x, y), mn(x, y) - 9.0f)), 3);
      f4 mid = ab(mn(x, y) - 5.4f), dash = pick(x < y, y, x); dash = ab(dash / 6.0f - fl(dash / 6.0f) - 0.5f);
      lay(&g, COL(0.55f, 0.55f, 0.53f), in * smooth(0.12f, 0.03f, mid) * smooth(0.26f, 0.22f, dash) * smooth(400, 200, r), 3);
      wood = smooth(0.58f, 0.68f, groves(u, v, 700)) * smooth(2600, 3600, rw);
      lay(&g, leaves, wood, 2);
      break;
    }
  }
  // (The fresh green of the yard; sand, rock and woods stay as they are.)
  if (id != BEACH && id != MED) g.c = blend(g.c, COL(0.092f, 0.152f, 0.042f), yard * 0.55f * (1.0f - g.trees) * (1.0f - g.rock) * (1.0f - g.bare));
  // Rock looks out where the ground is steep.
  if (id != NEIGHBORHOOD && id != URBAN) lay(&g, blend(stone, dark, sat(0.45f + 0.5f * fbm(u / 60.0f, h / 21.0f, 3, 144))), smooth(0.66f, 0.98f, crag) * (1.0f - 0.5f * g.trees), 1);
  // Mud and reeds around still water.
  if (id == LAKE || id == RIVER) { f4 up = h - level; lay(&g, blend(soil, wet, S(0.4f)), smooth(1.5f, 0.6f, up + 0.6f * b), 3); lay(&g, COL(0.075f, 0.068f, 0.04f), smooth(0.1f, -0.8f, up), 3); }
  return g;
}

// ------------------------------------------------------------------ the grid around the project

// From the edge of the flat ground to the horizon. Rows of the grid at 0, A, B and 1 lie at r0, ra, rb and the horizon.
#define HORIZON 24000.0f
static float ra, rb, ta, tb;
static float ln_(float x) { union { float f; int32_t i; } q = {x}; float e = (float)((q.i >> 23) - 127); q.i = (q.i & 0x7fffff) | 0x3f800000; float m = q.f, t = (m - 1.41421356f) / (m + 1.41421356f), s = t * t; return (e + 0.5f) * 0.69314718f + 2.0f * t * (1.0f + s * (0.33333333f + s * (0.2f + s * (0.14285714f + s * 0.11111111f)))); }
static float exp_(float x) { x *= 1.44269504f; float k = __builtin_floorf(x), f = x - k; union { int32_t i; float f; } q = {((int32_t)k + 127) << 23}; return q.f * (1.0f + f * (0.69314718f + f * (0.24022651f + f * (0.05550411f + f * (0.00961813f + f * (0.00133336f + f * 0.00015469f)))))); }
static void sincos_(float x, float *s, float *c) { // x in turns
  float y = x - __builtin_floorf(x + 0.5f), z = y * 6.28318531f, q = z * z;
  *s = z * (1.0f + q * (-0.16666667f + q * (0.0083333310f + q * (-0.00019840874f + q * (2.7525562e-6f + q * (-2.5057e-8f + q * 1.5e-10f))))));
  y = x + 0.25f; y -= __builtin_floorf(y + 0.5f); z = y * 6.28318531f; q = z * z;
  *c = z * (1.0f + q * (-0.16666667f + q * (0.0083333310f + q * (-0.00019840874f + q * (2.7525562e-6f + q * (-2.5057e-8f + q * 1.5e-10f)))))); }

/** Sets how the rows of the grid are spread; the four numbers go to the shaders too. */
void EXPORT(spread)(float *out) {
  ra = fmax1(R0 * 3.0f, 260.0f);
  if (id == MOUNTAINS) { ta = 0.22f; tb = 0.92f; rb = 9500.0f; }
  else if (id == MED || id == DESERT || id == LAKE || id == HILLS) { ta = 0.34f; tb = 0.90f; rb = 7500.0f; }
  else { ta = 0.46f; tb = 0.88f; rb = 5500.0f; }
  out[0] = ta; out[1] = tb; out[2] = ra; out[3] = rb;
}
// The far land begins under the flat ground, so that no gap opens between the two.
#define UNDER 0.94f
INL float radius(float t, float r0) {
  if (t <= ta) return r0 * exp_(ln_(ra / r0) * t / ta);
  // Between the two marks the rows stand between even steps of distance and even steps of its logarithm.
  if (t <= tb) { float k = (t - ta) / (tb - ta); return 0.5f * (ra * exp_(ln_(rb / ra) * k) + ra + (rb - ra) * k * k); }
  return rb * exp_(ln_(HORIZON / rb) * (t - tb) / (1.0f - tb));
}

/** Corner points of the mesh: (na + 1) columns × (nr + 1) rows of u, v, height. */
void EXPORT(mesh)(int na, int nr, float *out) {
  for (int i = 0; i <= nr; i++) for (int j = 0; j <= na; j += 4) {
    f4 u, v; float s, c;
    for (int k = 0; k < 4; k++) { int q = j + k > na ? na : j + k; sincos_((float)(q % na) / (float)na, &s, &c); float r = radius((float)i / (float)nr, inner(c) * UNDER); u[k] = c * r; v[k] = s * r; }
    f4 h = height(u, v);
    for (int k = 0; k < 4 && j + k <= na; k++) { float *o = out + (i * (na + 1) + j + k) * 3; o[0] = u[k]; o[1] = v[k]; o[2] = h[k]; }
  }
}

static uint8_t enc[4097];
static uint16_t half(float x) {
  union { float f; uint32_t i; } q = {x}; uint32_t s = (q.i >> 16) & 0x8000u; int32_t e = (int32_t)((q.i >> 23) & 255) - 112;
  if (e <= 0) return (uint16_t)s;
  if (e >= 31) return (uint16_t)(s | 0x7bffu);
  return (uint16_t)(s | (uint32_t)e << 10 | ((q.i >> 13) & 1023u));
}
INL uint8_t byte(float x) { return (uint8_t)(x <= 0.0f ? 0 : x >= 1.0f ? 255 : (int)(x * 255.0f + 0.5f)); }

/** Heights of the grid of the pictures: w columns (angle) × h rows (distance), kept for pictures(); z: w × h, at: the distance of each point. */
void EXPORT(heights)(int w, int h, int j0, int j1, float *z, float *at) {
  for (int j = j0; j < j1; j++) for (int i = 0; i < w; i += 4) {
    f4 u, v, r; float s, c;
    for (int k = 0; k < 4; k++) { sincos_(((float)(i + k) + 0.5f) / (float)w, &s, &c); r[k] = radius(((float)j + 0.5f) / (float)h, inner(c) * UNDER); u[k] = c * r[k]; v[k] = s * r[k]; }
    wasm_v128_store(z + (j - j0) * w + i, (v128_t)height(u, v)); wasm_v128_store(at + (j - j0) * w + i, (v128_t)r);
  }
}

/**
 * Pictures over the grid, rows j0..j1, from its heights (rows z0..z1 of them are there). col: colour (sRGB) and depth of the
 * water over the ground (0..16 m); kind: rock, tree tops, bare ground, and how open the place is; slope: the slopes of the
 * ground along u and v (half floats).
 */
void EXPORT(pictures)(int w, int h, int j0, int j1, int z0, int z1, const float *z, const float *at, uint8_t *col, uint8_t *kind, uint16_t *slope) {
  if (!enc[4096]) for (int i = 0; i <= 4096; i++) { float v = (float)i / 4096.0f; enc[i] = byte(v <= 0.0031308f ? v * 12.92f : 1.055f * exp_(ln_(v) / 2.4f) - 0.055f); }
  #define ROW(q) (((q) < z0 ? z0 : (q) >= z1 ? z1 - 1 : (q)) - z0)
  for (int j = j0; j < j1; j++) for (int i = 0; i < w; i += 4) {
    f4 u, v, su, sv, H, wide, dip; float s[3], c[3];
    for (int k = 0; k < 4; k++) {
      int q = i + k, a = ROW(j - 1) * w, b = ROW(j + 1) * w, m = ROW(j) * w, l = (q + w - 1) % w, n = (q + 1) % w;
      for (int e = 0; e < 3; e++) sincos_(((float)(q + e - 1) + 0.5f) / (float)w, &s[e], &c[e]);
      float r = at[m + q], hh = z[m + q];
      u[k] = c[1] * r; v[k] = s[1] * r; H[k] = hh;
      // The slope that agrees with the steps to the next rows and to the next columns.
      float x1 = c[1] * (at[b + q] - at[a + q]), y1 = s[1] * (at[b + q] - at[a + q]), h1 = z[b + q] - z[a + q];
      float x2 = c[2] * at[m + n] - c[0] * at[m + l], y2 = s[2] * at[m + n] - s[0] * at[m + l], h2 = z[m + n] - z[m + l], det = x1 * y2 - x2 * y1;
      float inv = det > 1e-6f || det < -1e-6f ? 1.0f / det : 0.0f;
      su[k] = (h1 * y2 - h2 * y1) * inv; sv[k] = (x1 * h2 - x2 * h1) * inv;
      // How much higher the land around is, seen over about 1.5 degrees: hollows get less light of the sky.
      int step = w / 240 + 1, far = 1; float gap = 6.2832f * r * (float)step / (float)w;
      while (far < 12 && at[ROW(j + far) * w + q] - r < gap) far++;
      float ar = (z[m + (q + step) % w] + z[m + (q + w - step) % w] + z[ROW(j + far) * w + q] + z[ROW(j - far) * w + q]) * 0.25f;
      wide[k] = gap; dip[k] = ar - hh;
    }
    f4 sl = len(su, sv), open = 1.0f - sat(dip / wide * 1.6f) * 0.6f;
    Gnd g = ground(u, v, H, sl);
    f4 depth = water ? sat((level - H) / 16.0f) : S(0);
    for (int k = 0; k < 4 && i + k < w; k++) {
      uint8_t *o = col + ((j - j0) * w + i + k) * 4, *q = kind + ((j - j0) * w + i + k) * 4; uint16_t *n = slope + ((j - j0) * w + i + k) * 2;
      o[0] = enc[(int)(fmin1(1, fmax1(0, g.c.r[k])) * 4096.0f)]; o[1] = enc[(int)(fmin1(1, fmax1(0, g.c.g[k])) * 4096.0f)]; o[2] = enc[(int)(fmin1(1, fmax1(0, g.c.b[k])) * 4096.0f)]; o[3] = byte(depth[k]);
      q[0] = byte(g.rock[k]); q[1] = byte(g.trees[k]); q[2] = byte(g.bare[k]); q[3] = byte(open[k]);
      n[0] = half(su[k]); n[1] = half(sv[k]);
    }
  }
}

/** For places (u, v): height, steepness, rock, tree tops and bare ground. */
void EXPORT(places)(int n, const float *uv, float *out) {
  for (int i = 0; i < n; i += 4) {
    f4 u, v;
    for (int k = 0; k < 4; k++) { int q = i + k < n ? i + k : n - 1; u[k] = uv[q * 2]; v[k] = uv[q * 2 + 1]; }
    f4 h = height(u, v), s = len(height(u + 1.5f, v) - h, height(u, v + 1.5f) - h) / 1.5f;
    Gnd g = ground(u, v, h, s);
    for (int k = 0; k < 4 && i + k < n; k++) { float *o = out + (i + k) * 5; o[0] = h[k]; o[1] = s[k]; o[2] = g.rock[k]; o[3] = g.trees[k]; o[4] = g.bare[k]; }
  }
}
/** Colours of the flat ground around the project. */
void EXPORT(near)(int n, const float *uv, float *rgb) {
  for (int i = 0; i < n; i += 4) {
    f4 u, v;
    for (int k = 0; k < 4; k++) { int q = i + k < n ? i + k : n - 1; u[k] = uv[q * 2]; v[k] = uv[q * 2 + 1]; }
    Gnd g = ground(u, v, S(0), S(0));
    for (int k = 0; k < 4 && i + k < n; k++) { rgb[(i + k) * 3] = g.c.r[k]; rgb[(i + k) * 3 + 1] = g.c.g[k]; rgb[(i + k) * 3 + 2] = g.c.b[k]; }
  }
}

// ------------------------------------------------------------------ fine structure that repeats

/** Crowns of trees from above: the height of the highest round top over a place, and how bright that tree is. */
static f4 crowns(f4 x, f4 y, int cells, uint32_t s, f4 *tone) {
  f4 best = S(0), hue = S(0.5f), fx = fl(x), fy = fl(y); i4 m = (i4){cells, cells, cells, cells} - 1;
  for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
    f4 cx = fx + (float)a, cy = fy + (float)b; i4 ix = toi(cx) & m, iy = toi(cy) & m;
    f4 px = cx + 0.15f + 0.7f * hash(ix, iy, s), py = cy + 0.15f + 0.7f * hash(ix, iy, s + 1), size = 0.55f + 0.42f * hash(ix, iy, s + 2);
    f4 d = len(x - px, y - py) / size, h = root(mx(1.0f - d * d, S(0))) * size; i4 up = h > best;
    best = pick(up, h, best); hue = pick(up, hash(ix, iy, s + 3), hue);
  }
  *tone = hue; return best;
}

/** Noise that repeats after p steps. */
static f4 rep(f4 x, f4 y, int p, uint32_t s) { period = p; f4 v = noise(x * (float)p, y * (float)p, s); period = 0; return v; }

/** Picture k of the fine structure, n × n: its shade (128 = the mean), slopes along u and v, and a second shade. */
void EXPORT(grain)(int k, int n, uint8_t *out, float *tmp) {
  float mean = 0;
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i += 4) {
    f4 x = {(float)i, (float)i + 1, (float)i + 2, (float)i + 3}, h, t; x = (x + 0.5f) / (float)n; f4 y = S(((float)j + 0.5f) / (float)n), q;
    if (k == 0) { // meadow: tufts and patches
      f4 a = rep(x, y, 8, 200) * 0.5f + rep(x, y, 16, 201) * 0.3f + rep(x, y, 32, 202) * 0.2f, b = rep(x, y, 64, 203) * 0.5f + rep(x, y, 128, 204) * 0.5f, c = rep(x, y, 256, 205);
      h = a * 0.7f + b * 0.55f + c * 0.25f; t = 0.62f + 0.36f * a + 0.55f * b * b + 0.3f * c; q = rep(x, y, 16, 206) * 0.6f + rep(x, y, 64, 207) * 0.4f;
    } else if (k == 1) { // rock: cracks and broken faces
      h = S(0); f4 w = S(1); float a = 1; for (int p = 4, o = 0; p <= n / 2; p *= 2, o++) { f4 r = 1.0f - ab(rep(x, y, p, 210u + (uint32_t)o) * 2.0f - 1.0f); r *= r; h += r * w * a; w = sat(0.25f + r * 1.2f); a *= 0.56f; }
      h *= 0.62f; t = 0.45f + 0.62f * h + 0.2f * rep(x, y, 64, 230); q = rep(x, y, 8, 231);
    } else if (k == 2) { // the tops of a wood
      f4 a, b; period = 0; h = crowns(x * 16.0f, y * 16.0f, 16, 240, &a); f4 h2 = crowns(x * 64.0f, y * 64.0f, 64, 250, &b);
      t = (0.22f + 1.05f * h) * (0.72f + 0.5f * a) * (0.7f + 0.5f * h2); h = h * 1.5f + h2 * 0.28f; q = a;
    } else { // sand: ripples of the wind
      period = 8; f4 w = fbm(x * 8.0f, y * 8.0f, 1, 260), z = wave(y * 40.0f + w * 0.9f + wave(x * 2.0f) * 0.4f);
      h = (z * 0.5f + 0.5f) * (0.06f + 0.94f * smooth(0.45f, 0.8f, rep(x, y, 4, 261))) * 0.42f + rep(x, y, 16, 262) * 0.45f + rep(x, y, 32, 266) * 0.2f + rep(x, y, 128, 263) * 0.1f; t = 0.8f + 0.25f * rep(x, y, 32, 264) + 0.18f * h; q = rep(x, y, 8, 265);
    }
    for (int m = 0; m < 4; m++) { tmp[(j * n + i + m) * 2] = h[m]; tmp[(j * n + i + m) * 2 + 1] = t[m]; mean += t[m]; out[(j * n + i + m) * 4 + 3] = byte(q[m]); }
  }
  period = 0;
  mean /= (float)(n * n);
  static const float STEEP[4] = {10.0f, 26.0f, 15.0f, 9.0f};
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) {
    float *a = tmp + (j * n + ((i + n - 1) & (n - 1))) * 2, *b = tmp + (j * n + ((i + 1) & (n - 1))) * 2, *c = tmp + (((j + n - 1) & (n - 1)) * n + i) * 2, *d = tmp + (((j + 1) & (n - 1)) * n + i) * 2;
    uint8_t *o = out + (j * n + i) * 4; float s = STEEP[k] * (float)n / 512.0f;
    o[0] = byte(0.5f * tmp[(j * n + i) * 2 + 1] / mean); o[1] = byte(0.5f + (b[0] - a[0]) * s * 0.5f); o[2] = byte(0.5f + (d[0] - c[0]) * s * 0.5f);
  }
}
