"""
Build the 3D Trench pyrosome (P12z) in Blender 5.3.

  blender --background --python scripts/build_pyrosome.py

Writes docs/art/creatures3d/pyrosome.blend and src/art/creatures3d/pyrosome.glb.
Concept: local-evidence/P12z/creature-6.png (Qwen 2.1): a hollow tube of glowing lime zooids, open at one end,
with a small red nub at the closed end. The `Roll` loop turns the tube about its axis (the zooid lattice repeats
every 1/11 turn, so the loop is seamless) while a ripple of light and a swell run along its length.
"""

import math
import os
import sys

import bmesh

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "creatures3d")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import glowkit  # noqa: E402
from kit import TAU, V, Loft, clamp, fbm, frame, hexc, lathe, lerp, mix, profile, sstep, tube  # noqa: E402
from mathutils import Matrix  # noqa: E402

X0, X1 = -0.46, 0.46
ROWS = 12          # zooid rows along the tube
COLS = 11          # zooids around it (one lattice period = 1/11 turn)
SAMP_T = 6
SAMP_A = 5

LIME_CORE = hexc("#d8f870")
LIME_MID = hexc("#98d82c")
LIME_DEEP = hexc("#4c7410")
CREVICE = hexc("#142204")
LINING = hexc("#7a6128")
LINING_DEEP = hexc("#241a0a")
RED = hexc("#a4301c")
RED_DEEP = hexc("#5e140c")

R_PROFILE = profile([(0.0, 0.020), (0.07, 0.095), (0.20, 0.138), (0.60, 0.150), (0.92, 0.146), (1.0, 0.140)])


def radius(x):
    return R_PROFILE((x - X0) / (X1 - X0))


def zooid(t, a):
    """(bump 0..1, centre-closeness 0..1) of the staggered zooid lattice at (t along, a around)."""
    q = t * ROWS
    row = math.floor(q)
    fq = q - row - 0.5
    col_pos = (a / TAU) * COLS + 0.5 * (row % 2)
    fc = col_pos - math.floor(col_pos) - 0.5
    # hex-ish lattice: also test the neighbouring rows so neighbouring zooids meet cleanly
    best = 9.0
    for dr in (-1, 0, 1):
        r2 = row + dr
        cc = (a / TAU) * COLS + 0.5 * (r2 % 2)
        for dc in (-1, 0, 1):
            fcc = cc - math.floor(cc) - 0.5 + dc
            d = math.hypot((q - r2 - 0.5) * 0.92, fcc * 1.0)
            best = min(best, d)
    bump = clamp(1.0 - (best / 0.62) ** 2)
    return bump ** 0.8, clamp(1.0 - best / 0.55)


