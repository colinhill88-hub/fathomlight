"""
The predators (milestones 8 and 10): the wreck lurker, the lanternjaw, the
pale stalker and the abyssal strider. DESIGN.md asks for fear: big shapes,
needle teeth, eyes that catch the light, warm lures (amber, pale white;
cyan, violet and magenta belong to the Choir). Every design is original.

Each has a hinged jaw (or mandibles) and carries Swim/Walk, Idle and an
attack loop (Lunge, Snap, Strike).
"""

import math

from kit import (TAU, V, Loft, Model, bump, cell, clamp, dot_light, eye, fbm, fin, frame, hexc, lathe, lerp, loft_eye,
                 mix, nz, profile, round_end, scale_c, scales, sheet, sphere, spline, sstep, swim_wave, tube)

TOOTH = hexc("#ece6da")
GULLET = hexc("#3a1010")


def needle(part, root, direction, length, r, curve=V(0, 0, 0), color=TOOTH):
    """A curved needle tooth (or spine) from root along direction."""
    d = direction.normalized()
    pts = [root - d * r, root + d * length * 0.5 + curve * 0.4, root + d * length + curve]
    tube(part, pts, lambda t: r * (1 - t) ** 0.9 + 0.0006, segs=6, nt=6, color=color)


def jaw_and_teeth(m, head, t0, t1, hinge, chin, jaw_r, jaw_h, n_up, n_low, len_up, len_low, color_skin, jaw_bone="Jaw",
                  head_bone="Head", tooth_r=0.006, under_a=1.05):
    """
    A lower jaw (a Loft from hinge to chin), a dark gullet, and rows of teeth on the
    palate edge of `head` (t0..t1) and on the jaw rim.
    """
    jaw = Loft([hinge, hinge.lerp(chin, 0.5) + V(0, 0, -jaw_h * 0.3), chin],
               lambda t: jaw_r * (1 - 0.45 * t) * round_end(t, 0.08, 0.18),
               lambda t: jaw_h * (1 - 0.3 * t) * round_end(t, 0.08, 0.18),
               power=2.3, rmod=lambda t, a: 1.0 - 0.25 * max(0.0, math.sin(a)),
               disp=lambda t, a, p: 0.003 * fbm(p, 30, 2), nt=40, na=28)

    def jcol(t, a, p):
        s = math.sin(a)
        c = mix(color_skin[0], color_skin[1], sstep(0.2, -0.8, s))
        return mix(c, GULLET, sstep(0.55, 0.9, s))
    jp = m.part("wet", jaw_bone)
    jaw.build(jp, jcol)
    teeth = m.part("teeth", None)
    up = []
    for k in range(n_up):
        u = (k + 0.5) / n_up
        t = lerp(t0, t1, u ** 0.8)
        for sgn in (-1, 1):
            a = -math.pi / 2 + sgn * under_a * (1 - 0.65 * u ** 3)
            p, n = head.at(t, a, lift=-0.004)
            L = len_up * (0.55 + 0.45 * math.sin(math.pi * (0.25 + 0.75 * u))) * (0.8 + 0.4 * ((k * 0.618) % 1.0))
            needle(teeth, p, V(0.12, 0, -1) + n * 0.25, L, tooth_r, curve=V(-L * 0.15, 0, 0))
            up.append(p)
    for k in range(n_low):
        u = (k + 0.5) / n_low
        t = lerp(0.15, 0.95, u)
        for sgn in (-1, 1):
            a = math.pi / 2 + sgn * 0.75
            p, n = jaw.at(t, a, lift=-0.003)
            L = len_low * (0.6 + 0.4 * math.sin(math.pi * (0.2 + 0.8 * u))) * (0.8 + 0.4 * ((k * 0.381) % 1.0))
            needle(teeth, p, V(0.15, 0, 1) + n * 0.2, L, tooth_r * 0.9, curve=V(-L * 0.15, 0, 0))
    teeth.bind = lambda p: ({jaw_bone: 1.0} if p.z < hinge.z - 0.004 + (p.x - hinge.x) * ((chin.z - hinge.z) / max(1e-6, chin.x - hinge.x)) else {head_bone: 1.0})
    return jaw


def spines(part, lo, t0, t1, n, a, h, lean=0.6, r=0.008, color=hexc("#2a2420")):
    for k in range(n):
        t = lerp(t0, t1, (k + 0.5) / n)
        p, nn = lo.at(t, a, lift=-0.004)
        hh = h * (0.6 + 0.4 * math.sin(math.pi * (k + 0.5) / n)) * (0.75 + 0.5 * ((k * 0.618) % 1.0))
        d = (nn + V(-lean, 0, 0)).normalized()
        tube(part, [p - nn * 0.004, p + d * hh * 0.5, p + d * hh + V(-hh * 0.12, 0, 0)], lambda tt: r * (1 - tt) + 0.0008,
             segs=6, nt=6, colfn=lambda tt, aa, q: mix(color, hexc("#8a8270"), tt * 0.5))


