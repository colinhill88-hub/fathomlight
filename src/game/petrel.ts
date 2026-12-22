import { MATERIALS, TRUSTED_BOND } from './state';
import { BaseLayout, isDone } from './base';
import { fineOf, spendFine } from './fine';
import { PETREL_AIR, type CreatureData, type MaterialId, type SaveData, type SpeciesId } from './state';
import { bredPatternHow, choirHow, traitsOf, WILD_PATTERNS } from './traits';

/**
 * The Petrel (planned with Colin, Nov 27, 2026; see "Beyond Earth" in
 * docs/ROADMAP.md). No drawing here, just the rules.
 *
 * After first contact the Choir shows Kestrel its kin under the ice of a far
 * moon. The Petrel is the ship that will carry him there. It is built in five
 * stages on a launch platform at the surface above the base, and every stage
 * is one of the ship's systems, made from what a pair of creatures gives (P27a: refined in the press first):
 * the base's creature care becomes the launch programme.
 *
 * A finished, powered Petrel works PW-1 makes the current stage's parts from
 * base storage, one part at a time (it never takes from the dive bag). A
 * stage only starts once the base has grown the creatures whose biology the
 * system needs (grown, in the tank or the reserve: they lend the works their know-how, they
 * are never used up). When a stage's last part is made it is fitted to the
 * ship at once and pays off with a reward.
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

export interface PetrelStage {
  id: 'frame' | 'shield' | 'air' | 'nav' | 'core';
  /** The ship system, as the panel names it. */
  name: string;
  /** What the works makes for it (plural). */
  part: string;
  /** Parts needed to finish the stage. */
  parts: number;
  /** Materials from base storage for one part. */
  recipe: Partial<Record<MaterialId, number>>;
  /** Creatures the base must have grown before the stage starts. */
  keys: PetrelKey[];
  /** Also needs a Choir-touched creature somewhere in the base (an egg counts). */
  choir?: boolean;
  /** One line on what the system does for the ship. */
  why: string;
  /** What finishing it gives right away (shown in the panel and on the reward card). */
  reward: string;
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
export function partSeconds(save: SaveData, stage: PetrelStage): number {
  return mentorFor(save, stage) ? PART_SECONDS * 0.8 : PART_SECONDS;
}

export const PETREL_STAGES: PetrelStage[] = [
  {
    id: 'frame',
    name: 'Frame and launch platform',
    part: 'girders',
    parts: 3,
    recipe: { plate: 6 },
    keys: [{ species: 'crab' }, { species: 'ray' }],
    why: 'Tinker crabs know old metal and dapple rays know copper: together they show the works how to draw girders that flex instead of crack.',
    reward: 'The platform and the Petrel’s frame rise at the surface, and Kestrel HQ sends a survey grant of 150 SC.',
  },
  {
    id: 'shield',
    name: 'Heat shield and engine bells',
    part: 'heat tiles',
    parts: 3,
    recipe: { plate: 4, ore: 10, brass: 8 },
    keys: [{ species: 'eel' }, { species: 'snail' }],
    why: 'Kiln eels and cinder snails live beside the vents without burning. Their brass and cooled vent ore make tiles that shrug off fire.',
    reward: 'Spare heat tiles line Kestrel’s suit: vent heat scalds 40% less.',
  },
  {
    id: 'air',
    name: 'Life support',
    part: 'air cartridges',
    parts: 3,
    recipe: { weave: 4, resin: 4 },
    keys: [{ species: 'puffcap' }, { species: 'shrimp' }],
    why: 'Puffcap threads and lantern-shrimp moss make a living air garden: a sealed loop that keeps breathing on its own.',
    reward: 'A spare air cartridge fits Kestrel’s pack: +20 seconds of air on every dive.',
  },
  {
    id: 'nav',
    name: 'Navigation and viewports',
    part: 'lenses',
    parts: 3,
    recipe: { glass: 4, copper: 5 },
    keys: [{ species: 'glowfin', count: 3, patterns: 3 }],
    why: 'Glowfins steer by light. Three glowfins with three different patterns teach the works to grind lenses that read the stars.',
    reward: 'The spare lenses focus the tank lamps: every creature makes 10% more.',
  },
  {
    id: 'core',
    name: 'The Choir core',
    part: 'core rings',
    parts: 2,
    recipe: { bloom: 10, glass: 3, weave: 3 },
    keys: [{ species: 'horse' }],
    choir: true,
    why: 'Chime seahorses hum the Choir’s pitch, and a Choir-touched creature carries its light. The core is grown, not built: it sings the ship awake.',
    reward: 'The Petrel is whole. She waits on the platform for her launch.',
  },
];

