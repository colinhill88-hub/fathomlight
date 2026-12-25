import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { mulberry32 } from '../rng';
import { shallowNightTint, waterColor } from '../fx/shared';
import { baseWaveHeight, type SurfaceMotion } from '../fx/surfaceMotion';
import { getCreatureArt } from '../art/creatureArt';
import type { WorldArt } from '../art/worldArt';
import { BASIN_EAST, BASIN_WEST, FOREST, WRECK_SHELF, groundY, smooth } from '../world/terrain';
import { west, type Place } from '../world/west';
import { destroyTree } from './destroyTree';

/**
 * Graphics session G3: zone-aware mid-ground silhouettes. The generic sine
 * ridges are the same everywhere; these give each zone its own distant
 * shapes, drawn once, fogged like the ridges and kept faint so they never
 * read as swimmable rock:
 *  - the Kestrel basin: boulders and a few natural arches,
 *  - the kelp forest: ranks of distant kelp,
 *  - the wreck shelf: hulks, masts and a crane.
 * They sit at one parallax depth, positioned so an object stands where it
 * is in the world when the camera passes it.
 */

const PARALLAX = 0.5;
const REF_DEPTH = 260;
interface PlatePlacement {
  label: string;
  centerX: number;
  topY: number;
  width: number;
  startX: number;
  endX: number;
  fadeIn: number;
  fadeOut: number;
  referenceFog: [number, number, number];
}

const forestPlacement: PlatePlacement = {
  label: 'paintedForestMidground',
  centerX: 12360, topY: 140, width: 2200,
  startX: 11020, endX: 13680, fadeIn: 420, fadeOut: 420,
  referenceFog: waterColor(1175),
};

const shelfPlacement: PlatePlacement = {
  label: 'paintedWreckShelfMidground',
  // At half parallax the 3400 × 1700 sprite spans world x 19600–26400.
  centerX: 23000, topY: -190, width: 3400,
  startX: 19480, endX: 25900, fadeIn: 660, fadeOut: 940,
  referenceFog: waterColor(1500),
};

interface Zone {
  c: Container;
  x0: number;
  x1: number;
  /** 0 = water colour, 1 = full rock colour. */
  strength: number;
  plate?: { sprite: Sprite; placement: PlatePlacement };
}

interface Landscape {
  asset: keyof WorldArt['plates'];
  x: [number, number];
  y: [number, number];
  center: [number, number];
  width: number;
  depth: number;
  opacity: number;
  shallowsGap?: boolean;
  /** P42: only while the giant is in this place. */
  place?: Place;
  /** Turned left to right. */
  flip?: boolean;
  /** One of several paintings side by side that make one long view. */
  row?: boolean;
  /** A stand-in, shown only until this painting exists. */
  until?: keyof WorldArt['plates'];
}

