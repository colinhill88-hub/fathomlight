"""
Linnea, the axolotl guide (Colin's daughter's idea and name), in 3D.

Second model (P37, Dec 24, 2026). Colin liked her painting better than the first
one, so this one is built round that painting (src/art/creatures/linnea.webp): a
big egg of a head, a large amber eye with a lid and catchlights, a real lip line
with a cream jaw under it, rosy cheeks, a plump body, chubby hands and thick
feathery gills. Coral, peach and cream; never hot pink, and never the Choir's
cyan, violet or magenta.

About 1 unit long, head along +X. The skin is one mesh of rings along X whose
columns follow the lip line, so the Jaw bone opens a clean mouth. Lids are
domes that turn over the eyes. Tail0 carries the whole tail: the game scales it
(world/linnea.ts tailShape), so everything behind TAIL_X must hang on it.
Clips: Idle, Swim, Walk and Talk.
"""

import math

import bmesh
from mathutils import Matrix

from kit import (TAU, V, Model, bump, cell, clamp, fbm, frame, hexc, lathe, lerp, mix, scale_c, sheet, sphere,
                 spline, sstep, torus, tube)

BACK = hexc("#d9795f")
SKIN = hexc("#efa585")
LIGHT = hexc("#f8c7a2")
BELLY = hexc("#fff2dc")
DEEP = hexc("#b9594a")
FIN = hexc("#eda98c")
FIN_EDGE = hexc("#fbdcc4")
RACHIS = hexc("#c4553f")
FRILL = hexc("#dc6549")
FRILL_TIP = hexc("#f7ab88")
BLUSH = hexc("#e8705c")
FRECKLE = hexc("#c98148")
MOUTH = hexc("#5e2220")
IRIS = hexc("#9a5423")
IRIS_LOW = hexc("#dc8a3a")
IRIS_RIM = hexc("#40210f")
PUPIL = hexc("#140b0a")

X0, X1 = -0.50, 0.475
CAP0, CAP1 = -0.44, 0.375      # where the round ends begin
POLE = -0.032                  # height of the tip of her snout
CORNER = 0.292                 # where the smile ends, below and behind the eye
TAIL_X = -0.14
EYE = (0.346, 0.044, 0.0385)   # x, height, radius


def curve(pairs):
    """A smooth monotone curve through (x, value) pairs, without steps."""
    xs = [p[0] for p in pairs]
    ys = [p[1] for p in pairs]
    n = len(xs)
    d = [(ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) for i in range(n - 1)]
    m = [d[0]] + [0.0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]) for i in range(1, n - 1)] + [d[-1]]

    def f(x):
        if x <= xs[0]:
            return ys[0]
        if x >= xs[-1]:
            return ys[-1]
        i = next(k for k in range(n - 1) if x <= xs[k + 1])
        h = xs[i + 1] - xs[i]
        t = (x - xs[i]) / h
        return ((1 + 2 * t) * (1 - t) ** 2 * ys[i] + t * (1 - t) ** 2 * h * m[i]
                + t * t * (3 - 2 * t) * ys[i + 1] + t * t * (t - 1) * h * m[i + 1])
    return f


TOP = curve([(-0.50, 0.026), (-0.40, 0.034), (-0.28, 0.048), (-0.16, 0.074), (-0.04, 0.098), (0.06, 0.102),
             (0.135, 0.098), (0.20, 0.118), (0.262, 0.134), (0.32, 0.130), (0.375, 0.106), (0.475, 0.07)])
BOT = curve([(-0.50, -0.006), (-0.40, -0.018), (-0.28, -0.042), (-0.16, -0.086), (-0.04, -0.126), (0.05, -0.128),
             (0.135, -0.106), (0.20, -0.108), (0.262, -0.118), (0.32, -0.116), (0.375, -0.104), (0.475, -0.08)])
WIDE = curve([(-0.50, 0.011), (-0.40, 0.018), (-0.28, 0.038), (-0.16, 0.070), (-0.04, 0.104), (0.05, 0.107),
              (0.135, 0.097), (0.20, 0.124), (0.262, 0.143), (0.32, 0.143), (0.375, 0.130), (0.475, 0.10)])
