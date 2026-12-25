/**
 * The goal line after the first dive light (Colin, Dec 22, 2026): where the story goes next, from the
 * dark cave to the Petrel's launch. It reads the same steps Linnea does (linneaPlan), so the two never
 * disagree: this line says where to go, and she keeps the hints about how.
 * Judged from the save alone, with no drawing and no saved state of its own.
 */
import { BOOT_LOCKER_X, BRACKETS, CLEFT, CORVINA, CV_HATCH, EYE, FULMAR, groundY, ICE, KC, PASSAGE, SANCTUM, SITE_MOUTH, TR_BUOY, WINCH_X, WRECKS } from '../world/terrain';
import { toward, wayTo, type FirstDiveCue } from './firstdive';
import { GEAR, hasGear, jobRunning, signalArrayNote } from './gear';
import { LINNEA_SPOTS, linneaPlan } from './linnea';
import { pieceCost, type PieceKind } from './base';
import { PRESS_MAIN, PRESS_RECIPES, PRESS_SECOND, pressRecipe, recipeText } from './factory';
import { showKg } from './bag';
import { eyeReady, EYE_AT, SHED_AT } from './hill';
import { currentDelivery, keyHint, needsCulture, neededFind, neededKey, partHow, shortOf, stageOf, type PetrelDelivery } from './petrel';
import { AWAY, friendsAt, seaSteps, shownStep, stepOf } from './sea';
import { SEED_X, STAR_KG, starState, starX } from './treasures';
import { isAway, spareCount, wantsFor } from './trip';
import type { Place } from '../world/west';
import { fragmentNeed, FRAGMENTS, nextFragment, vocabulary } from './signals';
import { BAG_MAX_KG, bagWeight, MATERIAL_ORDER, MATERIALS, type GearId, type MaterialId, type SaveData } from './state';
import { ks1Rest, ks1Stage, ks1Status, ks1Stock, lackText, missingText, repairCost } from './sub';
import { clue, GAME, hasClapper, hiding, tags } from './village';
import { BELL } from '../world/villagePlan';

export interface StoryView {
  x: number;
  y: number;
  /** In the base. */
  inside: boolean;
  /** The Kestrel base and the Petrel (world x). */
  baseX: number;
  petrelX: number;
  /** Past the round stone door, in the Choir's water. */
  sanctum?: boolean;
  /** Some of the base's machines are running slow for want of power. */
  slow?: boolean;
  /** Not one more piece fits in storage. */
  packed?: boolean;
  /** A notice is telling its story: the goal keeps to one short line. */
  speaking?: boolean;
  /** The goal is new, or there is time to read: show its line as well as its name. */
  full: boolean;
}

/** The village from its first lane to the bell tower. */
const VILLAGE_MIDDLE = -9400;
const VILLAGE_REACH = 3800;

interface Goal {
  title: string;
  /** World x to swim to. Left out: it is done at the base. */
  x?: number;
  /** How near counts as being there. Wide for a place he should search: no arrow leads him about in it. */
  reach?: number;
  /** What the place is called from far off, and what to do once there. */
  place?: string;
  near: string;
  /** What it is short of, not only where to go: said indoors too. */
  errand?: true;
  /** The room at home where this is done. */
  room?: PieceKind;
  /** It is out there for materials, which need somewhere to go. */
  haul?: true;
}

/** Friends still wanted where the giant has swum to. */
const awayLeft = (save: SaveData, at: Place): number => AWAY[at].reduce((n, s) => n + Math.max(0, s.at[2] - friendsAt(save, s.id)), 0);
const CAVES_MOUTH = SITE_MOUTH.x;
const RACE = 19150;
const TRAWLER = WRECKS[0].hatchX;

/** Where the materials past the first reef come from, for a Workshop job that is short of one. */
const SOURCE: Partial<Record<MaterialId, string>> = {
  brass: 'Brass lies in and around the wrecks.',
  plate: 'The Plate press makes plating.',
  ore: 'Vent ore lies by the hot vents in the trench.',
  bloom: 'Glowing blooms open in the dark cleft by the vents.',
};
/** The same, and that a grown cinder snail makes ore at home: no need to swim to the trench for it. */
const sourceOf = (save: SaveData, k: MaterialId): string =>
  k === 'ore' && save.creatures.some((c) => c.species === 'snail' && c.stage === 'grown') ? 'Your cinder snails make it at home. More lies by the hot vents in the trench.' : SOURCE[k] ?? partHow(k);
