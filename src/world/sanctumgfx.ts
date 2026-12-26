import { Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import { materialFill, type WorldArt } from '../art/worldArt';
import { getPropArt } from '../art/propArt';
import { getDoorArt, getHeartArt, getScrapArt, type DoorArt } from '../art/machineArt';
import { softGlowSprite } from '../fx/softGlow';
import { mulberry32, WORLD_SEED } from '../rng';
import { ellBottom, ellTop, groundY, SANCTUM, sanctumShapes, shapesField } from './terrain';
import { dab, traceField, type PointLight } from './scenery';
import { drawNacreVault } from './nacreVault';

/**
 * Milestone 11: the art of the sanctum, under the trench floor. Awe, not
 * fear: the Choir's colours (cyan, violet, magenta, used nowhere else in the
 * game) take over from the trench's warm pinpricks.
 *
 *  - The door: a raised disc of pale stone set into the floor's far east end,
 *    cut with rings of grooves that leak a faint light (easy to spot from the
 *    floor). Sung open, its petals slide back into the rock.
 *  - The caverns: the shaft, the antechamber, the great hall and the deep
 *    pool, lined with nacre-pale stone and glowing veins and crystals.
 *  - The song-locks: tall lenses of light across the narrows.
 *  - The great hall's ring-and-ribbon forms, and slow Choir motes drifting
 *    through the water like ribbons of light.
 *  - The heart: a shell of pale stone on the pool's floor with a glowing arch.
 *  - The Choir gates (after contact): a ring of light in the antechamber and
 *    its twin on the Kestrel shelf.
 *
 * Owned by Scenery, which adds these layers to its own and forwards update().
 */

const CYAN = 0x5ff0ff;
const VIOLET = 0xa27cff;
const MAGENTA = 0xff5ad8;
const CHOIR = [CYAN, VIOLET, MAGENTA];
/** From one colour to another. */
const mix = (a: number, b: number, t: number): number => {
  let c = 0;
  for (const s of [16, 8, 0]) c |= Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t) << s;
  return c;
};
/** The door's pearl is toned down so the light in its grooves, not the stone, is what shines. */
const DOOR_STONE = 0x767d8c;
/** The heart stands in the brightest Choir light of all. */
const HEART_STONE = 0x565c72;
/** The painted heart: its width, how far its middle lies from its doorway's, and the doorway's own size. */
const HEART = { wide: 340, dx: 0, door: [61, 100] };
/** How long the stone petals take to draw back, in seconds. */
const PART_SECONDS = 2.6;
const NACRE = 0xb8c0d8;

/** Sub-texture frames in the 1024×1024 desktop (512×512 mobile) Sanctum exterior overgrowth atlas (P12w). */
const OVERGROWTH_RECTS = {
  surround: { x: 8, y: 40, w: 624, h: 304 },
  tubewormTall: { x: 719, y: 8, w: 225, h: 496 },
  kerb: { x: 8, y: 441, w: 304, h: 206 },
  sponge: { x: 328, y: 425, w: 304, h: 238 },
  seafan: { x: 8, y: 713, w: 304, h: 301 },
  shaftGrowth: { x: 430, y: 712, w: 100, h: 304 },
  tubewormLow: { x: 648, y: 658, w: 368, h: 220 },
} as const;
type OvergrowthKey = keyof typeof OVERGROWTH_RECTS;

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  c: number;
  trail: number[];
}

export class SanctumScenery {
  readonly view = new Container();
  readonly emissive = new Container();
  readonly glow = new Container();
  readonly lights: PointLight[] = [];
  readonly scanPoints = {
    sdoor: [] as { x: number; y: number }[],
    shall: [] as { x: number; y: number }[],
    slock: [] as { x: number; y: number }[],
    sheart: [] as { x: number; y: number }[],
  };
  private slices: { obj: Container; x0: number; x1: number; y0: number; y1: number }[] = [];
  private doorShut = new Container();
  private doorOpen = new Container();
  private doorGlow = new Container();
  /** P59: the painted door's two halves, which slide apart under its rim, and the light in its grooves. */
  private petals: { left: Sprite; right: Sprite; rim: Graphics; light: Sprite; half: number } | null = null;
  /** How far the petals have drawn back, 0 shut to 1 open. */
  private parted = 0;
  private doorIsOpen = false;
  /** How strongly the grooves ring with the song being sung over the door. */
  private ringing = 0;
  private locks: { lens: Container; halo: Container; light: PointLight; open: boolean; ripples?: [Sprite, Sprite] }[] = [];
  private pulses: { g: Container; phase: number; base: number }[] = [];
  private motes: Mote[] = [];
  private moteG = new Graphics();
  private ringsG = new Graphics();
  private gates: { core: Graphics; halo: Container; light: PointLight; x: number; y: number; veil?: Sprite[] }[] = [];
  private gateOn = false;
  private doorLight: PointLight;
  private exteriorBack = new Container({ label: 'sanctumExteriorBack' });
  private exteriorPaintedBack = new Container({ label: 'sanctumExteriorPaintedBack' });
  private exteriorFallback = new Container({ label: 'sanctumExteriorFallback' });
  private exteriorFront = new Container({ label: 'sanctumExteriorFront' });
  private exteriorSubTextures: Texture[] = [];
  private rand: () => number;
  /** P61: the light in the heart's grooves. */
  private heartLight: Sprite | null = null;

