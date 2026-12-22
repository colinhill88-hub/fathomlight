import type { Texture } from 'pixi.js';
import { artNear, streamTexture } from './artStream';
import { featherEdges } from './imageAssets';

const images = import.meta.glob<string>('./cut/kelp-forest/*.webp', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

export function loadForestMidground(): Texture | undefined {
  const url = images['./cut/kelp-forest/forest-mid.webp'];
  return url ? streamTexture(url, 2048, 1024, { near: artNear(11020, 13680), paint: featherEdges(0.16, 0) }) : undefined;
}

export function loadForestOutcrop(): Texture | undefined {
  const url = images['./cut/kelp-forest/central-outcrop.webp'];
  return url ? streamTexture(url, 1280, 512, { near: artNear(11020, 13680), resolution: 2 }) : undefined;
}
