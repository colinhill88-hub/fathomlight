"""
Build the 3D scenery kit for the live 3D backdrop (Colin, Dec 4, 2026: the first two biomes,
the Sunlit shallows and the Kelp forest and caves, in real 3D).

Run from the repository root:
  blender --background --python scripts/build_scenery3d.py

Writes:
  docs/art/scenery3d/shallows_kit.blend   (source)
  src/art/scenery3d/shallows_kit.glb      (game asset: one static mesh per prop,
                                           vertex-coloured with baked AO, quantized)

Every prop stands on its own origin (the middle of its base) with +Z up in Blender (+Y up in
glTF), about one unit tall or long, so the game scales each placement in world units.
src/scene/backdrop3d.ts scatters them over a seabed it builds from the game's own ground
line, and sways the kelp, seagrass and fans by height in its shader.

Palette: sand, stone, olive and gold kelp, coral in ochre, salmon, rust and cream. Cyan,
violet and magenta stay the Choir's.
"""

import math
import os
import random
import sys

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "creatures3d")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

from kit import (  # noqa: E402
    ROOT, TAU, V, bake_ao, clamp, compact_glb, fbm, frame, hexc, lathe, mix, nz, sheet, spline, sphere, sstep, to_lin,
    tube,
)

GLB_DIR = os.path.join(ROOT, "src", "art", "scenery3d")
BLEND_DIR = os.path.join(ROOT, "docs", "art", "scenery3d")


