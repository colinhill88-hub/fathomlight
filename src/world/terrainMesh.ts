import { ABYSS, ceilY, EUROPA_W, floorY, OPEN, PLUME_FIELD } from './europaTerrain';
import { groundY, rockSolid, WORLD_H, WORLD_W, WORLD_X0 } from './terrain';

/**
 * Earth's terrain as 3D geometry (Colin, Dec 4, 2026: "I want to do all earth's terrain in one big
 * pass"). Pure data, no GL: src/scene/terrain3d.ts draws it, and scripts/test-terrain-seam.mjs
 * checks it against the collision.
 *
 * The playfield is the plane Z = 0 and the terrain is a slab of rock built around it, from the very
 * function the game collides with (`rockSolid`, which is `isSolid` without the gate, the kelp walls
 * and the wrecks), so what you see and what you bump into can't drift apart:
 *
 *  - The cut face (kind 1): the rock's cross-section at Z = 0, traced with marching squares on a
 *    16-unit grid, with every crossing refined by bisection to half a unit.
 *  - The sides (kind 0): every outline extruded straight back into the screen, and leaning into the
 *    rock as it goes (more on walls and ceilings than on floors), with noise for rough rock. At
 *    Z = 0 they are exactly the outline. Floors become ground you see the top of; ceilings, roofs
 *    you see from below.
 *  - The back walls (kind 2): wherever water has rock above it (caves, tunnels, under the ledge),
 *    a rock wall closes the hollow behind the playfield. At a cave's mouth it falls back and fades,
 *    so there's no hard edge where the roof ends.
 *  - The lip (kind 3): on open seabed only, a rounded edge of ground in front of the playfield
 *    (Z > 0) that slopes down, so it never rises above the ground line and never hides a cave.
 *
 * Built in tiles of TILE units (and the lip in strips of TILE), each on its own, deterministic, and
 * matching its neighbours exactly at the edges.
 *
 * Axes as the backdrop's: X = world x, Y = -world y (up), Z out of the screen.
 */

export const TILE = 1024;
export const CELL = 16;
/** How far back the sides go. */
export const SIDE_DEPTH = 720;
const DEPTHS = [0, 14, 40, 85, 150, 240, 360, 520, SIDE_DEPTH];
/** How deep the lip comes forward on open seabed. */
const LIP = 86;
/** Extra columns on each side of a tile (for the back wall's blur and normals). */
const MARGIN = 13;
/** How far above a water cell rock still counts as its roof (cells). */
const ROOF_LOOK = 32;
const ABOVE = ROOF_LOOK + MARGIN;
const N = TILE / CELL;

export const KIND_SIDE = 0;
export const KIND_CUT = 1;
export const KIND_BACK = 2;
export const KIND_LIP = 3;

export interface TileMesh {
  /** x, y, z per vertex (3D axes). */
  pos: Float32Array;
  norm: Float32Array;
  /** r, g, b (display values, 0..1) and the kind. */
  col: Float32Array;
  /**
   * Per vertex, for the oblique view (terrain3d.ts): which way it rises with depth (x, y in 3D, per
   * unit of the view's rise) and how far at most (world units). Walls and ceilings rise no further
   * than their own rock goes, so the cut face in front always covers them.
   */
  rise: Float32Array;
  index: Uint32Array;
}

/** Which tiles exist (world bounds, in tile indices). */
export const TILE_I0 = Math.floor((WORLD_X0 - 200) / TILE);
export const TILE_I1 = Math.floor((WORLD_W + 200) / TILE);
export const TILE_J0 = -1;
export const TILE_J1 = Math.floor((WORLD_H + 400) / TILE);

// ---------------------------------------------------------------------------
// Noise (the same value noise as the backdrop's)
// ---------------------------------------------------------------------------

function hash2(x: number, y: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number, oct = 3): number {
  let s = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    s += amp * (vnoise(x * f + i * 17.3, y * f - i * 9.1) * 2 - 1);
    f *= 2.03;
    amp *= 0.5;
  }
  return s;
}
const smooth = (t: number) => {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
};
const gy = (x: number) => groundY(Math.max(WORLD_X0, Math.min(WORLD_W, x)));

