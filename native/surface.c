// 6.1: the last steps of making a surface picture ready for the graphics card: smaller and smaller copies of it (so a far
// floor neither flickers nor shines like a mirror) and packing in the card's own compressed forms, BC7 for colour with
// roughness and BC5 for the slopes of the relief. A packed picture takes a quarter of the memory of a plain one.
#include <stdint.h>
#include <wasm_simd128.h>

extern uint8_t __heap_base;
static uint8_t *top;
static float LIN[256];
static uint8_t ENC[4097];

static float powf_(float x, float y) {  // for 0 < x <= 1, good to about 1e-4: enough for tables of 8 bit colours
  union { float f; int32_t i; } u = {x};
  float e = (float)(u.i >> 23) - 127.0f; u.i = (u.i & 0x7fffff) | 0x3f800000; float m = u.f;
  float t = (m - 1.41421356f) / (m + 1.41421356f), t2 = t * t, l = e + 0.5f + 2.88539008f * t * (1.0f + t2 * (0.33333333f + t2 * (0.2f + t2 * 0.142857f)));
  l *= y; float k = __builtin_floorf(l), f = l - k;
  float p = 1.0f + f * (0.69314718f + f * (0.24022651f + f * (0.05550411f + f * (0.00961813f + f * 0.00133336f))));
  u.i = (int32_t)(k + 127.0f) << 23; return u.f * p;
}

__attribute__((export_name("init"))) void init(void) {
  top = (uint8_t *)(((uintptr_t)&__heap_base + 15) & ~(uintptr_t)15);
  for (int i = 0; i < 256; i++) { float v = (float)i / 255.0f; LIN[i] = v <= 0.04045f ? v / 12.92f : powf_((v + 0.055f) / 1.055f, 2.4f); }
  for (int i = 0; i <= 4096; i++) { float v = (float)i / 4096.0f; v = v <= 0.0031308f ? v * 12.92f : 1.055f * powf_(v, 1.0f / 2.4f) - 0.055f; ENC[i] = (uint8_t)(v * 255.0f + 0.5f); }
}
__attribute__((export_name("alloc"))) uint8_t *alloc(uint32_t n) {
  uint8_t *p = top; top += (n + 31) & ~15u;
  uint32_t need = (uint32_t)(uintptr_t)top, have = (uint32_t)__builtin_wasm_memory_size(0) << 16;
  if (need > have && __builtin_wasm_memory_grow(0, (need - have + 65535) >> 16) == (__SIZE_TYPE__)-1) return 0;
  return p;
}
__attribute__((export_name("mark"))) uint8_t *mark(void) { return top; }
__attribute__((export_name("release"))) void release(uint8_t *p) { top = p; }

// ------------------------------------------------------------------ smaller copies

/**
 * Halves a picture. col: colour (sRGB) and roughness; slope: slopes around 128 where 127 steps are worth `gain` (0 = no
 * relief). Relief that becomes too small to see turns into roughness, so the brightness of a far surface stays the same.
 */
__attribute__((export_name("halve"))) void halve(const uint8_t *col, const uint8_t *slope, int w, int h, float gain, uint8_t *oc, uint8_t *os) {
  int W = w > 1 ? w >> 1 : 1, H = h > 1 ? h >> 1 : 1; float g = gain / 127.0f, g2 = g * g * 0.25f;
  for (int y = 0; y < H; y++) {
    int y0 = h > 1 ? y * 2 : 0, y1 = y0 + 1 < h ? y0 + 1 : y0;
    for (int x = 0; x < W; x++) {
      int x0 = w > 1 ? x * 2 : 0, x1 = x0 + 1 < w ? x0 + 1 : x0;
      int q[4] = {y0 * w + x0, y0 * w + x1, y1 * w + x0, y1 * w + x1};
      const uint8_t *a = col + q[0] * 4, *b = col + q[1] * 4, *c = col + q[2] * 4, *d = col + q[3] * 4; uint8_t *o = oc + (y * W + x) * 4;
      for (int k = 0; k < 3; k++) o[k] = ENC[(int)((LIN[a[k]] + LIN[b[k]] + LIN[c[k]] + LIN[d[k]]) * 1024.0f + 0.5f)];
      float r = (float)(a[3] + b[3] + c[3] + d[3]) * (0.25f / 255.0f);
      if (slope) {
        int sx = 0, sy = 0, s2 = 0;
        for (int i = 0; i < 4; i++) { int u = slope[q[i] * 2] - 128, v = slope[q[i] * 2 + 1] - 128; sx += u; sy += v; s2 += u * u + v * v; }
        float var = (float)s2 * g2 - (float)(sx * sx + sy * sy) * g2 * 0.25f;
        if (var > 1e-6f) { float al = r * r; r = __builtin_sqrtf(__builtin_sqrtf(al * al + var)); if (r > 1.0f) r = 1.0f; }
        uint8_t *s = os + (y * W + x) * 2; s[0] = (uint8_t)((sx + 514) >> 2); s[1] = (uint8_t)((sy + 514) >> 2);
      }
      o[3] = (uint8_t)(r * 255.0f + 0.5f);
    }
  }
}

