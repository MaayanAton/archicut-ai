# Makes the seamless surface sheets of 6.1 from open photographs: cuts a clean area, evens out the light, closes the
# edges with a least-visible cut and writes WebP. The list says where every sheet comes from.
#   python3 -I photo.py <folder with the sources> <output folder> [id ...]
# Sources: ABO  = Amazon Berkeley Objects (CC BY 4.0): sample photos (images/original) and base colour pictures of models
#          PH   = Poly Haven (CC0), as packed in the npm packages fitout-assets 1.2.0 and aframe-enviropacks 1.0.0
#          ACG  = ambientCG (CC0), as packed in aframe-enviropacks 1.0.0
import json, sys, os
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None

# id: file, crop (shares x0, y0, x1, y1), quarter turns, size in px (w, h), size in mm (w, h), flatten (0..1), quality,
#     edges ('xy' = closed on all sides, 'y' = closed above and below and mirrored sideways by the app, '' = mirrored both
#     ways by the app, '=' = the source repeats already), grey (only light and dark count: the app gives the colour)
S = {
    # ---- wood (ABO): the grain runs along x
    'oak':       ('full/B07HSCRFTN_0c.png', (0.064, 0.24, 0.425, 0.525), 0, (1288, 960), (1050, 520), 0.8, 84, 'y', 0),
    'walnut':    ('full/B075YP4WYT_0c.jpg', (0.04, 0.085, 0.51, 0.925), 1, (1408, 704), (1250, 520), 0.7, 86, 'y', 0),
    'teak':      ('full/B07HSGCNVB_0c.jpg', (0.03, 0.37, 0.64, 0.97), 1, (1152, 1024), (1000, 640), 0.6, 82, 'y', 0),
    'pine':      ('full/B07B7BJK89_0c.jpg', (0.035, 0.53, 0.475, 0.965), 0, (896, 832), (1100, 760), 0.7, 86, 'y', 0),
    'smoked':    ('full/B07TKY3L6X_0c.png', (0.01, 0.775, 0.48, 0.985), 0, (1408, 640), (1300, 600), 0.6, 78, 'y', 0),
    'beech':     ('full/B07VDD47GT_0c.png', (0.01, 0.3, 0.32, 0.545), 0, (1152, 896), (1100, 620), 0.6, 86, 'y', 0),
    # ---- stone (ABO)
    'calacatta': ('st/B07DBB1NJ1_c.png', (0.006, 0.511, 0.472, 0.99), 0, (960, 984), (1500, 1534), 0.35, 90, '', 0),
    'carrara':   ('st/B074KKMQHB_c.jpg', (0.01, 0.56, 0.42, 0.985), 0, (840, 870), (1300, 1350), 0.5, 90, '', 0),
    'statuario': ('st/B07B7J8FV9_c.jpg', (0.51, 0.10, 0.855, 0.475), 0, (704, 768), (1100, 1196), 0.4, 90, '', 0),
    'blackgold': ('st/B07QC85ZKD_c.png', (0.5435, 0.016, 0.815, 0.405), 0, (832, 1188), (948, 1353), 0.3, 82, 'xy', 0),
    'quartzite': ('st/B07QHKPD2Q_c.png', (0.1, 0.06, 0.4, 0.4), 0, (896, 896), (700, 700), 0.8, 80, 'xy', 0),
    # ---- concrete, plaster, clay, earth
    'cement':    ('st/B07K6RH9H9_c.png', (0.379, 0.417, 0.598, 0.6), 0, (1024, 860), (1500, 1260), 0.75, 84, 'xy', 0),
    'smooth':    ('st/B07H8SM6RM_c.png', (0.05, 0.5, 0.6, 0.95), 0, (1024, 840), (2400, 1970), 0.5, 86, 'xy', 0),
    'cast':      ('st/B07HKGY4F2_c.jpg', (0.19, 0.525, 0.66, 0.725), 0, (960, 420), (1200, 525), 0.6, 86, 'xy', 0),
    'render':    ('ph/wall.plaster-white_c.png', (0, 0, 1, 1), 0, (512, 512), (1000, 1000), 0.5, 88, '=', 0),
    'sandstone': ('af/sandstone_cracks_2k_jpg/sandstone_cracks_diff_2k.jpg', (0, 0, 1, 1), 0, (1024, 1024), (1600, 1600), 0.4, 74, '=', 0),
    'soil':      ('af/forrest_ground_03_2k_jpg/forrest_ground_03_diff_2k.jpg', (0, 0, 1, 1), 0, (1024, 1024), (1500, 1500), 0.5, 70, '=', 0),
    'rust':      ('ph/floor.concrete_c.png', (0, 0, 1, 1), 0, (512, 512), (900, 900), 0.4, 86, '=', 0),
    # ---- bark (Poly Haven, as packed in the npm package @dgreenheck/ez-tree 1.1.0); runs upwards
    'bark':      ('bark/bark_willow_02_c.jpg', (0, 0, 1, 1), 0, (768, 768), (900, 900), 0.6, 72, '=', 1),
    'brushed':   ('af/Metal009_2K-JPG/Metal009_2K_Color.jpg', (0, 0, 1, 0.5), 0, (1024, 512), (400, 200), 0.6, 70, 'xy', 1),
    # ---- cloth and leather (ABO)
    'linen':     ('abo/A1HPMkwsUGL.jpg', (0.08, 0.08, 0.92, 0.92), 0, (1024, 1024), (300, 300), 0.85, 70, 'xy', 0),
    'cotton':    ('abo/A1Nq5qgRH0L.jpg', (0.08, 0.08, 0.92, 0.92), 0, (1024, 1024), (300, 300), 0.85, 70, 'xy', 1),
    'basket':    ('abo/A1GnGZd7yaL.jpg', (0.08, 0.08, 0.92, 0.92), 0, (1024, 1024), (320, 320), 0.85, 68, 'xy', 1),
    'twill':     ('abo/A1iPFSCVj6L.jpg', (0.08, 0.08, 0.92, 0.92), 0, (1024, 1024), (240, 240), 0.85, 68, 'xy', 1),
    'velvet':    ('abo/A1OKutjVy2L.jpg', (0.08, 0.08, 0.92, 0.92), 0, (1024, 1024), (420, 420), 0.45, 76, 'xy', 1),
    'boucle':    ('abo/A1dUBjsT_tL.jpg', (0.08, 0.08, 0.92, 0.92), 0, (1024, 1024), (320, 320), 0.85, 66, 'xy', 1),
    'leather':   ('abo/A1BwJ2-kMpL.jpg', (0.08, 0.08, 0.92, 0.92), 0, (1024, 1024), (260, 260), 0.95, 76, 'xy', 1),
    'nappa':     ('abo/911xag0Cr2L.jpg', (0.08, 0.08, 0.92, 0.92), 0, (1024, 1024), (300, 300), 0.95, 82, 'xy', 1),
}

