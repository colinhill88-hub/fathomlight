"""
Build the Europa base's modular 3D kit (Colin, Dec 5, 2026: "take a pass on the europa buildings
next. outside and inside. use the art as reference. make sure you account for modular pieces", and
"make sure the connectors between buildings integrate with the 3d models. and work seamlessly
inside and out").

Run from the repository root:
  blender --background --python scripts/build_europa_base_kit.py

Writes:
  docs/art/scenery3d/europa_base_kit.blend   (source)
  src/art/scenery3d/europa_base_kit.glb      (game asset: one static mesh per part, vertex-coloured
                                              with baked AO)

What is in it, matched to Colin's hull paintings (src/art/europa/base_*.webp, hab.webp): riveted
gunmetal, brass bands, frames and flanged collars, and frost on the tops.

  joint_h, joint_h__in   the pressure collar between rooms side by side, at door height
  joint_v, joint_v__in   the collar between rooms stacked, round the ladder
  anchor_seg, anchor_foot, anchor_cap   the columns that hang the top row from the ice
  dress_<kind>           a room's brass: window frame, bands, rivets, vents, lamp, pipes
  frost_<kind>           the frost on a room's top (only where nothing sits on it)

  (<kind>: corridor, workshop, greenhouse, tankroom, moonpool, hab)

The hulls themselves are built in the game (src/world/baseMesh.ts), from the same numbers as
below, so that every door and hatch is cut exactly where the base's layout puts a collar. A part
named "__in" belongs to the inside (seen through the windows, and in the cutaway when you walk in).

Units are grid cells (one cell is 112 world units outside, 8 x 6 tiles inside). A room's parts
have their origin at its top-left cell corner; a collar's at the middle of the joint, on the
boundary between the cells. Axes in glTF: X right, Y up (minus the grid's y), Z toward the camera.
"""

import math
import os
import random
import sys

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "creatures3d")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

from kit import ROOT, TAU, V, bake_ao, clamp, compact_glb, fbm, frame, hexc, lathe, mix, rbox, to_lin, torus  # noqa: E402

GLB_DIR = os.path.join(ROOT, "src", "art", "scenery3d")
BLEND_DIR = os.path.join(ROOT, "docs", "art", "scenery3d")

# ---- The shared numbers (keep in step with src/world/baseMesh.ts) ----
INSET = 0.06        # the hull's outline, in from its cells' edges
HD = 0.42           # half the hull's depth
BEV = 0.1           # the rounding of its front and back edges
DOOR_Y = 0.5833     # a side door's centre, down from its row's top (the inside's doorway rows 2-4 of 6)
DOOR_R = 0.25       # the side collar's radius
HATCH_X = 0.5625    # a hatch's centre, across from its column's left (the inside's ladder, tile 4 of 8)
HATCH_R = 0.14      # the stacked collar's radius
IN_X = 0.125        # the inside walls: one tile in from the cells' edges (of 8 across)
IN_Y = 1 / 6        # ... and one tile in from the top and bottom (of 6)

KINDS = {
    # w, h, corner radius, windows: ('rect', x0, x1, y0, y1, r) or ('circle', cx, cy, r)
    "corridor": (1, 1, 0.3, [("circle", 0.5, 0.5, 0.16)]),
    "workshop": (2, 1, 0.34, [("rect", 0.2, 1.8, 0.335, 0.66, 0.1)]),
    "greenhouse": (2, 1, 0.34, [("rect", 0.208, 1.792, 0.388, 0.622, 0.08)]),
    "moonpool": (2, 1, 0.34, [("rect", 0.234, 1.766, 0.329, 0.61, 0.1)]),
    "tankroom": (1, 2, 0.34, [("rect", 0.3, 0.682, 0.33, 1.676, 0.15)]),
    "hab": (3, 2, 0.5, [("circle", 0.88, 0.95, 0.3), ("circle", 2.12, 0.95, 0.3)]),
}

# ---- Colours (sRGB) ----
GUN = hexc("#5f6973")
GUN_DK = hexc("#3c434a")
GUN_LT = hexc("#8a949c")
BRASS = hexc("#b8913e")
BRASS_DK = hexc("#7a5a22")
BRASS_LT = hexc("#e0c070")
FROST = hexc("#eef5fa")
FROST_BL = hexc("#bcd3e2")
STEEL_IN = hexc("#4e4a45")
LAMP = hexc("#ffc45a")
BLACK = hexc("#1b1e21")


