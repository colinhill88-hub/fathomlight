import { mulberry32 } from '../rng';
import { allKept, creatureName, SPECIES, SPECIES_ORDER } from './creatures';
import type { BookEntry, CreatureData, CreatureRequest, DecorId, SaveData, SpeciesId } from './state';
import { COLOURS, PATTERNS, RARE_COLOUR, SHAPES, traitsOf, WILD_PATTERNS, type Traits } from './traits';

/**
 * Phases 20 and 21: the collection book, its rewards, tank decorations,
 * Linnea's creature requests and restocking the reef. No drawing here, just
 * the rules (Node-tested in scripts/test-creature-care.mjs).
 *
 * The book has a page per species: a grid of its 4 colours × 3 glow patterns
 * (12 kinds). A kind is filled in once a creature of it has been raised:
 * hatched, or kept from the wild. Radiant shows as a gold frame on the cell.
 * Each completed row (every colour of one pattern) gives a tank decoration;
 * a completed page gives a rare egg (Colin, Nov 22, 2026: rare eggs and
 * decorations). The fourth colour only ever comes from breeding, so every
 * row asks for some breeding.
 */

export const COLOURS_PER_SPECIES = 4;
export const PATTERNS_PER_SPECIES = 3;

export function kindKey(species: SpeciesId, colour: number, pattern: number): string {
  return `${species}:${colour}:${pattern}`;
}

/** The book, created (and filled from the creatures already kept) on first use. */
export function book(save: SaveData): Record<string, BookEntry> {
  if (!save.book) {
    save.book = {};
    // Older saves: everything already kept is in the book from the start, with no fanfare.
    for (const c of allKept(save)) if (c.stage !== 'egg') record(save, c);
  }
  if (!save.bookForms) {
    // Phase 22: the rare forms row, filled from what is already kept (quietly).
    save.bookForms = {};
    for (const c of allKept(save)) if (c.stage !== 'egg') recordForms(save, c);
  }
  return save.book;
}

// ---- Phase 22: the rare forms row of each page ----
/** Rare forms a species can show, in book order. */
export type FormId = 'tiny' | 'giant' | 'shape1' | 'shape2' | 'heirloom' | 'choir';
export const FORMS: FormId[] = ['tiny', 'giant', 'shape1', 'shape2', 'heirloom', 'choir'];
/** The forms whose completion gives the row's reward (heirloom and Choir-touched are the long goals). */
export const FORM_ROW: FormId[] = ['tiny', 'giant', 'shape1', 'shape2'];

export function formsOf(t: Traits): FormId[] {
  const out: FormId[] = [];
  if (t.size === 'tiny') out.push('tiny');
  if (t.size === 'giant') out.push('giant');
  if (t.shape === 1) out.push('shape1');
  if (t.shape === 2) out.push('shape2');
  if (t.heirloom) out.push('heirloom');
  if (t.choir) out.push('choir');
  return out;
}

export function formName(species: SpeciesId, f: FormId): string {
  return f === 'tiny' ? 'Tiny' : f === 'giant' ? 'Giant' : f === 'shape1' ? SHAPES[species][1].replace(/^./, (m) => m.toUpperCase())
    : f === 'shape2' ? SHAPES[species][2].replace(/^./, (m) => m.toUpperCase()) : f === 'heirloom' ? 'Heirloom line' : 'Choir-touched';
}

/** How rare each form is, for the book's labels. */
export function formTier(f: FormId): 'uncommon' | 'rare' | 'legendary' {
  return f === 'heirloom' || f === 'choir' ? 'legendary' : f === 'shape2' ? 'rare' : 'uncommon';
}

const sourceOf = (c: CreatureData): BookEntry['src'] => (c.friend ? 'friend' : (traitsOf(c).gen ?? 1) >= 2 ? 'bred' : 'wild');

/** "First bred (generation 3)": how a page of the book was filled. */
export function sourceText(e: BookEntry): string {
  return e.src === 'bred' ? `First bred (generation ${e.gen})` : e.src === 'friend' ? 'First hatched from a friend’s bottle' : 'First kept from the wild';
}

