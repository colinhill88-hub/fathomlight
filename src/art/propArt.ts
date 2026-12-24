import { Texture } from 'pixi.js';
import type { DecorId } from '../game/state';
import { artAtBase, artNear, streamTexture } from './artStream';
import sizes from './cut/sizes.json';

/**
 * Painted 2D cutout textures for Kestrel, vehicles, base modules, wrecks,
 * interior consoles/trays, tank decor, and wreck combat machines (Colin, Nov 23, 2026).
 *
 * The paintings in `src/art/<group>/` are the masters. `scripts/prep-cutouts.mjs` cuts them
 * out ahead of time (the rules are in `src/dev/cutouts.ts`) into `src/art/cut/<group>/`,
 * which the game loads. Missing files or `?art=procedural` fall back cleanly to the code-drawn art.
 */
export type VehicleArtKey =
  | 'sub' | 'drone' | 'buoy' | 'buoy_anchor'
  | 'sub_hatch' | 'sub_cargo' | 'sub_floodlight' | 'sub_arm_upper' | 'sub_arm_fore' | 'sub_claw_jaw'
  | 'sub_booster' | 'sub_ballast' | 'sub_tractor' | 'sub_sonar_dome' | 'sub_habitat'
  | 'sub_drill_base' | 'sub_drill_bit' | 'sub_plating' | 'sub_choir_trim' | 'sub_prop'
  | 'drone_antenna' | 'drone_cradle' | 'drone_arm';
export type BaseArtKey =
  | 'dome' | 'dock' | 'bedroom' | 'lab' | 'workshop' | 'nursery' | 'turbine' | 'portal'
  | 'corridor' | 'junction' | 'storage' | 'thermal' | 'hatch' | 'farm' | 'signal'
  | 'filter' | 'feeder' | 'press' | 'sorter' | 'recomp' | 'crane' | 'lantern' | 'works'
  | 'turbine_rotor' | 'filter_rotor' | 'pier_column' | 'pier_foot' | 'pier_girder'
  | 'dock_pillar' | 'dock_annex' | 'dock_clamp';
export type FoeArtKey = 'tick' | 'drone' | 'keeper' | 'boss_speaker' | 'boss_shield' | 'boss_horn';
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
  | 'signal_dish' | 'recomp_chamber' | 'farm_trough' | 'filter_vat' | 'crane_cradle' | 'crane_gantry' | 'crane_trolley' | 'crane_hook' | 'petrel_frame' | 'petrel_shield' | 'petrel_air' | 'petrel_nav' | 'petrel_core' | 'cargo_case' | 'press_frame' | 'press_ram' | 'feeder_hopper' | 'feeder_mash'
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
  | 'plant_coral' | 'plant_grass' | 'plant_bladder' | 'plant_lumen' | 'sea_fan' | 'friend_home'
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
const cuts = import.meta.glob<string>('./cut/{kestrel,vehicles,base,wrecks,interior,decor,foes,pickups,bottom,landmarks,sky}/*.webp', { eager: true, import: 'default', query: '?url&no-inline' });
const cutSizes = sizes as unknown as Record<string, [number, number]>;

let activePropArt: PropArt = { collars: {}, kestrel: {}, vehicles: {}, base: {}, wrecks: {}, interior: {}, decor: {}, foes: {}, pickups: {}, bottom: {}, landmarks: {}, sky: {} };

/** Current loaded painted prop textures (empty when `?art=procedural` is active). */
export function getPropArt(): PropArt {
  return activePropArt;
}

/** The file address of a painted prop, for the HTML panels. */
export function propArtUrl(prefix: string, key: string): string | undefined {
  return cuts[`./cut/${prefix}/${key}.webp`];
}