def P(x, y, z):
    """Grid space (x right, y down, z toward the camera) to Blender (Z up, -Y toward the camera)."""
    return V(x, -z, -y)


def gun_col(p, n=None):
    """Watercolour gunmetal: mottled, a little lighter on top."""
    m = fbm(p, 6.0, 3, (2.1, 0.3, 1.7))
    k = clamp(0.5 + m * 1.4)
    c = mix(GUN_DK, GUN, k)
    if n is not None and n.z > 0.5:
        c = mix(c, GUN_LT, 0.25)
    return c


def brass_col(p):
    m = fbm(p, 9.0, 3, (5.1, 1.3, 0.7))
    return mix(BRASS_DK, BRASS, clamp(0.55 + m * 1.6)) if m < 0.25 else mix(BRASS, BRASS_LT, clamp(m))


class Part:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.col = self.bm.verts.layers.float_color.new("Col")

    def vert(self, co, c):
        v = self.bm.verts.new(co)
        v[self.col] = (c[0], c[1], c[2], 1.0)
        return v

    def face(self, vs):
        try:
            return self.bm.faces.new(vs)
        except ValueError:
            return None

    def merge(self, src, M=None, color=None, colfn=None):
        src.verts.index_update()
        vm = []
        for v in src.verts:
            p = M @ v.co if M is not None else v.co.copy()
            c = colfn(p) if colfn is not None else (color if color is not None else (0.8, 0.8, 0.8))
            vm.append(self.vert(p, c))
        for f in src.faces:
            self.face([vm[v.index] for v in f.verts])
        return vm


def rr_path(x0, x1, y0, y1, r, step=0.03):
    """A rounded rectangle (grid x, y), counter-clockwise on screen: [(x, y, nx, ny)], n outward."""
    r = min(r, (x1 - x0) / 2 - 1e-4, (y1 - y0) / 2 - 1e-4)
    pts = []
    corners = [(x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)]
    # Going round: top-right corner, right side, bottom-right, bottom, ... (y down)
    for i, (cx, cy, a0) in enumerate(corners):
        n = max(3, int(r * math.pi / 2 / step))
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r, math.cos(a), math.sin(a)))
        # The straight side to the next corner.
        nx_, ny_ = corners[(i + 1) % 4][0], corners[(i + 1) % 4][1]
        ex, ey = pts[-1][0], pts[-1][1]
        a = math.radians(a0 + 90)
        sx, sy = nx_ + math.cos(a) * r, ny_ + math.sin(a) * r
        L = math.hypot(sx - ex, sy - ey)
        m = int(L / step)
        for k in range(1, m):
            t = k / m
            pts.append((ex + (sx - ex) * t, ey + (sy - ey) * t, math.cos(a), math.sin(a)))
    return pts


def circle_path(cx, cy, r, n=40):
    return [(cx + math.cos(TAU * k / n) * r, cy + math.sin(TAU * k / n) * r, math.cos(TAU * k / n), math.sin(TAU * k / n)) for k in range(n)]


def sweep(part, path, place, prof, colfn, closed_prof=True):
    """Sweep a profile [(a, b)] round a closed path. place(pt, a, b) -> Vector."""
    rings = []
    for pt in path:
        rings.append([part.vert(place(pt, a, b), (0.0, 0.0, 0.0)) for a, b in prof])
    for ring in rings:
        for v in ring:
            c = colfn(v.co)
            v[part.col] = (c[0], c[1], c[2], 1.0)
    n = len(prof)
    for i in range(len(rings)):
        r0, r1 = rings[i], rings[(i + 1) % len(rings)]
        for j in range(n if closed_prof else n - 1):
            j2 = (j + 1) % n
            part.face([r0[j], r1[j], r1[j2], r0[j2]])


