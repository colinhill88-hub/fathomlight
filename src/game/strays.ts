import type { SaveData } from './state';
import { STRAY_COUNT } from './trip';

/**
 * P43, the strays (Colin, Dec 24, 2026): at low water a small animal lies in a puddle on the mud, always the next
 * one of four. Kestrel scoops it into the old boat's pail and carries it to the water it looks towards. He cannot
 * dig meanwhile. If the tide gets there first it swims off by itself, happy, and is stranded again on the next one:
 * nothing is ever hurt or lost.
 *
 * The first three stay in the pools and turn the mud over for him (trip.ts). The last goes to live by the giant's eye.
 *
 * Only rules live here. Progress is save.trip.strays, how many are where they belong.
 */
export type StrayId = 'ray' | 'puffer' | 'octopus' | 'hatchling';
export interface Stray {
  id: StrayId;
  /** Where the puddle is. */
  at: number;
  /** The water it wants: from here to there. */
  to: readonly [number, number];
  title: string;
  line: string;
}

export const STRAYS: readonly Stray[] = [
  { id: 'ray', at: -8125, to: [-7860, -7580], title: 'The little ray', line: 'Three times round its pool, very fast. It turns the mud over for you now. Look for a ring of shells: under it lies whatever the base has least of.' },
  { id: 'puffer', at: -7465, to: [-8600, -8240], title: 'The puffer', line: 'It lets out all its air and is suddenly much smaller. It digs too. More of the mud has a ring of shells.' },
  { id: 'octopus', at: -9625, to: [-10650, -10350], title: 'The octopus', line: 'It climbs out, thinks about it, and gives back the pail. With three of them digging, every place in the mud has its ring of shells.' },
  { id: 'hatchling', at: -9180, to: [-7230, -6100], title: 'The hatchling', line: 'It did not go out to sea. It went through the passage, straight to the giant’s eye, and there it has stayed.' },
];

/** How many are where they belong. */
export const straysHome = (save: SaveData): number => save.trip?.strays ?? 0;
/** The one on the mud at low water, or null when all four are home. */
export const strayNow = (save: SaveData): Stray | null => (save.trip?.at === 'river' ? STRAYS[straysHome(save)] ?? null : null);
/** Is this the water it wants? */
export const wantsIt = (s: Stray, x: number): boolean => x >= s.to[0] && x <= s.to[1];
/** Which way it looks: -1 west, 1 east. */
export const looks = (s: Stray, x: number): number => Math.sign((s.to[0] + s.to[1]) / 2 - x) || 1;
/** Let it go at x. Returns it if that is where it belongs. */
export function bringHome(save: SaveData, x: number): Stray | null {
  const s = strayNow(save);
  if (!s || !wantsIt(s, x)) return null;
  save.trip!.strays = straysHome(save) + 1;
  return s;
}
/** The hatchling lives by the giant's eye, wherever the giant is. */
export const hatchlingStays = (save: SaveData): boolean => straysHome(save) >= STRAY_COUNT;
