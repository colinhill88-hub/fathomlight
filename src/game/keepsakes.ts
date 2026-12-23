import { isDone } from './base';
import { KEEPER_BEATEN } from './combat';
import type { RoomDecorId, SaveData } from './state';

/**
 * Crew Quarters keepsakes. Each is earned by the deed it remembers, once, and then stands on the shelf
 * (interior/baselevel.ts draws whatever is in save.roomDecor). Nothing is bought.
 */

/** Set in save.tips when Kestrel is first inside the Corvina. */
export const INSIDE_CORVINA = 'inside:corvina';

export interface Keepsake {
  id: RoomDecorId;
  name: string;
  earned: (s: SaveData) => boolean;
}

/** Machines scrapped, driven off or mended. */
const beaten = (s: SaveData, kind: 'tick' | 'drone' | 'spider') => !!s.defeatedFoes?.includes(kind) || !!s.helpers?.list.some((h) => h.kind === kind);
const engineFinds = (s: SaveData) => (s.corvina.engine?.taken.length ?? 0) > 0;

export const KEEPSAKES: readonly Keepsake[] = [
  { id: 'beacon_lamp', name: 'Survey Beacon Table Lamp', earned: (s) => s.pieces.some((p) => p.kind === 'bedroom' && isDone(p)) },
  { id: 'mini_anchor', name: 'Brass Anchor Keepsake', earned: (s) => s.tips.includes(INSIDE_CORVINA) || s.corvina.door || !!s.corvina.engine || s.corvina.breakers.some(Boolean) || s.scans.includes('cvlog') },
  { id: 'mini_buoy', name: 'Mooring Buoy Paperweight', earned: (s) => (s.orders?.done ?? 0) >= 1 },
  { id: 'mini_sled', name: 'Survey Sled Scale Model', earned: (s) => s.scans.includes('sled') || s.finds.includes('recorder') },
  { id: 'mini_sub', name: 'KS-1 Brass Desk Model', earned: (s) => s.sub?.stage === 'built' },
  { id: 'mini_corvina', name: 'Corvina Wreck Model', earned: (s) => !!s.corvina.engine },
  { id: 'mini_fulmar', name: 'Fulmar Station Model', earned: (s) => s.fulmar.open || s.scans.includes('fulmarlog') },
  { id: 'fig_tick', name: 'Rust Tick Figurine', earned: (s) => beaten(s, 'tick') || engineFinds(s) },
  { id: 'fig_drone', name: 'Weld Drone Ceiling Mobile', earned: (s) => beaten(s, 'drone') || engineFinds(s) },
  { id: 'fig_spider', name: 'Abyssal Spider Figurine', earned: (s) => beaten(s, 'spider') },
  { id: 'fig_keeper', name: 'Hull Keeper Bronze Statuette', earned: (s) => !!s.corvina.engine?.taken.includes(KEEPER_BEATEN) },
  { id: 'eu_hab', name: 'Europa Ice Lander Model', earned: (s) => !!s.europa?.visited },
  { id: 'eu_ray', name: 'Floe Ray Keepsake', earned: (s) => (s.europa?.ray?.trust ?? 0) >= 3 || !!s.europa?.ray?.gear?.includes('saddle') },
  { id: 'eu_crystal', name: 'Singing Crystal Prism', earned: (s) => (s.europa?.caverns?.seals?.length ?? 0) > 0 || !!s.europa?.caverns?.memory },
  { id: 'eu_beacon', name: 'Plume Beacon Figurine', earned: (s) => !!s.europa?.built?.includes('beacon') || !!s.europa?.learned?.includes('beacon') },
  { id: 'eu_kin', name: 'Choir Kin Relic', earned: (s) => !!s.europa?.finale?.answered || !!s.europa?.finale?.sent },
];

/** Put every newly earned keepsake on the shelf. Returns the new ones. */
export function earnKeepsakes(save: SaveData): Keepsake[] {
  const owned = (save.roomDecor ??= []);
  const fresh = KEEPSAKES.filter((k) => !owned.includes(k.id) && k.earned(save));
  owned.push(...fresh.map((k) => k.id));
  return fresh;
}

/** One short line for all of them (an older save earns many at once). */
export function keepsakeLine(fresh: readonly Keepsake[]): string {
  if (fresh.length === 1) return `A keepsake for your quarters: ${fresh[0].name}`;
  if (fresh.length <= 3) return `Keepsakes for your quarters: ${fresh.map((k) => k.name).join(', ')}`;
  return `${fresh.length} keepsakes for your quarters, for all you have done`;
}
