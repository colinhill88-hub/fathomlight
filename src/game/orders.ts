import { mulberry32 } from '../rng';
import { isDone } from './base';
import { DECOR, DECOR_ORDER, discoveredSpecies, giveReward, kindName } from './collection';
import { PLANTS, SONG_BONUS, SPECIES } from './creatures';
import { openRecipes } from './factory';
import { MATERIALS, MATERIAL_ORDER, type DecorId, type MaterialId, type Order, type OrderReward, type OrdersData, type SaveData } from './state';
import { handOver, lacking, spendStock, type Recipe } from './stock';
import { PATTERNS, RARE_COLOUR } from './traits';

/**
 * Linnea's orders (they replaced the Field Contracts): she offers two, Kestrel takes one. They want different materials
 * and give different kinds of reward, so the factory always has a decision in it. No time limits, no failure.
 * A fine piece counts as one here, as everywhere outside the press and the big builds.
 */

/** Size of an order in pieces: it starts at this (or one more), grows by one every so many orders, up to the cap. */
export const ORDER_START = 5;
export const ORDER_GROW_EVERY = 2;
export const ORDER_CAP = 14;
/** A pressed part takes several pieces to make, so it counts as this many pieces of an order. */
export const PRESSED_WEIGHT = 2;
/** An egg or a whorl asked for in everyday pieces costs this many more. */
export const PREMIUM_EXTRA = 2;
/** Vent ore is scarce. */
export const ORE_MAX = 3;
/** How often an order wants two materials, and what share the main one gets. */
export const TWO_WANTS_CHANCE = 0.5;
export const MAIN_SHARE = 0.6;
/** Her song: how long it lasts, in seconds of play (how much it helps is SONG_BONUS in creatures.ts). */
export const SONG_SECONDS = 300;
/** Echo whorls: only on every third pair, and only so many from orders in all. */
export const WHORL_EVERY = 3;
export const WHORL_MAX = 6;
/**
 * A parcel: a few pieces of one material neither offer wants. How many, from the smallest order to the biggest.
 * The ones that are hard to make come first; the rest only when none of those will do.
 */
export const PARCEL: Record<MaterialId, readonly [number, number]> = {
  brass: [3, 5], bloom: [1, 2], plate: [3, 4], glass: [2, 3], weave: [2, 3],
  scrap: [4, 6], copper: [4, 6], quartz: [4, 6], fibre: [4, 6], resin: [3, 5], moss: [3, 5], ore: [2, 3],
};
export const PARCEL_PRIZES: readonly MaterialId[] = ['brass', 'bloom', 'plate', 'glass', 'weave'];
/** A rare egg is now and then radiant. */
export const EGG_RADIANT_CHANCE = 0.15;

const PLAIN: readonly MaterialId[] = ['scrap', 'copper', 'quartz', 'fibre'];
const SEABED: readonly MaterialId[] = ['scrap', 'copper', 'fibre'];
const PRESSED: readonly MaterialId[] = ['plate', 'glass', 'weave'];