const landscapes: Landscape[] = [
  { asset: 'basin', x: [-5700, 2950], y: [-260, 1780], center: [-1550, 790], width: 3800, depth: 0.26, opacity: 0.86 },
  // Colin's bridge from the dark basin into the sunlit reef (prompt: docs/art/prompts/earth-polish.md, 1).
  { asset: 'basin-east', x: [-1200, 3200], y: [-300, 1700], center: [900, 640], width: 3360, depth: 0.3, opacity: 0.82 },
  { asset: 'meadow', shallowsGap: true, x: [1200, 9500], y: [-450, 1180], center: [5450, 408], width: 3450, depth: 0.32, opacity: 0.84 },
  { asset: 'grotto-mid', x: [4100, 9900], y: [-180, 1480], center: [6850, 560], width: 3150, depth: 0.44, opacity: 0.72 },
  { asset: 'cliff', x: [4900, 11700], y: [-300, 1650], center: [8250, 660], width: 3050, depth: 0.42, opacity: 0.78 },
  { asset: 'forest-east', x: [9900, 15900], y: [240, 1620], center: [13350, 1080], width: 2680, depth: 0.38, opacity: 0.80 },
  // The reef top between the forest and the wreck shelf had no painting (only the flat code ridges):
  // the meadow's slopes stand in until a painting made for it arrives (Nov 28, 2026).
  { asset: 'meadow', x: [14600, 20000], y: [-450, 1500], center: [17200, 500], width: 3450, depth: 0.32, opacity: 0.74, until: 'reeftop' },
  // Its own painting (P12f Reef Top plateau; replaces the Nov 28, 2026 earth-polish plate).
  // P56: the same reef running on at both sides, so its ends never show when zoomed out. At this depth
  // a step of 6220 in the world is 1120 on the screen: one painting less its feathered edge.
  { asset: 'reeftop-side', x: [14600, 20000], y: [-450, 560], center: [17200 - 6220, 860], width: 1400, depth: 0.18, opacity: 0.74, row: true },
  { asset: 'reeftop-side', x: [14600, 20000], y: [-450, 560], center: [17200 + 6220, 860], width: 1400, depth: 0.18, opacity: 0.74, row: true, flip: true },
  { asset: 'reeftop', x: [14600, 20000], y: [-450, 560], center: [17200, 860], width: 1400, depth: 0.18, opacity: 0.74, row: true },
  { asset: 'shelf', x: [18500, 25700], y: [380, 1980], center: [21600, 1360], width: 2900, depth: 0.32, opacity: 0.78 },
  { asset: 'shelf-east', x: [23900, 28900], y: [460, 2140], center: [26500, 1200], width: 2620, depth: 0.36, opacity: 0.74 },
  { asset: 'trench', x: [26100, 31500], y: [1480, 5260], center: [29000, 3350], width: 3240, depth: 0.36, opacity: 0.78 },
  { asset: 'trench-mid', x: [26100, 31900], y: [1400, 4800], center: [29100, 2950], width: 3200, depth: 0.44, opacity: 0.74 },
  { asset: 'abyss', x: [28500, 33700], y: [4150, 7990], center: [31020, 6000], width: 3320, depth: 0.33, opacity: 0.76 },
  { asset: 'sanctum', x: [28100, 33100], y: [3300, 5600], center: [30500, 4350], width: 2850, depth: 0.30, opacity: 0.72 },
];

function toHex([r, g, b]: [number, number, number]): number {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  return (c(r) << 16) | (c(g) << 8) | c(b);
}

/** Local coordinates for a world position at this layer's parallax. */
const lx = (wx: number) => wx * PARALLAX;
const ly = (wy: number) => REF_DEPTH + (wy - REF_DEPTH) * PARALLAX;

function addPlate(zone: Zone, texture: Texture, placement: PlatePlacement): void {
  const sprite = new Sprite({ texture, label: placement.label });
  sprite.anchor.x = 0.5;
  sprite.position.set(lx(placement.centerX), ly(placement.topY));
  sprite.width = placement.width;
  sprite.height = placement.width / 2;
  zone.plate = { sprite, placement };
  zone.c.addChild(sprite);
}

function boulder(g: Graphics, cx: number, base: number, w: number, h: number, rand: () => number): void {
  g.moveTo(cx - w / 2, base);
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = Math.PI * (1 - t);
    const wob = 0.85 + rand() * 0.3;
    g.lineTo(cx + Math.cos(a) * (w / 2) * wob, base - Math.sin(a) * h * wob);
  }
  g.lineTo(cx + w / 2, base).closePath().fill({ color: 0xffffff });
}

function arch(g: Graphics, cx: number, base: number, w: number, h: number): void {
  const leg = w * 0.22;
  g.moveTo(cx - w / 2, base).lineTo(cx - w / 2 + leg * 0.2, base - h * 0.55);
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI * (1 - i / 14);
    g.lineTo(cx + Math.cos(a) * (w / 2 - leg * 0.2), base - h * 0.55 - Math.sin(a) * h * 0.45);
  }
  g.lineTo(cx + w / 2, base).lineTo(cx + w / 2 - leg, base);
  g.lineTo(cx + w / 2 - leg * 1.1, base - h * 0.5);
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * Math.PI;
    g.lineTo(cx + Math.cos(a) * (w / 2 - leg * 1.1), base - h * 0.5 - Math.sin(a) * h * 0.32);
  }
  g.lineTo(cx - w / 2 + leg * 1.1, base).lineTo(cx - w / 2, base).closePath().fill({ color: 0xffffff });
}

