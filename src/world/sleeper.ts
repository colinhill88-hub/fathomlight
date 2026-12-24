import { Container, Geometry, Mesh, Shader, type Texture } from 'pixi.js';
import { BIOME_GROUNDS, createBiomeGroundStrip, fetchTexture } from '../art/biomeGround';
import { mobileProfile } from '../presets';
import { SHED_AT } from '../game/hill';
import { BASIN_FLOOR, GIANT, smooth } from './terrain';

/**
 * P33b: the hill the base stands on, painted twice with one outline: as a rocky hill, and as what is
 * under it. Sand and weed fall away in stages (rules in src/game/hill.ts) and at the end its eye opens.
 * scripts/prep-sleeper.mjs fits both paintings to the ground line, so what Kestrel stands on is what
 * he sees. Without the paintings the plain painted ground stays: it has the same shape.
 */

/** The world rectangle the paintings cover. */
export const PAINTED = { x0: -3660, x1: 22, y0: 940, y1: 1640 } as const;
/** The closed eyelid in the paintings, and the patch around it that the open eye covers. */
export const EYE = { x: -408, y: 1378, w: 350, h: 262 } as const;
/** Where its breath comes out. */
export const NOSE = { x: GIANT.head.x1 - 14, y: 1500 } as const;

const files = import.meta.glob('./sleeper/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const LOAD_MARGIN = 2400;
const KEEP_MARGIN = 5000;

const VERTEX = /* glsl */ `#version 300 es
precision highp float;
in vec2 aPosition;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
out vec2 vWorld;
void main() {
  vWorld = aPosition;
  vec3 pos = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0);
  gl_Position = vec4(pos.xy, 0.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec2 vWorld;
uniform sampler2D uTexture; // what is under the hill
uniform sampler2D uHill;
uniform sampler2D uEyeOpen;
uniform vec4 uColor;
uniform vec4 uRect; // the paintings, in the world: x0, y0, w, h
uniform vec4 uEye; // the eye's patch: centre x, y, w, h
uniform vec4 uState; // how much has fallen (0..1), how open the eye is (0..1), where it looks (x, y: -1..1)
out vec4 finalColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec2 uv = (vWorld - uRect.xy) / uRect.zw;
  vec4 under = texture(uTexture, uv);

  // The eye: the lids part from the crease outwards, and the ball turns to follow him.
  vec2 e = (vWorld - uEye.xy) / uEye.zw;
  if (uState.y > 0.001 && abs(e.x) < 0.5 && abs(e.y) < 0.5) {
    vec2 q = e * vec2(1.0, uEye.w / uEye.z);
    float ball = 1.0 - smoothstep(0.1, 0.2, length(q * vec2(1.0, 1.35)));
    vec4 open = texture(uEyeOpen, e + 0.5 - uState.zw * vec2(0.035, 0.03) * ball);
    // The water takes the red out of everything; the eye keeps its amber.
    open.rgb = min(open.rgb * mix(vec3(1.0), vec3(1.75, 1.0, 0.6), ball), vec3(open.a));
    float reach = abs(e.y - 0.03) + 0.35 * e.x * e.x;
    float lids = 1.0 - smoothstep(uState.y * 0.62 - 0.06, uState.y * 0.62, reach);
    vec2 rim = smoothstep(vec2(0.5), vec2(0.34), abs(e));
    under = mix(under, open, lids * rim.x * rim.y);
  }

  // The order things fall: the back in patches, then the flipper, then the neck and the head.
  float far = smoothstep(-1700.0, -900.0, vWorld.x) * smoothstep(1400.0, 1500.0, vWorld.y);
  float head = smoothstep(-860.0, -700.0, vWorld.x);
  float patches = noise(vWorld * vec2(0.0042, 0.0075)) * 0.75 + noise(vWorld * 0.021) * 0.25;
  float when = mix(0.03 + 0.6 * patches, 0.52 + 0.2 * patches, far);
  when = mix(when, 0.78 + 0.18 * patches, head);
  float grain = noise(vWorld * 0.16) * 0.045 + noise(vWorld * 0.5) * 0.02;
  float gone = smoothstep(when - 0.05, when + 0.03, uState.x * 1.06 - 0.03 + grain - 0.03);
  if (uState.x < 0.001) gone = 0.0;
  // What is about to fall slides down a little first.
  vec4 hill = texture(uHill, uv - vec2(0.0, 0.035 * gone));
  vec4 c = mix(hill, under, gone);
  // Loose sand along the edge.
  float edge = gone * (1.0 - gone) * 4.0;
  c.rgb = mix(c.rgb, vec3(0.62, 0.54, 0.4) * c.a, edge * 0.45 * step(0.45, hash(floor(vWorld * 0.7))));
  finalColor = c * uColor;
}
`;

export class Sleeper {
  readonly view = new Container({ label: 'the hill' });
  private textures: { under: Texture; hill: Texture; eye: Texture } | null = null;
  private mesh: Mesh<Geometry, Shader> | null = null;
  /** Sand banked against its side, over the painting. */
  private bank: Mesh<Geometry, Shader> | null = null;
  private loading = false;
  private retryIn = 0;
  private idle = 0;
  private readonly state = new Float32Array([0, 0, 0, 0]);
  private fallen: number;
  private lids = 0;
  private blinkIn = 9;
  private firstLook = false;

  /** shed: stages already fallen in this save. */
  constructor(private readonly enabled: boolean, shed: number) {
    this.fallen = shed / SHED_AT.length;
  }

  /** The eye is opening for the first time: slowly. */
  wake(): void {
    this.firstLook = true;
    this.blinkIn = 14;
  }

  /** The basin's own sand strip, while it is loaded: it lies along the foot so nothing sits on a hard line. */
  sand(strip: Texture | null): void {
    this.bank?.destroy();
    this.bank = null;
    if (!strip) return;
    const basin = BIOME_GROUNDS.find((g) => g.id === 'basin')!;
    const spec = { ...basin, stripX0: GIANT.x0 - 60, stripX1: GIANT.head.x1 + 50, stripFadeWest: 90, stripFadeEast: 60, stripGaps: undefined };
    this.bank = createBiomeGroundStrip(spec, strip, (x) => BASIN_FLOOR - 7 - 6 * Math.sin(x * 0.0061) - 4 * Math.sin(x * 0.017 + 1));
    this.bank.visible = !!this.mesh;
    this.view.addChild(this.bank);
  }

  /** How fast sand is falling now (0..1), for puffs and sound. */
  falling = 0;

  /** shed: stages fallen; eye: it has woken; fx, fy: where Kestrel is. */
  update(dt: number, viewX0: number, viewX1: number, shed: number, eye: boolean, fx: number, fy: number): void {
    const want = shed / SHED_AT.length;
    const next = want > this.fallen ? Math.min(want, this.fallen + dt / 14) : want;
    this.falling = next > this.fallen ? 1 : Math.max(0, this.falling - dt);
    this.fallen = next;

    const near = viewX1 > PAINTED.x0 - LOAD_MARGIN && viewX0 < PAINTED.x1 + LOAD_MARGIN;
    this.retryIn = Math.max(0, this.retryIn - dt);
    if (near) {
      this.idle = 0;
      if (this.enabled && !this.textures && !this.loading && !this.retryIn) void this.load();
    } else if (this.textures && (viewX1 < PAINTED.x0 - KEEP_MARGIN || viewX0 > PAINTED.x1 + KEEP_MARGIN)) {
      this.idle += dt;
      if (this.idle > 20) this.release();
    }
    this.view.visible = viewX1 > PAINTED.x0 && viewX0 < PAINTED.x1;
    if (!this.view.visible || !this.mesh) return;

    // It looks at him when he is near, and dozes when he goes.
    const dx = fx - EYE.x;
    const dy = fy - EYE.y;
    const d = Math.hypot(dx, dy);
    this.blinkIn -= dt;
    if (this.blinkIn < -0.5) this.blinkIn = 7 + ((this.state[2] * 37 + 11) % 6);
    const awake = eye ? (this.blinkIn < 0 ? 0.05 : 1 - 0.95 * smooth((d - 1100) / 500)) : 0;
    const speed = this.blinkIn < 0 || this.lids < 0.1 && !this.firstLook ? 5 : this.firstLook ? 0.55 : 2.4;
    this.lids += (awake - this.lids) * Math.min(1, dt * speed);
    if (this.lids > 0.9) this.firstLook = false;
    const turn = Math.min(1, dt * 2);
    this.state[0] = this.fallen;
    this.state[1] = this.lids;
    this.state[2] += ((dx / Math.max(d, 260)) - this.state[2]) * turn;
    this.state[3] += ((dy / Math.max(d, 260)) - this.state[3]) * turn;
  }

  private async load(): Promise<void> {
    this.loading = true;
    const size = mobileProfile ? 'mobile' : 'desktop';
    const [w, h] = mobileProfile ? [2048, 384] : [4096, 768];
    const [ew, eh] = mobileProfile ? [256, 192] : [512, 384];
    const get = (name: string, width: number, height: number) => {
      const url = files[`./sleeper/${name}-${size}.webp`];
      if (!url) throw new Error(`no painting ${name}`);
      return fetchTexture(url, width, height, { repeatU: false, repeatV: false, mipmaps: true });
    };
    const got: Texture[] = [];
    try {
      const all = await Promise.allSettled([get('under', w, h), get('hill', w, h), get('eye', ew, eh)]);
      for (const r of all) if (r.status === 'fulfilled') got.push(r.value);
      if (got.length < all.length) throw (all.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason;
      this.textures = { under: got[0], hill: got[1], eye: got[2] };
      this.build();
    } catch (error) {
      for (const t of got) t.destroy(true);
      this.retryIn = 30;
      console.warn('The hill could not be painted. The plain ground stays.', error);
    }
    this.loading = false;
  }

  private build(): void {
    const { x0, x1, y0, y1 } = PAINTED;
    const t = this.textures!;
    const geometry = new Geometry({
      attributes: { aPosition: new Float32Array([x0, y0, x1, y0, x0, y1, x1, y1]) },
      indexBuffer: new Uint32Array([0, 1, 2, 1, 3, 2]),
    });
    const shader = Shader.from({
      gl: { vertex: VERTEX, fragment: FRAGMENT, name: 'fathomlight-sleeper' },
      resources: {
        uTexture: t.under.source,
        uHill: t.hill.source,
        uEyeOpen: t.eye.source,
        sleeperUniforms: {
          uRect: { value: new Float32Array([x0, y0, x1 - x0, y1 - y0]), type: 'vec4<f32>' },
          uEye: { value: new Float32Array([EYE.x, EYE.y, EYE.w, EYE.h]), type: 'vec4<f32>' },
          uState: { value: this.state, type: 'vec4<f32>' },
        },
      },
    });
    this.mesh = new Mesh({ geometry, shader, label: 'the hill, painted' });
    this.mesh.once('destroyed', () => geometry.destroy(true));
    this.view.addChildAt(this.mesh, 0);
    if (this.bank) this.bank.visible = true;
  }

  private release(): void {
    this.mesh?.destroy();
    this.mesh = null;
    if (this.bank) this.bank.visible = false;
    if (this.textures) for (const t of Object.values(this.textures)) t.destroy(true);
    this.textures = null;
    this.idle = 0;
  }
}
