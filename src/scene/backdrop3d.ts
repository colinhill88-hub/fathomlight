import { Container, Sprite, Texture } from 'pixi.js';
import { GLSL_COMMON } from '../fx/shared';
import { GLSL_SURFACE_MOTION, type SurfaceMotion } from '../fx/surfaceMotion';
import { mulberry32 } from '../rng';
import { EYE_D, FAR, NEAR, tiltFor, view3d } from './view3d';
import { ceilY as europaCeilY, EUROPA_W, floorY as europaFloorY, OPEN as EUROPA_OPEN } from '../world/europaTerrain';
import { FOREST, groundY, KC_BOUNDS, WORLD_W, WORLD_X0 } from '../world/terrain';

/**
 * The live 3D backdrop (Colin, Dec 4, 2026: "let's do the first 2 biomes of the game in real 3d to
 * see how it looks"). Behind the playfield of the Sunlit shallows and the Kelp forest and caves,
 * a real 3D seabed runs back into the distance under a perspective camera that follows the game's
 * own camera, so parallax, depth and the way things overlap all come from the geometry. It replaces
 * the code-drawn ridges, silhouettes and fish there, and the painted plates.
 *
 *  - The seabed is built here from the game's own ground line (`groundY`): right behind the
 *    playfield it runs on from the ground you swim over, and further back it rolls away into the
 *    deep. It never rises above the land in front, so it is never seen from below (see seabedY).
 *  - Rocks, arches, coral, fans, sponges, seagrass, kelp and fish come from a Blender kit
 *    (`scripts/build_scenery3d.py` → `src/art/scenery3d/shallows_kit.glb`), scattered by region.
 *    Kelp, seagrass and fans sway by height in the shader; the fish swim in schools.
 *  - Sunlight fades with depth like the water's (`absorb`), caustics ripple over what faces up,
 *    and distance fogs everything toward the water colour behind it, then dissolves it into the
 *    water layer itself.
 *
 * It draws into its own WebGL2 canvas (like the 3D creatures), shown as one screen-sized sprite in
 * the world layers. Off with `?scenery3d=off`, without WebGL2, or until the kit has loaded: then
 * the old 2D layers stay.
 *
 * Axes: X is the world's x; Y is up (minus the world's y, so the surface is Y = 0); Z comes out of
 * the screen. The playfield is the plane Z = 0, and everything here is behind it (Z < 0).
 */