/** Record the forms a raised creature shows. Returns the forms that are new to the book. */
export function recordForms(save: SaveData, c: CreatureData): FormId[] {
  const f = (save.bookForms ??= {});
  const t = traitsOf(c);
  const fresh: FormId[] = [];
  for (const id of formsOf(t)) {
    const k = `${c.species}:${id}`;
    if (f[k]) continue;
    f[k] = { src: sourceOf(c), gen: t.gen ?? 1, t: Math.round(save.playSeconds) };
    fresh.push(id);
  }
  return fresh;
}

/** One species' rare forms: which are in the book. */
export function formsPage(save: SaveData, species: SpeciesId): { form: FormId; entry: BookEntry | null }[] {
  book(save);
  return FORMS.map((form) => ({ form, entry: save.bookForms?.[`${species}:${form}`] ?? null }));
}

/** What raising this creature adds to the book (computed before it is recorded). */
export interface KindNews {
  /** A kind (colour × pattern) not in the book yet. */
  newKind: boolean;
  /** The first of this colour for its species. */
  newColour: boolean;
  /** The first of this glow pattern for its species. */
  newPattern: boolean;
  /** The first radiant one of this kind. */
  newRadiant: boolean;
  radiant: boolean;
  /** The rare colour or the bred-only third pattern. */
  rare: boolean;
  /** Phase 22: forms (tiny, giant, a shape, heirloom, Choir-touched) new to the book. */
  newForms: FormId[];
  /** Phase 22: an heirloom, or Choir-touched (the rarest tier). */
  legendary: boolean;
}

export function kindNews(save: SaveData, c: { species: SpeciesId; id: number; traits?: Traits }): KindNews {
  const b = book(save);
  const t = traitsOf(c);
  const keys = Object.keys(b).filter((k) => k.startsWith(`${c.species}:`));
  const has = (pred: (col: number, pat: number) => boolean) =>
    keys.some((k) => {
      const [, col, pat] = k.split(':').map(Number);
      return pred(col, pat);
    });
  const entry = b[kindKey(c.species, t.colour, t.pattern)];
  return {
    newKind: !entry,
    newColour: !has((col) => col === t.colour),
    newPattern: !has((_, pat) => pat === t.pattern),
    newRadiant: !!t.radiant && !entry?.radiant,
    radiant: !!t.radiant,
    rare: t.colour === RARE_COLOUR || t.pattern >= WILD_PATTERNS || t.shape === 2,
    newForms: formsOf(t).filter((f) => !save.bookForms?.[`${c.species}:${f}`]),
    legendary: !!t.heirloom || !!t.choir,
  };
}

/**
 * How big the hatching moment is (Colin: scaled by rarity). Every egg gets a short
 * reveal ('reveal'); a first-ever colour or pattern, or a radiant baby, gets a reward
 * card: 'notable', or 'major' when it is also rare (the rare colour, the third pattern)
 * or the first radiant of its kind.
 */
export function hatchTier(n: KindNews): 'reveal' | 'notable' | 'major' {
  // Phase 22: a first rare shape, a first heirloom or the Choir's light is major; any heirloom or
  // Choir-touched baby, or a first tiny, giant or uncommon shape, is notable at least.
  const newRare = n.newForms.some((f) => f === 'shape2' || f === 'heirloom' || f === 'choir');
  if (n.newRadiant || ((n.newColour || n.newPattern) && n.rare) || newRare) return 'major';
  if (n.newColour || n.newPattern || n.radiant || n.legendary || n.newForms.length) return 'notable';
  return 'reveal';
}

/** Put a raised creature in the book. Returns its news (all false when nothing changed). */
export function record(save: SaveData, c: CreatureData): KindNews {
  const b = (save.book ??= {});
  const n = kindNews(save, c);
  const t = traitsOf(c);
  const k = kindKey(c.species, t.colour, t.pattern);
  if (!b[k]) b[k] = { src: sourceOf(c), gen: t.gen ?? 1, t: Math.round(save.playSeconds), ...(t.radiant ? { radiant: true } : {}) };
  else if (t.radiant) b[k].radiant = true;
  recordForms(save, c);
  return n;
}

