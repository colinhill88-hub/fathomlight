import { GLYPHS } from '../game/europa';
import { BRINE_POOLS, ceilY, floorY } from '../world/europaTerrain';
import { Builder, EUROPA_TERRAIN, floorTop, type TileMesh } from '../world/terrainMesh';

/**
 * Europa's brine pools and the Choir kin's glyph pillars in 3D, drawn in the 3D terrain's own pass
 * (terrain3d.ts, kinds 4 to 6). Colin, Dec 5, 2026: the painted pools and pillars "look out of
 * place. should be 3d."
 *
 *  - A pool is a flat, glassy brine surface lying in its hollow, running back as far as the hollow
 *    does (kind 4), and its section at the playfield (kind 5), as the painting showed.
 *  - A glyph is a faceted pillar of ice with rings cut into it (kind 6), standing on the seabed or
 *    hanging from the ice. Its glow stays in the 2D light layer.
 * Pure data, built once: none of it changes with progress.
 */

export const KIND_BRINE = 4;
export const KIND_BRINE_SECTION = 5;
export const KIND_ICE = 6;

/** Brine: dark blue-green (the painting's), display values. */
const BRINE: [number, number, number] = [0.18, 0.33, 0.37];
/** Ice: pale grey-blue (cyan and violet are the Choir's). */
const ICE: [number, number, number] = [0.8, 0.86, 0.9];
const ICE_CUT: [number, number, number] = [0.52, 0.6, 0.67];

/** How far back a pool's surface may run (the terrain's sides end at 720). */
const POOL_DEPTHS = [0, 30, 80, 160, 270, 400, 560, 700];

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function pool(b: Builder, p: { x: number; w: number }): void {
  // The same level the 2D pool lies at (europaScene.ts drawIce).
  const top = Math.min(floorY(p.x - p.w / 2 - 40), floorY(p.x + p.w / 2 + 40)) + 6;
  const x0 = p.x - p.w / 2 - 60;
  const x1 = p.x + p.w / 2 + 60;
  const Y = -top;
  // The surface, column by column: an oval running back about as far as the pool is wide, and only
  // where the hollow is still below the brine. It fades out at its rim (the kind's fraction, 0 to
  // 0.45, says how far in from the rim), so it never ends in a hard line.
  const half = (x1 - x0) / 2;
  const reach = Math.min(POOL_DEPTHS[POOL_DEPTHS.length - 1], p.w * 0.9);
  const cols: number[][] = [];
  for (let x = x0; x <= x1; x += 12) {
    const ids: number[] = [];
    const u = (x - p.x) / half;
    const back = reach * Math.sqrt(Math.max(0, 1 - u * u));
    for (const d of POOL_DEPTHS) {
      if (floorTop(x, d, EUROPA_TERRAIN) <= top + 0.5) break;
      const dd = Math.min(d, back);
      const rim = Math.min(1, Math.min(1 - Math.abs(u), 1 - dd / Math.max(back, 1)) * 4);
      ids.push(b.vert(x, Y, -dd, 0, 1, 0, BRINE, KIND_BRINE + 0.45 * Math.max(0, rim)));
      if (d >= back) break;
    }
    cols.push(ids);
  }
  for (let i = 0; i + 1 < cols.length; i++) {
    const A = cols[i];
    const C = cols[i + 1];
    const n = Math.min(A.length, C.length);
    for (let k = 0; k + 1 < n; k++) {
      b.tri(A[k], C[k], A[k + 1]);
      b.tri(C[k], C[k + 1], A[k + 1]);
    }
  }
  // The section at the playfield: from the surface down to the seabed, a hair in front of it.
  let prev: [number, number] | null = null;
  for (let x = x0; x <= x1; x += 8) {
    const fy = floorY(x);
    if (fy <= top) {
      prev = null;
      continue;
    }
    // Clearer and paler at the surface, dense and dark at the bottom (a halocline).
    const t = b.vert(x, Y, 0.5, 0, 0, 1, [0.36, 0.5, 0.54], KIND_BRINE_SECTION);
    const bo = b.vert(x, -fy, 0.5, 0, 0, 1, [BRINE[0] * 0.45, BRINE[1] * 0.45, BRINE[2] * 0.45], KIND_BRINE_SECTION);
    if (prev) {
      b.tri(prev[0], t, prev[1]);
      b.tri(t, bo, prev[1]);
    }
    prev = [t, bo];
  }
}

