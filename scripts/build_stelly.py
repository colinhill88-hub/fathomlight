"""
Build Stelly, the spotted shark of the Kelp Forest, in Blender 5.3.

Run from the repository root:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --python scripts/build_stelly.py -- [--preview-tag v4] [--skip-fallback]

Outputs:
  docs/art/creatures3d/stelly.blend               Editable Blender source (armature, actions, packed 1024 texture)
  src/art/creatures3d/stelly.glb                  Skinned, UV-mapped, KHR_mesh_quantization GLB (Swim, Glide, Turn, Surface)
  src/art/creatures3d/stelly-albedo.webp          1024x1024 painted organic skin albedo (desktop)
  src/art/creatures3d/stelly-albedo-mobile.webp   512x512 painted organic skin albedo (mobile)
  src/art/creatures/stelly.webp                   Side-view 2D fallback sprite (?creatures3d=off)
  local-evidence/P12s/previews/stelly_<tag>_*.png Side, 3/4, top and head/gill close-up previews when --preview-tag is passed

Axes (Blender): +X nose/forward, -X tail, +Z dorsal/up, -Y faces camera in side view.
glTF export (export_yup=True) converts this to +X forward, +Y up, +Z toward camera.
"""

import json
import math
import os
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
GLB_DIR = os.path.join(ROOT, "src", "art", "creatures3d")
BLEND_DIR = os.path.join(ROOT, "docs", "art", "creatures3d")
FALLBACK_DIR = os.path.join(ROOT, "src", "art", "creatures")
PREVIEW_DIR = os.path.join(ROOT, "local-evidence", "P12s", "previews")
TAU = math.tau


# =============================================================================
# Maths helpers
# =============================================================================
def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def lerp(a, b, t):
    return a + (b - a) * t


def sstep(e0, e1, x):
    t = clamp((x - e0) / (e1 - e0)) if e1 != e0 else (1.0 if x >= e0 else 0.0)
    return t * t * (3.0 - 2.0 * t)


def bump(x, c, w):
    d = abs(x - c) / max(1e-6, w)
    return 0.0 if d >= 1.0 else (1.0 - d * d) ** 2


def profile(pairs):
    pairs = sorted(pairs)

    def f(t):
        if t <= pairs[0][0]:
            return pairs[0][1]
        for (t0, v0), (t1, v1) in zip(pairs, pairs[1:]):
            if t <= t1:
                u = (t - t0) / (t1 - t0) if t1 > t0 else 0.0
                u = u * u * (3.0 - 2.0 * u)
                return lerp(v0, v1, u)
        return pairs[-1][1]

    return f


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


# =============================================================================
# Parametric shark body profile (matched to stelly-concept.png)
# Nose at x = +1.42, caudal peduncle end at x = -1.14 (tail reaches x = -1.84)
# =============================================================================
X_NOSE = 1.42
X_PED = -1.14
BODY_LEN = X_NOSE - X_PED  # 2.56

# Rounder, friendlier snout (not pointy!), full smooth dorsal curve,
# gentle warm sandy-cream belly, slender muscular caudal peduncle.
Z_TOP = profile([
    (0.000,  0.032),
    (0.014,  0.072),
    (0.042,  0.110),
    (0.090,  0.155),
    (0.165,  0.202),
    (0.255,  0.246),
    (0.360,  0.280),
    (0.460,  0.276),
    (0.575,  0.236),
    (0.695,  0.172),
    (0.810,  0.112),
    (0.915,  0.068),
    (1.000,  0.050),
])

Z_BOT = profile([
    (0.000, -0.048),
    (0.014, -0.086),
    (0.042, -0.118),
    (0.090, -0.150),
    (0.165, -0.188),
    (0.265, -0.222),
    (0.380, -0.236),
    (0.500, -0.214),
    (0.625, -0.170),
    (0.750, -0.120),
    (0.865, -0.076),
    (0.945, -0.052),
    (1.000, -0.038),
])

HALF_W = profile([
    (0.000, 0.076),
    (0.014, 0.132),
    (0.042, 0.176),
    (0.090, 0.214),
    (0.165, 0.252),
    (0.260, 0.274),
    (0.360, 0.264),
    (0.480, 0.228),
    (0.605, 0.176),
    (0.730, 0.124),
    (0.855, 0.076),
    (0.945, 0.048),
    (1.000, 0.036),
])

# Shared anatomical anchors (used by both mesh sculpting and texture painting)
EYE_X = 1.190
EYE_Z = 0.018
EYE_U = (X_NOSE - EYE_X) / BODY_LEN  # ~0.0898
EYE_R = 0.038  # Calm, characterful eye nestled inside soft socket

# Five curved gill slits getting slightly longer toward the back
GILL_US = [0.200, 0.215, 0.230, 0.245, 0.260]
GILL_HEIGHTS = [0.062, 0.069, 0.076, 0.082, 0.088]
GILL_Z_CENTER = -0.040

# UV rectangles for every fin (used by both UV builder and exact fin shader painting)
FIN_UV_RECTS = {
    "dorsal1": (0.02, 0.24, 0.26, 0.44),
    "pec_l":   (0.28, 0.24, 0.56, 0.44),
    "pec_r":   (0.58, 0.24, 0.86, 0.44),
    "pelv_l":  (0.02, 0.02, 0.20, 0.21),
    "pelv_r":  (0.21, 0.02, 0.39, 0.21),
    "dorsal2": (0.40, 0.02, 0.54, 0.21),
    "anal":    (0.55, 0.02, 0.69, 0.21),
    "caudal":  (0.71, 0.02, 0.98, 0.22),
}


def body_point(u, ang):
    """
    Parametric point on Stelly's body surface.
    u in [0, 1] from nose to peduncle.
    ang in [-pi/2, 3*pi/2]:
      ang = -pi/2 -> ventral midline (seam)
      ang = 0     -> +Y flank (left side of shark)
      ang = pi/2  -> dorsal midline
      ang = pi    -> -Y flank (right side / camera side)
    """
    x = lerp(X_NOSE, X_PED, u)
    zt = Z_TOP(u)
    zb = Z_BOT(u)
    zc = 0.5 * (zt + zb)
    rz = max(0.010, 0.5 * (zt - zb))
    ry = HALF_W(u)

    ca = math.cos(ang)
    sa = math.sin(ang)

    y_norm = ca
    z_norm = sa

    # Gently flatten ventral belly through the torso (natural shark underside)
    belly_flat = bump(u, 0.34, 0.30)
    if sa < 0.0:
        z_norm = -((-sa) ** (1.0 - 0.16 * belly_flat))

    # Broad, friendly horizontally rounded snout (like concept top & side views)
    snout_round = 1.0 - sstep(0.0, 0.14, u)
    if snout_round > 0.0:
        ry *= 1.0 + 0.09 * snout_round
        if sa > 0.0:
            # Slightly fuller dorsal snout dome
            z_norm = (sa ** (1.0 - 0.08 * snout_round))

    y = y_norm * ry
    z = zc + z_norm * rz

    # Smooth muscular dorsal fin root fillet blending seamlessly into the back
    dorsal_root = bump(u, 0.45, 0.15) * (max(0.0, sa) ** 4.0)
    z += 0.032 * dorsal_root

    # Subtle 2nd dorsal and anal root swells
    z += 0.012 * bump(u, 0.79, 0.07) * (max(0.0, sa) ** 5.0)
    z -= 0.010 * bump(u, 0.80, 0.07) * (max(0.0, -sa) ** 5.0)

    # Pectoral root shoulder fairing (blends pectoral base into lower flank)
    pec_fair = bump(u, 0.32, 0.10) * bump(sa, -0.54, 0.28) * max(0.0, abs(ca) - 0.48) / 0.52
    y *= 1.0 + 0.072 * pec_fair

    # Pelvic root swell
    pelv_fair = bump(u, 0.63, 0.08) * bump(sa, -0.74, 0.25) * max(0.0, abs(ca) - 0.30) / 0.70
    y *= 1.0 + 0.050 * pelv_fair

    # Lateral caudal keel along tail stock (u = 0.72 .. 1.0, centered at sa = 0)
    keel_env = sstep(0.70, 0.90, u) * (1.0 - 0.22 * sstep(0.96, 1.0, u))
    keel = keel_env * (max(0.0, 1.0 - abs(sa) / 0.36) ** 2.2) * (1.0 if abs(ca) > 0.45 else 0.0)
    if abs(ca) > 0.1:
        y += math.copysign(0.024 * keel, ca)

    # Slight precaudal pit just ahead of caudal fin root
    pit = bump(u, 0.965, 0.026) * (max(0.0, sa) ** 5 + max(0.0, -sa) ** 5)
    z *= 1.0 - 0.08 * pit

    return Vector((x, y, z))


def sculpt_head_and_gills_post_subsurf(ob):
    """
    Sculpt fine 3D anatomical details directly onto the subsurfed body mesh:
    - Five curved, recessed gill slits getting slightly longer toward the back (with soft anterior gill-arch rims)
    - Soft eye socket & gentle upper brow ridge
    - Defined closed curved mouth groove & soft upper lip overhang
    - Faint recessed nostrils on the lower-front snout
    """
    me = ob.data
    me.update()

    # Compute smooth normals before displacement
    for v in me.vertices:
        p = v.co
        x, y, z = p.x, p.y, p.z
        u = clamp((X_NOSE - x) / BODY_LEN, 0.0, 1.0)
        ay = abs(y)
        sgn_y = 1.0 if y >= 0.0 else -1.0

        # Local outward lateral/normal direction estimate
        zt = Z_TOP(u)
        zb = Z_BOT(u)
        zc = 0.5 * (zt + zb)
        n_est = Vector((0.0, y, (z - zc) * 1.15))
        if n_est.length > 1e-5:
            n_est.normalize()
        else:
            n_est = Vector((0.0, sgn_y, 0.0))

        # 1. Five curved, recessed gill slits (real 3D sculpted troughs + soft anterior gill-arch lips!)
        if 0.175 < u < 0.285 and ay > 0.12:
            lat_w = sstep(0.14, 0.21, ay)
            gill_disp = 0.0
            for gc, gh in zip(GILL_US, GILL_HEIGHTS):
                z_off = (z - GILL_Z_CENTER) / gh
                if abs(z_off) < 1.15:
                    v_env = clamp(1.0 - z_off * z_off, 0.0, 1.0) ** 0.9
                    # Graceful forward-convex arc sweeping gently back at top (matches concept)
                    u_curve = gc + 0.0095 * (z_off * z_off) - 0.0075 * z_off
                    du = (u - u_curve) / 0.0036
                    recess = math.exp(-du * du) * v_env
                    # Soft anterior lip ridge catching light just ahead of each slit
                    du_lip = (u - (u_curve - 0.0052)) / 0.0044
                    lip = math.exp(-du_lip * du_lip) * v_env
                    gill_disp += (-0.0082 * recess + 0.0026 * lip)
            p += n_est * (gill_disp * lat_w)

        # 2. Soft eye socket recess & subtle brow overhang (gives eye real character & depth)
        if 0.045 < u < 0.145 and ay > 0.11:
            dx = (x - EYE_X) / 0.056
            dz = (z - EYE_Z) / 0.052
            dr = math.sqrt(dx * dx + dz * dz)
            if dr < 1.8:
                lat_w = sstep(0.12, 0.18, ay)
                socket = math.exp(-(dr / 0.80) ** 2.2)
                # Gentle brow swell above and slightly behind the socket
                brow_dx = (x - (EYE_X + 0.004)) / 0.068
                brow_dz = (z - (EYE_Z + 0.048)) / 0.032
                brow = math.exp(-(brow_dx * brow_dx + brow_dz * brow_dz))
                p.y -= sgn_y * (0.015 * socket - 0.0045 * brow) * lat_w
                p.z += 0.004 * brow * lat_w

        # 3. Defined closed curved mouth line & subtle upper lip overhang (calm, gentle shark curve!)
        if 0.028 < u < 0.165 and z < -0.022:
            half_w_u = max(0.05, HALF_W(u))
            y_frac = clamp(ay / half_w_u, 0.0, 1.0)
            mu_t = clamp((u - 0.042) / 0.110, 0.0, 1.0)
            # Calm gentle mouth curve tucked smoothly under snout, curving subtly down & gently lifting toward corner
            mouth_u = 0.048 + 0.070 * (y_frac ** 1.55)
            mouth_z = lerp(-0.050, -0.068, mu_t) - 0.005 * math.sin(math.pi * mu_t) - 0.005 * (1.0 - y_frac)
            if u >= 0.040:
                dz_m = (z - mouth_z) / 0.010
                m_env = sstep(0.040, 0.058, u) * (1.0 - sstep(0.128, 0.154, u))
                if m_env > 0.0:
                    crease = math.exp(-dz_m * dz_m) * m_env
                    dz_lip = (z - (mouth_z + 0.014)) / 0.013
                    upper_lip = math.exp(-dz_lip * dz_lip) * m_env
                    dz_chin = (z - (mouth_z - 0.015)) / 0.015
                    chin = math.exp(-dz_chin * dz_chin) * m_env * (1.0 - 0.4 * y_frac)
                    p.y -= sgn_y * (0.0068 * crease - 0.0028 * upper_lip) * sstep(0.15, 0.65, y_frac)
                    p.z += (0.0055 * crease - 0.0032 * chin)
            tuck = bump(u, mouth_u, 0.022) * bump(z, mouth_z, 0.028)
            p.z += 0.004 * tuck

        # 4. Faint recessed nostrils (nares) neatly placed on lower-front snout surface, cleanly clear of the mouth
        if 0.012 < u < 0.062 and -0.042 < z < 0.008 and ay > 0.08:
            dn_x = (x - (X_NOSE - 0.086)) / 0.018
            dn_y = (ay - 0.150) / 0.022
            dn_z = (z - (-0.022)) / 0.012
            dn2 = dn_x * dn_x + dn_y * dn_y + dn_z * dn_z
            if dn2 < 2.2:
                nostril = math.exp(-dn2 * 1.5)
                p -= n_est * (0.0040 * nostril)

        v.co = p

    me.update()


