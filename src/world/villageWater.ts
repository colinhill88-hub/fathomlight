import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { loadIceArt } from '../art/iceArt';
import { loadVillageArt, villageTexture } from '../art/villageArt';
import { CATS, SUNFISH } from '../game/village';
import { mulberry32, WORLD_SEED } from '../rng';
import { destroyTree } from '../scene/destroyTree';
import { bend, bentMesh, groundBand, join, meshOf, strip, type Bent } from './bentAnimal';
import { passageMouth } from './iceWater';
import type { PointLight } from './scenery';
import { groundIn, groundY, ICE, PACK, PASSAGE, smooth, WORLD_X0 } from './terrain';
import { BARREL_X, BELL, HOMES, houseAt, HOUSES, LOFT_AIR, spotIn, WELL_X, type Hide, type House } from './villagePlan';

/**
 * P46: the drowned village, where the giant swims on its third trip (rules in src/game/village.ts, houses in
 * villagePlan.ts). Each house is three paintings: its room behind everything that swims, and in front of it the
 * walls that still stand and a front that fades away while Kestrel is inside. Built when the base first arrives
 * and shown only while it is there.
 */

/** Old apple trees: where, and how tall. */
const TREES: readonly [number, number][] = [[-6390, 330], [-9560, 380], [-10990, 340], [-12190, 400], [-12880, 360]];
/** Over the roofs of the green, where the sunfish drift. */
const DRIFT = { x0: -12700, x1: -9900, y0: 230, y1: 620 } as const;
const WARM = 0xffc062;
/** How long the octopus looks out, and how long it stays down, in seconds. */
const PEEK = 1.7;
const DOWN = 2.6;

interface Drawn {
  house: House;
  front: Sprite;
  panes: Graphics;
  open: number;
  /** 0..1, how brightly its windows are lit. */
  lit: number;
  light: PointLight;
}
interface Cat {
  body: Container;
  sprite: Sprite;
  phase: number;
}
interface Sun extends Bent {
  tx: number;
  ty: number;
}
type OctoMode = 'gone' | 'hiding' | 'laugh' | 'off' | 'bell';

interface Frame {
  dt: number;
  time: number;
  viewX0: number;
  viewX1: number;
  night: readonly [number, number, number];
  kestrel: { x: number; y: number };
  /** Kestrel is swimming, not aboard KS-1, so houses open for him. */
  swims: boolean;
  /** How far each water has come back, 0..3. */
  lanes: number;
  green: number;
  /** Which of HOMES somebody lives in, and which have something by the wall. */
  lived: readonly boolean[];
  gifts: readonly number[];
  hide: Hide | null;
  /** Kestrel has the clapper with him, or it hangs in the bell. */
  carried: boolean;
  hung: boolean;
  hand: { x: number; y: number };
}

export class VillageWater {
  readonly view = new Container({ label: 'drowned village' });
  readonly animals = new Container();
  /** Walls and fronts: over everybody who swims. */
  readonly walls = new Container({ label: 'village walls' });
  /** Lit windows. */
  readonly emissive = new Container();
  readonly pack = new Container({ label: 'old sea wall' });
  readonly lights: PointLight[] = [];
  /** It has just popped up to look (for the sound). */
  peeked = false;
  private built = false;
  private readonly passageHome = new Container();
  private readonly drawn: Drawn[] = [];
  private readonly trees: { g: Sprite; phase: number }[] = [];
  private readonly gifts: Container[] = [];
  private cats: Cat[] = [];
  private suns: Sun[] = [];
  private readonly octo = new Container();
  private readonly pose: Partial<Record<'octoswim' | 'octosit' | 'octowave', Sprite>> = {};
  /** What it hides behind: it only shows above this. */
  private readonly lip = new Graphics();
  private readonly bubbles = new Graphics();
  private readonly bell = new Container();
  private readonly tongue = new Container();
  private hand: Sprite | null = null;
  private readonly air = new Graphics();
  private mode: OctoMode = 'gone';
  private clock = 0;
  private up = 0;
  private at = { x: 0, y: 0 };
  private hiding: Hide | null = null;
  private swing = 0;
  private swingV = 0;
  private readonly rng = mulberry32(WORLD_SEED ^ 0x7e11);

