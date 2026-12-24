import { Container, Graphics, Mesh, Sprite, Texture } from 'pixi.js';
import { iceTexture, loadIceArt } from '../art/iceArt';
import type { StarState } from '../game/treasures';
import { SEALS, WHALES } from '../game/trip';
import { mulberry32, WORLD_SEED } from '../rng';
import { destroyTree } from '../scene/destroyTree';
import { bend, bentMesh, groundBand, join, meshOf, strip, type Bent } from './bentAnimal';
import { groundY, HOLE_HALF, holeAt, ICE, ICE_HOLES, iceRoof, NEW_ICE, PACK, PASSAGE, SEA_X0, WORLD_X0 } from './terrain';

/**
 * P40: the water under the ice, where the giant swims on its first trip (rules in src/game/trip.ts, shapes in
 * terrain.ts). One painted slab makes the roof, bent to the line Kestrel really bumps into; one painted band of
 * stones follows the real floor. Built when the base first arrives and shown only while it is there.
 */

/** How long one pass of the painted slab is in the world, and how much of each end is its rounded end. */
const PASS = 1300;
const CAP = 0.07;

/** The roof from a to b: a rounded end at each side, and the middle of the painting back and forth between them. */
function roofPart(a: number, b: number): Mesh {
  const p = strip();
  const cap = CAP * PASS;
  const inner = Math.max(1, b - a - cap * 2);
  // An odd number of passes, so it always arrives at the far end of the painting.
  let passes = Math.max(1, Math.round(inner / (PASS * (1 - CAP * 2))));
  if (passes % 2 === 0) passes += inner / passes > PASS * 0.86 ? 1 : -1;
  const steps = Math.ceil((b - a) / 22);
  for (let i = 0; i <= steps; i++) {
    const x = a + ((b - a) * i) / steps;
    let u: number;
    if (x < a + cap) u = ((x - a) / cap) * CAP;
    else if (x > b - cap) u = 1 - ((b - x) / cap) * CAP;
    else {
      const t = ((x - a - cap) / inner) * passes;
      const k = Math.min(passes - 1, Math.floor(t));
      u = CAP + (k % 2 ? 1 - (t - k) : t - k) * (1 - CAP * 2);
    }
    const y = iceRoof(x);
    // The slab stretches to the ice's real thickness; its fringe of points hangs just below that line.
    for (const [py, v] of [[-30, 0], [Math.max(10, y - 26), 0.5], [y + 74, 1]]) {
      p.positions.push(x, py);
      p.uvs.push(u, v);
    }
    join(p, 3);
  }
  return meshOf(p, iceTexture('roof'));
}

/** New ice in a hole that has closed: a thin, clear piece of the same slab, behind the old ice on both sides. */
function newIce(at: number): Mesh {
  const p = strip();
  const w = HOLE_HALF + 70;
  const u0 = 0.16 + ((at * 0.17) % 0.5);
  for (let i = 0; i <= 14; i++) {
    const x = -w + (i / 14) * w * 2;
    const y = NEW_ICE + Math.sin(i * 1.3 + at) * 3;
    for (const [py, v] of [[-14, 0.08], [y * 0.55, 0.42], [y + 16, 0.93]]) {
      p.positions.push(x, py);
      p.uvs.push(u0 + (i / 14) * 0.2, v);
    }
    join(p, 3);
  }
  return meshOf(p, iceTexture('roof'));
}

/** The stones along the floor, laid square to the slope so the walls at each end are stony too. */
function floorBand(): Mesh {
  const line: [number, number][] = [];
  for (let x = ICE.x0 - 60; x <= WORLD_X0 - 2; x += 8) line.push([x, groundY(x)]);
  return groundBand(line, iceTexture('floor'), 34, 158, 1130);
}

/** Dark rock under the stones, down past anything the camera shows. */
function floorRock(): Graphics {
  const g = new Graphics().moveTo(SEA_X0 - 300, 3600).lineTo(SEA_X0 - 300, 60);
  for (let x = ICE.x0 - 60; x <= WORLD_X0 - 2; x += 12) g.lineTo(x, groundY(x) + 14);
  return g.lineTo(WORLD_X0 + 20, 60).lineTo(WORLD_X0 + 20, 3600).closePath().fill(0x12161d);
}

