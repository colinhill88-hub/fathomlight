"""
Shared toolkit for the high-fidelity creature and robot models (Blender 5.3).

Every model is built from code, so it can be rebuilt, tuned and re-exported
in one go (scripts/build_creatures_hd.py). The parts:

  Loft     a smooth body swept along a spine: a superellipse ring per station,
           with per-angle radius changes and surface relief (scales, ribs,
           plate seams). Gives clean, dense quad topology and (t, a) surface
           coordinates for painting and for placing details on the skin.
  sheet    a thin two-sided membrane (fins, wings, frills, jelly bells),
           with rim, thickness taper and rib relief.
  tube     a Loft along a Catmull-Rom curve (legs, tentacles, antennae, hoses).
  lathe    a solid of revolution (eyes, domes, nozzles, rims, rotors).
  rbox     a bevelled box (robot plates and housings).

Axes (Blender): +X is the head (forward), +Z is up, -Y faces the camera in
the game's side view. glTF export turns this into +X forward, +Y up.

Colour lives in vertex colours (sRGB painted, stored linear) with baked
ambient occlusion; materials carry only gloss, metal, emission and glass.
Every model is skinned to a small armature and carries looping actions
(Swim / Walk / Idle / Hover / Attack) exported as glTF animations.
"""

import json
import math
import os
import struct

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector, noise
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
# KIT_OUT=<folder> tries a model out without touching the game's files.
GLB_DIR = os.environ.get("KIT_OUT") or os.path.join(ROOT, "src", "art", "creatures3d")
BLEND_DIR = os.environ.get("KIT_OUT") or os.path.join(ROOT, "docs", "art", "creatures3d")
TAU = math.tau


# =============================================================================
# Small maths
# =============================================================================
def V(x, y, z):
    return Vector((x, y, z))


def lerp(a, b, t):
    return a + (b - a) * t


def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def sstep(e0, e1, x):
    t = clamp((x - e0) / (e1 - e0)) if e1 != e0 else (1.0 if x >= e0 else 0.0)
    return t * t * (3 - 2 * t)


def bump(x, c, w):
    """1 at c, 0 beyond +/-w, smooth."""
    d = abs(x - c) / w
    return 0.0 if d >= 1 else (1 - d * d) ** 2


def hexc(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


def mix(a, b, t):
    return tuple(lerp(x, y, t) for x, y in zip(a, b))


def scale_c(c, k):
    return tuple(x * k for x in c)


def to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def nz(p, s=1.0, o=(0.0, 0.0, 0.0)):
    return noise.noise(Vector((p[0] * s + o[0], p[1] * s + o[1], p[2] * s + o[2])))


def fbm(p, s=1.0, octaves=3, o=(0.0, 0.0, 0.0)):
    t, amp, tot = 0.0, 1.0, 0.0
    for i in range(octaves):
        t += amp * nz(p, s * (2.03 ** i), (o[0] + 7.1 * i, o[1] + 3.3 * i, o[2] + 1.9 * i))
        tot += amp
        amp *= 0.5
    return t / tot


def cell(p, s):
    """Distance to the nearest jittered grid point (0 at a cell centre, ~0.7 at an edge)."""
    q = Vector(p) * s
    best = 9.0
    ix, iy, iz = math.floor(q.x), math.floor(q.y), math.floor(q.z)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = Vector((ix + dx, iy + dy, iz + dz))
                j = noise.noise(c * 1.7 + Vector((3.3, 1.1, 7.7))) * 0.5 + 0.5
                k = noise.noise(c * 1.3 + Vector((9.1, 4.4, 2.2))) * 0.5 + 0.5
                m = noise.noise(c * 2.1 + Vector((5.5, 8.8, 0.3))) * 0.5 + 0.5
                d = (q - c - Vector((j, k, m))).length
                best = min(best, d)
    return best


def ortho(up, t):
    u = up - t * up.dot(t)
    if u.length < 1e-6:
        u = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        u = u - t * u.dot(t)
    return u.normalized()


def frame(origin, z_axis, x_hint=None):
    """A Matrix with local Z along z_axis, placed at origin."""
    z = Vector(z_axis).normalized()
    xh = Vector(x_hint) if x_hint is not None else (Vector((1, 0, 0)) if abs(z.x) < 0.9 else Vector((0, 1, 0)))
    x = (xh - z * xh.dot(z)).normalized()
    y = z.cross(x)
    M = Matrix((x, y, z)).transposed().to_4x4()
    M.translation = Vector(origin)
    return M


def spline(pts):
    """Catmull-Rom through the points, re-parameterised by arc length: t in [0, 1] -> Vector."""
    P = [Vector(p) for p in pts]
    if len(P) == 2:
        a, b = P
        return lambda t: a.lerp(b, clamp(t))
    ext = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]

    def raw(u):
        n = len(P) - 1
        u = clamp(u) * n
        i = min(int(u), n - 1)
        f = u - i
        p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
        f2, f3 = f * f, f * f * f
        return 0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 + (-p0 + 3 * p1 - 3 * p2 + p3) * f3)

    N = 200
    us = [i / N for i in range(N + 1)]
    ps = [raw(u) for u in us]
    acc = [0.0]
    for i in range(N):
        acc.append(acc[-1] + (ps[i + 1] - ps[i]).length)
    L = acc[-1] or 1.0

    def f(t):
        s = clamp(t) * L
        lo, hi = 0, N
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if acc[mid] < s:
                lo = mid
            else:
                hi = mid
        seg = acc[hi] - acc[lo] or 1.0
        return raw(lerp(us[lo], us[hi], (s - acc[lo]) / seg))

    f.length = L
    return f


