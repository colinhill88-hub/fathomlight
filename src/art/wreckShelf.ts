import { Rectangle, Texture } from 'pixi.js';
import { artNear, streamTexture } from './artStream';

const images = import.meta.glob<string>('./cut/wreck-shelf/*.webp', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

export function loadWreckShelfMidground(): Texture | undefined {
  const url = images['./cut/wreck-shelf/western-approach.webp'];
  if (!url) return undefined;
  const texture = streamTexture(url, 2048, 1024, { near: artNear(19480, 25900) });
  // Keep the full plate coordinates for registration and skip drawing its clear padding.
  const paintedBounds = new Rectangle(353, 26, 1274, 681);
  return new Texture({ source: texture.source, frame: paintedBounds, trim: paintedBounds, orig: texture.orig });
}
