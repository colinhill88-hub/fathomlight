import { Geometry, Mesh, Shader, Texture, UniformGroup } from 'pixi.js';
import { RT_VERTEX, GLSL_COMMON } from '../fx/shared';
import { GLSL_SURFACE_MOTION, type SurfaceMotion } from '../fx/surfaceMotion';
import { GLSL_EUROPA_SURFACE } from '../fx/europaLight';
import { setSpans } from '../fx/lighting';
import { WORLD_H, WORLD_SPAN, WORLD_X0 } from '../world/terrain';

/**
 * Depth underwater (Colin, Dec 4, 2026): light shafts as volumes.
 *
 * water.ts paints flat bands of light running straight down. These are beams in perspective:
 * they fan out from where the sun is, far above the surface, so they spread as they go down and
 * lean with the time of day. They lie deeper than the scenery in front, so they slide past more
 * slowly than the world as the camera moves (parallax); they break up along their length, flicker
 * with the waves overhead, fade with depth and in overcast weather, and stop where rock shades the
 * water (the same mask as the water shader).
 *
 * Added light only (premultiplied, alpha 0), drawn over the painted backdrops and under the lit
 * scene. A small shader of its own for the same reason as sea3d.ts. `?water3d=off` turns it off.
 */

/** Earth's beams, or Europa's: fainter, cold and unchanging, and only under open water. */
const buildFragment = (eu: boolean): string => /* glsl */ `
precision highp float;

in vec2 vUV;
out vec4 finalColor;

uniform float uTime;
uniform vec2 uCam;
uniform vec2 uView;
uniform vec2 uWorld;
uniform vec2 uOrigin;
uniform sampler2D uMask;
uniform float uStrength;

${GLSL_COMMON}
${eu ? GLSL_EUROPA_SURFACE : GLSL_SURFACE_MOTION}

void main() {
  finalColor = vec4(0.0);
  vec2 wp = uCam + vUV * uView;
  float d = wp.y;
  if (d < 2.0 || d > 1500.0 || uStrength <= 0.0) return;
  float s = d - ${eu ? '(openAt(wp.x) > 0.5 ? openWave(wp.x, uTime) : 0.0)' : 'waterline(wp.x, uTime)'};
  if (s < 0.0) return;

  ${eu ? `
  float sunX = 0.3;
  float light = 1.0;
  float overcast = 0.0;
  ` : `
  // The sun, on water.ts's clock.
  float dayPhase = fract(uTime / 360.0 + 0.715);
  float sunAngle = (dayPhase - 0.25) * 6.2831853;
  float sunElev = sin(sunAngle);
  float dayAmt = smoothstep(-0.14, 0.28, sunElev);
  float du = (sunElev - 0.04) / 0.22;
  float duskAmt = exp(-(du * du));
  float overcast = weatherOvercast(uTime);
  float sunX = -cos(sunAngle) * 0.56;
  float moonVis = smoothstep(-0.08, 0.14, -sunElev);
  float sunVis = smoothstep(-0.18, 0.02, sunElev);
  float light = max(sunVis * mix(0.35, 1.0, dayAmt), moonVis * 0.25);
  if (light <= 0.01) return;
  `}

  // Where the beams come from: above the surface, toward the sun (refraction keeps them steep).
  float cx = uCam.x + uView.x * 0.5;
  vec2 src = vec2(cx + sunX * uView.y * 0.55, -uView.y * 1.5 - 300.0);
  vec2 rel = wp - src;
  float a = atan(rel.x, rel.y);
  // Parallax: the beams lie deep, so they slide by slower than the world.
  float ph = a * 18.0 + cx * 0.0008;
  // Beams of uneven width at uneven distances (noise, not sines, which repeated like a fence).
  float b = smoothstep(0.50, 1.0, noise(vec2(ph * 0.42, uTime * 0.05))) * 0.75
    + smoothstep(0.55, 1.0, noise(vec2(ph * 1.15 + 17.0, uTime * 0.07))) * 0.6
    + smoothstep(0.60, 1.0, noise(vec2(ph * 2.9 + 53.0, uTime * 0.10))) * 0.4;
  // Broken up along their length, and flickering with the waves overhead.
  float along = rel.y;
  b *= 0.3 + 0.7 * noise(vec2(ph * 1.3, along * 0.0035 - uTime * 0.07));
  b *= 0.82 + 0.18 * sin(along * 0.045 - uTime * 1.7 + ph * 0.7);
  // Brightest just under the surface, gone in the deep; soft right at the surface.
  b *= exp(-s / 360.0) * smoothstep(0.0, 36.0, s);
  float vis = texture(uMask, clamp((wp - uOrigin) / uWorld, 0.0, 1.0)).r;
  b *= vis;

  ${eu ? 'vec3 tint = vec3(0.58, 0.82, 0.98);' : `vec3 tint = mix(vec3(0.42, 0.62, 0.82), vec3(0.78, 0.95, 0.90), dayAmt);
  tint = mix(tint, vec3(1.0, 0.74, 0.48), duskAmt * 0.8);`}
  float k = uStrength * light * (1.0 - overcast * 0.65) * 0.42;
  finalColor = vec4(tint * b * k, 0.0);
}
`;

export class Shafts3D {
  readonly view: Mesh<Geometry, Shader>;
  private readonly u: { uTime: number; uCam: Float32Array; uView: Float32Array; uStrength: number; uSpans?: Float32Array };

  constructor(mask: Texture, surface: SurfaceMotion, europa?: { w: number; h: number }) {
    const geometry = new Geometry({
      attributes: { aPosition: [0, 0, 1, 0, 1, 1, 0, 1] },
      indexBuffer: [0, 1, 2, 0, 2, 3],
    });
    const uniforms = new UniformGroup({
      uTime: { value: 0, type: 'f32' },
      uCam: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
      uView: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
      uWorld: { value: new Float32Array(europa ? [europa.w, europa.h] : [WORLD_SPAN, WORLD_H]), type: 'vec2<f32>' },
      uOrigin: { value: new Float32Array([europa ? 0 : WORLD_X0, 0]), type: 'vec2<f32>' },
      uStrength: { value: 1, type: 'f32' },
      uLivingWater: { value: 1, type: 'f32' },
      uImpacts: { value: surface.data, type: 'vec4<f32>', size: 4 },
      ...(europa ? { uSpans: { value: new Float32Array(8), type: 'vec4<f32>' as const, size: 2 } } : {}),
    });
    this.u = uniforms.uniforms as Shafts3D['u'];
    this.view = new Mesh({
      geometry,
      shader: Shader.from({
        gl: { vertex: RT_VERTEX, fragment: buildFragment(!!europa), name: europa ? 'fathomlight-shafts3d-europa' : 'fathomlight-shafts3d' },
        resources: { shaftUniforms: uniforms, uMask: mask.source },
      }),
    });
  }

  /** The same camera as Water.update; strength 0 hides it (inside, or in caves). */
  update(time: number, camX: number, camY: number, viewW: number, viewH: number, strength: number, spans?: [number, number][]): void {
    const u = this.u;
    if (spans && u.uSpans) setSpans(u.uSpans, spans);
    u.uTime = time;
    u.uCam[0] = camX;
    u.uCam[1] = camY;
    u.uView[0] = viewW;
    u.uView[1] = viewH;
    u.uStrength = strength;
    this.view.visible = strength > 0.01 && camY + viewH > 0 && camY < 1500;
  }
}
