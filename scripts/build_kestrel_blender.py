"""
SUPERSEDED (Dec 3, 2026) by scripts/build_kestrel_hd.py, which builds the skinned
model the game now loads. This script's output no longer matches the renderer in
src/actors/kestrel3d.ts; it is kept only for reference.

High-fidelity, articulated, textured 3D Kestrel diver built with Blender bmesh.

Upgrades over primitive-sphere modeling:
  1. Actual hand-painted storybook boy face cropped from `docs/art/kestrel_for_meshy.jpg`
     and UV-projected onto a smoothly contoured 3D face dome inside a real hollow
     open-cavity vintage brass diving helmet (zero stuck-on playdough spheres!).
  2. Procedurally painted 256x256 weathered textures packed directly into the GLB:
     - Weathered antique brass with bronze mottling & subtle verdigris patina
     - Heavy seafoam-teal diving canvas with woven cloth grain & watercolor wash
     - Distressed saddle leather with fine grain & warm edge highlights
     - Matte salt-worn terracotta rubber gloves
  3. Continuous multi-ring `bmesh` lofted anatomy (trim athletic diver proportions,
     sculpted fabric creases at elbows/knees/ankles, saddle-curved brass corselet,
     contoured knee pads, slim tapered 5-finger gloves, heeled anatomical boots,
     channeled scuba flippers, and crisply chamfered mechanical attachments).

Exports:
  - docs/art/kestrel3d.blend
  - src/art/kestrel/kestrel3d.glb

Run from the repository root:
  blender --background --python scripts/build_kestrel_blender.py
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, noise

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
REF_IMG = os.path.join(ROOT, "docs", "art", "kestrel_for_meshy.jpg")
BLEND_OUT = os.path.join(ROOT, "docs", "art", "kestrel3d.blend")
GLB_OUT = os.path.join(ROOT, "src", "art", "kestrel", "kestrel3d.glb")


def srgb_to_linear_rgb(r, g, b):
    return (r ** 2.2, g ** 2.2, b ** 2.2)


def hex_to_srgb(hex_str: str):
    h = hex_str.lstrip("#")
    return tuple(int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))


def hex_to_linear(hex_str: str):
    r, g, b = hex_to_srgb(hex_str)
    return (r ** 2.2, g ** 2.2, b ** 2.2, 1.0)


def clamp01(v: float) -> float:
    return 0.0 if v < 0.0 else (1.0 if v > 1.0 else v)


# =============================================================================
# 1. PAINTED TEXTURE GENERATORS (256x256 packed cleanly into GLB!)
# =============================================================================
def build_face_texture() -> bpy.types.Image:
    """Crop Kestrel's hand-painted face & hair directly from kestrel_for_meshy.jpg."""
    src = bpy.data.images.load(REF_IMG)
    sw, sh = src.size[0], src.size[1]
    spix = list(src.pixels)
    # Porthole opening in 896x1200 image: centered horizontally, ~81.6% from bottom
    cx = int(sw * 0.500)
    cy = int(sh * 0.816)  # Blender image y=0 is bottom!
    rad = int(sw * 0.097)
    out_sz = 256
    img = bpy.data.images.new("KestrelFaceTex", width=out_sz, height=out_sz, alpha=False)
    out = [0.0] * (out_sz * out_sz * 4)
    for y in range(out_sz):
        sy = clamp01((cy - rad + (y / (out_sz - 1)) * (2 * rad)) / (sh - 1)) * (sh - 1)
        iy = int(sy)
        for x in range(out_sz):
            sx = clamp01((cx - rad + (x / (out_sz - 1)) * (2 * rad)) / (sw - 1)) * (sw - 1)
            ix = int(sx)
            si = (iy * sw + ix) * 4
            di = (y * out_sz + x) * 4
            out[di] = spix[si]
            out[di + 1] = spix[si + 1]
            out[di + 2] = spix[si + 2]
            out[di + 3] = 1.0
    img.pixels.foreach_set(out)
    img.pack()
    bpy.data.images.remove(src)
    return img


def build_painted_texture(name: str, mode: str, size=256) -> bpy.types.Image:
    """Generate seamless hand-painted surface textures (brass patina, canvas weave, leather, rubber)."""
    img = bpy.data.images.new(name, width=size, height=size, alpha=False)
    pix = [0.0] * (size * size * 4)
    for y in range(size):
        v = y / size
        ang_y = v * math.tau
        for x in range(size):
            u = x / size
            ang_x = u * math.tau
            # Seamless 4D torus-mapped noise coordinates
            p1 = Vector((math.cos(ang_x) * 1.4, math.sin(ang_x) * 1.4, math.cos(ang_y) * 1.4 + math.sin(ang_y) * 0.7))
            p2 = Vector((math.cos(ang_x) * 3.6 + 5.1, math.sin(ang_x) * 3.6, math.sin(ang_y) * 3.6 + math.cos(ang_y) * 1.8))
            n_big = 0.5 + 0.5 * noise.noise(p1)
            n_med = 0.5 + 0.5 * noise.noise(p2)
            n_fine = 0.5 + 0.5 * noise.noise(p2 * 2.4 + Vector((2.3, 1.7, 4.1)))

            if mode == "brass":
                # Antique hammered brass: warm gold highlights, bronze mottling, subtle verdigris flecks
                mottle = n_big * 0.55 + n_med * 0.30 + n_fine * 0.15
                verd = max(0.0, (0.34 - n_med) * 2.2) * (1.0 - n_big * 0.5)
                r = 0.50 + mottle * 0.34 - verd * 0.24
                g = 0.40 + mottle * 0.28 + verd * 0.08
                b = 0.19 + mottle * 0.14 + verd * 0.14
            elif mode == "canvas":
                # Heavy seafoam-teal diving canvas with fine woven cloth grain & subtle salt-water shading
                weave = (math.sin(u * size * 0.95) * math.sin(v * size * 0.95)) * 0.028
                wash = (n_big * 0.65 + n_med * 0.35 - 0.5) * 0.14
                r = 0.34 + wash * 0.85 + weave
                g = 0.56 + wash * 0.95 + weave
                b = 0.51 + wash * 0.90 + weave
            elif mode == "leather":
                # Distressed saddle leather with subtle pebble grain & warm chestnut highlights
                grain = (n_fine - 0.5) * 0.09 + (n_big - 0.5) * 0.12
                r = 0.48 + grain
                g = 0.27 + grain * 0.72
                b = 0.15 + grain * 0.45
            elif mode == "glove":
                # Matte terracotta rubber with warm scuffs
                scuff = (n_big * 0.6 + n_med * 0.4 - 0.5) * 0.14 + (n_fine - 0.5) * 0.04
                r = 0.76 + scuff
                g = 0.41 + scuff * 0.75
                b = 0.24 + scuff * 0.55
            else:  # steel / gunmetal
                scuff = (n_big * 0.5 + n_med * 0.3 + n_fine * 0.2 - 0.5) * 0.14
                r = 0.26 + scuff
                g = 0.31 + scuff
                b = 0.35 + scuff

            i = (y * size + x) * 4
            pix[i] = clamp01(r)
            pix[i + 1] = clamp01(g)
            pix[i + 2] = clamp01(b)
            pix[i + 3] = 1.0
    img.pixels.foreach_set(pix)
    img.pack()
    return img


