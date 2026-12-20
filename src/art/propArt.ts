import { Texture } from 'pixi.js';
import type { DecorId } from '../game/state';
import { keyOutWhiteAndCrop, loadImage } from './creatureArt';

/**
 * Painted 2D cutout textures for Kestrel, vehicles, base modules, wrecks,
 * interior consoles/trays, tank decor, and wreck combat machines (Colin, Nov 23, 2026).
 *
 * Uses the same 4-corner white-background flood-fill & tight crop as creatureArt.
 * Supports `.webp`, `.jpg`, and `.png`. Missing files or `?art=procedural` fall
 * back cleanly to the code-drawn art.
 */
export type VehicleArtKey =
  | 'sub' | 'drone' | 'buoy' | 'buoy_anchor'
  | 'sub_hatch' | 'sub_cargo' | 'sub_floodlight' | 'sub_arm_upper' | 'sub_arm_fore' | 'sub_claw_jaw'
  | 'sub_booster' | 'sub_ballast' | 'sub_tractor' | 'sub_sonar_dome' | 'sub_habitat'
  | 'sub_drill_base' | 'sub_drill_bit' | 'sub_plating' | 'sub_choir_trim' | 'sub_prop'
  | 'drone_antenna' | 'drone_cradle' | 'drone_arm';
export type BaseArtKey =
  | 'dome' | 'dock' | 'bedroom' | 'lab' | 'workshop' | 'nursery' | 'turbine' | 'portal'
  | 'corridor' | 'junction' | 'storage' | 'thermal' | 'hatch' | 'farm' | 'revive' | 'signal'
  | 'filter' | 'feeder' | 'press' | 'sorter' | 'recomp' | 'crane' | 'lantern' | 'works'
  | 'turbine_rotor' | 'filter_rotor' | 'pier_column' | 'pier_foot' | 'pier_girder'
  | 'dock_pillar' | 'dock_annex' | 'dock_clamp';
export type FoeArtKey = 'tick' | 'drone' | 'keeper';
export type KestrelArtKey =
  | 'head' | 'torso' | 'chest' | 'pelvis' | 'pack' | 'pack_single' | 'pack_quad'
  | 'upper_arm' | 'forearm' | 'forearm_sleeve' | 'hand'
  | 'thigh' | 'shin' | 'fin' | 'fin_walk' | 'boot' | 'fin_blade'
  | 'joint_shoulder' | 'joint_knee'
  | 'jar' | 'thruster' | 'thruster_mk2' | 'harpoon'
  | 'rivet' | 'rivet_bolt' | 'dart' | 'stun_dart' | 'flare' | 'resonator' | 'magboots' | 'satchel'
  | 'lamp' | 'hose';
export type WreckArtKey = 'fulmar' | 'corvina' | 'barge' | 'trawler';
export type InteriorArtKey =
  | 'console_habitat' | 'tray_collection' | 'crate'
  | 'airlock' | 'bunk' | 'planner' | 'galley'
  | 'lab_bench' | 'workshop_bench' | 'hatch_cradle' | 'hatch_console'
  | 'revive_pool' | 'signal_dish' | 'recomp_chamber' | 'farm_trough' | 'filter_vat' | 'crane_cradle' | 'crane_gantry' | 'crane_trolley' | 'crane_hook' | 'petrel_frame' | 'petrel_shield' | 'petrel_air' | 'petrel_nav' | 'petrel_core' | 'cargo_case' | 'press_frame' | 'press_ram' | 'feeder_hopper' | 'feeder_mash'
  | 'works_lathe' | 'works_model' | 'works_hoist'
  | 'wall_bulkhead' | 'deck_grate' | 'ladder_rung' | 'logbook'
  // Room walls and floors by kind of room (Nov 29, 2026); wall_bulkhead and deck_grate stay the default.
  | 'wall_living' | 'wall_passage' | 'wall_works' | 'wall_lab' | 'wall_stores' | 'wall_wet'
  | 'deck_wood' | 'deck_plate' | 'deck_wet'
  // Wreck interior fixtures & finds (Dec 1, 2026).
  | 'wreck_anchor_ring' | 'wreck_vent' | 'wreck_call_panel' | 'wreck_breaker' | 'wreck_desk' | 'wreck_salvage_crate'
  | 'wreck_terminal' | 'wreck_plans_tube' | 'wreck_pattern_spool' | 'wreck_lamp'
  | 'engine_door' | 'engine_wall_lamp' | 'engine_keeper_console';
