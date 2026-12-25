import { Rectangle, Texture } from 'pixi.js';
import { stillContext } from './stillCanvas';
import { streamTexture } from './artStream';
import sheet from './wild/life.json';

/**
 * P55: small wild things, painted: seagrass, bladder kelp, lumen moss, the anemones' parts and the
 * moon jelly. They share one picture (scripts/prep-wild.mjs), so a whole meadow is drawn in one go.
 * With `?art=procedural` there is none, and the code-drawn versions are used.
 */
const files = import.meta.glob<string>('./wild/*.webp', { eager: true, import: 'default', query: '?url&no-inline' });

type FrameName = keyof typeof sheet.frames & string;

export interface WildArt {
  grass: Texture[];
  bladder: Texture[];
  moss: Texture[];
  anemoneBody: Texture;
  tentacles: Texture[];
  jellyBell: Texture;
  /** The jelly's trailing arms through one full wave. */
  jellyArms: Texture[];
}

const WAVES = 8;
const ACROSS = 4;
/** Room at each side for the arms to swing, in pixels. */
const SWING = 9;

let active: WildArt | undefined;

export function getWildArt(): WildArt | undefined {
  return active;
}

export function loadWildArt(): void {
  const url = files['./wild/life.webp'];
  if (!url) return;
  const [w, h] = sheet.size;
  const [ax, ay, aw, ah] = sheet.frames.jelly_arms;
  const cellW = aw + SWING * 2 + 4, cellH = ah + 4;
  // The arms are painted once. Their wave is bent out of that painting here, below the rest of the sheet.
  const cell = (k: number): [number, number] => [(k % ACROSS) * cellW, h + Math.floor(k / ACROSS) * cellH];
  const source = streamTexture(url, w, h + cellH * (WAVES / ACROSS), {
    near: true,
    mipmaps: true,
    paint: (image, width, height) => {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      const g = stillContext(c)!;
      g.drawImage(image, 0, 0, w, h);
      for (let k = 0; k < WAVES; k++) {
        const [cx, cy] = cell(k);
        for (let y = 0; y < ah; y++) {
          const down = y / ah;
          const shift = Math.sin((k / WAVES) * Math.PI * 2 - down * 3.4) * down * SWING;
          g.drawImage(image, ax, ay + y, aw, 1, cx + SWING + shift, cy + y, aw, 1);
        }
      }
      return c;
    },
  }).source;
  const frame = (x: number, y: number, fw: number, fh: number) => new Texture({ source, frame: new Rectangle(x, y, fw, fh) });
  const named = (name: FrameName) => { const [x, y, fw, fh] = sheet.frames[name]; return frame(x, y, fw, fh); };
  const all = (start: string) => (Object.keys(sheet.frames) as FrameName[]).filter((n) => n.startsWith(start)).map(named);
  active = {
    grass: all('grass_'),
    bladder: all('bladder_'),
    moss: all('moss_'),
    anemoneBody: named('anemone_body'),
    tentacles: all('tentacle_'),
    jellyBell: named('jelly_bell'),
    jellyArms: Array.from({ length: WAVES }, (_, k) => frame(...cell(k), aw + SWING * 2, ah)),
  };
}
