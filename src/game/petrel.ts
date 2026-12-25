import { MATERIALS, TRUSTED_BOND } from './state';
import { BaseLayout, isDone } from './base';
import { handOver, lacking, spendStock, stockOf, stockValue } from './stock';
import { PETREL_AIR, type CreatureData, type MaterialId, type SaveData, type SpeciesId } from './state';
import { known } from './sea';
import { eyeOpen } from './hill';
import { hasTreasure, TREASURES, type Treasure, type TreasureId } from './treasures';
import { bredPatternHow, choirHow, traitsOf, WILD_PATTERNS } from './traits';

/**
 * The Petrel (planned with Colin, Nov 27, 2026; see "Beyond Earth" in
 * docs/ROADMAP.md). No drawing here, just the rules.
 *
 * After first contact the Petrel is built in three stages and five deliveries
 * on a launch platform at the surface above the base. Her launch, carrying the
 * Choir home, is the end of the game.
 *
 * A finished, powered Petrel works PW-1 makes the next delivery from base
 * storage (it never takes from the dive bag; Kestrel can hand pieces over). A
 * stage only starts once the base has grown the creatures whose biology it
 * needs (grown, in the tank or the reserve, or gone home since: they lend the
 * works their know-how, they are never used up). Each delivery is fitted to the ship at once, shows
 * the next model on the platform and pays off with a reward.
 *
 * Every number is one constant below, easy to tune.
 */

export interface PetrelKey {
  /** A grown creature of this species in a tank... */
  species: SpeciesId;
  /** ...this many of them (default 1)... */
  count?: number;
  /** ...showing at least this many different glow patterns. */
  patterns?: number;
}

export type PetrelStageId = 'hull' | 'life' | 'core';

export interface PetrelStage {
  id: PetrelStageId;
  /** As the panel names it. */
  name: string;
  /** Inside a sentence: "for her hull". */
  words: string;
  /** Creatures the base must have grown before the stage's first delivery. */
  keys: PetrelKey[];
  /** Also needs a Choir-touched creature somewhere in the base (an egg counts). */
  choir?: boolean;
  /** P47: and one thing from a water the giant swims to. */
  find: TreasureId;
  /** One line on what the stage does for the ship. */
  why: string;
}

export interface PetrelDelivery {
  /** Also names the cargo art. */
  id: 'frame' | 'shield' | 'air' | 'nav' | 'core';
  name: string;
  stage: PetrelStageId;
  /** Materials from base storage. */
  recipe: Partial<Record<MaterialId, number>>;
  /** What fitting it gives right away (shown in the panel and on the reward card). */
  reward: string;
}

export const PETREL_STAGES: PetrelStage[] = [
  {
    id: 'hull',
    name: 'Hull',
    words: 'hull',
    keys: [{ species: 'crab' }, { species: 'eel' }],
    find: 'star',
    why: 'Tinker crabs know old metal, and kiln eels live beside the vents without burning. Together they show the works how to make a hull that flexes and shrugs off fire. Her nose has to be iron that has come through the sky before.',
  },
  {
    id: 'life',
    name: 'Life aboard',
    words: 'life aboard',
    keys: [{ species: 'puffcap' }, { species: 'glowfin', count: 3, patterns: 3 }],
    find: 'seed',
    why: 'Puffcap threads grow round a plant that drinks salt water, and keep the air fresh. Glowfins steer by light, so three with three patterns teach the works to grind lenses that read the stars.',
  },
  {
    id: 'core',
    name: 'Choir core',
    words: 'Choir core',
    keys: [{ species: 'horse' }],
    choir: true,
    find: 'bell',
    why: 'Chime seahorses hum the Choir’s pitch, and a Choir-touched creature carries its light. The core is grown, not built: it sings the ship awake, round one deep note that never wavers.',
  },
];