MID = curve([(-0.50, 0.010), (-0.28, 0.003), (-0.04, -0.012), (0.135, -0.006), (0.262, -0.004), (0.375, -0.008), (0.475, POLE)])
# The smile: in from the snout, down, and up again at the corner.
SMILE = curve([(0.27, -0.012), (CORNER, -0.018), (0.315, -0.037), (0.35, -0.050), (0.395, -0.052), (0.44, -0.042), (X1, POLE)])


def section(x):
    """top, bottom, half width, widest height, and how square the ring is."""
    top, bot, w, mid = TOP(x), BOT(x), WIDE(x), MID(x)
    if x > CAP1:
        u = (x - CAP1) / (X1 - CAP1)
        k = math.sqrt(max(0.0, 1 - u ** 2.15))
        w *= k
        top = POLE + (top - POLE) * k ** 1.15
        bot = POLE + (bot - POLE) * k
        mid = lerp(mid, POLE, u * u)
    elif x < CAP0:
        u = (CAP0 - x) / (CAP0 - X0)
        k = math.sqrt(max(0.0, 1 - u * u))
        w *= k
        top = mid + (top - mid) * k
        bot = mid + (bot - mid) * k
    return top, bot, w, mid, lerp(2.0, 2.2, sstep(0.14, 0.24, x))


def skin_at(x, a):
    """A point on her skin: a = 0 is the far side (+Y), a quarter turn the top."""
    top, bot, w, mid, pw = section(x)
    e = 2.0 / pw
    ca, sa = math.cos(a), math.sin(a)
    y = math.copysign(abs(ca) ** e, ca) * w
    h = (top - mid) if sa > 0 else (mid - bot)
    return V(x, y, mid + math.copysign(abs(sa) ** e, sa) * h)


def normal_at(x, a):
    h = 1e-3
    n = (skin_at(x + h, a) - skin_at(x - h, a)).cross(skin_at(x, a + h) - skin_at(x, a - h))
    n.normalize()
    out = skin_at(x, a) - V(x, 0, section(x)[3])
    return n if n.dot(out) >= 0 else -n


def angle_for(x, z):
    """How far round the ring (from level, up is positive) a height is."""
    top, bot, _, mid, pw = section(x)
    h = (top - mid) if z > mid else (mid - bot)
    s = clamp(abs(z - mid) / max(1e-6, h), 0.0, 0.999) ** (pw / 2)
    return math.copysign(math.asin(s), z - mid)


def lip(x):
    """The lip line's angle; behind the smile it runs on along the flank, unseen."""
    a = angle_for(max(x, CORNER), SMILE(max(x, CORNER)))
    return lerp(-0.25, a, sstep(0.10, CORNER, x))


CHAIN = (("Tail2", -0.38, 0.045), ("Tail1", -0.26, 0.045), ("Tail0", TAIL_X, 0.03), ("Hips", 0.0, 0.07), ("Chest", 0.165, 0.04))


def spine(x):
    """Which bones carry the skin at x."""
    out, left = {}, 1.0
    for name, edge, soft in CHAIN:
        w = left * (1 - sstep(edge - soft, edge + soft, x))
        if w > 1e-3:
            out[name] = w
        left -= w
    if left > 1e-3:
        out["Head"] = left
    return out


def skin_bind(p):
    out = spine(p.x)
    if p.x > CORNER:
        z = SMILE(p.x)
        j = sstep(CORNER, CORNER + 0.055, p.x) * sstep(z + 0.0016, z - 0.0016, p.z)
        if j > 1e-3 and "Head" in out:
            out["Jaw"] = out["Head"] * j
            out["Head"] *= 1 - j
    top = sorted(out.items(), key=lambda q: -q[1])[:4]
    s = sum(w for _, w in top)
    return {n: w / s for n, w in top}


