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
    ROOT, TAU, V, bake_ao, clamp, compact_glb, fbm, frame, hexc, lathe, mix, moss, nz, rbox, rust, sheet, spline, sphere,
    sstep, to_lin, torus, tube,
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

    def merge(self, src, M=None, color=None, colfn=None):
        """Copy another bmesh in (for kit.rbox)."""
        src.verts.index_update()
        vm = []
        for v in src.verts:
            p = M @ v.co if M is not None else v.co.copy()
            c = colfn(p) if colfn is not None else (color if color is not None else (0.8, 0.8, 0.8))
            vm.append(self.vert(p, c))
        for f in src.faces:
            self.face([vm[v.index] for v in f.verts])
        return vm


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


# =============================================================================
# More detail (Colin, Dec 4, 2026: "more detail like coral in the shallows, different shapes like
# arches"): taller arches, a rock window, sea stacks, coral heads crusted with coral, pillar and
# plate coral, anemones, soft coral and urchins. Same palette: no cyan, violet or magenta.
# =============================================================================
def stone_n(a, q, top=0.95):
    return V(0, 0, 1) if q.z > top else V(math.cos(a), 0, math.sin(a))


def arch_tall():
    """A tall, narrow sea gate: two thick legs and a high span, 1.2 wide and 1.6 tall."""
    p = Prop("arch_tall")
    from kit import Loft
    pts = []
    for i in range(15):
        a = math.pi * i / 14
        pts.append(V(-math.cos(a) * 0.6, 0.04 * math.sin(a * 3), math.sin(a) ** 0.7 * 1.5 - 0.05))
    path = spline(pts)

    def r(t):
        return 0.16 + 0.2 * (abs(t - 0.5) * 2) ** 1.6

    lo = Loft(path, r, lambda t: r(t) * 0.9, nt=44, na=18, up=V(0, 1, 0),
              disp=lambda t, a, q: 0.07 * fbm(q, 3.0, 3, (4, 1, 6)), cap0=False, cap1=False)
    lo.build(p, lambda t, a, q: stone_col(q, stone_n(a, q, 1.4), hexc("#93876f"), hexc("#4c463d")))
    for x, s in ((-0.6, 9), (0.6, 10)):
        tmp = Prop("tmp")
        blob(tmp, (0.4, 0.38, 0.45), 0.8, 0.25, s, stone_col)
        merge(p, tmp, Matrix.Translation(V(x, 0, -0.05)))
        tmp.bm.free()
    return p


def rock_window():
    """A standing ring of rock: a window worn through a boulder."""
    p = Prop("rock_window")
    from kit import Loft

    def path(t):
        a = TAU * t
        return V(math.cos(a) * 0.5, 0, 0.72 + math.sin(a) * 0.55)

    def r(t):
        s = math.sin(TAU * t)
        return 0.24 + 0.06 * math.sin(TAU * t * 3 + 0.7) + 0.2 * max(0.0, -s) ** 2

    lo = Loft(path, r, lambda t: r(t) * 0.75, nt=56, na=18, up=V(0, 1, 0),
              disp=lambda t, a, q: 0.06 * fbm(q, 3.2, 3, (8, 3, 1)), cap0=False, cap1=False)
    lo.build(p, lambda t, a, q: stone_col(q, stone_n(a, q, 1.15), hexc("#8a8070"), hexc("#4a453e")))
    tmp = Prop("tmp")
    blob(tmp, (0.75, 0.5, 0.35), 0.8, 0.22, 12, stone_col)
    merge(p, tmp, Matrix())
    tmp.bm.free()
    return p


def sea_stack():
    """A pillar of stacked, weathered blocks, each a little smaller, leaning as it goes."""
    p = Prop("sea_stack")
    levels = [((0.55, 0.5, 0.42), 0.0, 0.0), ((0.46, 0.42, 0.38), 0.3, 0.05), ((0.4, 0.36, 0.34), 0.58, 0.09),
              ((0.32, 0.3, 0.3), 0.84, 0.12), ((0.22, 0.2, 0.2), 1.05, 0.14)]
    for i, (rad, z, dx) in enumerate(levels):
        tmp = Prop("tmp")
        blob(tmp, rad, 0.9, 0.24, 20 + i, lambda q, n: stone_col(q, n, hexc("#8f8471"), hexc("#4d483f"), 0.5), angular=0.4)
        merge(p, tmp, Matrix.Translation(V(dx, 0, z)))
        tmp.bm.free()
    return p


def mini_coral(p, at, up, rng):
    """A small coral growing on a surface: a brain dome, a staghorn sprig, a sponge or a polyp tuft."""
    kind = rng.randrange(4)
    s = rng.uniform(0.7, 1.3)
    if kind == 0:
        c = mix(MUSTARD, hexc("#8f7a2a"), rng.random() * 0.5)
        sphere(p, at, 0.09 * s, segs=8, rings=5, scale=(1, 1, 0.6), colfn=lambda q, k, c=c: mix(c, hexc("#6b5a20"), 0.3 * abs(math.sin(q.x * 90))))
    elif kind == 1:
        for _ in range(3):
            d = (up + V(rng.uniform(-0.6, 0.6), rng.uniform(-0.6, 0.6), 0)).normalized()
            tube(p, [at, at + d * 0.1 * s, at + d * 0.2 * s], lambda t: 0.018 * s * (1 - t * 0.5), segs=5, nt=4,
                 colfn=lambda t, a, q: mix(OCHRE, CREAM, t))
    elif kind == 2:
        c = mix(SPONGE, OCHRE, rng.random())
        r = 0.04 * s
        h = 0.14 * s
        lathe(p, frame(at, up), [(0, 0), (r, 0), (r * 1.1, h), (r * 0.75, h * 0.97), (r * 0.6, h * 0.6)], 10,
              colfn=lambda q, k, c=c: mix(c, hexc("#6d5320"), 0.6) if k >= 3 else c)
    else:
        c = mix(CORAL, SALMON, rng.random())
        for j in range(7):
            a = TAU * j / 7
            d = (up * 1.4 + V(math.cos(a), math.sin(a), 0)).normalized()
            tube(p, [at, at + d * 0.08 * s], lambda t: 0.01 * s * (1 - t * 0.6), segs=4, nt=2,
                 colfn=lambda t, a, q, c=c: mix(c, CREAM, t * 0.8))


