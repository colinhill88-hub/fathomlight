"""
Preview renders for the P12z Trench glow creatures (dark water, Eevee).

  blender --background --python scripts/preview_glow.py -- <out_dir> <name> [<name> ...] [--tag=v1] [--yaw=16] [--pitch=10]

Per model: <name>_<tag>_side.png (game side view), <name>_<tag>_3q.png and <name>_<tag>_loop.png
(four phases of the first action in a strip).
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
TAG = next((a.split("=", 1)[1] for a in argv if a.startswith("--tag=")), "v1")
YAW = float(next((a.split("=", 1)[1] for a in argv if a.startswith("--yaw=")), "16"))
PITCH = float(next((a.split("=", 1)[1] for a in argv if a.startswith("--pitch=")), "10"))
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
os.makedirs(OUT, exist_ok=True)
RES = 720


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    sc.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else "BLENDER_EEVEE_NEXT"
    sc.world = bpy.data.worlds.new("W")
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.004, 0.012, 0.017, 1.0)
    bg.inputs["Strength"].default_value = 1.0
    for rot, energy, col in (((0.75, 0.15, 0.35), 2.2, (1.0, 0.92, 0.8)), ((1.9, 0.0, -2.6), 0.9, (0.9, 0.85, 0.7))):
        ld = bpy.data.lights.new("Sun", "SUN")
        ld.energy = energy
        ld.color = col
        ob = bpy.data.objects.new("Sun", ld)
        ob.rotation_euler = rot
        sc.collection.objects.link(ob)
    sc.view_settings.view_transform = "Standard"
    sc.render.resolution_x = RES
    sc.render.resolution_y = RES
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam = bpy.data.objects.new("Cam", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    return sc, cam


def bounds(objs):
    lo = Vector((1e9,) * 3)
    hi = Vector((-1e9,) * 3)
    bpy.context.view_layer.update()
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
    cam.data.ortho_scale = span * 1.1
    cam.data.clip_end = span * 20
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def pose_action(arm, act, frac):
    ad = arm.animation_data
    for t in ad.nla_tracks:
        t.mute = True
    ad.action = act
    try:
        ad.action_slot = act.slots[0]
    except Exception:  # noqa: BLE001
        pass
    bpy.context.scene.frame_set(int(round(act.frame_range[1] * frac)))


def read_px(path, w, h):
    img = bpy.data.images.load(path)
    img.scale(w, h)
    return np.array(img.pixels[:], np.float32).reshape(h, w, 4)


for name in NAMES:
    sc, cam = setup()
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "src", "art", "creatures3d", f"{name}.glb"))
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.parent is not None and o.parent.type == "ARMATURE"]
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    acts = list(bpy.data.actions)
    # Fit the camera to the union of the bounds over several phases so nothing is cropped.
    lo = Vector((1e9,) * 3)
    hi = Vector((-1e9,) * 3)
    if arms and acts:
        for f in (0.0, 0.25, 0.5, 0.75):
            pose_action(arms[0], acts[0], f)
            a, b = bounds(meshes)
            lo = Vector(map(min, lo, a))
            hi = Vector(map(max, hi, b))
        pose_action(arms[0], acts[0], 0.0)
    else:
        lo, hi = bounds(meshes)
    center = (lo + hi) / 2
    span = max(hi.x - lo.x, hi.z - lo.z, (hi.y - lo.y))
    print(f"BOUNDS {name}: {tuple(round(x, 3) for x in lo)} .. {tuple(round(x, 3) for x in hi)}")
    shoot(sc, cam, center, span, math.radians(YAW), math.radians(PITCH), os.path.join(OUT, f"{name}_{TAG}_side.png"))
    shoot(sc, cam, center, span, math.radians(55), math.radians(22), os.path.join(OUT, f"{name}_{TAG}_3q.png"))
    if arms and acts:
        tmp = []
        for k, f in enumerate((0.0, 0.25, 0.5, 0.75)):
            pose_action(arms[0], acts[0], f)
            p = os.path.join(OUT, f"_tmp_{name}_{k}.png")
            shoot(sc, cam, center, span, math.radians(YAW), math.radians(PITCH), p)
            tmp.append(p)
        W = RES // 2
        canvas = np.zeros((W * 2, W * 2, 4), np.float32)
        for k, p in enumerate(tmp):
            px = read_px(p, W, W)
            r, c = k // 2, k % 2
            canvas[(1 - r) * W:(2 - r) * W, c * W:(c + 1) * W] = px
        out = bpy.data.images.new("loop", W * 2, W * 2, alpha=True)
        out.pixels = canvas.ravel()
        out.filepath_raw = os.path.join(OUT, f"{name}_{TAG}_loop.png")
        out.file_format = "PNG"
        out.save()
        for p in tmp:
            os.remove(p)
print("PREVIEW DONE")
