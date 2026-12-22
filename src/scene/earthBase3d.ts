import { sceneryEnabled } from '../presets';
import { CanvasSource, Rectangle, Sprite, Texture } from 'pixi.js';
import { CELL, collarPoint, collarsOf, GRID_BASE, onSeabed, pieceRect, shapeOf, type BaseLayout, type PieceKind } from '../game/base';
import { groundY, WORLD_W, WORLD_X0 } from '../world/terrain';
import { tiltFor, view3d } from './view3d';

/**
 * The Earth base in 3D (Colin, Dec 5, 2026: "do the earth base next. all the parts, inside and out,
 * plus the supports and connectors. make it look good.").
 *
 * The base's pieces keep their paintings (basegfx.ts), but each one is given depth. Its painting is
 * baked once to a texture and laid on a relief built from its own outline: a front face on the
 * playfield plane, rounded over at its edges, and walls running back half a cell. So a piece keeps
 * every rivet and stencil it was painted with, and still has a top, sides and a bevel that catch the
 * light and shift with the camera. The supports and connectors are real geometry, built here:
 *
 *  - piers: pairs of riveted columns front and back (wrapped with the pier_column painting), lathed
 *    feet, the girder under each cell (pier_girder on its face) and X-braces on both planes;
 *  - collars: chrome flanges bolted back to back where two pieces join, and a rust-red blanking cap
 *    with a hand wheel where one is open.
 *
 * The parts that move or light up (rotors, the press ram, the lit windows, lamps, whorls) stay 2D on
 * top, on the playfield plane, where the relief's front face lies, so they line up exactly.
 * One WebGL2 canvas, drawn with the shared camera (view3d.ts) into a sprite in the base's lit layer,
 * so the 2D lighting falls on it as it did on the paintings. Retired in P10i: off unless the page has
 * `?base3d=on` (or `?scenery3d=on`); the paintings are drawn instead.
 */

export const EARTH_BASE3D = sceneryEnabled('base3d');

/** How far back a piece runs (world units, half a cell). */
export const DEPTH = 56;
/** The collars' axis: half a tube back. */
const AXIS_Z = -29;
const FLANGE_R = 39;
const FLANGE_T = 11;

/** How round each kind's edges are (the bevel's radius). */
function bevelOf(kind: PieceKind): number {
  if (kind === 'corridor') return 33;
  if (kind === 'shaft') return 30;
  if (kind === 'dome') return 34;
  if (kind === 'tank' || kind === 'gtank' || kind === 'junction') return 26;
  if (kind === 'lantern' || kind === 'bracket') return 16;
  return 20;
}

// Materials (the vertex colour's alpha).
const M_ART = 0;
const M_COLUMN = 1;
const M_GIRDER = 2;
const M_STEEL = 3;
const M_CHROME = 4;
const M_BRASS = 5;
const M_RUST = 6;
const M_DECK = 7;

const STEEL: [number, number, number] = [0.2, 0.25, 0.26];
const STEEL_DARK: [number, number, number] = [0.12, 0.15, 0.16];
const CHROME: [number, number, number] = [0.6, 0.64, 0.65];
const BRASS: [number, number, number] = [0.66, 0.52, 0.26];
const RUST: [number, number, number] = [0.52, 0.22, 0.11];

/** A mesh: world x, y up (3D, so minus world y), z toward the viewer. */
export class Geo {
  pos: number[] = [];
  norm: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  get n(): number {
    return this.pos.length / 3;
  }
  /** A vertex at world (x, y, z) (y down), normal (nx, ny, nz) in world terms (ny down). */
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: readonly number[], mat: number, u = 0, w = 0): number {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.pos.push(x, -y, z);
    this.norm.push(nx / l, -ny / l, nz / l);
    this.col.push(c[0], c[1], c[2], mat);
    this.uv.push(u, w);
    return this.n - 1;
  }
  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }
}

type V3 = [number, number, number];

/**
 * A lathe: profile points (r, a) turned round an axis through c along u (world terms, y down), e1
 * and e2 across it. Walked so that the outward normal is the profile's tangent turned (da, -dr).
 */
