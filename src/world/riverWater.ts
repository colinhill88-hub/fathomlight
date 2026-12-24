import { Container, Graphics, Mesh, Sprite } from 'pixi.js';
import { loadIceArt } from '../art/iceArt';
import { loadRiverArt, riverTexture } from '../art/riverArt';
import { SEED_X } from '../game/treasures';
import { HERONS, MANATEES, MUD_SPOTS } from '../game/trip';
import { mulberry32, WORLD_SEED } from '../rng';
import { destroyTree } from '../scene/destroyTree';
import { bend, bentMesh, groundBand, join, meshOf, strip, type Bent } from './bentAnimal';
import { passageMouth } from './iceWater';
import { EYE } from './sleeper';
import { groundIn, groundY, ICE, PACK, PASSAGE, RIVER_BAR, RIVER_POOLS, smooth, WORLD_X0 } from './terrain';

/**
 * P42: the river mouth, where the giant swims on its second trip (rules in src/game/tide.ts and trip.ts,
 * shapes in terrain.ts). Built when the base first arrives and shown only while it is there. The far trees and
 * whatever floats follow the height of the water; the ground and what is rooted in it never move.
 */

/** An old rowing boat, left on the flat. Its bell tells the tide. */
export const BOAT = { x: -8940 } as const;
/** Mangroves: where, how tall, and from which step of the mangroves' water. */
const TREES: readonly [number, number, number][] = [
  [-9690, 430, 0], [-10180, 500, 0], [-10830, 460, 0], [-11220, 420, 0],
  [-9960, 300, 1], [-10700, 330, 1], [-10290, 380, 2], [-11060, 390, 2], [-9830, 400, 3], [-10930, 340, 3],
];
/** Where each heron fishes when the water is low, and the tree it sits in when it is high. */
const HERON_AT: readonly { stand: number; tree: number }[] = [{ stand: -8010, tree: 0 }, { stand: -7345, tree: 1 }, { stand: -9070, tree: 2 }];
/** The manatees keep to the deep green pool, or, once both waters are whole, come to the giant's brow. */
const POOL = [-12850, -11560] as const;
const BROW = [EYE.x - 640, EYE.x + 120] as const;

interface Heron {
  g: Container;
  stand: Sprite;
  fly: Sprite;
  at: { x: number; y: number };
  mode: 'stand' | 'perch' | 'air';
  to: { x: number; y: number; mode: 'stand' | 'perch' };
  rest: number;
  beat: number;
}
interface Manatee extends Bent {
  tx: number;
  ty: number;
  wait: number;
  breath: number;
  up: boolean;
}

interface Frame {
  dt: number;
  time: number;
  viewX0: number;
  viewX1: number;
  /** The height of the water. */
  sea: number;
  /** The light of the sky on far things at night. */
  night: readonly [number, number, number];
  kestrel: { x: number; y: number };
  /** How far each water has come back, 0..3. */
  flats: number;
  roots: number;
  /** Which places in the mud still hold something. */
  finds: readonly number[];
  /** P47: the seedling the ship needs: still small, ready to go, or taken. */
  seed: 'gone' | 'small' | 'ready';
  /** Which of them a friend from the pools has turned over. */
  tended: (i: number) => boolean;
  /** The manatees may come to the base, and whether Kestrel is outside to see it. */
  graze: boolean;
}

const treeTop = (i: number): { x: number; y: number } => ({ x: TREES[i][0] + 20, y: groundIn('river', TREES[i][0]) - TREES[i][1] * 0.93 });

export class RiverWater {
  /** The trees on the far shore, behind everything. */
  readonly shore = new Container({ label: 'far shore' });
  readonly view = new Container({ label: 'river mouth' });
  readonly animals = new Container();
  readonly pack = new Container({ label: 'mangrove thicket' });
  private built = false;
  private readonly passageHome = new Container();
  private readonly tiles: Sprite[] = [];
  private readonly trees: { g: Sprite; size: number; step: number; phase: number }[] = [];
  private readonly mud: { g: Container; bubble: Graphics; ring: Graphics; phase: number }[] = [];
  private readonly seed = new Container();
  private seedSize = 0;
  private herons: Heron[] = [];
  private herd: Manatee[] = [];
  private atHome = false;
  private readonly rng = mulberry32(WORLD_SEED ^ 0x71de);

  /** Build it and fetch its paintings. Resolves once they are in. */
  arrive(): Promise<unknown> {
    if (!this.built) this.build();
    this.view.visible = this.shore.visible = this.animals.visible = this.pack.visible = true;
    return Promise.all([loadRiverArt(), loadIceArt('mouth')]);
  }

