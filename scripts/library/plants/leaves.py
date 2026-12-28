# Leaves, needles, petals and fronds for the app's plants: small twigs modelled leaf by leaf and photographed straight from
# above, without light (own work; nothing is downloaded). Needs Blender as a Python module (bpy) and numpy.
#
#   python -I scripts/library/plants/leaves.py <scratch folder> <repository>
#
# Output: public/library/plants/leaves.webp (2048 × 2048: colour and outline of 4 × 4 cards) and leaves-n.webp (the same
# cards: slopes of the leaves in red and green). Cards that take the colour of the plant are light and neutral.
import sys, os, math
import numpy as np
import bpy
from PIL import Image

OUT, REPO = sys.argv[-2], sys.argv[-1]
N = 512
rnd = np.random.default_rng(7)
lin = lambda h: tuple(((int(h[i:i + 2], 16) / 255) ** 2.2) for i in (1, 3, 5))


class Card:
    """Triangles with a colour per corner, in a square of −1…1 seen from above (z towards the camera)."""
    def __init__(s): s.v, s.f, s.c = [], [], []

    def grid(s, P, C):
        """A sheet of points P (n × m × 3) with colours C."""
        n, m = P.shape[:2]; o = len(s.v); s.v += P.reshape(-1, 3).tolist(); s.c += np.broadcast_to(C, P.shape).reshape(-1, 3).tolist()
        for i in range(n - 1):
            for j in range(m - 1): a = o + i * m + j; s.f.append((a, a + 1, a + m + 1, a + m))

    def leaf(s, at, yaw, tilt, L, W, shape=(.85, 1.0), color=(.1, .2, .05), vein=1.35, fold=.35, curl=.5, roll=0.0, wave=0.0, tip=1.0):
        """A leaf that starts at a point, turned (yaw) in the picture and lifted (tilt) towards the camera."""
        n, m = 9, 5; t = np.linspace(0, 1, n)[:, None]; u = np.linspace(-1, 1, m)[None]
        w = W * np.sin(np.pi * np.clip(t, 0, 1) ** shape[0]) ** shape[1]; w = np.maximum(w, W * .04 * (1 - t))
        x = L * t * np.ones_like(u); y = w * u; z = fold * np.abs(u) * w - curl * L * .5 * t ** 2 + wave * W * np.sin(t * 9 + u * 1.3)
        p = np.stack([x, y, z], -1)
        cr, sr = math.cos(roll), math.sin(roll); p = p @ np.array([[1, 0, 0], [0, cr, -sr], [0, sr, cr]]).T
        ct, st = math.cos(tilt), math.sin(tilt); p = p @ np.array([[ct, 0, -st], [0, 1, 0], [st, 0, ct]]).T
        cy, sy = math.cos(yaw), math.sin(yaw); p = p @ np.array([[cy, -sy, 0], [sy, cy, 0], [0, 0, 1]]).T
        k = (1 + (vein - 1) * np.exp(-(u / .22) ** 2)) * (.92 + .16 * t) * (1 + (tip - 1) * t ** 3)
        s.grid(p + np.array(at), np.array(color)[None, None] * k[..., None])

    def stem(s, pts, r0, r1, color):
        P = np.array(pts, float); n = len(P); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; S = np.cross(T, [0, 0, 1.0]); S /= np.maximum(np.linalg.norm(S, axis=1), 1e-6)[:, None]; U = np.cross(S, T)
        r = np.linspace(r0, r1, n)[:, None, None]; a = np.linspace(0, 2 * np.pi, 7)[None, :, None]
        s.grid(P[:, None] + r * (np.cos(a) * S[:, None] + np.sin(a) * U[:, None]), color)


def vary(c, h=.10, v=.18):
    k = 1 + rnd.normal(0, v); return tuple(max(.002, x * k * (1 + rnd.normal(0, h * .5))) for x in c)