def coral_mound():
    """A coral head: a big rounded rock crusted all over with small corals and sponges."""
    p = Prop("coral_mound")
    rng = random.Random(41)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    o = (1.3, 4.4, 2.2)
    for v in bm.verts:
        d = v.co.normalized()
        r = 1.0 + 0.12 * fbm(d, 1.8, 3, o)
        v.co = V(d.x * r, d.y * r * 0.8, max(d.z, -0.15) * r * 0.6)
    bm.normal_update()
    vm = [p.vert(v.co, stone_col(v.co, v.normal, hexc("#8a7f6a"), hexc("#4f4a40"), 0.7)) for v in bm.verts]
    for f in bm.faces:
        p.face([vm[v.index] for v in f.verts])
    bm.free()
    # Corals all over it, more on top.
    for _ in range(24):
        a = rng.uniform(0, TAU)
        e = math.asin(rng.uniform(0.05, 0.98))
        d = V(math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))
        at = V(d.x * 0.97, d.y * 0.97 * 0.8, d.z * 0.97 * 0.6)
        up = V(d.x * 0.6, d.y * 0.75, d.z / 0.6).normalized()
        mini_coral(p, at, up, rng)
    return p


def coral_pillar():
    """Pillar coral: a cluster of upright cream fingers with rounded tips."""
    p = Prop("coral_pillar")
    rng = random.Random(43)
    for i in range(9):
        a = rng.uniform(0, TAU)
        d = 0 if i == 0 else rng.uniform(0.08, 0.28)
        h = rng.uniform(0.45, 1.0) * (1 - d)
        r = rng.uniform(0.05, 0.08)
        lean = V(math.cos(a), math.sin(a), 0) * d * 0.25
        M = frame(V(math.cos(a) * d, math.sin(a) * d, -0.02), V(0, 0, 1) + lean)
        prof = [(0, 0), (r * 1.15, 0)]
        for k in range(1, 6):
            prof.append((r * (1 + 0.08 * math.sin(k * 2.1 + i)), h * k / 6))
        prof += [(r * 0.8, h * 0.98), (0, h + r * 0.4)]
        lathe(p, M, prof, 10, colfn=lambda q, k: mix(hexc("#cdbf98"), CREAM, sstep(0.2, 1.0, q.z) * 0.8 + 0.1 * nz(q, 20.0)))
    return p


def coral_plates():
    """Plate coral in tiers: wavy shelves stacked up a low mound."""
    p = Prop("coral_plates")
    rng = random.Random(47)
    tmp = Prop("tmp")
    blob(tmp, (0.4, 0.35, 0.35), 0.8, 0.2, 31, stone_col)
    merge(p, tmp, Matrix())
    tmp.bm.free()
    for i in range(6):
        a0 = rng.uniform(0, TAU)
        cx, cy = math.cos(a0) * rng.uniform(0.0, 0.25), math.sin(a0) * rng.uniform(0.0, 0.2)
        z = 0.12 + i * 0.11
        R = 0.5 - i * 0.05 + rng.uniform(-0.05, 0.05)
        span = rng.uniform(0.45, 0.8)
        c0 = [MUSTARD, OCHRE, SALMON, hexc("#b9a05a")][i % 4]

        def F(u, v, cx=cx, cy=cy, z=z, R=R, span=span, a0=a0):
            a = a0 + (u - 0.5) * TAU * span
            r = 0.06 + v * R
            return V(cx + math.cos(a) * r, cy + math.sin(a) * r, z + v * 0.06 - v * v * 0.05 + 0.025 * math.sin(a * 6) * v)

        sheet(p, F, 18, 6, lambda u, v: 0.03 * (1 - v * 0.6),
              lambda u, v, q, s, c0=c0: mix(c0, CREAM, v * 0.5) if s > 0 else mix(RUST, c0, 0.5), orient=lambda q: V(0, 0, 1))
    return p


def anemone():
    """A sea anemone: a short column and a crown of swaying tentacles, coral pink to cream."""
    p = Prop("anemone")
    rng = random.Random(53)
    lathe(p, Matrix(), [(0, -0.02), (0.16, -0.02), (0.13, 0.15), (0.15, 0.3), (0.17, 0.34), (0.0, 0.33)], 16,
          colfn=lambda q, k: mix(hexc("#a8553a"), CORAL, sstep(0.0, 0.32, q.z)))
    for i in range(44):
        a = TAU * i / 44 + rng.uniform(-0.05, 0.05)
        ring = 0.06 + 0.1 * ((i * 7) % 5) / 4
        base = V(math.cos(a) * ring, math.sin(a) * ring, 0.33)
        out = V(math.cos(a), math.sin(a), 0)
        L = rng.uniform(0.3, 0.5)
        pts = [base, base + out * L * 0.35 + V(0, 0, L * 0.35), base + out * L * 0.75 + V(0, 0, L * 0.55),
               base + out * L * 1.0 + V(0, 0, L * 0.45)]
        tube(p, pts, lambda t: 0.016 * (1 - t * 0.6), segs=5, nt=8,
             colfn=lambda t, a, q: mix(SALMON, CREAM, sstep(0.55, 1.0, t)))
    return p


