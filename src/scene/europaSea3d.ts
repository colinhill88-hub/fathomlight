import { Geometry, Mesh, Shader, UniformGroup } from 'pixi.js';
import { RT_VERTEX, GLSL_COMMON } from '../fx/shared';

/**
 * Europa's open water in 3D (Colin, Dec 4, 2026: "europa water needs the same treatment as earth").
 *
 * The same idea as Earth's sea (src/scene/sea3d.ts), for the open leads in the ice: the floe
 * field and a broken skylight. Europa's waterline is at y = 0.
 *  - From above, the water is a plane running back to a horizon in perspective. It mirrors the
 *    black sky (Fresnel), with a glitter path of amber light under Jupiter.
 *  - From below, the underside is a mirror of the cold, lamp-lit water (total internal
 *    reflection), with dark windows where a wave tilts enough to see the sky (Snell's window),
 *    edged in silver.
 *
 * Full-screen passes, like Earth's, but only drawn inside the open spans (soft at their ends).
 * Small on purpose: no Earth sky clock, no water mask (see sea3d.ts on why big shaders failed).
 */

const fragment = /* glsl */ `
precision highp float;

in vec2 vUV;
out vec4 finalColor;

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uCam;
uniform vec2 uView;
uniform vec4 uSpans;
uniform float uJupX;
uniform float uPass;

${GLSL_COMMON}

vec3 seaWave(vec2 p, float t, float fp, float ang, float len, float amp, float phase) {
  vec2 dir = vec2(sin(ang), cos(ang));
  float k = 6.2831853 / len;
  // Europa's gravity is weak: its waves run slowly.
  float omega = sqrt(120.0 * k);
  float a = amp * exp(-k * k * fp * fp * 0.9);
  float ph = dot(dir, p) * k - omega * t + phase;
  float c = cos(ph);
  return vec3(a * sin(ph), a * k * dir.x * c, a * k * dir.y * c);
}

vec3 seaWaves(vec2 p, float t, float fp) {
  return seaWave(p, t, fp, 0.3, 84.0, 2.0, 0.0)
    + seaWave(p, t, fp, -0.7, 52.0, 1.2, 1.7)
    + seaWave(p, t, fp, 1.1, 31.0, 0.7, 3.4)
    + seaWave(p, t, fp, -1.25, 19.0, 0.42, 5.1)
    + seaWave(p, t, fp, 0.6, 11.0, 0.22, 6.8);
}

// The waterline: the same swell as the scene's meniscus line.
float waterlineEu(float x, float t) {
  return sin(x * 0.022 + t * 1.9) * 2.6 + sin(x * 0.056 - t * 2.8) * 1.1;
}

float inSpan(float x, vec2 s) {
  return smoothstep(s.x - 4.0, s.x + 26.0, x) * (1.0 - smoothstep(s.y - 26.0, s.y + 4.0, x));
}

void main() {
  finalColor = vec4(0.0);
  vec2 wp = uCam + vUV * uView;
  float d = wp.y;
  if (d < -130.0 || d > 130.0) return;
  float open = max(inSpan(wp.x, uSpans.xy), inSpan(wp.x, uSpans.zw));
  if (open <= 0.0) return;
  float wave = waterlineEu(wp.x, uTime);
  float s = d - wave;
  float edge = max(0.6, 0.85 * uView.y / uResolution.y);
  float above = 1.0 - smoothstep(-edge, edge, s);
  float camAbove = smoothstep(260.0, -40.0, uCam.y + uView.y * 0.5);
  float planeH = mix(30.0, 70.0, camAbove);
  float planeU = 50.0;
  if (uPass < 0.5 ? (d < -planeH - 4.0 || s > edge * 2.0) : (s < -edge * 2.0 || s > planeU)) return;

  float cx = uCam.x + uView.x * 0.5;
  float wpp = uView.y / uResolution.y;
  // The sky: near black, a little blue at the horizon; Jupiter's amber light.
  vec3 cZen = vec3(0.012, 0.018, 0.035);
  vec3 cHor = vec3(0.07, 0.10, 0.15);
  vec3 jup = vec3(0.95, 0.74, 0.48);
  vec3 jupD = normalize(vec3((uJupX - cx) / (uView.y * 1.4), 0.32, 1.0));
  // The cold water itself.
  vec3 deep = vec3(0.06, 0.20, 0.27);
  vec3 lit = vec3(0.20, 0.42, 0.50);

  if (uPass < 0.5) {
    float swell = sin(wp.x * 0.007 + uTime * 0.35) * 2.6 + sin(wp.x * 0.019 - uTime * 0.22) * 1.2;
    float yHor = -planeH + swell;
    float tP = clamp((d - yHor) / max(4.0, wave - yHor), 0.002, 1.0);
    float f = planeH * 4.0;
    float Z = f / tP;
    vec2 P = vec2(cx + (wp.x - cx) / tP, Z - f);
    float fp = max(f / (planeH * tP * tP), 1.0 / tP) * wpp;
    vec3 H = seaWaves(P, uTime, fp);
    vec3 N = normalize(vec3(-H.y, 1.0, -H.z));
    vec3 V = normalize(vec3(P.x - cx, -planeH, Z));
    vec3 R = reflect(V, N);
    R.y = abs(R.y);
    float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(-V, N), 0.0, 1.0), 5.0);
    vec3 skyR = mix(cHor, cZen, smoothstep(0.0, 0.5, R.y));
    // Jupiter's broad glow in the mirror, and its glitter path on the waves.
    float jd = max(dot(R, jupD), 0.0);
    float j8 = jd * jd; j8 *= j8; j8 *= j8;
    skyR += jup * pow(j8, 4.0) * 0.35;
    vec3 body = deep * 0.9 + lit * 0.15 * smoothstep(0.0, 3.0, H.x);
    vec3 sea = mix(body, skyR, F);
    sea += jup * (pow(j8, 60.0) * 1.6 + pow(j8, 9.0) * 0.18);
    // Starlight sparkles on the crests.
    sea += vec3(0.7, 0.85, 1.0) * pow(max(dot(R, normalize(vec3(sin(P.x * 0.37), 0.6, 1.0))), 0.0), 220.0) * 0.6;
    sea = mix(sea, cHor, (1.0 - exp(-(Z - f) / (f * 9.0))) * 0.7);
    // Let the distant plane dissolve into the painted sky and Jupiter.
    float horizonFade = smoothstep(0.0, 0.58, tP);
    float a = above * horizonFade * open;
    finalColor = vec4(sea * a, a);
  } else {
    float tU = clamp(1.0 - max(s, 0.0) / planeU, 0.002, 1.0);
    float f = planeU * 2.5;
    float Z = f / tU;
    vec2 P = vec2(cx + (wp.x - cx) / tU, Z - f);
    float fp = max(f / (planeU * tU * tU), 1.0 / tU) * wpp;
    vec3 H = seaWaves(P, uTime, fp);
    vec3 N = normalize(vec3(-H.y, 1.0, -H.z));
    vec3 V = normalize(vec3(P.x - cx, planeU, Z));
    float cosI = dot(V, N);
    float win = smoothstep(0.44, 0.56, cosI);
    // The mirror shows the water below; the windows show the night sky, warm toward Jupiter.
    vec3 mirror = mix(deep, lit, 0.55);
    vec3 R = refract(V, N, 1.33);
    float jk = pow(max(dot(normalize(vec3(R.x, abs(R.y), R.z)), jupD), 0.0), 18.0);
    vec3 skyIn = mix(cHor * 1.2, cZen, 0.4) + jup * jk * 0.5;
    vec3 under = mix(mirror, skyIn, win);
    under += vec3(0.40, 0.55, 0.60) * smoothstep(0.36, 0.44, cosI) * (1.0 - win) * 0.55;
    float far = 1.0 - exp(-(Z - f) / (f * 2.5));
    float a = (1.0 - above) * (1.0 - far) * 0.6 * open;
    vec3 film = vec3(0.18, 0.28, 0.32) * exp(-max(s, 0.0) * 0.12) * (1.0 - above) * open;
    finalColor = vec4(under * a + film, a);
  }
}
`;

