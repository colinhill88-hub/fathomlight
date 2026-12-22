import { Container, FillGradient, Graphics, ImageSource, Sprite, Texture } from 'pixi.js';
import { stillContext } from '../art/stillCanvas';
import type { HousingOcean } from './housingOcean';

/**
 * Painted back walls for the dungeon interiors: the table of where each painting hangs, the loading
 * (only near that wreck), and the layer that draws them over the code-drawn walls. Where a painting
 * is missing or not loaded yet, the drawn wall shows as before.
 *
 * Pictures are src/art/wrecks/rooms/<pic>.webp, made with scripts/prep-wreck-room.mjs.
 */

export type WreckSite = 'corvina' | 'engine' | 'fulmar' | 'heart';

/** A window in a picture: left, top, width, height, as fractions of the picture (the prep script prints them). */
type Window = readonly [number, number, number, number];

export interface WallSection {
  pic: string;
  /** Left edge and width in tiles (fractions are fine). The picture is stretched to fit. */
  x: number;
  w: number;
  /** Top row, and the floor's row (the painting stops above it). */
  top: number;
  bottom: number;
  /** Mirrored left to right (its windows are mirrored with it). */
  flip?: boolean;
  /** Where the picture is see-through, so live ocean goes behind it. */
  sea?: readonly Window[];
}

/** How far each site's paintings sit back: a tint over the picture, then its brightness (1 = as painted). */
export const WALL_LOOK: Record<WreckSite, { tint: number; brightness: number; sea?: 'deep' | 'violet' }> = {
  corvina: { tint: 0xffffff, brightness: 0.9 },
  engine: { tint: 0xffffff, brightness: 0.85 },
  fulmar: { tint: 0xffffff, brightness: 0.88, sea: 'deep' },
  heart: { tint: 0xffffff, brightness: 0.84, sea: 'violet' },
};

/** The windows painted into each picture, as the prep script printed them. */
const ENTRY_SEA: readonly Window[] = [[0.1172, 0.1734, 0.3037, 0.3391], [0.5605, 0.1734, 0.3081, 0.3391]];
const LAB_SEA: readonly Window[] = [[0.1143, 0.1109, 0.3301, 0.2953], [0.5527, 0.1125, 0.3296, 0.2953]];
// One view behind all of the great window's panes.
const LISTENING_SEA: readonly Window[] = [[0.19, 0.13, 0.64, 0.64]];
const HALL_SEA: readonly Window[] = [[0.1885, 0.2609, 0.2114, 0.7156], [0.5967, 0.2703, 0.2124, 0.7063]];

