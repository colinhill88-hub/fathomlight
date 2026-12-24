import { isDone, isTankKind } from './base';
import { pageOf } from './collection';
import { allKept, KNOWS_KESTREL, SPECIES_ORDER, tankHarmony } from './creatures';
import { GEAR_ORDER, KIT_GEAR } from './gear';
import { bredWords } from './signals';
import type { SaveData } from './state';
import { SEA_STEPS, seaSteps, shownStep, STEPS, STRETCHES } from './sea';
import { traitsOf } from './traits';

/**
 * Goals and achievements (Colin, Nov 30, 2026). One list, read from the save (nothing to keep in
 * step): the story's beats, and "after the song" goals for the long game once the credits have
 * rolled. `save.achieved` remembers which have been announced, in order, so each is announced
 * once; the ids are stable, so they can map to Steam achievements later.
 */
export interface Achievement {
  id: string;
  name: string;
  line: string;
  /** True for the long-game goals, shown once the ending has been reached. */
  after?: boolean;
  test(save: SaveData): boolean;
}

const tankIds = (save: SaveData) => save.pieces.filter((p) => isTankKind(p.kind) && isDone(p)).map((p) => p.id);
const kept = (save: SaveData) => allKept(save).filter((c) => c.stage !== 'egg');
const ended = (save: SaveData) => !!save.europa?.finale?.answered;

export const ACHIEVEMENTS: Achievement[] = [
  // The story.
  { id: 'first-scan', name: 'Field notes', line: 'Record your first discovery.', test: (s) => s.scans.length > 0 },
  { id: 'home', name: 'A home below', line: 'Finish the dome habitat.', test: (s) => s.pieces.some((p) => p.kind === 'dome' && isDone(p)) },
  { id: 'light', name: 'Into the dark', line: 'Build the dive light.', test: (s) => s.gear.includes('light') },
  { id: 'keeper', name: 'Keeper', line: 'Keep a creature in a tank.', test: (s) => s.creatures.some((c) => c.tank >= 0) },
  { id: 'first-brood', name: 'First brood', line: 'Raise a creature bred at the base.', test: (s) => allKept(s).some((c) => (c.traits?.gen ?? 1) >= 2) },
  { id: 'going-home', name: 'Going home', line: 'Release a grown creature and see what it changes.', test: (s) => STRETCHES.some((x) => shownStep(s, x.id) >= 1) },
  { id: 'forest', name: 'Under the canopy', line: 'Reach the kelp forest.', test: (s) => s.scans.includes('forest') },
  { id: 'wreck', name: 'Wreck diver', line: 'Find the Corvina.', test: (s) => s.scans.includes('corvina') || !!s.corvina?.hatch },
  { id: 'hull-keeper', name: 'Rust and rivets', line: 'Beat the Hull Keeper.', test: (s) => s.gear.includes('rivet2') || s.finds.includes('keepercore') || s.blueprints.includes('rivet2') },
  { id: 'sea-whole', name: 'The sea remembers', line: 'Bring one stretch of sea all the way back.', test: (s) => STRETCHES.some((x) => shownStep(s, x.id) >= STEPS) },
  { id: 'good-morning', name: 'Good morning', line: 'Bring back enough of the sea.', test: (s) => !!s.hill?.eye },
  { id: 'trench', name: 'The deep', line: 'Reach the trench.', test: (s) => s.tips.includes('trench') },
  { id: 'fragments', name: 'The language of light', line: 'Decode all four signal fragments.', test: (s) => s.signals.decoded.length >= 4 },
  { id: 'contact', name: 'First contact', line: 'Meet the Choir.', test: (s) => !!s.sanctum.contact },
  { id: 'petrel', name: 'The Petrel', line: 'Finish the ship.', test: (s) => (s.petrel?.done ?? 0) >= 5 },
  { id: 'europa', name: 'Another sea', line: 'Reach Europa.', test: (s) => !!s.europa },
  { id: 'song', name: 'Carry the song home', line: 'Bring the song back to Earth.', test: ended },
  // After the song: the long game.
  { id: 'page', name: 'A full page', line: 'Complete one species’ page in the collection book.', after: true, test: (s) => SPECIES_ORDER.some((sp) => pageOf(s, sp).complete) },
  { id: 'book', name: 'The whole book', line: 'Complete every page of the collection book.', after: true, test: (s) => SPECIES_ORDER.every((sp) => pageOf(s, sp).complete) },
  { id: 'words', name: 'A language of our own', line: 'Raise 12 different glow patterns bred at the base.', after: true, test: (s) => bredWords(s) >= 12 },
  { id: 'five-stars', name: 'Five stars', line: 'Give a tank all five Harmony stars.', after: true, test: (s) => tankIds(s).some((id) => tankHarmony(s, id).stars >= 5) },
  { id: 'radiant', name: 'Radiant', line: 'Raise a radiant creature.', after: true, test: (s) => kept(s).some((c) => !!traitsOf(c).radiant) },
  { id: 'heirloom', name: 'Heirloom', line: 'Raise an heirloom creature.', after: true, test: (s) => kept(s).some((c) => !!traitsOf(c).heirloom) },
  { id: 'choir-touched', name: 'Choir-touched', line: 'Raise a Choir-touched creature.', after: true, test: (s) => kept(s).some((c) => !!traitsOf(c).choir) },
  { id: 'old-friends', name: 'Old friends', line: 'Have ten creatures that know Kestrel.', after: true, test: (s) => kept(s).filter((c) => (c.bond ?? 0) >= KNOWS_KESTREL).length >= 10 },
  { id: 'whole-sea', name: 'Every water', line: 'Bring the whole sea back.', after: true, test: (s) => seaSteps(s) >= SEA_STEPS },
  { id: 'kit', name: 'Fully kitted', line: 'Own every piece of gear.', after: true, test: (s) => GEAR_ORDER.filter((g) => !KIT_GEAR.includes(g)).every((g) => s.gear.includes(g)) },
];

/** Achievements newly earned since the last check (and records them, so each is announced once). */
export function checkAchievements(save: SaveData): Achievement[] {
  const got = new Set(save.achieved ?? []);
  const fresh: Achievement[] = [];
  for (const a of ACHIEVEMENTS) {
    if (got.has(a.id)) continue;
    let ok = false;
    try {
      ok = a.test(save);
    } catch {
      ok = false;
    }
    if (ok) fresh.push(a);
  }
  if (fresh.length) save.achieved = [...(save.achieved ?? []), ...fresh.map((a) => a.id)];
  return fresh;
}

/** Whether the "after the song" goals are open (the ending has been reached). */
export function afterSong(save: SaveData): boolean {
  return ended(save);
}
