import type { SaveData } from './state';

/**
 * Phase 19: combat inside the wrecks (Colin, Nov 22, 2026). The rules only,
 * no drawing, so they can be checked in Node and tuned in one place.
 *
 *  - On foot, inside infested wreck sections only (the first is the Corvina's
 *    engine room). Never while swimming; never the sea's wildlife.
 *  - Kestrel's health is his suit integrity (the ring on the dive watch).
 *    Hits crack it; out of a fight it seals itself again.
 *  - Losing is gentle: a blackout, then awake at the last safe lamp he
 *    passed (or the section's door), keeping everything.
 *  - The hull keeper stays beaten once beaten (saved); the small machines
 *    rebuild themselves every time Kestrel comes back in.
 *
 * Every number is here so Colin's notes after playing are one edit away.
 * `combatOn()` is the switch: `?combat=off` in the address closes the engine
 * room door again without touching anything else.
 */

export type FoeKind = 'tick' | 'drone' | 'keeper' | 'spider';

/** The switch. Off: the engine room door stays shut and no foe is ever made. */
export function combatOn(search: string = typeof location !== 'undefined' ? location.search : ''): boolean {
  return new URLSearchParams(search).get('combat') !== 'off';
}

/** The Rivet driver RD-1 on Kestrel's forearm, and the upgraded RD-2 Automatic Rivet Carbine. */
export const RIVET = {
  /** Seconds between shots. */
  cooldown: 0.3,
  /** A press this long before the driver is ready still fires when it is. */
  buffer: 0.15,
  speed: 1250,
  range: 760,
  /** Soft aim: the nearest foe in front within this angle (radians) of level is aimed at. */
  aimCone: 1.0,
  damage: 1,
};
export const HITSTOP = {
  perfect: 0.055,
  down: 0.045,
};
export const RIVET_MK2 = {
  cooldown: 0.145,
  speed: 1520,
  range: 860,
  damage: 1.5,
};

/** Bracing behind the guard plate (hold Down). */
export const BRACE = {
  /** A brace raised this recently when a hit lands is a perfect brace: no harm, and the attacker is knocked back. */
  perfect: 0.22,
  /** Kestrel's height braced (crouched) and standing, for what passes over him. */
  lowHeight: 52,
  height: 84,
  /** How long the attacker reels after a perfect brace. */
  stun: 1.3,
};

/** After a hit Kestrel can't be hit again for a moment (he flickers). */
export const HURT_GRACE = 0.9;

/** How much suit integrity each attack takes (1 is a whole suit). */
export const DAMAGE: Record<string, number> = {
  lunge: 0.2,
  bolt: 0.22,
  slam: 0.28,
  charge: 0.3,
  touch: 0.1,
};

/**
 * A boss fight (the Hull Keeper and the Array Warden): three rounds of `roundHp`.
 * One opening can never take more than the round it is in: at the mark the core
 * slams shut, the boss roars (shoving Kestrel back, no harm) and the next round
 * starts. A round that goes `hintAfter` seconds without damage gets one hint.
 */
export const BOSS = { hp: 9, roundHp: 3, rounds: 3, hintAfter: 25, roar: 1.2, shove: 520, shoveReach: 320, openCone: 1.2 };

export const FOE_HP: Record<FoeKind, number> = { tick: 2, drone: 2, keeper: BOSS.hp, spider: 3 };

