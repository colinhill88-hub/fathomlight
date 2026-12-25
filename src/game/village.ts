import type { SaveData } from './state';
import { shownStep } from './sea';
import { FIRST_GAME, HIDES, HOMES, type Hide } from '../world/villagePlan';

/**
 * P46, the drowned village: where the giant swims on its third trip (Colin, Dec 24, 2026). Nobody has lived
 * there for a hundred years but one octopus, who is shy, and has run off with the clapper of the village bell.
 *
 * Once somebody has moved into the lanes it comes out to play. It hides, and waves an arm when Kestrel is near.
 * Found three times, it gives the clapper back. Then the bell can ring again. After that it goes on hiding, for the
 * fun of it, and each time leaves him something the base is short of.
 *
 * Each friend Kestrel lets go here moves into a house: its windows light up, and now and then there is something left
 * by the wall for him.
 *
 * Rules only; the houses are in world/villagePlan.ts and the drawing in world/villageWater.ts. Checked by
 * scripts/test-village.mjs. Progress is part of save.trip.
 */
export interface VillageData {
  /** How often Kestrel has found the octopus, ever. */
  tag?: number;
  /** First game: seconds he has looked for it where it hides now. */
  look?: number;
  /** After the first game: which place it hides in next, and the play time from which it is there. */
  hid?: [number, number];
  /** The clapper is back in the bell, and it has rung. */
  bell?: true;
  /** Which gifts he has taken, and in which round of them. */
  gifts?: [number, number];
  /** Both waters whole: the octopus has rung the bell itself. */
  rang?: true;
}

/** Finds until it gives the clapper back. */
export const GAME = FIRST_GAME.length;
/** Seconds it sits and laughs before it hides again. */
export const REST = 70;
/** Pieces it leaves behind when found. */
export const PRIZE = 5;
/** Seconds between gifts by a wall, and pieces in each. */
export const GIFT_SECONDS = 210;
export const GIFT_PIECES = 3;
/** Sharks asleep by the walls, and sunfish over the green, for each step seen. */
export const CATS = [0, 1, 2, 3] as const;
export const SUNFISH = [0, 1, 2, 3] as const;

const here = (save: SaveData): boolean => save.trip?.at === 'village';
/** It only plays once the lanes are not empty any more. */
export const playing = (save: SaveData): boolean => here(save) && shownStep(save, 'lanes') >= 1;
export const tags = (save: SaveData): number => save.trip?.tag ?? 0;

/** Where it is hiding now, or null while it isn't. */
export function hiding(save: SaveData): Hide | null {
  if (!playing(save)) return null;
  if (tags(save) < GAME) return HIDES.find((h) => h.id === FIRST_GAME[tags(save)])!;
  // The clapper comes first.
  if (!save.trip!.bell) return null;
  const [at, from] = save.trip!.hid ?? [0, 0];
  return save.playSeconds >= from ? HIDES[at % HIDES.length] : null;
}

/** P53: after this long in the village the goal line names the house it is in, and later points right at it. */
export const NAME_AFTER = 75;
export const SHOW_AFTER = 180;
/** Time spent looking, while there is somebody to look for in the first game. */
export function lookFor(save: SaveData, dt: number): void {
  if (tags(save) < GAME && hiding(save)) save.trip!.look = Math.min(SHOW_AFTER, (save.trip!.look ?? 0) + dt);
}
export const clue = (save: SaveData): 'lanes' | 'where' | 'spot' => {
  const t = save.trip?.look ?? 0;
  return t >= SHOW_AFTER ? 'spot' : t >= NAME_AFTER ? 'where' : 'lanes';
};

/** Kestrel has found it. `pick` is 0..1, and chooses the next place. Returns true when it gives the clapper back. */
export function foundIt(save: SaveData, pick: number): boolean {
  const was = hiding(save);
  if (!was) return false;
  save.trip!.tag = tags(save) + 1;
  delete save.trip!.look;
  // Never the same place twice running.
  const step = 1 + Math.min(HIDES.length - 2, Math.floor(pick * (HIDES.length - 1)));
  if (tags(save) >= GAME) save.trip!.hid = [(HIDES.indexOf(was) + step) % HIDES.length, Math.floor(save.playSeconds) + REST];
  return tags(save) === GAME;
}

/** He has the clapper, and the bell is still dumb. */
export const hasClapper = (save: SaveData): boolean => tags(save) >= GAME && !save.trip?.bell;
/** Hang it, and ring. */
export function ringBell(save: SaveData): boolean {
  if (!here(save) || !hasClapper(save)) return false;
  save.trip!.bell = true;
  save.trip!.hid = [HIDES.length - 1, Math.floor(save.playSeconds) + REST];
  return true;
}
/** Both waters whole, and it has not rung the bell yet. */
export const ringsItself = (save: SaveData): boolean => here(save) && !!save.trip?.bell && !save.trip.rang && shownStep(save, 'lanes') >= 3 && shownStep(save, 'green') >= 3;

/** Which houses somebody has moved into. */
export const lived = (save: SaveData): boolean[] => HOMES.map((h) => shownStep(save, h.water) >= h.step);
const round = (save: SaveData): number => Math.floor(save.playSeconds / GIFT_SECONDS);
/** The houses with something left by the wall now. */
export function giftsLeft(save: SaveData): number[] {
  if (!here(save)) return [];
  const [when, taken] = save.trip!.gifts ?? [-1, 0];
  const gone = when === round(save) ? taken : 0;
  return lived(save).flatMap((l, i) => (l && !(gone & (1 << i)) ? [i] : []));
}
export function takeGift(save: SaveData, i: number): boolean {
  if (!giftsLeft(save).includes(i)) return false;
  const now = round(save);
  save.trip!.gifts = [now, (save.trip!.gifts?.[0] === now ? save.trip!.gifts[1] : 0) | (1 << i)];
  return true;
}

const pair = (v: unknown): [number, number] | undefined => (Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n >= 0) ? [v[0], v[1]] : undefined);
/** Read back from a save. `away`: the base is there now. */
export function fitVillage(d: Partial<VillageData>, away: boolean): VillageData {
  const out: VillageData = {};
  if (Number.isInteger(d.tag) && d.tag! > 0) out.tag = d.tag;
  if (d.bell === true && (out.tag ?? 0) >= GAME) out.bell = true;
  if (d.rang === true && out.bell) out.rang = true;
  const hid = pair(d.hid);
  const gifts = pair(d.gifts);
  if (away && typeof d.look === 'number' && d.look > 0 && (out.tag ?? 0) < GAME) out.look = Math.min(SHOW_AFTER, d.look);
  if (away && hid) out.hid = hid;
  if (away && gifts) out.gifts = gifts;
  return out;
}
