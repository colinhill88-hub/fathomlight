import { waitForNear } from '../art/artStream';
import { Sprite, Texture } from 'pixi.js';
import type { KitLook } from './diver';

/**
 * Kestrel in 3D: a zero-dependency WebGL2 renderer for the skinned
 * `src/art/kestrel/kestrel3d.glb` (built by `scripts/build_kestrel_hd.py`).
 *
 * The model is one skinned suit on a 19-bone skeleton plus a `Gear_*` mesh for
 * every unlockable piece of kit. It is drawn into an offscreen canvas that
 * becomes a Pixi sprite inside the Diver's and Walker's views, so lighting,
 * fog and bloom treat it like the 2D art.
 *
 * Animation is not stored in the file. The Diver's and Walker's existing 2D
 * rigs already work out every limb angle (swimming, breaching, digging,
 * walking, running, ladders, the grapple line, bracing, aiming), so the caller
 * passes those angles and this class bends the 3D joints to match. On the
 * ground the legs are solved to the Walker's planted feet, so the boots stay
 * put on the floor instead of sliding.
 *
 * `?kestrel3d=off` in the URL turns it off and leaves the 2D Kestrel.
 */

const glbFiles = import.meta.glob<string>('../art/kestrel/kestrel3d.glb', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

/** Offscreen canvas size in pixels (the sprite is scaled to `pose.size`). */
const CANVAS_SIZE = 512;
/** Half the orthographic view, in normalized model units. */
const ORTHO = 1.26;
/** The core model's largest extent is scaled to this many normalized units. */
const FIT = 1.48;
/** Shoulders are modelled in an A-pose; this brings the arms in to hang naturally (radians). */
const ARM_ADDUCT = 0.36;
/** Three-quarter view angles: walking/swimming, and from behind on a ladder. */
const YAW_SIDE = Math.PI * 0.28;
const YAW_CLIMB = Math.PI * 0.8;
const YAW_PRONE = Math.PI * 0.2;
const YAW_TREAD = Math.PI * 0.18;
const MAX_JOINTS = 32;

// ---------------------------------------------------------------------------
// Pose input
// ---------------------------------------------------------------------------

/**
 * One side's joint angles in radians. Swing joints follow one rule: positive
 * swings the limb backward (or bends the knee), negative swings it forward
 * (or bends the elbow). `ankle` positive points the toes down; `fin` bends the
 * fin blade the same way.
 */
export interface Kestrel3DSide {
  hip: number;
  knee: number;
  ankle: number;
  fin: number;
  shoulder: number;
  elbow: number;
  wrist: number;
  /** Optional outward shoulder abduction (radians, positive swings arm out away from ribs). */
  flare?: number;
  /** Optional shoulder axial roll/twist (radians). */
  twist?: number;
}

/** A foot to plant (Walker): ankle relative to that leg's hip in 2D units, facing right, y down. */
export interface Kestrel3DFoot {
  x: number;
  y: number;
  /** The foot's absolute pitch (Pixi radians, positive = toes down). */
  roll: number;
  /** True while it bears weight on the floor (the hips may drop to reach it). */
  planted: boolean;
}

export interface Kestrel3DPose {
  /** 'swim' (fins on), 'walk' (boots on the floor or in the air), 'climb' (seen from behind on a ladder). */
  mode: 'swim' | 'walk' | 'climb';
  /** The parent view's horizontal scale (signed; it passes through 0 while turning round). */
  face: number;
  swimFacing?: number; // continuous heading, independent of the 2D parent scale
  /** Height of the whole canvas square in parent units (sets the sprite's size). */
  size: number;
  /** Where the anchor lands in the parent view (local units). */
  x: number;
  y: number;
  /** 'hips' (Walker: x,y is the hip) or 'center' (Diver: x,y is the body's middle). */
  anchor: 'hips' | 'center';
  /** Whole-body rotation in the screen plane (Pixi radians, + clockwise when facing right). */
  body: number;
  /** Forward lean at the hips (3D), positive leans forward. */
  lean: number;
  spine: number;
  chest: number;
  /** The helmet's tilt on the collar, positive nods forward. */
  head: number;
  near: Kestrel3DSide;
  far: Kestrel3DSide;
  /** 0..1: the Rivet guard plate folded out on the near forearm. */
  guard?: number;
  /** 0..1: treading water at the surface (turns slightly toward front-3/4 so both sculling arms show). */
  treading?: number;
  /** Walker only: plant the legs on these ankle points instead of using the hip/knee angles. */
  feet?: {
    near: Kestrel3DFoot;
    far: Kestrel3DFoot;
    /** The 2D rig's standing hip height (negative, y up is negative) and ankle height. */
    standHip: number;
    ankleH: number;
    /** 0..1: how much the knees stay bent when the stride is longer than the legs reach (walking and running). */
    stride?: number;
  };
  /** Continuous clock in seconds (glow pulses). */
  time: number;
  /** Equipped kit: picks which `Gear_*` meshes are shown. */
  kit?: KitLook;
  /** Somebody is in the specimen jar. */
  jarred?: boolean;
}

/** How the Field kit looks at him: from any side, close up, with one part lit and the rest in shade. */
export interface KestrelShot {
  /** Turn about the upright axis: 0 faces the viewer, positive shows his left side, pi his back. */
  yaw: number;
  /** Half the height of the view, in normalized model units. */
  half: number;
  /** The model point in the middle of the view. */
  centre: readonly [number, number, number];
  /** The `Gear_*` tags to light ('' is Kestrel himself), or null for none. */
  lit: ReadonlySet<string> | null;
  /** 0..1: how much of the lit part shows through whatever stands in front of it. */
  ghost: number;
  /** 0..1: how far the rest has gone into shade, and the glow's pulse. */
  shade: number;
  pulse: number;
}
/** A place on the model: the joint that carries it, and the point at rest. */
export interface KestrelSpot {
  joint: JointName;
  at: readonly [number, number, number];
}

// ---------------------------------------------------------------------------
// glTF types (only what this loader reads)
// ---------------------------------------------------------------------------

interface GltfNode {
  name?: string;
  mesh?: number;
  skin?: number;
  children?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  matrix?: number[];
}

interface GltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  normalized?: boolean;
  count: number;
  type: string;
  min?: number[];
  max?: number[];
}

