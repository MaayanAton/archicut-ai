// ArchiCut AI 6.1: the light simulation of the professional render. A path tracer in freestanding C, compiled to
// WebAssembly with 128-bit SIMD (see build.sh) and run by several web workers at once, each on its own tiles.
// It follows light the way a camera sees it: from the eye, through glass and off mirrors, from wall to wall, until it
// reaches the sun, the sky or a lamp. Units are the app's own (mm, Z up) and the light scale is the live view's, so a
// picture has the same materials, sun and lamps as the 3D view it was started from.
//
// Memory: a simple bump allocator. JavaScript allocates and fills the arrays (see src/tracer/core.ts), then calls
// build() once and render() for every tile.

#include <stddef.h>
#include <stdint.h>
#include <wasm_simd128.h>

#define EXPORT(name) __attribute__((export_name(#name))) name
#define INL static inline __attribute__((always_inline))
typedef v128_t v4;

#define PI 3.14159265358979f
#define FAR 1e30f

// ------------------------------------------------------------------ memory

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
void *memmove(void *d, const void *s, size_t n) { __builtin_memmove(d, s, n); return d; }
void *memset(void *d, int c, size_t n) { __builtin_memset(d, c, n); return d; }

// ------------------------------------------------------------------ mathematics

INL float fsqrt(float x) { return __builtin_sqrtf(x); }
INL float ffabs(float x) { return __builtin_fabsf(x); }
INL float ffloor(float x) { return __builtin_floorf(x); }
INL float fmin2(float a, float b) { return a < b ? a : b; }
INL float fmax2(float a, float b) { return a > b ? a : b; }
INL float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
INL float sat(float x) { return clampf(x, 0.0f, 1.0f); }
INL float sq(float x) { return x * x; }
INL float smoothstep(float a, float b, float x) { float t = sat((x - a) / (b - a)); return t * t * (3.0f - 2.0f * t); }

typedef union { float f; uint32_t u; int32_t i; } Bits;

/** 2^x (relative error about 2e-6). */
static float exp2f_(float x) {
  x = clampf(x, -126.0f, 127.0f);
  float n = ffloor(x), f = x - n;
  float p = 1.0f + f * (0.6931472f + f * (0.2402265f + f * (0.0555041f + f * (0.0096181f + f * 0.0013333f + f * f * 0.000154f))));
  Bits b; b.i = ((int32_t)n + 127) << 23;
  return p * b.f;
}
/** log2(x) for x > 0 (absolute error about 1e-5). */
static float log2f_(float x) {
  Bits b; b.f = x < 1e-37f ? 1e-37f : x;
  int32_t e = (b.i >> 23) - 127;
  b.i = (b.i & 0x7fffff) | 0x3f800000;
  float m = b.f;
  if (m > 1.41421356f) { m *= 0.5f; e++; }
  float t = (m - 1.0f) / (m + 1.0f), t2 = t * t;
  return (float)e + t * (2.8853900f + t2 * (0.9618007f + t2 * (0.5773502f + t2 * 0.4342f)));
}
INL float expf_(float x) { return exp2f_(x * 1.44269504f); }
INL float powf_(float a, float b) { return a <= 0.0f ? 0.0f : exp2f_(b * log2f_(a)); }

/** Sine and cosine of 2πu. */
static void sincos2pi(float u, float *s, float *c) {
  u -= ffloor(u);
  float x = u * 4.0f;
  int q = (int)(x + 0.5f);
  float a = (x - (float)q) * (PI * 0.5f), a2 = a * a;
  float sn = a * (1.0f + a2 * (-0.16666667f + a2 * (0.0083333310f - a2 * 0.00019840874f)));
  float cs = 1.0f + a2 * (-0.5f + a2 * (0.041666638f + a2 * (-0.0013888378f + a2 * 0.000024760495f)));
  switch (q & 3) {
    case 0: *s = sn; *c = cs; break;
    case 1: *s = cs; *c = -sn; break;
    case 2: *s = -sn; *c = -cs; break;
    default: *s = -cs; *c = sn;
  }
}
/** atan2(y, x), error about 1e-5 rad. */
static float atan2f_(float y, float x) {
  float ax = ffabs(x), ay = ffabs(y), mx = fmax2(ax, ay), mn = fmin2(ax, ay);
  if (mx < 1e-30f) return 0.0f;
  float a = mn / mx, s = a * a;
  float r = ((((((-0.0040540580f * s + 0.0218612288f) * s - 0.0559098861f) * s + 0.0964200441f) * s - 0.1390853351f) * s + 0.1994653599f) * s - 0.3332985605f) * s * a + a;
  if (ay > ax) r = PI * 0.5f - r;
  if (x < 0.0f) r = PI - r;
  return y < 0.0f ? -r : r;
}

