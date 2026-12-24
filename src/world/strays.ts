import { Container, Graphics, Sprite } from 'pixi.js';
import { loadRiverArt, riverTexture } from '../art/riverArt';
import { looks, STRAYS, type Stray, type StrayId } from '../game/strays';
import { mulberry32, WORLD_SEED } from '../rng';
import { bend, bentMesh, type Bent } from './bentAnimal';
import { EYE } from './sleeper';
import { groundIn, groundY } from './terrain';

/**
 * P43: the strays at the river mouth (rules in src/game/strays.ts): the puddle, the pail in Kestrel's hand, the
 * friends in the pools, and the hatchling by the giant's eye, which is there wherever the giant is.
 */
const LENGTH: Record<StrayId, number> = { ray: 74, puffer: 50, octopus: 56, hatchling: 62 };
const PAIL = 25;
/** Seconds between splashes in the puddle. */
const SPLASH = 2.3;

interface Friend extends Bent {
  tx: number;
  ty: number;
  wait: number;
}
interface Frame {
  dt: number;
  time: number;
  viewX0: number;
  viewX1: number;
  sea: number;
  /** Kestrel is past the passage, at the river mouth. */
  here: boolean;
  /** The base is at the river mouth. */
  river: boolean;
  night: readonly [number, number, number];
  kestrel: { x: number; y: number };
  hand: { x: number; y: number };
  /** The one in the puddle now, the one in the pail, and how many are where they belong. */
  puddle: Stray | null;
  pail: Stray | null;
  home: number;
}

export class StrayAnimals {
  readonly view = new Container({ label: 'strays' });
  /** The pail, in front of Kestrel. */
  readonly front = new Container({ label: 'pail' });
  private readonly pool = new Container();
  private readonly rings = new Graphics();
  private readonly dropArt = new Graphics();
  private lying: Sprite | null = null;
  private pail: { g: Container; animal: Sprite } | null = null;
  private lyingId: StrayId | null = null;
  private pailId: StrayId | null = null;
  private readonly friends = new Map<StrayId, Friend>();
  private readonly drops: { x: number; y: number; vx: number; vy: number; life: number }[] = [];
  private swing = 0;
  private swingV = 0;
  private lastX = 0;
  private splashIn = 1;
  private readonly rng = mulberry32(WORLD_SEED ^ 0x57a7);
  /** It has just splashed in its puddle (for the sound). */
  splashed = false;

  constructor() {
    const water = new Graphics()
      .ellipse(0, 7, 54, 9).fill(0x6e5236)
      .ellipse(0, 6, 48, 6.5).fill(0xa9b99c)
      .ellipse(-12, 4, 24, 2.4).fill({ color: 0xf3f0d6, alpha: 0.7 });
    this.pool.addChild(water, this.rings);
    this.view.addChild(this.pool, this.dropArt);
  }

