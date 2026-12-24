import sizes from '../world/river/sizes.json';
import { awayArt } from './awayArt';

/** P42: the paintings of the river mouth (scripts/prep-away.mjs). */
const files = import.meta.glob<string>('../world/river/*.webp', { eager: true, import: 'default', query: '?url&no-inline' });
export type RiverArtKey = keyof typeof sizes;
export const { url: riverArtUrl, texture: riverTexture, load: loadRiverArt } = awayArt<RiverArtKey>(files, '../world/river', sizes, { mirrored: 'floor', apart: ['voyage', 'toy'] });
