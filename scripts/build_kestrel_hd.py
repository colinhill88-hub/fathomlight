"""
Kestrel HD: one continuous, skinned diver with sculpted cloth detail, a
riveted brass helmet and corselet, real gauntlet gloves and boots, and a
model for every piece of kit Kestrel unlocks in the game.

What changed from `build_kestrel_blender.py` (Dec 3, 2026):
  - The suit is ONE watertight mesh (voxel-remeshed tubes), skinned to a
    17-bone rig, so shoulders, elbows, hips and knees bend smoothly instead
    of rigid pieces with gaps between them.
  - Cloth detail is sculpted in: stitched seams, folds at the elbows, knees
    and crotch, a bloused roll above the belt, the gauntlets and the boots.
  - Straps, the belt, knee pads and pockets are projected onto the body
    surface so they lie flat, and they deform with it.
  - Colour is painted per vertex (watercolour mottling, worn edges, brass
    patina in the crevices) with baked ambient occlusion, so there are no
    flat plastic-looking surfaces. Only the face uses a texture.
  - Every gear piece is a new model (tanks with handwheel valves, the
    grapple harpoon with its coiled line, the caged specimen jar, the
    satchel, wrist flare tube, thrusters, the TH-3 dash head, PS-1 and PS-2
    armour, the resonator hoop and bracer, the heat-shield cowl and mantle,
    the echo visor band, stun dart, the Rivet driver with its fold-out guard,
    the RD-2 drum carbine, mag-boots and swim fins with a flexing blade).

Exports:
  - docs/art/kestrel3d.blend   (editable, rigged)
  - src/art/kestrel/kestrel3d.glb   (what the game loads)

Run from the repository root (Blender 4.2 or newer; built with 5.3):
  blender --background --factory-startup --python scripts/build_kestrel_hd.py
  add `-- --fast` for a quick low-resolution test build.

Node names the game relies on (src/actors/kestrel3d.ts):
  bones   Hips Spine Chest Head ArmL ForeL HandL ArmR ForeR HandR
          LegL ShinL FootL FinL LegR ShinR FootR FinR GuardL
  meshes  Kestrel_Body, Kestrel_Face (always shown), Gear_* (shown by kit).
The character's left (-X) is the side nearest the camera in the game.
"""

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
FAST = "--fast" in ARGS
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
REF_IMG = os.path.join(ROOT, "docs", "art", "kestrel_for_meshy.jpg")
BLEND_OUT = os.path.join(ROOT, "docs", "art", "kestrel3d.blend")
GLB_OUT = os.path.join(ROOT, "src", "art", "kestrel", "kestrel3d.glb")
for a in ARGS:
    if a.startswith("--out="):
        GLB_OUT = os.path.abspath(a[6:])
        BLEND_OUT = os.path.splitext(GLB_OUT)[0] + ".blend"

BODY_VOXEL = 0.0095 if FAST else 0.0056
HAND_VOXEL = 0.0050 if FAST else 0.0030
BOOT_VOXEL = 0.0060 if FAST else 0.0034
BODY_FACES = 9000 if FAST else 26000
AO_RAYS = 6 if FAST else 22
SHRINK = 0.5  # final per-group decimate ratio (keeps the GLB ~3 MB and the GPU load sprite-sized)


# =============================================================================
# Small maths helpers
# =============================================================================
def V(x, y, z):
    return Vector((x, y, z))


def lerp(a, b, t):
    return a + (b - a) * t


def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def sstep(e0, e1, x):
    t = clamp((x - e0) / (e1 - e0))
    return t * t * (3.0 - 2.0 * t)


def bump(x, c, w):
    return math.exp(-((x - c) / w) ** 2)


def angdiff(a, b):
    return (a - b + math.pi) % (2.0 * math.pi) - math.pi


def seam(a, a0, w):
    return math.exp(-(angdiff(a, a0) / w) ** 2)


def hex_srgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


def to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def nz(p, s=1.0, o=(0.0, 0.0, 0.0)):
    return noise.noise(Vector((p[0] * s + o[0], p[1] * s + o[1], p[2] * s + o[2])))


def basis(z_axis, x_hint=None):
    z = Vector(z_axis).normalized()
    h = Vector(x_hint) if x_hint is not None else V(1, 0, 0)
    if h.length < 1e-6 or abs(h.normalized().dot(z)) > 0.97:
        h = V(0, 1, 0) if abs(z.y) < 0.9 else V(1, 0, 0)
    x = (h - z * h.dot(z)).normalized()
    y = z.cross(x)
    return x, y, z


def frame(origin, z_axis, x_hint=None):
    x, y, z = basis(z_axis, x_hint)
    m = Matrix.Identity(4)
    for i in range(3):
        m[i][0], m[i][1], m[i][2], m[i][3] = x[i], y[i], z[i], origin[i]
    return m


def catmull(pts, per=6, closed=False):
    """Smooth a polyline through its control points (Catmull-Rom)."""
    P = [Vector(p) for p in pts]
    n = len(P)
    out = []
    rng = range(n) if closed else range(n - 1)
    for i in rng:
        p0 = P[(i - 1) % n] if closed else P[max(i - 1, 0)]
        p1 = P[i]
        p2 = P[(i + 1) % n] if closed else P[i + 1]
        p3 = P[(i + 2) % n] if closed else P[min(i + 2, n - 1)]
        for k in range(per):
            t = k / per
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    if not closed:
        out.append(P[-1].copy())
    return out


def resample(pts, step, closed=False):
    P = [Vector(p) for p in pts]
    if closed:
        P = P + [P[0]]
    seg = [(P[i + 1] - P[i]).length for i in range(len(P) - 1)]
    total = sum(seg)
    n = max(2, int(total / step) + 1)
    out = []
    for k in range(n if not closed else n - 1):
        d = total * k / (n - 1)
        i = 0
        while i < len(seg) - 1 and d > seg[i]:
            d -= seg[i]
            i += 1
        t = 0.0 if seg[i] < 1e-9 else clamp(d / seg[i])
        out.append(P[i].lerp(P[i + 1], t))
    return out


# =============================================================================
# Skeleton (Blender coordinates: Z up, the front of Kestrel is -Y, left is -X)
# =============================================================================
J = {
    "hips": V(0.0, 0.0, 0.620),
    "spine": V(0.0, 0.0, 0.770),
    "chest": V(0.0, 0.0, 0.930),
    "neck": V(0.0, 0.0, 1.180),
}
SIDES = (("L", -1.0), ("R", 1.0))
BOOT_X = 0.138  # how far each boot stands from the middle
PORT = math.radians(44)  # the porthole's half-angle on the helmet
for _n, _s in SIDES:
    J["sh" + _n] = V(_s * 0.245, 0.000, 1.045)
    J["el" + _n] = V(_s * 0.343, -0.012, 0.862)
    J["wr" + _n] = V(_s * 0.428, -0.032, 0.684)
    _hd = (J["wr" + _n] - J["el" + _n]).normalized()
    J["hand" + _n] = J["wr" + _n] + (_hd * 0.8 + V(0, 0, -0.2)).normalized() * 0.150
    J["hip" + _n] = V(_s * 0.110, 0.000, 0.625)
    J["kn" + _n] = V(_s * 0.128, -0.010, 0.388)
    J["an" + _n] = V(_s * BOOT_X, 0.012, 0.128)
    J["toe" + _n] = V(_s * BOOT_X, -0.130, 0.045)
    J["fin" + _n] = V(_s * BOOT_X, -0.250, 0.022)
    J["fintip" + _n] = V(_s * BOOT_X, -0.460, 0.020)

BONES = [
    # name, head, tail, parent
    ("Hips", J["hips"], V(0, 0, 0.770), None),
    ("Spine", J["spine"], V(0, 0, 0.930), "Hips"),
    ("Chest", J["chest"], V(0, 0, 1.160), "Spine"),
    ("Head", J["neck"], V(0, 0, 1.520), "Chest"),
]
for _n, _s in SIDES:
    BONES += [
        ("Arm" + _n, J["sh" + _n], J["el" + _n], "Chest"),
        ("Fore" + _n, J["el" + _n], J["wr" + _n], "Arm" + _n),
        ("Hand" + _n, J["wr" + _n], J["hand" + _n], "Fore" + _n),
        ("Leg" + _n, J["hip" + _n], J["kn" + _n], "Hips"),
        ("Shin" + _n, J["kn" + _n], J["an" + _n], "Leg" + _n),
        ("Foot" + _n, J["an" + _n], J["toe" + _n], "Shin" + _n),
        ("Fin" + _n, J["fin" + _n], J["fintip" + _n], "Foot" + _n),
    ]
# The Rivet driver's guard plate hinge (near forearm, outer side): set later.
BONE_NAMES = [b[0] for b in BONES] + ["GuardL"]
BODY_DEFORM = {"Hips", "Spine", "Chest", "ArmL", "ForeL", "HandL", "ArmR", "ForeR", "HandR",
               "LegL", "ShinL", "FootL", "LegR", "ShinR", "FootR"}


# =============================================================================
# Palette (sRGB) and material kinds
# =============================================================================
PAL = {
    "suit": "#789C84", "suit_dk": "#587562", "badge": "#B9A97C",
    "brass": "#B07E3A", "brass_hi": "#D2A052", "brass_dk": "#7A562C",
    "copper": "#C27A50", "copper_hi": "#D9946A",
    "leather": "#66351D", "leather_dk": "#4E2A1A", "belt": "#A25C3A", "hair": "#83401F", "hair_hi": "#B0622F", "skin": "#EDB08C", "rope": "#B49A6A",
    "glove": "#A8573B", "boot": "#6F6C48", "sole": "#3A332E",
    "steel": "#8F999F", "gunmetal": "#50585F", "chrome": "#CAD3D8", "ore": "#6E4A38",
    "rubber": "#2F3B3F", "fin": "#2D4F58", "white": "#E3E5E0", "red": "#C94A3A",
    "interior": "#1C1612", "lamp": "#FFF3C4", "lime": "#C2F24A", "choir": "#7CEFFF",
    "glass": "#BACFC4", "glint": "#FFFFFF", "hot": "#FF9A4A",
    "tankbrass": "#C39646", "tank_steel": "#C6CFD4", "face": "#FFFFFF",
}

KINDS = {
    "cloth": dict(rough=0.92, metal=0.0),
    "leather": dict(rough=0.70, metal=0.0),
    "rubber": dict(rough=0.62, metal=0.0),
    "brass": dict(rough=0.34, metal=0.85),
    "copper": dict(rough=0.38, metal=0.80),
    "steel": dict(rough=0.40, metal=0.70),
    "chrome": dict(rough=0.14, metal=1.00),
    "glass": dict(rough=0.06, metal=0.0, emit=(0.10, 0.14, 0.12)),
    "glint": dict(rough=0.05, metal=0.0, emit=(0.60, 0.62, 0.60)),
    "lamp": dict(rough=0.10, metal=0.0, emit=(1.00, 0.86, 0.52)),
    "lime": dict(rough=0.20, metal=0.0, emit=(0.62, 0.92, 0.18)),
    "choir": dict(rough=0.10, metal=0.0, emit=(0.40, 0.90, 1.00)),
    "hot": dict(rough=0.30, metal=0.0, emit=(1.00, 0.42, 0.10)),
    "dark": dict(rough=0.96, metal=0.0),
    "face": dict(rough=0.80, metal=0.0, emit=(0.035, 0.022, 0.014)),
    # No ink line in the game: at its size a line round every bolt and lock of hair is only specks.
    "trim": dict(rough=0.34, metal=0.85),
    "hair": dict(rough=0.62, metal=0.0, emit=(0.012, 0.005, 0.002)),
}

# How each palette is painted: mottle strength, noise scale, cavity darkening,
# edge lightening, and a special effect.
LOOK = {
    "suit": (0.17, 6.0, 0.55, 0.12, "suit"), "suit_dk": (0.12, 7.0, 0.40, 0.08, "suit"),
    "brass": (0.13, 9.0, 0.45, 0.22, "patina"), "brass_hi": (0.10, 9.0, 0.40, 0.25, "patina"),
    "brass_dk": (0.12, 9.0, 0.40, 0.18, "patina"), "tankbrass": (0.12, 6.0, 0.40, 0.20, "patina"),
    "copper": (0.12, 8.0, 0.40, 0.22, "patina"), "copper_hi": (0.10, 8.0, 0.40, 0.22, "patina"),
    "leather": (0.12, 12.0, 0.35, 0.18, "wear"), "leather_dk": (0.10, 12.0, 0.35, 0.16, "wear"),
    "glove": (0.10, 10.0, 0.32, 0.12, "wear"), "boot": (0.12, 10.0, 0.35, 0.16, "wear"),
    "sole": (0.06, 14.0, 0.30, 0.10, None), "rope": (0.10, 30.0, 0.30, 0.10, None),
    "steel": (0.08, 10.0, 0.40, 0.25, None), "gunmetal": (0.08, 10.0, 0.40, 0.25, None),
    "chrome": (0.04, 8.0, 0.35, 0.30, None), "ore": (0.16, 10.0, 0.40, 0.20, "wear"),
    "tank_steel": (0.07, 8.0, 0.35, 0.22, None),
    "belt": (0.12, 12.0, 0.35, 0.20, "wear"), "hair": (0.16, 26.0, 0.40, 0.16, None), "hair_hi": (0.14, 26.0, 0.40, 0.18, None),
    "skin": (0.03, 10.0, 0.20, 0.05, None),
}


# =============================================================================
# Geometry accumulators: parts share a bmesh per (group, palette, kind, bind)
# =============================================================================
class Acc:
    def __init__(self, group, pal, kind, bind, hard):
        self.group, self.pal, self.kind, self.bind, self.hard = group, pal, kind, bind, hard
        self.bm = bmesh.new()
        self.weights = None  # filled for ('given', ...) binds


ACCS = {}


def acc(group, pal, kind=None, bind=("rigid", "Chest"), hard=False):
    kind = kind or {"suit": "cloth", "suit_dk": "cloth", "badge": "cloth", "leather": "leather",
                    "leather_dk": "leather", "glove": "rubber", "boot": "leather", "sole": "rubber",
                    "rope": "cloth", "steel": "steel", "gunmetal": "steel", "chrome": "chrome",
                    "ore": "steel", "rubber": "rubber", "fin": "rubber", "white": "leather",
                    "red": "rubber", "interior": "dark", "copper": "copper", "copper_hi": "copper",
                    "tankbrass": "brass", "tank_steel": "steel", "belt": "leather",
                    "brass_hi": "trim", "brass_dk": "trim", "hair": "hair", "hair_hi": "hair", "skin": "hair"}.get(pal, "brass")
    key = (group, pal, kind, bind, hard)
    if key not in ACCS:
        ACCS[key] = Acc(group, pal, kind, bind, hard)
    return ACCS[key].bm


def skin_rings(bm, rings, cap0=True, cap1=True, closed=False):
    """Quad-skin equal-length point rings. A cap may be True (flat), False, or a pole Vector."""
    rows = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(rows[0])
    pairs = list(zip(rows[:-1], rows[1:]))
    if closed:
        pairs.append((rows[-1], rows[0]))
    for a, b in pairs:
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if not closed:
        for cap, row, flip in ((cap0, rows[0], True), (cap1, rows[-1], False)):
            if cap is False or cap is None:
                continue
            c = sum((v.co for v in row), Vector()) / n if cap is True else Vector(cap)
            cv = bm.verts.new(c)
            for i in range(n):
                j = (i + 1) % n
                bm.faces.new((row[j], row[i], cv) if flip else (row[i], row[j], cv))
    return rows


def ring_pts(c, xa, ya, rx, ry, segs, power=2.0, phase=0.0, rfun=None):
    pts = []
    for i in range(segs):
        a = phase + i / segs * math.tau
        ca, sa = math.cos(a), math.sin(a)
        if power != 2.0:
            k = (abs(ca) ** power + abs(sa) ** power) ** (-1.0 / power)
            ca, sa = ca * k, sa * k
        m = rfun(a) if rfun else 1.0
        pts.append(c + xa * (ca * rx * m) + ya * (sa * ry * m))
    return pts


def lathe(bm, M, prof, segs=24, cap0=True, cap1=True, closed_profile=False, rfun=None):
    """Revolve [(r, z)] around local Z of matrix M. r = 0 at an end makes a pole."""
    prof = list(prof)
    p0 = p1 = None
    if not closed_profile and prof[0][0] < 1e-6:
        p0 = M @ V(0, 0, prof[0][1])
        prof = prof[1:]
    if not closed_profile and prof[-1][0] < 1e-6:
        p1 = M @ V(0, 0, prof[-1][1])
        prof = prof[:-1]
    rings = []
    for r, z in prof:
        ring = []
        for i in range(segs):
            a = i / segs * math.tau
            m = rfun(a, z) if rfun else 1.0
            ring.append(M @ V(math.cos(a) * r * m, math.sin(a) * r * m, z))
        rings.append(ring)
    if closed_profile:
        return skin_rings(bm, rings, closed=True)
    return skin_rings(bm, rings, p0 if p0 is not None else cap0, p1 if p1 is not None else cap1)


def path_frames(pts, up_hint=None, closed=False):
    n = len(pts)
    tans = []
    for i in range(n):
        if closed:
            t = pts[(i + 1) % n] - pts[i - 1]
        else:
            t = pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]
        tans.append(t.normalized())
    x, _, _ = basis(tans[0], up_hint)
    norms = [x]
    for i in range(1, n):
        p = norms[-1]
        q = p - tans[i] * p.dot(tans[i])
        norms.append(q.normalized() if q.length > 1e-8 else p)
    return tans, norms


