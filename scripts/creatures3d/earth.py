"""
The keepable creatures of Earth's sea (milestones 4, 7, 10, phase 22), in their
first colour (trait colour 0) and first pattern. Cute and soft near the
surface: no teeth, big friendly eyes, warm glows (DESIGN.md, Art direction).

Each is about 1 unit long, head along +X, and carries Swim (or Walk/Crawl)
and Idle loops.
"""

import math

from kit import (TAU, V, Loft, Model, Vector, bump, cell, clamp, torus, Matrix, dot_light, surf_at, eye, fbm, fin, frame, hexc, lathe, lerp, loft_eye,
                 mix, nz, profile, round_end, scale_c, scales, sheet, sphere, spline, sstep, swim_wave, tube)


# =============================================================================
# Glowfin: a round striped fish with a big dark eye and a glowing lure.
# =============================================================================
def glowfin():
    m = Model("glowfin", 1.0)
    BODY, STRIPE, BELLY, FIN, LURE = hexc("#d27a86"), hexc("#9a4a5c"), hexc("#f0c2b8"), hexc("#b85f70"), hexc("#fff2a8")
    x0, x1 = -0.30, 0.42
    path = lambda t: V(lerp(x0, x1, t), 0, 0.012 * math.sin(t * math.pi))
    ry = profile([(0.0, 0.058), (0.12, 0.085), (0.42, 0.215), (0.66, 0.225), (0.86, 0.17), (1.0, 0.07)])
    rx = profile([(0.0, 0.030), (0.12, 0.048), (0.45, 0.140), (0.68, 0.142), (0.88, 0.110), (1.0, 0.05)])

    def rmod(t, a):
        k = round_end(t, 0.04, 0.14)
        # Fuller belly, flatter back.
        k *= 1.0 + 0.06 * max(0.0, -math.sin(a)) - 0.03 * max(0.0, math.sin(a))
        return k

    def disp(t, a, p):
        d = 0.0
        side = abs(math.cos(a))
        # Scales on the flank (not the head or the belly seam).
        sc = scales(t, a, 15, 34) * sstep(0.08, 0.2, t) * (1 - sstep(0.66, 0.72, t)) * sstep(0.1, 0.35, side + 0.15)
        d -= 0.0035 * sc
        # Gill cover: a raised curved rim behind the eye.
        gx = 0.72 + 0.035 * math.cos(math.sin(a) * 1.6)
        d += 0.006 * bump(t, gx, 0.018) * sstep(0.15, 0.5, side)
        d += 0.004 * sstep(gx, gx + 0.03, t) * sstep(0.2, 0.6, side) * (1 - sstep(0.9, 1.0, t))
        # The smile: a soft groove at the snout, a little below the middle.
        mo = bump(t, 0.95, 0.04) * bump(math.sin(a), -0.18, 0.18) * sstep(0.3, 0.7, side)
        d -= 0.007 * mo
        return d

    lo = Loft(path, rx, ry, power=2.1, rmod=rmod, disp=disp, nt=90, na=48)

    def colfn(t, a, p):
        s = math.sin(a)
        c = mix(BODY, BELLY, sstep(0.05, -0.55, s))
        c = mix(c, scale_c(BODY, 0.86), sstep(0.55, 0.95, s) * 0.6)
        # Three curved stripes.
        for sx in (0.34, 0.48, 0.61):
            cx = sx + 0.035 * (1 - s * s)
            c = mix(c, STRIPE, bump(t, cx, 0.03) * sstep(-0.85, -0.55, s) * 0.85)
        sc = scales(t, a, 15, 34) * sstep(0.08, 0.2, t) * (1 - sstep(0.66, 0.72, t))
        c = mix(c, scale_c(c, 0.82), sc * 0.55)
        gx = 0.72 + 0.035 * math.cos(s * 1.6)
        c = mix(c, STRIPE, bump(t, gx, 0.012) * 0.6)
        mo = bump(t, 0.95, 0.03) * bump(s, -0.18, 0.12) * sstep(0.3, 0.7, abs(math.cos(a)))
        c = mix(c, scale_c(STRIPE, 0.6), mo)
        c = mix(c, scale_c(c, 0.9), (fbm(p, 14, 2) * 0.5 + 0.5) * 0.25)
        return c

    body = m.part("skin", ["Head", "Body", "Tail0", "Tail1"])
    lo.build(body, colfn)

    # Eyes (both sides), big and dark with a warm brown iris.
    eyes = m.part("eye", "Head")
    for a in (math.pi - 0.42, 0.42):
        loft_eye(eyes, lo, 0.835, a, 0.08, fwd=0.25, sink=0.5, iris=hexc("#5a3a22"), pupil=hexc("#0b0a0c"),
                 iris_frac=0.9, pupil_frac=0.55)

    # Lure: a curling stalk from the forehead to a glowing bulb.
    p0, n0 = lo.at(0.80, math.pi / 2)
    stalk_pts = [p0 - n0 * 0.01, p0 + V(0.02, 0, 0.10), p0 + V(0.10, 0, 0.17), p0 + V(0.20, 0, 0.15), p0 + V(0.225, 0, 0.10)]
    stalk = m.part("skin", ["Lure0", "Lure1"])
    tube(stalk, stalk_pts, lambda t: lerp(0.014, 0.0075, t), segs=10, color=STRIPE)
    bulb = m.part("glow_gold", "Lure1")
    sphere(bulb, stalk_pts[-1] + V(0.003, 0, -0.022), 0.03, color=LURE, segs=16, rings=10)
    for k in range(3):  # tiny filaments under the bulb
        a = TAU * k / 3
        tube(stalk, [stalk_pts[-1] + V(0, 0, -0.045), stalk_pts[-1] + V(0.012 * math.cos(a), 0.012 * math.sin(a), -0.075)],
             0.003, segs=5, color=LURE)

    # Side-line lights (pattern 0).
    glow = m.part("glow_gold", ["Body", "Tail0", "Tail1"])
    for k in range(7):
        t = 0.18 + k * 0.075
        for a in (math.pi + 0.05, -0.05):
            p, n = lo.at(t, a, lift=-0.002)
            M = frame(p, n)
            r = 0.011 - k * 0.0006
            lathe(glow, M, [(0, -0.003), (r, -0.003), (r * 0.9, 0.003), (r * 0.5, 0.0055), (0, 0.006)], 10, color=LURE)

    # Fins.
    fins = m.part("membrane", ["Body", "Tail0", "Tail1", "Tail2", "Head"])

    def fcol(c0, c1):
        return lambda u, v, p, s: mix(c0, c1, sstep(0.1, 1.0, v) * 0.7)

    # Tail fan: a soft round-lobed fan from the peduncle.
    pa, _ = lo.at(0.02, math.pi / 2)
    pb, _ = lo.at(0.02, -math.pi / 2)
    ta, tb = pa + V(0.015, 0, 0.012), pb + V(0.015, 0, -0.012)

    def tail_out(u):
        ang = lerp(0.95, -0.95, u)
        r = 0.21 * (0.82 + 0.18 * math.cos(u * TAU * 1.0)) * (1 - 0.12 * bump(u, 0.5, 0.25))
        return V(x0 - 0.02 - math.cos(ang) * r, 0, math.sin(ang) * r)
    fin(fins, ta, tb, tail_out, thick=0.012, normal=V(0, 1, 0), ribs=9, rib_h=0.5, colfn=fcol(FIN, STRIPE),
        nu=26, nv=12, ruffle=0.004)

    # Dorsal fin: low and lobed, along the back.
    def dors_root(u):
        return lo.at(lerp(0.30, 0.64, u), math.pi / 2, lift=-0.004)[0]

    def dors_out(u):
        r = dors_root(u)
        h = 0.085 * math.sin(u * math.pi) ** 0.7 * (0.88 + 0.12 * math.cos(u * TAU * 2))
        return r + V(-0.05 * u - 0.02, 0, h)
    fs = m.part("membrane", ["Body", "Tail0", "Head"])
    sheet(fs, lambda u, v: dors_root(clamp(u)).lerp(dors_out(clamp(u)), v), 20, 8,
          lambda u, v: 0.010 * (1 - 0.7 * v) * min(1, 4 * u, 4 * (1 - u) + 0.05), fcol(FIN, STRIPE),
          disp=lambda u, v: 0.002 * (1 - abs(math.sin(u * math.pi * 6))) ** 6)
    # Anal fin under the tail.
    def anal_root(u):
        return lo.at(lerp(0.18, 0.40, u), -math.pi / 2, lift=-0.003)[0]

    def anal_out(u):
        return anal_root(u) + V(-0.04 * u - 0.02, 0, -0.05 * math.sin(u * math.pi) ** 0.8)
    sheet(fs, lambda u, v: anal_root(clamp(u)).lerp(anal_out(clamp(u)), v), 14, 6,
          lambda u, v: 0.008 * (1 - 0.7 * v) * min(1, 4 * u + 0.05, 4 * (1 - u) + 0.05), fcol(FIN, STRIPE))

    # Pectoral fins: rounded paddles behind the gill cover (animated).
    for side, a, bn in (("L", math.pi - 0.75, "PecL"), ("R", 0.75, "PecR")):
        pc = m.part("membrane", bn)
        r0, n0 = lo.at(0.66, a + 0.18, lift=-0.002)
        r1, _ = lo.at(0.64, a - 0.18, lift=-0.002)
        sgn = -1 if side == "L" else 1
        out = lambda u, r0=r0, r1=r1, sgn=sgn: r0.lerp(r1, u) + V(-0.045 - 0.075 * math.sin(u * math.pi) ** 0.6, sgn * 0.022 * math.sin(u * math.pi), -0.012 * u)
        fin(pc, r0, r1, out, thick=0.007, normal=V(0, sgn, 0.0), ribs=5, rib_h=0.5, colfn=fcol(FIN, STRIPE), nu=14, nv=8,
            curl=sgn * 0.012)
    # Pelvic fins: small, under the belly.
    for sgn, bn in ((-1, "PecL"), (1, "PecR")):
        pc = m.part("membrane", bn)
        r0, _ = lo.at(0.56, -math.pi / 2 + sgn * -0.5, lift=-0.002)
        r1, _ = lo.at(0.50, -math.pi / 2 + sgn * -0.5, lift=-0.002)
        out = lambda u, r0=r0, r1=r1, sgn=sgn: r0.lerp(r1, u) + V(-0.05, sgn * 0.015, -0.045 * math.sin(u * math.pi * 0.9 + 0.2))
        fin(pc, r0, r1, out, thick=0.006, normal=V(0, sgn, 0), ribs=3, colfn=fcol(FIN, STRIPE), nu=8, nv=6)

    # Rig: head at the front; the tail chain carries the swimming wave.
    m.bone("Body", V(0.05, 0, 0), V(0.24, 0, 0))
    m.bone("Head", V(0.24, 0, 0), V(0.43, 0, 0), "Body")
    m.bone("Tail0", V(0.05, 0, 0), V(-0.13, 0, 0), "Body")
    m.bone("Tail1", V(-0.13, 0, 0), V(-0.30, 0, 0), "Tail0")
    m.bone("Tail2", V(-0.30, 0, 0), V(-0.52, 0, 0), "Tail1")
    m.bone("Lure0", p0, p0 + V(0.10, 0, 0.17), "Head")
    m.bone("Lure1", p0 + V(0.10, 0, 0.17), stalk_pts[-1], "Lure0")
    m.bone("PecL", lo.at(0.66, math.pi - 0.75)[0], lo.at(0.66, math.pi - 0.75)[0] + V(-0.1, 0, 0), "Body")
    m.bone("PecR", lo.at(0.66, 0.75)[0], lo.at(0.66, 0.75)[0] + V(-0.1, 0, 0), "Body")

    def swim(ph, amp=0.16, flap=0.55, bob=0.012):
        pose = swim_wave(["Tail0", "Tail1", "Tail2"], ph, amp=amp, lag=0.8)
        pose["Body"] = ((0, 0, -amp * 0.25 * math.sin(TAU * ph + 0.8)), (0, 0, bob * math.sin(TAU * ph)))
        pose["Head"] = (0, 0, -amp * 0.2 * math.sin(TAU * ph + 1.4))
        pose["PecL"] = (0.12 * flap * math.sin(TAU * ph * 2 + 1), 0, flap * (0.5 + 0.5 * math.sin(TAU * ph * 2)))
        pose["PecR"] = (-0.12 * flap * math.sin(TAU * ph * 2 + 1.5), 0, -flap * (0.5 + 0.5 * math.sin(TAU * ph * 2 + 0.5)))
        pose["Lure0"] = (0, 0.12 * math.sin(TAU * ph - 0.6), 0.05 * math.sin(TAU * ph))
        pose["Lure1"] = (0, 0.2 * math.sin(TAU * ph - 1.4), 0.08 * math.sin(TAU * ph - 0.9))
        return pose
    m.anim("Swim", swim, 36)
    m.anim("Idle", lambda ph: swim(ph, amp=0.05, flap=0.35, bob=0.02), 72)
    return m


