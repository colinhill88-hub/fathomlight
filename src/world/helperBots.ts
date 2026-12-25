import { Container, Graphics } from 'pixi.js';
import { Creature3D } from '../actors/creature3d';
import { helpersOf, type Helper } from '../game/helpers';
import type { SaveData } from '../game/state';

/**
 * The won-over machines at home (rules in src/game/helpers.ts): a rust tick
 * crawling over the Grand Tank's glass with its bristle roller, a weld drone
 * hovering by a press, a spider tick walking the deck with its load or running
 * in its wheel, and the Hull Keeper bringing in slabs of old hull. Drawing only. The glass crawl follows Colin's Unity scrubber bots: cross to a pane,
 * stop and buff it, then on to one nearby.
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const PAINT = 0xd9a02c;
const DARK = 0x3b3f3e;
const AMBER = 0xffb347;
const BRISTLE = 0xe9e2cf;

/** One scrubber on a sheet of glass. Seen from the room, so its back is toward us and it can crawl any way up. */
export class GlassCrawler {
  readonly view = new Container();
  private readonly g = new Graphics();
  private readonly foam = new Graphics();
  private readonly body: Creature3D;
  private a = -0.6;
  private tx = 0;
  private ty = 0;
  private buff = 0;
  private placed = false;
  private foamT = 0;
  private bits: { x: number; y: number; r: number; life: number }[] = [];
  x = 0;
  y = 0;

  constructor(private seed: number) {
    this.body = new Creature3D('helper_tick', { units: 2, turn: 0, tilt: 1.28 });
    this.view.addChild(this.foam, this.g, this.body.sprite);
  }

  private rand(): number {
    this.seed = (this.seed * 16807 + 11) % 2147483647;
    return this.seed / 2147483647;
  }

  private next(box: Box, len: number): void {
    const m = len * 0.75;
    const reach = Math.max(len * 2.5, box.w * 0.3);
    const inX = (v: number) => Math.max(box.x + m, Math.min(box.x + box.w - m, v));
    const inY = (v: number) => Math.max(box.y + m, Math.min(box.y + box.h - m, v));
    this.tx = inX(this.x + (this.rand() * 2 - 1) * reach);
    this.ty = inY(this.y + (this.rand() * 2 - 1) * reach * 0.7);
  }

  /** The point its roller is touching. */
  get brush(): { x: number; y: number } {
    return { x: this.x + Math.cos(this.a) * this.len * 0.5, y: this.y + Math.sin(this.a) * this.len * 0.5 };
  }
  private len = 40;

  update(dt: number, time: number, box: Box, len: number): void {
    this.len = len;
    if (!this.placed || this.x < box.x - 4 || this.x > box.x + box.w + 4 || this.y > box.y + box.h + 4) {
      this.placed = true;
      this.x = box.x + box.w * (0.25 + this.rand() * 0.5);
      this.y = box.y + box.h * (0.25 + this.rand() * 0.3);
      this.next(box, len);
    }
    let rate = 1;
    if (this.buff > 0) {
      // Buffing a pane: small strokes on the spot.
      this.buff -= dt;
      this.x += Math.cos(this.a) * Math.cos(time * 7) * len * 0.5 * dt;
      this.y += Math.sin(this.a) * Math.cos(time * 7) * len * 0.5 * dt;
      rate = 1.4;
      if (this.buff <= 0) this.next(box, len);
    } else {
      const dx = this.tx - this.x;
      const dy = this.ty - this.y;
      const d = Math.hypot(dx, dy);
      if (d < len * 0.12) this.buff = 2.4 + this.rand() * 2.2;
      else {
        let turn = Math.atan2(dy, dx) - this.a;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        this.a += Math.max(-1.7 * dt, Math.min(1.7 * dt, turn));
        // It turns on the spot first, then goes.
        const go = Math.max(0, Math.cos(turn)) ** 3 * len * 0.62 * dt;
        const step = Math.min(go, d);
        this.x += Math.cos(this.a) * step;
        this.y += Math.sin(this.a) * step;
      }
    }
    // Suds off the roller.
    this.foamT -= dt;
    if (this.foamT <= 0) {
      this.foamT = this.buff > 0 ? 0.09 : 0.2;
      const b = this.brush;
      const s = (this.rand() * 2 - 1) * len * 0.26;
      this.bits.push({ x: b.x - Math.sin(this.a) * s, y: b.y + Math.cos(this.a) * s, r: len * (0.016 + this.rand() * 0.028), life: 1 });
    }
    this.foam.clear();
    for (const q of this.bits) {
      q.life -= dt * 0.8;
      q.y -= dt * len * 0.12;
      if (q.life > 0) this.foam.circle(q.x, q.y, q.r).fill({ color: 0xf4f1e4, alpha: q.life * 0.5 });
    }
    this.bits = this.bits.filter((q) => q.life > 0);
    const shown = this.body.render({ dt, clip: 'Walk', rate, heading: 1, len, x: this.x, y: this.y, feet: false, glow: 1 });
    this.body.sprite.rotation = this.a;
    this.g.clear();
    if (!shown) drawFromAbove(this.g, this.x, this.y, this.a, len);
  }