export const PETREL_DELIVERIES: PetrelDelivery[] = [
  { id: 'frame', name: 'Frame', stage: 'hull', recipe: { plate: 16 }, reward: 'The launch platform and the Petrel’s frame rise at the surface.' },
  { id: 'shield', name: 'Heat skin', stage: 'hull', recipe: { plate: 10, ore: 20, brass: 16 }, reward: 'Spare heat tiles line Kestrel’s suit: vent heat scalds 40% less.' },
  { id: 'air', name: 'Air garden', stage: 'life', recipe: { weave: 10, resin: 10 }, reward: 'A spare air cartridge fits Kestrel’s pack: +20 seconds of air on every dive.' },
  { id: 'nav', name: 'Lenses', stage: 'life', recipe: { glass: 10, copper: 12 }, reward: 'The spare lenses focus the tank lamps: every creature makes 10% more.' },
  { id: 'core', name: 'Core', stage: 'core', recipe: { bloom: 14, glass: 5, weave: 5 }, reward: 'The Petrel is whole. She waits on the platform for her launch.' },
];

/** Seconds of work per delivery at full power (the materials are usually what holds one up). */
export const DELIVERY_SECONDS = 110;
/** Delivery rewards, as numbers. */
export const PETREL_SCALD = 0.6;
export const PETREL_YIELD = 1.1;

export const stageOf = (d: PetrelDelivery): PetrelStage => PETREL_STAGES.find((s) => s.id === d.stage)!;
/** The place of a stage's first delivery in PETREL_DELIVERIES. */
export const firstDeliveryOf = (stage: PetrelStage): number => PETREL_DELIVERIES.findIndex((d) => d.stage === stage.id);

export interface PetrelData {
  /** Handed in for the next delivery, independent of the shared storage limit. */
  delivered?: Partial<Record<MaterialId, number>>;
  /** Deliveries fitted, 0..5. */
  done: number;
  /** Only in saves from before v 3: parts made toward the next delivery. */
  parts?: number;
  /** 0..1 progress on the delivery being made. */
  progress: number;
  /** 3 once `done` counts single deliveries. */
  v?: number;
}

/** One trusted teacher per stage is enough. Old bonded residents qualify too. */
export function mentorFor(save: SaveData, of: PetrelStage | SpeciesId): string | undefined {
  for (const species of typeof of === 'string' ? [of] : of.keys.map(k => k.species)) {
    const name = save.petrelMentors?.[species];
    if (name) return name;
    const resident = save.creatures.find(c => c.species === species && (c.bond ?? 0) >= TRUSTED_BOND);
    if (resident) return resident.name || speciesLabel(species);
  }
}
export function deliverySeconds(save: SaveData, delivery: PetrelDelivery): number {
  return mentorFor(save, stageOf(delivery)) ? DELIVERY_SECONDS * 0.8 : DELIVERY_SECONDS;
}

/**
 * The counts and recipes of saves from before v 3, when a delivery was two or three identical parts (Dec 2, 2026; P27a).
 * Before that, a stage was 8 to 12 parts (no v).
 */
const OLD: { parts: number; recipe: Partial<Record<MaterialId, number>> }[] = [
  { parts: 3, recipe: { plate: 6 } },
  { parts: 3, recipe: { plate: 4, ore: 10, brass: 8 } },
  { parts: 3, recipe: { weave: 4, resin: 4 } },
  { parts: 3, recipe: { glass: 4, copper: 5 } },
  { parts: 2, recipe: { bloom: 10, glass: 3, weave: 3 } },
];
const OLDER_PARTS = [12, 12, 10, 10, 8];

/**
 * Carry a save made with parts over to single deliveries. `done` keeps its number. What was put into the unfinished
 * one (parts already made, and pieces handed in) stays handed in, up to the new need; the rest goes back to storage.
 */