def lin(a): a = a / 255.0; return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
def enc(a): a = np.clip(a, 0, 1); return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055) * 255.0
LUM = np.array([0.2126, 0.7152, 0.0722])

def blur(a, s):
    """Wide soft blur with mirrored edges, on a small copy (only slow changes matter here)."""
    h, w = a.shape; k = max(1, int(s / 6)); p = a[:h // k * k, :w // k * k].reshape(h // k, k, w // k, k).mean((1, 3)); s2 = s / k
    r = max(1, int(3 * s2)); x = np.arange(-r, r + 1); g = np.exp(-x * x / (2 * s2 * s2)); g /= g.sum()
    for ax in (0, 1):
        q = np.pad(p, [(r, r) if i == ax else (0, 0) for i in (0, 1)], mode='symmetric') if min(p.shape) > r else np.pad(p, [(r, r) if i == ax else (0, 0) for i in (0, 1)], mode='reflect' if min(p.shape) > r else 'edge')
        p = np.apply_along_axis(lambda v: np.convolve(v, g, 'valid'), ax, q)
    return np.asarray(Image.fromarray(p.astype(np.float32)).resize((w, h), Image.BICUBIC), dtype=np.float64)

def close_x(im, ov, feather=5):
    """im is ov columns wider than the result. The extra strip replaces the start along the path where both agree best."""
    h, w = im.shape[:2]; W = w - ov; a = im[:, W:], im[:, :ov]
    e = ((a[0] - a[1]) ** 2).sum(2) if im.ndim == 3 else (a[0] - a[1]) ** 2
    # Away from both ends, and softened down the rows.
    c = np.arange(ov); e = e + 1e-4 + 0.02 * e.mean() * (np.abs(c - ov / 2) / (ov / 2)) ** 4 * 50
    D = e.copy(); B = np.zeros((h, ov), np.int8)
    for y in range(1, h):
        p = D[y - 1]; l = np.r_[1e9, p[:-1]]; r = np.r_[p[1:], 1e9]; m = np.stack([l, p, r]); k = m.argmin(0); B[y] = k - 1; D[y] += m[k, c]
    x = int(D[-1].argmin()); path = np.zeros(h)
    for y in range(h - 1, -1, -1): path[y] = x; x = int(np.clip(x + int(B[y, x]), 0, ov - 1))
    t = np.clip((c[None] - path[:, None]) / feather * 0.5 + 0.5, 0, 1); t = t * t * (3 - 2 * t)
    out = im[:, :W].copy(); t = t[..., None] if im.ndim == 3 else t
    out[:, :ov] = a[0] * (1 - t) + a[1] * t
    return out

def sheet(id, src):
    f, c, turn, (W, H), mm, flat, q, edges, grey = S[id]
    im = Image.open(os.path.join(src, f)).convert('RGB'); w, h = im.size
    im = im.crop((round(c[0] * w), round(c[1] * h), round(c[2] * w), round(c[3] * h)))
    if turn: im = im.transpose(Image.ROTATE_90)
    ox, oy = round(W * 0.16) if 'x' in edges else 0, round(H * 0.16) if 'y' in edges else 0
    im = im.resize((W + ox, H + oy), Image.LANCZOS)
    a = lin(np.asarray(im, dtype=np.float64))
    if flat:
        l = a @ LUM; b = blur(l, 0.16 * max(W, H)); a = a * ((b.mean() / np.maximum(b, 1e-3)) ** flat)[..., None]
    # The cut is found on the picture as the eye sees it.
    g = enc(a) / 255
    if ox: g = close_x(g, ox)
    if oy: g = close_x(g.transpose(1, 0, 2), oy).transpose(1, 0, 2)
    a = lin(g * 255)
    return np.repeat((a @ LUM)[..., None], 3, 2) if grey else a

if __name__ == '__main__':
    src, out = sys.argv[1], sys.argv[2]; ids = sys.argv[3:] or list(S); os.makedirs(out, exist_ok=True)
    for id in ids:
        a = sheet(id, src); *_, mm, flat, q, edges, grey = S[id]
        im = Image.fromarray(np.round(enc(a)).astype(np.uint8)); (im.convert('L') if grey else im).save(f'{out}/{id}.png')
        json.dump({'mm': mm, 'height': 0, 'q': q, 'mirror': {'y': 'x', '': 'xy'}.get(edges, '')}, open(f'{out}/{id}.json', 'w')); print(id, im.size, flush=True)
