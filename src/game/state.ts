import { cleanTraits, type Traits } from './traits';
import { cleanHelpers, type Helper } from './helpers';
import { cleanBottles, type BottleData } from './bottleCode';
import { fitSea, type SeaData } from './sea';
import { fitHill, type HillData } from './hill';
/**
 * Everything about the player's progress that needs to survive closing the
 * app, plus automatic saving to the device (localStorage).
 *
 * Saving is automatic: every few seconds while playing, straight after
 * anything important (a scan, a pickup, blacking out), and when the app is
 * sent to the background. Moving a save between devices (a save code) is
 * planned for milestone 11.
 */

export type MaterialId = 'scrap' | 'copper' | 'quartz' | 'fibre' | 'plate' | 'resin' | 'moss' | 'brass' | 'bloom' | 'ore' | 'glass' | 'weave';
/** Materials found on the reef. Hull plating, lens glass and living weave are only made by a press. */
export type ReefMaterial = Exclude<MaterialId, 'plate' | 'glass' | 'weave'>;

/** kg: how heavy one piece is in the dive bag (milestone 3 follow-up, Colin's idea). */
export const MATERIALS: Record<MaterialId, { name: string; plural: string; blurb: string; kg: number }> = {
  scrap: { name: 'Scrap metal', plural: 'Scrap metal', blurb: 'Rusted plate and fittings from old wreckage. Base frames and hulls.', kg: 2.5 },
  copper: { name: 'Copper nodule', plural: 'Copper nodules', blurb: 'Green-crusted lumps half buried in sand. Wiring and turbines.', kg: 3 },
  quartz: { name: 'Quartz', plural: 'Quartz', blurb: 'Clear crystal that grows on reef rock. Dome glass.', kg: 1.5 },
  fibre: { name: 'Kelp fibre', plural: 'Kelp fibre', blurb: 'Tough golden strands from kelp holdfasts. Seals and filters.', kg: 0.5 },
  plate: {
    name: 'Hull plating',
    plural: 'Hull plating',
    blurb: 'Scrap and copper pressed into riveted plate by a plate press. For the submersible, CB-2 conveyors and FL-2 pipes.',
    kg: 4,
  },
  // Milestone 7: the kelp forest's own materials.
  resin: {
    name: 'Holdfast resin',
    plural: 'Holdfast resin',
    blurb: 'Amber resin that oozes from the root-like holdfasts of the giant kelp. Seals and planters; kelp forest base pieces.',
    kg: 1,
  },
  moss: {
    name: 'Lumen moss',
    plural: 'Lumen moss',
    blurb: 'Soft moss that glows a warm yellow-green on shaded kelp forest rock. Lamps and tank plants; kelp forest base pieces.',
    kg: 0.5,
  },
  // Milestone 8: the wreck shelf's own material.
  brass: {
    name: 'Brass fitting',
    plural: 'Brass fittings',
    blurb: 'Heavy valves, portholes and fittings unbolted from wrecks on the shelf. Green with age, bright underneath. Wreck shelf base pieces and pressure gear.',
    kg: 3,
  },
  // Milestone 9: the rare glowing bloom.
  bloom: {
    name: 'Glowing bloom',
    plural: 'Glowing blooms',
    blurb: 'A soft flower of light that grows only where no lamp has ever shone. The Petrel needs them.',
    kg: 0.3,
  },
  // Milestone 10: the trench's own material.
  ore: {
    name: 'Vent ore',
    plural: 'Vent ore',
    blurb: 'Dark, metal-rich crust chipped from the mineral chimneys of the trench vents, still warm. Pressure gear, KS-1\'s deep shell and the Signal array.',
    kg: 3.5,
  },
  // P27a: the press's two later recipes, for the Petrel.
  glass: {
    name: 'Lens glass',
    plural: 'Lens glass',
    blurb: 'Glowfin quartz pressed clear in a kiln-eel brass rim. For the Petrel’s navigation lenses and core.',
    kg: 2,
  },
  weave: {
    name: 'Living weave',
    plural: 'Living weave',
    blurb: 'Puffcap fibre pressed with lantern-shrimp moss that goes on growing. For the Petrel’s life support and core.',
    kg: 1,
  },
};
export const MATERIAL_ORDER: MaterialId[] = ['scrap', 'copper', 'quartz', 'fibre', 'plate', 'resin', 'moss', 'brass', 'bloom', 'ore', 'glass', 'weave'];

/** Oxygen, in seconds of breathing, for the starting tank and for each tank upgrade. */
export const BASE_OXYGEN = 90;
export const TANK_BONUS = 20;
/** Beyond Earth: the Petrel's life-support stage gives a spare air cartridge (src/game/petrel.ts). */
export const PETREL_AIR = 20;
export const TOTAL_AIR_TANKS = 5;
/**
 * Collected materials grow back after this much play time. Play time keeps
 * counting through blackouts and is saved, so neither dying nor closing the
 * app makes anything grow back sooner.
 */
export const REGROW_SECONDS = 10 * 60;
/**
 * Scrap grows back faster (Colin, after milestone 7b: waiting for scrap made the
 * fresh-save road to the Lab and Workshop slow).
 */
export const REGROW_BY_KIND: Partial<Record<MaterialId, number>> = { scrap: 6 * 60, resin: 20 * 60 };
export function regrowSeconds(kind: string): number {
  return REGROW_BY_KIND[kind as MaterialId] ?? REGROW_SECONDS;
}

/**
 * The dive bag (milestone 3 follow-up). Every material has a weight. Up to
 * the rated load the bag is comfortable; past it the diver is clearly slowed.
 * At the full load nothing more fits until something is unloaded at a
 * storage pod. The penalty grows smoothly and never drowns anyone: in the
 * shallows it only makes a trip slower and thirstier.
 *
 * Later gear raises these limits: a lift bag, a buoyancy vest, the drone
 * carrying loads and the sub's cargo bay (milestone 6). They all plug in
 * through bagLimits().
 */
export const BAG_RATED_KG = 15;
export const BAG_MAX_KG = 24;

export function bagWeight(bag: Record<MaterialId, number>): number {
  return MATERIAL_ORDER.reduce((a, k) => a + bag[k] * MATERIALS[k].kg, 0);
}

/** Europa's materials' weights (Colin, Nov 28, 2026: carried in the dive bag like Earth's). */
export const EUROPA_KG = { rime: 1, brine: 2, frond: 0.5, shard: 0.5 } as const;
/** Europa materials in the dive bag, in kg. */
export function europaCarryKg(d: SaveData): number {
  const b = d.europa?.bag;
  return b ? b.rime * EUROPA_KG.rime + b.brine * EUROPA_KG.brine + b.frond * EUROPA_KG.frond + (b.shard ?? 0) * EUROPA_KG.shard : 0;
}
/** Everything in the dive bag, Earth's and Europa's. */
export function carriedKg(d: SaveData): number {
  return bagWeight(d.bag) + europaCarryKg(d);
}
/** The floe ray's saddle pouch, while riding: room for more. */
export const RAY_POUCH = { rated: 8, max: 10 };
/** The grown pack ray (europa.ts RAY_PACK), here so the bag's limits need no import from europa.ts. */
export const RAY_PACK_KG = { rated: 10, max: 12 };

/**
 * How much the diver can carry. Milestone 6: aboard the submersible with a
 * cargo bay fitted, the bay takes the load, so both limits rise by a lot
 * (see CARGO_BAY_KG in src/game/sub.ts). On leaving the sub, whatever the
 * diver cannot carry stays in the bay's hold.
 */
export function bagLimits(d: SaveData): { rated: number; max: number } {
  const bay = d.sub && d.sub.aboard && d.sub.modules.includes('cargo') ? CARGO_BAY : null;
  const r = d.europa?.here ? d.europa.ray : undefined;
  const pouch = r?.riding && r.gear.includes('saddle') ? RAY_POUCH : null;
  // Phase 2: a grown pack ray follows Kestrel about Europa and carries some of the load.
  const pack = r?.calf?.stage === 'grown' ? RAY_PACK_KG : null;
  // Phase 6: the song-shard bag frame (+4 kg), made on Earth from Europa's goods.
  const frame = d.europa?.home?.made.includes('frame') ? 4 : 0;
  return {
    rated: BAG_RATED_KG + (bay?.rated ?? 0) + (pouch?.rated ?? 0) + (pack?.rated ?? 0) + frame,
    max: BAG_MAX_KG + (bay?.max ?? 0) + (pouch?.max ?? 0) + (pack?.max ?? 0) + frame,
  };
}
/** Extra kg the sub's cargo bay adds to the rated and full load while aboard. */
export const CARGO_BAY = { rated: 36, max: 40 };

/** The diver's own limits, without the sub. */
export function diverLimits(): { rated: number; max: number } {
  return { rated: BAG_RATED_KG, max: BAG_MAX_KG };
}

/** 0 = empty, 1 = at the rated load, up to max/rated when full. */
export function bagLoad(d: SaveData): number {
  return carriedKg(d) / bagLimits(d).rated;
}

/** Could one more of this material go in the bag? */
export function bagHasRoom(d: SaveData, kind: MaterialId): boolean {
  return carriedKg(d) + MATERIALS[kind].kg <= bagLimits(d).max + 1e-6;
}

/**
 * The build drone (milestone 3 follow-up). It starts stranded in the survey
 * sled wreck and must be repaired before anything can be built.
 */
export const DRONE_REPAIR_COST: Partial<Record<MaterialId, number>> = { scrap: 2, copper: 1, fibre: 1 };
/** How fast the drone welds (1 = normal). Upgrades later: a faster torch, or a second drone. */
export function droneWeldRate(d: SaveData): number {
  // Milestone 7 part 2: the DR-2 welder upgrade welds twice as fast.
  if (d.gear.includes('welder')) return 2;
  return 1;
}

export interface DroppedBag {
  x: number;
  y: number;
  items: Partial<Record<MaterialId, number>>;
  /** Europa's own materials, in a bag dropped there (save.europa.dropped). */
  eu?: Partial<Record<keyof typeof EUROPA_KG, number>>;
}

