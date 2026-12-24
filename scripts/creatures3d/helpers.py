"""
The machines Kestrel wins over (src/game/helpers.ts): the wreck's rust tick,
spider tick and weld drone (robots.py), mended. Kestrel's yellow paint over the
old iron, polished brass, and warm amber eyes instead of red. The tick gets a
bristle roller for the Grand Tank's glass (after the scrubber bots of Colin's
Unity version), the spider a brass carrying rack. The Hull Keeper (robots.py keeper) comes
home the same way, with cream bands and a brass work lamp. Same bones and moves.
"""

import math

import robots
from kit import TAU, V, Matrix, clamp, cyl, fbm, frame, hexc, mix, rbox, rust, scale_c, torus, tube

YELLOW = hexc("#d9a02c")
CREAM = hexc("#e8dcc0")
BRISTLE = hexc("#e9e2cf")
AMBER = hexc("#ffb347")


def paint(p, amount=0.55):
    """Worn yellow enamel: brighter on broad panels, iron showing where it is chipped."""
    c = mix(scale_c(YELLOW, 0.82), YELLOW, clamp(fbm(p, 5, 3) + 0.6))
    if amount < 0.55:  # legs, struts and joints stay dark metal
        return mix(hexc("#4a4d4c"), hexc("#6d706c"), clamp(fbm(p, 12, 2) + 0.4))
    chip = clamp(fbm(p, 17, 3, (2.0, 5.0, 1.0)) * 3.2 - 0.9)
    return mix(c, rust(p, amount=0.35), chip)


def mended(build, name):
    """Run one of the wreck machines' builders with the mended paint."""
    old = robots.iron_col, robots.RED, robots.HOT
    robots.iron_col, robots.RED, robots.HOT = paint, AMBER, AMBER
    try:
        m = build()
    finally:
        robots.iron_col, robots.RED, robots.HOT = old
    m.name = name
    for p in m.parts:
        if p.kind == "glow_red":
            p.kind = "glow_amber"
    return m


def stripe(m, x, r, z):
    """A cream band round the shell, like the ones on KS-1."""
    b = m.part("steel", "Body", hard=True)
    torus(b, frame(V(x, 0, z), V(1, 0, 0)), r, 0.012, segs=40, rsegs=8, color=CREAM)


def tick():
    # tick() keeps its colours as defaults, so its eye is passed in.
    m = mended(lambda: robots.tick("helper_tick", eyes=((AMBER, 0.055),)), "helper_tick")
    # The bristle roller, held out ahead on two arms.
    c = V(0.56, 0, 0.13)
    half = 0.24
    arms = m.part("brass", "Head", hard=True)
    for sy in (-1, 1):
        tube(arms, [V(0.30, sy * 0.13, 0.26), V(0.44, sy * 0.25, 0.25), V(c.x, sy * (half + 0.03), c.z)], 0.016, segs=8,
             color=robots.BRASS)
        cyl(arms, frame(V(c.x, sy * (half + 0.045) - 0.012, c.z), V(0, 1, 0)), 0.034, 0.024, segs=14, color=robots.BRASS)
    core = m.part("rubber", "Brush", hard=True)
    cyl(core, frame(V(c.x, -half, c.z), V(0, 1, 0)), 0.045, half * 2, segs=16, color=hexc("#3b4a46"))
    tufts = m.part("rubber", "Brush", hard=True)
    for i in range(9):
        y = -half + (i + 0.5) * half * 2 / 9
        for k in range(10):
            a = TAU * (k + 0.5 * (i % 2)) / 10
            d = V(math.cos(a), 0, math.sin(a))
            M = frame(V(c.x, y, c.z) + d * 0.068, d, V(0, 1, 0))
            col = BRISTLE if (k + i) % 3 else hexc("#c9b98f")
            rbox(tufts, M, 0.03, 0.03, 0.062, bevel=0.004, segs=1, color=col)
    m.bone("Brush", c, c + V(0, 0.1, 0), "Head")
    spins = {"Walk": 2, "Idle": 0, "Tell": 4, "Lunge": 2}
    m.anims = [(n, fr, _spin(fn, spins.get(n, 0))) for n, fr, fn in m.anims]
    return m


def _spin(fn, turns):
    def pose(ph):
        out = dict(fn(ph))
        out["Brush"] = (0, TAU * turns * ph, 0)
        return out
    return pose


def spider():
    m = mended(lambda: robots.tick("helper_spider", n_legs=8, leg_k=1.45, eyes=((AMBER, 0.045), (AMBER, 0.03)), body_k=0.82, abdomen=True),
               "helper_spider")
    # A brass rack on its back, with a canvas-wrapped load strapped in.
    rack = m.part("brass", "Body", hard=True)
    z = 0.47
    for sy in (-1, 1):
        tube(rack, [V(-0.24, sy * 0.14, z), V(0.16, sy * 0.14, z)], 0.012, segs=8, color=robots.BRASS)
        tube(rack, [V(-0.24, sy * 0.15, z + 0.13), V(0.16, sy * 0.15, z + 0.13)], 0.010, segs=8, color=robots.BRASS)
        for x in (-0.24, -0.04, 0.16):
            tube(rack, [V(x, sy * 0.13, z - 0.05), V(x, sy * 0.15, z + 0.13)], 0.010, segs=6, color=robots.BRASS)
    for x in (-0.24, 0.16):
        tube(rack, [V(x, -0.15, z + 0.13), V(x, 0.15, z + 0.13)], 0.010, segs=8, color=robots.BRASS)
    load = m.part("rubber", "Body", hard=True)
    rbox(load, Matrix.Translation(V(-0.04, 0, z + 0.075)), 0.34, 0.24, 0.13, bevel=0.03, segs=3,
         colfn=lambda p: mix(hexc("#8d7a56"), hexc("#b5a077"), clamp(fbm(p, 9, 3) + 0.45)))
    for x in (-0.13, 0.05):
        rbox(load, Matrix.Translation(V(x, 0, z + 0.077)), 0.028, 0.25, 0.14, bevel=0.01, segs=1, color=hexc("#5a4632"))
    return m


def drone():
    m = mended(robots.drone, "helper_drone")
    stripe(m, 0.16, 0.207, 0.0)
    return m


def keeper():
    m = mended(robots.keeper, "helper_keeper")
    # Two cream bands round its barrel, and a brass work lamp on its brow.
    band = m.part("steel", "Torso", hard=True)
    for z, r in ((0.555, 0.243), (0.735, 0.246)):
        torus(band, frame(V(0.012, 0, z), V(0, 0, 1)), r, 0.011, segs=48, rsegs=8, color=CREAM)
    lamp = m.part("brass", "Head", hard=True)
    at = frame(V(0.15, 0, 0.965), V(1, 0, -0.12))
    cyl(lamp, at, 0.036, 0.05, segs=20, color=robots.BRASS)
    glass = m.part("glow_amber", "Head", hard=True)
    cyl(glass, frame(V(0.201, 0, 0.959), V(1, 0, -0.12)), 0.029, 0.006, segs=20, color=AMBER)
    return m


REGISTRY = {"helper_tick": tick, "helper_spider": spider, "helper_drone": drone, "helper_keeper": keeper}
