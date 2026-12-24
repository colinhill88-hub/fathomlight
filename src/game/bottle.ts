import { giftEgg } from './collection';
import { SPECIES } from './creatures';
import { BOTTLES_WAITING, decodeBottle, REMEMBERED, type Bottle, type BottleData } from './bottleCode';
import { TRUSTED_BOND, type CreatureData, type SaveData, type SpeciesId } from './state';
import { traitsOf, type Traits } from './traits';

export * from './bottleCode';

/**
 * An egg in a bottle: a link that carries one creature's looks to a friend's game, where its egg
 * floats up by the start. There is no server: everything is in the part of the link after the #,
 * which a browser never sends anywhere. It holds the looks and a random number, and nothing about
 * the player: no names and no save.
 *
 * One creature has one bottle (its link never changes), and a game opens each bottle once, so a link
 * can go to many friends but cannot be used to fill a tank. Radiance, an heirloom line and the
 * Choir's touch stay behind: those are earned at home.
 */

const dataOf = (save: SaveData): BottleData => (save.bottles ??= { waiting: [], opened: [], sent: {} });

/** Grown, and trusting enough to leave an egg with him. */
export function canSend(c: CreatureData): boolean {
  return c.stage === 'grown' && (c.bond ?? 0) >= TRUSTED_BOND;
}

function randomId(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] || 1;
}

/** This creature's bottle: the same one every time it is asked for. */
export function bottleFor(save: SaveData, c: CreatureData): Bottle | null {
  if (!canSend(c)) return null;
  const t = traitsOf(c);
  const id = (dataOf(save).sent[c.id] ??= randomId());
  return { id, species: c.species, colour: t.colour, pattern: t.pattern, shape: t.shape ?? 0, ...(t.size ? { size: t.size } : {}) };
}

export type Arrival = 'floating' | 'yours' | 'opened' | 'full' | 'unreadable';

/** A link was opened: its bottle comes up by the start, once. */
export function bottleArrives(save: SaveData, code: string): Arrival {
  const b = decodeBottle(code);
  if (!b) return 'unreadable';
  const d = dataOf(save);
  if (Object.values(d.sent).includes(b.id)) return 'yours';
  if (d.opened.includes(b.id)) return 'opened';
  if (d.waiting.some((q) => q.id === b.id)) return 'floating';
  if (d.waiting.length >= BOTTLES_WAITING) return 'full';
  d.waiting.push(b);
  return 'floating';
}

/** Kestrel uncorks the first one: its egg goes to the tank, or waits for one to be built. */
export function openBottle(save: SaveData): CreatureData | null {
  const d = save.bottles;
  const b = d?.waiting.shift();
  if (!d || !b) return null;
  d.opened.push(b.id);
  if (d.opened.length > REMEMBERED) d.opened.shift();
  const egg = giftEgg(save, b.species, { colour: b.colour, pattern: b.pattern });
  egg.friend = true;
  const t = egg.traits as Traits;
  // Not one of this base's own: the first of its line here.
  t.gen = 1;
  if (b.shape) t.shape = b.shape as Traits['shape'];
  if (b.size) t.size = b.size;
  return egg;
}

export function arrivalText(a: Arrival): string {
  if (a === 'floating') return 'A bottle has floated in, with something glowing inside. It is bobbing at the surface by the diving buoy.';
  if (a === 'yours') return 'That is one of your own bottles. Send the link to a friend: it opens in their game.';
  if (a === 'opened') return 'You have opened that bottle already.';
  if (a === 'full') return `${BOTTLES_WAITING} bottles are floating by the diving buoy. Open one first, then use the link again.`;
  return 'That bottle’s link is not complete. Ask your friend to send it again.';
}

/** What a friend reads next to the link. */
export function bottleMessage(species: SpeciesId): string {
  return `I put a ${SPECIES[species].name.toLowerCase()} egg in a bottle for you. Open the link and look by the buoy.`;
}