export type PickupArtKey = 'scrap' | 'copper' | 'quartz' | 'fibre' | 'resin' | 'moss' | 'brass' | 'bloom' | 'ore';
export type BottomArtKey = 'lily' | 'sponge' | 'worm' | 'star' | 'pen';
export type SkyArtKey = 'sun' | 'moon' | 'ufo' | 'gull_body' | 'gull_wing';
export type LandmarkArtKey = 'sled' | 'beacon' | 'lode' | 'cache' | 'winch' | 'winch_wheel' | 'mooring_buoy' | 'relay_buoy' | 'welder_crate' | 'nursery_crate' | 'probe' | 'shelf_shallows' | 'shelf_kelp' | 'shelf_trench' | 'shelf_sanctum' | 'ribbon_kelp'
  | 'petrel_platform' | 'petrel_1' | 'petrel_2' | 'petrel_3' | 'petrel_4' | 'petrel_5'
  | 'plant_coral' | 'plant_grass' | 'plant_bladder' | 'plant_lumen' | 'sea_fan'
  | 'whorl' | 'nacre_vault' | 'sanctum_plinth' | 'sanctum_lift' | 'sanctum_callstone' | 'sanctum_ledge' | 'trench_vent'
  | 'cleft_cargo_pod' | 'cleft_spool_case' | 'trench_relay_buoy' | 'probe_recorder' | 'fulmar_hatch_shut' | 'fulmar_hatch_open' | 'towcoil';

/** A5-02c: the painted exterior connections (art/collars). Their canvases are registered to the grid, so they load uncropped. */
export type CollarArtKey =
  | 'join_h' | 'join_v' | 'cap_left' | 'cap_right' | 'cap_top' | 'cap_bottom' | 'build_h' | 'build_v';

export interface PropArt {
  collars: Partial<Record<CollarArtKey, Texture>>;
  kestrel: Partial<Record<KestrelArtKey, Texture>>;
  vehicles: Partial<Record<VehicleArtKey, Texture>>;
  base: Partial<Record<BaseArtKey, Texture>>;
  wrecks: Partial<Record<WreckArtKey, Texture>>;
  interior: Partial<Record<InteriorArtKey, Texture>>;
  decor: Partial<Record<DecorId, Texture>>;
  foes: Partial<Record<FoeArtKey, Texture>>;
  pickups: Partial<Record<PickupArtKey, Texture>>;
  bottom: Partial<Record<BottomArtKey, Texture>>;
  landmarks: Partial<Record<LandmarkArtKey, Texture>>;
  sky: Partial<Record<SkyArtKey, Texture>>;
}

const collarFiles = import.meta.glob<string>('./collars/*.webp', { eager: true, import: 'default', query: '?url&no-inline' });
const kestrelFiles = import.meta.glob<string>('./kestrel/*.{webp,jpg,png}', { eager: true, import: 'default', query: '?url&no-inline' });
const vehicleFiles = import.meta.glob<string>('./vehicles/*.{webp,jpg,png}', { eager: true, import: 'default', query: '?url&no-inline' });
const baseFiles = import.meta.glob<string>('./base/*.{webp,jpg,png}', { eager: true, import: 'default', query: '?url&no-inline' });
const wreckFiles = import.meta.glob<string>('./wrecks/*.{webp,jpg,png}', { eager: true, import: 'default', query: '?url&no-inline' });
const interiorFiles = import.meta.glob<string>('./interior/*.{webp,jpg,png}', { eager: true, import: 'default', query: '?url&no-inline' });
const decorFiles = import.meta.glob<string>('./decor/*.{webp,jpg,png}', { eager: true, import: 'default', query: '?url&no-inline' });
const foeFiles = import.meta.glob<string>('./foes/*.{webp,jpg,png}', { eager: true, import: 'default', query: '?url&no-inline' });
const pickupFiles = import.meta.glob<string>('./pickups/*.{webp,jpg,png}', { eager: true, import: 'default', query: '?url&no-inline' });
const bottomFiles = import.meta.glob<string>('./bottom/*.{webp,jpg,png}', { eager: true, import: 'default', query: '?url&no-inline' });
const landmarkFiles = import.meta.glob<string>('./landmarks/*.{webp,jpg,png}', { eager: true, import: 'default', query: '?url&no-inline' });
const skyFiles = import.meta.glob<string>('./sky/*.{webp,jpg,png}', { eager: true, import: 'default', query: '?url&no-inline' });

