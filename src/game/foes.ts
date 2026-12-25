import { DOWN, MEND_REACH } from './helpers';
import { BOSS, BRACE, DRONE, KEEPER, NET, NET_WIDE, SPEAKER, SPIDER, TICK, WARDEN, resolveHit, type FoeKind, type FoeSpawn, type HitResult } from './combat';

/**
 * Phase 19: the hull keeper's machines, moving, and the net they are caught with. Plain
 * numbers (no drawing), so a chase can be stepped in Node. src/interior/foeArt.ts draws
 * them, src/interior/netArt.ts the net, and src/audio/director.ts voices the cues.
 *
 * Each machine telegraphs every attack with a pose, a glow and a sound before it lands
 * (a `cue` event goes out at the start of the tell), and each can be netted at its own
 * moment. At any other the net slides off:
 *
 *  - Rust tick: scuttles close, crouches and rattles (`tickTell`), then lunges along the
 *    floor. Jump it or brace; it lands on its back. Net it there.
 *  - Spider tick: the same, quicker and higher. Net it out of its pounce, or as it lands.
 *  - Weld drone: hovers out of reach, aims a sighting line that follows Kestrel and then
 *    holds still (`droneAim`), then fires a hot bolt. Net it while its vents are open
 *    afterwards, or send the bolt back with a perfect brace and it drops.
 *
 * The two big ones are puzzles, not catches: the net slides off them.
 *
 *  - Hull keeper: a heavy loader behind a scoop shield, switched off at three switches. It
 *    lifts its arm (`keeperWindSlam`) and slams a shockwave along the floor (jump it), or
 *    leans back hissing (`keeperWindCharge`) and charges. First switch, on its back: let it
 *    charge into a wall, and it is jammed there. Second: it has learned to brake, so throw
 *    the net round its legs as it charges. Last, on its chest behind the loose shield: tear
 *    that off (grapple, or one more wall), and its next slam leaves the hammer stuck.
 *    A perfect brace against a charge knocks it right round, its back to him.
 *  - Array warden: the same body, blind and worn out, and lost. It goes to what it hears.
 *    Lead it along its gallery to its charging dock, from speaker to speaker, and then with
 *    the noise Kestrel makes himself.
 *
 * A slam also shakes any ledge or crate within reach: jump it.
 */

/** Positions are in level units; y is the feet (tick, keeper) or the middle (drone). */
export interface Foe {
  id: string;
  kind: FoeKind;
  room: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  face: number;
  state: string;
  /** Seconds in the current state. */
  t: number;
  homeX: number;
  homeY: number;
  onGround: boolean;
  /** 1 just after the net lands, fading. */
  flash: number;
  /** The net slid off it, fading. */
  ping: number;
  /** Seconds before the next attack may start. */
  rest: number;
  /** The drone's sighting line target (world point). */
  aimX: number;
  aimY: number;
  /** A big machine that has been stopped for good, and the seconds since (for the art). */
  dead: boolean;
  deadT: number;
  /** Seconds since a net landed on it (-1: none). A small one lies under it for the rest of the visit (state 'caught'). */
  netT: number;
  /** On its way home: it trots along behind Kestrel for the rest of the visit. */
  won: boolean;
  // ---- Bosses only (kind 'keeper') ----
  boss?: 'warden';
  arena?: [number, number];
  /** The step of its puzzle, 1 to 3, and the last one announced. */
  round: number;
  told: number;
  /** Seconds the current opening or pause lasts. */
  hold: number;
  /** Seconds awake in this step, and whether its hint has gone out. */
  dry: number;
  hinted: boolean;
  /** Slams in a row since it last charged. */
  slams: number;
  /** The hull keeper's shield over its last switch ('none': the warden has no shield). */
  shield: 'none' | 'up' | 'loose' | 'gone';
  /** The net is round its legs: it can't brake. */
  tripped: boolean;
  /** Seconds left in which a loose shield can be torn off after an attack. */
  window: number;
  /** The warden's ears: the last sound's spot, and seconds since it. */
  hearX: number;
  hearY: number;
  heard: number;
  /** The speaker it is about to smash. */
  target: number;
  /** The warden, listening right beside a blaring speaker. */
  rapt: boolean;
}

/** One of the warden room's speaker cabinets; y is its foot. */
export interface Speaker {
  x: number;
  y: number;
  state: 'idle' | 'blare' | 'spent';
  t: number;
}

export interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  /** A drone's bolt, sent back by a perfect brace: it knocks down the small machine it hits. */
  returned?: boolean;
}

/** The net in the air, or being reeled back in after a miss. */
export interface Net {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  /** Missed: where he started to reel it in from. */
  back: { x: number; y: number } | null;
}

export interface Wave {
  x: number;
  y: number;
  dir: number;
  life: number;
}

/** What the level can tell the machines. */
export interface FoeWorld {
  tile: number;
  solid(x: number, y: number): boolean;
  clear(ax: number, ay: number, bx: number, by: number): boolean;
  /** Bilge water at this point: no machine goes where he couldn't fetch it. */
  wet?(x: number, y: number): boolean;
  /** Break a loose crate at this point (bosses barge through them): its middle, or null. */
  smash?(x: number, y: number): { x: number; y: number } | null;
}

/** Kestrel as the machines see him (set by the interior each frame). */
export interface Hero {
  x: number;
  y: number;
  face: number;
  onGround: boolean;
  braced: boolean;
  /** Seconds since the brace was raised (a perfect brace is a fresh one). */
  braceAge: number;
  /** Seconds left of the grace after a hit (no new hits land). */
  grace: number;
  /** Stick or key tilt (-1 up .. 1 down), for a throw with nothing to aim at. */
  aimTilt?: number;
  /** How fast he is moving, and whether the grapple is out (what the warden hears). */
  vx?: number;
  grappling?: boolean;
}

export type FoeCue =
  | 'tickTell' | 'tickLunge' | 'tickLand'
  | 'droneAim' | 'droneFire' | 'droneCool'
  | 'keeperWindSlam' | 'keeperSlam' | 'keeperWindCharge' | 'keeperCharge' | 'keeperWall' | 'keeperOpen'
  | 'keeperBrake' | 'keeperRoar' | 'crate' | 'crack' | 'tear' | 'pull' | 'speakerOn' | 'unheard' | 'blare' | 'speakerOff' | 'speakerSmash' | 'docked'
  | 'throw' | 'netMiss' | 'slip' | 'caught' | 'keeperDown' | 'block' | 'perfect' | 'wake' | 'tipped' | 'mended';

export type FoeEvent =
  | { type: 'cue'; cue: FoeCue; x: number; y: number; kind?: FoeKind }
  | { type: 'hurt'; attack: 'lunge' | 'bolt' | 'slam' | 'charge'; result: HitResult; fromX: number; push: number }
  /** A boss round starting (teach its rule), or a stuck round (say exactly what to do). */
  | { type: 'round'; n: number; boss: 'keeper' | 'warden'; shield: Foe['shield'] }
  | { type: 'hint'; n: number; boss: 'keeper' | 'warden'; shield: Foe['shield'] }
  /** Pushed back by a roar: no harm. */
  | { type: 'shove'; fromX: number; push: number };

const GRAV = 1800;
/** A drone lying on the floor: its middle is this far above it. */
const DRONE_REST = 15;