function kelpStalk(g: Graphics, x: number, base: number, h: number, rand: () => number): void {
  const w = 5 + rand() * 7;
  const ph = rand() * 6.28;
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    const sway = Math.sin(t * 6 + ph) * (10 + 14 * t);
    const ww = w * (1 - t * 0.7) * (1 + 0.35 * Math.sin(t * 40 + ph));
    left.push([x + sway - ww, base - t * h]);
    right.push([x + sway + ww, base - t * h]);
  }
  g.moveTo(left[0][0], left[0][1]);
  for (const p of left) g.lineTo(p[0], p[1]);
  for (const p of right.reverse()) g.lineTo(p[0], p[1]);
  g.closePath().fill({ color: 0xffffff });
}

function hulk(g: Graphics, cx: number, base: number, len: number, h: number, tilt: number, rand: () => number): void {
  // A sunk ship seen from the side: sloped bow, flat deck, a bridge, a mast and a crane.
  const pts: [number, number][] = [
    [-len / 2, -h * 0.55],
    [-len * 0.38, 0],
    [len * 0.42, 0],
    [len / 2, -h * 0.7],
    [len * 0.3, -h * 0.72],
    [len * 0.28, -h * 1.25],
    [len * 0.08, -h * 1.25],
    [len * 0.06, -h * 0.75],
    [-len * 0.4, -h * 0.72],
  ];
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const tp = (p: [number, number]): [number, number] => [cx + p[0] * c - p[1] * s, base + p[0] * s + p[1] * c];
  const hull = pts.map(tp);
  g.moveTo(hull[0][0], hull[0][1]);
  for (const p of hull) g.lineTo(p[0], p[1]);
  g.closePath().fill({ color: 0xffffff });
  // Mast with a crossbar, and a crane jib.
  const m0 = tp([-len * 0.12, -h * 0.72]);
  const m1 = tp([-len * 0.14, -h * (2.1 + rand() * 0.5)]);
  g.moveTo(m0[0] - 4, m0[1]).lineTo(m1[0] - 2, m1[1]).lineTo(m1[0] + 2, m1[1]).lineTo(m0[0] + 4, m0[1]).closePath().fill({ color: 0xffffff });
  const cb = tp([-len * 0.14 - 50, -h * 1.75]);
  const ce = tp([-len * 0.14 + 50, -h * 1.75]);
  g.moveTo(cb[0], cb[1] - 3).lineTo(ce[0], ce[1] - 3).lineTo(ce[0], ce[1] + 3).lineTo(cb[0], cb[1] + 3).closePath().fill({ color: 0xffffff });
  const j0 = tp([-len * 0.34, -h * 0.72]);
  const j1 = tp([-len * 0.2, -h * 1.5]);
  g.moveTo(j0[0] - 4, j0[1]).lineTo(j1[0] - 2, j1[1]).lineTo(j1[0] + 3, j1[1]).lineTo(j0[0] + 5, j0[1]).closePath().fill({ color: 0xffffff });
}

interface MidSchool {
  g: Container;
  baseX: number;
  baseY: number;
  span: number;
  speed: number;
  phase: number;
  dir: number;
}

export class ZoneBackdrop {
  readonly view = new Container();
  private zones: Zone[] = [];
  private landscapes: { placement: Landscape; sprite: Sprite }[] = [];
  private landscapeView?: Container;
  private waterline?: Graphics;
  private midFishLayer?: Container;
  private midSchools: MidSchool[] = [];
  /** How much of the view the solid middle of one painting covers (0..1). At 1, nothing behind it can be seen. */
  filled = 0;

  constructor(private readonly forestMidground?: Texture, private readonly shelfMidground?: Texture, private readonly art?: WorldArt, private readonly paintedShallows = false) {}

  /** P40: a painting for water that has none here (where the giant swims to). It is drawn like the rest. */
  addLandscape(texture: Texture, placement: Omit<Landscape, 'asset'>, flip = false): void {
    if (!this.landscapeView) return;
    const sprite = new Sprite({ texture, label: 'world-ice' });
    sprite.anchor.set(0.5);
    if (flip) sprite.scale.x = -1;
    sprite.visible = false;
    this.landscapes.push({ placement: { ...placement, asset: 'basin' }, sprite });
    this.landscapeView.addChild(sprite);
  }