def curve(a, b, bend=.15, n=9):
    a, b = np.array(a, float), np.array(b, float); d = b - a; q = np.array([-d[1], d[0], 0]) * bend; t = np.linspace(0, 1, n)[:, None]; return a + d * t + q * np.sin(np.pi * t)


def broad(seed, leaf, L, W, shape, twig='#5b4a33', n=9, side=8, **k):
    """A leafy branch from the bottom of the card: side twigs, twigs on them, and leaves along all of them."""
    c = Card(); main = curve((0, -.98, -.1), (.04, .55, .05), .10 * (1 if seed % 2 else -1), 17); c.stem(main, .018, .006, lin(twig)); tw = [main]
    for i in range(side):
        t = .12 + .78 * i / (side - 1); p = main[int(t * 16)]; sd = 1 if i % 2 else -1; a = math.pi / 2 - sd * (1.0 - .35 * t + rnd.uniform(-.12, .15)); q = p + np.array([math.cos(a), math.sin(a), rnd.uniform(-.1, .25)]) * (.92 - .42 * t) * rnd.uniform(.85, 1.05); s = curve(p, q, -sd * rnd.uniform(.05, .2), 13); c.stem(s, .010, .004, lin(twig)); tw.append(s)
        for j in range(2): u = .38 + .3 * j; p2 = s[int(u * 12)]; a2 = a + (1 if j else -1) * rnd.uniform(.5, .8); s2 = curve(p2, p2 + np.array([math.cos(a2), math.sin(a2), rnd.uniform(-.1, .2)]) * rnd.uniform(.26, .38), rnd.uniform(-.2, .2), 9); c.stem(s2, .006, .003, lin(twig)); tw.append(s2)
    for s in tw:
        ln = np.linalg.norm(np.diff(s, axis=0), axis=1).sum(); d = s[-1] - s[0]; base = math.atan2(d[1], d[0]); m = max(4, int(ln * n / .62))
        for j in range(m):
            t = (.18 if s is main else .22) + (.80 if s is main else .77) * j / (m - 1); p = s[min(len(s) - 1, int(t * (len(s) - 1) + .5))]; sd = 1 if j % 2 else -1; last = j == m - 1
            c.leaf(p + rnd.normal(0, .006, 3), base + (0 if last else sd * rnd.uniform(.5, 1.2)), rnd.uniform(-.2, .8), L * rnd.uniform(.72, 1.18), W * rnd.uniform(.85, 1.15), shape, vary(lin(leaf)), roll=rnd.uniform(-.8, .8), curl=rnd.uniform(.1, .7), **k)
    return c


def needles():
    c = Card()
    for a in np.linspace(0, 2 * np.pi, 7, endpoint=False):
        s = curve((0, -.12, 0), (.42 * math.cos(a), -.12 + .42 * math.sin(a) + .1, .15), .1, 7); c.stem(s, .02, .012, lin('#6a5238'))
        for j in range(74):
            p = s[min(6, int(rnd.uniform(.35, 1) * 6.4))]; b = a + rnd.normal(0, .75); c.leaf(p, b, rnd.uniform(-.3, 1.0), rnd.uniform(.38, .56), .0085, (.5, .3), vary(lin('#4f6f35'), .1, .2), vein=1, fold=.2, curl=rnd.uniform(-.1, .35))
    return c