/** Record every kept creature that has hatched (a cheap sweep each second): returns the newly recorded ones. */
export function sweepBook(save: SaveData): CreatureData[] {
  const out: CreatureData[] = [];
  const b = book(save);
  for (const c of allKept(save)) {
    if (c.stage === 'egg') continue;
    const t = traitsOf(c);
    const e = b[kindKey(c.species, t.colour, t.pattern)];
    if (e && (!t.radiant || e.radiant) && formsOf(t).every((f) => save.bookForms?.[`${c.species}:${f}`])) continue;
    record(save, c);
    out.push(c);
  }
  return out;
}

/** One species' page: which cells are filled, and which rows. */
export function pageOf(save: SaveData, species: SpeciesId): { cells: (BookEntry | null)[][]; rows: boolean[]; filled: number; complete: boolean; radiant: number } {
  const b = book(save);
  const cells = [...Array(PATTERNS_PER_SPECIES)].map((_, p) => [...Array(COLOURS_PER_SPECIES)].map((_, c) => b[kindKey(species, c, p)] ?? null));
  const rows = cells.map((r) => r.every(Boolean));
  const filled = cells.flat().filter(Boolean).length;
  const radiant = cells.flat().filter((e) => e?.radiant).length;
  return { cells, rows, filled, complete: filled === COLOURS_PER_SPECIES * PATTERNS_PER_SPECIES, radiant };
}

/** Species Kestrel has scanned or kept: the ones a rare egg can be of. */
export function discoveredSpecies(save: SaveData): SpeciesId[] {
  return SPECIES_ORDER.filter((sp) =>
    save.scans.includes(SPECIES[sp].scan)
    || Object.keys(save.book ?? {}).some((k) => k.startsWith(`${sp}:`)),
  );
}

// ---- Decorations ----
export const DECOR: Record<DecorId, { name: string; line: string }> = {
  arch: { name: 'Stone arch', line: 'A weathered arch of reef stone to swim through.' },
  amphora: { name: 'Old amphora', line: 'A clay jar from an ancient wreck, crusted with tiny shells.' },
  helmet: { name: 'Brass dive helmet', line: 'An old diver’s helmet; small creatures love its portholes.' },
  chest: { name: 'Sea chest', line: 'A barnacled chest whose lid lifts with a puff of bubbles.' },
  driftwood: { name: 'Driftwood branch', line: 'A silvered branch, smooth from years at sea.' },
  clam: { name: 'Giant clam shell', line: 'An empty clam shell, pearly inside.' },
  lantern: { name: 'Ship’s lantern', line: 'A ship’s lantern that glows a soft warm amber.' },
  wheel: { name: 'Ship’s wheel', line: 'A wooden wheel from a lost ship, half sunk in the sand.' },
  anchor: { name: 'Sunken anchor', line: 'A heavy iron fluke anchor draped in barnacles and weed.' },
  coralarch: { name: 'Coral archway', line: 'A natural arch of rosy terracotta reef coral.' },
  astrolabe: { name: 'Brass astrolabe', line: 'A surveyor’s old brass rings, still gleaming in the sand.' },
  floats: { name: 'Glass float cluster', line: 'Hand-blown sea-green fisherman’s floats tied in hemp netting.' },
  bell: { name: 'Ship’s bell', line: 'A tarnished bronze ship’s bell tilted into the pebbles.' },
  belljar: { name: 'Lumen bell jar', line: 'A brass-capped glass jar holding a warm glowing moss sprig.' },
  cairn: { name: 'Pebble cairn', line: 'A balanced stack of smooth river stones for curious swimmers.' },
  kelplantern: { name: 'Kelp lantern', line: 'A woven brass cage lantern casting warm golden light across the sand.' },
};
export const DECOR_ORDER: DecorId[] = [
  'arch', 'clam', 'amphora', 'driftwood', 'helmet', 'lantern', 'chest', 'wheel',
  'anchor', 'coralarch', 'astrolabe', 'floats', 'bell', 'belljar', 'cairn', 'kelplantern',
];

export function addDecor(save: SaveData, d: DecorId, n = 1): void {
  (save.decor ??= {})[d] = (save.decor[d] ?? 0) + n;
}

