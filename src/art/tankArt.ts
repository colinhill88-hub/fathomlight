import { Assets, type Texture } from 'pixi.js';
import type { PlantId } from '../game/state';
import { artAtBase, streamTexture } from './artStream';

/**
 * Painted aquarium tank backdrops (one per plant plus a bare reef default).
 * Generated images live in `src/art/tanks/<kind>.webp` (or `.png`) and are
 * logged in `docs/art/SOURCES.md`. Missing files or `?art=procedural` fall
 * back cleanly to HabitatWater's layered painterly procedural backdrops.
 */
export type TankBackdropKind = 'bare' | PlantId;
export type TankArt = Partial<Record<TankBackdropKind, Texture>>;

const webps = import.meta.glob<string>('./tanks/*.webp', { eager: true, import: 'default', query: '?url&no-inline' });
const pngs = import.meta.glob<string>('./tanks/*.png', { eager: true, import: 'default', query: '?url&no-inline' });

const KINDS: readonly TankBackdropKind[] = ['bare', 'coral', 'kelp', 'grass', 'bladder', 'lumen'];

export function loadTankArt(mipmaps = false): TankArt {
  const art: TankArt = {};
  for (const kind of KINDS) {
    const url = webps[`./tanks/${kind}.webp`] ?? pngs[`./tanks/${kind}.png`];
    if (url) art[kind] = streamTexture(url, 1024, 572, { near: artAtBase(), mipmaps });
  }
  return art;
}

/** Keep one Pixi cache key per habitat across the base, ocean and care screen. */
export function loadAquascape(scene: 'lagoon' | 'canopy'): Promise<Texture> {
  const url = scene === 'canopy' ? new URL('./kelp-canopy.webp', import.meta.url) : new URL('./sunlit-lagoon.webp', import.meta.url);
  return Assets.load<Texture>(url.href);
}