def soft_coral():
    """A soft coral tree: a pale trunk branching into clusters of ochre and rust polyps."""
    p = Prop("soft_coral")
    rng = random.Random(59)

    def grow(base, d, length, r, depth):
        tip = base + d * length
        tube(p, [base, base + d * length * 0.5 + V(rng.uniform(-0.04, 0.04), rng.uniform(-0.04, 0.04), 0), tip],
             lambda t: r * (1 - t * 0.4), segs=7, colfn=lambda t, a, q: mix(hexc("#d9c9a8"), hexc("#e8d8b8"), t))
        if depth == 0:
            c = mix(OCHRE, RUST, rng.random())
            for _ in range(5):
                q = tip + V(rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06), rng.uniform(-0.02, 0.06))
                sphere(p, q, rng.uniform(0.035, 0.05), segs=8, rings=5, color=c)
            return
        for _ in range(3):
            nd = (d + V(rng.uniform(-0.8, 0.8), rng.uniform(-0.8, 0.8), rng.uniform(0.1, 0.5))).normalized()
            grow(tip, nd, length * 0.7, r * 0.65, depth - 1)

    grow(V(0, 0, -0.02), V(0, 0, 1), 0.38, 0.06, 2)
    return p


def urchins():
    """A few dark sea urchins in a cluster, all spines."""
    p = Prop("urchins")
    rng = random.Random(61)
    for i in range(5):
        a = rng.uniform(0, TAU)
        d = 0 if i == 0 else rng.uniform(0.25, 0.5)
        c = V(math.cos(a) * d, math.sin(a) * d, 0.12)
        r = rng.uniform(0.11, 0.15)
        sphere(p, c, r, segs=10, rings=7, scale=(1, 1, 0.8), color=hexc("#2e2724"))
        for j in range(26):
            u = rng.uniform(-0.2, 1.0)
            b = rng.uniform(0, TAU)
            n = V(math.cos(b) * math.sqrt(1 - u * u), math.sin(b) * math.sqrt(1 - u * u), u)
            tube(p, [c + n * r * 0.9, c + n * (r + rng.uniform(0.12, 0.2))], lambda t: 0.009 * (1 - t), segs=3, nt=1,
                 color=mix(hexc("#3a302b"), hexc("#6a4a3a"), rng.random()), cap0=False)
    return p


SHALLOWS = [rock_round, rock_slab, rock_basalt, rock_spire, arch, coral_branch, coral_brain, coral_table, sea_fan,
            sponge_tubes, seagrass, lambda: kelp("kelp_a", 1, 22), lambda: kelp("kelp_b", 2, 16, lean=-0.1), fish,
            arch_tall, rock_window, sea_stack, coral_mound, coral_pillar, coral_plates, anemone, soft_coral, urchins]


# =============================================================================
# The deep kit (Dec 4, 2026): the wreck shelf, the trench and the abyss
# =============================================================================
IRON = hexc("#3a3836")
SILT = hexc("#6c6a5e")
CONCRETE = hexc("#7d7b72")
BONE = hexc("#d8d2bf")
WORM_RED = hexc("#c0392b")
WHIP = hexc("#d07a2a")


def iron_col(q, n=None, amount=0.6):
    c = rust(q, IRON, 5.0, amount)
    if n is not None:
        c = moss(c, q, n, 0.25)
    # Silt settles on what faces up.
    if n is not None and n.z > 0.6:
        c = mix(c, SILT, 0.35)
    return c


def wreck_hull():
    """Half a ship's hull lying on its side in the silt, broken open: plating over the stern
    half, bare ribs over the bow. About 2 long and 0.7 tall."""
    p = Prop("wreck_hull")
    L = 2.0

    def w(u):  # half-beam along the length (u = 0 stern, 1 bow)
        return 0.42 * (1 - sstep(0.55, 1.0, u) * 0.85) * (0.75 + 0.25 * sstep(0.0, 0.15, u))

    def section(u, v):  # v: 0 port gunwale, 0.5 keel, 1 starboard gunwale
        a = math.pi * v
        return V((u - 0.5) * L, math.cos(a) * w(u), 0.62 - math.sin(a) * 0.55 * (1 - 0.3 * sstep(0.6, 1.0, u)))

    # Plating over the stern 55%, with a ragged broken edge.
    def F(u, v):
        return section(u * 0.55, v)

    sheet(p, F, 22, 16, lambda u, v: 0.025, lambda u, v, q, s: iron_col(q, V(0, 0, 1) if s > 0 else V(0, 0, -1)),
          disp=lambda u, v: 0.012 * math.sin(u * 60) * sstep(0.8, 1.0, u))
    # Ribs and a keel over the bow.
    for i in range(9):
        u = 0.56 + 0.44 * i / 8
        top = 1.0 - 0.35 * ((i * 37) % 5) / 5
        pts = [section(u, 0.5 - 0.5 * top * k / 6) for k in range(7)][::-1] + [section(u, 0.5 + 0.5 * top * k / 6) for k in range(1, 7)]
        tube(p, pts, 0.022, segs=6, colfn=lambda t, a, q: iron_col(q))
    tube(p, [section(u / 10, 0.5) for u in range(11)], 0.035, segs=6, colfn=lambda t, a, q: iron_col(q))
    # The stern's rudder post and a stump of mast.
    tube(p, [section(0.0, 0.5), section(0.0, 0.5) + V(-0.05, 0, 0.6)], 0.03, segs=6, colfn=lambda t, a, q: iron_col(q))
    tube(p, [V(-0.3, 0, 0.55), V(-0.25, 0.02, 1.05), V(-0.22, 0.05, 1.18)], 0.03, segs=6, colfn=lambda t, a, q: iron_col(q))
    # Lie it over on its side and sink it into the floor.
    M = Matrix.Translation(V(0, 0, -0.12)) @ Matrix.Rotation(0.5, 4, "X")
    for v in p.bm.verts:
        v.co = M @ v.co
    return p


