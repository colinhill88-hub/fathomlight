import { creatureName } from './creatures';
import { groundY } from '../world/terrain';
import { toward, wayTo, type FirstDiveCue } from './firstdive';
import { preview, SPECIES_HOME, stretchOf, type StretchId } from './sea';
import type { CreatureData, SaveData } from './state';

/**
 * The first friend goes home (P36a, Colin, Dec 24, 2026: "start on the guided first release"). The best
 * idea in the game used to wait for whoever found it. Now Linnea waits where the reef's colour stops, and
 * asks for one grown creature to be brought there. Its jar is opened beside her, the water changes, and
 * her tail shows a bud.
 *
 * It belongs to the first hour, before the dark cave. It is never forced: the player may keep every
 * creature, and the dive light does not wait for it. Judged from the save alone, with no drawing.
 */

/** Said once she has shown him the bud (src/game/tail.ts). */
const BUD_TOLD = 'tail-bud';

/** Where Linnea waits for each stretch near the reef: her spot, its x and how high she floats (LINNEA_SPOTS, checked in scripts/test-first-home.mjs). */
export const MEET: Partial<Record<StretchId, { spot: 'edge' | 'cliff'; x: number; lift: number; place: string }>> = {
  drop: { spot: 'edge', x: 5400, lift: 440, place: 'Where the reef’s colour stops' },
  meadow: { spot: 'cliff', x: 8330, lift: 110, place: 'The far end of the seagrass meadow' },
};

export type HomeStep =
  /** Nobody at home yet. */
  | 'grey'
  /** Someone at home is still growing. */
  | 'grow'
  /** Someone is grown, but would leave an empty tank. */
  | 'company'
  /** Someone can go. */
  | 'ready'
  /** Kestrel is carrying it. */
  | 'open'
  /** It has gone home, and Linnea has not shown him her bud yet. */
  | 'after';

export interface FirstHome {
  step: HomeStep;
  at: StretchId;
  who?: { id: number; name: string; species: CreatureData['species'] };
}

/** Is this still the part of the game the first friend belongs to? */
const early = (save: SaveData): boolean => !save.tips.includes('darkcave') && !save.tips.includes('forest') && !save.tips.includes(BUD_TOLD);

const near = (c: Pick<CreatureData, 'species'>): StretchId | null => {
  const at = SPECIES_HOME(c.species);
  return MEET[at] ? at : null;
};

/** Where the first friend's story is, or null when it is over or long past. */
export function firstHome(save: SaveData): FirstHome | null {
  if (!early(save)) return null;
  const who = (c: CreatureData) => ({ id: c.id, name: creatureName(c), species: c.species });
  const gone = save.sea?.friends[0];
  if (gone) return { step: 'after', at: MEET[gone.at] ? gone.at : 'drop', who: { id: gone.id, name: gone.name, species: gone.species } };
  // A glowfin is still needed at home until it has taught him its light.
  const free = (c: CreatureData) => !!preview(save, c) && !!near(c) && (c.species !== 'glowfin' || save.blueprints.includes('light') || save.gear.includes('light'));
  const held = [save.jar, save.jar2].map((j) => j?.keep).find((c) => !!c && free(c));
  if (held) return { step: 'open', at: near(held)!, who: who(held) };
  const home = [...save.creatures, ...(save.reserve ?? [])];
  // The nearest water first, then whoever has been here longest.
  const grown = save.creatures.filter(free).sort((a, b) => Number(near(a) !== 'drop') - Number(near(b) !== 'drop') || a.id - b.id)[0];
  if (grown) return { step: home.length > 1 ? 'ready' : 'company', at: near(grown)!, who: who(grown) };
  const young = save.creatures.filter((c) => c.stage === 'young' && near(c)).sort((a, b) => Number(a.species === 'glowfin') - Number(b.species === 'glowfin') || a.id - b.id)[0];
  if (young) return { step: 'grow', at: 'drop', who: who(young) };
  return { step: 'grey', at: 'drop' };
}

/** What Linnea says at each step. One or two short lines, and never an order. */
export function homeWords(h: FirstHome): string[] {
  const name = h.who?.name ?? 'It';
  switch (h.step) {
    case 'grey':
      return ['This is where the colour stops. See? It used to go on and on.', 'Nearly everyone went away, and the colour went after them. Nothing grows right in it. Not even me!'];
    case 'grow':
      return [`You have a little one at home? ${name}! That’s a good name.`, `This water went grey when nearly everyone left. When ${name} is all grown, could you bring it here? I want to try something.`];
    case 'company':
      return [`${name} is all grown up! I could tell from here.`, 'But then your tank would be empty. The little glowfins in the grotto down there might like a home too.'];
    case 'ready':
      return [`${name} is all grown up! I could tell from here.`, `Would you bring ${name} to me? I think this water might remember.`];
    case 'open':
      return [`You brought ${name}! A few of its family still live here.`, 'If you’re ready, open the jar. If you’re not, that’s all right too.'];
    case 'after':
      return [`${name} won’t go far. Come and say hello whenever you pass.`];
  }
}

/**
 * The goal line for the steps that are worth a trip. `patient` is false once a grown friend has been
 * asked for long enough: the dive light takes the line back, and Linnea goes on asking by herself.
 */
export function firstHomeCue(save: SaveData, view: { x: number; y: number; inside: boolean; patient?: boolean }): FirstDiveCue | null {
  const h = firstHome(save);
  if (!h) return null;
  const { x, lift, place } = MEET[h.at]!;
  const met = save.tips.some((t) => t.startsWith('linnea:'));
  const go = (title: string, nearby: string): FirstDiveCue => {
    const c = view.inside ? { dir: 0 as const, text: `Head outside. ${place}.` } : toward('friend', x - view.x, place, nearby, 260);
    // Under or over her, "here" is no help: say which way she is until he is beside her.
    const way = !view.inside && c.text === nearby ? wayTo(x - view.x, groundY(x) - lift - view.y) : null;
    return { ...c, ...(way && { dir: way.dir, text: `${met ? 'Linnea' : 'She'} is ${way.text}. ${nearby}` }), id: 'friend', title };
  };
  if (h.step === 'open') return go(`Take ${h.who!.name} to Linnea`, `This is ${stretchOf(h.at).name}, its home. Choose Release to let it go, or take it back with you.`);
  if (h.step === 'after') return go('See Linnea', 'Talk to her. Something is different.');
  if (view.patient === false) return null;
  if (!met) return go('Someone is out there', 'Swim up to her and say hello.');
  if (h.step === 'ready')
    return { id: 'friend', dir: 0, title: `Take ${h.who!.name} to Linnea`, text: `${view.inside ? 'At' : 'Go inside. At'} the Sanctuary tank, choose Jar, then tap ${h.who!.name}.` };
  return null;
}