export function makeFoe(s: FoeSpawn): Foe {
  return {
    id: s.id, kind: s.kind, room: s.room, x: s.x, y: s.kind === 'drone' ? s.y - DRONE.hover : s.y, vx: 0, vy: 0, face: -1,
    state: 'idle', t: 0, homeX: s.x, homeY: s.kind === 'drone' ? s.y - DRONE.hover : s.y, onGround: s.kind !== 'drone', flash: 0, ping: 0,
    rest: 0.4 + (s.x % 7) * 0.08, aimX: 0, aimY: 0, dead: false, deadT: 0, netT: -1, won: false,
    boss: s.boss, arena: s.arena, round: 1, told: 0, hold: 0, dry: 0, hinted: false, slams: 0, shield: s.kind === 'keeper' && !s.boss ? 'up' : 'none', tripped: false, window: 0,
    hearX: s.x, hearY: s.y, heard: 99, target: -1, rapt: false,
  };
}

/** The room a machine takes up: [x0, y0, x1, y1]. */
export function foeBox(f: Foe): [number, number, number, number] {
  if (f.kind === 'tick') return [f.x - TICK.halfW, f.y - TICK.height, f.x + TICK.halfW, f.y];
  if (f.kind === 'spider') return [f.x - SPIDER.halfW, f.y - SPIDER.height, f.x + SPIDER.halfW, f.y];
  if (f.kind === 'drone') return [f.x - DRONE.halfW, f.y - 16, f.x + DRONE.halfW, f.y + 16];
  return [f.x - KEEPER.halfW, f.y - KEEPER.height, f.x + KEEPER.halfW, f.y];
}

/** Will the net hold it right now? (Otherwise it slides off.) The big ones are too strong for it, but the keeper can be tripped. */
export function catchable(f: Foe): boolean {
  if (f.dead || f.state === 'caught') return false;
  if (f.kind === 'tick') return f.state === 'flipped';
  if (f.kind === 'spider') return f.state === 'lunge' || f.state === 'flipped';
  if (f.kind === 'drone') return f.state === 'cool' || f.state === 'flipped';
  return !f.boss && f.round === 2 && !f.tripped && (f.state === 'windCharge' || f.state === 'charge');
}

/** The hull keeper's wind-ups and walk, quicker once its shield is gone. */
export const windTime = (f: Foe, base: number): number => (f.shield === 'gone' ? Math.max(KEEPER.windMin, base * KEEPER.quickWind) : base);

const inBox = (b: [number, number, number, number], x: number, y: number, pad = 0) => x >= b[0] - pad && x <= b[2] + pad && y >= b[1] - pad && y <= b[3] + pad;

/** Does a circle reach into this box? */
const touches = (b: [number, number, number, number], x: number, y: number, r: number) =>
  (x - Math.max(b[0], Math.min(b[2], x))) ** 2 + (y - Math.max(b[1], Math.min(b[3], y))) ** 2 <= r * r;
/** The point the net is thrown at. */
function middle(f: Foe): [number, number] {
  const b = foeBox(f);
  return [(b[0] + b[2]) / 2, f.kind === 'keeper' ? f.y - 70 : (b[1] + b[3]) / 2];
}

export class FoeField {
  foes: Foe[] = [];
  /** The ones on their way home, this visit. */
  friends: Foe[] = [];
  shots: Shot[] = [];
  net: Net | null = null;
  waves: Wave[] = [];
  /** The room Kestrel is in (by the safe lamps), and the furthest reached this visit. */
  heroRoom = 0;
  reached = 0;
  /** He has the wide net. */
  wide = false;
  private cool = 0;
  private queued = 0;
  /** The warden's room: where its speakers stand, how they are now, and the last one switched on. */
  speakerSpots: { x: number; y: number }[] = [];
  speakers: Speaker[] = [];
  /** The warden's charging dock (its foot), at the far end. */
  dock: { x: number; y: number } | null = null;
  private lure = -1;
  private beat = 0;
  /** Did Kestrel make a noise this frame, and was he on the floor last frame? */
  private loud = false;
  private wasGround = true;
  /** The angle of the last throw (his arm follows it), and how long ago. */
  aim = 0;
  aimT = 9;

  constructor(private readonly world: FoeWorld, private readonly roomStarts: number[]) {}

  reset(spawns: FoeSpawn[]): void {
    this.foes = spawns.map(makeFoe);
    this.shots = [];
    this.net = null;
    this.waves = [];
    this.cool = 0;
    this.queued = 0;
    this.speakers = this.speakerSpots.map((s) => ({ x: s.x, y: s.y, state: 'idle', t: 0 }));
    this.lure = -1;
    this.wasGround = true;
  }

  /** The big machine that is up right now, if one is. */
  get boss(): Foe | null {
    return this.foes.find((f) => f.kind === 'keeper' && !f.dead && f.state !== 'idle') ?? null;
  }

  /** Is this foe's room (or a warden's whole gallery, on its own deck) the one Kestrel is in? */
  private awake(f: Foe, hero: Hero): boolean {
    if (f.boss === 'warden' && f.arena) return hero.x >= f.arena[0] && hero.x < f.arena[1] && hero.y > f.homeY - 260 && hero.y < f.homeY + 40;
    return f.room === this.heroRoom;
  }

  /** Switch a speaker on. */
  switchOn(i: number, ev: FoeEvent[]): void {
    const s = this.speakers[i];
    if (!s || s.state !== 'idle') return;
    s.state = 'blare';
    s.t = 0;
    this.lure = i;
    this.beat = 0;
    ev.push({ type: 'cue', cue: 'speakerOn', x: s.x, y: s.y - 50 });
    const w = this.boss;
    if (w?.boss && Math.abs(w.x - s.x) > SPEAKER.carry) ev.push({ type: 'cue', cue: 'unheard', x: s.x, y: s.y - 50 });
  }

  /** The speaker the warden should be going to: the last switched on that still blares and that it can hear from `x`. */
  private blaring(x?: number): number {
    const on = (s: Speaker | undefined) => s?.state === 'blare' && (x === undefined || Math.abs(s.x - x) <= SPEAKER.carry);
    if (on(this.speakers[this.lure])) return this.lure;
    return this.speakers.findIndex(on);
  }

  private spend(s: Speaker): void {
    s.state = 'spent';
    s.t = 0;
  }

  /** The machine under a net within reach, if there is one. */
  netted(hero: { x: number; y: number }): Foe | null {
    return this.foes.find((f) => f.state === 'caught' && Math.abs(f.x - hero.x) < MEND_REACH && Math.abs(f.y - hero.y) < 60) ?? null;
  }

  /** Out from under the net, mended: it gets up on Kestrel's side. */
  mend(f: Foe, ev: FoeEvent[]): void {
    this.foes = this.foes.filter((q) => q !== f);
    f.netT = -1;
    f.won = true;
    f.state = 'follow';
    f.t = 0;
    f.vx = 0;
    f.vy = f.kind === 'keeper' ? 0 : -160;
    f.dead = false;
    this.friends.push(f);
    ev.push({ type: 'cue', cue: 'mended', x: f.x, y: f.y, kind: f.kind });
  }

  /** Knocked down by a brace, for this long. */
  private tip(f: Foe, secs: number, ev: FoeEvent[]): void {
    f.state = 'flipped';
    f.t = 0;
    f.hold = secs;
    ev.push({ type: 'cue', cue: 'tipped', x: f.x, y: f.y, kind: f.kind });
  }