/** Creatures you can keep (milestone 4). Rules are in src/game/creatures.ts. */
export type SpeciesId = 'glowfin' | 'puffcap' | 'ray' | 'crab' | 'shrimp' | 'snail' | 'eel' | 'horse';
export type PlantId = 'coral' | 'kelp' | 'grass' | 'bladder' | 'lumen';

/** One creature living in a creature tank. Every need is 0..1 (1 is best). */
export interface CreatureData {
  id: number;
  species: SpeciesId;
  /** The creature tank (base piece id) it lives in. */
  tank: number;
  stage: 'egg' | 'young' | 'grown';
  /** Egg: 0..1 towards hatching. Young: 0..1 towards grown. */
  growth: number;
  fed: number;
  comfort: number;
  /** Only in saves from before creatures got sleepy instead of sick. Nothing reads it. */
  sickness?: number;
  /** 0..1 towards the next material it makes, once grown and happy. */
  make: number;
  /** Milestone 9: colour, glow pattern and radiance (src/game/traits.ts). Missing on old saves: fixed by its id. */
  traits?: Traits;
  /** Colin (after Session B): the tank an egg was laid in, so its young can swim home there. */
  from?: number;
  /** Phase 20: a name the player chose (or kept) at hatching. Missing: the name derived from its id (creatureName). */
  name?: string;
  /** Phase 20: its parents' names, set when the egg is laid. */
  parents?: [string, string];
  /** It came in a friend's bottle (src/game/bottle.ts). */
  friend?: boolean;
  /** Phase 21: 0..1, how well it knows Kestrel (permanent trust from hand-feeding and play). */
  bond?: number;
  /** Phase 21: play time of its last hand feed (a treat can be given about once a minute). */
  handFedAt?: number;
  /** Tank refinement (Nov 29, 2026): play time it last greeted Kestrel, and last took a special treat. */
  playedAt?: number;
  treatAt?: number;
  /** P26b: it shared a tank before dislikes came back, so its tank-mates don't bother it. */
  easy?: boolean;
  /** P27a: 0..1 towards its next fine piece (src/game/fine.ts). */
  fine?: number;
}

/** What is in the specimen jar the diver carries (one creature or one egg clutch). */
export interface JarData {
  species: SpeciesId;
  stage: 'egg' | 'young' | 'grown';
  /** Set when it was taken out of a tank: it keeps its needs and growth when put back. */
  keep?: CreatureData;
  /** Milestone 9: a creature from the Hatchery carries its traits. */
  traits?: Traits;
}

/** Per creature tank: water quality (0..1) and the plant growing in it. */
export interface TankData {
  water: number;
  plant: PlantId | null;
  /** Milestone 7 part 2: a Grand tank's second planter. */
  plant2?: PlantId | null;
  /** Litres of feed mash waiting in the tank's feed trough (milestone 5). */
  mash?: number;
  /**
   * Milestone 5 part 2: what its creatures made, waiting in the tank's output
   * tray for a conveyor (or the diver) to take it away.
   */
  out?: Partial<Record<MaterialId, number>>;
  /** Milestone 9: 0..1 towards the next egg, per species with a happy grown pair here. */
  breed?: Partial<Record<SpeciesId, number>>;
  /** Phase 21 (room for more creatures): 1 = extended by a TX-1 kit, 2 = a Grand tank refitted as the display aquarium. Missing: 0. */
  level?: number;
  /** Phase 20: aquarium decorations placed in this tank (src/game/collection.ts). */
  decor?: DecorId[];
  /** Grand Sanctuary Tank (Colin, Nov 25, 2026): all biome plants grown in the unified tank. */
  sanctuaryPlants?: PlantId[];
  /** Grand Sanctuary Tank: freely positioned painted decorations (normalised 0..1 coords). */
  sanctuaryDecor?: { id: DecorId; x: number; y: number; flip?: boolean }[];
  /** playSeconds until the tonic from shimmer spores wears off (faster breeding, better rare odds). */
  tonicUntil?: number;
  /** Remaining legacy water-quality bonus, if any. */
  sparkleUntil?: number;
  glassSoil?: number;
  aquascape?: 'lagoon' | 'canopy';
  /** Tank refinement 2 (Nov 29, 2026): pairs chosen with Pair & Breed, by species. They court, and lay on the breeding timer. */
  pairs?: Partial<Record<SpeciesId, [number, number]>>;
}

/** Phase 20: tank decorations, earned from the book and from Linnea. */
export type DecorId =
  | 'arch' | 'amphora' | 'helmet' | 'chest' | 'driftwood' | 'clam' | 'lantern' | 'wheel'
  | 'anchor' | 'coralarch' | 'astrolabe' | 'floats' | 'bell' | 'belljar' | 'cairn' | 'kelplantern';
/** Crew Quarters (BR-1) keepsakes, each earned by the deed it remembers (keepsakes.ts). */
export type RoomDecorId =
  | 'beacon_lamp'
  | 'mini_anchor'
  | 'mini_sled'
  | 'mini_corvina'
  | 'mini_fulmar'
  | 'mini_sub'
  | 'mini_buoy'
  | 'fig_tick'
  | 'fig_drone'
  | 'fig_keeper'
  | 'fig_spider'
  | 'eu_hab'
  | 'eu_ray'
  | 'eu_crystal'
  | 'eu_beacon'
  | 'eu_kin';

/** What one of Linnea's orders gives (orders.ts). */
export type OrderReward =
  | { kind: 'song' }
  | { kind: 'whorl' }
  | { kind: 'egg'; species: SpeciesId; colour: number; pattern: number; radiant?: boolean }
  | { kind: 'decor'; decor: DecorId }
  | { kind: 'parcel'; material: MaterialId; count: number };

export interface Order {
  id: number;
  /** One or two materials, and how many of each. */
  wants: Partial<Record<MaterialId, number>>;
  reward: OrderReward;
  /** Why she asks, in her words. */
  line: string;
}

export interface OrdersData {
  offer: Order[];
  /** The id of the one Kestrel took. */
  taken?: number;
  /** What has been handed over for it. */
  tray?: Partial<Record<MaterialId, number>>;
  done: number;
  nextId: number;
  /** playSeconds until her song ends (creatures make things faster). */
  songUntil?: number;
  /** The pair she last told Kestrel about. */
  told?: number;
}

/** Phase 20: one kind (species, colour, pattern) in the collection book. */
export interface BookEntry {
  /** Where the first one came from. */
  src: 'wild' | 'bred' | 'friend';
  /** Its generation (1 = wild-born). */
  gen: number;
  /** A radiant one of this kind has been raised (the gold frame). */
  radiant?: boolean;
  /** Play time it was first raised. */
  t: number;
}

/** Phase 21: a creature Linnea would love to see (no time limit). */
export interface CreatureRequest {
  id: number;
  species: SpeciesId;
  colour?: number;
  pattern?: number;
  radiant?: boolean;
  reward: { kind: 'egg'; species: SpeciesId; colour: number; pattern: number; radiant?: boolean } | { kind: 'decor'; decor: DecorId } | { kind: 'display' };
}

/** A conveyor or feed pipe between two base pieces (milestone 5; rules in src/game/factory.ts). */
export interface SavedLine {
  id: number;
  kind: 'belt' | 'pipe';
  from: number;
  to: number;
  /** Line tier: 1 = CB-1 / FL-1, 2 = CB-2 / FL-2 (milestone 5 part 2). Missing means 1. */
  tier?: number;
}

/**
 * What a machine holds (milestone 5): an auto feeder's hopper, mash tank and
 * press progress; a plate press's scrap and copper hoppers, finished plates
 * and stroke progress (part 2).
 */
export interface MachineData {
  fibre: number;
  mash: number;
  press: number;
  scrap?: number;
  copper?: number;
  plate?: number;
  /**
   * Milestone 9, the Kelp farm: what it grows ('fibre', 'resin' or a plant's id). Its fibre tray uses `fibre`,
   * its resin tray `resin` (after milestone 12), its progress `press`.
   */
  beds?: ({ crop: 'fibre' | 'resin' | 'oxygen' | PlantId; progress: number } | null)[];
  grow?: 'fibre' | 'resin' | PlantId;
  resin?: number;
  /** P27a: what a press makes. Missing: hull plating. Its hoppers and rack use the material's own name. */
  makes?: 'glass' | 'weave';
  quartz?: number;
  brass?: number;
  moss?: number;
  glass?: number;
  weave?: number;
}

/** Modules that fit the submersible's slots (milestone 6; rules in src/game/sub.ts). */
/** After milestone 12: six more modules (afterburner, sonar dome, tractor beam, ballast pod, habitat pod, drill nose). */
export type SubModule = 'cargo' | 'lights' | 'grabber' | 'booster' | 'sdome' | 'tractor' | 'ballast' | 'habitat' | 'drill';

/** The submersible KS-1 (milestone 6). There is one; it is built at a Moon pool dock. */
export interface SubData {
  /** A frame while the build drone welds it at its dock, then built. */
  stage: 'frame' | 'built';
  /** 0..1 on the section KD-1 is welding. */
  progress?: number;
  /** Dec 22, 2026: KS-1's build in three stages (KS1_STAGES in sub.ts). A sub from before has none, and counts as sailing. */
  works?: {
    /** Stages finished, 0..3. */
    done: number;
    /** Sections fitted toward the current stage. */
    parts: number;
    /** The current section's materials are in: KD-1 can weld it. */
    paid?: boolean;
    /** Handed over at the dock, outside the storage limit. */
    tray?: Partial<Record<MaterialId, number>>;
    /** Kestrel asked the dock to leave storage alone for now. */
    wait?: boolean;
  };
  /** Settled on the Choir's stone ring in the trench floor, hatch to hatch. */
  ring?: boolean;
  /** The Moon pool dock (piece id) it was built at, or last docked in. */
  dock: number;
  x: number;
  y: number;
  /** 1 facing right, -1 facing left. */
  face: number;
  /** 0..1. Hard knocks against rock dent it; at 0 the crew tows it home. */
  hull: number;
  /** Seconds of air in the sub's reserve. */
  air: number;
  /** Clamped in its dock's berth. */
  docked: boolean;
  /** The diver is piloting it. */
  aboard: boolean;
  /** Fitted modules, one of each type. */
  modules: SubModule[];
  /** Cargo left in the cargo bay when the diver climbed out. */
  hold: Partial<Record<MaterialId, number>>;
  /** Floodlights / running lamp on. */
  lights: boolean;
  /** Milestone 8 part 2: a piece of heavy salvage hanging from the grabber. */
  salvage?: string | null;
  /** Milestone 10: depth plating DP-S fitted at the dock (crush depth 45 m -> 120 m). */
  plating?: boolean;
  /** Creature ids riding along, two at most (src/game/riders.ts). */
  riders?: number[];
}

