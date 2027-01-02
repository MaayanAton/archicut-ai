# Surfaces of 6.1 computed from nothing (no photographs): granite, terrazzo, travertine, dressed stone, woven cane,
# carpet, sand, rolled paint and outdoor render. All repeat without a seam. Colour is grey or neutral: the app gives the real colour.
#   python3 -I made.py <output folder> [id ...]      →  <id>.png and, where there is relief, <id>-h.png and <id>.json
import sys, json, os
import numpy as np
from PIL import Image

def noise(n, cells, seed, m=None):
    """Smooth periodic noise 0..1 on an n × (m or n) picture; cells = waves down and across."""
    m = m or n; cy, cx = cells if isinstance(cells, tuple) else (cells, cells); g = np.random.default_rng(seed).random((cy, cx))
    y, x = np.arange(n) / n * cy, np.arange(m) / m * cx; iy, ix = y.astype(int), x.astype(int); fy, fx = y - iy, x - ix
    s = lambda t: t * t * t * (t * (t * 6 - 15) + 10)
    a = g[np.ix_(iy % cy, ix % cx)]; b = g[np.ix_(iy % cy, (ix + 1) % cx)]; c = g[np.ix_((iy + 1) % cy, ix % cx)]; d = g[np.ix_((iy + 1) % cy, (ix + 1) % cx)]
    u, v = s(fx)[None], s(fy)[:, None]; return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v
def fbm(n, cells, oct, seed, m=None, gain=0.5):
    cy, cx = cells if isinstance(cells, tuple) else (cells, cells); s = k = 0; a = 1
    for o in range(oct): s = s + a * noise(n, (cy << o, cx << o), seed + 31 * o, m); k += a; a *= gain
    return s / k
def at(a, y, x):
    """Bilinear reading of a periodic picture at pixel places."""
    n, m = a.shape; y0, x0 = np.floor(y).astype(int), np.floor(x).astype(int); fy, fx = y - y0, x - x0
    p = lambda j, i: a[j % n, i % m]
    return (p(y0, x0) * (1 - fx) + p(y0, x0 + 1) * fx) * (1 - fy) + (p(y0 + 1, x0) * (1 - fx) + p(y0 + 1, x0 + 1) * fx) * fy
def voronoi(n, cells, seed, jitter=0.9, warp=None):
    """Periodic cells: distance to the nearest and to the second point (in cells), and a random number per cell."""
    r = np.random.default_rng(seed); P = r.random((cells, cells, 2)) * jitter + (1 - jitter) / 2; I = r.random((cells, cells))
    y, x = np.meshgrid(np.arange(n) / n * cells, np.arange(n) / n * cells, indexing='ij')
    if warp is not None: y, x = y + warp[0], x + warp[1]
    iy, ix = np.floor(y).astype(int), np.floor(x).astype(int); d1 = np.full((n, n), 9.0); d2 = d1.copy(); id = np.zeros((n, n))
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            j, i = iy + oy, ix + ox; p = P[j % cells, i % cells]; d = np.hypot(j + p[..., 0] - y, i + p[..., 1] - x); q = I[j % cells, i % cells]
            m = d < d1; d2 = np.where(m, d1, np.minimum(d2, d)); id = np.where(m, q, id); d1 = np.minimum(d1, d)
    return d1, d2, id
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def save(out, id, img, mm, h=None, top=0.0):
    img = np.clip(img, 0, 1); Image.fromarray(np.round(img * 255).astype(np.uint8)).save(f'{out}/{id}.png')
    if h is not None: h = (h - h.min()) / (h.max() - h.min()); Image.fromarray(np.round(h * 65535).astype(np.uint16)).save(f'{out}/{id}-h.png')
    json.dump({'mm': mm, 'height': top}, open(f'{out}/{id}.json', 'w')); print(id, img.shape, flush=True)