function lathe(g: Geo, c: V3, u: V3, e1: V3, e2: V3, prof: [number, number][], col: readonly number[], mat: number, seg = 24, uvScale = 0): void {
  for (let s = 0; s + 1 < prof.length; s++) {
    const [r0, a0] = prof[s];
    const [r1, a1] = prof[s + 1];
    const dr = r1 - r0;
    const da = a1 - a0;
    const nr = da;
    const na = -dr;
    const base = g.n;
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * Math.PI * 2;
      const ct = Math.cos(t);
      const st = Math.sin(t);
      const rx = e1[0] * ct + e2[0] * st;
      const ry = e1[1] * ct + e2[1] * st;
      const rz = e1[2] * ct + e2[2] * st;
      for (const [r, a] of [
        [r0, a0],
        [r1, a1],
      ]) {
        g.v(
          c[0] + u[0] * a + rx * r,
          c[1] + u[1] * a + ry * r,
          c[2] + u[2] * a + rz * r,
          rx * nr + u[0] * na,
          ry * nr + u[1] * na,
          rz * nr + u[2] * na,
          col,
          mat,
          uvScale ? k / seg * 2 : 0,
          uvScale ? a * uvScale : 0,
        );
      }
    }
    for (let k = 0; k < seg; k++) {
      const i = base + k * 2;
      g.tri(i, i + 2, i + 1);
      g.tri(i + 1, i + 2, i + 3);
    }
  }
}

/** A box, world terms (y down). The front face (z1) may carry uv across it. */
function box(g: Geo, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: readonly number[], mat: number, frontMat = mat): void {
  const quad = (p: V3[], n: V3, m: number, uvs?: [number, number][]) => {
    const ids = p.map((q, i) => g.v(q[0], q[1], q[2], n[0], n[1], n[2], col, m, uvs?.[i][0] ?? 0, uvs?.[i][1] ?? 0));
    g.tri(ids[0], ids[1], ids[2]);
    g.tri(ids[0], ids[2], ids[3]);
  };
  quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], frontMat, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], mat);
  quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], mat);
  quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], mat);
  quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], mat);
}

/** A straight beam from a to b (world x, y), w wide, between z0 and z1. */
function beam(g: Geo, a: [number, number], b: [number, number], w: number, z0: number, z1: number, col: readonly number[], mat: number): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  const px = (-dy / l) * (w / 2);
  const py = (dx / l) * (w / 2);
  const A: [number, number] = [a[0] + px, a[1] + py];
  const B: [number, number] = [b[0] + px, b[1] + py];
  const C: [number, number] = [b[0] - px, b[1] - py];
  const D: [number, number] = [a[0] - px, a[1] - py];
  const quad = (p: V3[], n: V3) => {
    const ids = p.map((q) => g.v(q[0], q[1], q[2], n[0], n[1], n[2], col, mat));
    g.tri(ids[0], ids[1], ids[2]);
    g.tri(ids[0], ids[2], ids[3]);
  };
  quad([[A[0], A[1], z1], [B[0], B[1], z1], [C[0], C[1], z1], [D[0], D[1], z1]], [0, 0, 1]);
  quad([[A[0], A[1], z0], [B[0], B[1], z0], [B[0], B[1], z1], [A[0], A[1], z1]], [px, py, 0]);
  quad([[D[0], D[1], z1], [C[0], C[1], z1], [C[0], C[1], z0], [D[0], D[1], z0]], [-px, -py, 0]);
}

const DOWN: V3 = [0, 1, 0];
const ACROSS: V3 = [1, 0, 0];
const OUT: V3 = [0, 0, 1];

/** A pier column from top to bot (world y) at (x, z), with a brass band at the top. */
function column(g: Geo, x: number, top: number, bot: number, z: number): void {
  lathe(g, [x, top, z], DOWN, ACROSS, OUT, [[6.2, 0], [6.2, bot - top]], [1, 1, 1], M_COLUMN, 14, 1 / 54);
  lathe(g, [x, top, z], DOWN, ACROSS, OUT, [[0, 0], [7.6, 0], [7.6, 5], [6.2, 6]], BRASS, M_BRASS, 14);
}

/** A cast foot on the sand. */
function foot(g: Geo, x: number, bot: number, z: number): void {
  lathe(g, [x, bot, z], DOWN, ACROSS, OUT, [[0, -12], [7, -12], [8, -8], [12, -4], [13.5, -1], [13.5, 1], [0, 1]], STEEL, M_STEEL, 18);
  for (let k = 0; k < 4; k++) {
    const t = (k / 4) * Math.PI * 2 + Math.PI / 4;
    lathe(g, [x + Math.cos(t) * 10.5, bot - 3.2, z + Math.sin(t) * 10.5], DOWN, ACROSS, OUT, [[0, -1.6], [1.7, -1.6], [1.7, 0]], BRASS, M_BRASS, 6);
  }
}