/** Milestone 7: gear built in the Workshop (rules in src/game/gear.ts). */
export type GearId = 'tankkit' | 'displaykit' | 'light' | 'cutter' | 'tow' | 'welder' | 'relay' | 'sonar' | 'psuit' | 'psuit2' | 'resonator' | 'dart' | 'flare' | 'boots' | 'satchel' | 'cowl' | 'visor' | 'dash' | 'rivet' | 'rivet2';
/** Blueprints the Lab decodes. Each one lets the Workshop build something, or unlocks a base piece. */
export type BlueprintId = 'tankkit' | 'display' | 'light' | 'cutter' | 'tow' | 'welder' | 'relay' | 'gtank' | 'sorter' | 'sonar' | 'psuit' | 'recomp' | 'crane' | 'psuit2' | 'plating' | 'signal' | 'resonator' | 'lantern' | 'thermal' | 'hatch' | 'dart' | 'flare' | 'boots' | 'satchel' | 'cowl' | 'visor' | 'dash' | 'booster' | 'sdome' | 'tractor' | 'ballast' | 'habitat' | 'drill' | 'rivet' | 'rivet2' | 'works';
/** Data finds the diver brings back to the Lab (they weigh nothing). */
export type FindId = 'recorder' | 'relaylog' | 'weldchip' | 'towcoil' | 'cache' | 'sonardata' | 'suitplans' | 'hulllogs' | 'ps2plans' | 'resonplans' | 'nurserylog' | 'rivetplans' | 'keepercore';
/** What a Lab or Workshop is busy with. */
export interface StationJob {
  /** 'research:light' or 'build:light'. */
  id: string;
  /** 0..1. */
  progress: number;
}

/** A base piece as saved (see src/game/base.ts). */
export interface SavedPiece {
  id: number;
  kind: 'dome' | 'corridor' | 'turbine' | 'storage' | 'tank' | 'filter' | 'feeder' | 'press' | 'dock' | 'bedroom' | 'lab' | 'workshop' | 'gtank' | 'sorter' | 'recomp' | 'crane' | 'hatch' | 'farm' | 'shaft' | 'junction' | 'bracket' | 'signal' | 'lantern' | 'thermal' | 'works';
  gx: number;
  gy: number;
  rot: number;
  /** 0..1 while the build drone is still welding it. Missing means finished. */
  progress?: number;
  /** P10c: placed with the Kestrel reconstruction discount (see src/game/base.ts). */
  recon?: true;
  /** P10c: what was actually paid when it differs from the recipe. */
  paid?: Partial<Record<MaterialId, number>>;
}

export const TRUSTED_BOND = 0.5;
export interface SaveData {
  /** First tank resident to teach each species' Petrel technique. */
  petrelMentors?: Partial<Record<SpeciesId, string>>;
  v: 1;
  /**
   * Layout of the build site: 1 = the 11 × 3 shelf of milestones 3-4,
   * 2 = the 58 × 14 basin (milestone 5). Older bases are shifted on load.
   */
  site: number;
  x: number;
  y: number;
  oxygen: number;
  lampOn: boolean;
  /** Carried materials. A blackout drops these; stored ones are safe. */
  bag: Record<MaterialId, number>;
  /** Ids of scanner log entries that are complete. */
  scans: string[];
  /** Ids of air tank upgrades found. */
  tanks: string[];
  /** Pickup id -> play time (seconds) when it was collected, so it can grow back. */
  taken: Record<string, number>;
  dropped: DroppedBag | null;
  /** The base at the Kestrel site (milestone 3). */
  pieces: SavedPiece[];
  nextPieceId: number;
  /** P10c: Kestrel reconstruction discounts already spent (one each per save). Optional; derived for older saves. */
  recon?: ('dome' | 'turbine' | 'gtank')[];
  /** Materials in the base's storage pods. Safe from blackouts. */
  stored: Record<MaterialId, number>;
  /** P27a: how many of the pieces held are fine (src/game/fine.ts). Missing: none. */
  fine?: Partial<Record<MaterialId, number>>;
  /** The build drone: still stuck in the sled wreck, or repaired and working. */
  drone: 'stranded' | 'active';
  /** Creatures in the base's tanks (milestone 4). */
  creatures: CreatureData[];
  nextCreatureId: number;
  /** Creature tank piece id -> its water and plant. */
  tankData: Record<string, TankData>;
  /** The specimen jar on the diver's belt. A blackout lets its creature swim home. */
  jar: JarData | null;
  /** After milestone 12: the specimen satchel's second slot (it moves into the jar when the jar is emptied). */
  jar2?: JarData | null;
  /** After milestone 12: the soft rock seam in the trench wall, drilled open by KS-1's drill nose. */
  seamOpen?: boolean;
  /** Phase 13: mineral lodes drilled by KS-1 (play time when, so they reseal), and those whose core sample is logged. */
  lodes?: Record<string, number>;
  lodeNotes?: string[];
  /**
   * The kit found out in the world (Colin, before milestone 11: the diver's kit
   * builds up as things are found). The specimen jar, and the hip thruster:
   * 0 none, 1 TH-1, 2 the TH-2 upgrade (a bigger boost). `carrier`: KD-1's cargo cradle,
   * found in the kelp forest (Colin, after milestone 12): the drone can ferry the dive bag home.
   */
  kit: { jar: boolean; thruster: 0 | 1 | 2; carrier?: boolean };
  /**
   * What KD-1 holds in its cargo cradle: on the way to base storage, or kept
   * when storage was full. It is delivered with the next trip.
   */
  droneCargo?: Partial<Record<MaterialId, number>>;
  /** Wild creature or egg spot id -> play time when it was collected (they come back). */
  caught: Record<string, number>;
  /**
   * After milestone 12 (Colin): wild young (and eggs) taken from the wild, per species. The wild only
   * spares WILD_CAP of each; more come from breeding. See wildAllowed in src/game/creatures.ts.
   */
  wildCaught: Partial<Record<SpeciesId, number>>;
  /**
   * Milestone 9: eggs laid by pairs in the tanks, incubating in the base's
   * Hatchery, and the young that hatched from them waiting to be placed.
   */
  nursery: CreatureData[];
  /** After milestone 12: feed mash in the Hatcheries' shared trough (a feed pipe fills it, or a hand feed). */
  nurseryMash?: number;
  /** Milestone 9: plant cuttings grown in a Kelp farm, used instead of materials when planting. */
  oxygenCulture?: boolean;
  cuttings: Partial<Record<PlantId, number>>;
  /** P10e: the first resident's free planting (src/game/firstrescue.ts). Missing: not awarded yet. */
  firstPlant?: PlantId | 'done';
  /**Milestone 9: the west kelp forest's rusted strongbox, picked open by a grown tinker crab. */
  lockerOpen: boolean;
  /** The kelp wall in the seabed on the west side of the kelp forest (cut with the cutter torch). */
  forestKelpCut?: boolean;
  /** Conveyors and feed pipes between pieces (milestone 5). */
  lines: SavedLine[];
  /** Shared storage dispatch rules. Absent on older saves. */
  sorting?: Partial<Record<MaterialId, { reserve: number; to: number | null; overflow: boolean }>>;
  nextLineId: number;
  /** Base piece id -> what the machine holds (milestone 5). */
  machines: Record<string, MachineData>;
  /** Ids of Echo whorls found out in the world (milestone 5). */
  whorls: string[];
  /** Base piece id -> how many Echo whorls are fitted to it. */
  fitted: Record<string, number>;
  /** The submersible (milestone 6), once one is started at a Moon pool dock. */
  sub: SubData | null;
  /**
   * Milestone 7: gear the diver owns (built in the Workshop), blueprints the
   * Lab has decoded, data finds carried back to the Lab (weightless), and
   * the job each Lab or Workshop is running (piece id -> job).
   */
  gear: GearId[];
  blueprints: BlueprintId[];
  finds: FindId[];
  jobs: Record<string, StationJob>;
  /** Decode all (Colin, Nov 30, 2026): blueprints waiting for a free Lab, in order. Each still takes its own time. */
  labQueue?: BlueprintId[];
  /** Build all (Nov 30, 2026): gear waiting for a free Workshop, in order. Each is paid for as it starts. */
  shopQueue?: GearId[];
  /** Goals and achievements announced so far (src/game/achievements.ts), in the order earned. */
  achieved?: string[];
  /** The old survey boom gate in the notch of the east cliff, opened from the kelp forest side. */
  boomOpen: boolean;
  /** Milestone 7 part 2: lumen moss set on the black chamber's brackets, the kelp wall cut, and air relays. */
  brackets: boolean[];
  kelpCut: boolean;
  /** Air relay AR-1 kits built and not yet planted. */
  relayKits: number;
  /** Planted air relays: where each one's anchor sits on the seabed. */
  relays: { x: number; y: number }[];
  /** Milestone 8: suit integrity, 0..1 (bites crack it; at 0 the diver blacks out). */
  suit: number;
  /** Milestone 8: sealed wreck hatches cut open with the cutter torch. */
  hatches: string[];
  /** Milestone 8: the flow vane past the race is raised (the sub can cross over the top). */
  vane: boolean;
  /** Milestone 8 part 2: the Corvina (deck hatch cut, stern door released, breakers thrown). */
  corvina: {
    hatch: boolean; door: boolean; breakers: boolean[]; taken?: string[];
    /** Phase 19: the infested engine room (finds by map letter, and 'k' once the hull keeper is beaten). Optional: older saves have none. */
    engine?: { taken: string[] };
  };
  /** The hidden passage in the shelf edge (a sonar pulse reveals it) and its locker. */
  hiddenOpen: boolean;
  hiddenLooted: boolean;
  /** Heavy salvage lifted (play time when, so it can come back), and pieces waiting at salvage cranes. */
  salvageTaken: Record<string, number>;
  craneQueue: number;
  craneProgress: number;
  /** Scrap still owed from the test gift after milestone 6 (removed in milestone 7: kept only so old saves load). */
  gift?: number;
  /**
   * Milestone 10: the trench. The cleft's chimney grazed away by a grown
   * cinder snail; the Fulmar's airlock opened and her state inside; the
   * Choir's signal fragments found (pattern spools) and decoded by a Signal
   * array, and how far the array is into the one it is working on.
   */
  cleftOpen: boolean;
  fulmar: { open: boolean; breakers: boolean[]; taken: string[] };
  signals: { found: string[]; decoded: string[]; progress: number };
  /**
   * Milestone 11: the sanctum. Its door in the trench floor and its two
   * song-locks sung open, its heart's state inside (finds by map letter), and
   * whether first contact has happened (the ending; the Choir gate opens then).
   */
  sanctum: { door: boolean; locks: boolean[]; taken: string[]; contact: boolean };
  /** Milestone 11: the Signal array's zone map, one character per 250 units of the world, '1' once seen. */
  mapSeen: string;
  /** One-time tips already shown. */
  tips: string[];
  /**
   * Phases 20-21 (creature care at the heart of the game). All optional, so older saves load
   * as they are; src/game/collection.ts fills the book from the creatures already kept.
   *  - book: every kind raised, by "species:colour:pattern".
   *  - bookClaimed: rows and pages whose reward has been given.
   *  - decor: decorations owned and not yet placed in a tank.
   *  - gifts: rare eggs from rewards, waiting at the Hatchery.
   *  - reserve: creatures resting in the Hatchery's reserve (no care needed, not on show).
   *  - requests: Linnea's open requests and how many she has had.
   *  - restocked: traits of bred creatures released into the wild (they turn up there).
   *  - tankKits / displayKits: Workshop kits built and not yet fitted.
   */
  book?: Record<string, BookEntry>;
  bookClaimed?: string[];
  decor?: Partial<Record<DecorId, number>>;
  gifts?: CreatureData[];
  /** Eggs in bottles, sent to friends and floated in from them (src/game/bottle.ts). */
  bottles?: BottleData;
  reserve?: CreatureData[];
  requests?: { active: CreatureRequest[]; done: number; nextId: number };
  restocked?: Partial<Record<SpeciesId, Traits[]>>;
  /** P33: the sea recovering as raised creatures go home (rules in src/game/sea.ts). Missing: none have. */
  sea?: SeaData;
  /** P33b: how much of the hill under the base has come loose (src/game/hill.ts). */
  hill?: HillData;
  /**
   * Phase 22: the rare forms page of the book (tiny, giant, each shape, heirloom, Choir-touched),
   * keyed "species:form" (src/game/collection.ts). Optional; filled from the creatures kept.
   */
  bookForms?: Record<string, BookEntry>;
  /** Colin (after Session B): young settle into tanks by themselves when they hatch. Missing: on. */
  autoSettle?: boolean;
  tankKits?: number;
  displayKits?: number;
  /** Beyond Earth (Nov 27, 2026): the Petrel's build (src/game/petrel.ts). Missing: not started. */
  petrel?: import('./petrel').PetrelData;
  /** Beyond Earth (Nov 27, 2026): Europa (src/game/europa.ts). Missing: never been. */
  europa?: import('./europa').EuropaData;
  /** Owned Crew Quarters (BR-1) room cosmetics, shelf trinkets & enemy figurines. */
  roomDecor?: RoomDecorId[];
  /** Enemy kinds defeated at least once (earns their figurines, keepsakes.ts). */
  defeatedFoes?: string[];
  /** Dec 22, 2026: machines won over in the wrecks, living at the base (rules in src/game/helpers.ts). */
  helpers?: { list: Helper[]; nextId: number };
  /** Linnea's orders (optional; older saves have none). */
  orders?: OrdersData;
  /** Recompression Chamber RC-1 pre-dive Acclimated buff expiry (playSeconds) and 2-hit pressurized suit seal. */
  acclimatedUntil?: number;
  suitShield?: number;
  /** Post-contact bad-luck protection: consecutive eggs laid after first contact without Choir light. */
  choirDry?: number;
  /** Consecutive eggs from complementary wild glowfin patterns without the third pattern. */
  glowfinMisses?: number;
  /** Dungeon climax shortcuts: Kelp Caves outflow flume and Fulmar east escape hatch. */
  kcFlumeOpen?: boolean;
  fulmarEscape?: boolean;
  diveOutput?: import('./homecoming').DiveOutput;
  lastHomeNote?: number;
  playSeconds: number;
  savedAt: number;
}