  leave(): void {
    this.view.visible = this.shore.visible = this.animals.visible = this.pack.visible = false;
    for (const h of this.herons) destroyTree(h.g);
    for (const m of this.herd) destroyTree(m.body);
    this.herons = [];
    this.herd = [];
    this.atHome = false;
  }

  private build(): void {
    this.built = true;
    for (let i = 0; i < 7; i++) {
      const t = new Sprite(riverTexture('shore'));
      t.anchor.set(0.5, 1);
      this.tiles.push(t);
      this.shore.addChild(t);
    }
    for (const [x, size, step] of TREES) {
      const g = new Sprite(riverTexture('mangrove'));
      g.tint = 0xd2cabb;
      g.anchor.set(0.5, 0.985);
      g.position.set(x, groundIn('river', x) + 12);
      this.trees.push({ g, size, step, phase: this.rng() * 6 });
      this.view.addChild(g);
    }
    // The mud, and the painted band along its top.
    // (The bank is painted by itself, so here the ground runs straight on under it.)
    const [b0, b1] = [RIVER_BAR.x0 - 18, RIVER_BAR.x1 + 18];
    const bare = (x: number) => {
      const t = (x - b0) / (b1 - b0);
      return t <= 0 || t >= 1 ? groundIn('river', x) : groundIn('river', b0) * (1 - t) + groundIn('river', b1) * t;
    };
    const line: [number, number][] = [];
    for (let x = ICE.x0 - 60; x <= WORLD_X0 - 2; x += 6) line.push([x, bare(x)]);
    const mud = new Graphics().moveTo(line[0][0] - 240, 3600);
    for (const [x, y] of line) mud.lineTo(x, y + 14);
    mud.lineTo(WORLD_X0 + 20, 3600).closePath().fill(0x2b2119);
    this.view.addChild(mud, groundBand(line, riverTexture('floor'), 34, (x) => {
      const hole = Math.min(1, ...RIVER_POOLS.map(([at, half]) => 0.55 + 0.45 * smooth((Math.abs(x - at) - half * 0.6) / half)));
      return 150 * hole;
    }, 1080));
    // The bank of oysters: one solid slab of the same painted mud, a little wider at its foot.
    const mid = (RIVER_BAR.x0 + RIVER_BAR.x1) / 2;
    const slab = strip();
    const half = (RIVER_BAR.x1 - RIVER_BAR.x0) / 2;
    for (let i = 0; i <= 24; i++) {
      const k = i / 12 - 1;
      const x = mid + k * (half - 7);
      const y = groundIn('river', Math.max(RIVER_BAR.x0 + 16, Math.min(RIVER_BAR.x1 - 16, x))) + 10 * k ** 6;
      // The grass along its top first, then the mud, down past where the flat begins.
      for (let r = 0; r <= 5; r++) {
        const v = Math.max(0, r - 1) / 4;
        slab.positions.push(x + k * 26 * v ** 1.6 + Math.sin(r * 2.1 + i) * 1.6, r ? y + v * 228 : y - 34);
        slab.uvs.push(0.31 + (i / 24) * 0.21, r ? 0.185 + v * 0.475 : 0);
      }
      join(slab, 6);
    }
    this.view.addChild(meshOf(slab, riverTexture('floor')));
    for (let i = 0; i < 26; i++) {
      const o = new Sprite(riverTexture('oyster'));
      o.anchor.set(0.5, 0.7);
      const x = mid + (this.rng() - 0.5) * 168;
      const down = i < 10 ? 0 : 18 + this.rng() * 118;
      o.scale.set(((34 + this.rng() * 24) / o.texture.width) * (this.rng() < 0.5 ? -1 : 1), (34 + this.rng() * 18) / o.texture.width);
      o.rotation = (this.rng() - 0.5) * 0.9;
      o.tint = down ? 0xcdbb9f : 0xe6d9c2;
      o.position.set(x, groundIn('river', x) + 6 + down);
      this.view.addChild(o);
    }
    const boat = new Sprite(riverTexture('boat'));
    boat.anchor.set(0.5, 0.95);
    boat.scale.set(290 / boat.texture.width);
    boat.rotation = -0.045;
    boat.position.set(BOAT.x, groundIn('river', BOAT.x) + 10);
    this.view.addChild(boat);
    for (const x of MUD_SPOTS) {
      const g = new Container();
      const heap = new Graphics()
        .ellipse(0, 6, 40, 11).fill({ color: 0x5e452c, alpha: 0.8 })
        .ellipse(-4, 1, 29, 9).fill(0x8a6843)
        .moveTo(-22, -4).quadraticCurveTo(-4, -13, 15, -5).stroke({ color: 0xd9bd90, width: 2.4, alpha: 0.75, cap: 'round' })
        .poly([4, -5, 15, -19, 25, -13, 20, -1]).fill(0xb58a4a).stroke({ color: 0x4a3420, width: 1.6 });
      const bubble = new Graphics().circle(0, 0, 5).fill({ color: 0xe9dcc0, alpha: 0.35 }).stroke({ color: 0xf6ecd2, width: 1.4, alpha: 0.85 });
      // P43: a ring of shells, laid by a friend from the pools.
      const ring = new Graphics();
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2 + 0.2;
        const sx = Math.cos(a) * 45;
        const sy = 4 + Math.sin(a) * 13;
        ring.ellipse(sx, sy, 5.4, 4.2).fill(i % 3 ? 0xf3e8d0 : 0xe0b48c).stroke({ color: 0x4a3420, width: 1.3 });
      }
      g.addChild(heap, ring, bubble);
      g.position.set(x, groundIn('river', x) + 2);
      this.mud.push({ g, bubble, ring, phase: this.rng() * 3 });
      this.view.addChild(g);
    }
    // P47: one young tree with a ring of pale shells round its foot, so it is not just any of them.
    const young = new Sprite(riverTexture('seedling'));
    young.anchor.set(0.5, 0.97);
    young.scale.set(112 / young.texture.height);
    const shells = new Graphics().ellipse(0, 5, 46, 11).fill({ color: 0x5e452c, alpha: 0.75 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      shells.ellipse(Math.cos(a) * 41, 5 + Math.sin(a) * 10, 5.6, 4.2).fill(i % 3 ? 0xf3e8d0 : 0xe8c79a).stroke({ color: 0x4a3420, width: 1.3 });
    }
    this.seed.addChild(shells, young);
    this.seed.position.set(SEED_X, groundIn('river', SEED_X) + 2);
    this.view.addChild(this.seed);
    const mouth = passageMouth(PASSAGE.river, 1);
    mouth.tint = 0xe0d2b4;
    this.view.addChild(mouth);
    this.passageHome.addChild(passageMouth(PASSAGE.home, -1));
    this.view.addChild(this.passageHome);
    // A mangrove thicket between the base and the home reef. It stands on the clifftop, its crowns above the water.
    for (const [x, size] of [[PACK.x0 + 40, 400], [PACK.x0 + 300, 460], [PACK.x0 + 170, 520]]) {
      const g = new Sprite(riverTexture('mangrove'));
      g.anchor.set(0.5, 1);
      g.scale.set(size / g.texture.height);
      g.position.set(x, 210);
      this.pack.addChild(g);
    }
    const t = riverTexture('thicket');
    const p = strip();
    const [x0, w, y0] = [PACK.x0 - 110, 600, -36];
    for (let i = 0; i <= 60; i++) {
      const x = x0 + (i / 60) * w;
      const u = i / 60 < 0.6 ? i / 36 : 1 - (i / 60 - 0.6) / 0.4;
      p.positions.push(x, y0, x, groundY(x) + 12);
      p.uvs.push(u * 0.985, 0, u * 0.985, 1);
      join(p, 2);
    }
    this.pack.addChild(meshOf(p, t));
  }