  destroy(): void {
    this.body.destroy();
    this.view.destroy({ children: true });
  }
}

/** The drawn scrubber, until its model is in (or without WebGL2). */
function drawFromAbove(g: Graphics, x: number, y: number, a: number, len: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const at = (u: number, v: number): [number, number] => [x + (c * u - s * v) * len, y + (s * u + c * v) * len];
  for (const side of [-1, 1])
    for (const u of [-0.24, 0, 0.2]) g.moveTo(...at(u * 0.8, side * 0.16)).lineTo(...at(u * 1.3, side * 0.4)).stroke({ color: DARK, width: len * 0.05, cap: 'round' });
  g.poly([at(-0.4, -0.12), at(-0.28, -0.22), at(0.16, -0.22), at(0.28, -0.1), at(0.28, 0.1), at(0.16, 0.22), at(-0.28, 0.22), at(-0.4, 0.12)].flat()).fill(PAINT).stroke({ color: DARK, width: len * 0.03 });
  g.poly([at(0.42, -0.28), at(0.54, -0.28), at(0.54, 0.28), at(0.42, 0.28)].flat()).fill(BRISTLE).stroke({ color: DARK, width: len * 0.025 });
  g.circle(...at(0.3, 0), len * 0.06).fill(AMBER);
}

/** Where things are in the base's rooms, for the machines that work on the floor. */
export interface HelperPlaces {
  /** The Grand Tank's glass. */
  glass: Box | null;
  /** Each press room: where a drone can hover, and whether it is pressing now. */
  presses: { x: number; y: number; busy: boolean }[];
  /** A stretch of deck to walk (level y), with the collection tray on it. */
  deck: { x0: number; x1: number; y: number; tray: number; wheel: number | null } | null;
  /** The spiders' wheel (factory.ts): is one of them free to run, and how long it still turns. */
  wheel: { on: boolean; spin: number };
}

/** The spider's length on screen, and its model's (helper_spider.glb): the wheel is drawn to the same scale. */
const SPIDER_LEN = 62;
const SPIDER_UNITS = 0.968;
const SCALE = SPIDER_LEN / SPIDER_UNITS;
/** How the walkers are turned to the camera. The wheel must match, or its runner would not fit in it. */
const POSE = { tilt: 0.2, turn: 0.5 };
/** The wheel's floor above the deck, and its radius (WHEEL_FLOOR and WHEEL_R in scripts/creatures3d/helpers.py). */
const FLOOR = 0.15 * SCALE * Math.cos(POSE.tilt);
const RADIUS = 0.8 * SCALE;
/** How fast it turns with a spider in it (radians a second). */
const TURNING = 2.3;

/** The running wheel: the half behind the spider, then the spider, then the near rim. */
class SpiderWheel {
  readonly view = new Container();
  private readonly back = new Creature3D('helper_wheel', { units: 4, ...POSE, form: { shape: 0 } });
  private readonly front = new Creature3D('helper_wheel', { units: 4, ...POSE, form: { shape: 1 } });
  private readonly g = new Graphics();
  private angle = 0;
  speed = 0;

  constructor() {
    this.view.addChild(this.g, this.back.sprite, this.front.sprite);
  }

  /** Put the runner between the two halves. */
  board(c: Creature3D): void {
    if (c.sprite.parent !== this.view) this.view.addChildAt(c.sprite, 2);
  }

