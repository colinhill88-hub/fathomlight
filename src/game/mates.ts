import type { BaseLayout } from './base';
import { book, kindKey } from './collection';
import { breedMinutes, chosenPair, creatureName, creaturesIn, eggOpts, eggPower, isHappy, tankDataFor, tankFull } from './creatures';
import type { CreatureData, SaveData } from './state';
import { COLOURS, eggOdds, traitsOf, type Traits } from './traits';

/** P28c: choosing a mate from a creature's card. What each pairing could bring, and how a courtship is going. */

/** One likely look of the young: a picture, how often its pattern comes, and whether the book has that pattern. */
export interface Young {
  traits: Traits;
  chance: number;
  fresh: boolean;
}

export interface Mate {
  c: CreatureData;
  /** Why it cannot court now, or null. */
  wait: string | null;
  /** It can be chosen, but courting waits until both are happy. */
  unsettled: boolean;
  /** Already courting this one. */
  mine: boolean;
  minutes: number;
  young: Young[];
}

/** Fed enough to be chosen (`breedPairInTank` uses the same line). */
export const COURT_FED = 0.55;

/** The young two parents are likely to have: each pattern that can come, the likeliest first, in the parents' colours. */
export function likelyYoung(save: SaveData, a: CreatureData, b: CreatureData): Young[] {
  const ta = traitsOf(a);
  const tb = traitsOf(b);
  const odds = eggOdds(ta, tb, eggPower(save, a, b), eggOpts(save, a, b));
  const known = book(save);
  return odds.pattern
    .map((chance, pattern) => ({ chance, pattern }))
    .filter((p) => p.chance > 0.005)
    .sort((x, y) => y.chance - x.chance || x.pattern - y.pattern)
    .map((p, i) => ({
      chance: p.chance,
      fresh: !COLOURS[a.species].some((_, colour) => known[kindKey(a.species, colour, p.pattern)]),
      traits: { colour: i % 2 ? tb.colour : ta.colour, pattern: p.pattern },
    }));
}

/** Everyone of its kind in the tank: its mate first, then those that can court now, then the likeliest to bring a new pattern, then the soonest egg. */
export function matesFor(save: SaveData, c: CreatureData): Mate[] {
  const pair = chosenPair(save, c.tank, c.species);
  const courting = !!pair?.some((p) => p.id === c.id);
  const fresh = (m: Mate) => m.young.reduce((sum, y) => sum + (y.fresh ? y.chance : 0), 0);
  return creaturesIn(save, c.tank)
    .filter((o) => o.id !== c.id && o.species === c.species && o.stage !== 'egg')
    .map((o): Mate => ({
      c: o,
      wait: o.stage !== 'grown' ? 'still growing' : o.fed < COURT_FED ? 'hungry: feed it first' : null,
      unsettled: !isHappy(save, o) || !isHappy(save, c),
      mine: courting && !!pair?.some((p) => p.id === o.id),
      minutes: breedMinutes(save, c.tank, c.species, false, [c, o]),
      young: o.stage === 'grown' ? likelyYoung(save, c, o) : [],
    }))
    .sort((x, y) => Number(y.mine) - Number(x.mine) || Number(!!x.wait) - Number(!!y.wait) || fresh(y) - fresh(x) || x.minutes - y.minutes || x.c.id - y.c.id);
}

/** How this creature's courtship is going, for its card. Null when it is not courting. */
export function courtship(save: SaveData, layout: BaseLayout, c: CreatureData): { ok: boolean; text: string } | null {
  const pair = c.stage === 'grown' ? chosenPair(save, c.tank, c.species) : null;
  const mate = pair?.find((p) => p.id !== c.id);
  if (!pair || !mate || !pair.some((p) => p.id === c.id)) return null;
  const name = creatureName(mate);
  const sad = pair.find((p) => !isHappy(save, p));
  if (sad) return { ok: false, text: `Courting ${name}: paused until ${creatureName(sad)} is fed and happy` };
  const full = tankFull(save, layout, c.tank);
  if (full && (tankDataFor(save, c.tank).breed?.[c.species] ?? 0) >= 1)
    return { ok: false, text: `An egg with ${name} is ready, but the tank is full. Rest a creature in the reserve.` };
  const third = eggOpts(save, pair[0], pair[1]).newPattern ? ' · third pattern next' : '';
  return { ok: true, text: `Courting ${name}: egg in about ${breedMinutes(save, c.tank, c.species)} min${third}${full ? ' · needs room in the tank' : ''}` };
}

/** Part a courting pair. The tank's next pair of that kind starts its timer again. */
export function stopCourting(save: SaveData, c: CreatureData): boolean {
  const td = tankDataFor(save, c.tank);
  if (!td.pairs?.[c.species]) return false;
  delete td.pairs[c.species];
  if (td.breed) delete td.breed[c.species];
  return true;
}