def scales():
    """Sprays of cypress: many short, thick, forked twigs that point up."""
    c = Card()
    def spray(p, a, L, d):
        q = p + np.array([math.cos(a), math.sin(a), rnd.uniform(-.1, .3)]) * L; s = curve(p, q, rnd.uniform(-.15, .15), 8); c.stem(s, .017 * (.8 ** (3 - d)) + .006, .008, vary(lin('#3d5a33'), .08, .16))
        for t in np.linspace(.15, .97, 9 if d else 6): c.leaf(s[int(t * 7)], a + (1 if rnd.random() > .5 else -1) * rnd.uniform(.3, .55), rnd.uniform(0, .5), .055, .014, (.6, .6), vary(lin('#456a39'), .08, .2), vein=1.1)
        if d > 0:
            for i in range(9): t = .12 + .8 * i / 8; spray(s[int(t * 7)], a + (1 if i % 2 else -1) * rnd.uniform(.38, .72), L * rnd.uniform(.4, .56) * (1.15 - .5 * t), d - 1)
    for x, a, L in [(-.5, 1.75, 1.15), (-.22, 1.62, 1.55), (.05, 1.55, 1.75), (.3, 1.45, 1.5), (.55, 1.32, 1.1), (-.72, 1.95, .8), (.74, 1.2, .8)]: spray(np.array([x * .75, -.95, 0]), a, L * .82, 2)
    return c


