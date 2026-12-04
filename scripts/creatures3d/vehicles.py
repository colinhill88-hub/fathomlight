"""
Ships (Colin, Dec 4, 2026: "the ufo and the ship need 3d models too. make sure the ship has all
the different stages covered. also, I want lights moving around the perimeter of the ufo").

  petrel_1..petrel_5  the Petrel on her launch platform (src/world/petrelView.ts), one model per
                      finished build stage, after the painted petrel_1..5 in src/art/landmarks/:
                        1 frame    the bare lattice cage, nose spire on top;
                        2 shield   heat tiles round the lower hull, four engine bells,
                                   the cage still open above;
                        3 life     the riveted mid hull, amber portholes, an empty heart window,
                                   an open lattice ring where the nose will go;
                        4 nav      the nose with its amber cupola, the spire, the brass
                                   star-telescope and three fins; dark glass in the heart window;
                        5 core     the Choir core turning behind the heart window (its colours
                                   are the Choir's own, which is why they are allowed here).
                      All five share one scale and one origin (the bells' feet at z = 0, the
                      nose spire's tip at z = 1), so the game can swap them in place.
  ufo                 the rare night-sky saucer (src/scene/skyLife.ts): pewter hull, brass rim
                      belt with amber portholes, a cream glass cupola, and a ring of chase
                      lights under the rim that runs round the perimeter (the Lights bone turns).

Axes as in kit.py: +Z up, -Y faces the camera. Every vehicle stands on its own vertical axis.
"""

import math

import bmesh

import kit
from kit import (TAU, V, Matrix, Model, Part, clamp, cyl, fbm, frame, hexc, lathe, lerp, mix, nz, rbox, scale_c,
                 sphere, torus, tube)

# Choir colours, only for the Petrel's core (see the note above).
kit.KINDS.setdefault("glow_choir_cyan", dict(rough=0.2, emit=hexc("#6ff3ff")))
kit.KINDS.setdefault("glow_choir_violet", dict(rough=0.2, emit=hexc("#b07cff")))
kit.KINDS.setdefault("glow_choir_rose", dict(rough=0.2, emit=hexc("#ff6ad5")))

GUN = hexc("#5c636c")
SLATE = hexc("#6b7489")
RUST = hexc("#8a5a3a")
BRASS = hexc("#c29b4a")
BRASS_D = hexc("#7a5a26")
TILE = hexc("#b45a3c")
TILE_L = hexc("#d48b5e")
TILE_D = hexc("#7e3524")
AMBER = hexc("#ffb347")
DARK = hexc("#12171b")
FRONT = -math.pi / 2  # the angle that faces the camera (-Y)


def brass_col(p):
    k = clamp(fbm(p, 18, 3) + 0.35)
    return mix(scale_c(BRASS, 0.72), BRASS, k)


def iron_col(p):
    """Weathered gunmetal with slate-blue and rust in it, like the painted Petrel."""
    c = mix(GUN, SLATE, clamp(fbm(p, 7, 3, (2, 5, 1)) * 1.6 + 0.4))
    c = mix(c, RUST, clamp(fbm(p, 11, 3, (9, 1, 4)) * 2.2 - 0.15) * 0.75)
    return mix(c, scale_c(c, 1.25), clamp(nz(p, 40) * 0.5 + 0.2) * 0.4)