def make_tex_mat(name: str, image: bpy.types.Image, roughness=0.72, metallic=0.0, tint=None):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image
    if tint is not None:
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs[7].default_value = hex_to_linear(tint)
        nt.links.new(tex.outputs["Color"], mix.inputs[6])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    else:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def make_mat(name: str, hex_col: str, roughness=0.72, metallic=0.0, emissive_hex=None, emissive_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_to_linear(hex_col)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emissive_hex and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = hex_to_linear(emissive_hex)
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = emissive_strength
    return mat


# =============================================================================
# 2. BMESH LOFTING & SCULPTED GEOMETRY HELPERS (NO PLAYDOUGH BALLS!)
# =============================================================================
def finish_bmesh(name: str, bm: bmesh.types.BMesh, mat, auto_box_uv=True, recalc_normals=True):
    if recalc_normals:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.materials.append(mat)
    if auto_box_uv and not mesh.uv_layers:
        uv_layer = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            n = poly.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for li in poly.loop_indices:
                v = mesh.vertices[mesh.loops[li].vertex_index].co
                if az >= ax and az >= ay:
                    uv_layer.data[li].uv = (v.x * 1.8 + 0.5, v.y * 1.8 + 0.5)
                elif ay >= ax:
                    uv_layer.data[li].uv = (v.x * 1.8 + 0.5, v.z * 1.8 + 0.5)
                else:
                    uv_layer.data[li].uv = (v.y * 1.8 + 0.5, v.z * 1.8 + 0.5)
    return obj


def loft_tube(name: str, rings, mat, segs=24, cap_bot=True, cap_top=True, joint_folds=()):
    """
    Build one seamless, sculpted, UV-mapped quad tube from cross-section rings:
      rings = [(cx, cy, cz, rx, ry, rot_y), ...]
    Fabric stays calm between joints; `joint_folds` is a list of
    `(v_pos, width, depth, tilt)` tuples adding broad, deliberate cloth folds
    ONLY where the suit compresses at joints!
    """
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    ring_verts = []
    for ri, (cx, cy, cz, rx, ry, roty) in enumerate(rings):
        row = []
        v_coord = ri / max(1, len(rings) - 1)
        cy_rot = math.cos(roty)
        sy_rot = math.sin(roty)
        for si in range(segs):
            ang = (si / segs) * math.tau
            # Broad, calm joint compression pleats only at specified joint_folds
            fold_r = 1.0
            fold_z = 0.0
            for v0, fw, famp, ftilt in joint_folds:
                # Asymmetric diagonal crease wrapping naturally around the joint
                v_shift = v_coord - (v0 + ftilt * math.sin(ang))
                g = math.exp(-((v_shift / fw) ** 2))
                # Ridge + trough profile for authentic pinched cloth fold
                fold_r += famp * g * (0.75 + 0.25 * math.cos(ang * 2.0))
                fold_z -= famp * 0.22 * g * (v_shift / fw)
            lx = math.cos(ang) * rx * fold_r
            ly = math.sin(ang) * ry * fold_r
            wx = cx + lx * cy_rot
            wy = cy + ly
            wz = cz - lx * sy_rot + fold_z
            row.append(bm.verts.new((wx, wy, wz)))
        ring_verts.append(row)

    for ri in range(len(ring_verts) - 1):
        r0 = ring_verts[ri]
        r1 = ring_verts[ri + 1]
        v0 = ri / max(1, len(ring_verts) - 1)
        v1 = (ri + 1) / max(1, len(ring_verts) - 1)
        for si in range(segs):
            sn = (si + 1) % segs
            f = bm.faces.new((r0[si], r0[sn], r1[sn], r1[si]))
            u0, u1 = si / segs, (si + 1) / segs
            f.loops[0][uv_layer].uv = (u0, v0)
            f.loops[1][uv_layer].uv = (u1, v0)
            f.loops[2][uv_layer].uv = (u1, v1)
            f.loops[3][uv_layer].uv = (u0, v1)

    if cap_bot:
        c0 = rings[0]
        vc = bm.verts.new((c0[0], c0[1], c0[2]))
        for si in range(segs):
            sn = (si + 1) % segs
            f = bm.faces.new((ring_verts[0][sn], ring_verts[0][si], vc))
            for lp in f.loops:
                lp[uv_layer].uv = (0.5, 0.0)
    if cap_top:
        ct = rings[-1]
        vc = bm.verts.new((ct[0], ct[1], ct[2]))
        for si in range(segs):
            sn = (si + 1) % segs
            f = bm.faces.new((ring_verts[-1][si], ring_verts[-1][sn], vc))
            for lp in f.loops:
                lp[uv_layer].uv = (0.5, 1.0)

    return finish_bmesh(name, bm, mat, auto_box_uv=False)


def build_conforming_strap(name: str, pts, width: float, thick: float, mat):
    """
    Build a flat, beveled webbing/leather strap whose inner face lies flush
    along the 3D spine `pts = [(x, y, z, nx, ny, nz), ...]` where `(nx,ny,nz)` is
    the outward surface normal at each station. Zero floating boxes!
    """
    bm = bmesh.new()
    rings = []
    hw = width * 0.5
    ht = thick
    for i, (px, py, pz, nx, ny, nz) in enumerate(pts):
        p = Vector((px, py, pz))
        n = Vector((nx, ny, nz)).normalized()
        if i == 0:
            t = (Vector(pts[1][:3]) - p).normalized()
        elif i == len(pts) - 1:
            t = (p - Vector(pts[i - 1][:3])).normalized()
        else:
            t = (Vector(pts[i + 1][:3]) - Vector(pts[i - 1][:3])).normalized()
        side = t.cross(n).normalized()
        # 4-vertex flat strap cross-section (inner-left, inner-right, outer-right, outer-left)
        v0 = bm.verts.new(p - side * hw)
        v1 = bm.verts.new(p + side * hw)
        v2 = bm.verts.new(p + side * (hw * 0.94) + n * ht)
        v3 = bm.verts.new(p - side * (hw * 0.94) + n * ht)
        rings.append((v0, v1, v2, v3))

    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((a[k], a[kn], b[kn], b[k]))
    bm.faces.new((rings[0][3], rings[0][2], rings[0][1], rings[0][0]))
    bm.faces.new((rings[-1][0], rings[-1][1], rings[-1][2], rings[-1][3]))
    return finish_bmesh(name, bm, mat, auto_box_uv=True)


def build_wrapped_band(name: str, cx, cy, cz, rx, ry, height, thick, mat, segs=32, z_dip=0.0):
    """True flat leather belt/strap band wrapped tightly around an elliptical limb or waist."""
    bm = bmesh.new()
    hh = height * 0.5
    in_b, in_t, out_b, out_t = [], [], [], []
    for si in range(segs):
        ang = (si / segs) * math.tau
        ca, sa = math.cos(ang), math.sin(ang)
        z = cz + z_dip * (sa * sa)
        ix, iy = cx + ca * rx, cy + sa * ry
        ox, oy = cx + ca * (rx + thick), cy + sa * (ry + thick)
        in_b.append(bm.verts.new((ix, iy, z - hh)))
        in_t.append(bm.verts.new((ix, iy, z + hh)))
        out_b.append(bm.verts.new((ox, oy, z - hh * 0.92)))
        out_t.append(bm.verts.new((ox, oy, z + hh * 0.92)))
    for si in range(segs):
        sn = (si + 1) % segs
        bm.faces.new((out_b[si], out_b[sn], out_t[sn], out_t[si]))  # outer face
        bm.faces.new((in_t[si], in_t[sn], in_b[sn], in_b[si]))      # inner face
        bm.faces.new((out_t[si], out_t[sn], in_t[sn], in_t[si]))    # top edge
        bm.faces.new((in_b[si], in_b[sn], out_b[sn], out_b[si]))    # bottom edge
    return finish_bmesh(name, bm, mat, auto_box_uv=True)


def build_open_buckle(name: str, loc, w: float, h: float, bar: float, depth: float, mat, rot=(0, 0, 0), with_prong=True):
    """
    True hollow open-center rectangular brass buckle frame (4 separate bars + optional center prong)
    so webbing visibly passes straight through the open center!
    """
    parts = [
        add_chamfer_box(f"{name}_top", (0, 0, h * 0.5 - bar * 0.5), (w, depth, bar), mat, bevel_width=bar * 0.22),
        add_chamfer_box(f"{name}_bot", (0, 0, -h * 0.5 + bar * 0.5), (w, depth, bar), mat, bevel_width=bar * 0.22),
        add_chamfer_box(f"{name}_lft", (-w * 0.5 + bar * 0.5, 0, 0), (bar, depth, h), mat, bevel_width=bar * 0.22),
        add_chamfer_box(f"{name}_rgt", (w * 0.5 - bar * 0.5, 0, 0), (bar, depth, h), mat, bevel_width=bar * 0.22),
    ]
    if with_prong:
        parts.append(add_cylinder(f"{name}_bar", (-w * 0.14, 0.002, 0), bar * 0.36, h - bar, mat, verts=8))
        parts.append(add_cylinder(f"{name}_pin", (w * 0.08, -depth * 0.35, 0), bar * 0.32, w * 0.52, mat, verts=8, rot=(0, math.pi / 2, 0)))
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name
    obj.location = loc
    obj.rotation_euler = rot
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def build_rimmed_knee_pad(name: str, center, rx, rz, curve_depth, thick, mat_pad, mat_rim):
    """Curved leather knee pad hugging the leg with a distinct shallow stitched perimeter rim!"""
    pad = build_curved_pad(f"{name}_core", center, rx, rz, curve_depth, thick, mat_pad)
    # Build a crisp shallow rim border wrapping the exact perimeter of the curved pad
    bm = bmesh.new()
    segs = 28
    r_w = 0.009
    r_h = 0.007
    cx, cy, cz = center
    ring_in, ring_out, ring_top_in, ring_top_out = [], [], [], []
    for si in range(segs):
        ang = (si / segs) * math.tau
        ca, sa = math.cos(ang), math.sin(ang)
        # Soft rounded-rect / shield silhouette matching Tripo's knee pad!
        sr = (abs(ca) ** 2.6 + abs(sa) ** 2.6) ** (-1.0 / 2.6)
        tx, tz = ca * sr, sa * sr
        for rr, arr_b, arr_t in [(0.86, ring_in, ring_top_in), (1.03, ring_out, ring_top_out)]:
            px = cx + tx * rx * rr
            pz = cz + tz * rz * rr
            py = cy + ((tx * rr) ** 2 * 0.85 + (tz * rr) ** 2 * 0.25) * curve_depth
            arr_b.append(bm.verts.new((px, py + thick * 0.3, pz)))
            arr_t.append(bm.verts.new((px, py - r_h, pz)))
    for si in range(segs):
        sn = (si + 1) % segs
        bm.faces.new((ring_top_in[si], ring_top_out[si], ring_top_out[sn], ring_top_in[sn]))
        bm.faces.new((ring_out[si], ring_top_out[si], ring_top_out[sn], ring_out[sn]))
        bm.faces.new((ring_top_in[si], ring_in[si], ring_in[sn], ring_top_in[sn]))
    rim = finish_bmesh(f"{name}_rim", bm, mat_rim, auto_box_uv=True)
    return [pad, rim]


def build_walled_cuff(name: str, rings_outer, wall_thick: float, mat_outer, mat_lip):
    """Hollow flared rubber gauntlet cuff with real visible wall thickness and crisp beveled lip."""
    bm = bmesh.new()
    segs = 22
    o_rings, i_rings = [], []
    for cx, cy, cz, rx, ry, roty in rings_outer:
        cy_r, sy_r = math.cos(roty), math.sin(roty)
        orow, irow = [], []
        for si in range(segs):
            ang = (si / segs) * math.tau
            ca, sa = math.cos(ang), math.sin(ang)
            olx, oly = ca * rx, sa * ry
            ilx, ily = ca * max(0.01, rx - wall_thick), sa * max(0.01, ry - wall_thick)
            orow.append(bm.verts.new((cx + olx * cy_r, cy + oly, cz - olx * sy_r)))
            irow.append(bm.verts.new((cx + ilx * cy_r, cy + ily, cz - ilx * sy_r)))
        o_rings.append(orow)
        i_rings.append(irow)
    for ri in range(len(o_rings) - 1):
        for si in range(segs):
            sn = (si + 1) % segs
            bm.faces.new((o_rings[ri][si], o_rings[ri][sn], o_rings[ri + 1][sn], o_rings[ri + 1][si]))
            bm.faces.new((i_rings[ri][sn], i_rings[ri][si], i_rings[ri + 1][si], i_rings[ri + 1][sn]))
    # Crisp flat beveled lip at the top opening of the gauntlet cuff!
    for si in range(segs):
        sn = (si + 1) % segs
        bm.faces.new((o_rings[0][sn], o_rings[0][si], i_rings[0][si], i_rings[0][sn]))
        bm.faces.new((o_rings[-1][si], o_rings[-1][sn], i_rings[-1][sn], i_rings[-1][si]))
    cuff = finish_bmesh(name, bm, mat_outer, auto_box_uv=True)
    return [cuff]


def build_hollow_helmet_shell(name: str, center, radius, hole_angle_rad, mat, segs=32, rings=18):
    """
    Lathe-revolved antique brass diving helmet shell with a REAL open circular front porthole
    cutout facing -Y (plus solid inner wall thickness so there is zero clipping!).
    """
    bm = bmesh.new()
    cx, cy, cz = center
    # Sweep phi from hole_angle_rad (front porthole rim) around the dome to PI (back pole)
    outer_rings = []
    inner_rings = []
    thick = 0.022
    for ri in range(rings + 1):
        t = ri / rings
        phi = hole_angle_rad + t * (math.pi - 0.04 - hole_angle_rad)
        sinp = math.sin(phi)
        cosp = math.cos(phi)
        orow = []
        irow = []
        for si in range(segs):
            theta = (si / segs) * math.tau
            # Front is -Y, so axis of revolution is along -Y!
            dx = sinp * math.cos(theta)
            dz = sinp * math.sin(theta) * 1.04  # slightly tall heroic dome
            dy = -cosp
            orow.append(bm.verts.new((cx + dx * radius, cy + dy * radius * 0.96, cz + dz * radius)))
            r_in = radius - thick
            irow.append(bm.verts.new((cx + dx * r_in, cy + dy * r_in * 0.96, cz + dz * r_in)))
        outer_rings.append(orow)
        inner_rings.append(irow)

    for ri in range(rings):
        for si in range(segs):
            sn = (si + 1) % segs
            bm.faces.new((outer_rings[ri][si], outer_rings[ri][sn], outer_rings[ri + 1][sn], outer_rings[ri + 1][si]))
            bm.faces.new((inner_rings[ri][sn], inner_rings[ri][si], inner_rings[ri + 1][si], inner_rings[ri + 1][sn]))

    # Bridge the front porthole rim cleanly between outer & inner walls
    for si in range(segs):
        sn = (si + 1) % segs
        bm.faces.new((outer_rings[0][sn], outer_rings[0][si], inner_rings[0][si], inner_rings[0][sn]))

    # Cap back pole
    v_back_out = bm.verts.new((cx, cy + radius * 0.96, cz))
    v_back_in = bm.verts.new((cx, cy + (radius - thick) * 0.96, cz))
    for si in range(segs):
        sn = (si + 1) % segs
        bm.faces.new((outer_rings[-1][si], outer_rings[-1][sn], v_back_out))
        bm.faces.new((inner_rings[-1][sn], inner_rings[-1][si], v_back_in))

    return finish_bmesh(name, bm, mat, auto_box_uv=True)


def build_sculpted_face_mesh(name: str, center, radius, mat):
    """
    Smoothly contoured 3D boy face dome (subtle nose bridge, cheek volume, brow curve)
    planar-UV-mapped cleanly to Kestrel's hand-painted illustration from kestrel_for_meshy.jpg!
    """
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    cx, cy, cz = center
    rings = 14
    segs = 28
    v_center = bm.verts.new((cx, cy - radius * 0.42, cz))
    ring_verts = []
    for ri in range(1, rings + 1):
        t = ri / rings  # 0 at nose/center -> 1 at outer rim
        r = t * radius
        row = []
        for si in range(segs):
            ang = (si / segs) * math.tau
            nx = math.cos(ang) * t  # -1..1
            nz = math.sin(ang) * t  # -1..1
            # Gentle spherical head depth + subtle sculpted cheek & nose contour!
            dome_y = math.sqrt(max(0.0, 1.0 - min(0.98, t * t))) * radius * 0.40
            nose = math.exp(-((nx * 5.2) ** 2 + ((nz + 0.08) * 5.5) ** 2)) * 0.016
            cheeks = (
                math.exp(-(((nx - 0.36) * 3.4) ** 2 + ((nz + 0.18) * 3.4) ** 2))
                + math.exp(-(((nx + 0.36) * 3.4) ** 2 + ((nz + 0.18) * 3.4) ** 2))
            ) * 0.008
            brow = math.exp(-((nx * 1.8) ** 2 + ((nz - 0.48) * 4.0) ** 2)) * 0.008
            wx = cx + math.cos(ang) * r
            wz = cz + math.sin(ang) * r
            wy = cy - (dome_y + nose + cheeks + brow)
            row.append(bm.verts.new((wx, wy, wz)))
        ring_verts.append(row)

    def uv_for(v):
        u = clamp01(0.5 + (v.co.x - cx) / (radius * 2.02))
        vv = clamp01(0.5 + (v.co.z - cz) / (radius * 2.02))
        return (u, vv)

    # Center fan
    for si in range(segs):
        sn = (si + 1) % segs
        f = bm.faces.new((v_center, ring_verts[0][si], ring_verts[0][sn]))
        for lp in f.loops:
            lp[uv_layer].uv = uv_for(lp.vert)
    # Concentric quad rings
    for ri in range(len(ring_verts) - 1):
        for si in range(segs):
            sn = (si + 1) % segs
            f = bm.faces.new((ring_verts[ri][si], ring_verts[ri + 1][si], ring_verts[ri + 1][sn], ring_verts[ri][sn]))
            for lp in f.loops:
                lp[uv_layer].uv = uv_for(lp.vert)

    return finish_bmesh(name, bm, mat, auto_box_uv=False, recalc_normals=False)


def build_saddle_corselet(name: str, mat):
    """Contoured saddle-shaped vintage brass breastplate hugging chest, shoulders, & back."""
    bm = bmesh.new()
    segs = 28
    # 4 vertical rings from bottom scalloped rim up to the neck flange
    profiles = [
        (1.035, 0.245, 0.188, -0.048),  # bottom rim dips down front & back!
        (1.075, 0.232, 0.180, -0.032),
        (1.130, 0.185, 0.165, -0.010),
        (1.175, 0.162, 0.158, 0.000),
    ]
    rings = []
    for z0, rx, ry, dip in profiles:
        row = []
        for si in range(segs):
            ang = (si / segs) * math.tau
            x = math.cos(ang) * rx
            y = math.sin(ang) * ry
            # Dip smoothly in front (-Y) and back (+Y), rise cleanly over shoulders (±X)
            z = z0 + dip * (math.sin(ang) ** 2)
            row.append(bm.verts.new((x, y, z)))
        rings.append(row)
    for ri in range(len(rings) - 1):
        for si in range(segs):
            sn = (si + 1) % segs
            bm.faces.new((rings[ri][si], rings[ri][sn], rings[ri + 1][sn], rings[ri + 1][si]))
    obj = finish_bmesh(name, bm, mat, auto_box_uv=True)
    sol = obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.016
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier="Solidify")
    return obj