# =============================================================================
# Puffcap: a small peach jelly with a frilled rim, glowing polka dots and two
# dark eye spots, so it seems to look at you.
# =============================================================================
def puffcap():
    m = Model("puffcap", 1.0)
    BODY, RIM, INNER, DOT = hexc("#f6c7ad"), hexc("#fde6d6"), hexc("#e99f8e"), hexc("#ffcf8a")
    R, H = 0.44, 0.40
    LOBES = 9
    PH_MAX = 1.95  # past the equator: the rim curls under

    def bell(u, v):
        th = TAU * u
        ph = v * PH_MAX
        lobe = 0.5 + 0.5 * math.cos(th * LOBES)
        rr = R * math.sin(ph) * (1 + 0.035 * math.sin(th * 3 + v * 4) * v)
        rr *= 1 + 0.07 * lobe * sstep(0.7, 1.0, v)
        z = H * math.cos(ph) - 0.04 * lobe * sstep(0.8, 1.0, v)
        # Soft vertical folds on the dome, like the plate.
        rr *= 1 + 0.012 * math.cos(th * LOBES * 2) * sstep(0.3, 0.8, v)
        return V(rr * math.cos(th), rr * math.sin(th), z)

    def bcol(u, v, p, side):
        if side < 0:
            return mix(INNER, BODY, 0.3)
        c = mix(BODY, RIM, sstep(0.72, 1.0, v))
        c = mix(c, hexc("#fbd9c4"), sstep(0.25, 0.0, v) * 0.5)
        c = mix(c, scale_c(c, 0.9), (fbm(p, 9, 2) * 0.5 + 0.5) * 0.35)
        return c
    bp = m.part("skin")
    sheet(bp, bell, 72, 30, lambda u, v: lerp(0.07, 0.025, v), bcol, closed_u=True, orient=lambda p: p - V(0, 0, -0.1))

    # Inner frill: a second, smaller scalloped skirt under the rim.
    def frill(u, v):
        th = TAU * u + 0.2
        lobe = 0.5 + 0.5 * math.cos(th * (LOBES + 2))
        rr = lerp(R * 0.78, R * 0.86 + 0.03 * lobe, v)
        z = lerp(-0.08, -0.20 - 0.035 * lobe, v)
        return V(rr * math.cos(th), rr * math.sin(th), z)
    fp = m.part("jelly")
    sheet(fp, frill, 80, 8, lambda u, v: 0.018 * (1 - 0.5 * v), lambda u, v, p, s: mix(INNER, RIM, v * 0.6), closed_u=True,
          orient=lambda p: V(p.x, p.y, 0))

    # Eye spots on the camera side, low on the bell.
    eyes = m.part("eye", "Bell")
    for du in (-0.055, 0.055):
        u = 0.75 + du  # th = 3pi/2 -> -Y, the camera side
        p, n = surf_at(bell, u, 0.62)
        n = n if n.dot(p - V(0, 0, -0.1)) > 0 else -n
        eye(eyes, p + n * 0.022, n, 0.026, iris=hexc("#2a1c1c"), pupil=hexc("#0c0808"), iris_frac=0.95,
            pupil_frac=0.7, flat=0.55)

    # Polka-dot lights on the dome.
    dots = m.part("glow_amber", "Bell")
    for i in range(26):
        u = (i * 0.618034 + 0.1) % 1.0
        v = 0.16 + 0.64 * math.sqrt((i + 0.5) / 26)
        if abs(u - 0.75) < 0.09 and 0.5 < v < 0.75:
            continue  # keep the face clear
        p, n = surf_at(bell, u, v)
        n = n if n.dot(p - V(0, 0, -0.1)) > 0 else -n
        dot_light(dots, p + n * 0.034, n, 0.018 + 0.006 * math.sin(i), DOT)

    # Tentacles: short, curling ribbons under the bell.
    ten = m.part("jelly")
    for k in range(8):
        th = TAU * (k + 0.5) / 8
        c, s = math.cos(th), math.sin(th)
        r0 = R * 0.6
        pts = [V(c * r0, s * r0, -0.12)]
        for j in range(1, 6):
            rr = r0 * (1 - 0.05 * j) + 0.025 * math.sin(j * 1.7 + k)
            pts.append(V(c * rr + 0.015 * math.sin(j * 2 + k) * -s, s * rr + 0.015 * math.sin(j * 2 + k) * c, -0.12 - j * 0.065))
        tube(ten, pts, lambda t: lerp(0.018, 0.004, t), segs=8, color=mix(INNER, RIM, 0.4))

    # Rig: the bell, eight rim flaps, a two-bone chain per tentacle.
    m.bone("Bell", V(0, 0, -0.05), V(0, 0, H))
    rim_z = H * math.cos(PH_MAX * 0.75)
    for k in range(8):
        th = TAU * k / 8
        d = V(math.cos(th), math.sin(th), 0)
        m.bone(f"Rim{k}", V(0, 0, rim_z) + d * R * 0.45, d * R * 1.05 + V(0, 0, H * math.cos(PH_MAX)), "Bell")
    for k in range(8):
        th = TAU * (k + 0.5) / 8
        d = V(math.cos(th), math.sin(th), 0)
        m.bone(f"Ten{k}a", d * R * 0.6 + V(0, 0, -0.12), d * R * 0.55 + V(0, 0, -0.27), f"Rim{k}")
        m.bone(f"Ten{k}b", d * R * 0.55 + V(0, 0, -0.27), d * R * 0.5 + V(0, 0, -0.45), f"Ten{k}a")

    def pulse(ph, k_amp=1.0, bob=0.035):
        c = math.sin(TAU * ph)
        pose = {"Bell": {"t": (0, 0, bob * math.sin(TAU * ph - 1.2)), "s": (1 + 0.05 * c * k_amp, 1 - 0.05 * c * k_amp, 1 + 0.05 * c * k_amp)}}
        for k in range(8):
            th = TAU * k / 8
            tang = (-math.sin(th), math.cos(th), 0)
            pose[f"Rim{k}"] = {"aa": (tang, 0.22 * k_amp * c)}
        for k in range(8):
            th = TAU * (k + 0.5) / 8
            tang = (-math.sin(th), math.cos(th), 0)
            pose[f"Ten{k}a"] = {"aa": (tang, -0.25 * k_amp * math.sin(TAU * ph - 0.9))}
            pose[f"Ten{k}b"] = {"aa": (tang, -0.35 * k_amp * math.sin(TAU * ph - 1.7))}
        return pose
    m.anim("Swim", pulse, 42)
    m.anim("Idle", lambda ph: pulse(ph, 0.45, 0.02), 72)
    return m