  arrive(): Promise<unknown> {
    if (!this.built) this.build();
    this.show(true);
    return Promise.all([loadVillageArt(), loadIceArt('mouth')]);
  }

  leave(): void {
    this.show(false);
    for (const c of this.cats) destroyTree(c.body);
    for (const s of this.suns) destroyTree(s.body);
    this.cats = [];
    this.suns = [];
    this.lights.length = 0;
    this.mode = 'gone';
    this.hiding = null;
  }

  private show(on: boolean): void {
    this.view.visible = this.animals.visible = this.walls.visible = this.emissive.visible = this.pack.visible = on;
  }

  private stand(key: Parameters<typeof villageTexture>[0], x: number, height: number, sink = 6): Sprite {
    const s = new Sprite(villageTexture(key));
    s.anchor.set(0.5, 1);
    s.scale.set(height / s.texture.height);
    s.position.set(x, groundIn('village', x) + sink);
    this.view.addChild(s);
    return s;
  }

  private build(): void {
    this.built = true;
    const line: [number, number][] = [];
    for (let x = ICE.x0 - 60; x <= WORLD_X0 - 2; x += 6) line.push([x, groundIn('village', x)]);
    const earth = new Graphics().moveTo(line[0][0] - 240, 3600);
    for (const [x, y] of line) earth.lineTo(x, y + 14);
    earth.lineTo(WORLD_X0 + 20, 3600).closePath().fill(0x211b16);
    for (const [x, size] of TREES) {
      const g = this.stand('tree', x, size, 14);
      if (this.rng() < 0.5) g.scale.x *= -1;
      this.trees.push({ g, phase: this.rng() * 6 });
    }
    this.view.addChild(earth, groundBand(line, villageTexture('floor'), 30, 150, 1060));
    this.stand('well', WELL_X, 178);
    for (const h of HOUSES) this.house(h);
    this.stand('chest', spotIn('tower', 190, 0).x + 34, 44, -18);
    this.stand('chest', HOUSES[0].x + 118, 42, -8);
    for (const h of HOMES) this.gifts.push(this.gift(h.gift));

    // The air under the cottage roof.
    const loft = HOUSES[0].room;
    this.air.poly(loft.flat()).fill({ color: 0xcfe0d2, alpha: 0.13 });
    const dry = new Graphics().rect(LOFT_AIR.shape.x - 400, LOFT_AIR.waterY - 300, 800, 300).fill(0xffffff);
    this.view.addChild(this.air, dry);
    this.air.mask = dry;

    this.bell.position.set(BELL.x, BELL.y);
    const rod = new Sprite(villageTexture('clapper'));
    rod.anchor.set(0.5, 0.04);
    rod.scale.set(92 / rod.texture.height);
    rod.position.set(0, 14);
    this.tongue.addChild(rod);
    const bronze = new Sprite(villageTexture('bell'));
    bronze.anchor.set(0.5, 0.02);
    bronze.scale.set(88 / bronze.texture.width);
    this.bell.addChild(this.tongue, bronze);
    this.view.addChild(this.bell);

    this.hand = new Sprite(villageTexture('clapper'));
    this.hand.anchor.set(0.5, 0.12);
    this.hand.scale.set(74 / this.hand.texture.height);
    this.walls.addChild(this.hand);

    for (const k of ['octoswim', 'octosit', 'octowave'] as const) {
      const s = new Sprite(villageTexture(k));
      s.anchor.set(0.5, k === 'octoswim' ? 0.5 : 1);
      s.scale.set((k === 'octoswim' ? 118 : 74) / s.texture.width);
      this.pose[k] = s;
      this.octo.addChild(s);
    }
    this.octo.mask = this.lip;
    this.animals.addChild(this.octo, this.lip, this.bubbles);
    // The barrel stands in front of whoever sits behind it.
    const barrel = this.stand('barrel', BARREL_X, 84);
    this.animals.addChild(barrel);

    this.view.addChild(passageMouth(PASSAGE.village, 1));
    this.passageHome.addChild(passageMouth(PASSAGE.home, -1));
    this.view.addChild(this.passageHome);
    this.wall();
  }