/** `?water3d=off` keeps the old flat drawing (on Europa as on Earth). */
export function europaSea3dEnabled(): boolean {
  if (typeof location === 'undefined') return false;
  const q = new URLSearchParams(location.search);
  return q.get('water3d') !== 'off' && q.get('waterExp') !== 'off';
}

export class EuropaSea3D {
  /** The water from above the waterline (behind Kestrel and the scenery in front). */
  readonly above: Mesh<Geometry, Shader>;
  /** The underside from below. */
  readonly below: Mesh<Geometry, Shader>;
  private readonly u: {
    uTime: number;
    uResolution: Float32Array;
    uCam: Float32Array;
    uView: Float32Array;
    uSpans: Float32Array;
    uJupX: number;
  };

  constructor() {
    const geometry = new Geometry({
      attributes: { aPosition: [0, 0, 1, 0, 1, 1, 0, 1] },
      indexBuffer: [0, 1, 2, 0, 2, 3],
    });
    const uniforms = new UniformGroup({
      uTime: { value: 0, type: 'f32' },
      uResolution: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
      uCam: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
      uView: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
      uSpans: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
      uJupX: { value: 0, type: 'f32' },
    });
    const make = (pass: number) => Shader.from({
      gl: { vertex: RT_VERTEX, fragment, name: 'fathomlight-europa-sea3d' },
      resources: { seaUniforms: uniforms, passUniforms: { uPass: { value: pass, type: 'f32' } } },
    });
    this.u = uniforms.uniforms as EuropaSea3D['u'];
    this.above = new Mesh({ geometry, shader: make(0) });
    this.below = new Mesh({ geometry, shader: make(1) });
  }

  /**
   * cam: the view's top-left in world units and its size; px: the drawing size in device pixels.
   * spans: up to two open stretches [x0, x1] (none hides it); jupX: Jupiter's middle, world x.
   */
  update(time: number, camX: number, camY: number, viewW: number, viewH: number, pxW: number, pxH: number, spans: [number, number][], jupX: number): void {
    const u = this.u;
    u.uTime = time;
    u.uCam[0] = camX;
    u.uCam[1] = camY;
    u.uView[0] = viewW;
    u.uView[1] = viewH;
    u.uResolution[0] = pxW;
    u.uResolution[1] = pxH;
    const a = spans[0] ?? [0, 0];
    const b = spans[1] ?? [0, 0];
    u.uSpans[0] = a[0];
    u.uSpans[1] = a[1];
    u.uSpans[2] = b[0];
    u.uSpans[3] = b[1];
    u.uJupX = jupX;
    // Nothing open in view: skip both passes.
    const on = spans.some(([x0, x1]) => x1 > camX - 40 && x0 < camX + viewW + 40) && camY < 140 && camY + viewH > -140;
    this.above.visible = this.below.visible = on;
  }
}
