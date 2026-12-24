import { Texture, TextureSource } from 'pixi.js';
import sizes from '../world/ice/sizes.json';

/**
 * P40: the paintings of the water under the ice (scripts/prep-ice.mjs). Each texture has its real size from the
 * start and stays clear until its file is asked for, so nobody downloads them before the giant swims.
 */
const files = import.meta.glob<string>('../world/ice/*.webp', { eager: true, import: 'default', query: '?url&no-inline' });
export type IceArtKey = keyof typeof sizes;
const textures = new Map<IceArtKey, Texture>();
const asked = new Map<IceArtKey, Promise<void>>();

export const iceArtUrl = (key: IceArtKey): string => files[`../world/ice/${key}.webp`];

export function iceTexture(key: IceArtKey): Texture {
  let t = textures.get(key);
  if (!t) {
    const [width, height] = sizes[key];
    const source = new TextureSource({ width, height, autoGenerateMipmaps: true });
    if (key === 'floor') source.style.addressMode = 'mirror-repeat';
    t = new Texture({ source });
    textures.set(key, t);
  }
  return t;
}

async function fetchArt(key: IceArtKey): Promise<void> {
  const source = iceTexture(key).source as TextureSource;
  for (let tries = 0; tries < 6; tries++) {
    const image = new Image();
    image.decoding = 'async';
    image.src = iceArtUrl(key);
    try {
      await image.decode();
      source.resource = image;
      source.uploadMethodId = 'image';
      source.autoGarbageCollect = true;
      source.update();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 800 * 2 ** tries));
    }
  }
  console.warn(`Artwork ${key} has not loaded.`);
}

/** Load some of it (or, with no names, everything drawn in the world). Safe to call again. */
export function loadIceArt(...keys: IceArtKey[]): Promise<unknown> {
  const want = keys.length ? keys : (Object.keys(sizes) as IceArtKey[]).filter((k) => k !== 'voyage' && k !== 'toy');
  return Promise.all(
    want.map((k) => {
      if (!asked.has(k)) asked.set(k, fetchArt(k));
      return asked.get(k);
    }),
  );
}
