import { TRUSTED_BOND, type CreatureData, type SaveData, type SpeciesId } from './state';

/**
 * Riders (Dec 22, 2026): up to two creatures travel in KS-1, and each species changes what she can do.
 * The rules, with no drawing; the drawing is src/actors/riders.ts and the seats are in src/ui/dock.ts.
 *
 * A rider stays in its save list (its tank or the reserve). While KS-1 is out it makes nothing at home,
 * so each trip is a choice. Perks need the diver aboard and KS-1 undocked, except the crab's patching,
 * which goes on whenever she is out. Where a KS-1 module already does the same thing, the better of
 * the two counts, never both.
 */
export const MAX_RIDERS = 2;

/** Dapple ray: cruise and boost speed. */
export const RAY_SPEED = 1.25;
/** Puffcap: how fast her air reserve falls (the habitat pod's quarter is better and wins). */
export const PUFFCAP_AIR = 0.5;
export const HABITAT_AIR = 0.25;
/** Tinker crab: about 1% of hull every 3 s, and only up to this. The dock does the rest. */
export const CRAB_PATCH_PER_SECOND = 0.01 / 3;
export const CRAB_PATCH_CAP = 0.75;
/** Cinder snail: how hard a knock against rock dents her. */
export const SNAIL_KNOCK = 0.5;
/** Kiln eel: seconds to charge again, and how near a hunter must be to the bite to feel it (world units). */
export const EEL_RECHARGE = 20;
export const EEL_REACH = 90;
/** Chime seahorse: how much currents move her (the same as the ballast pod). */
export const HORSE_CURRENT = 0.2;
export const BALLAST_CURRENT = 0.2;
/** Lantern shrimp: a warm light all round her, about as wide as the floodlights (radius 1150). Hunters do not notice it. */
export const SHRIMP_LIGHT: { radius: number; intensity: number; color: [number, number, number] } = { radius: 950, intensity: 1.35, color: [1, 0.78, 0.46] };
/** Glowfin: materials this near (world units, about 25 m, as the sonar dome) are marked for a while, every few seconds. */
export const GLOWFIN_REACH = 1900;
export const GLOWFIN_EVERY = 4;
export const GLOWFIN_SHOWN = 2.5;

export const RIDER_PERK: Record<SpeciesId, string> = {
  ray: 'She sails a quarter faster.',
  shrimp: 'Its lantern lights the water around her. Hunters do not notice it.',
  puffcap: 'Her air lasts twice as long.',
  crab: 'Patches her dents while she is out, up to 75% hull.',
  snail: 'Knocks against rock dent her half as much.',
  eel: 'Shocks a hunter that bites her, then recharges for 20 seconds.',
  horse: 'Currents move her only a fifth as much.',
  glowfin: 'Marks materials within 25 m, through rock.',
};

/** Grown, and trusting enough to come along. */
export function canRide(c: CreatureData): boolean {
  return c.stage === 'grown' && (c.bond ?? 0) >= TRUSTED_BOND;
}

/** Those who could ride: the creatures in the tank and the reserve. */
function pool(save: SaveData): CreatureData[] {
  return [...save.creatures, ...(save.reserve ?? [])];
}

/** Who rides now: whoever is still here and still eligible, one of a species, two at most. */
export function riders(save: SaveData): CreatureData[] {
  const ids = save.sub?.riders;
  const out: CreatureData[] = [];
  if (!ids?.length) return out;
  const all = pool(save);
  for (const id of ids) {
    const c = all.find((x) => x.id === id && canRide(x));
    if (c && out.length < MAX_RIDERS && !out.some((r) => r.species === c.species)) out.push(c);
  }
  return out;
}

/** Forget riders who are gone or can no longer come. */
export function pruneRiders(save: SaveData): void {
  const s = save.sub;
  if (!s?.riders) return;
  const ids = riders(save).map((c) => c.id);
  if (ids.length === s.riders.length) return;
  if (ids.length) s.riders = ids;
  else delete s.riders;
}