let activePropArt: PropArt = { collars: {}, kestrel: {}, vehicles: {}, base: {}, wrecks: {}, interior: {}, decor: {}, foes: {}, pickups: {}, bottom: {}, landmarks: {}, sky: {} };

/** Current loaded painted prop textures (empty when `?art=procedural` is active). */
export function getPropArt(): PropArt {
  return activePropArt;
}

function findUrl(globMap: Record<string, string>, prefix: string, key: string): string | undefined {
  return globMap[`./${prefix}/${key}.webp`] ?? globMap[`./${prefix}/${key}.jpg`] ?? globMap[`./${prefix}/${key}.png`];
}

/**
 * Art whose pale areas are paint, not background: the cut-out must not treat enclosed white
 * there as holes (it punched dark gashes in the pale sanctum and shallows shelves, panes out of
 * the revive dome, a hole in the jar and specks in the lantern's nacre ring; art audit, Nov 28, 2026).
 */
const KEEP_PALE = new Set([
  'kestrel/head', 'kestrel/jar', 'landmarks/shelf_sanctum', 'landmarks/shelf_shallows', 'base/revive',
  'vehicles/sub_choir_trim', 'sky/sun', 'sky/moon', 'sky/gull_body', 'sky/gull_wing',
  'landmarks/whorl', 'landmarks/sanctum_plinth', 'landmarks/sanctum_lift', 'landmarks/sanctum_callstone', 'landmarks/sanctum_ledge', 'interior/wreck_plans_tube',
]);
/** Only large pockets are background here (the lantern's open centre, not the specks in its nacre; the filter vat's frame, not a pale patch in its glass). */
const BIG_POCKETS_ONLY: Record<string, number> = { 'base/lantern': 400, 'interior/filter_vat': 4000, 'landmarks/nacre_vault': 600, 'interior/wreck_anchor_ring': 300, 'landmarks/fulmar_hatch_open': 300 };

async function loadGroup<K extends string>(
  globMap: Record<string, string>,
  prefix: string,
  keys: readonly K[],
  maxDim: number,
  _mipmaps: boolean,
): Promise<Partial<Record<K, Texture>>> {
  const entries = await Promise.all(
    keys.map(async (key) => {
      const url = findUrl(globMap, prefix, key);
      if (!url) return null;
      try {
        const img = await loadImage(url);
        if (prefix === 'interior' && (key.startsWith('wall_') || key.startsWith('deck_'))) {
          const tmp = document.createElement('canvas');
          // The room walls are seen big, one copy per cell: they keep more detail than the props.
          const lim = key.startsWith('wall_') && key !== 'wall_bulkhead' ? 1024 : maxDim;
          const sc = Math.min(1, lim / Math.max(img.naturalWidth, img.naturalHeight));
          const tw = Math.max(1, Math.round(img.naturalWidth * sc));
          const th = Math.max(1, Math.round(img.naturalHeight * sc));
          tmp.width = tw;
          tmp.height = th;
          const tctx = tmp.getContext('2d')!;
          tctx.drawImage(img, 0, 0, tw, th);
          let y0 = 0;
          let y1 = th - 1;
          if (key.startsWith('deck_')) {
            // Trim any pure-white top/bottom margins from horizontal deck strips so they tile cleanly.
            const px = tctx.getImageData(0, 0, tw, th).data;
            const rowIsWhite = (y: number): boolean => {
              let whiteCount = 0;
              for (let x = 0; x < tw; x++) {
                const o = (y * tw + x) * 4;
                if (px[o] >= 242 && px[o + 1] >= 242 && px[o + 2] >= 242) whiteCount++;
              }
              return whiteCount >= tw * 0.85;
            };
            while (y0 < y1 && rowIsWhite(y0)) y0++;
            while (y1 > y0 && rowIsWhite(y1)) y1--;
          }
          const ch = Math.max(1, y1 - y0 + 1);
          const canvas = document.createElement('canvas');
          canvas.width = tw;
          canvas.height = ch;
          canvas.getContext('2d')!.drawImage(tmp, 0, y0, tw, ch, 0, 0, tw, ch);
          const tex = Texture.from({ resource: canvas, autoGenerateMipmaps: true });
          tex.source.style.addressMode = 'repeat';
          return [key, tex] as const;
        }
        const id = `${prefix}/${key}`;
        const stripHoles = KEEP_PALE.has(id) ? false : (BIG_POCKETS_ONLY[id] ?? true);
        return [key, keyOutWhiteAndCrop(img, true, maxDim, stripHoles)] as const;
      } catch {
        return null;
      }
    }),
  );
  const out: Partial<Record<K, Texture>> = {};
  for (const e of entries) if (e) out[e[0]] = e[1];
  return out;
}

