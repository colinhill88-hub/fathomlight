import { CanvasSource, Container, Sprite, Texture } from 'pixi.js';
import { mulberry32 } from '../rng';
import { ceilY, OPEN, SKYLIGHT } from '../world/europaTerrain';
import { cleft, hidden, seam } from '../world/terrain';
import { buildLip, buildTile, EARTH_TERRAIN, EUROPA_TERRAIN, floorTop, openFloor, TILE, type TerrainWorld, type TileMesh } from '../world/terrainMesh';
import { kitUrl, loadKit, meshVao, PROP_VERT, SPECS, type MeshData, type PropName } from './backdrop3d';
import { buildEuropaFeatures } from './europaFeatures3d';
import { EYE_D, tiltFor, view3d } from './view3d';

/**
 * The terrain in 3D: Earth's (Colin, Dec 4, 2026: "I want to do all earth's terrain in one big pass"),
 * then Europa's ("start on europa now").
 * Draws the slab built by src/world/terrainMesh.ts (the rock's cut face at the playfield, its sides
 * running back into the screen, the cave back walls and the lip of the seabed) with the same camera
 * as the 3D backdrop (view3d.ts), into its own WebGL2 canvas.
 *
 * Unlike the backdrop it is part of the lit world: its picture is a sprite in the scenery, where
 * the painted ground used to be, so the game's 2D lighting lights it like everything else (sunlight
 * by depth, the shade under rock, caustics, the diver's lamp and the other lights, and their
 * shadows). Here it only gets its colours and a soft shape from an overhead light, so its form reads.
 *
 * Europa has no 2D lighting pass (its scene is flat colours and additive lamps), so there the spec's
 * `selfLit` has the shader do a little more: deeper water and distance fade it toward the sea's dark.
 *
 * Off with `?terrain3d=off` (or `?scenery3d=off`, or without WebGL2): the painted 2D terrain stays.
 */

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
export const TERRAIN3D_ENABLED = !['off', '0'].includes(q?.get('terrain3d') ?? '') && !['off', '0'].includes(q?.get('scenery3d') ?? '');

const VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec4 aCol;
layout(location = 3) in vec3 aRise;
uniform mat4 uProj;
uniform vec3 uEye;
// 0: plain perspective. Otherwise the rise per unit of depth of the oblique view below.
uniform float uHold;
out vec3 vWorld;
out vec3 vN;
out vec4 vCol;
void main() {
  vec3 p = aPos;
  float kind = floor(aCol.a + 0.5);
  float d = -p.z;
  if (uHold > 0.0 && d > 0.0) {
    // An oblique view: what lies d behind the playfield shows straight above where it is, raised by
    // uHold * d, never off to the side. In perspective a wall's side showed past its outline over
    // water the diver can swim in (Colin, Dec 5, 2026: "the collision doesn't line up with the
    // character"), and holding it there left a rock's top running out sideways as a flat plank
    // ("some of the terrain shapes aren't fitting seamlessly with the background now"). Here a
    // ceiling's side goes up into its own rock, a wall's side up along the wall, and a floor's top
    // shows behind the ground line as the seabed running back. The depth stays as it is, for the
    // depth test. Back walls rise no more than at 250 (their depth inside a cave), so they stay
    // over their cave's water.
    float dd = kind == 2.0 ? min(d, 250.0) : d;
    // Sides: the way each rises and how far at most (terrainMesh.ts riseOf), so walls and ceilings
    // stay inside their own rock, behind the cut face.
    vec2 rise = aRise.xy * (uHold * dd);
    float len = length(rise);
    if (len > aRise.z) rise *= aRise.z / len;
    vec2 q = p.xy + rise;
    float k = uEye.z / (uEye.z + d);
    p.xy = uEye.xy + (q - uEye.xy) / k;
  }
  vWorld = aPos;
  vN = aNorm;
  vCol = aCol;
  gl_Position = uProj * vec4(p - uEye, 1.0);
}
`;

const FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vN;
in vec4 vCol;
out vec4 fragColor;
// x: 1 where the scene has no lighting pass of its own (Europa); yzw: the colour far water fades to.
uniform vec4 uFog;
uniform vec3 uEye;
uniform float uTime;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

void main() {
  float kind = floor(vCol.a + 0.5);
  vec3 N = normalize(vN);
  // Grain and a little bump, in the plane the surface mostly lies in.
  vec2 uv = abs(N.z) > 0.7 ? vWorld.xy : abs(N.y) > 0.7 ? vWorld.xz : vWorld.zy;
  float g1 = noise(uv * 0.09);
  float g2 = noise(uv * 0.33 + 7.0);
  float grain = g1 * 0.6 + g2 * 0.4;
  float e = 0.6;
  float hx = noise((uv + vec2(e, 0.0)) * 0.09) - noise((uv - vec2(e, 0.0)) * 0.09);
  float hy = noise((uv + vec2(0.0, e)) * 0.09) - noise((uv - vec2(0.0, e)) * 0.09);
  vec3 T = abs(N.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), N));
  vec3 B = cross(N, T);
  if (kind == 0.0 || kind == 2.0 || kind == 3.0) N = normalize(N - (T * hx + B * hy) * 1.6);
  if (kind == 6.0) N = normalize(N - (T * hx + B * hy) * 0.35);

  vec3 alb = vCol.rgb * (0.84 + 0.3 * grain);
  // Light from above and a little in front, so tops are bright, ceilings dark and the form reads.
  // (The game's 2D lighting does the rest: depth, shade, lamps and shadows.)
  vec3 L = normalize(vec3(0.25, 1.0, 0.55));
  float wrap = clamp((dot(N, L) + 0.4) / 1.4, 0.0, 1.0);
  float shade = 0.48 + 0.64 * wrap;
  if (kind == 1.0) shade = 0.86;
  vec3 col = alb * shade;
  vec3 V = normalize(uEye - vWorld);
  if (kind == 4.0) {
    // Brine (europaFeatures3d.ts): heavy, glassy water lying in its hollow. Slow ripples, and the
    // light above caught in it, more at a grazing look.
    vec2 rp = vWorld.xz * 0.045 + vec2(uTime * 0.05, uTime * 0.03);
    vec3 n = normalize(vec3((noise(rp) - 0.5) * 0.25, 1.0, (noise(rp + 3.7) - 0.5) * 0.25));
    float fres = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0);
    float glint = pow(clamp(dot(reflect(-V, n), L), 0.0, 1.0), 24.0);
    col = vCol.rgb * 0.7 + vec3(0.62, 0.72, 0.78) * (0.07 + 0.42 * fres) + vec3(0.85, 0.9, 0.92) * glint * 0.5;
  }
  if (kind == 5.0) {
    // The pool's section: clearer near its surface, dense and dark below (a halocline; the colours
    // are set top and bottom), with a little cloudiness.
    col = vCol.rgb * (0.88 + 0.24 * grain);
  }
  if (kind == 6.0) {
    // Ice: lit through at the edges, a little cold light held inside.
    float rim = pow(1.0 - abs(dot(N, V)), 2.0);
    col = alb * (0.55 + 0.5 * wrap) + vec3(0.7, 0.8, 0.86) * rim * 0.45;
  }
  // Further back is darker (less of the light reaches in); the back walls fade out with distance.
  float dist = max(0.0, -vWorld.z);
  col *= mix(1.0, 0.42, smoothstep(0.0, 1300.0, dist));
  if (uFog.x > 0.5) {
    // No lighting pass here: deeper down is darker, and the far sides fade into the water.
    col *= mix(1.0, 0.62, smoothstep(300.0, 4600.0, -vWorld.y));
    col = mix(col, uFog.yzw, 0.55 * smoothstep(60.0, 900.0, dist));
  }
  float a = 1.0;
  // A cave's back wall fades out over the whole of its soft edge (how roofed it is, terrainMesh.ts),
  // not just where it falls back: that left a hard upright edge against open water.
  if (kind == 2.0) a = smoothstep(0.12, 0.9, clamp((vCol.a - 2.0) / 0.45, 0.0, 1.0));
  // A brine pool's surface fades at its rim the same way (europaFeatures3d.ts).
  if (kind == 4.0) a = smoothstep(0.0, 1.0, clamp((vCol.a - 4.0) / 0.45, 0.0, 1.0));
  if (a <= 0.003) discard;
  fragColor = vec4(col * a, a);}
`;

