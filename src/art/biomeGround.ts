import { Geometry, ImageSource, Mesh, Shader, Texture } from 'pixi.js';
import { mobileProfile } from '../presets';
import { CAVE, caveSpan, groundY, LEDGE, smooth, WORLD_H, WORLD_W, WORLD_X0 } from '../world/terrain';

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

export type BiomeGroundId = 'basin' | 'grotto' | 'meadow' | 'cliff' | 'forest' | 'reeftop' | 'shelf' | 'trench';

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
  /** Optional multiplicative RGB tint for the fill or strip mesh (defaults to 0xffffff). */
  fillTint?: number;
  /** Optional brightness multiplier for the fill mesh (defaults to 1). */
  fillGain?: number;
  stripTint?: number;
  /** Optional depth-based per-vertex darkening curve for tall vertical zones (e.g. trench ledges to abyssal floor). */
  depthShade?: {
    yTop: number;
    yBot: number;
    fillTop: number;
    fillBot: number;
    stripTop: number;
    stripBot: number;
    subsurfaceFloor: number;
  };
  stripDesktop: { file: string; width: number; height: number };
  stripMobile: { file: string; width: number; height: number };
  fillDesktop: { file: string; size: number };
  fillMobile: { file: string; size: number };
  /** Optional extra lazy-loaded textures sharing this biome's load/release lifecycle (e.g. P12w Sanctum exterior). */
  extras?: {
    approachStripDesktop: { file: string; width: number; height: number };
    approachStripMobile: { file: string; width: number; height: number };
    overgrowthDesktop: { file: string; width: number; height: number };
    overgrowthMobile: { file: string; width: number; height: number };
  };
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
    // West gaps are tightened to the steep mid-riser faces so adjacent tread strips extend
    // all the way to each rounded lip and inner corner with no bare slab notch.
    stripGaps: [
      { x0: -3130, x1: -3098, fade: 10 }, // west wall drop down to WALL_NOOK ledge
      { x0: -2792, x1: -2764, fade: 10 }, // nook east riser (W1)
      { x0: -2678, x1: -2654, fade: 10 }, // west step W2
      { x0: -2566, x1: -2542, fade: 10 }, // west step W3
      { x0: -2454, x1: -2430, fade: 10 }, // west step W4
      { x0: -2342, x1: -2318, fade: 10 }, // west step W5
      { x0: -2232, x1: -2204, fade: 10 }, // west step W6 down to main basin floor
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
    id: 'grotto',
    fillX0: 4920,
    fillX1: 6960,
    fillFadeWest: 140,
    fillFadeEast: 140,
    // Run the weathered limestone crust along the drop-off slope and grotto floor, fading out cleanly
    // before the steep 69-degree east grotto wall (6550..6850) so the vertical wall shows unsheared fill.
    stripX0: 4960,
    stripX1: 6620,
    stripFadeWest: 110,
    stripFadeEast: 75,
    stripAbove: 18,
    stripDepth: 102,
    stripTileWidth: 1024,
    fillTileSize: 512,
    fillBottom: WORLD_H + 300,
    fillTopInset: 8,
    stripStep: 8,
    fillStep: 8,
    fillTint: 0xe6f0ef,
    stripDesktop: { file: './ground/limestone-strip.webp', width: 1024, height: 128 },
    stripMobile: { file: './ground/limestone-strip-mobile.webp', width: 512, height: 64 },
    fillDesktop: { file: './ground/limestone-fill.webp', size: 512 },
    fillMobile: { file: './ground/limestone-fill-mobile.webp', size: 256 },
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
    id: 'cliff',
    fillX0: 8280,
    fillX1: 10060,
    fillFadeWest: 110,
    fillFadeEast: 150,
    // Walkable weathered limestone cliff top only (8600..9650); both the steep west cliff face
    // (8380..8610) and the 15 m east cliff drop (9600..10050) show unsheared layered limestone fill.
    stripX0: 8600,
    stripX1: 9650,
    stripFadeWest: 55,
    stripFadeEast: 65,
    stripAbove: 18,
    stripDepth: 96,
    stripTileWidth: 1024,
    fillTileSize: 512,
    fillBottom: WORLD_H + 300,
    fillTopInset: 8,
    stripStep: 8,
    fillStep: 8,
    fillTint: 0xffe4c4,
    fillGain: 1.38,
    stripDesktop: { file: './ground/limestone-strip.webp', width: 1024, height: 128 },
    stripMobile: { file: './ground/limestone-strip-mobile.webp', width: 512, height: 64 },
    fillDesktop: { file: './ground/limestone-fill.webp', size: 512 },
    fillMobile: { file: './ground/limestone-fill-mobile.webp', size: 256 },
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
    fillX1: 26960,
    fillFadeWest: 180,
    fillFadeEast: 140,
    stripX0: 19740,
    stripX1: 26920,
    stripFadeWest: 150,
    stripFadeEast: 110,
    // Gap the background seabed strip across the Corvina hull footprint (25550..26750) so it does
    // not cut behind/through the wreck; a foreground sediment bank & soft contact shadow sit in front.
    stripGaps: [{ x0: 25645, x1: 26635, fade: 45 }],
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
  {
    id: 'trench',
    fillX0: 26640,
    fillX1: WORLD_W + 60,
    fillFadeWest: 180,
    fillFadeEast: 1,
    stripX0: 26740,
    stripX1: 32555,
    stripFadeWest: 110,
    stripFadeEast: 40,
    // Fade the fractured basalt top strip off every sheer cliff wall, the Cleft mouth/plug,
    // and the Sanctum floor door so vertical faces show unsheared basalt fill.
    stripGaps: [
      { x0: 27285, x1: 27440, fade: 26 }, // rim -> ledge A sheer cliff (incl. SEAM face)
      { x0: 28285, x1: 28430, fade: 26 }, // ledge A -> ledge B sheer cliff
      { x0: 29285, x1: 29460, fade: 26 }, // ledge B -> ledge C sheer cliff + CLEFT plug mouth
      { x0: 30455, x1: 30625, fade: 28 }, // deep drop to trench floor
      { x0: 32280, x1: 32440, fade: 28 }, // Sanctum floor door & shaft mouth
    ],
    stripAbove: 20,
    stripDepth: 108,
    stripTileWidth: 1024,
    fillTileSize: 512,
    fillBottom: WORLD_H + 300,
    fillTopInset: 8,
    stripStep: 8,
    fillStep: 8,
    depthShade: {
      yTop: 1650,
      yBot: 7380,
      fillTop: 1.0,
      fillBot: 0.24,
      stripTop: 0.96,
      stripBot: 0.34,
      subsurfaceFloor: 0.55,
    },
    stripDesktop: { file: './ground/trench-strip.webp', width: 1024, height: 128 },
    stripMobile: { file: './ground/trench-strip-mobile.webp', width: 512, height: 64 },
    fillDesktop: { file: './ground/trench-fill.webp', size: 512 },
    fillMobile: { file: './ground/trench-fill-mobile.webp', size: 256 },
    extras: {
      approachStripDesktop: { file: './ground/sanctum-approach-strip.webp', width: 1024, height: 128 },
      approachStripMobile: { file: './ground/sanctum-approach-strip-mobile.webp', width: 512, height: 64 },
      overgrowthDesktop: { file: './ground/sanctum-overgrowth.webp', width: 1024, height: 1024 },
      overgrowthMobile: { file: './ground/sanctum-overgrowth-mobile.webp', width: 512, height: 512 },
    },
  },
];