def front_frame(part, win, z, width=0.05, height=0.03):
    """A brass frame round a window on the front face (z), with rivets."""
    if win[0] == "rect":
        _, x0, x1, y0, y1, r = win
        path = rr_path(x0, x1, y0, y1, r, 0.02)
    else:
        _, cx, cy, r = win
        path = circle_path(cx, cy, r, 48)
    prof = [(-0.012, -0.012), (-0.012, height * 0.7), (0.0, height), (width * 0.75, height), (width, height * 0.55), (width, -0.012)]
    sweep(part, path, lambda pt, a, b: P(pt[0] + pt[2] * a, pt[1] + pt[3] * a, z + b), prof, brass_col)
    # Rivets round it.
    L = 0.0
    last = None
    for pt in path:
        if last is not None:
            L += math.hypot(pt[0] - last[0], pt[1] - last[1])
        last = pt
        if L >= 0.075:
            L = 0.0
            c = P(pt[0] + pt[2] * width * 0.45, pt[1] + pt[3] * width * 0.45, z + height)
            lathe(part, frame(c, V(0, -1, 0)), [(0.0, -0.004), (0.011, -0.004), (0.01, 0.004), (0.006, 0.009), (0.0, 0.011)], 8, color=BRASS_LT)


def band_x(part, x, y0, y1, w=0.028, t=0.016, colfn=brass_col):
    """A brass band round the hull at x (where its section is y0..y1 by -HD..HD, edges rounded BEV)."""
    path = rr_path(-HD, HD, y0, y1, BEV, 0.02)  # (z, y) as (x, y)
    prof = [(-0.004, -w / 2), (t, -w / 2), (t + 0.004, 0), (t, w / 2), (-0.004, w / 2)]
    sweep(part, path, lambda pt, a, b: P(x + b, pt[1] + pt[3] * a, pt[0] + pt[2] * a), prof, colfn, closed_prof=False)


def band_y(part, y, x0, x1, w=0.028, t=0.016, colfn=brass_col):
    path = rr_path(x0, x1, -HD, HD, BEV, 0.02)  # (x, z) as (x, y)
    prof = [(-0.004, -w / 2), (t, -w / 2), (t + 0.004, 0), (t, w / 2), (-0.004, w / 2)]
    sweep(part, path, lambda pt, a, b: P(pt[0] + pt[2] * a, y + b, pt[1] + pt[3] * a), prof, colfn, closed_prof=False)


def flange(part, M, r_in, r_out, thick, bolts=10):
    """A brass flange ring in frame M (local Z the axis), centred on z = 0, with bolts on both faces."""
    h = thick / 2
    lathe(part, M, [(r_in, -h), (r_out - 0.008, -h), (r_out, -h + 0.008), (r_out, h - 0.008), (r_out - 0.008, h), (r_in, h), (r_in, -h)], 40, colfn=lambda p, k: brass_col(p))
    for k in range(bolts):
        a = TAU * (k + 0.5) / bolts
        rr = (r_in + r_out) / 2 + 0.01
        for s in (-1, 1):
            c = M @ V(math.cos(a) * rr, math.sin(a) * rr, s * h)
            n = (M.to_3x3() @ V(0, 0, s)).normalized()
            lathe(part, frame(c, n), [(0.0, -0.003), (0.012, -0.003), (0.011, 0.004), (0.006, 0.009), (0.0, 0.01)], 6, color=BRASS_LT)


def tube_x(part, r, x0, x1, y, colfn, inward=False, segs=36):
    """A round tube along x at height y (centred on z = 0)."""
    M = frame(P(0, y, 0), V(1, 0, 0))
    prof = [(r, x0), (r, x1)]
    before = set(part.bm.faces)
    lathe(part, M, prof, segs, colfn=lambda p, k: colfn(p))
    if inward:
        bmesh.ops.reverse_faces(part.bm, faces=[f for f in part.bm.faces if f not in before])


def tube_y(part, r, y0, y1, x, colfn, inward=False, segs=28):
    M = frame(P(x, 0, 0), V(0, 0, -1))  # local Z = grid down
    prof = [(r, y0), (r, y1)]
    before = set(part.bm.faces)
    lathe(part, M, prof, segs, colfn=lambda p, k: colfn(p))
    if inward:
        bmesh.ops.reverse_faces(part.bm, faces=[f for f in part.bm.faces if f not in before])


# =============================================================================
# The collars
# =============================================================================

def joint_h():
    p = Part("joint_h")
    tube_x(p, DOOR_R, -0.17, 0.17, 0, gun_col)
    for s in (-1, 1):
        flange(p, frame(P(s * (INSET + 0.014), 0, 0), V(1, 0, 0)), DOOR_R - 0.01, DOOR_R + 0.07, 0.028)
    # A bolted seam ring in the middle.
    torus(p, frame(P(0, 0, 0), V(1, 0, 0)), DOOR_R + 0.004, 0.012, 40, 8, color=BRASS_DK)
    return p