// ---------------------------------------------------------------------------
// Materials, by biome
// ---------------------------------------------------------------------------

type RGB = [number, number, number];
/** [from x, rock, floor] - each biome's rock and its floor (sand, silt, sediment). */
const BIOMES: [number, RGB, RGB][] = [
  [-99999, [0.36, 0.38, 0.38], [0.6, 0.57, 0.48]], // the Kestrel basin: shale, grey silt
  [0, [0.46, 0.47, 0.44], [0.8, 0.72, 0.54]], // the sunlit shallows: limestone, pale sand
  [5000, [0.34, 0.39, 0.4], [0.62, 0.6, 0.52]], // the grotto: dark stone, silt
  [6900, [0.44, 0.45, 0.42], [0.74, 0.68, 0.52]], // the seagrass meadow
  [8340, [0.34, 0.39, 0.4], [0.6, 0.58, 0.5]], // the island's cliff and the cave
  [9960, [0.32, 0.34, 0.31], [0.43, 0.41, 0.31]], // the kelp forest: dark rock, olive silt
  [14800, [0.27, 0.32, 0.33], [0.38, 0.39, 0.36]], // the kelp caves
  [19550, [0.36, 0.35, 0.33], [0.5, 0.49, 0.44]], // the wreck shelf: grey silt, rust
  [26870, [0.22, 0.26, 0.29], [0.4, 0.4, 0.37]], // the trench: basalt, pale sediment
];
const BLEND = 260;

function biome(x: number): [RGB, RGB] {
  let i = 0;
  while (i + 1 < BIOMES.length && x >= BIOMES[i + 1][0]) i++;
  const [, r0, f0] = BIOMES[i];
  const next = BIOMES[i + 1];
  if (!next) return [r0, f0];
  const t = smooth((x - (next[0] - BLEND)) / (2 * BLEND));
  if (t <= 0) return [r0, f0];
  const mix = (a: RGB, b: RGB): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  return [mix(r0, next[1]), mix(f0, next[2])];
}
const mixRGB = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * A world's terrain, for building: what is solid, where its seabed is (for the lip and what stands
 * on it), its colours, and whether its hollows get back walls.
 */
export interface TerrainWorld {
  id: 'earth' | 'europa';
  solid: (x: number, y: number) => boolean;
  /** The seabed line (world y) at x. */
  ground: (x: number) => number;
  /** The colours of rock (walls, ceilings) and of floor (what faces up) at a point. */
  material: (x: number, y: number) => [RGB, RGB];
  /** The colour of the cut face (the cross-section at the playfield). */
  cutColour: (x: number, y: number) => RGB;
  /** Close the hollows (water with rock above it) behind the playfield. */
  backWalls: boolean;
  x0: number;
  x1: number;
  /** Which tiles exist (tile indices). */
  tiles: { i0: number; i1: number; j0: number; j1: number };
}

export const EARTH_TERRAIN: TerrainWorld = {
  id: 'earth',
  solid: rockSolid,
  ground: gy,
  material: (x) => biome(x),
  cutColour: (x, y) => {
    const [rock] = biome(x);
    // Strata: faint bands, broken up.
    const band = 0.92 + 0.08 * Math.sin(y * 0.045 + fbm(x * 0.004, y * 0.004) * 6);
    const k = 0.78 * band * (0.92 + 0.16 * fbm(x * 0.017, y * 0.017));
    return [rock[0] * k, rock[1] * k, rock[2] * k];
  },
  backWalls: true,
  x0: WORLD_X0,
  x1: WORLD_W,
  tiles: { i0: TILE_I0, i1: TILE_I1, j0: TILE_J0, j1: TILE_J1 },
};

// ---- Europa (Colin, Dec 4, 2026: "start on europa now") ----

/** The top of Europa's ice: kilometres up, except the thin, snowy ice over the plume fields. */
const iceTop = (x: number) => (x > PLUME_FIELD.x0 - 60 ? -70 + Math.sin(x * 0.013) * 8 : -3000);
const euCeil = (x: number) => ceilY(Math.max(0, Math.min(EUROPA_W, x)));
const euFloor = (x: number) => floorY(Math.max(0, Math.min(EUROPA_W, x)));

