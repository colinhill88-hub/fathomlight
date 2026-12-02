import { Sprite, Texture } from 'pixi.js';

/**
 * Zero-dependency WebGL2 Painterly 3D GLB Renderer for Kestrel.
 *
 * Automatically activates when `src/art/kestrel/kestrel3d.glb` is present
 * (unless `?kestrel3d=off` is in the URL). Renders Kestrel onto a transparent
 * offscreen 256×256 WebGL2 canvas using a custom storybook watercolor-toon +
 * inverted-hull ink-outline shader, then feeds that texture straight into
 * PixiJS's `Diver.view` so Kestrel still receives all real-time underwater
 * caustics, optical refraction, depth fog, helmet lamp shadows, and bloom!
 *
 * Supports both:
 * - Articulated multi-part Blender `.glb` exports (named nodes: `Torso`, `Head`,
 *   `ArmL`, `ArmR`, `LegL`, `LegR`) with live 3D swimming limb animation.
 * - Single-mesh `.glb` exports with gentle procedural swim-wave motion.
 */

const glbFiles = import.meta.glob<string>('../art/kestrel/kestrel3d.glb', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

const CANVAS_SIZE = 256;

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

type LimbRole = 'body' | 'head' | 'armL' | 'armR' | 'legL' | 'legR';

interface DrawPrim {
  vao: WebGLVertexArrayObject;
  count: number;
  indexType: number;
  indexed: boolean;
  tex: WebGLTexture | null;
  baseColor: [number, number, number, number];
  emissive: [number, number, number];
  nodeMat: Float32Array;
  role: LimbRole;
}

export interface Kestrel3DPose {
  /** -1 left, +1 right */
  face: number;
  /** Current pitch angle in radians (from Diver's swim pitch spring) */
  pitch: number;
  /** 0..1 swim travel blend (0 = upright hover/tread, 1 = streamlined horizontal swim) */
  swimBlend: number;
  /** Continuous kick phase (radians) */
  kick: number;
  /** Breathing heave (-1..1) */
  heave: number;
  /** True while treading water at the surface */
  surfaced: boolean;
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
void main() {
  vec3 p = aPos;
  if (uWave > 0.5) {
    float legMask = smoothstep(0.05, -0.45, p.y);
    p.z += sin(uKick + p.y * 5.5) * 0.045 * legMask * (0.35 + uSwim * 0.85);
  }
  gl_Position = uMVP * vec4(p, 1.0);
  vNorm = normalize(uNormalMat * aNorm);
  vUV = aUV;
}
`;

const FRAG_BODY = `#version 300 es
precision highp float;
in vec3 vNorm;
in vec2 vUV;
uniform sampler2D uTex;
uniform float uHasTex;
uniform vec4 uBaseColor;
uniform vec3 uEmissive;
out vec4 fragColor;
void main() {
  vec4 albedo = uHasTex > 0.5 ? texture(uTex, vUV) * uBaseColor : uBaseColor;
  if (albedo.a < 0.1) discard;
  vec3 N = normalize(vNorm);
  // Warm sunlit top-right key light + cool ocean turquoise bounce from below
  vec3 L = normalize(vec3(0.42, 0.78, 0.54));
  float ndl = dot(N, L);
  // Soft painterly 3-tone watercolor wrap shading (never harsh plastic specular)
  float wrap = ndl * 0.5 + 0.5;
  float band = smoothstep(0.22, 0.38, wrap) * 0.45 + smoothstep(0.58, 0.78, wrap) * 0.35 + 0.26;
  vec3 shadowCol = vec3(0.30, 0.48, 0.54);
  vec3 midCol = vec3(0.94, 0.96, 0.92);
  vec3 hiCol = vec3(1.10, 1.05, 0.94);
  vec3 lightCol = mix(shadowCol, mix(midCol, hiCol, smoothstep(0.62, 0.92, wrap)), band);
  // Cool sea-floor bounce on undersides
  float bounce = max(0.0, -N.y) * 0.22;
  lightCol += vec3(0.18, 0.52, 0.54) * bounce;
  // Soft Fresnel watercolor rim highlight along the silhouette
  vec3 V = vec3(0.0, 0.0, 1.0);
  float rim = pow(1.0 - max(0.0, dot(N, V)), 2.6) * 0.26;
  vec3 col = albedo.rgb * lightCol + vec3(0.76, 0.94, 0.92) * rim + uEmissive;
  fragColor = vec4(col, albedo.a);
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
  fragColor = vec4(0.08, 0.14, 0.16, 0.92);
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
  if (n.includes('head') || n.includes('helmet')) return 'head';
  if (n.includes('arml') || n.includes('arm_l') || n.includes('arm.l')) return 'armL';
  if (n.includes('armr') || n.includes('arm_r') || n.includes('arm.r')) return 'armR';
  if (n.includes('legl') || n.includes('leg_l') || n.includes('leg.l')) return 'legL';
  if (n.includes('legr') || n.includes('leg_r') || n.includes('leg.r')) return 'legR';
  return 'body';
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
  /** Smooth 3D yaw angle in radians (+PI/2 facing right, -PI/2 facing left, swings through 0 facing camera!). */
  private yaw = Math.PI / 2;
  private smoothPitch = 0;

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

      // Build list of (meshIndex, worldMatrix, role) from glTF scene graph nodes.
      const entries: { meshIdx: number; mat: Float32Array; role: LimbRole }[] = [];
      if (json.nodes?.length) {
        const childSet = new Set<number>();
        for (const n of json.nodes) for (const c of n.children ?? []) childSet.add(c);
        const visit = (idx: number, parentMat: Float32Array, inheritedRole: LimbRole) => {
          const n = json!.nodes![idx];
          const local = n.matrix ? new Float32Array(n.matrix) : mat4FromTRS(n.translation, n.rotation, n.scale);
          const world = mat4Mul(parentMat, local);
          const ownRole = roleFromName(n.name);
          const role = ownRole !== 'body' ? ownRole : inheritedRole;
          if (n.mesh !== undefined) entries.push({ meshIdx: n.mesh, mat: world, role });
          for (const c of n.children ?? []) visit(c, world, role);
        };
        for (let i = 0; i < json.nodes.length; i++) {
          if (!childSet.has(i)) visit(i, mat4Identity(), 'body');
        }
      } else {
        for (let i = 0; i < json.meshes.length; i++) {
          entries.push({ meshIdx: i, mat: mat4Identity(), role: roleFromName(json.meshes[i].name) });
        }
      }

      this.articulated = entries.some((e) => e.role !== 'body');

      // Compute full model bounding box across all node-transformed meshes.
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

      for (const entry of entries) {
        const mesh = json.meshes[entry.meshIdx];
        if (!mesh) continue;
        for (const prim of mesh.primitives) {
          if (prim.attributes.POSITION === undefined) continue;
          const pos = readFloatAccessor(json, bin, prim.attributes.POSITION);
          for (let i = 0; i < pos.length; i += 3) {
            const [wx, wy, wz] = transformPoint(entry.mat, pos[i], pos[i + 1], pos[i + 2]);
            if (wx < minX) minX = wx;
            if (wx > maxX) maxX = wx;
            if (wy < minY) minY = wy;
            if (wy > maxY) maxY = wy;
            if (wz < minZ) minZ = wz;
            if (wz > maxZ) maxZ = wz;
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
            nodeMat: entry.mat,
            role: entry.role,
          });
        }
      }

      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const maxSpan = Math.max(0.001, maxX - minX, maxY - minY, maxZ - minZ);
      this.normScale = 1.44 / maxSpan;
      this.normMat = mat4TranslateScale(-cx, -cy, -cz, this.normScale);
      this._ready = this.prims.length > 0;
      this.sprite.visible = this._ready;
      // Match Kestrel's compact in-world height (~84 world units).
      this.sprite.width = 110;
      this.sprite.height = 110;
    } catch (err) {
      console.warn('Kestrel3D could not load kestrel3d.glb; staying on 2D Kestrel.', err);
    }
  }

  /** Local articulation transform for each named limb node (pivoted around its own origin!). */
  private limbAnimMatrix(role: LimbRole, pose: Kestrel3DPose): Float32Array {
    if (!this.articulated || role === 'body') return mat4Identity();
    const k = pose.kick;
    const sw = pose.swimBlend;
    if (role === 'head') {
      // Gently lift chin when swimming horizontally so Kestrel looks ahead along his path.
      const lookUp = pose.surfaced ? 0.04 : -sw * 0.52 + Math.sin(k * 0.5) * 0.04;
      return mat4RotX(lookUp);
    }
    if (role === 'armL' || role === 'armR') {
      const side = role === 'armL' ? 1 : -1;
      // Gentle underwater sculling / glide: arms sweep back smoothly while swimming, float gently while hovering.
      const swingX = Math.sin(k * 0.85 + (side > 0 ? 0 : Math.PI)) * (0.24 + sw * 0.28) + sw * 0.35;
      const flareZ = side * (0.14 + Math.cos(k * 0.85) * 0.08);
      return mat4Mul(mat4RotZ(flareZ), mat4RotX(swingX));
    }
    // LegL / LegR: smooth alternating flutter-kick around hip pivot!
    const phase = role === 'legL' ? 0 : Math.PI;
    const kickAmp = pose.surfaced ? 0.26 : 0.16 + sw * 0.44;
    const kickX = Math.sin(k + phase) * kickAmp;
    return mat4RotX(kickX);
  }

  /** Update 3D orientation & render Kestrel to the PixiJS texture. */
  render(dt: number, pose: Kestrel3DPose): void {
    const gl = this.gl;
    if (!this._ready || !gl || !this.bodyProg || !this.outProg) return;

    // Smooth true-3D yaw turn: +PI/2 (facing right) <-> -PI/2 (facing left), swinging chest toward camera through 0!
    const targetYaw = pose.face >= 0 ? Math.PI * 0.46 : -Math.PI * 0.46;
    this.yaw += (targetYaw - this.yaw) * Math.min(1, dt * 7.5);

    // Smooth pitch along swim direction (upright when treading water at the surface, horizontal when swimming).
    const baseTilt = pose.surfaced ? 0.08 : -pose.swimBlend * 1.12 - pose.pitch * 0.55;
    this.smoothPitch += (baseTilt - this.smoothPitch) * Math.min(1, dt * 6.5);

    // Compose base model-view-projection matrix (orthographic so scale matches 2D world 1:1).
    const tiltZ = pose.face >= 0 ? this.smoothPitch : -this.smoothPitch;
    const rollX = Math.sin(pose.kick) * 0.055 * pose.swimBlend;
    const bodyRot = mat4Mul(mat4RotZ(tiltZ), mat4Mul(mat4RotX(rollX), mat4RotY(this.yaw)));
    const proj = mat4Ortho(-1.18, 1.18, -1.18, 1.18, -4, 4);
    const vpBody = mat4Mul(proj, mat4Mul(bodyRot, this.normMat));
    const waveFlag = this.articulated ? 0 : 1;
    // Scale outline thickness inversely by normScale so it stays consistent in screen space.
    const outlineThickness = 0.022 / Math.max(0.01, this.normScale);

    gl.viewport(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);

    // Precompute per-primitive matrices once for both passes.
    const mvps: Float32Array[] = [];
    const nmats: Float32Array[] = [];
    for (const p of this.prims) {
      const anim = this.limbAnimMatrix(p.role, pose);
      const localNode = mat4Mul(p.nodeMat, anim);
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
    for (let i = 0; i < this.prims.length; i++) {
      const p = this.prims[i];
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

    for (let i = 0; i < this.prims.length; i++) {
      const p = this.prims[i];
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
    // Subtle breathing bob on the PixiJS sprite.
    this.sprite.y = -pose.heave * 1.4;
  }
}
