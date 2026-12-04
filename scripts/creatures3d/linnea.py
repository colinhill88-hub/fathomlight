"""
Linnea, the axolotl guide (Colin's daughter's idea and name), in 3D (Dec 4, 2026).

Built to match her 2D rig (src/actors/linneaRig.ts) and her paintings: soft coral
and peach, a cream throat and belly, a wide flat head with a gentle smile and
small dark eyes, three feathery gill stalks a side, four short legs with little
fingers, and a tall soft fin from the middle of her back round the tail.
Never hot pink, and never the Choir's cyan, violet or magenta.

About 1 unit long, head along +X. Clips: Idle (hovering, gills fluttering),
Swim (legs tucked, the tail doing the work), Walk (a slow paddle with the legs)
and Talk (bobbing, gills fanned).
"""

import math

from kit import (TAU, V, Loft, Model, bump, cell, clamp, fbm, hexc, lerp, loft_eye, mix, profile, round_end,
                 scale_c, sheet, sphere, spline, sstep, tube)

BACK = hexc("#d6826c")
SKIN = hexc("#e6a28a")
BELLY = hexc("#f2cdb4")
FIN = hexc("#e7ab94")
FIN_EDGE = hexc("#f6d6c4")
RACHIS = hexc("#cf7360")
FRILL = hexc("#e48a72")
FRILL_TIP = hexc("#f6bea4")
BLUSH = hexc("#de7363")
FRECKLE = hexc("#bf7d5c")
MOUTH = hexc("#9a4f44")

X0, X1 = -0.55, 0.45
BODY_BONES = ["Head", "Chest", "Hips", "Tail0", "Tail1", "Tail2"]


