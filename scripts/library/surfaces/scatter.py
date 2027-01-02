# Makes the ground surfaces of 6.1 (pebbles, gravel, wood chips, lawn, ground cover, flower bed) from nothing: small
# shapes are built by code, laid one on top of the other, and photographed from straight above in Blender (Cycles).
# Everything that crosses an edge also comes in on the other side, so the sheets repeat without a seam.
#   <python with bpy> scatter.py <output folder> <px> [id ...]
# Per id: <id>.png (colour), <id>-h.png (16 bit height, black = lowest), <id>.json (size and height range in mm)
import bpy, sys, math, json, random
import numpy as np

U = 0.01  # Blender units per mm

def reset(T, px):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 48; s.cycles.use_denoising = True; s.cycles.max_bounces = 4
    s.render.resolution_x = s.render.resolution_y = px; s.render.film_transparent = False; s.render.threads_mode = 'AUTO'
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGB'
    s.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = T * U; cam.location = (T * U / 2, T * U / 2, 20); cam.data.clip_end = 60
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 1.0
    return s

def sun(s, power, tilt):
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = power; l.angle = 0.5; o = bpy.data.objects.new('sun', l); o.rotation_euler = (tilt, 0, 0.8); s.collection.objects.link(o)

def material(name, ramp, rough=0.9, speck=0.0, scale=40.0, along=None, trans=0.0):
    """Colours picked at random per object from a ramp; along = darker towards the foot (blades)."""
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree.nodes; k = m.node_tree.links
    b = next(x for x in n if x.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = rough
    if 'Specular IOR Level' in b.inputs: b.inputs['Specular IOR Level'].default_value = 0.2
    info = n.new('ShaderNodeObjectInfo'); r = n.new('ShaderNodeValToRGB'); k.new(info.outputs['Random'], r.inputs[0])
    e = r.color_ramp.elements
    while len(e) > 1: e.remove(e[0])
    e[0].position = 0; e[0].color = (*ramp[0], 1)
    for i, c in enumerate(ramp[1:], 1): q = e.new(i / (len(ramp) - 1)); q.color = (*c, 1)
    out = r.outputs[0]
    if speck:
        t = n.new('ShaderNodeTexCoord'); no = n.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = scale; no.inputs['Detail'].default_value = 5; k.new(t.outputs['Object'], no.inputs['Vector'])
        mr = n.new('ShaderNodeMapRange'); mr.inputs[1].default_value = 0.3; mr.inputs[2].default_value = 0.7; mr.inputs[3].default_value = 1 - speck; mr.inputs[4].default_value = 1 + speck; k.new(no.outputs[0], mr.inputs[0])
        mu = n.new('ShaderNodeVectorMath'); mu.operation = 'SCALE'; k.new(out, mu.inputs[0]); k.new(mr.outputs[0], mu.inputs['Scale']); out = mu.outputs[0]
    if along:
        at = n.new('ShaderNodeVertexColor'); at.layer_name = 'along'
        mr = n.new('ShaderNodeMapRange'); mr.inputs[3].default_value = along[0]; mr.inputs[4].default_value = along[1]
        sp = n.new('ShaderNodeSeparateColor'); k.new(at.outputs[0], sp.inputs[0]); k.new(sp.outputs[0], mr.inputs[0])
        mu = n.new('ShaderNodeVectorMath'); mu.operation = 'SCALE'; k.new(out, mu.inputs[0]); k.new(mr.outputs[0], mu.inputs['Scale']); out = mu.outputs[0]
    k.new(out, b.inputs['Base Color'])
    if trans and 'Transmission Weight' in b.inputs: pass
    return m

def mesh(name, v, f, mat, smooth=True, along=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in v], [], [tuple(q) for q in f]); me.materials.append(mat)
    if along is not None:
        c = me.color_attributes.new('along', 'FLOAT_COLOR', 'POINT')
        for i, a in enumerate(along): c.data[i].color = (a, a, a, 1)
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update(); return me

