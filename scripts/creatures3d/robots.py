"""
The hull keeper's machines (phase 19, src/game/foes.ts): the rust tick, its
long-legged climbing cousin the spider tick, the weld drone and the hull
keeper. Wreck colours: rust, charcoal iron, chrome, brass, algae; eyes and
telegraphs in red and hot gold (never the Choir's colours).

Each carries its moves as actions: Walk/Hover, Idle and the attack tells and
strikes (Tell + Lunge, Aim, Slam + Charge).
"""

import math

from kit import (TAU, V, Loft, Matrix, Model, bump, clamp, cyl, fbm, frame, hexc, lathe, lerp, mix, moss, nz, profile,
                 rbox, rivet_row, round_end, rust, scale_c, sphere, spline, sstep, torus, tube)

STEEL = hexc("#8a8c8e")
DARK = hexc("#2a2a2c")
BRASS = hexc("#b8913a")
COPPER = hexc("#a8653a")
RED = hexc("#ff3a24")
HOT = hexc("#ffcf5a")


def brass_col(p, base=BRASS):
    k = clamp(fbm(p, 14, 3) + 0.3)
    c = mix(scale_c(base, 0.75), base, k)
    return mix(c, hexc("#5f7a52"), clamp(fbm(p, 9, 2, (4, 4, 4)) * 2 - 0.3) * 0.5)  # verdigris


def iron_col(p, amount=0.55):
    return rust(p, amount=amount)


def strut(part, a, b, w, t, colfn, x_hint=V(0, 0, 1), bevel=0.004):
    """A flat bar from a to b (w wide, t thick)."""
    d = b - a
    M = frame((a + b) / 2, d, x_hint)
    rbox(part, M, w, t, d.length, bevel=bevel, segs=1, colfn=colfn)


def bolt_joint(part, c, axis, r, h, colfn):
    """An axle boss with a hex nut on each face."""
    ax = axis.normalized()
    cyl(part, frame(c - ax * h / 2, ax), r, h, segs=16, color=colfn(c), bevel=r * 0.15)
    for s in (-1, 1):
        lathe(part, frame(c + ax * s * h / 2, ax * s), [(0, 0), (r * 0.62, 0), (r * 0.62, r * 0.35), (0, r * 0.35)], 6,
              color=scale_c(STEEL, 0.8))


def piston(part, a, b, r, colfn):
    """A hydraulic piston: a fat cylinder from a, a chrome rod to b."""
    d = b - a
    L = d.length
    cyl(part, frame(a, d), r, L * 0.55, segs=12, color=colfn(a), bevel=r * 0.2)
    cyl(part, frame(a + d * 0.5, d), r * 0.45, L * 0.5, segs=10, color=hexc("#c8ccd0"))


def seam_shell(lo, t_seams, a_seams, depth):
    """Relief for a plated hull: grooves along the given t and a lines."""
    def d(t, a, p):
        g = 0.0
        for ts in t_seams:
            g = max(g, bump(t, ts, 0.008))
        for as_ in a_seams:
            g = max(g, bump(math.cos(a - as_), 1.0, 0.0025))
        return -depth * g + depth * 0.25 * fbm(p, 20, 2)
    return d


def seam_rivets(part, lo, t_seams, a_seams, t_range, r, n_a=18, n_t=8, off=0.016):
    pts = []
    for ts in t_seams:
        for s in (-1, 1):
            for k in range(n_a):
                a = TAU * (k + 0.5) / n_a
                if math.sin(a) < -0.35:
                    continue
                p, n = lo.at(ts + s * off, a, lift=-0.0015)
                pts.append((p, n))
    for as_ in a_seams:
        for k in range(n_t):
            t = lerp(t_range[0], t_range[1], (k + 0.5) / n_t)
            for s in (-1, 1):
                p, n = lo.at(t, as_ + s * off * 3, lift=-0.0015)
                pts.append((p, n))
    rivet_row(part, pts, r, hexc("#5a4a40"))