def slab(part, M, pts, thick, colfn):
    """A flat plate: the outline pts [(x, z), ...] in M's XZ plane, thick along its Y."""
    bm = bmesh.new()
    a = [bm.verts.new(V(x, -thick / 2, z)) for x, z in pts]
    b = [bm.verts.new(V(x, thick / 2, z)) for x, z in pts]
    bm.faces.new(a)
    bm.faces.new(b[::-1])
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([a[i], b[i], b[j], a[j]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    part.merge(bm, M, colfn=colfn)
    bm.free()


def stick(part, a, b, r, segs=6, color=None, colfn=None):
    """A straight round bar from a to b."""
    d = b - a
    c = color if color is not None else (colfn(a.lerp(b, 0.5)) if colfn else (0.6, 0.6, 0.6))
    cyl(part, frame(a, d), r, d.length, segs=segs, color=c)


def dots(part, pts, r, color, segs=6):
    for p in pts:
        sphere(part, p, r, color=color, segs=segs, rings=4)


# =============================================================================
# The Petrel
# =============================================================================
Z_BASE = 0.10   # the hull's foot (the engine bells stand below it)
Z_TILE = 0.335  # the top of the heat tiles (stage 2)
Z_MID = 0.72    # the top of the mid hull (stage 3); the nose (stage 4) goes on here
Z_NOSE = 0.935  # the nose's point (the spire goes on above, to z = 1)
Z_HEART = 0.555  # the heart window, where the Choir core goes (stage 5)
Z_PORTS = 0.665


def hull_r(z):
    """The hull's radius at height z: a tapering tiled foot, a round body, a pointed nose."""
    if z <= Z_TILE:
        u = clamp((z - Z_BASE) / (Z_TILE - Z_BASE))
        return lerp(0.082, 0.124, math.sin(u * math.pi / 2))
    if z <= 0.60:
        u = (z - Z_TILE) / (0.60 - Z_TILE)
        return 0.124 + 0.004 * math.sin(u * math.pi)
    if z <= Z_MID:
        return 0.124 - 0.012 * ((z - 0.60) / (Z_MID - 0.60)) ** 2
    u = clamp((z - Z_MID) / (Z_NOSE - Z_MID))
    return 0.112 * (1 - u) ** 0.8


def zs(z0, z1, n):
    return [lerp(z0, z1, i / n) for i in range(n + 1)]


def hull_col(p, seams=True):
    c = iron_col(p)
    if seams:
        a = math.atan2(p.y, p.x)
        g = max(math.exp(-((math.sin(a * 6) * 7) ** 2)), math.exp(-((math.sin((p.z - 0.02) * math.pi / 0.065) * 5) ** 2)))
        c = mix(c, scale_c(c, 0.5), g * 0.8)
    return c


def wrapped(m, kind, bind, a0, z0, build, hard=True):
    """
    Geometry built flat (x across, y out of the hull, z up, about the origin), bent onto the hull
    around angle a0 at height z0, so wide fittings (the heart window) sit flush on its curve.
    """
    tmp = Part(m, kind)
    build(tmp)
    for v in tmp.bm.verts:
        x, y, z = v.co
        zz = z0 + z
        R = hull_r(zz)
        ang = a0 - x / max(1e-3, R)
        r = R + y
        v.co = V(math.cos(ang) * r, math.sin(ang) * r, zz)
    part = m.part(kind, bind, hard=hard)
    part.merge(tmp.bm)
    tmp.bm.free()
    return part


def band(m, z, r=0.0055, rivets=40, lift=0.002):
    """A brass hoop round the hull at z, studded with rivets."""
    b = m.part("brass", "Body")
    R = hull_r(z) + lift
    torus(b, frame(V(0, 0, z), V(0, 0, 1)), R, r, segs=72, rsegs=8, color=BRASS)
    pts = []
    for k in range(rivets):
        a = TAU * (k + 0.5) / rivets
        pts.append(V(math.cos(a) * (R + r * 0.85), math.sin(a) * (R + r * 0.85), z))
    dots(b, pts, r * 0.42, scale_c(BRASS, 1.15))


def lattice(m, z0, z1, n_long=12, bay=0.075, top_spire=False):
    """The bare frame: iron longerons on the hull's lines, iron hoops, brass cross-braces."""
    iron = m.part("iron", "Body")
    braces = m.part("brass", "Body")
    zt = min(z1, Z_NOSE - 0.012)
    for k in range(n_long):
        a = TAU * k / n_long
        pts = [V(math.cos(a) * hull_r(z), math.sin(a) * hull_r(z), z) for z in zs(z0, zt, 24)]
        tube(iron, pts, 0.0055, segs=6, colfn=lambda t, aa, p: iron_col(p))
    nb = max(1, round((z1 - z0) / bay))
    hoops = zs(z0, z1, nb)
    for z in hoops:
        if z > Z_NOSE - 0.03:
            continue
        torus(iron, frame(V(0, 0, z), V(0, 0, 1)), hull_r(z), 0.0055, segs=64, rsegs=6, color=iron_col(V(0, 0, z * 3)))
    for i in range(len(hoops) - 1):
        za, zb = hoops[i], hoops[i + 1]
        if za > Z_NOSE - 0.05:
            continue
        zb = min(zb, Z_NOSE - 0.03)
        for k in range(n_long):
            a0, a1 = TAU * k / n_long, TAU * (k + 1) / n_long
            ra, rb = hull_r(za), hull_r(zb)
            p00 = V(math.cos(a0) * ra, math.sin(a0) * ra, za)
            p10 = V(math.cos(a1) * ra, math.sin(a1) * ra, za)
            p01 = V(math.cos(a0) * rb, math.sin(a0) * rb, zb)
            p11 = V(math.cos(a1) * rb, math.sin(a1) * rb, zb)
            stick(braces, p00, p11, 0.0028, segs=5, color=brass_col(p00))
            stick(braces, p10, p01, 0.0028, segs=5, color=brass_col(p10))
            c = (p00 + p11 + p10 + p01) / 4
            xy = c.xy.length
            if xy > 1e-4:
                c = V(c.x * (1 + 0.004 / xy), c.y * (1 + 0.004 / xy), c.z)
            sphere(braces, c, 0.0055, color=scale_c(BRASS, 1.1), segs=6, rings=4)
    ring = m.part("brass", "Body")
    torus(ring, frame(V(0, 0, z0), V(0, 0, 1)), hull_r(z0) + 0.002, 0.007, segs=64, rsegs=8, color=BRASS)
    if top_spire:
        spire(m)


def spire(m):
    s = m.part("brass", "Body")
    stick(s, V(0, 0, Z_NOSE - 0.03), V(0, 0, 0.985), 0.0042, segs=8, color=BRASS)
    sphere(s, V(0, 0, 0.99), 0.0085, color=scale_c(BRASS, 1.15), segs=10, rings=6)
    torus(s, frame(V(0, 0, 0.955), V(0, 0, 1)), 0.008, 0.0028, segs=12, rsegs=6, color=BRASS_D)
    lathe(s, frame(V(0, 0, Z_NOSE - 0.03), V(0, 0, 1)), [(0, 0), (0.016, 0), (0.014, 0.012), (0.006, 0.03), (0, 0.032)], 12,
          color=BRASS)


def tiles(m):
    """Stage 2: overlapping terracotta heat tiles round the lower hull, like roof slates."""
    core = m.part("shell", "Body")
    prof = [(0, Z_BASE)] + [(hull_r(z) - 0.004, z) for z in zs(Z_BASE, Z_TILE, 16)] + [(0, Z_TILE)]
    lathe(core, frame(V(0, 0, 0), V(0, 0, 1)), prof, 48, color=TILE_D)
    t = m.part("shell", "Body", hard=True)
    row = 0
    z = Z_BASE + 0.016
    while z < Z_TILE - 0.006:
        R = hull_r(z)
        n = max(12, round(TAU * R / 0.032))
        for k in range(n):
            a = TAU * (k + (0.5 if row % 2 else 0.0)) / n
            out = V(math.cos(a), math.sin(a), 0)
            p = out * (R + 0.001) + V(0, 0, z)
            M = frame(p, out, V(0, 0, 1)) @ Matrix.Rotation(0.2 + 0.08 * nz(p, 37), 4, "Y")
            j = nz(p, 61) * 0.5 + 0.5
            col = mix(TILE, TILE_L, clamp(j * 1.8 - 0.45))
            col = mix(col, TILE_D, clamp(nz(p, 23, (4, 4, 4)) * 1.5) * 0.6)
            col = mix(col, hexc("#c9a070"), clamp(nz(p, 71, (8, 2, 5)) * 2 - 0.6) * 0.5)
            rbox(t, M, 0.037, TAU * R / n * 1.0, 0.006, bevel=0.002, segs=1, color=col)
        z += 0.029
        row += 1
    band(m, Z_BASE + 0.004, r=0.0065, rivets=30)
    band(m, Z_TILE, r=0.0065, rivets=44)
    bells(m)


def bells(m):
    """The engine bells under the hull, with feed pipes."""
    b = m.part("brass", "Body", hard=False)
    prof = [(0, 0.112), (0.015, 0.112), (0.016, 0.098), (0.019, 0.080), (0.025, 0.052), (0.031, 0.024),
            (0.035, 0.006), (0.0355, 0.0), (0.029, 0.002), (0.012, 0.026), (0, 0.03)]
    burn = m.part("glow_ember", "Body")
    # The big centre bell, and three round it (left, right, behind), as in the painting.
    for x, y, s in ((0, 0, 1.0), (0.064, 0.0, 0.9), (-0.064, 0.0, 0.9), (0, 0.064, 0.9)):
        M = Matrix.Translation(V(x, y, 0)) @ Matrix.Diagonal((s, s, s, 1))
        lathe(b, M, prof, 28, colfn=lambda p, k: scale_c(brass_col(p), 0.55) if k >= 8 else brass_col(p))
        sphere(burn, V(x, y, 0.024 * s), 0.016 * s, color=hexc("#ff9a4a"), segs=12, rings=6, scale=(1, 1, 0.35))
        torus(b, frame(V(x, y, 0.08 * s), V(0, 0, 1)), 0.019 * s, 0.003, segs=20, rsegs=6, color=BRASS_D)
    pipes = m.part("brass", "Body")
    for sx in (-1, 1):
        tube(pipes, [V(sx * 0.074, -0.02, Z_BASE + 0.01), V(sx * 0.095, -0.025, 0.08), V(sx * 0.085, -0.02, 0.05),
                     V(sx * 0.07, -0.01, 0.06)], 0.0045, segs=8, color=BRASS_D)


def mid_hull(m, heart):
    """Stage 3: the riveted mid hull (the air garden), its portholes, vents and the heart window."""
    h = m.part("iron", "Body")
    prof = [(0, Z_TILE)] + [(hull_r(z), z) for z in zs(Z_TILE, Z_MID, 40)] + [(0, Z_MID)]
    lathe(h, frame(V(0, 0, 0), V(0, 0, 1)), prof, 72, colfn=lambda p, k: hull_col(p))
    for z in (0.404, Z_MID - 0.002):
        band(m, z)
    # Portholes, all the way round.
    ports_b = m.part("brass", "Body", hard=True)
    ports_g = m.part("glow_amber", "Body")
    for k in range(10):
        a = FRONT + TAU * (k + 0.5) / 10
        out = V(math.cos(a), math.sin(a), 0)
        p = out * hull_r(Z_PORTS) + V(0, 0, Z_PORTS)
        M = frame(p, out, V(0, 0, 1))
        torus(ports_b, M @ Matrix.Translation(V(0, 0, 0.004)), 0.019, 0.0055, segs=24, rsegs=8, color=BRASS)
        cyl(ports_g, M @ Matrix.Translation(V(0, 0, -0.002)), 0.017, 0.0065, segs=20, color=AMBER)
        for d in (V(1, 0, 0), V(0, 1, 0)):
            stick(ports_b, (M @ (d * 0.018)) + out * 0.005, (M @ (d * -0.018)) + out * 0.005, 0.0016, segs=4, color=BRASS_D)
    # Vents on the flanks.
    for s in (-1, 1):
        def vent(part):
            rbox(part, Matrix.Translation(V(0, 0.002, 0)), 0.026, 0.006, 0.05, bevel=0.003, segs=1, color=BRASS)
            for i in range(5):
                rbox(part, Matrix.Translation(V(0, 0.0045, -0.018 + i * 0.009)), 0.019, 0.004, 0.0035, bevel=0.0008, segs=1,
                     color=DARK)
        wrapped(m, "brass", "Body", FRONT + s * 0.95, 0.48, vent)
    heart_window(m, heart)


def heart_window(m, heart):
    """The big round window at the front: open (stage 3), glazed (4), the Choir core behind it (5)."""
    def back(part):
        cyl(part, frame(V(0, 0.0005, 0), V(0, 1, 0)), 0.052, 0.004, segs=40, color=hexc("#0b1016") if heart != "open" else hexc("#050607"))
    wrapped(m, "rubber", "Body", FRONT, Z_HEART, back, hard=False)

    def bezel(part):
        torus(part, frame(V(0, 0.006, 0), V(0, 1, 0)), 0.057, 0.0085, segs=56, rsegs=10, color=BRASS)
        for ang in (0, math.pi / 2, math.pi, 1.5 * math.pi):
            d = V(math.cos(ang), 0, math.sin(ang))
            M = frame(d * 0.066 + V(0, 0.006, 0), V(0, 1, 0), V(0, 0, 1) if abs(d.z) < 0.5 else V(1, 0, 0))
            rbox(part, M, 0.02, 0.014, 0.008, bevel=0.002, segs=1, color=scale_c(BRASS, 0.9))
        for k in range(16):
            ang = TAU * (k + 0.5) / 16
            sphere(part, V(math.cos(ang) * 0.057, 0.0145, math.sin(ang) * 0.057), 0.0024, color=scale_c(BRASS, 1.15),
                   segs=6, rings=4)
    wrapped(m, "brass", "Body", FRONT, Z_HEART, bezel)
    if heart == "open":
        return

    def glass(part):
        lathe(part, frame(V(0, 0.003, 0), V(0, 1, 0)), [(0, 0), (0.051, 0), (0.046, 0.008), (0.032, 0.015), (0.014, 0.019), (0, 0.02)],
              32, color=hexc("#9aa8a8") if heart == "glass" else hexc("#b8c8d0"))
    wrapped(m, "glass", "Body", FRONT, Z_HEART, glass, hard=False)
    if heart != "core":
        return
    # The Choir core: two rings of light on a gyroscope, and a bright seed between them.
    c = V(0, -(hull_r(Z_HEART) + 0.0095), Z_HEART)
    m.bone("Core", c, c + V(0, -0.03, 0), "Body")
    cyan = m.part("glow_choir_cyan", "Core")
    torus(cyan, frame(c, V(0, -0.5, 0.86)), 0.031, 0.0042, segs=40, rsegs=8, color=hexc("#6ff3ff"))
    violet = m.part("glow_choir_violet", "Core")
    torus(violet, frame(c, V(0.86, -0.5, 0)), 0.024, 0.0038, segs=36, rsegs=8, color=hexc("#b07cff"))
    rose = m.part("glow_choir_rose", "Core")
    sphere(rose, c, 0.0085, color=hexc("#ff6ad5"), segs=12, rings=8)


def nose(m):
    """Stage 4: the nose cone with its amber cupola, the spire, the star-telescope and the fins."""
    n = m.part("iron", "Body")
    prof = [(0, Z_MID)] + [(hull_r(z), z) for z in zs(Z_MID, Z_NOSE, 30)] + [(0, Z_NOSE)]
    lathe(n, frame(V(0, 0, 0), V(0, 0, 1)), prof, 72, colfn=lambda p, k: hull_col(p))
    spire(m)
    # The cupola: an amber-lit glass dome on the nose's front, ribbed in brass.
    zc = 0.84
    R = hull_r(zc)
    slope = (hull_r(zc + 0.005) - hull_r(zc - 0.005)) / 0.01
    nrm = V(0, -1, -slope).normalized()
    p = V(0, -R, zc)
    M = frame(p - nrm * 0.006, nrm, V(1, 0, 0))
    glow = m.part("glow_amber", "Body")
    lathe(glow, M, [(0, 0), (0.03, 0), (0.028, 0.012), (0.02, 0.022), (0.01, 0.027), (0, 0.028)], 24, color=AMBER)
    rib = m.part("brass", "Body", hard=True)
    torus(rib, M, 0.031, 0.0045, segs=28, rsegs=8, color=BRASS)
    for i in range(3):
        ang = (i - 1) * 0.5
        arc = [M @ V(math.cos(t) * 0.029 * math.cos(ang), math.cos(t) * 0.029 * math.sin(ang), math.sin(t) * 0.03)
               for t in [math.pi * j / 10 for j in range(11)]]
        tube(rib, arc, 0.0022, segs=5, color=BRASS)
    band(m, 0.80, r=0.005, rivets=30)
    # The brass star-telescope on the left shoulder.
    tel = m.part("brass", "Body", hard=True)
    base = V(-hull_r(0.775) + 0.004, -0.01, 0.775)
    stick(tel, base, base + V(-0.03, 0, 0.035), 0.0055, segs=10, color=BRASS_D)
    torus(tel, frame(base + V(-0.012, -0.008, 0.012), V(0, 1, 0)), 0.014, 0.0035, segs=20, rsegs=6, color=BRASS)
    piv = base + V(-0.03, 0, 0.037)
    sphere(tel, piv, 0.008, color=BRASS, segs=10, rings=6)
    d = V(-0.86, -0.12, 0.42).normalized()
    cyl(tel, frame(piv - d * 0.03, d), 0.0085, 0.085, segs=16, color=BRASS, bevel=0.0015)
    cyl(tel, frame(piv + d * 0.045, d), 0.0115, 0.028, segs=16, color=scale_c(BRASS, 1.1), bevel=0.002)
    cyl(tel, frame(piv - d * 0.042, d), 0.0055, 0.014, segs=12, color=BRASS_D)
    lens = m.part("glass", "Body")
    sphere(lens, piv + d * 0.073, 0.009, color=hexc("#9fd6c8"), segs=12, rings=6, scale=(1, 1, 0.4),
           M=frame(piv + d * 0.073, d))
    # Three fins: left, right and behind.
    fins = m.part("iron", "Body", hard=True)
    outline = [(0.104, 0.315), (0.132, 0.25), (0.155, 0.18), (0.168, 0.11), (0.172, 0.028), (0.162, 0.04),
               (0.145, 0.068), (0.122, 0.092), (0.096, 0.115), (0.078, 0.15), (0.08, 0.22)]
    edge = m.part("brass", "Body")
    for a in (0.0, math.pi, math.pi / 2):
        M = Matrix.Rotation(a, 4, "Z")
        slab(fins, M, outline, 0.011, iron_col)
        pts = [M @ V(x, 0, z) for x, z in outline[:6]]
        tube(edge, pts, 0.0042, segs=6, color=BRASS_D)


def petrel(stage):
    def build():
        m = Model(f"petrel_{stage}", 1.0, ao_dist=0.05)
        m.bone("Body", V(0, 0, 0), V(0, 0, 1))
        if stage == 1:
            lattice(m, Z_BASE, Z_NOSE, top_spire=True)
            # No bells yet: the cage stands in the cradle on a ring of struts.
            st = m.part("iron", "Body")
            torus(st, frame(V(0, 0, 0.006), V(0, 0, 1)), 0.07, 0.006, segs=48, rsegs=6, color=iron_col(V(0, 0, 0)))
            for k in range(8):
                a = TAU * (k + 0.5) / 8
                stick(st, V(math.cos(a) * 0.07, math.sin(a) * 0.07, 0.006),
                      V(math.cos(a) * hull_r(Z_BASE), math.sin(a) * hull_r(Z_BASE), Z_BASE), 0.005, colfn=iron_col)
        elif stage == 2:
            tiles(m)
            lattice(m, Z_TILE, Z_NOSE)
        else:
            tiles(m)
            mid_hull(m, {3: "open", 4: "glass"}.get(stage, "core"))
            if stage == 3:
                lattice(m, Z_MID, 0.80)
            else:
                nose(m)
        if stage == 5:
            m.anim("Idle", lambda ph: {"Core": (0, TAU * ph, 0)}, 120)
        else:
            m.anim("Idle", lambda ph: {}, 12)
        return m
    return build


# =============================================================================
# The UFO
# =============================================================================
U_RIM = 0.5


def pewter(p):
    a = math.atan2(p.y, p.x)
    c = mix(hexc("#b9b6a6"), hexc("#d8d4c0"), clamp(fbm(p, 6, 3) + 0.5))
    c = mix(c, hexc("#9a6a42"), clamp(fbm(p, 9, 3, (5, 2, 7)) * 2.4 - 0.35) * 0.7)
    g = math.exp(-((math.sin(a * 8) * 9) ** 2))
    return mix(c, scale_c(c, 0.6), g * 0.7)


def ufo():
    m = Model("ufo", 1.0, ao_dist=0.04)
    m.bone("Body", V(0, 0, -0.1), V(0, 0, 0.3))
    m.bone("Lights", V(0, 0, -0.06), V(0, 0, -0.16), "Body")
    # Hull: a shallow dish below the rim, a low dome above it.
    hull = m.part("steel", "Body")
    prof = [(0, -0.152), (0.12, -0.15), (0.22, -0.142), (0.31, -0.122), (0.39, -0.092), (0.45, -0.062),
            (0.485, -0.036), (0.49, -0.03), (0.49, 0.046), (0.475, 0.056), (0.43, 0.088), (0.36, 0.122),
            (0.28, 0.148), (0.21, 0.162), (0.2, 0.163), (0, 0.163)]
    lathe(hull, frame(V(0, 0, 0), V(0, 0, 1)), prof, 96, colfn=lambda p, k: pewter(p))
    # The brass belt round the rim, and its rivets.
    belt = m.part("brass", "Body", hard=True)
    lathe(belt, frame(V(0, 0, 0), V(0, 0, 1)), [(0, -0.032), (0.5, -0.032), (0.504, -0.026), (0.504, 0.040), (0.5, 0.046), (0, 0.046)], 128,
          colfn=lambda p, k: brass_col(p))
    for z in (-0.024, 0.038):
        dots(belt, [V(math.cos(a) * 0.505, math.sin(a) * 0.505, z) for a in [TAU * k / 96 for k in range(96)]], 0.0035,
             scale_c(BRASS, 1.15))
    torus(belt, frame(V(0, 0, 0.163), V(0, 0, 1)), 0.2, 0.012, segs=48, rsegs=8, color=BRASS)
    # Amber portholes on the belt, with brass scrollwork between.
    ports = m.part("glow_amber", "Body")
    orn = m.part("brass", "Body", hard=True)
    n = 12
    for k in range(n):
        a = TAU * k / n
        out = V(math.cos(a), math.sin(a), 0)
        M = frame(out * 0.503 + V(0, 0, 0.007), out, V(0, 0, 1))
        cyl(ports, M @ Matrix.Translation(V(0, 0, -0.004)), 0.024, 0.008, segs=20, color=AMBER)
        torus(orn, M @ Matrix.Translation(V(0, 0, 0.004)), 0.027, 0.0065, segs=24, rsegs=8, color=BRASS)
        a2 = a + TAU / n / 2
        out2 = V(math.cos(a2), math.sin(a2), 0)
        M2 = frame(out2 * 0.505 + V(0, 0, 0.007), out2, V(0, 0, 1)) @ Matrix.Rotation(math.pi / 4, 4, "Z")
        rbox(orn, M2, 0.026, 0.026, 0.006, bevel=0.003, segs=1, color=scale_c(BRASS, 0.95))
        sphere(orn, M2 @ V(0, 0, 0.005), 0.006, color=scale_c(BRASS, 1.15), segs=8, rings=4)
    # The cupola: cream glass with brass ribs and a finial.
    cup = m.part("eye", "Body")
    cp = [(0, 0.16), (0.168, 0.16), (0.166, 0.2), (0.158, 0.24), (0.14, 0.275), (0.11, 0.302), (0.07, 0.318), (0.03, 0.325), (0, 0.326)]
    lathe(cup, frame(V(0, 0, 0), V(0, 0, 1)), cp, 48,
          colfn=lambda p, k: mix(hexc("#dfe6cf"), hexc("#fff1c8"), clamp(1 - p.z / 0.33) * 0.6))
    ribs = m.part("brass", "Body")
    for k in range(10):
        a = TAU * k / 10
        pts = [V(math.cos(a) * (r + 0.003), math.sin(a) * (r + 0.003), z) for r, z in cp[1:-1]]
        tube(ribs, pts, 0.0042, segs=6, color=BRASS)
    torus(ribs, frame(V(0, 0, 0.24), V(0, 0, 1)), 0.161, 0.0045, segs=48, rsegs=6, color=BRASS)
    lathe(ribs, frame(V(0, 0, 0.322), V(0, 0, 1)), [(0, 0), (0.035, 0), (0.03, 0.01), (0.012, 0.016), (0.012, 0.03), (0, 0.03)], 20,
          colfn=lambda p, k: brass_col(p))
    sphere(ribs, V(0, 0, 0.365), 0.018, color=scale_c(BRASS, 1.1), segs=14, rings=8)
    # A warm glow under the belly.
    belly = m.part("glow_gold", "Body")
    lathe(belly, frame(V(0, 0, -0.156), V(0, 0, 1)), [(0, -0.012), (0.07, -0.006), (0.085, 0.0), (0, 0.006)], 32, color=hexc("#ffe08a"))
    torus(belt, frame(V(0, 0, -0.152), V(0, 0, 1)), 0.088, 0.008, segs=40, rsegs=6, color=BRASS_D)
    # Chase lights under the rim, on the Lights bone: they run round the perimeter.
    kinds = ("glow_gold", "glow_red", "glow_pearl")
    cols = (hexc("#ffd860"), hexc("#ff4a2a"), hexc("#fff4d8"))
    parts = [m.part(k, "Lights") for k in kinds]
    sockets = m.part("brass", "Lights", hard=True)
    nl = 24
    for k in range(nl):
        a = TAU * k / nl
        out = V(math.cos(a), math.sin(a), 0)
        p = out * 0.468 + V(0, 0, -0.058)
        nrm = (out + V(0, 0, -0.8)).normalized()
        sphere(parts[k % 3], p + nrm * 0.008, 0.0175, color=cols[k % 3], segs=12, rings=8)
        torus(sockets, frame(p, nrm), 0.0165, 0.0038, segs=14, rsegs=5, color=BRASS_D)

    def fly(ph):
        return {
            "Lights": (0, 0, TAU * 0.25 * ph),
            "Body": (0.035 * math.sin(TAU * ph), 0.03 * math.sin(TAU * ph * 2 + 1), 0),
        }
    # One 2 s loop: the lights run a quarter of the way round (two repeats of their three-colour
    # pattern, so the loop is seamless): a full lap every 8 s.
    m.anim("Fly", fly, 60)
    return m


REGISTRY = {"ufo": ufo, **{f"petrel_{s}": petrel(s) for s in range(1, 6)}}
