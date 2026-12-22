import { addDecor, DECOR, giftEgg, matchesRequest } from './collection';
import { creatureName, SPECIES, SPECIES_ORDER, tankDataFor } from './creatures';
import type { CreatureData, DecorId, MaterialId, RoomDecorId, SaveData, SpeciesId } from './state';
import { isRare, isUncommon, traitsOf } from './traits';

/**
 * Kestrel Supply Buoy — Research Exchange & Survey Credits (Colin, Nov 23, 2026).
 *
 * Pure, Node-testable rules for offloading surplus raised creatures to partner
 * marine sanctuaries in exchange for Survey Credits (SC), then spending Credits on
 * exclusive tank decorations, Rich Kelp Tonic (breeding boost), rare supplies,
 * Echo whorls, and mystery rare eggs.
 */

/** World X of the floating Supply Buoy, just east of the base, Linnea, and the Choir portal (clear of pickup nodes). */
export const SUPPLY_BUOY_X = 2145;
/** How long one dose of Rich Kelp Tonic boosts a tank (15 minutes of play time). */
export const TONIC_SECONDS = 900;
/** Cost of one dose of Rich Kelp Tonic in Survey Credits. */
export const TONIC_COST = 45;
/** Cost of a mystery rare egg for a discovered species. */
export const MYSTERY_EGG_COST = 110;

export interface ExchangeDecorOffer {
  id: DecorId;
  cost: number;
}

export const EXCHANGE_DECOR: readonly ExchangeDecorOffer[] = [
  { id: 'cairn', cost: 40 },
  { id: 'floats', cost: 55 },
  { id: 'anchor', cost: 65 },
  { id: 'bell', cost: 70 },
  { id: 'coralarch', cost: 85 },
  { id: 'astrolabe', cost: 95 },
  { id: 'belljar', cost: 110 },
  { id: 'kelplantern', cost: 120 },
];

export interface RoomDecorOffer {
  id: RoomDecorId;
  name: string;
  line: string;
  cost: number;
  /** Optional progression check (returns null if unlocked, or a short hint string if locked). */
  lockHint?: (s: SaveData) => string | null;
}

