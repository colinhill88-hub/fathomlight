"""
Build the 3D Trench vampire squid (P12z) in Blender 5.3.

  blender --background --python scripts/build_vampire_squid.py

Writes docs/art/creatures3d/vampire_squid.blend and src/art/creatures3d/vampire_squid.glb.
Concept: local-evidence/P12z/creature-5.png (Qwen 2.1): deep red body, webbed cloak between eight arms,
a gold photophore at every arm tip. The cloak trails behind the head like a cape, so it reads from the
game's side view; a `Pulse` loop closes and re-opens it (the game raises the tip glow on the pulse).
"""

import math
import os
import sys

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "creatures3d")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import glowkit  # noqa: E402
from kit import TAU, V, Loft, clamp, fbm, frame, hexc, lerp, mix, nz, round_end, sheet, sphere, sstep, tube, profile  # noqa: E402
from mathutils import Matrix  # noqa: E402

N_ARMS = 8
ARM0 = V(0.105, 0.0, 0.0)  # where the arms leave the head (x), radial offset in ARM_R0

BODY_DARK = hexc("#4a080c")
BODY_MID = hexc("#8c1a14")
BODY_LIGHT = hexc("#b83a22")
WEB_IN = hexc("#7a1210")
WEB_EDGE = hexc("#c4422a")
WEB_DARK = hexc("#3a0508")
GOLD = hexc("#ffd36a")
GOLD_CORE = hexc("#fff2b8")
EYE_RING = hexc("#c8923a")
EYE_DARK = hexc("#120405")


ARM_L = [1.0, 0.86, 1.10, 0.93, 1.06, 0.84, 1.12, 0.92]  # arms are not all the same length


def arm_pt(theta, s, L=1.0):
    """Point on arm centre-line at s in [0, 1]: trails back in a long cape instead of flaring into an umbrella."""
    x = 0.105 - 0.36 * L * (s ** 1.15) - 0.03 * math.sin(s * math.pi)
    r = 0.052 + 0.31 * (s ** 0.92)
    # the tips curl back in a little
    x += -0.050 * L * (s ** 4)
    r -= 0.040 * (s ** 4)
    return V(x, r * math.cos(theta), r * math.sin(theta))


