import { Rectangle, Texture } from 'pixi.js';
import { artNear, streamTexture } from './artStream';
import sheet from './wild/cave.json';

/**
 * P56: the kelp caves' stone and weed, painted: hanging and standing flowstone, stalactites, floor
 * stones, the two kelp barriers and their cut stumps. One picture (scripts/prep-wild.mjs caves).
 * With `?art=procedural` there is none, and the code-drawn versions are used.
 */
const files = import.meta.glob<string>('./wild/cave.webp', { eager: true, import: 'default', query: '?url&no-inline' });

type FrameName = keyof typeof sheet.frames & string;

export interface CaveArt {
  /** Great flowstone hanging from the roof. */
  hanging: Texture[];
  /** The mound that stands on the floor. */
  standing: Texture;
  stalactites: Texture[];
  rubble: Texture[];
  kelpWall: Texture;
  kelpMat: Texture;
  stumps: Texture[];
}

let active: CaveArt | undefined;

export function getCaveArt(): CaveArt | undefined {
  return active;
}

export function loadCaveArt(): void {
  const url = files['./wild/cave.webp'];
  if (!url) return;
  const [w, h] = sheet.size;
  const source = streamTexture(url, w, h, { near: artNear(9900, 19500), mipmaps: true }).source;
  const named = (name: FrameName) => { const [x, y, fw, fh] = sheet.frames[name]; return new Texture({ source, frame: new Rectangle(x, y, fw, fh) }); };
  const all = (start: string) => (Object.keys(sheet.frames) as FrameName[]).filter((n) => n.startsWith(start)).map(named);
  active = {
    hanging: all('hanging_'),
    standing: named('standing'),
    stalactites: all('stalactite_'),
    rubble: all('rubble_'),
    kelpWall: named('kelpwall'),
    kelpMat: named('kelpmat'),
    stumps: all('stump_'),
  };
}