/** Europa's ice and rock: europaSolid without the song seals and the floes (drawn on their own), and nothing above the ice's top. */
export function europaRock(x: number, y: number): boolean {
  if (y < iceTop(x)) return false;
  if (x < 60 || x > EUROPA_W - 60 || x > PLUME_FIELD.x1 + 40) return true;
  const c = ceilY(x);
  if (c !== OPEN && y < c) return true;
  return y > floorY(x);
}

/** Is this point (in or by the solid) ice, rather than the seabed's rock? */
function isIce(x: number, y: number): boolean {
  const c = euCeil(x);
  const f = euFloor(x);
  if (c === OPEN) return y < 0;
  return y < (c + f) / 2;
}

// Pale grey-blue ice (never cyan: that's the Choir's) and dark basalt with rime on its flats.
const ICE_WALL: RGB = [0.27, 0.42, 0.53];
const ICE_TOP: RGB = [0.82, 0.88, 0.92];
const ICE_DARK: RGB = [0.04, 0.09, 0.14];
const BASALT: RGB = [0.17, 0.21, 0.25];
const RIME: RGB = [0.36, 0.44, 0.5];
const BASALT_DARK: RGB = [0.07, 0.09, 0.11];

export const EUROPA_TERRAIN: TerrainWorld = {
  id: 'europa',
  solid: europaRock,
  ground: euFloor,
  material: (x, y) => (isIce(x, y) ? [ICE_WALL, ICE_TOP] : [BASALT, RIME]),
  cutColour: (x, y) => {
    const n = 0.9 + 0.2 * fbm(x * 0.015, y * 0.015);
    if (isIce(x, y)) {
      // Clear at the underside, darker deeper into the ice, as the painted ice was.
      const c = euCeil(x);
      const into = c === OPEN ? 400 : c - y;
      const band = 0.94 + 0.06 * Math.sin(y * 0.03 + fbm(x * 0.003, y * 0.003) * 5);
      return mixRGB(ICE_WALL, ICE_DARK, smooth(into / 380)).map((v) => v * n * band) as RGB;
    }
    const into = y - euFloor(x);
    const band = 0.9 + 0.1 * Math.sin(y * 0.05 + fbm(x * 0.004, y * 0.004) * 6);
    return mixRGB([0.15, 0.19, 0.23], BASALT_DARK, smooth(into / 320)).map((v) => v * n * band) as RGB;
  },
  // Its hollows open into the 3D background's own ice and seabed behind.
  backWalls: false,
  x0: 0,
  x1: EUROPA_W,
  tiles: { i0: -1, i1: Math.floor((EUROPA_W + 200) / TILE), j0: Math.floor(-3100 / TILE), j1: Math.floor((ABYSS.floor + 900) / TILE) },
};

/** Colour of rock at (x, y) whose surface faces up by `up` (-1..1). */
function surfaceColour(world: TerrainWorld, x: number, y: number, up: number): RGB {
  const [rock, floor] = world.material(x, y);
  const n = fbm(x * 0.006, y * 0.006);
  const f = smooth((up - 0.45) / 0.3) * (0.85 + 0.15 * n);
  const k = 0.9 + 0.2 * fbm(x * 0.021 + 3.1, y * 0.021);
  return [(rock[0] + (floor[0] - rock[0]) * f) * k, (rock[1] + (floor[1] - rock[1]) * f) * k, (rock[2] + (floor[2] - rock[2]) * f) * k];
}

// ---------------------------------------------------------------------------
// Building
// ---------------------------------------------------------------------------

