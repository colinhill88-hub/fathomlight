import { Sprite, Texture } from 'pixi.js';
import type { KitLook } from './diver';

/**
 * Zero-dependency WebGL2 Painterly 3D GLB Renderer for Kestrel.
 *
 * Automatically activates when `src/art/kestrel/kestrel3d.glb` is present
 * (unless `?kestrel3d=off` is in the URL). Renders Kestrel onto a transparent
 * offscreen 256×256 WebGL2 canvas using a custom storybook watercolor-toon +
 * inverted-hull ink-outline shader, then feeds that texture straight into
 * PixiJS's `Diver.view` and `Walker.view` so Kestrel looks identical outdoors
 * and indoors while still receiving all real-time underwater caustics, optical
 * refraction, depth fog, helmet lamp shadows, and bloom!
 */

const glbFiles = import.meta.glob<string>('../art/kestrel/kestrel3d.glb', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

const CANVAS_SIZE = 384;

interface GltfNode {
  name?: string;
  mesh?: number;
  children?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  matrix?: number[];
}

interface GltfJson {
  buffers?: { byteLength: number }[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
  accessors?: {
    bufferView?: number;
    byteOffset?: number;
    componentType: number;
    count: number;
    type: string;
    min?: number[];
    max?: number[];
  }[];
  nodes?: GltfNode[];
  meshes?: {
    name?: string;
    primitives: {
      attributes: Record<string, number>;
      indices?: number;
      material?: number;
    }[];
  }[];
  materials?: {
    emissiveFactor?: number[];
    pbrMetallicRoughness?: {
      baseColorFactor?: number[];
      baseColorTexture?: { index: number };
    };
  }[];
  textures?: { source?: number }[];
  images?: { bufferView?: number; mimeType?: string }[];
}

type LimbRole = 'body' | 'head' | 'armL' | 'armR' | 'foreL' | 'foreR' | 'legL' | 'legR' | 'shinL' | 'shinR';

interface JointLink {
  mat: Float32Array;
  role: LimbRole;
  gearTag: string | null;
}

interface DrawPrim {
  vao: WebGLVertexArrayObject;
  count: number;
  indexType: number;
  indexed: boolean;
  tex: WebGLTexture | null;
  baseColor: [number, number, number, number];
  emissive: [number, number, number];
  /** Hierarchical ancestor joint chain (root -> limb -> sub-joint) for true multi-joint animation! */
  chain: JointLink[];
  /** Optional `Gear_*` tag from Blender node name (null = core body part always visible). */
  gearTag: string | null;
}

export interface Kestrel3DPose {
  /** 'swim' (default), 'walk' (base / wrecks / mag-boots), or 'climb' (ladder). */
  mode?: 'swim' | 'walk' | 'climb';
  /** -1 left, +1 right */
  face: number;
  /** Swim travel pitch in radians (+ down, - up) or walk lean angle */
  pitch: number;
  /** 0..1 movement blend (swim speed or walk speed) */
  swimBlend: number;
  /** 0..1 sprint/run blend (0 = walk, 1 = full athletic run) */
  runBlend?: number;
  /** Continuous kick or walk stride phase (radians) */
  kick: number;
  /** Breathing heave (-1..1) */
  heave: number;
  /** True while treading water at the surface */
  surfaced: boolean;
  /** True while digging/harvesting a material or working at a point */
  working?: boolean;
  /** Continuous clock (seconds) for work/dig animations */
  time?: number;
  /** Equipped upgrades from Diver/Walker so every unlocked 3D gear piece renders live. */
  kit?: KitLook;
}

const VERT_BODY = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUV;
uniform mat4 uMVP;
uniform mat3 uNormalMat;
uniform float uKick;
uniform float uSwim;
uniform float uWave;
out vec3 vNorm;
out vec2 vUV;
out vec3 vObjPos;
void main() {
  vec3 p = aPos;
  if (uWave > 0.5) {
    float legMask = smoothstep(0.05, -0.45, p.y);
    p.z += sin(uKick + p.y * 5.5) * 0.045 * legMask * (0.35 + uSwim * 0.85);
  }
  gl_Position = uMVP * vec4(p, 1.0);
  vNorm = normalize(uNormalMat * aNorm);
  vUV = aUV;
  vObjPos = aPos;
}
`;

const FRAG_BODY = `#version 300 es
precision highp float;
in vec3 vNorm;
in vec2 vUV;
in vec3 vObjPos;
uniform sampler2D uTex;
uniform float uHasTex;
uniform vec4 uBaseColor;
uniform vec3 uEmissive;
out vec4 fragColor;
float pHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float pNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(pHash(i), pHash(i + vec3(1,0,0)), f.x), mix(pHash(i + vec3(0,1,0)), pHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(pHash(i + vec3(0,0,1)), pHash(i + vec3(1,0,1)), f.x), mix(pHash(i + vec3(0,1,1)), pHash(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}
void main() {
  vec4 albedo = uHasTex > 0.5 ? texture(uTex, vUV) * uBaseColor : uBaseColor;
  if (albedo.a < 0.1) discard;
  vec3 N = normalize(vNorm);

  // Material-aware procedural painted art layer:
  // 1) Stretched directional gouache brushstrokes + fine canvas weave grain
  float strokeA = pNoise(vObjPos * vec3(11.0, 22.0, 11.0));
  float strokeB = pNoise(vObjPos * vec3(32.0, 16.0, 32.0) + 4.3);
  float grain = pNoise(vObjPos * 68.0);
  float brush = strokeA * 0.55 + strokeB * 0.30 + grain * 0.15;
  float patina = smoothstep(0.28, 0.74, brush);

  // Detect warm brass/gold vs teal canvas vs warm skin for tailored painted brushwork!
  float isBrass = smoothstep(0.08, 0.28, albedo.r - albedo.b) * smoothstep(0.32, 0.65, albedo.g);
  float isTeal = smoothstep(0.02, 0.18, albedo.g - albedo.r);
  float isSkin = smoothstep(0.68, 0.85, albedo.r) * smoothstep(0.45, 0.72, albedo.g) * (1.0 - isTeal);

  // Richer hand-painted pigment shift (verdigris patina in brass crevices, woven highlights on canvas)
  vec3 coolPigment = mix(albedo.rgb * vec3(0.84, 0.88, 0.90), albedo.rgb * vec3(0.62, 0.78, 0.72), isBrass * 0.45);
  vec3 warmPigment = mix(albedo.rgb * vec3(1.10, 1.06, 0.98), albedo.rgb * vec3(1.18, 1.12, 0.92), isBrass * 0.65);
  vec3 painted = mix(coolPigment, warmPigment, patina);
  // Subtle canvas cross-weave texture on teal suit fabric
  float weave = (sin(vObjPos.x * 165.0) * sin(vObjPos.y * 165.0)) * 0.032 * isTeal;
  painted += vec3(weave);

  // Warm sunlit top-right key light + cool ocean turquoise bounce from below
  vec3 L = normalize(vec3(0.40, 0.76, 0.58));
  float ndl = dot(N, L);
  // Soft painterly 3-tone watercolor wrap shading (warmer subsurface lift on skin/face!)
  float wrap = ndl * 0.5 + 0.5 + (brush - 0.5) * 0.10;
  float band = smoothstep(0.18, 0.35, wrap) * 0.44 + smoothstep(0.54, 0.74, wrap) * 0.34 + 0.32;
  vec3 shadowCol = mix(vec3(0.32, 0.48, 0.54), vec3(0.76, 0.58, 0.52), isSkin * 0.75);
  vec3 midCol = vec3(0.96, 0.96, 0.92);
  vec3 hiCol = vec3(1.13, 1.07, 0.95);
  vec3 lightCol = mix(shadowCol, mix(midCol, hiCol, smoothstep(0.60, 0.90, wrap)), band);

  // Warm painted specular brush highlight (brighter on brass/gold helmet & buckles!)
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(0.0, dot(N, H)), mix(14.0, 26.0, isBrass)) * mix(0.12, 0.42, isBrass) * patina;
  // Cool sea-floor bounce on undersides
  float bounce = max(0.0, -N.y) * 0.20;
  lightCol += vec3(0.18, 0.50, 0.52) * bounce;

  // Storybook inner ink-edge contour + Fresnel watercolor rim light
  vec3 V = vec3(0.0, 0.0, 1.0);
  float ndv = max(0.0, dot(N, V));
  float innerInk = smoothstep(0.14, 0.34, ndv);
  float rim = pow(1.0 - ndv, 2.7) * 0.24 * innerInk;
  vec3 col = painted * lightCol + vec3(1.0, 0.94, 0.78) * spec + vec3(0.76, 0.94, 0.92) * rim + uEmissive;
  // Subtle hand-inked crevice/edge darkening along grazing angles (never muddy on emissives)
  float isGlow = clamp(length(uEmissive) * 2.0, 0.0, 1.0);
  col = mix(col * vec3(0.45, 0.52, 0.54), col, mix(innerInk, 1.0, isGlow));
  fragColor = vec4(col, 1.0);
}
`;

const VERT_OUTLINE = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
uniform mat4 uMVP;
uniform float uKick;
uniform float uSwim;
uniform float uWave;
uniform float uOutline;
void main() {
  vec3 p = aPos;
  if (uWave > 0.5) {
    float legMask = smoothstep(0.05, -0.45, p.y);
    p.z += sin(uKick + p.y * 5.5) * 0.045 * legMask * (0.35 + uSwim * 0.85);
  }
  p += normalize(aNorm) * uOutline;
  gl_Position = uMVP * vec4(p, 1.0);
}
`;

const FRAG_OUTLINE = `#version 300 es
precision highp float;
out vec4 fragColor;
void main() {
  fragColor = vec4(0.08, 0.14, 0.16, 1.0);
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

/** Minimal column-major 4x4 matrix math (zero dependencies). */
function mat4Identity(): Float32Array {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

function mat4Mul(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

function mat4Ortho(l: number, r: number, b: number, t: number, n: number, f: number): Float32Array {
  const o = new Float32Array(16);
  o[0] = 2 / (r - l);
  o[5] = 2 / (t - b);
  o[10] = -2 / (f - n);
  o[12] = -(r + l) / (r - l);
  o[13] = -(t + b) / (t - b);
  o[14] = -(f + n) / (f - n);
  o[15] = 1;
  return o;
}

function mat4RotX(a: number): Float32Array {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
}

function mat4RotY(a: number): Float32Array {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}

function mat4RotZ(a: number): Float32Array {
  const c = Math.cos(a), s = Math.sin(a);
  return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

function mat4TranslateScale(tx: number, ty: number, tz: number, sc: number): Float32Array {
  return new Float32Array([sc, 0, 0, 0, 0, sc, 0, 0, 0, 0, sc, 0, tx * sc, ty * sc, tz * sc, 1]);
}

function mat4FromTRS(t?: number[], r?: number[], s?: number[]): Float32Array {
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

function mat3FromMat4(m: Float32Array): Float32Array {
  return new Float32Array([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]);
}

function transformPoint(m: Float32Array, x: number, y: number, z: number): [number, number, number] {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function roleFromName(name?: string): LimbRole {
  const n = (name ?? '').toLowerCase();
  if (n.startsWith('gear_')) return 'body';
  if (n.includes('head') || n.includes('helmet')) return 'head';
  if (n.includes('forel') || n.includes('fore_l')) return 'foreL';
  if (n.includes('forer') || n.includes('fore_r')) return 'foreR';
  if (n.includes('arml') || n.includes('arm_l') || n.includes('arm.l')) return 'armL';
  if (n.includes('armr') || n.includes('arm_r') || n.includes('arm.r')) return 'armR';
  if (n.includes('shinl') || n.includes('shin_l')) return 'shinL';
  if (n.includes('shinr') || n.includes('shin_r')) return 'shinR';
  if (n.includes('legl') || n.includes('leg_l') || n.includes('leg.l')) return 'legL';
  if (n.includes('legr') || n.includes('leg_r') || n.includes('leg.r')) return 'legR';
  return 'body';
}

function gearTagFromName(name?: string): string | null {
  if (!name || !name.startsWith('Gear_')) return null;
  return name;
}

/** Decide whether a named 3D gear node should be visible for the player's current unlocked KitLook & mode. */
function isGearVisible(tag: string | null, kit: KitLook | undefined, mode: 'swim' | 'walk' | 'climb'): boolean {
  if (!tag) return true;
  if (tag === 'Gear_FinL' || tag === 'Gear_FinR') return mode === 'swim';
  if (tag === 'Gear_WalkBootL' || tag === 'Gear_WalkBootR') return mode !== 'swim';
  if (!kit) return tag === 'Gear_Tank1' || tag === 'Gear_Tank2';
  switch (tag) {
    case 'Gear_Tank0': return kit.tanks <= 0;
    case 'Gear_Tank1': return kit.tanks >= 1;
    case 'Gear_Tank2': return kit.tanks >= 2;
    case 'Gear_Tank3': return kit.tanks >= 3;
    case 'Gear_Tank4': return kit.tanks >= 4;
    case 'Gear_Spear': return !!kit.spear;
    case 'Gear_Jar': return !!kit.jar;
    case 'Gear_Satchel': return !!kit.satchel;
    case 'Gear_Flare': return !!kit.flare;
    case 'Gear_Thruster1': return kit.thruster === 1;
    case 'Gear_Thruster2': return kit.thruster >= 2;
    case 'Gear_PSuit1': return kit.psuit === 1;
    case 'Gear_PSuit2': return kit.psuit >= 2;
    case 'Gear_Resonator': return !!kit.resonator;
    case 'Gear_Dash': return !!kit.dash;
    case 'Gear_Cowl': return !!kit.cowl;
    case 'Gear_Visor': return !!kit.visor;
    case 'Gear_Dart': return !!kit.dart;
    case 'Gear_Rivet1': return !!kit.rivet && !kit.rivet2;
    case 'Gear_Rivet2': return !!kit.rivet2;
    case 'Gear_BootsL':
    case 'Gear_BootsR': return !!kit.boots;
    default: return true;
  }
}

function numComponents(type: string): number {
  return type === 'VEC2' ? 2 : type === 'VEC3' ? 3 : type === 'VEC4' ? 4 : 1;
}

function readFloatAccessor(json: GltfJson, bin: Uint8Array, idx: number): Float32Array {
  const acc = json.accessors![idx];
  const bv = json.bufferViews![acc.bufferView!];
  const comp = numComponents(acc.type);
  const stride = bv.byteStride || comp * 4;
  const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const out = new Float32Array(acc.count * comp);
  for (let i = 0; i < acc.count; i++) {
    const off = start + i * stride;
    for (let k = 0; k < comp; k++) out[i * comp + k] = dv.getFloat32(off + k * 4, true);
  }
  return out;
}

export class Kestrel3D {
  readonly sprite: Sprite;
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext | null;
  private readonly tex: Texture;
  private bodyProg: WebGLProgram | null = null;
  private outProg: WebGLProgram | null = null;
  private prims: DrawPrim[] = [];
  private normMat = mat4Identity();
  private normScale = 1;
  private articulated = false;
  private _ready = false;
  /** Smooth 3D yaw angle in radians (heroic 3/4 view toward viewer so Kestrel's face is always visible!). */
  private yaw = Math.PI * 0.34;
  private smoothTilt = 0;

  get ready(): boolean {
    return this._ready;
  }

  /** True if a bundled `kestrel3d.glb` exists and isn't disabled by `?kestrel3d=off`. */
  static hasModel(): boolean {
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('kestrel3d') === 'off') return false;
    return Object.keys(glbFiles).length > 0;
  }

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = CANVAS_SIZE;
    this.canvas.height = CANVAS_SIZE;
    this.gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true });
    this.tex = Texture.from(this.canvas);
    this.sprite = new Sprite(this.tex);
    this.sprite.anchor.set(0.5, 0.5);
    this.sprite.visible = false;

    const url = Object.values(glbFiles)[0];
    if (url && this.gl && Kestrel3D.hasModel()) {
      void this.loadGlb(url);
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
      while (offset < buf.byteLength) {
        const len = dv.getUint32(offset, true);
        const type = dv.getUint32(offset + 4, true);
        offset += 8;
        if (type === 0x4e4f534a) {
          json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, offset, len))) as GltfJson;
        } else if (type === 0x004e4942) {
          bin = new Uint8Array(buf, offset, len);
        }
        offset += len;
      }
      if (!json || !bin || !json.meshes?.length) return;

      this.bodyProg = linkProgram(gl, VERT_BODY, FRAG_BODY);
      this.outProg = linkProgram(gl, VERT_OUTLINE, FRAG_OUTLINE);

      // Decode any embedded baseColor textures.
      const glTextures: (WebGLTexture | null)[] = [];
      for (const img of json.images ?? []) {
        if (img.bufferView === undefined) {
          glTextures.push(null);
          continue;
        }
        const bv = json.bufferViews![img.bufferView];
        const slice = bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
        const blob = new Blob([slice as BlobPart], { type: img.mimeType ?? 'image/png' });
        const bmp = await createImageBitmap(blob);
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

      // Build hierarchical joint chains (root -> hip -> knee -> ankle, shoulder -> elbow) from glTF nodes.
      const entries: { meshIdx: number; chain: JointLink[]; worldMat: Float32Array; gearTag: string | null }[] = [];
      if (json.nodes?.length) {
        const childSet = new Set<number>();
        for (const n of json.nodes) for (const c of n.children ?? []) childSet.add(c);
        const visit = (idx: number, parentWorld: Float32Array, parentChain: JointLink[]) => {
          const n = json!.nodes![idx];
          const local = n.matrix ? new Float32Array(n.matrix) : mat4FromTRS(n.translation, n.rotation, n.scale);
          const world = mat4Mul(parentWorld, local);
          const role = roleFromName(n.name);
          const gearTag = gearTagFromName(n.name);
          const chain = [...parentChain, { mat: local, role, gearTag }];
          if (n.mesh !== undefined) {
            entries.push({ meshIdx: n.mesh, chain, worldMat: world, gearTag });
          }
          for (const c of n.children ?? []) visit(c, world, chain);
        };
        for (let i = 0; i < json.nodes.length; i++) {
          if (!childSet.has(i)) visit(i, mat4Identity(), []);
        }
      } else {
        for (let i = 0; i < json.meshes.length; i++) {
          const id = mat4Identity();
          entries.push({
            meshIdx: i,
            chain: [{ mat: id, role: roleFromName(json.meshes[i].name), gearTag: null }],
            worldMat: id,
            gearTag: null,
          });
        }
      }

      this.articulated = entries.some((e) => e.chain.some((c) => c.role !== 'body'));

      // Compute bounding box from core body meshes (so unlocking big back gear never shrinks Kestrel!).
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

      for (const entry of entries) {
        const mesh = json.meshes[entry.meshIdx];
        if (!mesh) continue;
        for (const prim of mesh.primitives) {
          if (prim.attributes.POSITION === undefined) continue;
          const pos = readFloatAccessor(json, bin, prim.attributes.POSITION);
          if (!entry.gearTag) {
            for (let i = 0; i < pos.length; i += 3) {
              const [wx, wy, wz] = transformPoint(entry.worldMat, pos[i], pos[i + 1], pos[i + 2]);
              if (wx < minX) minX = wx;
              if (wx > maxX) maxX = wx;
              if (wy < minY) minY = wy;
              if (wy > maxY) maxY = wy;
              if (wz < minZ) minZ = wz;
              if (wz > maxZ) maxZ = wz;
            }
          }
          const norm = prim.attributes.NORMAL !== undefined
            ? readFloatAccessor(json, bin, prim.attributes.NORMAL)
            : new Float32Array(pos.length).fill(1);
          const uv = prim.attributes.TEXCOORD_0 !== undefined
            ? readFloatAccessor(json, bin, prim.attributes.TEXCOORD_0)
            : new Float32Array((pos.length / 3) * 2);

          const vao = gl.createVertexArray()!;
          gl.bindVertexArray(vao);

          const bindAttr = (loc: number, data: Float32Array, size: number) => {
            const b = gl.createBuffer()!;
            gl.bindBuffer(gl.ARRAY_BUFFER, b);
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
          };
          bindAttr(0, pos, 3);
          bindAttr(1, norm, 3);
          bindAttr(2, uv, 2);

          let indexed = false;
          let count = pos.length / 3;
          let indexType: number = gl.UNSIGNED_SHORT;
          if (prim.indices !== undefined) {
            const acc = json.accessors![prim.indices];
            const bv = json.bufferViews![acc.bufferView!];
            const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
            const ib = gl.createBuffer()!;
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
            const bpe = acc.componentType === 5125 ? 4 : 2;
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, bin.subarray(start, start + acc.count * bpe), gl.STATIC_DRAW);
            indexed = true;
            count = acc.count;
            indexType = acc.componentType === 5125 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
          }
          gl.bindVertexArray(null);

          const matDef = prim.material !== undefined ? json.materials?.[prim.material] : undefined;
          const pbr = matDef?.pbrMetallicRoughness;
          const bf = pbr?.baseColorFactor ?? [1, 1, 1, 1];
          const ef = matDef?.emissiveFactor ?? [0, 0, 0];
          const texIdx = pbr?.baseColorTexture?.index;
          const imgIdx = texIdx !== undefined ? json.textures?.[texIdx]?.source : undefined;
          const tex = imgIdx !== undefined ? (glTextures[imgIdx] ?? null) : null;

          this.prims.push({
            vao,
            count,
            indexType,
            indexed,
            tex,
            baseColor: [bf[0] ?? 1, bf[1] ?? 1, bf[2] ?? 1, bf[3] ?? 1],
            emissive: [ef[0] ?? 0, ef[1] ?? 0, ef[2] ?? 0],
            chain: entry.chain,
            gearTag: entry.gearTag,
          });
        }
      }

      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const maxSpan = Math.max(0.001, maxX - minX, maxY - minY, maxZ - minZ);
      this.normScale = 1.48 / maxSpan;
      this.normMat = mat4TranslateScale(-cx, -cy, -cz, this.normScale);
      this._ready = this.prims.length > 0;
      this.sprite.visible = this._ready;
      this.sprite.width = 112;
      this.sprite.height = 112;
    } catch (err) {
      console.warn('Kestrel3D could not load kestrel3d.glb; staying on 2D Kestrel.', err);
    }
  }

  /**
   * Local articulation transform for every joint in the 3-level kinematic skeleton
   * (Shoulder -> Elbow, Hip -> Knee -> Ankle Flipper).
   * Positive X rotation swings hanging limbs backward (-Z); negative X swings forward (+Z).
   */
  private jointAnimMatrix(role: LimbRole, gearTag: string | null, pose: Kestrel3DPose): Float32Array {
    if (!this.articulated) return mat4Identity();
    const k = pose.kick;
    const sw = pose.swimBlend;
    const mode = pose.mode ?? 'swim';

    // Ankle-pivoted swim flippers: natural toe-pointed forward angle + supple water-drag S-wave whip!
    if (gearTag === 'Gear_FinL' || gearTag === 'Gear_FinR') {
      const phase = gearTag === 'Gear_FinL' ? 0 : Math.PI;
      const whip = -0.14 - Math.sin(k * 0.85 + phase - 1.55) * (pose.surfaced ? 0.34 : 0.20 + sw * 0.44);
      return mat4RotX(whip);
    }
    if (role === 'body') return mat4Identity();

    if (mode === 'walk' || mode === 'climb') {
      const run = mode === 'walk' ? (pose.runBlend ?? 0) : 0;
      if (role === 'head') {
        // Keep helmet level and looking straight ahead while running (never staring at the floor!)
        const headLevel = mode === 'climb' ? -0.18 : -run * 0.05 + Math.sin(k * 2) * (0.02 + run * 0.025) * sw;
        return mat4RotX(headLevel);
      }
      if (role === 'armL' || role === 'armR') {
        const phase = role === 'armL' ? Math.PI : 0;
        if (mode === 'climb') return mat4RotX(-1.15 + Math.sin(k + phase) * 0.42);
        // Crisp, balanced runner arm pump vs relaxed walking swing
        const amp = (0.34 + run * 0.54) * sw;
        return mat4RotX(Math.sin(k + phase) * amp - run * 0.08);
      }
      if (role === 'foreL' || role === 'foreR') {
        if (mode === 'climb') return mat4RotX(-0.65);
        // Elbows bend cleanly to ~85° while running, stay relaxed while walking
        return mat4RotX(-(0.18 + 0.20 * sw + run * 0.85));
      }
      if (role === 'legL' || role === 'legR') {
        const phase = role === 'legL' ? 0 : Math.PI;
        const amp = mode === 'climb' ? 0.44 : (0.46 + run * 0.44) * sw;
        return mat4RotX(Math.sin(k + phase) * amp - run * 0.08);
      }
      // Knees (shinL / shinR): crisp high-knee & heel-kick pump when running
      const phase = role === 'shinL' ? 0 : Math.PI;
      const bend = Math.max(0, -Math.sin(k + phase - 0.30)) * (mode === 'climb' ? 0.58 : (0.46 + run * 0.74) * sw);
      return mat4RotX(bend);
    }

    // Swimming mode — digging/harvesting materials
    if (pose.working) {
      const t = pose.time ?? k;
      if (role === 'head') return mat4RotX(0.22 + Math.sin(t * 5.5) * 0.05);
      if (role === 'armL' || role === 'armR') {
        const side = role === 'armL' ? -1 : 1;
        const dig = t * 11.0 + (side < 0 ? 0 : Math.PI);
        return mat4Mul(mat4RotZ(-side * 0.10), mat4RotX(-0.78 + Math.sin(dig) * 0.34));
      }
      if (role === 'foreL' || role === 'foreR') {
        const side = role === 'foreL' ? -1 : 1;
        const dig = t * 11.0 + (side < 0 ? 0 : Math.PI);
        return mat4RotX(-0.68 + Math.cos(dig) * 0.28);
      }
      if (role === 'legL' || role === 'legR') {
        const phase = role === 'legL' ? 0 : Math.PI;
        return mat4RotX(Math.sin(k * 0.8 + phase) * 0.18);
      }
      const phase = role === 'shinL' ? 0 : Math.PI;
      return mat4RotX(0.24 + Math.max(0, Math.sin(k * 0.8 + phase - 0.8)) * 0.22);
    }

    // Swimming mode — calm, buoyant, realistic GTA-6-style scuba swimming!
    if (role === 'head') {
      const lookUp = pose.surfaced ? 0.04 : -sw * 0.42 + Math.sin(k * 0.4) * 0.03;
      return mat4RotX(lookUp);
    }
    if (role === 'armL' || role === 'armR') {
      const side = role === 'armL' ? -1 : 1;
      // Deliberate, unhurried underwater breaststroke + relaxed hovering scull
      const b = k * 0.42;
      const reach = 0.5 + 0.5 * Math.cos(b); // 1 = forward glide, 0 = pulled back
      const sweep = Math.max(0, Math.sin(b)); // 1 = wide power pull
      const hoverX = -0.18 + Math.sin(b) * 0.14;
      const swimX = -(1.05 * reach - 0.30 * (1 - reach));
      const pitchX = hoverX * (1 - sw) + swimX * sw;
      const flareZ = side * (0.14 * (1 - sw) + (0.08 + 0.62 * sweep) * sw);
      const twistY = -side * 0.24 * sweep * sw;
      return mat4Mul(mat4RotZ(flareZ), mat4Mul(mat4RotX(pitchX), mat4RotY(twistY)));
    }
    if (role === 'foreL' || role === 'foreR') {
      // Relaxed bent elbows: tucked comfortably forward while hovering,
      // bending smoothly into the pull and extending on the forward glide!
      const b = k * 0.42;
      const pull = 0.5 - 0.5 * Math.cos(b - 0.45);
      const hoverBend = -0.78 - Math.sin(b) * 0.12;
      const swimBend = -(0.28 + 0.72 * pull);
      return mat4RotX(hoverBend * (1 - sw) + swimBend * sw);
    }
    if (role === 'legL' || role === 'legR') {
      // Calm, weighty scuba flutter-kick from the hips
      const phase = role === 'legL' ? 0 : Math.PI;
      const kickAmp = pose.surfaced ? 0.24 : 0.14 + sw * 0.34;
      return mat4RotX(Math.sin(k * 0.85 + phase) * kickAmp);
    }
    // Knees (shinL / shinR): bend softly backward (+X) on upbeat, whip straight on downbeat!
    const phase = role === 'shinL' ? 0 : Math.PI;
    const kneeWave = 0.5 + 0.5 * Math.sin(k * 0.85 + phase - 0.85);
    const hoverKnee = 0.34;
    const swimKnee = 0.08 + kneeWave * kneeWave * (0.44 + sw * 0.22);
    return mat4RotX(hoverKnee * (1 - sw) + swimKnee * sw);
  }

  /** Update 3D orientation & render Kestrel to the PixiJS texture. */
  render(dt: number, pose: Kestrel3DPose): void {
    const gl = this.gl;
    if (!this._ready || !gl || !this.bodyProg || !this.outProg) return;
    const mode = pose.mode ?? 'swim';

    // Heroic 3/4 camera-facing yaw (~61°): swings smoothly through 0 (facing viewer!) on turns
    // and keeps Kestrel's smiling face inside the helmet clearly visible at all times!
    const targetYaw = mode === 'climb'
      ? Math.PI * 0.82
      : pose.face >= 0 ? Math.PI * 0.34 : -Math.PI * 0.34;
    this.yaw += (targetYaw - this.yaw) * Math.min(1, dt * 8.0);

    // Body tilt:
    // - Walk/climb: upright with subtle forward lean (`-pose.pitch * 0.45`).
    // - Swim: tracks exact dive/climb velocity vector!
    //   When facing right, negative Z rotation tilts head (+Y) clockwise toward +X (horizontal)
    //   and past -PI/2 toward -Y (diving head-first DOWN when pitch > 0!).
    let targetTilt: number;
    if (mode === 'walk' || mode === 'climb') {
      const run = mode === 'walk' ? (pose.runBlend ?? 0) : 0;
      // Keep running upright & balanced (~5-7° subtle forward lean instead of tipping face-first!)
      const walkLean = Math.max(-0.06, Math.min(0.11, pose.pitch * 0.18 + run * 0.065));
      targetTilt = mode === 'climb' ? 0 : -walkLean;
    } else if (pose.surfaced) {
      targetTilt = -0.14;
    } else {
      const cruiseTilt = 0.40 + pose.swimBlend * 1.05; // 0.40 rad hovering -> 1.45 rad (~83°) horizontal swim
      const diveFollow = pose.pitch * (0.78 + pose.swimBlend * 0.26); // +pitch = diving down -> tilts further head-down!
      targetTilt = -(cruiseTilt + diveFollow);
    }
    this.smoothTilt += (targetTilt - this.smoothTilt) * Math.min(1, dt * 8.5);

    const tiltZ = pose.face >= 0 ? this.smoothTilt : -this.smoothTilt;
    const rollX = mode === 'swim' ? Math.sin(pose.kick) * 0.05 * pose.swimBlend : 0;
    const bodyRot = mat4Mul(mat4RotZ(tiltZ), mat4Mul(mat4RotX(rollX), mat4RotY(this.yaw)));
    const proj = mat4Ortho(-1.26, 1.26, -1.26, 1.26, -4, 4);
    const vpBody = mat4Mul(proj, mat4Mul(bodyRot, this.normMat));
    const waveFlag = this.articulated ? 0 : 1;
    const outlineThickness = 0.020 / Math.max(0.01, this.normScale);

    gl.viewport(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);

    // Filter visible primitives (core body + currently unlocked gear) and compute matrices once.
    const visiblePrims: DrawPrim[] = [];
    const mvps: Float32Array[] = [];
    const nmats: Float32Array[] = [];
    for (const p of this.prims) {
      if (!isGearVisible(p.gearTag, pose.kit, mode)) continue;
      let localNode = mat4Identity();
      for (const link of p.chain) {
        const anim = this.jointAnimMatrix(link.role, link.gearTag, pose);
        localNode = mat4Mul(localNode, mat4Mul(link.mat, anim));
      }
      visiblePrims.push(p);
      mvps.push(mat4Mul(vpBody, localNode));
      nmats.push(mat3FromMat4(mat4Mul(bodyRot, localNode)));
    }

    // Pass 1: Subtle storybook dark-ink outline (inverted hull)
    gl.cullFace(gl.FRONT);
    gl.useProgram(this.outProg);
    const outMvp = gl.getUniformLocation(this.outProg, 'uMVP');
    gl.uniform1f(gl.getUniformLocation(this.outProg, 'uKick'), pose.kick);
    gl.uniform1f(gl.getUniformLocation(this.outProg, 'uSwim'), pose.swimBlend);
    gl.uniform1f(gl.getUniformLocation(this.outProg, 'uWave'), waveFlag);
    gl.uniform1f(gl.getUniformLocation(this.outProg, 'uOutline'), outlineThickness);
    for (let i = 0; i < visiblePrims.length; i++) {
      const p = visiblePrims[i];
      gl.uniformMatrix4fv(outMvp, false, mvps[i]);
      gl.bindVertexArray(p.vao);
      if (p.indexed) gl.drawElements(gl.TRIANGLES, p.count, p.indexType, 0);
      else gl.drawArrays(gl.TRIANGLES, 0, p.count);
    }

    // Pass 2: Painterly watercolor-toon lit body
    gl.cullFace(gl.BACK);
    gl.useProgram(this.bodyProg);
    const bodyMvp = gl.getUniformLocation(this.bodyProg, 'uMVP');
    const bodyNorm = gl.getUniformLocation(this.bodyProg, 'uNormalMat');
    gl.uniform1f(gl.getUniformLocation(this.bodyProg, 'uKick'), pose.kick);
    gl.uniform1f(gl.getUniformLocation(this.bodyProg, 'uSwim'), pose.swimBlend);
    gl.uniform1f(gl.getUniformLocation(this.bodyProg, 'uWave'), waveFlag);
    const locTex = gl.getUniformLocation(this.bodyProg, 'uTex');
    const locHasTex = gl.getUniformLocation(this.bodyProg, 'uHasTex');
    const locBase = gl.getUniformLocation(this.bodyProg, 'uBaseColor');
    const locEmissive = gl.getUniformLocation(this.bodyProg, 'uEmissive');

    for (let i = 0; i < visiblePrims.length; i++) {
      const p = visiblePrims[i];
      gl.uniformMatrix4fv(bodyMvp, false, mvps[i]);
      gl.uniformMatrix3fv(bodyNorm, false, nmats[i]);
      gl.uniform4fv(locBase, p.baseColor);
      gl.uniform3fv(locEmissive, p.emissive);
      gl.bindVertexArray(p.vao);
      if (p.tex) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, p.tex);
        gl.uniform1i(locTex, 0);
        gl.uniform1f(locHasTex, 1);
      } else {
        gl.uniform1f(locHasTex, 0);
      }
      if (p.indexed) gl.drawElements(gl.TRIANGLES, p.count, p.indexType, 0);
      else gl.drawArrays(gl.TRIANGLES, 0, p.count);
    }

    gl.bindVertexArray(null);
    this.tex.source.update();
    if (mode === 'swim') this.sprite.y = -pose.heave * 1.4;
  }
}
