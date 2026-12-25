import { Container, Graphics, TilingSprite } from 'pixi.js';
import type { HillArt } from '../art/hillArt';
import { mulberry32 } from '../rng';
import { shallowNightTint, waterColor } from '../fx/shared';
import { destroyTree } from './destroyTree';

/**
 * Layers of distant rock behind the play area. Far layers move less than
 * near ones as the camera moves (parallax), both sideways and up and down,
 * and are tinted towards the water colour at the camera's depth, which is
 * what makes them read as far away (depth fog). The tint is recalculated
 * every frame, so the ridges darken as you dive deeper.
 *
 * The hills are painted (P55, art/hillArt.ts). The drawn ridges stand in for them with
 * ?art=procedural and until the paintings have loaded: they are built from sine waves with
 * whole-number frequencies, so each strip repeats seamlessly and can be tiled forever.
 */

const ROCK: [number, number, number] = [0.1, 0.24, 0.28];
const PERIOD = 2600;
/** Camera depth at which the layers sit where they were drawn. */
const REF_DEPTH = 260;

interface Layer {
  strip: Container;
  parallax: number;
  strength: number; // 0 = pure fog colour, 1 = full rock colour
  /** Painted strips: how high the tallest crest stands, in world units, so it can be kept under water. */
  crest?: number;
}

/** The painted strips, far to near: where the tallest crest is in the picture (a share of its height), and the height it stands at. */
const PAINTED = [
  { crestAt: 0.276, crest: 205, parallax: 0.06, strength: 0.2 },
  { crestAt: 0.393, crest: 235, parallax: 0.1, strength: 0.3 },
  { crestAt: 0.376, crest: 270, parallax: 0.15, strength: 0.4 },
];
/** The paint is about three quarters of white, so the water colour is laid on this much stronger. */
const PAINT_LIFT = 1.24;
/** Water between the tallest crest and the surface, waves included. */
const UNDER_WATER = 60;

/** A repeating ridge line: returns height offsets for x in [0, period). */
function ridge(seed: number, roughness: number): (x: number) => number {
  const rand = mulberry32(seed);
  const waves = Array.from({ length: 7 }, (_, i) => ({
    freq: 1 + i * 2 + Math.floor(rand() * 2),
    amp: (1 / (1 + i * roughness)) * (0.6 + rand() * 0.8),
    phase: rand() * Math.PI * 2,
  }));
  const norm = waves.reduce((s, w) => s + w.amp, 0);
  return (x) => {
    let h = 0;
    for (const w of waves) h += Math.sin((x / PERIOD) * Math.PI * 2 * w.freq + w.phase) * w.amp;
    return h / norm;
  };
}

function toHex([r, g, b]: [number, number, number]): number {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  return (c(r) << 16) | (c(g) << 8) | c(b);
}

export class Backdrop {
  readonly view = new Container();
  private layers: Layer[] = [];
  private painted = false;

  constructor(private readonly art?: HillArt) {}

  build(layerCount: number): void {
    this.view.removeChildren().forEach((c) => destroyTree(c));
    this.layers = [];
    this.painted = this.artReady();
    if (this.painted) this.buildPainted(this.art!);
    else this.buildDrawn(layerCount);
  }

  private artReady(): boolean {
    return !!this.art?.every((t) => t.source.resource);
  }

  private buildPainted(art: HillArt): void {
    art.forEach((texture, i) => {
      const { crestAt, crest, parallax, strength } = PAINTED[i];
      const scale = PERIOD / texture.width;
      const height = texture.height * scale;
      const strip = new Container();
      const hills = new TilingSprite({ texture, width: PERIOD * 3, height, tileScale: { x: scale, y: scale } });
      hills.y = crest - crestAt * height;
      strip.addChild(hills);
      this.view.addChild(strip);
      this.layers.push({ strip, parallax, strength, crest });
    });
  }

