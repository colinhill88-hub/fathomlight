import { known } from './sea';
import { BaseLayout, isDone } from './base';
import type { SaveData } from './state';

/**
 * Milestone 10: the Signal array and the Choir's story fragments. No drawing
 * here, just the rules.
 *
 * The Choir speaks in patterns of light (DESIGN.md, Story), so raising
 * glowing creatures is how the crew learns the language. Pattern spools are
 * found in the trench (the Fulmar's crew recorded them). A finished, powered
 * Signal array SA-1 decodes them one at a time, in the order they were found,
 * but only once the base knows enough "words": the number of different glow
 * patterns among grown creatures in the base's tanks (each species and
 * pattern pair counts once). P28a (Colin, Dec 21, 2026): caught animals are
 * enough. The one bred pattern the story asks for is the Petrel's.
 */

export interface FragmentDef {
  id: string;
  /** Where its spool is found (for the panel). */
  where: string;
  /** Different glow patterns the tanks must show before it can be read. */
  need: number;
}

export const FRAGMENTS: FragmentDef[] = [
  { id: 'sig1', where: 'the relay buoy on the trench rim', need: 2 },
  { id: 'sig2', where: 'the cargo pod in the cleft', need: 4 },
  { id: 'sig3', where: 'the Fulmar deep station', need: 5 },
  { id: 'sig4', where: 'the Fulmar deep station', need: 6 },
];
/** One line on what a fragment asks for, shared by the array, the Fieldkit and the log (P13b). */
export function fragmentNeed(f: FragmentDef): string {
  return `${f.need} different glow patterns`;
}
/** How to show it more patterns. */
export const PATTERN_NOTE = 'Each kind of creature you raise shows at least one.';
/** Seconds of decoding per fragment (with power). */
export const DECODE_SECONDS = 40;

/** The base's light vocabulary: different glow patterns among grown creatures, those that went home too. */
export function vocabulary(save: SaveData): number {
  const words = new Set<string>();
  for (const c of [...save.creatures, ...(save.reserve ?? [])]) if (c.stage === 'grown') words.add(`${c.species}:${c.traits?.pattern ?? 0}`);
  for (const k of known(save)) words.add(`${k.s}:${k.p}`);
  return words.size;
}

/** Different glow patterns shown by grown creatures bred at the base. */
export function bredWords(save: SaveData): number {
  const words = new Set<string>();
  for (const c of [...save.creatures, ...(save.reserve ?? [])]) if (c.stage === 'grown' && (c.traits?.gen ?? 1) >= 2) words.add(`${c.species}:${c.traits?.pattern ?? 0}`);
  for (const k of known(save)) if (k.bred) words.add(`${k.s}:${k.p}`);
  return words.size;
}

export function hasArray(layout: BaseLayout): boolean {
  return layout.pieces.some((p) => p.kind === 'signal' && isDone(p) && layout.powered.has(p.id));
}

/** The fragment the array is working on (found, not yet decoded), if any. */
export function nextFragment(save: SaveData): FragmentDef | null {
  for (const id of save.signals.found) {
    if (save.signals.decoded.includes(id)) continue;
    return FRAGMENTS.find((f) => f.id === id) ?? null;
  }
  return null;
}

export type SignalEvent = { type: 'decoded'; id: string } | { type: 'stuck'; id: string; need: number; have: number };

/** Run the array forward by dt seconds of play. */
export function tickSignals(save: SaveData, layout: BaseLayout, dt: number): SignalEvent[] {
  const out: SignalEvent[] = [];
  if (!hasArray(layout)) return out;
  const f = nextFragment(save);
  if (!f) return out;
  const have = vocabulary(save);
  if (have < f.need) {
    out.push({ type: 'stuck', id: f.id, need: f.need, have });
    return out;
  }
  const rate = Math.max(0, ...layout.pieces.filter((p) => p.kind === 'signal' && isDone(p)).map((p) => layout.powerRate(p.id)));
  save.signals.progress = Math.min(1, save.signals.progress + (dt * rate) / DECODE_SECONDS);
  if (save.signals.progress >= 1) {
    save.signals.progress = 0;
    save.signals.decoded.push(f.id);
    if (!save.scans.includes(f.id)) save.scans.push(f.id);
    out.push({ type: 'decoded', id: f.id });
  }
  return out;
}

/** One line for the array's console and the scanner log. */
export function signalStatus(save: SaveData, layout: BaseLayout): string {
  const f = nextFragment(save);
  const n = save.signals.decoded.length;
  if (!layout.pieces.some((p) => p.kind === 'signal' && isDone(p))) return `Signal fragments: ${save.signals.found.length} found, ${n} decoded. Build a Signal array to read them.`;
  if (!hasArray(layout)) return 'Signal array: no power. Join it to a current turbine.';
  if (!f) return n >= FRAGMENTS.length ? 'Signal array: all four spools are read.' : save.signals.found.length ? `Signal array: all ${n} fragment${n === 1 ? '' : 's'} found so far decoded. More spools wait in the trench.` : 'Signal array: listening. No pattern spools to read yet: look for them in the trench.';
  const have = vocabulary(save);
  if (have < f.need)
    return `Signal array: the next fragment needs ${f.need} different glow patterns among your grown creatures (you have ${have}). ${PATTERN_NOTE}`;
  return `Signal array: decoding fragment ${FRAGMENTS.indexOf(f) + 1} · ${Math.round(save.signals.progress * 100)}% · about ${Math.ceil((1 - save.signals.progress) * DECODE_SECONDS)} s`;
}
