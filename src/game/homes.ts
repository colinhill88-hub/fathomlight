import { MATERIALS, type MaterialId, type SaveData, type SpeciesId } from './state';
import { shownStep, type SeaFriend, type StretchId } from './sea';

/**
 * P38, homes for friends (Dec 24, 2026): what the press is for. Once a stretch of sea has begun to come
 * back, pressed parts can build its animals a home there. Kestrel carries them out himself, in as many
 * trips as he likes, and KS-1's bay makes it one. A finished home has air and a light, and the friends
 * who live there gather what their kind makes and send it to the base.
 *
 * So the chain closes: creatures feed the press, the press builds homes, homes feed the base.
 * Only rules live here (no drawing); scripts/test-homes.mjs checks them. Progress is kept in save.sea.homes.
 */
export interface HomeSite {
  /** On level open seabed, near where that stretch's friends swim. */
  x: number;
  /** At most three kinds of part, one of them always plating. */
  parts: Partial<Record<MaterialId, number>>;
}

export const HOME_SITES: Record<StretchId, HomeSite> = {
  drop: { x: 5790, parts: { plate: 6, fibre: 8 } },
  meadow: { x: 7470, parts: { plate: 8, copper: 6 } },
  forest: { x: 11480, parts: { plate: 10, glass: 4 } },
  shelf: { x: 21300, parts: { plate: 12, glass: 6, weave: 4 } },
  vents: { x: 27600, parts: { plate: 12, glass: 4, weave: 6 } },
  // P40: under the ice a home is also somewhere to breathe, half-way between two holes.
  thin: { x: -7420, parts: { plate: 8, glass: 3 } },
  old: { x: -11480, parts: { plate: 10, weave: 4 } },
  // P42: at the river mouth, on the bed of the channel and of the deep pool, where there is always water.
  flats: { x: -6600, parts: { plate: 8, fibre: 6 } },
  roots: { x: -12420, parts: { plate: 10, copper: 6 } },
  // P46: in the drowned village, at the top of the lane and behind the bell tower.
  lanes: { x: -6270, parts: { plate: 8, resin: 6 } },
  green: { x: -12540, parts: { plate: 10, glass: 4 } },
};

/** How many friends work from one home. */
export const HOME_BEDS = 5;
/** Seconds of play for one friend to send one piece: slower than a well-kept tank, but it needs no looking after. */
export const HOME_SECONDS = 300;
/** A friend that trusted Kestrel when it left works this much faster. */
export const KNOWS_FASTER = 1.5;

/** The water has begun to change and Kestrel has seen it: a home could stand there. */
export const homeOpen = (save: SaveData, id: StretchId): boolean => shownStep(save, id) >= 1;
export const homeBuilt = (save: SaveData, id: StretchId): boolean => !!save.sea?.homes?.[id]?.done;

const parts = (id: StretchId) => Object.entries(HOME_SITES[id].parts) as [MaterialId, number][];

/** What the home still needs, in recipe order. Empty once built. */
export function partsLeft(save: SaveData, id: StretchId): [MaterialId, number][] {
  if (homeBuilt(save, id)) return [];
  const given = save.sea?.homes?.[id]?.given;
  return parts(id).map(([k, n]): [MaterialId, number] => [k, n - (given?.[k] ?? 0)]).filter(([, n]) => n > 0);
}

/** "6 hull plating and 8 kelp fibre" */
export function partsText(list: [MaterialId, number][]): string {
  const words = list.map(([k, n]) => `${n} ${(n === 1 ? MATERIALS[k].name : MATERIALS[k].plural).toLowerCase()}`);
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : (words[0] ?? '');
}

/** 0..1, how much of it stands. */
export function homeShare(save: SaveData, id: StretchId): number {
  if (homeBuilt(save, id)) return 1;
  const all = parts(id).reduce((sum, [, n]) => sum + n, 0);
  return 1 - partsLeft(save, id).reduce((sum, [, n]) => sum + n, 0) / all;
}

/** What he carries that the home can use. */
export function partsCarried(save: SaveData, id: StretchId): [MaterialId, number][] {
  return partsLeft(save, id).map(([k, n]): [MaterialId, number] => [k, Math.min(n, save.bag[k] ?? 0)]).filter(([, n]) => n > 0);
}

/** Hand over everything he carries that it can use. Nothing else leaves the bag. */
export function giveParts(save: SaveData, id: StretchId): { moved: number; done: boolean } {
  if (!homeOpen(save, id) || homeBuilt(save, id)) return { moved: 0, done: false };
  const carried = partsCarried(save, id);
  if (!carried.length) return { moved: 0, done: false };
  const home = ((save.sea!.homes ??= {})[id] ??= {});
  const given = (home.given ??= {});
  let moved = 0;
  for (const [k, n] of carried) {
    given[k] = (given[k] ?? 0) + n;
    save.bag[k] -= n;
    moved += n;
  }
  const done = !partsLeft(save, id).length;
  if (done) {
    home.done = true;
    delete home.given;
  }
  return { moved, done };
}

/** Who works from a home: those that know Kestrel first, then the newest. */
export function residents(save: SaveData, id: StretchId): SeaFriend[] {
  return (save.sea?.friends ?? [])
    .filter((f) => f.at === id)
    .reverse()
    .sort((a, b) => Number(!!b.knows) - Number(!!a.knows))
    .slice(0, HOME_BEDS);
}

/** Pieces an hour from one home, for the Field kit. */
export const homeRate = (save: SaveData, id: StretchId): number =>
  homeBuilt(save, id) ? Math.round((residents(save, id).reduce((sum, f) => sum + (f.knows ? KNOWS_FASTER : 1), 0) * 3600) / HOME_SECONDS) : 0;

export interface Sent {
  at: StretchId;
  friend: SeaFriend;
  item: MaterialId;
}

/** Run the homes forward by dt seconds of play. What is sent goes straight into base storage; with no room for it, they wait. */
export function tickHomes(save: SaveData, dt: number, room: (k: MaterialId) => number, makes: (s: SpeciesId) => MaterialId): Sent[] {
  const out: Sent[] = [];
  for (const id of Object.keys(save.sea?.homes ?? {}) as StretchId[]) {
    const home = save.sea!.homes![id]!;
    if (!home.done) continue;
    const who = residents(save, id);
    if (!who.length) continue;
    home.t = (home.t ?? 0) + (dt * who.reduce((sum, f) => sum + (f.knows ? KNOWS_FASTER : 1), 0)) / HOME_SECONDS;
    while (home.t >= 1) {
      // They take turns, and one whose bay is full lets the next go.
      const turn = home.n ?? 0;
      const step = who.findIndex((_, i) => room(makes(who[(turn + i) % who.length].species)) > 0);
      if (step < 0) {
        home.t = 1;
        break;
      }
      const friend = who[(turn + step) % who.length];
      const item = makes(friend.species);
      home.t -= 1;
      home.n = (turn + step + 1) % who.length;
      save.stored[item] = (save.stored[item] ?? 0) + 1;
      out.push({ at: id, friend, item });
    }
  }
  return out;
}
