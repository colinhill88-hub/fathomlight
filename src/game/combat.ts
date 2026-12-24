import type { SaveData } from './state';

/**
 * The machines in the wrecks (Phase 19, Nov 22, 2026; no more shooting since Dec 24,
 * 2026, Colin). The rules only, no drawing, so they can be checked in Node and tuned
 * in one place.
 *
 *  - On foot, inside infested wreck sections only (the first is the Corvina's
 *    engine room). Never while swimming; never the sea's wildlife.
 *  - Nothing is broken. Kestrel throws a weighted net over a machine at the moment
 *    it can't get out of the way, and it can come home and work (helpers.ts).
 *  - A mistake costs no suit and never a blackout: he is knocked over and gets up.
 *  - The two big machines are puzzles, not fights (Colin, Dec 24, 2026): the Hull Keeper
 *    is tricked into jamming itself and switched off, the blind Array Warden is led to its
 *    charging dock by sound. Both stay asleep after that (saved); the small machines that
 *    don't live at the base are up and about again on the next visit.
 *
 * `combatOn()` is the switch: `?combat=off` in the address closes the engine
 * room door again without touching anything else.
 */

export type FoeKind = 'tick' | 'drone' | 'keeper' | 'spider';

/** The switch. Off: the engine room door stays shut and no foe is ever made. */
export function combatOn(search: string = typeof location !== 'undefined' ? location.search : ''): boolean {
  return new URLSearchParams(search).get('combat') !== 'off';
}

/** The catch net CN-1, thrown by hand (save id 'rivet': it took the Rivet driver's place). */
export const NET = {
  /** His arm goes back this long before the net leaves his hand. */
  windUp: 0.16,
  /** A press this long before the net is back in his hand still throws it when it is. */
  buffer: 0.25,
  speed: 660,
  gravity: 700,
  range: 390,
  /** How wide it is open, and how long it takes to open. */
  radius: 30,
  opens: 0.18,
  /** The nearest machine in front within this angle (radians) of level is aimed at. */
  aimCone: 1.25,
  /** Seconds until he can throw again: after a miss (he reels it in), and after a catch (he carries spares). */
  again: 0.85,
  after: 0.35,
};
/** The wide net CN-2 (save id 'rivet2'): the hull keeper's winch on his wrist. */
export const NET_WIDE = { range: 500, radius: 46, again: 0.5 };
export const HITSTOP = {
  perfect: 0.055,
  caught: 0.045,
};

/** Bracing behind the guard plate (hold Down). */
export const BRACE = {
  /** A brace raised this recently when a hit lands is a perfect brace: the attacker is knocked back. */
  perfect: 0.22,
  /** Kestrel's height braced (crouched) and standing, for what passes over him. */
  lowHeight: 52,
  height: 84,
  /** How long the attacker reels after a perfect brace. */
  stun: 1.3,
};

/** Knocked over: how long he sits there, and how long after that nothing can knock him over again. */
export const TUMBLE = 0.75;
export const HURT_GRACE = TUMBLE + 1;

/**
 * A big machine's puzzle has three steps. The Hull Keeper's are its three switches: as each
 * one goes off it shudders (shoving Kestrel back, no harm) and has a new rule. The Array
 * Warden's are how far along its gallery it has been led. A step that goes `hintAfter`
 * seconds gets one hint.
 */
export const BOSS = { rounds: 3, hintAfter: 25, roar: 1.2, shove: 520, shoveReach: 320 };