/** Place a decoration from storage into a tank. Null when done, or why not. */
export function placeDecor(save: SaveData, tankId: number, d: DecorId, slots: number): string | null {
  if ((save.decor?.[d] ?? 0) <= 0) return 'You have none of those to place';
  const td = save.tankData[String(tankId)];
  if (!td) return 'No such tank';
  const list = (td.decor ??= []);
  if (list.length >= slots) return `This tank has room for ${slots} decorations`;
  save.decor![d]! -= 1;
  list.push(d);
  return null;
}
/** Take a decoration back out of a tank, into storage. */
export function removeDecor(save: SaveData, tankId: number, index: number): boolean {
  const list = save.tankData[String(tankId)]?.decor;
  if (!list || !list[index]) return false;
  addDecor(save, list[index]);
  list.splice(index, 1);
  return true;
}

// ---- Rewards (rows, pages and requests) ----
/**
 * A rare egg (a reward or one of Linnea's orders). Since the unified Grand Sanctuary tank
 * (Colin, Dec 2, 2026), it goes straight into the base's tank and hatches there like a laid egg;
 * only a base with no tank yet keeps it waiting (settleGifts moves it in once one is built).
 */
export function giftEgg(save: SaveData, species: SpeciesId, t: { colour: number; pattern: number; radiant?: boolean }): CreatureData {
  const egg: CreatureData = {
    id: save.nextCreatureId++,
    species,
    tank: -1,
    stage: 'egg',
    growth: 0,
    fed: 0.8,
    comfort: 0.5,
    make: 0,
    traits: { colour: t.colour, pattern: t.pattern, radiant: t.radiant || undefined, gen: 2 },
  };
  const tank = firstTank(save);
  if (tank !== null) {
    egg.tank = tank;
    egg.from = tank;
    save.creatures.push(egg);
  } else (save.gifts ??= []).push(egg);
  return egg;
}

/** The base's first finished creature tank (the Grand Sanctuary tank), or null if none is built yet. */
function firstTank(save: SaveData): number | null {
  const t = save.pieces.find((p) => (p.kind === 'gtank' || p.kind === 'tank') && (p.progress === undefined || p.progress >= 1));
  return t ? t.id : null;
}

/** Eggs still waiting from before (or from before a tank was built) go into the tank. Returns how many moved. */
export function settleGifts(save: SaveData): number {
  if (!save.gifts?.length) return 0;
  const tank = firstTank(save);
  if (tank === null) return 0;
  const n = save.gifts.length;
  for (const egg of save.gifts) {
    egg.tank = tank;
    egg.from ??= tank;
    save.creatures.push(egg);
  }
  save.gifts = [];
  return n;
}

export type Reward = CreatureRequest['reward'];

/** Apply a reward. Returns a short line for the reward card. */
export function giveReward(save: SaveData, r: Reward): string {
  if (r.kind === 'decor') {
    addDecor(save, r.decor);
    return `${DECOR[r.decor].name}: place it at a Habitat console`;
  }
  if (r.kind === 'display') {
    if (!save.blueprints.includes('display')) save.blueprints.push('display');
    return 'Display aquarium plans: the Workshop can build a display refit for a Grand tank';
  }
  giftEgg(save, r.species, r);
  return `A rare ${SPECIES[r.species].name.toLowerCase()} egg (${kindName(r.species, r.colour, r.pattern, r.radiant)}) is laid in the tank`;
}

export interface BookReward {
  id: string;
  title: string;
  line: string;
  page: boolean;
}

/** Give the reward for every newly completed row and page (once each). */
export function claimBookRewards(save: SaveData): BookReward[] {
  const out: BookReward[] = [];
  const claimed = (save.bookClaimed ??= []);
  for (const sp of SPECIES_ORDER) {
    const pg = pageOf(save, sp);
    pg.rows.forEach((done, p) => {
      const id = `row:${sp}:${p}`;
      if (!done || claimed.includes(id)) return;
      claimed.push(id);
      const d = DECOR_ORDER[claimed.filter((x) => x.startsWith('row:')).length % DECOR_ORDER.length];
      const line = giveReward(save, { kind: 'decor', decor: d });
      out.push({ id, title: `${SPECIES[sp].name}: every ${PATTERNS[sp][p]} colour`, line, page: false });
    });
    // Phase 22: every size and shape of a species (tiny, giant, both shapes) gives a decoration too.
    const fid = `forms:${sp}`;
    if (!claimed.includes(fid) && FORM_ROW.every((f) => save.bookForms?.[`${sp}:${f}`])) {
      claimed.push(fid);
      const d = DECOR_ORDER[claimed.filter((x) => x.startsWith('row:') || x.startsWith('forms:')).length % DECOR_ORDER.length];
      const line = giveReward(save, { kind: 'decor', decor: d });
      out.push({ id: fid, title: `${SPECIES[sp].name}: every size and shape`, line, page: false });
    }
    const id = `page:${sp}`;
    if (pg.complete && !claimed.includes(id)) {
      claimed.push(id);
      const line = giveReward(save, { kind: 'egg', species: sp, colour: RARE_COLOUR, pattern: 2, radiant: true });
      out.push({ id, title: `${SPECIES[sp].name} page complete`, line, page: true });
    }
  }
  return out;
}