  update(dt: number, x: number, y: number, running: boolean, turning: boolean): void {
    // It gathers speed under the spider, and runs down slowly once the spider has hopped off.
    const to = running ? TURNING : 0;
    this.speed += (to - this.speed) * Math.min(1, dt * (running ? 1.4 : turning ? 0.09 : 0.8));
    this.angle = (this.angle + this.speed * dt) % (Math.PI * 2);
    const f = { dt, clip: 'Spin', phase: this.angle / (Math.PI * 2), heading: 1, len: 1, scale: SCALE, origin: true, x, y, glow: Math.min(1.3, (this.speed / TURNING) * 1.3) };
    this.g.clear();
    const shown = this.back.render(f);
    if (this.front.render(f) && shown) return;
    const cy = y - FLOOR - RADIUS;
    for (let k = 0; k < 6; k++) this.g.moveTo(x, cy).lineTo(x + Math.sin(this.angle + (k * Math.PI) / 3) * RADIUS, cy - Math.cos(this.angle + (k * Math.PI) / 3) * RADIUS);
    this.g.stroke({ color: DARK, width: 2.4 });
    this.g.circle(x, cy, RADIUS).stroke({ color: PAINT, width: 5 });
    this.g.rect(x - RADIUS * 0.9, y - 5, RADIUS * 2.2, 5).fill(DARK);
    this.g.roundRect(x + RADIUS + 2, y - 24, 20, 20, 5).fill(PAINT).circle(x + RADIUS + 12, y - 28, 4).fill({ color: AMBER, alpha: 0.3 + 0.7 * Math.min(1, this.speed / TURNING) });
  }

  destroy(): void {
    this.back.destroy();
    this.front.destroy();
    this.view.destroy({ children: true });
  }
}

/** Everyone who lives at the base, drawn in its rooms. */
export class HelperBots {
  readonly view = new Container();
  readonly glow = new Graphics();
  private readonly g = new Graphics();
  private readonly glass = new Map<number, GlassCrawler>();
  private readonly walkers = new Map<number, { c: Creature3D; x: number; face: number; h: number; wait: number; toTray: boolean; aboard: number }>();
  private wheel: SpiderWheel | null = null;

  constructor() {
    this.view.addChild(this.g);
  }

  update(dt: number, time: number, save: SaveData, places: HelperPlaces): void {
    this.g.clear();
    this.glow.clear();
    const here = new Set<number>();
    let drones = 0;
    let feet = 0;
    // The last to come home is the one that runs.
    const wheelX = places.deck?.wheel ?? null;
    const spiders = helpersOf(save).filter((h) => h.kind === 'spider');
    const runner = places.wheel.on && wheelX !== null ? spiders[spiders.length - 1]?.id ?? 0 : 0;
    if (wheelX !== null && spiders.length && !this.wheel) {
      this.wheel = new SpiderWheel();
      this.view.addChildAt(this.wheel.view, 0);
    } else if (this.wheel && (wheelX === null || !spiders.length)) {
      for (const w of this.walkers.values()) if (w.c.sprite.parent === this.wheel.view) this.view.addChild(w.c.sprite);
      this.wheel.destroy();
      this.wheel = null;
    }
    if (this.wheel) {
      this.wheel.update(dt, wheelX!, places.deck!.y, (this.walkers.get(runner)?.aboard ?? 0) >= 1, places.wheel.spin > 0);
      // The dynamo's lamp shines as fast as the wheel turns.
      const lit = Math.min(1, this.wheel.speed / TURNING);
      const [lx, ly] = [wheelX! + 0.905 * SCALE, places.deck!.y - 0.47 * SCALE];
      if (lit > 0.03) this.glow.circle(lx, ly, 15).fill({ color: AMBER, alpha: 0.1 * lit }).circle(lx, ly, 8.5).fill({ color: AMBER, alpha: 0.24 * lit }).circle(lx, ly, 3.6).fill({ color: 0xffe2ac, alpha: 0.9 * lit });
    }
    for (const h of helpersOf(save)) {
      here.add(h.id);
      if (h.kind === 'tick' && places.glass) {
        let q = this.glass.get(h.id);
        if (!q) {
          q = new GlassCrawler(h.id * 7919 + 17);
          this.glass.set(h.id, q);
          this.view.addChild(q.view);
        }
        q.update(dt, time, places.glass, 54);
      } else if (h.kind === 'drone') this.drone(h, drones++, dt, time, places);
      else if (h.kind === 'spider' && places.deck) this.spider(h, feet++, dt, places.deck, h.id === runner);
      else if (h.kind === 'keeper' && places.deck) this.keeper(h, dt, places.deck);
    }
    for (const [id, q] of this.glass)
      if (!here.has(id)) {
        q.destroy();
        this.glass.delete(id);
      }
    for (const [id, w] of this.walkers)
      if (!here.has(id)) {
        w.c.destroy();
        this.walkers.delete(id);
      }
  }

