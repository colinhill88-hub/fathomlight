import { Geometry, Mesh, Shader, Texture, UniformGroup } from 'pixi.js';
import { RT_VERTEX, GLSL_COMMON } from '../fx/shared';
import { GLSL_SURFACE_MOTION, type SurfaceMotion } from '../fx/surfaceMotion';
import { SEA_SPAN, SEA_X0, WORLD_H } from '../world/terrain';

/**
 * Dec 4, 2026 prototype: a 3D-looking sea surface (?water3d=off turns it off).
 *
 * The open sea is a plane seen in perspective: a point on screen between the waterline (the
 * scene's own distance) and the horizon is a point on that plane further away. Its height is a
 * field of crossing waves, and their slopes give each pixel a normal to light it with.
 *  - `above`: the sea from above the waterline, drawn just over the water shader (water.ts):
 *    sky reflected by Fresnel, a glitter path under the sun or moon, light through the crests,
 *    and foam in wind.
 *  - `below`: the underside from below, drawn see-through over the painted scenery (which covers
 *    the water behind it): mostly a mirror of the water (total internal reflection), bright where
 *    a wave tilts enough to see the sky through it (Snell's window).
 *
 * A small shader of its own on purpose: with this code inside the big water shader, the program
 * failed to link on Windows (ANGLE/D3D11) and the GPU reset until Chrome turned WebGL off.
 * Its sky is a simpler copy of water.ts's (one sunrise and sunset palette).
 */