  /** The old sea wall, between the base and the home reef. */
  private wall(): void {
    const t = villageTexture('dam');
    const [x0, x1] = [PACK.x0 - 60, PACK.x1 + 60];
    const p = strip();
    for (let i = 0; i <= 40; i++) {
      const x = x0 + ((x1 - x0) * i) / 40;
      // Its broken end shows on both sides, and the middle of the painting between them.
      const u = i <= 20 ? (i / 20) * 0.98 : (1 - (i - 20) / 20) * 0.98;
      p.positions.push(x, -58, x, 132, x, 322, x, Math.max(330, groundY(x) + 14));
      p.uvs.push(u, 0, u, 0.98, u, 0.02, u, 0.98);
      join(p, 4);
    }
    this.pack.addChild(meshOf(p, t));
  }

  private house(h: House): void {
    const layer = (key: string, to: Container): Sprite => {
      const t: Texture = villageTexture(key as Parameters<typeof villageTexture>[0]);
      const s = new Sprite(t);
      s.position.set(h.left, h.top);
      const whole = villageTexture(h.id).width * h.scale;
      s.scale.set(whole / t.width);
      to.addChild(s);
      return s;
    };
    layer(`${h.id}_room`, this.view);
    const front = layer(`${h.id}_front`, this.walls);
    layer(h.id, this.walls);
    const panes = new Graphics();
    for (const [x, y, w, tall, cols, rows] of h.panes)
      for (let c = 0; c < cols; c++)
        for (let r = 0; r < rows; r++) panes.rect(x + (c * w) / cols + 2.5, y + (r * tall) / rows + 2.5, w / cols - 5, tall / rows - 5);
    panes.fill({ color: WARM, alpha: 0.86 });
    panes.position.set(h.left, h.top);
    panes.scale.set(h.scale);
    this.emissive.addChild(panes);
    const [px, py, pw, ph] = h.panes[0];
    const light: PointLight = { x: h.left + (px + pw / 2) * h.scale, y: h.top + (py + ph) * h.scale, radius: 420, intensity: 0, color: [1, 0.8, 0.5], haze: 0.16 };
    this.drawn.push({ house: h, front, panes, open: 0, lit: 0, light });
  }

  /** Something left by a wall: a basket with a cloth over it. */
  private gift(x: number): Container {
    const g = new Graphics()
      .ellipse(0, 2, 25, 6).fill({ color: 0x120e0b, alpha: 0.4 })
      .moveTo(-22, -20).lineTo(-17, 1).lineTo(17, 1).lineTo(22, -20).closePath().fill(0x93683a).stroke({ color: 0x3b2817, width: 2 });
    for (const y of [-14, -7]) g.moveTo(-20 - y * 0.05, y).lineTo(20 + y * 0.05, y).stroke({ color: 0xc79a5c, width: 2, alpha: 0.8 });
    g.moveTo(-20, -20).bezierCurveTo(-18, -52, 18, -52, 20, -20).stroke({ color: 0x3b2817, width: 5 }).moveTo(-20, -20).bezierCurveTo(-18, -52, 18, -52, 20, -20).stroke({ color: 0xa97a45, width: 2.6 });
    g.moveTo(-23, -19).quadraticCurveTo(-8, -34, 4, -27).quadraticCurveTo(16, -32, 23, -19).quadraticCurveTo(10, -12, 0, -16).quadraticCurveTo(-12, -11, -23, -19).closePath().fill(0xe9dcc0).stroke({ color: 0x5b4a38, width: 1.6 });
    const c = new Container();
    c.addChild(g);
    c.position.set(x, groundIn('village', x) + 3);
    // In front of the weeds along the wall.
    this.walls.addChild(c);
    return c;
  }

