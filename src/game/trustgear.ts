import { hasGear, jobRunning } from './gear';
import { mentorFor } from './petrel';
import type { GearId, SaveData, SpeciesId } from './state';

/*
 * Gear earned from creatures (Colin, Dec 19, 2026). A creature that trusts Kestrel teaches him
 * something, so these four come from looking after the Sanctuary, not from the Lab. Trust is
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
}

export const TRUST_GEAR: TrustGear[] = [
  { gear: 'satchel', lesson: (n) => `${n} rides calmly with Kestrel now, so he has padded a second jar for the belt.`, hint: 'Trust could earn Kestrel a second specimen jar' },
  { gear: 'dash', species: 'ray', lesson: (n) => `Swimming beside ${n}, Kestrel has learned the ray's sudden kick. Double-tap Boost to dash.`, hint: 'Trust could teach Kestrel how a ray dashes' },
  { gear: 'visor', species: 'shrimp', lesson: (n) => `${n} has shown Kestrel how a lantern shrimp finds things in the dark. Materials and young creatures now show through rock.`, hint: 'Trust could teach Kestrel how it finds things in the dark' },
  { gear: 'cowl', species: 'snail', lesson: (n) => `Kestrel has copied the layers of ${n}'s shell into a cowl. Vent heat scalds far less.`, hint: 'Trust could teach Kestrel how its shell sheds heat' },
];

/** The name of the creature that taught this, or undefined while none has. */
function teacher(save: SaveData, t: TrustGear): string | undefined {
  if (t.species) return mentorFor(save, t.species);
  const known = Object.values(save.petrelMentors ?? {}).find(Boolean);
  return known ?? save.creatures.map((c) => mentorFor(save, c.species)).find(Boolean);
}

/** Not owned yet, and no Workshop in an older save is part-way through building it. */
const open = (save: SaveData, t: TrustGear): boolean => !hasGear(save, t.gear) && !jobRunning(save, `build:${t.gear}`);

/** Give whatever has been earned since the last check. The dash still needs the TH-2 head it fits. */
export function earnTrustGear(save: SaveData): { gear: GearId; text: string }[] {
  const got: { gear: GearId; text: string }[] = [];
  for (const t of TRUST_GEAR) {
    if (!open(save, t)) continue;
    const name = teacher(save, t);
    if (!name || (t.gear === 'dash' && save.kit.thruster < 2)) continue;
    save.gear.push(t.gear);
    got.push({ gear: t.gear, text: t.lesson(name) });
  }
  return got;
}

/** What this kind could still teach Kestrel, for a creature's panel. Null when there is nothing left. */
export function trustHint(save: SaveData, species: SpeciesId): string | null {
  const own = TRUST_GEAR.find((t) => t.species === species && open(save, t));
  if (own) {
    if (!teacher(save, own)) return own.hint;
    return own.gear === 'dash' && save.kit.thruster < 2 ? 'Ready to teach the dash once Kestrel finds the TH-2 thruster head' : null;
  }
  const any = TRUST_GEAR.find((t) => !t.species && open(save, t));
  return any && !teacher(save, any) ? any.hint : null;
}
