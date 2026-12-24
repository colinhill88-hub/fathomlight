import type { MaterialId, SaveData, SpeciesId } from './state';
import type { Traits } from './traits';
import { west, type Place } from '../world/west';

/**
 * P33, the sea recovering (Colin, Dec 23, 2026: "I really like creatures bringing the sea back to life").
 *
 * East of the home reef the water has faded: the animals left, and the colour went with them.
 * A grown creature let go from the base swims home to the stretch its kind comes from, and each
 * stretch comes back in three visible steps. Eggs and young ones don't count: raise them first.
 * Once a stretch is whole, more of its kind swim on to the wreck shelf, which has no kind of its own.
 *
 * Only rules live here (no drawing), so scripts/test-sea.mjs can check them.
 */

export type HomeId = 'drop' | 'meadow' | 'forest' | 'shelf' | 'vents';
/** P40: the two waters under the ice, on the giant's first trip (src/game/trip.ts). */
export type IceId = 'thin' | 'old';
/** P42: the two waters at the river mouth, on its second. */
export type RiverId = 'flats' | 'roots';
/** P46: the two waters of the drowned village, on its third. */
export type VillageId = 'lanes' | 'green';
export type AwayId = IceId | RiverId | VillageId;
export type StretchId = HomeId | AwayId;

export interface Stretch {
  id: StretchId;
  name: string;
  x0: number;
  x1: number;
  /** Its open water, where a change can be seen (not the dark tunnel or the caves). */
  see: [number, number];
  /** The kinds whose home this is. */
  who: SpeciesId[];
  /** Friends needed for steps 1, 2 and 3. The first one always shows. */
  at: [number, number, number];
}

export const STRETCHES: Stretch[] = [
  { id: 'drop', name: 'the drop-off', x0: 5000, x1: 6800, see: [5120, 6680], who: ['glowfin', 'puffcap'], at: [1, 2, 4] },
  { id: 'meadow', name: 'the seagrass meadow', x0: 6800, x1: 8600, see: [6920, 8400], who: ['ray'], at: [1, 2, 3] },
  { id: 'forest', name: 'the kelp forest', x0: 8600, x1: 19300, see: [10200, 14600], who: ['crab', 'shrimp'], at: [1, 3, 5] },
  { id: 'shelf', name: 'the wreck shelf', x0: 19300, x1: 26800, see: [19500, 26600], who: [], at: [1, 3, 5] },
  { id: 'vents', name: 'the trench', x0: 26800, x1: 40000, see: [27000, 40000], who: ['snail', 'eel', 'horse'], at: [1, 3, 5] },
];

/**
 * Where the giant swims. No kind comes from there, so whoever Kestrel lets go while the base is there may
 * settle: the near water first, then the one past it. These never count towards the home sea, the hill or
 * Linnea's tail. What the ship needs from each place is in treasures.ts (P47). The places share the same stretch of map (west.ts).
 */
export const AWAY: Record<Place, [Stretch & { id: AwayId }, Stretch & { id: AwayId }]> = {
  ice: [
    { id: 'thin', name: 'the thin ice', x0: -9400, x1: -5650, see: [-9200, -5820], who: [], at: [1, 2, 3] },
    { id: 'old', name: 'the old ice', x0: -14000, x1: -9400, see: [-13100, -9650], who: [], at: [1, 2, 3] },
  ],
  river: [
    { id: 'flats', name: 'the tide flats', x0: -9400, x1: -5650, see: [-9200, -5820], who: [], at: [1, 2, 3] },
    { id: 'roots', name: 'the mangroves', x0: -14000, x1: -9400, see: [-13100, -9560], who: [], at: [1, 2, 3] },
  ],
  village: [
    { id: 'lanes', name: 'the old lanes', x0: -9400, x1: -5650, see: [-9200, -5820], who: [], at: [1, 2, 3] },
    { id: 'green', name: 'the village green', x0: -14000, x1: -9400, see: [-13100, -9560], who: [], at: [1, 2, 3] },
  ],
};
/** Which place a water away from home is in, or null for the home sea. */
export const placeOf = (id: StretchId): Place | null => (Object.keys(AWAY) as Place[]).find((at) => AWAY[at].some((s) => s.id === id)) ?? null;
/** Is this water in the world now? Of the giant's places, only the last one it swam to is. */
export const isHere = (id: StretchId): boolean => {
  const at = placeOf(id);
  return !at || at === west.place;
};
/** Every stretch, home and away. */
export const WATERS: Stretch[] = [...STRETCHES, ...AWAY.ice, ...AWAY.river, ...AWAY.village];
export const isAwayWater = (id: StretchId): id is AwayId => placeOf(id) !== null;

