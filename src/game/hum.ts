import type { CreatureData, SpeciesId } from './state';
import { traitsOf } from './traits';

/**
 * Creatures hum their glow pattern (P28b). Each species has its own voice and each of its patterns
 * its own short phrase, all in one key, so whoever lives in the Sanctuary makes its song. Only the
 * rule is here (scripts/test-companions.mjs); audio/director.ts plays it, and it stays warm and
 * small. The scale has no C, so no hum can sound the Choir's own chord (C, E, G; game/songs.ts).
 */

/** Steps in one bar, and the length of a step in seconds. */
export const HUM_STEPS = 8;
export const HUM_STEP = 0.42;
/** At most this many voices hum in one bar, so a full tank stays a song and not a noise. */
export const HUM_VOICES = 4;

/** E minor pentatonic from E4: the key the tank's greeting notes already use. */
const SEMITONES = [0, 3, 5, 7, 10] as const;
const ROOT = 329.63;

export type HumTone = 'bell' | 'soft' | 'low' | 'pluck';
export interface HumNote {
  step: number;
  freq: number;
  tone: HumTone;
}

/** Where each species sits in the scale, when it comes in, and how it sounds. */
const VOICE: Record<SpeciesId, { at: number; start: number; tone: HumTone }> = {
  glowfin: { at: 5, start: 0, tone: 'bell' },
  puffcap: { at: 2, start: 4, tone: 'soft' },
  ray: { at: -4, start: 0, tone: 'low' },
  crab: { at: 3, start: 2, tone: 'pluck' },
  shrimp: { at: 8, start: 6, tone: 'pluck' },
  snail: { at: -2, start: 4, tone: 'low' },
  eel: { at: -5, start: 2, tone: 'low' },
  horse: { at: 7, start: 1, tone: 'bell' },
};

/** Each pattern's phrase: [steps after the start, notes above the species' own]. The third, bred-only one is the richest. */
const PHRASES: readonly (readonly [number, number][])[] = [
  [[0, 0], [3, 2]],
  [[0, 2], [2, 1], [4, 0]],
  [[0, 0], [1, 2], [2, 3], [5, 4]],
];

export function scaleFreq(degree: number): number {
  const octave = Math.floor(degree / SEMITONES.length);
  return ROOT * 2 ** (octave + SEMITONES[degree - octave * SEMITONES.length] / 12);
}

/** The phrase a species hums for one of its patterns, in step order. */
export function humPhrase(species: SpeciesId, pattern: number): HumNote[] {
  const v = VOICE[species];
  return (PHRASES[pattern] ?? PHRASES[0])
    .map(([after, up]) => ({ step: (v.start + after) % HUM_STEPS, freq: scaleFreq(v.at + up), tone: v.tone }))
    .sort((a, b) => a.step - b.step);
}

export interface Hummer {
  id: number;
  species: SpeciesId;
  pattern: number;
}

/** Who sings in a tank: one grown, content creature for each pattern shown there. */
export function hummers(creatures: readonly CreatureData[], content: (c: CreatureData) => boolean): Hummer[] {
  const seen = new Set<string>();
  const out: Hummer[] = [];
  for (const c of creatures) {
    if (c.stage !== 'grown' || c.sickness > 0 || !content(c)) continue;
    const pattern = traitsOf(c).pattern;
    const key = `${c.species}:${pattern}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: c.id, species: c.species, pattern });
  }
  return out;
}

/** The voices in one bar: they take turns, and every fourth bar leaves one alone, to breathe. */
export function humBar(voices: readonly Hummer[], bar: number): Hummer[] {
  if (!voices.length) return [];
  const n = bar % 4 === 3 ? 1 : Math.min(HUM_VOICES, voices.length);
  const from = Math.floor(bar / 2) % voices.length;
  return Array.from({ length: n }, (_, i) => voices[(from + i) % voices.length]);
}
