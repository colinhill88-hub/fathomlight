"""
The eight creatures Kestrel raises (P48, Dec 24, 2026). Second models, built round
the game's own paintings of them (src/art/creatures/*.webp) with what Linnea's model
taught: one bold silhouette each, a big eye with a lid and catchlights, a real smile,
rosy cheeks, soft two-tone paint. They are seen 40 to 80 px long, so the big shapes
carry them.

Colour 0 of each species; the game turns the hue for the other three (LOOK3D in
src/actors/critters.ts). Warm lights only: cyan, violet and magenta are the Choir's.

Each is about 1 unit long, head along +X, with Swim (or Walk/Crawl) and Idle loops.

Bred traits: a part made with extra(..., "s1") or "p2" is only drawn for that shape or
glow pattern (src/game/traits.ts SHAPES, PATTERNS); creature3d.ts reads the tag from the
material's name. "s02p0" needs both.
"""

import math

import bmesh
from mathutils import Matrix

from kit import (TAU, V, Loft, Model, bump, cell, clamp, cyl, dot_light, fbm, fin, frame, hexc, lathe, lerp, mix, nz,
                 rbox, round_end, scale_c, sheet, sphere, spline, sstep, surf_at, swim_wave, torus, tube)
from linnea import curve

CREAM = hexc("#fff0d8")
WHITE = (1.0, 0.985, 0.95)
INK = hexc("#4a2320")
PUPIL = hexc("#140b0a")


# =============================================================================
# Shared: eyes, smiles, cheeks
# =============================================================================
def story_eye(m, bone, lid, c, look, er, skin, iris="#8a4a22", low="#d98a3c", rim="#38190d", pupil=38, edge=62, ring=0.17,
              glints=((0.10, 0.42, 0.25), (0.34, -0.36, 0.12)), segs=24):
    """Linnea's eye: a ball that is darker above, a soft socket, catchlights and a lid that turns over it."""
    look = look.normalized()
    up = (V(0, 0, 1) - look * look.z).normalized()
    IR, LO, RM = hexc(iris), hexc(low), hexc(rim)

    def ball(q, k):
        d = (q - c).normalized()
        ang = math.degrees(math.acos(clamp(d.dot(look), -1, 1)))
        if ang < pupil:
            return PUPIL
        if ang < edge:
            col = mix(IR, LO, sstep(0.25, -0.6, d.dot(up)) * 0.9)
            return mix(scale_c(col, 0.72), col, sstep(0.0, 0.35, (ang - pupil) / (edge - pupil)))
        return mix(mix(IR, RM, sstep(edge - 2, edge + 6, ang)), skin, sstep(92, 100, ang))
    rr = 16
    prof = [(math.sin(math.pi * i / rr) * er, -math.cos(math.pi * i / rr) * er) for i in range(rr + 1)]
    lathe(m.part("eye", bone), frame(c, look), prof, segs, colfn=ball)
    if ring:
        rp = m.part("skin", bone)
        rp.shadow = 0.6
        torus(rp, frame(c + look * er * 0.30, look), er * 0.985, er * ring, segs=26, rsegs=7, color=mix(skin, CREAM, 0.35))
    ahead = (V(1, 0, 0) - look * look.x).normalized()
    for da, du, r in glints:
        d = (look + up * du + ahead * da).normalized()
        q = c + d * er * 0.985
        sphere(m.part("glint", bone), q, er * r, color=WHITE, segs=12, rings=6, M=frame(q, d), scale=(1, 1, 0.22))
    rest = (up * math.sin(math.radians(148)) + look * math.cos(math.radians(148))).normalized()
    dome = [(er * 1.07 * math.sin(math.radians(w)), er * 1.07 * math.cos(math.radians(w))) for w in (90, 84, 74, 60, 45, 30, 15, 0)]
    lp = m.part("skin", lid)
    lp.shadow = 0.0
    lathe(lp, frame(c, rest), dome, 24, color=scale_c(skin, 0.94))
    m.bone(lid, c, c + look * er, bone)
    m.lids = getattr(m, "lids", {})
    m.lids[lid] = rest.cross(look).normalized()


def blink(m, pose, ph, blinks=((0.62, 0.055),)):
    shut = max([0.0] + [bump(((ph - b + 0.5) % 1.0), 0.5, w) for b, w in blinks])
    for lid, axis in m.lids.items():
        pose[lid] = {"aa": (axis, math.radians(126) * shut)}
    return pose


def line(m, bone, pts, r, color=INK, segs=6, nt=None):
    """A drawn line on the skin (a smile, a crease): a thin tube, tapered at both ends, with no ink round it."""
    p = m.part("frill", bone)
    p.shadow = 0.0
    tube(p, pts, lambda t: r * (0.35 + 0.65 * math.sin(math.pi * clamp(t, 0.02, 0.98)) ** 0.4), segs=segs, nt=nt or 26, color=color)


def loft_smile(m, bone, lo, side, mid, r, lift=0.0, color=INK):
    """A smile round a snout: (t, angle below level) from the corner forward, mirrored, through mid under the tip."""
    near = [lo.at(t, math.pi + a, lift=lift)[0] for t, a in side]
    far = [lo.at(t, -a, lift=lift)[0] for t, a in reversed(side)]
    line(m, bone, near + [lo.at(mid, 1.5 * math.pi, lift=lift)[0]] + far, r, color)


def disc(part, p, n, r, color, flat=0.16, hint=None, stretch=1.0):
    """A soft painted spot standing just proud of the skin."""
    sphere(part, p, r, color=color, segs=14, rings=5, M=frame(p, n, hint), scale=(stretch, 1, flat))


def spots(m, bind):
    p = m.part("frill", bind)
    p.shadow = 0.35
    return p


def fins_of(m, bind, k=0.45):
    """Fins take little baked shadow: thin edges would go muddy."""
    p = m.part("membrane", bind)
    p.shadow = k
    return p


def extra(m, kind, tag, bind, hard=False):
    """A part only some bred forms wear: "s1", "s02" (shapes) or "p0" (glow patterns)."""
    p = m.part(f"{kind}__{tag}", bind, hard)
    p.shadow = 0.4
    return p


def arc(part, lo, t, a0, a1, r, color, bend=0.0, mirror=True):
    """A lit line across the flank of a Loft, the same on both sides."""
    for f in ((lambda a: a), (lambda a: math.pi - a)) if mirror else ((lambda a: a),):
        pts = [lo.at(t + bend * math.sin(math.pi * i / 6), f(lerp(a0, a1, i / 6)))[0] for i in range(7)]
        tube(part, pts, lambda u: r * (0.4 + 0.6 * math.sin(math.pi * clamp(u, 0.03, 0.97)) ** 0.5), segs=6, nt=14, color=color)


def wash(c, p, light, dark, s=9.0, amount=0.16):
    """The uneven wash of a brush."""
    w = fbm(p, s, 3)
    return mix(c, light if w > 0 else dark, min(amount, abs(w) * amount * 2.2))


def bead(part, p, n, r, color):
    dot_light(part, p, n, r, color, h=0.75)


def overlap(u, v, R=0.66):
    """Overlapping scales (u towards the head). Returns (0 at a scale's middle .. 1 at its edge, how far back in it, a random number)."""
    i0 = math.floor(u / 0.5)
    for i in range(i0 + 2, i0 - 3, -1):
        off = 0.5 if i % 2 else 0.0
        j = math.floor(v - off + 0.5)
        du, dv = u - i * 0.5, v - off - j
        d = math.hypot(du * 0.92, dv)
        if d < R and du < 0.36:
            return d / R, clamp(-du / R), (math.sin(i * 12.99 + j * 78.23) * 43758.5) % 1.0
    return 1.0, 1.0, 0.5


