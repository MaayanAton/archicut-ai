# Clouds for the app's sky, taken from photographs of whole skies (Poly Haven, CC0).
#
#   python3 -I scripts/library/sky/clouds.py <folder with <id>/environment_4k.hdr> <out folder> [kind…]
#
# Every photo shows clouds in front of a clear sky. The clear sky is a smooth function of the height and of the angle to
# the sun, so it can be found from the places without clouds. What is left are two pictures of the clouds alone: how much
# of the sky each point hides, and how brightly it is lit. The app puts them in front of the sky it computes for the
# chosen hour and lights them with the light of that hour (src/render6/sky.ts).
#
# Output: <kind>.webp, grey, 4096 × 2048: above the opacity, below the light (1 = 160); each half covers all directions
# around and 0…90° up, the horizon at the bottom, turned so that the sun of the photo is in the middle.
import sys, os
import numpy as np
from PIL import Image

W, H = 4096, 1024

# id of the photo; the sun in it (height, direction in degrees); what hides the sky at the horizon: (direction, height)
# points; poles in front of the sky (from, to, height); how the opacity is sharpened; how clouds are told from the sky.
KINDS = {
    'cumulus': dict(id='kloofendal_48d_partly_cloudy', sun=(48.0, 216.0), top=[(0, 2.4)], curve=(0.05, 0.62), glow=14, haze=4),
    'cirrus': dict(id='furry_clouds', sun=(15.3, 224.5), top=[(0, 10), (14, 10.5), (30, 9.5), (55, 10), (61, 14.2), (112, 13.4), (118, 11.5), (147, 9), (153, 3), (170, 2.2), (345, 2.2), (352, 5), (358, 9)], poles=[(157, 162.5, 15), (306.5, 312, 20)], curve=(0.02, 0.95), glow=26, streaks=62, low=22, most=.8, haze=9, fill=.3),
    'flock': dict(id='umhlanga_sunrise', sun=(2.3, 216.0), top=[(0, 5.6), (18, 7.2), (40, 9.6), (108, 9.4), (118, 10.8), (134, 10.8), (141, 7), (155, 3), (168, 1.6), (330, 1.6), (342, 3.4), (355, 5)], curve=(0.10, 0.78), glow=16, streaks=26, low=12, haze=7),
    'broken': dict(id='kloppenheim_03', sun=(58.5, 216.0), top=[(0, 3.4), (262, 3.4), (270, 5.4), (288, 5.4), (296, 3.4)], curve=(0.04, 0.80), glow=22),
}