  /** One on its way home keeps up with him, hopping over what is in its way (the big one walks through it). */
  private follow(f: Foe, i: number, dt: number, hero: Hero, ev: FoeEvent[]): void {
    f.t += dt;
    f.flash = Math.max(0, f.flash - dt * 4);
    if (f.kind === 'keeper') {
      const d = hero.x - f.x;
      f.vx = Math.abs(d) > 150 ? Math.sign(d) * KEEPER.speed * 1.6 : 0;
      if (f.vx) f.face = d > 0 ? 1 : -1;
      this.walk(f, dt, KEEPER.halfW, -Infinity, Infinity, ev);
      return;
    }
    const back = 58 + i * 40;
    const dx = hero.x - hero.face * back - f.x;
    if (f.kind === 'drone') {
      const k = Math.min(1, dt * 1.8);
      f.vx = dx * 1.8;
      f.x += dx * k;
      f.y += (hero.y - 92 - i * 14 + Math.sin(f.t * 2) * 5 - f.y) * k;
      f.face = hero.x >= f.x ? 1 : -1;
      return;
    }
    const cfg = f.kind === 'spider' ? SPIDER : TICK;
    const want = Math.abs(dx) < 14 ? 0 : Math.max(-1, Math.min(1, dx / 70)) * cfg.speed * 1.5;
    f.vx += (want - f.vx) * Math.min(1, dt * 8);
    if (Math.abs(f.vx) > 12) f.face = f.vx > 0 ? 1 : -1;
    const wish = f.vx;
    if (this.walk(f, dt, cfg.halfW, -Infinity, Infinity) && f.onGround) {
      f.vy = -cfg.climb;
      f.vx = wish;
    }
    // It couldn't make a jump that he did: it scrambles out beside him.
    if (hero.onGround && this.world.wet?.(f.x, f.y - 10)) {
      f.x = hero.x;
      f.y = hero.y;
      f.vx = f.vy = 0;
    }
  }

  /** One of the big ones, switched off and folded up: near enough to wake for the walk home? (The warden stays in its dock.) */
  asleep(hero: { x: number; y: number }): Foe | null {
    return this.foes.find((f) => f.kind === 'keeper' && !f.boss && f.dead && f.deadT > 1.6 && Math.abs(f.x - hero.x) < KEEPER.halfW + 60 && Math.abs(f.y - hero.y) < 60) ?? null;
  }

  /** Can he reach the switch it is showing? Two on its back, then the one on its chest once the shield is off. */
  canPull(hero: { x: number; y: number }): boolean {
    const f = this.boss;
    if (!f || f.boss || (f.state !== 'stuck' && f.state !== 'stagger')) return false;
    const dx = (hero.x - f.x) * f.face;
    // From the floor, or from the low step beside it: the switches are at chest height.
    if (Math.abs(dx) > KEEPER.halfW + KEEPER.pullReach || hero.y > f.y + 30 || hero.y < f.y - 84) return false;
    return f.round < BOSS.rounds ? dx < 0 : f.shield === 'gone' && dx > 0;
  }

  /** Off it goes. The last one sends the keeper to sleep. */
  pull(hero: { x: number; y: number }, ev: FoeEvent[]): void {
    const f = this.boss;
    if (!f || !this.canPull(hero)) return;
    ev.push({ type: 'cue', cue: 'pull', x: f.x + (f.round < BOSS.rounds ? -f.face : f.face) * 34, y: f.y - 78 });
    f.flash = 1;
    f.netT = -1;
    f.tripped = false;
    if (f.round >= BOSS.rounds) this.sleep(f, ev);
    else this.nextRound(f, ev);
  }

  /** A big one is done: it folds up and sleeps. */
  private sleep(f: Foe, ev: FoeEvent[]): void {
    f.dead = true;
    f.deadT = 0;
    f.vx = 0;
    f.rapt = false;
    this.waves = [];
    ev.push({ type: 'cue', cue: 'keeperDown', x: f.x, y: f.y, kind: f.kind });
  }

  /** Is the loose shield there to be torn off, and in the grapple's reach from here? */
  canTear(hero: { x: number; y: number }): boolean {
    const f = this.boss;
    if (!f || f.boss || f.shield !== 'loose' || !(f.window > 0 || f.state === 'windSlam' || f.state === 'windCharge')) return false;
    const hx = hero.x;
    const hy = hero.y - 60;
    return Math.hypot(f.x - hx, f.y - 70 - hy) <= KEEPER.tearRange && this.world.clear(hx, hy, f.x, f.y - 70);
  }

  /** The grapple rips the shield away. */
  tear(ev: FoeEvent[]): void {
    const f = this.boss;
    if (!f || f.shield !== 'loose') return;
    this.dropShield(f, ev);
    f.state = 'recover';
    f.t = 0;
    f.hold = KEEPER.recover;
    f.vx = 0;
  }

  private dropShield(f: Foe, ev: FoeEvent[]): void {
    f.shield = 'gone';
    f.window = 0;
    // The way to the last switch changes now: say so.
    f.told = 0;
    f.dry = 0;
    f.hinted = false;
    ev.push({ type: 'cue', cue: 'tear', x: f.x + f.face * 30, y: f.y - 66 });
  }

  /** Which room an x is in: the last safe lamp at or before it. */
  roomOf(x: number): number {
    let r = 0;
    this.roomStarts.forEach((sx, i) => {
      if (x >= sx) r = i;
    });
    return r;
  }
  private roomEnd(room: number): number {
    return this.roomStarts[room + 1] ?? Infinity;
  }

  get alive(): Foe[] {
    return this.foes.filter((f) => !f.dead);
  }

  /** Let go of the net (kept a moment if the last one isn't back yet). */
  throwNet(): void {
    this.queued = NET.buffer;
  }
  /** Is the net in his hand? */
  get ready(): boolean {
    return !this.net && this.cool <= 0;
  }
  private get reach(): { range: number; radius: number; again: number } {
    return this.wide ? NET_WIDE : NET;
  }