# =============================================================================
# Glowfin: a plump little fish, all cheek and eye, with a lantern on a stalk and
# a big soft fantail.
# =============================================================================
def glowfin():
    m = Model("glowfin", 1.0, ao_dist=0.07)
    BACK, BODY, WARM, STRIPE = hexc("#d4607a"), hexc("#f0919a"), hexc("#fcc8ac"), hexc("#b84a66")
    FIN, EDGE, LURE = hexc("#e8788a"), hexc("#ffe0b0"), hexc("#fff0a0")
    x0, x1 = -0.30, 0.355
    top = curve([(0, 0.052), (0.10, 0.070), (0.28, 0.135), (0.50, 0.205), (0.68, 0.222), (0.84, 0.195), (1.0, 0.13)])
    bot = curve([(0, 0.050), (0.10, 0.064), (0.28, 0.130), (0.50, 0.205), (0.68, 0.222), (0.84, 0.185), (1.0, 0.11)])
    wide = curve([(0, 0.026), (0.10, 0.042), (0.28, 0.092), (0.50, 0.150), (0.68, 0.176), (0.84, 0.166), (1.0, 0.10)])
    mid = curve([(0, 0.02), (0.4, 0.006), (0.8, 0.0), (1.0, -0.018)])

    def cheek(p):
        """1 inside the big round gill cover, 0 behind it."""
        e = math.hypot((p.x - 0.215) / 0.165, (p.z + 0.004) / 0.215)
        return e

    def disp(t, a, p):
        side = abs(math.cos(a))
        e = cheek(p)
        on = sstep(1.02, 1.10, e) * sstep(0.03, 0.14, t) * (p.x < 0.25)
        d_, back, _ = overlap(t * 6.6, a / TAU * 13)
        d = on * 0.0040 * (back * sstep(1.0, 0.80, d_) - 0.3)
        d += 0.011 * sstep(1.045, 0.97, e) * sstep(0.05, 0.45, side)
        return d

    def ry(t):
        return (top(t) + bot(t)) / 2

    lo = Loft(lambda t: V(lerp(x0, x1, t), 0, mid(t)), wide, ry, power=2.1,
              rmod=lambda t, a: round_end(t, 0.05, 0.30), disp=disp, nt=112, na=84)

    def col(t, a, p):
        s = math.sin(a)
        e = cheek(p)
        c = mix(BODY, BACK, sstep(0.10, 0.95, s) * 0.85)
        c = mix(c, WARM, sstep(0.25, -0.35, s) * 0.8)
        c = mix(c, CREAM, sstep(-0.25, -0.85, s) * 0.9)
        inside = sstep(1.05, 0.99, e)
        if inside < 1 and t > 0.03:
            for sx, w in ((0.235, 0.036), (0.40, 0.042), (0.555, 0.036)):
                c = mix(c, STRIPE, bump(t, sx + 0.03 * (1 - s * s), w) * sstep(-0.75, -0.25, s) * 0.72 * (1 - inside))
            d_, back, k = overlap(t * 6.6, a / TAU * 13)
            c2 = mix(scale_c(c, 0.90), mix(c, CREAM, 0.42), sstep(0.15, 0.95, back))
            c2 = mix(c2, scale_c(c, 0.70), sstep(0.30, 0.0, back) * 0.55)
            c2 = mix(c2, CREAM if k > 0.5 else BACK, abs(k - 0.5) * 0.24)
            c = mix(c, c2, sstep(0.03, 0.14, t) * (1 - inside))
        # The face: lighter, with a dark seam behind the gill cover and a rosy cheek.
        c = mix(c, WARM, inside * sstep(0.9, -0.2, s) * 0.45)
        c = mix(c, scale_c(STRIPE, 0.75), bump(e, 1.045, 0.045) * sstep(0.1, 0.45, abs(math.cos(a))) * 0.85)
        r = math.hypot((p.x - 0.155) / 0.062, (p.z + 0.058) / 0.040)
        c = mix(c, hexc("#ef5f6c"), sstep(1.0, 0.1, r) * 0.55 * sstep(0.2, 0.5, abs(math.cos(a))))
        return wash(c, p, CREAM, STRIPE)
    bones = ["Head", "Body", "Tail0", "Tail1"]
    lo.build(m.part("skin", bones), col)

    for side, a in (("L", math.pi - 0.20), ("R", 0.20)):
        p, n = lo.at(0.795, a)
        story_eye(m, "Head", f"Lid{side}", p - n * 0.024, n + V(0.34, 0, 0.02), 0.074, WARM, iris="#7a4a28", low="#d99a4a")
    loft_smile(m, "Head", lo, [(0.915, 0.10), (0.935, 0.34), (0.962, 0.62)], 0.985, 0.0060, 0.001, STRIPE)

    # The lantern: a stalk that bows over the brow, and a bulb held in petals.
    p0, _ = lo.at(0.77, math.pi / 2)
    stalk = [p0 - V(0, 0, 0.012), p0 + V(0.005, 0, 0.085), p0 + V(0.085, 0, 0.145), p0 + V(0.185, 0, 0.125), p0 + V(0.225, 0, 0.065)]
    tube(m.part("skin", ["Lure0", "Lure1"]), stalk, lambda t: lerp(0.019, 0.0095, t ** 0.7), segs=10, nt=22,
         colfn=lambda t, a, p: mix(BACK, EDGE, sstep(0.55, 1.0, t)))
    bulb = stalk[-1] + V(0.006, 0, -0.040)
    sphere(m.part("glow_gold", "Lure1"), bulb, 0.043, color=LURE, segs=18, rings=12)
    cup = m.part("membrane", "Lure1")
    for k in range(5):
        a = TAU * k / 5
        d = V(math.cos(a), math.sin(a), 0)
        tube(cup, [bulb + V(0, 0, 0.044), bulb + d * 0.030 + V(0, 0, 0.040), bulb + d * 0.050 + V(0, 0, 0.012)],
             lambda t: 0.012 * math.sin(math.pi * (0.15 + 0.78 * t)), segs=6, nt=6, color=EDGE)

    # Side lights along the stripe of its flank.
    glow = extra(m, "glow_gold", "p0", bones)
    for k in range(5):
        for a in (math.pi + 0.10, -0.10):
            p, n = lo.at(0.13 + k * 0.088, a)
            bead(glow, p, n, 0.0135 - 0.0008 * abs(k - 3), LURE)
    spot = extra(m, "glow_gold", "p1", bones)
    for t, a, r in ((0.10, 0.05, 0.010), (0.19, 0.42, 0.012), (0.22, -0.32, 0.013), (0.31, 0.08, 0.016), (0.33, 0.62, 0.012), (0.38, -0.45, 0.014),
                    (0.44, 0.34, 0.016), (0.49, -0.10, 0.013), (0.50, 0.75, 0.012)):
        for aa in (a, math.pi - a):
            p, n = lo.at(t, aa)
            bead(spot, p, n, r, LURE)
    band = extra(m, "glow_gold", "p2", bones)
    for t in (0.135, 0.255, 0.385):
        arc(band, lo, t, 0.95, -0.75, 0.0095, LURE, bend=0.035)

    # Fins: rays, a cream-gold hem.
    def fcol(rays):
        def f(u, v, p, s):
            c = mix(FIN, EDGE, sstep(0.25, 1.0, v) * 0.95)
            return mix(c, STRIPE, (1 - abs(math.sin(u * math.pi * rays))) ** 4 * (1 - v * 0.8) * 0.55)
        return f
    ta, tb = lo.at(0.045, math.pi / 2)[0], lo.at(0.045, -math.pi / 2)[0]

    def tail_out(u):
        ang = lerp(1.12, -1.12, u)
        r = 0.285 * (0.70 + 0.30 * abs(math.sin(ang * 1.25)) ** 0.8)
        return V(x0 - 0.005 - math.cos(ang) * r * 0.95, 0, 0.018 + math.sin(ang) * r)
    fin(extra(m, "membrane", "s01", ["Tail1", "Tail2", "Tail3"]), ta, tb, tail_out, thick=0.020, ribs=9, rib_h=0.35, colfn=fcol(9), nu=54, nv=12,
        ruffle=0.012)


    # Veil tail: long soft lobes that trail behind.
    def veil_out(u):
        ang = lerp(1.18, -1.30, u)
        r = 0.50 * (0.52 + 0.48 * abs(math.sin(ang * 1.15)) ** 0.9) * (1 + 0.05 * math.sin(u * 30))
        return V(x0 - 0.005 - math.cos(ang) * r * 0.86 - 0.05, 0, 0.018 + math.sin(ang) * r * 0.80)
    fin(extra(m, "membrane", "s2", ["Tail1", "Tail2", "Tail3"]), ta, tb, veil_out, thick=0.018, ribs=11, rib_h=0.35, colfn=fcol(11), nu=66, nv=14, ruffle=0.030)
    back = fins_of(m, ["Head", "Body", "Tail0"])

    def dorsal(u, v):
        r = lo.at(lerp(0.24, 0.66, clamp(u)), math.pi / 2, lift=-0.008)[0]
        h = 0.125 * math.sin(math.pi * clamp(u, 0.0, 1.0) ** 0.75) ** 0.75 * (0.93 + 0.07 * math.cos(u * TAU * 3))
        return r + V(-0.075 * v, 0.004 * math.sin(u * 20) * v, h * v)
    sheet(extra(m, "membrane", "s02", ["Head", "Body", "Tail0"]), dorsal, 36, 8, lambda u, v: 0.017 * (1 - 0.6 * v), fcol(7))

    # Sail fin: a tall one, with spines.
    def sail(u, v):
        u = clamp(u)
        r = lo.at(lerp(0.14, 0.70, u), math.pi / 2, lift=-0.008)[0]
        h = 0.290 * math.sin(math.pi * (0.10 + 0.86 * u ** 0.85)) ** 0.8 * (0.90 + 0.10 * abs(math.sin(u * math.pi * 7)))
        return r + V(-0.12 * v * (1.2 - u), 0.006 * math.sin(u * 20) * v, h * v)
    sheet(extra(m, "membrane", "s1", ["Head", "Body", "Tail0"]), sail, 48, 10, lambda u, v: 0.018 * (1 - 0.6 * v), fcol(7))

    def anal(u, v):
        r = lo.at(lerp(0.13, 0.38, clamp(u)), -math.pi / 2, lift=-0.008)[0]
        return r + V(-0.06 * v, 0, -0.080 * math.sin(math.pi * clamp(u) ** 1.2) ** 0.8 * v)
    sheet(back, anal, 20, 6, lambda u, v: 0.014 * (1 - 0.6 * v), fcol(4))

    for side, a, sgn in (("L", math.pi + 0.42, -1), ("R", -0.42, 1)):
        r0, _ = lo.at(0.565, a - sgn * 0.16, lift=0.004)
        r1, _ = lo.at(0.545, a + sgn * 0.20, lift=0.004)

        def out(u, r0=r0, r1=r1, sgn=sgn):
            ang = lerp(0.35, -1.15, u)
            return r0.lerp(r1, u) + V(-0.135 * math.cos(ang), sgn * 0.052, 0.135 * math.sin(ang)) * (0.85 + 0.15 * math.sin(math.pi * u))
        fin(fins_of(m, f"Pec{side}"), r0, r1, out, thick=0.013, normal=V(0, sgn, 0), ribs=5, rib_h=0.35, colfn=fcol(5), nu=24, nv=8,
            curl=sgn * 0.014)

    m.bone("Body", V(0.02, 0, 0), V(0.16, 0, 0))
    m.bone("Head", V(0.16, 0, 0), V(0.35, 0, 0), "Body")
    m.bone("Tail0", V(0.02, 0, 0), V(-0.15, 0, 0), "Body")
    m.bone("Tail1", V(-0.15, 0, 0), V(-0.31, 0, 0.01), "Tail0")
    m.bone("Tail2", V(-0.31, 0, 0.01), V(-0.45, 0, 0.01), "Tail1")
    m.bone("Tail3", V(-0.45, 0, 0.01), V(-0.58, 0, 0.01), "Tail2")
    m.bone("Lure0", stalk[0], stalk[2], "Head")
    m.bone("Lure1", stalk[2], stalk[4], "Lure0")
    for side, a in (("L", math.pi + 0.42), ("R", -0.42)):
        r = lo.at(0.56, a)[0]
        m.bone(f"Pec{side}", r, r + V(-0.12, 0, -0.05), "Body")

    def swim(ph, amp=0.22, flap=0.5, bob=0.012):
        pose = swim_wave(["Tail0", "Tail1", "Tail2", "Tail3"], ph, amp=amp, lag=0.85)
        pose["Body"] = ((0.02 * math.sin(TAU * ph), 0, -amp * 0.22 * math.sin(TAU * ph + 0.8)), (0, 0, bob * math.sin(TAU * ph)))
        pose["Head"] = (0, 0, -amp * 0.2 * math.sin(TAU * ph + 1.4))
        w = TAU * ph * 2
        pose["PecL"] = (0.25 * flap * math.sin(w + 1), 0, flap * (0.4 + 0.6 * math.sin(w)))
        pose["PecR"] = (-0.25 * flap * math.sin(w + 1), 0, -flap * (0.4 + 0.6 * math.sin(w)))
        pose["Lure0"] = (0, 0.12 * math.sin(TAU * ph - 0.6), 0.05 * math.sin(TAU * ph))
        pose["Lure1"] = (0, 0.24 * math.sin(TAU * ph - 1.4), 0.08 * math.sin(TAU * ph - 0.9))
        return pose
    m.anim("Swim", lambda ph: blink(m, swim(ph), ph, ()), 36)
    m.anim("Idle", lambda ph: blink(m, swim(ph, 0.09, 0.45, 0.018), ph), 84)
    return m


