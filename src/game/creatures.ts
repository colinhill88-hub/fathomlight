import { TRUSTED_BOND } from './state';
import { BaseLayout, isDone, isTankKind, Placed } from './base';
import { petrelYield } from './petrel';
import { isRidingOut, pruneRiders } from './riders';
import { CreatureData, JarData, MaterialId, MATERIAL_ORDER, MATERIALS, PlantId, SaveData, SpeciesId, TankData } from './state';
import { addFine } from './fine';
import { glassBonus, helperCount, scrubbed } from './helpers';
import { EAT_BELOW, MASH_FED, NURSERY_TROUGH, TRAY_CAP, trayCount, whorlMult } from './factory';
import { CARE_MAX, CHOIR_FIRST, CHOIR_PITY_GUARANTEE, ensureTraits, inherit, isRare, RADIANT_MAKE, traitsOf, wildForms, wildTraits, type InheritOpts, type Traits } from './traits';

/**
 * Creature care (milestone 4). No drawing here, just the rules.
 *
 * Creatures are collected young (or as eggs) in the specimen jar and put in
 * a creature tank at the base. Each one has three needs, all 0..1 where 1 is
 * best, as DESIGN.md asks:
 *  - Fed: drops slowly; kelp flakes (1 kelp fibre per feed) fill it.
 *  - Comfort: what the tank is like for this species (its favourite plant,
 *    the right company, no tank-mate it dislikes, power, not overcrowded).
 *    It drifts towards that over about a minute.
 *  - Water quality: shared by the tank; every creature dirties it, a filter
 *    pump joined to the tank keeps it clean, and Clean tank scrubs it by hand.
 *
 * A creature whose needs stay met grows up, glows brighter and then makes a
 * material for the base now and then. If a need falls very low it gets sleepy
 * (dim and slow) and does none of that until the need is met. Neglect costs
 * only production: there is no countdown and no lasting harm (Colin, Dec 22, 2026).
 *
 * Everything runs on play time, like regrowing materials, so closing the app
 * never lets anything starve.
 */

export interface SpeciesDef {
  id: SpeciesId;
  name: string;
  /** Name of the young (or egg clutch) in the jar. */
  youngName: string;
  eggName: string;
  /** Where it lives in the wild. */
  home: string;
  /** Preferred micro-habitat inside the Grand Sanctuary: rocky shelter cove or sunlit open water. */
  habitat: 'shelter' | 'open';
  plant: PlantId;
  /**
   * 'same': likes others of its kind. 'any': likes any tank-mate. 'space':
   * needs room to drift: content while its tank is no more than half full
   * (Colin, Nov 22, 2026: scales with the tank, see `driftRoom`). 'clients' (milestone 7, the lantern shrimp): content
   * when it has another species to clean. 'peace' (P26b): content while nothing it dislikes is there.
   * One like or one dislike per species, never both, so a tank reads at a glance.
   */
  company: 'same' | 'any' | 'space' | 'clients' | 'peace';
  dislikes: SpeciesId[];
  makes: MaterialId;
  makesText: string;
  /** Scanner log id needed before the diver knows how to collect and keep it. */
  scan: string;
}

export const SPECIES: Record<SpeciesId, SpeciesDef> = {
  glowfin: {
    id: 'glowfin',
    name: 'Glowfin',
    youngName: 'glowfin fry',
    eggName: 'glowfin egg clutch',
    home: 'the dark grotto under the ledge',
    habitat: 'shelter',
    plant: 'coral',
    company: 'same',
    dislikes: [],
    makes: 'quartz',
    makesText: 'nibbles crystal grit off the tank rocks and leaves clean quartz',
    scan: 'glowfin',
  },
  puffcap: {
    id: 'puffcap',
    name: 'Puffcap',
    youngName: 'young puffcap',
    eggName: 'puffcap polyp',
    home: 'the open water over the drop-off',
    habitat: 'open',
    plant: 'kelp',
    company: 'peace',
    dislikes: ['crab'],
    makes: 'fibre',
    makesText: 'sheds tough threads from its frill that twist into kelp fibre',
    scan: 'puffcap',
  },
  ray: {
    id: 'ray',
    name: 'Dapple ray',
    youngName: 'young dapple ray',
    eggName: 'dapple ray egg case',
    home: 'the seagrass meadow on the east plateau',
    habitat: 'open',
    plant: 'grass',
    company: 'any',
    dislikes: [],
    makes: 'copper',
    makesText: 'sifts the tank sand and turns up copper grit',
    scan: 'ray',
  },
  // Milestone 7: the kelp forest. Curious but wary (DESIGN.md, Art direction).
  crab: {
    id: 'crab',
    name: 'Tinker crab',
    youngName: 'young tinker crab',
    eggName: 'tinker crab egg sponge',
    home: 'the holdfasts of the kelp forest',
    habitat: 'shelter',
    plant: 'bladder',
    company: 'any',
    dislikes: [],
    makes: 'scrap',
    makesText: 'picks rust flakes and metal grit off its shell and the tank frame, and drops them as scrap',
    scan: 'crab',
  },
  shrimp: {
    id: 'shrimp',
    name: 'Lantern shrimp',
    youngName: 'young lantern shrimp',
    eggName: 'lantern shrimp eggs',
    home: 'the shaded rock of the kelp forest',
    habitat: 'shelter',
    plant: 'lumen',
    company: 'clients',
    dislikes: [],
    makes: 'moss',
    makesText: 'grazes the tank glass and leaves tufts of lumen moss',
    scan: 'shrimp',
  },
  // Milestone 10: the trench (Colin: a new trench creature acts as the key there).
  snail: {
    id: 'snail',
    name: 'Cinder snail',
    youngName: 'young cinder snail',
    eggName: 'cinder snail egg capsules',
    home: 'the vent field in the trench',
    habitat: 'shelter',
    plant: 'lumen',
    company: 'same',
    dislikes: [],
    makes: 'ore',
    makesText: 'grazes mineral crust off the tank rocks and sheds it, cooled, as vent ore',
    scan: 'snail',
  },
  // Phase 22: the trench floor, by the drowned Fulmar.
  eel: {
    id: 'eel',
    name: 'Kiln eel',
    youngName: 'young kiln eel',
    eggName: 'kiln eel egg string',
    home: "the trench floor's east end, past the Fulmar's stern",
    habitat: 'shelter',
    plant: 'lumen',
    company: 'peace',
    dislikes: ['puffcap'],
    makes: 'brass',
    makesText: 'noses through the tank gravel for old metal and polishes it into bright brass fittings',
    scan: 'eel',
  },
  // Phase 22: the sanctum's edge, in the antechamber's pale light.
  horse: {
    id: 'horse',
    name: 'Chime seahorse',
    youngName: 'young chime seahorse',
    eggName: 'chime seahorse brood pouch',
    home: "the antechamber at the sanctum's edge",
    habitat: 'open',
    plant: 'grass',
    company: 'peace',
    dislikes: ['crab'],
    makes: 'bloom',
    makesText: 'hums to the seagrass at night, and now and then a glowing bloom opens where it sleeps',
    scan: 'horse',
  },
};
export const SPECIES_ORDER: SpeciesId[] = ['glowfin', 'puffcap', 'ray', 'crab', 'shrimp', 'snail', 'eel', 'horse'];

/**
 * Pairings (P26b). Three clashes, each with a reason you can picture: tinker crabs snip puffcap
 * ribbons and seahorse filaments, and puffcap threads sting the kiln eel. The lantern shrimp
 * is a cleaner: every tank-mate of another species makes more, and its tank
 * fouls more slowly.
 */
export const CLASH_TEXT: Partial<Record<SpeciesId, (other: string) => string>> = {
  puffcap: (o) => `Ribbons snipped by the ${o}`,
  eel: (o) => `Fin stung by the ${o}'s threads`,
  horse: (o) => `Filaments snipped by the ${o}`,
};
/** Each cleaning lantern shrimp adds this much to a tank-mate's output (another species only)... */
export const CLEAN_BONUS = 0.25;
/** ...and the tank fouls this much more slowly with a shrimp in it. */
export const SHRIMP_CLEAN_WATER = 0.35;

export const PLANTS: Record<PlantId, { name: string; cost: Partial<Record<MaterialId, number>>; scan: string }> = {
  coral: { name: 'Branch coral', cost: { quartz: 1 }, scan: 'coral' },
  kelp: { name: 'Ribbon kelp', cost: { fibre: 1 }, scan: 'kelp' },
  grass: { name: 'Seagrass', cost: { fibre: 1 }, scan: 'grass' },
  bladder: { name: 'Bladder kelp', cost: { resin: 1 }, scan: 'bladder' },
  lumen: { name: 'Lumen moss', cost: { moss: 1 }, scan: 'lumen' },
};
export const PLANT_ORDER: PlantId[] = ['coral', 'kelp', 'grass', 'bladder', 'lumen'];

/**
 * Take a founding pair from the wild, then breed in tanks. A lost
 * founder can be replaced.
 */
export const WILD_CAP = 2;
export function wildAllowed(save: SaveData, sp: SpeciesId): boolean {
  if ((save.wildCaught[sp] ?? 0) < WILD_CAP) return true;
  const founders = save.creatures.filter(c => c.species === sp).length +
    save.nursery.filter(c => c.species === sp).length +
    // Phase 21: resting in the reserve still counts (it would otherwise be a way round the wild's limit).
    (save.reserve ?? []).filter(c => c.species === sp).length +
    Number(save.jar?.species === sp) + Number(save.jar2?.species === sp);
  return founders < WILD_CAP;
}

/**
 * Phase 15: let the newest catch out of the jar (the satchel's slot first).
 * A wild catch no longer counts against the wild's limit, so the right one can
 * be caught instead; a named creature from the tanks is simply gone. Returns
 * what was released (the caller puts a wild one back in the world), or null.
 */
export function releaseFromJar(save: SaveData): JarData | null {
  const slot = save.jar2 ? 'jar2' : save.jar ? 'jar' : null;
  if (!slot) return null;
  const j = save[slot]!;
  if (!j.keep) save.wildCaught[j.species] = Math.max(0, (save.wildCaught[j.species] ?? 0) - 1);
  save[slot] = null;
  if (slot === 'jar' && save.jar2) {
    save.jar = save.jar2;
    save.jar2 = null;
  }
  return j;
}

/**
 * Phase 16 (satchel fix): where the next creature would go. The jar first, then
 * the satchel's second slot if the specimen satchel (SJ-2) is owned. Null when
 * there is no jar at all or every slot Kestrel has is full.
 */
export function jarRoom(save: SaveData): 'jar' | 'jar2' | null {
  if (!save.kit.jar) return null;
  if (!save.jar) return 'jar';
  if (!save.jar2 && save.gear.includes('satchel')) return 'jar2';
  return null;
}

/** Put a creature in the first free slot. False (and nothing changes) when there is no room. */
export function putInJar(save: SaveData, j: JarData): boolean {
  const slot = jarRoom(save);
  if (!slot) return false;
  save[slot] = j;
  return true;
}