def tube(bm, pts, radius, segs=10, closed=False, caps=True, up_hint=None, flat=1.0):
    pts = [Vector(p) for p in pts]
    tans, norms = path_frames(pts, up_hint, closed)
    rings = []
    n = len(pts)
    for i, p in enumerate(pts):
        r = radius(i / max(1, n - 1)) if callable(radius) else radius
        x = norms[i]
        y = tans[i].cross(x)
        rings.append([p + x * (math.cos(k / segs * math.tau) * r) + y * (math.sin(k / segs * math.tau) * r * flat)
                      for k in range(segs)])
    if closed:
        return skin_rings(bm, rings, closed=True)
    return skin_rings(bm, rings, caps, caps)


def torus(bm, M, R, r, segs=32, rsegs=10, flat=1.0, scale=(1.0, 1.0)):
    pts = [M @ V(math.cos(a) * R * scale[0], math.sin(a) * R * scale[1], 0.0)
           for a in (i / segs * math.tau for i in range(segs))]
    return tube(bm, pts, r, rsegs, closed=True, up_hint=M.col[2].to_3d(), flat=flat)


def cyl(bm, M, r, h, segs=16, r2=None):
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r,
                          radius2=r if r2 is None else r2, depth=h, matrix=M)


def sphere(bm, M, r, u=16, v=10):
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=r, matrix=M)


def rbox(bm, M, sx, sy, sz, bevel=0.004, segs=2):
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=M @ Matrix.Diagonal((sx, sy, sz, 1.0)))
    verts = res["verts"]
    edges = list({e for v in verts for e in v.link_edges})
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, offset_type="OFFSET", segments=segs,
                        profile=0.5, affect="EDGES", clamp_overlap=True)


def solidify(bm, faces, thick):
    """Give a surface thickness (inward along area-weighted normals) with side walls.
    Robust replacement for bmesh.ops.solidify, which spikes on ragged edges."""
    faces = [f for f in faces if f.is_valid]
    for f in faces:
        f.normal_update()
    vn = {}
    for f in faces:
        a = f.calc_area()
        for v in f.verts:
            vn[v] = vn.get(v, Vector()) + f.normal * a
    new = {}
    for v, n in vn.items():
        n = n.normalized() if n.length > 1e-14 else V(0, 0, 1)
        new[v] = bm.verts.new(v.co - n * thick)
    fset = set(faces)
    sides = []
    for f in faces:
        try:
            bm.faces.new([new[v] for v in reversed(f.verts)])
        except ValueError:
            pass
        for lp in f.loops:
            e = lp.edge
            if sum(1 for x in e.link_faces if x in fset) == 1:
                a, b = lp.vert, lp.link_loop_next.vert
                sides.append((b, a, new[a], new[b]))
    for q in sides:
        try:
            bm.faces.new(q)
        except ValueError:
            pass


def hexnut(bm, origin, normal, r=0.008, h=0.006, x_hint=None):
    M = frame(origin + normal * (h * 0.5), normal, x_hint)
    cyl(bm, M, r, h, segs=6)
    sphere(bm, frame(origin + normal * h, normal) @ Matrix.Diagonal((r * 0.55, r * 0.55, r * 0.35, 1)), 1.0, 8, 5)


def dome_rivet(bm, origin, normal, r=0.006):
    sphere(bm, frame(origin, normal) @ Matrix.Diagonal((r, r, r * 0.55, 1)), 1.0, 10, 6)


def rect_loop(center, xa, ya, w, h, rad, per=4):
    """Rounded-rectangle loop of points in the plane (xa, ya)."""
    pts = []
    hw, hh = w * 0.5 - rad, h * 0.5 - rad
    for cx, cy, a0 in ((hw, hh, 0.0), (-hw, hh, math.pi / 2), (-hw, -hh, math.pi), (hw, -hh, 1.5 * math.pi)):
        for k in range(per + 1):
            a = a0 + k / per * (math.pi / 2)
            pts.append(center + xa * (cx + math.cos(a) * rad) + ya * (cy + math.sin(a) * rad))
    return pts


def buckle(bm, center, normal, along, w=0.040, h=0.034, r=0.0042, prong=True):
    """Open-frame buckle: a rounded rectangular wire frame with a centre bar and prong."""
    x = (along - normal * along.dot(normal)).normalized()
    y = normal.cross(x)
    c = center + normal * r
    tube(bm, rect_loop(c, x, y, w, h, min(w, h) * 0.22, 3), r, 8, closed=True, up_hint=normal)
    if prong:
        tube(bm, [c - y * (h * 0.5 - r), c + y * (h * 0.5 - r)], r * 0.8, 8, up_hint=normal)
        tube(bm, [c, c + x * (w * 0.42) + normal * r * 0.6], r * 0.65, 6, up_hint=normal)


# =============================================================================
# Body: overlapping lofted tubes -> one voxel-remeshed, sculpted surface
# =============================================================================
TORSO = [  # z, rx, ry, cy
    (0.575, 0.090, 0.080, 0.000),
    (0.600, 0.150, 0.118, 0.000),
    (0.640, 0.186, 0.136, 0.002),
    (0.690, 0.192, 0.140, 0.002),
    (0.740, 0.172, 0.128, 0.000),
    (0.780, 0.184, 0.137, -0.002),
    (0.840, 0.190, 0.140, -0.004),
    (0.900, 0.197, 0.146, -0.006),
    (0.960, 0.201, 0.150, -0.006),
    (1.010, 0.206, 0.150, -0.004),
    (1.060, 0.210, 0.146, 0.000),
    (1.110, 0.198, 0.136, 0.004),
    (1.150, 0.158, 0.124, 0.006),
    (1.190, 0.104, 0.104, 0.006),
]
# Baggy work canvas: full sleeves hemmed over the gauntlets, legs bloused over the boots.
UPPER = [(-0.30, 0.050, 0.055), (-0.15, 0.070, 0.074), (0.0, 0.082, 0.085), (0.2, 0.086, 0.084),
         (0.5, 0.080, 0.077), (0.8, 0.077, 0.074), (1.0, 0.074, 0.072), (1.08, 0.072, 0.070)]
FORE = [(-0.06, 0.072, 0.070), (0.10, 0.077, 0.074), (0.20, 0.082, 0.079), (0.27, 0.085, 0.082),
        (0.31, 0.066, 0.062), (0.45, 0.054, 0.050), (0.70, 0.048, 0.044), (0.95, 0.043, 0.040), (1.03, 0.040, 0.038)]
THIGH = [(-0.25, 0.086, 0.086), (0.0, 0.105, 0.103), (0.3, 0.103, 0.101), (0.6, 0.099, 0.097),
         (0.85, 0.092, 0.090), (1.0, 0.087, 0.087), (1.08, 0.086, 0.086)]
SHIN = [(-0.06, 0.087, 0.087), (0.12, 0.092, 0.092), (0.28, 0.102, 0.102), (0.38, 0.105, 0.105),
        (0.44, 0.098, 0.098), (0.485, 0.082, 0.082), (0.52, 0.063, 0.063), (0.62, 0.057, 0.057), (1.00, 0.053, 0.053)]


def limb_axes(a, b):
    d = (b - a).normalized()
    u = V(0, -1, 0)
    u = (u - d * u.dot(d)).normalized()  # front
    w = d.cross(u).normalized()  # lateral
    return d, u, w


def loft_limb(bm, a, b, prof, segs=36):
    d, u, w = limb_axes(a, b)
    rings = [ring_pts(a + (b - a) * t, w, u, rs, rf, segs) for t, rs, rf in prof]
    skin_rings(bm, rings, True, True)


def torso_radius(z):
    for i in range(len(TORSO) - 1):
        z0, z1 = TORSO[i][0], TORSO[i + 1][0]
        if z0 <= z <= z1:
            t = (z - z0) / (z1 - z0)
            return tuple(lerp(TORSO[i][k], TORSO[i + 1][k], t) for k in (1, 2, 3))
    r = TORSO[0] if z < TORSO[0][0] else TORSO[-1]
    return r[1], r[2], r[3]


SEGS = []  # (name, a, b, radius, side)
for _n, _s in SIDES:
    SEGS += [
        ("upper" + _n, J["sh" + _n], J["el" + _n], 0.080, _s),
        ("fore" + _n, J["el" + _n], J["wr" + _n], 0.066, _s),
        ("hand" + _n, J["wr" + _n], J["hand" + _n], 0.040, _s),
        ("thigh" + _n, J["hip" + _n], J["kn" + _n], 0.099, _s),
        ("shin" + _n, J["kn" + _n], J["an" + _n], 0.090, _s),
        ("foot" + _n, J["an" + _n], J["toe" + _n], 0.060, _s),
    ]


def limb_coord(p):
    """Nearest body region: (name, t along it, angle around it, normalised distance).
    Angle 0 = front (-Y), +pi/2 = outer side, -pi/2 = inner side, pi = back."""
    rx, ry, cy = torso_radius(p.z)
    tz = clamp((p.z - 0.575) / (1.19 - 0.575), -0.2, 1.2)
    dn = math.sqrt((p.x / rx) ** 2 + ((p.y - cy) / ry) ** 2)
    best = ("torso", p.z, math.atan2(p.x, -(p.y - cy)), dn)
    if p.z < 0.575:
        best = ("torso", p.z, math.atan2(p.x, -(p.y - cy)), dn + (0.575 - p.z) * 20.0)
    for name, a, b, r, s in SEGS:
        if p.x * s < -0.004:
            continue
        ab = b - a
        L2 = ab.length_squared
        t = clamp((p - a).dot(ab) / L2, -0.45, 1.15)
        q = a + ab * t
        off = p - q
        dist = off.length / r
        # beyond the joints the torso should win
        if t < 0.0:
            dist += (-t) * 2.0
        if dist < best[3]:
            d, u, w = limb_axes(a, b)
            ang = math.atan2(off.dot(w) * (1 if w.x * s > 0 else -1), off.dot(u))
            best = (name, t, ang, dist)
    return best


def body_detail(p):
    """Sculpted displacement (metres along the normal) and a seam factor for colour."""
    name, t, ang, _ = limb_coord(p)
    d = 0.0014 * nz(p, 46.0) + 0.0011 * nz(p, 17.0, (5, 1, 3))
    sm = 0.0
    kind = name.rstrip("LR")
    if kind == "torso":
        z = t
        d += 0.0068 * bump(z, 0.795, 0.016) * (0.75 + 0.25 * nz(p, 9.0))
        g = bump(z, 0.705, 0.035) + 0.6 * bump(z, 0.818, 0.022)
        d += 0.0062 * g * math.sin(ang * 11 + 2.5 * nz(p, 6.0))
        d += 0.0050 * bump(z, 0.90, 0.07) * math.sin(z * 62 + abs(ang) * 2.2 + 3.0 * nz(p, 4.0))
        if z < 0.66:
            d += 0.0026 * sstep(0.66, 0.585, z) * math.sin(ang * 9 + 3 * nz(p, 5.0))
        s1 = seam(ang, math.pi / 2, 0.075) + seam(ang, -math.pi / 2, 0.075)
        s2 = seam(ang, 0.16, 0.05) + seam(ang, -0.16, 0.05)  # front panel seams
        s2 *= sstep(0.62, 0.66, z) * (1 - sstep(0.99, 1.03, z))
        sb = seam(ang, math.pi - 0.42, 0.05) + seam(ang, math.pi + 0.42, 0.05)  # back panel seams
        d -= 0.0022 * (s1 + s2 + sb)
        sm = max(s1, s2, sb)
        # yoke seam across the upper back and chest
        sy = bump(z, 1.02, 0.007)
        d -= 0.0016 * sy
        sm = max(sm, sy)
    elif kind == "upper":
        s1 = seam(ang, math.pi / 2, 0.11)
        d -= 0.0024 * s1
        sm = s1
        front = max(0.0, math.cos(ang + 0.5))
        d += 0.0105 * bump(t, 0.90, 0.17) * (0.35 + 0.65 * front) * math.sin(t * 33 + ang * 1.4 + 2.0 * nz(p, 6.0))
        d += 0.0042 * bump(t, 0.06, 0.12) * max(0.0, -math.sin(ang)) * math.sin(ang * 6 + t * 32)
        d += 0.0062 * bump(t, 0.45, 0.22) * math.sin(t * 20 + ang * 2.2 + 3 * nz(p, 4.0))
    elif kind == "fore":
        d += 0.0070 * bump(t, 0.255, 0.024)  # the turned hem over the gauntlet
        d += 0.0088 * bump(t, 0.09, 0.09) * math.sin(t * 40 + ang * 1.6 + 2.0 * nz(p, 6.0))
        d += 0.0030 * bump(t, 0.02, 0.07) * max(0.0, -math.cos(ang)) * math.sin(t * 70)
        s1 = seam(ang, math.pi / 2, 0.12)
        d -= 0.0020 * s1
        sm = s1
    elif kind == "thigh":
        s1 = seam(ang, math.pi / 2, 0.075)
        s2 = seam(ang, -math.pi / 2, 0.075)
        d -= 0.0024 * s1 + 0.0018 * s2
        sm = max(s1, s2)
        d += 0.0080 * bump(t, 0.12, 0.13) * max(0.0, math.cos(ang)) * math.sin(t * 34 + ang * 2.4 + 2 * nz(p, 5.0))
        d += 0.0058 * bump(t, 0.93, 0.09) * max(0.0, -math.cos(ang)) * math.sin(t * 62 + ang * 2)
        d += 0.0064 * bump(t, 0.55, 0.25) * math.sin(t * 19 + ang * 1.9 + 3 * nz(p, 3.0))
    elif kind == "shin":
        s1 = seam(ang, math.pi / 2, 0.08)
        d -= 0.0022 * s1
        sm = s1
        d += 0.0060 * bump(t, 0.05, 0.07) * max(0.0, -math.cos(ang)) * math.sin(t * 72 + ang)
        d += 0.0085 * bump(t, 0.33, 0.09) * (0.6 + 0.4 * math.sin(ang * 4 + 2 * nz(p, 4.0))) * math.sin(t * 52 + 1.2 * math.sin(ang * 2))
        d += 0.0060 * bump(t, 0.20, 0.12) * math.sin(t * 28 + ang * 2.0 + 2 * nz(p, 4.0))
    return d, sm


def apply_modifier_mesh(bm, mtype, **props):
    """Run one modifier on a bmesh through a temporary object; returns a new bmesh."""
    me = bpy.data.meshes.new("tmp")
    bm.to_mesh(me)
    ob = bpy.data.objects.new("tmp", me)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new("m", mtype)
    for k, v in props.items():
        setattr(mod, k, v)
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me2 = bpy.data.meshes.new_from_object(ev)
    out = bmesh.new()
    out.from_mesh(me2)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    bpy.data.meshes.remove(me2)
    return out