def build_body_mesh():
    """Build clean quad base cage (~21 x 16 quads -> ~2,680 tris after Subsurf 1)."""
    # Denser ring placement around snout, eye, mouth and the 5 gill slits so sculpted details stay silky smooth!
    u_vals = [
        0.005, 0.018, 0.040, 0.068, 0.096, 0.130, 0.165,
        0.194, 0.218, 0.242, 0.268, 0.310,
        0.375, 0.445, 0.520, 0.600, 0.684,
        0.770, 0.855, 0.935, 1.000,
    ]
    n_ring = 16

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    rings = []
    for u in u_vals:
        ring = []
        for j in range(n_ring):
            ang = -math.pi * 0.5 + (j / n_ring) * TAU
            ring.append(bm.verts.new(body_point(u, ang)))
        rings.append(ring)

    # Full, genuinely rounded friendly snout dome (true smooth ellipsoid, zero pointy beak!)
    r0_pts = [v.co.copy() for v in rings[0]]
    r0_cx = sum(p.x for p in r0_pts) / n_ring
    r0_cz = sum(p.z for p in r0_pts) / n_ring
    nose_ring = []
    for p in r0_pts:
        dx = 0.016
        ny = p.y * 0.68
        nz = r0_cz + (p.z - r0_cz) * 0.76
        nose_ring.append(bm.verts.new(Vector((r0_cx + dx, ny, nz))))
    v_nose = bm.verts.new(Vector((r0_cx + 0.024, 0.0, r0_cz + 0.003)))
    v_ped = bm.verts.new(Vector((X_PED - 0.06, 0.0, 0.006)))

    def body_uv(u, j_frac):
        return (lerp(0.025, 0.975, u), lerp(0.46, 0.98, j_frac))

    # Connect nose_ring -> rings[0]
    for j in range(n_ring):
        jn = (j + 1) % n_ring
        f = bm.faces.new((nose_ring[j], rings[0][j], rings[0][jn], nose_ring[jn]))
        f.smooth = True
        jf0, jf1 = j / n_ring, (j + 1) / n_ring
        for lp, uv in zip(f.loops, [body_uv(0.0, jf0), body_uv(0.005, jf0), body_uv(0.005, jf1), body_uv(0.0, jf1)]):
            lp[uv_layer].uv = uv

    # Nose dome cap
    for j in range(n_ring):
        jn = (j + 1) % n_ring
        f = bm.faces.new((v_nose, nose_ring[jn], nose_ring[j]))
        f.smooth = True
        jf0, jf1 = j / n_ring, (j + 1) / n_ring
        for lp, uv in zip(f.loops, [body_uv(0.0, 0.5 * (jf0 + jf1)), body_uv(0.0, jf1), body_uv(0.0, jf0)]):
            lp[uv_layer].uv = uv

    # Main body rings
    for i in range(len(u_vals) - 1):
        u0, u1 = u_vals[i], u_vals[i + 1]
        for j in range(n_ring):
            jn = (j + 1) % n_ring
            f = bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][jn], rings[i][jn]))
            f.smooth = True
            jf0, jf1 = j / n_ring, (j + 1) / n_ring
            uvs = [body_uv(u0, jf0), body_uv(u1, jf0), body_uv(u1, jf1), body_uv(u0, jf1)]
            for lp, uv in zip(f.loops, uvs):
                lp[uv_layer].uv = uv

    # Peduncle end cap (seated smoothly inside caudal fin root)
    for j in range(n_ring):
        jn = (j + 1) % n_ring
        f = bm.faces.new((v_ped, rings[-1][j], rings[-1][jn]))
        f.smooth = True
        jf0, jf1 = j / n_ring, (j + 1) / n_ring
        for lp, uv in zip(f.loops, [body_uv(1.0, 0.5 * (jf0 + jf1)), body_uv(1.0, jf0), body_uv(1.0, jf1)]):
            lp[uv_layer].uv = uv

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("Stelly_Body")
    bm.to_mesh(me)
    bm.free()

    ob = bpy.data.objects.new("Stelly_Body", me)
    bpy.context.scene.collection.objects.link(ob)

    sub = ob.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    sub.uv_smooth = "PRESERVE_BOUNDARIES"
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=sub.name)

    sculpt_head_and_gills_post_subsurf(ob)

    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


# =============================================================================
# True Hydrofoil Fin Builder
# Rounded leading edge (NACA 4-digit foil), razor-thin trailing edge,
# gentle camber and twist, and smooth concave fillets blending roots into body!
# =============================================================================
def naca_foil(s):
    """NACA 00xx normalized half-thickness (1.0 at s ≈ 0.30, rounded leading bullnose, near-zero trailing edge)."""
    if s <= 0.0 or s >= 1.0:
        return 0.0
    val = 2.969 * math.sqrt(s) - 1.260 * s - 3.516 * (s ** 2) + 2.843 * (s ** 3) - 1.015 * (s ** 4)
    return clamp(val / 0.5946, 0.0, 1.05)