export interface BiomeGroundTextures {
  strip: Texture;
  fill: Texture;
  approachStrip?: Texture;
  overgrowthAtlas?: Texture;
}

const VERTEX = /* glsl */ `#version 300 es
precision highp float;

in vec2 aPosition;
in vec2 aUV;
in float aAlpha;
in float aShade;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

out vec2 vUV;
out float vWorldX;
out float vAlpha;
out float vShade;

void main() {
  vUV = aUV;
  vWorldX = aPosition.x;
  vAlpha = aAlpha;
  vShade = aShade;
  vec3 pos = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0);
  gl_Position = vec4(pos.xy, 0.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUV;
in float vWorldX;
in float vAlpha;
in float vShade;

uniform sampler2D uTexture;
uniform vec4 uColor;
uniform vec4 uEdge; // x0, fadeWest, x1, fadeEast

out vec4 finalColor;

void main() {
  float w = smoothstep(uEdge.x, uEdge.x + max(1.0, uEdge.y), vWorldX);
  float e = 1.0 - smoothstep(uEdge.z - max(1.0, uEdge.w), uEdge.z, vWorldX);
  float edge = w * e * vAlpha;
  vec4 tex = texture(uTexture, vUV);
  finalColor = vec4(tex.rgb * uColor.rgb * vShade, tex.a * uColor.a) * edge;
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
  const shades = new Float32Array((spans + 1) * 2);
  shades.fill(spec.fillGain ?? 1);
  const indices = new Uint32Array(spans * 6);

  const ds = spec.depthShade;
  for (let i = 0; i <= spans; i++) {
    const x = Math.min(spec.stripX1, spec.stripX0 + i * step);
    const y = gy(x);
    const u = (x - spec.stripX0) / spec.stripTileWidth;
    const a = gapMask(spec, x);
    positions.set([x, y - spec.stripAbove, x, y + spec.stripDepth], i * 4);
    uvs.set([u, 0, u, 1], i * 4);
    alphas.set([a, a], i * 2);
    if (ds) {
      const t = smooth((y - ds.yTop) / Math.max(1, ds.yBot - ds.yTop));
      const s = ds.stripTop + (ds.stripBot - ds.stripTop) * t;
      shades.set([s, s * 0.78], i * 2);
    }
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
      aShade: shades,
    },
    indexBuffer: indices,
  });
  const shader = createEdgeFadeShader(texture, spec.stripX0, spec.stripFadeWest, spec.stripX1, spec.stripFadeEast);
  const mesh = new Mesh({ geometry, shader, label: `biomeGroundStrip:${spec.id}` });
  if (spec.stripTint !== undefined) mesh.tint = spec.stripTint;
  mesh.once('destroyed', () => geometry.destroy(true));
  return mesh;
}

/** Build the tiled rock-fill Mesh below the biome contour (1 draw call). */
export function createBiomeGroundFill(spec: BiomeGroundSpec, texture: Texture): Mesh<Geometry, Shader> {
  const step = spec.fillStep ?? 16;
  const spanW = spec.fillX1 - spec.fillX0;
  const spans = Math.ceil(spanW / step);
  const tile = spec.fillTileSize;
  const ds = spec.depthShade;

  if (ds) {
    // Multi-row vertical grid (1 draw call) so per-vertex depth shading tracks true world y
    // cleanly down sheer walls, under ledges, across the abyssal floor and up the east wall.
    const yStops = [2500, 3400, 4400, 6200, 7450];
    const rows = yStops.length + 3; // topY, shallow subsurface, 5 depth milestones, botY
    const positions = new Float32Array((spans + 1) * rows * 2);
    const uvs = new Float32Array((spans + 1) * rows * 2);
    const alphas = new Float32Array((spans + 1) * rows);
    const shades = new Float32Array((spans + 1) * rows);
    const indices = new Uint32Array(spans * (rows - 1) * 6);
    const depthSpan = Math.max(1, ds.yBot - ds.yTop);
    const ys = new Float32Array(rows);

    for (let i = 0; i <= spans; i++) {
      const x = Math.min(spec.fillX1, spec.fillX0 + i * step);
      const stripCov =
        smooth((x - spec.stripX0) / Math.max(1, spec.stripFadeWest)) *
        (1 - smooth((x - (spec.stripX1 - spec.stripFadeEast)) / Math.max(1, spec.stripFadeEast))) *
        gapMask(spec, x);
      const topY = gy(x) + spec.fillTopInset * smooth((stripCov - 0.55) / 0.45);
      const botY = spec.fillBottom;
      ys[0] = topY;
      ys[1] = Math.min(botY, topY + 180);
      for (let k = 0; k < yStops.length; k++) {
        ys[2 + k] = Math.min(botY, Math.max(ys[1 + k], yStops[k]));
      }
      ys[rows - 1] = botY;
      const u = x / tile;
      for (let r = 0; r < rows; r++) {
        const y = ys[r];
        const t = smooth((y - ds.yTop) / depthSpan);
        const depthMul = ds.fillTop + (ds.fillBot - ds.fillTop) * t;
        const subMul = 1 - (1 - ds.subsurfaceFloor) * smooth((y - topY - 40) / 520);
        const vi = i * rows + r;
        positions[vi * 2] = x;
        positions[vi * 2 + 1] = y;
        uvs[vi * 2] = u;
        uvs[vi * 2 + 1] = y / tile;
        alphas[vi] = 1;
        shades[vi] = depthMul * subMul;
      }
      if (i < spans) {
        let ptr = i * (rows - 1) * 6;
        for (let r = 0; r < rows - 1; r++) {
          const a = i * rows + r;
          const b = (i + 1) * rows + r;
          indices[ptr++] = a;
          indices[ptr++] = b;
          indices[ptr++] = a + 1;
          indices[ptr++] = b;
          indices[ptr++] = b + 1;
          indices[ptr++] = a + 1;
        }
      }
    }

    const geometry = new Geometry({
      attributes: {
        aPosition: positions,
        aUV: uvs,
        aAlpha: alphas,
        aShade: shades,
      },
      indexBuffer: indices,
    });
    const shader = createEdgeFadeShader(texture, spec.fillX0, spec.fillFadeWest, spec.fillX1, spec.fillFadeEast);
    const mesh = new Mesh({ geometry, shader, label: `biomeGroundFill:${spec.id}` });
    if (spec.fillTint !== undefined) mesh.tint = spec.fillTint;
    mesh.once('destroyed', () => geometry.destroy(true));
    return mesh;
  }

  const positions = new Float32Array((spans + 1) * 4);
  const uvs = new Float32Array((spans + 1) * 4);
  const alphas = new Float32Array((spans + 1) * 2);
  const shades = new Float32Array((spans + 1) * 2);
  shades.fill(spec.fillGain ?? 1);
  const indices = new Uint32Array(spans * 6);

  for (let i = 0; i <= spans; i++) {
    const x = Math.min(spec.fillX1, spec.fillX0 + i * step);
    // Inset the top edge slightly under the opaque painted strip across the plateau so
    // the organic crust/grass contour stands clean, returning to groundY(x) on bare cliffs and crevices.
    const stripCov =
      smooth((x - spec.stripX0) / Math.max(1, spec.stripFadeWest)) *
      (1 - smooth((x - (spec.stripX1 - spec.stripFadeEast)) / Math.max(1, spec.stripFadeEast))) *
      gapMask(spec, x);
    const topY = gy(x) + spec.fillTopInset * smooth((stripCov - 0.55) / 0.45);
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
      aShade: shades,
    },
    indexBuffer: indices,
  });
  const shader = createEdgeFadeShader(texture, spec.fillX0, spec.fillFadeWest, spec.fillX1, spec.fillFadeEast);
  const mesh = new Mesh({ geometry, shader, label: `biomeGroundFill:${spec.id}` });
  if (spec.fillTint !== undefined) mesh.tint = spec.fillTint;
  mesh.once('destroyed', () => geometry.destroy(true));
  return mesh;
}

/**
 * Build the painted limestone body Mesh for the Grotto LEDGE overhang (1 draw call),
 * matching the exact collision polygon in `LEDGE` with a naturally darkened underside
 * and smooth feather into the east grotto wall.
 */
export function createLedgeFillMesh(texture: Texture): Mesh<Geometry, Shader> {
  // LEDGE stores top points left->right (X0..X1, step 40), then bottom points right->left, then 3 west nose points.
  const topPts: [number, number][] = [];
  let idx = 0;
  for (; idx < LEDGE.length; idx++) {
    if (idx > 0 && LEDGE[idx][0] < LEDGE[idx - 1][0]) break;
    topPts.push(LEDGE[idx]);
  }
  const botPts: [number, number][] = [];
  for (; idx < LEDGE.length - 3; idx++) botPts.push(LEDGE[idx]);
  botPts.reverse();
  const nosePts = LEDGE.slice(-3); // [X0-25, 668], [X0-38, 642], [X0-28, 616]
  const cols = Math.min(topPts.length, botPts.length);
  const tile = 512;

  const pos: number[] = [];
  const uv: number[] = [];
  const alpha: number[] = [];
  const shade: number[] = [];
  const indices: number[] = [];
  const pushV = (x: number, y: number, a: number, s: number): number => {
    const id = pos.length / 2;
    pos.push(x, y);
    uv.push(x / tile, y / tile);
    alpha.push(a);
    shade.push(s);
    return id;
  };

  // Main ribbon: 3 rows per column (top, mid, underside) so the overhang darkens smoothly underneath.
  const baseIdx: number[] = [];
  for (let i = 0; i < cols; i++) {
    const [tx, ty] = topPts[i];
    const [bx, by] = botPts[i];
    const mx = (tx + bx) * 0.5;
    const my = (ty + by) * 0.5;
    const v0 = pushV(tx, ty + 4, 1, 0.98);
    pushV(mx, my, 1, 0.86);
    pushV(bx, by, 1, 0.56);
    baseIdx.push(v0);
  }
  for (let i = 0; i < cols - 1; i++) {
    const a = baseIdx[i];
    const b = baseIdx[i + 1];
    indices.push(a, b, a + 1, b, b + 1, a + 1);
    indices.push(a + 1, b + 1, a + 2, b + 1, b + 2, a + 2);
  }
  // Rounded west nose fan connected to the first column.
  const cTop = baseIdx[0];
  const cMid = baseIdx[0] + 1;
  const cBot = baseIdx[0] + 2;
  const nBot = pushV(nosePts[0][0], nosePts[0][1], 1, 0.62);
  const nTip = pushV(nosePts[1][0], nosePts[1][1], 1, 0.78);
  const nTop = pushV(nosePts[2][0], nosePts[2][1], 1, 0.94);
  indices.push(cMid, cBot, nBot, cMid, nBot, nTip, cMid, nTip, nTop, cMid, nTop, cTop);

  const x0 = nosePts[1][0] - 4;
  const x1 = topPts[cols - 1][0];
  const geometry = new Geometry({
    attributes: {
      aPosition: new Float32Array(pos),
      aUV: new Float32Array(uv),
      aAlpha: new Float32Array(alpha),
      aShade: new Float32Array(shade),
    },
    indexBuffer: new Uint32Array(indices),
  });
  const shader = createEdgeFadeShader(texture, x0, 1, x1, 55);
  const mesh = new Mesh({ geometry, shader, label: 'biomeGroundFill:ledge' });
  mesh.tint = 0xe6f0ef;
  mesh.once('destroyed', () => geometry.destroy(true));
  return mesh;
}

/**
 * Build a weathered limestone top strip along the upper edge of the Grotto LEDGE overhang (1 draw call).
 */
export function createLedgeStripMesh(texture: Texture): Mesh<Geometry, Shader> {
  const topPts: [number, number][] = [];
  for (let i = 0; i < LEDGE.length; i++) {
    if (i > 0 && LEDGE[i][0] < LEDGE[i - 1][0]) break;
    topPts.push(LEDGE[i]);
  }
  const x0 = topPts[0][0];
  const x1 = topPts[topPts.length - 1][0] - 16;
  const step = 10;
  const spans = Math.ceil((x1 - x0) / step);
  const sampleTop = (x: number): number => {
    for (let i = 0; i < topPts.length - 1; i++) {
      const [ax, ay] = topPts[i];
      const [bx, by] = topPts[i + 1];
      if (x <= bx || i === topPts.length - 2) {
        return ay + ((by - ay) * (x - ax)) / Math.max(1, bx - ax);
      }
    }
    return topPts[0][1];
  };
  const positions = new Float32Array((spans + 1) * 4);
  const uvs = new Float32Array((spans + 1) * 4);
  const alphas = new Float32Array((spans + 1) * 2);
  const shades = new Float32Array((spans + 1) * 2);
  shades.fill(0.95);
  const indices = new Uint32Array(spans * 6);
  for (let i = 0; i <= spans; i++) {
    const x = Math.min(x1, x0 + i * step);
    const y = sampleTop(x);
    const u = (x - x0 + 340) / 1024;
    positions.set([x, y - 14, x, y + 54], i * 4);
    uvs.set([u, 0, u, 1], i * 4);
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
      aShade: shades,
    },
    indexBuffer: indices,
  });
  const shader = createEdgeFadeShader(texture, x0, 48, x1, 65);
  const mesh = new Mesh({ geometry, shader, label: 'biomeGroundStrip:ledge' });
  mesh.once('destroyed', () => geometry.destroy(true));
  return mesh;
}

const CAVE_BACK_VERTEX = /* glsl */ `#version 300 es
precision highp float;