interface GltfJson {
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
  accessors?: GltfAccessor[];
  nodes?: GltfNode[];
  scenes?: { nodes?: number[] }[];
  scene?: number;
  skins?: { joints: number[]; inverseBindMatrices?: number }[];
  meshes?: {
    name?: string;
    primitives: {
      attributes: Record<string, number>;
      indices?: number;
      material?: number;
      mode?: number;
    }[];
  }[];
  materials?: {
    name?: string;
    emissiveFactor?: number[];
    alphaMode?: string;
    pbrMetallicRoughness?: {
      baseColorFactor?: number[];
      baseColorTexture?: { index: number };
      metallicFactor?: number;
      roughnessFactor?: number;
    };
  }[];
  textures?: { source?: number; extensions?: { EXT_texture_webp?: { source?: number } } }[];
  images?: { bufferView?: number; mimeType?: string }[];
}

interface DrawPrim {
  vao: WebGLVertexArrayObject;
  count: number;
  indexType: number;
  indexed: boolean;
  skinned: boolean;
  /** Node world matrix for meshes without a skin. */
  world: Float32Array;
  tex: WebGLTexture | null;
  baseColor: [number, number, number, number];
  emissive: [number, number, number];
  metal: number;
  rough: number;
  /** Drawn see-through after everything else (porthole and jar glass). */
  glass: boolean;
  /** Choir crystal glow: pulses with time. */
  choir: boolean;
  outline: boolean;
  gearTag: string | null;
  /** Attributes present in the file (missing ones get constants at draw time). */
  hasN: boolean;
  hasC: boolean;
  hasUV: boolean;
}

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------

const VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec4 aCol;
layout(location = 3) in vec2 aUV;
layout(location = 4) in uvec4 aJoints;
layout(location = 5) in vec4 aWeights;
uniform mat4 uJoint[${MAX_JOINTS}];
uniform mat4 uView;
uniform mat4 uProj;
uniform float uOutline;
uniform float uPx;
uniform float uPosScale;
out vec3 vN;
out vec4 vCol;
out vec2 vUV;
void main() {
  vec3 pos = aPos * uPosScale;
  mat4 S = aWeights.x * uJoint[aJoints.x] + aWeights.y * uJoint[aJoints.y]
         + aWeights.z * uJoint[aJoints.z] + aWeights.w * uJoint[aJoints.w];
  vec4 vp = uView * (S * vec4(pos, 1.0));
  vec3 vn = normalize(mat3(uView) * (mat3(S) * aNorm));
  vec4 cp = uProj * vp;
  if (uOutline > 0.0) {
    // Inverted hull, a constant width in pixels whatever the zoom.
    vec2 d = vn.xy;
    float l = length(d);
    cp.xy += (l > 1e-4 ? d / l : vec2(0.0)) * uOutline * uPx * cp.w;
    cp.z += 0.004 * cp.w;
  }
  gl_Position = cp;
  vN = vn;
  vCol = aCol;
  vUV = aUV;
}
`;

const FRAG = `#version 300 es
precision highp float;
in vec3 vN;
in vec4 vCol;
in vec2 vUV;
uniform sampler2D uTex;
uniform float uHasTex;
uniform vec4 uBase;
uniform vec3 uEmit;
uniform float uMetal;
uniform float uRough;
uniform float uMode; // 0 lit, 1 outline, 2 glass
uniform float uShade; // 0..1: in the shade while another part is lit (Field kit)
out vec4 fragColor;

vec3 toSrgb(vec3 c) {
  c = max(c, 0.0);
  // A gentle shoulder so bright highlights roll off instead of clipping.
  c = c / (1.0 + c * 0.18) * 1.18;
  return pow(c, vec3(1.0 / 2.2));
}

void main() {
  vec3 alb = vCol.rgb * uBase.rgb;
  if (uHasTex > 0.5) alb *= pow(texture(uTex, vUV).rgb, vec3(2.2));
  if (uMode > 0.5 && uMode < 1.5) {
    // Ink line: a deep, slightly coloured shade of what it outlines.
    fragColor = vec4(toSrgb((alb * 0.10 + vec3(0.006, 0.014, 0.016)) * (1.0 - 0.5 * uShade)), 1.0);
    return;
  }
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = vec3(0.0, 0.0, 1.0);
  float ndv = max(dot(N, V), 0.0);

  // Key (warm, high front right), fill (cool, left), rim (behind), sea hemisphere.
  vec3 Lk = normalize(vec3(0.48, 0.72, 0.50));
  vec3 Ck = vec3(1.00, 0.92, 0.78) * 2.1;
  vec3 Lf = normalize(vec3(-0.75, 0.10, 0.45));
  vec3 Cf = vec3(0.30, 0.50, 0.54) * 0.55;
  vec3 Lr = normalize(vec3(-0.30, 0.45, -0.85));
  vec3 Cr = vec3(0.78, 0.90, 0.86);
  vec3 hemi = mix(vec3(0.035, 0.080, 0.090), vec3(0.26, 0.33, 0.33), N.y * 0.5 + 0.5);

  float ndl = dot(N, Lk);
  // Painterly two-step light: soft terminator, a lifted shadow tone.
  float wrap = clamp((ndl + 0.30) / 1.30, 0.0, 1.0);
  float toon = smoothstep(0.08, 0.40, wrap) * 0.62 + smoothstep(0.50, 0.82, wrap) * 0.38;
  float fill = max(dot(N, Lf), 0.0);

  float rough = clamp(uRough, 0.05, 1.0);
  float a2 = rough * rough * rough * rough;
  vec3 H = normalize(Lk + V);
  float ndh = max(dot(N, H), 0.0);
  float dn = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159 * dn * dn);
  vec3 F0 = mix(vec3(0.04), alb, uMetal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - ndv, 5.0);
  vec3 spec = F * min(D, 24.0) * 0.20 * Ck * smoothstep(0.0, 0.25, ndl);

  // A simple studio sea: dark below, bright water above, a warm strip light overhead.
  vec3 R = reflect(-V, N);
  vec3 env = mix(vec3(0.03, 0.07, 0.08), vec3(0.42, 0.52, 0.50), smoothstep(-0.35, 0.55, R.y));
  env += vec3(1.0, 0.90, 0.70) * smoothstep(0.62, 0.92, R.y) * (1.0 - rough) * 1.6;
  env += vec3(0.85, 0.80, 0.70) * smoothstep(0.75, 0.97, R.x) * (1.0 - rough) * 0.7;
  env = mix(env, vec3(0.16, 0.22, 0.23), rough * rough);
  vec3 refl = env * F * mix(0.30, 1.0, uMetal);

  vec3 diffuse = alb * (Ck * toon * 0.50 + Cf * fill + hemi) * (1.0 - uMetal * 0.82);
  vec3 col = diffuse + spec + refl + uEmit;
  float rim = pow(1.0 - ndv, 3.0) * smoothstep(-0.2, 0.6, dot(N, Lr));
  col += Cr * rim * (0.16 + 0.22 * (1.0 - rough)) * (0.5 + 0.5 * vCol.a);

  col = mix(col, dot(col, vec3(0.30, 0.55, 0.15)) * vec3(0.16, 0.24, 0.27) + vec3(0.004, 0.010, 0.013), uShade);

  if (uMode > 1.5) {
    // Glass: mostly reflection, a faint tint, more opaque at grazing angles.
    float alpha = clamp(0.22 + 0.6 * pow(1.0 - ndv, 2.0) + max(spec.r, 0.0) * 0.5, 0.0, 0.92);
    fragColor = vec4(toSrgb(col) * alpha, alpha);
    return;
  }
  fragColor = vec4(toSrgb(col), 1.0);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`Kestrel3D shader error: ${info}`);
  }
  return s;
}

function linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram()!;
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error(`Kestrel3D link error: ${info}`);
  }
  return p;
}

// ---------------------------------------------------------------------------
// Column-major 4x4 matrix helpers (zero dependencies)
// ---------------------------------------------------------------------------

type M4 = Float32Array;

function ident(): M4 {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

function mul(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

function rotX(a: number): M4 {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
}

function rotY(a: number): M4 {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}

function rotZ(a: number): M4 {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

function translate(x: number, y: number, z: number): M4 {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
}

function scale3(x: number, y: number, z: number): M4 {
  return new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
}

function ortho(h: number, n: number, f: number): M4 {
  const o = new Float32Array(16);
  o[0] = 1 / h;
  o[5] = 1 / h;
  o[10] = -2 / (f - n);
  o[14] = -(f + n) / (f - n);
  o[15] = 1;
  return o;
}

function fromTRS(t?: number[], r?: number[], s?: number[]): M4 {
  const tx = t?.[0] ?? 0, ty = t?.[1] ?? 0, tz = t?.[2] ?? 0;
  const x = r?.[0] ?? 0, y = r?.[1] ?? 0, z = r?.[2] ?? 0, w = r?.[3] ?? 1;
  const sx = s?.[0] ?? 1, sy = s?.[1] ?? 1, sz = s?.[2] ?? 1;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return new Float32Array([
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ]);
}

function apply(m: M4, x: number, y: number, z: number): [number, number, number] {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

/** Rotation R about the point p: T(p) R T(-p). */
function about(p: [number, number, number], R: M4): M4 {
  return mul(translate(p[0], p[1], p[2]), mul(R, translate(-p[0], -p[1], -p[2])));
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

// ---------------------------------------------------------------------------
// Kit
// ---------------------------------------------------------------------------

/** Whether a `Gear_*` mesh is shown for the current kit and mode. */
function isGearVisible(tag: string | null, kit: KitLook | undefined, mode: Kestrel3DPose['mode'], jarred: boolean): boolean {
  if (!tag) return true;
  if (tag === 'Gear_Fins') return mode === 'swim';
  if (!kit) return tag === 'Gear_Tank1' || tag === 'Gear_Tank2';
  switch (tag) {
    case 'Gear_Tank0': return kit.tanks <= 0;
    case 'Gear_Tank1': return kit.tanks >= 1;
    case 'Gear_Tank2': return kit.tanks >= 2;
    case 'Gear_Tank3': return kit.tanks >= 3;
    case 'Gear_Tank4': return kit.tanks >= 4;
    case 'Gear_Spear': return !!kit.spear;
    case 'Gear_Jar': return !!kit.jar;
    case 'Gear_JarPet': return !!kit.jar && jarred;
    case 'Gear_Cutter': return !!kit.cutter;
    case 'Gear_Sonar': return !!kit.sonar;
    case 'Gear_Lamp': return !kit.light;
    case 'Gear_Light': return !!kit.light;
    case 'Gear_Satchel': return !!kit.satchel;
    case 'Gear_Flare': return !!kit.flare;
    case 'Gear_Thruster1': return kit.thruster === 1;
    case 'Gear_Thruster2': return kit.thruster >= 2;
    case 'Gear_Dash': return !!kit.dash && kit.thruster > 0;
    case 'Gear_PSuit1': return kit.psuit === 1;
    case 'Gear_PSuit2': return kit.psuit >= 2;
    case 'Gear_Resonator': return !!kit.resonator;
    case 'Gear_Cowl': return !!kit.cowl;
    case 'Gear_Visor': return !!kit.visor;
    case 'Gear_Dart': return !!kit.dart;
    case 'Gear_Net1': return !!kit.rivet && !kit.rivet2;
    case 'Gear_Net2': return !!kit.rivet2;
    case 'Gear_Guard': return !!kit.rivet || !!kit.rivet2;
    // Mag-boots stay on under the strapped-on fins, so the upgrade shows in every pose.
    case 'Gear_Boots': return !!kit.boots;
    default: return true;
  }
}

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

const JOINT_NAMES = [
  'Hips', 'Spine', 'Chest', 'Head',
  'ArmL', 'ForeL', 'HandL', 'ArmR', 'ForeR', 'HandR',
  'LegL', 'ShinL', 'FootL', 'FinL', 'LegR', 'ShinR', 'FootR', 'FinR', 'GuardL',
] as const;
type JointName = (typeof JOINT_NAMES)[number];

interface Joint {
  name: string;
  parent: number;
  /** Rest head position in model space. */
  p: [number, number, number];
  /** G_rest * inverse bind matrix (identity for a file exported in rest pose). */
  bind: M4;
}

/** 2D leg geometry in the side plane (z forward, y up), for the foot solver. */
interface LegGeo {
  hip: [number, number, number];
  l1: number;
  l2: number;
  /** Rest directions of thigh and shin: forward angle from straight down. */
  a1: number;
  a2: number;
}

/**
 * The GL side of Kestrel: one context and one copy of the model for every instance
 * (diver, both walkers, the Field kit). Browsers allow about 16 live contexts.
 */
class KestrelRig {
  private static one: KestrelRig | null = null;
  static get(): KestrelRig {
    return (KestrelRig.one ??= new KestrelRig());
  }

  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext | null;
  prog: WebGLProgram | null = null;
  loc: Record<string, WebGLUniformLocation | null> = {};
  prims: DrawPrim[] = [];
  joints: Joint[] = [];
  byName = new Map<string, number>();
  legs: { L: LegGeo; R: LegGeo } | null = null;
  center: [number, number, number] = [0, 0, 0];
  normScale = 1;
  /** What stored positions are fractions of (the build packs them into 16 bits; the skin matrices carry the scale). */
  posScale = 1;
  floorY = 0;
  ready = false;

  /** The drawing surface is shared too: the Field kit's portrait asks for a bigger one than the game does. */
  resize(side: number): void {
    if (this.canvas.width !== side) this.canvas.width = this.canvas.height = side;
  }

  private constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = CANVAS_SIZE;
    this.canvas.height = CANVAS_SIZE;
    this.gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true });

    const url = Object.values(glbFiles)[0];
    if (url && this.gl && Kestrel3D.hasModel()) {
      // He is on screen from the first moment, so the title waits for him too.
      waitForNear(this.loadGlb(url), 30);
    }
  }

  private async loadGlb(url: string): Promise<void> {
    const gl = this.gl;
    if (!gl) return;
    try {
      const res = await fetch(url);
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      const dv = new DataView(buf);
      if (dv.getUint32(0, true) !== 0x46546c67) return; // 'glTF'
      let offset = 12;
      let json: GltfJson | null = null;
      let bin: Uint8Array | null = null;
      while (offset + 8 <= buf.byteLength) {
        const len = dv.getUint32(offset, true);
        const type = dv.getUint32(offset + 4, true);
        offset += 8;
        if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, offset, len))) as GltfJson;
        else if (type === 0x004e4942) bin = new Uint8Array(buf, offset, len);
        offset += len;
      }
      if (!json || !bin || !json.meshes?.length || !json.nodes?.length) return;
      const J = json;
      const B = bin;
      const nodes = J.nodes!;

      this.prog = linkProgram(gl, VERT, FRAG);
      for (const u of ['uJoint', 'uView', 'uProj', 'uOutline', 'uPx', 'uTex', 'uHasTex', 'uBase', 'uEmit', 'uMetal', 'uRough', 'uMode', 'uShade', 'uPosScale']) {
        this.loc[u] = gl.getUniformLocation(this.prog, u);
      }

      // Images (the face is a WEBP inside the file).
      const glTextures: (WebGLTexture | null)[] = [];
      for (const img of J.images ?? []) {
        if (img.bufferView === undefined) {
          glTextures.push(null);
          continue;
        }
        const bv = J.bufferViews![img.bufferView];
        const slice = B.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
        const bmp = await createImageBitmap(new Blob([slice as BlobPart], { type: img.mimeType ?? 'image/png' }));
        const t = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
        gl.generateMipmap(gl.TEXTURE_2D);
        bmp.close();
        glTextures.push(t);
      }

      // World rest matrices and parents for every node.
      const parent = new Array<number>(nodes.length).fill(-1);
      nodes.forEach((n, i) => (n.children ?? []).forEach((c) => (parent[c] = i)));
      const world: M4[] = new Array(nodes.length);
      const worldOf = (i: number): M4 => {
        if (world[i]) return world[i];
        const n = nodes[i];
        const local = n.matrix ? new Float32Array(n.matrix) : fromTRS(n.translation, n.rotation, n.scale);
        world[i] = parent[i] >= 0 ? mul(worldOf(parent[i]), local) : local;
        return world[i];
      };
      nodes.forEach((_, i) => worldOf(i));

      // The skeleton (first skin).
      const skin = J.skins?.[0];
      const jointOfNode = new Map<number, number>();
      if (skin) {
        const ibm = skin.inverseBindMatrices !== undefined ? this.readFloats(J, B, skin.inverseBindMatrices) : null;
        skin.joints.forEach((ni, k) => jointOfNode.set(ni, k));
        this.joints = skin.joints.map((ni, k) => {
          const w = world[ni];
          const inv = ibm ? ibm.slice(k * 16, k * 16 + 16) : ident();
          let pj = parent[ni];
          while (pj >= 0 && !jointOfNode.has(pj)) pj = parent[pj];
          return {
            name: nodes[ni].name ?? `J${k}`,
            parent: pj >= 0 ? jointOfNode.get(pj)! : -1,
            p: [w[12], w[13], w[14]],
            bind: mul(w, inv),
          };
        });
        this.joints.forEach((j, k) => this.byName.set(j.name, k));
        const b0 = this.joints[0]?.bind;
        if (b0) this.posScale = Math.hypot(b0[0], b0[1], b0[2]) || 1;
        for (const j of this.joints) for (let k = 0; k < 12; k++) j.bind[k] /= this.posScale;
      }
      if (this.joints.length >= MAX_JOINTS) throw new Error('Kestrel3D: too many joints');
      const legGeo = (side: 'L' | 'R'): LegGeo | null => {
        const h = this.byName.get('Leg' + side), k = this.byName.get('Shin' + side), a = this.byName.get('Foot' + side);
        if (h === undefined || k === undefined || a === undefined) return null;
        const H = this.joints[h].p, K = this.joints[k].p, A = this.joints[a].p;
        return {
          hip: H,
          l1: Math.hypot(K[1] - H[1], K[2] - H[2]),
          l2: Math.hypot(A[1] - K[1], A[2] - K[2]),
          a1: Math.atan2(K[2] - H[2], H[1] - K[1]),
          a2: Math.atan2(A[2] - K[2], K[1] - A[1]),
        };
      };
      const gL = legGeo('L'), gR = legGeo('R');
      this.legs = gL && gR ? { L: gL, R: gR } : null;

      // One vertex buffer holds the whole binary chunk; attributes point into it.
      const vbo = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, B, gl.STATIC_DRAW);

      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      const scene = J.scenes?.[J.scene ?? 0];
      const roots = scene?.nodes ?? nodes.map((_, i) => i).filter((i) => parent[i] < 0);
      const visit = (i: number, tag: string | null) => {
        const n = nodes[i];
        const gearTag = n.name?.startsWith('Gear_') ? n.name : tag;
        if (n.mesh !== undefined) {
          const skinned = n.skin !== undefined && this.joints.length > 0;
          for (const prim of J.meshes![n.mesh].primitives) {
            if ((prim.mode ?? 4) !== 4 || prim.attributes.POSITION === undefined) continue;
            const pa = J.accessors![prim.attributes.POSITION];
            if (!gearTag && pa.min && pa.max) {
              const s = (pa.normalized ? 1 / 32767 : 1) * this.posScale;
              const w = skinned ? scale3(s, s, s) : world[i];
              for (const cx of [pa.min[0], pa.max[0]]) for (const cy of [pa.min[1], pa.max[1]]) for (const cz of [pa.min[2], pa.max[2]]) {
                const [x, y, z] = apply(w, cx, cy, cz);
                minX = Math.min(minX, x); maxX = Math.max(maxX, x);
                minY = Math.min(minY, y); maxY = Math.max(maxY, y);
                minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
              }
            }
            this.prims.push(this.buildPrim(gl, J, B, vbo, prim, skinned, world[i], gearTag, glTextures));
          }
        }
        for (const c of n.children ?? []) visit(c, gearTag);
      };
      for (const r of roots) visit(r, null);
      if (!Number.isFinite(minX)) return;

      this.center = [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5];
      this.normScale = FIT / Math.max(0.001, maxX - minX, maxY - minY, maxZ - minZ);
      this.floorY = minY;
      this.ready = this.prims.length > 0;
    } catch (err) {
      console.warn('Kestrel3D could not load kestrel3d.glb; staying on 2D Kestrel.', err);
    }
  }

  private readFloats(json: GltfJson, bin: Uint8Array, idx: number): Float32Array {
    const acc = json.accessors![idx];
    const bv = json.bufferViews![acc.bufferView!];
    const n = acc.count * ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[acc.type] ?? 1);
    const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const out = new Float32Array(n);
    const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    for (let i = 0; i < n; i++) out[i] = dv.getFloat32(start + i * 4, true);
    return out;
  }

  private buildPrim(
    gl: WebGL2RenderingContext, J: GltfJson, B: Uint8Array, vbo: WebGLBuffer,
    prim: NonNullable<GltfJson['meshes']>[number]['primitives'][number],
    skinned: boolean, world: M4, gearTag: string | null, textures: (WebGLTexture | null)[],
  ): DrawPrim {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const comps = (t: string) => ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[t] ?? 1);
    const bind = (loc: number, attr: string, integer = false): boolean => {
      const idx = prim.attributes[attr];
      if (idx === undefined) return false;
      const acc = J.accessors![idx];
      if (acc.bufferView === undefined) return false;
      const bv = J.bufferViews![acc.bufferView];
      const off = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
      gl.enableVertexAttribArray(loc);
      if (integer) gl.vertexAttribIPointer(loc, comps(acc.type), acc.componentType, bv.byteStride ?? 0, off);
      else gl.vertexAttribPointer(loc, comps(acc.type), acc.componentType, acc.normalized ?? false, bv.byteStride ?? 0, off);
      return true;
    };
    bind(0, 'POSITION');
    const hasN = bind(1, 'NORMAL');
    const hasC = bind(2, 'COLOR_0');
    const hasUV = bind(3, 'TEXCOORD_0');
    const hasSkin = skinned && bind(4, 'JOINTS_0', true) && bind(5, 'WEIGHTS_0');

    let indexed = false;
    let count = J.accessors![prim.attributes.POSITION].count;
    let indexType: number = gl.UNSIGNED_SHORT;
    if (prim.indices !== undefined) {
      const acc = J.accessors![prim.indices];
      const bv = J.bufferViews![acc.bufferView!];
      const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
      const bpe = acc.componentType === 5125 ? 4 : acc.componentType === 5123 ? 2 : 1;
      const ib = gl.createBuffer()!;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, B.slice(start, start + acc.count * bpe), gl.STATIC_DRAW);
      indexed = true;
      count = acc.count;
      indexType = bpe === 4 ? gl.UNSIGNED_INT : bpe === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_BYTE;
    }
    gl.bindVertexArray(null);

    const mat = prim.material !== undefined ? J.materials?.[prim.material] : undefined;
    const pbr = mat?.pbrMetallicRoughness;
    const bf = pbr?.baseColorFactor ?? [1, 1, 1, 1];
    const ef = mat?.emissiveFactor ?? [0, 0, 0];
    const texIdx = pbr?.baseColorTexture?.index;
    // A WEBP image is named by the EXT_texture_webp extension (source may be absent).
    const texDef = texIdx !== undefined ? J.textures?.[texIdx] : undefined;
    const imgIdx = texDef?.source ?? texDef?.extensions?.EXT_texture_webp?.source;
    const name = (mat?.name ?? '').toLowerCase();
    const glass = name.endsWith('glass') || mat?.alphaMode === 'BLEND';
    return {
      vao,
      count,
      indexType,
      indexed,
      skinned: hasSkin,
      world,
      tex: imgIdx !== undefined ? (textures[imgIdx] ?? null) : null,
      baseColor: [bf[0] ?? 1, bf[1] ?? 1, bf[2] ?? 1, bf[3] ?? 1],
      emissive: [ef[0] ?? 0, ef[1] ?? 0, ef[2] ?? 0],
      metal: pbr?.metallicFactor ?? 1,
      rough: pbr?.roughnessFactor ?? 1,
      glass,
      choir: name.endsWith('choir'),
      outline: !glass && !/(?:glint|face|trim|hair)$/.test(name),
      gearTag,
      hasN,
      hasC,
      hasUV,
    };
  }
}

