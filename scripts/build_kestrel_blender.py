"""
Build an articulated, storybook-styled 3D Kestrel diver in Blender with:
  - Expressive boy face visible inside the open riveted brass diving helmet
  - Streamlined swim flippers pointed along the legs for natural underwater kicking
  - Every unlockable KitLook gear attachment as separate toggleable glTF nodes
    parented to their anatomical limb (Torso, Head, ArmL, ArmR, LegL, LegR).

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


def add_sphere(name, loc, scale, mat, segs=22, rings=14, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(obj)
    assign_mat(obj, mat)
    return obj


def add_cylinder(name, loc, radius, depth, mat, verts=20, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(obj)
    assign_mat(obj, mat)
    return obj


def add_cone(name, loc, r1, r2, depth, mat, verts=20, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(obj)
    assign_mat(obj, mat)
    return obj


def add_torus(name, loc, major_r, minor_r, mat, maj_seg=24, min_seg=10, rot=(0, 0, 0), scale=(1, 1, 1)):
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


def add_capsule(name, p1, p2, r1, r2, mat, segs=18):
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


def add_rounded_box(name, loc, size, mat, rot=(0, 0, 0), bevel_width=0.012):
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
    """Join objects into one named mesh whose origin sits at `pivot`, optionally parented."""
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

    # Storybook Fathomlight palette
    m_suit = make_mat("SuitCanvas", "#639E92", roughness=0.84)
    m_suit_dark = make_mat("SuitSeam", "#487B72", roughness=0.88)
    m_brass = make_mat("AntiqueBrass", "#B6934E", roughness=0.42, metallic=0.35)
    m_brass_hi = make_mat("PolishedBrass", "#D6B56A", roughness=0.30, metallic=0.45)
    m_brass_dark = make_mat("PatinaBrass", "#775E32", roughness=0.58, metallic=0.25)
    m_interior = make_mat("HelmetInterior", "#241E19", roughness=0.92)
    m_skin = make_mat("KestrelSkin", "#F5C2A0", roughness=0.72)
    m_blush = make_mat("KestrelBlush", "#E88E7B", roughness=0.76)
    m_hair = make_mat("KestrelHair", "#6D3B22", roughness=0.80)
    m_eye_w = make_mat("EyeWhite", "#FBF9F4", roughness=0.25)
    m_eye_iris = make_mat("EyeIris", "#7E4B22", roughness=0.20)
    m_eye_dark = make_mat("EyePupil", "#1E1612", roughness=0.18)
    m_mouth = make_mat("MouthLine", "#8C4A38", roughness=0.70)
    m_glass_glint = make_mat("GlassGlint", "#FFFDF6", roughness=0.1, emissive_hex="#FFF8E2", emissive_strength=0.45)
    m_lamp = make_mat("LampBulb", "#FFF0B8", roughness=0.15, emissive_hex="#FFE28A", emissive_strength=0.80)
    m_leather = make_mat("StitchedLeather", "#854F30", roughness=0.78)
    m_glove = make_mat("TerracottaGlove", "#C96E42", roughness=0.62)
    m_tank = make_mat("YellowTank", "#DBB23C", roughness=0.46, metallic=0.18)
    m_tank_pony = make_mat("PonyTank", "#9FAAB0", roughness=0.42, metallic=0.30)
    m_boot = make_mat("BootLeather", "#6D5338", roughness=0.76)
    m_fin = make_mat("FlipperRubber", "#334F57", roughness=0.65)
    m_steel = make_mat("DiveSteel", "#4B5964", roughness=0.45, metallic=0.38)
    m_white_stock = make_mat("HarpoonStock", "#D9DFE3", roughness=0.55)
    m_flare = make_mat("FlareRed", "#C84232", roughness=0.55)
    m_lime = make_mat("LimeSight", "#B8F03E", roughness=0.2, emissive_hex="#A8EA32", emissive_strength=0.65)
    m_visor_glass = make_mat("EchoVisorGlass", "#2F5C3F", roughness=0.2, emissive_hex="#68B872", emissive_strength=0.25)
    m_jar_glass = make_mat("JarGlass", "#A9DCE2", roughness=0.18, emissive_hex="#5FA8B2", emissive_strength=0.15)
    m_choir = make_mat("ChoirCrystal", "#72EEFF", roughness=0.15, emissive_hex="#6AE8FF", emissive_strength=0.85)
    m_bronze_armor = make_mat("BronzeArmor", "#9B7542", roughness=0.40, metallic=0.42)
    m_gunmetal = make_mat("AbyssGunmetal", "#3D434A", roughness=0.38, metallic=0.50)

    # =========================================================================
    # 1. TORSO (origin at chest center 0, 0, 0.86)
    # =========================================================================
    torso_pivot = (0.0, 0.0, 0.86)
    torso_parts = []
    torso_parts.append(add_sphere("Chest", (0, 0, 0.96), (0.25, 0.175, 0.23), m_suit, segs=24, rings=16))
    torso_parts.append(add_sphere("Waist", (0, 0, 0.78), (0.21, 0.152, 0.145), m_suit, segs=22, rings=12))
    torso_parts.append(add_sphere("Pelvis", (0, 0, 0.65), (0.215, 0.158, 0.13), m_suit, segs=22, rings=12))

    # Antique brass corselet collar + rivets + nameplate
    torso_parts.append(add_cone("Corselet", (0, 0, 1.115), 0.25, 0.172, 0.125, m_brass, verts=24, scale=(1.02, 0.84, 1.0)))
    torso_parts.append(add_torus("NeckRing", (0, 0, 1.18), 0.162, 0.026, m_brass_hi, maj_seg=24, min_seg=10))
    for i in range(8):
        ang = (i / 8.0) * math.tau + math.pi / 8.0
        torso_parts.append(add_sphere(f"Rivet_{i}", (math.cos(ang) * 0.23, math.sin(ang) * 0.188, 1.075), (0.016, 0.016, 0.016), m_brass_hi, segs=8, rings=6))
    torso_parts.append(add_sphere("Nameplate", (0, -0.19, 1.095), (0.046, 0.014, 0.021), m_brass_dark, segs=12, rings=8))

    # Stitched leather harness & utility belt
    for sx in (-0.112, 0.112):
        torso_parts.append(add_rounded_box(f"StrapFront_{sx}", (sx, -0.160, 0.90), (0.040, 0.020, 0.30), m_leather, bevel_width=0.007))
        torso_parts.append(add_rounded_box(f"StrapBack_{sx}", (sx, 0.152, 0.90), (0.040, 0.020, 0.30), m_leather, bevel_width=0.007))
    torso_parts.append(add_rounded_box("ChestCrossStrap", (0, -0.172, 0.955), (0.255, 0.020, 0.038), m_leather, bevel_width=0.007))
    torso_parts.append(add_torus("Belt", (0, 0, 0.74), 0.20, 0.030, m_leather, maj_seg=24, min_seg=10, scale=(1.08, 0.80, 1.15)))
    torso_parts.append(add_rounded_box("Buckle", (0, -0.180, 0.74), (0.068, 0.026, 0.064), m_brass_hi, bevel_width=0.009))
    for px, py, rotz in [(-0.138, -0.152, 0.35), (0.138, -0.152, -0.35)]:
        torso_parts.append(add_rounded_box(f"Pouch_{px}", (px, py, 0.725), (0.064, 0.046, 0.078), m_leather, rot=(0, 0, rotz), bevel_width=0.010))

    torso_obj = join_with_pivot("Torso", torso_parts, torso_pivot)

    # =========================================================================
    # 2. HEAD — Open Brass Diving Helmet WITH Kestrel's Boy Face! (origin 0, 0, 1.18)
    # =========================================================================
    head_pivot = (0.0, 0.0, 1.18)
    head_parts = []

    # Outer antique brass helmet shell (back/sides/top) — cleanly behind the face opening!
    head_parts.append(add_sphere("HelmetBack", (0, 0.068, 1.39), (0.242, 0.212, 0.244), m_brass, segs=26, rings=18))
    head_parts.append(add_cylinder("HelmetNeck", (0, 0.015, 1.215), 0.160, 0.088, m_brass_dark, verts=22))
    # Dark cozy recessed helmet interior cleanly framing the face
    head_parts.append(add_sphere("HelmetInner", (0, -0.025, 1.39), (0.186, 0.145, 0.186), m_interior, segs=20, rings=14))

    # Front circular riveted brass porthole bezel framing Kestrel's face!
    head_parts.append(add_torus("FrontBezel", (0, -0.152, 1.39), 0.162, 0.030, m_brass_hi, maj_seg=28, min_seg=12, rot=(math.pi / 2, 0, 0)))
    for i in range(8):
        ang = (i / 8.0) * math.tau
        head_parts.append(add_sphere(f"BezelRivet_{i}", (math.cos(ang) * 0.166, -0.180, 1.39 + math.sin(ang) * 0.166), (0.012, 0.012, 0.012), m_brass_dark, segs=8, rings=6))
    head_parts.append(add_rounded_box("PortholeHinge", (0.182, -0.155, 1.39), (0.032, 0.034, 0.062), m_brass_dark, bevel_width=0.006))

    # --- KESTREL'S SCULPTED BOY FACE INSIDE THE HELMET ---
    # Warm round face & chin
    head_parts.append(add_sphere("FaceHead", (0, -0.075, 1.385), (0.135, 0.125, 0.142), m_skin, segs=24, rings=16))
    # Little ears peeking slightly inside the helmet
    for sx in (-1, 1):
        head_parts.append(add_sphere(f"Ear_{sx}", (sx * 0.128, -0.068, 1.378), (0.024, 0.020, 0.034), m_skin, segs=10, rings=8))
    # Cute rounded button nose
    head_parts.append(add_sphere("Nose", (0, -0.200, 1.375), (0.022, 0.022, 0.018), m_skin, segs=12, rings=8))
    # Soft rosy peach cheeks
    for sx in (-1, 1):
        head_parts.append(add_sphere(f"Cheek_{sx}", (sx * 0.068, -0.175, 1.352), (0.032, 0.016, 0.022), m_blush, segs=12, rings=8))
    # Expressive big storybook eyes (white sclera + warm brown iris + dark pupil + bright catchlight!)
    for sx in (-1, 1):
        ex = sx * 0.052
        head_parts.append(add_sphere(f"EyeWhite_{sx}", (ex, -0.184, 1.404), (0.028, 0.016, 0.030), m_eye_w, segs=14, rings=10))
        head_parts.append(add_sphere(f"EyeIris_{sx}", (ex, -0.194, 1.404), (0.021, 0.013, 0.023), m_eye_iris, segs=14, rings=10))
        head_parts.append(add_sphere(f"EyePupil_{sx}", (ex, -0.201, 1.404), (0.012, 0.010, 0.014), m_eye_dark, segs=10, rings=8))
        head_parts.append(add_sphere(f"EyeGlint_{sx}", (ex - 0.007, -0.209, 1.413), (0.006, 0.005, 0.006), m_glass_glint, segs=8, rings=6))
        # Warm expressive chestnut eyebrows
        head_parts.append(add_rounded_box(f"Brow_{sx}", (ex, -0.188, 1.442), (0.044, 0.014, 0.013), m_hair, rot=(0, sx * 0.14, 0), bevel_width=0.004))
    # Friendly curved smile (3 smooth overlapping segments)
    head_parts.append(add_sphere("SmileMid", (0, -0.192, 1.326), (0.032, 0.010, 0.008), m_mouth, segs=10, rings=6))
    for sx in (-1, 1):
        head_parts.append(add_sphere(f"SmileCorner_{sx}", (sx * 0.028, -0.188, 1.332), (0.014, 0.009, 0.007), m_mouth, segs=8, rings=6))

    # Messy storybook chestnut brown hair crown + swooping bangs!
    head_parts.append(add_sphere("HairCrown", (0, -0.058, 1.448), (0.142, 0.128, 0.105), m_hair, segs=20, rings=14))
    bang_tufts = [
        (-0.075, -0.165, 1.472, (0.045, 0.032, 0.036), (0.2, 0.35, 0.2)),
        (-0.022, -0.182, 1.478, (0.052, 0.036, 0.038), (0.25, 0.12, 0.08)),
        (0.036, -0.180, 1.475, (0.048, 0.034, 0.036), (0.22, -0.25, -0.12)),
        (0.086, -0.158, 1.464, (0.042, 0.032, 0.036), (0.15, -0.42, -0.25)),
        (-0.115, -0.118, 1.428, (0.032, 0.034, 0.048), (0.0, 0.15, 0.0)),
        (0.115, -0.118, 1.428, (0.032, 0.034, 0.048), (0.0, -0.15, 0.0)),
    ]
    for i, (bx, by, bz, bsc, brot) in enumerate(bang_tufts):
        head_parts.append(add_sphere(f"HairTuft_{i}", (bx, by, bz), bsc, m_hair, segs=12, rings=8, rot=brot))

    # Subtle curved glass reflection glint at upper-left of porthole (reads as glass without blocking the face!)
    head_parts.append(add_sphere("GlassShine", (-0.095, -0.176, 1.488), (0.030, 0.008, 0.012), m_glass_glint, segs=10, rings=6, rot=(0, 0.55, 0.15)))

    # Side ear-viewports with crossbars + top forehead lamp
    for sx in (-1, 1):
        head_parts.append(add_torus(f"SideBezel_{sx}", (sx * 0.238, 0.03, 1.39), 0.064, 0.018, m_brass_hi, maj_seg=18, min_seg=8, rot=(0, math.pi / 2, 0)))
        head_parts.append(add_cylinder(f"SideBarV_{sx}", (sx * 0.252, 0.03, 1.39), 0.008, 0.12, m_brass_dark, verts=8))
        head_parts.append(add_cylinder(f"SideBarH_{sx}", (sx * 0.252, 0.03, 1.39), 0.008, 0.12, m_brass_dark, verts=8, rot=(math.pi / 2, 0, 0)))
    head_parts.append(add_cylinder("TopLampBase", (0, -0.045, 1.63), 0.044, 0.072, m_brass_hi, verts=16, rot=(0.28, 0, 0)))
    head_parts.append(add_sphere("TopLampBulb", (0, -0.082, 1.638), (0.032, 0.022, 0.032), m_lamp, segs=12, rings=8))

    head_obj = join_with_pivot("Head", head_parts, head_pivot)

    # =========================================================================
    # 3. ARMS — ArmL & ArmR (pivoted at shoulders ±0.255, 0, 1.05)
    # =========================================================================
    arm_objs = {}
    for side_name, s in [("ArmL", -1.0), ("ArmR", 1.0)]:
        parts = []
        sh = (s * 0.255, 0.0, 1.05)
        el = (s * 0.345, -0.02, 0.85)
        mid_fore = (s * 0.382, -0.038, 0.755)
        wr = (s * 0.415, -0.055, 0.67)
        ha = (s * 0.452, -0.075, 0.56)

        parts.extend(add_capsule(f"{side_name}_Upper", sh, el, 0.086, 0.072, m_suit, segs=16))
        parts.extend(add_capsule(f"{side_name}_Fore", el, mid_fore, 0.070, 0.062, m_suit, segs=16))
        parts.extend(add_capsule(f"{side_name}_Cuff", mid_fore, wr, 0.076, 0.064, m_glove, segs=16))
        parts.append(add_torus(f"{side_name}_CuffRim", mid_fore, 0.072, 0.013, m_glove, maj_seg=18, min_seg=8, rot=(-0.18, -s * 0.34, 0)))
        parts.append(add_sphere(f"{side_name}_Palm", ha, (0.058, 0.042, 0.070), m_glove, segs=14, rings=10, rot=(0, s * 0.22, 0)))
        parts.extend(add_capsule(f"{side_name}_Thumb", (s * 0.418, -0.085, 0.60), (s * 0.385, -0.105, 0.545), 0.024, 0.018, m_glove, segs=10))
        arm_objs[side_name] = join_with_pivot(side_name, parts, sh)

    # =========================================================================
    # 4. LEGS + STREAMLINED POINTED SWIM FLIPPERS — LegL & LegR (pivoted at hips)
    # =========================================================================
    leg_objs = {}
    for side_name, s in [("LegL", -1.0), ("LegR", 1.0)]:
        parts = []
        hip = (s * 0.122, 0.0, 0.64)
        knee = (s * 0.130, -0.008, 0.40)
        ankle = (s * 0.134, 0.005, 0.18)

        parts.extend(add_capsule(f"{side_name}_Thigh", hip, knee, 0.100, 0.082, m_suit, segs=18))
        parts.extend(add_capsule(f"{side_name}_Shin", knee, ankle, 0.078, 0.068, m_suit, segs=18))
        parts.append(add_sphere(f"{side_name}_KneePad", (s * 0.130, -0.082, 0.40), (0.064, 0.032, 0.074), m_leather, segs=14, rings=10))
        parts.append(add_torus(f"{side_name}_KneeStrap", (s * 0.130, -0.005, 0.40), 0.080, 0.014, m_suit_dark, maj_seg=16, min_seg=8))

        # Boot ankle shaft & brass cuff (shared by both flippers and walking boots)
        parts.append(add_cylinder(f"{side_name}_BootShaft", (s * 0.134, 0.005, 0.145), 0.074, 0.11, m_boot, verts=16))
        parts.append(add_torus(f"{side_name}_BootCuff", (s * 0.134, 0.005, 0.20), 0.074, 0.015, m_brass, maj_seg=18, min_seg=8))
        leg_objs[side_name] = join_with_pivot(side_name, parts, hip)

        # Swim-only pointed boot + streamlined swim flipper (shown when swimming)
        fin_parts = [
            add_sphere(f"{side_name}_SwimFoot", (s * 0.134, -0.025, 0.075), (0.074, 0.078, 0.095), m_boot, segs=16, rings=10, rot=(0.30, 0, 0)),
            add_sphere(f"{side_name}_SwimToe", (s * 0.134, -0.052, 0.022), (0.064, 0.052, 0.058), m_brass, segs=14, rings=8, rot=(0.30, 0, 0)),
            add_rounded_box(
                f"{side_name}_Flipper",
                (s * 0.134, -0.072, -0.105),
                (0.152, 0.024, 0.255),
                m_fin,
                rot=(0.24, 0.0, 0.0),
                bevel_width=0.008,
            ),
        ]
        for rx in (-0.068, 0.068):
            fin_parts.append(add_rounded_box(
                f"{side_name}_FinRib_{rx}",
                (s * 0.134 + rx, -0.068, -0.095),
                (0.018, 0.028, 0.225),
                m_brass_dark,
                rot=(0.24, 0.0, 0.0),
                bevel_width=0.005,
            ))
        join_with_pivot(f"Gear_Fin{side_name[-1]}", fin_parts, (s * 0.134, 0.005, 0.14), parent=leg_objs[side_name])

        # Walk-only flat-soled brass-toed diving boot (shown indoors & when Mag-Boots are clamped!)
        boot_parts = [
            add_sphere(f"{side_name}_WalkFoot", (s * 0.134, -0.048, 0.058), (0.080, 0.118, 0.060), m_boot, segs=16, rings=10),
            add_sphere(f"{side_name}_WalkToe", (s * 0.134, -0.115, 0.052), (0.068, 0.058, 0.048), m_brass, segs=14, rings=8),
            add_rounded_box(f"{side_name}_WalkSole", (s * 0.134, -0.052, 0.016), (0.146, 0.235, 0.032), m_brass_dark, bevel_width=0.008),
        ]
        join_with_pivot(f"Gear_WalkBoot{side_name[-1]}", boot_parts, hip, parent=leg_objs[side_name])

    # =========================================================================
    # 5. UNLOCKABLE 3D GEAR ATTACHMENTS (parented to exact anatomical limbs!)
    # =========================================================================

    # --- Air Tanks (0=pony, 1=single, 2=twin, 3=triple, 4=quad) ---
    def make_tank(name, x, y, z, r, h, mat, parent_obj):
        tp = [
            add_cylinder(f"{name}_c", (x, y, z), r, h, mat, verts=18),
            add_sphere(f"{name}_t", (x, y, z + h * 0.5), (r, r, r * 0.95), mat, segs=16, rings=10),
            add_sphere(f"{name}_b", (x, y, z - h * 0.5), (r, r, r * 0.85), mat, segs=16, rings=10),
            add_cylinder(f"{name}_vs", (x, y, z + h * 0.5 + r + 0.025), 0.018, 0.05, m_brass_dark, verts=12),
            add_cylinder(f"{name}_vw", (x, y, z + h * 0.5 + r + 0.055), 0.030, 0.016, m_brass_hi, verts=12),
        ]
        return join_with_pivot(name, tp, torso_pivot, parent=parent_obj)

    # Gear_Tank0: Compact starter pony bottle (shown when tanks == 0)
    make_tank("Gear_Tank0", 0.0, 0.225, 0.98, 0.055, 0.22, m_tank_pony, torso_obj)
    # Gear_Tank1: Main center/first yellow tank (tanks >= 1)
    t1_parts = [
        add_cylinder("T1_c", (-0.095, 0.24, 0.97), 0.072, 0.34, m_tank, verts=18),
        add_sphere("T1_t", (-0.095, 0.24, 1.14), (0.072, 0.072, 0.068), m_tank, segs=16, rings=10),
        add_sphere("T1_b", (-0.095, 0.24, 0.80), (0.072, 0.072, 0.062), m_tank, segs=16, rings=10),
        add_cylinder("T1_vs", (-0.095, 0.24, 1.23), 0.019, 0.055, m_brass_dark, verts=12),
        add_cylinder("T1_vw", (-0.095, 0.24, 1.26), 0.032, 0.016, m_brass_hi, verts=12),
        add_rounded_box("T1_band1", (0, 0.235, 0.88), (0.34, 0.155, 0.030), m_leather, bevel_width=0.007),
        add_rounded_box("T1_band2", (0, 0.235, 1.06), (0.34, 0.155, 0.030), m_leather, bevel_width=0.007),
    ]
    join_with_pivot("Gear_Tank1", t1_parts, torso_pivot, parent=torso_obj)
    # Gear_Tank2: Second yellow tank + manifold (tanks >= 2)
    t2_parts = [
        add_cylinder("T2_c", (0.095, 0.24, 0.97), 0.072, 0.34, m_tank, verts=18),
        add_sphere("T2_t", (0.095, 0.24, 1.14), (0.072, 0.072, 0.068), m_tank, segs=16, rings=10),
        add_sphere("T2_b", (0.095, 0.24, 0.80), (0.072, 0.072, 0.062), m_tank, segs=16, rings=10),
        add_cylinder("T2_vs", (0.095, 0.24, 1.23), 0.019, 0.055, m_brass_dark, verts=12),
        add_cylinder("T2_vw", (0.095, 0.24, 1.26), 0.032, 0.016, m_brass_hi, verts=12),
        add_cylinder("T2_man", (0, 0.24, 1.215), 0.015, 0.19, m_brass_dark, verts=10, rot=(0, math.pi / 2, 0)),
    ]
    join_with_pivot("Gear_Tank2", t2_parts, torso_pivot, parent=torso_obj)
    # Gear_Tank3 & Gear_Tank4: Outer reserve deep-dive cylinders (tanks >= 3, >= 4)
    make_tank("Gear_Tank3", -0.072, 0.365, 0.96, 0.056, 0.28, m_brass, torso_obj)
    make_tank("Gear_Tank4", 0.072, 0.365, 0.96, 0.056, 0.28, m_brass, torso_obj)

    # --- Gear_Spear: Grapple Harpoon slung diagonally across the back ---
    spear_parts = [
        add_rounded_box("SpearStock", (-0.12, 0.34, 0.82), (0.065, 0.045, 0.20), m_white_stock, rot=(0, 0.52, 0), bevel_width=0.008),
        add_cylinder("SpearBarrel", (0.04, 0.35, 1.05), 0.016, 0.56, m_steel, verts=12, rot=(0, 0.52, 0)),
        add_cone("SpearTip", (0.20, 0.35, 1.32), 0.034, 0.004, 0.11, m_brass_hi, verts=12, rot=(0, 0.52, 0)),
    ]
    join_with_pivot("Gear_Spear", spear_parts, torso_pivot, parent=torso_obj)

    # --- Gear_Jar: Specimen Jar clipped to left hip belt ---
    jar_parts = [
        add_cylinder("JarGlass", (-0.255, -0.03, 0.67), 0.052, 0.11, m_jar_glass, verts=16),
        add_cylinder("JarLid", (-0.255, -0.03, 0.73), 0.056, 0.026, m_brass_hi, verts=16),
        add_cylinder("JarBase", (-0.255, -0.03, 0.612), 0.054, 0.018, m_brass_dark, verts=16),
    ]
    join_with_pivot("Gear_Jar", jar_parts, torso_pivot, parent=torso_obj)

    # --- Gear_Satchel: Expanded collector satchel on right hip ---
    satchel_parts = [
        add_rounded_box("SatchelBody", (0.255, 0.02, 0.675), (0.085, 0.115, 0.125), m_leather, bevel_width=0.014),
        add_rounded_box("SatchelClasp", (0.30, 0.02, 0.675), (0.016, 0.038, 0.038), m_brass_hi, bevel_width=0.005),
    ]
    join_with_pivot("Gear_Satchel", satchel_parts, torso_pivot, parent=torso_obj)

    # --- Gear_Flare: 3 red signal flares clipped to the front-right harness ---
    flare_parts = []
    for i in range(3):
        fx = 0.075 + i * 0.032
        flare_parts.append(add_cylinder(f"Flare_{i}", (fx, -0.195, 0.855), 0.013, 0.095, m_flare, verts=12))
        flare_parts.append(add_cylinder(f"FlareCap_{i}", (fx, -0.195, 0.905), 0.014, 0.014, m_brass_hi, verts=12))
    join_with_pivot("Gear_Flare", flare_parts, torso_pivot, parent=torso_obj)

    # --- Gear_Thruster1 & Gear_Thruster2: Hip jet thruster pods ---
    th1_parts = []
    for sx in (-0.245, 0.245):
        th1_parts.append(add_cylinder(f"Th1Body_{sx}", (sx, 0.14, 0.74), 0.048, 0.16, m_steel, verts=16, rot=(0.25, 0, 0)))
        th1_parts.append(add_cone(f"Th1Noz_{sx}", (sx, 0.165, 0.64), 0.056, 0.036, 0.07, m_brass, verts=16, rot=(0.25, 0, 0)))
        th1_parts.append(add_torus(f"Th1Glow_{sx}", (sx, 0.172, 0.61), 0.040, 0.010, m_lime, maj_seg=16, min_seg=8, rot=(0.25, 0, 0)))
    join_with_pivot("Gear_Thruster1", th1_parts, torso_pivot, parent=torso_obj)

    th2_parts = []
    for sx in (-0.265, 0.265):
        th2_parts.append(add_cylinder(f"Th2Body_{sx}", (sx, 0.16, 0.75), 0.062, 0.21, m_gunmetal, verts=18, rot=(0.22, 0, 0)))
        th2_parts.append(add_cone(f"Th2Noz_{sx}", (sx, 0.19, 0.625), 0.072, 0.046, 0.09, m_brass_hi, verts=18, rot=(0.22, 0, 0)))
        th2_parts.append(add_torus(f"Th2Glow_{sx}", (sx, 0.20, 0.585), 0.054, 0.013, m_lime, maj_seg=18, min_seg=8, rot=(0.22, 0, 0)))
    join_with_pivot("Gear_Thruster2", th2_parts, torso_pivot, parent=torso_obj)

    # --- Gear_PSuit1 & Gear_PSuit2: Pressure Suit bronze / abyssal armor ---
    ps1_parts = [
        add_sphere("PS1_PauldronL", (-0.24, 0.0, 1.075), (0.115, 0.110, 0.085), m_bronze_armor, segs=16, rings=10),
        add_sphere("PS1_PauldronR", (0.24, 0.0, 1.075), (0.115, 0.110, 0.085), m_bronze_armor, segs=16, rings=10),
        add_rounded_box("PS1_ChestPlate", (0, -0.175, 0.94), (0.23, 0.045, 0.16), m_bronze_armor, bevel_width=0.014),
    ]
    join_with_pivot("Gear_PSuit1", ps1_parts, torso_pivot, parent=torso_obj)

    ps2_parts = [
        add_sphere("PS2_PauldronL", (-0.255, 0.0, 1.08), (0.130, 0.122, 0.096), m_gunmetal, segs=16, rings=10),
        add_sphere("PS2_PauldronR", (0.255, 0.0, 1.08), (0.130, 0.122, 0.096), m_gunmetal, segs=16, rings=10),
        add_rounded_box("PS2_ChestPlate", (0, -0.182, 0.94), (0.25, 0.054, 0.18), m_gunmetal, bevel_width=0.015),
        add_torus("PS2_CollarRim", (0, 0, 1.155), 0.205, 0.024, m_brass_hi, maj_seg=22, min_seg=8),
    ]
    join_with_pivot("Gear_PSuit2", ps2_parts, torso_pivot, parent=torso_obj)

    # --- Gear_Resonator: Choir Brass Hoop + Glowing Cyan Crystal above pack ---
    res_parts = [
        add_torus("ResHoop", (0, 0.30, 1.42), 0.135, 0.020, m_brass_hi, maj_seg=24, min_seg=10, rot=(math.pi / 2, 0, 0)),
        add_sphere("ResCrystal", (0, 0.30, 1.42), (0.042, 0.042, 0.072), m_choir, segs=12, rings=8),
        add_cylinder("ResMount", (0, 0.28, 1.25), 0.016, 0.14, m_brass_dark, verts=10),
        add_rounded_box("ResFinL", (-0.14, 0.37, 1.46), (0.024, 0.14, 0.055), m_brass, rot=(0.25, 0, 0.35), bevel_width=0.006),
        add_rounded_box("ResFinR", (0.14, 0.37, 1.46), (0.024, 0.14, 0.055), m_brass, rot=(0.25, 0, -0.35), bevel_width=0.006),
    ]
    join_with_pivot("Gear_Resonator", res_parts, torso_pivot, parent=torso_obj)

    # --- Gear_Dash: Twin dorsal hydro-boost fins on the pack ---
    dash_parts = []
    for sx in (-0.155, 0.155):
        dash_parts.append(add_rounded_box(f"DashFin_{sx}", (sx, 0.34, 1.06), (0.024, 0.15, 0.22), m_brass_hi, rot=(0.35, 0, sx * 1.4), bevel_width=0.007))
    join_with_pivot("Gear_Dash", dash_parts, torso_pivot, parent=torso_obj)

    # --- Gear_Cowl: Streamlined brass hydro-cowl behind the helmet (parented to Head) ---
    cowl_parts = [
        add_sphere("CowlHood", (0, 0.125, 1.445), (0.248, 0.225, 0.225), m_brass_dark, segs=20, rings=14),
        add_rounded_box("CowlCrest", (0, 0.15, 1.62), (0.046, 0.22, 0.068), m_brass_hi, rot=(-0.22, 0, 0), bevel_width=0.012),
    ]
    join_with_pivot("Gear_Cowl", cowl_parts, head_pivot, parent=head_obj)

    # --- Gear_Visor: Hinged Echo Visor sonar rangefinder hood on brow (parented to Head) ---
    visor_parts = [
        add_torus("VisorHood", (0, -0.175, 1.485), 0.155, 0.024, m_brass_hi, maj_seg=22, min_seg=8, rot=(math.pi / 2 - 0.35, 0, 0), scale=(1.05, 0.55, 0.72)),
        add_rounded_box("VisorLens", (0, -0.225, 1.485), (0.22, 0.032, 0.052), m_visor_glass, rot=(0.25, 0, 0), bevel_width=0.009),
        add_sphere("VisorPip", (0.115, -0.235, 1.485), (0.018, 0.018, 0.018), m_lime, segs=10, rings=8),
    ]
    join_with_pivot("Gear_Visor", visor_parts, head_pivot, parent=head_obj)

    # --- Gear_Dart: Stun-dart launcher clipped to left forearm (parented to ArmL) ---
    dart_parts = [
        add_rounded_box("DartBody", (-0.425, -0.055, 0.73), (0.052, 0.062, 0.18), m_steel, rot=(0.2, 0.32, 0), bevel_width=0.008),
        add_cylinder("DartBarrel", (-0.46, -0.075, 0.62), 0.016, 0.12, m_brass_hi, verts=12, rot=(0.2, 0.32, 0)),
    ]
    join_with_pivot("Gear_Dart", dart_parts, (-0.255, 0.0, 1.05), parent=arm_objs["ArmL"])

    # --- Gear_Rivet1 & Gear_Rivet2: Rivet Driver RD-1 / RD-2 on right forearm (parented to ArmR) ---
    riv1_parts = [
        add_rounded_box("Rivet1Body", (0.435, -0.06, 0.72), (0.068, 0.078, 0.21), m_steel, rot=(0.2, -0.32, 0), bevel_width=0.010),
        add_cylinder("Rivet1Drum", (0.465, -0.095, 0.74), 0.044, 0.058, m_brass, verts=16, rot=(0, math.pi / 2, 0)),
        add_cylinder("Rivet1Barrel", (0.47, -0.08, 0.59), 0.022, 0.14, m_brass_hi, verts=12, rot=(0.2, -0.32, 0)),
        add_sphere("Rivet1Sight", (0.47, -0.115, 0.69), (0.016, 0.016, 0.016), m_lime, segs=10, rings=8),
    ]
    join_with_pivot("Gear_Rivet1", riv1_parts, (0.255, 0.0, 1.05), parent=arm_objs["ArmR"])

    riv2_parts = [
        add_rounded_box("Rivet2Body", (0.445, -0.065, 0.72), (0.084, 0.095, 0.25), m_gunmetal, rot=(0.2, -0.32, 0), bevel_width=0.012),
        add_cylinder("Rivet2Drum", (0.485, -0.105, 0.74), 0.056, 0.072, m_brass_hi, verts=18, rot=(0, math.pi / 2, 0)),
        add_cylinder("Rivet2BarrelA", (0.475, -0.095, 0.56), 0.020, 0.18, m_brass_hi, verts=12, rot=(0.2, -0.32, 0)),
        add_cylinder("Rivet2BarrelB", (0.495, -0.070, 0.56), 0.020, 0.18, m_brass_hi, verts=12, rot=(0.2, -0.32, 0)),
        add_sphere("Rivet2Sight", (0.485, -0.130, 0.68), (0.020, 0.020, 0.020), m_lime, segs=10, rings=8),
    ]
    join_with_pivot("Gear_Rivet2", riv2_parts, (0.255, 0.0, 1.05), parent=arm_objs["ArmR"])

    # --- Gear_BootsL / Gear_BootsR: Magnetic Boot Clamps (parented to LegL & LegR) ---
    for side_name, s in [("L", -1.0), ("R", 1.0)]:
        bp = [
            add_torus(f"MagClamp_{side_name}", (s * 0.134, 0.005, 0.15), 0.086, 0.020, m_gunmetal, maj_seg=18, min_seg=8),
            add_sphere(f"MagLed_{side_name}", (s * 0.134, -0.088, 0.15), (0.018, 0.018, 0.018), m_lamp, segs=10, rings=8),
        ]
        join_with_pivot(f"Gear_Boots{side_name}", bp, (s * 0.122, 0.0, 0.64), parent=leg_objs[f"Leg{side_name}"])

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