  /** Where things are, for the scanner. */
  spots(kind: 'octopus' | 'cat' | 'sunfish' | 'house' | 'bell' | 'tree'): { x: number; y: number }[] {
    if (!this.view.visible) return [];
    if (kind === 'octopus') return this.mode === 'gone' || (this.mode === 'hiding' && this.up < 0.5) ? [] : [{ x: this.octo.x, y: this.octo.y - 30 }];
    if (kind === 'cat') return this.cats.map((c) => ({ x: c.body.x, y: c.body.y - 14 }));
    if (kind === 'sunfish') return this.suns.map((s) => ({ x: s.x, y: s.y }));
    if (kind === 'house') return HOUSES.filter((h) => h.id !== 'tower').map((h) => ({ x: h.x, y: h.ground - 150 }));
    if (kind === 'bell') return [{ x: BELL.x, y: BELL.y + 40 }];
    return this.trees.map((t) => ({ x: t.g.x, y: t.g.y - 150 }));
  }

  /** It has been found: it laughs, and is off to the next place. */
  found(x: number, y: number): void {
    this.at = { x, y };
    this.mode = 'laugh';
    this.clock = 2.3;
  }
  /** Swing the bell. `pull` 0..1. */
  ring(pull: number): void {
    this.swingV += 5.2 * pull;
  }
  /** The octopus rings it by itself. */
  atBell(): void {
    this.mode = 'bell';
    this.clock = 9;
  }

  update(o: Frame): void {
    this.peeked = false;
    if (!this.view.visible) return;
    const { dt, time } = o;
    const west = o.viewX0 < WORLD_X0;
    this.passageHome.visible = this.pack.visible = !west || o.viewX1 > WORLD_X0 + 40;
    this.lights.length = 0;
    if (this.hand) {
      this.hand.visible = o.carried;
      this.hand.position.set(o.hand.x, o.hand.y);
      this.hand.rotation = 0.12 * Math.sin(time * 1.7);
    }
    const tint = o.night.reduce((c, v) => c * 256 + Math.round(255 * (1 - 0.4 * (1 - v))), 0);
    this.view.tint = this.animals.tint = this.walls.tint = tint;
    if (!west) return;
    const inside = o.swims ? houseAt(o.kestrel.x, o.kestrel.y) : null;
    this.drawn.forEach((d) => {
      d.open += ((d.house === inside ? 1 : 0) - d.open) * (1 - Math.exp(-7 * dt));
      d.front.alpha = 1 - d.open;
      const i = HOMES.findIndex((h) => h.house === d.house.id);
      // The bell tower's own lamp is the last of the green's lights.
      const home = o.lived[i] ? (d.house.id === 'tower' && o.green < 3 ? 0.7 : 1) : 0;
      d.lit += (home - d.lit) * (1 - Math.exp(-0.9 * dt));
      const flicker = 0.93 + 0.05 * Math.sin(time * 2.1 + i * 2) + 0.02 * Math.sin(time * 7.3 + i);
      const near = d.house.box[2] > o.viewX0 - 300 && d.house.box[0] < o.viewX1 + 300;
      d.panes.visible = near && d.lit > 0.02;
      d.panes.alpha = d.lit * (1 - d.open) * flicker;
      if (near && d.lit > 0.05) {
        d.light.intensity = d.lit * 1.05 * flicker;
        this.lights.push(d.light);
      }
    });
    for (const t of this.trees) t.g.skew.x = Math.sin(time * 0.5 + t.phase) * 0.012;
    this.gifts.forEach((g, i) => (g.visible = o.gifts.includes(i)));
    this.fillCats(o);
    this.fillSuns(o);
    this.octopus(o);

    // The bell swings on its own weight, and the clapper lags behind it.
    this.swingV += (-this.swing * 9 - this.swingV * 0.55) * dt;
    this.swing += this.swingV * dt;
    this.bell.rotation = this.swing * 0.34;
    this.tongue.visible = o.hung;
    this.tongue.rotation = -this.swing * 0.2;
    // The air in the loft: a bright line that never lies quite still.
    const { waterY, shape } = LOFT_AIR;
    if (Math.abs(shape.x - o.kestrel.x) < 1600) this.loft(time, waterY);
  }

