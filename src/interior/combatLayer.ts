import { Container, Graphics, Sprite } from 'pixi.js';
import type { Light } from '../fx/lighting';
import type { Walker } from '../actors/walker';
import { Creature3D, type CreatureModel } from '../actors/creature3d';
import { BOSS, DRONE, HITSTOP, HURT_GRACE, KEEPER, NET, SPEAKER, SPIDER, TICK, TUMBLE, WARDEN, foesFor, keeperBeaten, type FoeKind, type FoeSpawn, type HitResult, type SectionSave } from '../game/combat';
import { MEND_SECONDS, WAKE_SECONDS, type HelperKind } from '../game/helpers';
import { FoeField, makeFoe, windTime, type Foe, type FoeCue, type FoeEvent, type Hero } from '../game/foes';
import { drawBossGear, drawDock, drawFoe, drawFoeFx, drawPlate, drawSpeaker, hornHang, shieldHang } from './foeArt';
import { drawBundle, drawNet, drawStars, drawWrapped } from './netArt';
import { getCreatureArt } from '../art/creatureArt';
import { getPropArt } from '../art/propArt';
import type { Interior, InteriorAct, InteriorCombat, InteriorEvent, InteriorInput } from './interior';
import { destroyTree } from '../scene/destroyTree';

/**
 * Phase 19: the machines of an infested wreck section, plugged into the interior
 * (`InteriorOptions.combat`). It owns the machines and the net (src/game/foes.ts),
 * the brace (hold Down behind the guard plate), being knocked over, the lamps, and
 * the sparks that fly. main.ts hears about everything through `CombatHooks` (sounds,
 * lessons, reward moments) and calls `throwNet()` when the Net action is pressed.
 */

export interface CombatHooks {
  cue(c: FoeCue, x: number, y: number, kind?: FoeKind): void;
  /** An attack reached Kestrel (blocked ones too; a 'hit' knocks him over and does him no harm). */
  hurt(attack: 'lunge' | 'bolt' | 'slam' | 'charge', result: HitResult): void;
  /** A lamp lit for the first time this visit. */
  lamp(index: number): void;
  keeperBeaten(): void;
  /** Step `n` of a big one's puzzle begins: say its one rule. `torn` is the keeper's shield already gone. */
  round(n: number, boss: 'keeper' | 'warden', torn: boolean): void;
  /** Step `n` has gone on a long while: say exactly what to do. */
  hint(n: number, boss: 'keeper' | 'warden', torn: boolean): void;
  /** The machines waiting here: without the ones that live at the base now. */
  wild?(spawns: FoeSpawn[]): FoeSpawn[];
  /** Kestrel brings one home. False when the base has no room for it. */
  mend?(kind: HelperKind, id: string): boolean;
  /** Show the big one asleep where it was left, on visits after it was switched off. */
  asleep?: boolean;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: number;
  size: number;
  /** Scrap chunks are lit (they're metal); sparks glow. */
  chunk: boolean;
}

const LIME = 0xc6f03a;
const GOLD = 0xffc23a;
const RED = 0xff3a22;

export class CombatLayer implements InteriorCombat {
  readonly field: FoeField;
  braced = false;
  braceAge = 0;
  grace = 0;
  /** He has the net (bracing needs its guard plate), and the wide one. */
  armed = true;
  wide = false;
  private hitStop = 0;
  private lastTilt = 0;
  private lit: boolean[];
  private sparks: Spark[] = [];
  /** Seconds left of his arm going back before the net flies, and of sitting on the floor. */
  private windT = 0;
  /** A press of Net, kept a moment if the net isn't back in his hand yet. */
  private wantT = 0;
  private tumbleT = 0;
  private time = 0;
  private foeLayer: Container | null = null;
  private foeSprites = new Map<Foe, Sprite>();
  /** The machines in 3D (creature3d.ts), and which way each is turning. */
  private foe3d = new Map<Foe, { c: Creature3D; h: number }>();
  private last3d = -1;
  /** The bosses' shields and horns: lit, over the machines. */
  private gear: Graphics | null = null;
  /** The painted shield, horns and speakers, by name. */
  private parts = new Map<string, Sprite>();
  /** Things done from a Collect prompt, handled with the next step's events. */
  private pending: FoeEvent[] = [];
  /** The torn-off shield on its way to the floor, and the grapple line that took it. */
  private plate: { x: number; y: number; vx: number; vy: number; a: number; s: number } | null = null;
  private cable = 0;
  private cableTo = { x: 0, y: 0 };

  constructor(
    private readonly interior: Interior,
    private readonly layout: { lamps: { x: number; y: number; room: number }[]; roomStarts: number[]; spawns: FoeSpawn[]; door: { x: number; y: number }; speakers?: { x: number; y: number }[]; dock?: { x: number; y: number } | null },
    private readonly section: () => SectionSave | undefined,
    private readonly hooks: CombatHooks,
  ) {
    this.field = new FoeField({ tile: 40, solid: (x, y) => interior.solidAt(x, y), clear: (ax, ay, bx, by) => interior.lineClear(ax, ay, bx, by), smash: (x, y) => interior.smash(x, y), wet: (x, y) => interior.wetAt(x, y) }, layout.roomStarts);
    this.field.speakerSpots = layout.speakers ?? [];
    this.field.dock = layout.dock ?? null;
    this.lit = layout.lamps.map(() => false);
    this.begin();
  }

  private waiting(): FoeSpawn[] {
    return this.hooks.wild?.(this.layout.spawns) ?? this.layout.spawns;
  }

