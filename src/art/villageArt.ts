import sizes from '../world/village/sizes.json';
import { awayArt } from './awayArt';

/** P46: the paintings of the drowned village (scripts/prep-away.mjs). */
const files = import.meta.glob<string>('../world/village/*.webp', { eager: true, import: 'default', query: '?url&no-inline' });
export type VillageArtKey = keyof typeof sizes;
export const { url: villageArtUrl, texture: villageTexture, load: loadVillageArt } = awayArt<VillageArtKey>(files, '../world/village', sizes, { mirrored: 'floor', apart: ['voyage', 'toy'] });
