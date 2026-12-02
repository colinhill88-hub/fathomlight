"""
Build a high-detail, articulated, storybook-styled 3D Kestrel diver in Blender:
  - Expressive boy face inside an open riveted vintage brass diving helmet
    (layered chestnut bangs, eyelids, warm amber-brown eyes, hinged porthole latch,
    3-bar ear grilles, ribbed brass forehead lamp)
  - Tailored seafoam-teal canvas suit with center seam placket, rolled sleeve cuffs,
    puffed knee folds, diagonal thigh harness straps, brass D-rings, flap pouches,
    coiled breathing hose + chest regulator, sculpted 5-finger terracotta gloves,
    and brass-buckled boots / ankle-pivoted swim flippers
  - High-detail unlockable KitLook gear attachments parented to their exact limbs.

Exports:
  - docs/art/kestrel3d.blend
  - src/art/kestrel/kestrel3d.glb

Run from the repository root:
  blender --background --python scripts/build_kestrel_blender.py
"""

import math
import os
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BLEND_OUT = os.path.join(ROOT, "docs", "art", "kestrel3d.blend")
GLB_OUT = os.path.join(ROOT, "src", "art", "kestrel", "kestrel3d.glb")


def srgb_to_linear(hex_str: str):
    h = hex_str.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (r ** 2.2, g ** 2.2, b ** 2.2, 1.0)