in vec2 aPosition;
in vec2 aUV;
in float aAcross;
in vec2 aInfo; // x = passage height (wu), y = ceiling-overhang mask (0..1)

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

out vec2 vUV;
out float vWorldX;
out float vAcross;
out vec2 vInfo;

void main() {
  vUV = aUV;
  vWorldX = aPosition.x;
  vAcross = aAcross;
  vInfo = aInfo;
  vec3 pos = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0);
  gl_Position = vec4(pos.xy, 0.0, 1.0);
}
`;

const CAVE_BACK_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUV;
in float vWorldX;
in float vAcross;
in vec2 vInfo;

uniform sampler2D uTexture;
uniform vec4 uColor;
uniform vec4 uEdge; // x0, fadeWest, x1, fadeEast

out vec4 finalColor;

void main() {
  float w = smoothstep(uEdge.x, uEdge.x + max(1.0, uEdge.y), vWorldX);
  float e = 1.0 - smoothstep(uEdge.z - max(1.0, uEdge.w), uEdge.z, vWorldX);
  float edge = w * e;

  // Soft 5-tap blur so the distant passage back wall sits softly behind the water column.
  vec2 bo = vec2(0.0045, 0.0055);
  vec3 tex = texture(uTexture, vUV).rgb * 0.40
    + (texture(uTexture, vUV + vec2( bo.x,  bo.y)).rgb
    +  texture(uTexture, vUV + vec2(-bo.x,  bo.y)).rgb
    +  texture(uTexture, vUV + vec2( bo.x, -bo.y)).rgb
    +  texture(uTexture, vUV + vec2(-bo.x, -bo.y)).rgb) * 0.15;

  // Desaturate and cool to deep slate-blue so it reads clearly behind the warmer solid rock.
  float luma = dot(tex, vec3(0.299, 0.587, 0.114));
  vec3 col = mix(tex, vec3(luma), 0.62) * vec3(0.48, 0.60, 0.76);

  // Soft vignette darkening toward the passage centre.
  float fromCenter = abs(vAcross - 0.5) * 2.0;
  float vignette = mix(0.36, 1.0, smoothstep(0.0, 0.94, fromCenter * fromCenter));

  // Thin soft dark contact shadows tucked just inside the ceiling overhang and floor ledge.
  float dTop = vAcross * vInfo.x;
  float dBot = (1.0 - vAcross) * vInfo.x;
  float ceilAO = mix(1.0, mix(0.14, 1.0, smoothstep(0.0, 28.0, dTop)), vInfo.y);
  float floorAO = mix(0.16, 1.0, smoothstep(0.0, 26.0, dBot));

  float shade = vignette * ceilAO * floorAO;
  finalColor = vec4(col * uColor.rgb * shade, uColor.a) * edge;
}
`;

