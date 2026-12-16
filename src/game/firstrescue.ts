/**
 * P10e: the first rescue. Two one-time kindnesses, both judged from the save:
 *  - until a first resident is settled in a habitat, an oxygen blackout leaves the first wild rescue
 *    in the specimen jar;
 *  - the first resident that isn't an egg brings one free cutting of its species' favourite plant.
 */
import { allKept, payCost, PLANTS, SPECIES, tankHasPlant } from './creatures';
import type { CreatureData, JarData, PlantId, SaveData, TankData } from './state';

/** Set once a resident has been deposited. Never removed, so releasing or moving residents changes nothing. */
export const SETTLED = 'rescue:settled';
/** Set once an older save has been looked at (see initFirstRescue). */
const CHECKED = 'rescue:v1';

export const RESCUE_NOTE = 'Emergency life support activated — your specimen jar kept your rescue safe.';

/**
 * Once per save: a player who already settled a resident gets neither kindness again. A save whose
 * only residents are still eggs keeps the planting, which waits for a young or grown one.
 */
export function initFirstRescue(save: SaveData): void {
  if (save.tips.includes(CHECKED)) return;
  save.tips.push(CHECKED);
  const kept: CreatureData[] = allKept(save);
  const history = save.tips.includes('care') || Object.values(save.dormant).some((n) => (n ?? 0) > 0) || Object.keys(save.book ?? {}).length > 0;
  if (!history && !kept.length) return;
  if (!save.tips.includes(SETTLED)) save.tips.push(SETTLED);
  const eggsOnly = kept.length > 0 && kept.every((c) => c.stage === 'egg') && !Object.values(save.dormant).some((n) => (n ?? 0) > 0) && !Object.keys(save.book ?? {}).length;
  if (!eggsOnly) save.firstPlant ??= 'done';
}

/**
 * Empty the jar for a blackout. The protected rescue (the oldest wild catch, air blackouts only,
 * before the first deposit) stays in it and is returned; `lose` deals with every other creature.
 */
export function emptyJarForBlackout(save: SaveData, cause: 'air' | 'suit', lose: (j: JarData) => void): JarData | null {
  const held = [save.jar, save.jar2].filter((j): j is JarData => !!j);
  const kept = cause === 'air' && !save.tips.includes(SETTLED) ? (held.find((j) => !j.keep) ?? null) : null;
  save.jar = kept;
  save.jar2 = null;
  for (const j of held) if (j !== kept) lose(j);
  return kept;
}

/** The plant whose free cutting is still waiting to be planted. */
export function pendingPlant(save: SaveData): PlantId | null {
  return save.firstPlant && save.firstPlant !== 'done' ? save.firstPlant : null;
}

/**
 * Call after a creature from the jar has been deposited. Returns the cutting awarded by this
 * deposit (once per save), and whether the tank already grows that plant.
 */
export function settleResident(save: SaveData, c: Pick<CreatureData, 'species' | 'stage'>, td: TankData): { plant: PlantId; already: boolean } | null {
  if (!save.tips.includes(SETTLED)) save.tips.push(SETTLED);
  if (c.stage === 'egg' || save.firstPlant) return null;
  const plant = SPECIES[c.species].plant;
  const already = tankHasPlant(td, plant);
  save.cuttings[plant] = (save.cuttings[plant] ?? 0) + 1;
  save.firstPlant = already ? 'done' : plant;
  return { plant, already };
}

/** Plant in the Sanctuary: a cutting if there is one, otherwise the usual materials. */
export function plantInSanctuary(save: SaveData, td: TankData, plant: PlantId): 'cutting' | 'paid' | 'short' | 'already' {
  if (tankHasPlant(td, plant)) return 'already';
  const cutting = (save.cuttings[plant] ?? 0) > 0;
  if (cutting) save.cuttings[plant]!--;
  else if (!payCost(save, PLANTS[plant].cost)) return 'short';
  td.sanctuaryPlants ??= [];
  if (!td.sanctuaryPlants.includes(plant)) td.sanctuaryPlants.push(plant);
  if (!td.plant) td.plant = plant;
  if (save.firstPlant === plant) save.firstPlant = 'done';
  return cutting ? 'cutting' : 'paid';
}