def profile(pairs):
    """Piecewise smooth profile through (t, value) pairs (monotone cubic-ish)."""
    pairs = sorted(pairs)

    def f(t):
        if t <= pairs[0][0]:
            return pairs[0][1]
        for (t0, v0), (t1, v1) in zip(pairs, pairs[1:]):
            if t <= t1:
                u = (t - t0) / (t1 - t0) if t1 > t0 else 0.0
                u = u * u * (3 - 2 * u)
                return lerp(v0, v1, u)
        return pairs[-1][1]
    return f


def round_end(t, a=0.06, b=0.06):
    """Multiplier that closes a loft with round caps at both ends."""
    k = 1.0
    if t < a:
        k *= math.sqrt(max(0.0, 1 - ((a - t) / a) ** 2))
    if t > 1 - b:
        k *= math.sqrt(max(0.0, 1 - ((t - (1 - b)) / b) ** 2))
    return k


# =============================================================================
# Materials
# =============================================================================
KINDS = {
    "skin": dict(rough=0.55),
    "wet": dict(rough=0.32),
    "soft": dict(rough=0.7),
    # Fine feathering: the game draws no ink line round it.
    "frill": dict(rough=0.75),
    "glint": dict(rough=0.2, emit=hexc("#fff6e6")),
    "shell": dict(rough=0.42),
    "chitin": dict(rough=0.36),
    "eye": dict(rough=0.06),
    "teeth": dict(rough=0.28),
    "membrane": dict(rough=0.45),
    "glass": dict(rough=0.08, alpha=0.42),
    "jelly": dict(rough=0.18, alpha=0.62),
    "iron": dict(rough=0.62, metal=0.55),
    "steel": dict(rough=0.38, metal=0.85),
    "brass": dict(rough=0.32, metal=0.9),
    "rubber": dict(rough=0.8),
    "glow_amber": dict(rough=0.3, emit=hexc("#ffb347")),
    "glow_gold": dict(rough=0.3, emit=hexc("#ffe08a")),
    "glow_ember": dict(rough=0.3, emit=hexc("#ff7a2a")),
    "glow_red": dict(rough=0.2, emit=hexc("#ff2a1a")),
    "glow_pearl": dict(rough=0.25, emit=hexc("#fff1c8")),
    "glow_ice": dict(rough=0.2, emit=hexc("#bff6ff")),
    "glow_mint": dict(rough=0.2, emit=hexc("#9ff5e0")),
}