/** Timings of each foe's moves (seconds) and speeds (units/s). */
export const TICK = { sight: 360, speed: 150, tell: 0.55, lunge: 0.42, lungeSpeed: 640, lungeHop: 230, flipped: 1.7, rest: 0.6, height: 26, halfW: 16, climb: 680 };
export const SPIDER = { sight: 460, speed: 215, tell: 0.42, lunge: 0.36, lungeSpeed: 740, lungeHop: 290, flipped: 1.2, rest: 0.45, height: 32, halfW: 20, climb: 760 };
export const DRONE = { sight: 640, hover: 150, keepNear: 240, keepFar: 430, speed: 120, track: 0.75, lock: 0.4, boltSpeed: 720, cool: 2, rest: 1.4, halfW: 18 };
export const KEEPER = {
  speed: 90,
  /** Once its shield is torn off: faster on its feet, and wind-ups this much shorter (never under `windMin`). */
  quickSpeed: 120,
  quickWind: 0.8,
  windMin: 0.8,
  slamRange: 170,
  /** It charges when Kestrel is further off than this. */
  chargeFrom: 220,
  // After this many slams in a row it charges even from close (so a cornered diver still gets an opening).
  slamsThenCharge: 2,
  windSlam: 1.05,
  windCharge: 1,
  chargeSpeed: 540,
  /** A charge runs to a wall; this only stops one that somehow finds none. */
  chargeMax: 4,
  /** How high a charge reaches (a perch at 120 is over it; a jump from the floor, at about 109, is not). */
  chargeHeight: 112,
  waveSpeed: 430,
  waveLife: 1.7,
  waveHeight: 30,
  /** Its hammer stuck in the deck after a slam (last switch only), its claw jammed in a wall (longer with its legs in the net), and spun round by a perfect brace. */
  stuck: 2.8,
  wallStuck: 4.4,
  netStuck: 5.6,
  stagger: 3.6,
  /** With one switch off it has learned to brake this far short of a wall, unless its legs are in the net. */
  brakeAt: 190,
  brake: 0.7,
  /** Throwing a switch: the hold, and how far from its body he can stand. */
  pull: 0.7,
  pullReach: 58,
  /** A pause behind its shield after an attack that opened nothing. */
  recover: 0.8,
  /** The last switch: how long after a slam or charge the loose shield can still be torn off, from how far, and the hold. */
  tearWindow: 1.5,
  tearRange: 420,
  tearHold: 0.2,
  rest: 0.9,
  halfW: 42,
  height: 118,
};
/** The Array Warden: the keeper's body and attacks, but blind. It goes to what it hears, and its charging dock is at the far end. */
export const WARDEN = {
  speed: 90,
  wanderSpeed: 45,
  lureSpeed: 130,
  /** On foot faster than this is heard (a half-tilted stick stays under it), from this near. */
  quietSpeed: 150,
  hears: 460,
  loseAfter: 1.2,
  sweep: 2.4,
  chargeMax: 1.3,
  recover: 0.9,
  /** Only staggered after a perfect brace. */
  dazed: 1,
  /** From the second step: how long it stands at a blaring speaker before it knocks it over. */
  smashAfter: 1.4,
  /** It never charges from farther than this, so its wind-up is always on screen. */
  chargeTo: 460,
  // Its hunched back is low enough to vault: a diver this far off the floor passes over it.
  vault: 70,
  /** Going after a sound, it settles into its dock when it comes this close. */
  dock: 24,
};
/** The old speaker cabinets in the Warden's room. */
export const SPEAKER = {
  switchHold: 0.7,
  /** Long enough for the Warden to cross from one speaker to the next. */
  blare: 7.5,
  /** The Warden hears one from this far. */
  carry: 720,
  recover: 10,
  /** This close to a blaring speaker the Warden hears nothing else. */
  near: 120,
  /** The Warden stops this far short of a speaker. */
  reach: 50,
  halfW: 22,
  height: 84,
};

/** What happens when an attack reaches Kestrel ('hit': he is knocked over). */
export type HitResult = 'perfect' | 'block' | 'hit';

/**
 * The guard plate only covers the front. A perfect brace (raised just before
 * the hit) turns any blockable attack. The keeper's shockwave rolls under the
 * guard: it has to be jumped.
 */
export function resolveHit(o: { attack: 'lunge' | 'bolt' | 'slam' | 'charge' | 'touch'; braced: boolean; braceAge: number; face: number; fromX: number; x: number }): HitResult {
  if (o.attack === 'slam' || o.attack === 'touch') return 'hit';
  if (!o.braced) return 'hit';
  const fromFront = (o.fromX - o.x) * o.face >= -6;
  if (!fromFront) return 'hit';
  return o.braceAge <= BRACE.perfect ? 'perfect' : 'block';
}

/** Steam or bilge water in a wreck: the suit seals itself, a few seconds after the last knock (a full suit in about 12 s). */
export const SUIT_CALM = 4;
export const SUIT_MEND = 0.08;
export function mendSuit(suit: number, calm: number, dt: number): number {
  return calm >= SUIT_CALM ? Math.min(1, suit + SUIT_MEND * dt) : suit;
}

/** A foe placed in a section, and the room (by its order) it guards. */
export interface FoeSpawn {
  id: string;
  kind: FoeKind;
  x: number;
  y: number;
  room: number;
  /** A boss with its own brain (the hull keeper has none). */
  boss?: 'warden';
  /** A boss's walls: how far left and right its body can go. */
  arena?: [number, number];
}

/** A section's state in the save (optional: an old save has none). */
export interface SectionSave {
  taken: string[];
}
export const KEEPER_BEATEN = 'k';

export function keeperBeaten(sec: SectionSave | undefined): boolean {
  return !!sec?.taken.includes(KEEPER_BEATEN);
}

/** Who is up and about in a section this visit: every small machine, and the keeper only until it is stopped. */
export function foesFor(spawns: FoeSpawn[], sec: SectionSave | undefined): FoeSpawn[] {
  return spawns.filter((s) => !(s.kind === 'keeper' && keeperBeaten(sec)));
}

/** The engine room door in the Corvina's hold opens with the catch net (and combat switched on). */
export function engineDoorOpen(save: Pick<SaveData, 'gear'>, on = true): boolean {
  return on && save.gear.includes('rivet');
}