/**
 * Take the jar's creature out (oldest first) and move the satchel's catch up at
 * once, so a second deposit is offered straight away, indoors or out.
 */
export function takeFromJar(save: SaveData): JarData | null {
  const j = save.jar ?? null;
  if (!j) return null;
  save.jar = save.jar2 ?? null;
  save.jar2 = null;
  return j;
}

/**
 * Creatures the Sanctuary tank holds, eggs included (P26b, Colin, Dec 21, 2026: limited room again,
 * so who lives there is a choice; the rest rest in the reserve, which needs no care). Index =
 * TankData.level: older saves that fitted an extension or display kit keep the extra room. A tank
 * that already holds more keeps everyone: it only takes no more until there is room.
 */
export const TANK_ROOM = [12, 18, 24];
/** A tank's level: 0 as built, 1 extended, 2 the display aquarium (Grand tanks only). */
export function tankLevel(save: SaveData | undefined, id: number): number {
  return Math.max(0, Math.floor(save?.tankData[String(id)]?.level ?? 0));
}
/** How many creatures (and eggs) this tank holds. */
export function tankCapacity(_layout: BaseLayout, id: number, save?: SaveData): number {
  return TANK_ROOM[Math.min(TANK_ROOM.length - 1, tankLevel(save, id))];
}
/** No room for another creature or egg. */
export function tankFull(save: SaveData, layout: BaseLayout, id: number): boolean {
  return creaturesIn(save, id).length >= tankCapacity(layout, id, save);
}
/** Occupancy in words: "5/12". */
export function formatTankRoom(count: number, capacity: number): string {
  return `${count}/${capacity}`;
}
/** What to say when a tank takes no more. */
export const TANK_FULL = 'The Sanctuary tank is full. Rest a creature in the reserve to make room.';
/** Each species' one like or dislike, in a few words. */
export function companyText(species: SpeciesId): string {
  const sp = SPECIES[species];
  if (sp.dislikes.length) return `Dislikes ${sp.dislikes.map((d) => `${SPECIES[d].name.toLowerCase()}s`).join(' and ')}`;
  if (sp.company === 'same') return `Likes another ${sp.name.toLowerCase()}`;
  if (sp.company === 'clients') return 'Likes another species to clean';
  return sp.company === 'space' ? 'Likes room to drift' : 'Likes any tank-mate';
}
/** The species already in this tank that would clash with a newcomer, either way round. */
export function clashesIn(save: SaveData, tankId: number, species: SpeciesId): SpeciesId[] {
  const here = new Set(creaturesIn(save, tankId).map((c) => c.species));
  return SPECIES_ORDER.filter((o) => here.has(o) && (SPECIES[species].dislikes.includes(o) || SPECIES[o].dislikes.includes(species)));
}
/** Shown before a creature goes in: its one like or dislike, and whether this tank suits it. */
export function fitNote(save: SaveData, tankId: number, species: SpeciesId): ComfortNote {
  const [other] = clashesIn(save, tankId, species);
  if (other) {
    const [hurt, by] = SPECIES[species].dislikes.includes(other) ? [species, other] : [other, species];
    return { good: false, text: `${SPECIES[hurt].name}s dislike ${SPECIES[by].name.toLowerCase()}s, and one lives here` };
  }
  const sp = SPECIES[species];
  const mates = creaturesIn(save, tankId).filter((c) => c.stage !== 'egg');
  const met = sp.company === 'same' ? mates.some((c) => c.species === species)
    : sp.company === 'clients' ? mates.some((c) => c.species !== species)
    : sp.company === 'any' ? mates.length > 0 : true;
  return { good: met, text: `${companyText(species)}${sp.dislikes.length ? ' (none here)' : met ? ' (here already)' : ' (none here yet)'}` };
}
/**
 * P26b, once per save: creatures already sharing a tank when likes and dislikes came back are used
 * to each other, so nobody's tank turns unhappy because of the update.
 */
export function settleOldMates(save: SaveData): boolean {
  if (save.tips.includes('mates:v1')) return false;
  for (const c of save.creatures) if (c.tank >= 0) c.easy = true;
  save.tips.push('mates:v1');
  return true;
}
/** Is this the display aquarium? Always true for the unified Grand Sanctuary Tank. */
export function isDisplay(save: SaveData, layout: BaseLayout, id: number): boolean {
  void save;
  return layout.pieces.find((p) => p.id === id)?.kind === 'gtank';
}
/** Tank-size upgrade kits removed for the unified Grand Sanctuary Tank. */
export function nextUpgrade(_save: SaveData, _layout: BaseLayout, _id: number): { kit: 'tankkit' | 'displaykit'; to: number } | { blocked: string } {
  return { blocked: 'The Sanctuary tank has no more upgrades' };
}
/** Fit the next upgrade from a carried kit. Null when done, or why not. */
export function upgradeTank(save: SaveData, layout: BaseLayout, id: number): string | null {
  const up = nextUpgrade(save, layout, id);
  if ('blocked' in up) return up.blocked;
  const field = up.kit === 'tankkit' ? 'tankKits' : 'displayKits';
  if ((save[field] ?? 0) <= 0) return up.kit === 'tankkit' ? 'Needs a tank extension kit TX-1 from the Workshop' : 'Needs a display refit kit DR-1 from the Workshop';
  save[field] = (save[field] ?? 0) - 1;
  tankDataFor(save, id).level = tankLevel(save, id) + 1;
  return null;
}
/** Decorations a tank has room for: expanded for the unified Grand Sanctuary Tank. */
export function decorSlots(save: SaveData, layout: BaseLayout, id: number): number {
  const grand = layout.pieces.find((p) => p.id === id)?.kind === 'gtank';
  const lv = tankLevel(save, id);
  if (grand && lv >= 2) return 12;
  return (grand ? 8 : 6) + (lv >= 1 ? 2 : 0);
}
/**
 * How many creatures a tank can hold while a puffcap still has room to drift
 * (Colin, Nov 22, 2026): half its capacity, so it scales with the tank. A
 * small tank keeps 2 as before, a Grand tank 4, and bigger or upgraded tanks more.
 */
export function driftRoom(capacity: number): number {
  return Math.max(2, Math.floor(capacity / 2));
}
/** Tanks one filter pump can keep clean. */
export const TANKS_PER_FILTER = 2;
/** Kelp fibre per feed (it is ground into flakes). */
export const FEED_COST: MaterialId = 'fibre';

// Rates, per second of play. Single numbers, easy to tune after Colin plays.
/** Full to empty in about 21 minutes (Colin, after Session B: smaller creatures eat less; was 15). */
export const HUNGER_RATE = 1 / 1300;
/** Hunger stops here: a sleeper is no worse off for waiting, and one meal always sets it working again. */
export const HUNGER_FLOOR = 0.2;
/** How much one feed adds. */
export const FEED_AMOUNT = 0.6;
/**
 * Each creature dirties its tank this fast: one alone takes an hour. (Colin, after Session B:
 * creatures are smaller and tanks hold three times as many, so each dirties a third as much;
 * a full tank fouls about as fast as a full tank did before.)
 */
export const DIRT_RATE = 1 / 3600;
/** A filter pump cleans at this rate (scaled for the unified Grand Sanctuary Tank). */
export const FILTER_RATE = 1 / 80;
/** One Clean tank scrub. */
export const CLEAN_AMOUNT = 0.4;
/** One juvenile with its own plant can weather a full outing between care visits. */
const SHELTER_USE = 0.6;
/** Below this, a need makes the creature sleepy. */
export const SLEEPY_BELOW = 0.25;
/** Needs at or above this let it grow and make materials. */
export const HAPPY_AT = 0.6;
/**
 * After milestone 12 (Colin: "planting feels pointless"): comfort has a higher
 * bar. A tank starts at 50% comfort and company adds 20%, so without the
 * species' plant (+30%) a creature can't reach it. Food and water keep the 60% bar.
 */
export const COMFORT_HAPPY = 0.75;
/** Do all three needs clear their bars? */
function needsMet(save: SaveData, c: CreatureData): boolean {
  const w = tankDataFor(save, c.tank).water;
  return c.fed >= HAPPY_AT && w >= HAPPY_AT && c.comfort >= COMFORT_HAPPY;
}
/** Young to grown, with needs met (8 minutes; P28a, Dec 21, 2026: was 12). */
export const GROW_SECONDS = 480;
/** P28a: one that fully trusts Kestrel grows this much faster. */
export const TRUST_GROW = 0.5;
/** Seconds for this young creature to grow up from nothing, at its present trust. */
export function growSeconds(c: CreatureData): number {
  return GROW_SECONDS / (1 + TRUST_GROW * Math.min(1, c.bond ?? 0));
}
/** Egg to young, in any tank (90 seconds). */
export const HATCH_SECONDS = 90;
/** A grown, happy creature makes one material this often (4 minutes), before bonuses. */
export const MAKE_SECONDS = 240;
/**
 * Milestone 5: output scales with how many happy creatures and tanks the
 * base has. Each happy tank-mate adds this much (a shoal works together)...
 */
export const SHOAL_BONUS = 0.15;
/** The shoal bonus stops growing at seven happy tank-mates (a full Grand tank's worth before tanks grew). */
export const SHOAL_MAX = 1.05;
/** ...and each other thriving tank in the base adds this much (a healthy reef), */
export const REEF_BONUS = 0.1;
/** up to this. A tank thrives with at least two grown, happy creatures. */
export const REEF_MAX = 0.5;

/** P27a: a fully trusting creature makes this much more. */
export const TRUST_MAKE = 0.5;
/** ...and a radiant one that knows Kestrel at all makes this much more of its output fine. */
export const RADIANT_FINE = 0.1;

/**
 * P27a: how much of what it makes is fine (0..1): its trust times the tank's Harmony stars out of five. Hand-feeding and
 * play raise the first, looking after the tank the second, so both kinds of care reach the factory.
 */
export function fineShare(save: SaveData, c: CreatureData, harmony = tankHarmony(save, c.tank)): number {
  const trust = Math.min(1, c.bond ?? 0);
  if (c.stage !== 'grown' || !trust) return 0;
  return Math.min(1, (trust * harmony.stars) / 5 + (traitsOf(c).radiant ? RADIANT_FINE : 0));
}

/** It has just made a piece: is it a fine one? Its share adds up, so 40% is two in every five, never luck. */
function finishPiece(save: SaveData, c: CreatureData, share: number): boolean {
  c.fine = (c.fine ?? 0) + share;
  if (c.fine < 0.999) return false;
  c.fine = Math.max(0, c.fine - 1);
  addFine(save, SPECIES[c.species].makes);
  return true;
}

/** Is this creature happy enough to grow and make things? */
export function isHappy(save: SaveData, c: CreatureData): boolean {
  return c.stage !== 'egg' && needsMet(save, c);
}

