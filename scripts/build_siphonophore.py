"""
Build the 3D Trench siphonophore (P12z) in Blender 5.3.

  blender --background --python scripts/build_siphonophore.py

Writes docs/art/creatures3d/siphonophore.blend and src/art/creatures3d/siphonophore.glb.
Concept: local-evidence/P12z/creature-1.png (Qwen 2.1): a long drifting chain of translucent amber bells,
each with a pale amber lantern, trailing fine tentacles. Light is amber and gold only.
"""

import math
import os
import sys

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "creatures3d")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import glowkit  # noqa: E402
from mathutils import Matrix  # noqa: E402
from kit import TAU, V, clamp, frame, hexc, lathe, lerp, mix, nz, spline, sphere, sstep, tube  # noqa: E402

N_BELLS = 13
BELL_LEN = 0.118
BELL_R = 0.050

GLASS_REAR = hexc("#8a4e12")
GLASS_MID = hexc("#d98a1c")
GLASS_TOP = hexc("#f6c458")
LANTERN_CORE = hexc("#ffe9a0")
LANTERN_EDGE = hexc("#ff9a28")
STEM = hexc("#7a4a22")
THREAD = hexc("#f2a63a")
THREAD_TIP = hexc("#7a3c10")


def spine_pt(s):
    x = lerp(-0.5, 0.5, s)
    z = 0.105 * math.sin(TAU * (s * 0.95) + 0.5) - 0.035 * (s - 0.5)
    return V(x, 0.0, z)


def build():
    m = glowkit.GlowModel("siphonophore", 1.0)
    centres = [spine_pt(i / (N_BELLS - 1)) for i in range(N_BELLS)]
    path = spline(centres)

    # ---- bones: one per bell along the chain ----
    names = []
    for i in range(N_BELLS):
        head = centres[i]
        tail = centres[i + 1] if i < N_BELLS - 1 else centres[i] + (centres[i] - centres[i - 1])
        m.bone(f"Seg{i}", head, tail, names[-1] if names else None)
        names.append(f"Seg{i}")

    glass = m.part("bell_glass", None)
    lantern = m.part("lantern_amber", None)
    thread = m.part("thread_amber", None)
    stem = m.part("stem_bronze", None)

    # chain stem (thin red-bronze cord threading the bells)
    stem.bind = None
    tube(stem, [spine_pt(i / 24.0) for i in range(25)], lambda t: 0.0048 * (1.0 - 0.3 * t), segs=5, nt=24,
         color=STEM)

    for i in range(N_BELLS):
        s = i / (N_BELLS - 1)
        c = centres[i]
        T = (spine_pt(min(1.0, s + 0.01)) - spine_pt(max(0.0, s - 0.01))).normalized()
        grow = 0.86 + 0.24 * sstep(0.0, 0.9, s) - 0.08 * math.sin(i * 2.1)  # bells swell toward the swimming end
        L = BELL_LEN * grow
        R = BELL_R * grow
        M = frame(c, T, V(0, -1, 0))
        # translucent egg-shaped bell with a small dimple at the rear where it joins the chain
        prof = []
        rings = 11
        for k in range(rings + 1):
            th = math.pi * k / rings
            r = R * math.sin(th) * (1.0 + 0.10 * math.cos(th))
            z = -math.cos(th) * L * 0.5
            if k == 0:
                z += 0.30 * L
            elif k == 1:
                z += 0.08 * L
            prof.append((r, z))

        Minv = M.inverted()

        def gcol(p, k, c=c, T=T, R=R, L=L, Minv=Minv):
            h = (p - c).dot(T) / L + 0.5
            up = clamp((p.z - c.z) / R * 0.5 + 0.5)
            q = Minv @ p
            ang = math.atan2(q.y, q.x)
            vein = clamp(math.sin(ang * 6.0 + i) ** 6)  # soft longitudinal ridges
            col = mix(GLASS_REAR, GLASS_MID, sstep(0.0, 0.8, h))
            col = mix(col, GLASS_TOP, up * 0.55 * (0.4 + 0.6 * h))
            col = mix(col, GLASS_REAR, vein * 0.45)
            return mix(col, GLASS_TOP, sstep(0.82, 1.0, h) * 0.35)

        lathe(glass, M @ Matrix.Diagonal((1.0, 0.92, 1.0, 1.0)), prof, segs=18, colfn=gcol)

        # warm lantern inside, tucked toward the rear of the bell
        lc = c + T * (-0.012 * grow) + V(0, 0, -0.004)
        sphere(lantern, lc, 0.0185 * grow, segs=10, rings=6, scale=(0.95, 0.9, 1.3), M=frame(lc, T, V(0, -1, 0)),
               colfn=lambda p, k, lc=lc, g=grow: mix(LANTERN_EDGE, LANTERN_CORE, 1.0 - clamp((p - lc).length / (0.022 * g))))

        # a few pale buds on the stem between bells (gonophores)
        for j in range(3):
            bp = c + T * (L * 0.5 + 0.004 * j) + V(0, 0.006 * (j - 1), -0.012 - 0.006 * j)
            sphere(lantern, bp, 0.0058, segs=5, rings=3, color=LANTERN_CORE)

        # fine trailing tentacles: thin, wispy, swept back and down
        nth = 9
        for j in range(nth):
            side = (j / (nth - 1) - 0.5) * 2.0
            root = c + V(0, 1, 0) * (side * R * 0.45) + V(0, 0, -R * 0.62) - T * (L * (0.12 + 0.12 * abs(side)))
            ln = 0.15 + 0.10 * (nz(V(i, j, 3.3), 1.3) * 0.5 + 0.5) + 0.04 * (1 - abs(side))
            ph = i * 1.9 + j * 2.3
            wig = 0.016 * math.sin(ph)
            pts = [
                root,
                root + V(-0.018, wig * 0.6, -ln * 0.30),
                root + V(-0.046, -wig, -ln * 0.62),
                root + V(-0.082, wig * 0.8, -ln),
            ]
            tube(thread, pts, lambda t: lerp(0.0034, 0.0009, t), segs=3, nt=6,
                 colfn=lambda t, a, p: mix(THREAD, THREAD_TIP, t * t))
    # Parts use the kit's automatic skinning (nearest bone segments), so each bell follows its own bone.
    # ---- animation: a slow undulation travelling down the chain ----
    def drift(ph):
        pose = {}
        w = TAU * ph
        for i, nme in enumerate(names):
            pose[nme] = ((0.045 * math.sin(w - 0.7 * i + 1.0), 0.16 * math.sin(w - 0.62 * i), 0.05 * math.sin(w - 0.5 * i)),
                         (0, 0, 0))
        return pose

    m.anim("Drift", drift, 48)
    return m


if __name__ == "__main__":
    build().save()