# =============================================================================
# Dapple ray: a palm-sized sandy ray with dappled rings on its back, big eyes
# on little bumps, rippling wing edges and a tail light.
# =============================================================================
def ray():
    m = Model("ray", 1.0)
    TOP, RING, BELLY, EDGE, LIGHT = hexc("#c9b493"), hexc("#efe3c6"), hexc("#efe8da"), hexc("#a38f70"), hexc("#ffcf7a")
    S = 0.56

    def plan(u, v):
        y = lerp(S, -S, u)
        s = abs(y) / S
        xf = 0.30 * (1 - s ** 1.5) - 0.10 * s ** 1.2 + 0.03 * bump(s, 0.0, 0.12)
        xb = -0.22 * (1 - s ** 2.2) - 0.13 * s
        x = lerp(xf, xb, v)
        z = 0.11 * s ** 2.6 + 0.012 * math.sin(v * math.pi) * (1 - s)
        return V(x, y, z), s

    def body_th(p, s):
        e = 1 - (p.y / 0.18) ** 2 - ((p.x - 0.02) / 0.27) ** 2
        return 0.095 * math.sqrt(max(0.0, e)) + 0.014 * max(0.0, 1 - s) ** 1.5 + 0.004

    def F(u, v):
        return plan(clamp(u), clamp(v))[0]

    def th(u, v):
        p, s = plan(clamp(u), clamp(v))
        return body_th(p, s) * (1 - 0.6 * sstep(0.0, 0.03, -v + 0.03))

    def col(u, v, p, side):
        s = abs(p.y) / S
        if side < 0:
            return mix(BELLY, EDGE, sstep(0.85, 1.0, s) * 0.4)
        c = mix(TOP, EDGE, sstep(0.82, 1.0, s) * 0.5 + sstep(0.08, 0.0, v) * 0.3)
        d = cell(V(p.x, p.y, 0.0), 11.0)
        ring = bump(d, 0.30, 0.09) * (0.6 + 0.4 * sstep(-0.3, 0.2, nz(p, 4)))
        ring = max(ring, sstep(0.16, 0.08, d) * 0.7)
        c = mix(c, RING, ring * (1 - sstep(0.85, 1.0, s)))
        c = mix(c, scale_c(c, 0.88), (fbm(p, 12, 2) * 0.5 + 0.5) * 0.3)
        return c

    def F_off(u, v):
        p = F(u, v)
        s = abs(p.y) / S
        return p + V(0, 0, body_th(p, s) * 0.22)  # flatter belly, domed back
    body = m.part("skin", None)
    sheet(body, F_off, 64, 36, th, col, orient=lambda p: V(0, 0, 1))

    # Eye bumps with eyes on top, and spiracles behind them.
    eyes = m.part("eye", "Body")
    bumps = m.part("skin", "Body")
    for sy in (-1, 1):
        base = V(0.17, sy * 0.075, 0.0)
        top_z = body_th(base, 0.15) * 0.5 + body_th(base, 0.15) * 0.22
        c = base + V(0, 0, top_z)
        sphere(bumps, c, 0.042, color=TOP, scale=(1.1, 0.9, 0.7))
        eye(eyes, c + V(0.004, sy * 0.012, 0.012), V(0.35, sy * 0.85, 0.55), 0.03, iris=hexc("#3a2a1a"),
            pupil=hexc("#080606"), iris_frac=0.92, pupil_frac=0.6)
        sp = base + V(-0.07, sy * 0.01, top_z - 0.004)
        sphere(bumps, sp, 0.016, color=scale_c(EDGE, 0.55), scale=(1.3, 0.8, 0.35))

    # Tail: a slim whip with two finlets and the tail light.
    tail_pts = [V(-0.18, 0, 0.02), V(-0.33, 0, 0.03), V(-0.50, 0, 0.04), V(-0.68, 0, 0.035)]
    tl = m.part("skin", ["Tail0", "Tail1", "Tail2"])
    tube(tl, tail_pts, lambda t: lerp(0.032, 0.006, t ** 0.8), segs=12,
         colfn=lambda t, a, p: mix(TOP, BELLY, sstep(0.0, -0.8, math.sin(a)) * 0.6), flat=0.8)
    fins = m.part("membrane", ["Tail0", "Tail1"])
    for x0_, h in ((-0.34, 0.045), (-0.44, 0.03)):
        fin(fins, V(x0_, 0, 0.045), V(x0_ - 0.07, 0, 0.042), lambda u, x0_=x0_, h=h: V(x0_ - 0.07 * u - 0.03, 0, 0.045 + h * math.sin(math.pi * (1 - u) ** 0.7)),
            thick=0.006, normal=V(0, 1, 0), color=EDGE, nu=8, nv=5)
    light = m.part("glow_amber", "Tail2")
    sphere(light, tail_pts[-1] + V(-0.008, 0, 0), 0.016, color=LIGHT, scale=(1.6, 1, 1))

    m.bone("Body", V(-0.15, 0, 0), V(0.25, 0, 0))
    m.bone("WingL0", V(0.0, -0.12, 0), V(0.0, -0.30, 0.01), "Body")
    m.bone("WingL1", V(0.0, -0.30, 0.01), V(-0.05, -0.52, 0.1), "WingL0")
    m.bone("WingR0", V(0.0, 0.12, 0), V(0.0, 0.30, 0.01), "Body")
    m.bone("WingR1", V(0.0, 0.30, 0.01), V(-0.05, 0.52, 0.1), "WingR0")
    m.bone("Tail0", tail_pts[0], tail_pts[1], "Body")
    m.bone("Tail1", tail_pts[1], tail_pts[2], "Tail0")
    m.bone("Tail2", tail_pts[2], tail_pts[3], "Tail1")

    def glide(ph, amp=0.32, bob=0.02):
        s0, s1 = math.sin(TAU * ph), math.sin(TAU * ph - 1.1)
        pose = {
            "Body": ((0, 0.04 * math.sin(TAU * ph + 0.5), 0), (0, 0, -bob * s0)),
            "WingL0": (-amp * s0 * 0.6, 0, 0), "WingL1": (-amp * s1, 0, 0),
            "WingR0": (amp * s0 * 0.6, 0, 0), "WingR1": (amp * s1, 0, 0),
        }
        pose.update(swim_wave(["Tail0", "Tail1", "Tail2"], ph, amp=0.12, lag=0.9, axis=2))
        return pose
    m.anim("Swim", glide, 54)
    m.anim("Idle", lambda ph: glide(ph, 0.12, 0.012), 84)
    return m