def linnea():
    m = Model("linnea", 1.0, ao_dist=0.06)

    # ---- Skin: rings along X; on each side the columns gather at the lip line.
    HW = 0.040
    low = [-1.0, -0.86, -0.72, -0.58, -0.45, -0.33, -0.22, -0.13, -0.06]
    high = [0.045, 0.10, 0.17, 0.25, 0.34, 0.43, 0.52, 0.61, 0.70, 0.79, 0.88, 0.95]

    def columns(x):
        """Angles from the belly up one side to the top, with the lip's three in the middle."""
        a = lip(x)
        down = [lerp(a - HW, -math.pi / 2, -v) for v in low]
        up = [lerp(a + HW, math.pi / 2, v) for v in high]
        return down + [a - HW, a, a + HW] + up

    n_low = len(low)
    kinds = [None] * n_low + ["under", "line", "over"] + [None] * len(high)

    def shade(x, a, p, kind):
        top, bot, _, mid, _ = section(x)
        s = clamp((p.z - mid) / ((top - mid) if p.z > mid else (mid - bot)), -1, 1)
        headk = sstep(0.17, 0.27, x)
        side = abs(math.cos(a))
        c = mix(SKIN, BACK, sstep(0.15, 1.0, s) * lerp(0.75, 0.35, headk))
        # The painted head: lighter over the brow and snout, deep coral at the back of it.
        c = mix(c, LIGHT, headk * sstep(0.27, 0.40, x) * sstep(-0.2, 0.5, s) * 0.55)
        c = mix(c, DEEP, bump(x, 0.165, 0.055) * lerp(0.62, 0.30, sstep(-0.2, -0.9, s)))
        # Cream belly, soft along the body; on her face it ends at the lip.
        c = mix(c, BELLY, sstep(0.0, -0.75, s) * (1 - headk) * 0.95)
        if headk > 0:
            z = SMILE(max(x, CORNER))
            edge = lerp(0.030, 0.002, sstep(0.25, 0.31, x))
            c = mix(c, BELLY, headk * sstep(z + edge * 0.2, z - edge, p.z) * sstep(0.18, 0.30, x))
        # Rosy cheeks, just behind the corner of the smile.
        r = math.hypot((x - 0.278) / 0.042, (p.z - 0.006) / 0.027)
        c = mix(c, BLUSH, sstep(1.0, 0.1, r) * sstep(0.3, 0.7, side) * 0.62)
        # Gold freckles over the crown and back, and the wash of a brush.
        if s > 0.3 and -0.12 < x < 0.33:
            c = mix(c, FRECKLE, sstep(0.27, 0.15, cell(p, 34)) * sstep(0.3, 0.6, s) * 0.55)
        w = fbm(p, 11, 3)
        c = mix(c, LIGHT if w > 0 else DEEP, min(0.16, abs(w) * 0.32))
        # Folds down her flanks.
        fold = (1 - abs(math.sin((x + 0.12) * math.pi * 24))) ** 5 * bump(x, 0.0, 0.13) * sstep(0.35, 0.8, side)
        c = mix(c, BACK, fold * 0.35)
        c = mix(c, FIN_EDGE, sstep(-0.30, -0.5, x) * 0.4)
        if kind == "line":
            c = mix(c, MOUTH, sstep(CORNER - 0.004, CORNER + 0.004, x))
        return c

    def relief(x, a, p, kind):
        d = 0.0012 * fbm(p, 24, 2)
        side = abs(math.cos(a))
        d -= 0.0022 * (1 - abs(math.sin((x + 0.12) * math.pi * 24))) ** 5 * bump(x, 0.0, 0.13) * sstep(0.35, 0.8, side)
        on = sstep(CORNER - 0.006, CORNER + 0.01, x) * sstep(X1, X1 - 0.03, x)
        if kind == "line":
            d -= 0.006 * on
        # A full upper lip, and a cheek pushed up by the smile.
        da = a if math.cos(a) >= 0 else math.pi - a
        d += 0.0030 * bump(da, lip(x) + 0.10, 0.12) * on
        d += 0.0050 * bump(x, CORNER - 0.014, 0.034) * bump(p.z, -0.006, 0.030)
        return d

    stations = [X0 + (CAP0 - X0) * (1 - math.cos(math.pi / 2 * i / 7)) for i in range(1, 7)]
    stations += [lerp(CAP0, 0.13, i / 46) for i in range(47)]
    stations += [lerp(0.13, CAP1, i / 40) for i in range(1, 41)]
    stations += [CAP1 + (X1 - CAP1) * math.sin(math.pi / 2 * i / 18) for i in range(1, 18)]
    skin = m.part("skin", skin_bind)
    rings = []
    for x in stations:
        half = columns(x)
        full = [(a, k) for a, k in zip(half, kinds)]
        full.append((math.pi / 2, None))
        full += [(math.pi - a, k) for a, k in reversed(list(zip(half, kinds))[1:])]
        row = []
        for a, k in full:
            p = skin_at(x, a)
            c = shade(x, a, p, k)
            row.append(skin.vert(p + normal_at(x, a) * relief(x, a, p, k), c))
        rings.append(row)
    for r0, r1 in zip(rings, rings[1:]):
        for j in range(len(r0)):
            j2 = (j + 1) % len(r0)
            skin.face([r0[j], r0[j2], r1[j2], r1[j]])
    tail_end = skin.vert(V(X0, 0, section(X0 + 1e-5)[3]), FIN_EDGE)
    n = len(rings[0])
    for j in range(n):
        skin.face([tail_end, rings[0][(j + 1) % n], rings[0][j]])
    # The tip of her snout is two tips, one for each lip, with the dark of her mouth between them.
    last = rings[-1]
    ru, rl, ro = n_low, n_low + 1, n_low + 2
    lo_, ll, lu = n - ro, n - rl, n - ru
    upper = skin.vert(V(X1, 0, POLE + 0.0022), LIGHT)
    inner = skin.vert(V(X1 - 0.006, 0, POLE), MOUTH)
    lower = skin.vert(V(X1 - 0.001, 0, POLE - 0.0022), BELLY)
    for j in range(ro, lo_):
        skin.face([last[j], last[j + 1], upper])
    for j in list(range(lu, n)) + list(range(0, ru)):
        skin.face([last[j], last[(j + 1) % n], lower])
    for a_, b_, tip in ((ru, rl, lower), (ll, lu, lower)):
        skin.face([last[a_], last[b_], inner, tip] if a_ == ru else [last[a_], last[b_], tip, inner])
    for a_, b_ in ((rl, ro), (lo_, ll)):
        skin.face([last[a_], last[b_], upper, inner] if a_ == rl else [last[a_], last[b_], inner, upper])

    # ---- Eyes: a big amber ball, a soft rim, two catchlights and a lid that turns over it.
    lids = {}
    for side, sy in (("L", -1), ("R", 1)):
        ex, ez, er = EYE
        a = angle_for(ex, ez)
        a = a if sy > 0 else math.pi - a
        p, n = skin_at(ex, a), normal_at(ex, a)
        look = (n + V(0.42, 0, 0.02)).normalized()
        c = p - n * er * 0.30
        up = (V(0, 0, 1) - look * look.z).normalized()

        def ball(q, k, c=c, look=look, up=up):
            d = (q - c).normalized()
            ang = math.degrees(math.acos(clamp(d.dot(look), -1, 1)))
            if ang < 37:
                return PUPIL
            if ang < 60:
                u = (ang - 37) / 23
                col = mix(IRIS, IRIS_LOW, sstep(0.25, -0.6, d.dot(up)) * 0.9)
                return mix(scale_c(col, 0.72), col, sstep(0.0, 0.35, u))
            return mix(IRIS, IRIS_RIM, sstep(58, 66, ang))
        rr = 18
        prof = [(math.sin(math.pi * i / rr) * er, -math.cos(math.pi * i / rr) * er) for i in range(rr + 1)]
        lathe(m.part("eye", "Head"), frame(c, look), prof, 26, colfn=ball)
        rim = m.part("skin", "Head")
        rim.shadow = 0.6
        torus(rim, frame(c + look * er * 0.30, look), er * 0.985, er * 0.17, segs=30, rsegs=8, color=mix(LIGHT, SKIN, 0.6))
        ahead = (V(1, 0, 0) - look * look.x).normalized()
        for da, du, r in ((0.10, 0.42, 0.235), (0.34, -0.36, 0.11)):
            d = (look + up * du + ahead * da).normalized()
            sphere(m.part("glint", "Head"), c + d * er * 0.985, er * r, color=(1, 0.985, 0.95), segs=12, rings=6,
                   M=frame(c + d * er * 0.985, d), scale=(1, 1, 0.22))
        # The lid: a dome whose middle points up and back into the head until she blinks.
        rest = (up * math.sin(math.radians(134)) + look * math.cos(math.radians(134))).normalized()
        dome = [(er * 1.075 * math.sin(math.radians(w)), er * 1.075 * math.cos(math.radians(w))) for w in (90, 84, 74, 60, 45, 30, 15, 0)]
        lid = m.part("skin", f"Lid{side}")
        lid.shadow = 0.0
        lathe(lid, frame(c, rest), dome, 30, color=mix(SKIN, BACK, 0.25))
        # A small nostril, painted on.
        na = angle_for(0.444, 0.004)
        na = na if sy > 0 else math.pi - na
        q, qn = skin_at(0.444, na), normal_at(0.444, na)
        dot = m.part("frill", "Head")
        dot.shadow = 0.0
        sphere(dot, q, 0.0052, color=mix(DEEP, MOUTH, 0.35), segs=10, rings=6, M=frame(q, qn, V(0.8, 0, 0.35)), scale=(1.25, 0.7, 0.22))
        m.bone(f"Lid{side}", c, c + look * er, "Head")
        lids[side] = rest.cross(look).normalized()

    # ---- Gills: three thick plumes a side, sweeping up and back.
    def petal(part, base, d, face, ln, w, shadeof):
        side = d.cross(face).normalized()
        rows = []
        for u, k in ((0.0, 0.55), (0.35, 1.0), (0.75, 0.9), (1.0, 0.42)):
            q = base + d * ln * u - face * ln * 0.22 * u * u
            col = shadeof(u)
            rows.append([part.vert(q + side * w * k, col), part.vert(q + face * w * 0.45 * k, mix(col, FRILL_TIP, 0.2)),
                         part.vert(q - side * w * k, col), part.vert(q - face * w * 0.45 * k, scale_c(col, 0.85))])
        for r0, r1 in zip(rows, rows[1:]):
            for j in range(4):
                part.face([r0[j], r0[(j + 1) % 4], r1[(j + 1) % 4], r1[j]])
        part.face(rows[0][::-1])
        part.face(rows[-1])

    plumes = ((1.12, 0.205, (-0.52, 0.30, 0.80)), (0.56, 0.200, (-0.76, 0.52, 0.42)), (0.02, 0.160, (-0.80, 0.62, 0.00)))
    for side, sy in (("L", -1), ("R", 1)):
        for k, (a0, ln, (dx, dy, dz)) in enumerate(plumes):
            a = a0 if sy > 0 else math.pi - a0
            root = skin_at(0.176, a)
            d = V(dx, sy * dy, dz).normalized()
            pts = [root - d * 0.02, root + d * ln * 0.35, root + d * ln * 0.72 + V(-0.008, 0, 0.010), root + d * ln + V(-0.030, 0, 0.022)]
            path = spline(pts)
            b0, b1 = f"Gill{side}{k}", f"Gill{side}{k}t"
            knee = root + d * ln * 0.5

            def hold(p, root=root, d=d, ln=ln, b0=b0, b1=b1):
                w = sstep(0.38, 0.62, (p - root).dot(d) / ln)
                return {b0: 1 - w, b1: w} if 0 < w < 1 else {b1 if w >= 1 else b0: 1.0}
            tube(m.part("soft", hold), pts, lambda t: lerp(0.0155, 0.0065, t), segs=9, nt=12,
                 colfn=lambda t, aa, pp: mix(DEEP, RACHIS, sstep(0.0, 0.3, t)))
            out = V(0.25, sy * 1.0, 0.25)
            fr = m.part("frill", hold)
            fr.shadow = 0.25
            for i in range(14):
                t = 0.12 + i * 0.065
                q, q2 = path(t), path(min(1, t + 0.02))
                along = (q2 - path(t - 0.02)).normalized()
                face = (out - along * out.dot(along)).normalized()
                across = along.cross(face).normalized()
                size = (0.030 + 0.034 * math.sin(math.pi * min(1, t * 1.05))) * (0.88 if k == 2 else 1.0)
                for s2 in (-1, 1):
                    wob = 0.10 * math.sin(i * 2.4 + s2 + k)
                    dv = (across * s2 * 0.86 + along * (0.55 + wob)).normalized()
                    petal(fr, q + across * s2 * 0.005, dv, face, size, 0.0118,
                          lambda u, t=t: mix(FRILL, FRILL_TIP, clamp(sstep(0.15, 1.0, u) * 0.85 + 0.12 * t)))
                    # A second, shorter row lies over the first and hides the stalk.
                    dv = (across * s2 * 0.45 + face * 0.30 + along * 0.85).normalized()
                    petal(fr, q + face * 0.007 + across * s2 * 0.003, dv, face, size * 0.74, 0.0105,
                          lambda u, t=t: mix(scale_c(FRILL, 1.04), FRILL_TIP, clamp(sstep(0.1, 1.0, u) + 0.1 * t)))
            sphere(fr, pts[-1], 0.0085, color=FRILL_TIP, segs=8, rings=5)
            bmesh.ops.recalc_face_normals(fr.bm, faces=fr.bm.faces[:])
            m.bone(b0, root, knee, "Head")
            m.bone(b1, knee, pts[-1], b0)

    # ---- Legs: short and chubby, four fingers in front and five toes behind.
    def leg(name, x, sy, parent, elbow, wrist, r0, r1, n_toes, toe):
        a = -0.62 if sy > 0 else math.pi + 0.62
        root, n = skin_at(x, a), normal_at(x, a)
        p0 = root - n * 0.020
        p1 = root + V(elbow[0], sy * elbow[1], elbow[2])
        p2 = p1 + V(wrist[0], sy * wrist[1], wrist[2])
        la, lb = f"{name}a", f"{name}b"
        col = lambda u, aa, pp: mix(SKIN, LIGHT, 0.15 + 0.6 * u)  # noqa: E731
        # One soft shape from the shoulder to the palm, with the wrist a little narrower.
        thick = curve([(0, r0), (0.45, lerp(r0, r1, 0.7)), (0.72, r1 * 0.92), (0.88, r1 * 1.06), (1.0, r1 * 0.98)])
        palm = p2 + V(0.020, 0, -0.005)
        tube(m.part("skin", [la, lb]), [p0, p1, p2, palm],
             lambda u: thick(u) * (math.sqrt(max(0.0, 1 - ((u - 0.88) / 0.12) ** 2)) if u > 0.88 else 1.0), segs=14, nt=22, colfn=col)
        hand = m.part("skin", lb)
        hand.shadow = 0.55
        for i in range(n_toes):
            f = i / (n_toes - 1)
            phi = lerp(-0.75, 1.0, f)
            dv = V(math.cos(phi), sy * math.sin(phi) * 0.85, -0.28).normalized()
            base = p2 + V(0.008, 0, -0.005) + dv * r1 * 0.45
            ln = toe * (0.82 + 0.18 * math.sin(math.pi * f))
            tube(hand, [base, base + dv * ln], lambda u: lerp(0.0088, 0.0066, u), segs=9, nt=4, color=mix(LIGHT, SKIN, 0.25))
            sphere(hand, base + dv * ln, 0.0067, color=mix(LIGHT, BELLY, 0.4), segs=9, rings=6)
        m.bone(la, root, p1, parent)
        m.bone(lb, p1, p2, la)

    for side, sy in (("L", -1), ("R", 1)):
        leg(f"LegF{side}", 0.115, sy, "Chest", (0.004, 0.034, -0.040), (0.030, 0.006, -0.036), 0.030, 0.0185, 4, 0.030)
        leg(f"LegH{side}", -0.085, sy, "Hips", (-0.018, 0.036, -0.034), (0.026, 0.008, -0.040), 0.032, 0.0195, 5, 0.031)

    # ---- The fin: one soft ribbon from the middle of her back, round the tail and under it.
    def fin_root(u):
        if u < 0.56:
            x = lerp(0.03, X0 + 0.02, u / 0.56)
            return V(x, 0, section(x)[0] - 0.004), V(-0.10, 0, 1)
        if u > 0.70:
            x = lerp(X0 + 0.02, -0.165, (u - 0.70) / 0.30)
            return V(x, 0, section(x)[1] + 0.004), V(-0.10, 0, -1)
        w = (u - 0.56) / 0.14
        t, b = section(X0 + 0.02)[0] - 0.004, section(X0 + 0.02)[1] + 0.004
        ang = lerp(math.pi / 2, -math.pi / 2, w)
        return V(X0 + 0.02 - 0.012 * math.cos(ang), 0, lerp(t, b, w)), V(-math.cos(ang) - 0.10 * abs(math.sin(ang)), 0, math.sin(ang))

    tall = curve([(0, 0.0), (0.10, 0.020), (0.28, 0.050), (0.44, 0.068), (0.56, 0.062), (0.63, 0.060), (0.70, 0.052), (0.84, 0.040), (1.0, 0.0)])

    def F(u, v):
        r, d = fin_root(clamp(u))
        h = tall(clamp(u)) * (1 + 0.05 * math.sin(u * 40))
        return r + d.normalized() * h * v + V(-0.012 * v, 0.006 * math.sin(u * 26) * v * v, 0)

    def fcol(u, v, p, s):
        c = mix(FIN, FIN_EDGE, sstep(0.15, 1.0, v) * 0.9)
        return mix(c, BACK, (1 - abs(math.sin(u * math.pi * 26))) ** 6 * (1 - v) * 0.45)
    sheet(m.part("membrane", lambda p: spine(p.x)), F, 84, 5, lambda u, v: 0.0075 * (1 - 0.6 * v), fcol)

    # ---- Rig.
    m.bone("Chest", V(0.0, 0, 0), V(0.16, 0, 0))
    m.bone("Head", V(0.16, 0, 0), V(X1, 0, 0), "Chest")
    m.bone("Jaw", V(0.265, 0, -0.030), V(X1 - 0.02, 0, -0.05), "Head")
    m.bone("Hips", V(0.0, 0, 0), V(TAIL_X, 0, 0), "Chest")
    m.bone("Tail0", V(TAIL_X, 0, 0), V(-0.26, 0, 0), "Hips")
    m.bone("Tail1", V(-0.26, 0, 0), V(-0.38, 0, 0), "Tail0")
    m.bone("Tail2", V(-0.38, 0, 0), V(X0, 0, 0), "Tail1")

    # ---- Movement.
    def face(pose, ph, blinks, mouth=0.0):
        shut = max([0.0] + [bump(((ph - b + 0.5) % 1.0), 0.5, w) for b, w in blinks])
        for side in ("L", "R"):
            pose[f"Lid{side}"] = {"aa": (lids[side], math.radians(118) * shut)}
        pose["Jaw"] = (0, mouth, 0)
        return pose

    def gills(pose, ph, flutter=0.12, fan=0.0, speed=2):
        for side, sy in (("L", -1), ("R", 1)):
            for k in range(3):
                q = TAU * ph * speed + k * 1.3 + (0.6 if sy > 0 else 0.0)
                w, w2 = math.sin(q), math.sin(q - 1.1)
                pose[f"Gill{side}{k}"] = (0, flutter * w + fan * 0.3, -sy * (fan * 0.35 + flutter * 0.4 * w))
                pose[f"Gill{side}{k}t"] = (0, flutter * 1.5 * w2 + fan * 0.18, -sy * flutter * 0.5 * w2)
        return pose

    def tail(pose, ph, amp, lag=0.85):
        for i, b in enumerate(("Hips", "Tail0", "Tail1", "Tail2")):
            k = (i + 1) / 4
            w = math.sin(TAU * ph - i * lag)
            pose[b] = (0, amp * (0.25 + 0.75 * k) * w, -0.5 * amp * (0.25 + 0.75 * k) * w)
        return pose

    def legs(pose, ph, swing, tuck=0.0, lift=0.18):
        for side, sy in (("L", -1), ("R", 1)):
            for front, off in ((True, 0.0), (False, 0.5)):
                q = TAU * ph + off * TAU + (0.5 * TAU if sy > 0 else 0.0)
                w = math.sin(q)
                nm = f"Leg{'F' if front else 'H'}{side}"
                pose[f"{nm}a"] = (sy * lift * max(0.0, math.cos(q)) * (1 - tuck), 0, -sy * swing * w * (1 - tuck) - sy * tuck)
                pose[f"{nm}b"] = (0, 0.25 * swing * math.cos(q) * (1 - tuck) - 0.5 * tuck, 0)
        return pose

    def idle(ph):
        pose = {"Chest": ((0, 0.025 * math.sin(TAU * ph * 2), 0), (0, 0, 0.007 * math.sin(TAU * ph * 2)))}
        pose["Head"] = (0.05 * math.sin(TAU * ph), -0.05 * math.sin(TAU * ph * 2 + 0.5), 0.05 * math.sin(TAU * ph))
        tail(pose, ph * 3, 0.09)
        legs(pose, ph * 3, 0.14, lift=0.08)
        gills(pose, ph, 0.10, speed=5)
        return face(pose, ph, ((0.27, 0.034), (0.74, 0.034), (0.80, 0.034)))

    def swim(ph):
        q = ph * 2
        pose = {"Chest": ((0, -0.05 * math.sin(TAU * q + 0.9), 0.04 * math.sin(TAU * q + 0.9)), (0, 0, 0.006 * math.sin(TAU * q)))}
        pose["Head"] = (0, 0.06 * math.sin(TAU * q + 1.5), -0.04 * math.sin(TAU * q + 1.5))
        tail(pose, q, 0.34)
        legs(pose, q, 0.0, tuck=1.0)
        gills(pose, ph, 0.08, fan=-0.25, speed=2)
        return face(pose, ph, ((0.6, 0.05),))

    def walk(ph):
        q = ph * 2
        pose = {"Chest": ((0, 0, 0.05 * math.sin(TAU * q)), (0, 0, 0.005 * math.sin(TAU * q * 2)))}
        pose["Head"] = (0, -0.03 * math.sin(TAU * q * 2), -0.04 * math.sin(TAU * q))
        tail(pose, q, 0.15)
        legs(pose, q, 0.55)
        gills(pose, ph, 0.12, speed=4)
        return face(pose, ph, ((0.45, 0.042),))

    def talk(ph):
        q = ph * 2
        pose = {"Chest": ((0, 0.03 * math.sin(TAU * q), 0), (0, 0, 0.012 * math.sin(TAU * q)))}
        pose["Head"] = (0.07 * math.sin(TAU * ph), -0.08 * math.sin(TAU * q * 2) - 0.05, 0.04 * math.sin(TAU * ph))
        tail(pose, q, 0.11)
        legs(pose, q, 0.18, lift=0.10)
        gills(pose, ph, 0.16, fan=0.5, speed=4)
        said = max(0.0, math.sin(TAU * ph * 7)) * (0.55 + 0.45 * math.sin(TAU * ph * 2 + 0.7))
        return face(pose, ph, ((0.52, 0.045),), mouth=0.24 * said + 0.02)

    m.anim("Idle", idle, 120)
    m.anim("Swim", swim, 72)
    m.anim("Walk", walk, 96)
    m.anim("Talk", talk, 72)
    return m


REGISTRY = {"linnea": linnea}
