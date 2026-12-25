"""
KS-1, the little brass-and-copper submersible, and every part that can be bolted to her.

After her painting (src/art/vehicles/sub.webp): a fat riveted hull, a big round window in the bow with
Kestrel at the controls, a hatch with a handwheel, and one honest propeller in a guard ring. Warm copper,
brass and amber light only: cyan, violet and rose belong to the Choir (Mod_Choir is theirs).

Axes: +X the bow, +Z up, -Y the side the camera sees when she faces right. One unit is 100 px in the game,
and the hull's own axis is z = 0 (src/actors/vehicle3d.ts holds the model by a fixed point, so parts can
grow without moving her).

Nodes the game looks for:
  KS1_*          always drawn; KS1_Prop turns about its own X axis
  Mod_Pilot      Kestrel from the chest up, taken from src/art/kestrel/kestrel3d.glb
  Mod_PilotHead  his head: its origin is his neck, so he can look towards the camera whichever way she faces
  Mod_Cargo      ochre hold slung under the keel
  Mod_Lights     two big cream lamps either side of the window
  Mod_Grabber    brass arm with steel jaws under the chin
  Mod_Booster    two dark iron jets at the stern with a hot orange throat
  Mod_SDome      caged glass listening dome on a mast by the hatch
  Mod_Tractor    red horseshoe magnet under the belly
  Mod_Ballast    two white tanks low on the flanks, red valve wheels
  Mod_Habitat    green cabin on her back with lit windows
  Mod_Drill      steel auger on the chin; Mod_DrillBit turns about its own X axis
  Mod_Plating    dark bolted hoops and plates for the deep
  Mod_Choir      pale stone trim with the Choir's lights

Run:  blender --background --factory-startup --python scripts/build_ks1_hd.py -- [--out=<dir>] [--renders=<dir>]
--out tries her out without touching the game's files.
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

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "creatures3d"))
from kit import compact_glb  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name):
    for a in ARGS:
        if a.startswith(f"--{name}="):
            return os.path.abspath(a[len(name) + 3:])
    return None


RENDER_DIR = arg("renders")
OUT_DIR = arg("out")
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BLEND_OUT = os.path.join(OUT_DIR or os.path.join(ROOT, "docs", "art"), "ks1_hd.blend")
GLB_OUT = os.path.join(OUT_DIR or os.path.join(ROOT, "src", "art", "ks1"), "ks1_hd.glb")
KESTREL = os.path.join(ROOT, "src", "art", "kestrel", "kestrel3d.glb")
os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)

# =============================================================================
# Maths & Geometry Helpers
# =============================================================================
def V(x, y, z):
    return Vector((x, y, z))


def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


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


def skin_rings(bm, rings, cap0=False, cap1=False, closed=False):
    rows = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(rows[0])
    nr = len(rows)
    for j in range(nr if closed else nr - 1):
        a, b = rows[j], rows[(j + 1) % nr]
        for i in range(n):
            k = (i + 1) % n
            bm.faces.new((a[i], a[k], b[k], b[i]))
    for row, cap, flip in ((rows[0], cap0, True), (rows[-1], cap1, False)):
        if cap is True:
            cv = bm.verts.new(sum((v.co for v in row), Vector()) / n)
            for i in range(n):
                j = (i + 1) % n
                bm.faces.new((row[j], row[i], cv) if flip else (row[i], row[j], cv))
        elif isinstance(cap, Vector):
            cv = bm.verts.new(cap)
            for i in range(n):
                j = (i + 1) % n
                bm.faces.new((row[j], row[i], cv) if flip else (row[i], row[j], cv))
    return rows


def lathe(bm, M, prof, segs=36, cap0=True, cap1=True, closed_profile=False, rfun=None):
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


def tube(bm, pts, radius, segs=12, closed=False, caps=True, up_hint=None, flat=1.0):
    pts = [Vector(p) for p in pts]
    n = len(pts)
    tans = []
    for i in range(n):
        t = pts[(i + 1) % n] - pts[i - 1] if closed else pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]
        tans.append(t.normalized())
    x0, _, _ = basis(tans[0], up_hint)
    norms = [x0]
    for i in range(1, n):
        p = norms[-1]
        q = p - tans[i] * p.dot(tans[i])
        norms.append(q.normalized() if q.length > 1e-8 else p)
    rings = []
    for i, p in enumerate(pts):
        r = radius(i / max(1, n - 1)) if callable(radius) else radius
        x = norms[i]
        y = tans[i].cross(x)
        rings.append([p + x * (math.cos(k / segs * math.tau) * r) + y * (math.sin(k / segs * math.tau) * r * flat) for k in range(segs)])
    return skin_rings(bm, rings, caps and not closed, caps and not closed, closed=closed)


def torus(bm, M, R, r, segs=36, rsegs=10, flat=1.0, scale=(1.0, 1.0)):
    pts = [M @ V(math.cos(a) * R * scale[0], math.sin(a) * R * scale[1], 0.0) for a in (i / segs * math.tau for i in range(segs))]
    return tube(bm, pts, r, rsegs, closed=True, up_hint=M.col[2].to_3d(), flat=flat)


def cyl(bm, M, r, h, segs=22, r2=None):
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r if r2 is None else r2, depth=h, matrix=M)


def sphere(bm, M, r, u=20, v=12):
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=r, matrix=M)


def rbox(bm, M, sx, sy, sz, bevel=0.012, segs=2):
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=M @ Matrix.Diagonal((sx, sy, sz, 1.0)))
    edges = list({e for v in res["verts"] for e in v.link_edges})
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, offset_type="OFFSET", segments=segs, profile=0.5, affect="EDGES", clamp_overlap=True)


def dome_rivet(bm, pos, normal, r=0.012):
    M = frame(pos, normal)
    lathe(bm, M, [(r, -r * 0.2), (r * 0.80, r * 0.45), (0.0, r * 0.70)], 7, cap0=False)


def hexnut(bm, pos, normal, r=0.016, h=0.010):
    M = frame(pos, normal)
    cyl(bm, M @ Matrix.Translation(V(0, 0, h * 0.5)), r, h, 6)
    dome_rivet(bm, pos + normal.normalized() * h * 0.85, normal, r * 0.52)

def lerp(a, b, t):
    return a + (b - a) * t


def sstep(e0, e1, x):
    t = clamp((x - e0) / (e1 - e0))
    return t * t * (3 - 2 * t)


def mixc(a, b, t):
    return tuple(lerp(x, y, t) for x, y in zip(a, b))


# =============================================================================
# Materials: colour, roughness, metal, emission, alpha, how it is painted
# =============================================================================
PALETTE = {
    "hull":     dict(c="#b4683f", rough=0.42, metal=0.55, fx="copper"),
    "chin":     dict(c="#9c5634", rough=0.42, metal=0.55, fx="copper"),
    "brass":    dict(c="#bd8238", rough=0.32, metal=0.80, fx="brass"),
    "brass_hi": dict(c="#dfa956", rough=0.26, metal=0.85, fx="brass"),
    # Rivets and letters: the game draws no ink line round these ("fine" in the name).
    "fine_brass": dict(c="#e8b866", rough=0.26, metal=0.85, fx="flat"),
    "fine_hull":  dict(c="#c98058", rough=0.40, metal=0.55, fx="flat"),
    "fine_cream": dict(c="#f6e8c4", rough=0.60, metal=0.0, fx="flat"),
    "iron":     dict(c="#4a4f52", rough=0.50, metal=0.60, fx="wear"),
    "iron_dk":  dict(c="#2d3133", rough=0.55, metal=0.50, fx="wear"),
    "steel":    dict(c="#9aa4a8", rough=0.32, metal=0.80, fx="wear"),
    "plate":    dict(c="#59636a", rough=0.46, metal=0.60, fx="wear"),
    "ochre":    dict(c="#d09a34", rough=0.62, metal=0.05, fx="paint"),
    "white":    dict(c="#ece4d0", rough=0.55, metal=0.05, fx="paint"),
    "green":    dict(c="#4f7d62", rough=0.58, metal=0.05, fx="paint"),
    "red":      dict(c="#c23d2b", rough=0.50, metal=0.05, fx="paint"),
    "cream":    dict(c="#f2e3bd", rough=0.60, metal=0.0, fx="flat"),
    "wood":     dict(c="#8a5632", rough=0.70, metal=0.0, fx="paint"),
    "leather":  dict(c="#8f3f2c", rough=0.66, metal=0.0, fx="paint"),
    "rubber":   dict(c="#23282a", rough=0.80, metal=0.0, fx="flat"),
    "stone":    dict(c="#ddd6c4", rough=0.60, metal=0.0, fx="paint"),
    "amber":    dict(c="#d98a3a", rough=0.20, metal=0.0, emit="#8a4a14"),
    "lamp":     dict(c="#ffe6ae", rough=0.15, metal=0.0, emit="#e0a548"),
    "hot":      dict(c="#ff9a4a", rough=0.20, metal=0.0, emit="#f0641e"),
    "tail":     dict(c="#ff5a3c", rough=0.20, metal=0.0, emit="#d02a16"),
    "choir_a":  dict(c="#7fe9ff", rough=0.20, metal=0.0, emit="#3cc4e0"),
    "choir_b":  dict(c="#c39aff", rough=0.20, metal=0.0, emit="#8450d8"),
    "glass":    dict(c="#cfe6d2", rough=0.05, metal=0.0, alpha=0.16),
    "glass_glint": dict(c="#ffffff", rough=0.05, metal=0.0, alpha=0.62),
    # Kestrel keeps the paint of his own model.
    "k_cloth":  dict(c="#ffffff", rough=0.85, metal=0.0, fx="own"),
    "k_metal":  dict(c="#ffffff", rough=0.34, metal=0.80, fx="own"),
    "k_skin":   dict(c="#ffffff", rough=0.80, metal=0.0, fx="own", emit="#2a1a12"),
}


def make_materials():
    mats = {}
    for key, s in PALETTE.items():
        mat = bpy.data.materials.new(name=f"KS1_{key}")
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        bsdf.inputs["Roughness"].default_value = s["rough"]
        bsdf.inputs["Metallic"].default_value = s["metal"]
        if "alpha" in s:
            bsdf.inputs["Alpha"].default_value = s["alpha"]
            bsdf.inputs["Base Color"].default_value = (*[to_lin(c) for c in hex_srgb(s["c"])], s["alpha"])
            for attr, val in (("blend_method", "BLEND"), ("surface_render_method", "BLENDED")):
                try:
                    setattr(mat, attr, val)
                except Exception:  # noqa: BLE001
                    pass
        else:
            vc = nt.nodes.new("ShaderNodeVertexColor")
            vc.layer_name = "Col"
            nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
        if "emit" in s:
            bsdf.inputs["Emission Color"].default_value = (*[to_lin(c) for c in hex_srgb(s["emit"])], 1.0)
            bsdf.inputs["Emission Strength"].default_value = 1.0
        mats[key] = mat
    return mats


def ao_dirs(n):
    out, ga = [], math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        z = (i + 0.5) / n
        r = math.sqrt(max(0.0, 1.0 - z * z))
        out.append(V(math.cos(ga * i) * r, math.sin(ga * i) * r, z))
    return out


AO_DIRS = ao_dirs(18)
AO_DIST = 0.30
VERDIGRIS = hex_srgb("#6d9a86")
SOOT = hex_srgb("#3b2a20")


def curvature(bm):
    cur = [0.0] * len(bm.verts)
    for v in bm.verts:
        s, n = 0.0, 0
        for e in v.link_edges:
            d = e.other_vert(v).co - v.co
            if d.length > 1e-7:
                s += v.normal.dot(d) / d.length
                n += 1
        cur[v.index] = s / n if n else 0.0
    return cur


def paint(key, p, n, ao, k, own):
    """The colour of one point: watercolour mottling, worn edges, and patina where water sits."""
    s = PALETTE[key]
    fx = s.get("fx")
    base = hex_srgb(s["c"]) if own is None else own
    if fx is None:
        return base
    shade = lerp(0.42, 1.0, ao)
    if fx == "own":
        return tuple(c * lerp(0.72, 1.0, ao) for c in base)
    if fx == "flat":
        return tuple(c * shade for c in base)
    m = nz(p, 3.2) * 0.5 + nz(p, 8.0, (2, 4, 1)) * 0.32 + nz(p, 21.0, (5, 1, 3)) * 0.18
    edge = clamp(-k * 6.0)
    groove = clamp(k * 6.0)
    c = tuple(ch * (1.0 + 0.26 * m) for ch in base)
    if fx == "copper":
        c = mixc(c, hex_srgb("#d98d5c"), clamp(m * 1.5) * 0.45)
        c = mixc(c, hex_srgb("#74402a"), clamp(-m * 1.6) * 0.5)
        runs = nz((p.x * 9.0, p.y * 9.0, p.z * 1.6), 1.0, (8, 8, 2))
        c = mixc(c, VERDIGRIS, clamp((1.0 - ao) * 1.0 * (0.6 + runs) + max(0.0, runs - 0.38) * 0.9) * 0.55)
        c = mixc(c, HULL_SEAM, seam_at(p) * 0.75)
    elif fx == "brass":
        c = mixc(c, hex_srgb("#7a5526"), clamp(nz(p, 6.0, (7, 3, 3)) * 1.8 - 0.1) * 0.55)
        c = mixc(c, VERDIGRIS, clamp((1.0 - ao) * 1.2 - 0.15) * 0.35)
    elif fx == "wear":
        c = mixc(c, hex_srgb("#7c4a2c"), clamp(nz(p, 7.0, (1, 6, 2)) * 2.2 - 0.55) * 0.55)
    elif fx == "paint":
        chip = clamp(nz(p, 16.0, (4, 4, 9)) * 3.0 - 1.15)
        c = mixc(c, SOOT, chip * 0.55)
    c = mixc(c, SOOT, groove * 0.45)
    c = mixc(c, (1.0, 0.95, 0.84), edge * 0.30)
    up = clamp(n.z * 0.5 + 0.5)
    return tuple(clamp(ch * shade * (0.88 + 0.2 * up)) for ch in c)


# =============================================================================
# Her shape
# =============================================================================
HULL = [(-1.00, 0.100), (-0.95, 0.155), (-0.84, 0.240), (-0.68, 0.325), (-0.48, 0.390), (-0.26, 0.425),
        (0.0, 0.440), (0.20, 0.438), (0.30, 0.430)]
BOW = V(0.56, 0.0, 0.04)      # the glass ball in the bow
BOW_R = 0.50
LOOK = V(0.77, 0.0, 0.64).normalized()  # which way the window faces
RIM = -0.08                   # cos of the angle where glass meets metal: a little over half a ball of glass
BANDS = (-0.70, -0.24, 0.18)
PORTS = (-0.03, -0.45)        # must match PORTS in src/actors/riders.ts
PORT_Z = 0.02
PORT_R = 0.15
HULL_SEAM = hex_srgb("#4a2a1c")


def hull_r(x):
    if x <= HULL[0][0]:
        return HULL[0][1]
    for i in range(len(HULL) - 1):
        (x0, r0), (x1, r1) = HULL[i], HULL[i + 1]
        if x <= x1:
            pr = HULL[max(0, i - 1)]
            nx = HULL[min(len(HULL) - 1, i + 2)]
            t = (x - x0) / (x1 - x0)
            m0 = (r1 - pr[1]) / max(1e-6, x1 - pr[0]) * (x1 - x0)
            m1 = (nx[1] - r0) / max(1e-6, nx[0] - x0) * (x1 - x0)
            t2, t3 = t * t, t * t * t
            return (2 * t3 - 3 * t2 + 1) * r0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * r1 + (t3 - t2) * m1
    return HULL[-1][1]


def hull_pt(x, a, lift=0.0):
    """On the hull at x, a from +Y over the top; -Y (the near side) is a = pi."""
    r = hull_r(x)
    slope = (hull_r(x + 0.01) - hull_r(x - 0.01)) / 0.02
    n = V(-slope, math.cos(a), math.sin(a)).normalized()
    return V(x, math.cos(a) * r, math.sin(a) * r) + n * lift, n


SEAM_A = [math.radians(d) for d in (48, 132, 214, 326)]  # long plate seams, clear of the portholes


def seam_at(p):
    if p.x > 0.30:
        return 0.0
    a = math.atan2(p.z, p.y)
    r = max(0.1, math.hypot(p.y, p.z))
    s = 0.0
    for sa in SEAM_A:
        d = abs((a - sa + math.pi) % math.tau - math.pi) * r
        s = max(s, 1.0 - clamp(d / 0.013))
    return max(s, 1.0 - clamp(abs(p.x + 0.86) / 0.012))


def ring_pts(x, n, a0=0.0):
    return [a0 + i / n * math.tau for i in range(n)]


# =============================================================================
# Kestrel, from his own model
# =============================================================================
HELMET = V(0.0, 0.03, 1.44)   # the middle of his helmet in his own model
NECK = V(0.0, 0.02, 1.215)
SEAT = V(0.55, 0.0, 0.10)     # where that goes in the bow
KSCALE = 0.68
TO_SUB = Matrix.Translation(SEAT) @ Matrix.Scale(KSCALE, 4) @ Matrix.Rotation(math.pi / 2, 4, "Z") @ Matrix.Translation(-HELMET)
K_KIND = {"K_cloth": "k_cloth", "K_rubber": "k_cloth", "K_leather": "k_cloth", "K_hair": "k_cloth", "K_dark": "k_cloth",
          "K_glass": "k_cloth", "K_face": "k_skin", "K_lamp": "lamp", "K_glint": "k_skin"}


def load_kestrel():
    """His body and face posed at the controls: [(group, kind, verts, normals, faces, colours)]."""
    bpy.ops.import_scene.gltf(filepath=KESTREL)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")

    def turn(bone, axis, deg):
        pb = arm.pose.bones[bone]
        h = pb.head.copy()
        pb.matrix = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-h) @ pb.matrix
        bpy.context.view_layer.update()

    if arm.animation_data:
        arm.animation_data_clear()
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    for side, s in (("L", -1), ("R", 1)):
        turn("Arm" + side, "X", -22)
        turn("Arm" + side, "Z", -s * 14)
        turn("Fore" + side, "X", -62)
        turn("Fore" + side, "Z", -s * 34)

    print("hands", [tuple(round(c, 3) for c in TO_SUB @ arm.pose.bones["Hand" + s].tail) for s in "LR"])
    out = []
    for name, budget in (("Kestrel_Body", 5600), ("Kestrel_Face", 0)):
        o = bpy.data.objects[name]
        me = o.data
        gi = {g.index: g.name for g in o.vertex_groups}
        # Colours: his face is a picture, so read it at each point; everything else has its own paint.
        own = np.ones((len(me.vertices), 3), np.float32) * 0.6
        ca = me.color_attributes.get("Color")
        if ca:
            for i, d in enumerate(ca.data):
                vi = i if ca.domain == "POINT" else me.loops[i].vertex_index
                own[vi] = d.color_srgb[:3]
        img = None
        for m in me.materials:
            if m.name.startswith("K_face"):
                img = next((nd.image for nd in m.node_tree.nodes if nd.type == "TEX_IMAGE"), None)
        if img:
            w, h = img.size
            px = np.array(img.pixels[:], np.float32).reshape(h, w, 4)
            uv = me.uv_layers[0].data
            for poly in me.polygons:
                if not me.materials[poly.material_index].name.startswith("K_face"):
                    continue
                for li in poly.loop_indices:
                    u, v = uv[li].uv
                    x, y = int(clamp(u) * (w - 1)), int(clamp(v) * (h - 1))
                    own[me.loops[li].vertex_index] = px[y, x, :3]
        head, drop = [False] * len(me.vertices), [False] * len(me.vertices)
        for v in me.vertices:
            ws = {gi[g.group]: g.weight for g in v.groups}
            head[v.index] = ws.get("Head", 0.0) > 0.5
            low = sum(w for n, w in ws.items() if n[:3] in ("Leg", "Shi", "Foo", "Fin", "Hip"))
            drop[v.index] = low > 0.5
        dg = bpy.context.evaluated_depsgraph_get()
        posed = o.evaluated_get(dg).to_mesh()
        kd = {}
        for poly in posed.polygons:
            kd.setdefault(poly.material_index, set()).update(poly.vertices)
        trees = {}
        for mi, vs in kd.items():
            t = KDTree(len(vs))
            for vi in vs:
                t.insert(posed.vertices[vi].co, vi)
            t.balance()
            trees[mi] = t
        for want_head in (False, True):
            bm = bmesh.new()
            bm.from_mesh(posed)
            bm.verts.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if drop[v.index] or head[v.index] != want_head], context="VERTS")
            if not bm.faces:
                bm.free()
                continue
            bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
            tmp = bpy.data.meshes.new("tmp")
            bm.to_mesh(tmp)
            bm.free()
            to = bpy.data.objects.new("tmp", tmp)
            bpy.context.collection.objects.link(to)
            limit = budget if want_head else budget * 0.55
            tris = sum(len(p.vertices) - 2 for p in tmp.polygons)
            if name != "Kestrel_Face":  # his painted face needs every point it has
                md = to.modifiers.new("d", "DECIMATE")
                md.ratio = min(1.0, limit / max(1, tris))
            res = to.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
            for mi, mat in enumerate(me.materials):
                kind = K_KIND.get(mat.name.split(".")[0], "k_metal")
                polys = [p for p in res.polygons if p.material_index == mi]
                if not polys:
                    continue
                used = sorted({vi for p in polys for vi in p.vertices})
                at = {vi: i for i, vi in enumerate(used)}
                cols = [tuple(float(c) for c in own[trees[mi].find(res.vertices[vi].co)[1]]) for vi in used]
                out.append(("Mod_PilotHead" if want_head else "Mod_Pilot", kind,
                            [TO_SUB @ res.vertices[vi].co for vi in used],
                            [[at[vi] for vi in p.vertices] for p in polys], cols))
            bpy.data.objects.remove(to)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    return out


# =============================================================================
# Build
# =============================================================================
def build_ks1():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kestrel = load_kestrel()
    mats = make_materials()
    parts = {}

    def acc(group, key):
        if (group, key) not in parts:
            bm = bmesh.new()
            bm.verts.layers.float_color.new("Own")
            parts[(group, key)] = bm
        return parts[(group, key)]

    # ------------------------------------------------------------------ hull
    nx, na = 52, 80
    rings = []
    for i in range(nx + 1):
        x = lerp(HULL[0][0], HULL[-1][0], i / nx)
        ring = []
        for j in range(na):
            a = j / na * math.tau
            p, n = hull_pt(x, a)
            # Each plate swells a hair between its seams.
            p = p - n * 0.006 * seam_at(p)
            # The top stops short where the window leans back over it.
            lean = (p - BOW).dot(LOOK) - RIM * BOW_R
            if lean > -0.02:
                p = p - V(1, 0, 0) * ((lean + 0.02) / LOOK.x)
            ring.append(p)
        rings.append(ring)
    skin_rings(acc("KS1_Hull", "hull"), rings, cap0=V(-1.03, 0, 0))
    # The bow ball: copper behind, glass in front.
    Mb = frame(BOW, LOOK, V(0, 1, 0))
    th0 = math.acos(RIM)
    shell = [(math.sin(t) * (BOW_R + 0.018), math.cos(t) * (BOW_R + 0.018)) for t in (lerp(math.pi, th0, i / 26) for i in range(27))]
    lathe(acc("KS1_Hull", "chin"), Mb, shell, 72, cap1=False)
    inner = [(math.sin(t) * (BOW_R - 0.022), math.cos(t) * (BOW_R - 0.022)) for t in (lerp(th0, math.pi, i / 16) for i in range(17))]
    lathe(acc("KS1_Cabin", "wood"), Mb, inner, 48, cap0=False)
    glass = [(math.sin(t) * BOW_R, math.cos(t) * BOW_R) for t in (lerp(th0, 0.0, i / 22) for i in range(23))]
    lathe(acc("KS1_Glass", "glass"), Mb, glass, 64, cap0=False)
    # The painter's highlight: one long curl of light and a dab under it, on each side.
    for sy in (-1, 1):
        for el, a0, a1, w in ((50, 28, 98, 0.024), (37, 22, 40, 0.017)):
            rows = []
            for i in range(17):
                t = i / 16
                az = math.radians(lerp(a0, a1, t))
                half = w * math.sin(math.pi * clamp(t, 0.04, 0.96)) ** 0.6
                row = []
                for s in (-1, 1):
                    e = math.radians(el) + s * half / BOW_R
                    row.append(BOW + V(math.cos(e) * math.cos(az), sy * math.cos(e) * math.sin(az), math.sin(e)) * (BOW_R + 0.003))
                rows.append(row)
            bm = acc("KS1_Glass", "glass_glint")
            vs = [[bm.verts.new(p) for p in r] for r in rows]
            for r0, r1 in zip(vs, vs[1:]):
                bm.faces.new((r0[0], r0[1], r1[1], r1[0]) if sy > 0 else (r1[0], r1[1], r0[1], r0[0]))
    rim_r = math.sin(th0) * BOW_R
    Mr = Mb @ Matrix.Translation(V(0, 0, RIM * BOW_R))
    lathe(acc("KS1_Rim", "brass"), Mr, [(rim_r - 0.030, -0.030), (rim_r + 0.046, -0.044), (rim_r + 0.058, -0.012), (rim_r + 0.050, 0.030),
                                        (rim_r + 0.018, 0.042), (rim_r - 0.018, 0.034), (rim_r - 0.030, 0.0)], 72, closed_profile=True)
    for i in range(22):
        a = (i + 0.5) / 22 * math.tau
        rd = Mr.to_3x3() @ V(math.cos(a), math.sin(a), 0)
        hexnut(acc("KS1_Rim", "brass_hi"), Mr @ V(math.cos(a) * (rim_r + 0.050), math.sin(a) * (rim_r + 0.050), 0.006), rd, 0.015, 0.010)

    # Brass hoops, their rivets, and rivets down every long seam.
    for x in BANDS:
        sect = [(-0.034, -0.004), (-0.030, 0.014), (0.030, 0.014), (0.034, -0.004)]
        rows = [[hull_pt(x + dx, a, lift)[0] for dx, lift in sect] for a in ring_pts(x, 72)]
        skin_rings(acc("KS1_Bands", "brass"), rows, closed=True)
        for a in ring_pts(x, 30):
            p, n = hull_pt(x, a, 0.013)
            dome_rivet(acc("KS1_Rivets", "fine_brass"), p, n, 0.0105)
    for sa in SEAM_A:
        for off in (-0.034, 0.034):
            x = -0.92
            while x < 0.14:
                if min(abs(x - b) for b in BANDS) > 0.055:
                    p, n = hull_pt(x, sa + off / hull_r(x), -0.001)
                    dome_rivet(acc("KS1_Rivets", "fine_hull"), p, n, 0.0095)
                x += 0.052

    # Portholes, two a side: a rider looks out of each (src/actors/riders.ts draws over them).
    for sy in (-1, 1):
        for x in PORTS:
            # Set square to the hull there, on a short sleeve that clears its curve.
            a = math.asin(PORT_Z / hull_r(x))
            p, n = hull_pt(x, math.pi - a if sy < 0 else a)
            M = frame(p, n, V(1, 0, 0))
            lathe(acc("KS1_Ports", "brass"), M, [(PORT_R - 0.030, 0.010), (PORT_R - 0.024, 0.040), (PORT_R - 0.006, 0.050), (PORT_R + 0.012, 0.036),
                                                 (PORT_R + 0.018, -0.05), (PORT_R - 0.030, -0.05)], 36, closed_profile=True)
            lathe(acc("KS1_PortGlass", "amber"), M, [(PORT_R - 0.026, 0.012), (PORT_R * 0.5, 0.022), (0.0, 0.026)], 28, cap0=False)
            for i in range(8):
                a = (i + 0.5) / 8 * math.tau
                dome_rivet(acc("KS1_Rivets", "fine_brass"), M @ V(math.cos(a) * (PORT_R - 0.004), math.sin(a) * (PORT_R - 0.004), 0.048), n, 0.0095)

    # Her name, painted on both sides between the hoops.
    cu = bpy.data.curves.new("name", "FONT")
    cu.body = "KS-1"
    cu.size = 0.135
    cu.align_x = "CENTER"
    cu.space_character = 1.1
    cu.offset = 0.004
    cu.resolution_u = 3
    ob = bpy.data.objects.new("name", cu)
    bpy.context.collection.objects.link(ob)
    letters = bmesh.new()
    letters.from_mesh(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh())
    bmesh.ops.triangulate(letters, faces=letters.faces[:])
    bmesh.ops.subdivide_edges(letters, edges=[e for e in letters.edges if e.calc_length() > 0.05], cuts=2, use_grid_fill=False)
    bmesh.ops.triangulate(letters, faces=letters.faces[:])
    bpy.data.objects.remove(ob)
    name = acc("KS1_Name", "fine_cream")
    for sy in (-1, 1):
        vm = {}
        for v in letters.verts:
            x = -0.03 + v.co.x * -sy
            up = 0.235 + v.co.y
            a = math.asin(clamp(up / hull_r(x), -1, 1))
            vm[v] = name.verts.new(hull_pt(x, math.pi - a if sy < 0 else a, 0.007)[0])
        for f in letters.faces:
            nf = name.faces.new([vm[v] for v in f.verts])
            nf.normal_update()
            if nf.normal.y * sy < 0:
                nf.normal_flip()
    letters.free()

    # ------------------------------------------------------------------ hatch, fins, runners
    tw = V(-0.03, 0.0, 0.0)
    Mt = Matrix.Translation(tw)
    lathe(acc("KS1_Tower", "hull"), Mt, [(0.205, 0.36), (0.190, 0.46), (0.172, 0.50), (0.168, 0.585)], 40, cap0=False, cap1=False)
    lathe(acc("KS1_Tower", "brass"), Mt, [(0.168, 0.575), (0.190, 0.580), (0.194, 0.606), (0.168, 0.612)], 40, closed_profile=True)
    lathe(acc("KS1_Tower", "brass"), Mt, [(0.196, 0.425), (0.226, 0.428), (0.222, 0.452), (0.190, 0.462)], 40, closed_profile=True)
    lathe(acc("KS1_Tower", "chin"), Mt, [(0.176, 0.606), (0.160, 0.634), (0.10, 0.656), (0.0, 0.664)], 40, cap0=False)
    for i in range(12):
        a = i / 12 * math.tau
        dome_rivet(acc("KS1_Rivets", "fine_brass"), Mt @ V(math.cos(a) * 0.182, math.sin(a) * 0.182, 0.608), V(0, 0, 1), 0.010)
    cyl(acc("KS1_Tower", "iron"), Matrix.Translation(tw + V(0, 0, 0.69)), 0.022, 0.07, 14)
    torus(acc("KS1_Tower", "red"), Matrix.Translation(tw + V(0, 0, 0.722)), 0.088, 0.0125, 28, 8)
    for k in range(4):
        a = k / 4 * math.tau + 0.4
        tube(acc("KS1_Tower", "red"), [tw + V(0, 0, 0.716), tw + V(math.cos(a) * 0.086, math.sin(a) * 0.086, 0.722)], 0.009, 6)

    def blade(group, key, pts, thick, side):
        """A flat fin: pts are (x, out) pairs, standing out along side."""
        bm = acc(group, key)
        across = V(1, 0, 0).cross(side)
        a = [bm.verts.new(V(x, 0, 0) + side * o + across * thick) for x, o in pts]
        b = [bm.verts.new(V(x, 0, 0) + side * o - across * thick) for x, o in pts]
        bm.faces.new(a)
        bm.faces.new(b[::-1])
        for i in range(len(pts)):
            j = (i + 1) % len(pts)
            bm.faces.new((a[i], b[i], b[j], a[j]))

    for side, tall in ((V(0, 0, 1), 0.50), (V(0, 0, -1), 0.40), (V(0, 1, 0), 0.38), (V(0, -1, 0), 0.38)):
        fin = [(-0.60, 0.33), (-0.74, tall * 0.92), (-0.82, tall), (-0.98, tall), (-0.99, tall * 0.9), (-0.90, 0.16)]
        blade("KS1_Fins", "chin", fin, 0.012, side)
        tube(acc("KS1_Fins", "brass"), [V(x, 0, 0) + side * o for x, o in fin[:5]], 0.017, 8)
    sphere(acc("KS1_Tail", "tail"), Matrix.Translation(V(-0.90, 0, 0.535)), 0.030, 14, 10)
    cyl(acc("KS1_Fins", "brass"), Matrix.Translation(V(-0.90, 0, 0.508)), 0.026, 0.03, 14)

    for sy in (-1, 1):
        run = [V(-0.60, sy * 0.21, -0.475), V(-0.50, sy * 0.21, -0.50), V(0.42, sy * 0.21, -0.50), V(0.56, sy * 0.20, -0.475)]
        tube(acc("KS1_Skids", "iron"), run, 0.022, 10)
        for x in (-0.44, 0.02, 0.36):
            tube(acc("KS1_Skids", "iron"), [V(x, sy * 0.21, -0.50), V(x, sy * 0.17, -0.37)], 0.017, 8)

    # ------------------------------------------------------------------ propeller and its guard
    lathe(acc("KS1_Stern", "brass"), frame(V(-0.99, 0, 0), V(-1, 0, 0)), [(0.118, -0.03), (0.122, 0.0), (0.095, 0.03), (0.060, 0.045), (0.0, 0.045)], 28, cap0=False)
    for x, r in ((-1.06, 0.292), (-1.17, 0.284)):
        torus(acc("KS1_Stern", "brass"), frame(V(x, 0, 0), V(1, 0, 0), V(0, 0, 1)), r, 0.015, 48, 8)
    for k in range(8):
        a = k / 8 * math.tau + math.pi / 8
        rd = V(0, math.cos(a), math.sin(a))
        tube(acc("KS1_Stern", "brass"), [V(-1.06, 0, 0) + rd * 0.292, V(-1.17, 0, 0) + rd * 0.284], 0.010, 6)
        if k % 2 == 0:
            tube(acc("KS1_Stern", "iron"), [V(-0.90, 0, 0) + rd * 0.19, V(-1.06, 0, 0) + rd * 0.288], 0.014, 8)
    hub = V(-1.115, 0, 0)
    lathe(acc("KS1_Prop", "brass_hi"), frame(hub, V(-1, 0, 0)), [(0.040, -0.08), (0.052, -0.02), (0.050, 0.03), (0.026, 0.075), (0.0, 0.085)], 20)
    for k in range(4):
        R = Matrix.Translation(hub) @ Matrix.Rotation(k / 4 * math.tau, 4, "X")
        rows = []
        for i in range(9):
            t = i / 8
            r = lerp(0.030, 0.262, t)
            w = 0.034 + 0.066 * math.sin(math.pi * clamp(t * 0.86 + 0.08)) ** 0.8
            tw_ = lerp(0.95, 0.45, t)
            ax = V(math.sin(tw_), math.cos(tw_), 0)
            th = lerp(0.010, 0.004, t)
            nrm = V(ax.y, -ax.x, 0)
            rows.append([R @ (V(0, 0, r) + ax * (math.cos(q) * w) + nrm * (math.sin(q) * th)) for q in (j / 10 * math.tau for j in range(10))])
        skin_rings(acc("KS1_Prop", "brass_hi"), rows, True, True)

    # ------------------------------------------------------------------ bow lamp and cabin
    Ml = frame(V(0.905, 0, -0.355), V(1, 0, -0.10), V(0, 0, 1))
    lathe(acc("KS1_Lamp", "brass"), Ml, [(0.040, -0.10), (0.085, -0.03), (0.098, 0.045), (0.086, 0.058), (0.074, 0.040)], 28, cap0=True, cap1=False)
    lathe(acc("KS1_LampLens", "lamp"), Ml, [(0.080, 0.040), (0.050, 0.062), (0.0, 0.070)], 24, cap0=False)

    # His chair, the desk with its dials, two levers and a warm lamp overhead.
    rbox(acc("KS1_Cabin", "leather"), Matrix.Translation(V(0.36, 0, -0.03)) @ Matrix.Rotation(-0.16, 4, "Y"), 0.08, 0.34, 0.40, 0.035, 3)
    rbox(acc("KS1_Cabin", "leather"), Matrix.Translation(V(0.50, 0, -0.30)), 0.30, 0.34, 0.08, 0.03, 3)
    Md = Matrix.Translation(V(0.865, 0, -0.205)) @ Matrix.Rotation(-0.62, 4, "Y")
    rbox(acc("KS1_Cabin", "leather"), Md, 0.05, 0.40, 0.15, 0.020, 3)
    torus(acc("KS1_Cabin", "brass"), Md @ Matrix.Translation(V(0, 0, 0.078)) @ Matrix.Diagonal((0.12, 1, 1, 1)), 0.195, 0.010, 28, 6)
    for y, r in ((-0.14, 0.044), (-0.04, 0.036), (0.05, 0.044), (0.15, 0.036)):
        Mg = Md @ frame(V(-0.028, y, 0.012), V(-1, 0, 0), V(0, 0, 1))
        cyl(acc("KS1_Cabin", "cream"), Mg, r, 0.012, 20)
        torus(acc("KS1_Cabin", "brass_hi"), Mg @ Matrix.Translation(V(0, 0, 0.006)), r, 0.008, 20, 6)
        rbox(acc("KS1_Cabin", "red"), Mg @ Matrix.Rotation(y * 9, 4, "Z") @ Matrix.Translation(V(0, r * 0.35, 0.010)), 0.008, r * 0.8, 0.006, 0.0)
    for y in (-0.10, 0.10):
        tube(acc("KS1_Cabin", "steel"), [V(0.78, y, -0.30), V(0.755, y, -0.145)], 0.012, 8)
        sphere(acc("KS1_Cabin", "red"), Matrix.Translation(V(0.753, y, -0.13)), 0.026, 14, 10)
    sphere(acc("KS1_CabinLamp", "lamp"), Matrix.Translation(V(0.33, 0, 0.36)), 0.034, 14, 10)

    for group, kind, vs, faces, cols in kestrel:
        bm = acc(group, kind)
        own = bm.verts.layers.float_color["Own"]
        vm = []
        for p, c in zip(vs, cols):
            v = bm.verts.new(p)
            v[own] = (*c, 1.0)
            vm.append(v)
        for f in faces:
            try:
                bm.faces.new([vm[i] for i in f])
            except ValueError:
                pass

    build_modules(acc)

    # ------------------------------------------------------------------ paint, shade, export
    built = []
    for (group, key), bm in parts.items():
        if group != "KS1_Name" and key != "glass_glint" and not group.startswith("Mod_Pilot"):
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.normal_update()
        built.append((group, key, bm))
    # The cabin's wall is seen from inside.
    for group, key, bm in built:
        if group == "KS1_Cabin" and key == "wood":
            wall = [f for f in bm.faces if abs((f.calc_center_median() - BOW).length - (BOW_R - 0.022)) < 0.004]
            for f in wall:
                if f.normal.dot(f.calc_center_median() - BOW) > 0:
                    f.normal_flip()
            bm.normal_update()

    def tree(keep):
        t = bmesh.new()
        for group, key, bm in built:
            if "alpha" in PALETTE[key] or not keep(group):
                continue
            tmp = bpy.data.meshes.new("t")
            bm.to_mesh(tmp)
            t.from_mesh(tmp)
            bpy.data.meshes.remove(tmp)
        res = BVHTree.FromBMesh(t)
        t.free()
        return res

    core = tree(lambda g: g.startswith("KS1_") and g != "KS1_Name")
    trees = {}
    for group in {g for g, _, _ in built if g.startswith("Mod_")}:
        fam = "Mod_Pilot" if group.startswith("Mod_Pilot") else group
        trees[group] = tree(lambda g, fam=fam: g.startswith("KS1_") or g.startswith(fam))

    pivots = {"KS1_Prop": hub, "Mod_PilotHead": TO_SUB @ NECK, "Mod_DrillBit": DRILL}
    by_group = {}
    tris = 0
    counts = {}
    for group, key, bm in built:
        bvh = trees.get(group, core)
        own = bm.verts.layers.float_color["Own"]
        bm.verts.index_update()
        cur = curvature(bm)
        cols = []
        for v in bm.verts:
            n = v.normal if v.normal.length > 1e-6 else V(0, 0, 1)
            ao = 1.0
            if group != "KS1_Name" and "alpha" not in PALETTE[key] and "emit" not in PALETTE[key]:
                x, y, z = basis(n)
                occ = 0.0
                for d in AO_DIRS:
                    hit = bvh.ray_cast(v.co + n * 0.006, x * d.x + y * d.y + z * d.z, AO_DIST)
                    if hit[0] is not None:
                        occ += 1.0 - hit[3] / AO_DIST
                ao = clamp(1.0 - occ / len(AO_DIRS) * 1.25)
            o = tuple(v[own][:3]) if PALETTE[key].get("fx") == "own" else None
            cols.append(paint(key, v.co, n, ao, cur[v.index], o))
        if group in pivots:
            bmesh.ops.translate(bm, vec=-pivots[group], verts=bm.verts[:])
        me = bpy.data.meshes.new(f"{group}_{key}")
        bm.verts.layers.float_color.remove(own)
        bm.to_mesh(me)
        t = sum(len(p.vertices) - 2 for p in me.polygons)
        tris += t
        counts[group] = counts.get(group, 0) + t
        bm.free()
        ca = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
        for i, c in enumerate(cols):
            ca.data[i].color = (to_lin(c[0]), to_lin(c[1]), to_lin(c[2]), 1.0)
        # Smooth, with the real corners kept: Blender splits those on the way out.
        for p in me.polygons:
            p.use_smooth = True
        try:
            me.set_sharp_from_angle(angle=math.radians(48))
        except Exception:  # noqa: BLE001
            pass
        ob = bpy.data.objects.new(f"{group}_{key}", me)
        ob.location = pivots.get(group, V(0, 0, 0))
        bpy.context.collection.objects.link(ob)
        ob.data.materials.append(mats[key])
        by_group.setdefault(group, []).append(ob)

    bpy.context.preferences.filepaths.save_version = 0  # no .blend1 beside it
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT, compress=True)
    bpy.ops.export_scene.gltf(filepath=GLB_OUT, export_format="GLB", export_apply=True, export_animations=False)
    compact_glb(GLB_OUT)
    print("KS-1 parts:", ", ".join(f"{g} {n}" for g, n in sorted(counts.items(), key=lambda kv: -kv[1])))
    print(f"KS-1: {len(built)} meshes, {tris} triangles, {os.path.getsize(GLB_OUT) // 1024} KB -> {GLB_OUT}")
    if RENDER_DIR:
        render(by_group, RENDER_DIR)


# =============================================================================
# The parts Kestrel can fit: each told apart by its shape and one main colour
# =============================================================================
DRILL = V(1.03, 0.0, -0.375)


def build_modules(acc):
    # Cargo: an ochre hold under the keel, brass straps and a clasp.
    g = "Mod_Cargo"
    c = V(-0.24, 0, -0.545)
    prof = [(0.0, -0.40), (0.075, -0.395), (0.125, -0.35), (0.140, -0.28), (0.140, 0.28), (0.125, 0.35), (0.075, 0.395), (0.0, 0.40)]
    lathe(acc(g, "ochre"), frame(c, V(1, 0, 0), V(0, 0, 1)) @ Matrix.Diagonal((1.0, 1.75, 1.0, 1)), prof, 40)
    for dx in (-0.24, 0.0, 0.24):
        torus(acc(g, "brass"), frame(c + V(dx, 0, 0), V(1, 0, 0), V(0, 0, 1)), 0.143, 0.015, 40, 8, scale=(1.0, 1.74))
    for sy in (-1, 1):
        rbox(acc(g, "brass_hi"), Matrix.Translation(c + V(0.12, sy * 0.246, 0.0)), 0.09, 0.022, 0.075, 0.008)
        rbox(acc(g, "iron"), Matrix.Translation(c + V(-0.12, sy * 0.246, 0.0)), 0.15, 0.010, 0.10, 0.004)

    # Floodlights: two big cream bowls on brackets below the window.
    g = "Mod_Lights"
    for sy in (-1, 1):
        root, at = V(0.50, sy * 0.46, -0.22), V(0.66, sy * 0.60, -0.20)
        tube(acc(g, "iron"), [root, V(0.54, sy * 0.58, -0.22), at], 0.026, 10)
        M = frame(at + V(0.06, 0, 0), V(1, sy * 0.10, -0.06), V(0, 0, 1))
        lathe(acc(g, "white"), M, [(0.0, -0.15), (0.060, -0.135), (0.112, -0.06), (0.128, 0.03), (0.128, 0.06)], 32, cap1=False)
        lathe(acc(g, "brass"), M, [(0.108, 0.048), (0.138, 0.050), (0.142, 0.080), (0.112, 0.086)], 32, closed_profile=True)
        lathe(acc(g, "lamp"), M, [(0.112, 0.062), (0.070, 0.092), (0.0, 0.104)], 28, cap0=False)
        for ang in (0.0, math.pi / 2):
            d = V(math.cos(ang), math.sin(ang), 0)
            tube(acc(g, "brass"), [M @ (d * r + V(0, 0, z)) for r, z in ((-0.126, 0.08), (-0.07, 0.112), (0.0, 0.122), (0.07, 0.112), (0.126, 0.08))], 0.008, 6)

    # Grabber: a brass arm with fat joints and steel jaws, folded under the chin.
    g = "Mod_Grabber"
    sh, el, wr = V(0.36, 0, -0.50), V(0.60, 0, -0.68), V(0.92, 0, -0.60)
    rbox(acc(g, "iron"), Matrix.Translation(V(0.36, 0, -0.46)), 0.16, 0.14, 0.07, 0.014)
    for p, r in ((sh, 0.062), (el, 0.054), (wr, 0.046)):
        cyl(acc(g, "brass_hi"), frame(p, V(0, 1, 0)), r, 0.12, 24)
        for sy in (-1, 1):
            hexnut(acc(g, "iron"), p + V(0, sy * 0.060, 0), V(0, sy, 0), 0.022, 0.010)
    tube(acc(g, "brass"), [sh, el], 0.036, 14)
    tube(acc(g, "steel"), [sh + V(0.08, 0, 0.012), el + V(0.05, 0, 0.055)], 0.013, 8)
    tube(acc(g, "brass"), [el, wr], 0.030, 14)
    for s in (-1, 1):
        jaw = [wr + V(0.03, 0, s * 0.02), wr + V(0.11, 0, s * 0.10), wr + V(0.21, 0, s * 0.085), wr + V(0.27, 0, s * 0.012)]
        tube(acc(g, "steel"), jaw, lambda t: 0.026 * (1 - t * 0.55), 10)

    # Booster: two iron jets at the stern with a hot throat.
    g = "Mod_Booster"
    for sy in (-1, 1):
        at = V(-0.86, sy * 0.44, -0.12)
        rbox(acc(g, "iron_dk"), Matrix.Translation(V(-0.80, sy * 0.33, -0.09)), 0.20, 0.16, 0.05, 0.010)
        M = frame(at, V(-1, 0, 0), V(0, 0, 1))
        lathe(acc(g, "iron"), M, [(0.0, -0.27), (0.050, -0.255), (0.095, -0.18), (0.112, -0.06), (0.108, 0.10), (0.082, 0.16), (0.118, 0.26), (0.100, 0.26), (0.066, 0.17)], 32, cap1=False)
        for z, r in ((-0.10, 0.112), (0.07, 0.113)):
            torus(acc(g, "brass"), M @ Matrix.Translation(V(0, 0, z)), r, 0.014, 32, 8)
        torus(acc(g, "brass_hi"), M @ Matrix.Translation(V(0, 0, 0.258)), 0.110, 0.013, 32, 8)
        lathe(acc(g, "hot"), M, [(0.088, 0.215), (0.040, 0.205), (0.0, 0.200)], 24, cap0=False)
        for k in range(5):
            rbox(acc(g, "red"), M @ Matrix.Rotation(k / 5 * math.tau, 4, "Z") @ Matrix.Translation(V(0.112, 0, -0.015)), 0.012, 0.03, 0.09, 0.003, 1)

    # Sonar: a caged glass dome on a mast in front of the hatch.
    g = "Mod_SDome"
    b = V(0.215, 0, 0)
    tube(acc(g, "brass"), [b + V(-0.02, 0, 0.40), b + V(-0.02, 0, 0.60)], 0.030, 14)
    lathe(acc(g, "brass"), Matrix.Translation(b + V(-0.02, 0, 0.60)), [(0.045, -0.02), (0.125, 0.0), (0.135, 0.03), (0.120, 0.045), (0.0, 0.045)], 32)
    top = Matrix.Translation(b + V(-0.02, 0, 0.64))
    sphere(acc(g, "cream"), top @ Matrix.Translation(V(0, 0, 0.045)), 0.052, 18, 12)
    lathe(acc(g, "brass_hi"), top @ Matrix.Translation(V(0, 0, 0.045)) @ frame(V(0, 0, 0), V(0.9, 0, 0.35)), [(0.0, 0.040), (0.070, 0.062), (0.086, 0.085), (0.0, 0.052)], 24)
    lathe(acc(g, "glass"), top, [(math.cos(t) * 0.118, math.sin(t) * 0.150) for t in (i / 12 * math.pi / 2 for i in range(13))], 32, cap0=False)
    for k in range(4):
        a = k / 4 * math.pi
        d = V(math.cos(a), math.sin(a), 0)
        tube(acc(g, "brass"), [top @ (d * math.cos(t) * 0.124 + V(0, 0, math.sin(t) * 0.156)) for t in (i / 18 * math.pi for i in range(19))], 0.0085, 6)
    sphere(acc(g, "brass_hi"), top @ Matrix.Translation(V(0, 0, 0.160)), 0.022, 12, 8)

    # Tractor: a red horseshoe magnet under the belly, wound with copper.
    g = "Mod_Tractor"
    m = V(0.22, 0, -0.47)
    cyl(acc(g, "iron"), Matrix.Translation(m + V(0, 0, 0.0)), 0.075, 0.09, 24)
    arc = [m + V(math.cos(t) * 0.115, 0, -0.165 + math.sin(t) * 0.115) for t in (i / 20 * math.pi for i in range(21))]
    legs = [m + V(0.115, 0, -0.215)] + arc + [m + V(-0.115, 0, -0.215)]
    tube(acc(g, "red"), legs, 0.046, 14)
    for s in (-1, 1):
        cyl(acc(g, "steel"), Matrix.Translation(m + V(s * 0.115, 0, -0.245)), 0.050, 0.07, 18)
    for t in (0.36, 0.44, 0.50, 0.56, 0.64):
        a = t * math.pi
        torus(acc(g, "brass_hi"), frame(m + V(math.cos(a) * 0.115, 0, -0.165 + math.sin(a) * 0.115), V(-math.sin(a), 0, math.cos(a)), V(0, 1, 0)), 0.052, 0.010, 20, 6)

    # Ballast: two white tanks low on the flanks, with red wheels.
    g = "Mod_Ballast"
    for sy in (-1, 1):
        at = V(-0.22, sy * 0.415, -0.315)
        M = frame(at, V(1, 0, 0), V(0, 0, 1))
        lathe(acc(g, "white"), M, [(0.0, -0.42), (0.055, -0.41), (0.092, -0.36), (0.100, -0.30), (0.100, 0.30), (0.092, 0.36), (0.055, 0.41), (0.0, 0.42)], 32)
        for x in (-0.22, 0.22):
            torus(acc(g, "brass"), M @ Matrix.Translation(V(0, 0, x)), 0.101, 0.013, 30, 8)
        torus(acc(g, "red"), M @ Matrix.Translation(V(0, 0, 0.0)), 0.099, 0.012, 30, 8, flat=1.8)
        tube(acc(g, "brass"), [at + V(0.40, 0, 0), at + V(0.48, 0, 0.01), at + V(0.49, -sy * 0.05, 0.10)], 0.016, 8)
        wheel = frame(at + V(0.47, sy * 0.030, 0.0), V(0.3, sy, 0), V(0, 0, 1))
        torus(acc(g, "red"), wheel, 0.050, 0.010, 22, 6)
        for k in range(3):
            q = V(math.cos(k * 2.094), math.sin(k * 2.094), 0) * 0.05
            tube(acc(g, "red"), [wheel @ V(0, 0, 0), wheel @ q], 0.007, 6)

    # Habitat: a green cabin on her back with lit windows and a little chimney for the air.
    g = "Mod_Habitat"
    c = V(-0.50, 0, 0.47)
    M = frame(c, V(1, 0, -0.10), V(0, 0, 1))
    lathe(acc(g, "green"), M, [(0.0, -0.27), (0.10, -0.262), (0.165, -0.22), (0.185, -0.15), (0.185, 0.15), (0.165, 0.22), (0.10, 0.262), (0.0, 0.27)], 40)
    for z in (-0.165, 0.165):
        torus(acc(g, "brass"), M @ Matrix.Translation(V(0, 0, z)), 0.184, 0.015, 40, 8)
    for sy in (-1, 1):
        for dx in (-0.075, 0.075):
            Mw = frame(M @ V(0.035, 0, dx) + V(0, sy * 0.178, 0), V(0, sy, 0.15), V(1, 0, 0))
            lathe(acc(g, "brass_hi"), Mw, [(0.040, 0.0), (0.056, 0.004), (0.056, 0.018), (0.040, 0.020)], 24, closed_profile=True)
            lathe(acc(g, "lamp"), Mw, [(0.044, 0.008), (0.0, 0.016)], 20, cap0=False)
    tube(acc(g, "brass"), [c + V(-0.10, 0, 0.16), c + V(-0.10, 0, 0.26), c + V(-0.15, 0, 0.29)], 0.022, 12)

    # Drill: an iron collar over the chin lamp, and a steel auger that turns.
    g = "Mod_Drill"
    M = frame(DRILL, V(1, 0, 0), V(0, 0, 1))
    lathe(acc(g, "iron"), M, [(0.10, -0.20), (0.135, -0.16), (0.140, -0.02), (0.118, 0.02), (0.0, 0.02)], 32)
    for z in (-0.15, -0.03):
        torus(acc(g, "brass"), M @ Matrix.Translation(V(0, 0, z)), 0.138, 0.014, 32, 8)
    for k in range(6):
        a = k / 6 * math.tau
        rd = M.to_3x3() @ V(math.cos(a), math.sin(a), 0)
        hexnut(acc(g, "brass_hi"), DRILL + V(-0.09, 0, 0) + rd * 0.137, rd, 0.016, 0.010)
    g = "Mod_DrillBit"
    lathe(acc(g, "steel"), M, [(0.070, 0.01), (0.060, 0.10), (0.040, 0.26), (0.016, 0.40), (0.0, 0.44)], 24)
    turns, n = 3.2, 72
    rows = []
    for i in range(n + 1):
        t = i / n
        a = t * turns * math.tau
        z = 0.03 + t * 0.37
        ro = lerp(0.122, 0.026, t ** 1.15)
        ri = lerp(0.050, 0.008, t)
        rows.append([M @ V(math.cos(a) * r, math.sin(a) * r, z + dz) for r, dz in ((ri, -0.012), (ro, -0.004), (ro, 0.004), (ri, 0.012))])
    skin_rings(acc(g, "steel"), rows, True, True)

    # Deep plating: dark bolted hoops over the brass ones, plates between, cheeks on the bow.
    g = "Mod_Plating"
    for x in BANDS:
        sect = [(-0.062, -0.004), (-0.054, 0.034), (0.054, 0.034), (0.062, -0.004)]
        skin_rings(acc(g, "plate"), [[hull_pt(x + dx, a, lift)[0] for dx, lift in sect] for a in ring_pts(x, 72)], closed=True)
        for a in ring_pts(x, 18, 0.1):
            p, nn = hull_pt(x, a, 0.032)
            hexnut(acc(g, "brass_hi"), p, nn, 0.017, 0.012)

    def slab(x0, x1, a0, a1, lift):
        """A curved plate lying on the hull."""
        rows = []
        for i in range(15):
            x = lerp(x0, x1, i / 14)
            row = [hull_pt(x, lerp(a0, a1, j / 14), lift)[0] for j in range(15)]
            row += [hull_pt(x, lerp(a1, a0, j / 14), -0.01)[0] for j in range(15)]
            rows.append(row)
        skin_rings(acc(g, "plate"), rows, True, True)
        for x in (x0 + 0.035, x1 - 0.035):
            for a in (lerp(a0, a1, 0.09), lerp(a0, a1, 0.91)):
                p, nn = hull_pt(x, a, lift)
                hexnut(acc(g, "brass_hi"), p, nn, 0.014, 0.010)

    for x0, x1 in ((-0.62, -0.32), (-0.16, 0.10)):
        for a0, a1 in ((205, 262), (278, 335)):
            slab(x0, x1, math.radians(a0), math.radians(a1), 0.022)
    Mb = frame(BOW, LOOK, V(0, 1, 0))
    for mid in (-52, 0, 52):
        rows = []
        for i in range(13):
            th = math.radians(lerp(103, 138, i / 12))
            row = []
            for lift, order in ((0.044, range(13)), (0.010, range(12, -1, -1))):
                for j in order:
                    ph = math.radians(mid + lerp(-21, 21, j / 12))
                    d = Mb.to_3x3() @ V(math.sin(th) * math.sin(ph), -math.sin(th) * math.cos(ph), math.cos(th))
                    d = V(d.x, d.y, d.z)
                    row.append(BOW + d * (BOW_R + lift))
            rows.append(row)
        # The frame's Y runs either way up the bow, so keep whichever set lands under the window.
        low = sum((p.z for r in rows for p in r)) / (13 * 26)
        if low > BOW.z:
            rows = [[V(p.x, p.y, p.z) for p in r] for r in rows]
        skin_rings(acc(g, "plate"), rows, True, True)

    # The Choir's gift: pale stone laid along her back and brow, with their lights in it.
    g = "Mod_Choir"
    Mr = Mb @ Matrix.Translation(V(0, 0, RIM * BOW_R))
    rr = math.sin(math.acos(RIM)) * BOW_R + 0.066
    up = Mr.to_3x3().inverted() @ V(0, 0, 1)
    a_up = math.atan2(up.y, up.x)
    pts = [Mr @ V(math.cos(a_up + a) * rr, math.sin(a_up + a) * rr, -0.01) for a in (lerp(-1.25, 1.25, i / 32) for i in range(33))]
    tube(acc(g, "stone"), pts, lambda t: 0.034 * math.sin(math.pi * clamp(t * 0.92 + 0.04)) ** 0.5, 12)
    for k, a in enumerate((-0.92, -0.46, 0.0, 0.46, 0.92)):
        d = Mr.to_3x3() @ V(math.cos(a_up + a), math.sin(a_up + a), 0)
        sphere(acc(g, "choir_b" if k % 2 else "choir_a"), Matrix.Translation(Mr @ V(math.cos(a_up + a) * rr, math.sin(a_up + a) * rr, -0.01) + d * 0.020), 0.026, 14, 10)


# =============================================================================
# Pictures to look at while working
# =============================================================================
def render(groups, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 1100, 760
    sc.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("W")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.10, 0.17, 0.19, 1.0)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
    for loc, energy, col in (((2.4, -3.2, 3.2), 260, (1.0, 0.95, 0.86)), ((-3.0, -2.4, 0.6), 90, (0.6, 0.88, 1.0)), ((-0.6, 3.2, 2.4), 160, (0.8, 0.95, 1.0))):
        ld = bpy.data.lights.new("L", type="AREA")
        ld.energy, ld.color, ld.size = energy, col, 2.4
        lo = bpy.data.objects.new("L", ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (-Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    cd = bpy.data.cameras.new("C")
    cd.type = "ORTHO"
    cam = bpy.data.objects.new("C", cd)
    bpy.context.collection.objects.link(cam)
    sc.camera = cam

    def shot(name, mods, yaw, pitch=0.06, scale=2.9, at=V(0.05, 0, 0.05)):
        for grp, obs in groups.items():
            fam = "Mod_Pilot" if grp.startswith("Mod_Pilot") else "Mod_Drill" if grp.startswith("Mod_Drill") else grp
            for o in obs:
                o.hide_render = grp.startswith("Mod_") and fam not in mods
                if grp == "Mod_PilotHead":
                    o.rotation_euler = (0, 0, -0.87 * math.cos(yaw))
        cd.ortho_scale = scale
        d = V(math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch))
        cam.location = at + d * 6
        cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(out_dir, name + ".png")
        bpy.ops.render.render(write_still=True)

    shot("a_side", {"Mod_Pilot"}, 0.26)
    shot("b_front", {"Mod_Pilot"}, 0.95, 0.12)
    shot("c_rear", {"Mod_Pilot"}, -0.8, 0.15)
    shot("d_window", {"Mod_Pilot"}, 0.26, 0.06, 1.25, V(0.55, 0, 0.05))
    shot("e_work", {"Mod_Pilot", "Mod_Cargo", "Mod_Lights", "Mod_Grabber", "Mod_SDome", "Mod_Ballast"}, 0.26, 0.06, 3.1)
    shot("f_all", {g for g in groups if g.startswith("Mod_")}, 0.26, 0.06, 3.3)


if __name__ == "__main__":
    build_ks1()