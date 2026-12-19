"""
Build the 3D Trench pyrosome (P12z, rebuilt in P12z.1) in Blender 5.3.

  blender --background --python scripts/build_pyrosome.py

Writes docs/art/creatures3d/pyrosome.blend and src/art/creatures3d/pyrosome.glb.
Concept: local-evidence/P12z/creature-6.png (Qwen 2.1): a hollow tube colony of glowing zooids, open at one end,
with a small red tuft at the closed end.

P12z.1 rebuild: the first version was an opaque lime lattice (a corn cob). This one is a translucent colony:

  * an irregular, gently S-bent, tapered tunic (narrow closed end, wide open mouth, lumpy silhouette), drawn as a
    see-through veil (alpha blended in the game's creature shader, no ink outline)
  * a hollow, warm inner wall (lumen) that rolls out to meet a thin, slightly uneven luminous rim at the mouth
  * ~400 zooid points in pale gold-green, scattered with clumps and gaps (varied size, brightness and tint),
    most in the outer wall and some on the inner lining, so you see through the tube to the far wall
  * the `Roll` loop turns the points one full revolution about the bent centre-line (a roll bone per segment)
    while the tunic holds its shape, so the loop is seamless. A soft swell of the points travels down the tube.
"""

import math
import os
import random
import sys

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "creatures3d")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import glowkit  # noqa: E402
from kit import TAU, V, Loft, clamp, fbm, hexc, lerp, mix, profile, sphere, sstep, tube  # noqa: E402

X0, X1 = -0.46, 0.46
NSEG = 8           # roll / swell segments along the tube
N_POINTS = 290

VEIL_DEEP = hexc("#6f8a3e")
VEIL_MID = hexc("#a9c070")
VEIL_PALE = hexc("#e4ecb0")
LUMEN_DEEP = hexc("#5a4418")
LUMEN_WARM = hexc("#c89c48")
LUMEN_PALE = hexc("#f0d890")
POINT_GOLD = hexc("#ffe08a")
POINT_PALE = hexc("#fff6c0")
POINT_GREEN = hexc("#d2ea84")
RIM = hexc("#fff0b8")
RIM_WARM = hexc("#f2cf7a")
RED = hexc("#a4301c")
RED_DEEP = hexc("#5e140c")

R_PROFILE = profile([(0.0, 0.010), (0.04, 0.046), (0.14, 0.090), (0.38, 0.122), (0.68, 0.140), (0.90, 0.150), (1.0, 0.152)])


def centre(t):
    """Gently S-bent centre-line; the open end leans a little toward the camera (-Y) so the mouth shows."""
    x = lerp(X0, X1, t)
    z = 0.085 * math.sin(1.55 * math.pi * t + 0.35) - 0.028 + 0.012 * math.sin(5.0 * t)
    y = -0.115 * t ** 2.0 + 0.030 * math.sin(2.7 * t + 0.4)
    return V(x, y, z)


def lump(t, a):
    """Irregular outline multiplier: low lumps plus a slow oval."""
    p = V(t * 2.6 + 3.1, math.cos(a) * 0.85, math.sin(a) * 0.85)
    return 1.0 + 0.16 * fbm(p, 1.15, 3) + 0.04 * math.sin(4.3 * t + 1.1) + 0.05 * math.cos(2.0 * (a - 1.6 - 1.2 * t))


def radius(t):
    return R_PROFILE(t)


def lumen_k(t):
    """Inner wall radius as a fraction of the tunic: hollow, curling out to meet the rim."""
    return 0.80 + 0.17 * sstep(0.90, 1.0, t)