def icosphere(n):
    import bmesh
    b = bmesh.new(); bmesh.ops.create_icosphere(b, subdivisions=n, radius=1); v = np.array([p.co[:] for p in b.verts]); f = [[q.index for q in p.verts] for p in b.faces]; b.free(); return v, f

def place(s, me, T, x, y, z, rot, scale, reach):
    """An object and its copies across the edges."""
    for ox in (-T, 0, T):
        for oy in (-T, 0, T):
            if -reach < x + ox < T + reach and -reach < y + oy < T + reach:
                o = bpy.data.objects.new('i', me); o.location = ((x + ox) * U, (y + oy) * U, z * U); o.rotation_mode = 'XYZ'; o.rotation_euler = rot; o.scale = tuple(q * U for q in scale); s.collection.objects.link(o)

def plane(s, T, z, col):
    m = material('ground', [col, col]); me = mesh('g', [(-T * U, -T * U, z * U), (2 * T * U, -T * U, z * U), (2 * T * U, 2 * T * U, z * U), (-T * U, 2 * T * U, z * U)], [(0, 1, 2, 3)], m, False); s.collection.objects.link(bpy.data.objects.new('g', me))

def pile(T, n, size, flat, long, rnd, res=384, tries=10):
    """Lays ellipsoids one by one where they rest lowest. Returns x, y, z of the centre, half axes, turn."""
    h = np.zeros((res, res)); k = res / T; out = []
    sizes = sorted((size(rnd) for _ in range(n)), reverse=True)
    for a in sizes:
        b = a * rnd.uniform(*long); c = min(a, b) * rnd.uniform(*flat); t = rnd.uniform(0, math.pi); best = None
        R = max(a, b); q = int(R * k) + 1; j = np.arange(-q, q + 1); X, Y = np.meshgrid(j / k, j / k); u = (X * math.cos(t) + Y * math.sin(t)) / a; v = (-X * math.sin(t) + Y * math.cos(t)) / b; r2 = u * u + v * v; m = r2 < 0.9; dome = c * np.sqrt(np.maximum(0, 1 - r2))
        for _ in range(tries):
            x, y = rnd.uniform(0, T), rnd.uniform(0, T); ix = (int(x * k) + j) % res; iy = (int(y * k) + j) % res; w = h[np.ix_(iy, ix)]
            z = (w + dome * 0.75)[m].max()
            if best is None or z < best[0]: best = (z, x, y, ix, iy)
        z, x, y, ix, iy = best; g = np.ix_(iy, ix); h[g] = np.where(m, np.maximum(h[g], z + dome), h[g]); out.append((x, y, z, a, b, c, t))
    return out

def stones(s, T, n, size, flat, long, ramp, rnd, rough, angular, speck):
    m = material('stone', ramp, rough, speck, 1.6 if angular else 1.2); v0, f = icosphere(4); V = []
    for i in range(14):
        v = v0.copy(); g = np.random.default_rng(i)
        if angular:  # cut by random planes: crushed stone
            for _ in range(16): d = g.normal(size=3); d /= np.linalg.norm(d); o = g.uniform(0.62, 0.92); p = v @ d; v -= np.outer(np.maximum(0, p - o), d)
        for w, amp in ((1.4, 0.10 if angular else 0.13), (3.1, 0.05), (9, 0.012)):
            for ax in range(3): ph = g.uniform(0, 6, 3); v[:, ax] += amp * np.sin(v0[:, (ax + 1) % 3] * w + ph[0]) * np.cos(v0[:, (ax + 2) % 3] * w + ph[1])
        V.append(mesh(f's{i}', v, f, m, not angular))
    for i, (x, y, z, a, b, c, t) in enumerate(pile(T, n, size, flat, long, rnd)):
        place(s, V[i % len(V)], T, x, y, z, (rnd.uniform(-0.2, 0.2), rnd.uniform(-0.2, 0.2), t), (a, b, c), max(a, b) * 1.3)

