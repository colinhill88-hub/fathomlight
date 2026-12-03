"""
Build the high-fidelity 3D Floe Ray (Europa mount) in Blender 5.3.
Outputs:
  - docs/art/floeray_hd.blend
  - src/art/europa/floeray_hd.glb  (bow = +X in glTF, up = +Y, wings = +/-Z)

Core body + all 5 modular upgrades tagged with Mod_*:
  Mod_Saddle   (woven frost-frond saddle, pommel, grip handles, cargo pouch)
  Mod_Bladder  (bioluminescent air bladder behind saddle)
  Mod_Crest    (ice-breaker crystal/brass brow crest)
  Mod_Gland    (luminous forehead glow gland)
  Mod_Plating  (thermal heat-shield dorsal plates)
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

ROOT = r"c:\Users\Colin\Documents\GitHub\fathomlight"
OUT_BLEND = os.path.join(ROOT, "docs", "art", "floeray_hd.blend")
OUT_GLB = os.path.join(ROOT, "src", "art", "europa", "floeray_hd.glb")

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---- Materials ----
def make_mat(name, base, metal=0.05, rough=0.58, emit=(0.0, 0.0, 0.0), alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base, alpha)
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Roughness"].default_value = rough
    if any(e > 0 for e in emit):
        bsdf.inputs["Emission Color"].default_value = (*emit, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.0
    if alpha < 0.99:
        bsdf.inputs["Alpha"].default_value = alpha
        m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else 'HASHED'
    return m

M_DORSAL = make_mat("Ray_Dorsal", (0.58, 0.72, 0.84), metal=0.04, rough=0.52)
M_BELLY = make_mat("Ray_Belly", (0.86, 0.93, 0.97), metal=0.02, rough=0.48)
M_SPINE = make_mat("Ray_Spine", (0.34, 0.48, 0.62), metal=0.06, rough=0.56)
M_EYE = make_mat("Ray_Eye", (0.04, 0.06, 0.09), metal=0.2, rough=0.08)
M_EYE_HI = make_mat("Ray_EyeHi", (0.95, 0.99, 1.0), metal=0.0, rough=0.05, emit=(0.9, 0.98, 1.0))
M_GLOW = make_mat("Ray_Glow", (0.55, 0.96, 1.0), metal=0.0, rough=0.2, emit=(0.55, 0.95, 1.0))
M_SADDLE = make_mat("Mod_Saddle_Mat", (0.54, 0.70, 0.64), metal=0.02, rough=0.72)
M_LEATHER = make_mat("Mod_Leather_Mat", (0.42, 0.30, 0.22), metal=0.04, rough=0.65)
M_BRASS = make_mat("Mod_Brass_Mat", (0.78, 0.62, 0.30), metal=0.82, rough=0.34)
M_BLADDER = make_mat("Mod_Bladder_Glass", (0.64, 0.95, 0.92), metal=0.0, rough=0.18, emit=(0.25, 0.68, 0.65), alpha=0.78)
M_CREST = make_mat("Mod_Crest_Ice", (0.72, 0.90, 0.98), metal=0.15, rough=0.22, emit=(0.18, 0.38, 0.52))
M_GLAND = make_mat("Mod_Gland_Glow", (0.82, 1.0, 0.96), metal=0.0, rough=0.12, emit=(0.75, 1.0, 0.95))
M_PLATE = make_mat("Mod_Plate_Mat", (0.68, 0.42, 0.24), metal=0.62, rough=0.38)

def bake_ao_vc(obj, base_tint=(1.0, 1.0, 1.0), dorsal_grad=False):
    me = obj.data
    if not me.color_attributes:
        me.color_attributes.new(name="Color", type='BYTE_COLOR', domain='CORNER')
    ca = me.color_attributes[0]
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            v = me.vertices[vi]
            n = v.normal
            # Soft painterly top-lit gradient + subtle AO darkening underneath
            top = max(0.0, min(1.0, 0.5 + 0.5 * n.z))
            if dorsal_grad:
                # Blender Z is up before glTF export
                r = 0.68 + 0.32 * (1.0 - top) * 0.9
                g = 0.78 + 0.22 * (1.0 - top) * 0.85
                b = 0.92 + 0.08 * (1.0 - top)
                # Darker icy mottling along dorsal spine
                if v.co.z > 0.04 and abs(v.co.y) < 0.45:
                    mottle = 0.82 + 0.14 * math.sin(v.co.x * 6.5) * math.cos(v.co.y * 8.0)
                    r *= mottle
                    g *= mottle * 1.03
                    b *= mottle * 1.06
            else:
                shade = 0.72 + 0.28 * top
                r, g, b = base_tint[0] * shade, base_tint[1] * shade, base_tint[2] * shade
            ca.data[li].color = (max(0.0, min(1.0, r)), max(0.0, min(1.0, g)), max(0.0, min(1.0, b)), 1.0)

def finish_mesh(name, bm, mat, dorsal_grad=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    bake_ao_vc(obj, dorsal_grad=dorsal_grad)
    return obj

def add_loft(bm, rings):
    """Loft a list of vertex rings (each list of Vector) into closed surface."""
    n_rings = len(rings)
    n_seg = len(rings[0])
    v_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    for r in range(n_rings - 1):
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            bm.faces.new((v_rings[r][s], v_rings[r][sn], v_rings[r + 1][sn], v_rings[r + 1][s]))
    # Cap ends
    c0 = sum(rings[0], Vector((0, 0, 0))) / n_seg
    v0 = bm.verts.new(c0)
    for s in range(n_seg):
        sn = (s + 1) % n_seg
        bm.faces.new((v0, v_rings[0][sn], v_rings[0][s]))
    c1 = sum(rings[-1], Vector((0, 0, 0))) / n_seg
    v1 = bm.verts.new(c1)
    for s in range(n_seg):
        sn = (s + 1) % n_seg
        bm.faces.new((v1, v_rings[-1][s], v_rings[-1][sn]))

# ---- 1. Core Floe Ray Body & Sweeping Manta Wings ----
# Blender coordinates: +X = forward (bow), +Y = left wing, +Z = up.
# (glTF exporter converts Blender +Z -> glTF +Y, +X -> +X, +Y -> -Z.)
bm_body = bmesh.new()
SEGS = 24
# Longitudinal profile from tail base (-1.05) to snout (+1.02)
xs = [-1.05, -0.82, -0.58, -0.32, -0.05, 0.22, 0.48, 0.72, 0.90, 1.02]
rings = []
for x in xs:
    # Normalize u from 0 (tail base) to 1 (snout)
    u = (x + 1.05) / 2.07
    # Width (half-span of the manta wings): peaks around x = 0.08
    wing = math.sin(max(0.0, min(1.0, u)) * math.pi) ** 0.75
    half_w = 0.14 + 1.18 * (wing ** 1.15) * (1.0 + 0.18 * math.sin(u * math.pi * 1.4))
    if x < -0.55:
        half_w *= max(0.18, (x + 1.12) / 0.58)
    # Thickness (dorsal height & ventral depth)
    core_h = 0.22 * math.sin(max(0.0, min(1.0, u)) * math.pi) ** 0.65 + 0.03
    ring = []
    for s in range(SEGS):
        a = (s / SEGS) * math.pi * 2.0
        # cos(a) = +/-1 at wingtips, sin(a) = +1 dorsal, -1 ventral
        ca = math.cos(a)
        sa = math.sin(a)
        y = ca * half_w
        # Taper thickness smoothly out toward the graceful thin wingtips
        tip_taper = max(0.14, 1.0 - 0.86 * (abs(ca) ** 1.45))
        # Swept-back graceful manta wingtip curve + slight upward wing dihedral
        sweep_x = -0.38 * (abs(ca) ** 1.7) * wing
        wing_lift = 0.14 * (abs(ca) ** 1.8) * wing
        z = sa * core_h * tip_taper + (0.04 * core_h if sa > 0 else 0.0) + wing_lift
        ring.append(Vector((x + sweep_x, y, z)))
    rings.append(ring)
add_loft(bm_body, rings)
finish_mesh("FloeRay_Body", bm_body, M_DORSAL, dorsal_grad=True)

# ---- 2. Graceful Sinuous Whip Tail (-X) ----
bm_tail = bmesh.new()
tail_rings = []
for i in range(14):
    t = i / 13.0
    tx = -0.96 - t * 1.48
    ty = math.sin(t * math.pi * 1.5) * 0.07 * t
    tz = -0.02 + math.sin(t * math.pi * 1.35) * 0.09
    r = 0.095 * ((1.0 - t) ** 1.25) + 0.012
    ring = []
    for s in range(10):
        a = (s / 10.0) * math.pi * 2.0
        ring.append(Vector((tx, ty + math.cos(a) * r, tz + math.sin(a) * r * 0.85)))
    tail_rings.append(ring)
add_loft(bm_tail, tail_rings)
finish_mesh("FloeRay_Tail", bm_tail, M_SPINE)

# ---- 3. Twin Curved Cephalic Horn Fins at the Bow ----
for side_idx, sy in enumerate((-1.0, 1.0)):
    bm_h = bmesh.new()
    h_rings = []
    for i in range(9):
        t = i / 8.0
        hx = 0.86 + t * 0.42 - (t ** 2.2) * 0.08
        hy = sy * (0.20 + t * 0.14 - (t ** 2) * 0.06)
        hz = -0.02 + (t ** 1.8) * 0.18
        r = 0.058 * (1.0 - t * 0.72)
        ring = []
        for s in range(8):
            a = (s / 8.0) * math.pi * 2.0
            ring.append(Vector((hx + math.cos(a) * r * 0.5, hy + math.cos(a) * r, hz + math.sin(a) * r * 0.7)))
        h_rings.append(ring)
    add_loft(bm_h, h_rings)
    finish_mesh(f"FloeRay_Horn_{side_idx}", bm_h, M_DORSAL, dorsal_grad=True)

# ---- 4. Glossy Eyes + Catchlights ----
for side_idx, sy in enumerate((-1.0, 1.0)):
    bm_e = bmesh.new()
    bmesh.ops.create_uvsphere(bm_e, u_segments=12, v_segments=8, radius=0.055,
                              matrix=Matrix.Translation((0.80, sy * 0.23, 0.055)))
    finish_mesh(f"FloeRay_Eye_{side_idx}", bm_e, M_EYE)
    bm_hi = bmesh.new()
    bmesh.ops.create_uvsphere(bm_hi, u_segments=8, v_segments=6, radius=0.018,
                              matrix=Matrix.Translation((0.835, sy * 0.265, 0.078)))
    finish_mesh(f"FloeRay_EyeHi_{side_idx}", bm_hi, M_EYE_HI)

# ---- 5. Bioluminescent Teal Wing-Edge Spots ----
bm_glow = bmesh.new()
for sy in (-1.0, 1.0):
    for k in range(5):
        u = 0.25 + k * 0.14
        gx = 0.45 - k * 0.24
        gy = sy * (0.48 + math.sin(u * math.pi) * 0.48)
        gz = 0.09 + 0.06 * (abs(gy) ** 1.4)
        bmesh.ops.create_uvsphere(bm_glow, u_segments=8, v_segments=6, radius=0.028,
                                  matrix=Matrix.Translation((gx, gy, gz)))
finish_mesh("FloeRay_GlowSpots", bm_glow, M_GLOW)

# ---- 6. Mod_Saddle (Woven Frost-Frond Saddle + Pommel + Grip Handles + Side Pouches) ----
bm_sad = bmesh.new()
bmesh.ops.create_uvsphere(
    bm_sad, u_segments=16, v_segments=10, radius=1.0,
    matrix=Matrix.Translation((-0.02, 0.0, 0.21)) @ Matrix.Diagonal((0.36, 0.30, 0.10, 1.0))
)
finish_mesh("Mod_Saddle_Seat", bm_sad, M_SADDLE)

# Brass pommel & twin front grip handles for Kestrel's hands
bm_pom = bmesh.new()
bmesh.ops.create_cone(
    bm_pom, cap_ends=True, cap_tris=False, segments=12,
    radius1=0.07, radius2=0.045, depth=0.16,
    matrix=Matrix.Translation((0.24, 0.0, 0.29)) @ Matrix.Rotation(math.radians(-18), 4, 'Y')
)
for sy in (-1.0, 1.0):
    bmesh.ops.create_cone(
        bm_pom, cap_ends=True, cap_tris=False, segments=10,
        radius1=0.022, radius2=0.022, depth=0.18,
        matrix=Matrix.Translation((0.24, sy * 0.12, 0.33)) @ Matrix.Rotation(math.radians(90), 4, 'X')
    )
finish_mesh("Mod_Saddle_Pommel", bm_pom, M_BRASS)

# Twin woven cargo pouches on saddle flanks
bm_pouch = bmesh.new()
for sy in (-1.0, 1.0):
    bmesh.ops.create_uvsphere(
        bm_pouch, u_segments=12, v_segments=8, radius=1.0,
        matrix=Matrix.Translation((-0.14, sy * 0.28, 0.20)) @ Matrix.Diagonal((0.15, 0.08, 0.10, 1.0))
    )
finish_mesh("Mod_Saddle_Pouch", bm_pouch, M_LEATHER)

# ---- 7. Mod_Bladder (Translucent Glowing Air Bladder behind Saddle) ----
bm_bl = bmesh.new()
bmesh.ops.create_uvsphere(
    bm_bl, u_segments=16, v_segments=12, radius=1.0,
    matrix=Matrix.Translation((-0.34, 0.0, 0.27)) @ Matrix.Diagonal((0.18, 0.15, 0.14, 1.0))
)
finish_mesh("Mod_Bladder_Sac", bm_bl, M_BLADDER)
bm_bl_ring = bmesh.new()
bmesh.ops.create_cone(
    bm_bl_ring, cap_ends=True, cap_tris=False, segments=14,
    radius1=0.11, radius2=0.11, depth=0.04,
    matrix=Matrix.Translation((-0.24, 0.0, 0.24)) @ Matrix.Rotation(math.radians(75), 4, 'Y')
)
finish_mesh("Mod_Bladder_Ring", bm_bl_ring, M_BRASS)

# ---- 8. Mod_Crest (Faceted Ice-Breaker Crystal Ram on Brow) ----
bm_cr = bmesh.new()
bmesh.ops.create_cone(
    bm_cr, cap_ends=True, cap_tris=False, segments=6,
    radius1=0.15, radius2=0.015, depth=0.46,
    matrix=Matrix.Translation((1.06, 0.0, 0.08)) @ Matrix.Rotation(math.radians(82), 4, 'Y')
)
for sy in (-1.0, 1.0):
    bmesh.ops.create_cone(
        bm_cr, cap_ends=True, cap_tris=False, segments=5,
        radius1=0.08, radius2=0.01, depth=0.30,
        matrix=Matrix.Translation((0.96, sy * 0.12, 0.06)) @ Matrix.Rotation(math.radians(80), 4, 'Y') @ Matrix.Rotation(math.radians(sy * 16), 4, 'Z')
    )
finish_mesh("Mod_Crest_Ice", bm_cr, M_CREST)

# ---- 9. Mod_Gland (Luminous Forehead Lantern Gland) ----
bm_gl = bmesh.new()
bmesh.ops.create_uvsphere(
    bm_gl, u_segments=14, v_segments=10, radius=0.095,
    matrix=Matrix.Translation((0.88, 0.0, 0.18))
)
finish_mesh("Mod_Gland_Bulb", bm_gl, M_GLAND)
bm_gl_base = bmesh.new()
bmesh.ops.create_cone(
    bm_gl_base, cap_ends=True, cap_tris=False, segments=12,
    radius1=0.075, radius2=0.055, depth=0.07,
    matrix=Matrix.Translation((0.85, 0.0, 0.13))
)
finish_mesh("Mod_Gland_Collar", bm_gl_base, M_BRASS)

# ---- 10. Mod_Plating (Overlapping Thermal Heat-Shield Dorsal Plates) ----
bm_pl = bmesh.new()
for k in range(4):
    px = 0.44 - k * 0.24
    pw = 0.26 - k * 0.025
    bmesh.ops.create_uvsphere(
        bm_pl, u_segments=12, v_segments=8, radius=1.0,
        matrix=Matrix.Translation((px, 0.0, 0.17 - k * 0.012)) @ Matrix.Diagonal((0.12, pw, 0.05, 1.0))
    )
for sy in (-1.0, 1.0):
    for k in range(3):
        px = 0.34 - k * 0.24
        py = sy * (0.36 + k * 0.18)
        pz = 0.13 + k * 0.03
        bmesh.ops.create_uvsphere(
            bm_pl, u_segments=10, v_segments=6, radius=1.0,
            matrix=Matrix.Translation((px, py, pz)) @ Matrix.Diagonal((0.13, 0.11, 0.035, 1.0))
        )
finish_mesh("Mod_Plating_Shell", bm_pl, M_PLATE)

# Save .blend and export .glb
os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format='GLB',
    export_yup=True,
    export_apply=True,
    export_vertex_color='ACTIVE',
)
print("Exported Floe Ray HD:", OUT_GLB, "size:", os.path.getsize(OUT_GLB), "bytes")