  /** Where things are, for the scanner. */
  spots(kind: 'heron' | 'manatee' | 'tree' | 'boat' | 'mud'): { x: number; y: number }[] {
    if (!this.view.visible) return [];
    if (kind === 'heron') return this.herons.map((h) => ({ x: h.at.x, y: h.at.y - 60 }));
    if (kind === 'manatee') return this.herd.map((m) => ({ x: m.x, y: m.y }));
    if (kind === 'boat') return [{ x: BOAT.x, y: groundIn('river', BOAT.x) - 45 }];
    if (kind === 'tree') return this.trees.filter((t) => t.g.visible).map((t) => ({ x: t.g.x, y: t.g.y - 90 }));
    return [-7430, -8060, -8720, -10000].map((x) => ({ x, y: groundIn('river', x) - 8 }));
  }

  /** How many manatees are at the giant's brow. */
  grazing(): number {
    return this.atHome ? this.herd.filter((m) => m.x < BROW[1] + 160).length : 0;
  }

  update(o: Frame): void {
    if (!this.view.visible) return;
    const { time, sea } = o;
    const west = o.viewX0 < WORLD_X0;
    this.passageHome.visible = this.pack.visible = !west || o.viewX1 > WORLD_X0 + 40;
    this.shore.visible = o.viewX0 < PACK.x1;
    // The far shore slides by more slowly than what is near, and stands on the water at any height of the tide.
    const dim = (part: number) => o.night.reduce((c, v) => c * 256 + Math.round(255 * (1 - part * (1 - v))), 0);
    this.shore.tint = dim(1);
    this.view.tint = this.animals.tint = dim(0.55);
    const TILE = 1040;
    const slip = o.viewX0 * 0.62;
    const first = Math.floor((o.viewX0 - slip) / TILE);
    this.tiles.forEach((t, i) => {
      const k = first + i;
      const scale = TILE / t.texture.width;
      t.scale.set(scale * (k % 2 ? -1 : 1) * 1.004, scale);
      t.position.set(slip + (k + 0.5) * TILE, sea - 20);
    });
    for (const t of this.trees) {
      const up = t.step ? smooth(Math.max(0, Math.min(1, o.roots - t.step + 1))) : 1;
      t.g.visible = up > 0.02 && t.g.x > o.viewX0 - 420 && t.g.x < o.viewX1 + 420;
      if (!t.g.visible) continue;
      const s = (t.size / t.g.texture.height) * up;
      t.g.scale.set(t.phase > 3 ? -s : s, s);
      t.g.skew.x = Math.sin(time * 0.55 + t.phase) * 0.008;
    }
    this.mud.forEach((m, i) => {
      m.g.visible = o.finds.includes(i) && m.g.x > o.viewX0 - 60 && m.g.x < o.viewX1 + 60;
      if (!m.g.visible) return;
      m.ring.visible = o.tended(i);
      const k = (time * 0.6 + m.phase) % 1.4;
      m.bubble.visible = sea > m.g.y && k < 1;
      m.bubble.scale.set(k);
      m.bubble.position.set(-26 + ((m.phase * 17) % 9), -2 - k * 4);
    });
    this.seed.visible = o.seed !== 'gone' && SEED_X > o.viewX0 - 100 && SEED_X < o.viewX1 + 100;
    this.seedSize += ((o.seed === 'ready' ? 1 : 0.55) - this.seedSize) * (this.seedSize ? Math.min(1, o.dt) : 1);
    this.seed.children[1].scale.set((112 / riverTexture('seedling').height) * this.seedSize);
    this.seed.children[1].skew.x = Math.sin(time * 0.9) * 0.03;
    this.fillHerons(o);
    for (const h of this.herons) this.heron(h, o);
    this.fillHerd(o);
    for (const m of this.herd) this.manatee(m, o);
  }