  step(dt: number, hero: Hero, ev: FoeEvent[]): void {
    const room = this.roomOf(hero.x);
    this.heroRoom = room;
    if (room > this.reached) this.reached = room;
    this.cool = Math.max(0, this.cool - dt);
    this.queued = Math.max(0, this.queued - dt);
    this.aimT += dt;
    if (this.queued > 0 && this.ready) {
      this.launch(hero, ev);
      this.queued = 0;
    }
    // What the warden can hear: running (or any walk faster than a creep), a landing, the grapple. A net is quiet.
    this.loud = !!hero.grappling || (hero.onGround && (!this.wasGround || Math.abs(hero.vx ?? 0) > WARDEN.quietSpeed));
    this.wasGround = hero.onGround;
    for (const s of this.speakers) {
      if (s.state === 'idle') continue;
      s.t += dt;
      if (s.state === 'blare' && s.t >= SPEAKER.blare) this.spend(s);
      else if (s.state === 'spent' && s.t >= SPEAKER.recover) s.state = 'idle';
    }
    const lure = this.speakers[this.blaring()];
    if (lure) {
      this.beat -= dt;
      if (this.beat <= 0) {
        this.beat = 0.7;
        ev.push({ type: 'cue', cue: 'blare', x: lure.x, y: lure.y - 50 });
      }
    }
    for (const f of this.foes) {
      f.flash = Math.max(0, f.flash - dt * 4);
      f.ping = Math.max(0, f.ping - dt * 5);
      if (f.netT >= 0) f.netT += dt;
      if (f.dead) {
        f.deadT += dt;
        continue;
      }
      const awake = this.awake(f, hero);
      if (awake && f.state === 'idle') {
        f.state = f.boss ? 'listen' : f.kind === 'keeper' ? 'walk' : f.kind === 'drone' ? 'hover' : 'chase';
        f.t = 0;
        if (f.kind === 'keeper') ev.push({ type: 'cue', cue: 'wake', x: f.x, y: f.y, kind: f.kind });
      } else if (!awake && f.state !== 'idle' && !['lunge', 'charge', 'slam', 'flipped', 'caught'].includes(f.state)) {
        f.state = 'idle';
        f.t = 0;
      }
      f.t += dt;
      f.rest = Math.max(0, f.rest - dt);
      if (f.kind === 'tick' || f.kind === 'spider') this.tick(f, dt, hero, ev);
      else if (f.kind === 'drone') this.drone(f, dt, hero, ev);
      else {
        if (awake) this.fight(f, dt, ev);
        if (f.boss === 'warden') this.warden(f, dt, hero, awake, ev);
        else this.keeper(f, dt, hero, ev);
      }
    }
    this.friends.forEach((f, i) => this.follow(f, i, dt, hero, ev));
    this.moveNet(dt, hero, ev);
    this.moveShots(dt, hero, ev);
    this.moveWaves(dt, hero, ev);
  }

  // ---- The net ----

  /** Where it leaves his hand. */
  hand(hero: Hero): { x: number; y: number } {
    return { x: hero.x + hero.face * 26, y: hero.y - 70 };
  }

  private launch(hero: Hero, ev: FoeEvent[]): void {
    let m = this.hand(hero);
    const { range } = this.reach;
    // At a machine in sight: one it would hold before one it would slide off, then the nearest.
    // One it would hold is aimed at behind him too (he has just jumped it): he turns to throw.
    let best: Foe | null = null;
    let bestD = Infinity;
    for (const f of this.alive) {
      if (f.state === 'caught') continue;
      const [tx, ty] = middle(f);
      const dx = tx - m.x;
      const d = Math.hypot(dx, ty - m.y);
      // The keeper in full charge runs onto the net: it can be thrown while it is still a way off.
      const near = f.kind === 'keeper' && f.state === 'charge' && f.vx * dx < 0 ? range * 1.7 : range + 40;
      if (d > near || (dx * hero.face <= 0 && d > 50 && !catchable(f)) || Math.abs(Math.atan2(ty - m.y, Math.abs(dx))) > NET.aimCone) continue;
      if (!this.world.clear(m.x, m.y, tx, ty)) continue;
      const score = d + (catchable(f) ? 0 : 1000);
      if (score < bestD) {
        bestD = score;
        best = f;
      }
    }
    let dx = hero.face * range * 0.8;
    let dy = hero.aimTilt && hero.aimTilt < -0.35 ? -130 : 44;
    let time = (range * 0.8) / NET.speed;
    if (best) {
      const [tx, ty] = middle(best);
      m = this.hand({ ...hero, face: tx >= hero.x ? 1 : -1 });
      dx = tx - m.x;
      dy = ty - m.y;
      time = Math.max(0.08, Math.hypot(dx, dy) / NET.speed);
      // One that is moving is met where it will be (on its back it slides to a stop).
      for (let i = 0; i < 2; i++) {
        dx = tx + best.vx * (best.state === 'flipped' ? (1 - Math.exp(-9 * time)) / 9 : time) - m.x;
        time = Math.max(0.08, Math.hypot(dx, dy) / NET.speed);
      }
    }
    // Lobbed: it goes up a little and comes down on them.
    const vx = dx / time;
    const vy = dy / time - (NET.gravity * time) / 2;
    this.aim = Math.atan2(vy, vx);
    this.aimT = 0;
    this.net = { x: m.x, y: m.y, vx, vy, t: 0, life: range / NET.speed + 0.12, back: null };
    ev.push({ type: 'cue', cue: 'throw', x: m.x, y: m.y });
  }

  /** How wide the net is open now. */
  netRadius(n: Net): number {
    return 8 + (this.reach.radius - 8) * Math.min(1, n.t / NET.opens);
  }

  private moveNet(dt: number, hero: Hero, ev: FoeEvent[]): void {
    const n = this.net;
    if (!n) return;
    n.t += dt;
    if (n.back) {
      // Reeled in, hand over hand.
      const h = this.hand(hero);
      const k = 1 - this.cool / this.reach.again;
      n.x = n.back.x + (h.x - n.back.x) * k;
      n.y = n.back.y + (h.y - n.back.y) * k;
      if (this.cool <= 0) this.net = null;
      return;
    }
    n.life -= dt;
    const steps = Math.max(1, Math.ceil((Math.hypot(n.vx, n.vy) * dt) / 8));
    for (let k = 0; k < steps; k++) {
      n.vy += (NET.gravity * dt) / steps;
      n.x += (n.vx * dt) / steps;
      n.y += (n.vy * dt) / steps;
      const r = this.netRadius(n);
      const hit = this.foes.filter((f) => !f.dead && f.state !== 'caught' && touches(foeBox(f), n.x, n.y, r));
      const f = hit.find(catchable) ?? hit[0];
      if (f) {
        if (catchable(f)) this.caught(f, ev);
        else {
          f.ping = 1;
          this.missed(n, 'slip', ev, f.kind);
        }
        return;
      }
      if (this.world.solid(n.x, n.y)) {
        this.missed(n, 'netMiss', ev);
        return;
      }
    }
    if (n.life <= 0) this.missed(n, 'netMiss', ev);
  }

  private missed(n: Net, cue: 'slip' | 'netMiss', ev: FoeEvent[], kind?: FoeKind): void {
    n.back = { x: n.x, y: n.y };
    this.cool = this.reach.again;
    ev.push({ type: 'cue', cue, x: n.x, y: n.y, kind });
  }

  private caught(f: Foe, ev: FoeEvent[]): void {
    this.net = null;
    this.cool = NET.after;
    f.netT = 0;
    f.flash = 1;
    // Round the keeper's legs: it goes on, and can't stop.
    if (f.kind === 'keeper') f.tripped = true;
    else {
      f.vx *= 0.25;
      f.state = 'caught';
      f.t = 0;
    }
    ev.push({ type: 'cue', cue: 'caught', x: f.x, y: f.y, kind: f.kind });
  }

  // ---- The drones' bolts ----

