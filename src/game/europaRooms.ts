import { BASE_KINDS, EUROPA_PART, EUROPA_PARTS, roomKindFor, type BaseKind, type EuropaModuleId } from './europa';
import type { SaveData } from './state';

/**
 * Which controls each place on Europa's base opens (Dec 2026): the hab console keeps the stores,
 * the base map, the supply line and the fittings that belong to no room; each room opens its own.
 * Where a fitting's room has not been built, its controls stay at the hab console, so nothing
 * is ever out of reach. Pure, so Node can check it (scripts/test-europa.mjs).
 */
export type EuropaView = 'hab' | 'linnea' | 'workshop' | 'greenhouse' | 'tankroom' | 'moonpool';
export type EuropaRoomView = Exclude<EuropaView, 'hab' | 'linnea'>;
export const EUROPA_ROOM_VIEWS: EuropaRoomView[] = ['workshop', 'greenhouse', 'tankroom', 'moonpool'];

export type EuropaSection =
  | 'stores'
  | 'base'
  | 'linnea'
  | 'wish'
  | 'makes'
  | 'built'
  | 'cards'
  | 'pointers'
  | 'kin'
  | 'tank'
  | 'pen'
  | 'warm'
  | 'ray'
  | 'supply'
  | 'beacon'
  | 'flyhome';

/** Fittings used in a room that does not list them as held (they join a fitting that is). */
const EXTRA_HOME: Partial<Record<EuropaModuleId, EuropaRoomView>> = { coilworks: 'workshop', warmext: 'moonpool' };

/** The room a fitting is used in, or null for the ones that belong to none (still, bell, resonator, beacon, song crystal). */
export function homeRoomOf(id: EuropaModuleId): EuropaRoomView | null {
  const k = roomKindFor(id);
  return k && k !== 'corridor' ? (k as EuropaRoomView) : EXTRA_HOME[id] ?? null;
}

/** Is there a finished room of this kind (a frame still being welded is not one)? */
export const hasRoom = (save: SaveData, kind: BaseKind): boolean => (save.europa?.base?.pieces ?? []).some((p) => p.kind === kind && p.progress === undefined);

/** A room's view once the room is built, otherwise the hab console. */
const roomOrHab = (save: SaveData, room: EuropaRoomView): EuropaView => (hasRoom(save, room) ? room : 'hab');

/** Where a fitting's controls are: its room's view once built, else the hab console. */
export function viewOfFitting(save: SaveData, id: EuropaModuleId): EuropaView {
  const home = homeRoomOf(id);
  return home ? roomOrHab(save, home) : 'hab';
}

export interface EuropaViewContent {
  sections: EuropaSection[];
  /** Fittings learned and not yet built, with their build cards here. */
  cards: EuropaModuleId[];
  /** Fittings built that are listed here (the tank and the pen have sections of their own). */
  built: EuropaModuleId[];
  /** Learned fittings whose card is in a room: the hab shows one line saying where. */
  pointers: EuropaModuleId[];
}

/** What a view shows. A room view of a room that is not built is empty (nothing opens it). */
export function europaViewContent(save: SaveData, view: EuropaView): EuropaViewContent {
  const e = save.europa;
  const learned = e?.learned ?? [];
  const built = e?.built ?? [];
  const out: EuropaViewContent = { sections: [], cards: [], built: [], pointers: [] };
  const s = out.sections;
  if (view === 'linnea') {
    s.push('linnea');
    if (built.includes('tank')) s.push('wish');
    return out;
  }
  if (view !== 'hab' && !hasRoom(save, view)) return out;
  const here = (id: EuropaModuleId) => viewOfFitting(save, id) === view;
  out.cards = learned.filter((id) => !built.includes(id) && here(id));
  out.built = built.filter((id) => id !== 'tank' && id !== 'pen' && here(id));
  if (view === 'hab') out.pointers = learned.filter((id) => !built.includes(id) && viewOfFitting(save, id) !== 'hab');
  // A section whose room is built shows in that room; otherwise at the hab console.
  const at = (room: EuropaRoomView) => roomOrHab(save, room) === view;
  if (view === 'hab') s.push('stores', 'base');
  if (at('workshop') && EUROPA_PARTS.some((p) => built.includes(EUROPA_PART[p].maker))) s.push('makes');
  if (out.built.length) s.push('built');
  if (out.cards.length || (view === 'hab' && !learned.length)) s.push('cards');
  if (out.pointers.length) s.push('pointers');
  if (view === 'hab' && e?.kin?.met) s.push('kin');
  if (at('tankroom') && built.includes('tank')) s.push('tank');
  if (at('moonpool')) {
    if (built.includes('pen')) s.push('pen');
    if (built.includes('warmtank')) s.push('warm');
    if ((e?.ray?.trust ?? 0) > 0) s.push('ray');
  }
  if (view === 'hab') {
    s.push('supply');
    if (built.includes('beacon')) s.push('beacon');
    s.push('flyhome');
  }
  return out;
}

/** Can a station open this view? (Its room is built and it has something to show.) */
export const viewHasWork = (save: SaveData, view: EuropaView): boolean => europaViewContent(save, view).sections.length > 0;

/** "in the workshop", for texts that send the player to a fitting's controls. */
export function whereToBuild(save: SaveData, id: EuropaModuleId): string {
  const home = homeRoomOf(id);
  if (!home) return 'at the hab’s console';
  const name = BASE_KINDS[home].name.toLowerCase();
  return hasRoom(save, home) ? `in the ${name}` : `in the ${name} (place one at the hab’s console first)`;
}

/** Where the floe ray's gear is grown: the moon pool's brine vat once there is a moon pool. */
export const rayGearWhere = (save: SaveData): string => (hasRoom(save, 'moonpool') ? 'in the moon pool’s brine vat' : 'in the hab’s brine vat (at the console)');

export const EUROPA_VIEW_TITLES: Record<EuropaView, { name: string; code: string; sub: string }> = {
  hab: { name: 'Petrel hab', code: 'EUROPA', sub: 'Air, the console, and the way home.' },
  linnea: { name: 'Linnea', code: 'JAR', sub: 'In her jar by the porthole.' },
  workshop: { name: BASE_KINDS.workshop.name, code: BASE_KINDS.workshop.code, sub: 'Parts for the base’s new rooms.' },
  greenhouse: { name: BASE_KINDS.greenhouse.name, code: BASE_KINDS.greenhouse.code, sub: 'What grows by itself, and what to grow next.' },
  tankroom: { name: BASE_KINDS.tankroom.name, code: BASE_KINDS.tankroom.code, sub: 'The cold tank and its care.' },
  moonpool: { name: BASE_KINDS.moonpool.name, code: BASE_KINDS.moonpool.code, sub: 'The ray pen, the warm tank and the brine vat.' },
};