const fragment = /* glsl */ `
precision highp float;

in vec2 vUV;
out vec4 finalColor;

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uCam;
uniform vec2 uView;
uniform vec2 uWorld;
uniform vec2 uOrigin;
uniform sampler2D uMask;
uniform float uFidelity;
uniform float uPass;

${GLSL_COMMON}
${GLSL_SURFACE_MOTION}

// One wave: angle of travel (0 = straight away from us), wavelength and height in world units
// (75 per metre), and a phase offset. Returns height and its slopes across (x) and away (z).
// fp: how much plane one pixel covers, so ripples too fine to draw fade out instead of shimmering.
vec3 seaWave(vec2 p, float t, float fp, float ang, float len, float amp, float phase) {
  vec2 dir = vec2(sin(ang), cos(ang));
  float k = 6.2831853 / len;
  // Deep-water waves: longer ones run faster (gravity softened for a calm, readable sea).
  float omega = sqrt(380.0 * k);
  float a = amp * exp(-k * k * fp * fp * 1.8);
  float ph = dot(dir, p) * k - omega * t + phase;
  float c = cos(ph);
  return vec3(a * sin(ph), a * k * dir.x * c, a * k * dir.y * c);
}

vec3 seaWaves(vec2 p, float t, float wind, float fp) {
  // Real crests are short: they run a little way, bend and die out. Without this each wave was one
  // endless straight ridge, and toward the horizon they stacked up into stripes.
  p += (vec2(noise(p * 0.011 + t * 0.05), noise(p * 0.011 + 41.0 - t * 0.04)) - 0.5) * 70.0;
  float group = mix(0.25, 1.35, noise(p * vec2(0.016, 0.009) - t * 0.09));
  float big = (1.0 + wind * 1.8) * group;
  float small = (1.0 + wind * 0.7) * mix(1.25, 0.6, group * 0.7);
  return seaWave(p, t, fp, 0.25, 96.0, 2.4 * big, 0.0)
    + seaWave(p, t, fp, -0.65, 58.0, 1.4 * big, 1.7)
    + seaWave(p, t, fp, 1.15, 35.0, 0.85 * small, 3.4)
    + seaWave(p, t, fp, -1.3, 22.0, 0.5 * small, 5.1)
    + seaWave(p, t, fp, 0.7, 13.0, 0.28 * small, 6.8)
    + seaWave(p, t, fp, -0.2, 8.0, 0.16 * small, 8.5);
}

void main() {
  finalColor = vec4(0.0);
  vec2 wp = uCam + vUV * uView;
  float d = wp.y;
  // The surface is at y = 0; the sea above it and the underside below stay well inside this.
  if (d < -130.0 || d > 130.0) return;
  float wave = waterline(wp.x, uTime);
  float windAmt = weatherWind(uTime);
  float s = d - wave;
  float edge = mix(1.2, max(0.25, 0.85 * uView.y / uResolution.y), uFidelity);
  float above = 1.0 - smoothstep(-edge, edge, s);
  float camAbove = smoothstep(260.0, -40.0, uCam.y + uView.y * 0.5);
  float planeH = mix(30.0, 74.0, camAbove) + windAmt * 6.0;
  float planeU = 52.0 + windAmt * 8.0;
  if (uPass < 0.5 ? (d < -planeH - 2.0 || s > edge * 2.0) : (s < -edge * 2.0 || s > planeU)) return;

  // The light of the day, on water.ts's clock.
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
  vec3 cZen = mix(mix(vec3(0.03, 0.05, 0.11), vec3(0.28, 0.54, 0.76), dayAmt), vec3(0.18, 0.22, 0.40), dusk);
  cHor = mix(cHor, mix(vec3(0.12, 0.17, 0.22), vec3(0.52, 0.60, 0.64), dayAmt), overcast * 0.78);
  cMid = mix(cMid, mix(vec3(0.08, 0.11, 0.16), vec3(0.34, 0.42, 0.48), dayAmt), overcast * 0.82);
  cZen = mix(cZen, mix(vec3(0.04, 0.06, 0.10), vec3(0.20, 0.27, 0.34), dayAmt), overcast * 0.82);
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
  float vis = texture(uMask, clamp((wp - uOrigin) / uWorld, 0.0, 1.0)).r;

  float cx = uCam.x + uView.x * 0.5;
  float wpp = uView.y / uResolution.y;

  if (uPass < 0.5) {
    // ---- The sea from just above it (taller when the camera is up at the surface) ----
    float yHor = -planeH + sin(wp.x * 0.0028 + uTime * 0.35) * 0.8;
    // 1 at the waterline, toward 0 at the horizon; Z is the distance to that bit of sea.
    float tP = clamp((d - yHor) / max(4.0, wave - yHor), 0.002, 1.0);
    float f = planeH * 4.0;
    float Z = f / tP;
    vec2 P = vec2(cx + (wp.x - cx) / tP, Z - f);
    float fp = max(f / (planeH * tP * tP), 1.0 / tP) * wpp;
    vec3 H = seaWaves(P, uTime, windAmt, fp);
    vec3 N = normalize(vec3(-H.y, 1.0, -H.z));
    vec3 V = normalize(vec3(P.x - cx, -planeH, Z));
    vec3 R = reflect(V, N);
    R.y = abs(R.y);
    // Fresnel: see-through looking down near us, a mirror of the sky toward the horizon.
    float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(-V, N), 0.0, 1.0), 5.0);
    // Mostly the low sky near the horizon (keeps the Choir's violet and magenta out of the sea).
    float rH = clamp(R.y * 1.3, 0.0, 1.0);
    vec3 skyR = mix(cHor, mix(cHor, cMid, 0.45), smoothstep(0.0, 0.6, rH));
    float parX = vUV.x + uCam.x * 0.000018;
    float rc = noise(vec2(parX * 3.8 + uTime * 0.007 + R.x * 0.6, rH * 4.2));
    skyR = mix(skyR, cloudCol, smoothstep(mix(0.46, 0.24, overcast), mix(0.78, 0.66, overcast), rc) * smoothstep(0.04, 0.24, rH) * mix(0.5, 0.8, overcast));
    vec3 body = waterColor(14.0) * 1.05 + underGlow * 0.12;
    // Light coming through the thin tops of the waves.
    body += vec3(0.08, 0.24, 0.21) * smoothstep(0.0, 3.0 * (1.0 + windAmt), H.x);
    vec3 sea = mix(body, skyR, F);
    // The sun's (or moon's) glitter path, lying on the waves under it.
    vec3 sunD = normalize(vec3(sunX * uView.y / f, mix(0.04, 0.7, clamp(sunY, 0.0, 1.0)), 1.0));
    vec3 moonD = normalize(vec3(moonX * uView.y / f, mix(0.04, 0.7, clamp(moonY, 0.0, 1.0)), 1.0));
    float sd = max(dot(R, sunD), 0.0);
    float md = max(dot(R, moonD), 0.0);
    float sd8 = sd * sd; sd8 *= sd8; sd8 *= sd8;
    float md8 = md * md; md8 *= md8; md8 *= md8;
    float clearSky = 1.0 - overcast * 0.7;
    sea += reflCol * (pow(sd8, 110.0) * 3.0 + pow(sd8, 7.5) * 0.3) * sunVis * clearSky;
    sea += vec3(0.75, 0.86, 1.0) * (pow(md8, 110.0) * 1.6 + pow(md8, 7.5) * 0.16) * moonVis * clearSky;
    // Wind: white horses on the crests.
    float foam = windAmt * smoothstep(1.5, 4.5, H.x) * smoothstep(0.35, 0.7, noise(P * vec2(0.05, 0.08) + uTime * 0.3));
    sea = mix(sea, vec3(0.92, 0.97, 0.96), foam * 0.7);
    // Haze toward the horizon.
    sea = mix(sea, cHor, (1.0 - exp(-(Z - f) / (f * 9.0))) * 0.75);
    float a = above * smoothstep(yHor, yHor + edge * 2.0, d);
    finalColor = vec4(sea * a, a);
  } else {
    // ---- The underside, seen from below: it runs away to an eye-level horizon under the waterline ----
    float tU = clamp(1.0 - max(s, 0.0) / planeU, 0.002, 1.0);
    float f = planeU * 2.5;
    float Z = f / tU;
    vec2 P = vec2(cx + (wp.x - cx) / tU, Z - f);
    float fp = max(f / (planeU * tU * tU), 1.0 / tU) * wpp;
    vec3 H = seaWaves(P, uTime, windAmt, fp);
    vec3 N = normalize(vec3(-H.y, 1.0, -H.z));
    vec3 V = normalize(vec3(P.x - cx, planeU, Z));
    float cosI = dot(V, N);
    // Softer than the real critical angle (cos 0.66), so these gentle waves still open windows.
    float win = smoothstep(0.44, 0.56, cosI);
    vec3 mirror = mix(waterColor(max(d, 0.0) + 60.0) * 1.15, underGlow, 0.22);
    vec3 skyIn = mix(underGlow * 1.5, mix(cHor, cMid, 0.3), 0.55) + reflCol * 0.12 * (sunVis + moonVis * 0.4);
    vec3 under = mix(mirror, skyIn, win);
    // Silver at the edge of each window, as real wave undersides glint.
    under += vec3(0.30, 0.42, 0.42) * smoothstep(0.36, 0.44, cosI) * (1.0 - win) * 0.5;
    float far = 1.0 - exp(-(Z - f) / (f * 2.5));
    float a = (1.0 - above) * (1.0 - far) * mix(0.45, 0.7, vis);
    // A thin bright film just under the meniscus (added light).
    vec3 film = vec3(0.16, 0.24, 0.22) * exp(-max(s, 0.0) * 0.12) * vis * (1.0 - above);
    finalColor = vec4(under * a + film, a);
  }
}
`;