/** Waiting on a need. Young in the Creature room (tank -1) only have food; the reserve (-2) needs no care. */
export function isSleepy(save: SaveData, c: CreatureData): boolean {
  if (c.stage === 'egg' || c.tank === -2) return false;
  return (c.tank === -1 ? c.fed : worstNeed(save, c).value) < SLEEPY_BELOW;
}

/** Tanks with at least two grown, happy creatures. */
export function thrivingTanks(save: SaveData, layout: BaseLayout): Set<number> {
  const out = new Set<number>();
  for (const t of tanks(layout)) if (creaturesIn(save, t.id).filter((c) => c.stage === 'grown' && isHappy(save, c)).length >= 2) out.add(t.id);
  return out;
}

export interface TankHarmony {
  /** 0 if empty, 1..5 stars when occupied. */
  stars: number;
  /** Extra care-power bonus towards rare breeding odds (0..0.40). */
  rareBonus: number;
  /** Extra material production multiplier (0..0.32). */
  yieldBonus: number;
  flora: boolean;
  decor: boolean;
  thriving: boolean;
  showcase: boolean;
  nextTip: string | null;
}

/**
 * Tank Harmony / Showcase Rating (★–★★★★★): matching biome flora, 2+ painted
 * decorations, thriving care, and rare/diverse residents each add a star and
 * boost both rare-trait breeding odds and material production speed.
 */
export function tankHasPlant(td: TankData, p: PlantId): boolean {
  return td.plant === p || td.plant2 === p || !!td.sanctuaryPlants?.includes(p);
}

/** Gather all creatures, plants, and decor from other tanks into one unified Sanctuary tank (save-safe). */
export function gatherAllIntoSanctuary(save: SaveData, layout: BaseLayout, targetId: number): number {
  // Older bases with several tanks fold into one: everyone comes along, whatever its room.
  const cap = Infinity;
  const td = tankDataFor(save, targetId);
  td.sanctuaryPlants ??= [];
  if (td.plant && !td.sanctuaryPlants.includes(td.plant)) td.sanctuaryPlants.push(td.plant);
  if (td.plant2 && !td.sanctuaryPlants.includes(td.plant2)) td.sanctuaryPlants.push(td.plant2);
  let moved = 0;
  for (const c of save.creatures) {
    if (c.tank !== targetId && creaturesIn(save, targetId).length < cap) {
      c.tank = targetId;
      moved++;
    }
  }
  for (const t of tanks(layout)) {
    if (t.id === targetId) continue;
    const otd = tankDataFor(save, t.id);
    for (const p of [otd.plant, otd.plant2, ...(otd.sanctuaryPlants ?? [])]) {
      if (p && !td.sanctuaryPlants.includes(p)) td.sanctuaryPlants.push(p);
    }
    if (otd.decor?.length) {
      td.decor ??= [];
      for (const d of otd.decor) if (!td.decor.includes(d) && td.decor.length < 12) td.decor.push(d);
    }
  }
  return moved;
}

export function tankHarmony(save: SaveData, tankId: number, precomputedAll?: CreatureData[]): TankHarmony {
  const here = (precomputedAll ?? creaturesIn(save, tankId)).filter((c) => c.stage !== 'egg');
  if (!here.length) {
    return { stars: 0, rareBonus: 0, yieldBonus: 0, flora: false, decor: false, thriving: false, showcase: false, nextTip: 'Add a creature to start building Harmony.' };
  }
  const td = tankDataFor(save, tankId);
  const flora = here.some((c) => tankHasPlant(td, SPECIES[c.species].plant));
  const decorCount = (td.sanctuaryDecor?.length ?? 0) || (td.decor?.length ?? 0);
  const decor = decorCount >= 2;
  const thriving = td.water >= 0.72 && here.every((c) => c.fed >= 0.65 && c.comfort >= 0.65);
  const speciesCount = new Set(here.map((c) => c.species)).size;
  const showcase =
    speciesCount >= 3 ||
    here.some((c) => {
      const tr = traitsOf(c);
      return isRare(tr) || !!tr.radiant || !!tr.heirloom || !!tr.choir;
    });
  const stars = 1 + (flora ? 1 : 0) + (decor ? 1 : 0) + (thriving ? 1 : 0) + (showcase ? 1 : 0);
  const rareBonus = (stars - 1) * 0.1;
  const yieldBonus = (stars - 1) * 0.08;
  let nextTip: string | null = null;
  if (!flora) nextTip = 'A plant they like adds a star';
  else if (!decor) nextTip = decorCount === 1 ? 'One more decoration adds a star' : 'Two decorations add a star';
  else if (!thriving) nextTip = 'Food and clean water add a star';
  else if (!showcase) nextTip = 'A rare creature or a third species adds a star';
  return { stars, rareBonus, yieldBonus, flora, decor, thriving, showcase, nextTip };
}

/**
 * How fast a grown creature makes its material, in items per minute, and
 * the parts of that number for the readouts. Zero unless it is happy.
 */
export function makeRate(
  save: SaveData,
  layout: BaseLayout,
  c: CreatureData,
  thriving = thrivingTanks(save, layout),
  precomputedAll?: CreatureData[],
  precomputedHarmony?: TankHarmony,
): { perMin: number; shoal: number; reef: number; whorl: number; clean: number; radiant: number; harmony: number; trust: number; glass: number } {
  const inTank = precomputedAll ?? creaturesIn(save, c.tank);
  const happyMates = inTank.filter((m) => m.id !== c.id && isHappy(save, m));
  const mates = happyMates.length;
  const shoal = Math.min(SHOAL_MAX, SHOAL_BONUS * mates);
  // Milestone 7: lantern shrimp clean their tank-mates of other species.
  const clean = c.species === 'shrimp' ? 0 : CLEAN_BONUS * happyMates.filter((m) => m.species === 'shrimp').length;
  const reef = Math.min(REEF_MAX, REEF_BONUS * (thriving.size - (thriving.has(c.tank) ? 1 : 0)));
  const whorl = whorlMult(save, c.tank);
  const harmony = (precomputedHarmony ?? tankHarmony(save, c.tank, inTank)).yieldBonus;
  // Out riding in KS-1: nothing at home.
  const base = c.stage === 'grown' && isHappy(save, c) && !isRidingOut(save, c) ? 60 / MAKE_SECONDS : 0;
  // Milestone 9: a radiant creature makes a quarter more.
  const radiant = traitsOf(c).radiant ? RADIANT_MAKE : 1;
  const trust = TRUST_MAKE * Math.min(1, c.bond ?? 0);
  // Clear glass lets the light in (polish it by hand, or keep a rust tick).
  const glass = glassBonus(glassDirt(save, c.tank), helperCount(save, 'tick'));
  // Beyond Earth: the Petrel's spare navigation lenses focus the tank lamps.
  return { perMin: base * (1 + trust) * (1 + shoal + clean) * (1 + reef) * (1 + harmony) * (1 + glass) * whorl * radiant * petrelYield(save) * songYield(save), shoal, reef, whorl, clean, radiant, harmony, trust, glass };
}

/** Linnea's song (one of her order rewards): while she hums over the radio, creatures make half as much again. */
export const SONG_BONUS = 0.5;
export function songYield(save: SaveData): number {
  return (save.orders?.songUntil ?? 0) > save.playSeconds ? 1 + SONG_BONUS : 1;
}

export function tankDataFor(save: SaveData, tankId: number): TankData {
  const k = String(tankId);
  if (!save.tankData[k]) save.tankData[k] = { water: 1, plant: null };
  return save.tankData[k];
}

export function creaturesIn(save: SaveData, tankId: number): CreatureData[] {
  return save.creatures.filter((c) => c.tank === tankId);
}

/** Finished creature tanks, west to east. */
export function tanks(layout: BaseLayout): Placed[] {
  return layout.pieces.filter((p) => isTankKind(p.kind) && isDone(p)).sort((a, b) => a.gx - b.gx || a.gy - b.gy);
}

/** Tank number shown to the player (1 = the westmost). */
/** What the panels call a tank: "Tank", or "Tank 2" once there are several. */
export function tankName(layout: BaseLayout, tankId: number): string {
  return tanks(layout).length > 1 ? `Tank ${tankNumber(layout, tankId)}` : 'Tank';
}
export function tankNumber(layout: BaseLayout, tankId: number): number {
  return tanks(layout).findIndex((t) => t.id === tankId) + 1;
}

/**
 * Each finished, powered filter serves up to two tanks through connected
 * collars. The Sanctuary can use several pumps as its population grows.
 */
export function tankFilters(layout: BaseLayout): Map<number, number> {
  const out = new Map<number, number>();
  const done = new Set(layout.pieces.filter(isDone).map((p) => p.id));
  const byId = new Map(layout.pieces.map((p) => [p.id, p]));
  for (const f of layout.pieces) {
    if (f.kind !== 'filter' || !done.has(f.id) || !layout.powered.has(f.id)) continue;
    let served = 0;
    const seen = new Set([f.id]);
    let ring = [f.id];
    while (ring.length && served < TANKS_PER_FILTER) {
      const next: number[] = [];
      for (const id of ring)
        for (const n of layout.links.get(id) ?? []) {
          if (seen.has(n) || !done.has(n)) continue;
          seen.add(n);
          next.push(n);
          const kind = byId.get(n)?.kind;
          if (kind && isTankKind(kind) && (kind === 'gtank' || !out.has(n)) && served < TANKS_PER_FILTER) {
            out.set(n, (out.get(n) ?? 0) + 1);
            served++;
          }
        }
      ring = next;
    }
  }
  return out;
}

export function filteredTanks(layout: BaseLayout): Set<number> {
  return new Set(tankFilters(layout).keys());
}

export interface ComfortNote {
  text: string;
  good: boolean;
}