/** Sections may overlap a little: later rows draw over earlier ones. */
export const WALL_SECTIONS: Record<WreckSite, readonly WallSection[]> = {
  corvina: [
    // Top deck.
    { pic: 'corvina_entry', x: 1, w: 22, top: 1, bottom: 9, sea: ENTRY_SEA },
    { pic: 'corvina_entry', x: 23, w: 21, top: 1, bottom: 9, sea: ENTRY_SEA, flip: true },
    { pic: 'corvina_lab', x: 45, w: 25, top: 1, bottom: 9, sea: LAB_SEA },
    { pic: 'corvina_lab', x: 70, w: 25, top: 1, bottom: 9, sea: LAB_SEA, flip: true },
    // Crew deck.
    { pic: 'corvina_berths', x: 1, w: 21.75, top: 10, bottom: 19 },
    { pic: 'corvina_mess', x: 22.75, w: 21.75, top: 10, bottom: 19 },
    { pic: 'corvina_berths', x: 44.5, w: 21.75, top: 10, bottom: 19, flip: true },
    { pic: 'corvina_mess', x: 66.25, w: 21.75, top: 10, bottom: 19, flip: true },
    // Hold.
    { pic: 'corvina_hold', x: 1, w: 23.5, top: 20, bottom: 30 },
    { pic: 'corvina_hold', x: 24.5, w: 23.5, top: 20, bottom: 30, flip: true },
    { pic: 'corvina_hold', x: 48, w: 23.5, top: 20, bottom: 30 },
    { pic: 'corvina_hold', x: 71.5, w: 23.5, top: 20, bottom: 30, flip: true },
  ],
  engine: [
    { pic: 'engine_main', x: 1, w: 19, top: 1, bottom: 11 },
    { pic: 'engine_main', x: 20, w: 21, top: 1, bottom: 11, flip: true },
    { pic: 'engine_nest', x: 41, w: 30, top: 1, bottom: 11 },
  ],
  fulmar: [
    // Top deck.
    { pic: 'fulmar_listening', x: 1, w: 30, top: 1, bottom: 9, sea: LISTENING_SEA },
    { pic: 'fulmar_bunks', x: 31, w: 20.5, top: 1, bottom: 9 },
    { pic: 'fulmar_bunks', x: 51.5, w: 20.5, top: 1, bottom: 9, flip: true },
    { pic: 'fulmar_array', x: 72, w: 23, top: 1, bottom: 9 },
    { pic: 'fulmar_array', x: 95, w: 23, top: 1, bottom: 9, flip: true },
    // Middle deck.
    { pic: 'fulmar_turbine', x: 1, w: 23.6, top: 10, bottom: 19 },
    { pic: 'fulmar_turbine', x: 24.6, w: 23.6, top: 10, bottom: 19, flip: true },
    { pic: 'fulmar_turbine', x: 48.2, w: 23.6, top: 10, bottom: 19 },
    { pic: 'fulmar_turbine', x: 71.8, w: 23.6, top: 10, bottom: 19, flip: true },
    { pic: 'fulmar_turbine', x: 95.4, w: 23.6, top: 10, bottom: 19 },
    // Bottom deck.
    { pic: 'fulmar_hall', x: 1, w: 23.6, top: 20, bottom: 30 },
    { pic: 'fulmar_hall', x: 24.6, w: 23.6, top: 20, bottom: 30, flip: true },
    { pic: 'fulmar_hall', x: 48.2, w: 23.6, top: 20, bottom: 30 },
    { pic: 'fulmar_hall', x: 71.8, w: 23.6, top: 20, bottom: 30, flip: true },
    { pic: 'fulmar_hall', x: 95.4, w: 23.6, top: 20, bottom: 30 },
  ],
  // The chasm between these keeps its drawn look.
  heart: [
    { pic: 'heart_hall', x: 1, w: 27.33, top: 1, bottom: 9, sea: HALL_SEA },
    { pic: 'heart_hall', x: 28.33, w: 27.33, top: 1, bottom: 9, sea: HALL_SEA, flip: true },
    { pic: 'heart_hall', x: 55.66, w: 27.34, top: 1, bottom: 9, sea: HALL_SEA },
    // Its dark recess is centred on the place where the Choir rises (CHOIR_AT).
    { pic: 'heart_chamber', x: 0, w: 28, top: 12, bottom: 28 },
    { pic: 'heart_lower', x: 53, w: 30, top: 19, bottom: 28 },
  ],
};

/** The heart's walls melt into the dark where they meet the open chasm: bands in tiles, darkest along their middle. */
const CHASM_MIST: readonly { x: number; y: number; w: number; h: number; across: boolean }[] = [
  { x: 29, y: 5.5, w: 24, h: 7, across: false },
  { x: 25.5, y: 19, w: 5, h: 9, across: true },
  { x: 50.5, y: 19, w: 5, h: 9, across: true },
];
const mistStops = [0, 0.25, 0.5, 0.75, 1].map((offset, i) => ({ offset, color: `rgba(17, 14, 40, ${[0, 0.55, 1, 0.55, 0][i]})` }));

const SITES = Object.keys(WALL_SECTIONS) as WreckSite[];

// ---------------------------------------------------------------------------
// Loading: the same manners as roomArt.ts.

