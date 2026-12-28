# Packs the simulated bed linen (bedding.py) into public/library/cloth/bed.clo: a JSON list of sheets (grids of points),
# then their points as 16-bit numbers in quarter millimetres, delta coded along the rows and compressed (deflate).
#
#   python3 -I scripts/library/cloth/pack.py <dir with *.npz> <repository>
import json, struct, sys, zlib
import numpy as np

src, repo = sys.argv[1], sys.argv[2]

def blur(a, axis, s):
    r = int(3 * s + 1); k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2); k /= k.sum()
    a = np.moveaxis(a, axis, 0); b = np.concatenate([2 * a[:1] - a[r:0:-1], a, 2 * a[-1:] - a[-2:-r - 2:-1]])
    return np.moveaxis(sum(b[i:i + len(a)] * w for i, w in enumerate(k)), 0, axis)

def smooth(p, s):
    out = np.stack([blur(blur(q, 0, s), 1, s) for q in p])
    # The seam: smoothed along itself, the same for both layers.
    for sl, ax in (((slice(None), 0), 0), ((slice(None), -1), 0), ((0, slice(None)), 0), ((-1, slice(None)), 0)):
        line = blur(p[0][sl], ax, s)
        for q in out: q[sl] = line
    return out

def folds(p, fold, gain):
    # The folds of the cloth a little deeper than they fell; not where it is turned over itself.
    big = np.stack([blur(blur(q, 0, 4.5), 1, 4.5) for q in p]); ny, nx = p.shape[1] - 1, p.shape[2] - 1
    j = np.arange(ny + 1)[:, None, None]; i = np.arange(nx + 1)[None, :, None]
    w = np.clip((fold - 3 - j) / 5, 0, 1) * np.clip(np.minimum(i, nx - i) / 5, 0, 1) * np.clip(j / 5, 0, 1)
    return p + (p - big) * w[None] * gain

sheets, data = [], b''
def sheet(name, g, du, dv, j0, back=False):
    global data
    q = np.round(g * 4000).astype(np.int32); assert np.abs(q).max() < 32000
    d = q.copy(); d[:, 1:] -= q[:, :-1]; d[1:, 0] -= q[:-1, 0]
    raw = np.moveaxis(d, 2, 0).astype('<i2').tobytes()
    sheets.append({'id': name, 'n': [g.shape[1], g.shape[0]], 'step': [round(du * 1000, 2), round(dv * 1000, 2)], 'from': int(j0), **({'back': True} if back else {}), 'at': len(data), 'size': len(raw)})
    data += raw

p = np.load(f'{src}/pillow.npz')['p'].astype(np.float64); p = smooth(p, 0.7)
ny, nx = p.shape[1] - 1, p.shape[2] - 1; p = folds(p, 999, 1.2)
p[..., 2] -= p[..., 2].min()
sheet('pillow', p[0], 0.72 / nx, 0.5 / ny, 0); sheet('pillow', p[1], 0.72 / nx, 0.5 / ny, 0, True)
for name, mw in (('duvet', 1.6), ('single', 0.9)):
    p = np.load(f'{src}/{name}.npz')['p'].astype(np.float64); p = smooth(p, 0.62)
    ny, nx = p.shape[1] - 1, p.shape[2] - 1; L, W = 0.26 + 1.42 + 0.3, mw + 0.54; fold = int(round((1.68 / L) * ny))
    p = folds(p, fold, 1.7)
    sheet(name, p[0][: fold + 5], W / nx, L / ny, 0); sheet(name, p[1][fold - 3:], W / nx, L / ny, fold - 3, True)
    print(name, p.shape, 'fold row', fold, 'x', p[..., 0].min(), p[..., 0].max(), 'y', p[..., 1].min(), p[..., 1].max(), 'z', p[..., 2].min(), p[..., 2].max())
head = json.dumps({'unit': 0.25, 'sheets': sheets}, separators=(',', ':')).encode()
body = zlib.compress(struct.pack('<I', len(head)) + head + b' ' * (-(4 + len(head)) % 2) + data, 9)[2:-4]
import os
os.makedirs(f'{repo}/public/library/cloth', exist_ok=True)
open(f'{repo}/public/library/cloth/bed.clo', 'wb').write(body)
print('sheets', [(s['id'], s['n'], s['from']) for s in sheets], 'raw', len(data), 'file', len(body))