  build(): void {
    this.view.removeChildren().forEach((c) => destroyTree(c));
    this.zones = [];
    this.landscapes = [];
    this.midSchools = [];
    this.landscapeView = undefined;
    this.waterline = undefined;
    this.midFishLayer = undefined;
    for (const placement of landscapes) {
      const texture = this.art?.plates[placement.asset];
      if (!texture || (placement.until && this.art?.plates[placement.until])) continue;
      const sprite = new Sprite({ texture, label: `world-${placement.asset}` });
      sprite.anchor.set(0.5, 0.55);
      if (placement.flip) sprite.scale.x = -1;
      sprite.visible = false;
      this.landscapes.push({ placement, sprite });
    }
    if (this.landscapes.length) {
      this.landscapeView = this.view.addChild(new Container());
      this.waterline = this.view.addChild(new Graphics());
      this.landscapeView.addChild(...this.landscapes.map(({ sprite }) => sprite));
    }
    const rand = mulberry32(4242);
    const mk = (x0: number, x1: number, strength: number, draw: (g: Graphics) => void) => {
      const c = new Container();
      const g = new Graphics();
      draw(g);
      c.addChild(g);
      c.visible = false;
      this.view.addChild(c);
      const zone: Zone = { c, x0, x1, strength };
      this.zones.push(zone);
      return zone;
    };
    // The basin: procedural boulders/arches only when the painted basin landscape is absent.
    if (!this.art?.plates.basin) {
      mk(BASIN_WEST, BASIN_EAST, 0.34, (g) => {
        for (let x = BASIN_WEST + 200; x < BASIN_EAST - 150; x += 260 + rand() * 520) {
          const base = groundY(x) + 40;
          if (rand() < 0.28) arch(g, lx(x), ly(base), 520 + rand() * 360, 380 + rand() * 260);
          else boulder(g, lx(x), ly(base), 220 + rand() * 340, 120 + rand() * 200, rand);
        }
      });
    }
    // The kelp forest: ranks of distant kelp from the floor towards the surface.
    const forest = mk(FOREST.x0, FOREST.x1, 0.3, (g) => {
      if (this.forestMidground || this.art?.plates['forest-east']) return;
      for (let x = FOREST.x0 - 200; x < FOREST.x1 + 200; x += 70 + rand() * 90) {
        const base = groundY(Math.min(FOREST.x1, Math.max(FOREST.x0, x))) + 30;
        kelpStalk(g, lx(x), ly(base), (base - 60) * PARALLAX * (0.55 + rand() * 0.4) / PARALLAX, rand);
      }
    });
    if (this.forestMidground) addPlate(forest, this.forestMidground, forestPlacement);
    // The wreck shelf: painted midground plate (procedural hulk silhouettes only if painted art is absent).
    const shelf = mk(WRECK_SHELF.x0, WRECK_SHELF.x1 + 200, 0.36, (g) => {
      if (this.shelfMidground || this.art?.plates.shelf) return;
      for (let x = WRECK_SHELF.x0 + 300; x < WRECK_SHELF.x1; x += 900 + rand() * 1100) {
        const base = groundY(x) + 70;
        hulk(g, lx(x), ly(base), 640 + rand() * 420, 120 + rand() * 80, (rand() - 0.5) * 0.28, rand);
      }
    });
    if (this.shelfMidground) addPlate(shelf, this.shelfMidground, shelfPlacement);

    // Distant swimming fish schools gliding calmly across Layer 2 (0.42x parallax).
    // Seed 0x5936147a matches mulberry32(9182) after the 172 removed midDecor draws so schools stay identical.
    const midRand = mulberry32(0x5936147a);
    const fishLayer = new Container();
    for (let i = 0; i < 18; i++) {
      const wx = -2200 + i * 1550 + midRand() * 700;
      const floor = groundY(wx);
      const wy = Math.max(90, floor - 140 - midRand() * Math.min(340, Math.max(80, floor - 180)));
      const dir = midRand() < 0.5 ? 1 : -1;
      const fg = new Container();
      // P55: the painted fish of the near schools, small and in the water's colour.
      const fish = getCreatureArt()[i % 2 ? 'fish_lanternfish' : 'fish_perch'];
      const drawn = fish ? undefined : fg.addChild(new Graphics());
      const count = 6 + Math.floor(midRand() * 7);
      for (let k = 0; k < count; k++) {
        const fx = (midRand() - 0.5) * 95;
        const fy = (midRand() - 0.5) * 34;
        const sz = 4.5 + midRand() * 3.8;
        if (fish) {
          const sp = fg.addChild(new Sprite(fish));
          sp.anchor.set(0.6, 0.5);
          sp.scale.set((sz * 2.7 * dir) / fish.width, (sz * 2.7) / fish.width);
          sp.position.set(fx, fy);
          continue;
        }
        drawn!.ellipse(fx, fy, sz, sz * 0.38).fill({ color: 0xffffff });
        drawn!.moveTo(fx - dir * sz * 0.85, fy)
          .lineTo(fx - dir * sz * 1.65, fy - sz * 0.46)
          .lineTo(fx - dir * sz * 1.65, fy + sz * 0.46)
          .closePath()
          .fill({ color: 0xffffff });
      }
      fg.alpha = 0.28 + midRand() * 0.14;
      fishLayer.addChild(fg);
      this.midSchools.push({
        g: fg,
        baseX: wx * 0.42,
        baseY: REF_DEPTH + (wy - REF_DEPTH) * 0.42,
        span: 220 + midRand() * 260,
        speed: 10 + midRand() * 12,
        phase: midRand() * Math.PI * 2,
        dir,
      });
    }
    this.view.addChild(fishLayer);
    this.midFishLayer = fishLayer;
  }