const KEY = 'fathomlight.save.v1';
/** ?bench in the URL runs the graphics benchmark (src/dev/bench.ts). It must never read or write the real save. */
const BENCH_RUN = typeof location !== 'undefined' && new URLSearchParams(location.search).has('bench');
/** Where the milestone 3-4 site sits in the milestone 5 grid (OLD_SITE in src/game/base.ts). */
const SITE_SHIFT = { gx: 47, gy: 11 };

export function freshSave(spawnX: number, spawnY: number): SaveData {
  return {
    v: 1,
    site: 3,
    x: spawnX,
    y: spawnY,
    oxygen: BASE_OXYGEN,
    lampOn: true,
    bag: { scrap: 0, copper: 0, quartz: 0, fibre: 0, plate: 0, resin: 0, moss: 0, brass: 0, bloom: 0, ore: 0, glass: 0, weave: 0 },
    scans: [],
    tanks: [],
    taken: {},
    dropped: null,
    pieces: [],
    nextPieceId: 1,
    recon: [],
    stored: { scrap: 0, copper: 0, quartz: 0, fibre: 0, plate: 0, resin: 0, moss: 0, brass: 0, bloom: 0, ore: 0, glass: 0, weave: 0 },
    drone: 'stranded',
    creatures: [],
    nextCreatureId: 1,
    tankData: {},
    jar: null,
    kit: { jar: false, thruster: 0 },
    caught: {},
    wildCaught: {},
    nursery: [],
    cuttings: {},
    lockerOpen: false,
    lines: [],
    nextLineId: 1,
    machines: {},
    whorls: [],
    fitted: {},
    sub: null,
    gear: [],
    blueprints: [],
    finds: [],
    jobs: {},
    boomOpen: false,
    brackets: [false, false, false, false],
    kelpCut: false,
    relayKits: 0,
    relays: [],
    suit: 1,
    hatches: [],
    vane: false,
    corvina: { hatch: false, door: false, breakers: [false, false] },
    hiddenOpen: false,
    hiddenLooted: false,
    salvageTaken: {},
    craneQueue: 0,
    craneProgress: 0,
    cleftOpen: false,
    fulmar: { open: false, breakers: [false, false, false], taken: [] },
    signals: { found: [], decoded: [], progress: 0 },
    sanctum: { door: false, locks: [false, false], taken: [], contact: false },
    mapSeen: '',
    tips: [],
    playSeconds: 0,
    savedAt: 0,
  };
}

/** Older saves: count the wild-born creatures they already keep as the ones taken from the wild. */
function countWild(d: Partial<SaveData>): Partial<Record<SpeciesId, number>> {
  const out: Partial<Record<SpeciesId, number>> = {};
  for (const c of [...(Array.isArray(d.creatures) ? d.creatures : []), ...(Array.isArray(d.nursery) ? d.nursery : [])])
    if ((c.traits?.gen ?? 1) <= 1) out[c.species] = (out[c.species] ?? 0) + 1;
  return out;
}

/**
 * The save on this device, or a fresh one. `unreadable` means there is a save here that could not be opened:
 * it stays where it is, and nothing is written over it until setAsideUnreadable() or restoreBackup().
 */
export function loadSave(spawnX: number, spawnY: number): { data: SaveData; loaded: boolean; unreadable?: boolean } {
  const fresh = freshSave(spawnX, spawnY);
  if (BENCH_RUN) return { data: fresh, loaded: false };
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    /* storage blocked: nothing to load, and nothing to protect */
  }
  saveHeld = false;
  if (!raw) return { data: fresh, loaded: false };
  const data = readSave(raw, spawnX, spawnY);
  if (data) {
    // P33b: the ground under the base is about to change. Keep this save exactly as it was, for good.
    if (data.site < 3) {
      try {
        localStorage.setItem(GROUND_KEY, raw);
      } catch {
        /* no room for a copy: the base still moves whole */
      }
    }
    return { data, loaded: true };
  }
  saveHeld = true;
  return { data: fresh, loaded: false, unreadable: true };
}