def ship_ribs():
    """A hull rotted down to its keel and ribs, half buried, like the painting's skeletons."""
    p = Prop("ship_ribs")
    rng = random.Random(21)
    tube(p, [V(-1.0, 0, 0.02), V(0, 0, 0.0), V(1.0, 0, 0.05)], 0.04, segs=6, colfn=lambda t, a, q: iron_col(q, None, 0.8))
    for i in range(11):
        x = -0.9 + 1.8 * i / 10
        for side in (-1, 1):
            h = rng.uniform(0.35, 0.95) * (1 - 0.35 * abs(x))
            pts = [V(x, side * 0.05, 0), V(x + 0.02, side * 0.32, h * 0.35), V(x + 0.03, side * 0.36, h * 0.7), V(x + 0.05, side * 0.3, h)]
            tube(p, pts, lambda t: 0.03 * (1 - t * 0.5), segs=6, colfn=lambda t, a, q: iron_col(q, None, 0.8))
    for v in p.bm.verts:
        v.co.z -= 0.06
    return p


def gantry():
    """A collapsed offshore gantry: two lattice towers on concrete footings and a sagging deck
    with railings. 2.4 long, 1.5 tall."""
    p = Prop("gantry")
    for cx in (-0.95, 0.95):
        rbox(p, Matrix.Translation(V(cx, 0, 0.18)), 0.42, 0.42, 0.36, bevel=0.02, colfn=lambda q: mix(CONCRETE, SILT, 0.5 + 0.5 * nz(q, 6.0)))
        top = 1.35 if cx < 0 else 1.2
        legs = [V(cx + sx * 0.16, sy * 0.16, 0.36) for sx in (-1, 1) for sy in (-1, 1)]
        for lg in legs:
            tube(p, [lg, V(lg.x * 0.98 + cx * 0.02, lg.y * 0.8, top)], 0.025, segs=6, colfn=lambda t, a, q: iron_col(q))
        # X bracing on the two broad faces.
        for k in range(3):
            z0 = 0.36 + (top - 0.36) * k / 3
            z1 = 0.36 + (top - 0.36) * (k + 1) / 3
            for sy in (-1, 1):
                tube(p, [V(cx - 0.16, sy * 0.15, z0), V(cx + 0.16, sy * 0.15, z1)], 0.012, segs=5, colfn=lambda t, a, q: iron_col(q))
                tube(p, [V(cx + 0.16, sy * 0.15, z0), V(cx - 0.16, sy * 0.15, z1)], 0.012, segs=5, colfn=lambda t, a, q: iron_col(q))
    # The deck: a box girder sagging between the towers, and its railing.
    pts = [V(-1.2, 0, 1.4), V(-0.4, 0, 1.33), V(0.4, 0, 1.2), V(1.2, 0, 1.24)]
    deck = spline(pts)
    for t in range(16):
        a = deck(t / 16)
        b = deck((t + 1) / 16)
        mid = (a + b) * 0.5
        d = (b - a)
        M = Matrix.Translation(mid) @ Matrix.Rotation(math.atan2(d.z, d.x), 4, "Y").inverted()
        rbox(p, M, d.length + 0.005, 0.3, 0.1, bevel=0.0, colfn=lambda q: iron_col(q, V(0, 0, 1)))
    for sy in (-0.14, 0.14):
        rail = [deck(t / 10) + V(0, sy, 0.17) for t in range(11)]
        tube(p, rail, 0.008, segs=5, colfn=lambda t, a, q: iron_col(q))
        for t in range(11):
            b = deck(t / 10) + V(0, sy, 0.05)
            tube(p, [b, b + V(0, 0, 0.12)], 0.007, segs=4, colfn=lambda t, a, q: iron_col(q))
    # Hanging growth (the painting's icicle-like drips).
    rng = random.Random(4)
    for _ in range(10):
        a = deck(rng.uniform(0.05, 0.95)) + V(0, rng.uniform(-0.12, 0.12), -0.05)
        tube(p, [a, a + V(0, 0, -rng.uniform(0.12, 0.35))], lambda t: 0.025 * (1 - t), segs=5, color=SILT)
    return p