/** The stones round either end of the passage. */
export function passageMouth(p: { x: number; foot: number }, way: 1 | -1): Sprite {
  const m = new Sprite(iceTexture('mouth'));
  m.anchor.set(0.5, 1);
  m.scale.set((390 / m.texture.width) * way, 390 / m.texture.width);
  m.position.set(p.x, p.foot);
  return m;
}

/** P47: how wide the fallen star is, and how fast it sinks. */
const STAR_W = 66;
const STAR_SINK = 340;
/** Its foot while it is frozen in, and how near Kestrel must be before the open hole lets it go: he should see it fall. */
const STAR_ICE = 76;
const STAR_NEAR = 480;

/** Only the gold in its cracks, taken from the painting: it shines a little, so the star is no ordinary boulder in blue water. */
function goldOf(from: Texture): Texture {
  const w = Math.round(from.width), h = Math.round(from.height);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  const img = from.source.resource as CanvasImageSource | undefined;
  if (!g || !img) return Texture.EMPTY;
  try {
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h);
    for (let i = 0; i < d.data.length; i += 4) {
      const [r, gr, b, a] = d.data.subarray(i, i + 4);
      const gold = Math.max(0, Math.min(1, (r - b - 22) / 24)) * Math.max(0, Math.min(1, (gr - 90) / 60));
      d.data[i + 3] = a * gold;
    }
    g.putImageData(d, 0, 0);
    // The veins are a pixel wide at played size: widened, they can be seen.
    const wide = document.createElement('canvas');
    wide.width = w;
    wide.height = h;
    const q = wide.getContext('2d')!;
    for (let i = 0; i < 12; i++) q.drawImage(c, Math.cos((i / 6) * Math.PI) * (i % 2 ? 3 : 1.5), Math.sin((i / 6) * Math.PI) * (i % 2 ? 3 : 1.5));
    return Texture.from(wide);
  } catch {
    return Texture.EMPTY; // The star without its shine is still a star.
  }
}

interface Animal extends Bent {
  kind: 'seal' | 'whale';
  pale: Mesh | null;
  tx: number;
  ty: number;
  wait: number;
  /** Seconds until it needs a breath, and whether it is on its way to one. */
  breath: number;
  up: boolean;
  shy: number;
}

interface Frame {
  dt: number;
  time: number;
  viewX0: number;
  viewX1: number;
  kestrel: { x: number; y: number; vx: number };
  thin: number;
  old: number;
  open: readonly boolean[];
  /** `x`: where it hangs or lies. */
  star: { state: StarState; x: number; hand: { x: number; y: number } };
}

/** Where each water's animals keep to. */
const RANGE = { seal: [-9150, -6150], whale: [-12850, -10050] } as const;

export class IceWater {
  readonly view = new Container({ label: 'under the ice' });
  /** The animals, in front of the scenery. */
  readonly animals = new Container();
  /** Daylight falling through the holes. */
  readonly glow = new Container();
  private built = false;
  private readonly passageHome = new Container();
  /** Pack ice and floes over the base, in front of the reef things it hides. */
  readonly pack = new Container({ label: 'pack ice' });
  private readonly floes: { g: Sprite; x: number; phase: number }[] = [];
  private newIce: { g: Mesh; at: number; shown: number }[] = [];
  private shafts: Graphics[] = [];
  private all: Animal[] = [];
  private readonly rng = mulberry32(WORLD_SEED ^ 0x40ce);
  /** Seconds the whales go on singing. */
  singing = 0;
  /** P47: the fallen star: in the ice, sinking, on the floor, or in Kestrel's hands (`front`, drawn before him). */
  readonly front = new Container({ label: 'fallen star' });
  private readonly star = new Sprite(iceTexture('star'));
  private readonly starGlow = new Graphics();
  private readonly starGold = new Sprite();
  private starWas: StarState | null = null;
  private starY = 0;
  private starWaits = false;
  private starAt = 0;
  private swing = 0;
  /** Where it lies once it has come to rest, and whether it has just landed. */
  starRest: { x: number; y: number } | null = null;
  starLanded = false;

  /** Build it and fetch its paintings. Resolves once they are in. */
  arrive(): Promise<unknown> {
    if (!this.built) this.build();
    this.view.visible = this.animals.visible = this.glow.visible = this.pack.visible = true;
    return loadIceArt();
  }

