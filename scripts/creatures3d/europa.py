"""
Europa's creatures (src/game/europa.ts, EUROPA_CREATURES): the rime moth, the
glasshorn, lantern krill, the bellwing, the vent snail and the hearth eel.
Cold things glow ice-white and blue-green; the vent and hearth creatures glow
ember-orange. (The floe ray already has its own HD model: build_floeray_hd.py.)
"""

import math

import earth
from kit import (TAU, V, Loft, Model, bump, clamp, dot_light, eye, fbm, fin, frame, hexc, lathe, lerp, loft_eye, mix,
                 profile, round_end, scale_c, sheet, sphere, spline, sstep, surf_at, swim_wave, torus, tube)


# =============================================================================
# Rime moth: a palm-sized swimmer with four frost-white fin-wings, rows of pale
# blue-green lights down them.
# =============================================================================
def moth():
    m = Model("europa_moth", 1.0)
    BODY, BELLY, WING, VEIN, LIGHT = hexc("#c9d9e6"), hexc("#eef5fa"), hexc("#eef4f8"), hexc("#a9bccd"), hexc("#9ff5e0")
    X0, X1 = -0.22, 0.30
    lo = Loft(lambda t: V(lerp(X0, X1, t), 0, 0.01 * math.sin(t * math.pi)),
              profile([(0, 0.02), (0.2, 0.04), (0.55, 0.075), (0.8, 0.07), (1.0, 0.03)]),
              profile([(0, 0.025), (0.2, 0.05), (0.55, 0.09), (0.8, 0.08), (1.0, 0.035)]),
              rmod=lambda t, a: round_end(t, 0.04, 0.14), disp=lambda t, a, p: 0.0015 * fbm(p, 50, 2), nt=60, na=32)

    def bcol(t, a, p):
        c = mix(BODY, BELLY, sstep(0.0, -0.7, math.sin(a)))
        c = mix(c, scale_c(VEIN, 0.9), sstep(0.6, 1.0, math.sin(a)) * 0.5)
        return mix(c, scale_c(c, 0.92), (fbm(p, 20, 2) * 0.5 + 0.5) * 0.3)
    body = m.part("skin", ["Body", "Head", "Tail"])
    lo.build(body, bcol)
    eyes = m.part("eye", "Head")
    for a in (math.pi - 0.3, 0.3):
        loft_eye(eyes, lo, 0.84, a, 0.026, fwd=0.2, sink=0.35, iris=hexc("#1a2430"), pupil=hexc("#05070a"), iris_frac=0.95,
                 pupil_frac=0.7)

    # Four fin-wings: a big upper pair and a smaller lower pair, veined, with lights.
    lights = m.part("glow_mint", None)

    def wing(side, upper, bone):
        sy = -1 if side == "L" else 1
        sz = 1 if upper else -1
        a = math.pi / 2 + (-sy) * (0.9 if upper else 2.2)
        ra, _ = lo.at(0.62, a)
        rb, _ = lo.at(0.36, a)
        span = 0.40 if upper else 0.27

        def outline(u):
            # A rounded fan: the leading edge points up (or down) and a little forward,
            # sweeping back to the trailing edge, with a softly scalloped rim.
            th = math.radians(lerp(78, 172, u))
            r = span * (0.30 + 0.70 * math.sin(math.pi * (0.08 + 0.84 * u)) ** 0.55) * (1 - 0.05 * math.cos(u * TAU * 3.5))
            return ra.lerp(rb, u) + V(r * math.cos(th), sy * r * 0.28, sz * r * math.sin(th))

        def wcol(u, v, p, s):
            vein = (1 - abs(math.sin(u * math.pi * 7))) ** 8
            c = mix(WING, VEIN, vein * 0.9 + sstep(0.8, 1.0, v) * 0.3)
            return mix(c, hexc("#dce8f2"), sstep(0.0, 0.3, v) * 0.3)
        p = m.part("membrane", bone)
        F = lambda u, v: ra.lerp(rb, clamp(u)).lerp(outline(clamp(u)), v) + V(0, sy * 0.03 * v * v, 0)  # noqa: E731
        sheet(p, F, 42, 14, lambda u, v: 0.0035 * (1 - 0.7 * v) + 0.0008, wcol,
              disp=lambda u, v: 0.0016 * (1 - abs(math.sin(u * math.pi * 7))) ** 8, orient=lambda q: V(0, sy, 0))
        for row in (2, 4):
            for k in range(5):
                u = (row + 0.5) / 7 + 0.0
                v = 0.25 + k * 0.15
                q, n = surf_at(F, u, v)
                n = n if n.y * sy > 0 else -n
                dot_light(lights, q + n * 0.003, n, 0.0085 - k * 0.0008, LIGHT)
        return ra, rb

    wing_roots = {}
    for side in ("L", "R"):
        for upper in (True, False):
            bn = f"Wing{side}{'U' if upper else 'D'}"
            wing_roots[bn] = wing(side, upper, bn)
    lights.bind = list(wing_roots)

    # Forked tail.
    tail = m.part("membrane", "Tail")
    end = lo.path(0.02)
    for sz in (1, -1):
        fin(tail, end + V(0.02, 0, 0.012 * sz), end + V(-0.005, 0, 0.0),
            lambda u, sz=sz: end + V(-0.03 - 0.10 * math.sin(math.pi * (0.2 + 0.8 * u)) ** 0.5, 0, sz * (0.02 + 0.07 * (1 - u))),
            thick=0.005, normal=V(0, 1, 0), ribs=4, color=WING, nu=10, nv=8)

    m.bone("Body", V(-0.05, 0, 0), V(0.15, 0, 0))
    m.bone("Head", V(0.15, 0, 0), V(0.30, 0, 0), "Body")
    m.bone("Tail", V(-0.05, 0, 0), V(-0.32, 0, 0), "Body")
    for bn, (ra, rb) in wing_roots.items():
        c = (ra + rb) / 2
        sy = -1 if bn[4] == "L" else 1
        sz = 1 if bn[-1] == "U" else -1
        m.bone(bn, c, c + V(-0.1, sy * 0.05, sz * 0.2), "Body")

    def flutter(ph, amp=0.45):
        w = math.sin(TAU * ph * 2)
        pose = {"Body": ((0, 0.05 * math.sin(TAU * ph), 0), (0, 0, 0.015 * math.sin(TAU * ph * 2 - 1))),
                "Tail": (0, 0, 0.2 * math.sin(TAU * ph * 2 - 1.2))}
        for bn in wing_roots:
            sy = -1 if bn[4] == "L" else 1
            sz = 1 if bn[-1] == "U" else -1
            lag = 0.0 if sz > 0 else 0.6
            pose[bn] = (-sy * amp * math.sin(TAU * ph * 2 - lag) * sz * 0.8, 0.15 * amp * math.sin(TAU * ph * 2 - lag - 0.5), 0)
        return pose
    m.anim("Swim", flutter, 30)
    m.anim("Idle", lambda ph: flutter(ph, 0.18), 60)
    return m