  constructor(detail: number, art?: WorldArt, livingBases = false) {
    this.rand = mulberry32(WORLD_SEED ^ 0x5a17c);
    const R = (a: number, b: number) => a + this.rand() * (b - a);
    const shapes = sanctumShapes() as Parameters<typeof shapesField>[0];
    const gy = (x: number) => groundY(x);
    const field = (x: number, y: number) => Math.max(shapesField(shapes, x, y), gy(x) + 2 - y);

    // ---- The caverns' open water, chunk by chunk, lined with pale stone ----
    const nacreStone = art?.materials.nacre;
    const gems = nacreStone && getScrapArt();
    // The painted rooms have a slightly rough edge, by less than a diver could notice against the smooth one he swims along.
    const crag = (x: number, y: number) => 2.4 * Math.sin(x * 0.071 + 2 * Math.sin(y * 0.043)) + 2 * Math.sin(y * 0.093 + 1.6 * Math.sin(x * 0.037)) + 1.2 * Math.sin((x + y) * 0.17);
    const shown = gems ? (x: number, y: number) => Math.max(shapesField(shapes, x, y) + crag(x, y), gy(x) + 2 - y) : field;
    /** The painted edge worked out once on traceField's own grid, for all the rings traced round it. */
    const sampled = (x0: number, x1: number, S: number) => {
      const nx = Math.ceil((x1 - x0) / S) + 1, ny = Math.ceil(2200 / S) + 1;
      const F = new Float32Array(nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[j * nx + i] = shown(x0 + i * S, 7300 + j * S);
      return (x: number, y: number) => F[Math.round((y - 7300) / S) * nx + Math.round((x - x0) / S)];
    };
    /** The drawn streaks, made for the random numbers they use up and thrown away. */
    const spare = new Graphics();
    const X0 = 29000;
    const X1 = 32500;
    const CH = 700;
    for (let x0 = X0; x0 < X1; x0 += CH) {
      const x1 = x0 + CH;
      const g = new Graphics();
      const fine = gems ? sampled(x0, x1, 6) : shown;
      // A pale rim of stone round the water, then the water itself (deep indigo, fading darker in the middle).
      if (gems) {
        // Mother of pearl, brightest at the water and sinking away into the dark rock behind it. Rings, so nothing is painted under the open water.
        const coarse = sampled(x0, x1, 8);
        for (const [level, alpha] of [[46, 0.13], [38, 0.15], [30, 0.18], [23, 0.24], [16, 0.34], [10, 0.45], [5, 0.5]])
          traceField(g, (x, y) => { const f = coarse(x, y); return Math.max(f - level, -6 - f); }, x0, x1, 7300, 9500, 8, materialFill(nacreStone, 0x6a6e8a, alpha, 620, 400));
        // A soft pale lip along the water, so the way through can be made out without the lamp.
        for (const [level, alpha] of [[15, 0.16], [10, 0.22], [5, 0.3]])
          traceField(g, (x, y) => { const f = fine(x, y); return Math.max(f - level, -6 - f); }, x0, x1, 7300, 9500, 6, 0x7a7ea0, alpha);
      } else {
        traceField(g, (x, y) => field(x, y) - 14, x0, x1, 7300, 9500, 6, 0x6a6e8a, 0.85);
        traceField(g, (x, y) => field(x, y) - 6, x0, x1, 7300, 9500, 6, 0x2e3050, 1);
      }
      traceField(g, fine, x0, x1, 7300, 9500, 6, 0x0f0e24, 1);
      traceField(g, (x, y) => field(x, y) + 60, x0, x1, 7300, 9500, 10, 0x0a0a1c, 0.6);
      const nacre = art?.materials.nacre;
      const relief = art?.plates.sanctum;
      if (nacre) traceField(g, (x, y) => field(x, y) + 2, x0, x1, 7300, 9500, 10,
        materialFill(nacre, 0x0f0e24, 0.53, 1700, 1090));
      if (relief) traceField(g, (x, y) => field(x, y) + 5, x0, x1, 7300, 9500, 10,
        materialFill(relief, 0x0f0e24, 0.46, 2650, 1360, 29440, 7520));
      const h = SANCTUM.hall;
      if (art?.hall && x1 > h.x - h.rx && x0 < h.x + h.rx) {
        // Keep the feathered painting inside the hall and clear of solid terrain.
        traceField(g, (x, y) => Math.max(field(x, y) + 6, Math.abs(x - h.x) - h.rx + 5, Math.abs(y - h.y) - h.ry + 5),
          x0, x1, h.y - h.ry - 10, h.y + h.ry + 10, 6,
          materialFill(art.hall, 0x0f0e24, 0.78, 2 * h.rx, 2 * h.ry, h.x - h.rx, h.y - h.ry));
      }
      const p = SANCTUM.pool;
      if (art?.pool && x1 > p.x - p.rx && x0 < p.x + p.rx) {
        // Keep the feathered painting inside the deep pool and clear of solid terrain.
        traceField(g, (x, y) => Math.max(field(x, y) + 6, Math.abs(x - p.x) - p.rx + 5, Math.abs(y - p.y) - p.ry + 5),
          x0, x1, p.y - p.ry - 10, p.y + p.ry + 10, 6,
          materialFill(art.pool, 0x0f0e24, 0.78, 2 * p.rx, 2 * p.ry, p.x - p.rx, p.y - p.ry));
      }
      // Nacre streaks on the stone close to the water.
      const n = Math.round(260 * detail);
      for (let i = 0; i < n; i++) {
        const x = R(x0, x1);
        const y = R(7400, 9450);
        const f = field(x, y);
        if (f < 0 || f > 40) continue;
        dab(gems ? spare : g, x, y, R(6, 18), R(3, 8), this.rand() < 0.5 ? NACRE : 0x8a8eb0, R(0.15, 0.35));
      }
      this.view.addChild(g);
      this.slices.push({ obj: g, x0: x0 - 100, x1: x1 + 100, y0: 7200, y1: 9600 });
      // Glowing veins and crystals in the walls (unlit, slowly pulsing).
      const e = new Graphics();
      const lit = new Container();
      for (let i = 0; i < n * 0.6; i++) {
        let x = R(x0, x1);
        let y = R(7400, 9450);
        const f = field(x, y);
        if (f < 2 || f > 26) continue;
        const c = CHOIR[Math.floor(this.rand() * 3)];
        if (gems) {
          // Out of the wall, towards the open water: the way the field falls.
          const dx = field(x - 4, y) - field(x + 4, y), dy = field(x, y - 4) - field(x, y + 4), away = Math.hypot(dx, dy);
          if (away > 1 && gy(x) + 60 < y && SANCTUM.locks.every((l) => Math.abs(x - l.x) > 60 || Math.abs(y - l.y) > l.r + 50)) {
            const sp = new Sprite({ texture: [gems.crystal_1, gems.crystal_2, gems.crystal_3][i % 3], tint: mix(c, 0x20204a, 0.48) });
            sp.anchor.set(0.5, 0.94);
            sp.scale.set((15 + ((i * 5) % 14)) / sp.texture.width);
            sp.position.set(x + (dx / away) * (f - 3), y + (dy / away) * (f - 3));
            sp.rotation = Math.atan2(dx, -dy) + ((i % 5) - 2) * 0.12;
            lit.addChild(sp);
          }
        }
        if (this.rand() < 0.45) {
          // A short branching vein.
          e.moveTo(x, y);
          for (let k = 0; k < 4; k++) {
            x += R(-14, 14);
            y += R(-14, 14);
            e.lineTo(x, y);
          }
          e.stroke({ color: c, width: R(0.8, 1.8), alpha: 0.75 });
        } else {
          // A crystal: a thin bright lozenge.
          const a = R(0, Math.PI);
          const l = R(4, 11);
          e.poly([x + Math.cos(a) * l, y + Math.sin(a) * l, x - Math.sin(a) * 2, y + Math.cos(a) * 2, x - Math.cos(a) * l, y - Math.sin(a) * l, x + Math.sin(a) * 2, y - Math.cos(a) * 2]).fill({ color: c, alpha: 0.85 });
        }
      }
      const veins = gems ? lit : e;
      if (gems) e.destroy();
      this.emissive.addChild(veins);
      this.pulses.push({ g: veins, phase: x0 * 0.001, base: 0.75 });
      this.slices.push({ obj: veins, x0: x0 - 100, x1: x1 + 100, y0: 7200, y1: 9600 });
    }
    spare.destroy();

    const sponges = art?.life[6];
    if (sponges) {
      for (const [room, offset] of [[SANCTUM.ante, 0.60], [SANCTUM.hall, -0.64], [SANCTUM.hall, 0.66], [SANCTUM.pool, -0.57]] as const) {
        const x = room.x + room.rx * offset;
        const y = ellBottom(room, x);
        const colony = new Sprite({ texture: sponges, alpha: 0.65, label: 'paintedNacreColony' });
        colony.anchor.set(0.5, 0.9);
        colony.position.set(x, y);
        colony.width = colony.height = 110;
        this.view.addChild(colony);
        this.slices.push({ obj: colony, x0: x - 140, x1: x + 140, y0: y - 140, y1: y + 40 });
      }
    }

    // ---- P12w: Overgrown carved stone surround, trench approach & upper-shaft dressing ----
    this.buildExteriorFallback();
    this.exteriorBack.addChild(this.exteriorFallback, this.exteriorPaintedBack);
    this.exteriorPaintedBack.renderable = false;
    this.exteriorFront.renderable = false;
    this.view.addChild(this.exteriorBack);
    this.slices.push({ obj: this.exteriorBack, x0: 31620, x1: 32720, y0: 6680, y1: 7660 });

    // ---- The door in the floor ----
    {
      const d = SANCTUM.door;
      const x = d.x;
      const y = d.y;
      const s = new Graphics();
      const painted = getDoorArt();
      // A raised disc of pale stone, seen edge-on: a low dome with grooves.
      s.ellipse(x, y + 6, d.r + 10, 22).fill({ color: 0x55586c });
      s.ellipse(x, y - 4, d.r, 26).fill({ color: 0x9a9eb4 });
      s.ellipse(x, y - 8, d.r - 10, 18).fill({ color: 0xb4b8cc });
      for (const k of [0.82, 0.6, 0.38]) s.ellipse(x, y - 8, (d.r - 10) * k, 18 * k).stroke({ color: 0x5a5e78, width: 1.4 });
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        s.moveTo(x + Math.cos(ang) * (d.r - 10) * 0.38, y - 8 + Math.sin(ang) * 18 * 0.38).lineTo(x + Math.cos(ang) * (d.r - 10), y - 8 + Math.sin(ang) * 18).stroke({ color: 0x5a5e78, width: 1 });
      }
      // The grooves leak light: a beacon you can see from across the floor.
      const dg = new Graphics();
      for (const k of [0.82, 0.6, 0.38]) dg.ellipse(x, y - 8, (d.r - 10) * k, 18 * k).stroke({ color: CYAN, width: 1.2, alpha: 0.8 });
      dg.circle(x, y - 8, 4).fill({ color: 0xe8fbff });
      const halo = new Graphics().ellipse(x, y - 14, d.r * 1.3, 40).fill({ color: CYAN, alpha: 0.4 });
      this.glow.addChild(halo);
      this.pulses.push({ g: halo, phase: 0.3, base: painted ? 0.3 : 0.8 });
      // Open: the petals drawn back into the rock, the shaft's rim lit.
      const o = new Graphics();
      for (const sx of [-1, 1]) o.poly([x + sx * (d.r - 4), y - 2, x + sx * (d.r + 24), y - 10, x + sx * (d.r + 30), y + 6, x + sx * (d.r - 4), y + 10]).fill({ color: 0x9a9eb4 });
      o.ellipse(x, y + 4, d.r - 6, 10).fill({ color: 0x0f0e24 });
      if (painted) {
        for (const g of [s, o, dg]) g.destroy();
        this.hangPaintedDoor(painted);
        this.view.addChild(this.doorOpen, this.doorShut, this.exteriorFront);
      } else {
        this.doorShut.addChild(s);
        this.doorOpen.addChild(o);
        this.doorGlow.addChild(dg);
        this.view.addChild(this.doorShut, this.doorOpen, this.exteriorFront);
      }
      this.slices.push({ obj: this.exteriorFront, x0: 32080, x1: 32640, y0: 7160, y1: 7500 });
      this.emissive.addChild(this.doorGlow);
      this.doorLight = { x, y: y - 40, radius: 420, intensity: 0.7, color: [0.4, 0.9, 1] };
      this.lights.push(this.doorLight);
      this.scanPoints.sdoor.push({ x, y: y - 30 });
    }

    // ---- The song-locks: tall lenses of light across the narrows ----
    const lockRing = getDoorArt()?.lock;
    const heartArt = getHeartArt();
    for (const l of SANCTUM.locks) {
      const frame = new Graphics();
      // A ring of pale stone set into the rock round each lock.
      frame.ellipse(l.x, l.y, 30, l.r + 14).stroke({ color: 0x9a9eb4, width: 8 });
      frame.ellipse(l.x, l.y, 30, l.r + 14).stroke({ color: 0x5a5e78, width: 1.4 });
      if (lockRing) {
        frame.destroy();
        const ring = new Sprite(lockRing);
        ring.anchor.set(0.5);
        ring.position.set(l.x, l.y);
        ring.width = 84;
        ring.height = 2 * (l.r + 24);
        ring.tint = DOOR_STONE;
        this.view.addChild(ring);
      } else this.view.addChild(frame);
      const lens = new Container();
      let halo: Container;
      let ripples: [Sprite, Sprite] | undefined;
      if (heartArt) {
        // The painted veil twice, once turned about: they fade in and out of each other, so it ripples.
        const veil = (way: number): Sprite => {
          const sp = new Sprite(heartArt.lens);
          sp.anchor.set(0.5);
          sp.position.set(l.x, l.y);
          sp.scale.set((62 / sp.texture.width) * way, ((2 * l.r + 26) / sp.texture.height) * way);
          return sp;
        };
        ripples = [veil(1), veil(-1)];
        lens.addChild(...ripples);
        halo = softGlowSprite(VIOLET, 0.6, 120, l.r + 90, l.x, l.y);
      } else {
        const g = new Graphics();
        g.ellipse(l.x, l.y, 18, l.r).fill({ color: VIOLET, alpha: 0.55 });
        g.ellipse(l.x, l.y, 8, l.r * 0.9).fill({ color: 0xe8dcff, alpha: 0.7 });
        for (let k = -3; k <= 3; k++) g.ellipse(l.x, l.y + (k * l.r) / 4, 14, 3).fill({ color: MAGENTA, alpha: 0.5 });
        lens.addChild(g);
        halo = new Graphics().ellipse(l.x, l.y, 60, l.r + 30).fill({ color: VIOLET, alpha: 0.5 });
      }
      this.emissive.addChild(lens);
      this.glow.addChild(halo);
      const light: PointLight = { x: l.x, y: l.y, radius: 520, intensity: 0.9, color: [0.65, 0.5, 1] };
      this.lights.push(light);
      this.locks.push({ lens, halo, light, open: false, ripples });
      this.scanPoints.slock.push({ x: l.x, y: l.y });
    }

    // ---- The great hall: rings and ribbons of pale stone, lit from within ----
    {
      const g = art?.hall ? undefined : new Graphics();
      const e = art?.hall ? undefined : new Graphics();
      const h = SANCTUM.hall;
      if (livingBases && g) {
        for (const [offset, width, height, lean] of [[-470, 300, 392, 0.06], [20, 614, 702, -0.03], [465, 275, 434, -0.06]]) {
          const x = h.x + offset;
          const floor = ellBottom(h, x) + 6;
          drawNacreVault(g, x, floor, width, height, lean);
          drawNacreVault(g, x + width * 0.04, floor, width * 0.82, height * 0.89, lean);
        }
      }
      const rings = [
        { x: h.x - 420, y: h.y - 20, r: 150, t: 0.35 },
        { x: h.x - 20, y: h.y - 110, r: 230, t: 0.25 },
        { x: h.x + 380, y: h.y + 60, r: 130, t: 0.4 },
      ];
      for (const [i, r] of rings.entries()) {
        if (g && e) {
          // Seen a little from the side: tall ellipses, thick pale stone with a lit inner line.
          g.ellipse(r.x, r.y, r.r * r.t, r.r).stroke({ color: 0x8a8eaa, width: livingBases ? 9 : 16 });
          g.ellipse(r.x, r.y, r.r * r.t, r.r).stroke({ color: 0xc8cce0, width: livingBases ? 2 : 4, alpha: 0.6 });
          e.ellipse(r.x, r.y, r.r * r.t - 6, r.r - 6).stroke({ color: CHOIR[i], width: 1.6, alpha: livingBases ? 0.58 : 0.9 });
          // A stem down to the hall's floor.
          const fy = ellBottom(h, r.x);
          g.moveTo(r.x, r.y + r.r).lineTo(r.x - 6, fy).lineTo(r.x + 6, fy).closePath().fill({ color: 0x6a6e8a });
        }
        const light: PointLight = { x: r.x, y: r.y, radius: 700, intensity: livingBases ? 0.56 : 0.75, color: i === 0 ? [0.4, 0.9, 1] : i === 1 ? [0.65, 0.5, 1] : [1, 0.4, 0.85] };
        this.lights.push(light);
      }
      // Ribbons: long sinuous bands of stone hanging from the roof.
      for (let k = 0; k < 6; k++) {
        const x = h.x - h.rx * 0.8 + (k / 5) * h.rx * 1.6 + R(-40, 40);
        const top = ellTop(h, x) - 4;
        const len = R(140, 300);
        const sway = R(-60, 60);
        // Preserve the seeded sequence for later scenery.
        if (!g || !e) continue;
        const pts: number[] = [];
        for (let t = 0; t <= 1.0001; t += 0.1) pts.push(x + Math.sin(t * 3.4 + k) * 16 + sway * t * t, top + len * t);
        for (let t = 1; t >= -0.0001; t -= 0.1) pts.push(x + Math.sin(t * 3.4 + k) * 16 + sway * t * t + 10 * (1 - t) + 3, top + len * t);
        g.poly(pts).fill({ color: 0x7a7e9c });
        e.moveTo(pts[0] + 5, pts[1]);
        for (let i = 2; i < pts.length / 2; i += 2) e.lineTo(pts[i] + 5, pts[i + 1]);
        e.stroke({ color: CHOIR[k % 3], width: 1, alpha: 0.7 });
      }
      if (g && e) {
        this.view.addChild(g);
        this.emissive.addChild(e);
        this.pulses.push({ g: e, phase: 1.1, base: 0.85 });
      }
      this.scanPoints.shall.push({ x: h.x, y: h.y }, { x: h.x - 500, y: h.y + 150 });
    }

    // ---- The heart: a shell of pale stone on the pool's floor, with a glowing arch ----
    {
      const p = SANCTUM.pool;
      const g = new Graphics();
      const e = new Graphics();
      const hx = SANCTUM.heart.x;
      const fy = SANCTUM.heart.y + 10;
      // The shell: a spiral dome rising off the pool floor.
      if (heartArt) {
        const shell = (tex: Texture, tint: number): Sprite => {
          const sp = new Sprite({ texture: tex, tint });
          sp.anchor.set(0.5, 1);
          sp.scale.set(HEART.wide / tex.width);
          sp.position.set(hx + HEART.dx, fy + 10);
          return sp;
        };
        this.view.addChild(shell(heartArt.heart, HEART_STONE));
        this.heartLight = shell(heartArt.heart_light, CYAN);
        this.emissive.addChild(this.heartLight);
        // Violet light deep inside the doorway.
        const [dw, dh] = HEART.door;
        this.emissive.addChild(softGlowSprite(VIOLET, 0.75, dw * 0.9, dh * 0.75, hx, fy - dh * 0.42), softGlowSprite(0xdccfff, 0.6, dw * 0.45, dh * 0.45, hx, fy - dh * 0.42));
      } else if (livingBases) {
        drawNacreVault(g, hx + 8, fy, 438, 249, 0.085);
        drawNacreVault(g, hx - 6, fy, 340, 208, 0.04);
        drawNacreVault(g, hx, fy, 240, 169);
        drawNacreVault(g, hx, fy, 139, 127);
      } else {
        g.moveTo(hx - 230, fy).quadraticCurveTo(hx - 220, fy - 250, hx, fy - 260).quadraticCurveTo(hx + 210, fy - 240, hx + 240, fy).closePath().fill({ color: 0x8a8eaa });
        for (let k = 1; k < 6; k++) g.moveTo(hx - 230 + k * 12, fy).quadraticCurveTo(hx - 200 + k * 30, fy - 250 + k * 30, hx + k * 30, fy - 260 + k * 40).stroke({ color: 0xc8cce0, width: 2, alpha: 0.5 });
      }
      // The arch, glowing.
      if (!heartArt) g.moveTo(hx - 48, fy).lineTo(hx - 48, fy - 80).quadraticCurveTo(hx, fy - 130, hx + 48, fy - 80).lineTo(hx + 48, fy).closePath().fill({ color: 0x14102c });
      if (!heartArt) e.moveTo(hx - 48, fy).lineTo(hx - 48, fy - 80).quadraticCurveTo(hx, fy - 130, hx + 48, fy - 80).lineTo(hx + 48, fy).stroke({ color: CYAN, width: 2.4 });
      if (!heartArt) e.moveTo(hx - 34, fy).lineTo(hx - 34, fy - 76).quadraticCurveTo(hx, fy - 112, hx + 34, fy - 76).lineTo(hx + 34, fy).closePath().fill({ color: VIOLET, alpha: 0.35 });
      const halo = heartArt ? softGlowSprite(VIOLET, 0.5, 330, 260, hx, fy - 90) : new Graphics().ellipse(hx, fy - 70, 120, 110).fill({ color: VIOLET, alpha: 0.5 });
      this.view.addChild(g);
      this.emissive.addChild(e);
      this.glow.addChild(halo);
      this.pulses.push({ g: halo, phase: 2.2, base: heartArt ? 0.3 : 0.8 });
      this.lights.push({ x: hx, y: fy - 90, radius: 800, intensity: 1.0, color: [0.65, 0.55, 1] });
      this.lights.push({ x: p.x + 280, y: p.y - 40, radius: 700, intensity: 0.6, color: [0.4, 0.9, 1] });
      this.scanPoints.sheart.push({ x: hx, y: fy - 120 });
    }
    // The antechamber's own soft light.
    this.lights.push({ x: SANCTUM.ante.x - 120, y: SANCTUM.ante.y, radius: 600, intensity: 0.6, color: [0.45, 0.85, 1] });

    // ---- The Choir gates (shown after contact) ----
    const portalTex = getPropArt().base.portal;
    for (const at of [SANCTUM.gate, SANCTUM.homeGate]) {
      const home = at === SANCTUM.homeGate;
      const x = at.x;
      const y = home ? at.y - 108 : at.y;
      const frame = new Container();
      if (portalTex) {
        const spr = new Sprite(portalTex);
        spr.anchor.set(0.5, 0.98);
        const sc = 236 / Math.max(1, portalTex.height);
        spr.scale.set(sc);
        // Sit the stone pedestal firmly on the ocean floor (embedded slightly so sloped seabed shows no gap).
        spr.position.set(x, home ? at.y + 12 : at.y + 122);
        frame.addChild(spr);
      } else {
        const fg = new Graphics();
        fg.ellipse(x, y, 46, 100).stroke({ color: 0x9a9eb4, width: 10 });
        fg.ellipse(x, y, 46, 100).stroke({ color: 0x5a5e78, width: 1.4 });
        if (home) fg.moveTo(x - 20, y + 98).lineTo(x - 30, at.y + 4).lineTo(x + 30, at.y + 4).lineTo(x + 20, y + 98).closePath().fill({ color: 0x6a6e8a });
        frame.addChild(fg);
      }
      frame.visible = false;
      this.view.addChild(frame);
      const core = new Graphics();
      const halo = heartArt ? softGlowSprite(CYAN, 0.5, 190, 260, x, y) : new Graphics().ellipse(x, y, 90, 150).fill({ color: CYAN, alpha: 0.5 });
      this.emissive.addChild(core);
      this.glow.addChild(halo);
      const light: PointLight = { x, y, radius: 600, intensity: 0, color: [0.5, 0.8, 1] };
      this.lights.push(light);
      const mid = home && portalTex ? at.y - 114 : y;
      // P63: the song-locks' veil of light, in cyan, stands in the ring.
      const veil = heartArt && portalTex ? [1, -1].map((way) => {
        const sp = new Sprite({ texture: heartArt.lens, tint: 0x86f0ff });
        sp.anchor.set(0.5);
        sp.position.set(x, mid);
        sp.scale.set((74 / sp.texture.width) * way, (182 / sp.texture.height) * way);
        return core.addChild(sp);
      }) : undefined;
      this.gates.push({ core, halo, light, x, y: mid, veil });
      (core as Graphics & { frame?: Container }).frame = frame;
    }

    // ---- Choir motes: slow ribbons of light drifting in the hall and the pool ----
    for (let i = 0; i < Math.round(16 * Math.max(0.5, detail)); i++) {
      const inPool = i % 3 === 2;
      const e = inPool ? SANCTUM.pool : SANCTUM.hall;
      const x = e.x + R(-e.rx * 0.7, e.rx * 0.7);
      const y = e.y + R(-e.ry * 0.6, e.ry * 0.6);
      this.motes.push({ x, y, vx: R(-30, 30), vy: R(-14, 14), phase: R(0, 6), c: CHOIR[i % 3], trail: [] });
    }
    this.emissive.addChild(this.moteG, this.ringsG);
    this.setDoor(false);
    this.setLocks([false, false]);
    this.setGates(false);
  }