  leave(): void {
    this.view.visible = this.animals.visible = this.glow.visible = this.pack.visible = this.star.visible = false;
    this.starWas = this.starRest = null;
    for (const a of this.all) {
      a.pale?.destroy();
      destroyTree(a.body);
    }
    this.all = [];
    this.singing = 0;
  }

  private build(): void {
    this.built = true;
    const edges = [ICE.x0 - 60, ...[...ICE_HOLES].reverse().flatMap((h) => [h - HOLE_HALF, h + HOLE_HALF]), WORLD_X0];
    for (let i = 0; i < edges.length; i += 2) this.view.addChild(roofPart(edges[i], edges[i + 1]));
    ICE_HOLES.forEach((x, at) => {
      const g = newIce(at);
      g.position.set(x, 0);
      this.view.addChildAt(g, 0);
      this.newIce.push({ g, at, shown: 1 });
      // Soft beams, wider and fainter as they fall.
      const s = new Graphics();
      for (const [half, deep, alpha] of [[70, 1050, 0.05], [105, 820, 0.05], [135, 560, 0.05], [140, 300, 0.05]])
        s.poly([-half, 10, half, 10, half * 1.5 + 60, deep, -half * 1.5 + 60, deep]).fill({ color: 0xfff0c4, alpha });
      s.position.set(x, 0);
      this.glow.addChild(s);
      this.shafts.push(s);
    });
    this.view.addChild(floorRock(), floorBand());
    this.view.addChild(passageMouth(PASSAGE.ice, 1));
    this.passageHome.addChild(passageMouth(PASSAGE.home, -1));
    // Pack ice between the base and the home reef, and loose floes on the water over the base.
    // It stands on the clifftop: the painting ends where the rock begins.
    const t = iceTexture('wall');
    const p = strip();
    const [x0, w, y0] = [PACK.x0 - 60, 470, -120];
    const h = (w * t.height) / t.width;
    for (let i = 0; i <= 48; i++) {
      const x = x0 + (i / 48) * w;
      const y = Math.min(y0 + h, groundY(x) + 10);
      p.positions.push(x, y0, x, y);
      p.uvs.push(i / 48, 0, i / 48, (y - y0) / h);
      join(p, 2);
    }
    this.pack.addChild(meshOf(p, t));
    for (let i = 0; i < 13; i++) {
      const g = new Sprite(iceTexture('roof'));
      const w = 170 + this.rng() * 300;
      g.anchor.set(0.5, 0.24);
      g.scale.set((w / g.texture.width) * (this.rng() < 0.5 ? -1 : 1), (w * (0.17 + this.rng() * 0.08)) / g.texture.height);
      this.pack.addChild(g);
      this.floes.push({ g, x: -5350 + i * 440 + this.rng() * 170, phase: this.rng() * 6.3 });
    }
    this.view.addChild(this.passageHome);
    this.star.anchor.set(0.5, 1);
    this.star.scale.set(STAR_W / this.star.texture.width);
    // The gold in it catches what light there is, so it can be found from above.
    for (const [r, alpha] of [[150, 0.03], [96, 0.045], [54, 0.06]]) this.starGlow.circle(0, -26, r).fill({ color: 0xffd78c, alpha });
    this.starGold.texture = goldOf(this.star.texture);
    this.starGold.anchor.set(0.5, 1);
    this.starGold.tint = 0xffab2e;
    this.starGold.scale.copyFrom(this.star.scale);
    this.glow.addChild(this.starGlow, this.starGold);
  }