  /** Water thrown up at a point. */
  splash(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++) this.drops.push({ x: x + (this.rng() - 0.5) * 26, y, vx: (this.rng() - 0.5) * 150, vy: -90 - this.rng() * 150, life: 0.7 });
  }

  /** Out of the pail and into the water: it swims on from here. */
  letGo(s: Stray, x: number, y: number): void {
    this.splash(x, y, 16);
    // The hatchling goes its own way, and is by the giant's eye when he gets there.
    if (s.id !== 'hatchling') this.add(s.id, x, y);
  }

  private add(id: StrayId, x: number, y: number): Friend {
    const { mesh, rest } = bentMesh(riverTexture(id), LENGTH[id]);
    const body = new Container();
    body.addChild(mesh);
    this.view.addChildAt(body, 0);
    const f: Friend = { body, mesh, rest, len: LENGTH[id], x, y, vx: 0, vy: 0, swing: this.rng() * 6, face: 1, tx: x, ty: y, wait: 0 };
    this.friends.set(id, f);
    return f;
  }

  update(o: Frame): void {
    this.splashed = false;
    const night = o.night.reduce((c, v) => c * 256 + Math.round(255 * (1 - 0.55 * (1 - v))), 0);
    this.view.tint = this.front.tint = o.here ? night : 0xffffff;
    this.lie(o);
    this.carry(o);
    STRAYS.forEach((s, i) => {
      const turtle = s.id === 'hatchling';
      let f = this.friends.get(s.id);
      if (i >= o.home || !(turtle || o.river)) {
        f?.body.destroy({ children: true });
        this.friends.delete(s.id);
        return;
      }
      const [x0, x1] = turtle ? [EYE.x - 330, EYE.x + 210] : [s.to[0] + 40, s.to[1] - 40];
      if (!f) {
        if (x1 < o.viewX0 - 500 || x0 > o.viewX1 + 500) return;
        void loadRiverArt(s.id);
        const x = (x0 + x1) / 2;
        f = this.add(s.id, x, turtle ? EYE.y - 230 : groundIn('river', x) - 50);
      }
      this.swim(f, o, x0, x1, turtle);
    });
    this.dropArt.clear();
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.life -= o.dt;
      if (d.life <= 0) {
        this.drops.splice(i, 1);
        continue;
      }
      d.vy += 620 * o.dt;
      d.x += d.vx * o.dt;
      d.y += d.vy * o.dt;
      this.dropArt.circle(d.x, d.y, 2.2).fill({ color: 0xe9f1dc, alpha: Math.min(1, d.life * 3) });
    }
  }

  /** In its puddle, splashing now and then, looking the way it wants to go. */
  private lie(o: Frame): void {
    const s = o.puddle;
    this.pool.visible = !!s && s.at > o.viewX0 - 120 && s.at < o.viewX1 + 120;
    if ((s?.id ?? null) !== this.lyingId) {
      this.lyingId = s?.id ?? null;
      this.lying?.destroy();
      this.lying = null;
      if (s) {
        this.lying = new Sprite(riverTexture(s.id));
        this.lying.anchor.set(0.5, 0.82);
        this.pool.addChild(this.lying);
        this.pool.position.set(s.at, groundIn('river', s.at));
      }
    }
    if (!s || !this.lying) return;
    this.splashIn -= o.dt;
    if (this.splashIn <= 0) {
      this.splashIn = SPLASH;
      this.splashed = true;
      if (this.pool.visible) this.splash(this.pool.x, this.pool.y, 7);
    }
    const since = SPLASH - this.splashIn;
    const hop = since < 0.4 ? Math.sin((since / 0.4) * Math.PI) : 0;
    const k = LENGTH[s.id] / this.lying.texture.width;
    this.lying.scale.set(k * looks(s, s.at), k);
    this.lying.y = 5 - hop * 15;
    this.lying.rotation = Math.sin(o.time * 7) * 0.05 + hop * 0.2;
    const r = since / SPLASH;
    this.rings.clear().ellipse(0, 6, 16 + 30 * r, 2 + 4 * r).stroke({ color: 0xf2f6df, width: 1.5, alpha: 0.7 * (1 - r) });
  }

  private carry(o: Frame): void {
    const s = o.pail;
    if ((s?.id ?? null) !== this.pailId) {
      this.pailId = s?.id ?? null;
      this.pail?.g.destroy({ children: true });
      this.pail = null;
      if (s) {
        const g = new Container();
        const tin = new Sprite(riverTexture('pail'));
        tin.anchor.set(0.5, 0);
        tin.scale.set(PAIL / tin.texture.width);
        const animal = new Sprite(riverTexture(s.id));
        animal.anchor.set(0.5, 0.75);
        animal.y = tin.height * 0.4;
        // Only what is above the rim shows.
        const rim = new Graphics().rect(-60, -40, 120, 40 + tin.height * 0.4).fill(0xffffff);
        g.addChild(tin, rim, animal);
        animal.mask = rim;
        this.front.addChild(g);
        this.pail = { g, animal };
        this.swing = this.swingV = 0;
        this.lastX = o.hand.x;
      }
    }
    if (!s || !this.pail) return;
    const { g, animal } = this.pail;
    // It hangs from his hand and swings as he goes.
    const v = o.dt > 0 ? (o.hand.x - this.lastX) / o.dt : 0;
    this.lastX = o.hand.x;
    const dt = Math.min(o.dt, 0.05);
    this.swingV += ((Math.max(-0.45, Math.min(0.45, v * 0.0022)) - this.swing) * 46 - this.swingV * 4.5) * dt;
    this.swing += this.swingV * dt;
    g.position.set(o.hand.x, o.hand.y - 2);
    g.rotation = this.swing;
    // It leans out the way it wants to go.
    const way = looks(s, o.kestrel.x);
    const k = (LENGTH[s.id] * 0.52) / animal.texture.width;
    animal.scale.set(k * way, k);
    animal.x = way * 3.5;
    animal.rotation = way * (0.07 * Math.sin(o.time * 3.2) - (s.id === 'hatchling' || s.id === 'ray' ? 0.35 : 0));
  }

  private swim(f: Friend, o: Frame, x0: number, x1: number, turtle: boolean): void {
    const { dt, kestrel: k } = o;
    f.body.visible = f.x > o.viewX0 - 120 && f.x < o.viewX1 + 120;
    const roof = turtle ? EYE.y - 420 : o.sea + 26;
    const bed = (x: number) => (turtle ? groundY(x) - 60 : groundIn('river', x) - f.len * 0.34);
    f.wait -= dt;
    // It comes to see him when he is about, and otherwise pokes around.
    const visit = Math.hypot(k.x - f.x, k.y - f.y) < 330 && k.x > x0 - 130 && k.x < x1 + 130;
    if (visit) {
      const a = o.time * 0.9 + f.len;
      f.tx = k.x + Math.cos(a) * 74;
      f.ty = k.y + Math.sin(a) * 46;
    } else if (f.wait <= 0) {
      f.tx = x0 + this.rng() * (x1 - x0);
      f.ty = bed(f.tx) - (turtle ? this.rng() * 220 : this.rng() < 0.6 ? 4 : this.rng() * 110);
      f.wait = 2.5 + this.rng() * 4;
    }
    f.tx = Math.max(x0, Math.min(x1, f.tx));
    f.ty = Math.max(roof, Math.min(bed(f.tx), f.ty));
    const d = Math.hypot(f.tx - f.x, f.ty - f.y) || 1;
    const go = Math.min(1, d / 70) * (visit ? 130 : 62);
    const ease = 1 - Math.exp(-2.2 * dt);
    f.vx += (((f.tx - f.x) / d) * go - f.vx) * ease;
    f.vy += (((f.ty - f.y) / d) * go - f.vy) * ease;
    f.x += f.vx * dt;
    f.y = Math.min(bed(f.x), Math.max(roof, f.y + f.vy * dt));
    if (f.body.visible) bend(f, dt, 90, 5);
  }
}