# =============================================================================
# Tinker crab: rust-orange, a ridged dome shell, eyes on short stalks,
# picking claws with tiny teeth.
# =============================================================================
def crab():
    m = Model("crab", 1.0)
    SHELL, RIDGE, UNDER, LEG, TIP = hexc("#d9743e"), hexc("#9a4220"), hexc("#ecc7a0"), hexc("#e08a52"), hexc("#5a2a14")

    def rmod(t, a):
        s = math.sin(a)
        k = round_end(t, 0.1, 0.12)
        if s < 0:
            k *= lerp(1.0, 0.42, sstep(0.0, -0.6, s))   # flat underside
        k *= 1 + 0.06 * bump(s, 0.05, 0.25)              # a lip round the edge
        return k

    def disp(t, a, p):
        s, c = math.sin(a), math.cos(a)
        d = 0.0
        if s > 0:
            # Lengthwise lobes and grooves over the dome.
            lobes = math.cos(math.atan2(s, c) * 7.0)
            d += 0.006 * lobes * sstep(0.1, 0.5, s) * sstep(0.08, 0.3, t) * sstep(0.95, 0.75, t)
            d += 0.004 * fbm(p, 18, 2)
            # Granules.
            g = cell(p, 34)
            d += 0.0035 * sstep(0.32, 0.0, g) * sstep(0.2, 0.7, s)
        # Back plates: stepped bands across the rear third.
        d -= 0.006 * sum(bump(t, tb, 0.012) for tb in (0.18, 0.28, 0.38)) * sstep(-0.1, 0.4, s)
        return d
    lo = Loft(lambda t: V(lerp(-0.30, 0.32, t), 0, 0.02 * math.sin(t * math.pi)),
              profile([(0, 0.16), (0.3, 0.29), (0.6, 0.30), (0.85, 0.24), (1.0, 0.12)]),
              profile([(0, 0.08), (0.35, 0.17), (0.65, 0.175), (0.9, 0.12), (1.0, 0.06)]),
              power=2.4, rmod=rmod, disp=disp, nt=80, na=56)

    def scol(t, a, p):
        s = math.sin(a)
        c = mix(SHELL, UNDER, sstep(0.0, -0.45, s))
        lobes = math.cos(math.atan2(s, math.cos(a)) * 7.0)
        c = mix(c, RIDGE, clamp(-lobes) * sstep(0.15, 0.6, s) * 0.45)
        c = mix(c, scale_c(RIDGE, 0.9), sum(bump(t, tb, 0.014) for tb in (0.18, 0.28, 0.38)) * 0.5 * sstep(-0.1, 0.4, s))
        c = mix(c, hexc("#f4b483"), sstep(0.32, 0.0, cell(p, 34)) * 0.35 * sstep(0.2, 0.7, s))
        c = mix(c, scale_c(c, 0.82), (fbm(p, 10, 3) * 0.5 + 0.5) * 0.4)
        return c
    shell = m.part("shell", "Body")
    lo.build(shell, scol)

    # Front horns over the eyes.
    horns = m.part("shell", "Body")
    for sy in (-1, 1):
        p, n = lo.at(0.93, math.pi / 2 + sy * -0.55)
        tube(horns, [p - n * 0.01, p + V(0.06, sy * 0.02, 0.01), p + V(0.11, sy * 0.035, 0.03)],
             lambda t: lerp(0.026, 0.003, t), segs=10, colfn=lambda t, a, p: mix(SHELL, RIDGE, t * 0.6))

    # Eyes on short stalks under the shell lip.
    eyes = m.part("eye", None)
    stalks = m.part("chitin", None)
    eye_tips = {}
    for sy, bn in ((-1, "EyeL"), (1, "EyeR")):
        root = V(0.27, sy * 0.06, 0.02)
        tip = root + V(0.06, sy * 0.025, 0.05)
        tube(stalks, [root, root + V(0.03, sy * 0.01, 0.03), tip], 0.013, segs=8, color=UNDER)
        eye(eyes, tip + V(0.005, 0, 0.012), V(0.6, sy * 0.6, 0.4), 0.022, iris=hexc("#140c0a"), pupil=hexc("#050303"),
            iris_frac=1.0, pupil_frac=0.9)
        eye_tips[bn] = (root, tip)

    # Legs: four a side, jointed (coxa, merus, dactyl).
    legs = m.part("chitin", None)
    leg_bones = []
    for side, sy in (("L", -1), ("R", 1)):
        for i, x in enumerate((0.13, 0.02, -0.09, -0.19)):
            root = V(x, sy * 0.22, -0.05)
            knee = root + V(0.02 - i * 0.025, sy * 0.17, 0.09 - i * 0.008)
            tip = knee + V(0.03 - i * 0.03, sy * 0.13, -0.26)
            col_fn = lambda t, a, p: mix(LEG, TIP, sstep(0.75, 1.0, t))
            lo_a = tube(legs, [root, root.lerp(knee, 0.5) + V(0, 0, 0.02), knee], lambda t: 0.024 * (1 - 0.25 * t) * (1 + 0.15 * bump(t, 0.95, 0.08)),
                        segs=10, color=LEG)
            tube(legs, [knee, knee.lerp(tip, 0.5) + V(0, sy * 0.015, 0.0), tip], lambda t: lerp(0.019, 0.004, t ** 1.4),
                 segs=10, colfn=col_fn)
            sphere(legs, knee, 0.022, color=scale_c(LEG, 0.9))
            a, b = f"Leg{side}{i}a", f"Leg{side}{i}b"
            m.bone(a, root, knee, "Body")
            m.bone(b, knee, tip, a)
            leg_bones.append((a, b, side, i))

    # Claws: arm, palm with teeth, and a moving finger.
    claws = m.part("chitin", None)
    teeth = m.part("teeth", None)
    claw_bones = {}
    for side, sy in (("L", -1), ("R", 1)):
        sh = V(0.24, sy * 0.16, -0.04)
        el = sh + V(0.10, sy * 0.10, 0.02)
        wr = el + V(0.12, sy * -0.04, 0.0)
        tube(claws, [sh, sh.lerp(el, 0.5) + V(0, 0, 0.02), el], lambda t: 0.026 * (1 - 0.2 * t), segs=10, color=LEG)
        tube(claws, [el, wr], lambda t: 0.028 + 0.01 * t, segs=10, color=LEG)
        sphere(claws, el, 0.028, color=scale_c(LEG, 0.9))
        palm_c = wr + V(0.05, 0, 0.0)
        sphere(claws, palm_c, 0.05, color=SHELL, scale=(1.35, 0.75, 1.0), segs=18, rings=12)
        # Fixed finger (lower) and moving finger (upper).
        fixed = [palm_c + V(0.05, 0, -0.025), palm_c + V(0.10, 0, -0.03), palm_c + V(0.135, 0, -0.012)]
        tube(claws, fixed, lambda t: lerp(0.022, 0.004, t), segs=10, colfn=lambda t, a, p: mix(SHELL, TIP, sstep(0.6, 1.0, t)), flat=0.8)
        moving = [palm_c + V(0.03, 0, 0.03), palm_c + V(0.09, 0, 0.04), palm_c + V(0.135, 0, 0.012)]
        mv = m.part("chitin", f"Finger{side}")
        tube(mv, moving, lambda t: lerp(0.02, 0.004, t), segs=10, colfn=lambda t, a, p: mix(SHELL, TIP, sstep(0.6, 1.0, t)), flat=0.8)
        for k in range(3):
            q = spline(fixed)(0.3 + 0.2 * k) + V(0, 0, 0.016)
            lathe(teeth, frame(q, V(0, 0, 1)), [(0, 0), (0.006, 0), (0, 0.01)], 6, color=hexc("#f2e6d4"))
        m.bone(f"Arm{side}", sh, el, "Body")
        m.bone(f"Claw{side}", el, palm_c, f"Arm{side}")
        m.bone(f"Finger{side}", palm_c + V(0.03, 0, 0.03), moving[-1], f"Claw{side}")
        claw_bones[side] = (sh, el, palm_c)

    m.bone("Body", V(-0.25, 0, 0.02), V(0.25, 0, 0.02))
    for bn, (root, tip) in eye_tips.items():
        m.bone(bn, root, tip, "Body")
    # Bindings that need the bones: legs, claws, eyes by distance within their own bones.
    legs.bind = [b for a, b_, _, _ in leg_bones for b in (a, b_)]
    claws.bind = ["ArmL", "ClawL", "ArmR", "ClawR"]
    teeth.bind = ["ClawL", "ClawR"]
    stalks.bind = eyes.bind = ["EyeL", "EyeR"]

    def walk(ph, stride=0.32, lift=0.35, bob=0.012):
        pose = {"Body": ((0, 0, 0.03 * math.sin(TAU * ph * 2)), (0.0, 0, bob * math.sin(TAU * ph * 2)))}
        for a, b, side, i in leg_bones:
            sy = -1 if side == "L" else 1
            off = 0.5 if (i + (side == "R")) % 2 else 0.0
            p = TAU * (ph + off)
            up = max(0.0, math.sin(p))
            pose[a] = (sy * -lift * up, 0, stride * math.cos(p) * sy * -1)
            pose[b] = (sy * lift * 0.6 * up, 0, 0)
        for side, sy in (("L", -1), ("R", 1)):
            pose[f"Arm{side}"] = (0, -0.1 * math.sin(TAU * ph * 2 + (side == "R")), 0)
            pose[f"Finger{side}"] = (0, -0.25 * max(0, math.sin(TAU * ph * 2 + (side == "R") * 2)), 0)
        pose["EyeL"] = (0, 0, 0.15 * math.sin(TAU * ph))
        pose["EyeR"] = (0, 0, -0.15 * math.sin(TAU * ph + 0.7))
        return pose
    m.anim("Walk", walk, 32)
    m.anim("Idle", lambda ph: walk(ph, 0.04, 0.05, 0.004), 72)
    return m