export const STEPS = 3;
/** How faded the water is at each step. */
export const FADE = [1, 0.62, 0.3, 0] as const;
/** How much of today's shoals are about at each step. */
export const SHOAL = [0.25, 0.5, 0.75, 1] as const;
/** Materials grow back sooner in living water. */
export const REGROW = [1, 0.85, 0.7, 0.5] as const;
/** Names kept for each stretch, and how many of them are out swimming. */
export const NAMES_KEPT = 8;
export const FRIENDS_OUT = 4;
/** Half the width of the blend between two stretches. */
const BLEND = 300;

export interface SeaFriend {
  id: number;
  name: string;
  species: SpeciesId;
  traits: Traits;
  at: StretchId;
  /** It trusted Kestrel when it left, so it swims up to him. */
  knows?: boolean;
}

/** What the base learned from a grown creature that went home (P34a): it goes on counting. */
export interface Known {
  s: SpeciesId;
  /** Its glow pattern. */
  p: number;
  /** Raised from a pair at the base. */
  bred?: true;
  choir?: true;
}

/** P38: a home being built for a stretch's friends, or built (rules in homes.ts). */
export interface HomeData {
  /** Parts handed over so far. */
  given?: Partial<Record<MaterialId, number>>;
  done?: true;
  /** Part-way to the next piece sent, and whose turn it is. */
  t?: number;
  n?: number;
}

export interface SeaData {
  /** Friends gone home, per stretch. */
  n: Partial<Record<StretchId, number>>;
  /** The step Kestrel has seen for himself: the change plays when he swims in. */
  shown: Partial<Record<StretchId, number>>;
  friends: SeaFriend[];
  known?: Known[];
  homes?: Partial<Record<StretchId, HomeData>>;
}

export const stretchOf = (id: StretchId): Stretch => WATERS.find((s) => s.id === id)!;

/** The stretch at x, or null over the home reef (which never faded). */
export function stretchAt(x: number): Stretch | null {
  return WATERS.find((s) => x >= s.x0 && x < s.x1 && isHere(s.id)) ?? null;
}

/** The stretch a kind comes from. */
export const SPECIES_HOME = (species: SpeciesId): StretchId => STRETCHES.find((s) => s.who.includes(species))!.id;

const stepFor = (s: Stretch, n: number): number => s.at.filter((need) => n >= need).length;
export const friendsAt = (save: SaveData, id: StretchId): number => save.sea?.n[id] ?? 0;
export const stepOf = (save: SaveData, id: StretchId): number => stepFor(stretchOf(id), friendsAt(save, id));
export const shownStep = (save: SaveData, id: StretchId): number => Math.min(stepOf(save, id), save.sea?.shown[id] ?? 0);
/** Every step the sea has taken, out of STEPS for each stretch. */
export const seaSteps = (save: SaveData): number => STRETCHES.reduce((sum, s) => sum + stepOf(save, s.id), 0);
export const SEA_STEPS = STRETCHES.length * STEPS;

/** Where a released creature of this kind would go now. */
export function homeFor(save: SaveData, species: SpeciesId): Stretch {
  // While the base is away they settle there, until both waters are whole.
  if (save.trip?.at) {
    const next = AWAY[save.trip.at].find((s) => stepOf(save, s.id) < STEPS);
    if (next) return next;
  }
  const own = STRETCHES.find((s) => s.who.includes(species))!;
  return stepOf(save, own.id) < STEPS || stepOf(save, 'shelf') >= STEPS ? own : stretchOf('shelf');
}

export interface Homecoming {
  stretch: Stretch;
  before: number;
  after: number;
  /** More friends until the next step (0 when whole). */
  more: number;
}

type Leaving = { id: number; species: SpeciesId; stage: 'egg' | 'young' | 'grown'; bond?: number };

/** What letting this creature go would do. Null for eggs and young ones. */
export function preview(save: SaveData, c: Pick<Leaving, 'species' | 'stage'>): Homecoming | null {
  if (c.stage !== 'grown') return null;
  const stretch = homeFor(save, c.species);
  const n = friendsAt(save, stretch.id) + 1;
  const next = stretch.at.find((need) => need > n);
  return { stretch, before: stepFor(stretch, n - 1), after: stepFor(stretch, n), more: next === undefined ? 0 : next - n };
}

/** Never more than this many alike: no need asks for more of one species. */
const KNOWN_ALIKE = 3;
function remember(sea: SeaData, s: SpeciesId, t: Traits): void {
  const k: Known = { s, p: t.pattern ?? 0, ...((t.gen ?? 1) >= 2 ? { bred: true as const } : {}), ...(t.choir ? { choir: true as const } : {}) };
  const list = (sea.known ??= []);
  const alike = list.filter((o) => o.s === k.s && o.p === k.p && !!o.bred === !!k.bred && !!o.choir === !!k.choir);
  if (alike.length < KNOWN_ALIKE) list.push(k);
}
/** Grown creatures that went home, as far as the works and the array care. */
export const known = (save: SaveData): readonly Known[] => save.sea?.known ?? [];