  private moveStar(o: Frame): void {
    const { state, x, hand } = o.star;
    this.starLanded = false;
    this.star.visible = this.starGlow.visible = this.starGold.visible = state !== 'gone';
    if (state !== this.starWas) {
      // It starts where it was seen last; on the way in it already lies where it lay.
      if (state === 'hand') this.front.addChild(this.star);
      else this.view.addChildAt(this.star, state === 'ice' ? 0 : this.view.children.length - (this.star.parent === this.view ? 1 : 0));
      if (state === 'floor') this.starY = this.starWas === 'ice' ? STAR_ICE : this.starWas === 'hand' ? this.star.y : Infinity;
      this.starWaits = state === 'floor' && this.starWas === 'ice';
      this.starRest = null;
      this.starWas = state;
    }
    if (state === 'gone') return;
    if (this.starWaits && Math.abs(o.kestrel.x - x) < STAR_NEAR) this.starWaits = false;
    let y = STAR_ICE;
    this.star.tint = 0xffffff;
    if (state === 'ice' || this.starWaits) {
      this.starAt = x;
      this.star.tint = 0xb9d0d4;
      this.star.rotation = 0.5;
    } else if (state === 'hand') {
      // Held against him in both hands: it lags behind and swings a little.
      this.swing += (Math.max(-0.3, Math.min(0.3, o.kestrel.vx * 0.0012)) - this.swing) * Math.min(1, o.dt * 5);
      this.starAt = hand.x;
      y = hand.y + 34;
      this.star.rotation = this.swing;
    } else {
      this.starAt += (x - this.starAt) * (this.starY === Infinity ? 1 : Math.min(1, o.dt * 6));
      const bed = groundY(x) + 9;
      const falling = this.starY < bed;
      this.starY = Math.min(bed, this.starY + STAR_SINK * o.dt);
      y = this.starY;
      if (falling) this.star.rotation = this.starY >= bed ? 0.09 : this.star.rotation + (0.09 - this.star.rotation) * Math.min(1, o.dt * 1.5);
      else this.star.rotation = 0.09;
      if (this.starY >= bed) {
        this.starLanded = falling;
        this.starRest = { x, y: bed - 26 };
      }
    }
    this.star.position.set(this.starAt, y);
    this.starGlow.position.set(this.starAt, y);
    this.starGold.position.set(this.starAt, y);
    this.starGold.rotation = this.star.rotation;
    this.starGold.alpha = 0.85 + 0.15 * Math.sin(o.time * 1.7);
    this.starGlow.alpha = (state === 'ice' ? 0.6 : 1) * (0.85 + 0.15 * Math.sin(o.time * 1.7));
  }

  private add(kind: Animal['kind'], k: number): void {
    const len = (kind === 'seal' ? 150 : 330) * (0.9 + this.rng() * 0.2) * (k === 3 ? 0.62 : 1);
    const { mesh, rest } = bentMesh(iceTexture(kind === 'seal' ? 'seal' : 'beluga'), len);
    const body = new Container();
    body.addChild(mesh);
    this.animals.addChild(body);
    // White whales stay pale in the blue: a faint copy of the painting in the light layer.
    let pale: Mesh | null = null;
    if (kind === 'whale') {
      pale = new Mesh({ geometry: mesh.geometry, texture: mesh.texture });
      pale.alpha = 0.2;
      this.glow.addChild(pale);
    }
    const [x0, x1] = RANGE[kind];
    const x = x0 + ((k + 0.5) / 4) * (x1 - x0);
    const y = (iceRoof(x) + groundY(x)) / 2;
    this.all.push({ kind, body, pale, mesh, rest, len, x, y, vx: 0, vy: 0, tx: x, ty: y, wait: this.rng() * 3, swing: this.rng() * 6, face: 1, breath: 25 + this.rng() * 40, up: false, shy: 0 });
  }

  /** Where they are, for the scanner and their calls. */
  spots(kind: Animal['kind']): { x: number; y: number }[] {
    return this.view.visible ? this.all.filter((a) => a.kind === kind).map((a) => ({ x: a.x, y: a.y })) : [];
  }

  update(o: Frame): void {
    if (!this.view.visible) return;
    this.moveStar(o);
    const { dt, time } = o;
    const under = o.viewX0 < WORLD_X0;
    this.passageHome.visible = this.pack.visible = !under || o.viewX1 > WORLD_X0 + 40;
    for (const f of this.floes) {
      f.g.position.set(f.x + Math.sin(time * 0.07 + f.phase) * 26, 3 + Math.sin(time * 0.9 + f.phase) * 4);
      f.g.rotation = Math.sin(time * 0.6 + f.phase * 2) * 0.022;
    }
    for (const n of this.newIce) {
      const want = o.open[n.at] ? 0 : 1;
      n.shown += Math.max(-dt / 2.4, Math.min(dt / 2.4, want - n.shown));
      n.g.visible = n.shown > 0.01;
      n.g.alpha = n.shown * 0.84;
      n.g.y = (1 - n.shown) * -16;
      this.shafts[n.at].alpha = (1.05 - 0.75 * n.shown) * (0.86 + 0.14 * Math.sin(time * 0.5 + n.at));
    }
    this.singing = Math.max(0, this.singing - dt);
    for (const kind of ['seal', 'whale'] as const) {
      const want = kind === 'seal' ? SEALS[o.thin] : WHALES[o.old];
      const have = this.all.filter((a) => a.kind === kind).length;
      for (let k = have; k < want; k++) this.add(kind, k);
    }
    for (const a of this.all) this.swim(a, o);
  }