/** Collects a mesh's vertices and triangles (also used for the extra pieces, europaFeatures3d.ts). */
export class Builder {
  pos: number[] = [];
  norm: number[] = [];
  col: number[] = [];
  rise: number[] = [];
  index: number[] = [];
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: RGB, kind: number, rise: [number, number, number] = [0, 1, NO_CAP]): number {
    const i = this.pos.length / 3;
    this.pos.push(x, y, z);
    this.norm.push(nx, ny, nz);
    this.col.push(c[0], c[1], c[2], kind);
    this.rise.push(rise[0], rise[1], rise[2]);
    return i;
  }
  tri(a: number, b: number, c: number): void {
    this.index.push(a, b, c);
  }
  done(): TileMesh {
    return { pos: new Float32Array(this.pos), norm: new Float32Array(this.norm), col: new Float32Array(this.col), rise: new Float32Array(this.rise), index: new Uint32Array(this.index) };
  }
}

/** The outward normal (into the water) at a point on the outline, from the rock around it. */
function outlineNormal(world: TerrainWorld, x: number, y: number, fx: number, fy: number): [number, number] {
  let nx = 0;
  let ny = 0;
  for (const r of [7, 18, 34]) {
    const w = r === 7 ? 1 : r === 18 ? 0.8 : 0.5;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + 0.13;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      if (!world.solid(x + ux * r, y + uy * r)) {
        nx += ux * w;
        ny += uy * w;
      }
    }
  }
  const l = Math.hypot(nx, ny);
  if (l < 1e-3) return [fx, fy];
  return [nx / l, ny / l];
}

/** How far the side has leaned into the rock at depth d (0 at the playfield). */
/** No limit on a vertex's rise. */
const NO_CAP = 1e5;
/** The most the oblique view rises per unit of depth (terrain3d.ts holdShear, with the tilt). */
const MAX_RISE = 0.14;

/**
 * How a side's vertex rises in the oblique view (terrain3d.ts): straight up, except that a steep
 * face looking a little upward slides along its outline instead of out past it. Ground up to
 * openFloor's steepest rises freely: its top shows behind the ground line, with the props on it.
 * Walls and ceilings rise only as far as their own rock goes from (x, y) (world, y down), so they
 * never show past the outline, even at a corner where a ceiling meets a slanting wall.
 * (nx, ny): the outward normal, world axes.
 */
function riseOf(world: TerrainWorld, x: number, y: number, nx: number, ny: number, d: number): [number, number, number] {
  const up = -ny;
  const e = smooth((up - 0.35) / 0.27);
  const slide = Math.max(up, 0) * (1 - e);
  // In 3D axes (Y up): (0, 1) less the outward part.
  const rx = -nx * slide;
  const ry = 1 - up * slide;
  if (up >= 0.5 || d <= 0) return [rx, ry, NO_CAP];
  const len = Math.hypot(rx, ry);
  const most = MAX_RISE * d * len;
  const ux = rx / len;
  const uy = -ry / len; // world y is down
  let cap = 0;
  for (let s = 4; s <= most + 4; s += 4) {
    if (!world.solid(x + ux * s, y + uy * s)) break;
    cap = s;
  }
  return [rx, ry, cap >= most ? NO_CAP : Math.max(0, cap - 2)];
}

function lean(x: number, y: number, up: number, d: number): number {
  if (d <= 0) return 0;
  const k = 0.05 + 0.08 * (1 - smooth((up - 0.4) / 0.4));
  const rough = fbm(x * 0.011 + 5.3, y * 0.011 + d * 0.006) * Math.min(d, 220) * 0.28;
  return Math.max(0, d * k + rough + 3 * Math.min(1, d / 40));
}

/**
 * One tile of the terrain: the cut face, the sides and the back walls in [x0, x0 + TILE) ×
 * [y0, y0 + TILE).
 */
