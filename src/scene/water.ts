import { GLSL_SURFACE_MOTION, type SurfaceMotion } from '../fx/surfaceMotion';
import { Container, Geometry, Mesh, Shader, Texture, UniformGroup } from 'pixi.js';
import { RT_VERTEX, GLSL_COMMON } from '../fx/shared';
import { WORLD_H, WORLD_SPAN, WORLD_X0 } from '../world/terrain';

/**
 * The open water behind everything: one rectangle covering the screen,
 * coloured per pixel by a GPU shader. It works in world coordinates, so the
 * colour follows real depth as the camera moves:
 *  - depth colour (warm tones fade first),
 *  - the rippling underside of the surface when you swim up to it,
 *  - light shafts that sway and fade with depth and are blocked by rock,
 *  - slow murk, and a little noise to stop colour banding.
 */

// ---- 3D sea surface (Dec 4, 2026 prototype) ----
const GLSL_SEA = /* glsl */ `
// The open sea behind the scene is a plane seen in perspective: a point on screen between the
// waterline (the scene's own distance) and the horizon is a point on that plane further away.
// Its height is a field of crossing waves; the slopes give each pixel a normal to light with.

// Height and slopes (x across, z away) of the sea at plane point p. fp: how much plane one pixel
// covers, so ripples too fine to draw fade out instead of shimmering.
// One wave: angle of travel (0 = straight away from us), wavelength and height in world units
// (75 per metre), how much wind builds it, and a phase offset.
vec3 seaWave(vec2 p, float t, float fp, float ang, float len, float amp, float phase) {
  vec2 dir = vec2(sin(ang), cos(ang));
  float k = 6.2831853 / len;
  // Deep-water waves: longer ones run faster (gravity softened for a calm, readable sea).
  float omega = sqrt(380.0 * k);
  float a = amp * exp(-k * k * fp * fp * 0.35);
  float ph = dot(dir, p) * k - omega * t + phase;
  float c = cos(ph);
  return vec3(a * sin(ph), a * k * dir.x * c, a * k * dir.y * c);
}

vec3 seaWaves(vec2 p, float t, float wind, float fp) {
  float big = 1.0 + wind * 1.8;
  float small = 1.0 + wind * 0.7;
  return seaWave(p, t, fp, 0.25, 96.0, 2.4 * big, 0.0)
    + seaWave(p, t, fp, -0.65, 58.0, 1.4 * big, 1.7)
    + seaWave(p, t, fp, 1.15, 35.0, 0.85 * small, 3.4)
    + seaWave(p, t, fp, -1.3, 22.0, 0.5 * small, 5.1)
    + seaWave(p, t, fp, 0.7, 13.0, 0.28 * small, 6.8)
    + seaWave(p, t, fp, -0.2, 8.0, 0.16 * small, 8.5);
}
`;

const fragmentHead = /* glsl */ `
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
uniform float uShimmer;
uniform float uFidelity;
uniform float uWaterExp;
uniform float uWater3d;

${GLSL_COMMON}
${GLSL_SURFACE_MOTION}
${GLSL_SEA}

void main() {
  vec2 wp = uCam + vUV * uView;
  float d = wp.y;
  vec3 col = waterColor(d);
`;