  private readonly line = new Graphics();
  private loft(time: number, y: number): void {
    if (!this.line.parent) this.view.addChild(this.line);
    const [x0, x1] = [spotIn('cottage', 214, 0).x, spotIn('cottage', 622, 0).x];
    this.line.clear();
    for (let x = x0; x <= x1; x += 12) {
      const at = y + Math.sin(x * 0.06 + time * 1.6) * 1.6 + Math.sin(x * 0.021 - time) * 1.4;
      if (x === x0) this.line.moveTo(x, at);
      else this.line.lineTo(x, at);
    }
    this.line.stroke({ color: 0xe6f2dc, width: 2.4, alpha: 0.75 });
  }

  private fillCats(o: Frame): void {
    const want = CATS[Math.floor(o.lanes + 0.001)] ?? 0;
    const places = HOMES.filter((h) => h.cat !== undefined);
    while (this.cats.length < want) {
      const x = places[this.cats.length].cat!;
      const body = new Container();
      const sprite = new Sprite(villageTexture('catshark'));
      sprite.anchor.set(0.5, 0.86);
      sprite.scale.set(168 / sprite.texture.width);
      // Browner than the sand it sleeps on, or nobody would ever see it.
      sprite.tint = 0xd2965c;
      body.addChild(new Graphics().ellipse(4, 1, 74, 9).fill({ color: 0x0c1012, alpha: 0.5 }), sprite);
      const slope = Math.atan2(groundIn('village', x + 40) - groundIn('village', x - 40), 80);
      body.position.set(x, groundIn('village', x) + 5);
      body.rotation = slope;
      if (this.cats.length % 2) body.scale.x = -1;
      this.walls.addChild(body);
      this.cats.push({ body, sprite, phase: this.rng() * 6 });
    }
    // Asleep: it only breathes.
    for (const c of this.cats) c.sprite.scale.y = c.sprite.scale.x * (1.4 + 0.07 * Math.sin(o.time * 1.1 + c.phase));
  }

  private fillSuns(o: Frame): void {
    const want = SUNFISH[Math.floor(o.green + 0.001)] ?? 0;
    while (this.suns.length < want) {
      const len = 150 + this.rng() * 50;
      const { mesh, rest } = bentMesh(villageTexture('sunfish'), len);
      // A silver fish in a lamp beam would burn out to plain white.
      mesh.tint = 0xa9b6bd;
      const body = new Container();
      body.addChild(mesh);
      this.animals.addChildAt(body, 0);
      const x = DRIFT.x0 + ((this.suns.length + 0.5) / 3) * (DRIFT.x1 - DRIFT.x0);
      const y = DRIFT.y0 + this.rng() * (DRIFT.y1 - DRIFT.y0);
      this.suns.push({ body, mesh, rest, len, x, y, vx: 0, vy: 0, tx: x - 200, ty: y, swing: this.rng() * 6, face: 1 });
    }
    for (const s of this.suns) {
      let d = Math.hypot(s.tx - s.x, s.ty - s.y);
      if (d < 60) {
        s.tx = DRIFT.x0 + this.rng() * (DRIFT.x1 - DRIFT.x0);
        s.ty = DRIFT.y0 + this.rng() * (DRIFT.y1 - DRIFT.y0);
        d = Math.hypot(s.tx - s.x, s.ty - s.y);
      }
      const ease = 1 - Math.exp(-0.5 * o.dt);
      s.vx += (((s.tx - s.x) / d) * 34 - s.vx) * ease;
      s.vy += (((s.ty - s.y) / d) * 24 - s.vy) * ease;
      s.x += s.vx * o.dt;
      s.y += s.vy * o.dt;
      s.body.visible = s.x > o.viewX0 - 200 && s.x < o.viewX1 + 200;
      if (s.body.visible) bend(s, o.dt, 40, 0.8);
    }
  }

