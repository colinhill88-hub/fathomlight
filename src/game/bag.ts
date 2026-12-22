/**
 * P10d: taking cargo out of the dive bag, and saying why something won't fit.
 * Discarding is permanent (the only drop the world knows how to hold is the single
 * blackout bag, which this must never touch). Base storage, gear, creatures, finds
 * and progress are never read or changed here.
 */
import { bagLimits, carriedKg, EUROPA_KG, MATERIAL_ORDER, MATERIALS, type DroppedBag, type MaterialId, type SaveData } from './state';

/**
 * P13k: what of the dropped bag fits in the dive bag now. Recovery never goes over the full load:
 * whatever doesn't fit stays in the dropped bag. Nothing is changed here; the caller moves the cargo.
 */
export function splitDropped(d: SaveData, bag: DroppedBag | null | undefined = d.dropped): Split<MaterialId> & { eu: Split<keyof typeof EUROPA_KG> } {
  const max = bagLimits(d).max;
  let kg = carriedKg(d);
  const split = <K extends string>(items: Partial<Record<K, number>>, order: K[], weigh: (k: K) => number): Split<K> => {
    const out: Split<K> = { taken: {}, left: {} };
    for (const k of order) {
      const n = items[k] ?? 0;
      if (n <= 0) continue;
      const each = weigh(k);
      const fit = each > 0 ? Math.max(0, Math.min(n, Math.floor((max - kg + 1e-6) / each))) : n;
      if (fit > 0) out.taken[k] = fit;
      if (n - fit > 0) out.left[k] = n - fit;
      kg += fit * each;
    }
    return out;
  };
  return {
    ...split(bag?.items ?? {}, [...MATERIAL_ORDER], (k) => MATERIALS[k].kg),
    eu: split(bag?.eu ?? {}, Object.keys(EUROPA_KG) as (keyof typeof EUROPA_KG)[], (k) => EUROPA_KG[k]),
  };
}
interface Split<K extends string> {
  taken: Partial<Record<K, number>>;
  left: Partial<Record<K, number>>;
}

/** A weight to one decimal, for showing. */
export const showKg = (kg: number): number => Math.round(kg * 10) / 10;

/** Throw away up to `count` of one material. Returns how many really went. */
export function discardFromBag(d: SaveData, kind: MaterialId, count: number): number {
  const n = Math.max(0, Math.min(Math.floor(count) || 0, d.bag[kind] || 0));
  if (n) d.bag[kind] -= n;
  return n;
}

/** The one discard waiting for a yes. Asking the same thing again means "keep it". */
export class DiscardAsk {
  pending: { kind: MaterialId; all: boolean } | null = null;

  ask(kind: MaterialId, all: boolean): void {
    this.pending = this.pending?.kind === kind && this.pending.all === all ? null : { kind, all };
  }

  cancel(): void {
    this.pending = null;
  }

  /** The yes: what to throw away, handed out only once. */
  take(d: SaveData): { kind: MaterialId; count: number } | null {
    const p = this.pending;
    this.pending = null;
    return p ? { kind: p.kind, count: p.all ? d.bag[p.kind] : 1 } : null;
  }
}

/** The kg that must be freed before one more of this fits; 0 when it already does. */
export function kgShort(d: SaveData, kind: MaterialId): number {
  const over = carriedKg(d) + MATERIALS[kind].kg - bagLimits(d).max;
  return over > 1e-6 ? Math.ceil(over * 10 - 1e-6) / 10 : 0;
}

/** The full-bag warning. `open` says how to get to the Bag tab on the player's device. */
export function fullBagText(d: SaveData, kind: MaterialId, open: string): string {
  const m = MATERIALS[kind];
  return `Won't fit: you carry ${showKg(carriedKg(d))} of ${bagLimits(d).max} kg. ${m.name} weighs ${m.kg} kg, so free ${kgShort(d, kind)} kg. ${open} to discard cargo, or unload at a storage pod inside the base.`;
}