def material(kind, cache):
    if kind in cache:
        return cache[kind]
    spec = KINDS[kind.split("__")[0]]  # a tag after __ says which bred forms wear it (friends.py extra)
    mat = bpy.data.materials.new(kind)
    try:
        mat.use_nodes = True
    except Exception:  # noqa: BLE001
        pass
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    ca = nt.nodes.new("ShaderNodeVertexColor")
    ca.layer_name = "Col"
    nt.links.new(ca.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = spec.get("rough", 0.6)
    bsdf.inputs["Metallic"].default_value = spec.get("metal", 0.0)
    if "emit" in spec:
        e = spec["emit"]
        bsdf.inputs["Emission Color"].default_value = (to_lin(e[0]), to_lin(e[1]), to_lin(e[2]), 1.0)
        bsdf.inputs["Emission Strength"].default_value = 1.0
    if "alpha" in spec:
        bsdf.inputs["Alpha"].default_value = spec["alpha"]
        for attr, val in (("blend_method", "BLEND"), ("surface_render_method", "BLENDED")):
            try:
                setattr(mat, attr, val)
            except Exception:  # noqa: BLE001
                pass
    cache[kind] = mat
    return mat


# =============================================================================
# Parts: a bmesh with a material kind, vertex colours and a skin binding
# =============================================================================
class Part:
    def __init__(self, model, kind, bind=None, hard=False, smooth=True):
        self.model = model
        self.kind = kind
        self.bind = bind
        self.hard = hard
        self.smooth = smooth
        # How much baked shadow it takes; below 0.5 it casts none either (feathering, eyelids).
        self.shadow = 1.0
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
        """Copy another bmesh in (optionally transformed and coloured)."""
        src.verts.index_update()
        scol = src.verts.layers.float_color.get("Col")
        vm = []
        for v in src.verts:
            p = M @ v.co if M is not None else v.co.copy()
            if colfn is not None:
                c = colfn(p)
            elif color is not None:
                c = color
            elif scol is not None:
                c = v[scol][:3]
            else:
                c = (0.8, 0.8, 0.8)
            vm.append(self.vert(p, c))
        for f in src.faces:
            self.face([vm[v.index] for v in f.verts])
        return vm


# =============================================================================
# Loft: a body swept along a spine
# =============================================================================
class Loft:
    """
    path(t) -> centre; rx(t), ry(t) -> half width (side) and half height (up);
    power: superellipse exponent (2 = ellipse, higher = boxier);
    rmod(t, a) -> radius multiplier; disp(t, a, p) -> relief along the radial direction;
    shift(t) -> Vector added to the centre (e.g. a belly that hangs lower);
    a = 0 is the far side (+Y), pi/2 is the top, pi the near (camera) side, 3pi/2 the belly.
    """

    def __init__(self, path, rx, ry, power=2.0, rmod=None, disp=None, up=V(0, 0, 1), nt=64, na=32,
                 t0=0.0, t1=1.0, cap0=True, cap1=True, closed=False):
        self.path = path if callable(path) else spline(path)
        self.rx, self.ry = (rx if callable(rx) else (lambda t, r=rx: r)), (ry if callable(ry) else (lambda t, r=ry: r))
        self.power = power if callable(power) else (lambda t, a, pw=power: pw)
        self.rmod = rmod or (lambda t, a: 1.0)
        self.disp = disp or (lambda t, a, p: 0.0)
        self.nt, self.na, self.t0, self.t1 = nt, na, t0, t1
        self.cap0, self.cap1, self.closed = cap0, cap1, closed
        # Parallel-transport frames along the path.
        K = 400
        self._ts = [t0 + (t1 - t0) * i / K for i in range(K + 1)]
        cs = [self.path(t) for t in self._ts]
        tans = []
        for i in range(K + 1):
            a, b = cs[max(0, i - 1)], cs[min(K, i + 1)]
            d = b - a
            tans.append(d.normalized() if d.length > 1e-9 else (tans[-1] if tans else V(1, 0, 0)))
        ups = [ortho(up, tans[0])]
        for i in range(1, K + 1):
            q = tans[i - 1].rotation_difference(tans[i])
            ups.append(ortho(q @ ups[-1], tans[i]))
        self._cs, self._tans, self._ups = cs, tans, ups

    def frame_at(self, t):
        K = len(self._ts) - 1
        u = clamp((t - self.t0) / (self.t1 - self.t0 or 1)) * K
        i = min(int(u), K - 1)
        f = u - i
        c = self.path(t)
        T = self._tans[i].lerp(self._tans[i + 1], f).normalized()
        U = ortho(self._ups[i].lerp(self._ups[i + 1], f), T)
        S = U.cross(T)  # +Y for a +X spine with +Z up
        return c, T, U, S

    def ring(self, t, a):
        c, T, U, S = self.frame_at(t)
        ca, sa = math.cos(a), math.sin(a)
        pw = self.power(t, a)
        e = 2.0 / pw
        x = math.copysign(abs(ca) ** e, ca) * self.rx(t)
        y = math.copysign(abs(sa) ** e, sa) * self.ry(t)
        m = self.rmod(t, a)
        radial = (S * ca + U * sa).normalized()
        p = c + (S * x + U * y) * m
        p = p + radial * self.disp(t, a, p)
        return p, radial

    def at(self, t, a, lift=0.0):
        """Surface point and outward normal at (t, a), lifted along the normal."""
        h = 1e-3
        p, _ = self.ring(t, a)
        pa, _ = self.ring(t, a + h)
        pt, _ = self.ring(clamp(t + h, self.t0, self.t1), a)
        pt0, _ = self.ring(clamp(t - h, self.t0, self.t1), a)
        n = (pt - pt0).cross(pa - p)
        if n.length < 1e-12:
            _, n = self.ring(t, a)
        n.normalize()
        # Outward: same side as the radial direction.
        _, rad = self.ring(t, a)
        if n.dot(rad) < 0:
            n = -n
        return p + n * lift, n

    def build(self, part, colfn):
        """colfn(t, a, p) -> sRGB colour."""
        nt, na = self.nt, self.na
        rings = []
        for i in range(nt + 1):
            t = lerp(self.t0, self.t1, (i + (0.5 if self.cap0 and i == 0 else 0) - (0.5 if self.cap1 and i == nt else 0)) / nt) if False else \
                lerp(self.t0, self.t1, i / nt)
            if (self.cap0 and i == 0) or (self.cap1 and i == nt):
                rings.append(None)
                continue
            row = []
            for j in range(na):
                a = TAU * j / na
                p, _ = self.ring(t, a)
                row.append(part.vert(p, colfn(t, a, p)))
            rings.append(row)
        body = [r for r in rings if r is not None]
        for r0, r1 in zip(body, body[1:]):
            for j in range(na):
                part.face([r0[j], r0[(j + 1) % na], r1[(j + 1) % na], r1[j]])
        if self.closed:
            r0, r1 = body[-1], body[0]
            for j in range(na):
                part.face([r0[j], r0[(j + 1) % na], r1[(j + 1) % na], r1[j]])
        if self.cap0 and not self.closed:
            c = self.path(self.t0)
            pole = part.vert(c, colfn(self.t0, 0.0, c))
            r = body[0]
            for j in range(na):
                part.face([pole, r[(j + 1) % na], r[j]])
        if self.cap1 and not self.closed:
            c = self.path(self.t1)
            pole = part.vert(c, colfn(self.t1, 0.0, c))
            r = body[-1]
            for j in range(na):
                part.face([r[j], r[(j + 1) % na], pole])
        return self


def tube(part, pts, radius, segs=12, nt=None, colfn=None, color=(0.8, 0.8, 0.8), flat=1.0, up=V(0, 0, 1),
         cap0=True, cap1=True, disp=None):
    """A round tube along a curve; radius(t) or a number. Returns the Loft."""
    path = spline(pts) if not callable(pts) else pts
    rfun = radius if callable(radius) else (lambda t, r=radius: r)
    L = getattr(path, "length", 1.0)
    if nt is None:
        r_mean = max(1e-4, rfun(0.5))
        nt = int(clamp(L / (r_mean * 1.1), 6, 40))
    lo = Loft(path, lambda t: rfun(t), lambda t: rfun(t) * flat, nt=nt, na=segs, up=up, cap0=cap0, cap1=cap1, disp=disp)
    lo.build(part, colfn or (lambda t, a, p: color))
    return lo


# =============================================================================
# Sheet: a thin two-sided membrane
# =============================================================================
def sheet(part, F, nu, nv, thick, colfn, disp=None, closed_u=False, orient=None):
    """
    F(u, v) -> mid-surface point (u, v in [0, 1]). thick(u, v) -> full thickness.
    disp(u, v) -> offset along the surface normal (ribs, ripples).
    colfn(u, v, p, side) -> colour (side +1 top, -1 bottom).
    orient(p) -> a vector the top side should face (e.g. up, or out from a centre).
    """
    if orient is not None:
        p_ = F(0.5, 0.5)
        _, n_ = surf_at(F, 0.5, 0.5)
        if n_.dot(orient(p_)) < 0:
            F0 = F
            F = lambda u, v, F0=F0: F0(1 - u, v)  # noqa: E731  (mirror u: flips the normal)
            if disp is not None:
                d0 = disp
                disp = lambda u, v, d0=d0: d0(1 - u, v)  # noqa: E731
            t0 = thick
            thick = lambda u, v, t0=t0: t0(1 - u, v)  # noqa: E731
            c0 = colfn
            colfn = lambda u, v, p, s, c0=c0: c0(1 - u, v, p, s)  # noqa: E731
    h = 1e-3
    top, bot = [], []
    nu_ = nu if closed_u else nu + 1
    for i in range(nu_):
        u = i / nu
        rt, rb = [], []
        for j in range(nv + 1):
            v = j / nv
            p = F(u, v)
            du = F(u + h, v) - F(u - h, v) if closed_u else F(min(1, u + h), v) - F(max(0, u - h), v)
            dv = F(u, min(1, v + h)) - F(u, max(0, v - h))
            n = du.cross(dv)
            n = n.normalized() if n.length > 1e-12 else V(0, 0, 1)
            if disp is not None:
                p = p + n * disp(u, v)
            th = max(1e-5, thick(u, v)) * 0.5
            rt.append(part.vert(p + n * th, colfn(u, v, p, 1)))
            rb.append(part.vert(p - n * th, colfn(u, v, p, -1)))
        top.append(rt)
        bot.append(rb)
    rng = range(nu if closed_u else nu)
    for i in rng:
        i2 = (i + 1) % nu_
        for j in range(nv):
            part.face([top[i][j], top[i2][j], top[i2][j + 1], top[i][j + 1]])
            part.face([bot[i][j], bot[i][j + 1], bot[i2][j + 1], bot[i2][j]])
    # Rims: v = 0 and v = 1 edges, and the u ends when open.
    for i in rng:
        i2 = (i + 1) % nu_
        part.face([top[i][0], bot[i][0], bot[i2][0], top[i2][0]])
        part.face([top[i][nv], top[i2][nv], bot[i2][nv], bot[i][nv]])
    if not closed_u:
        for j in range(nv):
            part.face([top[0][j], top[0][j + 1], bot[0][j + 1], bot[0][j]])
            part.face([top[nu][j], bot[nu][j], bot[nu][j + 1], top[nu][j + 1]])


def surf_at(F, u, v, h=1e-3):
    """Point and unit normal of a parametric surface."""
    p = F(u, v)
    n = (F(u + h, v) - F(u - h, v)).cross(F(u, min(1, v + h)) - F(u, max(0, v - h)))
    return p, (n.normalized() if n.length > 1e-12 else V(0, 0, 1))


def dot_light(part, p, n, r, color, h=0.4):
    """A small domed light (spot, photophore) sitting on a surface."""
    lathe(part, frame(p - n * r * 0.3, n), [(0, 0), (r, 0), (r * 0.92, r * h * 0.6), (r * 0.55, r * h), (0, r * h * 1.1)], 10,
          color=color)


def fin(part, root_a, root_b, outline, thick=0.012, normal=V(0, 1, 0), ribs=0, rib_h=0.25, colfn=None,
        color=(0.8, 0.8, 0.8), nu=18, nv=12, curl=0.0, ruffle=0.0):
    """
    A fin from a root edge (root_a -> root_b) out to an edge curve: outline(u) -> tip point
    for u in [0, 1] along the root. Rays/ribs run from root to edge; `curl` bends the fin
    along its normal near the edge, `ruffle` ripples the edge.
    """
    ra, rb = Vector(root_a), Vector(root_b)
    nrm = Vector(normal).normalized()

    def F(u, v):
        u = clamp(u)
        r = ra.lerp(rb, u)
        e = Vector(outline(u))
        p = r.lerp(e, v)
        p += nrm * (curl * v * v + ruffle * v ** 1.5 * math.sin(u * TAU * 3.0))
        return p

    def th(u, v):
        edge = 1 - sstep(0.55, 1.0, v)
        side = min(sstep(0.0, 0.08, u), sstep(1.0, 0.92, u))
        return thick * (0.25 + 0.75 * edge) * (0.4 + 0.6 * side)

    def dsp(u, v):
        if not ribs:
            return 0.0
        k = abs(math.sin(u * math.pi * ribs))
        return thick * rib_h * (1 - k) ** 6 * (1 - v * 0.6) * 2.0

    sheet(part, F, nu, nv, th, colfn or (lambda u, v, p, s: color), disp=dsp)


# =============================================================================
# Solids
# =============================================================================
def lathe(part, M, prof, segs=24, colfn=None, color=(0.8, 0.8, 0.8)):
    """prof: [(r, z), ...] from bottom to top, in the frame M (local Z = axis)."""
    rings = []
    for k, (r, z) in enumerate(prof):
        if r < 1e-6:
            p = M @ V(0, 0, z)
            rings.append([part.vert(p, colfn(p, k) if colfn else color)])
            continue
        row = []
        for j in range(segs):
            a = TAU * j / segs
            p = M @ V(math.cos(a) * r, math.sin(a) * r, z)
            row.append(part.vert(p, colfn(p, k) if colfn else color))
        rings.append(row)
    for r0, r1 in zip(rings, rings[1:]):
        if len(r0) == 1 and len(r1) == 1:
            continue
        if len(r0) == 1:
            for j in range(segs):
                part.face([r0[0], r1[(j + 1) % segs], r1[j]][::-1])
        elif len(r1) == 1:
            for j in range(segs):
                part.face([r0[j], r0[(j + 1) % segs], r1[0]])
        else:
            for j in range(segs):
                part.face([r0[j], r0[(j + 1) % segs], r1[(j + 1) % segs], r1[j]])


def sphere(part, c, r, color=(0.8, 0.8, 0.8), segs=16, rings=10, scale=(1, 1, 1), M=None, colfn=None):
    M = M if M is not None else Matrix.Translation(Vector(c))
    S = Matrix.Diagonal((*scale, 1.0))
    prof = [(math.sin(math.pi * i / rings) * r, -math.cos(math.pi * i / rings) * r) for i in range(rings + 1)]
    lathe(part, M @ S, prof, segs, colfn=colfn, color=color)


def cyl(part, M, r, h, segs=16, color=(0.8, 0.8, 0.8), r2=None, bevel=0.0):
    r2 = r if r2 is None else r2
    if bevel > 0:
        b = bevel
        prof = [(0, 0), (r - b, 0), (r, b), (r2, h - b), (r2 - b, h), (0, h)]
    else:
        prof = [(0, 0), (r, 0), (r, 0.0), (r2, h), (r2, h), (0, h)]
    lathe(part, M, prof, segs, color=color)


def rbox(part, M, sx, sy, sz, bevel=0.01, segs=2, color=(0.8, 0.8, 0.8), colfn=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = V(v.co.x * sx, v.co.y * sy, v.co.z * sz)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segs, profile=0.5, affect="EDGES", clamp_overlap=True)
    part.merge(bm, M, color=color, colfn=colfn)
    bm.free()


def torus(part, M, R, r, segs=32, rsegs=10, color=(0.8, 0.8, 0.8), arc=TAU):
    full = abs(arc - TAU) < 1e-6
    n_u = segs if full else segs + 1
    rows = []
    for i in range(n_u):
        a = arc * i / segs
        c = V(math.cos(a) * R, math.sin(a) * R, 0)
        out = V(math.cos(a), math.sin(a), 0)
        row = []
        for j in range(rsegs):
            b = TAU * j / rsegs
            p = c + out * (math.cos(b) * r) + V(0, 0, math.sin(b) * r)
            row.append(part.vert(M @ p, color))
        rows.append(row)
    for i in range(segs if full else segs):
        i2 = (i + 1) % n_u
        for j in range(rsegs):
            part.face([rows[i][j], rows[i2][j], rows[i2][(j + 1) % rsegs], rows[i][(j + 1) % rsegs]])


def eye(part, c, n, r, iris=(0.25, 0.16, 0.08), pupil=(0.02, 0.02, 0.03), sclera=None, iris_frac=0.78,
        pupil_frac=0.45, glint=True, up=V(0, 0, 1), segs=20, rings=12, flat=1.0):
    """A glossy eyeball looking along n, with iris, pupil and a painted catchlight."""
    n = Vector(n).normalized()
    M = frame(c, n, up)
    glint_dir = (n * 0.75 + Vector(up).normalized() * 0.45 + V(0.3, 0, 0)).normalized()
    sc = sclera or mix(iris, (0.95, 0.93, 0.88), 0.3)

    def colfn(p, k):
        d = (p - Vector(c)).normalized()
        cosang = d.dot(n)
        ang = math.acos(clamp(cosang, -1, 1)) / (math.pi / 2)
        if ang < pupil_frac * 0.5:
            col = pupil
        elif ang < iris_frac * 0.5:
            u = (ang - pupil_frac * 0.5) / (iris_frac * 0.5 - pupil_frac * 0.5)
            col = mix(scale_c(iris, 0.7), mix(iris, (1, 1, 1), 0.15), u)
        else:
            col = sc
        if glint and d.dot(glint_dir) > 0.965:
            col = (1.0, 1.0, 1.0)
        return col
    S = Matrix.Diagonal((1, 1, flat, 1))
    prof = [(math.sin(math.pi * i / rings) * r, -math.cos(math.pi * i / rings) * r) for i in range(rings + 1)]
    lathe(part, M @ S, prof, segs, colfn=colfn)


def loft_eye(part, lo, t, a, r, fwd=0.35, sink=0.45, **kw):
    """An eye set into a Loft's skin at (t, a), looking out and a little forward."""
    p, n = lo.at(t, a)
    _, T, U, _ = lo.frame_at(t)
    look = (n + T * fwd).normalized()
    eye(part, p - n * r * sink, look, r, up=U, **kw)
    return p, n


def scales(t, a, nu, na, shape=0.46):
    """Overlapping-scale relief in loft coordinates: 1 on a scale's rim, 0 in its middle."""
    ca = a / TAU * na
    row = math.floor(ca)
    cu = t * nu + (0.5 if row % 2 else 0.0)
    fu, fa = cu - math.floor(cu), ca - row
    # Each scale is a rounded cup that opens backwards (towards the tail, -t).
    d = math.hypot((fu - 0.62) * 1.25, (fa - 0.5) * 1.0)
    return sstep(shape - 0.12, shape, d)


def rivet_row(part, pts_normals, r, color):
    for p, n in pts_normals:
        M = frame(p, n)
        lathe(part, M, [(0, -r * 0.3), (r, -r * 0.3), (r * 0.95, r * 0.25), (r * 0.6, r * 0.6), (0, r * 0.72)], 8, color=color)


# =============================================================================
# Painting helpers
# =============================================================================
def curvature(bm):
    bm.verts.index_update()
    cur = [0.0] * len(bm.verts)
    for v in bm.verts:
        s, n = 0.0, 0
        for e in v.link_edges:
            d = e.other_vert(v).co - v.co
            L = d.length
            if L > 1e-9:
                s += v.normal.dot(d) / L
                n += 1
        cur[v.index] = s / n if n else 0.0
    return cur


def rust(p, base=hexc("#3a3836"), s=6.0, amount=0.55):
    """Charcoal iron with rust blooms, streaks and pits (sRGB)."""
    r1 = fbm(p, s, 4, (1.3, 2.7, 0.4))
    streak = fbm(V(p[0] * 3.0, p[1] * 3.0, p[2] * 0.6), s, 3, (4.0, 1.0, 9.0))
    k = clamp((r1 + 0.1) * 2.2) * amount + clamp(streak * 1.6 - 0.2) * amount * 0.5
    rust_c = mix(hexc("#6b3a1e"), hexc("#a5552a"), clamp(0.5 + fbm(p, s * 3.1, 2, (7, 7, 7))))
    c = mix(base, rust_c, clamp(k))
    pit = clamp(fbm(p, s * 6, 2, (2, 9, 4)) * 3 - 1.2)
    return mix(c, scale_c(c, 0.55), pit)


def moss(c, p, n, amount=0.35, s=9.0):
    """Algae on the up-facing surfaces."""
    up = clamp(n[2] * 1.4 - 0.2) if n is not None else 0.4
    k = clamp((fbm(p, s, 3, (3, 1, 5)) + 0.15) * 2.0) * up * amount
    return mix(c, hexc("#55703a"), k)


# =============================================================================
# The model: parts + armature + animations -> .blend + .glb
# =============================================================================
class Model:
    def __init__(self, name, length=1.0, ao_dist=None, ao_rays=18):
        self.name = name
        self.length = length
        self.parts = []
        self.bones = []      # (name, head, tail, parent, deform)
        self.anims = []      # (name, frames, fn)
        self.ao_dist = ao_dist or length * 0.08
        self.ao_rays = ao_rays
        self.extra_objects = []  # (name, part list) optional variants

    # --- geometry
    def part(self, kind, bind=None, hard=False):
        p = Part(self, kind, bind, hard)
        self.parts.append(p)
        return p

    # --- rig
    def bone(self, name, head, tail, parent=None, deform=True):
        self.bones.append((name, Vector(head), Vector(tail), parent, deform))
        return name

    def chain(self, prefix, pts, parent=None):
        names = []
        for i in range(len(pts) - 1):
            n = f"{prefix}{i}"
            self.bone(n, pts[i], pts[i + 1], names[-1] if names else parent)
            names.append(n)
        return names

    def anim(self, name, fn, frames=48):
        """fn(phase 0..1) -> {bone: (rx, ry, rz) | ((rx, ry, rz), (dx, dy, dz))} in armature axes."""
        self.anims.append((name, frames, fn))

    # --- weights
    def _bone_segs(self, allowed=None):
        out = []
        for name, h, t, _, deform in self.bones:
            if not deform:
                continue
            if allowed is not None and name not in allowed:
                continue
            out.append((name, h, t))
        return out

    def weights_at(self, p, bind):
        if isinstance(bind, str):
            return {bind: 1.0}
        if callable(bind):
            return bind(p)
        segs = self._bone_segs(bind)
        ws = []
        for name, h, t in segs:
            d = t - h
            L2 = d.length_squared
            u = clamp((p - h).dot(d) / L2) if L2 > 0 else 0.0
            q = h + d * u
            dist = (p - q).length + 1e-4 * self.length
            ws.append((1.0 / dist ** 4, name))
        ws.sort(reverse=True)
        ws = ws[:3]
        tot = sum(w for w, _ in ws)
        return {n: w / tot for w, n in ws}

    # --- build
    def finish(self, test_pose=False):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        mats = {}
        # Armature
        data = bpy.data.armatures.new(self.name + "Rig")
        arm = bpy.data.objects.new(self.name + "Rig", data)
        bpy.context.scene.collection.objects.link(arm)
        bpy.context.view_layer.objects.active = arm
        arm.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        eb = data.edit_bones
        for name, h, t, parent, deform in self.bones:
            b = eb.new(name)
            b.head, b.tail, b.roll = h, t, 0.0
            b.use_connect = False
            b.use_deform = deform
        for name, h, t, parent, deform in self.bones:
            if parent:
                eb[name].parent = eb[parent]
        bpy.ops.object.mode_set(mode="OBJECT")
        bone_names = [b[0] for b in self.bones]

        # One mesh, one primitive per material kind.
        out = bmesh.new()
        col = out.verts.layers.float_color.new("Col")
        dl = out.verts.layers.deform.verify()
        kinds = []
        light = []           # (vertex, its paint, how much shadow it takes)
        for part in self.parts:
            bm = part.bm
            if not bm.verts:
                continue
            bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=self.length * 2e-5)
            bm.normal_update()
            if part.kind not in kinds:
                kinds.append(part.kind)
            mi = kinds.index(part.kind)
            bm.verts.index_update()
            vm = []
            pcol = part.col
            for v in bm.verts:
                nv = out.verts.new(v.co)
                c = v[pcol]
                nv[col] = (to_lin(c[0]), to_lin(c[1]), to_lin(c[2]), 1.0)
                for b, w in self.weights_at(v.co, part.bind).items():
                    nv[dl][bone_names.index(b)] = w
                vm.append(nv)
                if part.shadow < 1:
                    light.append((nv, tuple(nv[col]), part.shadow))
            for f in bm.faces:
                try:
                    nf = out.faces.new([vm[v.index] for v in f.verts])
                except ValueError:
                    continue
                nf.material_index = mi
                nf.smooth = True
            if part.hard:
                for e in bm.edges:
                    if len(e.link_faces) == 2:
                        a, b = e.link_faces
                        if a.normal.angle(b.normal, 0.0) > math.radians(40):
                            ne = out.edges.get((vm[e.verts[0].index], vm[e.verts[1].index]))
                            if ne:
                                ne.smooth = False
        out.normal_update()
        if light:
            solid = out.copy()
            solid.verts.ensure_lookup_table()
            out.verts.index_update()
            bmesh.ops.delete(solid, geom=[solid.verts[v.index] for v, _, k in light if k < 0.5], context="VERTS")
            bake_ao(out, [solid], self.ao_rays, self.ao_dist)
            solid.free()
            for v, c, k in light:
                v[col] = tuple(lerp(a, b, k) for a, b in zip(c, v[col]))
        else:
            bake_ao(out, [out], self.ao_rays, self.ao_dist)

        me = bpy.data.meshes.new(self.name)
        out.to_mesh(me)
        out.free()
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        for bn in bone_names:
            ob.vertex_groups.new(name=bn)
        for k in kinds:
            me.materials.append(material(k, mats))
        if "Col" in me.color_attributes:
            me.color_attributes.active_color = me.color_attributes["Col"]
            try:
                me.color_attributes.render_color_index = me.color_attributes.active_color_index
            except Exception:  # noqa: BLE001
                pass
        ob.parent = arm
        mod = ob.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        print(f"  {self.name}: {len(me.vertices)} verts, {sum(len(p.vertices) - 2 for p in me.polygons)} tris, {len(kinds)} materials")

        # Animations
        self._animate(arm)
        return arm, ob

    def _animate(self, arm):
        if not self.anims:
            return
        arm.animation_data_create()
        rest = {b.name: b.matrix_local.to_3x3() for b in arm.data.bones}
        scene = bpy.context.scene
        scene.render.fps = 30
        for name, frames, fn in self.anims:
            act = bpy.data.actions.new(name)
            act.use_fake_user = True
            arm.animation_data.action = act
            for pb in arm.pose.bones:
                pb.rotation_mode = "QUATERNION"
            step = 2
            keys = list(range(0, frames + 1, step))
            if keys[-1] != frames:
                keys.append(frames)
            for f in keys:
                ph = (f / frames) % 1.0
                pose = fn(ph)
                for pb in arm.pose.bones:
                    pb.rotation_quaternion = Quaternion()
                    pb.location = V(0, 0, 0)
                for pb in arm.pose.bones:
                    pb.scale = V(1, 1, 1)
                for bn, val in pose.items():
                    if bn not in arm.pose.bones:
                        continue
                    pb = arm.pose.bones[bn]
                    if isinstance(val, dict):
                        rot, loc, scl = val.get("r", (0, 0, 0)), val.get("t", (0, 0, 0)), val.get("s")
                    else:
                        rot, loc = (val if isinstance(val[0], (tuple, list)) else (val, (0, 0, 0)))
                        scl = None
                    R = rest[bn]
                    qw = Euler(rot, "XYZ").to_quaternion()
                    if isinstance(val, dict) and "aa" in val:
                        ax, ang = val["aa"]
                        qw = Quaternion(Vector(ax).normalized(), ang) @ qw
                    ql = (R.inverted() @ qw.to_matrix() @ R).to_quaternion()
                    pb.rotation_quaternion = ql
                    pb.location = R.inverted() @ Vector(loc)
                    if scl is not None:
                        # (along the bone, across) in bone axes: Y is along the bone.
                        s = scl if isinstance(scl, (tuple, list)) else (scl, scl, scl)
                        pb.scale = V(s[0], s[1], s[2])
                for pb in arm.pose.bones:
                    pb.keyframe_insert("rotation_quaternion", frame=f)
                    pb.keyframe_insert("location", frame=f)
                    pb.keyframe_insert("scale", frame=f)
            track = arm.animation_data.nla_tracks.new()
            track.name = name
            strip = track.strips.new(name, 0, act)
            strip.name = name
            arm.animation_data.action = None
        for pb in arm.pose.bones:
            pb.rotation_quaternion = Quaternion()
            pb.location = V(0, 0, 0)
            pb.scale = V(1, 1, 1)
        scene.frame_start, scene.frame_end = 0, max(f for _, f, _ in self.anims)

    def save(self, test_pose=False):
        print(f"BUILD {self.name}")
        self.finish(test_pose)
        os.makedirs(BLEND_DIR, exist_ok=True)
        os.makedirs(GLB_DIR, exist_ok=True)
        blend = os.path.join(BLEND_DIR, f"{self.name}.blend")
        glb = os.path.join(GLB_DIR, f"{self.name}.glb")
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=blend)
        kw = dict(filepath=glb, export_format="GLB", export_yup=True, export_apply=False,
                  export_skins=True, export_materials="EXPORT",
                  export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                  export_animations=bool(self.anims))
        if self.anims:
            kw.update(export_animation_mode="NLA_TRACKS", export_force_sampling=True, export_frame_step=2,
                      export_optimize_animation_size=True)
        try:
            bpy.ops.export_scene.gltf(**kw)
        except TypeError:
            for k in ("export_optimize_animation_size", "export_frame_step"):
                kw.pop(k, None)
            bpy.ops.export_scene.gltf(**kw)
        before = os.path.getsize(glb)
        compact_glb(glb)
        print(f"SUCCESS {self.name} -> {glb} ({before / 1e3:.0f} kB -> {os.path.getsize(glb) / 1e3:.0f} kB)")
        return glb