# =============================================================================
# Wreck lurker: a long, mottled eel-like hunter with a warm lure under its chin.
# =============================================================================
def lurker():
    m = Model("lurker", 1.0)
    BASE, RUST, BELLY, BACK = hexc("#2e3a30"), hexc("#5c3a22"), hexc("#454836"), hexc("#1d241f")
    X0, X1 = -0.55, 0.50
    ry = profile([(0, 0.01), (0.1, 0.045), (0.45, 0.10), (0.72, 0.115), (0.86, 0.11), (0.95, 0.08), (1.0, 0.04)])
    rx = profile([(0, 0.008), (0.1, 0.035), (0.45, 0.085), (0.72, 0.098), (0.86, 0.09), (0.95, 0.06), (1.0, 0.03)])
    MOUTH = 0.84

    def rmod(t, a):
        s = math.sin(a)
        k = round_end(t, 0.02, 0.05)
        if s < -0.15:
            k *= 1 - 0.42 * sstep(MOUTH, MOUTH + 0.06, t) * sstep(-0.15, -0.6, s)  # palate
        return k

    def disp(t, a, p):
        s, c = math.sin(a), math.cos(a)
        d = -0.004 * scales(t, a, 34, 24) * sstep(0.05, 0.15, t) * (1 - sstep(0.74, 0.78, t))
        d += 0.004 * bump(abs(c), 1.0, 0.08) * sstep(0.1, 0.3, t) * (1 - sstep(0.7, 0.75, t))  # lateral line
        d += 0.006 * bump(t, 0.74, 0.02) * sstep(0.0, 0.6, abs(c))  # gill cover rim
        d += 0.008 * bump(t, 0.92, 0.03) * bump(s, 0.55, 0.25)  # brow over the eye
        d += 0.004 * fbm(p, 25, 3)
        return d
    lo = Loft(lambda t: V(lerp(X0, X1, t), 0, 0.01 * math.sin(t * math.pi)), rx, ry, power=2.0, rmod=rmod, disp=disp,
              nt=170, na=40)

    def col(t, a, p):
        s = math.sin(a)
        c = mix(BASE, BELLY, sstep(0.0, -0.7, s))
        c = mix(c, BACK, sstep(0.45, 1.0, s) * 0.7)
        c = mix(c, RUST, clamp(fbm(p, 8, 4) * 2.2 + 0.1) * 0.6)
        c = mix(c, scale_c(c, 0.65), scales(t, a, 34, 24) * 0.5 * sstep(0.05, 0.15, t) * (1 - sstep(0.74, 0.78, t)))
        if t > MOUTH + 0.02 and s < -0.35:
            c = mix(c, GULLET, sstep(-0.35, -0.7, s))
        return c
    body_bones = ["Head"] + [f"Spine{i}" for i in range(7)]
    bp = m.part("skin", body_bones)
    lo.build(bp, col)
    hinge, chin = lo.path(MOUTH) + V(0.0, 0, -0.04), lo.path(1.0) + V(0.01, 0, -0.05)
    jaw_and_teeth(m, lo, MOUTH + 0.03, 0.995, hinge, chin, 0.07, 0.04, 9, 8, 0.03, 0.026, (BASE, BELLY))
    gul = m.part("wet", "Head")
    sphere(gul, lo.path(0.9) + V(0, 0, -0.035), 0.06, color=GULLET, scale=(1.4, 0.9, 0.55))

    eyes = m.part("glow_pearl", "Head")
    for a in (math.pi - 0.62, 0.62):
        loft_eye(eyes, lo, 0.915, a, 0.03, fwd=0.35, sink=0.45, iris=hexc("#f4d8a8"), pupil=hexc("#4a2a10"), iris_frac=0.95,
                 pupil_frac=0.3)
    fins = m.part("membrane", body_bones)
    spines(fins, lo, 0.25, 0.78, 13, math.pi / 2, 0.055, lean=0.9, r=0.007, color=BACK)
    # Webbing between the spines (a low tattered dorsal ridge).
    def root(u):
        return lo.at(lerp(0.25, 0.78, u), math.pi / 2, lift=-0.004)[0]
    sheet(fins, lambda u, v: root(clamp(u)) + V(-0.02 * v, 0, 0.032 * v * (0.6 + 0.4 * abs(math.sin(clamp(u) * math.pi * 13)))),
          50, 4, lambda u, v: 0.004 * (1 - 0.6 * v), lambda u, v, p, s: mix(BACK, RUST, v * 0.5))
    # Tail and belly fringe.
    def broot(u):
        return lo.at(lerp(0.0, 0.42, u), -math.pi / 2, lift=-0.003)[0]
    sheet(fins, lambda u, v: broot(clamp(u)) + V(-0.015 * v, 0, -0.03 * v * sstep(0.0, 0.2, clamp(u)) * (1 - 0.5 * clamp(u))), 40, 4,
          lambda u, v: 0.004 * (1 - 0.6 * v), lambda u, v, p, s: mix(BELLY, BACK, v))

    # The lure: a barbel under the chin with a warm bulb.
    lure = m.part("skin", "Lure")
    b0 = chin + V(-0.03, 0, -0.02)
    pts = [b0, b0 + V(0.02, 0, -0.05), b0 + V(0.06, 0, -0.08)]
    tube(lure, pts, lambda t: lerp(0.008, 0.004, t), segs=8, color=BELLY)
    bulb = m.part("glow_amber", "Lure")
    sphere(bulb, pts[-1] + V(0.01, 0, -0.012), 0.02, color=hexc("#ffc070"))

    m.bone("Head", V(0.22, 0, 0), V(X1, 0, 0))
    m.bone("Jaw", hinge, chin, "Head")
    m.bone("Lure", b0, pts[-1], "Jaw")
    xs = [lerp(X0, 0.22, k / 7) for k in range(8)]
    prev = "Head"
    for k in range(7):
        prev = m.bone(f"Spine{k}", V(xs[7 - k], 0, 0), V(xs[6 - k], 0, 0), prev)

    def swim(ph, amp=0.16, jaw=0.05):
        pose = {f"Spine{k}": (0, amp * 0.6 * (k + 1) / 7 * math.sin(TAU * ph - k * 0.7), -amp * (k + 1) / 7 * math.sin(TAU * ph - k * 0.7))
                for k in range(7)}
        pose["Head"] = (0, 0.03 * math.sin(TAU * ph + 0.5), 0.05 * math.sin(TAU * ph + 0.8))
        pose["Jaw"] = (0, jaw * (0.5 + 0.5 * math.sin(TAU * ph * 2)), 0)
        pose["Lure"] = (0.2 * math.sin(TAU * ph), 0.15 * math.sin(TAU * ph + 1), 0)
        return pose

    def lunge(ph):
        # 0-0.35 draw back and gape, 0.35-0.55 strike, 0.55-1 recover.
        back = sstep(0.0, 0.3, ph) * (1 - sstep(0.35, 0.45, ph))
        strike = sstep(0.35, 0.45, ph) * (1 - sstep(0.6, 1.0, ph))
        gape = sstep(0.1, 0.35, ph) * (1 - sstep(0.45, 0.52, ph)) + 0.3 * strike * (1 - sstep(0.5, 0.6, ph))
        pose = {f"Spine{k}": (0, 0.12 * back * (k % 2 * 2 - 1), 0) for k in range(7)}
        pose["Head"] = ((0, -0.15 * back + 0.05 * strike, 0), (-0.08 * back + 0.18 * strike, 0, 0))
        pose["Jaw"] = (0, 0.85 * gape, 0)
        pose["Lure"] = (0, -0.4 * gape, 0)
        return pose
    m.anim("Swim", swim, 48)
    m.anim("Idle", lambda ph: swim(ph, 0.04, 0.12), 96)
    m.anim("Lunge", lunge, 36)
    return m