export const ORDER_LINES: Record<MaterialId, readonly string[]> = {
  scrap: ['The little crabs want a proper doorway. Some scrap would make a sturdy frame.', 'My old float cage is coming apart. A bit of scrap would hold it together.'],
  copper: ['I want to hang little chimes where the water moves. Copper sings so nicely.', 'The old lamp on my ledge has a loose wire. Copper would wake it up.'],
  quartz: ['I\'m setting lights along the grotto for the little ones. Quartz catches them.', 'Someone small is afraid of the dark. A bit of quartz would help.'],
  fibre: ['I\'m weaving soft beds for the new hatchlings. Kelp fibre is the comfiest.', 'The shrimp keep drifting off in their sleep. I\'d like to tie them a little hammock.'],
  plate: ['There\'s a gap in the grotto wall where the cold gets in. Plating would cover it.', 'I\'d like a little roof over the egg ledge, to keep the sand off them.'],
  resin: ['A snail\'s shell has a tiny crack. Warm resin would patch it.', 'I want to stick shells around my doorway. Resin holds them best.'],
  moss: ['The sleeping corner is so dark. Lumen moss would make it gentle.', 'I\'m making a soft glowing path, so nobody gets lost on the way home.'],
  brass: ['I found an old porthole and I want to frame it. Brass would look lovely.', 'The little bell by the reef lost its clapper. Brass might do.'],
  bloom: ['I\'d like one warm light by the sleeping ledge. A bloom glows all night.', 'An old ray has been feeling chilly. A glowing bloom would cheer them up.'],
  ore: ['I\'m curious what vent ore looks like up close. Could I see a little?', 'The nursery blanket keeps floating away. A heavy bit of ore would hold it.'],
  glass: ['I want to watch the eggs without bumping them. Some lens glass, please?', 'If I had a little window, I could wave to you from inside.'],
  weave: ['The young ones need a curtain against the current. Living weave is just right.', 'I\'d like a sling for the sleepy ones. Living weave is so gentle.'],
};

/** What the grown creatures in the tanks, a kelp farm and the presses make now. */
export function homeMaterials(save: SaveData): MaterialId[] {
  const made = new Set<MaterialId>();
  for (const c of save.creatures) if (c.stage === 'grown' && c.tank >= 0) made.add(SPECIES[c.species].makes);
  if (save.pieces.some((p) => p.kind === 'farm' && isDone(p))) {
    made.add('fibre');
    if (save.scans.includes(PLANTS.bladder.scan)) made.add('resin');
  }
  if (save.pieces.some((p) => p.kind === 'press' && isDone(p))) {
    // A press needs both its inputs: made at home, or common enough to pick up.
    const feed = new Set<MaterialId>([...made, ...PLAIN]);
    for (const r of openRecipes(save)) if (feed.has(r.main) && feed.has(r.second)) made.add(r.makes);
  }
  return MATERIAL_ORDER.filter((k) => made.has(k));
}

/** What she may ask for. With less than two things made at home, the seabed's scrap, copper and fibre join in. */
export function orderMaterials(save: SaveData): MaterialId[] {
  const home = homeMaterials(save);
  if (home.length >= 2) return home;
  const all = new Set([...home, ...SEABED]);
  return MATERIAL_ORDER.filter((k) => all.has(k));
}

/** Echo whorls orders have given so far. */
export function orderWhorls(save: SaveData): number {
  return save.whorls.filter((w) => w.startsWith('order:')).length;
}

type Kind = OrderReward['kind'];

function pickOne<T>(r: () => number, list: readonly T[]): T {
  return list[Math.min(list.length - 1, Math.floor(r() * list.length))];
}

/** How many pieces of one material make up this much of an order. */
function countFor(k: MaterialId, units: number): number {
  const n = Math.max(1, Math.round(units / (PRESSED.includes(k) ? PRESSED_WEIGHT : 1)));
  return k === 'ore' ? Math.min(ORE_MAX, n) : n;
}

/** Materials Kestrel has met: made at home, or some in the bag or storage. */
export function metMaterials(save: SaveData): MaterialId[] {
  const home = homeMaterials(save);
  return MATERIAL_ORDER.filter((k) => home.includes(k) || (save.bag[k] ?? 0) + (save.stored[k] ?? 0) > 0);
}

/** What a parcel may hold: a prize already met, else anything met, else (a brand new game) the seabed's plain things. */
function parcelChoices(save: SaveData, wanted: ReadonlySet<MaterialId>): MaterialId[] {
  const met = metMaterials(save).filter((k) => !wanted.has(k));
  const prizes = met.filter((k) => PARCEL_PRIZES.includes(k));
  if (prizes.length) return prizes;
  return met.length ? met : [...PLAIN, ...MATERIAL_ORDER].filter((k) => !wanted.has(k)).slice(0, 1);
}

