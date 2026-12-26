import { Container, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import { createFulmarContactShadow, createFulmarSiltLip } from '../art/biomeGround';
import { getPropArt } from '../art/propArt';
import { getCaveArt } from '../art/caveArt';
import { getTrenchArt } from '../art/machineArt';
import { emissiveDotSprite, softGlowSprite } from '../fx/softGlow';
import { materialFill, type WorldArt } from '../art/worldArt';
import type { WaterMotion } from '../scene/waterMotion';
import { BottomAnimal, type BottomKind } from '../actors/bottomLife';
import { drawListeningStation } from './fulmarArt';
import { mulberry32, WORLD_SEED } from '../rng';
import {
  CLEFT,
  CLEFT_FINDS,
  FULMAR,
  FULMAR_HATCH,
  fulmarTop,
  groundY,
  shapesField,
  TR_BUOY,
  TR_PROBE,
  TR_VENTS,
  TRENCH,
  TRENCH_Y,
  WORLD_H,
  WORLD_W,
  WORLD_X0,
} from './terrain';
import { dab, paintPocket, pocketStones, rustStreaks, traceField, type PointLight } from './scenery';

/**
 * Milestone 10: the art of the trench, drawn with code like everything else.
 *
 *  - Rock walls and three ledges stepping down from the shelf's rim, with
 *    grey sediment on the flats and pale deep-water life: sea lilies, glass
 *    sponges, tube worms, and warm pinprick bioluminescence that grows with
 *    depth (warm only: cyan, violet and magenta belong to the Choir).
 *  - The rim's toppled relay buoy and the crushed deep probe on ledge A.
 *  - The vent field: mineral chimneys with glowing cracks and shimmering
 *    plumes of scalding water; the cleft under ledge B, sealed by a chimney.
 *  - The drowned Fulmar deep station on the floor: a long riveted module, a
 *    crushed listening dome, a tilted side module and a dead antenna mast.
 *
 * Owned by Scenery, which adds these layers to its own and forwards update().
 */

const gy = (x: number) => groundY(Math.max(WORLD_X0, Math.min(WORLD_W, x)));

/** P62: puffs of painted smoke in each vent's plume, how high they rise, and the pale grains carried up among them. */
const PUFFS = 8;
const GRAINS = 5;
const PLUME = 380;
/** How far across each painted chimney its mouth is, and how wide the plug stands. */
const MOUTH_LOW = 0.47;
const MOUTH_FORK = 0.62;
const PLUG_WIDE = 150;

/** Sub-texture frames in the 1024×1024 desktop (512×512 mobile) Fulmar debris atlas (P12y). */
const FULMAR_DEBRIS_RECTS = {
  anchor: { x: 8, y: 54, w: 336, h: 260 },
  girder: { x: 360, y: 60, w: 336, h: 247 },
  rack: { x: 712, y: 75, w: 304, h: 218 },
  crates: { x: 8, y: 444, w: 324, h: 168 },
  ladder: { x: 404, y: 376, w: 211, h: 304 },
  platesPipes: { x: 688, y: 473, w: 328, h: 110 },
  glassSponges: { x: 59, y: 696, w: 393, h: 320 },
  salmonSponges: { x: 569, y: 696, w: 397, h: 320 },
} as const;
type FulmarDebrisKey = keyof typeof FULMAR_DEBRIS_RECTS;
/** [x, y, radius, intensity] of the faint ambient bounce lights over the Fulmar debris field (P12y2). */
const FULMAR_AMBIENT_LIGHTS: readonly (readonly [number, number, number, number])[] = [
  [30930, 7300, 440, 0.62],
  [31230, 7290, 460, 0.68],
  [31600, 7330, 540, 0.55],
  [31930, 7290, 460, 0.68],
  [32200, 7300, 440, 0.62],
];

export class TrenchScenery {
  readonly view = new Container();
  readonly emissive = new Container();
  readonly glow = new Container();
  readonly lights: PointLight[] = [];
  readonly scanPoints = {
    trench: [] as { x: number; y: number }[],
    sigbuoy: [] as { x: number; y: number }[],
    probe: [] as { x: number; y: number }[],
    vents: [] as { x: number; y: number }[],
    chimney: [] as { x: number; y: number }[],
    fulmar: [] as { x: number; y: number }[],
  };
  private slices: { obj: Container; x0: number; x1: number }[] = [];
  private plumes = new Graphics();
  private ventGlow: { core: Container; halo: Container; light: PointLight; phase: number }[] = [];
  /** P62: each vent's painted smoke and the grains in it. */
  private smoke: { x: number; top: number; layer: Container; puffs: Sprite[]; grains: Sprite[] }[] = [];
  private plug = new Container();
  private plugGlow = new Container();
  private cleftOpen = new Graphics();
  private stationLamp: { core: Graphics; halo: Graphics; light: PointLight } | null = null;
  private probeBeacon: { body: Graphics; core: Graphics; halo: Container; ring: Graphics; light: PointLight; taken: boolean; x: number; y: number } | null = null;
  private buoyBeacon: { core: Graphics; halo: Container; ring: Graphics; light: PointLight; taken: boolean; x: number; y: number } | null = null;
  private hatchShut = new Graphics();
  private hatchOpen = new Graphics();
  private specks: { g: Graphics; x0: number; x1: number }[] = [];
  private rand: () => number;
  /** The painted rock walls and ledges (the 3D terrain or P12o painted biome ground replaces them). */
  private rock!: Container;
  /** Procedural cliff-face glow dabs (suppressed while P12o painted trench ground is active). */
  private rockFaces = new Container();
  private terrain3dHidden = false;
  /** P12y: Fulmar debris field back/front layers and foreground contact shadow + silt lip. */
  private fulmarDebrisBack = new Container({ label: 'fulmarDebrisBack' });
  private fulmarDebrisFallbackBack = new Container({ label: 'fulmarDebrisFallbackBack' });
  private fulmarDebrisPaintedBack = new Container({ label: 'fulmarDebrisPaintedBack' });
  private fulmarGroundFront = new Container({ label: 'fulmarGroundFront' });
  private fulmarGroundFallbackFront = new Container({ label: 'fulmarGroundFallbackFront' });
  private fulmarGroundPaintedFront = new Container({ label: 'fulmarGroundPaintedFront' });
  private fulmarDebrisFront = new Container({ label: 'fulmarDebrisFront' });
  private fulmarDebrisFallbackFront = new Container({ label: 'fulmarDebrisFallbackFront' });
  private fulmarDebrisPaintedFront = new Container({ label: 'fulmarDebrisPaintedFront' });
  private fulmarDebrisSubTextures: Texture[] = [];
  hideRock(): void {
    this.terrain3dHidden = true;
    this.rock.renderable = false;
  }
  setPaintedGround(active: boolean): void {
    this.rock.renderable = !active && !this.terrain3dHidden;
    this.rockFaces.renderable = !active;
  }
  private readonly plumeFlow = { x: 0, y: 0, silt: 0, energy: 0 };
  private readonly animals: BottomAnimal[] = [];

  constructor(detail: number, art?: WorldArt, living = false, livingBases = false) {
    this.rand = mulberry32(WORLD_SEED ^ 0x7e3c);
    const R = (a: number, b: number) => a + this.rand() * (b - a);
    const rock = new Container();
    this.rock = rock;
    const decorL = new Container();
    this.view.addChild(rock, this.cleftOpen, decorL);
    this.glow.addChild(this.rockFaces);

    // ---- Rock: chunks of wall and ledge, painted most densely near the open water ----
    const CH = 700;
    for (let x0 = TRENCH.x0 - 100; x0 < WORLD_W + 60; x0 += CH) {
      const x1 = Math.min(WORLD_W + 60, x0 + CH);
      const g = new Graphics();
      const pts: number[] = [];
      for (let x = x0 - 2; x <= x1 + 2; x += 8) pts.push(x, gy(x));
      pts.push(x1 + 2, WORLD_H + 300, x0 - 2, WORLD_H + 300);
      g.poly(pts).fill({ color: 0x39474b });
      const basalt = art?.materials.basalt;
      if (basalt) g.poly(pts).fill(materialFill(basalt, 0x39474b, 0.84, 1600, 1200));
      // Dabs near the surface of the rock (cliff faces too: a point is "near" if a column beside it is open lower down).
      const top = (x: number) => Math.min(gy(x), gy(x - 140), gy(x + 140));
      const n = Math.round(((x1 - x0) / 700) * 1100 * detail);
      for (let i = 0; i < n; i++) {
        const x = R(x0, x1);
        const t = top(x);
        const y = t + Math.pow(this.rand(), 1.4) * 320;
        if (y < gy(x) + 3) continue;
        const c = y - gy(x) < 40 && this.rand() < 0.4 ? 0x66787a : this.rand() < 0.5 ? 0x26333a : 0x435357;
        dab(g, x, y, R(8, 32), R(5, 18), c, R(0.2, 0.42));
      }
      // Cracks down the cliff faces.
      for (let i = 0; i < n / 30; i++) {
        let x = R(x0, x1);
        let y = top(x) + R(10, 200);
        if (y < gy(x)) continue;
        g.moveTo(x, y);
        for (let k = 0; k < 5; k++) {
          x += R(-9, 9);
          y += R(8, 22);
          g.lineTo(x, y);
        }
        g.stroke({ color: 0x1c262a, alpha: 0.45, width: R(0.8, 1.8) });
      }
      // The cliff faces (polish, Nov 28, 2026). So deep, no sunlight is left and the lighting leaves
      // rock black except where the lamp falls, so the walls read as flat black slabs with smooth
      // edges. They get a faint cold bounce of light from the open water instead, drawn in the glow
      // layer (which the darkness doesn't swallow): broken dabs down the whole face, some spilling
      // over the edge to roughen it, and a thin lit rim. Its own random numbers, so everything else
      // in the trench stays where it was.
      const face = new Graphics();
      const fr = mulberry32(WORLD_SEED ^ 0x3a11 ^ x0);
      const FR = (a: number, b: number) => a + fr() * (b - a);
      const faceGap = (x: number, y: number) => {
        for (const dx of [40, 80, 130, 180]) if (gy(x - dx) > y + 6 || gy(x + dx) > y + 6) return dx;
        return 0;
      };
      const nf = Math.round(((x1 - x0) / 700) * 900 * detail);
      for (let i = 0; i < nf; i++) {
        const x = FR(x0, x1);
        const y = gy(x) + 30 + fr() * 3400;
        const d = faceGap(x, y);
        if (!d) continue;
        // Brighter right at the face, fading into the rock.
        const k = d <= 40 ? 1 : d <= 80 ? 0.6 : 0.3;
        dab(face, x, y, FR(10, 38), FR(6, 22), fr() < 0.5 ? 0x2a3c46 : 0x1f2e36, FR(0.35, 0.7) * k);
      }
      for (let x = x0; x < x1; x += 8) {
        const y0 = gy(x);
        const y1 = gy(x + 8);
        if (Math.abs(y1 - y0) > 10) face.moveTo(x, y0).lineTo(x + 8, y1).stroke({ color: 0x3a5260, alpha: 0.55, width: 2.5 });
      }
      this.rockFaces.addChild(face);
      this.slices.push({ obj: face, x0: x0 - 60, x1: x1 + 60 });
      // Grey sediment on the flats, and a pale rim along the edge.
      for (let x = x0; x < x1; x += 6) {
        const y = gy(x);
        const flat = Math.abs(gy(x + 6) - y) < 4;
        if (flat) g.rect(x, y, 6.5, R(3, 8)).fill({ color: 0x6a6a60, alpha: 0.7 });
      }
      rock.addChild(g);
      this.slices.push({ obj: g, x0: x0 - 60, x1: x1 + 60 });
    }

    // Low colonies stay away from the moving vent plumes and the Fulmar hatch.
    for (const [i, x] of [27570, 28090, 28490, 29080, 29520, 30070, 30830, 31100, 32210].entries()) {
      const texture = art?.life[4 + i % 2];
      if (!texture || Math.abs(gy(x - 26) - gy(x + 26)) > 35 || TR_VENTS.some((vent) => Math.abs(x - vent.x) < 135)) continue;
      const life = new Sprite({ texture, label: 'paintedTrenchColony', alpha: 0.76 });
      life.anchor.set(0.5, 0.91);
      life.position.set(x, gy(x));
      life.width = life.height = 95 + (i % 3) * 16;
      decorL.addChild(life);
      this.slices.push({ obj: life, x0: x - 120, x1: x + 120 });
    }

    // ---- Decor per chunk ----
    const decor: Graphics[] = [];
    const DC = 1000;
    for (let x0 = TRENCH.x0 - 100; x0 < WORLD_W; x0 += DC) {
      const d = new Graphics();
      decorL.addChild(d);
      decor.push(d);
      this.slices.push({ obj: d, x0: x0 - 200, x1: x0 + DC + 200 });
    }
    const dg = (x: number) => decor[Math.max(0, Math.min(decor.length - 1, Math.floor((x - (TRENCH.x0 - 100)) / DC)))];
    const flatAt = (x: number) => Math.abs(gy(x + 10) - gy(x - 10)) < 14;
    const scratch = living ? new Graphics() : undefined;
    const addAnimal = (kind: BottomKind, x: number, y: number, size: number) => {
      if (!living) return;
      const animal = new BottomAnimal(kind, x, y, size, x * 0.02);
      this.animals.push(animal);
      decorL.addChild(animal.view);
    };
    // Sea lilies, glass sponges and tube worms on the ledges and the floor.
    for (let i = 0; i < Math.round(110 * detail); i++) {
      const x = R(TRENCH.x0, 32500);
      if (!flatAt(x) || (x > FULMAR.x0 - 40 && x < FULMAR.x1 + 40)) continue;
      const y = gy(x) + 3;
      const g = scratch?.clear() ?? dg(x);
      const k = this.rand();
      if (k < 0.35) {
        // A sea lily: a long stalk with a crown of feathery arms.
        const h = R(30, 70);
        const lean = R(-10, 10);
        addAnimal('lily', x, y, h);
        g.moveTo(x, y).quadraticCurveTo(x + lean * 0.3, y - h * 0.6, x + lean, y - h).stroke({ color: 0x8a8070, width: 1.4 });
        for (let a = 0; a < 7; a++) {
          const ang = -Math.PI / 2 + (a - 3) * 0.38;
          g.moveTo(x + lean, y - h).quadraticCurveTo(x + lean + Math.cos(ang) * 10, y - h + Math.sin(ang) * 14, x + lean + Math.cos(ang) * 16, y - h + Math.sin(ang) * 6 + 6).stroke({ color: 0xc8b8a0, width: 1, alpha: 0.8 });
        }
      } else if (k < 0.6) {
        // A glass sponge: a pale lattice vase.
        const h = R(20, 46);
        addAnimal('sponge', x, y, h);
        const w = h * 0.38;
        g.moveTo(x - w * 0.5, y).quadraticCurveTo(x - w, y - h * 0.6, x - w * 0.7, y - h).lineTo(x + w * 0.7, y - h).quadraticCurveTo(x + w, y - h * 0.6, x + w * 0.5, y).closePath().fill({ color: 0xc8c4b0, alpha: 0.35 });
        for (let r = 1; r < 5; r++) g.moveTo(x - w * 0.7, y - (h * r) / 5).lineTo(x + w * 0.7, y - (h * r) / 5).stroke({ color: 0xe8e0c8, width: 0.6, alpha: 0.5 });
        for (let c = -2; c <= 2; c++) g.moveTo(x + c * w * 0.2, y).lineTo(x + c * w * 0.3, y - h).stroke({ color: 0xe8e0c8, width: 0.6, alpha: 0.4 });
      } else if (k < 0.85) {
        addAnimal('worm', x, y, 23);
        for (let t = 0; t < 5; t++) {
          const tx = x + R(-12, 12);
          const th = R(8, 22);
          g.moveTo(tx, y).lineTo(tx + R(-3, 3), y - th).stroke({ color: 0xd8d0c0, width: 2.4, cap: 'round' });
          g.circle(tx, y - th, 2.2).fill({ color: 0xb04a3a, alpha: 0.9 });
        }
      } else {
        // A pale bone or a rock with a brittle star.
        const w = R(10, 22);
        g.ellipse(x, y - 4, w, R(4, 7)).fill({ color: 0x4e5a5c });
        addAnimal('star', x, y, w);
        for (let a = 0; a < 5; a++) {
          const ang = (a / 5) * Math.PI * 2 + R(0, 1);
          g.moveTo(x, y - 9).quadraticCurveTo(x + Math.cos(ang) * 8, y - 9 + Math.sin(ang) * 3, x + Math.cos(ang) * 15, y - 9 + Math.sin(ang) * 5).stroke({ color: 0xc8805a, width: 1.4 });
        }
      }
    }
    scratch?.destroy();
    // Pinpricks of warm living light, more of them the deeper it goes.
    for (let x0 = TRENCH.x0; x0 < 32500; x0 += 900) {
      const e = new Graphics();
      for (let i = 0; i < 40; i++) {
        const x = x0 + R(0, 900);
        const deep = Math.min(1, Math.max(0, (gy(x) - 1700) / 5000));
        if (this.rand() > 0.25 + deep * 0.75) continue;
        const y = gy(x) - R(2, 18);
        const c = this.rand() < 0.6 ? 0xf0e890 : this.rand() < 0.5 ? 0xffc070 : 0xb8f0a0;
        e.circle(x, y, R(0.8, 1.8)).fill({ color: c, alpha: R(0.5, 0.95) });
      }
      this.emissive.addChild(e);
      this.specks.push({ g: e, x0: x0 - 100, x1: x0 + 1000 });
    }
    this.scanPoints.trench.push({ x: 27420, y: 2100 }, { x: 28600, y: 2900 }, { x: 31000, y: 5500 });

    // ---- The rim: a toppled relay buoy ----
    {
      const g = dg(TR_BUOY.x);
      const x = TR_BUOY.x;
      const y = gy(x);
      const buoyTex = getPropArt().landmarks.trench_relay_buoy;
      if (buoyTex) {
        const bsp = new Sprite(buoyTex);
        bsp.anchor.set(0.5, 0.9);
        bsp.scale.set(255 / Math.max(1, buoyTex.width));
        bsp.position.set(x + 14, y + 6);
        this.view.addChild(bsp);
        this.slices.push({ obj: bsp, x0: x - 600, x1: x + 600 });
      } else {
        g.roundRect(x - 70, y - 44, 140, 40, 18).fill({ color: 0x7a3a2a });
        g.roundRect(x - 70, y - 44, 140, 10, 8).fill({ color: 0xffffff, alpha: 0.08 });
        for (const bx of [x - 40, x, x + 40]) g.rect(bx - 4, y - 44, 8, 40).fill({ color: 0xd8d0b8, alpha: 0.55 });
        g.moveTo(x + 66, y - 28).lineTo(x + 170, y - 60).stroke({ color: 0x4a4440, width: 5 });
        g.circle(x + 172, y - 61, 8).fill({ color: 0x3a3432 });
        g.ellipse(x - 76, y - 24, 8, 16).fill({ color: 0x4a4440 });
        rustStreaks(g, x - 60, x + 60, y - 34, 8, 14);
        for (let c = 0; c < 10; c++) g.ellipse(x - 90 - c * 8, y - 4 + Math.sin(c) * 2, 4, 2.6).stroke({ color: 0x5a4a3e, width: 1.6 });
      }
      const t = new Text({ text: 'FULMAR RELAY 4', style: { fontFamily: 'monospace', fontSize: 11, fill: 0xd8d0b8, fontWeight: 'bold', letterSpacing: 2 } });
      t.alpha = 0.5;
      t.anchor.set(0.5);
      t.position.set(x, y - 22);
      this.view.addChild(t);
      this.slices.push({ obj: t, x0: x - 600, x1: x + 600 });
      // Pulsing amber recorder beacon on FULMAR RELAY 4 so its pattern spool is easy to spot in the dark.
      const bx = x + 38;
      const by = y - 48;
      const bCore = new Graphics().circle(bx, by, 5).fill({ color: 0xffe494 }).circle(bx, by, 2.5).fill({ color: 0xffffff });
      const bHalo = new Container();
      bHalo.addChild(softGlowSprite(0xffb848, 0.75, 42, 42, bx, by));
      const bRing = new Graphics();
      this.emissive.addChild(bCore, bRing);
      this.glow.addChild(bHalo);
      const bLight: PointLight = { x: bx, y: by, radius: 240, intensity: 0.85, color: [1, 0.78, 0.35] };
      this.lights.push(bLight);
      this.buoyBeacon = { core: bCore, halo: bHalo, ring: bRing, light: bLight, taken: false, x: bx, y: by };
      this.scanPoints.sigbuoy.push({ x, y: y - 40 });
    }

    // ---- Ledge A: the crushed deep probe (FULMAR DP-2) + glowing Stress Recorder canister ----
    {
      const g = dg(TR_PROBE.x);
      const x = TR_PROBE.x;
      const y = gy(x);
      const probeTex = getTrenchArt()?.probe;
      if (probeTex) {
        const spr = new Sprite(probeTex);
        spr.anchor.set(0.5, 1);
        spr.scale.set(172 / probeTex.width);
        spr.position.set(x, y + 7);
        // Toned down, so that the recorder on its torn flank stands out against it.
        spr.tint = 0x7d776c;
        this.view.addChild(spr);
        this.slices.push({ obj: spr, x0: x - 600, x1: x + 600 });
      } else {
        // Heavy riveted steel roll-cage frame & bumper skids resting in silt.
        g.roundRect(x - 102, y - 10, 204, 14, 5).fill({ color: 0x262a2c }).stroke({ color: 0x121618, width: 2 });
        g.moveTo(x - 90, y - 4).lineTo(x - 72, y - 122).lineTo(x + 76, y - 112).lineTo(x + 94, y - 4)
          .stroke({ color: 0x181c1e, width: 10, join: 'round' });
        g.moveTo(x - 90, y - 4).lineTo(x - 72, y - 122).lineTo(x + 76, y - 112).lineTo(x + 94, y - 4)
          .stroke({ color: 0x4c4842, width: 6, join: 'round' });
        g.moveTo(x - 82, y - 62).lineTo(x + 86, y - 56).stroke({ color: 0x3a3632, width: 5 });
        // Corner gusset plates & bolts.
        for (const [gx, gy2] of [[x - 72, y - 120], [x + 74, y - 110]] as const) {
          g.circle(gx, gy2, 6).fill({ color: 0x5c554c }).stroke({ color: 0x1a1e20, width: 1.5 });
          g.circle(gx, gy2, 2).fill({ color: 0x8f8472 });
        }
        // Crushed bathysphere pressure hull (smooth curved weathered-ochre sphere buckled inward on the right).
        const hullPts: number[] = [];
        for (let i = 0; i <= 22; i++) {
          const a = -Math.PI * 0.15 + (i / 22) * Math.PI * 1.48;
          hullPts.push(x - 4 + Math.cos(a) * 54, y - 66 + Math.sin(a) * 52);
        }
        // Dramatic pressure-implosion crease on the right flank.
        hullPts.push(x + 28, y - 92, x + 16, y - 72, x + 44, y - 58, x + 36, y - 34);
        g.poly(hullPts).fill({ color: 0xa4853b }).stroke({ color: 0x1a1c1a, width: 2.4 });
        // Upper-left specular dome highlight & lower-right deep buckle shadow.
        g.ellipse(x - 18, y - 92, 26, 14).fill({ color: 0xd4b668, alpha: 0.34 });
        g.poly([x + 28, y - 92, x + 16, y - 72, x + 44, y - 58, x + 28, y - 28, x + 2, y - 54]).fill({ color: 0x524222, alpha: 0.72 });
        // Riveted brass equatorial belt & seam rivets.
        g.moveTo(x - 56, y - 66).quadraticCurveTo(x - 10, y - 54, x + 22, y - 68)
          .stroke({ color: 0x6a5426, width: 6, cap: 'round' });
        g.moveTo(x - 56, y - 66).quadraticCurveTo(x - 10, y - 54, x + 22, y - 68)
          .stroke({ color: 0xc29e4c, width: 2.2, cap: 'round' });
        for (let r = -46; r <= 14; r += 12) g.circle(x + r, y - 62, 1.3).fill({ color: 0x262014 });
        // Thick riveted brass circular viewport with dark cracked glass & specular glint.
        g.circle(x - 18, y - 70, 22).fill({ color: 0x7a6232 }).stroke({ color: 0x1e1a12, width: 2 });
        g.circle(x - 18, y - 70, 17).fill({ color: 0x0b1216 }).stroke({ color: 0xb89648, width: 1.6 });
        g.moveTo(x - 18 + Math.cos(-2.5) * 13, y - 70 + Math.sin(-2.5) * 13)
          .arc(x - 18, y - 70, 13, -2.5, -1.2)
          .stroke({ color: 0x9cd2d8, width: 2.2, alpha: 0.35, cap: 'round' });
        // Spiderweb pressure cracks across the dark glass.
        g.moveTo(x - 24, y - 78).lineTo(x - 15, y - 68).lineTo(x - 6, y - 73)
          .moveTo(x - 15, y - 68).lineTo(x - 19, y - 56).moveTo(x - 15, y - 68).lineTo(x - 9, y - 60)
          .stroke({ color: 0xa0d8dc, width: 0.9, alpha: 0.42 });
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          g.circle(x - 18 + Math.cos(a) * 19.5, y - 70 + Math.sin(a) * 19.5, 1.3).fill({ color: 0x2b2416 });
        }
        // Dangling torn cable & barnacle/rust weathering.
        g.moveTo(x + 42, y - 56).bezierCurveTo(x + 62, y - 40, x + 56, y - 16, x + 76, y - 6)
          .stroke({ color: 0x222628, width: 2.6, cap: 'round' });
        rustStreaks(g, x - 48, x + 36, y - 92, 12, 24);
      }
      const t = new Text({ text: 'FULMAR DP-2', style: { fontFamily: 'monospace', fontSize: 11, fill: 0xe6d6a8, fontWeight: 'bold', letterSpacing: 2 } });
      t.alpha = 0.8;
      t.anchor.set(0.5);
      t.position.set(x - 6, y - 26);
      t.rotation = -0.1;
      if (probeTex) {
        // Stencilled on the hull, between the seam and the tear.
        t.text = 'FULMAR\nDP-2';
        t.style.align = 'center';
        t.style.fontSize = 8;
        t.style.fill = 0x1c1810;
        t.position.set(x + 4, y - 40);
        t.rotation = 0;
      }
      this.view.addChild(t);
      this.slices.push({ obj: t, x0: x - 600, x1: x + 600 });

      // Highly visible glowing Stress Recorder canister & pulsing amber distress beacon!
      const rx = x + 48;
      const ry = y - 104;
      const pBody = new Graphics();
      const recTex = getPropArt().landmarks.probe_recorder;
      if (recTex) {
        const rsp = new Sprite(recTex);
        rsp.anchor.set(0.5, 1);
        rsp.scale.set(46 / Math.max(1, recTex.height));
        rsp.position.set(rx, ry + 13);
        pBody.addChild(rsp);
      } else {
        pBody.roundRect(rx - 13, ry - 18, 26, 30, 5).fill({ color: 0x2e3638 }).stroke({ color: 0xd4a84e, width: 2.2 });
        pBody.rect(rx - 9, ry - 12, 18, 8).fill({ color: 0x10181a });
        pBody.moveTo(rx + 6, ry - 18).lineTo(rx + 6, ry - 32).stroke({ color: 0xc29e4c, width: 2.2, cap: 'round' });
      }
      this.view.addChild(pBody);
      this.slices.push({ obj: pBody, x0: x - 600, x1: x + 600 });

      const pCore = new Graphics()
        .roundRect(rx - 7, ry - 10, 14, 4, 2).fill({ color: 0xffe488 })
        .circle(rx + 6, ry - 33, 5.5).fill({ color: 0xffd268 })
        .circle(rx + 6, ry - 33, 2.8).fill({ color: 0xffffff });
      const pHalo = new Container();
      pHalo.addChild(softGlowSprite(0xffae3a, 0.8, 52, 52, rx + 6, ry - 33), softGlowSprite(0xffc858, 0.4, 34, 34, rx, ry - 6));
      const pRing = new Graphics();
      this.emissive.addChild(pCore, pRing);
      this.glow.addChild(pHalo);
      const pLight: PointLight = { x: rx + 4, y: ry - 26, radius: 300, intensity: 1.05, color: [1, 0.78, 0.34] };
      this.lights.push(pLight);
      this.probeBeacon = { body: pBody, core: pCore, halo: pHalo, ring: pRing, light: pLight, taken: false, x: rx + 6, y: ry - 33 };
      this.scanPoints.probe.push({ x, y: y - 70 });
    }

    // ---- The vent field: mineral chimneys, glowing cracks, scalding plumes ----
    const ventTex = getPropArt().landmarks.trench_vent;
    const hot = ventTex && getTrenchArt();
    for (const [i, v] of TR_VENTS.entries()) {
      const g = dg(v.x);
      const y = gy(v.x) + 4;
      const w = 22 + (v.h % 3) * 4;
      let hotLight: Sprite | undefined;
      if (hot) {
        // Each a chimney of its own, its mouth where the scalding water comes out. The light is the painting's own cracks.
        const [tex, light, mouth, wide, way] = ([
          [ventTex, hot.vent_light, 0.48, 0.66, 1],
          [hot.vent_low, hot.vent_low_light, MOUTH_LOW, 1, 1],
          [hot.vent_fork, hot.vent_fork_light, MOUTH_FORK, 1, 1],
          [ventTex, hot.vent_light, 0.48, 0.72, -1],
        ] as const)[i % 4];
        const high = v.h + 14;
        const lay = (t: Texture): Sprite => {
          const sp = new Sprite(t);
          sp.anchor.set(mouth, 1);
          sp.position.set(v.x, y + 10);
          sp.width = ((high * tex.width) / tex.height) * wide;
          sp.height = high;
          sp.scale.x *= way;
          return sp;
        };
        const body = lay(tex);
        body.tint = 0xb8b0a6;
        decorL.addChild(body);
        this.slices.push({ obj: body, x0: v.x - 120, x1: v.x + 120 });
        hotLight = lay(light);
      } else if (ventTex) {
        const vsp = new Sprite(ventTex);
        vsp.anchor.set(0.5, 0.94);
        vsp.position.set(v.x, y + 6);
        vsp.width = w * 3.1;
        vsp.height = v.h + 18;
        g.addChild(vsp);
      } else {
        const pts: number[] = [];
        for (let k = 0; k <= 10; k++) {
          const f = k / 10;
          pts.push(v.x - w * (1 - f * 0.55) + Math.sin(k * 2.1 + i) * 4, y - v.h * f);
        }
        for (let k = 10; k >= 0; k--) {
          const f = k / 10;
          pts.push(v.x + w * (1 - f * 0.55) + Math.sin(k * 1.7 + i) * 4, y - v.h * f);
        }
        g.poly(pts).fill({ color: 0x2e2a28 });
        const mineral = art?.materials.silt;
        if (mineral) g.poly(pts).fill(materialFill(mineral, 0x2e2a28, 0.57, 165, 190));
        for (let k = 0; k < 7; k++) dab(g, v.x + R(-w * 0.6, w * 0.6), y - R(0, v.h), R(4, 10), R(4, 8), this.rand() < 0.5 ? 0x4a3e34 : 0x1e1a18, 0.6);
        // Little side spires.
        for (const s of [-1, 1]) g.poly([v.x + s * w * 0.8, y, v.x + s * w * 1.2, y - v.h * 0.35, v.x + s * w * 0.4, y - v.h * 0.2]).fill({ color: 0x3a322c });
      }
      // Glowing cracks (warm orange), drawn unlit.
      const drawn = new Graphics();
      for (let k = 0; k < 4; k++) {
        let cx = v.x + R(-w * 0.5, w * 0.5);
        let cyy = y - R(10, v.h - 10);
        drawn.moveTo(cx, cyy);
        for (let s = 0; s < 3; s++) {
          cx += R(-5, 5);
          cyy += R(-14, -4);
          drawn.lineTo(cx, cyy);
        }
        drawn.stroke({ color: 0xffa040, width: 1.4 });
      }
      drawn.ellipse(v.x, y - v.h, w * 0.4, 4).fill({ color: 0xffc070 });
      // The drawn cracks are made all the same, for the random numbers they use up.
      if (hotLight) drawn.destroy();
      const core: Container = hotLight ?? drawn;
      const halo = new Container();
      if (hotLight) halo.addChild(softGlowSprite(0xff8030, 0.3, w * 2.2, v.h * 0.62, v.x, y - v.h * 0.5), softGlowSprite(0xffa050, 0.55, w * 1.5, 34, v.x, y - v.h - 4));
      else halo.addChild(new Graphics().ellipse(v.x, y - v.h * 0.6, w * 1.6, v.h * 0.5).fill({ color: 0xff8030, alpha: 0.35 }).ellipse(v.x, y - v.h - 6, w, 14).fill({ color: 0xffa050, alpha: 0.5 }));
      if (hot) {
        const layer = new Container();
        const puffs = Array.from({ length: PUFFS }, (_, k) => {
          const sp = new Sprite({ texture: [hot.smoke_1, hot.smoke_2, hot.smoke_3][(k + i) % 3], tint: 0xd8c4ac });
          sp.anchor.set(0.5);
          return layer.addChild(sp);
        });
        const grains = Array.from({ length: GRAINS }, () => layer.addChild(emissiveDotSprite(0xe5bd90, 0, 0, 1.6)));
        this.view.addChild(layer);
        this.smoke.push({ x: v.x, top: y - v.h, layer, puffs, grains });
      }
      this.emissive.addChild(core);
      this.glow.addChild(halo);
      const light: PointLight = { x: v.x, y: y - v.h - 10, radius: 260, intensity: 0.9, color: [1, 0.55, 0.25] };
      this.lights.push(light);
      this.ventGlow.push({ core, halo, light, phase: i * 1.7 });
      this.scanPoints.vents.push({ x: v.x, y: y - v.h - 20 });
    }
    this.view.addChild(this.plumes);

    // ---- The cleft: the tunnel and chamber, and the mineral chimney that seals it ----
    {
      const o = this.cleftOpen;
      const shape = (x: number, y: number) => shapesField([CLEFT.tunnel, CLEFT.room], x, y);
      const fn = (x: number, y: number) => Math.max(shape(x, y), gy(x) + 2 - y);
      const walls = art?.materials.basalt;
      const stones = getCaveArt();
      if (walls && stones) {
        paintPocket(o, shape, [28730, 29530, 3890, 4200], 5, 0x0b1013, materialFill(walls, 0x10181b, 0.6, 930, 520));
        o.addChild(pocketStones(shape, 4040, 0x4c5458, [
          [28838, 64, stones.stalactites[2], true], [29062, 70, stones.stalactites[1], true], [28828, 62, stones.rubble[5]], [28968, 54, stones.rubble[3]], [29096, 60, stones.rubble[2]], [29240, 50, stones.rubble[5]],
        ]));
      } else {
        traceField(o, (x, y) => fn(x, y) - 10, 28740, 29520, 3900, 4190, 5, 0x2c3a3f, 0.7);
        traceField(o, fn, 28740, 29520, 3900, 4190, 5, 0x10181b, 1);
        if (walls) traceField(o, fn, 28740, 29520, 3900, 4190, 5, materialFill(walls, 0x10181b, 0.68, 930, 520));
      }
      // A crashed cargo pod from the station in the chamber: the drawings and a pattern spool are in it.
      const r = CLEFT.room;
      const fy = r.y + r.ry - 14;
      const lm = getPropArt().landmarks;
      if (lm.cleft_cargo_pod) {
        const pod = new Sprite(lm.cleft_cargo_pod);
        pod.anchor.set(0.5, 1);
        pod.scale.set(96 / Math.max(1, lm.cleft_cargo_pod.width));
        pod.position.set(CLEFT_FINDS.plans.x, fy + 4);
        o.addChild(pod);
      } else {
        o.roundRect(CLEFT_FINDS.plans.x - 40, fy - 34, 80, 34, 8).fill({ color: 0x8a7a40 });
        o.roundRect(CLEFT_FINDS.plans.x - 40, fy - 34, 80, 8, 6).fill({ color: 0xffffff, alpha: 0.1 });
        o.rect(CLEFT_FINDS.plans.x - 36, fy - 20, 72, 4).fill({ color: 0x7a3a2a });
        rustStreaks(o, CLEFT_FINDS.plans.x - 30, CLEFT_FINDS.plans.x + 30, fy - 26, 5, 10);
      }
      if (lm.cleft_spool_case) {
        const sp = new Sprite(lm.cleft_spool_case);
        sp.anchor.set(0.5, 1);
        sp.scale.set(42 / Math.max(1, lm.cleft_spool_case.width));
        sp.position.set(CLEFT_FINDS.spool.x, fy + 3);
        o.addChild(sp);
      } else {
        o.roundRect(CLEFT_FINDS.spool.x - 14, fy - 22, 28, 22, 4).fill({ color: 0x4a4e50 });
        o.circle(CLEFT_FINDS.spool.x, fy - 11, 8).stroke({ color: 0xc9a24a, width: 2 });
      }
      this.slices.push({ obj: o, x0: 28600, x1: 29700 });
      // The chimney: knobbly mineral, hot at its seams.
      const p = new Graphics();
      const { x0, x1, y0, y1 } = CLEFT.plug;
      const cx = (x0 + x1) / 2;
      const trench = getTrenchArt();
      p.poly([x0 - 6, y1 + 4, x0 + 4, y0 + 30, cx - 8, y0 - 16, cx + 10, y0 - 6, x1 + 2, y0 + 26, x1 + 8, y1 + 4]).fill({ color: 0x302a26 });
      for (let k = 0; k < 14; k++) dab(p, R(x0, x1), R(y0, y1), R(6, 14), R(5, 10), this.rand() < 0.5 ? 0x4a3e34 : 0x221e1c, 0.65);
      if (trench) p.clear();
      const yTrail = y1 - 25;
      p.moveTo(x1 + 1, yTrail + 10).quadraticCurveTo(cx + 9, yTrail + 12, cx + 3, yTrail + 1)
        .quadraticCurveTo(cx - 2, yTrail - 6, cx - 12, yTrail - 5)
        .stroke({ color: 0x937d61, width: 5, alpha: 0.75 });
      p.moveTo(x1 - 1, yTrail - 4).quadraticCurveTo(cx + 13, yTrail - 3, cx + 6, yTrail - 12)
        .stroke({ color: 0xb49a75, width: 3, alpha: 0.62 });
      const pg = new Graphics();
      for (let k = 0; k < 5; k++) {
        let x = R(x0 + 8, x1 - 8);
        let y = R(y0 + 20, y1 - 10);
        pg.moveTo(x, y);
        for (let s = 0; s < 3; s++) {
          x += R(-6, 6);
          y += R(-16, -6);
          pg.lineTo(x, y);
        }
        pg.stroke({ color: 0xff9a40, width: 1.6 });
      }
      pg.ellipse(cx, y0 - 12, 10, 4).fill({ color: 0xffc070 });
      if (trench) {
        pg.destroy();
        // Banked against the foot of the wall, over the tunnel's mouth; the snail's pale trail lies on it.
        const lay = (tex: Texture): Sprite => {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5, 1);
          sp.position.set(cx + 2, y1 + 8);
          sp.width = PLUG_WIDE;
          sp.height = y1 - y0 + 30;
          return sp;
        };
        const body = lay(trench.plug);
        body.tint = 0xb8b0a6;
        this.plug.addChild(body);
        this.plugGlow.addChild(lay(trench.plug_light));
      } else this.plugGlow.addChild(pg);
      this.plug.addChild(p);
      this.view.addChild(this.plug);
      this.emissive.addChild(this.plugGlow);
      this.scanPoints.chimney.push({ x: cx, y: y0 + 40 });
    }

    // ---- The Fulmar deep station on the floor ----
    {
      const g = dg(FULMAR.x0 + 300);
      // P12y: back-layer debris field behind the Fulmar hull (procedural fallback active until atlas loads).
      this.buildFulmarFieldFallback();
      this.fulmarDebrisBack.addChild(this.fulmarDebrisFallbackBack, this.fulmarDebrisPaintedBack);
      this.fulmarDebrisPaintedBack.renderable = false;
      decorL.addChild(this.fulmarDebrisBack);
      this.slices.push({ obj: this.fulmarDebrisBack, x0: 30600, x1: 32360 });

      const g2 = new Graphics();
      decorL.addChild(g2);
      this.slices.push({ obj: g2, x0: FULMAR.x0 - 600, x1: FULMAR.x1 + 600 });

      // P12y: contact shadow & low silt lip hugging Fulmar's base, plus sparse low front-layer debris.
      this.fulmarGroundFront.addChild(this.fulmarGroundFallbackFront, this.fulmarGroundPaintedFront);
      this.fulmarGroundPaintedFront.renderable = false;
      this.fulmarDebrisFront.addChild(this.fulmarDebrisFallbackFront, this.fulmarDebrisPaintedFront);
      this.fulmarDebrisPaintedFront.renderable = false;
      decorL.addChild(this.fulmarGroundFront, this.fulmarDebrisFront);
      this.slices.push({ obj: this.fulmarGroundFront, x0: 31150, x1: 32220 });
      this.slices.push({ obj: this.fulmarDebrisFront, x0: 31150, x1: 32220 });
      // P12y2: faint warm "moon-silt" bounce lights low over the debris field. They lift the pale silt and give the
      // wreckage a soft top-lit silhouette without the headlamp (one uniform entry each, no per-frame redraws).
      for (const [lx, ly, lr, li] of FULMAR_AMBIENT_LIGHTS) {
        this.lights.push({ x: lx, y: ly, radius: lr, intensity: li, color: [1, 0.86, 0.6], haze: 0 });
      }
      const f = TRENCH_Y.floor + 10;
      const pts: number[] = [];
      for (let x = FULMAR.x0; x <= FULMAR.x1; x += 6) pts.push(x, fulmarTop(x));
      pts.push(FULMAR.x1, f + 20, FULMAR.x0, f + 20);
      const hull = art?.materials.fulmar;
      if (livingBases) drawListeningStation(g2, pts, f, hull);
      else {
        g2.poly(pts).fill({ color: 0x4a4a46 });
        if (hull) g2.poly(pts).fill(materialFill(hull, 0x4a4a46, 0.73, 1050, 540));
        // Hull bands, rivets and portholes.
        for (let x = FULMAR.x0 + 50; x < FULMAR.x1 - 20; x += 90) {
          const t = fulmarTop(x);
          g2.rect(x, t + 4, 8, f - t - 4).fill({ color: 0x3a3a36 });
          for (let ry = t + 16; ry < f; ry += 20) g2.circle(x + 4, ry, 1.4).fill({ color: 0x2a2a26 });
        }
        for (let x = FULMAR.x0 + 110; x < FULMAR.mainX1 - 60; x += 120) {
          if (Math.abs(x - FULMAR.domeX) < 120) continue;
          const py = fulmarTop(x) + 90;
          g2.circle(x, py, 16).fill({ color: 0x6a665c });
          g2.circle(x, py, 11).fill({ color: 0x081014 });
        }
        // The listening dome: cracked glass over a dark frame.
        g2.ellipse(FULMAR.domeX, f - 250, 110, 12).fill({ color: 0x5a5650 });
        for (let k = -3; k <= 3; k++) g2.moveTo(FULMAR.domeX + k * 30, f - 250).lineTo(FULMAR.domeX + k * 22, fulmarTop(FULMAR.domeX + k * 22) + 2).stroke({ color: 0x3a3632, width: 3 });
        g2.moveTo(FULMAR.domeX - 40, f - 300).lineTo(FULMAR.domeX - 10, f - 280).lineTo(FULMAR.domeX + 20, f - 310).lineTo(FULMAR.domeX + 50, f - 286).stroke({ color: 0xa8c8c8, width: 1, alpha: 0.4 });
        // A red band and the station's name.
        g2.rect(FULMAR.x0 + 30, f - 140, FULMAR.mainX1 - FULMAR.x0 - 40, 10).fill({ color: 0x7a3a2a });
      }
      rustStreaks(g2, FULMAR.x0 + 40, FULMAR.x1 - 40, f - 200, 40, 50);
      const t = new Text({ text: 'FULMAR DEEP STATION', style: { fontFamily: 'monospace', fontSize: 22, fill: 0xd8d0b8, fontWeight: 'bold', letterSpacing: 5 } });
      t.alpha = 0.5;
      t.anchor.set(0.5);
      t.position.set(FULMAR.x0 + 380, f - 105);
      this.view.addChild(t);
      this.slices.push({ obj: t, x0: FULMAR.x0 - 600, x1: FULMAR.x1 + 600 });
      // The dead antenna mast, leaning, with its cross-arms.
      const mx = FULMAR.mainX1 - 70;
      const mt = fulmarTop(mx);
      if (!livingBases) g2.moveTo(mx, mt).lineTo(mx + 70, mt - 330).stroke({ color: 0x4a4440, width: 6 });
      for (let k = 1; !livingBases && k < 5; k++) {
        const ax = mx + 70 * (k / 5);
        const ay = mt - 330 * (k / 5);
        g2.moveTo(ax - 30, ay + 6).lineTo(ax + 30, ay - 6).stroke({ color: 0x4a4440, width: 3 });
      }
      // Cables slumped onto the floor.
      g.moveTo(FULMAR.x1 - 10, f - 40).bezierCurveTo(FULMAR.x1 + 60, f - 20, FULMAR.x1 + 100, f + 6, FULMAR.x1 + 220, gy(FULMAR.x1 + 220)).stroke({ color: 0x2a2826, width: 5 });
      g.moveTo(FULMAR.x0 + 10, f - 30).bezierCurveTo(FULMAR.x0 - 80, f - 10, FULMAR.x0 - 140, f + 4, FULMAR.x0 - 260, gy(FULMAR.x0 - 260)).stroke({ color: 0x2a2826, width: 4 });
      // The airlock hatch on top: a wheel on a raised collar.
      const hx = FULMAR_HATCH.x;
      const hy = FULMAR_HATCH.y;
      const lmH = getPropArt().landmarks;
      const hs = this.hatchShut;
      if (lmH.fulmar_hatch_shut) {
        const hss = new Sprite(lmH.fulmar_hatch_shut);
        hss.anchor.set(0.5, 1);
        hss.scale.set(96 / Math.max(1, lmH.fulmar_hatch_shut.width));
        hss.position.set(hx, hy + 5);
        hs.addChild(hss);
      } else {
        hs.roundRect(hx - 40, hy - 18, 80, 20, 4).fill({ color: 0x5a5650 });
        hs.circle(hx, hy - 24, 14).stroke({ color: 0xa8402e, width: 3 });
        hs.moveTo(hx - 14, hy - 24).lineTo(hx + 14, hy - 24).moveTo(hx, hy - 38).lineTo(hx, hy - 10).stroke({ color: 0xa8402e, width: 2 });
      }
      const ho = this.hatchOpen;
      if (lmH.fulmar_hatch_open) {
        const hos = new Sprite(lmH.fulmar_hatch_open);
        hos.anchor.set(0.5, 1);
        hos.scale.set(96 / Math.max(1, lmH.fulmar_hatch_open.width));
        hos.position.set(hx, hy + 5);
        ho.addChild(hos);
      } else {
        ho.roundRect(hx - 40, hy - 18, 80, 20, 4).fill({ color: 0x5a5650 });
        ho.roundRect(hx - 28, hy - 18, 56, 10, 3).fill({ color: 0x060a0c });
        ho.poly([hx + 28, hy - 18, hx + 40, hy - 56, hx + 50, hy - 54, hx + 40, hy - 16]).fill({ color: 0x5a5650 });
      }
      ho.visible = false;
      this.view.addChild(hs, ho);
      // One amber emergency lamp still blinking by the hatch.
      const lx = hx - 60;
      const ly = hy - 12;
      g2.rect(lx - 4, ly, 8, 12).fill({ color: 0x3a3632 });
      const core = new Graphics().circle(lx, ly - 2, 4).fill({ color: 0xffb050 });
      const halo = new Graphics().circle(lx, ly - 2, 22).fill({ color: 0xff9030, alpha: 0.6 });
      this.emissive.addChild(core);
      this.glow.addChild(halo);
      const light: PointLight = { x: lx, y: ly - 4, radius: 300, intensity: 0.8, color: [1, 0.6, 0.3] };
      this.lights.push(light);
      this.stationLamp = { core, halo, light };
      this.scanPoints.fulmar.push({ x: FULMAR.x0 + 300, y: f - 220 }, { x: hx, y: hy - 60 });
    }
    this.setCleft(false);
  }

  /**
   * Swap the Fulmar debris field and base contact shadow/silt lip between the lazy-loaded trench
   * WebP atlas and its procedural fallback (P12y). Destroys sub-texture wrappers cleanly on release.
   */
  setFulmarField(debrisAtlas: Texture | null, siltStrip: Texture | null): void {
    for (const child of this.fulmarDebrisPaintedBack.removeChildren()) child.destroy();
    for (const child of this.fulmarDebrisPaintedFront.removeChildren()) child.destroy();
    for (const child of this.fulmarGroundPaintedFront.removeChildren()) child.destroy();
    for (const tex of this.fulmarDebrisSubTextures) tex.destroy(false);
    this.fulmarDebrisSubTextures = [];

    if (!debrisAtlas) {
      this.fulmarDebrisPaintedBack.renderable = false;
      this.fulmarDebrisPaintedFront.renderable = false;
      this.fulmarGroundPaintedFront.renderable = false;
      this.fulmarDebrisFallbackBack.renderable = true;
      this.fulmarDebrisFallbackFront.renderable = true;
      this.fulmarGroundFallbackFront.renderable = true;
      return;
    }

    // Grounded contact shadow under Fulmar base/pylons/dish + low pale silt lip banked against the plinth.
    this.fulmarGroundPaintedFront.addChild(createFulmarContactShadow());
    if (siltStrip) this.fulmarGroundPaintedFront.addChild(createFulmarSiltLip(siltStrip));

    const sc = debrisAtlas.source.width / 1024;
    const texMap = {} as Record<FulmarDebrisKey, Texture>;
    for (const key of Object.keys(FULMAR_DEBRIS_RECTS) as FulmarDebrisKey[]) {
      const r = FULMAR_DEBRIS_RECTS[key];
      const sub = new Texture({
        source: debrisAtlas.source,
        frame: new Rectangle(r.x * sc, r.y * sc, r.w * sc, r.h * sc),
      });
      texMap[key] = sub;
      this.fulmarDebrisSubTextures.push(sub);
    }

    const place = (
      layer: Container,
      key: FulmarDebrisKey,
      x: number,
      y: number,
      w: number,
      h: number,
      opts: { ax?: number; ay?: number; flipX?: boolean; rot?: number; alpha?: number; tint?: number } = {},
    ) => {
      const sp = new Sprite({ texture: texMap[key], label: `fulmarDebris:${key}` });
      sp.anchor.set(opts.ax ?? 0.5, opts.ay ?? 0.92);
      sp.position.set(x, y);
      const r = FULMAR_DEBRIS_RECTS[key];
      const sx = (w / (r.w * sc)) * (opts.flipX ? -1 : 1);
      const sy = h / (r.h * sc);
      sp.scale.set(sx, sy);
      if (opts.rot) sp.rotation = opts.rot;
      if (opts.alpha !== undefined) sp.alpha = opts.alpha;
      if (opts.tint !== undefined) sp.tint = opts.tint;
      layer.addChild(sp);
    };

    const back = this.fulmarDebrisPaintedBack;
    const front = this.fulmarDebrisPaintedFront;

    // 1. Far-west approach edge scatter (30785..31065), keeping lode-floor (30700),
    //    bloom-floor0 (30860), bloom-floor1 (31120) and spider paths completely clear.
    place(back, 'platesPipes', 30805, gy(30805) + 7, 92, 31, { rot: 0.05, alpha: 0.88 });
    place(back, 'girder', 30950, gy(30950) + 14, 220, 160, { rot: -0.10, alpha: 0.90 });
    place(back, 'glassSponges', 30988, gy(30988) + 8, 66, 54, { rot: -0.04, alpha: 0.92 });
    place(back, 'platesPipes', 31034, gy(31034) + 7, 88, 30, { flipX: true, rot: -0.04, alpha: 0.90 });

    // 2. West hero flank (31185..31385): denser wreckage edge mirroring approved concept 3,
    //    well east of bloom-floor1 (31120) and clear of the Fulmar dome.
    place(back, 'anchor', 31196, gy(31196) + 12, 205, 158, { rot: -0.04, tint: 0xeae4da });
    place(back, 'girder', 31258, gy(31258) + 14, 154, 113, { rot: -0.22 });
    place(back, 'glassSponges', 31318, gy(31318) + 8, 78, 64, { flipX: true });
    place(back, 'crates', 31352, gy(31352) + 10, 150, 78, { flipX: true, rot: 0.06, alpha: 0.94 });
    place(back, 'girder', 31376, gy(31376) + 16, 138, 102, { flipX: true, rot: 0.28, alpha: 0.88 });

    // 3. Mid-station back accents (sparse so hull, dome and hatch stay crisp & uncluttered).
    place(back, 'glassSponges', 31562, gy(31562) + 8, 62, 50, { alpha: 0.92 });
    place(back, 'platesPipes', 31648, gy(31648) + 7, 82, 28, { rot: 0.04, alpha: 0.88 });
    place(back, 'girder', 31838, gy(31838) + 16, 146, 107, { rot: 0.24, alpha: 0.90 });

    // 4. East hero flank (31900..32175): toppled sample rack, salvage crates & fallen beams
    //    sinking into silt beneath the dish, well below FULMAR_EAST_EXIT (32080, 7145) and
    //    interleaved cleanly with P12w's Sanctum approach flora without colliding.
    place(back, 'rack', 31918, gy(31918) + 14, 200, 144, { rot: 0.12 });
    place(back, 'crates', 31990, gy(31990) + 11, 140, 73, { rot: -0.06 });
    place(back, 'girder', 32024, gy(32024) + 14, 132, 96, { flipX: true, rot: -0.16, alpha: 0.94 });
    place(back, 'platesPipes', 32064, gy(32064) + 8, 94, 32, { rot: 0.05, alpha: 0.92 });
    place(back, 'salmonSponges', 32128, gy(32128) + 9, 68, 55, { flipX: true, alpha: 0.92 });
    place(back, 'platesPipes', 32174, gy(32174) + 7, 66, 22, { flipX: true, alpha: 0.78 });

    // 5. Front-layer pieces (in front of Fulmar's base plinth, still behind diver/creatures/pickups/UI):
    //    strictly small and low for clear phone readability.
    place(front, 'salmonSponges', 31332, gy(31332) + 10, 58, 47, { rot: -0.04 });
    place(front, 'glassSponges', 31424, gy(31424) + 9, 52, 42);
    place(front, 'ladder', 31526, gy(31526) + 17, 54, 76, { ax: 0.5, ay: 0.88, rot: 0.62, tint: 0xdcd6ca });
    place(front, 'platesPipes', 31618, gy(31618) + 8, 78, 26, { flipX: true, rot: -0.03 });
    place(front, 'glassSponges', 31772, gy(31772) + 9, 48, 39, { flipX: true });
    place(front, 'salmonSponges', 31868, gy(31868) + 10, 54, 44);

    this.fulmarDebrisFallbackBack.renderable = false;
    this.fulmarDebrisFallbackFront.renderable = false;
    this.fulmarGroundFallbackFront.renderable = false;
    this.fulmarDebrisPaintedBack.renderable = true;
    this.fulmarDebrisPaintedFront.renderable = true;
    this.fulmarGroundPaintedFront.renderable = true;
  }

  /** Procedural fallback (`?art=procedural`) for the Fulmar pale silt bed, shadow & debris (no Choir colours). */
  private buildFulmarFieldFallback(): void {
    const backG = new Graphics({ label: 'fulmarDebrisFallbackBackGfx' });
    const groundG = new Graphics({ label: 'fulmarGroundFallbackFrontGfx' });
    const frontG = new Graphics({ label: 'fulmarDebrisFallbackFrontGfx' });

    // Pale silt wash along the Fulmar trench floor (30720..32160).
    for (let x = 30720; x < 32160; x += 18) {
      const env = Math.min(1, (x - 30720) / 220) * Math.min(1, (32160 - x) / 220);
      backG.rect(x, gy(x) - 2, 19, 12).fill({ color: 0xbcae92, alpha: 0.14 + env * 0.24 });
    }
    // Simple fallen girders & anchor silhouette on the flanks.
    const drawBeam = (g: Graphics, x: number, dx: number, dy: number, w: number) => {
      const y = gy(x) + 4;
      g.moveTo(x, y).lineTo(x + dx, y + dy).stroke({ color: 0x4b463d, width: w, cap: 'butt' });
      g.moveTo(x, y - 2).lineTo(x + dx, y + dy - 2).stroke({ color: 0x7c6848, width: 2, alpha: 0.7 });
    };
    drawBeam(backG, 30920, 76, -34, 10);
    drawBeam(backG, 31235, 92, -62, 13);
    drawBeam(backG, 31820, 88, -56, 12);
    drawBeam(backG, 32010, -78, -42, 11);
    // West anchor silhouette.
    const ax = 31206;
    const ay = gy(ax) + 2;
    backG.moveTo(ax, ay - 6).lineTo(ax + 34, ay - 72).stroke({ color: 0x5d4c36, width: 7, cap: 'round' });
    backG.circle(ax + 38, ay - 78, 8).stroke({ color: 0x6f5a3e, width: 3 });
    backG.moveTo(ax - 24, ay - 26).quadraticCurveTo(ax, ay + 4, ax + 28, ay - 14).stroke({ color: 0x4b3d2c, width: 7, cap: 'round' });
    // East toppled rack & crate silhouettes.
    const rx = 31920;
    const ry = gy(rx) + 2;
    backG.roundRect(rx - 32, ry - 44, 64, 42, 4).stroke({ color: 0x685c48, width: 4 });
    backG.roundRect(31960, gy(31960) - 34, 52, 34, 3).fill({ color: 0x584d3b }).stroke({ color: 0x2c2822, width: 2 });
    // Pale glass sponge tufts & a couple of muted salmon sponge cushions.
    for (const [sx, h, salmon] of [[30988, 30, false], [31318, 38, false], [31424, 24, false], [31772, 22, false], [31868, 26, true], [32128, 30, true]] as const) {
      const y = gy(sx) + 2;
      const host = sx >= 31330 && sx <= 31880 ? frontG : backG;
      for (let k = -1; k <= 1; k++) {
        host.roundRect(sx + k * 7 - 3, y - h * (1 - Math.abs(k) * 0.2), 6, h * (1 - Math.abs(k) * 0.2), 3).fill({ color: 0xd8d0be, alpha: 0.85 });
      }
      if (salmon) host.ellipse(sx + 12, y - 9, 13, 9).fill({ color: 0xb66c5e, alpha: 0.88 });
    }
    // Foreground contact shadow under Fulmar base & pylons + small sunken ladder.
    groundG.ellipse(31610, TRENCH_Y.floor + 8, 310, 14).fill({ color: 0x0b1216, alpha: 0.52 });
    groundG.ellipse(31436, TRENCH_Y.floor + 6, 52, 12).fill({ color: 0x080e12, alpha: 0.45 });
    groundG.ellipse(31761, TRENCH_Y.floor + 6, 52, 12).fill({ color: 0x080e12, alpha: 0.45 });
    const lx = 31526;
    const ly = gy(lx) + 4;
    frontG.moveTo(lx - 18, ly).lineTo(lx + 14, ly - 32).moveTo(lx - 4, ly + 2).lineTo(lx + 26, ly - 28).stroke({ color: 0x5c4a38, width: 3.5 });
    for (let k = 1; k <= 3; k++) {
      const f = k / 4;
      frontG.moveTo(lx - 18 + 32 * f, ly - 32 * f).lineTo(lx - 4 + 30 * f, ly + 2 - 30 * f).stroke({ color: 0x7c6346, width: 2.5 });
    }

    this.fulmarDebrisFallbackBack.addChild(backG);
    this.fulmarGroundFallbackFront.addChild(groundG);
    this.fulmarDebrisFallbackFront.addChild(frontG);
  }

  setCleft(open: boolean): void {
    this.plug.visible = this.plugGlow.visible = !open;
  }
  setFulmar(open: boolean): void {
    this.hatchShut.visible = !open;
    this.hatchOpen.visible = open;
  }
  setProbeLogs(taken: boolean): void {
    if (!this.probeBeacon) return;
    this.probeBeacon.taken = taken;
    this.probeBeacon.body.visible = !taken;
    this.probeBeacon.core.visible = !taken;
    this.probeBeacon.halo.visible = !taken;
    this.probeBeacon.ring.visible = !taken;
    if (taken) this.probeBeacon.light.intensity = 0;
  }
  setBuoySpool(taken: boolean): void {
    if (!this.buoyBeacon) return;
    this.buoyBeacon.taken = taken;
    this.buoyBeacon.core.visible = !taken;
    this.buoyBeacon.halo.visible = !taken;
    this.buoyBeacon.ring.visible = !taken;
    if (taken) this.buoyBeacon.light.intensity = 0;
  }

  update(time: number, viewX0: number, viewX1: number, motion: WaterMotion | undefined, diverX: number, diverY: number): void {
    for (const s of this.slices) s.obj.visible = s.x1 > viewX0 && s.x0 < viewX1;
    for (const s of this.specks) s.g.visible = s.x1 > viewX0 && s.x0 < viewX1;
    for (const animal of this.animals) {
      animal.view.visible = animal.x > viewX0 - 100 && animal.x < viewX1 + 100 && Math.abs(animal.y - diverY) < 1000;
      if (!animal.view.visible) continue;
      const flow = motion ? motion.sample(animal.x, animal.y - 15, this.plumeFlow).x / 70 : 0;
      const passing = Math.max(0, 1 - Math.hypot(animal.x - diverX, animal.y - diverY) / 110);
      animal.update(time, flow, passing);
    }
    for (const v of this.ventGlow) {
      const p = 0.8 + 0.2 * Math.sin(time * 1.7 + v.phase) + 0.08 * Math.sin(time * 7.3 + v.phase * 3);
      v.core.alpha = 0.7 + 0.3 * p;
      v.halo.alpha = 0.7 * p;
      v.light.intensity = 0.9 * p;
    }
    if (this.stationLamp) {
      const t = time % 3;
      const on = t < 0.25 ? 1 : 0.15;
      this.stationLamp.core.alpha = on;
      this.stationLamp.halo.alpha = on;
      this.stationLamp.light.intensity = 0.9 * on;
    }
    if (this.probeBeacon && !this.probeBeacon.taken) {
      const pb = this.probeBeacon;
      const pulse = 0.55 + 0.45 * Math.sin(time * 4.2);
      const ping = (time * 0.72) % 1;
      pb.core.alpha = 0.75 + 0.25 * pulse;
      pb.halo.alpha = 0.55 + 0.45 * pulse;
      pb.light.intensity = 0.85 + 0.45 * pulse;
      pb.ring.clear().circle(pb.x, pb.y, 10 + ping * 44).stroke({ color: 0xffd268, width: 2.2 * (1 - ping * 0.5), alpha: (1 - ping) * 0.85 });
    }
    if (this.buoyBeacon && !this.buoyBeacon.taken) {
      const bb = this.buoyBeacon;
      const pulse = 0.5 + 0.5 * Math.sin(time * 3.6 + 1.1);
      const ping = ((time * 0.65) + 0.35) % 1;
      bb.core.alpha = 0.7 + 0.3 * pulse;
      bb.halo.alpha = 0.5 + 0.45 * pulse;
      bb.light.intensity = 0.75 + 0.35 * pulse;
      bb.ring.clear().circle(bb.x, bb.y, 8 + ping * 36).stroke({ color: 0xffd268, width: 1.8 * (1 - ping * 0.5), alpha: (1 - ping) * 0.75 });
    }
    // Shimmering plumes over the vents.
    const g = this.plumes.clear();
    for (const [i, s] of this.smoke.entries()) {
      s.layer.visible = s.x > viewX0 - 200 && s.x < viewX1 + 200 && Math.abs(s.top - diverY) < 1400;
      if (!s.layer.visible) continue;
      for (const [k, sp] of s.puffs.entries()) {
        const turn = time * 0.15 + k / PUFFS + i * 0.13;
        const f = turn % 1;
        const y = s.top - f * PLUME;
        const flow = motion ? motion.sample(s.x, y, this.plumeFlow).x : 0;
        // Out of the mouth thin and quick, then billowing wider as it rises and thins away.
        const wide = 26 + 118 * Math.pow(f, 0.75);
        const way = k % 2 ? -1 : 1;
        sp.position.set(s.x + Math.sin(time * 0.7 + k * 1.9 + f * 3) * (2 + f * 26) + flow * f * 0.48, y);
        sp.scale.set((wide / sp.texture.width) * way, wide / sp.texture.width);
        sp.rotation = way * (0.5 * Math.sin(k * 2.7 + i) + f * 0.9);
        sp.alpha = 0.42 * Math.min(1, f * 7) * Math.pow(1 - f, 1.2);
      }
      for (const [k, sp] of s.grains.entries()) {
        const f = (time * (0.28 + (k % 3) * 0.03) + k / GRAINS + i * 0.13) % 1;
        sp.position.set(s.x + Math.sin(time * 1.23 + k * 1.71 + f * 5) * (7 + f * 38), s.top - f * PLUME);
        sp.alpha = 0.4 * Math.sin(Math.PI * f);
      }
    }
    if (this.smoke.length) return;
    if (viewX1 < TR_VENTS[0].x - 400 || viewX0 > TR_VENTS[TR_VENTS.length - 1].x + 400) return;
    for (const [i, v] of TR_VENTS.entries()) {
      const top = gy(v.x) + 4 - v.h;
      if (motion) {
        for (let k = 0; k < 16; k++) {
          const f = (time * (0.28 + (k % 3) * 0.03) + k / 16 + i * 0.13) % 1;
          const y = top - f * 380;
          const flow = motion.sample(v.x, y, this.plumeFlow);
          const x = v.x + Math.sin(time * 1.23 + k * 1.71 + f * 5) * (7 + f * 38) + flow.x * f * 0.48;
          const spread = 7 + f * 26;
          const alpha = Math.sin(Math.PI * f) * (1 - f * 0.65);
          g.moveTo(x - spread, y + 11).bezierCurveTo(x + spread * 0.72, y + 4, x + spread * 1.18, y - 17, x + flow.x * 0.21, y - 24)
            .stroke({ color: 0xc4a68a, width: 3.5 + spread * 0.31, alpha: 0.13 * alpha, cap: 'round' });
          g.circle(x, y - 5, 1.8 + (k % 4) * 0.55).fill({ color: 0xe5bd90, alpha: 0.35 * alpha });
        }
        continue;
      }
      for (let k = 0; k < 9; k++) {
        const f = ((time * 0.35 + k / 9 + i * 0.13) % 1);
        const y = top - f * 360;
        const sway = Math.sin(time * 1.3 + k * 1.9 + i) * (6 + f * 30);
        const r = 10 + f * 40;
        g.ellipse(v.x + sway, y, r, r * 0.6).fill({ color: 0x9a8a78, alpha: 0.13 * (1 - f) });
      }
    }
  }
}