// ------------------------------------------------------------------ BC7 (its mode 6: one pair of colours, 16 steps)

static const float WT[16] = {0, 4 / 64.f, 9 / 64.f, 13 / 64.f, 17 / 64.f, 21 / 64.f, 26 / 64.f, 30 / 64.f, 34 / 64.f, 38 / 64.f, 43 / 64.f, 47 / 64.f, 51 / 64.f, 55 / 64.f, 60 / 64.f, 1};

typedef struct { int q[4], p; float v[4]; } End;
static void quant(const float e[4], End *o) {
  float best = 1e30f;
  for (int p = 0; p < 2; p++) {
    int q[4]; float err = 0, v[4];
    for (int k = 0; k < 4; k++) { float x = (e[k] - (float)p) * 0.5f; int i = (int)(x + 0.5f); if (x < 0) i = 0; if (i > 127) i = 127; q[k] = i; v[k] = (float)(i * 2 + p); err += (v[k] - e[k]) * (v[k] - e[k]); }
    if (err < best) { best = err; o->p = p; for (int k = 0; k < 4; k++) { o->q[k] = q[k]; o->v[k] = v[k]; } }
  }
}
static float pick(const float px[16][4], const End *a, const End *b, uint8_t ix[16]) {
  float d[4], l = 0, err = 0;
  for (int k = 0; k < 4; k++) { d[k] = b->v[k] - a->v[k]; l += d[k] * d[k]; }
  float inv = l > 0 ? 1.0f / l : 0;
  for (int i = 0; i < 16; i++) {
    float t = 0; for (int k = 0; k < 4; k++) t += (px[i][k] - a->v[k]) * d[k];
    t *= inv; if (t < 0) t = 0; if (t > 1) t = 1;
    int j = (int)(t * 15.0f + 0.5f); if (j < 15 && WT[j + 1] - t < t - WT[j]) j++; else if (j > 0 && t - WT[j - 1] < WT[j] - t) j--;
    ix[i] = (uint8_t)j; float s = WT[j];
    for (int k = 0; k < 4; k++) { float e = a->v[k] + d[k] * s - px[i][k]; err += e * e; }
  }
  return err;
}
static void block7(const float px[16][4], uint64_t *out) {
  float m[4] = {0}, C[4][4] = {{0}}, ax[4], lo = 1e9f, hi = -1e9f;
  for (int i = 0; i < 16; i++) for (int k = 0; k < 4; k++) m[k] += px[i][k] * 0.0625f;
  for (int i = 0; i < 16; i++) { float d[4]; for (int k = 0; k < 4; k++) d[k] = px[i][k] - m[k]; for (int k = 0; k < 4; k++) for (int j = 0; j < 4; j++) C[k][j] += d[k] * d[j]; }
  int big = 0; for (int k = 1; k < 4; k++) if (C[k][k] > C[big][big]) big = k;
  End a, b; uint8_t ix[16];
  for (int k = 0; k < 4; k++) ax[k] = C[big][k];
  float l = 0; for (int k = 0; k < 4; k++) l += ax[k] * ax[k];
  if (C[big][big] < 0.5f || l <= 0) { quant(m, &a); b = a; pick(px, &a, &b, ix); }
  else {
    for (int it = 0; it < 3; it++) {
      float n[4] = {0}, s = 1.0f / __builtin_sqrtf(l); l = 0;
      for (int k = 0; k < 4; k++) for (int j = 0; j < 4; j++) n[k] += C[k][j] * ax[j] * s;
      for (int k = 0; k < 4; k++) { ax[k] = n[k]; l += n[k] * n[k]; }
    }
    float s = 1.0f / __builtin_sqrtf(l); for (int k = 0; k < 4; k++) ax[k] *= s;
    for (int i = 0; i < 16; i++) { float t = 0; for (int k = 0; k < 4; k++) t += (px[i][k] - m[k]) * ax[k]; if (t < lo) lo = t; if (t > hi) hi = t; }
    float e0[4], e1[4]; for (int k = 0; k < 4; k++) { e0[k] = m[k] + ax[k] * lo; e1[k] = m[k] + ax[k] * hi; }
    quant(e0, &a); quant(e1, &b); float err = pick(px, &a, &b, ix);
    // One more try with the end colours that fit these steps best.
    float A = 0, B = 0, D = 0, X[4] = {0}, Y[4] = {0};
    for (int i = 0; i < 16; i++) { float t = WT[ix[i]], u = 1 - t; A += u * u; B += u * t; D += t * t; for (int k = 0; k < 4; k++) { X[k] += u * px[i][k]; Y[k] += t * px[i][k]; } }
    float det = A * D - B * B;
    if (det > 1e-4f && err > 4.0f) {
      float f0[4], f1[4]; det = 1.0f / det; for (int k = 0; k < 4; k++) { f0[k] = (D * X[k] - B * Y[k]) * det; f1[k] = (A * Y[k] - B * X[k]) * det; }
      End c, d; uint8_t jx[16]; quant(f0, &c); quant(f1, &d);
      if (pick(px, &c, &d, jx) < err) { a = c; b = d; for (int i = 0; i < 16; i++) ix[i] = jx[i]; }
    }
  }
  if (ix[0] > 7) { End t = a; a = b; b = t; for (int i = 0; i < 16; i++) ix[i] = 15 - ix[i]; }
  uint64_t q = 0x40, r = (uint64_t)b.p | (uint64_t)ix[0] << 1;
  for (int k = 0; k < 4; k++) q |= (uint64_t)a.q[k] << (7 + 14 * k) | (uint64_t)b.q[k] << (14 + 14 * k);
  q |= (uint64_t)a.p << 63;
  for (int i = 1; i < 16; i++) r |= (uint64_t)ix[i] << (4 * i);
  out[0] = q; out[1] = r;
}
__attribute__((export_name("bc7"))) void bc7(const uint8_t *src, int w, int h, uint64_t *out) {
  for (int by = 0; by < h; by += 4) for (int bx = 0; bx < w; bx += 4, out += 2) {
    float px[16][4];
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { int X = bx + x < w ? bx + x : w - 1, Y = by + y < h ? by + y : h - 1; const uint8_t *s = src + (Y * w + X) * 4; for (int k = 0; k < 4; k++) px[y * 4 + x][k] = (float)s[k]; }
    block7(px, out);
  }
}

