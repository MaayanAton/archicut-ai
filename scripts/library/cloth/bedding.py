# Bed linen of the library (6.1): a pillow and a duvet, made by letting cloth fall in Blender's cloth simulation (no
# outside material). The result is a grid of points per piece, written by pack.mjs into public/library/cloth/bed.clo.
#
#   <python with bpy> -I scripts/library/cloth/bedding.py <out dir> pillow|duvet|single [cells] [frames]
import math, sys, time
import numpy as np
import bpy

out, what = sys.argv[1], sys.argv[2]
cells = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
frames = int(sys.argv[4]) if len(sys.argv) > 4 else 60
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def layers(nx, ny, place, thick):
    """Two layers of cloth sewn together around the edge; place(u, v, s) gives a point (s = 0 lower, 1 upper layer)."""
    ids, verts, faces = {}, [], []
    for s in (1, 0):
        for j in range(ny + 1):
            for i in range(nx + 1):
                edge = i in (0, nx) or j in (0, ny)
                if s == 0 and edge: ids[(0, i, j)] = ids[(1, i, j)]; continue
                ids[(s, i, j)] = len(verts); verts.append(place(i / nx, j / ny, 0.5 if edge else s))
    for s in (1, 0):
        for j in range(ny):
            for i in range(nx):
                q = [ids[(s, i, j)], ids[(s, i + 1, j)], ids[(s, i + 1, j + 1)], ids[(s, i, j + 1)]]
                faces.append(q if s else q[::-1])
    me = bpy.data.meshes.new('cloth'); me.from_pydata(verts, [], faces); me.update()
    ob = bpy.data.objects.new('cloth', me); scene.collection.objects.link(ob)
    return ob, ids

def cloth(ob, mass, tension, bend, pressure, shrink, gravity=1.0, air=1.0, quality=8, dist=0.004, selfdist=0.004):
    m = ob.modifiers.new('Cloth', 'CLOTH'); s = m.settings; c = m.collision_settings
    s.quality = quality; s.mass = mass; s.air_damping = air
    s.tension_stiffness = s.compression_stiffness = tension; s.shear_stiffness = tension * 0.4; s.bending_stiffness = bend
    s.tension_damping = s.compression_damping = 5; s.shear_damping = 5; s.bending_damping = 0.5
    s.use_pressure = pressure != 0; s.uniform_pressure_force = pressure; s.shrink_min = shrink
    s.effector_weights.gravity = gravity
    c.use_collision = True; c.distance_min = dist; c.collision_quality = 3
    c.use_self_collision = selfdist > 0; c.self_distance_min = selfdist or 0.001; c.self_friction = 5
    m.point_cache.frame_start = 1; m.point_cache.frame_end = frames
    return m

def solid(name, verts, faces):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update(); ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob); return ob

def box(name, lo, hi, r):
    x0, y0, z0 = lo; x1, y1, z1 = hi
    ob = solid(name, [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    b = ob.modifiers.new('Bevel', 'BEVEL'); b.width = r; b.segments = 6
    ob.modifiers.new('Collision', 'COLLISION'); ob.collision.thickness_outer = 0.004; ob.collision.cloth_friction = 12
    return ob

t0 = time.time()
rnd = np.random.default_rng(7)
if what == 'pillow':
    W, D = 0.72, 0.5
    nx, ny = int(56 * cells), int(40 * cells)
    bump = rnd.normal(0, 0.0012, (nx + 1, ny + 1))
    ob, ids = layers(nx, ny, lambda u, v, s: (W * (u - 0.5), D * (v - 0.5), 0.1 + (s - 0.5) * 0.02 + float(bump[int(round(u * nx)), int(round(v * ny))])), 0.02)
    cloth(ob, 0.2, 14, 0.12, 9.0, -0.07, gravity=0.5, air=2, dist=0.003, selfdist=0)
    box('bed', (-1, -1, -0.2), (1, 1, 0.0), 0.02)
else:
    # A duvet over a mattress whose top is z = 0; its middle is x = 0, its foot y = 0; it is folded back at the head.
    single = what == 'single'
    MW, ML = (0.9 if single else 1.6), 2.0
    side, foot, reach, back = 0.27, 0.26, 1.42, 0.3
    W, L = MW + 2 * side, foot + reach + back
    nx, ny = int((62 if single else 92) * cells), int(88 * cells)
    bump = rnd.normal(0, 0.004, (nx + 1, ny + 1))
    R = 0.045
    def place(u, v, s):
        t, x = v * L - foot, W * (u - 0.5)
        z, y, th = 0.075 + float(bump[int(round(u * nx)), int(round(v * ny))]), t, (s - 0.5) * 0.03
        fold = reach
        if t > fold:
            q = t - fold; a = min(q / R, math.pi); y = fold + math.sin(a) * R; z += R - math.cos(a) * R
            if q > math.pi * R: y = fold - (q - math.pi * R)
            return (x, y + math.sin(a) * -th * 0, z - th * math.cos(math.pi - a) * -1 if q > math.pi * R / 2 else z + th)
        return (x, y, z + th)
    ob, ids = layers(nx, ny, place, 0.03)
    cloth(ob, 0.32, 10, 0.35, 1.7, -0.055, air=3, dist=0.005, selfdist=0.006)
    box('mattress', (-MW / 2, 0.0, -0.6), (MW / 2, ML, 0.0), 0.05)

scene.frame_start, scene.frame_end = 1, frames
for f in range(1, frames + 1):
    scene.frame_set(f)
    if f % 10 == 0: print(what, 'frame', f, round(time.time() - t0, 1), 's', flush=True)
dg = bpy.context.evaluated_depsgraph_get()
me = ob.evaluated_get(dg).to_mesh()
P = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3)
N = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('normal', N); N = N.reshape(-1, 3)
grid = np.array([[[ids[(s, i, j)] for i in range(nx + 1)] for j in range(ny + 1)] for s in (1, 0)])
np.savez(f'{out}/{what}.npz', p=P[grid], n=N[grid])
print(what, 'done', round(time.time() - t0, 1), 's', P.min(0), P.max(0))