/** The decorations Kestrel has none of, in storage or in a tank. */
function unownedDecor(save: SaveData): DecorId[] {
  const has = (d: DecorId) => (save.decor?.[d] ?? 0) > 0 || Object.values(save.tankData).some((t) => t.decor?.includes(d) || t.sanctuaryDecor?.some((x) => x.id === d));
  return DECOR_ORDER.filter((d) => !has(d));
}

function makeReward(save: SaveData, r: () => number, kind: Kind, units: number, wanted: ReadonlySet<MaterialId>): OrderReward {
  if (kind === 'egg') {
    const species = pickOne(r, discoveredSpecies(save));
    const pattern = r() < 0.6 ? 2 : Math.floor(r() * 2);
    return { kind, species, colour: RARE_COLOUR, pattern, ...(r() < EGG_RADIANT_CHANCE ? { radiant: true } : {}) };
  }
  if (kind === 'decor') {
    const fresh = unownedDecor(save);
    return { kind, decor: pickOne(r, fresh.length ? fresh : DECOR_ORDER) };
  }
  if (kind === 'parcel') {
    const material = pickOne(r, parcelChoices(save, wanted));
    const [min, max] = PARCEL[material];
    const grown = Math.max(0, Math.min(1, (units - ORDER_START) / (ORDER_CAP - ORDER_START)));
    return { kind, material, count: Math.round(min + (max - min) * grown) };
  }
  return { kind };
}

/** Her next two offers. Deterministic for a save, so a reload doesn't reshuffle them. */
function makePair(save: SaveData, st: OrdersData): Order[] {
  const r = mulberry32(st.nextId * 7919 + st.done * 104729 + 23);
  const pool = orderMaterials(save);
  const units = Math.min(ORDER_CAP, ORDER_START + Math.floor(st.done / ORDER_GROW_EVERY) + (r() < 0.5 ? 1 : 0));

  // One plain offer and one with a pressed or rarer good, wherever the save allows it.
  const plain = pool.filter((k) => PLAIN.includes(k));
  const easy = pickOne(r, plain.length ? plain : pool);
  const rest = pool.filter((k) => k !== easy);
  const rare = rest.filter((k) => !PLAIN.includes(k));
  const mains = [easy, pickOne(r, rare.length ? rare : rest)];
  // The song is only worth offering with something to sing to; an egg needs a species she knows.
  const singers = save.creatures.some((c) => c.stage === 'grown' && c.tank >= 0);
  const eggs = discoveredSpecies(save).length > 0;
  const whorlTurn = st.done % WHORL_EVERY === WHORL_EVERY - 1 && orderWhorls(save) < WHORL_MAX;
  // Listed more than once = more likely.
  const plainKinds: Kind[] = ['parcel', 'parcel', 'decor', ...(singers ? (['song', 'song'] as Kind[]) : [])];
  const first = pickOne(r, plainKinds);
  const richKinds: Kind[] = ['decor', 'decor', 'parcel', ...(singers ? (['song', 'song'] as Kind[]) : []), ...(eggs ? (['egg', 'egg', 'egg'] as Kind[]) : [])];
  const second: Kind = whorlTurn ? 'whorl' : pickOne(r, richKinds.filter((k) => k !== first));

  const kinds = [first, second];
  const used = new Set<MaterialId>(mains);
  const wants = mains.map((main, i): Recipe => {
    // An egg or a whorl for everyday pieces would beat the other offer outright, so it asks for a few more.
    const extra = (kinds[i] === 'egg' || kinds[i] === 'whorl') && !PRESSED.includes(main) ? PREMIUM_EXTRA : 0;
    const size = Math.min(ORDER_CAP, units + extra);
    const spare = pool.filter((k) => !used.has(k));
    if (size < 4 || !spare.length || r() >= TWO_WANTS_CHANCE) return { [main]: countFor(main, size) };
    const plainSpare = spare.filter((k) => PLAIN.includes(k));
    const other = pickOne(r, i === 0 && plainSpare.length ? plainSpare : spare);
    used.add(other);
    const most = Math.ceil(size * MAIN_SHARE);
    return { [main]: countFor(main, most), [other]: countFor(other, size - most) };
  });

  const wanted = new Set(wants.flatMap((w) => Object.keys(w) as MaterialId[]));
  return kinds.map((kind, i): Order => ({
    id: st.nextId++,
    wants: wants[i],
    reward: makeReward(save, r, kind, units, wanted),
    // Not a line she has only just said.
    line: pickOne(r, ORDER_LINES[mains[i]].filter((l) => !st.offer.some((o) => o.line === l))),
  }));
}