export function fitPetrelSave(save: SaveData): void {
  const pd = save.petrel;
  if (!pd || pd.v === 3) return;
  const old = OLD[pd.done];
  const next = PETREL_DELIVERIES[pd.done];
  let parts = pd.parts ?? 0;
  if (old && pd.v !== 2 && parts > 0) parts = Math.min(old.parts - 1, Math.floor((parts / OLDER_PARTS[pd.done]) * old.parts));
  parts = old ? Math.min(old.parts, parts) : 0;
  const put: Partial<Record<MaterialId, number>> = {};
  for (const [k, n] of Object.entries(old?.recipe ?? {}) as [MaterialId, number][]) put[k] = n * parts;
  for (const [k, n] of Object.entries(pd.delivered ?? {}) as [MaterialId, number][]) put[k] = (put[k] ?? 0) + n;
  delete pd.delivered;
  for (const [k, n] of Object.entries(put) as [MaterialId, number][]) {
    const keep = Math.min(n, next?.recipe[k] ?? 0);
    if (keep > 0) (pd.delivered ??= {})[k] = keep;
    if (n > keep) save.stored[k] = (save.stored[k] ?? 0) + n - keep;
  }
  // The share of the work already done carries over too.
  pd.progress = old && next ? Math.min(0.99, (parts + (pd.progress || 0)) / old.parts) : 0;
  delete pd.parts;
  pd.v = 3;
}

/** The ship's progress, created on first use (old saves have none). */
export function petrelOf(save: SaveData): PetrelData {
  if (!save.petrel) save.petrel = { done: 0, progress: 0, v: 3 };
  return save.petrel;
}

/** Deliveries fitted (0 when there is no ship yet), without creating anything. */
export function petrelDone(save: SaveData): number {
  return Math.max(0, Math.min(PETREL_DELIVERIES.length, save.petrel?.done ?? 0));
}

export function petrelComplete(save: SaveData): boolean {
  return petrelDone(save) >= PETREL_DELIVERIES.length;
}

/** She is whole and has not flown yet. */
export function canLaunch(save: SaveData): boolean {
  return petrelComplete(save) && !save.ending;
}

/** The delivery being made, or null once the ship is whole. */
export function currentDelivery(save: SaveData): PetrelDelivery | null {
  return PETREL_DELIVERIES[petrelDone(save)] ?? null;
}

/** The stage it belongs to. */
export function currentStage(save: SaveData): PetrelStage | null {
  const d = currentDelivery(save);
  return d ? stageOf(d) : null;
}

/** Is a finished, powered Petrel works on the site? */
export function hasWorks(layout: BaseLayout): boolean {
  return layout.pieces.some((p) => p.kind === 'works' && isDone(p) && layout.powered.has(p.id));
}

/** Everyone living at the base: in the tank or resting in the reserve (P26b: the tank has limited room). */
const kept = (save: SaveData) => [...save.creatures, ...(save.reserve ?? [])];

/** The glow pattern of every grown creature of a kind the base has raised: living here, or gone home since (P34a). */
const patternsOf = (save: SaveData, s: SpeciesId): number[] => [
  ...kept(save).filter((c) => c.species === s && c.stage === 'grown').map((c) => traitsOf(c).pattern),
  ...known(save).filter((k) => k.s === s).map((k) => k.p),
];
const hasChoir = (save: SaveData): boolean => kept(save).some((c) => traitsOf(c).choir) || known(save).some((k) => k.choir);

/** One unmet key, in words, or null when the stage's creatures are all there. */
export function missingKey(save: SaveData, stage: PetrelStage): string | null {
  for (const k of stage.keys) {
    const grown = patternsOf(save, k.species);
    const need = k.count ?? 1;
    if (grown.length < need) return `${need > 1 ? `${need} grown` : 'a grown'} ${SPECIES_NAME[k.species]}${need > 1 ? 's' : ''} at the base`;
    if (k.patterns) {
      const pats = new Set(grown);
      if (pats.size < k.patterns) return `${SPECIES_NAME[k.species]}s showing ${k.patterns} different glow patterns (you have ${pats.size})`;
    }
  }
  if (stage.choir && !hasChoir(save)) return 'a Choir-touched creature in the base (an egg counts)';
  return null;
}

/** The unmet key holding the next delivery back. Only a stage's first delivery asks for creatures. */
export function neededKey(save: SaveData): string | null {
  const stage = currentStage(save);
  return stage && petrelDone(save) === firstDeliveryOf(stage) ? missingKey(save, stage) : null;
}