  /** Camera centre in world units, zoom = CSS px per world unit. Returns painted landscape coverage (0..1). */
  update(camCX: number, camCY: number, zoom: number, cssW: number, cssH: number, time = 0, surfaceMotion?: SurfaceMotion, skyTime?: number, sea = 0): number {
    const ox = camCX * PARALLAX;
    const oy = REF_DEPTH + (camCY - REF_DEPTH) * PARALLAX;
    const fog = waterColor(camCY - sea + 80);
    const nt = skyTime !== undefined ? shallowNightTint(skyTime, camCY) : ([1, 1, 1] as const);
    if (this.landscapeView && this.waterline) {
      // Follow the exact live wave surface (including wind swells and splash impacts) so there is never a flat line under waves.
      const baseSurface = cssH / 2 + (sea - camCY) * zoom;
      if (baseSurface > -80 * zoom) {
        const g = this.waterline.clear();
        const step = Math.max(12, Math.round(cssW / 72));
        const wx0 = camCX - cssW / (2 * zoom);
        const yAt = (sx: number) => {
          const wx = wx0 + sx / zoom;
          const wy = surfaceMotion ? surfaceMotion.height(wx, time) : baseWaveHeight(wx, time);
          return cssH / 2 + (wy + sea - camCY) * zoom;
        };
        g.moveTo(0, cssH);
        g.lineTo(0, yAt(0));
        for (let sx = step; sx < cssW; sx += step) g.lineTo(sx, yAt(sx));
        g.lineTo(cssW, yAt(cssW));
        g.lineTo(cssW, cssH);
        g.closePath().fill(0xffffff);
        if (!this.landscapeView.mask) this.landscapeView.mask = this.waterline;
      } else if (this.landscapeView.mask) {
        this.landscapeView.mask = null;
        this.waterline.clear();
      }
    }
    let paintedCover = 0;
    this.filled = 0;
    let rowFilled = 0;
    const top = Math.max(0, cssH / 2 + (sea - camCY) * zoom);
    for (const { placement, sprite } of this.landscapes) {
      const { x, y, center, width, depth, opacity } = placement;
      if (placement.place && placement.place !== west.place) {
        sprite.visible = false;
        continue;
      }
      const edgeX = Math.min(camCX - x[0], x[1] - camCX);
      const edgeY = Math.min(camCY - y[0], y[1] - camCY);
      // Keep the high ledge behind the original arch, then clear the anchor transition.
      const ledge = placement.shallowsGap && this.paintedShallows
        ? smooth((2680 - camCX) / 520) + smooth((camCX - 3100) / 430)
        : 1;
      const coverage = smooth(edgeX / 430) * smooth(edgeY / 260) * ledge;
      if (coverage > paintedCover) paintedCover = coverage;
      sprite.visible = coverage > 0;
      if (!sprite.visible) continue;
      sprite.position.set(cssW / 2 + (center[0] - camCX) * zoom * depth, cssH / 2 + (center[1] - camCY) * zoom * depth);
      sprite.width = width * zoom;
      sprite.height = width * 0.5 * zoom;
      const reference = waterColor(Math.max(0, center[1]) + 80);
      sprite.tint = toHex([
        Math.min(1, fog[0] / reference[0]) * nt[0],
        Math.min(1, fog[1] / reference[1]) * nt[1],
        Math.min(1, fog[2] / reference[2]) * nt[2],
      ]);
      sprite.alpha = coverage * opacity;
      // Its feathered edges do not count (worldArt fades a fifth of each side, and a twelfth above and below).
      const w = sprite.width, h = sprite.height, left = sprite.x - w * 0.5, high = sprite.y - h * sprite.anchor.y;
      const across = Math.min(cssW, left + w * 0.87) - Math.max(0, left + w * 0.13);
      const down = Math.min(cssH, high + h * 0.95) - Math.max(top, high + h * 0.05);
      if (across > 0 && down > 0) {
        const share = coverage * (across / cssW) * Math.min(1, down / Math.max(1, cssH - top));
        if (placement.row) rowFilled += share;
        this.filled = Math.max(this.filled, share, Math.min(1, rowFilled));
      }
    }
    for (const z of this.zones) {
      const near = camCX > z.x0 - 1800 && camCX < z.x1 + 1800;
      z.c.visible = near;
      if (!near) continue;
      z.c.scale.set(zoom);
      z.c.position.set(cssW / 2 - ox * zoom, cssH / 2 - oy * zoom);
      const k = z.strength;
      // Darker than the water at this depth, so they read as shapes in the murk, but never solid.
      const c: [number, number, number] = [
        fog[0] * (1 - k * 0.8) * nt[0],
        fog[1] * (1 - k * 0.72) * nt[1],
        fog[2] * (1 - k * 0.55) * nt[2],
      ];
      const g = z.c.children[0] as Graphics;
      g.tint = toHex(c);
      if (z.plate) {
        const { sprite, placement } = z.plate;
        const edge = Math.min((camCX - placement.startX) / placement.fadeIn, (placement.endX - camCX) / placement.fadeOut);
        // Crossfade at both ends and allow wider zoom-out views before fading the painted plate.
        const coverage = smooth(edge) * smooth((2400 - cssW / zoom) / 520);
        if (coverage > paintedCover) paintedCover = coverage;
        sprite.visible = coverage > 0;
        // Keep the pale, rusted hull behind the solid wrecks on the playable plane.
        sprite.alpha = coverage * (placement === shelfPlacement ? 0.52 : 0.85);
        sprite.tint = toHex([
          Math.min(1, fog[0] / placement.referenceFog[0]) * nt[0],
          Math.min(1, fog[1] / placement.referenceFog[1]) * nt[1],
          Math.min(1, fog[2] / placement.referenceFog[2]) * nt[2],
        ]);
        g.visible = coverage < 1;
        g.alpha = 0.62 * (1 - coverage);
      } else {
        g.alpha = 0.62;
      }
    }
    if (this.midFishLayer) {
      const fox = camCX * 0.42;
      const foy = REF_DEPTH + (camCY - REF_DEPTH) * 0.42;
      this.midFishLayer.scale.set(zoom);
      this.midFishLayer.position.set(cssW / 2 - fox * zoom, cssH / 2 - foy * zoom);
      const fc = toHex([fog[0] * 0.52 * nt[0], fog[1] * 0.60 * nt[1], fog[2] * 0.68 * nt[2]]);
      for (const s of this.midSchools) {
        const x = s.baseX + Math.sin(time * (s.speed / s.span) + s.phase) * s.span * s.dir;
        const y = s.baseY + Math.sin(time * 0.45 + s.phase * 1.7) * 14;
        const vis = Math.abs(x - fox) < (cssW / zoom) * 0.85 && Math.abs(y - foy) < (cssH / zoom) * 0.85;
        s.g.visible = vis;
        if (!vis) continue;
        s.g.position.set(x, y);
        s.g.tint = fc;
      }
    }
    return paintedCover;
  }
}