/** Seats can be changed only while she is berthed, and only once she sails. */
export function canChangeRiders(save: SaveData): boolean {
  return save.sub?.stage === 'built' && save.sub.docked;
}

/** Who could take a free seat: eligible, and no one of its species aboard already. */
export function eligibleRiders(save: SaveData): CreatureData[] {
  const taken = new Set(riders(save).map((c) => c.species));
  return pool(save).filter((c) => canRide(c) && !taken.has(c.species));
}

export function seatRider(save: SaveData, id: number): boolean {
  pruneRiders(save);
  if (!canChangeRiders(save) || riders(save).length >= MAX_RIDERS || !eligibleRiders(save).some((c) => c.id === id)) return false;
  (save.sub!.riders ??= []).push(id);
  return true;
}

export function leaveRider(save: SaveData, id: number): boolean {
  const s = save.sub;
  if (!canChangeRiders(save) || !s?.riders?.includes(id)) return false;
  s.riders = s.riders.filter((x) => x !== id);
  if (!s.riders.length) delete s.riders;
  return true;
}

/** KS-1 is built and away from her berth. */
function isOut(save: SaveData): boolean {
  return save.sub?.stage === 'built' && !save.sub.docked;
}

/** Away with her: this one makes nothing at home for now. */
export function isRidingOut(save: SaveData, c: CreatureData): boolean {
  return !!save.sub?.riders?.length && isOut(save) && riders(save).some((r) => r.id === c.id);
}

/** Is this species' perk working: aboard, undocked, and that rider with them? */
export function perk(save: SaveData, species: SpeciesId): boolean {
  return !!save.sub?.aboard && isOut(save) && riders(save).some((c) => c.species === species);
}

export function speedFactor(save: SaveData): number {
  return perk(save, 'ray') ? RAY_SPEED : 1;
}

/** How fast her air reserve falls. */
export function airFactor(save: SaveData): number {
  return Math.min(save.sub?.modules.includes('habitat') ? HABITAT_AIR : 1, perk(save, 'puffcap') ? PUFFCAP_AIR : 1);
}

/** How hard a knock against rock dents her. */
export function knockFactor(save: SaveData): number {
  return perk(save, 'snail') ? SNAIL_KNOCK : 1;
}

/** How far currents carry her. */
export function currentFactor(save: SaveData): number {
  return Math.min(save.sub?.modules.includes('ballast') ? BALLAST_CURRENT : 1, perk(save, 'horse') ? HORSE_CURRENT : 1);
}

/** The crab works whenever she is out, aboard or not. A breached hull is for the dock. */
export function patchHull(save: SaveData, dt: number): void {
  const s = save.sub;
  if (!s || s.hull <= 0 || s.hull >= CRAB_PATCH_CAP || !isOut(save) || !riders(save).some((c) => c.species === 'crab')) return;
  s.hull = Math.min(CRAB_PATCH_CAP, s.hull + CRAB_PATCH_PER_SECOND * dt);
}

/** A hunter has bitten: true if the eel shocks it (no dent), and then it must charge again. `now` is play time in seconds. */
export function eelShock(save: SaveData, charge: { ready: number }, now: number): boolean {
  if (!perk(save, 'eel') || now < charge.ready) return false;
  charge.ready = now + EEL_RECHARGE;
  return true;
}

/** Are the glowfin's marks showing just now? */
export function glowfinMarking(save: SaveData, now: number): boolean {
  return perk(save, 'glowfin') && now % GLOWFIN_EVERY < GLOWFIN_SHOWN;
}

/** The first trip with riders aboard: who they are, once per save (else null). */
export function firstRide(save: SaveData): CreatureData[] | null {
  if (!save.sub?.aboard || !isOut(save) || !save.sub.riders?.length || save.tips.includes('riders')) return null;
  const who = riders(save);
  if (!who.length) return null;
  save.tips.push('riders');
  return who;
}