  private clearFoeSprites(): void {
    for (const s of this.foeSprites.values()) s.destroy();
    this.foeSprites.clear();
    for (const r of this.foe3d.values()) r.c.destroy();
    this.foe3d.clear();
  }

  /**
   * A machine in 3D: its clip follows its state (walking, the tick's crouch and lunge, the
   * drone's aim, the keeper's slam and charge), pinned to the game's own timers so each
   * tell lines up with the attack. Returns true while the model is drawn (false: the 2D art).
   */
  private drawFoe3d(f: Foe, time: number, dt: number, seen: Set<Foe>): boolean {
    if (f.dead && f.kind !== 'keeper') return false;
    let r = this.foe3d.get(f);
    if (!r) {
      const model: Record<FoeKind, CreatureModel> = f.won
        ? { tick: 'helper_tick', spider: 'helper_spider', drone: 'helper_drone', keeper: 'helper_keeper' }
        : { tick: 'robot_tick', spider: 'robot_spider', drone: 'robot_drone', keeper: 'robot_keeper' };
      const c = new Creature3D(model[f.kind], { units: f.kind === 'tick' ? 2 : 4, tilt: f.kind === 'drone' ? 0.18 : 0.26, turn: 0.5 });
      this.foeLayer!.addChild(c.sprite);
      r = { c, h: f.face };
      this.foe3d.set(f, r);
    }
    seen.add(f);
    r.h += (f.face - r.h) * Math.min(1, dt * 9);
    const c = r.c;
    let clip = 'Idle';
    let rate = 1;
    let phase: number | undefined;
    let x = f.x;
    let y = f.y;
    let rot = 0;
    let feet = true;
    let len = 48;
    let glow = 1;
    if (f.kind === 'tick' || f.kind === 'spider') {
      const cfg = f.kind === 'spider' ? SPIDER : TICK;
      len = f.kind === 'spider' ? 64 : 48;
      if (f.state === 'tell') {
        clip = 'Tell';
        phase = Math.min(1, f.t / cfg.tell);
        glow = 1.3 + phase * 0.7;
      } else if (f.state === 'lunge') {
        clip = 'Lunge';
        phase = Math.min(1, f.t / cfg.lunge);
        glow = 1.8;
      } else if (f.state === 'flipped' || f.state === 'caught') {
        // On its back, legs kicking (hardly, once the net is on it).
        clip = 'Walk';
        rate = f.state === 'caught' ? 0.5 : 2.4;
        feet = false;
        y = f.y - 12;
        rot = Math.PI + Math.sin(time * 16) * (f.state === 'caught' ? 0.02 : 0.08);
        glow = 0.4;
      } else if (Math.abs(f.vx) > 20) {
        clip = 'Walk';
        rate = Math.min(2.4, Math.abs(f.vx) / 90);
      }
    } else if (f.kind === 'drone') {
      len = 58;
      feet = false;
      y = f.y + Math.sin(time * 4.2) * 3;
      if (f.state === 'aim') {
        clip = 'Aim';
        phase = Math.min(1, f.t / (DRONE.track + DRONE.lock));
        glow = 1 + phase;
      } else {
        clip = 'Hover';
        if (f.state === 'flipped' || f.state === 'caught') {
          rate = 0.25;
          y = f.y;
          rot = 0.42 * f.face + (f.state === 'caught' ? 0 : Math.sin(time * 18) * 0.03);
          glow = 0.35;
        } else rot = Math.sin(time * 2.1) * 0.04;
      }
    } else {
      // The Hull Keeper: winds up and slams, rears and charges, heaves when it is stuck, folds down and sleeps when it is switched off.
      len = 158;
      const windS = f.state === 'windSlam' ? Math.min(1, f.t / windTime(f, KEEPER.windSlam)) : f.state === 'smash' ? Math.min(1, f.t / WARDEN.smashAfter) : 0;
      const windC = f.state === 'windCharge' ? Math.min(1, f.t / windTime(f, KEEPER.windCharge)) : 0;
      if (f.dead) {
        const fall = Math.min(1, f.deadT / 1.05);
        const fallEase = fall * fall * (3 - 2 * fall);
        clip = 'Slam';
        phase = 0.3 + 0.32 * fallEase;
        rot = fallEase * 0.1 * f.face;
        if (f.deadT < 0.7) x += Math.sin(time * 40) * 2 * (1 - f.deadT / 0.7);
        glow = Math.max(0, 1 - f.deadT);
      } else if (f.state === 'windSlam' || f.state === 'smash') {
        clip = 'Slam';
        phase = windS * 0.5;
        glow = 1 + windS;
      } else if (f.state === 'roar') {
        clip = 'Slam';
        phase = 0.3;
        x += Math.sin(time * 70) * 3;
        glow = 2.4;
      } else if (f.state === 'slam') {
        clip = 'Slam';
        phase = 0.5 + 0.5 * Math.min(1, f.t / 0.5);
        glow = 2;
      } else if (f.state === 'windCharge') {
        clip = 'Charge';
        phase = windC * 0.45;
        x += Math.sin(time * 60) * 1.8 * windC;
        glow = 1 + windC;
      } else if (f.state === 'charge') {
        clip = 'Charge';
        phase = 0.6;
        glow = 1.8;
      } else if (f.state === 'stuck' && f.shield === 'gone') {
        // Its hammer is stuck in the deck: it heaves at it.
        clip = 'Slam';
        phase = 0.62 + 0.025 * Math.sin(time * 9);
        glow = 1.6 + 0.4 * Math.sin(time * 9);
      } else if (f.state === 'stuck') {
        // Its claw is jammed in the wall: legs shoving, getting nowhere.
        clip = 'Walk';
        rate = 1.1;
        x += Math.sin(time * 11) * 2.4;
        glow = 1.5;
      } else if (f.state === 'brake') {
        clip = 'Charge';
        phase = 0.2;
        rot = -0.1 * f.face;
      } else if (f.state === 'stagger' || f.state === 'dazed') {
        rate = 0.35;
        glow = 1.6 + 0.4 * Math.sin(time * 9);
        x += Math.sin(time * 30) * 2.2;
      } else if (Math.abs(f.vx) > 5) {
        clip = 'Walk';
        rate = Math.min(2, Math.abs(f.vx) / 50);
      }
    }
    const shown = c.render({ dt, clip, rate, phase, heading: r.h, len, x, y, feet, glow: f.dead ? 0 : glow });
    c.sprite.rotation = rot;
    c.sprite.tint = f.flash > 0 ? 0xffdfa8 : f.dead ? 0xa8a29a : 0xffffff;
    return shown;
  }

