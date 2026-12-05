import earcut from 'earcut';
import { BASE_KINDS, HAB_CELLS, type BaseKind } from '../game/europa';

/**
 * The Europa base in 3D: the hulls (Colin, Dec 5, 2026: "take a pass on the europa buildings next.
 * outside and inside. use the art as reference. make sure you account for modular pieces", and "make
 * sure the connectors between buildings integrate with the 3d models. and work seamlessly inside and
 * out").
 *
 * One model of the base serves both views:
 *  - outside (src/scene/europaScene.ts), the hulls with their windows, brass and frost, and through
 *    the windows the rooms' insides;
 *  - inside (src/interior/europaBaseLevel.ts), the same rooms cut away at the playfield, so you walk
 *    in front of their back walls, floors and ceilings, and through the very collars you saw outside.
 *
 * The layout decides the joins, as the inside's map does (buildEuropaLevel): rooms side by side get
 * a collar at door height (the inside's doorway, rows 2-4 of 6), rooms stacked get one round the
 * ladder (tile 4 of 8). The hulls are built here, with their doors and hatches cut where those
 * collars are; the brass, the collars, the anchors and the frost come from the Blender kit
 * (scripts/build_europa_base_kit.py), whose numbers these match.
 *
 * Units are grid cells; axes X right, Y up (minus the grid's y), Z toward the camera. The renderer
 * (src/scene/base3d.ts) scales them: 112 world units a cell outside, 8 x 6 tiles inside.
 */

export const INSET = 0.06;
export const HD = 0.42;
export const BEV = 0.1;
export const DOOR_Y = 0.5833;
export const DOOR_R = 0.25;
export const HATCH_X = 0.5625;
export const HATCH_R = 0.14;
export const IN_X = 0.125;
export const IN_Y = 1 / 6;
/** How far back the rooms' back walls are (and forward their fronts). */
export const IHD = 0.34;

export type RoomKind3D = BaseKind | 'hab';
type Win = ['rect', number, number, number, number, number] | ['circle', number, number, number];

/** Each kind's size, corner radius and windows (the same as the kit's KINDS). */
export const ROOM3D: Record<RoomKind3D, { w: number; h: number; r: number; windows: Win[] }> = {
  corridor: { w: 1, h: 1, r: 0.3, windows: [['circle', 0.5, 0.5, 0.16]] },
  workshop: { w: 2, h: 1, r: 0.34, windows: [['rect', 0.2, 1.8, 0.335, 0.66, 0.1]] },
  greenhouse: { w: 2, h: 1, r: 0.34, windows: [['rect', 0.208, 1.792, 0.388, 0.622, 0.08]] },
  moonpool: { w: 2, h: 1, r: 0.34, windows: [['rect', 0.234, 1.766, 0.329, 0.61, 0.1]] },
  tankroom: { w: 1, h: 2, r: 0.34, windows: [['rect', 0.3, 0.682, 0.33, 1.676, 0.15]] },
  hab: { w: 3, h: 2, r: 0.5, windows: [['circle', 0.88, 0.95, 0.3], ['circle', 2.12, 0.95, 0.3]] },
};

/** The kinds' order in the hull's room tag (base3d.ts reads it). */
export const ROOM_ORDER: RoomKind3D[] = ['hab', 'corridor', 'workshop', 'greenhouse', 'tankroom', 'moonpool'];

export interface Room3D {
  kind: RoomKind3D;
  gx: number;
  gy: number;
}

/** What a vertex is (its colour's alpha), for the shader. */
export const K_SHELL = 0;
export const K_KIT = 1;
export const K_IN_SHELL = 2;
export const K_IN_KIT = 3;
export const K_BACK = 4;

export class Geo {
  pos: number[] = [];
  norm: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  get count(): number {
    return this.pos.length / 3;
  }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: readonly number[], kind: number, u = 0, w = 0): number {
    this.pos.push(x, y, z);
    this.norm.push(nx, ny, nz);
    this.col.push(c[0], c[1], c[2], kind);
    this.uv.push(u, w);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }
  quad(a: number, b: number, c: number, d: number): void {
    this.idx.push(a, b, c, a, c, d);
  }
}