/** Only the pictures that exist: a missing one just leaves the drawn wall. */
const URLS = import.meta.glob<string>('../art/wrecks/rooms/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
const KEEP_SECONDS = 20;
const RETRY_SECONDS = 30;
const START_GAP_MS = 50;

interface Picture {
  url: string;
  sites: WreckSite[];
  texture?: Texture;
  /** On the GPU, so safe to draw without a hitch. */
  ready: boolean;
  loading: boolean;
  idle: number;
  wait: number;
}

const pictures = new Map<string, Picture>();
for (const site of SITES) {
  for (const { pic } of WALL_SECTIONS[site]) {
    const url = URLS[`../art/wrecks/rooms/${pic}.webp`];
    if (!url) continue;
    let p = pictures.get(pic);
    if (!p) pictures.set(pic, (p = { url, sites: [], ready: false, loading: false, idle: 0, wait: 0 }));
    if (!p.sites.includes(site)) p.sites.push(site);
  }
}

let options: { small: boolean; upload: (texture: Texture) => void } | null = null;
let lastStart = -Infinity;
const uploads: (() => void)[] = [];
let pumping = false;

/** Turn the painted walls on. `small` takes them at two thirds size; `upload` puts a texture on the GPU ahead of its first draw. */
export function enableWreckArt(o: NonNullable<typeof options>): void {
  options = o;
}

/** One GPU upload a frame. */
function pump(): void {
  if (pumping) return;
  pumping = true;
  const step = () => {
    uploads.shift()?.();
    if (uploads.length) requestAnimationFrame(step);
    else pumping = false;
  };
  requestAnimationFrame(step);
}

async function load(p: Picture): Promise<void> {
  const o = options!;
  p.loading = true;
  try {
    const img = new Image();
    img.src = p.url;
    await img.decode();
    let resource: HTMLImageElement | HTMLCanvasElement = img;
    if (o.small) {
      resource = document.createElement('canvas');
      resource.width = Math.round((img.naturalWidth * 2) / 3);
      resource.height = Math.round((img.naturalHeight * 2) / 3);
      stillContext(resource)!.drawImage(img, 0, 0, resource.width, resource.height);
    }
    // A source of its own, outside Pixi's global cache, so destroying it really lets it go.
    const texture = new Texture({ source: new ImageSource({ resource, autoGenerateMipmaps: true }) });
    await new Promise<void>((done) => {
      uploads.push(() => {
        o.upload(texture);
        done();
      });
      pump();
    });
    p.texture = texture;
    p.ready = true;
  } catch (err) {
    p.wait = RETRY_SECONDS;
    console.warn('A painted wall could not be loaded; the drawn one stays.', err);
  }
  p.loading = false;
}

export type Nearness = 'near' | 'between' | 'far';

/**
 * Once a frame. A picture loads when any site that hangs it is near, and is let go once all of
 * them have been far for a while.
 */
export function updateWreckArt(dt: number, where: (site: WreckSite) => Nearness): void {
  if (!options) return;
  const at = {} as Record<WreckSite, Nearness>;
  for (const site of SITES) at[site] = where(site);
  for (const p of pictures.values()) {
    p.wait = Math.max(0, p.wait - dt);
    const near = p.sites.some((s) => at[s] === 'near');
    p.idle = p.sites.every((s) => at[s] === 'far') ? p.idle + dt : 0;
    if (near && !p.ready && !p.loading && p.wait === 0 && performance.now() - lastStart >= START_GAP_MS) {
      lastStart = performance.now();
      void load(p);
    }
    if (p.ready && p.idle >= KEEP_SECONDS) {
      p.texture!.destroy(true);
      p.texture = undefined;
      p.ready = false;
    }
  }
}

// ---------------------------------------------------------------------------
// Drawing.

const FADE_SECONDS = 0.4;
/** Live water reaches this far behind the paint around a window, so its own edge never shows. */
const SEA_PAD = 6;

function shade(tint: number, brightness: number): number {
  const c = (shift: number) => Math.min(255, Math.round(((tint >> shift) & 255) * brightness)) << shift;
  return c(16) | c(8) | c(0);
}

interface Wall {
  s: WallSection;
  /** Its live water, then its picture. */
  box: Container;
  filled: boolean;
  alpha: number;
}

/**
 * The paintings of the level in view. `wallLights` are the drawn wall's own glows: they sit on
 * layers above the paint, so they're masked out wherever a painting covers the wall.
 */
export class WreckPaint {
  readonly root = new Container();
  private walls: Wall[] = [];
  private site: WreckSite = 'corvina';
  private size = { w: 0, h: 0 };
  private readonly masks = new Map<Graphics, Graphics>();
  private mist?: Graphics;

  constructor(private readonly tile: number, private readonly wallLights: Graphics[], private readonly ocean: () => HousingOcean) {}

  /** A level was just drawn: hang whatever is ready, solid at once. */
  show(site: WreckSite, width: number, height: number): void {
    this.clear();
    this.site = site;
    this.size = { w: width, h: height };
    this.walls = WALL_SECTIONS[site].map((s) => ({ s, box: this.root.addChild(new Container()), filled: false, alpha: 0 }));
    for (const wall of this.walls) if (this.fill(wall)) wall.box.alpha = wall.alpha = 1;
    if (site === 'heart' && this.walls.some((q) => q.filled)) this.drawMist();
    this.maskLights();
  }

  /** Each frame inside: pictures that arrive now fade in. */
  update(dt: number): void {
    let changed = false;
    for (const wall of this.walls) {
      if (wall.alpha >= 1 || (!wall.filled && !this.fill(wall))) continue;
      wall.box.alpha = wall.alpha = Math.min(1, wall.alpha + dt / FADE_SECONDS);
      if (wall.alpha === 1) changed = true;
    }
    if (changed) this.maskLights();
    if (changed && this.site === 'heart') this.drawMist();
  }

  clear(): void {
    for (const { box } of this.walls) {
      // The water views belong to the ocean, which clears them itself.
      for (const child of box.removeChildren()) if (child instanceof Sprite) child.destroy();
      box.destroy();
    }
    this.walls = [];
    this.mist?.removeFromParent();
    this.maskLights();
  }

  private fill(wall: Wall): boolean {
    const { s, box } = wall;
    const texture = pictures.get(s.pic)?.texture;
    if (!texture) return false;
    const T = this.tile;
    const x = s.x * T;
    const y = s.top * T;
    const w = s.w * T;
    const h = (s.bottom - s.top) * T;
    const look = WALL_LOOK[this.site];
    for (const [fx, fy, fw, fh] of s.sea ?? []) {
      const area = { x: x + (s.flip ? 1 - fx - fw : fx) * w - SEA_PAD, y: y + fy * h - SEA_PAD, w: fw * w + SEA_PAD * 2, h: fh * h + SEA_PAD * 2 };
      const ocean = this.ocean();
      ocean.add('panorama', area, undefined, { clear: true, tone: look.sea, outline: (g) => g.rect(0, 0, area.w, area.h) });
      box.addChild(ocean.views[ocean.views.length - 1].root);
    }
    const sprite = box.addChild(new Sprite(texture));
    sprite.anchor.set(0.5, 0);
    sprite.position.set(x + w / 2, y);
    // Half a unit over, so neighbours never leave a hairline of the drawn wall.
    sprite.width = w + 0.5;
    sprite.height = h;
    if (s.flip) sprite.scale.x = -sprite.scale.x;
    sprite.tint = shade(look.tint, look.brightness);
    // Two different rooms meet at a frame of the ship.
    const before = this.walls[this.walls.indexOf(wall) - 1]?.s;
    if (this.site !== 'heart' && before && before.top === s.top && before.pic !== s.pic) this.drawFrame(box.addChild(new Graphics()), x, y, h);
    wall.filled = true;
    return true;
  }

  private drawMist(): void {
    const T = this.tile;
    this.mist ??= new Graphics();
    this.mist.clear();
    for (const m of CHASM_MIST) {
      const fill = new FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: m.across ? { x: 1, y: 0 } : { x: 0, y: 1 }, textureSpace: 'local', colorStops: mistStops });
      this.mist.rect(m.x * T, m.y * T, m.w * T, m.h * T).fill(fill);
    }
    this.root.addChild(this.mist);
  }

  private drawFrame(g: Graphics, x: number, y: number, h: number): void {
    g.rect(x - 24, y, 48, h).fill({ color: 0x0b0f10, alpha: 0.28 });
    g.rect(x - 14, y, 28, h).fill(0x3a423e);
    g.rect(x - 14, y, 4, h).fill(0x6a7067);
    g.rect(x - 10, y, 2, h).fill(0x232927);
    g.rect(x + 8, y, 2, h).fill(0x565d55);
    g.rect(x + 10, y, 4, h).fill(0x1c2120);
    for (let k = y + 18; k < y + h - 8; k += 36) {
      g.circle(x + 0.8, k + 1, 3.2).fill(0x1c2120);
      g.circle(x, k, 2.8).fill(0x7a7a68);
    }
    // Feet and head plates, where it's bolted to the decks.
    for (const top of [y, y + h - 12]) g.rect(x - 22, top, 44, 12).fill(0x2f3633).rect(x - 22, top, 44, 2).fill(0x666c62);
  }

  private maskLights(): void {
    const T = this.tile;
    const painted = this.walls.filter((q) => q.alpha === 1).map(({ s }) => ({ x0: s.x * T, x1: (s.x + s.w) * T, y0: s.top * T, y1: s.bottom * T }));
    for (const lights of this.wallLights) {
      let mask = this.masks.get(lights);
      if (!painted.length || !lights.context.instructions.length) {
        if (mask) {
          lights.mask = null;
          mask.removeFromParent();
        }
        continue;
      }
      if (!mask) this.masks.set(lights, (mask = new Graphics()));
      mask.clear();
      // Everything but the paintings, a band of rows at a time.
      const edge = 1000;
      const rows = [...new Set([-edge, this.size.h + edge, ...painted.flatMap((r) => [r.y0, r.y1])])].sort((a, b) => a - b);
      for (let i = 0; i + 1 < rows.length; i++) {
        const [y0, y1] = [rows[i], rows[i + 1]];
        let x = -edge;
        for (const r of painted.filter((q) => q.y0 <= y0 && q.y1 >= y1).sort((a, b) => a.x0 - b.x0)) {
          if (r.x0 > x) mask.rect(x, y0, r.x0 - x, y1 - y0).fill(0xffffff);
          x = Math.max(x, r.x1);
        }
        mask.rect(x, y0, this.size.w + edge - x, y1 - y0).fill(0xffffff);
      }
      lights.parent!.addChild(mask);
      lights.mask = mask;
    }
  }
}