  /** Remove all combat sprites and the overlay container when leaving or switching interior sections. */
  detach(): void {
    this.clearFoeSprites();
    if (this.foeLayer) {
      destroyTree(this.foeLayer);
      this.foeLayer = null;
      this.gear = null;
      this.parts.clear();
    }
  }

  /** Show a painted part this frame, `height` tall, held at its anchor. False if there is no painting (then it is drawn). */
  private part(name: string, art: 'boss_speaker' | 'boss_shield' | 'boss_horn', at: { x: number; y: number; ax: number; ay: number; height: number; flip?: boolean; rot?: number; tint?: number; behind?: boolean }): boolean {
    const tex = getPropArt().foes[art];
    if (!tex || !this.foeLayer) return false;
    let spr = this.parts.get(name);
    if (!spr) {
      spr = new Sprite(tex);
      this.parts.set(name, spr);
    }
    if (at.behind) this.foeLayer.addChildAt(spr, 0);
    else this.foeLayer.addChild(spr);
    const k = at.height / tex.height;
    spr.visible = true;
    spr.anchor.set(at.ax, at.ay);
    spr.scale.set(at.flip ? -k : k, k);
    spr.position.set(at.x, at.y);
    spr.rotation = at.rot ?? 0;
    spr.tint = at.tint ?? 0xffffff;
    return true;
  }

  /** The keeper's shield, hanging by its hinge. */
  private plateAt(name: string, x: number, y: number, s: number, a: number): boolean {
    return this.part(name, 'boss_shield', { x, y, ax: 0.52, ay: 0.09, height: 96, flip: s < 0, rot: -a * s, tint: 0xb4aa9e });
  }

  /** A fresh visit: every small machine is back, the big one too (asleep once it has been switched off); no lamps lit yet. */
  begin(): void {
    this.clearFoeSprites();
    this.field.friends = [];
    this.field.reset(foesFor(this.waiting(), this.section()));
    if (this.hooks.asleep && keeperBeaten(this.section()))
      for (const s of this.waiting()) {
        if (s.kind !== 'keeper') continue;
        const f = makeFoe(s);
        f.dead = true;
        f.deadT = 99;
        f.shield = s.boss ? 'none' : 'gone';
        if (s.boss && this.field.dock) f.x = this.field.dock.x;
        this.field.foes.push(f);
      }
    this.field.reached = 0;
    this.lit = this.layout.lamps.map(() => false);
    this.sparks = [];
    this.grace = 0;
    this.braced = false;
    this.windT = this.wantT = 0;
    this.tumbleT = 0;
    this.clearBossFx();
  }

  private clearBossFx(): void {
    this.pending = [];
    this.plate = null;
    this.cable = 0;
  }

  /** The Collect prompt here: bring a machine home, throw one of the keeper's switches, tear its loose shield off, or switch a speaker on. */
  act(w: Walker): InteriorAct | null {
    if (this.tumbleT > 0) return null;
    const down = this.hooks.mend ? this.field.netted(w) : null;
    if (down) {
      const kind = down.kind;
      return {
        key: 'mend' + down.id,
        label: 'Bring it home',
        seconds: MEND_SECONDS,
        done: () => {
          if (down.state === 'caught' && this.hooks.mend!(kind, down.id)) this.field.mend(down, this.pending);
        },
      };
    }
    const big = this.hooks.mend ? this.field.asleep(w) : null;
    if (big) {
      return {
        key: 'mend' + big.id,
        label: 'Bring it home',
        seconds: WAKE_SECONDS,
        done: () => {
          if (big.dead && this.hooks.mend!('keeper', big.id)) this.field.mend(big, this.pending);
        },
      };
    }
    const boss = this.field.boss;
    if (!boss) return null;
    if (this.field.canPull(w)) {
      return {
        key: 'pull' + boss.round,
        label: `Throw the ${['first', 'second', 'last'][boss.round - 1]} switch`,
        seconds: KEEPER.pull,
        done: () => {
          w.face = boss.x >= w.x ? 1 : -1;
          this.field.pull(w, this.pending);
        },
      };
    }
    if (!boss.boss) {
      if (!this.interior.canGrapple || !this.field.canTear(w)) return null;
      return {
        key: 'tear',
        label: 'Tear the shield off',
        seconds: KEEPER.tearHold,
        done: () => {
          w.face = boss.x >= w.x ? 1 : -1;
          w.spear = 'hand';
          this.cable = 0.4;
          this.cableTo = { x: boss.x + boss.face * 14, y: boss.y - 104 };
          this.field.tear(this.pending);
        },
      };
    }
    const i = this.field.speakers.findIndex((s) => s.state === 'idle' && Math.abs(w.x - s.x) < 50 && Math.abs(w.y - s.y) < 70);
    if (i < 0) return null;
    return { key: 'speaker' + i, label: 'Switch on the speaker', seconds: SPEAKER.switchHold, done: () => this.field.switchOn(i, this.pending) };
  }