  private walker(h: Helper, model: 'helper_drone' | 'helper_spider' | 'helper_keeper', x: number) {
    let w = this.walkers.get(h.id);
    if (!w) {
      w = { c: new Creature3D(model, { units: 2, ...POSE }), x, face: 1, h: 1, wait: 0, toTray: true, aboard: 0 };
      this.walkers.set(h.id, w);
      this.view.addChild(w.c.sprite);
    }
    return w;
  }

  private drone(h: Helper, i: number, dt: number, time: number, places: HelperPlaces): void {
    const at = places.presses.length ? places.presses[i % places.presses.length] : places.deck ? { x: places.deck.x0 + 120, y: places.deck.y - 130, busy: false } : null;
    if (!at) return;
    const row = places.presses.length ? Math.floor(i / places.presses.length) : i;
    const w = this.walker(h, 'helper_drone', at.x);
    // It drifts from one side of the machine to the other, always turned to face it.
    const swing = Math.sin(time * 0.35 + h.id * 1.7 + row * 2.1);
    const side = swing >= 0 ? 1 : -1;
    const x = at.x + swing * 74;
    const y = at.y - row * 26 + Math.sin(time * 1.9 + h.id) * 5;
    w.h += (-side - w.h) * Math.min(1, dt * 4);
    const work = at.busy && Math.abs(swing) > 0.45;
    if (!w.c.render({ dt, clip: work ? 'Aim' : 'Hover', phase: work ? 0.6 : undefined, heading: w.h, len: 54, x, y, feet: false, glow: 1 })) {
      this.g.ellipse(x, y, 24, 15).fill(PAINT).stroke({ color: DARK, width: 2 });
      this.g.ellipse(x - 8, y - 18, 11, 2.5).stroke({ color: DARK, width: 2 }).ellipse(x + 9, y - 18, 11, 2.5).stroke({ color: DARK, width: 2 });
      this.g.circle(x - side * 21, y, 4).fill(AMBER);
    }
    if (work)
      for (let k = 0; k < 4; k++) {
        const u = (time * 2.4 + k * 0.27) % 1;
        this.glow.circle(x - side * (24 + u * 12), y + 20 + u * u * 26, 1.7 * (1 - u) + 0.4).fill({ color: 0xffd98a, alpha: 1 - u });
      }
  }