def build_hydrofoil_fin(
    name,
    lead_fn,
    trail_fn,
    thick_fn,
    normal_fn,
    n_span,
    uv_rect,
    s_vals=None,
    camber_fn=None,
    root_flare_amp=1.25,
    root_flare_span=0.26,
    subsurf=1,
    t_vals_custom=None,
):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    u0, v0, u1, v1 = uv_rect
    vm = 0.5 * (v0 + v1)
    pad = 0.004

    t_vals = t_vals_custom if t_vals_custom is not None else [i / n_span for i in range(n_span + 1)]
    # Clustered near s = 0 so the rounded leading edge has genuine cylindrical bullnose curvature!
    if s_vals is None:
        s_vals = [0.00, 0.08, 0.24, 0.52, 0.78, 1.00]
    n_chord = len(s_vals) - 1
    n_ring = 2 * n_chord

    rings = []
    for t in t_vals:
        L = lead_fn(t)
        T = trail_fn(t)
        th_base = thick_fn(t)
        # Keep real thickness well out toward the tip, rounding gently at the very end
        tip_fade = math.sqrt(max(0.08, 1.0 - 0.90 * (t ** 2.4)))
        # Concave sculptural root fillet flaring smoothly outward to blend into the body surface
        rf_u = 1.0 - clamp(t / max(0.05, root_flare_span))
        root_flare = 1.0 + root_flare_amp * (rf_u ** 2.3)
        th = th_base * tip_fade * root_flare

        ring = []
        for k in range(n_ring):
            if k <= n_chord:
                s = s_vals[k]
                side = 1.0
            else:
                s = s_vals[2 * n_chord - k]
                side = -1.0

            # Trailing edge near-zero thinness; rounded NACA bullnose leading edge
            if k == 0 or k == n_chord:
                foil = 0.0
            else:
                # Extra fillet fullness across chord at the very root so base merges smoothly with body
                base_foil = naca_foil(s)
                fillet_full = lerp(base_foil, math.sin(math.pi * (s ** 0.75)), 0.45 * (rf_u ** 2.0))
                foil = fillet_full

            p = L.lerp(T, s)
            nrm = normal_fn(t, s)
            camber = camber_fn(t, s) if camber_fn is not None else 0.0
            ring.append(bm.verts.new(p + nrm * (camber + side * th * foil)))
        rings.append(ring)

    def fin_uv(t, s, side_a):
        uu = lerp(u0 + pad, u1 - pad, s)
        vv = lerp(vm + pad * 0.5, v1 - pad, t) if side_a else lerp(vm - pad * 0.5, v0 + pad, t)
        return (uu, vv)

    for i in range(len(t_vals) - 1):
        t0, t1 = t_vals[i], t_vals[i + 1]
        for k in range(n_ring):
            kn = (k + 1) % n_ring
            f = bm.faces.new((rings[i][k], rings[i + 1][k], rings[i + 1][kn], rings[i][kn]))
            f.smooth = True
            side_a = k < n_chord
            s0 = s_vals[k] if k <= n_chord else s_vals[2 * n_chord - k]
            s1 = s_vals[kn] if kn <= n_chord else s_vals[2 * n_chord - kn]
            uvs = [fin_uv(t0, s0, side_a), fin_uv(t1, s0, side_a), fin_uv(t1, s1, side_a), fin_uv(t0, s1, side_a)]
            for lp, uv in zip(f.loops, uvs):
                lp[uv_layer].uv = uv

    # Clean tip and root caps
    for end_ring, flip, t_end in ((rings[-1], False, 1.0), (rings[0], True, 0.0)):
        for k in range(1, n_chord):
            va0 = end_ring[k - 1]
            va1 = end_ring[k]
            vb1 = end_ring[2 * n_chord - k]
            vb0 = end_ring[2 * n_chord - (k - 1)] if k > 1 else end_ring[0]
            verts = [va0, va1, vb1] if k == 1 else [va0, va1, vb1, vb0]
            if flip:
                verts = list(reversed(verts))
            try:
                f = bm.faces.new(verts)
                f.smooth = True
                for lp in f.loops:
                    lp[uv_layer].uv = fin_uv(t_end, 0.45, True)
            except ValueError:
                pass
        try:
            verts = [end_ring[n_chord - 1], end_ring[n_chord], end_ring[n_chord + 1]]
            if flip:
                verts = list(reversed(verts))
            f = bm.faces.new(verts)
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = fin_uv(t_end, 0.95, True)
        except ValueError:
            pass

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()

    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)

    if subsurf > 0:
        sub = ob.modifiers.new("Subsurf", "SUBSURF")
        sub.levels = subsurf
        sub.render_levels = subsurf
        sub.uv_smooth = "PRESERVE_BOUNDARIES"
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier=sub.name)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def build_all_fins():
    fins = []
    # 4 chord segments -> 8 per side (16 around foil) after Subsurf 1: lush rounded leading edge, razor trailing edge!
    s_major = [0.00, 0.10, 0.30, 0.62, 1.00]
    s_minor = [0.00, 0.14, 0.45, 1.00]

    # 1. First Dorsal Fin: substantial hydrofoil, thick fleshy root fillet blending into back,
    #    rounded apex, concave trailing edge with Stelly's CRISP unmistakable nick below the apex!
    dorsal_t = [0.00, 0.08, 0.20, 0.35, 0.50, 0.62, 0.72, 0.78, 0.84, 0.91, 0.97, 1.00]

    def dorsal_lead(t):
        # Swept convex leading edge with soft root extension blending smoothly forward along the back
        root_sweep = 0.10 * ((1.0 - clamp(t / 0.22)) ** 2.2)
        x = lerp(0.49, 0.02, t ** 0.84) + 0.085 * math.sin(math.pi * (t ** 0.78)) + root_sweep
        tip_round = sstep(0.84, 1.0, t)
        x -= 0.112 * (tip_round ** 1.5)
        z = lerp(0.215, 0.710, t ** 0.86) - 0.022 * (tip_round ** 2.2)
        return Vector((x, 0.0, z))

    def dorsal_trail(t):
        # Free rear tip extension at root + graceful concave trailing edge + CRISP healed nick!
        root_free = -0.055 * ((1.0 - clamp(t / 0.18)) ** 2.0)
        x = lerp(-0.15, -0.105, t) + 0.068 * math.sin(math.pi * (t ** 0.92)) + root_free
        tip_round = sstep(0.90, 1.0, t)
        x += 0.022 * (tip_round ** 1.8)
        z = lerp(0.195, 0.692, t ** 0.92) - 0.006 * (tip_round ** 2.0)
        nick1 = bump(t, 0.78, 0.058)
        nick2 = bump(t, 0.54, 0.050)
        x += 0.066 * nick1 + 0.022 * nick2
        z -= 0.011 * nick1
        return Vector((x, 0.0, z))

    fins.append(build_hydrofoil_fin(
        "Stelly_Dorsal1",
        dorsal_lead,
        dorsal_trail,
        thick_fn=lambda t: lerp(0.044, 0.011, t ** 0.84),
        normal_fn=lambda t, s: Vector((0.0, 1.0, 0.0)),
        n_span=11,
        uv_rect=FIN_UV_RECTS["dorsal1"],
        s_vals=s_major,
        root_flare_amp=0.82,
        root_flare_span=0.25,
        subsurf=1,
        t_vals_custom=dorsal_t,
    ))

    # 2. Pectoral Fins (Left +Y and Right -Y): sculpted hydrofoil wings with upward camber,
    #    spanwise twist, rounded leading edge, thin trailing edge, and deep muscular root fillets!
    pec_t = [0.00, 0.10, 0.24, 0.42, 0.62, 0.78, 0.90, 0.97, 1.00]
    for sgn in (1.0, -1.0):
        def pec_lead(t, sgn=sgn):
            tip_r = sstep(0.80, 1.0, t)
            root_ext = 0.06 * ((1.0 - clamp(t / 0.22)) ** 2.0)
            x = lerp(0.66, 0.08, t ** 0.88) + 0.092 * math.sin(math.pi * t) - 0.095 * (tip_r ** 1.6) + root_ext
            # Root starts cleanly seated INSIDE the shoulder (0.14 < HALF_W 0.27) so the fillet flows seamlessly out!
            y = sgn * (lerp(0.145, 0.70, t ** 0.86) - 0.02 * (tip_r ** 2))
            z = lerp(-0.135, -0.435, t ** 0.92) - 0.030 * math.sin(math.pi * t) + 0.014 * (tip_r ** 2)
            return Vector((x, y, z))

        def pec_trail(t, sgn=sgn):
            tip_r = sstep(0.84, 1.0, t)
            # Gentle twist: trailing edge sits slightly lower at root and lifts gently toward tip (hydrofoil washout!)
            twist_z = lerp(-0.022, 0.010, t)
            x = lerp(0.20, -0.055, t ** 0.86) + 0.062 * math.sin(math.pi * t) + 0.032 * (tip_r ** 1.8)
            y = sgn * lerp(0.130, 0.675, t ** 0.88)
            z = lerp(-0.155, -0.425, t ** 0.92) - 0.016 * math.sin(math.pi * t) + twist_z
            return Vector((x, y, z))

        def pec_nrm(t, s, sgn=sgn):
            # Spanwise normal twist matching wing arch and hydrofoil incidence
            nx = lerp(0.14, 0.02, t)
            ny = sgn * lerp(0.52, 0.36, t)
            nz = lerp(0.84, 0.93, t)
            return Vector((nx, ny, nz)).normalized()

        def pec_camber(t, s):
            # Subtle upward-convex hydrofoil camber strongest mid-chord, fading smoothly at root & tip
            return 0.022 * math.sin(math.pi * (s ** 0.82)) * (0.35 + 0.65 * math.sin(math.pi * t))

        fins.append(build_hydrofoil_fin(
            f"Stelly_Pec{'L' if sgn > 0 else 'R'}",
            pec_lead,
            pec_trail,
            thick_fn=lambda t: lerp(0.044, 0.011, t ** 0.82),
            normal_fn=pec_nrm,
            n_span=8,
            uv_rect=FIN_UV_RECTS["pec_l" if sgn > 0 else "pec_r"],
            s_vals=s_major,
            camber_fn=pec_camber,
            root_flare_amp=1.20,
            root_flare_span=0.30,
            subsurf=1,
            t_vals_custom=pec_t,
        ))

    # 3. Pelvic Fins (Left +Y and Right -Y): solidly seated inside belly with wide fillets (never floating!)
    pelv_t = [0.00, 0.22, 0.52, 0.82, 1.00]
    for sgn in (1.0, -1.0):
        def pelv_lead(t, sgn=sgn):
            x = lerp(-0.10, -0.35, t ** 0.88) + 0.032 * math.sin(math.pi * t)
            # Root well inside lower belly (y = 0.045, z = -0.145) so zero gap ever appears from any angle!
            y = sgn * lerp(0.045, 0.245, t ** 0.92)
            z = lerp(-0.140, -0.285, t ** 0.92) - 0.010 * math.sin(math.pi * t)
            return Vector((x, y, z))

        def pelv_trail(t, sgn=sgn):
            x = lerp(-0.34, -0.39, t) + 0.024 * math.sin(math.pi * t)
            y = sgn * lerp(0.038, 0.225, t ** 0.92)
            z = lerp(-0.135, -0.278, t ** 0.92)
            return Vector((x, y, z))

        def pelv_nrm(t, s, sgn=sgn):
            return Vector((0.06, sgn * lerp(0.60, 0.48, t), lerp(0.79, 0.87, t))).normalized()

        def pelv_camber(t, s):
            return 0.009 * math.sin(math.pi * s) * math.sin(math.pi * t)

        fins.append(build_hydrofoil_fin(
            f"Stelly_Pelv{'L' if sgn > 0 else 'R'}",
            pelv_lead,
            pelv_trail,
            thick_fn=lambda t: lerp(0.025, 0.007, t ** 0.85),
            normal_fn=pelv_nrm,
            n_span=4,
            uv_rect=FIN_UV_RECTS["pelv_l" if sgn > 0 else "pelv_r"],
            s_vals=s_minor,
            camber_fn=pelv_camber,
            root_flare_amp=0.85,
            root_flare_span=0.32,
            subsurf=1,
            t_vals_custom=pelv_t,
        ))

    # 4. Second Dorsal Fin: low, soft, hydrofoil fin blending smoothly into upper peduncle
    d2_t = [0.00, 0.24, 0.56, 0.84, 1.00]

    def d2_lead(t):
        x = lerp(-0.54, -0.78, t ** 0.85) + 0.036 * math.sin(math.pi * t)
        z = lerp(0.072, 0.205, t ** 0.88)
        return Vector((x, 0.0, z))

    def d2_trail(t):
        x = lerp(-0.82, -0.83, t) + 0.022 * math.sin(math.pi * t)
        z = lerp(0.058, 0.195, t ** 0.92)
        return Vector((x, 0.0, z))

    fins.append(build_hydrofoil_fin(
        "Stelly_Dorsal2",
        d2_lead,
        d2_trail,
        thick_fn=lambda t: lerp(0.022, 0.007, t ** 0.85),
        normal_fn=lambda t, s: Vector((0.0, 1.0, 0.0)),
        n_span=4,
        uv_rect=FIN_UV_RECTS["dorsal2"],
        s_vals=s_minor,
        root_flare_amp=0.80,
        root_flare_span=0.32,
        subsurf=1,
        t_vals_custom=d2_t,
    ))

    # 5. Anal Fin: small, softly rounded hydrofoil fin on lower peduncle
    def anal_lead(t):
        x = lerp(-0.58, -0.80, t ** 0.85) + 0.032 * math.sin(math.pi * t)
        z = lerp(-0.062, -0.186, t ** 0.88)
        return Vector((x, 0.0, z))

    def anal_trail(t):
        x = lerp(-0.84, -0.85, t) + 0.022 * math.sin(math.pi * t)
        z = lerp(-0.050, -0.176, t ** 0.92)
        return Vector((x, 0.0, z))

    fins.append(build_hydrofoil_fin(
        "Stelly_Anal",
        anal_lead,
        anal_trail,
        thick_fn=lambda t: lerp(0.021, 0.006, t ** 0.85),
        normal_fn=lambda t, s: Vector((0.0, 1.0, 0.0)),
        n_span=4,
        uv_rect=FIN_UV_RECTS["anal"],
        s_vals=s_minor,
        root_flare_amp=0.80,
        root_flare_span=0.32,
        subsurf=1,
        t_vals_custom=d2_t,
    ))

    # 6. Caudal Fin: sculpted crescent shark tail with sleek peduncle blend, NACA hydrofoil section,
    #    rounded leading edges, thin trailing membrane, and subtle subterminal notch on upper lobe!
    def build_caudal_fin():
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new("UVMap")
        u0, v0, u1, v1 = FIN_UV_RECTS["caudal"]
        vm = 0.5 * (v0 + v1)
        pad = 0.004

        s_vals = [0.00, 0.10, 0.30, 0.62, 1.00]
        n_chord = len(s_vals) - 1
        t_vals = [-1.00, -0.90, -0.72, -0.48, -0.22, 0.00, 0.22, 0.48, 0.72, 0.85, 0.94, 1.00]
        n_ring = 2 * n_chord

        def tail_lead(t):
            at = abs(t)
            tip_r = sstep(0.86, 1.0, at)
            if t >= 0.0:
                x = lerp(-0.98, -1.78, at ** 1.30) + 0.055 * math.sin(math.pi * at) - 0.05 * (tip_r ** 1.8)
                z = lerp(0.006, 0.535, at ** 0.82) - 0.012 * (tip_r ** 2)
            else:
                x = lerp(-0.98, -1.52, at ** 1.28) + 0.042 * math.sin(math.pi * at) - 0.04 * (tip_r ** 1.8)
                z = lerp(0.006, -0.395, at ** 0.84) + 0.010 * (tip_r ** 2)
            return Vector((x, 0.0, z))

        def tail_trail(t):
            at = abs(t)
            if t >= 0.0:
                x = lerp(-1.33, -1.84, at ** 1.22) - 0.105 * math.sin(math.pi * (at ** 0.78))
                z = lerp(0.015, 0.515, at ** 0.96)
                subterm = bump(at, 0.80, 0.072)
                x += 0.036 * subterm
                z -= 0.011 * subterm
            else:
                x = lerp(-1.33, -1.57, at ** 1.20) - 0.090 * math.sin(math.pi * (at ** 0.78))
                z = lerp(0.015, -0.380, at ** 0.96)
            return Vector((x, 0.0, z))

        rings = []
        for t in t_vals:
            at = abs(t)
            L = tail_lead(t)
            T = tail_trail(t)
            # Sleek muscular taper matching peduncle width (~0.036) with zero bulge in top view!
            upper_spine = 1.0 + (0.18 * (1.0 - at) if t > 0 else 0.0)
            th = lerp(0.034, 0.010, at ** 0.72) * (1.0 - 0.38 * sstep(0.86, 1.0, at)) * upper_spine
            ring = []
            for k in range(n_ring):
                if k <= n_chord:
                    s = s_vals[k]
                    side = 1.0
                else:
                    s = s_vals[2 * n_chord - k]
                    side = -1.0
                foil = 0.0 if (k == 0 or k == n_chord) else naca_foil(s)
                p = L.lerp(T, s)
                ring.append(bm.verts.new(p + Vector((0.0, side * th * foil, 0.0))))
            rings.append(ring)

        def cuv(t, s, side_a):
            tn = 0.5 * (t + 1.0)
            uu = lerp(u0 + pad, u1 - pad, s)
            vv = lerp(vm + pad * 0.5, v1 - pad, tn) if side_a else lerp(vm - pad * 0.5, v0 + pad, tn)
            return (uu, vv)

        for i in range(len(t_vals) - 1):
            t0, t1 = t_vals[i], t_vals[i + 1]
            for k in range(n_ring):
                kn = (k + 1) % n_ring
                f = bm.faces.new((rings[i][k], rings[i + 1][k], rings[i + 1][kn], rings[i][kn]))
                f.smooth = True
                side_a = k < n_chord
                s0 = s_vals[k] if k <= n_chord else s_vals[2 * n_chord - k]
                s1 = s_vals[kn] if kn <= n_chord else s_vals[2 * n_chord - kn]
                uvs = [cuv(t0, s0, side_a), cuv(t1, s0, side_a), cuv(t1, s1, side_a), cuv(t0, s1, side_a)]
                for lp, uv in zip(f.loops, uvs):
                    lp[uv_layer].uv = uv

        for end_ring, flip, t_end in ((rings[-1], False, 1.0), (rings[0], True, -1.0)):
            for k in range(1, n_chord):
                va0 = end_ring[k - 1]
                va1 = end_ring[k]
                vb1 = end_ring[2 * n_chord - k]
                vb0 = end_ring[2 * n_chord - (k - 1)] if k > 1 else end_ring[0]
                verts = [va0, va1, vb1] if k == 1 else [va0, va1, vb1, vb0]
                if flip:
                    verts = list(reversed(verts))
                try:
                    f = bm.faces.new(verts)
                    f.smooth = True
                    for lp in f.loops:
                        lp[uv_layer].uv = cuv(t_end, 0.45, True)
                except ValueError:
                    pass
            try:
                verts = [end_ring[n_chord - 1], end_ring[n_chord], end_ring[n_chord + 1]]
                if flip:
                    verts = list(reversed(verts))
                f = bm.faces.new(verts)
                f.smooth = True
                for lp in f.loops:
                    lp[uv_layer].uv = cuv(t_end, 0.95, True)
            except ValueError:
                pass

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        me = bpy.data.meshes.new("Stelly_Caudal")
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new("Stelly_Caudal", me)
        bpy.context.scene.collection.objects.link(ob)
        sub = ob.modifiers.new("Subsurf", "SUBSURF")
        sub.levels = 1
        sub.render_levels = 1
        sub.uv_smooth = "PRESERVE_BOUNDARIES"
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier=sub.name)
        for p in ob.data.polygons:
            p.use_smooth = True
        return ob

    fins.append(build_caudal_fin())
    return fins