# =============================================================================
# Puffcap: a round peach jelly with a scalloped cap and a sleepy little face.
# =============================================================================
def puffcap():
    m = Model("puffcap", 1.0, ao_dist=0.07)
    CROWN, BODY, RIM, INNER, DOT = hexc("#ee8f74"), hexc("#f8bd9c"), hexc("#fff0da"), hexc("#d9705f"), hexc("#ffd488")
    R, H, N = 0.43, 0.40, 9
    FACE = 0.803     # where on the cap the face is: toward the camera, a little ahead
    PH = 1.86

    def lobe(u):
        """Round lobes that meet in creases; one lobe sits under the face."""
        return abs(math.cos(math.pi * N * (u - FACE))) ** 0.7

    def cap(u, v):
        th, ph, k = TAU * u, v * PH, lobe(u)
        rr = R * math.sin(min(ph, 1.62)) * (1 - 0.10 * sstep(1.62, PH, ph))
        rr *= 1 + (0.085 * k - 0.045) * sstep(0.45, 1.0, v)
        z = H * math.cos(ph) * (1.0 if ph < math.pi / 2 else 0.9) - (0.070 * k - 0.02) * sstep(0.62, 1.0, v)
        return V(rr * math.cos(th), rr * math.sin(th), z + 0.02)

    def ccol(u, v, p, side):
        if side < 0:
            return mix(INNER, BODY, 0.25)
        c = mix(CROWN, BODY, sstep(0.10, 0.62, v))
        c = mix(c, RIM, sstep(0.62, 0.96, v) * 0.8)
        c = mix(c, scale_c(CROWN, 0.92), sstep(0.35, 0.0, lobe(u)) * sstep(0.5, 0.75, v) * 0.6)
        for du in (-0.082, 0.082):
            r = math.hypot((u - FACE - du) / 0.034, (v - 0.775) / 0.062)
            c = mix(c, hexc("#f0655c"), sstep(1.0, 0.1, r) * 0.7)
        return wash(c, p, RIM, CROWN, 7, 0.22)
    sheet(m.part("wet"), cap, 126, 30, lambda u, v: lerp(0.06, 0.030, v), ccol, closed_u=True, orient=lambda p: p + V(0, 0, 0.1))

    # A rolled cream hem along the scallops.
    hem = m.part("wet")
    hem.shadow = 0.5
    n_h = 126
    Loft(lambda t: cap(t % 1.0, 0.985), 0.0225, 0.0225, nt=n_h, na=8, t0=0.0, t1=1 - 1 / n_h, cap0=False, cap1=False, closed=True).build(
        hem, lambda t, a, p: RIM)

    # A second, darker row of scallops under the first.
    def skirt(u, v):
        th, k = TAU * u, abs(math.cos(math.pi * N * (u - FACE) + math.pi / 2)) ** 0.6
        rr = lerp(R * 0.80, R * (0.84 + 0.05 * k), v)
        return V(rr * math.cos(th), rr * math.sin(th), lerp(-0.02, -0.120 - 0.060 * k, v))
    sheet(m.part("skin"), skirt, 90, 7, lambda u, v: 0.030, lambda u, v, p, s: mix(INNER, hexc("#f3a288"), v), closed_u=True,
          orient=lambda p: V(p.x, p.y, 0))

    # The face.
    def on(u, v, lift=0.030):
        p, n = surf_at(cap, u, v)
        n = n if n.dot(p + V(0, 0, 0.1)) > 0 else -n
        return p + n * lift, n
    for name, du in (("LidL", -0.050), ("LidR", 0.050)):
        p, n = on(FACE + du, 0.665, 0.010)
        story_eye(m, "Bell", name, p, n + V(0, 0, 0.02), 0.040, BODY, iris="#2a1512", low="#6a3524", rim="#1c0d0b", pupil=52, edge=74, ring=0.0,
                  glints=((0.20, 0.50, 0.33), (-0.30, -0.35, 0.15)), segs=20)
    line(m, "Bell", [on(FACE + du, v, 0.024)[0] for du, v in ((-0.021, 0.725), (-0.011, 0.748), (0, 0.755), (0.011, 0.748), (0.021, 0.725))], 0.0060)

    # Lights on the crown, each in a pale ring.
    dots, halo = extra(m, "glow_amber", "p0", "Bell"), extra(m, "frill", "p0", "Bell")
    for v, n_, r, off in ((0.16, 4, 0.030, 0.1), (0.36, 8, 0.026, 0.0), (0.56, 9, 0.021, 0.5)):
        for k in range(n_):
            u = (FACE + (k + off) / n_) % 1.0
            if v > 0.5 and abs(u - FACE) < 0.08:
                continue
            p, nn = on(u, v, 0.027)
            disc(halo, p, nn, r * 1.65, mix(BODY, RIM, 0.65), 0.14)
            bead(dots, p + nn * 0.003, nn, r, DOT)

    rimlit = extra(m, "glow_amber", "p1", None)
    for k in range(27):
        p, nn = on((FACE + (k + 0.5) / 27) % 1.0, 0.90, 0.016)
        bead(rimlit, p, nn, 0.0155, DOT)
    burst = extra(m, "glow_amber", "p2", "Bell")
    for k in range(9):
        pts = [on((FACE + (k + 0.5) / 9) % 1.0, lerp(0.10, 0.50 if k % 2 else 0.42, i / 6), 0.030)[0] for i in range(7)]
        tube(burst, pts, lambda t: lerp(0.0065, 0.0135, t), segs=6, nt=16, color=DOT)
        sphere(burst, pts[-1], 0.018, color=DOT, segs=10, rings=7)
    # Lace rim: a row of loops under the scallops. Crowned bell: seven soft points.
    lace = extra(m, "wet", "s1", None)
    for k in range(36):
        u = (FACE + (k + 0.5) / 36) % 1.0
        p = cap(u, 1.0)
        out = V(p.x, p.y, 0).normalized()
        torus(lace, frame(p + V(0, 0, -0.030) + out * 0.006, out), 0.026, 0.0068, segs=14, rsegs=5, color=RIM)
        sphere(lace, p + V(0, 0, -0.066) + out * 0.006, 0.0125, color=RIM, segs=8, rings=6)
    crown = extra(m, "wet", "s2", "Bell")
    gems = extra(m, "glow_amber", "s2", "Bell")
    for k in range(7):
        p, nn = on((FACE + (k + 0.5) / 7) % 1.0, 0.27, 0.010)
        tipc = p + nn * 0.075 + V(0, 0, 0.095)
        tube(crown, [p, p + nn * 0.055 + V(0, 0, 0.030), tipc], lambda t: lerp(0.040, 0.012, t), segs=10, nt=12, colfn=lambda t, a, p: mix(CROWN, RIM, t))
        sphere(gems, tipc, 0.021, color=DOT, segs=12, rings=8)

    # Four frilly arms in the middle and eight fine tentacles with a bead at the end.
    arms = m.part("skin")
    for k in range(4):
        th = TAU * (k + 0.5) / 4
        c, s = math.cos(th), math.sin(th)
        pts = [V(c * (0.10 + 0.03 * math.sin(j * 1.9 + k)), s * (0.10 + 0.03 * math.sin(j * 1.9 + k)), -0.02 - j * 0.078) for j in range(6)]
        tube(arms, pts, lambda t: lerp(0.062, 0.016, t) * (1 + 0.24 * math.sin(t * 44)), segs=10, nt=40,
             colfn=lambda t, a, p: mix(INNER, RIM, sstep(-0.3, 1.0, math.sin(t * 44)) * 0.6))
    ten, tips = m.part("skin"), m.part("glow_amber")
    for k in range(8):
        th = TAU * (k + 0.5) / 8
        c, s = math.cos(th), math.sin(th)
        pts = [V(c * (0.29 - 0.012 * j + 0.018 * math.sin(j * 1.7 + k)), s * (0.29 - 0.012 * j + 0.018 * math.sin(j * 1.7 + k)),
                 -0.08 - j * (0.062 + 0.010 * (k % 3))) for j in range(6)]
        tube(ten, pts, lambda t: lerp(0.017, 0.0085, t), segs=7, nt=14, color=mix(INNER, RIM, 0.45))
        sphere(tips, pts[-1], 0.016, color=DOT, segs=10, rings=7)

    m.bone("Bell", V(0, 0, -0.05), V(0, 0, H))
    for k in range(8):
        th = TAU * k / 8
        d = V(math.cos(th), math.sin(th), 0)
        m.bone(f"Rim{k}", d * R * 0.62 + V(0, 0, 0.10), d * R + V(0, 0, -0.11), "Bell")
    m.bone("Arms", V(0, 0, -0.03), V(0, 0, -0.42), "Bell")
    for k in range(8):
        th = TAU * (k + 0.5) / 8
        d = V(math.cos(th), math.sin(th), 0)
        m.bone(f"Ten{k}a", d * 0.29 + V(0, 0, -0.08), d * 0.27 + V(0, 0, -0.24), "Bell")
        m.bone(f"Ten{k}b", d * 0.27 + V(0, 0, -0.24), d * 0.25 + V(0, 0, -0.42), f"Ten{k}a")
    arms.bind = "Arms"
    ten.bind = tips.bind = [f"Ten{k}{q}" for k in range(8) for q in "ab"]
    rims = ["Bell"] + [f"Rim{k}" for k in range(8)]
    for p in m.parts[:3] + [rimlit, lace]:
        p.bind = rims

    def pulse(ph, k_amp=1.0, bob=0.035):
        c = math.sin(TAU * ph)
        pose = {"Bell": {"t": (0, 0, bob * math.sin(TAU * ph - 1.2)), "r": (0.03 * math.sin(TAU * ph), 0, 0),
                         "s": (1 + 0.05 * c * k_amp, 1 - 0.06 * c * k_amp, 1 + 0.05 * c * k_amp)}}
        pose["Arms"] = (0.10 * k_amp * math.sin(TAU * ph - 1.0), 0.10 * k_amp * math.sin(TAU * ph - 0.4), 0)
        for k in range(8):
            th = TAU * k / 8
            pose[f"Rim{k}"] = {"aa": ((-math.sin(th), math.cos(th), 0), 0.20 * k_amp * c)}
            th = TAU * (k + 0.5) / 8
            tang = (-math.sin(th), math.cos(th), 0)
            pose[f"Ten{k}a"] = {"aa": (tang, -0.22 * k_amp * math.sin(TAU * ph - 0.9))}
            pose[f"Ten{k}b"] = {"aa": (tang, -0.32 * k_amp * math.sin(TAU * ph - 1.7))}
        return pose
    m.anim("Swim", lambda ph: blink(m, pulse(ph), ph, ((0.85, 0.07),)), 60)
    m.anim("Idle", lambda ph: blink(m, pulse(ph, 0.5, 0.02), ph), 84)
    return m


# =============================================================================
# Dapple ray: a sandy ray with a round smiling head, wings that droop and curl
# up at the tips, and pale rings all over its back.
# =============================================================================
def ray():
    m = Model("ray", 1.0, ao_dist=0.07)
    TOP, DEEP, RING, BELLY, LIGHT = hexc("#dfae72"), hexc("#a9713f"), hexc("#fff0cd"), hexc("#fff3de"), hexc("#ffd07a")
    S = 0.53

    def droop(s):
        return -0.30 * s ** 1.4 + 0.42 * s ** 4.6

    half = curve([(0, 0.245), (0.18, 0.232), (0.45, 0.172), (0.75, 0.098), (1.0, 0.046)])
    sweep = curve([(0, 0.02), (0.25, 0.005), (0.6, -0.060), (1.0, -0.185)])
    thick = curve([(0, 0.066), (0.22, 0.052), (0.5, 0.028), (1.0, 0.017)])

    def path(t):
        y = lerp(-S, S, t)
        s = abs(y) / S
        return V(sweep(s), y, droop(s))
    ends = lambda t, a: round_end(t, 0.055, 0.055)  # noqa: E731
    w = Loft(path, lambda t: half(abs(2 * t - 1)), lambda t: thick(abs(2 * t - 1)), power=2.0, rmod=ends, nt=84, na=40)

    def wcol(t, a, p):
        s, sa = abs(2 * t - 1), math.sin(a)
        c = mix(TOP, DEEP, sstep(0.25, 1.0, s) * 0.45 + sstep(-0.35, -0.95, math.cos(a)) * 0)
        c = mix(c, BELLY, sstep(0.10, -0.25, sa))
        # A cream hem all round the wing.
        c = mix(c, RING, bump(sa, 0.02, 0.24) * 0.95 + sstep(0.93, 1.0, s) * 0.9)
        return wash(c, p, RING, DEEP, 8, 0.18) if sa > 0 else c

    def wing_bind(p):
        s = abs(p.y) / S
        a, b = sstep(0.10, 0.36, s), sstep(0.46, 0.80, s)
        q = "R" if p.y > 0 else "L"
        out = {"Body": 1 - a, f"Wing{q}0": a * (1 - b), f"Wing{q}1": a * b}
        return {k: v for k, v in out.items() if v > 1e-3}
    w.build(m.part("skin", wing_bind), wcol)

    # The head and back: one plump drop laid over the wings.
    hy = curve([(0, 0.05), (0.25, 0.115), (0.55, 0.145), (0.80, 0.138), (1.0, 0.10)])
    hz = curve([(0, 0.040), (0.25, 0.066), (0.55, 0.096), (0.80, 0.106), (1.0, 0.08)])
    hd = Loft(lambda t: V(lerp(-0.24, 0.375, t), 0, 0.012 + 0.010 * math.sin(math.pi * t)), hy, hz, power=2.15,
              rmod=lambda t, a: round_end(t, 0.30, 0.24), nt=70, na=44)

    def hcol(t, a, p):
        s = math.sin(a)
        c = mix(TOP, scale_c(TOP, 0.90), sstep(0.5, 1.0, s) * 0.5)
        c = mix(c, hexc("#f3cf98"), sstep(0.55, 0.95, t) * sstep(-0.2, 0.5, s) * 0.6)
        c = mix(c, BELLY, sstep(-0.18, -0.52, s))
        r = math.hypot((p.x - 0.200) / 0.050, (p.z + 0.016) / 0.032)
        c = mix(c, hexc("#ee7f5e"), sstep(1.0, 0.1, r) * 0.55)
        return wash(c, p, RING, DEEP, 9, 0.16)
    hd.build(m.part("skin", "Body"), hcol)
    for side, a in (("L", math.pi - 0.50), ("R", 0.50)):
        p, n = hd.at(0.765, a)
        c = p - n * 0.014
        sphere(m.part("skin", "Body"), c - n * 0.006 + V(-0.006, 0, 0.008), 0.058, color=mix(TOP, RING, 0.15), segs=18, rings=12)
        story_eye(m, "Body", f"Lid{side}", c + n * 0.012, n + V(0.30, 0, 0.0), 0.046, mix(TOP, RING, 0.25), iris="#6a3f1f", low="#d08b3c")
    loft_smile(m, "Body", hd, [(0.80, 0.20), (0.835, 0.42), (0.885, 0.62), (0.93, 0.80)], 0.955, 0.0058, 0.001, hexc("#7a4426"))
    nose = spots(m, "Body")
    for a in (math.pi - 0.35, 0.35):
        p, n = hd.at(0.945, a)
        disc(nose, p, n, 0.0075, hexc("#7a4426"))

    # Dapples: rings and dots of cream over the wings and back.
    dp = spots(m, wing_bind)
    lit1, lit2 = extra(m, "glow_amber", "p1", wing_bind), extra(m, "glow_amber", "p2", wing_bind)
    for i in range(60):
        t = 0.10 + 0.80 * ((i * 0.754878) % 1.0)
        a = math.pi / 2 + 1.05 * (((i * 0.569840) % 1.0) * 2 - 1)
        s = abs(2 * t - 1)
        if s < 0.24 and math.cos(a) < 0.55:
            continue
        p, n = w.at(t, a, 0.0005)
        r = lerp(0.027, 0.014, s) * (0.75 + 0.5 * ((i * 0.31) % 1.0))
        if i % 3:
            torus(dp, frame(p, n), r, 0.0062, segs=16, rsegs=5, color=RING)
            torus(lit2, frame(p, n), r, 0.0082, segs=16, rsegs=5, color=LIGHT)
        else:
            disc(dp, p, n, r * 0.55, RING, 0.2)
        bead(lit1, p, n, r * 0.50, LIGHT)
    bk = spots(m, "Body")
    lit3, lit4 = extra(m, "glow_amber", "p1", "Body"), extra(m, "glow_amber", "p2", "Body")
    for t, a, r in ((0.50, 0.95, 0.026), (0.40, 1.45, 0.020), (0.57, 1.55, 0.016), (0.30, 0.95, 0.018), (0.46, 0.45, 0.018), (0.34, 0.50, 0.012), (0.63, 1.10, 0.013)):
        for aa in (math.pi - a, a):
            p, n = hd.at(t, aa, 0.0005)
            torus(bk, frame(p, n), r, 0.0062, segs=16, rsegs=5, color=RING)
            torus(lit4, frame(p, n), r, 0.0082, segs=16, rsegs=5, color=LIGHT)
            bead(lit3, p, n, r * 0.50, LIGHT)

    # Pointed wings: a long swept tip each. Fringed wings: a row of soft tassels behind.
    point = extra(m, "skin", "s1", wing_bind)
    for sy in (-1, 1):
        q = path(0.5 + sy * 0.462)
        tube(point, [q, q + V(-0.050, sy * 0.060, 0.052), q + V(-0.145, sy * 0.095, 0.145)], lambda t: lerp(0.058, 0.003, t ** 0.8), segs=12, nt=16,
             flat=0.34, colfn=lambda t, a, p: mix(mix(TOP, DEEP, 0.4), RING, t))
    fringe = extra(m, "membrane", "s2", wing_bind)
    for i in range(44):
        t = 0.045 + 0.91 * (i + 0.5) / 44
        if abs(2 * t - 1) < 0.24:
            continue
        p, n = w.at(t, 0.0, -0.004)
        ln = 0.052 if i % 2 else 0.036
        sphere(fringe, p + V(-ln * 0.75, 0, -ln * 0.25), ln, M=frame(p + V(-ln * 0.75, 0, -ln * 0.25), V(-1, 0, -0.35)), scale=(0.26, 0.26, 1.0), color=RING, segs=8, rings=7)

    # Tail: a slim whip, a leaf of a fin and a lamp at the end.
    tail = [V(-0.20, 0, 0.012), V(-0.34, 0, 0.022), V(-0.48, 0, 0.040), V(-0.62, 0, 0.066)]
    tb = ["Tail0", "Tail1", "Tail2"]
    tube(m.part("skin", tb), tail, lambda t: lerp(0.036, 0.013, t ** 0.7), segs=12, nt=30,
         colfn=lambda t, a, p: mix(mix(TOP, DEEP, 0.3 + 0.3 * math.sin(t * 40)), BELLY, sstep(-0.1, -0.7, math.sin(a))))
    fin(fins_of(m, tb), V(-0.34, 0, 0.035), V(-0.46, 0, 0.045), lambda u: V(-0.40 - 0.12 * u, 0, 0.045 + 0.085 * math.sin(math.pi * (0.12 + 0.80 * u))),
        thick=0.012, ribs=4, colfn=lambda u, v, p, s: mix(DEEP, RING, v), nu=16, nv=6)
    sphere(m.part("glow_amber", "Tail2"), tail[-1] + V(-0.024, 0, 0.004), 0.034, color=LIGHT, segs=16, rings=10, scale=(1.25, 1, 1))

    m.bone("Body", V(-0.15, 0, 0), V(0.25, 0, 0))
    for q, sy in (("L", -1), ("R", 1)):
        a_, b_, c_ = path(0.5 + sy * 0.11), path(0.5 + sy * 0.31), path(0.5 + sy * 0.49)
        m.bone(f"Wing{q}0", a_, b_, "Body")
        m.bone(f"Wing{q}1", b_, c_, f"Wing{q}0")
    for i in range(3):
        m.bone(tb[i], tail[i], tail[i + 1], tb[i - 1] if i else "Body")

    def glide(ph, amp=0.42, bob=0.022):
        s0, s1 = math.sin(TAU * ph), math.sin(TAU * ph - 1.0)
        pose = {"Body": ((0, 0.05 * math.sin(TAU * ph + 0.5), 0), (0, 0, -bob * s0))}
        for q, sy in (("L", -1), ("R", 1)):
            pose[f"Wing{q}0"] = (sy * (amp * 0.62 * s0 + 0.04), 0.06 * s1, 0)
            pose[f"Wing{q}1"] = (sy * amp * s1, 0.10 * s1, 0)
        pose.update(swim_wave(tb, ph, amp=0.14, lag=0.9, axis=2, pitch=0.10))
        return pose
    m.anim("Swim", lambda ph: blink(m, glide(ph), ph, ((0.8, 0.07),)), 54)
    m.anim("Idle", lambda ph: blink(m, glide(ph, 0.16, 0.012), ph), 84)
    return m