  private swim(a: Animal, o: { dt: number; time: number; viewX0: number; viewX1: number; kestrel: { x: number; y: number; vx: number }; open: readonly boolean[] }): void {
    const { dt, kestrel: k } = o;
    const [x0, x1] = RANGE[a.kind];
    const half = a.len * 0.2;
    a.breath -= dt;
    a.wait -= dt;
    a.shy = Math.max(0, a.shy - dt);
    const toHim = Math.hypot(k.x - a.x, k.y - a.y);
    const reached = Math.hypot(a.tx - a.x, a.ty - a.y) < 70;
    if (!a.up && a.breath <= 0) {
      // Up to the nearest open hole for air, like everybody here.
      const hole = ICE_HOLES.map((x, i) => ({ x, i })).filter((h) => o.open[h.i]).sort((p, q) => Math.abs(p.x - a.x) - Math.abs(q.x - a.x))[0];
      if (hole && Math.abs(hole.x - a.x) < 3200) {
        a.up = true;
        a.tx = hole.x + (this.rng() - 0.5) * 60;
        a.ty = iceRoof(hole.x - HOLE_HALF - 40) + 190;
        a.wait = 40;
      } else a.breath = 20;
    } else if (a.up && reached && a.ty > 100) {
      a.ty = 34;
    } else if (a.up && ((reached && a.y < 90) || a.wait <= 0)) {
      a.up = false;
      a.breath = 45 + this.rng() * 50;
      a.ty = 520;
      a.wait = 3;
    } else if (!a.up && (a.wait <= 0 || reached)) {
      const curious = toHim < 900 && k.x > x0 - 700 && k.x < x1 + 700 && a.shy <= 0 && this.rng() < 0.65;
      if (curious) {
        // A look at the visitor, from a little way off, and then away again.
        const side = a.x < k.x ? -1 : 1;
        a.tx = k.x + side * (a.kind === 'seal' ? 170 : 320) + k.vx * 0.5;
        a.ty = k.y - 30 + (this.rng() - 0.5) * 120;
        if (this.rng() < 0.3) a.shy = 8;
      } else {
        a.tx = x0 + this.rng() * (x1 - x0) * 0.6 + (this.rng() < 0.5 ? 0 : (x1 - x0) * 0.4);
        if (Math.abs(a.tx - a.x) > 1500) a.tx = a.x + Math.sign(a.tx - a.x) * 1500;
        a.ty = iceRoof(a.tx) + 130 + this.rng() * Math.max(80, groundY(a.tx) - iceRoof(a.tx) - 300);
      }
      a.wait = 5 + this.rng() * 6;
    }
    const top = a.kind === 'seal' ? 150 : 130;
    const d = Math.hypot(a.tx - a.x, a.ty - a.y) || 1;
    const go = Math.min(1, d / 160) * top;
    const ease = 1 - Math.exp(-1.3 * dt);
    a.vx += (((a.tx - a.x) / d) * go - a.vx) * ease;
    a.vy += (((a.ty - a.y) / d) * go * 0.8 - a.vy) * ease;
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    // Clear of the ice and the stones.
    const inHole = holeAt(a.x) >= 0;
    const roof = inHole ? 26 : iceRoof(a.x) + half + 26;
    const floor = groundY(a.x) - half - 24;
    a.y = Math.max(roof, Math.min(floor, a.y));
    const seen = a.x > o.viewX0 - a.len && a.x < o.viewX1 + a.len;
    a.body.visible = seen;
    if (a.pale) a.pale.visible = seen;
    if (!seen) return;
    bend(a, dt, top, a.kind === 'seal' ? 6.5 : 3.6);
    if (a.pale) {
      a.pale.position.copyFrom(a.body.position);
      a.pale.scale.copyFrom(a.body.scale);
      a.pale.rotation = a.body.rotation;
    }
  }
}
