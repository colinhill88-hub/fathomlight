"""
Large-forms body sculpt pass for Kestrel (Tripo silhouette reference).

- Keeps the locked Head (helmet + face + expression) and brass collar from
  `docs/art/kestrel3d.blend`.
- Rebuilds the entire pressure suit (torso, shoulders, arms, pelvis, hips,
  thighs, knees, calves) as ONE continuous, seamless voxel-remeshed & smoothed
  mesh so shoulder-to-elbow and hip-to-knee transitions read as one suit.
- Builds anatomical foot-shaped boots with curved toe boxes, shaped heels,
  carved arch waists, and soles that follow the exact footprint of the foot.
- Builds unified sculpted gauntlet gloves with natural relaxed hands.
- Omits harness, belt, pouches, and knee pads so the base body forms can be
  reviewed in neutral gray clay (Front, Side, 3/4) before fitting gear.

Outputs:
  - docs/art/kestrel3d_body_pass.blend
  - rev_front.png, rev_side.png, rev_3q.png (matched neutral gray clay renders)
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SRC_BLEND = os.path.join(ROOT, "docs", "art", "kestrel3d.blend")
OUT_BLEND = os.path.join(ROOT, "docs", "art", "kestrel3d_body_pass.blend")
OUT_DIR = r"C:\Users\Colin\.gemini\antigravity\brain\a43da560-ac78-4ba0-8ef2-a0778954dfbb"


def add_ellipsoid(name, loc, scale, rot=(0, 0, 0), segs=22, rings=14):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return obj


def add_tapered_limb(name, p1, p2, r1x, r1y, r2x, r2y, segs=20):
    """Smooth elliptical frustum with rounded end caps connecting p1 -> p2."""
    v1, v2 = Vector(p1), Vector(p2)
    diff = v2 - v1
    length = diff.length
    mid = (v1 + v2) * 0.5
    rot_e = Vector((0, 0, 1)).rotation_difference(diff.normalized()).to_euler()

    bpy.ops.mesh.primitive_cone_add(vertices=segs, radius1=1.0, radius2=1.0, depth=length, location=mid, rotation=rot_e)
    obj = bpy.context.active_object
    obj.name = name
    for v in obj.data.vertices:
        t = (v.co.z / max(1e-5, length)) + 0.5  # 0 at bottom (p1) -> 1 at top (p2)
        rx = r1x + (r2x - r1x) * t
        ry = r1y + (r2y - r1y) * t
        v.co.x *= rx
        v.co.y *= ry
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    c1 = add_ellipsoid(f"{name}_c1", p1, (r1x, r1y, (r1x + r1y) * 0.48), rot=rot_e, segs=18, rings=10)
    c2 = add_ellipsoid(f"{name}_c2", p2, (r2x, r2y, (r2x + r2y) * 0.48), rot=rot_e, segs=18, rings=10)
    return [obj, c1, c2]


def join_and_remesh(name: str, objs, voxel_size=0.0075, smooth_iters=10, smooth_factor=0.55):
    """Fuse multiple anatomical volumes into ONE continuous, seamless, watertight sculpted mesh."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name

    rem = obj.modifiers.new("Remesh", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = voxel_size
    rem.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier="Remesh")

    sm = obj.modifiers.new("Smooth", "SMOOTH")
    sm.factor = smooth_factor
    sm.iterations = smooth_iters
    bpy.ops.object.modifier_apply(modifier="Smooth")

    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def build_foot_footprint_pts(s: float, scale_xy=1.0):
    """
    Organic left/right foot outline in local (x, y) where -Y is toe, +Y is heel,
    s = -1 for left foot, +1 for right foot (medial arch pinches slightly inward!).
    """
    # 16-point smooth anatomical boot footprint (x relative to ankle center, y from heel +0.068 to toe -0.175)
    raw = [
        (0.000, -0.176),   # toe apex (rounded)
        (0.036, -0.168),   # outer toe curve
        (0.062, -0.142),   # outer ball of foot
        (0.072, -0.100),   # widest outer forefoot
        (0.068, -0.052),   # outer midfoot
        (0.060, -0.008),   # outer arch
        (0.058,  0.036),   # outer heel
        (0.044,  0.064),   # back-outer heel
        (0.000,  0.074),   # heel back apex
        (-0.042, 0.064),   # back-inner heel
        (-0.054, 0.034),   # inner heel
        (-0.046, -0.012),  # pinched medial arch waist!
        (-0.056, -0.056),  # inner midfoot
        (-0.066, -0.102),  # inner ball of foot
        (-0.056, -0.144),  # inner toe curve
        (-0.032, -0.168),  # big-toe curve
    ]
    # Mirror X for left vs right foot so medial arch is always on the inside!
    pts = [(s * x * scale_xy, y * scale_xy) for (x, y) in raw]
    if s < 0:
        pts.reverse()
    return pts