# =============================================================================
# Tinker crab: a big ridged helmet of a shell with two shy eyes under its brim,
# chubby claws (one bigger), and the brass cog it could not leave lying about.
# =============================================================================
def crab():
    m = Model("crab", 1.0, ao_dist=0.07)
    SHELL, HOT, CREST, FACE_C, LEG, TIP = (hexc(c) for c in ("#dc6a33", "#a83f1e", "#ffb878", "#ffe0b8", "#f0935a", "#8a3a1e"))
    BRASS = hexc("#d8a546")
    N = 13

    def ridge(u):
        return abs(math.cos(math.pi * N * u)) ** 0.6

    def dome(u, v):
        th, k = TAU * u, ridge(u)
        ph = v * 1.62
        ex = 0.310 - 0.020 * math.cos(th)
        rr = math.sin(ph) ** 0.92 * (1 + 0.055 * (k - 0.5) * sstep(0.12, 0.5, v))
        rr += (0.075 + 0.045 * k) * sstep(0.80, 1.0, v)     # the brim
        z = 0.265 * math.cos(ph) - 0.030 * k * sstep(0.80, 1.0, v)
        # Higher at the back, brow lifted over the face.
        return V(ex * rr * math.cos(th), 0.300 * rr * math.sin(th), 0.045 + z * (1 - 0.10 * math.cos(th) * v) + 0.062 * bump(math.cos(th), 1.0, 0.55) * sstep(0.55, 1, v))

    def scol(u, v, p, side):
        if side < 0:
            return hexc("#8a4a2c")
        k = ridge(u)
        c = mix(SHELL, HOT, sstep(0.55, 0.05, k) * sstep(0.1, 0.4, v) * 0.85)
        c = mix(c, CREST, sstep(0.55, 1.0, k) * (0.30 + 0.30 * sstep(0.6, 0.0, v)))
        c = mix(c, HOT, bump(v, 0.80, 0.06) * 0.75)
        c = mix(c, CREST, sstep(0.90, 1.0, v) * 0.75)
        return wash(c, p, CREST, HOT, 8, 0.26)
    sheet(m.part("shell", "Body"), dome, 130, 30, lambda u, v: 0.036, scol, closed_u=True, orient=lambda p: p)

    def on(u, v, lift=0.018):
        p, n = surf_at(dome, u, v)
        n = n if n.dot(p) > 0 else -n
        return p + n * lift, n
    # Barnacles and pale bumps.
    bumps = m.part("shell", "Body")
    for u, v, r in ((0.70, 0.52, 0.030), (0.655, 0.60, 0.020), (0.60, 0.45, 0.024), (0.93, 0.56, 0.022), (0.20, 0.5, 0.028), (0.33, 0.6, 0.022), (0.88, 0.32, 0.018)):
        p, n = on(u, v, 0.010)
        lathe(bumps, frame(p, n), [(r * 1.15, -0.012), (r * 0.95, r * 0.5), (r * 0.58, r * 0.86), (r * 0.42, r * 0.80), (0, r * 0.45)], 12,
              color=mix(CREST, CREAM, 0.6))
    # The cog, stuck on at a jaunty angle.
    p, n = on(0.775, 0.36, 0.020)
    G = frame(p, n)
    cog = m.part("brass", "Body", hard=True)
    torus(cog, G, 0.058, 0.015, segs=28, rsegs=8, color=BRASS)
    cyl(cog, G @ Matrix.Translation(V(0, 0, -0.012)), 0.050, 0.014, segs=22, color=scale_c(BRASS, 0.7))
    cyl(cog, G @ Matrix.Translation(V(0, 0, -0.006)), 0.022, 0.026, segs=14, color=hexc("#f2cc74"), bevel=0.004)
    for k in range(8):
        a = TAU * k / 8
        rbox(cog, G @ Matrix.Rotation(a, 4, "Z") @ Matrix.Translation(V(0.074, 0, 0)), 0.026, 0.026, 0.022, bevel=0.004, segs=1, color=BRASS)

    lit = extra(m, "glow_amber", "p1", "Body")
    for u, v, r in ((0.77, 0.66, 0.021), (0.69, 0.36, 0.016), (0.85, 0.48, 0.018), (0.92, 0.70, 0.015), (0.62, 0.66, 0.018), (0.55, 0.40, 0.016), (0.99, 0.42, 0.015),
                    (0.74, 0.18, 0.015), (0.15, 0.5, 0.018), (0.27, 0.62, 0.018), (0.40, 0.45, 0.018)):
        p, n = on(u, v, 0.016)
        bead(lit, p, n, r, hexc("#ffd070"))
    # Spiked shell: soft horns along the ridges. Fan crest: a scalloped fan down its back.
    spike = extra(m, "shell", "s1", "Body")
    for k in range(N):
        for v, h in ((0.30, 0.060), (0.62, 0.082)):
            if v < 0.5 and k % 2:
                continue
            p, n = on(k / N, v, 0.006)
            lathe(spike, frame(p, (n + V(0, 0, 0.25)).normalized()), [(0.026, -0.010), (0.021, h * 0.35), (0.011, h * 0.75), (0, h)], 10, colfn=lambda p, k_: mix(HOT, FACE_C, k_ / 3))

    def crest_fan(u, v):
        x = lerp(-0.245, 0.150, clamp(u))
        z = 0.030 + 0.265 * math.sqrt(max(0.0, 1 - (x / 0.315) ** 2))
        k = 0.80 + 0.20 * abs(math.sin(u * math.pi * 6)) ** 0.6
        return V(x + (x - 0.02) * 0.62 * v, 0.004 * math.sin(u * 19) * v, z + 0.185 * k * v * (0.45 + 0.55 * math.sin(math.pi * clamp(u * 0.9 + 0.08))))
    sheet(extra(m, "membrane", "s2", "Body"), crest_fan, 54, 8, lambda u, v: 0.020 * (1 - 0.5 * v),
          lambda u, v, p, s: mix(mix(HOT, CREST, sstep(0.1, 0.9, v)), HOT, (1 - abs(math.sin(u * math.pi * 6))) ** 4 * 0.6))

    # Body under the shell: a cream face with two eyes and a little smile.
    body = Loft(lambda t: V(lerp(-0.26, 0.375, t), 0, -0.012), curve([(0, 0.18), (0.5, 0.235), (1, 0.20)]), curve([(0, 0.07), (0.5, 0.095), (1, 0.105)]),
                power=2.3, rmod=lambda t, a: round_end(t, 0.3, 0.3), nt=44, na=36)

    def bcol(t, a, p):
        c = mix(hexc("#e59a66"), FACE_C, sstep(0.5, 0.85, t))
        for sy in (-1, 1):
            r = math.hypot((p.y - sy * 0.140) / 0.038, (p.z + 0.035) / 0.026)
            c = mix(c, hexc("#ee6a4c"), sstep(1.0, 0.1, r) * 0.6 * (p.x > 0.1))
        return wash(c, p, CREAM, LEG, 9, 0.14)
    body.build(m.part("skin", "Body"), bcol)
    for side, sy in (("L", -1), ("R", 1)):
        root = V(0.315, sy * 0.085, 0.010)
        tip = V(0.385, sy * 0.105, 0.074)
        tube(m.part("skin", f"Eye{side}"), [root, root.lerp(tip, 0.5) + V(0.004, 0, 0), tip], 0.026, segs=10, nt=8, color=mix(LEG, FACE_C, 0.4))
        m.bone(f"Eye{side}", root, tip, "Body")
        story_eye(m, f"Eye{side}", f"Lid{side}", tip + V(0.004, 0, 0.012), V(0.88, sy * 0.46, 0.10), 0.056, LEG, iris="#2c1410", low="#7a3a1c",
                  rim="#1c0c08", pupil=48, edge=72, ring=0.13)
        eye_l = V(0.88, sy * 0.46, 0.10).normalized()
        torus(extra(m, "glow_amber", "p0", f"Eye{side}"), frame(tip + V(0.004, 0, 0.012) + eye_l * 0.016, eye_l), 0.062, 0.0078, segs=26, rsegs=6, color=hexc("#ffd070"))
    line(m, "Body", [body.at(t, a, 0.001)[0] for t, a in ((0.930, math.pi + 0.62), (0.950, math.pi + 0.95), (0.962, 1.5 * math.pi), (0.950, -0.95), (0.930, -0.62))], 0.0065)

    # Legs: three a side, short and round.
    legs = m.part("chitin", None)
    leg_bones = []
    for side, sy in (("L", -1), ("R", 1)):
        for i, x in enumerate((0.10, -0.04, -0.18)):
            root = V(x, sy * 0.19, -0.035)
            knee = root + V(0.025 - i * 0.030, sy * 0.150, 0.045)
            tip = knee + V(0.020 - i * 0.030, sy * 0.060, -0.205)
            tube(legs, [root, root.lerp(knee, 0.55) + V(0, 0, 0.020), knee], lambda t: 0.036 * (1 - 0.15 * t), segs=10, nt=8, color=LEG)
            sphere(legs, knee, 0.034, color=mix(LEG, CREST, 0.5), segs=12, rings=8)
            tube(legs, [knee, knee.lerp(tip, 0.5) + V(0, sy * 0.016, 0), tip], lambda t: lerp(0.032, 0.008, t ** 1.5), segs=10, nt=12,
                 colfn=lambda t, a, p: mix(LEG, TIP, sstep(0.55, 0.85, t)))
            a_, b_ = f"Leg{side}{i}a", f"Leg{side}{i}b"
            m.bone(a_, root, knee, "Body")
            m.bone(b_, knee, tip, a_)
            leg_bones.append((a_, b_, side, i))
    legs.bind = [b for a_, b_, _, _ in leg_bones for b in (a_, b_)]

    # Claws: the near one is the big one.
    for side, sy, k in (("L", -1, 1.25), ("R", 1, 0.95)):
        sh = V(0.200, sy * 0.185, -0.045)
        el = V(0.285, sy * 0.335, -0.095)
        wr = el + V(0.085, sy * 0.005, 0.012)
        arm = m.part("chitin", [f"Arm{side}", f"Claw{side}"])
        tube(arm, [sh, sh.lerp(el, 0.5) + V(0, sy * 0.02, 0.01), el, wr], lambda t: 0.032 + 0.006 * math.sin(t * 9), segs=10, nt=16, color=LEG)
        pc = wr + V(0.052 * k, 0, 0.022 * k)
        claw = m.part("shell", f"Claw{side}")
        sphere(claw, pc, 0.072 * k, scale=(1.12, 0.74, 0.98), segs=22, rings=14,
               colfn=lambda p, _, pc=pc, k=k: mix(mix(SHELL, CREST, sstep(0.0, 0.07 * k, p.z - pc.z) * 0.6), FACE_C, sstep(-0.01 * k, -0.06 * k, p.z - pc.z) * 0.7))
        low = [pc + V(0.050 * k, 0, -0.026 * k), pc + V(0.112 * k, 0, -0.036 * k), pc + V(0.158 * k, 0, 0.000)]
        high = [pc + V(0.030 * k, 0, 0.044 * k), pc + V(0.100 * k, 0, 0.066 * k), pc + V(0.160 * k, 0, 0.030 * k)]
        hue = lambda t, a, p: mix(SHELL, FACE_C, sstep(0.45, 0.95, t))  # noqa: E731
        tube(claw, low, lambda t, k=k: k * lerp(0.036, 0.010, t ** 1.3), segs=12, nt=14, colfn=hue, flat=0.9)
        tube(m.part("shell", f"Finger{side}"), high, lambda t, k=k: k * lerp(0.040, 0.010, t ** 1.3), segs=12, nt=14, colfn=hue, flat=0.9)
        sphere(extra(m, "glow_amber", "p2", f"Claw{side}"), low[-1], 0.021 * k, color=hexc("#ffd070"), segs=12, rings=8)
        sphere(extra(m, "glow_amber", "p2", f"Finger{side}"), high[-1], 0.021 * k, color=hexc("#ffd070"), segs=12, rings=8)
        m.bone(f"Arm{side}", sh, el, "Body")
        m.bone(f"Claw{side}", el, pc, f"Arm{side}")
        m.bone(f"Finger{side}", high[0], high[-1], f"Claw{side}")
    m.bone("Body", V(-0.25, 0, 0.02), V(0.25, 0, 0.02))

    def walk(ph, stride=0.42, lift=0.40, bob=0.016, wave=0.0):
        pose = {"Body": ((0.05 * (stride > 0.1) * math.sin(TAU * ph), 0, 0.03 * math.sin(TAU * ph)), (0, 0, bob * math.sin(TAU * ph * 2)))}
        for a_, b_, side, i in leg_bones:
            sy = -1 if side == "L" else 1
            q = TAU * (ph + (0.5 if (i + (side == "R")) % 2 else 0.0))
            up = max(0.0, math.sin(q))
            pose[a_] = (sy * lift * up, 0, -sy * stride * math.cos(q))
            pose[b_] = (-sy * lift * 0.5 * up, 0, 0)
        for side, o in (("L", 0.0), ("R", 1.6)):
            q = TAU * ph * 2 + o
            pose[f"Arm{side}"] = (0, -0.08 * math.sin(q) - (wave * bump(ph, 0.25, 0.22) if side == "L" else 0), 0)
            pose[f"Claw{side}"] = (0, -(wave * 0.8 * bump(ph, 0.25, 0.22) if side == "L" else 0), 0)
            pose[f"Finger{side}"] = (0, -0.34 * max(0, math.sin(q)), 0)
        pose["EyeL"] = (0, 0.10 * math.sin(TAU * ph), 0.12 * math.sin(TAU * ph))
        pose["EyeR"] = (0, 0.10 * math.sin(TAU * ph + 0.9), 0.12 * math.sin(TAU * ph + 0.7))
        return pose
    m.anim("Walk", lambda ph: blink(m, walk(ph), ph, ()), 32)
    m.anim("Idle", lambda ph: blink(m, walk(ph, 0.03, 0.04, 0.005, 0.5), ph, ((0.70, 0.055),)), 96)
    return m


