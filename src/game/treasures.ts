import type { SaveData } from './state';
import type { Place } from '../world/west';
import { shownStep } from './sea';
import { ICE_HOLES, SEA_X0, WORLD_X0 } from '../world/terrain';

/**
 * P47: what the Petrel can't be built without, one thing from each water the giant swims to (Colin, Dec 24, 2026:
 * "They should have things you need to progress the story and fix the ship"). Each stage of the ship asks for one, at
 * its first delivery (petrel.ts). All three are kept in save.trip.
 *
 *  - The fallen star, under the ice. It hangs frozen in the second hole until the seals open it, and then sinks. It
 *    is heavy, and really weighs on Kestrel (state.ts `carriedKg`): how fast he swims, how he sinks, his air, and what
 *    else fits in his bag. He may put it down and come back for it.
 *  - The seedling, past the oyster bank at the river mouth, ready once the flats have life in them.
 *  - The note of the bell in the drowned village (village.ts).
 *
 * Rules only; scripts/test-treasures.mjs checks them.
 */
export type TreasureId = 'star' | 'seed' | 'bell';
export interface TreasureData {
  /** He has brought the star through the passage. */
  star?: true;
  /** He is carrying it now. */
  lift?: true;
  /** Where on the floor he last put it down. Missing: under the hole it fell from. */
  left?: number;
  /** He has the seedling. */
  seed?: true;
}

export interface Treasure {
  id: TreasureId;
  at: Place;
  name: string;
  /** What the ship wants, before he knows where such a thing is: "Her hull needs ...". */
  wants: string;
  /** Where it is, once the giant can take him there. */
  where: string;
}
export const TREASURES: Record<TreasureId, Treasure> = {
  star: { id: 'star', at: 'ice', name: 'a fallen star', wants: 'iron that has already come through the sky', where: 'under the ice' },
  seed: { id: 'seed', at: 'river', name: 'a mangrove seedling', wants: 'a plant that drinks salt water', where: 'at the river mouth' },
  bell: { id: 'bell', at: 'village', name: 'the note of the drowned bell', wants: 'one deep note to steer by', where: 'in the drowned village' },
};
/** What lies in each place. */
export const treasureAt = (at: Place): Treasure => Object.values(TREASURES).find((t) => t.at === at)!;
export const hasTreasure = (save: SaveData, id: TreasureId): boolean => !!save.trip?.[id];

/** What the star weighs. With more than 8 kg in the bag he can't lift it as well. */
export const STAR_KG = 16;
/** What he carries besides his bag, in kg. */
export const liftKg = (save: SaveData): number => (save.trip?.lift ? STAR_KG : 0);
/** The hole it hangs in, and where it sinks to. */
export const STAR_X = ICE_HOLES[1];
export type StarState = 'ice' | 'floor' | 'hand' | 'gone';
export function starState(save: SaveData): StarState {
  if (save.trip?.at !== 'ice' || save.trip.star) return 'gone';
  if (save.trip.lift) return 'hand';
  return shownStep(save, 'thin') >= 1 ? 'floor' : 'ice';
}
export const starX = (save: SaveData): number => save.trip?.left ?? STAR_X;
/** Only on level ground he can reach again, well inside the water under the ice. */
const onFloor = (x: number): number => Math.round(Math.max(SEA_X0 + 1200, Math.min(WORLD_X0 - 560, x)));

export function liftStar(save: SaveData): boolean {
  if (starState(save) !== 'floor') return false;
  save.trip!.lift = true;
  return true;
}
/** Put down, or let go when everything went dark. It waits there. */
export function dropStar(save: SaveData, x: number): boolean {
  if (starState(save) !== 'hand') return false;
  delete save.trip!.lift;
  save.trip!.left = onFloor(x);
  return true;
}
/** Through the passage with it. */
export function bringStar(save: SaveData): boolean {
  if (starState(save) !== 'hand') return false;
  delete save.trip!.lift;
  delete save.trip!.left;
  save.trip!.star = true;
  return true;
}

/** The seedling stands in the mud past the oyster bank. */
export const SEED_X = -10080;
export const seedState = (save: SaveData): 'gone' | 'small' | 'ready' => (save.trip?.at !== 'river' || save.trip.seed ? 'gone' : shownStep(save, 'flats') >= 1 ? 'ready' : 'small');
export function takeSeed(save: SaveData): boolean {
  if (seedState(save) !== 'ready') return false;
  save.trip!.seed = true;
  return true;
}

/** Read back from a save. */
export function fitTreasures(d: Partial<TreasureData>, at: Place | undefined): TreasureData {
  const out: TreasureData = {};
  if (d.star === true) out.star = true;
  if (d.seed === true) out.seed = true;
  if (at === 'ice' && !out.star) {
    if (d.lift === true) out.lift = true;
    if (typeof d.left === 'number' && Number.isFinite(d.left)) out.left = onFloor(d.left);
  }
  return out;
}
