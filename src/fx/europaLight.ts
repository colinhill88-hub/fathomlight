import { stillContext } from '../art/stillCanvas';
import { ABYSS, CAVERNS, EUROPA_W, FLOE_X0, FLOE_X1, OPEN, PLUMES, PLUME_FIELD, SEALS, SKYLIGHT, ceilY, floeAt, floorY, sealWhole } from '../world/europaTerrain';

/*
 * Earth's water and lighting on Europa (P14d). Europa runs through the same lighting shader, light
 * shafts, splashes, specks and wake as Earth. This file holds what differs: the shape of its light
 * (only what comes through open water and thin ice), its colder colours, and its still, windless surface.
 */

/** How deep the light map goes (world units). */
export const EUROPA_H = 4760;
const CELL = 8;

/** Europa's swell: slow and low, with no wind. The shader's `waterline` is the same wave. */
export function europaWave(x: number, t: number): number {
  return Math.sin(x * 0.022 + t * 1.1) * 2.6 + Math.sin(x * 0.056 - t * 1.6) * 1.1;
}

/** The stretches of open water (world x), nearest the view first; at most four. */
export function europaOpenSpans(camX: number, viewW: number): [number, number][] {
  const spans: [number, number][] = [[FLOE_X0 - 40, FLOE_X1 + 40]];
  if (ceilY(SKYLIGHT.x) === OPEN) spans.push([SKYLIGHT.x - SKYLIGHT.half, SKYLIGHT.x + SKYLIGHT.half]);
  for (const p of PLUMES) spans.push([p.x - p.half, p.x + p.half]);
  return spans.filter(([a, b]) => b > camX - 60 && a < camX + viewW + 60).slice(0, 4);
}

/** `waterline` as on Earth, but far overhead wherever ice covers the water, so nothing under ice counts as air. */
export const GLSL_EUROPA_SURFACE = /* glsl */ `
uniform float uLivingWater;
uniform vec4 uImpacts[4];
uniform vec4 uSpans[2];

float inSpan(float x, vec2 s) {
  return s.y <= s.x ? 0.0 : smoothstep(s.x - 4.0, s.x + 12.0, x) * (1.0 - smoothstep(s.y - 12.0, s.y + 4.0, x));
}

float openAt(float x) {
  return max(max(inSpan(x, uSpans[0].xy), inSpan(x, uSpans[0].zw)), max(inSpan(x, uSpans[1].xy), inSpan(x, uSpans[1].zw)));
}

float openWave(float x, float t) {
  float y = sin(x * 0.022 + t * 1.1) * 2.6 + sin(x * 0.056 - t * 1.6) * 1.1;
  for (int i = 0; i < 4; i++) {
    vec4 p = uImpacts[i];
    if (p.z <= 0.0) continue;
    float d = abs(x - p.x - p.w * p.y * 31.0) - p.y * 139.0;
    if (abs(d) > 125.0) continue;
    y += cos(d * 0.12) * exp(-abs(d) / 34.0 - p.y * 1.37) * p.z * 20.0;
  }
  return y;
}

float waterline(float x, float t) {
  return openAt(x) > 0.02 ? openWave(x, t) : -1.0e4;
}
`;

/** Starlight and Jupiter's light: weak, cold, and gone sooner than Earth's sun. */
export const GLSL_EUROPA_LIGHT = /* glsl */ `
uniform vec4 uAmbient;
uniform vec4 uFog;

vec3 euSun(float d) {
  return vec3(0.80, 0.94, 1.02) * exp(-max(d, 0.0) * vec3(0.00095, 0.00052, 0.0004));
}
`;

export interface EuropaAreas { ice: number; passage: number; floes: number; deep: number; caverns: number; plumes: number }

const sm = (v: number): number => {
  const u = Math.max(0, Math.min(1, v));
  return u * u * (3 - 2 * u);
};

/** How much of each area the view is in (adds up to 1). */
export function europaAreas(cx: number, cy: number): EuropaAreas {
  const passage = sm((cx - 5900) / 500) * (1 - sm((cx - 8200) / 500));
  const deep = sm((cx - ABYSS.x0) / 360) * (1 - sm((cx - (ABYSS.x1 - 240)) / 360)) * sm((cy - ABYSS.blackTop) / 700);
  const cave = sm((cx - (CAVERNS.x0 + 100)) / 400);
  const plumes = sm((cx - (PLUME_FIELD.x0 - 100)) / 400);
  const ice = 1 - sm((cx - 5900) / 500);
  const caverns = cave * (1 - plumes);
  return { ice, passage, floes: Math.max(0, 1 - ice - passage - deep - cave), deep, caverns, plumes };
}

