import { Geometry, Mesh, type Shader, type Texture } from 'pixi.js';
import { mobileProfile } from '../presets';
import { smooth } from '../world/terrain';
import { createEdgeFadeShader, fetchTexture } from './biomeGround';

/**
 * Europa painted like Earth's regions (Dec 19, 2026): each region has a contour-following seabed
 * strip over a rock fill, and, under the shelf, an ice strip along the collision roof with the same
 * fill above it. Regions overlap: the one on top fades out over its neighbour. Textures load when
 * Kestrel reaches Europa and are released when he leaves. Without them (or with ?art=procedural)
 * the scene keeps its code-drawn ice and silt.
 */

const files = import.meta.glob<string>('./ground/europa-*.webp', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

/** A painted edge: texture file, and its height in world units toward the open water and into the ground or ice. */
interface Edge {
  file: string;
  out: number;
  into: number;
  shade: number;
  tint?: number;
  /** Icicles hang down, they do not stick out sideways: how far they reach on a sheer wall, and where their roots are in the texture (0..1). */
  wall?: { out: number; root: number };
}
interface Region {
  id: 'ice' | 'passage' | 'floe' | 'deep' | 'cavern' | 'plume';
  fill: string;
  /** Lightens the seabed's rock, so a mound does not look hollow under its strip. */
  fillShade?: number;
  floor: Edge;
  /** Spans of seabed [x0, fadeIn, x1, fadeOut]. */
  floorSpans: readonly (readonly [number, number, number, number])[];
  roof?: Edge;
  roofSpan?: readonly [number, number, number, number];
  /** The mass above the roof, where it differs from the seabed's. */
  roofFill?: string;
}
/** Each is drawn over the ones before it, and fades out across the overlap. */
const REGIONS: readonly Region[] = [
  {
    id: 'plume',
    fill: 'deep-fill',
    fillShade: 1.7,
    floor: { file: 'plume-strip', out: 8, into: 80, shade: 0.62 },
    floorSpans: [[17750, 1, 22800, 1]],
    roofFill: 'ice-fill',
    roof: { file: 'plume-ceiling', out: 34, into: 56, shade: 0.66, tint: 0xc2e0f0, wall: { out: 14, root: 0.45 } },
    roofSpan: [17750, 1, 22800, 1],
  },
  {
    id: 'cavern',
    fill: 'cavern-fill',
    floor: { file: 'cavern-strip', out: 9, into: 82, shade: 0.85 },
    floorSpans: [[13840, 1, 18000, 220]],
    roof: { file: 'cavern-ceiling', out: 34, into: 52, shade: 0.9 },
    roofSpan: [13880, 1, 18000, 220],
  },
  {
    id: 'deep',
    fill: 'deep-fill',
    fillShade: 1.5,
    floor: { file: 'deep-strip', out: 8, into: 78, shade: 0.8 },
    floorSpans: [[11270, 1, 13580, 1]],
  },
  {
    id: 'floe',
    fill: 'floe-fill',
    floor: { file: 'floe-strip', out: 9, into: 88, shade: 0.72 },
    // The floe field's seabed as far down as the abyss's west cliff, then its far shore to the caverns' mouth.
    floorSpans: [[8350, 1, 11420, 120], [13440, 120, 14100, 250]],
  },
  {
    id: 'passage',
    fill: 'passage-fill',
    floor: { file: 'passage-strip', out: 8, into: 78, shade: 0.78 },
    floorSpans: [[5950, 1, 8600, 220]],
    roof: { file: 'passage-ceiling', out: 11, into: 59, shade: 0.95 },
    roofSpan: [5950, 1, 8620, 1],
  },
  {
    id: 'ice',
    fill: 'ice-fill',
    floor: { file: 'ice-strip', out: 9, into: 119, shade: 1 },
    floorSpans: [[-400, 1, 6200, 220]],
    roof: { file: 'ceiling-strip', out: 34, into: 94, shade: 1 },
    roofSpan: [-400, 1, 6200, 220],
  },
];
/** One texture repeat along an edge, and one repeat of a fill, in world units. */
const EDGE_TILE_W = 1024;
const FILL_TILE = 512;
/** How far the ice behind the roof strip stops above the roof, so it never shows between the icicles. */
const FILL_LIFT = 40;
/** Fill shade by depth behind the edge: at it, 160-200, 640-700 and far behind. */
const ROOF_SHADE = [0.8, 0.62, 0.5, 0.5] as const;
const FLOOR_SHADE = [1, 0.85, 0.55, 0.3] as const;
/** Slopes (dy/dx) over which the seabed's strip darkens (silt gives way to bare rock on a cliff). */
const SLOPE_DIM0 = 1;
const SLOPE_DIM1 = 4;
const SLOPE_DIM = 0.5;
/** How far a roof's cliff face is painted up where it meets the open sky. */
const CLIFF_TOP = 1100;

interface Contour {
  xs: number[];
  ys: number[];
  /** Arc length along the contour, so texture does not stretch on slopes. */
  arc: number[];
  slope: number[];
}

/** Sample a height function every 8 units, with its slope and arc length. */
function sampleContour(height: (x: number) => number, x0: number, x1: number): Contour {
  const c: Contour = { xs: [], ys: [], arc: [], slope: [] };
  const n = Math.max(1, Math.ceil((x1 - x0) / 8));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    c.xs.push(x);
    c.ys.push(height(x));
  }
  trace(c);
  return c;
}
function trace(c: Contour): void {
  const n = c.xs.length;
  c.arc = [0];
  c.slope = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    c.slope.push(c.xs[b] > c.xs[a] ? Math.abs(c.ys[b] - c.ys[a]) / (c.xs[b] - c.xs[a]) : 0);
    if (i > 0) c.arc.push(c.arc[i - 1] + Math.hypot(c.xs[i] - c.xs[i - 1], c.ys[i] - c.ys[i - 1]));
  }
}