# =============================================================================
# Lantern shrimp: amber, a smooth carapace with one big eye, a segmented
# tail, long antennae and side lights.
# =============================================================================
def shrimp(name="shrimp", pal=("#f0a060", "#c0622e", "#f8dcc0", "#ffcc66", "#f6c8a0"), glow_kind="glow_amber", body_kind="chitin",
           lights=6):
    m = Model(name, 1.0)
    BODY, DARK, BELLY, LIGHT, CLEAR = (hexc(c) for c in pal)

    # Carapace: head and thorax, one smooth shell.
    def crmod(t, a):
        return round_end(t, 0.12, 0.2) * (1 + 0.05 * max(0.0, -math.sin(a)))
    car = Loft(lambda t: V(lerp(0.02, 0.40, t), 0, 0.03 * math.sin(t * math.pi) + 0.02 * t),
               profile([(0, 0.095), (0.4, 0.10), (0.75, 0.085), (1.0, 0.03)]),
               profile([(0, 0.11), (0.35, 0.125), (0.7, 0.11), (1.0, 0.035)]),
               power=2.1, rmod=crmod,
               disp=lambda t, a, p: 0.004 * bump(math.cos(a), 0, 0.2) * bump(t, 0.55, 0.3) * (math.sin(a) > 0),
               nt=60, na=40)

    def ccol(t, a, p):
        s = math.sin(a)
        c = mix(BODY, BELLY, sstep(-0.1, -0.7, s))
        c = mix(c, hexc("#ffc490"), bump(s, 0.5, 0.5) * 0.25)
        return mix(c, scale_c(c, 0.9), (fbm(p, 12, 2) * 0.5 + 0.5) * 0.3)
    cp = m.part(body_kind, ["Head", "Ab0"])
    car.build(cp, ccol)

    # Abdomen: six overlapping segments curling down to the tail fan.
    ab_pts = [V(0.06, 0, 0.03), V(-0.10, 0, 0.05), V(-0.25, 0, 0.02), V(-0.36, 0, -0.06), V(-0.42, 0, -0.17)]
    NSEG = 6

    def armod(t, a):
        return round_end(t, 0.0001, 0.0001) * (1 + 0.04 * max(0.0, -math.sin(a)))

    def adisp(t, a, p):
        f = (t * NSEG) % 1.0
        # Each segment's front edge tucks under the one before it.
        return 0.012 * (sstep(0.0, 0.25, f) - 0.6 * sstep(0.82, 1.0, f)) * sstep(-0.6, 0.2, math.sin(a))
    ab = Loft(ab_pts, profile([(0, 0.095), (0.5, 0.075), (1.0, 0.042)]), profile([(0, 0.105), (0.5, 0.082), (1.0, 0.045)]),
              power=2.0, rmod=armod, disp=adisp, nt=90, na=36, cap0=False, cap1=True)

    def acol(t, a, p):
        f = (t * NSEG) % 1.0
        c = mix(BODY, BELLY, sstep(-0.1, -0.7, math.sin(a)))
        c = mix(c, DARK, sstep(0.75, 1.0, f) * 0.6 * sstep(-0.5, 0.2, math.sin(a)))
        c = mix(c, hexc("#ffc490"), bump(f, 0.35, 0.25) * 0.3 * (math.sin(a) > 0))
        return c
    ap = m.part(body_kind, ["Ab0", "Ab1", "Ab2", "Ab3"])
    ab.build(ap, acol)

    # Rostrum: a slim serrated spike.
    ro = m.part("chitin", "Head")
    p0, _ = car.at(0.92, math.pi / 2)
    tube(ro, [p0 - V(0.03, 0, 0.0), p0 + V(0.08, 0, 0.0), p0 + V(0.17, 0, -0.01)], lambda t: lerp(0.018, 0.002, t), segs=8,
         color=DARK, flat=1.5)
    for k in range(4):
        q = p0 + V(0.01 + 0.035 * k, 0, 0.012 - 0.002 * k)
        lathe(ro, frame(q, V(-0.3, 0, 1)), [(0, 0), (0.005, 0), (0, 0.014)], 5, color=DARK)

    # Eyes on short stalks.
    eyes = m.part("eye", "Head")
    for sy in (-1, 1):
        c = V(0.35, sy * 0.06, 0.06)
        tube(ro, [c - V(0.04, sy * 0.03, 0.01), c], 0.018, segs=8, color=CLEAR)
        eye(eyes, c, V(0.6, sy * 0.8, 0.2), 0.042, iris=hexc("#4a2a14"), pupil=hexc("#080505"), iris_frac=0.95, pupil_frac=0.62)

    # Antennae: two long whips over the back, two short antennules forward.
    ant = m.part("chitin", None)
    ant_bones = []
    for side, sy in (("L", -1), ("R", 1)):
        base = V(0.37, sy * 0.035, 0.02)
        pts = [base, base + V(0.12, sy * 0.03, 0.05), base + V(0.08, sy * 0.07, 0.22), base + V(-0.2, sy * 0.10, 0.33),
               base + V(-0.55, sy * 0.12, 0.30), base + V(-0.85, sy * 0.13, 0.22)]
        tube(ant, pts, lambda t: lerp(0.009, 0.0022, t ** 0.6), segs=6, colfn=lambda t, a, p: mix(BODY, DARK, t * 0.5))
        short = [base + V(0, 0, -0.01), base + V(0.09, sy * 0.02, 0.0), base + V(0.18, sy * 0.035, 0.03)]
        tube(ro, short, lambda t: lerp(0.007, 0.002, t), segs=6, color=BODY)
        names = []
        for j in range(3):
            n = f"Ant{side}{j}"
            m.bone(n, pts[j * 2] if j else base, pts[min(5, j * 2 + 2)], names[-1] if names else "Head")
            names.append(n)
        ant_bones.append(names)
    ant.bind = [n for ns in ant_bones for n in ns]

    # Walking legs under the carapace and paddle-like swimmerets under the tail.
    legs = m.part("chitin", "Head")
    for i in range(5):
        x = 0.30 - i * 0.055
        for sy in (-1, 1):
            r = V(x, sy * 0.05, -0.07)
            k = r + V(0.03, sy * 0.05, -0.06)
            tip = k + V(0.03 - i * 0.012, sy * 0.01, -0.09)
            tube(legs, [r, k, tip], lambda t: lerp(0.008, 0.0025, t), segs=6, colfn=lambda t, a, p: mix(BODY, CLEAR, t))
    swim_parts = m.part("membrane", ["Ab0", "Ab1", "Ab2"])
    for i in range(5):
        t = 0.08 + i * 0.15
        for a in (-math.pi / 2 - 0.45, -math.pi / 2 + 0.45):
            p, n = ab.at(t, a, lift=-0.004)
            fin(swim_parts, p + V(0.012, 0, 0), p - V(0.012, 0, 0),
                lambda u, p=p: p + V(0.012 - 0.024 * u + 0.012, 0, -0.07),
                thick=0.004, normal=V(1, 0, 0), color=CLEAR, nu=6, nv=6)

    # Tail fan: a telson and four uropods.
    fan = m.part("membrane", "Fan")
    end, _ = ab.at(1.0, 0)
    end = ab.path(1.0)
    dir_ = (ab.path(1.0) - ab.path(0.95)).normalized()
    for k, ang in enumerate((-0.55, -0.25, 0.0, 0.25, 0.55)):
        L = 0.15 if k != 2 else 0.17
        d = (dir_ + V(-dir_.z, 0, dir_.x) * 0 + V(0, math.sin(ang) * 0.9, 0)).normalized()
        tip_c = end + d * L
        w = 0.035 if k != 2 else 0.022
        side_v = V(0, 1, 0).cross(d).normalized()
        fin(fan, end - side_v * 0.01 + V(0, math.sin(ang) * 0.01, 0), end + side_v * 0.01 + V(0, math.sin(ang) * 0.01, 0),
            lambda u, tip_c=tip_c, side_v=side_v, w=w: tip_c + side_v * (u - 0.5) * 2 * w * math.sin(math.pi * u) ** 0.3,
            thick=0.006, normal=side_v, ribs=3, color=mix(BODY, CLEAR, 0.4), nu=8, nv=8)

    # Side lights (pattern 0).
    glow = m.part(glow_kind, None)
    spots = ((car, 0.25), (car, 0.55), (ab, 0.12), (ab, 0.32), (ab, 0.52), (ab, 0.72), (car, 0.75), (ab, 0.88))
    for k, (lo_, t) in enumerate(spots[:lights]):
        for a in (math.pi + 0.35, -0.35):
            p, n = lo_.at(t, a)
            dot_light(glow, p, n, 0.011, LIGHT)
    glow.bind = ["Head", "Ab0", "Ab1", "Ab2", "Ab3"]

    m.bone("Head", V(0.05, 0, 0.04), V(0.38, 0, 0.06))
    names = []
    for j in range(4):
        a_, b_ = ab.path(j / 4), ab.path((j + 1) / 4)
        names.append(m.bone(f"Ab{j}", a_, b_, names[-1] if names else "Head"))
    m.bone("Fan", ab.path(1.0), ab.path(1.0) + dir_ * 0.16, "Ab3")

    def swim(ph, amp=0.12, bob=0.015):
        pose = {"Head": ((0, 0.03 * math.sin(TAU * ph), 0), (0, 0, bob * math.sin(TAU * ph)))}
        for j in range(4):
            pose[f"Ab{j}"] = (0, amp * math.sin(TAU * ph - j * 0.6), 0)
        pose["Fan"] = (0, amp * 1.3 * math.sin(TAU * ph - 2.6), 0)
        for side, sy in (("L", -1), ("R", 1)):
            for j in range(3):
                pose[f"Ant{side}{j}"] = (0, 0.08 * math.sin(TAU * ph - j * 0.9 + (side == "R")), sy * 0.06 * math.sin(TAU * ph - j))
        return pose
    m.anim("Swim", swim, 30)
    m.anim("Idle", lambda ph: swim(ph, 0.04, 0.02), 72)
    return m