/** What lies close to home. */
const NEAR: Partial<Record<MaterialId, string>> = {
  copper: 'Copper lies half buried in the sand.',
  quartz: 'Quartz grows on the reef rock.',
  scrap: 'Scrap lies about the seabed.',
};
/** Where to swim for what only lies far off. */
const FAR: Partial<Record<MaterialId, { x: number; place: string }>> = {
  ore: { x: CLEFT.x, place: 'Vent ore, by the hot vents in the trench' },
  bloom: { x: CLEFT.x, place: 'Glowing blooms, in the cleft by the vents' },
  brass: { x: TRAWLER, place: 'Brass, in and around the wrecks' },
};
/** Where each pattern spool waits (signals.ts FRAGMENTS). */
const SPOOLS: Record<string, { x: number; place: string; near: string }> = {
  sig1: { x: TR_BUOY.x, place: 'The relay buoy on the trench rim', near: 'It is in the relay buoy.' },
  sig2: { x: CLEFT.x, place: 'The cargo pod in the cleft', near: 'It is in the cargo pod, inside the cleft.' },
  sig3: { x: FULMAR.hatchX, place: 'The Fulmar', near: 'It is hidden inside the Fulmar.' },
  sig4: { x: FULMAR.hatchX, place: 'The Fulmar', near: 'It is hidden inside the Fulmar.' },
};
const cargoOf = (save: SaveData): number => MATERIAL_ORDER.reduce((n, k) => n + (save.droneCargo?.[k] ?? 0), 0);
/** The same save, counting what KD-1 has in its cradle: it is on its way, not lost. */
function withCargo(save: SaveData): SaveData {
  if (!cargoOf(save)) return save;
  const bag = { ...save.bag };
  for (const k of MATERIAL_ORDER) bag[k] += save.droneCargo?.[k] ?? 0;
  return { ...save, bag };
}
const COMING = 'KD-1 is bringing the last of what it needs.';

/** A Workshop job: what it is still short of, or that it can be built now. */
function shop(own: SaveData, id: GearId, title: string, ready: string): Goal {
  // Paid for and on the bench: what it cost is no longer wanted.
  if (jobRunning(own, `build:${id}`)) return { title, near: 'The Workshop is making it.' };
  const cost = GEAR[id].cost;
  const save = withCargo(own);
  const short = MATERIAL_ORDER.filter((k) => save.bag[k] + save.stored[k] < (cost[k] ?? 0));
  if (!short.length) return missingText(own, cost) ? { title, near: COMING } : { title, near: ready, room: 'workshop' };
  // The longest errand is the one worth a direction.
  const lack = (k: MaterialId) => (cost[k] ?? 0) - save.bag[k] - save.stored[k];
  const need = `Still needs ${missingText(save, cost)}.`;
  // What only lies in the trench is worth pointing at from anywhere.
  const far = short.find((k) => k === 'ore' || k === 'bloom');
  if (far) return { title, x: CLEFT.x, place: FAR[far]!.place, near: `${need} ${SOURCE[far]}`, errand: true, haul: true };
  const from = [...short].sort((p, q) => lack(q) - lack(p)).map((k) => SOURCE[k]).find(Boolean);
  return { title, near: `${need}${from ? ` ${from}` : ''}` };
}

/** P47: the way home, and what is waiting there. While the base is away nothing east of the pack ice can be reached. */
function swimHome(save: SaveData, at: Place): Goal | null {
  // The story is told: he may stay as long as he likes.
  if (save.ending) return null;
  const { at: _at, ...trip } = save.trip ?? {};
  const next = goalFor({ ...save, trip }, linneaPlan({ ...save, trip }).hint)?.title.replace(/^The Petrel: /, 'the Petrel’s ');
  const left = awayLeft(save, at);
  return {
    title: 'Ask it to swim home', x: EYE.x, place: 'At its eye',
    near: `${next ? `Waiting there: ${next}.` : 'The reef is waiting.'}${left ? ` Or stay a while: ${left} more friend${left > 1 ? 's' : ''} and these waters are whole.` : ''}`,
  };
}

/**
 * What to do next for KS-1's stage (player L, Dec 25, 2026: the goal named the finished part, and pointed at the dock while
 * its brass lay the other way). The card says what she lacks; this says what to fetch, where, or that it is the press's turn.
 */