def build_curved_footprint_slab(name: str, cx: float, z0: float, z1: float, s: float, scale_xy=1.0, arch_cut=False):
    """Extrude a curved foot-shaped sole / welt following the exact organic footprint."""
    pts = build_foot_footprint_pts(s, scale_xy)
    bm = bmesh.new()
    bot_v, top_v = [], []
    for (x, y) in pts:
        zb = z0
        # Carve a subtle realistic arch notch under the midfoot on the bottom of the outsole!
        if arch_cut and (-0.048 < y < 0.012):
            arch_t = 1.0 - abs((y + 0.018) / 0.030)
            zb += max(0.0, arch_t) * 0.011
        bot_v.append(bm.verts.new((cx + x, y, zb)))
        top_v.append(bm.verts.new((cx + x, y, z1)))
    n = len(pts)
    for i in range(n):
        inext = (i + 1) % n
        bm.faces.new((bot_v[i], bot_v[inext], top_v[inext], top_v[i]))
    bm.faces.new(tuple(reversed(bot_v)))
    bm.faces.new(tuple(top_v))

    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.0045
    bev.segments = 2
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier="Bevel")
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def build_saddle_corselet(name: str):
    """Locked brass corselet breastplate matching existing Kestrel collar."""
    bm = bmesh.new()
    segs = 32
    profiles = [
        (1.035, 0.245, 0.188, -0.048),
        (1.075, 0.232, 0.180, -0.032),
        (1.130, 0.185, 0.165, -0.010),
        (1.175, 0.162, 0.158,  0.000),
    ]
    rings = []
    for z0, rx, ry, dip in profiles:
        row = []
        for si in range(segs):
            ang = (si / segs) * math.tau
            x = math.cos(ang) * rx
            y = math.sin(ang) * ry
            z = z0 + dip * (math.sin(ang) ** 2)
            row.append(bm.verts.new((x, y, z)))
        rings.append(row)
    for ri in range(len(rings) - 1):
        for si in range(segs):
            sn = (si + 1) % segs
            bm.faces.new((rings[ri][si], rings[ri][sn], rings[ri + 1][sn], rings[ri + 1][si]))
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    sol = obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.016
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier="Solidify")
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def build_smooth_torso_hull():
    """Continuous smooth athletic salvage-diver torso hull (zero horizontal Michelin-man creases!)."""
    # (z, cy_offset, rx, ry) from crotch/pelvis up to collar base
    rings = [
        (0.56,  0.008, 0.095, 0.092),
        (0.60,  0.012, 0.168, 0.132),
        (0.65,  0.016, 0.194, 0.146),  # smooth athletic hip/glute curve
        (0.71,  0.010, 0.192, 0.142),
        (0.77,  0.000, 0.180, 0.134),  # gentle belted waist taper
        (0.84, -0.004, 0.192, 0.144),
        (0.92, -0.006, 0.212, 0.154),  # calm tailored chest
        (1.00, -0.002, 0.226, 0.158),  # broad upper chest under collar
        (1.06,  0.002, 0.216, 0.152),
        (1.12,  0.002, 0.172, 0.144),
    ]
    bm = bmesh.new()
    segs = 28
    r_verts = []
    for z, cy, rx, ry in rings:
        row = []
        for si in range(segs):
            ang = (si / segs) * math.tau
            x = math.cos(ang) * rx
            y = cy + math.sin(ang) * ry
            row.append(bm.verts.new((x, y, z)))
        r_verts.append(row)
    for ri in range(len(r_verts) - 1):
        for si in range(segs):
            sn = (si + 1) % segs
            bm.faces.new((r_verts[ri][si], r_verts[ri][sn], r_verts[ri + 1][sn], r_verts[ri + 1][si]))
    vc0 = bm.verts.new((0, rings[0][1], rings[0][0]))
    vc1 = bm.verts.new((0, rings[-1][1], rings[-1][0]))
    for si in range(segs):
        sn = (si + 1) % segs
        bm.faces.new((r_verts[0][sn], r_verts[0][si], vc0))
        bm.faces.new((r_verts[-1][si], r_verts[-1][sn], vc1))
    mesh = bpy.data.meshes.new("TorsoHull")
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("TorsoHull", mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def build_body_pass():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Append the LOCKED Head (helmet + face + expression) directly from kestrel3d.blend!
    with bpy.data.libraries.load(SRC_BLEND, link=False) as (data_from, data_to):
        data_to.objects = [n for n in data_from.objects if n == "Head"]
    for obj in data_to.objects:
        if obj is not None:
            bpy.context.collection.objects.link(obj)

    # 2. Keep the locked brass corselet collar + neck flange sitting cleanly under the helmet
    collar_parts = [build_saddle_corselet("Corselet")]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.160, minor_radius=0.022, major_segments=28, minor_segments=10, location=(0, 0, 1.182))
    collar_parts.append(bpy.context.active_object)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.172, minor_radius=0.012, major_segments=26, minor_segments=8, location=(0, 0, 1.158))
    collar_parts.append(bpy.context.active_object)
    for p in collar_parts:
        for poly in p.data.polygons:
            poly.use_smooth = True

    # =========================================================================
    # 3. ONE CONTINUOUS PRESSURE SUIT (Torso + Shoulders + Arms + Pelvis + Legs)
    #    Sculpted to match Tripo's compact, athletic salvage-diver silhouette!
    # =========================================================================
    suit_vols = [build_smooth_torso_hull()]

    # --- Continuous Shoulders -> Upper Arms -> Soft Elbow Bend -> Tapered Forearms ---
    for s in (-1.0, 1.0):
        # Smooth sloping shoulder bridge from collar into rounded deltoid cap
        suit_vols.append(add_ellipsoid(f"Trap_{s}",    (s * 0.192, 0.002, 1.045), (0.092, 0.098, 0.076), rot=(0, s * 0.30, 0)))
        suit_vols.append(add_ellipsoid(f"Deltoid_{s}", (s * 0.242, 0.003, 1.010), (0.084, 0.086, 0.092), rot=(0, s * 0.22, 0)))

        # Relaxed A-pose with subtle natural elbow bend forward (-Y) so Side view reads as human!
        p_sh = (s * 0.248,  0.003, 1.000)
        p_el = (s * 0.340,  0.015, 0.830)   # elbow sits slightly back (+Y)
        p_wr = (s * 0.412, -0.028, 0.690)   # forearm angles gently forward (-Y)!
        suit_vols.extend(add_tapered_limb(f"UpperArm_{s}", p_sh, p_el, 0.080, 0.078, 0.066, 0.064))
        suit_vols.extend(add_tapered_limb(f"ForeArm_{s}",  p_el, p_wr, 0.065, 0.063, 0.054, 0.052))
        # Subtle broad fabric fold gathering at the elbow crook
        suit_vols.append(add_ellipsoid(f"ElbowFold_{s}", (s * 0.335, 0.007, 0.842), (0.070, 0.068, 0.024), rot=(0.15, s * 0.38, 0)))

    # --- Continuous Hips -> Full Upper Thighs -> Tapered Knees -> Shaped Calves -> Bloused Ankles ---
    for s in (-1.0, 1.0):
        p_hip  = (s * 0.106,  0.008, 0.640)
        p_knee = (s * 0.126, -0.006, 0.405)
        p_calf = (s * 0.130,  0.010, 0.305)  # natural rear calf curve (+Y)!
        p_ank  = (s * 0.130,  0.002, 0.210)
        suit_vols.extend(add_tapered_limb(f"Thigh_{s}", p_hip,  p_knee, 0.098, 0.104, 0.080, 0.082))
        suit_vols.extend(add_tapered_limb(f"ShinA_{s}", p_knee, p_calf, 0.078, 0.080, 0.084, 0.088))
        suit_vols.extend(add_tapered_limb(f"ShinB_{s}", p_calf, p_ank,  0.084, 0.088, 0.064, 0.066))
        # Broad natural trouser blouse gathering just above the boot cuff
        suit_vols.append(add_ellipsoid(f"AnkleBlouse_{s}", (s * 0.130, 0.004, 0.242), (0.090, 0.092, 0.034)))

    # Fuse into ONE seamless continuous watertight pressure suit!
    join_and_remesh("PressureSuit", suit_vols, voxel_size=0.0075, smooth_iters=12, smooth_factor=0.55)

    # =========================================================================
    # 4. SCULPTED GAUNTLET GLOVES & NATURAL RELAXED HANDS
    # =========================================================================
    for side_name, s in [("L", -1.0), ("R", 1.0)]:
        g_vols = []
        p_cuff = (s * 0.386, -0.010, 0.742)
        p_wr   = (s * 0.422, -0.032, 0.668)
        p_palm = (s * 0.448, -0.044, 0.605)
        g_vols.extend(add_tapered_limb(f"Gauntlet_{side_name}", p_cuff, p_wr, 0.074, 0.072, 0.052, 0.048))
        g_vols.append(add_ellipsoid(f"Palm_{side_name}", p_palm, (0.026, 0.044, 0.052), rot=(0.14, s * 0.28, 0)))
        # Sculpted relaxed thumb & curved fingers fused seamlessly into the glove!
        g_vols.extend(add_tapered_limb(f"Thumb_{side_name}", (s * 0.436, -0.074, 0.618), (s * 0.408, -0.100, 0.562), 0.017, 0.017, 0.012, 0.012))
        for fi, (fy, fz_len) in enumerate([(-0.072, 0.060), (-0.054, 0.068), (-0.036, 0.062), (-0.020, 0.050)]):
            p0 = (s * (0.452 + fi * 0.002), fy, 0.566)
            p1 = (s * (0.458 + fi * 0.002), fy - 0.012, 0.566 - fz_len)
            g_vols.extend(add_tapered_limb(f"Fing_{side_name}_{fi}", p0, p1, 0.013, 0.013, 0.009, 0.009))
        join_and_remesh(f"Glove{side_name}", g_vols, voxel_size=0.0055, smooth_iters=6, smooth_factor=0.50)

    # =========================================================================
    # 5. ANATOMICAL FOOT-SHAPED BOOTS (Shaped Heels, Domed Toe Boxes, Curved Soles!)
    # =========================================================================
    for side_name, s in [("L", -1.0), ("R", 1.0)]:
        cx = s * 0.132
        # Continuous sculpted leather boot upper (ankle shaft -> curved instep -> domed toe box -> rounded heel!)
        b_vols = []
        b_vols.extend(add_tapered_limb(f"BootShaft_{side_name}", (cx, 0.002, 0.222), (cx, 0.000, 0.105), 0.074, 0.076, 0.068, 0.074))
        b_vols.append(add_ellipsoid(f"BootHeel_{side_name}",   (cx,  0.026, 0.072), (0.058, 0.052, 0.052)))
        b_vols.append(add_ellipsoid(f"BootInstep_{side_name}", (cx, -0.044, 0.088), (0.062, 0.068, 0.048), rot=(0.35, 0, 0)))
        b_vols.append(add_ellipsoid(f"BootToeBox_{side_name}", (cx, -0.108, 0.064), (0.066, 0.068, 0.044), rot=(0.12, 0, 0)))
        boot_upper = join_and_remesh(f"BootUpper{side_name}", b_vols, voxel_size=0.0055, smooth_iters=7, smooth_factor=0.52)

        # Curved foot-following leather welt + thick beveled outsole with carved arch & shaped heel!
        welt = build_curved_footprint_slab(f"BootWelt{side_name}", cx, 0.030, 0.042, s, scale_xy=1.02, arch_cut=False)
        sole = build_curved_footprint_slab(f"BootSole{side_name}", cx, 0.002, 0.032, s, scale_xy=1.00, arch_cut=True)

        # Crisp ankle cuff rim at the top of the boot upper
        bpy.ops.mesh.primitive_torus_add(major_radius=0.075, minor_radius=0.009, major_segments=24, minor_segments=8, location=(cx, 0.002, 0.220))
        cuff_rim = bpy.context.active_object
        cuff_rim.name = f"BootRim{side_name}"
        for p in cuff_rim.data.polygons:
            p.use_smooth = True

        bpy.ops.object.select_all(action="DESELECT")
        for o in (boot_upper, welt, sole, cuff_rim):
            o.select_set(True)
        bpy.context.view_layer.objects.active = boot_upper
        bpy.ops.object.join()
        boot_upper.name = f"Boot{side_name}"

    # Save clean body-pass .blend for inspection & next pass
    os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

    # =========================================================================
    # 6. RENDER MATCHED FRONT, SIDE, & 3/4 NEUTRAL GRAY CLAY VIEWS (WIREFRAME OFF)
    #    EXACT same camera positions, lighting, & clay material as current baseline!
    # =========================================================================
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = 28
    s.render.resolution_x = 640
    s.render.resolution_y = 640

    w = bpy.data.worlds.new("W")
    s.world = w
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.15, 0.16, 1)

    bpy.ops.object.light_add(type="SUN", location=(2.2, -3.0, 3.8), rotation=(0.82, 0.22, 0.52))
    bpy.context.active_object.data.energy = 3.0
    bpy.ops.object.light_add(type="AREA", location=(-2.4, -2.2, 1.6), rotation=(1.15, 0, -0.75))
    bpy.context.active_object.data.energy = 75
    bpy.ops.object.light_add(type="AREA", location=(1.8, 2.2, 1.8), rotation=(-1.1, 0, 2.5))
    bpy.context.active_object.data.energy = 50

    clay = bpy.data.materials.new("NeutralClay")
    bsdf = clay.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.48, 0.49, 0.50, 1)
    bsdf.inputs["Roughness"].default_value = 0.60
    bsdf.inputs["Metallic"].default_value = 0.0
    s.view_layers[0].material_override = clay

    bpy.ops.object.camera_add(location=(0.0, -2.75, 0.88), rotation=(math.radians(88), 0, 0))
    cam = bpy.context.active_object
    s.camera = cam

    views = [
        ("rev_front.png", (0.0, -2.75, 0.88), (88, 0, 0)),
        ("rev_side.png",  (2.75, 0.0, 0.88),  (88, 0, 90)),
        ("rev_3q.png",    (1.28, -2.42, 0.88), (88, 0, 28)),
    ]
    for fn, loc, rot in views:
        cam.location = loc
        cam.rotation_euler = tuple(math.radians(a) for a in rot)
        s.render.filepath = os.path.join(OUT_DIR, fn)
        bpy.ops.render.render(write_still=True)

    print("SUCCESS: Body pass saved & rendered!")


if __name__ == "__main__":
    build_body_pass()