/** The props on the ground (coral, fans, rocks, grass): their colours and the same overhead light. */
const PROP_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vN;
in vec4 vCol;
in vec3 vTint;
in vec3 vLocal;
out vec4 fragColor;
// 1 for the sea fans: a gorgonian's open net of branches, not a solid sheet (Colin, Dec 5, 2026:
// "the kelp fans look very plastic-y").
uniform float uFan;

vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}
// The net: how far inside its hole a point is (0 on a branch), and the hole's own random value.
vec2 net(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  float id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 h = hash2(i + g);
      vec2 o = g + 0.15 + 0.7 * h - f;
      float d = dot(o, o);
      if (d < d1) { d2 = d1; d1 = d; id = h.x; }
      else if (d < d2) d2 = d;
    }
  }
  return vec2(sqrt(d2) - sqrt(d1), id);
}

void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 alb = pow(max(vCol.rgb, 0.0), vec3(1.0 / 2.2)) * vTint;
  float glow = 0.0;
  if (uFan > 0.5 && vLocal.y > 0.14) {
    // Fan space: out from the holdfast, and around it (the sheet is a half disc, model units ~0.7).
    vec2 c = vLocal.xy - vec2(0.0, 0.1);
    float r = length(c);
    float a = atan(c.x, c.y);
    // Holes finer toward the rim, stretched along the branches, which run outward.
    vec2 q = vec2(a * (5.0 + r * 9.0), r * 15.0);
    vec2 h = net(q);
    // Thicker branches near the base, the main ones thicker still; open holes everywhere else.
    float main = smoothstep(0.75, 0.97, abs(sin(a * 4.5 + sin(r * 6.0) * 0.4)));
    float w = mix(0.1, 0.24, smoothstep(0.55, 0.12, r)) + main * 0.14;
    if (h.x > w && r > 0.11) discard;
    float onBranch = 1.0 - smoothstep(0.0, w, h.x);
    // Darker, browner deep in; the rim and the polyps brighter.
    alb *= mix(0.62, 1.1, smoothstep(0.1, 0.6, r)) * (0.85 + 0.3 * h.y);
    alb = mix(alb, alb * vec3(1.2, 0.9, 0.75), 0.35 * main);
    float polyp = step(0.82, fract(h.y * 37.0)) * onBranch;
    alb = mix(alb, vec3(1.0, 0.86, 0.66), 0.35 * polyp);
    // Light through it: the thin net glows a little where the light comes from behind.
    glow = 0.22 * (0.6 + 0.4 * onBranch);
  }
  vec3 L = normalize(vec3(0.25, 1.0, 0.55));
  float wrap = clamp((dot(N, L) + 0.4) / 1.4, 0.0, 1.0);
  vec3 col = alb * (0.5 + 0.62 * wrap + glow);
  col *= mix(1.0, 0.42, smoothstep(0.0, 1300.0, max(0.0, -vWorld.z)));
  fragColor = vec4(col, 1.0);
}
`;

type Pick = [PropName, number];
type Growth = [number, number, Pick[]][];
/** What stands on Earth's open seabed, biome by biome: from x, average spacing, and the mix. */
const GROWTH: Growth = [
  [-99999, 150, [['rock_round', 3], ['rock_slab', 2], ['sponge_tubes', 1], ['urchins', 1], ['seagrass', 1]]],
  [0, 48, [['coral_branch', 2], ['coral_brain', 2], ['coral_table', 1], ['coral_plates', 2], ['coral_pillar', 1], ['soft_coral', 2], ['anemone', 2], ['urchins', 2], ['sea_fan', 1], ['seagrass', 3], ['rock_round', 2]]],
  [5000, 85, [['rock_round', 2], ['sponge_tubes', 2], ['anemone', 2], ['soft_coral', 1], ['urchins', 1]]],
  [6900, 26, [['seagrass', 9], ['rock_round', 1], ['urchins', 1]]],
  [8340, 120, [['rock_round', 2], ['rock_slab', 2], ['sponge_tubes', 1]]],
  [9960, 105, [['rock_round', 2], ['rock_slab', 1], ['sponge_tubes', 1], ['seagrass', 1], ['urchins', 1]]],
  [14800, 220, [['rock_round', 1]]],
  [19550, 115, [['debris', 2], ['rock_slab', 2], ['rock_round', 1], ['sea_whip', 2], ['sponge_tubes', 1]]],
  [26870, 125, [['rock_basalt', 3], ['tube_worms', 2], ['sea_whip', 1]]],
];
/** How tall each stands (world units). */
const HEIGHT: Partial<Record<PropName, [number, number]>> = {
  rock_round: [22, 64], rock_slab: [18, 46], rock_basalt: [28, 76], coral_branch: [45, 92], coral_brain: [34, 70],
  coral_table: [36, 72], coral_plates: [40, 80], coral_pillar: [50, 96], soft_coral: [40, 82], anemone: [22, 40],
  urchins: [12, 22], sea_fan: [52, 96], seagrass: [26, 62], sponge_tubes: [34, 72], debris: [24, 54], sea_whip: [46, 92],
  tube_worms: [24, 46], rime_rock: [24, 70], ice_boulder: [22, 64], frost_flowers: [14, 30], ice_crystals: [30, 84],
  ice_shards: [20, 50], ice_spike: [28, 66],
};

/** Europa's seabed: rime and ice under the shelf, vents in the abyss, crystals in the caverns. */
const EUROPA_GROWTH: Growth = [
  [-99999, 130, [['rime_rock', 3], ['ice_boulder', 2], ['ice_shards', 2], ['frost_flowers', 3]]],
  [8600, 120, [['rime_rock', 3], ['ice_boulder', 2], ['ice_spike', 1], ['ice_shards', 2], ['frost_flowers', 2]]],
  [11150, 90, [['tube_worms', 3], ['rock_basalt', 3], ['rime_rock', 1]]],
  [13600, 120, [['rime_rock', 3], ['ice_boulder', 2], ['frost_flowers', 2]]],
  [13900, 85, [['ice_crystals', 4], ['ice_shards', 3], ['ice_spike', 1], ['frost_flowers', 2], ['ice_boulder', 1]]],
  [17900, 110, [['rock_basalt', 3], ['rime_rock', 2], ['tube_worms', 2], ['frost_flowers', 1]]],
];

/**
 * The rise per unit of depth of the oblique view (VERT): about what perspective showed with the
 * camera's tilt (a floor 720 back about 90 units up), and a little where there is no tilt.
 */
function holdShear(tiltH: number): number {
  return 0.05 + (0.5 * tiltH) / EYE_D;
}

/** One world's 3D terrain. */
export interface Terrain3DSpec {
  world: TerrainWorld;
  /** The backdrop kits its props come from. */
  kits: string[];
  growth: Growth;
  /** The progress that changes the rock: tiles built for another state are rebuilt. */
  state: () => string;
  /** Earth's camera tilt (view3d.ts). */
  tilt: boolean;
  /** Set where it lights itself (no 2D lighting pass): the colour far water fades to. */
  selfLit: [number, number, number] | null;
  /** Hold walls and ceilings to their outline on screen (in the vertex shader), so the rock shows where the collision is. */
  holdSides: boolean;
  /** Pieces that aren't rock, built once and drawn with it (Europa's brine pools and glyph pillars). */
  extras?: () => TileMesh;
}

export const EARTH_TERRAIN3D: Terrain3DSpec = {
  world: EARTH_TERRAIN,
  kits: ['shallows_kit', 'deep_kit'],
  growth: GROWTH,
  state: () => `${hidden.open ? 1 : 0}${seam.open ? 1 : 0}${cleft.open ? 1 : 0}`,
  tilt: true,
  selfLit: null,
  holdSides: true,
};

export const EUROPA_TERRAIN3D: Terrain3DSpec = {
  world: EUROPA_TERRAIN,
  kits: ['deep_kit', 'europa_kit'],
  growth: EUROPA_GROWTH,
  state: () => (ceilY(SKYLIGHT.x) === OPEN ? 'sky' : 'shut'),
  tilt: false,
  selfLit: [0.03, 0.07, 0.11],
  // (The ice shelf's underside running back into the screen is Europa's look; not asked to change.)
  holdSides: false,
  extras: buildEuropaFeatures,
};

interface PropGpu {
  name: PropName;
  vao: WebGLVertexArrayObject;
  inst: WebGLBuffer;
  count: number;
  height: number;
  /** Sorted by x. */
  xs: Float32Array;
  data: Float32Array;
}

const radii = new WeakMap<MeshData, number>();
/** How far a model reaches out sideways from its origin (model units). */
function radius(m: MeshData): number {
  let r = radii.get(m);
  if (r === undefined) {
    r = 0;
    for (let i = 0; i < m.pos.length; i += 3) r = Math.max(r, Math.hypot(m.pos[i], m.pos[i + 2]));
    r = r || 1;
    radii.set(m, r);
  }
  return r;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Terrain3D shader: ${gl.getShaderInfoLog(s)}`);
  return s;
}