def bake_ao(bm, occluders, rays, dist, strength=0.8):
    verts, polys = [], []
    for obm in occluders:
        off = len(verts)
        obm.verts.index_update()
        verts += [v.co.copy() for v in obm.verts]
        polys += [[off + v.index for v in f.verts] for f in obm.faces]
    bvh = BVHTree.FromPolygons(verts, polys, all_triangles=False)
    dirs = []
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(rays):
        z = math.sqrt(1 - (i + 0.5) / rays)
        r = math.sqrt(max(0.0, 1 - z * z))
        a = i * golden
        dirs.append((math.cos(a) * r, math.sin(a) * r, z))
    col = bm.verts.layers.float_color.get("Col")
    bm.normal_update()
    for v in bm.verts:
        n = v.normal
        if n.length < 0.5:
            continue
        z = n
        xh = V(1, 0, 0) if abs(z.x) < 0.9 else V(0, 1, 0)
        x = (xh - z * xh.dot(z)).normalized()
        y = z.cross(x)
        o = v.co + n * dist * 0.02
        occ = 0.0
        for dx, dy, dz in dirs:
            d = x * dx + y * dy + z * dz
            hit = bvh.ray_cast(o, d, dist)
            if hit[0] is not None:
                occ += 1.0 - (hit[3] / dist) ** 0.7
        ao = 1.0 - strength * occ / rays
        ao = ao * ao * 0.35 + ao * 0.65
        c = v[col]
        v[col] = (c[0] * ao, c[1] * ao, c[2] * ao, 1.0)