def anchor():
    """A big ship's anchor lying on the floor."""
    p = Prop("anchor")
    sh = [V(-0.05, 0, 0.06), V(0.6, 0, 0.12)]
    tube(p, sh, 0.035, segs=8, colfn=lambda t, a, q: iron_col(q, None, 0.8))
    tube(p, [V(-0.1, 0, 0.1), V(-0.05, 0.25, 0.05), V(0.0, 0.4, 0.15), V(0.12, 0.45, 0.3)], lambda t: 0.04 * (1 - t * 0.5), segs=8,
         colfn=lambda t, a, q: iron_col(q, None, 0.8))
    tube(p, [V(-0.1, 0, 0.1), V(-0.05, -0.25, 0.05), V(0.0, -0.4, 0.0), V(0.12, -0.45, 0.02)], lambda t: 0.04 * (1 - t * 0.5), segs=8,
         colfn=lambda t, a, q: iron_col(q, None, 0.8))
    tube(p, [V(0.55, -0.3, 0.1), V(0.55, 0.3, 0.16)], 0.025, segs=8, colfn=lambda t, a, q: iron_col(q, None, 0.8))
    torus(p, Matrix.Translation(V(0.66, 0, 0.13)) @ Matrix.Rotation(math.pi / 2, 4, "X"), 0.06, 0.015, segs=14, rsegs=6, color=rust(V(0.6, 0, 0.1)))
    return p


def debris():
    """Barrels, a crate and bent plating, half sunk."""
    p = Prop("debris")
    rng = random.Random(8)
    for i in range(3):
        M = Matrix.Translation(V(rng.uniform(-0.4, 0.4), rng.uniform(-0.3, 0.3), 0.12)) @ Matrix.Rotation(rng.uniform(0.3, 1.5), 4, "X") \
            @ Matrix.Rotation(rng.uniform(0, TAU), 4, "Z")
        lathe(p, M @ Matrix.Translation(V(0, 0, -0.17)), [(0, 0), (0.12, 0), (0.13, 0.03), (0.14, 0.17), (0.13, 0.31), (0.12, 0.34), (0, 0.34)], 12,
              colfn=lambda q, k: iron_col(q, None, 0.9))
    rbox(p, Matrix.Translation(V(0.15, 0.1, 0.1)) @ Matrix.Rotation(0.4, 4, "Z") @ Matrix.Rotation(0.2, 4, "Y"), 0.36, 0.3, 0.26, bevel=0.01,
         colfn=lambda q: mix(hexc("#5a4a36"), SILT, 0.4 + 0.3 * nz(q, 9.0)))

    def F(u, v):
        return V(-0.6 + u * 0.7, -0.2 + v * 0.5, 0.02 + 0.18 * math.sin(u * 2.5) * v + 0.04 * math.sin(v * 7))

    sheet(p, F, 10, 8, lambda u, v: 0.02, lambda u, v, q, s: iron_col(q, V(0, 0, s)))
    for v in p.bm.verts:
        v.co.z -= 0.04
    return p


def basalt_columns():
    """A cluster of hexagonal basalt columns, stepped, the tops a little paler."""
    p = Prop("basalt_columns")
    rng = random.Random(13)
    cells = []
    for i in range(-3, 4):
        for j in range(-2, 3):
            x = i * 0.17 + (j % 2) * 0.085
            y = j * 0.15
            if x * x / 0.3 + y * y / 0.12 > 1.0:
                continue
            cells.append((x, y))
    for x, y in cells:
        h = (1.0 - 0.55 * math.hypot(x / 0.55, y / 0.35)) * rng.uniform(0.55, 1.05)
        h = max(0.12, h)
        r = 0.098

        def colfn(q, k, h=h):
            c = mix(hexc("#2d3033"), BASALT, 0.4 + 0.4 * nz(q, 7.0))
            return mix(c, hexc("#6a6c66"), 0.5) if k >= 3 else c

        lathe(p, Matrix.Translation(V(x, y, -0.05)) @ Matrix.Rotation(math.pi / 6, 4, "Z"),
              [(0, 0), (r, 0), (r, h * 0.98), (r * 0.94, h), (0, h)], 6, colfn=colfn)
    return p


def cliff_block():
    """A massive terraced rock: broad, stepped and fractured, the trench walls' building block."""
    p = Prop("cliff_block")

    def colfn(q, n):
        c = stone_col(q, n, hexc("#4a4c4c"), hexc("#262829"), 0.15)
        return c

    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    o = (2.1, 5.3, 1.7)
    for v in bm.verts:
        d = v.co.normalized()
        r = 1.0 + 0.2 * fbm(d, 1.4, 4, o) + 0.25 * (abs(nz(d, 2.0, o)) - 0.35)
        q = d * r
        z = max(q.z, -0.2)
        # Terraces: snap heights towards steps.
        step = 0.22
        zt = math.floor(z / step) * step + step * sstep(0.7, 1.0, (z / step) % 1.0)
        z = z + (zt - z) * 0.7
        v.co = V(q.x * 1.0, q.y * 0.7, (z + 0.2) * 0.75)
    bm.normal_update()
    vm = [p.vert(v.co, colfn(v.co, v.normal)) for v in bm.verts]
    for f in bm.faces:
        p.face([vm[v.index] for v in f.verts])
    bm.free()
    return p


def vent_chimney():
    """A black smoker: a lumpy mineral chimney with knobs, sulphur ochre near its mouth."""
    p = Prop("vent_chimney")
    rng = random.Random(17)

    def colfn(q, k):
        c = mix(hexc("#1f1f1f"), hexc("#3b352e"), 0.5 + 0.5 * nz(q, 8.0))
        if q.z > 0.85:
            c = mix(c, hexc("#8a6a2a"), 0.5)
        if q.z < 0.12:
            c = mix(c, hexc("#7a5a2a"), 0.4)
        return c

    prof = []
    for k in range(14):
        z = k / 13
        r = 0.12 * (1.4 - z * 0.7) * (1 + 0.25 * math.sin(z * 17 + 1.3)) + (0.1 if k == 0 else 0)
        prof.append((r, z))
    prof.append((0.06, 1.0))
    prof.append((0.0, 0.97))
    lathe(p, Matrix(), prof, 12, colfn=colfn)
    for _ in range(4):
        z = rng.uniform(0.2, 0.8)
        a = rng.uniform(0, TAU)
        r = 0.12 * (1.4 - z * 0.7)
        sphere(p, V(math.cos(a) * r, math.sin(a) * r, z), rng.uniform(0.05, 0.09), segs=8, rings=6, colfn=lambda q, k: colfn(q, k))
    return p