def pebbles(px):
    T = 500; s = reset(T, px); rnd = random.Random(3); plane(s, T, 0, (0.05, 0.045, 0.04)); sun(s, 0.8, 0.6)
    stones(s, T, 620, lambda r: r.uniform(9, 23), (0.5, 0.75), (0.65, 0.95), [(0.33, 0.31, 0.28), (0.5, 0.47, 0.42), (0.22, 0.2, 0.18), (0.42, 0.34, 0.26), (0.6, 0.57, 0.52), (0.36, 0.35, 0.35)], rnd, 0.55, False, 0.14)
    return s, T

def gravel(px):
    T = 300; s = reset(T, px); rnd = random.Random(5); plane(s, T, 0, (0.08, 0.07, 0.06)); sun(s, 0.8, 0.6)
    stones(s, T, 1500, lambda r: r.uniform(3.5, 8.5), (0.6, 0.85), (0.65, 0.95), [(0.45, 0.42, 0.36), (0.56, 0.53, 0.47), (0.33, 0.31, 0.27), (0.5, 0.43, 0.33), (0.62, 0.6, 0.56), (0.4, 0.38, 0.36)], rnd, 0.95, True, 0.16)
    return s, T

def woodchips(px):
    T = 400; s = reset(T, px); rnd = random.Random(7); g = np.random.default_rng(7); plane(s, T, -2, (0.05, 0.03, 0.02)); sun(s, 0.8, 0.6)
    m = material('chip', [(0.32, 0.17, 0.08), (0.45, 0.27, 0.13), (0.2, 0.1, 0.05), (0.55, 0.36, 0.2), (0.36, 0.2, 0.1)], 0.95, 0.3, 3.0); V = []
    for i in range(16):  # a thin torn piece of wood: a bent, ragged board
        nx, ny = 10, 5; v = []; f = []; wob = g.uniform(-0.18, 0.18, (2, nx)); bend = g.uniform(-0.12, 0.12)
        for zt in (1, -1):
            for ix in range(nx):
                u = -1 + 2 * ix / (nx - 1); w = 0.42 * (1 - 0.35 * abs(u) ** 3)
                for iy in range(ny): q = -1 + 2 * iy / (ny - 1); v.append((u * (1 + 0.08 * math.sin(q * 5 + i)), q * w + (wob[0, ix] if q > 0 else wob[1, ix]) * abs(q), zt * 0.1 + bend * (1 - u * u) * 2 + 0.03 * math.sin(q * 9 + i)))
        N = nx * ny
        for ix in range(nx - 1):
            for iy in range(ny - 1): a = ix * ny + iy; f += [(a, a + ny, a + ny + 1, a + 1), (N + a, N + a + 1, N + a + ny + 1, N + a + ny)]
        for ix in range(nx - 1): a = ix * ny; f.append((a, N + a, N + a + ny, a + ny)); a = ix * ny + ny - 1; f.append((a, a + ny, N + a + ny, N + a))
        V.append(mesh(f'c{i}', v, f, m, False))
    for i, (x, y, z, a, b, c, t) in enumerate(pile(T, 1500, lambda r: r.uniform(8, 24), (0.12, 0.3), (0.3, 0.55), rnd)):
        place(s, V[i % len(V)], T, x, y, z * 0.55, (rnd.uniform(-0.45, 0.45), rnd.uniform(-0.3, 0.3), t), (a, a, a), a * 1.5)
    return s, T

def blade(rnd, L, w, lean, n=5):
    v, al = [], []; tw = rnd.uniform(-0.4, 0.4)
    for i in range(n + 1):
        t = i / n; r = lean * L * t * t; z = L * (t - 0.35 * lean * t * t); q = w * (1 - t ** 2.2) * 0.5 + 0.02; c, si = math.cos(tw * t), math.sin(tw * t)
        v += [(r, -q * c, z - q * si), (r, q * c, z + q * si)]; al += [t, t]
    return v, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)], al

