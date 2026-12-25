import { Sprite, Texture } from 'pixi.js';

/**
 * Zero-dependency WebGL2 Painterly 3D GLB Renderer for Fathomlight vehicles:
 *  - KD-1 Companion Robot (`src/art/kd1/kd1_hd.glb`)
 *  - KS-1 and every part that bolts to her (`src/art/ks1/ks1_hd.glb`, built by `scripts/build_ks1_hd.py`)
 *
 * Uses the same storybook watercolour-PBR + baked vertex-AO + dark-ink outline +
 * translucent glass dome shader pipeline as `kestrel3d.ts`, rendered into an
 * offscreen transparent WebGL2 canvas that plugs straight into PixiJS's world
 * container so caustics, depth fog, headlamp shadows, and bloom apply naturally.
 */

const kd1Files = import.meta.glob<string>('../art/kd1/kd1_hd.glb', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

const ks1Files = import.meta.glob<string>('../art/ks1/ks1_hd.glb', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

type M4 = Float32Array;

interface GltfJson {
  scenes?: { nodes?: number[] }[];
  scene?: number;
  nodes?: {
    name?: string;
    mesh?: number;
    children?: number[];
    translation?: number[];
    rotation?: number[];
    scale?: number[];
    matrix?: number[];
  }[];
  meshes?: {
    name?: string;
    primitives: {
      mode?: number;
      attributes: Record<string, number>;
      indices?: number;
      material?: number;
    }[];
  }[];
  accessors?: {
    bufferView?: number;
    byteOffset?: number;
    componentType: number;
    normalized?: boolean;
    count: number;
    type: string;
    min?: number[];
    max?: number[];
  }[];
  bufferViews?: {
    buffer: number;
    byteOffset?: number;
    byteLength: number;
    byteStride?: number;
  }[];
  materials?: {
    name?: string;
    alphaMode?: string;
    emissiveFactor?: number[];
    pbrMetallicRoughness?: {
      baseColorFactor?: number[];
      metallicFactor?: number;
      roughnessFactor?: number;
    };
  }[];
}

interface DrawPrim {
  vao: WebGLVertexArrayObject;
  count: number;
  indexType: number;
  indexed: boolean;
  world: M4;
  baseColor: [number, number, number, number];
  emissive: [number, number, number];
  metal: number;
  rough: number;
  glass: boolean;
  hasN: boolean;
  hasC: boolean;
  /** Optional `Mod_*` upgrade prefix (null = core hull, always shown). */
  modTag: string | null;
  /** Which part of KS-1 this belongs to (`KS1_Hull`, `KS1_Tower`…), for showing her half built. */
  part: string;
  /** Rivets and lettering: too small for an ink line. */
  fine: boolean;
  /** Turns about its own origin: the propeller, the drill bit, or Kestrel's head. */
  turn: 'prop' | 'drill' | 'head' | null;
}

export interface Vehicle3DPose {
  /** Signed horizontal facing (-1 left, +1 right). */
  face: number;
  /** Pitch tilt in radians (+ nose down when facing right). */
  pitch: number;
  /** Desired sprite pixel height in Pixi local units. */
  size: number;
  /** Continuous time in seconds (subtle glow pulse / hover roll). */
  time: number;
  /** Active `Mod_*` upgrade prefixes (for KS-1). */
  mods?: ReadonlySet<string>;
  /** How far the propeller and the drill have turned (radians). */
  prop?: number;
  drill?: number;
  /** KS-1 on the stocks: how much of her is welded on, 0..1. Left out once she is whole. */
  build?: number;
}

// ---------------------------------------------------------------------------
// Minimal 4x4 matrix math (column-major)
// ---------------------------------------------------------------------------
function mul(a: M4, b: M4): M4 {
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

function translate(x: number, y: number, z: number): M4 {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
}

function scale3(x: number, y: number, z: number): M4 {
  return new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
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

function ortho(half: number, n: number, f: number): M4 {
  const o = new Float32Array(16);
  o[0] = 1 / half;
  o[5] = 1 / half;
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

function applyPt(m: M4, x: number, y: number, z: number): [number, number, number] {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

// ---------------------------------------------------------------------------
// Painterly PBR + Outline + Glass Shader (matches kestrel3d.ts!)
// ---------------------------------------------------------------------------
const VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec4 aCol;
uniform mat4 uView;
uniform mat4 uProj;
uniform mat4 uWorld;
uniform float uOutline;
uniform float uPx;
out vec3 vNorm;
out vec4 vCol;
out vec3 vPos;
void main() {
  vec4 wp = uWorld * vec4(aPos, 1.0);
  vec4 vp = uView * wp;
  vec3 vn = normalize(mat3(uView) * mat3(uWorld) * aNorm);
  vec4 cp = uProj * vp;
  if (uOutline > 0.0) {
    vec2 dir = normalize(vn.xy + vec2(1e-5, 0.0));
    cp.xy += dir * uOutline * uPx * cp.w;
    cp.z += 0.0008 * cp.w;
  }
  gl_Position = cp;
  vNorm = vn;
  vCol = aCol;
  vPos = aPos;
}
`;

const FRAG = `#version 300 es
precision highp float;
in vec3 vNorm;
in vec4 vCol;
in vec3 vPos;
uniform vec4 uBase;
uniform vec3 uEmit;
uniform float uMetal;
uniform float uRough;
uniform float uMode; // 0 = lit body, 1 = ink outline, 2 = glass dome
out vec4 fragColor;
void main() {
  if (uMode > 0.5 && uMode < 1.5) {
    fragColor = vec4(0.05, 0.10, 0.13, 1.0);
    return;
  }
  vec3 N = normalize(vNorm);
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L = normalize(vec3(0.42, 0.72, 0.56));
  vec3 H = normalize(L + V);
  float ndl = dot(N, L);
  float ndv = max(0.0, dot(N, V));
  if (uMode > 1.5) {
    // Translucent tinted glass dome with crisp Fresnel edge & specular sheen
    float fres = pow(1.0 - ndv, 2.4);
    float spec = pow(max(0.0, dot(N, H)), 48.0) * 0.95;
    // A pale line where the glass curves away, so a clear dome still reads as glass when it is small.
    float edge = smoothstep(0.62, 0.90, 1.0 - ndv);
    vec3 gcol = uBase.rgb * (0.55 + 0.55 * fres) + vec3(0.95, 1.0, 0.96) * (spec + edge * 0.35);
    float ga = clamp(uBase.a + fres * 0.45 + spec * 0.5 + edge * 0.35, 0.14, 0.9);
    fragColor = vec4(gcol * ga, ga);
    return;
  }
  // Linear -> sRGB-friendly painterly shading over baked vertex-AO colours
  vec3 albedo = pow(max(vCol.rgb * uBase.rgb, vec3(0.0)), vec3(1.0 / 2.2));
  float wrap = ndl * 0.5 + 0.5;
  float band = smoothstep(0.16, 0.36, wrap) * 0.46 + smoothstep(0.55, 0.78, wrap) * 0.34 + 0.28;
  vec3 shCol = vec3(0.32, 0.46, 0.54);
  vec3 hiCol = vec3(1.14, 1.08, 0.96);
  vec3 light = mix(shCol, hiCol, band);
  // Cool sea-floor bounce on undersides
  light += vec3(0.16, 0.46, 0.50) * max(0.0, -N.y) * 0.24;
  // Metallic specular highlight
  float shininess = mix(10.0, 44.0, 1.0 - uRough);
  float spec = pow(max(0.0, dot(N, H)), shininess) * mix(0.14, 0.65, uMetal);
  vec3 specCol = mix(vec3(1.0, 0.96, 0.88), albedo * 1.4, uMetal * 0.6);
  float rim = pow(1.0 - ndv, 2.8) * 0.26;
  vec3 col = albedo * light + specCol * spec + vec3(0.74, 0.94, 0.92) * rim + uEmit;
  fragColor = vec4(col, 1.0);
}
`;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Vehicle3D shader: ${gl.getShaderInfoLog(s)}`);
  return s;
}

function link(gl: WebGL2RenderingContext): WebGLProgram {
  const p = gl.createProgram()!;
  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Vehicle3D link: ${gl.getProgramInfoLog(p)}`);
  return p;
}

function extractModTag(name?: string): string | null {
  if (!name || !name.startsWith('Mod_')) return null;
  const parts = name.split('_');
  const tag = parts.length >= 2 ? `${parts[0]}_${parts[1]}` : name;
  // Parts that turn on their own are still part of what they belong to.
  return tag === 'Mod_PilotHead' ? 'Mod_Pilot' : tag === 'Mod_DrillBit' ? 'Mod_Drill' : tag;
}

function turnOf(name?: string): DrawPrim['turn'] {
  if (!name) return null;
  return name.startsWith('KS1_Prop') ? 'prop' : name.startsWith('Mod_DrillBit') ? 'drill' : name.startsWith('Mod_PilotHead') ? 'head' : null;
}

/** KS-1 is held by her hull's own axis, 100 px to the unit at KS1_SIZE, so no part of her ever shifts the rest. */
const KS1_HOLD = { center: [0, 0, 0] as [number, number, number], scale: 0.68 };
/**
 * KS-1 on the stocks (player K, Dec 25, 2026: a picture cut off dead straight, even with the hull done). Her keel and
 * brass ribs stand first; four sections of plating rise inside them to a whole hull with her tower on; then the
 * portholes, the big round window, and last the propeller and lamp that let her sail.
 */
const BUILD_STEPS = 7;
const HULL_STEPS = 4;
const RIBS = new Set(['KS1_Bands', 'KS1_Skids', 'KS1_Rim']);
const FROM: Record<string, number> = { KS1_Tower: 4, KS1_Ports: 5, KS1_PortGlass: 5, KS1_Glass: 6, KS1_CabinLamp: 6, KS1_Prop: 7, KS1_Tail: 7, KS1_Lamp: 7, KS1_LampLens: 7 };
const KEEL_Y = -0.5, HULL_TOP = 0.54;
/** The model height the plating has reached, or null once the hull is whole. */
export function platedTo(build: number): number | null {
  const n = build * BUILD_STEPS + 1e-6;
  return n >= HULL_STEPS ? null : KEEL_Y + (HULL_TOP - KEEL_Y) * (n / HULL_STEPS);
}
/** Where the drone's torch is working, as a point on the model. */
export function weldAt(build: number): [number, number] {
  const n = build * BUILD_STEPS + 1e-6;
  return n < HULL_STEPS ? [0, platedTo(build)!] : n < 5 ? [0.05, 0.05] : n < 6 ? [0.72, 0.1] : [-1.0, 0];
}

/** The size to draw KS-1 at in the world, and how far her middle sits above the sub's own (px). */
export const KS1_SIZE = 370;
export const KS1_LIFT = 8;

/** A loaded vehicle model: its primitives live in the shared context below. */
interface VehicleModel {
  prims: DrawPrim[];
  center: [number, number, number];
  normScale: number;
  ready: boolean;
}

/** The largest vehicle canvas (KS-1). Every vehicle draws into the lower-left corner of one canvas this size. */
const RIG_SIZE = 720;

/**
 * The GL side of every vehicle (P10i): one WebGL2 context, one program and one copy of each model,
 * shared by the KD-1s and the KS-1 outside and docked. Phones allow about 8 live
 * contexts. Each Vehicle3D copies its frame into its own 2D canvas (as kestrel3d.ts does), so two
 * vehicles can show in the same frame.
 */
class VehicleRig {
  private static one: VehicleRig | null = null;
  static get(): VehicleRig {
    return (VehicleRig.one ??= new VehicleRig());
  }

  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext | null;
  prog: WebGLProgram | null = null;
  readonly loc: Record<string, WebGLUniformLocation | null> = {};
  private readonly models = new Map<string, VehicleModel>();

  private constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = RIG_SIZE;
    this.canvas.height = RIG_SIZE;
    this.gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true });
  }

  /** The model at this address, loading it the first time it is asked for. */
  model(url: string): VehicleModel {
    let m = this.models.get(url);
    if (!m) {
      m = { prims: [], center: [0, 0, 0], normScale: 1, ready: false };
      this.models.set(url, m);
      if (this.gl) void this.load(url, m);
    }
    return m;
  }

  private async load(url: string, m: VehicleModel): Promise<void> {
    const gl = this.gl;
    if (!gl) return;
    try {
      const res = await fetch(url);
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      const dv = new DataView(buf);
      if (dv.getUint32(0, true) !== 0x46546c67) return;
      let off = 12;
      let J: GltfJson | null = null;
      let B: Uint8Array | null = null;
      while (off < buf.byteLength) {
        const len = dv.getUint32(off, true);
        const type = dv.getUint32(off + 4, true);
        off += 8;
        if (type === 0x4e4f534a) J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off, len))) as GltfJson;
        else if (type === 0x004e4942) B = new Uint8Array(buf, off, len);
        off += len;
      }
      if (!J || !B || !J.meshes?.length) return;

      if (!this.prog) {
        this.prog = link(gl);
        for (const u of ['uView', 'uProj', 'uWorld', 'uOutline', 'uPx', 'uBase', 'uEmit', 'uMetal', 'uRough', 'uMode']) {
          this.loc[u] = gl.getUniformLocation(this.prog, u);
        }
      }

      const vbo = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, B, gl.STATIC_DRAW);

      const nodes = J.nodes ?? [];
      const parent = new Int32Array(nodes.length).fill(-1);
      nodes.forEach((n, i) => (n.children ?? []).forEach((c) => { parent[c] = i; }));
      const world: M4[] = new Array(nodes.length);
      const calcWorld = (i: number): M4 => {
        if (world[i]) return world[i];
        const n = nodes[i];
        const loc = n.matrix ? new Float32Array(n.matrix) : fromTRS(n.translation, n.rotation, n.scale);
        return (world[i] = parent[i] >= 0 ? mul(calcWorld(parent[i]), loc) : loc);
      };
      for (let i = 0; i < nodes.length; i++) calcWorld(i);

      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      const comps = (t: string) => ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[t] ?? 1);

      const visit = (i: number, tag: string | null) => {
        const n = nodes[i];
        const modTag = extractModTag(n.name) ?? tag;
        if (n.mesh !== undefined) {
          for (const prim of J!.meshes![n.mesh].primitives) {
            if ((prim.mode ?? 4) !== 4 || prim.attributes.POSITION === undefined) continue;
            const pa = J!.accessors![prim.attributes.POSITION];
            if (!modTag && pa.min && pa.max) {
              for (const cx of [pa.min[0], pa.max[0]]) for (const cy of [pa.min[1], pa.max[1]]) for (const cz of [pa.min[2], pa.max[2]]) {
                const [x, y, z] = applyPt(world[i], cx, cy, cz);
                if (x < minX) minX = x; if (x > maxX) maxX = x;
                if (y < minY) minY = y; if (y > maxY) maxY = y;
                if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
              }
            }
            const vao = gl.createVertexArray()!;
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
            const bindAttr = (loc: number, attr: string): boolean => {
              const idx = prim.attributes[attr];
              if (idx === undefined) return false;
              const acc = J!.accessors![idx];
              if (acc.bufferView === undefined) return false;
              const bv = J!.bufferViews![acc.bufferView];
              const aOff = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
              gl.enableVertexAttribArray(loc);
              const norm = acc.normalized ?? (acc.componentType !== gl.FLOAT);
              gl.vertexAttribPointer(loc, comps(acc.type), acc.componentType, norm, bv.byteStride ?? 0, aOff);
              return true;
            };
            bindAttr(0, 'POSITION');
            const hasN = bindAttr(1, 'NORMAL');
            const hasC = bindAttr(2, 'COLOR_0');

            let indexed = false;
            let count = pa.count;
            let indexType: number = gl.UNSIGNED_SHORT;
            if (prim.indices !== undefined) {
              const acc = J!.accessors![prim.indices];
              const bv = J!.bufferViews![acc.bufferView!];
              const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
              const bpe = acc.componentType === 5125 ? 4 : acc.componentType === 5123 ? 2 : 1;
              const ib = gl.createBuffer()!;
              gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
              gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, B!.slice(start, start + acc.count * bpe), gl.STATIC_DRAW);
              indexed = true;
              count = acc.count;
              indexType = bpe === 4 ? gl.UNSIGNED_INT : bpe === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_BYTE;
            }
            gl.bindVertexArray(null);

            const mat = prim.material !== undefined ? J!.materials?.[prim.material] : undefined;
            const pbr = mat?.pbrMetallicRoughness;
            const bf = pbr?.baseColorFactor ?? [1, 1, 1, 1];
            const ef = mat?.emissiveFactor ?? [0, 0, 0];
            const mname = (mat?.name ?? '').toLowerCase();
            const glass = mname.includes('glass') || mat?.alphaMode === 'BLEND';

            m.prims.push({
              vao,
              count,
              indexType,
              indexed,
              world: world[i],
              baseColor: [bf[0] ?? 1, bf[1] ?? 1, bf[2] ?? 1, bf[3] ?? 1],
              emissive: [ef[0] ?? 0, ef[1] ?? 0, ef[2] ?? 0],
              metal: pbr?.metallicFactor ?? 0.5,
              rough: pbr?.roughnessFactor ?? 0.5,
              glass,
              hasN,
              hasC,
              modTag,
              part: (n.name ?? '').split('_').slice(0, 2).join('_'),
              fine: mname.includes('fine'),
              turn: turnOf(n.name),
            });
          }
        }
        for (const c of n.children ?? []) visit(c, modTag);
      };

      const scene = J.scenes?.[J.scene ?? 0];
      const roots = scene?.nodes ?? nodes.map((_, i) => i).filter((i) => parent[i] < 0);
      for (const r of roots) visit(r, null);
      if (!Number.isFinite(minX)) return;

      m.center = [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5];
      m.normScale = 1.56 / Math.max(0.001, maxX - minX, maxY - minY, maxZ - minZ);
      m.ready = m.prims.length > 0;
    } catch (err) {
      console.warn('Vehicle3D failed to load GLB; falling back to 2D:', err);
    }
  }
}

export class Vehicle3D {
  readonly sprite: Sprite;
  /** This vehicle's own copy of its last frame: the shared GL canvas is drawn over by the next one. */
  private readonly canvas: HTMLCanvasElement;
  private readonly out: CanvasRenderingContext2D | null;
  private readonly tex: Texture;
  private readonly url: string;
  private model: VehicleModel | null = null;
  private readonly canvasSize: number;
  /** Right-facing & left-facing yaw targets (radians) for true 3D camera-facing turns. */
  private readonly yawRight: number;
  private readonly yawLeft: number;
  private readonly turnSpeed: number;
  private readonly isBowX: boolean;
  private smoothYaw = 0;

  /** True once the model has loaded. Asking starts the load (and the shared context) the first time. */
  get ready(): boolean {
    return (this.model ??= VehicleRig.get().model(this.url)).ready;
  }

  /** 0..1 how sideways the vehicle currently is (0 = facing camera mid-turn, 1 = full side profile). */
  get profileFactor(): number {
    return this.isBowX ? Math.abs(Math.cos(this.smoothYaw)) : Math.abs(Math.sin(this.smoothYaw));
  }

  /** Where a point of KS-1's model (its own axes: x bow, y up, z her right side) is drawn, in px from the sprite's middle. */
  at(x: number, y: number, z: number, size: number): { x: number; y: number } {
    const k = (size / 2.52) * (this.hold?.scale ?? 1);
    return { x: (x * Math.cos(this.smoothYaw) + z * Math.sin(this.smoothYaw)) * k, y: -y * k };
  }

  static has3DEnabled(): boolean {
    return !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('kestrel3d') === 'off');
  }

  static forKD1(): Vehicle3D | null {
    const url = Object.values(kd1Files)[0];
    if (!url || !Vehicle3D.has3DEnabled()) return null;
    // KD-1 front is +Z in glTF -> swings smoothly between +0.92 (right) and -0.92 (left) through 0 (facing camera!).
    return new Vehicle3D(url, 256, 0.92, -0.92, 5.2, false);
  }

  static forKS1(): Vehicle3D | null {
    const url = Object.values(ks1Files)[0];
    if (!url || !Vehicle3D.has3DEnabled()) return null;
    // KS-1 bow is +X in glTF -> slow, weighty 3D turn between -0.26 (right) and -PI+0.26 (left) through -PI/2 (bow toward camera!).
    return new Vehicle3D(url, RIG_SIZE, -0.26, -Math.PI + 0.26, 2.6, true, KS1_HOLD);
  }

  private constructor(url: string, canvasSize: number, yawRight: number, yawLeft: number, turnSpeed: number, isBowX: boolean, private readonly hold?: typeof KS1_HOLD) {
    this.url = url;
    this.canvasSize = Math.min(RIG_SIZE, canvasSize);
    this.yawRight = yawRight;
    this.yawLeft = yawLeft;
    this.turnSpeed = turnSpeed;
    this.isBowX = isBowX;
    this.smoothYaw = yawRight;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvasSize;
    this.canvas.height = this.canvasSize;
    this.out = this.canvas.getContext('2d');
    this.tex = Texture.from(this.canvas);
    this.sprite = new Sprite(this.tex);
    this.sprite.anchor.set(0.5, 0.5);
    this.sprite.visible = false;
  }

  render(dt: number, pose: Vehicle3DPose): void {
    const rig = VehicleRig.get();
    const { gl, prog } = rig;
    const m = this.model;
    if (!m?.ready || !gl || !prog || !this.out) return;
    const loc = rig.loc;

    // True continuous 3D turn through the camera (no instant X-mirror snap!)
    const targetYaw = pose.face >= 0 ? this.yawRight : this.yawLeft;
    const yawDiff = targetYaw - this.smoothYaw;
    this.smoothYaw += yawDiff * Math.min(1, dt * this.turnSpeed);
    // Subtle banking roll into turns + gentle underwater buoyancy rock
    const bankRoll = Math.max(-0.22, Math.min(0.22, yawDiff * 0.14));
    const bobRoll = Math.sin(pose.time * 1.9) * 0.04 + bankRoll;
    const screenPitch = this.isBowX ? -pose.pitch * Math.cos(this.smoothYaw) : (pose.face >= 0 ? -pose.pitch : pose.pitch);

    const c = this.hold?.center ?? m.center;
    const s = this.hold?.scale ?? m.normScale;
    const N = mul(scale3(s, s, s), translate(-c[0], -c[1], -c[2]));
    const view = mul(rotZ(screenPitch), mul(rotX(bobRoll), mul(rotY(this.smoothYaw), N)));
    const proj = ortho(1.26, -4, 4);

    const size = this.canvasSize;
    gl.viewport(0, 0, size, size);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.frontFace(gl.CCW);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.useProgram(prog);

    const L = loc;
    gl.uniformMatrix4fv(L.uView, false, view);
    gl.uniformMatrix4fv(L.uProj, false, proj);
    gl.uniform1f(L.uPx, 2 / this.canvasSize);

    const step = pose.build === undefined ? Infinity : pose.build * BUILD_STEPS + 1e-6;
    const visible = m.prims.filter((p) => (p.modTag ? pose.mods?.has(p.modTag) ?? false : step >= (FROM[p.part] ?? 0)));
    // Plating still rising is cut at its top edge, inside ribs that already stand whole.
    const plated = pose.build === undefined ? null : platedTo(pose.build);
    const cut = plated === null ? 0 : Math.max(0, Math.round(size / 2 + plated * (size / 2.52) * s));
    // Kestrel looks round to whichever side the camera is on, and straight at it as she turns through.
    const turns = { prop: rotX(pose.prop ?? 0), drill: rotX(pose.drill ?? 0), head: rotY(-0.87 * Math.cos(this.smoothYaw)) };
    const drawList = (list: DrawPrim[]) => {
      for (const p of list) {
        if (plated !== null) {
          if (RIBS.has(p.part)) gl.disable(gl.SCISSOR_TEST);
          else {
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(0, 0, size, cut);
          }
        }
        gl.uniformMatrix4fv(L.uWorld, false, p.turn ? mul(p.world, turns[p.turn]) : p.world);
        gl.uniform4fv(L.uBase, p.baseColor);
        gl.uniform3fv(L.uEmit, p.emissive);
        gl.uniform1f(L.uMetal, p.metal);
        gl.uniform1f(L.uRough, p.rough);
        gl.bindVertexArray(p.vao);
        if (!p.hasN) gl.vertexAttrib3f(1, 0, 1, 0);
        if (!p.hasC) gl.vertexAttrib4f(2, 1, 1, 1, 1);
        if (p.indexed) gl.drawElements(gl.TRIANGLES, p.count, p.indexType, 0);
        else gl.drawArrays(gl.TRIANGLES, 0, p.count);
      }
      gl.disable(gl.SCISSOR_TEST);
    };

    // Pass 1: subtle dark-ink outline
    gl.cullFace(gl.FRONT);
    gl.uniform1f(L.uMode, 1);
    gl.uniform1f(L.uOutline, 1.8 * (this.canvasSize / 512));
    drawList(visible.filter((p) => !p.glass && !p.fine));

    // Pass 2: lit painterly PBR surfaces
    gl.cullFace(gl.BACK);
    gl.uniform1f(L.uMode, 0);
    gl.uniform1f(L.uOutline, 0);
    drawList(visible.filter((p) => !p.glass));

    // Pass 3: translucent glass dome on top
    const glass = visible.filter((p) => p.glass);
    if (glass.length) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.uniform1f(L.uMode, 2);
      drawList(glass);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
    gl.frontFace(gl.CCW);
    // Copy now, while the drawing buffer still holds this frame (GL's origin is the lower-left corner).
    this.out.clearRect(0, 0, size, size);
    this.out.drawImage(rig.canvas, 0, RIG_SIZE - size, size, size, 0, 0, size, size);
    this.tex.source.update();

    const sprScale = pose.size / this.canvasSize;
    this.sprite.scale.set(sprScale, sprScale);
  }
}
