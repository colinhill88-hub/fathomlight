"""
KD-1 Companion Robot HD: high-fidelity 3D model matching Kestrel HD's
painterly storybook-metal style (per-vertex watercolour mottling, worn edges,
crevice patina & baked raytraced ambient occlusion).

Exports:
  - docs/art/kd1_hd.blend
  - src/art/kd1/kd1_hd.glb
  - Showcase renders into the artifacts directory when --renders=<dir> is passed.

Run:
  blender --background --factory-startup --python scripts/build_kd1_hd.py -- --renders=<dir>
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RENDER_DIR = None
for a in ARGS:
    if a.startswith("--renders="):
        RENDER_DIR = os.path.abspath(a[10:])

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BLEND_OUT = os.path.join(ROOT, "docs", "art", "kd1_hd.blend")
GLB_OUT = os.path.join(ROOT, "src", "art", "kd1", "kd1_hd.glb")
os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)


# =============================================================================
# Maths & Geometry Helpers (matching build_kestrel_hd.py)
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


def lathe(bm, M, prof, segs=32, cap0=True, cap1=True, closed_profile=False, rfun=None):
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


def torus(bm, M, R, r, segs=36, rsegs=12, flat=1.0, scale=(1.0, 1.0)):
    pts = [M @ V(math.cos(a) * R * scale[0], math.sin(a) * R * scale[1], 0.0) for a in (i / segs * math.tau for i in range(segs))]
    return tube(bm, pts, r, rsegs, closed=True, up_hint=M.col[2].to_3d(), flat=flat)


def cyl(bm, M, r, h, segs=20, r2=None):
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r if r2 is None else r2, depth=h, matrix=M)


def sphere(bm, M, r, u=20, v=12):
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=r, matrix=M)


def rbox(bm, M, sx, sy, sz, bevel=0.008, segs=2):
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=M @ Matrix.Diagonal((sx, sy, sz, 1.0)))
    edges = list({e for v in res["verts"] for e in v.link_edges})
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, offset_type="OFFSET", segments=segs, profile=0.5, affect="EDGES", clamp_overlap=True)


def dome_rivet(bm, pos, normal, r=0.010):
    M = frame(pos, normal)
    lathe(bm, M, [(0.0, r * 0.65), (r * 0.72, r * 0.50), (r, r * 0.14), (r, 0.0), (0.0, 0.0)], 12)


def hexnut(bm, pos, normal, r=0.012, h=0.008):
    M = frame(pos, normal)
    cyl(bm, M @ Matrix.Translation(V(0, 0, h * 0.5)), r, h, 6)
    dome_rivet(bm, pos + normal.normalized() * h * 0.85, normal, r * 0.52)


# =============================================================================
# Painterly PBR Materials + Baked AO Vertex Painting (matches Kestrel HD!)
# =============================================================================
PALETTE = {
    "yellow":    ("#c89b3e", 0.44, 0.12, None, 0.0, 1.0),
    "yellow_dk": ("#8f6a28", 0.52, 0.15, None, 0.0, 1.0),
    "steel":     ("#525d62", 0.42, 0.68, None, 0.0, 1.0),
    "steel_dk":  ("#2b3337", 0.48, 0.62, None, 0.0, 1.0),
    "gunmetal":  ("#21272b", 0.42, 0.75, None, 0.0, 1.0),
    "brass":     ("#b68b3c", 0.32, 0.84, None, 0.0, 1.0),
    "brass_hi":  ("#e0ba68", 0.24, 0.90, None, 0.0, 1.0),
    "brass_dk":  ("#6e5222", 0.46, 0.72, None, 0.0, 1.0),
    "copper":    ("#a85832", 0.36, 0.82, None, 0.0, 1.0),
    "rubber":    ("#1a1e20", 0.78, 0.05, None, 0.0, 1.0),
    "hazard":    ("#1b1a16", 0.65, 0.08, None, 0.0, 1.0),
    "amber":     ("#ffb848", 0.18, 0.0, "#ffaa2e", 3.6, 1.0),
    "cyan":      ("#7af2e8", 0.18, 0.0, "#5ee8dc", 2.8, 1.0),
    "lime":      ("#c4f038", 0.18, 0.0, "#b8f028", 2.6, 1.0),
    "glass":     ("#9ed4d2", 0.08, 0.0, None, 0.0, 0.28),
}


def make_materials():
    mats = {}
    for key, (hx, rough, metal, em_hex, em_str, alpha) in PALETTE.items():
        mat = bpy.data.materials.new(name=f"KD1_{key}")
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if alpha < 0.99:
            bsdf.inputs["Alpha"].default_value = alpha
            bsdf.inputs["Base Color"].default_value = (*[to_lin(c) for c in hex_srgb(hx)], alpha)
            if "Coat Weight" in bsdf.inputs:
                bsdf.inputs["Coat Weight"].default_value = 0.85
            mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "BLEND"
        else:
            vc = nt.nodes.new("ShaderNodeVertexColor")
            vc.layer_name = "Col"
            nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
        if em_hex:
            bsdf.inputs["Emission Color"].default_value = (*[to_lin(c) for c in hex_srgb(em_hex)], 1.0)
            bsdf.inputs["Emission Strength"].default_value = em_str
        mats[key] = mat
    return mats


def make_ao_dirs(n=16):
    dirs = []
    ga = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        z = (i + 0.5) / n
        r = math.sqrt(max(0.0, 1.0 - z * z))
        a = ga * i
        dirs.append(V(math.cos(a) * r, math.sin(a) * r, z))
    return dirs


AO_DIRS = make_ao_dirs(16)


def paint_and_ao(obj, bvh, mat_key):
    hx, _, metal, em_hex, _, alpha = PALETTE[mat_key]
    if alpha < 0.99:
        return
    base = hex_srgb(hx)
    me = obj.data
    col_attr = me.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
    is_brass = mat_key.startswith("brass") or mat_key == "copper"
    is_yellow = mat_key.startswith("yellow")
    is_em = em_hex is not None

    # Precompute per-vertex AO + curvature/mottle
    vcols = []
    for v in me.vertices:
        p = v.co
        nrm = v.normal.normalized() if v.normal.length > 1e-6 else V(0, 0, 1)
        if is_em:
            vcols.append((to_lin(base[0]), to_lin(base[1]), to_lin(base[2]), 1.0))
            continue
        xax, yax, zax = basis(nrm)
        occ = 0.0
        for d in AO_DIRS:
            wd = xax * d.x + yax * d.y + zax * d.z
            hit = bvh.ray_cast(p + nrm * 0.003, wd, 0.32)
            if hit[0] is not None:
                occ += 1.0 - clamp(hit[3] / 0.32)
        ao = clamp(1.0 - (occ / len(AO_DIRS)) * 1.15, 0.34, 1.0)
        # Painterly gouache mottling + patina in crevices + worn edge highlights
        m1 = nz(p, 5.5) * 0.55 + nz(p, 14.0, (3.1, 1.7, 2.3)) * 0.30 + nz(p, 32.0, (7.4, 2.2, 5.1)) * 0.15
        crevice = 1.0 - ao
        r, g, b = base
        # Warm highlight lift on upward faces, cool ocean shade underneath
        up = clamp(nrm.z * 0.5 + 0.5)
        shade = (0.86 + 0.24 * up) * (0.92 + 0.16 * m1) * (0.48 + 0.52 * ao)
        r *= shade
        g *= shade
        b *= shade
        if is_brass:
            # Subtle verdigris patina in crevices
            r = r * (1.0 - crevice * 0.35) + 0.16 * crevice * 0.35
            g = g * (1.0 - crevice * 0.35) + 0.38 * crevice * 0.35
            b = b * (1.0 - crevice * 0.35) + 0.34 * crevice * 0.35
        elif is_yellow:
            # Subtle salt-wear & warm ochre variation on painted yellow hull
            r += m1 * 0.05
            g += m1 * 0.03 - crevice * 0.04
            b -= crevice * 0.03
        elif metal > 0.5:
            # Subtle edge wear brightness on gunmetal/steel
            wear = clamp((m1 - 0.15) * 0.4, 0.0, 0.14) * ao
            r += wear * 0.9
            g += wear * 0.95
            b += wear * 1.0
        vcols.append((to_lin(clamp(r)), to_lin(clamp(g)), to_lin(clamp(b)), 1.0))

    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            col_attr.data[li].color = vcols[vi]


# =============================================================================
# Build KD-1 Companion Robot (facing -Y front, +Z up, ~0.85m tall)
# =============================================================================
def build_kd1():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = make_materials()
    parts = {}

    def acc(name, mat_key):
        key = (name, mat_key)
        if key not in parts:
            parts[key] = bmesh.new()
        return parts[key]

    # 1. Main squat rounded Kestrel-yellow pressure hull (sculpted superellipsoid lathe)
    # Center around z = 0.0, width X = ~0.58, depth Y = ~0.50, height Z = ~0.42
    hull_prof = [
        (0.0, -0.19),
        (0.16, -0.185),
        (0.24, -0.155),
        (0.285, -0.09),
        (0.295, 0.01),
        (0.285, 0.11),
        (0.245, 0.175),
        (0.185, 0.205),
        (0.0, 0.210),
    ]
    lathe(acc("KD1_Hull", "yellow"), Matrix.Identity(4), hull_prof, segs=44,
          rfun=lambda a, z: (1.06 - 0.10 * math.sin(a) ** 2) * (1.0 - 0.04 * (z > 0.12)))

    # Riveted gunmetal-steel armored belly pan hugging the lower hull
    belly_prof = [
        (0.0, -0.205),
        (0.18, -0.198),
        (0.255, -0.165),
        (0.296, -0.095),
        (0.304, -0.045),
        (0.295, -0.032),
        (0.260, -0.032),
    ]
    lathe(acc("KD1_Belly", "steel"), Matrix.Identity(4), belly_prof, segs=44,
          rfun=lambda a, z: 1.06 - 0.10 * math.sin(a) ** 2)

    # Recessed dark seam collar dividing yellow upper hull & steel belly + bolts all around!
    torus(acc("KD1_HullTrim", "brass_dk"), Matrix.Translation(V(0, 0, -0.036)), 0.302, 0.011, 48, 10, scale=(1.06, 0.96))
    for i in range(16):
        a = i / 16 * math.tau
        px = math.cos(a) * 0.320
        py = math.sin(a) * 0.290
        nrm = V(math.cos(a), math.sin(a), 0.05).normalized()
        dome_rivet(acc("KD1_HullTrim", "brass_hi"), V(px, py, -0.036), nrm, 0.0085)

    # Diagonal hazard stripe armor plate on front-right cheek + recessed cooling louvres on flanks
    for sx in (-1, 1):
        # Front cheek bumper guards
        M = frame(V(sx * 0.19, -0.22, 0.02), V(sx * 0.55, -0.82, 0.10).normalized(), V(0, 0, 1))
        rbox(acc("KD1_CheekPlate", "steel_dk"), M, 0.095, 0.075, 0.022, 0.006, 2)
        for k in range(-1, 2):
            rbox(acc("KD1_Hazard", "hazard"), M @ Matrix.Translation(V(k * 0.024, 0.0, 0.010)) @ Matrix.Rotation(0.45, 4, "Z"), 0.011, 0.055, 0.006, 0.002, 1)
        # Rear-side cooling vents
        Mv = frame(V(sx * 0.25, 0.14, 0.05), V(sx * 0.85, 0.52, 0.12).normalized(), V(0, 0, 1))
        rbox(acc("KD1_Vents", "gunmetal"), Mv, 0.085, 0.075, 0.016, 0.005, 2)
        for k in range(-2, 3):
            rbox(acc("KD1_Vents", "brass_dk"), Mv @ Matrix.Translation(V(0, k * 0.013, 0.008)), 0.068, 0.005, 0.008, 0.0015, 1)

    # Front nose status badge & twin micro-headlamps
    Mfront = frame(V(0, -0.285, 0.045), V(0, -1, 0.12).normalized(), V(1, 0, 0))
    rbox(acc("KD1_Badge", "brass"), Mfront, 0.14, 0.062, 0.020, 0.006, 2)
    rbox(acc("KD1_Badge", "gunmetal"), Mfront @ Matrix.Translation(V(0, 0, 0.008)), 0.115, 0.040, 0.010, 0.003, 1)
    for sx in (-1, 1):
        cyl(acc("KD1_Badge", "brass_hi"), Mfront @ Matrix.Translation(V(sx * 0.038, 0, 0.014)), 0.014, 0.010, 18)
        sphere(acc("KD1_Lamps", "amber"), Mfront @ Matrix.Translation(V(sx * 0.038, 0, 0.019)), 0.010, 14, 8)

    # Rear compact battery cell & copper power conduit
    Mback = frame(V(0, 0.285, 0.02), V(0, 1, 0.05).normalized(), V(1, 0, 0))
    rbox(acc("KD1_Battery", "steel_dk"), Mback, 0.19, 0.13, 0.075, 0.012, 2)
    torus(acc("KD1_Battery", "brass"), Mback @ Matrix.Translation(V(0, 0, 0.038)), 0.042, 0.007, 24, 8)
    cyl(acc("KD1_Battery", "cyan"), Mback @ Matrix.Translation(V(0, 0, 0.040)), 0.028, 0.006, 20)
    for sx in (-1, 1):
        hexnut(acc("KD1_Battery", "brass_hi"), V(sx * 0.075, 0.322, 0.065), V(0, 1, 0), 0.010, 0.007)
        hexnut(acc("KD1_Battery", "brass_hi"), V(sx * 0.075, 0.322, -0.025), V(0, 1, 0), 0.010, 0.007)
    # Coiled copper power hose looping from battery into upper dome collar
    tube(acc("KD1_Hose", "copper"), [V(0.08, 0.29, 0.06), V(0.14, 0.27, 0.13), V(0.13, 0.19, 0.19), V(0.08, 0.15, 0.21)], 0.011, 12)

    # 2. Signature Observation Glass Dome + Bolted Brass Collar + Articulated Camera Eye!
    # Heavy bolted brass collar flange
    lathe(acc("KD1_DomeCollar", "brass"), Matrix.Translation(V(0, -0.01, 0.185)),
          [(0.172, 0.0), (0.205, 0.005), (0.212, 0.022), (0.198, 0.040), (0.168, 0.042), (0.158, 0.012)], 44, closed_profile=True)
    for i in range(12):
        a = i / 12 * math.tau
        hexnut(acc("KD1_DomeCollar", "brass_hi"), V(math.cos(a) * 0.198, -0.01 + math.sin(a) * 0.198, 0.222), V(math.cos(a) * 0.25, math.sin(a) * 0.25, 1.0).normalized(), 0.009, 0.007)

    # Internal dark gimbal housing & expressive camera eyeball (looking forward -Y!)
    eyec = V(0.0, -0.015, 0.285)
    cyl(acc("KD1_EyeRig", "steel_dk"), Matrix.Translation(V(0, -0.015, 0.215)), 0.042, 0.08, 20)
    # Gimbal yoke arms
    for sx in (-1, 1):
        rbox(acc("KD1_EyeRig", "brass_dk"), Matrix.Translation(V(sx * 0.095, -0.015, 0.255)), 0.016, 0.032, 0.085, 0.004, 2)
    # Camera eyeball sphere
    sphere(acc("KD1_Eye", "gunmetal"), Matrix.Translation(eyec), 0.084, 28, 18)
    # Brass lens barrel & concentric stepped rings facing -Y
    Meye = frame(eyec + V(0, -0.072, 0.0), V(0, -1, 0), V(1, 0, 0))
    lathe(acc("KD1_Eye", "brass_hi"), Meye, [(0.044, -0.010), (0.056, -0.008), (0.058, 0.016), (0.046, 0.022), (0.036, 0.012)], 32, closed_profile=True)
    cyl(acc("KD1_Eye", "rubber"), Meye @ Matrix.Translation(V(0, 0, 0.008)), 0.040, 0.014, 28)
    # Glowing warm-amber iris core + bright pupil glint!
    sphere(acc("KD1_EyeIris", "amber"), Meye @ Matrix.Translation(V(0, 0, 0.014)), 0.031, 20, 12)
    # Curved eyelid brow visor over top of eyeball (gives KD-1 adorable expressive personality!)
    torus(acc("KD1_Eye", "yellow"), frame(eyec + V(0, -0.01, 0.025), V(0, -0.35, 0.94).normalized(), V(1, 0, 0)), 0.088, 0.012, 28, 8)

    # Clear curved glass dome over the eye
    dome_prof = []
    for i in range(18):
        th = (i / 17) * (math.pi * 0.49)
        dome_prof.append((math.sin(th) * 0.172, math.cos(th) * 0.168))
    dome_prof.reverse()
    lathe(acc("KD1_GlassDome", "glass"), Matrix.Translation(V(0, -0.01, 0.222)), dome_prof, segs=44, cap0=False, cap1=False)
    # Brass protective rib arching over the back of the glass dome
    arch_pts = [V(math.sin(a) * 0.180, -0.01 + 0.025, 0.222 + math.cos(a) * 0.176) for a in (-1.25 + i / 20 * 2.50 for i in range(21))]
    tube(acc("KD1_DomeArch", "brass_dk"), arch_pts, 0.009, 8)

    # 3. Springy Coiled Brass Antenna on top of the dome!
    ant_base = V(-0.065, 0.04, 0.375)
    cyl(acc("KD1_Antenna", "brass"), frame(ant_base, V(-0.22, 0.15, 0.96).normalized()), 0.018, 0.022, 16)
    # Helical spring coil + whip mast
    coil_pts = []
    for i in range(28):
        t = i / 27
        ang = t * math.tau * 3.0
        coil_pts.append(ant_base + V(-0.01 * t + math.cos(ang) * 0.011, 0.008 * t + math.sin(ang) * 0.011, 0.012 + t * 0.048))
    tube(acc("KD1_Antenna", "brass_hi"), coil_pts, 0.0036, 6)
    whip_pts = [ant_base + V(-0.012 - 0.04 * t, 0.010 + 0.03 * t, 0.058 + 0.15 * t) for t in (i / 10 for i in range(11))]
    tube(acc("KD1_Antenna", "steel"), whip_pts, lambda t: 0.0055 * (1 - t * 0.45), 8)
    sphere(acc("KD1_AntennaTip", "amber"), Matrix.Translation(whip_pts[-1]), 0.017, 16, 10)

    # 4. Twin Chunky Lateral Ducted-Fan Thrusters (like cute articulated ears!)
    for sx in (-1, 1):
        # Strut arm from hull to ducted fan
        strut_m = frame(V(sx * 0.315, 0.01, 0.04), V(sx, 0, 0.08).normalized(), V(0, 1, 0))
        cyl(acc("KD1_Thrusters", "steel_dk"), strut_m, 0.032, 0.10, 16)
        torus(acc("KD1_Thrusters", "brass"), frame(V(sx * 0.32, 0.01, 0.04), V(sx, 0, 0.08).normalized()), 0.037, 0.008, 20, 8)
        # Ducted fan shroud (slightly angled back for dynamic hover!)
        Mfan = frame(V(sx * 0.405, 0.015, 0.045), V(0, 0.96, -0.28).normalized(), V(sx, 0, 0))
        shroud_prof = [
            (0.086, -0.095), (0.102, -0.085), (0.112, -0.045), (0.110, 0.045),
            (0.096, 0.090), (0.082, 0.095), (0.078, 0.075), (0.084, -0.075),
        ]
        lathe(acc("KD1_Thrusters", "steel"), Mfan, shroud_prof, segs=32, closed_profile=True)
        # Brass intake & exhaust bevel rings
        torus(acc("KD1_Thrusters", "brass_hi"), Mfan @ Matrix.Translation(V(0, 0, -0.088)), 0.095, 0.009, 32, 8)
        torus(acc("KD1_Thrusters", "brass_dk"), Mfan @ Matrix.Translation(V(0, 0, 0.088)), 0.088, 0.008, 32, 8)
        # Yellow top racing stripe fairing on each thruster pod
        rbox(acc("KD1_Thrusters", "yellow"), Mfan @ Matrix.Translation(V(sx * 0.01, 0.106, -0.005)), 0.052, 0.022, 0.115, 0.006, 2)
        # Hub + 5-blade pitched impeller rotor inside the duct!
        cyl(acc("KD1_Thrusters", "brass"), Mfan, 0.024, 0.09, 16)
        sphere(acc("KD1_Thrusters", "brass_hi"), Mfan @ Matrix.Translation(V(0, 0, -0.045)), 0.024, 14, 8)
        for b in range(5):
            ba = b / 5 * math.tau
            Mb = Mfan @ Matrix.Rotation(ba, 4, "Z") @ Matrix.Translation(V(0.052, 0, 0)) @ Matrix.Rotation(0.42, 4, "X")
            rbox(acc("KD1_Thrusters", "gunmetal"), Mb, 0.058, 0.022, 0.006, 0.002, 1)
        # Glowing cyan/lime thruster exhaust ring at rear
        torus(acc("KD1_Exhaust", "cyan"), Mfan @ Matrix.Translation(V(0, 0, 0.065)), 0.068, 0.007, 28, 8)

    # 5. Folding Ventral Welding Arm & Plasma-Arc Torch + Hauling Cradle Prongs!
    # Turret base under chin
    Mtur = Matrix.Translation(V(0.0, -0.11, -0.195))
    cyl(acc("KD1_WeldArm", "steel_dk"), Mtur, 0.048, 0.042, 20)
    torus(acc("KD1_WeldArm", "brass"), Matrix.Translation(V(0, -0.11, -0.210)), 0.044, 0.007, 24, 8)
    # Upper arm + hydraulic piston
    p_sh = V(0.0, -0.11, -0.215)
    p_el = V(0.04, -0.22, -0.305)
    p_wr = V(0.02, -0.34, -0.260)
    p_tip = V(0.01, -0.415, -0.242)
    tube(acc("KD1_WeldArm", "steel"), [p_sh, p_el], 0.019, 12)
    tube(acc("KD1_WeldArm", "brass_hi"), [p_sh + V(0, 0.02, -0.01), p_el + V(0, 0.015, -0.018)], 0.008, 8)
    sphere(acc("KD1_WeldArm", "brass"), Matrix.Translation(p_el), 0.026, 16, 10)
    # Forearm & welding torch head
    tube(acc("KD1_WeldArm", "gunmetal"), [p_el, p_wr], 0.016, 12)
    sphere(acc("KD1_WeldArm", "brass_dk"), Matrix.Translation(p_wr), 0.021, 14, 8)
    Mtorch = frame(p_wr, (p_tip - p_wr).normalized(), V(0, 0, 1))
    lathe(acc("KD1_WeldArm", "copper"), Mtorch, [(0.018, 0.0), (0.022, 0.025), (0.014, 0.060), (0.008, 0.075), (0.0, 0.075)], 18)
    sphere(acc("KD1_WeldTip", "cyan"), Matrix.Translation(p_tip), 0.011, 12, 8)

    # Fold-under cargo hauling cradle prongs on rear belly
    for sx in (-1, 1):
        prong = [V(sx * 0.13, 0.06, -0.18), V(sx * 0.14, 0.04, -0.255), V(sx * 0.09, -0.01, -0.275)]
        tube(acc("KD1_Cradle", "steel_dk"), prong, 0.011, 8)
        dome_rivet(acc("KD1_Cradle", "brass"), V(sx * 0.13, 0.06, -0.182), V(sx * 0.4, 0, -1).normalized(), 0.011)

    # Convert all BMesh parts to Blender objects
    objs = []
    for (name, mat_key), bm in parts.items():
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(f"{name}_{mat_key}")
        bm.normal_update()
        bm.to_mesh(me)
        bm.free()
        for p in me.polygons:
            p.use_smooth = True
        obj = bpy.data.objects.new(f"{name}_{mat_key}", me)
        bpy.context.collection.objects.link(obj)
        obj.data.materials.append(mats[mat_key])
        objs.append((obj, mat_key))

    # Build combined BVH of all opaque parts for crisp cross-part ambient occlusion!
    ao_bm = bmesh.new()
    for obj, mat_key in objs:
        if PALETTE[mat_key][5] < 0.99:
            continue
        ao_bm.from_mesh(obj.data)
    bvh = BVHTree.FromBMesh(ao_bm)
    for obj, mat_key in objs:
        paint_and_ao(obj, bvh, mat_key)
    ao_bm.free()

    # Save .blend and export .glb
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    bpy.ops.export_scene.gltf(filepath=GLB_OUT, export_format="GLB", export_apply=True)
    print(f"SUCCESS KD-1 HD: {len(objs)} meshes -> {GLB_OUT}")

    if RENDER_DIR:
        render_showcase(RENDER_DIR)


def render_showcase(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 960
    sc.render.resolution_y = 720
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "AgX"

    # Rich studio underwater-teal dark backdrop so yellow/brass/glow pop cleanly
    world = bpy.data.worlds.new("Studio")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.025, 0.065, 0.082, 1.0)
    bg.inputs["Strength"].default_value = 1.1

    # 3-point studio lighting (warm sunlit key, cool teal fill, crisp rim)
    def add_light(name, loc, energy, color, size=1.5):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (V(0, 0, 0.08) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        return lo

    add_light("Key", (1.6, -2.0, 1.8), 140, (1.0, 0.94, 0.84), 1.6)
    add_light("Fill", (-2.0, -1.2, 0.6), 55, (0.55, 0.88, 0.96), 2.2)
    add_light("Rim", (0.2, 2.2, 1.4), 95, (0.72, 0.95, 1.0), 1.4)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 58
    cam = bpy.data.objects.new("Cam", cam_data)
    bpy.context.collection.objects.link(cam)
    sc.camera = cam

    views = [
        ("kd1_3q.png",    V(1.48, -1.72, 0.58), V(0.0, -0.05, 0.08)),
        ("kd1_side.png",  V(1.95, -0.08, 0.16), V(0.0, -0.06, 0.06)),
        ("kd1_rear.png",  V(-1.38, 1.65, 0.62), V(0.0, 0.02, 0.08)),
        ("kd1_close.png", V(0.55, -0.92, 0.34), V(0.0, -0.06, 0.14)),
    ]
    for fname, loc, target in views:
        cam.location = loc
        cam.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(out_dir, fname)
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    build_kd1()