/** What comfort this creature would settle at in its tank, and why. */
export function comfortTarget(save: SaveData, layout: BaseLayout, c: CreatureData, precomputedAll?: CreatureData[]): { target: number; notes: ComfortNote[] } {
  const sp = SPECIES[c.species];
  const td = tankDataFor(save, c.tank);
  const all = precomputedAll ?? creaturesIn(save, c.tank);
  const mates = all.filter((m) => m.id !== c.id && m.stage !== 'egg');
  const notes: ComfortNote[] = [];
  let t = 0.5;
  const plantLabel = PLANTS[sp.plant].name;
  if (tankHasPlant(td, sp.plant)) {
    t += 0.3;
    notes.push({
      text: sp.habitat === 'shelter' ? `${plantLabel} to shelter in` : `${plantLabel} along the open swim lane`,
      good: true,
    });
  } else {
    notes.push({
      text: sp.habitat === 'shelter' ? `Wants ${plantLabel.toLowerCase()} for shelter` : `Wants ${plantLabel.toLowerCase()} by the open swim lane`,
      good: false,
    });
  }
  if (sp.company === 'same') {
    const same = mates.some((m) => m.species === c.species);
    if (same) t += 0.2;
    notes.push({ text: same ? `Company of another ${sp.name.toLowerCase()}` : `Lonely: likes another ${sp.name.toLowerCase()}`, good: same });
  } else if (sp.company === 'any') {
    if (mates.length) t += 0.2;
    notes.push({ text: mates.length ? 'Has tank-mates to follow' : 'Lonely: likes any tank-mate', good: mates.length > 0 });
  } else if (sp.company === 'clients') {
    const clients = mates.filter((m) => m.species !== c.species).length;
    if (clients) t += 0.2;
    notes.push({ text: clients ? 'Has tank-mates to clean' : 'Idle: likes another species to clean', good: clients > 0 });
  } else if (sp.company === 'peace') {
    if (c.easy || !mates.some((m) => sp.dislikes.includes(m.species))) {
      t += 0.2;
      notes.push({ text: `No ${sp.dislikes.map((d) => SPECIES[d].name.toLowerCase()).join(' or ')} to bother it`, good: true });
    }
  } else {
    const room = driftRoom(tankCapacity(layout, c.tank, save));
    const roomy = mates.length + 1 <= room;
    if (roomy) t += 0.2;
    notes.push({ text: roomy ? 'Room to drift' : `Crowded: likes space to drift (at most ${room} in this tank)`, good: roomy });
  }
  if (c.species !== 'shrimp' && mates.some((m) => m.species === 'shrimp')) notes.push({ text: 'Kept clean by the lantern shrimp (more output)', good: true });
  const bad = c.easy ? [] : mates.filter((m) => sp.dislikes.includes(m.species));
  if (bad.length) {
    // Enough to stop it growing or making anything, never enough by itself to make it sleepy.
    t -= 0.2;
    const other = SPECIES[bad[0].species].name.toLowerCase();
    notes.push({ text: (CLASH_TEXT[c.species] ?? ((o: string) => `Bothered by the ${o}`))(other), good: false });
  }
  if (!layout.powered.has(c.tank)) {
    t -= 0.4;
    notes.push({ text: 'Tank has no power: no light or flow', good: false });
  }
  return { target: Math.max(0, Math.min(1, t)), notes };
}

/** The lowest of the three needs, and which one it is. */
export function worstNeed(save: SaveData, c: CreatureData): { value: number; which: 'fed' | 'comfort' | 'water' } {
  const w = tankDataFor(save, c.tank).water;
  let v = c.fed;
  let which: 'fed' | 'comfort' | 'water' = 'fed';
  if (c.comfort < v) {
    v = c.comfort;
    which = 'comfort';
  }
  if (w < v) {
    v = w;
    which = 'water';
  }
  return { value: v, which };
}

/** A one-line status, like the concept art's "Hungry. Lantern is dimming." */
export function statusLine(save: SaveData, c: CreatureData): string {
  if (c.stage === 'egg') return `Egg: hatching in about ${Math.max(1, Math.ceil((1 - c.growth) * HATCH_SECONDS))} s.`;
  const sp = SPECIES[c.species];
  const w = worstNeed(save, c);
  const glowWord =
    c.species === 'glowfin' ? 'Lantern' : c.species === 'puffcap' ? 'Spots are' : c.species === 'crab' ? 'Eyes are' : c.species === 'shrimp' ? 'Lights are' : c.species === 'snail' ? 'Seams are' : c.species === 'eel' ? 'Embers are' : c.species === 'horse' ? 'Crown is' : 'Dapples are';
  const what = { fed: 'Hungry', comfort: 'Unsettled', water: 'Water is dirty' }[w.which];
  if (isSleepy(save, c)) return `Sleepy: ${what.toLowerCase()}. ${glowWord === 'Lantern' ? 'Lantern is' : glowWord} dim.`;
  if (w.value < 0.45) return `${what}. ${glowWord === 'Lantern' ? 'Lantern is' : glowWord} dimming.`;
  if (c.stage === 'young')
    return needsMet(save, c)
      ? `Healthy and growing: ${Math.floor(c.growth * 100)}% grown.`
      : c.comfort < COMFORT_HAPPY && c.fed >= HAPPY_AT && tankDataFor(save, c.tank).water >= HAPPY_AT
        ? `Settling in. Needs ${Math.round(COMFORT_HAPPY * 100)}% comfort to grow. ${tankHasPlant(tankDataFor(save, c.tank), sp.plant) ? 'It has its plant, so give it time.' : `Plant ${PLANTS[sp.plant].name.toLowerCase()}. One youngster with its own plant uses food and clean water more slowly.`}`
        : `Settling in. Needs food and water above ${Math.round(HAPPY_AT * 100)}% to grow.`;
  return needsMet(save, c)
    ? `Grown and thriving. It ${sp.makesText}.`
    : c.comfort < COMFORT_HAPPY && w.value >= HAPPY_AT
      ? `Grown, but not comfortable enough to make ${MATERIALS[sp.makes].name.toLowerCase()} (needs ${Math.round(COMFORT_HAPPY * 100)}% comfort).`
      : `Grown. Happier, it would make ${MATERIALS[sp.makes].name.toLowerCase()}.`;
}

/** 0..1: how brightly it glows (and how lively it looks). */
export function vigour(save: SaveData, c: CreatureData): number {
  if (c.stage === 'egg') return 0.6;
  const w = worstNeed(save, c).value;
  return Math.max(0.15, Math.min(1, 0.35 + w * 0.65 - (isSleepy(save, c) ? 0.25 : 0))) * (c.stage === 'grown' ? 1 : 0.8);
}

export type CareEvent =
  | { type: 'hatched'; c: CreatureData }
  | { type: 'grown'; c: CreatureData }
  /** It has just dozed off (only on the tick it happens). */
  | { type: 'sleepy'; c: CreatureData; why: 'fed' | 'comfort' | 'water' }
  | { type: 'made'; c: CreatureData; kind: MaterialId; shipped: boolean; fine: boolean }
  | { type: 'laid'; c: CreatureData; parents: [CreatureData, CreatureData] }
  /** P28b: an egg is due but the tank is full (once, when it falls due). */
  | { type: 'egg-held'; c: CreatureData }
  /** P52: a chosen pair has just stopped courting. `c` is the one that needs something. */
  | { type: 'court-paused'; c: CreatureData }
  | { type: 'nursery-hatched'; c: CreatureData; home?: number | 'reserve' | null };

export function careFactor(mult: number): number {
  return 1 + (mult - 1) * 0.5;
}

function whorlCareMult(save: SaveData, tankId: number): number {
  return careFactor(whorlMult(save, tankId));
}

function mashWanted(fed: number): number {
  return fed < EAT_BELOW ? (EAT_BELOW + 0.03 - fed) / MASH_FED : 0;
}

/**
 * Run the needs forward by dt seconds of play.
 */
export function tickCare(save: SaveData, layout: BaseLayout, dt: number, ship?: (tankId: number, material: MaterialId) => boolean): CareEvent[] {
  const ev: CareEvent[] = [];
  pruneRiders(save);
  // Noted before anything changes, so dozing off is told once.
  const wasCourting = chosenPairs(save, layout).filter((pair) => pair.every((c) => isHappy(save, c)));
  const wasSleepy = new Set([...save.creatures, ...save.nursery].filter((c) => isSleepy(save, c)).map((c) => c.id));
  const filters = tankFilters(layout);
  const thriving = thrivingTanks(save, layout);
  const live = new Set(layout.pieces.filter((p) => isTankKind(p.kind)).map((p) => p.id));
  const sheltered = new Set<number>();
  const mashShares = new Map<number, number>();
  const byTank = new Map<number, CreatureData[]>();
  for (const c of save.creatures) {
    let arr = byTank.get(c.tank);
    if (!arr) {
      arr = [];
      byTank.set(c.tank, arr);
    }
    arr.push(c);
  }
  const harmonyByTank = new Map<number, TankHarmony>();
  // Water.
  for (const t of tanks(layout)) {
    const td = tankDataFor(save, t.id);
    const allInTank = byTank.get(t.id) ?? [];
    harmonyByTank.set(t.id, tankHarmony(save, t.id, allInTank));
    const here = allInTank.filter((c) => c.stage !== 'egg');
    const n = here.length;
    const juvenile = here[0];
    const shelter = n === 1 && juvenile.stage === 'young' && tankHasPlant(td, SPECIES[juvenile.species].plant);
    if (shelter) sheltered.add(juvenile.id);
    const cleaner = here.some((c) => c.species === 'shrimp') ? 1 - SHRIMP_CLEAN_WATER : 1;
    // Echo whorls quicken the whole tank: its creatures eat and foul the water faster too (×1.5 / ×2).
    td.glassSoil = scrubbed(Math.min(1, (td.glassSoil ?? 0.12) + dt / 1800), helperCount(save, 'tick'), dt);
    const sparkle = (td.sparkleUntil ?? 0) > save.playSeconds ? SPARKLE_DIRT : 1;
    const whorl = whorlCareMult(save, t.id);
    const exposure = (shelter ? SHELTER_USE : 1) * whorl * dt;
    td.water -= n * DIRT_RATE * cleaner * sparkle * exposure;
    td.water += (filters.get(t.id) ?? 0) * FILTER_RATE * dt;
    td.water = Math.max(0, Math.min(1, td.water));
    const mash = td.mash ?? 0;
    if (mash > 0) {
      // Divide scarce mash by hunger so save order doesn't decide who eats.
      const demand = here.reduce((total, c) => total + mashWanted(Math.max(0, c.fed - HUNGER_RATE * exposure)), 0);
      if (demand > mash) mashShares.set(t.id, mash / demand);
    }
  }
  for (const k of Object.keys(save.tankData)) if (!live.has(Number(k))) delete save.tankData[k];

  for (const c of save.creatures) {
    if (c.stage === 'egg') {
      c.growth += dt / HATCH_SECONDS;
      if (c.growth >= 1) {
        c.stage = 'young';
        c.growth = 0;
        c.fed = Math.max(c.fed, 0.7);
        ev.push({ type: 'hatched', c });
      }
      continue;
    }
    c.fed = Math.max(HUNGER_FLOOR, c.fed - HUNGER_RATE * (sheltered.has(c.id) ? SHELTER_USE : 1) * whorlCareMult(save, c.tank) * dt);
    // Milestone 5: creatures eat from the tank's feed trough (filled by an
    // auto feeder through a feed pipe) whenever they get peckish.
    const trough = tankDataFor(save, c.tank);
    if (c.fed < EAT_BELOW && (trough.mash ?? 0) > 0) {
      const eat = Math.min(trough.mash ?? 0, mashWanted(c.fed) * (mashShares.get(c.tank) ?? 1));
      trough.mash = (trough.mash ?? 0) - eat;
      c.fed = Math.min(1, c.fed + eat * MASH_FED);
    }
    const inTank = byTank.get(c.tank) ?? [];
    const { target } = comfortTarget(save, layout, c, inTank);
    c.comfort += (target - c.comfort) * Math.min(1, dt / 40);
    const happy = needsMet(save, c);
    if (c.stage === 'young' && happy) {
      c.growth += dt / growSeconds(c);
      if (c.growth >= 1) {
        c.stage = 'grown';
        c.growth = 1;
        ev.push({ type: 'grown', c });
      }
    } else if (c.stage === 'grown' && happy) {
      c.make += (makeRate(save, layout, c, thriving, byTank.get(c.tank), harmonyByTank.get(c.tank)).perMin / 60) * dt;
      if (c.make >= 1) {
        const kind = SPECIES[c.species].makes;
        // Leave the item for Collect or the conveyor. If the tray is full,
        // try sending this material on a belt with capacity instead.
        const td = tankDataFor(save, c.tank);
        if (trayCount(td) < TRAY_CAP) {
          td.out ??= {};
          td.out[kind] = (td.out[kind] ?? 0) + 1;
          c.make = 0;
          ev.push({ type: 'made', c, kind, shipped: false, fine: finishPiece(save, c, fineShare(save, c, harmonyByTank.get(c.tank))) });
        } else if (ship?.(c.tank, kind)) {
          c.make = 0;
          ev.push({ type: 'made', c, kind, shipped: true, fine: finishPiece(save, c, fineShare(save, c, harmonyByTank.get(c.tank))) });
        } else c.make = 1;
      }
    }
  }
  tickBreeding(save, layout, dt, ev);
  for (const pair of wasCourting) {
    const sad = pair.find((c) => !isHappy(save, c));
    if (sad) ev.push({ type: 'court-paused', c: sad });
  }
  for (const c of [...save.creatures, ...save.nursery])
    if (!wasSleepy.has(c.id) && isSleepy(save, c)) ev.push({ type: 'sleepy', c, why: c.tank < 0 ? 'fed' : worstNeed(save, c).which });
  return ev;
}