def make_mat(name: str, hex_col: str, roughness=0.72, metallic=0.0, emissive_hex=None, emissive_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = srgb_to_linear(hex_col)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emissive_hex and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = srgb_to_linear(emissive_hex)
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = emissive_strength
    return mat


def set_smooth(obj):
    if obj.type == "MESH":
        for poly in obj.data.polygons:
            poly.use_smooth = True


def assign_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def add_sphere(name, loc, scale, mat, segs=18, rings=12, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(obj)
    assign_mat(obj, mat)
    return obj


def add_cylinder(name, loc, radius, depth, mat, verts=16, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(obj)
    assign_mat(obj, mat)
    return obj


def add_cone(name, loc, r1, r2, depth, mat, verts=16, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(obj)
    assign_mat(obj, mat)
    return obj


def add_torus(name, loc, major_r, minor_r, mat, maj_seg=22, min_seg=9, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_r,
        minor_radius=minor_r,
        major_segments=maj_seg,
        minor_segments=min_seg,
        location=loc,
        rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(obj)
    assign_mat(obj, mat)
    return obj


def add_capsule(name, p1, p2, r1, r2, mat, segs=16):
    v1 = Vector(p1)
    v2 = Vector(p2)
    diff = v2 - v1
    length = diff.length
    mid = (v1 + v2) * 0.5
    rot_q = Vector((0, 0, 1)).rotation_difference(diff.normalized())
    rot_e = rot_q.to_euler()
    return [
        add_cone(f"{name}_shaft", mid, r1, r2, length, mat, verts=segs, rot=rot_e),
        add_sphere(f"{name}_cap1", v1, (r1, r1, r1), mat, segs=segs, rings=8),
        add_sphere(f"{name}_cap2", v2, (r2, r2, r2), mat, segs=segs, rings=8),
    ]


def add_rounded_box(name, loc, size, mat, rot=(0, 0, 0), bevel_width=0.010):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bev = obj.modifiers.new(name="Bevel", type="BEVEL")
    bev.width = bevel_width
    bev.segments = 2
    bpy.ops.object.modifier_apply(modifier="Bevel")
    set_smooth(obj)
    assign_mat(obj, mat)
    return obj


def join_with_pivot(name: str, objs, pivot, parent=None):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    bpy.context.scene.cursor.location = Vector(pivot)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR", center="MEDIAN")
    if parent is not None:
        joined.parent = parent
        joined.matrix_parent_inverse = parent.matrix_world.inverted()
    return joined


def build_kestrel():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # Rich storybook Fathomlight material palette
    m_suit = make_mat("SuitCanvas", "#629C90", roughness=0.84)
    m_suit_fold = make_mat("SuitFold", "#4E8278", roughness=0.88)
    m_suit_seam = make_mat("SuitSeam", "#3B655D", roughness=0.90)
    m_brass = make_mat("AntiqueBrass", "#B6924C", roughness=0.42, metallic=0.35)
    m_brass_hi = make_mat("PolishedBrass", "#DAB86C", roughness=0.28, metallic=0.48)
    m_brass_dark = make_mat("PatinaBrass", "#6E552C", roughness=0.58, metallic=0.25)
    m_interior = make_mat("HelmetInterior", "#241D18", roughness=0.92)
    m_skin = make_mat("KestrelSkin", "#F5C2A0", roughness=0.72)
    m_blush = make_mat("KestrelBlush", "#E88D7A", roughness=0.76)
    m_hair = make_mat("KestrelHair", "#6A381F", roughness=0.80)
    m_hair_hi = make_mat("KestrelHairHi", "#844B2B", roughness=0.76)
    m_eye_w = make_mat("EyeWhite", "#FBF9F4", roughness=0.24)
    m_eye_iris = make_mat("EyeIris", "#865024", roughness=0.20)
    m_eye_dark = make_mat("EyePupil", "#1C1410", roughness=0.18)
    m_mouth = make_mat("MouthLine", "#8A4736", roughness=0.70)
    m_glass_glint = make_mat("GlassGlint", "#FFFDF6", roughness=0.1, emissive_hex="#FFF8E2", emissive_strength=0.48)
    m_lamp = make_mat("LampBulb", "#FFF0B8", roughness=0.15, emissive_hex="#FFE28A", emissive_strength=0.82)
    m_leather = make_mat("StitchedLeather", "#864F30", roughness=0.78)
    m_leather_dk = make_mat("DarkLeather", "#5C351E", roughness=0.82)
    m_glove = make_mat("TerracottaGlove", "#CA6E42", roughness=0.62)
    m_glove_cuff = make_mat("GloveCuff", "#AE5932", roughness=0.68)
    m_hose = make_mat("RubberHose", "#2E383A", roughness=0.75)
    m_tank = make_mat("YellowTank", "#DBB23C", roughness=0.45, metallic=0.20)
    m_tank_pony = make_mat("PonyTank", "#9FAAB0", roughness=0.42, metallic=0.30)
    m_boot = make_mat("BootLeather", "#6D5136", roughness=0.76)
    m_fin = make_mat("FlipperRubber", "#304D55", roughness=0.65)
    m_steel = make_mat("DiveSteel", "#4B5964", roughness=0.44, metallic=0.40)
    m_white_stock = make_mat("HarpoonStock", "#D9DFE3", roughness=0.55)
    m_flare = make_mat("FlareRed", "#C84232", roughness=0.55)
    m_lime = make_mat("LimeSight", "#B8F03E", roughness=0.2, emissive_hex="#A8EA32", emissive_strength=0.68)
    m_visor_glass = make_mat("EchoVisorGlass", "#2F5C3F", roughness=0.2, emissive_hex="#68B872", emissive_strength=0.28)
    m_jar_glass = make_mat("JarGlass", "#A9DCE2", roughness=0.18, emissive_hex="#68B8C2", emissive_strength=0.22)
    m_choir = make_mat("ChoirCrystal", "#72EEFF", roughness=0.15, emissive_hex="#6AE8FF", emissive_strength=0.88)
    m_bronze_armor = make_mat("BronzeArmor", "#9B7542", roughness=0.38, metallic=0.44)
    m_gunmetal = make_mat("AbyssGunmetal", "#3B4249", roughness=0.36, metallic=0.52)

    # =========================================================================
    # 1. TORSO — Tailored Canvas Suit, Riveted Brass Corselet, Harness & Hose
    # =========================================================================
    torso_pivot = (0.0, 0.0, 0.86)
    torso_parts = []
    torso_parts.append(add_sphere("Chest", (0, 0, 0.96), (0.248, 0.172, 0.228), m_suit, segs=22, rings=14))
    torso_parts.append(add_sphere("Waist", (0, 0, 0.78), (0.208, 0.150, 0.142), m_suit, segs=20, rings=12))
    torso_parts.append(add_sphere("Pelvis", (0, 0, 0.65), (0.212, 0.154, 0.128), m_suit, segs=20, rings=12))
    # Tailored center front canvas zipper placket, chest pocket & waist seam fold
    torso_parts.append(add_rounded_box("FrontPlacket", (0, -0.168, 0.89), (0.036, 0.018, 0.30), m_suit_fold, bevel_width=0.005))
    torso_parts.append(add_rounded_box("CenterSeam", (0, -0.174, 0.89), (0.008, 0.012, 0.29), m_suit_seam, bevel_width=0.002))
    # Stitched chest pocket with buttoned flap on left chest
    torso_parts.append(add_rounded_box("ChestPocket", (-0.072, -0.174, 0.875), (0.054, 0.016, 0.064), m_suit_fold, bevel_width=0.005))
    torso_parts.append(add_rounded_box("ChestPocketFlap", (-0.072, -0.178, 0.902), (0.058, 0.018, 0.020), m_suit_seam, bevel_width=0.004))
    torso_parts.append(add_sphere("ChestPocketBtn", (-0.072, -0.187, 0.895), (0.007, 0.006, 0.007), m_brass_hi, segs=8, rings=6))
    # Brass carabiner clip hanging from right belt loop
    torso_parts.append(add_torus("BeltClip", (0.178, -0.125, 0.695), 0.018, 0.005, m_brass_hi, maj_seg=12, min_seg=6, rot=(0.2, 0.4, 0)))
    # Round brass regulator port on chest + coiled rubber breathing hose over left shoulder
    torso_parts.append(add_cylinder("RegPort", (0.075, -0.175, 1.005), 0.028, 0.024, m_brass_hi, verts=14, rot=(math.pi / 2, 0, 0)))
    torso_parts.append(add_cylinder("RegCenter", (0.075, -0.188, 1.005), 0.014, 0.012, m_brass_dark, verts=12, rot=(math.pi / 2, 0, 0)))
    hose_pts = [
        (0.075, -0.178, 1.015), (0.145, -0.165, 1.075), (0.195, -0.095, 1.135),
        (0.205, 0.02, 1.155), (0.175, 0.14, 1.145), (0.115, 0.205, 1.12),
    ]
    for i in range(len(hose_pts) - 1):
        torso_parts.extend(add_capsule(f"HoseSeg_{i}", hose_pts[i], hose_pts[i + 1], 0.017, 0.017, m_hose, segs=10))
        mid = tuple((hose_pts[i][k] + hose_pts[i + 1][k]) * 0.5 for k in range(3))
        torso_parts.append(add_sphere(f"HoseRib_{i}", mid, (0.021, 0.021, 0.021), m_suit_seam, segs=8, rings=6))

    # Antique brass diving corselet collar + lip trim + 10 bolts + oval chest nameplate
    torso_parts.append(add_cone("Corselet", (0, 0, 1.115), 0.252, 0.172, 0.125, m_brass, verts=24, scale=(1.02, 0.85, 1.0)))
    torso_parts.append(add_torus("CorseletRim", (0, 0, 1.055), 0.242, 0.015, m_brass_dark, maj_seg=24, min_seg=8, scale=(1.02, 0.85, 1.0)))
    torso_parts.append(add_torus("NeckRing", (0, 0, 1.18), 0.164, 0.026, m_brass_hi, maj_seg=24, min_seg=10))
    for i in range(10):
        ang = (i / 10.0) * math.tau + math.pi / 10.0
        torso_parts.append(add_sphere(f"Rivet_{i}", (math.cos(ang) * 0.232, math.sin(ang) * 0.190, 1.075), (0.015, 0.015, 0.015), m_brass_hi, segs=8, rings=6))
    torso_parts.append(add_sphere("Nameplate", (0, -0.194, 1.095), (0.050, 0.014, 0.022), m_brass_dark, segs=12, rings=8))
    for sx in (-0.068, 0.068):
        torso_parts.append(add_cylinder(f"CollarStud_{sx}", (sx, -0.178, 1.125), 0.016, 0.022, m_brass_hi, verts=10, rot=(math.pi / 2 - 0.3, 0, 0)))

    # Stitched leather harness (vertical straps, chest cross-strap + brass D-rings, diagonal thigh straps!)
    for sx in (-0.112, 0.112):
        torso_parts.append(add_rounded_box(f"StrapFront_{sx}", (sx, -0.160, 0.90), (0.042, 0.020, 0.30), m_leather, bevel_width=0.006))
        torso_parts.append(add_rounded_box(f"StrapBack_{sx}", (sx, 0.152, 0.90), (0.042, 0.020, 0.30), m_leather, bevel_width=0.006))
        # Brass D-ring buckles on chest cross-strap
        torso_parts.append(add_torus(f"ChestDRing_{sx}", (sx, -0.176, 0.955), 0.022, 0.006, m_brass_hi, maj_seg=12, min_seg=6, rot=(math.pi / 2, 0, 0)))
        # Diagonal leg-harness straps wrapping from waist belt around upper thighs (like the original JPEG!)
        torso_parts.extend(add_capsule(f"ThighHarness_{sx}", (sx, -0.155, 0.72), (sx * 0.35, -0.145, 0.57), 0.015, 0.015, m_leather, segs=10))
        torso_parts.extend(add_capsule(f"ThighHarnessOut_{sx}", (sx * 1.45, -0.09, 0.72), (sx * 1.35, -0.12, 0.59), 0.014, 0.014, m_leather_dk, segs=10))
    torso_parts.append(add_rounded_box("ChestCrossStrap", (0, -0.172, 0.955), (0.255, 0.020, 0.036), m_leather, bevel_width=0.006))

    # Utility belt + detailed frame buckle + 4 lidded leather pouches with brass snaps
    torso_parts.append(add_torus("Belt", (0, 0, 0.74), 0.20, 0.030, m_leather, maj_seg=24, min_seg=10, scale=(1.08, 0.80, 1.15)))
    torso_parts.append(add_rounded_box("BuckleFrame", (0, -0.180, 0.74), (0.074, 0.024, 0.066), m_brass_hi, bevel_width=0.008))
    torso_parts.append(add_rounded_box("BuckleCenter", (0, -0.186, 0.74), (0.044, 0.020, 0.038), m_leather_dk, bevel_width=0.004))
    torso_parts.append(add_cylinder("BucklePin", (0, -0.194, 0.74), 0.006, 0.044, m_brass_hi, verts=8, rot=(0, math.pi / 2, 0)))
    for px, py, rotz in [(-0.142, -0.150, 0.35), (0.142, -0.150, -0.35), (-0.218, -0.04, 1.25), (0.218, -0.04, -1.25)]:
        torso_parts.append(add_rounded_box(f"Pouch_{px}", (px, py, 0.722), (0.064, 0.046, 0.078), m_leather, rot=(0, 0, rotz), bevel_width=0.010))
        torso_parts.append(add_rounded_box(f"PouchFlap_{px}", (px, py, 0.752), (0.068, 0.052, 0.026), m_leather_dk, rot=(0, 0, rotz), bevel_width=0.007))
        torso_parts.append(add_sphere(f"PouchSnap_{px}", (px * 1.07, py * 1.14, 0.736), (0.009, 0.009, 0.009), m_brass_hi, segs=8, rings=6))

    torso_obj = join_with_pivot("Torso", torso_parts, torso_pivot)

    # =========================================================================
    # 2. HEAD — Detailed Vintage Brass Diving Helmet + Kestrel's Boy Face!
    # =========================================================================
    head_pivot = (0.0, 0.0, 1.18)
    head_parts = []
    head_parts.append(add_sphere("HelmetBack", (0, 0.068, 1.39), (0.242, 0.212, 0.244), m_brass, segs=24, rings=16))
    head_parts.append(add_cylinder("HelmetNeck", (0, 0.015, 1.215), 0.160, 0.088, m_brass_dark, verts=20))
    head_parts.append(add_sphere("HelmetInner", (0, -0.025, 1.39), (0.186, 0.145, 0.186), m_interior, segs=18, rings=12))

    # Front circular riveted brass porthole bezel + hinge pin + left latch + 8 rivets
    head_parts.append(add_torus("FrontBezel", (0, -0.152, 1.39), 0.162, 0.030, m_brass_hi, maj_seg=26, min_seg=10, rot=(math.pi / 2, 0, 0)))
    head_parts.append(add_torus("FrontInnerLip", (0, -0.166, 1.39), 0.140, 0.012, m_brass_dark, maj_seg=24, min_seg=8, rot=(math.pi / 2, 0, 0)))
    for i in range(8):
        ang = (i / 8.0) * math.tau + math.pi / 8.0
        head_parts.append(add_sphere(f"BezelRivet_{i}", (math.cos(ang) * 0.166, -0.182, 1.39 + math.sin(ang) * 0.166), (0.012, 0.012, 0.012), m_brass_dark, segs=8, rings=6))
    head_parts.append(add_rounded_box("PortholeHinge", (0.182, -0.155, 1.39), (0.032, 0.034, 0.064), m_brass_dark, bevel_width=0.006))
    head_parts.append(add_cylinder("HingePin", (0.186, -0.162, 1.39), 0.009, 0.082, m_brass_hi, verts=8))
    head_parts.append(add_rounded_box("PortholeLatch", (-0.178, -0.158, 1.39), (0.026, 0.028, 0.044), m_brass_hi, bevel_width=0.005))

    # --- KESTREL'S SCULPTED BOY FACE (matching the storybook reference!) ---
    head_parts.append(add_sphere("FaceHead", (0, -0.075, 1.385), (0.134, 0.124, 0.140), m_skin, segs=22, rings=14))
    head_parts.append(add_sphere("Chin", (0, -0.145, 1.310), (0.064, 0.052, 0.042), m_skin, segs=12, rings=8))
    for sx in (-1, 1):
        head_parts.append(add_sphere(f"Ear_{sx}", (sx * 0.128, -0.068, 1.378), (0.024, 0.020, 0.034), m_skin, segs=10, rings=8))
    head_parts.append(add_sphere("Nose", (0, -0.199, 1.374), (0.020, 0.020, 0.017), m_skin, segs=10, rings=8))
    for sx in (-1, 1):
        head_parts.append(add_sphere(f"Cheek_{sx}", (sx * 0.068, -0.174, 1.352), (0.032, 0.015, 0.022), m_blush, segs=10, rings=8))
        ex = sx * 0.052
        head_parts.append(add_sphere(f"EyeWhite_{sx}", (ex, -0.184, 1.404), (0.028, 0.016, 0.030), m_eye_w, segs=12, rings=8))
        head_parts.append(add_sphere(f"EyeIris_{sx}", (ex, -0.194, 1.404), (0.021, 0.013, 0.023), m_eye_iris, segs=12, rings=8))
        head_parts.append(add_sphere(f"EyePupil_{sx}", (ex, -0.201, 1.404), (0.012, 0.010, 0.014), m_eye_dark, segs=10, rings=8))
        head_parts.append(add_sphere(f"EyeGlint_{sx}", (ex - 0.007, -0.209, 1.413), (0.006, 0.005, 0.006), m_glass_glint, segs=8, rings=6))
        # Subtle upper lash line + warm arched eyebrow
        head_parts.append(add_rounded_box(f"Lash_{sx}", (ex, -0.194, 1.428), (0.044, 0.010, 0.008), m_eye_dark, rot=(0, sx * 0.08, 0), bevel_width=0.002))
        head_parts.append(add_rounded_box(f"Brow_{sx}", (ex, -0.188, 1.446), (0.046, 0.013, 0.012), m_hair, rot=(0, sx * 0.15, 0), bevel_width=0.004))
    head_parts.append(add_sphere("SmileMid", (0, -0.192, 1.326), (0.030, 0.009, 0.007), m_mouth, segs=10, rings=6))
    for sx in (-1, 1):
        head_parts.append(add_sphere(f"SmileCorner_{sx}", (sx * 0.027, -0.188, 1.332), (0.014, 0.009, 0.006), m_mouth, segs=8, rings=6))

    # Layered chestnut brown hair crown + swooping storybook bangs
    head_parts.append(add_sphere("HairCrown", (0, -0.056, 1.448), (0.142, 0.126, 0.102), m_hair, segs=18, rings=12))
    bang_tufts = [
        (-0.088, -0.156, 1.468, (0.040, 0.028, 0.034), (0.2, 0.42, 0.25), m_hair),
        (-0.048, -0.176, 1.476, (0.044, 0.032, 0.034), (0.25, 0.22, 0.14), m_hair_hi),
        (-0.004, -0.186, 1.474, (0.046, 0.032, 0.032), (0.28, -0.08, -0.05), m_hair),
        (0.044, -0.178, 1.476, (0.044, 0.032, 0.034), (0.24, -0.26, -0.16), m_hair_hi),
        (0.088, -0.154, 1.464, (0.040, 0.028, 0.034), (0.16, -0.44, -0.26), m_hair),
        (-0.114, -0.118, 1.426, (0.030, 0.032, 0.048), (0.0, 0.15, 0.0), m_hair),
        (0.114, -0.118, 1.426, (0.030, 0.032, 0.048), (0.0, -0.15, 0.0), m_hair),
    ]
    for i, (bx, by, bz, bsc, brot, bmat) in enumerate(bang_tufts):
        head_parts.append(add_sphere(f"HairTuft_{i}", (bx, by, bz), bsc, bmat, segs=10, rings=8, rot=brot))
    head_parts.append(add_sphere("GlassShine", (-0.092, -0.178, 1.488), (0.030, 0.008, 0.011), m_glass_glint, segs=8, rings=6, rot=(0, 0.55, 0.15)))

    # Side ear-viewports with 3-bar brass grilles, crown rib, exhaust valve, & ribbed top forehead lamp
    head_parts.append(add_torus("HelmetCrownRib", (0, 0.055, 1.405), 0.236, 0.014, m_brass_hi, maj_seg=22, min_seg=6, rot=(0, math.pi / 2, 0), scale=(1.0, 0.92, 1.04)))
    head_parts.append(add_cylinder("ExhaustValve", (0.195, -0.075, 1.275), 0.024, 0.034, m_brass_hi, verts=12, rot=(0, math.pi / 2, -0.35)))
    head_parts.append(add_torus("ExhaustRim", (0.212, -0.082, 1.275), 0.020, 0.006, m_brass_dark, maj_seg=12, min_seg=6, rot=(0, math.pi / 2, -0.35)))
    for sx in (-1, 1):
        head_parts.append(add_torus(f"SideBezel_{sx}", (sx * 0.238, 0.03, 1.39), 0.066, 0.019, m_brass_hi, maj_seg=18, min_seg=8, rot=(0, math.pi / 2, 0)))
        head_parts.append(add_cylinder(f"SideBarV_{sx}", (sx * 0.252, 0.03, 1.39), 0.008, 0.125, m_brass_dark, verts=8))
        head_parts.append(add_cylinder(f"SideBarH_{sx}", (sx * 0.252, 0.03, 1.39), 0.008, 0.125, m_brass_dark, verts=8, rot=(math.pi / 2, 0, 0)))
        head_parts.append(add_sphere(f"SideBoss_{sx}", (sx * 0.256, 0.03, 1.39), (0.016, 0.016, 0.016), m_brass_hi, segs=8, rings=6))
    head_parts.append(add_cylinder("TopLampBase", (0, -0.045, 1.63), 0.048, 0.074, m_brass_hi, verts=16, rot=(0.28, 0, 0)))
    head_parts.append(add_torus("TopLampHood", (0, -0.062, 1.634), 0.044, 0.010, m_brass_dark, maj_seg=16, min_seg=6, rot=(math.pi / 2 + 0.28, 0, 0)))
    head_parts.append(add_torus("TopLampRim", (0, -0.076, 1.637), 0.038, 0.009, m_brass_hi, maj_seg=16, min_seg=6, rot=(math.pi / 2 + 0.28, 0, 0)))
    head_parts.append(add_sphere("TopLampBulb", (0, -0.084, 1.638), (0.032, 0.022, 0.032), m_lamp, segs=12, rings=8))

    head_obj = join_with_pivot("Head", head_parts, head_pivot)

    # =========================================================================
    # 3. ARMS — Articulated Shoulder (ArmL/R) -> Elbow (ForeL/R) + 5-Finger Gloves
    # =========================================================================
    fore_objs = {}
    for side_name, s in [("L", -1.0), ("R", 1.0)]:
        sh = (s * 0.252, 0.0, 1.05)
        el = (s * 0.325, -0.015, 0.85)
        mid_fore = (s * 0.352, -0.032, 0.755)
        wr = (s * 0.376, -0.048, 0.67)
        ha = (s * 0.402, -0.064, 0.58)

        upper_parts = add_capsule(f"Arm{side_name}_Upper", sh, el, 0.086, 0.070, m_suit, segs=16)
        # Round expedition brass-trimmed shoulder patch on left arm
        if side_name == "L":
            upper_parts.append(add_cylinder("ShoulderPatch", (-0.335, -0.008, 0.96), 0.036, 0.012, m_brass_dark, verts=14, rot=(0, math.pi / 2 - 0.32, 0)))
            upper_parts.append(add_cylinder("ShoulderPatchIn", (-0.340, -0.008, 0.96), 0.026, 0.010, m_brass_hi, verts=14, rot=(0, math.pi / 2 - 0.32, 0)))
        upper_obj = join_with_pivot(f"Arm{side_name}", upper_parts, sh)

        fore_parts = []
        fore_parts.append(add_torus(f"Fore{side_name}_ElbowFold", el, 0.068, 0.011, m_suit_fold, maj_seg=16, min_seg=6, rot=(-0.12, -s * 0.26, 0)))
        fore_parts.extend(add_capsule(f"Fore{side_name}_Fore", el, mid_fore, 0.068, 0.060, m_suit, segs=16))
        fore_parts.append(add_torus(f"Fore{side_name}_SleeveRoll", mid_fore, 0.066, 0.013, m_suit_fold, maj_seg=16, min_seg=6, rot=(-0.16, -s * 0.26, 0)))
        # Brass Dive Watch / Depth Gauge strapped to left wrist!
        if side_name == "L":
            fore_parts.append(add_torus("WatchStrap", (-0.365, -0.040, 0.71), 0.068, 0.010, m_leather_dk, maj_seg=14, min_seg=6, rot=(-0.16, 0.26, 0)))
            fore_parts.append(add_cylinder("WatchCase", (-0.422, -0.045, 0.71), 0.026, 0.016, m_brass_hi, verts=12, rot=(0, math.pi / 2 - 0.26, 0)))
            fore_parts.append(add_cylinder("WatchDial", (-0.430, -0.045, 0.71), 0.019, 0.008, m_jar_glass, verts=12, rot=(0, math.pi / 2 - 0.26, 0)))
        # Flared terracotta waterproof rubber gauntlet cuff & sculpted 5-finger hand
        fore_parts.extend(add_capsule(f"Fore{side_name}_Cuff", mid_fore, wr, 0.074, 0.060, m_glove, segs=16))
        fore_parts.append(add_torus(f"Fore{side_name}_CuffRim", mid_fore, 0.072, 0.012, m_glove_cuff, maj_seg=16, min_seg=6, rot=(-0.16, -s * 0.26, 0)))
        fore_parts.append(add_sphere(f"Fore{side_name}_Palm", ha, (0.050, 0.036, 0.054), m_glove, segs=14, rings=10, rot=(0, s * 0.18, 0)))
        fore_parts.extend(add_capsule(f"Fore{side_name}_Thumb", (s * 0.378, -0.078, 0.595), (s * 0.356, -0.094, 0.548), 0.018, 0.014, m_glove, segs=8))
        for fi, (fy, fz_len) in enumerate([(-0.084, 0.052), (-0.070, 0.058), (-0.056, 0.055), (-0.042, 0.045)]):
            fx0 = s * (0.405 + fi * 0.002)
            fore_parts.extend(add_capsule(
                f"Fore{side_name}_Fing{fi}",
                (fx0, fy, 0.556),
                (fx0 + s * 0.006, fy - 0.006, 0.556 - fz_len),
                0.013, 0.010, m_glove, segs=8,
            ))
        fore_objs[side_name] = join_with_pivot(f"Fore{side_name}", fore_parts, el, parent=upper_obj)

    # =========================================================================
    # 4. LEGS — Articulated Hip (LegL/R) -> Knee (ShinL/R) -> Ankle Flippers / Boots
    # =========================================================================
    shin_objs = {}
    for side_name, s in [("L", -1.0), ("R", 1.0)]:
        hip = (s * 0.122, 0.0, 0.64)
        knee = (s * 0.130, -0.008, 0.40)
        ankle = (s * 0.134, 0.005, 0.18)

        thigh_parts = add_capsule(f"Leg{side_name}_Thigh", hip, knee, 0.100, 0.080, m_suit, segs=16)
        thigh_parts.append(add_torus(f"Leg{side_name}_KneeFoldTop", (s * 0.130, -0.006, 0.455), 0.080, 0.012, m_suit_fold, maj_seg=16, min_seg=6))
        thigh_obj = join_with_pivot(f"Leg{side_name}", thigh_parts, hip)

        shin_parts = []
        shin_parts.extend(add_capsule(f"Shin{side_name}_Shin", knee, ankle, 0.078, 0.068, m_suit, segs=16))
        shin_parts.append(add_torus(f"Shin{side_name}_KneeFoldBot", (s * 0.132, -0.004, 0.345), 0.078, 0.011, m_suit_fold, maj_seg=16, min_seg=6))
        shin_parts.append(add_sphere(f"Shin{side_name}_KneePad", (s * 0.130, -0.082, 0.40), (0.064, 0.032, 0.074), m_leather, segs=14, rings=10))
        shin_parts.append(add_torus(f"Shin{side_name}_KneeRim", (s * 0.130, -0.078, 0.40), 0.060, 0.009, m_leather_dk, maj_seg=14, min_seg=6, rot=(math.pi / 2, 0, 0), scale=(1.0, 1.12, 1.0)))
        shin_parts.append(add_torus(f"Shin{side_name}_KneeStrap", (s * 0.130, -0.005, 0.40), 0.080, 0.014, m_leather_dk, maj_seg=16, min_seg=6))

        # Boot ankle shaft + brass collar + dual buckled leather straps
        shin_parts.append(add_cylinder(f"Shin{side_name}_BootShaft", (s * 0.134, 0.005, 0.145), 0.074, 0.11, m_boot, verts=16))
        shin_parts.append(add_torus(f"Shin{side_name}_BootCuff", (s * 0.134, 0.005, 0.20), 0.075, 0.015, m_brass, maj_seg=16, min_seg=8))
        shin_parts.append(add_torus(f"Shin{side_name}_BootStrap", (s * 0.134, 0.002, 0.13), 0.077, 0.012, m_leather_dk, maj_seg=16, min_seg=6))
        shin_parts.append(add_rounded_box(f"Shin{side_name}_BootBuckle", (s * 0.134, -0.078, 0.13), (0.036, 0.016, 0.026), m_brass_hi, bevel_width=0.004))
        shin_objs[side_name] = join_with_pivot(f"Shin{side_name}", shin_parts, knee, parent=thigh_obj)

        # Swim-only pointed boot + ankle-pivoted swim flipper angled naturally FORWARD from the toes!
        fin_parts = [
            add_sphere(f"Fin{side_name}_SwimFoot", (s * 0.134, -0.036, 0.082), (0.074, 0.088, 0.082), m_boot, segs=14, rings=10, rot=(-0.42, 0, 0)),
            add_sphere(f"Fin{side_name}_SwimToe", (s * 0.134, -0.085, 0.045), (0.064, 0.056, 0.052), m_brass, segs=12, rings=8, rot=(-0.42, 0, 0)),
            add_rounded_box(
                f"Fin{side_name}_Flipper",
                (s * 0.134, -0.148, -0.062),
                (0.168, 0.022, 0.285),
                m_fin,
                rot=(-0.48, 0.0, 0.0),
                bevel_width=0.008,
            ),
            # Sculpted heavy-duty scuba fin hydro-channels & flared trailing edge!
            add_rounded_box(
                f"Fin{side_name}_FlipperTip",
                (s * 0.134, -0.205, -0.170),
                (0.192, 0.018, 0.068),
                m_fin,
                rot=(-0.48, 0.0, 0.0),
                bevel_width=0.006,
            ),
            add_rounded_box(
                f"Fin{side_name}_FinCenterRib",
                (s * 0.134, -0.142, -0.052),
                (0.022, 0.030, 0.230),
                m_brass_dark,
                rot=(-0.48, 0.0, 0.0),
                bevel_width=0.005,
            ),
        ]
        for rx in (-0.076, 0.076):
            fin_parts.append(add_rounded_box(
                f"Fin{side_name}_FinRib_{rx}",
                (s * 0.134 + rx, -0.148, -0.060),
                (0.020, 0.030, 0.265),
                m_brass,
                rot=(-0.48, 0.0, 0.0),
                bevel_width=0.005,
            ))
        join_with_pivot(f"Gear_Fin{side_name}", fin_parts, (s * 0.134, 0.005, 0.14), parent=shin_objs[side_name])

        # Walk-only flat-soled brass-toed diving boot with heavy treaded sole & brass heel guard
        boot_parts = [
            add_sphere(f"Boot{side_name}_WalkFoot", (s * 0.134, -0.048, 0.058), (0.080, 0.118, 0.060), m_boot, segs=14, rings=10),
            add_sphere(f"Boot{side_name}_WalkToe", (s * 0.134, -0.115, 0.052), (0.068, 0.058, 0.048), m_brass, segs=12, rings=8),
            add_rounded_box(f"Boot{side_name}_WalkSole", (s * 0.134, -0.052, 0.016), (0.150, 0.242, 0.032), m_brass_dark, bevel_width=0.008),
            add_rounded_box(f"Boot{side_name}_WalkHeel", (s * 0.134, 0.042, 0.042), (0.144, 0.055, 0.050), m_brass, bevel_width=0.008),
            add_rounded_box(f"Boot{side_name}_WalkStrap", (s * 0.134, -0.082, 0.088), (0.146, 0.032, 0.022), m_leather_dk, bevel_width=0.005),
        ]
        join_with_pivot(f"Gear_WalkBoot{side_name}", boot_parts, knee, parent=shin_objs[side_name])

    # =========================================================================
    # 5. HIGH-DETAIL UNLOCKABLE 3D GEAR ATTACHMENTS
    # =========================================================================
    def make_tank(name, x, y, z, r, h, mat, parent_obj):
        tp = [
            add_cylinder(f"{name}_c", (x, y, z), r, h, mat, verts=16),
            add_sphere(f"{name}_t", (x, y, z + h * 0.5), (r, r, r * 0.95), mat, segs=14, rings=8),
            add_sphere(f"{name}_b", (x, y, z - h * 0.5), (r, r, r * 0.85), mat, segs=14, rings=8),
            add_torus(f"{name}_ring1", (x, y, z + h * 0.28), r + 0.004, 0.009, m_brass_dark, maj_seg=16, min_seg=6),
            add_torus(f"{name}_ring2", (x, y, z - h * 0.28), r + 0.004, 0.009, m_brass_dark, maj_seg=16, min_seg=6),
            add_cylinder(f"{name}_vs", (x, y, z + h * 0.5 + r + 0.025), 0.018, 0.05, m_brass_dark, verts=10),
            add_torus(f"{name}_vw", (x, y, z + h * 0.5 + r + 0.055), 0.028, 0.009, m_brass_hi, maj_seg=12, min_seg=6),
        ]
        return join_with_pivot(name, tp, torso_pivot, parent=parent_obj)

    make_tank("Gear_Tank0", 0.0, 0.225, 0.98, 0.055, 0.22, m_tank_pony, torso_obj)
    t1_parts = [
        add_cylinder("T1_c", (-0.095, 0.24, 0.97), 0.072, 0.34, m_tank, verts=16),
        add_sphere("T1_t", (-0.095, 0.24, 1.14), (0.072, 0.072, 0.068), m_tank, segs=14, rings=8),
        add_sphere("T1_b", (-0.095, 0.24, 0.80), (0.072, 0.072, 0.062), m_tank, segs=14, rings=8),
        add_torus("T1_r1", (-0.095, 0.24, 1.06), 0.075, 0.010, m_brass_dark, maj_seg=16, min_seg=6),
        add_torus("T1_r2", (-0.095, 0.24, 0.88), 0.075, 0.010, m_brass_dark, maj_seg=16, min_seg=6),
        add_cylinder("T1_vs", (-0.095, 0.24, 1.23), 0.019, 0.055, m_brass_dark, verts=10),
        add_torus("T1_vw", (-0.095, 0.24, 1.26), 0.030, 0.009, m_brass_hi, maj_seg=12, min_seg=6),
        add_rounded_box("T1_band1", (0, 0.235, 0.88), (0.345, 0.155, 0.030), m_leather, bevel_width=0.007),
        add_rounded_box("T1_band2", (0, 0.235, 1.06), (0.345, 0.155, 0.030), m_leather, bevel_width=0.007),
    ]
    join_with_pivot("Gear_Tank1", t1_parts, torso_pivot, parent=torso_obj)

    t2_parts = [
        add_cylinder("T2_c", (0.095, 0.24, 0.97), 0.072, 0.34, m_tank, verts=16),
        add_sphere("T2_t", (0.095, 0.24, 1.14), (0.072, 0.072, 0.068), m_tank, segs=14, rings=8),
        add_sphere("T2_b", (0.095, 0.24, 0.80), (0.072, 0.072, 0.062), m_tank, segs=14, rings=8),
        add_torus("T2_r1", (0.095, 0.24, 1.06), 0.075, 0.010, m_brass_dark, maj_seg=16, min_seg=6),
        add_torus("T2_r2", (0.095, 0.24, 0.88), 0.075, 0.010, m_brass_dark, maj_seg=16, min_seg=6),
        add_cylinder("T2_vs", (0.095, 0.24, 1.23), 0.019, 0.055, m_brass_dark, verts=10),
        add_torus("T2_vw", (0.095, 0.24, 1.26), 0.030, 0.009, m_brass_hi, maj_seg=12, min_seg=6),
        add_cylinder("T2_man", (0, 0.24, 1.215), 0.015, 0.19, m_brass_dark, verts=10, rot=(0, math.pi / 2, 0)),
        add_cylinder("T2_gauge", (0, 0.255, 1.215), 0.026, 0.018, m_brass_hi, verts=12, rot=(math.pi / 2, 0, 0)),
    ]
    join_with_pivot("Gear_Tank2", t2_parts, torso_pivot, parent=torso_obj)
    make_tank("Gear_Tank3", -0.072, 0.365, 0.96, 0.056, 0.28, m_brass, torso_obj)
    make_tank("Gear_Tank4", 0.072, 0.365, 0.96, 0.056, 0.28, m_brass, torso_obj)

    # Gear_Spear: Detailed Grapple Harpoon (white stock, spool, chrome barrel, brass bands & barbed tip)
    spear_parts = [
        add_rounded_box("SpearStock", (-0.12, 0.34, 0.82), (0.068, 0.046, 0.22), m_white_stock, rot=(0, 0.52, 0), bevel_width=0.009),
        add_cylinder("SpearSpool", (-0.02, 0.35, 0.95), 0.038, 0.045, m_brass, verts=14, rot=(math.pi / 2, 0, 0)),
        add_cylinder("SpearBarrel", (0.05, 0.35, 1.07), 0.017, 0.58, m_steel, verts=12, rot=(0, 0.52, 0)),
        add_torus("SpearBand", (0.14, 0.35, 1.22), 0.024, 0.008, m_brass_hi, maj_seg=12, min_seg=6, rot=(0, 0.52, 0)),
        add_cone("SpearTip", (0.21, 0.35, 1.34), 0.036, 0.004, 0.12, m_brass_hi, verts=12, rot=(0, 0.52, 0)),
        add_cone("SpearBarbL", (0.16, 0.35, 1.27), 0.026, 0.005, 0.06, m_brass_dark, verts=8, rot=(0, 0.95, 0)),
        add_cone("SpearBarbR", (0.19, 0.35, 1.25), 0.026, 0.005, 0.06, m_brass_dark, verts=8, rot=(0, 0.10, 0)),
    ]
    join_with_pivot("Gear_Spear", spear_parts, torso_pivot, parent=torso_obj)

    # Gear_Jar: Specimen Jar in protective brass cage
    jar_parts = [
        add_cylinder("JarGlass", (-0.255, -0.03, 0.67), 0.050, 0.11, m_jar_glass, verts=14),
        add_cylinder("JarLid", (-0.255, -0.03, 0.73), 0.056, 0.026, m_brass_hi, verts=14),
        add_cylinder("JarBase", (-0.255, -0.03, 0.612), 0.055, 0.020, m_brass_dark, verts=14),
        add_torus("JarCage", (-0.255, -0.03, 0.67), 0.054, 0.007, m_brass, maj_seg=14, min_seg=6),
    ]
    join_with_pivot("Gear_Jar", jar_parts, torso_pivot, parent=torso_obj)

    # Gear_Satchel: Detailed leather collector satchel with flap & brass buckle
    satchel_parts = [
        add_rounded_box("SatchelBody", (0.255, 0.02, 0.672), (0.085, 0.118, 0.128), m_leather, bevel_width=0.014),
        add_rounded_box("SatchelFlap", (0.262, 0.02, 0.715), (0.092, 0.124, 0.044), m_leather_dk, bevel_width=0.010),
        add_rounded_box("SatchelClasp", (0.305, 0.02, 0.682), (0.016, 0.038, 0.038), m_brass_hi, bevel_width=0.005),
    ]
    join_with_pivot("Gear_Satchel", satchel_parts, torso_pivot, parent=torso_obj)

    # Gear_Flare: 3 red signal flares in leather clip
    flare_parts = [add_rounded_box("FlareClip", (0.107, -0.188, 0.855), (0.105, 0.022, 0.032), m_leather_dk, bevel_width=0.005)]
    for i in range(3):
        fx = 0.075 + i * 0.032
        flare_parts.append(add_cylinder(f"Flare_{i}", (fx, -0.198, 0.855), 0.013, 0.098, m_flare, verts=10))
        flare_parts.append(add_cylinder(f"FlareCap_{i}", (fx, -0.198, 0.906), 0.014, 0.014, m_brass_hi, verts=10))
    join_with_pivot("Gear_Flare", flare_parts, torso_pivot, parent=torso_obj)

    # Gear_Thruster1 & Gear_Thruster2: Detailed hip thruster pods with brass bands & stabilizer fins
    th1_parts = []
    for sx in (-0.245, 0.245):
        th1_parts.append(add_cylinder(f"Th1Body_{sx}", (sx, 0.14, 0.74), 0.048, 0.16, m_steel, verts=14, rot=(0.25, 0, 0)))
        th1_parts.append(add_torus(f"Th1Band_{sx}", (sx, 0.135, 0.76), 0.052, 0.010, m_brass_hi, maj_seg=14, min_seg=6, rot=(0.25, 0, 0)))
        th1_parts.append(add_cone(f"Th1Noz_{sx}", (sx, 0.165, 0.64), 0.056, 0.036, 0.07, m_brass, verts=14, rot=(0.25, 0, 0)))
        th1_parts.append(add_torus(f"Th1Glow_{sx}", (sx, 0.172, 0.61), 0.040, 0.010, m_lime, maj_seg=14, min_seg=6, rot=(0.25, 0, 0)))
    join_with_pivot("Gear_Thruster1", th1_parts, torso_pivot, parent=torso_obj)

    th2_parts = []
    for sx in (-0.265, 0.265):
        th2_parts.append(add_cylinder(f"Th2Body_{sx}", (sx, 0.16, 0.75), 0.062, 0.21, m_gunmetal, verts=16, rot=(0.22, 0, 0)))
        th2_parts.append(add_torus(f"Th2Band_{sx}", (sx, 0.155, 0.78), 0.066, 0.012, m_brass_hi, maj_seg=16, min_seg=6, rot=(0.22, 0, 0)))
        th2_parts.append(add_cone(f"Th2Noz_{sx}", (sx, 0.19, 0.625), 0.072, 0.046, 0.09, m_brass_hi, verts=16, rot=(0.22, 0, 0)))
        th2_parts.append(add_torus(f"Th2Glow_{sx}", (sx, 0.20, 0.585), 0.054, 0.013, m_lime, maj_seg=16, min_seg=6, rot=(0.22, 0, 0)))
    join_with_pivot("Gear_Thruster2", th2_parts, torso_pivot, parent=torso_obj)

    # Gear_PSuit1 & Gear_PSuit2: Riveted bronze / abyssal pressure suit armor
    ps1_parts = [
        add_sphere("PS1_PauldronL", (-0.24, 0.0, 1.075), (0.115, 0.110, 0.085), m_bronze_armor, segs=14, rings=10),
        add_sphere("PS1_PauldronR", (0.24, 0.0, 1.075), (0.115, 0.110, 0.085), m_bronze_armor, segs=14, rings=10),
        add_rounded_box("PS1_ChestPlate", (0, -0.175, 0.94), (0.225, 0.044, 0.155), m_bronze_armor, bevel_width=0.014),
        add_torus("PS1_Medallion", (0, -0.198, 0.94), 0.036, 0.008, m_brass_hi, maj_seg=14, min_seg=6, rot=(math.pi / 2, 0, 0)),
    ]
    join_with_pivot("Gear_PSuit1", ps1_parts, torso_pivot, parent=torso_obj)

    ps2_parts = [
        add_sphere("PS2_PauldronL", (-0.255, 0.0, 1.08), (0.128, 0.120, 0.094), m_gunmetal, segs=14, rings=10),
        add_sphere("PS2_PauldronR", (0.255, 0.0, 1.08), (0.128, 0.120, 0.094), m_gunmetal, segs=14, rings=10),
        add_torus("PS2_RimL", (-0.255, 0.0, 1.05), 0.122, 0.012, m_brass_hi, maj_seg=16, min_seg=6),
        add_torus("PS2_RimR", (0.255, 0.0, 1.05), 0.122, 0.012, m_brass_hi, maj_seg=16, min_seg=6),
        add_rounded_box("PS2_ChestPlate", (0, -0.182, 0.94), (0.245, 0.052, 0.175), m_gunmetal, bevel_width=0.015),
        add_torus("PS2_CollarRim", (0, 0, 1.155), 0.205, 0.022, m_brass_hi, maj_seg=20, min_seg=8),
    ]
    join_with_pivot("Gear_PSuit2", ps2_parts, torso_pivot, parent=torso_obj)

    # Gear_Resonator: Forged brass hoop with 4 spokes, faceted glowing Choir crystal, & swept fins
    res_parts = [
        add_torus("ResHoop", (0, 0.30, 1.42), 0.135, 0.020, m_brass_hi, maj_seg=22, min_seg=8, rot=(math.pi / 2, 0, 0)),
        add_cone("ResCrysTop", (0, 0.30, 1.46), 0.044, 0.003, 0.075, m_choir, verts=6),
        add_cone("ResCrysBot", (0, 0.30, 1.38), 0.003, 0.044, 0.075, m_choir, verts=6),
        add_cylinder("ResMount", (0, 0.28, 1.25), 0.016, 0.14, m_brass_dark, verts=10),
        add_rounded_box("ResFinL", (-0.14, 0.37, 1.46), (0.024, 0.15, 0.055), m_brass, rot=(0.25, 0, 0.35), bevel_width=0.006),
        add_rounded_box("ResFinR", (0.14, 0.37, 1.46), (0.024, 0.15, 0.055), m_brass, rot=(0.25, 0, -0.35), bevel_width=0.006),
    ]
    for k in range(4):
        ang = (k / 4.0) * math.tau + math.pi / 4.0
        res_parts.append(add_cylinder(
            f"ResSpoke_{k}",
            (math.cos(ang) * 0.082, 0.30, 1.42 + math.sin(ang) * 0.082),
            0.007, 0.085, m_brass_dark, verts=6, rot=(0, math.pi / 2 - ang, 0),
        ))
    join_with_pivot("Gear_Resonator", res_parts, torso_pivot, parent=torso_obj)

    # Gear_Dash: Twin dorsal hydro-boost fins
    dash_parts = []
    for sx in (-0.155, 0.155):
        dash_parts.append(add_rounded_box(f"DashFin_{sx}", (sx, 0.34, 1.06), (0.024, 0.15, 0.22), m_brass_hi, rot=(0.35, 0, sx * 1.4), bevel_width=0.007))
    join_with_pivot("Gear_Dash", dash_parts, torso_pivot, parent=torso_obj)

    # Gear_Cowl: Streamlined brass hydro-cowl (parented to Head)
    cowl_parts = [
        add_sphere("CowlHood", (0, 0.125, 1.445), (0.248, 0.220, 0.222), m_brass_dark, segs=18, rings=12),
        add_rounded_box("CowlCrest", (0, 0.15, 1.62), (0.044, 0.22, 0.068), m_brass_hi, rot=(-0.22, 0, 0), bevel_width=0.011),
    ]
    join_with_pivot("Gear_Cowl", cowl_parts, head_pivot, parent=head_obj)

    # Gear_Visor: Hinged Echo Visor brow hood with ear-boss arms & glowing rangefinder pip
    visor_parts = [
        add_torus("VisorHood", (0, -0.175, 1.495), 0.155, 0.022, m_brass_hi, maj_seg=20, min_seg=8, rot=(math.pi / 2 - 0.35, 0, 0), scale=(1.05, 0.55, 0.72)),
        add_rounded_box("VisorLens", (0, -0.225, 1.495), (0.22, 0.030, 0.048), m_visor_glass, rot=(0.25, 0, 0), bevel_width=0.009),
        add_sphere("VisorPip", (0.115, -0.235, 1.495), (0.018, 0.018, 0.018), m_lime, segs=8, rings=6),
    ]
    for sx in (-1, 1):
        visor_parts.extend(add_capsule(f"VisorArm_{sx}", (sx * 0.235, 0.02, 1.39), (sx * 0.155, -0.18, 1.495), 0.011, 0.011, m_brass_hi, segs=8))
    join_with_pivot("Gear_Visor", visor_parts, head_pivot, parent=head_obj)

    # Gear_Dart: Stun-dart launcher on left forearm (parented to ForeL!)
    dart_parts = [
        add_rounded_box("DartBody", (-0.395, -0.050, 0.73), (0.050, 0.060, 0.18), m_steel, rot=(0.16, 0.26, 0), bevel_width=0.008),
        add_cylinder("DartBarrel", (-0.422, -0.068, 0.62), 0.016, 0.12, m_brass_hi, verts=10, rot=(0.16, 0.26, 0)),
    ]
    join_with_pivot("Gear_Dart", dart_parts, (-0.325, -0.015, 0.85), parent=fore_objs["L"])

    # Gear_Rivet1 & Gear_Rivet2: Rivet Driver RD-1 / RD-2 on right forearm (parented to ForeR!)
    riv1_parts = [
        add_rounded_box("Rivet1Body", (0.398, -0.055, 0.72), (0.066, 0.076, 0.21), m_steel, rot=(0.16, -0.26, 0), bevel_width=0.010),
        add_cylinder("Rivet1Drum", (0.425, -0.088, 0.74), 0.044, 0.058, m_brass, verts=14, rot=(0, math.pi / 2, 0)),
        add_cylinder("Rivet1Barrel", (0.432, -0.072, 0.59), 0.022, 0.14, m_brass_hi, verts=10, rot=(0.16, -0.26, 0)),
        add_sphere("Rivet1Sight", (0.432, -0.108, 0.69), (0.016, 0.016, 0.016), m_lime, segs=8, rings=6),
    ]
    join_with_pivot("Gear_Rivet1", riv1_parts, (0.325, -0.015, 0.85), parent=fore_objs["R"])

    riv2_parts = [
        add_rounded_box("Rivet2Body", (0.406, -0.060, 0.72), (0.082, 0.092, 0.25), m_gunmetal, rot=(0.16, -0.26, 0), bevel_width=0.012),
        add_cylinder("Rivet2Drum", (0.442, -0.098, 0.74), 0.056, 0.072, m_brass_hi, verts=16, rot=(0, math.pi / 2, 0)),
        add_cylinder("Rivet2BarrelA", (0.435, -0.088, 0.56), 0.020, 0.18, m_brass_hi, verts=10, rot=(0.16, -0.26, 0)),
        add_cylinder("Rivet2BarrelB", (0.455, -0.065, 0.56), 0.020, 0.18, m_brass_hi, verts=10, rot=(0.16, -0.26, 0)),
        add_sphere("Rivet2Sight", (0.445, -0.122, 0.68), (0.020, 0.020, 0.020), m_lime, segs=8, rings=6),
    ]
    join_with_pivot("Gear_Rivet2", riv2_parts, (0.325, -0.015, 0.85), parent=fore_objs["R"])

    # Gear_BootsL / Gear_BootsR: Magnetic Boot Clamps (parented to ShinL / ShinR!)
    for side_name, s in [("L", -1.0), ("R", 1.0)]:
        bp = [
            add_torus(f"MagClamp_{side_name}", (s * 0.134, 0.005, 0.15), 0.086, 0.020, m_gunmetal, maj_seg=16, min_seg=8),
            add_sphere(f"MagLed_{side_name}", (s * 0.134, -0.088, 0.15), (0.018, 0.018, 0.018), m_lamp, segs=8, rings=6),
        ]
        join_with_pivot(f"Gear_Boots{side_name}", bp, (s * 0.130, -0.008, 0.40), parent=shin_objs[side_name])

    # Save editable .blend and export clean glTF 2.0 binary (.glb)
    os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )

    total_faces = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"SUCCESS: {len(bpy.data.objects)} objects, ~{total_faces} faces -> {GLB_OUT}")


if __name__ == "__main__":
    build_kestrel()