/** P47: what a stage still needs from one of the giant's waters. */
export const missingFind = (save: SaveData, stage: PetrelStage): Treasure | null => (hasTreasure(save, stage.find) ? null : TREASURES[stage.find]);
/** Has this stage's first delivery been begun? Then it never asks: ships from before P47 are finished as they were started. */
const begun = (save: SaveData, stage: PetrelStage): boolean => {
  const first = firstDeliveryOf(stage);
  return petrelDone(save) > first || (petrelDone(save) === first && (save.petrel?.progress ?? 0) > 0);
};
/** What holds the next delivery back, creatures aside. */
export function neededFind(save: SaveData): Treasure | null {
  const stage = currentStage(save);
  return stage && !begun(save, stage) ? missingFind(save, stage) : null;
}
/** What the ship will want next from one of those waters, now or later. */
export function nextFind(save: SaveData): Treasure | null {
  if (save.ending) return null;
  const stage = PETREL_STAGES.find((s) => !begun(save, s) && missingFind(save, s));
  return stage ? missingFind(save, stage) : null;
}
/** Where to look for it, as far as he can know. */
export const findHow = (save: SaveData, t: Treasure): string =>
  save.trip?.at === t.at ? 'It is somewhere here, past the passage.' : eyeOpen(save) || save.trip?.at ? `The sleeper could swim there: ${t.where}.` : 'There is none in this sea.';

/** The stage's pattern key, when it asks for a bred-only pattern the wild never shows (the third of a species). */
function bredPatternKey(stage: PetrelStage): PetrelKey | undefined {
  return stage.keys.find((k) => (k.patterns ?? 0) > WILD_PATTERNS);
}

/** How to get the bred-only pattern a key asks for (P13): the wild show two of each species' three patterns. */
export function patternHow(species: SpeciesId, short = false): string {
  return bredPatternHow(SPECIES_NAME[species], short);
}

/** What to do about an unmet bred-only pattern in this stage's keys, or null when there is none to find. */
export function keyHint(save: SaveData, stage: PetrelStage, short = false): string | null {
  const k = bredPatternKey(stage);
  if (k) {
    const pats = new Set(patternsOf(save, k.species));
    if (pats.size < (k.patterns ?? 0)) return patternHow(k.species, short);
  }
  // (P13b) A stage that wants a Choir-touched creature says where one comes from.
  if (stage.choir && !hasChoir(save)) return choirHow(short, save.choirDry ?? 0);
  return null;
}

/**
 * A word ahead of time (P13): before the stage that needs it, say that the ship will want a pattern the wild never
 * shows. Null once one is grown or the stage has started, so it never nags.
 */
export function stageForeshadow(save: SaveData): string | null {
  const next = PETREL_STAGES.find((s) => bredPatternKey(s));
  const k = next && bredPatternKey(next);
  if (!next || !k || petrelDone(save) > firstDeliveryOf(next)) return null;
  const seen = patternsOf(save, k.species).some((p) => p >= WILD_PATTERNS);
  return seen ? null : `For her lenses, the ship will want a ${SPECIES_NAME[k.species]} pattern the wild never shows. ${patternHow(k.species, true)}`;
}

/** A later stage, in one line, with the way to a bred-only pattern when it asks for one (for the panel). */
export function stageNeeds(stage: PetrelStage): string {
  const parts = stage.keys.map((k) => {
    const n = k.count ?? 1;
    return `${n > 1 ? `${n} ` : ''}${SPECIES_NAME[k.species]}${n > 1 ? 's' : ''}${k.patterns ? ` showing ${k.patterns} patterns` : ''}`;
  });
  if (stage.choir) parts.push('a Choir-touched creature');
  const k = bredPatternKey(stage);
  return `${parts.join(', ')}.${k ? ` ${patternHow(k.species, true)}` : ''}${stage.choir ? ` ${choirHow(true)}` : ''} And ${TREASURES[stage.find].name}, from far away.`;
}

/**
 * Where hull plating comes from (P13c), from the real rules: the Plate press (factory.ts: 2 scrap and 1 copper a plate,
 * PRESS_RATE 0.75 a minute, so about every 80 seconds) and heavy salvage broken down at the Salvage crane (base.ts: 1 plating a piece).
 */
export function platingHow(short = false): string {
  if (short) return 'Hull plating comes from a Plate press (2 scrap and 1 copper each; a second press makes it twice as fast) or from salvage broken down at the Salvage crane.';
  return 'Hull plating comes from a Plate press (2 scrap and 1 copper make one, about every 80 seconds, and a second press doubles that; send it to storage by conveyor, or take it off the press rack) and from heavy salvage lowered into the Salvage crane (1 plating a piece).';
}

