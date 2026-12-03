"""
KS-1 Submersible HD + All 10 Modular Upgrade Parts:
High-fidelity 3D model matching Kestrel HD & KD-1 HD's painterly storybook-metal
aesthetic (per-vertex watercolour mottling, worn edges, brass crevice patina &
baked raytraced ambient occlusion).

Coordinate convention:
  +X = bow (front), -X = stern (back), +Z = up, +/-Y = port/starboard.
  Length ~2.3m (scaled cleanly for Blender & glTF).

Modular upgrade node prefixes (each toggleable independently):
  Mod_Cargo    - Underslung riveted cargo bay pod
  Mod_Lights   - Twin bow floodlight pods with guard cages
  Mod_Grabber  - Articulated ventral salvage grabber arm & pincer claws
  Mod_Booster  - Twin flanked stern booster thruster nacelles
  Mod_SDome    - Armored brass canopy cage & dorsal sonar array
  Mod_Tractor  - Ventral magnetic tow/tractor winch & emitter ring
  Mod_Ballast  - Twin lateral pressurized trim/ballast tanks
  Mod_Habitat  - Extended aft/dorsal auxiliary habitat & air-reserve module
  Mod_Drill    - Bow rotary salvage auger drill & hydraulic chuck
  Mod_Plating  - DP-S heavy bolted deep-sea depth plating & hull ribs

Exports:
  - docs/art/ks1_hd.blend
  - src/art/ks1/ks1_hd.glb
  - Showcase renders into --renders=<dir>

Run:
  blender --background --factory-startup --python scripts/build_ks1_hd.py -- --renders=<dir>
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
BLEND_OUT = os.path.join(ROOT, "docs", "art", "ks1_hd.blend")
GLB_OUT = os.path.join(ROOT, "src", "art", "ks1", "ks1_hd.glb")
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
    lathe(bm, M, [(0.0, r * 0.65), (r * 0.72, r * 0.50), (r, r * 0.14), (r, 0.0), (0.0, 0.0)], 10)


def hexnut(bm, pos, normal, r=0.016, h=0.010):
    M = frame(pos, normal)
    cyl(bm, M @ Matrix.Translation(V(0, 0, h * 0.5)), r, h, 6)
    dome_rivet(bm, pos + normal.normalized() * h * 0.85, normal, r * 0.52)


# =============================================================================
# Painterly PBR Materials + Baked AO (KS-1 Charcoal, Chrome, Brass & Lime!)
# =============================================================================
PALETTE = {
    "hull":      ("#2e363c", 0.40, 0.66, None, 0.0, 1.0),
    "hull_dk":   ("#1c2226", 0.48, 0.60, None, 0.0, 1.0),
    "steel":     ("#5a666c", 0.36, 0.74, None, 0.0, 1.0),
    "chrome":    ("#aebac2", 0.20, 0.92, None, 0.0, 1.0),
    "brass":     ("#b88e3e", 0.30, 0.85, None, 0.0, 1.0),
    "brass_hi":  ("#e2be6c", 0.22, 0.90, None, 0.0, 1.0),
    "brass_dk":  ("#6e5222", 0.45, 0.74, None, 0.0, 1.0),
    "yellow":    ("#c4963c", 0.44, 0.14, None, 0.0, 1.0),
    "copper":    ("#a85832", 0.34, 0.82, None, 0.0, 1.0),
    "armor":     ("#3a4448", 0.46, 0.76, None, 0.0, 1.0),
    "rubber":    ("#181c1e", 0.78, 0.06, None, 0.0, 1.0),
    "teal":      ("#3d7d70", 0.68, 0.04, None, 0.0, 1.0),
    "glove":     ("#c06b42", 0.62, 0.05, None, 0.0, 1.0),
    "skin":      ("#e8b896", 0.58, 0.02, None, 0.0, 1.0),
    "hair":      ("#5e351e", 0.72, 0.02, None, 0.0, 1.0),
    "lime":      ("#c6f23c", 0.18, 0.0, "#bcf22e", 3.4, 1.0),
    "amber":     ("#ffba52", 0.18, 0.0, "#ffa832", 3.2, 1.0),
    "cyan":      ("#6ef0e8", 0.18, 0.0, "#50e8e0", 3.2, 1.0),
    "red":       ("#ff4834", 0.20, 0.0, "#ff3420", 3.2, 1.0),
    "glass":     ("#a8e67e", 0.06, 0.0, None, 0.0, 0.26),
}


def make_materials():
    mats = {}
    for key, (hx, rough, metal, em_hex, em_str, alpha) in PALETTE.items():
        mat = bpy.data.materials.new(name=f"KS1_{key}")
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if alpha < 0.99:
            bsdf.inputs["Alpha"].default_value = alpha
            bsdf.inputs["Base Color"].default_value = (*[to_lin(c) for c in hex_srgb(hx)], alpha)
            if "Coat Weight" in bsdf.inputs:
                bsdf.inputs["Coat Weight"].default_value = 0.9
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


def make_ao_dirs(n=14):
    dirs = []
    ga = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        z = (i + 0.5) / n
        r = math.sqrt(max(0.0, 1.0 - z * z))
        a = ga * i
        dirs.append(V(math.cos(a) * r, math.sin(a) * r, z))
    return dirs


AO_DIRS = make_ao_dirs(14)


def paint_and_ao(obj, bvh, mat_key):
    hx, _, metal, em_hex, _, alpha = PALETTE[mat_key]
    if alpha < 0.99:
        return
    base = hex_srgb(hx)
    me = obj.data
    col_attr = me.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
    is_brass = mat_key.startswith("brass") or mat_key == "copper"
    is_em = em_hex is not None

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
            hit = bvh.ray_cast(p + nrm * 0.005, wd, 0.55)
            if hit[0] is not None:
                occ += 1.0 - clamp(hit[3] / 0.55)
        ao = clamp(1.0 - (occ / len(AO_DIRS)) * 1.15, 0.34, 1.0)
        m1 = nz(p, 2.8) * 0.55 + nz(p, 7.5, (2.1, 4.3, 1.7)) * 0.30 + nz(p, 18.0, (5.2, 1.1, 3.8)) * 0.15
        crevice = 1.0 - ao
        up = clamp(nrm.z * 0.5 + 0.5)
        shade = (0.85 + 0.25 * up) * (0.91 + 0.18 * m1) * (0.48 + 0.52 * ao)
        r, g, b = base[0] * shade, base[1] * shade, base[2] * shade
        if is_brass:
            r = r * (1.0 - crevice * 0.35) + 0.16 * crevice * 0.35
            g = g * (1.0 - crevice * 0.35) + 0.38 * crevice * 0.35
            b = b * (1.0 - crevice * 0.35) + 0.34 * crevice * 0.35
        elif metal > 0.5:
            wear = clamp((m1 - 0.14) * 0.45, 0.0, 0.14) * ao
            r += wear * 0.90
            g += wear * 0.96
            b += wear * 1.02
        vcols.append((to_lin(clamp(r)), to_lin(clamp(g)), to_lin(clamp(b)), 1.0))

    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            col_attr.data[li].color = vcols[vi]


# =============================================================================
# Build KS-1 Submersible + All 10 Modular Upgrade Parts
# =============================================================================
def build_ks1():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = make_materials()
    parts = {}

    def acc(group, mat_key):
        key = (group, mat_key)
        if key not in parts:
            parts[key] = bmesh.new()
        return parts[key]

    # =========================================================================
    # CORE KS-1 HULL (always visible)
    # =========================================================================
    # 1. Swept, flattened hydrodynamic charcoal pressure hull (+X = bow, -X = stern)
    hull_stations = [
        (-1.08, 0.11, 0.12, 0.02),
        (-0.96, 0.22, 0.22, 0.02),
        (-0.74, 0.35, 0.31, 0.02),
        (-0.42, 0.44, 0.36, 0.02),
        ( 0.00, 0.48, 0.37, 0.01),
        ( 0.42, 0.45, 0.34, -0.01),
        ( 0.78, 0.34, 0.25, -0.04),
        ( 1.04, 0.18, 0.14, -0.06),
        ( 1.18, 0.04, 0.04, -0.07),
    ]
    rings = []
    segs = 44
    for x, ry, rz, zoff in hull_stations:
        ring = []
        for i in range(segs):
            a = i / segs * math.tau
            ca, sa = math.cos(a), math.sin(a)
            # Flattened keel underneath, sculpted chine ridge along equator
            k = (abs(ca) ** 2.3 + abs(sa) ** 2.3) ** (-1.0 / 2.3)
            py = ca * k * ry
            pz = sa * k * rz + zoff
            if sa < 0:
                pz *= 0.92  # crisp flat bottom keel
            ring.append(V(x, py, pz))
        rings.append(ring)
    skin_rings(acc("KS1_Hull", "hull"), rings, cap0=V(-1.12, 0, 0.02), cap1=V(1.22, 0, -0.07))

    # Armored steel keel skids & lower chine rub-rails along both flanks
    for sy in (-1, 1):
        chine = [V(x, sy * (ry + 0.012), zoff - 0.05) for x, ry, _, zoff in hull_stations[1:-1]]
        tube(acc("KS1_HullTrim", "brass"), chine, 0.020, 10, flat=0.7)
        # Glowing lime side-line circuit trim right above the chine
        lime_line = [V(x, sy * (ry + 0.016), zoff + 0.02) for x, ry, _, zoff in hull_stations[2:-2]]
        tube(acc("KS1_GlowTrim", "lime"), lime_line, 0.009, 8)
        # Gold circuit accent lines along the mid-hull flank
        gold_line = [V(x, sy * (ry + 0.010), zoff + 0.10) for x, ry, _, zoff in hull_stations[2:-2]]
        tube(acc("KS1_HullTrim", "brass_hi"), gold_line, 0.007, 6)
        # Riveted side portholes (2 per side behind cockpit)
        for px in (-0.36, -0.64):
            py = sy * (0.43 if px > -0.5 else 0.37)
            Mport = frame(V(px, py, 0.05), V(0, sy, 0.12).normalized(), V(1, 0, 0))
            lathe(acc("KS1_Portholes", "brass"), Mport, [(0.050, -0.01), (0.068, -0.005), (0.072, 0.014), (0.056, 0.020), (0.044, 0.010)], 24, closed_profile=True)
            cyl(acc("KS1_Portholes", "amber"), Mport @ Matrix.Translation(V(0, 0, 0.006)), 0.044, 0.010, 20)
            for k in range(6):
                ka = k / 6 * math.tau
                dome_rivet(acc("KS1_Portholes", "brass_hi"), Mport @ V(math.cos(ka) * 0.062, math.sin(ka) * 0.062, 0.018), V(0, sy, 0.12).normalized(), 0.007)
        # Ventral landing skids
        skid = [V(-0.62, sy * 0.24, -0.36), V(0.55, sy * 0.24, -0.36), V(0.72, sy * 0.22, -0.28)]
        tube(acc("KS1_Skids", "hull_dk"), skid, 0.024, 10)
        for sx in (-0.42, 0.38):
            tube(acc("KS1_Skids", "steel"), [V(sx, sy * 0.24, -0.36), V(sx, sy * 0.20, -0.24)], 0.018, 8)

    # 2. Swept Teardrop Lime-Glass Bubble Canopy + Detailed Cockpit Interior!
    # Bolted brass canopy collar ring seated on top-forward deck
    Mcock = frame(V(0.32, 0.0, 0.27), V(0.18, 0.0, 0.98).normalized(), V(1, 0, 0))
    torus(acc("KS1_CanopyFrame", "brass"), Mcock, 0.33, 0.030, 44, 10, scale=(1.32, 0.88))
    for i in range(18):
        a = i / 18 * math.tau
        p = Mcock @ V(math.cos(a) * 0.435, math.sin(a) * 0.290, 0.020)
        hexnut(acc("KS1_CanopyFrame", "brass_hi"), p, V(0.18, 0, 0.98).normalized(), 0.011, 0.008)

    # Cockpit interior: brass pilot seat, instrument console & glowing sonar screen!
    rbox(acc("KS1_Cockpit", "hull_dk"), Matrix.Translation(V(0.16, 0.0, 0.30)) @ Matrix.Rotation(-0.18, 4, "Y"), 0.12, 0.24, 0.24, 0.018, 2)
    rbox(acc("KS1_Cockpit", "steel"), Matrix.Translation(V(0.50, 0.0, 0.30)) @ Matrix.Rotation(0.35, 4, "Y"), 0.16, 0.28, 0.14, 0.014, 2)
    rbox(acc("KS1_CockpitScreen", "lime"), Matrix.Translation(V(0.45, 0.0, 0.35)) @ Matrix.Rotation(-0.55, 4, "Y"), 0.014, 0.18, 0.09, 0.004, 1)
    for sy in (-0.08, 0.08):
        tube(acc("KS1_Cockpit", "chrome"), [V(0.38, sy, 0.24), V(0.36, sy, 0.37)], 0.010, 8)
        sphere(acc("KS1_Cockpit", "brass_hi"), Matrix.Translation(V(0.36, sy, 0.38)), 0.016, 12, 8)

    # Swept teardrop lime-tinted glass canopy
    canopy_rings = []
    for ri in range(15):
        t = ri / 14
        th = t * (math.pi * 0.49)
        r = math.sin(th)
        z = math.cos(th)
        ring = []
        for si in range(44):
            a = si / 44 * math.tau
            ca, sa = math.cos(a), math.sin(a)
            # Teardrop stretch forward toward bow (+X)
            rx = 0.44 if ca > 0 else 0.39
            px = ca * r * rx - (1 - r) * 0.05
            py = sa * r * 0.285
            pz = z * 0.30
            ring.append(Mcock @ V(px, py, pz))
        canopy_rings.append(ring)
    canopy_rings.reverse()
    skin_rings(acc("KS1_Glass", "glass"), canopy_rings, cap0=False, cap1=False)

    # 3. Swept Dorsal Fin with glowing lime leading edge & red stern tail beacon!
    fin_pts = [
        (V(-0.22, 0.0, 0.33), 0.055),
        (V(-0.46, 0.0, 0.56), 0.042),
        (V(-0.74, 0.0, 0.68), 0.030),
        (V(-0.88, 0.0, 0.65), 0.022),
    ]
    fin_rings = []
    for pt, half_y in fin_pts:
        chord = 0.32 if pt.z < 0.4 else (0.24 if pt.z < 0.6 else 0.16)
        ring = [
            pt + V(chord * 0.55, 0, 0),
            pt + V(chord * 0.15, half_y, 0),
            pt + V(-chord * 0.50, half_y * 0.55, 0),
            pt + V(-chord * 0.65, 0, 0),
            pt + V(-chord * 0.50, -half_y * 0.55, 0),
            pt + V(chord * 0.15, -half_y, 0),
        ]
        fin_rings.append(ring)
    skin_rings(acc("KS1_Fin", "hull"), fin_rings, cap0=True, cap1=True)
    # Glowing lime leading edge strip & red tail beacon on dorsal fin
    tube(acc("KS1_FinGlow", "lime"), [V(-0.08, 0, 0.36), V(-0.34, 0, 0.57), V(-0.62, 0, 0.68)], 0.011, 8)
    cyl(acc("KS1_Fin", "brass"), frame(V(-0.92, 0, 0.65), V(-1, 0, 0.1).normalized()), 0.024, 0.045, 16)
    sphere(acc("KS1_TailLamp", "red"), Matrix.Translation(V(-0.95, 0, 0.655)), 0.024, 14, 8)

    # 4. Main Stern Ring Thruster + Ventral Maneuvering Nacelle!
    Mring = frame(V(-1.14, 0, 0.02), V(-1, 0, 0), V(0, 0, 1))
    lathe(acc("KS1_Thruster", "hull_dk"), Mring,
          [(0.22, -0.14), (0.26, -0.12), (0.28, -0.02), (0.25, 0.12), (0.21, 0.14), (0.19, 0.10), (0.20, -0.10)], 36, closed_profile=True)
    torus(acc("KS1_Thruster", "brass_hi"), Mring @ Matrix.Translation(V(0, 0, 0.13)), 0.23, 0.018, 36, 8)
    torus(acc("KS1_Thruster", "chrome"), Mring @ Matrix.Translation(V(0, 0, -0.12)), 0.24, 0.014, 36, 8)
    # 6 radial stator vanes + blazing lime ring exhaust core!
    for k in range(6):
        a = k / 6 * math.tau
        rbox(acc("KS1_Thruster", "steel"), Mring @ Matrix.Rotation(a, 4, "Z") @ Matrix.Translation(V(0.11, 0, 0)), 0.18, 0.018, 0.06, 0.004, 1)
    sphere(acc("KS1_Thruster", "brass"), Mring, 0.068, 18, 12)
    torus(acc("KS1_Exhaust", "lime"), Mring @ Matrix.Translation(V(0, 0, 0.06)), 0.155, 0.024, 32, 10)

    # Ventral maneuvering nacelle under aft keel
    Mvn = frame(V(-0.62, 0, -0.34), V(-1, 0, -0.08).normalized(), V(0, 0, 1))
    lathe(acc("KS1_Thruster", "steel"), Mvn, [(0.085, -0.16), (0.105, -0.12), (0.105, 0.12), (0.080, 0.15), (0.068, 0.12), (0.072, -0.12)], 24, closed_profile=True)
    torus(acc("KS1_Thruster", "brass"), Mvn @ Matrix.Translation(V(0, 0, 0.14)), 0.086, 0.011, 24, 8)
    cyl(acc("KS1_Exhaust", "lime"), Mvn @ Matrix.Translation(V(0, 0, 0.09)), 0.056, 0.012, 20)

    # Bow running headlamp
    Mbow = frame(V(1.16, 0, -0.06), V(1, 0, -0.08).normalized(), V(0, 0, 1))
    lathe(acc("KS1_BowLamp", "brass"), Mbow, [(0.046, -0.03), (0.065, -0.02), (0.070, 0.025), (0.052, 0.032), (0.038, 0.015)], 24, closed_profile=True)
    sphere(acc("KS1_BowLens", "amber"), Mbow @ Matrix.Translation(V(0, 0, 0.022)), 0.042, 16, 10)

    # =========================================================================
    # ALL 10 MODULAR SUBMARINE UPGRADE PARTS (each cleanly prefixed Mod_*)
    # =========================================================================

    # 1. Mod_Cargo — Underslung riveted cargo bay pod with brass straps & hatch latches
    Mcargo = Matrix.Translation(V(-0.08, 0.0, -0.44))
    rbox(acc("Mod_Cargo", "yellow"), Mcargo, 0.68, 0.40, 0.24, 0.042, 3)
    rbox(acc("Mod_Cargo", "hull_dk"), Mcargo @ Matrix.Translation(V(0, 0, -0.07)), 0.64, 0.36, 0.10, 0.020, 2)
    for sx in (-0.22, 0.0, 0.22):
        torus(acc("Mod_Cargo", "brass"), frame(V(-0.08 + sx, 0, -0.42), V(1, 0, 0), V(0, 0, 1)), 0.22, 0.016, 28, 8, scale=(0.98, 0.68))
    for sy in (-0.205, 0.205):
        rbox(acc("Mod_Cargo", "steel"), Matrix.Translation(V(-0.08, sy, -0.43)), 0.44, 0.025, 0.10, 0.008, 2)
        for sx in (-0.18, 0.18):
            hexnut(acc("Mod_Cargo", "brass_hi"), V(-0.08 + sx, sy * 1.06, -0.43), V(0, sy, 0).normalized(), 0.014, 0.010)

    # 2. Mod_Lights — Twin bow floodlight pods with armored brass cages & bright lenses
    for sy in (-1, 1):
        p_lt = V(0.92, sy * 0.30, 0.04)
        tube(acc("Mod_Lights", "steel"), [V(0.76, sy * 0.24, 0.02), p_lt], 0.022, 10)
        Mlt = frame(p_lt, V(1, sy * 0.08, -0.06).normalized(), V(0, 0, 1))
        lathe(acc("Mod_Lights", "hull_dk"), Mlt, [(0.0, -0.09), (0.058, -0.08), (0.086, -0.02), (0.095, 0.06), (0.076, 0.07), (0.0, 0.05)], 24)
        torus(acc("Mod_Lights", "brass_hi"), Mlt @ Matrix.Translation(V(0, 0, 0.062)), 0.088, 0.013, 28, 8)
        sphere(acc("Mod_Lights", "amber"), Mlt @ Matrix.Translation(V(0, 0, 0.052)), 0.064, 18, 10)
        # Protective brass guard bars across lens
        for ang in (0.0, math.pi * 0.5):
            rbox(acc("Mod_Lights", "brass_dk"), Mlt @ Matrix.Translation(V(0, 0, 0.085)) @ Matrix.Rotation(ang, 4, "Z"), 0.175, 0.010, 0.010, 0.003, 1)

    # 3. Mod_Grabber — Articulated ventral salvage grabber arm & dual pincer jaws
    p_sh = V(0.66, 0.0, -0.26)
    p_el = V(0.88, 0.0, -0.48)
    p_wr = V(1.22, 0.0, -0.40)
    cyl(acc("Mod_Grabber", "hull_dk"), Matrix.Translation(p_sh), 0.085, 0.08, 22)
    torus(acc("Mod_Grabber", "brass"), Matrix.Translation(p_sh + V(0, 0, -0.03)), 0.082, 0.013, 24, 8)
    tube(acc("Mod_Grabber", "steel"), [p_sh, p_el], 0.036, 14)
    tube(acc("Mod_Grabber", "chrome"), [p_sh + V(-0.04, 0, -0.04), p_el + V(-0.04, 0, -0.04)], 0.014, 10)
    sphere(acc("Mod_Grabber", "brass"), Matrix.Translation(p_el), 0.048, 18, 10)
    tube(acc("Mod_Grabber", "steel"), [p_el, p_wr], 0.030, 14)
    cyl(acc("Mod_Grabber", "brass_hi"), frame(p_wr, V(1, 0, 0.2).normalized()), 0.042, 0.065, 18)
    # Dual opposing articulated pincer claws
    for sz in (-1, 1):
        claw = [p_wr + V(0.02, 0, sz * 0.025), p_wr + V(0.14, 0, sz * 0.095), p_wr + V(0.24, 0, sz * 0.035)]
        tube(acc("Mod_Grabber", "chrome"), claw, lambda t: 0.020 * (1 - t * 0.45), 10)

    # 4. Mod_Booster — Twin flanked stern booster thruster nacelles
    for sy in (-1, 1):
        # Swept pylon strut
        rbox(acc("Mod_Booster", "hull_dk"), Matrix.Translation(V(-0.78, sy * 0.44, 0.06)) @ Matrix.Rotation(sy * 0.25, 4, "X"), 0.26, 0.26, 0.055, 0.012, 2)
        Mb = frame(V(-0.84, sy * 0.58, 0.08), V(-1, 0, 0), V(0, 0, 1))
        lathe(acc("Mod_Booster", "hull"), Mb,
              [(0.0, -0.28), (0.09, -0.26), (0.145, -0.14), (0.155, 0.14), (0.135, 0.26), (0.105, 0.28), (0.095, 0.20)], 32)
        torus(acc("Mod_Booster", "brass_hi"), Mb @ Matrix.Translation(V(0, 0, 0.26)), 0.125, 0.016, 28, 8)
        torus(acc("Mod_Booster", "brass_dk"), Mb @ Matrix.Translation(V(0, 0, -0.10)), 0.156, 0.012, 28, 8)
        cyl(acc("Mod_Booster", "lime"), Mb @ Matrix.Translation(V(0, 0, 0.22)), 0.085, 0.018, 24)

    # 5. Mod_SDome — Armored brass canopy rib cage & dorsal sonar array
    for ang in (-0.55, 0.0, 0.55):
        rib = [Mcock @ V(math.sin(a) * 0.44, math.sin(ang) * 0.26 * math.cos(a * 0.5), math.cos(a) * 0.315)
               for a in (-1.35 + i / 20 * 2.70 for i in range(21))]
        tube(acc("Mod_SDome", "brass"), rib, 0.014, 8)
    # Dorsal sonar dish mast behind canopy
    Ms = Matrix.Translation(V(-0.08, 0.0, 0.42))
    cyl(acc("Mod_SDome", "steel"), Ms, 0.032, 0.18, 16)
    Mdish = frame(V(-0.06, 0.0, 0.54), V(0.75, 0, 0.66).normalized(), V(0, 1, 0))
    lathe(acc("Mod_SDome", "brass_hi"), Mdish, [(0.0, 0.0), (0.06, 0.01), (0.12, 0.04), (0.13, 0.05), (0.0, 0.015)], 28)
    sphere(acc("Mod_SDome", "cyan"), Mdish @ Matrix.Translation(V(0, 0, 0.065)), 0.024, 14, 8)

    # 6. Mod_Tractor — Ventral magnetic tow/tractor winch & cyan emitter ring
    Mtr = frame(V(0.32, 0.0, -0.38), V(0, 0, -1), V(1, 0, 0))
    cyl(acc("Mod_Tractor", "hull_dk"), Mtr, 0.125, 0.09, 24)
    torus(acc("Mod_Tractor", "brass_hi"), Mtr @ Matrix.Translation(V(0, 0, 0.05)), 0.135, 0.018, 32, 8)
    torus(acc("Mod_Tractor", "cyan"), Mtr @ Matrix.Translation(V(0, 0, 0.068)), 0.105, 0.014, 32, 8)
    for k in range(3):
        a = k / 3 * math.tau
        rbox(acc("Mod_Tractor", "steel"), Mtr @ Matrix.Rotation(a, 4, "Z") @ Matrix.Translation(V(0.13, 0, 0.03)), 0.035, 0.025, 0.075, 0.005, 1)

    # 7. Mod_Ballast — Twin lateral pressurized trim/ballast tanks nestled along flanks
    for sy in (-1, 1):
        Mbal = frame(V(-0.05, sy * 0.51, -0.10), V(1, 0, 0), V(0, 0, 1))
        lathe(acc("Mod_Ballast", "yellow"), Mbal,
              [(0.0, -0.44), (0.07, -0.42), (0.115, -0.34), (0.118, 0.34), (0.07, 0.42), (0.0, 0.44)], 28)
        for sx in (-0.26, 0.0, 0.26):
            torus(acc("Mod_Ballast", "brass_dk"), Mbal @ Matrix.Translation(V(0, 0, sx)), 0.120, 0.013, 28, 8)
        # Copper pressure manifold pipe & brass relief valve handwheel
        tube(acc("Mod_Ballast", "copper"), [V(-0.32, sy * 0.49, 0.02), V(-0.18, sy * 0.46, 0.06), V(0.18, sy * 0.46, 0.06)], 0.014, 8)
        torus(acc("Mod_Ballast", "brass_hi"), frame(V(0.0, sy * 0.63, -0.02), V(0, sy, 0.4).normalized()), 0.036, 0.007, 18, 6)

    # 8. Mod_Habitat — Extended aft/dorsal auxiliary habitat & air-reserve module
    Mhab = frame(V(-0.46, 0.0, 0.37), V(1, 0, -0.06).normalized(), V(0, 0, 1))
    lathe(acc("Mod_Habitat", "steel"), Mhab,
          [(0.0, -0.32), (0.14, -0.30), (0.20, -0.22), (0.21, 0.20), (0.16, 0.28), (0.0, 0.30)], 32)
    for sx in (-0.18, 0.16):
        torus(acc("Mod_Habitat", "brass"), Mhab @ Matrix.Translation(V(0, 0, sx)), 0.212, 0.015, 32, 8)
    for sy in (-1, 1):
        Mhp = frame(V(-0.46, sy * 0.205, 0.38), V(0, sy, 0.15).normalized(), V(1, 0, 0))
        torus(acc("Mod_Habitat", "brass_hi"), Mhp, 0.062, 0.011, 24, 8)
        cyl(acc("Mod_Habitat", "amber"), Mhp, 0.052, 0.012, 20)

    # 9. Mod_Drill — Bow rotary salvage auger drill & hydraulic chuck
    Mdr = frame(V(1.26, 0.0, -0.07), V(1, 0, -0.04).normalized(), V(0, 0, 1))
    # Heavy hydraulic chuck collar
    lathe(acc("Mod_Drill", "hull_dk"), Mdr, [(0.0, -0.10), (0.145, -0.08), (0.155, 0.04), (0.125, 0.08), (0.0, 0.08)], 24)
    torus(acc("Mod_Drill", "brass"), Mdr @ Matrix.Translation(V(0, 0, 0.04)), 0.155, 0.015, 28, 8)
    # Tapered fluted spiral tungsten-steel auger cone!
    lathe(acc("Mod_Drill", "chrome"), Mdr, [(0.11, 0.07), (0.085, 0.22), (0.052, 0.38), (0.018, 0.52), (0.0, 0.58)], 28)
    for start_a in (0.0, math.pi):
        spiral = []
        for i in range(36):
            t = i / 35
            ang = start_a + t * math.tau * 2.6
            r = (0.115 * (1 - t) + 0.012 * t)
            spiral.append(Mdr @ V(math.cos(ang) * r, math.sin(ang) * r, 0.08 + t * 0.46))
        tube(acc("Mod_Drill", "steel"), spiral, lambda t: 0.016 * (1 - t * 0.65), 8)

    # 10. Mod_Plating — DP-S Heavy Bolted Deep-Sea Depth Plating & Hull Ribs!
    # Thick armored pressure collar ribs + bolted flank & bow crush-depth plates
    for px, ry, rz, zoff in ((-0.54, 0.41, 0.35, 0.02), (-0.16, 0.48, 0.38, 0.01), (0.64, 0.39, 0.29, -0.02)):
        torus(acc("Mod_Plating", "armor"), frame(V(px, 0, zoff), V(1, 0, 0), V(0, 0, 1)), 1.0, 0.032, 36, 8, scale=(ry + 0.022, rz + 0.022))
        for k in range(10):
            a = k / 10 * math.tau
            pos = V(px, math.cos(a) * (ry + 0.042), zoff + math.sin(a) * (rz + 0.042))
            hexnut(acc("Mod_Plating", "brass_hi"), pos, V(0, math.cos(a), math.sin(a)).normalized(), 0.015, 0.010)
    # Bolted armored bow prow shield & cheek plates
    for sy in (-1, 1):
        Mp = frame(V(0.76, sy * 0.33, -0.04), V(0.32, sy * 0.94, 0.0).normalized(), V(0, 0, 1))
        rbox(acc("Mod_Plating", "armor"), Mp, 0.34, 0.24, 0.038, 0.010, 2)
        for dx, dz in ((-0.12, -0.07), (0.12, -0.07), (-0.12, 0.07), (0.12, 0.07)):
            hexnut(acc("Mod_Plating", "brass"), Mp @ V(dx, dz, 0.018), V(0.32, sy * 0.94, 0).normalized(), 0.014, 0.010)

    # 11. Mod_Pilot — High-Fidelity 3D Kestrel seated inside the bubble canopy gripping the control sticks!
    # Positioned squarely in the cockpit seat (x ~ 0.24, z ~ 0.24..0.52) so he sits genuinely inside KS1_Glass!
    pk = V(0.24, 0.0, 0.27)
    # Teal diving suit torso & shoulders
    cyl(acc("Mod_Pilot", "teal"), Matrix.Translation(pk + V(0, 0, 0.02)), 0.095, 0.14, 20, r2=0.088)
    for sy in (-1, 1):
        # Arms reaching forward to grip the twin brass control sticks at (0.36, +-0.08, 0.38)
        tube(acc("Mod_Pilot", "teal"), [pk + V(-0.01, sy * 0.095, 0.06), pk + V(0.06, sy * 0.10, 0.05), V(0.35, sy * 0.08, 0.37)], 0.026, 10)
        sphere(acc("Mod_Pilot", "glove"), Matrix.Translation(V(0.36, sy * 0.08, 0.375)), 0.027, 12, 8)
    # Antique-brass collar yoke
    torus(acc("Mod_Pilot", "brass"), Matrix.Translation(pk + V(0.005, 0, 0.105)), 0.082, 0.020, 24, 8)
    # Antique-brass diving helmet dome (centered at pk + (0.01, 0, 0.185))
    hc = pk + V(0.01, 0, 0.185)
    sphere(acc("Mod_Pilot", "brass"), Matrix.Translation(hc), 0.092, 24, 16)
    # Helmet forehead lamp & side ear valves
    cyl(acc("Mod_Pilot", "brass_hi"), frame(hc + V(0.055, 0, 0.072), V(1, 0, 0.35).normalized()), 0.020, 0.030, 14)
    sphere(acc("Mod_Pilot", "amber"), Matrix.Translation(hc + V(0.072, 0, 0.078)), 0.015, 12, 8)
    for sy in (-1, 1):
        cyl(acc("Mod_Pilot", "brass_dk"), frame(hc + V(0, sy * 0.092, 0), V(0, sy, 0)), 0.026, 0.020, 14)
    # Front porthole bezel facing +X (bow) with warm face & brown hair bangs inside!
    Mface = frame(hc + V(0.068, 0, -0.004), V(1, 0, 0), V(0, 0, 1))
    torus(acc("Mod_Pilot", "brass_hi"), Mface, 0.060, 0.012, 24, 8)
    sphere(acc("Mod_Pilot", "skin"), Matrix.Translation(hc + V(0.042, 0, -0.008)), 0.058, 18, 12)
    sphere(acc("Mod_Pilot", "hair"), Matrix.Translation(hc + V(0.040, 0, 0.024)), 0.052, 16, 10)
    for sy in (-0.022, 0.022):
        sphere(acc("Mod_Pilot", "rubber"), Matrix.Translation(hc + V(0.092, sy, 0.002)), 0.008, 8, 6)

    # =========================================================================
    # Finalize Meshes, Bake Cross-Part AO & Vertex Painting, Export!
    # =========================================================================
    objs = []
    for (group, mat_key), bm in parts.items():
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(f"{group}_{mat_key}")
        bm.normal_update()
        bm.to_mesh(me)
        bm.free()
        for p in me.polygons:
            p.use_smooth = True
        obj = bpy.data.objects.new(f"{group}_{mat_key}", me)
        bpy.context.collection.objects.link(obj)
        obj.data.materials.append(mats[mat_key])
        objs.append((obj, group, mat_key))

    # Build BVH from core hull for crisp ambient occlusion without baking removable modules into the hull!
    ao_bm = bmesh.new()
    for obj, group, mat_key in objs:
        if PALETTE[mat_key][5] < 0.99 or group.startswith("Mod_"):
            continue
        ao_bm.from_mesh(obj.data)
    bvh_hull = BVHTree.FromBMesh(ao_bm)
    ao_bm.free()

    # Build full BVH for modules so modules get self-occlusion + hull contact shadows
    ao_all = bmesh.new()
    for obj, group, mat_key in objs:
        if PALETTE[mat_key][5] < 0.99:
            continue
        ao_all.from_mesh(obj.data)
    bvh_all = BVHTree.FromBMesh(ao_all)
    ao_all.free()

    for obj, group, mat_key in objs:
        paint_and_ao(obj, bvh_all if group.startswith("Mod_") else bvh_hull, mat_key)

    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
    bpy.ops.export_scene.gltf(filepath=GLB_OUT, export_format="GLB", export_apply=True)
    print(f"SUCCESS KS-1 HD: {len(objs)} meshes -> {GLB_OUT}")

    if RENDER_DIR:
        render_showcases(objs, RENDER_DIR)


def render_showcases(objs, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 1024
    sc.render.resolution_y = 680
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("Studio")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.020, 0.055, 0.072, 1.0)
    bg.inputs["Strength"].default_value = 1.15

    def add_light(name, loc, energy, color, size=2.4):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (V(0.05, 0, 0.0) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        return lo

    add_light("Key", (2.8, -3.2, 2.8), 340, (1.0, 0.94, 0.84), 2.4)
    add_light("Fill", (-2.6, -2.8, 0.8), 140, (0.50, 0.86, 0.96), 3.0)
    add_light("Rim", (-0.8, 3.4, 2.2), 260, (0.75, 0.96, 1.0), 2.2)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 52
    cam = bpy.data.objects.new("Cam", cam_data)
    bpy.context.collection.objects.link(cam)
    sc.camera = cam

    def set_mods(enabled):
        for obj, group, _ in objs:
            if group.startswith("Mod_"):
                vis = group in enabled
                obj.hide_render = not vis
                obj.hide_viewport = not vis

    def shoot(fname, loc, target):
        cam.location = loc
        cam.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(out_dir, fname)
        bpy.ops.render.render(write_still=True)

    # 1. Base KS-1 (no upgrades)
    set_mods(set())
    shoot("ks1_base_3q.png",   V(2.55, -2.55, 1.05), V(0.02, 0.0, 0.05))
    shoot("ks1_base_side.png", V(0.05, -3.50, 0.25), V(0.02, 0.0, 0.05))
    shoot("ks1_base_rear.png", V(-2.55, -2.25, 1.10), V(-0.10, 0.0, 0.08))

    # 2. Exploration & Salvage Loadout (Cargo + Lights + Grabber + Sonar Dome)
    set_mods({"Mod_Cargo", "Mod_Lights", "Mod_Grabber", "Mod_SDome"})
    shoot("ks1_kit_explore.png", V(2.75, -2.75, 1.05), V(0.10, 0.0, -0.02))

    # 3. Deep Trench & Heavy Industry Loadout (Booster + Ballast + Tractor + Habitat + Drill + Depth Plating)
    set_mods({"Mod_Booster", "Mod_Ballast", "Mod_Tractor", "Mod_Habitat", "Mod_Drill", "Mod_Plating"})
    shoot("ks1_kit_heavy.png", V(2.90, -2.95, 1.12), V(0.10, 0.0, 0.02))

    # 4. Fully Upgraded Max KS-1 (All 10 Modules!)
    all_mods = {"Mod_Cargo", "Mod_Lights", "Mod_Grabber", "Mod_Booster", "Mod_SDome",
                "Mod_Tractor", "Mod_Ballast", "Mod_Habitat", "Mod_Drill", "Mod_Plating"}
    set_mods(all_mods)
    shoot("ks1_full_3q.png",   V(2.95, -3.05, 1.15), V(0.10, 0.0, 0.00))
    shoot("ks1_full_side.png", V(0.18, -3.95, 0.25), V(0.15, 0.0, 0.00))


if __name__ == "__main__":
    build_ks1()