def joint_h_in():
    p = Part("joint_h__in")
    tube_x(p, DOOR_R - 0.018, -IN_X - 0.02, IN_X + 0.02, 0, lambda q: mix(STEEL_IN, GUN_DK, 0.4), inward=True)
    # Door frames where the tunnel opens into each room.
    for s in (-1, 1):
        flange(p, frame(P(s * (IN_X + 0.006), 0, 0), V(1, 0, 0)), DOOR_R - 0.02, DOOR_R + 0.045, 0.016, bolts=12)
    return p


def joint_v():
    p = Part("joint_v")
    tube_y(p, HATCH_R, -0.17, 0.17, 0, gun_col)
    for s in (-1, 1):
        flange(p, frame(P(0, s * (INSET + 0.014), 0), V(0, 0, 1)), HATCH_R - 0.01, HATCH_R + 0.06, 0.026, bolts=8)
    return p


def joint_v_in():
    p = Part("joint_v__in")
    tube_y(p, HATCH_R - 0.016, -IN_Y - 0.02, IN_Y + 0.02, 0, lambda q: mix(STEEL_IN, GUN_DK, 0.4), inward=True)
    for s in (-1, 1):
        flange(p, frame(P(0, s * (IN_Y + 0.006), 0), V(0, 0, 1)), HATCH_R - 0.02, HATCH_R + 0.04, 0.014, bolts=8)
    return p


# =============================================================================
# The ice anchors (from a top-row room up to the ice)
# =============================================================================

def anchor_seg():
    """One 0.25-cell length of column, from y = 0 up to y = -0.25, banded at its top."""
    p = Part("anchor_seg")
    lathe(p, frame(P(0, 0, 0), V(0, 0, 1)), [(0.045, 0.0), (0.045, 0.25)], 16, colfn=lambda q, k: gun_col(q))
    lathe(p, frame(P(0, -0.22, 0), V(0, 0, 1)), [(0.044, 0.0), (0.056, 0.004), (0.056, 0.026), (0.044, 0.03)], 16, colfn=lambda q, k: brass_col(q))
    return p


def anchor_foot():
    """Where a column meets the hull's top (y = 0, going up)."""
    p = Part("anchor_foot")
    lathe(p, frame(P(0, 0.01, 0), V(0, 0, 1)), [(0.0, 0.0), (0.15, 0.0), (0.15, 0.018), (0.09, 0.04), (0.05, 0.075), (0.045, 0.1), (0.0, 0.1)], 24, colfn=lambda q, k: brass_col(q))
    for k in range(6):
        a = TAU * k / 6
        c = P(math.cos(a) * 0.12, -0.012, math.sin(a) * 0.12)
        lathe(p, frame(c, V(0, 0, 1)), [(0.0, 0.0), (0.012, 0.0), (0.01, 0.008), (0.0, 0.012)], 6, color=BRASS_LT)
    return p


def anchor_cap():
    """The plate bolted into the ice (y = 0, hanging down)."""
    p = Part("anchor_cap")
    lathe(p, frame(P(0, 0, 0), V(0, 0, -1)), [(0.0, -0.01), (0.14, -0.01), (0.14, 0.012), (0.07, 0.03), (0.05, 0.06), (0.0, 0.06)], 24, colfn=lambda q, k: gun_col(q))
    return p


# =============================================================================
# The rooms' brass, and their frost
# =============================================================================

def vent(p, x, y_top):
    lathe(p, frame(P(x, y_top + 0.005, 0), V(0, 0, 1)), [(0.0, 0.0), (0.075, 0.0), (0.075, 0.045), (0.085, 0.05), (0.07, 0.075), (0.0, 0.085)], 20, colfn=lambda q, k: brass_col(q))
    # Its louvres, on the front.
    for k in range(3):
        rbox(p, frame(P(x, y_top - 0.02 - k * 0.016, 0.077), V(0, -1, 0)), 0.11, 0.006, 0.006, bevel=0.0, color=BLACK)


def lamp(p, x, y_top):
    lathe(p, frame(P(x, y_top + 0.005, 0), V(0, 0, 1)), [(0.0, 0.0), (0.04, 0.0), (0.04, 0.02), (0.0, 0.02)], 16, colfn=lambda q, k: brass_col(q))
    lathe(p, frame(P(x, y_top - 0.015, 0), V(0, 0, 1)), [(0.0, 0.0), (0.03, 0.0), (0.032, 0.04), (0.02, 0.06), (0.0, 0.065)], 16, color=LAMP)