export const ROOM_DECOR_SHOP: readonly RoomDecorOffer[] = [
  { id: 'beacon_lamp', name: 'Survey Beacon Table Lamp', line: 'A warm glowing bedside lamp modeled after the reef exploration beacon.', cost: 35 },
  { id: 'mini_anchor', name: 'Brass Anchor Keepsake', line: 'A miniature cast-brass ship anchor for your Quarters display shelf.', cost: 30 },
  { id: 'mini_buoy', name: 'Mooring Buoy Paperweight', line: 'A painted miniature of Kestrel’s surface buoy for your display shelf.', cost: 30 },
  { id: 'mini_sled', name: 'Survey Sled Scale Model', line: 'A lovingly weathered miniature of Survey Sled 2 for your shelf.', cost: 45 },
  {
    id: 'mini_sub',
    name: 'KS-1 Brass Desk Model',
    line: 'A finely machined brass scale model of your KS-1 submersible.',
    cost: 55,
    lockHint: (s) => (s.sub?.stage === 'built' ? null : 'Build KS-1 first'),
  },
  {
    id: 'mini_corvina',
    name: 'Corvina Wreck Model',
    line: 'A collector’s museum miniature of the sunken Corvina.',
    cost: 65,
    lockHint: (s) => (s.corvina.hatch || s.corvina.door || s.scans.includes('cvlog') ? null : 'Explore the Corvina first'),
  },
  {
    id: 'mini_fulmar',
    name: 'Fulmar Station Model',
    line: 'A deep-water scale model of the drowned Fulmar listening station.',
    cost: 80,
    lockHint: (s) => (s.fulmar.open || s.scans.includes('fulmarlog') ? null : 'Explore the Fulmar first'),
  },
  {
    id: 'fig_tick',
    name: 'Rust Tick Figurine',
    line: 'A cheeky brass-and-iron figurine perched on your shelf corner.',
    cost: 40,
    lockHint: (s) => (s.defeatedFoes?.includes('tick') || (s.corvina.engine?.taken.length ?? 0) > 0 ? null : 'Scrap a Rust Tick first'),
  },
  {
    id: 'fig_drone',
    name: 'Weld Drone Ceiling Mobile',
    line: 'A miniature Weld Drone suspended from your Quarters ceiling on brass wire.',
    cost: 55,
    lockHint: (s) => (s.defeatedFoes?.includes('drone') || (s.corvina.engine?.taken.length ?? 0) > 0 ? null : 'Scrap a Weld Drone first'),
  },
  {
    id: 'fig_spider',
    name: 'Abyssal Spider Figurine',
    line: 'A poised deep-station stalker spider figurine for the upper shelf cornice.',
    cost: 60,
    lockHint: (s) => (s.defeatedFoes?.includes('spider') ? null : 'Drive off an Abyssal Spider in the Fulmar'),
  },
  {
    id: 'fig_keeper',
    name: 'Hull Keeper Bronze Statuette',
    line: 'A proud cast-bronze trophy statuette of the Corvina Hull Keeper on a bedside pedestal.',
    cost: 95,
    lockHint: (s) => (s.corvina.engine?.taken.includes('k') ? null : 'Defeat the Corvina Hull Keeper first'),
  },
  {
    id: 'eu_hab',
    name: 'Europa Ice Lander Model',
    line: 'A frost-rimmed scale model of your Europa drop habitat for the lower display tier.',
    cost: 65,
    lockHint: (s) => (s.europa?.visited ? null : 'Travel to Europa first'),
  },
  {
    id: 'eu_ray',
    name: 'Floe Ray Keepsake',
    line: 'A carved ice-and-brass miniature of Europa’s gentle Floe Ray.',
    cost: 75,
    lockHint: (s) => ((s.europa?.ray?.trust ?? 0) >= 3 || s.europa?.ray?.gear?.includes('saddle') ? null : 'Befriend the Floe Ray on Europa'),
  },
  {
    id: 'eu_crystal',
    name: 'Singing Crystal Prism',
    line: 'A resonant shard from Europa’s Crystal Caverns that softly hums on your display shelf.',
    cost: 85,
    lockHint: (s) => ((s.europa?.caverns?.seals?.length ?? 0) > 0 || s.europa?.caverns?.memory ? null : 'Sing open a seal in Europa’s Crystal Caverns'),
  },
  {
    id: 'eu_beacon',
    name: 'Plume Beacon Figurine',
    line: 'A weathered miniature of the thermal plume beacon from Europa’s deep vent fields.',
    cost: 95,
    lockHint: (s) => (s.europa?.built?.includes('beacon') || s.europa?.learned?.includes('beacon') ? null : 'Reach Europa’s Plume Fields'),
  },
  {
    id: 'eu_kin',
    name: 'Choir Kin Relic',
    line: 'A luminous miniature of the Choir’s kin beneath Europa’s ice, perched on the upper shelf cornice.',
    cost: 120,
    lockHint: (s) => (s.europa?.finale?.answered || s.europa?.finale?.sent ? null : 'Carry the Choir’s song on Europa'),
  },
];

export function buyRoomDecor(save: SaveData, id: RoomDecorId): { ok: true; offer: RoomDecorOffer } | { ok: false; why: string } {
  const offer = ROOM_DECOR_SHOP.find((o) => o.id === id);
  if (!offer) return { ok: false, why: 'Unknown item' };
  const owned = (save.roomDecor ??= []);
  if (owned.includes(id)) return { ok: false, why: 'Already owned' };
  const lock = offer.lockHint?.(save);
  if (lock) return { ok: false, why: lock };
  if (!spendCredits(save, offer.cost)) return { ok: false, why: `Need ${offer.cost} SC` };
  owned.push(id);
  return { ok: true, offer };
}

export interface ExchangeSupplyOffer {
  id: 'plating' | 'brass' | 'bloom' | 'whorl';
  name: string;
  line: string;
  cost: number;
  mat?: MaterialId;
  qty?: number;
}

export const EXCHANGE_SUPPLIES: readonly ExchangeSupplyOffer[] = [
  { id: 'brass', name: 'Brass fittings ×4', line: 'Salvaged marine brass delivered straight to base storage.', cost: 50, mat: 'brass', qty: 4 },
  { id: 'plating', name: 'Hull plating ×4', line: 'Pressed hull plates delivered straight to base storage.', cost: 55, mat: 'plate', qty: 4 },
  { id: 'bloom', name: 'Glowing bloom ×1', line: 'A deep-water bloom for the Revival pool, delivered to storage.', cost: 65, mat: 'bloom', qty: 1 },
  { id: 'whorl', name: 'Echo whorl ×1', line: 'An acoustic whorl to double a tank or machine’s output.', cost: 140 },
];

