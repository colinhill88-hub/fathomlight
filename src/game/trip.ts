import type { MaterialId, SaveData } from './state';
import type { Place } from '../world/west';
import { eyeOpen } from './hill';
import { TIDE_CYCLE } from './tide';
import { AWAY, shownStep, stepOf, STEPS, type IceId } from './sea';
import { fitTreasures, hasTreasure, treasureAt, type TreasureData } from './treasures';
import { fitVillage, type VillageData } from './village';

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
 * P42, the river mouth (Colin chose it the same day): there the sea itself rises and falls (tide.ts). At high
 * water he swims over the mud, at low water he walks on it, and only then can he dig out what lies in it. There
 * is air everywhere, so it is the gentler trip. Living flats hold more. When both waters are whole the manatees
 * come to the base, to graze on the giant's brow.
 *
 * P46, the drowned village (Colin chose it): stone houses Kestrel swims in and out of, and an octopus that plays hide
 * and seek with him. Its own rules are in village.ts.
 *
 * P47: each place holds one thing the Petrel can't be built without (treasures.ts), and it only swims after first contact.
 *
 * Only rules live here (no drawing); scripts/test-trip.mjs checks them. Progress is save.trip.
 */
export interface TripData extends VillageData, TreasureData {
  /** Away from home. Missing: at home. */
  at?: Place;
  /** Pieces it has eaten towards the next trip. */
  fed?: number;
  /** It has been under the ice before. */
  been?: true;
  /** It has been to the river mouth before. */
  river?: true;
  /** It has been to the drowned village before. */
  village?: true;
  /** Play time when it came to the river mouth, at high water. */
  since?: number;
  /** Which places in the mud he has emptied, and on which tide. */
  dug?: [number, number];
  /** The manatees have been to graze on its brow. */
  grazed?: true;
  /** P43: how many strays Kestrel has carried to where they belong (strays.ts). */
  strays?: number;
  /** The whales have sung, and it has answered. */
  sung?: true;
}

export const PLACES: readonly Place[] = ['ice', 'river', 'village'];
/** What a save calls each place it has been to. */
const BEEN = { ice: 'been', river: 'river', village: 'village' } as const satisfies Record<Place, keyof TripData>;

/**
 * What its first trip out costs, in pieces of raw material. 45 since the playthrough of Dec 24, 2026: three meals of 60
 * was a wait, not a choice. P53: the next new places are a snack, and it swims back to a place it knows for nothing.
 */
export const MEAL = 45;
export const SNACK = 20;
/** It never eats the last of anything. Well under what the lines keep in storage by themselves (RAW_STOCK), so there is always some to spare. */
export const KEEP_BACK = 15;
/** The most it takes in one go. */
export const MOUTHFUL = 15;
/** What it likes: things from the seabed, never what the press makes. */
const COMMON: readonly MaterialId[] = ['scrap', 'copper', 'quartz', 'fibre', 'resin', 'brass'];
export const FOOD: readonly MaterialId[] = [...COMMON, 'moss', 'ore', 'bloom'];
/** Air goes this much faster in the cold. */
export const COLD_BREATH = 2.4;

export const isAway = (save: SaveData): boolean => !!save.trip?.at;
export const beenThere = (save: SaveData, to: Place): boolean => !!save.trip?.[BEEN[to]];
/** What the next new place costs. Nothing once it knows them all. */
export const mealFor = (save: SaveData): number => {
  const known = PLACES.filter((p) => beenThere(save, p)).length;
  return !known ? MEAL : known < PLACES.length ? SNACK : 0;
};
export const fed = (save: SaveData): number => Math.min(mealFor(save), save.trip?.fed ?? 0);
/** Pieces it still wants before it swims to `to`. */
export const wantsFor = (save: SaveData, to: Place): number => (beenThere(save, to) ? 0 : mealFor(save) - fed(save));
export const canSwim = (save: SaveData, to: Place): boolean => eyeOpen(save) && !isAway(save) && !wantsFor(save, to);
/** It would swim somewhere now. */
export const readyToSwim = (save: SaveData): boolean => PLACES.some((p) => canSwim(save, p));
/** It would eat, if there were something. */
export const hungry = (save: SaveData): boolean => eyeOpen(save) && !isAway(save) && fed(save) < mealFor(save);

