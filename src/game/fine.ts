import type { MaterialId, SaveData } from './state';

/**
 * P27a: fine materials (Colin, Dec 21, 2026: creature care sets how good the materials are, not only how many).
 *
 * A trusted creature in a well-kept tank makes some of its pieces fine (creatures.ts, fineShare). A fine piece goes
 * twice as far in the factory: a press batch of only fine pieces makes two parts, and the Petrel works counts a fine
 * piece as two. Everything else treats it as an ordinary piece.
 *
 * Fine pieces are counted for the whole base rather than tracked one by one, so they pass through trays, belts, the bag
 * and storage like any other. The press and the works use them first; anything else that spends materials takes the
 * ordinary ones first.
 */

/** Every piece of a material the player has anywhere on Earth. */
export function heldOf(save: SaveData, k: MaterialId): number {
  let n = save.bag[k] + save.stored[k] + (save.dropped?.items?.[k] ?? 0) + (save.droneCargo?.[k] ?? 0) + (save.sub?.hold?.[k] ?? 0) + (save.petrel?.delivered?.[k] ?? 0) + (save.sub?.works?.tray?.[k] ?? 0) + (save.orders?.tray?.[k] ?? 0);
  for (const td of Object.values(save.tankData)) n += td.out?.[k] ?? 0;
  for (const m of Object.values(save.machines)) n += (m as Partial<Record<MaterialId, number>>)[k] ?? 0;
  return Math.floor(n);
}

export function fineOf(save: SaveData, k: MaterialId): number {
  return save.fine?.[k] ?? 0;
}

export function addFine(save: SaveData, k: MaterialId): void {
  (save.fine ??= {})[k] = fineOf(save, k) + 1;
}

export function spendFine(save: SaveData, k: MaterialId, n: number): void {
  if (!save.fine || n <= 0) return;
  save.fine[k] = Math.max(0, fineOf(save, k) - n);
  if (!save.fine[k]) delete save.fine[k];
}

/** There are never more fine pieces than pieces: building, crafting and selling run down the ordinary ones first. */
export function settleFine(save: SaveData): void {
  if (!save.fine) return;
  for (const k of Object.keys(save.fine) as MaterialId[]) spendFine(save, k, fineOf(save, k) - heldOf(save, k));
}
