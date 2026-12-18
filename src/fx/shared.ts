/** Common detail response for lit exterior and interior artwork. */
export const GLSL_DETAIL = /* glsl */ `
// A shoulder on the light gain keeps bright materials distinct when lamps overlap.
vec3 retainHighlightDetail(vec3 light) {
  float peak = max(light.r, max(light.g, light.b));
  float excess = max(0.0, peak - 0.88);
  return light * (1.0 - (excess - excess / (1.0 + 1.05 * excess)) / max(peak, 0.001));
}

// Broad strokes still suggest relief. A dark ink edge alone is not a cliff.
vec2 limitRelief(vec2 gradient) {
  return gradient / (1.0 + 3.5 * length(gradient));
}
`;

/** Water and lighting agree on depth color. TypeScript's waterColor tints distant rocks. */
export const GLSL_COMMON = /* glsl */ `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

// Milestone 5: below about 11 m light fades more slowly, so the floor of the
// 22 m Kestrel basin (where the factory goes) stays readable instead of black.
float depthLook(float d) {
  return d < 800.0 ? d : 800.0 + (d - 800.0) * 0.25;
}

// Water colour at a depth (world units, 75 per metre). Warm tones fade first,
// so it goes from pale sunlit teal to blue-green to blue-black.
vec3 waterColor(float d) {
  d = depthLook(d);
  vec3 c0 = vec3(0.64, 0.82, 0.78);
  vec3 c1 = vec3(0.25, 0.53, 0.55);
  vec3 c2 = vec3(0.08, 0.26, 0.33);
  vec3 c3 = vec3(0.025, 0.10, 0.16);
  vec3 c = mix(c0, c1, smoothstep(0.0, 380.0, d));
  c = mix(c, c2, smoothstep(250.0, 800.0, d));
  c = mix(c, c3, smoothstep(700.0, 1250.0, d));
  // Milestone 10: the trench, from about 40 m down, fades to near black.
  c = mix(c, vec3(0.006, 0.03, 0.055), smoothstep(1350.0, 2300.0, d));
  return c;
}

// How much sunlight of each colour survives down to a depth.
vec3 absorb(float d) {
  d = depthLook(d);
  return exp(-max(d, 0.0) * vec3(0.00095, 0.00036, 0.00026));
}
`;

const stops: [number, number, number][] = [
  [0.64, 0.82, 0.78],
  [0.25, 0.53, 0.55],
  [0.08, 0.26, 0.33],
  [0.025, 0.1, 0.16],
];

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function mix3(a: number[], b: number[], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** TypeScript copy of the shader's waterColor. Returns r, g, b in 0..1. */
export function waterColor(d: number): [number, number, number] {
  if (d > 800) d = 800 + (d - 800) * 0.25;
  let c = mix3(stops[0], stops[1], smoothstep(0, 380, d));
  c = mix3(c, stops[2], smoothstep(250, 800, d));
  c = mix3(c, stops[3], smoothstep(700, 1250, d));
  c = mix3(c, [0.006, 0.03, 0.055], smoothstep(1350, 2300, d));
  return c;
}

/**
 * TypeScript copy of water.ts's Day/Night clock night factor (0 during day, 1 at midnight).
 * Matches `dayPhase = fract(uTime / 360.0 + 0.715)` and `nightAmt = smoothstep(0.08, -0.26, sunElev)`.
 */
export function nightFactor(skyTime: number): number {
  const dayPhase = (((skyTime / 360 + 0.715) % 1) + 1) % 1;
  const sunElev = Math.sin((dayPhase - 0.25) * Math.PI * 2);
  // smoothstep(0.08, -0.26, sunElev): 0 when sunElev >= 0.08, 1 when sunElev <= -0.26.
  return smoothstep(0, 1, (0.08 - sunElev) / 0.34);
}

/**
 * Multiplicative RGB tint for shallow-water backdrop layers at night so sunlit paintings
 * darken and cool into moonlit tones instead of glowing under the night sky.
 * Exact [1, 1, 1] during daytime and below ~1100 wu where daylight no longer reaches.
 */
export function shallowNightTint(skyTime: number, depth: number): [number, number, number] {
  const night = nightFactor(skyTime);
  if (night <= 0) return [1, 1, 1];
  const shallow = 1 - smoothstep(350, 1100, depth);
  const k = night * shallow;
  if (k <= 0) return [1, 1, 1];
  return [1 - k * 0.62, 1 - k * 0.48, 1 - k * 0.34];
}

/** A full-screen rectangle; the shaders map it straight onto the screen. */
export const FULLSCREEN_VERTEX = /* glsl */ `
in vec2 aPosition;
out vec2 vUV;

void main() {
  vUV = aPosition;
  gl_Position = vec4(aPosition.x * 2.0 - 1.0, 1.0 - aPosition.y * 2.0, 0.0, 1.0);
}
`;

/**
 * The same rectangle for shaders that draw into an off-screen picture (a
 * render texture), which Pixi stores upside down compared with the screen.
 * Since graphics session G1 the whole world is drawn into the HDR picture
 * first, so the water and the lighting use this one.
 */
export const RT_VERTEX = /* glsl */ `
in vec2 aPosition;
out vec2 vUV;

void main() {
  vUV = aPosition;
  gl_Position = vec4(aPosition.x * 2.0 - 1.0, aPosition.y * 2.0 - 1.0, 0.0, 1.0);
}
`;