class Prop:
    """A bmesh with sRGB vertex colours (Part's interface, without a model or a rig)."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.col = self.bm.verts.layers.float_color.new("Col")

    def vert(self, co, c):
        v = self.bm.verts.new(co)
        v[self.col] = (c[0], c[1], c[2], 1.0)
        return v

    def face(self, vs):
        try:
            return self.bm.faces.new(vs)
        except ValueError:
            return None


# =============================================================================
# Colours
# =============================================================================
SAND = hexc("#d9c79b")
STONE = hexc("#8a8578")
STONE_DK = hexc("#56544e")
BASALT = hexc("#4c4f52")
ALGAE = hexc("#6f7d3c")
MOSS = hexc("#58702f")
KELP = hexc("#8a7a2c")
KELP_DK = hexc("#5a5220")
KELP_LT = hexc("#c2a94a")
OCHRE = hexc("#d49a3c")
CORAL = hexc("#e0805a")
SALMON = hexc("#e8a07c")
RUST = hexc("#b5502e")
CREAM = hexc("#f1e3c0")
MUSTARD = hexc("#c9a640")
SPONGE = hexc("#e6b83a")
GRASS = hexc("#6e8f3a")
GRASS_LT = hexc("#a8bd5a")
FISH_BACK = hexc("#5f7f86")
FISH_BELLY = hexc("#e9ecdf")
FISH_STRIPE = hexc("#e9c44a")


def stone_col(p, n, base=STONE, dark=STONE_DK, algae=0.55):
    """Stone with banding, darker undersides and algae on what faces up."""
    k = 0.5 + 0.5 * fbm(p, 3.0, 3)
    band = 0.5 + 0.5 * math.sin(p.z * 22.0 + nz(p, 4.0) * 3.0)
    c = mix(dark, base, k * 0.8 + band * 0.2)
    up = sstep(0.35, 0.85, n.z)
    c = mix(c, mix(ALGAE, MOSS, 0.5 + 0.5 * nz(p, 7.0)), up * algae * (0.6 + 0.4 * nz(p, 5.0, (3, 1, 2))))
    c = mix(c, SAND, sstep(0.75, 1.0, n.z) * 0.25)
    return c


# =============================================================================
# Rocks
# =============================================================================
def blob(prop, radius, squash, rough, seed, colfn, subdiv=4, sink=0.25, angular=0.0):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    o = (seed * 3.1, seed * 1.7, seed * 0.9)
    for v in bm.verts:
        d = v.co.normalized()
        r = 1.0 + rough * fbm(d, 1.6, 4, o)
        if angular:
            # Flat faces: snap the radius towards a few planes.
            r += angular * (abs(nz(d, 2.2, o)) - 0.35)
        p = d * r
        v.co = V(p.x * radius[0], p.y * radius[1], p.z * radius[2] * squash)
    # Sit it on the floor, sunk a little.
    lo = min(v.co.z for v in bm.verts)
    hi = max(v.co.z for v in bm.verts)
    for v in bm.verts:
        v.co.z -= lo + (hi - lo) * sink
        if v.co.z < 0:
            v.co.z *= 0.3
    bm.normal_update()
    vm = []
    for v in bm.verts:
        vm.append(prop.vert(v.co, colfn(v.co, v.normal)))
    for f in bm.faces:
        prop.face([vm[v.index] for v in f.verts])
    bm.free()


def rock_round():
    p = Prop("rock_round")
    blob(p, (1.0, 0.85, 1.0), 0.7, 0.28, 1, stone_col)
    return p


def rock_slab():
    p = Prop("rock_slab")
    blob(p, (1.2, 0.8, 0.8), 0.6, 0.2, 2, lambda q, n: stone_col(q, n, hexc("#9a8f7c"), hexc("#5d564b")), angular=0.35)
    return p


def rock_basalt():
    p = Prop("rock_basalt")
    blob(p, (0.9, 0.9, 1.0), 0.85, 0.22, 3, lambda q, n: stone_col(q, n, BASALT, hexc("#2e3134"), 0.4), angular=0.5)
    return p


def rock_spire():
    """A tall pinnacle, leaning a little."""
    p = Prop("rock_spire")
    lean = V(0.12, 0.05, 0)

    def path(t):
        return V(0, 0, t) + lean * t * t

    def r(t):
        return 0.34 * (1 - t * 0.78) * (1 + 0.15 * math.sin(t * 9))

    from kit import Loft
    lo = Loft(path, r, r, nt=28, na=20, disp=lambda t, a, q: 0.07 * fbm(q, 4.0, 3, (5, 1, 2)) * (1 - t * 0.5), cap0=False)
    lo.build(p, lambda t, a, q: stone_col(q, V(math.cos(a), math.sin(a), 0.4 if t > 0.9 else 0.1), hexc("#857d6c"), hexc("#4e4a42")))
    return p


def arch():
    """A natural rock arch, two legs and a span, 2 wide and 1.1 tall."""
    p = Prop("arch")
    pts = []
    for i in range(13):
        a = math.pi * i / 12
        pts.append(V(-math.cos(a) * 0.95, 0, math.sin(a) * 0.95 - 0.05))
    path = spline(pts)

    def r(t):
        return 0.2 + 0.16 * (abs(t - 0.5) * 2) ** 2

    from kit import Loft
    lo = Loft(path, r, lambda t: r(t) * 0.85, nt=40, na=20, up=V(0, 1, 0),
              disp=lambda t, a, q: 0.06 * fbm(q, 3.5, 3, (2, 7, 1)), cap0=False, cap1=False)
    lo.build(p, lambda t, a, q: stone_col(q, V(0, 0, 1) if q.z > 0.95 else V(math.cos(a), 0, math.sin(a)), hexc("#8d8270"), hexc("#4f4940")))
    # Feet: boulders where the legs meet the floor.
    for x in (-0.95, 0.95):
        bm_prop = Prop("tmp")
        blob(bm_prop, (0.42, 0.4, 0.4), 0.8, 0.25, 7 if x < 0 else 8, stone_col)
        M = Matrix.Translation(V(x, 0, -0.05))
        merge(p, bm_prop, M)
        bm_prop.bm.free()
    return p


def merge(dst, src, M):
    src.bm.verts.index_update()
    vm = []
    for v in src.bm.verts:
        c = v[src.col]
        vm.append(dst.vert(M @ v.co, (c[0], c[1], c[2])))
    for f in src.bm.faces:
        dst.face([vm[v.index] for v in f.verts])


# =============================================================================
# Coral, fans, sponges
# =============================================================================
def coral_branch():
    """Staghorn: branches forking up and out, ochre to cream tips."""
    p = Prop("coral_branch")
    rng = random.Random(11)

    def grow(base, d, length, r, depth):
        tip = base + d * length
        mid = base + d * length * 0.5 + V(rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), 0)
        tube(p, [base, mid, tip], lambda t: r * (1 - t * 0.55), segs=8,
             colfn=lambda t, a, q, depth=depth: mix(OCHRE, CREAM, sstep(0.5, 1.0, t) * (0.5 + 0.5 * (depth == 0)) + 0.1 * depth),
             cap0=depth == 3, cap1=True)
        if depth == 0:
            return
        for _ in range(2 if depth < 3 else 3):
            nd = (d + V(rng.uniform(-0.7, 0.7), rng.uniform(-0.7, 0.7), rng.uniform(0.2, 0.7))).normalized()
            grow(tip - d * length * 0.08, nd, length * rng.uniform(0.62, 0.78), r * 0.68, depth - 1)

    for i in range(4):
        a = TAU * i / 4 + 0.4
        d = V(math.cos(a) * 0.55, math.sin(a) * 0.55, 1).normalized()
        grow(V(math.cos(a) * 0.05, math.sin(a) * 0.05, -0.02), d, 0.34, 0.07, 2)
    return p


def coral_brain():
    """A low dome with meandering grooves."""
    p = Prop("coral_brain")

    def colfn(q, k):
        g = abs(math.sin(q.x * 26 + nz(q, 6.0) * 4) * math.sin(q.y * 24 + nz(q, 5.0, (2, 2, 2)) * 4))
        return mix(hexc("#8f7a2a"), MUSTARD, sstep(0.1, 0.6, g))

    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    for v in bm.verts:
        d = v.co.normalized()
        groove = abs(math.sin(d.x * 13 + nz(d, 3.0) * 3) * math.sin(d.y * 12 + nz(d, 2.5, (1, 4, 2)) * 3))
        r = 1.0 - 0.05 * (1 - sstep(0.0, 0.4, groove))
        v.co = V(d.x * r * 0.6, d.y * r * 0.6, max(d.z, -0.1) * r * 0.42)
    bm.normal_update()
    vm = [p.vert(v.co, colfn(v.co, 0)) for v in bm.verts]
    for f in bm.faces:
        p.face([vm[v.index] for v in f.verts])
    bm.free()
    return p


def coral_table():
    """A plate coral on a short stalk."""
    p = Prop("coral_table")
    lathe(p, Matrix(), [(0.0, 0.0), (0.09, 0.0), (0.07, 0.25), (0.08, 0.36), (0.0, 0.38)], 12, color=SALMON)

    def F(u, v):
        a = u * TAU
        r = 0.08 + v * 0.62 * (1 + 0.08 * math.sin(a * 5))
        return V(math.cos(a) * r, math.sin(a) * r, 0.38 + v * 0.08 - v * v * 0.06 + 0.03 * math.sin(a * 7) * v)

    sheet(p, F, 40, 8, lambda u, v: 0.045 * (1 - v * 0.6), lambda u, v, q, s: mix(SALMON, CREAM, v * 0.6) if s > 0 else mix(RUST, SALMON, 0.4),
          closed_u=True, orient=lambda q: V(0, 0, 1))
    return p


def sea_fan():
    """A gorgonian fan: a lattice sheet on a stem, rust red to coral."""
    p = Prop("sea_fan")
    tube(p, [V(0, 0, 0), V(0.01, 0, 0.16)], 0.025, segs=8, color=RUST, cap0=False)

    def F(u, v):
        a = math.pi * (0.12 + 0.76 * u)
        r = 0.05 + v * 0.62
        return V(math.cos(a) * r, 0.04 * math.sin(v * 6 + u * 5), 0.12 + math.sin(a) * r * 1.2)

    def disp(u, v):
        ribs = abs(math.sin(u * math.pi * 14 + v * 3)) ** 8 + abs(math.sin(v * math.pi * 9 + u * 2)) ** 8
        return 0.006 * ribs

    sheet(p, F, 30, 14, lambda u, v: 0.01, lambda u, v, q, s: mix(RUST, CORAL, v * 0.8 + 0.1 * nz(q, 8.0)), disp=disp)
    return p


def sponge_tubes():
    """A cluster of barrel sponges, golden yellow with open tops."""
    p = Prop("sponge_tubes")
    rng = random.Random(5)
    for i in range(5):
        a = rng.uniform(0, TAU)
        d = 0.0 if i == 0 else rng.uniform(0.12, 0.22)
        h = rng.uniform(0.5, 1.0) * (1.0 if i == 0 else 0.7)
        r = rng.uniform(0.07, 0.11)
        M = frame(V(math.cos(a) * d, math.sin(a) * d, 0), V(math.cos(a) * d * 0.6, math.sin(a) * d * 0.6, 1))
        c = mix(SPONGE, OCHRE, rng.uniform(0, 0.6))
        lathe(p, M, [(0, 0), (r * 0.8, 0), (r, h * 0.3), (r * 1.08, h * 0.85), (r * 1.12, h), (r * 0.8, h * 0.98), (r * 0.7, h * 0.6)], 14,
              colfn=lambda q, k, c=c: mix(c, hexc("#6d5320"), 0.6) if k >= 5 else c)
    return p


def seagrass():
    """A tuft of ribbon blades."""
    p = Prop("seagrass")
    rng = random.Random(3)
    for i in range(16):
        a = rng.uniform(0, TAU)
        d = rng.uniform(0, 0.12)
        base = V(math.cos(a) * d, math.sin(a) * d, 0)
        h = rng.uniform(0.6, 1.0)
        lean = V(math.cos(a), math.sin(a), 0) * rng.uniform(0.05, 0.22)
        w = rng.uniform(0.018, 0.03)
        side = V(-math.sin(a), math.cos(a), 0)

        def F(u, v, base=base, h=h, lean=lean, w=w, side=side):
            return base + V(0, 0, v * h) + lean * v * v + side * (u - 0.5) * w * (1 - v * 0.7)

        sheet(p, F, 1, 8, lambda u, v: 0.004, lambda u, v, q, s, k=rng.random(): mix(GRASS, GRASS_LT, v * 0.7 + k * 0.2))
    return p


def kelp(name, seed, fronds, height=1.0, lean=0.12):
    """A giant kelp: a sinuous stipe, gas bladders and blades all the way up."""
    p = Prop(name)
    rng = random.Random(seed)
    pts = [V(0, 0, 0)]
    for i in range(1, 7):
        t = i / 6
        pts.append(V(math.sin(t * 2.4 + seed) * 0.05 + lean * t * t, math.cos(t * 1.9 + seed) * 0.03, t * height))
    stipe = spline(pts)
    tube(p, stipe, lambda t: 0.012 * (1 - t * 0.4), segs=6, nt=24, colfn=lambda t, a, q: mix(KELP_DK, KELP, t), cap0=False)
    # Holdfast.
    for i in range(6):
        a = TAU * i / 6 + rng.uniform(-0.2, 0.2)
        tube(p, [V(0, 0, 0.03), V(math.cos(a) * 0.05, math.sin(a) * 0.05, 0.0), V(math.cos(a) * 0.08, math.sin(a) * 0.08, -0.02)],
             0.008, segs=5, color=KELP_DK)
    for i in range(fronds):
        t = 0.08 + 0.9 * i / fronds + rng.uniform(-0.02, 0.02)
        c = stipe(t)
        a = rng.uniform(0, TAU) if i % 2 else (i * 2.4)
        out = V(math.cos(a), math.sin(a), 0)
        L = rng.uniform(0.16, 0.26) * (1.0 - 0.3 * t)
        sphere(p, c + out * 0.02, 0.012, color=KELP_LT, segs=6, rings=4)
        up = V(0, 0, 1)
        side = out.cross(up).normalized()

        def F(u, v, c=c, out=out, up=up, side=side, L=L):
            w = math.sin(math.pi * clamp(v * 1.1)) * 0.045 * (1 - v * 0.3)
            return c + out * (0.02 + v * L) + up * (v * L * 0.9 - v * v * L * 0.35) + side * (u - 0.5) * w * 2 + up * 0.012 * math.sin(v * 18 + u * 3)

        sheet(p, F, 2, 8, lambda u, v: 0.004, lambda u, v, q, s, t=t: mix(KELP, KELP_LT, v * 0.6 + t * 0.2))
    return p


def fish():
    """A small schooling fish, 1 long along +X: blue-grey back, silver belly, a yellow stripe."""
    p = Prop("fish")
    from kit import Loft

    def rx(t):
        return 0.085 * math.sin(math.pi * clamp(t * 1.05)) ** 0.8

    def ry(t):
        return 0.15 * math.sin(math.pi * clamp(t * 1.02)) ** 0.75 * (1 - 0.45 * t)

    def colfn(t, a, q):
        c = mix(FISH_BELLY, FISH_BACK, sstep(-0.02, 0.05, q.z))
        if abs(q.z - 0.0) < 0.018 and 0.15 < t < 0.85:
            c = mix(c, FISH_STRIPE, 0.8)
        return c

    lo = Loft(lambda t: V(0.45 - t * 0.8, 0, 0), rx, ry, nt=16, na=10)
    lo.build(p, colfn)

    def tail(u, v):
        return V(-0.35 - v * 0.22, 0, (u - 0.5) * (0.05 + v * 0.28))

    sheet(p, tail, 4, 3, lambda u, v: 0.008, lambda u, v, q, s: FISH_BACK)
    return p


PROPS = [rock_round, rock_slab, rock_basalt, rock_spire, arch, coral_branch, coral_brain, coral_table, sea_fan,
         sponge_tubes, seagrass, lambda: kelp("kelp_a", 1, 22), lambda: kelp("kelp_b", 2, 16, lean=-0.1), fish]


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = bpy.data.materials.new("scenery")
    sc = bpy.context.scene
    x = 0.0
    for fn in PROPS:
        prop = fn()
        bm = prop.bm
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
        bm.normal_update()
        # Linear colours, then the AO bake (on itself only).
        for v in bm.verts:
            c = v[prop.col]
            v[prop.col] = (to_lin(c[0]), to_lin(c[1]), to_lin(c[2]), 1.0)
        bake_ao(bm, [bm], 14, 0.25)
        me = bpy.data.meshes.new(prop.name)
        bm.to_mesh(me)
        bm.free()
        for poly in me.polygons:
            poly.use_smooth = True
        if "Col" in me.color_attributes:
            me.color_attributes.active_color = me.color_attributes["Col"]
            try:
                me.color_attributes.render_color_index = me.color_attributes.active_color_index
            except Exception:  # noqa: BLE001
                pass
        me.materials.append(mat)
        ob = bpy.data.objects.new(prop.name, me)
        ob.location = (x, 0, 0)  # spread out in the .blend; the game ignores node transforms
        x += 2.5
        sc.collection.objects.link(ob)
        print(f"  {prop.name}: {len(me.vertices)} verts, {sum(len(f.vertices) - 2 for f in me.polygons)} tris")
    os.makedirs(GLB_DIR, exist_ok=True)
    os.makedirs(BLEND_DIR, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, "shallows_kit.blend"))
    glb = os.path.join(GLB_DIR, "shallows_kit.glb")
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", export_yup=True, export_apply=False,
                              export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                              export_animations=False, export_skins=False)
    before = os.path.getsize(glb)
    compact_glb(glb)
    print(f"SUCCESS {glb} ({before / 1e3:.0f} kB -> {os.path.getsize(glb) / 1e3:.0f} kB)")


build()