# =============================================================================
# Lantern shrimp: chunky overlapping plates, one big eye a side, lit windows
# along its flank and a fan of a tail.
# =============================================================================
def shrimp():
    m = Model("shrimp", 1.0, ao_dist=0.06)
    BACK, BODY, PALE, EDGE, DARK, LIGHT = (hexc(c) for c in ("#d9702f", "#f59a4e", "#ffd6a0", "#ffeccb", "#9c431c", "#ffd878"))
    HX = (0.015, 0.415)
    hy = curve([(0, 0.118), (0.35, 0.128), (0.62, 0.104), (0.82, 0.060), (1.0, 0.016)])
    ht = curve([(0, 0.150), (0.35, 0.162), (0.62, 0.132), (0.82, 0.078), (1.0, 0.018)])
    car = Loft(lambda t: V(lerp(*HX, t), 0, 0.028 + 0.012 * math.sin(math.pi * t) - 0.004 * t), hy, ht, power=2.1,
               rmod=lambda t, a: round_end(t, 0.16, 0.05) * (1 + 0.10 * max(0.0, -math.sin(a)) * bump(t, 0.35, 0.4)),
               disp=lambda t, a, p: 0.010 * sstep(0.16, 0.05, t) * sstep(-0.9, -0.4, math.sin(a)), nt=66, na=44)

    def ccol(t, a, p):
        s = math.sin(a)
        c = mix(BODY, BACK, sstep(0.25, 1.0, s) * 0.8)
        c = mix(c, PALE, sstep(0.10, -0.55, s) * 0.95)
        c = mix(c, EDGE, bump(t, 0.09, 0.045) * 0.8)
        c = mix(c, BACK, sstep(0.80, 1.0, t) * 0.7 * sstep(-0.5, 0.1, s))
        r = math.hypot((p.x - 0.200) / 0.045, (p.z + 0.030) / 0.030)
        c = mix(c, hexc("#f2603c"), sstep(1.0, 0.1, r) * 0.6 * sstep(0.2, 0.5, abs(math.cos(a))))
        return wash(c, p, EDGE, BACK, 9, 0.16)
    car.build(m.part("wet", "Head"), ccol)

    SEG = 6
    spine = [V(0.075, 0, 0.030), V(-0.06, 0, 0.060), V(-0.20, 0, 0.038), V(-0.315, 0, -0.045), V(-0.375, 0, -0.165)]

    def plate(t):
        return (t * SEG) % 1.0

    def adisp(t, a, p):
        f, s = plate(t), math.sin(a)
        return (0.020 * sstep(0.0, 0.20, f) * (0.55 + 0.45 * f) - 0.008) * sstep(-0.75, -0.1, s)
    ab = Loft(spine, curve([(0, 0.100), (0.12, 0.112), (0.4, 0.098), (0.75, 0.070), (1, 0.046)]), curve([(0, 0.122), (0.12, 0.138), (0.4, 0.118), (0.75, 0.082), (1, 0.052)]),
              disp=adisp, nt=108, na=40, cap0=False, rmod=lambda t, a: round_end(t, 0.0001, 0.04))

    def acol(t, a, p):
        f, s = plate(t), math.sin(a)
        c = mix(BODY, BACK, sstep(0.2, 1.0, s) * 0.8)
        c = mix(c, PALE, sstep(0.05, -0.55, s) * 0.9)
        c = mix(c, DARK, sstep(0.22, 0.0, f) * 0.75 * sstep(-0.7, 0.0, s))
        c = mix(c, EDGE, sstep(0.72, 0.95, f) * 0.72 * sstep(-0.7, 0.0, s))
        return wash(c, p, EDGE, BACK, 10, 0.14)
    ab.build(m.part("wet", ["Ab0", "Ab1", "Ab2", "Ab3"]), acol)

    for side, a in (("L", math.pi - 0.36), ("R", 0.36)):
        p, n = car.at(0.665, a)
        story_eye(m, "Head", f"Lid{side}", p - n * 0.016, n + V(0.30, 0, 0.0), 0.060, BODY, iris="#6a3318", low="#d98436")
    loft_smile(m, "Head", car, [(0.70, 0.55), (0.76, 0.80), (0.83, 0.98)], 0.90, 0.0058, 0.001, DARK)

    # The crest over its nose, with a few soft teeth.
    crest = m.part("wet", "Head")
    crest.shadow = 0.5
    pts = [car.at(0.42, math.pi / 2, -0.026)[0], car.at(0.62, math.pi / 2, -0.004)[0], V(0.375, 0, 0.086), V(0.485, 0, 0.092)]
    tube(crest, pts, lambda t: lerp(0.030, 0.007, t), segs=10, nt=24, colfn=lambda t, a, p: mix(BACK, DARK, t * 0.6))

    # Long antennae in one big sweep each, and two short feelers.
    ants, whips, wtips, abones = extra(m, "chitin", "s02", None), extra(m, "chitin", "s1", None), extra(m, "glow_amber", "s1", None), []
    for side, sy in (("L", -1), ("R", 1)):
        b = V(0.370, sy * 0.030, 0.030)
        pts = [b, b + V(0.115, sy * 0.03, 0.035), b + V(0.125, sy * 0.07, 0.170), b + V(-0.03, sy * 0.10, 0.275), b + V(-0.27, sy * 0.12, 0.275),
               b + V(-0.50, sy * 0.14, 0.205)]
        tube(ants, pts, lambda t: lerp(0.0135, 0.0050, t ** 0.7), segs=6, nt=40, colfn=lambda t, a, p: mix(BACK, EDGE, sstep(-0.3, 0.6, math.sin(t * 60)) * 0.7))
        far = [b, b + V(0.150, sy * 0.04, 0.050), b + V(0.150, sy * 0.10, 0.250), b + V(-0.08, sy * 0.13, 0.380), b + V(-0.42, sy * 0.15, 0.350),
               b + V(-0.80, sy * 0.17, 0.190)]
        tube(whips, far, lambda t: lerp(0.0185, 0.0080, t ** 0.7), segs=7, nt=46, colfn=lambda t, a, p: mix(BACK, EDGE, sstep(-0.3, 0.6, math.sin(t * 60)) * 0.8))
        sphere(wtips, far[-1], 0.020, color=LIGHT, segs=10, rings=7)
        tube(crest, [b, b + V(0.07, sy * 0.022, -0.012), b + V(0.125, sy * 0.04, 0.012)], lambda t: lerp(0.011, 0.004, t), segs=6, nt=10, color=BODY)
        last = "Head"
        for j in range(3):
            last = m.bone(f"Ant{side}{j}", pts[j * 2 - (j > 0)] if j else b, pts[min(5, j * 2 + 1)], last)
            abones.append(last)
    ants.bind = whips.bind = wtips.bind = abones

    # Legs: four a side, chubby; and paddles under the tail.
    legs, lb = m.part("chitin", None), []
    for i in range(4):
        for side, sy in (("L", -1), ("R", 1)):
            r = V(0.255 - i * 0.062, sy * 0.060, -0.085)
            k = r + V(0.032, sy * 0.034, -0.045)
            tip = k + V(-0.008 - i * 0.012, sy * 0.004, -0.085)
            tube(legs, [r, k, tip], lambda t: lerp(0.016, 0.0065, t), segs=7, nt=10, colfn=lambda t, a, p: mix(BODY, DARK, sstep(0.5, 1.0, t) * 0.8))
            lb.append(m.bone(f"Leg{side}{i}", r, tip, "Head"))
    legs.bind = lb
    pads = fins_of(m, ["Ab0", "Ab1", "Ab2"])
    for i in range(5):
        t = 0.10 + i * 0.145
        for a in (-math.pi / 2 - 0.55, -math.pi / 2 + 0.55):
            p, n = ab.at(t, a, -0.008)
            _, T, _, _ = ab.frame_at(t)
            sphere(pads, p + n * 0.030 - T * 0.012, 0.036, M=frame(p + n * 0.030, n, T), scale=(0.62, 0.26, 1.0), color=mix(PALE, BODY, 0.35), segs=10, rings=7)

    # The tail: five round paddles with a light at the end of each.
    end = ab.path(1.0)
    d0 = (ab.path(1.0) - ab.path(0.94)).normalized()
    fan, tips = fins_of(m, "Fan"), m.part("glow_amber", "Fan")
    up_ = V(-d0.z, 0, d0.x)
    for k, ang in enumerate((0.0, -0.55, 0.55, -1.10, 1.10)):
        d = (d0 * math.cos(ang) + up_ * math.sin(ang) + V(0, -0.10 * (k % 2) + 0.05, 0)).normalized()
        L = 0.185 - 0.020 * abs(ang)
        c = end + d * L * 0.50 + V(0, 0.012 * (k - 2), 0)
        sphere(fan, c, L * 0.58, M=frame(c, d, up_), scale=(0.42, 0.15, 1.0), segs=12, rings=10,
               colfn=lambda p, _, c=c, d=d, L=L: mix(BACK, EDGE, sstep(-0.3, 0.9, (p - c).dot(d) / (L * 0.6))))
        bead(tips, c + d * L * 0.36 + V(0, -0.012, 0), V(0, -1, 0), 0.016, LIGHT)

    # Plume tail: long feathers between the paddles.
    plume = extra(m, "membrane", "s2", "Fan")
    for k, ang in enumerate((-1.25, -0.80, -0.38, 0.0, 0.38, 0.80, 1.25)):
        d = (d0 * math.cos(ang) + up_ * math.sin(ang)).normalized()
        q = [end, end + d * 0.15, end + d * 0.27 + d0 * 0.03, end + d * 0.34 + d0 * 0.09]
        tube(plume, q, lambda t: 0.033 * math.sin(math.pi * (0.08 + 0.88 * t)) ** 0.7, segs=8, nt=18, flat=0.45,
             colfn=lambda t, a, p: mix(BACK, EDGE, sstep(0.2, 0.95, t)))

    # Lit windows (side lights), lit bands, or one big lantern at the tail.
    all_ab = ["Head", "Ab0", "Ab1", "Ab2", "Ab3"]
    band = extra(m, "glow_amber", "p1", all_ab)
    for k in range(1, SEG):
        arc(band, ab, (k + 0.80) / SEG, 1.15, -0.45, 0.0100, LIGHT)
    lamp = extra(m, "glow_amber", "p2", "Fan")
    sphere(lamp, end + d0 * 0.045, 0.055, color=LIGHT, segs=18, rings=12)
    glow = extra(m, "glow_amber", "p0", all_ab)
    for k in range(SEG):
        for a in (math.pi + 0.02, -0.02):
            p, n = ab.at((k + 0.55) / SEG, a)
            bead(glow, p, n, 0.0195 - 0.0014 * k, LIGHT)
    m.bone("Head", V(0.06, 0, 0.03), V(0.40, 0, 0.03))
    names = []
    for j in range(4):
        names.append(m.bone(f"Ab{j}", ab.path(j / 4), ab.path((j + 1) / 4), names[-1] if names else "Head"))
    m.bone("Fan", end, end + d0 * 0.16, "Ab3")

    def swim(ph, amp=0.15, bob=0.016, kick=0.30):
        pose = {"Head": ((0, 0.04 * math.sin(TAU * ph), 0), (0, 0, bob * math.sin(TAU * ph)))}
        for j in range(4):
            pose[f"Ab{j}"] = (0, amp * math.sin(TAU * ph - j * 0.6), 0)
        pose["Fan"] = (0, amp * 1.8 * math.sin(TAU * ph - 2.6), 0)
        for side, sy in (("L", -1), ("R", 1)):
            for j in range(3):
                pose[f"Ant{side}{j}"] = (0, 0.10 * math.sin(TAU * ph - j * 0.9 + (side == "R")), sy * 0.06 * math.sin(TAU * ph - j))
            for i in range(4):
                pose[f"Leg{side}{i}"] = (0, kick * math.sin(TAU * ph * 2 - i * 0.9 + (side == "R")), 0)
        return pose
    m.anim("Swim", lambda ph: blink(m, swim(ph), ph, ()), 32)
    m.anim("Idle", lambda ph: blink(m, swim(ph, 0.05, 0.018, 0.14), ph), 84)
    return m


