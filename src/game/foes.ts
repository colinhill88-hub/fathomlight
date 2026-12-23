import { DOWN, MEND_REACH, type HelperKind } from './helpers';
import { BOSS, BRACE, DRONE, FOE_HP, KEEPER, RIVET, RIVET_MK2, SPEAKER, SPIDER, TICK, WARDEN, resolveHit, type FoeKind, type FoeSpawn, type HitResult } from './combat';

/**
 * Phase 19: the hull keeper's machines, moving and fighting. Plain numbers
 * (no drawing), so a fight can be stepped in Node. src/interior/foeArt.ts
 * draws them and src/audio/director.ts voices the cues.
 *
 * Each machine telegraphs every attack with a pose, a glow and a sound
 * before it lands (a `cue` event goes out at the start of the tell):
 *
 *  - Rust tick: scuttles close, crouches and rattles (`tickTell`), then
 *    lunges along the floor. Jump it or brace; it lands on its back.
 *  - Weld drone: hovers out of reach, aims a sighting line that follows
 *    Kestrel and then holds still (`droneAim`), then fires a hot bolt.
 *    Armoured except while it charges (a hit interrupts it) and while its
 *    vents are open cooling down afterwards.
 *  - Hull keeper: a heavy loader behind a scoop shield, in three rounds.
 *    It lifts its arm (`keeperWindSlam`) and slams a shockwave along the floor
 *    (jump it), or leans back hissing (`keeperWindCharge`) and charges. Rivets
 *    only hurt it while its core is open. Round 1: it only slams, and the slam
 *    opens the core. Round 2: the shield locks; only a charge into a wall (or a
 *    perfect brace) opens it. Round 3: the cracked shield hangs loose until it
 *    is torn off (grapple, or one more wall), then slams open it again too.
 *  - Array warden: the same body, blind. It goes to the last sound it heard.
 *    Only a speaker overloading beside it opens its core.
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
  hp: number;
  state: string;
  /** Seconds in the current state. */
  t: number;
  homeX: number;
  homeY: number;
  onGround: boolean;
  /** 1 just after a rivet lands, fading (the hit flash). */
  flash: number;
  /** Armour pinged (sparks off the shield or shell), fading. */
  ping: number;
  /** Seconds before the next attack may start. */
  rest: number;
  /** The drone's sighting line target (world point). */
  aimX: number;
  aimY: number;
  dead: boolean;
  /** Seconds since it fell apart (for the art). */
  deadT: number;
  /** Stopped by a brace, not a rivet: down but whole, so it can be mended (helpers.ts). */
  spare: boolean;
  /** Mended: it trots along behind Kestrel for the rest of the visit. */
  won: boolean;
  // ---- Bosses only (kind 'keeper') ----
  boss?: 'warden';
  arena?: [number, number];
  /** 1 to 3, and the last round announced. */
  round: number;
  told: number;
  /** Seconds the current opening or pause lasts. */
  hold: number;
  /** Seconds awake since it was last damaged, and whether this round's hint has gone out. */
  dry: number;
  hinted: boolean;
  /** Slams in a row since it last charged. */
  slams: number;
  /** The hull keeper's shield over its core ('none': the warden has no shield). */
  shield: 'none' | 'up' | 'locked' | 'cracked' | 'loose' | 'gone';
  /** Seconds left in which a loose shield can be torn off after an attack. */
  window: number;
  /** The warden's ears: the last sound's spot, and seconds since it. */
  hearX: number;
  hearY: number;
  heard: number;
  /** The speaker it is about to smash. */
  target: number;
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
  /** Kestrel's rivet, or a drone's bolt (a perfectly braced bolt is sent back as Kestrel's). */
  from: 'kestrel' | 'drone';
  /** A bolt sent back by a perfect brace: it always hurts the drone it hits. */
  returned?: boolean;
  /** Aimed at this blaring speaker: it flies past the warden to reach it. */
  speaker?: number;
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
  /** Optional vertical stick/key tilt (-1 up .. 1 down) for manual angled aiming when no foe is locked. */
  aimTilt?: number;
  /** How fast he is moving, and whether the grapple is out (what the warden hears). */
  vx?: number;
  grappling?: boolean;
}