// ---- Milestone 9: breeding (Colin's choices) ----
/** Base cycle for a happy pair. A chosen pair can court without a Hatchery. */
export const BREED_SECONDS = 1080;
export const COURT_SECONDS = 720;

/** Deliberately pairing different patterns rewards hands-on breeding. */
function courtSeconds(pair: [CreatureData, CreatureData] | null): number {
  return pair && traitsOf(pair[0]).pattern !== traitsOf(pair[1]).pattern ? COURT_SECONDS : BREED_SECONDS;
}

export function complementaryGlowfins(a: CreatureData, b: CreatureData): boolean {
  if (a.species !== 'glowfin' || b.species !== 'glowfin') return false;
  const left = traitsOf(a).pattern, right = traitsOf(b).pattern;
  return (left === 0 && right === 1) || (left === 1 && right === 0);
}

/** Plain eggs since the last Choir-touched one, as the odds read it. Until there has been one, the fourth is certain. */
export function choirLuck(save: SaveData): number {
  if (!save.sanctum?.contact) return 0;
  const dry = save.choirDry ?? 0;
  if (dry < CHOIR_FIRST) return dry;
  return hadChoir(save) ? dry : Math.max(dry, CHOIR_PITY_GUARANTEE);
}
/** There has been a Choir-touched creature: here, resting, or gone home. */
const hadChoir = (save: SaveData): boolean =>
  [...save.creatures, ...(save.reserve ?? [])].some((c) => c.traits?.choir) || !!save.sea?.known?.some((k) => k.choir);
/** All four hearts filled. */
export const trustsFully = (c: CreatureData): boolean => (c.bond ?? 0) >= 0.999;
/** P53: the first one need not be luck. Two parents that trust Kestrel with all four hearts bring it with their next egg. */
const trustBrings = (save: SaveData, a: CreatureData, b: CreatureData): boolean => trustsFully(a) && trustsFully(b) && !hadChoir(save);
/** The next egg of these two is Choir-touched for certain. */
export const surelyTouched = (save: SaveData, a: CreatureData, b: CreatureData): boolean => {
  const o = eggOpts(save, a, b);
  return !!o.contact && (o.pity ?? 0) >= CHOIR_PITY_GUARANTEE;
};

/** What else an egg of these two depends on: the same for the preview and the actual egg. */
export function eggOpts(save: SaveData, a: CreatureData, b: CreatureData): InheritOpts {
  const contact = !!save.sanctum?.contact;
  return { contact, pity: contact && trustBrings(save, a, b) ? Math.max(choirLuck(save), CHOIR_PITY_GUARANTEE) : choirLuck(save), newPattern: complementaryGlowfins(a, b) && (save.glowfinMisses ?? 0) >= 2 };
}

/** Use the same tank bonuses for the planner and the actual egg. */
export function eggPower(save: SaveData, a: CreatureData, b: CreatureData): number {
  const care = carePower(save, a, b);
  if (a.tank < 0 || a.tank !== b.tank) return care;
  const tonic = (tankDataFor(save, a.tank).tonicUntil ?? 0) > save.playSeconds;
  return Math.min(CARE_MAX, care + (tonic ? 0.45 : 0) + tankHarmony(save, a.tank).rareBonus);
}
/** Eggs (and young waiting for a home) one Creature room holds. */
export const HATCH_CAP = 4;

/** A full tank takes no more creatures and lays no eggs, but nobody in it suffers for it (P26b). */
export function crowding(_count: number, _capacity: number): number {
  return 1;
}

/**
 * Colin (after Session B): young settle into a home by themselves when they hatch. The best
 * tank with room: the one its parents live in, then a tank with its favourite plant and its
 * own kind; never a tank with a creature it clashes with, or one too full for a puffcap.
 * If no tank suits, it rests in the reserve; if that is full or not built, it waits in the
 * Creature room as before. Returns where it went (null: it waits).
 */
export function settleYoung(save: SaveData, layout: BaseLayout, c: CreatureData): number | 'reserve' | null {
  const sp = SPECIES[c.species];
  let best: { id: number; score: number } | null = null;
  for (const t of tanks(layout)) {
    const here = creaturesIn(save, t.id);
    const cap = tankCapacity(layout, t.id, save);
    if (here.length >= cap) continue;
    if (here.some((m) => sp.dislikes.includes(m.species) || SPECIES[m.species].dislikes.includes(c.species))) continue;
    if (sp.company === 'space' && here.length + 1 > driftRoom(cap)) continue;
    let score = 0;
    if (c.from === t.id) score += 4;
    if (tankDataFor(save, t.id).plant === sp.plant) score += 2;
    if (here.some((m) => m.species === c.species)) score += 1;
    score -= (here.length / cap) * 0.5;
    if (!best || score > best.score) best = { id: t.id, score };
  }
  if (best) {
    save.nursery = save.nursery.filter((x) => x.id !== c.id);
    c.tank = best.id;
    save.creatures.push(c);
    return best.id;
  }
  if (reserveOpen(layout) && (save.reserve?.length ?? 0) < RESERVE_CAP) {
    save.nursery = save.nursery.filter((x) => x.id !== c.id);
    c.tank = -2;
    (save.reserve ??= []).push(c);
    return 'reserve';
  }
  return null;
}

/** Finished, powered Hatcheries. */
export function hatcheries(layout: BaseLayout): Placed[] {
  return layout.pieces.filter((p) => p.kind === 'hatch' && isDone(p) && layout.powered.has(p.id));
}
/** How many eggs and young the base's Hatcheries can still take. */
export function nurseryTroughCap(layout: BaseLayout): number {
  return NURSERY_TROUGH * hatcheries(layout).length;
}

export function nurseryRoom(save: SaveData, layout: BaseLayout): number {
  return HATCH_CAP * hatcheries(layout).length - save.nursery.length;
}
/** Happy grown creatures of a species in a tank (the ones that can breed). */
function breeders(save: SaveData, tankId: number, sp: SpeciesId): CreatureData[] {
  return creaturesIn(save, tankId).filter((c) => c.species === sp && c.stage === 'grown' && isHappy(save, c));
}
/** Pairs of a species in a tank that are ready to breed. */
export function pairsIn(save: SaveData, tankId: number, sp: SpeciesId): number {
  return Math.floor(breeders(save, tankId, sp).length / 2);
}

/** How breeding is going for this creature's kind in its tank, for the care panel. */
export function breedNote(save: SaveData, layout: BaseLayout, c: CreatureData): ComfortNote | null {
  if (c.stage !== 'grown') return null;
  if (!isHappy(save, c)) return { text: `Too unsettled to breed`, good: false };
  if (creaturesIn(save, c.tank).length >= tankCapacity(layout, c.tank, save)) return { text: 'No room for an egg: rest a creature in the reserve', good: false };
  const chosen = chosenPair(save, c.tank, c.species);
  const pairs = hatcheries(layout).length ? pairsIn(save, c.tank, c.species) : 0;
  if (!pairs && !chosen) return { text: `No courting pair: tap one in the tank and choose Mate`, good: false };
  if (chosen && !pairs && !chosen.every(parent => isHappy(save, parent))) {
    return { text: 'Courting paused until both parents are happy', good: false };
  }
  const min = breedMinutes(save, c.tank, c.species, hatcheries(layout).length > 0);
  const mine = chosen?.some((x) => x.id === c.id);
  return { text: `${mine ? 'Courting' : 'A breeding pair here'}: next egg in about ${min} min`, good: true };
}

/**
 * Pairing (Colin, Nov 25, 2026; chosen from a creature's card since P28c; made to take the breeding time, Nov 29): two grown creatures
 * of the same species are chosen as a courting pair. They don't lay at once: the tank's breeding
 * timer keeps its progress, and when it is due the egg
 * comes from the chosen pair. A chosen pair also lets a tank breed without a Creature room.
 */
export function breedPairInTank(
  save: SaveData,
  tankId: number,
  idA: number,
  idB: number,
): { ok: true; minutes: number; species: SpeciesId } | { ok: false; why: string } {
  const pa = save.creatures.find((c) => c.id === idA && c.tank === tankId);
  const pb = save.creatures.find((c) => c.id === idB && c.tank === tankId);
  if (!pa || !pb || pa.id === pb.id) return { ok: false, why: 'Choose two different creatures.' };
  if (pa.species !== pb.species) return { ok: false, why: 'Both creatures must be the same species to pair.' };
  if (pa.stage !== 'grown' || pb.stage !== 'grown') return { ok: false, why: 'Both creatures must be fully grown to breed.' };
  if (pa.fed < 0.55 || pb.fed < 0.55) return { ok: false, why: 'Feed them first — hungry creatures will not court!' };
  const td = tankDataFor(save, tankId);
  const was = td.pairs?.[pa.species];
  (td.pairs ??= {})[pa.species] = [pa.id, pb.id];
  // A new pair keeps the timer's progress (the tank was already working toward an egg).
  if (!was && td.breed?.[pa.species] === undefined) (td.breed ??= {})[pa.species] = 0;
  return { ok: true, minutes: breedMinutes(save, tankId, pa.species, false, [pa, pb]), species: pa.species };
}

/** The chosen courting pair of a species in a tank, if both are still there and grown. */
export function chosenPair(save: SaveData, tankId: number, sp: SpeciesId): [CreatureData, CreatureData] | null {
  const ids = tankDataFor(save, tankId).pairs?.[sp];
  if (!ids) return null;
  const a = save.creatures.find((c) => c.id === ids[0] && c.tank === tankId && c.stage === 'grown');
  const b = save.creatures.find((c) => c.id === ids[1] && c.tank === tankId && c.stage === 'grown');
  return a && b ? [a, b] : null;
}

