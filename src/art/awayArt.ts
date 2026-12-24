import { Texture, TextureSource } from 'pixi.js';

/**
 * The paintings of a place the giant swims to (P40, P42). Each texture has its real size from the start and
 * stays clear until its file is asked for, so nobody downloads them before the giant goes there.
 */
export function awayArt<K extends string>(files: Record<string, string>, folder: string, sizes: Record<K, readonly number[]>, o: { mirrored: K; apart: readonly K[] }) {
  const textures = new Map<K, Texture>();
  const asked = new Map<K, Promise<void>>();
  const url = (key: K): string => files[`${folder}/${key}.webp`];

  function texture(key: K): Texture {
    let t = textures.get(key);
    if (!t) {
      const [width, height] = sizes[key];
      const source = new TextureSource({ width, height, autoGenerateMipmaps: true });
      if (key === o.mirrored) source.style.addressMode = 'mirror-repeat';
      t = new Texture({ source });
      textures.set(key, t);
    }
    return t;
  }

  async function fetchArt(key: K): Promise<void> {
    const source = texture(key).source as TextureSource;
    for (let tries = 0; tries < 6; tries++) {
      const image = new Image();
      image.decoding = 'async';
      image.src = url(key);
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
  function load(...keys: K[]): Promise<unknown> {
    const want = keys.length ? keys : (Object.keys(sizes) as K[]).filter((k) => !o.apart.includes(k));
    return Promise.all(
      want.map((k) => {
        if (!asked.has(k)) asked.set(k, fetchArt(k));
        return asked.get(k);
      }),
    );
  }
  return { url, texture, load };
}
