# Writes the surface sheets of 6.1 for the app: WebP pictures in public/library/surfaces and their numbers in
# src/surface/sheets.json (size in px and mm, average colour, how light and dark they get, height range).
#   python3 -I pack.py <repository> <folder with sheets> ...      (the results of photo.py, made.py and scatter.py)
import json, os, sys, glob, io
import numpy as np
from PIL import Image
LUM = np.array([0.2126, 0.7152, 0.0722])
def lin(a): a = a / 255.0; return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
# Largest side in px, quality (100 = without loss) and largest side of the height picture; the rest use the values of their maker.
OWN = {'granite': (896, 72, 0), 'quartz': (640, 72, 0), 'terrazzo': (1024, 100, 0), 'travertine': (1024, 80, 768), 'dressed': (896, 70, 768), 'cane': (768, 74, 512), 'carpet': (768, 66, 512),
       'sand': (896, 68, 512), 'roller': (512, 60, 512), 'stucco': (768, 62, 768), 'pebbles': (1024, 76, 640), 'gravel': (1024, 72, 640), 'woodchips': (1024, 74, 640), 'grass': (1024, 70, 640), 'leaves': (1024, 74, 640), 'flowers': (1024, 76, 640)}
repo, dirs = sys.argv[1], sys.argv[2:]; out = f'{repo}/public/library/surfaces'; os.makedirs(out, exist_ok=True); R = {}; total = 0
for f in sorted(f for d in dirs for f in glob.glob(d + '/*.json')):
    id = os.path.basename(f)[:-5]; base = f[:-5]; o = json.load(open(f)); im = Image.open(base + '.png'); px, q, hpx = OWN.get(id, (max(im.size), o.get('q', 80), 0))
    im = im.convert('L') if im.mode in ('L', 'I;16', 'I') else im.convert('RGB'); k = px / max(im.size)
    if k < 1: im = im.resize((round(im.width * k / 4) * 4, round(im.height * k / 4) * 4), Image.LANCZOS if q < 100 else Image.NEAREST)
    b = io.BytesIO(); im.convert('RGB').save(b, 'WEBP', method=6, exact=False, **({'lossless': True, 'quality': 100} if q >= 100 else {'quality': q})); open(f'{out}/{id}.webp', 'wb').write(b.getvalue()); total += len(b.getvalue())
    a = lin(np.asarray(Image.open(b).convert('RGB'), dtype=np.float64)); l = a @ LUM; mm = o['mm'] if isinstance(o['mm'], list) else [o['mm']] * 2
    r = {'w': im.width, 'h': im.height, 'mm': mm, 'mean': [round(float(x), 4) for x in a.reshape(-1, 3).mean(0)], 'lo': round(float(np.percentile(l, 2)), 4), 'mid': round(float(np.percentile(l, 50)), 4), 'hi': round(float(np.percentile(l, 98)), 4)}
    if o.get('mirror'): r['mirror'] = o['mirror']
    if hpx:
        h = np.asarray(Image.open(base + '-h.png')).astype(np.float32); h = Image.fromarray(h).resize((hpx, round(hpx * h.shape[0] / h.shape[1])), Image.BOX if hpx < h.shape[1] else Image.BICUBIC); h = np.asarray(h); p, t = np.percentile(h, 0.2), np.percentile(h, 99.8)
        c = io.BytesIO(); Image.fromarray(np.clip((h - p) / (t - p) * 255, 0, 255).round().astype(np.uint8)).convert('RGB').save(c, 'WEBP', method=6, quality=72); open(f'{out}/{id}-h.webp', 'wb').write(c.getvalue()); total += len(c.getvalue()); r['top'] = round(float(o['height'] * (t - p) / 65535), 2)
    R[id] = r; print(id, im.size, len(b.getvalue()) // 1024, 'KB', f"height {len(c.getvalue()) // 1024} KB, {r['top']} mm" if hpx else '', flush=True)
os.makedirs(f'{repo}/src/surface', exist_ok=True)
open(f'{repo}/src/surface/sheets.json', 'w').write('{\n' + ',\n'.join(f'  {json.dumps(k)}: {json.dumps(v)}' for k, v in R.items()) + '\n}\n'); print(len(R), 'sheets', total // 1024, 'KB')