/** Every chosen pair at home, tank by tank. */
export function chosenPairs(save: SaveData, layout: BaseLayout): [CreatureData, CreatureData][] {
  return tanks(layout).flatMap((t) =>
    (Object.keys(tankDataFor(save, t.id).pairs ?? {}) as SpeciesId[]).flatMap((sp) => {
      const pair = chosenPair(save, t.id, sp);
      return pair ? [pair] : [];
    }));
}

/** Minutes until the next egg of a species in a tank, from its chosen pair (or its happy pairs). Give `pair` to ask about one not chosen yet. */
export function breedMinutes(save: SaveData, tankId: number, sp: SpeciesId, hatchery = false, pair?: [CreatureData, CreatureData]): number {
  const td = tankDataFor(save, tankId);
  const pairs = hatchery ? Math.max(1, pairsIn(save, tankId, sp)) : 1;
  const chosen = chosenPair(save, tankId, sp);
  const ready = pair ?? (chosen && isHappy(save, chosen[0]) && isHappy(save, chosen[1]) ? chosen : null);
  const tonic = (td.tonicUntil ?? 0) > save.playSeconds ? 1.5 : 1;
  const prog = td.breed?.[sp] ?? 0;
  return Math.max(1, Math.ceil(((1 - prog) * courtSeconds(ready)) / pairs / tonic / 60));
}

/** Gently warm a nesting egg in the Sanctuary Tank (+26% hatch progress per tap; hatches when full!). */
export function warmEggInTank(save: SaveData, eggId: number): { hatched: boolean; egg?: CreatureData } {
  const c = save.creatures.find((x) => x.id === eggId && x.stage === 'egg');
  if (!c) return { hatched: false };
  c.growth = Math.min(1, c.growth + 0.26);
  if (c.growth >= 1) {
    c.stage = 'young';
    c.growth = 0;
    c.fed = 0.85;
    c.comfort = 0.75;
    return { hatched: true, egg: c };
  }
  return { hatched: false, egg: c };
}

function tickBreeding(save: SaveData, layout: BaseLayout, dt: number, ev: CareEvent[]): void {
  const hatch = hatcheries(layout);
  // Eggs in a powered Hatchery hatch. After milestone 12 (Colin) the young get hungry while they
  // wait: they eat from the Hatcheries' trough (a feed pipe fills it), and get sleepy like any creature.
  const hatchRate = hatch.length ? Math.max(...hatch.map((h) => layout.powerRate(h.id))) : 0;
  for (const c of save.nursery) {
    if (c.stage !== 'young') continue;
    c.fed = Math.max(HUNGER_FLOOR, c.fed - HUNGER_RATE * dt);
    if (c.fed < EAT_BELOW && (save.nurseryMash ?? 0) > 0) {
      const eat = Math.min(save.nurseryMash ?? 0, (EAT_BELOW + 0.03 - c.fed) / MASH_FED);
      save.nurseryMash = (save.nurseryMash ?? 0) - eat;
      c.fed = Math.min(1, c.fed + eat * MASH_FED);
    }
  }
  if (hatch.length)
    for (const c of save.nursery) {
      if (c.stage !== 'egg') continue;
      c.growth += (dt * hatchRate) / HATCH_SECONDS;
      if (c.growth >= 1) {
        c.stage = 'young';
        c.growth = 0;
        c.fed = 1;
        // Colin (after Session B): it swims home by itself (unless that is switched off).
        const home = save.autoSettle === false ? null : settleYoung(save, layout, c);
        ev.push({ type: 'nursery-hatched', c, home });
      }
    }
  for (const t of tanks(layout)) {
    const td = tankDataFor(save, t.id);
    for (const sp of SPECIES_ORDER) {
      const chosen = chosenPair(save, t.id, sp);
      if (!chosen && td.pairs?.[sp]) delete td.pairs[sp];
      // Happy pairs breed on their own with a Creature room; a chosen pair courts with or without one.
      const ready = chosen && isHappy(save, chosen[0]) && isHappy(save, chosen[1]) ? chosen : null;
      const pairs = Math.max(ready ? 1 : 0, hatch.length ? pairsIn(save, t.id, sp) : 0);
      if (!pairs) {
        // A chosen pair can resume after a meal without losing courtship.
        if (!chosen && td.breed?.[sp]) delete td.breed[sp];
        continue;
      }
      td.breed ??= {};
      const tonic = (td.tonicUntil ?? 0) > save.playSeconds;
      const before = td.breed[sp] ?? 0;
      const prog = Math.min(1, before + (pairs * dt * (tonic ? 1.5 : 1)) / courtSeconds(ready));
      td.breed[sp] = prog;
      if (prog < 1) continue;
      // A full tank holds the egg back until a creature rests in the reserve.
      if (tankFull(save, layout, t.id)) {
        if (before < 1) ev.push({ type: 'egg-held', c: ready ? ready[0] : breeders(save, t.id, sp)[0] });
        continue;
      }
      td.breed[sp] = 0;
      // The chosen pair are the parents; otherwise two of the happy grown ones.
      let pa: CreatureData;
      let pb: CreatureData;
      if (ready) [pa, pb] = ready;
      else {
        const b = breeders(save, t.id, sp);
        const i = Math.floor(Math.random() * b.length);
        let j = Math.floor(Math.random() * (b.length - 1));
        if (j >= i) j++;
        pa = b[i];
        pb = b[j];
      }
      const power = eggPower(save, pa, pb);
      const eligible = complementaryGlowfins(pa, pb);
      const contact = !!save.sanctum?.contact;
      const eggTraits = inherit(ensureTraits(pa), ensureTraits(pb), Math.random, power, eggOpts(save, pa, pb));
      if (eligible) save.glowfinMisses = eggTraits.pattern === 2 ? 0 : (save.glowfinMisses ?? 0) + 1;
      if (contact) {
        save.choirDry = eggTraits.choir ? 0 : (save.choirDry ?? 0) + 1;
      }
      const egg: CreatureData = {
        id: save.nextCreatureId++,
        species: sp,
        tank: t.id,
        stage: 'egg',
        growth: 0,
        fed: 0.85,
        comfort: 0.75,
        make: 0,
        // Phase 21: good care and the spores' tonic raise rare odds.
        traits: eggTraits,
        parents: [creatureName(pa), creatureName(pb)],
        from: t.id,
      };
      save.creatures.push(egg);
      ev.push({ type: 'laid', c: egg, parents: [pa, pb] });
    }
  }
}

/** Take a cost from what is carried first, then from storage. False if it cannot be paid. */
export function payCost(save: SaveData, cost: Partial<Record<MaterialId, number>>): boolean {
  for (const k of MATERIAL_ORDER) if (save.bag[k] + save.stored[k] < (cost[k] ?? 0)) return false;
  for (const k of MATERIAL_ORDER) {
    let need = cost[k] ?? 0;
    const fromBag = Math.min(need, save.bag[k]);
    save.bag[k] -= fromBag;
    need -= fromBag;
    save.stored[k] -= need;
  }
  return true;
}

/** A new creature for a tank, from what was in the jar. */
export function newCreature(save: SaveData, species: SpeciesId, stage: 'egg' | 'young', tank: number, traits?: Traits): CreatureData {
  // Milestone 9: wild ones get wild traits; young from the Hatchery bring theirs.
  const c: CreatureData = { id: save.nextCreatureId++, species, tank, stage, growth: 0, fed: 0.75, comfort: 0.5, make: 0, traits: traits ?? { ...wildTraits(), ...wildForms() } };
  save.creatures.push(c);
  return c;
}

// ---- Phase 13: names, so kept creatures are individuals rather than keys ----
const NAMES = [
  'Pip', 'Wren', 'Juno', 'Fennel', 'Cobble', 'Tansy', 'Brine', 'Sable', 'Nori', 'Bramble', 'Pebble', 'Lark',
  'Quill', 'Rook', 'Sorrel', 'Umber', 'Vesper', 'Willow', 'Briar', 'Clove', 'Dune', 'Ember', 'Flint', 'Gale',
  'Hazel', 'Jasper', 'Kip', 'Marrow', 'Nettle', 'Opal', 'Perch', 'Rill', 'Shoal', 'Thistle', 'Wick', 'Yarrow',
  'Tumble', 'Scallop', 'Drift', 'Mote', 'Bodkin', 'Cinder', 'Fathom', 'Glim', 'Hob', 'Inky', 'Lantern', 'Murk',
];
/**
 * A stable name from the creature's id (and species), so nothing new is
 * saved and every save already has names. The same creature keeps its name
 * through the jar and the Hatchery (they keep the id).
 */
export function creatureName(c: { id: number; species: SpeciesId; name?: string }): string {
  // Phase 20: a name chosen at hatching wins.
  if (c.name && c.name.trim()) return c.name.trim();
  return suggestedName(c);
}
/**
 * The name every creature had before Phase 20 (Phase 13). Its hash only ever reached a
 * few names per species (ids 1 to 4 were all "Murk"), so Phase 20 suggests better-mixed
 * names; creatures that already had one keep it (see keepOldNames).
 */
export function legacyName(c: { id: number; species: SpeciesId }): string {
  let h = (c.id * 2654435761 + SPECIES_ORDER.indexOf(c.species) * 40503) >>> 0;
  h ^= h >>> 15;
  // Phase 16 fix: `^=` makes h a signed number, so about half of all ids gave a negative
  // index and the name "undefined". Wrap those round; every name that already worked is unchanged.
  const i = h % NAMES.length;
  return NAMES[i < 0 ? i + NAMES.length : i];
}
/** Phase 20: the name the game suggests at hatching (well mixed, so neighbours rarely share one). */
export function suggestedName(c: { id: number; species: SpeciesId }): string {
  let h = Math.imul(c.id + 1, 0x9e3779b1) ^ Math.imul(SPECIES_ORDER.indexOf(c.species) + 7, 0x85ebca6b);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  return NAMES[(h >>> 0) % NAMES.length];
}
/**
 * Phase 20, once per save: every creature already kept keeps the name it had (written into
 * `name`), so the better name suggestions never rename anyone. Returns true if it ran.
 */