const CAVE_EDGES_VERTEX = /* glsl */ `#version 300 es
precision highp float;

in vec2 aPosition;
in vec2 aUV;
in float aAlpha;
in vec3 aTint;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

out vec2 vUV;
out float vAlpha;
out vec3 vTint;

void main() {
  vUV = aUV;
  vAlpha = aAlpha;
  vTint = aTint;
  vec3 pos = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0);
  gl_Position = vec4(pos.xy, 0.0, 1.0);
}
`;

const CAVE_EDGES_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUV;
in float vAlpha;
in vec3 vTint;

uniform sampler2D uTexture;
uniform vec4 uColor;

out vec4 finalColor;

void main() {
  vec4 tex = texture(uTexture, vUV);
  finalColor = vec4(tex.rgb * uColor.rgb * vTint, tex.a * uColor.a) * vAlpha;
}
`;

/**
 * Build the recessed, cooler, desaturated limestone back-wall Mesh for the East Cliff tunnel (1 draw call),
 * using the limestone fill at ~2x scale with a soft blur, centre vignette, and dark contact shadows
 * tucked just inside the ceiling and floor edges so the carved passage reads clearly under the dive light.
 */
export function createCaveTunnelMesh(texture: Texture): Mesh<Geometry, Shader> {
  const x0 = CAVE.x0 - 40;
  const x1 = 9880; // East cliff face crosses caveBottom around x ≈ 9868
  const step = 8;
  const spans = Math.ceil((x1 - x0) / step);
  const tile = 960;
  const positions = new Float32Array((spans + 1) * 4);
  const uvs = new Float32Array((spans + 1) * 4);
  const across = new Float32Array((spans + 1) * 2);
  const info = new Float32Array((spans + 1) * 4);
  const indices = new Uint32Array(spans * 6);

  for (let i = 0; i <= spans; i++) {
    const x = Math.min(x1, x0 + i * step);
    const [ct, cb] = caveSpan(x);
    const ground = gy(x);
    const topY = Math.max(ct, ground);
    const botY = Math.max(topY, cb);
    const openH = Math.max(1, botY - topY);
    const hasCeil = smooth((ct - ground) / 18);
    // Tuck slightly under the solid ceiling/floor edges inside the rock, never poking above groundY at mouths.
    const y0 = topY - (ct > ground + 2 ? 2 : 0);
    const y1 = botY + (botY > topY + 1 ? 2 : 0);
    const u = (x + 290) / tile;

    positions.set([x, y0, x, y1], i * 4);
    uvs.set([u, (y0 + 190) / tile, u, (y1 + 190) / tile], i * 4);
    across.set([0, 1], i * 2);
    info.set([openH, hasCeil, openH, hasCeil], i * 4);

    if (i < spans) {
      const top = i * 2;
      indices.set([top, top + 2, top + 1, top + 2, top + 3, top + 1], i * 6);
    }
  }

  const geometry = new Geometry({
    attributes: {
      aPosition: positions,
      aUV: uvs,
      aAcross: across,
      aInfo: info,
    },
    indexBuffer: indices,
  });
  const shader = Shader.from({
    gl: { vertex: CAVE_BACK_VERTEX, fragment: CAVE_BACK_FRAGMENT, name: 'fathomlight-cave-backwall' },
    resources: {
      uTexture: texture.source,
      edgeUniforms: {
        uEdge: { value: new Float32Array([x0, 95, x1, 85]), type: 'vec4<f32>' },
      },
    },
  });
  const mesh = new Mesh({ geometry, shader, label: 'biomeGroundCave:cliff' });
  mesh.once('destroyed', () => geometry.destroy(true));
  return mesh;
}

/**
 * Build both the walkable tunnel floor crust and the vertically flipped, darker crusted ceiling overhang
 * along the East Cliff tunnel in a single Mesh (1 draw call) reusing the shared limestone top strip.
 */
export function createCaveEdgesMesh(texture: Texture): Mesh<Geometry, Shader> {
  const step = 8;
  const fX0 = 8435;
  const fX1 = 9855;
  const fSpans = Math.ceil((fX1 - fX0) / step);
  const cX0 = 8485;
  const cX1 = 9800;
  const cSpans = Math.ceil((cX1 - cX0) / step);

  const fVerts = (fSpans + 1) * 2;
  const cVerts = (cSpans + 1) * 2;
  const totalVerts = fVerts + cVerts;

  const positions = new Float32Array(totalVerts * 2);
  const uvs = new Float32Array(totalVerts * 2);
  const alphas = new Float32Array(totalVerts);
  const tints = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array((fSpans + cSpans) * 6);

  // 1. Tunnel floor strip: walkable weathered limestone top facing up into the passage.
  for (let i = 0; i <= fSpans; i++) {
    const x = Math.min(fX1, fX0 + i * step);
    const cb = caveSpan(x)[1];
    const ground = gy(x);
    const a = smooth((x - fX0) / 85) * (1 - smooth((x - (fX1 - 90)) / 90));
    const yTop = Math.max(ground + 1, cb - 13);
    const yBot = cb + 65;
    const u = (x - fX0 + 160) / 820;
    const vi = i * 2;

    positions.set([x, yTop, x, yBot], vi * 2);
    uvs.set([u, 0, u, 1], vi * 2);
    alphas.set([a, a], vi);
    tints.set([1.06, 1.0, 0.88, 0.92, 0.88, 0.8], vi * 3);

    if (i < fSpans) {
      indices.set([vi, vi + 2, vi + 1, vi + 2, vi + 3, vi + 1], i * 6);
    }
  }

  // 2. Tunnel ceiling strip: vertically flipped, horizontally mirrored, darker crusted overhang.
  const cIdxOffset = fSpans * 6;
  for (let i = 0; i <= cSpans; i++) {
    const x = Math.min(cX1, cX0 + i * step);
    const ct = caveSpan(x)[0];
    const ground = gy(x);
    const rockThick = Math.max(0, ct - ground);
    const a =
      smooth((x - cX0) / 85) *
      (1 - smooth((x - (cX1 - 85)) / 85)) *
      smooth((rockThick - 10) / 42);
    const yUpper = Math.max(ground + 3, ct - 60);
    const yHang = ct + 11;
    const u = -(x - cX0) / 760 + 0.43;
    const vi = fVerts + i * 2;

    positions.set([x, yUpper, x, yHang], vi * 2);
    // Flip V: v=1 blends upward into the solid ceiling rock, v=0 hangs downward as crusted overhang.
    uvs.set([u, 1, u, 0], vi * 2);
    alphas.set([a, a], vi);
    tints.set([0.42, 0.48, 0.49, 0.48, 0.54, 0.54], vi * 3);

    if (i < cSpans) {
      indices.set([vi, vi + 2, vi + 1, vi + 2, vi + 3, vi + 1], cIdxOffset + i * 6);
    }
  }

  const geometry = new Geometry({
    attributes: {
      aPosition: positions,
      aUV: uvs,
      aAlpha: alphas,
      aTint: tints,
    },
    indexBuffer: indices,
  });
  const shader = Shader.from({
    gl: { vertex: CAVE_EDGES_VERTEX, fragment: CAVE_EDGES_FRAGMENT, name: 'fathomlight-cave-edges' },
    resources: {
      uTexture: texture.source,
    },
  });
  const mesh = new Mesh({ geometry, shader, label: 'biomeGroundCaveEdges:cliff' });
  mesh.once('destroyed', () => geometry.destroy(true));
  return mesh;
}

const CONTACT_SHADOW_VERTEX = /* glsl */ `#version 300 es
precision highp float;