  private moveShots(dt: number, hero: Hero, ev: FoeEvent[]): void {
    const keep: Shot[] = [];
    for (const s of this.shots) {
      s.life -= dt;
      let gone = s.life <= 0;
      // Sub-steps so a fast bolt can't skip through a crate.
      const n = Math.max(1, Math.ceil((Math.hypot(s.vx, s.vy) * dt) / 10));
      for (let k = 0; k < n && !gone; k++) {
        s.x += (s.vx * dt) / n;
        s.y += (s.vy * dt) / n;
        if (this.world.solid(s.x, s.y)) {
          gone = true;
          ev.push({ type: 'cue', cue: 'block', x: s.x, y: s.y });
          break;
        }
        if (s.returned) {
          const f = this.foes.find((q) => !q.dead && q.state !== 'caught' && inBox(foeBox(q), s.x, s.y, 2));
          if (!f) continue;
          gone = true;
          f.flash = 1;
          if (f.kind === 'keeper') ev.push({ type: 'cue', cue: 'block', x: s.x, y: s.y });
          else this.tip(f, DOWN.perfect, ev);
        } else if (hero.grace <= 0) {
          // A guard raised just in time meets a bolt aimed at his chest; he has not ducked under it yet.
          const h = hero.braced && hero.braceAge > BRACE.perfect ? BRACE.lowHeight : BRACE.height;
          if (s.x > hero.x - 14 && s.x < hero.x + 14 && s.y > hero.y - h && s.y < hero.y) {
            const r = resolveHit({ attack: 'bolt', braced: hero.braced, braceAge: hero.braceAge, face: hero.face, fromX: s.x - s.vx * 0.05, x: hero.x });
            if (r === 'perfect') {
              // Sent straight back where it came from.
              s.vx = -s.vx * 1.15;
              s.vy = -s.vy * 1.15;
              s.returned = true;
              s.life = 1;
              ev.push({ type: 'cue', cue: 'perfect', x: s.x, y: s.y });
            } else {
              gone = true;
              ev.push({ type: 'hurt', attack: 'bolt', result: r, fromX: s.x - s.vx * 0.05, push: r === 'hit' ? 280 : 120 });
            }
            break;
          }
        }
      }
      if (!gone) keep.push(s);
    }
    this.shots = keep;
  }

  /** One switch off: it shudders, shoves him clear, and has a new rule. */
  private nextRound(f: Foe, ev: FoeEvent[]): void {
    f.round++;
    f.state = 'roar';
    f.t = 0;
    f.hold = BOSS.roar;
    f.vx = 0;
    f.dry = 0;
    f.hinted = false;
    f.window = 0;
    f.slams = 0;
    f.shield = f.round >= BOSS.rounds ? 'loose' : 'up';
    this.waves = [];
    ev.push({ type: 'cue', cue: 'keeperRoar', x: f.x, y: f.y - 60 });
    ev.push({ type: 'shove', fromX: f.x, push: BOSS.shove });
  }

  /** While a big one is awake: announce a new step, and hint once if a step drags on. */
  private fight(f: Foe, dt: number, ev: FoeEvent[]): void {
    const boss = f.boss ?? 'keeper';
    this.reached = Math.max(this.reached, f.room);
    if (f.told !== f.round) {
      f.told = f.round;
      ev.push({ type: 'round', n: f.round, boss, shield: f.shield });
    }
    f.dry += dt;
    if (!f.hinted && f.dry >= BOSS.hintAfter) {
      f.hinted = true;
      ev.push({ type: 'hint', n: f.round, boss, shield: f.shield });
    }
  }

  /** Straight down from here, is there water before there is a floor? */
  overWater(x: number, y: number): boolean {
    const T = this.world.tile;
    if (!this.world.wet) return false;
    for (let k = 0; k < 40; k++) {
      if (this.world.solid(x, y + k * T)) return false;
      if (this.world.wet(x, y + k * T)) return true;
    }
    return false;
  }

  /** The nearest place beside it with a floor below, his side first. */
  private ashore(f: Foe, hero: Hero): number {
    const T = this.world.tile;
    const side = hero.x >= f.x ? 1 : -1;
    for (let k = 1; k <= 14; k++) {
      for (const s of [side, -side]) if (!this.overWater(f.x + s * k * T, f.y)) return f.x + s * (k + 0.6) * T;
    }
    return f.x;
  }

  // ---- Movement on the floor (ticks and the keeper) ----

  private walk(f: Foe, dt: number, halfW: number, minX: number, maxX: number, ev?: FoeEvent[]): boolean {
    const T = this.world.tile;
    let blocked = false;
    const nx = f.x + f.vx * dt;
    const ahead = nx + Math.sign(f.vx) * halfW;
    // A boss goes straight through loose crates (every one its body meets).
    if (ev && f.vx !== 0 && this.world.smash) {
      for (let h = 10; h < KEEPER.height; h += T) {
        const c = this.world.smash(ahead, f.y - h);
        if (c) ev.push({ type: 'cue', cue: 'crate', x: c.x, y: c.y });
      }
    }
    if (f.vx !== 0 && (this.world.solid(ahead, f.y - 10) || nx < minX || nx > maxX)) {
      blocked = true;
      f.vx = 0;
    } else f.x = nx;
    f.vy = Math.min(900, f.vy + GRAV * dt);
    const ny = f.y + f.vy * dt;
    f.onGround = false;
    if (f.vy >= 0 && (this.world.solid(f.x - halfW * 0.6, ny) || this.world.solid(f.x + halfW * 0.6, ny))) {
      f.y = Math.floor(ny / T) * T;
      f.vy = 0;
      f.onGround = true;
    } else f.y = ny;
    return blocked;
  }

  private bounds(f: Foe, halfW: number): [number, number] {
    const T = this.world.tile;
    return [Math.max(this.roomStarts[f.room] - 2 * T, T + halfW), this.roomEnd(f.room) + 2 * T];
  }

  private tick(f: Foe, dt: number, hero: Hero, ev: FoeEvent[]): void {
    const cfg = f.kind === 'spider' ? SPIDER : TICK;
    const [minX, maxX] = this.bounds(f, cfg.halfW);
    const dx = hero.x - f.x;
    switch (f.state) {
      case 'idle':
        // Scuttling about its patch, picking at the rust.
        f.vx = Math.sin(f.t * 1.3 + f.homeX) * 40;
        if (Math.abs(f.x - f.homeX) > 50) f.vx = Math.sign(f.homeX - f.x) * 40;
        break;
      case 'chase': {
        f.face = dx >= 0 ? 1 : -1;
        // It keeps its distance in the open, but comes on (and over) when a crate stands between them.
        const open = this.world.clear(f.x, f.y - 12, hero.x, hero.y - 12);
        const want = !open || Math.abs(dx) > 150 ? f.face * cfg.speed : Math.abs(dx) < 90 ? -f.face * cfg.speed * 0.6 : 0;
        f.vx += (want - f.vx) * Math.min(1, dt * 8);
        // Only lunge along a clear floor (never into a crate between them).
        if (f.rest <= 0 && Math.abs(dx) < (f.kind === 'spider' ? 320 : 260) && hero.y - f.y > -60 && hero.y - f.y < 100 && f.onGround && this.world.clear(f.x, f.y - 12, hero.x, hero.y - 30)) {
          f.state = 'tell';
          f.t = 0;
          f.vx = 0;
          ev.push({ type: 'cue', cue: 'tickTell', x: f.x, y: f.y, kind: f.kind });
        }
        break;
      }
      case 'tell':
        f.vx = 0;
        if (f.t >= cfg.tell) {
          f.state = 'lunge';
          f.t = 0;
          f.vx = f.face * cfg.lungeSpeed;
          f.vy = -cfg.lungeHop;
          f.onGround = false;
          ev.push({ type: 'cue', cue: 'tickLunge', x: f.x, y: f.y, kind: f.kind });
        }
        break;
      case 'lunge':
        if (hero.grace <= 0 && Math.abs(hero.x - f.x) < cfg.halfW + 12 && hero.y > f.y - cfg.height - 4 && hero.y - (hero.braced ? BRACE.lowHeight : BRACE.height) < f.y) {
          const r = resolveHit({ attack: 'lunge', braced: hero.braced, braceAge: hero.braceAge, face: hero.face, fromX: f.x, x: hero.x });
          if (r === 'hit') ev.push({ type: 'hurt', attack: 'lunge', result: r, fromX: f.x, push: 300 });
          else {
            ev.push({ type: 'cue', cue: r === 'perfect' ? 'perfect' : 'block', x: (f.x + hero.x) / 2, y: f.y - 20 });
            ev.push({ type: 'hurt', attack: 'lunge', result: r, fromX: f.x, push: 90 });
          }
          // Bounced off: flung back onto its back (longer after a perfect brace).
          f.vx = -f.face * (r === 'perfect' ? 380 : 220);
          f.vy = -200;
          if (r !== 'hit') this.tip(f, r === 'perfect' ? DOWN.perfect : DOWN.braced, ev);
          else {
            f.state = 'flipped';
            f.t = 0;
            f.hold = cfg.flipped;
          }
          break;
        }
        if ((f.onGround && f.t > 0.12) || f.t > cfg.lunge * 2) {
          f.state = 'flipped';
          f.t = 0;
          f.hold = cfg.flipped;
          ev.push({ type: 'cue', cue: 'tickLand', x: f.x, y: f.y, kind: f.kind });
        }
        break;
      case 'flipped':
        f.vx *= Math.max(0, 1 - dt * 9);
        if (f.t >= f.hold) {
          f.state = 'chase';
          f.t = 0;
          f.rest = cfg.rest;
        }
        break;
      case 'caught':
        // Under the net it stops where it is, or it would slide out of his reach.
        f.vx *= Math.max(0, 1 - dt * 14);
        break;
    }
    // It stops at the edge of a hole with the bilge below it, even in the middle of a lunge.
    if (f.vx !== 0 && this.overWater(f.x + f.vx * dt + Math.sign(f.vx) * cfg.halfW, f.y - 10) && !this.overWater(f.x, f.y - 10)) f.vx = 0;
    const blocked = this.walk(f, dt, cfg.halfW, minX, maxX);
    // Chasing into a crate: it scrambles up and over.
    if (blocked && f.state === 'chase' && f.onGround) {
      f.vy = -TICK.climb;
      f.onGround = false;
    }
  }