def tube_worms():
    """A thicket of white tube worms with red plumes."""
    p = Prop("tube_worms")
    rng = random.Random(19)
    for _ in range(18):
        a = rng.uniform(0, TAU)
        d = rng.uniform(0, 0.25)
        b = V(math.cos(a) * d, math.sin(a) * d, -0.02)
        h = rng.uniform(0.4, 1.0)
        lean = V(rng.uniform(-0.1, 0.1), rng.uniform(-0.1, 0.1), 0)
        tip = b + V(0, 0, h) + lean
        tube(p, [b, b + V(0, 0, h * 0.5) + lean * 0.3, tip], 0.022, segs=6, colfn=lambda t, a, q: mix(hexc("#b9b4a2"), BONE, t))
        sphere(p, tip + V(0, 0, 0.03), 0.04, segs=8, rings=5, scale=(1, 1, 1.4), color=WORM_RED)
    return p


def sea_whip():
    """Whip coral: a few long, thin, orange stalks from one holdfast."""
    p = Prop("sea_whip")
    rng = random.Random(23)
    for _ in range(6):
        a = rng.uniform(0, TAU)
        lean = V(math.cos(a), math.sin(a), 0) * rng.uniform(0.08, 0.3)
        h = rng.uniform(0.6, 1.0)
        pts = [V(0, 0, 0), lean * 0.2 + V(0, 0, h * 0.35), lean * 0.6 + V(0, 0, h * 0.7), lean + V(0, 0, h)]
        tube(p, pts, lambda t: 0.012 * (1 - t * 0.6), segs=5, colfn=lambda t, a, q: mix(hexc("#8a4a20"), WHIP, t))
    return p


DEEP = [wreck_hull, ship_ribs, gantry, anchor, debris, basalt_columns, cliff_block, vent_chimney, tube_worms, sea_whip]


# =============================================================================
# Europa (Colin, Dec 4, 2026: "Yes, do Europa")
#
# The props that hang from the ice (ice_stalactite, icicle_cluster, brinicle) and the floe that
# floats at the surface are built downward from their origin, toward -Z: the game hangs them
# from the 3D ice ceiling or the water's surface. Ice is pale and grey-blue, never cyan: the
# glowing colours are the Choir's.
# =============================================================================
ICE = hexc("#cdd7da")
ICE_DK = hexc("#8495a0")
ICE_DEEP = hexc("#5a6d78")
RIME = hexc("#eef1ee")
EROCK = hexc("#3d4145")
EROCK_DK = hexc("#222528")


def ice_col(q, shade=0.0):
    """Ice with streaks: pale where thin, grey-blue where thick, darker with shade."""
    k = 0.5 + 0.5 * fbm(q, 3.5, 3, (2, 7, 1))
    streak = 0.5 + 0.5 * math.sin(q.x * 30.0 + q.y * 11.0 + nz(q, 5.0) * 4.0)
    c = mix(ICE_DK, ICE, k * 0.75 + streak * 0.25)
    return mix(c, ICE_DEEP, clamp(shade, 0.0, 1.0))


def hanging(p, base, length, r0, lean, seed, nt=24, na=14):
    """One icicle from base down: a broad root in the ice, tapering to a fine tip."""
    from kit import Loft

    def path(t):
        return base + V(0, 0, -length * t) + lean * t * t

    def r(t):
        return r0 * (1 - t) ** 1.3 + r0 * 0.55 * math.exp(-t * 10) + 0.006

    lo = Loft(path, r, r, nt=nt, na=na, cap0=False, up=V(1, 0, 0),
              disp=lambda t, a, q: r0 * 0.25 * fbm(q, 6.0, 3, (seed, 1, 2)) * (1 - t * 0.7))
    # Darker where it joins the ice, paler toward the tip, with ripples.
    lo.build(p, lambda t, a, q: mix(ice_col(q, 0.55 * (1 - t)), RIME, sstep(0.75, 1.0, t) * 0.5
                                    + 0.15 * sstep(0.6, 1.0, math.sin(t * length * 40.0))))


def ice_stalactite():
    """A big icicle hanging from the ice shelf, 1 long."""
    p = Prop("ice_stalactite")
    hanging(p, V(0, 0, 0.02), 1.0, 0.2, V(0.06, 0.03, 0), 3, nt=30, na=16)
    return p


def icicle_cluster():
    """A fringe of icicles of different lengths along a crack in the ice."""
    p = Prop("icicle_cluster")
    rng = random.Random(29)
    for i in range(9):
        x = -0.5 + i / 8 + rng.uniform(-0.05, 0.05)
        y = rng.uniform(-0.2, 0.2)
        ln = rng.uniform(0.3, 1.0) * (1 - 0.4 * abs(x))
        hanging(p, V(x, y, 0.02), ln, rng.uniform(0.04, 0.08), V(rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), 0), 10 + i,
                nt=16, na=9)
    return p