/** A stored save as play data, or null if it can't be opened. */
function readSave(raw: string, spawnX: number, spawnY: number): SaveData | null {
  const fresh = freshSave(spawnX, spawnY);
  try {
    const d = JSON.parse(raw) as Partial<SaveData>;
    if (d.v !== 1) return null;
    // Fill in anything missing, so older or damaged saves still load.
    const data: SaveData = {
      ...fresh,
      ...d,
      diveOutput: d.diveOutput && Number.isFinite(d.diveOutput.seconds) ? {
        seconds: Math.max(0, d.diveOutput.seconds),
        made: cleanMaterials(d.diveOutput.made),
        stage: Number.isSafeInteger(d.diveOutput.stage) ? d.diveOutput.stage : undefined,
      } : undefined,
      lastHomeNote: Number.isFinite(d.lastHomeNote) ? d.lastHomeNote : undefined,
      bag: { ...fresh.bag, ...(d.bag ?? {}) },
      stored: { ...fresh.stored, ...(d.stored ?? {}) },
      pieces: withoutPool(Array.isArray(d.pieces) ? d.pieces : []),
      tips: Array.isArray(d.tips) ? d.tips : [],
      scans: Array.isArray(d.scans) ? d.scans : [],
      tanks: Array.isArray(d.tanks) ? d.tanks : [],
      taken: d.taken && typeof d.taken === 'object' ? d.taken : {},
      drone: d.drone === 'active' ? 'active' : 'stranded',
      creatures: Array.isArray(d.creatures) ? d.creatures : [],
      tankData: d.tankData && typeof d.tankData === 'object' ? d.tankData : {},
      caught: d.caught && typeof d.caught === 'object' ? d.caught : {},
      wildCaught: d.wildCaught && typeof d.wildCaught === 'object' ? d.wildCaught : countWild(d),
      nursery: Array.isArray(d.nursery) ? d.nursery : [],
      oxygenCulture: d.oxygenCulture === true,
      cuttings: d.cuttings && typeof d.cuttings === 'object' ? d.cuttings : {},
      // P10e: an unknown value counts as already used, never as a second reward.
      firstPlant: d.firstPlant === undefined ? undefined : ['coral', 'kelp', 'grass', 'bladder', 'lumen'].includes(d.firstPlant) ? d.firstPlant : 'done',
      lockerOpen: d.lockerOpen === true,
      forestKelpCut: d.forestKelpCut === true,
      jar: d.jar && typeof d.jar === 'object' ? d.jar : null,
      kit: {
        jar: d.kit?.jar === true,
        thruster: d.kit?.thruster === 2 ? 2 : d.kit?.thruster === 1 ? 1 : 0,
        carrier: d.kit?.carrier === true,
      },
      droneCargo: d.droneCargo && typeof d.droneCargo === 'object' ? d.droneCargo : {},
      sorting: d.sorting && typeof d.sorting === 'object' && !Array.isArray(d.sorting) ? d.sorting : undefined,
      lines: Array.isArray(d.lines) ? d.lines : [],
      machines: d.machines && typeof d.machines === 'object' ? d.machines : {},
      whorls: Array.isArray(d.whorls) ? d.whorls : [],
      fitted: d.fitted && typeof d.fitted === 'object' ? d.fitted : {},
      sub: d.sub && typeof d.sub === 'object' ? { ...d.sub, modules: Array.isArray(d.sub.modules) ? d.sub.modules : [], hold: d.sub.hold ?? {}, riders: Array.isArray(d.sub.riders) && d.sub.riders.length <= 2 && d.sub.riders.every(Number.isInteger) ? d.sub.riders : undefined } : null,
      site: typeof d.site === 'number' ? d.site : 1,
      gear: Array.isArray(d.gear) ? d.gear : [],
      blueprints: Array.isArray(d.blueprints) ? d.blueprints.filter((b: string) => b !== 'revive') : [],
      finds: Array.isArray(d.finds) ? d.finds.filter((f: string) => f !== 'poolplans') : [],
      jobs: d.jobs && typeof d.jobs === 'object' ? d.jobs : {},
      labQueue: Array.isArray(d.labQueue) ? d.labQueue.filter((x: unknown) => typeof x === 'string') : undefined,
      shopQueue: Array.isArray(d.shopQueue) ? d.shopQueue.filter((x: unknown) => typeof x === 'string') : undefined,
      achieved: Array.isArray(d.achieved) ? d.achieved.filter((x: unknown) => typeof x === 'string') : undefined,
      boomOpen: d.boomOpen === true,
      brackets: [0, 1, 2, 3].map((i) => Array.isArray(d.brackets) && d.brackets[i] === true),
      kelpCut: d.kelpCut === true,
      relayKits: typeof d.relayKits === 'number' ? d.relayKits : 0,
      suit: typeof d.suit === 'number' ? Math.max(0.05, Math.min(1, d.suit)) : 1,
      hatches: Array.isArray(d.hatches) ? d.hatches : [],
      vane: d.vane === true,
      corvina: {
        hatch: d.corvina?.hatch === true,
        door: d.corvina?.door === true,
        breakers: [0, 1].map((i) => Array.isArray(d.corvina?.breakers) && d.corvina.breakers[i] === true),
        taken: Array.isArray(d.corvina?.taken) ? d.corvina.taken : [],
        ...(Array.isArray(d.corvina?.engine?.taken) ? { engine: { taken: d.corvina.engine.taken.filter((t: unknown) => typeof t === 'string') } } : {}),
      },
      hiddenOpen: d.hiddenOpen === true,
      hiddenLooted: d.hiddenLooted === true,
      salvageTaken: d.salvageTaken && typeof d.salvageTaken === 'object' ? d.salvageTaken : {},
      lodes: d.lodes && typeof d.lodes === 'object' ? d.lodes : {},
      lodeNotes: Array.isArray(d.lodeNotes) ? d.lodeNotes : [],
      craneQueue: typeof d.craneQueue === 'number' ? d.craneQueue : 0,
      craneProgress: typeof d.craneProgress === 'number' ? d.craneProgress : 0,
      cleftOpen: d.cleftOpen === true,
      fulmar: {
        open: d.fulmar?.open === true,
        breakers: [0, 1, 2].map((i) => Array.isArray(d.fulmar?.breakers) && d.fulmar.breakers[i] === true),
        taken: Array.isArray(d.fulmar?.taken) ? d.fulmar.taken : [],
      },
      signals: {
        found: Array.isArray(d.signals?.found) ? d.signals.found : [],
        decoded: Array.isArray(d.signals?.decoded) ? d.signals.decoded : [],
        progress: typeof d.signals?.progress === 'number' ? d.signals.progress : 0,
      },
      sanctum: {
        door: d.sanctum?.door === true,
        locks: [0, 1].map((i) => Array.isArray(d.sanctum?.locks) && d.sanctum.locks[i] === true),
        taken: Array.isArray(d.sanctum?.taken) ? d.sanctum.taken : [],
        contact: d.sanctum?.contact === true,
      },
      mapSeen: typeof d.mapSeen === 'string' ? d.mapSeen : '',
      // Phases 20-21: optional; anything malformed is dropped rather than breaking the load.
      book: d.book && typeof d.book === 'object' ? d.book : undefined,
      bookClaimed: Array.isArray(d.bookClaimed) ? d.bookClaimed.filter((x: unknown) => typeof x === 'string') : undefined,
      decor: d.decor && typeof d.decor === 'object' ? d.decor : undefined,
      gifts: Array.isArray(d.gifts) ? d.gifts : undefined,
      reserve: Array.isArray(d.reserve) ? d.reserve : undefined,
      requests: d.requests && Array.isArray(d.requests.active) ? { active: d.requests.active, done: Number(d.requests.done) || 0, nextId: Number(d.requests.nextId) || 1 } : undefined,
      restocked: d.restocked && typeof d.restocked === 'object' ? d.restocked : undefined,
      sea: fitSea(d.sea),
      hill: fitHill(d.hill),
      bookForms: d.bookForms && typeof d.bookForms === 'object' ? d.bookForms : undefined,
      autoSettle: typeof d.autoSettle === 'boolean' ? d.autoSettle : undefined,
      tankKits: typeof d.tankKits === 'number' ? d.tankKits : undefined,
      displayKits: typeof d.displayKits === 'number' ? d.displayKits : undefined,
      roomDecor: Array.isArray(d.roomDecor) ? d.roomDecor : [],
      petrelMentors: d.petrelMentors && typeof d.petrelMentors === 'object' ? d.petrelMentors : {},
      petrel:
        d.petrel && typeof d.petrel === 'object'
          ? {
              done: Math.max(0, Math.min(5, Math.floor(Number(d.petrel.done) || 0))),
              ...(d.petrel.v === 3 ? {} : { parts: Math.max(0, Math.floor(Number(d.petrel.parts) || 0)) }),
              progress: Math.max(0, Math.min(1, Number(d.petrel.progress) || 0)),
              ...(d.petrel.delivered ? { delivered: cleanMaterials(d.petrel.delivered) } : {}),
              ...(d.petrel.v === 2 || d.petrel.v === 3 ? { v: d.petrel.v } : {}),
            }
          : undefined,
      europa: cleanEuropa(d.europa),
      fine: d.fine ? cleanMaterials(d.fine) : undefined,
      defeatedFoes: Array.isArray(d.defeatedFoes) ? d.defeatedFoes : [],
      helpers: cleanHelpers(d.helpers),
      bottles: cleanBottles(d.bottles),
      glowfinMisses: Number.isInteger(d.glowfinMisses) ? Math.max(0, Math.min(2, d.glowfinMisses!)) : 0,
      choirDry: typeof d.choirDry === 'number' && Number.isFinite(d.choirDry) && d.choirDry >= 0 ? Math.floor(d.choirDry) : undefined,
      kcFlumeOpen: d.kcFlumeOpen === true ? true : undefined,
      fulmarEscape: d.fulmarEscape === true ? true : undefined,
      relays: Array.isArray(d.relays) ? d.relays.filter((r: { x?: unknown; y?: unknown }) => typeof r?.x === 'number' && typeof r?.y === 'number') : [],
      orders: cleanOrders(d.orders),
    } as SaveData;
    dropOldFields(data);
    // Phase 22: new trait fields are optional; anything malformed is dropped (old creatures stay ordinary).
    for (const c of [...data.creatures, ...data.nursery, ...(data.reserve ?? []), ...(data.gifts ?? []), data.jar?.keep, data.jar2?.keep])
      if (c?.traits && typeof c.traits === 'object') cleanTraits(c.traits);
    for (const j of [data.jar, data.jar2]) if (j?.traits && typeof j.traits === 'object') cleanTraits(j.traits);
    // Beyond Earth: first contact gives the Petrel works blueprint (saves that met the Choir before it existed get it now).
    if (data.sanctum.contact && !data.blueprints.includes('works')) data.blueprints.push('works');
    if (data.sanctum.contact && !data.scans.includes('farmoon')) data.scans.push('farmoon');
    // P10c: saves from before the reconstruction discount count every dome, turbine or creature tank they hold as spent.
    const slots = ['dome', 'turbine', 'gtank'] as const;
    data.recon = Array.isArray(d.recon)
      ? slots.filter((k) => d.recon!.includes(k))
      : slots.filter((k) => data.pieces.some((p) => p.kind === k || (k === 'gtank' && p.kind === 'tank')));
    // Milestone 7: the scavenger crab makes scrap now, so the test gift ends.
    delete data.gift;
    // Milestone 5: the build grid grew around the old site. Shift older bases
    // so every piece keeps its place in the world.
    if (data.site < 2) {
      for (const p of data.pieces) {
        p.gx += SITE_SHIFT.gx;
        p.gy += SITE_SHIFT.gy;
      }
      data.site = 2;
    }
    // Moon Pool grew from 3 to 4 segments wide (separate Sub Berth & Diver Entry Well).
    // If an existing dock would overlap a right-hand neighbor at gx + 3, nudge it 1 cell left into open water.
    for (const p of data.pieces) {
      if (p.kind !== 'dock') continue;
      const hitRight = data.pieces.some((o) => o !== p && o.gx === p.gx + 3 && o.gy >= p.gy && o.gy <= p.gy + 1);
      const hitLeft = data.pieces.some((o) => o !== p && o.gx === p.gx - 1 && o.gy >= p.gy && o.gy <= p.gy + 1);
      if (hitRight && !hitLeft) p.gx -= 1;
    }
    // Saves from before the kit was found piece by piece: whoever got going already keeps
    // the jar (once they have kept or caught a creature) and the first thruster.
    if (!d.kit) {
      const started = data.drone === 'active' || data.pieces.length > 0 || data.tanks.length > 0;
      data.kit.jar = !!data.jar || data.creatures.length > 0 || Object.keys(data.caught).length > 0 || data.nursery.length > 0;
      data.kit.thruster = started ? 1 : 0;
    }
    // Older saves stored real clock times (milliseconds). Restart those timers from now.
    for (const k of Object.keys(data.taken)) if (data.taken[k] > 1e9) data.taken[k] = data.playSeconds;
    if (!isFinite(data.x) || !isFinite(data.y)) {
      data.x = spawnX;
      data.y = spawnY;
    }
    return data;
  } catch {
    return null;
  }
}