/** Where a part the press makes comes from, or '' for anything else. */
export function partHow(k: MaterialId): string {
  if (k === 'plate') return platingHow(true);
  if (k === 'glass') return 'Lens glass comes from a press set to it: 2 quartz and 1 brass each.';
  if (k === 'weave') return 'Living weave comes from a press set to it: 2 kelp fibre and 1 moss each.';
  return '';
}

/** The first unmet species in a stage's keys, or null (the same tests as missingKey). */
function unmetSpecies(save: SaveData, stage: PetrelStage): SpeciesId | null {
  for (const k of stage.keys) {
    const grown = patternsOf(save, k.species);
    if (grown.length < (k.count ?? 1)) return k.species;
    if (k.patterns && new Set(grown).size < k.patterns) return k.species;
  }
  return null;
}

/**
 * P13c, P26b: grown creatures in the tank or the reserve count as a stage's key (missingKey reads both).
 * When one of the missing species exists somewhere that does not count, say where, so the player moves it rather than hunting another.
 */
export function keyNote(save: SaveData, stage: PetrelStage): string | null {
  const sp = unmetSpecies(save, stage);
  if (!sp) return null;
  const name = SPECIES_NAME[sp];
  const is = (c: CreatureData | null | undefined, stages: string[]) => !!c && c.species === sp && stages.includes(c.stage);
  if (is(save.jar?.keep, ['grown']) || is(save.jar2?.keep, ['grown'])) return `A grown ${name} is in your specimen jar; put it in the Sanctuary tank.`;
  if ([...save.creatures, ...save.nursery].some((c) => is(c, ['egg', 'young']))) return `A young ${name} is still growing; only grown animals count.`;
  return null;
}

/** Shared storage plus supplies set aside for the next delivery. */
export function worksStock(save: SaveData, k: MaterialId): number {
  return stockOf(save, save.petrel?.delivered, k);
}

/** What storage and the supplies set aside are worth to the works: a fine piece counts as two. */
export function worksValue(save: SaveData, k: MaterialId): number {
  return stockValue(save, save.petrel?.delivered, k);
}

/** Take only the next delivery's shortfall. Keep unrelated bag contents. */
export function deliverToWorks(save: SaveData, layout: BaseLayout): number {
  const delivery = currentDelivery(save);
  if (!delivery || !save.sanctum?.contact || !hasWorks(layout)) return 0;
  return handOver(save, (petrelOf(save).delivered ??= {}), delivery.recipe);
}

export function shortOf(save: SaveData, delivery: PetrelDelivery): MaterialId | null {
  return lacking(save, save.petrel?.delivered, delivery.recipe)[0]?.[0] ?? null;
}

/** Which species each stage leans on (for the panel). */
const SPECIES_NAME: Record<SpeciesId, string> = {
  glowfin: 'glowfin',
  puffcap: 'puffcap',
  ray: 'dapple ray',
  crab: 'tinker crab',
  shrimp: 'lantern shrimp',
  snail: 'cinder snail',
  eel: 'kiln eel',
  horse: 'chime seahorse',
};
export const speciesLabel = (s: SpeciesId): string => SPECIES_NAME[s];

export type PetrelState = 'locked' | 'no-works' | 'needs-key' | 'short' | 'running' | 'done';

export interface PetrelStatus {
  state: PetrelState;
  stage: PetrelStage | null;
  delivery: PetrelDelivery | null;
  /** The unmet key or the missing material, in words. */
  why: string;
  /** Made, and waiting for the base to come home to be fitted. */
  waits?: true;
}