/** A kit part (positions, normals, linear colours, indices), from backdrop3d's loadKit. */
export interface KitMesh {
  pos: Float32Array;
  norm: Float32Array;
  col: Float32Array;
  index: Uint32Array;
}

export interface BaseLayout {
  rooms: Room3D[];
  /** Collars: at (x, y) on the boundary between two cells, across ('h') or up and down ('v'). */
  joints: { x: number; y: number; dir: 'h' | 'v' }[];
  signature: string;
}

const cellsOf = (r: Room3D): [number, number][] => {
  const d = ROOM3D[r.kind];
  const out: [number, number][] = [];
  for (let i = 0; i < d.w; i++) for (let j = 0; j < d.h; j++) out.push([r.gx + i, r.gy + j]);
  return out;
};

/** The hab and the built pieces, and where they join. */
export function baseLayout(pieces: { kind: BaseKind; gx: number; gy: number; progress?: number }[]): BaseLayout {
  const rooms: Room3D[] = [{ kind: 'hab', gx: HAB_CELLS.c0, gy: HAB_CELLS.r0 }, ...pieces.filter((p) => p.progress === undefined).map((p) => ({ kind: p.kind, gx: p.gx, gy: p.gy }))];
  const owner = new Map<string, Room3D>();
  for (const r of rooms) for (const [x, y] of cellsOf(r)) owner.set(`${x},${y}`, r);
  const joints: BaseLayout['joints'] = [];
  for (const r of rooms)
    for (const [x, y] of cellsOf(r)) {
      const east = owner.get(`${x + 1},${y}`);
      if (east && east !== r) joints.push({ x: x + 1, y: y + DOOR_Y, dir: 'h' });
      const below = owner.get(`${x},${y + 1}`);
      if (below && below !== r) joints.push({ x: x + HATCH_X, y: y + 1, dir: 'v' });
    }
  const signature = rooms.map((r) => `${r.kind}:${r.gx},${r.gy}`).join('|');
  return { rooms, joints, signature };
}

// ---------------------------------------------------------------------------
// Colour
// ---------------------------------------------------------------------------

function hash(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fy = y - yi;
  const fz = z - zi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
const lin = (h: number): [number, number, number] => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255].map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
const GUN = lin(0x7d7c78);
const GUN_DK = lin(0x4f4d49);
const STEEL_IN = lin(0x4e4a45);
const DECK = lin(0x3a3632);

/** Watercolour gunmetal, mottled (linear). */
function gunAt(x: number, y: number, z: number): number[] {
  const m = vnoise(x * 6, y * 6, z * 6) * 0.65 + vnoise(x * 17 + 3, y * 17, z * 17) * 0.35;
  const k = Math.min(1, Math.max(0, m * 1.5 - 0.15));
  return [0, 1, 2].map((i) => GUN_DK[i] + (GUN[i] - GUN_DK[i]) * k);
}
function steelAt(x: number, y: number, z: number): number[] {
  const m = 0.85 + 0.3 * vnoise(x * 9, y * 9, z * 9);
  return STEEL_IN.map((c) => c * m);
}

// ---------------------------------------------------------------------------
// Outlines
// ---------------------------------------------------------------------------

type Pt = { x: number; y: number; nx: number; ny: number };

