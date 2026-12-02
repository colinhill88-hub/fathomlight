"""
Build an articulated, storybook-styled 3D Kestrel diver in Blender and export:
  - docs/art/kestrel3d.blend
  - src/art/kestrel/kestrel3d.glb

Run from the repository root:
  blender --background --python scripts/build_kestrel_blender.py

Coordinate convention (Blender Z-up, -Y front -> glTF Y-up, +Z front):
  - Character faces -Y (front) so glTF export faces +Z.
  - Separate articulated objects pivoted at anatomical joints:
      Torso, Head, ArmL, ArmR, LegL, LegR
    `src/actors/kestrel3d.ts` animates each limb live during swimming!
"""

import math
import os
import bpy
from mathutils import Vector, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BLEND_OUT = os.path.join(ROOT, "docs", "art", "kestrel3d.blend")
GLB_OUT = os.path.join(ROOT, "src", "art", "kestrel", "kestrel3d.glb")


def srgb_to_linear(hex_str: str):
    h = hex_str.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (r ** 2.2, g ** 2.2, b ** 2.2, 1.0)


def make_mat(name: str, hex_col: str, roughness=0.72, metallic=0.0, emissive_hex=None, emissive_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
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


def add_sphere(name, loc, scale, mat, segs=24, rings=16, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(obj)
    assign_mat(obj, mat)
    return obj


def add_cylinder(name, loc, radius, depth, mat, verts=22, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(obj)
    assign_mat(obj, mat)
    return obj


def add_cone(name, loc, r1, r2, depth, mat, verts=22, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(obj)
    assign_mat(obj, mat)
    return obj


def add_torus(name, loc, major_r, minor_r, mat, maj_seg=28, min_seg=12, rot=(0, 0, 0), scale=(1, 1, 1)):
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


def add_capsule(name, p1, p2, r1, r2, mat, segs=20):
    """Smooth tapered limb segment between two 3D points with rounded end caps."""
    v1 = Vector(p1)
    v2 = Vector(p2)
    diff = v2 - v1
    length = diff.length
    mid = (v1 + v2) * 0.5
    rot_q = Vector((0, 0, 1)).rotation_difference(diff.normalized())
    rot_e = rot_q.to_euler()
    parts = [
        add_cone(f"{name}_shaft", mid, r1, r2, length, mat, verts=segs, rot=rot_e),
        add_sphere(f"{name}_cap1", v1, (r1, r1, r1), mat, segs=segs, rings=10),
        add_sphere(f"{name}_cap2", v2, (r2, r2, r2), mat, segs=segs, rings=10),
    ]
    return parts


def add_rounded_box(name, loc, size, mat, rot=(0, 0, 0), bevel_width=0.015):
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


def join_with_pivot(name: str, objs, pivot):
    """Join a list of mesh objects into one named object whose origin sits at `pivot`."""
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
    return joined


def build_kestrel():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # Storybook Fathomlight material palette (tuned for our painterly WebGL2 shader)
    m_suit = make_mat("SuitCanvas", "#639E92", roughness=0.85, metallic=0.0)
    m_suit_dark = make_mat("SuitSeam", "#487B72", roughness=0.88, metallic=0.0)
    m_brass = make_mat("AntiqueBrass", "#B6934E", roughness=0.42, metallic=0.35)
    m_brass_hi = make_mat("PolishedBrass", "#D2B064", roughness=0.32, metallic=0.45)
    m_brass_dark = make_mat("PatinaBrass", "#7F6536", roughness=0.58, metallic=0.25)
    m_visor = make_mat("AmberVisor", "#F4BA52", roughness=0.22, metallic=0.0, emissive_hex="#E59B2E", emissive_strength=0.42)
    m_lamp = make_mat("LampBulb", "#FFF0B8", roughness=0.15, metallic=0.0, emissive_hex="#FFE28A", emissive_strength=0.75)
    m_leather = make_mat("StitchedLeather", "#854F30", roughness=0.78, metallic=0.0)
    m_glove = make_mat("TerracottaGlove", "#C96E42", roughness=0.62, metallic=0.0)
    m_tank = make_mat("YellowTank", "#DBB23C", roughness=0.46, metallic=0.18)
    m_boot = make_mat("BootLeather", "#6D5338", roughness=0.76, metallic=0.0)
    m_fin = make_mat("FlipperRubber", "#334F57", roughness=0.65, metallic=0.0)

    # =========================================================================
    # 1. TORSO (origin at chest center 0, 0, 0.86)
    # =========================================================================
    torso_parts = []
    # Main canvas chest & pelvis (soft rounded adventurer silhouette)
    torso_parts.append(add_sphere("Chest", (0, 0, 0.96), (0.255, 0.175, 0.235), m_suit, segs=26, rings=18))
    torso_parts.append(add_sphere("Waist", (0, 0, 0.78), (0.215, 0.155, 0.145), m_suit, segs=24, rings=14))
    torso_parts.append(add_sphere("Pelvis", (0, 0, 0.65), (0.225, 0.165, 0.135), m_suit, segs=24, rings=14))

    # Antique brass diving corselet (shoulder collar)
    torso_parts.append(add_cone("Corselet", (0, 0, 1.115), 0.255, 0.175, 0.125, m_brass, verts=28, scale=(1.02, 0.84, 1.0)))
    torso_parts.append(add_torus("NeckRing", (0, 0, 1.18), 0.162, 0.028, m_brass_hi, maj_seg=28, min_seg=12))
    # 8 rivets around the corselet rim
    for i in range(8):
        ang = (i / 8.0) * math.tau + math.pi / 8.0
        rx = math.cos(ang) * 0.235
        ry = math.sin(ang) * 0.192
        torso_parts.append(add_sphere(f"Rivet_{i}", (rx, ry, 1.075), (0.017, 0.017, 0.017), m_brass_hi, segs=10, rings=8))
    # Small oval front chest nameplate
    torso_parts.append(add_sphere("Nameplate", (0, -0.195, 1.095), (0.048, 0.014, 0.022), m_brass_dark, segs=14, rings=10))

    # Stitched leather harness (two vertical front straps + chest cross-strap + back straps)
    for sx in (-0.115, 0.115):
        torso_parts.append(add_rounded_box(f"StrapFront_{sx}", (sx, -0.162, 0.90), (0.042, 0.022, 0.30), m_leather, bevel_width=0.008))
        torso_parts.append(add_rounded_box(f"StrapBack_{sx}", (sx, 0.155, 0.90), (0.042, 0.022, 0.30), m_leather, bevel_width=0.008))
    torso_parts.append(add_rounded_box("ChestCrossStrap", (0, -0.174, 0.955), (0.26, 0.022, 0.040), m_leather, bevel_width=0.008))

    # Utility belt + brass buckle + 4 belt pouches
    torso_parts.append(add_torus("Belt", (0, 0, 0.74), 0.205, 0.032, m_leather, maj_seg=28, min_seg=10, scale=(1.08, 0.80, 1.15)))
    torso_parts.append(add_rounded_box("Buckle", (0, -0.184, 0.74), (0.072, 0.028, 0.068), m_brass_hi, bevel_width=0.010))
    for px, py, rotz in [(-0.14, -0.155, 0.35), (0.14, -0.155, -0.35), (-0.225, -0.02, 1.45), (0.225, -0.02, -1.45)]:
        torso_parts.append(add_rounded_box(f"Pouch_{px}", (px, py, 0.725), (0.068, 0.048, 0.082), m_leather, rot=(0, 0, rotz), bevel_width=0.012))

    # Twin yellow brass oxygen tanks on back (+Y)
    for sx in (-0.105, 0.105):
        torso_parts.append(add_cylinder(f"TankBody_{sx}", (sx, 0.245, 0.98), 0.074, 0.34, m_tank, verts=22))
        torso_parts.append(add_sphere(f"TankTop_{sx}", (sx, 0.245, 1.15), (0.074, 0.074, 0.072), m_tank, segs=20, rings=12))
        torso_parts.append(add_sphere(f"TankBot_{sx}", (sx, 0.245, 0.81), (0.074, 0.074, 0.064), m_tank, segs=20, rings=12))
        # Valve neck & brass knob
        torso_parts.append(add_cylinder(f"ValveStem_{sx}", (sx, 0.245, 1.24), 0.020, 0.06, m_brass_dark, verts=14))
        torso_parts.append(add_cylinder(f"ValveWheel_{sx}", (sx, 0.245, 1.275), 0.034, 0.018, m_brass_hi, verts=14))
    # Connecting manifold & tank bands
    torso_parts.append(add_cylinder("TankManifold", (0, 0.245, 1.225), 0.016, 0.21, m_brass_dark, verts=12, rot=(0, math.pi / 2, 0)))
    for bz in (0.89, 1.07):
        torso_parts.append(add_rounded_box(f"TankBand_{bz}", (0, 0.245, bz), (0.355, 0.165, 0.032), m_leather, bevel_width=0.008))

    join_with_pivot("Torso", torso_parts, (0.0, 0.0, 0.86))

    # =========================================================================
    # 2. HEAD — Vintage Riveted Brass Diving Helmet (origin at neck 0, 0, 1.18)
    # =========================================================================
    head_parts = []
    # Main rounded antique brass helmet dome
    head_parts.append(add_sphere("HelmetDome", (0, 0.0, 1.385), (0.228, 0.224, 0.232), m_brass, segs=30, rings=20))
    # Lower neck skirt connecting cleanly into the corselet
    head_parts.append(add_cylinder("HelmetNeck", (0, 0.0, 1.21), 0.155, 0.085, m_brass_dark, verts=24))

    # Front circular porthole bezel (facing -Y) + glowing amber-gold domed glass lens
    head_parts.append(add_torus("FrontBezel", (0, -0.205, 1.385), 0.118, 0.026, m_brass_hi, maj_seg=28, min_seg=12, rot=(math.pi / 2, 0, 0)))
    head_parts.append(add_sphere("AmberLens", (0, -0.195, 1.385), (0.108, 0.068, 0.108), m_visor, segs=24, rings=16))
    # 8 rivets around front porthole bezel
    for i in range(8):
        ang = (i / 8.0) * math.tau
        rx = math.cos(ang) * 0.122
        rz = 1.385 + math.sin(ang) * 0.122
        head_parts.append(add_sphere(f"BezelRivet_{i}", (rx, -0.228, rz), (0.011, 0.011, 0.011), m_brass_dark, segs=8, rings=6))
    # Side porthole hinge clasp
    head_parts.append(add_rounded_box("PortholeHinge", (0.132, -0.208, 1.385), (0.032, 0.032, 0.054), m_brass_dark, bevel_width=0.006))

    # Left & right side ear-viewports with crossbars
    for sx in (-1, 1):
        head_parts.append(add_torus(f"SideBezel_{sx}", (sx * 0.218, 0.0, 1.39), 0.062, 0.018, m_brass_hi, maj_seg=20, min_seg=10, rot=(0, math.pi / 2, 0)))
        head_parts.append(add_sphere(f"SideGlass_{sx}", (sx * 0.208, 0.0, 1.39), (0.032, 0.056, 0.056), m_visor, segs=16, rings=12))
        head_parts.append(add_cylinder(f"SideBarV_{sx}", (sx * 0.234, 0.0, 1.39), 0.008, 0.12, m_brass_dark, verts=8))
        head_parts.append(add_cylinder(f"SideBarH_{sx}", (sx * 0.234, 0.0, 1.39), 0.008, 0.12, m_brass_dark, verts=8, rot=(math.pi / 2, 0, 0)))

    # Top forehead brass lamp housing + glowing bulb
    head_parts.append(add_cylinder("TopLampBase", (0, -0.055, 1.615), 0.044, 0.075, m_brass_hi, verts=18, rot=(0.28, 0, 0)))
    head_parts.append(add_sphere("TopLampBulb", (0, -0.092, 1.622), (0.032, 0.022, 0.032), m_lamp, segs=14, rings=10))

    join_with_pivot("Head", head_parts, (0.0, 0.0, 1.18))

    # =========================================================================
    # 3. ARMS — ArmL & ArmR (pivoted at shoulders ±0.26, 0, 1.05)
    # =========================================================================
    for side_name, s in [("ArmL", -1.0), ("ArmR", 1.0)]:
        parts = []
        sh = (s * 0.255, 0.0, 1.05)
        el = (s * 0.355, -0.02, 0.85)
        wr = (s * 0.425, -0.055, 0.67)
        ha = (s * 0.465, -0.075, 0.56)

        parts.extend(add_capsule(f"{side_name}_Upper", sh, el, 0.088, 0.074, m_suit, segs=18))
        mid_fore = (s * 0.392, -0.038, 0.755)
        parts.extend(add_capsule(f"{side_name}_Fore", el, mid_fore, 0.072, 0.064, m_suit, segs=18))
        # Terracotta waterproof rubber gauntlet cuff & mitten hand (clean overlap, no z-fighting)
        parts.extend(add_capsule(f"{side_name}_Cuff", mid_fore, wr, 0.078, 0.066, m_glove, segs=18))
        parts.append(add_torus(f"{side_name}_CuffRim", mid_fore, 0.076, 0.015, m_glove, maj_seg=20, min_seg=8, rot=(0.15, s * 0.36, 0)))
        parts.append(add_sphere(f"{side_name}_Palm", ha, (0.060, 0.044, 0.072), m_glove, segs=16, rings=12, rot=(0, s * 0.22, 0)))
        # Sculpted thumb pointing gently inward/forward
        parts.extend(add_capsule(f"{side_name}_Thumb", (s * 0.43, -0.085, 0.60), (s * 0.395, -0.105, 0.545), 0.025, 0.019, m_glove, segs=12))
        join_with_pivot(side_name, parts, sh)

    # =========================================================================
    # 4. LEGS + BOOTS + SWIM FLIPPERS — LegL & LegR (pivoted at hips ±0.125, 0, 0.64)
    # =========================================================================
    for side_name, s in [("LegL", -1.0), ("LegR", 1.0)]:
        parts = []
        hip = (s * 0.125, 0.0, 0.64)
        knee = (s * 0.135, -0.01, 0.40)
        ankle = (s * 0.138, 0.005, 0.17)

        parts.extend(add_capsule(f"{side_name}_Thigh", hip, knee, 0.104, 0.086, m_suit, segs=20))
        parts.extend(add_capsule(f"{side_name}_Shin", knee, ankle, 0.082, 0.072, m_suit, segs=20))
        # Rounded brown leather knee pad
        parts.append(add_sphere(f"{side_name}_KneePad", (s * 0.135, -0.086, 0.40), (0.068, 0.034, 0.078), m_leather, segs=16, rings=12))
        parts.append(add_torus(f"{side_name}_KneeStrap", (s * 0.135, -0.005, 0.40), 0.084, 0.015, m_suit_dark, maj_seg=18, min_seg=8))

        # Sturdy brass-trimmed diving boot
        parts.append(add_cylinder(f"{side_name}_BootShaft", (s * 0.138, 0.005, 0.135), 0.078, 0.13, m_boot, verts=18))
        parts.append(add_torus(f"{side_name}_BootCuff", (s * 0.138, 0.005, 0.20), 0.078, 0.016, m_brass, maj_seg=20, min_seg=8))
        parts.append(add_sphere(f"{side_name}_BootFoot", (s * 0.138, -0.055, 0.065), (0.082, 0.118, 0.062), m_boot, segs=18, rings=12))
        parts.append(add_sphere(f"{side_name}_BrassToe", (s * 0.138, -0.115, 0.060), (0.070, 0.062, 0.050), m_brass, segs=16, rings=10))

        # Sleek vintage rubber swim flipper extending smoothly forward from the boot
        parts.append(add_rounded_box(
            f"{side_name}_Flipper",
            (s * 0.138, -0.225, 0.028),
            (0.155, 0.245, 0.024),
            m_fin,
            rot=(0.12, 0.0, 0.0),
            bevel_width=0.009,
        ))
        # Subtle brass flipper side ribs
        for rx in (-0.068, 0.068):
            parts.append(add_rounded_box(
                f"{side_name}_FinRib_{rx}",
                (s * 0.138 + rx, -0.215, 0.032),
                (0.018, 0.21, 0.028),
                m_brass_dark,
                rot=(0.12, 0.0, 0.0),
                bevel_width=0.006,
            ))

        join_with_pivot(side_name, parts, hip)

    # Save editable .blend file so Colin can inspect & tweak in Blender anytime
    os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    # Export clean binary glTF 2.0 (.glb) straight into Fathomlight
    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )

    total_tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"SUCCESS: Saved {BLEND_OUT} and {GLB_OUT} ({len(bpy.data.objects)} articulated parts, ~{total_tris} faces)")


if __name__ == "__main__":
    build_kestrel()