def grass(px):
    T = 500; s = reset(T, px); rnd = random.Random(11); plane(s, T, 0, (0.045, 0.035, 0.02)); sun(s, 1.6, 0.7)
    m = material('blade', [(0.09, 0.17, 0.03), (0.13, 0.24, 0.045), (0.07, 0.14, 0.03), (0.17, 0.28, 0.06), (0.11, 0.2, 0.035), (0.26, 0.27, 0.1)], 0.6, along=(0.35, 1.25)); V = []
    for i in range(24):  # small tufts
        v, f, al = [], [], []
        for _ in range(9):
            b, q, a = blade(rnd, rnd.uniform(24, 46), rnd.uniform(2.0, 3.6), rnd.uniform(0.15, 1.0)); t = rnd.uniform(0, 2 * math.pi); x0, y0 = rnd.gauss(0, 6), rnd.gauss(0, 6); n = len(v)
            v += [(x0 + p[0] * math.cos(t) - p[1] * math.sin(t), y0 + p[0] * math.sin(t) + p[1] * math.cos(t), p[2]) for p in b]; f += [tuple(k + n for k in p) for p in q]; al += a
        V.append(mesh(f'b{i}', v, f, m, True, al))
    for i in range(6500):
        k = rnd.uniform(0.75, 1.15); place(s, V[i % len(V)], T, rnd.uniform(0, T), rnd.uniform(0, T), 0, (rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12), rnd.uniform(0, 6.28)), (k, k, k), 55)
    return s, T

def leaf(rnd, m, name, L, W, fold, n=6):
    v, f, al = [], [], []
    for i in range(n + 1):
        t = i / n; w = W * math.sin(math.pi * min(1, t * 0.94 + 0.03)) ** 0.8 * (1 - 0.35 * t); z = L * 0.25 * math.sin(t * 2.2)
        v += [(L * t, -w, z + w * fold), (L * t, 0, z), (L * t, w, z + w * fold)]; al += [0.9, 1, 0.9]
    for i in range(n): a = 3 * i; f += [(a, a + 3, a + 4, a + 1), (a + 1, a + 4, a + 5, a + 2)]
    return mesh(name, v, f, m, True, al)

def leaves(px, T=400, n=5200, seed=13):
    s = reset(T, px); rnd = random.Random(seed); plane(s, T, 0, (0.03, 0.03, 0.015)); sun(s, 1.4, 0.7)
    m = material('leaf', [(0.08, 0.17, 0.035), (0.14, 0.27, 0.06), (0.06, 0.13, 0.03), (0.2, 0.33, 0.08), (0.1, 0.21, 0.045)], 0.5, along=(0.7, 1.1))
    V = [leaf(rnd, m, f'l{i}', rnd.uniform(14, 24), rnd.uniform(4.5, 8), rnd.uniform(0.2, 0.6)) for i in range(12)]
    for i in range(n):
        z = rnd.uniform(0, 46) * (i / n) ** 0.5; k = rnd.uniform(0.7, 1.2); place(s, V[i % 12], T, rnd.uniform(0, T), rnd.uniform(0, T), z, (rnd.uniform(-0.5, 0.5), rnd.uniform(-0.6, 0.25), rnd.uniform(0, 6.28)), (k, k, k), 32)
    return s, T