# =============================================================================
# Cinder snail: a ribbed, coiled shell with fire in its seams, on a soft round
# snail with big eyes on stalks.
# =============================================================================
def snail():
    m = Model("snail", 1.0, ao_dist=0.07)
    ASH, SOOT, CREST, EMBER = hexc("#8a5f4a"), hexc("#3a2620"), hexc("#e0b48c"), hexc("#ff8a30")
    SKIN, BLUSH, SOLE = hexc("#f0c6a0"), hexc("#ee7a58"), hexc("#fff0dc")
    C = V(-0.085, 0, 0.268)
    TURNS, GROW = 2.6, 2.35
    b = math.log(GROW) / TAU
    END = -1.12 + TAU * 3       # where the mouth of the shell ends up: low, at the front
    RE = 0.197

    def growth(t):
        return math.exp(b * -TAU * TURNS * (1 - t))

    def spiral(t):
        phi = END - TAU * TURNS * (1 - t)
        r = RE * growth(t)
        # The inner turns stand out toward the camera, like the painted one.
        return C + V(math.cos(phi) * r, -0.115 * (1 - growth(t)) ** 1.6, math.sin(phi) * r)

    def rr(t):
        return 0.66 * RE * growth(t)
    RIBS = 10

    def rib(t):
        return abs(math.sin(math.pi * RIBS * TURNS * t))

    def disp(t, a, p):
        r, g = rr(t), rib(t)
        d = -0.30 * r * sstep(0.34, 0.0, g) + 0.09 * r * sstep(0.2, 1.0, g)
        d += 0.030 * r * math.cos(a * 5) ** 6
        return d + 0.16 * r * sstep(0.965, 0.99, t)
    lo = Loft(spiral, lambda t: rr(t) * 1.02, rr, disp=disp, up=V(0, 0, 1), nt=250, na=34)

    def scol(t, a, p):
        g = rib(t)
        c = mix(SOOT, ASH, sstep(0.15, 0.6, g))
        c = mix(c, CREST, sstep(0.62, 1.0, g) * 0.62)
        c = mix(c, scale_c(ASH, 0.8), clamp(-fbm(p, 16, 2) * 2) * 0.4)
        c = mix(c, CREST, bump(t, 0.982, 0.016) * 0.9)
        c = mix(c, SOOT, sstep(0.992, 1.0, t))
        return wash(c, p, CREST, SOOT, 9, 0.2)
    shell = extra(m, "shell", "s02", "Shell")
    lo.build(shell, scol)

    # Tall spire: a turret of seven turns, leaning back.
    AX, SU, H_, ST = V(-0.40, 0, 0.92).normalized(), V(0.92, 0, 0.40).normalized(), 0.46, 7.0

    def ss(t):
        return math.exp(-2.5 * (1 - t))

    def turret(t):
        s, phi = ss(t), TAU * ST * (t - 1) - 0.9
        return V(-0.050, 0, 0.095) + AX * (H_ * (1 - s)) + (SU * math.cos(phi) + V(0, math.sin(phi), 0)) * (0.100 * s)

    def tcol(t, a, p):
        g = abs(math.sin(math.pi * 9 * ST * t))
        c = mix(SOOT, ASH, sstep(0.10, 0.55, g))
        c = mix(c, CREST, sstep(0.6, 1.0, g) * 0.6)
        return wash(mix(c, CREST, bump(t, 0.985, 0.012) * 0.8), p, CREST, SOOT, 9, 0.2)
    sp = Loft(turret, lambda t: 0.106 * ss(t), lambda t: 0.106 * ss(t), up=AX, nt=230, na=18,
              disp=lambda t, a, p: 0.106 * ss(t) * (0.10 * abs(math.sin(math.pi * 9 * ST * t)) - 0.08))
    sp.build(extra(m, "shell", "s1", "Shell"), tcol)
    seam, studs = extra(m, "glow_ember", "s1p0", "Shell"), extra(m, "glow_ember", "s1p2", "Shell")

    def suture(t):
        q = turret(lerp(0.12, 0.985, t))
        s = ss(lerp(0.12, 0.985, t))
        out = q - (V(-0.050, 0, 0.095) + AX * (H_ * (1 - s)))
        return q + out * 0.62 - AX * (0.062 * s)
    tube(seam, [suture(i / 180) for i in range(181)], lambda t: 0.0085 * (0.35 + 0.65 * t), segs=5, nt=180, color=EMBER)
    for k in range(34):
        t = 0.30 + 0.67 * (k + 0.5) / 34
        out = (turret(t) - (V(-0.050, 0, 0.095) + AX * (H_ * (1 - ss(t))))).normalized()
        bead(studs, turret(t) + out * (0.106 * ss(t)), out, 0.017 * ss(t) + 0.004, EMBER)
    core = extra(m, "glow_ember", "s02p0", "Shell")
    Loft(spiral, lambda t: rr(t) * 0.86, lambda t: rr(t) * 0.845, nt=150, na=20, t0=0.30, t1=0.955).build(core, lambda t, a, p: EMBER)
    swirl = extra(m, "glow_ember", "s02p2", "Shell")
    flute = extra(m, "shell", "s2", "Shell")
    for k in range(5, 26):
        t = (k + 0.5) / (RIBS * TURNS)
        p, n = max((lo.at(t, a) for a in (0.0, math.pi)), key=lambda q: -q[1].y)
        bead(swirl, p, n, 0.105 * rr(t) + 0.004, EMBER)
        if 12 <= k < 25:
            _, T_, U_, _ = lo.frame_at(t)
            torus(flute, frame(lo.path(t), T_, U_), rr(t) * 1.16, rr(t) * 0.105, segs=30, rsegs=7, color=mix(CREST, SOLE, 0.55))

    # The snail: one soft body, a flat foot, a round head held up.
    bz = curve([(0, 0.040), (0.3, 0.068), (0.62, 0.082), (0.86, 0.098), (1, 0.080)])
    by = curve([(0, 0.055), (0.3, 0.125), (0.62, 0.118), (0.86, 0.100), (1, 0.080)])
    foot = Loft([V(-0.40, 0, -0.058), V(-0.20, 0, -0.045), V(0.08, 0, -0.035), V(0.26, 0, 0.000), V(0.375, 0, 0.065), V(0.455, 0, 0.098)], by, bz,
                power=2.15, rmod=lambda t, a: round_end(t, 0.18, 0.18) * lerp(1.0, 0.62, sstep(0.0, -0.8, math.sin(a)) * sstep(0.85, 0.6, t)),
                disp=lambda t, a, p: 0.009 * bump(math.sin(a), -0.35, 0.3) * math.sin(t * 62) * sstep(0.75, 0.5, t), nt=84, na=40)

    def fcol(t, a, p):
        s = math.sin(a)
        c = mix(SKIN, hexc("#cf8f6a"), sstep(0.2, 1.0, s) * 0.55 * sstep(0.85, 0.5, t))
        c = mix(c, SOLE, sstep(-0.2, -0.6, s) * 0.9)
        c = mix(c, hexc("#c9805a"), sstep(0.25, 0.10, cell(p, 26)) * sstep(0.0, 0.4, s) * 0.45 * sstep(0.95, 0.7, t))
        r = math.hypot((p.x - 0.372) / 0.034, (p.z - 0.052) / 0.026)
        c = mix(c, BLUSH, sstep(1.0, 0.1, r) * 0.65 * sstep(0.2, 0.5, abs(math.cos(a))))
        return wash(c, p, SOLE, hexc("#c9805a"), 10, 0.15)
    fb = ["Foot0", "Foot1", "Foot2", "Head"]
    foot.build(m.part("wet", fb), fcol)
    loft_smile(m, "Head", foot, [(0.885, 0.32), (0.915, 0.58), (0.945, 0.82)], 0.972, 0.0062, 0.001, hexc("#8a4630"))
    fl = extra(m, "glow_ember", "p1", fb)
    for k in range(7):
        for a in (math.pi + 0.08, -0.08):
            p, n = foot.at(0.13 + k * 0.095, a)
            bead(fl, p, n, 0.0165, EMBER)

    top = foot.at(0.90, math.pi / 2)[0]
    stalks = m.part("wet", ["StalkL", "StalkR", "Head"])
    for side, sy in (("L", -1), ("R", 1)):
        base = top + V(-0.005, sy * 0.045, -0.025)
        tip = base + V(0.040, sy * 0.045, 0.165)
        tube(stalks, [base, base + V(0.006, sy * 0.012, 0.080), tip], lambda t: lerp(0.026, 0.020, t), segs=10, nt=14,
             colfn=lambda t, a, p: mix(SKIN, SOLE, t * 0.4))
        m.bone(f"Stalk{side}", base, tip, "Head")
        story_eye(m, f"Stalk{side}", f"Lid{side}", tip + V(0.004, 0, 0.022), V(0.62, sy * 0.80, 0.02), 0.047, SKIN, iris="#5a2c18", low="#d07a34", ring=0.14)
        f0 = foot.at(0.965, math.pi / 2 + (-0.9 if sy > 0 else 0.9))[0]
        tube(stalks, [f0 - V(0.01, 0, 0.01), f0 + V(0.035, sy * 0.022, 0.018), f0 + V(0.050, sy * 0.032, 0.042)], lambda t: lerp(0.013, 0.010, t), segs=8, nt=8,
             color=mix(SKIN, SOLE, 0.3))

    m.bone("Foot0", V(-0.38, 0, -0.05), V(-0.10, 0, -0.04))
    m.bone("Foot1", V(-0.10, 0, -0.04), V(0.16, 0, -0.03), "Foot0")
    m.bone("Foot2", V(0.16, 0, -0.03), V(0.30, 0, 0.02), "Foot1")
    m.bone("Head", V(0.30, 0, 0.02), V(0.46, 0, 0.1), "Foot2")
    m.bone("Shell", V(-0.075, 0, 0.0), V(-0.075, 0, 0.3), "Foot1")

    def crawl(ph, amp=1.0):
        w = math.sin(TAU * ph)
        return {
            "Foot0": ((0, 0, 0), (0.012 * amp * w, 0, 0)),
            "Foot2": (0, -0.07 * amp * math.sin(TAU * ph - 1), 0),
            "Head": (0, -0.12 * amp * math.sin(TAU * ph - 1.6), 0.08 * amp * math.sin(TAU * ph)),
            "Shell": (0, 0.05 * amp * math.sin(TAU * ph + 0.5), 0.02 * amp * w),
            "StalkL": (0.10 * math.sin(TAU * ph + 0.3), 0.14 * math.sin(TAU * ph), 0),
            "StalkR": (-0.10 * math.sin(TAU * ph + 1.3), 0.14 * math.sin(TAU * ph + 0.9), 0),
        }
    m.anim("Crawl", lambda ph: blink(m, crawl(ph), ph, ((0.7, 0.07),)), 54)
    m.anim("Idle", lambda ph: blink(m, crawl(ph, 0.4), ph), 90)
    return m