/** "Moss ray, ring glow" style name of a kind. */
export function kindName(species: SpeciesId, colour?: number, pattern?: number, radiant?: boolean): string {
  const bits = [radiant ? 'radiant' : '', colour !== undefined ? COLOURS[species][colour].toLowerCase() : '', SPECIES[species].name.toLowerCase()].filter(Boolean).join(' ');
  return pattern !== undefined ? `${bits}, ${PATTERNS[species][pattern]}` : bits;
}

// ---- Phase 21: Linnea's creature requests ----
/** How many requests she has open at once. They have no time limit (Colin). */
export const REQUESTS_OPEN = 2;
/** The request whose reward is the display aquarium plans (her third). */
export const DISPLAY_REQUEST = 3;

/** Requests open once something has been bred (she has heard about the Hatchery). */
export function requestsOpen(save: SaveData): boolean {
  return Object.values(book(save)).some((e) => e.src === 'bred') || allKept(save).some((c) => (traitsOf(c).gen ?? 1) >= 2);
}

/** Species she might ask about: ones you keep (or have raised). */
function knownSpecies(save: SaveData): SpeciesId[] {
  const b = book(save);
  return SPECIES_ORDER.filter((sp) => Object.keys(b).some((k) => k.startsWith(`${sp}:`)));
}

/** Make her next request (deterministic for a save, so a reload doesn't reshuffle it). */
export function makeRequest(save: SaveData): CreatureRequest | null {
  const reqs = (save.requests ??= { active: [], done: 0, nextId: 1 });
  const known = knownSpecies(save);
  if (!known.length) return null;
  const n = reqs.done + reqs.active.length;
  const r = mulberry32(reqs.nextId * 7919 + n * 104729 + 11);
  const b = book(save);
  const taken = new Set(reqs.active.map((q) => `${q.species}:${q.colour}:${q.pattern}`));
  // Prefer a kind the book is missing (a real goal); the first two ask for something gentle.
  const options: { species: SpeciesId; colour: number; pattern: number }[] = [];
  for (const sp of known)
    for (let p = 0; p < PATTERNS_PER_SPECIES; p++)
      for (let c = 0; c < COLOURS_PER_SPECIES; c++) {
        if (b[kindKey(sp, c, p)] || taken.has(`${sp}:${c}:${p}`)) continue;
        const hard = (c === RARE_COLOUR ? 1 : 0) + (p >= WILD_PATTERNS ? 1 : 0);
        if (n < 2 && hard > 1) continue;
        options.push({ species: sp, colour: c, pattern: p });
      }
  const radiantAsk = n >= 4 && r() < 0.35;
  let pick: { species: SpeciesId; colour?: number; pattern?: number; radiant?: boolean };
  if (options.length && !radiantAsk) pick = options[Math.floor(r() * options.length)];
  else {
    // Everything collected (or a radiant ask): a radiant one of a species you know.
    const sp = known[Math.floor(r() * known.length)];
    pick = { species: sp, pattern: Math.floor(r() * PATTERNS_PER_SPECIES), radiant: true };
  }
  const number = n + 1;
  let reward: Reward;
  if (number === DISPLAY_REQUEST && !save.blueprints.includes('display')) reward = { kind: 'display' };
  else if (number % 2 === 0) {
    const sp = known[Math.floor(r() * known.length)];
    const rare = r() < 0.5;
    reward = { kind: 'egg', species: sp, colour: rare ? RARE_COLOUR : Math.floor(r() * 3), pattern: rare ? Math.floor(r() * 2) : 2, radiant: number >= 6 && r() < 0.5 ? true : undefined };
  } else reward = { kind: 'decor', decor: DECOR_ORDER[(number * 3) % DECOR_ORDER.length] };
  const req: CreatureRequest = { id: reqs.nextId++, ...pick, reward };
  reqs.active.push(req);
  return req;
}