  /** The painted door: the open one lies underneath, and the shut one, in two halves, on top of it. */
  private hangPaintedDoor(art: DoorArt): void {
    const { x, y, r } = SANCTUM.door;
    const wide = 2 * r + 38;
    const tall = 80;
    const cy = y - 2;
    const lay = (tex: Texture): Sprite => {
      const sp = new Sprite(tex);
      sp.anchor.set(0.5);
      sp.position.set(x, cy);
      sp.width = wide;
      sp.height = tall;
      return sp;
    };
    const well = lay(art.door_open);
    well.tint = DOOR_STONE;
    this.doorOpen.addChild(well);
    const f = art.door_shut.frame;
    const side = (right: boolean): Sprite => {
      const sp = new Sprite(new Texture({ source: art.door_shut.source, frame: new Rectangle(f.x + (right ? f.width / 2 : 0), f.y, f.width / 2, f.height) }));
      sp.anchor.set(right ? 0 : 1, 0.5);
      sp.position.set(x, cy);
      sp.width = wide / 2;
      sp.height = tall;
      sp.tint = DOOR_STONE;
      return sp;
    };
    // Inside the rim: the petals pass out of sight under it.
    const rim = new Graphics().ellipse(x, cy - tall * 0.05, wide * 0.465, tall * 0.415).fill(0xffffff);
    rim.visible = false;
    const light = lay(art.door_light);
    this.petals = { left: side(false), right: side(true), rim, light, half: wide / 2 };
    this.doorShut.addChild(this.petals.left, this.petals.right, rim);
    this.doorGlow.addChild(light);
  }

