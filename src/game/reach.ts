/**
 * How close the diver's middle must be to a material to collect it (world units). The one rule for
 * collecting (src/world/pickups.ts) and for the first-dive checklist's "hold Collect" (src/game/firstdive.ts).
 */
export const COLLECT_REACH = 72;

/** Is a material at (bx, by) in reach of the diver's middle at (ax, ay)? Strictly closer than the reach. */
export function inCollectReach(ax: number, ay: number, bx: number, by: number, reach = COLLECT_REACH): boolean {
  return Math.hypot(ax - bx, ay - by) < reach;
}