/** An order read from a save that this version can still show and pay. */
function sound(o: Order): boolean {
  const rw = o.reward;
  if (rw.kind === 'egg') return !!SPECIES[rw.species] && rw.colour >= 0 && rw.colour <= 3 && rw.pattern >= 0 && rw.pattern <= 2;
  if (rw.kind === 'decor') return !!DECOR[rw.decor];
  if (rw.kind === 'parcel') return !!MATERIALS[rw.material] && rw.count > 0;
  return rw.kind === 'song' || rw.kind === 'whorl';
}

/** What was handed over goes back to storage (as KS-1's parts do). */
function refund(save: SaveData, st: OrdersData): void {
  for (const [k, n] of Object.entries(st.tray ?? {}) as [MaterialId, number][]) save.stored[k] = (save.stored[k] ?? 0) + n;
  delete st.tray;
}

/** The save's orders, with two on offer. */
export function ensureOrders(save: SaveData): OrdersData {
  const st = (save.orders ??= { offer: [], done: 0, nextId: 1 });
  let fresh = st.offer.length !== 2 || !st.offer.every(sound);
  if (!fresh && st.taken === undefined) {
    // Creatures moved on and neither can be made at home any more: she thinks of something else.
    const pool = orderMaterials(save);
    fresh = st.offer.every((o) => Object.keys(o.wants).some((k) => !pool.includes(k as MaterialId)));
  }
  if (fresh) {
    refund(save, st);
    delete st.taken;
    st.offer = makePair(save, st);
  } else if (st.taken !== undefined && !st.offer.some((o) => o.id === st.taken)) delete st.taken;
  if (st.taken === undefined) refund(save, st);
  return st;
}

export function takenOrder(save: SaveData): Order | undefined {
  return save.orders?.offer.find((o) => o.id === save.orders!.taken);
}

/** Take one of the two (or change to the other). Returns false if nothing changed. */
export function takeOrder(save: SaveData, id: number): boolean {
  const st = ensureOrders(save);
  if (st.taken === id || !st.offer.some((o) => o.id === id)) return false;
  refund(save, st);
  st.taken = id;
  return true;
}

export interface Want {
  mat: MaterialId;
  need: number;
  /** Handed over already (only the taken order). */
  given: number;
  /** Handed over, carried and stored together, never more than the need. */
  have: number;
}

export function orderWants(save: SaveData, o: Order): Want[] {
  const tray = save.orders?.taken === o.id ? save.orders.tray : undefined;
  return (Object.entries(o.wants) as [MaterialId, number][]).map(([mat, need]) => {
    const given = tray?.[mat] ?? 0;
    return { mat, need, given, have: Math.min(need, given + (save.bag[mat] ?? 0) + (save.stored[mat] ?? 0)) };
  });
}

/** Could the taken order be finished right now, from the dive bag and storage? */
export function orderReady(save: SaveData): boolean {
  const o = takenOrder(save);
  return !!o && orderWants(save, o).every((w) => w.have >= w.need);
}

/** stock.ts works on a save; this shows it one pile alone, so the bag goes first and nothing counts double. */
const pile = (bag: Recipe, stored: Recipe = {}) => ({ bag, stored }) as unknown as SaveData;

export interface HandedOver {
  moved: number;
  /** Set once the order is complete: it has been paid, and two new ones are on offer. */
  done?: { order: Order; line: string };
}

