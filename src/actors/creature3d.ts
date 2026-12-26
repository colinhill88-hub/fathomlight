import { Rectangle, Sprite, Texture, type Container, type TextureSource } from 'pixi.js';
import { mobileProfile } from '../presets';

/**
 * Every creature, predator and machine in 3D (the models in `src/art/creatures3d/`, built by
 * `scripts/build_creatures_hd.py`).
 *
 * One offscreen WebGL2 canvas, the atlas, holds a square cell for each creature on screen.
 * Each frame a creature poses its skeleton from the animations stored in its file (Swim,
 * Walk, Idle, Lunge and so on), draws itself into its cell, and shows that cell as a Pixi
 * sprite inside the creature's own view. So the scene's lighting, fog, tint and bloom treat
 * it like the 2D art, and the many creatures cost one texture upload a frame between them.
 *
 * A creature keeps its 2D drawing until its model has loaded, and keeps it for good if the
 * atlas is full or WebGL2 is missing. `?creatures3d=off` in the URL turns all of this off
 * and leaves the 2D creatures; `?creatures3d=debug` pins the atlas to the page.
 */

const glbFiles = import.meta.glob<string>('../art/creatures3d/*.glb', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

const albedoFiles = import.meta.glob<string>('../art/creatures3d/*-albedo*.webp', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

export type CreatureModel =
  | 'glowfin' | 'puffcap' | 'ray' | 'crab' | 'shrimp' | 'snail' | 'eel' | 'horse'
  | 'lurker' | 'lanternjaw' | 'stalker' | 'strider' | 'fangfish' | 'stelly'
  | 'robot_tick' | 'robot_spider' | 'robot_drone' | 'robot_keeper'
  | 'helper_tick' | 'helper_spider' | 'helper_drone' | 'helper_keeper' | 'helper_wheel'
  | 'linnea'
  | 'siphonophore' | 'vampire_squid' | 'pyrosome' | 'sea_pen'
  | 'ufo' | 'petrel_1' | 'petrel_2' | 'petrel_3' | 'petrel_4' | 'petrel_5';

const UNIT = 64;
/** The atlas grows up to this (or the GPU's limit, if smaller). Mobile caps at 2048 to stay within phone GPU memory. */
const MAX_SIDE = mobileProfile ? 2048 : 4096;
/** The biggest cell, in units: 1024 px on desktop, 256 px on phones. */
const MAX_UNITS = mobileProfile ? 4 : 16;
const MAX_JOINTS = 48;
/** Device pixels per CSS pixel the game draws at (main.ts caps it at 2). */
const DPR = typeof devicePixelRatio === 'number' ? Math.min(2, Math.max(1, devicePixelRatio)) : 1;
/** Seconds off screen before a creature gives its cell back. */
const RELEASE_AFTER = 1;

/** The cell size (units of 64 px) for a model shown `px` device pixels across. */
function unitsFor(px: number, max: number): number {
  let u = 1;
  while (u * UNIT < px * 0.9 && u < max) u *= 2;
  return u;
}

const query = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('creatures3d') : null;

// ---------------------------------------------------------------------------
// glTF (only what this loader reads)
// ---------------------------------------------------------------------------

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

interface GltfPrim {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
}

interface GltfJson {
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
  accessors?: GltfAccessor[];
  nodes?: { name?: string; mesh?: number; skin?: number; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  skins?: { joints: number[]; inverseBindMatrices?: number }[];
  meshes?: { primitives: GltfPrim[] }[];
  materials?: {
    name?: string;
    emissiveFactor?: number[];
    alphaMode?: string;
    pbrMetallicRoughness?: { baseColorFactor?: number[]; metallicFactor?: number; roughnessFactor?: number };
  }[];
  animations?: {
    name?: string;
    channels: { sampler: number; target: { node?: number; path: string } }[];
    samplers: { input: number; output: number; interpolation?: string }[];
  }[];
}

const COMPS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function readAccessor(J: GltfJson, B: Uint8Array, idx: number): Float32Array {
  const acc = J.accessors![idx];
  const n = COMPS[acc.type] ?? 1;
  const out = new Float32Array(acc.count * n);
  if (acc.bufferView === undefined) return out;
  const bv = J.bufferViews![acc.bufferView];
  const dv = new DataView(B.buffer, B.byteOffset, B.byteLength);
  const size = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[acc.componentType] ?? 4;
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

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------

const VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec4 aCol;
layout(location = 3) in vec2 aUv;
layout(location = 4) in uvec4 aJoints;
layout(location = 5) in vec4 aWeights;
uniform mat4 uJoint[${MAX_JOINTS}];
uniform mat4 uView;
uniform mat4 uProj;
uniform float uOutline;
uniform float uPx;
out vec3 vN;
out vec4 vCol;
out vec2 vUv;
void main() {
  mat4 S = aWeights.x * uJoint[aJoints.x] + aWeights.y * uJoint[aJoints.y]
         + aWeights.z * uJoint[aJoints.z] + aWeights.w * uJoint[aJoints.w];
  vec4 vp = uView * (S * vec4(aPos, 1.0));
  vec3 vn = normalize(mat3(uView) * (mat3(S) * aNorm));
  vec4 cp = uProj * vp;
  if (uOutline > 0.0) {
    vec2 d = vn.xy;
    float l = length(d);
    cp.xy += (l > 1e-4 ? d / l : vec2(0.0)) * uOutline * uPx * cp.w;
    cp.z += 0.01 * cp.w;
  }
  gl_Position = cp;
  vN = vn;
  vCol = aCol;
  vUv = aUv;
}
`;

const FRAG = `#version 300 es
precision highp float;
in vec3 vN;
in vec4 vCol;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uHasTex;
uniform vec4 uBase;
uniform vec3 uEmit;
uniform float uGlow;
uniform float uMetal;
uniform float uRough;
uniform float uMode; // 0 lit, 1 outline, 2 see-through
uniform vec3 uLook;  // hue shift (radians), saturation, value
out vec4 fragColor;

vec3 toSrgb(vec3 c) {
  c = max(c, 0.0);
  c = c / (1.0 + c * 0.18) * 1.18;
  return pow(c, vec3(1.0 / 2.2));
}

vec3 look(vec3 c) {
  if (uLook.x != 0.0) {
    const vec3 k = vec3(0.57735);
    float ca = cos(uLook.x);
    c = c * ca + cross(k, c) * sin(uLook.x) + k * dot(k, c) * (1.0 - ca);
  }
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return max(mix(vec3(l), c, uLook.y) * uLook.z, 0.0);
}

void main() {
  vec3 src = uHasTex > 0.5 ? texture(uTex, vUv).rgb : vCol.rgb;
  vec3 alb = look(src * uBase.rgb);
  bool glow = dot(uEmit, uEmit) > 0.0;
  if (uMode > 0.5 && uMode < 1.5) {
    vec3 ink = glow ? uEmit * 0.25 * uGlow : alb * 0.10;
    fragColor = vec4(toSrgb(ink + vec3(0.006, 0.014, 0.016)), 1.0);
    return;
  }
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = vec3(0.0, 0.0, 1.0);
  float ndv = max(dot(N, V), 0.0);

  vec3 Lk = normalize(vec3(0.42, 0.78, 0.48));
  vec3 Ck = vec3(1.00, 0.94, 0.82) * 2.0;
  vec3 Lf = normalize(vec3(-0.75, 0.10, 0.45));
  vec3 Cf = vec3(0.30, 0.50, 0.54) * 0.6;
  vec3 Lr = normalize(vec3(-0.30, 0.45, -0.85));
  vec3 Cr = vec3(0.78, 0.92, 0.90);
  vec3 hemi = mix(vec3(0.04, 0.085, 0.095), vec3(0.28, 0.35, 0.35), N.y * 0.5 + 0.5);

  float ndl = dot(N, Lk);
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

  vec3 R = reflect(-V, N);
  vec3 env = mix(vec3(0.03, 0.07, 0.08), vec3(0.42, 0.52, 0.50), smoothstep(-0.35, 0.55, R.y));
  env += vec3(1.0, 0.90, 0.70) * smoothstep(0.62, 0.92, R.y) * (1.0 - rough) * 1.4;
  env = mix(env, vec3(0.16, 0.22, 0.23), rough * rough);
  vec3 refl = env * F * mix(0.30, 1.0, uMetal);

  vec3 diffuse = alb * (Ck * toon * 0.50 + Cf * fill + hemi) * (1.0 - uMetal * 0.82);
  vec3 col = diffuse + spec + refl;
  float rim = pow(1.0 - ndv, 3.0) * smoothstep(-0.2, 0.6, dot(N, Lr));
  col += Cr * rim * (0.16 + 0.22 * (1.0 - rough)) * (0.5 + 0.5 * vCol.a);
  if (glow) col = mix(col, alb * uEmit * 1.6 + uEmit * 0.35, clamp(uGlow, 0.0, 1.0)) + uEmit * max(0.0, uGlow - 1.0);

  if (uMode > 1.5) {
    float alpha = clamp(uBase.a + 0.55 * pow(1.0 - ndv, 2.0) + max(spec.r, 0.0) * 0.4, 0.0, 0.95);
    fragColor = vec4(toSrgb(col) * alpha, alpha);
    return;
  }
  fragColor = vec4(toSrgb(col), 1.0);
}
`;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Creature3D shader: ${gl.getShaderInfoLog(s)}`);
  return s;
}

// ---------------------------------------------------------------------------
// Matrices (column-major, written in place)
// ---------------------------------------------------------------------------

type M4 = Float32Array;

function mulInto(o: M4, a: M4, b: M4, ao = 0, bo = 0, oo = 0): void {
  for (let c = 0; c < 4; c++) {
    const b0 = b[bo + c * 4], b1 = b[bo + c * 4 + 1], b2 = b[bo + c * 4 + 2], b3 = b[bo + c * 4 + 3];
    for (let r = 0; r < 4; r++) {
      o[oo + c * 4 + r] = a[ao + r] * b0 + a[ao + 4 + r] * b1 + a[ao + 8 + r] * b2 + a[ao + 12 + r] * b3;
    }
  }
}

function trsInto(o: M4, oo: number, T: Float32Array, ti: number, Q: Float32Array, qi: number, S: Float32Array, si: number): void {
  const x = Q[qi], y = Q[qi + 1], z = Q[qi + 2], w = Q[qi + 3];
  const sx = S[si], sy = S[si + 1], sz = S[si + 2];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  o[oo] = (1 - (yy + zz)) * sx; o[oo + 1] = (xy + wz) * sx; o[oo + 2] = (xz - wy) * sx; o[oo + 3] = 0;
  o[oo + 4] = (xy - wz) * sy; o[oo + 5] = (1 - (xx + zz)) * sy; o[oo + 6] = (yz + wx) * sy; o[oo + 7] = 0;
  o[oo + 8] = (xz + wy) * sz; o[oo + 9] = (yz - wx) * sz; o[oo + 10] = (1 - (xx + yy)) * sz; o[oo + 11] = 0;
  o[oo + 12] = T[ti]; o[oo + 13] = T[ti + 1]; o[oo + 14] = T[ti + 2]; o[oo + 15] = 1;
}

/** View: tilt (about X) · turn (about Y) · uniform scale · move the centre to the origin. */
function viewInto(o: M4, heading: number, tilt: number, k: number, c: [number, number, number]): void {
  const ch = Math.cos(heading), sh = Math.sin(heading);
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  // R = Rx(tilt) * Ry(heading)
  const r00 = ch, r01 = 0, r02 = sh;
  const r10 = st * sh, r11 = ct, r12 = -st * ch;
  const r20 = -ct * sh, r21 = st, r22 = ct * ch;
  o[0] = r00 * k; o[1] = r10 * k; o[2] = r20 * k; o[3] = 0;
  o[4] = r01 * k; o[5] = r11 * k; o[6] = r21 * k; o[7] = 0;
  o[8] = r02 * k; o[9] = r12 * k; o[10] = r22 * k; o[11] = 0;
  o[12] = -(o[0] * c[0] + o[4] * c[1] + o[8] * c[2]);
  o[13] = -(o[1] * c[0] + o[5] * c[1] + o[9] * c[2]);
  o[14] = -(o[2] * c[0] + o[6] * c[1] + o[10] * c[2]);
  o[15] = 1;
}

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------

interface Prim {
  vao: WebGLVertexArrayObject;
  ib: WebGLBuffer;
  count: number;
  indexType: number;
  base: [number, number, number, number];
  emit: [number, number, number];
  metal: number;
  rough: number;
  see: boolean;
  outline: boolean;
  /** Only worn by some bred forms: a material named `skin__s02` is for shapes 0 and 2, `glow__p1` for pattern 1, `glow__s1p2` for both. */
  worn?: { shape?: string; pattern?: string };
  /** Its rest-pose box. */
  lo: readonly number[];
  hi: readonly number[];
}

interface Channel {
  node: number;
  /** 0 translation, 1 rotation, 2 scale. */
  path: 0 | 1 | 2;
  times: Float32Array;
  values: Float32Array;
  step: boolean;
}

interface Clip {
  duration: number;
  channels: Channel[];
}

class Model {
  prims: Prim[] = [];
  size: readonly number[] = [0, 0, 0];
  vbo: WebGLBuffer | null = null;
  tex: WebGLTexture | null = null;
  names: string[] = [];
  parent: Int16Array = new Int16Array(0);
  order: number[] = [];
  restT: Float32Array = new Float32Array(0);
  restR: Float32Array = new Float32Array(0);
  restS: Float32Array = new Float32Array(0);
  joints: number[] = [];
  ibm: Float32Array = new Float32Array(0);
  clips = new Map<string, Clip>();
  center: [number, number, number] = [0, 0, 0];
  /** Half the cell, in model units (fits the model whichever way it turns, with room to move). */
  half = 1;
  lenX = 1;
  lenY = 1;
  minY = 0;
  // Scratch, shared by every instance of the model (they draw one at a time).
  T: Float32Array = new Float32Array(0);
  R: Float32Array = new Float32Array(0);
  S: Float32Array = new Float32Array(0);
  T2: Float32Array = new Float32Array(0);
  R2: Float32Array = new Float32Array(0);
  S2: Float32Array = new Float32Array(0);
  local: Float32Array = new Float32Array(0);
  world: Float32Array = new Float32Array(0);
  jointBuf: Float32Array = new Float32Array(MAX_JOINTS * 16);

  /** Pose from a clip at time t (seconds), optionally blended over the pose `from` (weight w of this clip). */
  pose(a: Clip | undefined, ta: number, b: Clip | undefined, tb: number, w: number, shape?: Creature3DFrame['shape']): void {
    this.T.set(this.restT); this.R.set(this.restR); this.S.set(this.restS);
    if (a) Model.sample(a, ta, this.T, this.R, this.S);
    if (b && w < 1) {
      this.T2.set(this.restT); this.R2.set(this.restR); this.S2.set(this.restS);
      Model.sample(b, tb, this.T2, this.R2, this.S2);
      const T = this.T, R = this.R, S = this.S, T2 = this.T2, R2 = this.R2, S2 = this.S2;
      for (let i = 0; i < T.length; i++) {
        T[i] = T2[i] + (T[i] - T2[i]) * w;
        S[i] = S2[i] + (S[i] - S2[i]) * w;
      }
      for (let i = 0; i < R.length; i += 4) {
        const d = R[i] * R2[i] + R[i + 1] * R2[i + 1] + R[i + 2] * R2[i + 2] + R[i + 3] * R2[i + 3];
        const s = d < 0 ? -1 : 1;
        let x = R2[i] + (R[i] * s - R2[i]) * w, y = R2[i + 1] + (R[i + 1] * s - R2[i + 1]) * w;
        let z = R2[i + 2] + (R[i + 2] * s - R2[i + 2]) * w, q = R2[i + 3] + (R[i + 3] * s - R2[i + 3]) * w;
        const l = Math.hypot(x, y, z, q) || 1;
        x /= l; y /= l; z /= l; q /= l;
        R[i] = x; R[i + 1] = y; R[i + 2] = z; R[i + 3] = q;
      }
    }
    for (const node in shape) {
      const i = this.names.indexOf(node);
      if (i >= 0) for (let k = 0; k < 3; k++) this.S[i * 3 + k] *= shape[node][k];
    }
    const n = this.parent.length;
    for (let i = 0; i < n; i++) trsInto(this.local, i * 16, this.T, i * 3, this.R, i * 4, this.S, i * 3);
    for (const i of this.order) {
      const p = this.parent[i];
      if (p < 0) this.world.set(this.local.subarray(i * 16, i * 16 + 16), i * 16);
      else mulInto(this.world, this.world, this.local, p * 16, i * 16, i * 16);
    }
    for (let j = 0; j < this.joints.length; j++) mulInto(this.jointBuf, this.world, this.ibm, this.joints[j] * 16, j * 16, j * 16);
  }

  private static sample(c: Clip, t: number, T: Float32Array, R: Float32Array, S: Float32Array): void {
    for (const ch of c.channels) {
      const tm = ch.times;
      const last = tm.length - 1;
      let k = 0;
      if (t >= tm[last]) k = last;
      else while (k < last && tm[k + 1] <= t) k++;
      const k2 = Math.min(last, k + 1);
      const f = ch.step || k2 === k ? 0 : Math.max(0, Math.min(1, (t - tm[k]) / (tm[k2] - tm[k] || 1)));
      const v = ch.values;
      if (ch.path === 1) {
        const a = k * 4, b = k2 * 4, o = ch.node * 4;
        const d = v[a] * v[b] + v[a + 1] * v[b + 1] + v[a + 2] * v[b + 2] + v[a + 3] * v[b + 3];
        const s = d < 0 ? -1 : 1;
        let x = v[a] + (v[b] * s - v[a]) * f, y = v[a + 1] + (v[b + 1] * s - v[a + 1]) * f;
        let z = v[a + 2] + (v[b + 2] * s - v[a + 2]) * f, w = v[a + 3] + (v[b + 3] * s - v[a + 3]) * f;
        const l = Math.hypot(x, y, z, w) || 1;
        x /= l; y /= l; z /= l; w /= l;
        R[o] = x; R[o + 1] = y; R[o + 2] = z; R[o + 3] = w;
      } else {
        const a = k * 3, b = k2 * 3, o = ch.node * 3;
        const dst = ch.path === 0 ? T : S;
        dst[o] = v[a] + (v[b] - v[a]) * f;
        dst[o + 1] = v[a + 1] + (v[b + 1] - v[a + 1]) * f;
        dst[o + 2] = v[a + 2] + (v[b + 2] - v[a + 2]) * f;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// The atlas: one GL context, one canvas, cells handed out to instances
// ---------------------------------------------------------------------------

interface Slot {
  x: number;
  y: number;
  units: number;
  owner: Creature3D;
  lastUsed: number;
}

class Atlas {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  readonly source: TextureSource;
  readonly prog: WebGLProgram;
  readonly loc: Record<string, WebGLUniformLocation | null> = {};
  readonly proj = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -0.5, 0, 0, 0, 0, 1]);
  readonly view = new Float32Array(16);
  slots: Slot[] = [];
  private models = new Map<string, Promise<Model | null>>();
  private loaded = new Map<string, Model>();
  private dirty = false;
  private lastReap = 0;
  private lowSince = 0;

  constructor(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.gl = gl;
    this.source = Texture.from(canvas).source;
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Creature3D link: ${gl.getProgramInfoLog(p)}`);
    this.prog = p;
    for (const u of ['uJoint', 'uView', 'uProj', 'uOutline', 'uPx', 'uBase', 'uEmit', 'uGlow', 'uMetal', 'uRough', 'uMode', 'uLook', 'uTex', 'uHasTex']) {
      this.loc[u] = gl.getUniformLocation(p, u);
    }
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.SCISSOR_TEST);
    gl.depthFunc(gl.LEQUAL);
    if (query === 'debug') {
      canvas.style.cssText = 'position:fixed;left:0;bottom:0;width:512px;background:#163b44;z-index:9;pointer-events:none;opacity:0.9';
      document.body.appendChild(canvas);
      (window as unknown as { __creature3d?: Atlas }).__creature3d = this;
    }
  }

  model(name: string): Promise<Model | null> {
    let m = this.models.get(name);
    if (!m) {
      const p = this.load(name).then((res) => {
        if (res && this.models.get(name) === p) {
          this.loaded.set(name, res);
          return res;
        }
        if (res) this.disposeModel(res);
        return null;
      });
      m = p;
      this.models.set(name, m);
    }
    return m;
  }

  hasLoadedModel(name: string): boolean {
    return this.loaded.has(name);
  }

  private disposeModel(m: Model): void {
    const gl = this.gl;
    for (const p of m.prims) {
      gl.deleteVertexArray(p.vao);
      gl.deleteBuffer(p.ib);
    }
    m.prims = [];
    if (m.vbo) {
      gl.deleteBuffer(m.vbo);
      m.vbo = null;
    }
    if (m.tex) {
      gl.deleteTexture(m.tex);
      m.tex = null;
    }
  }

  /** Free a lazily loaded model's GPU buffers and reclaim any slots held by its instances. */
  releaseModel(name: string): void {
    this.models.delete(name);
    const m = this.loaded.get(name);
    this.loaded.delete(name);
    const owned = this.slots.filter((s) => s.owner.name === name);
    for (const s of owned) s.owner.reclaimSlot();
    if (m) this.disposeModel(m);
    this.compact(true);
  }

  /** Reclaim slots whose owners stopped rendering (hidden, indoors, or offscreen). */
  reap(now: number): void {
    const cutoff = now - RELEASE_AFTER * 1000;
    let stale: Slot[] | null = null;
    for (const s of this.slots) {
      if (s.lastUsed < cutoff) (stale ??= []).push(s);
    }
    if (stale) {
      for (const s of stale) s.owner.reclaimSlot();
    }
  }

  /** Shrink the atlas back toward 1024x512 once demand drops. */
  compact(force = false): void {
    const w = this.canvas.width, h = this.canvas.height;
    if (w <= 1024 && h <= 512) {
      this.lowSince = 0;
      return;
    }
    const now = performance.now();
    this.reap(now);
    const usedArea = this.slots.reduce((n, s) => n + s.units * s.units, 0) * UNIT * UNIT;
    const curArea = w * h;
    if (!force && usedArea > curArea * 0.25) {
      this.lowSince = 0;
      return;
    }
    if (!force) {
      if (!this.lowSince) {
        this.lowSince = now;
        return;
      }
      if (now - this.lowSince < 2000) return;
    }
    // Pick the smallest power-of-two size >= 1024x512 that comfortably holds current slots (with 2x headroom).
    let tw = 1024, th = 512;
    const need = usedArea * 2;
    while (tw * th < need && (tw < MAX_SIDE || th < MAX_SIDE)) {
      if (th < tw) th *= 2;
      else tw = Math.min(MAX_SIDE, tw * 2);
    }
    if (tw >= w && th >= h) {
      this.lowSince = 0;
      return;
    }
    this.lowSince = 0;
    // Release active slots so they re-pack cleanly into the smaller canvas on their next frame.
    const active = [...this.slots];
    for (const s of active) s.owner.reclaimSlot();
    this.source.resize(tw, th);
  }

  /** A free square of `units` x `units` cells, growing the canvas when needed. */
  alloc(units: number, owner: Creature3D): Slot | null {
    const maxSide = Math.min(MAX_SIDE, this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number);
    let reaped = false;
    for (;;) {
      const cols = this.canvas.width / UNIT;
      const rows = this.canvas.height / UNIT;
      const used = new Uint8Array(cols * rows);
      for (const s of this.slots) {
        for (let dy = 0; dy < s.units; dy++) for (let dx = 0; dx < s.units; dx++) used[(s.y + dy) * cols + s.x + dx] = 1;
      }
      for (let y = 0; y + units <= rows; y += units) {
        for (let x = 0; x + units <= cols; x += units) {
          let free = true;
          for (let dy = 0; dy < units && free; dy++) for (let dx = 0; dx < units && free; dx++) if (used[(y + dy) * cols + x + dx]) free = false;
          if (free) {
            const s = { x, y, units, owner, lastUsed: performance.now() };
            this.slots.push(s);
            return s;
          }
        }
      }
      if (!reaped) {
        reaped = true;
        const before = this.slots.length;
        this.reap(performance.now());
        if (this.slots.length < before) continue;
      }
      const w = this.canvas.width, h = this.canvas.height;
      if (w >= maxSide && h >= maxSide) return null;
      if (h < w) this.source.resize(w, h * 2);
      else this.source.resize(Math.min(maxSide, w * 2), h);
      // Growing the canvas clears it: every instance draws again next frame.
      for (const s of this.slots) s.owner.atlasResized();
    }
  }

  free(slot: Slot): void {
    this.slots = this.slots.filter((s) => s !== slot);
  }

  touch(): void {
    if (this.dirty) return;
    this.dirty = true;
    // Pixi uploads the canvas once, at its next draw.
    this.source.update();
    queueMicrotask(() => {
      this.dirty = false;
      const now = performance.now();
      if (now - this.lastReap > 1000) {
        this.lastReap = now;
        this.reap(now);
        this.compact(false);
      }
    });
  }

  private async load(name: string): Promise<Model | null> {
    const url = glbFiles[`../art/creatures3d/${name}.glb`];
    if (!url) return null;
    const gl = this.gl;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      const dv = new DataView(buf);
      if (dv.getUint32(0, true) !== 0x46546c67) return null;
      let off = 12;
      let J: GltfJson | null = null;
      let B: Uint8Array | null = null;
      while (off + 8 <= buf.byteLength) {
        const len = dv.getUint32(off, true);
        const type = dv.getUint32(off + 4, true);
        off += 8;
        if (type === 0x4e4f534a) J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off, len))) as GltfJson;
        else if (type === 0x004e4942) B = new Uint8Array(buf, off, len);
        off += len;
      }
      if (!J || !B || !J.nodes || !J.meshes || !J.skins?.length) return null;
      const m = new Model();
      const nodes = J.nodes;
      const n = nodes.length;
      m.names = nodes.map((nd) => nd.name ?? '');
      m.parent = new Int16Array(n).fill(-1);
      nodes.forEach((nd, i) => (nd.children ?? []).forEach((c) => (m.parent[c] = i)));
      const seen = new Set<number>();
      const visit = (i: number) => {
        if (seen.has(i)) return;
        if (m.parent[i] >= 0) visit(m.parent[i]);
        seen.add(i);
        m.order.push(i);
      };
      for (let i = 0; i < n; i++) visit(i);
      m.restT = new Float32Array(n * 3);
      m.restR = new Float32Array(n * 4);
      m.restS = new Float32Array(n * 3);
      nodes.forEach((nd, i) => {
        m.restT.set(nd.translation ?? [0, 0, 0], i * 3);
        m.restR.set(nd.rotation ?? [0, 0, 0, 1], i * 4);
        m.restS.set(nd.scale ?? [1, 1, 1], i * 3);
      });
      for (const k of ['T', 'T2', 'S', 'S2'] as const) m[k] = new Float32Array(n * 3);
      m.R = new Float32Array(n * 4);
      m.R2 = new Float32Array(n * 4);
      m.local = new Float32Array(n * 16);
      m.world = new Float32Array(n * 16);
      const skin = J.skins[0];
      m.joints = skin.joints;
      if (m.joints.length > MAX_JOINTS) throw new Error(`${name}: too many joints`);
      m.ibm = skin.inverseBindMatrices !== undefined ? readAccessor(J, B, skin.inverseBindMatrices) : new Float32Array(m.joints.length * 16);

      for (const a of J.animations ?? []) {
        const channels: Channel[] = [];
        let duration = 0;
        for (const c of a.channels) {
          const path = c.target.path === 'translation' ? 0 : c.target.path === 'rotation' ? 1 : c.target.path === 'scale' ? 2 : -1;
          if (path < 0 || c.target.node === undefined) continue;
          const s = a.samplers[c.sampler];
          const times = readAccessor(J, B, s.input);
          duration = Math.max(duration, times[times.length - 1] ?? 0);
          channels.push({ node: c.target.node, path: path as 0 | 1 | 2, times, values: readAccessor(J, B, s.output), step: s.interpolation === 'STEP' });
        }
        m.clips.set(a.name ?? 'Clip', { duration: Math.max(1e-3, duration), channels });
      }

      const vbo = gl.createBuffer()!;
      m.vbo = vbo;
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, B, gl.STATIC_DRAW);
      // Measured on the usual form, so a rare crest or long tail never makes the body itself smaller.
      let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const nd of nodes) {
        if (nd.mesh === undefined) continue;
        for (const prim of J.meshes[nd.mesh].primitives) {
          if ((prim.mode ?? 4) !== 4 || prim.attributes.POSITION === undefined || prim.indices === undefined) continue;
          const pa = J.accessors![prim.attributes.POSITION];
          const built = this.buildPrim(J, B, vbo, prim);
          if (pa.min && pa.max && wears(built, 0, 0)) {
            lo = lo.map((v, k) => Math.min(v, pa.min![k]));
            hi = hi.map((v, k) => Math.max(v, pa.max![k]));
          }
          m.prims.push(built);
        }
      }
      if (!m.prims.length || !Number.isFinite(lo[0])) return null;
      m.center = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
      m.half = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 0.5 * 1.1;
      m.size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
      m.lenX = hi[0] - lo[0];
      m.lenY = hi[1] - lo[1];
      m.minY = lo[1];

      // Optional companion albedo texture (512 mobile variant on phones, 1024 on desktop).
      const texUrl = mobileProfile
        ? (albedoFiles[`../art/creatures3d/${name}-albedo-mobile.webp`] ?? albedoFiles[`../art/creatures3d/${name}-albedo.webp`])
        : albedoFiles[`../art/creatures3d/${name}-albedo.webp`];
      if (texUrl) {
        m.tex = await this.loadTexture(texUrl);
      }
      return m;
    } catch (err) {
      console.warn(`Creature3D could not load ${name}.glb; staying on 2D.`, err);
      return null;
    }
  }

  private async loadTexture(url: string): Promise<WebGLTexture | null> {
    const gl = this.gl;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const blob = await res.blob();
      const bmp = await createImageBitmap(blob);
      const tex = gl.createTexture();
      if (!tex) {
        bmp.close();
        return null;
      }
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
      bmp.close();
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return tex;
    } catch (err) {
      console.warn(`Creature3D could not load albedo texture ${url}.`, err);
      return null;
    }
  }

  private buildPrim(J: GltfJson, B: Uint8Array, vbo: WebGLBuffer, prim: GltfPrim): Prim {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const bind = (loc: number, attr: string, integer = false): boolean => {
      const idx = prim.attributes[attr];
      if (idx === undefined) return false;
      const acc = J.accessors![idx];
      if (acc.bufferView === undefined) return false;
      const bv = J.bufferViews![acc.bufferView];
      const off = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
      gl.enableVertexAttribArray(loc);
      if (integer) gl.vertexAttribIPointer(loc, COMPS[acc.type] ?? 1, acc.componentType, bv.byteStride ?? 0, off);
      else gl.vertexAttribPointer(loc, COMPS[acc.type] ?? 1, acc.componentType, acc.normalized ?? false, bv.byteStride ?? 0, off);
      return true;
    };
    bind(0, 'POSITION');
    if (!bind(1, 'NORMAL')) gl.vertexAttrib3f(1, 0, 1, 0);
    if (!bind(2, 'COLOR_0')) gl.vertexAttrib4f(2, 1, 1, 1, 1);
    if (!bind(3, 'TEXCOORD_0')) gl.vertexAttrib2f(3, 0, 0);
    bind(4, 'JOINTS_0', true);
    bind(5, 'WEIGHTS_0');
    const acc = J.accessors![prim.indices!];
    const bv = J.bufferViews![acc.bufferView!];
    const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const bpe = acc.componentType === 5125 ? 4 : acc.componentType === 5123 ? 2 : 1;
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, B.slice(start, start + acc.count * bpe), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const mat = prim.material !== undefined ? J.materials?.[prim.material] : undefined;
    const pbr = mat?.pbrMetallicRoughness;
    const bf = pbr?.baseColorFactor ?? [1, 1, 1, 1];
    const ef = mat?.emissiveFactor ?? [0, 0, 0];
    const see = mat?.alphaMode === 'BLEND';
    const tag = /__(?:s(\d+))?(?:p(\d+))?$/.exec(mat?.name ?? '');
    const pos = J.accessors![prim.attributes.POSITION!];
    return {
      vao,
      ib,
      count: acc.count,
      indexType: bpe === 4 ? gl.UNSIGNED_INT : bpe === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_BYTE,
      base: [bf[0] ?? 1, bf[1] ?? 1, bf[2] ?? 1, bf[3] ?? 1],
      emit: [ef[0] ?? 0, ef[1] ?? 0, ef[2] ?? 0],
      metal: pbr?.metallicFactor ?? 1,
      rough: pbr?.roughnessFactor ?? 1,
      see,
      // Fine feathering and catchlights are drawn without an ink line.
      outline: !see && !/^(frill|glint)/.test(mat?.name ?? ''),
      worn: tag ? { shape: tag[1], pattern: tag[2] } : undefined,
      lo: pos.min ?? [0, 0, 0],
      hi: pos.max ?? [0, 0, 0],
    };
  }
}

/** Does a creature of this shape and glow pattern have this part? */
function wears(p: Prim, shape: number, pattern: number): boolean {
  const w = p.worn;
  return !w || ((!w.shape || w.shape.includes(String(shape))) && (!w.pattern || w.pattern.includes(String(pattern))));
}

/** Shapes made by stretching a joint (along its own length) rather than by a part of their own. */
const STRETCH: Partial<Record<CreatureModel, Record<number, Creature3DFrame['shape']>>> = {
  horse: { 1: { Snout: [1, 1.55, 1] } },
};

let atlasMaybe: Atlas | null | undefined;
function atlas(): Atlas | null {
  if (atlasMaybe !== undefined) return atlasMaybe;
  atlasMaybe = null;
  if (query === 'off' || typeof document === 'undefined' || !Object.keys(glbFiles).length) return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: !mobileProfile, preserveDrawingBuffer: true });
    if (gl) atlasMaybe = new Atlas(gl, canvas);
  } catch (err) {
    console.warn('Creature3D is off; staying on 2D creatures.', err);
  }
  return atlasMaybe;
}

// ---------------------------------------------------------------------------
// One creature
// ---------------------------------------------------------------------------

export interface Creature3DFrame {
  dt: number;
  /** The looping clip to play (it cross-fades when this changes). */
  clip: string;
  /** Playback speed (1 = as authored). */
  rate?: number;
  /** Pin the clip at this phase (0..1) instead of playing it (attacks driven by the game's own timer). */
  phase?: number;
  /** Which way it points, -1 (left) .. 1 (right); between, it is turning (and shows its face). */
  heading: number;
  /** The parent's own signed horizontal scale (its turn squash), which the sprite undoes. Defaults to 1. */
  flip?: number;
  /** Length of the model, nose to tail, in the parent's units. */
  len: number;
  /** Where the body's middle (or its feet, with `feet`) goes in the parent. */
  x: number;
  y: number;
  /** Put the lowest point of the model (in its rest pose) on y instead of the middle. */
  feet?: boolean;
  /** Brightness of its lights (1 normal, 0 dark, up to 2 blazing). */
  glow?: number;
  /** Extra tilt toward the camera (radians), added to the model's own. */
  tilt?: number;
  /** Ease toward `heading` at this rate (per second) instead of taking it as it is (for callers that flip at once). */
  turnRate?: number;
  /**
   * Parent units per model unit, instead of fitting `len` (for models that swap in place, like the
   * Petrel's stages, which must keep one size whatever their own bounds).
   */
  scale?: number;
  /** Put the model's own origin (not its middle) at x, y (with `scale`, for models that swap in place). */
  origin?: boolean;
  /** How many CSS pixels across it shows, when it has no Pixi parent (drawn with drawTo). */
  screenPx?: number;
  /** Extra scale for named joints, on top of the clip (Linnea's tail growing back). */
  shape?: Record<string, readonly [number, number, number]>;
  /** Keep note of where this point of a joint is drawn (a lure, the eyes), in `tracked`. */
  track?: { joint: string; at: readonly [number, number, number] };
}

export interface Creature3DOptions {
  /**
   * First guess at the cell size, in units of 64 px (1 tiny, 2 most creatures, 4 big ones). The cell
   * is then sized to how big the model is on screen, and is only held while it is on screen.
   */
  units?: 1 | 2 | 4;
  /** Optional upper cap on atlas cell size (in 64 px units) for this instance. */
  maxUnits?: 1 | 2 | 4 | 8 | 16;
  /** A face people look at closely (Linnea): twice the usual limit on phones. */
  close?: boolean;
  /** How far it turns toward the camera when facing left or right (radians). */
  turn?: number;
  /** How far it tilts its back toward the camera (radians). */
  tilt?: number;
  /** Colour: hue shift (radians), saturation and value multipliers. */
  look?: { hue?: number; sat?: number; val?: number };
  /** Bred traits, 0..2: which fins or shell it has, and which lights. */
  form?: { shape?: number; pattern?: number };
}

export class Creature3D {
  private static nextId = 1;
  private readonly uid = Creature3D.nextId++;
  readonly sprite: Sprite;
  private texture: Texture | null = null;
  private slot: Slot | null = null;
  private readonly guess: number;
  private readonly maxUnits: number;
  private readonly close: boolean;
  private offFor = 0;
  private model: Model | null = null;
  private clip = '';
  private clipT = 0;
  private prev = '';
  private prevT = 0;
  private fade = 1;
  private readonly look: [number, number, number];
  private readonly turn: number;
  private readonly tilt: number;
  private readonly form: { shape: number; pattern: number };
  /** Its lights keep their own colour whatever colour its skin is. */
  private readonly ownLights: boolean;
  /** The model's middle to its farthest corner, with the parts this one wears. */
  private half = 1;
  private dead = false;
  private heading = NaN;
  private needsDraw = true;
  private throttlePhase = 0;
  /** Body size in the parent (for fitting in a tank), set by the last render. */
  readonly bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  /** Where the frame's `track` point was last drawn, from the sprite's middle, in the parent's units (before the sprite's rotation). */
  readonly tracked = { x: 0, y: 0, known: false };

  /** True if 3D creatures are on (WebGL2, models bundled, not `?creatures3d=off`). */
  static enabled(): boolean {
    return !!atlas();
  }

  /** Reap stale slots and shrink the shared 3D atlas if demand dropped (e.g. closing Sanctuary). */
  static compactAtlas(): void {
    atlasMaybe?.compact(true);
  }

  /** Free a lazily loaded model's GPU buffers (e.g. fangfish when leaving the Trench). */
  static releaseModel(name: CreatureModel): void {
    atlasMaybe?.releaseModel(name);
  }

  /** True if the named model is currently resident in GPU memory. */
  static isModelLoaded(name: CreatureModel): boolean {
    return atlasMaybe?.hasLoadedModel(name) ?? false;
  }

  constructor(readonly name: CreatureModel, opts: Creature3DOptions = {}) {
    this.turn = opts.turn ?? 0.42;
    this.tilt = opts.tilt ?? 0.12;
    this.look = [opts.look?.hue ?? 0, opts.look?.sat ?? 1, opts.look?.val ?? 1];
    this.ownLights = !!opts.form;
    this.form = { shape: opts.form?.shape ?? 0, pattern: opts.form?.pattern ?? 0 };
    const A = atlas();
    this.sprite = new Sprite(Texture.EMPTY);
    this.sprite.anchor.set(0.5);
    this.sprite.visible = false;
    this.guess = opts.units ?? 2;
    this.close = !!opts.close;
    const most = this.close ? Math.min(16, MAX_UNITS * 2) : MAX_UNITS;
    this.maxUnits = Math.min(most, opts.maxUnits ?? most);
    this.throttlePhase = this.uid & 1;
    if (A) Creature3D.made.add(name);
  }

  /** Models something has asked to use, whether or not they have been fetched. */
  private static readonly made = new Set<CreatureModel>();
  private asked = false;

  /** Fetch the model the first time the creature is on screen; its 2D body stands in until then. */
  private want(): void {
    this.asked = true;
    void atlasMaybe?.model(this.name).then((m) => {
      if (this.dead || !m) return;
      this.model = m;
      this.half = m.half;
      const extra = m.prims.filter((p) => p.worn && wears(p, this.form.shape, this.form.pattern));
      if (extra.length) {
        const far = m.center.map((c, k) => Math.max(m.size[k] / 2, ...extra.map((p) => Math.max(c - p.lo[k], p.hi[k] - c))));
        this.half = Math.hypot(...far) * 1.1;
      }
    });
  }

  /**
   * Fetch, one at a time, the models of creatures that are out there but have not been seen, so they
   * are already in 3D when Kestrel meets them. Call once the paintings are in.
   */
  static async loadUnseen(): Promise<void> {
    // The saucer is a rare sight, and by far the biggest: last.
    const names = [...Creature3D.made].sort((a, b) => Number(a === 'ufo') - Number(b === 'ufo'));
    for (const n of names) await atlasMaybe?.model(n);
  }

  /** True once it can draw (its model has loaded). Asking counts as wanting it. */
  get ready(): boolean {
    if (!this.asked) this.want();
    return !!this.model && !!atlasMaybe;
  }

  /** Give the cell back to the atlas (off screen, or before taking one of another size). */
  private release(): void {
    if (this.slot) atlasMaybe?.free(this.slot);
    this.slot = null;
    this.sprite.texture = Texture.EMPTY;
    this.texture?.destroy(false);
    this.texture = null;
  }

  /** Immediately free this creature's atlas cell while its container is hidden or suspended. */
  releaseSlot(): void {
    this.release();
    this.sprite.visible = false;
  }

  /** Called by the atlas when reclaiming a stale slot or compacting the canvas. */
  reclaimSlot(): void {
    this.release();
    this.sprite.visible = false;
  }

  /** Take a cell of `units` (or the biggest smaller one that fits). */
  private take(A: Atlas, units: number): void {
    this.release();
    for (let u = units; u >= 1 && !this.slot; u /= 2) this.slot = A.alloc(u, this);
    if (!this.slot) return;
    const s = this.slot.units * UNIT;
    // A pixel in from each side: smoothing at the very edge would pick up a line from the next cell.
    this.texture = new Texture({ source: A.source, frame: new Rectangle(this.slot.x * UNIT + 1, this.slot.y * UNIT + 1, s - 2, s - 2) });
    this.sprite.texture = this.texture;
    this.needsDraw = true;
  }

  /** The atlas grew: the cell's place in it is the same, but its UVs change. */
  atlasResized(): void {
    this.texture?.updateUvs();
    this.needsDraw = true;
  }

  /** Has the clip (some models have no Lunge, say). */
  has(clip: string): boolean {
    return !!this.model?.clips.has(clip);
  }

  /** Length of a clip in seconds (0 if missing). */
  duration(clip: string): number {
    return this.model?.clips.get(clip)?.duration ?? 0;
  }

  /** Pose, draw into its cell, and place the sprite. Returns false (and hides it) if it cannot draw yet. */
  render(f: Creature3DFrame): boolean {
    if (!this.asked) this.want();
    const A = atlasMaybe;
    const m = this.model;
    if (!A || !m || !m.prims.length || this.dead) {
      this.sprite.visible = false;
      return false;
    }
    const gl = A.gl;
    // Clocks and cross-fade.
    const clip = m.clips.has(f.clip) ? f.clip : m.clips.has('Idle') ? 'Idle' : [...m.clips.keys()][0] ?? '';
    if (clip !== this.clip) {
      if (this.clip) {
        this.prev = this.clip;
        this.prevT = this.clipT;
        this.fade = 0;
      }
      this.clip = clip;
      this.clipT = 0;
    }
    const a = m.clips.get(this.clip);
    const b = this.fade < 1 ? m.clips.get(this.prev) : undefined;
    const step = f.dt * (f.rate ?? 1);
    if (a) {
      this.clipT = f.phase !== undefined ? Math.max(0, Math.min(1, f.phase)) * a.duration : (this.clipT + step) % a.duration;
    }
    if (b) this.prevT = (this.prevT + step) % b.duration;
    this.fade = Math.min(1, this.fade + f.dt / 0.22);
    const w = this.fade * this.fade * (3 - 2 * this.fade);

    // Facing: right is a little turned toward the camera, left the same from the other side.
    const target = Math.max(-1, Math.min(1, f.heading));
    if (f.turnRate === undefined || Number.isNaN(this.heading)) this.heading = target;
    else this.heading += (target - this.heading) * Math.min(1, f.dt * f.turnRate);
    const h = this.heading;
    const turn = this.turn;
    const phi = turn + (Math.PI - 2 * turn) * (1 - h) * 0.5;
    const tilt = this.tilt + (f.tilt ?? 0);
    const k = 1 / this.half;
    viewInto(A.view, -phi, tilt, k, m.center);

    // The cell's side in parent units (the model fits it whichever way it turns).
    const cell = f.scale !== undefined ? f.scale * 2 * this.half : (f.len / Math.max(1e-4, m.lenX)) * 2 * this.half;
    let x = f.x;
    let y = f.y;
    if (f.origin) {
      // The model's origin lands on (x, y): move the cell's middle by where the origin is in it.
      x = f.x - A.view[12] * cell * 0.5;
      y = f.y + A.view[13] * cell * 0.5;
    } else if (f.feet) {
      const v = A.view;
      const c = m.center;
      const vy = v[1] * c[0] + v[5] * m.minY + v[9] * c[2] + v[13];
      y = f.y + vy * cell * 0.5;
    }
    const len = f.scale !== undefined ? f.scale * m.lenX : f.len;
    const halfW = len * 0.52;
    const halfH = (len * m.lenY) / Math.max(1e-4, m.lenX) * 0.52;
    this.bounds.minX = x - halfW;
    this.bounds.maxX = x + halfW;
    this.bounds.minY = y - halfH;
    this.bounds.maxY = y + halfH;

    // How big it is on screen (by the parent's last transform; its y scale, which the turn squash
    // leaves alone), and whether it is on screen at all.
    let devPx: number;
    let on = true;
    const wt = this.sprite.parent?.worldTransform;
    if (wt) {
      const ps = Math.hypot(wt.c, wt.d);
      devPx = cell * ps * DPR;
      if (typeof innerWidth === 'number') {
        const sx = wt.a * x + wt.c * y + wt.tx;
        const sy = wt.b * x + wt.d * y + wt.ty;
        const r = cell * ps * 0.6 + 160;
        on = !(sx < -r || sy < -r || sx > innerWidth + r || sy > innerHeight + r) && ps > 1e-4;
      }
    } else devPx = f.screenPx !== undefined ? f.screenPx * DPR : this.guess * UNIT;

    // Off screen: keep the clocks running and skip the drawing; after a while give the cell back.
    if (!on) {
      this.offFor += f.dt;
      if (this.offFor > RELEASE_AFTER) this.release();
      this.sprite.visible = false;
      return true;
    }
    this.offFor = 0;
    // Bigger on screen: a bigger cell at once. Smaller: only once it is well under (no flip-flopping).
    const want = unitsFor(devPx, this.maxUnits);
    if (!this.slot || want > this.slot.units || want * 4 <= this.slot.units) this.take(A, want);
    if (!this.slot) {
      this.sprite.visible = false;
      return false;
    }
    this.slot.lastUsed = performance.now();
    const S = this.slot.units * UNIT;
    // Place the sprite: the cell is `cell` parent units across; undo the parent's turn squash.
    const sc = cell / S;
    const flip = f.flip ?? 1;
    const fx = Math.abs(flip) < 0.05 ? 0.05 * (flip < 0 ? -1 : 1) : flip;
    this.sprite.scale.set(sc / fx, sc);
    this.sprite.position.set(x, y);
    this.sprite.visible = true;

    // On mobile, throttle live offscreen re-renders for small/distant non-story creatures
    // (every 2nd frame, staggered by instance) when not mid-attack, turning, or cross-fading.
    const canThrottle = mobileProfile && !this.needsDraw && devPx < 140
      && f.phase === undefined && this.fade >= 1 && Math.abs(target - this.heading) < 0.12
      && this.name !== 'linnea' && this.name !== 'ufo' && !this.name.startsWith('petrel_');
    if (canThrottle) {
      this.throttlePhase = (this.throttlePhase + 1) & 1;
      if (this.throttlePhase !== 0) return true;
    }
    this.needsDraw = false;

    m.pose(a, this.clipT, b, this.prevT, w, f.shape ?? STRETCH[this.name]?.[this.form.shape]);
    const spot = f.track ? m.names.indexOf(f.track.joint) * 16 : -1;
    if (f.track && spot >= 0) {
      const W = m.world, V = A.view, [u, v, q] = f.track.at;
      const mx = W[spot] * u + W[spot + 4] * v + W[spot + 8] * q + W[spot + 12];
      const my = W[spot + 1] * u + W[spot + 5] * v + W[spot + 9] * q + W[spot + 13];
      const mz = W[spot + 2] * u + W[spot + 6] * v + W[spot + 10] * q + W[spot + 14];
      this.tracked.x = (V[0] * mx + V[4] * my + V[8] * mz + V[12]) * cell * 0.5;
      this.tracked.y = -(V[1] * mx + V[5] * my + V[9] * mz + V[13]) * cell * 0.5;
      this.tracked.known = true;
    }
    const px = this.slot.x * UNIT;
    const py = A.canvas.height - this.slot.y * UNIT - S;
    gl.viewport(px, py, S, S);
    gl.scissor(px, py, S, S);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.useProgram(A.prog);
    const L = A.loc;
    gl.uniformMatrix4fv(L.uView, false, A.view);
    gl.uniformMatrix4fv(L.uProj, false, A.proj);
    gl.uniformMatrix4fv(L.uJoint, false, m.jointBuf);
    gl.uniform1f(L.uPx, 2 / S);
    gl.uniform3f(L.uLook, this.look[0], this.look[1], this.look[2]);
    gl.uniform1f(L.uGlow, f.glow ?? 1);
    if (m.tex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, m.tex);
      gl.uniform1i(L.uTex, 0);
      gl.uniform1f(L.uHasTex, 1);
    } else {
      gl.uniform1f(L.uHasTex, 0);
    }

    // Ink outline, lit surfaces, then the see-through parts (jelly, glass) on top.
    gl.cullFace(gl.FRONT);
    gl.uniform1f(L.uMode, 1);
    // About 1.2 device px for small ones up to 3 for a hunter filling the screen, whatever the cell.
    // Textured organic models (e.g. Stelly) use a gentler outline so fine fin silhouettes stay crisp.
    const outlineMul = m.tex || this.close ? 0.52 : 1;
    gl.uniform1f(L.uOutline, Math.min(3, 1.2 + devPx / 450) * outlineMul * (S / Math.max(16, devPx)));
    this.draw(gl, A, m, (p) => p.outline);
    gl.cullFace(gl.BACK);
    gl.uniform1f(L.uOutline, 0);
    gl.uniform1f(L.uMode, 0);
    this.draw(gl, A, m, (p) => !p.see);
    if (m.prims.some((p) => p.see)) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.uniform1f(L.uMode, 2);
      this.draw(gl, A, m, (p) => p.see);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
    A.touch();
    return true;
  }

  private hidden: Container[] = [];
  /**
   * Draw inside an existing 2D view (the sprite joins it): while the model shows, the view's
   * other children hide, and they come back if it stops drawing.
   */
  renderIn(view: Container, f: Creature3DFrame): boolean {
    if (this.sprite.parent !== view) view.addChild(this.sprite);
    const shown = this.render(f);
    if (shown) {
      for (const ch of view.children) {
        if (ch !== this.sprite && ch.visible) {
          ch.visible = false;
          this.hidden.push(ch);
        }
      }
    } else if (this.hidden.length) {
      for (const ch of this.hidden) if (!ch.destroyed) ch.visible = true;
      this.hidden = [];
    }
    return shown;
  }

  /**
   * Draw into a 2D canvas (the voyage cutscene) instead of a Pixi view: renders as `render` does
   * (in the context's current transform, with `screenPx` for its size), then copies its cell over.
   * Returns false when it cannot draw yet, so the caller can fall back to its own art.
   */
  drawTo(ctx: CanvasRenderingContext2D, f: Creature3DFrame): boolean {
    if (this.sprite.parent) this.sprite.removeFromParent();
    if (!this.render(f) || !this.slot || !atlasMaybe) return false;
    const S = this.slot.units * UNIT;
    const cell = this.sprite.scale.y * S;
    ctx.drawImage(atlasMaybe.canvas, this.slot.x * UNIT, this.slot.y * UNIT, S, S,
      this.sprite.x - cell / 2, this.sprite.y - cell / 2, cell, cell);
    return true;
  }

  private draw(gl: WebGL2RenderingContext, A: Atlas, m: Model, pick: (p: Prim) => boolean): void {
    const L = A.loc;
    for (const p of m.prims) {
      if (!pick(p) || !wears(p, this.form.shape, this.form.pattern)) continue;
      gl.uniform4fv(L.uBase, p.base);
      gl.uniform3fv(L.uEmit, p.emit);
      if (this.ownLights) {
        const lit = p.emit[0] + p.emit[1] + p.emit[2] > 0;
        gl.uniform3f(L.uLook, lit ? 0 : this.look[0], lit ? 1 : this.look[1], lit ? 1 : this.look[2]);
      }
      gl.uniform1f(L.uMetal, p.metal);
      gl.uniform1f(L.uRough, p.rough);
      gl.bindVertexArray(p.vao);
      gl.drawElements(gl.TRIANGLES, p.count, p.indexType, 0);
    }
  }

  destroy(): void {
    this.dead = true;
    this.release();
    this.sprite.destroy();
  }
}