def fir():
    c = Card(); main = curve((0, -.97, 0), (0, .9, .05), .03, 21); c.stem(main, .016, .006, lin('#5d4a36'))
    tw = [(main, math.pi / 2, 1)]
    for i in range(16): t = .08 + .8 * (i // 2) / 7; sd = 1 if i % 2 else -1; p = main[int(t * 20)]; a = math.pi / 2 - sd * rnd.uniform(.85, 1.0); L = .74 * (1 - t) + .16; s = curve(p, p + np.array([math.cos(a), math.sin(a), -.05]) * L, sd * .08, 13); c.stem(s, .009, .004, lin('#5d4a36')); tw.append((s, a, .8))
    for s, a, k in tw:
        n = int(np.linalg.norm(s[-1] - s[0]) * 62)
        for j in range(n):
            p = s[0] + (s[-1] - s[0]) * (j / n); p = s[int(j / n * (len(s) - 1))] * .5 + p * .5
            for sd in (-1, 1): c.leaf(p, a + sd * rnd.uniform(.75, 1.1), rnd.uniform(-.1, .5), .105 * k * rnd.uniform(.85, 1.1), .009, (.5, .35), vary(lin('#3f5f3a'), .06, .16), vein=1.2, curl=.1)
    return c


def box():
    """Small round leaves, close together: hedges and clipped shrubs."""
    c = Card()
    for i in range(330):
        r = .9 * math.sqrt(rnd.random()); a = rnd.uniform(0, 2 * np.pi); d = rnd.uniform(-.35, .1); young = max(0, d + .1) * 3
        base = np.array(lin('#46662f')) * (1 - young) + np.array(lin('#7b9a48')) * young
        c.leaf((r * math.cos(a), r * math.sin(a), d), rnd.uniform(0, 2 * np.pi), rnd.uniform(-.1, .9), rnd.uniform(.13, .19), rnd.uniform(.045, .06), (.8, .8), vary(tuple(base), .08, .16), roll=rnd.uniform(-.5, .5), curl=rnd.uniform(-.2, .5))
    return c


def blossoms(kind):
    """Neutral petals: they take the colour of the plant."""
    c = Card(); n = 34 if kind == 'petal' else 26
    for i in range(n):
        r = .84 * math.sqrt((i + .5) / n); a = i * 2.399 + rnd.normal(0, .15); p = np.array([r * math.cos(a), r * math.sin(a), rnd.uniform(-.15, .1)]); y = rnd.uniform(0, 2 * np.pi); v = rnd.uniform(.78, 1.0)
        if kind == 'petal':
            # Three papery bracts around a tiny white flower.
            for k in range(3): c.leaf(p, y + k * 2.094, rnd.uniform(.35, .9), rnd.uniform(.15, .19), .075, (.75, .75), (v, v * rnd.uniform(.92, 1), v), vein=.86, fold=.3, curl=-.3, wave=.12)
            c.leaf(p + (0, 0, .1), y, 1.2, .05, .02, (.6, .6), (1, .95, .75))
        else:
            for k in range(5): c.leaf(p, y + k * 1.2566, rnd.uniform(.1, .45), rnd.uniform(.12, .15), .056, (1.15, .7), (v, v, v), vein=.9, fold=.1, curl=.25)
            for k in range(6): c.leaf(p + (0, 0, .02), y + k * 1.05, .8, .026, .011, (.7, .7), lin('#d9a83a'), vein=1)
    return c


def spikes():
    c = Card()
    for i in range(46):
        x = rnd.uniform(-.34, .34); top = rnd.uniform(.35, .95); q = np.array([x * 2.35 + rnd.normal(0, .05), top, rnd.uniform(-.2, .3)]); s = curve((x * .7, -.98, 0), q, rnd.uniform(-.06, .06), 15); c.stem(s, .006, .005, vary(lin('#7f8f6a'), .06, .12))
        for t in np.linspace(.70, 1, 11):
            p = s[min(14, int(t * 14 + .5))] + (s[-1] - s[-2]) * (t - .9) * 4
            for k in range(5): a = k * 1.257 + t * 9; c.leaf(p, math.pi / 2 + math.sin(a) * .95, .35 + .5 * math.cos(a), rnd.uniform(.042, .06), .016, (.9, .7), (lambda v: (v, v, v))(rnd.uniform(.62, 1)), vein=1)
    return c


def blades():
    """Grass from one root: neutral, darker at the bottom."""
    c = Card()
    for i in range(120):
        x = rnd.normal(0, .12); lean = rnd.normal(0, .42); L = rnd.uniform(1.0, 1.85); n = 12; t = np.linspace(0, 1, n); X = x + lean * L * .55 * t ** 1.6; Y = -.99 + L * t * np.sqrt(np.maximum(.1, 1 - (lean * t) ** 2 * .5)); w = rnd.uniform(.008, .014) * (1 - t ** 2.2) + .0012
        z = rnd.uniform(-.3, .3); v = rnd.uniform(.6, 1.0); P = np.stack([np.stack([X - w, Y, z + 0 * t], -1), np.stack([X, Y, z + .006 + 0 * t], -1), np.stack([X + w, Y, z + 0 * t], -1)], 1); C = (v * (.45 + .55 * t ** .7))[:, None, None] * np.array([1, 1, .86 + .1 * rnd.random()]); c.grid(P, C)
    return c


def frond():
    """A leaf of a date palm, two cells long, from left (stalk) to right (tip): drawn in −1…3."""
    c = Card(); s = curve((-.98, 0, 0), (2.60, 0, .0), .012, 40); c.stem(s, .034, .008, lin('#8d8a52'))
    for i in range(104):
        t = (i // 2 + .5) / 52; sd = 1 if i % 2 else -1; p = s[int(t * 39)]; L = (.62 + .36 * math.sin(math.pi * min(1, t * 1.15) ** .8)) * (1 - .55 * max(0, t - .72) / .28); a = sd * (1.12 - .62 * t) + rnd.normal(0, .05)
        if t < .06: continue
        c.leaf(p, a, rnd.uniform(.05, .5), L * rnd.uniform(.92, 1.04) * .95, .026, (.55, .45), vary(lin('#5d7440'), .06, .13), vein=1.25, fold=.8, curl=.25)
    return c


def fan():
    c = Card(); hub = np.array([0, -.42, 0]); c.stem(curve((0, -.99, 0), hub, .02), .022, .016, lin('#7f8a4c'))
    for i in range(42): a = math.pi / 2 + (i - 20.5) / 20.5 * 2.35; c.leaf(hub, a, .1 + .12 * (i % 2), rnd.uniform(1.05, 1.28) * (1 - .22 * abs(i - 20.5) / 20.5), .05, (.75, .7), vary(lin('#5c7f45'), .05, .1), vein=1.2, fold=1.1, curl=.2)
    return c


def strands():
    c = Card()
    for i in range(9):
        x = -.82 + 1.64 * i / 8 + rnd.normal(0, .04); s = curve((x * .8, .99, 0), (x + rnd.normal(0, .06), rnd.uniform(-.98, -.6), 0), rnd.uniform(-.05, .05), 27); c.stem(s, .008, .003, lin('#8d8a55'))
        for j in range(52): t = j / 52; p = s[int(t * 26)]; c.leaf(p, -math.pi / 2 + (1 if j % 2 else -1) * rnd.uniform(.25, .6), rnd.uniform(-.1, .5), rnd.uniform(.17, .24), .015, (.7, .6), vary(lin('#7d9a50'), .06, .15), vein=1.2, curl=rnd.uniform(.1, .5))
    return c


# (column, row, cells wide)
CARDS = {
    'broad': (0, 0, 1, lambda: broad(1, '#547a36', .21, .058, (.80, .85))), 'round': (1, 0, 1, lambda: broad(2, '#4f7a34', .20, .076, (.95, .75))),
    'olive': (2, 0, 1, lambda: broad(3, '#77855a', .20, .023, (.75, .7), '#8a8270', n=16, vein=1.2)), 'citrus': (3, 0, 1, lambda: broad(4, '#3f6e2c', .25, .070, (.78, .8), '#5f6b3a', n=8, vein=1.5)),
    'needle': (0, 1, 1, needles), 'scale': (1, 1, 1, scales), 'fir': (2, 1, 1, fir), 'box': (3, 1, 1, box),
    'petal': (0, 2, 1, lambda: blossoms('petal')), 'flower': (1, 2, 1, lambda: blossoms('flower')), 'spike': (2, 2, 1, spikes), 'grass': (3, 2, 1, blades),
    'palm': (0, 3, 2, frond), 'fan': (2, 3, 1, fan), 'willow': (3, 3, 1, strands),
}


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 48; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0
    sc.render.film_transparent = True; sc.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'; sc.cycles.filter_width = 1.2
    sc.view_settings.view_transform = 'Raw'; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_depth = '16'; sc.render.image_settings.color_mode = 'RGBA'
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; o = bpy.data.objects.new('c', cam); o.location = (0, 0, 10); sc.collection.objects.link(o); sc.camera = o; return sc, cam, o


def material(kind):
    m = bpy.data.materials.new(kind); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); out = t.nodes.new('ShaderNodeOutputMaterial'); em = t.nodes.new('ShaderNodeEmission'); t.links.new(em.outputs[0], out.inputs[0]); g = t.nodes.new('ShaderNodeNewGeometry')
    if kind == 'color':
        a = t.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; ao = t.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .22; ao.samples = 12
        k = t.nodes.new('ShaderNodeMath'); k.operation = 'MULTIPLY_ADD'; k.inputs[1].default_value = .62; k.inputs[2].default_value = .38; t.links.new(ao.outputs['AO'], k.inputs[0])
        # The lower side of a leaf is paler.
        b = t.nodes.new('ShaderNodeMath'); b.operation = 'MULTIPLY_ADD'; b.inputs[1].default_value = .28; t.links.new(g.outputs['Backfacing'], b.inputs[0]); t.links.new(k.outputs[0], b.inputs[2])
        t.links.new(a.outputs['Color'], em.inputs['Color']); t.links.new(b.outputs[0], em.inputs['Strength'])
    else:
        v = t.nodes.new('ShaderNodeVectorMath'); v.operation = 'MULTIPLY_ADD'; v.inputs[1].default_value = (.5, .5, .5); v.inputs[2].default_value = (.5, .5, .5); t.links.new(g.outputs['Normal'], v.inputs[0]); t.links.new(v.outputs[0], em.inputs['Color'])
    return m


def shoot(sc, cam, co, card, wide, name, mats):
    me = bpy.data.meshes.new(name); me.from_pydata(card.v, [], card.f); at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.concatenate([np.clip(np.array(card.c, np.float32), 0, 1), np.ones((len(card.c), 1), np.float32)], 1).ravel())
    me.shade_smooth(); ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); cam.ortho_scale = 2.0 * wide; co.location = (wide - 1, 0, 10); sc.render.resolution_x = N * wide; sc.render.resolution_y = N; out = []
    for k in ('color', 'normal'):
        me.materials.clear(); me.materials.append(mats[k]); p = os.path.join(OUT, f'{name}-{k}.png'); sc.render.filepath = p; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(p); im.colorspace_settings.name = 'Non-Color'; px = np.empty(N * N * wide * 4, np.float32); im.pixels.foreach_get(px); out.append(px.reshape(N, N * wide, 4)[::-1]); bpy.data.images.remove(im)
    bpy.data.objects.remove(ob); bpy.data.meshes.remove(me); return out