/** The piers under the base: as basegfx.ts drawJoins lays them out, in 3D. */
function piers(g: Geo, layout: BaseLayout): void {
  for (const p of layout.pieces) {
    const s = shapeOf(p);
    const r = pieceRect(p);
    for (let i = 0; i < s.w; i++) {
      const gx = p.gx + i;
      if (p.gy > 0 && layout.pieceAt(gx, p.gy - 1)) continue;
      let below = p.gy - 1;
      while (below >= 0 && !layout.pieceAt(gx, below)) below--;
      const x0 = r.x + i * CELL;
      const beamY = r.y + r.h - (p.kind === 'corridor' && p.rot % 2 === 0 ? CELL / 2 - 31 + 2 : 8);
      const top = beamY + 4;
      const botAt = (lx: number) => (below >= 0 ? GRID_BASE - (below + 1) * CELL : groundY(Math.max(WORLD_X0, Math.min(WORLD_W, lx))) + 6);
      let any = false;
      for (const lx of [x0 + 22, x0 + CELL - 22]) {
        const bot = botAt(lx);
        if (bot - top < 2) continue;
        any = true;
        for (const z of [-9, -DEPTH + 9]) {
          column(g, lx, top, bot, z);
          if (below < 0) foot(g, lx, bot, z);
        }
        // Ties between the front and back columns, under the girder and near the foot.
        lathe(g, [lx, top + 10, -9], [0, 0, -1], ACROSS, DOWN, [[3, 0], [3, DEPTH - 18]], STEEL_DARK, M_STEEL, 8);
        if (bot - top > 60) lathe(g, [lx, bot - 18, -9], [0, 0, -1], ACROSS, DOWN, [[2.6, 0], [2.6, DEPTH - 18]], STEEL_DARK, M_STEEL, 8);
      }
      if (any) {
        // The girder: the painting on its face, a deep box behind.
        box(g, x0 + 3, x0 + CELL - 3, beamY - 1, beamY + 11, -DEPTH + 2, -1, STEEL, M_STEEL, M_GIRDER);
      }
      const bt = beamY + 6;
      const bb = below >= 0 ? GRID_BASE - (below + 1) * CELL : Math.min(groundY(x0 + 22), groundY(x0 + CELL - 22));
      if (bb - bt > 34) {
        for (const z of [-9, -DEPTH + 9]) {
          beam(g, [x0 + 22, bt + 4], [x0 + CELL - 22, bb - 6], 4.5, z - 2.5, z + 2.5, STEEL, M_STEEL);
          beam(g, [x0 + CELL - 22, bt + 4], [x0 + 22, bb - 6], 4.5, z - 3, z + 2, STEEL, M_STEEL);
          lathe(g, [x0 + CELL / 2, (bt + bb - 2) / 2, z - 3], OUT, ACROSS, DOWN, [[0, 0], [4.4, 0], [4.4, 6], [0, 7.5]], BRASS, M_BRASS, 12);
        }
      }
    }
  }
}