  private fillHerons(o: Frame): void {
    const want = HERONS[Math.floor(o.flats + 0.001)] ?? 0;
    while (this.herons.length < want) {
      const n = this.herons.length;
      const at = treeTop(HERON_AT[n].tree);
      const g = new Container();
      const stand = new Sprite(riverTexture('heron'));
      stand.anchor.set(0.5, 0.99);
      stand.scale.set(128 / stand.texture.height);
      const fly = new Sprite(riverTexture('heronfly'));
      fly.anchor.set(0.5, 0.62);
      fly.scale.set(168 / fly.texture.width);
      g.addChild(stand, fly);
      this.animals.addChild(g);
      this.herons.push({ g, stand, fly, at, mode: 'perch', to: { ...at, mode: 'perch' }, rest: 2 + n * 3, beat: this.rng() * 6 });
    }
  }

  private heron(h: Heron, o: Frame): void {
    const { dt, time, sea, kestrel: k } = o;
    const spot = HERON_AT[this.herons.indexOf(h)];
    const bed = groundIn('river', spot.stand);
    // It wades up to its knees, and no nearer to Kestrel than it likes.
    const wade = bed - sea < 34 && Math.hypot(k.x - spot.stand, k.y - bed) > 260;
    h.rest = Math.max(0, h.rest - dt);
    if (h.mode !== 'air') {
      const leave = h.mode === 'stand' ? bed - sea > 40 || Math.hypot(k.x - h.at.x, k.y - h.at.y) < 190 : wade && h.rest <= 0;
      if (leave) {
        h.to = h.mode === 'stand' ? { ...treeTop(spot.tree), mode: 'perch' } : { x: spot.stand, y: bed + 3, mode: 'stand' };
        h.mode = 'air';
      }
    } else {
      const dx = h.to.x - h.at.x;
      const dy = h.to.y - h.at.y;
      const d = Math.hypot(dx, dy);
      const step = Math.min(d, (120 + 190 * smooth(d / 420)) * dt);
      if (d < 4) {
        h.at = { x: h.to.x, y: h.to.y };
        h.mode = h.to.mode;
        h.rest = 9 + this.rng() * 6;
      } else {
        h.at.x += (dx / d) * step;
        // Up first, and down only at the end.
        const high = Math.min(h.to.y, h.at.y, sea - 250 - 60 * Math.sin(h.beat * 0.1));
        const goal = Math.abs(dx) > 420 ? high : h.to.y;
        h.at.y += Math.max(-170 * dt, Math.min(170 * dt, goal - h.at.y));
        if (Math.abs(dx) < 3) h.at.y += Math.sign(dy) * Math.min(Math.abs(dy), 120 * dt);
        h.g.scale.x = dx < 0 ? -1 : 1;
      }
      h.beat += dt * 7;
    }
    h.g.visible = h.at.x > o.viewX0 - 160 && h.at.x < o.viewX1 + 160;
    if (!h.g.visible) return;
    h.stand.visible = h.mode !== 'air';
    h.fly.visible = !h.stand.visible;
    h.g.position.set(h.at.x, h.at.y);
    if (h.fly.visible) h.fly.scale.y = h.fly.scale.x * (0.82 + 0.24 * Math.sin(h.beat));
    // Now and then it leans over to look.
    else h.stand.rotation = h.mode === 'stand' ? 0.16 * smooth(Math.sin(time * 0.37 + h.beat) * 3 - 1.6) : 0;
  }