export function creditsOf(save: SaveData): number {
  return Math.max(0, Math.floor(save.credits ?? 0));
}

export function spendCredits(save: SaveData, cost: number): boolean {
  if (creditsOf(save) < cost) return false;
  save.credits = creditsOf(save) - cost;
  return true;
}

/** Survey Credits per unit sold from base storage. Resale is below the Exchange's purchase prices. */
export const MATERIAL_SALE_PRICE: Readonly<Record<MaterialId, number>> = {
  scrap: 1, copper: 2, quartz: 1, fibre: 1, plate: 5, resin: 2, moss: 1, brass: 5, bloom: 8, ore: 4, glass: 8, weave: 4,
};

export function sellStoredMaterial(save: SaveData, material: MaterialId, quantity: number): number {
  if (!Object.hasOwn(MATERIAL_SALE_PRICE, material) || !Number.isSafeInteger(quantity) || quantity < 1 ||
      !(save.stored[material] >= quantity)) return 0;
  const earned = quantity * MATERIAL_SALE_PRICE[material];
  save.stored[material] -= quantity;
  save.credits = creditsOf(save) + earned;
  return earned;
}

/** Survey Credits paid when dispatching this creature to partner sanctuaries. */
export function creatureValue(c: CreatureData): number {
  if (c.stage === 'egg') return 0;
  const tr = traitsOf(c);
  let base = 15;
  if (tr.choir) base = 350;
  else if (tr.heirloom) base = 220;
  else if (tr.radiant && isRare(tr)) base = 165;
  else if (tr.radiant) base = 120;
  else if (isRare(tr)) base = 75;
  else if (isUncommon(tr)) base = 35;
  return c.stage === 'young' ? Math.max(8, Math.round(base * 0.5)) : base;
}

/** True when Rich Kelp Tonic is actively boosting breeding in this tank. */
export function tonicActive(save: SaveData, tankId: number): boolean {
  const until = save.tankData[String(tankId)]?.tonicUntil ?? 0;
  return until > save.playSeconds;
}

/** Remaining seconds of Rich Kelp Tonic on this tank (0 when inactive). */
export function tonicRemaining(save: SaveData, tankId: number): number {
  const until = save.tankData[String(tankId)]?.tonicUntil ?? 0;
  return Math.max(0, Math.ceil(until - save.playSeconds));
}

/** Dispatch one creature from any tank or the Reserve for Survey Credits. */
export function dispatchCreature(save: SaveData, creatureId: number): { ok: true; earned: number; name: string; species: SpeciesId } | { ok: false; why: string } {
  const fromTanks = save.creatures.findIndex((c) => c.id === creatureId);
  const fromRes = fromTanks < 0 ? (save.reserve ?? []).findIndex((c) => c.id === creatureId) : -1;
  const c = fromTanks >= 0 ? save.creatures[fromTanks] : fromRes >= 0 ? save.reserve![fromRes] : null;
  if (!c) return { ok: false, why: 'Creature not found' };
  if (c.stage === 'egg') return { ok: false, why: 'Eggs cannot be dispatched yet' };
  const earned = creatureValue(c);
  if (fromTanks >= 0) save.creatures.splice(fromTanks, 1);
  else save.reserve!.splice(fromRes, 1);
  save.credits = creditsOf(save) + earned;
  return { ok: true, earned, name: creatureName(c), species: c.species };
}

/**
 * Find surplus grown common creatures that are safe to batch-dispatch:
 * - strictly common (no rare/uncommon/radiant/heirloom/Choir traits);
 * - does not match any of Linnea's active requests;
 * - always keeps at least 2 of each species (protecting breeding pairs)
 *   and at least 1 of each (species, colour, pattern) look;
 * - prefers dispatching from the Reserve first, then tanks.
 */