def dress(kind):
    w, h, R, wins = KINDS[kind]
    p = Part("dress_" + kind)
    for win in wins:
        front_frame(p, win, HD, 0.06 if kind == "hab" else 0.05, 0.04 if kind == "hab" else 0.03)
    y0, y1 = INSET, h - INSET
    x0, x1 = INSET, w - INSET
    if h == 1 and w >= 2:
        for x in (x0 + R + 0.02, w / 2, x1 - R - 0.02):
            band_x(p, x, y0, y1, 0.04 if x == w / 2 else 0.03)
        vent(p, 0.55, y0)
        vent(p, w - 0.55, y0)
        lamp(p, w / 2, y0)
    elif kind == "corridor":
        for x in (x0 + 0.22, x1 - 0.22):
            band_x(p, x, y0 + 0.012, y1 - 0.012, 0.035)
    elif kind == "tankroom":
        for y in (y0 + R + 0.02, y1 - R - 0.02):
            band_y(p, y, x0, x1, 0.035)
        vent(p, w / 2, y0)
        # The pipe down the right of the window, with its valve wheel (as in the painting).
        px = 0.8
        lathe(p, frame(P(px, 0.25, HD + 0.03), V(0, 0, -1)), [(0.016, 0.0), (0.016, 1.5)], 12, colfn=lambda q, k: brass_col(q))
        torus(p, frame(P(px, 0.6, HD + 0.06), V(0, -1, 0)), 0.045, 0.007, 24, 6, color=BRASS_LT)
        for a in range(4):
            ang = a * math.pi / 4
            rbox(p, frame(P(px, 0.6, HD + 0.06), V(0, -1, 0)) @ Matrix.Rotation(ang, 4, "Z"), 0.09, 0.006, 0.006, bevel=0.0, color=BRASS)
    elif kind == "hab":
        for x in (x0 + 0.32, x1 - 0.32):
            band_x(p, x, y0 + 0.12, y1 - 0.12, 0.05, 0.02)
        # The nameplate under the portholes.
        rbox(p, frame(P(1.5, 1.52, HD + 0.01), V(0, -1, 0)), 0.5, 0.11, 0.02, bevel=0.008, color=hexc("#c9c2b0"))
        # The struts up to the ice and the shaft's collar on top.
        for s in (-1, 1):
            a = P(1.5 + s * 0.85, INSET + 0.02, 0)
            b = P(1.5 + s * 0.3, -0.22, 0)
            d = b - a
            lathe(p, frame(a, d), [(0.03, 0.0), (0.03, d.length)], 12, colfn=lambda q, k: brass_col(q))
            lathe(p, frame(a, V(0, 0, 1)), [(0.0, 0.0), (0.07, 0.0), (0.07, 0.03), (0.0, 0.03)], 14, colfn=lambda q, k: brass_col(q))
        lathe(p, frame(P(1.5, INSET + 0.01, 0), V(0, 0, 1)), [(0.0, 0.0), (0.12, 0.0), (0.12, 0.06), (0.085, 0.08), (0.0, 0.08)], 28, colfn=lambda q, k: brass_col(q))
        vent(p, 2.3, y0 + 0.04)
        # The moon pool's ring under the middle.
        lathe(p, frame(P(1.5, y1 - 0.02, 0), V(0, 0, -1)), [(0.36, 0.0), (0.42, 0.0), (0.42, 0.05), (0.4, 0.07), (0.36, 0.07), (0.36, 0.0)], 40, colfn=lambda q, k: brass_col(q))
    if kind == "moonpool":
        lathe(p, frame(P(w / 2, y1 - 0.01, 0), V(0, 0, -1)), [(0.3, 0.0), (0.36, 0.0), (0.36, 0.045), (0.3, 0.045), (0.3, 0.0)], 40, colfn=lambda q, k: brass_col(q))
    if kind == "greenhouse":
        # Mullions across the long window.
        _, wx0, wx1, wy0, wy1, _ = wins[0]
        for k in range(1, 6):
            x = wx0 + (wx1 - wx0) * k / 6
            rbox(p, frame(P(x, (wy0 + wy1) / 2, HD + 0.01), V(0, -1, 0)), 0.014, wy1 - wy0 + 0.02, 0.02, bevel=0.0, color=BRASS)
    # Rivet lines along the top and bottom of the front.
    for yy in (y0 + 0.13, y1 - 0.13):
        xs = x0 + R
        while xs < x1 - R:
            lathe(p, frame(P(xs, yy, HD), V(0, -1, 0)), [(0.0, -0.003), (0.009, -0.003), (0.008, 0.004), (0.0, 0.009)], 6, color=GUN_LT)
            xs += 0.07
    return p


