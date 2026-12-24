import { isSolid } from '../world/terrain';

/**
 * How close the diver's middle must be to a material to collect it (world units). The one rule for
 * collecting (src/world/pickups.ts) and for the first-dive checklist's "hold Collect" (src/game/firstdive.ts).
 */
export const COLLECT_REACH = 84;
/** How close the diver must be to work on the stranded drone: about 2 m (P13k; was 80). */
export const REPAIR_REACH = 150;
/** The reach before P10f. Inside it nothing changed; the extra beyond it needs open water. */
const CLOSE_REACH = 72;
/** Faster than this and the diver cannot work (no collecting while swimming past). */
export const COLLECT_STILL_SPEED = 85;
/** How hard holding Collect slows a diver in reach of a material: coasting, and at full stick (per second). */
const BRAKE_COAST = 3;
const BRAKE_STEER = 1.2;
/** The hand's line stops this far short of a material, which sits half in the sand or rock. */
const BEDDED = 12;

/** Is there open water from the diver to the material? The longer reach never goes through rock or sand. */
function clearReach(ax: number, ay: number, bx: number, by: number): boolean {
  const d = Math.hypot(bx - ax, by - ay);
  for (let s = 0; s <= d - BEDDED; s += 4) if (isSolid(ax + ((bx - ax) * s) / d, ay + ((by - ay) * s) / d)) return false;
  return true;
}

/**
 * Is a material at (bx, by) in reach of the diver's middle at (ax, ay)? Strictly closer than the reach.
 * (Two trench deposits, ore-7 and bloom-cleft, sit inside the collision rock: a line check at close
 * range would make them uncollectable.)
 */
export function inCollectReach(ax: number, ay: number, bx: number, by: number, reach = COLLECT_REACH): boolean {
  const d = Math.hypot(ax - bx, ay - by);
  return d < reach && (d < CLOSE_REACH || clearReach(ax, ay, bx, by));
}

/**
 * The share of the diver's speed (relative to the water) kept over one step while Collect is held in
 * reach of a material. It only ever slows: nothing pulls the diver towards the material.
 * effort: how hard the stick is pushed, 0 to 1.
 */
export function gatherBrake(effort: number, dt: number): number {
  return Math.exp(-(BRAKE_COAST + (BRAKE_STEER - BRAKE_COAST) * Math.min(1, effort)) * dt);
}