function group<K extends string>(prefix: string, keys: readonly K[], near: boolean | ((key: K) => boolean)): Partial<Record<K, Texture>> {
  const out: Partial<Record<K, Texture>> = {};
  for (const key of keys) {
    const url = cuts[`./cut/${prefix}/${key}.webp`];
    const size = cutSizes[`${prefix}/${key}`];
    if (!url || !size) continue;
    out[key] = streamTexture(url, size[0], size[1], {
      near: typeof near === 'boolean' ? near : near(key),
      mipmaps: true,
      repeat: prefix === 'interior' && /^(wall|deck)_/.test(key),
    });
  }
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
  'corridor', 'junction', 'storage', 'thermal', 'hatch', 'farm', 'signal',
  'filter', 'feeder', 'press', 'sorter', 'recomp', 'crane', 'lantern', 'works',
  'turbine_rotor', 'filter_rotor', 'pier_column', 'pier_foot', 'pier_girder',
  'dock_pillar', 'dock_annex', 'dock_clamp',
];
const WRECK_KEYS: readonly WreckArtKey[] = ['fulmar', 'corvina', 'barge', 'trawler'];
const INTERIOR_KEYS: readonly InteriorArtKey[] = [
  'console_habitat', 'tray_collection', 'crate',
  'airlock', 'bunk', 'planner', 'galley',
  'lab_bench', 'workshop_bench', 'hatch_cradle', 'hatch_console',
  'signal_dish', 'recomp_chamber', 'farm_trough', 'filter_vat', 'crane_cradle', 'crane_gantry', 'crane_trolley', 'crane_hook', 'petrel_frame', 'petrel_shield', 'petrel_air', 'petrel_nav', 'petrel_core', 'cargo_case', 'press_frame', 'press_ram', 'feeder_hopper', 'feeder_mash',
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
const FOE_KEYS: readonly FoeArtKey[] = ['tick', 'drone', 'keeper', 'boss_speaker', 'boss_shield', 'boss_horn'];
const PICKUP_KEYS: readonly PickupArtKey[] = ['scrap', 'copper', 'quartz', 'fibre', 'resin', 'moss', 'brass', 'bloom', 'ore'];
const BOTTOM_KEYS: readonly BottomArtKey[] = ['lily', 'sponge', 'worm', 'star', 'pen'];
const LANDMARK_KEYS: readonly LandmarkArtKey[] = [
  'sled', 'beacon', 'lode', 'cache', 'winch', 'winch_wheel', 'mooring_buoy', 'relay_buoy', 'welder_crate', 'nursery_crate', 'probe',
  'shelf_shallows', 'shelf_kelp', 'shelf_trench', 'shelf_sanctum', 'ribbon_kelp',
  'petrel_platform', 'petrel_1', 'petrel_2', 'petrel_3', 'petrel_4', 'petrel_5',
  'plant_coral', 'plant_grass', 'plant_bladder', 'plant_lumen', 'sea_fan', 'friend_home',
  'whorl', 'nacre_vault', 'sanctum_plinth', 'sanctum_lift', 'sanctum_callstone', 'sanctum_ledge', 'trench_vent',
  'cleft_cargo_pod', 'cleft_spool_case', 'trench_relay_buoy', 'probe_recorder', 'fulmar_hatch_shut', 'fulmar_hatch_open', 'towcoil',
];
const SKY_KEYS: readonly SkyArtKey[] = ['sun', 'moon', 'ufo', 'gull_body', 'gull_wing'];

/** The exterior connections, already clear and sized to the grid. */
const COLLAR_SIZES: Record<CollarArtKey, [number, number]> = {
  join_h: [160, 336],
  join_v: [336, 160],
  cap_left: [179, 336],
  cap_right: [176, 336],
  cap_top: [336, 190],
  cap_bottom: [336, 186],
  build_h: [160, 336],
  build_v: [336, 160],
};

const TOOLS = new Set<KestrelArtKey>(['jar', 'lamp', 'harpoon', 'dart', 'flare', 'satchel', 'hose', 'resonator']);

/** Landmarks that stand far from the first waters, and how far along the world they are. */
function landmarkNear(key: LandmarkArtKey): boolean {
  if (/^(sanctum|petrel_[2-5]|nacre|trench|cleft|probe|fulmar|shelf_(trench|sanctum))/.test(key)) return artNear(26000, 34000);
  return true;
}

export function loadPropArt(): PropArt {
  const base = artAtBase();
  const collars: PropArt['collars'] = {};
  for (const [key, [w, h]] of Object.entries(COLLAR_SIZES) as [CollarArtKey, [number, number]][]) {
    const url = collarFiles[`./collars/${key}.webp`];
    if (url) collars[key] = streamTexture(url, w, h, { near: base, mipmaps: true });
  }
  activePropArt = {
    collars,
    // His 3D body comes with him (actors/kestrel3d.ts); the painted parts are for the seabed walk and his tools.
    kestrel: group('kestrel', KESTREL_KEYS, (key) => TOOLS.has(key)),
    vehicles: group('vehicles', VEHICLE_KEYS, true),
    pickups: group('pickups', PICKUP_KEYS, true),
    bottom: group('bottom', BOTTOM_KEYS, true),
    sky: group('sky', SKY_KEYS, true),
    landmarks: group('landmarks', LANDMARK_KEYS, landmarkNear),
    base: group('base', BASE_KEYS, base),
    // Indoors comes straight after: Kestrel always starts out in the water.
    interior: group('interior', INTERIOR_KEYS, false),
    decor: group('decor', DECOR_KEYS, base),
    wrecks: group('wrecks', WRECK_KEYS, artNear(19000, 34000)),
    foes: group('foes', FOE_KEYS, artNear(19000, 34000)),
  };
  return activePropArt;
}