def build_curved_pad(name: str, center, rx, rz, curve_depth, thick, mat, rot=(0, 0, 0)):
    """Curved contoured protective shell (knee pad, chest plate) that hugs limbs instead of sticking out like a ball."""
    bm = bmesh.new()
    nx, nz = 8, 8
    grid = []
    for iz in range(nz + 1):
        tz = (iz / nz) * 2.0 - 1.0
        row = []
        for ix in range(nx + 1):
            tx = (ix / nx) * 2.0 - 1.0
            # Soft superellipse outline
            r2 = tx * tx + tz * tz
            shrink = 1.0 / max(1.0, math.sqrt(r2)) if r2 > 1.0 else 1.0
            px = tx * shrink * rx
            pz = tz * shrink * rz
            # Wrap back around limb horizontally & slightly vertically
            py = (tx * tx * 0.85 + tz * tz * 0.25) * curve_depth
            row.append(bm.verts.new((px, py, pz)))
        grid.append(row)
    for iz in range(nz):
        for ix in range(nx):
            bm.faces.new((grid[iz][ix], grid[iz][ix + 1], grid[iz + 1][ix + 1], grid[iz + 1][ix]))
    obj = finish_bmesh(name, bm, mat, auto_box_uv=True)
    obj.location = center
    obj.rotation_euler = rot
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    sol = obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = thick
    bpy.ops.object.modifier_apply(modifier="Solidify")
    return obj


