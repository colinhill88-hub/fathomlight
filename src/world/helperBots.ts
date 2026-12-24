import { Container, Graphics } from 'pixi.js';
import { Creature3D } from '../actors/creature3d';
import { helpersOf, type Helper } from '../game/helpers';
import type { SaveData } from '../game/state';

/**
 * The won-over machines at home (rules in src/game/helpers.ts): a rust tick
 * crawling over the Grand Tank's glass with its bristle roller, a weld drone
 * hovering by a press, a spider tick walking the deck with its load, and the
 * Hull Keeper bringing in slabs of old hull. Drawing only. The glass crawl follows Colin's Unity scrubber bots: cross to a pane,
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
  deck: { x0: number; x1: number; y: number; tray: number } | null;
}

/** Everyone who lives at the base, drawn in its rooms. */
export class HelperBots {
  readonly view = new Container();
  readonly glow = new Graphics();
  private readonly g = new Graphics();
  private readonly glass = new Map<number, GlassCrawler>();
  private readonly walkers = new Map<number, { c: Creature3D; x: number; face: number; h: number; wait: number; toTray: boolean }>();

  constructor() {
    this.view.addChild(this.g);
  }

  update(dt: number, time: number, save: SaveData, places: HelperPlaces): void {
    this.g.clear();
    this.glow.clear();
    const here = new Set<number>();
    let drones = 0;
    let feet = 0;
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
      else if (h.kind === 'spider' && places.deck) this.spider(h, feet++, dt, places.deck);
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
      w = { c: new Creature3D(model, { units: 2, tilt: 0.2, turn: 0.5 }), x, face: 1, h: 1, wait: 0, toTray: true };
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

  private spider(h: Helper, i: number, dt: number, deck: NonNullable<HelperPlaces['deck']>): void {
    const w = this.walker(h, 'helper_spider', deck.tray);
    const far = i % 2 ? deck.x0 + 50 : deck.x1 - 50;
    const to = w.toTray ? deck.tray - 40 + i * 50 : far;
    let moving = false;
    if (w.wait > 0) w.wait -= dt;
    else {
      const dx = to - w.x;
      if (Math.abs(dx) < 3) {
        w.toTray = !w.toTray;
        w.wait = 1.6;
      } else {
        w.face = dx > 0 ? 1 : -1;
        w.x += Math.sign(dx) * Math.min(Math.abs(dx), 58 * dt);
        moving = true;
      }
    }
    w.h += (w.face - w.h) * Math.min(1, dt * 7);
    if (!w.c.render({ dt, clip: moving ? 'Walk' : 'Idle', rate: 0.8, heading: w.h, len: 62, x: w.x, y: deck.y, feet: true, glow: 1 })) {
      for (const u of [-20, -8, 8, 20]) this.g.moveTo(w.x + u * 0.5, deck.y - 22).lineTo(w.x + u, deck.y - 30).lineTo(w.x + u * 1.5, deck.y).stroke({ color: DARK, width: 2.4 });
      this.g.ellipse(w.x, deck.y - 25, 21, 11).fill(PAINT).stroke({ color: DARK, width: 2 });
      this.g.rect(w.x - 13, deck.y - 46, 26, 12).fill(0xa08c63).stroke({ color: 0x8f723c, width: 2 });
      this.g.circle(w.x + w.face * 20, deck.y - 24, 3.4).fill(AMBER);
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
    this.glass.clear();
    this.walkers.clear();
    this.view.destroy({ children: true });
    this.glow.destroy();
  }
}