/** The stretches of roof between x0 and x1 that are closed over, with the exact x of each opening. */
function closedSpans(roof: (x: number) => number, open: number, x0: number, x1: number): { x0: number; x1: number; wallW: boolean; wallE: boolean }[] {
  const isOpen = (x: number) => roof(x) === open;
  const edge = (a: number, b: number) => {
    const at = isOpen(a);
    for (let k = 0; k < 16; k++) {
      const m = (a + b) / 2;
      if (isOpen(m) === at) a = m;
      else b = m;
    }
    return at ? b : a;
  };
  const out: { x0: number; x1: number; wallW: boolean; wallE: boolean }[] = [];
  let from: { x: number; wall: boolean } | null = isOpen(x0) ? null : { x: x0, wall: false };
  for (let x = x0 + 8; x <= x1; x += 8) {
    if (isOpen(x) && from) {
      out.push({ x0: from.x, x1: edge(x - 8, x), wallW: from.wall, wallE: true });
      from = null;
    } else if (!isOpen(x) && !from) from = { x: edge(x - 8, x), wall: true };
  }
  if (from) out.push({ x0: from.x, x1, wallW: from.wall, wallE: false });
  return out;
}

/** The same contour with its points evenly spaced along its length, so steep walls count as much as flat ground. */
function even(c: Contour): Contour {
  const o: Contour = { xs: [], ys: [], arc: [], slope: [] };
  const len = c.arc[c.arc.length - 1];
  const n = Math.max(1, Math.ceil(len / 8));
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const s = (len * i) / n;
    while (k < c.arc.length - 2 && c.arc[k + 1] < s) k++;
    const t = (s - c.arc[k]) / (c.arc[k + 1] - c.arc[k] || 1);
    o.xs.push(c.xs[k] + (c.xs[k + 1] - c.xs[k]) * t);
    o.ys.push(c.ys[k] + (c.ys[k + 1] - c.ys[k]) * t);
  }
  trace(o);
  return o;
}

/** Unit normals from a wide chord, so a strip bends round the foot of a wall without folding over itself. */
function normals(c: Contour): { nx: number[]; ny: number[] } {
  const n = c.xs.length;
  const nx: number[] = [];
  const ny: number[] = [];
  for (let i = 0; i < n; i++) {
    let a = i;
    let b = i;
    while (a > 0 && i - a < 9) a--;
    while (b < n - 1 && b - i < 9) b++;
    const dx = c.xs[b] - c.xs[a];
    const dy = c.ys[b] - c.ys[a];
    const l = Math.hypot(dx, dy) || 1;
    nx.push(-dy / l);
    ny.push(dx / l);
  }
  return { nx, ny };
}