def brinicle():
    """A brine icicle: a long, thin, knobbly frost tube reaching down into the dark."""
    p = Prop("brinicle")
    rng = random.Random(31)

    def make(base, length, r0, seed, branch):
        pts = [base]
        for k in range(1, 6):
            t = k / 5
            pts.append(base + V(rng.uniform(-0.03, 0.03), rng.uniform(-0.03, 0.03), -length * t))

        def r(t):
            return r0 * (1.0 + 0.6 * t) + r0 * 1.5 * math.exp(-t * 14)

        tube(p, pts, r, segs=9, nt=36, cap0=False, up=V(1, 0, 0),
             disp=lambda t, a, q: r0 * 0.55 * fbm(q, 18.0, 3, (seed, 3, 1)),
             colfn=lambda t, a, q: mix(mix(ICE, RIME, 0.5 + 0.5 * nz(q, 14.0)), ICE_DK, 0.35 * (1 - t)))
        if branch:
            for _ in range(2):
                t0 = rng.uniform(0.3, 0.7)
                b = base + V(0, 0, -length * t0)
                make(b, length * rng.uniform(0.2, 0.35), r0 * 0.6, seed + 7, False)

    make(V(0, 0, 0.02), 1.0, 0.03, 4, True)
    return p


def ice_floe():
    """A floe: a flat, rough slab of ice, its top at the waterline and most of it below."""
    p = Prop("ice_floe")
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    o = (4.3, 1.1, 2.9)
    for v in bm.verts:
        d = v.co.normalized()
        r = 1.0 + 0.18 * fbm(d, 1.8, 4, o) + 0.2 * (abs(nz(d, 2.4, o)) - 0.35)
        q = d * r
        z = q.z * 0.2
        # Flat on top (cut at the waterline), ridged underneath.
        z = min(z, 0.05) if z > 0 else z * (1.0 + 0.5 * fbm(q, 4.0, 2, o))
        v.co = V(q.x, q.y * 0.75, z - 0.0)
    bm.normal_update()

    def colfn(q, n):
        if q.z > 0.04:
            return RIME
        return ice_col(q, 0.25 + 0.5 * sstep(-0.05, -0.3, q.z))

    vm = [p.vert(v.co, colfn(v.co, v.normal)) for v in bm.verts]
    for f in bm.faces:
        p.face([vm[v.index] for v in f.verts])
    bm.free()
    return p


def ice_boulder():
    """A block of ice fallen from the shelf, rounded and faceted, resting on the silt."""
    p = Prop("ice_boulder")
    blob(p, (1.0, 0.8, 0.9), 0.75, 0.2, 7, lambda q, n: mix(ice_col(q, 0.15 + 0.4 * sstep(0.2, -0.6, n.z)), RIME,
                                                             sstep(0.6, 0.95, n.z) * 0.6), angular=0.55)
    return p


def rime_rock():
    """A dark rock furred with white rime on top."""
    p = Prop("rime_rock")

    def colfn(q, n):
        c = mix(EROCK_DK, EROCK, 0.5 + 0.5 * fbm(q, 3.0, 3))
        frost = sstep(0.25, 0.75, n.z) * (0.6 + 0.4 * nz(q, 9.0))
        return mix(c, RIME, clamp(frost, 0.0, 0.9))

    blob(p, (1.0, 0.85, 0.85), 0.7, 0.26, 8, colfn, angular=0.3)
    return p


def ice_spike():
    """A tall, faceted spike of ice standing up from the floor."""
    p = Prop("ice_spike")
    from kit import Loft
    lean = V(0.1, -0.04, 0)

    def r(t):
        return 0.22 * (1 - t) ** 1.1 + 0.01

    lo = Loft(lambda t: V(0, 0, t - 0.04) + lean * t * t, r, r, nt=16, na=6, cap0=False, up=V(1, 0, 0),
              disp=lambda t, a, q: 0.03 * fbm(q, 5.0, 2, (6, 2, 1)) * (1 - t))
    lo.build(p, lambda t, a, q: mix(ice_col(q, 0.35 * (1 - t)), RIME, sstep(0.7, 1.0, t) * 0.5))
    return p


