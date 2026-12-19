"""
Shared pieces for the P12z Trench bioluminescent creatures (siphonophore, vampire squid, pyrosome, sea pen).

Adds glow materials to `kit.KINDS` (amber, gold, lime, deep red only - never cyan, blue, violet, pink or
magenta, which belong to the Choir) and a `GlowModel` that skips occlusion baking (the baked sprite sheets
get their depth from the ink outline and the rim light in the game's creature shader instead).

Axes follow kit.py: +X forward, +Z up, -Y faces the camera in the game's side view.
"""

import os
import sys

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import kit  # noqa: E402
from kit import Model, hexc, material, to_lin  # noqa: E402

# Translucent shells and threads are "see-through" (alpha blend, no ink outline); the rest are opaque.
kit.KINDS["bell_glass"] = dict(rough=0.08, alpha=0.40)
kit.KINDS["thread_amber"] = dict(rough=0.30, alpha=0.62, emit=hexc("#ffc060"))
kit.KINDS["lantern_amber"] = dict(rough=0.25, emit=hexc("#ffb040"))
kit.KINDS["stem_bronze"] = dict(rough=0.5)
kit.KINDS["squid_skin"] = dict(rough=0.42)
kit.KINDS["squid_web"] = dict(rough=0.5)
kit.KINDS["squid_eye"] = dict(rough=0.05)
kit.KINDS["photophore_gold"] = dict(rough=0.2, emit=hexc("#ffcf5a"))
# Pyrosome (P12z.1): a see-through pale gold-green colony. Veil (outer tunic), lumen (inner wall), zooid points, rim.
kit.KINDS["pyro_veil"] = dict(rough=0.25, alpha=0.13, emit=hexc("#6f8a3a"))
kit.KINDS["pyro_lumen"] = dict(rough=0.6, alpha=0.26, emit=hexc("#c8a040"))
kit.KINDS["zooid_point"] = dict(rough=0.25, alpha=0.92, emit=hexc("#f4e888"))
kit.KINDS["pyro_rim"] = dict(rough=0.2, alpha=0.75, emit=hexc("#ffe9a8"))
kit.KINDS["pen_stalk"] = dict(rough=0.55)
kit.KINDS["pen_frond"] = dict(rough=0.35, emit=hexc("#d08a22"))
kit.KINDS["pen_polyp"] = dict(rough=0.2, emit=hexc("#ffcf55"))
kit.KINDS["pen_base"] = dict(rough=0.6)

SEE = ("bell_glass", "thread_amber", "pyro_veil", "pyro_lumen", "zooid_point", "pyro_rim")


class GlowModel(Model):
    """Model that skips the AO bake (glass and emissive parts would only be darkened by it)."""

    def finish(self, test_pose=False):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        mats = {}
        data = bpy.data.armatures.new(self.name + "Rig")
        arm = bpy.data.objects.new(self.name + "Rig", data)
        bpy.context.scene.collection.objects.link(arm)
        bpy.context.view_layer.objects.active = arm
        arm.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        eb = data.edit_bones
        for name, h, t, parent, deform in self.bones:
            b = eb.new(name)
            b.head, b.tail, b.roll = h, t, 0.0
            b.use_connect = False
            b.use_deform = deform
        for name, h, t, parent, deform in self.bones:
            if parent:
                eb[name].parent = eb[parent]
        bpy.ops.object.mode_set(mode="OBJECT")
        bone_names = [b[0] for b in self.bones]

        out = bmesh.new()
        col = out.verts.layers.float_color.new("Col")
        dl = out.verts.layers.deform.verify()
        kinds = []
        for part in self.parts:
            bm = part.bm
            if not bm.verts:
                continue
            bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=self.length * 1e-5)
            bm.normal_update()
            if part.kind not in kinds:
                kinds.append(part.kind)
            mi = kinds.index(part.kind)
            bm.verts.index_update()
            vm = []
            pcol = part.col
            for v in bm.verts:
                nv = out.verts.new(v.co)
                c = v[pcol]
                nv[col] = (to_lin(c[0]), to_lin(c[1]), to_lin(c[2]), 1.0)
                for b, w in self.weights_at(v.co, part.bind).items():
                    nv[dl][bone_names.index(b)] = w
                vm.append(nv)
            for f in bm.faces:
                try:
                    nf = out.faces.new([vm[v.index] for v in f.verts])
                except ValueError:
                    continue
                nf.material_index = mi
                nf.smooth = True
        out.normal_update()

        me = bpy.data.meshes.new(self.name)
        out.to_mesh(me)
        out.free()
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        for bn in bone_names:
            ob.vertex_groups.new(name=bn)
        for k in kinds:
            mat = material(k, mats)
            if k in SEE:
                try:
                    mat.use_backface_culling = False
                except Exception:  # noqa: BLE001
                    pass
            me.materials.append(mat)
        if "Col" in me.color_attributes:
            me.color_attributes.active_color = me.color_attributes["Col"]
            try:
                me.color_attributes.render_color_index = me.color_attributes.active_color_index
            except Exception:  # noqa: BLE001
                pass
        ob.parent = arm
        mod = ob.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        tris = sum(len(p.vertices) - 2 for p in me.polygons)
        print(f"  {self.name}: {len(me.vertices)} verts, {tris} tris, {len(kinds)} materials, {len(bone_names)} bones")
        self._animate(arm)
        return arm, ob