in vec2 aPosition;
in float aAlpha;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

out float vAlpha;

void main() {
  vAlpha = aAlpha;
  vec3 pos = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0);
  gl_Position = vec4(pos.xy, 0.0, 1.0);
}
`;

const CONTACT_SHADOW_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;

in float vAlpha;

uniform vec4 uColor;

out vec4 finalColor;

void main() {
  float a = clamp(vAlpha, 0.0, 1.0) * uColor.a;
  finalColor = vec4(vec3(0.032, 0.056, 0.066) * uColor.rgb * a, a);
}
`;

/**
 * Visual sediment crest banked gently against the Corvina's lower hull (x ≈ 25575..26695).
 * Purely visual (groundY is unchanged); returns smoothly to groundY(x) at both hull ends
 * so the foreground silt bank joins the main shelf strip seamlessly with no step.
 */
function corvinaBankY(x: number): number {
  const env = smooth((x - 25615) / 80) * (1 - smooth((x - 26595) / 75));
  if (env <= 0) return gy(x);
  const drift =
    3.5 +
    Math.exp(-(((x - 26140) / 210) ** 2)) * 10 +
    Math.exp(-(((x - 26480) / 145) ** 2)) * 8.5 +
    Math.sin(x * 0.017) * 3.0 +
    Math.sin(x * 0.039 + 1.2) * 1.6;
  return gy(x) - drift * env;
}