# =============================================================================
# Cinder snail: an iron, ribbed spiral shell with ember-lit seams; a soft grey
# foot, eye stalks.
# =============================================================================
def snail(name="snail", pal=("#5f564d", "#2e2a26", "#8a7f76", "#ff8a3a"), rust_k=0.35, crust=False, pearl=False):
    m = Model(name, 1.0)
    IRON, DEEP, FOOT, EMBER = (hexc(c) for c in pal)
    C = V(-0.06, 0, 0.20)
    TURNS = 3.2
    GROW = 2.5
    b = math.log(GROW) / TAU
    phi_end = -math.pi / 2 + TAU * 3
    r_end = 0.215

    def spiral(t):
        phi = phi_end - TAU * TURNS * (1 - t)
        r = r_end * math.exp(b * (phi - phi_end))
        return C + V(math.cos(phi) * r, 0, math.sin(phi) * r)

    def tube_r(t):
        phi = phi_end - TAU * TURNS * (1 - t)
        return 0.66 * r_end * math.exp(b * (phi - phi_end))

    RIBS = 15  # per turn

    def rib(t):
        phi = TAU * TURNS * t
        return abs(math.sin(phi * RIBS / 2))

    def disp(t, a, p):
        r = tube_r(t)
        g = rib(t)
        groove = sstep(0.28, 0.0, g)
        d = -0.30 * r * groove + 0.05 * r * sstep(0.3, 0.9, g)
        d += 0.03 * r * fbm(p, 30, 2)
        # Spiral cords along the whorl.
        d += 0.025 * r * math.cos(a * 6) ** 8
        # Flare the lip at the mouth.
        d += 0.25 * r * sstep(0.975, 1.0, t)
        return d

    lo = Loft(spiral, lambda t: tube_r(t) * 0.92, tube_r, power=2.0, disp=disp, up=V(0, 0, 1),
              nt=260, na=36, t0=0.0, t1=1.0, cap0=True, cap1=True)

    def scol(t, a, p):
        g = rib(t)
        c = mix(IRON, hexc("#7a6f63"), sstep(0.5, 1.0, g) * 0.5)
        c = mix(c, DEEP, sstep(0.35, 0.0, g) * 0.7)
        c = mix(c, hexc("#a8501e"), clamp(fbm(p, 9, 3) * 1.4) * rust_k)
        c = mix(c, scale_c(c, 0.7), clamp(-fbm(p, 20, 2) * 2) * 0.4)
        return c
    shell = m.part("shell", "Shell")
    lo.build(shell, scol)
    # The ember core: a glowing tube just under the shell; it shows in the deep seams.
    core = m.part("glow_ember", "Shell")
    Loft(spiral, lambda t: tube_r(t) * 0.92 * 0.84, lambda t: tube_r(t) * 0.84, nt=200, na=24, t0=0.45, t1=0.985,
         cap0=True, cap1=True).build(core, lambda t, a, p: EMBER)

    if crust:
        # Salt and mineral crystals crusted along the whorl's shoulders.
        xt = m.part("glass", "Shell")
        xb = m.part("shell", "Shell")
        for i in range(70):
            t = 0.42 + 0.55 * ((i * 0.618034) % 1.0)
            a = math.pi / 2 + (((i * 0.7548) % 1.0) - 0.5) * 2.2
            p, n = lo.at(t, a, lift=-0.004)
            h = 0.012 + 0.018 * ((i * 0.381966) % 1.0)
            M = frame(p, (n + V(nz(p, 30), nz(p, 30, (5, 5, 5)), 0) * 0.5).normalized())
            k = (i % 3)
            lathe(xt if k else xb, M, [(0, -0.002), (h * 0.35, -0.002), (h * 0.32, h * 0.7), (0, h)], 6,
                  color=hexc("#f2ece0") if k else hexc("#d9c8b0"))
    if pearl:
        pp = m.part("glow_pearl", "Shell")
        mouth = lo.path(0.985)
        sphere(pp, mouth + V(0.02, -0.03, 0.0), 0.04, color=hexc("#fff4d8"))

    # Foot and head: a soft slug body under the shell, rising to the head.
    def frmod(t, a):
        s = math.sin(a)
        k = round_end(t, 0.1, 0.12)
        if s < 0:
            k *= lerp(1.0, 0.55, sstep(0.0, -0.7, s))
        return k

    def fdisp(t, a, p):
        return 0.005 * fbm(p, 40, 2) + 0.006 * bump(math.sin(a), -0.2, 0.25) * math.sin(t * 60)  # skirt ripples
    foot = Loft([V(-0.32, 0, -0.05), V(0.0, 0, -0.04), V(0.24, 0, -0.03), V(0.36, 0, 0.03), V(0.42, 0, 0.09)],
                profile([(0, 0.06), (0.25, 0.115), (0.7, 0.10), (0.9, 0.065), (1.0, 0.05)]),
                profile([(0, 0.035), (0.3, 0.06), (0.75, 0.065), (1.0, 0.055)]),
                power=2.3, rmod=frmod, disp=fdisp, nt=70, na=36)

    def fcol(t, a, p):
        c = mix(FOOT, hexc("#5c534c"), sstep(0.0, -0.6, math.sin(a)) * 0.5)
        c = mix(c, hexc("#b0a59a"), clamp(fbm(p, 25, 2) + 0.2) * 0.35)
        return c
    fp = m.part("wet", ["Foot0", "Foot1", "Foot2", "Head"])
    foot.build(fp, fcol)
    # Foot lights (ember freckles along the skirt).
    fl = m.part("glow_ember", ["Foot0", "Foot1", "Foot2"])
    for k in range(6):
        for a in (math.pi + 0.25, -0.25):
            p, n = foot.at(0.12 + k * 0.12, a)
            dot_light(fl, p, n, 0.008, EMBER)

    # Eye stalks and lower tentacles.
    st = m.part("wet", None)
    eyes = m.part("eye", None)
    head, _ = foot.at(0.96, math.pi / 2)
    stalk_names = []
    for side, sy in (("L", -1), ("R", 1)):
        base = head + V(-0.01, sy * 0.035, -0.01)
        tip = base + V(0.06, sy * 0.05, 0.16)
        pts = [base, base + V(0.02, sy * 0.015, 0.07), tip]
        tube(st, pts, lambda t: lerp(0.014, 0.007, t), segs=8, color=FOOT)
        eye(eyes, tip + V(0.004, 0, 0.004), V(0.6, sy * 0.4, 0.5), 0.014, iris=hexc("#140d0a"), pupil=hexc("#050303"),
            iris_frac=1.0, pupil_frac=0.9)
        low = [head + V(0.03, sy * 0.04, -0.04), head + V(0.08, sy * 0.06, -0.06)]
        tube(st, low, lambda t: lerp(0.009, 0.004, t), segs=6, color=FOOT)
        m.bone(f"Stalk{side}", base, tip, "Head")
        stalk_names.append(f"Stalk{side}")
    st.bind = stalk_names + ["Head"]
    eyes.bind = stalk_names

    m.bone("Shell", V(-0.06, 0, 0.0), V(-0.06, 0, 0.3), "Foot1")
    m.bone("Foot0", V(-0.32, 0, -0.04), V(-0.05, 0, -0.04))
    m.bone("Foot1", V(-0.05, 0, -0.04), V(0.20, 0, -0.03), "Foot0")
    m.bone("Foot2", V(0.20, 0, -0.03), V(0.34, 0, 0.02), "Foot1")
    m.bone("Head", V(0.34, 0, 0.02), V(0.44, 0, 0.1), "Foot2")
    m.parts.remove(shell)
    m.parts.remove(core)
    m.parts.insert(0, core)
    m.parts.insert(0, shell)

    def crawl(ph, amp=1.0):
        w = math.sin(TAU * ph)
        pose = {
            "Foot0": ((0, 0, 0), (0.0, 0, 0)),
            "Foot1": {"s": (1 + 0.04 * amp * w, 1.0, 1.0)},
            "Foot2": {"r": (0, -0.05 * amp * math.sin(TAU * ph - 1), 0), "s": (1 - 0.04 * amp * w, 1.0, 1.0)},
            "Head": (0, -0.12 * amp * math.sin(TAU * ph - 1.6), 0.06 * amp * math.sin(TAU * ph * 0.5)),
            "Shell": (0, 0.03 * amp * math.sin(TAU * ph + 0.5), 0.02 * amp * math.sin(TAU * ph)),
            "StalkL": (0.15 * math.sin(TAU * ph + 0.3), 0.12 * math.sin(TAU * ph), 0),
            "StalkR": (-0.15 * math.sin(TAU * ph + 1.3), 0.12 * math.sin(TAU * ph + 0.9), 0),
        }
        return pose
    m.anim("Crawl", crawl, 48)
    m.anim("Idle", lambda ph: crawl(ph, 0.3), 90)
    return m