export class Sea3D {
  /** The sea above the waterline: goes just above the water shader's view. */
  readonly above: Mesh<Geometry, Shader>;
  /** The underside: goes above the painted backdrops. */
  readonly below: Mesh<Geometry, Shader>;
  private readonly u: {
    uTime: number;
    uResolution: Float32Array;
    uCam: Float32Array;
    uView: Float32Array;
    uOrigin: Float32Array;
  };

  constructor(mask: Texture, surface: SurfaceMotion, fidelity = false) {
    const geometry = new Geometry({
      attributes: { aPosition: [0, 0, 1, 0, 1, 1, 0, 1] },
      indexBuffer: [0, 1, 2, 0, 2, 3],
    });
    const uniforms = new UniformGroup({
      uTime: { value: 0, type: 'f32' },
      uResolution: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
      uCam: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
      uView: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
      uWorld: { value: new Float32Array([SEA_SPAN, WORLD_H]), type: 'vec2<f32>' },
      uOrigin: { value: new Float32Array([SEA_X0, 0]), type: 'vec2<f32>' },
      uFidelity: { value: fidelity ? 1 : 0, type: 'f32' },
      uLivingWater: { value: 1, type: 'f32' },
      uImpacts: { value: surface.data, type: 'vec4<f32>', size: 4 },
    });
    const make = (pass: number) => Shader.from({
      gl: { vertex: RT_VERTEX, fragment, name: 'fathomlight-sea3d' },
      resources: { seaUniforms: uniforms, passUniforms: { uPass: { value: pass, type: 'f32' } }, uMask: mask.source },
    });
    this.u = uniforms.uniforms as Sea3D['u'];
    this.above = new Mesh({ geometry, shader: make(0) });
    this.below = new Mesh({ geometry, shader: make(1) });
  }

  /** The same camera as Water.update. */
  update(time: number, camX: number, camY: number, viewW: number, viewH: number, pxW: number, pxH: number, sea = 0): void {
    const u = this.u;
    u.uTime = time;
    u.uCam[0] = camX;
    u.uCam[1] = camY - sea;
    u.uOrigin[1] = -sea;
    u.uView[0] = viewW;
    u.uView[1] = viewH;
    u.uResolution[0] = pxW;
    u.uResolution[1] = pxH;
  }
}