function ks1Errand(save: SaveData, rest: [MaterialId, number][]): Omit<Goal, 'title'> {
  const presses = save.pieces.filter((p) => p.kind === 'press');
  const held = (k: MaterialId): number => presses.reduce((n, p) => n + ((save.machines[p.id] as Partial<Record<MaterialId, number>> | undefined)?.[k] ?? 0), 0);
  const line = (end: 'from' | 'to'): boolean => save.lines.some((l) => l.kind === 'belt' && presses.some((p) => p.id === l[end]));
  const raw = new Map<MaterialId, number>();
  const need = (k: MaterialId, n: number) => raw.set(k, (raw.get(k) ?? 0) + n);
  let make: (typeof PRESS_RECIPES)[keyof typeof PRESS_RECIPES] | null = null;
  let parts = 0;
  let ready = 0;
  for (const [k, n] of rest) {
    const left = n - save.bag[k] - (save.droneCargo?.[k] ?? 0);
    const recipe = k === 'plate' || k === 'glass' || k === 'weave' ? PRESS_RECIPES[k] : null;
    if (!recipe) {
      if (left > 0) need(k, left);
      continue;
    }
    if (left <= 0) continue;
    ready = held(k);
    parts = Math.max(0, left - ready);
    if (!parts) continue;
    make = recipe;
    need(recipe.main, parts * PRESS_MAIN);
    need(recipe.second, parts * PRESS_SECOND);
  }
  if (make && !presses.length) return { near: 'In Build, join a Plate press to the base.' };
  if (make && !presses.some((p) => pressRecipe(save.machines[p.id]).makes === make!.makes))
    return { near: `Set the press to ${MATERIALS[make.makes].name.toLowerCase()}, at its controls.`, room: 'press' };
  // The recipe's own raw materials: what is stored or in the hoppers is there already. (A final part is in `rest` as a shortfall.)
  const direct = new Map(rest);
  const own = (k: MaterialId): number => (direct.has(k) ? 0 : ks1Stock(save).stored[k] + held(k) + save.bag[k] + (save.droneCargo?.[k] ?? 0));
  const short = [...raw].map(([k, n]): [MaterialId, number] => [k, n - own(k)]).filter(([, n]) => n > 0);
  if (short.length) {
    const far = (['ore', 'brass'] as MaterialId[]).find((k) => short.some(([q]) => q === k));
    const from = far ? sourceOf(save, far) : NEAR[[...short].sort((a, b) => b[1] - a[1])[0][0]];
    return { near: `Find ${lackText(short)}.${from ? ` ${from}` : ''}`, haul: true, ...(far && { ...FAR[far], errand: true as const }) };
  }
  if (MATERIAL_ORDER.some((k) => save.bag[k] > 0 && (direct.has(k) || raw.has(k)))) return { near: 'You have it all. Put what you carry into storage.', room: 'storage' };
  if (cargoOf(save)) return { near: COMING };
  if (ready && !line('from')) return { near: 'The press has some ready. Carry it to storage.', room: 'press' };
  if (make && !line('to')) return { near: `Load the press: ${recipeText(make)} for each.`, room: 'press' };
  return { near: 'The press is making the last of it.' };
}

/**
 * She is in her berth with little more than the crew's patch on her hull. She can go, so the goal says so, and what mending
 * her takes (player M, Dec 25, 2026: winched home breached, and the goal said nothing of it).
 */
function mend(save: SaveData): Goal | null {
  const s = save.sub;
  if (!s || s.stage !== 'built' || !s.docked || !(s.hull <= 0.3)) return null;
  const cost = repairCost(s.hull);
  const left = cost - ks1Stock(save).stored.plate;
  const title = 'Take KS-1 out, or mend her first';
  const hull = `Her hull is at ${Math.round(s.hull * 100)}%, and ${cost} hull plating makes her whole.`;
  if (left <= 0) return { title, near: `${hull} You have it: open the Moon pool dock.`, room: 'dock' };
  // Mending is his choice, so it never holds the line the way materials he must have do.
  const { near, room } = ks1Errand(save, [['plate', left]]);
  return { title, near: `${hull} ${near}`, ...(room && { room }) };
}