type RGBA = [number, number, number, number];
/** The water's own dim light in each area (what is left where no light reaches), and its haze colour and strength. */
const LOOK: Record<keyof EuropaAreas, { ambient: RGBA; fog: RGBA }> = {
  ice: { ambient: [0.48, 0.57, 0.66, 1], fog: [0.03, 0.085, 0.13, 0.2] },
  passage: { ambient: [0.45, 0.54, 0.64, 1], fog: [0.025, 0.08, 0.13, 0.2] },
  floes: { ambient: [0.48, 0.55, 0.62, 1], fog: [0.035, 0.11, 0.16, 0.22] },
  deep: { ambient: [0.5, 0.46, 0.46, 1], fog: [0.075, 0.05, 0.045, 0.2] },
  caverns: { ambient: [0.46, 0.47, 0.64, 1], fog: [0.05, 0.06, 0.13, 0.18] },
  plumes: { ambient: [0.48, 0.5, 0.55, 1], fog: [0.075, 0.08, 0.1, 0.18] },
};

export function europaLook(a: EuropaAreas): { ambient: RGBA; fog: RGBA } {
  const out = { ambient: [0, 0, 0, 0] as RGBA, fog: [0, 0, 0, 0] as RGBA };
  for (const k of Object.keys(LOOK) as (keyof EuropaAreas)[])
    for (let i = 0; i < 4; i++) {
      out.ambient[i] += LOOK[k].ambient[i] * a[k];
      out.fog[i] += LOOK[k].fog[i] * a[k];
    }
  return out;
}

/**
 * Europa's version of Earth's baked daylight map, with the same channels (red = light from above, green = solid,
 * blue = solid, softened, for the lamp's shadows). Light comes only through open water, a little through thin ice,
 * and spreads as it sinks. Baked again when the ray or the kin break something open.
 */
export function bakeEuropaLight(canvas: HTMLCanvasElement): void {
  const w = Math.ceil(EUROPA_W / CELL);
  const h = Math.ceil(EUROPA_H / CELL);
  const through = new Float64Array(w + 1); // running total of the light let in, column by column
  const ceil = new Float64Array(w);
  const floor = new Float64Array(w);
  const shut = new Uint8Array(w);
  for (let i = 0; i < w; i++) {
    const x = (i + 0.5) * CELL;
    const c = ceilY(x);
    const f = floeAt(x, 5);
    ceil[i] = c;
    floor[i] = floorY(x);
    shut[i] = x < 60 || x > PLUME_FIELD.x1 + 40 || SEALS.some((s) => sealWhole(s.id) && Math.abs(x - s.x) < 36) ? 1 : 0;
    let t = 0.02;
    if (c === OPEN) t = f ? (f.thin ? 0.4 : 0.1) : 1;
    else if (Math.abs(x - SKYLIGHT.x) < SKYLIGHT.half * 1.3) t = 0.55 * (1 - Math.abs(x - SKYLIGHT.x) / (SKYLIGHT.half * 1.3));
    through[i + 1] = through[i] + t;
  }
  const mean = (i: number, r: number): number => {
    const a = Math.max(0, i - r);
    const b = Math.min(w - 1, i + r);
    return (through[b + 1] - through[a]) / (2 * r + 1);
  };
  const vis = new Float32Array(w * h);
  const occ = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    const y = (j + 0.5) * CELL;
    const r = Math.max(2, Math.round((30 + y * 0.42) / CELL));
    for (let i = 0; i < w; i++) {
      const c = ceil[i];
      const under = c === OPEN ? 1 : Math.exp(-Math.max(0, c) / 420);
      let v = (mean(i, r) * 0.45 + mean(i, Math.max(1, r >> 1)) * 0.35 + mean(i, Math.round(r * 1.6)) * 0.2) * under;
      let solid = shut[i] === 1;
      if (c !== OPEN && y < c) {
        solid = true;
        v *= Math.exp(-(c - y) / 120);
      } else if (y > floor[i]) {
        solid = true;
        v *= Math.exp(-(y - floor[i]) / 70);
      }
      // (Floating ice dims the light from above but casts no lamp shadow: it is translucent, and not a box.)
      vis[j * w + i] = v;
      if (solid) occ[j * w + i] = 255;
    }
  }
  const blur = (src: ArrayLike<number>, dst: { [k: number]: number }, across: boolean): void => {
    const step = across ? 1 : w;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        const n = across ? i : j;
        const last = (across ? w : h) - 1;
        dst[k] = (src[k - Math.min(2, n) * step] + src[k - Math.min(1, n) * step] + src[k] + src[k + Math.min(1, last - n) * step] + src[k + Math.min(2, last - n) * step]) / 5;
      }
  };
  const tmp = new Float32Array(w * h);
  for (let pass = 0; pass < 2; pass++) {
    blur(vis, tmp, true);
    blur(tmp, vis, false);
  }
  const soft = new Float32Array(w * h);
  blur(occ, tmp, true);
  blur(tmp, soft, false);
  canvas.width = w;
  canvas.height = h;
  const ctx = stillContext(canvas)!;
  const img = ctx.createImageData(w, h);
  for (let k = 0; k < w * h; k++) {
    img.data[k * 4] = Math.round(Math.min(1, vis[k]) * 255);
    img.data[k * 4 + 1] = occ[k];
    img.data[k * 4 + 2] = Math.round(soft[k]);
    img.data[k * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
