import { stillContext } from './stillCanvas';
import { Texture } from 'pixi.js';
import { keyOutWhiteAndCrop, loadImage } from './creatureArt';

/**
 * Beyond Earth (Nov 28, 2026): Colin's painted Europa art (src/art/europa/ and src/art/voyage/;
 * the Petrel works room's props are in src/art/interior/works_* and load with the rest of the
 * interior art, in propArt.ts). Prepared offline by
 * scripts/prep-europa-art.py (keyed and re-encoded), so they load as they are: no runtime
 * key-out, and the zone layers keep their full frame so they line up.
 *
 * Loaded only when they are first needed (a voyage starts, or a save on Europa loads), so
 * players who haven't reached Europa don't download them. Anything missing simply leaves the
 * code-drawn version in place.
 */
export type EuropaArtKey =
  | 'ice_bg' | 'ice_mid' | 'ice_fg' | 'passage_bg' | 'passage_mid' | 'passage_fg'
  | 'floes_bg' | 'floes_sky' | 'floes_mid' | 'floes_fg' | 'deep_bg' | 'deep_mid' | 'deep_fg'
  | 'blackwater' | 'jupiter'
  | 'hab' | 'still' | 'bell' | 'glyph_stand' | 'glyph_hang' | 'floe' | 'floe_thin' | 'brine_pool'
  | 'vent_cold' | 'vent_lit' | 'hearth' | 'kin_gate' | 'kin' | 'rime' | 'brine' | 'frond'
  | 'moth' | 'moth_glow' | 'glasshorn' | 'glasshorn_glow' | 'krill' | 'krill_glow'
  | 'floe_ray' | 'floe_ray_glow' | 'ray_saddle' | 'ray_bladder' | 'ray_crest' | 'ray_gland'
  | 'supply_pod' | 'cold_tank' | 'kiln' | 'loom' | 'press' | 'garden' | 'crib' | 'pan'
  | 'base_corridor' | 'base_workshop' | 'base_greenhouse' | 'base_tankroom' | 'base_moonpool'
  | 'inside_hab' | 'inside_corridor' | 'inside_workshop' | 'inside_greenhouse' | 'inside_tankroom' | 'inside_moonpool'
  | 'prop_console' | 'prop_bunk' | 'prop_hatch' | 'prop_jar' | 'prop_jar_empty' | 'linnea_full'
  | 'seabed_tile' | 'fg_ice_ridge'
  // Biome 4, the crystal caverns (Nov 29, 2026).
  | 'caverns_bg' | 'caverns_mid' | 'caverns_fg' | 'bellwing' | 'bellwing_glow' | 'shard' | 'song_crystal' | 'song_seal' | 'resonator'
  // Biome 5, the plume fields (Nov 29, 2026).
  | 'plumes_bg' | 'plumes_mid' | 'plumes_fg' | 'beacon'
  // The animals' loop (Nov 29, 2026): the vent creatures, the warm tank, heat plating and the products.
  | 'snail' | 'snail_glow' | 'eel' | 'eel_glow' | 'warmtank' | 'ray_plating' | 'scale' | 'lens' | 'oil' | 'pearl'
  // Phase 7, Europa's ending (Nov 29, 2026): the great song crystal and the finale's three paintings.
  | 'song_crystal_great' | 'finale_song' | 'finale_choir' | 'finale_linnea' | 'icon_lining' | 'icon_frame'
  // Articulated Floe Ray parts, Biome 5 plume vent chimney, and ice-ceiling base anchors (Dec 1, 2026).
  | 'floe_ray_body' | 'floe_ray_wing' | 'floe_ray_tail' | 'plume_vent'
  | 'ice_anchor_column' | 'ice_anchor_foot' | 'base_connector';
export type VoyageArtKey = 'dusk' | 'space' | 'moon' | 'ice';

export interface EuropaArt {
  europa: Partial<Record<EuropaArtKey, Texture>>;
  voyage: Partial<Record<VoyageArtKey, Texture>>;
  /** The voyage paintings as images, for the voyage scene's 2D canvas. */
  voyageImg: Partial<Record<VoyageArtKey, HTMLImageElement>>;
}

const europaFiles = import.meta.glob<string>('./europa/*.webp', { eager: true, import: 'default', query: '?url&no-inline' });
const voyageFiles = import.meta.glob<string>('./voyage/*.webp', { eager: true, import: 'default', query: '?url&no-inline' });

const byName = (files: Record<string, string>) =>
  Object.fromEntries(Object.entries(files).map(([path, url]) => [path.split('/').pop()!.replace(/\.webp$/, ''), url]));

let loading: Promise<EuropaArt> | null = null;
let loaded: EuropaArt | null = null;

/** Europa parts exported on white that need runtime 4-corner white cutout & tight crop (keeping pale ice/frost intact). */
const KEY_WHITE_EUROPA = new Set<string>([
  'floe_ray_body', 'floe_ray_wing', 'floe_ray_tail', 'plume_vent',
  'ice_anchor_column', 'ice_anchor_foot', 'base_connector',
]);

/**
 * Phones (Dec 2, 2026: memory). iPhone Safari closes a tab that holds too much decoded image data,
 * and Europa's paintings come on top of Earth's. On touch screens, paintings wider than this are
 * drawn down to it once (a screen-wide layer on a phone doesn't need more), and only the voyage's
 * images are kept as images (its 2D scene draws them); the rest live only as textures.
 */
const PHONE_MAX = 1280;
const phone = (): boolean =>
  typeof document !== 'undefined' && (document.body?.classList.contains('touch') || !!window.matchMedia?.('(pointer: coarse)').matches);

function fitTexture(im: HTMLImageElement, max: number): Texture {
  const w = im.naturalWidth;
  const h = im.naturalHeight;
  const k = max / Math.max(w, h);
  if (k >= 1) return Texture.from(im);
  const c = document.createElement('canvas');
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  stillContext(c)!.drawImage(im, 0, 0, c.width, c.height);
  return Texture.from(c);
}

async function loadAll<K extends string>(files: Record<string, string>, keepImages = true): Promise<{ tex: Partial<Record<K, Texture>>; img: Partial<Record<K, HTMLImageElement>> }> {
  const tex: Partial<Record<K, Texture>> = {};
  const img: Partial<Record<K, HTMLImageElement>> = {};
  const small = phone();
  await Promise.all(
    Object.entries(byName(files)).map(async ([name, url]) => {
      try {
        const im = await loadImage(url);
        if (keepImages || !small) img[name as K] = im;
        tex[name as K] = KEY_WHITE_EUROPA.has(name)
          ? keyOutWhiteAndCrop(im, true, 512, false)
          : small
            ? fitTexture(im, PHONE_MAX)
            : Texture.from(im);
      } catch {
        /* missing or broken: the code-drawn version stays */
      }
    }),
  );
  return { tex, img };
}

/** Start (or join) loading the Europa art. Safe to call many times. */
export function loadEuropaArt(): Promise<EuropaArt> {
  if (!loading) {
    loading = Promise.all([loadAll<EuropaArtKey>(europaFiles, false), loadAll<VoyageArtKey>(voyageFiles)]).then(([e, v]) => {
      loaded = { europa: e.tex, voyage: v.tex, voyageImg: v.img };
      return loaded;
    });
  }
  return loading;
}

/** A Europa painting's file URL (for the HTML console's icons). */
export function europaArtUrl(key: EuropaArtKey): string | undefined {
  return byName(europaFiles)[key];
}

/** The art, if it has finished loading. */
export function europaArt(): EuropaArt | null {
  return loaded;
}