interface Gpu {
  vao: WebGLVertexArrayObject;
  bufs: WebGLBuffer[];
  count: number;
  /** The progress state it was built for (tunnels open or shut). */
  state: string;
}

export class Terrain3D {
  /** Goes where the painted ground was (in world units, inside the lit layer). */
  readonly view = new Container();
  private readonly sprite: Sprite;
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private readonly u: Record<string, WebGLUniformLocation | null> = {};
  /**
   * Made on the first draw, not here: Europa's scene is built before Pixi's renderer starts, and a
   * texture of this canvas made that early never uploads its pixels.
   */
  private tex: Texture | null = null;
  private readonly tiles = new Map<string, Gpu>();
  private readonly lips = new Map<number, Gpu>();

  static create(spec: Terrain3DSpec = EARTH_TERRAIN3D): Terrain3D | null {
    if (!TERRAIN3D_ENABLED || typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true });
    if (!gl) return null;
    try {
      return new Terrain3D(spec, canvas, gl);
    } catch (e) {
      console.warn('The 3D terrain could not start; the 2D terrain stays.', e);
      return null;
    }
  }

  private constructor(readonly spec: Terrain3DSpec, canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas;
    this.gl = gl;
    canvas.width = 4;
    canvas.height = 4;
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Terrain3D link: ${gl.getProgramInfoLog(p)}`);
    this.prog = p;
    for (const n of ['uProj', 'uEye', 'uFog', 'uHold', 'uTime']) this.u[n] = gl.getUniformLocation(p, n);
    this.sprite = new Sprite(Texture.EMPTY);
    this.sprite.label = 'terrain3d';
    this.view.addChild(this.sprite);
    const pp = gl.createProgram()!;
    gl.attachShader(pp, compile(gl, gl.VERTEX_SHADER, PROP_VERT));
    gl.attachShader(pp, compile(gl, gl.FRAGMENT_SHADER, PROP_FRAG));
    gl.linkProgram(pp);
    if (!gl.getProgramParameter(pp, gl.LINK_STATUS)) throw new Error(`Terrain3D props link: ${gl.getProgramInfoLog(pp)}`);
    this.propProg = pp;
    for (const n of ['uProj', 'uEye', 'uTime', 'uKind', 'uSway', 'uHeight', 'uShear', 'uFan']) this.pu[n] = gl.getUniformLocation(pp, n);
  }

  private extras: Gpu | null = null;
  private readonly propProg: WebGLProgram;
  private readonly pu: Record<string, WebGLUniformLocation | null> = {};
  private props: PropGpu[] = [];
  private propsAsked = false;
  private frames = 0;

  /**
   * Grow the coral, fans, rocks and grass on the ground (once). The coral and fans the scanner knows
   * (`coral`, `fans`: their x) stand right behind the playfield where they always were; the rest are
   * scattered over the open seabed by biome.
   */
  grow(coral: number[], fans: number[]): void {
    if (this.propsAsked) return;
    this.propsAsked = true;
    const urls = this.spec.kits.map(kitUrl).filter((u): u is string => !!u);
    void Promise.all(urls.map((u) => loadKit(u)))
      .then((parts) => {
        const kit = new Map<string, MeshData>();
        for (const part of parts) for (const [k, v] of part) kit.set(k, v);
        this.makeProps(kit, coral, fans);
      })
      .catch((e) => console.warn('The 3D terrain props could not be loaded.', e));
  }

  private makeProps(kit: Map<string, MeshData>, coral: number[], fans: number[]): void {
    const rand = mulberry32(0x7e44a1);
    const R = (a: number, b: number) => a + rand() * (b - a);
    const placed = new Map<PropName, number[][]>();
    const put = (name: PropName, x: number, d: number) => {
      const mesh = kit.get(name);
      const hr = HEIGHT[name];
      if (!mesh || !hr) return;
      if (openFloor(x, this.spec.world) < 0.6) return;
      const spec = SPECS[name];
      const H = R(hr[0], hr[1]);
      const sy = H / mesh.height;
      // Not too wide for its height (some models are low and broad): rocks up to 1.3 times as wide
      // each way, everything else 0.8.
      const reach = radius(mesh);
      const s = Math.min(sy * R(0.85, 1.2), (H * (name.startsWith('rock') ? 1.3 : 0.8)) / reach);
      const yaw = spec.facing ? R(-0.5, 0.5) : R(0, Math.PI * 2);
      const tv = 1 + (rand() - 0.5) * 2 * spec.tintVar;
      const y = floorTop(x, d, this.spec.world) + H * 0.03;
      const list = placed.get(name) ?? [];
      list.push([x, -y, -d, yaw, s, sy, s * R(0.85, 1.15), rand(), tv, tv, tv, 1]);
      placed.set(name, list);
    };
    const shallow = (x: number) => x < 5000 || (x > 6900 && x < 8340);
    const coralKinds: PropName[] = ['coral_branch', 'coral_brain', 'coral_table', 'coral_plates', 'coral_pillar', 'soft_coral'];
    for (const x of coral) put(shallow(x) ? coralKinds[Math.floor(rand() * coralKinds.length)] : rand() < 0.5 ? 'soft_coral' : 'sponge_tubes', x, R(30, 90));
    for (const x of fans) put('sea_fan', x, R(34, 100));
    const { growth, world } = this.spec;
    for (let b = 0; b < growth.length; b++) {
      const [from, step, mix] = growth[b];
      const to = b + 1 < growth.length ? growth[b + 1][0] : world.x1;
      const wsum = mix.reduce((s, [, w]) => s + w, 0);
      for (let x = Math.max(world.x0 + 40, from) + R(0, step); x < to; x += step * R(0.4, 1.6)) {
        let pick = rand() * wsum;
        let name = mix[0][0];
        for (const [n, w] of mix) {
          pick -= w;
          if (pick <= 0) {
            name = n;
            break;
          }
        }
        put(name, x, 26 + Math.pow(rand(), 1.4) * 600);
      }
    }
    const gl = this.gl;
    for (const [name, list] of placed) {
      const mesh = kit.get(name)!;
      list.sort((a, b) => a[0] - b[0]);
      const inst = gl.createBuffer()!;
      const vao = meshVao(gl, mesh.pos, mesh.norm, mesh.col, mesh.index, inst);
      const data = new Float32Array(list.length * 12);
      list.forEach((row, i) => data.set(row, i * 12));
      this.props.push({ name, vao, inst, count: mesh.index.length, height: mesh.height, xs: Float32Array.from(list, (r) => r[0]), data });
    }
  }

  private drawProps(time: number, P: Float32Array, eye: [number, number, number], x0: number, x1: number, shear: number): void {
    if (!this.props.length) return;
    const gl = this.gl;
    gl.useProgram(this.propProg);
    gl.uniform1f(this.pu.uShear, shear);
    gl.uniformMatrix4fv(this.pu.uProj, false, P);
    gl.uniform3f(this.pu.uEye, eye[0], eye[1], eye[2]);
    gl.uniform1f(this.pu.uTime, time);
    for (const p of this.props) {
      // The ones in view: a run of the sorted list.
      let lo = 0;
      let hi = p.xs.length;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (p.xs[m] < x0) lo = m + 1;
        else hi = m;
      }
      let end = lo;
      while (end < p.xs.length && p.xs[end] <= x1) end++;
      const n = end - lo;
      if (!n) continue;
      const spec = SPECS[p.name];
      gl.bindBuffer(gl.ARRAY_BUFFER, p.inst);
      gl.bufferData(gl.ARRAY_BUFFER, p.data.subarray(lo * 12, end * 12), gl.STREAM_DRAW);
      gl.uniform1f(this.pu.uKind, spec.kind);
      gl.uniform1f(this.pu.uFan, p.name === 'sea_fan' ? 1 : 0);
      gl.uniform1f(this.pu.uSway, spec.sway);
      gl.uniform1f(this.pu.uHeight, p.height);
      gl.bindVertexArray(p.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, 0, n);
    }
  }

  private upload(m: TileMesh, state: string, old?: Gpu): Gpu {
    const gl = this.gl;
    if (old) this.free(old);
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const bufs: WebGLBuffer[] = [];
    const attr = (loc: number, data: Float32Array, size: number) => {
      const b = gl.createBuffer()!;
      bufs.push(b);
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    attr(0, m.pos, 3);
    attr(1, m.norm, 3);
    attr(2, m.col, 4);
    attr(3, m.rise, 3);
    const ib = gl.createBuffer()!;
    bufs.push(ib);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, bufs, count: m.index.length, state };
  }

  private free(g: Gpu): void {
    this.gl.deleteVertexArray(g.vao);
    for (const b of g.bufs) this.gl.deleteBuffer(b);
  }

  /**
   * Draw for this frame. (cx, cy): the 2D camera's centre (with any shake) in world units; zoom:
   * CSS px per world unit; pxPerCss: the renderer's pixels per CSS pixel.
   */
  update(time: number, cx: number, cy: number, zoom: number, cssW: number, cssH: number, pxPerCss: number): void {
    const gl = this.gl;
    const viewW = cssW / zoom;
    const viewH = cssH / zoom;
    // ---- Build what's missing or out of date: everything on screen now, then the margin over a few frames ----
    const state = this.spec.state();
    const world = this.spec.world;
    const T = world.tiles;
    // Rock off the screen's edge still shows: its sides run back toward the middle of the view (a
    // point 720 back is drawn at 0.66 of its distance from the eye's line).
    const pad = 0.65;
    const want = (x0: number, x1: number, y0: number, y1: number) => ({
      i0: Math.max(T.i0, Math.floor(x0 / TILE)),
      i1: Math.min(T.i1, Math.floor(x1 / TILE)),
      j0: Math.max(T.j0, Math.floor(y0 / TILE)),
      j1: Math.min(T.j1, Math.floor(y1 / TILE)),
    });
    const now = want(cx - viewW * 0.55, cx + viewW * 0.55, cy - viewH * 0.55, cy + viewH * 0.55);
    const near = want(cx - viewW * (0.5 + pad) - 500, cx + viewW * (0.5 + pad) + 500, cy - viewH * (0.5 + pad) - 300, cy + viewH * (0.5 + pad) + 300);
    const t0 = performance.now();
    const jobs: { i: number; j: number; lip: boolean; must: boolean; d: number }[] = [];
    for (let i = near.i0; i <= near.i1; i++) {
      const must = i >= now.i0 && i <= now.i1;
      const lip = this.lips.get(i);
      if (!lip || lip.state !== state) jobs.push({ i, j: 0, lip: true, must: must && !lip, d: Math.abs((i + 0.5) * TILE - cx) });
      for (let j = near.j0; j <= near.j1; j++) {
        const t = this.tiles.get(`${i},${j}`);
        if (t && t.state === state) continue;
        const inNow = must && j >= now.j0 && j <= now.j1;
        jobs.push({ i, j, lip: false, must: inNow && !t, d: Math.hypot((i + 0.5) * TILE - cx, (j + 0.5) * TILE - cy) });
      }
    }
    jobs.sort((a, b) => Number(b.must) - Number(a.must) || a.d - b.d);
    if (++this.frames % 240 === 0) this.trim(cx);
    for (const job of jobs) {
      if (!job.must && performance.now() - t0 > 6) break;
      if (job.lip) this.lips.set(job.i, this.upload(buildLip(job.i, world), state, this.lips.get(job.i)));
      else {
        const key = `${job.i},${job.j}`;
        this.tiles.set(key, this.upload(buildTile(job.i, job.j, world), state, this.tiles.get(key)));
      }
    }

    // ---- Draw ----
    const res = Math.min(2, Math.max(0.5, pxPerCss));
    const w = Math.max(2, Math.min(3600, Math.round(cssW * res)));
    const h = Math.max(2, Math.min(2200, Math.round(cssH * res)));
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
    const v = view3d(cx, cy, zoom, cssW, cssH, tiltFor(cy, this.spec.tilt));
    const fog = this.spec.selfLit;
    gl.uniform4f(this.u.uFog, fog ? 1 : 0, fog?.[0] ?? 0, fog?.[1] ?? 0, fog?.[2] ?? 0);
    const shear = this.spec.holdSides ? holdShear(tiltFor(cy, this.spec.tilt)) : 0;
    gl.uniform1f(this.u.uHold, shear);
    gl.uniform1f(this.u.uTime, time);
    gl.uniformMatrix4fv(this.u.uProj, false, v.P);
    gl.uniform3f(this.u.uEye, v.eye[0], v.eye[1], v.eye[2]);
    // Nearest first, so the depth test throws away most of what's behind.
    for (const [i, g] of this.lips) {
      if (i < near.i0 || i > near.i1) continue;
      gl.bindVertexArray(g.vao);
      gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0);
    }
    for (let i = near.i0; i <= near.i1; i++) {
      for (let j = near.j0; j <= near.j1; j++) {
        const g = this.tiles.get(`${i},${j}`);
        if (!g) continue;
        gl.bindVertexArray(g.vao);
        gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0);
      }
    }
    if (this.spec.extras && !this.extras) this.extras = this.upload(this.spec.extras(), '');
    if (this.extras) {
      // Blended (premultiplied): a pool's rim fades into the rock under it.
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(this.extras.vao);
      gl.drawElements(gl.TRIANGLES, this.extras.count, gl.UNSIGNED_INT, 0);
      gl.disable(gl.BLEND);
    }
    const half = viewW * 0.5 * 1.55 + 200;
    this.drawProps(time, v.P, v.eye, cx - half, cx + half, shear);
    gl.bindVertexArray(null);
    if (!this.tex) {
      this.tex = new Texture({ source: new CanvasSource({ resource: this.canvas }) });
      this.sprite.texture = this.tex;
    }
    this.tex.source.update();
    this.sprite.position.set(cx - viewW / 2, cy - viewH / 2);
    this.sprite.width = viewW;
    this.sprite.height = viewH;
  }

  /** Throw away the tiles far from the camera (after a long trip), to keep memory down. */
  trim(cx: number, keep = 9000): void {
    for (const [k, g] of this.tiles) {
      const i = Number(k.split(',')[0]);
      if (Math.abs((i + 0.5) * TILE - cx) > keep) {
        this.free(g);
        this.tiles.delete(k);
      }
    }
    for (const [i, g] of this.lips) {
      if (Math.abs((i + 0.5) * TILE - cx) > keep) {
        this.free(g);
        this.lips.delete(i);
      }
    }
  }
}