def linnea():
    m = Model("linnea", 1.0)

    def path(t):
        x = lerp(X0, X1, t)
        # The belly hangs a little lower under the body; the head sits level.
        return V(x, 0, -0.006 * bump(t, 0.6, 0.18))

    rx = profile([(0, 0.005), (0.1, 0.012), (0.3, 0.026), (0.45, 0.055), (0.55, 0.078), (0.68, 0.086), (0.76, 0.078),
                  (0.80, 0.096), (0.87, 0.124), (0.93, 0.120), (0.98, 0.09), (1.0, 0.06)])
    ry = profile([(0, 0.009), (0.1, 0.02), (0.3, 0.04), (0.45, 0.058), (0.55, 0.072), (0.68, 0.077), (0.76, 0.069),
                  (0.80, 0.077), (0.87, 0.084), (0.93, 0.076), (0.98, 0.056), (1.0, 0.036)])

    def mouth_s(t):
        # Height of the smile on the head (as sin of the ring angle); its corners turn up.
        return -0.30 + 0.17 * sstep(0.92, 0.86, t)

    def rmod(t, a):
        k = round_end(t, 0.02, 0.07)
        s = math.sin(a)
        # A soft round belly under the body.
        k *= 1.0 + 0.07 * max(0.0, -s) * bump(t, 0.6, 0.2)
        return k

    def power(t, a):
        # Flat-topped head, round body, a tail pressed thin.
        return 2.0 + 0.5 * sstep(0.8, 0.88, t)

    def disp(t, a, p):
        s = math.sin(a)
        d = 0.0015 * fbm(p, 30, 2)
        # The smile: a soft groove round the snout.
        d -= 0.006 * bump(s, mouth_s(t), 0.07) * sstep(0.855, 0.88, t)
        # Gentle costal grooves down the flanks.
        side = abs(math.cos(a))
        d -= 0.0018 * (1 - abs(math.sin(t * math.pi * 26))) ** 6 * bump(t, 0.6, 0.14) * sstep(0.3, 0.8, side)
        return d

    lo = Loft(path, rx, ry, power=power, rmod=rmod, disp=disp, nt=170, na=44)

    def col(t, a, p):
        s = math.sin(a)
        c = mix(SKIN, BELLY, sstep(-0.05, -0.6, s))
        c = mix(c, BACK, sstep(0.25, 0.95, s) * 0.8)
        # Cream throat below the smile.
        if t > 0.8:
            c = mix(c, BELLY, sstep(mouth_s(t) + 0.02, mouth_s(t) - 0.1, s) * sstep(0.8, 0.86, t))
            c = mix(c, MOUTH, bump(s, mouth_s(t), 0.045) * sstep(0.86, 0.875, t) * 0.85)
        # Rosy cheeks.
        c = mix(c, BLUSH, bump(t, 0.885, 0.035) * bump(s, -0.1, 0.22) * sstep(0.5, 0.9, abs(math.cos(a))) * 0.55)
        # A few freckles on the top of her head and back.
        if s > 0.2 and 0.55 < t < 0.95:
            f = cell(p, 55)
            c = mix(c, FRECKLE, sstep(0.24, 0.12, f) * sstep(0.2, 0.6, s) * 0.45)
        # Soft mottling, and a pale tail tip.
        c = mix(c, scale_c(c, 0.94), (fbm(p, 18, 2) * 0.5 + 0.5) * 0.3)
        c = mix(c, FIN_EDGE, sstep(0.25, 0.0, t) * 0.4)
        return c

    body = m.part("skin", BODY_BONES)
    lo.build(body, col)

    # Small dark eyes, set high on the sides of her wide head.
    eyes = m.part("eye", "Head")
    for a in (math.pi - 0.62, 0.62):
        loft_eye(eyes, lo, 0.915, a, 0.022, fwd=0.35, sink=0.35, iris=hexc("#5a3524"), pupil=hexc("#120b0c"),
                 iris_frac=0.95, pupil_frac=0.55)

    # Gills: three feathery stalks a side, fanning up and back from behind the head.
    stalks = ((0.5, 0.100, (0.50, -0.55, 0.62)), (0.95, 0.110, (0.72, -0.62, 0.16)), (1.38, 0.092, (0.70, -0.55, -0.26)))
    for side, sy in (("L", -1), ("R", 1)):
        for k, (da, L, (wn, wx, wz)) in enumerate(stalks):
            a0 = math.pi / 2 + da if side == "L" else math.pi / 2 - da
            root, n = lo.at(0.80, a0)
            d = (n * wn + V(wx, 0, wz)).normalized()
            pts = [root - n * 0.008, root + d * L * 0.5, root + d * L + V(-0.016, 0, 0.008)]
            bn = f"Gill{side}{k}"
            g = m.part("soft", bn)
            tube(g, pts, lambda t: lerp(0.0105, 0.005, t), segs=8, color=RACHIS)
            curve = spline(pts)
            across = d.cross(n).normalized()
            for j in range(14):
                t = 0.12 + j * 0.062
                q = curve(t)
                ln = 0.032 * (1 - 0.4 * t) + 0.007
                for sgn in (-1, 1):
                    tip = q + across * sgn * ln + d * ln * 0.45 + n * 0.004
                    tube(g, [q, tip], lambda tt: lerp(0.0042, 0.0018, tt), segs=5, nt=3,
                         colfn=lambda tt, aa, pp, t=t: mix(FRILL, FRILL_TIP, 0.25 + 0.6 * tt + 0.15 * t))
            sphere(g, pts[-1], 0.006, color=FRILL_TIP, segs=8, rings=5)
            m.bone(bn, root, root + d * L, "Head")

    # Legs: short and soft, with four fingers in front and five toes behind.
    def leg(name, t, sgn, parent, elbow, wrist, r0, r1, n_toes, toe_len):
        a = math.pi + 0.75 if sgn < 0 else -0.75
        root, n = lo.at(t, a)
        p0 = root - n * 0.012
        p1 = root + V(elbow[0], sgn * elbow[1], elbow[2])
        p2 = p1 + V(wrist[0], sgn * wrist[1], wrist[2])
        la, lb = f"{name}a", f"{name}b"
        limb = m.part("skin", [la, lb])
        tube(limb, [p0, p1, p2], lambda u: lerp(r0, r1, u), segs=10,
             colfn=lambda u, aa, pp: mix(SKIN, BELLY, 0.35 + 0.4 * u))
        hand = m.part("skin", lb)
        sphere(hand, p2 + V(0.004, 0, -0.004), r1 * 1.05, color=mix(SKIN, BELLY, 0.6), segs=10, rings=7, scale=(1.2, 1.1, 0.65))
        for i in range(n_toes):
            phi = lerp(-0.55, 1.05, i / max(1, n_toes - 1))
            dv = V(math.cos(phi), sgn * math.sin(phi) * 0.75, -0.18).normalized()
            base = p2 + V(0.004, 0, -0.005)
            ln = toe_len * (0.8 + 0.2 * math.sin(math.pi * i / max(1, n_toes - 1)))
            tube(hand, [base, base + dv * ln], lambda u: lerp(0.0048, 0.0032, u), segs=6, nt=4, color=mix(SKIN, BELLY, 0.55))
            sphere(hand, base + dv * ln, 0.0042, color=mix(BELLY, FIN_EDGE, 0.4), segs=8, rings=5)
        m.bone(la, root, p1, parent)
        m.bone(lb, p1, p2, la)

    for side, sy in (("L", -1), ("R", 1)):
        leg(f"LegF{side}", 0.71, sy, "Chest", (0.006, 0.036, -0.03), (0.024, 0.006, -0.03), 0.020, 0.014, 4, 0.026)
        leg(f"LegH{side}", 0.47, sy, "Hips", (-0.014, 0.040, -0.026), (0.02, 0.008, -0.034), 0.022, 0.015, 5, 0.028)

    # The fin: tall and soft along her back and round the tail, a lower one underneath.
    fins = m.part("membrane", BODY_BONES)

    def ribbon(t_start, top, height):
        def tt(u):
            return lerp(t_start, 0.004, clamp(u))

        def F(u, v):
            t = tt(u)
            r = lo.at(t, math.pi / 2 if top else -math.pi / 2, lift=-0.003)[0]
            h = height(t) * (0.15 + 0.85 * sstep(0.0, 0.1, t))
            return r + V(-0.018 * v, 0, (h if top else -h) * v)

        def fcol(u, v, p, s):
            c = mix(FIN, FIN_EDGE, sstep(0.2, 1.0, v) * 0.85)
            # Faint rays.
            c = mix(c, scale_c(FIN, 0.9), (1 - abs(math.sin(u * math.pi * 34))) ** 8 * (1 - v) * 0.5)
            return c
        sheet(fins, F, 90, 6, lambda u, v: 0.0055 * (1 - 0.65 * v), fcol,
              disp=lambda u, v: 0.0016 * math.sin(u * math.pi * 28) * v * v)

    ribbon(0.58, True, lambda t: 0.058 * sstep(0.58, 0.40, t) * (0.8 + 0.2 * sstep(0.42, 0.18, t)))
    ribbon(0.40, False, lambda t: 0.034 * sstep(0.40, 0.26, t))

    # Rig: the chest is the root; the head forward, the tail chain backward.
    m.bone("Chest", V(0.06, 0, 0), V(0.24, 0, 0))
    m.bone("Head", V(0.24, 0, 0), V(X1, 0, 0), "Chest")
    m.bone("Hips", V(0.06, 0, 0), V(-0.12, 0, 0), "Chest")
    m.bone("Tail0", V(-0.12, 0, 0), V(-0.26, 0, 0), "Hips")
    m.bone("Tail1", V(-0.26, 0, 0), V(-0.40, 0, 0), "Tail0")
    m.bone("Tail2", V(-0.40, 0, 0), V(X0, 0, 0), "Tail1")

    def gills(pose, ph, flutter=0.12, fan=0.0, speed=2):
        for side, sy in (("L", -1), ("R", 1)):
            for k in range(3):
                w = math.sin(TAU * ph * speed + k * 1.3 + (0.6 if sy > 0 else 0.0))
                # Up (about Y) and out (about Z, mirrored per side).
                pose[f"Gill{side}{k}"] = (0, flutter * w + fan * 0.35, -sy * (fan * 0.4 + flutter * 0.4 * w))
        return pose

    def tail(pose, ph, amp, lag=0.85):
        for i, b in enumerate(("Hips", "Tail0", "Tail1", "Tail2")):
            k = (i + 1) / 4
            w = math.sin(TAU * ph - i * lag)
            pose[b] = (0, amp * (0.3 + 0.7 * k) * w, -0.4 * amp * (0.3 + 0.7 * k) * w)
        return pose

    def legs(pose, ph, swing, tuck=0.0, lift=0.18):
        for side, sy in (("L", -1), ("R", 1)):
            for front, off in ((True, 0.0), (False, 0.5)):
                # Diagonal pairs move together.
                q = TAU * ph + off * TAU + (0.5 * TAU if sy > 0 else 0.0)
                w = math.sin(q)
                nm = f"Leg{'F' if front else 'H'}{side}"
                back = -sy * tuck
                pose[f"{nm}a"] = (sy * lift * max(0.0, math.cos(q)) * (1 - tuck), 0, -sy * swing * w * (1 - tuck) + back)
                pose[f"{nm}b"] = (0, 0.25 * swing * math.cos(q) * (1 - tuck) - 0.5 * tuck, 0)
        return pose

    def idle(ph):
        pose = {"Chest": ((0, 0.02 * math.sin(TAU * ph), 0), (0, 0, 0.008 * math.sin(TAU * ph)))}
        pose["Head"] = (0, -0.03 * math.sin(TAU * ph + 0.5), 0.02 * math.sin(TAU * ph * 2))
        tail(pose, ph * 2, 0.07)
        legs(pose, ph * 2, 0.12, lift=0.06)
        return gills(pose, ph, 0.12, speed=4)

    def swim(ph):
        pose = {"Chest": ((0, -0.05 * math.sin(TAU * ph + 0.9), 0.04 * math.sin(TAU * ph + 0.9)), (0, 0, 0.006 * math.sin(TAU * ph)))}
        pose["Head"] = (0, 0.06 * math.sin(TAU * ph + 1.5), -0.04 * math.sin(TAU * ph + 1.5))
        tail(pose, ph, 0.32)
        legs(pose, ph, 0.0, tuck=1.05)
        return gills(pose, ph, 0.08, fan=-0.25, speed=1)

    def walk(ph):
        pose = {"Chest": ((0, 0, 0.05 * math.sin(TAU * ph)), (0, 0, 0.005 * math.sin(TAU * ph * 2)))}
        pose["Head"] = (0, 0, -0.04 * math.sin(TAU * ph))
        tail(pose, ph, 0.12)
        legs(pose, ph, 0.55)
        return gills(pose, ph, 0.12, speed=2)

    def talk(ph):
        pose = {"Chest": ((0, 0.03 * math.sin(TAU * ph), 0), (0, 0, 0.014 * math.sin(TAU * ph)))}
        pose["Head"] = (0, -0.1 * math.sin(TAU * ph * 2) - 0.04, 0.03 * math.sin(TAU * ph))
        tail(pose, ph, 0.09)
        legs(pose, ph, 0.14, lift=0.08)
        return gills(pose, ph, 0.18, fan=0.55, speed=2)

    m.anim("Idle", idle, 90)
    m.anim("Swim", swim, 36)
    m.anim("Walk", walk, 48)
    m.anim("Talk", talk, 36)
    return m


REGISTRY = {"linnea": linnea}