  private octopus(o: Frame): void {
    const { dt } = o;
    this.clock -= dt;
    this.bubbles.clear();
    const show = (k: 'octoswim' | 'octosit' | 'octowave') => {
      for (const [n, s] of Object.entries(this.pose)) s.visible = n === k;
    };
    this.octo.alpha = 1;
    this.octo.rotation = 0;
    this.octo.scale.set(1);
    if (this.mode === 'laugh') {
      show('octowave');
      this.octo.position.set(this.at.x, this.at.y + 4 - Math.abs(Math.sin(o.time * 9)) * 7);
      this.lip.clear().rect(this.at.x - 400, this.at.y - 400, 800, 800).fill(0xffffff);
      if (this.clock <= 0) {
        this.mode = 'off';
        this.clock = 1.5;
      }
      return;
    }
    if (this.mode === 'off') {
      // Away over the roofs, in a cloud of its own ink.
      show('octoswim');
      const t = 1 - this.clock / 1.5;
      const way = this.hiding && this.hiding.x > this.at.x ? 1 : -1;
      this.octo.scale.x = way;
      this.octo.position.set(this.at.x + way * 420 * t * t, this.at.y - 30 - 210 * smooth(t));
      this.octo.rotation = -0.5 * way * (1 - t);
      this.octo.alpha = 1 - smooth((t - 0.55) / 0.45);
      this.lip.clear().rect(this.at.x - 900, this.at.y - 900, 1800, 1800).fill(0xffffff);
      for (let i = 0; i < 9; i++) {
        const k = Math.max(0, t - i * 0.05);
        this.bubbles.circle(this.at.x + way * 420 * k * k + Math.sin(i * 4) * 16, this.at.y - 30 - 210 * smooth(k) + Math.cos(i * 3) * 12, 9 + i * 2.6 + t * 16).fill({ color: 0x1a1420, alpha: 0.2 * (1 - t) });
      }
      if (this.clock <= 0) this.mode = 'gone';
      return;
    }
    if (this.mode === 'bell') {
      show('octowave');
      this.octo.position.set(BELL.x + 58, BELL.y + 116);
      this.lip.clear().rect(BELL.x - 400, BELL.y - 400, 800, 800).fill(0xffffff);
      if (this.clock <= 0) this.mode = 'gone';
      return;
    }
    if (this.hiding !== o.hide) {
      this.hiding = o.hide;
      this.up = 0;
      this.clock = 0.6;
    }
    const h = o.hide;
    this.mode = h ? 'hiding' : 'gone';
    this.octo.visible = !!h;
    if (!h) return;
    const near = Math.hypot(o.kestrel.x - h.x, o.kestrel.y - h.y);
    // Down it goes, and up it comes for another look, as long as somebody is near enough to see.
    if (this.clock < -PEEK) this.clock = DOWN;
    const want = this.clock <= 0 && near < 720 ? 1 : 0;
    if (want && this.up < 0.08) this.peeked = true;
    this.up += (want - this.up) * (1 - Math.exp(-(want ? 7 : 11) * dt));
    show(near < 330 ? 'octowave' : 'octosit');
    // Even at its lowest the top of its head shows.
    this.octo.position.set(h.x, h.y + 72 - 50 * this.up);
    this.lip.clear().rect(h.x - 70, h.y - 130, 140, 130).fill(0xffffff);
    for (let i = 0; i < 3; i++) {
      const k = (o.time * 0.55 + i / 3) % 1;
      this.bubbles.circle(h.x + 20 + Math.sin(k * 9 + i) * 6, h.y - 16 - k * 90, 2 + i * 0.8 + k * 2).stroke({ color: 0xf4f1dc, width: 1.4, alpha: 0.7 * (1 - k) });
    }
  }
}