def build():
    m = glowkit.GlowModel("pyrosome", 0.9)
    rnd = random.Random(1207)

    ts = [i / NSEG for i in range(NSEG + 1)]
    cpts = [centre(t) for t in ts]
    m.bone("Core", cpts[0], cpts[1], None, deform=False)
    for i in range(NSEG):
        m.bone(f"S{i}", cpts[i], cpts[i + 1], "Core")
        m.bone(f"R{i}", cpts[i], cpts[i + 1], "Core")

    def bind_to(prefix):
        def f(p):
            u = clamp((p.x - X0) / (X1 - X0)) * NSEG - 0.5
            i0 = int(math.floor(u))
            fr = u - i0
            out = {}
            for i, w in ((i0, 1 - fr), (i0 + 1, fr)):
                j = max(0, min(NSEG - 1, i))
                out[f"{prefix}{j}"] = out.get(f"{prefix}{j}", 0.0) + w
            return out
        return f

    # Parts are created in draw order for the game's see-through pass: inner wall, points, tunic, rim.
    lumen = m.part("pyro_lumen", None)
    lumen.bind = bind_to("S")
    pts = m.part("zooid_point", None)
    pts.bind = bind_to("R")
    veil = m.part("pyro_veil", None)
    veil.bind = bind_to("S")
    rim = m.part("pyro_rim", None)
    rim.bind = bind_to("S")
    nub = m.part("squid_web", "S0")

    # ---- the tunic: a see-through, lumpy, tapered tube with faint cell relief ----
    def veil_disp(t, a, p):
        c = 0.0
        # soft, uneven bulges where zooid clusters sit (low contrast so the silhouette stays calm)
        c += 0.0085 * (fbm(V(p.x * 11.0, p.y * 11.0, p.z * 11.0), 1.0, 2) * 0.5 + 0.5)
        return c - 0.004

    def veil_col(t, a, p):
        n = fbm(V(p.x * 6.0, p.y * 6.0, p.z * 6.0), 1.0, 3) * 0.5 + 0.5
        c = mix(VEIL_MID, VEIL_PALE, sstep(0.25, 0.85, n))
        c = mix(VEIL_DEEP, c, sstep(0.0, 0.35, t) * 0.8 + 0.2)
        return mix(c, hexc("#f2dc98"), 0.28 * sstep(0.55, 1.0, t))

    def rx(t):
        return radius(t)

    def ry(t):
        return radius(t) * (0.90 + 0.05 * math.sin(3.1 * t + 0.6))

    spine = Loft(centre, rx, ry, power=2.0, rmod=lump, disp=veil_disp, nt=60, na=32, cap0=True, cap1=False)
    spine.build(veil, veil_col)

    # ---- the hollow inner wall (lumen): warm, deeper and dimmer toward the closed end ----
    def lumen_col(t, a, p):
        deep = sstep(0.0, 0.85, t)
        c = mix(LUMEN_DEEP, LUMEN_WARM, 0.25 + 0.75 * deep)
        return mix(c, LUMEN_PALE, 0.55 * sstep(0.8, 1.0, t))

    inner = Loft(centre, lambda t: rx(t) * lumen_k(t), lambda t: ry(t) * lumen_k(t), power=2.0, rmod=lump, nt=44, na=32,
                 t0=0.0, t1=1.0, cap0=True, cap1=False)
    inner.build(lumen, lumen_col)

    # ---- the mouth: a thin, slightly uneven luminous rim (and a finer second lip just inside it) ----
    def ring_tube(t, a_phase, r_minor, k, col_a, col_b, bulge=0.0, nseg=56, rseg=5):
        rows = []
        for j in range(nseg):
            a = TAU * j / nseg
            p0, _ = spine.ring(t, a)
            pa, _ = spine.ring(t, a + 0.01)
            c, T, U, S = spine.frame_at(t)
            rad = (p0 - c)
            rad_n = (rad - T * rad.dot(T)).normalized()
            base = c + (p0 - c) * k + T * bulge
            wob = 0.65 + 0.35 * (fbm(V(a * 0.9 + a_phase, 1.7, 0.3), 1.0, 2) * 0.5 + 0.5) * 1.6
            rm = r_minor * wob
            row = []
            for b in range(rseg):
                bb = TAU * b / rseg
                q = base + rad_n * (math.cos(bb) * rm) + T * (math.sin(bb) * rm)
                col = mix(col_a, col_b, 0.5 + 0.5 * math.sin(a * 3.0 + a_phase))
                row.append(rim.vert(q, col))
            rows.append(row)
        for j in range(nseg):
            j2 = (j + 1) % nseg
            for b in range(rseg):
                b2 = (b + 1) % rseg
                rim.face([rows[j][b], rows[j2][b], rows[j2][b2], rows[j][b2]])

    ring_tube(1.0, 0.0, 0.0050, 1.0, RIM, RIM_WARM, bulge=0.002)
    ring_tube(1.0, 2.1, 0.0030, 0.86, RIM_WARM, RIM, bulge=-0.010)

    # ---- zooid points: clumped, varied, mostly in the outer wall, some on the inner lining ----
    placed = []
    tries = 0
    while len(placed) < N_POINTS and tries < N_POINTS * 40:
        tries += 1
        t = 0.03 + 0.96 * rnd.random() ** 0.9
        a = TAU * rnd.random()
        # density: clumps and gaps, fading at the closed end, thinning just behind the rim
        g = fbm(V(t * 4.2 + 1.7, math.cos(a) * 1.4, math.sin(a) * 1.4), 1.0, 3) * 0.5 + 0.5
        dens = (0.12 + 0.88 * sstep(0.30, 0.78, g)) * (0.35 + 0.65 * sstep(0.02, 0.30, t)) * (1.0 - 0.45 * sstep(0.93, 1.0, t))
        if rnd.random() > dens:
            continue
        inner_side = rnd.random() < 0.28
        k = 0.97 if not inner_side else lumen_k(t) * 0.93
        base, _ = spine.ring(t, a)
        c, _, _, _ = spine.frame_at(t)
        p = c + (base - c) * k
        # keep a little spacing so points do not stack
        if any((p - q).length < 0.021 for q in placed[-220:]):
            continue
        placed.append(p)
        size = (0.0062 + 0.0095 * rnd.random() ** 2.0) * (0.78 if inner_side else 1.0) * (0.75 + 0.5 * sstep(0.0, 0.7, t))
        if rnd.random() < 0.05:
            size *= 1.7  # the odd bright, larger zooid
        br = (0.70 + 0.30 * rnd.random()) * (0.75 if inner_side else 1.0)
        tint = rnd.random()
        base_c = mix(POINT_GREEN, POINT_GOLD, clamp(tint * 1.15 - 0.1))
        base_c = mix(base_c, POINT_PALE, 0.35 * rnd.random())
        col_ = tuple(x * br for x in base_c)
        sphere(pts, p, size, segs=6, rings=3, scale=(1.35, 1.0, 1.0),
               colfn=lambda pp, kk, p0=p, s=size, c0=col_: tuple(x * (1.0 - 0.18 * clamp((pp - p0).length / s)) for x in c0))

    # ---- the small red tuft at the closed end ----
    c0 = centre(0.0)
    for k, (dy, dz, ln) in enumerate(((0.004, -0.006, 0.11), (-0.010, 0.012, 0.085), (0.012, 0.016, 0.06))):
        pts_ = [c0 + V(0.012, 0, 0), c0 + V(-0.030, dy * 1.5, dz * 1.2), c0 + V(-0.065, dy * 2.5 + 0.004, dz * 2.2 - 0.008),
                c0 + V(-ln, dy * 3.2 + 0.014, dz * 3.0 - 0.016)]
        tube(nub, pts_, lambda t, k=k: lerp(0.016 - 0.003 * k, 0.0045, t), segs=6, nt=8, colfn=lambda t, a, p: mix(RED, RED_DEEP, t))

    # ---- animation: a full, seamless roll of the points; a soft swell travels down the tube ----
    def roll(ph):
        w = TAU * ph
        pose = {}
        for i in range(NSEG):
            d = (cpts[i + 1] - cpts[i]).normalized()
            ang = w + 0.20 * math.sin(w - 0.8 * i)
            pp = lerp(-0.25, 1.25, ph)
            g = math.exp(-((((i + 0.5) / NSEG) - pp) / 0.15) ** 2)
            c = 1.0 + 0.16 * g
            pose[f"R{i}"] = {"aa": (d, ang), "s": (c, 1.0, c)}
            sw = 1.0 + 0.030 * math.sin(w - 1.0 * i) + 0.02 * g
            pose[f"S{i}"] = {"s": (sw, 1.0, sw)}
        return pose

    m.anim("Roll", roll, 48)
    return m


if __name__ == "__main__":
    build().save()