def build_eyes():
    """Slightly larger, calm dark glossy eyes nestled cleanly into sculpted sockets."""
    # Compute exact body lateral surface at eye position so the eyeball sits naturally inside the socket
    surf_y = HALF_W(EYE_U) * (1.0 + 0.09 * (1.0 - sstep(0.0, 0.14, EYE_U)))
    # Seat eye center neatly inside the sculpted socket so it never protrudes like a bead in top view!
    eye_cy = surf_y - 0.032
    eyes = []
    for sgn in (1.0, -1.0):
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.new("UVMap")
        bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=EYE_R)
        cx, cy, cz = EYE_X, sgn * eye_cy, EYE_Z
        for v in bm.verts:
            v.co = Vector((cx + v.co.x * 1.04, cy + v.co.y * 0.72, cz + v.co.z * 0.98))
        for f in bm.faces:
            f.smooth = True
            for lp in f.loops:
                d = lp.vert.co - Vector((cx, cy, cz))
                # Consistent eye-forward orientation on both left and right sides (+u = forward toward nose)
                u = clamp(0.5 + d.x / (2.0 * EYE_R * 1.06), 0.0, 1.0)
                v_c = clamp(0.5 + d.z / (2.0 * EYE_R * 1.00), 0.0, 1.0)
                lp[uv_layer].uv = (lerp(0.880, 0.980, u), lerp(0.255, 0.425, v_c))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        me = bpy.data.meshes.new(f"Stelly_Eye{'L' if sgn > 0 else 'R'}")
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(me.name, me)
        bpy.context.scene.collection.objects.link(ob)
        for p in ob.data.polygons:
            p.use_smooth = True
        eyes.append(ob)
    return eyes


# =============================================================================
# Painterly 3D-space Albedo Texture (1024x1024 desktop + 512x512 mobile)
# Clear countershading, painterly mottling & varied spots, subtle flank stripe,
# fin edge/tip/root shading, soft curved recessed gills, warm iris + catchlight,
# and baked multi-scale + contact Ambient Occlusion.
# =============================================================================
def hash3(ix, iy, iz):
    n = ix * 374761393 + iy * 668265263 + iz * 2147483647
    n = (n ^ (n >> 13)) * 1274126177
    n = n ^ (n >> 16)
    return (n & 0xFFFFFF) / float(0x1000000)


def value_noise_3d(x, y, z):
    ix = np.floor(x).astype(np.int64)
    iy = np.floor(y).astype(np.int64)
    iz = np.floor(z).astype(np.int64)
    fx = x - ix
    fy = y - iy
    fz = z - iz
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)
    uz = fz * fz * (3.0 - 2.0 * fz)

    def h(dx, dy, dz):
        return hash3(ix + dx, iy + dy, iz + dz)

    c00 = h(0, 0, 0) + (h(1, 0, 0) - h(0, 0, 0)) * ux
    c10 = h(0, 1, 0) + (h(1, 1, 0) - h(0, 1, 0)) * ux
    c01 = h(0, 0, 1) + (h(1, 0, 1) - h(0, 0, 1)) * ux
    c11 = h(0, 1, 1) + (h(1, 1, 1) - h(0, 1, 1)) * ux
    c0 = c00 + (c10 - c00) * uy
    c1 = c01 + (c11 - c01) * uy
    return c0 + (c1 - c0) * uz


def fbm_3d(x, y, z, octaves=4):
    val = np.zeros_like(x, dtype=np.float32)
    amp = 0.5
    tot = 0.0
    freq = 1.0
    for i in range(octaves):
        val += amp * value_noise_3d(x * freq + i * 7.31, y * freq + i * 3.17, z * freq + i * 5.93)
        tot += amp
        amp *= 0.5
        freq *= 2.04
    return val / tot


def voronoi_spots_3d(x, y, z, scale, jitter=0.84, seed_off=0):
    qx = x * scale
    qy = y * scale
    qz = z * scale
    ix = np.floor(qx).astype(np.int64)
    iy = np.floor(qy).astype(np.int64)
    iz = np.floor(qz).astype(np.int64)

    min_d2 = np.full_like(x, 10.0, dtype=np.float32)
    cell_id = np.zeros_like(x, dtype=np.float32)
    cell_id2 = np.zeros_like(x, dtype=np.float32)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                cx = ix + dx
                cy = iy + dy
                cz = iz + dz
                jx = hash3(cx + seed_off, cy * 3 + 17, cz * 5 + 31)
                jy = hash3(cx * 7 + 11, cy + seed_off, cz * 13 + 23)
                jz = hash3(cx * 11 + 5, cy * 17 + 29, cz + seed_off)
                px = cx + 0.5 + (jx - 0.5) * jitter
                py = cy + 0.5 + (jy - 0.5) * jitter
                pz = cz + 0.5 + (jz - 0.5) * jitter
                d2 = (qx - px) ** 2 + (qy - py) ** 2 + (qz - pz) ** 2
                mask = d2 < min_d2
                min_d2 = np.where(mask, d2, min_d2)
                cell_id = np.where(mask, hash3(cx * 19 + seed_off, cy * 23 + 7, cz * 29 + 13), cell_id)
                cell_id2 = np.where(mask, hash3(cx * 31 + 3, cy * 11 + seed_off, cz * 17 + 41), cell_id2)
    return np.sqrt(min_d2), cell_id, cell_id2


def bake_vertex_ao(mesh_obj, rays=44, dist_near=0.16, dist_far=0.52):
    """Multi-scale hemisphere raycast AO catching both tight fin-root crevices and broad underside occlusion."""
    me = mesh_obj.data
    verts = [v.co.copy() for v in me.vertices]
    polys = [list(p.vertices) for p in me.polygons]
    bvh = BVHTree.FromPolygons(verts, polys, all_triangles=False)
    dirs = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(rays):
        z = math.sqrt(1.0 - (i + 0.5) / rays)
        r = math.sqrt(max(0.0, 1.0 - z * z))
        a = i * golden
        dirs.append((math.cos(a) * r, math.sin(a) * r, z))

    ao = np.ones(len(me.vertices), dtype=np.float32)
    for vi, v in enumerate(me.vertices):
        n = v.normal
        if n.length < 0.5:
            continue
        z_ax = n
        xh = Vector((1.0, 0.0, 0.0)) if abs(z_ax.x) < 0.9 else Vector((0.0, 1.0, 0.0))
        x_ax = (xh - z_ax * xh.dot(z_ax)).normalized()
        y_ax = z_ax.cross(x_ax)
        orig = v.co + n * 0.004
        occ_near = 0.0
        occ_far = 0.0
        for dx, dy, dz in dirs:
            d = x_ax * dx + y_ax * dy + z_ax * dz
            hit = bvh.ray_cast(orig, d, dist_far)
            if hit[0] is not None:
                hdist = hit[3]
                occ_far += 1.0 - (hdist / dist_far) ** 0.70
                if hdist < dist_near:
                    occ_near += 1.0 - (hdist / dist_near) ** 0.65
        occ = 0.55 * (occ_near / rays) + 0.45 * (occ_far / rays)
        ao[vi] = clamp(1.0 - 0.78 * occ, 0.42, 1.0)
    return ao


def decode_fin_st(uv_u, uv_v):
    """Map UV coordinates inside FIN_UV_RECTS back to exact (fin_s, fin_t, fin_kind) for painterly fin shading."""
    fin_s = np.zeros_like(uv_u, dtype=np.float32)
    fin_t = np.zeros_like(uv_u, dtype=np.float32)
    fin_kind = np.zeros_like(uv_u, dtype=np.int8)  # 1=dorsal1, 2=pec, 3=pelv, 4=dorsal2/anal, 5=caudal
    pad = 0.004
    kind_map = {
        "dorsal1": 1, "pec_l": 2, "pec_r": 2,
        "pelv_l": 3, "pelv_r": 3,
        "dorsal2": 4, "anal": 4, "caudal": 5,
    }
    for name, (u0, v0, u1, v1) in FIN_UV_RECTS.items():
        m = (uv_u >= u0 - 0.002) & (uv_u <= u1 + 0.002) & (uv_v >= v0 - 0.002) & (uv_v <= v1 + 0.002)
        if not np.any(m):
            continue
        vm = 0.5 * (v0 + v1)
        s_loc = np.clip((uv_u[m] - (u0 + pad)) / max(1e-5, (u1 - u0 - 2.0 * pad)), 0.0, 1.0)
        # Side A sits in [vm..v1], Side B sits in [v0..vm]
        span_half = max(1e-5, (v1 - vm - 1.5 * pad))
        t_raw = np.where(
            uv_v[m] >= vm,
            (uv_v[m] - (vm + 0.5 * pad)) / span_half,
            ((vm - 0.5 * pad) - uv_v[m]) / span_half,
        )
        t_loc = np.clip(t_raw, 0.0, 1.0)
        if name == "caudal":
            # For caudal, t_loc=0 is lower tip, 0.5 is center root, 1.0 is upper tip -> convert to radial distance from root!
            t_loc = np.abs(t_loc * 2.0 - 1.0)
        fin_s[m] = s_loc
        fin_t[m] = t_loc
        fin_kind[m] = kind_map[name]
    return fin_s, fin_t, fin_kind