/** The collars: flanges where pieces join, blanking caps where they are open. */
function collars(g: Geo, layout: BaseLayout): void {
  for (const p of layout.pieces)
    for (const k of collarsOf(p)) {
      if (k.dir === 'D' && onSeabed(k.gx, k.gy)) continue;
      const c = collarPoint(k);
      const horiz = c.dx !== 0;
      // u: from the cell edge into this piece.
      const u: V3 = horiz ? [-c.dx, 0, 0] : [0, -c.dy, 0];
      const e1: V3 = horiz ? [0, 1, 0] : [1, 0, 0];
      const at: V3 = [c.x, c.y, AXIS_Z];
      const joined = layout.isJoined(k);
      lathe(g, at, u, e1, OUT, [[0, 0.4], [FLANGE_R - 1.5, 0.4], [FLANGE_R, 1.8], [FLANGE_R, FLANGE_T - 1.5], [FLANGE_R - 1.5, FLANGE_T], [31, FLANGE_T], [31, FLANGE_T + 4]], CHROME, M_CHROME, 32);
      // The bolts round it, on its inner face.
      for (let b = 0; b < 10; b++) {
        const t = (b / 10) * Math.PI * 2 + 0.31;
        const off: V3 = [e1[0] * Math.cos(t) * 35 + OUT[0] * Math.sin(t) * 35, e1[1] * Math.cos(t) * 35 + OUT[1] * Math.sin(t) * 35, Math.sin(t) * 35];
        lathe(g, [at[0] + off[0], at[1] + off[1], at[2] + off[2]], u, e1, OUT, [[0, FLANGE_T], [2.4, FLANGE_T], [2.4, FLANGE_T + 3], [0, FLANGE_T + 3.6]], STEEL_DARK, M_STEEL, 6);
      }
      if (!joined) {
        // The blanking cap, bulging out, and its hand wheel.
        lathe(g, at, u, e1, OUT, [[0, -10], [12, -9], [22, -6.5], [28.5, -3.4], [31, 0.4]], RUST, M_RUST, 28);
        lathe(g, at, u, e1, OUT, [[0, -14.5], [3.2, -14.5], [3.2, -9]], BRASS, M_BRASS, 10);
        // (A hand wheel: its rim, walked round so its outside faces out.)
        lathe(g, at, u, e1, OUT, [[11, -12], [11, -14.8], [14, -14.8], [14, -12], [11, -12]], BRASS, M_BRASS, 24);
      }
    }
}

/** The supports and connectors for this layout. */
export function buildKit(layout: BaseLayout): Geo {
  const g = new Geo();
  piers(g, layout);
  collars(g, layout);
  return g;
}

/**
 * A piece's relief from its baked painting (straight alpha, w×h pixels at `res` per world unit, the
 * top-left pixel at world (x0, y0)).
 */
export function buildRelief(px: Uint8ClampedArray, w: number, h: number, res: number, x0: number, y0: number, kind: PieceKind): Geo {
  const S = 3;
  const R = bevelOf(kind);
  const ww = w / res;
  const wh = h / res;
  const gw = Math.floor(ww / S) + 1;
  const gh = Math.floor(wh / S) + 1;
  const N = gw * gh;
  const inside = new Uint8Array(N);
  const sample = (i: number, j: number) => {
    const x = Math.min(w - 1, Math.round(i * S * res));
    const y = Math.min(h - 1, Math.round(j * S * res));
    return (y * w + x) * 4;
  };
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) inside[j * gw + i] = px[sample(i, j) + 3] >= 110 ? 1 : 0;
  // Distance in from the outline (chamfer, in grid steps).
  const INF = 1e6;
  const d = new Float32Array(N);
  for (let k = 0; k < N; k++) d[k] = inside[k] ? INF : 0;
  const D2 = Math.SQRT2;
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= gw || j >= gh ? 0 : d[j * gw + i]);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const k = j * gw + i;
      if (!d[k]) continue;
      d[k] = Math.min(d[k], at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + D2, at(i + 1, j - 1) + D2);
    }
  for (let j = gh - 1; j >= 0; j--)
    for (let i = gw - 1; i >= 0; i--) {
      const k = j * gw + i;
      if (!d[k]) continue;
      d[k] = Math.min(d[k], at(i + 1, j) + 1, at(i, j + 1) + 1, at(i + 1, j + 1) + D2, at(i - 1, j + 1) + D2);
    }
  const z = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    if (!inside[k]) {
      z[k] = -DEPTH;
      continue;
    }
    const e = Math.max(0, d[k] * S - S * 0.5);
    const t = Math.min(1, e / R);
    z[k] = -R * (1 - Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t))));
  }
  const zAt = (i: number, j: number) => z[Math.max(0, Math.min(gh - 1, j)) * gw + Math.max(0, Math.min(gw - 1, i))];
  const g = new Geo();
  const ids = new Int32Array(N).fill(-1);
  const near = (i: number, j: number): number => {
    // An outside vertex takes the colour of the painting just inside it, darkened (the wall).
    for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const ii = i + a;
      const jj = j + b;
      if (ii >= 0 && jj >= 0 && ii < gw && jj < gh && inside[jj * gw + ii]) return sample(ii, jj);
    }
    return -1;
  };
  const vid = (i: number, j: number): number => {
    const k = j * gw + i;
    if (ids[k] >= 0) return ids[k];
    const dzdx = (zAt(i + 1, j) - zAt(i - 1, j)) / (2 * S);
    const dzdy = (zAt(i, j + 1) - zAt(i, j - 1)) / (2 * S);
    const s = near(i, j);
    const c = s >= 0 ? [px[s] / 255, px[s + 1] / 255, px[s + 2] / 255] : STEEL_DARK;
    const x = i * S;
    const y = j * S;
    ids[k] = g.v(x0 + x, y0 + y, z[k], -dzdx, -dzdy, 1, inside[k] ? c : [c[0] * 0.72, c[1] * 0.72, c[2] * 0.72], M_ART, x / ww, y / wh);
    return ids[k];
  };
  for (let j = 0; j + 1 < gh; j++)
    for (let i = 0; i + 1 < gw; i++) {
      const a = j * gw + i;
      const b = a + 1;
      const c = a + gw;
      const e = c + 1;
      if (inside[a] || inside[b] || inside[c]) g.tri(vid(i, j), vid(i, j + 1), vid(i + 1, j));
      if (inside[b] || inside[e] || inside[c]) g.tri(vid(i + 1, j), vid(i, j + 1), vid(i + 1, j + 1));
    }
  return g;
}