/** What the base could give it now, the biggest piles first. */
export function spare(save: SaveData): [MaterialId, number][] {
  return FOOD.map((k): [MaterialId, number] => [k, Math.max(0, (save.stored[k] ?? 0) - KEEP_BACK)])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
}

export const spareCount = (save: SaveData): number => spare(save).reduce((n, [, k]) => n + k, 0);

/** One mouthful out of storage (`most`: as much as it is offered). Returns how many pieces it took. */
export function feed(save: SaveData, most = MOUTHFUL): number {
  if (!hungry(save)) return 0;
  let want = Math.min(most, mealFor(save) - fed(save));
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

/** It swims out. A new place uses up the meal; what it had beyond that, and what it ate before a free trip, still counts. */
export function setOff(save: SaveData, to: Place): boolean {
  if (!canSwim(save, to)) return false;
  const { fed: eaten = 0, ...rest } = save.trip ?? {};
  const left = beenThere(save, to) ? eaten : eaten - mealFor(save);
  save.trip = { ...rest, ...(left > 0 ? { fed: left } : {}), at: to, [BEEN[to]]: true, ...(to === 'river' ? { since: Math.floor(save.playSeconds) } : {}) };
  return true;
}

/** It swims home: always, and for nothing. */
export function headHome(save: SaveData): boolean {
  if (!isAway(save)) return false;
  const { at: _at, since: _since, dug: _dug, hid: _hid, gifts: _gifts, look: _look, lift: _lift, left: _left, ...rest } = save.trip!;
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

/** Both waters of a place whole. */
export const placeWhole = (save: SaveData, at: Place): boolean => AWAY[at].every((s) => shownStep(save, s.id) >= STEPS);
export const iceWhole = (save: SaveData): boolean => placeWhole(save, 'ice');
export const songDue = (save: SaveData): boolean => save.trip?.at === 'ice' && iceWhole(save) && !save.trip?.sung;
/** Seals and whales about, for each step seen. */
export const SEALS = [0, 1, 2, 3] as const;
export const WHALES = [0, 1, 2, 4] as const;

/** P42: seconds of tide so far. It was high water when the base arrived. */
export const tideTime = (save: SaveData): number => save.playSeconds - (save.trip?.since ?? 0);
export const HERONS = [0, 1, 2, 3] as const;
export const MANATEES = [0, 1, 2, 4] as const;
/** How many places in the mud hold something, for each step of the flats Kestrel has seen. */
export const MUD_FINDS = [3, 5, 7, 9] as const;
export const mudFinds = (save: SaveData): number => MUD_FINDS[shownStep(save, 'flats')];
/** Where on the flats, between the pools. The first ones are there from the start. */
export const MUD_SPOTS: readonly number[] = [-7400, -8060, -8720, -7960, -9115, -7530, -8190, -8640, -9245];
/** Pieces in each, and where one of the friends in the pools has turned the mud over. */
export const MUD_PIECES = 2;
export const TENDED_PIECES = 3;
/** P43: how many strays there are. All but the last settle in the pools and dig. */
export const STRAY_COUNT = 4;
export const friendsInMud = (save: SaveData): number => Math.min(STRAY_COUNT - 1, save.trip?.strays ?? 0);
/** Has a friend turned this place over? Each of them takes every third. */
export const tended = (save: SaveData, i: number): boolean => i % 3 < friendsInMud(save);
export const mudPieces = (save: SaveData, i: number): number => (tended(save, i) ? TENDED_PIECES : MUD_PIECES);
const tideNo = (save: SaveData): number => Math.floor(tideTime(save) / TIDE_CYCLE);
/** The places that still hold something. Each tide fills them again. */
export function mudLeft(save: SaveData): number[] {
  const [tide, dug] = save.trip?.dug ?? [-1, 0];
  const gone = tide === tideNo(save) ? dug : 0;
  return MUD_SPOTS.map((_, i) => i).filter((i) => i < mudFinds(save) && !(gone & (1 << i)));
}
const have = (save: SaveData, k: MaterialId): number => (save.stored[k] ?? 0) + (save.bag?.[k] ?? 0);
/** The raw material the base has least of. */
export const scarcest = (save: SaveData): MaterialId => COMMON.reduce((a, b) => (have(save, b) < have(save, a) ? b : a));
/** What lies there this tide: always raw material, so it can feed the giant again. A friend finds what the base has least of. */
export function mudHolds(save: SaveData, i: number): MaterialId {
  if (tended(save, i)) return scarcest(save);
  return COMMON[(i * 5 + tideNo(save)) % COMMON.length];
}
/** Dig one out. Returns what it was. */
export function digMud(save: SaveData, i: number): MaterialId | null {
  if (save.trip?.at !== 'river' || !mudLeft(save).includes(i)) return null;
  const tide = tideNo(save);
  save.trip.dug = [tide, (save.trip.dug?.[0] === tide ? save.trip.dug[1] : 0) | (1 << i)];
  return mudHolds(save, i);
}
/** Both of its waters whole, and nobody has scratched the giant's head yet. */
export const grazeDue = (save: SaveData): boolean => save.trip?.at === 'river' && placeWhole(save, 'river') && !save.trip?.grazed;

/** Where Linnea's hints and the goal line stand while the base is away. */
export type TripHint = `${Place}-${'arrive' | 'friend' | 'see' | 'find' | 'home' | 'more' | 'whole'}`;
export function tripHint(save: SaveData): TripHint {
  const at = save.trip?.at ?? 'ice';
  if (AWAY[at].some((s) => stepOf(save, s.id) > shownStep(save, s.id))) return `${at}-see`;
  if (!AWAY[at].some((s) => shownStep(save, s.id) > 0)) return save.tips.includes(`linnea:${at}`) ? `${at}-friend` : `${at}-arrive`;
  // P47: the story comes first while it lasts: what the ship needs from here, and then the way home.
  if (!save.ending && !hasTreasure(save, treasureAt(at).id)) return `${at}-find`;
  if (placeWhole(save, at)) return `${at}-whole`;
  return save.ending ? `${at}-more` : `${at}-home`;
}

/** Read back from a save: anything odd is dropped, and a base can only be away if the giant could have woken. */
export function fitTrip(raw: unknown, awake: boolean): TripData | undefined {
  if (!raw || typeof raw !== 'object' || !awake) return undefined;
  const d = raw as Partial<TripData>;
  const out: TripData = {};
  if (PLACES.includes(d.at as Place)) out.at = d.at;
  if (typeof d.fed === 'number' && Number.isFinite(d.fed) && d.fed >= 1) out.fed = Math.min(MEAL, Math.floor(d.fed));
  for (const p of PLACES) if (d[BEEN[p]] === true || out.at === p) out[BEEN[p]] = true;
  Object.assign(out, fitVillage(d, out.at === 'village'), fitTreasures(d, out.at));
  if (out.at === 'river' && typeof d.since === 'number' && Number.isFinite(d.since) && d.since > 0) out.since = d.since;
  if (out.at === 'river' && Array.isArray(d.dug) && d.dug.length === 2 && d.dug.every((n) => Number.isInteger(n) && n >= 0)) out.dug = [d.dug[0], d.dug[1]];
  if (Number.isInteger(d.strays) && d.strays! > 0) out.strays = Math.min(STRAY_COUNT, d.strays!);
  if (d.sung === true) out.sung = true;
  if (d.grazed === true) out.grazed = true;
  return Object.keys(out).length ? out : undefined;
}