/** Soft dark contact shadow tucked along the Corvina's hull-to-sediment crease (1 draw call). */
export function createCorvinaContactShadow(): Mesh<Geometry, Shader> {
  const x0 = 25600;
  const x1 = 26670;
  const step = 10;
  const spans = Math.ceil((x1 - x0) / step);
  const rows = 3;
  const positions = new Float32Array((spans + 1) * rows * 2);
  const alphas = new Float32Array((spans + 1) * rows);
  const indices = new Uint32Array(spans * (rows - 1) * 6);

  for (let i = 0; i <= spans; i++) {
    const x = Math.min(x1, x0 + i * step);
    const by = corvinaBankY(x);
    const hMask = smooth((x - x0) / 55) * (1 - smooth((x - (x1 - 50)) / 50));
    const vi = i * rows;
    positions.set([x, by - 36, x, by - 2, x, by + 18], vi * 2);
    alphas.set([0, 0.72 * hMask, 0], vi);
    if (i < spans) {
      let ptr = i * (rows - 1) * 6;
      for (let r = 0; r < rows - 1; r++) {
        const a = vi + r;
        const b = vi + rows + r;
        indices[ptr++] = a;
        indices[ptr++] = b;
        indices[ptr++] = a + 1;
        indices[ptr++] = b;
        indices[ptr++] = b + 1;
        indices[ptr++] = a + 1;
      }
    }
  }

  const geometry = new Geometry({
    attributes: {
      aPosition: positions,
      aAlpha: alphas,
    },
    indexBuffer: indices,
  });
  const shader = Shader.from({
    gl: { vertex: CONTACT_SHADOW_VERTEX, fragment: CONTACT_SHADOW_FRAGMENT, name: 'fathomlight-corvina-shadow' },
    resources: {},
  });
  const mesh = new Mesh({ geometry, shader, label: 'corvinaContactShadow' });
  mesh.once('destroyed', () => geometry.destroy(true));
  return mesh;
}

/**
 * Foreground tiled shelf-fill skirt in front of the Corvina's buried keel (1 draw call).
 * Uses identical world-space UVs to `biomeGroundFill:shelf` and feathers softly below the
 * hull's bottom edge so the wreck reads as half-buried in sediment with zero seam.
 */