/** How far back a room's wall stands, inside (interior units: a cell is 320 wide). */
export const ROOM_DEPTH = 250;

/**
 * A room seen from inside: its back wall (the baked painting) ROOM_DEPTH back, and its floor, ceiling
 * and sides running back to it from the cut (x0..x1, y0..y1: the room's opening, world y down).
 */
export function buildRoom(x0: number, x1: number, y0: number, y1: number): Geo {
  const g = new Geo();
  const D = ROOM_DEPTH;
  const quad = (p: V3[], n: V3, c: readonly number[], m: number, uvs: [number, number][]) => {
    const ids = p.map((q, i) => g.v(q[0], q[1], q[2], n[0], n[1], n[2], c, m, uvs[i][0], uvs[i][1]));
    g.tri(ids[0], ids[1], ids[2]);
    g.tri(ids[0], ids[2], ids[3]);
  };
  const flat: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  quad([[x0, y0, -D], [x1, y0, -D], [x1, y1, -D], [x0, y1, -D]], OUT, STEEL_DARK, M_ART, flat);
  // The deck (its plating tiled every 80 units) and the ceiling.
  const T = 80;
  quad([[x0, y1, -D], [x1, y1, -D], [x1, y1, 0], [x0, y1, 0]], [0, -1, 0], [1, 1, 1], M_DECK, [[x0 / T, -D / T], [x1 / T, -D / T], [x1 / T, 0], [x0 / T, 0]]);
  quad([[x0, y0, 0], [x1, y0, 0], [x1, y0, -D], [x0, y0, -D]], [0, 1, 0], STEEL, M_STEEL, flat);
  // The sides.
  quad([[x0, y0, 0], [x0, y0, -D], [x0, y1, -D], [x0, y1, 0]], [1, 0, 0], STEEL, M_STEEL, flat);
  quad([[x1, y0, -D], [x1, y0, 0], [x1, y1, 0], [x1, y1, -D]], [-1, 0, 0], STEEL, M_STEEL, flat);
  return g;
}

const VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec4 aCol;
layout(location = 3) in vec2 aUv;
uniform mat4 uProj;
uniform vec3 uEye;
out vec3 vPos;
out vec3 vN;
out vec4 vCol;
out vec2 vUv;
void main() {
  vPos = aPos;
  vN = aNorm;
  vCol = aCol;
  vUv = aUv;
  gl_Position = uProj * vec4(aPos - uEye, 1.0);
}
`;

const FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vPos;
in vec3 vN;
in vec4 vCol;
in vec2 vUv;
out vec4 fragColor;
uniform vec3 uEye;
uniform sampler2D uArt;
uniform vec2 uTexel;
uniform sampler2D uColumn;
uniform sampler2D uGirder;
uniform float uDepth;
uniform float uInside;
uniform sampler2D uDeck;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float lum(vec3 c) { return dot(c, vec3(0.3, 0.55, 0.15)); }

void main() {
  float mat = floor(vCol.a + 0.5);
  // (The normals are built facing out; the winding is not relied on.)
  vec3 N = normalize(vN);
  vec3 V = normalize(uEye - vPos);
  vec3 alb = vCol.rgb;
  float gloss = 0.0;
  float shine = 0.12;
  if (mat < 0.5) {
    // The painting: on the face, its own colours, with its brush detail raised a little so rivets
    // and seams catch the light; on the walls, the colour at the edge (from the vertex).
    vec4 t = texture(uArt, vUv);
    if (t.a > 0.5 && N.z > 0.25) {
      alb = t.rgb;
      float l0 = lum(t.rgb);
      float lx = lum(texture(uArt, vUv + vec2(uTexel.x, 0.0)).rgb) - lum(texture(uArt, vUv - vec2(uTexel.x, 0.0)).rgb);
      float ly = lum(texture(uArt, vUv + vec2(0.0, uTexel.y)).rgb) - lum(texture(uArt, vUv - vec2(0.0, uTexel.y)).rgb);
      N = normalize(N + vec3(-lx, ly, 0.0) * 1.6 * N.z);
      gloss = smoothstep(0.35, 0.75, l0) * 0.5;
    } else {
      // The walls: the edge colour, plated, darker as they run back.
      vec2 p = vec2(vPos.x + vPos.y, vPos.z);
      float rib = smoothstep(0.42, 0.5, abs(fract(vPos.z / 14.0) - 0.5));
      alb *= (0.82 + 0.25 * vnoise(p * 0.15)) * (1.0 - 0.3 * rib);
      gloss = 0.25;
    }
  } else if (mat < 1.5) {
    alb = texture(uColumn, vUv).rgb;
    gloss = 0.3;
  } else if (mat < 2.5) {
    alb = texture(uGirder, vUv).rgb;
    gloss = 0.3;
  } else if (mat < 3.5) {
    float m = vnoise(vPos.xy * 0.18 + vPos.z * 0.07);
    alb *= 0.8 + 0.4 * m;
    // Rust weeping down the steel.
    float streak = smoothstep(0.55, 0.9, vnoise(vec2(vPos.x * 0.9 + vPos.z * 0.5, vPos.y * 0.03)));
    alb = mix(alb, vec3(0.4, 0.2, 0.09), streak * 0.45);
    gloss = 0.25;
  } else if (mat < 4.5) {
    float m = vnoise(vPos.xy * 0.3 + vPos.z * 0.11);
    alb *= 0.85 + 0.25 * m;
    gloss = 1.0;
    shine = 0.55;
  } else if (mat < 5.5) {
    float m = vnoise(vPos.xy * 0.4 + vPos.z * 0.2);
    alb *= 0.75 + 0.4 * m;
    alb = mix(alb, alb * vec3(0.7, 0.85, 0.7), smoothstep(0.6, 0.9, vnoise(vPos.xy * 0.13)) * 0.6);
    gloss = 0.8;
    shine = 0.45;
  } else if (mat < 6.5) {
    float m = vnoise(vPos.xy * 0.35 + vPos.z * 0.2);
    alb *= 0.7 + 0.5 * m;
    gloss = 0.15;
  } else {
    // A room's deck, running back from the cut: its painted plating, tiled.
    alb = texture(uDeck, vUv).rgb;
    gloss = 0.35;
  }
  vec3 L;
  float wrap;
  vec3 col;
  if (uInside > 0.5) {
    // Inside a room: lit from its ceiling lamps, in front; the painted wall as it was painted, with
    // its corners in shadow, and the floor, ceiling and sides darker toward the back.
    L = normalize(vec3(0.2, 1.0, 0.6));
    wrap = clamp((dot(N, L) + 0.5) / 1.5, 0.0, 1.0);
    col = alb * (0.62 + 0.5 * wrap);
    if (mat < 0.5) {
      vec2 e = min(vUv, 1.0 - vUv) * vec2(uTexel.y / uTexel.x, 1.0);
      col *= mix(0.62, 1.0, smoothstep(0.0, 0.09, min(e.x, e.y)));
    } else {
      col *= mix(0.6, 1.0, clamp((vPos.z + uDepth) / uDepth, 0.0, 1.0));
    }
    float spec = pow(max(dot(reflect(-L, N), V), 0.0), mix(10.0, 40.0, gloss));
    col += spec * gloss * shine * 0.6;
    fragColor = vec4(col, 1.0);
    return;
  }
  // Lit from above and in front (the surface's light); the 2D lighting falls on this after.
  L = normalize(vec3(0.35, 1.0, 0.75));
  wrap = clamp((dot(N, L) + 0.4) / 1.4, 0.0, 1.0);
  col = alb * (0.5 + 0.65 * wrap);
  // Deeper is darker: the backs of the walls and the far columns sit in the base's shadow.
  col *= mix(0.55, 1.0, clamp((vPos.z + uDepth) / uDepth, 0.0, 1.0));
  // What faces down is in shadow.
  col *= 1.0 - 0.25 * smoothstep(0.2, 0.9, -N.y);
  float spec = pow(max(dot(reflect(-L, N), V), 0.0), mix(10.0, 40.0, gloss));
  col += spec * gloss * shine * mix(vec3(1.0), alb * 2.0, mat > 4.5 && mat < 5.5 ? 0.7 : 0.15);
  // A cool rim where it turns away (the water's light round the edge).
  col += pow(1.0 - max(dot(N, V), 0.0), 4.0) * vec3(0.05, 0.08, 0.08);
  fragColor = vec4(col, 1.0);
}
`;