export function buildTile(ti: number, tj: number, world: TerrainWorld = EARTH_TERRAIN): TileMesh {
  const x0 = ti * TILE;
  const y0 = tj * TILE;
  const NX = N + 2 * MARGIN + 1;
  const NY = N + ABOVE + MARGIN + 1;
  const sx = (i: number) => x0 + (i - MARGIN) * CELL;
  const sy = (j: number) => y0 + (j - ABOVE) * CELL;
  const solid = new Uint8Array(NX * NY);
  for (let j = 0; j < NY; j++) {
    const y = sy(j);
    for (let i = 0; i < NX; i++) solid[j * NX + i] = world.solid(sx(i), y) ? 1 : 0;
  }
  const S = (i: number, j: number) => solid[j * NX + i] === 1;
  const b = new Builder();

  // ---- Crossings, shared by the cut face and the sides ----
  // Edge keys: horizontal edge (i, j)-(i+1, j) is 2·(j·NX + i); vertical (i, j)-(i, j+1) is +1.
  const crossing = new Map<number, [number, number]>();
  const cross = (i: number, j: number, horizontal: boolean): [number, number] => {
    const key = 2 * (j * NX + i) + (horizontal ? 0 : 1);
    let p = crossing.get(key);
    if (p) return p;
    let ax = sx(i);
    let ay = sy(j);
    let bx = horizontal ? sx(i + 1) : ax;
    let by = horizontal ? ay : sy(j + 1);
    // Bisect between the rock end and the water end.
    if (!S(i, j)) [ax, ay, bx, by] = [bx, by, ax, ay];
    for (let k = 0; k < 5; k++) {
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      if (world.solid(mx, my)) [ax, ay] = [mx, my];
      else [bx, by] = [mx, my];
    }
    p = [(ax + bx) / 2, (ay + by) / 2];
    crossing.set(key, p);
    return p;
  };

  // ---- The cut face and the sides, cell by cell ----
  const sideCache = new Map<string, number[]>();
  const side = (p: [number, number], fn: [number, number]): number[] => {
    const key = `${p[0]},${p[1]}`;
    const hit = sideCache.get(key);
    if (hit) return hit;
    const [nx, ny] = outlineNormal(world, p[0], p[1], fn[0], fn[1]);
    const up = -ny;
    const c = surfaceColour(world, p[0], p[1], up);
    const ids: number[] = [];
    for (const d of DEPTHS) {
      const o = lean(p[0], p[1], up, d);
      const slope = (lean(p[0], p[1], up, d + 6) - lean(p[0], p[1], up, Math.max(0, d - 6))) / (d > 6 ? 12 : 6 + d);
      // Into the rock is minus the outward normal. World y is down; 3D Y is up.
      const X = p[0] - nx * o;
      const Y = -(p[1] - ny * o);
      // The side leans back by `slope`, so its normal tilts away from the camera.
      let Nx = nx;
      let Ny = -ny;
      let Nz = -slope;
      const l = Math.hypot(Nx, Ny, Nz);
      Nx /= l;
      Ny /= l;
      Nz /= l;
      const dark = 1 - 0.25 * smooth(d / SIDE_DEPTH);
      ids.push(b.vert(X, Y, -d, Nx, Ny, Nz, [c[0] * dark, c[1] * dark, c[2] * dark], KIND_SIDE, riseOf(world, X, -Y, nx, ny, d)));
    }
    sideCache.set(key, ids);
    return ids;
  };
  const strip = (a: [number, number], c: [number, number]) => {
    // The segment a → c runs along the outline; its outward normal is a guess for flat spots.
    const dx = c[0] - a[0];
    const dy = c[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    const fn: [number, number] = [dy / l, -dx / l];
    const A = side(a, fn);
    const C = side(c, fn);
    for (let k = 0; k < DEPTHS.length - 1; k++) {
      b.tri(A[k], C[k], A[k + 1]);
      b.tri(C[k], C[k + 1], A[k + 1]);
    }
  };
  const cutVert = (x: number, y: number) => b.vert(x, -y, 0, 0, 0, 1, world.cutColour(x, y), KIND_CUT);

  for (let j = ABOVE; j < ABOVE + N; j++) {
    let run = -1;
    const flush = (iEnd: number) => {
      if (run < 0) return;
      const xa = sx(run);
      const xb = sx(iEnd);
      const ya = sy(j);
      const yb = sy(j + 1);
      // Long runs in pieces, so the strata colour has vertices to vary across.
      const parts = Math.max(1, Math.round((xb - xa) / 128));
      let prevT = cutVert(xa, ya);
      let prevB = cutVert(xa, yb);
      for (let k = 1; k <= parts; k++) {
        const x = xa + ((xb - xa) * k) / parts;
        const t = cutVert(x, ya);
        const bo = cutVert(x, yb);
        b.tri(prevT, t, prevB);
        b.tri(t, bo, prevB);
        prevT = t;
        prevB = bo;
      }
      run = -1;
    };
    for (let i = MARGIN; i < MARGIN + N; i++) {
      const inside = [S(i, j), S(i + 1, j), S(i + 1, j + 1), S(i, j + 1)];
      if (inside[0] && inside[1] && inside[2] && inside[3]) {
        if (run < 0) run = i;
        continue;
      }
      flush(i);
      if (!inside[0] && !inside[1] && !inside[2] && !inside[3]) continue;
      const corners: [number, number][] = [[sx(i), sy(j)], [sx(i + 1), sy(j)], [sx(i + 1), sy(j + 1)], [sx(i), sy(j + 1)]];
      const edgeCross = (k: number): [number, number] => {
        // Edges: 0 top (i,j)-(i+1,j), 1 right (i+1,j)-(i+1,j+1), 2 bottom (i,j+1)-(i+1,j+1), 3 left (i,j)-(i,j+1).
        if (k === 0) return cross(i, j, true);
        if (k === 1) return cross(i + 1, j, false);
        if (k === 2) return cross(i, j + 1, true);
        return cross(i, j, false);
      };
      const poly: [number, number][] = [];
      const isCross: boolean[] = [];
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4;
        if (inside[k]) {
          poly.push(corners[k]);
          isCross.push(false);
        }
        if (inside[k] !== inside[k2]) {
          poly.push(edgeCross(k));
          isCross.push(true);
        }
      }
      if (poly.length >= 3) {
        const ids = poly.map(([x, y]) => cutVert(x, y));
        for (let k = 1; k < ids.length - 1; k++) b.tri(ids[0], ids[k], ids[k + 1]);
      }
      // The outline: consecutive crossings in the walk cut across the water.
      for (let k = 0; k < poly.length; k++) {
        const k2 = (k + 1) % poly.length;
        if (isCross[k] && isCross[k2]) strip(poly[k], poly[k2]);
      }
    }
    flush(MARGIN + N);
  }

  // ---- Back walls: where the water has rock above it ----
  if (!world.backWalls) return b.done();
  const roof = new Float32Array(NX * NY);
  for (let i = 0; i < NX; i++) {
    let last = -1e9;
    for (let j = 0; j < NY; j++) {
      if (S(i, j)) last = j;
      else if (j - last <= ROOF_LOOK) roof[j * NX + i] = 1;
    }
  }
  // Soften it (a tent blur), so it falls back smoothly at the mouths. Wider across: under the tip of
  // an overhang every column is roofed down to the floor, which left a hard upright edge (Colin,
  // Dec 5, 2026: "some of the terrain shapes aren't fitting seamlessly with the background now").
  const tmp = new Float32Array(NX * NY);
  const blur = (src: Float32Array, dst: Float32Array, dx: number, dy: number, R: number) => {
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        let s = 0;
        let w = 0;
        for (let k = -R; k <= R; k++) {
          const ii = i + k * dx;
          const jj = j + k * dy;
          if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue;
          const wk = R + 1 - Math.abs(k);
          s += src[jj * NX + ii] * wk;
          w += wk;
        }
        dst[j * NX + i] = s / w;
      }
    }
  };
  const rb = new Float32Array(NX * NY);
  blur(roof, tmp, 1, 0, MARGIN - 1);
  blur(tmp, rb, 0, 1, 4);
  const backZ = (i: number, j: number) => {
    const x = sx(i);
    const y = sy(j);
    const r = rb[j * NX + i];
    return -(250 + 1350 * (1 - smooth(r * 1.4)) + 60 * fbm(x * 0.011 + 1.7, y * 0.011));
  };
  const backIds = new Int32Array(NX * NY).fill(-1);
  const backId = (i: number, j: number) => {
    const at = j * NX + i;
    if (backIds[at] >= 0) return backIds[at];
    const x = sx(i);
    const y = sy(j);
    const z = backZ(i, j);
    // Normal from the neighbours: Z = z(x, y) in 3D, with Y = -y.
    const dzdx = (backZ(i + 1, j) - backZ(i - 1, j)) / (2 * CELL);
    const dzdY = -(backZ(i, j + 1) - backZ(i, j - 1)) / (2 * CELL);
    let nx = -dzdx;
    let ny = -dzdY;
    let nz = 1;
    const l = Math.hypot(nx, ny, nz);
    nx /= l;
    ny /= l;
    nz /= l;
    const [rock] = world.material(x, y);
    const k = 0.72 * (0.85 + 0.3 * fbm(x * 0.02 + 9.1, y * 0.02));
    // The kind carries how roofed it is in its fraction (0 to 0.45), for the fade at its edges.
    backIds[at] = b.vert(x, -y, z, nx, ny, nz, [rock[0] * k, rock[1] * k, rock[2] * k], KIND_BACK + 0.45 * rb[at]);
    return backIds[at];
  };
  for (let j = ABOVE; j < ABOVE + N; j++) {
    for (let i = MARGIN; i < MARGIN + N; i++) {
      const m = Math.max(rb[j * NX + i], rb[j * NX + i + 1], rb[(j + 1) * NX + i], rb[(j + 1) * NX + i + 1]);
      if (m < 0.012) continue;
      // Not where every corner is rock deep inside (the cut face hides it anyway).
      if (S(i, j) && S(i + 1, j) && S(i, j + 1) && S(i + 1, j + 1) && rb[j * NX + i] > 0.99) continue;
      const a = backId(i, j);
      const c = backId(i + 1, j);
      const d = backId(i, j + 1);
      const e = backId(i + 1, j + 1);
      b.tri(a, c, d);
      b.tri(c, e, d);
    }
  }
  return b.done();
}