const KESTREL_KEYS: readonly KestrelArtKey[] = [
  'head', 'torso', 'chest', 'pelvis', 'pack', 'pack_single', 'pack_quad',
  'upper_arm', 'forearm', 'forearm_sleeve', 'hand',
  'thigh', 'shin', 'fin', 'fin_walk', 'boot', 'fin_blade',
  'joint_shoulder', 'joint_knee',
  'jar', 'thruster', 'thruster_mk2', 'harpoon',
  'rivet', 'rivet_bolt', 'dart', 'stun_dart', 'flare', 'resonator', 'magboots', 'satchel',
  'lamp', 'hose',
];
const VEHICLE_KEYS: readonly VehicleArtKey[] = [
  'sub', 'drone', 'buoy', 'buoy_anchor',
  'sub_hatch', 'sub_cargo', 'sub_floodlight', 'sub_arm_upper', 'sub_arm_fore', 'sub_claw_jaw',
  'sub_booster', 'sub_ballast', 'sub_tractor', 'sub_sonar_dome', 'sub_habitat',
  'sub_drill_base', 'sub_drill_bit', 'sub_plating', 'sub_choir_trim', 'sub_prop',
  'drone_antenna', 'drone_cradle', 'drone_arm',
];
const BASE_KEYS: readonly BaseArtKey[] = [
  'dome', 'dock', 'bedroom', 'lab', 'workshop', 'nursery', 'turbine', 'portal',
  'corridor', 'junction', 'storage', 'thermal', 'hatch', 'farm', 'revive', 'signal',
  'filter', 'feeder', 'press', 'sorter', 'recomp', 'crane', 'lantern', 'works',
  'turbine_rotor', 'filter_rotor', 'pier_column', 'pier_foot', 'pier_girder',
  'dock_pillar', 'dock_annex', 'dock_clamp',
];
const WRECK_KEYS: readonly WreckArtKey[] = ['fulmar', 'corvina', 'barge', 'trawler'];
const INTERIOR_KEYS: readonly InteriorArtKey[] = [
  'console_habitat', 'tray_collection', 'crate',
  'airlock', 'bunk', 'planner', 'galley',
  'lab_bench', 'workshop_bench', 'hatch_cradle', 'hatch_console',
  'revive_pool', 'signal_dish', 'recomp_chamber', 'farm_trough', 'filter_vat', 'crane_cradle', 'crane_gantry', 'crane_trolley', 'crane_hook', 'petrel_frame', 'petrel_shield', 'petrel_air', 'petrel_nav', 'petrel_core', 'cargo_case', 'press_frame', 'press_ram', 'feeder_hopper', 'feeder_mash',
  'wall_bulkhead', 'deck_grate', 'ladder_rung', 'logbook',
  'wall_living', 'wall_passage', 'wall_works', 'wall_lab', 'wall_stores', 'wall_wet',
  'deck_wood', 'deck_plate', 'deck_wet',
  'works_lathe', 'works_model', 'works_hoist',
  'wreck_anchor_ring', 'wreck_vent', 'wreck_call_panel', 'wreck_breaker', 'wreck_desk', 'wreck_salvage_crate',
  'wreck_terminal', 'wreck_plans_tube', 'wreck_pattern_spool', 'wreck_lamp',
  'engine_door', 'engine_wall_lamp', 'engine_keeper_console',
];
const DECOR_KEYS: readonly DecorId[] = [
  'arch', 'amphora', 'helmet', 'chest', 'driftwood', 'clam', 'lantern', 'wheel',
  'cairn', 'floats', 'anchor', 'bell', 'coralarch', 'astrolabe', 'belljar', 'kelplantern',
];
const FOE_KEYS: readonly FoeArtKey[] = ['tick', 'drone', 'keeper'];
const PICKUP_KEYS: readonly PickupArtKey[] = ['scrap', 'copper', 'quartz', 'fibre', 'resin', 'moss', 'brass', 'bloom', 'ore'];
const BOTTOM_KEYS: readonly BottomArtKey[] = ['lily', 'sponge', 'worm', 'star', 'pen'];
const LANDMARK_KEYS: readonly LandmarkArtKey[] = [
  'sled', 'beacon', 'lode', 'cache', 'winch', 'winch_wheel', 'mooring_buoy', 'relay_buoy', 'welder_crate', 'nursery_crate', 'probe',
  'shelf_shallows', 'shelf_kelp', 'shelf_trench', 'shelf_sanctum', 'ribbon_kelp',
  'petrel_platform', 'petrel_1', 'petrel_2', 'petrel_3', 'petrel_4', 'petrel_5',
  'plant_coral', 'plant_grass', 'plant_bladder', 'plant_lumen', 'sea_fan',
  'whorl', 'nacre_vault', 'sanctum_plinth', 'sanctum_lift', 'sanctum_callstone', 'sanctum_ledge', 'trench_vent',
  'cleft_cargo_pod', 'cleft_spool_case', 'trench_relay_buoy', 'probe_recorder', 'fulmar_hatch_shut', 'fulmar_hatch_open', 'towcoil',
];
const SKY_KEYS: readonly SkyArtKey[] = ['sun', 'moon', 'ufo', 'gull_body', 'gull_wing'];

