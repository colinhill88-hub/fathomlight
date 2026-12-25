import { mobileProfile } from '../presets';
import { Matrix, Rectangle, Texture, type FillStyle } from 'pixi.js';
import { artAtBase, artNear, streamTexture, type StreamOptions } from './artStream';
import { featherEdges } from './imageAssets';

const files = import.meta.glob<string>('./painterly-world/*.{webp,jpg}', { eager: true, import: 'default', query: '?url&no-inline' });

/** Each painting, and the stretch of the world it is seen from. */
const plates = {
  basin: [-5700, 2950], 'basin-east': [-1200, 3200], meadow: [1200, 9500], reeftop: [14600, 20000], 'reeftop-side': [14600, 20000], 'grotto-mid': [4100, 9900],
  cliff: [4900, 11700], 'forest-east': [9900, 15900], shelf: [18500, 25700], 'shelf-east': [23900, 28900], trench: [26100, 31500],
  'trench-mid': [26100, 31900], abyss: [28500, 33700], caves: [14500, 19500], sanctum: [28100, 33100],
} as const;
const materials = {
  shale: [-5700, 3200], limestone: [1200, 9900], grotto: [4100, 11700], forest: [9900, 15900], silt: [-5700, 28900], basalt: [26000, 34000],
  cave: [14500, 19500], nacre: [28100, 33100], kestrel: [1200, 9500], corvina: [19000, 28900], fulmar: [28500, 34000], heart: [28100, 33100],
} as const;
type Plate = keyof typeof plates;
export type Material = keyof typeof materials;

export interface WorldArt {
  hall?: Texture;
  pool?: Texture;
  plates: Partial<Record<Plate, Texture>>;
  materials: Partial<Record<Material, Texture>>;
  life: readonly (Texture | undefined)[];
  reef: readonly (Texture | undefined)[];
  debris: readonly (Texture | undefined)[];
  forestKelp: readonly Texture[];
}

function optionalTexture(name: string, width: number, height: number, o: StreamOptions): Texture | undefined {
  const url = files[`./painterly-world/${name}.webp`] ?? files[`./painterly-world/${name}.jpg`];
  return url ? streamTexture(url, width, height, o) : undefined;
}

export function loadWorldArt(mipmaps = false): WorldArt {
  const paint = featherEdges(0.20, 0.08);
  const backdrops = (Object.keys(plates) as Plate[]).map((name) => [name, optionalTexture(name, 1536, 768, { near: artNear(plates[name][0], plates[name][1]), mipmaps, paint })] as const);
  const surfaces = (Object.keys(materials) as Material[]).map((name) => [name, optionalTexture(name, 512, 512, {
    // A base's walls are painted with these wherever it stands.
    near: artNear(materials[name][0], materials[name][1]) || (artAtBase() && (name === 'kestrel' || name === 'silt')), mipmaps, repeat: true,
  })] as const);
  const deepSea = { near: artNear(26000, 34000) };
  const shore = optionalTexture('shore-life', 768, 768, { near: true });
  const deep = optionalTexture('deep-life', 768, 768, deepSea);
  const reef = optionalTexture('littoral-reef', 768, 768, { near: true });
  const debris = optionalTexture('shelf-debris', 768, 768, { near: artNear(18500, 28900) });
  const hall = mobileProfile ? optionalTexture('hall-mobile', 768, 384, deepSea) : optionalTexture('hall', 1536, 768, deepSea);
  const pool = mobileProfile ? optionalTexture('pool-mobile', 768, 384, deepSea) : optionalTexture('pool', 1536, 768, deepSea);
  const ribbons = optionalTexture('forest-ribbons', 512, 336, { near: artNear(9880, 15900), resolution: 2 });
  const tiles = (atlas: Texture | undefined) => Array.from({ length: 4 }, (_, index) => atlas && new Texture({
    source: atlas.source,
    frame: new Rectangle((index % 2) * 384, Math.floor(index / 2) * 384, 384, 384),
  }));
  const forestKelp: Texture[] = [];
  if (ribbons) {
    for (let row = 0; row < 3; row++) {
      forestKelp.push(new Texture({ source: ribbons.source, frame: new Rectangle(0, row * 56, 256, 56) }));
    }
  }
  return {
    hall,
    pool,
    plates: Object.fromEntries(backdrops), materials: Object.fromEntries(surfaces),
    life: [...tiles(shore), ...tiles(deep)], reef: tiles(reef), debris: tiles(debris), forestKelp,
  };
}

/** Artwork follows the caller's existing polygon, in the caller's lit coordinate space. */
export function materialFill(texture: Texture | undefined, color: number, alpha: number, width: number, height: number, x = 0, y = 0): FillStyle {
  if (!texture) return { color, alpha };
  return { texture, alpha, textureSpace: 'global', matrix: new Matrix(width / texture.width, 0, 0, height / texture.height, x, y) };
}
