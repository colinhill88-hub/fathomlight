/**
 * The goal line after the first dive light (Colin, Dec 22, 2026): where the story goes next, from the
 * dark cave to the Petrel's launch. It reads the same steps Linnea does (linneaPlan), so the two never
 * disagree: this line says where to go, and she keeps the hints about how.
 * Judged from the save alone, with no drawing and no saved state of its own.
 */
import { BOOT_LOCKER_X, CLEFT, CV_HATCH, FULMAR, SANCTUM, SITE_MOUTH, WRECKS } from '../world/terrain';
import { toward, type FirstDiveCue } from './firstdive';
import { hasGear, signalArrayNote } from './gear';
import { linneaPlan } from './linnea';
import { careCue } from './nextstep';
import { currentStage, keyHint, missingKey } from './petrel';
import { fragmentNeed, FRAGMENTS, vocabulary } from './signals';
import type { SaveData } from './state';

export interface StoryView {
  x: number;
  /** In the base. */
  inside: boolean;
  /** The Kestrel base and the Petrel (world x). */
  baseX: number;
  petrelX: number;
  /** The goal is new, or there is time to read: show its line as well as its name. */
  full: boolean;
}

interface Goal {
  title: string;
  /** World x to swim to. Left out: it is done at the base. */
  x?: number;
  /** What the place is called from far off, and what to do once there. */
  place?: string;
  near: string;
}

const CAVES_MOUTH = SITE_MOUTH.x;
const RACE = 19150;
const TRAWLER = WRECKS[0].hatchX;