// ---------------------------------------------------------------------------
// The lip
// ---------------------------------------------------------------------------

/**
 * The world y of the top of the ground at x, a distance d behind the playfield (on open floor: the
 * side that the ground line becomes), for standing things on it.
 */
export function floorTop(x: number, d: number, world: TerrainWorld = EARTH_TERRAIN): number {
  // Where the mesh really is (Colin, Dec 5, 2026: "some of the grass is floating"): the same
  // outline normal as the sides, the lean taken at the same depth rings and blended in straight
  // lines between them as the triangles are, and the ring followed sideways on a slope (a ring
  // point leans in along the normal, so the one that lands at x starts a little uphill).
  const gy = world.ground;
  const slope = (gy(x + 12) - gy(x - 12)) / 24;
  const fl = Math.hypot(1, slope);
  const fn: [number, number] = [slope / fl, -1 / fl];
  let px = x;
  let y = gy(x);
  for (let it = 0; it < 3; it++) {
    const py = gy(px);
    const [nx, ny] = outlineNormal(world, px, py, fn[0], fn[1]);
    const o = ringLean(px, py, -ny, d);
    y = py - ny * o;
    px = x + nx * o;
  }
  return y;
}

/** lean() as the side's triangles carry it: exact at each of DEPTHS, straight between. */
function ringLean(x: number, y: number, up: number, d: number): number {
  if (d <= 0) return 0;
  if (d >= SIDE_DEPTH) return lean(x, y, up, SIDE_DEPTH);
  let k = 0;
  while (DEPTHS[k + 1] < d) k++;
  const a = DEPTHS[k];
  const b = DEPTHS[k + 1];
  const t = (d - a) / (b - a);
  return lean(x, y, up, a) * (1 - t) + lean(x, y, up, b) * t;
}