  /** The petals at `parted` of the way, sliding only while the door opens. */
  private layPetals(): void {
    const p = this.petals;
    if (!p) return;
    const t = this.parted;
    const moving = t > 0 && t < 1;
    // A moment's shudder, then a long smooth draw.
    const k = Math.max(0, (t - 0.12) / 0.88);
    const shift = k * k * (3 - 2 * k) * p.half;
    const shake = moving && t < 0.2 ? Math.sin(t * 260) * 0.8 : 0;
    p.left.x = SANCTUM.door.x - shift + shake;
    p.right.x = SANCTUM.door.x + shift + shake;
    p.rim.visible = moving;
    this.doorShut.mask = moving ? p.rim : null;
    this.doorShut.visible = t < 1;
    this.doorOpen.visible = t > 0;
    this.doorGlow.visible = t < 0.6;
  }

  setDoor(open: boolean): void {
    if (this.petals) {
      // Sung open in front of you, the petals draw back; on a loaded save they already have.
      if (!open) this.parted = 0;
      else if (!this.doorIsOpen) this.parted = this.ringing > 0.35 ? 0.001 : 1;
      this.doorIsOpen = open;
      this.layPetals();
      this.doorLight.intensity = open ? 0.35 : 0.7;
      return;
    }
    this.doorShut.visible = this.doorGlow.visible = !open;
    this.doorOpen.visible = open;
    this.doorLight.intensity = open ? 0.35 : 0.7;
  }