/** Seconds of work per part at full power (the materials are usually what holds a stage up). */
export const PART_SECONDS = 75;
/** Stage rewards, as numbers. */
export const PETREL_GRANT_SC = 150;
export const PETREL_SCALD = 0.6;
export const PETREL_YIELD = 1.1;

export interface PetrelData {
  /** Handed in for this part, independent of the shared storage limit. */
  delivered?: Partial<Record<MaterialId, number>>;
  /** Stages finished, 0..5. */
  done: number;
  /** Parts made toward the current stage. */
  parts: number;
  /** 0..1 progress on the part being made. */
  progress: number;
  /** 2 once its parts are counted in the rebalanced stages (Dec 2, 2026). */
  v?: number;
}

/**
 * Rebalanced (Colin, Dec 2, 2026: less building time). Each stage takes 2 or 3 parts instead of 8 to 12, each part a
 * bigger batch, and the whole ship takes about 17 minutes of works time instead of 65.
 * P27a (Dec 21, 2026): each part is made from the press's parts, and what no recipe refines, instead of raw materials.
 * The old part counts, to carry a save's progress into the new ones (petrelData.v).
 */
const OLD_PARTS = [12, 12, 10, 10, 8];
/** Carry a save made under the old part counts over: the same fraction of the stage, rounded down. */
export function fitPetrelParts(save: SaveData): void {
  const pd = save.petrel;
  if (!pd || pd.v === 2) return;
  const stage = PETREL_STAGES[pd.done];
  if (stage && pd.parts > 0) pd.parts = Math.min(stage.parts - 1, Math.floor((pd.parts / (OLD_PARTS[pd.done] ?? stage.parts)) * stage.parts));
  pd.v = 2;
}

/** The ship's progress, created on first use (old saves have none). */
export function petrelOf(save: SaveData): PetrelData {
  if (!save.petrel) save.petrel = { done: 0, parts: 0, progress: 0, v: 2 };
  return save.petrel;
}

/** Stages finished (0 when there is no ship yet), without creating anything. */
export function petrelDone(save: SaveData): number {
  return Math.max(0, Math.min(PETREL_STAGES.length, save.petrel?.done ?? 0));
}

export function petrelComplete(save: SaveData): boolean {
  return petrelDone(save) >= PETREL_STAGES.length;
}

/** The stage being worked on, or null once the ship is whole. */
export function currentStage(save: SaveData): PetrelStage | null {
  return PETREL_STAGES[petrelDone(save)] ?? null;
}

/** Is a finished, powered Petrel works on the site? */
export function hasWorks(layout: BaseLayout): boolean {
  return layout.pieces.some((p) => p.kind === 'works' && isDone(p) && layout.powered.has(p.id));
}

/** Everyone living at the base: in the tank or resting in the reserve (P26b: the tank has limited room). */
const kept = (save: SaveData) => [...save.creatures, ...(save.reserve ?? [])];

/** One unmet key, in words, or null when the stage's creatures are all there. */
export function missingKey(save: SaveData, stage: PetrelStage): string | null {
  for (const k of stage.keys) {
    const grown = kept(save).filter((c) => c.species === k.species && c.stage === 'grown');
    const need = k.count ?? 1;
    if (grown.length < need) return `${need > 1 ? `${need} grown` : 'a grown'} ${SPECIES_NAME[k.species]}${need > 1 ? 's' : ''} at the base`;
    if (k.patterns) {
      const pats = new Set(grown.map((c) => traitsOf(c).pattern));
      if (pats.size < k.patterns) return `${SPECIES_NAME[k.species]}s showing ${k.patterns} different glow patterns (you have ${pats.size})`;
    }
  }
  if (stage.choir && !kept(save).some((c) => traitsOf(c).choir)) return 'a Choir-touched creature in the base (an egg counts)';
  return null;
}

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
    const pats = new Set(kept(save).filter((c) => c.species === k.species && c.stage === 'grown').map((c) => traitsOf(c).pattern));
    if (pats.size < (k.patterns ?? 0)) return patternHow(k.species, short);
  }
  // (P13b) A stage that wants a Choir-touched creature says where one comes from.
  if (stage.choir && !kept(save).some((c) => traitsOf(c).choir)) return choirHow(short);
  return null;
}