# =============================================================================
# Rust tick (and the spider tick): a riveted iron pill-bug on stilt legs with a
# red eye and snipping mandibles.
# =============================================================================
def tick(name="robot_tick", n_legs=6, leg_k=1.0, eyes=((RED, 0.05),), body_k=1.0, abdomen=False):
    m = Model(name, 1.0)
    T_SEAMS = (0.30, 0.52, 0.74)
    A_SEAMS = (math.pi / 2,)
    lo = Loft(lambda t: V(lerp(-0.32, 0.32, t) * body_k, 0, 0.30 + 0.03 * math.sin(t * math.pi)),
              lambda t: 0.23 * body_k * round_end(t, 0.3, 0.26) ** 0.9,
              lambda t: 0.245 * body_k * round_end(t, 0.32, 0.26) ** 0.9,
              power=2.1, rmod=lambda t, a: lerp(1.0, 0.45, sstep(0.0, -0.8, math.sin(a))),
              disp=seam_shell(None, T_SEAMS, A_SEAMS, 0.008), nt=110, na=48)

    def shell_col(t, a, p):
        c = iron_col(p, 0.65)
        g = max(bump(t, ts, 0.01) for ts in T_SEAMS)
        c = mix(c, scale_c(c, 0.45), g)
        c = mix(c, hexc("#6a3018"), clamp(fbm(V(p.x * 0.4, p.y, p.z * 4), 8, 3) * 2 - 0.2) * 0.4 * sstep(-0.2, 0.5, math.sin(a)))  # drip streaks
        return c
    shell = m.part("iron", "Body")
    lo.build(shell, shell_col)
    riv = m.part("iron", "Body", hard=True)
    seam_rivets(riv, lo, T_SEAMS, A_SEAMS, (0.12, 0.9), 0.007 * body_k)
    if abdomen:
        ab = Loft(lambda t: V(lerp(-0.62, -0.30, t) * body_k, 0, 0.36 + 0.04 * t),
                  lambda t: 0.15 * body_k * round_end(t, 0.3, 0.2), lambda t: 0.13 * body_k * round_end(t, 0.3, 0.2),
                  power=2.2, disp=seam_shell(None, (0.35, 0.65), (), 0.006), nt=50, na=36)
        ab.build(m.part("iron", "Abdomen"), lambda t, a, p: iron_col(p, 0.6))

    # Chassis plate underneath.
    under = m.part("iron", "Body", hard=True)
    rbox(under, Matrix.Translation(V(-0.02, 0, 0.19) * body_k), 0.58 * body_k, 0.26 * body_k, 0.05, bevel=0.012,
         colfn=lambda p: scale_c(iron_col(p, 0.4), 0.6))

    # Head housing, eye(s) and mandibles.
    head = m.part("iron", "Head")
    hc = V(0.36, 0, 0.27) * body_k + V(0, 0, 0.27 * (1 - body_k))
    sphere(head, hc, 0.09 * body_k, color=DARK, scale=(1.0, 1.05, 0.9), colfn=lambda p, k: iron_col(p, 0.5))
    lens = m.part("glow_red", "Head")
    for k, (colr, r) in enumerate(eyes):
        ec = hc + V(0.085 * body_k, (k - (len(eyes) - 1) / 2) * 0.07 * body_k, 0.01 + 0.025 * (k % 2))
        torus(head, frame(ec, V(1, 0, 0)), r * 0.95 * body_k, 0.012 * body_k, segs=20, rsegs=8, color=STEEL)
        sphere(lens, ec, r * 0.8 * body_k, color=colr)
    for side, sy in (("L", -1), ("R", 1)):
        mp = m.part("steel", f"Mandible{side}", hard=True)
        base = hc + V(0.07, sy * 0.045, -0.06) * body_k
        pts = [base, base + V(0.08, sy * 0.01, -0.01) * body_k, base + V(0.13, sy * -0.025, 0.0) * body_k]
        tube(mp, pts, lambda t: lerp(0.016, 0.004, t) * body_k, segs=6, color=hexc("#9a9a98"), flat=0.45)
        for j in range(3):
            q = spline(pts)(0.35 + 0.2 * j)
            lathe(mp, frame(q, V(0, -sy, 0.2)), [(0, 0), (0.007 * body_k, 0), (0, 0.016 * body_k)], 4, color=hexc("#b8b8b4"))
        m.bone(f"Mandible{side}", base, pts[-1], "Head")

    # Junk: antenna wires and a big screw driven into the back.
    junk = m.part("steel", "Body")
    for k, (x, y) in enumerate(((0.15, 0.06), (-0.05, -0.08))):
        p, n = lo.at(0.5 + x, math.pi / 2 + y * 3)
        tube(junk, [p - n * 0.01, p + n * 0.06 + V(-0.02, 0, 0), p + n * 0.1 + V(-0.05, 0, 0.01)], 0.004, segs=5, color=hexc("#7a7a7a"))
    sp_, sn = lo.at(0.12, math.pi / 2 + 0.4)
    M = frame(sp_ - sn * 0.02, (sn + V(-0.5, 0, 0)).normalized())
    lathe(junk, M, [(0, 0), (0.012, 0), (0.012, 0.06), (0.025, 0.06), (0.025, 0.075), (0, 0.08)], 8, color=hexc("#6a5a4a"))

    # Legs: hip boss, strut up to a knee bolt, strut down to a spike foot.
    legs = m.part("iron", None, hard=True)
    leg_list = []
    xs = [lerp(0.22, -0.26, i / max(1, n_legs // 2 - 1)) for i in range(n_legs // 2)]
    for side, sy in (("L", -1), ("R", 1)):
        for i, x in enumerate(xs):
            hip = V(x * body_k, sy * 0.20 * body_k, 0.26 * body_k + 0.04 * (1 - body_k))
            out = V(0.25 * (x / 0.26) * 0.5, sy, 0).normalized()
            knee = hip + out * 0.14 * leg_k + V(0, 0, 0.09 * leg_k)
            foot = knee + out * 0.08 * leg_k + V(0.02 * (x / 0.26), 0, -0.38 * leg_k)
            colf = lambda p: iron_col(p, 0.5)  # noqa: E731
            bolt_joint(legs, hip, V(0, sy, 0), 0.03, 0.03, colf)
            strut(legs, hip, knee, 0.03, 0.018, colf, x_hint=V(1, 0, 0))
            bolt_joint(legs, knee, out, 0.024, 0.05, colf)
            strut(legs, knee, foot.lerp(knee, 0.15), 0.026, 0.016, colf, x_hint=V(1, 0, 0))
            spike_base = foot.lerp(knee, 0.15)
            lathe(legs, frame(spike_base, foot - spike_base), [(0, 0), (0.016, 0), (0.012, 0.02), (0, (foot - spike_base).length)], 8,
                  color=hexc("#4a4a48"))
            piston(legs, hip + V(0, 0, 0.03), knee.lerp(foot, 0.3), 0.009, colf)
            a, b = f"Leg{side}{i}a", f"Leg{side}{i}b"
            m.bone(a, hip, knee, "Body")
            m.bone(b, knee, foot, a)
            leg_list.append((a, b, side, i))
    legs.bind = lambda p: _nearest_leg(m, p, leg_list)

    m.bone("Body", V(-0.3, 0, 0.3) * body_k, V(0.25, 0, 0.3) * body_k)
    m.bone("Head", hc - V(0.05, 0, 0), hc + V(0.1, 0, 0), "Body")
    if abdomen:
        m.bone("Abdomen", V(-0.3, 0, 0.36) * body_k, V(-0.62, 0, 0.4) * body_k, "Body")

    def walk(ph, stride=0.4, lift=0.45, bob=0.012, speed=2):
        pose = {"Body": ((0, 0.02 * math.sin(TAU * ph * speed), 0.03 * math.sin(TAU * ph)), (0, 0, bob * math.sin(TAU * ph * speed * 2)))}
        for a, b, side, i in leg_list:
            sy = -1 if side == "L" else 1
            off = 0.5 if (i + (side == "R")) % 2 else 0.0
            p = TAU * (ph * speed + off)
            up = max(0.0, math.sin(p))
            pose[a] = (sy * -lift * up, 0, stride * math.cos(p) * -sy)
            pose[b] = (sy * lift * 0.7 * up, 0, 0)
        pose["MandibleL"] = (0, 0, 0.15 * math.sin(TAU * ph * speed * 2))
        pose["MandibleR"] = (0, 0, -0.15 * math.sin(TAU * ph * speed * 2))
        if abdomen:
            pose["Abdomen"] = (0, 0.06 * math.sin(TAU * ph * speed), 0.05 * math.sin(TAU * ph))
        return pose

    def tell(ph):
        # Crouch, rattle, eye flares (the art blazes the lens).
        pose = walk(0.0, 0, 0, 0)
        shake = math.sin(TAU * ph * 9) * 0.04
        pose["Body"] = ((0, -0.18, shake), (-0.03, 0, -0.06))
        for a, b, side, i in leg_list:
            sy = -1 if side == "L" else 1
            pose[a] = (sy * 0.35, 0, 0)
            pose[b] = (sy * -0.5, 0, 0)
        pose["MandibleL"] = (0, 0, 0.45 + shake * 4)
        pose["MandibleR"] = (0, 0, -0.45 - shake * 4)
        return pose

    def lunge(ph):
        jump = math.sin(math.pi * clamp(ph / 0.6))
        pose = walk(0.0, 0, 0, 0)
        pose["Body"] = ((0, 0.25 * jump - 0.1 * sstep(0.6, 1.0, ph), 0), (0.3 * sstep(0.0, 0.6, ph), 0, 0.18 * jump))
        for a, b, side, i in leg_list:
            sy = -1 if side == "L" else 1
            pose[a] = (sy * -0.3 * jump, 0, (0.4 if i == 0 else -0.3) * jump * -sy)
            pose[b] = (sy * 0.5 * jump, 0, 0)
        snap = sstep(0.3, 0.55, ph) * (1 - sstep(0.6, 0.8, ph))
        pose["MandibleL"] = (0, 0, 0.5 * (1 - snap) * jump - 0.15 * snap)
        pose["MandibleR"] = (0, 0, -0.5 * (1 - snap) * jump + 0.15 * snap)
        return pose
    m.anim("Walk", walk, 36)
    m.anim("Idle", lambda ph: walk(ph, 0.03, 0.05, 0.004, 1), 72)
    m.anim("Tell", tell, 24)
    m.anim("Lunge", lunge, 30)
    return m


def _nearest_leg(m, p, leg_list):
    best, bn = 9.0, None
    bones = {b[0]: b for b in m.bones}
    for a, b, _, _ in leg_list:
        for n in (a, b):
            _, h, t, _, _ = bones[n]
            d = t - h
            u = clamp((p - h).dot(d) / d.length_squared)
            dist = (p - (h + d * u)).length
            if dist < best:
                best, bn = dist, n
    return {bn: 1.0}


def spider_tick():
    return tick("robot_spider", n_legs=8, leg_k=1.45, eyes=((HOT, 0.04), (RED, 0.03)), body_k=0.82, abdomen=True)


# =============================================================================
# Weld drone: a riveted iron egg on twin ducted rotors, with a red eye, brass
# vents and an articulated welding torch underneath.
# =============================================================================
def drone():
    m = Model("robot_drone", 1.0)
    T_SEAMS = (0.32, 0.66)
    A_SEAMS = (math.pi / 2, -math.pi / 2)
    lo = Loft(lambda t: V(lerp(-0.36, 0.38, t), 0, 0.0),
              lambda t: 0.21 * round_end(t, 0.22, 0.30) ** 0.9 * (1 + 0.06 * math.sin(t * math.pi)),
              lambda t: 0.20 * round_end(t, 0.22, 0.30) ** 0.9,
              power=2.0, disp=seam_shell(None, T_SEAMS, A_SEAMS, 0.008), nt=110, na=56)

    def hull_col(t, a, p):
        c = iron_col(p, 0.6)
        g = max(bump(t, ts, 0.01) for ts in T_SEAMS)
        c = mix(c, scale_c(c, 0.45), g)
        _, n = None, V(0, 0, math.sin(a))
        return moss(c, p, n, 0.35)
    m.part("iron", "Body")
    lo.build(m.parts[-1], hull_col)
    riv = m.part("iron", "Body", hard=True)
    seam_rivets(riv, lo, T_SEAMS, A_SEAMS, (0.1, 0.92), 0.007, n_a=22, n_t=10)

    # Eye: a red lens in a brass bezel at the nose.
    bez = m.part("brass", "Body", hard=True)
    nose, nn = lo.at(0.97, 0.0)
    nose = lo.path(1.0)
    lathe(bez, frame(nose + V(-0.04, 0, 0), V(1, 0, 0)), [(0.0, 0.0), (0.07, 0.0), (0.075, 0.03), (0.06, 0.045), (0.045, 0.04), (0.0, 0.03)],
          24, colfn=lambda p, k: brass_col(p))
    lens = m.part("glow_red", "Body")
    sphere(lens, nose + V(0.0, 0, 0), 0.04, color=RED, scale=(0.7, 1, 1))

    # Brass vent grilles on the flanks and top.
    vents = m.part("brass", "Body", hard=True)
    for t, a in ((0.5, math.pi + 0.15), (0.5, -0.15), (0.2, math.pi / 2 + 0.25)):
        p, n = lo.at(t, a, lift=0.002)
        M = frame(p, n, V(0, 0, 1) if abs(n.z) < 0.7 else V(1, 0, 0))
        rbox(vents, M, 0.09, 0.07, 0.012, bevel=0.004, colfn=brass_col)
        for k in range(4):
            rbox(vents, M @ Matrix.Translation(V(-0.03 + k * 0.02, 0, 0.008)), 0.008, 0.055, 0.008, bevel=0.002,
                 colfn=lambda q: scale_c(brass_col(q), 0.7))

    # Rotors: a mast, a ducted ring, four blades and a hub on each.
    rotor_parts = {}
    for side, x in (("F", 0.12), ("B", -0.16)):
        top, tn = lo.at(0.5 + x / 0.74, math.pi / 2)
        mast = m.part("steel", "Body", hard=True)
        cyl(mast, frame(top - V(0, 0, 0.02), V(0, 0, 1)), 0.022, 0.08, segs=14, color=STEEL)
        lathe(mast, frame(top, V(0, 0, 1)), [(0, 0), (0.04, 0), (0.04, 0.02), (0.03, 0.03), (0, 0.03)], 16, colfn=lambda p, k: brass_col(p))
        hub_c = top + V(0, 0, 0.07)
        duct = m.part("iron", "Body", hard=True)
        torus(duct, frame(hub_c, V(0, 0, 1)), 0.135, 0.022, segs=40, rsegs=10, color=hexc("#3a3836"))
        for k in range(3):  # struts from the mast to the duct
            ang = TAU * k / 3 + 0.4
            d = V(math.cos(ang), math.sin(ang), 0)
            strut(duct, hub_c + d * 0.03 - V(0, 0, 0.01), hub_c + d * 0.13 - V(0, 0, 0.01), 0.01, 0.006,
                  lambda q: iron_col(q, 0.4), x_hint=V(0, 0, 1))
        bn = f"Rotor{side}"
        blades = m.part("steel", bn, hard=True)
        lathe(blades, frame(hub_c, V(0, 0, 1)), [(0, -0.01), (0.02, -0.01), (0.02, 0.015), (0.01, 0.03), (0, 0.035)], 12, color=STEEL)
        for k in range(4):
            ang = TAU * k / 4
            d = V(math.cos(ang), math.sin(ang), 0)
            M = frame(hub_c + d * 0.065, d, V(0, 0, 1)) @ Matrix.Rotation(0.35, 4, "Z")
            rbox(blades, M, 0.012, 0.03, 0.1, bevel=0.003, color=hexc("#a0a2a4"))
        m.bone(bn, hub_c, hub_c + V(0, 0, 0.08), "Body")
        rotor_parts[bn] = hub_c

    # Rear thruster nozzle.
    noz = m.part("brass", "Body", hard=True)
    tail = lo.path(0.0)
    lathe(noz, frame(tail + V(0.03, 0, 0), V(-1, 0, 0)),
          [(0, 0), (0.07, 0), (0.08, 0.02), (0.06, 0.05), (0.07, 0.08), (0.055, 0.085), (0.04, 0.06), (0, 0.06)], 24,
          colfn=lambda p, k: brass_col(p))
    cyl(noz, frame(V(-0.15, 0, -0.17), V(-0.3, 0, -1)), 0.028, 0.08, segs=12, color=COPPER)  # drain pipe

    # The welding arm: shoulder ball, upper arm, elbow, brass torch body, bent copper tip.
    sh = V(0.05, 0, -0.18)
    el = sh + V(0.05, 0, -0.13)
    wr = el + V(0.2, 0, -0.01)
    tip = wr + V(0.1, 0, -0.05)
    arm = m.part("steel", None, hard=True)
    sphere(arm, sh, 0.04, color=STEEL)
    strut(arm, sh, el, 0.04, 0.025, lambda q: mix(STEEL, hexc("#6a5a4a"), clamp(fbm(q, 10) + 0.3) * 0.5), x_hint=V(0, 1, 0))
    bolt_joint(arm, el, V(0, 1, 0), 0.025, 0.06, lambda q: STEEL)
    torch = m.part("brass", None, hard=True)
    cyl(torch, frame(el, wr - el), 0.024, (wr - el).length, segs=16, color=BRASS)
    for k in range(3):
        torus(torch, frame(el.lerp(wr, 0.25 + 0.25 * k), wr - el), 0.027, 0.006, segs=16, rsegs=6, color=scale_c(BRASS, 0.8))
    tube(torch, [wr, wr + V(0.05, 0, 0.0), tip], lambda t: lerp(0.014, 0.009, t), segs=10, color=hexc("#c0c0c0"))
    lathe(torch, frame(tip, tip - wr - V(0.05, 0, 0)), [(0, -0.005), (0.012, -0.005), (0.008, 0.03), (0.004, 0.035), (0, 0.035)], 10,
          color=COPPER)
    hose = m.part("rubber", None)
    tube(hose, [V(-0.02, 0, -0.17), V(0.0, 0.03, -0.26), el + V(0.06, 0.03, -0.02), wr + V(-0.02, 0.025, 0)], 0.008, segs=8, color=COPPER)
    flame = m.part("glow_gold", "Torch")
    sphere(flame, tip + (tip - wr).normalized() * 0.04, 0.01, color=HOT)
    m.bone("Body", V(-0.3, 0, 0), V(0.35, 0, 0))
    m.bone("Arm0", sh, el, "Body")
    m.bone("Arm1", el, wr, "Arm0")
    m.bone("Torch", wr, tip, "Arm1")
    arm.bind = lambda p: {"Arm0": 1.0} if (p - sh).length < (p - el).length * 0.9 else {"Arm1": 1.0}
    torch.bind = lambda p: {"Arm1": 1.0} if (p - wr).dot(wr - el) < 0 else {"Torch": 1.0}
    hose.bind = ["Body", "Arm0", "Arm1"]

    def hover(ph, bob=0.02, spin=3):
        pose = {"Body": ((0.05 * math.sin(TAU * ph), 0.04 * math.sin(TAU * ph + 1), 0), (0, 0, bob * math.sin(TAU * ph)))}
        for bn in rotor_parts:
            pose[bn] = (0, 0, TAU * spin * ph * (1 if bn.endswith("F") else -1))
        pose["Arm0"] = (0, 0.1 * math.sin(TAU * ph + 0.5), 0)
        pose["Arm1"] = (0, 0.12 * math.sin(TAU * ph + 1.2), 0)
        return pose

    def aim(ph):
        pose = hover(ph, 0.006, 4)
        raise_ = sstep(0.0, 0.3, ph)
        pose["Arm0"] = (0, -0.6 * raise_, 0)
        pose["Arm1"] = (0, 0.25 * raise_, 0)
        pose["Torch"] = (0, 0.3 * raise_, 0)
        return pose
    m.anim("Hover", hover, 30)
    m.anim("Aim", aim, 30)
    m.anim("Idle", lambda ph: hover(ph, 0.03, 2), 60)
    return m


# =============================================================================
# Hull keeper: a heavy loader behind a scoop claw, a hammer fist, a caged
# furnace core, a small helmeted head with a red visor and brass stacks.
# =============================================================================
def keeper():
    m = Model("robot_keeper", 1.0, ao_dist=0.07)
    colf = lambda p: iron_col(p, 0.6)  # noqa: E731

    # Torso: a riveted barrel.
    T_SEAMS = (0.3, 0.62)
    torso_c = V(0.0, 0, 0.62)
    lo = Loft(lambda t: V(0.0 + 0.02 * math.sin(t * math.pi), 0, lerp(0.42, 0.86, t)),
              lambda t: 0.25 * (0.86 + 0.14 * math.sin(math.pi * t ** 0.8)) * round_end(t, 0.08, 0.16) ** 0.6,
              lambda t: 0.23 * (0.86 + 0.14 * math.sin(math.pi * t ** 0.8)) * round_end(t, 0.08, 0.16) ** 0.6,
              power=2.4, disp=seam_shell(None, T_SEAMS, (0.0, math.pi), 0.008), up=V(1, 0, 0), nt=80, na=56)
    # up = +X: a = pi/2 faces forward.

    def tcol(t, a, p):
        c = colf(p)
        c = mix(c, scale_c(c, 0.45), max(bump(t, ts, 0.012) for ts in T_SEAMS))
        n = V(0, 0, 1) if t > 0.85 else V(0, 0, 0.3)
        return moss(c, p, n, 0.45)
    tp = m.part("iron", "Torso")
    lo.build(tp, tcol)
    riv = m.part("iron", "Torso", hard=True)
    seam_rivets(riv, lo, T_SEAMS, (0.0, math.pi), (0.1, 0.9), 0.008, n_a=24, n_t=8, off=0.02)

    # The furnace core behind a grille, front and centre.
    gp, gn = lo.at(0.42, math.pi / 2)
    core = m.part("glow_ember", "Torso")
    sphere(core, gp - gn * 0.045, 0.095, color=hexc("#ff8a2a"), scale=(0.8, 1.0, 0.85))
    grille = m.part("steel", "Torso", hard=True)
    frame_m = frame(gp + gn * 0.005, gn, V(0, 0, 1))
    for k in range(6):
        y = -0.075 + k * 0.03
        cyl(grille, frame_m @ Matrix.Translation(V(-0.075, y, 0.0)) @ Matrix.Rotation(math.pi / 2, 4, "Y"), 0.008, 0.15, segs=8,
            color=hexc("#5a5a5a"))
    rbox(grille, frame_m @ Matrix.Translation(V(0.085, 0, 0)), 0.02, 0.2, 0.025, bevel=0.005, colfn=colf)
    rbox(grille, frame_m @ Matrix.Translation(V(-0.085, 0, 0)), 0.02, 0.2, 0.025, bevel=0.005, colfn=colf)

    # Head: a small helmet sunk in the top of the torso, with a red visor slit.
    hc = V(0.07, 0, 0.88)
    helm = m.part("iron", "Head", hard=False)
    lathe(helm, frame(hc, V(0, 0, 1)), [(0, -0.05), (0.085, -0.05), (0.095, 0.0), (0.085, 0.06), (0.05, 0.1), (0, 0.11)], 24,
          colfn=lambda p, k: colf(p))
    rbox(helm, frame(hc + V(0.05, 0, 0.11), V(0, 0, 1), V(1, 0, 0)), 0.1, 0.02, 0.025, bevel=0.006, colfn=colf)  # crest
    visor = m.part("glow_red", "Head")
    for sy in (-1, 1):
        rbox(visor, frame(hc + V(0.085, sy * 0.025, 0.02), V(1, 0, 0), V(0, 0, 1)) @ Matrix.Rotation(sy * 0.35, 4, "Z"), 0.016, 0.05, 0.012,
             bevel=0.003, color=RED)
    collar = m.part("iron", "Torso", hard=True)
    torus(collar, frame(hc + V(0, 0, -0.05), V(0, 0, 1)), 0.1, 0.022, segs=32, rsegs=8, color=hexc("#3a3634"))

    # Pauldrons: big domed shoulder plates.
    for side, sy in (("L", -1), ("R", 1)):
        pc = V(-0.01, sy * 0.27, 0.80)
        pd = Loft(lambda t, pc=pc, sy=sy: pc + V(lerp(-0.14, 0.14, t), sy * 0.02 * math.sin(t * math.pi), 0),
                  lambda t: 0.12 * round_end(t, 0.12, 0.12) ** 0.7, lambda t: 0.1 * round_end(t, 0.12, 0.12) ** 0.7,
                  power=2.4, rmod=lambda t, a: lerp(1.0, 0.15, sstep(0.0, -0.5, math.sin(a))),
                  disp=seam_shell(None, (0.5,), (), 0.006), nt=40, na=36)
        pp = m.part("iron", f"Shoulder{side}")
        pd.build(pp, lambda t, a, p: moss(colf(p), p, V(0, 0, math.sin(a)), 0.5))
        rv = m.part("iron", f"Shoulder{side}", hard=True)
        rivet_row(rv, [pd.at(lerp(0.15, 0.85, k / 7), math.pi / 2 + sy * 0.5, lift=-0.002) for k in range(8)], 0.009, hexc("#5a4a40"))

    # Back: brass stacks, pipes and a valve wheel.
    back = m.part("brass", "Torso", hard=True)
    for k, (y, h) in enumerate(((-0.12, 0.26), (0.0, 0.32), (0.12, 0.22))):
        b0 = V(-0.2, y, 0.74)
        cyl(back, frame(b0, V(-0.15, 0, 1)), 0.04, h, segs=16, color=BRASS, bevel=0.006)
        lathe(back, frame(b0 + V(-0.15, 0, 1).normalized() * h, V(-0.15, 0, 1)), [(0, 0), (0.05, 0), (0.05, 0.03), (0.03, 0.035), (0, 0.035)], 16,
              colfn=lambda p, kk: brass_col(p))
    holes = m.part("iron", "Torso")
    for k in range(10):
        q = V(-0.2 - 0.03 * (k % 5) * 0.15 - 0.045, -0.12 + 0.12 * (k // 5) * 2 / 2, 0.80 + 0.035 * (k % 5))
        sphere(holes, q, 0.008, color=DARK)
    tube(back, [V(-0.22, 0.12, 0.92), V(-0.26, 0.06, 1.02), V(-0.2, 0.0, 1.06), V(-0.12, -0.04, 0.98)], 0.018, segs=10, color=BRASS)
    wheel = m.part("steel", "Torso", hard=True)
    wc = V(-0.25, -0.2, 0.86)
    torus(wheel, frame(wc, V(-0.6, -1, 0)), 0.045, 0.007, segs=24, rsegs=6, color=hexc("#6a6a68"))
    for k in range(4):
        ang = TAU * k / 4
        M = frame(wc, V(-0.6, -1, 0))
        strut(wheel, wc, M @ V(math.cos(ang) * 0.045, math.sin(ang) * 0.045, 0), 0.008, 0.005, lambda q: STEEL)

    # Hammer arm (near side): upper arm, armoured forearm, fist.
    def joint(part, c, axis, r):
        bolt_joint(part, c, axis, r, r * 1.1, colf)
    shL = V(0.0, -0.33, 0.76)
    elL = shL + V(0.02, -0.05, -0.22)
    wrL = elL + V(0.12, -0.02, -0.18)
    al = m.part("iron", None, hard=True)
    joint(al, shL, V(0, 1, 0), 0.07)
    cyl(al, frame(shL, elL - shL), 0.045, (elL - shL).length, segs=16, color=DARK)
    piston(al, shL + V(0.05, 0, 0), elL + V(0.05, 0, 0.04), 0.016, colf)
    joint(al, elL, V(0, 1, 0), 0.06)
    fore = Loft([elL, elL.lerp(wrL, 0.5), wrL], lambda t: 0.08 + 0.02 * t, lambda t: 0.075 + 0.02 * t, power=3.0,
                disp=seam_shell(None, (0.5,), (), 0.006), nt=30, na=32)
    fore.build(al, lambda t, a, p: moss(colf(p), p, V(0, 0, math.sin(a)), 0.4))
    rivet_row(al, [fore.at(0.5 + s * 0.06, TAU * k / 10, lift=-0.002) for k in range(10) for s in (-1, 1)], 0.008, hexc("#5a4a40"))
    fist = m.part("iron", "FistL", hard=True)
    fc = wrL + (wrL - elL).normalized() * 0.08
    rbox(fist, frame(fc, wrL - elL, V(1, 0, 0)), 0.16, 0.15, 0.13, bevel=0.025, segs=2, colfn=colf)
    for k in range(4):  # knuckles
        q = fc + (wrL - elL).normalized() * 0.07 + V(0.06, -0.06 + 0.04 * k, 0)
        sphere(fist, q, 0.028, color=hexc("#3a3634"), colfn=lambda p, kk: colf(p))
    spikes = m.part("steel", "FistL", hard=True)
    for k in range(3):
        q = fc + (wrL - elL).normalized() * 0.075 + V(0.03, -0.04 + 0.04 * k, -0.03)
        lathe(spikes, frame(q, (wrL - elL).normalized()), [(0, 0), (0.016, 0), (0, 0.04)], 6, color=STEEL)

    # Scoop claw arm (far side): reaches forward with two hooked jaws.
    shR = V(0.0, 0.33, 0.76)
    elR = shR + V(0.2, 0.05, -0.06)
    wrR = elR + V(0.22, -0.02, 0.0)
    ar = m.part("iron", None, hard=True)
    joint(ar, shR, V(0, 1, 0), 0.07)
    cyl(ar, frame(shR, elR - shR), 0.045, (elR - shR).length, segs=16, color=DARK)
    piston(ar, shR + V(0, 0, 0.06), elR + V(-0.02, 0, 0.06), 0.016, colf)
    joint(ar, elR, V(0, 1, 0), 0.055)
    cyl(ar, frame(elR, wrR - elR), 0.04, (wrR - elR).length, segs=16, color=DARK)
    for s in (-1, 1):
        piston(ar, elR + V(0.02, 0, 0.05 * s), wrR + V(-0.04, 0, 0.05 * s), 0.012, lambda q: brass_col(q))
    joint(ar, wrR, V(0, 1, 0), 0.05)
    for jaw, sz in (("Top", 1), ("Bot", -1)):
        jp = m.part("iron", f"Claw{jaw}", hard=True)
        base = wrR + V(0.03, 0, 0.02 * sz)
        pts = [base, base + V(0.08, 0, 0.09 * sz), base + V(0.2, 0, 0.08 * sz), base + V(0.24, 0, 0.02 * sz)]
        tube(jp, pts, lambda t: lerp(0.032, 0.012, t), segs=8, flat=0.55, colfn=lambda t, a, p: colf(p))
        for k in range(3):
            q = spline(pts)(0.45 + 0.18 * k)
            lathe(jp, frame(q, V(0.2, 0, -sz)), [(0, 0), (0.012, 0), (0, 0.03)], 5, color=STEEL)
        m.bone(f"Claw{jaw}", wrR, pts[-1], "ArmR1")

    # Legs: armoured thighs, big knee wheels, shins and spiked feet.
    leg_parts = []
    for side, sy in (("L", -1), ("R", 1)):
        hip = V(0.0, sy * 0.15, 0.42)
        knee = hip + V(0.08, sy * 0.02, -0.2)
        ank = knee + V(-0.06, 0, -0.17)
        lp = m.part("iron", None, hard=True)
        joint(lp, hip, V(0, 1, 0), 0.065)
        th = Loft([hip, knee], lambda t: 0.07 - 0.01 * t, lambda t: 0.075 - 0.01 * t, power=3.0, nt=16, na=28,
                  disp=lambda t, a, p: 0.003 * fbm(p, 20))
        th.build(lp, lambda t, a, p: colf(p))
        joint(lp, knee, V(0, 1, 0), 0.07)
        cyl(lp, frame(knee, ank - knee), 0.045, (ank - knee).length, segs=16, color=DARK)
        piston(lp, hip + V(-0.06, 0, 0), ank + V(-0.03, 0, 0.04), 0.014, colf)
        foot = m.part("iron", f"Foot{side}", hard=True)
        fc = ank + V(0.03, 0, -0.03)
        rbox(foot, Matrix.Translation(fc), 0.22, 0.13, 0.05, bevel=0.012, colfn=colf)
        joint(foot, ank, V(0, 1, 0), 0.04)
        for k in range(4):
            lathe(foot, frame(fc + V(-0.08 + k * 0.055, sy * 0.068, -0.012), V(0, sy, -0.3)), [(0, 0), (0.012, 0), (0, 0.028)], 6,
                  color=STEEL)
        lp.bind = lambda p, side=side, hip=hip, knee=knee: {f"Leg{side}0": 1.0} if (p - hip).length < (p - knee).length else {f"Leg{side}1": 1.0}
        m.bone(f"Leg{side}0", hip, knee, "Pelvis")
        m.bone(f"Leg{side}1", knee, ank, f"Leg{side}0")
        m.bone(f"Foot{side}", ank, ank + V(0.1, 0, 0), f"Leg{side}1")
        leg_parts.append(side)

    # Pelvis block and hanging chains.
    pel = m.part("iron", "Pelvis", hard=True)
    rbox(pel, Matrix.Translation(V(0.0, 0, 0.44)), 0.2, 0.3, 0.1, bevel=0.02, colfn=colf)
    chain = m.part("steel", "Torso", hard=True)
    for k in range(7):
        q = V(0.18, 0.08, 0.58 - k * 0.028)
        torus(chain, frame(q, V(0, 1, 0) if k % 2 else V(1, 0, 0)), 0.014, 0.004, segs=12, rsegs=5, color=hexc("#5a4a3e"))

    m.bone("Pelvis", V(0, 0, 0.38), V(0, 0, 0.48))
    m.bone("Torso", V(0, 0, 0.48), V(0, 0, 0.86), "Pelvis")
    m.bone("Head", hc, hc + V(0, 0, 0.1), "Torso")
    for side, sy in (("L", -1), ("R", 1)):
        m.bone(f"Shoulder{side}", V(0, sy * 0.2, 0.8), V(0, sy * 0.33, 0.8), "Torso")
    m.bone("ArmL0", shL, elL, "ShoulderL")
    m.bone("ArmL1", elL, wrL, "ArmL0")
    m.bone("FistL", wrL, fc, "ArmL1")
    m.bone("ArmR0", shR, elR, "ShoulderR")
    m.bone("ArmR1", elR, wrR, "ArmR0")
    al.bind = lambda p: {"ArmL0": 1.0} if (p - shL).length < (p - elL).length * 0.95 else {"ArmL1": 1.0}
    ar.bind = lambda p: {"ArmR0": 1.0} if (p - shR).length < (p - elR).length * 0.95 else {"ArmR1": 1.0}

    def walk(ph, amp=1.0):
        s = math.sin(TAU * ph)
        pose = {"Pelvis": ((0.04 * amp * s, 0, 0.05 * amp * s), (0, 0, -0.015 * amp * abs(math.cos(TAU * ph)))),
                "Torso": (-0.03 * amp * s, 0.04 * amp, -0.06 * amp * s),
                "Head": (0, 0, 0.05 * amp * math.sin(TAU * ph + 0.5))}
        for side, sgn in (("L", 1), ("R", -1)):
            p = TAU * ph + (0 if side == "L" else math.pi)
            pose[f"Leg{side}0"] = (0, -0.35 * amp * math.sin(p), 0)
            pose[f"Leg{side}1"] = (0, 0.4 * amp * max(0.0, math.cos(p)), 0)
            pose[f"Foot{side}"] = (0, -0.15 * amp * math.sin(p), 0)
        pose["ArmL0"] = (0, 0.25 * amp * s, 0)
        pose["ArmR0"] = (0, -0.15 * amp * s, 0)
        return pose

    def slam(ph):
        up = sstep(0.0, 0.45, ph) * (1 - sstep(0.5, 0.6, ph))
        hit = sstep(0.5, 0.6, ph) * (1 - sstep(0.75, 1.0, ph))
        pose = walk(0.0, 0.0)
        pose["Torso"] = (0, -0.25 * up + 0.3 * hit, 0.1 * up)
        pose["ArmL0"] = (0, -2.2 * up + 0.4 * hit, 0)
        pose["ArmL1"] = (0, -0.8 * up + 0.2 * hit, 0)
        pose["Pelvis"] = ((0, 0.1 * hit, 0), (0, 0, -0.06 * hit))
        pose["LegL1"] = (0, 0.3 * hit, 0)
        pose["LegR1"] = (0, 0.3 * hit, 0)
        return pose

    def charge(ph):
        rear = sstep(0.0, 0.4, ph) * (1 - sstep(0.45, 0.55, ph))
        go = sstep(0.45, 0.55, ph) * (1 - sstep(0.8, 1.0, ph))
        pose = walk(ph * 2 % 1.0, go)
        pose["Torso"] = (0, -0.35 * rear + 0.35 * go, 0)
        pose["Head"] = (0, -0.25 * rear, 0)
        pose["ArmR0"] = (0, -0.25 * rear + 0.2 * go, 0)
        pose["ClawTop"] = (0, -0.5 * rear, 0)
        pose["ClawBot"] = (0, 0.5 * rear, 0)
        pose["Pelvis"] = ((0, 0, 0), (0.25 * go - 0.05 * rear, 0, 0))
        return pose

    def idle(ph):
        pose = walk(0.0, 0.0)
        b = math.sin(TAU * ph)
        pose["Torso"] = {"r": (0, 0.03 * b, 0), "s": (1 + 0.012 * b, 1 + 0.012 * b, 1 + 0.012 * b)}
        pose["Head"] = (0, 0, 0.15 * math.sin(TAU * ph * 0.5))
        pose["ClawTop"] = (0, -0.15 * max(0.0, math.sin(TAU * ph * 2)), 0)
        pose["ClawBot"] = (0, 0.15 * max(0.0, math.sin(TAU * ph * 2)), 0)
        return pose
    m.anim("Walk", walk, 48)
    m.anim("Idle", idle, 72)
    m.anim("Slam", slam, 48)
    m.anim("Charge", charge, 48)
    return m


REGISTRY = {"robot_tick": tick, "robot_spider": spider_tick, "robot_drone": drone, "robot_keeper": keeper}