  private drone(f: Foe, dt: number, hero: Hero, ev: FoeEvent[]): void {
    if (f.state === 'flipped' || f.state === 'caught') {
      // Out of the air: it drops, and lies there until its rotors catch again (or for good, under the net).
      f.vx *= Math.max(0, 1 - dt * 3);
      const wet = this.overWater(f.x, f.y);
      if (wet && f.state === 'caught') {
        // The line swings it over to the nearest floor before it comes down.
        const nx = f.x + Math.sign(this.ashore(f, hero) - f.x) * 170 * dt;
        if (!this.world.solid(nx, f.y)) f.x = nx;
      }
      f.vy = wet ? 0 : Math.min(900, f.vy + GRAV * dt);
      if (this.world.solid(f.x, f.y + DRONE_REST + f.vy * dt)) {
        f.y = Math.floor((f.y + DRONE_REST + f.vy * dt) / this.world.tile) * this.world.tile - DRONE_REST;
        f.vy = 0;
      } else f.y += f.vy * dt;
      if (f.state === 'flipped' && f.t >= f.hold) {
        f.state = 'hover';
        f.t = 0;
        f.vy = 0;
        f.rest = DRONE.rest;
      }
      return;
    }
    const chestY = hero.y - (hero.braced ? 32 : 58);
    const dx = hero.x - f.x;
    const bob = Math.sin(f.t * 2.2 + f.homeX) * 6;
    let wantX = f.x;
    let wantY = f.homeY + bob;
    if (f.state !== 'idle') {
      f.face = dx >= 0 ? 1 : -1;
      const dist = Math.abs(dx);
      // Keep its distance: back off when Kestrel comes close, close in when he's far.
      if (dist < DRONE.keepNear) wantX = f.x - f.face * 80;
      else if (dist > DRONE.keepFar) wantX = f.x + f.face * 80;
    } else wantX = f.homeX + Math.sin(f.t * 0.5) * 30;
    // Its vents open, it hangs almost still.
    const sp = f.state === 'aim' || f.state === 'cool' ? 20 : DRONE.speed;
    const [minX, maxX] = this.bounds(f, DRONE.halfW);
    const vx = Math.max(-sp, Math.min(sp, (wantX - f.x) * 2));
    const nx = Math.max(minX, Math.min(maxX, f.x + vx * dt));
    if (!this.world.solid(nx + Math.sign(vx) * DRONE.halfW, f.y)) f.x = nx;
    f.y += (wantY - f.y) * Math.min(1, dt * 3);
    switch (f.state) {
      case 'hover':
        if (f.rest <= 0 && Math.abs(dx) < DRONE.sight && this.world.clear(f.x, f.y, hero.x, chestY)) {
          f.state = 'aim';
          f.t = 0;
          f.aimX = hero.x;
          f.aimY = chestY;
          ev.push({ type: 'cue', cue: 'droneAim', x: f.x, y: f.y });
        }
        break;
      case 'aim':
        // The sighting line follows him, then holds still for the last moment: that's the cue to move.
        if (f.t < DRONE.track) {
          f.aimX += (hero.x - f.aimX) * Math.min(1, dt * 10);
          f.aimY += (chestY - f.aimY) * Math.min(1, dt * 10);
        }
        if (f.t >= DRONE.track + DRONE.lock) {
          const a = Math.atan2(f.aimY - f.y, f.aimX - f.x);
          this.shots.push({ x: f.x + Math.cos(a) * 22, y: f.y + Math.sin(a) * 22, vx: Math.cos(a) * DRONE.boltSpeed, vy: Math.sin(a) * DRONE.boltSpeed, life: 1.6 });
          ev.push({ type: 'cue', cue: 'droneFire', x: f.x, y: f.y });
          f.state = 'cool';
          f.t = 0;
          ev.push({ type: 'cue', cue: 'droneCool', x: f.x, y: f.y });
        }
        break;
      case 'cool':
        if (f.t >= DRONE.cool) {
          f.state = 'hover';
          f.t = 0;
          f.rest = DRONE.rest;
        }
        break;
    }
  }

  private walls(f: Foe): [number, number] {
    return f.arena ? [f.arena[0] + KEEPER.halfW, f.arena[1] - KEEPER.halfW] : this.bounds(f, KEEPER.halfW);
  }

  private begin(f: Foe, state: 'windSlam' | 'windCharge', ev: FoeEvent[]): void {
    f.state = state;
    f.t = 0;
    f.vx = 0;
    ev.push({ type: 'cue', cue: state === 'windSlam' ? 'keeperWindSlam' : 'keeperWindCharge', x: f.x, y: f.y });
  }

  private pause(f: Foe, secs: number, state: 'recover' | 'dazed' | 'brake' = 'recover'): void {
    f.state = state;
    f.t = 0;
    f.hold = secs;
  }