interface Vertex {
  x: number;
  y: number;
  u: number;
  v: number;
  alpha: number;
  shade: number;
}
type GroundMesh = Mesh<Geometry, Shader>;

function makeMesh(rows: number, c: Contour, span: readonly [number, number, number, number], texture: Texture, label: string, vertex: (i: number, r: number) => Vertex): GroundMesh {
  const n = c.xs.length;
  const positions = new Float32Array(n * rows * 2);
  const uvs = new Float32Array(n * rows * 2);
  const alphas = new Float32Array(n * rows);
  const shades = new Float32Array(n * rows);
  for (let i = 0; i < n; i++) {
    for (let r = 0; r < rows; r++) {
      const v = vertex(i, r);
      const k = i * rows + r;
      positions.set([v.x, v.y], k * 2);
      uvs.set([v.u, v.v], k * 2);
      alphas[k] = v.alpha;
      shades[k] = v.shade;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    for (let r = 0; r < rows - 1; r++) {
      const a = i * rows + r;
      const b = a + rows;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new Geometry({
    attributes: { aPosition: positions, aUV: uvs, aAlpha: alphas, aShade: shades },
    indexBuffer: new Uint32Array(idx),
  });
  const mesh = new Mesh({ geometry, shader: createEdgeFadeShader(texture, span[0], span[1], span[2], span[3]), label });
  mesh.once('destroyed', () => geometry.destroy(true));
  return mesh;
}

/** Meshes for every region, in drawing order. `roof` returns `open` where the water reaches the sky; `top` is the ice's own top. */
export function createEuropaGround(t: EuropaGroundTextures, floor: (x: number) => number, roof: (x: number) => number, top: (x: number) => number, open: number, bottom: number): GroundMesh[] {
  const out: GroundMesh[] = [];
  for (const g of REGIONS) {
    for (const span of g.floorSpans) {
      const c = sampleContour(floor, span[0], span[2]);
      const l = even(c);
      const { nx, ny } = normals(l);
      const e = g.floor;
      const lit = g.fillShade ?? 1;
      const dim = (i: number) => 1 - SLOPE_DIM * smooth((l.slope[i] - SLOPE_DIM0) / (SLOPE_DIM1 - SLOPE_DIM0));
      out.push(
        makeMesh(4, c, span, t[g.fill], `${g.id}FloorFill`, (i, r) => {
          const y0 = c.ys[i] + 6;
          const y = [y0, y0 + 160, y0 + 640, Math.max(y0 + 800, bottom)][r];
          return { x: c.xs[i], y, u: c.xs[i] / FILL_TILE, v: y / FILL_TILE, alpha: 1, shade: FLOOR_SHADE[r] * lit };
        }),
        makeMesh(2, l, span, t[e.file], `${g.id}FloorStrip`, (i, r) => {
          const d = r ? e.into : -e.out;
          return { x: l.xs[i] + nx[i] * d, y: l.ys[i] + ny[i] * d, u: l.arc[i] / EDGE_TILE_W, v: r, alpha: r ? (dim(i) - 1 + SLOPE_DIM) / SLOPE_DIM : 1, shade: e.shade * dim(i) * (r ? 0.9 : 1) };
        }),
      );
    }
    if (g.roof && g.roofSpan) {
      const e = g.roof;
      const [s0, f0, s1, f1] = g.roofSpan;
      // (The walls' strips lean out over the openings: the shader's edges stand clear of them.)
      const span = [s0 - 80, f0, f1 > 1 ? s1 : s1 + 80, f1] as const;
      for (const p of closedSpans(roof, open, s0, s1)) {
        const c = sampleContour(roof, p.x0, p.x1);
        const n = c.xs.length;
        // (Straight up, so on a steep wall the lift grows to stay behind the strip; the least of its
        // neighbours', so a sharp bend leaves no hole.)
        const lifts = c.slope.map((k) => Math.min(160, FILL_LIFT * Math.hypot(1, k)));
        const lift = lifts.map((_, i) => Math.min(...lifts.slice(Math.max(0, i - 8), i + 9)));
        out.push(
          makeMesh(4, c, span, t[g.roofFill ?? g.fill], `${g.id}RoofFill`, (i, r) => {
            const cap = top(c.xs[i]);
            const y = Math.max(cap, [c.ys[i] - lift[i], c.ys[i] - 200, c.ys[i] - 700, Math.min(c.ys[i] - 1500, -1100)][r]);
            return { x: c.xs[i], y, u: c.xs[i] / FILL_TILE, v: y / FILL_TILE, alpha: r === 3 && y > cap ? 0 : 1, shade: ROOF_SHADE[r] };
          }),
        );
        // The strip carries on up the walls of an opening.
        const wall = (x: number, y0: number) => {
          const ys: number[] = [];
          const end = Math.max(top(x) - 4, y0 - CLIFF_TOP);
          for (let y = y0 - 8; y > end; y -= 8) ys.push(y);
          if (y0 > end) ys.push(end);
          return ys;
        };
        const west = p.wallW ? wall(p.x0, c.ys[0]).reverse() : [];
        const east = p.wallE ? wall(p.x1, c.ys[n - 1]) : [];
        c.xs.unshift(...west.map(() => p.x0));
        c.ys.unshift(...west);
        c.xs.push(...east.map(() => p.x1));
        c.ys.push(...east);
        trace(c);
        const l = even(c);
        const { nx, ny } = normals(l);
        const root = e.wall?.root ?? 0.5;
        const strip = makeMesh(3, l, span, t[e.file], `${g.id}RoofStrip`, (i, r) => {
          const v = [0, root, 1][r];
          const hang = e.wall ? Math.max(0, ny[i]) ** 2 : 1;
          const d = (v * (e.out + e.into) - e.into) * hang + [-e.into, 0, e.wall?.out ?? 0][r] * (1 - hang);
          return { x: l.xs[i] + nx[i] * d, y: l.ys[i] + ny[i] * d, u: l.arc[i] / EDGE_TILE_W, v, alpha: 1, shade: e.shade };
        });
        if (e.tint !== undefined) strip.tint = e.tint;
        out.push(strip);
      }
    }
  }
  return out;
}

/** The textures by file name. */
export type EuropaGroundTextures = Record<string, Texture>;

const RETRY_SECONDS = 30;

/** Loads the painted ground on Europa, all at once (so no redraw lands mid-swim), and frees it on the way home. */
export class EuropaGround {
  textures: EuropaGroundTextures | null = null;
  private loading = false;
  private retryIn = 0;
  private destroyed = false;

  constructor(
    private readonly enabled: boolean,
    private readonly mipmaps: boolean,
    private readonly onChange: () => void,
  ) {}

  update(dt: number): void {
    this.retryIn = Math.max(0, this.retryIn - dt);
    if (this.enabled && !this.destroyed && !this.textures && !this.loading && this.retryIn <= 0) void this.load();
  }

  private async load(): Promise<void> {
    this.loading = true;
    const m = mobileProfile;
    const mipmaps = !m && this.mipmaps;
    const got: EuropaGroundTextures = {};
    const one = async (name: string, w: number, h: number, repeatV: boolean) => {
      const url = files[`./ground/europa-${name}${m ? '-mobile' : ''}.webp`];
      if (!url) throw new Error(`Missing Europa ground texture ${name}`);
      got[name] = await fetchTexture(url, m ? w / 2 : w, m ? h / 2 : h, { repeatU: true, repeatV, mipmaps });
    };
    const fills = new Set(REGIONS.flatMap((g) => [g.fill, g.roofFill ?? g.fill]));
    const edges = REGIONS.flatMap((g) => (g.roof ? [g.floor.file, g.roof.file] : [g.floor.file]));
    const done = await Promise.allSettled([...[...fills].map((f) => one(f, 512, 512, true)), ...edges.map((f) => one(f, 1024, 128, false))]);
    this.loading = false;
    const failed = done.find((d) => d.status === 'rejected');
    if (failed || this.destroyed) {
      for (const t of Object.values(got)) t.destroy(true);
      if (this.destroyed) return;
      this.retryIn = RETRY_SECONDS;
      console.warn('Europa ground artwork could not be loaded. Using code-drawn ice and silt.', (failed as PromiseRejectedResult).reason);
      return;
    }
    this.textures = got;
    this.onChange();
  }

  release(): void {
    const t = this.textures;
    if (!t) return;
    this.textures = null;
    this.onChange();
    for (const x of Object.values(t)) x.destroy(true);
  }

  destroy(): void {
    this.release();
    this.destroyed = true;
  }
}