def lit(h, px_mm, k=1.0, ao=6):
    """Shade of a relief in soft light from above: slopes and hollows are darker. h in mm."""
    gy, gx = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 * px_mm, (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 * px_mm; s = 1 / np.sqrt(1 + (gx * gx + gy * gy) * k)
    b = h.copy()
    for r in (1, 2, 4, 8)[:max(1, int(np.log2(ao)) + 1)]: b = (b + np.roll(b, r, 0) + np.roll(b, -r, 0) + np.roll(b, r, 1) + np.roll(b, -r, 1)) / 5
    return s * np.clip(1 + (h - b) / (np.std(h) * 4 + 1e-6), 0.35, 1.25)

def granite(out):
    """0 = dark crystals (second colour), 0.5 = the stone's colour, 1 = light crystals."""
    n = 1024; w = [fbm(n, 24, 3, 1) * 1.6, fbm(n, 24, 3, 2) * 1.6]
    a = voronoi(n, 56, 3, 0.95, w); b = voronoi(n, 96, 4, 0.95, w); c = voronoi(n, 150, 5, 0.95)
    v = 0.5 + (b[2] - 0.5) * 0.16
    v = np.where(a[2] > 0.62, 0.62 + (a[2] - 0.62) * 0.9, v)
    v = np.where(b[2] > 0.78, 0.06 + (b[2] - 0.78) * 0.9, v)
    v = np.where((c[2] > 0.86) & (a[2] < 0.62), 0.02 + (c[2] - 0.86), v)
    v = np.where((c[2] < 0.05), 0.95, v)
    e = step(0.0, 0.09, a[1] - a[0]); v = v * (0.9 + 0.1 * e) + (fbm(n, 6, 3, 9) - 0.5) * 0.10 + (np.random.default_rng(8).random((n, n)) - 0.5) * 0.05
    save(out, 'granite', v, [420, 420])

def quartz(out):
    n = 768; c = voronoi(n, 150, 15, 0.95); d = voronoi(n, 70, 16, 0.95); r = np.random.default_rng(17).random((n, n))
    v = 0.5 + (c[2] - 0.5) * 0.13 + (r - 0.5) * 0.04; v = np.where((d[2] > 0.93) & (d[0] < 0.33), 0.16, v); v = np.where((d[2] < 0.05) & (d[0] < 0.36), 0.9, v)
    save(out, 'quartz', v + (fbm(n, 3, 3, 19) - 0.5) * 0.05, [300, 300])

def terrazzo(out):
    """Red = chip or cement, green = which of the chip colours and how light, blue = unused."""
    n = 1024; R = np.zeros((n, n)); G = np.zeros((n, n)); free = np.ones((n, n), bool); r = np.random.default_rng(21)
    for cells, share, inner in ((13, 0.42, 0.055), (24, 0.4, 0.07), (46, 0.42, 0.1), (84, 0.38, 0.14)):
        d1, d2, id = voronoi(n, cells, 30 + cells, 0.8, [fbm(n, cells, 2, cells) * 0.7, fbm(n, cells, 2, cells + 1) * 0.7]); e = d2 - d1; w = 1.6 * cells / n
        q = (id * 977.13) % 1; on = id < share; m = np.where(on, step(inner, inner + w, e), 0)
        # A chip stays only where nothing larger lies.
        m = np.where(R > 0.02, 0, m); big = m > 0.5; G = np.where(big | ((m > 0) & (R < 0.02)), q, G); R = np.maximum(R, m)
    save(out, 'terrazzo', np.stack([R, G, R * 0], 2), [600, 600])

def travertine(out):
    n = 1024; y, x = np.meshgrid(np.arange(n), np.arange(n), indexing='ij'); w = (fbm(n, (3, 2), 5, 41) - 0.5) * 150 + (fbm(n, (10, 5), 3, 42) - 0.5) * 26
    line = lambda c, s, o=3: at(fbm(n, (c, 1), o, s), y + w, x)
    v = 0.62 + (line(7, 43) - 0.5) * 0.52 + (line(28, 44) - 0.5) * 0.3 + (line(90, 45, 2) - 0.5) * 0.13 + (fbm(n, (60, 16), 3, 46) - 0.5) * 0.09
    # Holes follow the layers and gather in some of them.
    p = at(fbm(n, (110, 34), 2, 47), y + w * 0.9, x); band = step(0.5, 0.78, line(9, 48)); p2 = at(fbm(n, (46, 12), 2, 49), y + w * 0.9, x)
    hole = np.maximum(step(0.72, 0.8, p) * band, step(0.74, 0.8, p2) * band * step(0.45, 0.6, p)); v = v * (1 - 0.5 * hole)
    c = np.stack([v, v * (0.93 + 0.07 * np.clip(v, 0, 1)), v * (0.8 + 0.2 * np.clip(v, 0, 1))], 2)
    save(out, 'travertine', c, [900, 900], -hole * 1.6 + (v - 0.6) * 0.15, 1.8)

def dressed(out):
    """Limestone dressed with a toothed hammer: close rows of shallow dents, a little uneven."""
    n = 1024; w = [(fbm(n, 60, 3, 51) - 0.5) * 1.5, (fbm(n, 60, 3, 52) - 0.5) * 1.5]; h = (fbm(n, 5, 4, 55) - 0.5) * 2.6 + (fbm(n, 70, 4, 56) - 0.5) * 1.3
    for cells, size, deep, share, seed in ((36, 0.36, 1.5, 0.75, 53), (58, 0.38, 1.0, 0.7, 54), (92, 0.42, 0.6, 0.7, 58)):
        a = voronoi(n, cells, seed, 1.0, w); r = size * (0.55 + 0.7 * ((a[2] * 71.7) % 1)); h = h - deep * (0.45 + 0.8 * ((a[2] * 13.3) % 1)) * np.clip(1 - (a[0] / r) ** 2, 0, 1) * (a[2] < share)
    s = lit(h, n / 300, 0.5); v = 0.7 * s * (1 + (fbm(n, 4, 5, 57) - 0.5) * 0.3)
    c = np.stack([v, v * (0.97 + 0.03 * s), v * (0.9 + 0.1 * s)], 2); save(out, 'dressed', c, [300, 300], h, float(h.max() - h.min()))

def cane(out):
    """Woven split cane: strands over and under, 5 mm wide."""
    n = 1024; k = 32; y, x = np.meshgrid(np.arange(n) / n * k, np.arange(n) / n * k, indexing='ij'); wob = (fbm(n, 16, 2, 61) - 0.5) * 0.16; y, x = y + wob, x + (fbm(n, 16, 2, 62) - 0.5) * 0.16
    iy, ix = np.floor(y).astype(int), np.floor(x).astype(int); fy, fx = y - iy - 0.5, x - ix - 0.5; r = np.random.default_rng(63); A, B = r.random((k, 1)), r.random((1, k)); up = (ix + iy) % 2 == 0
    prof = lambda t: np.sqrt(np.clip(1 - (t / 0.47) ** 2, 0, 1)); hh = prof(fy) * (0.55 + 0.45 * np.cos(fx * np.pi)) + np.where(up, 0.75, 0) * (np.abs(fy) < 0.47); hv = prof(fx) * (0.55 + 0.45 * np.cos(fy * np.pi)) + np.where(up, 0, 0.75) * (np.abs(fx) < 0.47)
    top = hh >= hv; h = np.maximum(hh, hv) * 1.7; tone = np.where(top, A[iy % k, 0], B[0, ix % k]); fib = np.where(top, fbm(n, (220, 12), 2, 64), fbm(n, (12, 220), 2, 65))
    v = 0.62 * lit(h, n / 160, 0.35, 8) * (0.86 + 0.28 * tone) * (0.86 + 0.28 * fib); save(out, 'cane', np.stack([v, v * (0.9 + 0.1 * v), v * (0.72 + 0.28 * v)], 2), [160, 160], h, float(h.max()))

def carpet(out):
    n = 1024; w = [(fbm(n, 30, 2, 71) - 0.5) * 1.3, (fbm(n, 30, 2, 72) - 0.5) * 1.3]; a = voronoi(n, 74, 73, 0.9, w); f = fbm(n, 190, 2, 74)
    h = 3.2 * np.sqrt(np.clip(1 - (a[0] / 0.75) ** 2, 0, 1)) * (0.7 + 0.5 * a[2]) + (f - 0.5) * 1.5 + (fbm(n, 5, 3, 75) - 0.5) * 1.8
    v = 0.6 * lit(h, n / 260, 0.10, 8) * (0.88 + 0.24 * a[2]) * (0.8 + 0.4 * f) * (1 + (fbm(n, 4, 3, 76) - 0.5) * 0.16); save(out, 'carpet', v, [260, 260], h, float(h.max() - h.min()))

def sand(out):
    n = 1024; y, x = np.meshgrid(np.arange(n), np.arange(n), indexing='ij'); w = (fbm(n, 3, 4, 81) - 0.5) * 210; r = np.random.default_rng(82).random((n, n))
    t = (y + w + x * 0) / n * 13; f = t - np.floor(t); rip = np.where(f < 0.7, f / 0.7, (1 - f) / 0.3); rip = rip * rip * (3 - 2 * rip) * step(0.25, 0.7, fbm(n, 3, 3, 83)); g = fbm(n, 256, 2, 84)
    h = rip * 5 + (fbm(n, 5, 4, 85) - 0.5) * 9 + (g - 0.5) * 0.9; v = 0.66 * (0.93 + 0.09 * rip) * (0.84 + 0.32 * g) * (0.95 + 0.1 * r) * (1 + (fbm(n, 4, 4, 86) - 0.5) * 0.14)
    dots = voronoi(n, 60, 87, 1.0); v = np.where((dots[2] > 0.93) & (dots[0] < 0.1), v * 0.62, v); save(out, 'sand', np.stack([v, v * 0.985, v * 0.96], 2), [900, 900], h, float(h.max() - h.min()))

def roller(out):
    """Wall paint put on with a roller: a soft orange-peel relief."""
    n = 512; h = (fbm(n, 60, 3, 91, gain=0.55) - 0.5) * 0.34 + (fbm(n, 9, 3, 92) - 0.5) * 0.3; h = np.sign(h) * np.abs(h) ** 0.9
    v = 0.8 * (1 + (fbm(n, 4, 4, 93) - 0.5) * 0.05); save(out, 'roller', v, [420, 420], h, float(h.max() - h.min()))

def stucco(out):
    """Textured outdoor render: grains of about 2 mm close together under a thin coat, some pulled along by the trowel. Even
    over large areas, so that no repeat shows on a wall."""
    n = 768; mm = 400; w = [(fbm(n, 60, 3, 101) - 0.5) * 1.5, (fbm(n, 60, 3, 102) - 0.5) * 1.5]; a = voronoi(n, 150, 103, 0.95, w); b = voronoi(n, 96, 104, 1.0, w)
    grain = np.sqrt(np.clip(1 - (a[0] / 0.72) ** 2, 0, 1)) * (0.45 + 0.8 * a[2]); big = np.where(b[2] > 0.72, np.sqrt(np.clip(1 - (b[0] / 0.42) ** 2, 0, 1)), 0) * 0.55
    pull = fbm(n, (96, 24), 2, 105); drag = np.where(fbm(n, 14, 2, 106) > 0.6, pull, 0.5)
    h = np.maximum(grain, big) * 1.1 + (drag - 0.5) * 0.7 + (fbm(n, 200, 2, 107) - 0.5) * 0.35
    low = h.copy()
    for r in (4, 8, 16, 32): low = (low + np.roll(low, r, 0) + np.roll(low, -r, 0) + np.roll(low, r, 1) + np.roll(low, -r, 1)) / 5
    h = h - low; v = 0.72 * lit(h, n / mm, 0.25, 4) * (0.94 + 0.12 * a[2]); v = v / v.mean() * 0.68; save(out, 'stucco', v, [mm, mm], h, float(h.max() - h.min()))

ALL = {f.__name__: f for f in (granite, quartz, terrazzo, travertine, dressed, cane, carpet, sand, roller, stucco)}
if __name__ == '__main__':
    os.makedirs(sys.argv[1], exist_ok=True)
    for id in sys.argv[2:] or ALL: ALL[id](sys.argv[1])