  /**
   * The hammer lands: a shockwave each way along the floor, and any ledge or
   * crate within reach shakes. Standing on one then is a hit; in the air is not.
   */
  private slam(f: Foe, hero: Hero, ev: FoeEvent[]): void {
    f.state = 'slam';
    f.t = 0;
    this.waves.push({ x: f.x + KEEPER.halfW, y: f.y, dir: 1, life: KEEPER.waveLife }, { x: f.x - KEEPER.halfW, y: f.y, dir: -1, life: KEEPER.waveLife });
    ev.push({ type: 'cue', cue: 'keeperSlam', x: f.x, y: f.y });
    if (hero.grace <= 0 && hero.onGround && hero.y < f.y - 20 && hero.y > f.y - 240 && Math.abs(hero.x - f.x) < KEEPER.slamRange) {
      ev.push({ type: 'hurt', attack: 'slam', result: 'hit', fromX: f.x, push: 260 });
    }
  }

  /** A charge reaching Kestrel: what came of it, or null if it hasn't. */
  private rams(f: Foe, hero: Hero, ev: FoeEvent[]): HitResult | null {
    const h = hero.braced ? BRACE.lowHeight : BRACE.height;
    // The warden charges bent low: a jump clears it. The keeper's needs a ledge.
    const over = f.boss === 'warden' ? WARDEN.vault : KEEPER.chargeHeight;
    if (hero.grace > 0 || Math.abs(hero.x - f.x) >= KEEPER.halfW + 14 || hero.y <= f.y - over || hero.y - h >= f.y) return null;
    const r = resolveHit({ attack: 'charge', braced: hero.braced, braceAge: hero.braceAge, face: hero.face, fromX: f.x, x: hero.x });
    ev.push({ type: 'hurt', attack: 'charge', result: r, fromX: f.x, push: r === 'hit' ? 420 : 160 });
    if (r !== 'hit') {
      ev.push({ type: 'cue', cue: r === 'perfect' ? 'perfect' : 'block', x: (f.x + hero.x) / 2, y: f.y - 50 });
      f.vx = -f.face * 60;
    }
    return r;
  }

  /** Walking into a boss just shoves Kestrel aside (no harm). */
  private shoveAside(f: Foe, hero: Hero): void {
    if (f.state !== 'charge' && hero.grace <= 0 && Math.abs(hero.x - f.x) < KEEPER.halfW && hero.y > f.y - (f.boss === 'warden' ? WARDEN.vault : KEEPER.height)) {
      hero.x = f.x + (hero.x >= f.x ? 1 : -1) * (KEEPER.halfW + 1);
    }
  }

  private keeper(f: Foe, dt: number, hero: Hero, ev: FoeEvent[]): void {
    const [minX, maxX] = this.walls(f);
    const dx = hero.x - f.x;
    const dist = Math.abs(dx);
    f.window = Math.max(0, f.window - dt);
    switch (f.state) {
      case 'idle': {
        // He has gone: it walks back to its post, and leaves the doorway free.
        const back = f.homeX - f.x;
        f.vx = Math.abs(back) > 8 ? Math.sign(back) * KEEPER.speed : 0;
        if (f.vx) f.face = back > 0 ? 1 : -1;
        break;
      }
      case 'walk':
        f.face = dx >= 0 ? 1 : -1;
        // He stands in its doorway, where it can't reach him and he can't pass: it backs off to charge from further away.
        if (f.arena && hero.x < f.arena[0] + KEEPER.halfW * 2 && dx < 0 && dist <= KEEPER.chargeFrom) {
          f.vx = KEEPER.speed;
          break;
        }
        f.vx = dist > KEEPER.slamRange * 0.8 ? f.face * (f.shield === 'gone' ? KEEPER.quickSpeed : KEEPER.speed) : 0;
        if (f.rest <= 0) {
          if (dist > KEEPER.chargeFrom || f.slams >= KEEPER.slamsThenCharge) {
            f.slams = 0;
            this.begin(f, 'windCharge', ev);
          } else if (dist < KEEPER.slamRange) {
            // With the shield off a slam is the opening: it keeps to those while he is close.
            if (f.shield !== 'gone') f.slams++;
            this.begin(f, 'windSlam', ev);
          }
        }
        break;
      case 'windSlam':
        f.vx = 0;
        if (f.t >= windTime(f, KEEPER.windSlam)) this.slam(f, hero, ev);
        break;
      case 'slam':
        if (f.t < 0.25) break;
        // With two switches off and no shield its hammer sticks in the deck. Before that it just hauls it out.
        if (f.shield === 'gone') this.open(f, KEEPER.stuck, ev);
        else {
          // A loose shield can be torn off now.
          f.window = KEEPER.tearWindow;
          this.pause(f, f.shield === 'loose' ? KEEPER.tearWindow : KEEPER.recover);
        }
        break;
      case 'windCharge':
        f.vx = 0;
        f.face = dx >= 0 ? 1 : -1;
        if (f.t >= windTime(f, KEEPER.windCharge)) {
          f.state = 'charge';
          f.t = 0;
          ev.push({ type: 'cue', cue: 'keeperCharge', x: f.x, y: f.y });
        }
        break;
      case 'charge': {
        f.vx = f.face * KEEPER.chargeSpeed;
        if (f.round === 2 && !f.tripped && (f.face > 0 ? maxX - f.x : f.x - minX) < KEEPER.brakeAt) {
          this.pause(f, KEEPER.brake, 'brake');
          ev.push({ type: 'cue', cue: 'keeperBrake', x: f.x + f.face * KEEPER.halfW, y: f.y });
          break;
        }
        const r = this.rams(f, hero, ev);
        if (r) {
          f.window = KEEPER.tearWindow;
          if (r === 'hit') {
            // It ran him down: no opening this time.
            f.state = 'walk';
            f.t = 0;
            f.vx = 0;
            f.rest = KEEPER.rest * 2;
          } else if (r === 'perfect') {
            // Knocked right round: its back, and the switches on it, are to him.
            if (f.round < BOSS.rounds) f.face = -f.face;
            this.open(f, KEEPER.stagger, ev, 'stagger');
          }
          // A plain brace saves him, and no more.
          else this.pause(f, KEEPER.recover);
          this.unwrap(f);
          break;
        }
        if (f.t >= KEEPER.chargeMax) this.pause(f, KEEPER.recover);
        break;
      }
      case 'brake':
      case 'dazed':
      case 'recover':
      case 'roar':
      case 'stuck':
      case 'stagger':
        f.vx *= Math.max(0, 1 - dt * (f.state === 'brake' ? 5 : 6));
        if (f.t >= f.hold) {
          f.state = 'walk';
          f.t = 0;
          f.rest = KEEPER.rest;
          this.unwrap(f);
        }
        break;
    }
    const blocked = this.walk(f, dt, KEEPER.halfW, minX, maxX, ev);
    if (blocked && f.state === 'charge') {
      // Straight into the bulkhead: its claw jams there, and its back is to the room.
      ev.push({ type: 'cue', cue: 'keeperWall', x: f.x + f.face * KEEPER.halfW, y: f.y - 60 });
      if (f.round < BOSS.rounds) {
        if (f.round === 2) ev.push({ type: 'cue', cue: 'crack', x: f.x + f.face * 30, y: f.y - 66 });
        this.open(f, f.tripped ? KEEPER.netStuck : KEEPER.wallStuck, ev);
      } else {
        // The last switch is on its chest. The wall takes a loose shield off, and no more.
        if (f.shield === 'loose') this.dropShield(f, ev);
        this.pause(f, KEEPER.recover * 1.6, 'dazed');
      }
    }
    this.shoveAside(f, hero);
  }

  /** It kicks the net off. */
  private unwrap(f: Foe): void {
    if (!f.tripped) return;
    f.tripped = false;
    f.netT = -1;
  }