const fragmentBody = /* glsl */ `
  // Daylight reaching this spot (rock above casts a soft shadow).
  float vis = texture(uMask, clamp((wp - uOrigin) / uWorld, 0.0, 1.0)).r;
  col *= mix(0.45, 1.0, vis);

  // ---- Dynamic Day / Night Cycle (6-minute loop with 4 bespoke Sunrise/Sunset palettes per in-game day!) ----
  float dayTotal = uTime / 360.0 + 0.715;
  float dayPhase = fract(dayTotal); // 0.0 = midnight, 0.25 = sunrise, 0.50 = noon, 0.75 = sunset
  float dayTheme = mod(floor(dayTotal), 4.0); // Cycles 0..3 so every day has a distinct Zelda-inspired sunrise/sunset
  float sunAngle = (dayPhase - 0.25) * 6.2831853; // 0 at sunrise, PI/2 at noon, PI at sunset
  float sunElev = sin(sunAngle); // +1 noon, 0 horizon, -1 midnight
  float dayAmt = smoothstep(-0.14, 0.28, sunElev);
  float nightAmt = smoothstep(0.08, -0.26, sunElev);
  float du = (sunElev - 0.04) / 0.22;
  float duskAmt = exp(-(du * du)); // peaks warmly at both sunrise & sunset
  float sunsetSide = smoothstep(0.45, 0.55, dayPhase); // 0 = sunrise (east/right), 1 = sunset (west/left)
  // Dynamic coastal weather (shared with surfaceMotion.ts): clear, windy, rainy, or Wind+Rain storm combo!
  float rainAmt = weatherRain(uTime);
  float overcast = weatherOvercast(uTime);
  float windAmt = weatherWind(uTime);

  // Light shafts: slanted bands coupled to the live overhead surface waves so rolling swells & splashes bend the sunbeams!
  float surfWave = d < 460.0 ? waterline(wp.x + d * 0.22, uTime) : 0.0;
  float x = (wp.x * 0.8 + d * 0.42 + surfWave * 3.8) / 560.0;
  if (uLivingWater > 0.5) x += 0.09 * sin(wp.x * 0.002 + uTime * 0.22) + 0.12 * sin(d * 0.006 - uTime * 0.47);
  float shafts = 0.0;
  shafts += pow(0.5 + 0.5 * sin(x * 5.0 + uTime * 0.15), 6.0) * 0.55;
  shafts += pow(0.5 + 0.5 * sin(x * 8.3 - uTime * 0.11 + 1.7), 8.0) * 0.40;
  shafts += pow(0.5 + 0.5 * sin(x * 13.1 + uTime * 0.07 + 4.1), 10.0) * 0.25;
  shafts *= 0.6 + 0.4 * noise(vec2(x * 3.0, uTime * 0.2));
  shafts *= exp(-max(d, 0.0) / 450.0) * vis;
  vec3 shaftTint = mix(vec3(0.42, 0.62, 0.82), vec3(0.75, 0.92, 0.88), dayAmt);
  shaftTint = mix(shaftTint, vec3(1.0, 0.72, 0.46), duskAmt * 0.82);
  col += shaftTint * shafts * mix(0.13, 0.30, dayAmt + duskAmt * 0.35) * (1.0 - overcast * 0.45);

  // Brightness just under the surface (warm golden-peach at sunrise/sunset, cool silver at night).
  vec3 underGlow = mix(vec3(0.42, 0.58, 0.74), vec3(0.8, 0.95, 0.9), dayAmt);
  underGlow = mix(underGlow, vec3(0.98, 0.72, 0.52), duskAmt * 0.72);
  col += underGlow * exp(-max(d, 0.0) / 72.0) * mix(0.10, 0.19, dayAmt + duskAmt * 0.3);

  // G3: dancing subsurface caustic net + subtle drifting liquid current ribbons through the open water.
  if (uShimmer > 0.0 && d < 520.0) {
    vec2 q = wp * 0.019;
    float n1 = abs(sin(q.x * 1.7 + sin(q.y * 1.3 + uTime * 0.65) * 1.45 + uTime * 0.55));
    float n2 = abs(sin(q.y * 2.1 + sin(q.x * 1.1 - uTime * 0.48) * 1.65 - uTime * 0.42));
    float net = pow(1.0 - min(n1, n2), 6.5);
    col += shaftTint * net * uShimmer * exp(-max(d, 0.0) / 220.0) * vis * smoothstep(6.0, 52.0, d) * (0.4 + 0.6 * noise(wp * 0.008 + uTime * 0.06)) * 0.135;
  }
  // Barely-there flowing liquid current silk so the open water itself reads as dense, moving fluid.
  float curr = noise(vec2(wp.x * 0.0045 - uTime * 0.11, wp.y * 0.018 + sin(wp.x * 0.003 + uTime * 0.35) * 0.6));
  float currSilk = smoothstep(0.56, 0.86, curr) * exp(-max(d, 0.0) / 980.0) * vis * 0.042;
  col += shaftTint * currSilk;

  // The crisp horizon separating ocean water (below wave) from pure steady open sky (above wave).
  float wave = d > 65.0 ? 0.0 : waterline(wp.x, uTime);
  float surfaceDistance = d - wave;
  float edge = mix(1.2, max(0.25, 0.85 * uView.y / uResolution.y), uFidelity);
  float above = 1.0 - smoothstep(-edge, edge, surfaceDistance);
  float ripple = noise(vec2(wp.x * 0.03 + uTime * 0.4, wp.y * 0.08 - uTime * 0.3));

  // Sweeping painterly sky above the waterline: steady horizon (never distorted by water ripples!).
  float skyH = clamp(-d / max(240.0, uView.y * 0.42), 0.0, 1.0);
  // Screen-horizontal coordinate with gentle parallax so sun/moon/clouds sit infinitely far away.
  float sx = (vUV.x - 0.5) * (uResolution.x / max(1.0, uResolution.y));
  float parX = vUV.x + uCam.x * 0.000018;

  vec3 dayHor = vec3(0.84, 0.92, 0.92);
  vec3 dayMid = vec3(0.54, 0.77, 0.89);
  vec3 dayZen = vec3(0.28, 0.54, 0.76);

  // 4 bespoke sunrise/sunset palettes rotating each in-game day:
  // 0 = Coral & Burnished Gold, 1 = Crimson Ember, 2 = Peach & Lavender Mist, 3 = Rose-Quartz & Copper Dawn
  vec3 duskHor = mix(vec3(1.00, 0.72, 0.42), vec3(0.98, 0.54, 0.36), sunsetSide);
  vec3 duskMid = mix(vec3(0.84, 0.50, 0.52), vec3(0.68, 0.38, 0.54), sunsetSide);
  vec3 duskZen = vec3(0.18, 0.22, 0.40);
  if (dayTheme > 0.5 && dayTheme < 1.5) {
    duskHor = mix(vec3(1.00, 0.58, 0.26), vec3(0.96, 0.38, 0.28), sunsetSide);
    duskMid = mix(vec3(0.76, 0.32, 0.36), vec3(0.54, 0.24, 0.40), sunsetSide);
    duskZen = vec3(0.14, 0.16, 0.34);
  } else if (dayTheme > 1.5 && dayTheme < 2.5) {
    duskHor = mix(vec3(1.00, 0.80, 0.58), vec3(0.96, 0.68, 0.62), sunsetSide);
    duskMid = mix(vec3(0.76, 0.58, 0.76), vec3(0.58, 0.48, 0.72), sunsetSide);
    duskZen = vec3(0.20, 0.24, 0.48);
  } else if (dayTheme >= 2.5) {
    duskHor = mix(vec3(1.00, 0.84, 0.56), vec3(0.96, 0.60, 0.50), sunsetSide);
    duskMid = mix(vec3(0.86, 0.54, 0.58), vec3(0.60, 0.44, 0.58), sunsetSide);
    duskZen = vec3(0.14, 0.26, 0.42);
  }

  vec3 nightHor = vec3(0.10, 0.16, 0.26);
  vec3 nightMid = vec3(0.06, 0.10, 0.19);
  vec3 nightZen = vec3(0.03, 0.05, 0.11);

  vec3 cHor = mix(mix(nightHor, dayHor, dayAmt), duskHor, duskAmt * (1.0 - overcast * 0.55));
  vec3 cMid = mix(mix(nightMid, dayMid, dayAmt), duskMid, duskAmt * (1.0 - overcast * 0.55));
  vec3 cZen = mix(mix(nightZen, dayZen, dayAmt), duskZen, duskAmt * (1.0 - overcast * 0.55));
  // Overcast rain-squall sky softening (cool moody silver-slate storm canopy).
  vec3 stormHor = mix(vec3(0.12, 0.17, 0.22), vec3(0.52, 0.60, 0.64), dayAmt);
  vec3 stormMid = mix(vec3(0.08, 0.11, 0.16), vec3(0.34, 0.42, 0.48), dayAmt);
  vec3 stormZen = mix(vec3(0.04, 0.06, 0.10), vec3(0.20, 0.27, 0.34), dayAmt);
  cHor = mix(cHor, stormHor, overcast * 0.78);
  cMid = mix(cMid, stormMid, overcast * 0.82);
  cZen = mix(cZen, stormZen, overcast * 0.82);

  vec3 sky = mix(cHor, cMid, smoothstep(0.0, 0.42, skyH));
  sky = mix(sky, cZen, smoothstep(0.32, 1.0, skyH));

  // Sun atmospheric glow (the high-fidelity painted Sun disc renders cleanly on top in SkyLife).
  float sunX = -cos(sunAngle) * 0.56;
  float sunY = clamp(sunElev * 0.84 + 0.10, -0.25, 0.90);
  vec2 sunVec = vec2(sx - sunX, skyH - sunY);
  float sunDist = length(sunVec);
  float sunVis = smoothstep(-0.18, 0.02, sunElev);
  vec3 sunAuraCol = mix(vec3(1.0, 0.95, 0.82), vec3(1.0, 0.58, 0.28), duskAmt);
  sky += sunAuraCol * exp(-sunDist * 2.5) * (0.40 + 0.55 * duskAmt) * sunVis;
  sky += vec3(1.0, 0.88, 0.62) * exp(-sunDist * 9.5) * 0.55 * sunVis;

  // Moon atmospheric aura (the high-fidelity painted Moon disc renders cleanly on top in SkyLife).
  float moonElev = -sunElev;
  float moonVis = smoothstep(-0.08, 0.14, moonElev);
  float moonX = cos(sunAngle) * 0.48;
  float moonY = clamp(moonElev * 0.80 + 0.12, -0.2, 0.88);
  float moonDist = length(vec2(sx - moonX, skyH - moonY));
  sky += vec3(0.52, 0.70, 0.92) * exp(-moonDist * 4.2) * 0.34 * moonVis;

  // Twinkling stars emerging across the upper night & twilight sky.
  if (nightAmt + duskAmt * 0.45 > 0.05) {
    vec2 starCell = floor(vec2(parX * 140.0, skyH * 52.0));
    vec2 starFrac = fract(vec2(parX * 140.0, skyH * 52.0)) - 0.5;
    float rnd = hash(starCell);
    if (rnd > 0.968) {
      float tw = 0.55 + 0.45 * sin(uTime * (2.0 + rnd * 5.0) + rnd * 90.0);
      float star = (1.0 - smoothstep(0.05, 0.24, length(starFrac))) * tw;
      sky += vec3(0.86, 0.92, 1.0) * star * smoothstep(0.14, 0.55, skyH) * (nightAmt * 0.95 + duskAmt * 0.25);
    }
  }

  // Soft painted drifting coastal cloud banks (constant time speed so weather transitions never strobe or jump).
  vec2 cloudUV = vec2(parX * 3.8 + uTime * 0.007, skyH * 4.2);
  float c1 = noise(cloudUV);
  float c2 = noise(cloudUV * 2.3 + vec2(4.2, -1.7));
  float cloudShape = smoothstep(mix(0.46, 0.24, overcast), mix(0.78, 0.66, overcast), c1 * 0.68 + c2 * 0.32) * smoothstep(0.04, 0.24, skyH) * (1.0 - smoothstep(0.74, 0.99, skyH));
  vec3 cloudBase = mix(vec3(0.16, 0.22, 0.32), vec3(0.94, 0.95, 0.94), dayAmt);
  vec3 cloudLit = mix(vec3(0.32, 0.42, 0.56), vec3(1.0, 0.98, 0.94), dayAmt);
  cloudBase = mix(cloudBase, vec3(0.46, 0.30, 0.42), duskAmt * 0.85);
  cloudLit = mix(cloudLit, vec3(1.0, 0.72, 0.46), duskAmt * 0.95);
  cloudBase = mix(cloudBase, mix(vec3(0.10, 0.13, 0.18), vec3(0.26, 0.32, 0.38), dayAmt), overcast * 0.82);
  cloudLit = mix(cloudLit, mix(vec3(0.18, 0.23, 0.29), vec3(0.46, 0.53, 0.58), dayAmt), overcast * 0.82);
  float sunRim = exp(-sunDist * 2.2) * sunVis * (1.0 - overcast * 0.75);
  vec3 cloudCol = mix(cloudBase, cloudLit, clamp(0.35 + (1.0 - skyH) * 0.55 + sunRim * 0.6, 0.0, 1.0));
  sky = mix(sky, cloudCol, cloudShape * mix(0.56, 0.84, overcast));
  // Soft coastal rain-mist veil hovering just over the waves during a squall.
  sky = mix(sky, stormHor, rainAmt * (1.0 - smoothstep(0.0, 0.35, skyH)) * 0.32);

  // Underwater murk stays strictly below the waterline so it never mottles or distorts the sky!
  float murk = noise(vec2(wp.x / 280.0 + uTime * 0.02, wp.y / 280.0 - uTime * 0.01));
  col *= 0.93 + 0.1 * murk;

  // Clean separation: pure sky above the wave crest, rippling ocean below.
  col = mix(col, sky, above);

  // Shimmering sun/moon glitter path & crisp sea-foam ribbon strictly along the water surface!
  float reflX = sunVis > 0.1 ? sunX : moonX;
  float reflSpread = mix(0.18, 0.34, duskAmt);
  float rx = (sx - reflX) / reflSpread;
  float glitter = exp(-(rx * rx)) * (0.55 + 0.45 * sin(wp.x * 0.14 + uTime * 3.6));
  vec3 reflCol = sunVis > 0.1 ? mix(vec3(1.0, 0.96, 0.86), vec3(1.0, 0.70, 0.38), duskAmt) : vec3(0.75, 0.86, 1.0);

  // Ori / Luma Pools 2.5D Perspective-Projected Water Plane + Analytical Fresnel Sky/Cloud Reflection
  // Extends a slender foreshortened liquid top plane receding toward a calm, steady distant horizon
  // (decoupled from foreground splashes so the far horizon never copies Kestrel's breach ripples!).
  float cx = uCam.x + uView.x * 0.5;
  float wpp = uView.y / uResolution.y;
  if (uWater3d > 0.5 && d < wave + edge * 2.0) {
    // The sea seen from just above it: taller when the camera is up at the surface.
    float camAbove = smoothstep(260.0, -40.0, uCam.y + uView.y * 0.5);
    float planeH = mix(30.0, 74.0, camAbove) + windAmt * 6.0;
    float yHor = -planeH + sin(wp.x * 0.0028 + uTime * 0.35) * 0.8;
    if (d > yHor) {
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
      // Fresnel: looking down into it near us, a mirror of the sky toward the horizon.
      float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(-V, N), 0.0, 1.0), 5.0);
      float rH = clamp(R.y * 2.4, 0.0, 1.0);
      vec3 skyR = mix(cHor, cMid, smoothstep(0.0, 0.42, rH));
      skyR = mix(skyR, cZen, smoothstep(0.32, 1.0, rH));
      float rc = noise(vec2(parX * 3.8 + uTime * 0.007 + R.x * 0.6, rH * 4.2));
      skyR = mix(skyR, cloudCol, smoothstep(mix(0.46, 0.24, overcast), mix(0.78, 0.66, overcast), rc) * smoothstep(0.04, 0.24, rH) * mix(0.5, 0.8, overcast));
      vec3 body = waterColor(14.0) * 1.05 + underGlow * 0.12;
      // Light coming through the thin tops of the waves.
      float crest = smoothstep(0.0, 3.0 * (1.0 + windAmt), H.x);
      body += vec3(0.10, 0.30, 0.26) * crest * 0.8;
      vec3 sea = mix(body, skyR, F);
      // The sun's (or moon's) glitter path, lying on the waves under it.
      vec3 sunD = normalize(vec3(sunX * uView.y / f, mix(0.04, 0.7, clamp(sunY, 0.0, 1.0)), 1.0));
      vec3 moonD = normalize(vec3(moonX * uView.y / f, mix(0.04, 0.7, clamp(moonY, 0.0, 1.0)), 1.0));
      float sd = max(dot(R, sunD), 0.0);
      float md = max(dot(R, moonD), 0.0);
      float clearSky = 1.0 - overcast * 0.7;
      sea += reflCol * (pow(sd, 900.0) * 3.0 + pow(sd, 60.0) * 0.3) * sunVis * clearSky;
      sea += vec3(0.75, 0.86, 1.0) * (pow(md, 900.0) * 1.6 + pow(md, 60.0) * 0.16) * moonVis * clearSky;
      // Wind: white horses on the crests.
      float foam = windAmt * smoothstep(1.5, 4.5, H.x) * smoothstep(0.35, 0.7, noise(P * vec2(0.05, 0.08) + uTime * 0.3));
      sea = mix(sea, vec3(0.92, 0.97, 0.96), foam * 0.7);
      // Haze toward the horizon.
      sea = mix(sea, cHor, (1.0 - exp(-(Z - f) / (f * 9.0))) * 0.75);
      col = mix(col, sea, above * smoothstep(yHor, yHor + edge * 2.0, d));
    }
  } else if (uWaterExp > 0.5 && d < wave + 4.0) {
    float camAbove = smoothstep(260.0, -40.0, uCam.y + uView.y * 0.5);
    float planeH = 12.0 + camAbove * 22.0 + windAmt * 4.0;
    // Distant horizon stays flat & calm (tiny far swell only, zero foreground splash echo!)
    float farSwell = sin(wp.x * 0.0028 + uTime * 0.35) * (1.2 + windAmt * 1.0);
    float yHor = min(wave - 5.0, -planeH + farSwell);
    if (d > yHor && d < wave + 2.0) {
      float span = max(5.0, wave - yHor);
      float pz = clamp((wave - d) / span, 0.0, 1.0);
      // Perspective distance 1/z compresses ripples naturally toward the distant horizon.
      // Use constant time speeds (never uTime * windAmt!) so rising wind gusts never cause phase-jump flickering!
      float distZ = 1.0 / max(0.08, 1.0 - pz * 0.88);
      float ripA = sin(wp.x * 0.022 + distZ * 2.15 - uTime * 1.45);
      float ripB = sin(wp.x * 0.048 - distZ * 3.85 + uTime * 0.95 + ripA * (0.45 + windAmt * 0.35));
      float nSlope = (ripA * 0.55 + ripB * 0.45) * (0.38 + windAmt * 0.48);
      // Translucent turquoise-teal water visible at steep near angles (pz ~ 0)
      vec3 nearWater = mix(waterColor(18.0) * 1.08 + underGlow * 0.10, cHor * 0.78, pz * 0.45);
      // Wave-distorted analytical reflection of live sky gradient + drifting clouds
      float rSkyH = clamp(pz * 0.55 + nSlope * 0.09, 0.0, 1.0);
      vec3 skyRefl = mix(cHor, cMid, smoothstep(0.0, 0.55, rSkyH));
      float rCloud = smoothstep(0.42, 0.78, noise(vec2(parX * 3.8 + uTime * 0.006 + nSlope * 0.12, rSkyH * 4.2 + distZ * 0.12)));
      skyRefl = mix(skyRefl, cloudCol, rCloud * mix(0.45, 0.72, overcast));
      // Schlick Fresnel: steeper near angles reveal turquoise reef water; grazing horizon mirrors the sky!
      float fresnel = clamp(0.18 + 0.82 * pow(pz, 1.45) + nSlope * 0.18, 0.0, 1.0);
      vec3 surfPlane = mix(nearWater, skyRefl, fresnel);
      // Jewel-like micro-facet specular glints riding along foreshortened wave crests
      float facet = pow(max(0.0, 0.52 + 0.48 * ripB) * max(0.0, 0.5 + 0.5 * ripA), 6.0);
      float sunBand = exp(-(rx * rx) * (1.2 + pz * 1.4));
      surfPlane += reflCol * facet * (0.16 + 1.05 * sunBand) * (sunVis + moonVis * 0.52) * (1.0 - overcast * 0.68) * (1.0 - pz * 0.35);
      // Subtle perspective sea-foam streaks during coastal wind gusts
      float foamBand = windAmt * smoothstep(0.58, 0.92, ripA * 0.5 + 0.5) * (1.0 - pz * 0.7) * 0.20;
      surfPlane = mix(surfPlane, vec3(0.92, 0.97, 0.97), foamBand);
      // Feather cleanly into the foreground wave edge and distant horizon mist
      float planeMask = smoothstep(0.0, 0.08, pz) * (1.0 - smoothstep(0.80, 1.0, pz));
      col = mix(col, surfPlane, planeMask * mix(0.62, 0.90, camAbove));
    }
  }
  // AAA 3D Liquid Surface Underside ("Snell's Window" & silver-mercury internal reflection ribbon)
  // directly beneath the moving waterline so the surface reads as thick, undulating liquid rather than a 1px line!
  // (With 3D water on, the underside is drawn by the overlay shader below, over the painted scenery.)
  if (uWater3d < 0.5 && uLivingWater > 0.5 && d >= wave && d < wave + 56.0) {
    float subD = d - wave;
    float wSlope = waterline(wp.x + 5.0, uTime) - waterline(wp.x - 5.0, uTime);
    float bandH = 20.0 + abs(wSlope) * 3.2 + windAmt * 10.0;
    float bandMask = 1.0 - smoothstep(0.0, bandH, subD);
    // Undulating subsurface ripple folds inside the liquid mirror
    float fold = sin(wp.x * 0.055 - uTime * 2.2 + subD * 0.18 + wSlope * 0.6) * 0.5 + 0.5;
    float snell = smoothstep(0.28, 0.85, fold * (0.65 + 0.35 * ripple));
    // Darker emerald-teal internal reflection in the lower trough, luminous silver-sky mirror near the crest
    vec3 tirDark = vec3(0.03, 0.15, 0.19);
    vec3 snellBright = mix(vec3(0.45, 0.78, 0.80), reflCol, 0.42 + duskAmt * 0.35);
    col = mix(col, mix(tirDark, snellBright, snell), bandMask * 0.44 * vis);
    // Soft luminous surface-tension sheen right beneath the meniscus
    float film = exp(-subD * 0.068) * (0.45 + 0.55 * ripple);
    col += film * mix(vec3(0.14, 0.24, 0.22), vec3(0.28, 0.19, 0.12), duskAmt * 0.7) * vis;
  }
  // Whitecap sea-foam & crisp surface-tension meniscus highlight along the live wave crest!
  float whitecap = windAmt * smoothstep(-4.0, -14.0, wave) * (0.55 + 0.45 * ripple);
  float crestLine = 1.0 - smoothstep(0.0, 3.6 + whitecap * 4.0, abs(surfaceDistance));
  col += mix(vec3(0.94, 0.98, 0.97), reflCol, 0.62 - whitecap * 0.42)
    * crestLine
    * (0.36 + 0.48 * glitter * (sunVis + moonVis * 0.55) + whitecap * 0.46);

  // Tiny per-pixel noise hides colour banding on smooth gradients.
  col += (hash(vUV * uResolution + fract(uTime)) - 0.5) / 255.0;

  finalColor = vec4(col, 1.0);
}
`;

