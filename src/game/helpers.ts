import type { FoeKind, FoeSpawn } from './combat';
import type { SaveData } from './state';

/**
 * Machines that come home (Colin, Dec 22 and 24, 2026). A small machine in the wrecks
 * that Kestrel catches in his net can be brought to the base, where it works. Each kind
 * has one job, and the base has room for six, so who to bring home is the choice. The Hull
 * Keeper comes home too, once it has been switched off: it is the heavy lifter, and has a
 * place of its own. The rules only, no drawing.
 *
 * The glass scrubber brings back an idea from Colin's Unity version: machines
 * crawling over the Grand Tank's glass, keeping it clean.
 */

export type HelperKind = FoeKind;

/** One machine living at the base. */
export interface Helper {
  id: number;
  kind: HelperKind;
  name: string;
  /** Which machine in the wrecks it was: that one no longer rebuilds itself there. */
  from: string;
}

/** Small machines that can live at the base at once. */
export const HELPER_ROOM = 6;
/** Hold Collect this long to get one out of the net and on its feet, and to wake the big one. */
export const MEND_SECONDS = 1.1;
export const WAKE_SECONDS = 1.6;
/** Seconds a machine stays down after a braced hit, and after a perfect brace: longer than when it just missed him. */
export const DOWN = { braced: 3.2, perfect: 5.5 };
/** How close Kestrel must be for that (level units). */
export const MEND_REACH = 84;

/** Glass at or under this much film is clear, and everything in that tank makes this much more. */
export const CLEAR_GLASS = 0.2;
export const CLEAR_BONUS = 0.1;
/** Each scrubber after the first polishes it brighter still: this much more, up to three of them. */
export const POLISH_BONUS = 0.05;
/** How fast a scrubber takes the film off (all of it in this many seconds). */
export const SCRUB_SECONDS = 150;
/** Each weld drone at home makes the presses this much faster. */
export const PRESS_BOOST = 0.3;
/** Each spider tick carries one piece to storage this often (seconds). */
export const CARRY_SECONDS = 15;
/** With nothing to carry, one of them runs in the wheel by the Grand Tank, for this many watts. There is one wheel. */
export const WHEEL_WATTS = 4;
/** The wheel is heavy: it goes on turning, and making power, this long after the spider hops off (seconds). Longer than one errand. */
export const WHEEL_COAST = 20;
/** The Hull Keeper drags a slab of old hull home this often (seconds), worth one hull plating. */
export const HAUL_SECONDS = 120;

export const HELPERS: Record<HelperKind, { name: string; job: string; short: string }> = {
  tick: { name: 'Rust tick', job: "Crawls over the Grand Tank's glass and keeps it clear. Clear glass lets the light in: everything in the tank makes 10% more, and 5% more for each other tick, up to three.", short: 'Keeps the tank glass clear' },
  drone: { name: 'Weld drone', job: 'Tends the presses. They run 30% faster.', short: 'Presses run 30% faster' },
  spider: { name: 'Spider tick', job: `Carries what waits in trays and racks to storage, a piece every 15 seconds. With nothing to carry, it runs in the wheel by the Grand Tank and makes ${WHEEL_WATTS} watts.`, short: `Carries full trays. When free, runs a wheel for ${WHEEL_WATTS} W` },
  keeper: { name: 'Hull Keeper', job: 'Your heavy lifter. It drags old hull in from the wrecks: one hull plating to storage every two minutes, even while you dive.', short: 'Hauls in a hull plating every 2 minutes' },
};
/** The big one's name. */
const KEEPER_NAME = 'Hoist';
const NAMES = ['Button', 'Sprocket', 'Rusty', 'Tumble', 'Bolt', 'Clank', 'Pip', 'Washer', 'Cog', 'Dent', 'Rattle', 'Shim'];

