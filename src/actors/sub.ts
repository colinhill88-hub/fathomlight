import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { mulberry32, WORLD_SEED } from '../rng';
import { groundY, isSolid, SEA_X0, WORLD_W } from '../world/terrain';
import type { Light } from '../fx/lighting';
import type { CreatureData, SubModule } from '../game/state';
import { SHRIMP_LIGHT } from '../game/riders';
import { RiderView } from './riders';
import { getPropArt } from '../art/propArt';
import { KS1_LIFT, KS1_SIZE, Vehicle3D, weldAt } from './vehicle3d';

/**
 * The submersible KS-1 (milestone 6), drawn with code and driven like a
 * heavy machine: it takes a moment to get going and to stop, the hull tilts
 * with the climb, and the thrusters (Boost) push it to about twice the
 * diver's speed for a short burst.
 *
 * The look: a copper and brass model after her painting, built by
 * scripts/build_ks1_hd.py and drawn by vehicle3d.ts, with Kestrel at the
 * controls in her big round window. Until it loads (or if it can't), the
 * painting stands in, and failing that this drawn body from milestone 12: the
 * new base kit's charcoal, chrome, neon lime glass and gold circuit lines on
 * a swept, flattened hull with a sharp bow; a bubble canopy with the pilot
 * (the explorer in their lime-glass helmet) visible inside; no propeller,
 * but a main ring thruster and a ventral nacelle whose lime exhaust burns
 * brighter with speed and flares with Boost; a swept dorsal fin with an edge
 * light and a red tail lamp. Fitted modules show
 * on the hull: a cargo pod under the belly, twin bow floodlights and a
 * folding grabber arm under the chin. Dents and cracks show as the hull
 * takes damage.
 *
 * Local space: (0, 0) is the middle of the hull, +x is the bow.
 */

const PAL = {
  steel: 0x5b6467,
  steelLight: 0x8a9496,
  steelDark: 0x3b4448,
  steelDeep: 0x262d30,
  yellow: 0xb8923f,
  yellowLight: 0xd0aa58,
  yellowDark: 0x7f6430,
  rust: 0xa8402e,
  rustDark: 0x6e2a1f,
  streak: 0x8a3a20,
  algae: 0x5e7a3c,
  algaeLight: 0x8aa154,
  glass: 0x86b3ae,
  brass: 0xa88a4a,
  visor: 0xb6e23a,
  skin: 0x9a7058,
  charcoal: 0x2c2f31,
  // After milestone 12: the new base kit's colours (docs/art/kit2): charcoal hull, chrome, neon lime glass, gold lines.
  hull: 0x2c3236,
  hullHi: 0x4a545a,
  hullDark: 0x1e2326,
  hullDeep: 0x121618,
  chrome: 0xa4b0b7,
  chromeHi: 0xe4ecf0,
  lime: 0xc6f03a,
};

/** The hull's outline: a sharp bow, a long swept back and a deep keel (inside the old capsule's footprint). */
function hullPath(): number[] {
  const pts: number[] = [];
  const top: [number, number][] = [
    [HX1 + 10, 6],
    [HX1 - 16, -5],
    [80, -15],
    [40, -23],
    [-4, -30],
    [-44, -34],
    [-82, -27],
    [HX0 + 2, -14],
  ];
  const bottom: [number, number][] = [
    [HX0 - 2, 16],
    [-78, 28],
    [-24, HY1 + 2],
    [36, HY1 + 2],
    [84, 26],
    [HX1 - 2, 15],
  ];
  const curve = (ps: [number, number][]) => {
    for (let i = 0; i < ps.length - 1; i++) {
      const [x0, y0] = ps[Math.max(0, i - 1)];
      const [x1, y1] = ps[i];
      const [x2, y2] = ps[i + 1];
      const [x3, y3] = ps[Math.min(ps.length - 1, i + 2)];
      for (let t = 0; t < 1; t += 0.125) {
        const t2 = t * t;
        const t3 = t2 * t;
        pts.push(
          0.5 * (2 * x1 + (-x0 + x2) * t + (2 * x0 - 5 * x1 + 4 * x2 - x3) * t2 + (-x0 + 3 * x1 - 3 * x2 + x3) * t3),
          0.5 * (2 * y1 + (-y0 + y2) * t + (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 + (-y0 + 3 * y1 - 3 * y2 + y3) * t3),
        );
      }
    }
    const [lx, ly] = ps[ps.length - 1];
    pts.push(lx, ly);
  };
  curve(top);
  curve(bottom);
  return pts;
}

/** The bubble canopy: swept back, tallest just behind the middle of the cabin. */
function canopyPath(): number[] {
  const { x, y } = DOME;
  const pts: number[] = [];
  const bez = (p0: number[], p1: number[], p2: number[], p3: number[]) => {
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const u = 1 - t;
      pts.push(
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      );
    }
  };
  // A teardrop: a rounded back, the crown over the pilot's head, and a long raked windscreen.
  bez([x - 40, y + 2], [x - 40, y - 28], [x - 22, y - 44], [x + 2, y - 44]);
  bez([x + 2, y - 44], [x + 24, y - 44], [x + 44, y - 20], [x + 58, y + 2]);
  return pts;
}

/** A gold circuit line, like the etching on the diver's suit. */
function goldLine(g: Graphics, pts: [number, number][], w: number): void {
  g.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) g.lineTo(x, y);
  g.stroke({ color: 0xb08a2a, width: w, alpha: 0.85 });
}

/** Hull capsule: x from -108 to 110, y from -24 to 34. */
const HX0 = -108;
const HX1 = 110;
const HY0 = -24;
const HY1 = 34;
/** Where the hull's yellow paint meets the steel belly. */
const BELT = 8;
/** The dome: centre and radius (it sits on a collar ring on the hull top). */
const DOME = { x: 40, y: -26, r: 38 };
/** The grabber arm's shoulder, under the bow. */
const SHOULDER = { x: 72, y: 32 };
const UPPER = 30;
const FORE = 28;

let rand = mulberry32(1);
const R = (a: number, b: number) => a + rand() * (b - a);

/** The same outline with y pushed into [lo, hi]: the part of the hull above or below a line. */
function clampY(pts: number[], lo: number, hi: number): number[] {
  return pts.map((v, i) => (i % 2 ? Math.max(lo, Math.min(hi, v)) : v));
}

function rivets(g: Graphics, x0: number, y0: number, x1: number, y1: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    g.circle(x, y, 1.4).fill({ color: 0x2f373a });
    g.circle(x - 0.4, y - 0.5, 0.6).fill({ color: 0xd0d6d6, alpha: 0.7 });
  }
}

function dab(g: Graphics, x: number, y: number, rx: number, ry: number, color: number, alpha: number): void {
  g.ellipse(x, y, rx, ry).fill({ color, alpha: alpha * 0.5 });
  g.ellipse(x, y, rx * 0.65, ry * 0.65).fill({ color, alpha: alpha * 0.6 });
}

function stencil(text: string, x: number, y: number, size: number): Text {
  const t = new Text({
    text,
    style: { fontFamily: 'Courier New, monospace', fontSize: size, fontWeight: 'bold', fill: 0xd8e2e4, letterSpacing: 0.6 },
    resolution: 6,
  });
  t.anchor.set(0.5);
  t.position.set(x, y);
  t.alpha = 0.5;
  return t;
}

export interface SubUpdate {
  /** Stick direction, -1..1. Zero when nobody is piloting. */
  moveX: number;
  moveY: number;
  /** Boost pressed this frame (thrusters). */
  boost: boolean;
  piloted: boolean;
  /** Ease into this spot (a dock's berth) and hold still there. */
  hold: { x: number; y: number } | null;
  /** Cruise and boost are multiplied by this (a riding dapple ray). */
  speed?: number;
}

export class Sub {
  /** Lit art, in the world. */
  readonly view = new Container();
  readonly emissive = new Container();
  readonly glow = new Container();
  /** Lights it casts on the scene (bow lamp or floodlights, cabin glow). */
  readonly lights: Light[] = [];

  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  face = 1;
  pitch = 0;
  /** Seconds of thruster burst left. */
  thrust = 0;
  /** True while near enough the surface to breathe through the snorkel. */
  surfaced = false;
  /** True while arcing through the air after a high-speed boosted surface breach. */
  breaching = false;
  /** Set for one frame (0..1) when the sub breaches out of the water or plunges back in. */
  splash = 0;
  /** True when this frame's splash is the downward dive re-entry into the water. */
  splashEntering = false;
  private breachCooldown = 0;

  private body = new Container();
  private model3d: Vehicle3D | null = null;
  private activeMods = new Set<string>();
  private eBody = new Container();
  private gBody = new Container();
  private faceAnim = 1;
  private time = 0;
  private prop = new Graphics();
  private propSpr?: Sprite;
  private wakeG = new Graphics();
  private wakeClock = 0;
  private wakePuffs: { x: number; y: number; vx: number; vy: number; r: number; life: number; max: number; silt: boolean }[] = [];
  /** After milestone 12: the thrusters' lime nozzles and exhaust, the lit side line and the fin's edge light. */
  private nozzle = new Graphics();
  private exhaust = new Graphics();
  private exhaustGlow = new Graphics();
  private sideLine = new Graphics();
  private sideGlow = new Graphics();
  private finEdge = new Graphics();
  private finGlow = new Graphics();
  private exhaustLight: Light = { x: 0, y: 0, radius: 200, intensity: 0, color: [0.78, 0.95, 0.35] };
  private dents = new Graphics();
  private domeCrack = new Graphics();
  private cargoG = new Container();
  private lightsG = new Container();
  private lightsE = new Container();
  private lightsGlow = new Container();
  private arm = new Container();
  private upperG = new Container();
  private foreG = new Container();
  private claw = new Graphics();
  private clawTop?: Sprite;
  private clawBot?: Sprite;
  private drillBitSpr?: Sprite;
  private navLens = new Graphics();
  private navHalo = new Graphics();
  private tailLamp = new Graphics();
  private tailHalo = new Graphics();
  private screen = new Graphics();
  private screenGlow = new Graphics();
  private portLit = new Graphics();
  private floodLens = new Graphics();
  private floodHalo = new Graphics();
  private frameMask = new Graphics();
  private scaffold = new Graphics();
  private seam = new Graphics();
  private seamGlow = new Graphics();
  private armAngles = { upper: 2.85, fore: -2.9 };
  private lampLight: Light = { x: 0, y: 0, radius: 520, intensity: 0, color: [1, 0.9, 0.74], coneCos: 0.88, coneSoft: 0.12, haze: 0.3, shadow: true };
  /** The pilot in the cabin, and how far in they are (0 = empty, 1 = seated). */
  private pilot = new Container();
  private pilotE = new Container();
  private pilotLevel = 0;
  /** Animated top conning-hatch lid (0 = closed, 1 = swung open while Kestrel climbs in/out). */
  hatchOpen = 0;
  private hatchLid = new Graphics();
  private cabinLight: Light = { x: 0, y: 0, radius: 150, intensity: 0, color: [1, 0.86, 0.6] };
  private lightLevel = 0;
  /** The creatures at her portholes, the riding shrimp's lantern and the riding eel's shock. */
  private riderView = new RiderView();
  private lanternLight: Light = { x: 0, y: 0, radius: SHRIMP_LIGHT.radius, intensity: 0, color: SHRIMP_LIGHT.color, haze: 0.18, shadow: true };
  private lanternLevel = 0;
  private shock = new Graphics();
  private shockLeft = 0;
  private wasFrame = false;