/** Set after importSave / restoreBackup so pagehide/autosave cannot overwrite the newly loaded save before reload. */
let saveLocked = false;
/** The save on this device could not be opened, so nothing may be written over it yet. */
let saveHeld = false;
/** The last write was refused by the device (storage full or blocked). */
let writeFailed = false;

/** Did the device refuse the last save? (False while saving is deliberately held or locked.) */
export function saveFailed(): boolean {
  return writeFailed;
}

export function writeSave(d: SaveData): boolean {
  if (saveLocked || saveHeld) return false;
  d.savedAt = Date.now();
  if (BENCH_RUN) return true;
  const text = JSON.stringify(d);
  rollBackups(d.playSeconds);
  try {
    localStorage.setItem(KEY, text);
    writeFailed = false;
  } catch {
    // Full: the live save matters more than the oldest automatic copy.
    try {
      localStorage.removeItem(AUTO_KEYS.older);
      localStorage.setItem(KEY, text);
      writeFailed = false;
    } catch {
      writeFailed = true;
    }
  }
  return !writeFailed;
}

/** Start over. The old save becomes the backup, so a mistaken New game can be undone from Move a save. */
export function clearSave(): void {
  if (BENCH_RUN) return;
  try {
    const old = localStorage.getItem(KEY);
    if (old && !saveHeld) localStorage.setItem(BACKUP_KEY, old);
  } catch {
    /* no room for a backup: the player asked to erase it anyway */
  }
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: nothing to clear */
  }
}

// ---- Automatic copies ----
//
// Two rolling copies of the save, spaced by play time: `recent` is at most about 10 minutes behind, and `older`
// trails it by 10 to 70 minutes (it is replaced about once an hour). Each copy is the previous successful write, never the one being written.

const AUTO_KEYS = { recent: 'fathomlight.save.recent', older: 'fathomlight.save.older' } as const;
const UNREADABLE_KEY = 'fathomlight.save.unreadable';
/** The save as it was before the basin's floor became a hill (P33b). */
const GROUND_KEY = 'fathomlight.save.before-hill';
export const RECENT_SECONDS = 600;
export const OLDER_SECONDS = 3600;

function playedOf(key: string): number | null {
  try {
    const d = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<SaveData> | null;
    return d && Number.isFinite(d.playSeconds) ? d.playSeconds! : null;
  } catch {
    return null;
  }
}

/** Play time of each automatic copy; read from storage once, then kept here. */
let copied: { recent: number | null; older: number | null } | null = null;

function rollBackups(played: number): void {
  try {
    copied ??= { recent: playedOf(AUTO_KEYS.recent), older: playedOf(AUTO_KEYS.older) };
    const { recent, older } = copied;
    // A smaller play time than the copy's is another world (a new game): give it time before it replaces the old one.
    const due = recent === null ? played >= 60 : played < recent ? played >= RECENT_SECONDS : played - recent >= RECENT_SECONDS;
    if (!due) return;
    const last = localStorage.getItem(KEY);
    if (!last) return;
    if (recent !== null && (older === null || (recent < older ? recent >= OLDER_SECONDS : recent - older >= OLDER_SECONDS))) {
      localStorage.setItem(AUTO_KEYS.older, localStorage.getItem(AUTO_KEYS.recent)!);
      copied.older = recent;
    }
    localStorage.setItem(AUTO_KEYS.recent, last);
    copied.recent = played;
  } catch {
    /* no room for a copy: the save itself still goes ahead */
  }
}

/** Beyond Earth: a saved Europa, with anything malformed dropped (a broken field never blocks a load). */
function cleanEuropa(e: unknown): SaveData['europa'] {
  if (!e || typeof e !== 'object') return undefined;
  const o = e as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  const st = (o.stores && typeof o.stores === 'object' ? o.stores : {}) as Record<string, unknown>;
  const MODS = ['still', 'bell', 'tank', 'pen', 'kiln', 'loom', 'press', 'garden', 'crib', 'pan', 'bigtank', 'resonator', 'beacon', 'warmtank', 'warmext', 'coilworks', 'songcrystal'] as const;
  type Mod = (typeof MODS)[number];
  const isMod = (m: unknown): m is Mod => MODS.includes(m as Mod);
  const mods = (v: unknown) => (Array.isArray(v) ? v.filter(isMod) : []);
  const cleanMats = (v: unknown) => {
    const b = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    return { rime: num(b.rime), brine: num(b.brine), frond: num(b.frond), shard: num(b.shard) };
  };
  // Before KD-1 flew its Europa deliveries for real, a load on its way was timed: it goes straight into the stores.
  const late = cleanMats((o.haul as Record<string, unknown> | undefined)?.cargo);
  const dr = o.dropped as Record<string, unknown> | null | undefined;
  const drItems = (dr?.items && typeof dr.items === 'object' ? dr.items : {}) as Record<string, unknown>;
  const dropped: DroppedBag | null = dr && typeof dr === 'object' && Number.isFinite(dr.x) && Number.isFinite(dr.y)
    ? { x: dr.x as number, y: dr.y as number, items: Object.fromEntries(MATERIAL_ORDER.filter((k) => num(drItems[k]) > 0).map((k) => [k, num(drItems[k])])), eu: cleanMats(dr.eu) }
    : null;
  const w = o.welding as { id?: unknown; progress?: unknown } | undefined;
  return {
    visited: o.visited === true,
    here: o.here === true,
    stores: { rime: num(st.rime) + late.rime, brine: num(st.brine) + late.brine, frond: num(st.frond) + late.frond, shard: num(st.shard) + late.shard },
    bag: cleanMats(o.bag),
    cargo: cleanMats(o.cargo),
    dropped,
    taken: o.taken && typeof o.taken === 'object' ? (Object.fromEntries(Object.entries(o.taken).filter(([, v]) => typeof v === 'number')) as Record<string, number>) : {},
    scans: Array.isArray(o.scans) ? o.scans.filter((x): x is string => typeof x === 'string') : [],
    learned: mods(o.learned),
    built: mods(o.built),
    welding: w && isMod(w.id) && typeof w.progress === 'number' ? { id: w.id, progress: Math.max(0, Math.min(1, w.progress)) } : undefined,
    trips: num(o.trips),
    ray: cleanRay(o.ray),
    skylight: o.skylight === true,
    brokenFloes: Array.isArray(o.brokenFloes) ? o.brokenFloes.filter((x): x is string => typeof x === 'string') : [],
    kin:
      o.kin && typeof o.kin === 'object'
        ? {
            met: (o.kin as { met?: unknown }).met === true,
            vents: Array.isArray((o.kin as { vents?: unknown }).vents) ? ((o.kin as { vents: unknown[] }).vents.filter((v) => v === 'v1' || v === 'v2' || v === 'v3') as string[]) : [],
            cores: num((o.kin as { cores?: unknown }).cores),
          }
        : undefined,
    supply: cleanSupply(o.supply),
    coldTank: cleanColdTank(o.coldTank),
    jar: ['moth', 'glasshorn', 'krill', 'bellwing', 'snail', 'eel'].includes(o.jar as string) ? (o.jar as 'moth') : undefined,
    // The animals' loop (Nov 29, 2026): products, and the warm tank.
    products: (() => {
      const p = o.products as Record<string, unknown> | undefined;
      if (!p || typeof p !== 'object') return undefined;
      return { scale: num(p.scale), lens: num(p.lens), oil: num(p.oil), pearl: num(p.pearl) };
    })(),
    // Phase 7 (Nov 29, 2026): the ending's steps.
    finale: (() => {
      const f = o.finale as Record<string, unknown> | undefined;
      if (!f || typeof f !== 'object') return undefined;
      return { asked: f.asked === true || undefined, sent: f.sent === true || undefined, answered: f.answered === true || undefined };
    })(),
    // Phase 6 (Nov 29, 2026): coils at the hab, and what went home to Earth.
    coils: num(o.coils) || undefined,
    home: (() => {
      const h = o.home as Record<string, unknown> | undefined;
      if (!h || typeof h !== 'object') return undefined;
      const KEYS = ['rime', 'brine', 'frond', 'shard', 'glass', 'weave', 'salt', 'scale', 'lens', 'oil', 'pearl'] as const;
      const g = (h.goods && typeof h.goods === 'object' ? h.goods : {}) as Record<string, unknown>;
      const goods = Object.fromEntries(KEYS.filter((k) => num(g[k]) > 0).map((k) => [k, num(g[k])]));
      const made = (Array.isArray(h.made) ? h.made : []).filter((m): m is 'lining' | 'frame' => m === 'lining' || m === 'frame');
      return { goods, made: [...new Set(made)], coils: num(h.coils) };
    })(),
    warmTank: (() => {
      const w = o.warmTank as Record<string, unknown> | undefined;
      if (!w || typeof w !== 'object') return undefined;
      const fin = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
      const creatures = (Array.isArray(w.creatures) ? w.creatures : [])
        .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object' && ((c as Record<string, unknown>).species === 'snail' || (c as Record<string, unknown>).species === 'eel'))
        .slice(0, 4)
        .map((c, i) => ({
          id: fin(c.id) ?? i + 1,
          species: c.species as 'snail' | 'eel',
          born: fin(c.born) ?? 0,
          growth: Math.max(0, Math.min(1, fin(c.growth) ?? 0)),
          make: Math.max(0, Math.min(1, fin(c.make) ?? 0)),
          grown: c.grown === true ? true : undefined,
        }));
      const tr = (w.tray && typeof w.tray === 'object' ? w.tray : {}) as Record<string, unknown>;
      return {
        creatures,
        tray: { pearl: Math.min(3, num(tr.pearl)), core: Math.min(3, num(tr.core)) },
        fedAt: fin(w.fedAt),
        lastTick: fin(w.lastTick),
        nextId: Math.max(fin(w.nextId) ?? 1, ...creatures.map((c) => c.id + 1), 1),
      };
    })(),
    requestsDone: num(o.requestsDone),
    ...cleanProduction(o, isMod),
    base: cleanBase(o.base),
    caverns: (() => {
      const c = o.caverns as Record<string, unknown> | undefined;
      if (!c || typeof c !== 'object') return undefined;
      const ids = ['mouth', 's1', 's2', 'crack'] as const;
      const seals = (Array.isArray(c.seals) ? c.seals : []).filter((x): x is (typeof ids)[number] => ids.includes(x as (typeof ids)[number]));
      return { seals: [...new Set(seals)], memory: c.memory === true ? true : undefined };
    })(),
  };
}