def paint_albedo_texture(mesh_obj, size=1024):
    me = mesh_obj.data
    me.calc_loop_triangles()
    uv_layer = me.uv_layers.active.data
    ao_verts = bake_vertex_ao(mesh_obj)

    pos_buf = np.zeros((size, size, 3), dtype=np.float32)
    nrm_buf = np.zeros((size, size, 3), dtype=np.float32)
    uv_buf = np.zeros((size, size, 2), dtype=np.float32)
    ao_buf = np.ones((size, size), dtype=np.float32)
    mat_buf = np.full((size, size), -1, dtype=np.int8)
    mask_buf = np.zeros((size, size), dtype=bool)

    for tri in me.loop_triangles:
        ls = tri.loops
        vs = [me.vertices[me.loops[l].vertex_index] for l in ls]
        uvs = [uv_layer[l].uv for l in ls]
        p0 = np.array(vs[0].co, dtype=np.float32)
        p1 = np.array(vs[1].co, dtype=np.float32)
        p2 = np.array(vs[2].co, dtype=np.float32)
        n0 = np.array(vs[0].normal, dtype=np.float32)
        n1 = np.array(vs[1].normal, dtype=np.float32)
        n2 = np.array(vs[2].normal, dtype=np.float32)
        a0, a1, a2 = ao_verts[vs[0].index], ao_verts[vs[1].index], ao_verts[vs[2].index]

        x0, y0 = uvs[0].x * size, uvs[0].y * size
        x1, y1 = uvs[1].x * size, uvs[1].y * size
        x2, y2 = uvs[2].x * size, uvs[2].y * size

        min_x = max(0, int(math.floor(min(x0, x1, x2))) - 1)
        max_x = min(size - 1, int(math.ceil(max(x0, x1, x2))) + 1)
        min_y = max(0, int(math.floor(min(y0, y1, y2))) - 1)
        max_y = min(size - 1, int(math.ceil(max(y0, y1, y2))) + 1)
        if min_x > max_x or min_y > max_y:
            continue

        denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(denom) < 1e-8:
            continue

        xs = np.arange(min_x, max_x + 1, dtype=np.float32) + 0.5
        ys = np.arange(min_y, max_y + 1, dtype=np.float32) + 0.5
        gx, gy = np.meshgrid(xs, ys)

        w0 = ((y1 - y2) * (gx - x2) + (x2 - x1) * (gy - y2)) / denom
        w1 = ((y2 - y0) * (gx - x2) + (x0 - x2) * (gy - y2)) / denom
        w2 = 1.0 - w0 - w1

        inside = (w0 >= -0.002) & (w1 >= -0.002) & (w2 >= -0.002)
        if not np.any(inside):
            continue

        sub_pos = w0[..., None] * p0 + w1[..., None] * p1 + w2[..., None] * p2
        sub_nrm = w0[..., None] * n0 + w1[..., None] * n1 + w2[..., None] * n2
        sub_ao = w0 * a0 + w1 * a1 + w2 * a2

        avg_v = (uvs[0].y + uvs[1].y + uvs[2].y) / 3.0
        part_code = 2 if tri.material_index == 1 else (0 if avg_v >= 0.45 else 1)

        sl = (slice(min_y, max_y + 1), slice(min_x, max_x + 1))
        pos_buf[sl][inside] = sub_pos[inside]
        nrm_buf[sl][inside] = sub_nrm[inside]
        uv_buf[sl][inside, 0] = (gx[inside] / size)
        uv_buf[sl][inside, 1] = (gy[inside] / size)
        ao_buf[sl][inside] = sub_ao[inside]
        mat_buf[sl][inside] = part_code
        mask_buf[sl][inside] = True

    rgba = np.zeros((size, size, 4), dtype=np.float32)
    rgba[..., 3] = 1.0

    valid = mask_buf
    vx = pos_buf[..., 0][valid]
    vy = pos_buf[..., 1][valid]
    vz = pos_buf[..., 2][valid]
    vnx = nrm_buf[..., 0][valid]
    vny = nrm_buf[..., 1][valid]
    vnz = nrm_buf[..., 2][valid]
    vlen = np.maximum(1e-5, np.sqrt(vnx * vnx + vny * vny + vnz * vnz))
    vnx = vnx / vlen
    vny = vny / vlen
    vnz = vnz / vlen
    vu = uv_buf[..., 0][valid]
    vv = uv_buf[..., 1][valid]
    vao = ao_buf[valid]
    vmat = mat_buf[valid]

    is_body = (vmat == 0)
    is_fin = (vmat == 1)
    is_eye = (vmat == 2)

    u_along = np.clip((X_NOSE - vx) / BODY_LEN, 0.0, 1.32)

    # ---- Multi-frequency painterly gouache / oil-wash variation ----
    mottle_low = fbm_3d(vx * 1.9 + 2.1, vy * 3.2, vz * 3.2 + 1.4, octaves=3)
    brush_coarse = fbm_3d(vx * 3.6, vy * 6.8, vz * 6.8, octaves=4)
    brush_fine = fbm_3d(vx * 14.0, vy * 22.0, vz * 22.0, octaves=3)
    brush_grain = value_noise_3d(vx * 44.0, vy * 44.0, vz * 44.0)

    warp_x = (brush_coarse - 0.5) * 0.12
    warp_y = (fbm_3d(vx * 5.4 + 11.3, vy * 5.4, vz * 5.4, octaves=3) - 0.5) * 0.11
    warp_z = (fbm_3d(vx * 5.4, vy * 5.4 + 7.1, vz * 5.4 + 3.4, octaves=3) - 0.5) * 0.11

    # ---- Palette sampled from stelly-concept.png (rich warm grey-brown back -> bright warm sandy-cream belly!) ----
    c_back_deep = np.array([0.32, 0.30, 0.22], dtype=np.float32)   # Rich warm grey-brown dorsal ridge
    c_back_mid = np.array([0.48, 0.45, 0.34], dtype=np.float32)    # Warm grey-brown upper back
    c_flank_warm = np.array([0.65, 0.61, 0.47], dtype=np.float32)  # Luminous warm taupe-ochre flank
    c_flank_stripe = np.array([0.79, 0.75, 0.60], dtype=np.float32)# Faint lighter sunlit flank stripe
    c_belly_cream = np.array([0.98, 0.94, 0.81], dtype=np.float32) # Bright warm sandy-cream belly!
    c_belly_shade = np.array([0.84, 0.79, 0.66], dtype=np.float32) # Warm cream underside shadow
    c_spot_soft = np.array([0.34, 0.31, 0.22], dtype=np.float32)   # Soft dorsal/upper spots
    c_spot_dark = np.array([0.25, 0.23, 0.16], dtype=np.float32)   # Richer mid-flank dappled spots
    c_fin_base_col = np.array([0.56, 0.52, 0.41], dtype=np.float32)# Warm grey-brown fin body
    c_fin_lead = np.array([0.74, 0.70, 0.56], dtype=np.float32)    # Slightly lighter rounded leading edge
    c_fin_edge = np.array([0.31, 0.28, 0.21], dtype=np.float32)    # Darker smoky-taupe trailing edge & tips

    zt_arr = np.interp(u_along, [0.0, 0.08, 0.20, 0.42, 0.68, 0.90, 1.0], [0.04, 0.14, 0.22, 0.28, 0.17, 0.07, 0.050])
    zb_arr = np.interp(u_along, [0.0, 0.08, 0.20, 0.42, 0.68, 0.90, 1.0], [-0.04, -0.145, -0.20, -0.236, -0.14, -0.06, -0.038])
    z_rel = (vz - zb_arr) / np.maximum(0.05, zt_arr - zb_arr)

    # ---- Clear countershading with soft wavy boundary (like stelly-concept.png!) ----
    cs_line = np.interp(u_along, [0.0, 0.08, 0.18, 0.34, 0.58, 0.80, 1.0], [0.47, 0.45, 0.39, 0.34, 0.33, 0.34, 0.32])
    # Gentle organic wave along the flank countershading line
    cs_wave = 0.032 * np.sin(u_along * 18.0 + 0.6) + (mottle_low - 0.5) * 0.095 + (brush_fine - 0.5) * 0.030
    cs_wavy = cs_line + cs_wave

    # Silky smooth transition (slightly wider on the snout so there's zero hard nose-tip band!)
    cs_width = np.where(u_along < 0.14, lerp(0.32, 0.20, np.clip(u_along / 0.14, 0.0, 1.0)), 0.20)
    back_mix = np.clip((z_rel - (cs_wavy - 0.5 * cs_width)) / cs_width, 0.0, 1.0)
    back_mix = back_mix * back_mix * (3.0 - 2.0 * back_mix)

    # Warm cream belly with gentle underside shading (stays clearly creamy-light, never muddy!)
    belly_under = np.clip((-vnz - 0.28) / 0.70, 0.0, 1.0)
    belly_col = c_belly_cream[None, :] * (1.0 - 0.38 * belly_under[..., None]) + c_belly_shade[None, :] * (0.38 * belly_under[..., None])

    # Upper body countershading: warm mid-flank -> darker grey-brown upper back -> deep dorsal ridge
    dorsal_t = np.clip((z_rel - 0.40) / 0.44, 0.0, 1.0)
    dorsal_t = dorsal_t * dorsal_t * (3.0 - 2.0 * dorsal_t)
    back_col = c_flank_warm[None, :] * (1.0 - dorsal_t[..., None]) + c_back_mid[None, :] * dorsal_t[..., None]

    ridge_t = np.clip((z_rel - 0.70) / 0.30, 0.0, 1.0)
    ridge_t = ridge_t * ridge_t * (3.0 - 2.0 * ridge_t)
    back_col = back_col * (1.0 - 0.64 * ridge_t[..., None]) + c_back_deep[None, :] * (0.64 * ridge_t[..., None])

    # Subtle snout darkening on very top of nose bridge (matches concept)
    snout_top = np.clip((0.16 - u_along) / 0.14, 0.0, 1.0) * np.clip((z_rel - 0.54) / 0.34, 0.0, 1.0)
    back_col = back_col * (1.0 - 0.26 * snout_top[..., None]) + c_back_deep[None, :] * (0.26 * snout_top[..., None])

    col = belly_col * (1.0 - back_mix[..., None]) + back_col * back_mix[..., None]

    # Faint lighter flank stripe running gently above the countershading line (matches concept!)
    stripe_dz = (z_rel - (cs_wavy + 0.09)) / 0.10
    stripe_along = np.clip((u_along - 0.12) / 0.14, 0.0, 1.0) * np.clip((0.96 - u_along) / 0.14, 0.0, 1.0)
    flank_stripe = np.exp(-stripe_dz * stripe_dz) * stripe_along * (0.65 + 0.35 * mottle_low)
    col = col * (1.0 - 0.28 * flank_stripe[..., None]) + c_flank_stripe[None, :] * (0.28 * flank_stripe[..., None])

    # Low-frequency painterly mottling + subtle brush texture (breaks up CG uniformity!)
    warm_shift = (mottle_low - 0.5) * 0.15
    col[..., 0] *= (1.0 + warm_shift * 1.10)
    col[..., 1] *= (1.0 + warm_shift * 0.94)
    col[..., 2] *= (1.0 + warm_shift * 0.70)
    col *= (0.95 + 0.10 * brush_coarse[..., None] + 0.045 * (brush_fine[..., None] - 0.5) + 0.025 * (brush_grain[..., None] - 0.5))

    # Subtle broad leopard-shark dorsal saddle bands across back & upper flanks
    band_env = np.clip((u_along - 0.14) / 0.14, 0.0, 1.0) * np.clip((0.98 - u_along) / 0.12, 0.0, 1.0)
    saddle_wave = 0.5 + 0.5 * np.sin((vx + warp_x * 0.6) * 14.5 + np.abs(vy) * 1.4)
    saddle_mask = (saddle_wave ** 1.6) * band_env * back_mix * np.clip((z_rel - 0.36) / 0.42, 0.0, 1.0)
    col = col * (1.0 - 0.16 * saddle_mask[..., None]) + c_back_deep[None, :] * (0.16 * saddle_mask[..., None])

    # ---- Painterly organic spots: varied size & softness, larger/fainter on back, fading on belly ----
    sx = vx + warp_x * 0.85
    sy = vy + warp_y * 0.85
    sz = vz + warp_z * 0.85

    # Layer 1: Larger, SOFTER dorsal/upper-flank blotches (broader & fainter toward the back!)
    d1, id1, soft1 = voronoi_spots_3d(sx * 1.08, sy * 1.08, sz * 0.96, scale=7.6, jitter=0.80, seed_off=101)
    r1 = 0.34 + 0.18 * id1 + (brush_fine - 0.5) * 0.08
    keep1 = np.where(id1 > 0.12, 1.0, 0.0)
    feather1 = np.maximum(0.14, r1 * (0.52 + 0.30 * soft1))
    spot1 = (1.0 - np.clip((d1 - r1 * 0.45) / feather1, 0.0, 1.0)) * keep1
    spot1 = spot1 * spot1 * (3.0 - 2.0 * spot1)

    # Layer 2: Medium dappled flank spots (even, natural leopard-shark dappling like stelly-concept.png!)
    d2, id2, soft2 = voronoi_spots_3d(sx * 1.20 + 4.3, sy * 1.20 + 2.1, sz * 1.12 + 6.7, scale=12.4, jitter=0.82, seed_off=307)
    r2 = 0.33 + 0.16 * id2 + (brush_fine - 0.5) * 0.07
    keep2 = np.where(id2 > 0.15, 1.0, 0.0)
    feather2 = np.maximum(0.09, r2 * (0.42 + 0.32 * soft2))
    spot2 = (1.0 - np.clip((d2 - r2 * 0.48) / feather2, 0.0, 1.0)) * keep2
    spot2 = spot2 * spot2 * (3.0 - 2.0 * spot2) * (0.64 + 0.36 * soft2)

    # Layer 3: Small delicate flank pebbles/freckles (subtle detail near lower flank & tail stock)
    d3, id3, soft3 = voronoi_spots_3d(sx * 1.32 + 8.9, sy * 1.32 + 5.4, sz * 1.28 + 1.2, scale=20.0, jitter=0.84, seed_off=521)
    r3 = 0.28 + 0.14 * id3
    keep3 = np.where(id3 > 0.26, 1.0, 0.0)
    feather3 = np.maximum(0.07, r3 * (0.44 + 0.28 * soft3))
    spot3 = (1.0 - np.clip((d3 - r3 * 0.44) / feather3, 0.0, 1.0)) * keep3
    spot3 = spot3 * spot3 * (3.0 - 2.0 * spot3) * (0.52 + 0.44 * soft3)

    # Spot distribution: larger & fainter near dorsal ridge, rich harmonious dappled field across flanks, fading on belly & snout
    spot_along = np.clip((u_along - 0.11) / 0.13, 0.0, 1.0) * np.clip((1.05 - u_along) / 0.13, 0.0, 1.0)
    spot_vert = np.clip((z_rel - (cs_wavy - 0.02)) / 0.20, 0.0, 1.0)
    dorsal_fade = 1.0 - 0.32 * np.clip((z_rel - 0.72) / 0.28, 0.0, 1.0)
    back_weight = np.clip((z_rel - 0.56) / 0.36, 0.0, 1.0)
    flank_weight = 1.0 - 0.46 * back_weight

    body_spots = (
        spot1 * (0.66 + 0.34 * back_weight)
        + spot2 * (0.92 * flank_weight)
        + spot3 * (0.56 * flank_weight)
    )
    body_spots = np.clip(body_spots, 0.0, 1.0) * spot_along * spot_vert * dorsal_fade * (0.80 + 0.24 * saddle_wave)
    body_spots = np.where(is_body, body_spots, 0.0)

    spot_col = c_spot_soft[None, :] * (0.42 + 0.58 * back_weight[..., None]) + c_spot_dark[None, :] * (0.58 * (1.0 - back_weight[..., None]))
    col = col * (1.0 - 0.70 * body_spots[..., None]) + spot_col * (0.70 * body_spots[..., None])

    # ---- Painterly Fin Shading using exact (fin_s, fin_t, fin_kind) coordinates! ----
    fin_s, fin_t, fin_kind = decode_fin_st(vu, vv)
    # Warm luminous taupe-grey fin base matching body flanks + subtle radiating fin-ray texture
    fin_ray = fbm_3d(vx * 22.0 + fin_s * 6.0, vy * 22.0, vz * 14.0 + fin_t * 3.0, octaves=2)
    fin_base = c_fin_base_col[None, :] * (0.95 + 0.14 * brush_coarse[..., None]) + (brush_fine[..., None] - 0.5) * 0.05
    fin_base *= (0.94 + 0.10 * fin_ray[..., None])

    # Slightly lighter rounded leading edge (catches light cleanly along the thick hydrofoil bullnose!)
    lead_hi = np.clip((0.28 - fin_s) / 0.28, 0.0, 1.0) ** 1.35
    lead_hi *= (0.60 + 0.40 * (1.0 - fin_t * 0.50))
    fin_base = fin_base * (1.0 - 0.42 * lead_hi[..., None]) + c_fin_lead[None, :] * (0.42 * lead_hi[..., None])

    # Graceful smoky darker shading toward trailing edge and tips (matches stelly-concept.png without turning muddy!)
    trail_grad = np.clip((fin_s - 0.48) / 0.52, 0.0, 1.0) ** 1.45
    tip_grad = np.clip((fin_t - 0.48) / 0.52, 0.0, 1.0) ** 1.40
    edge_dark = np.clip(trail_grad * 0.46 + tip_grad * 0.42, 0.0, 0.62)
    fin_base = fin_base * (1.0 - edge_dark[..., None]) + c_fin_edge[None, :] * (edge_dark[..., None])

    # Warm sandy-cream underside on pectorals & pelvics
    is_pec_pelv = (fin_kind == 2) | (fin_kind == 3)
    pec_under = np.clip((-vnz - 0.10) / 0.62, 0.0, 1.0) * np.where(is_pec_pelv, 1.0, 0.0)
    under_col = c_belly_shade[None, :] * (1.0 - 0.30 * edge_dark[..., None]) + c_fin_edge[None, :] * (0.30 * edge_dark[..., None])
    fin_base = fin_base * (1.0 - 0.72 * pec_under[..., None]) + under_col * (0.72 * pec_under[..., None])

    # Faint spot pattern continuing organically onto dorsal 1 and pectoral bases!
    is_dors_pec = (fin_kind == 1) | (fin_kind == 2)
    root_spot_env = np.clip((0.58 - fin_t) / 0.48, 0.0, 1.0) * np.where(is_dors_pec, 1.0, 0.0) * (1.0 - pec_under)
    fin_spots = np.clip(spot1 * 0.68 + spot2 * 0.58, 0.0, 1.0) * root_spot_env
    fin_base = fin_base * (1.0 - 0.42 * fin_spots[..., None]) + c_spot_soft[None, :] * (0.42 * fin_spots[..., None])

    # Subtle caudal pale lower-edge blending from cream belly into lower tail root
    is_caudal = (fin_kind == 5)
    caudal_belly = np.where(is_caudal & (vz < -0.02), 1.0, 0.0) * np.clip((0.38 - fin_t) / 0.38, 0.0, 1.0) * np.clip((0.55 - fin_s) / 0.55, 0.0, 1.0)
    fin_base = fin_base * (1.0 - 0.48 * caudal_belly[..., None]) + c_belly_shade[None, :] * (0.48 * caudal_belly[..., None])

    # Soft root-fillet transition AO (blends fin base smoothly into body without dark muddy seam)
    root_ao = np.clip((0.16 - fin_t) / 0.16, 0.0, 1.0) ** 1.6
    fin_base *= (1.0 - 0.12 * root_ao[..., None])

    col = np.where(is_fin[..., None], fin_base, col)

    # ---- Five curved, recessed gill slits (soft dark interior + warm light rims, NO hard black bars!) ----
    gill_dark = np.zeros_like(vx)
    gill_rim = np.zeros_like(vx)
    gill_pocket = np.zeros_like(vx)
    lat_mask = np.clip((np.abs(vy) - 0.145) / 0.065, 0.0, 1.0) * np.where(is_body, 1.0, 0.0)
    for gc, gh in zip(GILL_US, GILL_HEIGHTS):
        z_off = (vz - GILL_Z_CENTER) / gh
        vert_env = np.clip(1.0 - z_off * z_off, 0.0, 1.0) ** 0.95
        u_curve = gc + 0.0095 * (z_off * z_off) - 0.0075 * z_off
        du = (u_along - u_curve) / 0.0034
        slit = np.exp(-du * du) * vert_env * lat_mask
        du_sh = (u_along - (u_curve + 0.0022)) / 0.0052
        sh = np.exp(-du_sh * du_sh) * vert_env * lat_mask
        du_rim = (u_along - (u_curve - 0.0052)) / 0.0046
        rim = np.exp(-du_rim * du_rim) * vert_env * lat_mask
        gill_dark = np.maximum(gill_dark, slit)
        gill_pocket = np.maximum(gill_pocket, sh)
        gill_rim = np.maximum(gill_rim, rim)

    c_gill_inner = np.array([0.23, 0.21, 0.16], dtype=np.float32)  # Soft warm umber interior (NOT jet black!)
    c_gill_rim = np.array([0.88, 0.84, 0.72], dtype=np.float32)    # Warm light catchlight rim
    gill_zone_ao = (
        np.exp(-((u_along - 0.230) / 0.048) ** 2)
        * np.exp(-((vz - GILL_Z_CENTER) / 0.105) ** 2)
        * lat_mask
    )
    col *= (1.0 - 0.08 * gill_zone_ao[..., None])
    col = col * (1.0 - 0.20 * gill_pocket[..., None]) + c_gill_inner[None, :] * (0.20 * gill_pocket[..., None])
    col = col * (1.0 - 0.54 * gill_dark[..., None]) + c_gill_inner[None, :] * (0.54 * gill_dark[..., None])
    col = col * (1.0 - 0.40 * gill_rim[..., None]) + c_gill_rim[None, :] * (0.40 * gill_rim[..., None])

    # ---- Defined but closed gentle curved mouth line + soft chin AO ----
    half_w_arr = np.interp(u_along, [0.0, 0.04, 0.09, 0.17], [0.076, 0.176, 0.214, 0.252])
    y_norm_m = np.clip(np.abs(vy) / np.maximum(0.05, half_w_arr), 0.0, 1.0)
    mu_t_arr = np.clip((u_along - 0.042) / 0.110, 0.0, 1.0)
    mouth_z = np.interp(mu_t_arr, [0.0, 1.0], [-0.050, -0.068]) - 0.005 * np.sin(math.pi * mu_t_arr) - 0.005 * (1.0 - y_norm_m)
    dz_m = (vz - mouth_z) / 0.0054
    m_env = (
        np.clip((u_along - 0.040) / 0.015, 0.0, 1.0)
        * np.clip((0.154 - u_along) / 0.024, 0.0, 1.0)
        * np.clip((0.96 - y_norm_m) / 0.20, 0.0, 1.0)
        * np.where(is_body, 1.0, 0.0)
    )
    mouth_crease = np.exp(-dz_m * dz_m) * m_env
    dz_mlip = (vz - (mouth_z - 0.0085)) / 0.0075
    mouth_lip_hi = np.exp(-dz_mlip * dz_mlip) * m_env
    dz_mao = (vz - (mouth_z - 0.003)) / 0.020
    mouth_ao = np.exp(-dz_mao * dz_mao) * m_env
    c_mouth = np.array([0.24, 0.22, 0.17], dtype=np.float32)
    col *= (1.0 - 0.13 * mouth_ao[..., None])
    col = col * (1.0 - 0.22 * mouth_lip_hi[..., None]) + c_belly_cream[None, :] * (0.22 * mouth_lip_hi[..., None])
    col = col * (1.0 - 0.62 * mouth_crease[..., None]) + c_mouth[None, :] * (0.62 * mouth_crease[..., None])

    # ---- Faint nostrils (nares) neatly placed on lower-front snout surface, clearly separate from the mouth ----
    dn_x = (vx - (X_NOSE - 0.086)) / 0.011
    dn_y = (np.abs(vy) - 0.150) / 0.016
    dn_z = (vz - (-0.022)) / 0.0055
    nostril = np.exp(-(dn_x * dn_x + dn_y * dn_y + dn_z * dn_z)) * np.where(is_body, 1.0, 0.0)
    dn_rim_z = (vz - (-0.028)) / 0.006
    nostril_rim = np.exp(-(dn_x * dn_x + dn_y * dn_y + dn_rim_z * dn_rim_z)) * np.where(is_body, 1.0, 0.0)
    col = col * (1.0 - 0.16 * nostril_rim[..., None]) + c_belly_cream[None, :] * (0.16 * nostril_rim[..., None])
    col = col * (1.0 - 0.38 * nostril[..., None]) + c_mouth[None, :] * (0.38 * nostril[..., None])

    # ---- Soft eye socket shadow & gentle eyelid rim around the larger eye ----
    de_x = (vx - EYE_X) / (EYE_R * 1.40)
    de_z = (vz - EYE_Z) / (EYE_R * 1.30)
    de_r = np.sqrt(de_x * de_x + de_z * de_z)
    eye_lat = np.clip((np.abs(vy) - 0.12) / 0.05, 0.0, 1.0) * np.where(is_body, 1.0, 0.0)
    socket_sh = np.exp(-((de_r - 0.85) / 0.36) ** 2) * eye_lat
    upper_lid = np.exp(-((de_r - 0.96) / 0.20) ** 2) * np.clip((de_z + 0.15) / 0.65, 0.0, 1.0) * eye_lat
    lower_lid = np.exp(-((de_r - 1.08) / 0.22) ** 2) * np.clip((-de_z - 0.10) / 0.65, 0.0, 1.0) * eye_lat
    col = col * (1.0 - 0.28 * socket_sh[..., None]) + c_back_deep[None, :] * (0.28 * socket_sh[..., None])
    col = col * (1.0 - 0.34 * upper_lid[..., None]) + c_back_deep[None, :] * (0.34 * upper_lid[..., None])
    col = col * (1.0 - 0.24 * lower_lid[..., None]) + c_belly_cream[None, :] * (0.24 * lower_lid[..., None])

    # ---- Calm, characterful eye: dark iris, subtle warm amber ring & crisp white specular highlight ----
    eye_dx = (vx - EYE_X) / (EYE_R * 1.04)
    eye_dz = (vz - EYE_Z) / (EYE_R * 0.98)
    eye_r = np.sqrt(eye_dx * eye_dx + eye_dz * eye_dz)
    c_pupil = np.array([0.025, 0.022, 0.020], dtype=np.float32)
    c_iris_inner = np.array([0.11, 0.08, 0.05], dtype=np.float32)
    c_iris_warm = np.array([0.46, 0.34, 0.19], dtype=np.float32)
    c_iris_limbus = np.array([0.09, 0.07, 0.05], dtype=np.float32)
    c_glint = np.array([1.00, 0.99, 0.94], dtype=np.float32)

    mid_ring = np.clip((eye_r - 0.44) / 0.16, 0.0, 1.0)
    warm_ring = np.clip((eye_r - 0.56) / 0.14, 0.0, 1.0) * np.clip((0.88 - eye_r) / 0.14, 0.0, 1.0)
    crescent = warm_ring * np.clip((-eye_dz * 0.65 + eye_dx * 0.35 + 0.35), 0.0, 1.0)
    limbus = np.clip((eye_r - 0.80) / 0.15, 0.0, 1.0)

    eye_col = c_pupil[None, :] * (1.0 - mid_ring[..., None]) + c_iris_inner[None, :] * mid_ring[..., None]
    eye_col = eye_col * (1.0 - (0.50 * warm_ring + 0.24 * crescent)[..., None]) + c_iris_warm[None, :] * (0.50 * warm_ring + 0.24 * crescent)[..., None]
    eye_col = eye_col * (1.0 - 0.72 * limbus[..., None]) + c_iris_limbus[None, :] * (0.72 * limbus[..., None])

    # Crisp primary white specular highlight dot + tiny secondary pinpoint bounce
    g1_dx = (eye_dx - 0.25) / 0.165
    g1_dz = (eye_dz - 0.27) / 0.165
    glint1 = np.clip(1.0 - np.sqrt(g1_dx * g1_dx + g1_dz * g1_dz), 0.0, 1.0)
    glint1 = glint1 * glint1 * (3.0 - 2.0 * glint1)
    g2_dx = (eye_dx + 0.24) / 0.090
    g2_dz = (eye_dz + 0.24) / 0.090
    glint2 = np.exp(-(g2_dx * g2_dx + g2_dz * g2_dz)) * 0.35
    glint = np.clip(glint1 + glint2, 0.0, 1.0)
    eye_col = eye_col * (1.0 - glint[..., None]) + c_glint[None, :] * glint[..., None]
    col = np.where(is_eye[..., None], eye_col, col)

    # ---- Baked Ambient Occlusion (raycast + analytic contact AO: fin roots, under pectorals, mouth) ----
    under_pec_ao = (
        np.exp(-((u_along - 0.35) / 0.10) ** 2)
        * np.exp(-((vz - (-0.175)) / 0.068) ** 2)
        * np.clip((np.abs(vy) - 0.11) / 0.10, 0.0, 1.0)
        * np.where(is_body, 1.0, 0.0)
    )
    dorsal_root_ao = (
        np.exp(-((u_along - 0.44) / 0.12) ** 2)
        * np.clip((z_rel - 0.84) / 0.16, 0.0, 1.0)
        * np.exp(-(vy / 0.075) ** 2)
        * np.where(is_body, 1.0, 0.0)
    )
    pelv_root_ao = (
        np.exp(-((u_along - 0.63) / 0.065) ** 2)
        * np.exp(-((vz - (-0.155)) / 0.045) ** 2)
        * np.clip((np.abs(vy) - 0.04) / 0.06, 0.0, 1.0)
        * np.where(is_body, 1.0, 0.0)
    )
    contact_ao = 1.0 - np.clip(0.30 * under_pec_ao + 0.14 * dorsal_root_ao + 0.20 * pelv_root_ao, 0.0, 0.38)

    # Gentle baked form shading (keeps cream belly luminous while giving round 3D torso depth!)
    form_shade = np.where(is_eye, 1.0, 0.93 + 0.07 * np.clip(vnz, -1.0, 1.0))

    # Multi-scale raycast AO (clean crevices without crushing overall value!)
    ray_ao = np.where(is_eye, 1.0, 0.62 + 0.38 * vao)
    total_ao = np.where(is_eye, 1.0, np.clip(ray_ao * contact_ao * form_shade, 0.50, 1.04))
    col = np.clip(col * total_ao[..., None], 0.0, 1.0)
    rgba[..., :3][valid] = col

    # 8-pixel edge dilation so UV seams & mipmaps stay completely clean
    filled = valid.copy()
    rgb = rgba[..., :3].copy()
    for _ in range(8):
        if np.all(filled):
            break
        acc = np.zeros_like(rgb)
        cnt = np.zeros((size, size), dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, 1), (-1, 1), (1, -1)):
            s_f = np.roll(np.roll(filled, dy, axis=0), dx, axis=1)
            s_c = np.roll(np.roll(rgb, dy, axis=0), dx, axis=1)
            w = s_f.astype(np.float32)
            acc += s_c * w[..., None]
            cnt += w
        new_px = (~filled) & (cnt > 0.0)
        if not np.any(new_px):
            break
        rgb[new_px] = acc[new_px] / cnt[new_px, None]
        filled[new_px] = True

    rgb[~filled] = np.array([0.48, 0.44, 0.34], dtype=np.float32)
    rgba[..., :3] = rgb
    return rgba