def ice_crystals():
    """A cluster of hexagonal ice crystals pointing up and out."""
    p = Prop("ice_crystals")
    rng = random.Random(37)
    for i in range(11):
        a = rng.uniform(0, TAU)
        tilt = rng.uniform(0.0, 0.6) if i else 0.05
        h = rng.uniform(0.35, 1.0) * (1 - tilt * 0.6)
        r = h * rng.uniform(0.09, 0.14)
        off = V(math.cos(a), math.sin(a), 0) * rng.uniform(0.0, 0.18)
        M = (Matrix.Translation(off + V(0, 0, -0.05)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(tilt, 4, "Y")
             @ Matrix.Rotation(rng.uniform(0, 1), 4, "Z"))

        def colfn(q, k, h=h):
            c = mix(ICE_DK, ICE, 0.45 + 0.4 * nz(q, 6.0))
            return mix(c, RIME, 0.55) if k >= 3 else c

        lathe(p, M, [(0, 0), (r, 0), (r, h * 0.82), (0, h)], 6, colfn=colfn)
    return p


def ice_curtain():
    """A draped curtain of ice hanging from the shelf, folded like cloth, its hem ragged with icicles."""
    p = Prop("ice_curtain")
    rng = random.Random(67)

    def hem(u):
        return 0.55 + 0.3 * (0.5 + 0.5 * math.sin(u * 17.0 + 1.1)) * (0.6 + 0.4 * math.sin(u * 5.3))

    def F(u, v):
        x = (u - 0.5) * 1.6
        return V(x, 0.12 * math.sin(u * 19.0) * (0.4 + v), -v * hem(u))

    sheet(p, F, 48, 10, lambda u, v: 0.05 * (1 - v * 0.6),
          lambda u, v, q, s: mix(ice_col(q, 0.5 * (1 - v)), RIME, sstep(0.7, 1.0, v) * 0.5))
    for i in range(12):
        u = rng.uniform(0.03, 0.97)
        b = F(u, 1.0) + V(0, 0, 0.03)
        hanging(p, b, rng.uniform(0.12, 0.35), rng.uniform(0.02, 0.04), V(0, 0, 0), 70 + i, nt=10, na=7)
    return p


def ice_ridge():
    """A pressure ridge: a long heap of broken, tilted ice blocks."""
    p = Prop("ice_ridge")
    rng = random.Random(71)
    for i in range(14):
        x = rng.uniform(-0.9, 0.9)
        y = rng.uniform(-0.25, 0.25)
        h = (1 - abs(x) * 0.7) * rng.uniform(0.25, 0.55)
        sx, sy, sz = rng.uniform(0.12, 0.26), rng.uniform(0.08, 0.18), h
        M = (Matrix.Translation(V(x, y, sz * 0.35)) @ Matrix.Rotation(rng.uniform(-0.6, 0.6), 4, "Y")
             @ Matrix.Rotation(rng.uniform(-0.4, 0.4), 4, "X") @ Matrix.Rotation(rng.uniform(0, TAU), 4, "Z"))
        rbox(p, M, sx * 2, sy * 2, sz, bevel=0.015, colfn=lambda q: mix(ice_col(q, 0.25), RIME, sstep(0.25, 0.5, q.z) * 0.4))
    return p


def ice_arch():
    """An arch of ice standing on the seabed, worn smooth."""
    p = Prop("ice_arch")
    from kit import Loft
    pts = []
    for i in range(13):
        a = math.pi * i / 12
        pts.append(V(-math.cos(a) * 0.8, 0, math.sin(a) * 1.05 - 0.05))

    def r(t):
        return 0.14 + 0.14 * (abs(t - 0.5) * 2) ** 2

    lo = Loft(spline(pts), r, lambda t: r(t) * 0.8, nt=40, na=16, up=V(0, 1, 0),
              disp=lambda t, a, q: 0.04 * fbm(q, 4.0, 2, (9, 2, 5)), cap0=False, cap1=False)
    lo.build(p, lambda t, a, q: mix(ice_col(q, 0.3), RIME, sstep(0.9, 1.05, q.z) * 0.6))
    return p


def ice_shards():
    """Shards of ice jutting up from the silt at angles, like broken glass."""
    p = Prop("ice_shards")
    rng = random.Random(73)
    for i in range(7):
        a = rng.uniform(0, TAU)
        d = rng.uniform(0, 0.3)
        h = rng.uniform(0.4, 1.0)
        w = rng.uniform(0.12, 0.22)
        M = (Matrix.Translation(V(math.cos(a) * d, math.sin(a) * d, -0.05)) @ Matrix.Rotation(a, 4, "Z")
             @ Matrix.Rotation(rng.uniform(-0.5, 0.5), 4, "Y"))
        lathe(p, M, [(0, 0), (w, 0), (w * 0.7, h * 0.7), (0, h)], 4,
              colfn=lambda q, k: mix(ice_col(q, 0.2), RIME, 0.5) if k >= 2 else ice_col(q, 0.35))
    return p


def frost_flowers():
    """A patch of frost flowers: little feathery fans of ice on the seabed."""
    p = Prop("frost_flowers")
    rng = random.Random(79)
    for i in range(14):
        a = rng.uniform(0, TAU)
        d = rng.uniform(0, 0.5)
        b = V(math.cos(a) * d, math.sin(a) * d, -0.01)
        h = rng.uniform(0.15, 0.35)
        for j in range(5):
            e = a + (j - 2) * 0.35
            tip = b + V(math.cos(e) * h * 0.45, math.sin(e) * h * 0.45, h)
            tube(p, [b, b + (tip - b) * 0.5 + V(0, 0, 0.02), tip], lambda t: 0.012 * (1 - t * 0.7), segs=4, nt=4,
                 colfn=lambda t, a, q: mix(ICE, RIME, t))
    return p


EUROPA = [ice_stalactite, icicle_cluster, brinicle, ice_floe, ice_boulder, rime_rock, ice_spike, ice_crystals,
          ice_curtain, ice_ridge, ice_arch, ice_shards, frost_flowers]

KITS = {"shallows_kit": SHALLOWS, "deep_kit": DEEP, "europa_kit": EUROPA}


def build(kit_name, props):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = bpy.data.materials.new("scenery")
    sc = bpy.context.scene
    x = 0.0
    for fn in props:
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
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, kit_name + ".blend"))
    glb = os.path.join(GLB_DIR, kit_name + ".glb")
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", export_yup=True, export_apply=False,
                              export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                              export_animations=False, export_skins=False)
    before = os.path.getsize(glb)
    compact_glb(glb)
    print(f"SUCCESS {glb} ({before / 1e3:.0f} kB -> {os.path.getsize(glb) / 1e3:.0f} kB)")


# Which kits: all by default, or the names after "--" (e.g. -- deep_kit).
_args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
for _name in (_args or list(KITS)):
    build(_name, KITS[_name])