# =============================================================================
# Lanternjaw: a huge-headed, warty angler with a mouth of glass needles and an
# amber lure on a long rod.
# =============================================================================
def lanternjaw():
    m = Model("lanternjaw", 1.0)
    SKIN, RIDGE, BELLY, BACK = hexc("#2c2824"), hexc("#4a443c"), hexc("#3a342e"), hexc("#1c1a18")
    X0, X1 = -0.50, 0.46
    MOUTH = 0.66
    ry = profile([(0, 0.025), (0.12, 0.06), (0.35, 0.13), (0.62, 0.25), (0.78, 0.27), (0.92, 0.2), (1.0, 0.1)])
    rx = profile([(0, 0.02), (0.12, 0.05), (0.35, 0.11), (0.62, 0.2), (0.78, 0.215), (0.92, 0.16), (1.0, 0.08)])

    def rmod(t, a):
        s = math.sin(a)
        k = round_end(t, 0.03, 0.07)
        if s < -0.1:
            k *= 1 - 0.55 * sstep(MOUTH, MOUTH + 0.1, t) * sstep(-0.1, -0.55, s)
        return k

    def disp(t, a, p):
        s = math.sin(a)
        g = cell(p, 22)
        d = 0.011 * sstep(0.38, 0.05, g) * sstep(0.1, 0.3, t)   # warts
        d += 0.006 * fbm(p, 16, 3)
        d += 0.01 * bump(t, 0.86, 0.03) * bump(s, 0.5, 0.3)    # brow ridge
        d -= 0.006 * bump(t, 0.58, 0.015) * sstep(0.2, 0.8, abs(math.cos(a)))  # gill fold
        return d
    lo = Loft(lambda t: V(lerp(X0, X1, t), 0, 0.03 * math.sin(t * math.pi)), rx, ry, power=2.0, rmod=rmod, disp=disp,
              nt=150, na=48)

    def col(t, a, p):
        s = math.sin(a)
        c = mix(SKIN, BELLY, sstep(0.0, -0.7, s))
        c = mix(c, BACK, sstep(0.5, 1.0, s) * 0.6)
        c = mix(c, RIDGE, sstep(0.3, 0.05, cell(p, 22)) * 0.7)
        c = mix(c, scale_c(c, 0.6), clamp(-fbm(p, 9, 3) * 2) * 0.5)
        if t > MOUTH + 0.04 and s < -0.3:
            c = mix(c, GULLET, sstep(-0.3, -0.6, s))
        return c
    body_bones = ["Head", "Body", "Tail0", "Tail1", "Tail2"]
    bp = m.part("skin", body_bones)
    lo.build(bp, col)
    hinge = lo.path(MOUTH) + V(0, 0, -0.10)
    chin = lo.path(1.0) + V(0.08, 0, -0.12)
    jaw_and_teeth(m, lo, MOUTH + 0.06, 0.99, hinge, chin, 0.20, 0.135, 11, 10, 0.12, 0.10, (SKIN, BELLY), tooth_r=0.009,
                  under_a=1.15)
    gul = m.part("wet", "Head")
    sphere(gul, lo.path(0.82) + V(0, 0, -0.09), 0.13, color=GULLET, scale=(1.3, 1.0, 0.6))

    eyes = m.part("glow_pearl", "Head")
    for a in (math.pi - 0.75, 0.75):
        loft_eye(eyes, lo, 0.9, a, 0.026, fwd=0.4, sink=0.4, iris=hexc("#e8f0b0"), pupil=hexc("#3a3a10"), iris_frac=0.95,
                 pupil_frac=0.3)
    sp = m.part("chitin", body_bones)
    spines(sp, lo, 0.2, 0.8, 12, math.pi / 2, 0.06, lean=0.7, r=0.012, color=BACK)
    for a in (math.pi - 0.6, 0.6):
        spines(sp, lo, 0.3, 0.75, 7, a, 0.035, lean=0.8, r=0.009, color=BACK)

    # Lure rod and glowing bait.
    rod = m.part("skin", ["Lure0", "Lure1", "Lure2"])
    base, _ = lo.at(0.9, math.pi / 2)
    rpts = [base - V(0, 0, 0.01), base + V(0.05, 0, 0.16), base + V(0.2, 0, 0.26), base + V(0.33, 0, 0.2), base + V(0.36, 0, 0.12)]
    tube(rod, rpts, lambda t: lerp(0.014, 0.006, t), segs=8, color=RIDGE)
    bait = m.part("glow_amber", "Lure2")
    sphere(bait, rpts[-1] + V(0.005, 0, -0.03), 0.04, color=hexc("#ffc060"))
    for k in range(5):
        a = TAU * k / 5
        tube(rod, [rpts[-1] + V(0, 0, -0.06), rpts[-1] + V(0.02 * math.cos(a), 0.02 * math.sin(a), -0.11)], 0.0025, segs=4,
             color=hexc("#ffcf80"))

    # Fins: small pectoral fans, a frilled tail.
    fins = m.part("membrane", None)
    for sy, bn in ((-1, "PecL"), (1, "PecR")):
        p, _ = lo.at(0.55, math.pi / 2 + sy * -1.9)
        fin(fins, p + V(0.02, 0, 0.02), p + V(-0.02, 0, -0.02), lambda u, p=p, sy=sy: p + V(-0.12, sy * 0.05, 0.06 - 0.12 * u),
            thick=0.008, normal=V(0, sy, 0), ribs=6, rib_h=0.6, color=RIDGE, nu=10, nv=8, ruffle=0.006)
    end = lo.path(0.02)
    fin(fins, end + V(0.03, 0, 0.03), end + V(0.03, 0, -0.03),
        lambda u: end + V(-0.13 - 0.03 * math.sin(u * TAU * 3), 0, lerp(0.12, -0.12, u)), thick=0.01, normal=V(0, 1, 0),
        ribs=8, rib_h=0.6, color=RIDGE, nu=16, nv=8, ruffle=0.008)
    fins.bind = lambda p: ({"PecL": 1.0} if p.y < -0.12 else {"PecR": 1.0} if p.y > 0.12 else {"Tail2": 1.0}) if p.x < 0.25 else {"Head": 1.0}

    m.bone("Body", V(-0.05, 0, 0.0), V(0.15, 0, 0.0))
    m.bone("Head", V(0.15, 0, 0.0), V(X1, 0, 0.0), "Body")
    m.bone("Jaw", hinge, chin, "Head")
    m.bone("Tail0", V(-0.05, 0, 0), V(-0.22, 0, 0), "Body")
    m.bone("Tail1", V(-0.22, 0, 0), V(-0.38, 0, 0), "Tail0")
    m.bone("Tail2", V(-0.38, 0, 0), V(-0.62, 0, 0), "Tail1")
    m.bone("Lure0", rpts[0], rpts[1], "Head")
    m.bone("Lure1", rpts[1], rpts[3], "Lure0")
    m.bone("Lure2", rpts[3], rpts[4], "Lure1")
    for sy, bn in ((-1, "PecL"), (1, "PecR")):
        p, _ = lo.at(0.55, math.pi / 2 + sy * -1.9)
        m.bone(bn, p, p + V(-0.12, sy * 0.05, 0), "Body")

    def swim(ph, amp=0.12, jaw=0.08):
        pose = swim_wave(["Tail0", "Tail1", "Tail2"], ph, amp=amp, lag=0.8)
        pose["Body"] = ((0, 0.02 * math.sin(TAU * ph), -amp * 0.2 * math.sin(TAU * ph + 0.8)), (0, 0, 0.01 * math.sin(TAU * ph)))
        pose["Jaw"] = (0, jaw * (0.6 + 0.4 * math.sin(TAU * ph)), 0)
        pose["Lure0"] = (0, 0.05 * math.sin(TAU * ph), 0.04 * math.sin(TAU * ph + 1))
        pose["Lure1"] = (0, 0.1 * math.sin(TAU * ph - 0.7), 0.08 * math.sin(TAU * ph))
        pose["Lure2"] = (0, 0.2 * math.sin(TAU * ph - 1.4), 0.1 * math.sin(TAU * ph - 0.7))
        pose["PecL"] = (0, 0, 0.4 * math.sin(TAU * ph * 2))
        pose["PecR"] = (0, 0, -0.4 * math.sin(TAU * ph * 2 + 0.3))
        return pose

    def snap(ph):
        gape = sstep(0.0, 0.4, ph) * (1 - sstep(0.5, 0.58, ph))
        lunge = sstep(0.42, 0.55, ph) * (1 - sstep(0.6, 1.0, ph))
        pose = swim(ph, 0.05, 0.0)
        pose["Jaw"] = (0, 0.75 * gape, 0)
        pose["Body"] = ((0, -0.1 * gape + 0.05 * lunge, 0), (0.12 * lunge - 0.03 * gape, 0, 0))
        pose["Lure0"] = (0, -0.25 * gape, 0)
        return pose
    m.anim("Swim", swim, 60)
    m.anim("Idle", lambda ph: swim(ph, 0.03, 0.15), 120)
    m.anim("Snap", snap, 36)
    return m