/** Timings of each foe's moves (seconds) and speeds (units/s). */
export const TICK = { sight: 360, speed: 150, tell: 0.55, lunge: 0.42, lungeSpeed: 640, lungeHop: 230, flipped: 1.1, rest: 0.6, height: 26, halfW: 16, climb: 680 };
export const SPIDER = { sight: 460, speed: 215, tell: 0.42, lunge: 0.36, lungeSpeed: 740, lungeHop: 290, flipped: 0.9, rest: 0.45, height: 32, halfW: 20, climb: 760 };
export const DRONE = { sight: 640, hover: 150, keepNear: 240, keepFar: 430, speed: 120, track: 0.75, lock: 0.4, boltSpeed: 720, cool: 1.1, rest: 1.4, halfW: 18 };
export const KEEPER = {
  speed: 90,
  /** Once its shield is torn off: faster on its feet, and wind-ups this much shorter (never under `windMin`). */
  quickSpeed: 120,
  quickWind: 0.8,
  windMin: 0.8,
  slamRange: 170,
  /** From round 2 it charges when Kestrel is further off than this. */
  chargeFrom: 220,
  // From round 2, after this many slams in a row it charges even from close (so a cornered diver still gets an opening).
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
  /** Core open after a slam, after a charge into a wall, and after a perfect brace. */
  stuck: 1.7,
  wallStuck: 2.2,
  stagger: 2.4,
  /** A pause behind its shield after an attack that opened nothing. */
  recover: 0.8,
  /** Round 3: how long after a slam or charge the loose shield can still be torn off, from how far, and the hold. */
  tearWindow: 1.5,
  tearRange: 420,
  tearHold: 0.2,
  rest: 0.9,
  halfW: 42,
  height: 118,
};
/** The Array Warden: the keeper's body and attacks, but blind. It hunts by listening. */
export const WARDEN = {
  speed: 90,
  wanderSpeed: 45,
  lureSpeed: 130,
  /** On foot faster than this is heard (a half-tilted stick stays under it). */
  quietSpeed: 150,
  loseAfter: 1.2,
  sweep: 2.4,
  chargeMax: 1.3,
  recover: 0.9,
  /** Core open after a speaker overloads beside it; only staggered (shut) after a perfect brace. */
  stunned: 2.6,
  dazed: 1,
  /** Round 3: how long it stands at a blaring speaker before it smashes it. */
  smashAfter: 1.4,
  /** It never charges from farther than this, so its wind-up is always on screen. */
  chargeTo: 460,
  // Its hunched back is low enough to vault: a diver this far off the floor passes over it.
  vault: 70,
};
/** The old speaker cabinets in the Warden's room. */
export const SPEAKER = {
  switchHold: 0.7,
  /** Long enough for the Warden to cross from its place to the farthest speaker. */
  blare: 7.5,
  recover: 10,
  /** A rivet into a blaring speaker with the Warden this close overloads it. */
  overloadRange: 120,
  /** The Warden stops this far short of a speaker. */
  reach: 50,
  halfW: 22,
  height: 84,
};

/** What happens when an attack reaches Kestrel. */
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

/** Suit integrity after a hit (blocked hits cost nothing). */
export function afterHit(suit: number, attack: keyof typeof DAMAGE, result: HitResult): number {
  if (result !== 'hit') return suit;
  return Math.max(0, suit - (DAMAGE[attack] ?? 0.2));
}

/**
 * Out of a fight the suit seals itself: once no foe has been awake and close
 * for CALM seconds it mends at MEND a second (a full suit in about 12 s).
 */
export const SUIT_CALM = 4;
export const SUIT_MEND = 0.08;
export function mendSuit(suit: number, calm: number, dt: number): number {
  return calm >= SUIT_CALM ? Math.min(1, suit + SUIT_MEND * dt) : suit;
}
/** Waking after a blackout in a fight: the suit is patched to this much. */
export const WAKE_SUIT = 0.6;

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

/**
 * Who is waiting in a section this visit: every small machine (they rebuild
 * themselves while Kestrel is away), and the keeper only until it is beaten.
 * After a blackout only the rooms from the safe lamp onward fill again.
 */
export function foesFor(spawns: FoeSpawn[], sec: SectionSave | undefined, fromRoom = 0): FoeSpawn[] {
  return spawns.filter((s) => s.room >= fromRoom && !(s.kind === 'keeper' && keeperBeaten(sec)));
}

/** Where to wake after a blackout: the furthest safe lamp reached this visit, else the door. */
export function wakePoint(door: { x: number; y: number }, lamps: { x: number; y: number; room: number }[], reached: number): { x: number; y: number; room: number } {
  const lit = lamps.filter((l) => l.room <= reached).sort((a, b) => b.room - a.room)[0];
  return lit ?? { ...door, room: 0 };
}

/** The engine room door in the Corvina's hold opens with the Rivet driver (and combat switched on). */
export function engineDoorOpen(save: Pick<SaveData, 'gear'>, on = true): boolean {
  return on && save.gear.includes('rivet');
}