export type FoeCue =
  | 'tickTell' | 'tickLunge' | 'tickLand'
  | 'droneAim' | 'droneFire' | 'droneCool'
  | 'keeperWindSlam' | 'keeperSlam' | 'keeperWindCharge' | 'keeperCharge' | 'keeperWall' | 'keeperOpen'
  | 'keeperRoar' | 'crate' | 'crack' | 'tear' | 'speakerOn' | 'blare' | 'speakerBang' | 'speakerOff' | 'speakerSmash'
  | 'shot' | 'rivetWall' | 'ping' | 'hit' | 'down' | 'keeperDown' | 'block' | 'perfect' | 'wake' | 'spared' | 'mended';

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
    id: s.id, kind: s.kind, room: s.room, x: s.x, y: s.kind === 'drone' ? s.y - DRONE.hover : s.y, vx: 0, vy: 0, face: -1, hp: FOE_HP[s.kind],
    state: 'idle', t: 0, homeX: s.x, homeY: s.kind === 'drone' ? s.y - DRONE.hover : s.y, onGround: s.kind !== 'drone', flash: 0, ping: 0,
    rest: 0.4 + (s.x % 7) * 0.08, aimX: 0, aimY: 0, dead: false, deadT: 0, spare: false, won: false,
    boss: s.boss, arena: s.arena, round: 1, told: 0, hold: 0, dry: 0, hinted: false, slams: 0, shield: s.kind === 'keeper' && !s.boss ? 'up' : 'none', window: 0,
    hearX: s.x, hearY: s.y, heard: 99, target: -1,
  };
}

/** The box a rivet must enter to touch a foe: [x0, y0, x1, y1]. */
export function foeBox(f: Foe): [number, number, number, number] {
  if (f.kind === 'tick') return [f.x - TICK.halfW, f.y - TICK.height, f.x + TICK.halfW, f.y];
  if (f.kind === 'spider') return [f.x - SPIDER.halfW, f.y - SPIDER.height, f.x + SPIDER.halfW, f.y];
  if (f.kind === 'drone') return [f.x - DRONE.halfW, f.y - 16, f.x + DRONE.halfW, f.y + 16];
  return [f.x - KEEPER.halfW, f.y - KEEPER.height, f.x + KEEPER.halfW, f.y];
}

/** Kinds that can come home (every small one). */
export const canComeHome = (k: FoeKind): k is HelperKind => k !== 'keeper';

/** Can a rivet hurt it right now? (Otherwise it pings off armour.) */
export function vulnerable(f: Foe): boolean {
  if (f.dead) return false;
  if (f.kind === 'tick' || f.kind === 'spider') return true;
  if (f.kind === 'drone') return f.state === 'aim' || f.state === 'cool' || f.state === 'reel' || f.state === 'flipped';
  return f.state === 'stuck' || f.state === 'stagger';
}

export const speakerBox = (s: Speaker): [number, number, number, number] => [s.x - SPEAKER.halfW, s.y - SPEAKER.height, s.x + SPEAKER.halfW, s.y];

/** The hull keeper's wind-ups and walk, quicker once its shield is gone. */
export const windTime = (f: Foe, base: number): number => (f.shield === 'gone' ? Math.max(KEEPER.windMin, base * KEEPER.quickWind) : base);

const inBox = (b: [number, number, number, number], x: number, y: number, pad = 0) => x >= b[0] - pad && x <= b[2] + pad && y >= b[1] - pad && y <= b[3] + pad;

export class FoeField {
  foes: Foe[] = [];
  /** The ones he mended on this visit. */
  friends: Foe[] = [];
  shots: Shot[] = [];
  waves: Wave[] = [];
  /** The room Kestrel is in (by the safe lamps), and the furthest reached this visit. */
  heroRoom = 0;
  reached = 0;
  /** Seconds since any awake foe was close (the suit mends after a while). */
  calm = 99;
  /** True when Kestrel carries the upgraded RD-2 Automatic Rivet Carbine. */
  rapid = false;
  private cool = 0;
  private queued = 0;
  /** The warden's room: where its speakers stand, how they are now, and the last one switched on. */
  speakerSpots: { x: number; y: number }[] = [];
  speakers: Speaker[] = [];
  private lure = -1;
  private beat = 0;
  /** Did Kestrel make a noise this frame, and was he on the floor last frame? */
  private loud = false;
  private wasGround = true;
  /** The angle of the last shot (the walker's arm follows it), and how long ago. */
  aim = 0;
  aimT = 9;

  constructor(private readonly world: FoeWorld, private readonly roomStarts: number[]) {}