/** The Revival pool was cut (Dec 22, 2026). An older base keeps its shape: two corridors stand where the pool was. */
function withoutPool(pieces: SavedPiece[]): SavedPiece[] {
  let next = Math.max(0, ...pieces.map((p) => p.id));
  return pieces.flatMap((p) => {
    if ((p.kind as string) !== 'revive') return [p];
    const c: SavedPiece = { ...p, kind: 'corridor', rot: 0 };
    return [c, { ...c, id: ++next, gx: p.gx + 1 }];
  });
}

/** Beyond Earth: the Europa base's pieces, with anything malformed dropped. */
function cleanBase(v: unknown): import('./europa').EuropaBase | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const kinds = ['corridor', 'workshop', 'greenhouse', 'tankroom', 'moonpool'];
  const int = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.floor(x) : NaN);
  const pieces = (Array.isArray(o.pieces) ? o.pieces : [])
    .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object' && kinds.includes((p as Record<string, unknown>).kind as string))
    .filter((p) => int(p.gx) >= 0 && int(p.gx) < 21 && int(p.gy) >= 0 && int(p.gy) < 3)
    .map((p, i) => ({
      id: Number.isFinite(int(p.id)) ? int(p.id) : 1000 + i,
      kind: p.kind as import('./europa').BaseKind,
      gx: int(p.gx),
      gy: int(p.gy),
      progress: typeof p.progress === 'number' && Number.isFinite(p.progress) ? Math.max(0, Math.min(1, p.progress)) : undefined,
    }));
  return { pieces, nextId: Math.max(Number.isFinite(int(o.nextId)) ? int(o.nextId) : 1, ...pieces.map((p) => p.id + 1), 1) };
}

/** Beyond Earth, phase 3: parts, the workshops' queues and the rooms' progress, with anything malformed dropped. */
function cleanProduction(o: Record<string, unknown>, isMod: (m: unknown) => boolean): Pick<import('./europa').EuropaData, 'parts' | 'queue' | 'roomProg' | 'prodTick'> {
  const fin = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
  const count = (x: unknown) => Math.max(0, Math.floor(fin(x) ?? 0));
  const p = (o.parts && typeof o.parts === 'object' ? o.parts : null) as Record<string, unknown> | null;
  const q = (o.queue && typeof o.queue === 'object' ? o.queue : {}) as Record<string, unknown>;
  const queue: NonNullable<import('./europa').EuropaData['queue']> = {};
  for (const k of ['glass', 'weave', 'salt'] as const) {
    const v = q[k] as { n?: unknown; progress?: unknown } | undefined;
    if (v && typeof v === 'object' && count(v.n) > 0) queue[k] = { n: count(v.n), progress: Math.max(0, Math.min(1, fin(v.progress) ?? 0)) };
  }
  const rp = (o.roomProg && typeof o.roomProg === 'object' ? o.roomProg : {}) as Record<string, unknown>;
  const roomProg = Object.fromEntries(Object.entries(rp).filter(([k, v]) => isMod(k) && fin(v) !== undefined).map(([k, v]) => [k, Math.max(0, Math.min(1, fin(v)!))]));
  return {
    parts: p ? { glass: count(p.glass), weave: count(p.weave), salt: count(p.salt) } : undefined,
    queue,
    roomProg,
    prodTick: fin(o.prodTick),
  };
}

/** Beyond Earth: the cold tank, with anything malformed dropped. */
function cleanColdTank(v: unknown): import('./europa').ColdTank | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const fin = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
  const sp = (x: unknown): x is 'moth' | 'glasshorn' | 'krill' | 'bellwing' => x === 'moth' || x === 'glasshorn' || x === 'krill' || x === 'bellwing';
  const creatures = (Array.isArray(o.creatures) ? o.creatures : [])
    .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object' && sp((c as Record<string, unknown>).species))
    .slice(0, 10)
    .map((c, i) => ({
      id: fin(c.id) ?? i + 1,
      species: c.species as 'moth' | 'glasshorn' | 'krill' | 'bellwing',
      born: fin(c.born) ?? 0,
      grown: c.grown === true,
      lastMake: fin(c.lastMake) ?? 0,
      growth: fin(c.growth) === undefined ? undefined : Math.max(0, Math.min(1, fin(c.growth)!)),
      make: fin(c.make) === undefined ? undefined : Math.max(0, Math.min(1, fin(c.make)!)),
      prod: fin(c.prod) === undefined ? undefined : Math.max(0, Math.min(1, fin(c.prod)!)),
      trait: c.trait === 'frost' || c.trait === 'green' || c.trait === 'radiant' ? (c.trait as 'frost' | 'green' | 'radiant') : undefined,
    }));
  const tr = (o.tray && typeof o.tray === 'object' ? o.tray : {}) as Record<string, unknown>;
  const n = (x: unknown) => Math.max(0, Math.min(3, Math.floor(fin(x) ?? 0)));
  const ll = (o.lastLay && typeof o.lastLay === 'object' ? o.lastLay : {}) as Record<string, unknown>;
  return {
    creatures,
    tray: { rime: n(tr.rime), brine: n(tr.brine), frond: n(tr.frond), shard: n(tr.shard) },
    lastLay: { moth: fin(ll.moth), glasshorn: fin(ll.glasshorn), krill: fin(ll.krill), bellwing: fin(ll.bellwing) },
    fedAt: fin(o.fedAt),
    chillAt: fin(o.chillAt),
    lastTick: fin(o.lastTick),
    layProg: (() => {
      const lp = (o.layProg && typeof o.layProg === 'object' ? o.layProg : {}) as Record<string, unknown>;
      const f = (x: unknown) => (fin(x) === undefined ? undefined : Math.max(0, Math.min(1, fin(x)!)));
      return { moth: f(lp.moth), glasshorn: f(lp.glasshorn), krill: f(lp.krill), bellwing: f(lp.bellwing) };
    })(),
    nextId: Math.max(fin(o.nextId) ?? 1, ...creatures.map((c) => c.id + 1), 1),
    trayP: (() => {
      const tp = (o.trayP && typeof o.trayP === 'object' ? o.trayP : {}) as Record<string, unknown>;
      return { scale: n(tp.scale), lens: n(tp.lens), oil: n(tp.oil) };
    })(),
  };
}

function cleanMaterials(x: unknown): Partial<Record<MaterialId, number>> {
  const out: Partial<Record<MaterialId, number>> = {};
  if (x && typeof x === 'object')
    for (const [k, n] of Object.entries(x)) if (MATERIAL_ORDER.includes(k as MaterialId) && typeof n === 'number' && Number.isFinite(n) && n > 0) out[k as MaterialId] = Math.floor(n);
  return out;
}

/** Linnea's orders, with anything malformed dropped (orders.ts then offers a new pair). */
function cleanOrders(v: unknown): OrdersData | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Partial<OrdersData>;
  const count = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  const offer = (Array.isArray(o.offer) ? o.offer : []).flatMap((x): Order[] => {
    const wants = cleanMaterials(x?.wants);
    return count(x?.id) && Object.keys(wants).length && typeof x.reward?.kind === 'string' && typeof x.line === 'string' ? [{ id: x.id, wants, reward: x.reward, line: x.line }] : [];
  });
  const tray = cleanMaterials(o.tray);
  return {
    offer,
    done: count(o.done),
    nextId: Math.max(1, count(o.nextId)),
    ...(count(o.taken) ? { taken: o.taken } : {}),
    ...(Object.keys(tray).length ? { tray } : {}),
    ...(count(o.songUntil) ? { songUntil: o.songUntil } : {}),
    ...(count(o.told) ? { told: o.told } : {}),
  };
}

/** Field Contracts and Survey Credits are gone: an older save's fields are simply dropped. */
function dropOldFields(data: SaveData): void {
  const old = data as SaveData & { contracts?: unknown; contractsDone?: unknown; credits?: unknown };
  delete old.contracts;
  delete old.contractsDone;
  delete old.credits;
}