  private fillHerd(o: Frame): void {
    const home = o.kestrel.x > WORLD_X0;
    const want = home && !o.graze ? 0 : MANATEES[Math.floor(o.roots + 0.001)] ?? 0;
    if (home !== this.atHome || this.herd.length > want) {
      for (const m of this.herd) destroyTree(m.body);
      this.herd = [];
      this.atHome = home;
    }
    while (this.herd.length < want) {
      const n = this.herd.length;
      const len = (n === 2 ? 150 : 310) * (0.92 + this.rng() * 0.16);
      const { mesh, rest } = bentMesh(riverTexture('manatee'), len);
      const body = new Container();
      body.addChild(mesh as Mesh);
      this.animals.addChild(body);
      // At home they come in through the thicket, one behind the other.
      const x = home ? PACK.x0 + 90 + n * 150 : POOL[0] + ((n + 0.6) / 4) * (POOL[1] - POOL[0]);
      const y = home ? 250 : 600 + n * 50;
      const m: Manatee = { body, mesh, rest, len, x, y, vx: 0, vy: 0, tx: x, ty: y, wait: 0, swing: this.rng() * 6, face: home ? -1 : 1, breath: 14 + this.rng() * 30, up: false };
      this.herd.push(m);
    }
  }

  private manatee(m: Manatee, o: Frame): void {
    const { dt, sea } = o;
    const [x0, x1] = this.atHome ? BROW : POOL;
    const half = m.len * 0.17;
    const top = (this.atHome ? 0 : sea) + half + 4;
    m.breath -= dt;
    m.wait -= dt;
    const near = Math.hypot(m.tx - m.x, m.ty - m.y) < 40;
    const inside = m.x > x0 - 200 && m.x < x1 + 200;
    if (!m.up && m.breath <= 0 && inside) {
      m.up = true;
      m.tx = Math.max(x0, Math.min(x1, m.x + (this.rng() - 0.5) * 260));
    }
    if (m.up) {
      m.ty = top;
      if (near && m.y < top + 14) {
        m.up = false;
        m.breath = 34 + this.rng() * 34;
        m.wait = 0;
      }
    } else if (m.wait <= 0 && (near || !inside || m.wait < -20)) {
      m.tx = x0 + this.rng() * (x1 - x0);
      if (inside && Math.abs(m.tx - m.x) > 520) m.tx = m.x + Math.sign(m.tx - m.x) * 520;
      // Mostly head down in the grass.
      m.ty = groundY(m.tx) - half - 8 - (this.rng() < 0.25 ? this.rng() * 190 : 0);
      m.wait = 9 + this.rng() * 12;
    }
    // They hurry a little only to get to the giant.
    const best = this.atHome && !inside ? 150 : 52;
    const d = Math.hypot(m.tx - m.x, m.ty - m.y) || 1;
    const go = Math.min(1, d / 110) * best;
    const ease = 1 - Math.exp(-0.8 * dt);
    m.vx += (((m.tx - m.x) / d) * go - m.vx) * ease;
    m.vy += (((m.ty - m.y) / d) * go - m.vy) * ease;
    m.x += m.vx * dt;
    m.y = Math.max(top, Math.min(groundY(m.x) - half - 4, m.y + m.vy * dt));
    m.body.visible = m.x > o.viewX0 - m.len && m.x < o.viewX1 + m.len;
    if (m.body.visible) bend(m, dt, 60, 1.5);
  }
}