def build():
    m = glowkit.GlowModel("pyrosome", 0.9)
    S = 6
    edges = [lerp(X0, X1, i / S) for i in range(S + 1)]
    m.bone("Core", V(X0, 0, 0), V(X1, 0, 0), None, deform=False)
    for i in range(S):
        m.bone(f"S{i}", V(edges[i], 0, 0), V(edges[i + 1], 0, 0), "Core")
    m.bone("BandA", V(X0, 0, 0), V(X0 + 0.06, 0, 0), "Core")
    m.bone("BandB", V(X0, 0, 0), V(X0 + 0.06, 0, 0), "Core")

    def seg_bind(p):
        u = clamp((p.x - X0) / (X1 - X0)) * S - 0.5
        i0 = int(math.floor(u))
        f = u - i0
        out = {}
        for i, w in ((i0, 1 - f), (i0 + 1, f)):
            j = max(0, min(S - 1, i))
            out[f"S{j}"] = out.get(f"S{j}", 0.0) + w
        return out

    body = m.part("zooid_lime", None)
    body.bind = seg_bind
    lining = m.part("pyro_lining", None)
    lining.bind = seg_bind
    tail = m.part("squid_web", None)
    tail.bind = lambda p: {"S0": 1.0}
    bandA = m.part("zooid_band", "BandA")
    bandB = m.part("zooid_band", "BandB")

    # ---- the tube of zooids ----
    def disp(t, a, p):
        bump, _ = zooid(t, a)
        return 0.018 * bump - 0.004

    def col(t, a, p):
        bump, ctr = zooid(t, a)
        c = mix(CREVICE, LIME_DEEP, sstep(0.0, 0.35, bump))
        c = mix(c, LIME_MID, sstep(0.25, 0.8, bump))
        c = mix(c, LIME_CORE, sstep(0.55, 0.95, ctr) * 0.85)
        # warmer, a little dimmer toward the closed end; a touch of variation zooid to zooid
        c = mix(c, hexc("#8aa42a"), 0.25 * (1.0 - t))
        n = fbm(p, 20.0, 2) * 0.5 + 0.5
        return mix(c, LIME_MID, 0.10 * n)

    path = lambda t: V(lerp(X0, X1, t), 0, 0)  # noqa: E731
    tube_loft = Loft(path, lambda t: radius(lerp(X0, X1, t)), lambda t: radius(lerp(X0, X1, t)), power=2.0,
                     disp=disp, nt=ROWS * SAMP_T, na=COLS * SAMP_A, cap0=True, cap1=False)
    tube_loft.build(body, col)

    # ---- the open mouth: a soft rim and a hollow, bronze-lined throat ----
    Mx = frame(V(X1, 0, 0), V(1, 0, 0), V(0, 0, 1))
    rim_r = radius(X1) + 0.001
    lathe(body, Mx, [(rim_r - 0.030, -0.006), (rim_r + 0.004, -0.004), (rim_r + 0.014, 0.008), (rim_r - 0.002, 0.020), (rim_r - 0.026, 0.014)],
          segs=44, colfn=lambda p, k: mix(LIME_CORE, LIME_MID, 0.5 + 0.1 * math.sin(p.y * 90 + p.z * 70)))
    lin = Loft(path, lambda t: radius(lerp(X0, X1, t)) - 0.026, lambda t: radius(lerp(X0, X1, t)) - 0.026, power=2.0,
               nt=14, na=44, t0=0.45, t1=1.0, cap0=True, cap1=False)
    lin.build(lining, lambda t, a, p: mix(LINING_DEEP, LINING, sstep(0.45, 1.0, t) * (0.6 + 0.4 * math.cos(a))))
    bm = lining.bm
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])

    # ---- the small red nub at the closed end ----
    nub_pts = [V(X0 + 0.01, 0, 0), V(X0 - 0.035, 0.004, -0.01), V(X0 - 0.075, 0.016, -0.02), V(X0 - 0.10, 0.034, -0.012)]
    tube(tail, nub_pts, lambda t: lerp(0.026, 0.008, t), segs=8, nt=8, colfn=lambda t, a, p: mix(RED, RED_DEEP, t))

    # ---- two travelling light bands (thin translucent hoops that ride the surface) ----
    for bp, x0 in ((bandA, X0 + 0.02), (bandB, X0 + 0.02)):
        Mb = frame(V(x0, 0, 0), V(1, 0, 0), V(0, 0, 1))
        r = 0.150
        lathe(bp, Mb, [(r + 0.002, -0.034), (r + 0.026, -0.016), (r + 0.030, 0.0), (r + 0.026, 0.016), (r + 0.002, 0.034)], segs=44,
              color=LIME_CORE)

    # ---- animation: roll, swell and travelling ripple ----
    def roll(ph):
        w = TAU * ph
        pose = {"Core": ((TAU / COLS * ph, 0.0, 0.0), (0, 0, 0))}
        for i in range(S):
            sw = 1.0 + 0.05 * math.sin(w - 1.05 * i)
            pose[f"S{i}"] = {"s": (sw, 1.0, sw)}
        for nm, off in (("BandA", 0.0), ("BandB", 0.5)):
            u = (ph + off) % 1.0
            x = lerp(0.02, 0.88, u)
            fade = math.sin(math.pi * u) ** 0.5
            pose[nm] = {"t": (x, 0, 0), "s": (fade, fade, fade)}
        return pose

    m.anim("Roll", roll, 48)
    return m


if __name__ == "__main__":
    build().save()