  /** Net was pressed: his arm goes back, and then it flies (step). */
  throwNet(): void {
    if (this.armed) this.wantT = NET.buffer;
  }

  /** On his back, or only just knocked there. */
  get tumbling(): boolean {
    return this.tumbleT > 0;
  }

  steer(inp: InteriorInput, w: Walker, dt: number): InteriorInput {
    this.time += dt;
    this.lastTilt = inp.moveY;
    if (this.tumbleT > 0) {
      // Sat down hard: nothing to do but get up.
      this.braced = false;
      w.guard += -w.guard * Math.min(1, dt * 9);
      return { ...inp, moveX: 0, moveY: 0, jump: false, sprint: false, collect: false };
    }
    // A throw drops the guard, so a perfect brace can be followed up with Down still held.
    const want = this.armed && this.windT <= 0 && this.wantT <= 0 && this.field.aimT > 0.3 && inp.moveY > 0.5 && w.onGround && !inp.jump;
    if (want && !this.braced) this.braceAge = 0;
    this.braced = want;
    if (want) this.braceAge += dt;
    w.guard += ((want ? 1 : 0) - w.guard) * Math.min(1, dt * (want ? 16 : 9));
    if (!want) return inp;
    // Braced: planted where he stands; he can still turn to face the other way.
    if (Math.abs(inp.moveX) > 0.15) w.face = inp.moveX > 0 ? 1 : -1;
    return { ...inp, moveX: 0, sprint: false };
  }

  private rumble(ms: number, weak: number, strong: number): void {
    try {
      const act = (navigator.getGamepads?.()?.[0] as Gamepad & { vibrationActuator?: { playEffect?: (t: string, p: object) => void } } | null)?.vibrationActuator;
      act?.playEffect?.('dual-rumble', { duration: ms, weakMagnitude: weak, strongMagnitude: strong });
    } catch {
      /* rumble unsupported */
    }
  }