/** Already transparent and sized to the grid: no white keying, no crop. */
async function loadCollars(): Promise<PropArt['collars']> {
  const out: PropArt['collars'] = {};
  await Promise.all(Object.entries(collarFiles).map(async ([path, url]) => {
    try {
      const key = path.slice(path.lastIndexOf('/') + 1, -'.webp'.length) as CollarArtKey;
      out[key] = Texture.from({ resource: await loadImage(url), autoGenerateMipmaps: true });
    } catch {
      // The code-drawn collar stays.
    }
  }));
  return out;
}

export async function loadPropArt(mipmaps = false): Promise<PropArt> {
  const [kestrel, vehicles, base, wrecks, interior, decor, foes, pickups, bottom, landmarks, sky, collars] = await Promise.all([
    loadGroup(kestrelFiles, 'kestrel', KESTREL_KEYS, 320, mipmaps),
    loadGroup(vehicleFiles, 'vehicles', VEHICLE_KEYS, 384, mipmaps),
    loadGroup(baseFiles, 'base', BASE_KEYS, 512, mipmaps),
    loadGroup(wreckFiles, 'wrecks', WRECK_KEYS, 960, mipmaps),
    loadGroup(interiorFiles, 'interior', INTERIOR_KEYS, 384, mipmaps),
    loadGroup(decorFiles, 'decor', DECOR_KEYS, 220, mipmaps),
    loadGroup(foeFiles, 'foes', FOE_KEYS, 320, mipmaps),
    loadGroup(pickupFiles, 'pickups', PICKUP_KEYS, 180, mipmaps),
    loadGroup(bottomFiles, 'bottom', BOTTOM_KEYS, 200, mipmaps),
    loadGroup(landmarkFiles, 'landmarks', LANDMARK_KEYS, 512, mipmaps),
    loadGroup(skyFiles, 'sky', SKY_KEYS, 384, mipmaps),
    loadCollars(),
  ]);
  activePropArt = { collars, kestrel, vehicles, base, wrecks, interior, decor, foes, pickups, bottom, landmarks, sky };
  return activePropArt;
}
