"""
Build the 3D Trench sea pen (P12z) in Blender 5.3.

  blender --background --python scripts/build_sea_pen.py

Writes docs/art/creatures3d/sea_pen.blend and src/art/creatures3d/sea_pen.glb.
Concept: local-evidence/P12z/creature-7.png (Qwen 2.1): a golden feather-shaped stalk rooted in silt on a red
base. The `Sway` loop rocks the stalk and sends a slow wave of light up its branches (bright nodes at the
branch roots bloom one pair at a time, bottom to top).
"""

import math
import os
import sys

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "creatures3d")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import glowkit  # noqa: E402
from kit import TAU, V, Loft, clamp, fbm, frame, hexc, lerp, mix, round_end, sheet, sphere, sstep, tube  # noqa: E402

Z0 = 0.16           # where the frond begins
Z1 = 1.00           # tip
NSEG = 7
NLEAF = 24          # per side

STALK = hexc("#b8782a")
STALK_DEEP = hexc("#6a3c12")
LEAF_ROOT = hexc("#9a6420")
LEAF_MID = hexc("#e8b040")
LEAF_TIP = hexc("#fbe39a")
LEAF_EDGE = hexc("#ffd878")
POLYP = hexc("#ffe27a")
POLYP_CORE = hexc("#fff4c2")
BASE_RED = hexc("#b0301c")
BASE_RED_DEEP = hexc("#5c140c")