# =============================================================================
# Glasshorn: slow, long and clear as glass, on dozens of fine legs, with a
# single horn of ice-white light.
# =============================================================================
def glasshorn():
    m = Model("europa_glasshorn", 1.0)
    GLASS, CORE, LEG, HORN = hexc("#cfe8f0"), hexc("#7fe8d8"), hexc("#d8eef4"), hexc("#e8fbff")
    X0, X1 = -0.55, 0.42
    NSEG = 20
    lo = Loft(lambda t: V(lerp(X0, X1, t), 0, 0.012 * math.sin(t * math.pi * 2)),
              profile([(0, 0.01), (0.12, 0.035), (0.5, 0.055), (0.85, 0.05), (0.95, 0.042), (1.0, 0.02)]),
              profile([(0, 0.01), (0.12, 0.032), (0.5, 0.05), (0.85, 0.046), (0.95, 0.04), (1.0, 0.018)]),
              rmod=lambda t, a: round_end(t, 0.03, 0.05) * (1 - 0.18 * max(0.0, -math.sin(a))),
              disp=lambda t, a, p: -0.006 * bump((t * NSEG) % 1.0, 0.0, 0.12) - 0.006 * bump((t * NSEG) % 1.0, 1.0, 0.12),
              nt=200, na=28)

    def gcol(t, a, p):
        f = (t * NSEG) % 1.0
        c = mix(GLASS, hexc("#9fc8d6"), bump(f, 0.0, 0.14) + bump(f, 1.0, 0.14))
        return mix(c, hexc("#f4fdff"), sstep(0.3, 1.0, math.sin(a)) * 0.4)
    spine = [f"Spine{i}" for i in range(8)]
    shell = m.part("glass", spine + ["Head"])
    lo.build(shell, gcol)
    # The glowing gut line you can see through the glass.
    core = m.part("glow_mint", spine + ["Head"])
    Loft(lo.path, lambda t: 0.017 * round_end(t, 0.05, 0.06), lambda t: 0.017 * round_end(t, 0.05, 0.06), nt=120, na=10,
         t0=0.06, t1=0.92).build(core, lambda t, a, p: mix(CORE, hexc("#c8fff2"), 0.5 + 0.5 * math.sin(t * 60)))

    eyes = m.part("eye", "Head")
    for a in (math.pi - 0.45, 0.45):
        loft_eye(eyes, lo, 0.95, a, 0.012, fwd=0.4, sink=0.3, iris=hexc("#0a1418"), pupil=hexc("#020406"), iris_frac=1.0,
                 pupil_frac=0.9)
    horn = m.part("glow_ice", "Head")
    tip0, _ = lo.at(0.985, math.pi / 2 - 0.4)
    tube(horn, [tip0 - V(0.02, 0, 0.0), tip0 + V(0.08, 0, 0.012), tip0 + V(0.19, 0, 0.028)], lambda t: lerp(0.012, 0.0015, t),
         segs=10, color=HORN)

    # Dozens of fine legs: a pair per segment, each with its own bone for the walking wave.
    legs = m.part("chitin", None)
    leg_names = []
    for i in range(NSEG - 2):
        t = (i + 1.5) / NSEG
        for side, a in (("L", math.pi + 0.9), ("R", -0.9)):
            sy = -1 if side == "L" else 1
            p, n = lo.at(t, a, lift=-0.004)
            knee = p + V(0.004, sy * 0.03, -0.018)
            foot = knee + V(0.01, sy * 0.012, -0.05)
            tube(legs, [p, knee, foot], lambda tt: lerp(0.0045, 0.0012, tt), segs=5, nt=8,
                 colfn=lambda tt, aa, q: mix(LEG, hexc("#9fc4d0"), tt * 0.6))
            bn = f"Leg{side}{i}"
            spine_i = min(7, int((1 - t) * 8))
            m.bone(bn, p, foot, f"Spine{spine_i}")
            leg_names.append((bn, i, sy))
    legs.bind = lambda q: {min(((q - b[1]).length + (q - b[2]).length, b[0]) for b in m.bones if b[0].startswith("Leg"))[1]: 1.0}

    m.bone("Head", V(0.30, 0, 0), V(X1, 0, 0))
    prev = "Head"
    xs = [lerp(X0, 0.30, k / 8) for k in range(9)]
    for k in range(8):
        prev = m.bone(f"Spine{k}", V(xs[8 - k], 0, 0), V(xs[7 - k], 0, 0), prev)

    def walk(ph, amp=1.0):
        pose = {}
        for k in range(8):
            pose[f"Spine{k}"] = (0, 0.03 * amp * math.sin(TAU * ph - k * 0.5), 0.06 * amp * math.sin(TAU * ph - k * 0.4))
        pose["Head"] = (0, 0.05 * amp * math.sin(TAU * ph + 0.5), -0.05 * amp * math.sin(TAU * ph))
        for bn, i, sy in leg_names:
            ph_ = TAU * (ph * 2 - i * 0.12) + (0 if sy < 0 else math.pi)
            pose[bn] = (sy * -0.35 * amp * max(0.0, math.sin(ph_)), 0, 0.35 * amp * math.cos(ph_))
        return pose
    m.anim("Walk", walk, 48)
    m.anim("Idle", lambda ph: walk(ph, 0.25), 96)
    return m


