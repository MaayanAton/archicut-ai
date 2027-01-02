// ArchiCut AI 6.1: removes the grain that is left in a professional render. It runs the "hdr + albedo + normal" network
// of Intel Open Image Denoise (Apache License 2.0; the weights are Intel's, see THIRD_PARTY.md) with a small
// interpreter written for this app: freestanding C, compiled to WebAssembly with 128-bit SIMD.
//
// The network is a U-net of 16 convolutions (3×3) with four halvings. A picture is worked on in tiles; inside a tile the
// fine levels are computed row by row, on demand, so a tile needs little memory (about 100 bytes per pixel).

#include <stddef.h>
#include <stdint.h>
#include <wasm_simd128.h>

#define EXPORT(name) __attribute__((export_name(#name))) name
#define INL static inline __attribute__((always_inline))
typedef v128_t v4;

extern unsigned char __heap_base;
static uint32_t heapTop;
void *EXPORT(alloc)(uint32_t bytes) {
  if (!heapTop) heapTop = (uint32_t)&__heap_base;
  uint32_t p = (heapTop + 15) & ~15u;
  if (p + bytes < p) return 0;
  uint32_t need = (uint32_t)(((uint64_t)p + bytes + 65535) >> 16), have = __builtin_wasm_memory_size(0);
  if (need > have && __builtin_wasm_memory_grow(0, need - have) == (size_t)-1) return 0;
  heapTop = p + bytes;
  return (void *)p;
}
uint32_t EXPORT(mark)(void) { return heapTop; }
void EXPORT(release)(uint32_t m) { heapTop = m; }
void *memcpy(void *d, const void *s, size_t n) { __builtin_memcpy(d, s, n); return d; }
void *memset(void *d, int c, size_t n) { __builtin_memset(d, c, n); return d; }

// ------------------------------------------------------------------ the network's shape and weights

enum { ENC0, ENC1, ENC2, ENC3, ENC4, ENC5A, ENC5B, DEC4A, DEC4B, DEC3A, DEC3B, DEC2A, DEC2B, DEC1A, DEC1B, DEC0, LAYERS };
static const uint8_t shape[LAYERS][2] = {
  {9, 32}, {32, 32}, {32, 48}, {48, 64}, {64, 80}, {80, 96}, {96, 96},
  {160, 112}, {112, 112}, {160, 96}, {96, 96}, {128, 64}, {64, 64}, {73, 64}, {64, 32}, {32, 3},
};
typedef struct { int in, out; float *w, *b; } Conv; // w: [block of 8 outputs][3 rows][3 columns][in][8]
static Conv net[LAYERS];

/**
 * Weights as stored in the app: for every layer, its outputs one after the other: scale and bias (float), then
 * in × 3 × 3 whole numbers (−511…511), four of them packed in five bytes. Returns the number of bytes read.
 */
uint32_t EXPORT(load)(const uint8_t *p) {
  const uint8_t *p0 = p;
  for (int l = 0; l < LAYERS; l++) {
    Conv *k = &net[l];
    int in = k->in = shape[l][0], out = shape[l][1]; k->out = (out + 7) & ~7;
    k->w = alloc((uint32_t)(k->out * in * 9 * 4)); k->b = alloc((uint32_t)k->out * 4);
    if (!k->w || !k->b) return 0;
    memset(k->w, 0, (size_t)(k->out * in * 9 * 4)); memset(k->b, 0, (size_t)k->out * 4);
    for (int o = 0; o < out; o++) {
      float s, b; memcpy(&s, p, 4); memcpy(&b, p + 4, 4); p += 8;
      k->b[o] = b;
      float *w = k->w + (o & ~7) * in * 9 + (o & 7);
      for (int j = 0, n = in * 9; j < n; j += 4, p += 5) {
        uint64_t v = (uint64_t)p[0] | (uint64_t)p[1] << 8 | (uint64_t)p[2] << 16 | (uint64_t)p[3] << 24 | (uint64_t)p[4] << 32;
        for (int q = 0; q < 4 && j + q < n; q++) { int i = (j + q) / 9, c = (j + q) % 9; w[(c * in + i) * 8] = s * (float)((int)(v >> (q * 10) & 1023) - 512); }
      }
    }
  }
  return (uint32_t)(p - p0);
}

// ------------------------------------------------------------------ rows on demand

typedef struct Node Node;
struct Node {
  enum { STORED, CONV, POOL } kind;
  int w, h, c, last;
  float *buf;                 // the last row made (w × c numbers), or the whole stored array
  Node *a, *b; int up;        // inputs; up: input a is half as large and every pixel of it is used 2 × 2 times
  const Conv *k;
  float *ring; int have[3];   // the three input rows in use, with one empty pixel at both ends
};