def build():
    m = glowkit.GlowModel("sea_pen", 1.0)
    seg_z = [lerp(Z0, Z1, i / NSEG) for i in range(NSEG + 1)]
    m.bone("Base", V(0, 0, 0), V(0, 0, Z0))
    prev = "Base"
    for i in range(NSEG):
        m.bone(f"R{i}", V(0, 0, seg_z[i]), V(0, 0, seg_z[i + 1]), prev)
        prev = f"R{i}"
    for i in range(NSEG):
        m.bone(f"P{i}", V(0, 0, seg_z[i]), V(0, 0, seg_z[i + 1]), f"R{i}")

    def rach_bind(p):
        u = clamp((p.z - Z0) / (Z1 - Z0)) * NSEG - 0.5
        if p.z < Z0:
            return {"Base": 1.0}
        i0 = int(math.floor(u))
        f = u - i0
        out = {}
        for i, w in ((i0, 1 - f), (i0 + 1, f)):
            j = max(0, min(NSEG - 1, i))
            out[f"R{j}"] = out.get(f"R{j}", 0.0) + w
        return out

    def node_bind(p):
        u = clamp((p.z - Z0) / (Z1 - Z0)) * NSEG
        j = max(0, min(NSEG - 1, int(u)))
        return {f"P{j}": 1.0}

    stalk = m.part("pen_stalk", None)
    stalk.bind = rach_bind
    leaves = m.part("pen_frond", None)
    leaves.bind = rach_bind
    polyps = m.part("pen_polyp", None)
    polyps.bind = rach_bind
    nodes = m.part("pen_polyp", None)
    nodes.bind = node_bind
    base = m.part("pen_base", "Base")

    # ---- the red, bulbous base planted in the silt ----
    # a squat red rosette of lobes hugging the silt
    bcol = lambda c0: (lambda p, k: mix(BASE_RED_DEEP, BASE_RED, sstep(0.0, 0.08, p.z) * (0.6 + 0.4 * fbm(p, 30.0, 2))))  # noqa: E731
    sphere(base, V(0, 0, 0.032), 0.050, segs=14, rings=8, scale=(1.35, 1.0, 0.85), colfn=bcol(0))
    for k in range(7):
        a = TAU * k / 7 + 0.3
        c0 = V(0.058 * math.cos(a), 0.040 * math.sin(a), 0.018)
        sphere(base, c0, 0.022, segs=8, rings=5, scale=(1.0, 1.0, 0.9), colfn=bcol(0))
    tube(stalk, [V(0, 0, 0.05), V(0.004, 0, 0.12), V(0.002, 0, 0.30), V(-0.002, 0, 0.62), V(0.0, 0, 1.0)],
         lambda t: lerp(0.020, 0.0035, t ** 0.7), segs=8, nt=22,
         colfn=lambda t, a, p: mix(STALK_DEEP, STALK, sstep(0.0, 0.3, t) * (0.7 + 0.3 * math.sin(a))))

    # ---- the feather: alternate pairs of curved fronds ----
    for i in range(NLEAF):
        zf = i / (NLEAF - 1)
        zb = lerp(Z0 + 0.03, Z1 - 0.025, zf)
        Lf = 0.040 + 0.150 * math.sin(math.pi * (zf ** 0.8)) ** 0.9
        wmax = 0.016 + 0.009 * math.sin(math.pi * zf)
        for sgn in (-1, 1):
            zoff = 0.0 if sgn > 0 else 0.0125
            B = V(0, 0, zb + zoff)

            def C(s, B=B, sgn=sgn, Lf=Lf):
                return B + V(sgn * Lf * s * (1.0 - 0.22 * s), 0.0, Lf * (0.58 * s + 0.30 * s * s))

            def F(u, v, C=C, wmax=wmax):
                w = wmax * (math.sin(math.pi * min(1.0, v * 1.06)) ** 0.55) * (1.0 - 0.25 * v)
                p = C(v) + V(0, (u - 0.5) * 2.0 * w, 0)
                p.x += 0.0
                p.z += 0.006 * (1 - abs(2 * u - 1)) * math.sin(v * math.pi)  # slight cupping
                return p

            def fcol(u, v, p, side, zf=zf):
                c = mix(LEAF_ROOT, LEAF_MID, sstep(0.0, 0.5, v))
                c = mix(c, LEAF_TIP, sstep(0.55, 1.0, v) * 0.8)
                edge = abs(2 * u - 1)
                c = mix(c, LEAF_EDGE, sstep(0.55, 1.0, edge) * 0.55)
                return mix(c, LEAF_TIP, 0.18 * zf)

            sheet(leaves, F, 2, 6, lambda u, v: 0.0045 * (1 - 0.6 * v), fcol)
            # dim polyps along the frond edge
            for k in range(3):
                s = 0.38 + 0.26 * k
                pp = C(s) + V(0, 0, 0.004)
                sphere(polyps, pp, 0.0072, segs=5, rings=3,
                       colfn=lambda p, kk, pp=pp: mix(POLYP, POLYP_CORE, 1.0 - clamp((p - pp).length / 0.009)))
            # a bright node at the branch root (these bloom in the travelling wave)
            nodes_p = B + V(sgn * 0.022, 0, 0.012)
            sphere(nodes, nodes_p, 0.0155, segs=6, rings=4,
                   colfn=lambda p, kk, c0=nodes_p: mix(POLYP, POLYP_CORE, 1.0 - clamp((p - c0).length / 0.018)))

    # a terminal tuft of three polyps on the very tip
    for k in range(3):
        sphere(nodes, V(0.006 * (k - 1), 0, Z1 + 0.012 + 0.005 * (1 - abs(k - 1))), 0.010, segs=5, rings=3, color=POLYP_CORE)

    # ---- animation ----
    def sway(ph):
        w = TAU * ph
        pose = {"Base": ((0.0, 0.018 * math.sin(w), 0.0), (0, 0, 0))}
        for i in range(NSEG):
            lag = 0.55 * i
            pose[f"R{i}"] = ((0.02 * math.sin(w - lag + 0.8), 0.075 * math.sin(w - lag * 0.8) + 0.012, 0.0), (0, 0, 0))
            # a wave of light climbing the branches: nodes bloom (scale 0 -> 1) as it passes
            p = lerp(-0.45, 1.45, ph)
            g = math.exp(-(((i + 0.5) / NSEG - p) / 0.17) ** 2)
            sc = clamp(0.03 + 1.05 * g, 0.03, 1.0)
            pose[f"P{i}"] = {"s": (sc, sc, sc)}
        return pose

    m.anim("Sway", sway, 48)
    return m


if __name__ == "__main__":
    build().save()