/** One goal for each of Linnea's hints (src/game/linnea.ts). */
export function goalFor(save: SaveData, hint: string): Goal | null {
  switch (hint) {
    // P40: under the ice.
    case 'ice-arrive':
      return { title: 'See where it has brought you', x: LINNEA_SPOTS.ice.x, place: 'Through the passage by its tail', near: 'The only air is at the holes in the ice.' };
    case 'ice-friend':
      return { title: 'Bring the ice back to life', near: 'Release a grown creature while the base is here. It will settle under the ice.' };
    case 'ice-see':
      return { title: 'See who has moved in', x: stepOf(save, 'thin') > shownStep(save, 'thin') ? -7600 : -10400, place: 'Under the ice', near: 'The water is changing here.' };
    case 'ice-find': {
      const kg = bagWeight(save.bag) + STAR_KG - BAG_MAX_KG;
      if (starState(save) === 'hand') return { title: 'Carry the star home', x: PASSAGE.ice.x, place: 'The passage by its tail', near: 'Take it through. It is heavy: mind your air.' };
      return { title: 'Lift the fallen star', x: starX(save), place: 'Under the seals’ new hole', near: kg > 0.05 ? `It weighs ${STAR_KG} kg. Free ${showKg(Math.ceil(kg * 10) / 10)} kg from your bag first.` : `It lies on the bottom, and weighs ${STAR_KG} kg.` };
    }
    case 'river-find':
      return { title: 'Find a mangrove seedling', x: SEED_X, place: 'Over the oyster bank, at high water', near: 'It stands in the mud between the big trees.' };
    case 'ice-home':
    case 'river-home':
    case 'village-home':
      return swimHome(save, hint.slice(0, -5) as Place);
    case 'ice-more':
      return { title: 'Bring the ice back to life', near: `Release more grown creatures: ${awayLeft(save, 'ice')} more and both waters are whole.` };
    // P42: at the river mouth.
    case 'river-arrive':
      return { title: 'See where it has brought you', x: LINNEA_SPOTS.river.x, place: 'Through the passage by its tail', near: 'Watch what the water does.' };
    case 'river-friend':
      return { title: 'Bring the river mouth back to life', near: 'Release a grown creature while the base is here. It will settle on the flats.' };
    case 'river-see':
      return { title: 'See who has moved in', x: stepOf(save, 'flats') > shownStep(save, 'flats') ? -8000 : -10200, place: 'The river mouth', near: 'The water is changing here.' };
    case 'river-more':
      return { title: 'Bring the river mouth back to life', near: `Release more grown creatures: ${awayLeft(save, 'river')} more and both waters are whole.` };
    // P46: in the drowned village. Once the lanes are not empty, somebody there wants to play.
    case 'village-arrive':
      return { title: 'See where it has brought you', x: LINNEA_SPOTS.village.x, place: 'Through the passage by its tail', near: 'The houses are open.' };
    case 'village-friend':
      return { title: 'Bring the village back to life', near: 'Release a grown creature while the base is here. It will settle in the lanes.' };
    case 'village-see':
      return { title: 'See who has moved in', x: stepOf(save, 'lanes') > shownStep(save, 'lanes') ? -7400 : -10900, place: 'The drowned village', near: 'There is a light on down there.' };
    case 'village-find':
    case 'village-more':
    case 'village-whole': {
      const at = hiding(save);
      if (at && tags(save) < GAME) {
        // P53: finding it is the game, so the line only helps more the longer he looks.
        const know = clue(save);
        const waves = 'It waves when you are close, and then ducks down again.';
        if (know === 'spot') return { title: 'Find who is hiding', x: at.x, place: 'The drowned village', near: waves };
        return { title: 'Find who is hiding', x: VILLAGE_MIDDLE, reach: VILLAGE_REACH, place: 'The drowned village', near: know === 'where' ? `Something moved ${at.where}.` : `Look along the lanes. ${waves}` };
      }
      if (hasClapper(save)) return { title: 'Hang the clapper in the bell', x: BELL.x, place: 'The bell tower', near: 'The bell hangs at the very top, under the roof.' };
      if (hint === 'village-whole') return swimHome(save, 'village');
      return { title: 'Bring the village back to life', near: `Release more grown creatures: ${awayLeft(save, 'village')} more and both waters are whole.` };
    }
    case 'river-whole':
      return swimHome(save, 'river');
    case 'ice-whole':
      return swimHome(save, 'ice');
    case 'forest-boom':
    case 'forest-east':
      return { title: 'Explore the kelp forest', x: CAVES_MOUTH, place: 'Something echoes in the rock wall', near: 'Look for a way into the rock wall.' };
    case 'caves-moss': {
      const dark = BRACKETS.filter((_, i) => !save.brackets[i]);
      const more = dark.length - save.bag.moss;
      // With enough moss in the bag the way is on through the caves, not back at their mouth.
      if (more > 0) return { title: 'Light the kelp caves', x: CAVES_MOUTH, place: 'The kelp caves', near: `Peel glowing moss off shady rocks, in the forest or just inside: ${more} more.` };
      return { title: 'Light the kelp caves', x: dark[0]?.x ?? KC.dark.x, place: 'The black water, deep inside', near: 'Set the moss on the old lamp brackets.' };
    }
    case 'caves-cache':
      return { title: 'Reach the end of the caves', x: KC.cache.x, place: 'The far end of the kelp caves', near: 'The way is lit. See what was left here.' };
    case 'caves-cutter':
      return shop(save, 'cutter', 'Build the cutter torch', 'The drawings are in hand. Build it in the Workshop.');
    case 'boots-locker':
      return { title: 'Find the crew’s boot locker', x: BOOT_LOCKER_X, place: 'The plateau above the Race', near: 'It stands just before the drop.' };
    case 'boots-repair':
      return shop(save, 'boots', 'Restore the mag-boots', 'Restore them in the Workshop.');
    case 'shelf-vane':
      return { title: 'Cross the Race', x: RACE, place: 'The plateau above the Race', near: 'Clamp your mag-boots and walk east to the winch.' };
    case 'trawler':
      return { title: 'Search the trawler', x: TRAWLER, place: 'The first wreck past the winch', near: 'Its wheelhouse is sealed. Cut it open.' };
    case 'tow-crab':
      return { title: 'Free the grapple', near: 'A tinker crab that trusts Kestrel could free its drum.' };
    case 'tow-repair':
      return shop(save, 'tow', 'Repair the grapple', 'Repair it in the Workshop.');
    case 'shelf-race':
      return { title: 'Find the Corvina', x: CV_HATCH.x, place: 'East, past the wrecks', near: 'She lies on the Wreck Shelf.' };
    case 'corvina-hatch':
      return { title: 'Get inside the Corvina', x: CV_HATCH.x, place: 'Her deck hatch', near: 'Cut the deck hatch open.' };
    case 'corvina-power':
      return { title: 'Wake the Corvina', x: CV_HATCH.x, place: 'Her deck hatch', near: 'Go in and find her breakers.' };
    case 'corvina-hold':
      return { title: 'Search the Corvina’s hold', x: CV_HATCH.x, place: 'Her deck hatch', near: 'Her power is on. Look below.' };
    case 'corvina-suit':
      return shop(save, 'psuit', 'Build the PS-1 pressure suit', 'Build it in the Workshop. It opens the trench.');
    case 'rim-snail-ready':
      return { title: 'Open the sealed cleft', x: CLEFT.x, place: 'The vent field in the trench', near: 'Hold your grown cinder snail by the chimney.' };
    case 'rim-chimney': {
      // It is a long swim: say what to bring before he sets out, not once he is there.
      const snails = save.creatures.filter((c) => c.species === 'snail');
      if (snails.some((c) => c.stage === 'grown')) return { title: 'Open the sealed cleft', near: 'A mineral chimney seals it, and cinder snails graze on those. Take your grown one in a jar.' };
      if (snails.length) return { title: 'Open the sealed cleft', near: 'A mineral chimney seals it. Your cinder snail will graze on it once it is grown.' };
      return { title: 'Open the sealed cleft', x: CLEFT.x, place: 'The vent field in the trench', near: 'A mineral chimney seals it. Cinder snails graze on those: bring a young one home and raise it.', errand: true };
    }
    case 'fulmar-deep':
      if (!save.blueprints.includes('psuit2'))
        return { title: 'Search the open cleft', x: CLEFT.x, place: 'The vent field in the trench', near: 'The way in is clear. See what the crew left inside.' };
      return shop(save, 'psuit2', 'Build the PS-2 pressure suit', 'The trench floor is too deep for PS-1. Build it in the Workshop.');
    case 'corvina-keeper':
      return save.corvina.door
        ? { title: 'Quiet the Hull Keeper', x: CORVINA.doorX, place: 'The Corvina’s engine room', near: 'Go in by the lower door. The engine room is right beside it.' }
        : { title: 'Quiet the Hull Keeper', x: CV_HATCH.x, place: 'The Corvina’s engine room', near: 'Go in by her deck hatch. It is behind the welded door, down in the hold.' };
    case 'fulmar-hatch':
      return { title: 'Get inside the Fulmar', x: FULMAR.hatchX, place: 'The station on the trench floor', near: 'Her airlock is on top.' };
    case 'fulmar-power':
      // Her small machines are awake, and only the net stops them.
      if (!hasGear(save, 'rivet')) {
        if (save.blueprints.includes('rivet')) return shop(save, 'rivet', 'Make a catch net', 'The Fulmar’s small machines are awake. Make the net in the Workshop.');
        return { title: 'Find a way to catch machines', x: FULMAR.hatchX, place: 'The station on the trench floor', near: 'Her small machines are awake. Look in the locker by her airlock.' };
      }
      return { title: 'Wake the Fulmar', x: FULMAR.hatchX, place: 'The station on the trench floor', near: 'Go in and find her three breakers.' };
    case 'fulmar-spools':
      return { title: 'Find the Choir’s patterns', x: FULMAR.hatchX, place: 'The Fulmar', near: 'Pattern spools are hidden inside.' };
    case 'sanctum-array': {
      const next = nextFragment(save);
      const lost = FRAGMENTS.filter((f) => !save.signals.found.includes(f.id));
      if (save.blueprints.includes('signal') && !save.pieces.some((p) => p.kind === 'signal')) {
        // What it still takes, and the way to whatever only lies far off.
        const cost = pieceCost('signal', save).cost;
        const all = withCargo(save);
        const short = MATERIAL_ORDER.filter((k) => all.bag[k] + all.stored[k] < (cost[k] ?? 0));
        const far = short.map((k) => FAR[k]).find(Boolean);
        const near = short.length ? `A Signal array can read them: it still needs ${missingText(all, cost)}.`
          : missingText(save, cost) ? COMING : 'A Signal array can read them: in Build, join one to the base.';
        return { title: 'Read the Choir’s patterns', near, ...(far && { ...far, errand: true as const, haul: true as const }) };
      }
      const built = save.pieces.some((p) => p.kind === 'signal');
      const few = built && next && vocabulary(save) < next.need;
      // The array reads on by itself: what is left to do is fetch the rest.
      if (built && !few && lost.length) {
        const n = lost.length;
        return { title: n > 1 ? `Find ${['two', 'three', 'four'][n - 2]} more pattern spools` : 'Find the last pattern spool', ...SPOOLS[lost[0].id], errand: true };
      }
      const near = !built ? signalArrayNote(save)
        : few ? `The next spool needs ${fragmentNeed(next)} among grown creatures. You have ${vocabulary(save)}: raise another kind.`
        : 'The Signal array is reading the spools.';
      return { title: 'Read the Choir’s patterns', near };
    }
    case 'rim-keel':
      return { title: 'Start building KS-1', near: save.pieces.some((p) => p.kind === 'dock') ? 'Open the Moon pool dock and lay her keel.' : 'In Build, join a Moon pool dock to the base.', room: 'dock' };
    case 'sanctum-ks1': {
      const stage = ks1Stage(save);
      if (!stage) return { title: 'Start building KS-1', near: save.pieces.some((p) => p.kind === 'dock') ? 'Only a hull can open the stone door. Open the Moon pool dock and lay her keel.' : 'Only a hull can open the stone door. In Build, join a Moon pool dock to the base.', room: 'dock' };
      const st = ks1Status(save);
      // He told it to wait, so say how to undo that, not only that he did.
      if (st.state === 'wait') return { title: `KS-1: ${stage.name.toLowerCase()}`, near: `You asked the dock to leave storage alone. Let it go on, at its controls.`, room: 'dock' };
      const rest = ks1Rest(save);
      // Kept back for the Signal array, or the shell's drawings not found yet: the dock says it best.
      if (st.state !== 'locked' && rest.length && ks1Stock(save) === save) return { title: `KS-1: ${stage.name.toLowerCase()}`, ...ks1Errand(save, rest) };
      return { title: `KS-1: ${stage.name.toLowerCase()}`, near: st.why };
    }
    case 'sanctum-boom':
      if (mend(save)) return mend(save);
      return { title: 'Open the way for KS-1', x: WINCH_X, place: 'The old boom on the east clifftop', near: 'Wind its winch, on the kelp side.' };
    case 'sanctum-door':
      if (mend(save)) return mend(save);
      return { title: 'Take KS-1 to the stone door', x: SANCTUM.door.x, place: 'The trench floor, past the Fulmar', near: 'Settle her on the ring, and let her sing.' };
    case 'sanctum-heart':
      return { title: 'Meet the Choir', x: SANCTUM.door.x, place: 'The round stone door', near: 'Swim down. They are waiting at the bottom.' };
    case 'home-works': {
      const short = missingText(save, pieceCost('works', save).cost);
      return { title: 'Build the Petrel Works', near: `In Build, join the Petrel works to the base.${short ? ` It still needs ${short}.` : ''}` };
    }
    // P47: nothing here may say what the hill is.
    case 'home-wake': {
      const more = EYE_AT - seaSteps(save);
      if (more <= 0) return { title: 'Look at the old boulder', x: EYE.x, place: 'At the east foot of the hill', near: eyeReady(save) || (save.hill?.shed ?? 0) < SHED_AT.length ? 'Its sand is coming loose. Stay close and watch.' : 'Swim right up to it.' };
      const find = neededFind(save);
      return { title: 'Wake more of the sea', near: `${find ? `The ship needs ${find.wants}: there is none here. ` : ''}Let grown creatures go home: ${more} more change${more > 1 ? 's' : ''} in the sea.` };
    }
    case 'home-petrel-whole':
      return { title: 'Send the Choir home', x: Number.NaN, place: 'The Petrel’s platform', near: 'She is ready. Dive under the platform.' };
  }
  if (hint.startsWith('home-trip-')) {
    const find = neededFind(save);
    if (!find) return null;
    const left = wantsFor(save, find.at);
    const have = spareCount(save);
    return { title: `Swim ${{ ice: 'under the ice', river: 'to the river mouth', village: 'to the drowned village' }[find.at]}`, x: EYE.x, place: 'The sleeper’s eye', near: `The ship needs ${find.wants}. ${!left ? 'Ask it to swim.' : have >= left ? `Feed it ${left} spare ${left === 1 ? 'piece' : 'pieces'}, and ask it to swim.` : `It wants ${left} more ${left === 1 ? 'piece' : 'pieces'}, and storage has ${have || 'none'} to spare: gather anything from the seabed.`}` };
  }
  if (hint.startsWith('home-petrel-')) {
    const delivery = currentDelivery(save);
    if (!delivery) return null;
    const stage = stageOf(delivery);
    const key = neededKey(save);
    if (key) return { title: `The Petrel: ${stage.words}`, near: keyHint(save, stage, true) ?? `It needs ${key}.` };
    const goal: Goal = { title: `The Petrel: ${delivery.name.toLowerCase()}`, near: worksNote(save, delivery), ...(needsCulture(save, delivery) && { room: 'farm' as const }) };
    // Something from far away: point at it, not at home, until it is in the bag.
    const short = shortOf(save, delivery);
    const at = short && !save.bag[short] && !needsCulture(save, delivery) && !goal.near.includes('at home') ? FAR[short] : undefined;
    return at ? { ...goal, ...at, errand: true, haul: true } : goal;
  }
  return null;
}