typedef struct { float x, y, z; } Vec;
INL Vec V(float x, float y, float z) { Vec v = { x, y, z }; return v; }
INL Vec add(Vec a, Vec b) { return V(a.x + b.x, a.y + b.y, a.z + b.z); }
INL Vec sub(Vec a, Vec b) { return V(a.x - b.x, a.y - b.y, a.z - b.z); }
INL Vec mul(Vec a, Vec b) { return V(a.x * b.x, a.y * b.y, a.z * b.z); }
INL Vec scl(Vec a, float k) { return V(a.x * k, a.y * k, a.z * k); }
INL Vec mad(Vec a, Vec b, float k) { return V(a.x + b.x * k, a.y + b.y * k, a.z + b.z * k); }
INL Vec neg(Vec a) { return V(-a.x, -a.y, -a.z); }
INL float dot(Vec a, Vec b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
INL Vec cross(Vec a, Vec b) { return V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
INL float len(Vec a) { return fsqrt(dot(a, a)); }
INL Vec norm(Vec a) { float l = dot(a, a); return l > 0.0f ? scl(a, 1.0f / fsqrt(l)) : V(0, 0, 1); }
INL Vec lerp(Vec a, Vec b, float t) { return V(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t); }
INL float lum(Vec c) { return 0.2126f * c.x + 0.7152f * c.y + 0.0722f * c.z; }
INL float max3(Vec c) { return fmax2(c.x, fmax2(c.y, c.z)); }

/** An orthonormal basis around n (Duff et al. 2017). */
INL void basis(Vec n, Vec *t, Vec *b) {
  float s = n.z >= 0.0f ? 1.0f : -1.0f, a = -1.0f / (s + n.z), c = n.x * n.y * a;
  *t = V(1.0f + s * n.x * n.x * a, s * c, -s * n.x);
  *b = V(c, s + n.y * n.y * a, -n.y);
}

// ------------------------------------------------------------------ random numbers: Owen-scrambled (0,2) sequences

INL uint32_t rev32(uint32_t x) {
  x = (x << 16) | (x >> 16);
  x = ((x & 0x00ff00ffu) << 8) | ((x >> 8) & 0x00ff00ffu);
  x = ((x & 0x0f0f0f0fu) << 4) | ((x >> 4) & 0x0f0f0f0fu);
  x = ((x & 0x33333333u) << 2) | ((x >> 2) & 0x33333333u);
  return ((x & 0x55555555u) << 1) | ((x >> 1) & 0x55555555u);
}
INL uint32_t lkhash(uint32_t x, uint32_t s) {
  x ^= x * 0x3d20adeau; x += s; x *= (s >> 16) | 1u; x ^= x * 0x05526c56u; x ^= x * 0x53a22864u;
  return x;
}
INL uint32_t mix32(uint32_t x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
INL uint32_t sobolY(uint32_t v) {
  v ^= (v >> 16) & 0x0000ffffu; v ^= (v >> 8) & 0x00ff00ffu; v ^= (v >> 4) & 0x0f0f0f0fu; v ^= (v >> 2) & 0x33333333u; v ^= (v >> 1) & 0x55555555u;
  return v;
}
typedef struct { uint32_t ridx, seed; } Samp;
INL float unit(uint32_t x) { return (float)(x >> 8) * 5.9604645e-8f; }
/** Two numbers in [0,1) for a dimension pair of the current sample. */
INL void pair(const Samp *s, uint32_t dim, float *a, float *b) {
  uint32_t h = mix32(s->seed + dim * 0x9e3779b9u);
  uint32_t i = rev32(lkhash(s->ridx, h));
  *a = unit(rev32(lkhash(i, mix32(h ^ 0x51633e2du))));
  *b = unit(rev32(lkhash(sobolY(i), mix32(h ^ 0x68bc21ebu))));
}

// ------------------------------------------------------------------ scene

enum { M_GLASS = 1, M_WATER = 2, M_CUT = 4, M_VCOL = 8, M_FOLIAGE = 16, M_HOLES = 32, M_NOSHADOW = 64, M_TINT = 128, M_ALPHA = 256, M_FLAT = 512, M_GLOW = 1024, M_FROST = 2048, M_UV1 = 4096, M_SURF = 8192, M_LEAF = 16384 };

typedef struct {
  float base[3], opacity;        // linear colour (glass, water and tints: colour of the light let through)
  float rough, metal, f0, spec;  // f0: mirror reflection straight on; spec: its strength
  float cc, ccRough, sheen, sheenRough;
  float sheenC[3], trans;        // trans: part of the diffuse light that goes through (curtains, leaves, lamp shades)
  float emis[3], nscale;         // nscale: strength of the relief map
  float uvm[6], bump, foam;
  int32_t tex, ntex, atex, etex; // textures: colour, relief, opacity, emission (-1 = none)
  // lamp: 1 when a lamp of the scene stands for this glowing part; rtex: roughness picture; stex (with M_SURF): slopes of a
  // composed surface, where bump = the slope of the full value, and the opacity of its colour picture is its roughness
  // M_LEAF: a card with a picture of a twig (outline in its opacity, slopes in stex); its corners hold the direction out of the crown
  int32_t flags, lamp, rtex, stex;
  float uv1[4];                  // with M_UV1 the relief has its own place in the picture, kept in the corner colours: first u, v and step per unit
} Mat;                           // 160 bytes

typedef struct { int32_t off, w, h, kind; } Tex; // kind 0 = sRGB RGBA8, 1 = linear RGBA8, 2 = relief xy (2 bytes), 3 = one byte, 4 = colour in BC7 blocks (mode 6), 5 = slopes in BC5 blocks, 6 = slopes in plain bytes

typedef struct { float b[6][4]; int32_t c[4]; int32_t pad[4]; } Node; // min x, max x, min y, …; 128 bytes
typedef struct { float v0[3][4], e1[3][4], e2[3][4]; uint32_t id[4]; } Pack; // 160 bytes

typedef struct {
  float m[12], inv[12];          // rows of the object → world and world → object transforms
  float tint[3]; int32_t mesh;
  int32_t obj, r0, r1, r2;
} Inst;                          // 128 bytes

typedef struct { float p[3], r; float I[3], range; float ax[3]; int32_t type; float c0, c1; int32_t obj; float space; } Lamp; // 64 bytes; type 0 point, 1 spot, 2 strip (ax: half of its length; c0, c1, range: which way it shines, see stripLobe); space: the room it is in (light probes)
typedef struct { float c[3], hw; float n[3], hh; float a[3], area; float b[3], lum; } Portal; // 64 bytes
typedef struct { float cx, cy, hw, hh, cs, sn, round, r; } Hole;

static struct {
  float *pos; int16_t *nrm; float *uv; uint8_t *col; uint32_t *tri; uint16_t *tmat, *tobj;
  Mat *mat; Tex *tex; uint8_t *px; Inst *inst; Lamp *lamp; Portal *portal; Hole *hole; uint8_t *objFlag;
  uint32_t nVert, nTri, nMat, nTex, nInst, nLamp, nPortal, nHole, nMesh;
  uint32_t *mesh; // firstTri, nTri per mesh; mesh 0 is the world
  Node *node; Pack *pack; uint32_t nNode, nPack; int32_t root[4096];
  // environment: RGB9E5 equirectangular picture (z up) and its sampling table
  uint32_t *env; int32_t ew, eh; float envK; float *cdfY, *cdfX, *cellP; float envLum;
  Vec sunDir, sunE; float sunCos, sunRad;
  Vec inLo, inHi; // the building's box: inside it the windows are aimed at
} S;

static struct {
  int32_t type; Vec o, r, u, f; float ax, bx, ay, by, lens, focus; // direction = f + r (ax·X + bx) + u (ay·Y + by), X, Y in −1…1
  int32_t W, H; float clampI; int32_t maxDepth; uint32_t seed; float vis;
} C;

_Static_assert(sizeof(Mat) == 160 && sizeof(Inst) == 128 && sizeof(Lamp) == 64 && sizeof(Portal) == 64 && sizeof(Node) == 128 && sizeof(Pack) == 160, "sizes shared with core.ts");

static uint64_t nRays;
double EXPORT(rays)(void) { return (double)nRays; }

static float srgbLut[256];

void EXPORT(set_geometry)(float *pos, int16_t *nrm, float *uv, uint8_t *col, uint32_t nv, uint32_t *tri, uint16_t *tmat, uint16_t *tobj, uint32_t nt) {
  S.pos = pos; S.nrm = nrm; S.uv = uv; S.col = col; S.nVert = nv; S.tri = tri; S.tmat = tmat; S.tobj = tobj; S.nTri = nt;
}
void EXPORT(set_meshes)(uint32_t *mesh, uint32_t n, Inst *inst, uint32_t ni) { S.mesh = mesh; S.nMesh = n > 4096 ? 4096 : n; S.inst = inst; S.nInst = ni; }
void EXPORT(set_materials)(Mat *m, uint32_t n, uint8_t *objFlag) { S.mat = m; S.nMat = n; S.objFlag = objFlag; }
void EXPORT(set_textures)(Tex *t, uint32_t n, uint8_t *px) { S.tex = t; S.nTex = n; S.px = px; }
static int glowOk; // the light of strips on what is next to them is worked out (makeGlow)
void EXPORT(set_lamps)(Lamp *l, uint32_t n) { S.lamp = l; S.nLamp = n; glowOk = 0; }
void EXPORT(set_portals)(Portal *p, uint32_t n, float x0, float y0, float z0, float x1, float y1, float z1) {
  S.portal = p; S.nPortal = n > 64 ? 64 : n; S.inLo = V(x0, y0, z0); S.inHi = V(x1, y1, z1);
}
void EXPORT(set_holes)(Hole *h, uint32_t n) { S.hole = h; S.nHole = n; }
void EXPORT(set_sun)(float x, float y, float z, float r, float g, float b, float radius) {
  S.sunDir = norm(V(x, y, z)); S.sunE = V(r, g, b); S.sunRad = radius; S.sunCos = fsqrt(1.0f - fmin2(0.5f, radius * radius));
}

// ------------------------------------------------------------------ building the tree

typedef struct { float lo[3], hi[3]; } Box;
typedef struct { float lo[3]; int32_t a; float hi[3]; int32_t n; } BNode; // leaf: n > 0 references from a; inner: children a, a + 1

static struct { Box *box; uint32_t *ref; BNode *bn; uint32_t nb; uint32_t instBase; } B;

INL float area(const float *lo, const float *hi) {
  float x = hi[0] - lo[0], y = hi[1] - lo[1], z = hi[2] - lo[2];
  return x * y + y * z + z * x;
}
#define NBIN 16
typedef struct { float lo[3], hi[3]; int n; } Bin;
INL void binClear(Bin *b) { for (int k = 0; k < 3; k++) { b->lo[k] = FAR; b->hi[k] = -FAR; } b->n = 0; }
INL void grow(float *lo, float *hi, const float *l2, const float *h2) {
  for (int k = 0; k < 3; k++) { if (l2[k] < lo[k]) lo[k] = l2[k]; if (h2[k] > hi[k]) hi[k] = h2[k]; }
}

/** Splits the references of a node by the surface area heuristic until every leaf fits one pack of four triangles. */
static void splitTree(uint32_t rootNode) {
  uint32_t st[128]; int sp = 0; st[sp++] = rootNode;
  while (sp) {
    BNode *nd = &B.bn[st[--sp]];
    uint32_t first = (uint32_t)nd->a, n = (uint32_t)nd->n;
    float clo[3] = { FAR, FAR, FAR }, chi[3] = { -FAR, -FAR, -FAR };
    int inst = 0;
    for (uint32_t i = first; i < first + n; i++) {
      const Box *b = &B.box[B.ref[i]];
      if (B.ref[i] >= B.instBase) inst++;
      for (int k = 0; k < 3; k++) { float c = b->lo[k] + b->hi[k]; if (c < clo[k]) clo[k] = c; if (c > chi[k]) chi[k] = c; }
    }
    if (n == 1 || (n <= 4 && !inst)) continue;
    int bestA = -1, bestS = 0; float best = FAR;
    for (int ax = 0; ax < 3; ax++) {
      float w = chi[ax] - clo[ax];
      if (!(w > 1e-6f)) continue;
      float k = (float)NBIN * 0.99999f / w;
      Bin bins[NBIN];
      for (int i = 0; i < NBIN; i++) binClear(&bins[i]);
      for (uint32_t i = first; i < first + n; i++) {
        const Box *b = &B.box[B.ref[i]];
        int q = (int)((b->lo[ax] + b->hi[ax] - clo[ax]) * k);
        q = q < 0 ? 0 : q >= NBIN ? NBIN - 1 : q;
        bins[q].n++; grow(bins[q].lo, bins[q].hi, b->lo, b->hi);
      }
      float ra[NBIN]; int rn[NBIN];
      Bin acc; binClear(&acc);
      for (int i = NBIN - 1; i > 0; i--) { acc.n += bins[i].n; grow(acc.lo, acc.hi, bins[i].lo, bins[i].hi); rn[i] = acc.n; ra[i] = acc.n ? area(acc.lo, acc.hi) : 0.0f; }
      binClear(&acc);
      for (int i = 0; i < NBIN - 1; i++) {
        acc.n += bins[i].n; grow(acc.lo, acc.hi, bins[i].lo, bins[i].hi);
        if (!acc.n || !rn[i + 1]) continue;
        float cost = area(acc.lo, acc.hi) * (float)((acc.n + 3) >> 2) + ra[i + 1] * (float)((rn[i + 1] + 3) >> 2);
        if (cost < best) { best = cost; bestA = ax; bestS = i; }
      }
    }
    uint32_t mid;
    if (bestA < 0) mid = first + n / 2;
    else {
      float k = (float)NBIN * 0.99999f / (chi[bestA] - clo[bestA]);
      uint32_t i = first, j = first + n;
      while (i < j) {
        const Box *b = &B.box[B.ref[i]];
        int q = (int)((b->lo[bestA] + b->hi[bestA] - clo[bestA]) * k);
        q = q < 0 ? 0 : q >= NBIN ? NBIN - 1 : q;
        if (q <= bestS) i++; else { j--; uint32_t t = B.ref[i]; B.ref[i] = B.ref[j]; B.ref[j] = t; }
      }
      mid = i;
      if (mid == first || mid == first + n) mid = first + n / 2;
    }
    uint32_t c = B.nb; B.nb += 2;
    BNode *l = &B.bn[c], *r = &B.bn[c + 1];
    l->a = (int32_t)first; l->n = (int32_t)(mid - first); r->a = (int32_t)mid; r->n = (int32_t)(first + n - mid);
    for (int s = 0; s < 2; s++) {
      BNode *q = s ? r : l;
      for (int k = 0; k < 3; k++) { q->lo[k] = FAR; q->hi[k] = -FAR; }
      for (int32_t i = q->a; i < q->a + q->n; i++) grow(q->lo, q->hi, B.box[B.ref[i]].lo, B.box[B.ref[i]].hi);
    }
    nd->a = (int32_t)c; nd->n = 0;
    st[sp++] = c; st[sp++] = c + 1;
  }
}

#define LEAF 0x80000000u
#define ILEAF 0xc0000000u
#define CHECK 0x80000000u

static uint32_t triFlags(uint32_t t) {
  const Mat *m = &S.mat[S.tmat[t]];
  int f = m->flags & (M_GLASS | M_WATER | M_CUT | M_HOLES | M_NOSHADOW | M_TINT | M_ALPHA);
  return f || (S.objFlag && (S.objFlag[S.tobj[t]] & 9)) ? CHECK : 0;
}

static int32_t emitLeaf(const BNode *q) {
  if (B.ref[q->a] >= B.instBase) return (int32_t)(ILEAF | (B.ref[q->a] - B.instBase));
  Pack *p = &S.pack[S.nPack];
  memset(p, 0, sizeof(Pack));
  for (int i = 0; i < 4; i++) {
    if (i >= q->n) { p->id[i] = 0x7fffffffu; continue; }
    uint32_t t = B.ref[q->a + i];
    const float *a = &S.pos[S.tri[t * 3] * 3], *b = &S.pos[S.tri[t * 3 + 1] * 3], *c = &S.pos[S.tri[t * 3 + 2] * 3];
    for (int k = 0; k < 3; k++) { p->v0[k][i] = a[k]; p->e1[k][i] = b[k] - a[k]; p->e2[k][i] = c[k] - a[k]; }
    p->id[i] = t | triFlags(t);
  }
  return (int32_t)(LEAF | S.nPack++);
}

/** Turns the binary tree into a tree of four-wide nodes. */
static int32_t collapse(uint32_t bRoot) {
  if (B.bn[bRoot].n) return emitLeaf(&B.bn[bRoot]);
  struct { uint32_t b, out; } st[256]; int sp = 0;
  uint32_t root = S.nNode++;
  st[sp].b = bRoot; st[sp++].out = root;
  while (sp) {
    sp--;
    uint32_t bi = st[sp].b, out = st[sp].out;
    uint32_t ch[4]; int n = 2;
    ch[0] = (uint32_t)B.bn[bi].a; ch[1] = ch[0] + 1;
    while (n < 4) {
      int pick = -1; float best = -1.0f;
      for (int i = 0; i < n; i++) { const BNode *q = &B.bn[ch[i]]; if (!q->n) { float a = area(q->lo, q->hi); if (a > best) { best = a; pick = i; } } }
      if (pick < 0) break;
      uint32_t a = (uint32_t)B.bn[ch[pick]].a;
      ch[pick] = a; ch[n++] = a + 1;
    }
    Node *nd = &S.node[out];
    for (int i = 0; i < 4; i++) {
      if (i >= n) { for (int k = 0; k < 3; k++) { nd->b[k * 2][i] = FAR; nd->b[k * 2 + 1][i] = -FAR; } nd->c[i] = 0; continue; }
      const BNode *q = &B.bn[ch[i]];
      for (int k = 0; k < 3; k++) { nd->b[k * 2][i] = q->lo[k]; nd->b[k * 2 + 1][i] = q->hi[k]; }
      if (q->n) nd->c[i] = emitLeaf(q);
      else { uint32_t c = S.nNode++; nd->c[i] = (int32_t)c; st[sp].b = ch[i]; st[sp++].out = c; }
    }
  }
  return (int32_t)root;
}

INL Vec xfP(const float *m, Vec p) { return V(m[0] * p.x + m[1] * p.y + m[2] * p.z + m[3], m[4] * p.x + m[5] * p.y + m[6] * p.z + m[7], m[8] * p.x + m[9] * p.y + m[10] * p.z + m[11]); }
INL Vec xfD(const float *m, Vec p) { return V(m[0] * p.x + m[1] * p.y + m[2] * p.z, m[4] * p.x + m[5] * p.y + m[6] * p.z, m[8] * p.x + m[9] * p.y + m[10] * p.z); }
/** A normal through the inverse transform (row vector times matrix). */
INL Vec xfN(const float *inv, Vec n) { return V(inv[0] * n.x + inv[4] * n.y + inv[8] * n.z, inv[1] * n.x + inv[5] * n.y + inv[9] * n.z, inv[2] * n.x + inv[6] * n.y + inv[10] * n.z); }

static void invert(const float *m, float *o) {
  float a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
  float A = e * i - f * h, Bb = f * g - d * i, Cc = d * h - e * g, det = a * A + b * Bb + c * Cc;
  float k = ffabs(det) > 1e-30f ? 1.0f / det : 0.0f;
  o[0] = A * k; o[1] = (c * h - b * i) * k; o[2] = (b * f - c * e) * k;
  o[4] = Bb * k; o[5] = (a * i - c * g) * k; o[6] = (c * d - a * f) * k;
  o[8] = Cc * k; o[9] = (b * g - a * h) * k; o[10] = (a * e - b * d) * k;
  o[3] = -(o[0] * m[3] + o[1] * m[7] + o[2] * m[11]);
  o[7] = -(o[4] * m[3] + o[5] * m[7] + o[6] * m[11]);
  o[11] = -(o[8] * m[3] + o[9] * m[7] + o[10] * m[11]);
}

/**
 * Builds the trees of all meshes. `keep` is the end of the arrays that stay; what lies above it (the positions) is
 * only needed here and its memory is used again. Returns the number of nodes, 0 when memory ran out.
 */
uint32_t EXPORT(build)(uint32_t keep) {
  for (int i = 0; i < 256; i++) { float c = (float)i / 255.0f; srgbLut[i] = c <= 0.04045f ? c / 12.92f : powf_((c + 0.055f) / 1.055f, 2.4f); }
  uint32_t nref = S.nTri + S.nInst;
  B.instBase = S.nTri;
  B.box = alloc((nref + 1) * sizeof(Box));
  B.ref = alloc((nref + 1) * 4);
  B.bn = alloc((2 * nref + 2) * sizeof(BNode));
  if (!B.box || !B.ref || !B.bn) return 0;
  for (uint32_t t = 0; t < S.nTri; t++) {
    Box *b = &B.box[t];
    for (int k = 0; k < 3; k++) {
      float a = S.pos[S.tri[t * 3] * 3 + k], c = S.pos[S.tri[t * 3 + 1] * 3 + k], d = S.pos[S.tri[t * 3 + 2] * 3 + k];
      b->lo[k] = fmin2(a, fmin2(c, d)); b->hi[k] = fmax2(a, fmax2(c, d));
    }
  }
  // The trees of the shared meshes first: the world's tree needs their boxes.
  S.nNode = S.nPack = 0;
  B.nb = 0;
  uint32_t *roots = alloc(S.nMesh * 4 + 16);
  if (!roots) return 0;
  uint32_t used = 0;
  for (int32_t mi = (int32_t)S.nMesh - 1; mi >= 0; mi--) {
    uint32_t first = S.mesh[mi * 2], n = S.mesh[mi * 2 + 1], at = used;
    for (uint32_t i = 0; i < n; i++) B.ref[used++] = first + i;
    if (mi == 0) {
      for (uint32_t i = 0; i < S.nInst; i++) {
        Inst *in = &S.inst[i];
        invert(in->m, in->inv);
        const BNode *r = &B.bn[roots[in->mesh]];
        Box *b = &B.box[B.instBase + i];
        for (int k = 0; k < 3; k++) { b->lo[k] = FAR; b->hi[k] = -FAR; }
        for (int c = 0; c < 8; c++) {
          Vec p = xfP(in->m, V(c & 1 ? r->hi[0] : r->lo[0], c & 2 ? r->hi[1] : r->lo[1], c & 4 ? r->hi[2] : r->lo[2]));
          float q[3] = { p.x, p.y, p.z };
          grow(b->lo, b->hi, q, q);
        }
        B.ref[used++] = B.instBase + i;
      }
      n += S.nInst;
    }
    uint32_t rn = B.nb++;
    roots[mi] = rn;
    BNode *q = &B.bn[rn];
    for (int k = 0; k < 3; k++) { q->lo[k] = FAR; q->hi[k] = -FAR; }
    q->a = (int32_t)at; q->n = (int32_t)n;
    for (uint32_t i = at; i < at + n; i++) grow(q->lo, q->hi, B.box[B.ref[i]].lo, B.box[B.ref[i]].hi);
    if (n) splitTree(rn);
  }
  // Count, then write the final nodes above the working memory and move them down over it.
  uint32_t leaves = 0, inner = 0;
  for (uint32_t i = 0; i < B.nb; i++) if (B.bn[i].n) leaves++; else inner++;
  S.node = alloc((inner + 2) * sizeof(Node));
  S.pack = alloc((leaves + 2) * sizeof(Pack));
  if (!S.node || !S.pack) return 0;
  for (uint32_t mi = 0; mi < S.nMesh; mi++) {
    if (!S.mesh[mi * 2 + 1] && !(mi == 0 && S.nInst)) { S.root[mi] = 0x7fffffff; continue; }
    S.root[mi] = collapse(roots[mi]);
  }
  Node *n0 = (Node *)((keep + 15) & ~15u);
  memmove(n0, S.node, S.nNode * sizeof(Node));
  Pack *p0 = (Pack *)(n0 + S.nNode);
  memmove(p0, S.pack, S.nPack * sizeof(Pack));
  S.node = n0; S.pack = p0;
  heapTop = (uint32_t)(p0 + S.nPack);
  S.pos = 0;
  return S.nNode ? S.nNode : 1;
}

// ------------------------------------------------------------------ textures

INL int wrap(int i, int n) { return i < 0 ? i + n : i >= n ? i - n : i; }

// Pictures of composed surfaces stay packed, as the graphics card reads them: blocks of 4 x 4 pixels in 16 bytes.
INL const uint64_t *block(const Tex *t, int x, int y) { return (const uint64_t *)(S.px + t->off) + ((uint32_t)(y >> 2) * (uint32_t)((t->w + 3) >> 2) + (uint32_t)(x >> 2)) * 2; }
static const uint8_t W4[16] = { 0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64 };
/** One pixel of a BC7 block of mode 6 (the only one that native/surface.c writes): two end colours and a step between them. */
INL void bc7px(const Tex *t, int x, int y, uint8_t *o) {
  const uint64_t *b = block(t, x, y);
  uint64_t lo = b[0], hi = b[1];
  int i = (y & 3) * 4 + (x & 3), w = W4[i ? (hi >> (4 * i)) & 15 : (hi >> 1) & 7], p0 = (int)(lo >> 63), p1 = (int)(hi & 1);
  for (int k = 0; k < 4; k++) {
    int a = (int)((lo >> (7 + 14 * k)) & 127) << 1 | p0, c = (int)((lo >> (14 + 14 * k)) & 127) << 1 | p1;
    o[k] = (uint8_t)((a * (64 - w) + c * w + 32) >> 6);
  }
}
/** Only the opacity of that pixel, 0..255. */
INL float bc7alpha(const Tex *t, int x, int y) {
  const uint64_t *b = block(t, x, y);
  uint64_t lo = b[0], hi = b[1];
  int i = (y & 3) * 4 + (x & 3), w = W4[i ? (hi >> (4 * i)) & 15 : (hi >> 1) & 7];
  int a = (int)((lo >> 49) & 127) << 1 | (int)(lo >> 63), c = (int)((lo >> 56) & 127) << 1 | (int)(hi & 1);
  return (float)(a * (64 - w) + c * w) * 0.015625f;
}
INL float bc4px(uint64_t b, int i) {
  int a = (int)(b & 255), c = (int)((b >> 8) & 255), q = (int)((b >> (16 + 3 * i)) & 7);
  if (q < 2) return (float)(q ? c : a);
  if (a > c) return (float)((8 - q) * a + (q - 1) * c) * 0.142857143f;
  return q == 6 ? 0.0f : q == 7 ? 255.0f : (float)((6 - q) * a + (q - 1) * c) * 0.2f;
}
/** Slopes of a composed surface, -1..1. */
static void slopes(const Tex *t, float u, float v, float *o) {
  u -= ffloor(u); v -= ffloor(v);
  float x = u * (float)t->w - 0.5f, y = v * (float)t->h - 0.5f;
  float fx = ffloor(x), fy = ffloor(y);
  int x0 = wrap((int)fx, t->w), y0 = wrap((int)fy, t->h), x1 = wrap(x0 + 1, t->w), y1 = wrap(y0 + 1, t->h);
  x -= fx; y -= fy;
  o[0] = o[1] = 0.0f;
  for (int k = 0; k < 4; k++) {
    int px = k & 1 ? x1 : x0, py = k & 2 ? y1 : y0, i = (py & 3) * 4 + (px & 3);
    float w = (k & 1 ? x : 1 - x) * (k & 2 ? y : 1 - y) * (1.0f / 127.0f);
    if (t->kind == 6) { const uint8_t *q = S.px + t->off + (py * t->w + px) * 2; o[0] += ((float)q[0] - 128.0f) * w; o[1] += ((float)q[1] - 128.0f) * w; continue; }
    const uint64_t *b = block(t, px, py);
    o[0] += (bc4px(b[0], i) - 128.0f) * w; o[1] += (bc4px(b[1], i) - 128.0f) * w;
  }
}

/** Colour (linear) and opacity of a texture; row 0 is v = 0. */
static void texel4(const Tex *t, float u, float v, float *o) {
  u -= ffloor(u); v -= ffloor(v);
  float x = u * (float)t->w - 0.5f, y = v * (float)t->h - 0.5f;
  float fx = ffloor(x), fy = ffloor(y);
  int x0 = wrap((int)fx, t->w), y0 = wrap((int)fy, t->h), x1 = wrap(x0 + 1, t->w), y1 = wrap(y0 + 1, t->h);
  x -= fx; y -= fy;
  if (t->kind == 4) {
    uint8_t q[4][4];
    bc7px(t, x0, y0, q[0]); bc7px(t, x1, y0, q[1]); bc7px(t, x0, y1, q[2]); bc7px(t, x1, y1, q[3]);
    float w[4] = { (1 - x) * (1 - y), x * (1 - y), (1 - x) * y, x * y };
    o[0] = o[1] = o[2] = o[3] = 0.0f;
    for (int i = 0; i < 4; i++) { for (int k = 0; k < 3; k++) o[k] += srgbLut[q[i][k]] * w[i]; o[3] += (float)q[i][3] * w[i] * 0.003921569f; }
    return;
  }
  const uint8_t *p = S.px + t->off;
  const uint8_t *a = p + (y0 * t->w + x0) * 4, *b = p + (y0 * t->w + x1) * 4, *c = p + (y1 * t->w + x0) * 4, *d = p + (y1 * t->w + x1) * 4;
  float wa = (1 - x) * (1 - y), wb = x * (1 - y), wc = (1 - x) * y, wd = x * y;
  if (t->kind == 0) for (int k = 0; k < 3; k++) o[k] = srgbLut[a[k]] * wa + srgbLut[b[k]] * wb + srgbLut[c[k]] * wc + srgbLut[d[k]] * wd;
  else for (int k = 0; k < 3; k++) o[k] = ((float)a[k] * wa + (float)b[k] * wb + (float)c[k] * wc + (float)d[k] * wd) * 0.003921569f;
  o[3] = ((float)a[3] * wa + (float)b[3] * wb + (float)c[3] * wc + (float)d[3] * wd) * 0.003921569f;
}
static void texel2(const Tex *t, float u, float v, float *o) {
  u -= ffloor(u); v -= ffloor(v);
  float x = u * (float)t->w - 0.5f, y = v * (float)t->h - 0.5f;
  float fx = ffloor(x), fy = ffloor(y);
  int x0 = wrap((int)fx, t->w), y0 = wrap((int)fy, t->h), x1 = wrap(x0 + 1, t->w), y1 = wrap(y0 + 1, t->h);
  x -= fx; y -= fy;
  const uint8_t *p = S.px + t->off;
  const uint8_t *a = p + (y0 * t->w + x0) * 2, *b = p + (y0 * t->w + x1) * 2, *c = p + (y1 * t->w + x0) * 2, *d = p + (y1 * t->w + x1) * 2;
  float wa = (1 - x) * (1 - y), wb = x * (1 - y), wc = (1 - x) * y, wd = x * y;
  for (int k = 0; k < 2; k++) o[k] = ((float)a[k] * wa + (float)b[k] * wb + (float)c[k] * wc + (float)d[k] * wd) * 0.007843137f - 1.0f;
}
static float texel1(const Tex *t, float u, float v) {
  u -= ffloor(u); v -= ffloor(v);
  int x = (int)(u * (float)t->w), y = (int)(v * (float)t->h);
  if (x >= t->w) x = t->w - 1;
  if (y >= t->h) y = t->h - 1;
  return (float)S.px[t->off + y * t->w + x] * 0.003921569f;
}
INL void uvOf(const Mat *m, float u, float v, float *a, float *b) { *a = m->uvm[0] * u + m->uvm[1] * v + m->uvm[2]; *b = m->uvm[3] * u + m->uvm[4] * v + m->uvm[5]; }

/** The second place in a picture of a corner (two 16-bit numbers where other materials keep a colour). */
INL void uv1Of(const Mat *m, uint32_t i, float *o) {
  const uint8_t *c = &S.col[i * 4];
  o[0] = m->uv1[0] + (float)(c[0] | c[1] << 8) * m->uv1[2]; o[1] = m->uv1[1] + (float)(c[2] | c[3] << 8) * m->uv1[3];
}

INL void triUV(uint32_t t, float u, float v, float *a, float *b) {
  const float *q0 = &S.uv[S.tri[t * 3] * 2], *q1 = &S.uv[S.tri[t * 3 + 1] * 2], *q2 = &S.uv[S.tri[t * 3 + 2] * 2];
  float w = 1.0f - u - v;
  *a = q0[0] * w + q1[0] * u + q2[0] * v; *b = q0[1] * w + q1[1] * u + q2[1] * v;
}

/** Opacity of a picture alone; row 0 is v = 0. */
static float outline(const Tex *t, float u, float v) {
  if (t->kind != 4) { float o[4]; texel4(t, u, v, o); return o[3]; }
  u -= ffloor(u); v -= ffloor(v);
  float x = u * (float)t->w - 0.5f, y = v * (float)t->h - 0.5f;
  float fx = ffloor(x), fy = ffloor(y);
  int x0 = wrap((int)fx, t->w), y0 = wrap((int)fy, t->h), x1 = wrap(x0 + 1, t->w), y1 = wrap(y0 + 1, t->h);
  x -= fx; y -= fy;
  return ((bc7alpha(t, x0, y0) * (1 - x) + bc7alpha(t, x1, y0) * x) * (1 - y) + (bc7alpha(t, x0, y1) * (1 - x) + bc7alpha(t, x1, y1) * x) * y) * 0.003921569f;
}

/** Opacity of a point on a triangle (leaf and mesh pictures). */
static float alphaAt(const Mat *m, uint32_t t, float u, float v) {
  float a = m->opacity;
  int tx = m->atex >= 0 ? m->atex : m->flags & M_SURF ? -1 : m->tex;
  if (tx < 0) return a;
  float s, r, o[4];
  triUV(t, u, v, &s, &r);
  uvOf(m, s, r, &s, &r);
  if (m->flags & M_LEAF) return a * outline(&S.tex[tx], s, r);
  texel4(&S.tex[tx], s, r, o);
  return a * (m->atex >= 0 ? o[1] : o[3]);
}

INL int inHole(float x, float y) {
  for (uint32_t i = 0; i < S.nHole; i++) {
    const Hole *h = &S.hole[i];
    float dx = x - h->cx, dy = y - h->cy, lx = dx * h->cs + dy * h->sn, ly = -dx * h->sn + dy * h->cs;
    if (h->round > 0.5f) { if (sq(lx / h->hw) + sq(ly / h->hh) < 1.0f) return 1; continue; }
    float qx = ffabs(lx) - h->hw + h->r, qy = ffabs(ly) - h->hh + h->r;
    if (fmax2(qx, qy) >= h->r) continue;
    if (sq(fmax2(qx, 0.0f)) + sq(fmax2(qy, 0.0f)) <= h->r * h->r) return 1;
  }
  return 0;
}

// ------------------------------------------------------------------ rays

/* eye: the camera's own line of sight: what the view leaves out (flag 8 of an element) is not met by it. For shadow()
   it means the light of the sky, which comes in through the walls of such things. */
typedef struct { v4 ox, oy, oz, dx, dy, dz, ix, iy, iz; int nx, ny, nz; Vec o, d; int eye; } RayP;
typedef struct { float t, u, v; uint32_t tri; int32_t inst; int32_t pack, lane; } Hit;

INL float safeInv(float d) { return 1.0f / (ffabs(d) < 1e-18f ? (d < 0.0f ? -1e-18f : 1e-18f) : d); }
static void prep(RayP *r, Vec o, Vec d) {
  r->eye = 0;
  float ix = safeInv(d.x), iy = safeInv(d.y), iz = safeInv(d.z);
  r->ox = wasm_f32x4_splat(o.x); r->oy = wasm_f32x4_splat(o.y); r->oz = wasm_f32x4_splat(o.z);
  r->dx = wasm_f32x4_splat(d.x); r->dy = wasm_f32x4_splat(d.y); r->dz = wasm_f32x4_splat(d.z);
  r->ix = wasm_f32x4_splat(ix); r->iy = wasm_f32x4_splat(iy); r->iz = wasm_f32x4_splat(iz);
  r->nx = ix < 0.0f ? 1 : 0; r->ny = iy < 0.0f ? 3 : 2; r->nz = iz < 0.0f ? 5 : 4;
  r->o = o; r->d = d;
}

/** Bit mask of the children a ray enters before tmax; their entry distances go to out. */
INL int hitBoxes(const RayP *r, const Node *n, float tmax, float *out) {
  v4 ax = wasm_f32x4_mul(wasm_f32x4_sub(wasm_v128_load(n->b[r->nx]), r->ox), r->ix), bx = wasm_f32x4_mul(wasm_f32x4_sub(wasm_v128_load(n->b[r->nx ^ 1]), r->ox), r->ix);
  v4 ay = wasm_f32x4_mul(wasm_f32x4_sub(wasm_v128_load(n->b[r->ny]), r->oy), r->iy), by = wasm_f32x4_mul(wasm_f32x4_sub(wasm_v128_load(n->b[r->ny ^ 1]), r->oy), r->iy);
  v4 az = wasm_f32x4_mul(wasm_f32x4_sub(wasm_v128_load(n->b[r->nz]), r->oz), r->iz), bz = wasm_f32x4_mul(wasm_f32x4_sub(wasm_v128_load(n->b[r->nz ^ 1]), r->oz), r->iz);
  v4 t0 = wasm_f32x4_pmax(wasm_f32x4_pmax(ax, ay), wasm_f32x4_pmax(az, wasm_f32x4_const_splat(0.0f)));
  v4 t1 = wasm_f32x4_pmin(wasm_f32x4_pmin(bx, by), wasm_f32x4_pmin(bz, wasm_f32x4_splat(tmax)));
  // A hair of tolerance keeps rays that graze an edge between two boxes from slipping through.
  t1 = wasm_f32x4_mul(t1, wasm_f32x4_const_splat(1.0000005f));
  wasm_v128_store(out, t0);
  return (int)wasm_i32x4_bitmask(wasm_f32x4_le(t0, t1));
}

/** Tests the four triangles of a pack: mask of hits with 0 < t < tmax; t, u and v go to the outputs. */
/** Does a ray along d leave something closed through this triangle? */
INL int inner(const Pack *p, int i, Vec d) {
  Vec e1 = V(p->e1[0][i], p->e1[1][i], p->e1[2][i]), e2 = V(p->e2[0][i], p->e2[1][i], p->e2[2][i]);
  return dot(cross(e1, e2), d) > 0.0f;
}

INL int hitPack(const RayP *r, const Pack *p, float tmax, float *ot, float *ou, float *ov) {
  v4 e1x = wasm_v128_load(p->e1[0]), e1y = wasm_v128_load(p->e1[1]), e1z = wasm_v128_load(p->e1[2]);
  v4 e2x = wasm_v128_load(p->e2[0]), e2y = wasm_v128_load(p->e2[1]), e2z = wasm_v128_load(p->e2[2]);
  v4 px = wasm_f32x4_sub(wasm_f32x4_mul(r->dy, e2z), wasm_f32x4_mul(r->dz, e2y));
  v4 py = wasm_f32x4_sub(wasm_f32x4_mul(r->dz, e2x), wasm_f32x4_mul(r->dx, e2z));
  v4 pz = wasm_f32x4_sub(wasm_f32x4_mul(r->dx, e2y), wasm_f32x4_mul(r->dy, e2x));
  v4 det = wasm_f32x4_add(wasm_f32x4_add(wasm_f32x4_mul(e1x, px), wasm_f32x4_mul(e1y, py)), wasm_f32x4_mul(e1z, pz));
  v4 sgn = wasm_v128_and(det, wasm_i32x4_const_splat((int32_t)0x80000000));
  v4 ad = wasm_v128_xor(det, sgn);
  v4 tx = wasm_f32x4_sub(r->ox, wasm_v128_load(p->v0[0])), ty = wasm_f32x4_sub(r->oy, wasm_v128_load(p->v0[1])), tz = wasm_f32x4_sub(r->oz, wasm_v128_load(p->v0[2]));
  v4 u = wasm_v128_xor(wasm_f32x4_add(wasm_f32x4_add(wasm_f32x4_mul(tx, px), wasm_f32x4_mul(ty, py)), wasm_f32x4_mul(tz, pz)), sgn);
  v4 zero = wasm_f32x4_const_splat(0.0f);
  // Neighbouring triangles overlap by a few millionths of their size, so no ray slips through a shared edge.
  v4 lo = wasm_f32x4_mul(ad, wasm_f32x4_const_splat(-3e-6f)), hi = wasm_f32x4_sub(ad, lo);
  v4 ok = wasm_v128_and(wasm_f32x4_ge(u, lo), wasm_f32x4_le(u, hi));
  if (!wasm_v128_any_true(ok)) return 0;
  v4 qx = wasm_f32x4_sub(wasm_f32x4_mul(ty, e1z), wasm_f32x4_mul(tz, e1y));
  v4 qy = wasm_f32x4_sub(wasm_f32x4_mul(tz, e1x), wasm_f32x4_mul(tx, e1z));
  v4 qz = wasm_f32x4_sub(wasm_f32x4_mul(tx, e1y), wasm_f32x4_mul(ty, e1x));
  v4 v = wasm_v128_xor(wasm_f32x4_add(wasm_f32x4_add(wasm_f32x4_mul(r->dx, qx), wasm_f32x4_mul(r->dy, qy)), wasm_f32x4_mul(r->dz, qz)), sgn);
  v4 t = wasm_v128_xor(wasm_f32x4_add(wasm_f32x4_add(wasm_f32x4_mul(e2x, qx), wasm_f32x4_mul(e2y, qy)), wasm_f32x4_mul(e2z, qz)), sgn);
  ok = wasm_v128_and(ok, wasm_v128_and(wasm_f32x4_ge(v, lo), wasm_f32x4_le(wasm_f32x4_add(u, v), hi)));
  ok = wasm_v128_and(ok, wasm_v128_and(wasm_f32x4_gt(t, zero), wasm_f32x4_lt(t, wasm_f32x4_mul(ad, wasm_f32x4_splat(tmax)))));
  ok = wasm_v128_and(ok, wasm_f32x4_gt(ad, zero));
  int m = (int)wasm_i32x4_bitmask(ok);
  if (!m) return 0;
  v4 k = wasm_f32x4_div(wasm_f32x4_const_splat(1.0f), ad);
  wasm_v128_store(ot, wasm_f32x4_mul(t, k)); wasm_v128_store(ou, wasm_f32x4_mul(u, k)); wasm_v128_store(ov, wasm_f32x4_mul(v, k));
  return m;
}

typedef struct { int32_t n; float t; } StackE;

/** Puts the children that were hit on the stack, nearest on top, and returns the nearest. */
INL int32_t order(const Node *n, int m, const float *tn, StackE *st, int *sp) {
  int a = __builtin_ctz((unsigned)m);
  m &= m - 1;
  if (!m) return n->c[a];
  int b = __builtin_ctz((unsigned)m);
  m &= m - 1;
  if (!m) {
    if (tn[a] > tn[b]) { int q = a; a = b; b = q; }
    st[*sp].n = n->c[b]; st[(*sp)++].t = tn[b];
    return n->c[a];
  }
  int ids[4] = { a, b, 0, 0 }, k = 2;
  while (m) { ids[k++] = __builtin_ctz((unsigned)m); m &= m - 1; }
  for (int i = 1; i < k; i++) { int q = ids[i], j = i - 1; while (j >= 0 && tn[ids[j]] < tn[q]) { ids[j + 1] = ids[j]; j--; } ids[j + 1] = q; }
  for (int i = 0; i < k - 1; i++) { st[*sp].n = n->c[ids[i]]; st[(*sp)++].t = tn[ids[i]]; }
  return n->c[ids[k - 1]];
}

/** Nearest hit. */
static void closest(const RayP *r, int32_t root, Hit *h, int32_t inst) {
  StackE st[160]; int sp = 0;
  int32_t cur = root;
  if (cur == 0x7fffffff) return;
  for (;;) {
    if (cur >= 0) {
      const Node *n = &S.node[cur];
      float tn[4] __attribute__((aligned(16)));
      int m = hitBoxes(r, n, h->t, tn);
      if (m) { cur = order(n, m, tn, st, &sp); continue; }
    } else if (((uint32_t)cur & ILEAF) == ILEAF) {
      uint32_t i = (uint32_t)cur & 0x3fffffffu;
      const Inst *in = &S.inst[i];
      RayP q;
      prep(&q, xfP(in->inv, r->o), xfD(in->inv, r->d));
      q.eye = r->eye;
      closest(&q, S.root[in->mesh], h, (int32_t)i);
    } else {
      uint32_t pi = (uint32_t)cur & 0x3fffffffu;
      const Pack *p = &S.pack[pi];
      float t[4] __attribute__((aligned(16))), u[4] __attribute__((aligned(16))), v[4] __attribute__((aligned(16)));
      int m = hitPack(r, p, h->t, t, u, v);
      while (m) {
        int i = __builtin_ctz((unsigned)m); m &= m - 1;
        if (t[i] >= h->t) continue;
        uint32_t id = p->id[i];
        if (id & CHECK) {
          id &= ~CHECK;
          if (S.objFlag && (S.objFlag[inst >= 0 ? S.inst[inst].obj : S.tobj[id]] & 8)) {
            // What is left out encloses nothing either: light from around it reaches the ground it stands on.
            if (r->eye || inner(p, i, r->d)) continue;
          }
          const Mat *mt = &S.mat[S.tmat[id]];
          if (mt->flags & M_CUT) { if (alphaAt(mt, id, u[i], v[i]) < 0.5f) continue; }
          if (mt->flags & M_HOLES) { if (inHole(r->o.x + r->d.x * t[i], r->o.y + r->d.y * t[i])) continue; }
        }
        h->t = t[i]; h->u = u[i]; h->v = v[i]; h->tri = id; h->inst = inst; h->pack = (int32_t)pi; h->lane = i;
      }
    }
    do { if (!sp) return; sp--; } while (st[sp].t > h->t);
    cur = st[sp].n;
  }
}

INL float fresnelDiel(float c, float eta) {
  // Unpolarised reflectance of a smooth surface; c = |cos| on the outer side, eta = n2 / n1.
  float g2 = eta * eta - 1.0f + c * c;
  if (g2 <= 0.0f) return 1.0f;
  float g = fsqrt(g2), a = (g - c) / (g + c), b = (c * (g + c) - 1.0f) / (c * (g - c) + 1.0f);
  return 0.5f * a * a * (1.0f + b * b);
}
INL float pow5(float x) { float a = x * x; return a * a * x; }

/** What is left of the light along a ray after glass, water, curtains and leaves (0 when a solid thing is in the way). */
static int shadow(const RayP *r, int32_t root, float tmax, int32_t owner, Vec *T, int32_t inst) {
  StackE st[160]; int sp = 0;
  int32_t cur = root;
  if (cur == 0x7fffffff) return 1;
  for (;;) {
    if (cur >= 0) {
      const Node *n = &S.node[cur];
      float tn[4] __attribute__((aligned(16)));
      int m = hitBoxes(r, n, tmax, tn);
      if (m) { cur = order(n, m, tn, st, &sp); continue; }
    } else if (((uint32_t)cur & ILEAF) == ILEAF) {
      uint32_t i = (uint32_t)cur & 0x3fffffffu;
      const Inst *in = &S.inst[i];
      RayP q;
      prep(&q, xfP(in->inv, r->o), xfD(in->inv, r->d));
      q.eye = r->eye;
      if (!shadow(&q, S.root[in->mesh], tmax, owner, T, (int32_t)i)) return 0;
    } else {
      const Pack *p = &S.pack[(uint32_t)cur & 0x3fffffffu];
      float t[4] __attribute__((aligned(16))), u[4] __attribute__((aligned(16))), v[4] __attribute__((aligned(16)));
      int m = hitPack(r, p, tmax, t, u, v);
      while (m) {
        int i = __builtin_ctz((unsigned)m); m &= m - 1;
        uint32_t id = p->id[i];
        if (!(id & CHECK)) return 0;
        id &= ~CHECK;
        const Mat *mt = &S.mat[S.tmat[id]];
        int32_t ob = inst >= 0 ? S.inst[inst].obj : S.tobj[id];
        // (The light of the sky, as in closest; the sun's stays outside, so its shadow is whole.)
        if (r->eye && S.objFlag && (S.objFlag[ob] & 8) && inner(p, i, r->d)) continue;
        if (ob == owner && owner >= 0) { if (mt->trans > 0.0f) *T = mul(*T, lerp(V(0.55f, 0.55f, 0.55f), V(mt->base[0], mt->base[1], mt->base[2]), 0.5f)); continue; }
        if (mt->flags & (M_NOSHADOW | M_TINT)) continue;
        if (mt->flags & M_HOLES) { if (inHole(r->o.x + r->d.x * t[i], r->o.y + r->d.y * t[i])) continue; }
        if (mt->flags & M_GLASS) {
          Vec e1 = V(p->e1[0][i], p->e1[1][i], p->e1[2][i]), e2 = V(p->e2[0][i], p->e2[1][i], p->e2[2][i]);
          Vec n = cross(e1, e2);
          float c = ffabs(dot(n, r->d)) / fsqrt(dot(n, n) * dot(r->d, r->d) + 1e-20f);
          float F = mt->f0 + (1.0f - mt->f0) * pow5(1.0f - c);
          *T = V(T->x * mt->base[0] * (1 - F), T->y * mt->base[1] * (1 - F), T->z * mt->base[2] * (1 - F));
          continue;
        }
        if (mt->flags & M_WATER) {
          float k = 1.0f - 0.5f * mt->opacity;
          *T = V(T->x * k * fsqrt(mt->base[0]), T->y * k * fsqrt(mt->base[1]), T->z * k * fsqrt(mt->base[2]));
          continue;
        }
        if (mt->flags & M_CUT) { if (alphaAt(mt, id, u[i], v[i]) < 0.5f) continue; return 0; }
        if (mt->flags & M_ALPHA) {
          float a = alphaAt(mt, id, u[i], v[i]);
          *T = scl(*T, 1.0f - a);
          if (T->x + T->y + T->z < 1e-4f) return 0;
          continue;
        }
        return 0;
      }
    }
    if (!sp) return 1;
    cur = st[--sp].n;
  }
}

static int visible(Vec o, Vec d, float tmax, int32_t owner, Vec *T) {
  RayP r;
  nRays++;
  prep(&r, o, d);
  *T = V(1, 1, 1);
  return shadow(&r, S.root[0], tmax, owner, T, -1);
}

/** The same for the light of the sky. */
static int openSky(Vec o, Vec d, Vec *T) {
  RayP r;
  nRays++;
  prep(&r, o, d);
  r.eye = 1;
  *T = V(1, 1, 1);
  return shadow(&r, S.root[0], FAR, -1, T, -1);
}

// ------------------------------------------------------------------ the sky and the landscape around

INL Vec rgb9e5(uint32_t p) {
  Bits b; b.i = ((int32_t)(p >> 27) - 24 + 127) << 23;
  return V((float)(p & 511) * b.f, (float)((p >> 9) & 511) * b.f, (float)((p >> 18) & 511) * b.f);
}
INL void dirToUV(Vec d, float *u, float *v) {
  *u = atan2f_(d.y, d.x) * (0.5f / PI) + 0.5f;
  *v = atan2f_(fsqrt(fmax2(0.0f, d.x * d.x + d.y * d.y)), d.z) * (1.0f / PI);
}
/**
 * Light that comes back from lawns and trees, as it shows on other things: calmer than it is. In a white room beside a
 * garden the eye takes the green out; a picture keeps it, and the walls look painted. What is seen itself stays as it is.
 */
INL Vec calm(Vec c) {
  float g = c.y - fmax2(c.x, c.z);
  if (g <= 0.0f) return c;
  float y = lum(c);
  return lerp(c, V(y, y, y), 0.7f * sat(3.0f * g / c.y));
}
static Vec envAt(Vec d) {
  if (!S.env) return V(0, 0, 0);
  float u, v;
  dirToUV(d, &u, &v);
  float x = u * (float)S.ew - 0.5f, y = v * (float)S.eh - 0.5f, fx = ffloor(x), fy = ffloor(y);
  int x0 = wrap((int)fx, S.ew), x1 = wrap(x0 + 1, S.ew), y0 = (int)fy, y1;
  y1 = y0 + 1 > S.eh - 1 ? S.eh - 1 : y0 + 1; y0 = y0 < 0 ? 0 : y0;
  x -= fx; y -= fy;
  Vec a = lerp(rgb9e5(S.env[y0 * S.ew + x0]), rgb9e5(S.env[y0 * S.ew + x1]), x), b = lerp(rgb9e5(S.env[y1 * S.ew + x0]), rgb9e5(S.env[y1 * S.ew + x1]), x);
  return scl(lerp(a, b, y), S.envK);
}

#define CW 128
#define CH 64
void EXPORT(set_env)(uint32_t *px, int32_t w, int32_t h, float k) {
  S.env = px; S.ew = w; S.eh = h; S.envK = k;
  if (!S.cellP) { S.cellP = alloc(CW * CH * 4); S.cdfX = alloc((CW + 1) * CH * 4); S.cdfY = alloc((CH + 1) * 4); }
  float total = 0.0f;
  int sx = w / CW, sy = h / CH; if (sx < 1) sx = 1; if (sy < 1) sy = 1;
  float mean = 0.0f;
  for (int j = 0; j < CH; j++) {
    float st, ct; sincos2pi(((float)j + 0.5f) / (float)CH * 0.5f, &st, &ct);
    for (int i = 0; i < CW; i++) {
      float s = 0.0f;
      for (int b = 0; b < sy; b++) for (int a = 0; a < sx; a++) s += lum(rgb9e5(px[((j * h) / CH + b) * w + (i * w) / CW + a]));
      s /= (float)(sx * sy);
      S.cellP[j * CW + i] = s * st; mean += s * st;
    }
  }
  // A small even share everywhere: no direction is ever left out.
  mean /= (float)(CW * CH);
  float acc = 0.0f;
  for (int j = 0; j < CH; j++) {
    float st, ct; sincos2pi(((float)j + 0.5f) / (float)CH * 0.5f, &st, &ct);
    float row = 0.0f; S.cdfX[j * (CW + 1)] = 0.0f;
    for (int i = 0; i < CW; i++) { S.cellP[j * CW + i] += 0.1f * mean * st; row += S.cellP[j * CW + i]; S.cdfX[j * (CW + 1) + i + 1] = row; }
    if (row > 0.0f) for (int i = 1; i <= CW; i++) S.cdfX[j * (CW + 1) + i] /= row;
    acc += row; S.cdfY[j + 1] = acc;
  }
  S.cdfY[0] = 0.0f; total = acc;
  for (int j = 1; j <= CH; j++) S.cdfY[j] /= total > 0.0f ? total : 1.0f;
  // cellP becomes the density per unit solid angle.
  for (int j = 0; j < CH; j++) {
    float s0, c0, s1, c1; sincos2pi((float)j / (float)CH * 0.5f, &s0, &c0); sincos2pi((float)(j + 1) / (float)CH * 0.5f, &s1, &c1);
    float om = (c0 - c1) * (2.0f * PI / (float)CW);
    for (int i = 0; i < CW; i++) S.cellP[j * CW + i] = total > 0.0f ? S.cellP[j * CW + i] / (total * om) : 1.0f / (4.0f * PI);
  }
  S.envLum = mean * (float)(CW * CH) / 0.6366f / (float)(CW * CH) * k;
}
INL int bsearchf(const float *a, int n, float x) { int lo = 0, hi = n; while (hi - lo > 1) { int m = (lo + hi) >> 1; if (a[m] <= x) lo = m; else hi = m; } return lo; }
static Vec envSample(float u, float v) {
  int j = bsearchf(S.cdfY, CH, v);
  float fv = (v - S.cdfY[j]) / fmax2(1e-9f, S.cdfY[j + 1] - S.cdfY[j]);
  const float *cx = &S.cdfX[j * (CW + 1)];
  int i = bsearchf(cx, CW, u);
  float fu = (u - cx[i]) / fmax2(1e-9f, cx[i + 1] - cx[i]);
  float s0, c0, s1, c1; sincos2pi((float)j / (float)CH * 0.5f, &s0, &c0); sincos2pi((float)(j + 1) / (float)CH * 0.5f, &s1, &c1);
  float z = c0 + (c1 - c0) * sat(fv), r = fsqrt(fmax2(0.0f, 1.0f - z * z)), s, c;
  sincos2pi(((float)i + sat(fu)) / (float)CW - 0.5f, &s, &c);
  return V(r * c, r * s, z);
}
static float envPdf(Vec d) {
  float u, v; dirToUV(d, &u, &v);
  int i = (int)(u * CW), j = (int)(v * CH);
  i = i < 0 ? 0 : i >= CW ? CW - 1 : i; j = j < 0 ? 0 : j >= CH ? CH - 1 : j;
  return S.cellP[j * CW + i];
}

/** How the sky is aimed at from a point: how much each window counts, and the share of samples sent through windows. */
typedef struct { float w[64]; float sum, share; } Aim;
static void aimAt(Vec p, Vec n, float trans, Aim *a) {
  a->sum = 0.0f; a->share = 0.0f;
  if (!S.nPortal || p.x < S.inLo.x || p.y < S.inLo.y || p.z < S.inLo.z || p.x > S.inHi.x || p.y > S.inHi.y || p.z > S.inHi.z) return;
  for (uint32_t i = 0; i < S.nPortal; i++) {
    const Portal *q = &S.portal[i];
    Vec c = V(q->c[0], q->c[1], q->c[2]), pn = V(q->n[0], q->n[1], q->n[2]);
    Vec d = sub(c, p);
    float side = -dot(d, pn);          // > 0: the point is on the room's side of the window
    float w = 0.0f;
    float ext = q->hw + q->hh;
    if (side > 1.0f && (trans > 0.0f || dot(d, n) > -ext * 1.0f)) {
      float d2 = dot(d, d) + 0.15f * q->area;
      w = q->area * (side + 0.12f * ext) / (d2 * fsqrt(d2)) * q->lum;
    }
    a->w[i] = w; a->sum += w;
  }
  if (a->sum > 0.0f) a->share = 0.8f;
}
static float portalPdf(const Aim *a, Vec p, Vec d) {
  float s = 0.0f;
  for (uint32_t i = 0; i < S.nPortal; i++) {
    if (a->w[i] <= 0.0f) continue;
    const Portal *q = &S.portal[i];
    float dn = d.x * q->n[0] + d.y * q->n[1] + d.z * q->n[2];
    if (dn >= -1e-4f) continue;
    float t = ((q->c[0] - p.x) * q->n[0] + (q->c[1] - p.y) * q->n[1] + (q->c[2] - p.z) * q->n[2]) / dn;
    if (t <= 0.0f) continue;
    float x = p.x + d.x * t - q->c[0], y = p.y + d.y * t - q->c[1], z = p.z + d.z * t - q->c[2];
    if (ffabs(x * q->a[0] + y * q->a[1] + z * q->a[2]) > q->hw || ffabs(x * q->b[0] + y * q->b[1] + z * q->b[2]) > q->hh) continue;
    s += a->w[i] * t * t / (-dn * q->area);
  }
  return s / a->sum;
}
static float skyPdf(const Aim *a, Vec p, Vec d) {
  float e = envPdf(d);
  return a->share > 0.0f ? (1.0f - a->share) * e + a->share * portalPdf(a, p, d) : e;
}

// ------------------------------------------------------------------ surfaces

typedef struct {
  Vec p, ng, ns, col, emis; const Mat *m; int32_t obj; int front; uint32_t tri;
  float u, v, alpha, err, rough;
} Surf;

INL Vec octDec(const int16_t *q) {
  float x = (float)q[0] / 32767.0f, y = (float)q[1] / 32767.0f, z = 1.0f - ffabs(x) - ffabs(y);
  if (z < 0.0f) { float ox = x; x = (1.0f - ffabs(y)) * (x >= 0.0f ? 1.0f : -1.0f); y = (1.0f - ffabs(ox)) * (y >= 0.0f ? 1.0f : -1.0f); }
  return V(x, y, z);
}
INL uint32_t ihash(int x, int y, int z) { return mix32((uint32_t)x * 73856093u ^ (uint32_t)y * 19349663u ^ (uint32_t)z * 83492791u); }
static float noise3(Vec p) {
  float fx = ffloor(p.x), fy = ffloor(p.y), fz = ffloor(p.z);
  int x = (int)fx, y = (int)fy, z = (int)fz;
  float u = p.x - fx, v = p.y - fy, w = p.z - fz;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  float s = 0.0f;
  for (int k = 0; k < 8; k++) s += unit(ihash(x + (k & 1), y + ((k >> 1) & 1), z + (k >> 2))) * (k & 1 ? u : 1 - u) * (k & 2 ? v : 1 - v) * (k & 4 ? w : 1 - w);
  return s;
}

/** Everything about the point that was hit. */
static void surface(const RayP *r, const Hit *h, Surf *s) {
  const Pack *p = &S.pack[h->pack];
  int i = h->lane;
  Vec e1 = V(p->e1[0][i], p->e1[1][i], p->e1[2][i]), e2 = V(p->e2[0][i], p->e2[1][i], p->e2[2][i]);
  const uint32_t *t = &S.tri[h->tri * 3];
  const Mat *m = &S.mat[S.tmat[h->tri]];
  float w = 1.0f - h->u - h->v;
  const Inst *in = h->inst >= 0 ? &S.inst[h->inst] : 0;
  if (in) { e1 = xfD(in->m, e1); e2 = xfD(in->m, e2); }
  Vec ng = norm(cross(e1, e2));
  Vec ns = ng;
  const int16_t *n0 = &S.nrm[t[0] * 2];
  if (!(m->flags & M_FLAT) && !(n0[0] == -32768)) {
    Vec a = norm(octDec(n0)), b = norm(octDec(&S.nrm[t[1] * 2])), c = norm(octDec(&S.nrm[t[2] * 2]));
    ns = V(a.x * w + b.x * h->u + c.x * h->v, a.y * w + b.y * h->u + c.y * h->v, a.z * w + b.z * h->u + c.z * h->v);
    if (in) ns = xfN(in->inv, ns);
    ns = norm(ns);
    if (dot(ns, ng) < 0.0f) ng = neg(ng);
  }
  s->m = m; s->tri = h->tri;
  s->obj = in ? in->obj : S.tobj[h->tri];
  s->p = mad(r->o, r->d, h->t);
  s->err = 0.02f + 3e-6f * (ffabs(s->p.x) + ffabs(s->p.y) + ffabs(s->p.z) + h->t);
  s->front = dot(ng, r->d) < 0.0f;
  if (!s->front) { ng = neg(ng); if (!(m->flags & M_LEAF)) ns = neg(ns); }
  const float *q0 = &S.uv[t[0] * 2], *q1 = &S.uv[t[1] * 2], *q2 = &S.uv[t[2] * 2];
  float tu, tv;
  s->u = q0[0] * w + q1[0] * h->u + q2[0] * h->v; s->v = q0[1] * w + q1[1] * h->u + q2[1] * h->v;
  uvOf(m, s->u, s->v, &tu, &tv);
  Vec col = V(m->base[0], m->base[1], m->base[2]);
  s->alpha = m->opacity;
  s->rough = m->rtex >= 0 ? sat(m->rough * texel1(&S.tex[m->rtex], tu, tv)) : m->rough;
  if (m->tex >= 0) {
    float o[4];
    texel4(&S.tex[m->tex], tu, tv, o); col = V(col.x * o[0], col.y * o[1], col.z * o[2]);
    if (m->flags & M_SURF) s->rough = m->rough * o[3]; else if (m->flags & M_ALPHA) s->alpha *= o[3];
  }
  if (m->atex >= 0 && (m->flags & M_ALPHA)) { float o[4]; texel4(&S.tex[m->atex], tu, tv, o); s->alpha *= o[1]; }
  if (m->flags & M_VCOL) {
    const uint8_t *a = &S.col[t[0] * 4], *b = &S.col[t[1] * 4], *c = &S.col[t[2] * 4];
    float f[3];
    for (int k = 0; k < 3; k++) f[k] = (sq((float)a[k]) * w + sq((float)b[k]) * h->u + sq((float)c[k]) * h->v) * (2.0f / 65025.0f);
    col = V(col.x * f[0], col.y * f[1], col.z * f[2]);
  }
  if (in) col = V(col.x * in->tint[0], col.y * in->tint[1], col.z * in->tint[2]);
  if (m->flags & M_FOLIAGE) {
    Vec q = scl(s->p, 1.0f / 150.0f);
    float nn = noise3(q) * 0.6f + noise3(V(q.x * 2.7f + 5, q.y * 2.7f + 5, q.z * 2.7f + 5)) * 0.4f;
    col = scl(col, 0.66f + 0.62f * nn);
    ns = norm(V(ns.x + 0.6f * (noise3(V(q.x + 3.1f, q.y + 3.1f, q.z + 3.1f)) - 0.5f), ns.y + 0.6f * (noise3(V(q.x + 7.7f, q.y + 7.7f, q.z + 7.7f)) - 0.5f), ns.z + 0.6f * (noise3(V(q.x + 11.3f, q.y + 11.3f, q.z + 11.3f)) - 0.5f)));
  }
  if (m->ntex >= 0) {
    float o[2], a[2], b[2], c[2];
    if (m->flags & M_UV1) { uv1Of(m, t[0], a); uv1Of(m, t[1], b); uv1Of(m, t[2], c); }
    else { uvOf(m, q0[0], q0[1], &a[0], &a[1]); uvOf(m, q1[0], q1[1], &b[0], &b[1]); uvOf(m, q2[0], q2[1], &c[0], &c[1]); }
    texel2(&S.tex[m->ntex], a[0] * w + b[0] * h->u + c[0] * h->v, a[1] * w + b[1] * h->u + c[1] * h->v, o);
    float du1 = b[0] - a[0], dv1 = b[1] - a[1], du2 = c[0] - a[0], dv2 = c[1] - a[1];
    float det = du1 * dv2 - du2 * dv1;
    if (ffabs(det) > 1e-20f) {
      float k = det < 0.0f ? -1.0f : 1.0f;
      Vec T = scl(sub(scl(e1, dv2), scl(e2, dv1)), k), Bt = scl(sub(scl(e2, du1), scl(e1, du2)), k);
      float mx = fmax2(dot(T, T), dot(Bt, Bt));
      if (mx > 0.0f) {
        k = 1.0f / fsqrt(mx);
        float nz = fsqrt(fmax2(0.05f, 1.0f - o[0] * o[0] - o[1] * o[1]));
        ns = norm(mad(mad(scl(ns, nz), T, o[0] * m->nscale * k), Bt, o[1] * m->nscale * k));
      }
    }
  }
  if ((m->flags & (M_SURF | M_LEAF)) && m->stex >= 0) {
    // The relief of a composed surface: real slopes (mm per mm) along the two directions of its picture.
    float o[2], a[2], b[2], c[2];
    uvOf(m, q0[0], q0[1], &a[0], &a[1]); uvOf(m, q1[0], q1[1], &b[0], &b[1]); uvOf(m, q2[0], q2[1], &c[0], &c[1]);
    slopes(&S.tex[m->stex], tu, tv, o);
    float du1 = b[0] - a[0], dv1 = b[1] - a[1], du2 = c[0] - a[0], dv2 = c[1] - a[1], det = du1 * dv2 - du2 * dv1;
    if (ffabs(det) > 1e-20f) {
      float k = det < 0.0f ? -m->bump : m->bump;
      Vec T = sub(scl(e1, dv2), scl(e2, dv1)), Bt = sub(scl(e2, du1), scl(e1, du2));
      float lt = dot(T, T), lb = dot(Bt, Bt);
      if (lt > 0.0f && lb > 0.0f) ns = norm(mad(mad(ns, T, o[0] * k / fsqrt(lt)), Bt, o[1] * k / fsqrt(lb)));
    }
  }
  // The seen side of a shaded normal must face the eye.
  Vec wo = neg(r->d);
  float c = dot(ns, wo) ;
  if (c < 0.02f) ns = norm(mad(ns, wo, 0.02f - c));
  s->ng = ng; s->ns = ns; s->col = col;
  s->emis = V(m->emis[0], m->emis[1], m->emis[2]);
  if (m->etex >= 0) { float o[4]; texel4(&S.tex[m->etex], tu, tv, o); s->emis = V(s->emis.x * o[0], s->emis.y * o[1], s->emis.z * o[2]); }
}

// ------------------------------------------------------------------ how a surface answers light

typedef struct {
  Vec T, Bt, N; float wx, wy, wz;
  Vec kd, kt, f0, sh; float trans, a, cc, ca, shr, dim; // kt: colour of the diffuse light that goes through
  float pd, ps, pc;
  int mirror, ccMirror;
} Bsdf;

INL Vec schlick(Vec f0, float c) { float k = pow5(1.0f - c), g = sat(50.0f * f0.y); return V(f0.x + (g - f0.x) * k, f0.y + (g - f0.y) * k, f0.z + (g - f0.z) * k); }
INL float ggxD(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.0f) + 1.0f; return a2 / (PI * d * d); }
INL float ggxV(float no, float ni, float a) { float a2 = a * a; return 0.5f / (no * fsqrt(ni * ni * (1 - a2) + a2) + ni * fsqrt(no * no * (1 - a2) + a2) + 1e-9f); }
INL float ggxG1(float c, float a) { float a2 = a * a; return 2.0f * c / (c + fsqrt(a2 + (1 - a2) * c * c)); }

static void bsdfInit(Bsdf *b, const Surf *s, Vec wo) {
  const Mat *m = s->m;
  b->N = s->ns;
  basis(b->N, &b->T, &b->Bt);
  b->wx = dot(wo, b->T); b->wy = dot(wo, b->Bt); b->wz = fmax2(0.004f, dot(wo, b->N));
  float metal = m->metal, d0 = m->f0 * m->spec;
  b->f0 = V(d0 + (s->col.x - d0) * metal, d0 + (s->col.y - d0) * metal, d0 + (s->col.z - d0) * metal);
  b->a = fmax2(0.0012f, s->rough * s->rough);
  b->cc = m->cc; b->ca = fmax2(0.0012f, m->ccRough * m->ccRough);
  b->trans = m->trans;
  Vec Fo = schlick(b->f0, b->wz);
  float Fc = b->cc > 0.0f ? b->cc * (0.04f + 0.96f * pow5(1.0f - b->wz)) : 0.0f;
  b->dim = 1.0f - Fc;
  // Rough dielectrics lose a little to the mirror part, metals have no diffuse part.
  float kk = (1.0f - metal) * (1.0f - fmin2(1.0f, max3(Fo) * (1.0f - 0.6f * s->rough)));
  b->sh = V(0, 0, 0); b->shr = 0.5f;
  if (m->sheen > 0.0f) {
    b->sh = V(m->sheenC[0] * m->sheen, m->sheenC[1] * m->sheen, m->sheenC[2] * m->sheen); b->shr = fmax2(0.07f, sq(m->sheenRough));
    kk *= 1.0f - 0.157f * max3(b->sh);
  }
  b->kd = scl(s->col, kk);
  // Light that went through a leaf is warmer and greener than the light it throws back.
  b->kt = m->flags & M_LEAF ? V(b->kd.x * 1.25f, b->kd.y * 1.15f, b->kd.z * 0.55f) : b->kd;
  b->mirror = b->a < 0.0065f; b->ccMirror = b->ca < 0.0065f;
  float ld = lum(b->kd) + 0.3f * lum(b->sh), ls = lum(Fo) , lc = Fc;
  ld *= 1.0f - Fc; ls *= 1.0f - Fc;
  float t = ld + ls + lc;
  if (t <= 1e-6f) { b->pd = 1.0f; b->ps = b->pc = 0.0f; return; }
  b->pd = ld / t; b->ps = ls / t; b->pc = lc / t;
  if (b->pd > 0.0f && b->pd < 0.15f) { b->pd = 0.15f; float k = 0.85f / (b->ps + b->pc + 1e-9f); b->ps *= k; b->pc *= k; }
}

/** f · |cos| for a direction in the local frame, and the density with which bsdfSample picks it. part: 1 = without mirror-like lobes. */
static Vec bsdfEval(const Bsdf *b, float x, float y, float z, float *pdf, int part) {
  Vec f = V(0, 0, 0);
  *pdf = 0.0f;
  if (z < 0.0f) {
    if (b->trans <= 0.0f) return f;
    *pdf = b->pd * b->trans * (-z) * (1.0f / PI);
    return scl(b->kt, b->trans * (-z) * (1.0f / PI) * b->dim);
  }
  if (z < 1e-5f) return f;
  f = scl(b->kd, (1.0f - b->trans) * (1.0f / PI));
  *pdf = b->pd * (1.0f - b->trans) * z * (1.0f / PI);
  float hx = b->wx + x, hy = b->wy + y, hz = b->wz + z, hl = 1.0f / fsqrt(hx * hx + hy * hy + hz * hz + 1e-20f);
  hx *= hl; hy *= hl; hz *= hl;
  float oh = fmax2(0.0f, b->wx * hx + b->wy * hy + b->wz * hz), nh = sat(hz);
  if (b->sh.x + b->sh.y + b->sh.z > 0.0f) {
    float inv = 1.0f / b->shr, s2 = fmax2(1.0f - nh * nh, 0.0078125f), D = (2.0f + inv) * powf_(s2, inv * 0.5f) / (2.0f * PI);
    float vv = sat(1.0f / (4.0f * (z + b->wz - z * b->wz)));
    f = mad(f, b->sh, D * vv);
  }
  if (!(part && b->mirror)) {
    float D = ggxD(nh, b->a);
    f = add(f, scl(schlick(b->f0, oh), D * ggxV(b->wz, z, b->a)));
    *pdf += b->ps * ggxG1(b->wz, b->a) * D / (4.0f * b->wz);
  }
  f = scl(f, b->dim);
  if (b->cc > 0.0f && !(part && b->ccMirror)) {
    float D = ggxD(nh, b->ca), F = b->cc * (0.04f + 0.96f * pow5(1.0f - oh));
    float k = F * D * ggxV(b->wz, z, b->ca);
    f = V(f.x + k, f.y + k, f.z + k);
    *pdf += b->pc * ggxG1(b->wz, b->ca) * D / (4.0f * b->wz);
  }
  return scl(f, z);
}

/** Picks a direction; returns the weight f · cos / pdf. mirror tells that a mirror-like lobe was used. */
static Vec bsdfSample(const Bsdf *b, float u, float v, float w, Vec *d, float *pdf, int *mirror) {
  float x, y, z, s, c;
  *mirror = 0;
  if (w < b->pd) {
    float r = fsqrt(u);
    sincos2pi(v, &s, &c);
    x = r * c; y = r * s; z = fsqrt(fmax2(0.0f, 1.0f - u));
    if (w < b->pd * b->trans) z = -z;
  } else {
    int cc = w >= b->pd + b->ps;
    float a = cc ? b->ca : b->a;
    // Visible normals (Dupuy and Benyoub 2023).
    Vec q = norm(V(b->wx * a, b->wy * a, b->wz));
    sincos2pi(u, &s, &c);
    float cz = (1.0f - v) * (1.0f + q.z) - q.z, sr = fsqrt(sat(1.0f - cz * cz));
    Vec h = norm(V((sr * c + q.x) * a, (sr * s + q.y) * a, fmax2(1e-6f, cz + q.z)));
    float oh = b->wx * h.x + b->wy * h.y + b->wz * h.z;
    x = 2.0f * oh * h.x - b->wx; y = 2.0f * oh * h.y - b->wy; z = 2.0f * oh * h.z - b->wz;
    *mirror = cc ? b->ccMirror : b->mirror;
    if (z < 1e-4f) { *pdf = 0.0f; return V(0, 0, 0); }
  }
  Vec f = bsdfEval(b, x, y, z, pdf, 0);
  *d = V(b->T.x * x + b->Bt.x * y + b->N.x * z, b->T.y * x + b->Bt.y * y + b->N.y * z, b->T.z * x + b->Bt.z * y + b->N.z * z);
  if (*pdf <= 1e-9f) return V(0, 0, 0);
  return scl(f, 1.0f / *pdf);
}
INL Vec evalWorld(const Bsdf *b, Vec d, float *pdf, int part) { return bsdfEval(b, dot(d, b->T), dot(d, b->Bt), dot(d, b->N), pdf, part); }

/** Softens the hard edge that smooth shading shows on coarse meshes (Chiang et al. 2019). */
INL float terminator(const Surf *s, Vec d) {
  if (s->m->flags & M_LEAF) return 1.0f;
  float cg = dot(s->ng, d), cs = dot(s->ns, d), cc = dot(s->ns, s->ng);
  if (cg <= 0.0f || cs <= 0.0f) return 1.0f;
  float g = fmin2(1.0f, cg / fmax2(1e-6f, cs * cc));
  return g >= 1.0f ? 1.0f : -g * g * g + g * g + g;
}
INL Vec offset(const Surf *s, Vec d) { return mad(s->p, s->ng, dot(d, s->ng) >= 0.0f ? s->err : -s->err); }

// ------------------------------------------------------------------ light that reaches a point directly

INL float lampFall(const Lamp *l, float d2, float dz) {
  float d = fsqrt(d2), k = 1.0f / fmax2(d2, sq(l->r) * 4.0f);
  if (l->range > 0.0f) k *= sq(sat(1.0f - sq(sq(d / l->range))));
  if (l->type == 1) k *= smoothstep(l->c0, l->c1, dz / d);
  return k;
}

/**
 * How strongly a strip shines towards a point (d: from there to the strip, length 1). Bare strips shine all round; those
 * in a profile or behind an edge to one side only, along (c0, c1, range), which stands square to the strip.
 */
INL float stripLobe(const Lamp *l, Vec d) {
  if (l->c0 == 0.0f && l->c1 == 0.0f && l->range == 0.0f) return 1.0f;
  return 4.0f * fmax2(0.0f, -(d.x * l->c0 + d.y * l->c1 + d.z * l->range));
}
/** About how much light of a strip arrives at a point (d: from there to the strip's middle). */
INL float stripReach(const Lamp *l, Vec d) {
  Vec a = V(l->ax[0], l->ax[1], l->ax[2]);
  float aa = dot(a, a), t = -dot(d, a) / fmax2(aa, 1.0f);
  Vec q = mad(d, a, t < -1.0f ? -1.0f : t > 1.0f ? 1.0f : t);
  float D2 = fmax2(dot(q, q), 900.0f), D = fsqrt(D2);
  return stripLobe(l, scl(q, 1.0f / D)) / (D * fsqrt(D2 + aa));
}

/** strips: how much of the light of strips counts here (see makeGlow). */
static Vec lampLight(const Surf *s, const Bsdf *b, float u, float v, float w, float strips) {
  float total = 0.0f, pick = 0.0f; int at = -1;
  for (uint32_t i = 0; i < S.nLamp; i++) {
    const Lamp *l = &S.lamp[i];
    Vec d = V(l->p[0] - s->p.x, l->p[1] - s->p.y, l->p[2] - s->p.z);
    float d2 = dot(d, d);
    if (l->type != 2 && l->range > 0.0f && d2 > l->range * l->range) continue;
    if (b->trans <= 0.0f && l->type != 2 && dot(d, s->ng) < -l->r) continue;
    float k = lampFall(l, d2, -(d.x * l->ax[0] + d.y * l->ax[1] + d.z * l->ax[2])) * (l->I[0] + l->I[1] + l->I[2]);
    if (l->type == 2) k = strips * stripReach(l, d) * (l->I[0] + l->I[1] + l->I[2]);
    if (k <= 0.0f) continue;
    total += k;
    // Reservoir sampling with one number, rescaled at every step.
    float q = k / total;
    if (w < q) { at = (int)i; pick = k; w /= q; } else w = (w - q) / (1.0f - q);
  }
  if (at < 0) return V(0, 0, 0);
  const Lamp *l = &S.lamp[at];
  Vec c = V(l->p[0], l->p[1], l->p[2]);
  float along = 1.0f;
  if (l->type == 2) {
    // A point of the strip, chosen by the angle under which it is seen: as many near the lit point as far along the strip.
    Vec a = V(l->ax[0], l->ax[1], l->ax[2]), m = sub(c, s->p);
    float hl = fmax2(len(a), 1.0f), sn, cs; a = scl(a, 1.0f / hl);
    float t0 = -dot(m, a), D = fmax2(len(mad(m, a, t0)), 5.0f), lo = atan2f_(-hl - t0, D), hi = atan2f_(hl - t0, D);
    sincos2pi((lo + (hi - lo) * u) * (0.5f / PI), &sn, &cs);
    float x = D * sn / fmax2(cs, 1e-4f);
    along = (hi - lo) * (D * D + x * x) / (D * 2.0f * hl);
    c = mad(c, a, t0 + x);
  }
  Vec d = sub(c, s->p);
  float dl = len(d);
  if (dl < 1.0f) return V(0, 0, 0);
  // A point on the lamp's disc as seen from here: soft shadow edges.
  Vec dn = scl(d, 1.0f / dl), t1, t2; float si, co, rr = l->r * fsqrt(l->type == 2 ? w : u);
  if (rr > 0.0f) { basis(dn, &t1, &t2); sincos2pi(v, &si, &co); d = add(d, add(scl(t1, rr * co), scl(t2, rr * si))); }
  float d2 = dot(d, d); dl = fsqrt(d2); dn = scl(d, 1.0f / dl);
  float pdf;
  Vec f = evalWorld(b, dn, &pdf, 1);
  if (f.x + f.y + f.z <= 0.0f) return V(0, 0, 0);
  float k = lampFall(l, d2, -(dn.x * l->ax[0] + dn.y * l->ax[1] + dn.z * l->ax[2]) * dl);
  if (l->type == 2) k = strips * along * stripLobe(l, dn) / fmax2(d2, 100.0f);
  if (k <= 0.0f) return V(0, 0, 0);
  Vec T;
  if (!visible(offset(s, dn), dn, dl - 0.5f, l->obj, &T)) return V(0, 0, 0);
  k *= total / pick * terminator(s, dn);
  return V(f.x * T.x * l->I[0] * k, f.y * T.y * l->I[1] * k, f.z * T.z * l->I[2] * k);
}

/**
 * A strip of light lights a narrow band of the ceiling or the wall next to it, and that band lights the room. Paths that
 * start in the room would find it by chance only. So it is worked out first: many points of what the strips light, each
 * with the light it throws back (c, for a direction square to the surface), also after a few short ways to and fro in a
 * channel (each up to NEAR mm). Matt surfaces take light from these points as from lamps. What a path meets after it
 * left a matt surface shows neither the light of strips nor that of points nearer than NEAR: that is what the points
 * themselves have brought already. A mirror sees the band itself.
 */
typedef struct { Vec p, n; float c[3], back; } Glow;
#define GLOWS 6144
#define NEAR 500.0f
static Glow *glow; static uint32_t nGlow;

static void makeGlow(void) {
  enum { RAYS = 1280 };
  glowOk = 1; nGlow = 0;
  float all = 0.0f; uint32_t strips = 0;
  for (uint32_t i = 0; i < S.nLamp; i++) if (S.lamp[i].type == 2) { all += S.lamp[i].I[0] + S.lamp[i].I[1] + S.lamp[i].I[2]; strips++; }
  if (all <= 0.0f || strips * 16 > RAYS) return;
  if (!glow) glow = alloc(GLOWS * sizeof(Glow));
  if (!glow) return;
  for (uint32_t i = 0; i < S.nLamp; i++) {
    const Lamp *l = &S.lamp[i];
    if (l->type != 2) continue;
    uint32_t m = 8 + (uint32_t)((float)(RAYS - strips * 8) * (l->I[0] + l->I[1] + l->I[2]) / all);
    Vec way = V(l->c0, l->c1, l->range), t1, t2; int side = dot(way, way) > 0.0f;
    if (side) basis(way = norm(way), &t1, &t2);
    for (uint32_t j = 0; j < m; j++) {
      float u = ((float)j + 0.5f) * 0.7548776662f, v = ((float)j + 0.5f) * 0.5698402910f, si, co, k = 4.0f / (float)m;
      u -= ffloor(u); v -= ffloor(v);
      sincos2pi(v, &si, &co);
      Vec o = mad(V(l->p[0], l->p[1], l->p[2]), V(l->ax[0], l->ax[1], l->ax[2]), 2.0f * ((float)j + 0.5f) / (float)m - 1.0f), d, c = V(l->I[0] * k, l->I[1] * k, l->I[2] * k);
      if (side) { float r = fsqrt(u); d = add(add(scl(t1, r * co), scl(t2, r * si)), scl(way, fsqrt(1.0f - u))); }
      else { float z = 1.0f - 2.0f * u, r = fsqrt(fmax2(0.0f, 1.0f - z * z)); d = V(r * co, r * si, z); }
      float gone = 0.0f; int done = 0;
      for (int pass = 0; pass < 48 && nGlow < GLOWS; pass++) {
        RayP r; Hit h; h.t = FAR; h.inst = -1; h.tri = 0;
        prep(&r, o, d); closest(&r, S.root[0], &h, -1);
        if (h.t >= FAR) break;
        gone += h.t;
        if (done && gone > NEAR) break;
        Surf s; surface(&r, &h, &s);
        const Mat *q = s.m;
        uint32_t dice = mix32(mix32(j * 48u + (uint32_t)pass) + i);
        // Its own housing lets the light out; glass and thin things let it through.
        if (s.obj == l->obj || (q->flags & (M_GLASS | M_TINT | M_WATER)) || ((q->flags & M_ALPHA) && s.alpha < 0.995f && unit(dice) >= s.alpha)) {
          if (s.obj != l->obj && (q->flags & M_GLASS)) c = V(c.x * q->base[0], c.y * q->base[1], c.z * q->base[2]);
          o = offset(&s, d);
          continue;
        }
        float d0 = q->f0 * q->spec * (1.0f - q->metal);
        c = V(c.x * (s.col.x + (1.0f - s.col.x) * d0), c.y * (s.col.y + (1.0f - s.col.y) * d0), c.z * (s.col.z + (1.0f - s.col.z) * d0));
        Glow *g = &glow[nGlow++];
        g->p = s.p; g->n = s.ng; g->back = q->trans; g->c[0] = c.x; g->c[1] = c.y; g->c[2] = c.z;
        // On in any direction, those near the upright more often; the darker the surface, the sooner it ends.
        float keep = fmin2(0.95f, max3(s.col));
        if (unit(mix32(dice + 4u)) >= keep) break;
        c = scl(c, 1.0f / keep);
        Vec n = unit(mix32(dice + 1u)) < q->trans ? neg(s.ng) : s.ng, a, b;
        float z = unit(mix32(dice + 2u)), e = fsqrt(z);
        basis(n, &a, &b); sincos2pi(unit(mix32(dice + 3u)), &si, &co);
        d = norm(add(add(scl(a, e * co), scl(b, e * si)), scl(n, fsqrt(1.0f - z))));
        o = offset(&s, d); gone = 0.0f; done++;
      }
    }
  }
}

/** The light of one of these points, chosen by chance: its number, the way to it, and how much of its colour arrives (without what is in between). n: the surface at p, or none. near: how much those nearer than NEAR count. */
static int pickGlow(Vec p, const Vec *n, float trans, float near, float u, float v, Vec *way, float *dist, float *k) {
  enum { TRY = 8 };
  float total = 0.0f, pick = 0.0f; int at = -1;
  for (int i = 0; i < TRY; i++) {
    uint32_t j = (uint32_t)(((float)i + u) * (1.0f / TRY) * (float)nGlow);
    if (j >= nGlow) j = nGlow - 1;
    const Glow *g = &glow[j];
    Vec d = sub(g->p, p);
    float d2 = dot(d, d), dl = fsqrt(d2);
    if (dl < 1.0f) continue;
    d = scl(d, 1.0f / dl);
    float a = -dot(d, g->n), e = (a > 0.0f ? a * (1.0f - g->back) : -a * g->back) / fmax2(d2, 1e4f), w;
    if (dl < NEAR) e *= near;
    if (n) { float c = dot(d, *n); e *= c > 0.0f ? c * (1.0f - trans) : -c * trans; }
    if ((w = e * (g->c[0] + g->c[1] + g->c[2])) <= 0.0f) continue;
    total += w;
    float q = w / total;
    if (v < q) { at = (int)j; pick = w; *way = d; *dist = dl; *k = e; v /= q; } else v = (v - q) / (1.0f - q);
  }
  if (at >= 0) *k *= total / pick * (float)nGlow / (float)TRY;
  return at;
}

/** The light of the strips that comes back from what is next to them, on a matt surface. */
static Vec glowLight(const Surf *s, const Bsdf *b, float near, float u, float v) {
  Vec d, T; float dl, k;
  int at = pickGlow(s->p, &s->ns, b->trans, near, u, v, &d, &dl, &k);
  if (at < 0 || (b->trans <= 0.0f && dot(d, s->ng) <= 0.0f) || !visible(offset(s, d), d, dl - 1.0f, -1, &T)) return V(0, 0, 0);
  const Vec kd = dot(d, s->ns) >= 0.0f ? b->kd : b->kt;
  k *= b->dim * (1.0f / PI) * terminator(s, d);
  return V(kd.x * T.x * glow[at].c[0] * k, kd.y * T.y * glow[at].c[1] * k, kd.z * T.z * glow[at].c[2] * k);
}

static Vec sunLight(const Surf *s, const Bsdf *b, float u, float v) {
  if (S.sunE.x + S.sunE.y + S.sunE.z <= 0.0f) return V(0, 0, 0);
  Vec t1, t2, d; float si, co;
  basis(S.sunDir, &t1, &t2); sincos2pi(v, &si, &co);
  float r = S.sunRad * fsqrt(u);
  d = norm(add(S.sunDir, add(scl(t1, r * co), scl(t2, r * si))));
  if (b->trans <= 0.0f && dot(d, s->ng) <= 0.0f) return V(0, 0, 0);
  float pdf;
  Vec f = evalWorld(b, d, &pdf, 1), T;
  if (f.x + f.y + f.z <= 0.0f || !visible(offset(s, d), d, FAR, -1, &T)) return V(0, 0, 0);
  return scl(mul(mul(f, T), S.sunE), terminator(s, d));
}

static Vec skyLight(const Surf *s, const Bsdf *b, const Aim *aim, float u, float v, float w) {
  Vec d;
  if (w < aim->share) {
    float q = w / aim->share * aim->sum; uint32_t i = 0;
    for (; i + 1 < S.nPortal; i++) { if (q < aim->w[i]) break; q -= aim->w[i]; }
    const Portal *p = &S.portal[i];
    float x = (2 * u - 1) * p->hw, y = (2 * v - 1) * p->hh;
    d = norm(V(p->c[0] + p->a[0] * x + p->b[0] * y - s->p.x, p->c[1] + p->a[1] * x + p->b[1] * y - s->p.y, p->c[2] + p->a[2] * x + p->b[2] * y - s->p.z));
  } else d = envSample(u, v);
  if (b->trans <= 0.0f && dot(d, s->ng) <= 0.0f) return V(0, 0, 0);
  float pb, pl;
  Vec f = evalWorld(b, d, &pb, 0), T;
  if (f.x + f.y + f.z <= 0.0f) return V(0, 0, 0);
  pl = skyPdf(aim, s->p, d);
  if (pl <= 1e-9f || !openSky(offset(s, d), d, &T)) return V(0, 0, 0);
  Vec e = calm(envAt(d));
  return scl(mul(mul(f, T), e), pl / (pl * pl + pb * pb) * terminator(s, d));
}

// ------------------------------------------------------------------ paths

INL Vec ripples(Vec p, float amp) {
  float x = p.x * 0.001f, y = p.y * 0.001f, gx = 0, gy = 0, s, c;
  sincos2pi((x * 5.1f + y * 1.8f) * 0.15915494f, &s, &c); gx += 0.030f * c; gy += 0.0105f * c;
  sincos2pi((x * -2.3f + y * 6.7f) * 0.15915494f, &s, &c); gx += -0.0088f * c; gy += 0.022f * c;
  sincos2pi((x * 11.0f + y * 9.3f) * 0.15915494f, &s, &c); gx += 0.0112f * c; gy += 0.0112f * c;
  sincos2pi((x * 17.0f - y * 13.0f) * 0.15915494f, &s, &c); gx += 0.010f * c; gy += -0.006f * c;
  if (amp > 1.2f) {
    // Bubbling water: rough and restless.
    float e = 0.02f, k = (amp - 1.0f) * 0.35f;
    Vec q = V(x * 14, y * 14, 3.7f); float n0 = noise3(q);
    gx += k * (noise3(V(q.x + e * 14, q.y, q.z)) - n0) / (e * 14) * 1.6f; gy += k * (noise3(V(q.x, q.y + e * 14, q.z)) - n0) / (e * 14) * 1.6f;
    amp = 1.2f;
  }
  return norm(V(-gx * amp, -gy * amp, 1.0f));
}

// ------------------------------------------------------------------ remembered light
//
// Light that has already bounced once off a matt surface changes slowly from place to place, so it is remembered per
// small cell of space (about a hand's width) and direction, and used again instead of following every path to its end.
// What the camera sees directly is always computed in full; only the light that arrives there from other surfaces is
// taken from this memory. The memory is filled before the first pass and keeps getting better while the picture is made.

typedef struct { uint32_t key; float n, c[3]; } Cell;
#define CELLS (1u << 18)
static Cell *cells;
static float cellSize = 160.0f;
static float stepK[2049];
static int cacheOn, evenCells; // evenCells: cells of one size everywhere (light probes), not larger far from the camera

void EXPORT(set_cache)(float size) {
  cacheOn = size > 0.0f; cellSize = size;
  if (cacheOn && !cells) cells = alloc(CELLS * sizeof(Cell));
  if (cells) memset(cells, 0, CELLS * sizeof(Cell)); else cacheOn = 0;
  for (int i = 1; i <= 2048; i++) stepK[i] = powf_((float)i, -0.7f);
}
static Cell *cellAt(Vec p, Vec n, int make) {
  float d = evenCells ? 0.0f : len(sub(p, C.o)), s = cellSize; int lv = 0;
  while (d > 9000.0f && lv < 10) { d *= 0.5f; s *= 2.0f; lv++; }
  float k = 1.0f / s;
  if (evenCells) p = mad(p, n, 0.11f * s); // floors at 0 and walls on round numbers must not fall between two cells
  int x = (int)ffloor(p.x * k), y = (int)ffloor(p.y * k), z = (int)ffloor(p.z * k);
  int a = (int)ffloor(n.x * 1.3f + 0.5f) + 1, b = (int)ffloor(n.y * 1.3f + 0.5f) + 1, c = (int)ffloor(n.z * 1.3f + 0.5f) + 1;
  uint32_t h = ihash(x, y, z), key = mix32(h ^ (uint32_t)(a + b * 3 + c * 9 + lv * 27) * 2654435761u) | 1u;
  uint32_t i = mix32(key ^ (h << 7)) & (CELLS - 1);
  for (int t = 0; t < 12; t++, i = (i + 1) & (CELLS - 1)) {
    Cell *q = &cells[i];
    if (q->key == key) return q;
    if (!q->key) { if (!make) return 0; q->key = key; return q; }
  }
  return 0;
}
static void keepLight(Vec p, Vec n, Vec e) {
  if (!(max3(e) < 1e6f)) return;
  Cell *q = cellAt(p, n, 1);
  if (!q) return;
  // An average in which newer values count more: each value rests on what is known of the light behind it, and that is
  // too little at first.
  if (q->n < 2048.0f) q->n += 1.0f;
  float k = stepK[(int)q->n];
  q->c[0] += (e.x - q->c[0]) * k; q->c[1] += (e.y - q->c[1]) * k; q->c[2] += (e.z - q->c[2]) * k;
}
/** Remembered light near a point (moved a little by chance, which blends neighbouring cells). */
static int recall(Vec p, Vec n, float u, float v, float least, Vec *e) {
  Vec t, b; basis(n, &t, &b);
  float s = cellSize * (evenCells ? 1.0f : fmax2(1.0f, len(sub(p, C.o)) * (1.0f / 9000.0f)));
  p = add(p, add(scl(t, (u - 0.5f) * s), scl(b, (v - 0.5f) * s)));
  const Cell *q = cellAt(p, n, 0);
  if (!q || q->n < least) return 0;
  *e = V(q->c[0], q->c[1], q->c[2]);
  return 1;
}

typedef struct { Vec o, d, thr; float fw; int force, depth, straight; } Branch;
typedef struct { float c[3], a[3], n[3], e[3]; } Out;

INL void addC(Out *o, Vec c, float lim) {
  float m = max3(c);
  if (!(m < 1e12f)) return; // not a number, or a run-away value
  if (m > lim) c = scl(c, lim / m);
  o->c[0] += c.x; o->c[1] += c.y; o->c[2] += c.z;
}

INL int b_trans(const Mat *m) { return m->trans <= 0.0f; }

static void path(Vec o0, Vec d0, const Samp *sm, Out *out) {
  Branch st[8]; int nb = 0;
  st[nb].o = o0; st[nb].d = d0; st[nb].thr = V(1, 1, 1); st[nb].fw = 1.0f; st[nb].force = 0; st[nb].depth = 0; st[nb++].straight = 1;
  uint32_t dim = 8;
  while (nb) {
    Branch br = st[--nb];
    Vec o = br.o, d = br.d, thr = br.thr;
    int straight = br.straight, force = br.force, eye = 1, mirror = 1, soft = 0, passes = 0, depth = br.depth;
    float fw = br.fw, pb = 0.0f, strips = 1.0f;
    Aim aim; aim.share = 0.0f; aim.sum = 0.0f;
    Vec from = o; int haveAim = 0;
    Vec sig = V(0, 0, 0); int inWater = 0;
    for (;;) {
      RayP r;
      Hit h; h.t = FAR; h.inst = -1; h.tri = 0;
      nRays++;
      prep(&r, o, d);
      r.eye = straight;
      closest(&r, S.root[0], &h, -1);
      if (h.t >= FAR) {
        if (straight) { out->e[0] += thr.x; out->e[1] += thr.y; out->e[2] += thr.z; break; }
        Vec e = envAt(d);
        if (!eye) e = calm(e);
        float w = 1.0f;
        if (haveAim) { float pl = skyPdf(&aim, from, d); w = pb * pb / (pb * pb + pl * pl); }
        addC(out, scl(mul(thr, e), w), eye ? FAR : C.clampI);
        if (mirror && depth < 4 && dot(d, S.sunDir) > S.sunCos) {
          // The sun's own picture in a mirror or in glass (kept at a sane brightness).
          Vec q = scl(S.sunE, 1.0f / (PI * S.sunRad * S.sunRad));
          addC(out, mul(thr, q), eye ? C.clampI * 4.0f : C.clampI);
        }
        break;
      }
      Surf s;
      surface(&r, &h, &s);
      if (!eye) s.col = calm(s.col);
      const Mat *m = s.m;
      if (inWater) thr = V(thr.x * expf_(-sig.x * h.t), thr.y * expf_(-sig.y * h.t), thr.z * expf_(-sig.z * h.t));
      if (++passes > 48) break;

      if (m->flags & M_TINT) { o = offset(&s, d); continue; }

      if ((m->flags & M_GLASS) && !force) {
        float c = ffabs(dot(d, s.ns)), F = m->f0 + (1.0f - m->f0) * pow5(1.0f - c);
        F = fmin2(F * m->spec, 1.0f);
        Vec rd = mad(d, s.ns, 2.0f * ffabs(dot(d, s.ns)));
        if (dot(rd, s.ng) < 0.0f) rd = mad(d, s.ng, -2.0f * dot(d, s.ng));
        Vec thru = V(thr.x * m->base[0] * (1 - F), thr.y * m->base[1] * (1 - F), thr.z * m->base[2] * (1 - F));
        if (m->flags & M_FROST) {
          // Milky or patterned glass: the light goes on in a cone around its way.
          float u, v; pair(sm, dim++, &u, &v);
          float a = m->rough * m->rough, k = a * fsqrt(u / fmax2(1e-4f, 1.0f - u * 0.95f)), si, co; Vec t1, t2;
          basis(d, &t1, &t2); sincos2pi(v, &si, &co);
          Vec nd = norm(add(d, add(scl(t1, k * co), scl(t2, k * si))));
          if (fw > 0.0f) { for (int q = 0; q < 1; q++) { out->a[0] += fw * m->base[0]; out->a[1] += fw * m->base[1]; out->a[2] += fw * m->base[2]; out->n[0] += fw * s.ns.x; out->n[1] += fw * s.ns.y; out->n[2] += fw * s.ns.z; } fw = 0.0f; }
          pair(sm, dim++, &u, &v);
          if (u < F) { thr = V(thr.x, thr.y, thr.z); d = rd; mirror = 1; } else { float q = 1.0f / (1.0f - F); thr = scl(thru, q); d = nd; mirror = 0; if (!haveAim) mirror = 0; }
          straight = 0; haveAim = 0;
          o = offset(&s, d);
          continue;
        }
        if (straight && nb < 7 && depth == 0) {
          // Seen by the camera: both the view through the pane and its reflection are followed.
          float u, v; pair(sm, dim++, &u, &v);
          float q = fmin2(1.0f, F * 3.0f);
          if (u < q) { Branch *n = &st[nb++]; n->o = offset(&s, rd); n->d = rd; n->thr = scl(thr, F / q); n->fw = fw * F / q; n->force = 0; n->depth = 1; n->straight = 0; }
          thr = thru; fw *= 1.0f - F;
          o = offset(&s, d);
          continue;
        }
        float u, v; pair(sm, dim++, &u, &v);
        if (u < F) { d = rd; straight = 0; o = offset(&s, d); haveAim = 0; continue; }
        thr = scl(thru, 1.0f / (1.0f - F));
        o = offset(&s, d);
        continue;
      }

      if (m->flags & M_WATER) {
        float up = ffabs(s.ng.z);
        if (up < 0.5f) { o = offset(&s, d); inWater = d.x * s.ng.x + d.y * s.ng.y + d.z * s.ng.z < 0.0f && s.front; if (inWater) sig = V(m->emis[0], m->emis[1], m->emis[2]); continue; }
        Vec rn = ripples(s.p, m->bump);
        int down = d.z < 0.0f;
        if (!down) rn = neg(rn);
        float c = fmax2(1e-3f, -dot(d, rn)), eta = down ? 1.333f : 1.0f / 1.333f;
        float F = fresnelDiel(c, eta);
        Vec rd = mad(d, rn, 2.0f * c);
        float si2 = (1.0f - c * c) / (eta * eta), u, v;
        pair(sm, dim++, &u, &v);
        float body = down ? m->opacity : 0.0f;
        if (body > 0.0f && v < body) goto shade; // murky water: its own colour
        if (fw > 0.0f && down) {
          float q = fmin2(1.0f, F * 2.0f + 0.05f);
          if (nb < 7 && depth == 0) {
            if (u < q) { Branch *n = &st[nb++]; n->o = offset(&s, rd); n->d = rd; n->thr = scl(thr, F / q); n->fw = 0.0f; n->force = 0; n->depth = 1; n->straight = 0; }
            u = 1.0f; thr = scl(thr, 1.0f - F); F = 0.0f;
          }
        }
        if (u < F || si2 >= 1.0f) { d = rd; if (d.z * (down ? 1.0f : -1.0f) < 0.01f) d.z = down ? 0.01f : -0.01f; d = norm(d); }
        else {
          float ct = fsqrt(1.0f - si2);
          d = norm(add(scl(d, 1.0f / eta), scl(rn, c / eta - ct)));
          inWater = down;
          if (down) sig = V(m->emis[0], m->emis[1], m->emis[2]);
        }
        straight = 0; haveAim = 0; mirror = 1;
        o = offset(&s, d);
        continue;
      }

      if ((m->flags & M_ALPHA) && !force && s.alpha < 0.995f) {
        float u, v; pair(sm, dim++, &u, &v);
        if (straight && nb < 7 && depth == 0) {
          float q = fmin2(1.0f, s.alpha * 2.0f);
          if (u < q) { Branch *n = &st[nb++]; n->o = mad(o, d, h.t - fmax2(0.2f, 4.0f * s.err)); n->d = d; n->thr = scl(thr, s.alpha / q); n->fw = fw * s.alpha / q; n->force = 1; n->depth = 0; n->straight = 0; }
          thr = scl(thr, 1.0f - s.alpha); fw *= 1.0f - s.alpha;
          if (max3(thr) < 0.004f) break;
          o = offset(&s, d);
          continue;
        }
        if (u >= s.alpha) { o = offset(&s, d); continue; }
      }
    shade:
      force = 0;
      straight = 0;
      // (A mirror looks like what is seen in it: the cleaning goes by that, not by the glass.)
      if (fw > 0.0f && !(m->metal > 0.9f && s.rough < 0.06f && depth < 3)) {
        Vec al = m->metal > 0.5f ? lerp(s.col, V(1, 1, 1), 0.3f) : s.col;
        out->a[0] += fw * al.x; out->a[1] += fw * al.y; out->a[2] += fw * al.z;
        out->n[0] += fw * s.ns.x; out->n[1] += fw * s.ns.y; out->n[2] += fw * s.ns.z;
        fw = 0.0f;
      }
      float lim = eye ? FAR : C.clampI;
      if (s.emis.x + s.emis.y + s.emis.z > 0.0f && (mirror || !m->lamp)) addC(out, mul(thr, s.emis), lim);
      float u, v, w, q, x;
      if (cacheOn && !eye && soft && strips < 0.1f && b_trans(m) && h.t > cellSize * 1.5f) {
        Vec e; pair(sm, dim++, &u, &v);
        if (recall(s.p, s.ng, u, v, 12.0f, &e)) { addC(out, mul(thr, mul(s.col, e)), lim); break; }
      }
      Bsdf b;
      bsdfInit(&b, &s, neg(d));
      // Direct light: all kinds at the first point, one kind (chosen by chance) further along the path.
      aimAt(s.p, s.ns, b.trans, &aim);
      haveAim = 1; from = s.p;
      int kinds = 1 | (S.sunE.x > 0.0f ? 2 : 0) | (S.nLamp ? 4 : 0) | (nGlow ? 8 : 0); float kw = 1.0f;
      if (depth > 0 && kinds > 1) {
        pair(sm, dim++, &w, &q);
        int n = 0, k;
        for (int i = 1; i < 16; i <<= 1) n += (kinds & i) != 0;
        k = (int)(w * (float)n);
        for (int i = 1; i < 16; i <<= 1) if ((kinds & i) && k-- == 0) { kinds = i; break; }
        kw = (float)n;
      }
      if (kinds & 1) { pair(sm, dim++, &u, &v); pair(sm, dim++, &w, &q); Vec c = skyLight(&s, &b, &aim, u, v, w); addC(out, scl(mul(thr, c), kw), lim); }
      if (kinds & 2) { pair(sm, dim++, &u, &v); Vec c = sunLight(&s, &b, u, v); addC(out, scl(mul(thr, c), kw), lim); }
      if (kinds & 4) { pair(sm, dim++, &u, &v); pair(sm, dim++, &w, &q); Vec c = lampLight(&s, &b, u, v, w, strips); addC(out, scl(mul(thr, c), kw), lim); }
      if (kinds & 8) { pair(sm, dim++, &u, &v); Vec c = glowLight(&s, &b, strips, u, v); addC(out, scl(mul(thr, c), kw), lim); }
      if (++depth > C.maxDepth) break;
      pair(sm, dim++, &u, &v); pair(sm, dim++, &w, &x);
      Vec nd; int mir;
      Vec k = bsdfSample(&b, u, v, w, &nd, &pb, &mir);
      if (pb <= 0.0f) break;
      if (b.trans <= 0.0f && dot(nd, s.ng) <= 0.0f) break;
      thr = mul(thr, scl(k, terminator(&s, nd)));
      if (nGlow) {
        // The matt part of this surface has its light of the strips; only its mirror part sees what they light.
        float c = dot(nd, s.ns), matt = lum(c >= 0.0f ? b.kd : b.kt) * (c >= 0.0f ? c * (1.0f - b.trans) : -c * b.trans) * b.dim * (1.0f / PI) / pb;
        strips = sat(1.0f - matt / fmax2(1e-9f, lum(k)));
      }
      mirror = mirror && mir;
      if (!mir) eye = 0;
      soft = w < b.pd || b.a > 0.12f; // a blurred reflection still needs real detail at its end
      float mx = max3(thr);
      if (mx <= 0.0f) break;
      if (depth > 2) {
        float keep = fmin2(0.96f, mx * 1.2f + 0.02f);
        if (x >= keep) break;
        thr = scl(thr, 1.0f / keep);
      }
      d = nd;
      o = offset(&s, d);
      inWater = 0;
    }
  }
}

/**
 * Follows one path and leaves the light it finds in the memory. Returns the light that comes from the start of the
 * path. probe: a light probe is there instead of a camera: the first surface may be taken from the memory, and the sky
 * and glowing things count when they are seen directly. back is set when the inside of a solid thing was met.
 */
static Vec learn(Vec o, Vec d, const Samp *sm, int probe, int *back) {
  struct { Vec p, n, alb, e, tint; } vt[8];
  int n = 0, passes = 0, cut = 0; uint32_t dim = 8;
  Vec tint = V(1, 1, 1), end = V(0, 0, 0), seen = V(0, 0, 0);
  float pb = 0.0f; Aim aim; int haveAim = 0;
  for (;;) {
    RayP r; Hit h; h.t = FAR; h.inst = -1; h.tri = 0;
    nRays++;
    prep(&r, o, d);
    closest(&r, S.root[0], &h, -1);
    if (h.t >= FAR) {
      if (n || probe) { Vec e = calm(envAt(d)); float w = 1.0f; if (haveAim) { float pl = skyPdf(&aim, vt[n - 1].p, d); w = pb * pb / (pb * pb + pl * pl); } end = scl(e, w); }
      break;
    }
    Surf s; surface(&r, &h, &s);
    s.col = calm(s.col);
    const Mat *m = s.m;
    float u, v, w, q;
    if (++passes > 32) break;
    if (m->flags & (M_TINT | M_GLASS | M_WATER)) {
      if (m->flags & M_GLASS) {
        float F = m->f0 + (1.0f - m->f0) * pow5(1.0f - ffabs(dot(d, s.ns)));
        pair(sm, dim++, &u, &v);
        if (u < F && !(m->flags & M_FROST)) d = norm(mad(d, s.ns, -2.0f * dot(d, s.ns)));
        else tint = V(tint.x * m->base[0], tint.y * m->base[1], tint.z * m->base[2]);
      } else if (m->flags & M_WATER) tint = V(tint.x * fsqrt(m->base[0]), tint.y * fsqrt(m->base[1]), tint.z * fsqrt(m->base[2]));
      o = offset(&s, d);
      continue;
    }
    if ((m->flags & M_ALPHA) && s.alpha < 0.995f) { pair(sm, dim++, &u, &v); if (u >= s.alpha) { o = offset(&s, d); continue; } }
    if (probe && !n && !s.front && m->trans <= 0.0f && !(m->flags & (M_ALPHA | M_CUT))) { *back = 1; return V(0, 0, 0); }
    if (n && s.emis.x + s.emis.y + s.emis.z > 0.0f && !m->lamp) { end = s.emis; }
    if (probe && !n && !m->lamp) seen = s.emis;
    pair(sm, dim++, &u, &v);
    Vec known;
    if (probe && !n && m->trans <= 0.0f && recall(s.p, s.ng, u, v, 14.0f, &known)) return mul(tint, add(seen, mul(s.col, known)));
    if (n > (probe ? 0 : 1) && m->trans <= 0.0f && u < 0.75f && recall(s.p, s.ng, v, u / 0.75f, 24.0f, &known)) { end = add(end, mul(s.col, known)); break; }
    end = V(0, 0, 0);
    // The point answers light like matt white; its own colour is applied when the light is used.
    Bsdf b;
    b.N = s.ns; basis(b.N, &b.T, &b.Bt); b.wx = 0; b.wy = 0; b.wz = 1.0f; b.kd = V(1, 1, 1); b.f0 = V(0, 0, 0); b.sh = V(0, 0, 0); b.trans = 0.0f; b.a = 1.0f; b.cc = 0.0f; b.ca = 1.0f; b.dim = 1.0f; b.shr = 1.0f;
    b.pd = 1.0f; b.ps = 0.0f; b.pc = 0.0f; b.mirror = 1; b.ccMirror = 1;
    vt[n].p = s.p; vt[n].n = s.ng; vt[n].alb = s.col; vt[n].tint = tint; tint = V(1, 1, 1);
    aimAt(s.p, s.ns, 0.0f, &aim); haveAim = 1;
    pair(sm, dim++, &u, &v); pair(sm, dim++, &w, &q);
    Vec e = skyLight(&s, &b, &aim, u, v, w);
    pair(sm, dim++, &u, &v);
    e = add(e, sunLight(&s, &b, u, v));
    if (S.nLamp) { pair(sm, dim++, &u, &v); pair(sm, dim++, &w, &q); e = add(e, lampLight(&s, &b, u, v, w, nGlow ? 0.0f : 1.0f)); }
    if (nGlow) { pair(sm, dim++, &u, &v); e = add(e, glowLight(&s, &b, 0.0f, u, v)); }
    vt[n].e = e;
    if (++n >= 6) { cut = 1; break; }
    pair(sm, dim++, &u, &v);
    float sr = fsqrt(u), z = fsqrt(fmax2(0.0f, 1.0f - u)), si, co; sincos2pi(v, &si, &co);
    d = norm(add(add(scl(b.T, sr * co), scl(b.Bt, sr * si)), scl(b.N, z)));
    pb = z * (1.0f / PI);
    if (dot(d, s.ng) <= 0.0f) break;
    o = offset(&s, d);
  }
  // Back along the path: what each point receives is its direct light and what the next point sends on.
  // Where the path was cut off, the last point goes by what is known of it; if nothing is, the last points know too
  // little of the light behind them to be remembered.
  int sure = n;
  if (cut) {
    Vec known;
    if (recall(vt[n - 1].p, vt[n - 1].n, 0.5f, 0.5f, 4.0f, &known)) { vt[n - 1].e = known; sure = n - 1; } else sure = n - 3;
  }
  Vec in = mul(end, tint);
  for (int i = n - 1; i >= 0; i--) {
    Vec e = add(vt[i].e, in);
    float m = max3(e);
    if (m > C.clampI * 4.0f) e = scl(e, C.clampI * 4.0f / m);
    if (i < sure) keepLight(vt[i].p, vt[i].n, e);
    in = mul(mul(vt[i].alb, e), vt[i].tint);
  }
  return n ? add(in, mul(seen, vt[0].tint)) : in;
}

// ------------------------------------------------------------------ camera and tiles

void EXPORT(set_camera)(const float *p, int32_t type, int32_t W, int32_t H) {
  C.type = type; C.W = W; C.H = H;
  C.o = V(p[0], p[1], p[2]); C.r = V(p[3], p[4], p[5]); C.u = V(p[6], p[7], p[8]); C.f = V(p[9], p[10], p[11]);
  C.ax = p[12]; C.bx = p[13]; C.ay = p[14]; C.by = p[15]; C.lens = p[16]; C.focus = p[17];
}
void EXPORT(set_options)(float clampI, int32_t maxDepth, uint32_t seed) { C.clampI = clampI; C.maxDepth = maxDepth; C.seed = seed; }

static void cameraRay(const Samp *sm, int px, int py, Vec *o, Vec *d) {
  float a, b, s, c;
  pair(sm, 0, &a, &b);
  // A soft pixel filter: samples gather around the pixel's middle.
  float r = fsqrt(-2.0f * 0.6931472f * log2f_(1.0f - a * 0.95f)) * 0.42f;
  sincos2pi(b, &s, &c);
  float X = ((float)px + 0.5f + r * c) / (float)C.W * 2.0f - 1.0f, Y = 1.0f - ((float)py + 0.5f + r * s) / (float)C.H * 2.0f;
  Vec ro = C.o, rd;
  if (C.type == 2) {
    // 360° picture: X turns right from the camera's direction, Y looks up.
    float st, ct, sp, cp; sincos2pi(X * 0.5f, &st, &ct); sincos2pi(Y * 0.25f, &sp, &cp);
    rd = add(scl(add(scl(C.f, ct), scl(C.r, st)), cp), scl(C.u, sp));
  } else {
    float kx = C.ax * X + C.bx, ky = C.ay * Y + C.by;
    if (C.type == 1) { ro = add(C.o, add(scl(C.r, kx), scl(C.u, ky))); rd = C.f; }
    else {
      rd = add(C.f, add(scl(C.r, kx), scl(C.u, ky)));
      if (C.lens > 0.0f) {
        pair(sm, 1, &a, &b); sincos2pi(b, &s, &c);
        float lr = C.lens * fsqrt(a);
        Vec off = add(scl(C.r, lr * c), scl(C.u, lr * s));
        rd = sub(scl(rd, C.focus), off); ro = add(ro, off);
      }
    }
  }
  *o = ro; *d = norm(rd);
}

/** Fills the memory of bounced light with n paths spread over the whole picture (first = number of the first path). */
void EXPORT(train)(uint32_t first, uint32_t n) {
  if (!cacheOn) return;
  if (!glowOk) makeGlow();
  for (uint32_t i = first; i < first + n; i++) {
    float a, b; Samp sm;
    sm.seed = mix32(0x7a3bu ^ C.seed * 977u); sm.ridx = rev32(i);
    pair(&sm, 3, &a, &b);
    Vec o, d;
    sm.seed = mix32(sm.seed + i * 0x9e3779b9u);
    cameraRay(&sm, (int)(a * (float)C.W), (int)(b * (float)C.H), &o, &d);
    int back; learn(o, d, &sm, 0, &back);
  }
}

/**
 * Adds samples s0 … s0 + n − 1 of the pixels of a tile to `out` (12 numbers per pixel: light, colour, normal, and how
 * much of the background shows). skip: one byte per 8 × 8 block of the tile, 1 = already good enough.
 */
void EXPORT(render)(int32_t x0, int32_t y0, int32_t w, int32_t h, int32_t s0, int32_t n, float *out, const uint8_t *skip) {
  int bw = (w + 7) >> 3;
  if (!glowOk) makeGlow();
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
    if (skip && skip[(y >> 3) * bw + (x >> 3)]) continue;
    Out *o = (Out *)(out + (y * w + x) * 12);
    int px = x0 + x, py = y0 + y;
    Samp sm; sm.seed = mix32((uint32_t)px * 0x1f1f1f1fu ^ mix32((uint32_t)py + C.seed * 0x9e3779b9u));
    for (int i = s0; i < s0 + n; i++) {
      sm.ridx = rev32((uint32_t)i);
      Vec ro, rd;
      cameraRay(&sm, px, py, &ro, &rd);
      path(ro, rd, &sm, o);
    }
  }
}

/** Adds light g from direction d to the numbers of a point: its mean, its first moment, and how much of it goes along each axis, either way. */
static inline void gather(float *out, const float *g, Vec d) {
  const float e[3] = { d.x, d.y, d.z };
  for (int k = 0; k < 3; k++) { out[k] += g[k]; for (int a = 0; a < 3; a++) { out[3 + k * 3 + a] += g[k] * e[a]; out[14 + k * 3 + a] += g[k] * (e[a] < 0.0f ? -e[a] : e[a]); } }
}

/**
 * Light probes of the working view: the light that comes to points in space from everywhere, for red, green and blue.
 * Adds samples s0 … s0 + n − 1 of each of the np points (x, y, z and the room of the point) to `out`: 24 numbers each:
 * mean r g b; first moment of r (x y z), g, b; how many samples met the inside of a solid thing, and the number of
 * samples; light × |direction| of r (x y z), g, b (with the first moment this gives exactly what falls on surfaces that
 * face along an axis: walls, floors and ceilings); one unused. Lamps in the room of a point are left out: the view
 * shines them itself.
 */
void EXPORT(bake)(const float *pts, uint32_t np, uint32_t s0, uint32_t n, uint32_t seed, float *out) {
  evenCells = 1;
  if (!glowOk) makeGlow();
  for (uint32_t j = 0; j < np; j++, pts += 4, out += 24) {
    Vec p = V(pts[0], pts[1], pts[2]);
    Samp sm; sm.seed = mix32(seed ^ mix32(ihash((int)p.x, (int)p.y, (int)p.z)));
    Aim aim; aimAt(p, V(0, 0, 1), 1.0f, &aim);
    float share = aim.share * 0.5f;
    for (uint32_t i = s0; i < s0 + n; i++) {
      float u, v, w, q; Vec d;
      sm.ridx = rev32(i);
      pair(&sm, 0, &u, &v); pair(&sm, 1, &w, &q);
      if (w < share) {
        float t = w / share * aim.sum; uint32_t k = 0;
        for (; k + 1 < S.nPortal; k++) { if (t < aim.w[k]) break; t -= aim.w[k]; }
        const Portal *o = &S.portal[k];
        float x = (2 * u - 1) * o->hw, y = (2 * v - 1) * o->hh;
        d = norm(V(o->c[0] + o->a[0] * x + o->b[0] * y - p.x, o->c[1] + o->a[1] * x + o->b[1] * y - p.y, o->c[2] + o->a[2] * x + o->b[2] * y - p.z));
      } else {
        float z = 1.0f - 2.0f * u, r = fsqrt(fmax2(0.0f, 1.0f - z * z)), si, co;
        sincos2pi(v, &si, &co);
        d = V(r * co, r * si, z);
      }
      float pdf = (1.0f - share) + (share > 0.0f ? share * portalPdf(&aim, p, d) * (4.0f * PI) : 0.0f);
      int back = 0;
      Vec c = learn(p, d, &sm, 1, &back);
      out[12] += (float)back; out[13] += 1.0f;
      c = scl(c, 1.0f / pdf);
      float m = max3(c);
      if (!(m < 1e6f)) continue;
      if (m > C.clampI) c = scl(c, C.clampI / m);
      const float g[3] = { c.x, c.y, c.z };
      gather(out, g, d);
    }
    // What the strips light.
    for (uint32_t t = 0, tries = nGlow ? (n + 1) / 2 : 0; t < tries; t++) {
      float u, v, dl, k; Vec d, T;
      sm.ridx = rev32(s0 / 2 + t);
      pair(&sm, 59, &u, &v);
      int at = pickGlow(p, 0, 0.0f, 1.0f, u, v, &d, &dl, &k);
      if (at < 0 || !visible(p, d, dl - 1.0f, -1, &T)) continue;
      k *= (float)n / (float)tries / (4.0f * PI);
      const float g[3] = { T.x * glow[at].c[0] * k, T.y * glow[at].c[1] * k, T.z * glow[at].c[2] * k };
      gather(out, g, d);
    }
    // Lamps of other rooms, where they can be seen from here (through a door).
    for (uint32_t i = 0; i < S.nLamp; i++) {
      const Lamp *l = &S.lamp[i];
      if (l->space == pts[3]) continue;
      uint32_t tries = (n + 15) / 16;
      for (uint32_t t = 0; t < tries; t++) {
        float u, v; sm.ridx = rev32(s0 / 16 + t);
        pair(&sm, 60 + i, &u, &v);
        Vec a = V(l->p[0], l->p[1], l->p[2]);
        if (l->type == 2) a = mad(a, V(l->ax[0], l->ax[1], l->ax[2]), 2.0f * u - 1.0f);
        Vec d = sub(a, p), T;
        float d2 = dot(d, d), dl = fsqrt(d2);
        if (dl < 1.0f || (l->type != 2 && l->range > 0.0f && dl > l->range)) break;
        d = scl(d, 1.0f / dl);
        float k = l->type == 2 ? stripLobe(l, d) / fmax2(d2, 1e4f) : lampFall(l, d2, -(d.x * l->ax[0] + d.y * l->ax[1] + d.z * l->ax[2]) * dl);
        k *= (float)n / (float)tries / (4.0f * PI);
        if (k * (l->I[0] + l->I[1] + l->I[2]) < 1e-5f * (float)n) break;
        if (!visible(p, d, dl - 0.5f, l->obj, &T)) continue;
        const float g[3] = { T.x * l->I[0] * k, T.y * l->I[1] * k, T.z * l->I[2] * k };
        gather(out, g, d);
      }
    }
  }
  evenCells = 0;
}

/**
 * How far up it is open: the height at which each point (x, y, z) meets something above it that belongs to the building
 * itself (objects with flag 2; furniture and lamps are passed), or `none` when there is only sky. Two numbers for each
 * point: the first such thing, and the first that is not a lowered part of a ceiling (flag 4: the room goes on behind it).
 */
void EXPORT(above)(const float *pts, uint32_t n, float none, float *out) {
  for (uint32_t j = 0; j < n; j++, pts += 3) {
    Vec o = V(pts[0], pts[1], pts[2]), d = V(1e-5f, 1e-5f, 1.0f);
    out[2 * j] = out[2 * j + 1] = none;
    for (int k = 0; k < 48; k++) {
      RayP r; Hit h; h.t = FAR; h.inst = -1; h.tri = 0;
      prep(&r, o, d); closest(&r, S.root[0], &h, -1);
      if (h.t >= FAR) break;
      o.z += h.t;
      int32_t ob = h.inst >= 0 ? S.inst[h.inst].obj : S.tobj[h.tri];
      if (S.objFlag && (S.objFlag[ob] & 2)) {
        if (out[2 * j] == none) out[2 * j] = o.z;
        if (!(S.objFlag[ob] & 4)) { out[2 * j + 1] = o.z; break; }
      }
      o.z += 0.5f;
    }
  }
}

/** For tests and for focusing: distance to what the ray meets (−1 = nothing), looking through glass when asked. */
float EXPORT(probe)(float ox, float oy, float oz, float dx, float dy, float dz, int32_t through) {
  Vec o = V(ox, oy, oz), d = norm(V(dx, dy, dz)); float t = 0.0f;
  for (int i = 0; i < 32; i++) {
    RayP r; Hit h; h.t = FAR; h.inst = -1; h.tri = 0;
    prep(&r, o, d); closest(&r, S.root[0], &h, -1);
    if (h.t >= FAR) return -1.0f;
    t += h.t;
    if (!through || !(S.mat[S.tmat[h.tri]].flags & (M_GLASS | M_TINT | M_ALPHA))) return t;
    o = mad(o, d, h.t + 0.5f); t += 0.5f;
  }
  return -1.0f;
}
uint32_t EXPORT(stat)(int32_t k) { return k == 0 ? S.nNode : k == 1 ? S.nPack : k == 2 ? S.nTri : heapTop; }