// ------------------------------------------------------------------ BC5 (two channels, 8 steps each)

static uint64_t block4(const uint8_t v[16]) {
  int lo = 255, hi = 0; for (int i = 0; i < 16; i++) { if (v[i] < lo) lo = v[i]; if (v[i] > hi) hi = v[i]; }
  uint64_t o = (uint64_t)hi | (uint64_t)lo << 8; if (hi == lo) return o;
  int d = hi - lo;
  for (int i = 0; i < 16; i++) { int k = ((hi - v[i]) * 14 + d) / (2 * d); uint64_t c = k == 0 ? 0 : k == 7 ? 1 : (uint64_t)k + 1; o |= c << (16 + 3 * i); }
  return o;
}
__attribute__((export_name("bc5"))) void bc5(const uint8_t *src, int w, int h, uint64_t *out) {
  for (int by = 0; by < h; by += 4) for (int bx = 0; bx < w; bx += 4, out += 2) {
    uint8_t a[16], b[16];
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) { int X = bx + x < w ? bx + x : w - 1, Y = by + y < h ? by + y : h - 1; const uint8_t *s = src + (Y * w + X) * 2; a[y * 4 + x] = s[0]; b[y * 4 + x] = s[1]; }
    out[0] = block4(a); out[1] = block4(b);
  }
}