  private spider(h: Helper, i: number, dt: number, deck: NonNullable<HelperPlaces['deck']>, runs: boolean): void {
    const w = this.walker(h, 'helper_spider', deck.tray);
    // With a wheel at that end of the deck, they all fetch from the other one.
    const far = i % 2 || deck.wheel !== null ? deck.x0 + 50 + (deck.wheel !== null ? i * 46 : 0) : deck.x1 - 50;
    const to = runs ? deck.wheel! : w.toTray ? deck.tray - 40 + (deck.wheel !== null ? -i * 46 : i * 50) : far;
    let moving = false;
    if (runs ? Math.abs(to - w.x) < 3 : w.aboard > 0) {
      // Up over the near rim, or back down to the deck.
      w.aboard = Math.max(0, Math.min(1, w.aboard + (runs ? dt : -dt) / 0.45));
      if (runs) w.x = to;
      w.face = 1;
      w.wait = 0;
      moving = true;
    } else if (w.wait > 0 && !runs) w.wait -= dt;
    else {
      const dx = to - w.x;
      if (Math.abs(dx) < 3 && !runs) {
        w.toTray = !w.toTray;
        w.wait = 1.6;
      } else {
        w.face = dx > 0 ? 1 : -1;
        w.x += Math.sign(dx) * Math.min(Math.abs(dx), 58 * dt);
        moving = true;
      }
    }
    w.h += (w.face - w.h) * Math.min(1, dt * 7);
    if (this.wheel && w.aboard > 0.5) this.wheel.board(w.c);
    else if (w.c.sprite.parent !== this.view) this.view.addChild(w.c.sprite);
    const y = deck.y - w.aboard * FLOOR - Math.sin(Math.PI * w.aboard) * 9;
    // In the wheel its legs keep up with the treads.
    const rate = w.aboard >= 1 ? 0.35 + ((this.wheel?.speed ?? 0) / TURNING) * 1.15 : 0.8;
    if (!w.c.render({ dt, clip: moving ? 'Walk' : 'Idle', rate, heading: w.h, len: SPIDER_LEN, x: w.x, y, feet: true, glow: 1 })) {
      for (const u of [-20, -8, 8, 20]) this.g.moveTo(w.x + u * 0.5, y - 22).lineTo(w.x + u, y - 30).lineTo(w.x + u * 1.5, y).stroke({ color: DARK, width: 2.4 });
      this.g.ellipse(w.x, y - 25, 21, 11).fill(PAINT).stroke({ color: DARK, width: 2 });
      this.g.rect(w.x - 13, y - 46, 26, 12).fill(0xa08c63).stroke({ color: 0x8f723c, width: 2 });
      this.g.circle(w.x + w.face * 20, y - 24, 3.4).fill(AMBER);
    }
  }

  /** The heavy lifter: in from the edge of the deck with a slab of hull in its claw, down at the tray, and out for more. */
  private keeper(h: Helper, dt: number, deck: NonNullable<HelperPlaces['deck']>): void {
    const len = 118;
    const out = deck.x0 + 70;
    const w = this.walker(h, 'helper_keeper', out);
    const to = w.toTray ? Math.max(out + 60, deck.tray - 130) : out;
    let moving = false;
    if (w.wait > 0) w.wait -= dt;
    else {
      const dx = to - w.x;
      if (Math.abs(dx) < 3) {
        w.toTray = !w.toTray;
        w.wait = 5;
      } else {
        w.face = dx > 0 ? 1 : -1;
        w.x += Math.sign(dx) * Math.min(Math.abs(dx), 30 * dt);
        moving = true;
      }
    }
    w.h += (w.face - w.h) * Math.min(1, dt * 4);
    const y = deck.y;
    // The slab it holds up in front (on the way in, and while it sets it down).
    if (w.toTray || w.wait > 3.4) {
      const x = w.x + w.h * len * 0.5;
      const down = w.toTray ? 0 : Math.min(1, (5 - w.wait) / 1.4) * 30;
      this.g.poly([x - 20, y - 74 + down, x + 17, y - 78 + down, x + 22, y - 36 + down, x - 16, y - 32 + down]).fill(0x6d5a4c).stroke({ color: DARK, width: 2.4 });
      this.g.moveTo(x - 17, y - 66 + down).lineTo(x + 17, y - 70 + down).stroke({ color: 0x96806c, width: 2 });
      for (const [a, b] of [[-14, -62], [13, -65], [-10, -42], [16, -45]] as const) this.g.circle(x + a, y + b + down, 1.8).fill(0xc8b498);
    }
    if (!w.c.render({ dt, clip: moving ? 'Walk' : 'Idle', rate: 0.6, heading: w.h, len, x: w.x, y, feet: true, glow: 1 })) {
      this.g.roundRect(w.x - 24, y - 78, 48, 52, 9).fill(PAINT).stroke({ color: DARK, width: 2.6 });
      for (const k of [-1, 1]) this.g.rect(w.x + k * 14 - 6, y - 28, 12, 28).fill(DARK);
      this.g.circle(w.x + w.face * 12, y - 84, 11).fill(PAINT).stroke({ color: DARK, width: 2.4 });
      this.g.circle(w.x + w.face * 19, y - 84, 4).fill(AMBER);
    }
  }

  destroy(): void {
    for (const q of this.glass.values()) q.destroy();
    for (const w of this.walkers.values()) w.c.destroy();
    this.wheel?.destroy();
    this.wheel = null;
    this.glass.clear();
    this.walkers.clear();
    this.view.destroy({ children: true });
    this.glow.destroy();
  }
}