export function keepOldNames(save: SaveData): boolean {
  if (save.tips.includes('names:v2')) return false;
  for (const c of allKept(save)) if (!c.name && c.stage !== 'egg') c.name = legacyName(c);
  save.tips.push('names:v2');
  return true;
}
/** Phase 20: a name a player typed, tidied (trimmed, one line, at most 16 characters). Empty: keep the suggestion. */
export function cleanName(raw: string): string {
  return raw.replace(/[\u0000-\u001f<>&"]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
}

// ---- Phase 21: contentment, hand-feeding and the care bonus to the odds ----
/** Trust earned by hand or through play stays with this resident. */
export const BOND_PER_FEED = 0.25;
/** Seconds of play between treats for one creature, and what a treat adds to its food. */
export const HAND_FEED_COOLDOWN = 45;
export const HAND_FEED_FOOD = 0.2;
/** It knows Kestrel (and swims to the glass) from this much bond. */
export const KNOWS_KESTREL = TRUSTED_BOND;
function recordMentor(save: SaveData, c: CreatureData): void {
  if ((c.bond ?? 0) >= KNOWS_KESTREL) (save.petrelMentors ??= {})[c.species] ??= creatureName(c);
}
/** Contentment at or above this is "content" (playful); below UNSETTLED it is sluggish. */
export const CONTENT_AT = 0.85;
export const UNSETTLED_AT = 0.5;
/** The care bonus runs from ×1 for a pair at CARE_LOW contentment to ×2 at CARE_HIGH. */
export const CARE_LOW = 0.6;
export const CARE_HIGH = 0.9;

export interface Contentment {
  value: number;
  label: 'Content' | 'Settled' | 'Restless' | 'Unhappy';
  notes: ComfortNote[];
}

/**
 * How content a creature is, 0..1 (Phase 21). Most of it is its three needs (fed, comfort,
 * clean water); the rest is attention: decorations in its tank to explore, and knowing Kestrel
 * from hand-feeding. A well-kept creature with both reaches 1; one that only just meets its
 * needs sits near 0.5. A sleepy one reads lower. Eggs are always settled.
 */
export function contentment(save: SaveData, c: CreatureData): Contentment {
  if (c.stage === 'egg') return { value: 0.7, label: 'Settled', notes: [] };
  const water = c.tank >= 0 ? tankDataFor(save, c.tank).water : 1;
  const needs = (c.fed + c.comfort + water) / 3;
  const td = c.tank >= 0 ? save.tankData[String(c.tank)] : undefined;
  const decor = td ? Math.min(2, Math.max(td.decor?.length ?? 0, td.sanctuaryDecor?.length ?? 0)) : 0;
  const bond = Math.min(1, c.bond ?? 0);
  const value = Math.max(0, Math.min(1, needs * 0.8 + 0.05 * decor + 0.1 * bond - (isSleepy(save, c) ? 0.3 : 0)));
  const notes: ComfortNote[] = [
    { text: needs >= 0.9 ? 'Every need well met' : `Needs ${Math.round(needs * 100)}% met`, good: needs >= 0.9 },
    { text: decor ? `${decor === 2 ? 'Decorations' : 'A decoration'} to explore` : 'Nothing to explore: a decoration would help', good: decor > 0 },
    { text: bond >= KNOWS_KESTREL ? 'Knows Kestrel and swims to greet him' : bond > 0 ? 'Getting to know Kestrel' : 'Hand-feed it now and then to win its trust', good: bond >= KNOWS_KESTREL },
  ];
  const label = value >= CONTENT_AT ? 'Content' : value >= 0.65 ? 'Settled' : value >= UNSETTLED_AT ? 'Restless' : 'Unhappy';
  return { value, label, notes };
}

/** How much more likely rare traits are for an egg from this pair: ×1 (neglected) to ×2 (content, well kept). */
export function carePower(save: SaveData, a: CreatureData, b: CreatureData): number {
  const q = (contentment(save, a).value + contentment(save, b).value) / 2;
  return 1 + Math.max(0, Math.min(1, (q - CARE_LOW) / (CARE_HIGH - CARE_LOW)));
}

/** Retire the welcome cue only after a successful feeding. */
export function finishFirstMeal(save: SaveData): void {
  const index = save.tips.indexOf('first-meal-pending');
  if (index >= 0) save.tips.splice(index, 1);
}

/**
 * P10: a pocket treat holds hunger off but cannot fill a creature past this. Meals (kelp flakes,
 * or an auto feeder's mash) cover the essentials; hand-feeding adds trust.
 */
export const HAND_SNACK_CAP = 0.5;

/**
 * Hand-feed one creature at the glass. Null when done, or why not. Always free, once per
 * HAND_FEED_COOLDOWN. The welcome meal (while 'first-meal-pending') is a full meal; after that a
 * treat builds trust and only tops hunger up to HAND_SNACK_CAP.
 */
export function handFeed(save: SaveData, c: CreatureData): string | null {
  if (c.stage === 'egg') return 'Eggs do not eat yet';
  const wait = handFeedWait(save, c);
  if (wait > 0) return `Still nibbling the last treat (${wait} s)`;
  if (save.tips.includes('first-meal-pending')) c.fed = Math.min(1, c.fed + FEED_AMOUNT);
  else if (c.fed < HAND_SNACK_CAP) c.fed = Math.min(HAND_SNACK_CAP, c.fed + HAND_FEED_FOOD);
  c.bond = Math.min(1, (c.bond ?? 0) + BOND_PER_FEED);
  recordMentor(save, c);
  c.handFedAt = save.playSeconds;
  finishFirstMeal(save);
  return null;
}

// ---- P10: one cost and one effect for every food drop ----
/** Kelp flakes and each special treat drop cost this much, paid before anything is spawned. */
export const FOOD_COST: Partial<Record<MaterialId, number>> = { fibre: 1 };
/** Flakes are refused once every eater is at least this full. */
export const FULL_AT = 0.95;
export type FoodKind = 'flakes' | 'growth' | 'shimmer' | 'mineral';
export type TreatResult = 'grew' | 'tonic' | 'made' | 'nudged';
/** What a drop did, or why it was refused (nothing paid, nothing changed). */
export type FoodDrop =
  | { ok: true; kind: FoodKind; fed: number[]; treats: { id: number; res: TreatResult }[] }
  | { ok: false; reason: string; recovery: string };

export const FOOD_LABEL: Record<FoodKind, string> = { flakes: 'Kelp flakes', growth: 'Growth pellets', shimmer: 'Shimmer spores', mineral: 'Mineral grit' };

/** Does a special treat's effect work on this creature right now? */
const PELLET_LIMIT = 0.99;
const TONIC_LIMIT = 180;
const TONIC_STEP = 60;
type SpecialFood = Exclude<FoodKind, 'flakes'>;

/** Plan one drop in resident order, reserving the shared tray and tonic capacity before payment. */
export function treatRecipients(save: SaveData, tankId: number, eaters: CreatureData[], kind: SpecialFood): CreatureData[] {
  if (!eaters.length) return [];
  const td = save.tankData[String(tankId)];
  let slots = TRAY_CAP - (td ? trayCount(td) : 0);
  let seconds = save.playSeconds + TONIC_LIMIT - Math.max(save.playSeconds, td?.tonicUntil ?? 0);
  return eaters.filter(c => {
    if (c.stage === 'egg' || treatWait(save, c) > 0 || (kind !== 'shimmer' && isSleepy(save, c))) return false;
    if (kind === 'growth') return c.stage === 'young' && c.growth < PELLET_LIMIT;
    if (kind === 'shimmer') {
      if (seconds <= 0) return false;
      seconds -= TONIC_STEP;
      return true;
    }
    if (c.stage !== 'grown' || isRidingOut(save, c)) return false;
    if (c.make + GRIT_MAKE < 1) return true;
    if (slots <= 0) return false;
    slots--;
    return true;
  });
}

function fibreRecovery(save: SaveData): string {
  return save.tips.includes('first-meal-pending')
    ? 'Tap your resident and hand-feed its free first meal.'
    : 'Cut fibre from a kelp holdfast, or build an auto feeder near the tank to feed it for you.';
}

/**
 * Drop kelp flakes or a special treat into a tank. Checks and payment come first: a refused drop
 * costs nothing and changes nothing. Flakes feed every eater FEED_AMOUNT once (particles in the
 * view are only for show). A treat applies its effect once to each creature it works on now.
 */
export function dropFood(save: SaveData, tankId: number, kind: FoodKind): FoodDrop {
  const here = creaturesIn(save, tankId);
  const eaters = here.filter((c) => c.stage !== 'egg');
  const refuse = (reason: string, recovery: string): FoodDrop => ({ ok: false, reason, recovery });
  if (!eaters.length) {
    if (!here.length) return refuse('Nobody in this tank eats yet', 'Bring a creature home in the jar first.');
    const soon = Math.min(...here.map((c) => Math.max(1, Math.ceil((1 - c.growth) * HATCH_SECONDS))));
    return refuse('Only eggs here, and eggs do not eat', `The first one hatches in about ${soon} s.`);
  }
  const afford = save.bag.fibre + save.stored.fibre >= (FOOD_COST.fibre ?? 0);
  if (kind === 'flakes') {
    if (!eaters.some((c) => c.fed < FULL_AT)) return refuse('They are all full', 'Hold near one to make a friend.');
    if (!afford || !payCost(save, FOOD_COST)) return refuse('Kelp flakes take 1 kelp fibre and you have none', fibreRecovery(save));
    for (const c of eaters) c.fed = Math.min(1, c.fed + FEED_AMOUNT);
    finishFirstMeal(save);
    return { ok: true, kind, fed: eaters.map((c) => c.id), treats: [] };
  }
  const ready = treatRecipients(save, tankId, eaters, kind);
  if (!ready.length) {
    const fits = eaters.filter((c) => (kind === 'growth' ? c.stage === 'young' : kind === 'mineral' ? c.stage === 'grown' : true));
    if (!fits.length) return refuse(kind === 'growth' ? 'Growth pellets only help young creatures' : 'Mineral grit only helps grown creatures', 'Choose kelp flakes, or another treat.');
    const awake = kind === 'shimmer' ? fits : fits.filter((c) => !isSleepy(save, c));
    if (!awake.length) return refuse(`${FOOD_LABEL[kind]} cannot help a sleepy creature`, 'Wake it first with kelp flakes, clean water or its plant.');
    if (awake.some(c => !treatWait(save, c))) {
      if (kind === 'growth') return refuse('Growth pellets stop at 99%', 'Keep the young fed and comfortable in clean water to finish growing.');
      if (kind === 'mineral') return refuse('The material tray is full', 'Collect the materials, or put storage near the tank.');
      return refuse('The tank already has three minutes of tonic', 'Wait for some tonic to wear off.');
    }
    const next = Math.min(...awake.map((c) => treatWait(save, c)));
    return refuse(`They need a rest from ${FOOD_LABEL[kind].toLowerCase()}`, `Ready again in ${next} s.`);
  }
  if (!afford || !payCost(save, FOOD_COST)) return refuse(`${FOOD_LABEL[kind]} take 1 kelp fibre and you have none`, fibreRecovery(save));
  const treats: { id: number; res: TreatResult }[] = [];
  for (const c of ready) {
    const res = eatTreat(save, tankId, c, kind);
    if (res) treats.push({ id: c.id, res });
  }
  return { ok: true, kind, fed: [], treats };
}

/** Is a feed pipe running into this tank? */
export function feedPiped(save: SaveData, tankId: number): boolean {
  return save.lines.some((l) => l.kind === 'pipe' && l.to === tankId);
}

/**
 * P10: the one reason this creature is not growing (young) or making materials (grown), and the
 * single most useful fix. Null when nothing is in the way.
 */
export function careExplain(save: SaveData, layout: BaseLayout, c: CreatureData): { text: string; fix: string } | null {
  if (c.stage === 'egg' || c.tank < 0) return null;
  if (isRidingOut(save, c)) return { text: 'Riding in KS-1: making nothing at home', fix: 'Dock KS-1 to bring it home.' };
  const stalled = c.stage === 'young' ? 'Growth paused' : `Not making ${MATERIALS[SPECIES[c.species].makes].name.toLowerCase()}`;
  const td = tankDataFor(save, c.tank);
  const powered = layout.powered.has(c.tank);
  const piped = feedPiped(save, c.tank);
  const filtered = (tankFilters(layout).get(c.tank) ?? 0) > 0;
  const hasFilter = layout.pieces.some((p) => p.kind === 'filter');
  if (!powered && isHappy(save, c)) {
    return { text: 'Tank has no power. Comfort is falling.', fix: 'Reconnect a current turbine to keep the tank lit.' };
  }
  if (!powered) return { text: `${stalled}: the tank has no power, so no light or flow`, fix: 'Reconnect it to a current turbine. Feeders and filters stop without power too.' };
  if (c.fed < HAPPY_AT) {
    const fix = piped
      ? (td.mash ?? 0) > 0.05 ? 'Mash is in the trough: it will eat as it gets peckish.' : 'The feed trough is empty. Check the auto feeder has kelp fibre and power.'
      : 'Drop kelp flakes (1 kelp fibre), or pipe in a powered auto feeder.';
    return { text: `${stalled}: hungry (${Math.round(c.fed * 100)}% fed)`, fix };
  }
  if (td.water < HAPPY_AT)
    return {
      text: `${stalled}: dirty water (${Math.round(td.water * 100)}% clean)`,
      fix: filtered ? 'The filter is catching up. Choose Filter water to help.' : hasFilter ? 'The filter pump is off or unconnected. Check its power and collar.' : 'Choose Filter water, or connect a powered filter pump.',
    };
  if (c.comfort < COMFORT_HAPPY) {
    const bad = comfortTarget(save, layout, c).notes.find((n) => !n.good);
    return { text: `${stalled}: unsettled (${Math.round(c.comfort * 100)}% comfort, needs ${Math.round(COMFORT_HAPPY * 100)}%)`, fix: bad ? `${bad.text}.` : 'Give it time to settle in.' };
  }
  return null;
}
// ---- Tank refinement (Colin, Nov 29, 2026): play, special treats and scrubbed glass ----
/** A greeting: bond and comfort gained, and the rest before it plays again. */
export const PLAY_BOND = 0.15;
export const PLAY_COMFORT = 0.1;
export const PLAY_COOLDOWN = 60;
/** One special treat (growth pellets, shimmer spores, mineral grit) per creature this often. */
export const TREAT_COOLDOWN = 90;
/** What one mineral-grit bite adds towards a grown creature's next material. */
export const GRIT_MAKE = 0.3;
/** Scrubbing the glass to 100%: the water fouls at this fraction of the usual rate, for this long. */
export const SPARKLE_DIRT = 0.5;
export const SPARKLE_SECONDS = 600;

/** Seconds until it will greet Kestrel again (0: now). */
export function playWait(save: SaveData, c: CreatureData): number {
  if (c.playedAt === undefined) return 0;
  return Math.max(0, Math.ceil(PLAY_COOLDOWN - (save.playSeconds - c.playedAt)));
}
/** It greeted Kestrel: bond and comfort. Null when it was too tired to count. */
export function playWith(save: SaveData, c: CreatureData): { bond: number; knowsNow: boolean } | null {
  if (c.stage === 'egg' || playWait(save, c) > 0) return null;
  const before = c.bond ?? 0;
  c.bond = Math.min(1, before + PLAY_BOND);
  recordMentor(save, c);
  c.comfort = Math.min(1, c.comfort + PLAY_COMFORT);
  c.playedAt = save.playSeconds;
  return { bond: c.bond, knowsNow: before < KNOWS_KESTREL && c.bond >= KNOWS_KESTREL };
}
/** Seconds until a special treat will work on it again (0: now). */
export function treatWait(save: SaveData, c: CreatureData): number {
  if (c.treatAt === undefined) return 0;
  return Math.max(0, Math.ceil(TREAT_COOLDOWN - (save.playSeconds - c.treatAt)));
}
/**
 * A special treat's effect on one creature, once per TREAT_COOLDOWN. Treats are not meals (P10):
 * they never add food. Returns what happened: 'grew', 'tonic', 'made' (a material is ready in the
 * tank's tray), 'nudged' (closer to making one), or null (no effect: resting, or the wrong stage).
 */
export function eatTreat(save: SaveData, tankId: number, c: CreatureData, kind: 'growth' | 'shimmer' | 'mineral'): 'grew' | 'tonic' | 'made' | 'nudged' | null {
  if (!treatRecipients(save, tankId, [c], kind).length) return null;
  const td = tankDataFor(save, tankId);
  if (kind === 'growth') {
    if (c.stage !== 'young') return null;
    c.growth = Math.min(PELLET_LIMIT, c.growth + 0.14);
    c.treatAt = save.playSeconds;
    return 'grew';
  }
  if (kind === 'shimmer') {
    // Tops the tank's tonic up to at most three minutes ahead.
    td.tonicUntil = Math.min(save.playSeconds + TONIC_LIMIT, Math.max(td.tonicUntil ?? 0, save.playSeconds) + TONIC_STEP);
    c.treatAt = save.playSeconds;
    return 'tonic';
  }
  if (c.stage !== 'grown') return null;
  c.treatAt = save.playSeconds;
  c.make = Math.min(1, c.make + GRIT_MAKE);
  if (c.make < 1) return 'nudged';
  c.make = 0;
  const mat = SPECIES[c.species].makes;
  td.out ??= {};
  td.out[mat] = (td.out[mat] ?? 0) + 1;
  finishPiece(save, c, fineShare(save, c));
  return 'made';
}
/** The film on the glass grows in play time, whatever the filter does. Clear glass speeds the tank up (helpers.ts). */
export function glassDirt(save: SaveData, tankId: number): number {
  return tankDataFor(save, tankId).glassSoil ?? 0.12;
}
export function sparkleTank(save: SaveData, tankId: number): void {
  tankDataFor(save, tankId).glassSoil = 0;
}

/** Seconds until it will take another treat (0: now). */
export function handFeedWait(save: SaveData, c: CreatureData): number {
  if (c.handFedAt === undefined) return 0;
  return Math.max(0, Math.ceil(HAND_FEED_COOLDOWN - (save.playSeconds - c.handFedAt)));
}

// ---- Phase 21: the reserve, moving creatures, and "care for all" ----
/** Creatures the reserve holds. They rest there with no care needed and aren't on show. */
export const RESERVE_CAP = 30;
export const RESERVE_FULL = `The reserve is full (${RESERVE_CAP}). Release a creature to make room.`;
/** The reserve bay is open as soon as the Sanctuary Tank is built (no Hatchery needed). */
export function reserveOpen(layout: BaseLayout): boolean {
  return tanks(layout).length > 0;
}
/** Every creature you keep, wherever it is (tanks, reserve, Hatchery, rare eggs waiting, the jar). */
export function allKept(save: SaveData): CreatureData[] {
  const jar = [save.jar?.keep, save.jar2?.keep].filter((c): c is CreatureData => !!c);
  return [...save.creatures, ...(save.reserve ?? []), ...save.nursery, ...(save.gifts ?? []), ...jar];
}
/**
 * Move a creature from a tank or the reserve into another tank or the reserve.
 * Null when done, or why not (nothing changes then).
 */
export function moveCreature(save: SaveData, layout: BaseLayout, id: number, to: number | 'reserve'): string | null {
  const inTank = save.creatures.find((c) => c.id === id);
  const inRes = (save.reserve ?? []).find((c) => c.id === id);
  const c = inTank ?? inRes;
  if (!c) return 'It is not in a tank or the reserve';
  if (to === 'reserve') {
    if (inRes) return 'Already resting in the reserve';
    if (!reserveOpen(layout)) return 'The reserve is part of the Sanctuary tank: build one first';
    if ((save.reserve ?? []).length >= RESERVE_CAP) return RESERVE_FULL;
    save.creatures = save.creatures.filter((x) => x.id !== id);
    c.tank = -2;
    (save.reserve ??= []).push(c);
    return null;
  }
  if (inTank && inTank.tank === to) return 'Already in that tank';
  if (!tanks(layout).some((t) => t.id === to)) return 'No such tank';
  if (creaturesIn(save, to).length >= tankCapacity(layout, to, save)) return TANK_FULL;
  if (inRes) {
    save.reserve = (save.reserve ?? []).filter((x) => x.id !== id);
    save.creatures.push(c);
    // A rested creature settles in again, but isn't hungry from the reserve.
    c.fed = Math.max(c.fed, 0.75);
  }
  c.tank = to;
  c.comfort = Math.min(c.comfort, 0.5);
  return null;
}

/**
 * "Care for all": feed every tank whose creatures are getting hungry (1 kelp fibre each, as
 * the Feed button) and filter every tank's glass. Tanks it can't afford to feed are counted.
 */
export function careForAll(save: SaveData, layout: BaseLayout): { fed: number; cleaned: number; short: number; fedTanks: number[] } {
  let fed = 0;
  let cleaned = 0;
  let short = 0;
  const fedTanks: number[] = [];
  for (const t of tanks(layout)) {
    const eaters = creaturesIn(save, t.id).filter((c) => c.stage !== 'egg');
    const td = tankDataFor(save, t.id);
    if (eaters.length && td.water < 0.95) {
      td.water = Math.min(1, td.water + CLEAN_AMOUNT);
      cleaned++;
    }
    if (!eaters.some((c) => c.fed < 0.8)) continue;
    if (!payCost(save, { fibre: 1 })) {
      short++;
      continue;
    }
    for (const c of eaters) c.fed = Math.min(1, c.fed + FEED_AMOUNT);
    finishFirstMeal(save);
    fed++;
    fedTanks.push(t.id);
  }
  return { fed, cleaned, short, fedTanks };
}

/**
 * Colin (after Session B), the Creature room: feed one tank from its console (1 kelp fibre,
 * as at a Habitat console). Null when done, or why not, with the next step. Same rules as
 * dropping kelp flakes in the Sanctuary (dropFood).
 */
export function feedTank(save: SaveData, tankId: number): string | null {
  const r = dropFood(save, tankId, 'flakes');
  return r.ok ? null : `${r.reason}. ${r.recovery}`;
}
/** ...and scrub one tank's water. Null when done, or why not. */
export function cleanTank(save: SaveData, tankId: number): string | null {
  const td = tankDataFor(save, tankId);
  if (td.water >= 0.99) return 'The water is already clean';
  td.water = Math.min(1, td.water + CLEAN_AMOUNT);
  return null;
}