/** Top up her open requests. Returns the new ones (she mentions them when Kestrel talks to her). */
export function topUpRequests(save: SaveData): CreatureRequest[] {
  if (!requestsOpen(save)) return [];
  const reqs = (save.requests ??= { active: [], done: 0, nextId: 1 });
  const out: CreatureRequest[] = [];
  while (reqs.active.length < REQUESTS_OPEN) {
    const q = makeRequest(save);
    if (!q) break;
    out.push(q);
  }
  return out;
}

export function matchesRequest(q: CreatureRequest, species: SpeciesId, t: Traits): boolean {
  return species === q.species && (q.colour === undefined || t.colour === q.colour) && (q.pattern === undefined || t.pattern === q.pattern) && (!q.radiant || !!t.radiant);
}

/** What she asks for, in her words. */
export function requestText(q: CreatureRequest): string {
  return kindName(q.species, q.colour, q.pattern, q.radiant);
}
export function rewardText(r: Reward): string {
  if (r.kind === 'decor') return DECOR[r.decor].name.toLowerCase();
  if (r.kind === 'display') return 'plans for a display aquarium';
  return `a rare ${SPECIES[r.species].name.toLowerCase()} egg`;
}

/**
 * Show her a creature carried in the jar or satchel (the creature stays yours). The first
 * open request it matches is fulfilled and its reward given. Null if none match.
 */
export function showToLinnea(save: SaveData): { req: CreatureRequest; who: string; line: string } | null {
  const reqs = save.requests;
  if (!reqs?.active.length) return null;
  for (const j of [save.jar, save.jar2]) {
    if (!j || j.stage === 'egg') continue;
    const t = j.keep ? traitsOf(j.keep) : j.traits;
    if (!t) continue;
    const q = reqs.active.find((x) => matchesRequest(x, j.species, t));
    if (!q) continue;
    reqs.active = reqs.active.filter((x) => x.id !== q.id);
    reqs.done++;
    const line = giveReward(save, q.reward);
    return { req: q, who: j.keep ? `${creatureName(j.keep)} the ${SPECIES[j.species].name.toLowerCase()}` : `the ${SPECIES[j.species].name.toLowerCase()}`, line };
  }
  return null;
}

// ---- Phase 21: restocking the reef ----
/** Up to this many bred looks per species turn up in the wild. */
export const RESTOCK_KEEP = 4;

/** A bred creature let go: its looks turn up in the wild from now on. True if this is new. */
export function restock(save: SaveData, species: SpeciesId, t: Traits | undefined): boolean {
  if (!t || (t.gen ?? 1) < 2) return false;
  const list = ((save.restocked ??= {})[species] ??= []);
  if (list.some((x) => x.colour === t.colour && x.pattern === t.pattern && !!x.radiant === !!t.radiant && x.size === t.size && (x.shape ?? 0) === (t.shape ?? 0))) return false;
  // Phase 22: its size and shape go too (the uncommon shape only: the rare shape, heirlooms and the Choir's light stay bred).
  const look: Traits = { colour: t.colour, pattern: t.pattern, gen: 1 };
  if (t.radiant) look.radiant = true;
  if (t.size) look.size = t.size;
  if (t.shape === 1) look.shape = 1;
  list.push(look);
  if (list.length > RESTOCK_KEEP) list.shift();
  return true;
}

/**
 * The looks the i-th wild creature of a species shows: a restocked one for every other
 * creature (so the wild keeps its own kinds too), or null for its natural looks.
 */
export function restockedLook(save: SaveData, species: SpeciesId, i: number): Traits | null {
  const list = save.restocked?.[species];
  if (!list?.length || i % 2 === 1) return null;
  const pick = list[(i / 2) % list.length];
  return pick ? { ...pick, gen: 1 } : null;
}

/** "a moss ray" / "an amber shrimp". */
export function an(phrase: string): string {
  return `${/^[aeiou]/i.test(phrase) ? 'an' : 'a'} ${phrase}`;
}