/** A rounded rectangle (grid x, y down), going round with its outward normals. */
function rrPath(x0: number, x1: number, y0: number, y1: number, r: number, step = 0.025): Pt[] {
  r = Math.min(r, (x1 - x0) / 2 - 1e-4, (y1 - y0) / 2 - 1e-4);
  const out: Pt[] = [];
  const corners: [number, number, number][] = [
    [x1 - r, y0 + r, -90],
    [x1 - r, y1 - r, 0],
    [x0 + r, y1 - r, 90],
    [x0 + r, y0 + r, 180],
  ];
  corners.forEach(([cx, cy, a0], i) => {
    const n = Math.max(3, Math.ceil((r * Math.PI) / 2 / step));
    for (let k = 0; k <= n; k++) {
      const a = ((a0 + (90 * k) / n) * Math.PI) / 180;
      out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) });
    }
    const [ncx, ncy] = corners[(i + 1) % 4];
    const a = ((a0 + 90) * Math.PI) / 180;
    const ex = out[out.length - 1].x;
    const ey = out[out.length - 1].y;
    const sx = ncx + Math.cos(a) * r;
    const sy = ncy + Math.sin(a) * r;
    const m = Math.floor(Math.hypot(sx - ex, sy - ey) / step);
    for (let k = 1; k < m; k++) out.push({ x: ex + ((sx - ex) * k) / m, y: ey + ((sy - ey) * k) / m, nx: Math.cos(a), ny: Math.sin(a) });
  });
  return out;
}
function circlePath(cx: number, cy: number, r: number, n = 40): Pt[] {
  const out: Pt[] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) });
  }
  return out;
}
function winPath(w: Win, ox: number, oy: number): Pt[] {
  return w[0] === 'rect' ? rrPath(ox + w[1], ox + w[2], oy + w[3], oy + w[4], w[5], 0.02) : circlePath(ox + w[1], oy + w[2], w[3], 48);
}

// ---------------------------------------------------------------------------
// The hulls
// ---------------------------------------------------------------------------

interface Opening {
  /** 'side': a door in a side wall (y its centre, x the wall's side: -1 west, 1 east). 'cap': a hatch in the top (-1) or bottom (1). */
  type: 'side' | 'cap';
  at: number;
  side: -1 | 1;
}

/** The doors and hatches of a room, from the joints on its edges. */
function openingsOf(r: Room3D, layout: BaseLayout): Opening[] {
  const d = ROOM3D[r.kind];
  const out: Opening[] = [];
  for (const j of layout.joints) {
    if (j.dir === 'h') {
      if (j.y < r.gy || j.y > r.gy + d.h) continue;
      if (Math.abs(j.x - r.gx) < 1e-6) out.push({ type: 'side', at: j.y, side: -1 });
      if (Math.abs(j.x - (r.gx + d.w)) < 1e-6) out.push({ type: 'side', at: j.y, side: 1 });
    } else {
      if (j.x < r.gx || j.x > r.gx + d.w) continue;
      if (Math.abs(j.y - r.gy) < 1e-6) out.push({ type: 'cap', at: j.x, side: -1 });
      if (Math.abs(j.y - (r.gy + d.h)) < 1e-6) out.push({ type: 'cap', at: j.x, side: 1 });
    }
  }
  return out;
}

/** Is (x, y, z) in an opening's hole (r: the hole's radius; edge: the wall's x or y)? */
function inHole(o: Opening, x: number, y: number, z: number, r: number, x0: number, x1: number, y0: number, y1: number): boolean {
  if (o.type === 'side') {
    const wallX = o.side < 0 ? x0 : x1;
    if (Math.abs(x - wallX) > 0.3) return false;
    return (y - o.at) ** 2 + z * z < r * r;
  }
  const wallY = o.side < 0 ? y0 : y1;
  if (Math.abs(y - wallY) > 0.3) return false;
  return (x - o.at) ** 2 + z * z < r * r;
}

/**
 * A rounded box's skin: the outline swept from back to front through these rings (z, and how far
 * in from the outline, and the normal's tilt toward z), skipping the openings.
 */
function sweepSkin(geo: Geo, path: Pt[], rings: { z: number; inset: number; t: number }[], holes: (x: number, y: number, z: number) => boolean, inward: boolean, colour: (x: number, y: number, z: number) => number[], kind: number): void {
  const ids: number[][] = [];
  for (const ring of rings) {
    const row: number[] = [];
    for (const p of path) {
      const x = p.x - p.nx * ring.inset;
      const y = p.y - p.ny * ring.inset;
      const c = Math.cos(ring.t);
      let nx = p.nx * c;
      let ny = p.ny * c;
      let nz = Math.sin(ring.t);
      if (inward) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      row.push(geo.v(x, -y, ring.z, nx, -ny, nz, colour(x, y, ring.z), kind));
    }
    ids.push(row);
  }
  const P = geo.pos;
  for (let i = 0; i + 1 < rings.length; i++)
    for (let k = 0; k < path.length; k++) {
      const k2 = (k + 1) % path.length;
      const a = ids[i][k];
      const b = ids[i][k2];
      const c = ids[i + 1][k2];
      const d = ids[i + 1][k];
      // The quad's middle, in grid space.
      const mx = (P[a * 3] + P[b * 3] + P[c * 3] + P[d * 3]) / 4;
      const my = -(P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1] + P[d * 3 + 1]) / 4;
      const mz = (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2] + P[d * 3 + 2]) / 4;
      if (holes(mx, my, mz)) continue;
      if (inward) geo.quad(a, d, c, b);
      else geo.quad(a, b, c, d);
    }
}