# =============================================================================
# Bellwing: a bell of clear crystal with a lit rim, two inner rings of light and
# a fringe of glassy threads.
# =============================================================================
def bellwing():
    m = Model("europa_bellwing", 1.0)
    GLASS, RIM, RING, THREAD = hexc("#9cc3e6"), hexc("#c9f6ff"), hexc("#bfefff"), hexc("#d6ecf8")
    R, H = 0.46, 0.46
    PH_MAX = 1.62
    FACETS = 9

    def bell(u, v):
        th = TAU * u
        ph = v * PH_MAX
        fac = abs(math.cos(th * FACETS / 2)) ** 0.6 * 0.02 * math.sin(ph)  # crystal facets
        rr = R * math.sin(ph) * (1 + 0.06 * sstep(0.85, 1.0, v)) + fac
        z = H * math.cos(ph) ** 0.85 if math.cos(ph) > 0 else H * math.cos(ph)
        return V(rr * math.cos(th), rr * math.sin(th), z - 0.05)

    def bcol(u, v, p, s):
        c = mix(GLASS, hexc("#e4f4ff"), (fbm(p, 6, 3) * 0.5 + 0.5) * 0.6)
        c = mix(c, hexc("#5a86b8"), sstep(0.3, 0.9, v) * 0.25)
        return c
    bp = m.part("glass", "Bell")
    sheet(bp, bell, 72, 26, lambda u, v: lerp(0.03, 0.02, v), bcol, closed_u=True, orient=lambda p: p - V(0, 0, -0.2))

    # Lit rim and the two inner rings of light.
    lit = m.part("glow_ice", "Bell")
    rim_p = bell(0.0, 1.0)
    torus(lit, frame(V(0, 0, rim_p.z), V(0, 0, 1)), math.hypot(rim_p.x, rim_p.y),
          0.016, segs=72, rsegs=8, color=RIM)
    for v_ in (0.45, 0.72):
        q = bell(0.0, v_)
        torus(lit, frame(V(0, 0, q.z), V(0, 0, 1)), math.hypot(q.x, q.y) * 0.9, 0.006, segs=64, rsegs=6, color=RING)

    # Glassy threads: a fringe from under the rim.
    th_part = m.part("jelly", None)
    N = 36
    for k in range(N):
        th = TAU * (k + 0.5) / N
        c, s = math.cos(th), math.sin(th)
        r0 = math.hypot(rim_p.x, rim_p.y) * 0.94
        L = 0.28 + 0.14 * ((k * 0.618) % 1.0)
        pts = [V(c * r0, s * r0, rim_p.z)]
        for j in range(1, 6):
            wig = 0.03 * math.sin(j * 1.9 + k * 1.3)
            pts.append(V(c * (r0 - 0.01 * j) - s * wig, s * (r0 - 0.01 * j) + c * wig, rim_p.z - L * j / 5))
        tube(th_part, pts, lambda t: lerp(0.0055, 0.0015, t), segs=5, color=THREAD)

    m.bone("Bell", V(0, 0, -0.1), V(0, 0, H))
    for k in range(8):
        th = TAU * k / 8
        d = V(math.cos(th), math.sin(th), 0)
        m.bone(f"Rim{k}", V(0, 0, rim_p.z + 0.12) + d * R * 0.45, d * R * 1.02 + V(0, 0, rim_p.z), "Bell")
        m.bone(f"Fringe{k}a", d * R * 0.95 + V(0, 0, rim_p.z), d * R * 0.9 + V(0, 0, rim_p.z - 0.18), f"Rim{k}")
        m.bone(f"Fringe{k}b", d * R * 0.9 + V(0, 0, rim_p.z - 0.18), d * R * 0.85 + V(0, 0, rim_p.z - 0.42), f"Fringe{k}a")
    th_part.bind = [f"Fringe{k}{x}" for k in range(8) for x in "ab"]

    def pulse(ph, k_amp=1.0):
        c = math.sin(TAU * ph)
        pose = {"Bell": {"t": (0, 0, 0.03 * k_amp * math.sin(TAU * ph - 1.2)),
                         "s": (1 + 0.04 * c * k_amp, 1 - 0.05 * c * k_amp, 1 + 0.04 * c * k_amp)}}
        for k in range(8):
            th = TAU * k / 8
            tang = (-math.sin(th), math.cos(th), 0)
            pose[f"Rim{k}"] = {"aa": (tang, 0.2 * k_amp * c)}
            pose[f"Fringe{k}a"] = {"aa": (tang, -0.2 * k_amp * math.sin(TAU * ph - 0.9))}
            pose[f"Fringe{k}b"] = {"aa": (tang, -0.3 * k_amp * math.sin(TAU * ph - 1.8))}
        return pose
    m.anim("Swim", pulse, 54)
    m.anim("Idle", lambda ph: pulse(ph, 0.4), 90)
    return m


def krill():
    return earth.shrimp("europa_krill", pal=("#dceaf2", "#8fb2c6", "#f4fbff", "#d8fbff", "#e8f6fa"), glow_kind="glow_ice",
                        body_kind="jelly", lights=8)


def vent_snail():
    return earth.snail("europa_snail", pal=("#6e4a36", "#2a201c", "#9c8c82", "#ff9a4a"), rust_k=0.7, crust=True, pearl=True)


def hearth_eel():
    return earth.eel("europa_eel", pal=("#a8302a", "#5e1612", "#c8584a", "#ff7a2a", "#a8302a"), gills=False,
                     iris="#2a0e0a", fin_h=1.35, head_k=0.82)


REGISTRY = {"europa_moth": moth, "europa_glasshorn": glasshorn, "europa_krill": krill, "europa_bellwing": bellwing,
            "europa_snail": vent_snail, "europa_eel": hearth_eel}