const kitFiles = import.meta.glob<string>('../art/scenery3d/*_kit.glb', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

/** The URL of a scenery kit (e.g. 'shallows_kit'), if it was built. */
export function kitUrl(name: string): string | undefined {
  return kitFiles[`../art/scenery3d/${name}.glb`];
}

const query = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('scenery3d') : null;
export const SCENERY3D_ENABLED = query !== 'off' && query !== '0';

/**
 * Where the 3D backdrop covers. Dec 4, 2026: the first two biomes, then (Colin: "do this
 * everywhere") all of Earth, so the east edge is past the world's end and nothing fades.
 */
export const BACKDROP3D_X1 = WORLD_W + 2000;
const FADE_X = 900;
/** Props smaller than this on screen (CSS px across their biggest half-size) aren't drawn. */
const MIN_PX = 7;
/** The seabed's extent: wider than the biomes, because the far rows are seen across a wide view. */
const TX0 = -12000;
const TX1 = 38000;
const TZ_NEAR = -4;
const TZ_FAR = -9400;
const TSTEP = 50;
const TROWS = 64;
const CHUNK_COLS = 120;

// ---------------------------------------------------------------------------
// GLB (static meshes: position, normal, colour, indices)
// ---------------------------------------------------------------------------

interface GltfJson {
  nodes?: { name?: string; mesh?: number }[];
  meshes?: { name?: string; primitives: { attributes: Record<string, number>; indices?: number }[] }[];
  accessors?: { bufferView?: number; byteOffset?: number; componentType: number; normalized?: boolean; count: number; type: string }[];
  bufferViews?: { byteOffset?: number; byteLength: number; byteStride?: number }[];
}
const COMPS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function readAccessor(J: GltfJson, B: Uint8Array, idx: number): Float32Array {
  const acc = J.accessors![idx];
  const n = COMPS[acc.type] ?? 1;
  const out = new Float32Array(acc.count * n);
  if (acc.bufferView === undefined) return out;
  const bv = J.bufferViews![acc.bufferView];
  const dv = new DataView(B.buffer, B.byteOffset, B.byteLength);
  const size = ({ 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 } as Record<number, number>)[acc.componentType] ?? 4;
  const stride = bv.byteStride ?? size * n;
  const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  for (let i = 0; i < acc.count; i++) {
    for (let c = 0; c < n; c++) {
      const o = start + i * stride + c * size;
      let v: number;
      switch (acc.componentType) {
        case 5126: v = dv.getFloat32(o, true); break;
        case 5120: v = dv.getInt8(o); if (acc.normalized) v = Math.max(v / 127, -1); break;
        case 5121: v = dv.getUint8(o); if (acc.normalized) v /= 255; break;
        case 5122: v = dv.getInt16(o, true); if (acc.normalized) v = Math.max(v / 32767, -1); break;
        case 5123: v = dv.getUint16(o, true); if (acc.normalized) v /= 65535; break;
        default: v = dv.getUint32(o, true);
      }
      out[i * n + c] = v;
    }
  }
  return out;
}

export interface MeshData {
  pos: Float32Array;
  norm: Float32Array;
  col: Float32Array;
  index: Uint32Array;
  height: number;
}

export async function loadKit(url: string): Promise<Map<string, MeshData>> {
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  const dv = new DataView(buf.buffer);
  let off = 12;
  let J: GltfJson | null = null;
  let B: Uint8Array | null = null;
  while (off < buf.length) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    off += 8;
    if (type === 0x4e4f534a) J = JSON.parse(new TextDecoder().decode(buf.subarray(off, off + len)));
    else if (type === 0x004e4942) B = buf.subarray(off, off + len);
    off += len;
  }
  if (!J || !B) throw new Error('scenery kit: not a GLB');
  const out = new Map<string, MeshData>();
  for (const node of J.nodes ?? []) {
    if (node.mesh === undefined || !node.name) continue;
    const prims = J.meshes![node.mesh].primitives;
    const parts = prims.map((p) => {
      const pos = readAccessor(J!, B!, p.attributes.POSITION);
      const n = pos.length / 3;
      const norm = p.attributes.NORMAL !== undefined ? readAccessor(J!, B!, p.attributes.NORMAL) : new Float32Array(n * 3);
      const colRaw = p.attributes.COLOR_0 !== undefined ? readAccessor(J!, B!, p.attributes.COLOR_0) : null;
      const col = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const k = colRaw ? colRaw.length / n : 0;
        col[i * 4] = colRaw ? colRaw[i * k] : 0.7;
        col[i * 4 + 1] = colRaw ? colRaw[i * k + 1] : 0.7;
        col[i * 4 + 2] = colRaw ? colRaw[i * k + 2] : 0.7;
        col[i * 4 + 3] = 1;
      }
      const index = p.indices !== undefined ? Uint32Array.from(readAccessor(J!, B!, p.indices)) : Uint32Array.from({ length: n }, (_, i) => i);
      return { pos, norm, col, index };
    });
    // One mesh per prop (the kit has one primitive each, but merge any extra).
    const nv = parts.reduce((s, p) => s + p.pos.length / 3, 0);
    const ni = parts.reduce((s, p) => s + p.index.length, 0);
    const m: MeshData = { pos: new Float32Array(nv * 3), norm: new Float32Array(nv * 3), col: new Float32Array(nv * 4), index: new Uint32Array(ni), height: 1 };
    let vo = 0;
    let io = 0;
    for (const p of parts) {
      m.pos.set(p.pos, vo * 3);
      m.norm.set(p.norm, vo * 3);
      m.col.set(p.col, vo * 4);
      for (let i = 0; i < p.index.length; i++) m.index[io + i] = p.index[i] + vo;
      vo += p.pos.length / 3;
      io += p.index.length;
    }
    // Its height up from its origin, or down for the props that hang from the ice.
    let top = 0;
    let bottom = 0;
    for (let i = 1; i < m.pos.length; i += 3) {
      top = Math.max(top, m.pos[i]);
      bottom = Math.min(bottom, m.pos[i]);
    }
    m.height = Math.max(top, -bottom) || 1;
    out.set(node.name, m);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------

export const PROP_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec4 aCol;
layout(location = 3) in vec4 iPos;   // x, y, z, yaw
layout(location = 4) in vec4 iScale; // sx, sy, sz, phase 0..1
layout(location = 5) in vec4 iTint;  // r, g, b, sunlight (1 open water, less under rock)
uniform mat4 uProj;
uniform vec3 uEye;
uniform float uTime;
uniform float uKind;   // 0 still, 1 sways with height, 2 a swimming fish
uniform float uSway;   // how far it sways (model units at the top)
uniform float uHeight; // the model's height, for the sway
uniform float uShear;  // the 3D terrain's oblique view (terrain3d.ts VERT); 0 here in the backdrop
out vec3 vWorld;
out vec3 vN;
out vec4 vCol;
out vec3 vTint;
out vec3 vLocal; // the model's own position (the terrain's sea fans cut their lattice in it)
void main() {
  vec3 p = aPos;
  vec3 n = aNorm;
  vLocal = aPos;
  float ph = iScale.w * 6.2832;
  if (uKind > 1.5) {
    // Tail beat: the back half swings across (glTF +Z faces the camera; the tail is at -X).
    float w = clamp(0.25 - p.x * 1.6, 0.0, 1.0);
    p.z += sin(uTime * 10.0 + ph - p.x * 6.0) * 0.11 * w;
  }
  if (uKind > 0.5 && uKind < 1.5) {
    float h = clamp(abs(p.y) / uHeight, 0.0, 1.0); // (brinicles hang down, and sway at the tip)
    float t = uTime * 0.85 + ph + iPos.x * 0.0011;
    float s = (sin(t) + 0.4 * sin(t * 2.3 + 1.3)) * uSway * h * h;
    p.x += s;
    p.z += 0.5 * uSway * h * h * cos(t * 0.7 + 0.4);
  }
  p *= iScale.xyz;
  n = normalize(n / max(iScale.xyz, vec3(1e-4)));
  float c = cos(iPos.w), sn = sin(iPos.w);
  p = vec3(c * p.x + sn * p.z, p.y, -sn * p.x + c * p.z);
  n = vec3(c * n.x + sn * n.z, n.y, -sn * n.x + c * n.z);
  vec3 w = iPos.xyz + p;
  vWorld = w;
  vN = n;
  vCol = aCol;
  vTint = iTint.rgb;
  vCol.a *= iTint.a;
  float d = -w.z;
  if (uShear > 0.0 && d > 0.0) {
    // Shown where the terrain under it is shown.
    float k = uEye.z / (uEye.z + d);
    w.xy = uEye.xy + (vec2(w.x, w.y + uShear * d) - uEye.xy) / k;
  }
  gl_Position = uProj * vec4(w - uEye, 1.0);
}
`;

const FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vN;
in vec4 vCol;
in vec3 vTint;
uniform float uTime;
uniform vec4 uCam;   // camera centre x, y (world), zoom (css px per unit), css height
uniform vec2 uRes;   // canvas height in pixels, css px per canvas px
uniform vec2 uFog;   // fog length, where the far end starts to dissolve
uniform float uEuropa; // 1 on Europa: no sun, light glowing down through the ice
out vec4 fragColor;
${GLSL_COMMON}

float caustic(vec2 p, float t) {
  vec2 q = p;
  float c = 0.0;
  for (int i = 0; i < 3; i++) {
    q = vec2(q.x + 0.55 * sin(q.y * 1.7 + t * 0.7), q.y + 0.55 * cos(q.x * 1.4 - t * 0.6));
    c += abs(sin(q.x * 2.6) * sin(q.y * 2.6));
  }
  c /= 3.0;
  return pow(1.0 - c, 6.0) * 2.2;
}

void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  float depth = max(0.0, -vWorld.y);
  float sky = clamp(vCol.a, 0.0, 1.0);
  // Vertex colours are linear; the water and the other backdrop layers work in display values.
  vec3 alb = pow(max(vCol.rgb, 0.0), vec3(1.0 / 2.2)) * vTint;
  // A little grain over big surfaces, so rock and sand don't read as flat colour.
  float grain = noise(vWorld.xz * 0.035 + vWorld.y * 0.02) * 0.6 + noise(vWorld.xz * 0.11) * 0.4;
  alb *= 0.86 + 0.28 * grain;

  vec3 L = normalize(vec3(0.32, 1.0, 0.28));
  float wrap = clamp((dot(N, L) + 0.35) / 1.35, 0.0, 1.0);
  vec3 sun = vec3(1.0, 0.95, 0.84) * absorb(depth) * sky;
  float caus = caustic(vWorld.xz * 0.0065 + vec2(vWorld.y * 0.003, 0.0), uTime) * smoothstep(0.15, 0.85, N.y)
             * (1.0 - smoothstep(150.0, 1300.0, depth)) * sky;
  // Ambient light is the water's own light at this depth (dim from below, brighter from above), so
  // deep down rock stays darker than the water around it and reads as a silhouette, as in the paintings.
  vec3 amb = waterColor(depth) * mix(0.3, 1.1, N.y * 0.5 + 0.5);
  amb *= mix(0.35, 1.0, sky);
  vec3 col = alb * (sun * (wrap * 0.95 + caus) + amb);
  // In the shallows the reef keeps some of its own colour (coral, sponges, fans), as in the
  // painted foreground, instead of all going to the water's teal.
  col = mix(col, alb * (0.5 + 0.5 * wrap) * sky, 0.4 * (1.0 - smoothstep(150.0, 1400.0, depth)));
  // Nothing above the water: the 3D sea's surface (WATER_FRAG) takes over there, and on Europa
  // the world's own sky. (A floe's top pokes out a little.)
  if (vWorld.y > (uEuropa > 0.5 ? 20.0 : 1.0)) discard;
  if (uEuropa > 0.5) {
    // Europa: no sun. Cold light seeps down through the ice, so whatever faces up (or is ice,
    // seen from below) is a little lit, and it dims with depth into the black.
    vec3 cold = mix(vec3(0.22, 0.36, 0.44), vec3(0.04, 0.07, 0.10), smoothstep(300.0, 3800.0, depth));
    col = alb * cold * (0.6 + 0.8 * abs(N.y));
  }

  // Fog (Dec 4, 2026): fade into the game's own water layer drawn behind this one, rather than
  // toward a colour, so the haze matches it exactly: its depth, the shade under rock, the shafts
  // and the weather. Some haze even right behind the playfield, so nothing here reads as rock you
  // could swim on; far away it dissolves completely.
  float dist = max(0.0, -vWorld.z);
  float f = 1.0 - exp(-(dist + 500.0) / uFog.x);
  // A little of the water's tint on the rock too, the light scattered in between.
  float cssY = (uRes.x - gl_FragCoord.y) * uRes.y;
  float wy = uCam.y + (cssY - uCam.w * 0.5) / uCam.z;
  col = mix(col, waterColor(max(wy + 80.0, 0.0)) * 0.8, f * 0.35);
  float a = (1.0 - f * 0.9) * (1.0 - smoothstep(uFog.y, uFog.y + 3200.0, dist));
  fragColor = vec4(col * a, a);
}
`;

/**
 * The sea's surface in 3D (Colin, Dec 4, 2026: "let's do full 3d water next"). One screen-sized
 * triangle; every pixel casts a ray from the same eye as the seabed and finds where it meets the
 * surface behind the playfield, so the sea runs back to a real horizon at eye level and everything
 * in the 3D scene sits in it correctly (it writes its depth).
 *  - From above (the eye over the water): the sea from the waterline to the horizon, the sky in it
 *    by Fresnel, the sun's or moon's glitter path, light through the crests, foam in wind, haze.
 *  - From below: the underside, a mirror of the water (total internal reflection) opening into
 *    windows of sky where the waves tilt toward you, fading into the water with distance.
 * Right behind the playfield its height is the game's own waterline (with the splashes), so the
 * edge of the 3D sea is exactly the 2D surface; further back, crossing waves. It replaces the
 * flat-shader sea (sea3d.ts), which stays when the 3D is off.
 */
const WATER_VERT = /* glsl */ `#version 300 es
out vec2 vNdc;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vNdc = p;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const WATER_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vNdc;
uniform vec3 uEye;
uniform vec3 uLens;     // focal length, aspect, canvas height in pixels
uniform float uShift;   // the lens shift (view3d.ts): NDC y of the line straight ahead
uniform vec2 uNearFar;
uniform float uTime;    // the sky's clock (water.ts's)
uniform float uEuropa;
out vec4 fragColor;
${GLSL_COMMON}
${GLSL_SURFACE_MOTION}

vec3 seaWave(vec2 p, float t, float fp, float ang, float len, float amp, float phase) {
  vec2 dir = vec2(sin(ang), cos(ang));
  float k = 6.2831853 / len;
  float omega = sqrt(380.0 * k);
  float a = amp * exp(-k * k * fp * fp * 0.9);
  float ph = dot(dir, p) * k - omega * t + phase;
  float c = cos(ph);
  return vec3(a * sin(ph), a * k * dir.x * c, a * k * dir.y * c);
}

// Height and slopes (across, away) of the open sea; p = (x, distance behind the playfield).
vec3 seaWaves(vec2 p, float t, float wind, float fp) {
  float big = 1.0 + wind * 1.8;
  float small = 1.0 + wind * 0.7;
  return seaWave(p, t, fp, 0.25, 96.0, 2.4 * big, 0.0)
    + seaWave(p, t, fp, -0.65, 58.0, 1.4 * big, 1.7)
    + seaWave(p, t, fp, 1.15, 35.0, 0.85 * small, 3.4)
    + seaWave(p, t, fp, -1.3, 22.0, 0.5 * small, 5.1)
    + seaWave(p, t, fp, 0.7, 13.0, 0.28 * small, 6.8)
    + seaWave(p, t, fp, -0.2, 8.0, 0.16 * small, 8.5)
    // The long swell, so the far sea isn't a flat sheen.
    + seaWave(p, t, fp, 0.45, 420.0, 3.0 * big, 2.2)
    + seaWave(p, t, fp, -0.55, 260.0, 2.0 * big, 4.4);
}

// The surface's height (3D y) right behind the playfield follows the 2D waterline.
float nearHeight(float x, float d) {
  if (uEuropa > 0.5) return 0.0;
  return -waterline(x, uTime) * exp(-d / 220.0);
}

void main() {
  vec3 dir = vec3(vNdc.x * uLens.y / uLens.x, (vNdc.y - uShift) / uLens.x, -1.0);
  vec3 eye = uEye;
  bool below = eye.y < 0.0;
  if (below ? dir.y <= 0.0 : dir.y >= 0.0) discard;
  // Where the ray meets the surface (twice more for the waves near the playfield).
  float t = -eye.y / dir.y;
  vec3 P = eye + dir * t;
  for (int i = 0; i < 2; i++) {
    float h = nearHeight(P.x, max(0.0, -P.z));
    t = (h - eye.y) / dir.y;
    P = eye + dir * t;
  }
  if (t <= 0.0 || P.z > 0.0) discard;
  float d = -P.z;
  // On Europa the world's own sky covers the water from above (europaSea3d draws that side).
  if (uEuropa > 0.5 && !below) discard;

  float windAmt = uEuropa > 0.5 ? 0.0 : weatherWind(uTime);
  vec3 V = normalize(dir);
  // How much sea one pixel covers there, so waves too fine to draw fade instead of shimmering.
  float fp = t * 2.0 / (uLens.x * uLens.z) / max(abs(V.y), 0.03);
  vec3 H = seaWaves(vec2(P.x, d), uTime, windAmt, fp);
  float near = exp(-d / 220.0);
  float wlx = uEuropa > 0.5 ? 0.0 : (waterline(P.x + 3.0, uTime) - waterline(P.x - 3.0, uTime)) / 6.0 * near;
  // Normal of y = h(x, away): (-dh/dx, 1, dh/daway), with the waterline's slope near the front.
  vec3 N = normalize(vec3(-H.y + wlx, 1.0, H.z));

  // The light of the day, on water.ts's clock (as sea3d.ts).
  float dayPhase = fract(uTime / 360.0 + 0.715);
  float sunAngle = (dayPhase - 0.25) * 6.2831853;
  float sunElev = sin(sunAngle);
  float dayAmt = smoothstep(-0.14, 0.28, sunElev);
  float du = (sunElev - 0.04) / 0.22;
  float duskAmt = exp(-(du * du));
  float sunsetSide = smoothstep(0.45, 0.55, dayPhase);
  float overcast = weatherOvercast(uTime);
  float dusk = duskAmt * (1.0 - overcast * 0.55);
  vec3 cHor = mix(mix(vec3(0.10, 0.16, 0.26), vec3(0.84, 0.92, 0.92), dayAmt), mix(vec3(1.00, 0.72, 0.42), vec3(0.98, 0.54, 0.36), sunsetSide), dusk);
  vec3 cMid = mix(mix(vec3(0.06, 0.10, 0.19), vec3(0.54, 0.77, 0.89), dayAmt), mix(vec3(0.84, 0.50, 0.52), vec3(0.68, 0.38, 0.54), sunsetSide), dusk);
  cHor = mix(cHor, mix(vec3(0.12, 0.17, 0.22), vec3(0.52, 0.60, 0.64), dayAmt), overcast * 0.78);
  cMid = mix(cMid, mix(vec3(0.08, 0.11, 0.16), vec3(0.34, 0.42, 0.48), dayAmt), overcast * 0.82);
  vec3 cloudCol = mix(mix(vec3(0.24, 0.32, 0.44), vec3(0.97, 0.97, 0.94), dayAmt), vec3(0.80, 0.56, 0.46), duskAmt * 0.9);
  cloudCol = mix(cloudCol, mix(vec3(0.14, 0.18, 0.24), vec3(0.36, 0.42, 0.48), dayAmt), overcast * 0.82);
  float sunX = -cos(sunAngle) * 0.56;
  float sunY = clamp(sunElev * 0.84 + 0.10, -0.25, 0.90);
  float sunVis = smoothstep(-0.18, 0.02, sunElev);
  float moonX = cos(sunAngle) * 0.48;
  float moonY = clamp(-sunElev * 0.80 + 0.12, -0.2, 0.88);
  float moonVis = smoothstep(-0.08, 0.14, -sunElev);
  vec3 reflCol = sunVis > 0.1 ? mix(vec3(1.0, 0.96, 0.86), vec3(1.0, 0.70, 0.38), duskAmt) : vec3(0.75, 0.86, 1.0);
  vec3 underGlow = mix(vec3(0.42, 0.58, 0.74), vec3(0.8, 0.95, 0.9), dayAmt);
  underGlow = mix(underGlow, vec3(0.98, 0.72, 0.52), duskAmt * 0.72);

  vec3 col;
  float a;
  if (!below) {
    vec3 R = reflect(V, N);
    R.y = abs(R.y);
    float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(-V, N), 0.0, 1.0), 5.0);
    float rH = clamp(R.y * 1.3, 0.0, 1.0);
    vec3 skyR = mix(cHor, mix(cHor, cMid, 0.45), smoothstep(0.0, 0.6, rH));
    float rc = noise(vec2(R.x * 2.2 + uTime * 0.007 + uEye.x * 0.00004, rH * 4.2));
    skyR = mix(skyR, cloudCol, smoothstep(mix(0.46, 0.24, overcast), mix(0.78, 0.66, overcast), rc) * smoothstep(0.04, 0.24, rH) * mix(0.5, 0.8, overcast));
    vec3 body = waterColor(14.0) * 1.05 + underGlow * 0.12;
    body += vec3(0.08, 0.24, 0.21) * smoothstep(0.0, 3.0 * (1.0 + windAmt), H.x);
    col = mix(body, skyR, F);
    // The glitter path: the sun's direction as the 2D sky places it (x across, up, away).
    vec3 sunD = normalize(vec3(sunX * 0.9, mix(0.04, 0.7, clamp(sunY, 0.0, 1.0)), -1.0));
    vec3 moonD = normalize(vec3(moonX * 0.9, mix(0.04, 0.7, clamp(moonY, 0.0, 1.0)), -1.0));
    float sd = max(dot(R, sunD), 0.0);
    float md = max(dot(R, moonD), 0.0);
    float sd8 = sd * sd; sd8 *= sd8; sd8 *= sd8;
    float md8 = md * md; md8 *= md8; md8 *= md8;
    float clearSky = 1.0 - overcast * 0.7;
    col += reflCol * (pow(sd8, 110.0) * 3.0 + pow(sd8, 7.5) * 0.3) * sunVis * clearSky;
    col += vec3(0.75, 0.86, 1.0) * (pow(md8, 110.0) * 1.6 + pow(md8, 7.5) * 0.16) * moonVis * clearSky;
    float foam = windAmt * smoothstep(1.5, 4.5, H.x) * smoothstep(0.35, 0.7, noise(vec2(P.x, d) * vec2(0.05, 0.08) + uTime * 0.3));
    col = mix(col, vec3(0.92, 0.97, 0.96), foam * 0.7);
    // Haze toward the horizon, into the sky's own horizon colour.
    col = mix(col, cHor, (1.0 - exp(-d / 7000.0)) * 0.8);
    a = 1.0;
  } else {
    float cosI = dot(V, N);
    // Softer than the real critical angle, so gentle waves still open windows.
    float win = smoothstep(0.44, 0.56, cosI);
    vec3 mirror;
    vec3 skyIn;
    if (uEuropa > 0.5) {
      mirror = vec3(0.05, 0.10, 0.13);
      skyIn = vec3(0.10, 0.09, 0.08);
    } else {
      mirror = mix(waterColor(60.0) * 1.15, underGlow, 0.22);
      skyIn = mix(underGlow * 1.5, mix(cHor, cMid, 0.3), 0.55) + reflCol * 0.12 * (sunVis + moonVis * 0.4);
    }
    col = mix(mirror, skyIn, win);
    col += vec3(0.30, 0.42, 0.42) * smoothstep(0.36, 0.44, cosI) * (1.0 - win) * 0.5 * (1.0 - uEuropa);
    // Seen from below it fades into the water with distance, as the seabed does.
    a = 0.7 * exp(-d / 2200.0);
  }
  // Its depth, so the seabed, the props and the sea overlap as they should.
  float nf = 1.0 / (uNearFar.x - uNearFar.y);
  float zc = (uNearFar.y + uNearFar.x) * nf * (-t) + 2.0 * uNearFar.y * uNearFar.x * nf;
  gl_FragDepth = clamp((zc / t) * 0.5 + 0.5, 0.0, 0.99999);
  fragColor = vec4(col * a, a);
}
`;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Backdrop3D shader: ${gl.getShaderInfoLog(s)}`);
  return s;
}

// ---------------------------------------------------------------------------
// Noise (2D value noise and fbm, for the seabed's shape)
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
function fbm(x: number, y: number, oct = 4): number {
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
const lin = (c: number) => Math.pow(c, 2.2);

// ---------------------------------------------------------------------------
// The seabed
// ---------------------------------------------------------------------------

/** A 2D line the 3D surfaces follow (world y, down is +); Europa's ceiling gives OPEN_UP where open to the sky. */
type LineFn = (x: number) => number;

/**
 * A floor or a ceiling behind the playfield, seamless with the 2D one in front (Colin, Dec 4, 2026).
 *
 * A point d behind the playfield shows on screen at a column up to about 0.45·d (more when zoomed
 * out) nearer the camera's centre than its own x. A floor there higher than the 2D ground in that
 * column would be seen from below, as a shelf floating in the water. So at each d a floor is never
 * higher than the deepest 2D ground within ±(0.8·d + 60): seen from above, it runs back from the
 * edge of the land in front, and whatever would be higher falls inside the 2D rock and is hidden.
 * A ceiling (Europa's ice) is the mirror image: never lower than the highest 2D ceiling nearby, so
 * it is only ever seen from below. Relief only ever goes away from the playfield's open water.
 */
const G_STEP = 25;
class Line {
  private readonly table: Float32Array[];
  private readonly sign: number;

  constructor(fn: LineFn, private readonly ceiling: boolean, private readonly x0: number, x1: number) {
    // Store the floor as is and the ceiling negated, so both take a maximum.
    this.sign = ceiling ? -1 : 1;
    const n = Math.ceil((x1 - x0) / G_STEP) + 1;
    const base = new Float32Array(n);
    for (let i = 0; i < n; i++) base[i] = fn(x0 + i * G_STEP) * this.sign;
    this.table = [base];
    for (let k = 1; 1 << k <= n; k++) {
      const prev = this.table[k - 1];
      const half = 1 << (k - 1);
      const cur = new Float32Array(n - (1 << k) + 1);
      for (let i = 0; i < cur.length; i++) cur[i] = Math.max(prev[i], prev[i + half]);
      this.table.push(cur);
    }
  }

  /** The most "away" value (deepest floor, highest ceiling, as stored) between two x. */
  private extreme(xa: number, xb: number): number {
    const n = this.table[0].length;
    const i0 = Math.max(0, Math.min(n - 1, Math.floor((xa - this.x0) / G_STEP)));
    const i1 = Math.max(i0, Math.min(n - 1, Math.ceil((xb - this.x0) / G_STEP)));
    const k = Math.floor(Math.log2(i1 - i0 + 1));
    const L = this.table[k];
    return Math.max(L[i0], L[i1 - (1 << k) + 1]);
  }

  /** The surface's world y at x, a distance d behind the playfield. */
  at(x: number, d: number): number {
    const r0 = 60 + d * 0.8;
    // A plain extreme steps from plateau to plateau (jagged edges along the land). Average the
    // extremes over windows shifted by up to ±s: each still covers ±r0 around x, so the result
    // never breaks the guarantee, but it slopes smoothly between plateaus.
    const s = 40 + r0 * 0.5;
    const r = r0 + s;
    let v = 0;
    let wsum = 0;
    for (let i = -4; i <= 4; i++) {
      const w = 5 - Math.abs(i);
      const o = (i / 4) * s;
      v += this.extreme(x + o - r, x + o + r) * w;
      wsum += w;
    }
    v /= wsum;
    const w = smooth(d / 2400);
    // Rolling relief, always away from the open water, and a gentle slope away with distance.
    v += (0.55 + 0.45 * fbm(x * 0.0011 + (this.ceiling ? 7.3 : 0), d * 0.0011)) * (12 + 170 * w);
    v += d * 0.035;
    return v * this.sign;
  }
}

interface Chunk {
  vao: WebGLVertexArrayObject;
  count: number;
  x0: number;
  x1: number;
}

/** Colour of a surface vertex: linear-ish display rgb (0..1) and its sunlight factor. */
type SurfaceColour = (x: number, d: number, y: number, slope: number) => [number, number, number, number];

function buildSurface(gl: WebGL2RenderingContext, line: Line, x0: number, x1: number, colour: SurfaceColour): Chunk[] {
  const cols = Math.ceil((x1 - x0) / TSTEP);
  const zs: number[] = [];
  for (let r = 0; r <= TROWS; r++) {
    const t = r / TROWS;
    zs.push(TZ_NEAR + (TZ_FAR - TZ_NEAR) * Math.pow(t, 1.7));
  }
  const chunks: Chunk[] = [];
  for (let c0 = 0; c0 < cols; c0 += CHUNK_COLS) {
    const c1 = Math.min(cols, c0 + CHUNK_COLS);
    const nx = c1 - c0 + 1;
    const nz = zs.length;
    const pos = new Float32Array(nx * nz * 3);
    const norm = new Float32Array(nx * nz * 3);
    const col = new Float32Array(nx * nz * 4);
    const H = (x: number, d: number) => -line.at(x, d);
    for (let j = 0; j < nz; j++) {
      const z = zs[j];
      const d = -z;
      for (let i = 0; i < nx; i++) {
        const x = x0 + (c0 + i) * TSTEP;
        const y = H(x, d);
        const k = (j * nx + i) * 3;
        pos[k] = x;
        pos[k + 1] = y;
        pos[k + 2] = z;
        const e = TSTEP;
        const dzs = Math.max(30, Math.abs(zs[Math.min(nz - 1, j + 1)] - z));
        const hx = H(x + e, d) - H(x - e, d);
        const hz = H(x, d + dzs) - H(x, Math.max(0, d - dzs));
        // Normal of the surface Y = H(x, z) (z = -d): (-dH/dx, 1, -dH/dz) with dH/dz = -dH/dd.
        // (A ceiling keeps it too: the shader turns every normal toward the camera.)
        let nx_ = -hx / (2 * e);
        let ny_ = 1;
        let nz_ = hz / (2 * dzs);
        const l = Math.hypot(nx_, ny_, nz_);
        nx_ /= l;
        ny_ /= l;
        nz_ /= l;
        norm[k] = nx_;
        norm[k + 1] = ny_;
        norm[k + 2] = nz_;
        const [r_, g_, b_, sky] = colour(x, d, -y, 1 - ny_);
        const kk = (j * nx + i) * 4;
        col[kk] = lin(r_);
        col[kk + 1] = lin(g_);
        col[kk + 2] = lin(b_);
        col[kk + 3] = sky;
      }
    }
    const index = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let o = 0;
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i;
        const b = a + 1;
        const c = a + nx;
        const d = c + 1;
        index.set([a, c, b, b, c, d], o);
        o += 6;
      }
    }
    const vao = meshVao(gl, pos, norm, col, index);
    chunks.push({ vao, count: index.length, x0: x0 + c0 * TSTEP, x1: x0 + c1 * TSTEP });
  }
  return chunks;
}

// ---- Earth ----

const ground = (x: number) => groundY(Math.max(WORLD_X0, Math.min(WORLD_W, x)));
/** Under rock (the kelp caves' roof): less sunlight on the back wall there. */
const roofed = (x: number) => smooth((x - KC_BOUNDS.x0) / 300) * smooth((KC_BOUNDS.x1 - x) / 300);

/** Earth's seabed: pale sand on the flats, stone on slopes, olive algae in patches, darker silt deep down. */
const earthFloorColour: SurfaceColour = (x, d, depth, slope) => {
  const patch = fbm(x * 0.004, d * 0.004, 3);
  const forest = smooth((x - FOREST.x0 + 400) / 600) * smooth((FOREST.x1 + 400 - x) / 600);
  let r_ = 0.85, g_ = 0.78, b_ = 0.6; // sand
  const silt = smooth((depth - 700) / 700);
  r_ += (0.55 - r_) * silt * 0.6; g_ += (0.55 - g_) * silt * 0.6; b_ += (0.48 - b_) * silt * 0.6;
  const rock = smooth((slope - 0.12) / 0.25);
  r_ += (0.5 - r_) * rock; g_ += (0.48 - g_) * rock; b_ += (0.43 - b_) * rock;
  const algae = smooth((patch + 0.05) / 0.4) * (0.35 + 0.5 * forest) * (1 - rock * 0.5);
  r_ += (0.42 - r_) * algae; g_ += (0.47 - g_) * algae; b_ += (0.24 - b_) * algae;
  return [r_, g_, b_, 1 - 0.75 * roofed(x) * smooth((depth - 900) / 200)];
};

// ---- Europa ----

/** Where Europa's ice is open to the sky, the ceiling line stands this far above the water (out of sight). */
const OPEN_UP = -400;

/** Europa's seabed: dark basalt and grey silt, white rime on the flats. */
const europaFloorColour: SurfaceColour = (x, d, _depth, slope) => {
  const patch = fbm(x * 0.003 + 4.1, d * 0.003, 3);
  let r_ = 0.36, g_ = 0.38, b_ = 0.4; // grey silt
  const rock = smooth((slope - 0.1) / 0.25);
  r_ += (0.2 - r_) * rock; g_ += (0.21 - g_) * rock; b_ += (0.23 - b_) * rock;
  const rime = smooth((patch + 0.1) / 0.5) * (1 - rock);
  r_ += (0.78 - r_) * rime * 0.6; g_ += (0.84 - g_) * rime * 0.6; b_ += (0.88 - b_) * rime * 0.6;
  return [r_, g_, b_, 1];
};

/** Europa's ice from below: pale blue-white, with darker blue where it's thick and cracked. */
const europaCeilColour: SurfaceColour = (x, d, _depth, slope) => {
  const crack = fbm(x * 0.006, d * 0.006 + 2.2, 3);
  const k = smooth((crack + 0.2) / 0.6);
  const r_ = 0.62 + (0.42 - 0.62) * k - slope * 0.1;
  const g_ = 0.76 + (0.58 - 0.76) * k - slope * 0.08;
  const b_ = 0.84 + (0.72 - 0.84) * k;
  return [r_, g_, b_, 1];
};

export function meshVao(gl: WebGL2RenderingContext, pos: Float32Array, norm: Float32Array, col: Float32Array, index: Uint32Array, inst?: WebGLBuffer): WebGLVertexArrayObject {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  const attr = (loc: number, data: Float32Array, size: number) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };
  attr(0, pos, 3);
  attr(1, norm, 3);
  attr(2, col, 4);
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  if (inst) {
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(3 + k);
      gl.vertexAttribPointer(3 + k, 4, gl.FLOAT, false, 48, k * 16);
      gl.vertexAttribDivisor(3 + k, 1);
    }
  }
  gl.bindVertexArray(null);
  return vao;
}

// ---------------------------------------------------------------------------
// Where things grow
// ---------------------------------------------------------------------------

export type PropName =
  | 'rock_round' | 'rock_slab' | 'rock_basalt' | 'rock_spire' | 'arch' | 'coral_branch' | 'coral_brain' | 'coral_table'
  | 'sea_fan' | 'sponge_tubes' | 'seagrass' | 'kelp_a' | 'kelp_b' | 'fish'
  // More detail (Dec 4, 2026): rock shapes and more coral.
  | 'arch_tall' | 'rock_window' | 'sea_stack' | 'coral_mound' | 'coral_pillar' | 'coral_plates' | 'anemone' | 'soft_coral' | 'urchins'
  // The deep kit: the wreck shelf, the trench and the abyss.
  | 'wreck_hull' | 'ship_ribs' | 'gantry' | 'anchor' | 'debris' | 'basalt_columns' | 'cliff_block' | 'vent_chimney'
  | 'tube_worms' | 'sea_whip'
  // The Europa kit: ice that hangs from the ceiling, floats at the surface or stands on the seabed.
  | 'ice_stalactite' | 'icicle_cluster' | 'brinicle' | 'ice_floe' | 'ice_boulder' | 'rime_rock' | 'ice_spike' | 'ice_crystals'
  | 'ice_curtain' | 'ice_ridge' | 'ice_arch' | 'ice_shards' | 'frost_flowers';

export interface PropSpec {
  /** Where it goes: on the floor (default), hanging from the ceiling, or floating at the surface (its model hangs down from its origin). */
  at?: 'ceil' | 'surface';
  kind: 0 | 1 | 2;
  sway: number;
  /** World units per model unit, [min, max]; tall props are sized by the water's depth instead. */
  size: [number, number];
  /** Height relative to width. */
  tall?: number;
  /** Turn to face the camera (a fan's broad side). */
  facing?: boolean;
  tint: [number, number, number];
  tintVar: number;
}
export const SPECS: Record<PropName, PropSpec> = {
  rock_round: { kind: 0, sway: 0, size: [45, 170], tint: [1, 1, 1], tintVar: 0.12 },
  rock_slab: { kind: 0, sway: 0, size: [45, 160], tint: [1, 1, 1], tintVar: 0.12 },
  rock_basalt: { kind: 0, sway: 0, size: [40, 140], tint: [1, 1, 1], tintVar: 0.1 },
  rock_spire: { kind: 0, sway: 0, size: [110, 230], tall: 1.7, tint: [1, 1, 1], tintVar: 0.1 },
  arch: { kind: 0, sway: 0, size: [90, 190], facing: true, tint: [1, 1, 1], tintVar: 0.1 },
  coral_branch: { kind: 0, sway: 0, size: [90, 200], tint: [1, 1, 1], tintVar: 0.18 },
  coral_brain: { kind: 0, sway: 0, size: [60, 140], tint: [1, 1, 1], tintVar: 0.15 },
  coral_table: { kind: 0, sway: 0, size: [70, 150], tint: [1, 1, 1], tintVar: 0.15 },
  sea_fan: { kind: 1, sway: 0.05, size: [70, 165], facing: true, tint: [1, 1, 1], tintVar: 0.15 },
  sponge_tubes: { kind: 0, sway: 0, size: [70, 150], tint: [1, 1, 1], tintVar: 0.18 },
  seagrass: { kind: 1, sway: 0.12, size: [40, 95], tint: [1, 1, 1], tintVar: 0.15 },
  kelp_a: { kind: 1, sway: 0.09, size: [170, 260], tint: [1, 1, 1], tintVar: 0.12 },
  kelp_b: { kind: 1, sway: 0.1, size: [160, 240], tint: [1, 1, 1], tintVar: 0.12 },
  fish: { kind: 2, sway: 0, size: [22, 38], tint: [1, 1, 1], tintVar: 0.1 },
  arch_tall: { kind: 0, sway: 0, size: [110, 210], facing: true, tint: [1, 1, 1], tintVar: 0.1 },
  rock_window: { kind: 0, sway: 0, size: [90, 180], facing: true, tint: [1, 1, 1], tintVar: 0.1 },
  sea_stack: { kind: 0, sway: 0, size: [110, 230], tall: 1.2, tint: [1, 1, 1], tintVar: 0.1 },
  coral_mound: { kind: 0, sway: 0, size: [140, 280], tint: [1, 1, 1], tintVar: 0.12 },
  coral_pillar: { kind: 0, sway: 0, size: [80, 170], tint: [1, 1, 1], tintVar: 0.12 },
  coral_plates: { kind: 0, sway: 0, size: [90, 180], tint: [1, 1, 1], tintVar: 0.15 },
  anemone: { kind: 1, sway: 0.07, size: [50, 100], tint: [1, 1, 1], tintVar: 0.15 },
  soft_coral: { kind: 1, sway: 0.04, size: [80, 160], tint: [1, 1, 1], tintVar: 0.15 },
  urchins: { kind: 0, sway: 0, size: [35, 70], tint: [1, 1, 1], tintVar: 0.1 },
  wreck_hull: { kind: 0, sway: 0, size: [240, 380], tint: [1, 1, 1], tintVar: 0.1 },
  ship_ribs: { kind: 0, sway: 0, size: [220, 340], tint: [1, 1, 1], tintVar: 0.1 },
  gantry: { kind: 0, sway: 0, size: [300, 420], facing: true, tint: [1, 1, 1], tintVar: 0.08 },
  anchor: { kind: 0, sway: 0, size: [80, 140], tint: [1, 1, 1], tintVar: 0.1 },
  debris: { kind: 0, sway: 0, size: [70, 130], tint: [1, 1, 1], tintVar: 0.15 },
  basalt_columns: { kind: 0, sway: 0, size: [160, 320], tint: [1, 1, 1], tintVar: 0.1 },
  cliff_block: { kind: 0, sway: 0, size: [260, 520], tint: [1, 1, 1], tintVar: 0.1 },
  vent_chimney: { kind: 0, sway: 0, size: [90, 180], tall: 1.6, tint: [1, 1, 1], tintVar: 0.1 },
  tube_worms: { kind: 1, sway: 0.03, size: [50, 90], tint: [1, 1, 1], tintVar: 0.1 },
  sea_whip: { kind: 1, sway: 0.06, size: [80, 160], tint: [1, 1, 1], tintVar: 0.15 },
  ice_stalactite: { at: 'ceil', kind: 0, sway: 0, size: [90, 260], tall: 1.3, tint: [1, 1, 1], tintVar: 0.08 },
  icicle_cluster: { at: 'ceil', kind: 0, sway: 0, size: [80, 200], tint: [1, 1, 1], tintVar: 0.08 },
  brinicle: { at: 'ceil', kind: 1, sway: 0.03, size: [160, 420], tint: [1, 1, 1], tintVar: 0.08 },
  ice_floe: { at: 'surface', kind: 0, sway: 0, size: [220, 520], tint: [1, 1, 1], tintVar: 0.06 },
  ice_boulder: { kind: 0, sway: 0, size: [60, 200], tint: [1, 1, 1], tintVar: 0.08 },
  rime_rock: { kind: 0, sway: 0, size: [50, 180], tint: [1, 1, 1], tintVar: 0.1 },
  ice_spike: { kind: 0, sway: 0, size: [60, 160], tall: 1.5, tint: [1, 1, 1], tintVar: 0.08 },
  ice_crystals: { kind: 0, sway: 0, size: [60, 170], tint: [1, 1, 1], tintVar: 0.08 },
  ice_curtain: { at: 'ceil', kind: 0, sway: 0, size: [120, 280], facing: true, tint: [1, 1, 1], tintVar: 0.08 },
  ice_ridge: { kind: 0, sway: 0, size: [120, 300], facing: true, tint: [1, 1, 1], tintVar: 0.08 },
  ice_arch: { kind: 0, sway: 0, size: [100, 220], facing: true, tint: [1, 1, 1], tintVar: 0.08 },
  ice_shards: { kind: 0, sway: 0, size: [60, 160], tint: [1, 1, 1], tintVar: 0.08 },
  frost_flowers: { kind: 0, sway: 0, size: [40, 90], tint: [1, 1, 1], tintVar: 0.06 },
};

interface Region {
  x0: number;
  x1: number;
  /** How far back things are scattered. */
  zMax: number;
  items: [PropName, number][];
  /** The outcrops standing up from the deeper seabed behind (weights); rocks by default. */
  outcrops?: [PropName, number][];
  /** Outcrops per 1000 units of x (default 9). */
  outcropDensity?: number;
}
const EARTH_REGIONS: Region[] = [
  // The Kestrel basin: a deep sandy floor, boulders, arches, fans and sponges.
  { x0: -9000, x1: 300, zMax: 6200, items: [['rock_round', 70], ['rock_slab', 50], ['rock_spire', 18], ['arch', 5], ['sea_fan', 40], ['sponge_tubes', 40], ['kelp_a', 40], ['kelp_b', 30], ['seagrass', 60], ['coral_brain', 20], ['arch_tall', 4], ['rock_window', 4], ['sea_stack', 8], ['coral_mound', 10], ['anemone', 40], ['soft_coral', 30], ['urchins', 40], ['coral_plates', 15]], outcrops: [['rock_spire', 3], ['rock_round', 3], ['rock_basalt', 2], ['rock_slab', 2], ['sea_stack', 2], ['arch_tall', 1], ['rock_window', 1]] },
  // The coral garden and the sand channel up to the beacon's knoll.
  { x0: 300, x1: 5000, zMax: 5600, items: [['coral_branch', 170], ['coral_brain', 120], ['coral_table', 80], ['sea_fan', 70], ['sponge_tubes', 70], ['seagrass', 150], ['rock_round', 25], ['rock_slab', 15], ['kelp_a', 25], ['kelp_b', 20], ['coral_mound', 45], ['coral_pillar', 90], ['coral_plates', 70], ['anemone', 110], ['soft_coral', 80], ['urchins', 80], ['arch_tall', 3], ['rock_window', 4]], outcrops: [['rock_round', 2], ['rock_slab', 2], ['sea_stack', 2], ['arch_tall', 1], ['rock_window', 1], ['rock_spire', 1]] },
  // The drop-off and the grotto: spires, arches and fans on the rock.
  { x0: 5000, x1: 6900, zMax: 5800, items: [['rock_spire', 30], ['rock_round', 30], ['rock_slab', 30], ['arch', 3], ['sea_fan', 40], ['sponge_tubes', 30], ['kelp_a', 18], ['kelp_b', 14], ['arch_tall', 5], ['rock_window', 5], ['sea_stack', 12], ['soft_coral', 40], ['anemone', 40], ['coral_plates', 25]], outcrops: [['rock_spire', 3], ['sea_stack', 3], ['arch_tall', 2], ['rock_window', 1], ['rock_round', 2]] },
  // The seagrass meadow.
  { x0: 6900, x1: 8400, zMax: 5400, items: [['seagrass', 240], ['rock_round', 25], ['kelp_a', 24], ['kelp_b', 18], ['coral_brain', 15], ['anemone', 30], ['urchins', 30], ['coral_mound', 6]] },
  // The island's flanks.
  { x0: 8400, x1: 10050, zMax: 5600, items: [['rock_round', 50], ['rock_basalt', 40], ['rock_spire', 20], ['rock_slab', 25], ['kelp_a', 16], ['sea_fan', 20], ['sea_stack', 10], ['arch_tall', 3], ['rock_window', 3], ['urchins', 30], ['anemone', 20]], outcrops: [['rock_spire', 2], ['rock_round', 3], ['rock_basalt', 2], ['sea_stack', 3], ['arch_tall', 1]] },
  // The kelp forest: kelp in deep ranks, back into the distance.
  { x0: 10050, x1: 14800, zMax: 7200, outcropDensity: 4, items: [['kelp_a', 260], ['kelp_b', 200], ['rock_round', 70], ['rock_basalt', 30], ['seagrass', 120], ['sponge_tubes', 30], ['sea_fan', 20], ['urchins', 50], ['anemone', 40], ['soft_coral', 20]] },
  // The reef top over the kelp caves, and on toward the wreck shelf.
  { x0: 14800, x1: 19500, zMax: 6200, items: [['coral_branch', 60], ['coral_brain', 45], ['coral_table', 30], ['sea_fan', 36], ['rock_round', 30], ['rock_slab', 15], ['rock_spire', 15], ['kelp_a', 60], ['kelp_b', 45], ['seagrass', 60], ['coral_mound', 30], ['coral_pillar', 40], ['coral_plates', 35], ['anemone', 60], ['soft_coral', 45], ['urchins', 50], ['arch_tall', 3], ['rock_window', 3], ['sea_stack', 6]] },
  // The wreck shelf: a silty plain of wrecks, ribs, a fallen gantry, anchors and debris.
  {
    x0: 19500, x1: 27000, zMax: 6400,
    items: [['wreck_hull', 16], ['ship_ribs', 16], ['gantry', 5], ['anchor', 10], ['debris', 50], ['rock_round', 60], ['rock_slab', 40], ['sea_whip', 70], ['sea_fan', 25], ['sponge_tubes', 15]],
    outcrops: [['rock_round', 3], ['rock_slab', 3], ['cliff_block', 2], ['rock_basalt', 2]],
  },
  // The trench: stepped ledges falling away, walls of basalt columns and terraced cliffs.
  {
    x0: 27000, x1: 30600, zMax: 7200,
    items: [['basalt_columns', 60], ['cliff_block', 40], ['rock_basalt', 50], ['sea_whip', 25], ['vent_chimney', 8]],
    outcrops: [['cliff_block', 5], ['basalt_columns', 4], ['rock_basalt', 1]], outcropDensity: 14,
  },
  // The abyss and the drowned Fulmar station: vent chimneys, tube worms, black rock.
  {
    x0: 30600, x1: 36000, zMax: 6400,
    items: [['vent_chimney', 40], ['tube_worms', 50], ['basalt_columns', 20], ['cliff_block', 15], ['rock_basalt', 30]],
    outcrops: [['cliff_block', 5], ['basalt_columns', 3], ['vent_chimney', 2]], outcropDensity: 10,
  },
];

/** Europa (Colin, Dec 4, 2026: "do Europa"): ice above, rime and rock below. */
const EUROPA_REGIONS: Region[] = [
  // Under the ice: stalactites and icicles from the shelf, rimed rock and ice boulders below.
  {
    x0: -3000, x1: 6200, zMax: 6000,
    items: [['ice_stalactite', 130], ['icicle_cluster', 100], ['brinicle', 30], ['ice_curtain', 45], ['rime_rock', 70], ['ice_boulder', 45], ['ice_spike', 30], ['ice_shards', 40], ['frost_flowers', 60], ['ice_ridge', 15], ['ice_arch', 5]],
    outcrops: [['rime_rock', 3], ['ice_boulder', 3], ['ice_spike', 3], ['ice_ridge', 2], ['ice_arch', 1]],
  },
  // The icicle forest, where the ceiling hangs low.
  { x0: 3900, x1: 5100, zMax: 5000, items: [['ice_stalactite', 80], ['icicle_cluster', 70], ['brinicle', 26], ['ice_curtain', 30]], outcropDensity: 0 },
  // The passage under the thick-ice wall.
  {
    x0: 6200, x1: 8600, zMax: 5600,
    items: [['ice_stalactite', 90], ['icicle_cluster', 60], ['ice_curtain', 30], ['ice_boulder', 35], ['rime_rock', 35], ['ice_shards', 30], ['frost_flowers', 40], ['ice_ridge', 10]],
    outcrops: [['ice_boulder', 4], ['rime_rock', 4], ['ice_spike', 2]],
  },
  // The floe field: floes on the open water, a rimed seabed far below.
  {
    x0: 8600, x1: 13900, zMax: 6400,
    items: [['ice_floe', 110], ['brinicle', 14], ['rime_rock', 60], ['ice_spike', 25], ['ice_boulder', 30], ['ice_shards', 30], ['frost_flowers', 40], ['ice_ridge', 14]],
    outcrops: [['rime_rock', 4], ['cliff_block', 3], ['ice_spike', 3]],
  },
  // The warm deep in the abyss: dead and living vents, tube worms, black rock.
  { x0: 11150, x1: 13600, zMax: 5000, items: [['vent_chimney', 26], ['tube_worms', 30], ['basalt_columns', 16]], outcropDensity: 0 },
  // The crystal caverns: crystals, spikes and hanging ice.
  {
    x0: 13900, x1: 17900, zMax: 5400,
    items: [['ice_crystals', 140], ['ice_stalactite', 90], ['icicle_cluster', 60], ['ice_curtain', 30], ['ice_spike', 45], ['ice_boulder', 30], ['ice_shards', 50], ['frost_flowers', 50], ['ice_arch', 8]],
    outcrops: [['ice_crystals', 4], ['ice_spike', 3], ['ice_boulder', 3]],
  },
  // The plume fields: vents under thin ice, hanging ice between them.
  {
    x0: 17900, x1: 26000, zMax: 5800,
    items: [['vent_chimney', 40], ['rime_rock', 45], ['basalt_columns', 20], ['ice_stalactite', 80], ['icicle_cluster', 45], ['ice_curtain', 25], ['tube_worms', 20], ['ice_shards', 30], ['frost_flowers', 30]],
    outcrops: [['basalt_columns', 3], ['rime_rock', 4], ['vent_chimney', 3]],
  },
];

/** One world's 3D backdrop: its 2D lines, what grows where, how it's lit. */
export interface WorldSpec {
  europa: boolean;
  /** The surfaces' x extent. */
  x0: number;
  x1: number;
  /** Where the backdrop shows (0..1) for a camera centre, once loaded. */
  cover: (camCX: number) => number;
  floor: LineFn;
  ceiling?: LineFn;
  floorColour: SurfaceColour;
  ceilColour?: SurfaceColour;
  regions: Region[];
  /** Which kits it loads (file stems in src/art/scenery3d). */
  kits: string[];
  /** Fish schools in the sunlit water (x range), or none. */
  schools?: [number, number];
  /** Sunlight on a prop at x on a floor this deep (1 open water). */
  shade?: (x: number, floor: number) => number;
}

export const EARTH_SPEC: WorldSpec = {
  europa: false,
  x0: TX0,
  x1: TX1,
  cover: (camCX) => smooth((BACKDROP3D_X1 + FADE_X / 2 - camCX) / FADE_X),
  floor: ground,
  floorColour: earthFloorColour,
  regions: EARTH_REGIONS,
  kits: ['shallows_kit', 'deep_kit'],
  schools: [-5200, 19700],
  shade: (x, floor) => 1 - 0.75 * roofed(x) * smooth((floor - 900) / 200),
};

export const EUROPA_SPEC: WorldSpec = {
  europa: true,
  x0: -6000,
  x1: 30000,
  cover: () => 1,
  floor: (x) => europaFloorY(Math.max(0, Math.min(EUROPA_W, x))),
  // Open to the sky (OPEN): stand the line well above the water, where the world's sky hides it.
  ceiling: (x) => {
    const c = europaCeilY(Math.max(0, Math.min(EUROPA_W, x)));
    return c === EUROPA_OPEN || c < 0 ? OPEN_UP : c;
  },
  floorColour: europaFloorColour,
  ceilColour: europaCeilColour,
  regions: EUROPA_REGIONS,
  kits: ['shallows_kit', 'deep_kit', 'europa_kit'],
};

interface Placed {
  name: PropName;
  data: Float32Array; // 12 floats: pos(4), scale(4), tint(4)
  x: number;
  z: number;
  r: number;
}

function scatter(kit: Map<string, MeshData>, world: WorldSpec, floorLine: Line, ceilLine: Line | null): Placed[] {
  const rand = mulberry32(world.europa ? 0xe0a5 : 0x3d5ea);
  const out: Placed[] = [];
  const shade = world.shade ?? (() => 1);
  for (const reg of world.regions) {
    for (const [name, count] of reg.items) {
      const mesh = kit.get(name);
      if (!mesh) continue;
      const spec = SPECS[name];
      for (let n = 0; n < count; n++) {
        const x = reg.x0 + rand() * (reg.x1 - reg.x0);
        const kelp = name.startsWith('kelp');
        // Bias toward the front, so the near ranks are fuller, but never right against the playfield.
        const d = (kelp ? 750 : 450) + Math.pow(rand(), kelp ? 1.0 : 1.5) * reg.zMax;
        const floor = floorLine.at(x, d);
        let s = spec.size[0] + rand() * (spec.size[1] - spec.size[0]);
        let sy = s * (spec.tall ?? 1) * (0.85 + rand() * 0.3);
        // Where it stands (world y of its origin).
        let base = floor;
        if (spec.at === 'ceil') {
          // Hanging from the ice: only where there is ice, and never reaching the floor.
          const ceil = ceilLine ? ceilLine.at(x, d) : OPEN_UP;
          if (ceil < 40) continue;
          base = ceil;
          sy = Math.min(sy, (floor - ceil) * 0.45);
          if (sy < 40) continue;
        } else if (spec.at === 'surface') {
          // Floating at the surface: only where the water is open to the sky.
          if (ceilLine && ceilLine.at(x, d) > -100) continue;
          base = 0;
        } else if (floor < 60) continue;
        if (kelp) {
          // Kelp reaches most of the way to the surface.
          const reach = (floor - 40 - rand() * Math.min(260, floor * 0.3)) / mesh.height;
          sy = Math.max(120, reach);
          s = Math.min(s, sy * 0.45);
        } else if (name === 'seagrass' && floor > 900) continue; // seagrass wants light
        // Things further back are bigger: the distance would otherwise shrink them to crumbs.
        const grow = 1 + d / 7000;
        s *= grow;
        if (!kelp && !spec.at) sy *= grow;
        const sx = s * (0.85 + rand() * 0.3);
        const sz = s * (0.85 + rand() * 0.3);
        const yaw = spec.facing ? (rand() - 0.5) * 1.1 : rand() * Math.PI * 2;
        const tv = 1 + (rand() - 0.5) * 2 * spec.tintVar;
        // A floor prop sinks a touch into the floor; a hanging one into the ice.
        const sink = kelp || spec.at === 'surface' ? 0 : spec.at === 'ceil' ? -sy * 0.04 : sy * 0.02;
        const data = new Float32Array([x, -base - sink, -d, yaw, sx, sy, sz, rand(), spec.tint[0] * tv, spec.tint[1] * tv, spec.tint[2] * tv, shade(x, floor)]);
        out.push({ name, data, x, z: -d, r: Math.max(sx, sy, sz) * 1.5 });
      }
    }
    // Outcrops: big rocks and spires standing up from the deeper seabed further back, some rising
    // about as high as the land in front, so the distance has layers. Solid from the floor up,
    // they can't read as a shelf floating in the water.
    const outcrops: [PropName, number][] = reg.outcrops ?? [['rock_spire', 3], ['rock_round', 3], ['rock_basalt', 2], ['rock_slab', 2]];
    const wsum = outcrops.reduce((s, [, w]) => s + w, 0);
    const total = Math.round(((reg.x1 - reg.x0) / 1000) * (reg.outcropDensity ?? 9));
    for (let n = 0; n < total; n++) {
      let pick = rand() * wsum;
      let name: PropName = 'rock_round';
      for (const [nm, w] of outcrops) {
        if ((pick -= w) < 0) {
          name = nm;
          break;
        }
      }
      const mesh = kit.get(name);
      if (!mesh) continue;
      const spec = SPECS[name];
      const x = reg.x0 + rand() * (reg.x1 - reg.x0);
      const d = 1300 + Math.pow(rand(), 0.8) * (reg.zMax - 1300);
      const floor = floorLine.at(x, d);
      const land = world.floor(x);
      // Capped: over the trench the seabed behind can be thousands of units down, and an outcrop
      // that tall would be a wall the width of the screen. Under ice, never up into the ice.
      let rise = Math.min(1300, Math.max(160, (floor - Math.max(land, 120)) * (0.45 + rand() * 0.6) + 60));
      if (ceilLine) {
        const ceil = ceilLine.at(x, d);
        if (ceil > 40) rise = Math.min(rise, (floor - ceil) * 0.7);
      }
      if (rise < 60) continue;
      const sy = rise / mesh.height;
      const wide = name === 'rock_spire' || name === 'vent_chimney' || name === 'ice_spike' ? 0.5 + rand() * 0.25 : name === 'cliff_block' ? 0.35 + rand() * 0.25 : 0.75 + rand() * 0.5;
      const sx = sy * wide * (0.85 + rand() * 0.3);
      const sz = sy * wide * (0.85 + rand() * 0.3);
      const yaw = rand() * Math.PI * 2;
      const tv = 1 + (rand() - 0.5) * 2 * spec.tintVar;
      const data = new Float32Array([x, -floor - sy * 0.04, -d, yaw, sx, sy, sz, rand(), tv, tv, tv, shade(x, floor)]);
      out.push({ name, data, x, z: -d, r: Math.max(sx, sy, sz) * 1.5 });
    }
  }
  return out;
}

interface School {
  x0: number;
  span: number;
  y: number;
  z: number;
  speed: number;
  phase: number;
  fish: { dx: number; dy: number; dz: number; s: number; ph: number }[];
}

function makeSchools(range: [number, number], floorLine: Line): School[] {
  const rand = mulberry32(0xf15c);
  const out: School[] = [];
  for (let i = 0; i < 22; i++) {
    // Schools stay in the sunlit water (on Earth, west of the wreck shelf).
    const x0 = range[0] + (i + rand() * 0.8) * ((range[1] - range[0]) / 22);
    const d = 380 + rand() * 2600;
    const floor = floorLine.at(x0, d);
    if (floor < 160) continue;
    const y = 90 + rand() * (floor - 200);
    const n = 12 + Math.floor(rand() * 16);
    const fish = Array.from({ length: n }, () => ({ dx: (rand() - 0.5) * 220, dy: (rand() - 0.5) * 70, dz: (rand() - 0.5) * 160, s: 22 + rand() * 14, ph: rand() }));
    out.push({ x0, span: 260 + rand() * 420, y, z: -d, speed: 35 + rand() * 30, phase: rand() * 6.28, fish });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The renderer
// ---------------------------------------------------------------------------

interface PropGpu {
  name: PropName;
  vao: WebGLVertexArrayObject;
  count: number;
  inst: WebGLBuffer;
  height: number;
  placed: Placed[];
  scratch: Float32Array;
}

export class Backdrop3D {
  /** Add to the world layers; holds the 3D picture (the seabed, its props and the sea's surface). */
  readonly view = new Container();
  private readonly sprite: Sprite;
  private readonly waterProg: WebGLProgram;
  private readonly wu: Record<string, WebGLUniformLocation | null> = {};
  private readonly noImpacts = new Float32Array(16);
  private readonly emptyVao: WebGLVertexArrayObject;
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private readonly u: Record<string, WebGLUniformLocation | null> = {};
  private readonly tex: Texture;
  private chunks: Chunk[] = [];
  private props: PropGpu[] = [];
  private schools: School[] = [];
  private fishGpu: PropGpu | null = null;
  private ready = false;

  /** Earth's backdrop by default; Europa's with EUROPA_SPEC. */
  static create(world: WorldSpec = EARTH_SPEC): Backdrop3D | null {
    if (!SCENERY3D_ENABLED) return null;
    const urls = world.kits.map((k) => kitFiles[`../art/scenery3d/${k}.glb`]).filter((u): u is string => !!u);
    if (!urls.length) return null;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true });
    if (!gl) return null;
    try {
      const b = new Backdrop3D(canvas, gl, world);
      void b.load(urls);
      return b;
    } catch (e) {
      console.warn('The 3D backdrop could not start; the 2D layers stay.', e);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, private readonly world: WorldSpec) {
    this.canvas = canvas;
    this.gl = gl;
    canvas.width = 4;
    canvas.height = 4;
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, PROP_VERT));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Backdrop3D link: ${gl.getProgramInfoLog(p)}`);
    this.prog = p;
    for (const n of ['uProj', 'uEye', 'uTime', 'uKind', 'uSway', 'uHeight', 'uCam', 'uRes', 'uFog', 'uEuropa']) this.u[n] = gl.getUniformLocation(p, n);
    this.tex = Texture.from(canvas);
    this.sprite = new Sprite(this.tex);
    this.sprite.label = 'backdrop3d';
    this.view.addChild(this.sprite);
    const wp = gl.createProgram()!;
    gl.attachShader(wp, compile(gl, gl.VERTEX_SHADER, WATER_VERT));
    gl.attachShader(wp, compile(gl, gl.FRAGMENT_SHADER, WATER_FRAG));
    gl.linkProgram(wp);
    if (!gl.getProgramParameter(wp, gl.LINK_STATUS)) throw new Error(`Backdrop3D water link: ${gl.getProgramInfoLog(wp)}`);
    this.waterProg = wp;
    this.emptyVao = gl.createVertexArray()!;
    for (const n of ['uEye', 'uLens', 'uShift', 'uNearFar', 'uTime', 'uEuropa', 'uLivingWater', 'uImpacts']) this.wu[n] = gl.getUniformLocation(wp, n);
    this.view.visible = false;
  }

  private async load(urls: string[]): Promise<void> {
    try {
      // Every kit's props in one map (the shallows kit and the deep kit).
      const kit = new Map<string, MeshData>();
      for (const part of await Promise.all(urls.map((u) => loadKit(u)))) for (const [k, v] of part) kit.set(k, v);
      const gl = this.gl;
      const w = this.world;
      const floorLine = new Line(w.floor, false, w.x0 - 2000, w.x1 + 2000);
      const ceilLine = w.ceiling ? new Line(w.ceiling, true, w.x0 - 2000, w.x1 + 2000) : null;
      this.chunks = buildSurface(gl, floorLine, w.x0, w.x1, w.floorColour);
      if (ceilLine && w.ceilColour) this.chunks.push(...buildSurface(gl, ceilLine, w.x0, w.x1, w.ceilColour));
      const placed = scatter(kit, w, floorLine, ceilLine);
      for (const [name, mesh] of kit) {
        const mine = placed.filter((p) => p.name === name).sort((a, b) => a.x - b.x);
        const isFish = name === 'fish';
        if (!mine.length && !isFish) continue;
        const inst = gl.createBuffer()!;
        const vao = meshVao(gl, mesh.pos, mesh.norm, mesh.col, mesh.index, inst);
        const gpu: PropGpu = { name: name as PropName, vao, count: mesh.index.length, inst, height: mesh.height, placed: mine, scratch: new Float32Array(Math.max(1, isFish ? 800 : mine.length) * 12) };
        if (isFish) this.fishGpu = gpu;
        else this.props.push(gpu);
      }
      this.schools = w.schools ? makeSchools(w.schools, floorLine) : [];
      this.ready = true;
    } catch (e) {
      console.warn('The 3D backdrop kit could not be loaded; the 2D layers stay.', e);
    }
  }

  /** How much of the screen the 3D backdrop covers here (0..1), for fading the 2D layers. */
  coverAt(camCX: number): number {
    if (!this.ready) return 0;
    return this.world.cover(camCX);
  }

  /**
   * Draw for this frame. camCX/camCY: the camera's centre in world units; zoom: CSS px per world
   * unit; pxPerCss: the renderer's pixels per CSS pixel. Returns the cover (see coverAt).
   */
  update(time: number, camCX: number, camCY: number, zoom: number, cssW: number, cssH: number, pxPerCss: number, surfaceMotion?: SurfaceMotion): number {
    const cover = this.coverAt(camCX);
    this.view.visible = cover > 0.001;
    if (!this.view.visible) return 0;
    const gl = this.gl;
    // Render a little under full resolution: everything here is fogged and soft.
    const res = Math.min(2, Math.max(0.5, pxPerCss)) * 0.85;
    const w = Math.max(2, Math.min(3200, Math.round(cssW * res)));
    const h = Math.max(2, Math.min(2000, Math.round(cssH * res)));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.useProgram(this.prog);

    // The camera: on the playfield plane (Z = 0) it shows exactly what the 2D camera shows (with
    // the eye raised a little on Earth: see view3d.ts).
    const { P, eye, f, aspect, shift } = view3d(camCX, camCY, zoom, cssW, cssH, tiltFor(camCY, !this.world.europa));
    gl.uniformMatrix4fv(this.u.uProj, false, P);
    gl.uniform3f(this.u.uEye, eye[0], eye[1], eye[2]);
    gl.uniform1f(this.u.uTime, time);
    gl.uniform4f(this.u.uCam, camCX, camCY, zoom, cssH);
    gl.uniform2f(this.u.uRes, h, cssH / h);
    gl.uniform2f(this.u.uFog, 3200, 5600);
    gl.uniform1f(this.u.uEuropa, this.world.europa ? 1 : 0);

    // Half the view's width at a distance d behind the playfield.
    const halfW = (d: number) => (cssW / zoom / 2) * ((EYE_D + d) / EYE_D);

    // The seabed (one still "instance").
    gl.uniform1f(this.u.uKind, 0);
    gl.vertexAttrib4f(3, 0, 0, 0, 0);
    gl.vertexAttrib4f(4, 1, 1, 1, 0);
    gl.vertexAttrib4f(5, 1, 1, 1, 1);
    const reach = halfW(-TZ_FAR);
    for (const c of this.chunks) {
      if (c.x1 < camCX - reach || c.x0 > camCX + reach) continue;
      gl.bindVertexArray(c.vao);
      gl.drawElements(gl.TRIANGLES, c.count, gl.UNSIGNED_INT, 0);
    }

    // The props: only those in view. (q.r is 1.5 times the biggest half-size, in world units.)
    const pxPerUnit = zoom / 1.5;
    for (const p of this.props) {
      let n = 0;
      const lo = camCX - reach - 600;
      const hi = camCX + reach + 600;
      // placed is sorted by x: skip to the first that could be in view.
      let i = lowerBound(p.placed, lo);
      for (; i < p.placed.length; i++) {
        const q = p.placed[i];
        if (q.x > hi) break;
        if (Math.abs(q.x - camCX) > halfW(-q.z) + q.r) continue;
        // Too small on screen to see (a few pixels): skip it. Most of the far crowd is that.
        if (q.r * pxPerUnit * (EYE_D / (EYE_D - q.z)) < MIN_PX) continue;
        p.scratch.set(q.data, n * 12);
        n++;
      }
      if (!n) continue;
      this.drawInstances(p, n);
    }

    // The fish schools, swimming.
    if (this.fishGpu) {
      const fg = this.fishGpu;
      let n = 0;
      for (const s of this.schools) {
        const ph = time * (s.speed / s.span) + s.phase;
        const cx = s.x0 + Math.sin(ph) * s.span;
        if (Math.abs(cx - camCX) > halfW(-s.z) + 400) continue;
        // Heading: +X while the school moves east, turning through away-from-camera as it reverses.
        const turn = Math.cos(ph);
        const yaw = Math.acos(Math.max(-1, Math.min(1, turn * 2.5)));
        const spread = Math.max(-1, Math.min(1, turn * 2.5));
        for (const fsh of s.fish) {
          if (n * 12 >= fg.scratch.length) break;
          const bob = Math.sin(time * 1.3 + fsh.ph * 6.28) * 10;
          fg.scratch.set([
            cx + fsh.dx * spread, -(s.y + fsh.dy + bob), s.z + fsh.dz, yaw,
            fsh.s, fsh.s, fsh.s, fsh.ph,
            1, 1, 1, 1,
          ], n * 12);
          n++;
        }
      }
      if (n) this.drawInstances(fg, n);
    }

    // The sea's surface, last: it tests against the scene's depth and blends over it.
    gl.useProgram(this.waterProg);
    const wu = this.wu;
    gl.uniform3f(wu.uEye, eye[0], eye[1], eye[2]);
    gl.uniform3f(wu.uLens, f, aspect, h);
    gl.uniform1f(wu.uShift, shift);
    gl.uniform2f(wu.uNearFar, NEAR, FAR);
    gl.uniform1f(wu.uTime, time);
    gl.uniform1f(wu.uEuropa, this.world.europa ? 1 : 0);
    gl.uniform1f(wu.uLivingWater, 1);
    gl.uniform4fv(wu.uImpacts, surfaceMotion ? surfaceMotion.data : this.noImpacts);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    this.tex.source.update();

    this.sprite.width = cssW;
    this.sprite.height = cssH;
    this.view.alpha = cover;
    // (No waterline mask any more: the shader drops the scene above the water, and the 3D sea's
    // surface meets the 2D waterline exactly.)
    return cover;
  }

  private drawInstances(p: PropGpu, n: number): void {
    const gl = this.gl;
    const spec = SPECS[p.name];
    gl.bindBuffer(gl.ARRAY_BUFFER, p.inst);
    gl.bufferData(gl.ARRAY_BUFFER, p.scratch.subarray(0, n * 12), gl.STREAM_DRAW);
    gl.uniform1f(this.u.uKind, spec.kind);
    gl.uniform1f(this.u.uSway, spec.sway);
    gl.uniform1f(this.u.uHeight, p.height);
    gl.bindVertexArray(p.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, 0, n);
  }

  /** Hide it (interiors, Europa). */
  hide(): void {
    this.view.visible = false;
  }
}

function lowerBound(arr: Placed[], x: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (arr[m].x < x) lo = m + 1;
    else hi = m;
  }
  return lo;
}
