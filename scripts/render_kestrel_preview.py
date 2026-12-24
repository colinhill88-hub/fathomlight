"""
Turntable preview renders of Kestrel's GLB for review (no game needed).

Run from the repository root:
  blender --background --python scripts/render_kestrel_preview.py -- <glb> <out_dir> [all|core]

Writes front.png, side.png, three_q.png and back.png in clay-free material
colours (Workbench, with cavity and shadow) so silhouettes and detail can be
compared before and after a model change. `all` shows every gear piece;
`core` hides nodes whose names start with `Gear_` (fins stay).
"""

import math
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
GLB = os.path.abspath(argv[0]) if argv else os.path.join("src", "art", "kestrel", "kestrel3d.glb")
OUT = os.path.abspath(argv[1]) if len(argv) > 1 else os.path.abspath("kestrel_preview")
WHICH = argv[2] if len(argv) > 2 else "core"
ENGINE = argv[3] if len(argv) > 3 else "workbench"   # workbench | eevee
POSE = argv[4] if len(argv) > 4 else "rest"         # rest | test (bends every joint)
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)

meshes = [o for o in bpy.data.objects if o.type == "MESH"]
arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
if POSE == "test" and arms:
    from mathutils import Euler
    pb = arms[0].pose.bones
    # Bone-local rotations; enough to show that the suit bends without tearing.
    tests = {"ArmL": (0.0, 0.0, -0.9), "ForeL": (-1.2, 0.0, 0.0), "ArmR": (-1.1, 0.0, 0.0), "ForeR": (-1.0, 0.0, 0.0),
             "LegL": (-0.9, 0.0, 0.0), "ShinL": (1.4, 0.0, 0.0), "LegR": (0.5, 0.0, 0.0), "ShinR": (0.5, 0.0, 0.0),
             "FootR": (0.8, 0.0, 0.0), "Spine": (0.25, 0.0, 0.0), "Chest": (0.0, 0.3, 0.0), "Head": (0.25, 0.0, 0.0),
             "FinL": (0.5, 0.0, 0.0)}
    for name, e in tests.items():
        if name in pb:
            pb[name].rotation_mode = "XYZ"
            pb[name].rotation_euler = Euler(e)
    bpy.context.view_layer.update()


def gear_name(o):
    p = o
    while p is not None:
        if p.name.startswith("Gear_"):
            return p.name
        p = p.parent
    return None


SETS = {
    "core": {"Gear_Tank1", "Gear_Tank2"},
    "kit1": {"Gear_Tank1", "Gear_Tank2", "Gear_Spear", "Gear_Jar", "Gear_Satchel", "Gear_Flare", "Gear_Dart",
             "Gear_Net1", "Gear_Guard", "Gear_Lamp", "Gear_Cutter", "Gear_Thruster1", "Gear_Dash", "Gear_PSuit1", "Gear_Visor",
             "Gear_Resonator", "Gear_Fins"},
    "kit2": {"Gear_Tank1", "Gear_Tank2", "Gear_Tank3", "Gear_Tank4", "Gear_Spear", "Gear_Jar", "Gear_Satchel",
             "Gear_Net2", "Gear_Guard", "Gear_Light", "Gear_Sonar", "Gear_Thruster2", "Gear_PSuit2", "Gear_Cowl", "Gear_Boots"},
    "tank0": {"Gear_Tank0"},
}
for o in meshes:
    g = gear_name(o)
    if g is None:
        continue
    if WHICH in SETS:
        o.hide_render = g not in SETS[WHICH]
    elif WHICH != "all":
        o.hide_render = g != WHICH

vis = [o for o in meshes if not o.hide_render]
lo = Vector((1e9, 1e9, 1e9))
hi = Vector((-1e9, -1e9, -1e9))
dg = bpy.context.evaluated_depsgraph_get()
for o in vis:
    ev = o.evaluated_get(dg)
    me = ev.to_mesh()
    for v in me.vertices:
        w = ev.matrix_world @ v.co
        lo = Vector((min(lo.x, w.x), min(lo.y, w.y), min(lo.z, w.z)))
        hi = Vector((max(hi.x, w.x), max(hi.y, w.y), max(hi.z, w.z)))
    ev.to_mesh_clear()
center = (lo + hi) * 0.5
span = max(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z)

scene = bpy.context.scene
scene.world = bpy.data.worlds.new("W") if scene.world is None else scene.world
if ENGINE == "eevee":
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE_NEXT"
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.20, 0.28, 0.30, 1.0)
    bg.inputs["Strength"].default_value = 0.9
    for rot, energy, col in (((0.9, 0.2, 0.6), 4.0, (1.0, 0.95, 0.85)), ((1.2, 0.0, -2.4), 1.6, (0.6, 0.8, 0.85))):
        ld = bpy.data.lights.new("Sun", "SUN")
        ld.energy = energy
        ld.color = col
        lo_ = bpy.data.objects.new("Sun", ld)
        lo_.rotation_euler = rot
        scene.collection.objects.link(lo_)
    scene.view_settings.view_transform = "Standard"
else:
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "VERTEX"
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = "BOTH"
    scene.display.shading.show_shadows = True
    scene.display.shading.show_object_outline = True
scene.render.resolution_x = 900
scene.render.resolution_y = 1100
scene.render.film_transparent = False

cam_data = bpy.data.cameras.new("Cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = span * 1.12
cam = bpy.data.objects.new("Cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam

views = {"front": 0.0, "three_q": 35.0, "side": 90.0, "back": 180.0}
for name, deg in views.items():
    a = math.radians(deg)
    # glTF front (+Z) imports as Blender -Y.
    d = Vector((math.sin(a), -math.cos(a), 0.0))
    cam.location = center + d * (span * 3.0)
    cam.rotation_euler = (math.pi / 2, 0.0, a)
    scene.render.filepath = os.path.join(OUT, f"{name}.png")
    bpy.ops.render.render(write_still=True)

faces = sum(len(o.data.polygons) for o in vis)
print(f"PREVIEW: {len(vis)} meshes, {faces} faces -> {OUT}")
