import { fineOf, spendFine } from './fine';
import type { MaterialId, SaveData } from './state';

/**
 * What a big build (KS-1, the Petrel) draws on: base storage, plus a tray of what Kestrel hands over himself. The tray
 * is outside the storage limit. A fine piece counts as two (fine.ts), so well-kept creatures halve a build.
 */
export type Recipe = Partial<Record<MaterialId, number>>;

const entries = (r: Recipe) => Object.entries(r) as [MaterialId, number][];

export function stockOf(save: SaveData, tray: Recipe | undefined, k: MaterialId): number {
  return (save.stored[k] ?? 0) + (tray?.[k] ?? 0);
}

/** What that stock is worth to the build: a fine piece counts as two. */
export function stockValue(save: SaveData, tray: Recipe | undefined, k: MaterialId): number {
  const stock = stockOf(save, tray, k);
  return stock + Math.min(fineOf(save, k), stock);
}

/** What one part still lacks, in recipe order. Empty when it can be made. */
export function lacking(save: SaveData, tray: Recipe | undefined, recipe: Recipe): [MaterialId, number][] {
  return entries(recipe).map(([k, n]): [MaterialId, number] => [k, n - stockValue(save, tray, k)]).filter(([, n]) => n > 0);
}

/** Move only what one part still lacks from the dive bag to the tray. Returns how many pieces moved. */
export function handOver(save: SaveData, tray: Recipe, recipe: Recipe): number {
  let moved = 0;
  for (const [k, n] of lacking(save, tray, recipe)) {
    const count = Math.min(save.bag[k] ?? 0, n);
    if (count <= 0) continue;
    tray[k] = (tray[k] ?? 0) + count;
    save.bag[k] -= count;
    moved += count;
  }
  return moved;
}

/** Spend one part's materials: fine pieces first (two for one), from the tray, then from storage. What the tray has left goes to storage. */
export function spendStock(save: SaveData, tray: Recipe, recipe: Recipe): void {
  for (const [k, n] of entries(recipe)) {
    const stock = stockOf(save, tray, k);
    const fine = Math.min(fineOf(save, k), stock);
    let used = Math.min(fine, Math.floor(n / 2));
    // An odd one out is an ordinary piece, unless only fine ones are left.
    if (n - used * 2 > stock - fine) used = Math.min(fine, used + 1);
    const items = used + Math.max(0, n - used * 2);
    spendFine(save, k, used);
    const fromTray = Math.min(tray[k] ?? 0, items);
    tray[k] = (tray[k] ?? 0) - fromTray;
    save.stored[k] = (save.stored[k] ?? 0) - (items - fromTray);
  }
  for (const [k, n] of entries(tray)) {
    save.stored[k] = (save.stored[k] ?? 0) + n;
    delete tray[k];
  }
}