const fragment = fragmentHead + fragmentBody;

/**
 * The 3D underside (Dec 4, 2026 prototype), a small shader of its own: drawn see-through over the
 * painted scenery, only in a band under the waterline. Seen from below, the surface runs away from
 * us to an eye-level horizon under the waterline. Mostly it mirrors the water (total internal
 * reflection); where a wave tilts toward us we see out through it (Snell's window), bright with sky.
 * Kept apart from the big water shader: compiling that twice was enough to stall the GPU on Windows.
 */
const undersideFragment = /* glsl */ `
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

${GLSL_COMMON}
${GLSL_SURFACE_MOTION}
${GLSL_SEA}

void main() {
  vec2 wp = uCam + vUV * uView;
  float d = wp.y;
  finalColor = vec4(0.0);
  // The surface is at y = 0 and its waves stay well inside this.
  if (d < -60.0 || d > 130.0) return;
  float wave = waterline(wp.x, uTime);
  float windAmt = weatherWind(uTime);
  float planeU = 52.0 + windAmt * 8.0;
  float s = d - wave;
  float edge = mix(1.2, max(0.25, 0.85 * uView.y / uResolution.y), uFidelity);
  if (s < -edge * 2.0 || s > planeU) return;
  float above = 1.0 - smoothstep(-edge, edge, s);
  float vis = texture(uMask, clamp((wp - uOrigin) / uWorld, 0.0, 1.0)).r;

  // The light of the day, on the same clock as the water shader (a simpler sky).
  float sunElev = sin((fract(uTime / 360.0 + 0.715) - 0.25) * 6.2831853);
  float dayAmt = smoothstep(-0.14, 0.28, sunElev);
  float du = (sunElev - 0.04) / 0.22;
  float duskAmt = exp(-(du * du));
  float overcast = weatherOvercast(uTime);
  float sunVis = smoothstep(-0.18, 0.02, sunElev);
  float moonVis = smoothstep(-0.08, 0.14, -sunElev);
  vec3 underGlow = mix(vec3(0.42, 0.58, 0.74), vec3(0.8, 0.95, 0.9), dayAmt);
  underGlow = mix(underGlow, vec3(0.98, 0.72, 0.52), duskAmt * 0.72);
  vec3 sky = mix(mix(vec3(0.10, 0.16, 0.26), vec3(0.70, 0.86, 0.90), dayAmt), vec3(1.0, 0.72, 0.46), duskAmt * 0.6);
  sky = mix(sky, mix(vec3(0.12, 0.17, 0.22), vec3(0.52, 0.60, 0.64), dayAmt), overcast * 0.78);
  vec3 reflCol = sunVis > 0.1 ? mix(vec3(1.0, 0.96, 0.86), vec3(1.0, 0.70, 0.38), duskAmt) : vec3(0.75, 0.86, 1.0);

  float cx = uCam.x + uView.x * 0.5;
  float wpp = uView.y / uResolution.y;
  float tU = clamp(1.0 - max(s, 0.0) / planeU, 0.002, 1.0);
  float f = planeU * 2.5;
  float Z = f / tU;
  vec2 P = vec2(cx + (wp.x - cx) / tU, Z - f);
  float fp = max(f / (planeU * tU * tU), 1.0 / tU) * wpp;
  vec3 H = seaWaves(P, uTime, windAmt, fp);
  vec3 N = normalize(vec3(-H.y, 1.0, -H.z));
  vec3 V = normalize(vec3(P.x - cx, planeU, Z));
  float cosI = dot(V, N);
  float win = smoothstep(0.58, 0.74, cosI);
  vec3 mirror = mix(waterColor(max(d, 0.0) + 60.0) * 1.15, underGlow, 0.22);
  vec3 skyIn = mix(underGlow * 1.5, sky, 0.55) + reflCol * 0.12 * (sunVis + moonVis * 0.4);
  vec3 under = mix(mirror, skyIn, win);
  // Silver at the edge of each window, as real wave undersides glint.
  under += vec3(0.30, 0.42, 0.42) * smoothstep(0.50, 0.60, cosI) * (1.0 - win) * 0.5;
  float far = 1.0 - exp(-(Z - f) / (f * 2.5));
  float a = (1.0 - above) * (1.0 - far) * mix(0.45, 0.7, vis);
  // A thin bright film just under the meniscus (added light).
  vec3 film = vec3(0.16, 0.24, 0.22) * exp(-max(s, 0.0) * 0.12) * vis * (1.0 - above);
  finalColor = vec4(under * a + film, a);
}
`;