# =============================================================================
# Pale stalker: long, sleek and dark, with a tall sail fin, gill slits and a
# grin of teeth; its eyes catch the lamp.
# =============================================================================
def stalker():
    m = Model("stalker", 1.0)
    SKIN, BACK, BELLY, BRONZE = hexc("#2e2b24"), hexc("#1b1a16"), hexc("#4c4638"), hexc("#6a5a3a")
    X0, X1 = -0.50, 0.50
    MOUTH = 0.86
    ry = profile([(0, 0.02), (0.12, 0.05), (0.45, 0.115), (0.65, 0.12), (0.82, 0.095), (0.94, 0.055), (1.0, 0.012)])
    rx = profile([(0, 0.015), (0.12, 0.035), (0.45, 0.08), (0.65, 0.083), (0.82, 0.07), (0.94, 0.04), (1.0, 0.01)])

    def rmod(t, a):
        s = math.sin(a)
        k = round_end(t, 0.03, 0.02)
        if s < -0.1:
            k *= 1 - 0.4 * sstep(MOUTH, MOUTH + 0.05, t) * sstep(-0.1, -0.6, s)
        return k

    def disp(t, a, p):
        s, c = math.sin(a), math.cos(a)
        d = 0.0
        # Gill slits.
        for gx in (0.74, 0.755, 0.77, 0.785):
            d -= 0.005 * bump(t, gx, 0.004) * sstep(0.2, 0.7, abs(c)) * sstep(-0.6, 0.0, s)
        # Bony ridges along the flank.
        d += 0.004 * bump(abs(c), 0.95, 0.06) * (0.5 + 0.5 * abs(math.sin(t * 90))) * sstep(0.1, 0.3, t) * (1 - sstep(0.7, 0.73, t))
        d += 0.003 * fbm(p, 30, 2)
        d += 0.006 * bump(t, 0.93, 0.025) * bump(s, 0.6, 0.25)
        return d
    lo = Loft(lambda t: V(lerp(X0, X1, t), 0, 0.012 * math.sin(t * math.pi)), rx, ry, power=2.0, rmod=rmod, disp=disp,
              nt=170, na=40)

    def col(t, a, p):
        s = math.sin(a)
        c = mix(SKIN, BELLY, sstep(-0.1, -0.7, s))
        c = mix(c, BACK, sstep(0.4, 1.0, s) * 0.8)
        c = mix(c, BRONZE, clamp(fbm(p, 10, 3) + 0.1) * 0.35 * sstep(-0.5, 0.3, s))
        c = mix(c, scale_c(c, 0.7), clamp(-fbm(p, 24, 2) * 2) * 0.4)
        if t > MOUTH + 0.02 and s < -0.35:
            c = mix(c, GULLET, sstep(-0.35, -0.7, s))
        return c
    body_bones = ["Head"] + [f"Spine{i}" for i in range(6)]
    bp = m.part("skin", body_bones)
    lo.build(bp, col)
    hinge, chin = lo.path(MOUTH) + V(0, 0, -0.035), lo.path(0.985) + V(-0.005, 0, -0.03)
    jaw_and_teeth(m, lo, MOUTH + 0.02, 0.985, hinge, chin, 0.06, 0.03, 12, 11, 0.028, 0.024, (SKIN, BELLY), tooth_r=0.005)
    eyes = m.part("glow_pearl", "Head")
    for a in (math.pi - 0.55, 0.55):
        loft_eye(eyes, lo, 0.925, a, 0.022, fwd=0.4, sink=0.45, iris=hexc("#f0d8b0"), pupil=hexc("#2a1a0a"), iris_frac=0.95,
                 pupil_frac=0.35)

    fins = m.part("membrane", body_bones)

    def fin_on(t0_, t1_, a, h, back=0.5, sharp=1.0):
        def root(u):
            return lo.at(lerp(t0_, t1_, u), a, lift=-0.004)[0]
        sz = 1 if math.sin(a) > 0 else -1

        def F(u, v):
            u = clamp(u)
            r = root(u)
            hh = h * (u ** 0.6) * (1 - u) ** 0.25 * 1.6
            return r + V(-back * h * v * (0.3 + u), 0, sz * hh * v)
        sheet(fins, F, 26, 8, lambda u, v: 0.008 * (1 - 0.7 * v), lambda u, v, p, s: mix(BACK, BRONZE, v * 0.3),
              disp=lambda u, v: 0.0015 * (1 - abs(math.sin(u * math.pi * 10))) ** 5)
    fin_on(0.48, 0.66, math.pi / 2, 0.16, back=0.9)
    fin_on(0.20, 0.27, math.pi / 2, 0.05, back=0.6)
    fin_on(0.22, 0.32, -math.pi / 2, 0.05, back=0.7)
    for sy, a in ((-1, math.pi + 0.6), (1, -0.6)):
        p, _ = lo.at(0.70, a)
        fin(fins, p + V(0.02, 0, 0.0), p + V(-0.02, 0, 0.0), lambda u, p=p, sy=sy: p + V(-0.12 - 0.04 * u, sy * 0.06, -0.08 + 0.04 * u),
            thick=0.007, normal=V(0, 0, 1), ribs=5, color=BACK, nu=10, nv=8)
    # Lunate tail.
    end = lo.path(0.01)
    tail = m.part("membrane", ["Spine4", "Spine5"])
    fin(tail, end + V(0.03, 0, 0.025), end + V(0.03, 0, -0.025),
        lambda u: end + V(-0.08 - 0.08 * abs(math.cos(u * math.pi)) ** 1.5, 0, lerp(0.16, -0.13, u) * (1 - 0.15 * bump(u, 0.5, 0.3))),
        thick=0.009, normal=V(0, 1, 0), ribs=10, color=BACK, nu=20, nv=8)

    m.bone("Head", V(0.22, 0, 0), V(X1, 0, 0))
    m.bone("Jaw", hinge, chin, "Head")
    xs = [lerp(X0 - 0.15, 0.22, k / 6) for k in range(7)]
    prev = "Head"
    for k in range(6):
        prev = m.bone(f"Spine{k}", V(xs[6 - k], 0, 0), V(xs[5 - k], 0, 0), prev)

    def swim(ph, amp=0.13):
        pose = {f"Spine{k}": (0, 0.02 * math.sin(TAU * ph - k * 0.6), -amp * ((k + 1) / 6) ** 1.3 * math.sin(TAU * ph - k * 0.6))
                for k in range(6)}
        pose["Head"] = (0, 0.02 * math.sin(TAU * ph), amp * 0.15 * math.sin(TAU * ph + 0.9))
        pose["Jaw"] = (0, 0.05 + 0.04 * math.sin(TAU * ph * 2), 0)
        return pose

    def strike(ph):
        coil = sstep(0.0, 0.35, ph) * (1 - sstep(0.4, 0.5, ph))
        go = sstep(0.4, 0.5, ph) * (1 - sstep(0.6, 1.0, ph))
        pose = {f"Spine{k}": (0, 0, 0.25 * coil * (1 if k < 3 else -1)) for k in range(6)}
        pose["Head"] = ((0, 0, -0.2 * coil), (-0.06 * coil + 0.2 * go, 0, 0))
        pose["Jaw"] = (0, 0.7 * (sstep(0.2, 0.42, ph) * (1 - sstep(0.5, 0.56, ph))), 0)
        return pose
    m.anim("Swim", swim, 40)
    m.anim("Idle", lambda ph: swim(ph, 0.05), 80)
    m.anim("Strike", strike, 30)
    return m


