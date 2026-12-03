"""
Preview renders of the creature GLBs (Eevee, painted vertex colours, glow on).

  blender --background --python scripts/creatures3d/preview.py -- <out_dir> <name> [<name> ...] [--frame=N] [--sheet]

For each name: <out_dir>/<name>_side.png (the game's side view, from -Y),
<name>_3q.png (three-quarter) and <name>_anim.png (the first action at a
quarter of its loop). --sheet also writes contact_sheet.png from the 3q views.
"""

import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0])
NAMES = [a for a in argv[1:] if not a.startswith("--")]
SHEET = "--sheet" in argv
ACT = next((a.split("=", 1)[1] for a in argv if a.startswith("--act=")), None)
AT = float(next((a.split("=", 1)[1] for a in argv if a.startswith("--at=")), "0.25"))
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
os.makedirs(OUT, exist_ok=True)
RES = 640


def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    sc.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else "BLENDER_EEVEE_NEXT"
    sc.world = bpy.data.worlds.new("W")
    try:
        sc.world.use_nodes = True
    except Exception:  # noqa: BLE001
        pass
    bg = sc.world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.035, 0.11, 0.13, 1.0)
    bg.inputs["Strength"].default_value = 1.6
    for rot, energy, col in (((0.75, 0.15, 0.35), 3.4, (1.0, 0.95, 0.86)), ((1.9, 0.0, -2.6), 1.4, (0.55, 0.8, 0.9)),
                             ((-0.6, 0.0, 2.4), 0.8, (0.9, 0.9, 1.0))):
        ld = bpy.data.lights.new("Sun", "SUN")
        ld.energy = energy
        ld.color = col
        ob = bpy.data.objects.new("Sun", ld)
        ob.rotation_euler = rot
        sc.collection.objects.link(ob)
    sc.view_settings.view_transform = "Standard"
    try:
        sc.eevee.use_bloom = True
    except Exception:  # noqa: BLE001
        pass
    sc.render.resolution_x = RES
    sc.render.resolution_y = RES
    sc.render.film_transparent = False
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam = bpy.data.objects.new("Cam", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    return sc, cam


def bounds(objs):
    lo = Vector((1e9,) * 3)
    hi = Vector((-1e9,) * 3)
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        for v in me.vertices:
            w = ev.matrix_world @ v.co
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
        ev.to_mesh_clear()
    return lo, hi


def shoot(sc, cam, center, span, yaw, pitch, path):
    d = Vector((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch)))
    cam.location = center + d * span * 4
    cam.rotation_euler = (math.pi / 2 - pitch, 0.0, yaw)
    cam.data.ortho_scale = span * 1.15
    cam.data.clip_end = span * 20
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


paths = []
for name in NAMES:
    sc, cam = setup_scene()
    glb = os.path.join(ROOT, "src", "art", "creatures3d", f"{name}.glb")
    bpy.ops.import_scene.gltf(filepath=glb)
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.data.materials and o.visible_get()]
    for o in bpy.data.objects:
        if o.type == "MESH" and o not in meshes:
            o.hide_render = True
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    sc.frame_set(0)
    lo, hi = bounds(meshes)
    center = (lo + hi) / 2
    span = max(hi.x - lo.x, hi.z - lo.z, (hi.y - lo.y) * 0.8)
    print(f"BOUNDS {name}: {tuple(round(x, 3) for x in lo)} .. {tuple(round(x, 3) for x in hi)}")
    shoot(sc, cam, center, span, 0.0, 0.0, os.path.join(OUT, f"{name}_side.png"))
    p3 = os.path.join(OUT, f"{name}_3q.png")
    shoot(sc, cam, center, span, math.radians(35), math.radians(16), p3)
    paths.append((name, p3))
    if arms and arms[0].animation_data:
        ad = arms[0].animation_data
        acts = [s.action for t in ad.nla_tracks for s in t.strips] or list(bpy.data.actions)
        if not acts:
            acts = list(bpy.data.actions)
        if ACT:
            acts = [a for a in bpy.data.actions if a.name.startswith(ACT)] or acts
        if acts:
            for t in ad.nla_tracks:
                t.mute = True
            ad.action = acts[0]
            try:
                ad.action_slot = acts[0].slots[0]
            except Exception:  # noqa: BLE001
                pass
            fr = int(acts[0].frame_range[1] * AT)
            sc.frame_set(fr)
            shoot(sc, cam, center, span * 1.05, math.radians(25), math.radians(12), os.path.join(OUT, f"{name}_anim.png"))
            print(f"ANIMS {name}: {[a.name for a in bpy.data.actions]}")

if SHEET and paths:
    cols = 6
    rows = (len(paths) + cols - 1) // cols
    W = RES // 2
    canvas = np.zeros((rows * W, cols * W, 4), np.float32)
    canvas[:] = (0.24, 0.45, 0.49, 1.0)
    for i, (name, p) in enumerate(paths):
        img = bpy.data.images.load(p)
        img.scale(W, W)
        px = np.array(img.pixels[:], np.float32).reshape(W, W, 4)
        r, c = i // cols, i % cols
        canvas[(rows - 1 - r) * W:(rows - r) * W, c * W:(c + 1) * W] = px
    out = bpy.data.images.new("sheet", cols * W, rows * W, alpha=True)
    out.pixels = canvas.ravel()
    out.filepath_raw = os.path.join(OUT, "contact_sheet.png")
    out.file_format = "PNG"
    out.save()
print("PREVIEW DONE")
