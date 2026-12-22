import type { CreatureData, JarData, SaveData, SpeciesId } from './state';
import { TRUSTED_BOND } from './state';

/**
 * Diving with a creature (P28b). A grown creature that trusts Kestrel leaves the jar and swims
 * beside him. Any swimmer keeps him company; only a glowfin's light opens the lightless water under
 * the kelp caves. Crawlers (the crab, the snail) stay in the jar until they are at their own work.
 */
const SWIMMERS: ReadonlySet<SpeciesId> = new Set<SpeciesId>(['glowfin', 'puffcap', 'ray', 'shrimp', 'eel', 'horse']);

/** Would this creature leave the jar to swim with Kestrel? */
export function divesWith(c: CreatureData): boolean {
  return c.stage === 'grown' && SWIMMERS.has(c.species) && (c.bond ?? 0) >= TRUSTED_BOND;
}

const carried = (save: Pick<SaveData, 'jar' | 'jar2'>): JarData[] => [save.jar, save.jar2 ?? null].filter((j): j is JarData => !!j);

/** Who swims beside Kestrel now: a glowfin first, for its light, then whoever is in the jar. */
export function diveCompanion(save: Pick<SaveData, 'jar' | 'jar2'>): CreatureData | null {
  const ready = carried(save).flatMap((j) => (j.keep && divesWith(j.keep) ? [j.keep] : []));
  return ready.find((c) => c.species === 'glowfin') ?? ready[0] ?? null;
}

/** A grown glowfin that is carried but does not trust Kestrel enough to lead the way. */
export function shyGlowfin(save: Pick<SaveData, 'jar' | 'jar2'>): boolean {
  const lights = carried(save).filter((j) => j.species === 'glowfin' && j.stage === 'grown');
  return lights.length > 0 && !lights.some((j) => j.keep && divesWith(j.keep));
}