  constructor() {
    rand = mulberry32(WORLD_SEED ^ 0x5b1);
    this.view.addChild(this.wakeG, this.body);
    this.emissive.addChild(this.eBody);
    this.glow.addChild(this.gBody);
    const painted = getPropArt().vehicles.sub;
    if (painted) {
      const spr = new Sprite(painted);
      spr.anchor.set(0.5, 0.52);
      const sc = 248 / Math.max(1, painted.width);
      spr.scale.set(sc);
      spr.position.set(0, -4);
      const propTex = getPropArt().vehicles.sub_prop;
      if (propTex) {
        const psp = new Sprite(propTex);
        psp.anchor.set(0.82, 0.5);
        psp.position.set(-111, -1);
        psp.width = 20;
        psp.height = 28;
        this.propSpr = psp;
        this.prop.addChild(psp);
      }
      this.body.addChild(this.prop, spr);
      // Mount the real painted Kestrel (head + torso) strictly masked inside the glass nose canopy!
      const kArt = getPropArt().kestrel;
      const buildCanopyMask = () => {
        const m = new Graphics();
        // Exact interior dome contour above the lower brass cockpit sill (y <= 1) so Kestrel never clips outside.
        m.moveTo(46, 1)
          .lineTo(46, -24)
          .quadraticCurveTo(60, -37, 82, -33)
          .quadraticCurveTo(99, -24, 98, -2)
          .quadraticCurveTo(80, 4, 46, 1)
          .closePath()
          .fill({ color: 0xffffff });
        return m;
      };
      if (kArt.head) {
        const buildPaintedPilot = (target: Container, alpha = 1) => {
          const back = new Graphics();
          back.ellipse(70, -14, 18, 20).fill({ color: 0xe4ff9e, alpha: 0.14 * alpha });
          target.addChild(back);
          if (kArt.torso) {
            const tSpr = new Sprite(kArt.torso);
            tSpr.anchor.set(0.5, 0.5);
            const tsc = 20 / Math.max(1, kArt.torso.height);
            tSpr.scale.set(tsc);
            tSpr.position.set(65, -1);
            tSpr.alpha = alpha;
            target.addChild(tSpr);
          }
          const hSpr = new Sprite(kArt.head!);
          hSpr.anchor.set(0.5, 0.5);
          const hsc = 26 / Math.max(1, kArt.head!.height);
          hSpr.scale.set(hsc);
          hSpr.position.set(68, -16);
          hSpr.alpha = alpha;
          target.addChild(hSpr);
        };
        buildPaintedPilot(this.pilot, 1);
        buildPaintedPilot(this.pilotE, 0.52);
      } else {
        const drawSeatedPilot = (target: Container, alpha = 1) => {
          const p = target.addChild(new Graphics());
          const px = 66;
          const py = 2;
          p.ellipse(px + 6, py - 14, 20, 22).fill({ color: 0xe4ff9e, alpha: 0.16 * alpha });
          p.roundRect(px - 14, py - 14, 24, 14, 6).fill({ color: 0x3b4448, alpha });
          p.moveTo(px - 10, py - 10).lineTo(px + 6, py - 10).stroke({ color: 0xd4ad5a, width: 1.1, alpha: 0.85 * alpha });
          p.roundRect(px + 1, py - 9, 21, 5.5, 2.5).fill({ color: 0x9aa4a8, alpha });
          p.circle(px + 22, py - 6.2, 2.8).fill({ color: 0xc86442, alpha });
          p.roundRect(px - 10, py - 16, 18, 5, 2.5).fill({ color: 0xb8ccd8, alpha });
          const hx = px;
          const hy = py - 22;
          const k = 1.02;
          p.circle(hx, hy, 8 * k).fill({ color: 0xd9a788, alpha });
          p.moveTo(hx - 8 * k, hy - 1 * k).arc(hx, hy, 8 * k, Math.PI, -0.2).lineTo(hx + 2 * k, hy - 2 * k).closePath().fill({ color: 0x4a3426, alpha });
          p.poly([hx + 7 * k, hy - 1 * k, hx + 10.5 * k, hy + 2 * k, hx + 7.5 * k, hy + 3.5 * k]).fill({ color: 0xd9a788, alpha });
          p.circle(hx + 4.5 * k, hy - 1 * k, 1.2).fill({ color: 0x1a1410, alpha });
          p.moveTo(hx + 5 * k, hy + 5 * k).lineTo(hx + 8 * k, hy + 4.6 * k).stroke({ color: 0x5a3a30, width: 0.9, alpha });
          p.circle(hx + 1, hy, 12.2).fill({ color: PAL.visor, alpha: 0.24 * alpha });
          p.circle(hx + 1, hy, 12.2).stroke({ color: 0x9cc846, width: 1.4, alpha: 0.88 * alpha });
          p.circle(hx + 5.5, hy - 5, 2.5).fill({ color: 0xffffff, alpha: 0.55 * alpha });
        };
        drawSeatedPilot(this.pilot, 1);
        drawSeatedPilot(this.pilotE, 0.72);
      }
      const pMask = buildCanopyMask();
      const pEMask = buildCanopyMask();
      this.pilot.mask = pMask;
      this.pilotE.mask = pEMask;
      this.body.addChild(pMask, this.pilot);
      this.eBody.addChild(pEMask, this.pilotE);
      // Hinged brass conning-hatch lid on top of KS-1 (swings up during boarding/exit).
      const hatchTex = getPropArt().vehicles.sub_hatch;
      if (hatchTex) {
        const hsp = new Sprite(hatchTex);
        hsp.anchor.set(0.08, 0.72);
        hsp.width = 28;
        hsp.height = 10;
        this.hatchLid.addChild(hsp);
      } else {
        this.hatchLid.roundRect(-2, -5, 26, 6, 2.5).fill({ color: 0x3b4347 }).stroke({ color: 0xb89347, width: 1.4 });
        this.hatchLid.circle(20, -2, 1.8).fill({ color: 0xe6c87a });
      }
      this.hatchLid.position.set(-10, -45);
      this.hatchLid.visible = false;
      this.body.addChild(this.hatchLid);
      // Soft glass canopy sheen over the pilot so they sit genuinely inside the glass dome.
      const sheen = new Graphics();
      sheen.moveTo(68, -32).quadraticCurveTo(88, -22, 95, -4).stroke({ color: 0xffffff, width: 3.0, alpha: 0.28, cap: 'round' });
      this.body.addChild(sheen);
      this.navLens.circle(94, 24, 5).fill({ color: 0xffe8b0 });
      this.navHalo.circle(94, 24, 18).fill({ color: 0xffd280, alpha: 0.45 });
      this.tailLamp.circle(-84, -22, 2.2).fill({ color: 0xff4a3a });
      this.tailHalo.circle(-84, -22, 10).fill({ color: 0xff3a2a, alpha: 0.65 });
      this.drawModules();
      this.drawExtras();
    } else {
      this.drawStern();
      this.drawHull();
      this.drawCockpit();
      this.drawModules();
      this.drawExtras();
    }
    this.body.addChild(this.dents, this.domeCrack);
    this.drawDamage();
    this.body.addChild(this.frameMask);
    this.view.addChild(this.scaffold);
    this.model3d = Vehicle3D.forKS1();
    if (this.model3d) this.view.addChild(this.model3d.sprite);
    this.view.addChild(this.riderView.view);
    this.eBody.addChild(this.navLens, this.tailLamp, this.screen, this.portLit, this.lightsE, this.seam, this.nozzle, this.sideLine, this.finEdge, this.exhaust);
    this.gBody.addChild(this.navHalo, this.tailHalo, this.screenGlow, this.lightsGlow, this.seamGlow, this.sideGlow, this.finGlow, this.exhaustGlow);
    this.emissive.addChild(this.riderView.emissive, this.shock);
    this.glow.addChild(this.riderView.glow);
    this.lights.push(this.lampLight, this.cabinLight, this.exhaustLight, this.lanternLight);
  }

  // ---------------------------------------------------------------------------
  // Drawing (once)
  // ---------------------------------------------------------------------------

  private drawStern(): void {
    // After milestone 12 (Colin: "make it look cooler"): no propeller. A main
    // ring thruster at the stern and a ventral nacelle under the hull, both
    // with lime nozzles that burn brighter with speed (drawn each frame).
    const g = new Graphics();
    // Swept dorsal fin with a lime edge light and the red tail lamp at its tip.
    g.poly([-40, -24, -70, -22, -104, -52, -112, -50, -96, -20]).fill({ color: PAL.hull });
    g.poly([-40, -24, -104, -52, -108, -51, -50, -25]).fill({ color: PAL.hullHi, alpha: 0.7 });
    goldLine(g, [[-52, -24], [-78, -28], [-98, -44]], 1.4);
    this.finEdge.poly([-42, -25, -104, -53, -103, -55, -41, -27]).fill({ color: PAL.lime, alpha: 0.85 });
    this.finGlow.poly([-42, -24, -104, -52, -100, -58, -40, -30]).fill({ color: PAL.lime, alpha: 0.35 });
    g.circle(-108, -51, 3.2).fill({ color: PAL.chrome });
    this.tailLamp.circle(-108, -51, 2.2).fill({ color: 0xff4a3a });
    this.tailHalo.circle(-108, -51, 10).fill({ color: 0xff3a2a, alpha: 0.7 });
    // Stern stabiliser fins, low and swept.
    g.poly([-88, 24, -60, 26, -116, 44, -124, 40]).fill({ color: PAL.hullDark });
    g.poly([-88, 24, -116, 44, -120, 43, -92, 24]).fill({ color: PAL.hullHi, alpha: 0.5 });
    // The main ring thruster: a chrome-flanged housing with a dark throat.
    g.roundRect(HX0 - 20, -18, 26, 40, 9).fill({ color: PAL.hullDark });
    g.roundRect(HX0 - 20, -18, 26, 7, 4).fill({ color: PAL.hullHi, alpha: 0.6 });
    for (const fx of [HX0 - 20, HX0 - 4]) {
      g.roundRect(fx, -20, 5, 44, 2.5).fill({ color: PAL.chrome });
      g.roundRect(fx, -20, 2, 44, 1).fill({ color: PAL.chromeHi, alpha: 0.7 });
    }
    g.ellipse(HX0 - 22, 2, 6, 17).fill({ color: 0x0a0e10 });
    this.nozzle.ellipse(HX0 - 22, 2, 4.2, 14).stroke({ color: PAL.lime, width: 2.2 });
    // The ventral nacelle under the hull: a long pod with chrome rings and its own nozzle.
    g.roundRect(-104, 26, 66, 20, 10).fill({ color: PAL.hullDark });
    g.poly([-44, 27, -26, 33, -26, 39, -44, 45]).fill({ color: PAL.hullDark });
    g.roundRect(-100, 27, 58, 5, 2.5).fill({ color: PAL.hullHi, alpha: 0.55 });
    for (const rx of [-96, -52]) {
      g.roundRect(rx, 24, 6, 24, 3).fill({ color: PAL.chrome });
      g.rect(rx + 1, 25, 1.6, 22).fill({ color: PAL.chromeHi, alpha: 0.6 });
    }
    goldLine(g, [[-88, 40], [-58, 40]], 1.2);
    g.ellipse(-106, 36, 4, 8).fill({ color: 0x0a0e10 });
    this.nozzle.ellipse(-106, 36, 3, 6.5).stroke({ color: PAL.lime, width: 1.8 });
    this.body.addChild(g);
    // The turbine fans in the nozzles turn with the thrust (redrawn each frame).
    this.body.addChild(this.prop);
  }