#if defined(__wasm_relaxed_simd__)
#define MADD(acc, a, b) wasm_f32x4_relaxed_madd(a, b, acc)
#else
#define MADD(acc, a, b) wasm_f32x4_add(acc, wasm_f32x4_mul(a, b))
#endif

static void convRow(const Conv *k, const float *const r[3], int w, float *out, int relu) {
  const int C = k->in, S = k->out, n = 3 * C;
  const v4 zero = wasm_f32x4_splat(0.0f), low = relu ? zero : wasm_f32x4_splat(-1e30f);
  for (int o = 0; o < S; o += 8) {
    const float *W = k->w + o * 9 * C;
    const v4 b0 = wasm_v128_load(k->b + o), b1 = wasm_v128_load(k->b + o + 4);
    int x = 0;
    for (; x + 4 <= w; x += 4) {
      v4 a0 = b0, a1 = b1, c0 = b0, c1 = b1, d0 = b0, d1 = b1, e0 = b0, e1 = b1;
      const float *q = W;
      for (int y = 0; y < 3; y++) {
        const float *p = r[y] + x * C, *p1 = p + C, *p2 = p1 + C, *p3 = p2 + C;
        for (int i = 0; i < n; i++, q += 8) {
          v4 w0 = wasm_v128_load(q), w1 = wasm_v128_load(q + 4), s;
          s = wasm_v128_load32_splat(p + i); a0 = MADD(a0, s, w0); a1 = MADD(a1, s, w1);
          s = wasm_v128_load32_splat(p1 + i); c0 = MADD(c0, s, w0); c1 = MADD(c1, s, w1);
          s = wasm_v128_load32_splat(p2 + i); d0 = MADD(d0, s, w0); d1 = MADD(d1, s, w1);
          s = wasm_v128_load32_splat(p3 + i); e0 = MADD(e0, s, w0); e1 = MADD(e1, s, w1);
        }
      }
      float *t = out + x * S + o;
      wasm_v128_store(t, wasm_f32x4_pmax(a0, low)); wasm_v128_store(t + 4, wasm_f32x4_pmax(a1, low)); t += S;
      wasm_v128_store(t, wasm_f32x4_pmax(c0, low)); wasm_v128_store(t + 4, wasm_f32x4_pmax(c1, low)); t += S;
      wasm_v128_store(t, wasm_f32x4_pmax(d0, low)); wasm_v128_store(t + 4, wasm_f32x4_pmax(d1, low)); t += S;
      wasm_v128_store(t, wasm_f32x4_pmax(e0, low)); wasm_v128_store(t + 4, wasm_f32x4_pmax(e1, low));
    }
    for (; x < w; x++) {
      v4 a0 = b0, a1 = b1; const float *q = W;
      for (int y = 0; y < 3; y++) { const float *p = r[y] + x * C; for (int i = 0; i < n; i++, q += 8) { v4 s = wasm_v128_load32_splat(p + i); a0 = MADD(a0, s, wasm_v128_load(q)); a1 = MADD(a1, s, wasm_v128_load(q + 4)); } }
      float *t = out + x * S + o;
      wasm_v128_store(t, wasm_f32x4_pmax(a0, low)); wasm_v128_store(t + 4, wasm_f32x4_pmax(a1, low));
    }
  }
}

static const float *row(Node *n, int y);

/** One padded input row of a convolution: the pixels of both inputs side by side. */
static void gather(Node *n, int y, float *t) {
  const int C = n->k->in, w = n->w;
  if (y < 0 || y >= n->h) { memset(t, 0, (size_t)((w + 2) * C) * 4); return; }
  memset(t, 0, (size_t)C * 4); memset(t + (w + 1) * C, 0, (size_t)C * 4);
  t += C;
  const int ca = n->a->c, cb = n->b ? n->b->c : 0;
  const float *a = row(n->a, n->up ? y >> 1 : y);
  if (n->up) for (int x = 0; x < w; x++) memcpy(t + x * C, a + (x >> 1) * ca, (size_t)ca * 4);
  else if (!cb) memcpy(t, a, (size_t)(w * ca) * 4);
  else for (int x = 0; x < w; x++) memcpy(t + x * C, a + x * ca, (size_t)ca * 4);
  if (cb) { const float *b = row(n->b, y); for (int x = 0; x < w; x++) memcpy(t + x * C + ca, b + x * cb, (size_t)cb * 4); }
}