/** A creature goes home. Call once, when it leaves the base for good. */
export function goHome(save: SaveData, c: Leaving, name: string, traits: Traits, knows: boolean): Homecoming | null {
  const go = preview(save, c);
  if (!go) return null;
  const sea = (save.sea ??= { n: {}, shown: {}, friends: [] });
  const at = go.stretch.id;
  sea.n[at] = friendsAt(save, at) + 1;
  sea.friends.push({ id: c.id, name, species: c.species, traits: { ...traits }, at, ...(knows ? { knows: true } : {}) });
  remember(sea, c.species, traits);
  const here = sea.friends.filter((f) => f.at === at);
  // Those that know Kestrel are kept longest, then the newest.
  if (here.length > NAMES_KEPT) {
    const drop = here.find((f) => !f.knows) ?? here[0];
    sea.friends.splice(sea.friends.indexOf(drop), 1);
  }
  return go;
}

/** The friends out swimming in the world: the ones that know Kestrel first, then the newest. */
export function friendsOut(save: SaveData): SeaFriend[] {
  return WATERS.filter((s) => isHere(s.id)).flatMap((s) =>
    (save.sea?.friends ?? [])
      .filter((f) => f.at === s.id)
      .reverse()
      .sort((a, b) => Number(!!b.knows) - Number(!!a.knows))
      .slice(0, FRIENDS_OUT),
  );
}

/** The stretch whose open water x is in, if any. */
export function inOpenWater(x: number): Stretch | null {
  return WATERS.find((s) => x >= s.see[0] && x <= s.see[1] && isHere(s.id)) ?? null;
}

/** Kestrel has swum into a stretch: the steps it has taken since he last saw it, if any. */
export function swimIn(save: SaveData, x: number): { stretch: Stretch; from: number; to: number } | null {
  const stretch = inOpenWater(x);
  if (!stretch || !save.sea) return null;
  const from = shownStep(save, stretch.id);
  const to = stepOf(save, stretch.id);
  if (to <= from) return null;
  save.sea.shown[stretch.id] = to;
  return { stretch, from, to };
}

/** 0..1, how faded the water looks at x, given each stretch's own fade. Smooth over the borders. */
export function fadeAt(x: number, fade: (id: StretchId) => number): number {
  const smooth = (v: number) => {
    const t = Math.max(0, Math.min(1, v));
    return t * t * (3 - 2 * t);
  };
  const [near, far] = AWAY[west.place];
  if (x < near.x1) {
    const w = smooth((x - near.x0 + BLEND) / (BLEND * 2));
    return w * fade(near.id) + (1 - w) * fade(far.id);
  }
  let out = 0;
  for (const s of STRETCHES) {
    const w = smooth((x - s.x0 + BLEND) / (BLEND * 2)) * (1 - smooth((x - s.x1 + BLEND) / (BLEND * 2)));
    if (w > 0) out += w * fade(s.id);
  }
  return out;
}

/** A table's value part-way between two steps, for a stretch that is still changing. */
export function along(table: readonly number[], step: number): number {
  const i = Math.max(0, Math.min(table.length - 1, Math.floor(step)));
  const next = table[Math.min(table.length - 1, i + 1)];
  return table[i] + (next - table[i]) * Math.max(0, Math.min(1, step - i));
}

/** How much sooner materials at x grow back. */
export function regrowAt(save: SaveData, x: number): number {
  const s = stretchAt(x);
  return s ? REGROW[stepOf(save, s.id)] : 1;
}

const STEP_LINE = ['', 'The first of it is coming back.', 'More of it comes back every day.', 'It is alive again.'];
const AWAY_LINE: Record<AwayId, string[]> = {
  thin: ['', 'Something green is growing, and a seal has moved in.', 'There are two seals now, and they are playing.', 'It is alive again, from the stones to the ice.'],
  old: ['', 'A white whale has come to look at you.', 'She has brought another. They never stop talking.', 'A whole family of white whales lives here now.'],
  flats: ['', 'Seagrass is coming up through the mud, and a heron is fishing in it.', 'A second heron has come. There is more to find when the tide goes out.', 'It is alive again, wet or dry.'],
  roots: ['', 'Young mangroves have taken hold, and a manatee is eating the grass between them.', 'There are two manatees now. They hardly ever hurry.', 'A whole family of manatees lives here now, with a little one.'],
  lanes: ['', 'There is a light in the cottage window, and a small spotted shark asleep on the step.', 'The bakery is lit as well, and somebody new is asleep outside it.', 'Every window in the lanes is lit again.'],
  green: ['', 'A light on the green, and something big and round is drifting over the roofs.', 'Two lights, and two of the round ones. They look surprised about everything.', 'The green is alive again. There are lights right up to the bell tower.'],
};
/** What the player is told on swimming into a stretch that has changed. */
export const stepLine = (step: number, at?: StretchId): string => (at && isAwayWater(at) ? AWAY_LINE[at] : STEP_LINE)[step] ?? '';