/** What the Petrel works is doing, or waiting for, once the stage's creatures are home. */
function worksNote(save: SaveData, delivery: PetrelDelivery): string {
  if (needsCulture(save, delivery)) return `The air garden needs an oxygen culture. ${save.pieces.some((p) => p.kind === 'farm') ? 'Grow one at the Kelp farm’s console.' : 'In Build, join a Kelp farm to the base, then grow one at its console.'}`;
  const short = shortOf(save, delivery);
  if (short && save.bag[short]) return `The works is waiting for the ${MATERIALS[short].name.toLowerCase()} in your bag.`;
  if (short) return `The works is waiting for ${MATERIALS[short].name.toLowerCase()}. ${sourceOf(save, short)}`.trim();
  return 'The works is building it from storage.';
}

/**
 * Inside the two wrecks the story passes through: what is still to do aboard (the playthrough of Dec 24, 2026: with
 * no line at all, nothing said what came after the breakers). Null when there is nothing left to do here.
 */
export function wreckCue(save: SaveData, wreck: 'corvina' | 'fulmar'): FirstDiveCue | null {
  const say = (title: string, text: string): FirstDiveCue => ({ id: 'next', dir: 0, title, text });
  const hint = linneaPlan(save).hint;
  const off = (b: boolean[]) => { const n = b.filter((x) => !x).length; return `Throw her breakers: ${n} still off.`; };
  if (wreck === 'corvina') {
    if (hint === 'corvina-power') return say('Wake the Corvina', off(save.corvina.breakers));
    if (hint === 'corvina-hold') return say('Search the Corvina’s hold', 'Her power is on: the door to her survey lab will open now.');
    if (hint === 'corvina-keeper') return say('Quiet the Hull Keeper', 'It is behind the welded door, at the west end of the lower hold.');
    if (hint === 'corvina-suit') return say('Build the PS-1 pressure suit', 'You have the drawings. Climb out and take them to the Workshop.');
    return null;
  }
  // Aboard her already, she comes first.
  if (hint === 'fulmar-power' || hint === 'corvina-keeper') {
    if (hasGear(save, 'rivet')) return say('Wake the Fulmar', off(save.fulmar.breakers));
    return save.blueprints.includes('rivet')
      ? say('Make a catch net', 'You have the drawings. Climb out and take them to the Workshop.')
      : say('Find a way to catch machines', 'Look in the locker by the airlock.');
  }
  if (hint === 'fulmar-spools') {
    const left = ['sig3', 'sig4'].filter((s) => !save.signals.found.includes(s)).length;
    return say('Find the Choir’s patterns', left ? `${left} pattern spool${left > 1 ? 's' : ''} still aboard.` : 'Search the array room for what the crew drew.');
  }
  return null;
}