  /**
   * The array warden: blind, it goes to the last thing it heard, and to a blaring speaker above
   * all. Each speaker it is led to is a step nearer its dock; past the last one the only sound
   * is Kestrel. Going after a sound, it settles into the dock as it comes to it.
   */
  private warden(f: Foe, dt: number, hero: Hero, awake: boolean, ev: FoeEvent[]): void {
    const [minX, maxX] = this.walls(f);
    f.rapt = false;
    const from = f.x;
    if (awake && this.loud && Math.abs(hero.x - f.x) <= WARDEN.hears) {
      f.hearX = hero.x;
      f.hearY = hero.y;
      f.heard = 0;
    } else f.heard += dt;
    const lure = this.blaring(f.x);
    const free = f.state === 'listen' || f.state === 'seek' || f.state === 'sweep';
    if (lure >= 0 && free) {
      f.state = 'lure';
      f.t = 0;
    }
    const turnTo = (x: number) => {
      if (Math.abs(x - f.x) > 4) f.face = x > f.x ? 1 : -1;
    };
    switch (f.state) {
      case 'idle':
        f.vx = 0;
        break;
      case 'listen':
        if (f.heard < WARDEN.loseAfter) {
          f.state = 'seek';
          f.t = 0;
          break;
        }
        f.vx = Math.sin(f.t * 0.6 + f.homeX) * WARDEN.wanderSpeed;
        if (Math.abs(f.vx) > 4) f.face = f.vx > 0 ? 1 : -1;
        break;
      case 'seek': {
        if (f.heard >= WARDEN.loseAfter) {
          f.state = 'sweep';
          f.t = 0;
          f.vx = 0;
          break;
        }
        turnTo(f.hearX);
        const d = Math.abs(f.hearX - f.x);
        f.vx = d > KEEPER.slamRange * 0.5 ? f.face * WARDEN.speed : 0;
        if (f.rest <= 0) {
          if (f.round > 1 && d > KEEPER.chargeFrom && Math.abs(hero.x - f.x) < WARDEN.chargeTo) this.begin(f, 'windCharge', ev);
          else if (d < KEEPER.slamRange * 0.8) this.begin(f, 'windSlam', ev);
        }
        break;
      }
      case 'sweep':
        // It has lost him: stops, and turns its head one way then the other.
        f.vx = 0;
        f.face = Math.sin(f.t * 2.6) >= 0 ? 1 : -1;
        if (f.heard < WARDEN.loseAfter) {
          f.state = 'seek';
          f.t = 0;
        } else if (f.t >= WARDEN.sweep) {
          f.state = 'listen';
          f.t = 0;
        }
        break;
      case 'lure': {
        const s = this.speakers[lure];
        if (!s) {
          f.state = 'listen';
          f.t = 0;
          f.heard = 99;
          break;
        }
        turnTo(s.x);
        const d = Math.abs(s.x - f.x);
        f.rapt = d <= SPEAKER.near;
        f.vx = d > SPEAKER.reach ? f.face * WARDEN.lureSpeed : 0;
        // The second speaker, and the third, are each a step along the way.
        if (d <= SPEAKER.reach && lure + 1 > f.round) {
          f.round = Math.min(BOSS.rounds, lure + 1);
          f.dry = 0;
          f.hinted = false;
        }
        if (d <= SPEAKER.reach && f.round > 1) {
          f.state = 'smash';
          f.t = 0;
          f.target = lure;
          ev.push({ type: 'cue', cue: 'keeperWindSlam', x: f.x, y: f.y });
        }
        break;
      }
      case 'smash': {
        f.vx = 0;
        const s = this.speakers[f.target];
        f.rapt = s?.state === 'blare';
        if (!f.rapt || !s) this.pause(f, WARDEN.recover);
        else if (f.t >= WARDEN.smashAfter) {
          this.spend(s);
          ev.push({ type: 'cue', cue: 'speakerSmash', x: s.x, y: s.y - 50 });
          this.pause(f, WARDEN.recover);
        }
        break;
      }
      case 'windSlam':
        f.vx = 0;
        if (f.t >= KEEPER.windSlam) this.slam(f, hero, ev);
        break;
      case 'slam':
        if (f.t >= 0.25) this.pause(f, WARDEN.recover);
        break;
      case 'windCharge':
        // It charges where it heard him, not where he is now.
        f.vx = 0;
        if (f.t >= KEEPER.windCharge) {
          f.state = 'charge';
          f.t = 0;
          ev.push({ type: 'cue', cue: 'keeperCharge', x: f.x, y: f.y });
        }
        break;
      case 'charge': {
        f.vx = f.face * KEEPER.chargeSpeed;
        const r = this.rams(f, hero, ev);
        if (r === 'perfect') this.pause(f, WARDEN.dazed, 'dazed');
        else if (r || f.t >= WARDEN.chargeMax) this.pause(f, WARDEN.recover);
        if (r === 'hit') f.vx = 0;
        break;
      }
      case 'recover':
      case 'roar':
      case 'stuck':
      case 'dazed':
        f.vx *= Math.max(0, 1 - dt * 6);
        if (f.t >= f.hold) {
          f.state = 'listen';
          f.t = 0;
          f.rest = KEEPER.rest;
        }
        break;
    }
    const blocked = this.walk(f, dt, KEEPER.halfW, minX, maxX, ev);
    if (blocked && f.state === 'charge') {
      ev.push({ type: 'cue', cue: 'keeperWall', x: f.x + f.face * KEEPER.halfW, y: f.y - 60 });
      this.pause(f, WARDEN.recover);
    }
    const dock = this.dock;
    if (dock && (f.state === 'seek' || f.state === 'lure' || f.state === 'charge') && (Math.abs(f.x - dock.x) <= WARDEN.dock || (from - dock.x) * (f.x - dock.x) < 0)) {
      f.x = dock.x;
      f.face = -1;
      for (const s of this.speakers) if (s.state === 'blare') this.spend(s);
      ev.push({ type: 'cue', cue: 'docked', x: f.x, y: f.y });
      this.sleep(f, ev);
      return;
    }
    this.shoveAside(f, hero);
  }

  /** The keeper is stuck for `secs`, and a switch can be reached. */
  private open(f: Foe, secs: number, ev: FoeEvent[], state: 'stuck' | 'stagger' = 'stuck'): void {
    f.state = state;
    f.t = 0;
    f.hold = secs;
    ev.push({ type: 'cue', cue: 'keeperOpen', x: f.x, y: f.y });
  }

  private moveWaves(dt: number, hero: Hero, ev: FoeEvent[]): void {
    const keep: Wave[] = [];
    for (const w of this.waves) {
      w.life -= dt;
      const nx = w.x + w.dir * KEEPER.waveSpeed * dt;
      // A wave runs along the floor until a wall or the edge of the floor stops it.
      if (w.life <= 0 || this.world.solid(nx, w.y - 10) || !this.world.solid(nx, w.y + 4)) continue;
      w.x = nx;
      if (hero.grace <= 0 && Math.abs(hero.x - w.x) < 18 && hero.y > w.y - KEEPER.waveHeight && hero.y <= w.y + 2) {
        ev.push({ type: 'hurt', attack: 'slam', result: 'hit', fromX: w.x - w.dir * 30, push: 260 });
        continue;
      }
      keep.push(w);
    }
    this.waves = keep;
  }
}