/**
 * A pillar from y0 (its root, in the seabed or the ice) to its tip at y1 (world y, down), around
 * (x, z): seven rough facets, narrowing to the tip, with four rings cut round it.
 */
function pillar(b: Builder, x: number, z: number, y0: number, y1: number, r0: number, r1: number, seed: number): void {
  const K = 7;
  const M = 22;
  const len = y1 - y0;
  // Each facet's corner is a little in or out, the same all the way up: a rough crystal.
  const jag = Array.from({ length: K }, (_, k) => 0.86 + 0.28 * hash(seed + k * 3.1));
  const twist = (hash(seed + 9) - 0.5) * 0.5;
  const rings = [0.34, 0.47, 0.6, 0.73];
  const at = (m: number, k: number): [number, number, number, number] => {
    const t = m / M;
    const cut = rings.some((c) => Math.abs(t - c) < 0.022);
    const r = (r0 + (r1 - r0) * t) * jag[k % K] * (cut ? 0.84 : 1);
    const a = ((k % K) / K) * Math.PI * 2 + twist * t + seed;
    return [x + Math.cos(a) * r, -(y0 + len * t), z + Math.sin(a) * r, cut ? 1 : 0];
  };
  // Flat facets (each quad its own vertices), which read as ice.
  for (let m = 0; m < M; m++) {
    for (let k = 0; k < K; k++) {
      const p00 = at(m, k);
      const p01 = at(m, k + 1);
      const p10 = at(m + 1, k);
      const p11 = at(m + 1, k + 1);
      const ux = p01[0] - p00[0];
      const uy = p01[1] - p00[1];
      const uz = p01[2] - p00[2];
      const vx = p10[0] - p00[0];
      const vy = p10[1] - p00[1];
      const vz = p10[2] - p00[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      // Outward: away from the pillar's axis.
      const cx = (p00[0] + p01[0]) / 2 - x;
      const cz = (p00[2] + p01[2]) / 2 - z;
      if (nx * cx + nz * cz < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      const c = p00[3] && p10[3] ? ICE_CUT : ICE;
      const ids = [p00, p01, p10, p11].map((p) => b.vert(p[0], p[1], p[2], nx / l, ny / l, nz / l, c, KIND_ICE));
      b.tri(ids[0], ids[1], ids[2]);
      b.tri(ids[1], ids[3], ids[2]);
    }
  }
  // The tip: a short point.
  const tip: [number, number, number] = [x, -(y1 + Math.sign(len) * r1 * 1.6), z];
  for (let k = 0; k < K; k++) {
    const p = at(M, k);
    const q = at(M, k + 1);
    const ux = q[0] - p[0];
    const uy = q[1] - p[1];
    const uz = q[2] - p[2];
    const vx = tip[0] - p[0];
    const vy = tip[1] - p[1];
    const vz = tip[2] - p[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const cx = (p[0] + q[0]) / 2 - x;
    const cz = (p[2] + q[2]) / 2 - z;
    if (nx * cx + nz * cz < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    const ids = [p, q, tip].map((v) => b.vert(v[0], v[1], v[2], nx / l, ny / l, nz / l, ICE, KIND_ICE));
    b.tri(ids[0], ids[1], ids[2]);
  }
}

export function buildEuropaFeatures(): TileMesh {
  const b = new Builder();
  for (const p of BRINE_POOLS) pool(b, p);
  GLYPHS.forEach((gl, i) => {
    // Where the painted pillar stood: 140 tall, centred on the glyph (europaScene.ts).
    if (gl.id === 'bell') pillar(b, gl.x, -34, Math.min(gl.y - 70, ceilY(gl.x)) - 14, gl.y + 64, 27, 15, i * 7.7);
    else pillar(b, gl.x, -34, Math.max(gl.y + 72, floorY(gl.x)) + 14, gl.y - 62, 28, 16, i * 7.7);
  });
  return b.done();
}