  private drawHull(): void {
    const g = new Graphics();
    // A swept, flattened hull: a sharp bow, a long back, a deep keel.
    const out = hullPath();
    g.poly(out).fill({ color: PAL.hull });
    // Lighter back, darker belly.
    g.poly(clampY(out, -40, -8)).fill({ color: PAL.hullHi, alpha: 0.55 });
    g.poly(clampY(out, -40, -18)).fill({ color: 0xffffff, alpha: 0.06 });
    g.poly(clampY(out, 18, 60)).fill({ color: PAL.hullDark, alpha: 0.85 });
    // The chrome belt flange along the side, with rivets, and a lime light line above it.
    g.poly(clampY(clampY(out, BELT - 2, BELT + 4), BELT - 2, BELT + 4)).fill({ color: PAL.chrome });
    g.rect(HX0 + 10, BELT - 2, HX1 - HX0 - 26, 1.2).fill({ color: PAL.chromeHi, alpha: 0.6 });
    rivets(g, HX0 + 14, BELT + 1, HX1 - 24, BELT + 1, 24);
    this.sideLine.rect(HX0 + 30, BELT - 6, HX1 - HX0 - 80, 1.6).fill({ color: PAL.lime, alpha: 0.9 });
    this.sideGlow.rect(HX0 + 26, BELT - 9, HX1 - HX0 - 74, 7).fill({ color: PAL.lime, alpha: 0.32 });
    // Panel seams, angled to follow the sweep.
    for (const sx of [-78, -34, 2]) {
      g.moveTo(sx, -22).lineTo(sx - 6, BELT - 3).stroke({ color: PAL.hullDeep, width: 1.1, alpha: 0.8 });
      g.moveTo(sx - 6, BELT + 5).lineTo(sx - 10, 30).stroke({ color: PAL.hullDeep, width: 1.1, alpha: 0.8 });
    }
    // Gold circuit etching, like the diver's suit.
    // A raised spine plate along the back, blending into the fin.
    g.poly([-96, -18, -60, -30, -10, -29, 20, -25, -10, -22, -60, -24]).fill({ color: PAL.hullHi, alpha: 0.75 });
    goldLine(g, [[-84, -14], [-56, -14], [-50, -20], [-8, -20]], 1.3);
    goldLine(g, [[-40, 20], [0, 20], [6, 16], [56, 16]], 1.2);
    for (const [cx, cy] of [[-56, -14], [0, 20]] as const) g.circle(cx, cy, 1.8).fill({ color: 0xd8a830 });
    // A swept chin plate under the bow, darker, for a wedge-shaped front.
    g.poly([HX1 - 4, 12, 70, 28, 30, 30, 60, 20]).fill({ color: PAL.hullDeep, alpha: 0.8 });
    // Side vents: lime-lit slots behind the canopy.
    for (let k = 0; k < 4; k++) {
      g.roundRect(-30 + k * 8, -2, 5, 9, 1.5).fill({ color: 0x0c1012 });
      this.portLit.roundRect(-29 + k * 8, 0, 3, 5, 1).fill({ color: PAL.lime, alpha: 0.8 });
    }
    // The bow: a chrome nose cap and a lime sensor eye.
    g.poly([HX1 - 10, -4, HX1 + 8, 4, HX1 - 10, 14]).fill({ color: PAL.chrome });
    g.poly([HX1 - 10, -4, HX1 + 8, 4, HX1 - 6, 2]).fill({ color: PAL.chromeHi, alpha: 0.6 });
    g.roundRect(HX1 - 22, 2, 14, 6, 3).fill({ color: 0x0a0e10 });
    this.navLens.roundRect(HX1 - 21, 3.2, 12, 3.6, 1.8).fill({ color: 0xe8ffb0 });
    this.navHalo.ellipse(HX1 - 12, 5, 18, 9).fill({ color: PAL.lime, alpha: 0.6 });
    // Hatch on the back behind the canopy, and a short sensor mast.
    g.roundRect(-14, HY0 - 4, 24, 6, 2).fill({ color: PAL.hullDark });
    g.roundRect(-14, HY0 - 4, 24, 2, 1).fill({ color: PAL.chrome, alpha: 0.8 });
    g.rect(-28, HY0 - 16, 3, 14).fill({ color: PAL.chrome });
    g.circle(-26.5, HY0 - 17, 2.6).fill({ color: PAL.hullDark });
    this.tailLamp.circle(-26.5, HY0 - 17, 1.4).fill({ color: 0xff4a3a });
    // Landing skids: chrome struts and a charcoal rail.
    for (const sx of [-6, 62]) g.rect(sx - 2, 28, 4, 18).fill({ color: PAL.chrome });
    g.roundRect(-14, HY1 + 10, 90, 5, 2.5).fill({ color: PAL.hullDark });
    g.roundRect(-14, HY1 + 10, 90, 1.5, 1).fill({ color: PAL.chromeHi, alpha: 0.4 });
    // A little wear: fine scratches, and a hint of growth along the keel.
    for (let i = 0; i < 18; i++) {
      const x = R(HX0 + 14, HX1 - 20);
      const y = R(-18, 26);
      const a = R(-0.5, 0.5);
      const l = R(4, 10);
      g.moveTo(x, y).lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l).stroke({ color: 0xd8dcd6, width: 0.6, alpha: R(0.1, 0.25) });
    }
    for (let i = 0; i < 10; i++) dab(g, R(-60, 80), R(28, 32), R(2, 5), R(1, 2), rand() < 0.6 ? PAL.algae : PAL.algaeLight, 0.5);
    this.body.addChild(g);
    this.stencils.push(stencil('KS-1', -52, 2, 10), stencil('KESTREL', -52, 12, 4.5));
    this.body.addChild(...this.stencils);
  }

  private drawCockpit(): void {
    let g = new Graphics();
    const { x, y } = DOME;
    // A swept bubble canopy in neon lime glass, in a chrome frame.
    const canopy = canopyPath();
    g.poly(canopy).fill({ color: 0x0e1a1c, alpha: 0.9 });
    // The seat back.
    g.roundRect(x - 26, y - 30, 9, 29, 3).fill({ color: 0x4a1c18 });
    g.roundRect(x - 26, y - 30, 3, 29, 1).fill({ color: 0xffffff, alpha: 0.1 });
    this.body.addChild(g);
    g = this.pilot.addChild(new Graphics());
    g.roundRect(x - 16, y - 13, 24, 13, 6).fill({ color: PAL.charcoal });
    g.moveTo(x - 12, y - 9).lineTo(x + 5, y - 9).stroke({ color: PAL.brass, width: 0.7, alpha: 0.6 });
    g.roundRect(x - 1, y - 8, 21, 5, 2.5).fill({ color: 0x7c8487 });
    g.circle(x + 20, y - 5.5, 2.6).fill({ color: PAL.rust });
    g.roundRect(x - 12, y - 15, 18, 5, 2.5).fill({ color: 0x9fb2c0 });
    const k = 0.82;
    const hx = x - 3;
    const hy = y - 23;
    g.circle(hx, hy, 8 * k).fill({ color: PAL.skin });
    g.moveTo(hx - 8 * k, hy - 1 * k).arc(hx, hy, 8 * k, Math.PI, -0.2).lineTo(hx + 2 * k, hy - 2 * k).closePath().fill({ color: 0x3a2a20 });
    g.poly([hx + 7 * k, hy - 1 * k, hx + 10.5 * k, hy + 2 * k, hx + 7.5 * k, hy + 3.5 * k]).fill({ color: PAL.skin });
    g.circle(hx + 4.5 * k, hy - 1 * k, 0.9).fill({ color: 0x1a1410 });
    g.moveTo(hx + 5 * k, hy + 5 * k).lineTo(hx + 8 * k, hy + 4.6 * k).stroke({ color: 0x5a3a30, width: 0.7 });
    g.circle(hx + 1, hy, 10.5).fill({ color: PAL.visor, alpha: 0.32 });
    g.circle(hx + 1, hy, 10.5).stroke({ color: 0x6a8a2a, width: 1.1, alpha: 0.8 });
    g.poly([hx - 7.5, hy - 7.5, hx + 3.5, hy - 11.5, hx + 8.5, hy - 9, hx - 3.5, hy - 13]).fill({ color: PAL.visor, alpha: 0.55 });
    g.circle(hx + 4.5, hy - 4, 2).fill({ color: 0xffffff, alpha: 0.35 });
    this.body.addChild(this.pilot);
    g = new Graphics();
    // The flight console with its lime screen.
    g.roundRect(x + 18, y - 18, 18, 18, 3).fill({ color: PAL.hullDark });
    this.screen.roundRect(x + 21, y - 15, 12, 6, 1).fill({ color: 0xd8ff8a, alpha: 0.9 });
    this.screen.circle(x + 24, y - 5, 1.2).fill({ color: 0xffc040 });
    this.screen.circle(x + 29, y - 5, 1.2).fill({ color: 0xff5a4a });
    this.screenGlow.roundRect(x + 14, y - 22, 28, 22, 6).fill({ color: PAL.lime, alpha: 0.3 });
    // The glass: lime-tinted, with a chrome frame, one rib and a long sheen.
    g.poly(canopy).fill({ color: PAL.lime, alpha: 0.16 });
    g.poly(canopy).stroke({ color: PAL.chrome, width: 2.6 });
    g.moveTo(x + 10, y - 43).quadraticCurveTo(x + 26, y - 30, x + 30, y).stroke({ color: PAL.chrome, width: 1.6, alpha: 0.85 });
    g.moveTo(x - 30, y - 20).quadraticCurveTo(x - 18, y - 38, x + 2, y - 40).stroke({ color: 0xffffff, width: 3, alpha: 0.32 });
    g.moveTo(x + 34, y - 26).quadraticCurveTo(x + 44, y - 16, x + 50, y - 6).stroke({ color: 0xffffff, width: 1.5, alpha: 0.28 });
    // Chrome sill where the canopy meets the hull.
    g.roundRect(x - 42, y - 2, 102, 5, 2.5).fill({ color: PAL.chrome });
    g.roundRect(x - 42, y - 2, 102, 1.8, 1).fill({ color: PAL.chromeHi, alpha: 0.7 });
    this.body.addChild(g);
  }

  private drawModules(): void {
    const IRON = 0x343d41;
    const IRON_DARK = 0x20272a;
    const IRON_HI = 0x677479;
    const BRASS_M = 0xb59146;
    const BRASS_HI = 0xe2c374;
    const BRASS_DK = 0x6c5324;
    const INK = 0x151b1e;

    // 1. Cargo bay: weathered riveted gunmetal & tarnished-brass belly pressure pod tucked cleanly aft of the arm.
    const vArt = getPropArt().vehicles;
    const cx0 = -64;
    const cy0 = HY1 + 2;
    const cw = 72;
    const ch = 15;
    if (vArt.sub_cargo) {
      const csp = new Sprite(vArt.sub_cargo);
      csp.anchor.set(0.5, 0.28);
      csp.position.set(-28, 30);
      csp.width = 66;
      csp.height = 18;
      this.cargoG.addChild(csp);
    } else {
      const c = new Graphics();
      // Recessed hull shadow behind the cargo pod.
      c.roundRect(cx0 - 1, cy0 - 2, cw + 2, ch + 3, 6).fill({ color: INK, alpha: 0.45 });
      // Riveted gunmetal drum body.
      c.roundRect(cx0, cy0, cw, ch, 6).fill({ color: IRON }).stroke({ color: INK, width: 1.5 });
      c.roundRect(cx0 + 2, cy0 + 1.5, cw - 4, 4.5, 2.5).fill({ color: IRON_HI, alpha: 0.42 });
      c.roundRect(cx0 + 2, cy0 + ch - 4.5, cw - 4, 3, 2).fill({ color: IRON_DARK, alpha: 0.65 });
      // Tarnished-brass keel clamping straps with bolt heads.
      for (const sx of [cx0 + 11, cx0 + cw - 17]) {
        c.roundRect(sx, cy0 - 3, 6.5, ch + 5, 2).fill({ color: BRASS_M }).stroke({ color: INK, width: 1.1 });
        c.rect(sx + 1.2, cy0 - 2, 1.8, ch + 3).fill({ color: BRASS_HI, alpha: 0.65 });
        c.circle(sx + 3.2, cy0 + 2.5, 1.1).fill({ color: BRASS_DK });
        c.circle(sx + 3.2, cy0 + ch - 2.5, 1.1).fill({ color: BRASS_DK });
      }
      // Recessed side hatch seam & brass latch clasps.
      c.roundRect(cx0 + 21, cy0 + 3, cw - 42, ch - 6, 2).stroke({ color: IRON_DARK, width: 1.1 });
      c.rect(cx0 + cw / 2 - 4, cy0 + 5, 8, 5).fill({ color: BRASS_M }).stroke({ color: INK, width: 0.8 });
      rivets(c, cx0 + 22, cy0 + 2.2, cx0 + cw - 22, cy0 + 2.2, 4);
      const cs = stencil('CARGO', cx0 + cw / 2, cy0 + ch - 3.6, 3.2);
      this.stencils.push(cs);
      this.cargoG.addChild(c, cs);
    }
    this.body.addChild(this.cargoG);

    // 2. Floodlights: twin vintage brass-bezel marine searchlight canisters above & below the bow dome.
    const f = new Graphics();
    for (const [lx, ly, rad] of [
      [52, -35, 5.5],
      [84, 21, 5.2],
    ] as const) {
      if (vArt.sub_floodlight) {
        const fsp = new Sprite(vArt.sub_floodlight);
        fsp.anchor.set(0.45, 0.5);
        fsp.position.set(lx, ly);
        fsp.width = 24;
        fsp.height = rad * 2.5;
        this.lightsG.addChild(fsp);
      } else {
        // Bolted iron mounting bracket.
        f.roundRect(lx - 10, ly - rad * 0.75, 12, rad * 1.5, 2.5).fill({ color: IRON_DARK }).stroke({ color: INK, width: 1.2 });
        // Tapered gunmetal lamp housing.
        f.roundRect(lx - 4, ly - rad, 13, rad * 2, 3).fill({ color: IRON }).stroke({ color: INK, width: 1.3 });
        f.rect(lx - 2, ly - rad + 1.2, 9, 2.2).fill({ color: IRON_HI, alpha: 0.55 });
        // Tarnished-brass lens bezel ring & guard bars.
        f.roundRect(lx + 7, ly - rad - 1, 4.5, rad * 2 + 2, 1.5).fill({ color: BRASS_M }).stroke({ color: INK, width: 1.1 });
        f.rect(lx + 8, ly - rad, 1.4, rad * 2).fill({ color: BRASS_HI, alpha: 0.7 });
      }
      this.floodLens.ellipse(lx + 11.5, ly, 2.4, rad * 0.78).fill({ color: 0xfff6d8 });
      this.floodHalo.ellipse(lx + 18, ly, 18, rad * 1.9).fill({ color: 0xffebb0, alpha: 0.65 });
    }
    this.lightsG.addChild(f);
    this.lightsE.addChild(this.floodLens);
    this.lightsGlow.addChild(this.floodHalo);
    this.body.addChild(this.lightsG);

    // 3. Grabber arm: articulated tarnished-brass & weathered-iron hydraulic manipulator arm.
    const sh = new Graphics();
    // Bolted cast-iron & brass shoulder turret housing.
    sh.roundRect(SHOULDER.x - 12, SHOULDER.y - 7, 24, 14, 5).fill({ color: IRON }).stroke({ color: INK, width: 1.4 });
    sh.roundRect(SHOULDER.x - 10, SHOULDER.y - 5.5, 20, 3.5, 2).fill({ color: IRON_HI, alpha: 0.45 });
    sh.circle(SHOULDER.x, SHOULDER.y, 6.2).fill({ color: BRASS_M }).stroke({ color: INK, width: 1.3 });
    sh.circle(SHOULDER.x, SHOULDER.y, 2.6).fill({ color: IRON_DARK });
    sh.circle(SHOULDER.x - 1.4, SHOULDER.y - 1.4, 1.2).fill({ color: BRASS_HI, alpha: 0.8 });
    // Upper hydraulic boom segment.
    if (vArt.sub_arm_upper) {
      const usp = new Sprite(vArt.sub_arm_upper);
      usp.anchor.set(0.12, 0.45);
      usp.width = UPPER + 10;
      usp.height = 14;
      this.upperG.addChild(usp);
    } else {
      const up = new Graphics();
      up.roundRect(-3, -4.5, UPPER + 5, 9, 3.5).fill({ color: IRON }).stroke({ color: INK, width: 1.3 });
      up.roundRect(-1, -3.5, UPPER + 1, 2.4, 1.2).fill({ color: IRON_HI, alpha: 0.5 });
      up.roundRect(4, 1.4, UPPER - 9, 3.4, 1.5).fill({ color: BRASS_M }).stroke({ color: INK, width: 0.9 });
      up.rect(6, 2.1, UPPER - 13, 1).fill({ color: BRASS_HI, alpha: 0.7 });
      up.circle(UPPER, 0, 4.8).fill({ color: BRASS_M }).stroke({ color: INK, width: 1.2 });
      up.circle(UPPER, 0, 1.8).fill({ color: IRON_DARK });
      this.upperG.addChild(up);
    }
    // Forearm piston segment.
    if (vArt.sub_arm_fore) {
      const fsp = new Sprite(vArt.sub_arm_fore);
      fsp.anchor.set(0.08, 0.5);
      fsp.width = FORE + 8;
      fsp.height = 11;
      this.foreG.addChild(fsp, this.claw);
    } else {
      const fo = new Graphics();
      fo.roundRect(-2, -3.5, FORE + 3, 7, 2.8).fill({ color: IRON }).stroke({ color: INK, width: 1.2 });
      fo.roundRect(0, -2.5, FORE - 1, 1.8, 0.9).fill({ color: IRON_HI, alpha: 0.48 });
      fo.roundRect(3, 0.8, FORE - 7, 2.4, 1).fill({ color: BRASS_M }).stroke({ color: INK, width: 0.8 });
      fo.circle(0, 0, 2.2).fill({ color: IRON_DARK });
      this.foreG.addChild(fo, this.claw);
    }
    if (vArt.sub_claw_jaw) {
      const top = new Sprite(vArt.sub_claw_jaw);
      top.anchor.set(0.12, 0.3);
      top.width = 16;
      top.height = 9;
      top.position.set(2, -1);
      const bot = new Sprite(vArt.sub_claw_jaw);
      bot.anchor.set(0.12, 0.3);
      bot.width = 16;
      bot.height = 9;
      bot.scale.y *= -1;
      bot.position.set(2, 1);
      this.clawTop = top;
      this.clawBot = bot;
      this.claw.addChild(top, bot);
    }
    this.claw.position.set(FORE, 0);
    this.drawClaw(0);
    this.upperG.addChild(this.foreG);
    this.foreG.position.set(UPPER, 0);
    this.upperG.position.set(SHOULDER.x, SHOULDER.y);
    this.arm.addChild(sh, this.upperG);
    this.body.addChild(this.arm);
  }

  private drawClaw(open: number): void {
    const a = 0.28 + open * 0.52;
    if (this.clawTop && this.clawBot) {
      this.clawTop.rotation = -a;
      this.clawBot.rotation = a;
      return;
    }
    const g = this.claw.clear();
    // Brass wrist cuff & articulated curved bronze pincer jaws.
    g.roundRect(-3, -4.5, 7, 9, 2.2).fill({ color: 0xb59146 }).stroke({ color: 0x151b1e, width: 1.2 });
    g.circle(1, 0, 1.5).fill({ color: 0x20272a });
    for (const s of [-1, 1]) {
      const x1 = 4 + Math.cos(a * s) * 8.5;
      const y1 = Math.sin(a * s) * 8.5;
      g.moveTo(3, s * 2.2).lineTo(x1, y1).lineTo(x1 + 5.5, y1 - s * 3.2)
        .stroke({ color: 0x151b1e, width: 4.2, cap: 'round', join: 'round' });
      g.moveTo(3, s * 2.2).lineTo(x1, y1).lineTo(x1 + 5.5, y1 - s * 3.2)
        .stroke({ color: 0xc9a554, width: 2.3, cap: 'round', join: 'round' });
    }
  }

  private drawDamage(): void {
    const g = this.dents;
    for (let i = 0; i < 9; i++) {
      const x = R(HX0 + 20, HX1 - 24);
      const y = R(HY0 + 6, HY1 - 6);
      const rx = R(4, 9);
      g.ellipse(x, y, rx, rx * 0.6).fill({ color: PAL.steelDeep, alpha: 0.45 });
      g.ellipse(x - rx * 0.3, y - rx * 0.25, rx * 0.5, rx * 0.25).fill({ color: 0xffffff, alpha: 0.12 });
      g.moveTo(x - rx, y).lineTo(x - rx * 0.2, y + 1).stroke({ color: PAL.steelDeep, width: 0.8, alpha: 0.6 });
    }
    for (let i = 0; i < 5; i++) {
      let x = R(HX0 + 20, HX1 - 30);
      let y = R(HY0 + 4, HY1 - 8);
      g.moveTo(x, y);
      for (let j = 0; j < 4; j++) {
        x += R(3, 8);
        y += R(-4, 4);
        g.lineTo(x, y);
      }
      g.stroke({ color: 0x14181a, width: 1.1, alpha: 0.8 });
    }
    for (let i = 0; i < 8; i++) {
      const sx = R(HX0 + 20, HX1 - 20);
      g.moveTo(sx, R(HY0 + 6, BELT)).lineTo(sx + R(-1, 1), R(BELT + 6, HY1)).stroke({ color: PAL.streak, width: R(1, 2.2), alpha: 0.6 });
    }
    // A crack across the dome glass.
    const d = this.domeCrack;
    let x = DOME.x - 14;
    let y = DOME.y - 30;
    d.moveTo(x, y);
    for (let j = 0; j < 5; j++) {
      x += R(3, 7);
      y += R(2, 7);
      d.lineTo(x, y);
    }
    d.moveTo(DOME.x - 5, DOME.y - 22).lineTo(DOME.x - 14, DOME.y - 14).lineTo(DOME.x - 18, DOME.y - 6);
    d.stroke({ color: 0xe8f0ec, width: 1, alpha: 0.85 });
  }

  /** Which modules show on the hull. */
  setModules(mods: SubModule[]): void {
    this.cargoG.visible = mods.includes('cargo');
    this.lightsG.visible = this.lightsE.visible = this.lightsGlow.visible = mods.includes('lights');
    this.arm.visible = mods.includes('grabber');
    this.hasFlood = mods.includes('lights');
    // After milestone 12: the six new modules.
    this.afterburner = mods.includes('booster');
    this.boosterG.visible = this.boosterE.visible = this.afterburner;
    this.ballastG.visible = mods.includes('ballast');
    this.tractorG.visible = this.tractorE.visible = mods.includes('tractor');
    this.domeG.visible = this.domeE.visible = mods.includes('sdome');
    this.habitatG.visible = this.habitatE.visible = mods.includes('habitat');
    this.drillG.visible = mods.includes('drill');
    // Sync 3D KS-1 modular parts (keeping what setLook put on).
    const kept = ['Mod_Plating', 'Mod_Choir'].filter((m) => this.activeMods.has(m));
    this.activeMods.clear();
    for (const m of kept) this.activeMods.add(m);
    const map: Record<SubModule, string> = {
      cargo: 'Mod_Cargo', lights: 'Mod_Lights', grabber: 'Mod_Grabber',
      booster: 'Mod_Booster', sdome: 'Mod_SDome', tractor: 'Mod_Tractor',
      ballast: 'Mod_Ballast', habitat: 'Mod_Habitat', drill: 'Mod_Drill',
    };
    for (const m of mods) this.activeMods.add(map[m]);
  }

  /** After milestone 12: hull tiers that show on the hull: brass depth plating, then the Choir's pale stone after contact. */
  setLook(plating: boolean, choir: boolean): void {
    this.platingG.visible = plating;
    this.choirG.visible = this.choirE.visible = choir;
    if (plating) this.activeMods.add('Mod_Plating');
    else this.activeMods.delete('Mod_Plating');
    if (choir) this.activeMods.add('Mod_Choir');
    else this.activeMods.delete('Mod_Choir');
  }

  /** The drill bit spins while drilling. */
  drilling = false;
  /** Is the afterburner fitted? */
  afterburner = false;
  private boosterG = new Graphics();
  private boosterE = new Graphics();
  private ballastG = new Graphics();
  private tractorG = new Graphics();
  private tractorE = new Graphics();
  private domeG = new Graphics();
  private domeE = new Graphics();
  private habitatG = new Graphics();
  private habitatE = new Graphics();
  private drillG = new Graphics();
  private drillSpin = new Graphics();
  private platingG = new Graphics();
  private choirG = new Graphics();
  private choirE = new Graphics();

  /** After milestone 12: draw the new modules and hull tiers once, styled in riveted gunmetal & tarnished brass. */
  private drawExtras(): void {
    const IRON = 0x343d41;
    const IRON_DARK = 0x20272a;
    const IRON_HI = 0x677479;
    const BRASS_M = 0xb59146;
    const BRASS_HI = 0xe2c374;
    const INK = 0x151b1e;

    const vArt = getPropArt().vehicles;
    // 1. Deep hull plating: riveted antique-brass armour plates bolted along the hull waist.
    const pl = this.platingG;
    if (vArt.sub_plating) {
      const psp = new Sprite(vArt.sub_plating);
      psp.anchor.set(0.5, 0.5);
      psp.position.set(-18, -3);
      psp.width = 88;
      psp.height = 16;
      psp.alpha = 0.92;
      pl.addChild(psp);
    } else {
      for (const [x0, w] of [[-76, 26], [-46, 28], [-14, 28], [18, 24]] as const) {
        pl.roundRect(x0, -16, w, 17, 2.5).fill({ color: 0x866832, alpha: 0.82 }).stroke({ color: INK, width: 1.2 });
        pl.roundRect(x0 + 1, -15, w - 2, 3, 1.2).fill({ color: BRASS_HI, alpha: 0.45 });
        pl.roundRect(x0 + 1, -2.5, w - 2, 2.5, 1).fill({ color: 0x3c2c12, alpha: 0.5 });
        rivets(pl, x0 + 3.5, -12, x0 + w - 3.5, -12, 3);
        rivets(pl, x0 + 3.5, -3, x0 + w - 3.5, -3, 3);
      }
    }
    // ...and after contact, pale Choir stone along the spine and keel, set with the Choir's colours.
    const ch = this.choirG;
    if (vArt.sub_choir_trim) {
      const csp = new Sprite(vArt.sub_choir_trim);
      csp.anchor.set(0.5, 0.5);
      csp.position.set(-26, -34);
      csp.width = 92;
      csp.height = 13;
      ch.addChild(csp);
    } else {
      ch.poly([-86, -22, -46, -34, 0, -33, 30, -28, 0, -29, -46, -30]).fill({ color: 0xc8cce0, alpha: 0.9 });
      ch.poly([-56, 32, 0, 38, 56, 34, 0, 35]).fill({ color: 0xc8cce0, alpha: 0.9 });
    }
    const choirDots: readonly [number, number, number][] = vArt.sub_choir_trim
      ? [[-52, -33, 0x5ff0ff], [-26, -35, 0xa27cff], [0, -34, 0xff5ad8]]
      : [[-56, -29, 0x5ff0ff], [-28, -31, 0xa27cff], [0, -31, 0xff5ad8], [-18, 35, 0x5ff0ff], [18, 35, 0xa27cff]];
    for (const [x, y, c] of choirDots) {
      this.choirE.circle(x, y, 2.2).fill({ color: c, alpha: 0.95 });
      this.choirE.circle(x, y, 6).fill({ color: c, alpha: 0.25 });
    }
    // 2. Afterburner: riveted gunmetal & brass auxiliary hydro-jet turbine mounted above the stern thruster.
    const b = this.boosterG;
    if (vArt.sub_booster) {
      const bsp = new Sprite(vArt.sub_booster);
      bsp.anchor.set(0.5, 0.5);
      bsp.position.set(-87, -18);
      bsp.width = 34;
      bsp.height = 17;
      bsp.rotation = -0.1;
      b.addChild(bsp);
      this.boosterE.ellipse(-103, -16, 2.2, 5).stroke({ color: PAL.lime, width: 1.6 });
    } else {
      b.roundRect(HX0 + 2, -36, 32, 16, 6).fill({ color: IRON }).stroke({ color: INK, width: 1.4 });
      b.roundRect(HX0 + 4, -34.5, 28, 4, 2).fill({ color: IRON_HI, alpha: 0.5 });
      b.roundRect(HX0, -38, 6, 20, 2.5).fill({ color: BRASS_M }).stroke({ color: INK, width: 1.2 });
      b.rect(HX0 + 1.5, -36.5, 1.6, 17).fill({ color: BRASS_HI, alpha: 0.65 });
      b.roundRect(HX0 + 20, -36, 4.5, 16, 1.5).fill({ color: BRASS_M }).stroke({ color: INK, width: 0.9 });
      b.ellipse(HX0 - 1, -28, 3.8, 7.5).fill({ color: 0x0a0e10 });
      this.boosterE.ellipse(HX0 - 1, -28, 2.8, 6).stroke({ color: PAL.lime, width: 1.8 });
    }
    // 3. Ballast trim pod: twin riveted brass-banded pressure cylinders tucked under the lower keel.
    const bl = this.ballastG;
    for (const x0 of [-68, -4]) {
      if (vArt.sub_ballast) {
        const blsp = new Sprite(vArt.sub_ballast);
        blsp.anchor.set(0.5, 0.5);
        blsp.position.set(x0 === -68 ? -46 : 4, 34);
        blsp.width = 44;
        blsp.height = 13;
        bl.addChild(blsp);
      } else {
        bl.roundRect(x0, HY1 + 15, 48, 11, 5.5).fill({ color: IRON }).stroke({ color: INK, width: 1.3 });
        bl.roundRect(x0 + 2, HY1 + 16.5, 44, 3, 1.5).fill({ color: IRON_HI, alpha: 0.45 });
        for (const sx of [x0 + 9, x0 + 36]) {
          bl.roundRect(sx, HY1 + 13.5, 4, 14, 1.5).fill({ color: BRASS_M }).stroke({ color: INK, width: 0.9 });
        }
        bl.roundRect(x0 + 20, HY1 + 17.5, 8, 5.5, 1.5).fill({ color: 0x9e3e2c }).stroke({ color: INK, width: 0.8 });
      }
    }
    // 4. Tractor beam: heavy brass-ringed parabolic emitter bell under the bow chin.
    const tr = this.tractorG;
    if (vArt.sub_tractor) {
      const tsp = new Sprite(vArt.sub_tractor);
      tsp.anchor.set(0.5, 0.5);
      tsp.position.set(88, 23.5);
      tsp.width = 30;
      tsp.height = 20;
      tr.addChild(tsp);
    } else {
      tr.roundRect(76, 17, 22, 13, 4.5).fill({ color: IRON }).stroke({ color: INK, width: 1.3 });
      tr.roundRect(92, 15.5, 6, 16, 2).fill({ color: BRASS_M }).stroke({ color: INK, width: 1.1 });
      tr.circle(99, 23.5, 5.5).fill({ color: IRON_DARK }).stroke({ color: BRASS_M, width: 1.6 });
    }
    this.tractorE.circle(99, 23.5, 3.6).fill({ color: PAL.lime });
    this.tractorE.circle(99, 23.5, 8.5).fill({ color: PAL.lime, alpha: 0.3 });
    // 5. Sonar dome: vintage brass-caged glass bathysphere turret tucked cleanly behind the conning tower.
    const d = this.domeG;
    if (vArt.sub_sonar_dome) {
      const dsp = new Sprite(vArt.sub_sonar_dome);
      dsp.anchor.set(0.5, 0.88);
      dsp.position.set(-30, -35);
      dsp.width = 24;
      dsp.height = 18;
      d.addChild(dsp);
    } else {
      d.roundRect(-52, HY0 - 15, 28, 7, 2.5).fill({ color: BRASS_M }).stroke({ color: INK, width: 1.3 });
      d.rect(-50, HY0 - 14, 24, 2).fill({ color: BRASS_HI, alpha: 0.6 });
      d.moveTo(-49, HY0 - 14).arc(-38, HY0 - 14, 11, Math.PI, 0).closePath().fill({ color: 0x102224, alpha: 0.92 });
      d.moveTo(-49, HY0 - 14).arc(-38, HY0 - 14, 11, Math.PI, 0).stroke({ color: BRASS_M, width: 1.8 });
      d.moveTo(-38, HY0 - 25).lineTo(-38, HY0 - 14).stroke({ color: BRASS_M, width: 1.2, alpha: 0.8 });
    }
    // 6. Habitat pod: riveted steel & brass dorsal observation cabin seated flush along the rear deck slope.
    const h = this.habitatG;
    if (vArt.sub_habitat) {
      const hsp = new Sprite(vArt.sub_habitat);
      hsp.anchor.set(0.5, 0.88);
      hsp.position.set(-54, -22);
      hsp.width = 50;
      hsp.height = 23;
      hsp.rotation = -0.14;
      h.addChild(hsp);
      for (const [px, py] of [[-61, -31], [-45, -33]] as const) {
        this.habitatE.circle(px, py, 2.4).fill({ color: 0xffd98a, alpha: 0.72 });
      }
    } else {
      h.roundRect(-82, HY0 - 27, 54, 21, 8).fill({ color: IRON }).stroke({ color: INK, width: 1.5 });
      h.roundRect(-80, HY0 - 25.5, 50, 5, 2.5).fill({ color: IRON_HI, alpha: 0.42 });
      h.roundRect(-57, HY0 - 27, 4, 21, 1).fill({ color: BRASS_M }).stroke({ color: INK, width: 0.9 });
      rivets(h, -76, HY0 - 23, -34, HY0 - 23, 5);
      for (const px of [-70, -42]) {
        h.circle(px, HY0 - 16, 5.4).fill({ color: BRASS_M }).stroke({ color: INK, width: 1.2 });
        h.circle(px, HY0 - 16, 3.4).fill({ color: 0x0c1012 });
        this.habitatE.circle(px, HY0 - 16, 3).fill({ color: 0xffd98a, alpha: 0.92 });
      }
    }
    // 7. Mineral drill nose: forged gunmetal & brass spiral auger drill head bolted to the lower bow.
    const dr = this.drillG;
    if (vArt.sub_drill_base) {
      const dbsp = new Sprite(vArt.sub_drill_base);
      dbsp.anchor.set(0.5, 0.5);
      dbsp.position.set(HX1 - 2, 5);
      dbsp.width = 18;
      dbsp.height = 28;
      dr.addChild(dbsp);
    } else {
      dr.roundRect(HX1 - 8, -8, 12, 26, 3.5).fill({ color: IRON_DARK }).stroke({ color: INK, width: 1.4 });
      dr.roundRect(HX1 - 3, -9, 6, 28, 2).fill({ color: BRASS_M }).stroke({ color: INK, width: 1.2 });
      dr.rect(HX1 - 1.5, -7.5, 1.8, 25).fill({ color: BRASS_HI, alpha: 0.65 });
    }
    if (vArt.sub_drill_bit) {
      const bit = new Sprite(vArt.sub_drill_bit);
      bit.anchor.set(0.04, 0.5);
      bit.position.set(HX1 + 3, 5);
      bit.width = 42;
      bit.height = 23;
      this.drillBitSpr = bit;
      dr.addChild(bit);
    } else {
      dr.poly([HX1 + 3, -6.5, HX1 + 42, 5, HX1 + 3, 16.5]).fill({ color: 0x5c686e }).stroke({ color: INK, width: 1.4 });
      dr.poly([HX1 + 3, -6.5, HX1 + 42, 5, HX1 + 10, 2]).fill({ color: 0x9aa6ac, alpha: 0.55 });
    }
    dr.addChild(this.drillSpin);
    // Seat hull-contour modules (booster, habitat, sonar dome, ballast, cargo) behind the painted hull so bases tuck cleanly in.
    if (vArt.sub) {
      this.body.addChildAt(this.cargoG, 0);
      this.body.addChildAt(bl, 0);
      this.body.addChildAt(b, 0);
      this.body.addChildAt(h, 0);
      this.body.addChildAt(d, 0);
      this.body.addChild(pl, ch, tr, dr);
    } else {
      this.body.addChild(pl, ch, b, bl, tr, d, h, dr);
    }
    this.eBody.addChild(this.choirE, this.boosterE, this.tractorE, this.domeE, this.habitatE);
    this.setLook(false, false);
    for (const g of [b, bl, tr, d, h, dr, this.boosterE, this.tractorE, this.domeE, this.habitatE]) g.visible = false;
  }
  private hasFlood = false;

  /** Where the claw tip is (world), for collecting. */
  /** The hatch on top of the hull/dome, where the diver climbs in and out. */
  hatchPoint(): { x: number; y: number } {
    if (this.model3d?.ready) return { x: this.x - this.face * 3, y: this.y - 72 };
    if (getPropArt().vehicles.sub) return { x: this.x + this.face * 4, y: this.y - 52 };
    return { x: this.x + this.face * DOME.x, y: this.y + DOME.y - DOME.r - 26 };
  }

  clawPoint(): { x: number; y: number } {
    return { x: this.x + this.face * 108, y: this.y + 62 };
  }

  /** Where the magnet (or the grabber's claw) draws loose material in from. */
  pullPoint(magnet: boolean): { x: number; y: number } {
    return { x: this.x + this.face * (magnet ? 22 : 106), y: this.y + (magnet ? 64 : 52) };
  }

  /** The scanner beam starts at the dome. */
  domePoint(): { x: number; y: number } {
    return { x: this.x + this.face * (DOME.x + 10), y: this.y + DOME.y - 14 };
  }

  /** The tip of the bow (for the scanner and the cave gate). */
  bowX(): number {
    return this.x + this.face * HX1;
  }

  // ---------------------------------------------------------------------------
  // Driving
  // ---------------------------------------------------------------------------

  private static readonly CRUISE = 330;
  private static readonly BOOST = 620;
  private static readonly BURST = 1.6;

  /**
   * Move the sub. Returns how hard it hit rock this frame (world units per
   * second along the hit; 0 for none), so the caller can dent the hull.
   */
  update(dt: number, inp: SubUpdate): number {
    this.time += dt;
    this.splash = 0;
    this.splashEntering = false;
    this.breachCooldown = Math.max(0, this.breachCooldown - dt);
    if (inp.boost && inp.piloted) this.thrust = Sub.BURST * (this.afterburner ? 3 : 1);
    this.thrust = Math.max(0, this.thrust - dt);
    let impact = 0;
    if (inp.hold) {
      // Docking: the clamps draw it into the berth.
      this.breaching = false;
      const k = 1 - Math.exp(-3 * dt);
      this.x += (inp.hold.x - this.x) * k;
      this.y += (inp.hold.y - this.y) * k;
      this.vx *= 1 - k;
      this.vy *= 1 - k;
    } else if (this.breaching) {
      // Mid-air whale/dolphin breach arc: weighty gravity, slight air drag, dramatic nose-up -> crest -> nose-down dive!
      this.vy += 800 * dt;
      this.vx *= Math.exp(-0.22 * dt);
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      if (this.vy > 0 && this.y >= 48) {
        this.breaching = false;
        this.breachCooldown = 0.85;
        this.vy = Math.max(this.vy * 0.65, 220);
        this.vx *= 0.92;
        this.splash = 1.0;
        this.splashEntering = true;
      }
      impact = this.collide();
    } else {
      const top = (this.thrust > 0 ? Sub.BOOST * (this.afterburner ? 1.5 : 1) : Sub.CRUISE) * (inp.speed ?? 1);
      const mx = inp.piloted ? inp.moveX : 0;
      const my = inp.piloted ? inp.moveY : 0;
      const push = Math.min(1, Math.hypot(mx, my));
      let wantX = mx * top;
      let wantY = my * top * 0.8;
      if (this.thrust > 0 && push < 0.2) wantX = this.face * top; // thrusters with no stick: straight ahead
      // Heavy: slow to speed up, slower still to stop.
      const k = 1 - Math.exp(-(push > 0.05 || this.thrust > 0 ? 1.15 : 0.55) * dt);
      this.vx += (wantX - this.vx) * k;
      this.vy += (wantY - this.vy) * k;
      // A gentle bob when idle.
      this.vy += Math.sin(this.time * 0.9) * 4 * dt * (1 - push);
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      // High-speed boosted ascent into open sky: launch into a dolphin breach!
      if (inp.piloted && this.thrust > 0 && this.y <= 78 && this.vy < -170 && this.breachCooldown <= 0) {
        const ab = this.afterburner ? 1.15 : 1;
        this.breaching = true;
        this.vy = Math.max(-540 * ab, Math.min(-390 * ab, this.vy * 1.28 - 95));
        const dir = Math.abs(mx) > 0.15 ? Math.sign(mx) : Math.abs(this.vx) > 40 ? Math.sign(this.vx) : this.face;
        this.vx = dir * Math.max(Math.abs(this.vx) * 1.05, 300 * ab);
        this.splash = 1.0;
        this.splashEntering = false;
      }
      impact = this.collide();
    }
    this.surfaced = this.y < 78;
    if (this.vx > 40) this.face = 1;
    else if (this.vx < -40) this.face = -1;
    this.faceAnim += (this.face - this.faceAnim) * Math.min(1, dt * 3.2);
    if (Math.abs(this.faceAnim) < 0.06) this.faceAnim = this.face * 0.06;
    const want = inp.hold
      ? 0
      : this.breaching
        ? Math.max(-0.72, Math.min(0.72, Math.atan2(this.vy, Math.abs(this.vx) + 70) * 0.95))
        : Math.max(-0.32, Math.min(0.32, Math.atan2(this.vy, Math.abs(this.vx) + 120) * 0.7));
    this.pitch += (want - this.pitch) * Math.min(1, dt * (this.breaching ? 6.5 : 2.5));
    return impact;
  }

  /** Keep the hull and dome out of rock, sliding along it. Returns the hardest hit speed. */
  private collide(): number {
    let impact = 0;
    const pts: [number, number][] = [];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      pts.push([Math.cos(a) * 118, 6 + Math.sin(a) * (Math.sin(a) > 0 ? 40 : 30)]);
    }
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI + (i / 6) * Math.PI;
      pts.push([DOME.x + Math.cos(a) * DOME.r, DOME.y + Math.sin(a) * DOME.r]);
    }
    for (let iter = 0; iter < 8; iter++) {
      let nx = 0;
      let ny = 0;
      let hits = 0;
      for (const [px, py] of pts) {
        const wx = this.x + px * this.face;
        const wy = this.y + py;
        if (isSolid(wx, wy)) {
          const l = Math.hypot(px * this.face, py - 6) || 1;
          nx -= (px * this.face) / l;
          ny -= (py - 6) / l;
          hits++;
        }
      }
      if (!hits) break;
      const l = Math.hypot(nx, ny) || 1;
      nx /= l;
      ny /= l;
      if (l < 0.01) ny = -1;
      this.x += nx * 3;
      this.y += ny * 3;
      const vn = this.vx * nx + this.vy * ny;
      if (vn < 0) {
        if (iter === 0) impact = Math.max(impact, -vn);
        this.vx -= nx * vn;
        this.vy -= ny * vn;
        // Scraping along rock slows it down.
        this.vx *= 0.92;
        this.vy *= 0.92;
      }
    }
    // The surface: the dome and snorkel may break it; during a boosted breach, the full hull arcs clear of the waves.
    const minY = this.breaching ? -260 : 62;
    if (this.y < minY) {
      this.y = minY;
      if (this.vy < 0) this.vy = 0;
    }
    this.x = Math.max(SEA_X0 + 140, Math.min(WORLD_W - 140, this.x));
    return impact;
  }

  // ---------------------------------------------------------------------------
  // Per-frame look
  // ---------------------------------------------------------------------------

  /**
   * frame: 0..1 while the drone is still welding it (null when built).
   * hull: 0..1 for dents. lightsOn: the bow lamp or floodlights.
   * reach: a world point the grabber is working at, or null.
   */
  draw(dt: number, o: { frame: number | null; hull: number; lightsOn: boolean; piloted: boolean; occupied: boolean; reach: { x: number; y: number } | null; welding: boolean; riders?: CreatureData[]; lantern?: boolean }): void {
    // The pilot climbs down into the seat after boarding, and up out of it when leaving.
    this.pilotLevel += ((o.occupied ? 1 : 0) - this.pilotLevel) * Math.min(1, dt * (o.occupied ? 4 : 7));
    this.pilot.visible = this.pilotE.visible = this.pilotLevel > 0.02;
    this.pilot.alpha = this.pilotE.alpha = Math.min(1, this.pilotLevel * 1.4);
    this.pilot.y = this.pilotE.y = (1 - this.pilotLevel) * -26;
    if (this.hatchLid.parent) {
      this.hatchLid.visible = this.hatchOpen > 0.02;
      this.hatchLid.rotation = -this.hatchOpen * 1.35;
    }
    for (const c of [this.body, this.eBody, this.gBody]) {
      c.scale.set(this.faceAnim, 1);
      c.rotation = this.pitch * Math.sign(this.faceAnim);
    }
    this.scaffold.scale.set(this.faceAnim, 1);
    for (const t of this.stencils) t.scale.x = Math.sign(this.faceAnim) || 1;
    this.view.position.set(this.x, this.y);
    this.emissive.position.set(this.x, this.y);
    this.glow.position.set(this.x, this.y);

    // A frame: she goes together inside a scaffold as the drone welds her (vehicle3d.ts BUILD_STEPS). The drawn hull
    // shows from the bottom up.
    const frame = o.frame;
    if (frame !== null) {
      this.wasFrame = true;
      this.body.mask = this.frameMask;
      const top = HY1 + 14 - (HY1 + 14 - (DOME.y - DOME.r - 30)) * frame;
      this.frameMask.clear().rect(-160, top, 320, 200).fill({ color: 0xffffff });
      this.scaffold.clear();
      for (const sx of [-120, -60, 0, 60, 120]) this.scaffold.rect(sx - 1.5, -70, 3, 120).fill({ color: 0x9aa3a5, alpha: 0.8 });
      for (const sy of [-70, -20, 48]) this.scaffold.rect(-122, sy - 1.5, 244, 3).fill({ color: 0x9aa3a5, alpha: 0.8 });
      this.scaffold.mask = null;
      this.seam.clear();
      this.seamGlow.clear();
      if (o.welding && frame > 0.003) {
        const flick = 0.7 + 0.3 * Math.sin(this.time * 37);
        if (this.model3d?.ready) {
          // One bright point, where the torch is.
          const [mx, my] = weldAt(frame);
          const at = this.model3d.at(mx, my, 0, KS1_SIZE);
          this.seam.circle(at.x, at.y - KS1_LIFT, 2.4).fill({ color: 0xfff0d0, alpha: 0.95 * flick });
          this.seamGlow.circle(at.x, at.y - KS1_LIFT, 20 + 8 * flick).fill({ color: 0xffb060, alpha: 0.35 * flick });
        } else {
          this.seam.rect(-112, top - 1, 224, 2).fill({ color: 0xffd090, alpha: 0.9 * flick });
          this.seamGlow.rect(-120, top - 4, 240, 8).fill({ color: 0xffb060, alpha: 0.5 * flick });
        }
      }
    } else if (this.wasFrame) {
      this.wasFrame = false;
      this.body.mask = null;
      this.frameMask.clear();
      this.scaffold.clear();
      this.seam.clear();
      this.seamGlow.clear();
    }
    // Thrusters: fans turn in the nozzles, and the exhaust burns lime, brighter and longer with speed and boost.
    const built = frame === null;
    const speed = Math.min(1, Math.hypot(this.vx, this.vy) / Sub.CRUISE);
    const burn = !built ? 0 : this.thrust > 0 ? 1 : o.piloted ? 0.28 + 0.5 * speed : 0.06;
    this.burn += (burn - this.burn) * Math.min(1, dt * 6);
    this.propAngle += dt * (built ? 2 + 26 * this.burn : 0);
    const pg = this.prop.clear();
    if (this.propSpr) {
      this.propSpr.height = 28 * (0.72 + 0.28 * Math.cos(this.propAngle * 2));
    } else if (getPropArt().vehicles.sub) {
      // Spinning tarnished-brass stern propeller on the painted KS-1.
      const px = -124;
      const py = -2;
      pg.rect(px - 2, py - 3.5, 10, 7).fill({ color: 0x5c4b28 }).stroke({ color: 0x1b1810, width: 1.2 });
      for (let i = 0; i < 3; i++) {
        const a = this.propAngle + (i / 3) * Math.PI * 2;
        const s = Math.sin(a);
        const h = Math.max(2.6, Math.abs(s) * 16.5);
        pg.ellipse(px - 3, py + s * 8.5, 3.2, h * 0.52)
          .fill({ color: s >= 0 ? 0xc4a054 : 0x7e6432 })
          .stroke({ color: 0x1b1810, width: 1.1 });
      }
      pg.circle(px - 2.5, py, 4.2).fill({ color: 0xdab86c }).stroke({ color: 0x1b1810, width: 1.2 });
    } else {
      for (const [nx, ny, rh] of [
        [HX0 - 21, 2, 12],
        [-105, 36, 5.5],
      ] as const) {
        for (let i = 0; i < 4; i++) {
          const a = this.propAngle + (i / 4) * Math.PI * 2;
          pg.rect(nx - 1, ny + Math.sin(a) * rh - 1, 2.4, 2.2).fill({ color: Math.cos(a) > 0 ? PAL.chrome : PAL.hullHi });
        }
      }
    }
    // Twin-stream stern bubble wake + seabed sand/silt puffs when skimming low over the ocean floor.
    if (built && this.y > 14) {
      this.wakeClock -= dt;
      if (this.wakeClock <= 0 && (this.burn > 0.12 || speed > 0.08)) {
        this.wakeClock = 0.04 + 0.09 * (1 - Math.min(1, this.burn));
        const wp = this.washPoint();
        const dir = -this.face;
        for (const spread of [-6, 6]) {
          this.wakePuffs.push({
            x: wp.x + (Math.random() - 0.5) * 6,
            y: wp.y + spread + (Math.random() - 0.5) * 4,
            vx: dir * (28 + speed * 85 + (this.thrust > 0 ? 70 : 0)) + (Math.random() - 0.5) * 16,
            vy: -12 - Math.random() * 18,
            r: 1.4 + Math.random() * 2.4,
            life: 0,
            max: 0.65 + Math.random() * 0.65,
            silt: false,
          });
        }
        // Kick up soft seabed silt puffs when flying close to the floor.
        const floorY = groundY(this.x);
        const clearance = floorY - this.y;
        if (clearance > 20 && clearance < 95 && speed > 0.12) {
          this.wakePuffs.push({
            x: this.x + dir * (20 + Math.random() * 45),
            y: floorY - 3,
            vx: dir * (18 + speed * 40) + (Math.random() - 0.5) * 20,
            vy: -14 - Math.random() * 16,
            r: 5 + Math.random() * 7,
            life: 0,
            max: 0.9 + Math.random() * 0.7,
            silt: true,
          });
        }
      }
    }
    const wg = this.wakeG.clear();
    for (let i = this.wakePuffs.length - 1; i >= 0; i--) {
      const p = this.wakePuffs[i];
      p.life += dt;
      if (p.life >= p.max) {
        this.wakePuffs.splice(i, 1);
        continue;
      }
      p.vx *= Math.exp(-dt * (p.silt ? 2.4 : 3.2));
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const frac = p.life / p.max;
      const px = p.x - this.view.x;
      const py = p.y - this.view.y;
      if (p.silt) {
        const rr = p.r * (0.8 + frac * 1.1);
        wg.circle(px, py, rr).fill({ color: 0x7c7458, alpha: (1 - frac) * 0.24 });
      } else {
        const a = (1 - frac) * 0.5;
        wg.circle(px, py, p.r).stroke({ color: 0xd8f4ec, width: 1, alpha: a });
        wg.circle(px - p.r * 0.3, py - p.r * 0.3, p.r * 0.32).fill({ color: 0xffffff, alpha: a * 0.85 });
      }
    }
    const ex = this.exhaust.clear();
    const eg = this.exhaustGlow.clear();
    const is3d = !!(this.model3d?.ready && frame === null);
    const exFade = is3d ? Math.max(0, (this.model3d!.profileFactor - 0.35) / 0.65) : 1;
    this.nozzle.alpha = built && !is3d ? 0.4 + 0.6 * Math.min(1, this.burn * 1.6) : 0;
    if (is3d && this.lightLevel > 0.02) {
      // Her chin lamp (the drill's collar covers it), and the two bowls beside it.
      const lit = this.lightLevel * (0.25 + 0.75 * exFade);
      const near = this.face >= 0 ? 1 : -1;
      const lamps: [number, number, number, number][] = this.activeMods.has('Mod_Drill') ? [] : [[0.965, -0.36, 0, 7]];
      if (this.hasFlood) lamps.push([0.80, -0.205, 0.6, 10], [0.80, -0.205, -0.6, 8]);
      for (const [mx, my, mz, r] of lamps) {
        // This layer is already turned with her, so undo the turn the model's own point carries.
        const at = this.model3d!.at(mx, my, mz * near, KS1_SIZE);
        const lx = at.x / (Math.abs(this.faceAnim) < 0.1 ? 0.1 * near : this.faceAnim);
        const ly = at.y - KS1_LIFT;
        ex.ellipse(lx, ly, r * 0.6, r).fill({ color: 0xfff0c4, alpha: 0.7 * lit });
        eg.circle(lx + 4, ly, r * 2.4).fill({ color: 0xffd280, alpha: 0.36 * lit });
      }
    }
    if (is3d && this.burn > 0.02 && exFade > 0.02) {
      // The propeller only stirs the water: a few pale threads streaming back.
      for (let i = 0; i < 5; i++) {
        const y = -8 + (i - 2) * 9 + Math.sin(this.time * 9 + i * 2.1) * 2.5;
        const L = (26 + 34 * this.burn) * (0.7 + 0.3 * Math.sin(this.time * 13 + i * 1.7));
        ex.moveTo(-122, y).quadraticCurveTo(-122 - L * 0.5, y + Math.sin(this.time * 11 + i) * 4, -122 - L, y * 0.7 - 2)
          .stroke({ color: 0xdff2ea, width: 1.8, alpha: 0.26 * this.burn * exFade, cap: 'round' });
      }
    }
    if (!is3d && this.burn > 0.02 && exFade > 0.02) {
      const flick = 0.85 + 0.15 * Math.sin(this.time * 41) + 0.08 * Math.sin(this.time * 17);
      const nozzles = [[HX0 - 24, 2, 11, 70], [-108, 36, 5, 40]] as const;
      for (const [nx, ny, h, len] of nozzles) {
        const L = len * (0.3 + this.burn) * flick;
        ex.poly([nx, ny - h, nx - L, ny, nx, ny + h]).fill({ color: PAL.lime, alpha: 0.55 * this.burn * exFade });
        ex.poly([nx, ny - h * 0.45, nx - L * 0.6, ny, nx, ny + h * 0.45]).fill({ color: 0xf4ffd0, alpha: 0.8 * this.burn * exFade });
        eg.ellipse(nx - L * 0.4, ny, L * 0.6 + 8, h * 1.8).fill({ color: PAL.lime, alpha: 0.45 * this.burn * exFade });
      }
    }
    // After milestone 12: the afterburner's own plume, the sonar dome's sweep and the drill's flutes.
    if (this.afterburner && this.burn > 0.02 && this.thrust > 0 && exFade > 0.02) {
      const L = 90 * this.burn * (0.85 + 0.15 * Math.sin(this.time * 37));
      const bx = is3d ? -120 : HX0 - 18;
      const by = is3d ? 4 : -29;
      const fire = is3d ? 0xff8a3c : PAL.lime;
      ex.poly([bx, by - 7, bx - L, by, bx, by + 7]).fill({ color: fire, alpha: 0.6 * exFade });
      ex.poly([bx, by - 3, bx - L * 0.6, by, bx, by + 3]).fill({ color: is3d ? 0xffe6b0 : 0xf4ffd0, alpha: 0.85 * exFade });
      eg.ellipse(bx - L * 0.4, by, L * 0.6 + 8, 12).fill({ color: fire, alpha: 0.4 * exFade });
    }
    if (this.domeE.visible) {
      const de = this.domeE.clear();
      const a = Math.PI + ((this.time * 2) % 1) * Math.PI;
      de.moveTo(-34, HY0 - 7).lineTo(-34 + Math.cos(a) * 9, HY0 - 7 + Math.sin(a) * 9).stroke({ color: 0x5fe0ff, width: 1.6 });
      de.circle(-34, HY0 - 7, 2).fill({ color: 0x5fe0ff });
    }
    if (this.drillG.visible) {
      const sp = this.drillSpin.clear();
      const k = (this.time * (this.drilling ? 14 : 1.5)) % 1;
      for (let i = 0; i < 4; i++) {
        const u = (i + k) / 4;
        const x = HX1 + 4 + u * 34;
        const hw = 11 * (1 - u);
        sp.moveTo(x, 5 - hw).lineTo(x + 4, 5 + hw).stroke({ color: PAL.hullDark, width: 1.4, alpha: 0.8 });
      }
    }
    const back = this.faceAnim >= 0 ? -1 : 1;
    this.exhaustLight.x = this.x + back * (HX1 + 40);
    this.exhaustLight.y = this.y + 6;
    // Only the jets of the booster light the water; the propeller has nothing to burn.
    this.exhaustLight.color = is3d ? [1, 0.6, 0.28] : [0.78, 0.95, 0.35];
    this.exhaustLight.intensity = is3d && !(this.afterburner && this.thrust > 0) ? 0 : 0.9 * this.burn;
    // The side line and fin edge glow while the sub is built (brighter with someone aboard).
    const live = built ? (o.piloted ? 1 : 0.45) : 0;
    this.sideLine.alpha = this.finEdge.alpha = live;
    this.sideGlow.alpha = this.finGlow.alpha = live * 0.9;

    // Damage shows as the hull wears.
    this.dents.alpha = Math.max(0, Math.min(1, (1 - o.hull) * 1.3));
    this.domeCrack.visible = o.hull < 0.35 && frame === null;

    // Lights.
    const on = frame === null && o.lightsOn && o.piloted ? 1 : 0;
    this.lightLevel += (on - this.lightLevel) * Math.min(1, dt * 8);
    const flood = this.hasFlood;
    const ang = this.pitch;
    const bow = { x: this.x + this.faceAnim * (HX1 - 2) * Math.cos(ang), y: this.y + (is3d ? 24 : 4) + HX1 * Math.sin(ang) * Math.sign(this.faceAnim) };
    const L = this.lampLight;
    L.x = bow.x;
    L.y = bow.y;
    L.dirX = this.face * Math.cos(ang + 0.08);
    L.dirY = Math.sin(ang + 0.08);
    L.radius = flood ? 1150 : 560;
    L.coneCos = flood ? 0.78 : 0.88;
    L.coneSoft = flood ? 0.2 : 0.12;
    L.haze = flood ? 0.42 : 0.3;
    L.intensity = (flood ? 2.1 : 1.15) * this.lightLevel;
    this.navLens.alpha = flood ? 0.3 : 0.25 + 0.75 * this.lightLevel;
    this.navHalo.alpha = flood ? 0 : this.lightLevel;
    this.floodLens.alpha = 0.3 + 0.7 * this.lightLevel;
    this.floodHalo.alpha = this.lightLevel;
    const cabin = frame === null ? (o.piloted ? 1 : 0.35) : 0;
    this.cabinLight.x = this.x + this.face * (is3d ? 56 : DOME.x);
    this.cabinLight.y = this.y + (is3d ? -20 : DOME.y - 10);
    this.cabinLight.intensity = 0.45 * cabin;
    this.screen.alpha = cabin * (0.85 + 0.15 * Math.sin(this.time * 5));
    this.screenGlow.alpha = cabin * 0.8;
    this.portLit.alpha = cabin * 0.8;
    const blink = (this.time % 2) < 0.2 ? 1 : 0.15;
    this.tailLamp.alpha = frame === null ? blink : 0;
    this.tailHalo.alpha = frame === null ? blink : 0;

    // Live 3D KS-1 (.glb) with all 10 modular upgrades + 3D seated Kestrel pilot inside the canopy!
    if (this.model3d?.ready) {
      this.body.visible = false;
      this.pilotE.visible = false;
      this.choirE.visible = false;
      this.navLens.alpha = 0;
      this.navHalo.alpha = 0;
      this.tailLamp.alpha = 0;
      this.tailHalo.alpha = 0;
      this.screen.alpha = 0;
      this.screenGlow.alpha = 0;
      this.portLit.alpha = 0;
      this.sideLine.alpha = 0;
      this.sideGlow.alpha = 0;
      this.finEdge.alpha = 0;
      this.finGlow.alpha = 0;
      this.seam.alpha = this.seamGlow.alpha = frame === null ? 0 : 1;
      this.nozzle.alpha = 0;
      this.lightsE.alpha = 0;
      this.lightsGlow.alpha = 0;
      this.domeE.alpha = 0;
      this.boosterE.alpha = 0;
      this.tractorE.alpha = 0;
      this.habitatE.alpha = 0;
      if (o.occupied) this.activeMods.add('Mod_Pilot');
      else this.activeMods.delete('Mod_Pilot');
      this.model3d.sprite.visible = true;
      this.model3d.sprite.y = -KS1_LIFT;
      this.drillAngle += dt * (this.drilling ? 16 : 0.6);
      this.model3d.render(dt, {
        face: this.face,
        pitch: this.pitch,
        size: KS1_SIZE,
        time: this.time,
        mods: this.activeMods,
        prop: this.propAngle * 0.5,
        drill: this.drillAngle,
        ...(frame !== null && { build: frame }),
      });
    } else if (this.model3d) {
      this.model3d.sprite.visible = false;
      this.body.visible = true;
      this.pilotE.visible = o.occupied && frame === null;
      this.choirE.visible = this.choirG.visible;
      this.seam.alpha = 1;
      this.seamGlow.alpha = 1;
      this.lightsE.alpha = 1;
      this.lightsGlow.alpha = 1;
      this.domeE.alpha = 1;
      this.boosterE.alpha = 1;
      this.tractorE.alpha = 1;
      this.habitatE.alpha = 1;
    }

    // Riders at the portholes (not while she is still a frame).
    this.riderView.update(dt, this.time, frame === null ? (o.riders ?? []) : [], this.faceAnim, this.pitch, o.lantern);
    this.lanternLevel += ((o.lantern ? 1 : 0) - this.lanternLevel) * Math.min(1, dt * 3);
    this.lanternLight.x = this.x;
    this.lanternLight.y = this.y;
    this.lanternLight.intensity = SHRIMP_LIGHT.intensity * this.lanternLevel * (0.96 + 0.04 * Math.sin(this.time * 3));
    this.drawShock(dt);

    // Grabber arm: folded under the chin, or reaching for what it is working on.
    let tu = 2.85;
    let tf = -2.9;
    let open = 0.2;
    if (o.reach && this.arm.visible) {
      // Two-bone reach in local space (ignoring the small tilt).
      const lx = (o.reach.x - this.x) * this.face - SHOULDER.x;
      const ly = o.reach.y - this.y - SHOULDER.y;
      const d = Math.max(8, Math.min(UPPER + FORE - 2, Math.hypot(lx, ly)));
      const base = Math.atan2(ly, lx);
      const cosA = (UPPER * UPPER + d * d - FORE * FORE) / (2 * UPPER * d);
      const a = Math.acos(Math.max(-1, Math.min(1, cosA)));
      tu = base - a;
      const cosB = (UPPER * UPPER + FORE * FORE - d * d) / (2 * UPPER * FORE);
      tf = Math.PI - Math.acos(Math.max(-1, Math.min(1, cosB)));
      open = 0.5 + 0.5 * Math.sin(this.time * 9);
    }
    const k = Math.min(1, dt * 6);
    this.armAngles.upper += (tu - this.armAngles.upper) * k;
    this.armAngles.fore += (tf - this.armAngles.fore) * k;
    this.upperG.rotation = this.armAngles.upper;
    this.foreG.rotation = this.armAngles.fore;
    if (o.reach) this.drawClaw(open);
    if (this.drillBitSpr) {
      const spin = this.drilling ? Math.sin(this.time * 42) : 0;
      this.drillBitSpr.position.set(HX1 + 3 + (this.drilling ? Math.sin(this.time * 60) * 1.4 : 0), 5);
      this.drillBitSpr.height = 23 * (1 + spin * 0.08);
    }
  }
  /** The riding eel's shock: a short crackle round the hull. */
  zap(): void {
    this.shockLeft = 0.6;
  }
  private drawShock(dt: number): void {
    const g = this.shock.clear();
    if (this.shockLeft <= 0) return;
    this.shockLeft -= dt;
    const a = Math.min(1, Math.max(0, this.shockLeft) * 2.5);
    for (let i = 0; i < 9; i++) {
      const u = (i / 9) * Math.PI * 2 + this.time * 3;
      g.moveTo(Math.cos(u) * 108, 4 + Math.sin(u) * 40);
      for (let k = 1; k <= 3; k++) {
        const jag = (k % 2 ? 1 : -1) * (7 + 5 * Math.sin(this.time * 40 + i * 2 + k));
        g.lineTo(Math.cos(u + k * 0.09) * (108 + k * 9 + jag), 4 + Math.sin(u + k * 0.09) * (40 + k * 9 + jag));
      }
      g.stroke({ color: i % 2 ? 0xffe27a : 0xfff6d0, width: 2.4, alpha: a });
    }
  }
  private propAngle = 0;
  private drillAngle = 0;
  private burn = 0;
  /** Painted words, kept reading left to right whichever way the sub faces. */
  private stencils: Text[] = [];

  /** Where the propeller wash comes out (world). */
  washPoint(): { x: number; y: number } {
    return { x: this.x - this.face * (HX1 + 32), y: this.y + 2 };
  }
}