  /**
   * Swap the Sanctum exterior overgrown dressing between the lazy-loaded trench WebP atlas
   * and its procedural fallback (P12w). Destroys sub-texture wrappers cleanly on release.
   */
  setExteriorAtlas(atlas: Texture | null): void {
    for (const child of this.exteriorPaintedBack.removeChildren()) child.destroy();
    for (const child of this.exteriorFront.removeChildren()) child.destroy();
    for (const tex of this.exteriorSubTextures) tex.destroy(false);
    this.exteriorSubTextures = [];

    if (!atlas) {
      this.exteriorPaintedBack.renderable = false;
      this.exteriorFront.renderable = false;
      this.exteriorFallback.renderable = true;
      return;
    }

    const sc = atlas.source.width / 1024;
    const texMap = {} as Record<OvergrowthKey, Texture>;
    for (const key of Object.keys(OVERGROWTH_RECTS) as OvergrowthKey[]) {
      const r = OVERGROWTH_RECTS[key];
      const sub = new Texture({
        source: atlas.source,
        frame: new Rectangle(r.x * sc, r.y * sc, r.w * sc, r.h * sc),
      });
      texMap[key] = sub;
      this.exteriorSubTextures.push(sub);
    }

    const gy = (x: number) => groundY(x);
    const d = SANCTUM.door;
    const place = (
      layer: Container,
      key: OvergrowthKey,
      x: number,
      y: number,
      w: number,
      h: number,
      opts: { ax?: number; ay?: number; flipX?: boolean; rot?: number; alpha?: number; tint?: number } = {},
    ) => {
      const sp = new Sprite({ texture: texMap[key], label: `sanctumExt:${key}` });
      sp.anchor.set(opts.ax ?? 0.5, opts.ay ?? 0.92);
      sp.position.set(x, y);
      const r = OVERGROWTH_RECTS[key];
      const sx = (w / (r.w * sc)) * (opts.flipX ? -1 : 1);
      const sy = h / (r.h * sc);
      sp.scale.set(sx, sy);
      if (opts.rot) sp.rotation = opts.rot;
      if (opts.alpha !== undefined) sp.alpha = opts.alpha;
      if (opts.tint !== undefined) sp.tint = opts.tint;
      layer.addChild(sp);
    };

    const back = this.exteriorPaintedBack;
    const front = this.exteriorFront;

    // 1. Sparse pale growth inside the upper walls of SANCTUM.shaft ONLY (y ≈ 7405..7540).
    place(back, 'shaftGrowth', 32273, 7468, 38, 116, { ax: 0.30, ay: 0.5, rot: 0.13, alpha: 0.88 });
    place(back, 'shaftGrowth', 32414, 7446, 35, 106, { ax: 0.30, ay: 0.5, flipX: true, rot: 0.13, alpha: 0.86 });
    place(back, 'seafan', 32281, 7406, 30, 30, { ax: 0.5, ay: 0.9, rot: 1.15, alpha: 0.72 });
    place(back, 'sponge', 32404, 7528, 26, 20, { ax: 0.5, ay: 0.9, rot: -1.32, alpha: 0.74 });

    // 2. Ancient weathered carved stone surround collar framing SANCTUM.door & the shaft lip.
    // Open horseshoe front keeps the door disc and open shaft 100% clear and tappable.
    place(back, 'surround', d.x, d.y + 4, 290, 118, { ax: 0.5, ay: 0.62, rot: 0.055 });
    // Low weathered carved stone masonry kerbs half-buried on the sandy flanks.
    place(back, 'kerb', 32148, gy(32148) + 12, 74, 50, { ax: 0.5, ay: 0.88, rot: -0.02, alpha: 0.94 });
    place(back, 'kerb', 32540, gy(32540) + 11, 68, 46, { ax: 0.5, ay: 0.88, flipX: true, rot: 0.14, alpha: 0.92 });

    // 3. Hero tall bone-white tube-worm & brittle-star thickets framing both shoulders of the stone ring.
    place(back, 'tubewormTall', 32224, gy(32224) + 10, 82, 178, { ax: 0.5, ay: 0.94, rot: 0.08 });
    place(back, 'tubewormTall', 32496, gy(32496) + 10, 86, 188, { ax: 0.5, ay: 0.94, flipX: true, rot: -0.09 });
    place(back, 'tubewormTall', 32180, gy(32180) + 8, 56, 122, { ax: 0.5, ay: 0.94, rot: -0.05, alpha: 0.94 });
    place(back, 'tubewormTall', 32532, gy(32532) + 10, 62, 134, { ax: 0.5, ay: 0.94, flipX: true, rot: -0.14, alpha: 0.92 });

    // 4. Dense surround shoulder clusters (sponges, sea fans, low tube-worm thickets).
    place(back, 'seafan', 32248, gy(32248) + 6, 58, 58, { ax: 0.5, ay: 0.92, rot: 0.08 });
    place(back, 'seafan', 32458, gy(32458) + 8, 62, 62, { ax: 0.5, ay: 0.92, flipX: true, rot: -0.06 });
    place(back, 'tubewormLow', 32204, gy(32204) + 10, 92, 56, { ax: 0.5, ay: 0.90 });
    place(back, 'tubewormLow', 32512, gy(32512) + 12, 86, 52, { ax: 0.5, ay: 0.90, flipX: true, rot: 0.10 });
    place(back, 'sponge', 32166, gy(32166) + 8, 52, 41, { ax: 0.5, ay: 0.90 });

    // 5. Trench floor approach clusters (31700..32140), thinning naturally with distance from the door.
    // Medium density across open pale sandy approach east of Fulmar (31980..32140).
    place(back, 'tubewormLow', 32116, gy(32116) + 9, 80, 48, { ax: 0.5, ay: 0.90, flipX: true });
    place(back, 'sponge', 32086, gy(32086) + 8, 54, 42, { ax: 0.5, ay: 0.90, flipX: true });
    place(back, 'seafan', 32046, gy(32046) + 7, 56, 56, { ax: 0.5, ay: 0.92, rot: -0.06 });
    place(back, 'tubewormLow', 32004, gy(32004) + 9, 68, 41, { ax: 0.5, ay: 0.90, alpha: 0.94 });

    // Sparse thinning fringe beneath/beside Fulmar's east flank (31715..31970, well below hull & hatch).
    place(back, 'seafan', 31942, gy(31942) + 8, 46, 46, { ax: 0.5, ay: 0.92, flipX: true, alpha: 0.90 });
    place(back, 'tubewormLow', 31876, gy(31876) + 9, 58, 35, { ax: 0.5, ay: 0.90, alpha: 0.86 });
    place(back, 'sponge', 31814, gy(31814) + 7, 40, 31, { ax: 0.5, ay: 0.90, alpha: 0.84 });
    place(back, 'seafan', 31738, gy(31738) + 8, 38, 38, { ax: 0.5, ay: 0.92, alpha: 0.78 });

    // Pale growth at the foot of the east basalt wall only; none up the sheer face, where it read as floating.
    place(back, 'tubewormLow', 32566, gy(32566) + 6, 64, 38, { ax: 0.5, ay: 0.88, flipX: true, rot: -0.42, alpha: 0.88 });

    // 6. Subtle foreground outer-lip salmon sponge & tube-worm accents strictly outside door radius (|dx| >= 104).
    place(front, 'sponge', 32248, gy(32248) + 12, 66, 52, { ax: 0.5, ay: 0.90 });
    place(front, 'sponge', 32476, gy(32476) + 12, 70, 55, { ax: 0.5, ay: 0.90, flipX: true });
    place(front, 'tubewormLow', 32208, gy(32208) + 13, 64, 38, { ax: 0.5, ay: 0.90, alpha: 0.95 });
    place(front, 'seafan', 32524, gy(32524) + 11, 46, 46, { ax: 0.5, ay: 0.92, flipX: true, rot: 0.12 });

    this.exteriorFallback.renderable = false;
    this.exteriorPaintedBack.renderable = true;
    this.exteriorFront.renderable = true;
  }