/** Hand over what the taken order still lacks: from the dive bag, then from storage. Part of it is fine. */
export function handOverOrder(save: SaveData): HandedOver {
  const st = ensureOrders(save);
  const o = takenOrder(save);
  if (!o) return { moved: 0 };
  const tray = (st.tray ??= {});
  const moved = handOver(pile(save.bag), tray, o.wants) + handOver(pile(save.stored), tray, o.wants);
  if (lacking(pile({}), tray, o.wants).length) return { moved };
  spendStock(pile(save.bag, save.stored), tray, o.wants);
  delete st.tray;
  delete st.taken;
  st.done++;
  const line = payReward(save, o);
  st.offer = makePair(save, st);
  return { moved, done: { order: o, line } };
}

function payReward(save: SaveData, o: Order): string {
  const rw = o.reward;
  if (rw.kind === 'song') {
    const st = save.orders!;
    st.songUntil = Math.max(st.songUntil ?? 0, save.playSeconds) + SONG_SECONDS;
    return `Creatures make ${SONG_BONUS * 100}% faster for ${Math.round((st.songUntil - save.playSeconds) / 60)} minutes`;
  }
  if (rw.kind === 'whorl') {
    let n = 1;
    while (save.whorls.includes(`order:${n}`)) n++;
    save.whorls.push(`order:${n}`);
    return 'An Echo whorl: fit it to a tank, farm, feeder or press';
  }
  if (rw.kind === 'parcel') {
    save.stored[rw.material] = (save.stored[rw.material] ?? 0) + rw.count;
    return `${parcelWords(rw)} sent to base storage`;
  }
  return giveReward(save, rw);
}

function parcelWords(rw: { material: MaterialId; count: number }): string {
  return `${rw.count} ${(rw.count === 1 ? MATERIALS[rw.material].name : MATERIALS[rw.material].plural).toLowerCase()}`;
}

/** Seconds of play her song has left. */
export function songLeft(save: SaveData): number {
  return Math.max(0, (save.orders?.songUntil ?? 0) - save.playSeconds);
}

export function orderRewardName(rw: OrderReward): string {
  if (rw.kind === 'song') return 'Linnea’s song';
  if (rw.kind === 'whorl') return 'An Echo whorl';
  if (rw.kind === 'parcel') return `A parcel: ${parcelWords(rw)}`;
  if (rw.kind === 'decor') return DECOR[rw.decor].name;
  return `A rare ${kindName(rw.species, rw.colour, undefined, rw.radiant)} egg`;
}

/** What a reward does, in plain words. */
export function orderRewardText(rw: OrderReward): string {
  if (rw.kind === 'song') return `Every creature makes things ${SONG_BONUS * 100}% faster for ${SONG_SECONDS / 60} minutes of play.`;
  if (rw.kind === 'whorl') return 'Boosts one tank, farm, feeder or press. Move it any time.';
  if (rw.kind === 'parcel') return 'Sent straight to base storage.';
  if (rw.kind === 'decor') return 'A decoration to place at a Habitat console.';
  return `Pattern: ${PATTERNS[rw.species][rw.pattern]}. It hatches in your tank.`;
}

/** "3 hull plating", "2 quartz and 1 copper". */
export function wantsText(o: Order): string {
  return (Object.entries(o.wants) as [MaterialId, number][]).map(([k, n]) => `${n} ${(n === 1 ? MATERIALS[k].name : MATERIALS[k].plural).toLowerCase()}`).join(' and ');
}

/** With nothing taken, she tells of a new pair once. Null when there is nothing new to say. */
export function linneaOrderLine(save: SaveData): string | null {
  const st = ensureOrders(save);
  if (st.taken !== undefined || st.told === st.offer[0].id) return null;
  st.told = st.offer[0].id;
  return `I have two little wishes: ${wantsText(st.offer[0])}, or ${wantsText(st.offer[1])}. Come and choose at my buoy?`;
}