/** A flat face at z with holes, facing +z (front) or -z. */
function face(geo: Geo, outline: Pt[], holes: Pt[][], z: number, front: boolean, colour: (x: number, y: number, z: number) => number[], kind: number): void {
  const flat: number[] = [];
  const holeIdx: number[] = [];
  const pts: Pt[] = [];
  for (const p of outline) {
    flat.push(p.x, p.y);
    pts.push(p);
  }
  for (const h of holes) {
    holeIdx.push(pts.length);
    for (const p of h) {
      flat.push(p.x, p.y);
      pts.push(p);
    }
  }
  const tris = earcut(flat, holeIdx.length ? holeIdx : undefined);
  const base = geo.count;
  for (const p of pts) geo.v(p.x, -p.y, z, 0, 0, front ? 1 : -1, colour(p.x, p.y, z), kind);
  for (let i = 0; i < tris.length; i += 3) {
    // earcut's winding is in (x, y-down); flip for y-up when facing the camera.
    if (front) geo.tri(base + tris[i], base + tris[i + 2], base + tris[i + 1]);
    else geo.tri(base + tris[i], base + tris[i + 1], base + tris[i + 2]);
  }
}

const insetPath = (p: Pt[], d: number): Pt[] => p.map((q) => ({ x: q.x - q.nx * d, y: q.y - q.ny * d, nx: q.nx, ny: q.ny }));