  reset(spawns: FoeSpawn[], keepRoomsBefore = -1): void {
    this.foes = [...this.foes.filter((f) => f.room < keepRoomsBefore), ...spawns.map(makeFoe)];
    this.shots = [];
    this.waves = [];
    this.cool = 0;
    this.queued = 0;
    this.speakers = this.speakerSpots.map((s) => ({ x: s.x, y: s.y, state: 'idle', t: 0 }));
    this.lure = -1;
    this.wasGround = true;
  }

  /** The boss Kestrel is fighting right now, if one is awake. */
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
  }

  /** The speaker the warden should be going to: the last switched on that still blares. */
  private blaring(): number {
    if (this.speakers[this.lure]?.state === 'blare') return this.lure;
    return this.speakers.findIndex((s) => s.state === 'blare');
  }

  private spend(s: Speaker): void {
    s.state = 'spent';
    s.t = 0;
  }

  /** A rivet into a blaring speaker: with the warden beside it, it blows and stuns it; else it just goes quiet. */
  private hitSpeaker(i: number, ev: FoeEvent[]): void {
    const s = this.speakers[i];
    this.spend(s);
    const w = this.foes.find((f) => f.boss === 'warden' && !f.dead && f.state !== 'idle' && f.state !== 'roar' && Math.abs(f.x - s.x) <= SPEAKER.overloadRange);
    if (!w) {
      ev.push({ type: 'cue', cue: 'speakerOff', x: s.x, y: s.y - 50 });
      return;
    }
    ev.push({ type: 'cue', cue: 'speakerBang', x: s.x, y: s.y - 50 });
    w.vx = 0;
    this.open(w, WARDEN.stunned, ev);
  }

  /** The machine lying whole within reach, if one is. */
  mendable(hero: { x: number; y: number }): Foe | null {
    return this.foes.find((f) => f.spare && !f.dead && Math.abs(f.x - hero.x) < MEND_REACH && Math.abs(f.y - hero.y) < 60) ?? null;
  }

  /** Mended: it gets up on Kestrel's side. */
  mend(f: Foe, ev: FoeEvent[]): void {
    this.foes = this.foes.filter((q) => q !== f);
    f.spare = false;
    f.won = true;
    f.state = 'follow';
    f.t = 0;
    f.vx = 0;
    f.vy = -160;
    this.friends.push(f);
    ev.push({ type: 'cue', cue: 'mended', x: f.x, y: f.y, kind: f.kind });
  }

  /** Down and whole, for this long. */
  private spareIt(f: Foe, secs: number, ev: FoeEvent[]): void {
    f.state = 'flipped';
    f.t = 0;
    f.hold = secs;
    f.spare = true;
    ev.push({ type: 'cue', cue: 'spared', x: f.x, y: f.y, kind: f.kind });
  }

  /** A mended machine keeps up with him, hopping over what is in its way. */
  private follow(f: Foe, i: number, dt: number, hero: Hero): void {
    f.t += dt;
    f.flash = Math.max(0, f.flash - dt * 4);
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

  /** Pull the trigger (a press; buffered briefly if the driver is still cycling). */
  shoot(): void {
    this.queued = RIVET.buffer;
  }

  step(dt: number, hero: Hero, ev: FoeEvent[]): void {
    const room = this.roomOf(hero.x);
    this.heroRoom = room;
    if (room > this.reached) this.reached = room;
    this.cool = Math.max(0, this.cool - dt);
    this.queued = Math.max(0, this.queued - dt);
    this.aimT += dt;
    if (this.queued > 0 && this.cool <= 0) {
      this.fire(hero, ev);
      this.queued = 0;
      this.cool = this.rapid ? RIVET_MK2.cooldown : RIVET.cooldown;
    }
    // What can be heard: running (or any walk faster than a creep), a landing, a shot, the grapple.
    const fired = ev.some((e) => e.type === 'cue' && e.cue === 'shot');
    this.loud = fired || !!hero.grappling || (hero.onGround && (!this.wasGround || Math.abs(hero.vx ?? 0) > WARDEN.quietSpeed));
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
    let close = false;
    for (const f of this.foes) {
      f.flash = Math.max(0, f.flash - dt * 4);
      f.ping = Math.max(0, f.ping - dt * 5);
      if (f.dead) {
        f.deadT += dt;
        continue;
      }
      const awake = this.awake(f, hero);
      if (awake && f.state === 'idle') {
        f.state = f.boss ? 'listen' : f.kind === 'keeper' ? 'walk' : f.kind === 'drone' ? 'hover' : 'chase';
        f.t = 0;
        if (f.kind === 'keeper') ev.push({ type: 'cue', cue: 'wake', x: f.x, y: f.y, kind: f.kind });
      } else if (!awake && f.state !== 'idle' && !['lunge', 'charge', 'slam', 'flipped'].includes(f.state)) {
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
      if (awake && Math.abs(f.x - hero.x) < 520) close = true;
    }
    this.friends.forEach((f, i) => this.follow(f, i, dt, hero));
    this.calm = close ? 0 : this.calm + dt;
    this.moveShots(dt, hero, ev);
    this.moveWaves(dt, hero, ev);
  }

  // ---- Kestrel's rivets ----

  /** The muzzle: the forearm, in front of the chest (lower while braced). */
  muzzle(hero: Hero): { x: number; y: number } {
    return { x: hero.x + hero.face * 30, y: hero.y - (hero.braced ? 40 : 62) };
  }

  private fire(hero: Hero, ev: FoeEvent[]): void {
    const m = this.muzzle(hero);
    // Soft aim: the nearest foe ahead, within the cone and in sight.
    const spd = this.rapid ? RIVET_MK2.speed : RIVET.speed;
    const rng = this.rapid ? RIVET_MK2.range : RIVET.range;
    let bestD = rng;
    const tilt = hero.aimTilt && hero.aimTilt < -0.35 ? -0.52 : hero.aimTilt && hero.aimTilt > 0.35 && !hero.onGround ? 0.45 : 0;
    let ang = hero.face > 0 ? tilt : Math.PI - tilt;
    // A blaring speaker with the warden beside it comes first: the rivet goes for the speaker.
    let speaker: number | undefined;
    this.speakers.forEach((s, i) => {
      if (speaker !== undefined || s.state !== 'blare' || !this.foes.some((f) => f.boss === 'warden' && !f.dead && Math.abs(f.x - s.x) <= SPEAKER.overloadRange)) return;
      const tx = s.x;
      const ty = s.y - SPEAKER.height * 0.65;
      const dx = tx - m.x;
      const dy = ty - m.y;
      if (dx * hero.face <= 0 || Math.hypot(dx, dy) > rng || Math.abs(Math.atan2(dy, Math.abs(dx))) > RIVET.aimCone || !this.world.clear(m.x, m.y, tx, ty)) return;
      speaker = i;
      ang = Math.atan2(dy, dx);
    });
    for (const f of speaker === undefined ? this.alive : []) {
      const b = foeBox(f);
      const tx = (b[0] + b[2]) / 2;
      const ty = f.kind === 'keeper' ? f.y - 70 : (b[1] + b[3]) / 2;
      const dx = tx - m.x;
      const dy = ty - m.y;
      if (dx * hero.face <= 0) continue;
      const d = Math.hypot(dx, dy);
      // An open core can be hit from a ledge above it.
      const cone = f.kind === 'keeper' && vulnerable(f) ? BOSS.openCone : RIVET.aimCone;
      if (d > bestD || Math.abs(Math.atan2(dy, Math.abs(dx))) > cone) continue;
      if (!this.world.clear(m.x, m.y, tx, ty)) continue;
      bestD = d;
      ang = Math.atan2(dy, dx);
    }
    this.aim = ang;
    this.aimT = 0;
    this.shots.push({ x: m.x, y: m.y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: rng / spd, from: 'kestrel', speaker });
    ev.push({ type: 'cue', cue: 'shot', x: m.x, y: m.y });
  }

  private moveShots(dt: number, hero: Hero, ev: FoeEvent[]): void {
    const keep: Shot[] = [];
    for (const s of this.shots) {
      s.life -= dt;
      let gone = s.life <= 0;
      // Sub-steps so a fast rivet can't skip through a thin foe or a crate.
      const n = Math.max(1, Math.ceil((Math.hypot(s.vx, s.vy) * dt) / 10));
      for (let k = 0; k < n && !gone; k++) {
        s.x += (s.vx * dt) / n;
        s.y += (s.vy * dt) / n;
        if (this.world.solid(s.x, s.y)) {
          gone = true;
          ev.push({ type: 'cue', cue: s.from === 'kestrel' ? 'rivetWall' : 'block', x: s.x, y: s.y });
          break;
        }
        if (s.from === 'kestrel') {
          const sp = this.speakers.findIndex((c) => c.state === 'blare' && inBox(speakerBox(c), s.x, s.y, 2));
          if (sp >= 0) {
            gone = true;
            this.hitSpeaker(sp, ev);
            break;
          }
          for (const f of this.foes) {
            if (f.dead || (s.speaker !== undefined && f.boss === 'warden') || !inBox(foeBox(f), s.x, s.y, 2)) continue;
            gone = true;
            this.rivetHits(f, s, ev);
            break;
          }
        } else if (hero.grace <= 0) {
          // A guard raised just in time meets a bolt aimed at his chest; he has not ducked under it yet.
          const h = hero.braced && hero.braceAge > BRACE.perfect ? BRACE.lowHeight : BRACE.height;
          if (s.x > hero.x - 14 && s.x < hero.x + 14 && s.y > hero.y - h && s.y < hero.y) {
            const r = resolveHit({ attack: 'bolt', braced: hero.braced, braceAge: hero.braceAge, face: hero.face, fromX: s.x - s.vx * 0.05, x: hero.x });
            if (r === 'perfect') {
              // Sent straight back where it came from.
              s.vx = -s.vx * 1.15;
              s.vy = -s.vy * 1.15;
              s.from = 'kestrel';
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

  private rivetHits(f: Foe, s: Shot, ev: FoeEvent[]): void {
    if (!vulnerable(f) && !s.returned) {
      f.ping = 1;
      ev.push({ type: 'cue', cue: 'ping', x: s.x, y: s.y, kind: f.kind });
      return;
    }
    const damage = this.rapid ? RIVET_MK2.damage : RIVET.damage;
    // A boss can't lose more than the round it is in.
    const mark = f.kind === 'keeper' ? BOSS.hp - f.round * BOSS.roundHp : -Infinity;
    f.hp = Math.max(mark, f.hp - damage);
    f.dry = 0;
    f.flash = 1;
    if (s.returned && f.kind === 'drone') {
      // Its own bolt knocks it out of the air whole.
      f.hp = Math.max(1, f.hp);
      this.spareIt(f, DOWN.perfect, ev);
      ev.push({ type: 'cue', cue: 'hit', x: s.x, y: s.y, kind: f.kind });
      return;
    }
    if (f.kind === 'drone' && f.state === 'aim') {
      // A hit mid-charge spoils the shot and knocks it reeling.
      f.state = 'reel';
      f.t = 0;
    }
    if (f.kind === 'tick' || f.kind === 'spider') f.vx += Math.sign(s.vx) * 90;
    if (f.hp <= 0) {
      f.dead = true;
      f.spare = false;
      f.deadT = 0;
      f.vx = Math.sign(s.vx) * 120;
      ev.push({ type: 'cue', cue: f.kind === 'keeper' ? 'keeperDown' : 'down', x: f.x, y: f.y, kind: f.kind });
    } else {
      ev.push({ type: 'cue', cue: 'hit', x: s.x, y: s.y, kind: f.kind });
      if (f.kind === 'keeper' && f.hp <= mark) this.nextRound(f, ev);
    }
  }

  /** The core slams shut: a roar, a shove, and the next round's rule. */
  private nextRound(f: Foe, ev: FoeEvent[]): void {
    f.round++;
    f.state = 'roar';
    f.t = 0;
    f.hold = BOSS.roar;
    f.vx = 0;
    f.dry = 0;
    f.hinted = false;
    f.window = 0;
    f.heard = 99;
    if (!f.boss) f.shield = f.round === 2 ? 'locked' : 'loose';
    this.waves = [];
    ev.push({ type: 'cue', cue: 'keeperRoar', x: f.x, y: f.y - 60 });
    ev.push({ type: 'shove', fromX: f.x, push: BOSS.shove });
  }

  /** While a boss is awake: announce a new round, and hint once if a round drags on. */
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
          if (r !== 'hit') this.spareIt(f, r === 'perfect' ? DOWN.perfect : DOWN.braced, ev);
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
        // One that can be mended stops where it lands, or it would slide out of his reach.
        f.vx *= Math.max(0, 1 - dt * (f.spare ? 14 : 5));
        if (f.t >= f.hold) {
          f.spare = false;
          f.state = 'chase';
          f.t = 0;
          f.rest = cfg.rest;
        }
        break;
    }
    const blocked = this.walk(f, dt, cfg.halfW, minX, maxX);
    // Chasing into a crate: it scrambles up and over.
    if (blocked && f.state === 'chase' && f.onGround) {
      f.vy = -TICK.climb;
      f.onGround = false;
    }
  }

  private drone(f: Foe, dt: number, hero: Hero, ev: FoeEvent[]): void {
    if (f.state === 'flipped') {
      // Knocked out of the air: it drops, and lies there until its rotors catch again.
      f.vx *= Math.max(0, 1 - dt * 3);
      f.vy = Math.min(900, f.vy + GRAV * dt);
      if (this.world.solid(f.x, f.y + DRONE_REST + f.vy * dt)) {
        f.y = Math.floor((f.y + DRONE_REST + f.vy * dt) / this.world.tile) * this.world.tile - DRONE_REST;
        f.vy = 0;
      } else f.y += f.vy * dt;
      if (f.t >= f.hold) {
        f.spare = false;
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
    const holding = f.state === 'aim' || f.state === 'reel';
    const sp = holding ? 20 : DRONE.speed;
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
          this.shots.push({ x: f.x + Math.cos(a) * 22, y: f.y + Math.sin(a) * 22, vx: Math.cos(a) * DRONE.boltSpeed, vy: Math.sin(a) * DRONE.boltSpeed, life: 1.6, from: 'drone' });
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
      case 'reel':
        f.y += Math.sin(f.t * 30) * 0.8;
        if (f.t >= 0.8) {
          f.state = 'cool';
          f.t = DRONE.cool * 0.4;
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

  private pause(f: Foe, secs: number, state: 'recover' | 'dazed' = 'recover'): void {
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
      case 'idle':
        f.vx = 0;
        break;
      case 'walk':
        f.face = dx >= 0 ? 1 : -1;
        f.vx = dist > KEEPER.slamRange * 0.8 ? f.face * (f.shield === 'gone' ? KEEPER.quickSpeed : KEEPER.speed) : 0;
        if (f.rest <= 0) {
          if (f.round > 1 && (dist > KEEPER.chargeFrom || f.slams >= KEEPER.slamsThenCharge)) {
            f.slams = 0;
            this.begin(f, 'windCharge', ev);
          } else if (dist < KEEPER.slamRange) {
            if (f.round > 1) f.slams++;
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
        if (f.shield === 'up' || f.shield === 'gone') this.open(f, KEEPER.stuck, ev);
        else {
          // The shield stays over the core. A loose one can be torn off now.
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
        const r = this.rams(f, hero, ev);
        if (r) {
          f.window = KEEPER.tearWindow;
          if (r === 'hit') {
            // It ran him down: no opening this time.
            f.state = 'walk';
            f.t = 0;
            f.vx = 0;
            f.rest = KEEPER.rest * 2;
          } else if (r === 'perfect') this.open(f, KEEPER.stagger + BRACE.stun, ev, 'stagger');
          // A plain brace saves him, and no more.
          else this.pause(f, KEEPER.recover);
          break;
        }
        if (f.t >= KEEPER.chargeMax) this.pause(f, KEEPER.recover);
        break;
      }
      case 'recover':
      case 'roar':
      case 'stuck':
      case 'stagger':
        f.vx *= Math.max(0, 1 - dt * 6);
        if (f.t >= f.hold) {
          f.state = 'walk';
          f.t = 0;
          f.rest = KEEPER.rest;
        }
        break;
    }
    const blocked = this.walk(f, dt, KEEPER.halfW, minX, maxX, ev);
    if (blocked && f.state === 'charge') {
      // Straight into the bulkhead. It cracks a locked shield, or takes a loose one off; either way the core shows.
      ev.push({ type: 'cue', cue: 'keeperWall', x: f.x + f.face * KEEPER.halfW, y: f.y - 60 });
      if (f.shield === 'loose') this.dropShield(f, ev);
      else if (f.shield === 'locked' || f.shield === 'cracked') {
        f.shield = 'cracked';
        ev.push({ type: 'cue', cue: 'crack', x: f.x + f.face * 30, y: f.y - 66 });
      }
      this.open(f, KEEPER.wallStuck, ev);
    }
    this.shoveAside(f, hero);
  }

  /** The array warden: blind, it goes for the last thing it heard, and a blaring speaker above all. */
  private warden(f: Foe, dt: number, hero: Hero, awake: boolean, ev: FoeEvent[]): void {
    const [minX, maxX] = this.walls(f);
    if (awake && this.loud) {
      f.hearX = hero.x;
      f.hearY = hero.y;
      f.heard = 0;
    } else f.heard += dt;
    const lure = this.blaring();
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
        f.vx = d > SPEAKER.reach ? f.face * WARDEN.lureSpeed : 0;
        if (d <= SPEAKER.reach && f.round >= 3) {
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
        if (s?.state !== 'blare') this.pause(f, WARDEN.recover);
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
    this.shoveAside(f, hero);
  }

  /** A boss's core opens for `secs`. */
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