def add_cylinder(name, loc, radius, depth, mat, verts=16, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.materials.append(mat)
    return obj


def add_cone(name, loc, r1, r2, depth, mat, verts=16, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.materials.append(mat)
    return obj


def add_torus(name, loc, major_r, minor_r, mat, maj_seg=24, min_seg=10, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_r, minor_radius=minor_r,
        major_segments=maj_seg, minor_segments=min_seg,
        location=loc, rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.materials.append(mat)
    return obj


def add_sphere(name, loc, scale, mat, segs=16, rings=10, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.materials.append(mat)
    return obj


def add_chamfer_box(name, loc, size, mat, rot=(0, 0, 0), bevel_width=0.005):
    """Crisp machined beveled box (NOT a puffy playdough pillow!)."""
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bev = obj.modifiers.new(name="Bevel", type="BEVEL")
    bev.width = bevel_width
    bev.segments = 2
    bpy.ops.object.modifier_apply(modifier="Bevel")
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.materials.append(mat)
    return obj


def add_capsule(name, p1, p2, r1, r2, mat, segs=12):
    v1, v2 = Vector(p1), Vector(p2)
    diff = v2 - v1
    mid = (v1 + v2) * 0.5
    rot_e = Vector((0, 0, 1)).rotation_difference(diff.normalized()).to_euler()
    return [
        add_cone(f"{name}_s", mid, r1, r2, diff.length, mat, verts=segs, rot=rot_e),
        add_sphere(f"{name}_1", v1, (r1, r1, r1), mat, segs=segs, rings=7),
        add_sphere(f"{name}_2", v2, (r2, r2, r2), mat, segs=segs, rings=7),
    ]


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


# =============================================================================
# 3. BUILD HIGH-FIDELITY KESTREL
# =============================================================================
def build_kestrel():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # Generate & pack our 5 painted storybook textures!
    img_face = build_face_texture()
    img_brass = build_painted_texture("BrassPatinaTex", "brass", 256)
    img_canvas = build_painted_texture("CanvasWeaveTex", "canvas", 256)
    img_leather = build_painted_texture("LeatherGrainTex", "leather", 256)
    img_glove = build_painted_texture("GloveRubberTex", "glove", 256)
    img_steel = build_painted_texture("SteelWeatheredTex", "steel", 256)

    # Rich textured PBR materials
    m_face = make_tex_mat("KestrelFaceMat", img_face, roughness=0.72, metallic=0.0)
    m_suit = make_tex_mat("SuitCanvas", img_canvas, roughness=0.86, metallic=0.0)
    m_suit_fold = make_tex_mat("SuitFold", img_canvas, roughness=0.90, metallic=0.0, tint="#B8C8C4")
    m_brass = make_tex_mat("AntiqueBrass", img_brass, roughness=0.40, metallic=0.38)
    m_brass_hi = make_tex_mat("PolishedBrass", img_brass, roughness=0.28, metallic=0.48, tint="#FFF0C8")
    m_brass_dark = make_tex_mat("PatinaBrass", img_brass, roughness=0.58, metallic=0.28, tint="#948266")
    m_leather = make_tex_mat("StitchedLeather", img_leather, roughness=0.78, metallic=0.0)
    m_leather_dk = make_tex_mat("DarkLeather", img_leather, roughness=0.84, metallic=0.0, tint="#A89080")
    m_glove = make_tex_mat("TerracottaGlove", img_glove, roughness=0.64, metallic=0.0)
    m_glove_cuff = make_tex_mat("GloveCuff", img_glove, roughness=0.70, metallic=0.0, tint="#D4B09A")
    m_boot = make_tex_mat("BootLeather", img_leather, roughness=0.78, metallic=0.0, tint="#C2B098")
    m_steel = make_tex_mat("DiveSteel", img_steel, roughness=0.42, metallic=0.44)
    m_gunmetal = make_tex_mat("AbyssGunmetal", img_steel, roughness=0.36, metallic=0.54, tint="#8C96A0")
    m_bronze_armor = make_tex_mat("BronzeArmor", img_brass, roughness=0.36, metallic=0.46, tint="#D2AE82")
    m_tank = make_tex_mat("YellowTank", img_brass, roughness=0.42, metallic=0.22, tint="#FFF29A")
    m_tank_pony = make_tex_mat("PonyTank", img_steel, roughness=0.40, metallic=0.34, tint="#DAE4EA")

    # Specialty accents & emissives
    m_interior = make_mat("HelmetInterior", "#1E1713", roughness=0.94)
    m_hose = make_mat("RubberHose", "#2B3538", roughness=0.76)
    m_fin = make_mat("FlipperRubber", "#2A464E", roughness=0.62)
    m_white_stock = make_mat("HarpoonStock", "#D9DFE3", roughness=0.54)
    m_flare = make_mat("FlareRed", "#C84232", roughness=0.54)
    m_lamp = make_mat("LampBulb", "#FFF0B8", roughness=0.14, emissive_hex="#FFE28A", emissive_strength=0.85)
    m_lime = make_mat("LimeSight", "#B8F03E", roughness=0.20, emissive_hex="#A8EA32", emissive_strength=0.68)
    m_visor_glass = make_mat("EchoVisorGlass", "#2F5C3F", roughness=0.18, emissive_hex="#68B872", emissive_strength=0.30)
    m_jar_glass = make_mat("JarGlass", "#A9DCE2", roughness=0.18, emissive_hex="#68B8C2", emissive_strength=0.24)
    m_choir = make_mat("ChoirCrystal", "#72EEFF", roughness=0.14, emissive_hex="#6AE8FF", emissive_strength=0.90)

    # =========================================================================
    # 1. TORSO — Sculpted Suit, Calm Chest, Joint Folds above Belt, & Fitted Harness
    # =========================================================================
    torso_pivot = (0.0, 0.0, 0.86)
    torso_parts = []
    # 12-ring athletic torso: distinct hip taper, pinched waist, calm chest, smooth shoulder slope
    torso_rings = [
        (0, 0.000, 0.56, 0.118, 0.098, 0.0),   # tailored crotch/pelvis base
        (0, 0.000, 0.61, 0.178, 0.130, 0.0),   # hip contour
        (0, 0.000, 0.67, 0.196, 0.140, 0.0),   # hip flare
        (0, -0.003, 0.72, 0.184, 0.134, 0.0),  # under-belt waist
        (0, -0.005, 0.75, 0.176, 0.129, 0.0),  # belted waist pinch
        (0, -0.006, 0.79, 0.186, 0.136, 0.0),  # subtle blouse fold above belt
        (0, -0.008, 0.85, 0.204, 0.146, 0.0),
        (0, -0.010, 0.92, 0.222, 0.154, 0.0),  # calm tailored chest
        (0, -0.009, 0.99, 0.232, 0.155, 0.0),  # chest/shoulder fullness
        (0, -0.004, 1.05, 0.226, 0.150, 0.0),
        (0, 0.000, 1.10, 0.194, 0.144, 0.0),
        (0, 0.000, 1.15, 0.156, 0.140, 0.0),
    ]
    # Broad cloth folds ONLY right where the fabric compresses above the belt; calm chest & hips!
    torso_parts.append(loft_tube(
        "SuitTorso", torso_rings, m_suit, segs=28,
        joint_folds=[(0.41, 0.048, 0.032, 0.02), (0.34, 0.040, -0.022, -0.02)],
    ))

    # Helper to compute exact front/back torso surface Y at (x, z) so straps & placket lie DEAD FLAT!
    def torso_surface_y(x, z, side_sign):
        for i in range(len(torso_rings) - 1):
            r0, r1 = torso_rings[i], torso_rings[i + 1]
            if r0[2] <= z <= r1[2]:
                t = (z - r0[2]) / max(1e-5, r1[2] - r0[2])
                cy = r0[1] + (r1[1] - r0[1]) * t
                rx = r0[3] + (r1[3] - r0[3]) * t
                ry = r0[4] + (r1[4] - r0[4]) * t
                u = max(-0.92, min(0.92, x / max(0.05, rx)))
                return cy + side_sign * ry * math.sqrt(max(0.04, 1.0 - u * u))
        return side_sign * 0.14

    # Crisp body-conforming center zipper placket & chest pocket (lies 100% flush on chest & waist!)
    placket_pts = [(0.0, torso_surface_y(0.0, z, -1.0), z, 0.0, -1.0, 0.0) for z in (1.03, 0.97, 0.91, 0.85, 0.80, 0.76)]
    torso_parts.append(build_conforming_strap("FrontPlacket", placket_pts, 0.026, 0.006, m_suit_fold))
    y_pock = torso_surface_y(-0.056, 0.87, -1.0)
    torso_parts.append(add_chamfer_box("ChestPocket", (-0.056, y_pock - 0.004, 0.87), (0.044, 0.010, 0.050), m_suit_fold, rot=(0, 0, -0.18), bevel_width=0.003))
    torso_parts.append(add_chamfer_box("ChestPocketFlap", (-0.056, y_pock - 0.008, 0.892), (0.048, 0.012, 0.014), m_leather_dk, rot=(0, 0, -0.18), bevel_width=0.003))

    # Saddle-curved vintage brass corselet breastplate + neck flange + flush rivets + chest regulator
    torso_parts.append(build_saddle_corselet("Corselet", m_brass))
    torso_parts.append(add_torus("NeckFlange", (0, 0, 1.182), 0.160, 0.022, m_brass_hi, maj_seg=26, min_seg=10))
    torso_parts.append(add_torus("NeckCollarBot", (0, 0, 1.158), 0.172, 0.012, m_brass_dark, maj_seg=24, min_seg=8))
    for i in range(10):
        ang = (i / 10.0) * math.tau + math.pi / 10.0
        rz = 1.055 - 0.042 * (math.sin(ang) ** 2)
        torso_parts.append(add_cylinder(
            f"CorseletBolt_{i}",
            (math.cos(ang) * 0.236, math.sin(ang) * 0.184, rz),
            0.011, 0.012, m_brass_hi, verts=8,
            rot=(math.pi / 2 * math.sin(ang), -math.pi / 2 * math.cos(ang), 0),
        ))
    torso_parts.append(add_chamfer_box("Nameplate", (0, -0.188, 1.072), (0.072, 0.014, 0.028), m_brass_dark, bevel_width=0.006))
    for sx in (-0.064, 0.064):
        torso_parts.append(add_cylinder(f"CollarStud_{sx}", (sx, -0.176, 1.106), 0.014, 0.022, m_brass_hi, verts=12, rot=(math.pi / 2 - 0.25, 0, 0)))

    # Coiled breathing hose looping from back manifold over left shoulder to brass chest regulator
    torso_parts.append(add_cylinder("RegPort", (0.072, -0.160, 0.99), 0.024, 0.018, m_brass_hi, verts=14, rot=(math.pi / 2, 0, 0)))
    hose_pts = [
        (0.072, -0.164, 1.00), (0.140, -0.155, 1.065), (0.188, -0.090, 1.128),
        (0.198, 0.020, 1.148), (0.168, 0.135, 1.138), (0.112, 0.195, 1.115),
    ]
    for i in range(len(hose_pts) - 1):
        torso_parts.extend(add_capsule(f"Hose_{i}", hose_pts[i], hose_pts[i + 1], 0.015, 0.015, m_hose, segs=10))

    # --- BODY-CONFORMING LEATHER HARNESS WITH OPEN-CENTER BUCKLES & ANCHOR FITTINGS ---
    # Helper to compute exact front/back torso surface Y at (x, z) so straps lie DEAD FLAT!
    def torso_surface_y(x, z, side_sign):
        # Interpolate torso ellipse (cy, rx, ry) at height z
        for i in range(len(torso_rings) - 1):
            r0, r1 = torso_rings[i], torso_rings[i + 1]
            if r0[2] <= z <= r1[2]:
                t = (z - r0[2]) / max(1e-5, r1[2] - r0[2])
                cy = r0[1] + (r1[1] - r0[1]) * t
                rx = r0[3] + (r1[3] - r0[3]) * t
                ry = r0[4] + (r1[4] - r0[4]) * t
                u = max(-0.92, min(0.92, x / max(0.05, rx)))
                return cy + side_sign * ry * math.sqrt(max(0.04, 1.0 - u * u))
        return side_sign * 0.14

    for sx in (-0.100, 0.100):
        # Front vertical shoulder strap hugging chest curvature from corselet down to belt anchor loop!
        f_pts = []
        for z in (1.035, 0.99, 0.94, 0.88, 0.82, 0.765):
            y = torso_surface_y(sx, z, -1.0)
            f_pts.append((sx, y, z, sx * 1.6, -1.0, 0.0))
        torso_parts.append(build_conforming_strap(f"StrapFront_{sx}", f_pts, 0.034, 0.011, m_leather))
        # Back vertical strap hugging back contour
        b_pts = []
        for z in (1.035, 0.98, 0.91, 0.84, 0.765):
            y = torso_surface_y(sx, z, 1.0)
            b_pts.append((sx, y, z, sx * 1.5, 1.0, 0.0))
        torso_parts.append(build_conforming_strap(f"StrapBack_{sx}", b_pts, 0.034, 0.011, m_leather))

        # Visible open-center rectangular brass fittings anchoring strap to belt & chest cross-strap!
        y_chest = torso_surface_y(sx, 0.945, -1.0)
        y_belt_top = torso_surface_y(sx, 0.768, -1.0)
        torso_parts.append(build_open_buckle(
            f"ChestLoop_{sx}", (sx, y_chest - 0.008, 0.945), 0.046, 0.034, 0.006, 0.012, m_brass_hi,
            rot=(0.0, 0.0, sx * 2.2), with_prong=False,
        ))
        torso_parts.append(build_open_buckle(
            f"BeltAnchor_{sx}", (sx, y_belt_top - 0.008, 0.772), 0.044, 0.026, 0.006, 0.012, m_brass_hi,
            rot=(0.0, 0.0, sx * 2.4), with_prong=False,
        ))
        # Lower belt D-ring fitting anchoring the diagonal leg-harness strap (NO floating loose ends!)
        y_leg_top = torso_surface_y(sx * 1.12, 0.715, -1.0)
        torso_parts.append(build_open_buckle(
            f"LegRing_{sx}", (sx * 1.12, y_leg_top - 0.008, 0.714), 0.034, 0.026, 0.005, 0.011, m_brass_hi,
            rot=(0.0, 0.0, sx * 2.8), with_prong=False,
        ))
        # Conforming diagonal leg-harness strap wrapping cleanly from belt fitting around upper thigh to back!
        leg_pts = []
        for t in (0.0, 0.25, 0.50, 0.75, 1.0):
            # Curves smoothly from front-hip belt fitting down across groin/pelvis to back hip
            lx = sx * (1.12 - 0.74 * t)
            lz = 0.710 - 0.145 * t
            ly = torso_surface_y(lx, max(0.58, lz), -1.0) - 0.002
            leg_pts.append((lx, ly, lz, lx * 1.8, -1.0, -0.25))
        torso_parts.append(build_conforming_strap(f"LegHarness_{sx}", leg_pts, 0.026, 0.009, m_leather))

    # Conforming horizontal chest cross-strap lying flat against chest & passing through both open chest loops!
    cross_pts = []
    for x in (-0.118, -0.08, -0.04, 0.0, 0.04, 0.08, 0.118):
        y = torso_surface_y(x, 0.945, -1.0) - 0.003
        cross_pts.append((x, y, 0.945, x * 2.0, -1.0, 0.0))
    torso_parts.append(build_conforming_strap("ChestCrossStrap", cross_pts, 0.026, 0.009, m_leather))

    # Flat wrapped waist belt hugging the pinched waist + 4 belt keepers + TRUE OPEN-CENTER BUCKLE!
    torso_parts.append(build_wrapped_band("WaistBelt", 0.0, -0.005, 0.742, 0.178, 0.130, 0.052, 0.014, m_leather, segs=36))
    # Belt webbing tongue visibly passing straight through the open-center buckle!
    y_bfront = torso_surface_y(0.0, 0.742, -1.0) - 0.012
    torso_parts.append(build_open_buckle(
        "BeltBuckle", (0.0, y_bfront - 0.004, 0.742), 0.072, 0.064, 0.009, 0.016, m_brass_hi, with_prong=True,
    ))
    # Stitched leather belt keeper loop right beside the buckle holding the passing belt tongue
    torso_parts.append(add_chamfer_box("BeltKeeperR", (0.054, y_bfront + 0.004, 0.742), (0.018, 0.022, 0.060), m_leather_dk, bevel_width=0.003))
    torso_parts.append(add_chamfer_box("BeltKeeperL", (-0.054, y_bfront + 0.004, 0.742), (0.018, 0.022, 0.060), m_leather_dk, bevel_width=0.003))

    # 4 crisp lidded leather belt pouches anchored cleanly onto the wrapped waist belt
    for px, py, rotz in [(-0.132, -0.118, 0.42), (0.132, -0.118, -0.42), (-0.194, -0.022, 1.32), (0.194, -0.022, -1.32)]:
        torso_parts.append(add_chamfer_box(f"Pouch_{px}", (px, py, 0.728), (0.054, 0.036, 0.070), m_leather, rot=(0, 0, rotz), bevel_width=0.005))
        torso_parts.append(add_chamfer_box(f"PouchFlap_{px}", (px, py, 0.756), (0.058, 0.042, 0.020), m_leather_dk, rot=(0, 0, rotz), bevel_width=0.004))
        torso_parts.append(add_cylinder(f"PouchSnap_{px}", (px * 1.08, py * 1.15, 0.742), 0.006, 0.006, m_brass_hi, verts=8, rot=(math.pi / 2, 0, rotz)))

    torso_obj = join_with_pivot("Torso", torso_parts, torso_pivot)

    # =========================================================================
    # 2. HEAD — Real Hollow Brass Diving Helmet + Hand-Painted 3D Face Mesh!
    # =========================================================================
    head_pivot = (0.0, 0.0, 1.18)
    head_parts = []
    # Hollow lathe-revolved antique brass helmet with open front porthole cavity!
    head_parts.append(build_hollow_helmet_shell("HelmetDome", (0.0, 0.02, 1.395), 0.242, math.radians(44), m_brass, segs=32, rings=16))
    head_parts.append(add_cylinder("HelmetNeck", (0, 0.01, 1.215), 0.156, 0.080, m_brass_dark, verts=22))
    # Dark interior backing behind the face
    head_parts.append(add_sphere("HelmetBackWall", (0, 0.02, 1.395), (0.195, 0.160, 0.195), m_interior, segs=18, rings=12))

    # Sculpted 3D boy face UV-mapped directly to Kestrel's hand-painted face from kestrel_for_meshy.jpg!
    head_parts.append(build_sculpted_face_mesh("KestrelFace", (0.0, -0.105, 1.395), 0.164, m_face))

    # Crisp machined front porthole bezel + inner brass lip + 10 flush rivets + hinge & latch
    head_parts.append(add_torus("FrontBezel", (0, -0.156, 1.395), 0.168, 0.026, m_brass_hi, maj_seg=30, min_seg=10, rot=(math.pi / 2, 0, 0)))
    head_parts.append(add_torus("FrontLip", (0, -0.172, 1.395), 0.148, 0.009, m_brass_dark, maj_seg=28, min_seg=8, rot=(math.pi / 2, 0, 0)))
    for i in range(10):
        ang = (i / 10.0) * math.tau + math.pi / 10.0
        head_parts.append(add_cylinder(
            f"BezelRivet_{i}",
            (math.cos(ang) * 0.170, -0.181, 1.395 + math.sin(ang) * 0.170),
            0.009, 0.008, m_brass_dark, verts=8, rot=(math.pi / 2, 0, 0),
        ))
    head_parts.append(add_chamfer_box("PortholeHinge", (0.188, -0.158, 1.395), (0.028, 0.032, 0.062), m_brass_dark, bevel_width=0.004))
    head_parts.append(add_cylinder("HingePin", (0.192, -0.165, 1.395), 0.008, 0.080, m_brass_hi, verts=8))
    head_parts.append(add_chamfer_box("PortholeLatch", (-0.184, -0.160, 1.395), (0.024, 0.026, 0.042), m_brass_hi, bevel_width=0.004))

    # Side exhaust valve, 3-bar ear viewports, & ribbed forehead lamp (no full-circle rib crossing the face!)
    head_parts.append(add_cylinder("ExhaustValve", (0.198, -0.070, 1.280), 0.022, 0.032, m_brass_hi, verts=12, rot=(0, math.pi / 2, -0.35)))
    for sx in (-1, 1):
        head_parts.append(add_torus(f"EarBezel_{sx}", (sx * 0.240, 0.02, 1.395), 0.064, 0.016, m_brass_hi, maj_seg=20, min_seg=8, rot=(0, math.pi / 2, 0)))
        head_parts.append(add_cylinder(f"EarBarV_{sx}", (sx * 0.252, 0.02, 1.395), 0.007, 0.120, m_brass_dark, verts=8))
        head_parts.append(add_cylinder(f"EarBarH_{sx}", (sx * 0.252, 0.02, 1.395), 0.007, 0.120, m_brass_dark, verts=8, rot=(math.pi / 2, 0, 0)))
    head_parts.append(add_cylinder("LampHousing", (0, -0.045, 1.635), 0.042, 0.068, m_brass_hi, verts=16, rot=(0.28, 0, 0)))
    head_parts.append(add_torus("LampRim", (0, -0.072, 1.640), 0.036, 0.008, m_brass_dark, maj_seg=16, min_seg=6, rot=(math.pi / 2 + 0.28, 0, 0)))
    head_parts.append(add_sphere("LampBulb", (0, -0.080, 1.642), (0.030, 0.018, 0.030), m_lamp, segs=12, rings=8))

    head_obj = join_with_pivot("Head", head_parts, head_pivot)

    # =========================================================================
    # 3. ARMS — Rounded Shoulder Caps -> Visibly Tapered Sleeves -> Walled Wrist Cuffs
    # =========================================================================
    fore_objs = {}
    for side_name, s in [("L", -1.0), ("R", 1.0)]:
        sh = (s * 0.238, 0.0, 1.035)
        el = (s * 0.312, -0.012, 0.845)

        # Smooth rounded deltoid shoulder cap flowing seamlessly into a visibly tapered upper sleeve!
        upper_rings = [
            (s * 0.175, 0.000, 1.072, 0.046, 0.048, s * 0.10),  # anchored deep inside torso shoulder
            (s * 0.212, 0.000, 1.066, 0.072, 0.070, s * 0.15),  # smooth deltoid curve
            (s * 0.238, -0.001, 1.042, 0.082, 0.078, s * 0.20), # rounded shoulder cap crest
            (s * 0.256, -0.003, 1.005, 0.078, 0.074, s * 0.24), # deltoid taper
            (s * 0.274, -0.006, 0.955, 0.070, 0.066, s * 0.26), # calm tapered bicep
            (s * 0.292, -0.009, 0.905, 0.064, 0.060, s * 0.26), # visible sleeve taper
            (s * 0.306, -0.011, 0.865, 0.060, 0.056, s * 0.26), # elbow compression fold zone
            (s * 0.314, -0.013, 0.835, 0.056, 0.054, s * 0.26),
        ]
        upper_parts = [loft_tube(
            f"Arm{side_name}_Tube", upper_rings, m_suit, segs=22,
            joint_folds=[(0.82, 0.065, 0.065, 0.03), (0.72, 0.055, -0.040, -0.02)],
        )]
        if side_name == "L":
            upper_parts.append(add_cylinder("ShoulderPatch", (-0.314, -0.006, 0.960), 0.030, 0.009, m_brass_dark, verts=14, rot=(0, math.pi / 2 - 0.28, 0)))
        upper_obj = join_with_pivot(f"Arm{side_name}", upper_parts, sh)

        # Tapered forearm sleeve with 2 broad folds above the wrist, tucking INSIDE walled gauntlet cuff!
        fore_sleeve_rings = [
            (s * 0.310, -0.012, 0.855, 0.060, 0.056, s * 0.26),
            (s * 0.326, -0.019, 0.815, 0.062, 0.058, s * 0.26),
            (s * 0.340, -0.026, 0.782, 0.060, 0.056, s * 0.26), # bloused fold above wrist cuff
            (s * 0.348, -0.031, 0.752, 0.050, 0.048, s * 0.26), # tucks cleanly inside hollow gauntlet
        ]
        cuff_outer_rings = [
            (s * 0.342, -0.028, 0.772, 0.072, 0.068, s * 0.26), # flared opening with real wall thickness!
            (s * 0.354, -0.035, 0.732, 0.064, 0.060, s * 0.26),
            (s * 0.368, -0.044, 0.680, 0.052, 0.048, s * 0.26), # crisp tapered wrist
            (s * 0.380, -0.050, 0.635, 0.044, 0.036, s * 0.26),
        ]
        fore_parts = [
            loft_tube(
                f"Fore{side_name}_Sleeve", fore_sleeve_rings, m_suit, segs=22,
                joint_folds=[(0.66, 0.11, 0.075, 0.04)],
            ),
            *build_walled_cuff(f"Fore{side_name}_Gauntlet", cuff_outer_rings, 0.009, m_glove, m_glove_cuff),
            # Sculpted flat-backed anatomical palm
            add_chamfer_box(f"Fore{side_name}_Palm", (s * 0.388, -0.056, 0.595), (0.040, 0.072, 0.082), m_glove, rot=(0.06, -s * 0.20, 0), bevel_width=0.012),
        ]
        fore_parts.extend(add_capsule(f"Fore{side_name}_Thumb", (s * 0.378, -0.088, 0.605), (s * 0.354, -0.106, 0.556), 0.015, 0.010, m_glove, segs=8))
        for fi, (fy, flen) in enumerate([(-0.082, 0.052), (-0.066, 0.060), (-0.050, 0.056), (-0.035, 0.044)]):
            fx0 = s * (0.394 + fi * 0.002)
            fore_parts.extend(add_capsule(
                f"Fore{side_name}_Fing{fi}",
                (fx0, fy, 0.558),
                (fx0 + s * 0.006, fy - 0.008, 0.558 - flen),
                0.011, 0.008, m_glove, segs=8,
            ))
        if side_name == "L":
            fore_parts.append(add_torus("WatchStrap", (-0.367, -0.043, 0.685), 0.052, 0.007, m_leather_dk, maj_seg=16, min_seg=6, rot=(0.14, 0.26, 0)))
            fore_parts.append(add_cylinder("WatchCase", (-0.415, -0.046, 0.685), 0.020, 0.011, m_brass_hi, verts=12, rot=(0, math.pi / 2 + 0.26, 0)))
            fore_parts.append(add_cylinder("WatchDial", (-0.421, -0.046, 0.685), 0.015, 0.005, m_jar_glass, verts=12, rot=(0, math.pi / 2 + 0.26, 0)))
        fore_objs[side_name] = join_with_pivot(f"Fore{side_name}", fore_parts, el, parent=upper_obj)

    # =========================================================================
    # 4. LEGS — Distinct Thigh/Knee/Calf Profiles, Rimmed Knee Pads & Wrapped Straps, Heeled Boots
    # =========================================================================
    shin_objs = {}
    for side_name, s in [("L", -1.0), ("R", 1.0)]:
        hip = (s * 0.114, 0.0, 0.62)
        knee = (s * 0.120, -0.006, 0.39)

        # Distinct hip-to-knee thigh taper; calm mid-thigh; 2 broad folds gathering right above knee!
        thigh_rings = [
            (s * 0.110, 0.000, 0.645, 0.098, 0.094, 0.0),  # hip fullness
            (s * 0.114, -0.002, 0.580, 0.095, 0.090, 0.0),
            (s * 0.117, -0.004, 0.515, 0.086, 0.082, 0.0), # calm mid-thigh taper
            (s * 0.119, -0.005, 0.455, 0.080, 0.076, 0.0), # knee fold zone
            (s * 0.120, -0.006, 0.415, 0.076, 0.074, 0.0),
            (s * 0.120, -0.006, 0.380, 0.068, 0.068, 0.0),
        ]
        thigh_obj = join_with_pivot(
            f"Leg{side_name}",
            [loft_tube(f"Leg{side_name}_Tube", thigh_rings, m_suit, segs=22, joint_folds=[(0.72, 0.07, 0.065, 0.03), (0.86, 0.055, -0.04, -0.02)])],
            hip,
        )

        # Distinct calf contour + bloused trouser folds above boot cuff; calm shin in between!
        shin_rings = [
            (s * 0.120, -0.006, 0.405, 0.074, 0.072, 0.0),
            (s * 0.121, -0.003, 0.355, 0.076, 0.074, 0.0),
            (s * 0.123, 0.000, 0.300, 0.080, 0.080, 0.0),  # calf profile
            (s * 0.124, 0.001, 0.250, 0.086, 0.084, 0.0),  # bloused cloth folds over boot rim
            (s * 0.125, 0.002, 0.205, 0.060, 0.060, 0.0),  # tucks inside boot collar
        ]
        boot_collar_rings = [
            (s * 0.125, 0.002, 0.218, 0.074, 0.074, 0.0),  # distinct boot upper opening
            (s * 0.125, 0.002, 0.172, 0.066, 0.068, 0.0),
            (s * 0.125, 0.000, 0.115, 0.068, 0.072, 0.0),
        ]
        shin_parts = [
            loft_tube(
                f"Shin{side_name}_Tube", shin_rings, m_suit, segs=22,
                joint_folds=[(0.74, 0.08, 0.085, 0.03), (0.60, 0.06, -0.04, -0.02)],
            ),
            *build_walled_cuff(f"Shin{side_name}_BootUpper", boot_collar_rings, 0.008, m_boot, m_brass),
            # Curved leather knee pad with distinct shallow rim + flat wrapped back strap & side adjuster!
            *build_rimmed_knee_pad(f"Shin{side_name}_KneePad", (s * 0.120, -0.094, 0.398), 0.064, 0.074, 0.044, 0.015, m_leather, m_leather_dk),
            build_wrapped_band(f"Shin{side_name}_KneeStrap", s * 0.120, -0.004, 0.398, 0.075, 0.073, 0.032, 0.010, m_leather_dk, segs=28),
            build_open_buckle(
                f"Shin{side_name}_KneeBuckle", (s * 0.201, -0.004, 0.398), 0.026, 0.036, 0.0045, 0.009, m_brass_hi,
                rot=(0, 0, math.pi / 2), with_prong=False,
            ),
            # Flat wrapped ankle strap + open-center brass buckle on boot shaft
            build_wrapped_band(f"Shin{side_name}_AnkleStrap", s * 0.125, 0.001, 0.150, 0.068, 0.070, 0.024, 0.009, m_leather_dk, segs=24),
            build_open_buckle(
                f"Shin{side_name}_AnkleBuckle", (s * 0.125, -0.076, 0.150), 0.032, 0.028, 0.005, 0.010, m_brass_hi, with_prong=False,
            ),
        ]
        shin_objs[side_name] = join_with_pivot(f"Shin{side_name}", shin_parts, knee, parent=thigh_obj)

        # Swim-only sleek boot pocket + hydrodynamic channeled scuba flipper (pivoted at ankle!)
        fin_parts = [
            add_sphere(f"Fin{side_name}_Pocket", (s * 0.125, -0.032, 0.078), (0.068, 0.082, 0.074), m_boot, segs=14, rings=10, rot=(-0.42, 0, 0)),
            add_sphere(f"Fin{side_name}_Toe", (s * 0.125, -0.078, 0.044), (0.058, 0.052, 0.046), m_brass, segs=12, rings=8, rot=(-0.42, 0, 0)),
            add_chamfer_box(f"Fin{side_name}_Blade", (s * 0.125, -0.142, -0.060), (0.162, 0.016, 0.280), m_fin, rot=(-0.48, 0, 0), bevel_width=0.005),
            add_chamfer_box(f"Fin{side_name}_Tip", (s * 0.125, -0.198, -0.168), (0.186, 0.014, 0.062), m_fin, rot=(-0.48, 0, 0), bevel_width=0.004),
            add_chamfer_box(f"Fin{side_name}_MidRib", (s * 0.125, -0.138, -0.052), (0.018, 0.024, 0.225), m_brass_dark, rot=(-0.48, 0, 0), bevel_width=0.003),
        ]
        for rx in (-0.074, 0.074):
            fin_parts.append(add_chamfer_box(f"Fin{side_name}_Rail_{rx}", (s * 0.125 + rx, -0.144, -0.058), (0.016, 0.024, 0.262), m_brass, rot=(-0.48, 0, 0), bevel_width=0.003))
        join_with_pivot(f"Gear_Fin{side_name}", fin_parts, (s * 0.125, 0.002, 0.13), parent=shin_objs[side_name])

        # Walk-only distinct multi-part diving boot: contoured vamp, projected welt, thick lugged sole, separate heel, brass toe cap!
        boot_parts = [
            add_sphere(f"Boot{side_name}_Vamp", (s * 0.125, -0.042, 0.068), (0.070, 0.104, 0.050), m_boot, segs=16, rings=10),
            add_sphere(f"Boot{side_name}_ToeCap", (s * 0.125, -0.110, 0.060), (0.064, 0.058, 0.042), m_brass, segs=14, rings=8),
            # Projected stitched leather welt rim between upper & sole (crisp horizontal edge!)
            add_chamfer_box(f"Boot{side_name}_Welt", (s * 0.125, -0.048, 0.036), (0.146, 0.244, 0.012), m_leather_dk, bevel_width=0.003),
            # Thick beveled forefoot outsole + carved arch waist + separate stacked heel block!
            add_chamfer_box(f"Boot{side_name}_ForeSole", (s * 0.125, -0.095, 0.018), (0.142, 0.138, 0.028), m_brass_dark, bevel_width=0.004),
            add_chamfer_box(f"Boot{side_name}_ArchSole", (s * 0.125, -0.018, 0.024), (0.118, 0.052, 0.016), m_brass_dark, bevel_width=0.003),
            add_chamfer_box(f"Boot{side_name}_HeelBlock", (s * 0.125, 0.032, 0.019), (0.134, 0.076, 0.034), m_brass_dark, bevel_width=0.004),
            add_chamfer_box(f"Boot{side_name}_HeelCounter", (s * 0.125, 0.044, 0.062), (0.130, 0.040, 0.044), m_brass, bevel_width=0.005),
            add_chamfer_box(f"Boot{side_name}_InstepStrap", (s * 0.125, -0.074, 0.094), (0.138, 0.024, 0.016), m_leather_dk, bevel_width=0.003),
        ]
        join_with_pivot(f"Gear_WalkBoot{side_name}", boot_parts, knee, parent=shin_objs[side_name])

    # =========================================================================
    # 5. CRISP MACHINED UNLOCKABLE 3D GEAR ATTACHMENTS
    # =========================================================================
    def make_tank(name, x, y, z, r, h, mat, parent_obj):
        tp = [
            add_cylinder(f"{name}_c", (x, y, z), r, h, mat, verts=18),
            add_sphere(f"{name}_t", (x, y, z + h * 0.5), (r, r, r * 0.92), mat, segs=16, rings=8),
            add_sphere(f"{name}_b", (x, y, z - h * 0.5), (r, r, r * 0.80), mat, segs=16, rings=8),
            add_torus(f"{name}_r1", (x, y, z + h * 0.28), r + 0.003, 0.007, m_brass_dark, maj_seg=18, min_seg=6),
            add_torus(f"{name}_r2", (x, y, z - h * 0.28), r + 0.003, 0.007, m_brass_dark, maj_seg=18, min_seg=6),
            add_cylinder(f"{name}_vs", (x, y, z + h * 0.5 + r + 0.024), 0.016, 0.048, m_brass_dark, verts=12),
            add_torus(f"{name}_vw", (x, y, z + h * 0.5 + r + 0.052), 0.026, 0.007, m_brass_hi, maj_seg=14, min_seg=6),
        ]
        return join_with_pivot(name, tp, torso_pivot, parent=parent_obj)

    make_tank("Gear_Tank0", 0.0, 0.215, 0.98, 0.052, 0.22, m_tank_pony, torso_obj)
    t1_parts = [
        add_cylinder("T1_c", (-0.090, 0.23, 0.97), 0.068, 0.34, m_tank, verts=18),
        add_sphere("T1_t", (-0.090, 0.23, 1.14), (0.068, 0.068, 0.064), m_tank, segs=16, rings=8),
        add_sphere("T1_b", (-0.090, 0.23, 0.80), (0.068, 0.068, 0.058), m_tank, segs=16, rings=8),
        add_torus("T1_r1", (-0.090, 0.23, 1.06), 0.071, 0.008, m_brass_dark, maj_seg=18, min_seg=6),
        add_torus("T1_r2", (-0.090, 0.23, 0.88), 0.071, 0.008, m_brass_dark, maj_seg=18, min_seg=6),
        add_cylinder("T1_vs", (-0.090, 0.23, 1.225), 0.017, 0.052, m_brass_dark, verts=12),
        add_torus("T1_vw", (-0.090, 0.23, 1.255), 0.028, 0.007, m_brass_hi, maj_seg=14, min_seg=6),
        add_chamfer_box("T1_band1", (0, 0.225, 0.88), (0.33, 0.148, 0.026), m_leather, bevel_width=0.004),
        add_chamfer_box("T1_band2", (0, 0.225, 1.06), (0.33, 0.148, 0.026), m_leather, bevel_width=0.004),
    ]
    join_with_pivot("Gear_Tank1", t1_parts, torso_pivot, parent=torso_obj)

    t2_parts = [
        add_cylinder("T2_c", (0.090, 0.23, 0.97), 0.068, 0.34, m_tank, verts=18),
        add_sphere("T2_t", (0.090, 0.23, 1.14), (0.068, 0.068, 0.064), m_tank, segs=16, rings=8),
        add_sphere("T2_b", (0.090, 0.23, 0.80), (0.068, 0.068, 0.058), m_tank, segs=16, rings=8),
        add_torus("T2_r1", (0.090, 0.23, 1.06), 0.071, 0.008, m_brass_dark, maj_seg=18, min_seg=6),
        add_torus("T2_r2", (0.090, 0.23, 0.88), 0.071, 0.008, m_brass_dark, maj_seg=18, min_seg=6),
        add_cylinder("T2_vs", (0.090, 0.23, 1.225), 0.017, 0.052, m_brass_dark, verts=12),
        add_torus("T2_vw", (0.090, 0.23, 1.255), 0.028, 0.007, m_brass_hi, maj_seg=14, min_seg=6),
        add_cylinder("T2_man", (0, 0.23, 1.21), 0.013, 0.18, m_brass_dark, verts=10, rot=(0, math.pi / 2, 0)),
        add_cylinder("T2_gauge", (0, 0.245, 1.21), 0.024, 0.014, m_brass_hi, verts=12, rot=(math.pi / 2, 0, 0)),
    ]
    join_with_pivot("Gear_Tank2", t2_parts, torso_pivot, parent=torso_obj)
    make_tank("Gear_Tank3", -0.068, 0.35, 0.96, 0.054, 0.28, m_brass, torso_obj)
    make_tank("Gear_Tank4", 0.068, 0.35, 0.96, 0.054, 0.28, m_brass, torso_obj)

    # Gear_Spear: Grapple Harpoon
    spear_parts = [
        add_chamfer_box("SpearStock", (-0.12, 0.33, 0.82), (0.062, 0.040, 0.21), m_white_stock, rot=(0, 0.52, 0), bevel_width=0.005),
        add_cylinder("SpearSpool", (-0.02, 0.34, 0.95), 0.036, 0.042, m_brass, verts=14, rot=(math.pi / 2, 0, 0)),
        add_cylinder("SpearBarrel", (0.05, 0.34, 1.07), 0.015, 0.58, m_steel, verts=12, rot=(0, 0.52, 0)),
        add_torus("SpearBand", (0.14, 0.34, 1.22), 0.022, 0.007, m_brass_hi, maj_seg=12, min_seg=6, rot=(0, 0.52, 0)),
        add_cone("SpearTip", (0.21, 0.34, 1.34), 0.034, 0.003, 0.12, m_brass_hi, verts=12, rot=(0, 0.52, 0)),
        add_cone("SpearBarbL", (0.16, 0.34, 1.27), 0.022, 0.004, 0.058, m_brass_dark, verts=8, rot=(0, 0.95, 0)),
        add_cone("SpearBarbR", (0.19, 0.34, 1.25), 0.022, 0.004, 0.058, m_brass_dark, verts=8, rot=(0, 0.10, 0)),
    ]
    join_with_pivot("Gear_Spear", spear_parts, torso_pivot, parent=torso_obj)

    # Gear_Jar: Specimen Jar in protective brass cage
    jar_parts = [
        add_cylinder("JarGlass", (-0.238, -0.02, 0.67), 0.046, 0.108, m_jar_glass, verts=14),
        add_cylinder("JarLid", (-0.238, -0.02, 0.728), 0.052, 0.022, m_brass_hi, verts=14),
        add_cylinder("JarBase", (-0.238, -0.02, 0.614), 0.050, 0.018, m_brass_dark, verts=14),
        add_torus("JarCage", (-0.238, -0.02, 0.67), 0.050, 0.006, m_brass, maj_seg=14, min_seg=6),
    ]
    join_with_pivot("Gear_Jar", jar_parts, torso_pivot, parent=torso_obj)

    # Gear_Satchel
    satchel_parts = [
        add_chamfer_box("SatchelBody", (0.238, 0.02, 0.672), (0.078, 0.112, 0.122), m_leather, bevel_width=0.007),
        add_chamfer_box("SatchelFlap", (0.244, 0.02, 0.714), (0.084, 0.118, 0.038), m_leather_dk, bevel_width=0.005),
        add_chamfer_box("SatchelClasp", (0.282, 0.02, 0.682), (0.014, 0.034, 0.034), m_brass_hi, bevel_width=0.003),
    ]
    join_with_pivot("Gear_Satchel", satchel_parts, torso_pivot, parent=torso_obj)

    # Gear_Flare
    flare_parts = [add_chamfer_box("FlareClip", (0.100, -0.172, 0.855), (0.098, 0.018, 0.028), m_leather_dk, bevel_width=0.003)]
    for i in range(3):
        fx = 0.070 + i * 0.030
        flare_parts.append(add_cylinder(f"Flare_{i}", (fx, -0.182, 0.855), 0.012, 0.094, m_flare, verts=10))
        flare_parts.append(add_cylinder(f"FlareCap_{i}", (fx, -0.182, 0.904), 0.013, 0.012, m_brass_hi, verts=10))
    join_with_pivot("Gear_Flare", flare_parts, torso_pivot, parent=torso_obj)

    # Gear_Thruster1 & Gear_Thruster2
    th1_parts = []
    for sx in (-0.230, 0.230):
        th1_parts.append(add_cylinder(f"Th1Body_{sx}", (sx, 0.14, 0.74), 0.044, 0.16, m_steel, verts=16, rot=(0.25, 0, 0)))
        th1_parts.append(add_torus(f"Th1Band_{sx}", (sx, 0.135, 0.76), 0.048, 0.008, m_brass_hi, maj_seg=16, min_seg=6, rot=(0.25, 0, 0)))
        th1_parts.append(add_cone(f"Th1Noz_{sx}", (sx, 0.165, 0.64), 0.052, 0.034, 0.07, m_brass, verts=16, rot=(0.25, 0, 0)))
        th1_parts.append(add_torus(f"Th1Glow_{sx}", (sx, 0.172, 0.61), 0.038, 0.009, m_lime, maj_seg=16, min_seg=6, rot=(0.25, 0, 0)))
    join_with_pivot("Gear_Thruster1", th1_parts, torso_pivot, parent=torso_obj)

    th2_parts = []
    for sx in (-0.248, 0.248):
        th2_parts.append(add_cylinder(f"Th2Body_{sx}", (sx, 0.155, 0.75), 0.056, 0.20, m_gunmetal, verts=16, rot=(0.22, 0, 0)))
        th2_parts.append(add_torus(f"Th2Band_{sx}", (sx, 0.150, 0.78), 0.060, 0.010, m_brass_hi, maj_seg=16, min_seg=6, rot=(0.22, 0, 0)))
        th2_parts.append(add_cone(f"Th2Noz_{sx}", (sx, 0.185, 0.625), 0.066, 0.044, 0.088, m_brass_hi, verts=16, rot=(0.22, 0, 0)))
        th2_parts.append(add_torus(f"Th2Glow_{sx}", (sx, 0.195, 0.585), 0.050, 0.011, m_lime, maj_seg=16, min_seg=6, rot=(0.22, 0, 0)))
    join_with_pivot("Gear_Thruster2", th2_parts, torso_pivot, parent=torso_obj)

    # Gear_PSuit1 & Gear_PSuit2: Curved contoured armor pauldrons & chest plates!
    ps1_parts = [
        add_sphere("PS1_PauldronL", (-0.232, 0.0, 1.07), (0.105, 0.100, 0.075), m_bronze_armor, segs=16, rings=10),
        add_sphere("PS1_PauldronR", (0.232, 0.0, 1.07), (0.105, 0.100, 0.075), m_bronze_armor, segs=16, rings=10),
        build_curved_pad("PS1_ChestPlate", (0, -0.168, 0.935), 0.115, 0.082, 0.032, 0.016, m_bronze_armor),
        add_torus("PS1_Medallion", (0, -0.172, 0.935), 0.032, 0.007, m_brass_hi, maj_seg=14, min_seg=6, rot=(math.pi / 2, 0, 0)),
    ]
    join_with_pivot("Gear_PSuit1", ps1_parts, torso_pivot, parent=torso_obj)

    ps2_parts = [
        add_sphere("PS2_PauldronL", (-0.244, 0.0, 1.075), (0.118, 0.112, 0.084), m_gunmetal, segs=16, rings=10),
        add_sphere("PS2_PauldronR", (0.244, 0.0, 1.075), (0.118, 0.112, 0.084), m_gunmetal, segs=16, rings=10),
        add_torus("PS2_RimL", (-0.244, 0.0, 1.045), 0.112, 0.010, m_brass_hi, maj_seg=18, min_seg=6),
        add_torus("PS2_RimR", (0.244, 0.0, 1.045), 0.112, 0.010, m_brass_hi, maj_seg=18, min_seg=6),
        build_curved_pad("PS2_ChestPlate", (0, -0.174, 0.935), 0.125, 0.090, 0.036, 0.018, m_gunmetal),
        add_torus("PS2_CollarRim", (0, 0, 1.155), 0.200, 0.018, m_brass_hi, maj_seg=22, min_seg=8),
    ]
    join_with_pivot("Gear_PSuit2", ps2_parts, torso_pivot, parent=torso_obj)

    # Gear_Resonator: Forged brass hoop + 4 spokes + glowing cyan Choir crystal (clear of Hydro-Cowl!)
    res_parts = [
        add_torus("ResHoop", (0, 0.42, 1.44), 0.138, 0.018, m_brass_hi, maj_seg=24, min_seg=8, rot=(math.pi / 2, 0, 0)),
        add_cone("ResCrysTop", (0, 0.42, 1.48), 0.044, 0.002, 0.078, m_choir, verts=6),
        add_cone("ResCrysBot", (0, 0.42, 1.40), 0.002, 0.044, 0.078, m_choir, verts=6),
        add_cylinder("ResMount", (0, 0.35, 1.27), 0.014, 0.18, m_brass_dark, verts=10, rot=(-0.45, 0, 0)),
        add_chamfer_box("ResFinL", (-0.145, 0.48, 1.48), (0.018, 0.15, 0.050), m_brass, rot=(0.25, 0, 0.35), bevel_width=0.004),
        add_chamfer_box("ResFinR", (0.145, 0.48, 1.48), (0.018, 0.15, 0.050), m_brass, rot=(0.25, 0, -0.35), bevel_width=0.004),
    ]
    for k in range(4):
        ang = (k / 4.0) * math.tau + math.pi / 4.0
        res_parts.append(add_cylinder(
            f"ResSpoke_{k}", (math.cos(ang) * 0.082, 0.42, 1.44 + math.sin(ang) * 0.082),
            0.006, 0.085, m_brass_dark, verts=6, rot=(0, math.pi / 2 - ang, 0),
        ))
    join_with_pivot("Gear_Resonator", res_parts, torso_pivot, parent=torso_obj)

    # Gear_Dash
    dash_parts = [
        add_chamfer_box(f"DashFin_{sx}", (sx, 0.33, 1.06), (0.018, 0.14, 0.21), m_brass_hi, rot=(0.35, 0, sx * 1.4), bevel_width=0.004)
        for sx in (-0.15, 0.15)
    ]
    join_with_pivot("Gear_Dash", dash_parts, torso_pivot, parent=torso_obj)

    # Gear_Cowl (parented to Head)
    cowl_parts = [
        add_sphere("CowlHood", (0, 0.125, 1.445), (0.246, 0.215, 0.220), m_brass_dark, segs=20, rings=12),
        add_chamfer_box("CowlCrest", (0, 0.15, 1.62), (0.036, 0.21, 0.064), m_brass_hi, rot=(-0.22, 0, 0), bevel_width=0.006),
    ]
    join_with_pivot("Gear_Cowl", cowl_parts, head_pivot, parent=head_obj)

    # Gear_Visor (parented to Head)
    visor_parts = [
        add_torus("VisorHood", (0, -0.175, 1.500), 0.158, 0.019, m_brass_hi, maj_seg=22, min_seg=8, rot=(math.pi / 2 - 0.35, 0, 0), scale=(1.05, 0.55, 0.72)),
        add_chamfer_box("VisorLens", (0, -0.225, 1.500), (0.21, 0.024, 0.044), m_visor_glass, rot=(0.25, 0, 0), bevel_width=0.006),
        add_sphere("VisorPip", (0.112, -0.235, 1.500), (0.015, 0.015, 0.015), m_lime, segs=8, rings=6),
    ]
    for sx in (-1, 1):
        visor_parts.extend(add_capsule(f"VisorArm_{sx}", (sx * 0.236, 0.02, 1.395), (sx * 0.155, -0.18, 1.500), 0.009, 0.009, m_brass_hi, segs=8))
    join_with_pivot("Gear_Visor", visor_parts, head_pivot, parent=head_obj)

    # Gear_Dart (parented to ForeL)
    dart_parts = [
        add_chamfer_box("DartBody", (-0.382, -0.048, 0.72), (0.046, 0.056, 0.17), m_steel, rot=(0.14, 0.24, 0), bevel_width=0.005),
        add_cylinder("DartBarrel", (-0.408, -0.064, 0.61), 0.014, 0.12, m_brass_hi, verts=10, rot=(0.14, 0.24, 0)),
    ]
    join_with_pivot("Gear_Dart", dart_parts, (-0.312, -0.012, 0.845), parent=fore_objs["L"])

    # Gear_Rivet1 & Gear_Rivet2 (parented to ForeR)
    riv1_parts = [
        add_chamfer_box("Rivet1Body", (0.388, -0.052, 0.71), (0.062, 0.072, 0.20), m_steel, rot=(0.14, -0.24, 0), bevel_width=0.006),
        add_cylinder("Rivet1Drum", (0.415, -0.086, 0.73), 0.040, 0.054, m_brass, verts=16, rot=(0, math.pi / 2, 0)),
        add_cylinder("Rivet1Barrel", (0.420, -0.068, 0.585), 0.019, 0.135, m_brass_hi, verts=12, rot=(0.14, -0.24, 0)),
        add_sphere("Rivet1Sight", (0.420, -0.104, 0.68), (0.014, 0.014, 0.014), m_lime, segs=8, rings=6),
    ]
    join_with_pivot("Gear_Rivet1", riv1_parts, (0.312, -0.012, 0.845), parent=fore_objs["R"])

    riv2_parts = [
        add_chamfer_box("Rivet2Body", (0.396, -0.056, 0.71), (0.076, 0.086, 0.24), m_gunmetal, rot=(0.14, -0.24, 0), bevel_width=0.007),
        add_cylinder("Rivet2Drum", (0.430, -0.094, 0.73), 0.050, 0.068, m_brass_hi, verts=16, rot=(0, math.pi / 2, 0)),
        add_cylinder("Rivet2BarrelA", (0.422, -0.082, 0.555), 0.018, 0.17, m_brass_hi, verts=12, rot=(0.14, -0.24, 0)),
        add_cylinder("Rivet2BarrelB", (0.440, -0.058, 0.555), 0.018, 0.17, m_brass_hi, verts=12, rot=(0.14, -0.24, 0)),
        add_sphere("Rivet2Sight", (0.432, -0.118, 0.67), (0.018, 0.018, 0.018), m_lime, segs=8, rings=6),
    ]
    join_with_pivot("Gear_Rivet2", riv2_parts, (0.312, -0.012, 0.845), parent=fore_objs["R"])

    # Gear_BootsL / Gear_BootsR (parented to ShinL / ShinR)
    for side_name, s in [("L", -1.0), ("R", 1.0)]:
        bp = [
            add_torus(f"MagClamp_{side_name}", (s * 0.125, 0.002, 0.145), 0.078, 0.016, m_gunmetal, maj_seg=18, min_seg=8),
            add_sphere(f"MagLed_{side_name}", (s * 0.125, -0.082, 0.145), (0.014, 0.014, 0.014), m_lamp, segs=8, rings=6),
        ]
        join_with_pivot(f"Gear_Boots{side_name}", bp, (s * 0.120, -0.006, 0.39), parent=shin_objs[side_name])

    # Save editable .blend and export clean glTF 2.0 binary (.glb) with packed JPEG textures!
    os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)

    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=86,
    )

    total_faces = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"SUCCESS: {len(bpy.data.objects)} objects, ~{total_faces} faces -> {GLB_OUT}")


if __name__ == "__main__":
    build_kestrel()