def flowers(px):
    """The flowers are red here and the leaves green: the app gives both their real colours."""
    s, T = leaves(px, 500, 7600, 17); rnd = random.Random(19)
    pm = material('petal', [(0.75, 0.02, 0.02), (0.9, 0.06, 0.05), (0.6, 0.015, 0.02)], 0.6, along=(0.55, 1.1)); hm = material('heart', [(0.35, 0.3, 0.02), (0.45, 0.36, 0.03)], 0.9); V = []
    for i in range(8):
        n, v, f, al = 5 + i % 3, [], [], []; R = rnd.uniform(9, 14)
        for p in range(n):
            t = 2 * math.pi * p / n + rnd.uniform(-0.1, 0.1); b = len(v); W = R * math.pi / n * 1.1
            for j in range(5):
                u = j / 4; w = W * math.sin(math.pi * (0.12 + 0.8 * u)) ** 0.7 * (0.35 + 0.65 * u); z = R * 0.35 * u * u + 1
                for q in (-1, 0, 1): x, y = R * (0.08 + u), q * w; v.append((x * math.cos(t) - y * math.sin(t), x * math.sin(t) + y * math.cos(t), z + abs(q) * R * 0.08)); al.append(0.3 + 0.7 * u)
            for j in range(4): a = b + 3 * j; f += [(a, a + 3, a + 4, a + 1), (a + 1, a + 4, a + 5, a + 2)]
        V.append(mesh(f'f{i}', v, f, pm, True, al))
    hv, hf = icosphere(2); H = mesh('h', hv, hf, hm)
    pts = []
    for i in range(4000):
        x, y = rnd.uniform(0, T), rnd.uniform(0, T)
        if all(min(abs(x - a), T - abs(x - a)) ** 2 + min(abs(y - b), T - abs(y - b)) ** 2 > 24 ** 2 for a, b in pts): pts.append((x, y))
        if len(pts) > 170: break
    for i, (x, y) in enumerate(pts):
        z = rnd.uniform(44, 60); k = rnd.uniform(0.8, 1.25); place(s, V[i % 8], T, x, y, z, (rnd.uniform(-0.3, 0.3), rnd.uniform(-0.3, 0.3), rnd.uniform(0, 6)), (k, k, k), 24); place(s, H, T, x, y, z + 2, (0, 0, 0), (2.6 * k, 2.6 * k, 1.8 * k), 24)
    return s, T

ALL = {'pebbles': pebbles, 'gravel': gravel, 'woodchips': woodchips, 'grass': grass, 'leaves': leaves, 'flowers': flowers}

if __name__ == '__main__':
    out, px = sys.argv[1], int(sys.argv[2])
    for id in sys.argv[3:] or list(ALL):
        s, T = ALL[id](px); s.render.filepath = f'{out}/{id}.png'; bpy.ops.render.render(write_still=True)
        # Height: the same view, every point shining as brightly as it is high.
        dg = bpy.context.evaluated_depsgraph_get(); top = max((i.matrix_world @ (__import__('mathutils').Vector(c))).z for i in dg.object_instances if i.object.type == 'MESH' for c in i.object.bound_box) / U
        m = bpy.data.materials.new('h'); m.use_nodes = True; n = m.node_tree.nodes; n.clear(); k = m.node_tree.links
        geo = n.new('ShaderNodeNewGeometry'); sp = n.new('ShaderNodeSeparateXYZ'); mr = n.new('ShaderNodeMapRange'); em = n.new('ShaderNodeEmission'); o = n.new('ShaderNodeOutputMaterial')
        mr.inputs[1].default_value = 0; mr.inputs[2].default_value = top * U; k.new(geo.outputs['Position'], sp.inputs[0]); k.new(sp.outputs[2], mr.inputs[0]); k.new(mr.outputs[0], em.inputs[0]); k.new(em.outputs[0], o.inputs[0])
        bpy.context.view_layer.material_override = m; s.view_settings.view_transform = 'Raw'; s.cycles.samples = 12; s.cycles.use_denoising = False; s.cycles.max_bounces = 0
        s.render.image_settings.color_mode = 'BW'; s.render.image_settings.color_depth = '16'; s.render.filepath = f'{out}/{id}-h.png'; bpy.ops.render.render(write_still=True)
        json.dump({'mm': T, 'height': top}, open(f'{out}/{id}.json', 'w')); print('done', id, T, round(top, 1), flush=True)