export function petrelStatus(save: SaveData, layout: BaseLayout): PetrelStatus {
  const delivery = currentDelivery(save);
  if (!delivery) return { state: 'done', stage: null, delivery: null, why: 'The Petrel is whole. She waits on the platform for her launch.' };
  const stage = stageOf(delivery);
  const is = (state: PetrelState, why: string): PetrelStatus => ({ state, stage, delivery, why });
  if (!save.sanctum?.contact) return is('locked', 'Only after first contact.');
  if (!hasWorks(layout)) return is('no-works', layout.pieces.some((p) => p.kind === 'works') ? 'The Petrel works needs power (and to be finished).' : 'Build a Petrel works PW-1 at the base.');
  const key = neededKey(save);
  if (key) {
    const note = keyNote(save, stage);
    return is('needs-key', `Needs ${key}.${note ? ` ${note}` : ''}`);
  }
  const find = neededFind(save);
  if (find) return is('needs-key', `Needs ${find.name}: ${find.wants}. ${findHow(save, find)}`);
  if (needsCulture(save, delivery)) return is('short', `The air garden needs an oxygen culture: ${layout.pieces.some((p) => p.kind === 'farm') ? 'grow one' : 'build a Kelp farm and grow one'} at the Kelp farm’s console.`);
  const short = shortOf(save, delivery);
  if (short) {
    const how = (Object.entries(delivery.recipe) as [MaterialId, number][]).filter(([k, n]) => worksValue(save, k) < n).map(([k]) => partHow(k)).find(Boolean);
    return is('short', `Waiting for ${MATERIALS[short].name.toLowerCase()} in storage or at the works.${how ? ` ${how}` : ''}`);
  }
  if (save.trip?.at && (save.petrel?.progress ?? 0) >= READY) return { ...is('running', `The ${delivery.name.toLowerCase()} is ready. It is fitted when the base is home.`), waits: true };
  return is('running', `Making the ${delivery.name.toLowerCase()}.`);
}

// A ship already growing its air garden has a live starter in its loop.
export function needsCulture(save: SaveData, delivery: PetrelDelivery): boolean {
  return delivery.id === 'air' && !save.oxygenCulture && (petrelDone(save) < 2 ||
    (petrelDone(save) === 2 && !save.petrel?.progress));
}

/** P47: she stands on her platform at home, so while the base is away the work stops just short of fitting. */
const READY = 0.995;

/** A delivery was made and fitted; `index` is its place in PETREL_DELIVERIES. */
export type PetrelEvent = { type: 'delivery'; delivery: PetrelDelivery; index: number; works: number };

/** Run the works forward by dt seconds of play. */
export function tickPetrel(save: SaveData, layout: BaseLayout, dt: number): PetrelEvent[] {
  if (!save.sanctum?.contact) return [];
  const delivery = currentDelivery(save);
  if (!delivery || !hasWorks(layout) || neededKey(save) || neededFind(save) || needsCulture(save, delivery) || shortOf(save, delivery)) return [];
  let works = 0, rate = 0;
  for (const p of layout.pieces) {
    if (p.kind !== 'works' || !isDone(p) || !layout.powered.has(p.id)) continue;
    const power = layout.powerRate(p.id);
    if (power > rate) { works = p.id; rate = power; }
  }
  if (!rate) return [];
  const pd = petrelOf(save);
  pd.progress = Math.min(save.trip?.at ? Math.max(READY, pd.progress) : 1, pd.progress + (dt * rate) / deliverySeconds(save, delivery));
  if (pd.progress < 1) return [];
  pd.progress = 0;
  spendStock(save, pd.delivered ?? {}, delivery.recipe);
  delete pd.delivered;
  const index = pd.done;
  pd.done++;
  return [{ type: 'delivery', delivery, index, works }];
}

/** 0..1 across the whole ship (for the art and the panel). */
export function petrelFraction(save: SaveData): number {
  const done = petrelDone(save);
  if (done >= PETREL_DELIVERIES.length) return 1;
  return (done + (save.petrel?.progress ?? 0)) / PETREL_DELIVERIES.length;
}

/** The delivery rewards that change the rules (read by main, the oxygen and the creatures). */
export const petrelScald = (save: SaveData): number => (petrelDone(save) >= 2 ? PETREL_SCALD : 1);
export const petrelAir = (save: SaveData): number => (petrelDone(save) >= 3 ? PETREL_AIR : 0);
export { PETREL_AIR };
export const petrelYield = (save: SaveData): number => (petrelDone(save) >= 4 ? PETREL_YIELD : 1);