# =============================================================================
# Kiln eel: a sooty eel with a big kind head, feathery gills, and embers that
# glow along its flank.
# =============================================================================
def eel():
    m = Model("eel", 1.0, ao_dist=0.06)
    BACK, SOOT, SIDE, BELLY, EMBER = (hexc(c) for c in ("#3e2c28", "#6a4a3e", "#a8704f", "#f6d0a4", "#ff9238"))
    FRILL, FTIP = hexc("#c2542c"), hexc("#ffb070")
    X0, X1 = -0.55, 0.43
    T = lambda x: (x - X0) / (X1 - X0)  # noqa: E731
    hz = curve([(X0, 0.010), (-0.46, 0.036), (-0.30, 0.056), (0.0, 0.068), (0.15, 0.074), (0.225, 0.100), (0.30, 0.116), (0.37, 0.104), (X1, 0.075)])
    hy = curve([(X0, 0.006), (-0.46, 0.022), (-0.30, 0.044), (0.0, 0.060), (0.15, 0.068), (0.225, 0.098), (0.30, 0.114), (0.37, 0.102), (X1, 0.075)])
    lo = Loft(lambda t: V(lerp(X0, X1, t), 0, 0.006 * sstep(0.7, 0.9, t)), lambda t: hy(lerp(X0, X1, t)), lambda t: hz(lerp(X0, X1, t)), power=2.1,
              rmod=lambda t, a: round_end(t, 0.02, 0.13), nt=150, na=40)

    def col(t, a, p):
        s, head = math.sin(a), sstep(0.13, 0.24, p.x)
        c = mix(SIDE, SOOT, sstep(-0.05, 0.40, s))
        c = mix(c, BACK, sstep(0.35, 0.95, s) * 0.85)
        c = mix(c, BELLY, sstep(-0.05, -0.55, s))
        c = mix(c, SIDE, head * sstep(0.95, 0.0, s) * sstep(-0.3, 0.1, s) * 0.55)
        # Soft bars down the flank, like cooled clay.
        c = mix(c, BACK, sstep(0.35, 0.9, math.sin(p.x * 52)) * sstep(-0.3, 0.2, s) * 0.45 * (1 - head))
        r = math.hypot((p.x - 0.268) / 0.040, (p.z + 0.012) / 0.026)
        c = mix(c, hexc("#ee7040"), sstep(1.0, 0.1, r) * 0.6 * sstep(0.2, 0.5, abs(math.cos(a))))
        return wash(c, p, BELLY, BACK, 10, 0.17)
    bones = [f"Spine{i}" for i in range(8)] + ["Head"]
    lo.build(m.part("wet", bones), col)
    for side, a in (("L", math.pi - 0.36), ("R", 0.36)):
        p, n = lo.at(T(0.330), a)
        story_eye(m, "Head", f"Lid{side}", p - n * 0.014, n + V(0.32, 0, 0.02), 0.049, SIDE, iris="#d98422", low="#ffc058", rim="#3a1a0a", pupil=36, edge=64)
    loft_smile(m, "Head", lo, [(T(0.300), 0.16), (T(0.335), 0.36), (T(0.375), 0.46), (T(0.408), 0.60)], T(0.424), 0.0062, 0.001, BACK)
    nose = spots(m, "Head")
    for a in (math.pi - 0.45, 0.45):
        p, n = lo.at(T(0.408), a)
        disc(nose, p, n, 0.0065, BACK)

    # Gills: three plumes a side, swept back.
    from linnea import petal
    for side, sy in (("L", -1), ("R", 1)):
        for k, (a0, ln, d) in enumerate(((1.05, 0.135, (-0.62, 0.34, 0.70)), (0.42, 0.140, (-0.82, 0.50, 0.28)), (-0.18, 0.115, (-0.84, 0.52, -0.16)))):
            root, _ = lo.at(T(0.205), a0 if sy > 0 else math.pi - a0)
            d = V(d[0], sy * d[1], d[2]).normalized()
            pts = [root - d * 0.02, root + d * ln * 0.5, root + d * ln + V(-0.016, 0, 0.010)]
            name = m.bone(f"Gill{side}{k}", root, pts[-1], "Head")
            tube(m.part("soft", name), pts, lambda t: lerp(0.0135, 0.0060, t), segs=8, nt=10, color=SOOT)
            fr = m.part("frill", name)
            fr.shadow = 0.25
            path, out = spline(pts), V(0.25, sy, 0.25)
            for i in range(9):
                t = 0.20 + i * 0.095
                along = (path(min(1, t + 0.02)) - path(t - 0.02)).normalized()
                face = (out - along * out.dot(along)).normalized()
                across = along.cross(face).normalized()
                for s2 in (-1, 1):
                    dv = (across * s2 * 0.82 + along * 0.62 + face * 0.12).normalized()
                    petal(fr, path(t) + across * s2 * 0.004, dv, face, 0.024 + 0.024 * math.sin(math.pi * t), 0.0095,
                          lambda u: mix(FRILL, FTIP, sstep(0.1, 1.0, u)), FTIP)
            sphere(fr, pts[-1], 0.009, color=FTIP, segs=8, rings=5)
            bmesh.ops.recalc_face_normals(fr.bm, faces=fr.bm.faces[:])

    # One ribbon fin round the tail, ember at the hem.
    rib = fins_of(m, bones)

    def ribbon(xa, xb, a, h):
        def F(u, v):
            u = clamp(u)
            r = lo.at(T(lerp(xa, xb, u)), a, -0.004)[0]
            hh = h * sstep(1.0, 0.80, u) * (0.55 + 0.45 * sstep(0.0, 0.25, u)) * (1 + 0.10 * math.sin(u * 46))
            return r + V(-0.020 * v, 0.005 * math.sin(u * 30) * v, math.copysign(hh * v, math.sin(a)))
        sheet(rib, F, 70, 5, lambda u, v: 0.012 * (1 - 0.5 * v), lambda u, v, p, s: mix(SOOT, FTIP if v > 0.75 else FRILL, sstep(0.2, 1.0, v) * 0.95))
    ribbon(X0 + 0.004, 0.13, math.pi / 2, 0.066)
    ribbon(X0 + 0.004, -0.06, -math.pi / 2, 0.052)
    # Sail crest: a tall one over the shoulders. Lantern tail: a coal on a stalk.
    rib = extra(m, "membrane", "s1", bones)
    ribbon(-0.34, 0.14, math.pi / 2, 0.165)
    tip_ = [V(X0 + 0.02, 0, 0), V(X0 - 0.045, 0, 0.020), V(X0 - 0.085, 0, 0.075)]
    tube(extra(m, "wet", "s2", "Spine7"), tip_, lambda t: lerp(0.017, 0.011, t), segs=8, nt=10, color=SOOT)
    sphere(extra(m, "glow_ember", "s2", "Spine7"), tip_[-1] + V(-0.008, 0, 0.034), 0.046, color=EMBER, segs=16, rings=11)

    # Embers: a line of coals down each side, biggest in the middle.
    spot = extra(m, "glow_ember", "p1", bones)
    for i in range(20):
        x = -0.44 + 0.62 * ((i * 0.618034) % 1.0)
        a = 0.75 * (((i * 0.754878) % 1.0) * 2 - 0.8)
        for aa in (a, math.pi - a):
            p, n = lo.at(T(x), aa)
            bead(spot, p, n, 0.0085 + 0.008 * ((i * 0.37) % 1.0), EMBER)
    band = extra(m, "glow_ember", "p2", bones)
    for k in range(8):
        arc(band, lo, T(-0.42 + k * 0.080), 1.25, -0.55, 0.0100, EMBER, bend=0.018)
    glow = extra(m, "glow_ember", "p0", bones)
    for k in range(11):
        x = -0.44 + k * 0.056
        for a in (math.pi - 0.12, 0.12):
            p, n = lo.at(T(x), a)
            r = 0.0165 * (0.62 + 0.38 * math.sin(math.pi * (k + 0.5) / 11))
            bead(glow, p, n, r if k % 2 else r * 0.62, EMBER)

    xs = [lerp(X0, 0.20, i / 8) for i in range(9)]
    m.bone("Head", V(0.20, 0, 0), V(X1, 0, 0))
    prev = "Head"
    for i in range(8):
        prev = m.bone(f"Spine{i}", V(xs[8 - i], 0, 0), V(xs[7 - i], 0, 0), prev)

    def swim(ph, amp=0.24, k_side=0.35, bob=0.01):
        pose = {}
        for i in range(8):
            k = (i + 1) / 8
            w = math.sin(TAU * ph - i * 0.72)
            pose[f"Spine{i}"] = (0, amp * (0.35 + 0.65 * k) * w, -k_side * amp * (0.3 + 0.7 * k) * w)
        pose["Head"] = ((0, -amp * 0.30 * math.sin(TAU * ph + 0.6), 0), (0, 0, bob * math.sin(TAU * ph)))
        for side, sy in (("L", -1), ("R", 1)):
            for k in range(3):
                w = math.sin(TAU * ph * 2 - k * 0.8 + (sy > 0) * 0.5)
                pose[f"Gill{side}{k}"] = (0, 0.13 * w, -sy * 0.12 * w)
        return pose
    m.anim("Swim", lambda ph: blink(m, swim(ph), ph, ()), 40)
    m.anim("Idle", lambda ph: blink(m, swim(ph, 0.13, 0.2, 0.014), ph), 84)
    return m


