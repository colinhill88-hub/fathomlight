import type { SaveData } from './state';
import { seaSteps } from './sea';

/**
 * P33b: the hill under the base is the back of something asleep. As the sea recovers (src/game/sea.ts)
 * its sand and weed fall away in stages, and at the end its eye opens: only once somebody has sung with the
 * Choir (P47), because its trips are part of the ship's story. Rules only; the painting is src/world/sleeper.ts. Before the eye opens nothing here, or anywhere in the game, says what it is.
 */

/** Steps of recovered sea at which each stage of sand comes loose. */
export const SHED_AT = [1, 2, 4, 5] as const;
/** Steps of recovered sea at which the eye can open (of 15: it doesn't need every stretch whole). */
export const EYE_AT = 6;

export interface HillData {
  /** Stages already seen to fall (0..SHED_AT.length). */
  shed: number;
  /** Its eye has opened. */
  eye?: true;
}

export const shedDue = (save: SaveData): number => SHED_AT.filter((n) => seaSteps(save) >= n).length;
export const shedSeen = (save: SaveData): number => Math.min(shedDue(save), save.hill?.shed ?? 0);
export const eyeOpen = (save: SaveData): boolean => !!save.hill?.eye;
/** All its sand is off, the sea is loud enough, and it has heard the Choir: it opens as soon as he is close. */
export const eyeReady = (save: SaveData): boolean => !eyeOpen(save) && !!save.sanctum?.contact && shedSeen(save) >= SHED_AT.length && seaSteps(save) >= EYE_AT;

/**
 * Kestrel is outside, near the hill (`near`), or right by the boulder (`face`): the next thing it
 * does, if it is due, and written into the save. One at a time, so each is seen.
 */
export function stir(save: SaveData, near: boolean, face: boolean): 'shed' | 'eye' | null {
  const seen = shedSeen(save);
  if (near && seen < shedDue(save)) {
    save.hill = { ...save.hill, shed: seen + 1 };
    return 'shed';
  }
  if (face && eyeReady(save)) {
    save.hill = { shed: seen, eye: true };
    return 'eye';
  }
  return null;
}

/** The scans of the boulder, in order. Each can be read from its time on, so none is ever missed. */
export const ROCK_SCANS = ['warmrock', 'notrock', 'sleeper'] as const;
export function rockScan(save: SaveData): (typeof ROCK_SCANS)[number] | null {
  const next = ROCK_SCANS.find((id) => !save.scans.includes(id));
  if (next === 'notrock' && shedSeen(save) < 3) return null;
  if (next === 'sleeper' && !eyeOpen(save)) return null;
  return next ?? null;
}

export function fitHill(raw: unknown): HillData | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const d = raw as Partial<HillData>;
  const shed = typeof d.shed === 'number' && Number.isFinite(d.shed) ? Math.max(0, Math.min(SHED_AT.length, Math.floor(d.shed))) : 0;
  if (!shed && !d.eye) return undefined;
  return { shed, ...(d.eye ? { eye: true as const } : {}) };
}