  step(dt: number, w: Walker, ev: InteriorEvent[]): void {
    void ev;
    this.grace = Math.max(0, this.grace - dt);
    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - dt);
      return;
    }
    this.tumbleT = Math.max(0, this.tumbleT - dt);
    // A tumble never rolls him into the bilge.
    if (this.tumbleT > 0 && w.vx !== 0 && this.field.overWater(w.x + w.vx * dt + Math.sign(w.vx) * 24, w.y - 10) && !this.field.overWater(w.x, w.y - 10)) w.vx = 0;
    this.field.wide = this.wide;
    this.wantT = Math.max(0, this.wantT - dt);
    if (this.wantT > 0 && this.windT <= 0 && this.tumbleT <= 0 && this.field.ready) {
      this.wantT = 0;
      this.windT = NET.windUp;
    }
    if (this.windT > 0) {
      this.windT = Math.max(0, this.windT - dt);
      if (this.windT === 0) this.field.throwNet();
    }
    const hero: Hero = { x: w.x, y: w.y, face: w.face, onGround: w.onGround, braced: this.braced, braceAge: this.braceAge, grace: this.grace, aimTilt: this.lastTilt, vx: w.vx, grappling: this.interior.grappleOut };
    const fev: FoeEvent[] = this.pending.splice(0);
    this.field.step(dt, hero, fev);
    if (this.cable > 0) {
      this.cable = Math.max(0, this.cable - dt);
      if (this.cable === 0) w.spear = 'back';
    }
    const p = this.plate;
    if (p) {
      p.vy += 1500 * dt;
      p.x += p.vx * dt;
      p.a = Math.min(1.5, p.a + 4 * dt);
      p.y += p.vy * dt;
      if (this.interior.solidAt(p.x, p.y + 30)) {
        p.y = Math.floor((p.y + 30) / 40) * 40 - 30;
        p.vy = Math.abs(p.vy) > 120 ? -p.vy * 0.35 : 0;
        p.vx *= 0.6;
      }
    }
    // The keeper shoved him aside as it walked into him.
    if (hero.x !== w.x && this.interior.standable(hero.x, w.y)) w.x = hero.x;
    for (const e of fev) {
      if (e.type === 'hurt') {
        const dir = w.x >= e.fromX ? 1 : -1;
        if (e.result === 'hit') {
          this.grace = HURT_GRACE;
          this.tumbleT = TUMBLE;
          this.windT = 0;
          w.vx = dir * e.push;
          w.vy = -Math.min(380, e.push * 0.75);
          w.onGround = false;
          this.burst(w.x, w.y - 6, 8, 0xc8b8a0, 160);
          this.rumble(140, 0.35, 0.5);
        } else {
          w.vx = dir * e.push;
          this.burst(w.x + w.face * 18, w.y - (this.braced ? 36 : 58), e.result === 'perfect' ? 16 : 8, e.result === 'perfect' ? LIME : GOLD, 320);
          if (e.result === 'perfect') {
            this.hitStop = HITSTOP.perfect;
            this.rumble(90, 0.5, 0.45);
          } else {
            this.rumble(55, 0.2, 0.15);
          }
        }
        this.hooks.hurt(e.attack, e.result);
      } else if (e.type === 'shove') {
        if (Math.abs(w.x - e.fromX) < BOSS.shoveReach) {
          w.vx = (w.x >= e.fromX ? 1 : -1) * e.push;
          w.vy = -240;
          w.onGround = false;
          this.rumble(200, 0.6, 0.5);
        }
      } else if (e.type === 'round') this.hooks.round(e.n, e.boss, e.shield === 'gone');
      else if (e.type === 'hint') this.hooks.hint(e.n, e.boss, e.shield === 'gone');
      else {
        this.cueFx(e.cue, e.x, e.y, e.kind);
        this.hooks.cue(e.cue, e.x, e.y, e.kind);
        if (e.cue === 'caught' || e.cue === 'keeperDown') {
          this.hitStop = e.cue === 'keeperDown' ? HITSTOP.perfect * 1.4 : HITSTOP.caught;
          this.rumble(e.cue === 'keeperDown' ? 220 : 80, 0.4, e.cue === 'keeperDown' ? 0.85 : 0.35);
        }
        if (e.cue === 'keeperDown') this.hooks.keeperBeaten();
      }
    }
    // Lamps light as he passes (same deck).
    this.layout.lamps.forEach((l, i) => {
      if (!this.lit[i] && Math.abs(w.x - l.x) < 50 && Math.abs(w.y - l.y) < 120) {
        this.lit[i] = true;
        if (i > 0) this.hooks.lamp(i);
      }
    });
    // His arm goes back, swings the net forward, points after it a moment, and comes down.
    const winding = this.windT > 0;
    const thrown = this.field.aimT < 0.42;
    if (winding || thrown) {
      if (thrown && !winding) w.face = Math.cos(this.field.aim) >= 0 ? 1 : -1;
      const out = Math.atan2(Math.sin(this.field.aim), Math.abs(Math.cos(this.field.aim)));
      const swing = Math.min(1, this.field.aimT / 0.11);
      const a = winding ? -0.7 - 1.75 * (1 - this.windT / NET.windUp) : -2.45 + (out + 2.45) * swing;
      w.aim = w.face > 0 ? a : Math.PI - a;
    }
    w.aiming += ((winding || thrown ? 1 : 0) - w.aiming) * Math.min(1, dt * (winding || thrown ? 24 : 7));
    w.tumble += ((this.tumbleT > 0.14 ? 1 : 0) - w.tumble) * Math.min(1, dt * (this.tumbleT > 0.14 ? 16 : 9));
    // Sparks and scrap.
    const keep: Spark[] = [];
    for (const s of this.sparks) {
      s.life -= dt;
      if (s.life <= 0) continue;
      s.vy += (s.chunk ? 1400 : 900) * dt;
      const nx = s.x + s.vx * dt;
      const ny = s.y + s.vy * dt;
      if (s.chunk && this.interior.solidAt(nx, ny)) {
        s.vy *= -0.35;
        s.vx *= 0.6;
      } else {
        s.x = nx;
        s.y = ny;
      }
      keep.push(s);
    }
    this.sparks = keep;
  }

  private burst(x: number, y: number, n: number, color: number, speed: number, chunks = 0, chunkColor = 0x5a3a28): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, life: 0.25 + Math.random() * 0.3, max: 0.55, color, size: 1.4 + Math.random(), chunk: false });
    }
    for (let i = 0; i < chunks; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      const v = 160 + Math.random() * 260;
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.4 + Math.random() * 0.8, max: 2.2, color: Math.random() < 0.5 ? chunkColor : 0x4a4642, size: 3 + Math.random() * 4, chunk: true });
    }
  }

  private cueFx(c: FoeCue, x: number, y: number, kind: FoeKind | undefined): void {
    switch (c) {
      case 'netMiss':
        this.burst(x, y, 4, 0xc8b8a0, 100);
        break;
      case 'slip':
        this.burst(x, y, 5, 0xffffff, 160);
        break;
      case 'caught':
        this.burst(x, y - (kind === 'keeper' ? 70 : 14), 12, GOLD, 220);
        break;
      case 'block':
        this.burst(x, y, 8, GOLD, 240);
        break;
      case 'perfect':
        this.burst(x, y, 18, LIME, 360);
        break;
      case 'mended':
        this.burst(x, y - 14, 22, 0xffd98a, 240, 2);
        break;
      case 'keeperDown':
        this.burst(x, y - 60, 14, GOLD, 180);
        break;
      case 'pull':
        this.burst(x, y, 20, GOLD, 280);
        break;
      case 'docked':
        this.burst(x, y - 90, 26, LIME, 260);
        break;
      case 'keeperBrake':
        this.burst(x, y - 4, 12, GOLD, 260);
        break;
      case 'keeperSlam':
        this.burst(x - KEEPER.halfW, y - 4, 10, 0xc8b8a0, 200, 3, 0x3a3230);
        this.burst(x + KEEPER.halfW, y - 4, 10, 0xc8b8a0, 200, 3, 0x3a3230);
        break;
      case 'keeperWall':
        this.burst(x, y, 16, GOLD, 300, 4);
        break;
      case 'tickLand':
        this.burst(x, y - 4, 4, 0xc8b8a0, 120);
        break;
      case 'crate':
        this.burst(x, y, 8, 0xc8b8a0, 200, 14, 0x7a5a38);
        break;
      case 'crack':
        this.burst(x, y, 20, GOLD, 340, 6);
        break;
      case 'tear': {
        const s = this.field.boss?.face ?? 1;
        this.plate = { x, y: y - 30, vx: s * 150, vy: -260, a: 0.2, s };
        this.burst(x, y, 24, GOLD, 380, 8);
        this.hitStop = HITSTOP.perfect;
        this.rumble(180, 0.5, 0.7);
        break;
      }
      case 'speakerOff':
        this.burst(x, y, 8, GOLD, 200);
        break;
      case 'speakerSmash':
        this.burst(x, y, 16, GOLD, 320, 12);
        break;
    }
  }

  draw(back: Graphics, front: Graphics, em: Graphics, glow: Graphics, time: number): void {
    // The keeper store's shutter, and the frame of the bulkhead door its charge stops against.
    const keeper = this.layout.spawns.find((s) => s.kind === 'keeper' && !s.boss);
    if (keeper) this.drawShutter(back, em, glow);
    if (keeper?.arena) {
      const x = keeper.arena[0];
      back.rect(x - 12, 160, 12, 280).fill({ color: 0x3a3634 }).stroke({ color: 0x1a1614, width: 2 });
      for (let y = 330; y < 430; y += 28) back.poly([x - 12, y, x, y - 10, x, y + 4, x - 12, y + 14]).fill({ color: 0xa8822e, alpha: 0.85 });
    }
    // The line that took the shield.
    if (this.cable > 0) {
      const w = this.interior.walker;
      const k = Math.min(1, (0.4 - this.cable) / 0.14);
      const x0 = w.x + w.face * 16;
      const y0 = w.y - 62;
      const x1 = x0 + (this.cableTo.x - x0) * k;
      const y1 = y0 + (this.cableTo.y - y0) * k;
      front.moveTo(x0, y0).lineTo(x1, y1).stroke({ color: 0x1a1614, width: 4, cap: 'round' });
      front.moveTo(x0, y0).lineTo(x1, y1).stroke({ color: 0x9aa0a4, width: 1.6, cap: 'round' });
      em.circle(x1, y1, 4).fill({ color: GOLD });
    }
    const dock = this.field.dock;
    if (dock) drawDock(dock.x, dock.y, this.field.foes.some((f) => f.boss && f.dead), back, em, glow, time);
    // Lamps: dim amber, then lime once passed.
    this.layout.lamps.forEach((l, i) => {
      const lx = l.x;
      const ly = l.y - 3 * 40 + 8;
      if (this.lit[i]) {
        em.roundRect(lx - 7, ly - 10, 14, 18, 4).fill({ color: LIME, alpha: 0.9 });
        glow.circle(lx, ly, 34 + Math.sin(time * 2 + i) * 3).fill({ color: LIME, alpha: 0.35 });
      } else em.roundRect(lx - 7, ly - 10, 14, 18, 4).fill({ color: 0x8a6a2a, alpha: 0.45 });
    });
    const foeArt = getPropArt().foes;
    if (!this.foeLayer && back.parent) {
      this.foeLayer = new Container();
      const idx = back.parent.getChildIndex(back);
      back.parent.addChildAt(this.foeLayer, idx + 1);
    }
    for (const spr of this.parts.values()) spr.visible = false;
    this.field.speakers.forEach((s, i) => {
      const jolt = s.state === 'blare' ? Math.sin(time * 50) * 1.3 : 0;
      const painted = this.part('speaker' + i, 'boss_speaker', { x: s.x + jolt, y: s.y + 1, ax: 0.5, ay: 1, height: 101, tint: s.state === 'spent' ? 0x6e655e : 0xd8d0c4, behind: true });
      // Its cracks and smoke go over the painting.
      drawSpeaker(s, painted ? front : back, em, glow, time, painted);
    });
    const activeFoes = new Set<Foe>();
    const spiderTex = getCreatureArt().spider;
    const dt3 = this.last3d < 0 ? 0 : Math.max(0, Math.min(0.05, time - this.last3d));
    this.last3d = time;
    const seen3d = new Set<Foe>();
    // A mended one changes its look: let its old body go.
    for (const f of this.field.friends) {
      const old = this.foe3d.get(f);
      if (old && !old.c.name.startsWith('helper_')) {
        old.c.destroy();
        this.foe3d.delete(f);
      }
    }
    for (const f of [...this.field.foes, ...this.field.friends]) {
      if (this.foeLayer && Creature3D.enabled() && this.drawFoe3d(f, time, dt3, seen3d)) {
        const old = this.foeSprites.get(f);
        if (old) {
          old.destroy();
          this.foeSprites.delete(f);
        }
        drawFoeFx(f, em, glow, time, true);
        continue;
      }
      const tex = f.kind === 'spider' ? spiderTex : foeArt[f.kind];
      if (tex && this.foeLayer) {
        if (f.dead && f.kind !== 'keeper') {
          const old = this.foeSprites.get(f);
          if (old) {
            old.destroy();
            this.foeSprites.delete(f);
          }
          continue;
        }
        activeFoes.add(f);
        let spr = this.foeSprites.get(f);
        if (!spr) {
          spr = new Sprite(tex);
          this.foeLayer.addChild(spr);
          this.foeSprites.set(f, spr);
        }
        if (f.kind === 'tick' || f.kind === 'spider') {
          const flipped = f.state === 'flipped' || f.state === 'caught';
          const tell = f.state === 'tell' ? Math.min(1, f.t / TICK.tell) : 0;
          const jitter = tell > 0 ? Math.sin(time * 70) * 1.8 * tell : 0;
          const bob = !flipped && Math.abs(f.vx) > 20 ? Math.abs(Math.sin(time * (f.kind === 'spider' ? 22 : 18))) * (f.kind === 'spider' ? 4 : 3) : 0;
          const sc = (f.kind === 'spider' ? 68 : 52) / Math.max(1, tex.width);
          spr.anchor.set(0.5, flipped ? 0.2 : 0.92);
          spr.scale.set(sc * f.face, flipped ? -sc : sc * (1 - tell * 0.14));
          spr.position.set(f.x + jitter, f.y - bob - (f.state === 'lunge' ? 5 : 0));
          spr.rotation = flipped ? Math.sin(time * 16) * 0.08 : f.state === 'lunge' ? -0.16 * f.face : 0;
        } else if (f.kind === 'drone') {
          const sc = 64 / Math.max(1, tex.width);
          spr.anchor.set(0.5, 0.5);
          spr.scale.set(sc * f.face, sc);
          const down = f.state === 'flipped' || f.state === 'caught';
          spr.position.set(f.x, f.y + (down ? 0 : Math.sin(time * 4.2) * 3));
          spr.rotation = down ? 0.5 * f.face : Math.sin(time * 2.1) * 0.04;
        } else {
          // The Hull Keeper: folds down and sleeps when it is switched off.
          const open = f.state === 'stuck' || f.state === 'stagger';
          const windS = f.state === 'windSlam' ? Math.min(1, f.t / windTime(f, KEEPER.windSlam)) : f.state === 'smash' ? Math.min(1, f.t / WARDEN.smashAfter) : 0;
          const windC = f.state === 'windCharge' ? Math.min(1, f.t / windTime(f, KEEPER.windCharge)) : 0;
          const fall = f.dead ? Math.min(1, f.deadT / 1.05) : 0;
          const fallEase = fall * fall * (3 - 2 * fall);
          const sink = f.dead ? fallEase * 14 : 0;
          const stomp = !f.dead && Math.abs(f.vx) > 5 ? Math.abs(Math.sin(time * 8)) * 4 : 0;
          const dieShake = f.dead && f.deadT < 0.7 ? Math.sin(time * 55) * 3.5 * (1 - f.deadT / 0.7) : 0;
          const shake = dieShake + (windC > 0 ? Math.sin(time * 60) * 1.8 * windC : 0) + (f.state === 'stagger' || f.state === 'dazed' || f.state === 'roar' ? Math.sin(time * 30) * 2.2 : 0);
          const sc = 176 / Math.max(1, tex.width);
          spr.anchor.set(0.45, 0.96);
          spr.scale.set(sc * f.face, sc * (open ? 0.94 : 1));
          spr.position.set(f.x + shake, f.y + sink - stomp);
          spr.rotation = (f.dead ? fallEase * 0.16 : f.state === 'charge' ? 0.12 : -windC * 0.14 - windS * 0.1) * f.face;
        }
        spr.tint = f.flash > 0 ? 0xffdfa8 : f.dead ? 0xa8a29a : 0xffffff;
        drawFoeFx(f, em, glow, time);
      } else {
        drawFoe(f, back, em, glow, time);
      }
    }
    // Over the machines: the bosses' shields and horns, and a shield lying where it fell.
    const painted = new Set<Foe>();
    for (const f of this.field.foes) {
      if (f.kind !== 'keeper' || (f.dead && !f.boss)) continue;
      if (f.boss === 'warden') {
        for (const h of hornHang(f)) if (this.part('horn' + h.k, 'boss_horn', { x: h.x, y: h.y, ax: 0.08, ay: 1, height: 38 + h.keen * 5, flip: h.k < 0, rot: h.a * h.k })) painted.add(f);
      } else if (f.shield !== 'gone') {
        const h = shieldHang(f, time);
        if (this.plateAt('shield', h.x, h.y, f.face, h.a)) painted.add(f);
      }
    }
    const fallen = this.plate && this.plateAt('fallen', this.plate.x, this.plate.y, this.plate.s, this.plate.a);
    if (this.foeLayer) {
      this.gear ??= new Graphics();
      this.foeLayer.addChild(this.gear);
      this.gear.clear();
    }
    const over = this.gear ?? back;
    for (const f of this.field.foes) if (f.kind === 'keeper') drawBossGear(f, over, em, glow, time, painted.has(f));
    if (this.plate && !fallen) drawPlate(over, this.plate.x, this.plate.y, this.plate.s, this.plate.a);
    for (const [f, spr] of this.foeSprites) {
      if (!activeFoes.has(f)) {
        spr.destroy();
        this.foeSprites.delete(f);
      }
    }
    for (const [f, r] of this.foe3d) {
      if (!seen3d.has(f)) {
        r.c.destroy();
        this.foe3d.delete(f);
      }
    }
    // Shockwaves: a rolling ridge of dust and a hot line along the floor.
    for (const wv of this.field.waves) {
      const k = wv.life / KEEPER.waveLife;
      back.moveTo(wv.x - wv.dir * 30, wv.y).quadraticCurveTo(wv.x - wv.dir * 4, wv.y - 34 * k, wv.x + wv.dir * 6, wv.y).closePath().fill({ color: 0xb8a890, alpha: 0.55 * k });
      em.moveTo(wv.x - wv.dir * 40, wv.y - 1).lineTo(wv.x + wv.dir * 6, wv.y - 1).stroke({ color: GOLD, width: 3, alpha: 0.8 * k });
      glow.ellipse(wv.x, wv.y - 8, 26, 12).fill({ color: 0xff8a2a, alpha: 0.4 * k });
    }
    // The nets: over the machines, round the keeper's legs, in the air, and in his hand.
    for (const f of this.field.foes) drawWrapped(f, over, em, time);
    const walker = this.interior.walker;
    const n = this.field.net;
    if (n) {
      const hand = walker.hand();
      const back = n.back ? { x: n.x - hand.x, y: n.y - hand.y } : { x: n.vx, y: n.vy };
      drawNet(front, em, n, back, this.field.netRadius(n) * (n.back ? 0.6 : 1), hand, n.back ? 0.85 : 1);
    } else if (this.windT > 0) drawBundle(front, em, walker.hand().x, walker.hand().y, walker.face);
    if (this.tumbleT > 0) drawStars(em, walker.x, walker.y - 84, time, Math.min(1, this.tumbleT * 5));
    // The drones' hot bolts (lime once sent back), with ember trails.
    for (const s of this.field.shots) {
      const sp = Math.hypot(s.vx, s.vy) || 1;
      const ux = s.vx / sp;
      const uy = s.vy / sp;
      const col = s.returned ? LIME : RED;
      em.moveTo(s.x - ux * 28, s.y - uy * 28).lineTo(s.x - ux * 3, s.y - uy * 3).stroke({ color: col, width: 4.6, alpha: 0.42, cap: 'round' });
      em.moveTo(s.x - ux * 17, s.y - uy * 17).lineTo(s.x, s.y).stroke({ color: 0xfff2c8, width: 2.2, alpha: 0.88, cap: 'round' });
      const px = -uy;
      const py = ux;
      em.poly([
        s.x + ux * 5, s.y + uy * 5,
        s.x - ux * 5 + px * 2.4, s.y - uy * 5 + py * 2.4,
        s.x - ux * 7, s.y - uy * 7,
        s.x - ux * 5 - px * 2.4, s.y - uy * 5 - py * 2.4,
      ]).fill({ color: s.returned ? 0xdcff72 : 0xff7050 }).stroke({ color: 0x241b10, width: 0.9 });
      em.circle(s.x + ux * 2, s.y + uy * 2, 2.6).fill({ color: 0xfff8dc });
      glow.circle(s.x, s.y, 17).fill({ color: col, alpha: 0.42 });
    }
    for (const s of this.sparks) {
      const a = Math.min(1, s.life / (s.max * 0.5));
      if (s.chunk) back.rect(s.x - s.size / 2, s.y - s.size / 2, s.size, s.size * 0.7).fill({ color: s.color, alpha: a });
      else {
        em.moveTo(s.x, s.y).lineTo(s.x - s.vx * 0.028, s.y - s.vy * 0.028).stroke({ color: s.color, width: s.size * 1.15, alpha: a, cap: 'round' });
        em.circle(s.x, s.y, s.size * 0.55).fill({ color: 0xfff8e0, alpha: a * 0.85 });
      }
    }
  }

  private drawShutter(g: Graphics, em: Graphics, glow: Graphics): void {
    const open = !!this.section()?.taken.includes('k');
    const x = 63 * 40;
    const top = 8 * 40;
    const bottom = 11 * 40;
    if (open) {
      g.rect(x + 2, top - 6, 36, 10).fill({ color: 0x4a4440 });
      g.rect(x + 2, top + 2, 36, 3).fill({ color: 0xa8822e, alpha: 0.6 });
      em.circle(x + 20, top - 14, 3).fill({ color: LIME, alpha: 0.9 });
      return;
    }
    g.rect(x + 2, top, 36, bottom - top).fill({ color: 0x4a4440 });
    for (let yy = top + 8; yy < bottom; yy += 12) g.rect(x + 2, yy, 36, 3).fill({ color: 0x2a2826 });
    g.rect(x + 8, top + 30, 5, 50).fill({ color: 0x7a3e22, alpha: 0.5 });
    em.circle(x + 20, top - 14, 3).fill({ color: RED, alpha: 0.9 });
    glow.circle(x + 20, top - 14, 12).fill({ color: RED, alpha: 0.3 });
  }

  lights(): Light[] {
    const out: Light[] = [];
    for (const f of this.field.foes) {
      if (f.dead) continue;
      if (f.kind === 'keeper' && (f.state === 'stuck' || f.state === 'stagger')) out.push({ x: f.x, y: f.y - 70, radius: 260, intensity: 1.1, color: [1, 0.62, 0.22], haze: 0.06 });
      // A boss about to attack lights itself, so its wind-up reads in the dark.
      if (f.kind === 'keeper' && ['windSlam', 'windCharge', 'charge', 'smash', 'roar'].includes(f.state)) out.push({ x: f.x, y: f.y - 100, radius: 250, intensity: 0.95, color: [1, 0.5, 0.32], haze: 0.05 });
      if (f.kind === 'drone' && f.state === 'aim') out.push({ x: f.x, y: f.y + 20, radius: 160, intensity: 0.8, color: [1, 0.7, 0.3], haze: 0.05 });
    }
    for (const s of this.field.speakers) if (s.state === 'blare') out.push({ x: s.x, y: s.y - 80, radius: 220, intensity: 1, color: [1, 0.66, 0.25], haze: 0.05 });
    this.layout.lamps.forEach((l, i) => {
      if (this.lit[i]) out.push({ x: l.x, y: l.y - 110, radius: 280, intensity: 0.7, color: [0.78, 0.95, 0.4], haze: 0.04 });
    });
    return out.slice(0, 6);
  }
}