/** One line for the release button and the message after it. */
export function homeLine(go: Homecoming): string {
  const { stretch, before, after, more } = go;
  const name = stretch.name;
  if (before >= STEPS) return `${cap(name)} is already whole.`;
  if (after >= STEPS) return `${cap(name)} will be whole again.`;
  if (after > before) return `${cap(name)} will start to change: go and see.`;
  return `${more} more and ${name} changes again.`;
}
/** "under the thin ice", "on the tide flats", "in the old lanes". */
export const within = (s: Stretch): string => `${placeOf(s.id) === 'ice' ? 'under' : s.id === 'flats' || s.id === 'green' ? 'on' : s.id === 'roots' ? 'among' : 'in'} ${s.name}`;
/** "goes home to the kelp forest", or "settles under the thin ice". */
export const leaves = (s: Stretch): string => (isAwayWater(s.id) ? `settles ${within(s)}` : `goes home to ${s.name}`);
/** Before the second tap: what letting this one go would do. It never comes back to the tanks. */
export function releaseNote(save: SaveData, c: Pick<Leaving, 'species' | 'stage'>): string {
  const go = preview(save, c);
  return go ? `It ${leaves(go.stretch)} for good. ${homeLine(go)}` : 'It goes home for good. Raise it first and it could help bring the water back.';
}
/** On the tank card, before a creature goes home: where, what it changes, whether it will know him, and what stays. */
export function farewell(save: SaveData, c: Pick<Leaving, 'species' | 'stage' | 'bond'>, name: string, knows: boolean, last: boolean): string[] {
  const go = preview(save, c);
  if (!go) return [releaseNote(save, c)];
  return [
    `${name} ${leaves(go.stretch)} for good. ${homeLine(go)}`,
    knows ? 'It knows Kestrel, and will swim up to him there.' : 'It does not trust Kestrel yet. Win its trust first and it will know him there.',
    ...(save.sea?.homes?.[go.stretch.id]?.done ? ['A home is waiting for it there, so it will go on sending the base what it makes.'] : []),
    `What it taught the base stays.${last ? ' It is the last of its kind here.' : ''}`,
  ];
}
export const cap = (t: string): string => t.replace(/^./, (m) => m.toUpperCase());

/** Read back from a save: anything odd is dropped. */
export function fitSea(raw: unknown): SeaData | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const d = raw as Partial<SeaData>;
  const counts = (v: unknown): Partial<Record<StretchId, number>> => {
    const out: Partial<Record<StretchId, number>> = {};
    for (const s of WATERS) {
      const n = (v as Record<string, unknown> | undefined)?.[s.id];
      if (typeof n === 'number' && Number.isFinite(n) && n > 0) out[s.id] = Math.floor(n);
    }
    return out;
  };
  const kinds = new Set(STRETCHES.flatMap((s) => s.who));
  const friends = (Array.isArray(d.friends) ? d.friends : []).filter(
    (f): f is SeaFriend =>
      !!f && typeof f.id === 'number' && typeof f.name === 'string' && kinds.has(f.species) && !!f.traits && typeof f.traits === 'object' && WATERS.some((s) => s.id === f.at),
  );
  const list = (Array.isArray(d.known) ? d.known : []).filter((k): k is Known => !!k && kinds.has(k.s) && Number.isInteger(k.p) && k.p >= 0);
  const out: SeaData = { n: counts(d.n), shown: counts(d.shown), friends };
  if (list.length) out.known = list;
  // Saves from before P34a: those whose names were kept are known.
  else for (const f of friends) remember(out, f.species, f.traits);
  for (const s of WATERS) {
    const h = (d.homes as Record<string, HomeData | undefined> | undefined)?.[s.id];
    if (!h || typeof h !== 'object') continue;
    const home: HomeData = {};
    if (h.done === true) home.done = true;
    else {
      home.given = {};
      for (const [k, n] of Object.entries(h.given ?? {})) if (Number.isInteger(n) && n > 0 && n < 100) home.given[k as MaterialId] = n;
    }
    if (typeof h.t === 'number' && h.t > 0 && h.t <= 1) home.t = h.t;
    if (Number.isInteger(h.n) && h.n! > 0) home.n = h.n;
    (out.homes ??= {})[s.id] = home;
  }
  return out;
}