def read(path):
    """A Radiance picture (run-length coded), linear light."""
    b = open(path, 'rb').read(); i = b.index(b'\n\n') + 2; j = b.index(b'\n', i); t = b[i:j].split()
    assert t[0] == b'-Y' and t[2] == b'+X'
    h, w = int(t[1]), int(t[3]); p = j + 1
    d = np.frombuffer(b, np.uint8); out = np.zeros((h // 2, w, 4), np.uint8)
    for y in range(h // 2):
        assert d[p] == 2 and d[p + 1] == 2
        p += 4
        for c in range(4):
            x = 0; row = out[y, :, c]
            while x < w:
                n = int(d[p]); p += 1
                if n > 128: row[x:x + n - 128] = d[p]; p += 1; x += n - 128
                else: row[x:x + n] = d[p:p + n]; p += n; x += n
    e = np.ldexp(1.0, out[..., 3].astype(int) - 136).astype(np.float32)
    return out[..., :3].astype(np.float32) * e[..., None]


def blur(a, r, wrap=True):
    """Three box blurs of radius r (pixels), around and up."""
    for _ in range(3):
        for ax, w in ((1, wrap), (0, False)):
            n = 2 * r + 1
            q = np.concatenate([np.take(a, range(a.shape[ax] - r - 1, a.shape[ax]), ax), a, np.take(a, range(r), ax)], ax) if w else np.pad(a, [(r + 1, r) if k == ax else (0, 0) for k in range(a.ndim)], mode='edge')
            c = np.cumsum(q, ax, dtype=np.float64)
            a = ((np.take(c, range(n, c.shape[ax]), ax) - np.take(c, range(c.shape[ax] - n), ax)) / n).astype(np.float32)
    return a


def small(a, k): return a.reshape(a.shape[0] // k, k, a.shape[1] // k, k, *a.shape[2:]).mean((1, 3))


def large(a, k):
    """Bilinear enlargement by k, around the whole circle."""
    h, w = a.shape[:2]; y = np.clip((np.arange(h * k) + .5) / k - .5, 0, h - 1); x = (np.arange(w * k) + .5) / k - .5
    y0 = np.minimum(y.astype(int), h - 2); fy = (y - y0).astype(np.float32).reshape(-1, *[1] * (a.ndim - 1)); a = a[y0] * (1 - fy) + a[y0 + 1] * fy
    x0 = np.floor(x).astype(int); fx = (x - x0).astype(np.float32).reshape(1, -1, *[1] * (a.ndim - 2)); return a[:, x0 % w] * (1 - fx) + a[:, (x0 + 1) % w] * fx


def angles(h, w, sun):
    el = (1 - (np.arange(h) + .5) / h) * np.pi / 2; az = (np.arange(w) + .5) / w * 2 * np.pi
    E, A = np.meshgrid(el, az, indexing='ij'); se, sa = np.radians(sun[0]), np.radians(sun[1])
    c = np.sin(E) * np.sin(se) + np.cos(E) * np.cos(se) * np.cos(A - sa)
    return E, A, np.arccos(np.clip(c, -1, 1))


def clear_sky(a, sun):
    """The sky behind the clouds: smooth functions of height and angle to the sun, fitted to the bluest places."""
    h, w = a.shape[:2]; E, A, th = angles(h, w, sun); c = np.cos(th); z = np.sin(E)
    B = np.stack([np.ones_like(z), z, z * z, np.exp(-z * 4), np.exp(-z * 12), np.exp(-z * 40), c, c * c, c * z, np.exp(-th / .08), np.exp(-th / .2), np.exp(-th / .5), np.exp(-th / 1.2), np.exp(-th / .5) * np.exp(-z * 6)], -1).reshape(h * w, -1)
    L = np.log(np.maximum(a.reshape(-1, 3), 1e-4)); q = L[:, 0] - L[:, 2]
    cell = (np.minimum(E / (np.pi / 2) * 9, 8).astype(int) * 24 + (A / (2 * np.pi) * 24).astype(int)).ravel(); wt = np.zeros(len(q))
    for k in np.unique(cell): m = cell == k; wt[m & (q <= np.quantile(q[m], .12))] = 1
    for _ in range(12):
        G = B.T * wt; k = np.linalg.solve(G @ B / wt.sum() + 1e-3 * np.eye(B.shape[1]), G @ L / wt.sum()); F = B @ k; d = q - (F[:, 0] - F[:, 2])
        # What is redder than the clear sky is cloud; what is bluer pulls the sky down.
        wt = np.where(d > 0, np.exp(-(d / .025) ** 2), 1.0) * np.exp(-np.maximum(0, L[:, 1] - F[:, 1] - .15) * 6) + 1e-6
    return np.exp(F).reshape(h, w, 3).astype(np.float32)


def uncover(a, k):
    """Takes away what stands at the horizon: the sky above it is drawn down to the horizon; poles are painted over."""
    for lo, hi, top in k.get('poles', []):
        x0, x1, y0 = int(lo / 360 * W), int(hi / 360 * W), int((1 - top / 90) * H); t = np.linspace(0, 1, x1 - x0)[None, :, None]
        # From the sides, with the grain of the sky a little further up.
        l, r = a[y0:, x0 - 6:x0].mean(1, keepdims=True), a[y0:, x1:x1 + 6].mean(1, keepdims=True); a[y0:, x0:x1] = l * (1 - t) + r * t
    pts = k['top']; az = np.array([p[0] for p in pts] + [pts[0][0] + 360.0]); tp = np.array([p[1] for p in pts] + [pts[0][1]], float)
    x = (np.arange(W) + .5) / W * 360; top = np.interp(np.where(x < az[0], x + 360, x), az, tp); top = blur(np.repeat(top[None].astype(np.float32), 4, 0), 24)[0]
    el = (1 - (np.arange(H) + .5) / H)[:, None] * 90; end = np.maximum(22, top * 2.6)[None]
    src = np.where(el < end, top + el * (1 - top / end), el); y = np.clip((1 - src / 90) * H - .5, 0, H - 1); y0 = np.minimum(y.astype(int), H - 2); f = (y - y0)[..., None].astype(np.float32); c = np.arange(W)[None]
    return a[y0, c] * (1 - f) + a[y0 + 1, c] * f


def lower(a, r):
    """The smooth surface that a picture stands on: the least of every neighbourhood of radius r, then blurred."""
    q = a
    for ax in (0, 1):
        for s in [r // 4, r // 4, r // 2]:
            q = np.minimum.reduce([q, np.roll(q, s, ax) if ax else np.concatenate([q[:1].repeat(s, 0), q[:-s]]), np.roll(q, -s, ax) if ax else np.concatenate([q[s:], q[-1:].repeat(s, 0)])])
    return blur(q, r // 2)


def make(name, src, out):
    k = KINDS[name]; a = uncover(read(os.path.join(src, k['id'], 'environment_4k.hdr')), k); s4 = small(a, 4)
    S = clear_sky(s4, k['sun']); E, A, th = angles(H // 4, W // 4, k['sun']); lum = s4 @ np.float32([.2126, .7152, .0722])
    far = (th > .6) & (E > .1); hi = far & (lum > np.quantile(lum[far], .97)); white = np.median(s4[hi], 0)
    r, b, S4 = a[..., 0], a[..., 2], large(S, 4); t = (r * white[2] - b * white[0]) / np.minimum(S4[..., 0] * white[2] - S4[..., 2] * white[0], -1e-4)
    op = np.clip(1 - t, 0, 1)
    TH = large(th[..., None].astype(np.float32), 4)[..., 0]; Lum = a @ np.float32([.2126, .7152, .0722])
    EL = ((1 - (np.arange(H) + .5) / H) * 90)[:, None].astype(np.float32)
    if 'streaks' in k:
        # Near the sun and near the horizon the sky itself is white: there clouds are what is brighter than its smooth glow.
        ring = np.minimum(np.degrees(th), 119).astype(int); prof = np.array([np.quantile(lum[ring == q], .2) if (ring == q).any() else np.nan for q in range(120)]); ok = ~np.isnan(prof); prof = np.convolve(np.pad(np.interp(np.arange(120), np.arange(120)[ok], prof[ok]), 2, mode='edge'), np.ones(5) / 5, 'valid')
        round_ = np.interp(np.degrees(th), np.arange(120) + .5, prof); base = np.exp(lower(np.log(np.maximum(lum, 1e-4)), 28)); base = np.where(th < .6, np.maximum(base, round_), base)
        base = large(blur(base.astype(np.float32), 3)[..., None], 4)[..., 0]; rel = Lum / base - 1
        near = np.maximum(1 / (1 + np.exp((np.degrees(TH) - k['streaks']) / 6)), 1 / (1 + np.exp((EL - k.get('low', 14)) / 2)))
        ref = np.quantile(rel[(near > .5) & (EL > 4) & (np.degrees(TH) > 14)], .97); op = op * (1 - near) + np.clip(rel / ref, 0, 1) * k.get('most', 1) * near
    lo, up = k['curve']; x = np.clip((op - lo) / (up - lo), 0, 1); op = x * x * (3 - 2 * x) * .6 + x * .4
    # At the horizon everything fades into haze.
    e = np.clip((EL - .3) / k.get('haze', 5), 0, 1); op = op * e * e * (3 - 2 * e)
    # How brightly each point of a cloud is lit: what the photo shows, without the part of the sky that shines through.
    Sl = S4 @ np.float32([.2126, .7152, .0722]); if_near = np.minimum(Sl, Lum * 1.02); li = np.clip((Lum - (1 - op) * if_near) / np.maximum(op, .08), 0, None)
    # Clouds near the sun shine through: this belongs to the sun's place, and the app adds it again where its sun is.
    deg = np.degrees(TH); w = op > .35; ring = np.minimum(deg / 3, 59).astype(int); up_ = np.array([np.quantile(li[w & (ring == q)], .8) if (w & (ring == q)).sum() > 400 else np.nan for q in range(60)])
    ok = ~np.isnan(up_); prof = np.interp(np.arange(60), np.arange(60)[ok], up_[ok]); end = np.median(prof[20:45]) if name != 'flock' else np.median(prof[12:50]); prof = np.convolve(np.pad(prof, 2, mode='edge'), np.ones(5) / 5, 'valid')
    li = li / np.maximum(np.interp(deg / 3 - .5, np.arange(60), prof), end * .6)
    hole = deg < k['glow'] * .55
    if hole.any():
        # The sun itself and the brightest ring around it: filled from its surroundings.
        m = small((~hole).astype(np.float32), 8); o8, l8 = small(op, 8) * m, small(li * op, 8) * m; q, o, l = m, o8, l8
        for rr in (2, 4, 8): qb = blur(q, rr); o = np.where(m > .9, o, blur(o, rr) / np.maximum(qb, 1e-3)); l = np.where(m > .9, l, blur(l, rr) / np.maximum(qb, 1e-3)); q = np.maximum(q, (qb > .02).astype(np.float32))
        o, l = blur(o, 1), blur(l, 1); mask = np.clip((deg - k['glow'] * .45) / (k['glow'] * .25), 0, 1); O = large(o[..., None], 8)[..., 0] * k.get('fill', 1); Lg = large((l / np.maximum(o, .05))[..., None], 8)[..., 0]
        op = op * mask + O * (1 - mask); li = li * mask + Lg * (1 - mask)
    li = np.clip(li, 0, 1.6); body = op > .5; li = li / np.quantile(li[body], .9)
    # Thin places have no light of their own to measure: they take that of the cloud beside them.
    m = (op > .25).astype(np.float32); near = large((blur(small(li * m, 8), 3) / np.maximum(blur(small(m, 8), 3), 1e-3))[..., None], 8)[..., 0]; f = np.clip((op - .08) / .3, 0, 1); li = li * f + near * (1 - f)
    turn = int(round((k['sun'][1] / 360 - .5) * W)); op, li = np.roll(op, -turn, 1), np.roll(li, -turn, 1)
    px = np.concatenate([np.clip(op, 0, 1) * 255, np.clip(li, 0, 255 / 160) * 160]); im = Image.fromarray((px + .5).astype(np.uint8), 'L'); os.makedirs(out, exist_ok=True); p = os.path.join(out, name + '.webp'); im.save(p, quality=72, method=6)
    print(name, os.path.getsize(p) // 1024, 'KB, covers', round(float((op * np.cos((1 - (np.arange(H) + .5) / H) * np.pi / 2)[:, None]).sum() / (W * np.cos((1 - (np.arange(H) + .5) / H) * np.pi / 2).sum())), 2), 'white', white)


if __name__ == '__main__':
    for n in sys.argv[3:] or KINDS: make(n, sys.argv[1], sys.argv[2])