# =============================================================================
# Abyssal strider: a deep-sea spider. An armoured, plated body, a cluster of
# amber eyes over a hooked beak, and eight very long legs.
# =============================================================================
def strider():
    m = Model("strider", 1.0)
    PLATE, RUST, UNDER, BARN, LEGC = hexc("#26303a"), hexc("#6e3c22"), hexc("#1a1e24"), hexc("#c8c2b0"), hexc("#2a2f36")
    PLATES = 7

    def rmod(t, a):
        s = math.sin(a)
        k = round_end(t, 0.08, 0.1)
        if s < 0:
            k *= lerp(1.0, 0.7, sstep(0.0, -0.7, s))
        return k

    def disp(t, a, p):
        f = (t * PLATES) % 1.0
        d = 0.014 * (sstep(0.0, 0.3, f) - 0.9 * sstep(0.85, 1.0, f)) * sstep(-0.4, 0.2, math.sin(a))
        d += 0.004 * fbm(p, 20, 3)
        d -= 0.004 * sstep(0.04, 0.0, abs(math.sin(a) - 0.75) * (t > 0.6))  # cracks
        return d
    lo = Loft([V(-0.40, 0, 0.0), V(-0.15, 0, 0.06), V(0.12, 0, 0.07), V(0.32, 0, 0.03), V(0.42, 0, -0.03)],
              profile([(0, 0.08), (0.35, 0.16), (0.65, 0.15), (0.9, 0.1), (1.0, 0.06)]),
              profile([(0, 0.07), (0.35, 0.14), (0.65, 0.135), (0.9, 0.09), (1.0, 0.05)]),
              power=2.2, rmod=rmod, disp=disp, nt=140, na=44)

    def col(t, a, p):
        s = math.sin(a)
        f = (t * PLATES) % 1.0
        c = mix(PLATE, UNDER, sstep(0.0, -0.6, s))
        c = mix(c, RUST, clamp(fbm(p, 6, 3) * 2.0 + 0.2) * 0.7 * sstep(-0.3, 0.3, s))
        c = mix(c, hexc("#4a6070"), sstep(0.25, 0.0, f) * 0.5 * sstep(0.0, 0.5, s))
        c = mix(c, scale_c(c, 0.5), sstep(0.8, 1.0, f) * 0.6)
        c = mix(c, BARN, sstep(0.2, 0.05, cell(p, 30)) * sstep(0.3, 0.8, s) * (fbm(p, 4) > 0.15))
        return c
    bp = m.part("chitin", ["Body", "Abdomen", "Head"])
    lo.build(bp, col)

    # Beak and eyes.
    beak = m.part("chitin", "Head")
    tip = lo.path(1.0)
    for sz in (1, -1):
        tube(beak, [tip + V(-0.04, 0, sz * 0.012), tip + V(0.04, 0, sz * 0.006), tip + V(0.09, 0, -0.025 + sz * 0.004)],
             lambda t: lerp(0.03, 0.003, t), segs=10, colfn=lambda t, a, p: mix(PLATE, hexc("#0e1014"), t), flat=0.7)
    eyes = m.part("glow_amber", "Head")
    for sy in (-1, 1):
        for k, (dt, da, r) in enumerate(((0.9, 0.55, 0.018), (0.86, 0.75, 0.014), (0.93, 0.85, 0.012), (0.88, 0.45, 0.01))):
            loft_eye(eyes, lo, dt, math.pi / 2 + sy * -da * 1.1, r, fwd=0.4, sink=0.3, iris=hexc("#ffb040"),
                     pupil=hexc("#5a2a08"), iris_frac=0.9, pupil_frac=0.25)

    # Eight long legs: up to a high knee, then down to a needle foot.
    legs = m.part("chitin", None)
    leg_list = []
    for side, sy in (("L", -1), ("R", 1)):
        for i, (t, spread) in enumerate(((0.78, 0.55), (0.66, 0.2), (0.55, -0.15), (0.44, -0.5))):
            root, n = lo.at(t, math.pi / 2 + sy * -2.0, lift=-0.01)
            out = V(spread * 0.8, sy, 0).normalized()
            knee = root + out * 0.28 + V(0, 0, 0.32)
            foot = knee + out * 0.32 + V(spread * 0.08, 0, -0.62)
            ring = lambda tt: 1 + 0.18 * bump((tt * 5) % 1.0, 0.0, 0.12)  # noqa: E731
            tube(legs, [root, root.lerp(knee, 0.5) + out * 0.03 + V(0, 0, 0.06), knee],
                 lambda tt: 0.026 * (1 - 0.3 * tt) * ring(tt), segs=10, colfn=lambda tt, aa, q: mix(LEGC, RUST, clamp(fbm(q, 8) + 0.2) * 0.5))
            tube(legs, [knee, knee.lerp(foot, 0.45) + out * 0.03, foot], lambda tt: lerp(0.019, 0.003, tt ** 1.3) * ring(tt), segs=10,
                 colfn=lambda tt, aa, q: mix(LEGC, hexc("#0c0e12"), sstep(0.7, 1.0, tt)))
            sphere(legs, knee, 0.026, color=PLATE)
            sphere(legs, root, 0.03, color=UNDER)
            a, b = f"Leg{side}{i}a", f"Leg{side}{i}b"
            m.bone(a, root, knee, "Body")
            m.bone(b, knee, foot, a)
            leg_list.append((a, b, side, i))
    legs.bind = [n for a, b, _, _ in leg_list for n in (a, b)]

    m.bone("Body", lo.path(0.45), lo.path(0.75))
    m.bone("Head", lo.path(0.75), lo.path(1.0) + V(0.08, 0, 0), "Body")
    m.bone("Abdomen", lo.path(0.45), lo.path(0.0), "Body")

    def walk(ph, amp=1.0):
        pose = {"Body": ((0, 0.03 * amp * math.sin(TAU * ph * 2), 0), (0, 0, 0.02 * amp * math.sin(TAU * ph * 2))),
                "Abdomen": (0, 0.06 * amp * math.sin(TAU * ph * 2 - 0.6), 0.05 * amp * math.sin(TAU * ph)),
                "Head": (0, -0.04 * amp * math.sin(TAU * ph * 2), 0.03 * amp * math.sin(TAU * ph))}
        for a, b, side, i in leg_list:
            sy = -1 if side == "L" else 1
            off = 0.5 if (i + (side == "R")) % 2 else 0.0
            p = TAU * (ph + off)
            lift = max(0.0, math.sin(p))
            pose[a] = (sy * -0.25 * amp * lift, 0, 0.28 * amp * math.cos(p) * -sy)
            pose[b] = (sy * 0.2 * amp * lift, 0, 0)
        return pose
    m.anim("Walk", walk, 48)
    m.anim("Idle", lambda ph: walk(ph, 0.12), 96)
    return m


REGISTRY = {"lurker": lurker, "lanternjaw": lanternjaw, "stalker": stalker, "strider": strider}