/** Beyond Earth: the supply line from Earth, with anything malformed dropped. */
function cleanSupply(v: unknown): import('./europa').SupplyData | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const pod = o.pod as { items?: unknown; arriveAt?: unknown } | undefined;
  const standing = cleanMaterials(o.standing);
  return {
    level: typeof o.level === 'number' && Number.isFinite(o.level) ? Math.max(1, Math.min(3, Math.floor(o.level))) : 1,
    pod:
      pod && typeof pod.arriveAt === 'number' && Number.isFinite(pod.arriveAt)
        ? {
            items: cleanMaterials(pod.items),
            arriveAt: pod.arriveAt,
            // Phase 6: a pod going home with Europa's goods, or coming out with Earth's coils.
            home: (() => {
              const h = (pod as Record<string, unknown>).home as Record<string, unknown> | undefined;
              if (!h || typeof h !== 'object') return undefined;
              const KEYS = ['rime', 'brine', 'frond', 'shard', 'glass', 'weave', 'salt', 'scale', 'lens', 'oil', 'pearl'] as const;
              const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
              return Object.fromEntries(KEYS.filter((k) => n(h[k]) > 0).map((k) => [k, n(h[k])]));
            })(),
            coils: (() => {
              const c = (pod as Record<string, unknown>).coils;
              return typeof c === 'number' && Number.isFinite(c) && c > 0 ? Math.floor(c) : undefined;
            })(),
          }
        : undefined,
    cargo: cleanMaterials(o.cargo),
    // Late-game automation: a standing order, kept only when there is one.
    ...(Object.keys(standing).length ? { standing } : {}),
  };
}

/** Beyond Earth: the floe ray, with anything malformed dropped. */
function cleanRay(r: unknown): import('./europa').RayData | undefined {
  if (!r || typeof r !== 'object') return undefined;
  const o = r as Record<string, unknown>;
  const ids = ['saddle', 'bladder', 'crest', 'gland', 'plating'] as const;
  const gear = (v: unknown) => (Array.isArray(v) ? v.filter((g): g is (typeof ids)[number] => ids.includes(g as (typeof ids)[number])) : []);
  const g = o.growing as { id?: unknown; progress?: unknown } | undefined;
  const fin = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return {
    trust: Math.max(0, Math.min(9, Math.floor(fin(o.trust, 0)))),
    x: fin(o.x, 1650),
    y: fin(o.y, 820),
    riding: false,
    glandLit: o.glandLit === true,
    learned: gear(o.learned),
    gear: gear(o.gear),
    growing: g && ids.includes(g.id as (typeof ids)[number]) && typeof g.progress === 'number' ? { id: g.id as (typeof ids)[number], progress: Math.max(0, Math.min(1, g.progress)) } : undefined,
    calf: (() => {
      const c = o.calf as Record<string, unknown> | undefined;
      if (!c || typeof c !== 'object' || (c.stage !== 'egg' && c.stage !== 'calf' && c.stage !== 'grown')) return undefined;
      return {
        stage: c.stage,
        growth: Math.max(0, Math.min(1, fin(c.growth, 0))),
        fedAt: typeof c.fedAt === 'number' && Number.isFinite(c.fedAt) ? c.fedAt : undefined,
        lastTick: fin(c.lastTick, 0),
      };
    })(),
  };
}

export function maxOxygen(d: SaveData): number {
  // Phase 6 (Nov 29, 2026): the frost-weave lining, made on Earth from Europa's goods (+30 s).
  return BASE_OXYGEN + d.tanks.length * TANK_BONUS + ((d.petrel?.done ?? 0) >= 3 ? PETREL_AIR : 0) + (d.europa?.home?.made.includes('lining') ? 30 : 0);
}

// ---------------------------------------------------------------------------
// Milestone 12: moving a save between devices.
//
// A save code is the save, squeezed with the browser's own deflate and
// written as letters and digits: "FATHOM1." then base64url. It goes by copy
// and paste, a file, or the share sheet (AirDrop on an iPhone). Loading one
// keeps a backup of this device's save first, and the normal loadSave()
// fills in anything an older code lacks. A Steam build can swap localStorage
// for a file under the same calls (writeSave, loadSave, exportSaveCode,
// importSaveCode).

const CODE_PREFIX = 'FATHOM1.';
const BACKUP_KEY = 'fathomlight.save.backup';

function toB64url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '='.repeat((4 - (b.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipeThrough(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

/** The save as a code to carry to another device. */
export async function exportSaveCode(d: SaveData): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(d));
  if (typeof CompressionStream === 'undefined') return CODE_PREFIX + 'J' + toB64url(json);
  return CODE_PREFIX + 'Z' + toB64url(await pipeThrough(json, new CompressionStream('deflate-raw')));
}

/** A short summary of a save, to show before loading it. */
export function describeSave(d: Partial<SaveData>): string {
  const pieces = Array.isArray(d.pieces) ? d.pieces.length : 0;
  const creatures = Array.isArray(d.creatures) ? d.creatures.length : 0;
  const scans = Array.isArray(d.scans) ? d.scans.length : 0;
  const when = d.savedAt ? new Date(d.savedAt).toLocaleString() : 'unknown time';
  const seconds = Math.floor(d.playSeconds ?? 0);
  const time = Math.floor(seconds / 3600) + 'h ' + Math.floor(seconds / 60) % 60 + 'm';
  const gear = Array.isArray(d.gear) ? d.gear.length : 0;
  return `Saved ${when} · ${time} played · ${gear} gear upgrade${gear === 1 ? '' : 's'} · Thruster ${d.kit?.thruster ?? 0} · ${pieces} base piece${pieces === 1 ? '' : 's'} · ${creatures} creature${creatures === 1 ? '' : 's'} · ${scans} scanner entr${scans === 1 ? 'y' : 'ies'}`;
}

/** Read a save code. Throws a plain-language Error if it is not one. */
export async function readSaveCode(code: string): Promise<Partial<SaveData>> {
  const c = code.replace(/\s+/g, '');
  if (!c.startsWith(CODE_PREFIX)) throw new Error('That is not a Fathomlight save code (it should start with FATHOM1.).');
  const kind = c[CODE_PREFIX.length];
  let bytes: Uint8Array;
  try {
    bytes = fromB64url(c.slice(CODE_PREFIX.length + 1));
    if (kind === 'Z') bytes = await pipeThrough(bytes, new DecompressionStream('deflate-raw'));
    else if (kind !== 'J') throw new Error('kind');
  } catch {
    throw new Error('The code is damaged or cut short. Copy the whole code and try again.');
  }
  let d: Partial<SaveData>;
  try {
    d = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error('The code is damaged or cut short. Copy the whole code and try again.');
  }
  if (!d || typeof d !== 'object' || d.v !== 1) throw new Error('This code is from a version of Fathomlight this one cannot read.');
  if (!Number.isFinite(d.playSeconds) || d.playSeconds! < 0 || !d.bag || typeof d.bag !== 'object' ||
      !Array.isArray(d.scans) || (d.gear !== undefined && !Array.isArray(d.gear)) ||
      [d.pieces, d.creatures].some(list => list !== undefined &&
        (!Array.isArray(list) || list.some(item => !item || typeof item !== 'object')))) {
    throw new Error('This save is incomplete or damaged. Export it again on the other device.');
  }
  return d;
}

/** Replace this device's save with one read from a code (the old one is kept as a backup). */
export function importSave(d: Partial<SaveData>): boolean {
  try {
    const old = localStorage.getItem(KEY);
    if (old) localStorage.setItem(BACKUP_KEY, old);
    localStorage.setItem(KEY, JSON.stringify(d));
    saveLocked = true;
    return true;
  } catch {
    return false;
  }
}

/** One line for a button that goes back to an earlier save. */
export function saveLabel(d: { savedAt: number; playSeconds: number }): string {
  const m = Math.floor(d.playSeconds / 60);
  return `${d.savedAt ? new Date(d.savedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Earlier save'} · ${Math.floor(m / 60)}h\u00a0${m % 60}m\u00a0played`;
}

export type BackupSlot = 'backup' | 'recent' | 'older' | 'ground';
const slotKey = (s: BackupSlot): string => (s === 'backup' ? BACKUP_KEY : s === 'ground' ? GROUND_KEY : AUTO_KEYS[s]);

/** The earlier saves on this device that open, newest first. */
export function listBackups(): { slot: BackupSlot; savedAt: number; playSeconds: number }[] {
  const out: { slot: BackupSlot; savedAt: number; playSeconds: number }[] = [];
  for (const slot of ['backup', 'recent', 'older', 'ground'] as const) {
    try {
      const raw = localStorage.getItem(slotKey(slot));
      const d = raw ? readSave(raw, 0, 0) : null;
      if (d && !out.some((o) => o.savedAt === d.savedAt)) out.push({ slot, savedAt: d.savedAt, playSeconds: d.playSeconds });
    } catch {
      /* storage blocked */
    }
  }
  return out.sort((a, b) => b.savedAt - a.savedAt);
}

/** Go back to an earlier save. The current one becomes the backup (or is set aside, if it could not be opened). */
export function restoreBackup(slot: BackupSlot = 'backup'): boolean {
  try {
    const b = localStorage.getItem(slotKey(slot));
    if (!b) return false;
    const cur = localStorage.getItem(KEY);
    if (cur) localStorage.setItem(readSave(cur, 0, 0) ? BACKUP_KEY : UNREADABLE_KEY, cur);
    localStorage.setItem(KEY, b);
    saveLocked = true;
    return true;
  } catch {
    return false;
  }
}

/** The text of a save that would not open, to keep as a file. */
export function unreadableSave(): string | null {
  try {
    return localStorage.getItem(saveHeld ? KEY : UNREADABLE_KEY);
  } catch {
    return null;
  }
}

/** The player chose to begin again: keep the unreadable save under its own name, then let saving resume. */
export function setAsideUnreadable(): boolean {
  if (!saveHeld) return true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) localStorage.setItem(UNREADABLE_KEY, raw);
    localStorage.removeItem(KEY);
    saveHeld = false;
    return true;
  } catch {
    return false;
  }
}