/** One room's outer hull (with its windows' reveals) into `out`, and its inside into `inn` and `back`. */
function room(r: Room3D, layout: BaseLayout, out: Geo, inn: Geo, back: Geo): void {
  const d = ROOM3D[r.kind];
  const openings = openingsOf(r, layout);
  // ---- Outside ----
  const x0 = r.gx + INSET;
  const x1 = r.gx + d.w - INSET;
  const y0 = r.gy + INSET;
  const y1 = r.gy + d.h - INSET;
  const outline = rrPath(x0, x1, y0, y1, d.r);
  const rings: { z: number; inset: number; t: number }[] = [];
  const NB = 4;
  for (let k = 0; k <= NB; k++) {
    const t = (-Math.PI / 2) * (1 - k / NB);
    rings.push({ z: -(HD - BEV) + BEV * Math.sin(t), inset: BEV * (1 - Math.cos(t)), t });
  }
  const NS = 14;
  for (let k = 1; k < NS; k++) rings.push({ z: -(HD - BEV) + ((2 * (HD - BEV)) * k) / NS, inset: 0, t: 0 });
  for (let k = 0; k <= NB; k++) {
    const t = (Math.PI / 2) * (k / NB);
    rings.push({ z: HD - BEV + BEV * Math.sin(t), inset: BEV * (1 - Math.cos(t)), t });
  }
  const outerHole = (x: number, y: number, z: number) => openings.some((o) => inHole(o, x, y, z, o.type === 'side' ? DOOR_R : HATCH_R, x0, x1, y0, y1));
  sweepSkin(out, outline, rings, outerHole, false, gunAt, K_SHELL);
  const faceOutline = insetPath(outline, BEV);
  const wins = d.windows.map((w) => winPath(w, r.gx, r.gy));
  face(out, faceOutline, wins, HD, true, gunAt, K_SHELL);
  face(out, faceOutline, [], -HD, false, gunAt, K_SHELL);
  // The windows' reveals, through the hull's wall to the inside.
  for (const w of wins) sweepSkin(out, w, [{ z: IHD - 0.02, inset: 0, t: 0 }, { z: HD, inset: 0, t: 0 }], () => false, true, gunAt, K_SHELL);

  // ---- Inside ----
  const ix0 = r.gx + IN_X;
  const ix1 = r.gx + d.w - IN_X;
  const iy0 = r.gy + IN_Y;
  const iy1 = r.gy + d.h - IN_Y;
  const inline = rrPath(ix0, ix1, iy0, iy1, 0.05, 0.03);
  const irings: { z: number; inset: number; t: number }[] = [];
  const NI = 12;
  for (let k = 0; k <= NI; k++) irings.push({ z: -IHD + ((2 * IHD) * k) / NI, inset: 0, t: 0 });
  const innerHole = (x: number, y: number, z: number) => openings.some((o) => inHole(o, x, y, z, o.type === 'side' ? DOOR_R - 0.018 : HATCH_R - 0.016, ix0, ix1, iy0, iy1));
  // Floors darker, walls and ceilings the inside's steel.
  sweepSkin(inn, inline, irings, innerHole, true, (x, y, z) => (y > iy1 - 0.02 ? DECK.map((c) => c * (0.85 + 0.3 * vnoise(x * 20, z * 20, 1))) : steelAt(x, y, z)), K_IN_SHELL);
  // The upper floors (a grating at each level's floor), for the two-level rooms.
  for (let k = 1; k < d.h; k++) {
    const gy = r.gy + k - IN_Y;
    const a = inn.v(ix0, -gy, -IHD, 0, 1, 0, DECK, K_IN_SHELL);
    const b = inn.v(ix1, -gy, -IHD, 0, 1, 0, DECK, K_IN_SHELL);
    const c = inn.v(ix1, -gy, IHD, 0, 1, 0, DECK, K_IN_SHELL);
    const e = inn.v(ix0, -gy, IHD, 0, 1, 0, DECK, K_IN_SHELL);
    inn.quad(a, b, c, e);
    const gb = gy + 0.035;
    const a2 = inn.v(ix0, -gb, -IHD, 0, -1, 0, GUN_DK, K_IN_SHELL);
    const b2 = inn.v(ix1, -gb, -IHD, 0, -1, 0, GUN_DK, K_IN_SHELL);
    const c2 = inn.v(ix1, -gb, IHD, 0, -1, 0, GUN_DK, K_IN_SHELL);
    const e2 = inn.v(ix0, -gb, IHD, 0, -1, 0, GUN_DK, K_IN_SHELL);
    inn.quad(a2, e2, c2, b2);
  }
  // The back wall: the room's painting (src/art/europa/inside_<kind>.webp), once per cell, as the
  // painted walls were inside.
  for (let i = 0; i < d.w; i++)
    for (let j = 0; j < d.h; j++) {
      const cx0 = Math.max(ix0, r.gx + i);
      const cx1 = Math.min(ix1, r.gx + i + 1);
      const cy0 = Math.max(iy0, r.gy + j);
      const cy1 = Math.min(iy1, r.gy + j + 1);
      const u = (x: number) => x - (r.gx + i);
      const v = (y: number) => y - (r.gy + j);
      const z = -IHD + 0.004;
      const w = [1, 1, 1];
      const a = back.v(cx0, -cy0, z, 0, 0, 1, w, K_BACK, u(cx0), v(cy0));
      const b = back.v(cx1, -cy0, z, 0, 0, 1, w, K_BACK, u(cx1), v(cy0));
      const c = back.v(cx1, -cy1, z, 0, 0, 1, w, K_BACK, u(cx1), v(cy1));
      const e = back.v(cx0, -cy1, z, 0, 0, 1, w, K_BACK, u(cx0), v(cy1));
      back.quad(a, e, c, b);
    }
}