# =============================================================================
# Kiln eel: sooty, a chunky friendly head with feathery gills and a big amber
# eye, an ember line down its back and a ribbon fin.
# =============================================================================
def eel(name="eel", pal=("#4f433c", "#2a221e", "#8a7466", "#ffa04a", "#7a5a4a"), gills=True, iris="#d98a2a", fin_h=1.0,
        length=1.0, head_k=1.0):
    m = Model(name, 1.0)
    SOOT, DARK, BELLY, EMBER, GILL = (hexc(c) for c in pal)
    X0, X1 = -0.52, 0.50

    def path(t):
        return V(lerp(X0, X1, t), 0, 0)
    ry = profile([(0, 0.012), (0.08, 0.04), (0.3, 0.058), (0.65, 0.065), (0.78, 0.07), (0.86, 0.088), (0.95, 0.075), (1.0, 0.04)])
    rx = profile([(0, 0.006), (0.1, 0.022), (0.3, 0.045), (0.65, 0.056), (0.78, 0.064), (0.86, 0.082), (0.95, 0.07), (1.0, 0.035)])

    def rmod(t, a):
        return round_end(t, 0.02, 0.06) * (1 + 0.05 * max(0.0, -math.sin(a)))

    def disp(t, a, p):
        s, c = math.sin(a), abs(math.cos(a))
        d = 0.0
        mo = bump(t, 0.965, 0.035) * bump(s, -0.25, 0.16) * sstep(0.3, 0.7, c)
        d -= 0.008 * mo
        d += 0.0025 * fbm(p, 40, 2)
        d -= 0.002 * scales(t, a, 60, 30) * sstep(0.1, 0.25, t) * (1 - sstep(0.8, 0.85, t))
        return d
    hk = lambda t: 1 + (head_k - 1) * sstep(0.74, 0.86, t)  # noqa: E731
    lo = Loft(path, lambda t: rx(t) * hk(t), lambda t: ry(t) * hk(t), power=2.1, rmod=rmod, disp=disp, nt=180, na=36)

    def col(t, a, p):
        s = math.sin(a)
        c = mix(SOOT, BELLY, sstep(0.0, -0.7, s))
        c = mix(c, DARK, sstep(0.5, 1.0, s) * 0.5)
        c = mix(c, scale_c(c, 0.8), (fbm(p, 16, 3) * 0.5 + 0.5) * 0.4)
        mo = bump(t, 0.965, 0.025) * bump(s, -0.25, 0.1) * sstep(0.3, 0.7, abs(math.cos(a)))
        c = mix(c, scale_c(DARK, 0.6), mo)
        return c
    body_bones = [f"Spine{i}" for i in range(8)] + ["Head"]
    bp = m.part("wet", body_bones)
    lo.build(bp, col)

    eyes = m.part("eye", "Head")
    for a in (math.pi - 0.55, 0.55):
        loft_eye(eyes, lo, 0.91, a, 0.034 * head_k, fwd=0.2, sink=0.4, iris=hexc(iris), pupil=hexc("#0a0705"),
                 iris_frac=0.92, pupil_frac=0.5)

    # Feathery gills: three stalks a side, each fringed with filaments.
    gpart = m.part("soft", None)
    gill_bones = []
    for side, a0 in ((("L", math.pi - 0.9), ("R", 0.9)) if gills else ()):
        sy = -1 if side == "L" else 1
        for k in range(3):
            root, n = lo.at(0.79, a0 + (k - 1) * 0.5)
            dir_ = (n * 0.7 + V(-0.6, 0, 0.25 * (1 - k))).normalized()
            pts = [root - n * 0.01, root + dir_ * 0.05, root + dir_ * 0.10 + V(-0.02, 0, 0.0)]
            stalk = tube(gpart, pts, lambda t: lerp(0.012, 0.005, t), segs=8, color=GILL)
            for j in range(9):
                t = 0.15 + j * 0.09
                q = spline(pts)(t)
                for sgn in (-1, 1):
                    side_v = dir_.cross(V(0, sy, 0) if abs(dir_.y) < 0.9 else V(0, 0, 1)).normalized() * sgn
                    tip = q + side_v * (0.024 * (1 - 0.5 * t)) + dir_ * 0.012
                    tube(gpart, [q, tip], lambda tt: lerp(0.003, 0.0012, tt), segs=4, nt=3, color=mix(GILL, hexc("#d8a07a"), 0.3 + 0.4 * t))
            gill_bones.append(f"Gill{side}")
        m.bone(f"Gill{side}", lo.at(0.79, a0)[0], lo.at(0.79, a0)[0] + V(-0.1, sy * 0.04, 0.02), "Head")
    gpart.bind = ["GillL", "GillR"] if gills else "Head"
    if not gills:
        m.parts.remove(gpart)

    # Ribbon fins: dorsal from mid-back to the tail tip, ventral from the vent.
    fins = m.part("membrane", body_bones)

    def ribbon(t0_, t1_, a, h):
        def root(u):
            return lo.at(lerp(t0_, t1_, u), a, lift=-0.003)[0]

        def F(u, v):
            u = clamp(u)
            r = root(u)
            hh = h * sstep(0.0, 0.12, u) * (1 - 0.6 * u) + 0.012 * (1 - u)
            return r + V(-0.01 * v, 0, math.copysign(hh * v, math.sin(a)))
        sheet(fins, F, 80, 5, lambda u, v: 0.006 * (1 - 0.6 * v), lambda u, v, p, s: mix(DARK, hexc("#6a4a3a"), v * 0.6),
              disp=lambda u, v: 0.0015 * (1 - abs(math.sin(u * math.pi * 40))) ** 4)
    ribbon(0.0, 0.62 + 0.1 * (fin_h - 1), math.pi / 2, 0.045 * fin_h)
    ribbon(0.0, 0.45, -math.pi / 2, 0.035 * fin_h)

    # Ember line (pattern 0): a row of lights along each side of the back.
    glow = m.part("glow_ember", body_bones)
    for k in range(13):
        t = 0.15 + k * 0.05
        for a in (math.pi / 2 + 0.55, math.pi / 2 - 0.55):
            p, n = lo.at(t, a)
            dot_light(glow, p, n, 0.0085 - 0.0002 * abs(k - 6), EMBER)

    xs = [lerp(X0, 0.32, i / 8) for i in range(9)]
    # Chain from the head backwards so the wave travels to the tail.
    m.bone("Head", V(0.32, 0, 0), V(X1, 0, 0))
    prev = "Head"
    for i in range(8):
        a_, b_ = xs[8 - i], xs[7 - i]
        prev = m.bone(f"Spine{i}", V(a_, 0, 0), V(b_, 0, 0), prev)

    def swim(ph, amp=0.2, k_side=0.35):
        pose = {}
        for i in range(8):
            k = (i + 1) / 8
            w = math.sin(TAU * ph - i * 0.75)
            pose[f"Spine{i}"] = (0, amp * (0.3 + 0.7 * k) * w, -k_side * amp * (0.3 + 0.7 * k) * w)
        pose["Head"] = (0, -amp * 0.25 * math.sin(TAU * ph + 0.6), 0)
        if gills:
            pose["GillL"] = (0, 0, 0.25 * math.sin(TAU * ph * 2))
            pose["GillR"] = (0, 0, -0.25 * math.sin(TAU * ph * 2 + 0.4))
        return pose
    m.anim("Swim", swim, 40)
    m.anim("Idle", lambda ph: swim(ph, 0.07, 0.2), 80)
    return m