/** 1 where the seabed at x is open floor (rock under it, open water above, not a cliff). */
export function openFloor(x: number, world: TerrainWorld = EARTH_TERRAIN): number {
  if (x < world.x0 + 20 || x > world.x1 - 20) return 0;
  const gy = world.ground;
  const g = gy(x);
  if (!world.solid(x, g + 6)) return 0;
  for (const up of [40, 140, 300]) if (world.solid(x, g - up)) return 0;
  const slope = Math.abs(gy(x + 24) - gy(x - 24)) / 48;
  return 1 - smooth((slope - 0.6) / 0.9);
}

/** The lip of the seabed for x in [ti·TILE, (ti + 1)·TILE]. */
export function buildLip(ti: number, world: TerrainWorld = EARTH_TERRAIN): TileMesh {
  const gy = world.ground;
  const x0 = ti * TILE;
  const W = 6;
  const cols = N + 1;
  const raw = new Float32Array(cols + 2 * W + 2);
  for (let k = 0; k < raw.length; k++) raw[k] = openFloor(x0 + (k - W - 1) * CELL, world);
  // Each column: the profile from the ground line forward, over the edge and down the front.
  const PROF: [number, number][] = [[0, 0], [0.38, 2], [0.66, 7], [0.85, 15], [0.96, 26], [1, 40]];
  const columns: { x: number; pts: [number, number, number][]; w: number }[] = [];
  for (let c = -1; c <= cols; c++) {
    const x = x0 + c * CELL;
    let s = 0;
    let ws = 0;
    for (let k = -W; k <= W; k++) {
      const wk = W + 1 - Math.abs(k);
      s += raw[c + k + W + 1] * wk;
      ws += wk;
    }
    const w = smooth((s / ws - 0.25) / 0.6);
    const g = gy(x);
    // Down the front only as far as the rock goes (never in front of a cave under the floor).
    let bot = g + 420;
    for (let y = g + 8; y < g + 420; y += 8) {
      if (!world.solid(x, y)) {
        bot = y - 6;
        break;
      }
    }
    const L = LIP * w * (0.85 + 0.15 * fbm(x * 0.004 + 2.2, 0.5));
    const pts: [number, number, number][] = PROF.map(([u, dy]) => [x, -(g + dy * w), u * L]);
    const fd = Math.max(40 * w, Math.min(190, (bot - g) * 0.55));
    pts.push([x, -(g + fd), L * 0.97], [x, -bot, L * 0.35 * w], [x, -bot - 4, 0]);
    columns.push({ x, pts, w });
  }
  const b = new Builder();
  const ids: number[][] = [];
  for (let c = 1; c <= cols; c++) {
    const col = columns[c];
    const prev = columns[c - 1].pts;
    const next = columns[c + 1].pts;
    const row: number[] = [];
    for (let k = 0; k < col.pts.length; k++) {
      const [x, y, z] = col.pts[k];
      // Tangents: across (to the next column) and down the profile.
      const ax = next[k][0] - prev[k][0];
      const ay = next[k][1] - prev[k][1];
      const az = next[k][2] - prev[k][2];
      const p0 = col.pts[Math.max(0, k - 1)];
      const p1 = col.pts[Math.min(col.pts.length - 1, k + 1)];
      const bx = p1[0] - p0[0];
      const by = p1[1] - p0[1];
      const bz = p1[2] - p0[2];
      let nx = ay * bz - az * by;
      let ny = az * bx - ax * bz;
      let nz = ax * by - ay * bx;
      // Facing out of the ground (up and toward the camera).
      if (ny + nz < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      const g = -y;
      const front = smooth((k - 3.5) / 2.5);
      const c0 = surfaceColour(world, x, g, 1);
      const [rock] = world.material(x, g);
      const k2 = 0.85 + 0.15 * fbm(x * 0.03, k * 0.7);
      const cc: RGB = [
        (c0[0] + (rock[0] * 0.8 - c0[0]) * front) * k2,
        (c0[1] + (rock[1] * 0.8 - c0[1]) * front) * k2,
        (c0[2] + (rock[2] * 0.8 - c0[2]) * front) * k2,
      ];
      row.push(b.vert(x, y, z, nx / l, ny / l, nz / l, cc, KIND_LIP));
    }
    ids.push(row);
  }
  for (let c = 0; c + 1 < ids.length; c++) {
    if (columns[c + 1].w < 0.01 && columns[c + 2].w < 0.01) continue;
    const A = ids[c];
    const B = ids[c + 1];
    for (let k = 0; k + 1 < A.length; k++) {
      b.tri(A[k], B[k], A[k + 1]);
      b.tri(B[k], B[k + 1], A[k + 1]);
    }
  }
  return b.done();
}
