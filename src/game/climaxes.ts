import type { SaveData } from './state';
import { groundY } from '../world/terrain';

/**
 * Dungeon climaxes and shortcut exits for Fathomlight's three major Earth sites:
 *
 *  1. Kelp Caves: unsealing the Outflow Sluice beside the Cutter Cache launches Kestrel
 *     up a rushing limestone chimney to a permanent shortcut grate on the upper plateau.
 *  2. The Corvina: taking the Pressure Suit drawings ('2') in the Survey Lab starts a
 *     45-second Rising Bilge Surge; unsealing the Seaward Bulkhead ('W') vents the ship
 *     and opens her permanent lower-hull shortcut door (`save.corvina.door`).
 *  3. The Fulmar: restoring power awakens the Array Keeper in the east wing (when armed),
 *     and unsealing the East Hydrophone Hatch ('W') opens a fast deep-floor shortcut (`save.fulmarEscape`).
 *
 * All rules are pure and Node-tested in scripts/test-progression.mjs.
 */

/** World positions for the Kelp Caves Outflow Sluice (bottom in KC.cache, top on the plateau west of the Race). */
export const KC_FLUME = {
  valve: { x: 19045, y: 1625 },
  top: { x: 18860, y: Math.round(groundY(18860) - 65) },
  rideSeconds: 2.1,
} as const;

/** Duration (seconds) of the Corvina's Rising Bilge escape sequence before gentle reset to the Survey Lab. */
export const CORVINA_SURGE_SECONDS = 45;

/** World position outside the Fulmar's East Hydrophone Escape Hatch (trench floor, east end of station). */
export const FULMAR_EAST_EXIT = { x: 32080, y: 7145 } as const;

export const FULMAR_WARDEN_BEATEN = 'k';

/** Can the Kelp Caves Outflow Sluice be unsealed right now? (Requires finding the Cutter Cache first.) */
export function canOpenKcFlume(save: Pick<SaveData, 'kcFlumeOpen' | 'finds' | 'blueprints' | 'gear'>): boolean {
  if (save.kcFlumeOpen) return false;
  return save.finds.includes('cache') || save.blueprints.includes('cutter') || save.gear.includes('cutter');
}

/** Should taking find `id` in the Corvina trigger the Rising Bilge escape sequence? */
export function triggersCorvinaSurge(id: string, save: Pick<SaveData, 'corvina'>): boolean {
  return id === '2' && !save.corvina.door;
}

/** Normalized 0..1 rising bilge height during the Corvina escape climax. */
export function corvinaSurgeLevel(elapsed: number): number {
  if (elapsed <= 0) return 0;
  return Math.max(0, Math.min(1, elapsed / CORVINA_SURGE_SECONDS));
}

/** Has the Fulmar's Array Warden been defeated? */
export function fulmarWardenBeaten(save: Pick<SaveData, 'fulmar'>): boolean {
  return save.fulmar.taken.includes(FULMAR_WARDEN_BEATEN);
}