def compact_glb(path):
    """Normals int8, weights/colours uint8, joints uint8, indices uint16 (KHR_mesh_quantization)."""
    data = open(path, "rb").read()
    off, js, binb = 12, None, None
    while off < len(data):
        ln, typ = struct.unpack_from("<II", data, off)
        off += 8
        if typ == 0x4E4F534A:
            js = json.loads(data[off:off + ln])
        elif typ == 0x004E4942:
            binb = data[off:off + ln]
        off += ln
    acc_, bvs = js["accessors"], js["bufferViews"]
    CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
    usage = {}
    for m in js["meshes"]:
        for p in m["primitives"]:
            for k, i in p["attributes"].items():
                usage[i] = k
            if "indices" in p:
                usage[p["indices"]] = "INDICES"
    out = bytearray()
    views = []

    def add_view(raw, stride=None, target=None):
        while len(out) % 4:
            out.append(0)
        bv = {"buffer": 0, "byteOffset": len(out), "byteLength": len(raw)}
        if stride:
            bv["byteStride"] = stride
        if target:
            bv["target"] = target
        out.extend(raw)
        views.append(bv)
        return len(views) - 1

    def read(i):
        a = acc_[i]
        bv = bvs[a["bufferView"]]
        dt = np.dtype(CT[a["componentType"]])
        nc = NC[a["type"]]
        start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = bv.get("byteStride", dt.itemsize * nc)
        if stride == dt.itemsize * nc:
            return np.frombuffer(binb, dtype=dt, count=a["count"] * nc, offset=start).reshape(a["count"], nc).copy()
        rows = [np.frombuffer(binb, dtype=dt, count=nc, offset=start + r * stride) for r in range(a["count"])]
        return np.array(rows)

    for img in js.get("images", []):
        if "bufferView" in img:
            bv = bvs[img["bufferView"]]
            s = bv.get("byteOffset", 0)
            img["bufferView"] = add_view(binb[s:s + bv["byteLength"]])
    for i, a in enumerate(acc_):
        if "bufferView" not in a:
            continue
        arr = read(i)
        sem = usage.get(i, "")
        a["byteOffset"] = 0
        if sem == "NORMAL":
            q = np.clip(np.round(arr * 127.0), -127, 127).astype(np.int8)
            q4 = np.zeros((len(q), 4), np.int8)
            q4[:, :3] = q
            a.update(componentType=5120, normalized=True)
            a.pop("min", None)
            a.pop("max", None)
            a["bufferView"] = add_view(q4.tobytes(), stride=4, target=34962)
        elif sem.startswith("WEIGHTS"):
            f = arr.astype(np.float64)
            s = f.sum(1, keepdims=True)
            s[s == 0] = 1.0
            q = np.floor(f / s * 255.0 + 0.5).astype(np.int32)
            q[np.arange(len(q)), np.argmax(q, 1)] += 255 - q.sum(1)
            q = np.clip(q, 0, 255).astype(np.uint8)
            a.update(componentType=5121, normalized=True)
            a.pop("min", None)
            a.pop("max", None)
            a["bufferView"] = add_view(q.tobytes(), target=34962)
        elif sem.startswith("COLOR") and a["componentType"] in (5126, 5123):
            f = arr.astype(np.float64) / (65535.0 if a["componentType"] == 5123 else 1.0)
            q = np.clip(np.round(f * 255.0), 0, 255).astype(np.uint8)
            if q.shape[1] == 3:
                q = np.concatenate([q, np.full((len(q), 1), 255, np.uint8)], 1)
                a["type"] = "VEC4"
            a.update(componentType=5121, normalized=True)
            a.pop("min", None)
            a.pop("max", None)
            a["bufferView"] = add_view(q.tobytes(), target=34962)
        elif sem.startswith("JOINTS") and int(arr.max()) < 256:
            a["componentType"] = 5121
            a["bufferView"] = add_view(arr.astype(np.uint8).tobytes(), target=34962)
        elif sem == "INDICES":
            mx = int(arr.max()) if arr.size else 0
            dt = np.uint16 if mx < 65535 else np.uint32
            a["componentType"] = 5123 if dt is np.uint16 else 5125
            a["bufferView"] = add_view(arr.astype(dt).tobytes(), target=34963)
        else:
            a["bufferView"] = add_view(arr.tobytes(), target=34962 if sem else None)
    js["bufferViews"] = views
    js["buffers"] = [{"byteLength": len(out)}]
    for key in ("extensionsUsed", "extensionsRequired"):
        js[key] = sorted(set(js.get(key, [])) | {"KHR_mesh_quantization"})
    jb = json.dumps(js, separators=(",", ":")).encode()
    jb += b" " * ((4 - len(jb) % 4) % 4)
    while len(out) % 4:
        out.append(0)
    total = 12 + 8 + len(jb) + 8 + len(out)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(jb), 0x4E4F534A))
        fh.write(jb)
        fh.write(struct.pack("<II", len(out), 0x004E4942))
        fh.write(bytes(out))


# =============================================================================
# Shared animation shapes
# =============================================================================
def swim_wave(chain, ph, amp=0.18, lag=0.9, grow=1.0, axis=2, pitch=None):
    """Travelling body wave along a bone chain (yaw about Z by default)."""
    pose = {}
    n = len(chain)
    for i, b in enumerate(chain):
        k = (i + 1) / n
        a = amp * (0.35 + 0.65 * k ** grow) * math.sin(TAU * ph - i * lag)
        r = [0.0, 0.0, 0.0]
        r[axis] = a
        if pitch:
            r[1] += pitch * math.sin(TAU * ph - i * lag + 1.2) * k
        pose[b] = tuple(r)
    return pose