  /** Procedural fallback (`?art=procedural`) for the overgrown stone surround & sparse shaft growth (no Choir colours). */
  private buildExteriorFallback(): void {
    const g = new Graphics({ label: 'sanctumExteriorFallbackGfx' });
    const d = SANCTUM.door;
    const gy = (x: number) => groundY(x);

    // Pale sandy approach sediment band on the floor around the door (strictly bone/ochre, no Choir colours).
    for (let x = 31900; x < 32550; x += 14) {
      if (x > 32288 && x < 32432) continue;
      const t = Math.exp(-(((x - d.x) / 290) ** 2));
      g.rect(x, gy(x) - 2, 15, 10 + t * 8).fill({ color: 0xbcae92, alpha: 0.18 + t * 0.42 });
    }

    // Carved stone horseshoe collar framing the floor door & shaft lip in flat 2.5D perspective.
    const horseshoe = (rx: number, ry: number, a0: number, a1: number) => {
      const steps = 28;
      for (let i = 0; i <= steps; i++) {
        const a = a0 + ((a1 - a0) * i) / steps;
        const px = d.x + Math.cos(a) * rx;
        const py = d.y - 2 + Math.sin(a) * ry;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      return g;
    };
    horseshoe(d.r + 36, 34, Math.PI * 0.78, Math.PI * 2.22).stroke({ color: 0x7b786c, width: 20, cap: 'round' });
    horseshoe(d.r + 36, 34, Math.PI * 0.82, Math.PI * 2.18).stroke({ color: 0xb6ad98, width: 9, alpha: 0.7, cap: 'round' });
    horseshoe(d.r + 24, 24, Math.PI * 0.86, Math.PI * 2.14).stroke({ color: 0x3b4042, width: 2 });

    // Flanking bone-white tube-worm clusters & salmon-pink sponge mounds, thinning with distance.
    const clusters: { x: number; h: number; sponge: boolean }[] = [
      { x: 31860, h: 30, sponge: false },
      { x: 32020, h: 42, sponge: true },
      { x: 32135, h: 56, sponge: false },
      { x: 32230, h: 118, sponge: true },
      { x: 32490, h: 124, sponge: true },
      { x: 32542, h: 64, sponge: false },
    ];
    for (const c of clusters) {
      const y = gy(c.x) + 4;
      for (let k = -2; k <= 2; k++) {
        const lean = k * (c.h * 0.14);
        g.moveTo(c.x + k * 5, y)
          .quadraticCurveTo(c.x + k * 7 + lean * 0.5, y - c.h * 0.55, c.x + k * 5 + lean, y - c.h * (0.7 + 0.12 * (2 - Math.abs(k))))
          .stroke({ color: 0xd8d0be, width: 3.2, cap: 'round' });
      }
      if (c.sponge) {
        g.ellipse(c.x + (c.x < d.x ? 16 : -16), y - 8, 18, 13).fill({ color: 0xb86d60 });
        g.ellipse(c.x + (c.x < d.x ? 14 : -14), y - 11, 11, 7).fill({ color: 0xd28a7b, alpha: 0.7 });
      }
    }

    // Sparse pale tendrils on the upper inside walls of SANCTUM.shaft only.
    for (const [wx, wy, dir] of [
      [32275, 7438, 1],
      [32270, 7488, 1],
      [32412, 7428, -1],
      [32406, 7496, -1],
    ] as const) {
      for (let k = 0; k < 3; k++) {
        g.moveTo(wx, wy + k * 7)
          .quadraticCurveTo(wx + dir * 14, wy + k * 7 - 5, wx + dir * 24, wy + k * 7 - 10)
          .stroke({ color: 0xd2cab8, width: 1.8, alpha: 0.75, cap: 'round' });
      }
    }

    this.exteriorFallback.addChild(g);
  }
  setLocks(open: boolean[]): void {
    this.locks.forEach((l, i) => {
      l.open = !!open[i];
      l.lens.visible = l.halo.visible = !l.open;
      l.light.intensity = l.open ? 0.35 : 0.9;
    });
  }
  setGates(on: boolean): void {
    this.gateOn = on;
    for (const g of this.gates) {
      g.core.visible = g.halo.visible = on;
      (g.core as Graphics & { frame?: Container }).frame!.visible = on;
      g.light.intensity = on ? 0.9 : 0;
    }
  }

  /** Rings of song spreading from a point (the resonator singing at a door); k 0..1 how far into the song. */
  song: { x: number; y: number; k: number } | null = null;

  private lastTime = -1;
  update(time: number, viewX0: number, viewX1: number, viewY0: number, viewY1: number): void {
    const dt = this.lastTime < 0 ? 0 : Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    for (const s of this.slices) s.obj.visible = s.x1 > viewX0 && s.x0 < viewX1 && s.y1 > viewY0 && s.y0 < viewY1;
    const near = viewX1 > 28900 && viewX0 < 32600 && viewY1 > 7200;
    for (const p of this.pulses) p.g.alpha = p.base * (0.75 + 0.25 * Math.sin(time * 0.9 + p.phase));
    if (this.petals) {
      const d = SANCTUM.door;
      const heard = this.song && Math.hypot(this.song.x - d.x, this.song.y - d.y) < 420 ? this.song.k : 0;
      this.ringing += (heard - this.ringing) * Math.min(1, dt * (heard > this.ringing ? 5 : 0.9));
      if (this.doorIsOpen && this.parted < 1) {
        this.parted = Math.min(1, this.parted + dt / PART_SECONDS);
        this.layPetals();
      }
      const ring = this.ringing;
      const light = this.petals.light;
      // The grooves breathe cyan, and climb into violet as they take up the song.
      light.tint = mix(CYAN, VIOLET, Math.min(0.75, ring) * (0.6 + 0.4 * Math.sin(time * 7)));
      light.alpha = Math.min(1, 0.8 + 0.15 * Math.sin(time * 1.3) + ring * 0.6) * (1 - Math.min(1, this.parted * 1.8));
      this.doorLight.intensity = (this.doorIsOpen ? 0.35 : 0.7) + ring * 0.8;
    }
    if (this.heartLight) this.heartLight.alpha = 0.42 + 0.2 * Math.sin(time * 0.8 + 1);
    for (const [i, l] of this.locks.entries()) {
      if (l.open) continue;
      const s = 0.8 + 0.2 * Math.sin(time * 2.1 + i);
      l.lens.alpha = s;
      l.halo.alpha = (l.ripples ? 0.42 : 0.6) * s;
      if (l.ripples) {
        const t = 0.5 + 0.5 * Math.sin(time * 0.9 + i * 2);
        l.ripples[0].alpha = 0.35 + 0.65 * t;
        l.ripples[1].alpha = 1 - 0.65 * t;
      }
    }
    // The gates: a slow swirl of light inside the ring.
    for (const g of this.gates) {
      if (!this.gateOn) continue;
      const c = g.core.clear();
      for (let k = 0; k < 3; k++) {
        const a = time * (0.8 + k * 0.3) + k * 2.1;
        if (!g.veil) c.ellipse(g.x, g.y, 34 - k * 8, 88 - k * 18).stroke({ color: CHOIR[k], width: 2, alpha: 0.8 });
        c.circle(g.x + Math.cos(a) * (30 - k * 8), g.y + Math.sin(a) * (80 - k * 18), 3).fill({ color: 0xf4fbff });
      }
      g.veil?.forEach((v, k) => (v.alpha = 0.2 + 0.16 * Math.sin(time * 0.9 + k * Math.PI)));
      g.halo.alpha = (0.6 + 0.2 * Math.sin(time * 1.4)) * (this.heartLight ? 0.5 : 1);
    }
    // Motes.
    const m = this.moteG.clear();
    if (near) {
      for (const mo of this.motes) {
        mo.phase += dt;
        mo.vx += Math.sin(mo.phase * 0.7) * 8 * dt;
        mo.vy += Math.cos(mo.phase * 0.9) * 6 * dt;
        mo.vx = Math.max(-40, Math.min(40, mo.vx));
        mo.vy = Math.max(-20, Math.min(20, mo.vy));
        const nx = mo.x + mo.vx * dt;
        const ny = mo.y + mo.vy * dt;
        const shapes = sanctumShapes() as Parameters<typeof shapesField>[0];
        if (shapesField(shapes, nx, ny) > -40) {
          mo.vx = -mo.vx;
          mo.vy = -mo.vy;
        } else {
          mo.x = nx;
          mo.y = ny;
        }
        mo.trail.push(mo.x, mo.y);
        if (mo.trail.length > 28) mo.trail.splice(0, 2);
        if (mo.x < viewX0 - 100 || mo.x > viewX1 + 100) continue;
        const t = mo.trail;
        // A ribbon: the trail, waving, thinning towards its tail.
        for (let k = 2; k < t.length; k += 2) {
          const f = k / t.length;
          const w = Math.sin(time * 3 + k * 0.4 + mo.phase) * 5 * f;
          m.moveTo(t[k - 2], t[k - 1] + w).lineTo(t[k], t[k + 1] + w).stroke({ color: mo.c, width: 0.6 + f * 2.4, alpha: 0.2 + f * 0.6 });
        }
        m.circle(mo.x, mo.y, 2.4).fill({ color: 0xf4fbff, alpha: 0.9 });
      }
    }
    // The resonator's song: rings spreading out.
    const r = this.ringsG.clear();
    if (this.song) {
      const { x, y, k } = this.song;
      for (let i = 0; i < 4; i++) {
        const f = (time * 0.9 + i / 4) % 1;
        r.circle(x, y, 20 + f * 260 * (0.4 + k * 0.6)).stroke({ color: CHOIR[i % 3], width: 2.2 * (1 - f), alpha: (1 - f) * (0.4 + 0.5 * k) });
      }
    }
  }
}