export function createCorvinaSedimentFill(spec: BiomeGroundSpec, texture: Texture): Mesh<Geometry, Shader> {
  const x0 = 25585;
  const x1 = 26685;
  const step = 10;
  const spans = Math.ceil((x1 - x0) / step);
  const rows = 3;
  const tile = spec.fillTileSize;
  const positions = new Float32Array((spans + 1) * rows * 2);
  const uvs = new Float32Array((spans + 1) * rows * 2);
  const alphas = new Float32Array((spans + 1) * rows);
  const shades = new Float32Array((spans + 1) * rows);
  const indices = new Uint32Array(spans * (rows - 1) * 6);

  for (let i = 0; i <= spans; i++) {
    const x = Math.min(x1, x0 + i * step);
    const topY = corvinaBankY(x) + 8;
    const midY = Math.max(topY + 34, 1676);
    const botY = midY + 28;
    const u = x / tile;
    const hullMask = smooth((x - 25635) / 60) * (1 - smooth((x - 26595) / 60));
    const vi = i * rows;
    positions.set([x, topY, x, midY, x, botY], vi * 2);
    uvs.set([u, topY / tile, u, midY / tile, u, botY / tile], vi * 2);
    alphas.set([1, 1, 0], vi);
    shades.set([1 - 0.14 * hullMask, 1, 1], vi);
    if (i < spans) {
      let ptr = i * (rows - 1) * 6;
      for (let r = 0; r < rows - 1; r++) {
        const a = vi + r;
        const b = vi + rows + r;
        indices[ptr++] = a;
        indices[ptr++] = b;
        indices[ptr++] = a + 1;
        indices[ptr++] = b;
        indices[ptr++] = b + 1;
        indices[ptr++] = a + 1;
      }
    }
  }

  const geometry = new Geometry({
    attributes: {
      aPosition: positions,
      aUV: uvs,
      aAlpha: alphas,
      aShade: shades,
    },
    indexBuffer: indices,
  });
  const shader = createEdgeFadeShader(texture, x0, 42, x1, 42);
  const mesh = new Mesh({ geometry, shader, label: 'corvinaSedimentFill' });
  mesh.once('destroyed', () => geometry.destroy(true));
  return mesh;
}

/**
 * Foreground shelf-strip silt crest banked gently against the Corvina's hull (1 draw call).
 * Shares `shelf`'s exact horizontal UV phase so it bridges the background `stripGap` seamlessly.
 */
export function createCorvinaSedimentStrip(spec: BiomeGroundSpec, texture: Texture): Mesh<Geometry, Shader> {
  const x0 = 25575;
  const x1 = 26695;
  const step = 8;
  const spans = Math.ceil((x1 - x0) / step);
  const positions = new Float32Array((spans + 1) * 4);
  const uvs = new Float32Array((spans + 1) * 4);
  const alphas = new Float32Array((spans + 1) * 2);
  const shades = new Float32Array((spans + 1) * 2);
  const indices = new Uint32Array(spans * 6);

  for (let i = 0; i <= spans; i++) {
    const x = Math.min(x1, x0 + i * step);
    const by = corvinaBankY(x);
    const u = (x - spec.stripX0) / spec.stripTileWidth;
    const hullMask = smooth((x - 25635) / 65) * (1 - smooth((x - 26595) / 65));
    positions.set([x, by - spec.stripAbove, x, by + spec.stripDepth], i * 4);
    uvs.set([u, 0, u, 1], i * 4);
    alphas.set([1, 1], i * 2);
    shades.set([1 - 0.12 * hullMask, 1 - 0.05 * hullMask], i * 2);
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
      aShade: shades,
    },
    indexBuffer: indices,
  });
  const shader = createEdgeFadeShader(texture, x0, 48, x1, 48);
  const mesh = new Mesh({ geometry, shader, label: 'corvinaSedimentStrip' });
  mesh.once('destroyed', () => geometry.destroy(true));
  return mesh;
}

/**
 * Pale sandy-bone sediment approach strip framing the Sanctum floor entrance (P12w, 1 draw call).
 * Drapes along groundY(x) across x = 31720..32575 over the trench basalt fill/strip, fading softly
 * from dark basalt beneath Fulmar's east side into pale sand around SANCTUM.door (32360), gapping
 * cleanly across the open shaft mouth (32294..32426), and fading out at the steep east wall foot.
 */
export function createSanctumApproachStrip(texture: Texture): Mesh<Geometry, Shader> {
  const x0 = 31720;
  const x1 = 32575;
  const step = 8;
  const spans = Math.ceil((x1 - x0) / step);
  const tileWidth = 920;
  const stripAbove = 14;
  const stripDepth = 104;
  const gapX0 = 32294;
  const gapX1 = 32426;
  const gapFade = 18;

  const positions = new Float32Array((spans + 1) * 4);
  const uvs = new Float32Array((spans + 1) * 4);
  const alphas = new Float32Array((spans + 1) * 2);
  const shades = new Float32Array((spans + 1) * 2);
  const indices = new Uint32Array(spans * 6);

  for (let i = 0; i <= spans; i++) {
    const x = Math.min(x1, x0 + i * step);
    const y = gy(x);
    const u = (x - x0) / tileWidth;
    const inGap = smooth((x - (gapX0 - gapFade)) / gapFade) * (1 - smooth((x - gapX1) / gapFade));
    const a = 1 - inGap;
    // Slightly brighten nearer the door so warm headlamp light picks up the pale sandy approach cleanly.
    const doorNear = Math.exp(-(((x - 32360) / 340) ** 2));
    const sTop = 0.72 + 0.22 * doorNear;
    const sBot = 0.50 + 0.16 * doorNear;
    positions.set([x, y - stripAbove, x, y + stripDepth], i * 4);
    uvs.set([u, 0, u, 1], i * 4);
    alphas.set([a, a], i * 2);
    shades.set([sTop, sBot], i * 2);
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
      aShade: shades,
    },
    indexBuffer: indices,
  });
  const shader = createEdgeFadeShader(texture, x0, 290, x1, 36);
  const mesh = new Mesh({ geometry, shader, label: 'sanctumApproachStrip' });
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
  cacheKey: string | null;
  textures: BiomeGroundTextures | null;
  loading: boolean;
  idle: number;
  retryIn: number;
}

