import { CanvasSource, Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { europaArtUrl, type EuropaArtKey } from '../art/europaArt';
import { buildBase, Geo, type BaseGeometry, type BaseLayout, type KitMesh, type RoomKind3D } from '../world/baseMesh';
import { kitUrl, loadKit } from './backdrop3d';
import { view3d } from './view3d';

/**
 * The Europa base in 3D (Colin, Dec 5, 2026): draws src/world/baseMesh.ts's model of the base, with
 * the shared 3D camera (view3d.ts), into its own WebGL2 canvas, in two layers:
 *
 *  - `inner`: the rooms' insides (their painted back walls, floors, ceilings, the collars' tunnels);
 *  - `outer`: the hulls, brass, collars, anchors and frost (outside only).
 *
 * Outside, the rooms' fittings (2D paintings) go between the two, so they stand inside the rooms,
 * seen through the windows. Inside, only `inner` is drawn, cut away at the playfield, behind the
 * walker; the tile engine's walls and floors are the cut through the hull.
 *
 * Off with `?base3d=off` (or `?scenery3d=off`, or without WebGL2): the paintings stay.
 */

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
export const BASE3D_ENABLED = !['off', '0'].includes(q?.get('base3d') ?? '') && !['off', '0'].includes(q?.get('scenery3d') ?? '');

const VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec4 aCol;
layout(location = 3) in vec2 aUv;
uniform mat4 uProj;
uniform vec3 uEye;
uniform vec4 uMap;  // ox, oy (the grid's origin in the view's units, y down), sx, sy
uniform float uSz;
out vec3 vCell;
out vec3 vN;
out vec4 vCol;
out vec2 vUv;
out float vZ;
out vec3 vV;
void main() {
  vCell = aPos;
  vN = normalize(vec3(aNorm.x / uMap.z, aNorm.y / uMap.w, aNorm.z / uSz));
  vCol = aCol;
  vUv = aUv;
  vec3 w = vec3(uMap.x + aPos.x * uMap.z, -uMap.y + aPos.y * uMap.w, aPos.z * uSz);
  vZ = aPos.z;
  vV = uEye - w;
  gl_Position = uProj * vec4(w - uEye, 1.0);
}
`;

const FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vCell;
in vec3 vN;
in vec4 vCol;
in vec2 vUv;
in float vZ;
in vec3 vV;
out vec4 fragColor;
uniform float uInside;  // 1 inside (the 2D lighting lights it), 0 outside (it lights itself)
uniform float uCut;     // inside: nothing in front of this z (grid units)
uniform sampler2D uTex;
uniform float uTexOn;
uniform float uCull;   // outside: no surface seen from behind (so the windows see into the rooms)

uniform sampler2D uPlate; // the hab's nameplate, lettered
uniform float uPlateOn;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

void main() {
  if (vZ > uCut) discard;
  if (uCull > 0.5 && dot(vN, vV) < 0.0) discard;
  float kind = floor(vCol.a + 0.5);
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 alb;
  if (uTexOn > 0.5) {
    alb = texture(uTex, vUv).rgb;
  } else {
    alb = pow(max(vCol.rgb, 0.0), vec3(1.0 / 2.2));
  }
  bool inner = kind > 1.5;
  // Which room it belongs to (baseMesh.ts tags the hull and its brass): the room's corner and kind.
  bool tagged = fract(vUv.y) > 0.25;
  vec2 org = vec2(floor(vUv.x), floor(vUv.y));
  float rk = floor(fract(vUv.x) * 10.0);
  // Room-local, in cells, y down from the room's top.
  vec2 lc = vec2(vCell.x - org.x, -vCell.y - org.y);
  float roomH = (rk < 0.5 || abs(rk - 4.0) < 0.5) ? 2.0 : 1.0;
  if (kind < 0.5) {
    // The hull's plates, with the paintings' wear (Colin, Dec 5, 2026: the 3D base is "a little too
    // uniform looking and loses some of the character in the previous outside art images"): seams
    // every quarter cell with rivets along them, each plate its own shade of mottled steel, rust
    // weeping down from the seams and rivets, grime low down, and rime on what faces up.
    vec2 p = abs(N.z) > 0.6 ? vCell.xy : abs(N.y) > 0.6 ? vCell.xz : vCell.zy;
    // Plates in staggered courses, as riveted plating is laid (not a grid of tiles): 0.4 of a cell
    // long, a third high, every other course shifted half a plate.
    vec2 ps = vec2(2.5, 3.0);
    float course = floor(p.y * ps.y);
    vec2 pp = vec2(p.x * ps.x + 0.5 * mod(course, 2.0), p.y * ps.y);
    vec2 f = abs(fract(pp) - 0.5);
    float seam = smoothstep(0.485, 0.497, max(f.x * 0.75 + 0.125, f.y));
    // Rivets in a row along every seam.
    vec2 rq = vec2(fract(p.x * 18.0) - 0.5, fract(p.y * 18.0) - 0.5);
    float nearSeam = max(smoothstep(0.38, 0.44, f.y), smoothstep(0.4, 0.45, f.x));
    float rivet = nearSeam * smoothstep(0.24, 0.13, length(rq));
    vec2 plate = floor(pp);
    float tone = hash(plate + org * 7.31);
    float mott = vnoise(p * 6.0) * 0.5 + vnoise(p * 19.0 + 4.1) * 0.3 + vnoise(p * 53.0 + 9.7) * 0.2;
    alb *= (0.9 + 0.14 * tone) * (0.72 + 0.46 * mott);
    // A cooler or a browner plate here and there, as painted.
    alb *= mix(vec3(1.0), tone > 0.5 ? vec3(0.94, 0.99, 1.06) : vec3(1.06, 0.98, 0.88), abs(tone - 0.5) * 1.2);
    if (abs(N.y) < 0.6) {
      // Rust: streaks weeping down from the seams and rivets above (y up here), strongest just
      // under them, and blooms where the plating is old.
      float under = 1.0 - fract(p.y * ps.y);
      float streak = smoothstep(0.5, 0.9, vnoise(vec2(p.x * 30.0 + course * 17.0, course * 0.37)));
      streak *= exp(-under * (1.6 + 2.6 * vnoise(vec2(p.x * 7.0, course + 3.0))));
      float rusty = smoothstep(0.4, 0.75, vnoise(p * 3.5 + org * 3.0));
      float bloom = smoothstep(0.66, 0.9, vnoise(p * 11.0 + org)) * rusty;
      float rust = clamp(streak * (0.35 + 0.8 * rusty) + rivet * 0.5 * rusty + seam * 0.4 * rusty + bloom * 0.6, 0.0, 1.0);
      alb = mix(alb, vec3(0.45, 0.24, 0.1) * (0.75 + 0.5 * mott), rust * 0.75);
    }
    alb *= 1.0 - 0.45 * seam;
    alb = mix(alb, alb * 1.4 + 0.05, rivet * 0.7);
    if (tagged) {
      // Grime and wet darkening toward the bottom of the room.
      float low = smoothstep(roomH * 0.55, roomH, lc.y);
      alb *= 1.0 - 0.28 * low * (0.6 + 0.4 * mott);
      // Darker toward the hull's edges, so its front reads rounded, like the painted capsules.
      float roomW = rk < 0.5 ? 3.0 : (abs(rk - 1.0) < 0.5 || abs(rk - 4.0) < 0.5) ? 1.0 : 2.0;
      float edge = min(min(lc.x, roomW - lc.x), min(lc.y, roomH - lc.y));
      if (N.z > 0.6) alb *= mix(0.68, 1.0, smoothstep(0.08, 0.42, edge));
      // Rime along the top edge of the front.
      float top = smoothstep(0.24, 0.06, lc.y) * smoothstep(0.35, 0.75, vnoise(p * 30.0));
      alb = mix(alb, vec3(0.8, 0.86, 0.9), top * 0.55);
    }
    // Rime on what faces up.
    float up = smoothstep(0.35, 0.8, N.y) * smoothstep(0.3, 0.7, vnoise(p * 18.0) * 0.7 + 0.3);
    alb = mix(alb, vec3(0.82, 0.88, 0.92), up * 0.6);
  } else if (kind < 1.5) {
    // The brass and the fittings: tarnish and wear, not new metal.
    vec2 p = vCell.xy + vCell.zz;
    float mott = vnoise(p * 19.0) * 0.6 + vnoise(p * 57.0) * 0.4;
    if (dot(alb, vec3(0.333)) < 0.7) {
      // (Not the frost.)
      alb *= 0.78 + 0.36 * mott;
      alb = mix(alb, alb * vec3(0.75, 0.85, 0.72), smoothstep(0.62, 0.9, vnoise(p * 6.0 + 2.0)) * 0.5);
    }
    // The hab's nameplate, lettered (under its portholes, on its front).
    if (tagged && rk < 0.5 && uPlateOn > 0.5 && N.z > 0.6) {
      vec2 pu = (lc - vec2(1.25, 1.465)) / vec2(0.5, 0.11);
      if (all(greaterThan(pu, vec2(0.0))) && all(lessThan(pu, vec2(1.0)))) alb = texture(uPlate, pu).rgb;
    }
  }
  float wrap;
  vec3 col;
  if (uInside > 0.5) {
    vec3 L = normalize(vec3(0.2, 1.0, 0.6));
    wrap = clamp((dot(N, L) + 0.5) / 1.5, 0.0, 1.0);
    col = alb * (0.62 + 0.5 * wrap);
    if (kind > 3.5) col = alb * 0.95;
  } else if (inner) {
    // Through the windows: the rooms are lit warm from within.
    vec3 L = normalize(vec3(0.0, 0.8, 0.6));
    wrap = clamp((dot(N, L) + 0.6) / 1.6, 0.0, 1.0);
    col = alb * (0.6 + 0.5 * wrap) * vec3(1.08, 0.92, 0.72);
    if (kind > 3.5) col = alb * vec3(1.0, 0.88, 0.7);
  } else {
    // Outside: Europa's cold light from above and in front, dim from below.
    vec3 L = normalize(vec3(0.3, 1.0, 0.7));
    wrap = clamp((dot(N, L) + 0.35) / 1.35, 0.0, 1.0);
    float rim = pow(1.0 - abs(N.z), 3.0) * 0.12;
    col = alb * (0.4 + 0.9 * wrap) * vec3(0.94, 0.97, 1.02) + rim * vec3(0.5, 0.62, 0.72);
    // Metal catches the light: a soft sheen on the steel, a brighter glint on the brass.
    float spec = pow(max(dot(reflect(-L, N), normalize(vV)), 0.0), kind < 0.5 ? 14.0 : 28.0);
    col += spec * (kind < 0.5 ? vec3(0.16, 0.18, 0.2) : alb * 0.7);
  }
  fragColor = vec4(col, 1.0);
}
`;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Base3D shader: ${gl.getShaderInfoLog(s)}`);
  return s;
}

interface Gpu {
  vao: WebGLVertexArrayObject;
  bufs: WebGLBuffer[];
  count: number;
}

/** Where the grid sits in a view: the grid's (0, 0) at (ox, oy), a cell sx by sy, and sz deep. */
export interface BaseMap {
  ox: number;
  oy: number;
  sx: number;
  sy: number;
  sz: number;
}

const WALL_KEY: Record<RoomKind3D, EuropaArtKey> = {
  hab: 'inside_hab',
  corridor: 'inside_corridor',
  workshop: 'inside_workshop',
  greenhouse: 'inside_greenhouse',
  tankroom: 'inside_tankroom',
  moonpool: 'inside_moonpool',
};

export class Base3D {
  /** The rooms' insides (outside: under the fittings; inside: behind the walker). */
  readonly inner = new Sprite(Texture.EMPTY);
  /** The hulls (outside only). */
  readonly outer = new Sprite(Texture.EMPTY);
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private readonly u: Record<string, WebGLUniformLocation | null> = {};
  private kit: Map<string, KitMesh> | null = null;
  private kitAsked = false;
  private sig = '';
  private out: Gpu | null = null;
  private inn: Gpu | null = null;
  private back = new Map<RoomKind3D, Gpu>();
  private walls = new Map<RoomKind3D, WebGLTexture>();
  private source: CanvasSource | null = null;
  private size = '';

  static create(): Base3D | null {
    if (!BASE3D_ENABLED || typeof document === 'undefined' || !kitUrl('europa_base_kit')) return null;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true });
    if (!gl) return null;
    try {
      return new Base3D(canvas, gl);
    } catch (e) {
      console.warn('The 3D base could not start; the paintings stay.', e);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas;
    this.gl = gl;
    canvas.width = 4;
    canvas.height = 8;
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Base3D link: ${gl.getProgramInfoLog(p)}`);
    this.prog = p;
    for (const n of ['uProj', 'uEye', 'uMap', 'uSz', 'uInside', 'uCut', 'uTex', 'uTexOn', 'uCull', 'uPlate', 'uPlateOn']) this.u[n] = gl.getUniformLocation(p, n);
    this.plate = this.makePlate();
    this.inner.label = 'base3d inner';
    this.outer.label = 'base3d outer';
    this.inner.visible = this.outer.visible = false;
  }

  private readonly plate: WebGLTexture | null;

  /** The hab's nameplate, as painted: "PETREL · HAB." stamped dark into worn pale brass. */
  private makePlate(): WebGLTexture | null {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 112;
    const g = c.getContext('2d');
    if (!g) return null;
    const grad = g.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0, '#d9d2bf');
    grad.addColorStop(1, '#a9a18c');
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    // Wear: soft darker patches and a rust bloom at the bottom corners.
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * c.width;
      const y = Math.random() * c.height;
      g.fillStyle = `rgba(80, 64, 44, ${0.03 + Math.random() * 0.06})`;
      g.beginPath();
      g.ellipse(x, y, 6 + Math.random() * 30, 3 + Math.random() * 12, 0, 0, Math.PI * 2);
      g.fill();
    }
    for (const x of [18, c.width - 18]) {
      g.fillStyle = 'rgba(120, 62, 26, 0.35)';
      g.beginPath();
      g.ellipse(x, c.height - 14, 26, 14, 0, 0, Math.PI * 2);
      g.fill();
    }
    // A bevelled border and four screws.
    g.strokeStyle = 'rgba(60, 50, 36, 0.75)';
    g.lineWidth = 5;
    g.strokeRect(5, 5, c.width - 10, c.height - 10);
    g.strokeStyle = 'rgba(255, 250, 235, 0.45)';
    g.lineWidth = 2;
    g.strokeRect(10, 10, c.width - 20, c.height - 20);
    for (const [x, y] of [[22, 22], [c.width - 22, 22], [22, c.height - 22], [c.width - 22, c.height - 22]]) {
      g.fillStyle = '#5e5442';
      g.beginPath();
      g.arc(x, y, 7, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#d8cfb8';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x - 5, y);
      g.lineTo(x + 5, y);
      g.stroke();
    }
    // The letters, stamped: a light edge under the dark.
    g.font = '600 56px Georgia, "Times New Roman", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255, 250, 236, 0.55)';
    g.fillText('PETREL · HAB.', c.width / 2 + 1, c.height / 2 + 4);
    g.fillStyle = '#2f2a22';
    g.fillText('PETREL · HAB.', c.width / 2, c.height / 2 + 2);
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    // (The canvas's rows are top first; the plate's v runs down, as it does on the hull.)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** Has the kit loaded (so the 3D base is drawn, and the paintings can step aside)? */
  get ready(): boolean {
    return !!this.kit;
  }

  private ask(): void {
    if (this.kitAsked) return;
    this.kitAsked = true;
    const url = kitUrl('europa_base_kit');
    if (!url) return;
    void loadKit(url)
      .then((k) => {
        this.kit = k;
      })
      .catch((e) => console.warn('The 3D base kit could not be loaded.', e));
    for (const [kind, key] of Object.entries(WALL_KEY) as [RoomKind3D, EuropaArtKey][]) {
      const src = europaArtUrl(key);
      if (!src) continue;
      const im = new Image();
      im.onload = () => {
        const gl = this.gl;
        const t = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.walls.set(kind, t);
      };
      im.src = src;
    }
  }

  /** Rebuild the model when the base's layout changes. iceY(x): the ice's underside, in grid y. */
  setLayout(layout: BaseLayout, iceY: (x: number) => number): void {
    this.ask();
    if (!this.kit || layout.signature === this.sig) return;
    this.sig = layout.signature;
    const g: BaseGeometry = buildBase(layout, this.kit, iceY);
    if (this.out) this.free(this.out);
    if (this.inn) this.free(this.inn);
    for (const b of this.back.values()) this.free(b);
    this.back.clear();
    this.out = this.upload(g.out);
    this.inn = this.upload(g.inn);
    for (const [k, geo] of g.back) this.back.set(k, this.upload(geo));
  }

  private upload(geo: Geo): Gpu {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const bufs: WebGLBuffer[] = [];
    const attr = (loc: number, data: number[], size: number) => {
      const b = gl.createBuffer()!;
      bufs.push(b);
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    attr(0, geo.pos, 3);
    attr(1, geo.norm, 3);
    attr(2, geo.col, 4);
    attr(3, geo.uv, 2);
    const ib = gl.createBuffer()!;
    bufs.push(ib);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(geo.idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, bufs, count: geo.idx.length };
  }

  private free(g: Gpu): void {
    this.gl.deleteVertexArray(g.vao);
    for (const b of g.bufs) this.gl.deleteBuffer(b);
  }

  /**
   * Draw for this frame. map: where the grid is in the view's units; (cx, cy): the camera's centre
   * in those units; zoom: CSS px per unit. Inside, only the insides, cut away at the playfield.
   */
  render(map: BaseMap, cx: number, cy: number, zoom: number, cssW: number, cssH: number, pxPerCss: number, inside: boolean): void {
    const ok = !!(this.out && this.inn);
    this.inner.visible = ok;
    this.outer.visible = ok && !inside;
    if (!ok) return;
    const gl = this.gl;
    const res = Math.min(2, Math.max(0.5, pxPerCss));
    const w = Math.max(2, Math.min(3600, Math.round(cssW * res)));
    const h = Math.max(2, Math.min(2200, Math.round(cssH * res)));
    if (this.canvas.width !== w || this.canvas.height !== h * 2) {
      this.canvas.width = w;
      this.canvas.height = h * 2;
    }
    // The two layers share one canvas: the insides on top, the hulls below.
    const key = `${w}x${h}`;
    if (!this.source || key !== this.size) {
      this.size = key;
      this.source?.destroy();
      this.source = new CanvasSource({ resource: this.canvas });
      this.inner.texture = new Texture({ source: this.source, frame: new Rectangle(0, 0, w, h) });
      this.outer.texture = new Texture({ source: this.source, frame: new Rectangle(0, h, w, h) });
    }
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, w, h * 2);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    const v = view3d(cx, cy, zoom, cssW, cssH, 0);
    gl.uniformMatrix4fv(this.u.uProj, false, v.P);
    gl.uniform3f(this.u.uEye, v.eye[0], v.eye[1], v.eye[2]);
    gl.uniform4f(this.u.uMap, map.ox, map.oy, map.sx, map.sy);
    gl.uniform1f(this.u.uSz, map.sz);
    gl.uniform1f(this.u.uInside, inside ? 1 : 0);
    gl.uniform1f(this.u.uCut, inside ? 0.02 : 99);
    gl.uniform1f(this.u.uCull, inside ? 0 : 1);
    gl.uniform1i(this.u.uTex, 0);
    gl.uniform1i(this.u.uPlate, 1);
    gl.uniform1f(this.u.uPlateOn, this.plate ? 1 : 0);
    if (this.plate) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.plate);
    }
    const draw = (g: Gpu) => {
      gl.bindVertexArray(g.vao);
      gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0);
    };
    // The insides (the top half of the picture).
    gl.viewport(0, h, w, h);
    gl.uniform1f(this.u.uTexOn, 0);
    draw(this.inn!);
    gl.uniform1f(this.u.uTexOn, 1);
    gl.activeTexture(gl.TEXTURE0);
    for (const [k, g] of this.back) {
      const t = this.walls.get(k);
      if (!t) continue;
      gl.bindTexture(gl.TEXTURE_2D, t);
      draw(g);
    }
    if (!inside) {
      // The hulls (the bottom half): a layer of their own, over the fittings, with the insides
      // showing through their windows.
      gl.viewport(0, 0, w, h);
      gl.uniform1f(this.u.uTexOn, 0);
      draw(this.out!);
    }
    gl.bindVertexArray(null);
    this.source!.update();
    const viewW = cssW / zoom;
    const viewH = cssH / zoom;
    for (const s of [this.inner, this.outer]) {
      s.position.set(cx - viewW / 2, cy - viewH / 2);
      s.width = viewW;
      s.height = viewH;
    }
  }
}

/** Keep a sprite at a container's top (for re-adding after a container is cleared). */
export function ensureChild(parent: Container, child: Container, index?: number): void {
  if (child.parent !== parent) parent.addChildAt(child, index === undefined ? parent.children.length : Math.min(index, parent.children.length));
  else if (index !== undefined) parent.setChildIndex(child, Math.min(index, parent.children.length - 1));
}