# =============================================================================
# Chime seahorse: honey and ivory, belly plates like the bars of a chime, a long
# trumpet nose and a pearl for a crown.
# =============================================================================
def horse():
    m = Model("horse", 1.0, ao_dist=0.06)
    HONEY, DEEP, PLATE, GOLD, PEARL = (hexc(c) for c in ("#f0ae5a", "#b8682e", "#fff0cc", "#e89a3c", "#fff3cc"))
    pts = [V(-0.075, 0, 0.300), V(-0.065, 0, 0.190), V(-0.015, 0, 0.070), V(0.010, 0, -0.055), V(-0.025, 0, -0.175), V(-0.070, 0, -0.280),
           V(-0.065, 0, -0.385), V(0.000, 0, -0.445), V(0.068, 0, -0.415), V(0.075, 0, -0.345), V(0.030, 0, -0.325)]
    deep = curve([(0, 0.074), (0.12, 0.092), (0.27, 0.132), (0.40, 0.128), (0.55, 0.082), (0.70, 0.050), (0.86, 0.032), (1, 0.016)])
    wide = curve([(0, 0.062), (0.12, 0.078), (0.27, 0.104), (0.40, 0.100), (0.55, 0.066), (0.70, 0.042), (0.86, 0.028), (1, 0.014)])
    RINGS = 17

    # up = +X: a = pi/2 is the belly, -pi/2 the back.
    def disp(t, a, p):
        f, s = (t * RINGS) % 1.0, math.sin(a)
        k = 1 - 0.75 * t
        d = 0.017 * k * (math.sin(math.pi * f) ** 0.6 - 0.45) * sstep(0.10, 0.35, s)
        d += 0.007 * k * (math.sin(math.pi * f) ** 0.7 - 0.5) * sstep(0.25, 0.0, s)
        d += 0.022 * k * bump(s, -1.0, 0.10) * bump(f, 0.5, 0.42)
        return d + 0.010 * k * bump(s, 0.24, 0.12)
    lo = Loft(pts, wide, deep, rmod=lambda t, a: round_end(t, 0.0001, 0.04), disp=disp, up=V(1, 0, 0), nt=170, na=40)

    def col(t, a, p):
        f, s = (t * RINGS) % 1.0, math.sin(a)
        crease = 1 - math.sin(math.pi * f) ** 0.5
        c = mix(HONEY, DEEP, sstep(-0.2, -1.0, s) * 0.60 + crease * 0.45)
        c = mix(c, hexc("#f8cc88"), sstep(0.5, 1.0, t) * 0.4)
        pl = mix(mix(PLATE, hexc("#ffdf9e"), 0.35 * (1 - f)), GOLD, crease * 0.9)
        c = mix(c, pl, sstep(0.24, 0.34, s) * sstep(1.0, 0.7, t))
        c = mix(c, DEEP, bump(s, 0.27, 0.06) * 0.55 * sstep(0.95, 0.6, t))
        return wash(c, p, PLATE, DEEP, 9, 0.16)
    trunk = ["Neck", "Trunk0", "Trunk1", "Tail0", "Tail1", "Tail2", "Tail3"]
    lo.build(m.part("skin", trunk), col)

    # Head: a round cheek running into the trumpet.
    HP = [V(-0.135, 0, 0.345), V(-0.055, 0, 0.372), V(0.040, 0, 0.352), V(0.145, 0, 0.312), V(0.245, 0, 0.285)]
    hz = curve([(0, 0.075), (0.18, 0.104), (0.34, 0.098), (0.50, 0.054), (0.66, 0.034), (0.88, 0.032), (0.97, 0.046), (1, 0.046)])
    hy = curve([(0, 0.065), (0.18, 0.094), (0.34, 0.088), (0.50, 0.048), (0.66, 0.031), (0.88, 0.030), (0.97, 0.043), (1, 0.043)])
    hd = Loft(HP, hy, hz, rmod=lambda t, a: round_end(t, 0.18, 0.0001), nt=80, na=36)
    tip = HP[-1]

    def hcol(t, a, p):
        s = math.sin(a)
        c = mix(HONEY, DEEP, sstep(0.5, 1.0, s) * 0.35 * sstep(0.5, 0.2, t))
        c = mix(c, PLATE, sstep(0.25, -0.5, s) * 0.75)
        c = mix(c, PLATE, sstep(0.45, 0.85, t) * 0.5)
        c = mix(c, GOLD, bump(t, 0.955, 0.04) * 0.6)
        r = math.hypot((p.x + 0.030) / 0.038, (p.z - 0.312) / 0.026)
        c = mix(c, hexc("#f07a58"), sstep(1.0, 0.1, r) * 0.65 * sstep(0.2, 0.5, abs(math.cos(a))))
        if t > 0.995:
            c = hexc("#6a3a22")
        return wash(c, p, PLATE, DEEP, 10, 0.14)

    def snout(p):
        w = sstep(0.045, 0.085, p.x)
        return {"Head": 1.0} if w <= 0 else {"Snout": 1.0} if w >= 1 else {"Head": 1 - w, "Snout": w}
    hd.build(m.part("skin", snout), hcol)
    ax = (HP[-1] - HP[-2]).normalized()
    torus(m.part("skin", "Snout"), frame(tip, ax), 0.036, 0.0125, segs=20, rsegs=8, color=PLATE)
    for side, a in (("L", math.pi - 0.16), ("R", 0.16)):
        p, n = hd.at(0.315, a)
        story_eye(m, "Head", f"Lid{side}", p - n * 0.014, n + V(0.24, 0, 0.0), 0.050, HONEY, iris="#5a3018", low="#c98238")

    # The crown: five petals round a pearl; knobs down the back of the neck.
    crown = m.part("skin", "Head")
    top, n = hd.at(0.16, math.pi / 2)
    for k in range(6):
        ang = TAU * k / 6
        d = V(math.cos(ang), math.sin(ang), 0)
        tube(crown, [top + d * 0.020 - n * 0.012, top + d * 0.036 + n * 0.022, top + d * 0.044 + n * 0.052], lambda t: lerp(0.0175, 0.0080, t), segs=8, nt=8,
             colfn=lambda t, a, p: mix(GOLD, PLATE, t))
    sphere(extra(m, "glow_pearl", "p0", "Head"), top + n * 0.040, 0.034, color=PEARL, segs=16, rings=10)
    sphere(extra(m, "shell", "p12", "Head"), top + n * 0.040, 0.030, color=PLATE, segs=16, rings=10)
    # Veil crown: three long ribbons streaming from it.
    veil = extra(m, "membrane", "s2", "Veil")
    for sy, ln in ((0.0, 1.0), (-1.0, 0.82), (1.0, 0.82)):
        mid = spline([top + V(-0.010, sy * 0.020, 0.010), top + V(-0.105, sy * 0.050, 0.030) * ln, top + V(-0.205, sy * 0.080, -0.070) * ln,
                      top + V(-0.235, sy * 0.090, -0.215) * ln, top + V(-0.300, sy * 0.100, -0.330) * ln])

        def F(u, v, mid=mid):
            c = mid(clamp(u))
            d = mid(min(1, clamp(u) + 0.02)) - mid(max(0, clamp(u) - 0.02))
            side = V(d.z, 0, -d.x).normalized()
            return c + side * (v - 0.5) * 0.105 * math.sin(math.pi * (0.10 + 0.84 * clamp(u))) ** 0.6 + V(0, 0.010 * math.sin(u * 14 + v * 2), 0)
        sheet(veil, F, 30, 6, lambda u, v: 0.010, lambda u, v, p, s: mix(GOLD, PLATE, 0.35 + 0.65 * abs(2 * v - 1)))
    m.bone("Veil", top, top + V(-0.20, 0, -0.10), "Head")

    fins = fins_of(m, "Dorsal")

    def fcol(rays):
        return lambda u, v, p, s: mix(mix(GOLD, PLATE, sstep(0.3, 1.0, v)), DEEP, (1 - abs(math.sin(u * math.pi * rays))) ** 4 * (1 - v * 0.7) * 0.6)
    r0, r1 = lo.at(0.24, -math.pi / 2, -0.006)[0], lo.at(0.47, -math.pi / 2, -0.006)[0]
    fin(fins, r0, r1, lambda u: r0.lerp(r1, u) + V(-0.135 * math.sin(math.pi * (0.20 + 0.72 * u)) ** 0.7, 0, 0.045 - 0.05 * u), thick=0.015, ribs=8, rib_h=0.4,
        colfn=fcol(8), nu=48, nv=8, ruffle=0.006)
    for side, sy in (("L", -1), ("R", 1)):
        a = 0.10 if sy > 0 else math.pi - 0.10
        q0, q1 = lo.at(0.085, a, 0.004)[0], lo.at(0.155, a, 0.004)[0]

        def out(u, q0=q0, q1=q1, sy=sy):
            return q0.lerp(q1, u) + V(-0.080 * math.sin(math.pi * (0.25 + 0.6 * u)), sy * 0.040, 0.020 - 0.055 * u)
        fin(fins_of(m, f"Pec{side}"), q0, q1, out, thick=0.011, normal=V(0, sy, 0), ribs=4, colfn=fcol(4), nu=20, nv=6)
        m.bone(f"Pec{side}", q0.lerp(q1, 0.5), q0.lerp(q1, 0.5) + V(-0.08, sy * 0.04, 0), "Neck")

    # Chime lights: a pearl on every other plate.
    lyre = extra(m, "glow_pearl", "p2", trunk)
    for f in ((lambda a: a), (lambda a: math.pi - a)):
        for a0, t0, t1 in ((0.20, 0.10, 0.62), (-0.32, 0.16, 0.50)):
            tube(lyre, [lo.at(lerp(t0, t1, i / 8), f(a0 + 0.10 * math.sin(math.pi * i / 8)))[0] for i in range(9)], lambda t: 0.0095 * math.sin(math.pi * (0.1 + 0.8 * t)) ** 0.5,
                 segs=6, nt=30, color=PEARL)
    glow = extra(m, "glow_pearl", "p1", trunk)
    for k in range(5):
        for a in (math.pi - 0.02, 0.02):
            p, n = lo.at((2.5 + k * 1.6) / RINGS, a)
            bead(glow, p, n, 0.0150 - 0.0012 * k, PEARL)

    at = lo.path
    m.bone("Neck", at(0.0), at(0.12))
    m.bone("Head", V(-0.09, 0, 0.33), V(0.05, 0, 0.345), "Neck")
    m.bone("Snout", V(0.045, 0, 0.350), HP[-1], "Head")
    for n_, a, b, par in (("Trunk0", 0.12, 0.28, "Neck"), ("Trunk1", 0.28, 0.45, "Trunk0"), ("Tail0", 0.45, 0.60, "Trunk1"), ("Tail1", 0.60, 0.75, "Tail0"),
                          ("Tail2", 0.75, 0.88, "Tail1"), ("Tail3", 0.88, 1.0, "Tail2")):
        m.bone(n_, at(a), at(b), par)
    m.bone("Dorsal", r0, r1, "Trunk0")

    def swim(ph, amp=1.0, blur=5):
        w = math.sin(TAU * ph)
        pose = {"Neck": ((0, 0.06 * amp * math.sin(TAU * ph + 0.4), 0), (0, 0, 0.024 * amp * w)),
                "Head": (0, -0.10 * amp * math.sin(TAU * ph + 1.0), 0),
                "Veil": (0, 0.14 * math.sin(TAU * ph - 0.6), 0.10 * math.sin(TAU * ph)),
                "Dorsal": (0, 0, 0.32 * math.sin(TAU * ph * blur)),
                "PecL": (0, 0, 0.40 * math.sin(TAU * ph * blur)), "PecR": (0, 0, -0.40 * math.sin(TAU * ph * blur))}
        for i, n_ in enumerate(("Trunk0", "Trunk1", "Tail0", "Tail1", "Tail2", "Tail3")):
            pose[n_] = (0, (0.03 if i < 2 else 0.13) * amp * math.sin(TAU * ph - 0.7 * i), 0)
        return pose
    m.anim("Swim", lambda ph: blink(m, swim(ph), ph, ((0.8, 0.07),)), 54)
    m.anim("Idle", lambda ph: blink(m, swim(ph, 0.6, 4), ph), 90)
    return m


REGISTRY = {"glowfin": glowfin, "puffcap": puffcap, "ray": ray, "crab": crab, "shrimp": shrimp, "snail": snail, "eel": eel, "horse": horse}