# =============================================================================
# Chime seahorse: ivory, ringed body, trumpet snout, a pearl crown light.
# =============================================================================
def horse():
    m = Model("horse", 1.0)
    IVORY, SHADE, FIN, PEARL, RIDGE = hexc("#ebe0c8"), hexc("#b8a88a"), hexc("#c9b894"), hexc("#fff0c0"), hexc("#f8f0dc")
    spine_pts = [V(-0.03, 0, 0.33), V(0.02, 0, 0.22), V(0.07, 0, 0.08), V(0.06, 0, -0.06), V(0.0, 0, -0.18),
                 V(-0.05, 0, -0.29), V(-0.04, 0, -0.39), V(0.02, 0, -0.44), V(0.07, 0, -0.41), V(0.06, 0, -0.35), V(0.025, 0, -0.355)]
    ry = profile([(0, 0.07), (0.12, 0.09), (0.28, 0.125), (0.42, 0.11), (0.55, 0.07), (0.7, 0.045), (0.85, 0.028), (1.0, 0.012)])
    rx = profile([(0, 0.06), (0.12, 0.075), (0.28, 0.095), (0.42, 0.085), (0.55, 0.055), (0.7, 0.036), (0.85, 0.022), (1.0, 0.01)])
    RINGS = 26

    def rmod(t, a):
        return round_end(t, 0.001, 0.03)

    def disp(t, a, p):
        f = (t * RINGS) % 1.0
        d = 0.006 * bump(f, 0.5, 0.18) * (1 - t * 0.6)
        # Knobs along the back (a = -pi/2 with up = +X... the back faces -X).
        d += 0.012 * bump(math.sin(a), -1.0, 0.12) * bump(f, 0.5, 0.25) * (1 - t * 0.7)
        d += 0.002 * fbm(p, 40, 2)
        return d
    lo = Loft(spine_pts, rx, ry, power=2.0, rmod=rmod, disp=disp, up=V(1, 0, 0), nt=160, na=36, cap0=True)

    def col(t, a, p):
        f = (t * RINGS) % 1.0
        s = math.sin(a)  # +1 front (belly), -1 back
        c = mix(IVORY, SHADE, sstep(0.2, -0.9, s) * 0.35)
        c = mix(c, RIDGE, bump(f, 0.5, 0.2) * 0.5)
        c = mix(c, scale_c(SHADE, 0.85), bump(f, 0.0, 0.1) * 0.35 + bump(f, 1.0, 0.1) * 0.35)
        c = mix(c, hexc("#f6e6c0"), sstep(0.4, 1.0, s) * bump(t, 0.3, 0.2) * 0.5)
        return c
    trunk_bones = ["Neck", "Trunk0", "Trunk1", "Tail0", "Tail1", "Tail2", "Tail3"]
    bp = m.part("skin", trunk_bones)
    lo.build(bp, col)

    # Head: a rounded skull running into a long snout with a trumpet mouth.
    def hry(t):
        return profile([(0, 0.06), (0.15, 0.08), (0.35, 0.065), (0.5, 0.028), (0.88, 0.024), (0.96, 0.032), (1.0, 0.03)])(t)

    def hrx(t):
        return profile([(0, 0.055), (0.15, 0.068), (0.35, 0.055), (0.5, 0.024), (0.88, 0.021), (0.96, 0.03), (1.0, 0.028)])(t)
    head = Loft([V(-0.07, 0, 0.36), V(0.02, 0, 0.40), V(0.12, 0, 0.38), V(0.22, 0, 0.35), V(0.30, 0, 0.335)], hrx, hry,
                rmod=lambda t, a: round_end(t, 0.1, 0.0001), disp=lambda t, a, p: 0.002 * fbm(p, 40, 2),
                nt=70, na=32, cap1=True)

    def hcol(t, a, p):
        c = mix(IVORY, SHADE, sstep(0.0, -0.8, math.sin(a)) * 0.3)
        if t > 0.985:
            c = hexc("#3a2a20")
        return c
    hp = m.part("skin", "Head")
    head.build(hp, hcol)

    eyes = m.part("eye", "Head")
    for a in (math.pi - 0.35, 0.35):
        loft_eye(eyes, head, 0.22, a, 0.034, fwd=0.15, sink=0.4, iris=hexc("#3a2a1c"), pupil=hexc("#060404"),
                 iris_frac=0.93, pupil_frac=0.62)

    # Coronet: a ring of knobs and the crown light on top.
    crown = m.part("skin", "Head")
    top, n = head.at(0.12, math.pi / 2)
    for k in range(5):
        ang = TAU * k / 5
        q = top + V(0.022 * math.cos(ang), 0.022 * math.sin(ang), 0.0)
        tube(crown, [q - n * 0.01, q + n * 0.03 + V(0.006 * math.cos(ang), 0.006 * math.sin(ang), 0)],
             lambda t: lerp(0.011, 0.004, t), segs=6, color=RIDGE)
    light = m.part("glow_pearl", "Head")
    sphere(light, top + n * 0.02, 0.017, color=PEARL)

    # Dorsal fin on the back, pectorals behind the head.
    fins = m.part("membrane", None)
    r0, _ = lo.at(0.30, -math.pi / 2, lift=-0.004)
    r1, _ = lo.at(0.46, -math.pi / 2, lift=-0.004)
    fin(fins, r0, r1, lambda u: r0.lerp(r1, u) + V(-0.08 * math.sin(math.pi * (0.15 + 0.85 * u)) ** 0.5, 0, 0.01),
        thick=0.006, normal=V(0, 1, 0), ribs=10, rib_h=0.6, color=FIN, nu=20, nv=8, ruffle=0.003)
    for sy in (-1, 1):
        p, nn = head.at(0.02, math.pi + 0.4 if sy < 0 else -0.4)
        p = p + V(0.0, 0, -0.04)
        fin(fins, p, p + V(0, 0, -0.04), lambda u, p=p: p + V(-0.035, sy * 0.025, -0.02 - 0.03 * u),
            thick=0.004, normal=V(0, sy, 0), ribs=5, color=FIN, nu=8, nv=6)
    fins.bind = lambda p: ({"Dorsal": 1.0} if p.z < 0.25 else {"Head": 1.0})

    def at_t(t):
        return lo.path(t)
    m.bone("Neck", at_t(0.0), at_t(0.12))
    m.bone("Head", V(-0.06, 0, 0.36), V(0.30, 0, 0.335), "Neck")
    m.bone("Trunk0", at_t(0.12), at_t(0.28), "Neck")
    m.bone("Trunk1", at_t(0.28), at_t(0.45), "Trunk0")
    m.bone("Tail0", at_t(0.45), at_t(0.6), "Trunk1")
    m.bone("Tail1", at_t(0.6), at_t(0.75), "Tail0")
    m.bone("Tail2", at_t(0.75), at_t(0.88), "Tail1")
    m.bone("Tail3", at_t(0.88), at_t(1.0), "Tail2")
    m.bone("Dorsal", r0, r1, "Trunk1")

    def swim(ph, amp=1.0):
        w = math.sin(TAU * ph)
        pose = {
            "Neck": ((0, 0.04 * amp * math.sin(TAU * ph + 0.4), 0), (0, 0, 0.02 * amp * w)),
            "Head": (0, -0.08 * amp * math.sin(TAU * ph + 1.0), 0),
            "Dorsal": (0, 0, 0.35 * math.sin(TAU * ph * 6)),
        }
        for i, n in enumerate(("Tail0", "Tail1", "Tail2", "Tail3")):
            pose[n] = (0, 0.12 * amp * math.sin(TAU * ph - 0.7 * i), 0)
        return pose
    m.anim("Swim", swim, 48)
    m.anim("Idle", lambda ph: swim(ph, 0.4), 90)
    return m


REGISTRY = {"glowfin": glowfin, "puffcap": puffcap, "ray": ray, "crab": crab, "shrimp": shrimp, "snail": snail,
            "eel": eel, "horse": horse}