export class Water {
  readonly view: Mesh<Geometry, Shader>;
  /**
   * Dec 4, 2026 prototype: the 3D underside of the surface, drawn see-through over the painted
   * scenery (which covers the water behind it). Hidden when 3D water is off.
   */
  readonly overlay: Container;
  private readonly u: {
    uTime: number;
    uResolution: Float32Array;
    uCam: Float32Array;
    uView: Float32Array;
    uWorld: Float32Array;
    uOrigin: Float32Array;
    uShimmer: number;
  };

  constructor(mask: Texture, surface?: SurfaceMotion, fidelity = false, waterExp = true, water3d = false) {
    const geometry = new Geometry({
      attributes: { aPosition: [0, 0, 1, 0, 1, 1, 0, 1] },
      indexBuffer: [0, 1, 2, 0, 2, 3],
    });
    const uniforms = new UniformGroup({
      uTime: { value: 0, type: 'f32' },
      uResolution: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
      uCam: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
      uView: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
      uWorld: { value: new Float32Array([WORLD_SPAN, WORLD_H]), type: 'vec2<f32>' },
      uOrigin: { value: new Float32Array([WORLD_X0, 0]), type: 'vec2<f32>' },
      uShimmer: { value: 0, type: 'f32' },
      uFidelity: { value: fidelity ? 1 : 0, type: 'f32' },
      uWaterExp: { value: waterExp ? 1 : 0, type: 'f32' },
      uWater3d: { value: water3d ? 1 : 0, type: 'f32' },
      uLivingWater: { value: surface ? 1 : 0, type: 'f32' },
      uImpacts: { value: surface?.data ?? new Float32Array(16), type: 'vec4<f32>', size: 4 },
    });
    const make = (frag: string, name: string) => Shader.from({
      gl: { vertex: RT_VERTEX, fragment: frag, name },
      resources: { waterUniforms: uniforms, uMask: mask.source },
    });
    this.u = uniforms.uniforms as Water['u'];
    this.view = new Mesh({ geometry, shader: make(fragment, 'fathomlight-water') });
    // Only built (and compiled) when 3D water is on.
    this.overlay = water3d && surface ? new Mesh({ geometry, shader: make(undersideFragment, 'fathomlight-water-underside') }) : new Container();
  }

  /** G3: strength of the caustic shimmer in the water near the surface (0 = off). */
  setShimmer(v: number): void {
    this.u.uShimmer = v;
  }

  update(time: number, camX: number, camY: number, viewW: number, viewH: number, pxW: number, pxH: number): void {
    const u = this.u;
    u.uTime = time;
    u.uCam[0] = camX;
    u.uCam[1] = camY;
    u.uView[0] = viewW;
    u.uView[1] = viewH;
    u.uResolution[0] = pxW;
    u.uResolution[1] = pxH;
  }
}