interface Gpu {
  vao: WebGLVertexArrayObject;
  bufs: WebGLBuffer[];
  count: number;
}

interface PieceGpu {
  gpu: Gpu;
  tex: WebGLTexture;
  texel: [number, number];
  /** A room's deck plating. */
  deck?: WebGLTexture | null;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`EarthBase3D shader: ${gl.getShaderInfoLog(s)}`);
  return s;
}

export class EarthBase3D {
  readonly sprite = new Sprite(Texture.EMPTY);
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private readonly u: Record<string, WebGLUniformLocation | null> = {};
  private kit: Gpu | null = null;
  private pieces = new Map<number, PieceGpu>();
  private column: WebGLTexture | null = null;
  private girder: WebGLTexture | null = null;
  private pierArt: { column?: Texture; girder?: Texture } = {};
  private source: CanvasSource | null = null;
  private size = '';

  static create(): EarthBase3D | null {
    if (!EARTH_BASE3D || typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true });
    if (!gl) return null;
    try {
      return new EarthBase3D(canvas, gl);
    } catch (e) {
      console.warn('The 3D Earth base could not start; the paintings stay.', e);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas;
    this.gl = gl;
    canvas.width = 4;
    canvas.height = 4;
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`EarthBase3D link: ${gl.getProgramInfoLog(p)}`);
    this.prog = p;
    for (const n of ['uProj', 'uEye', 'uArt', 'uTexel', 'uColumn', 'uGirder', 'uDepth', 'uInside', 'uDeck']) this.u[n] = gl.getUniformLocation(p, n);
    this.sprite.label = 'earth base 3d';
    this.sprite.visible = false;
  }

  /** Is anything to draw (so the 2D supports and collars can step aside)? */
  get ready(): boolean {
    return !!this.kit || this.pieces.size > 0;
  }

  has(id: number): boolean {
    return this.pieces.has(id);
  }

  /** The paintings for the columns and girders (src/art/base/pier_*.webp), once loaded. */
  setPierArt(column?: Texture, girder?: Texture): void {
    this.pierArt = { column, girder };
    this.takePierArt();
  }

  /** The paintings stream in, so ask again until both are here. */
  private takePierArt(): void {
    const { column, girder } = this.pierArt;
    if (!this.column && column) this.column = this.image(column, true);
    if (!this.girder && girder) this.girder = this.image(girder, false);
  }

  private image(t: Texture, repeat: boolean): WebGLTexture | null {
    const res = t.source.resource as TexImageSource | undefined;
    if (!res) return null;
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, res);
    } catch {
      gl.deleteTexture(tex);
      return null;
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    return tex;
  }

  setKit(layout: BaseLayout): void {
    if (this.kit) this.free(this.kit);
    this.kit = this.upload(buildKit(layout));
  }

  /** A piece's baked painting (straight alpha) and where its top-left pixel lies in the world. */
  setPiece(id: number, kind: PieceKind, px: Uint8ClampedArray, w: number, h: number, res: number, x0: number, y0: number): void {
    this.removePiece(id);
    const tex = this.artTexture(px, w, h);
    this.pieces.set(id, { gpu: this.upload(buildRelief(px, w, h, res, x0, y0, kind)), tex, texel: [1 / w, 1 / h] });
  }

  private decks = new Map<Texture, WebGLTexture | null>();

  /** A room, inside (buildRoom): its wall's baked painting (w×h pixels) and its deck's painting. */
  setRoom(id: number, x0: number, x1: number, y0: number, y1: number, px: Uint8ClampedArray, w: number, h: number, deck?: Texture): void {
    this.removePiece(id);
    const tex = this.artTexture(px, w, h);
    let d: WebGLTexture | null = null;
    if (deck) {
      if (!this.decks.has(deck)) this.decks.set(deck, this.image(deck, true));
      d = this.decks.get(deck) ?? null;
    }
    this.pieces.set(id, { gpu: this.upload(buildRoom(x0, x1, y0, y1)), tex, texel: [1 / w, 1 / h], deck: d });
  }

  private artTexture(px: Uint8ClampedArray, w: number, h: number): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer, px.byteOffset, px.byteLength));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /** Drop every piece (a new set of rooms). */
  clear(): void {
    for (const id of [...this.pieces.keys()]) this.removePiece(id);
  }

  removePiece(id: number): void {
    const p = this.pieces.get(id);
    if (!p) return;
    this.free(p.gpu);
    this.gl.deleteTexture(p.tex);
    this.pieces.delete(id);
  }

  private upload(geo: Geo): Gpu {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const bufs: WebGLBuffer[] = [];
    const attr = (loc: number, data: number[], size: number) => {
      const b = gl.createBuffer()!;
      bufs.push(b);
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    attr(0, geo.pos, 3);
    attr(1, geo.norm, 3);
    attr(2, geo.col, 4);
    attr(3, geo.uv, 2);
    const ib = gl.createBuffer()!;
    bufs.push(ib);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(geo.idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, bufs, count: geo.idx.length };
  }

  private free(g: Gpu): void {
    this.gl.deleteVertexArray(g.vao);
    for (const b of g.bufs) this.gl.deleteBuffer(b);
  }

  /** Draw for this frame: the 2D camera's centre (cx, cy), zoom in CSS px per unit. */
  render(cx: number, cy: number, zoom: number, cssW: number, cssH: number, pxPerCss: number, show: boolean, inside = false): void {
    const ok = show && this.ready;
    this.sprite.visible = ok;
    if (!ok) return;
    this.takePierArt();
    const gl = this.gl;
    const res = Math.min(2, Math.max(0.5, pxPerCss));
    const w = Math.max(2, Math.min(3600, Math.round(cssW * res)));
    const h = Math.max(2, Math.min(2200, Math.round(cssH * res)));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const key = `${w}x${h}`;
    if (!this.source || key !== this.size) {
      this.size = key;
      this.source?.destroy();
      this.source = new CanvasSource({ resource: this.canvas });
      this.sprite.texture = new Texture({ source: this.source, frame: new Rectangle(0, 0, w, h) });
    }
    gl.viewport(0, 0, w, h);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    const v = view3d(cx, cy, zoom, cssW, cssH, inside ? 0 : tiltFor(cy, true));
    gl.uniformMatrix4fv(this.u.uProj, false, v.P);
    gl.uniform3f(this.u.uEye, v.eye[0], v.eye[1], v.eye[2]);
    gl.uniform1f(this.u.uDepth, inside ? ROOM_DEPTH : DEPTH);
    gl.uniform1f(this.u.uInside, inside ? 1 : 0);
    gl.uniform1i(this.u.uDeck, 3);
    gl.uniform1i(this.u.uArt, 0);
    gl.uniform1i(this.u.uColumn, 1);
    gl.uniform1i(this.u.uGirder, 2);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.column);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.girder);
    gl.activeTexture(gl.TEXTURE0);
    const draw = (g: Gpu) => {
      gl.bindVertexArray(g.vao);
      gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0);
    };
    if (this.kit) draw(this.kit);
    for (const p of this.pieces.values()) {
      if (p.deck !== undefined) {
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, p.deck);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.bindTexture(gl.TEXTURE_2D, p.tex);
      gl.uniform2f(this.u.uTexel, p.texel[0], p.texel[1]);
      draw(p.gpu);
    }
    gl.bindVertexArray(null);
    this.source!.update();
    const viewW = cssW / zoom;
    const viewH = cssH / zoom;
    this.sprite.position.set(cx - viewW / 2, cy - viewH / 2);
    this.sprite.width = viewW;
    this.sprite.height = viewH;
  }
}