static const float *row(Node *n, int y) {
  if (n->kind == STORED) return n->buf + y * n->w * n->c;
  if (y == n->last) return n->buf;
  if (n->kind == POOL) {
    for (int j = 0; j < 2; j++) {
      const float *s = row(n->a, 2 * y + j); float *t = n->buf;
      for (int x = 0; x < n->w; x++, s += 2 * n->c, t += n->c) for (int c = 0; c < n->c; c += 4) {
        v4 m = wasm_f32x4_pmax(wasm_v128_load(s + c), wasm_v128_load(s + n->c + c));
        wasm_v128_store(t + c, j ? wasm_f32x4_pmax(m, wasm_v128_load(t + c)) : m);
      }
    }
  } else {
    const int len = (n->w + 2) * n->k->in; const float *r[3];
    for (int j = 0; j < 3; j++) {
      int q = y - 1 + j, s = (q + 3) % 3;
      if (n->have[s] != q) { gather(n, q, n->ring + s * len); n->have[s] = q; }
      r[j] = n->ring + s * len;
    }
    convRow(n->k, r, n->w, n->buf, n->k != &net[DEC0]);
  }
  n->last = y;
  return n->buf;
}

static Node nodes[40]; static int nNode;
static Node *mk(int kind, int w, int h, int c) {
  Node *n = &nodes[nNode++];
  memset(n, 0, sizeof *n);
  n->kind = kind; n->w = w; n->h = h; n->c = c; n->last = -1;
  n->buf = alloc((uint32_t)((kind == STORED ? h : 1) * w * c) * 4);
  return n;
}
static Node *conv(int layer, Node *a, int up, Node *b) {
  Node *n = mk(CONV, up ? a->w * 2 : a->w, up ? a->h * 2 : a->h, net[layer].out);
  n->k = &net[layer]; n->a = a; n->b = b; n->up = up;
  n->ring = alloc((uint32_t)((n->w + 2) * n->k->in * 3) * 4);
  n->have[0] = n->have[1] = n->have[2] = -9;
  return n;
}
static Node *pool(Node *a) { Node *n = mk(POOL, a->w / 2, a->h / 2, a->c); n->a = a; return n; }
/** Computes all rows of a node into an array of its own. */
static Node *keep(Node *n) {
  Node *s = mk(STORED, n->w, n->h, n->c);
  if (!s->buf) return 0;
  const int len = n->w * n->c;
  for (int y = 0; y < n->h; y++) memcpy(s->buf + y * len, row(n, y), (size_t)len * 4);
  return s;
}

/**
 * Cleans one tile of w × h pixels (multiples of 16). in: 9 numbers per pixel (light on the network's own scale, colour of
 * the surface, its direction as 0…1); out: 3 numbers per pixel, on the same scale. Returns 0 when there is no memory.
 */
int EXPORT(run)(float *in, int w, int h, float *out) {
  uint32_t m = heapTop;
  nNode = 0;
  Node *src = &nodes[nNode++];
  memset(src, 0, sizeof *src);
  src->kind = STORED; src->w = w; src->h = h; src->c = 9; src->buf = in;
  Node *p1 = keep(pool(conv(ENC1, conv(ENC0, src, 0, 0), 0, 0))); if (!p1) goto fail;
  Node *p2 = keep(pool(conv(ENC2, p1, 0, 0))); if (!p2) goto fail;
  Node *p3 = keep(pool(conv(ENC3, p2, 0, 0))); if (!p3) goto fail;
  Node *p4 = keep(pool(conv(ENC4, p3, 0, 0))); if (!p4) goto fail;
  Node *e5 = keep(conv(ENC5B, conv(ENC5A, p4, 0, 0), 0, 0)); if (!e5) goto fail;
  Node *d4 = keep(conv(DEC4B, conv(DEC4A, e5, 1, p3), 0, 0)); if (!d4) goto fail;
  Node *d3 = keep(conv(DEC3B, conv(DEC3A, d4, 1, p2), 0, 0)); if (!d3) goto fail;
  Node *d2 = conv(DEC2B, conv(DEC2A, d3, 1, p1), 0, 0);
  Node *d0 = conv(DEC0, conv(DEC1B, conv(DEC1A, d2, 1, src), 0, 0), 0, 0);
  if (!d0->ring) goto fail;
  for (int y = 0; y < h; y++) {
    const float *r = row(d0, y);
    for (int x = 0; x < w; x++, r += d0->c, out += 3) { out[0] = r[0]; out[1] = r[1]; out[2] = r[2]; }
  }
  heapTop = m;
  return 1;
fail:
  heapTop = m;
  return 0;
}