def remesh(bm, voxel, smooth=3, factor=0.5):
    out = apply_modifier_mesh(bm, "REMESH", mode="VOXEL", voxel_size=voxel, adaptivity=0.0)
    for _ in range(smooth):
        bmesh.ops.smooth_vert(out, verts=out.verts[:], factor=factor, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    out.normal_update()
    return out


def shrink_group(g, ratio):
    """Collapse-decimate a finished group; keeps colours, weights, materials and UVs.
    Detail smaller than ~1 game pixel is lost first, which is the point."""
    n_before = len(g.bm.faces)
    weighted = sum(1 for v in g.bm.verts if v[g.dl])
    out = apply_modifier_mesh(g.bm, "DECIMATE", decimate_type="COLLAPSE", ratio=ratio)
    g.bm.free()
    g.bm = out
    g.col = out.verts.layers.float_color.get("Col")
    g.dl = out.verts.layers.deform.verify()
    if g.uv is not None:
        g.uv = out.loops.layers.uv.get("UVMap")
    for f in out.faces:
        f.smooth = True
    lost = sum(1 for v in out.verts if not v[g.dl])
    if weighted and lost:
        raise RuntimeError(f"{g.name}: decimate dropped skin weights on {lost} verts")
    print(f"  shrink {g.name}: {n_before} -> {len(out.faces)} faces")


def decimate(bm, faces):
    n = len(bm.faces)
    if n <= faces:
        return bm
    return apply_modifier_mesh(bm, "DECIMATE", decimate_type="COLLAPSE", ratio=faces / n)


def build_body():
    bm = bmesh.new()
    rings = [ring_pts(V(0, cy, z), V(1, 0, 0), V(0, 1, 0), rx, ry, 48, power=2.25) for z, rx, ry, cy in TORSO]
    skin_rings(bm, rings, True, True)
    for n, s in SIDES:
        # The yoke: canvas sloping from under the corselet out over the shoulder.
        loft_limb(bm, V(s * 0.07, 0.0, 1.105), J["sh" + n], [(0.0, 0.098, 0.084), (0.6, 0.090, 0.082), (1.0, 0.080, 0.080)])
        loft_limb(bm, J["sh" + n], J["el" + n], UPPER)
        loft_limb(bm, J["el" + n], J["wr" + n], FORE)
        loft_limb(bm, J["hip" + n], J["kn" + n], THIGH)
        loft_limb(bm, J["kn" + n], J["an" + n], SHIN)
    body = remesh(bm, BODY_VOXEL, smooth=4, factor=0.55)
    bm.free()
    body.normal_update()
    for v in body.verts:
        d, _ = body_detail(v.co)
        v.co += v.normal * d
    for _ in range(1):
        bmesh.ops.smooth_vert(body, verts=body.verts[:], factor=0.25, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    body.normal_update()
    body = decimate(body, BODY_FACES)
    bmesh.ops.recalc_face_normals(body, faces=body.faces[:])
    body.normal_update()
    return body


# =============================================================================
# Armature and skin weights
# =============================================================================
def build_armature():
    data = bpy.data.armatures.new("KestrelRig")
    arm = bpy.data.objects.new("KestrelRig", data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = data.edit_bones
    for name, head, tail, parent in BONES:
        b = eb.new(name)
        b.head, b.tail, b.roll = head, tail, 0.0
        if parent:
            b.parent = eb[parent]
        b.use_connect = False
        b.use_deform = name in BODY_DEFORM
    g = eb.new("GuardL")
    g.head, g.tail = GUARD_HINGE, GUARD_HINGE + (J["wrL"] - J["elL"]).normalized() * 0.12
    g.parent = eb["ForeL"]
    g.use_deform = False
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def heat_weights(body_bm, arm):
    """Blender's bone-heat weights for the suit (with a distance fallback)."""
    me = bpy.data.meshes.new("BodyHeat")
    body_bm.to_mesh(me)
    ob = bpy.data.objects.new("BodyHeat", me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    try:
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    except Exception as exc:  # noqa: BLE001
        print("HEAT FAILED", exc)
    names = {g.index: g.name for g in ob.vertex_groups}
    out = []
    for v in me.vertices:
        w = {}
        for g in v.groups:
            nm = names.get(g.group)
            if nm and g.weight > 1e-4:
                w[nm] = w.get(nm, 0.0) + g.weight
        out.append(w)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    # Fallback for anything heat missed, and tidy-up.
    fixed = 0
    for i, v in enumerate(body_bm.verts):
        w = out[i]
        if sum(w.values()) < 0.05:
            w = distance_weights(v.co)
            fixed += 1
        # The suit's neck sits under the corselet: it follows the chest, not the helmet.
        if "Head" in w:
            w["Chest"] = w.get("Chest", 0.0) + w.pop("Head")
        out[i] = norm_top4(w)
    print(f"BODY WEIGHTS: {len(out)} verts, {fixed} used the distance fallback")
    return out


BONE_OF_SEG = {"torso": None}
for _n, _s in SIDES:
    BONE_OF_SEG.update({"upper" + _n: "Arm" + _n, "fore" + _n: "Fore" + _n, "hand" + _n: "Hand" + _n,
                        "thigh" + _n: "Leg" + _n, "shin" + _n: "Shin" + _n, "foot" + _n: "Foot" + _n})


def distance_weights(p):
    name, t, _, _ = limb_coord(p)
    b = BONE_OF_SEG.get(name)
    if b is None:
        z = p.z
        if z < 0.70:
            return {"Hips": 1.0}
        if z < 0.86:
            k = sstep(0.70, 0.86, z)
            return {"Hips": 1 - k, "Spine": k}
        k = sstep(0.86, 1.0, z)
        return {"Spine": 1 - k, "Chest": k}
    return {b: 1.0}


def norm_top4(w):
    items = sorted(w.items(), key=lambda kv: -kv[1])[:4]
    s = sum(x for _, x in items)
    if s <= 0:
        return {"Chest": 1.0}
    return {k: x / s for k, x in items if x / s > 0.002}


class WeightSource:
    def __init__(self, bm, weights):
        self.kd = KDTree(len(bm.verts))
        for i, v in enumerate(bm.verts):
            self.kd.insert(v.co, i)
        self.kd.balance()
        self.w = weights

    def at(self, p, k=5):
        acc_w = {}
        tot = 0.0
        for co, i, d in self.kd.find_n(p, k):
            f = 1.0 / (d * d + 1e-6)
            tot += f
            for b, x in self.w[i].items():
                acc_w[b] = acc_w.get(b, 0.0) + x * f
        return norm_top4({b: x / tot for b, x in acc_w.items()})


# =============================================================================
# Face texture, materials
# =============================================================================
FACE_PX = 0.00186  # metres on the head for one pixel of the painting
FACE_CROP = 92.0  # half the crop, in the painting's pixels


def build_face_image():
    """His painted face, cropped round its middle, with the eyes a touch larger so they read when he is small."""
    src = bpy.data.images.load(REF_IMG)
    w, h = src.size
    px = np.empty(w * h * 4, dtype=np.float32)
    src.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    k = w / 896.0
    cx, cy = 452.0 * k, h - 232.0 * k
    N = 512
    g = np.linspace(-FACE_CROP, FACE_CROP, N)
    X, Y = np.meshgrid(g, g)
    for ex, ey in ((-34.0, 2.0), (32.0, 2.0)):
        dx, dy = X - ex, Y - ey
        near = np.exp(-(dx * dx + dy * dy) / (2 * 15.0 ** 2))
        X, Y = X - dx * near * 0.24, Y - dy * near * 0.24
    X, Y = cx + X * k, cy + Y * k
    x0 = np.clip(np.floor(X).astype(int), 0, w - 2)
    y0 = np.clip(np.floor(Y).astype(int), 0, h - 2)
    fx = (X - x0)[..., None]
    fy = (Y - y0)[..., None]
    c = (px[y0, x0] * (1 - fx) * (1 - fy) + px[y0, x0 + 1] * fx * (1 - fy)
         + px[y0 + 1, x0] * (1 - fx) * fy + px[y0 + 1, x0 + 1] * fx * fy)
    # The sea light is cool, so his skin starts warmer than it was painted.
    grey = c[..., :3].mean(axis=2, keepdims=True)
    c[..., :3] = np.clip((grey + (c[..., :3] - grey) * 1.38) * np.array([0.98, 0.93, 0.90], np.float32), 0, 1)
    c[..., 3] = 1.0
    img = bpy.data.images.new("KestrelFaceTex", width=N, height=N, alpha=False)
    img.pixels.foreach_set(c.astype(np.float32).ravel())
    img.pack()
    bpy.data.images.remove(src)
    return img


MATS = {}


def material(kind, face_img=None):
    if kind in MATS:
        return MATS[kind]
    spec = KINDS[kind]
    mat = bpy.data.materials.new("K_" + kind)
    try:
        mat.use_nodes = True
    except Exception:  # noqa: BLE001
        pass
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if kind == "face":
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = face_img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        ca = nt.nodes.new("ShaderNodeVertexColor")
        ca.layer_name = "Col"
        nt.links.new(ca.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = spec.get("rough", 0.6)
    bsdf.inputs["Metallic"].default_value = spec.get("metal", 0.0)
    if "emit" in spec:
        bsdf.inputs["Emission Color"].default_value = (*spec["emit"], 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.0
    MATS[kind] = mat
    return mat


# =============================================================================
# Painting: watercolour mottling, worn edges, patina, grime
# =============================================================================
def curvature(bm):
    cur = [0.0] * len(bm.verts)
    for v in bm.verts:
        s, n = 0.0, 0
        for e in v.link_edges:
            d = e.other_vert(v).co - v.co
            L = d.length
            if L > 1e-7:
                s += v.normal.dot(d) / L
                n += 1
        cur[v.index] = s / n if n else 0.0
    return cur


def paint(bm, pal, seamf=None):
    bm.verts.index_update()
    base = hex_srgb(PAL[pal])
    mot, scale, cav, edge, fx = LOOK.get(pal, (0.05, 10.0, 0.25, 0.10, None))
    cur = curvature(bm)
    verd = hex_srgb("#6F8F70")
    tarn = hex_srgb("#6E4526")
    out = []
    for v in bm.verts:
        p = v.co
        n1 = nz(p, scale)
        n2 = nz(p, scale * 3.3, (3.1, 1.7, 7.3))
        m = 1.0 + mot * (0.65 * n1 + 0.35 * n2)
        c = [ch * m for ch in base]
        k = cur[v.index]
        conc = clamp(k * 7.0)
        conv = clamp(-k * 7.0)
        c = [ch * (1.0 - cav * conc) + edge * conv * (1.0 - ch) * 0.8 for ch in c]
        if fx == "patina":
            pv = clamp(conc * 1.6 * (0.5 + 0.5 * nz(p, 22.0, (9, 2, 4))) + max(0.0, nz(p, 6.0, (1, 8, 2)) - 0.45) * 0.9)
            c = [lerp(ch, vc, pv * 0.28) for ch, vc in zip(c, verd)]
            tv = clamp((nz(p, 5.0, (7, 3, 3)) + 0.35 * nz(p, 15.0, (2, 9, 1)) + 0.02) * 3.0)
            c = [lerp(ch, vc, tv * 0.50) for ch, vc in zip(c, tarn)]
        elif fx == "suit":
            grime = sstep(0.42, 0.10, p.z) * 0.18 + max(0.0, nz(p, 5.0, (2, 2, 2)) - 0.08) * 0.90
            c = [ch * (1.0 - grime) + g * grime * 0.6 for ch, g in zip(c, (0.42, 0.36, 0.26))]
            if seamf is not None:
                s = seamf[v.index]
                c = [ch * (1.0 - 0.38 * s) for ch in c]
        elif fx == "wear":
            scuff = max(0.0, nz(p, 18.0, (4, 4, 1)) - 0.35) * 0.35 + conv * 0.12
            c = [ch + (1.0 - ch) * scuff * 0.45 for ch in c]
        out.append(tuple(clamp(ch) for ch in c))
    return out


# =============================================================================
# Final groups: one mesh object per group, built straight from bmesh data
# =============================================================================
class Group:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.col = self.bm.verts.layers.float_color.new("Col")
        self.dl = self.bm.verts.layers.deform.verify()
        self.uv = None
        self.kinds = []

    def add(self, src, kind, colors, weights, uv_layer=None):
        if kind not in self.kinds:
            self.kinds.append(kind)
        mi = self.kinds.index(kind)
        src.verts.index_update()
        vmap = []
        for v in src.verts:
            nv = self.bm.verts.new(v.co)
            c = colors[v.index]
            nv[self.col] = (to_lin(c[0]), to_lin(c[1]), to_lin(c[2]), 1.0)
            for b, w in weights[v.index].items():
                nv[self.dl][BONE_NAMES.index(b)] = w
            vmap.append(nv)
        if uv_layer is not None and self.uv is None:
            self.uv = self.bm.loops.layers.uv.new("UVMap")
        for f in src.faces:
            try:
                nf = self.bm.faces.new([vmap[v.index] for v in f.verts])
            except ValueError:
                continue
            nf.material_index = mi
            # Always smooth: remesh/decimate output comes back flat, which split every
            # face into its own vertices on export (2x size, faceted shading).
            # Creases that should stay hard are marked on edges below.
            nf.smooth = True
            if uv_layer is not None:
                for l_src, l_dst in zip(f.loops, nf.loops):
                    l_dst[self.uv].uv = l_src[uv_layer].uv
        for e in src.edges:
            if not e.smooth:
                ne = self.bm.edges.get((vmap[e.verts[0].index], vmap[e.verts[1].index]))
                if ne:
                    ne.smooth = False


def finish_part(bm, hard):
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f in bm.faces:
        f.smooth = True
    if hard:
        for e in bm.edges:
            if len(e.link_faces) == 2:
                a, b = e.link_faces
                if a.normal.angle(b.normal, 0.0) > math.radians(38):
                    e.smooth = False
    bm.normal_update()


def bake_ao(group_bm, occluder_bms, rays, dist=0.11, strength=0.85):
    verts, polys = [], []
    for obm in occluder_bms:
        off = len(verts)
        obm.verts.index_update()
        verts += [v.co.copy() for v in obm.verts]
        polys += [[off + v.index for v in f.verts] for f in obm.faces]
    bvh = BVHTree.FromPolygons(verts, polys, all_triangles=False)
    dirs = []
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(rays):
        z = math.sqrt(1 - (i + 0.5) / rays)  # cosine-weighted
        r = math.sqrt(max(0.0, 1 - z * z))
        a = i * golden
        dirs.append((math.cos(a) * r, math.sin(a) * r, z))
    col = group_bm.verts.layers.float_color.get("Col")
    group_bm.normal_update()
    for v in group_bm.verts:
        n = v.normal
        if n.length < 0.5:
            continue
        x, y, _ = basis(n)
        o = v.co + n * 0.0016
        occ = 0.0
        for dx, dy, dz in dirs:
            d = x * dx + y * dy + n * dz
            hit = bvh.ray_cast(o, d, dist)
            if hit[0] is not None:
                occ += 1.0 - (hit[3] / dist) ** 0.7
        ao = 1.0 - strength * occ / rays
        ao = ao * ao * 0.35 + ao * 0.65
        c = v[col]
        v[col] = (c[0] * ao, c[1] * ao, c[2] * ao, 1.0)


# =============================================================================
# Surface projection helpers (straps, pads, pockets)
# =============================================================================
class Surface:
    def __init__(self, bms):
        verts, polys = [], []
        for bm in bms:
            off = len(verts)
            bm.verts.index_update()
            verts += [v.co.copy() for v in bm.verts]
            polys += [[off + v.index for v in f.verts] for f in bm.faces]
        self.bvh = BVHTree.FromPolygons(verts, polys, all_triangles=False)

    def nearest(self, p):
        loc, n, _, _ = self.bvh.find_nearest(Vector(p))
        return loc, n

    def ray(self, o, d, far=1.0):
        loc, n, _, _ = self.bvh.ray_cast(Vector(o), Vector(d).normalized(), far)
        return loc, n


def project_path(surf, pts, off, step=0.006, closed=False, smooth=3, axis=None):
    P = resample(catmull(pts, 4, closed), step, closed)
    locs, nors = [], []
    for p in P:
        loc = None
        if axis is not None:
            a, b = axis
            ab = b - a
            q = a + ab * clamp((p - a).dot(ab) / ab.length_squared)
            loc, n = surf.ray(p, q - p, (q - p).length + 0.05)
        if loc is None:
            loc, n = surf.nearest(p)
        locs.append(loc)
        nors.append(n)
    for _ in range(smooth):
        m = len(locs)
        nl, nn = [], []
        for i in range(m):
            if not closed and (i == 0 or i == m - 1):
                nl.append(locs[i])
                nn.append(nors[i])
                continue
            a, b = (i - 1) % m, (i + 1) % m
            nl.append((locs[a] + locs[i] * 2 + locs[b]) / 4)
            nn.append((nors[a] + nors[i] * 2 + nors[b]).normalized())
        locs, nors = nl, nn
        if axis is None:
            locs = [surf.nearest(p)[0] for p in locs]
    return [l + n * off for l, n in zip(locs, nors)], nors


def strap(bm, surf, pts, width, thick, off=0.0015, closed=False, step=0.009, axis=None):
    P, N = project_path(surf, pts, off, step, closed, axis=axis)
    m = len(P)
    rings = []
    hw = width * 0.5
    for i in range(m):
        if closed:
            t = (P[(i + 1) % m] - P[i - 1]).normalized()
        else:
            t = (P[min(i + 1, m - 1)] - P[max(i - 1, 0)]).normalized()
        n = N[i]
        s = t.cross(n).normalized()
        p = P[i]
        rings.append([p - s * hw - n * 0.002, p + s * hw - n * 0.002, p + s * hw + n * thick * 0.7,
                      p + s * (hw * 0.86) + n * thick, p - s * (hw * 0.86) + n * thick, p - s * hw + n * thick * 0.7])
    skin_rings(bm, rings, not closed, not closed, closed=closed)
    return P, N


def patch(bm, surf, center, xa, ya, w, h, bulge, off, thick, nx=12, ny=12, toward=None, power=3.0):
    """A pad/pocket conforming to the surface: rays toward the surface from `center - toward`."""
    toward = Vector(toward).normalized()
    grid = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            u = (i / nx) * 2 - 1
            v = (j / ny) * 2 - 1
            r = (abs(u) ** power + abs(v) ** power) ** (1.0 / power)
            k = 1.0 / max(1.0, r)
            u, v = u * k, v * k
            rr = min(1.0, r)
            o = center + xa * (u * w) + ya * (v * h) - toward * 0.25
            loc, n = surf.ray(o, toward, 0.6)
            if loc is None:
                loc, n = surf.nearest(o + toward * 0.25)
            row.append(loc + n * (off + bulge * (1 - rr * rr)))
        grid.append(row)
    outer = [[bm.verts.new(p) for p in row] for row in grid]
    for j in range(ny):
        for i in range(nx):
            bm.faces.new((outer[j][i], outer[j][i + 1], outer[j + 1][i + 1], outer[j + 1][i]))
    mine = set(sum(outer, []))
    faces = [f for f in bm.faces if all(v in mine for v in f.verts)]
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    solidify(bm, faces, thick)
    return grid


# =============================================================================
# Builders
# =============================================================================
GUARD_HINGE = None  # set in build()
CORE = "core"


def cors_pt(u, a):
    """Corselet (brass breastplate) surface: u 0 at the neck, 1 at the rim."""
    ca, sa = math.cos(a), math.sin(a)
    rx = lerp(0.140, 0.226, u)
    ry = lerp(0.128, 0.180, u)
    z_rim = 1.142 - 0.142 * (1.0 - abs(ca) ** 2.8)  # a round bib
    z = lerp(1.192, z_rim, u ** 1.25)
    bul = 0.014 * math.sin(math.pi * clamp(u))
    return V(ca * (rx + bul), sa * (ry + bul) + 0.004, z)


def cors_normal(u, a):
    p = cors_pt(u, a)
    du = cors_pt(u + 0.01, a) - p
    da = cors_pt(u, a + 0.01) - p
    n = da.cross(du).normalized()
    if n.dot(V(p.x, p.y, 0)) < 0:
        n = -n
    return n


def build_corselet():
    bm = acc(CORE, "brass", bind=("rigid", "Chest"))
    segs, nu = 56, 12
    rings = [[cors_pt(i / nu, k / segs * math.tau) for k in range(segs)] for i in range(nu + 1)]
    rows = skin_rings(bm, rings, False, False)
    faces = list({f for row in rows for v in row for f in v.link_faces})
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    solidify(bm, faces, 0.014)
    hi = acc(CORE, "brass_hi", "brass", ("rigid", "Chest"))
    dk = acc(CORE, "brass_dk", bind=("rigid", "Chest"))
    # Rolled rim and neck flange
    rim = [cors_pt(1.0, k / 72 * math.tau) + cors_normal(1.0, k / 72 * math.tau) * 0.002 for k in range(72)]
    tube(hi, rim, 0.0110, 10, closed=True)
    torus(hi, frame(V(0, 0.004, 1.192), V(0, 0, 1)), 0.142, 0.015, 48, 10, scale=(1.0, 0.92))
    torus(dk, frame(V(0, 0.004, 1.214), V(0, 0, 1)), 0.150, 0.010, 48, 8, scale=(1.0, 0.92))
    # Bolts round the rim (hex nuts), studs on the neck ring
    for k in range(16):
        a = k / 16 * math.tau + math.pi / 16
        p = cors_pt(0.86, a)
        hexnut(dk, p, cors_normal(0.86, a), 0.0110, 0.008)
    for k in range(8):
        a = k / 8 * math.tau + math.pi / 8
        p = V(math.cos(a) * 0.150, math.sin(a) * 0.138 + 0.004, 1.200)
        hexnut(hi, p, V(math.cos(a), math.sin(a), 0.35).normalized(), 0.008, 0.008)
    # Two big chest bosses and the nameplate
    for sx in (-1, 1):
        a = -math.pi / 2 + sx * 0.42
        p = cors_pt(0.55, a)
        n = cors_normal(0.55, a)
        lathe(hi, frame(p, n), [(0.0, 0.0), (0.024, 0.0), (0.025, 0.006), (0.019, 0.013), (0.0, 0.016)], 20)
        lathe(dk, frame(p, n), [(0.028, -0.001), (0.031, 0.002), (0.028, 0.005)], 20, closed_profile=True)
    a = -math.pi / 2
    p = cors_pt(0.80, a)
    n = cors_normal(0.80, a)
    M = frame(p + n * 0.004, n, V(1, 0, 0))
    rbox(dk, M, 0.090, 0.034, 0.008, 0.004, 2)
    for sx in (-1, 1):
        dome_rivet(hi, p + n * 0.0085 + V(sx * 0.036, 0, 0), n, 0.0042)
    # Chest regulator port where the breathing hose starts
    a = -math.pi / 2 - 0.62
    p = cors_pt(0.66, a)
    n = cors_normal(0.66, a)
    lathe(hi, frame(p, n), [(0.0, 0.0), (0.022, 0.0), (0.022, 0.012), (0.016, 0.016), (0.016, 0.026), (0.0, 0.026)], 18)
    hexnut(dk, p + n * 0.012, n, 0.019, 0.006)
    return p + n * 0.026, n


def build_helmet():
    HC = V(0.0, 0.012, 1.420)
    R = 0.243
    phi0 = PORT
    b = acc(CORE, "brass", bind=("rigid", "Head"))
    hi = acc(CORE, "brass_hi", bind=("rigid", "Head"))
    ring = acc(CORE, "brass_hi", "brass", ("rigid", "Head"))
    dk = acc(CORE, "brass_dk", bind=("rigid", "Head"))
    # Dome: revolve around the front axis (-Y) with a real porthole hole and wall thickness.
    segs, nr = 48, 22
    outer, inner = [], []
    for i in range(nr + 1):
        phi = phi0 + (i / nr) * (math.pi - 0.03 - phi0)
        so, coz = math.sin(phi), math.cos(phi)
        ro, ri = [], []
        for k in range(segs):
            th = k / segs * math.tau
            dx, dz, dy = so * math.cos(th), so * math.sin(th), -coz
            ro.append(HC + V(dx * R, dy * R * 0.97, dz * R * 0.985))
            ri.append(HC + V(dx * (R - 0.016), dy * (R - 0.016) * 0.97, dz * (R - 0.016) * 0.985))
        outer.append(ro)
        inner.append(ri)
    o_rows = skin_rings(b, outer, False, HC + V(0, R * 0.97, 0))
    i_rows = skin_rings(b, inner, False, HC + V(0, (R - 0.016) * 0.97, 0))
    for k in range(segs):
        j = (k + 1) % segs
        b.faces.new((o_rows[0][k], o_rows[0][j], i_rows[0][j], i_rows[0][k]))
    hole_r = R * math.sin(phi0)
    front_y = HC.y - R * math.cos(phi0) * 0.97
    F = V(0, -1, 0)
    # Porthole bezel: a stepped lathe ring, 12 bolts, hinge and wing-nut latch
    Mb = frame(V(HC.x, front_y + 0.004, HC.z), F, V(1, 0, 0))
    lathe(ring, Mb, [(hole_r - 0.012, 0.0), (hole_r - 0.012, 0.016), (hole_r - 0.004, 0.024), (hole_r + 0.030, 0.024),
                   (hole_r + 0.042, 0.014), (hole_r + 0.044, -0.004), (hole_r + 0.034, -0.018), (hole_r - 0.004, -0.010)],
          72, closed_profile=True)
    torus(dk, Mb @ Matrix.Translation(V(0, 0, 0.018)), hole_r - 0.010, 0.0045, 64, 8)
    for k in range(12):
        a = k / 12 * math.tau + math.pi / 12
        p = Mb @ V(math.cos(a) * (hole_r + 0.016), math.sin(a) * (hole_r + 0.016), 0.024)
        hexnut(dk, p, F, 0.0068, 0.005)
    hp = Mb @ V(hole_r + 0.046, 0, 0.004)
    rbox(dk, frame(hp, F, V(1, 0, 0)), 0.026, 0.060, 0.028, 0.004)
    cyl(hi, frame(hp + V(0.006, -0.006, 0), V(0, 0, 1)), 0.0075, 0.084, 12)
    lp = Mb @ V(-(hole_r + 0.044), 0, 0.006)
    rbox(dk, frame(lp, F, V(1, 0, 0)), 0.020, 0.036, 0.024, 0.004)
    cyl(hi, frame(lp + V(-0.004, -0.018, 0), V(0, -1, 0)), 0.006, 0.020, 10)
    rbox(hi, frame(lp + V(-0.004, -0.030, 0), V(0, -1, 0), V(0, 0, 1)), 0.036, 0.010, 0.006, 0.003)
    # Dark interior behind the face, the face itself, and a glint on the glass
    cyl(acc(CORE, "interior", "dark", ("rigid", "Head")), frame(HC + V(0, 0.045, 0), F), 0.212, 0.012, 40)
    build_head(V(0.0, -0.028, HC.z - 0.004))
    glint = acc(CORE, "glint", "glint", ("rigid", "Head"))
    arc = [V(math.cos(a) * 0.140, front_y - 0.004, HC.z + math.sin(a) * 0.140) for a in np.linspace(math.radians(108), math.radians(158), 14)]
    tube(glint, arc, lambda t: 0.0014 + 0.0042 * math.sin(t * math.pi), 6)
    arc2 = [V(math.cos(a) * 0.121, front_y - 0.004, HC.z + math.sin(a) * 0.121) for a in np.linspace(math.radians(118), math.radians(136), 6)]
    tube(glint, arc2, lambda t: 0.001 + 0.0016 * math.sin(t * math.pi), 6)
    # Side ear-ports: boss, glass, cross bars
    glass = acc(CORE, "glass", "glass", ("rigid", "Head"))
    for sx in (-1, 1):
        n = V(sx, 0.05, 0.02).normalized()
        p = HC + V(n.x * R * 0.985, n.y * R * 0.97, n.z * R * 0.985)
        M = frame(p, n, V(0, 0, 1))
        lathe(ring, M, [(0.040, -0.012), (0.066, -0.006), (0.070, 0.010), (0.062, 0.026), (0.044, 0.026), (0.040, 0.014)], 40, closed_profile=True)
        cyl(glass, M @ Matrix.Translation(V(0, 0, 0.012)), 0.042, 0.006, 32)
        rbox(dk, M @ Matrix.Translation(V(0, 0, 0.022)), 0.090, 0.010, 0.008, 0.003)
        rbox(dk, M @ Matrix.Translation(V(0, 0, 0.022)), 0.010, 0.090, 0.008, 0.003)
        for k in range(6):
            a = k / 6 * math.tau
            hexnut(dk, M @ V(math.cos(a) * 0.056, math.sin(a) * 0.056, 0.026), n, 0.005, 0.004)
    # Forehead lamp on a bracket
    lampd = V(0, -0.55, 0.835).normalized()
    p = HC + V(0, lampd.y * R * 0.97, lampd.z * R * 0.985)
    rbox(dk, frame(p + lampd * 0.010, lampd, V(1, 0, 0)), 0.050, 0.030, 0.020, 0.004)
    lampax = V(0, -1, -0.12).normalized()
    Ml = frame(p + lampd * 0.040 + V(0, -0.010, 0), lampax, V(1, 0, 0))
    lathe(ring, Ml, [(0.0, -0.040), (0.030, -0.040), (0.034, -0.030), (0.034, 0.010), (0.040, 0.020), (0.040, 0.030), (0.033, 0.030), (0.0, 0.020)], 32)
    sphere(acc(CORE, "lamp", "lamp", ("rigid", "Head")), Ml @ Matrix.Translation(V(0, 0, 0.022)) @ Matrix.Diagonal((0.031, 0.031, 0.012, 1)), 1.0, 20, 10)
    torus(dk, Ml @ Matrix.Translation(V(0, 0, 0.031)), 0.036, 0.004, 32, 6)
    # Exhaust valve (right) and the air inlet gooseneck at the back
    vd = V(0.78, -0.42, -0.42).normalized()
    p = HC + V(vd.x * R * 0.985, vd.y * R * 0.97, vd.z * R * 0.985)
    Mv = frame(p, vd)
    lathe(hi, Mv, [(0.0, -0.01), (0.020, -0.01), (0.020, 0.022), (0.026, 0.026), (0.026, 0.036), (0.0, 0.040)], 18)
    rbox(dk, Mv @ Matrix.Translation(V(0, 0, 0.044)), 0.040, 0.008, 0.008, 0.003)
    gd = V(0.0, 0.92, -0.38).normalized()
    p = HC + V(0, gd.y * R * 0.97, gd.z * R * 0.985)
    goose = catmull([p - gd * 0.01, p + gd * 0.035, p + gd * 0.05 + V(0, 0.02, -0.04), p + V(0, 0.075, -0.10)], 5)
    tube(hi, goose, 0.019, 16)
    hexnut(dk, goose[-1] + V(0, 0.0, -0.004), V(0, 0.2, -1).normalized(), 0.023, 0.012)
    # Helmet neck ring that seats on the corselet
    lathe(dk, frame(V(0, 0.010, 1.205), V(0, 0, 1)), [(0.158, 0.0), (0.172, 0.004), (0.174, 0.030), (0.160, 0.040), (0.150, 0.036), (0.150, 0.004)], 64, closed_profile=True)
    for k in range(10):
        a = k / 10 * math.tau
        hexnut(hi, V(math.cos(a) * 0.173, math.sin(a) * 0.173 + 0.010, 1.222), V(math.cos(a), math.sin(a), 0), 0.006, 0.005)
    return HC, R, goose[-1]


FACE_PARTS = []


HEAD = V(0.136, 0.116, 0.143)  # half width, depth and height of his head


def head_y(x, z):
    """How far forward the face is at (x, z), measured from the head's centre."""
    jaw = 1.0 - 0.10 * clamp(-z / 0.14) ** 2
    q = 1.0 - (x / (HEAD.x * jaw)) ** 2 - (z / HEAD.z) ** 2
    y = HEAD.y * max(0.0, q) ** 0.42  # flatter in front than an egg
    y += 0.014 * math.exp(-((x / 0.017) ** 2 + ((z + 0.020) / 0.020) ** 2))  # nose
    for s in (-1, 1):
        y += 0.006 * math.exp(-(((x - s * 0.062) / 0.034) ** 2 + ((z + 0.045) / 0.032) ** 2))  # cheeks
        y -= 0.004 * math.exp(-(((x - s * 0.062) / 0.024) ** 2 + ((z - 0.004) / 0.020) ** 2))  # eyes
    return -y


def build_head(c):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rings, segs = 26, 60

    def pt(t, a):
        # Rings out from the nose; the last ones run round to the ears.
        x, z = math.cos(a) * t, math.sin(a) * t
        jaw = 1.0 - 0.10 * clamp(-z * HEAD.z / 0.14) ** 2
        px, pz = x * HEAD.x * jaw, z * HEAD.z
        return V(px, head_y(px, pz), pz)

    mid = bm.verts.new(c + V(0, head_y(0, 0), 0))
    rows = [[bm.verts.new(c + pt(math.sin(ri / rings * math.pi / 2), si / segs * math.tau)) for si in range(segs)]
            for ri in range(1, rings + 1)]
    back = [bm.verts.new(v.co + V(0, 0.050, 0)) for v in rows[-1]]
    rows.append(back)

    def uv_of(v):
        # Slightly squeezed toward the edges, so the sides of his head are cheek and not the helmet behind it.
        x, z = v.co.x - c.x, v.co.z - c.z
        u = x / FACE_PX * (1.0 - 0.20 * (x / HEAD.x) ** 2)
        w = z / FACE_PX * (1.0 - 0.16 * (z / HEAD.z) ** 2)
        return clamp(0.5 + u / (2 * FACE_CROP)), clamp(0.5 + w / (2 * FACE_CROP))

    for si in range(segs):
        bm.faces.new((mid, rows[0][si], rows[0][(si + 1) % segs]))
    for ri in range(len(rows) - 1):
        for si in range(segs):
            sn = (si + 1) % segs
            bm.faces.new((rows[ri][si], rows[ri + 1][si], rows[ri + 1][sn], rows[ri][sn]))
    for f in bm.faces:
        f.smooth = True
        f.normal_update()
        if f.normal.dot(f.calc_center_median() - (c + V(0, 0.02, 0))) < 0:
            f.normal_flip()
        for lp in f.loops:
            lp[uv].uv = uv_of(lp.vert)
    bm.normal_update()
    FACE_PARTS.append(bm)

    bind = ("rigid", "Head")
    skin = acc("Kestrel_Face", "skin", bind=bind)
    hair = acc("Kestrel_Face", "hair", bind=bind)
    light = acc("Kestrel_Face", "hair_hi", bind=bind)
    for s in (-1, 1):
        sphere(skin, Matrix.Translation(c + V(s * 0.131, -0.004, -0.012)) @ Matrix.Rotation(s * 0.5, 4, "Z") @ Matrix.Diagonal((0.013, 0.023, 0.032, 1)), 1.0, 14, 10)
    # The mass of his hair, then a swept fringe and side locks over it.
    sphere(hair, Matrix.Translation(c + V(0, 0.032, 0.022)) @ Matrix.Diagonal((0.145, 0.132, 0.152, 1)), 1.0, 28, 18)

    def lock(bm_, x0, x1, z1, r, lift=0.010, z0=0.142):
        top = c + V(x0, -0.055, z0)
        tip = c + V(x1, head_y(clamp(x1, -0.118, 0.118), z1) - 0.004, z1)
        midp = V(lerp(top.x, tip.x, 0.45), min(top.y, tip.y) - lift, lerp(top.z, tip.z, 0.38) + 0.010)
        path = resample(catmull([top, midp, tip], 8), 0.006)
        tube(bm_, path, lambda t: r * (0.55 + 0.75 * t * (1 - t) * 2.0) * (1.0 - t ** 3) + 0.0012, 8, up_hint=V(0, -1, 0), flat=1.0)

    for k, (x0, x1, z1, r) in enumerate((
            # Parted over his left eye and swept across, as painted: long locks one way, short ones the other.
            (0.046, -0.112, 0.030, 0.024), (0.050, -0.088, 0.062, 0.027), (0.052, -0.052, 0.078, 0.027),
            (0.054, -0.012, 0.070, 0.025), (0.056, 0.026, 0.086, 0.023), (0.050, 0.066, 0.074, 0.024),
            (0.050, 0.098, 0.058, 0.025), (0.052, 0.118, 0.022, 0.022))):
        lock(light if k in (1, 3, 6) else hair, x0, x1, z1, r, 0.016 if k % 2 else 0.009)
    for s in (-1, 1):
        lock(hair, s * 0.095, s * 0.124, -0.022, 0.016, 0.004, 0.105)
    glint = acc(CORE, "glint", "glint", bind)
    for x in (-0.057, 0.064):
        sphere(glint, Matrix.Translation(c + V(x + 0.004, head_y(x, 0.010) - 0.0015, 0.011)), 0.0046, 8, 6)


def build_hose(start, start_n, end):
    """Corrugated breathing hose from the chest regulator over the near (left) shoulder to the back."""
    b = acc(CORE, "rubber", "rubber", ("rigid", "Chest"))
    ctrl = [start, start + start_n * 0.02 + V(-0.03, 0, 0.03), V(-0.165, -0.150, 1.150), V(-0.215, -0.060, 1.215),
            V(-0.222, 0.050, 1.215), V(-0.185, 0.165, 1.175), V(-0.105, 0.250, 1.160), end + V(-0.03, 0.03, 0.01), end]
    pts = resample(catmull(ctrl, 8), 0.005)
    L = len(pts)
    tube(b, pts, lambda t: 0.0128 + 0.0016 * math.cos(t * L * 1.9) * (1 if 0.05 < t < 0.95 else 0), 10)
    dk = acc(CORE, "brass_hi", bind=("rigid", "Chest"))
    for p, q in ((pts[0], pts[3]), (pts[-1], pts[-4])):
        d = (q - p).normalized()
        cyl(dk, frame(p + d * 0.008, d), 0.0165, 0.018, 16)


def glove_frame(n, s):
    el, wr = J["el" + n], J["wr" + n]
    d = (wr - el).normalized()
    hand_dir = (J["hand" + n] - wr).normalized()
    inward = V(-s, 0.0, 0.0)
    pn = inward * 0.9 + V(0, 0.28, 0)
    pn = (pn - hand_dir * pn.dot(hand_dir)).normalized()
    side = hand_dir.cross(pn)
    if side.y > 0:
        side = -side
    return el, wr, d, hand_dir, pn, side


def build_glove(n, s):
    el, wr, d, hd, pn, side = glove_frame(n, s)
    _, u, w = limb_axes(el, wr)
    bm = bmesh.new()
    prof = [(0.270, 0.079, 0.076), (0.36, 0.078, 0.074), (0.50, 0.069, 0.065), (0.70, 0.057, 0.052),
            (0.88, 0.050, 0.045), (1.00, 0.047, 0.042), (1.07, 0.046, 0.040)]
    skin_rings(bm, [ring_pts(el + (wr - el) * t, w, u, rs, rf, 32) for t, rs, rf in prof], True, True)
    tube(bm, ring_pts(el + (wr - el) * 0.345, w, u, 0.079, 0.075, 40), 0.0062, 8, closed=True, up_hint=d)
    O = wr + hd * 0.004
    curl_axis = hd.cross(pn)
    HS = 1.42  # chunky storybook gauntlets

    def P(a, bb, c):
        return O + hd * (a * HS) + side * (bb * HS) + pn * (c * HS)

    palm = [(-0.020, 0.030, 0.025), (0.006, 0.036, 0.023), (0.030, 0.044, 0.020), (0.060, 0.046, 0.018), (0.083, 0.044, 0.015)]
    skin_rings(bm, [ring_pts(P(a, 0, 0), side, pn, hw * HS, ht * HS, 28, power=2.6) for a, hw, ht in palm], True, True)
    for bb, flen, fr in ((0.031, 0.062, 0.0100), (0.011, 0.068, 0.0104), (-0.010, 0.065, 0.0100), (-0.029, 0.053, 0.0090)):
        flen, fr = flen * HS, fr * HS * 1.05
        pos = P(0.076, bb, -0.002)
        dv = hd.copy()
        pts = [pos.copy()]
        for cang, sl in zip((0.22, 0.36, 0.32), (flen * 0.42, flen * 0.32, flen * 0.26)):
            dv = (Matrix.Rotation(cang, 3, curl_axis) @ dv).normalized()
            pos = pos + dv * sl
            pts.append(pos.copy())
        pts = resample(catmull(pts, 4), 0.004)
        tube(bm, pts, lambda t, fr=fr: fr * (1.0 - 0.18 * t) * (1.0 + 0.10 * bump(t, 0.42, 0.06) + 0.08 * bump(t, 0.74, 0.05)), 12)
        sphere(bm, Matrix.Translation(pts[-1]), fr * 0.80, 12, 8)
    tb = P(0.022, 0.034, 0.010)
    td = (hd * 0.50 + side * 0.55 + pn * 0.62).normalized()
    t1 = tb + td * 0.030 * HS
    td2 = (td + hd * 0.45 + pn * 0.30 - side * 0.25).normalized()
    t2 = t1 + td2 * 0.026 * HS
    tp = resample(catmull([tb, t1, t2], 4), 0.004)
    tube(bm, tp, lambda t: 0.0128 * HS * (1.0 - 0.2 * t), 12)
    sphere(bm, Matrix.Translation(tp[-1]), 0.0102 * HS, 12, 8)
    sphere(bm, Matrix.Translation(P(0.034, 0.020, 0.012)) @ Matrix.Diagonal((0.024 * HS, 0.020 * HS, 0.013 * HS, 1)), 1.0, 16, 10)
    g = remesh(bm, HAND_VOXEL, smooth=3, factor=0.5)
    bm.free()
    g = decimate(g, 2600 if not FAST else 1200)
    bmesh.ops.recalc_face_normals(g, faces=g.faces[:])
    g.normal_update()
    return g


def build_boot(n, s):
    ax, ay = s * BOOT_X, 0.012
    bm = bmesh.new()
    shaft = [(0.272, 0.073, 0.076, 0.004), (0.262, 0.071, 0.074, 0.004), (0.220, 0.067, 0.071, 0.006),
             (0.170, 0.066, 0.072, 0.008), (0.120, 0.068, 0.078, 0.012), (0.075, 0.064, 0.080, 0.016)]
    skin_rings(bm, [ring_pts(V(ax, ay + cy, z), V(1, 0, 0), V(0, 1, 0), rx, ry, 36) for z, rx, ry, cy in shaft], True, True)
    secs = [(0.095, 0.050, 0.108, 0.032), (0.072, 0.062, 0.122, 0.022), (0.030, 0.070, 0.136, 0.020),
            (-0.010, 0.075, 0.137, 0.020), (-0.055, 0.083, 0.131, 0.020), (-0.100, 0.089, 0.122, 0.021),
            (-0.140, 0.085, 0.112, 0.024), (-0.172, 0.067, 0.097, 0.030), (-0.190, 0.038, 0.077, 0.042)]
    rings = []
    for y, hw, top, bot in secs:
        cz, hh = (top + bot) / 2, (top - bot) / 2
        rings.append(ring_pts(V(ax, ay + y, cz), V(1, 0, 0), V(0, 0, 1), hw, hh, 36, power=2.8))
    skin_rings(bm, rings, True, True)
    tube(bm, ring_pts(V(ax, ay + 0.004, 0.272), V(1, 0, 0), V(0, 1, 0), 0.074, 0.077, 40), 0.0058, 8, closed=True, up_hint=V(0, 0, 1))
    boot = remesh(bm, BOOT_VOXEL, smooth=3, factor=0.5)
    bm.free()
    boot = decimate(boot, 3200 if not FAST else 1400)
    bmesh.ops.recalc_face_normals(boot, faces=boot.faces[:])
    boot.normal_update()
    return boot, secs, (ax, ay)


def shell_from(src, keep, offset, thick):
    """Copy the faces of `src` passing keep(centroid) into a solid shell offset outward."""
    bm = src.copy()
    bm.normal_update()
    dead = [f for f in bm.faces if not keep(f.calc_center_median())]
    bmesh.ops.delete(bm, geom=dead, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.normal_update()
    for _ in range(4):
        bnd = [v for v in bm.verts if v.is_boundary]
        bmesh.ops.smooth_vert(bm, verts=bnd, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for v in bm.verts:
        v.co += v.normal * offset
    solidify(bm, bm.faces[:], thick)
    return bm


def sole_outline(secs, ax, ay, grow=0.006):
    right, left = [], []
    for y, hw, _, _ in secs:
        right.append(V(ax + hw + grow, ay + y, 0.0))
        left.append(V(ax - hw - grow, ay + y, 0.0))
    toe = V(ax, ay + secs[-1][0] - 0.012, 0.0)
    heel = V(ax, ay + secs[0][0] + 0.012, 0.0)
    loop = [heel] + right + [toe] + list(reversed(left))
    return resample(catmull(loop, 4, closed=True), 0.006, closed=True)


def extrude_outline(bm, loop, z0, z1, bevel=0.004):
    rows = [[bm.verts.new(V(p.x, p.y, z)) for p in loop] for z in (z0, z1)]
    n = len(loop)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((rows[0][i], rows[0][j], rows[1][j], rows[1][i]))
    bot = bm.faces.new(list(reversed(rows[0])))
    top = bm.faces.new(rows[1])
    edges = list({e for r in rows for v in r for e in v.link_edges if e.verts[0].co.z == e.verts[1].co.z})
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, offset_type="OFFSET", segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
    return bot, top


def boot_weights(p):
    k = 1.0 - sstep(0.105, 0.170, p.z)
    return norm_top4({"Foot" + ("L" if p.x < 0 else "R"): k, "Shin" + ("L" if p.x < 0 else "R"): 1 - k})


def glove_weight_fn(n):
    el, wr = J["el" + n], J["wr" + n]
    d = wr - el
    L2 = d.length_squared

    def fn(p):
        t = (p - el).dot(d) / L2
        k = sstep(0.93, 1.05, t)
        return norm_top4({"Hand" + n: k, "Fore" + n: 1 - k})
    return fn


def fin_weight_fn(n, ay):
    def fn(p):
        fwd = -(p.y - ay)
        k = sstep(0.24, 0.40, fwd)
        return norm_top4({"Fin" + n: k, "Foot" + n: 1 - k})
    return fn


# =============================================================================
# Main build
# =============================================================================
def build():
    global GUARD_HINGE
    bpy.ops.wm.read_factory_settings(use_empty=True)
    face_img = build_face_image()

    # Rivet guard hinge on the outer side of the near (left) forearm.
    _, u, w = limb_axes(J["elL"], J["wrL"])
    GUARD_HINGE = J["elL"] + (J["wrL"] - J["elL"]) * 0.21 + (-w if w.x > 0 else w) * 0.088
    arm = build_armature()

    print("BUILD: body")
    body = build_body()
    body_w = heat_weights(body, arm)
    body.verts.index_update()
    seamf = [body_detail(v.co)[1] for v in body.verts]
    body_cols = paint(body, "suit", seamf)
    wsrc = WeightSource(body, body_w)
    body_surf = Surface([body])

    print("BUILD: gloves, boots")
    gloves, boots = {}, {}
    for n, s in SIDES:
        gloves[n] = build_glove(n, s)
        boots[n] = build_boot(n, s)

    print("BUILD: helmet, corselet")
    hc, hr, inlet = build_helmet()
    reg_p, reg_n = build_corselet()
    build_hose(reg_p, reg_n, V(-0.040, 0.215, 1.130))
    fit = acc(CORE, "brass_hi", bind=("rigid", "Chest"))
    lathe(fit, frame(V(0.0, 0.192, 1.120), V(0, 1, 0.2).normalized()), [(0.0, 0.0), (0.040, 0.0), (0.040, 0.016), (0.026, 0.026), (0.0, 0.026)], 24)
    cyl(acc(CORE, "rubber", "rubber", ("rigid", "Chest")), frame(V(0.0, 0.205, 1.140), V(0, 0.4, 1).normalized()), 0.011, 0.07, 10)

    print("BUILD: harness, belt, pads")
    build_harness(body_surf, wsrc)
    build_knee_pads(body_surf)
    build_pockets(body_surf)
    build_boot_details(boots)
    build_watch()

    print("BUILD: gear")
    gsurf = {n: Surface([gloves[n]]) for n, _ in SIDES}
    build_gear(body_surf, gsurf, boots, hc, hr)

    # ------------------------------------------------------------------
    print("ASSEMBLE")
    sizes = sorted(((len(a.bm.verts), k[0], k[1], str(k[3])[:40]) for k, a in ACCS.items()), reverse=True)
    for s_ in sizes[:18]:
        print("  ACC", s_)
    groups = {}

    def group(name):
        if name not in groups:
            groups[name] = Group(name)
        return groups[name]

    core = group("Kestrel_Body")
    core.add(body, "cloth", body_cols, body_w)
    for n, s in SIDES:
        g = gloves[n]
        g.verts.index_update()
        fn = glove_weight_fn(n)
        core.add(g, "rubber", paint(g, "glove"), [fn(v.co) for v in g.verts])
        b, _, _ = boots[n]
        b.verts.index_update()
        core.add(b, "leather", paint(b, "boot"), [boot_weights(v.co) for v in b.verts])
    for fb in FACE_PARTS:
        fb.verts.index_update()
        group("Kestrel_Face").add(fb, "face", [(1.0, 1.0, 1.0)] * len(fb.verts), [{"Head": 1.0}] * len(fb.verts),
                                  uv_layer=fb.loops.layers.uv.active)
    for key, a in ACCS.items():
        bm = a.bm
        if not bm.verts:
            continue
        finish_part(bm, a.hard)
        bm.verts.index_update()
        cols = paint(bm, a.pal) if a.pal in LOOK else [hex_srgb(PAL[a.pal])] * len(bm.verts)
        kind, val = a.bind[0], a.bind[1] if len(a.bind) > 1 else None
        if kind == "rigid":
            ws = [{val: 1.0}] * len(bm.verts)
        elif kind == "transfer":
            ws = [wsrc.at(v.co) for v in bm.verts]
        elif kind == "at":
            w0 = wsrc.at(Vector(val))
            ws = [w0] * len(bm.verts)
        elif kind == "fn":
            ws = [val(v.co) for v in bm.verts]
        else:
            raise ValueError(a.bind)
        name = "Kestrel_Body" if a.group == CORE else a.group
        group(name).add(bm, a.kind, cols, ws)

    print("SHRINK")
    for name, g in groups.items():
        if name != "Kestrel_Face":
            shrink_group(g, SHRINK)

    print("AO")
    core_bms = [groups["Kestrel_Body"].bm]
    for name, g in groups.items():
        if name == "Kestrel_Body":
            bake_ao(g.bm, [g.bm], AO_RAYS)
        elif name == "Kestrel_Face":
            bake_ao(g.bm, core_bms + [g.bm], max(4, AO_RAYS // 2), dist=0.04, strength=0.45)
        else:
            bake_ao(g.bm, core_bms + [g.bm], AO_RAYS)

    print("OBJECTS")
    total_v = 0
    for name, g in groups.items():
        me = bpy.data.meshes.new(name)
        g.bm.normal_update()
        g.bm.to_mesh(me)
        total_v += len(me.vertices)
        print(f"  {name}: {len(me.vertices)} verts, {len(me.polygons)} faces")
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        for bn in BONE_NAMES:
            ob.vertex_groups.new(name=bn)
        for kind in g.kinds:
            me.materials.append(material(kind, face_img))
        if "Col" in me.color_attributes:
            me.color_attributes.active_color = me.color_attributes["Col"]
            try:
                me.color_attributes.render_color_index = me.color_attributes.active_color_index
            except Exception:  # noqa: BLE001
                pass
        ob.parent = arm
        mod = ob.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
    for b in arm.data.bones:
        b.use_deform = True
    print(f"MESH: {len(groups)} objects, {total_v} vertices")

    os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0  # no .blend1 backup next to the source
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT, export_format="GLB", export_yup=True, export_apply=False,
        export_skins=True, export_animations=False, export_materials="EXPORT",
        export_vertex_color="ACTIVE", export_all_vertex_colors=False,
        export_image_format="WEBP", export_image_quality=88,
    )
    before = os.path.getsize(GLB_OUT)
    compact_glb(GLB_OUT)
    print(f"SUCCESS -> {GLB_OUT} ({before / 1e6:.2f} MB -> {os.path.getsize(GLB_OUT) / 1e6:.2f} MB)")


def compact_glb(path):
    """Store normals as int8 and skin weights as uint8 (KHR_mesh_quantization): ~40% smaller."""
    import json
    import struct
    data = open(path, "rb").read()
    off, js, binb = 12, None, None
    while off < len(data):
        ln, typ = struct.unpack_from("<II", data, off)
        off += 8
        if typ == 0x4E4F534A:
            js = json.loads(data[off:off + ln])
        elif typ == 0x004E4942:
            binb = data[off:off + ln]
        off += ln
    acc_, bvs = js["accessors"], js["bufferViews"]
    CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
    usage = {}
    for m in js["meshes"]:
        for p in m["primitives"]:
            for k, i in p["attributes"].items():
                usage[i] = k
            if "indices" in p:
                usage[p["indices"]] = "INDICES"
    out = bytearray()
    views = []

    def add_view(raw, stride=None, target=None):
        while len(out) % 4:
            out.append(0)
        bv = {"buffer": 0, "byteOffset": len(out), "byteLength": len(raw)}
        if stride:
            bv["byteStride"] = stride
        if target:
            bv["target"] = target
        out.extend(raw)
        views.append(bv)
        return len(views) - 1

    def read(i):
        a = acc_[i]
        bv = bvs[a["bufferView"]]
        dt = np.dtype(CT[a["componentType"]])
        nc = NC[a["type"]]
        start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = bv.get("byteStride", dt.itemsize * nc)
        if stride == dt.itemsize * nc:
            return np.frombuffer(binb, dtype=dt, count=a["count"] * nc, offset=start).reshape(a["count"], nc).copy()
        rows = [np.frombuffer(binb, dtype=dt, count=nc, offset=start + r * stride) for r in range(a["count"])]
        return np.array(rows)

    for img in js.get("images", []):
        if "bufferView" in img:
            bv = bvs[img["bufferView"]]
            s = bv.get("byteOffset", 0)
            img["bufferView"] = add_view(binb[s:s + bv["byteLength"]])
    for i, a in enumerate(acc_):
        if "bufferView" not in a:
            continue
        arr = read(i)
        sem = usage.get(i, "")
        a["byteOffset"] = 0
        if sem == "NORMAL":
            q = np.clip(np.round(arr * 127.0), -127, 127).astype(np.int8)
            q4 = np.zeros((len(q), 4), np.int8)
            q4[:, :3] = q
            a.update(componentType=5120, normalized=True)
            a.pop("min", None)
            a.pop("max", None)
            a["bufferView"] = add_view(q4.tobytes(), stride=4, target=34962)
        elif sem.startswith("WEIGHTS"):
            f = arr.astype(np.float64)
            s = f.sum(1, keepdims=True)
            s[s == 0] = 1.0
            q = np.floor(f / s * 255.0 + 0.5).astype(np.int32)
            q[np.arange(len(q)), np.argmax(q, 1)] += 255 - q.sum(1)
            q = np.clip(q, 0, 255).astype(np.uint8)
            a.update(componentType=5121, normalized=True)
            a.pop("min", None)
            a.pop("max", None)
            a["bufferView"] = add_view(q.tobytes(), target=34962)
        elif sem.startswith("COLOR") and a["componentType"] == 5126:
            q = np.clip(np.round(arr * 255.0), 0, 255).astype(np.uint8)
            if q.shape[1] == 3:
                q = np.concatenate([q, np.full((len(q), 1), 255, np.uint8)], 1)
                a["type"] = "VEC4"
            a.update(componentType=5121, normalized=True)
            a.pop("min", None)
            a.pop("max", None)
            a["bufferView"] = add_view(q.tobytes(), target=34962)
        elif sem.startswith("JOINTS") and int(arr.max()) < 256:
            a["componentType"] = 5121
            a["bufferView"] = add_view(arr.astype(np.uint8).tobytes(), target=34962)
        elif sem == "INDICES":
            mx = int(arr.max()) if arr.size else 0
            dt = np.uint16 if mx < 65535 else np.uint32
            a["componentType"] = 5123 if dt is np.uint16 else 5125
            a["bufferView"] = add_view(arr.astype(dt).tobytes(), target=34963)
        else:
            a["bufferView"] = add_view(arr.tobytes(), target=34962 if sem else None)
    js["bufferViews"] = views
    js["buffers"] = [{"byteLength": len(out)}]
    for key in ("extensionsUsed", "extensionsRequired"):
        js[key] = sorted(set(js.get(key, [])) | {"KHR_mesh_quantization"})
    jb = json.dumps(js, separators=(",", ":")).encode()
    jb += b" " * ((4 - len(jb) % 4) % 4)
    while len(out) % 4:
        out.append(0)
    total = 12 + 8 + len(jb) + 8 + len(out)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(jb), 0x4E4F534A))
        fh.write(jb)
        fh.write(struct.pack("<II", len(out), 0x004E4942))
        fh.write(bytes(out))


# =============================================================================
# Harness, belt, pads, pockets, boot straps, watch
# =============================================================================
BELT_Z = 0.745


def build_harness(surf, wsrc):
    L = acc(CORE, "leather", bind=("transfer",))
    LD = acc(CORE, "leather_dk", bind=("transfer",))
    # Waist belt (closed loop)
    belt = []
    for k in range(24):
        a = k / 24 * math.tau
        rx, ry, cy = torso_radius(BELT_Z)
        belt.append(V(math.cos(a) * (rx + 0.03), math.sin(a) * (ry + 0.03) + cy, BELT_Z))
    BP, BN = strap(acc(CORE, "belt", bind=("transfer",)), surf, belt, 0.066, 0.014, closed=True, step=0.006)
    # Shoulder straps front and back, from under the corselet rim to the belt
    for sx in (-1, 1):
        x = sx * 0.092
        strap(L, surf, [V(x, -0.30, 1.06), V(x * 1.02, -0.30, 0.95), V(x * 1.04, -0.30, 0.86), V(x * 1.06, -0.30, BELT_Z)], 0.046, 0.013, axis=(V(x, 0, 1.1), V(x, 0, 0.5)))
        strap(L, surf, [V(x, 0.30, 1.06), V(x * 1.03, 0.30, 0.93), V(x * 1.06, 0.30, BELT_Z)], 0.046, 0.013, axis=(V(x, 0, 1.1), V(x, 0, 0.5)))
        # Leg loops: a strap round each upper thigh, hung from the belt front and back
        n = "L" if sx < 0 else "R"
        hip, kn = J["hip" + n], J["kn" + n]
        c = hip.lerp(kn, 0.20)
        # High on the hip and low between the legs, the way a climbing harness sits.
        ring = [c + V(math.cos(a) * 0.125, math.sin(a) * 0.125, 0.058 * math.cos(a) * sx) for a in np.linspace(0, math.tau, 20, endpoint=False)]
        strap(L, surf, ring, 0.040, 0.012, closed=True, axis=(hip + V(0, 0, 0.1), kn))
        strap(L, surf, [V(sx * 0.118, -0.3, BELT_Z - 0.02), V(sx * 0.122, -0.3, (BELT_Z + c.z) * 0.5), V(sx * 0.125, -0.3, c.z)], 0.038, 0.011, axis=(V(sx * 0.12, 0, 1.1), V(sx * 0.12, 0, 0.4)))
        strap(L, surf, [V(sx * 0.118, 0.3, BELT_Z - 0.02), V(sx * 0.122, 0.3, (BELT_Z + c.z) * 0.5), V(sx * 0.125, 0.3, c.z)], 0.038, 0.011, axis=(V(sx * 0.12, 0, 1.1), V(sx * 0.12, 0, 0.4)))
    # Chest cross strap
    strap(L, surf, [V(-0.13, -0.3, 0.935), V(0.0, -0.3, 0.940), V(0.13, -0.3, 0.935)], 0.040, 0.012)
    # Front placket down the middle of the suit
    strap(acc(CORE, "suit_dk", "cloth", ("transfer",)), surf, [V(0, -0.3, 1.00), V(0, -0.3, 0.90), V(0, -0.3, 0.80), V(0, -0.3, BELT_Z + 0.03)], 0.030, 0.004, off=0.0008)
    for z in (0.975, 0.905, 0.835):
        loc, n = surf.ray(V(0, -0.4, z), V(0, 1, 0))
        if loc is not None:
            cyl(acc(CORE, "brass_dk", bind=("transfer",)), frame(loc + n * 0.006, n), 0.0065, 0.004, 12)
    # Buckles and ring fittings
    hi = acc(CORE, "steel", bind=("at", (0.0, -0.15, BELT_Z)))
    loc, n = surf.ray(V(0, -0.4, BELT_Z), V(0, 1, 0))
    if loc is not None:
        c = loc + n * 0.016
        buckle(hi, c, n, V(1, 0, 0), 0.084, 0.084, 0.0078, True)
        rbox(acc(CORE, "leather_dk", bind=("at", (0.0, -0.15, BELT_Z))), frame(c + V(0.050, 0, 0) + n * 0.004, n, V(1, 0, 0)), 0.016, 0.074, 0.010, 0.003)
    for sx in (-1, 1):
        for z, x in ((0.935, 0.095), (BELT_Z + 0.002, 0.098)):
            loc, n = surf.ray(V(sx * x, -0.4, z), V(0, 1, 0))
            if loc is not None:
                buckle(acc(CORE, "brass_hi", bind=("at", tuple(loc))), loc + n * 0.011, n, V(1, 0, 0), 0.046, 0.040, 0.0040, False)
    # Belt pouches: two in front, two behind
    for ang in (-math.pi / 2 - 0.86, -math.pi / 2 + 0.86, math.pi / 2 - 0.70, math.pi / 2 + 0.70):
        rx, ry, cy = torso_radius(BELT_Z)
        o = V(math.cos(ang) * (rx + 0.2), math.sin(ang) * (ry + 0.2) + cy, BELT_Z - 0.010)
        loc, n = surf.ray(o, V(0, cy, BELT_Z - 0.01) - o)
        if loc is None:
            continue
        n = V(n.x, n.y, 0).normalized()
        c = loc + n * 0.034
        bind = ("at", tuple(loc))
        M = frame(c, n, V(0, 0, 1))
        P1 = acc(CORE, "leather", bind=bind)
        rbox(P1, M @ Matrix.Translation(V(0, -0.004, 0)), 0.086, 0.066, 0.042, 0.010, 3)
        P2 = acc(CORE, "leather_dk", bind=bind)
        rbox(P2, M @ Matrix.Translation(V(0.026, 0, 0.010)), 0.036, 0.073, 0.034, 0.007, 3)
        cyl(acc(CORE, "brass_hi", bind=bind), frame(c + n * 0.028 + V(0, 0, 0.012), n), 0.0085, 0.005, 10)


def build_knee_pads(surf):
    for n, s in SIDES:
        kn = J["kn" + n]
        c = kn + V(0, 0, 0.006)
        P = acc(CORE, "copper", bind=("rigid", "Shin" + n))
        grid = patch(P, surf, c, V(1, 0, 0), V(0, 0, 1), 0.066, 0.082, 0.028, 0.011, 0.008, 14, 14, toward=V(0, 1, 0))
        hi = acc(CORE, "copper_hi", "trim", ("rigid", "Shin" + n))
        edge = [grid[0][i] for i in range(15)] + [grid[j][14] for j in range(1, 15)] + \
               [grid[14][i] for i in range(13, -1, -1)] + [grid[j][0] for j in range(13, 0, -1)]
        tube(hi, resample(edge, 0.004, closed=True), 0.0048, 8, closed=True)
        for i, j in ((3, 3), (11, 3), (3, 11), (11, 11)):
            p = grid[j][i]
            dome_rivet(hi, p, (p - kn).normalized(), 0.0052)
        LD = acc(CORE, "leather_dk", bind=("transfer",))
        strap(LD, surf, [kn + V(s * 0.11 * math.cos(a), 0.11 * math.sin(a) + 0.0, 0.0) for a in np.linspace(0, math.tau, 16, endpoint=False)], 0.036, 0.009, closed=True)
        loc, nn = surf.ray(kn + V(s * 0.3, 0.0, 0.0), V(-s, 0, 0))
        if loc is not None:
            buckle(acc(CORE, "brass_hi", bind=("rigid", "Shin" + n)), loc + nn * 0.009, nn, V(0, 1, 0), 0.030, 0.034, 0.0036, True)


def build_pockets(surf):
    for n, s in SIDES:
        c = J["hip" + n].lerp(J["kn" + n], 0.45)
        P = acc(CORE, "suit_dk", "cloth", ("transfer",))
        patch(P, surf, c, V(0, -1, 0), V(0, 0, 1), 0.038, 0.046, 0.006, 0.002, 0.004, 10, 10, toward=V(-s, 0, 0), power=4.0)
        patch(P, surf, c + V(0, 0, 0.040), V(0, -1, 0), V(0, 0, 1), 0.041, 0.014, 0.004, 0.008, 0.004, 10, 4, toward=V(-s, 0, 0), power=4.0)
        loc, nn = surf.ray(c + V(s * 0.3, 0, 0.040), V(-s, 0, 0))
        if loc is not None:
            cyl(acc(CORE, "brass_dk", bind=("transfer",)), frame(loc + nn * 0.014, nn), 0.006, 0.004, 10)
    # Round badge on the near upper arm
    sh, el = J["shL"], J["elL"]
    c = sh.lerp(el, 0.42)
    loc, nn = surf.ray(c + V(-0.3, -0.02, 0), V(1, 0, 0))
    if loc is not None:
        B = acc(CORE, "badge", "cloth", ("transfer",))
        cyl(B, frame(loc + nn * 0.0015, nn), 0.028, 0.004, 28)
        torus(acc(CORE, "suit_dk", "cloth", ("transfer",)), frame(loc + nn * 0.0035, nn), 0.026, 0.0022, 28, 6)


def build_boot_details(boots):
    for n, s in SIDES:
        boot, secs, (ax, ay) = boots[n]
        bs = Surface([boot])
        bind = ("fn", boot_weights)
        # Brass toe cap (a shell over the toe box)
        cap = shell_from(boot, lambda c: c.y < ay - 0.092 and c.z > 0.030, 0.0042, 0.0040)
        ACCS_add(CORE, "brass", "brass", bind, cap)
        # Sole, welt and heel
        loop = sole_outline(secs, ax, ay, 0.008)
        S = acc(CORE, "sole", "rubber", ("rigid", "Foot" + n))
        extrude_outline(S, loop, 0.0, 0.026, 0.005)
        heel = [p for p in loop]
        W = acc(CORE, "leather_dk", bind=("rigid", "Foot" + n))
        tube(W, [V(p.x, p.y, 0.031) for p in sole_outline(secs, ax, ay, 0.004)], 0.0042, 6, closed=True, up_hint=V(0, 0, 1), flat=0.6)
        hl = [p for p in sole_outline(secs, ax, ay, 0.010) if p.y > ay + 0.020]
        if len(hl) > 2:
            tube(acc(CORE, "sole", "rubber", ("rigid", "Foot" + n)), [V(p.x, p.y, -0.002) for p in hl], 0.004, 6)
        # Copper straps with buckles round the shaft, and over the instep
        C = acc(CORE, "copper", bind=bind)
        for z in (0.232, 0.168):
            ring = [V(ax + math.cos(a) * 0.10, ay + math.sin(a) * 0.105, z) for a in np.linspace(0, math.tau, 18, endpoint=False)]
            strap(C, bs, ring, 0.034, 0.0070, closed=True, step=0.008)
            loc, nn = bs.ray(V(ax + s * 0.3, ay, z), V(-s, 0, 0))
            if loc is not None:
                buckle(acc(CORE, "brass_hi", bind=bind), loc + nn * 0.007, nn, V(0, 1, 0), 0.028, 0.030, 0.0034, True)
        y = ay - 0.040
        arch = [V(ax + math.cos(a) * 0.12, y, 0.065 + math.sin(a) * 0.085) for a in np.linspace(-0.25, math.pi + 0.25, 12)]
        strap(C, bs, arch, 0.034, 0.0070, step=0.008)
        loc, nn = bs.ray(V(ax + s * 0.3, y, 0.075), V(-s, 0, 0))
        if loc is not None:
            buckle(acc(CORE, "brass_hi", bind=("rigid", "Foot" + n)), loc + nn * 0.007, nn, V(0, 0, 1), 0.028, 0.030, 0.0034, True)
        # Pull tab at the back of the collar
        tab = acc(CORE, "leather_dk", bind=("rigid", "Shin" + n))
        tube(tab, [V(ax, ay + 0.080, 0.240), V(ax, ay + 0.094, 0.262), V(ax, ay + 0.094, 0.290), V(ax, ay + 0.080, 0.300)], 0.006, 8, flat=0.4)


def ACCS_add(group, pal, kind, bind, bm):
    target = acc(group, pal, kind, bind)
    me = bpy.data.meshes.new("tmpcopy")
    bm.to_mesh(me)
    target.from_mesh(me)
    bpy.data.meshes.remove(me)


def build_watch():
    el, wr = J["elL"], J["wrL"]
    d, u, w = limb_axes(el, wr)
    out = -w if w.x > 0 else w  # outer side of the left arm
    c = el + (wr - el) * 0.80
    n = (out * 0.75 + u * 0.66).normalized()
    bind = ("rigid", "ForeL")
    ring = ring_pts(c, w, u, 0.058, 0.053, 32)
    tube(acc(CORE, "leather_dk", bind=bind), ring, 0.0055, 6, closed=True, up_hint=d, flat=0.45)
    p = c + n * 0.054
    M = frame(p, n, d)
    lathe(acc(CORE, "brass_hi", bind=bind), M, [(0.0, 0.0), (0.020, 0.0), (0.022, 0.006), (0.020, 0.010), (0.0, 0.010)], 24)
    cyl(acc(CORE, "glass", "glass", bind), M @ Matrix.Translation(V(0, 0, 0.010)), 0.016, 0.002, 24)
    cyl(acc(CORE, "brass_dk", bind=bind), M @ Matrix.Translation(V(0.023, 0, 0.005)) @ frame(V(0, 0, 0), V(1, 0, 0)), 0.003, 0.006, 8)


# =============================================================================
# Gear (each piece one Gear_* mesh; the game shows it when it is unlocked)
# =============================================================================
def tank(bm_main, M, r, h, valve_bm, wheel_bm, wheel_out=V(1, 0, 0)):
    lathe(bm_main, M, [(0.0, -h * 0.5 - r * 0.85), (r * 0.55, -h * 0.5 - r * 0.72), (r * 0.88, -h * 0.5 - r * 0.38),
                       (r, -h * 0.5), (r, h * 0.5), (r * 0.88, h * 0.5 + r * 0.42), (r * 0.55, h * 0.5 + r * 0.78),
                       (r * 0.30, h * 0.5 + r * 0.92), (r * 0.30, h * 0.5 + r * 1.05), (0.0, h * 0.5 + r * 1.05)], 32)
    top = M @ V(0, 0, h * 0.5 + r * 1.05)
    ax = M.col[2].to_3d().normalized()
    lathe(valve_bm, frame(top, ax), [(0.0, 0.0), (0.020, 0.0), (0.020, 0.030), (0.016, 0.036), (0.016, 0.052), (0.0, 0.052)], 16)
    side = top + ax * 0.034
    wo = (wheel_out - ax * wheel_out.dot(ax)).normalized()
    cyl(valve_bm, frame(side + wo * 0.020, wo), 0.007, 0.030, 10)
    Mw = frame(side + wo * 0.036, wo)
    torus(wheel_bm, Mw, 0.020, 0.0042, 24, 6)
    for k in range(4):
        a = k / 4 * math.tau
        tube(wheel_bm, [Mw @ V(0, 0, 0), Mw @ V(math.cos(a) * 0.020, math.sin(a) * 0.020, 0)], 0.0028, 6)
    cyl(wheel_bm, Mw, 0.0065, 0.010, 12)
    return top


def build_gear(surf, gsurf, boots, hc, hr):
    C = ("rigid", "Chest")
    H = ("rigid", "Hips")
    # ---------------- tanks ----------------
    g = "Gear_Tank0"
    top = tank(acc(g, "tank_steel", bind=C), frame(V(0.0, 0.205, 0.955), V(0, 0, 1)), 0.050, 0.17,
               acc(g, "brass_dk", bind=C), acc(g, "brass_hi", bind=C), V(-1, 0, 0))
    for z in (0.905, 1.01):
        torus(acc(g, "leather", bind=C), frame(V(0, 0.205, z), V(0, 0, 1)), 0.0525, 0.0045, 32, 6, flat=0.5)
    for zz in (0.905, 1.01):
        strap(acc(g, "leather", bind=C), surf, [V(-0.10, 0.3, zz), V(-0.05, 0.3, zz), V(0.05, 0.3, zz), V(0.10, 0.3, zz)], 0.022, 0.006)
    for side, g in ((-1, "Gear_Tank1"), (1, "Gear_Tank2")):
        x = side * 0.088
        M = frame(V(x, 0.255, 0.965), V(0, 0, 1))
        tank(acc(g, "tankbrass", bind=C), M, 0.071, 0.33, acc(g, "brass_dk", bind=C), acc(g, "brass_hi", bind=C), V(side, 0, 0))
        for z in (0.875, 1.065):
            torus(acc(g, "leather", bind=C), frame(V(x, 0.255, z), V(0, 0, 1)), 0.0735, 0.0058, 40, 6, flat=0.45)
            hexnut(acc(g, "brass_hi", bind=C), V(x + side * 0.0, 0.255 + 0.077, z), V(0, 1, 0), 0.007, 0.006)
        for z in (0.875, 1.065):
            strap(acc(g, "leather", bind=C), surf, [V(side * 0.02, 0.3, z), V(side * 0.07, 0.3, z), V(side * 0.12, 0.3, z), V(side * 0.15, 0.3, z - 0.01)], 0.026, 0.007)
        rbox(acc(g, "leather_dk", bind=C), frame(V(x * 0.55, 0.182, 0.965), V(0, 1, 0), V(1, 0, 0)), 0.060, 0.30, 0.012, 0.005, 2)
    g = "Gear_Tank2"
    man = [V(-0.088, 0.255, 1.235), V(-0.04, 0.262, 1.262), V(0.04, 0.262, 1.262), V(0.088, 0.255, 1.235)]
    tube(acc(g, "brass_dk", bind=C), resample(catmull(man, 5), 0.006), 0.0085, 10)
    Mg = frame(V(0.0, 0.282, 1.262), V(0, 1, 0.15).normalized(), V(1, 0, 0))
    lathe(acc(g, "brass_hi", bind=C), Mg, [(0.0, -0.010), (0.026, -0.010), (0.029, 0.0), (0.029, 0.012), (0.0, 0.012)], 24)
    cyl(acc(g, "glass", "glass", C), Mg @ Matrix.Translation(V(0, 0, 0.013)), 0.022, 0.002, 24)
    rbox(acc(g, "red", bind=C), Mg @ Matrix.Translation(V(0.006, 0.004, 0.015)) @ Matrix.Rotation(0.6, 4, "Z"), 0.016, 0.0024, 0.0015, 0.0)
    for side, g in ((-1, "Gear_Tank3"), (1, "Gear_Tank4")):
        M = frame(V(side * 0.200, 0.236, 0.880), V(side * 0.10, 0.0, 1.0).normalized())
        tank(acc(g, "tank_steel", bind=C), M, 0.038, 0.19, acc(g, "brass_dk", bind=C), acc(g, "brass_hi", bind=C), V(side, 0, 0))
        for z in (-0.06, 0.06):
            torus(acc(g, "leather_dk", bind=C), M @ Matrix.Translation(V(0, 0, z)), 0.0400, 0.0042, 28, 6, flat=0.5)
        rbox(acc(g, "brass_dk", bind=C), frame(V(side * 0.160, 0.248, 0.880), V(side, 0, 0), V(0, 0, 1)), 0.20, 0.024, 0.010, 0.003)

    # ---------------- grapple harpoon on the back ----------------
    g = "Gear_Spear"
    a0, a1 = V(-0.235, 0.360, 0.735), V(0.245, 0.360, 1.360)
    ax = (a1 - a0).normalized()
    up = V(0, 1, 0)
    side = ax.cross(up).normalized()

    def A(t, o=(0, 0)):
        return a0.lerp(a1, t) + side * o[0] + up * o[1]
    W = acc(g, "white", "leather", C)
    rbox(W, frame(A(0.10), ax, side), 0.048, 0.034, 0.17, 0.010, 3)
    rbox(W, frame(A(0.23, (0.026, 0)), (ax + side * 0.9).normalized(), up), 0.026, 0.020, 0.075, 0.007, 2)
    cyl(acc(g, "steel", bind=C), frame(A(0.55), ax), 0.0145, 0.50, 16)
    for t in (0.33, 0.62, 0.80):
        torus(acc(g, "brass_hi", bind=C), frame(A(t), ax), 0.0165, 0.0038, 20, 6)
    Ms = frame(A(0.28, (0, 0.020)), up, ax)
    lathe(acc(g, "brass", bind=C), Ms, [(0.012, -0.024), (0.040, -0.024), (0.040, -0.018), (0.030, -0.016), (0.030, 0.016), (0.040, 0.018), (0.040, 0.024), (0.012, 0.024)], 32, closed_profile=True)
    rope = acc(g, "rope", "cloth", C)
    for k in range(5):
        torus(rope, Ms @ Matrix.Translation(V(0, 0, -0.012 + k * 0.006)), 0.0335, 0.0033, 32, 6)
    tube(acc(g, "steel", bind=C), [A(0.80), A(0.98)], 0.0062, 10)
    tip = A(0.98)
    lathe(acc(g, "brass_hi", bind=C), frame(tip, ax), [(0.0, 0.0), (0.016, 0.0), (0.012, 0.030), (0.0, 0.070)], 16)
    for sgn in (-1, 1):
        tube(acc(g, "brass_dk", bind=C), [tip + ax * 0.012 + side * sgn * 0.004, tip - ax * 0.012 + side * sgn * 0.030], lambda t: 0.0045 * (1 - 0.7 * t), 8)
    sling = [A(0.05, (0.0, -0.022)), V(-0.18, 0.33, 1.02), V(0.08, 0.34, 1.20), A(0.78, (0.0, -0.020))]
    tube(acc(g, "leather", bind=C), resample(catmull(sling, 6), 0.008), 0.0072, 8, flat=0.35, up_hint=up)

    # ---------------- specimen jar (near hip) and satchel (far hip) ----------------
    g = "Gear_Jar"
    jc = V(-0.262, -0.010, 0.672)
    Mj = frame(jc, V(0, 0, 1))
    lathe(acc(g, "glass", "glass", H), Mj, [(0.0, -0.052), (0.040, -0.052), (0.043, -0.040), (0.043, 0.030), (0.034, 0.046), (0.028, 0.050), (0.0, 0.050)], 28)
    sphere(acc(g, "lime", "lime", H), Mj @ Matrix.Translation(V(0.0, 0.0, -0.010)) @ Matrix.Diagonal((0.016, 0.010, 0.011, 1)), 1.0, 12, 8)
    B = acc(g, "brass", bind=H)
    lathe(B, Mj, [(0.0, -0.062), (0.047, -0.062), (0.047, -0.048), (0.0, -0.048)], 28)
    lathe(acc(g, "brass_hi", bind=H), Mj, [(0.0, 0.048), (0.034, 0.048), (0.036, 0.062), (0.024, 0.070), (0.0, 0.072)], 28)
    for k in range(5):
        a = k / 5 * math.tau
        tube(B, [Mj @ V(math.cos(a) * 0.046, math.sin(a) * 0.046, -0.050), Mj @ V(math.cos(a) * 0.046, math.sin(a) * 0.046, 0.030),
                 Mj @ V(math.cos(a) * 0.036, math.sin(a) * 0.036, 0.050)], 0.0030, 6)
    for z in (-0.020, 0.018):
        torus(B, Mj @ Matrix.Translation(V(0, 0, z)), 0.0465, 0.0030, 32, 6)
    bail = [Mj @ V(math.cos(a) * 0.036, 0.0, 0.064 + math.sin(a) * 0.020) for a in np.linspace(0, math.pi, 10)]
    tube(acc(g, "brass_hi", bind=H), bail, 0.0026, 6)
    tube(acc(g, "leather_dk", bind=H), [jc + V(0.030, -0.006, 0.050), jc + V(0.046, 0.0, 0.085), jc + V(0.050, 0.0, BELT_Z + 0.03 - jc.z + jc.z)], 0.0075, 8, flat=0.4)

    g = "Gear_Satchel"
    sc = V(0.266, 0.004, 0.670)
    Msat = frame(sc, V(0, 0, 1), V(1, 0, 0))
    lathe(acc(g, "leather", bind=H), Msat, [(0.0, -0.060), (0.040, -0.060), (0.050, -0.050), (0.052, 0.020), (0.046, 0.044), (0.0, 0.046)], 32,
          rfun=lambda a, z: 1.0 + 0.045 * abs(math.cos(a * 4)) * (1 if -0.05 < z < 0.03 else 0))
    lathe(acc(g, "leather_dk", bind=H), Msat, [(0.0, 0.040), (0.052, 0.040), (0.056, 0.050), (0.050, 0.064), (0.0, 0.066)], 32)
    strapline = [Msat @ V(0.052, 0, 0.060), Msat @ V(0.060, 0, 0.020), Msat @ V(0.058, 0, -0.020)]
    tube(acc(g, "leather_dk", bind=H), strapline, 0.0065, 8, flat=0.4)
    buckle(acc(g, "brass_hi", bind=H), Msat @ V(0.060, 0, 0.004), V(1, 0, 0), V(0, 0, 1), 0.020, 0.022, 0.0028, True)
    tube(acc(g, "leather_dk", bind=H), [sc + V(-0.030, -0.004, 0.050), sc + V(-0.044, 0.0, 0.080), sc + V(-0.046, 0.0, 0.098)], 0.0075, 8, flat=0.4)

    # ---------------- forearm kit ----------------
    def arm_spot(n, t, ang, gs, off=0.0):
        el, wr = J["el" + n], J["wr" + n]
        d, u, w = limb_axes(el, wr)
        out = w if (w.x > 0) == (n == "R") else -w
        dirv = (u * math.cos(ang) + out * math.sin(ang)).normalized()
        c = el + (wr - el) * t
        loc, nn = gs.ray(c + dirv * 0.3, -dirv, 0.6)
        if loc is None:
            loc, nn = c + dirv * 0.06, dirv
        return loc + dirv * off, dirv, d, c

    # Flare launcher: a tube on the far (right) wrist
    g = "Gear_Flare"
    bind = ("rigid", "ForeR")
    p, nn, d, c = arm_spot("R", 0.70, 0.35, gsurf["R"], 0.020)
    cyl(acc(g, "steel", bind=bind), frame(p, d), 0.018, 0.12, 18)
    cyl(acc(g, "red", bind=bind), frame(p + d * 0.064, d), 0.0145, 0.012, 16)
    for t in (-0.045, 0.0, 0.045):
        torus(acc(g, "brass_hi", bind=bind), frame(p + d * t, d), 0.0188, 0.0030, 20, 6)
    for t in (-0.03, 0.03):
        ring = ring_pts(c + (J["wrR"] - J["elR"]).normalized() * t, *limb_axes(J["elR"], J["wrR"])[2:0:-1], 0.059, 0.055, 32)
        tube(acc(g, "leather_dk", bind=bind), ring, 0.0045, 6, closed=True, flat=0.45, up_hint=d)

    # Stun dart launcher on the far forearm, near the elbow
    g = "Gear_Dart"
    p, nn, d, c = arm_spot("R", 0.42, 1.25, gsurf["R"], 0.020)
    M = frame(p, nn, d)
    rbox(acc(g, "steel", bind=bind), M, 0.10, 0.040, 0.026, 0.007, 3)
    cyl(acc(g, "brass_hi", bind=bind), frame(p + d * 0.062 + nn * 0.004, d), 0.0085, 0.032, 12)
    for k in range(3):
        q = p + d * (-0.030 + k * 0.024) + nn * 0.016 + (d.cross(nn)) * 0.0
        tube(acc(g, "red", bind=bind), [q - d * 0.008, q + d * 0.010], 0.0045, 8)
        lathe(acc(g, "brass_dk", bind=bind), frame(q + d * 0.010, d), [(0.0, 0.0), (0.0045, 0.0), (0.0, 0.012)], 8)
    for t in (-0.035, 0.035):
        ring = ring_pts(c + d * t, *limb_axes(J["elR"], J["wrR"])[2:0:-1], 0.064, 0.060, 32)
        tube(acc(g, "leather_dk", bind=bind), ring, 0.0045, 6, closed=True, flat=0.45, up_hint=d)

    # Rivet driver RD-1 on the near forearm (+ guard plate), RD-2 carbine
    bindL = ("rigid", "ForeL")
    for g, big in (("Gear_Rivet1", False), ("Gear_Rivet2", True)):
        p, nn, d, c = arm_spot("L", 0.62, 1.35, gsurf["L"], 0.028 if big else 0.024)
        M = frame(p, nn, d)
        S = acc(g, "gunmetal" if big else "steel", bind=bindL)
        rbox(S, M, 0.18 if big else 0.16, 0.056 if big else 0.048, 0.040 if big else 0.034, 0.008, 3)
        bar_len = 0.10 if big else 0.09
        for off in ((-0.010, 0.010), (0.012, 0.010)) if big else ((0.0, 0.010),):
            q = p + d * 0.08 + (d.cross(nn)) * off[0] + nn * off[1]
            cyl(acc(g, "brass_hi", bind=bindL), frame(q + d * bar_len * 0.5, d), 0.010 if big else 0.012, bar_len, 14)
            torus(acc(g, "brass_dk", bind=bindL), frame(q + d * bar_len, d), 0.012 if big else 0.0135, 0.003, 16, 6)
        hop = acc(g, "brass", bind=bindL)
        rbox(hop, frame(p + nn * 0.026 - d * 0.02, nn, d), 0.06, 0.030, 0.016, 0.004, 2)
        for k in range(3):
            sphere(acc(g, "hot", "hot", bindL), Matrix.Translation(p + nn * 0.036 - d * (0.04 - k * 0.018)), 0.0062, 10, 6)
        sphere(acc(g, "lime", "lime", bindL), Matrix.Translation(p + nn * 0.024 + d * 0.06 + d.cross(nn) * 0.022), 0.0058, 10, 6)
        for t in (-0.05, 0.05):
            ring = ring_pts(c + d * t, *limb_axes(J["elL"], J["wrL"])[2:0:-1], 0.066, 0.062, 32)
            tube(acc(g, "leather_dk", bind=bindL), ring, 0.0050, 6, closed=True, flat=0.45, up_hint=d)
        if big:
            Md = frame(p + nn * 0.042 - d * 0.010, d.cross(nn), d)
            lathe(acc(g, "brass_hi", bind=bindL), Md, [(0.0, -0.016), (0.040, -0.016), (0.044, -0.010), (0.044, 0.010), (0.040, 0.016), (0.0, 0.016)], 32,
                  rfun=lambda a, z: 1.0 + 0.04 * (math.cos(a * 12) > 0.5))
            for k in range(4):
                torus(acc(g, "brass_dk", bind=bindL), frame(p + d * (0.10 + k * 0.016) + nn * 0.010, d), 0.020, 0.0035, 18, 6)
    # Guard plate (folds out on the GuardL bone when Kestrel braces)
    g = "Gear_RivetGuard"
    p, nn, d, c = arm_spot("L", 0.52, 1.55, gsurf["L"], 0.050)
    side = d.cross(nn)
    GW, GL = 0.046, 0.062
    gp = []
    for j in range(9):
        for i in range(7):
            u = (i / 6) * 2 - 1
            v = (j / 8) * 2 - 1
            gp.append(p + side * (u * GW) + d * (v * GL) + nn * (-0.012 * u * u))
    GB = acc(g, "gunmetal", bind=("rigid", "GuardL"))
    rows = [[GB.verts.new(gp[j * 7 + i]) for i in range(7)] for j in range(9)]
    fs = []
    for j in range(8):
        for i in range(6):
            fs.append(GB.faces.new((rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i])))
    bmesh.ops.recalc_face_normals(GB, faces=fs)
    solidify(GB, fs, 0.006)
    edge = [rows[0][i].co for i in range(7)] + [rows[j][6].co for j in range(1, 9)] + [rows[8][i].co for i in range(5, -1, -1)] + [rows[j][0].co for j in range(7, 0, -1)]
    tube(acc(g, "brass_hi", bind=("rigid", "GuardL")), resample(edge, 0.006, closed=True), 0.0036, 6, closed=True)
    for u, v in ((-0.8, -0.85), (0.8, -0.85), (-0.8, 0.85), (0.8, 0.85), (0, 0)):
        dome_rivet(acc(g, "brass_hi", bind=("rigid", "GuardL")), p + side * (u * GW) + d * (v * GL) + nn * (0.004 - 0.012 * u * u), nn, 0.0048)
    tube(acc(g, "brass_dk", bind=("rigid", "GuardL")), [p - d * GL + side * GW * 0.8 - nn * 0.012, p - d * GL - side * GW * 0.8 - nn * 0.012], 0.0060, 10)

    # ---------------- thrusters and dash head ----------------
    for g, big in (("Gear_Thruster1", False), ("Gear_Thruster2", True)):
        for sx in (-1, 1):
            r = 0.050 if big else 0.041
            Ln = 0.19 if big else 0.15
            base = V(sx * (0.172 if big else 0.165), 0.168 if big else 0.160, 0.735)
            axd = V(sx * 0.10, 0.42, -0.90).normalized()
            M = frame(base, axd, V(sx, 0, 0))
            mat = "gunmetal" if big else "steel"
            lathe(acc(g, mat, bind=H), M, [(0.0, -Ln * 0.45), (r * 0.7, -Ln * 0.5), (r, -Ln * 0.38), (r, Ln * 0.30), (r * 0.80, Ln * 0.40), (0.0, Ln * 0.40)], 28)
            lathe(acc(g, "brass_hi" if big else "brass", bind=H), M, [(r * 0.70, Ln * 0.36), (r * 1.06, Ln * 0.62), (r * 0.98, Ln * 0.64), (r * 0.62, Ln * 0.42)], 28, closed_profile=True)
            cyl(acc(g, "lime", "lime", H), M @ Matrix.Translation(V(0, 0, Ln * 0.45)), r * 0.62, 0.004, 24)
            for z in (-0.20, 0.0, 0.20):
                torus(acc(g, "brass_dk", bind=H), M @ Matrix.Translation(V(0, 0, Ln * z)), r * 1.01, 0.0034, 28, 6)
            if big:
                for k in range(8):
                    a = k / 8 * math.tau
                    rbox(acc(g, "gunmetal", bind=H), M @ Matrix.Translation(V(math.cos(a) * r, math.sin(a) * r, -Ln * 0.05)) @ Matrix.Rotation(a, 4, "Z"),
                         0.012, 0.004, Ln * 0.5, 0.0015, 1)
            rbox(acc(g, "leather_dk", bind=H), frame(base + V(-sx * 0.010, -0.030, 0.020), V(0, -0.5, 0.1).normalized(), V(0, 0, 1)), 0.030, 0.060, 0.010, 0.004)
    g = "Gear_Dash"
    M = frame(V(0.0, 0.205, 0.700), V(0, 0.38, -0.92).normalized(), V(1, 0, 0))
    lathe(acc(g, "steel", bind=H), M, [(0.0, -0.06), (0.030, -0.06), (0.036, -0.04), (0.036, 0.03), (0.0, 0.03)], 24)
    lathe(acc(g, "brass_hi", bind=H), M, [(0.026, 0.028), (0.046, 0.070), (0.042, 0.072), (0.020, 0.032)], 24, closed_profile=True)
    cyl(acc(g, "lime", "lime", H), M @ Matrix.Translation(V(0, 0, 0.040)), 0.024, 0.004, 20)
    for k in range(3):
        a = k / 3 * math.tau + 0.5
        rbox(acc(g, "brass", bind=H), M @ Matrix.Translation(V(math.cos(a) * 0.040, math.sin(a) * 0.040, -0.02)) @ Matrix.Rotation(a, 4, "Z"), 0.024, 0.004, 0.060, 0.0015, 1)

    # ---------------- pressure suits ----------------
    def limb_ring(bm, n, a_key, b_key, t, r, minor, prof_r=None):
        a, b = J[a_key + n], J[b_key + n]
        d, u, w = limb_axes(a, b)
        c = a + (b - a) * t
        tube(bm, ring_pts(c, w, u, r, r * 0.97, 30), minor, 6, closed=True, up_hint=d)

    for g, mat, rim in (("Gear_PSuit1", "brass", "brass_hi"), ("Gear_PSuit2", "ore", "brass_hi")):
        big = g == "Gear_PSuit2"
        k = 1.12 if big else 1.0
        for n, s in SIDES:
            for (ak, bk, t, r, bone) in (("sh", "el", 0.45, 0.088, "Arm"), ("el", "wr", 0.14, 0.085, "Fore"),
                                         ("hip", "kn", 0.45, 0.109, "Leg"), ("kn", "an", 0.37, 0.112, "Shin")):
                B = acc(g, mat, bind=("rigid", bone + n))
                limb_ring(B, n, ak, bk, t, r * (1.02 if big else 1.0), 0.0085 * k)
                limb_ring(acc(g, rim, bind=("rigid", bone + n)), n, ak, bk, t - 0.06, r * 0.99, 0.0040 * k)
                limb_ring(acc(g, rim, bind=("rigid", bone + n)), n, ak, bk, t + 0.06, r * 0.99, 0.0040 * k)
            # Pauldron: two overlapping domed lames over the shoulder
            sh = J["sh" + n]
            out = V(s * 0.62, 0.0, 0.78).normalized()
            for lame, (rad, drop) in enumerate(((0.119 * k, 0.0), (0.112 * k, 0.046))):
                Pb = acc(g, mat, bind=("rigid", "Arm" + n))
                M = frame(sh + V(s * 0.012, 0.0, 0.006 - drop), out, V(0, -1, 0))
                cap = []
                nr, ns = 6, 28
                for i in range(nr + 1):
                    th = (0.12 + i / nr * 1.05) if lame == 0 else (0.75 + i / nr * 0.55)
                    cap.append([M @ V(math.sin(th) * math.cos(a) * rad, math.sin(th) * math.sin(a) * rad * 1.05, math.cos(th) * rad * 0.85)
                                for a in (j / ns * math.tau for j in range(ns))])
                rows = skin_rings(Pb, cap, lame == 0 and M @ V(0, 0, rad * 0.85) or False, False)
                fs = list({f for row in rows for v in row for f in v.link_faces})
                bmesh.ops.recalc_face_normals(Pb, faces=fs)
                solidify(Pb, fs, 0.006)
                tube(acc(g, rim, bind=("rigid", "Arm" + n)), cap[-1], 0.0042 * k, 6, closed=True)
                for j in range(0, ns, 7):
                    dome_rivet(acc(g, rim, bind=("rigid", "Arm" + n)), cap[-2][j] + (cap[-2][j] - sh).normalized() * 0.003, (cap[-2][j] - sh).normalized(), 0.0045)
        # Chest plate over the stomach
        c = V(0.0, -0.10, 0.880)
        P = acc(g, mat, bind=("at", (0.0, -0.14, 0.88)))
        grid = patch(P, surf, c, V(1, 0, 0), V(0, 0, 1), 0.110 * k, 0.075 * k, 0.010, 0.018, 0.008, 16, 12, toward=V(0, 1, 0), power=3.4)
        edge = [grid[0][i] for i in range(17)] + [grid[j][16] for j in range(1, 13)] + [grid[12][i] for i in range(15, -1, -1)] + [grid[j][0] for j in range(11, 0, -1)]
        tube(acc(g, rim, bind=("at", (0.0, -0.14, 0.88))), resample(edge, 0.005, closed=True), 0.0045 * k, 6, closed=True)
        for i, j in ((2, 2), (14, 2), (2, 10), (14, 10), (8, 6)):
            dome_rivet(acc(g, rim, bind=("at", (0.0, -0.14, 0.88))), grid[j][i], V(0, -1, 0), 0.0055)
        if big:
            # Forged collar round the corselet's neck
            CB = acc(g, "gunmetal", bind=C)
            lathe(CB, frame(V(0, 0.004, 1.150), V(0, 0, 1)), [(0.180, 0.0), (0.214, 0.010), (0.218, 0.030), (0.196, 0.046), (0.170, 0.040)], 64, closed_profile=True,
                  rfun=lambda a, z: 1.0 - 0.06 * math.sin(a) ** 2)
            for kk in range(12):
                a = kk / 12 * math.tau
                hexnut(acc(g, "brass_hi", bind=C), V(math.cos(a) * 0.212, math.sin(a) * 0.200 + 0.004, 1.176), V(math.cos(a), math.sin(a), 0.6).normalized(), 0.008, 0.006)

    # ---------------- resonator: crystal hoop on the pack + bracer on the near arm ----------------
    g = "Gear_Resonator"
    Mh = frame(V(0.0, 0.420, 1.300), V(0, 1, 0), V(1, 0, 0))
    torus(acc(g, "brass_hi", bind=C), Mh, 0.135, 0.0145, 64, 10)
    torus(acc(g, "brass_dk", bind=C), Mh, 0.118, 0.0055, 64, 6)
    CR = acc(g, "choir", "choir", C)
    for k in range(8):
        a = k / 8 * math.tau
        base = Mh @ V(math.cos(a) * 0.118, math.sin(a) * 0.118, 0)
        tipp = Mh @ V(math.cos(a) * 0.070, math.sin(a) * 0.070, 0)
        lathe(CR, frame(base, tipp - base), [(0.0, 0.0), (0.012, 0.010), (0.009, 0.034), (0.0, 0.046)], 6)
        sphere(acc(g, "brass_hi", bind=C), Matrix.Translation(Mh @ V(math.cos(a) * 0.135, math.sin(a) * 0.135, 0.0)), 0.0105, 10, 6)
    lathe(CR, Mh @ frame(V(0, 0, 0), V(0, 1, 0)), [(0.0, -0.050), (0.026, 0.0), (0.0, 0.050)], 6)
    for k in range(4):
        a = k / 4 * math.tau + math.pi / 4
        tube(acc(g, "brass_dk", bind=C), [Mh @ V(math.cos(a) * 0.020, math.sin(a) * 0.020, 0), Mh @ V(math.cos(a) * 0.118, math.sin(a) * 0.118, 0)], 0.0028, 6)
    tube(acc(g, "brass_dk", bind=C), resample(catmull([V(0, 0.300, 1.160), V(0, 0.345, 1.150), V(0, 0.400, 1.165)], 6), 0.006), 0.010, 10)
    rbox(acc(g, "brass_dk", bind=C), frame(V(0, 0.290, 1.150), V(0, 1, 0), V(1, 0, 0)), 0.060, 0.030, 0.012, 0.004)
    bindL = ("rigid", "ForeL")
    for t in (0.10, 0.16, 0.22):
        a, b = J["elL"], J["wrL"]
        d, u, w = limb_axes(a, b)
        tube(acc(g, "brass_hi", bind=bindL), ring_pts(a + (b - a) * t, w, u, 0.082, 0.079, 40), 0.0064, 8, closed=True, up_hint=d)
    a, b = J["elL"], J["wrL"]
    d, u, w = limb_axes(a, b)
    out = -w if w.x > 0 else w
    q = a + (b - a) * 0.16 + out * 0.088
    lathe(acc(g, "choir", "choir", bindL), frame(q, out), [(0.0, 0.0), (0.012, 0.004), (0.010, 0.016), (0.0, 0.026)], 6)

    # ---------------- heat-shield cowl + shoulder mantle ----------------
    g = "Gear_Cowl"
    HC, R = hc, hr + 0.022
    CH = acc(g, "chrome", bind=("rigid", "Head"))
    # A hood over the top and back of the helmet: open at the porthole and
    # cut away below the ears so it clears the corselet.
    nr, nt = 14, 30
    phi0 = 1.10
    th0, th1 = -0.16 * math.pi, 1.16 * math.pi  # around the front axis; the bottom wedge stays open
    grid = []
    for i in range(nr + 1):
        phi = phi0 + (i / nr) * (math.pi - 0.002 - phi0)
        so, coz = math.sin(phi), math.cos(phi)
        row = []
        for k in range(nt + 1):
            th = lerp(th0, th1, k / nt)
            row.append(HC + V(so * math.cos(th) * R, -coz * R, so * math.sin(th) * R))
        grid.append(row)
    rv = [[CH.verts.new(p) for p in row] for row in grid]
    fs = []
    for i in range(nr):
        for k in range(nt):
            try:
                fs.append(CH.faces.new((rv[i][k], rv[i][k + 1], rv[i + 1][k + 1], rv[i + 1][k])))
            except ValueError:
                pass
    bmesh.ops.recalc_face_normals(CH, faces=fs)
    solidify(CH, fs, 0.010)
    rim = grid[0] + [grid[i][-1] for i in range(1, nr + 1)]
    rim = [p + (p - HC).normalized() * 0.004 for p in rim]
    tube(acc(g, "brass_hi", bind=("rigid", "Head")), resample(rim, 0.006), 0.0062, 8)
    tube(acc(g, "brass_hi", bind=("rigid", "Head")), resample([grid[i][0] + (grid[i][0] - HC).normalized() * 0.004 for i in range(nr + 1)], 0.006), 0.0062, 8)
    for i in (nr // 3, 2 * nr // 3, nr):
        for k in (0, nt):
            dome_rivet(acc(g, "brass_hi", bind=("rigid", "Head")), grid[i][k] + (grid[i][k] - HC).normalized() * 0.009, (grid[i][k] - HC).normalized(), 0.0045)
    crest = [HC + V(0, -0.10, R + 0.004), HC + V(0, 0.02, R + 0.028), HC + V(0, 0.15, R - 0.02), HC + V(0, 0.22, R - 0.11)]
    tube(acc(g, "chrome", bind=("rigid", "Head")), resample(catmull(crest, 6), 0.006), lambda t: 0.010 * (1 - 0.4 * t), 8, flat=0.45)
    # Mantle: two padded shoulder capes over the corselet
    for n, s in SIDES:
        MA = acc(g, "chrome", "chrome", ("transfer",))
        grid = []
        nu, na = 10, 22
        for i in range(nu + 1):
            u = 0.42 + i / nu * 0.95
            row = []
            for j in range(na + 1):
                a_r = -math.pi / 2 + 0.38 + j / na * (math.pi - 0.38 - 0.62)
                a = a_r if s > 0 else math.pi - a_r
                hem = 1.30 + 0.05 * math.cos(j / na * math.pi * 6)
                uu = min(u, hem)
                p = cors_pt(min(uu, 1.0), a)
                nrm = cors_normal(min(uu, 1.0), a)
                if uu > 1.0:
                    # Out over the shoulder, and hanging in front and behind.
                    flat = abs(math.cos(a)) ** 2
                    p = p + V(math.cos(a), math.sin(a), 0) * (uu - 1.0) * lerp(0.0, 0.36, flat) + V(0, 0, -(uu - 1.0) * lerp(0.30, 0.13, flat))
                row.append(p + nrm * (0.026 + 0.005 * math.sin(j * 1.3)) + V(0, 0, 0.012 * clamp((uu - 0.8) * 3)))
            grid.append(row)
        rv = [[MA.verts.new(p) for p in row] for row in grid]
        fs = []
        for i in range(nu):
            for j in range(na):
                fs.append(MA.faces.new((rv[i][j], rv[i][j + 1], rv[i + 1][j + 1], rv[i + 1][j])))
        bmesh.ops.recalc_face_normals(MA, faces=fs)
        solidify(MA, fs, 0.008)
        tube(acc(g, "brass_hi", bind=("transfer",)), grid[-1], 0.0045, 6)

    # ---------------- echo visor: a lime band in the helmet glass ----------------
    g = "Gear_Visor"
    fy = hc.y - hr * math.cos(PORT) * 0.97 + 0.002
    band = [V(x, fy - 0.004 * (1 - (x / 0.13) ** 2), hc.z + 0.058 - 0.010 * (x / 0.13) ** 2) for x in np.linspace(-0.128, 0.128, 16)]
    tube(acc(g, "lime", "lime", ("rigid", "Head")), band, 0.0042, 8, flat=0.45, up_hint=V(0, -1, 0))
    for sx in (-1, 1):
        p = V(sx * 0.200, fy - 0.018, hc.z + 0.060)
        lathe(acc(g, "brass_hi", bind=("rigid", "Head")), frame(p, V(0, -1, 0)), [(0.0, -0.010), (0.014, -0.010), (0.014, 0.010), (0.0, 0.012)], 14)
        sphere(acc(g, "lime", "lime", ("rigid", "Head")), Matrix.Translation(p + V(0, -0.011, 0)), 0.0065, 10, 6)

    # ---------------- mag-boots ----------------
    g = "Gear_Boots"
    for n, s in SIDES:
        boot, secs, (ax, ay) = boots[n]
        bind = ("rigid", "Foot" + n)
        loop = sole_outline(secs, ax, ay, 0.014)
        extrude_outline(acc(g, "gunmetal", bind=bind), loop, -0.022, 0.004, 0.005)
        for sx in (-1, 1):
            M = frame(V(ax + sx * 0.100, ay - 0.04, 0.016), V(0, 1, 0), V(0, 0, 1))
            cyl(acc(g, "gunmetal", bind=bind), M, 0.017, 0.15, 18)
            for yy in (-0.075, 0.075):
                cyl(acc(g, "brass_hi", bind=bind), M @ Matrix.Translation(V(0, 0, yy)), 0.019, 0.010, 18)
            for yy in np.linspace(-0.05, 0.05, 5):
                torus(acc(g, "copper", bind=bind), M @ Matrix.Translation(V(0, 0, yy)), 0.0175, 0.0022, 18, 5)
            sphere(acc(g, "lamp", "lamp", bind), Matrix.Translation(V(ax + sx * 0.118, ay - 0.04, 0.016)), 0.0055, 8, 6)
        Mr = frame(V(ax, ay + 0.012, 0.135), V(0, 0, 1))
        torus(acc(g, "gunmetal", bind=("rigid", "Shin" + n)), Mr, 0.080, 0.0105, 40, 8, scale=(1.0, 1.05))
        rbox(acc(g, "brass_hi", bind=("rigid", "Shin" + n)), frame(V(ax + s * 0.090, ay + 0.012, 0.135), V(s, 0, 0), V(0, 0, 1)), 0.030, 0.020, 0.012, 0.003)

    # ---------------- swim fins with a flexing blade ----------------
    g = "Gear_Fins"
    for n, s in SIDES:
        boot, secs, (ax, ay) = boots[n]
        fn = fin_weight_fn(n, ay)
        pocket = shell_from(boot, lambda c: c.y < ay + 0.010 and c.z < 0.135, 0.0135, 0.0060)
        ACCS_add(g, "fin", "rubber", ("fn", fn), pocket)
        bs = Surface([boot])
        heel = [V(ax - 0.12, ay + 0.005, 0.070), V(ax - 0.06, ay + 0.085, 0.075), V(ax, ay + 0.11, 0.078), V(ax + 0.06, ay + 0.085, 0.075), V(ax + 0.12, ay + 0.005, 0.070)]
        strap(acc(g, "rubber", "rubber", ("fn", fn)), bs, heel, 0.022, 0.006, off=0.008)
        # Blade: tapered, cupped, with stiff side rails and a centre channel
        BL = acc(g, "fin", "rubber", ("fn", fn))
        nx, ny = 10, 16
        y0, y1 = ay - 0.130, ay - 0.470
        top = []
        for j in range(ny + 1):
            v = j / ny
            y = lerp(y0, y1, v)
            half = lerp(0.074, 0.112, v ** 0.8)
            row = []
            for i in range(nx + 1):
                uu = (i / nx) * 2 - 1
                z = 0.020 + 0.006 * uu * uu - 0.004 * bump(uu, 0, 0.18) - v * 0.008
                row.append(V(ax + uu * half, y, z))
            top.append(row)
        rv = [[BL.verts.new(p) for p in row] for row in top]
        fs = []
        for j in range(ny):
            for i in range(nx):
                fs.append(BL.faces.new((rv[j][i], rv[j][i + 1], rv[j + 1][i + 1], rv[j + 1][i])))
        bmesh.ops.recalc_face_normals(BL, faces=fs)
        solidify(BL, fs, 0.007)
        RL = acc(g, "brass_dk", bind=("fn", fn))
        for i in (0, nx):
            tube(RL, [top[j][i] + V(0, 0, 0.002) for j in range(ny + 1)], lambda t: 0.0075 * (1 - 0.45 * t), 8)
        tube(RL, [top[j][nx // 2] + V(0, 0, 0.004) for j in range(ny - 3)], lambda t: 0.0045 * (1 - 0.5 * t), 6)


if __name__ == "__main__":
    build()