export function storyCue(save: SaveData, view: StoryView): FirstDiveCue | null {
  // Before the first light the first-dive and next-step guides lead, but they only know the home reef.
  if (!hasGear(save, 'light') && !isAway(save)) return null;
  const hint = linneaPlan(save).hint;
  // The story is told: from here on the sea is his own to explore.
  if (hint === 'home-after') return null;
  // Past the stone door every way leads down: a distance back to the door would send Kestrel the wrong way.
  if (view.sanctum && hint === 'sanctum-heart') {
    // It winds west and down, past two discs of light, to the arch.
    const lock = SANCTUM.locks.find((_, i) => !save.sanctum.locks[i]);
    const c = toward('next', (lock ?? SANCTUM.heart).x - view.x, 'Follow the water down', lock ? 'Swim right up to the disc of light in the way, and sing to it.' : 'Go in through the glowing arch.', 300);
    return { ...c, title: 'Meet the Choir' };
  }
  const goal = goalFor(save, hint);
  if (!goal) return null;
  // The straight line east runs under a ledge into a dead end (player M): she goes up and over.
  if (hint === 'sanctum-door' && goal.x !== undefined && view.x < WINCH_X) Object.assign(goal, { title: 'Take KS-1 over the clifftop', x: WINCH_X + 300, place: 'The east clifftop', near: 'Stay near the surface, and go over the top.' });
  const at = save.trip?.at;
  if (at && !view.inside) {
    // Two waters, and one way between them. The passage lies deep, so say so: the way over the top ends at bare rock.
    const past = view.x < ICE.x1;
    const there = goal.x !== undefined && goal.x < ICE.x1;
    if (past !== there) {
      goal.place = past ? 'The passage back to the base' : 'The passage, deep down by its tail';
      goal.near = past ? (goal.x === undefined ? `${goal.near} The base is back through the passage.` : 'Go back through the passage.') : 'Go through the passage. It is on the seabed, by its tail.';
      goal.x = PASSAGE[past ? at : 'home'].x;
    }
  }
  // Past it Linnea floats well clear of the bottom: say which way she is, not that she is "here".
  const her = at && !view.inside && hint === `${at}-arrive` && view.x < ICE.x1 ? LINNEA_SPOTS[at] : null;
  if (her) goal.place = 'Linnea';
  const way = her && Math.abs(her.x - view.x) < 500 ? wayTo(her.x - view.x, groundY(her.x) - her.lift - view.y) : null;
  if (her) goal.near = `Linnea is ${way?.text ?? 'beside you'}. ${goal.near}`;
  // Everything stands still until there is room again, and nothing else says so.
  if (view.packed && !at && cargoOf(save) && (goal.x === undefined || goal.haul)) {
    goal.near = `Storage is full, and KD-1 still holds ${cargoOf(save)}. In Build, add a storage pod.`;
    delete goal.x;
    delete goal.place;
    delete goal.room;
  }
  if (view.slow && goal.x === undefined && hint.startsWith('home-petrel-')) goal.near = `${goal.near} The base is short of power, so it goes slowly.`;
  const away = goal.x !== undefined;
  const x = goal.x === undefined ? view.baseX : Number.isNaN(goal.x) ? view.petrelX : goal.x;
  if (view.inside) {
    // The goal is the same one indoors and out (P51: a sleepy tank used to take its place). Once it has been read, where
    // a far place lies is no use in here: only its name stays up. Materials to find keep their line: it says where to go.
    const far = away && !goal.errand;
    if (!view.full && far) return { id: 'next', dir: 0, text: goal.title };
    return { id: 'next', dir: 0, title: goal.title, text: far ? `${goal.place}.` : goal.near, ...(goal.room && { room: goal.room }) };
  }
  // Folded, the line is a name and a distance. Once he is there, what to do is the part he needs.
  const reach = goal.reach ?? 500;
  if (!view.full && (view.speaking || Math.abs(x - view.x) >= reach))
    return way ? { id: 'next', dir: way.dir, text: `${goal.title} · ${way.text}` } : toward('next', x - view.x, goal.title, goal.title, reach);
  const c = { ...toward('next', x - view.x, goal.place ?? 'The base', goal.near, reach), ...(way && { dir: way.dir }) };
  // At the base's end of things, what to do matters more than how far: say both.
  return { ...c, title: goal.title, text: !away && c.dir ? `${goal.near} ${c.text}` : c.text };
}
