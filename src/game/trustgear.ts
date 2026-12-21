import { GEAR, hasGear, jobRunning } from './gear';
import { mentorFor } from './petrel';
import type { GearId, SaveData, SpeciesId } from './state';

/*
 * Gear earned from creatures (Colin, Dec 19 and 21, 2026). A creature that trusts Kestrel teaches him
 * something, so these come from looking after the Sanctuary, not from the Lab. Some lessons are the
 * gear itself; the bigger ones (recipe) teach a design the Workshop then builds. Trust is
 * remembered per species in save.petrelMentors, so moving or releasing the teacher loses nothing,
 * and older saves earn theirs at once from creatures that already know him.
 */
export interface TrustGear {
  gear: GearId;
  /** Which kind has to trust Kestrel. Left out: any kind will do. */
  species?: SpeciesId;
  /** What the teacher (named) passes on. */
  lesson: (name: string) => string;
  /** Short, for the creature's panel before it trusts him. */
  hint: string;
  /** The lesson is a Workshop recipe, not the finished gear. */
  recipe?: true;
  /** Something Kestrel must hold first, and what to say while he doesn't. */
  after?: { ready: (save: SaveData) => boolean; hint: string };
}

export const TRUST_GEAR: TrustGear[] = [
  { gear: 'light', recipe: true, species: 'glowfin', lesson: (n) => `${n} has shown Kestrel how a glowfin gathers its light. A Workshop can build a dive light now.`, hint: 'Trust could teach Kestrel how it makes its light' },
  { gear: 'sonar', recipe: true, species: 'puffcap', lesson: (n) => `Kestrel has felt how ${n}'s pulse comes back off the glass. A Workshop can build a sonar pulse now.`, hint: 'Trust could teach Kestrel what its pulse is for' },
  {
    gear: 'tow', recipe: true, species: 'crab',
    lesson: (n) => `${n} picked the grapple's seized drum loose, a flake of rust at a time. A Workshop can repair it now.`,
    hint: 'Trust could teach Kestrel how it frees stuck things',
    after: { ready: (s) => s.finds.includes('towcoil'), hint: 'Ready to help with something seized, once Kestrel finds it' },
  },
  { gear: 'satchel', lesson: (n) => `${n} rides calmly with Kestrel now, so he has padded a second jar for the belt.`, hint: 'Trust could earn Kestrel a second specimen jar' },
  {
    gear: 'dash', species: 'ray', lesson: (n) => `Swimming beside ${n}, Kestrel has learned the ray's sudden kick. Double-tap Boost to dash.`, hint: 'Trust could teach Kestrel how a ray dashes',
    after: { ready: (s) => s.kit.thruster >= 2, hint: 'Ready to teach the dash once Kestrel finds the TH-2 thruster head' },
  },
  { gear: 'visor', species: 'shrimp', lesson: (n) => `${n} has shown Kestrel how a lantern shrimp finds things in the dark. Materials and young creatures now show through rock.`, hint: 'Trust could teach Kestrel how it finds things in the dark' },
  { gear: 'cowl', species: 'snail', lesson: (n) => `Kestrel has copied the layers of ${n}'s shell into a cowl. Vent heat scalds far less.`, hint: 'Trust could teach Kestrel how its shell sheds heat' },
];

/** The name of the creature that taught this, or undefined while none has. */
function teacher(save: SaveData, t: TrustGear): string | undefined {
  if (t.species) return mentorFor(save, t.species);
  const known = Object.values(save.petrelMentors ?? {}).find(Boolean);
  return known ?? save.creatures.map((c) => mentorFor(save, c.species)).find(Boolean);
}

/** Not owned or already known, and no Lab or Workshop in an older save is part-way through it. */
const open = (save: SaveData, t: TrustGear): boolean =>
  !hasGear(save, t.gear) && !jobRunning(save, `build:${t.gear}`) &&
  !(t.recipe && (save.blueprints.includes(GEAR[t.gear].blueprint) || jobRunning(save, `research:${t.gear}`)));

/** Give whatever has been earned since the last check. */
export function earnTrustGear(save: SaveData): { gear: GearId; text: string; recipe?: true }[] {
  const got: { gear: GearId; text: string; recipe?: true }[] = [];
  for (const t of TRUST_GEAR) {
    if (!open(save, t)) continue;
    const name = teacher(save, t);
    if (!name || (t.after && !t.after.ready(save))) continue;
    if (t.recipe) {
      save.blueprints.push(GEAR[t.gear].blueprint);
      if (t.gear === 'tow') save.finds = save.finds.filter((f) => f !== 'towcoil');
      got.push({ gear: t.gear, text: t.lesson(name), recipe: true });
    } else {
      save.gear.push(t.gear);
      got.push({ gear: t.gear, text: t.lesson(name) });
    }
  }
  return got;
}

/** What this kind could still teach Kestrel, for a creature's panel. Null when there is nothing left. */
export function trustHint(save: SaveData, species: SpeciesId): string | null {
  const own = TRUST_GEAR.find((t) => t.species === species && open(save, t));
  if (own) {
    if (!teacher(save, own)) return own.hint;
    return own.after && !own.after.ready(save) ? own.after.hint : null;
  }
  const any = TRUST_GEAR.find((t) => !t.species && open(save, t));
  return any && !teacher(save, any) ? any.hint : null;
}