/**
 * A word ahead of time (P13): before the stage that needs it, say that the ship will want a pattern the wild never
 * shows. Null once one is grown or the stage is near, so it never nags.
 */
export function stageForeshadow(save: SaveData): string | null {
  const next = PETREL_STAGES.find((s) => bredPatternKey(s));
  const k = next && bredPatternKey(next);
  if (!next || !k || petrelDone(save) > PETREL_STAGES.indexOf(next)) return null;
  const seen = save.creatures.some((c) => c.species === k.species && c.stage === 'grown' && traitsOf(c).pattern >= WILD_PATTERNS);
  return seen ? null : `The ship's ${next.name.toLowerCase()} will want ${k.species === 'glowfin' ? 'a glowfin pattern' : 'a pattern'} the wild never shows. ${patternHow(k.species, true)}`;
}

/** A later stage, in one line, with the way to a bred-only pattern when it asks for one (for the panel). */
export function stageNeeds(stage: PetrelStage): string {
  const parts = stage.keys.map((k) => {
    const n = k.count ?? 1;
    return `${n > 1 ? `${n} ` : ''}${SPECIES_NAME[k.species]}${n > 1 ? 's' : ''}${k.patterns ? ` showing ${k.patterns} patterns` : ''}`;
  });
  if (stage.choir) parts.push('a Choir-touched creature');
  const k = bredPatternKey(stage);
  return `${parts.join(', ')}.${k ? ` ${patternHow(k.species, true)}` : ''}${stage.choir ? ` ${choirHow(true)}` : ''}`;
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
    const grown = kept(save).filter((c) => c.species === k.species && c.stage === 'grown');
    if (grown.length < (k.count ?? 1)) return k.species;
    if (k.patterns && new Set(grown.map((c) => traitsOf(c).pattern)).size < k.patterns) return k.species;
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
  if (save.dormant?.[sp]) return `A dormant ${name} waits in storage; wake it at the Revival pool.`;
  if ([...save.creatures, ...save.nursery].some((c) => is(c, ['egg', 'young']))) return `A young ${name} is still growing; only grown animals count.`;
  return null;
}

/** Shared storage plus supplies set aside for the current part. */
export function worksStock(save: SaveData, k: MaterialId): number {
  return (save.stored[k] ?? 0) + (save.petrel?.delivered?.[k] ?? 0);
}

/** What that stock is worth to the works: a fine piece counts as two. */
export function worksValue(save: SaveData, k: MaterialId): number {
  const stock = worksStock(save, k);
  return stock + Math.min(fineOf(save, k), stock);
}

/** Take only this part's shortfall. Keep unrelated bag contents. */
export function deliverToWorks(save: SaveData, layout: BaseLayout): number {
  const stage = currentStage(save);
  if (!stage || !save.sanctum?.contact || !hasWorks(layout)) return 0;
  let moved = 0;
  for (const [k, n] of Object.entries(stage.recipe) as [MaterialId, number][]) {
    const count = Math.min(save.bag[k] ?? 0, n - worksValue(save, k));
    if (count <= 0) continue;
    const tray = petrelOf(save).delivered ??= {};
    tray[k] = (tray[k] ?? 0) + count;
    save.bag[k] -= count;
    moved += count;
  }
  return moved;
}

export function shortOf(save: SaveData, stage: PetrelStage): MaterialId | null {
  for (const [k, n] of Object.entries(stage.recipe) as [MaterialId, number][]) if (worksValue(save, k) < n) return k;
  return null;
}

/** Spend one part's materials: fine pieces first (two for one), from what was delivered, then from storage. */
function spendPart(save: SaveData, stage: PetrelStage): void {
  const pd = petrelOf(save);
  const tray = pd.delivered ?? {};
  for (const [k, n] of Object.entries(stage.recipe) as [MaterialId, number][]) {
    const stock = worksStock(save, k);
    const fine = Math.min(fineOf(save, k), stock);
    let used = Math.min(fine, Math.floor(n / 2));
    // An odd one out is an ordinary piece, unless only fine ones are left.
    if (n - used * 2 > stock - fine) used = Math.min(fine, used + 1);
    const items = used + Math.max(0, n - used * 2);
    spendFine(save, k, used);
    const fromTray = Math.min(tray[k] ?? 0, items);
    tray[k] = (tray[k] ?? 0) - fromTray;
    save.stored[k] = (save.stored[k] ?? 0) - (items - fromTray);
  }
  // Anything delivered and not needed goes to storage (a fine piece did for two, or an older recipe asked for it).
  for (const [k, n] of Object.entries(tray) as [MaterialId, number][]) save.stored[k] = (save.stored[k] ?? 0) + n;
  delete pd.delivered;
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
  /** The unmet key or the missing material, in words. */
  why: string;
}