/** One goal for each of Linnea's hints (src/game/linnea.ts). */
export function goalFor(save: SaveData, hint: string): Goal | null {
  switch (hint) {
    case 'forest-boom':
    case 'forest-east':
      return { title: 'Explore the kelp forest', x: CAVES_MOUTH, place: 'Something echoes in the rock wall', near: 'Look for a way into the rock wall.' };
    case 'caves-moss':
      return { title: 'Light the kelp caves', x: CAVES_MOUTH, place: 'The kelp caves', near: 'The caves swallow lamplight. Linnea is by the mouth.' };
    case 'caves-cache':
      return { title: 'Reach the end of the caves', x: CAVES_MOUTH, place: 'The kelp caves', near: 'The way is lit. See what lies at the far end.' };
    case 'caves-cutter':
      return { title: 'Build the cutter torch', near: 'The drawings are in hand. Build it in the Workshop.' };
    case 'boots-locker':
      return { title: 'Find the crew’s boot locker', x: BOOT_LOCKER_X, place: 'The plateau above the Race', near: 'It stands just before the drop.' };
    case 'boots-repair':
      return { title: 'Restore the mag-boots', near: 'Restore them in the Workshop.' };
    case 'shelf-vane':
      return { title: 'Cross the Race', x: RACE, place: 'The plateau above the Race', near: 'Clamp your mag-boots and walk east to the winch.' };
    case 'trawler':
      return { title: 'Search the trawler', x: TRAWLER, place: 'The first wreck past the winch', near: 'Its wheelhouse is sealed. Cut it open.' };
    case 'tow-crab':
      return { title: 'Free the grapple', near: 'A tinker crab that trusts Kestrel could free its drum.' };
    case 'tow-repair':
      return { title: 'Repair the grapple', near: 'Repair it in the Workshop.' };
    case 'shelf-race':
      return { title: 'Find the Corvina', x: CV_HATCH.x, place: 'East, past the wrecks', near: 'She lies on the Wreck Shelf.' };
    case 'corvina-hatch':
      return { title: 'Get inside the Corvina', x: CV_HATCH.x, place: 'Her deck hatch', near: 'Cut the deck hatch open.' };
    case 'corvina-power':
      return { title: 'Wake the Corvina', x: CV_HATCH.x, place: 'Her deck hatch', near: 'Go in and find her breakers.' };
    case 'corvina-hold':
      return { title: 'Search the Corvina’s hold', x: CV_HATCH.x, place: 'Her deck hatch', near: 'Her power is on. Look below.' };
    case 'corvina-suit':
      return { title: 'Build the PS-1 pressure suit', near: 'Build it in the Workshop. It opens the trench.' };
    case 'rim-snail-ready':
    case 'rim-chimney':
      return { title: 'Open the sealed cleft', x: CLEFT.x, place: 'The vent field in the trench', near: hint === 'rim-snail-ready' ? 'Hold your grown cinder snail by the chimney.' : 'Something grazes on the chimney that seals it. Raise one.' };
    case 'fulmar-deep':
      return { title: 'Build the PS-2 pressure suit', near: 'The trench floor is too deep for PS-1. Build it in the Workshop.' };
    case 'fulmar-hatch':
      return { title: 'Get inside the Fulmar', x: FULMAR.hatchX, place: 'The station on the trench floor', near: 'Her airlock is on top.' };
    case 'fulmar-power':
      return { title: 'Wake the Fulmar', x: FULMAR.hatchX, place: 'The station on the trench floor', near: 'Go in and find her three breakers.' };
    case 'fulmar-spools':
      return { title: 'Find the Choir’s patterns', x: FULMAR.hatchX, place: 'The Fulmar', near: 'Pattern spools are hidden inside.' };
    case 'sanctum-array': {
      const next = FRAGMENTS.find((f) => !save.signals.decoded.includes(f.id));
      const near = !save.pieces.some((p) => p.kind === 'signal') ? signalArrayNote(save)
        : next ? `The next spool needs ${fragmentNeed(next)} among grown creatures. You have ${vocabulary(save)}.`
        : 'The Signal array is reading the spools.';
      return { title: 'Read the Choir’s patterns', near };
    }
    case 'sanctum-resonator':
      return { title: 'Build the resonator', near: 'All four patterns are read. Build it in the Workshop.' };
    case 'sanctum-door':
      return { title: 'Open the round stone door', x: SANCTUM.door.x, place: 'The trench floor, past the Fulmar', near: 'It is listening for a song.' };
    case 'sanctum-heart':
      return { title: 'Meet the Choir', x: SANCTUM.door.x, place: 'The round stone door', near: 'Swim down. They are waiting at the bottom.' };
    case 'home-works':
      return { title: 'Build the Petrel Works', near: 'In Build, join the Petrel works to the base.' };
    case 'home-petrel-whole':
      return { title: 'Fly the Petrel', x: Number.NaN, place: 'Her platform', near: 'Dive under the platform and climb aboard.' };
  }
  if (hint.startsWith('home-petrel-')) {
    const stage = currentStage(save);
    if (!stage) return null;
    const key = missingKey(save, stage);
    return { title: `The Petrel: ${stage.name.toLowerCase()}`, near: key ? (keyHint(save, stage, true) ?? `It needs ${key}.`) : 'The works builds it from storage. Keep materials coming.' };
  }
  return null;
}

export function storyCue(save: SaveData, view: StoryView): FirstDiveCue | null {
  // Before the first light the first-dive and next-step guides lead. On Europa the story has its own.
  if (!hasGear(save, 'light')) return null;
  const care = careCue(save, view.inside);
  if (care) return care;
  if (save.europa?.visited) return null;
  const goal = goalFor(save, linneaPlan(save).hint);
  if (!goal) return null;
  const away = goal.x !== undefined;
  const x = goal.x === undefined ? view.baseX : Number.isNaN(goal.x) ? view.petrelX : goal.x;
  if (view.inside) return { id: 'next', dir: 0, title: goal.title, text: away ? `${goal.place}.` : goal.near };
  if (!view.full) return toward('next', x - view.x, goal.title, goal.title, 500);
  const c = toward('next', x - view.x, goal.place ?? 'Kestrel', goal.near, 500);
  // At the base's end of things, what to do matters more than how far: say both.
  return { ...c, title: goal.title, text: !away && c.dir ? `${goal.near} ${c.text}` : c.text };
}
