import { Geometry, ImageSource, Mesh, Shader, Texture } from 'pixi.js';
import { mobileProfile } from '../presets';
import { groundY, smooth, WORLD_H, WORLD_W, WORLD_X0 } from '../world/terrain';

/**
 * Reusable per-biome painted ground system (P12h pilot: Reef Top).
 *
 * Each biome entry defines a contour-following top-of-ground strip (mapped along groundY(x)
 * as a single repeating triangle-strip Mesh) and a tiled rock fill Mesh underneath it. Both use
 * a lightweight smoothstep horizontal edge fade so transitions into adjacent terrain stay seamless.
 *
 * Adding the next biome is one data entry in `BIOME_GROUNDS` plus its desktop/mobile WebP pair
 * in `src/art/ground/`.
 */

const files = import.meta.glob<string>('./ground/*.webp', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

export type BiomeGroundId = 'basin' | 'reeftop' | 'meadow' | 'forest' | 'shelf';

export interface BiomeGroundSpec {
  id: BiomeGroundId;
  /** World x span of the underlying tiled rock fill (including west/east fades). */
  fillX0: number;
  fillX1: number;
  fillFadeWest: number;
  fillFadeEast: number;
  /** World x span of the contour-following painted top strip (including west/east fades). */
  stripX0: number;
  stripX1: number;
  stripFadeWest: number;
  stripFadeEast: number;
  /** Optional world-x cutouts (e.g. narrow crevices) where the top strip fades out cleanly and fill returns to groundY. */
  stripGaps?: readonly { x0: number; x1: number; fade: number }[];
  /** World units the strip rises above groundY(x) (low sea fans / grass tufts) and extends below it. */
  stripAbove: number;
  stripDepth: number;
  /** World width of one horizontal repeat of the strip texture. */
  stripTileWidth: number;
  /** World size (square) of one repeat of the tiled fill texture. */
  fillTileSize: number;
  /** Bottom y of the fill rock mass. */
  fillBottom: number;
  /** How far below groundY(x) the fill top sits where the strip is fully opaque, so the organic crust silhouette stands clean. */
  fillTopInset: number;
  /** Optional horizontal vertex spacing for the strip and fill meshes (defaults: 10 and 16 wu). */
  stripStep?: number;
  fillStep?: number;
  stripDesktop: { file: string; width: number; height: number };
  stripMobile: { file: string; width: number; height: number };
  fillDesktop: { file: string; size: number };
  fillMobile: { file: string; size: number };
}

export const BIOME_GROUNDS: readonly BiomeGroundSpec[] = [
  {
    id: 'basin',
    fillX0: WORLD_X0 - 60,
    fillX1: 435,
    fillFadeWest: 1,
    fillFadeEast: 68,
    stripX0: WORLD_X0 - 60,
    stripX1: 266,
    stripFadeWest: 1,
    stripFadeEast: 24,
    // Fade the top strip cleanly off every steep riser (west wall drop, west stepped slope,
    // and the three east terrace risers) so risers show unsheared layered shale fill.
    stripGaps: [
      { x0: -3142, x1: -3088, fade: 18 }, // west wall drop down to WALL_NOOK ledge
      { x0: -2804, x1: -2754, fade: 14 }, // nook east riser (W1)
      { x0: -2690, x1: -2644, fade: 12 }, // west step W2
      { x0: -2578, x1: -2532, fade: 12 }, // west step W3
      { x0: -2466, x1: -2420, fade: 12 }, // west step W4
      { x0: -2354, x1: -2308, fade: 12 }, // west step W5
      { x0: -2244, x1: -2194, fade: 14 }, // west step W6 down to main basin floor
      { x0: -1080, x1: -1026, fade: 18 }, // east terrace riser E1
      { x0: -632, x1: -578, fade: 18 },   // east terrace riser E2
      { x0: -184, x1: -130, fade: 18 },   // east terrace riser E3
    ],
    stripAbove: 22,
    stripDepth: 108,
    stripTileWidth: 1024,
    fillTileSize: 512,
    fillBottom: WORLD_H + 300,
    fillTopInset: 8,
    stripStep: 8,
    fillStep: 8,
    stripDesktop: { file: './ground/basin-strip.webp', width: 1024, height: 128 },
    stripMobile: { file: './ground/basin-strip-mobile.webp', width: 512, height: 64 },
    fillDesktop: { file: './ground/basin-fill.webp', size: 512 },
    fillMobile: { file: './ground/basin-fill-mobile.webp', size: 256 },
  },
  {
    id: 'reeftop',
    fillX0: 14560,
    fillX1: 19480,
    fillFadeWest: 320,
    fillFadeEast: 240,
    stripX0: 15020,
    stripX1: 19420,
    stripFadeWest: 200,
    stripFadeEast: 180,
    stripAbove: 30,
    stripDepth: 114,
    stripTileWidth: 1152,
    fillTileSize: 512,
    fillBottom: WORLD_H + 300,
    fillTopInset: 10,
    stripDesktop: { file: './ground/reeftop-strip.webp', width: 1024, height: 128 },
    stripMobile: { file: './ground/reeftop-strip-mobile.webp', width: 512, height: 64 },
    fillDesktop: { file: './ground/reeftop-fill.webp', size: 512 },
    fillMobile: { file: './ground/reeftop-fill-mobile.webp', size: 256 },
  },
  {
    id: 'meadow',
    fillX0: 6700,
    fillX1: 8520,
    fillFadeWest: 160,
    fillFadeEast: 130,
    stripX0: 6790,
    stripX1: 8420,
    stripFadeWest: 120,
    stripFadeEast: 100,
    stripGaps: [{ x0: 7660, x1: 7740, fade: 35 }],
    stripAbove: 36,
    stripDepth: 92,
    stripTileWidth: 1024,
    fillTileSize: 512,
    fillBottom: WORLD_H + 300,
    fillTopInset: 6,
    stripStep: 8,
    fillStep: 8,
    stripDesktop: { file: './ground/meadow-strip.webp', width: 1024, height: 128 },
    stripMobile: { file: './ground/meadow-strip-mobile.webp', width: 512, height: 64 },
    fillDesktop: { file: './ground/meadow-fill.webp', size: 512 },
    fillMobile: { file: './ground/meadow-fill-mobile.webp', size: 256 },
  },
  {
    id: 'forest',
    fillX0: 9760,
    fillX1: 14960,
    fillFadeWest: 160,
    fillFadeEast: 120,
    stripX0: 9940,
    stripX1: 14790,
    stripFadeWest: 130,
    stripFadeEast: 150,
    // Keep the Forest Hollow shaft mouth & cuttable kelp wall (10285..10435) completely clear of the ground strip.
    stripGaps: [{ x0: 10290, x1: 10430, fade: 30 }],
    stripAbove: 34,
    stripDepth: 106,
    stripTileWidth: 1024,
    fillTileSize: 512,
    fillBottom: WORLD_H + 300,
    fillTopInset: 8,
    stripStep: 8,
    fillStep: 10,
    stripDesktop: { file: './ground/forest-strip.webp', width: 1024, height: 128 },
    stripMobile: { file: './ground/forest-strip-mobile.webp', width: 512, height: 64 },
    fillDesktop: { file: './ground/forest-fill.webp', size: 512 },
    fillMobile: { file: './ground/forest-fill-mobile.webp', size: 256 },
  },
  {
    id: 'shelf',
    fillX0: 19660,
    fillX1: 25660,
    fillFadeWest: 180,
    fillFadeEast: 180,
    stripX0: 19740,
    stripX1: 25600,
    stripFadeWest: 150,
    stripFadeEast: 160,
    stripAbove: 20,
    stripDepth: 108,
    stripTileWidth: 1024,
    fillTileSize: 512,
    fillBottom: WORLD_H + 300,
    fillTopInset: 10,
    stripStep: 8,
    fillStep: 12,
    stripDesktop: { file: './ground/shelf-strip.webp', width: 1024, height: 128 },
    stripMobile: { file: './ground/shelf-strip-mobile.webp', width: 512, height: 64 },
    fillDesktop: { file: './ground/shelf-fill.webp', size: 512 },
    fillMobile: { file: './ground/shelf-fill-mobile.webp', size: 256 },
  },
];

export interface BiomeGroundTextures {
  strip: Texture;
  fill: Texture;
}

const VERTEX = /* glsl */ `#version 300 es
precision highp float;

in vec2 aPosition;
in vec2 aUV;
in float aAlpha;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

out vec2 vUV;
out float vWorldX;
out float vAlpha;

void main() {
  vUV = aUV;
  vWorldX = aPosition.x;
  vAlpha = aAlpha;
  vec3 pos = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0);
  gl_Position = vec4(pos.xy, 0.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUV;
in float vWorldX;
in float vAlpha;

uniform sampler2D uTexture;
uniform vec4 uColor;
uniform vec4 uEdge; // x0, fadeWest, x1, fadeEast

out vec4 finalColor;

void main() {
  float w = smoothstep(uEdge.x, uEdge.x + max(1.0, uEdge.y), vWorldX);
  float e = 1.0 - smoothstep(uEdge.z - max(1.0, uEdge.w), uEdge.z, vWorldX);
  float edge = w * e * vAlpha;
  vec4 tex = texture(uTexture, vUV);
  finalColor = tex * uColor * edge;
}
`;

function createEdgeFadeShader(texture: Texture, x0: number, fadeWest: number, x1: number, fadeEast: number): Shader {
  return Shader.from({
    gl: { vertex: VERTEX, fragment: FRAGMENT, name: 'fathomlight-biome-ground' },
    resources: {
      uTexture: texture.source,
      edgeUniforms: {
        uEdge: { value: new Float32Array([x0, fadeWest, x1, fadeEast]), type: 'vec4<f32>' },
      },
    },
  });
}

const gy = (x: number) => groundY(Math.max(WORLD_X0, Math.min(WORLD_W, x)));

/** Multiplicative cutout factor (1 outside stripGaps, smoothly 0 inside them). */
function gapMask(spec: BiomeGroundSpec, x: number): number {
  if (!spec.stripGaps) return 1;
  let mask = 1;
  for (const gap of spec.stripGaps) {
    const f = Math.max(1, gap.fade);
    const inGap = smooth((x - (gap.x0 - f)) / f) * (1 - smooth((x - gap.x1) / f));
    mask *= 1 - inGap;
  }
  return mask;
}

/** Build a contour-following triangle-strip Mesh along groundY(x) (1 draw call). */
export function createBiomeGroundStrip(spec: BiomeGroundSpec, texture: Texture): Mesh<Geometry, Shader> {
  const step = spec.stripStep ?? 10;
  const spanW = spec.stripX1 - spec.stripX0;
  const spans = Math.ceil(spanW / step);
  const positions = new Float32Array((spans + 1) * 4);
  const uvs = new Float32Array((spans + 1) * 4);
  const alphas = new Float32Array((spans + 1) * 2);
  const indices = new Uint32Array(spans * 6);

  for (let i = 0; i <= spans; i++) {
    const x = Math.min(spec.stripX1, spec.stripX0 + i * step);
    const y = gy(x);
    const u = (x - spec.stripX0) / spec.stripTileWidth;
    const a = gapMask(spec, x);
    positions.set([x, y - spec.stripAbove, x, y + spec.stripDepth], i * 4);
    uvs.set([u, 0, u, 1], i * 4);
    alphas.set([a, a], i * 2);
    if (i < spans) {
      const top = i * 2;
      indices.set([top, top + 2, top + 1, top + 2, top + 3, top + 1], i * 6);
    }
  }

  const geometry = new Geometry({
    attributes: {
      aPosition: positions,
      aUV: uvs,
      aAlpha: alphas,
    },
    indexBuffer: indices,
  });
  const shader = createEdgeFadeShader(texture, spec.stripX0, spec.stripFadeWest, spec.stripX1, spec.stripFadeEast);
  const mesh = new Mesh({ geometry, shader, label: `biomeGroundStrip:${spec.id}` });
  mesh.once('destroyed', () => geometry.destroy(true));
  return mesh;
}

/** Build the tiled rock-fill Mesh below the biome contour (1 draw call). */
export function createBiomeGroundFill(spec: BiomeGroundSpec, texture: Texture): Mesh<Geometry, Shader> {
  const step = spec.fillStep ?? 16;
  const spanW = spec.fillX1 - spec.fillX0;
  const spans = Math.ceil(spanW / step);
  const positions = new Float32Array((spans + 1) * 4);
  const uvs = new Float32Array((spans + 1) * 4);
  const alphas = new Float32Array((spans + 1) * 2);
  const indices = new Uint32Array(spans * 6);
  const tile = spec.fillTileSize;

  for (let i = 0; i <= spans; i++) {
    const x = Math.min(spec.fillX1, spec.fillX0 + i * step);
    // Inset the top edge slightly under the opaque painted strip across the plateau so
    // the organic crust/grass contour stands clean, returning to groundY(x) on bare cliffs and crevices.
    const stripCov =
      smooth((x - spec.stripX0) / Math.max(1, spec.stripFadeWest)) *
      (1 - smooth((x - (spec.stripX1 - spec.stripFadeEast)) / Math.max(1, spec.stripFadeEast))) *
      gapMask(spec, x);
    const topY = gy(x) + spec.fillTopInset * stripCov;
    const botY = spec.fillBottom;
    const u = x / tile;
    positions.set([x, topY, x, botY], i * 4);
    uvs.set([u, topY / tile, u, botY / tile], i * 4);
    alphas.set([1, 1], i * 2);
    if (i < spans) {
      const top = i * 2;
      indices.set([top, top + 2, top + 1, top + 2, top + 3, top + 1], i * 6);
    }
  }

  const geometry = new Geometry({
    attributes: {
      aPosition: positions,
      aUV: uvs,
      aAlpha: alphas,
    },
    indexBuffer: indices,
  });
  const shader = createEdgeFadeShader(texture, spec.fillX0, spec.fillFadeWest, spec.fillX1, spec.fillFadeEast);
  const mesh = new Mesh({ geometry, shader, label: `biomeGroundFill:${spec.id}` });
  mesh.once('destroyed', () => geometry.destroy(true));
  return mesh;
}

/** Load a standalone Texture bypassing Assets.cache so unload/reload lifecycle stays deterministic. */
async function fetchTexture(
  url: string,
  expectedW: number,
  expectedH: number,
  opts: { repeatU: boolean; repeatV: boolean; mipmaps: boolean },
): Promise<Texture> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = objUrl;
    await img.decode();
    if (img.naturalWidth !== expectedW || img.naturalHeight !== expectedH) {
      throw new Error(`Expected ${expectedW}×${expectedH} at ${url}, got ${img.naturalWidth}×${img.naturalHeight}`);
    }
    const source = new ImageSource({
      resource: img,
      addressModeU: opts.repeatU ? 'repeat' : 'clamp-to-edge',
      addressModeV: opts.repeatV ? 'repeat' : 'clamp-to-edge',
      scaleMode: 'linear',
      autoGenerateMipmaps: opts.mipmaps,
    });
    return new Texture({ source });
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

interface BiomeEntry {
  spec: BiomeGroundSpec;
  textures: BiomeGroundTextures | null;
  loading: boolean;
  idle: number;
  retryIn: number;
}

const LOAD_MARGIN = 2600;
const RELEASE_MARGIN = 4800;
const KEEP_SECONDS = 20;
const RETRY_SECONDS = 30;

/**
 * Loads per-biome ground textures on demand when the camera approaches and releases them
 * after the player has been far away, keeping phone GPU memory bounded.
 */
export class BiomeGroundLoader {
  private readonly entries: BiomeEntry[];
  private destroyed = false;

  constructor(
    private readonly enabled: boolean,
    private readonly mipmaps: boolean,
    private readonly onReady: (id: BiomeGroundId, textures: BiomeGroundTextures) => void,
    private readonly onRelease: (id: BiomeGroundId) => void,
  ) {
    this.entries = BIOME_GROUNDS.map((spec) => ({
      spec,
      textures: null,
      loading: false,
      idle: 0,
      retryIn: 0,
    }));
  }

  /** Re-apply any already-loaded textures (e.g. after Scenery is rebuilt on preset change). */
  syncLoaded(): void {
    for (const e of this.entries) {
      if (e.textures) this.onReady(e.spec.id, e.textures);
    }
  }

  update(viewX0: number, viewX1: number, dt: number): void {
    if (!this.enabled || this.destroyed) return;
    for (const e of this.entries) {
      const { spec } = e;
      const near = viewX1 > spec.fillX0 - LOAD_MARGIN && viewX0 < spec.fillX1 + LOAD_MARGIN;
      const far = viewX1 < spec.fillX0 - RELEASE_MARGIN || viewX0 > spec.fillX1 + RELEASE_MARGIN;

      if (e.retryIn > 0) e.retryIn = Math.max(0, e.retryIn - dt);

      if (near) {
        e.idle = 0;
        if (!e.textures && !e.loading && e.retryIn <= 0) {
          this.startLoad(e);
        }
      } else if (far && e.textures && !e.loading) {
        e.idle += dt;
        if (e.idle >= KEEP_SECONDS) {
          this.releaseEntry(e);
        }
      }
    }
  }

  private startLoad(e: BiomeEntry): void {
    const { spec } = e;
    const stripInfo = mobileProfile ? spec.stripMobile : spec.stripDesktop;
    const fillInfo = mobileProfile ? spec.fillMobile : spec.fillDesktop;
    const stripUrl = files[stripInfo.file];
    const fillUrl = files[fillInfo.file];
    if (!stripUrl || !fillUrl) {
      e.retryIn = RETRY_SECONDS;
      return;
    }

    e.loading = true;
    const useMips = !mobileProfile && this.mipmaps;
    Promise.all([
      fetchTexture(stripUrl, stripInfo.width, stripInfo.height, { repeatU: true, repeatV: false, mipmaps: useMips }),
      fetchTexture(fillUrl, fillInfo.size, fillInfo.size, { repeatU: true, repeatV: true, mipmaps: useMips }),
    ])
      .then(([strip, fill]) => {
        e.loading = false;
        if (this.destroyed) {
          strip.destroy(true);
          fill.destroy(true);
          return;
        }
        e.textures = { strip, fill };
        e.idle = 0;
        this.onReady(spec.id, e.textures);
      })
      .catch((error) => {
        e.loading = false;
        e.retryIn = RETRY_SECONDS;
        console.warn(`Biome ground artwork (${spec.id}) could not be loaded. Using procedural terrain.`, error);
      });
  }

  private releaseEntry(e: BiomeEntry): void {
    if (!e.textures) return;
    this.onRelease(e.spec.id);
    e.textures.strip.destroy(true);
    e.textures.fill.destroy(true);
    e.textures = null;
    e.idle = 0;
  }

  destroy(): void {
    this.destroyed = true;
    for (const e of this.entries) this.releaseEntry(e);
  }
}