def spread(rgb, a):
    """Carries the colours of the leaves into the empty places around them, so that no edge turns dark when it is shrunk."""
    w = np.clip(a, 0, 1)[..., None]; c = rgb * w; out = np.where(w > .5, rgb, 0); have = (w > .5).astype(np.float32); r = 1
    lv = [(c, w)]
    while lv[-1][0].shape[0] > 1: c, w = lv[-1]; f = lambda x: (x[::2, ::2] + x[1::2, ::2] + x[::2, 1::2] + x[1::2, 1::2]) / 4; lv.append((f(c), f(w)))
    acc = lv[-1][0] / np.maximum(lv[-1][1], 1e-6)
    for c, w in lv[-2::-1]: acc = acc.repeat(2, 0).repeat(2, 1); k = np.clip(w * 8, 0, 1); acc = acc * (1 - k) + c / np.maximum(w, 1e-6) * k
    return acc


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); sc, cam, co = setup(); mats = {k: material(k) for k in ('color', 'normal')}; col = np.zeros((N * 4, N * 4, 4), np.float32); nor = np.full((N * 4, N * 4, 3), .5, np.float32); means = {}
    for name, (x, y, wide, make) in CARDS.items():
        a, n = shoot(sc, cam, co, make(), wide, name, mats); al = a[..., 3]; rgb = a[..., :3] / np.maximum(al, 1e-4)[..., None] * (al > .002)[..., None]; nn = n[..., :3] / np.maximum(n[..., 3], 1e-4)[..., None]
        S = (slice(y * N, (y + 1) * N), slice(x * N, (x + wide) * N)); rgb = np.concatenate([spread(rgb[:, i * N:(i + 1) * N], al[:, i * N:(i + 1) * N]) for i in range(wide)], 1); means[name] = [round(float(v), 4) for v in (rgb * al[..., None]).sum((0, 1)) / al.sum()]
        nn = np.concatenate([spread(nn[:, i * N:(i + 1) * N], al[:, i * N:(i + 1) * N]) for i in range(wide)], 1); col[S][..., :3] = rgb; col[S][..., 3] = al; nor[S] = nn; print(name, 'covers', round(float((al > .5).mean()), 2), 'mean', means[name], flush=True)
    srgb = lambda v: np.where(v <= .0031308, v * 12.92, 1.055 * np.maximum(v, 1e-8) ** (1 / 2.4) - .055)
    img = np.concatenate([srgb(np.clip(col[..., :3], 0, 1)), col[..., 3:]], -1); out = os.path.join(REPO, 'public/library/plants'); os.makedirs(out, exist_ok=True)
    Image.fromarray((img * 255 + .5).astype(np.uint8), 'RGBA').save(os.path.join(out, 'leaves.webp'), quality=80, alpha_quality=80, method=6, exact=True)
    Image.fromarray((np.clip(nor, 0, 1) * 255 + .5).astype(np.uint8), 'RGB').save(os.path.join(out, 'leaves-n.webp'), quality=78, method=6)
    print('means', means); print([(f, os.path.getsize(os.path.join(out, f)) // 1024) for f in os.listdir(out)])
