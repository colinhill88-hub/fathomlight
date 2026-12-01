import type { SaveData } from './state';

/**
 * Playable Alien Resonator songs (Ocarina-inspired Choir light phrases).
 *
 * Once Kestrel builds the Alien Resonator (Workshop), he can play three-note
 * phrases of Choir light in open water on Earth or Europa. Each Signal
 * Fragment decoded at the Signal Array teaches one phrase:
 *
 *  0 = Cyan   (Left)
 *  1 = Violet (Up)
 *  2 = Magenta (Right)
 *
 * All rules are pure and Node-tested in scripts/test-progression.mjs.
 */

export type ChoirNote = 0 | 1 | 2;

export type SongId = 'stillness' | 'echoes' | 'kinship' | 'passage';

export interface SongDef {
  id: SongId;
  name: string;
  notes: readonly [ChoirNote, ChoirNote, ChoirNote];
  /** Signal fragment id required to know this song. */
  fragment: 'sig1' | 'sig2' | 'sig3' | 'sig4';
  /** Also requires First Contact in the Sanctum. */
  needsContact?: boolean;
  /** Cooldown in seconds of play time. */
  cooldown: number;
  summary: string;
}

export const CHOIR_NOTE_NAMES: readonly [string, string, string] = ['Cyan', 'Violet', 'Magenta'];
export const CHOIR_NOTE_HEX: readonly [string, string, string] = ['#5ff0ff', '#a27cff', '#ff5ad8'];
export const CHOIR_NOTE_HZ: readonly [number, number, number] = [523.25, 659.25, 783.99];

export const SONGS: readonly SongDef[] = [
  {
    id: 'stillness',
    name: 'Song of Stillness',
    notes: [0, 1, 0],
    fragment: 'sig1',
    cooldown: 18,
    summary: 'Soothes nearby lurkers and trench hunters, and steadies your breathing (+12 s air).',
  },
  {
    id: 'echoes',
    name: 'Song of Echoes',
    notes: [1, 2, 1],
    fragment: 'sig2',
    cooldown: 12,
    summary: 'Rings unfound Echo whorls, air tanks, data finds, or glyphs with a directional Choir echo.',
  },
  {
    id: 'kinship',
    name: 'Song of Kinship',
    notes: [0, 2, 0],
    fragment: 'sig3',
    cooldown: 20,
    summary: 'Calls your Floe Ray on Europa and weaves a 20 s Choir slipstream (+22% swim speed).',
  },
  {
    id: 'passage',
    name: 'Song of Passage',
    notes: [2, 0, 1],
    fragment: 'sig4',
    needsContact: true,
    cooldown: 45,
    summary: 'Folds Choir light around you in open water to carry you home to the Kestrel buoy or Petrel hab.',
  },
];

/** Does the player own the Alien Resonator? */
export function canSingResonator(save: Pick<SaveData, 'gear'>): boolean {
  return save.gear.includes('resonator');
}

/** Songs the player has learned from decoded Signal Array fragments (and First Contact for Passage). */
export function knownSongs(save: Pick<SaveData, 'signals' | 'sanctum'>): SongDef[] {
  const decoded = new Set(save.signals?.decoded ?? []);
  return SONGS.filter((s) => decoded.has(s.fragment) && (!s.needsContact || !!save.sanctum?.contact));
}

/** Match a 3-note phrase against the player's learned songs. */
export function matchSong(
  notes: readonly ChoirNote[],
  save: Pick<SaveData, 'signals' | 'sanctum'>,
): SongDef | null {
  if (notes.length < 3) return null;
  const [a, b, c] = notes.slice(-3);
  return knownSongs(save).find((s) => s.notes[0] === a && s.notes[1] === b && s.notes[2] === c) ?? null;
}
