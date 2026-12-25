import type { Texture } from 'pixi.js';
import { mobileProfile } from '../presets';
import { streamTexture } from './artStream';

const files = import.meta.glob<string>('./hills/*.webp', { eager: true, import: 'default', query: '?url&no-inline' });

/** P55: the distant underwater hills, far to near. Each strip's ends meet, so it can repeat for ever. */
export type HillArt = readonly Texture[];

export function loadHillArt(mipmaps = false): HillArt | undefined {
  const urls = ['far', 'mid', 'near'].map((n) => files[`./hills/${n}.webp`]);
  if (!urls.every(Boolean)) return undefined;
  // They stand behind nearly every stretch of open water, so they come with the first paintings.
  const [w, h] = mobileProfile ? [1024, 384] : [1536, 576];
  return urls.map((url) => streamTexture(url, w, h, { near: true, mipmaps, repeat: true }));
}