/** Copy a kit part in at (x, y) grid, scaled (sx, sy) and flagged `kind`. */
export function placeKit(geo: Geo, m: KitMesh, x: number, y: number, kind: number, sy = 1): void {
  const base = geo.count;
  for (let i = 0; i < m.pos.length / 3; i++) {
    geo.v(x + m.pos[i * 3], -y + m.pos[i * 3 + 1] * sy, m.pos[i * 3 + 2], m.norm[i * 3], m.norm[i * 3 + 1], m.norm[i * 3 + 2], [m.col[i * 4], m.col[i * 4 + 1], m.col[i * 4 + 2]], kind);
  }
  for (let i = 0; i < m.index.length; i++) geo.idx.push(base + m.index[i]);
}

export interface BaseGeometry {
  /** The outside: hulls, brass, collars, anchors, frost. */
  out: Geo;
  /** The inside: walls, floors, ceilings, the collars' tunnels. */
  inn: Geo;
  /** The back walls, by room kind (each its own painting). */
  back: Map<RoomKind3D, Geo>;
}

/**
 * Build the whole base. `kit`: the Blender kit's parts by name; `iceY(x)`: the ice's underside at
 * grid x, in grid y (negative: above the top row), for the anchors.
 */
export function buildBase(layout: BaseLayout, kit: Map<string, KitMesh>, iceY: (x: number) => number): BaseGeometry {
  const out = new Geo();
  const inn = new Geo();
  const back = new Map<RoomKind3D, Geo>();
  const owner = new Set<string>();
  for (const r of layout.rooms) for (const [x, y] of cellsOf(r)) owner.add(`${x},${y}`);
  for (const r of layout.rooms) {
    let b = back.get(r.kind);
    if (!b) back.set(r.kind, (b = new Geo()));
    const from = out.count;
    room(r, layout, out, inn, b);
    const dress = kit.get(`dress_${r.kind}`);
    if (dress) placeKit(out, dress, r.gx, r.gy, K_KIT);
    // The hull and its brass know their room (for the weathering and the nameplate, base3d.ts):
    // u = gx + kind / 10 + 0.05, v = gy + 0.5. (Untagged vertices have v = 0.)
    const tu = r.gx + ROOM_ORDER.indexOf(r.kind) / 10 + 0.05;
    for (let i = from; i < out.count; i++) {
      out.uv[i * 2] = tu;
      out.uv[i * 2 + 1] = r.gy + 0.5;
    }
    const d = ROOM3D[r.kind];
    // Frost where nothing sits on top.
    let open = true;
    for (let i = 0; i < d.w; i++) if (owner.has(`${r.gx + i},${r.gy - 1}`)) open = false;
    const frost = kit.get(`frost_${r.kind}`);
    if (open && frost) placeKit(out, frost, r.gx, r.gy, K_KIT);
    // The top row hangs from the ice (the hab from its own struts).
    if (r.gy === 0 && r.kind !== 'hab') {
      const xs = d.w === 1 ? [r.gx + 0.5] : [r.gx + 0.45, r.gx + d.w - 0.45];
      const seg = kit.get('anchor_seg');
      const foot = kit.get('anchor_foot');
      const cap = kit.get('anchor_cap');
      for (const x of xs) {
        const top = iceY(x);
        const bottom = r.gy + INSET;
        if (!(top < bottom - 0.05)) continue;
        if (foot) placeKit(out, foot, x, bottom, K_KIT);
        if (cap) placeKit(out, cap, x, top, K_KIT);
        if (!seg) continue;
        let y = bottom;
        while (y - top > 1e-3) {
          const len = Math.min(0.25, y - top);
          placeKit(out, seg, x, y, K_KIT, len / 0.25);
          y -= len;
        }
      }
    }
  }
  for (const j of layout.joints) {
    const o = kit.get(j.dir === 'h' ? 'joint_h' : 'joint_v');
    const i = kit.get(j.dir === 'h' ? 'joint_h__in' : 'joint_v__in');
    if (o) placeKit(out, o, j.x, j.y, K_KIT);
    if (i) placeKit(inn, i, j.x, j.y, K_IN_KIT);
  }
  return { out, inn, back };
}

/** Grid size of a kind (for callers that only know the piece). */
export const sizeOf = (k: RoomKind3D): { w: number; h: number } => (k === 'hab' ? { w: 3, h: 2 } : { w: BASE_KINDS[k].w, h: BASE_KINDS[k].h });