  private buildDrawn(layerCount: number): void {
    const step = 12;
    for (let i = 0; i < layerCount; i++) {
      const t = layerCount === 1 ? 1 : i / (layerCount - 1); // 0 = farthest
      const base = 360 + t * 125;
      const amp = 95 + t * 65;
      const shape = ridge(1000 + i * 77, 0.72 + t * 0.55);
      const ruinRand = mulberry32(4200 + i * 131);
      // Pre-generate distant underwater seamount domes & sunken ruin silhouettes (kept strictly below the waterline!)
      const features: { x: number; w: number; h: number; kind: 'spire' | 'arch' | 'monolith' }[] = [];
      for (let fx = 220; fx < PERIOD - 220; fx += 480 + ruinRand() * 520) {
        const roll = ruinRand();
        features.push({
          x: fx,
          w: 110 + ruinRand() * 140,
          h: 65 + ruinRand() * 95,
          kind: roll < 0.58 ? 'spire' : roll < 0.82 ? 'arch' : 'monolith',
        });
      }
      const strip = new Container();
      for (let k = 0; k < 3; k++) {
        const g = new Graphics();
        g.moveTo(0, 2400);
        for (let x = 0; x <= PERIOD; x += step) {
          const raw = shape(x);
          const peaked = raw > 0 ? Math.pow(raw, 0.88) : -Math.pow(-raw, 1.05);
          g.lineTo(x, Math.max(210, base - peaked * amp));
        }
        g.lineTo(PERIOD, 2400).closePath().fill({ color: 0xffffff });
        // Soft, organic underwater seamount mounds, weathered monoliths & sunken ruin arches (never poking above water!)
        for (const f of features) {
          const y0 = Math.max(230, base - shape(f.x) * amp + 24);
          const topY = Math.max(190, y0 - f.h);
          const fh = y0 - topY;
          if (fh < 24) continue;
          if (f.kind === 'spire') {
            // Soft rounded underwater seamount ridge (no sharp vector triangles)
            g.moveTo(f.x - f.w * 0.75, y0 + 50)
              .quadraticCurveTo(f.x - f.w * 0.28, topY + fh * 0.12, f.x, topY)
              .quadraticCurveTo(f.x + f.w * 0.30, topY + fh * 0.16, f.x + f.w * 0.78, y0 + 50)
              .closePath()
              .fill({ color: 0xffffff });
          } else if (f.kind === 'monolith') {
            const mw = f.w * 0.20;
            g.moveTo(f.x - mw, y0 + 40)
              .lineTo(f.x - mw * 0.85, topY + fh * 0.12)
              .quadraticCurveTo(f.x, topY, f.x + mw * 0.85, topY + fh * 0.14)
              .lineTo(f.x + mw, y0 + 40)
              .closePath()
              .fill({ color: 0xffffff });
          } else {
            // Sunken geological/ruin arch silhouette
            const hw = f.w * 0.62;
            const lw = hw * 0.32;
            g.moveTo(f.x - hw, y0 + 40)
              .lineTo(f.x - hw * 0.90, y0 - fh * 0.62)
              .quadraticCurveTo(f.x, topY, f.x + hw * 0.90, y0 - fh * 0.62)
              .lineTo(f.x + hw, y0 + 40)
              .lineTo(f.x + hw - lw, y0 + 40)
              .lineTo(f.x + hw - lw * 1.08, y0 - fh * 0.42)
              .quadraticCurveTo(f.x, y0 - fh * 0.70, f.x - hw + lw * 1.08, y0 - fh * 0.42)
              .lineTo(f.x - hw + lw, y0 + 40)
              .closePath()
              .fill({ color: 0xffffff });
          }
        }
        g.x = k * PERIOD;
        strip.addChild(g);
      }
      this.view.addChild(strip);
      // True Layer 1 distant environment speed: 0.06x to 0.15x camera speed!
      this.layers.push({ strip, parallax: 0.06 + t * 0.09, strength: 0.16 + t * 0.24 });
    }
  }

  /** Camera centre in world units, zoom = CSS px per world unit. */
  update(camCX: number, camCY: number, zoom: number, cssW: number, cssH: number, skyTime?: number): void {
    const nt = skyTime !== undefined ? shallowNightTint(skyTime, camCY) : ([1, 1, 1] as const);
    if (!this.painted && this.artReady()) this.build(0);
    for (const l of this.layers) {
      const p = l.parallax;
      const ox = (camCX * p) % PERIOD;
      let oy = REF_DEPTH + (camCY - REF_DEPTH) * p;
      // Near the surface the hills sink with the view, so no crest ever stands out of the water.
      if (l.crest !== undefined) oy = Math.min(oy, camCY + l.crest - UNDER_WATER);
      l.strip.scale.set(zoom);
      l.strip.position.set(cssW / 2 - (ox + PERIOD) * zoom, cssH / 2 - oy * zoom);
      // Fog: the ridge takes the water colour at the depth we are looking at.
      const fog = waterColor(camCY + 80);
      const lift = this.painted ? PAINT_LIFT : 1;
      const c: [number, number, number] = [
        (fog[0] + (ROCK[0] * (fog[2] * 2.2) - fog[0]) * l.strength) * nt[0] * lift,
        (fog[1] + (ROCK[1] * (fog[2] * 2.2) - fog[1]) * l.strength) * nt[1] * lift,
        (fog[2] + (ROCK[2] * (fog[2] * 2.2) - fog[2]) * l.strength) * nt[2] * lift,
      ];
      for (const g of l.strip.children) (g as Graphics | TilingSprite).tint = toHex(c);
    }
  }
}
