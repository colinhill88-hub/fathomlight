import sizes from '../world/ice/sizes.json';
import { awayArt } from './awayArt';

/** P40: the paintings of the water under the ice (scripts/prep-away.mjs). */
const files = import.meta.glob<string>('../world/ice/*.webp', { eager: true, import: 'default', query: '?url&no-inline' });
export type IceArtKey = keyof typeof sizes;
export const { url: iceArtUrl, texture: iceTexture, load: loadIceArt } = awayArt<IceArtKey>(files, '../world/ice', sizes, { mirrored: 'floor', apart: ['voyage', 'toy'] });