interface SharedTextureSlot {
  textures: BiomeGroundTextures | null;
  promise: Promise<BiomeGroundTextures> | null;
  refs: number;
}

const LOAD_MARGIN = 2600;
const RELEASE_MARGIN = 4800;
const KEEP_SECONDS = 20;
const RETRY_SECONDS = 30;

/**
 * Loads per-biome ground textures on demand when the camera approaches and releases them
 * after the player has been far away, keeping phone GPU memory bounded. Adjacent biomes
 * that share an art set (e.g. Grotto & East Cliff limestone) reuse one ref-counted GPU pair.
 */
export class BiomeGroundLoader {
  private readonly entries: BiomeEntry[];
  private readonly shared = new Map<string, SharedTextureSlot>();
  private destroyed = false;

  constructor(
    private readonly enabled: boolean,
    private readonly mipmaps: boolean,
    private readonly onReady: (id: BiomeGroundId, textures: BiomeGroundTextures) => void,
    private readonly onRelease: (id: BiomeGroundId) => void,
  ) {
    this.entries = BIOME_GROUNDS.map((spec) => ({
      spec,
      cacheKey: null,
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
    const ex = spec.extras;
    const approachInfo = ex ? (mobileProfile ? ex.approachStripMobile : ex.approachStripDesktop) : null;
    const overgrowthInfo = ex ? (mobileProfile ? ex.overgrowthMobile : ex.overgrowthDesktop) : null;
    const approachUrl = approachInfo ? files[approachInfo.file] : undefined;
    const overgrowthUrl = overgrowthInfo ? files[overgrowthInfo.file] : undefined;

    const key = `${stripInfo.file}|${fillInfo.file}|${approachInfo?.file ?? ''}|${overgrowthInfo?.file ?? ''}`;
    let slot = this.shared.get(key);
    if (!slot) {
      slot = { textures: null, promise: null, refs: 0 };
      this.shared.set(key, slot);
    }

    if (slot.textures) {
      slot.refs++;
      e.cacheKey = key;
      e.textures = slot.textures;
      e.idle = 0;
      this.onReady(spec.id, e.textures);
      return;
    }

    e.loading = true;
    const s = slot;
    let promise = s.promise;
    if (!promise) {
      const useMips = !mobileProfile && this.mipmaps;
      const loads: Promise<Texture | undefined>[] = [
        fetchTexture(stripUrl, stripInfo.width, stripInfo.height, { repeatU: true, repeatV: false, mipmaps: useMips }),
        fetchTexture(fillUrl, fillInfo.size, fillInfo.size, { repeatU: true, repeatV: true, mipmaps: useMips }),
        approachInfo && approachUrl
          ? fetchTexture(approachUrl, approachInfo.width, approachInfo.height, { repeatU: true, repeatV: false, mipmaps: useMips })
          : Promise.resolve(undefined),
        overgrowthInfo && overgrowthUrl
          ? fetchTexture(overgrowthUrl, overgrowthInfo.width, overgrowthInfo.height, { repeatU: false, repeatV: false, mipmaps: useMips })
          : Promise.resolve(undefined),
      ];
      promise = Promise.all(loads)
        .then(([strip, fill, approachStrip, overgrowthAtlas]) => {
          s.promise = null;
          if (this.destroyed || !strip || !fill) {
            strip?.destroy(true);
            fill?.destroy(true);
            approachStrip?.destroy(true);
            overgrowthAtlas?.destroy(true);
            throw new Error('loader destroyed');
          }
          s.textures = { strip, fill, approachStrip, overgrowthAtlas };
          return s.textures;
        })
        .catch((err) => {
          s.promise = null;
          throw err;
        });
      s.promise = promise;
    }

    promise
      .then((textures) => {
        e.loading = false;
        if (this.destroyed || !s.textures) return;
        s.refs++;
        e.cacheKey = key;
        e.textures = textures;
        e.idle = 0;
        this.onReady(spec.id, textures);
      })
      .catch((error) => {
        e.loading = false;
        if (this.destroyed) return;
        e.retryIn = RETRY_SECONDS;
        console.warn(`Biome ground artwork (${spec.id}) could not be loaded. Using procedural terrain.`, error);
      });
  }

  private releaseEntry(e: BiomeEntry): void {
    if (!e.textures) return;
    this.onRelease(e.spec.id);
    const key = e.cacheKey;
    e.textures = null;
    e.cacheKey = null;
    e.idle = 0;
    if (key) {
      const slot = this.shared.get(key);
      if (slot) {
        slot.refs = Math.max(0, slot.refs - 1);
        if (slot.refs === 0 && slot.textures) {
          slot.textures.strip.destroy(true);
          slot.textures.fill.destroy(true);
          slot.textures.approachStrip?.destroy(true);
          slot.textures.overgrowthAtlas?.destroy(true);
          slot.textures = null;
          this.shared.delete(key);
        }
      }
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const e of this.entries) this.releaseEntry(e);
    for (const slot of this.shared.values()) {
      if (slot.textures) {
        slot.textures.strip.destroy(true);
        slot.textures.fill.destroy(true);
        slot.textures.approachStrip?.destroy(true);
        slot.textures.overgrowthAtlas?.destroy(true);
        slot.textures = null;
      }
    }
    this.shared.clear();
  }
}
