import type { SpeciesId } from './state';
import type { Size } from './traits';

/**
 * A bottle's link and its place in the save. The rules of sending and opening are in bottle.ts.
 * state.ts loads this file, so nothing here may load the game's rules: a loop back to state.ts
 * leaves values unset in the built game (scripts/test-load-order.mjs).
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
export const REMEMBERED = 400;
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
