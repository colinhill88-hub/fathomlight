"""
Build the procedural 3D Glass Fangfish (P12p) in Blender 5.3.

Run from the repository root:
  blender --background --python scripts/build_fangfish.py

Writes:
  docs/art/creatures3d/fangfish.blend   (editable source with rig and Swim action)
  src/art/creatures3d/fangfish.glb      (quantized glTF 2.0 binary, <1.5k tris)

Concept reference: local-evidence/P12p/source/fangfish-concept.png (Qwen 2.1 seed 201830 v3).
Glow palette strictly pale lime, chartreuse and warm white (never cyan, violet or magenta).
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "creatures3d")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import kit  # noqa: E402
from kit import (  # noqa: E402
    TAU,
    V,
    Loft,
    Model,
    bump,
    clamp,
    frame,
    hexc,
    lathe,
    lerp,
    material,
    mix,
    profile,
    round_end,
    sphere,
    spline,
    sstep,
    to_lin,
    tube,
)

# Custom materials for the glass fangfish (added at runtime; leaves kit.py untouched).
# Glow colours strictly pale lime / chartreuse / warm white (no cyan, violet, magenta).
kit.KINDS["fang_glass"] = dict(rough=0.10, alpha=0.23)
kit.KINDS["fang_fin"] = dict(rough=0.20, alpha=0.35)
kit.KINDS["fang_bone"] = dict(rough=0.40)
kit.KINDS["fang_eye_pupil"] = dict(rough=0.04)
kit.KINDS["fang_glow_lime"] = dict(rough=0.16, emit=hexc("#ccff66"))

# Palette (sRGB) — smoky abyssal slate glass, pale bone, faint warm organ, chartreuse/lime/warm-white glow
GLASS_DARK = hexc("#1b2422")
GLASS_MID = hexc("#3c4b47")
GLASS_RIM = hexc("#9cb2a6")
GLASS_HEAD = hexc("#7c8776")
BONE = hexc("#dde3d5")
BONE_SHADE = hexc("#889488")
SOCKET_DARK = hexc("#25302c")
ORGAN_WARM = hexc("#c8a878")
ORGAN_SOFT = hexc("#867054")
TOOTH = hexc("#f5f3e9")
FIN_BASE = hexc("#465650")
FIN_RAY = hexc("#c4d2c4")
FIN_TIP = hexc("#283230")
LIME_CORE = hexc("#f0ffb6")
LIME_MID = hexc("#b8f04e")
LIME_SOFT = hexc("#92c44a")
LIME_EDGE = hexc("#689234")
LURE_CORE = hexc("#fcffe6")
STALK_COL = hexc("#c6e47c")
PUPIL_COL = hexc("#060908")


def single_sheet(part, F, nu, nv, colfn):
    """Single-sided curved membrane (uses double-sided blend rendering; half the tris)."""
    grid = []
    for i in range(nu + 1):
        u = i / nu
        row = []
        for j in range(nv + 1):
            v = j / nv
            p = F(u, v)
            row.append(part.vert(p, colfn(u, v, p)))
        grid.append(row)
    for i in range(nu):
        for j in range(nv):
            part.face([grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]])


def needle_fang(part, root, direction, length, r, curve, color=TOOTH):
    """Ultra-lean 3-sided curved needle fang (6 tris per tooth)."""
    d = direction.normalized()
    xh = V(0, 1, 0) if abs(d.y) < 0.9 else V(1, 0, 0)
    u = (xh - d * xh.dot(d)).normalized()
    w = d.cross(u)
    base_ring = []
    mid_ring = []
    p0 = root - d * (r * 0.6)
    p1 = root + d * (length * 0.50) + curve * 0.35
    p2 = root + d * length + curve
    for k in range(3):
        a = TAU * k / 3.0
        off = u * math.cos(a) + w * math.sin(a)
        base_ring.append(part.vert(p0 + off * r, mix(color, BONE_SHADE, 0.25)))
        mid_ring.append(part.vert(p1 + off * (r * 0.44), color))
    tip = part.vert(p2, (1.0, 1.0, 0.96))
    for k in range(3):
        k2 = (k + 1) % 3
        part.face([base_ring[k], base_ring[k2], mid_ring[k2], mid_ring[k]])
        part.face([mid_ring[k], mid_ring[k2], tip])


def rib_arc(part, spine_pt, side_sign, length, back_sweep, width, color=BONE):
    """Delicate curved interior rib arcing smoothly downward and backward (3 tris per rib)."""
    s = side_sign
    p0 = spine_pt + V(0.0, s * 0.005, 0.0)
    p1 = spine_pt + V(-back_sweep * 0.42, s * width, -length * 0.48)
    p2 = spine_pt + V(-back_sweep, s * width * 0.36, -length)
    t_off = V(0.0036, 0.0, 0.0012)
    v0a = part.vert(p0 + t_off, color)
    v0b = part.vert(p0 - t_off, BONE_SHADE)
    v1a = part.vert(p1 + t_off * 0.65, color)
    v1b = part.vert(p1 - t_off * 0.65, BONE_SHADE)
    v2 = part.vert(p2, mix(color, LIME_SOFT, 0.28))
    if s > 0:
        part.face([v0a, v0b, v1b, v1a])
        part.face([v1a, v1b, v2])
    else:
        part.face([v0b, v0a, v1a, v1b])
        part.face([v1b, v1a, v2])


def neural_spine(part, spine_pt, length, back_sweep, color=BONE):
    """Fine neural spine sweeping upward and backward from the vertebra (1 tri)."""
    p0 = spine_pt + V(0.0032, 0.0, 0.003)
    p1 = spine_pt + V(-0.0032, 0.0, 0.003)
    p2 = spine_pt + V(-back_sweep, 0.0, length)
    v0 = part.vert(p0, color)
    v1 = part.vert(p1, BONE_SHADE)
    v2 = part.vert(p2, mix(color, GLASS_RIM, 0.35))
    part.face([v0, v1, v2])


class FangfishModel(Model):
    """Model subclass that skips heavy occlusion-baking on inner/glass/emissive parts."""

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
            if k in ("fang_glass", "fang_fin"):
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
        print(f"  {self.name}: {len(me.vertices)} verts, {tris} tris, {len(kinds)} materials")
        self._animate(arm)
        return arm, ob


def build_fangfish():
    m = FangfishModel("fangfish", 1.0)
    # Axes: +X forward (snout +0.46), -X tail (-0.34 body, -0.63 forked tail tips), +Z up, -Y faces camera.
    X0, X1 = -0.34, 0.455
    body_bones = ["Head", "Spine0", "Spine1", "Spine2"]

    # ------------------------------------------------------------------
    # 1. Translucent outer glass body (sloped viperfish brow, oversized head, sleek tapering torso)
    # ------------------------------------------------------------------
    ry = profile([
        (0.00, 0.025),
        (0.14, 0.039),
        (0.35, 0.072),
        (0.56, 0.114),
        (0.71, 0.146),
        (0.80, 0.132),
        (0.89, 0.084),
        (0.96, 0.038),
        (1.00, 0.012),
    ])
    rx = profile([
        (0.00, 0.012),
        (0.16, 0.024),
        (0.42, 0.048),
        (0.66, 0.080),
        (0.79, 0.086),
        (0.90, 0.058),
        (1.00, 0.018),
    ])

    def spine_curve(t):
        # Smooth predatory shoulder arch sloping cleanly at ~40 deg down into a sharp upper snout tip
        x = lerp(X0, X1, t)
        z = 0.024 * math.sin(t * math.pi) + 0.022 * bump(t, 0.70, 0.22) - 0.056 * sstep(0.76, 1.0, t)
        return V(x, 0.0, z)

    def body_rmod(t, a):
        s = math.sin(a)
        k = round_end(t, 0.025, 0.04)
        # Dramatic gaping upper mouth cavity sloping back from snout tip to jaw hinge
        if t > 0.67 and s < 0.05:
            cut = sstep(0.67, 0.87, t) * sstep(0.05, -0.50, s)
            k *= 1.0 - 0.76 * cut
        # Subtle dorsal crest
        if s > 0.55:
            k *= 1.0 + 0.08 * sstep(0.55, 0.95, s) * sstep(0.32, 0.76, t)
        return k

    lo = Loft(spine_curve, rx, ry, power=2.05, rmod=body_rmod, nt=14, na=10)

    def glass_col(t, a, p):
        s = math.sin(a)
        c = mix(GLASS_MID, GLASS_DARK, sstep(0.10, 0.82, s))
        c = mix(c, GLASS_HEAD, sstep(0.62, 0.88, t) * (0.45 + 0.35 * (1.0 - abs(s))))
        c = mix(c, GLASS_RIM, (1.0 - abs(s)) * 0.28)
        belly_glow = sstep(-0.22, -0.88, s) * sstep(0.08, 0.26, t) * (1.0 - sstep(0.60, 0.72, t))
        c = mix(c, LIME_EDGE, belly_glow * 0.50)
        gill = bump(t, 0.66, 0.035) * (1.0 - abs(s))
        c = mix(c, GLASS_RIM, gill * 0.52)
        return c

    glass_body = m.part("fang_glass", body_bones)
    lo.build(glass_body, glass_col)

    # ------------------------------------------------------------------
    # 2. Projecting underbite lower jaw (hinged to Jaw bone)
    # ------------------------------------------------------------------
    hinge = V(0.18, 0.0, -0.095)
    chin = V(0.472, 0.0, -0.068)  # projects cleanly ahead of snout tip for classic fangfish underbite
    jaw_path = spline([hinge, V(0.33, 0.0, -0.118), chin])
    jaw_lo = Loft(
        jaw_path,
        lambda t: lerp(0.066, 0.024, t) * round_end(t, 0.12, 0.14),
        lambda t: lerp(0.024, 0.014, t) * round_end(t, 0.12, 0.14),
        power=2.2,
        rmod=lambda t, a: 1.0 - 0.35 * max(0.0, math.sin(a)),
        nt=5,
        na=6,
    )
    jaw_part = m.part("fang_glass", "Jaw")
    jaw_lo.build(jaw_part, lambda t, a, p: mix(GLASS_HEAD, GLASS_RIM, sstep(0.2, 0.9, t) * 0.45))

    jaw_bone = m.part("fang_bone", "Jaw")
    for sgn in (-1, 1):
        pts = [
            hinge + V(0.008, sgn * 0.054, 0.006),
            V(0.33, sgn * 0.042, -0.100),
            chin + V(-0.008, sgn * 0.012, 0.004),
        ]
        tube(jaw_bone, pts, lambda t: lerp(0.0068, 0.0044, t), segs=4, nt=4, color=BONE)

    # ------------------------------------------------------------------
    # 3. Needle fangs (5 upper pairs + 5 lower underbite pairs)
    # ------------------------------------------------------------------
    teeth = m.part("fang_bone", None)
    up_specs = [
        (0.96, 0.064, 0.0056, 0.015),
        (0.91, 0.048, 0.0046, 0.028),
        (0.85, 0.052, 0.0050, 0.038),
        (0.79, 0.036, 0.0042, 0.046),
        (0.73, 0.026, 0.0034, 0.052),
    ]
    for t_u, tlen, tr, y_off in up_specs:
        c_pt = spine_curve(t_u)
        z_lip = c_pt.z - ry(t_u) * 0.14
        for sgn in (-1, 1):
            root = V(c_pt.x, sgn * y_off, z_lip)
            needle_fang(teeth, root, V(0.08, -sgn * 0.08, -1.0), tlen, tr, V(-tlen * 0.25, 0.0, 0.0))

    low_specs = [
        (0.95, 0.058, 0.0054, 0.014),
        (0.83, 0.040, 0.0044, 0.026),
        (0.69, 0.044, 0.0046, 0.036),
        (0.53, 0.028, 0.0038, 0.044),
        (0.37, 0.020, 0.0032, 0.050),
    ]
    for t_l, tlen, tr, y_off in low_specs:
        jp = jaw_path(t_l)
        for sgn in (-1, 1):
            root = V(jp.x, sgn * y_off, jp.z + 0.010)
            needle_fang(teeth, root, V(0.12, -sgn * 0.08, 1.0), tlen, tr, V(-tlen * 0.28, 0.0, 0.0))

    teeth.bind = lambda p: (
        {"Jaw": 1.0} if p.z < -0.058 + (p.x - 0.18) * 0.06 else {"Head": 1.0}
    )

    # ------------------------------------------------------------------
    # 4. Inner skeleton (vertebral spine, curved ribcage, gill arch, faint warm organ)
    # ------------------------------------------------------------------
    skel = m.part("fang_bone", body_bones)
    spine_pts = [spine_curve(t) + V(0.0, 0.0, 0.010 * (1.0 - t)) for t in (0.01, 0.20, 0.42, 0.62, 0.76)]
    tube(
        skel,
        spine_pts,
        lambda t: lerp(0.006, 0.0145, sstep(0.0, 0.85, t)),
        segs=5,
        nt=8,
        colfn=lambda t, a, p: mix(BONE_SHADE, BONE, 0.55 + 0.45 * math.sin(a)),
    )
    for sgn in (-1, 1):
        arch = [
            V(0.22, sgn * 0.052, 0.072),
            V(0.16, sgn * 0.060, -0.004),
            V(0.19, sgn * 0.046, -0.082),
        ]
        tube(skel, arch, lambda t: 0.0070 * (0.7 + 0.3 * math.sin(t * math.pi)), segs=4, nt=4, color=BONE)

    for i in range(8):
        u = i / 7.0
        t = lerp(0.13, 0.61, u)
        sp = spine_curve(t) + V(0.0, 0.0, 0.010 * (1.0 - t))
        rib_len = ry(t) * lerp(0.68, 1.00, math.sin(u * math.pi * 0.85 + 0.25))
        rib_w = rx(t) * 0.64
        sweep = lerp(0.026, 0.052, u)
        for sgn in (-1, 1):
            rib_arc(skel, sp, sgn, rib_len, sweep, rib_w, color=mix(BONE, BONE_SHADE, 0.18))

    for i in range(7):
        u = i / 6.0
        t = lerp(0.12, 0.64, u)
        sp = spine_curve(t) + V(0.0, 0.0, 0.010 * (1.0 - t))
        nlen = ry(t) * lerp(0.55, 0.78, math.sin(u * math.pi * 0.8 + 0.2))
        neural_spine(skel, sp, nlen, lerp(0.028, 0.048, u), color=BONE)

    # Faint warm translucent organ mass tucked subtly behind gill arch
    organ = m.part("fang_fin", ["Head", "Spine0"])
    sphere(
        organ,
        V(0.145, 0.0, -0.018),
        0.042,
        segs=6,
        rings=4,
        scale=(1.25, 0.65, 0.88),
        colfn=lambda p, k: mix(ORGAN_SOFT, ORGAN_WARM, sstep(-0.045, 0.03, p.z)),
    )

    # ------------------------------------------------------------------
    # 5. Oversized glowing pale-lime eyes inside smooth dark-backed bone orbital sockets
    # ------------------------------------------------------------------
    eye_socket = m.part("fang_bone", "Head")
    eye_glow = m.part("fang_glow_lime", "Head")
    eye_pupil = m.part("fang_eye_pupil", "Head")
    for sgn in (-1, 1):
        ec = V(0.312, sgn * 0.044, 0.038)
        look = V(0.18, sgn * 0.96, 0.08).normalized()
        M_eye = frame(ec, look, V(0, 0, 1))
        r_eye = 0.042
        # Smooth 12-sided opaque orbital cup & bone bezel: frames the eye cleanly AND hides far-eye back!
        prof_cup = [
            (0.0, -r_eye * 0.42),
            (r_eye * 0.96, -r_eye * 0.26),
            (r_eye * 1.12, r_eye * 0.10),
            (r_eye * 0.98, r_eye * 0.20),
            (r_eye * 0.88, r_eye * 0.05),
        ]
        lathe(
            eye_socket,
            M_eye,
            prof_cup,
            segs=10,
            colfn=lambda p, k: mix(SOCKET_DARK, mix(BONE, GLASS_HEAD, 0.3), sstep(1.0, 3.0, float(k))),
        )
        # Front-facing glowing pale-lime iris dome (open back so far eye never glows through skull!)
        prof_i = [
            (r_eye * 0.94, r_eye * 0.08),
            (r_eye * 0.86, r_eye * 0.30),
            (r_eye * 0.56, r_eye * 0.48),
            (0.0, r_eye * 0.54),
        ]
        lathe(
            eye_glow,
            M_eye,
            prof_i,
            segs=10,
            colfn=lambda p, k: mix(LIME_EDGE, LIME_CORE, clamp(k / 2.2)),
        )
        # Deep glossy dark pupil dome
        pc = ec + look * (r_eye * 0.38)
        M_pup = frame(pc, look, V(0, 0, 1))
        r_pup = 0.022
        prof_p = [
            (r_pup, 0.0),
            (r_pup * 0.72, r_pup * 0.34),
            (0.0, r_pup * 0.45),
        ]
        lathe(eye_pupil, M_pup, prof_p, segs=8, color=PUPIL_COL)

    # ------------------------------------------------------------------
    # 6. Row of glowing pale-lime / chartreuse photophores along belly line
    # ------------------------------------------------------------------
    photo = m.part("fang_glow_lime", body_bones)
    n_photo = 9
    for i in range(n_photo):
        u = i / (n_photo - 1)
        t = lerp(0.11, 0.62, u)
        c_pt = spine_curve(t)
        z_p = c_pt.z - ry(t) * lerp(0.68, 0.82, math.sin(u * math.pi * 0.72 + 0.28))
        r_p = lerp(0.0085, 0.0148, sstep(0.0, 0.65, u))
        sphere(
            photo,
            V(c_pt.x, 0.0, z_p),
            r_p,
            segs=4,
            rings=3,
            scale=(1.05, 1.30 + 0.5 * u, 1.0),
            colfn=lambda p, k, zp=z_p: mix(LIME_MID, LIME_CORE, sstep(zp - 0.010, zp + 0.008, p.z)),
        )

    # ------------------------------------------------------------------
    # 7. Graceful curled chin lure stalk & glowing warm-white/pale-lime bulb
    # ------------------------------------------------------------------
    stalk = m.part("fang_bone", "Lure")
    lure_start = chin + V(-0.068, 0.0, -0.020)
    lure_pts = [
        lure_start,
        lure_start + V(-0.026, 0.0, -0.048),
        lure_start + V(0.010, 0.0, -0.088),
        lure_start + V(0.028, 0.0, -0.125),
        lure_start + V(0.006, 0.0, -0.162),
        lure_start + V(0.030, 0.0, -0.194),
    ]
    tube(stalk, lure_pts, lambda t: lerp(0.0044, 0.0024, t), segs=3, nt=9, color=STALK_COL)
    lure_bulb = m.part("fang_glow_lime", "Lure")
    sphere(
        lure_bulb,
        lure_pts[-1] + V(0.006, 0.0, -0.010),
        0.020,
        segs=6,
        rings=4,
        colfn=lambda p, k: LURE_CORE,
    )

    # ------------------------------------------------------------------
    # 8. Ribbon-thin pointed trailing fins & sweeping forked tail
    # ------------------------------------------------------------------
    def fin_color(u, v, rays=6):
        ray = abs(math.sin(u * math.pi * rays)) ** 3
        c = mix(FIN_BASE, FIN_RAY, ray * 0.74 * (1.0 - 0.35 * v))
        c = mix(c, FIN_TIP, sstep(0.62, 1.0, v) * 0.52)
        return c

    # 8a. Spiky swept-back anterior dorsal spines (3 delicate translucent swept needles + wispy web!)
    dorsal1 = m.part("fang_fin", ["Head", "Spine0", "Spine1"])
    for k, (t_sp, h_sp, sw_sp) in enumerate([(0.65, 0.145, 0.22), (0.58, 0.130, 0.20), (0.51, 0.095, 0.16)]):
        r0 = spine_curve(t_sp) + V(0.0, 0.0, ry(t_sp) * 0.90)
        r1 = spine_curve(t_sp - 0.055) + V(0.0, 0.0, ry(t_sp - 0.055) * 0.88)
        tip = r0 + V(-sw_sp, 0.0, h_sp)

        def f_sp(u, v, a=r0, b=r1, tp=tip):
            base = a.lerp(b, u)
            # Converge tightly toward the sharp swept needle tip
            end = tp.lerp(b + V(-0.04, 0.0, 0.02), u * 0.72)
            p = base.lerp(end, v)
            p.z += 0.016 * math.sin(v * math.pi) * (1.0 - u)
            return p

        single_sheet(dorsal1, f_sp, 2, 2, lambda u, v, p: mix(FIN_RAY, FIN_TIP, clamp(u * 0.65 + v * 0.45)))

    # 8b. Falcate swept-back posterior dorsal fin (sharp high crest sweeping concavely to a trailing tip!)
    dorsal2 = m.part("fang_fin", ["Spine1", "Spine2"])

    def f_dorsal2(u, v):
        # u=0 rear root, u=1 leading root; tip sweeps sharply back from leading edge with concave trailing edge
        t = lerp(0.18, 0.45, u)
        r = spine_curve(t) + V(0.0, 0.0, ry(t) * 0.88)
        lead_tip = spine_curve(0.45) + V(-0.26, 0.0, 0.165)
        rear_edge = spine_curve(0.18) + V(-0.09, 0.0, 0.068)
        # Concave sweep between lead_tip (u=1) and rear_edge (u=0)
        edge = rear_edge.lerp(lead_tip, u ** 0.72)
        edge.x += 0.032 * math.sin(u * math.pi)  # pull middle edge inward for graceful concave scythe look!
        edge.z -= 0.014 * math.sin(u * math.pi)
        return r.lerp(edge, v)

    single_sheet(dorsal2, f_dorsal2, 4, 2, lambda u, v, p: fin_color(u, v, 5))

    # 8c. Falcate swept-back anal fin (mirrors posterior dorsal)
    anal = m.part("fang_fin", ["Spine1", "Spine2"])

    def f_anal(u, v):
        t = lerp(0.14, 0.36, u)
        r = spine_curve(t) + V(0.0, 0.0, -ry(t) * 0.84)
        lead_tip = spine_curve(0.36) + V(-0.24, 0.0, -0.155)
        rear_edge = spine_curve(0.14) + V(-0.07, 0.0, -0.058)
        edge = rear_edge.lerp(lead_tip, u ** 0.72)
        edge.x += 0.028 * math.sin(u * math.pi)
        edge.z += 0.012 * math.sin(u * math.pi)
        return r.lerp(edge, v)

    single_sheet(anal, f_anal, 4, 2, lambda u, v, p: fin_color(u, v, 4))

    # 8d. Long whisper-thin pointed pelvic ribbon fins
    pelvic = m.part("fang_fin", "Pelvic")
    for sgn in (-1, 1):
        def f_pelvic(u, v, s=sgn):
            t = lerp(0.42, 0.54, u)
            r = spine_curve(t) + V(0.0, s * rx(t) * 0.28, -ry(t) * 0.86)
            anchor = spine_curve(0.48) + V(-0.26, s * 0.038, -0.24)
            p = r.lerp(anchor, v)
            p.x += (u - 0.5) * 0.048 * (1.0 - v * 0.90)
            p.z -= 0.022 * math.sin(v * math.pi)
            return p

        single_sheet(pelvic, f_pelvic, 2, 3, lambda u, v, p: fin_color(u, v, 3))

    # 8e. Long pointed swept-back pectoral ribbon fins behind gills
    for sgn, bname in ((-1, "PecL"), (1, "PecR")):
        pec = m.part("fang_fin", bname)

        def f_pec(u, v, s=sgn):
            t = lerp(0.56, 0.65, u)
            r = spine_curve(t) + V(0.0, s * rx(t) * 0.74, -ry(t) * (0.28 + 0.42 * (1.0 - u)))
            anchor = spine_curve(0.60) + V(-0.27, s * 0.092, -0.22)
            p = r.lerp(anchor, v)
            p.x += (u - 0.5) * 0.048 * (1.0 - v * 0.88)
            p.y += s * 0.018 * math.sin(v * math.pi)
            p.z -= 0.018 * math.sin(v * math.pi)
            return p

        single_sheet(pec, f_pec, 2, 3, lambda u, v, p: fin_color(u, v, 4))

    # 8f. Broad, deeply-forked sweeping caudal (tail) fin
    caudal = m.part("fang_fin", ["Spine2", "Tail"])

    def f_caudal(u, v):
        ang = lerp(-1.0, 1.0, u)
        root = V(X0 + 0.014, 0.0, ang * 0.025)
        lobe = abs(ang)
        reach = lerp(0.095, 0.295, lobe ** 1.15)
        spread = ang * lerp(0.036, 0.225, lobe ** 0.82)
        tip = V(X0 - reach, 0.0, spread)
        p = root.lerp(tip, v)
        p.z += ang * 0.016 * math.sin(v * math.pi) * lobe
        return p

    single_sheet(caudal, f_caudal, 6, 2, lambda u, v, p: fin_color(u, v, 8))

    # ------------------------------------------------------------------
    # 9. Armature (10 bones) & seamless looping Swim animation
    # ------------------------------------------------------------------
    m.bone("Head", V(0.14, 0.0, 0.01), V(0.45, 0.0, 0.00))
    m.bone("Jaw", hinge, chin, "Head")
    m.bone("Lure", lure_start, lure_pts[-1], "Jaw")
    m.bone("Spine0", V(0.14, 0.0, 0.01), V(-0.02, 0.0, 0.01), "Head")
    m.bone("Spine1", V(-0.02, 0.0, 0.01), V(-0.18, 0.0, 0.005), "Spine0")
    m.bone("Spine2", V(-0.18, 0.0, 0.005), V(X0, 0.0, 0.0), "Spine1")
    m.bone("Tail", V(X0, 0.0, 0.0), V(X0 - 0.25, 0.0, 0.0), "Spine2")
    m.bone("Pelvic", V(0.04, 0.0, -0.09), V(-0.18, 0.0, -0.25), "Spine0")
    m.bone("PecL", V(0.16, -0.06, -0.04), V(-0.06, -0.14, -0.18), "Head")
    m.bone("PecR", V(0.16, 0.06, -0.04), V(-0.06, 0.14, -0.18), "Head")

    def swim(ph):
        w = TAU * ph
        pose = {
            "Head": (0.0, 0.0, 0.050 * math.sin(w + 0.5)),
            "Spine0": (0.0, 0.0, 0.12 * math.sin(w - 0.5)),
            "Spine1": (0.0, 0.0, 0.22 * math.sin(w - 1.35)),
            "Spine2": (0.0, 0.0, 0.30 * math.sin(w - 2.2)),
            "Tail": (0.0, 0.0, 0.38 * math.sin(w - 3.0)),
            "Jaw": (0.0, 0.07 * (0.5 + 0.5 * math.sin(w)), 0.0),
            "Lure": (0.14 * math.sin(w - 1.1), 0.18 * math.sin(w - 0.8), 0.12 * math.sin(w - 1.5)),
            "Pelvic": (0.10 * math.sin(w - 1.6), 0.18 * math.sin(w - 1.2), 0.20 * math.sin(w - 1.8)),
            "PecL": (0.14 * math.sin(w - 0.4), 0.20 * math.sin(w - 0.9), 0.16 * math.sin(w - 0.7)),
            "PecR": (-0.14 * math.sin(w - 0.4), 0.20 * math.sin(w - 0.9), -0.16 * math.sin(w - 0.7)),
        }
        return pose

    m.anim("Swim", swim, 48)
    return m


if __name__ == "__main__":
    build_fangfish().save()