export function helpersOf(save: Pick<SaveData, 'helpers'>): Helper[] {
  return save.helpers?.list ?? [];
}
export function helperCount(save: Pick<SaveData, 'helpers'>, kind: HelperKind): number {
  return helpersOf(save).filter((h) => h.kind === kind).length;
}
/** The ones that share the six places: every kind but the big one. */
export const smallHelpers = (save: Pick<SaveData, 'helpers'>): number => helpersOf(save).filter((h) => h.kind !== 'keeper').length;
/** Is there a place for one of this kind? */
export function helperRoom(save: Pick<SaveData, 'helpers'>, kind: HelperKind = 'tick'): boolean {
  return kind === 'keeper' ? !helperCount(save, 'keeper') : smallHelpers(save) < HELPER_ROOM;
}

/** Bring one home. Null when the base is full. */
export function winOver(save: Pick<SaveData, 'helpers'>, kind: HelperKind, from: string): Helper | null {
  if (!helperRoom(save, kind) || helpersOf(save).some((h) => h.from === from)) return null;
  const data = (save.helpers ??= { list: [], nextId: 1 });
  const taken = new Set(data.list.map((h) => h.name));
  let k = data.nextId - 1;
  while (taken.has(NAMES[k % NAMES.length])) k++;
  const h: Helper = { id: data.nextId++, kind, name: kind === 'keeper' ? KEEPER_NAME : NAMES[k % NAMES.length], from };
  data.list.push(h);
  return h;
}

/** Let one go: it walks back to the wreck it came from. */
export function letGo(save: Pick<SaveData, 'helpers'>, id: number): Helper | null {
  const h = helpersOf(save).find((x) => x.id === id);
  if (!h || !save.helpers) return null;
  save.helpers.list = save.helpers.list.filter((x) => x.id !== id);
  return h;
}

/** The machines still waiting in a wreck: not the ones that live at the base now. */
export function stillWild(save: Pick<SaveData, 'helpers'>, spawns: FoeSpawn[]): FoeSpawn[] {
  const home = new Set(helpersOf(save).map((h) => h.from));
  return spawns.filter((s) => !home.has(s.id));
}

/** How much more a tank makes for its clear glass, with this many scrubbers at work. */
export function glassBonus(soil: number | undefined, scrubbers = 0): number {
  return (soil ?? 0.12) <= CLEAR_GLASS ? CLEAR_BONUS + POLISH_BONUS * Math.min(3, Math.max(0, scrubbers - 1)) : 0;
}
/** The film after dt seconds with this many scrubbers on it. */
export function scrubbed(soil: number, scrubbers: number, dt: number): number {
  return Math.max(0, soil - (scrubbers * dt) / SCRUB_SECONDS);
}
export function pressBoost(save: Pick<SaveData, 'helpers'>): number {
  return 1 + PRESS_BOOST * helperCount(save, 'drone');
}

/** Read from a save: anything malformed is dropped. */
export function cleanHelpers(raw: unknown): SaveData['helpers'] {
  const d = raw as { list?: unknown; nextId?: unknown } | null | undefined;
  if (!d || typeof d !== 'object' || !Array.isArray(d.list)) return undefined;
  const list: Helper[] = [];
  for (const x of d.list as Partial<Helper>[]) {
    if (!x || typeof x !== 'object') continue;
    if (!Number.isSafeInteger(x.id) || typeof x.name !== 'string' || typeof x.from !== 'string' || !(x.kind && Object.hasOwn(HELPERS, x.kind))) continue;
    if (list.some((h) => h.id === x.id || h.from === x.from) || !helperRoom({ helpers: { list, nextId: 1 } }, x.kind)) continue;
    list.push({ id: x.id!, kind: x.kind, name: x.name.slice(0, 20), from: x.from });
  }
  const top = list.reduce((n, h) => Math.max(n, h.id), 0) + 1;
  return { list, nextId: Math.max(top, Number.isSafeInteger(d.nextId) ? (d.nextId as number) : 1) };
}
