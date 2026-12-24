import type { MaterialId, SaveData } from './state';
import { eyeOpen } from './hill';
import { ICE_STRETCHES, shownStep, stepOf, STEPS, type IceId } from './sea';

/**
 * P40, the giant's first trip (Colin, Dec 24, 2026): under the ice. Once its eye is open Kestrel can feed
 * it what the base has to spare, and ask it to swim. The base comes along on its back with everything in it
 * still running, and it always swims home for nothing.
 *
 * Under the ice there is a roof. Kestrel can only breathe at a hole in it, inside a home he has built,
 * or aboard KS-1, and the cold makes him use his air faster. Creatures he raised bring the water back
 * (the two ice stretches in sea.ts), seals return with them, and the seals keep more holes open. So each
 * friend lets him go further.
 *
 * Only rules live here (no drawing); scripts/test-trip.mjs checks them. Progress is save.trip.
 */
export interface TripData {
  /** Away from home. Missing: at home. */
  at?: 'ice';
  /** Pieces it has eaten towards the next trip. */
  fed?: number;
  /** It has made the trip before. */
  been?: true;
  /** The whales have sung, and it has answered. */
  sung?: true;
}

/** What a trip out costs, in pieces of raw material. */
export const MEAL = 60;
/** It never eats the last of anything. */
export const KEEP_BACK = 15;
/** The most it takes in one go. */
export const MOUTHFUL = 20;
/** What it likes: things from the seabed, never what the press makes. */
export const FOOD: readonly MaterialId[] = ['scrap', 'copper', 'quartz', 'fibre', 'resin', 'brass'];
/** Air goes this much faster in the cold. */
export const COLD_BREATH = 2.4;

export const isAway = (save: SaveData): boolean => save.trip?.at === 'ice';
export const fed = (save: SaveData): number => Math.min(MEAL, save.trip?.fed ?? 0);
export const readyToSwim = (save: SaveData): boolean => eyeOpen(save) && !isAway(save) && fed(save) >= MEAL;

/** What the base could give it now, the biggest piles first. */
export function spare(save: SaveData): [MaterialId, number][] {
  return FOOD.map((k): [MaterialId, number] => [k, Math.max(0, (save.stored[k] ?? 0) - KEEP_BACK)])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
}

/** One mouthful out of storage. Returns how many pieces it took. */
export function feed(save: SaveData): number {
  if (!eyeOpen(save) || isAway(save)) return 0;
  let want = Math.min(MOUTHFUL, MEAL - fed(save));
  let took = 0;
  while (want > 0) {
    // One at a time from whatever there is most of, so no pile is emptied for it.
    const [top] = spare(save);
    if (!top) break;
    save.stored[top[0]] -= 1;
    want--;
    took++;
  }
  if (took) save.trip = { ...save.trip, fed: fed(save) + took };
  return took;
}

/** It swims out. The meal is used up. */
export function setOff(save: SaveData): boolean {
  if (!readyToSwim(save)) return false;
  const { fed: _eaten, ...rest } = save.trip!;
  save.trip = { ...rest, at: 'ice', been: true };
  return true;
}

/** It swims home: always, and for nothing. */
export function headHome(save: SaveData): boolean {
  if (!isAway(save)) return false;
  const { at: _at, ...rest } = save.trip!;
  save.trip = rest;
  return true;
}

/** The breathing holes from east to west: which water keeps each one open, and from which step. The first is always open. */
export const HOLE_RULES: readonly { at: IceId | null; step: number }[] = [
  { at: null, step: 0 },
  { at: 'thin', step: 1 },
  { at: 'thin', step: 3 },
  { at: 'old', step: 1 },
  { at: 'old', step: 2 },
];
/** Open once Kestrel has seen the water change, so none opens behind his back. */
export const holesOpen = (save: SaveData): boolean[] => HOLE_RULES.map((h) => !h.at || shownStep(save, h.at) >= h.step);

/** Both waters whole: the whales can sing. */
export const iceWhole = (save: SaveData): boolean => ICE_STRETCHES.every((s) => shownStep(save, s.id) >= STEPS);
export const songDue = (save: SaveData): boolean => isAway(save) && iceWhole(save) && !save.trip?.sung;
/** Seals and whales about, for each step seen. */
export const SEALS = [0, 1, 2, 3] as const;
export const WHALES = [0, 1, 2, 4] as const;

/** Where Linnea's hints and the goal line stand under the ice. */
export type IceHint = 'ice-arrive' | 'ice-friend' | 'ice-see' | 'ice-more' | 'ice-whole';
export function iceHint(save: SaveData): IceHint {
  if (iceWhole(save)) return 'ice-whole';
  if (ICE_STRETCHES.some((s) => stepOf(save, s.id) > shownStep(save, s.id))) return 'ice-see';
  if (ICE_STRETCHES.some((s) => shownStep(save, s.id) > 0)) return 'ice-more';
  return save.tips.includes('linnea:ice') ? 'ice-friend' : 'ice-arrive';
}

/** Read back from a save: anything odd is dropped, and a base can only be away if the giant could have woken. */
export function fitTrip(raw: unknown, awake: boolean): TripData | undefined {
  if (!raw || typeof raw !== 'object' || !awake) return undefined;
  const d = raw as Partial<TripData>;
  const out: TripData = {};
  if (d.at === 'ice') out.at = 'ice';
  if (typeof d.fed === 'number' && Number.isFinite(d.fed) && d.fed >= 1) out.fed = Math.min(MEAL, Math.floor(d.fed));
  if (d.been === true || out.at) out.been = true;
  if (d.sung === true) out.sung = true;
  return Object.keys(out).length ? out : undefined;
}