def save_image_from_rgba(rgba, path, fmt="WEBP", quality=88):
    h, w, _ = rgba.shape
    img = bpy.data.images.new("_tmp_export", width=w, height=h, alpha=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(rgba.ravel())
    img.update()
    scene = bpy.context.scene
    scene.render.image_settings.file_format = fmt
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.quality = quality
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save_render(path, scene=scene)
    bpy.data.images.remove(img)


def downsample_box2x(rgba):
    lin = np.power(np.clip(rgba[..., :3], 0.0, 1.0), 2.2)
    h, w, _ = lin.shape
    small_lin = lin.reshape(h // 2, 2, w // 2, 2, 3).mean(axis=(1, 3))
    out = np.ones((h // 2, w // 2, 4), dtype=np.float32)
    out[..., :3] = np.power(np.clip(small_lin, 0.0, 1.0), 1.0 / 2.2)
    return out


# =============================================================================
# Armature, Skinning & Animations (Swim, Glide, Turn, Surface — preserved!)
# =============================================================================
SPINE_CHAIN = ["Spine1", "Spine2", "Spine3", "Tail1", "Tail2", "TailTip"]
ALL_BONES = ["Root", "Head", "Jaw", "PecL", "PecR"] + SPINE_CHAIN


def build_armature():
    arm_data = bpy.data.armatures.new("Stelly_Rig")
    arm = bpy.data.objects.new("Stelly_Rig", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None, connected=False):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent:
            b.parent = eb[parent]
            b.use_connect = connected
        return b

    add_bone("Root", (0.28, 0.0, 0.01), (0.05, 0.0, 0.01))
    add_bone("Head", (0.28, 0.0, 0.01), (1.35, 0.0, 0.00), parent="Root")
    add_bone("Jaw", (0.86, 0.0, -0.11), (1.24, 0.0, -0.08), parent="Head")
    add_bone("PecL", (0.50, 0.20, -0.14), (0.04, 0.68, -0.42), parent="Root")
    add_bone("PecR", (0.50, -0.20, -0.14), (0.04, -0.68, -0.42), parent="Root")

    pts = [
        ("Spine1", (0.28, 0.0, 0.01), (-0.06, 0.0, 0.02), "Root", False),
        ("Spine2", (-0.06, 0.0, 0.02), (-0.40, 0.0, 0.015), "Spine1", True),
        ("Spine3", (-0.40, 0.0, 0.015), (-0.76, 0.0, 0.01), "Spine2", True),
        ("Tail1", (-0.76, 0.0, 0.01), (-1.10, 0.0, 0.01), "Spine3", True),
        ("Tail2", (-1.10, 0.0, 0.01), (-1.45, 0.0, 0.03), "Tail1", True),
        ("TailTip", (-1.45, 0.0, 0.03), (-1.84, 0.0, 0.10), "Tail2", True),
    ]
    for name, h, t, par, conn in pts:
        add_bone(name, h, t, par, conn)

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def assign_skin_weights(mesh_obj, arm):
    for bn in ALL_BONES:
        mesh_obj.vertex_groups.new(name=bn)
    vgs = {bn: mesh_obj.vertex_groups[bn] for bn in ALL_BONES}

    spine_stations = [
        ("Head", 0.92, 0.52),
        ("Root", 0.30, 0.38),
        ("Spine1", -0.02, 0.34),
        ("Spine2", -0.34, 0.34),
        ("Spine3", -0.68, 0.34),
        ("Tail1", -1.00, 0.32),
        ("Tail2", -1.34, 0.34),
        ("TailTip", -1.70, 0.38),
    ]

    for v in mesh_obj.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        weights = {}

        if -0.10 < x < 0.78 and abs(y) > 0.245 and z < -0.10:
            p_blend = sstep(0.245, 0.34, abs(y))
            p_bone = "PecL" if y > 0 else "PecR"
            weights[p_bone] = p_blend
            if p_blend < 0.999:
                weights["Root"] = 1.0 - p_blend
        else:
            tot = 0.0
            for bn, sx, sw in spine_stations:
                d = (x - sx) / sw
                w = math.exp(-d * d * 1.45)
                if w > 0.01:
                    weights[bn] = w
                    tot += w
            if tot <= 1e-6:
                weights["TailTip" if x < -1.0 else "Head"] = 1.0
            else:
                for k in weights:
                    weights[k] /= tot

            if 0.88 < x < 1.32 and z < -0.068 and abs(y) < 0.18:
                jaw_w = bump(x, 1.08, 0.18) * sstep(-0.068, -0.118, z) * 0.45
                if jaw_w > 0.02:
                    for k in list(weights.keys()):
                        weights[k] *= (1.0 - jaw_w)
                    weights["Jaw"] = jaw_w

        top4 = sorted(weights.items(), key=lambda kv: kv[1], reverse=True)[:4]
        s = sum(w for _, w in top4) or 1.0
        for bn, w in top4:
            vgs[bn].add([v.index], w / s, "REPLACE")

    mesh_obj.parent = arm
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm


def create_animations(arm):
    arm.animation_data_create()
    rest = {b.name: b.matrix_local.to_3x3() for b in arm.data.bones}
    scene = bpy.context.scene
    scene.render.fps = 30

    def pose_swim(ph):
        pose = {}
        pose["Root"] = (0.0, 0.0, 0.038 * math.sin(TAU * ph + 0.5))
        pose["Head"] = (0.0, 0.0, -0.070 * math.sin(TAU * ph + 0.35))
        pose["Jaw"] = (0.0, 0.016 * (0.5 + 0.5 * math.sin(TAU * ph)), 0.0)
        pec_roll = 0.052 * math.sin(TAU * ph - 0.6)
        pose["PecL"] = (pec_roll, 0.028 * math.sin(TAU * ph), 0.032 * math.sin(TAU * ph + 0.4))
        pose["PecR"] = (-pec_roll, 0.028 * math.sin(TAU * ph), -0.032 * math.sin(TAU * ph + 0.4))
        amps = [0.062, 0.092, 0.130, 0.180, 0.238, 0.275]
        for i, bn in enumerate(SPINE_CHAIN):
            pose[bn] = (0.0, 0.0, amps[i] * math.sin(TAU * ph - i * 0.72))
        return pose

    def pose_glide(ph):
        pose = {}
        pose["Root"] = (0.0, 0.012 * math.sin(TAU * ph), 0.010 * math.sin(TAU * ph))
        pose["Head"] = (0.0, 0.0, -0.015 * math.sin(TAU * ph + 0.3))
        pose["Jaw"] = (0.0, 0.010 * (0.5 + 0.5 * math.sin(TAU * ph)), 0.0)
        pose["PecL"] = (-0.035 + 0.018 * math.sin(TAU * ph), 0.0, 0.012 * math.sin(TAU * ph))
        pose["PecR"] = (0.035 - 0.018 * math.sin(TAU * ph), 0.0, -0.012 * math.sin(TAU * ph))
        amps = [0.016, 0.024, 0.034, 0.048, 0.062, 0.072]
        for i, bn in enumerate(SPINE_CHAIN):
            pose[bn] = (0.0, 0.0, amps[i] * math.sin(TAU * ph - i * 0.65))
        return pose

    def pose_turn(ph):
        bend = 0.74 + 0.26 * math.sin(TAU * ph)
        beat = math.sin(TAU * ph * 2.0)
        pose = {}
        pose["Root"] = (0.14 * bend, 0.0, 0.08 * bend)
        pose["Head"] = (0.0, 0.0, 0.22 * bend)
        pose["PecL"] = (0.15 * bend, 0.05, 0.11 * bend)
        pose["PecR"] = (-0.11 * bend, -0.04, -0.09 * bend)
        c_curve = [0.16, 0.20, 0.22, 0.24, 0.26, 0.28]
        for i, bn in enumerate(SPINE_CHAIN):
            pose[bn] = (0.0, 0.0, c_curve[i] * bend + 0.055 * beat * ((i + 1) / len(SPINE_CHAIN)))
        return pose

    def pose_surface(ph):
        pose = {}
        pose["Root"] = (0.0, -0.082, 0.024 * math.sin(TAU * ph + 0.4))
        pose["Head"] = (0.0, -0.042, -0.045 * math.sin(TAU * ph + 0.3))
        pose["Jaw"] = (0.0, 0.014 * (0.5 + 0.5 * math.sin(TAU * ph)), 0.0)
        pose["PecL"] = (0.035 * math.sin(TAU * ph), -0.035, 0.018 * math.sin(TAU * ph))
        pose["PecR"] = (-0.035 * math.sin(TAU * ph), -0.035, -0.018 * math.sin(TAU * ph))
        amps = [0.048, 0.072, 0.105, 0.145, 0.190, 0.225]
        for i, bn in enumerate(SPINE_CHAIN):
            pitch = 0.024 if i < 2 else (0.014 if i < 4 else 0.0)
            pose[bn] = (0.0, pitch, amps[i] * math.sin(TAU * ph - i * 0.72))
        return pose

    anims = [
        ("Swim", 48, pose_swim),
        ("Glide", 60, pose_glide),
        ("Turn", 48, pose_turn),
        ("Surface", 48, pose_surface),
    ]

    for name, frames, fn in anims:
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm.animation_data.action = act
        for pb in arm.pose.bones:
            pb.rotation_mode = "QUATERNION"
        step = 2
        keys = list(range(0, frames + 1, step))
        if keys[-1] != frames:
            keys.append(frames)
        for f in keys:
            ph = (f / frames) % 1.0
            pose = fn(ph)
            for pb in arm.pose.bones:
                pb.rotation_quaternion = Quaternion()
                pb.location = Vector((0.0, 0.0, 0.0))
                pb.scale = Vector((1.0, 1.0, 1.0))
            for bn, rot in pose.items():
                if bn not in arm.pose.bones:
                    continue
                pb = arm.pose.bones[bn]
                R = rest[bn]
                qw = Euler(rot, "XYZ").to_quaternion()
                ql = (R.inverted() @ qw.to_matrix() @ R).to_quaternion()
                pb.rotation_quaternion = ql
            for pb in arm.pose.bones:
                pb.keyframe_insert("rotation_quaternion", frame=f)
        track = arm.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 0, act)
        strip.name = name
        arm.animation_data.action = None

    for pb in arm.pose.bones:
        pb.rotation_quaternion = Quaternion()
        pb.location = Vector((0.0, 0.0, 0.0))
        pb.scale = Vector((1.0, 1.0, 1.0))
    scene.frame_start, scene.frame_end = 0, 60


# =============================================================================
# GLB KHR_mesh_quantization compaction
# =============================================================================
def compact_glb(path):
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
        elif sem.startswith("TEXCOORD"):
            q = np.clip(np.round(arr * 65535.0), 0, 65535).astype(np.uint16)
            a.update(componentType=5123, normalized=True)
            a.pop("min", None)
            a.pop("max", None)
            a["bufferView"] = add_view(q.tobytes(), target=34962)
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
# Preview & 2D Fallback Renderer
# =============================================================================
def setup_preview_scene(transparent=False):
    scene = bpy.context.scene
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        try:
            scene.render.engine = eng
            break
        except Exception:
            pass
    if scene.render.engine == "CYCLES":
        scene.cycles.samples = 24
    else:
        try:
            scene.eevee.taa_render_samples = 32
        except Exception:
            pass

    scene.render.film_transparent = transparent
    try:
        scene.view_settings.view_transform = "Standard"
    except Exception:
        pass

    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.31, 0.38, 0.27, 1.0)
        bg.inputs["Strength"].default_value = 0.78

    def add_light(name, energy, color, rot_deg):
        ld = bpy.data.lights.new(name, "SUN")
        ld.energy = energy
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)
        return lo

    # Sculptural 3-point lighting that reveals fin hydrofoil thickness, gill recesses, and countershading depth
    lights = [
        add_light("Key", 2.65, (1.0, 0.96, 0.88), (38, 16, -28)),
        add_light("Fill", 0.95, (0.82, 0.88, 0.80), (124, -18, 128)),
        add_light("Rim", 0.95, (0.96, 0.95, 0.86), (52, 0, 162)),
    ]

    cam_d = bpy.data.cameras.new("PreviewCam")
    cam = bpy.data.objects.new("PreviewCam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam, lights


def aim_camera(cam, loc, target, ortho_scale=None, lens=55.0):
    cam.location = Vector(loc)
    direction = Vector(target) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    if ortho_scale is not None:
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = ortho_scale
    else:
        cam.data.type = "PERSP"
        cam.data.lens = lens


def render_previews(arm, tag, render_fallback=True):
    prev_nla = arm.animation_data.use_nla
    arm.animation_data.use_nla = False
    for pb in arm.pose.bones:
        pb.rotation_quaternion = Quaternion()
        pb.location = Vector((0.0, 0.0, 0.0))
        pb.scale = Vector((1.0, 1.0, 1.0))
    bpy.context.view_layer.update()

    scene = bpy.context.scene
    cam, lights = setup_preview_scene(transparent=False)

    os.makedirs(PREVIEW_DIR, exist_ok=True)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"

    # 1. Side profile facing LEFT (matching stelly-concept.png!)
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 640
    aim_camera(cam, (-0.18, 5.2, 0.08), (-0.18, 0.0, 0.08), ortho_scale=3.80)
    scene.render.filepath = os.path.join(PREVIEW_DIR, f"stelly_{tag}_side.png")
    bpy.ops.render.render(write_still=True)

    # 2. 3/4 view (front-side perspective showing hydrofoil fin thickness, fillets & countershading)
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 640
    aim_camera(cam, (2.55, -3.45, 0.85), (-0.06, 0.0, 0.02), lens=50.0)
    scene.render.filepath = os.path.join(PREVIEW_DIR, f"stelly_{tag}_34.png")
    bpy.ops.render.render(write_still=True)

    # 3. Top-down view (straight rest pose, nose facing left like concept!)
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 512
    aim_camera(cam, (-0.18, 0.0, 5.5), (-0.18, 0.0, 0.0), ortho_scale=3.80)
    cam.rotation_euler = (0.0, 0.0, math.pi)
    scene.render.filepath = os.path.join(PREVIEW_DIR, f"stelly_{tag}_top.png")
    bpy.ops.render.render(write_still=True)

    # 4. Close-up of head, snout, nostril, eye, mouth, gills & pectoral root fillet!
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 640
    aim_camera(cam, (1.68, -1.62, 0.14), (0.96, -0.04, -0.04), lens=54.0)
    scene.render.filepath = os.path.join(PREVIEW_DIR, f"stelly_{tag}_head.png")
    bpy.ops.render.render(write_still=True)

    # 5. 2D Fallback Sprite (facing RIGHT = +X, transparent background, clean ortho side view!)
    if render_fallback:
        scene.render.film_transparent = True
        scene.render.resolution_x = 512
        scene.render.resolution_y = 256
        aim_camera(cam, (-0.18, -5.2, 0.08), (-0.18, 0.0, 0.08), ortho_scale=3.65)
        scene.render.image_settings.file_format = "WEBP"
        scene.render.image_settings.color_mode = "RGBA"
        scene.render.image_settings.quality = 88
        os.makedirs(FALLBACK_DIR, exist_ok=True)
        scene.render.filepath = os.path.join(FALLBACK_DIR, "stelly.webp")
        bpy.ops.render.render(write_still=True)

    bpy.data.objects.remove(cam, do_unlink=True)
    for lo in lights:
        bpy.data.objects.remove(lo, do_unlink=True)
    scene.world = None
    arm.animation_data.use_nla = prev_nla


def add_upper_body_sheen_nodes(mat_skin, bsdf_skin):
    """
    Drive matte-satin roughness & very gentle sheen ONLY on the upper body in Blender renders:
    - Belly & lower flanks: very matte (Roughness ~0.92, Specular ~0.04)
    - Upper back: subtle wet satin sheen (Roughness ~0.72, Specular ~0.16)
    Returns created links so we can cleanly unlink before glTF export (keeping scalar roughnessFactor=0.86 in GLB).
    """
    nt = mat_skin.node_tree
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep.inputs["Vector"])

    # Map Normal.Z in [0.15..0.85] -> Roughness [0.92..0.72]
    mr_rough = nt.nodes.new("ShaderNodeMapRange")
    mr_rough.clamp = True
    mr_rough.inputs["From Min"].default_value = 0.15
    mr_rough.inputs["From Max"].default_value = 0.85
    mr_rough.inputs["To Min"].default_value = 0.92
    mr_rough.inputs["To Max"].default_value = 0.72
    nt.links.new(sep.outputs["Z"], mr_rough.inputs["Value"])
    link_r = nt.links.new(mr_rough.outputs["Result"], bsdf_skin.inputs["Roughness"])

    link_s = None
    if "Specular IOR Level" in bsdf_skin.inputs:
        mr_spec = nt.nodes.new("ShaderNodeMapRange")
        mr_spec.clamp = True
        mr_spec.inputs["From Min"].default_value = 0.10
        mr_spec.inputs["From Max"].default_value = 0.85
        mr_spec.inputs["To Min"].default_value = 0.04
        mr_spec.inputs["To Max"].default_value = 0.16
        nt.links.new(sep.outputs["Z"], mr_spec.inputs["Value"])
        link_s = nt.links.new(mr_spec.outputs["Result"], bsdf_skin.inputs["Specular IOR Level"])

    return (mr_rough.outputs["Result"], link_r, link_s)


# =============================================================================
# Main Build
# =============================================================================
def build_stelly(preview_tag=None, skip_fallback=False):
    clear_scene()

    body = build_body_mesh()
    fins = build_all_fins()
    eyes = build_eyes()

    mat_skin = bpy.data.materials.new("Stelly_Skin")
    bsdf_skin = mat_skin.node_tree.nodes.get("Principled BSDF")
    bsdf_skin.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf_skin.inputs["Roughness"].default_value = 0.86  # Matte-satin skin (no plastic glare!)
    bsdf_skin.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf_skin.inputs:
        bsdf_skin.inputs["Specular IOR Level"].default_value = 0.10

    mat_eye = bpy.data.materials.new("Stelly_Eye")
    bsdf_eye = mat_eye.node_tree.nodes.get("Principled BSDF")
    bsdf_eye.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    bsdf_eye.inputs["Roughness"].default_value = 0.06
    bsdf_eye.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf_eye.inputs:
        bsdf_eye.inputs["Specular IOR Level"].default_value = 0.55

    for ob in [body] + fins:
        ob.data.materials.append(mat_skin)
    for ob in eyes:
        ob.data.materials.append(mat_eye)

    bpy.ops.object.select_all(action="DESELECT")
    for ob in [body] + fins + eyes:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    shark = bpy.context.active_object
    shark.name = "Stelly"
    shark.data.name = "Stelly"

    tris = sum(len(p.vertices) - 2 for p in shark.data.polygons)
    xs = [v.co.x for v in shark.data.vertices]
    zs = [v.co.z for v in shark.data.vertices]
    print(f"Stelly mesh: {len(shark.data.vertices)} verts, {len(shark.data.polygons)} polys, {tris} tris")
    print(f"Stelly bounds: X=[{min(xs):.3f}, {max(xs):.3f}] (center {(min(xs)+max(xs))/2:.3f}), Z=[{min(zs):.3f}, {max(zs):.3f}] (center {(min(zs)+max(zs))/2:.3f})")

    print("Painting 1024x1024 albedo texture in 3D space...")
    rgba_1024 = paint_albedo_texture(shark, size=1024)
    rgba_512 = downsample_box2x(rgba_1024)

    os.makedirs(GLB_DIR, exist_ok=True)
    os.makedirs(BLEND_DIR, exist_ok=True)
    tex_desk = os.path.join(GLB_DIR, "stelly-albedo.webp")
    tex_mob = os.path.join(GLB_DIR, "stelly-albedo-mobile.webp")
    save_image_from_rgba(rgba_1024, tex_desk, fmt="WEBP", quality=88)
    save_image_from_rgba(rgba_512, tex_mob, fmt="WEBP", quality=86)
    print(f"Saved textures: {tex_desk} ({os.path.getsize(tex_desk)} B), {tex_mob} ({os.path.getsize(tex_mob)} B)")

    img_tex = bpy.data.images.new("Stelly_Albedo", width=1024, height=1024, alpha=False)
    img_tex.colorspace_settings.name = "sRGB"
    img_tex.pixels.foreach_set(rgba_1024.ravel())
    img_tex.update()
    img_tex.pack()

    for mat, bsdf in ((mat_skin, bsdf_skin), (mat_eye, bsdf_eye)):
        nt = mat.node_tree
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = img_tex
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])

    arm = build_armature()
    assign_skin_weights(shark, arm)
    create_animations(arm)

    # Export GLB FIRST while Roughness is a clean scalar (0.86 matte-satin) so glTF writes exact roughnessFactor!
    glb_path = os.path.join(GLB_DIR, "stelly.glb")
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    shark.select_set(True)
    bpy.context.view_layer.objects.active = arm
    kw = dict(
        filepath=glb_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_skins=True,
        export_materials="EXPORT",
        export_image_format="NONE",
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_force_sampling=True,
        export_frame_step=2,
        export_optimize_animation_size=True,
    )
    try:
        bpy.ops.export_scene.gltf(**kw)
    except TypeError:
        for k in ("export_optimize_animation_size", "export_frame_step", "export_image_format"):
            kw.pop(k, None)
        bpy.ops.export_scene.gltf(**kw)

    before = os.path.getsize(glb_path)
    compact_glb(glb_path)
    after = os.path.getsize(glb_path)
    print(f"Exported GLB: {glb_path} ({before} B -> {after} B quantized)")

    # Now wire upper-body satin sheen node for the Blender source file, previews, and 2D fallback sprite!
    add_upper_body_sheen_nodes(mat_skin, bsdf_skin)

    blend_path = os.path.join(BLEND_DIR, "stelly.blend")
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"Saved source blend: {blend_path} ({os.path.getsize(blend_path)} B)")

    if preview_tag is not None or not skip_fallback:
        render_previews(arm, preview_tag or "final", render_fallback=not skip_fallback)


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    tag = None
    skip_fb = False
    i = 0
    while i < len(argv):
        if argv[i] == "--preview-tag" and i + 1 < len(argv):
            tag = argv[i + 1]
            i += 2
        elif argv[i] == "--skip-fallback":
            skip_fb = True
            i += 1
        else:
            i += 1
    build_stelly(preview_tag=tag, skip_fallback=skip_fb)
