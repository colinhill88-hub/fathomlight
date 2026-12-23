import { giftEgg } from './collection';
import { SPECIES } from './creatures';
import { TRUSTED_BOND, type CreatureData, type SaveData, type SpeciesId } from './state';
import { traitsOf, type Size, type Traits } from './traits';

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

export interface Bottle {
  id: number;
  species: SpeciesId;
  colour: number;
  pattern: number;
  shape: number;
  size?: Size;
}

export interface BottleData {
  /** Floating by the start, not opened yet. */
  waiting: Bottle[];
  /** Ids of the ones already opened here. */
  opened: number[];
  /** Creature id -> its bottle's id. */
  sent: Record<string, number>;
}

const VERSION = 1;
/** Bottles that can float at once, and how many opened ones are remembered. */
export const BOTTLES_WAITING = 3;
const REMEMBERED = 400;
/** The order is part of every link already sent: only ever add to the end. */
const KINDS: readonly SpeciesId[] = ['glowfin', 'puffcap', 'crab', 'ray', 'shrimp', 'snail', 'eel', 'horse'];
const SIZES: readonly (Size | undefined)[] = [undefined, 'tiny', 'giant'];

const isId = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 0xffffffff;
const within = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max;

function sound(b: Bottle): boolean {
  return isId(b.id) && KINDS.includes(b.species) && within(b.colour, 3) && within(b.pattern, 2) && within(b.shape, 2) && SIZES.includes(b.size);
}

/** Catches a link that lost or changed a letter on the way. */
function check(bytes: number[]): number {
  let h = 0x5b;
  for (const b of bytes) h = (Math.imul(h, 31) + b + 7) & 0xff;
  return h;
}

export function encodeBottle(b: Bottle): string {
  const looks = b.colour | (b.pattern << 2) | (b.shape << 4) | (SIZES.indexOf(b.size) << 6);
  const bytes = [(VERSION << 4) | KINDS.indexOf(b.species), looks, b.id >>> 24, (b.id >>> 16) & 255, (b.id >>> 8) & 255, b.id & 255];
  bytes.push(check(bytes));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export function decodeBottle(code: string): Bottle | null {
  if (!/^[A-Za-z0-9_-]{10}$/.test(code)) return null;
  let raw: string;
  try {
    raw = atob(code.replaceAll('-', '+').replaceAll('_', '/') + '==');
  } catch {
    return null;
  }
  const n = [...raw].map((ch) => ch.charCodeAt(0));
  if (n.length !== 7 || n[0] >> 4 !== VERSION || check(n.slice(0, 6)) !== n[6] || n[1] >> 6 >= SIZES.length) return null;
  const size = SIZES[n[1] >> 6];
  const b: Bottle = {
    id: ((n[2] << 24) | (n[3] << 16) | (n[4] << 8) | n[5]) >>> 0,
    species: KINDS[n[0] & 15],
    colour: n[1] & 3,
    pattern: (n[1] >> 2) & 3,
    shape: (n[1] >> 4) & 3,
    ...(size ? { size } : {}),
  };
  return sound(b) ? b : null;
}

/** Every code in a page address or a pasted message ("...#egg=..."). */
export function bottleCodes(text: string): string[] {
  return [...text.matchAll(/[#&]egg=([^&\s]*)/g)].map((m) => m[1]);
}

/** The # part of an address holding these bottles. */
export function bottleHash(bottles: readonly Bottle[]): string {
  return '#' + bottles.map((b) => `egg=${encodeBottle(b)}`).join('&');
}

export function cleanBottles(d: unknown): BottleData | undefined {
  if (!d || typeof d !== 'object') return undefined;
  const o = d as Partial<BottleData>;
  const out: BottleData = {
    waiting: (Array.isArray(o.waiting) ? o.waiting : []).filter((b) => !!b && typeof b === 'object' && sound(b)).slice(0, BOTTLES_WAITING),
    opened: (Array.isArray(o.opened) ? o.opened : []).filter(isId).slice(-REMEMBERED),
    sent: {},
  };
  if (o.sent && typeof o.sent === 'object') for (const [k, v] of Object.entries(o.sent)) if (Number.isInteger(Number(k)) && isId(v)) out.sent[k] = v;
  return out;
}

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