export function duplicateCommonIds(save: SaveData): { ids: number[]; totalCredits: number } {
  const reserve = save.reserve ?? [];
  const all = [...save.creatures, ...reserve].filter((c) => c.stage !== 'egg');
  const speciesCounts = new Map<SpeciesId, number>();
  const lookCounts = new Map<string, number>();
  for (const c of all) {
    speciesCounts.set(c.species, (speciesCounts.get(c.species) ?? 0) + 1);
    const tr = traitsOf(c);
    const lk = `${c.species}:${tr.colour}:${tr.pattern}`;
    lookCounts.set(lk, (lookCounts.get(lk) ?? 0) + 1);
  }
  const reqs = save.requests?.active ?? [];
  // Prefer Reserve creatures first, then tank creatures.
  const candidates = [...reserve, ...save.creatures];
  const ids: number[] = [];
  let totalCredits = 0;
  for (const c of candidates) {
    if (c.stage !== 'grown') continue;
    const tr = traitsOf(c);
    if (tr.choir || tr.heirloom || tr.radiant || isRare(tr) || isUncommon(tr)) continue;
    if (reqs.some((q) => matchesRequest(q, c.species, tr))) continue;
    const spCount = speciesCounts.get(c.species) ?? 0;
    const lk = `${c.species}:${tr.colour}:${tr.pattern}`;
    const lkCount = lookCounts.get(lk) ?? 0;
    if (spCount <= 2 || lkCount <= 1) continue;
    speciesCounts.set(c.species, spCount - 1);
    lookCounts.set(lk, lkCount - 1);
    ids.push(c.id);
    totalCredits += creatureValue(c);
  }
  return { ids, totalCredits };
}

/** Batch-dispatch all safe duplicate common adults in one tap. */
export function dispatchDuplicateCommons(save: SaveData): { count: number; earned: number } {
  const { ids } = duplicateCommonIds(save);
  let count = 0;
  let earned = 0;
  for (const id of ids) {
    const res = dispatchCreature(save, id);
    if (res.ok) {
      count += 1;
      earned += res.earned;
    }
  }
  return { count, earned };
}

/** Buy an exclusive decoration from the Supply Buoy. */
export function buyExchangeDecor(save: SaveData, id: DecorId): string | null {
  const offer = EXCHANGE_DECOR.find((o) => o.id === id);
  if (!offer) return 'Unknown decoration';
  if (!spendCredits(save, offer.cost)) return `Needs ${offer.cost} SC`;
  addDecor(save, id, 1);
  return null;
}

/** Buy a Rich Kelp Tonic and apply it immediately to a tank. */
export function applyTonic(save: SaveData, tankId: number): string | null {
  if (!spendCredits(save, TONIC_COST)) return `Needs ${TONIC_COST} SC`;
  const td = tankDataFor(save, tankId);
  td.tonicUntil = Math.max(td.tonicUntil ?? 0, save.playSeconds) + TONIC_SECONDS;
  return null;
}

/** Buy a supply crate or Echo whorl from the Supply Buoy. */
export function buySupply(save: SaveData, id: ExchangeSupplyOffer['id']): string | null {
  const offer = EXCHANGE_SUPPLIES.find((o) => o.id === id);
  if (!offer) return 'Unknown supply';
  if (!spendCredits(save, offer.cost)) return `Needs ${offer.cost} SC`;
  if (offer.id === 'whorl') {
    let n = 1;
    while (save.whorls.includes(`exchange:${n}`)) n++;
    save.whorls.push(`exchange:${n}`);
  } else if (offer.mat && offer.qty) {
    save.stored[offer.mat] = (save.stored[offer.mat] ?? 0) + offer.qty;
  }
  return null;
}

/** Discovered species eligible for a Mystery Rare Egg. */
export function discoveredSpecies(save: SaveData): SpeciesId[] {
  return SPECIES_ORDER.filter((sp) =>
    save.scans.includes(SPECIES[sp].scan)
    || Object.keys(save.book ?? {}).some((k) => k.startsWith(`${sp}:`)),
  );
}

/** Buy a Mystery Rare Egg (rare colour, bred-only pattern, or radiant) for a discovered species. */
export function buyMysteryEgg(save: SaveData, species: SpeciesId, rand = Math.random): { ok: true; egg: CreatureData } | { ok: false; why: string } {
  if (!discoveredSpecies(save).includes(species)) return { ok: false, why: 'Discover this species first' };
  if (!spendCredits(save, MYSTERY_EGG_COST)) return { ok: false, why: `Needs ${MYSTERY_EGG_COST} SC` };
  // Rare colour or bred-only pattern, with a 40% chance of radiant!
  const colour = rand() < 0.65 ? 3 : Math.floor(rand() * 4);
  const pattern = rand() < 0.65 ? 2 : Math.floor(rand() * 3);
  const radiant = rand() < 0.4;
  const egg = giftEgg(save, species, { colour, pattern, radiant });
  return { ok: true, egg };
}

export function decorLabel(id: DecorId): string {
  return DECOR[id]?.name ?? id;
}