export function petrelStatus(save: SaveData, layout: BaseLayout): PetrelStatus {
  const stage = currentStage(save);
  if (!stage) return { state: 'done', stage: null, why: 'The Petrel is whole. She waits on the platform for her launch.' };
  if (!save.sanctum?.contact) return { state: 'locked', stage, why: 'Only after first contact.' };
  if (!hasWorks(layout)) return { state: 'no-works', stage, why: layout.pieces.some((p) => p.kind === 'works') ? 'The Petrel works needs power (and to be finished).' : 'Build a Petrel works PW-1 at the base.' };
  const key = missingKey(save, stage);
  if (key) {
    const note = keyNote(save, stage);
    return { state: 'needs-key', stage, why: `Needs ${key}.${note ? ` ${note}` : ''}` };
  }
  if (needsCulture(save, stage)) return { state: 'short', stage, why: 'Grow and harvest an oxygen culture at the Kelp farm console for life support.' };
  const short = shortOf(save, stage);
  if (short) {
    const how = (Object.entries(stage.recipe) as [MaterialId, number][]).filter(([k, n]) => worksValue(save, k) < n).map(([k]) => partHow(k)).find(Boolean);
    return { state: 'short', stage, why: `Waiting for ${MATERIALS[short].name.toLowerCase()} in storage or at the works.${how ? ` ${how}` : ''}` };
  }
  return { state: 'running', stage, why: `Making ${stage.part}.` };
}

// A ship already assembling cartridges has a live starter in its loop.
export function needsCulture(save: SaveData, stage: PetrelStage): boolean {
  return stage.id === 'air' && !save.oxygenCulture && (petrelDone(save) < 2 ||
    (petrelDone(save) === 2 && !save.petrel?.parts && !save.petrel?.progress));
}

export type PetrelEvent = { type: 'part'; stage: PetrelStage; parts: number; works: number } | { type: 'stage'; stage: PetrelStage; index: number };

/** Run the works forward by dt seconds of play. */
export function tickPetrel(save: SaveData, layout: BaseLayout, dt: number): PetrelEvent[] {
  const out: PetrelEvent[] = [];
  if (!save.sanctum?.contact) return out;
  const stage = currentStage(save);
  if (!stage || !hasWorks(layout) || missingKey(save, stage) || needsCulture(save, stage) || shortOf(save, stage)) return out;
  let works = 0, rate = 0;
  for (const p of layout.pieces) {
    if (p.kind !== 'works' || !isDone(p) || !layout.powered.has(p.id)) continue;
    const power = layout.powerRate(p.id);
    if (power > rate) { works = p.id; rate = power; }
  }
  if (!rate) return out;
  const pd = petrelOf(save);
  pd.progress = Math.min(1, pd.progress + (dt * rate) / partSeconds(save, stage));
  if (pd.progress < 1) return out;
  pd.progress = 0;
  spendPart(save, stage);
  pd.parts++;
  out.push({ type: 'part', stage, parts: pd.parts, works });
  if (pd.parts >= stage.parts) {
    const index = pd.done;
    pd.done++;
    pd.parts = 0;
    if (stage.id === 'frame') save.credits = Math.max(0, Math.floor(save.credits ?? 0)) + PETREL_GRANT_SC;
    out.push({ type: 'stage', stage, index });
  }
  return out;
}

/** 0..1 across the whole ship (for the art and the panel). */
export function petrelFraction(save: SaveData): number {
  const done = petrelDone(save);
  const stage = PETREL_STAGES[done];
  if (!stage) return 1;
  const pd = save.petrel;
  return (done + ((pd?.parts ?? 0) + (pd?.progress ?? 0)) / stage.parts) / PETREL_STAGES.length;
}

/** The stage rewards that change the rules (read by main, the oxygen and the creatures). */
export const petrelScald = (save: SaveData): number => (petrelDone(save) >= 2 ? PETREL_SCALD : 1);
export const petrelAir = (save: SaveData): number => (petrelDone(save) >= 3 ? PETREL_AIR : 0);
export { PETREL_AIR };
export const petrelYield = (save: SaveData): number => (petrelDone(save) >= 4 ? PETREL_YIELD : 1);