def build():
    m = glowkit.GlowModel("vampire_squid", 0.7)
    theta0 = TAU / N_ARMS * 0.5 + 0.0
    thetas = [theta0 + TAU * k / N_ARMS for k in range(N_ARMS)]

    # ---- rig ----
    m.bone("Body", V(-0.16, 0, 0), V(0.14, 0, 0))
    m.bone("FinL", V(-0.07, -0.08, 0.05), V(-0.10, -0.24, 0.08), "Body")
    m.bone("FinR", V(-0.07, 0.08, 0.05), V(-0.10, 0.24, 0.08), "Body")
    for k, th in enumerate(thetas):
        a0, a1, a2 = arm_pt(th, 0.0, ARM_L[k]), arm_pt(th, 0.42, ARM_L[k]), arm_pt(th, 1.0, ARM_L[k])
        m.bone(f"A{k}a", a0, a1, "Body")
        m.bone(f"A{k}b", a1, a2, f"A{k}a")

    skin = m.part("squid_skin", "Body")      # mantle and head
    arms = m.part("squid_skin", None)          # arms (skinned by angle and distance)
    web = m.part("squid_web", None)
    eyes = m.part("squid_eye", "Body")
    glow = m.part("photophore_gold", None)     # arm-tip photophores
    glint = m.part("photophore_gold", "Body")  # eye glints
    finp = m.part("squid_web", None)

    # ---- mantle: a plump bulb with a slightly pinched head ----
    ry = profile([(0.0, 0.020), (0.12, 0.085), (0.38, 0.118), (0.62, 0.112), (0.82, 0.096), (0.94, 0.074), (1.0, 0.050)])
    rx = profile([(0.0, 0.016), (0.12, 0.070), (0.38, 0.100), (0.62, 0.100), (0.82, 0.092), (0.94, 0.072), (1.0, 0.052)])

    def body_col(t, a, p):
        c = mix(BODY_DARK, BODY_MID, sstep(0.0, 0.7, t))
        n = fbm(p, 14.0, 3) * 0.5 + 0.5
        c = mix(c, BODY_LIGHT, 0.30 * n * math.sin(a) * 0.5 + 0.16 * n)
        # a slightly paler belly toward the arms
        c = mix(c, BODY_DARK, 0.35 * sstep(0.2, -0.9, math.sin(a)))
        return c

    mantle = Loft(lambda t: V(lerp(-0.18, 0.115, t), 0, 0.004 * math.sin(t * math.pi)), rx, ry, power=2.1,
                  rmod=lambda t, a: round_end(t, 0.10, 0.08), nt=20, na=20)
    mantle.build(skin, body_col)

    # ---- head ring and arm stubs blend into the mantle ----
    # ---- eight arms ----
    arm_paths = []
    for k, th in enumerate(thetas):
        pts = [arm_pt(th, s, ARM_L[k]) for s in (0.0, 0.18, 0.4, 0.62, 0.82, 1.0)]
        arm_paths.append(pts)

        def acol(t, a, p, th=th):
            c = mix(BODY_MID, BODY_DARK, 0.5 * sstep(0.0, 1.0, t))
            return mix(c, BODY_LIGHT, 0.25 * (0.5 + 0.5 * math.sin(a)) * (1 - t))

        tube(arms, pts, lambda t: lerp(0.025, 0.0055, t ** 0.8), segs=7, nt=14, colfn=acol)
        # gold photophore at the tip
        tp = arm_pt(th, 1.0, ARM_L[k])
        sphere(glow, tp + V(-0.004, 0, 0), 0.0185, segs=8, rings=5,
               colfn=lambda p, kk, tp=tp: mix(GOLD, GOLD_CORE, 1.0 - clamp((p - tp).length / 0.0185)))

    # ---- webbing between the arms (scalloped outer edge) ----
    dth = TAU / N_ARMS
    for k, th in enumerate(thetas):
        def F(u, v, th=th, k=k):
            ang = th + dth * u
            edge = 0.76 - 0.36 * math.sin(math.pi * u) ** 1.2  # deep scallops: arm tips stand free of the web
            s = 0.04 + v * (edge - 0.04)
            return arm_pt(ang, s, lerp(ARM_L[k], ARM_L[(k + 1) % N_ARMS], u))

        def thick(u, v):
            return 0.0042 * (1.0 - 0.5 * v)

        def wcol(u, v, p, side):
            c = mix(WEB_IN, WEB_EDGE, sstep(0.55, 1.0, v) * 0.7)
            c = mix(c, WEB_DARK, 0.5 * sstep(0.7, 0.0, v))
            rad = abs(math.sin(u * math.pi * 1.0))
            if side < 0:
                c = mix(c, WEB_DARK, 0.4)
            return mix(c, BODY_LIGHT, 0.15 * rad * v)

        sheet(web, F, 10, 8, thick, wcol)

    # ---- eyes (big, glossy, with a gold ring) ----
    for sgn in (-1, 1):
        ec = V(0.118, sgn * 0.078, 0.036)
        look = V(0.5, sgn * 0.8, 0.25).normalized()
        sphere(eyes, ec, 0.040, segs=12, rings=8,
               colfn=lambda p, kk, ec=ec, look=look: mix(EYE_DARK, EYE_RING, sstep(0.6, 0.98, (p - ec).normalized().dot(look)) * 0.9 if (p - ec).length > 0 else 0))
        # glint
        sphere(glint, ec + look * 0.034 + V(0, 0, 0.012), 0.0065, segs=6, rings=4, color=GOLD_CORE)

    # ---- two ear-like fins ----
    for sgn, nm in ((-1, "FinL"), (1, "FinR")):
        def Ff(u, v, s=sgn):
            ang = (u - 0.5) * 1.8
            r = 0.04 + 0.19 * v
            wid = math.sin(v * math.pi * 0.9 + 0.1) * 0.55
            return V(-0.07 - 0.10 * v * 0.4 + 0.10 * wid * (u - 0.5) * 1.6, s * (0.075 + r * 0.95), 0.05 + 0.04 * v + 0.07 * wid * (u - 0.5))

        finp_local = m.part("squid_web", nm)

        def fcol(u, v, p, side):
            return mix(WEB_IN, WEB_EDGE, 0.55 * sstep(0.4, 1.0, v))

        sheet(finp_local, Ff, 6, 6, lambda u, v: 0.006 * (1 - 0.6 * v), fcol)

    # ---- custom skinning for webs & arms: blend the nearest two arms by angle, the two arm segments by distance ----
    names = [(f"A{k}a", f"A{k}b") for k in range(N_ARMS)]

    def arm_bind(p):
        th = math.atan2(p.z, p.y) % TAU
        r = math.hypot(p.y, p.z)
        s = clamp(((r - 0.052) / 0.31)) ** (1 / 0.92) if r > 0.052 else 0.0
        f = ((th - theta0) / dth) % N_ARMS
        k0 = int(math.floor(f)) % N_ARMS
        k1 = (k0 + 1) % N_ARMS
        u = f - math.floor(f)
        w1 = sstep(0.30, 0.55, s)
        wb = 1.0 - sstep(0.02, 0.16, s)
        out = {}
        for k, wk in ((k0, 1 - u), (k1, u)):
            out[names[k][0]] = out.get(names[k][0], 0.0) + wk * (1 - w1) * (1 - wb)
            out[names[k][1]] = out.get(names[k][1], 0.0) + wk * w1 * (1 - wb)
        out["Body"] = wb
        tot = sum(out.values())
        return {n: w / tot for n, w in out.items() if w / tot > 1e-3}

    arms.bind = arm_bind
    web.bind = arm_bind
    glow.bind = arm_bind

    # ---- animation: glide + occasional cloak pulse ----
    def pulse(ph):
        w = TAU * ph
        closure = sstep(0.42, 0.58, ph) * (1.0 - sstep(0.60, 0.90, ph))
        pose = {
            "Body": ((0.0, 0.06 * math.sin(w), 0.03 * math.sin(w * 2.0)), (0, 0.0, 0.012 * math.sin(w))),
            "FinL": ((0.25 * math.sin(w * 2.0), 0.0, 0.0), (0, 0, 0)),
            "FinR": ((-0.25 * math.sin(w * 2.0), 0.0, 0.0), (0, 0, 0)),
        }
        for k, th in enumerate(thetas):
            rad = V(0, math.cos(th), math.sin(th))
            axis = V(1, 0, 0).cross(rad)
            ripple = 0.06 * math.sin(w * 2.0 - k * 0.8)
            pose[f"A{k}a"] = {"aa": (axis, 0.95 * closure + ripple * 0.5)}
            pose[f"A{k}b"] = {"aa": (axis, 0.80 * closure + ripple)}
        return pose

    m.anim("Pulse", pulse, 48)
    return m


if __name__ == "__main__":
    build().save()