export class Kestrel3D {
  readonly sprite: Sprite;
  /** This instance's own copy of its last frame: the shared GL canvas is drawn over by the next one. */
  private readonly canvas: HTMLCanvasElement;
  private readonly out: CanvasRenderingContext2D;
  private readonly rig = KestrelRig.get();
  private readonly tex: Texture;
  private yawMag = YAW_SIDE;
  private drop = 0;
  /** 0..1 per leg: in the air (1) or on the floor (0), eased. */
  private readonly swing = { L: 0, R: 0 };
  private readonly jointBuf = new Float32Array(MAX_JOINTS * 16);
  private static debugCount = 0;

  private get joints(): Joint[] { return this.rig.joints; }
  private get byName(): Map<string, number> { return this.rig.byName; }
  private get legs(): { L: LegGeo; R: LegGeo } | null { return this.rig.legs; }
  private get center(): [number, number, number] { return this.rig.center; }
  private get loc(): Record<string, WebGLUniformLocation | null> { return this.rig.loc; }

  get ready(): boolean {
    return this.rig.ready;
  }

  /** True if a bundled `kestrel3d.glb` exists and isn't disabled by `?kestrel3d=off`. */
  static hasModel(): boolean {
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('kestrel3d') === 'off') return false;
    return Object.keys(glbFiles).length > 0;
  }

  /** The model can be drawn on this device (there is a file for it, and WebGL2). */
  static usable(): boolean {
    return Kestrel3D.hasModel() && !!KestrelRig.get().gl;
  }

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = CANVAS_SIZE;
    this.canvas.height = CANVAS_SIZE;
    this.out = this.canvas.getContext('2d')!;
    this.tex = Texture.from(this.canvas);
    // He is drawn at 512 and shown at about a quarter of that: without smaller copies his kit turns to grain.
    // The nearest copy only: a blend of two is so soft that his boots melt into a dark room.
    this.tex.source.autoGenerateMipmaps = true;
    this.tex.source.mipmapFilter = 'nearest';
    this.sprite = new Sprite(this.tex);
    this.sprite.anchor.set(0.5, 0.5);
    this.sprite.visible = false;
    // ?kestrel3d=debug also pins the raw 3D canvas to the page, full size, for checking detail.
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('kestrel3d') === 'debug') {
      this.canvas.style.cssText = `position:fixed;top:0;left:${Kestrel3D.debugCount++ * CANVAS_SIZE}px;width:${CANVAS_SIZE}px;`
        + `height:${CANVAS_SIZE}px;background:#1d4652;z-index:9;pointer-events:none`;
      document.body.appendChild(this.canvas);
    }
  }

  // -------------------------------------------------------------------------
  // Posing
  // -------------------------------------------------------------------------

  /** Per-joint skinning matrices for this pose (model space). Returns the extra hip drop (model units). */
  private poseJoints(pose: Kestrel3DPose, k2d: number, sinYaw: number, dt: number): number {
    const n = this.joints.length;
    const rot: M4[] = new Array(n);
    for (let i = 0; i < n; i++) rot[i] = ident();
    const at = (name: JointName, R: M4) => {
      const i = this.byName.get(name);
      if (i !== undefined) rot[i] = R;
    };
    const ad = ARM_ADDUCT;
    // Arm joints bend in the plane the arm hangs in once it is brought in from the A-pose.
    const armBend = (side: 1 | -1, a: number) => mul(rotZ(-side * ad), mul(rotX(a), rotZ(side * ad)));

    at('Hips', rotX(pose.lean));
    at('Spine', rotX(pose.spine));
    at('Chest', rotX(pose.chest));
    at('Head', rotX(pose.head));

    const sides: [Kestrel3DSide, 'L' | 'R', 1 | -1][] = [[pose.near, 'L', 1], [pose.far, 'R', -1]];
    // Legs: angles straight from the caller, or solved to planted feet.
    const legAngles = { L: { hip: pose.near.hip, knee: pose.near.knee, ankle: pose.near.ankle }, R: { hip: pose.far.hip, knee: pose.far.knee, ankle: pose.far.ankle } };
    let dropT = 0;
    if (pose.feet && this.legs) {
      const f = pose.feet;
      const geo = this.legs;
      const hipToAnkle3 = geo.L.l1 + geo.L.l2;
      const hipToAnkle2 = Math.max(1, -f.standHip - f.ankleH);
      const rho = (hipToAnkle3 * k2d) / hipToAnkle2;
      const fsh = Math.abs(pose.face) / Math.max(0.3, sinYaw);
      const targets = ([['L', f.near], ['R', f.far]] as const).map(([s, ft]) => ({
        s,
        ft,
        z: (ft.x * fsh) / k2d,
        y: -(ft.y * rho) / k2d,
      }));
      for (const t of targets) {
        if (!t.ft.planted) continue;
        const g = geo[t.s];
        const R = (g.l1 + g.l2) * 0.998;
        const need = -t.y - Math.sqrt(Math.max(0, R * R - t.z * t.z));
        dropT = Math.max(dropT, need);
      }
      dropT = clamp(dropT, 0, 0.09);
      this.drop += (dropT - this.drop) * Math.min(1, dt * 22);
      for (const t of targets) {
        const g = geo[t.s];
        const ty = t.y + this.drop;
        const full = g.l1 + g.l2;
        let d = clamp(Math.hypot(t.z, ty), Math.abs(g.l1 - g.l2) + 1e-4, full - 1e-4);
        // The stride is longer than these legs reach. Ease the leg out instead of locking the knee
        // straight: well bent while it swings, nearly full length while it pushes off the floor.
        this.swing[t.s] += ((t.ft.planted ? 0 : 1) - this.swing[t.s]) * Math.min(1, dt * 20);
        const sw = this.swing[t.s];
        const r = Math.hypot(t.z, ty) / full;
        const from = 0.9 - 0.12 * sw, to = 0.985 - 0.035 * sw;
        if (r > from) d += (full * (to - (to - from) * Math.exp(-(r - from) / (to - from))) - d) * (f.stride ?? 0);
        const beta = Math.atan2(t.z, -ty);
        const cosA = clamp((g.l1 * g.l1 + d * d - g.l2 * g.l2) / (2 * g.l1 * d), -1, 1);
        const a1 = beta + Math.acos(cosA); // knee forward
        const kz = Math.sin(a1) * g.l1, ky = -Math.cos(a1) * g.l1;
        const a2 = Math.atan2(t.z - kz, -(ty - ky));
        const thighW = -(a1 - g.a1);
        const shinW = -(a2 - g.a2);
        legAngles[t.s] = { hip: thighW - pose.lean, knee: shinW - thighW, ankle: t.ft.roll - shinW };
      }
    } else {
      this.drop += (0 - this.drop) * Math.min(1, dt * 22);
    }

    for (const [s, n2, sign] of sides) {
      const la = legAngles[n2];
      at(`Leg${n2}` as JointName, rotX(la.hip));
      at(`Shin${n2}` as JointName, rotX(la.knee));
      at(`Foot${n2}` as JointName, rotX(la.ankle));
      at(`Fin${n2}` as JointName, rotX(s.fin));
      const flare = s.flare ?? 0;
      const twist = s.twist ?? 0;
      at(`Arm${n2}` as JointName, mul(rotY(-sign * twist), mul(rotX(s.shoulder), rotZ(sign * (ad - flare)))));
      at(`Fore${n2}` as JointName, armBend(sign, s.elbow));
      at(`Hand${n2}` as JointName, armBend(sign, s.wrist));
    }
    // The guard plate stands upright in front of the forearm, unfolding as it comes up.
    const g = clamp(pose.guard ?? 0, 0, 1);
    const foreW = pose.lean + pose.spine + pose.chest + pose.near.shoulder + pose.near.elbow;
    const gi = this.byName.get('GuardL');
    if (gi !== undefined) {
      const sc = 0.55 + 0.45 * g;
      rot[gi] = mul(armBend(1, -foreW * g), scale3(sc, sc, sc));
    }

    // Deltas down the chain: D_j = D_parent * T(p_j) R_j T(-p_j); skin = D_j * bind_j.
    const delta: M4[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const j = this.joints[i];
      const local = about(j.p, rot[i]);
      delta[i] = j.parent >= 0 ? mul(delta[j.parent], local) : local;
      this.jointBuf.set(mul(delta[i], j.bind), i * 16);
    }
    return this.drop;
  }

  /** Model point after the pose (for anchoring). */
  private posedPoint(name: JointName): [number, number, number] {
    const i = this.byName.get(name);
    if (i === undefined) return this.center;
    const j = this.joints[i];
    const m = this.jointBuf.subarray(i * 16, i * 16 + 16) as M4;
    // jointBuf = delta * bind; bind maps rest-model to rest-model, so apply to the rest point.
    return apply(m, j.p[0], j.p[1], j.p[2]);
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------

  /** Where the near hand was drawn, in the parent view's space (ropes and the net leave from it). */
  readonly nearHand = { x: 0, y: 0 };

  /** Pose, draw into the canvas and place the sprite in the parent view. */
  render(dt: number, pose: Kestrel3DPose): void {
    const { gl, prog, normScale, floorY } = this.rig;
    if (!this.ready || !gl || !prog) return;
    this.rig.resize(CANVAS_SIZE);

    // Three-quarter view; it eases toward facing the camera as the parent turns round.
    // Lying flat to swim, he rolls further toward the camera so the face in the porthole shows.
    const prone = pose.mode === 'swim' ? Math.abs(Math.sin(pose.body)) : 0;
    const tread = pose.treading ?? 0;
    const swimYaw = YAW_SIDE + (YAW_PRONE - YAW_SIDE) * prone;
    const yawT = pose.mode === 'climb' ? YAW_CLIMB : swimYaw + (YAW_TREAD - swimYaw) * tread;
    this.yawMag += (yawT - this.yawMag) * Math.min(1, dt * 7);
    const af = clamp((Math.abs(pose.face) - 0.06) / 0.94, 0, 1);
    const yaw = this.yawMag * (af * (2 - af));
    const heading = pose.swimFacing;
    const mirror = heading === undefined && pose.face < 0;

    // 2D units per model unit at this sprite size.
    const sprScale = pose.size / CANVAS_SIZE;
    const k2d = sprScale * (CANVAS_SIZE / (2 * ORTHO)) * normScale;
    const drop = this.poseJoints(pose, k2d, Math.abs(Math.sin(yaw)), dt);

    const c = this.center;
    const N = mul(scale3(normScale, normScale, normScale), translate(-c[0], -c[1], -c[2]));
    // Turn the whole prone swimmer through camera space. Counter-rotate the
    // local frame so upright treading keeps the visor facing the camera.
    let view: M4;
    if (heading !== undefined) {
      const turn = (1 - heading) * Math.PI * 0.5;
      view = mul(rotY(-turn), mul(rotZ(-pose.body), mul(rotY(turn + heading * this.yawMag), N)));
    } else {
      view = mul(scale3(mirror ? -1 : 1, 1, 1), mul(rotZ(-pose.body), mul(rotY(yaw), N)));
    }
    this.begin(gl, prog, view, ortho(ORTHO, -4, 4), CANVAS_SIZE, mirror);
    this.drawPasses(gl, this.worn(pose), 2.2 * (CANVAS_SIZE / 512) * clamp(186 / Math.max(60, pose.size), 0.8, 1.6), this.pulse(pose));
    gl.bindVertexArray(null);
    gl.frontFace(gl.CCW);
    // Copy now, while the drawing buffer still holds this frame.
    this.out.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    this.out.drawImage(this.rig.canvas, 0, 0);
    this.tex.source.update();

    // Place the sprite: undo the parent's turn squash (the 3D turn shows it instead),
    // then put the anchor point where the caller asked.
    const fx = Math.abs(pose.face) < 0.05 ? 0.05 * (pose.face < 0 ? -1 : 1) : pose.face;
    this.sprite.scale.set(sprScale / fx, sprScale);
    let ax = 0, ay = 0;
    if (pose.anchor === 'hips') {
      const hp = this.posedPoint('Hips');
      const [vx, vy] = apply(view, hp[0], hp[1], hp[2]);
      ax = (vx / ORTHO) * (CANVAS_SIZE / 2);
      ay = -(vy / ORTHO) * (CANVAS_SIZE / 2);
    }
    let y = pose.y;
    if (pose.anchor === 'hips' && pose.feet && this.legs) {
      // The 3D legs are shorter than the 2D rig's: scale the hip height to them, then any extra drop.
      const f = pose.feet;
      const hipH3 = (this.legs.L.hip[1] - floorY) * k2d;
      const rho = ((this.legs.L.l1 + this.legs.L.l2) * k2d) / Math.max(1, -f.standHip - f.ankleH);
      y = -hipH3 + (pose.y - f.standHip) * rho + drop * k2d;
    }
    this.sprite.position.set(pose.x - ax * this.sprite.scale.x, y - ay * this.sprite.scale.y);
    const hd = this.posedPoint('HandL');
    const [hx, hy] = apply(view, hd[0], hd[1], hd[2]);
    this.nearHand.x = this.sprite.x + (hx / ORTHO) * (CANVAS_SIZE / 2) * this.sprite.scale.x;
    this.nearHand.y = this.sprite.y - (hy / ORTHO) * (CANVAS_SIZE / 2) * this.sprite.scale.y;
  }

  private worn(pose: Kestrel3DPose): DrawPrim[] {
    return this.rig.prims.filter((p) => isGearVisible(p.gearTag, pose.kit, pose.mode, !!pose.jarred));
  }
  private pulse(pose: Kestrel3DPose): number {
    return 0.75 + 0.25 * Math.sin(pose.time * 2.3);
  }

  /** A clean picture, and the state every pass starts from. */
  private begin(gl: WebGL2RenderingContext, prog: WebGLProgram, view: M4, proj: M4, side: number, mirror: boolean): void {
    gl.viewport(0, 0, side, side);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.frontFace(mirror ? gl.CW : gl.CCW);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.useProgram(prog);
    const L = this.loc;
    gl.uniformMatrix4fv(L.uView, false, view);
    gl.uniformMatrix4fv(L.uProj, false, proj);
    gl.uniform1f(L.uPx, 2 / side);
    gl.uniform1i(L.uTex, 0);
    gl.uniform1f(L.uShade, 0);
    gl.uniform1f(L.uPosScale, this.rig.posScale);
  }

  private drawPasses(gl: WebGL2RenderingContext, visible: DrawPrim[], ink: number, pulse: number): void {
    const L = this.loc;
    // Pass 1: ink outline (back faces pushed out).
    gl.cullFace(gl.FRONT);
    gl.uniform1f(L.uMode, 1);
    gl.uniform1f(L.uOutline, ink);
    this.drawPrims(gl, visible.filter((p) => p.outline), pulse);

    // Pass 2: lit surfaces.
    gl.cullFace(gl.BACK);
    gl.uniform1f(L.uOutline, 0);
    gl.uniform1f(L.uMode, 0);
    this.drawPrims(gl, visible.filter((p) => !p.glass), pulse);

    // Pass 3: glass, see-through, on top.
    const glass = visible.filter((p) => p.glass);
    if (glass.length) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.uniform1f(L.uMode, 2);
      this.drawPrims(gl, glass, pulse);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
  }

  /** Where a place on the model is, as last posed. */
  spot(s: KestrelSpot): [number, number, number] {
    const i = this.byName.get(s.joint);
    if (i === undefined) return [s.at[0], s.at[1], s.at[2]];
    return apply(this.jointBuf.subarray(i * 16, i * 16 + 16) as M4, s.at[0], s.at[1], s.at[2]);
  }

  /**
   * The Field kit's portrait: pose him and draw him, seen as `shot` says, over the whole of a square of
   * `side` pixels centred on (x, y) in the caller's own canvas. Call `frame` once he is posed to choose the shot.
   */
  portrait(ctx: CanvasRenderingContext2D, x: number, y: number, side: number, dt: number, pose: Kestrel3DPose, frame: () => KestrelShot): void {
    const { gl, prog, normScale: n } = this.rig;
    if (!this.ready || !gl || !prog) return;
    this.rig.resize(side);
    this.poseJoints(pose, 1, 1, dt);
    const shot = frame();
    const [cx, cy, cz] = shot.centre;
    const view = mul(rotY(shot.yaw), mul(scale3(n, n, n), translate(-cx, -cy, -cz)));
    const proj = ortho(shot.half, -4, 4);
    const visible = this.worn(pose);
    const pulse = this.pulse(pose);
    const ink = (1.5 * side) / 512;
    const put = () => ctx.drawImage(this.rig.canvas, x - side / 2, y - side / 2);
    this.begin(gl, prog, view, proj, side, false);
    gl.uniform1f(this.loc.uShade, shot.lit ? shot.shade : 0);
    this.drawPasses(gl, visible, ink, pulse);
    put();
    const lit = shot.lit;
    const parts = lit ? visible.filter((p) => lit.has(p.gearTag ?? '')) : [];
    if (parts.length) {
      // First the whole of it, faintly, so what stands in front of it cannot hide it.
      this.begin(gl, prog, view, proj, side, false);
      this.drawPasses(gl, parts, ink, pulse);
      ctx.save();
      ctx.globalAlpha = shot.ghost * shot.shade;
      put();
      ctx.restore();
      // Then the part that really shows, with a gold glow round its shape.
      this.begin(gl, prog, view, proj, side, false);
      gl.colorMask(false, false, false, false);
      gl.cullFace(gl.BACK);
      gl.uniform1f(this.loc.uOutline, 0);
      gl.uniform1f(this.loc.uMode, 0);
      this.drawPrims(gl, visible.filter((p) => !p.glass), pulse);
      gl.colorMask(true, true, true, true);
      this.drawPasses(gl, parts, ink, pulse);
      ctx.save();
      ctx.shadowColor = `rgba(255, 190, 84, ${(0.55 + 0.45 * shot.pulse) * shot.shade})`;
      ctx.shadowBlur = (side / 512) * (16 + 10 * shot.pulse);
      put();
      ctx.shadowColor = `rgba(255, 226, 150, ${shot.shade})`;
      ctx.shadowBlur = (side / 512) * 3.5;
      put();
      put();
      ctx.restore();
    }
    gl.bindVertexArray(null);
  }

  private drawPrims(gl: WebGL2RenderingContext, prims: DrawPrim[], pulse: number): void {
    const L = this.loc;
    const nJ = this.joints.length;
    // Static meshes use the spare joint slot after the skeleton.
    let uploaded = false;
    for (const p of prims) {
      if (!p.skinned) {
        this.jointBuf.set(p.world, nJ * 16);
        gl.vertexAttribI4ui(4, nJ, nJ, nJ, nJ);
        gl.vertexAttrib4f(5, 1, 0, 0, 0);
        gl.uniformMatrix4fv(L.uJoint, false, this.jointBuf);
        uploaded = false;
      } else if (!uploaded) {
        gl.uniformMatrix4fv(L.uJoint, false, this.jointBuf);
        uploaded = true;
      }
      if (!p.hasN) gl.vertexAttrib3f(1, 0, 1, 0);
      if (!p.hasC) gl.vertexAttrib4f(2, 1, 1, 1, 1);
      if (!p.hasUV) gl.vertexAttrib2f(3, 0, 0);
      gl.uniform4fv(L.uBase, p.baseColor);
      const e = p.choir ? pulse : 1;
      gl.uniform3f(L.uEmit, p.emissive[0] * e, p.emissive[1] * e, p.emissive[2] * e);
      gl.uniform1f(L.uMetal, p.metal);
      gl.uniform1f(L.uRough, p.rough);
      if (p.tex) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, p.tex);
        gl.uniform1f(L.uHasTex, 1);
      } else {
        gl.uniform1f(L.uHasTex, 0);
      }
      gl.bindVertexArray(p.vao);
      if (p.indexed) gl.drawElements(gl.TRIANGLES, p.count, p.indexType, 0);
      else gl.drawArrays(gl.TRIANGLES, 0, p.count);
    }
  }
}