def frost(kind):
    """Snow and rime on the top of the hull, dripping over the front edge."""
    w, h, R, _ = KINDS[kind]
    p = Part("frost_" + kind)
    rnd = random.Random(sum(map(ord, kind)))
    x0, x1 = INSET + R * 0.9, w - INSET - R * 0.9
    nx, nz = max(8, int((x1 - x0) / 0.025)), 12
    grid = []
    for i in range(nx + 1):
        x = x0 + (x1 - x0) * i / nx
        edge = min(x - x0, x1 - x) / max(0.001, R * 0.6)
        row = []
        for j in range(nz + 1):
            z = -HD + 2 * HD * j / nz
            lump = 0.012 + 0.02 * max(0.0, fbm(V(x * 3, z * 3, 0), 4.0, 3, (1, 2, 3)) + 0.25) * min(1.0, edge)
            # Follow the rounded front and back edges.
            dz = max(0.0, abs(z) - (HD - BEV))
            y = INSET + (BEV - math.sqrt(max(0.0, BEV * BEV - dz * dz))) - lump
            c = mix(FROST_BL, FROST, clamp(0.5 + fbm(V(x, z, 1), 10.0, 2) * 2))
            row.append(p.vert(P(x, y, z), c))
        grid.append(row)
    for i in range(nx):
        for j in range(nz):
            p.face([grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]])
    # Icicles over the front edge.
    x = x0 + 0.02
    while x < x1 - 0.02:
        L = 0.02 + rnd.random() * 0.06
        r = 0.008 + rnd.random() * 0.008
        lathe(p, frame(P(x, INSET + BEV * 0.4, HD - 0.01), V(0, 0, -1)), [(r, 0.0), (r * 0.6, L * 0.5), (0.0, L)], 6, color=FROST)
        x += 0.03 + rnd.random() * 0.06
    return p


PARTS = [joint_h, joint_h_in, joint_v, joint_v_in, anchor_seg, anchor_foot, anchor_cap] + [
    (lambda k: (lambda: dress(k)))(k) for k in KINDS
] + [(lambda k: (lambda: frost(k)))(k) for k in KINDS]


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = bpy.data.materials.new("europa_base")
    sc = bpy.context.scene
    x = 0.0
    for fn in PARTS:
        part = fn()
        bm = part.bm
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
        bm.normal_update()
        for v in bm.verts:
            c = v[part.col]
            v[part.col] = (to_lin(c[0]), to_lin(c[1]), to_lin(c[2]), 1.0)
        bake_ao(bm, [bm], 12, 0.12, 0.6)
        me = bpy.data.meshes.new(part.name)
        bm.to_mesh(me)
        bm.free()
        for poly in me.polygons:
            poly.use_smooth = True
        if "Col" in me.color_attributes:
            me.color_attributes.active_color = me.color_attributes["Col"]
            try:
                me.color_attributes.render_color_index = me.color_attributes.active_color_index
            except Exception:  # noqa: BLE001
                pass
        me.materials.append(mat)
        ob = bpy.data.objects.new(part.name, me)
        ob.location = (x, 0, 0)  # spread out in the .blend; the game ignores node transforms
        x += 3.5
        sc.collection.objects.link(ob)
        print(f"  {part.name}: {len(me.vertices)} verts, {sum(len(f.vertices) - 2 for f in me.polygons)} tris")
    os.makedirs(GLB_DIR, exist_ok=True)
    os.makedirs(BLEND_DIR, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND_DIR, "europa_base_kit.blend"))
    glb = os.path.join(GLB_DIR, "europa_base_kit.glb")
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", export_yup=True, export_apply=False,
                              export_materials="NONE", export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                              export_animations=False, export_skins=False)
    before = os.path.getsize(glb)
    compact_glb(glb)
    print(f"SUCCESS {glb} ({before / 1e3:.0f} kB -> {os.path.getsize(glb) / 1e3:.0f} kB)")


build()
