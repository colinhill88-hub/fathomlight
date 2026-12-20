import { BlurFilter, Container, FillGradient, Graphics, Sprite, Text, Texture, TilingSprite } from 'pixi.js';
import type { EuropaArt, EuropaArtKey } from '../art/europaArt';
import { BELL_AT, EUROPA_CREATURES, EUROPA_SPOTS, GLYPHS, isPresent, KIN_GATES, kinLight, kinRestored, type EuropaSpecies, YOUNG_SPOTS, youngPresent, type TankSpecies, type EuropaModuleId, type BasePiece, BASE_CELL, BASE_KINDS, cellOwner, cellXY, fittingSpot, hullRect, pieceRect, windowRect, SONG_CRYSTAL_X } from '../game/europa';
import type { SaveData } from '../game/state';
import { drawBellwing } from './bellwing';
import { drawEel, drawSnail } from './ventLife';
import { canvasTexture, softGlow } from './softLight';
import { CavernsView, NOTE_COLOR } from './cavernsView';
import { PlumesView } from './plumesView';
import { mulberry32 } from '../rng';
import { Vehicle3D } from '../actors/vehicle3d';
import { Creature3D } from '../actors/creature3d';
import { EuropaSea3D, europaSea3dEnabled } from './europaSea3d';
import { Backdrop3D, EUROPA_SPEC } from './backdrop3d';
import { EUROPA_TERRAIN3D, Terrain3D } from './terrain3d';
import { Base3D } from './base3d';
import { baseLayout } from '../world/baseMesh';
import { ABYSS, BRINE_POOLS, CAVERNS, PLUME_FIELD, ceilY, DEAD_VENTS, EUROPA_W, FLOE_X0, FLOE_X1, FLOES, floorY, HEARTH, ICE_WALL_X, LANDER, OPEN, PASSAGE, SKYLIGHT } from '../world/europaTerrain';
import { destroyTree } from './destroyTree';
import { createEuropaGround, EuropaGround } from '../art/europaGround';

/**
 * Beyond Earth (Nov 27, 2026): Europa's first biome, "Under the ice", drawn in code.
 *
 * Its own scene, shown in place of the Earth ocean (like the wreck interiors). The Earth
 * lighting shader isn't used here: the art is painted dark and cold, and Kestrel's lamp and
 * the creatures' glow are added on top (additive light), so the lamp is what reveals it.
 *
 * Colours: ice in blue-whites, the seabed in cold grey-blue silt, the lander in the base kit's
 * Victorian gunmetal and brass with amber portholes. Europa's life glows icy white and pale
 * blue-green (Colin, Nov 27, 2026); the Choir kin's glyphs keep a faint Choir cyan and violet.
 */

const INK = 0x0c1418;
const ICE_DEEP = 0x1c3550;
const ICE = 0x3d6a8a;
const ICE_HI = 0xa8d4ea;
const SILT = 0x1f2a33;
const SILT_HI = 0x34434e;
const BRINE = 0x2e5560;
const STEEL = 0x2f373b;
const STEEL_LIGHT = 0x58656b;
const BRASS = 0xb8913e;
const BRASS_HI = 0xe8c878;
const AMBER = 0xffc46a;
const GLOW_WHITE = 0xe8fbff;
const GLOW_TEAL = 0x9ff2dc;

const BG_GRAD = new FillGradient({
  type: 'linear',
  start: { x: 0, y: 0 },
  end: { x: 0, y: 1 },
  colorStops: [
    { offset: 0, color: 0x0d2433 },
    { offset: 1, color: 0x04090e },
  ],
  textureSpace: 'local',
});

/**
 * P10i (Colin, Dec 16, 2026): Europa follows Earth's hybrid look. Its 3D ice-and-seabed terrain and
 * 3D backdrop are off by default, and the painted zone layers and 2D ice fills draw instead (as on
 * phones). They return with `?scenery3d=on`, or `?terrain3d=on` for the terrain alone. Collision
 * never used them. The models and code stay for the future Europa art pass.
 */
function europaLayer3d(layer: 'scenery3d' | 'terrain3d'): boolean {
  if (typeof location === 'undefined') return false;
  const q = new URLSearchParams(location.search);
  const on = (v: string | null) => v === 'on' || v === '1';
  return on(q.get('scenery3d')) || (layer === 'terrain3d' && on(q.get('terrain3d')));
}

/** Painted ice ceiling and seabed for biome 1; ?art=procedural, ?terrain=procedural and the 3D terrain keep the code-drawn look. */
function icePaintEnabled(): boolean {
  if (typeof location === 'undefined') return false;
  const q = new URLSearchParams(location.search);
  return q.get('art') !== 'procedural' && (q.get('terrain') ?? 'painted') === 'painted' && !europaLayer3d('terrain3d');
}

let beamTex: Texture | null = null;
function softBeam(): Texture {
  beamTex ??= canvasTexture(256, 128, (c) => {
    // Keep the short fade-in at the lens so the beam reads as attached.
    for (let x = 0; x < 256; x++) {
      const u = x / 255;
      const rampIn = Math.min(1, x / 12);
      const half = 0.9 + u * 62;
      const a = Math.pow(1 - u, 1.65) * rampIn * rampIn;
      const g = c.createLinearGradient(0, 64 - half, 0, 64 + half);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.3, `rgba(255,255,255,${0.24 * a})`);
      g.addColorStop(0.5, `rgba(255,255,255,${a})`);
      g.addColorStop(0.7, `rgba(255,255,255,${0.24 * a})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(x, 64 - half, 1, half * 2);
    }
  });
  return beamTex;
}

const SKY_GRAD = new FillGradient({
  type: 'linear',
  start: { x: 0, y: 0 },
  end: { x: 0, y: 1 },
  colorStops: [
    { offset: 0, color: 0x01030a },
    { offset: 0.8, color: 0x0a1424 },
    { offset: 1, color: 0x1a2a3e },
  ],
  textureSpace: 'local',
});
const WARM_GRAD = new FillGradient({
  type: 'linear',
  start: { x: 0, y: 0 },
  end: { x: 0, y: 1 },
  colorStops: [
    { offset: 0, color: 0x0d2433 },
    { offset: 1, color: 0x5a3220 },
  ],
  textureSpace: 'local',
});
const SURFACE_GLOW = new FillGradient({
  type: 'linear',
  start: { x: 0, y: 0 },
  end: { x: 0, y: 1 },
  colorStops: [
    { offset: 0, color: 'rgba(106, 144, 168, 0.55)' },
    { offset: 0.65, color: 'rgba(60, 102, 128, 0.16)' },
    { offset: 1, color: 'rgba(13, 36, 51, 0)' },
  ],
  textureSpace: 'local',
});

interface Moth {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  view: Container;
  glow: Container;
  c3?: Creature3D;
}
interface Horn {
  x: number;
  pool: number;
  dir: number;
  phase: number;
  view: Container;
  glow: Container;
  c3?: Creature3D;
}

/** What the scene needs to draw a floe ray. */
export interface RayLook {
  x: number;
  y: number;
  facing: number;
  /** -1..1: nose down to nose up. */
  pitch: number;
  /** 0..1: how hard it is swimming (faster wingbeats). */
  effort: number;
  gear: string[];
  glandLit?: boolean;
  /** 1 = a grown ray; smaller for a calf. */
  size?: number;
}

/**
 * A floe ray, drawn in code: seen from a little above and to the side, a broad slate-and-white
 * body with wings that beat slowly, a long thin tail, and pale blue-green lights along the wing
 * edges. Its organic gear sits on it: a woven frond saddle and pouch, a translucent air bladder,
 * a rime crest on its brow, a glowing gland.
 */
export class RayView {
  readonly view = new Container();
  readonly glow = new Container();
  private readonly body = new Graphics();
  private readonly wingNear = new Graphics();
  private readonly wingFar = new Graphics();
  private readonly gearG = new Graphics();
  private readonly lights = new Graphics();
  private gearSig = '-';
  private t = Math.random() * 10;
  /** Painted (Colin, Nov 28, 2026): the ray, its glow sheet and its gear overlays, all on one canvas.
   *  When articulated parts (`floe_ray_body`, `floe_ray_wing`, `floe_ray_tail`) are present (Dec 1, 2026),
   *  the near/far wings beat and the whip tail undulates live! */
  private painted: {
    body: Sprite;
    glow: Sprite;
    gear: Partial<Record<string, Sprite>>;
    wingNear?: Sprite;
    wingFar?: Sprite;
    tail?: Sprite;
  } | null = null;
  private model3d: Vehicle3D | null = null;
  /** The wild rays and the calf in 3D (Dec 4, 2026): an animated model whose wings beat
   *  (scripts/creatures3d/europa.py, europa_floeray). Kestrel's own ray keeps model3d, which carries her gear. */
  private wild3d: Creature3D | null = null;
  private glowHidden = false;
  private readonly activeMods = new Set<string>();

  /** Swap the code-drawn ray for the painted one. Every layer shares the ray's canvas, so they are all
   * anchored on the saddle's point on it (512, 148 of 768 × 384), which sits where the code saddle does. */
  applyArt(tex: Partial<Record<EuropaArtKey, Texture>>): void {
    const body = tex.floe_ray;
    if (!body || this.painted) return;
    const mk = (t: Texture) => {
      const sp = new Sprite(t);
      sp.anchor.set(512 / 768, 148 / 384);
      sp.scale.set(400 / 768);
      sp.position.set(0, -21);
      return sp;
    };
    for (const g of [this.wingFar, this.body, this.gearG, this.wingNear, this.lights]) g.visible = false;
    let wingFar: Sprite | undefined;
    let wingNear: Sprite | undefined;
    let tail: Sprite | undefined;
    let b: Sprite;
    if (tex.floe_ray_body && tex.floe_ray_wing && tex.floe_ray_tail) {
      wingFar = new Sprite(tex.floe_ray_wing);
      wingFar.anchor.set(0.54, 0.14);
      wingFar.position.set(-4, -4);
      wingFar.width = 196;
      wingFar.height = 96;
      wingFar.tint = 0xc6d6e2;
      tail = new Sprite(tex.floe_ray_tail);
      tail.anchor.set(0.94, 0.48);
      tail.position.set(-84, 0);
      tail.width = 164;
      tail.height = 24;
      b = new Sprite(tex.floe_ray_body);
      b.anchor.set(0.5, 0.5);
      b.position.set(8, -2);
      b.width = 216;
      b.height = 68;
      wingNear = new Sprite(tex.floe_ray_wing);
      wingNear.anchor.set(0.54, 0.14);
      wingNear.position.set(-4, 2);
      wingNear.width = 204;
      wingNear.height = 104;
      this.view.addChild(wingFar, tail, b);
    } else {
      b = mk(body);
      this.view.addChild(b);
    }
    const glow = tex.floe_ray_glow ? mk(tex.floe_ray_glow) : new Sprite();
    this.glow.addChild(glow);
    const gear: Partial<Record<string, Sprite>> = {};
    for (const [id, key] of [['saddle', 'ray_saddle'], ['bladder', 'ray_bladder'], ['crest', 'ray_crest'], ['gland', 'ray_gland'], ['plating', 'ray_plating']] as const) {
      const t = tex[key];
      if (!t) continue;
      gear[id] = mk(t);
      gear[id]!.visible = false;
      this.view.addChild(gear[id]!);
    }
    if (wingNear) this.view.addChild(wingNear);
    this.painted = { body: b, glow, gear, wingNear, wingFar, tail };
    this.gearSig = '-';
  }

  constructor(use3d = false) {
    this.view.addChild(this.wingFar, this.body, this.gearG, this.wingNear);
    this.glow.addChild(this.lights);
    if (use3d) {
      this.model3d = Vehicle3D.forFloeRay();
      if (this.model3d) this.view.addChild(this.model3d.sprite);
    } else if (Creature3D.enabled()) this.wild3d = new Creature3D('europa_floeray', { units: 4, turn: 0.35, tilt: 0.45 });
    // The wings: one broad diamond seen a little from above, slate on top with a pale underside
    // showing along the lower edge. They flex (scale y) as it swims. The far half sits behind the body.
    const up = this.wingFar;
    up.moveTo(108, -2).bezierCurveTo(60, -40, 0, -96, -40, -100).bezierCurveTo(-40, -60, -80, -20, -112, -2).closePath();
    up.fill({ color: 0x41515c }).stroke({ color: INK, width: 2 });
    up.moveTo(70, -14).bezierCurveTo(30, -40, -10, -70, -34, -86).stroke({ color: 0x6c7e8a, width: 2, alpha: 0.6 });
    const dn = this.wingNear;
    dn.moveTo(108, 2).bezierCurveTo(60, 40, 0, 96, -40, 100).bezierCurveTo(-40, 60, -80, 20, -112, 2).closePath();
    dn.fill({ color: 0x52626e }).stroke({ color: INK, width: 2 });
    dn.moveTo(96, 8).bezierCurveTo(50, 40, 0, 84, -36, 92).bezierCurveTo(-30, 70, -40, 50, -60, 34).closePath();
    dn.fill({ color: 0xe6eef0, alpha: 0.32 });
    // The body ridge down the middle, the head with its eyes and two curled horn-fins, and the tail.
    const b = this.body;
    b.ellipse(0, 0, 104, 18).fill({ color: 0x4a5a66 }).stroke({ color: INK, width: 2 });
    b.ellipse(10, -6, 80, 7).fill({ color: 0x6c7e8a, alpha: 0.6 });
    b.circle(92, -7, 3.6).fill({ color: 0x0c1418 });
    b.circle(93, -8, 1.2).fill({ color: 0xffffff });
    for (const sy of [-1, 1]) b.moveTo(104, sy * 6).quadraticCurveTo(126, sy * 10, 122, sy * 20).stroke({ color: 0x4a5a66, width: 4, cap: 'round' });
    b.moveTo(-104, 0).quadraticCurveTo(-180, 8, -250, -4).stroke({ color: 0x4a5a66, width: 4, cap: 'round' });
    b.moveTo(-250, -4).lineTo(-262, -8).stroke({ color: 0x4a5a66, width: 2, cap: 'round' });
  }

  update(dt: number, look: RayLook): void {
    this.t += dt * (1.2 + look.effort * 2.4);
    const flap = Math.sin(this.t * 2.2);
    if (this.wild3d) {
      this.view.position.set(look.x, look.y);
      this.view.scale.set(1, 1);
      this.view.rotation = look.facing * look.pitch * 0.35;
      const shown = this.wild3d.renderIn(this.view, {
        dt,
        clip: 'Swim',
        rate: 0.55 + look.effort * 1.4,
        heading: look.facing,
        turnRate: 2.5,
        len: 330 * (look.size ?? 1),
        x: 0,
        y: 0,
      });
      if (shown) {
        // The model's own edge lights stand in for the glow sheet.
        if (this.glow.visible) {
          this.glow.visible = false;
          this.glowHidden = true;
        }
        return;
      }
      if (this.glowHidden) {
        this.glow.visible = true;
        this.glowHidden = false;
      }
    }
    if (this.model3d?.ready) {
      for (const ch of this.view.children) ch.visible = ch === this.model3d.sprite;
      this.glow.visible = false;
      this.view.position.set(look.x, look.y);
      this.view.scale.set(1, 1);
      this.view.rotation = 0;
      this.activeMods.clear();
      const map: Record<string, string> = {
        saddle: 'Mod_Saddle',
        bladder: 'Mod_Bladder',
        crest: 'Mod_Crest',
        gland: 'Mod_Gland',
        plating: 'Mod_Plating',
      };
      for (const g of look.gear) if (map[g]) this.activeMods.add(map[g]);
      this.model3d.render(dt, {
        face: look.facing,
        pitch: -look.pitch * 0.35 + flap * 0.045,
        size: Math.round(320 * (look.size ?? 1)),
        time: this.t,
        mods: this.activeMods,
        unlitMod: look.glandLit ? undefined : 'Mod_Gland',
      });
      return;
    }
    if (this.model3d) this.model3d.sprite.visible = false;
    // Wingbeats: the wings flex in turn, the near one a little more (it is closer to us).
    this.wingNear.scale.y = 0.55 + 0.45 * flap;
    this.wingFar.scale.y = 0.55 - 0.4 * flap;
    for (const c of [this.view, this.glow]) {
      c.position.set(look.x, look.y);
      const sz = 0.8 * (look.size ?? 1);
      c.scale.set(look.facing < 0 ? -sz : sz, sz);
      c.rotation = look.facing * look.pitch * 0.35;
    }
    this.lights.scale.y = this.wingNear.scale.y;
    const sig = `${look.gear.join(',')}:${!!look.glandLit}`;
    if (this.painted) {
      if (this.painted.wingNear && this.painted.wingFar && this.painted.tail) {
        // Articulated painted Floe Ray: near & far wings beat in counter-phase and the whip tail undulates!
        const wNearH = 104 * (0.55 + 0.45 * flap);
        const wFarH = 96 * (0.55 - 0.4 * flap);
        this.painted.wingNear.height = wNearH;
        this.painted.wingNear.rotation = flap * 0.11;
        this.painted.wingFar.height = wFarH;
        this.painted.wingFar.scale.y = -Math.abs(this.painted.wingFar.scale.y);
        this.painted.wingFar.rotation = -flap * 0.09;
        this.painted.tail.rotation = Math.sin(this.t * 2.2 - 0.8) * (0.14 + look.effort * 0.12);
        const k = 1 + 0.03 * flap;
        for (const sp of [this.painted.glow, ...Object.values(this.painted.gear)]) sp!.scale.set(400 / 768, (400 / 768) * k);
      } else {
        // One painted image can't beat its wings, so it breathes: a slow swell and a slight roll.
        const k = 1 + 0.05 * flap;
        for (const sp of [this.painted.body, this.painted.glow, ...Object.values(this.painted.gear)]) sp!.scale.set(400 / 768, (400 / 768) * k);
      }
      if (sig !== this.gearSig) {
        this.gearSig = sig;
        for (const [id, sp] of Object.entries(this.painted.gear)) sp!.visible = look.gear.includes(id);
        if (this.painted.gear.gland) this.painted.gear.gland.tint = look.glandLit ? 0xffffff : 0x768b90;
      }
      this.painted.glow.alpha = 0.7 + 0.3 * Math.sin(this.t * 1.3);
      return;
    }
    if (sig !== this.gearSig) {
      this.gearSig = sig;
      this.drawGear(look.gear, !!look.glandLit);
    }
    this.lights.alpha = 0.7 + 0.3 * Math.sin(this.t * 1.3);
  }

  private drawGear(gear: string[], glandLit: boolean): void {
    const g = this.gearG.clear();
    const l = this.lights.clear();
    for (let k = 0; k < 6; k++) l.circle(80 - k * 22, 24 + k * 13, 2.6).fill({ color: GLOW_TEAL });
    if (gear.includes('saddle')) {
      g.roundRect(-30, -30, 60, 18, 8).fill({ color: 0xbfe0d4 }).stroke({ color: 0x5e7a6e, width: 1.6 });
      for (let x = -24; x <= 24; x += 8) g.moveTo(x, -30).lineTo(x + 4, -12).stroke({ color: 0x7fa898, width: 1.2 });
      g.roundRect(-20, -12, 26, 22, 8).fill({ color: 0xa8cfc0 }).stroke({ color: 0x5e7a6e, width: 1.4 });
    }
    if (gear.includes('bladder')) {
      g.ellipse(-60, -28, 26, 18).fill({ color: 0xd8f4ff, alpha: 0.4 }).stroke({ color: 0xeafaff, width: 1.6, alpha: 0.8 });
      g.ellipse(-68, -34, 8, 5).fill({ color: 0xffffff, alpha: 0.6 });
    }
    if (gear.includes('crest')) {
      for (let k = 0; k < 5; k++) g.poly([62 + k * 8, -12, 68 + k * 8, -12, 64 + k * 8, -34 - (k % 2) * 10]).fill({ color: 0xdff4ff }).stroke({ color: 0x8fb4c8, width: 1 });
    }
    if (gear.includes('plating')) {
      // Heat plating: overlapping plates of vent pearl along the back, coppery and bright-edged.
      for (let k = 0; k < 7; k++) g.ellipse(-60 + k * 20, -18 - Math.sin(k * 0.6) * 4, 13, 7).fill({ color: 0xd88a4a }).stroke({ color: 0xfff0d0, width: 1.2, alpha: 0.8 });
    }
    if (gear.includes('gland')) {
      g.circle(100, -16, 8).fill({ color: glandLit ? 0xcff8ee : 0x768b90 }).stroke({ color: 0x5e8a80, width: 1.4 });
      if (glandLit) {
        l.circle(100, -16, 6).fill({ color: GLOW_TEAL });
        l.circle(100, -16, 40).fill({ color: GLOW_TEAL, alpha: 0.25 });
      }
    }
  }
}

/** Where each painted zone's layers run, left to right (for their slide across the screen). */
const ZONE_SPAN = { ice: [0, ICE_WALL_X], passage: [ICE_WALL_X, FLOE_X0], floes: [FLOE_X0, FLOE_X1], deep: [ABYSS.x0, ABYSS.x1], caverns: [CAVERNS.x0, CAVERNS.x1], plumes: [PLUME_FIELD.x0, PLUME_FIELD.x1] } as const;

export class EuropaScene {
  readonly view = new Container();
  private readonly bg = new Graphics();
  /** The world, in world coordinates (the base's inside captures it to show the ocean around the hull). */
  readonly world = new Container();
  private readonly sky = new Graphics();
  private readonly jupiter = new Container();
  private readonly far = new Container();
  private readonly surfaceGlow = new Container();
  private readonly terrain = new Graphics();
  private readonly objects = new Container();
  private readonly spotLayer = new Container();
  /** Kestrel's view is moved in here while on Europa. */
  readonly actors = new Container();
  readonly light = new Container();
  private readonly lamp = new Container();
  private readonly beam = new Sprite();
  private readonly halo = new Sprite();
  private readonly aura = new Sprite();
  private readonly fg = new Graphics();
  private readonly dust = new Graphics();
  private readonly spotViews = new Map<string, Container>();
  private readonly spotPulls = new Map<string, { sx: number; sy: number; tx: number; ty: number; t: number }>();
  private readonly pickupBursts: { x: number; y: number; age: number; col: number }[] = [];
  private readonly burstG = new Graphics();
  private readonly glyphGlow: Graphics[] = [];
  private readonly moths: Moth[] = [];
  private readonly horns: Horn[] = [];
  private readonly habLights = new Graphics();
  /** The base's windows, glowing (redrawn with the pieces). */
  private readonly baseLights = new Graphics();
  /** The supply pod's drop down the bore shaft (seconds since it began, or -1). */
  private readonly podG = new Graphics();
  private podT = -1;
  private podSprite: Sprite | null = null;
  /** The cold tank's young out in the world, waiting to be caught; and the tank's own swimmers. */
  private readonly youngViews: { spot: (typeof YOUNG_SPOTS)[number]; view: Container; code: Graphics; c3?: Creature3D }[] = [];
  private readonly tankLife = new Container();
  private tankSig = '';
  /** Phase 2: the ray pen's egg case and calf, and the grown pack ray that follows Kestrel. */
  private readonly calf = new RayView();
  private readonly penLife = new Graphics();
  private calfPos = { x: 0, y: 0, facing: 1 };
  private readonly modules = new Container();
  private readonly weldSpark = new Graphics();
  /** Live 3D KD-1 robot accompanying Kestrel on Europa and physically welding base pieces. */
  private kd13d: Vehicle3D | null = null;
  private kd1Away = false;
  private kd1Pos = { x: LANDER.x + 110, y: 280, facing: 1 };
  private fgRidge: TilingSprite | null = null;
  private ridgeSunk = 0;
  private modSig = '';
  private brokenSig = '';
  private brokenFloes = new Set<string>();
  /** Kestrel's floe ray (live 3D!), and two wild ones gliding in the floe field. */
  readonly ray = new RayView(true);
  private readonly wildRays: { view: RayView; x: number; y: number; dir: number; phase: number }[] = [];
  private readonly krill: { x: number; y: number; phase: number; g: Graphics }[] = [];
  private readonly current = new Graphics();
  /** Biome 3: the black-water band, the vents (and their warm light), the kin, and their gates. */
  private readonly blackWater = new Graphics();
  private readonly ventArt = new Graphics();
  private readonly ventGlow = new Container();
  private readonly kinG = new Graphics();
  private readonly gates = new Graphics();
  private ventSig = '';
  /** Colin's painted art (Nov 28, 2026), once loaded; null keeps everything code-drawn. */
  art: EuropaArt | null = null;
  private habG: Graphics | null = null;
  private readonly glyphArt: Graphics[] = [];
  private readonly zoneBack = new Container();
  private readonly zoneFront = new Container();
  private readonly euFar = new Container();
  private readonly euMid = new Container();
  private readonly euMidLife = new Container();
  private readonly euMidFlocks: { g: Graphics; baseX: number; baseY: number; span: number; speed: number; phase: number; dir: number }[] = [];
  private readonly euNearFg = new Container();
  private readonly euBokeh = new Graphics();
  private readonly waterFx = new Graphics();
  /** The open water in 3D (Dec 4, 2026); null with ?water3d=off. */
  private readonly sea3d = europaSea3dEnabled() ? new EuropaSea3D() : null;
  /** The real 3D background (ice overhead, seabed, ice props), seamless with the 2D ice and rock; it replaces the painted zone layers. */
  private readonly backdrop3d = europaLayer3d('scenery3d') ? Backdrop3D.create(EUROPA_SPEC) : null;
  /**
   * The ice and seabed in 3D (terrain3d.ts; Colin, Dec 4, 2026: "start on europa now"); null with
   * ?terrain3d=off. It replaces the painted ice and seabed fills; the icicles, floes, waterlines and
   * brine pools stay 2D, drawn over it.
   */
  private readonly terrain3d = europaLayer3d('terrain3d') ? Terrain3D.create(EUROPA_TERRAIN3D) : null;
  private readonly iceGround = new EuropaGround(
    icePaintEnabled(),
    typeof location === 'undefined' || new URLSearchParams(location.search).get('render') !== 'original',
    () => this.drawTerrain(),
  );
  /**
   * The base in 3D (base3d.ts; Colin, Dec 5, 2026): the hab, the rooms and corridors, their collars
   * and anchors, from one model shared with the inside. Retired in P10i: null unless ?base3d=on, so
   * Colin's painted hulls draw. When on, it is made the first time Europa draws it, not at boot.
   */
  get base3d(): Base3D | null {
    if (this.base3dMade === undefined) this.base3dMade = Base3D.create();
    return this.base3dMade;
  }
  private base3dMade: Base3D | null | undefined;
  private base3dShown = false;
  private habSprite: Sprite | null = null;
  private readonly shaftPool: Sprite[] = [];
  private readonly shaftLayer = new Container();
  private readonly wakeFx = new Graphics();
  private readonly causticFx = new Graphics();
  private readonly wakeTrail: { x: number; y: number; vx: number; vy: number; age: number; r: number }[] = [];
  private readonly siltPuffs: { x: number; y: number; vx: number; vy: number; age: number; r: number }[] = [];
  private readonly splashDrops: { x: number; y: number; vx: number; vy: number; age: number; r: number }[] = [];
  private prevDiverX = 0;
  private prevDiverY = 0;
  private wakeEmitClock = 0;
  private siltEmitClock = 0;
  private zones: { id: 'ice' | 'passage' | 'floes' | 'deep' | 'caverns' | 'plumes'; bg?: Sprite; mid?: Sprite; fg?: Sprite }[] = [];
  /** Biome 5: the plume fields (Nov 29, 2026). */
  private plumes!: PlumesView;
  /** Biome 4: the crystal caverns (Nov 29, 2026). */
  private caverns!: CavernsView;
  private skyArt: Sprite | null = null;
  private blackSpecks: TilingSprite | null = null;
  private blackShape: number[] = [];
  private readonly ventSprites = new Container();
  private readonly kinSprites: Sprite[] = [];
  private readonly gateSprites: Sprite[] = [];
  private readonly krillSprites: Sprite[][] = [];
  private readonly krill3d: Creature3D[][] = [];
  private readonly tank3d = new Map<Container, { c3: Creature3D; w: number; walk: boolean }>();
  private ventsDrawn = false;
  /** A note the kin are singing (0..3), and how bright the flash still is. */
  private kinNote = -1;
  private kinNoteK = 0;
  private bgW = 0;
  private bgH = 0;
  private time = 0;

  constructor() {
    this.light.blendMode = 'add';
    this.world.addChild(this.sky, this.jupiter, this.surfaceGlow, this.far, this.terrain, this.causticFx, this.shaftLayer, this.objects, this.spotLayer, this.modules, this.wakeFx, this.actors, this.waterFx, this.fg, this.light, this.dust);
    this.shaftLayer.blendMode = 'add';
    // The 3D water: over the far layers, behind the floes, the ice, the scenery and Kestrel.
    if (this.sea3d) this.world.addChildAt(this.sea3d.above, this.world.getChildIndex(this.terrain));
    if (this.sea3d) this.world.addChildAt(this.sea3d.below, this.world.getChildIndex(this.terrain));
    if (this.terrain3d) {
      this.world.addChildAt(this.terrain3d.view, this.world.getChildIndex(this.terrain));
      this.terrain3d.grow([], []);
    }
    this.view.addChild(this.bg, this.zoneBack, this.world, this.zoneFront);
    if (this.backdrop3d) this.view.addChildAt(this.backdrop3d.view, this.view.getChildIndex(this.zoneBack) + 1);
    this.euFar.filters = [new BlurFilter({ strength: 1.15, quality: 2 })];
    this.zoneBack.addChild(this.euFar, this.euMid, this.euMidLife);
    this.euNearFg.filters = [new BlurFilter({ strength: 1.4, quality: 2 })];
    this.zoneFront.addChild(this.euNearFg, this.euBokeh);
    this.view.visible = false;
    this.surfaceGlow.alpha = 0.45;
    this.drawStatic();
    this.buildParallaxLayers();
    this.drawTerrain();
    this.drawLander();
    this.objects.addChild(this.ventArt, this.ventSprites, this.ray.view, this.current);
    // The black water sits over the actors (it hides Kestrel too, unless the glow gland lights it).
    this.world.addChildAt(this.blackWater, this.world.getChildIndex(this.fg));
    this.light.addChild(this.ventGlow, this.kinG, this.gates);
    this.drawDeep();
    this.light.addChild(this.ray.glow);
    // In front of the base's rooms: the egg and calf live in the moon pool's window.
    const life = new Container();
    life.addChild(this.penLife, this.calf.view);
    this.world.addChildAt(life, this.world.getChildIndex(this.modules) + 1);
    this.light.addChild(this.calf.glow);
    this.calf.view.visible = this.calf.glow.visible = false;
    for (const [i, x] of [9800, 12600].entries()) {
      const v = new RayView();
      this.objects.addChild(v.view);
      this.light.addChild(v.glow);
      this.wildRays.push({ view: v, x, y: 500 + i * 300, dir: i ? -1 : 1, phase: i * 3 });
    }
    for (const x of [9250, 10250, 11500, 12300]) {
      const g = new Graphics();
      this.light.addChild(g);
      this.krill.push({ x, y: 160, phase: x * 0.01, g });
    }
    this.drawGlyphs();
    this.light.addChild(this.burstG);
    this.drawSpots();
    this.spawnCreatures();
    this.caverns = new CavernsView(this.objects, this.light);
    this.plumes = new PlumesView(this.objects, this.light);
    for (const sp of [this.beam, this.halo, this.aura]) {
      sp.texture = sp === this.beam ? softBeam() : softGlow();
      sp.anchor.set(sp === this.beam ? 0 : 0.5, 0.5);
    }
    this.beam.tint = 0xf6efd8;
    this.halo.tint = 0xf6efd8;
    this.aura.tint = 0xbfe8f0;
    this.lamp.addChild(this.aura, this.halo, this.beam);
    this.light.addChild(this.lamp, this.habLights, this.baseLights, this.weldSpark);
    // Behind the hab: the pod slides down the shaft unseen and comes out under it.
    this.objects.addChildAt(this.podG, 0);
  }

  /** The young (bobbing, glinting, hidden while gone) and the swimmers inside the cold tank. */
  private updateColdTank(save: SaveData, t: number, dt: number): void {
    if (!this.youngViews.length) {
      for (const spot of YOUNG_SPOTS) {
        const view = new Container();
        const code = new Graphics();
        if (spot.species === 'moth') code.ellipse(0, 0, 9, 4).fill({ color: 0xe8f4fa }).ellipse(-6, -3, 5, 2).fill({ color: 0xffffff, alpha: 0.7 }).ellipse(6, -3, 5, 2).fill({ color: 0xffffff, alpha: 0.7 });
        else if (spot.species === 'bellwing') drawBellwing(code, 22);
        else if (spot.species === 'snail') drawSnail(code, 18);
        else if (spot.species === 'eel') drawEel(code, 40, 0);
        else if (spot.species === 'glasshorn') code.ellipse(0, 0, 12, 4).fill({ color: 0xcfe6ee, alpha: 0.8 }).circle(10, -3, 2).fill({ color: GLOW_WHITE });
        else for (let k = 0; k < 4; k++) code.circle(-6 + k * 4, Math.sin(k) * 3, 1.6).fill({ color: GLOW_WHITE });
        view.addChild(code);
        view.position.set(spot.x, spot.y);
        this.spotLayer.addChild(view);
        this.youngViews.push({ spot, view, code });
      }
      this.applyYoungArt();
    }
    for (const yv of this.youngViews) {
      const here = youngPresent(save, yv.spot);
      yv.view.visible = here;
      if (here) {
        yv.view.position.set(yv.spot.x + Math.sin(t * 0.7 + yv.spot.x) * 14, yv.spot.y + Math.sin(t * 1.3 + yv.spot.x) * 6);
        // The young in 3D (creature3d.ts), small copies of the grown ones.
        const sp = yv.spot.species;
        if (!yv.c3 && Creature3D.enabled()) yv.c3 = new Creature3D(`europa_${sp}`, { units: sp === 'glasshorn' || sp === 'eel' ? 2 : 1, tilt: sp === 'moth' ? 0.45 : 0.2 });
        const len = sp === 'glasshorn' ? 46 : sp === 'moth' ? 30 : sp === 'bellwing' ? 28 : sp === 'eel' ? 48 : sp === 'snail' ? 24 : 16;
        yv.c3?.renderIn(yv.view, { dt, clip: sp === 'glasshorn' ? 'Walk' : sp === 'snail' ? 'Crawl' : 'Swim', rate: 0.6, heading: Math.cos(t * 0.7 + yv.spot.x) >= 0 ? 1 : -1, turnRate: 2, len, x: 0, y: 0, glow: 1 });
      }
    }
    // The tank's swimmers: redrawn when who's in it changes, moved every frame.
    const tank = save.europa?.built.includes('tank') ? save.europa.coldTank : undefined;
    const sig = tank ? tank.creatures.map((c) => c.species[0] + (c.grown ? 'G' : 'y')).join('') : '';
    // Inside the tank room's tank (and its extension, once built).
    const spot = tank ? fittingSpot(save, 'tank') : null;
    const ext = spot && save.europa?.built.includes('bigtank') ? fittingSpot(save, 'bigtank') : null;
    const T = spot ? { w: spot.w - 20, h: (ext ? ext.y + ext.h : spot.y + spot.h) - spot.y - 8 } : { w: 0, h: 0 };
    const cx = spot?.cx ?? 0;
    const top = (spot?.y ?? 0) + 4;
    if (!spot) this.tankLife.visible = false;
    else this.tankLife.visible = true;
    if (sig !== this.tankSig) {
      this.tankSig = sig;
      for (const r of this.tank3d.values()) r.c3.destroy();
      this.tank3d.clear();
      for (const c of this.tankLife.removeChildren()) destroyTree(c);
      // In front of the tank's glass (the pieces' layer is cleared and rebuilt, so not in it).
      if (!this.tankLife.parent) this.world.addChildAt(this.tankLife, this.world.getChildIndex(this.modules) + 1);
      for (const c of tank?.creatures ?? []) {
        const tex = this.art?.europa[c.species as TankSpecies];
        const w = (c.species === 'glasshorn' ? 28 : c.species === 'moth' ? 18 : c.species === 'bellwing' ? 16 : 10) * (c.grown ? 1 : 0.6);
        // Each in its own view, so its 3D model (creature3d.ts) can stand in for the painting.
        const v = new Container();
        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5);
          sp.scale.set(w / tex.width);
          v.addChild(sp);
        } else if (c.species === 'bellwing') v.addChild(drawBellwing(new Graphics(), w));
        else v.addChild(new Graphics().ellipse(0, 0, w / 2, w / 5).fill({ color: 0xe8f4fa }).circle(w / 3, 0, 1.6).fill({ color: GLOW_WHITE }));
        this.tankLife.addChild(v);
        if (Creature3D.enabled()) {
          const sp = c.species as TankSpecies;
          this.tank3d.set(v, { c3: new Creature3D(`europa_${sp}`, { units: 1, tilt: sp === 'moth' ? 0.45 : 0.2 }), w, walk: sp === 'glasshorn' });
        }
      }
    }
    this.tankLife.children.forEach((v, i) => {
      const a = t * (0.35 + (i % 3) * 0.12) + i * 1.9;
      v.position.set(cx + Math.sin(a) * Math.max(4, T.w / 2 - 14), top + T.h / 2 + Math.cos(a * 1.3) * Math.max(4, T.h / 2 - 16));
      v.scale.x = (Math.cos(a) > 0 ? -1 : 1) * Math.abs(v.scale.y);
      const r = this.tank3d.get(v as Container);
      r?.c3.renderIn(v as Container, { dt, clip: r.walk ? 'Walk' : 'Swim', rate: 0.8, heading: Math.cos(a) > 0 ? 1 : -1, flip: v.scale.x, len: r.w, x: 0, y: 0, glow: 1 });
    });
  }

  /** Swap the young's drawn shapes for small copies of the painted creatures, once the art is in. */
  private applyYoungArt(): void {
    if (!this.art) return;
    for (const yv of this.youngViews) {
      const tex = this.art.europa[yv.spot.species];
      if (!tex || yv.view.children.length > 1) continue;
      const sp = new Sprite(tex);
      sp.anchor.set(0.5);
      sp.scale.set((yv.spot.species === 'glasshorn' ? 46 : yv.spot.species === 'moth' ? 30 : yv.spot.species === 'bellwing' ? 28 : yv.spot.species === 'eel' ? 48 : yv.spot.species === 'snail' ? 24 : 16) / tex.width);
      yv.code.clear();
      yv.view.addChild(sp);
    }
    this.tankSig = '-';
  }

  /** The nearest wild floe ray to a point (for courting), and how far it is. */
  nearestWildRay(x: number, y: number): { x: number; y: number; d: number } | null {
    let best: { x: number; y: number; d: number } | null = null;
    for (const w of this.wildRays) {
      const d = Math.hypot(w.x - x, w.y - y);
      if (!best || d < best.d) best = { x: w.x, y: w.y, d };
    }
    return best;
  }

  /** The egg case in the pen, the calf circling inside it, and the grown pack ray trailing Kestrel. */
  private updateCalf(dt: number, t: number, save: SaveData, diver: { x: number; y: number; facing: number }): void {
    const c = save.europa?.built.includes('pen') ? save.europa.ray?.calf : undefined;
    // In the moon pool room's window (the pen is a fitting there).
    const spot = save.europa?.built.includes('pen') ? fittingSpot(save, 'pen') : null;
    const P = { w: spot?.w ?? 0, h: spot?.h ?? 0 };
    const px = spot?.cx ?? 0;
    const py = (spot?.cy ?? 0) - 8;
    const g = this.penLife.clear();
    if (!spot && c?.stage !== 'grown') {
      this.calf.view.visible = this.calf.glow.visible = false;
      return;
    }
    const show = c?.stage === 'calf' || c?.stage === 'grown';
    this.calf.view.visible = this.calf.glow.visible = !!show;
    if (c?.stage === 'egg') {
      // A mermaid's-purse egg case, tethered to the pen's floor, faintly lit from inside.
      const wob = Math.sin(t * 1.2) * 3 - 14;
      g.roundRect(px - 26, py + 10 + wob, 52, 30, 12).fill({ color: 0x5a6a62 }).stroke({ color: 0x2a3430, width: 2 });
      for (const sx of [-1, 1]) g.moveTo(px + sx * 26, py + 14 + wob).quadraticCurveTo(px + sx * 40, py + 4, px + sx * 46, py + 30).stroke({ color: 0x4a5a52, width: 2 });
      g.ellipse(px, py + 25 + wob, 12, 6).fill({ color: 0xdff6ff, alpha: 0.25 + 0.15 * Math.sin(t * 2) + c.growth * 0.3 });
      return;
    }
    if (!show) return;
    if (c!.stage === 'calf') {
      // Circling inside the pen, growing as it's fed.
      const a = t * 0.6;
      this.calfPos = { x: px + Math.cos(a) * Math.max(4, P.w / 2 - 50), y: py + Math.sin(a * 1.4) * Math.max(2, P.h / 2 - 26), facing: -Math.sin(a) >= 0 ? 1 : -1 };
      this.calf.update(dt, { x: this.calfPos.x, y: this.calfPos.y, facing: this.calfPos.facing, pitch: 0, effort: 0.3, gear: [], size: 0.11 + 0.09 * c!.growth });
      return;
    }
    // Grown: it follows a little behind Kestrel (out of the pen, all over Europa).
    const tx = diver.x - diver.facing * 170;
    const ty = diver.y + 60 + Math.sin(t * 0.7) * 20;
    const k = 1 - Math.exp(-dt * 1.6);
    if (Math.hypot(this.calfPos.x - tx, this.calfPos.y - ty) > 2000) this.calfPos = { x: tx, y: ty, facing: diver.facing };
    const nx = this.calfPos.x + (tx - this.calfPos.x) * k;
    const facing = Math.abs(nx - this.calfPos.x) > 0.3 ? Math.sign(nx - this.calfPos.x) : this.calfPos.facing;
    this.calfPos = { x: nx, y: this.calfPos.y + (ty - this.calfPos.y) * k, facing };
    this.calf.update(dt, { x: this.calfPos.x, y: this.calfPos.y, facing, pitch: 0, effort: 0.2, gear: [], size: 0.6 });
  }

  /** A supply pod from Earth starts its drop down the bore shaft. */
  podArrives(): void {
    this.podT = 0;
  }

  /** The pod: a riveted brass capsule on a cable. It slides down the shaft behind the hab, comes out
   * of the moon pool under it, hangs a moment with its lamp lit, and is hauled up into the hab. */
  private drawPod(dt: number): void {
    const g = this.podG.clear();
    if (this.podSprite) this.podSprite.visible = this.podT >= 0;
    if (this.podT < 0) return;
    this.podT += dt;
    const DROP = 3.2;
    const HANG = 2.2;
    const UP = 1.2;
    const top = ceilY(LANDER.x);
    const from = top - 300;
    const to = top + 330;
    let y: number;
    if (this.podT < DROP) {
      const k = this.podT / DROP;
      y = from + (1 - (1 - k) * (1 - k)) * (to - from);
    } else if (this.podT < DROP + HANG) y = to + Math.sin((this.podT - DROP) * 5) * 4 * (1 - (this.podT - DROP) / HANG);
    else {
      const k = Math.min(1, (this.podT - DROP - HANG) / UP);
      y = to - k * k * 220;
    }
    const x = LANDER.x;
    g.moveTo(x, from - 400).lineTo(x, y - 34).stroke({ color: 0x3a3a34, width: 2, alpha: 0.9 });
    // Colin's painted pod, when there is one (src/art/europa/supply_pod.webp), in place of the drawn one.
    const tex = this.art?.europa.supply_pod;
    if (tex) {
      if (!this.podSprite) {
        this.podSprite = new Sprite(tex);
        this.podSprite.anchor.set(0.5, 0.1);
        this.podSprite.scale.set(64 / tex.height);
        this.podG.addChild(this.podSprite);
      }
      this.podSprite.position.set(x, y - 34);
      if (this.podT > DROP + HANG + UP) this.podT = -1;
      return;
    }
    // Riveted brass, lit from the hab above: a dark side, a highlight, bands, rivets and a lamp.
    g.roundRect(x - 16, y - 34, 32, 54, 10).fill({ color: 0x7a5e2c }).stroke({ color: 0x241a0c, width: 2 });
    g.roundRect(x - 15, y - 33, 13, 52, 8).fill({ color: 0x5a431c, alpha: 0.7 });
    g.roundRect(x + 4, y - 31, 5, 46, 3).fill({ color: 0xe8c878, alpha: 0.35 });
    for (const yy of [y - 22, y + 2]) {
      g.rect(x - 16, yy, 32, 4).fill({ color: 0xc89a48 });
      g.rect(x - 16, yy + 3, 32, 1).fill({ color: 0x241a0c, alpha: 0.6 });
      for (const rx of [-11, -4, 3, 10]) g.circle(x + rx, yy + 2, 1).fill({ color: 0x3a2a10 });
    }
    g.roundRect(x - 6, y + 18, 12, 6, 2).fill({ color: 0x3a3a34 });
    g.circle(x, y - 10, 5).fill({ color: 0xffd890 }).stroke({ color: 0x3a2a10, width: 1.5 });
    g.circle(x, y - 10, 14).fill({ color: 0xffc46a, alpha: 0.18 });
    if (this.podT > DROP + HANG + UP) this.podT = -1;
  }

  get active(): boolean {
    return this.view.visible;
  }

  /** Kestrel has flown home: free the painted ground until the next visit. */
  leave(): void {
    this.iceGround.release();
  }

  /** Frees the painted ice ground (its textures and meshes). */
  dispose(): void {
    this.iceGround.destroy();
    for (const c of this.terrain.removeChildren()) destroyTree(c);
  }

  /** Colin's painted art has loaded: swap it in wherever there is a picture (code art stays for the rest). */
  applyArt(art: EuropaArt): void {
    if (this.art) return;
    this.art = art;
    const T = art.europa;
    this.caverns.applyArt(T);
    this.plumes.applyArt(T);
    const sprite = (t: Texture, ax: number, ay: number) => {
      const sp = new Sprite(t);
      sp.anchor.set(ax, ay);
      return sp;
    };
    // Zone layers: background and midground behind the world, foreground in front (screen-wide, crossfaded in update).
    for (const id of ['ice', 'passage', 'floes', 'deep', 'caverns', 'plumes'] as const) {
      const z: (typeof this.zones)[number] = { id };
      const bg = T[`${id}_bg` as EuropaArtKey];
      const mid = T[`${id}_mid` as EuropaArtKey];
      const fg = T[`${id}_fg` as EuropaArtKey];
      if (bg) this.zoneBack.addChildAt((z.bg = new Sprite(bg)), 0);
      if (mid) this.zoneBack.addChild((z.mid = new Sprite(mid)));
      if (fg) this.zoneFront.addChildAt((z.fg = new Sprite(fg)), 0);
      this.zones.push(z);
    }
    // Keep distant flocks & foreground bokeh; hide procedural vector silhouettes where painted zone layers exist!
    this.zoneBack.addChild(this.euMid, this.euMidLife);
    this.zoneFront.addChild(this.euNearFg, this.euBokeh);
    if (this.zones.some((z) => z.bg)) this.euFar.visible = false;
    if (this.zones.some((z) => z.mid)) {
      this.far.visible = false;
      this.euMid.visible = false;
    }
    if (this.zones.some((z) => z.fg)) {
      this.fg.visible = false;
      this.euNearFg.visible = false;
    }
    // The floe field's sky, behind Jupiter, standing on the water line.
    if (T.floes_sky) {
      this.skyArt = new Sprite(T.floes_sky);
      this.world.addChildAt(this.skyArt, this.world.getChildIndex(this.jupiter));
    }
    if (T.jupiter) {
      for (const c of this.jupiter.children) c.visible = false;
      const j = sprite(T.jupiter, 0.5, 0.5);
      j.scale.set(820 / T.jupiter.width);
      j.position.set(0, -300);
      this.jupiter.addChild(j);
    }
    if (T.blackwater) {
      this.blackSpecks = new TilingSprite({ texture: T.blackwater, width: ABYSS.x1 - ABYSS.x0 + 240, height: ABYSS.blackBottom - ABYSS.blackTop + 200 });
      this.blackSpecks.position.set(ABYSS.x0 - 120, ABYSS.blackTop - 100);
      this.blackSpecks.blendMode = 'add';
      this.blackSpecks.alpha = 0.6;
      this.world.addChildAt(this.blackSpecks, this.world.getChildIndex(this.blackWater) + 1);
      const clip = new Graphics().poly(this.blackShape).fill(0xffffff);
      this.world.addChild(clip);
      this.blackSpecks.mask = clip;
    }
    // The hab: the painting replaces the drawn capsule; its porthole lights move onto the painted portholes.
    if (T.hab && this.habG) {
      for (const c of this.habG.children) c.visible = false;
      this.habG.clear();
      const x = LANDER.x;
      const top = ceilY(x);
      // The bore shaft still runs up through the ice above it.
      this.habG.rect(x - LANDER.shaftW / 2, top - 900, LANDER.shaftW, 900).fill({ color: 0x050b10 });
      const w = 300;
      const h = (w * T.hab.height) / T.hab.width;
      const sp = sprite(T.hab, 0.5, 0);
      sp.scale.set(w / T.hab.width);
      sp.position.set(x, top - 18);
      this.objects.addChildAt(sp, this.objects.getChildIndex(this.habG) + 1);
      this.habSprite = sp;
      const hl = this.habLights.clear();
      hl.removeChildren().forEach((c) => c.destroy());
      const addHabGlow = (gx: number, gy: number, sx: number, sy: number, alpha: number) => {
        const gs = new Sprite(softGlow());
        gs.anchor.set(0.5);
        gs.position.set(gx, gy);
        gs.scale.set(sx / 128, sy / 128);
        gs.tint = AMBER;
        gs.alpha = alpha;
        hl.addChild(gs);
      };
      // Soft radial glow dead-center on both painted portholes + soft spill below the moonpool hatch (no hard circles!)
      for (const rx of [-0.155, 0.165]) {
        const py = top - 18 + h * 0.56;
        addHabGlow(x + rx * w, py, 96, 96, 0.42);
      }
      addHabGlow(x, top - 18 + h * 0.96, 210, 120, 0.22);
    }
    // Painted midground ice-boulder & crystal ridge layered cleanly BEHIND Kestrel & the seabed!
    if (T.fg_ice_ridge && !this.fgRidge) {
      const ridge = new TilingSprite({
        texture: T.fg_ice_ridge,
        width: 2400,
        height: 260,
      });
      ridge.alpha = 0.85;
      ridge.tint = 0x66788c; // set back into the murk, so the seabed in front stays the brighter edge
      this.fgRidge = ridge;
      this.zoneBack.addChild(ridge);
    }
    // Glyph pillars.
    GLYPHS.forEach((gl, i) => {
      const hang = gl.id === 'bell';
      const t = hang ? T.glyph_hang : T.glyph_stand;
      // (In 3D, drawn with the terrain: europaFeatures3d.ts.)
      if (!t || this.terrain3d) return;
      this.glyphArt[i].visible = false;
      const sp = sprite(t, 0.5, hang ? 0 : 1);
      sp.scale.set(140 / t.height);
      sp.position.set(gl.x, hang ? gl.y - 70 : gl.y + 72);
      this.objects.addChild(sp);
    });
    // Pickups.
    for (const sp0 of EUROPA_SPOTS) {
      const c = this.spotViews.get(sp0.id);
      const t = T[sp0.kind];
      if (!c || !t) continue;
      (c.children[0] as Graphics).visible = false;
      // Biome 4's song shards on the caverns' roof hang point-down.
      const hanging = sp0.kind === 'shard' && sp0.y < floorY(sp0.x) - 200;
      const sp = sprite(t, 0.5, sp0.kind === 'rime' ? 0.1 : 0.85);
      sp.scale.set((sp0.kind === 'frond' ? 56 : sp0.kind === 'rime' ? 52 : sp0.kind === 'shard' ? 34 : 40) / Math.max(t.width, t.height));
      if (hanging) sp.scale.y *= -1;
      sp.position.set(sp0.x, sp0.kind === 'rime' ? sp0.y - 18 : hanging ? sp0.y - 22 : sp0.y + 6);
      c.addChild(sp);
    }
    // Creatures: the painted body inside each view, the glow sheet as added light.
    const swapGlow = (old: Container, t: Texture | undefined, w: number): Container => {
      if (!t) return old;
      const sp = sprite(t, 0.5, 0.5);
      sp.scale.set(w / t.width);
      this.light.addChildAt(sp, this.light.getChildIndex(old));
      old.destroy();
      return sp;
    };
    for (const m of this.moths) {
      if (!T.moth) break;
      m.view.children[0].visible = false;
      const sp = sprite(T.moth, 0.5, 0.5);
      sp.scale.set(64 / T.moth.width);
      m.view.addChild(sp);
      m.glow = swapGlow(m.glow, T.moth_glow, 64);
    }
    for (const h of this.horns) {
      if (!T.glasshorn) break;
      h.view.children[0].visible = false;
      const sp = sprite(T.glasshorn, 0.5, 0.62);
      sp.scale.set(150 / T.glasshorn.width);
      h.view.addChild(sp);
      h.glow = swapGlow(h.glow, T.glasshorn_glow, 150);
    }
    if (T.krill)
      for (let n = 0; n < this.krill.length; n++) {
        const list: Sprite[] = [];
        for (let i = 0; i < 10; i++) {
          const sp = sprite(T.krill, 0.5, 0.5);
          sp.scale.set(16 / T.krill.width);
          sp.alpha = 0.85;
          this.objects.addChild(sp);
          list.push(sp);
        }
        this.krillSprites.push(list);
      }
    // The rays (Kestrel's and the wild ones).
    this.ray.applyArt(T);
    this.calf.applyArt(T);
    for (const w of this.wildRays) w.view.applyArt(T);
    // The kin and their gates (on black, so they are drawn as added light).
    if (T.kin) for (let i = 0; i < 5; i++) this.light.addChild((this.kinSprites[i] = sprite(T.kin, 0.5, 0.5)));
    if (T.kin_gate) for (let i = 0; i < 2; i++) this.light.addChild((this.gateSprites[i] = sprite(T.kin_gate, 0.5, 0.5)));
    this.applyYoungArt();
    // Redraw what is drawn from state: the ice and floes, the vents, the hab's pieces.
    this.brokenSig = '-';
    this.ventsDrawn = false;
    this.modSig = '-';
  }

  /** Crossfade the zone layers by where the camera is (screen-wide, with parallax). */
  private updateZones(cam: { x: number; y: number; zoom: number }, screen: { w: number; h: number }): void {
    if (!this.zones.length) return;
    const vw = screen.w / cam.zoom;
    const vh = screen.h / cam.zoom;
    const cx = cam.x + vw / 2;
    const cy = cam.y + vh / 2;
    const sm = (t: number) => {
      const u = Math.max(0, Math.min(1, t));
      return u * u * (3 - 2 * u);
    };
    const inAbyss = sm((cx - ABYSS.x0) / 300) * (1 - sm((cx - (ABYSS.x1 - 300)) / 300));
    const deep = inAbyss * sm((cy - ABYSS.blackTop) / (ABYSS.blackBottom - ABYSS.blackTop));
    const w: Record<string, number> = {
      ice: 1 - sm((cx - 5900) / 500),
      passage: sm((cx - 5900) / 500) * (1 - sm((cx - 8300) / 500)),
      floes: sm((cx - 8300) / 500) * (1 - deep),
      deep,
      caverns: 0,
      plumes: 0,
    };
    // Biome 4: the caverns take over past the cliff (with the ice shelf's paintings until they have their own).
    const cave = sm((cx - (CAVERNS.x0 - 100)) / 400);
    w.floes *= 1 - cave;
    // Biome 5: the plume fields past the caverns (with the caverns' paintings, warmed, until they have their own).
    const plume = sm((cx - (PLUME_FIELD.x0 - 100)) / 400);
    const hasPlumes = this.zones.some((z) => z.id === 'plumes' && (z.bg || z.mid));
    if (this.zones.some((z) => z.id === 'caverns' && (z.bg || z.mid))) w.caverns = cave * (hasPlumes ? 1 - plume : 1);
    else w.ice += cave;
    if (hasPlumes) w.plumes = plume;
    for (const z of this.zones) {
      const a = w[z.id];
      const [z0, z1] = ZONE_SPAN[z.id];
      const prog = Math.max(0, Math.min(1, (cx - z0) / (z1 - z0)));
      if (z.bg) {
        // Layer 1 (0.08x slow parallax drift across the distant background painting)
        const t = z.bg.texture;
        const k = Math.max(screen.w * 1.14 / t.width, screen.h * 1.08 / t.height);
        z.bg.scale.set(k);
        z.bg.position.set(-prog * (t.width * k - screen.w), (screen.h - t.height * k) * 0.5);
        z.bg.alpha = a;
        z.bg.visible = a > 0.01;
        z.bg.tint = 0x8a9aa8;
      }
      // Layer 2 (midground ~0.35x) and Layer 4 (near foreground ~1.4x) cross-zone parallax sweep
      for (const [layer, wide, alpha] of [
        [z.mid, 1.38, 0.72],
        [z.fg, 1.85, 0.86],
      ] as const) {
        if (!layer) continue;
        const t = layer.texture;
        const k = Math.max(screen.h / t.height, (screen.w * wide) / t.width);
        layer.scale.set(k);
        layer.position.set(-prog * (t.width * k - screen.w), screen.h - t.height * k);
        layer.alpha = a * alpha;
        layer.visible = a > 0.01;
        layer.tint = layer === z.mid ? 0x9aaab8 : 0x5c6e7c;
      }
    }
    // Biome 4 borrows the ice shelf's paintings until it has its own: tinted cold violet in the caverns.
    if (!w.caverns && cave > 0) {
      const mix = (a: number, b: number, k: number) => {
        const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
        return (ch(16) << 16) | (ch(8) << 8) | ch(0);
      };
      for (const z of this.zones) {
        if (z.id !== 'ice') continue;
        if (z.bg) z.bg.tint = mix(0x8a9aa8, 0x6a5a98, cave);
        if (z.mid) z.mid.tint = mix(0x9aaab8, 0x7a6ab0, cave);
        if (z.fg) z.fg.tint = mix(0x6a7a88, 0x4a4078, cave);
      }
    }
    // The plume fields borrow the caverns' paintings until they have their own: tinted warm (hot vents, thin ice).
    if (!hasPlumes && plume > 0)
      for (const z of this.zones) {
        if (z.id !== 'caverns') continue;
        const k = plume;
        const warm = (base: number) => {
          const ch = (s: number, to: number) => Math.round(((base >> s) & 255) * (1 - k) + to * k);
          return (ch(16, 0xc8) << 16) | (ch(8, 0xa8) << 8) | ch(0, 0x9a);
        };
        if (z.bg) z.bg.tint = warm(0x8a9aa8);
        if (z.mid) z.mid.tint = warm(0x9aaab8);
        if (z.fg) z.fg.tint = warm(0x6a7a88);
      }
    // The floe field's painted sky, standing on the water line, drifting slowly.
    if (this.skyArt) {
      const t = this.skyArt.texture;
      // One painting (it doesn't tile), a little wider than the view, sliding slowly as you cross the field.
      const k = Math.max((vw * 1.3) / t.width, 760 / t.height);
      const drift = Math.max(-1, Math.min(1, (cx - (FLOE_X0 + FLOE_X1) / 2) / 3000));
      this.skyArt.scale.set(k);
      this.skyArt.position.set(cx - (t.width * k) / 2 - drift * vw * 0.12, -t.height * k + 30);
      this.skyArt.visible = cx > FLOE_X0 - 1200;
    }
  }

  // ---------------------------------------------------------------------------
  // Static art.

  /** The parts that never change: the sky with Jupiter, the far parallax ice, the foreground icicles, and the glow past the wall. */
  private drawStatic(): void {
    const rand = mulberry32(0xe0e0a);
    // The sky over the open water (behind everything; the ice covers it wherever there is ice).
    const sky = this.sky;
    sky.rect(-600, -3200, EUROPA_W + 1200, 3200).fill(SKY_GRAD);
    for (let i = 0; i < 420; i++) sky.circle(-600 + rand() * (EUROPA_W + 1200), -3100 + rand() * 3050, 0.6 + rand() * 1.6).fill({ color: 0xf4f8ff, alpha: 0.35 + rand() * 0.55 });
    // Jupiter: huge and banded, low over the floe field. It sits in a slow parallax layer (see update)
    // so it hangs in the sky wherever Kestrel surfaces in the field.
    const jg = new Graphics();
    const jx = 0;
    const jy = -300;
    const jr = 380;
    jg.circle(jx, jy, jr + 40).fill({ color: 0xe8c9a0, alpha: 0.07 });
    jg.circle(jx, jy, jr).fill({ color: 0xd9b58a });
    const bands = [0xc49a6c, 0xe8d2b0, 0xb0805a, 0xf0e0c8, 0xb88c64, 0xe2c8a4, 0xa87452];
    bands.forEach((c, i) => {
      const y0 = jy - jr + (i + 0.6) * ((jr * 2) / (bands.length + 1));
      const half = Math.sqrt(Math.max(0, jr * jr - (y0 - jy) ** 2));
      jg.ellipse(jx, y0, half * 0.98, 16 + (i % 3) * 8).fill({ color: c, alpha: 0.75 });
    });
    jg.ellipse(jx + jr * 0.35, jy + jr * 0.3, 52, 28).fill({ color: 0xc0623e, alpha: 0.8 });
    // Day and night: a soft light crescent on the left, a darker one on the right, both inside the disc.
    const crescent = (side: number, inner: number, color: number, alpha: number) => {
      const pts: number[] = [];
      for (let k = 0; k <= 24; k++) {
        const a = -Math.PI / 2 + (k / 24) * Math.PI;
        pts.push(jx + side * Math.cos(a) * jr, jy + Math.sin(a) * jr);
      }
      for (let k = 24; k >= 0; k--) {
        const a = -Math.PI / 2 + (k / 24) * Math.PI;
        pts.push(jx + side * Math.cos(a) * jr * inner, jy + Math.sin(a) * jr);
      }
      jg.poly(pts).fill({ color, alpha });
    };
    crescent(-1, 0.55, 0xffffff, 0.07);
    crescent(1, 0.25, 0x000000, 0.3);
    crescent(1, 0.7, 0x000000, 0.2);
    this.jupiter.addChild(jg);
    // Only ever in the sky (above the water line), whatever the parallax does.
    const clip = new Graphics().rect(-1e5, -1e5, 2e5 + EUROPA_W, 1e5).fill({ color: 0xffffff });
    this.world.addChild(clip);
    this.jupiter.mask = clip;
    // Far parallax: hanging ice columns under the ice shelf, and a dim seabed ridge everywhere.
    const far = new Graphics();
    for (let i = 0; i < 24; i++) {
      const x = i * 255 + rand() * 120;
      const top = ceilY(x) - 200;
      const len = 180 + rand() * 360;
      far.poly([x - 40, top, x + 40, top, x + 8, top + len, x - 6, top + len]).fill({ color: 0x14283a, alpha: 0.7 });
    }
    for (let x = -400; x < EUROPA_W + 400; x += 40) {
      const y = floorY(Math.max(0, Math.min(EUROPA_W, x))) - 120 - Math.sin(x * 0.003) * 50;
      far.rect(x, y, 41, 900).fill({ color: 0x101c26, alpha: 0.75 });
    }
    this.far.addChild(far);
    // Light from the open sky, filtering down into the floe field's water.
    const shaft = new Graphics();
    shaft.rect(FLOE_X0 - 200, 0, FLOE_X1 - FLOE_X0 + 400, 700).fill(SURFACE_GLOW);
    this.surfaceGlow.addChild(shaft);
    // The glow past the wall, where the passage comes out.
    const seam = new Sprite(softGlow());
    seam.anchor.set(0.5);
    seam.tint = 0x8fdcff;
    seam.alpha = 0.2;
    seam.scale.set(520 / 128, 700 / 128);
    seam.position.set(PASSAGE.x1 - 300, PASSAGE.roof - 100);
    this.light.addChild(seam);
    // Foreground: a few dark icicle silhouettes under the ice shelf (drawn over the actors).
    for (let i = 0; i < 16; i++) {
      const x = 200 + rand() * (ICE_WALL_X - 400);
      const y = ceilY(x) - 10;
      this.fg.poly([x - 14, y, x + 14, y, x + 2, y + 60 + rand() * 90]).fill({ color: 0x08121a, alpha: 0.55 });
    }
  }

  /** Build Europa's 4-layer parallax depth silhouettes (Layer 1: 0.10x, Layer 2: 0.42-0.46x, Layer 4: 1.38x). */
  private buildParallaxLayers(): void {
    const r1 = mulberry32(0xe1a1);
    const REF_Y = 380;

    // Layer 1 — Distant environment (0.10x camera speed): massive icy seamounts, submerged monoliths & ancient kin ruin arches.
    const farG = new Graphics();
    const farSpan = EUROPA_W * 0.14 + 2600;
    farG.moveTo(-600, 2600);
    for (let x = -600; x <= farSpan; x += 28) {
      const ridge = Math.sin(x * 0.0024) * 140 + Math.sin(x * 0.0061 + 1.4) * 75 + Math.sin(x * 0.013 + 3.1) * 32;
      farG.lineTo(x, 420 - ridge);
    }
    farG.lineTo(farSpan, 2600).closePath().fill({ color: 0x0e2030, alpha: 0.48 });
    for (let x = -200; x < farSpan - 200; x += 340 + r1() * 380) {
      const y0 = 435 - (Math.sin(x * 0.0024) * 140 + Math.sin(x * 0.0061 + 1.4) * 75);
      const w = 75 + r1() * 110;
      const h = 95 + r1() * 155;
      const roll = r1();
      if (roll < 0.5) {
        // Jagged ice-seamount spire
        farG.moveTo(x - w * 0.55, y0 + 50).lineTo(x - w * 0.12, y0 - h * 0.72).lineTo(x + w * 0.06, y0 - h).lineTo(x + w * 0.28, y0 - h * 0.55).lineTo(x + w * 0.58, y0 + 50).closePath().fill({ color: 0x102638, alpha: 0.46 });
      } else if (roll < 0.78) {
        // Ancient sunken Choir-kin monolith pair
        const mw = w * 0.25;
        farG.moveTo(x - mw, y0 + 45).lineTo(x - mw * 0.8, y0 - h * 0.92).lineTo(x + mw * 0.6, y0 - h).lineTo(x + mw, y0 + 45).closePath().fill({ color: 0x122a3e, alpha: 0.44 });
        farG.moveTo(x + mw * 1.5, y0 + 45).lineTo(x + mw * 1.65, y0 - h * 0.48).lineTo(x + mw * 2.35, y0 - h * 0.4).lineTo(x + mw * 2.5, y0 + 45).closePath().fill({ color: 0x122a3e, alpha: 0.44 });
      } else {
        // Distant sunken ice/stone ruin arch
        const hw = w * 0.72;
        const lw = hw * 0.30;
        farG.moveTo(x - hw, y0 + 45).lineTo(x - hw * 0.92, y0 - h * 0.65).quadraticCurveTo(x, y0 - h * 1.05, x + hw * 0.92, y0 - h * 0.65).lineTo(x + hw, y0 + 45)
          .lineTo(x + hw - lw, y0 + 45).lineTo(x + hw - lw * 1.1, y0 - h * 0.44).quadraticCurveTo(x, y0 - h * 0.72, x - hw + lw * 1.1, y0 - h * 0.44).lineTo(x - hw + lw, y0 + 45).closePath().fill({ color: 0x122a3e, alpha: 0.44 });
      }
    }
    this.euFar.addChild(farG);

    // Layer 2 — Middle background (0.46x silhouettes & 0.42x distant swimming flocks): ice arches, brine chimneys, abandoned trusses & distant life.
    const r2 = mulberry32(0xe2a2);
    const midG = new Graphics();
    for (let wx = 120; wx < EUROPA_W - 200; wx += 520 + r2() * 540) {
      const base = floorY(wx) + 30;
      const mx = wx * 0.46;
      const my = REF_Y + (base - REF_Y) * 0.46;
      const w = 95 + r2() * 115;
      const h = 85 + r2() * 110;
      const roll = r2();
      if (roll < 0.45) {
        // Crystalline brine-coral / chimney fan cluster
        for (let b = 0; b < 5; b++) {
          const t = (b / 4) * 2 - 1;
          const tx = mx + t * w * 0.55;
          const ty = my - h * (0.62 + (1 - Math.abs(t)) * 0.38);
          midG.moveTo(mx - 6, my + 12).quadraticCurveTo(mx + t * w * 0.22, my - h * 0.45, tx, ty).quadraticCurveTo(mx + t * w * 0.22 + 8, my - h * 0.45, mx + 6, my + 12).closePath().fill({ color: 0x163144, alpha: 0.36 });
        }
      } else if (roll < 0.78) {
        // Ice-rock arch silhouette
        const hw = w * 0.85;
        const lw = hw * 0.32;
        midG.moveTo(mx - hw, my + 20).lineTo(mx - hw * 0.9, my - h * 0.6).quadraticCurveTo(mx, my - h, mx + hw * 0.9, my - h * 0.6).lineTo(mx + hw, my + 20)
          .lineTo(mx + hw - lw, my + 20).lineTo(mx + hw - lw * 1.1, my - h * 0.4).quadraticCurveTo(mx, my - h * 0.68, mx - hw + lw * 1.1, my - h * 0.4).lineTo(mx - hw + lw, my + 20).closePath().fill({ color: 0x163144, alpha: 0.34 });
      } else {
        // Abandoned survey piling / ice-drill truss silhouette
        for (let i = 0; i < 3; i++) midG.rect(mx - w * 0.4 + (i / 2) * w * 0.8 - 3, my - h, 6, h + 20).fill({ color: 0x163144, alpha: 0.32 });
        midG.rect(mx - w * 0.45, my - h * 0.84, w * 0.9, 7).fill({ color: 0x163144, alpha: 0.32 });
        midG.moveTo(mx - w * 0.4, my - h * 0.8).lineTo(mx, my - h * 0.25).stroke({ color: 0x163144, width: 4, alpha: 0.32 });
        midG.moveTo(mx + w * 0.4, my - h * 0.8).lineTo(mx, my - h * 0.25).stroke({ color: 0x163144, width: 4, alpha: 0.32 });
      }
    }
    this.euMid.addChild(midG);

    // Distant swimming Europa flocks (0.42x speed)
    for (let i = 0; i < 18; i++) {
      const wx = 300 + i * (EUROPA_W / 18) + r2() * 450;
      const top = ceilY(wx);
      const bot = floorY(wx);
      const wy = Math.max(top + 110, Math.min(bot - 110, (top + bot) * 0.5 + (r2() - 0.5) * 260));
      const dir = r2() < 0.5 ? 1 : -1;
      const fg = new Graphics();
      const count = 5 + Math.floor(r2() * 6);
      for (let k = 0; k < count; k++) {
        const fx = (r2() - 0.5) * 90;
        const fy = (r2() - 0.5) * 32;
        const sz = 4.5 + r2() * 4.0;
        fg.ellipse(fx, fy, sz, sz * 0.36).fill({ color: 0x8ad0e0, alpha: 0.30 });
        fg.moveTo(fx - dir * sz * 0.85, fy).lineTo(fx - dir * sz * 1.65, fy - sz * 0.48).lineTo(fx - dir * sz * 1.65, fy + sz * 0.48).closePath().fill({ color: 0x8ad0e0, alpha: 0.26 });
      }
      this.euMidLife.addChild(fg);
      this.euMidFlocks.push({
        g: fg,
        baseX: wx * 0.42,
        baseY: REF_Y + (wy - REF_Y) * 0.42,
        span: 200 + r2() * 240,
        speed: 9 + r2() * 11,
        phase: r2() * Math.PI * 2,
        dir,
      });
    }

    // Layer 4 — Near foreground (1.38x speed, softly blurred): dark foreground ice crags, fronds & overhead icicles.
    const r4 = mulberry32(0xe4a4);
    const fgG = new Graphics();
    for (let fx = 240; fx < EUROPA_W - 240; fx += 760 + r4() * 660) {
      const bot = floorY(fx) + 84;
      const rw = 105 + r4() * 135;
      const rh = 42 + r4() * 64;
      // Dark foreground ice/basalt boulder along bottom edge
      fgG.moveTo(fx - rw * 0.55, bot + 60);
      for (let s = 0; s <= 7; s++) {
        const a = Math.PI * (1 - s / 7);
        const jag = 0.82 + r4() * 0.34;
        fgG.lineTo(fx + Math.cos(a) * rw * 0.5 * jag, bot - Math.sin(a) * rh * jag);
      }
      fgG.lineTo(fx + rw * 0.55, bot + 60).closePath().fill({ color: 0x061018, alpha: 0.86 });
      // Dark crystalline frond / brine coral silhouette beside the foreground rock
      if (r4() < 0.6) {
        const cx = fx + (r4() - 0.5) * rw * 0.4;
        const cy = bot - rh * 0.52;
        const cw = 36 + r4() * 44;
        const ch = 48 + r4() * 68;
        for (let b = 0; b < 5; b++) {
          const t = (b / 4) * 2 - 1;
          fgG.moveTo(cx - 4, cy + 8).quadraticCurveTo(cx + t * cw * 0.25, cy - ch * 0.45, cx + t * cw * 0.6, cy - ch * (0.65 + (1 - Math.abs(t)) * 0.35))
            .quadraticCurveTo(cx + t * cw * 0.25 + 6, cy - ch * 0.45, cx + 4, cy + 8).closePath().fill({ color: 0x0a1c26, alpha: 0.82 });
        }
      }
      // Dark foreground hanging icicle cluster along the upper edge when under the ice shelf
      const top = ceilY(fx);
      if (top > 10 && r4() < 0.55) {
        for (let k = -1; k <= 1; k++) {
          const ix = fx + k * 28 + (r4() - 0.5) * 14;
          const il = 48 + r4() * 72;
          fgG.poly([ix - 12, top - 40, ix + 12, top - 40, ix + 2, top - 40 + il]).fill({ color: 0x061018, alpha: 0.72 });
        }
      }
    }
    this.euNearFg.addChild(fgG);
  }

  /** Update Europa's 4-layer parallax, foreground bokeh, 2.5D perspective water surface, light shafts & swim wakes. */
  private updateParallaxAndWater(
    dt: number,
    t: number,
    cam: { x: number; y: number; zoom: number },
    screen: { w: number; h: number },
    diver: { x: number; y: number; vx?: number; vy?: number; facing: number; lampOn: boolean },
    ray: RayLook | null,
  ): void {
    const z = cam.zoom;
    const vw = screen.w / z;
    const vh = screen.h / z;
    const camCX = cam.x + vw * 0.5;
    const camCY = cam.y + vh * 0.5;
    const REF_Y = 380;

    // Layer 1 (0.10x), Layer 2 (0.46x / 0.42x), Layer 4 (1.38x)
    this.euFar.scale.set(z);
    this.euFar.position.set(screen.w * 0.5 - camCX * 0.10 * z, screen.h * 0.5 - (REF_Y + (camCY - REF_Y) * 0.10) * z);

    this.euMid.scale.set(z);
    this.euMid.position.set(screen.w * 0.5 - camCX * 0.46 * z, screen.h * 0.5 - (REF_Y + (camCY - REF_Y) * 0.46) * z);

    const fox = camCX * 0.42;
    const foy = REF_Y + (camCY - REF_Y) * 0.42;
    this.euMidLife.scale.set(z);
    this.euMidLife.position.set(screen.w * 0.5 - fox * z, screen.h * 0.5 - foy * z);
    for (const fl of this.euMidFlocks) {
      const x = fl.baseX + Math.sin(t * (fl.speed / fl.span) + fl.phase) * fl.span * fl.dir;
      const y = fl.baseY + Math.sin(t * 0.45 + fl.phase * 1.7) * 14;
      const vis = Math.abs(x - fox) < vw * 0.9 && Math.abs(y - foy) < vh * 0.9;
      fl.g.visible = vis;
      if (vis) fl.g.position.set(x, y);
    }

    if (this.fgRidge) {
      // It stands behind the seabed: it sinks out of view as the camera leaves the floor, and is hidden in the passage.
      const rh = Math.round(screen.h * 0.22);
      const sc = rh / Math.max(1, this.fgRidge.texture.height);
      const sunk = Math.max(0, (floorY(Math.max(0, Math.min(EUROPA_W, camCX))) - camCY) * 0.52 * z - screen.h * 0.5);
      this.ridgeSunk += (sunk - this.ridgeSunk) * Math.min(1, dt * 4);
      this.fgRidge.visible = this.ridgeSunk < rh && (camCX < PASSAGE.x0 || camCX > PASSAGE.x1);
      this.fgRidge.width = screen.w + 4;
      this.fgRidge.height = rh - 2 * sc;
      this.fgRidge.tileScale.set(sc);
      this.fgRidge.tilePosition.x = -camCX * 0.52 * z;
      // (Skip the texture's clear top rows: sampled there, the tile's dark foot would wrap in as a line.)
      this.fgRidge.tilePosition.y = -2 * sc;
      this.fgRidge.position.set(-2, screen.h - rh + 2 * sc + 2 + this.ridgeSunk);
    }
    const fz = z * 1.24;
    this.euNearFg.scale.set(fz);
    this.euNearFg.position.set(screen.w * 0.5 - camCX * 1.38 * fz, screen.h * 0.5 - camCY * 1.08 * fz + 44 * z);
    this.euNearFg.alpha = Math.max(0, Math.min(0.88, (1300 - vh) / 400));

    // Layer 4 out-of-focus foreground bokeh ice motes streaming past at 1.55x-1.95x camera speed
    const bk = this.euBokeh.clear();
    const bw = screen.w + 80;
    const bh = screen.h + 80;
    for (let i = 0; i < 24; i++) {
      const par = 1.55 + (i % 5) * 0.10;
      const r = 4.5 + (i % 4) * 3.2;
      const sx = (((i * 271.7 - camCX * par * z + t * (10 + (i % 4) * 5)) % bw) + bw) % bw - 40;
      const sy = (((i * 157.3 - camCY * par * 0.65 * z + t * (6 + (i % 3) * 4)) % bh) + bh) % bh - 40;
      bk.circle(sx, sy, r).fill({ color: 0xcbefff, alpha: 0.055 });
      bk.circle(sx, sy, r * 0.52).fill({ color: 0xeaf8ff, alpha: 0.065 });
    }

    // Europa 2.5D Perspective Open-Water Surface + Jupiter Fresnel Glints + Ice-Filtered Volumetric Shafts
    // Active over the open Floe Field (FLOE_X0..FLOE_X1) and the Skylight when near the surface!
    const wf = this.waterFx.clear();
    const viewX0 = cam.x - 80;
    const viewX1 = cam.x + vw + 80;
    for (const sp of this.shaftPool) sp.visible = false;
    let shaftIdx = 0;
    const openSpans: [number, number][] = [[FLOE_X0 - 40, FLOE_X1 + 40]];
    if (ceilY(SKYLIGHT.x) < 0) openSpans.push([SKYLIGHT.x - SKYLIGHT.half, SKYLIGHT.x + SKYLIGHT.half]);
    const dpr = typeof devicePixelRatio === 'number' ? Math.min(2, Math.max(1, devicePixelRatio)) : 1;
    this.sea3d?.update(t, cam.x, cam.y, vw, vh, screen.w * dpr, screen.h * dpr, openSpans, cam.x * 0.88 + 2000);
    if (cam.y < 520) {
      const spans = openSpans;
      const camAbove = Math.max(0, Math.min(1, (260 - camCY) / 300));
      const planeH = 12 + camAbove * 20;
      for (const [s0, s1] of spans) {
        const x0 = Math.max(s0, viewX0);
        const x1 = Math.min(s1, viewX1);
        if (x1 <= x0) continue;
        // 1) Organic, feathered volumetric light shafts (soft radial glow stretched & tilted — zero hard polygon edges!)
        const startSlot = Math.floor(x0 / 230);
        const endSlot = Math.ceil(x1 / 230);
        for (let slot = startSlot; slot <= endSlot; slot++) {
          const jitter = Math.sin(slot * 12.9898) * 78;
          const sx = slot * 230 + jitter;
          if (sx < s0 + 20 || sx > s1 - 20) continue;
          let sp = this.shaftPool[shaftIdx];
          if (!sp) {
            sp = new Sprite(softGlow());
            sp.anchor.set(0.5, 0.14);
            this.shaftLayer.addChild(sp);
            this.shaftPool.push(sp);
          }
          shaftIdx++;
          const sway = Math.sin(t * 0.38 + slot * 1.73) * 0.045;
          const wScale = (0.75 + 0.65 * (0.5 + 0.5 * Math.sin(slot * 4.17))) * 1.5;
          const hScale = (2.8 + 1.4 * (0.5 + 0.5 * Math.cos(slot * 2.91))) * 1.35;
          const pulse = 0.055 + 0.038 * Math.sin(t * 0.65 + slot * 2.13);
          sp.visible = true;
          sp.position.set(sx + Math.sin(t * 0.3 + slot) * 18, -10);
          sp.rotation = -0.24 + sway + Math.sin(slot * 7.1) * 0.05;
          sp.scale.set(wScale, hScale);
          sp.tint = slot % 3 === 0 ? 0xd2e8f6 : 0x9cd4ea;
          sp.alpha = pulse;
        }
        // 2) Slender 2.5D perspective liquid surface plane (calm flat distant horizon + live foreground ripples!)
        const step = 18;
        const waveAt = (wx: number) => {
          let w = Math.sin(wx * 0.022 + t * 1.9) * 2.6 + Math.sin(wx * 0.056 - t * 2.8) * 1.1;
          const dx = wx - diver.x;
          if (Math.abs(diver.y) < 95 && Math.abs(dx) < 160) {
            w += Math.sin(dx * 0.09 - t * 6.5) * 3.8 * Math.exp(-(dx * dx) / 4800);
          }
          return w;
        };
        const topPts: number[] = [];
        const botPts: number[] = [];
        for (let wx = x0; wx <= x1; wx += step) {
          const farY = -planeH + Math.sin(wx * 0.003 + t * 0.35) * 1.2;
          topPts.push(wx, farY);
          botPts.push(wx, waveAt(wx));
        }
        const polyPts: number[] = [...topPts];
        for (let i = botPts.length - 2; i >= 0; i -= 2) polyPts.push(botPts[i], botPts[i + 1]);
        // Translucent cold-ocean Fresnel top plane (the 3D water draws its own, and its own glints).
        if (!this.sea3d) wf.poly(polyPts).fill({ color: 0x3a647c, alpha: 0.42 + camAbove * 0.24 });
        // Shimmering pale-amber Jupiter & icy silver Fresnel micro-glints across the receding surface
        for (let wx = Math.floor(x0 / 48) * 48; wx < x1 && !this.sea3d; wx += 48) {
          const wy = -planeH * (0.25 + 0.55 * (0.5 + 0.5 * Math.sin(wx * 0.037 + t * 0.8)));
          const glint = 0.22 + 0.38 * Math.pow(0.5 + 0.5 * Math.sin(wx * 0.08 + t * 2.6), 4);
          const col = (Math.floor(wx / 48) % 3 === 0) ? 0xe8c9a0 : 0xcbf0ff;
          wf.ellipse(wx, wy, 14, 1.8).fill({ color: col, alpha: glint * (0.45 + camAbove * 0.45) });
        }
        // Crisp foreground surface-tension meniscus crest
        wf.moveTo(botPts[0], botPts[1]);
        for (let i = 2; i < botPts.length; i += 2) wf.lineTo(botPts[i], botPts[i + 1]);
        wf.stroke({ color: 0xd8f4ff, width: 2.0, alpha: 0.72 });
      }
    }

    // Localized optical-style slipstream water wakes behind Kestrel & Floe Ray
    const dvx = diver.vx ?? (dt > 0.001 ? (diver.x - this.prevDiverX) / dt : 0);
    const dvy = diver.vy ?? (dt > 0.001 ? (diver.y - this.prevDiverY) / dt : 0);
    const dSpd = Math.hypot(dvx, dvy);
    // Open-lead breach / plunge splash spray whenever Kestrel crosses y = 0 in open water!
    const inOpenLead = (diver.x > FLOE_X0 - 40 && diver.x < FLOE_X1 + 40) || (ceilY(SKYLIGHT.x) < 0 && Math.abs(diver.x - SKYLIGHT.x) < SKYLIGHT.half);
    if (inOpenLead && ((this.prevDiverY >= 0 && diver.y < 0) || (this.prevDiverY < 0 && diver.y >= 0)) && Math.abs(dvy) > 45) {
      const nDrops = Math.min(18, 8 + Math.floor(Math.abs(dvy) / 28));
      for (let i = 0; i < nDrops && this.splashDrops.length < 48; i++) {
        const spread = (i / Math.max(1, nDrops - 1) - 0.5) * 2.2;
        this.splashDrops.push({
          x: diver.x + spread * 16,
          y: -2,
          vx: dvx * 0.25 + spread * (55 + (i % 3) * 28),
          vy: -(95 + Math.min(180, Math.abs(dvy) * 0.55) + (i % 4) * 24),
          age: 0,
          r: 1.8 + (i % 3) * 0.9,
        });
      }
    }
    this.prevDiverX = diver.x;
    this.prevDiverY = diver.y;
    this.wakeEmitClock = Math.max(0, this.wakeEmitClock - dt);
    if (dSpd > 42 && dSpd < 900 && diver.y > 4 && this.wakeEmitClock <= 0 && this.wakeTrail.length < 32) {
      this.wakeTrail.push({ x: diver.x - (dvx / dSpd) * 20, y: diver.y - (dvy / dSpd) * 20, vx: dvx * 0.14, vy: dvy * 0.14, age: 0, r: 9 + Math.min(10, dSpd * 0.025) });
      if (ray) {
        this.wakeTrail.push({ x: ray.x - ray.facing * 52, y: ray.y + 4, vx: -ray.facing * 18, vy: 0, age: 0, r: 16 });
      }
      this.wakeEmitClock = 0.075;
    }
    // Cold seabed silt puffs when Kestrel or the Floe Ray skims close to the ocean floor!
    this.siltEmitClock = Math.max(0, this.siltEmitClock - dt);
    const floorDist = floorY(diver.x) - diver.y;
    if (floorDist < 72 && floorDist > -20 && dSpd > 48 && this.siltEmitClock <= 0 && this.siltPuffs.length < 28) {
      for (let i = 0; i < 3; i++) {
        this.siltPuffs.push({
          x: diver.x + (i - 1) * 14,
          y: floorY(diver.x) - 4,
          vx: -dvx * 0.12 + (i - 1) * 16,
          vy: -(10 + i * 7),
          age: 0,
          r: 8 + i * 4,
        });
      }
      this.siltEmitClock = 0.14;
    }
    const wk = this.wakeFx.clear();
    for (let i = this.wakeTrail.length - 1; i >= 0; i--) {
      const p = this.wakeTrail[i];
      p.age += dt;
      if (p.age >= 0.75) {
        this.wakeTrail.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt - 4 * dt;
      const u = p.age / 0.75;
      const rr = p.r * (1 + u * 1.45);
      wk.ellipse(p.x, p.y, rr * 1.35, rr * 0.55).stroke({ color: 0xa6e4f2, width: 1.5 * (1 - u), alpha: (1 - u) * 0.28 });
    }
    for (let i = this.siltPuffs.length - 1; i >= 0; i--) {
      const s = this.siltPuffs[i];
      s.age += dt;
      if (s.age >= 1.35) {
        this.siltPuffs.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 1 - Math.min(1, dt * 1.8);
      s.vy *= 1 - Math.min(1, dt * 1.2);
      const u = s.age / 1.35;
      wk.circle(s.x, s.y, s.r * (1 + u * 2.1)).fill({ color: 0x5c7a88, alpha: (1 - u) * 0.22 });
    }
    for (let i = this.splashDrops.length - 1; i >= 0; i--) {
      const d = this.splashDrops[i];
      d.age += dt;
      d.vy += 420 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.age >= 0.9 || d.y > 6) {
        this.splashDrops.splice(i, 1);
        continue;
      }
      const a = Math.max(0, 1 - d.age / 0.9);
      wf.circle(d.x, d.y, d.r).fill({ color: 0xe4f8ff, alpha: a * 0.85 });
    }

    // Dancing icy-cyan caustics (Floe Field & Skylight), warm vent shimmer (Abyss & Plumes), & living Brine Pool haloclines!
    const cf = this.causticFx.clear();
    // 1) Living brine pool halocline ripples & rising wisps
    for (const bp of BRINE_POOLS) {
      if (bp.x + bp.w < viewX0 || bp.x - bp.w > viewX1) continue;
      const bx0 = bp.x - bp.w * 0.48;
      const bx1 = bp.x + bp.w * 0.48;
      const by = floorY(bp.x) - 3;
      cf.moveTo(bx0, by);
      for (let x = bx0 + 12; x <= bx1; x += 12) {
        cf.lineTo(x, by + Math.sin(x * 0.065 + t * 2.2) * 1.8 + Math.sin(x * 0.14 - t * 3.1) * 0.8);
      }
      cf.stroke({ color: 0x9ef0dc, width: 1.8, alpha: 0.48 });
      // Subtle shimmering halocline sheen & rising brine wisps
      for (let k = 0; k < 4; k++) {
        const wx = bx0 + ((k * 0.27 + (t * 0.04) % 1) % 1) * (bx1 - bx0);
        const rise = ((t * 14 + k * 19) % 34);
        cf.ellipse(wx + Math.sin(t * 1.8 + k) * 6, by - rise, 10 + rise * 0.25, 2.2).fill({ color: 0x7fd8c8, alpha: (1 - rise / 34) * 0.16 });
      }
    }
    // 2) Ice-refracted cyan caustics dancing along seabed & floe undersides in Floe Field & broken Skylight
    const cStart = Math.max(FLOE_X0 - 40, Math.floor(viewX0 / 54) * 54);
    const cEnd = Math.min(FLOE_X1 + 40, viewX1);
    for (let x = cStart; x < cEnd; x += 54) {
      const fy = floorY(x);
      if (fy < cam.y + vh + 40 && fy > cam.y - 40) {
        const wv = 0.5 + 0.5 * Math.sin(x * 0.045 + t * 2.4 + Math.sin(x * 0.017 - t * 1.1) * 1.8);
        cf.ellipse(x + Math.sin(t * 1.3 + x * 0.03) * 10, fy - 4, 24 + wv * 18, 4.5).fill({ color: 0xaef0ff, alpha: (0.06 + wv * 0.12) * Math.exp(-Math.max(0, fy) / 1400) });
      }
    }
    // 3) Warm copper-amber geothermal shimmer around Warm Deep vents & Plume Fields
    for (const v of DEAD_VENTS) {
      if (v.x < viewX0 - 220 || v.x > viewX1 + 220) continue;
      const vy = floorY(v.x);
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.2 + v.x * 0.02);
      cf.ellipse(v.x + Math.sin(t * 1.7 + v.x) * 8, vy - 14, 52 + pulse * 18, 12).fill({ color: 0xffa65c, alpha: 0.07 + pulse * 0.05 });
    }
  }

  /** The ice and the seabed; redrawn when the crest breaks something open. */
  private drawTerrain(): void {
    const g = this.terrain.clear();
    for (const c of g.removeChildren()) c.destroy();
    const rand = mulberry32(0xe0e0b);
    const STEP = 16;
    // Painted ground (art/europaGround.ts), once its textures are in; otherwise the code-drawn look.
    const P = this.terrain3d ? null : this.iceGround.textures;
    this.caverns?.setPainted(!!P);
    // The ice ceiling, in runs (it is open to the sky over the floe field and any broken skylight).
    const iceFill = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0x0a1a2a },
        { offset: 0.85, color: ICE_DEEP },
        { offset: 1, color: ICE },
      ],
      textureSpace: 'local',
    });
    const at = (x: number) => ceilY(Math.max(0, Math.min(EUROPA_W, x)));
    // The ice's top: kilometres up, except over the plume fields (biome 5), where the ice is thin
    // and its snowy top lies just above the water, under the open sky.
    const top = (px: number) => (px > PLUME_FIELD.x0 - 60 ? -70 + Math.sin(px * 0.013) * 8 : -3000);
    let run: number[] = [];
    const flush = (_x: number) => {
      // (In 3D the mesh is the ice: its face, its top and its snow.)
      if (run.length >= 4 && !this.terrain3d) {
        const topEdge: number[] = [];
        for (let i = run.length - 2; i >= 0; i -= 2) topEdge.push(run[i], top(run[i]));
        // Painted: the flat ice only carries on above the painted ice, so it never shows between the icicles.
        const under = P ? run.map((v, i) => (i % 2 ? Math.max(v - 200, top(run[i - 1])) : v)) : run;
        g.poly([...under, ...topEdge]).fill(this.art ? { color: 0x081521 } : iceFill);
        if (run[run.length - 2] > PLUME_FIELD.x0 - 60) {
          // Snow on the thin ice, and its lit edge.
          const snow: number[] = [];
          for (let i = 0; i < run.length; i += 2) if (run[i] > PLUME_FIELD.x0 - 60) snow.push(run[i], top(run[i]) - 10);
          for (let i = run.length - 2; i >= 0; i -= 2) if (run[i] > PLUME_FIELD.x0 - 60) snow.push(run[i], top(run[i]) + 6);
          if (snow.length >= 6) g.poly(snow).fill({ color: 0xeef6fa, alpha: 0.9 });
        }
        const edge = () => {
          for (let i = 2; i < run.length; i += 2) g.moveTo(run[i - 2], run[i - 1]).lineTo(run[i], run[i + 1]);
        };
        if (!P) {
          if (this.art) {
            // A soft lit lip, whatever height the roof is at.
            for (const [wd, al] of [[90, 0.12], [44, 0.2], [16, 0.3]] as const) {
              edge();
              g.stroke({ color: ICE_DEEP, width: wd, alpha: al, alignment: 1 });
            }
          }
          edge();
          g.stroke({ color: ICE_HI, width: 3, alpha: 0.35 });
        }
      }
      run = [];
    };
    for (let x = -600; x <= EUROPA_W + 600; x += STEP) {
      const c = at(x);
      if (c === OPEN) flush(x - STEP);
      else run.push(x, c);
    }
    flush(EUROPA_W + 600);
    // Painted ice mass and icicle edge along the roof, clean gaps where it is open to the sky.
    const inX = (x: number) => Math.max(0, Math.min(EUROPA_W, x));
    const ground = P ? createEuropaGround(P, (x) => floorY(inX(x)), at, top, OPEN, ABYSS.floor + 1500) : [];
    for (const m of ground) if (m.label.includes('Roof')) g.addChild(m);
    for (let i = 0; i < 70; i++) {
      const x = rand() * ICE_WALL_X;
      const y = ceilY(x);
      if (y === OPEN) continue;
      // (The same draws either way, so the icicles below land in the same places.)
      const x2 = x + (rand() - 0.5) * 40;
      const y2 = y - 40 - rand() * 80;
      if (!this.terrain3d && !P) g.moveTo(x, y - 4).lineTo(x2, y2).stroke({ color: ICE_HI, width: 1, alpha: 0.18 });
    }
    // The thin patch over biome 1 (lighter, cracked) until the crest breaks it; then a shaft up to the sky.
    // (Painted: its own layer over the painted ice, a little brighter so it still reads as thin.)
    if (ceilY(SKYLIGHT.x) !== OPEN) {
      const y = ceilY(SKYLIGHT.x);
      const pg = P ? new Graphics() : g;
      if (P) {
        // Daylight soaking through the thin ice, with no hard edge.
        for (const [w, h, al] of [[SKYLIGHT.half * 3, 150, 0.4], [SKYLIGHT.half * 1.8, 96, 0.5]] as const) {
          const sp = new Sprite(softGlow());
          sp.anchor.set(0.5);
          sp.tint = ICE_HI;
          sp.alpha = al;
          sp.scale.set(w / 128, h / 128);
          sp.position.set(SKYLIGHT.x, y - 26);
          g.addChild(sp);
        }
        g.addChild(pg);
      } else pg.rect(SKYLIGHT.x - SKYLIGHT.half, y - 60, SKYLIGHT.half * 2, 60).fill({ color: ICE_HI, alpha: 0.28 });
      for (let k = -2; k <= 2; k++) pg.moveTo(SKYLIGHT.x + k * 24, y).lineTo(SKYLIGHT.x + k * 30 + 10, y - 50).stroke({ color: 0xffffff, width: 1.2, alpha: 0.4 });
    } else this.waterLine(g, SKYLIGHT.x - SKYLIGHT.half, SKYLIGHT.x + SKYLIGHT.half);
    // Icicles under the shelf (decoration only: they never snag the diver). Long and thick in the icicle forest.
    for (let x = 140; x < ICE_WALL_X - 60; x += 18 + rand() * 30) {
      const forest = Math.max(0, 1 - Math.abs(x - 4500) / 600);
      if (rand() > 0.45 + forest * 0.5) continue;
      const y = ceilY(x) - 2;
      if (y === OPEN) continue;
      const len = 14 + rand() * 40 + forest * (60 + rand() * 120);
      const w = 4 + rand() * 6 + forest * 6;
      if (P) continue;
      g.poly([x - w, y, x + w, y, x + w * 0.15, y + len]).fill({ color: ICE, alpha: 0.95 });
      g.poly([x - w * 0.6, y, x - w * 0.1, y, x, y + len * 0.8]).fill({ color: ICE_HI, alpha: 0.35 });
    }
    // The open water's surface over the floe field, and the floes floating on it.
    this.waterLine(g, FLOE_X0 - 60, FLOE_X1 + 200);
    const A = this.art?.europa;
    const paint = (t: Texture, x: number, y: number, w: number, ay: number) => {
      const sp = new Sprite(t);
      sp.anchor.set(0.5, ay);
      sp.scale.set(w / t.width);
      sp.position.set(x, y);
      g.addChild(sp);
    };
    for (const f of FLOES) {
      if (f.thin && this.brokenFloes.has(f.id)) continue;
      const ft = f.thin ? A?.floe_thin : A?.floe;
      if (ft) {
        // Fit the painted iceberg's underwater keel right down to f.depth so rime crystals & collision align seamlessly!
        const ay = f.thin ? 0.36 : 0.5;
        const sp = new Sprite(ft);
        sp.anchor.set(0.5, ay);
        const sx = (f.w * 1.12) / Math.max(1, ft.width);
        const sy = Math.max(sx, ((f.depth + 10) / (1 - ay)) / Math.max(1, ft.height));
        sp.scale.set(sx, sy);
        sp.position.set(f.x, 0);
        g.addChild(sp);
        continue;
      }
      const x0 = f.x - f.w / 2;
      const x1 = f.x + f.w / 2;
      // A slab of ice: a lumpy snow top a little above the water, sides that slope in, and a
      // rough, rounded underside (most of a floe is under water).
      const pts: number[] = [];
      for (let x = x0 + 10; x <= x1 - 10; x += 18) pts.push(x, -20 - Math.sin(x * 0.04 + f.x) * 5 - rand() * 5);
      pts.push(x1 + 6, -4, x1 - 6, f.depth * 0.5);
      for (let x = x1 - 20; x >= x0 + 20; x -= 18) {
        const u = (x - x0) / f.w;
        pts.push(x, f.depth * (0.75 + 0.25 * Math.sin(u * Math.PI)) - rand() * 12);
      }
      pts.push(x0 + 6, f.depth * 0.5, x0 - 6, -4);
      g.poly(pts).fill({ color: f.thin ? 0x9fc4d8 : 0x5f8aa8, alpha: f.thin ? 0.72 : 0.96 }).stroke({ color: ICE_HI, width: 2, alpha: 0.45 });
      // The part above water: bright snow and a pale band at the waterline.
      const top: number[] = [];
      for (let i = 0; i < pts.length; i += 2) if (pts[i + 1] < 0) top.push(pts[i], pts[i + 1]);
      top.push(x1 + 6, 0, x0 - 6, 0);
      g.poly(top).fill({ color: 0xf2f8fc, alpha: 0.92 });
      g.rect(x0, -2, f.w, 6).fill({ color: 0xbfe4f0, alpha: 0.5 });
      if (f.thin) for (let k = 0; k < 4; k++) g.moveTo(x0 + 30 + k * 70, f.depth * 0.7).lineTo(x0 + 50 + k * 70, 0).stroke({ color: 0xffffff, width: 1.2, alpha: 0.5 });
      else g.ellipse(f.x - f.w * 0.15, f.depth * 0.45, f.w * 0.22, f.depth * 0.18).fill({ color: ICE_HI, alpha: 0.12 });
    }
    // The seabed: painted icy basalt strata & snowy rime-ice crust when loaded, with code-drawn fallback.
    const floorPts: number[] = [-600, ABYSS.floor + 1500];
    for (let x = -600; x <= EUROPA_W + 600; x += STEP) floorPts.push(x, floorY(Math.max(0, Math.min(EUROPA_W, x))));
    floorPts.push(EUROPA_W + 600, ABYSS.floor + 1500);
    if (this.terrain3d || P) {
      // The 3D seabed is the rock and its rime; the painted one is drawn below.
    } else if (A?.seabed_tile) {
      g.poly(floorPts).fill(SILT);
      const mask = new Graphics().poly(floorPts).fill(0xffffff);
      const strata = new TilingSprite({
        texture: A.seabed_tile,
        width: EUROPA_W + 1200,
        height: ABYSS.floor + 1800,
      });
      strata.position.set(-600, 0);
      strata.tileScale.set(0.85, 0.85);
      strata.mask = mask;
      g.addChild(mask, strata);
      // Natural snowy-blue rime frost rim hugging ONLY the top seabed contour (skipping near-vertical cliff drops!).
      for (const [wd, al, color] of [[10, 0.52, 0x6c96b0], [4, 0.62, 0xbce0f2]] as const) {
        const dy = wd > 5 ? 2 : 0;
        for (let x = 0; x < EUROPA_W; x += STEP) {
          const y0 = floorY(x);
          const y1 = floorY(x + STEP);
          if (Math.abs(y1 - y0) <= 24) g.moveTo(x, y0 + dy).lineTo(x + STEP, y1 + dy);
        }
        g.stroke({ color, width: wd, alpha: al, cap: 'round' });
      }
    } else {
      g.poly(floorPts).fill(SILT);
      for (let x = 0; x < EUROPA_W; x += STEP) g.moveTo(x, floorY(x)).lineTo(x + STEP, floorY(x + STEP));
      g.stroke({ color: SILT_HI, width: 5, alpha: 0.8 });
      for (let i = 0; i < 300; i++) {
        const x = rand() * EUROPA_W;
        g.ellipse(x, floorY(x) + 6 + rand() * 30, 3 + rand() * 7, 2 + rand() * 3).fill({ color: SILT_HI, alpha: 0.5 });
      }
    }
    for (const m of ground) if (!m.label.includes('Roof')) g.addChild(m);
    const bg = P ? g.addChild(new Graphics()) : g;
    // The far shore of the floe field: ice rising out of the water.
    // Brine pools: a flat, glassy surface lying in the hollow.
    for (const p of BRINE_POOLS) {
      const top = Math.min(floorY(p.x - p.w / 2 - 40), floorY(p.x + p.w / 2 + 40)) + 6;
      const pts: number[] = [];
      for (let x = p.x - p.w / 2 - 50; x <= p.x + p.w / 2 + 50; x += 8) {
        const fy = floorY(x);
        if (fy > top) pts.push(x, Math.max(top, Math.min(fy, top + 400)));
      }
      if (pts.length < 6) continue;
      // In 3D (europaFeatures3d.ts), drawn with the terrain.
      if (this.terrain3d) continue;
      if (A?.brine_pool) {
        paint(A.brine_pool, p.x, top - 6, p.w + 140, 0.14);
        continue;
      }
      const poly = [pts[0], top, ...pts, pts[pts.length - 2], top];
      bg.poly(poly).fill({ color: BRINE, alpha: 0.92 });
      bg.moveTo(pts[0], top).lineTo(pts[pts.length - 2], top).stroke({ color: GLOW_TEAL, width: 2, alpha: 0.5 });
      for (const side of [-1, 1]) bg.ellipse(p.x + side * (p.w / 2 + 20), floorY(p.x + side * (p.w / 2 + 20)) - 2, 46, 8).fill({ color: 0xd8e4e4, alpha: 0.45 });
    }
  }

  /** Biome 3's fixed art: the warm wash over the vent floor, and the black-water band. */
  private drawDeep(): void {
    const warm = new Graphics();
    warm.rect(ABYSS.x0, ABYSS.blackBottom, ABYSS.x1 - ABYSS.x0, ABYSS.floor - ABYSS.blackBottom + 200).fill(WARM_GRAD);
    warm.alpha = 0.55;
    this.surfaceGlow.addChild(warm);
    const b = this.blackWater;
    // Silky-smooth vertical gradients tucked behind the abyss cliffs (zero horizontal OR vertical edge lines!).
    // (Its sides follow the cliffs, so the rock beside it keeps its own light.)
    const wall = (y: number, side: 1 | -1) => {
      let x: number = side > 0 ? ABYSS.x0 : ABYSS.x1;
      while (floorY(x) < y && x > ABYSS.x0 - 1 && x < ABYSS.x1 + 1) x += side * 2;
      return x - side * 4;
    };
    const band = (y0: number, y1: number) => {
      const w: number[] = [];
      const e: number[] = [];
      for (let k = 0; k <= 20; k++) {
        const y = y0 + ((y1 - y0) * k) / 20;
        w.push(wall(y, 1), y);
        e.unshift(wall(y, -1), y);
      }
      return [...w, ...e];
    };
    const topFade = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 'rgba(0, 0, 0, 0)' },
        { offset: 1, color: 'rgba(0, 0, 0, 1)' },
      ],
    });
    const botFade = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 'rgba(0, 0, 0, 1)' },
        { offset: 1, color: 'rgba(0, 0, 0, 0)' },
      ],
    });
    b.poly(band(ABYSS.blackTop - 220, ABYSS.blackTop + 40)).fill(topFade);
    b.poly(band(ABYSS.blackTop + 40, ABYSS.blackBottom + 160)).fill({ color: 0x000000 });
    b.poly(band(ABYSS.blackBottom + 160, ABYSS.blackBottom + 400)).fill(botFade);
    this.blackShape = band(ABYSS.blackTop - 100, ABYSS.blackBottom + 100);
  }

  /** The vents: cold grey chimneys, or rekindled ones glowing amber; the hearth always faintly warm. */
  private drawVents(lit: string[]): void {
    const g = this.ventArt.clear();
    for (const c of this.ventGlow.removeChildren()) c.destroy();
    const gl = new Graphics();
    this.ventGlow.addChild(gl);
    const soft = (x: number, y: number, r: number, tint: number, alpha: number) => {
      const sp = new Sprite(softGlow());
      sp.anchor.set(0.5);
      sp.tint = tint;
      sp.alpha = alpha;
      sp.scale.set((r * 2) / 128);
      sp.position.set(x, y);
      this.ventGlow.addChild(sp);
    };
    for (const c of this.ventSprites.removeChildren()) c.destroy();
    const A = this.art?.europa;
    const chimney = (x: number, hot: boolean, h: number) => {
      const base = floorY(x);
      const tex = h > 200 ? A?.hearth : hot ? A?.vent_lit : A?.vent_cold;
      if (tex) {
        const sp = new Sprite(tex);
        sp.anchor.set(0.5, 1);
        sp.scale.set((h + 40) / tex.height);
        sp.position.set(x, base + 24);
        this.ventSprites.addChild(sp);
        if (hot) {
          soft(x, base - h - 30, 200, 0xff8a3a, 0.45);
          soft(x, base - h, 70, 0xffd090, 0.6);
        }
        return;
      }
      g.poly([x - 60, base + 20, x + 60, base + 20, x + 22, base - h, x - 22, base - h]).fill({ color: hot ? 0x3a2a22 : 0x2a3036 }).stroke({ color: INK, width: 2 });
      g.ellipse(x, base - h, 24, 8).fill({ color: hot ? 0xff9a40 : 0x15191c });
      if (hot) {
        gl.ellipse(x, base - h, 20, 7).fill({ color: 0xffb060, alpha: 0.9 });
        soft(x, base - h - 40, 200, 0xff8a3a, 0.45);
        soft(x, base - h - 10, 70, 0xffd090, 0.6);
      }
    };
    for (const v of DEAD_VENTS) chimney(v.x, lit.includes(v.id), 180);
    chimney(HEARTH.x, true, 260);
  }

  /** The kin sing a note (it flashes in them), during the song. */
  /**
   * What the base's inside shows of the ocean around it (Colin, Nov 29, 2026): everything in the
   * world but Kestrel and the base's own hulls (the rooms are what you're standing in).
   */
  oceanLayers(): Container[] {
    return this.world.children.filter((c) => c !== this.actors && c !== this.modules) as Container[];
  }

  /** Phase 7: the song crystal thrown up the great plume, a bright note rising into space. */
  songRise(): void {
    this.plumes.songRise();
  }

  /** Biome 4: a singing crystal rang (its index in CRYSTALS). */
  ringCrystal(i: number): void {
    this.caverns.ring(i);
  }

  flashKin(note: number): void {
    this.kinNote = note;
    this.kinNoteK = 1;
  }

  /** The surface of open water: a pale line with a shimmer, seen from below. */
  private waterLine(g: Graphics, x0: number, x1: number): void {
    g.rect(x0, 0, x1 - x0, 4).fill({ color: 0xbfe4f0, alpha: 0.45 });
    g.rect(x0, 4, x1 - x0, 30).fill({ color: 0x7fb4c8, alpha: 0.12 });
  }

  private drawLander(): void {
    const x = LANDER.x;
    const top = ceilY(x);
    const g = new Graphics();
    // The bore shaft up through the ice: a dark tube with a brass liner.
    g.rect(x - LANDER.shaftW / 2, top - 900, LANDER.shaftW, 900).fill({ color: 0x050b10 });
    g.rect(x - LANDER.shaftW / 2 - 6, top - 900, 6, 900).fill({ color: BRASS, alpha: 0.6 });
    g.rect(x + LANDER.shaftW / 2, top - 900, 6, 900).fill({ color: BRASS, alpha: 0.6 });
    // The hab: a riveted gunmetal capsule hanging on brass struts under the shaft, with a moon pool below.
    const hy = top + 30;
    for (const sx of [-60, 60]) g.moveTo(x + sx * 0.5, top).lineTo(x + sx, hy + 20).stroke({ color: BRASS, width: 5 });
    g.roundRect(x - 120, hy, 240, 150, 60).fill(STEEL).stroke({ color: INK, width: 3 });
    g.roundRect(x - 110, hy + 8, 220, 22, 12).fill({ color: STEEL_LIGHT, alpha: 0.45 });
    for (const bx of [-70, 70]) g.rect(x + bx - 6, hy, 12, 150).fill(BRASS);
    for (let k = 0; k < 9; k++) g.circle(x - 100 + k * 25, hy + 138, 1.8).fill(BRASS_HI);
    // Portholes (amber), one with Linnea's jar in it.
    for (const px of [-35, 35]) {
      g.circle(x + px, hy + 62, 20).fill(BRASS).stroke({ color: INK, width: 2 });
      g.circle(x + px, hy + 62, 15).fill({ color: 0x3a2a14 });
    }
    // Linnea: a soft peach axolotl curled in a water jar behind the west porthole.
    g.ellipse(x - 35, hy + 66, 9, 6).fill({ color: 0xf0b49a });
    g.circle(x - 41, hy + 62, 4).fill({ color: 0xf5c2ac });
    for (const a of [-0.9, -0.5, -0.1]) g.moveTo(x - 44, hy + 60).lineTo(x - 44 + Math.cos(a + Math.PI) * 6, hy + 60 + Math.sin(a + Math.PI) * 6).stroke({ color: 0xe89a86, width: 1.6 });
    // The moon pool's lip underneath (where Kestrel comes and goes).
    g.ellipse(x, hy + 150, 70, 10).fill({ color: 0x0a1418 }).stroke({ color: BRASS, width: 3 });
    // The module ring round the hab's waist: two sockets, left and right.
    for (const sx of [-1, 1]) g.roundRect(x + sx * 130 - 14, hy + 50, 28, 40, 6).fill({ color: STEEL_LIGHT }).stroke({ color: INK, width: 2 });
    const t = new Text({ text: 'PETREL · HAB', style: { fontFamily: 'monospace', fontSize: 11, fontWeight: 'bold', fill: BRASS_HI, letterSpacing: 2 } });
    t.anchor.set(0.5);
    t.position.set(x, hy + 112);
    g.addChild(t);
    this.objects.addChild(g);
    this.habG = g;
    // The hab's warm light, added on top.
    const hl = this.habLights;
    for (const px of [-35, 35]) {
      hl.circle(x + px, hy + 62, 13).fill({ color: AMBER, alpha: 0.75 });
      hl.circle(x + px, hy + 62, 60).fill({ color: AMBER, alpha: 0.12 });
    }
    hl.ellipse(x, hy + 190, 120, 70).fill({ color: AMBER, alpha: 0.07 });
  }

  private drawGlyphs(): void {
    for (const gl of GLYPHS) {
      const g = new Graphics();
      const up = gl.id === 'bell';
      // An ice pillar (standing, or hanging), with rings cut into it.
      if (up) g.poly([gl.x - 30, gl.y - 60, gl.x + 30, gl.y - 60, gl.x + 16, gl.y + 50, gl.x - 16, gl.y + 50]).fill({ color: ICE, alpha: 0.95 });
      else g.poly([gl.x - 22, gl.y + 70, gl.x + 22, gl.y + 70, gl.x + 30, gl.y - 50, gl.x - 30, gl.y - 50]).fill({ color: ICE, alpha: 0.95 });
      g.poly(up ? [gl.x - 30, gl.y - 60, gl.x - 10, gl.y - 60, gl.x - 6, gl.y + 50, gl.x - 16, gl.y + 50] : [gl.x - 22, gl.y + 70, gl.x - 8, gl.y + 70, gl.x - 10, gl.y - 50, gl.x - 30, gl.y - 50]).fill({ color: ICE_HI, alpha: 0.3 });
      // (In 3D, the pillar is drawn with the terrain: europaFeatures3d.ts. Its glow stays.)
      g.visible = !this.terrain3d;
      this.objects.addChild(g);
      this.glyphArt.push(g);
      const glow = new Graphics();
      glow.ellipse(gl.x, gl.y, 16, 7).stroke({ color: 0x6ff3ff, width: 2, alpha: 0.8 });
      glow.ellipse(gl.x, gl.y, 7, 16).stroke({ color: 0xb07cff, width: 1.6, alpha: 0.7 });
      // Biome 4: a tune glyph shows its notes as rings of colour, top to bottom.
      if (gl.tune) gl.tune.notes.forEach((n, k) => glow.circle(gl.x, gl.y - 40 + k * 20, 7).fill({ color: NOTE_COLOR[n] }).circle(gl.x, gl.y - 40 + k * 20, 13).fill({ color: NOTE_COLOR[n], alpha: 0.3 }));
      this.light.addChild(glow);
      this.glyphGlow.push(glow);
    }
  }

  private drawSpots(): void {
    for (const [idx, s] of EUROPA_SPOTS.entries()) {
      const c = new Container();
      // Pivot at (s.x, s.y) so pull-in & scale animations pivot cleanly around the pickup without moving child art.
      c.pivot.set(s.x, s.y);
      c.position.set(s.x, s.y);
      const g = new Graphics();
      if (s.kind === 'rime') {
        for (let i = 0; i < 5; i++) g.poly([s.x - 10 + i * 5, s.y - 16, s.x - 7 + i * 5, s.y - 16, s.x - 8 + i * 5, s.y + 10 + (i % 2) * 8]).fill({ color: 0xdff4ff, alpha: 0.9 });
      } else if (s.kind === 'brine') {
        g.roundRect(s.x - 16, s.y - 4, 32, 10, 4).fill({ color: 0xeef4f2 }).stroke({ color: 0x8aa0a4, width: 1 });
        for (let i = 0; i < 4; i++) g.rect(s.x - 12 + i * 7, s.y - 9 - (i % 2) * 3, 5, 6).fill({ color: 0xf8fbfb });
      } else if (s.kind === 'shard') {
        // A splinter of singing crystal: three violet-white prisms (pointing down from the roof).
        const dir = s.y < floorY(s.x) - 200 ? 1 : -1;
        for (const [dx, h] of [[-7, 20], [0, 30], [8, 16]] as const) g.poly([s.x + dx - 4, s.y, s.x + dx + 4, s.y, s.x + dx, s.y + dir * h]).fill({ color: 0xe8dcff, alpha: 0.9 }).stroke({ color: 0xb07cff, width: 1.2, alpha: 0.7 });
      } else {
        for (let i = 0; i < 4; i++) g.moveTo(s.x - 6 + i * 4, s.y + 10).quadraticCurveTo(s.x - 12 + i * 8, s.y - 14, s.x - 4 + i * 6, s.y - 26).stroke({ color: 0xbfe8e0, width: 2.2, alpha: 0.85 });
      }
      c.addChild(g);
      // Soft radial ambient glow + crisp Earth-style 4-point twinkling star sparkle (no hard circles!).
      const starCol = s.kind === 'shard' ? 0xf2dcff : s.kind === 'frond' ? 0xd8fff2 : 0xf4fcff;
      const glint = new Sprite(softGlow());
      glint.anchor.set(0.5);
      glint.position.set(s.x, s.y - 4);
      glint.scale.set(0.28);
      glint.tint = starCol;
      glint.alpha = 0.18;
      const star = new Graphics();
      const sr = 8.5;
      star.poly([0, -sr, sr * 0.22, 0, 0, sr, -sr * 0.22, 0]).fill({ color: starCol });
      star.poly([-sr, 0, 0, sr * 0.22, sr, 0, 0, -sr * 0.22]).fill({ color: starCol });
      star.position.set(s.x + 2, s.y - 8);
      this.light.addChild(glint, star);
      c.on('removed', () => {
        glint.destroy();
        star.destroy();
      });
      const meta = c as Container & { glint?: Sprite; star?: Graphics; phase?: number };
      meta.glint = glint;
      meta.star = star;
      meta.phase = idx * 1.37;
      this.spotLayer.addChild(c);
      this.spotViews.set(s.id, c);
    }
  }

  /** Play the Earth-style pull-into-bag & radial sparkle burst animation when a Europa material is collected. */
  collectSpot(id: string, toX: number, toY: number): void {
    const s = EUROPA_SPOTS.find((q) => q.id === id);
    if (!s) return;
    this.spotPulls.set(id, { sx: s.x, sy: s.y, tx: toX, ty: toY, t: 0 });
    const col = s.kind === 'shard' ? 0xe0b8ff : s.kind === 'frond' ? 0xaaf5dc : 0xdff6ff;
    this.pickupBursts.push({ x: s.x, y: s.y - 4, age: 0, col });
  }

  private spawnCreatures(): void {
    const rand = mulberry32(0x5eed);
    const make = (species: EuropaSpecies) => {
      const view = new Container();
      const body = new Graphics();
      const glow = new Graphics();
      if (species === 'moth') {
        body.ellipse(0, 0, 7, 4).fill({ color: 0xdfeef4 });
        for (const s of [-1, 1]) {
          body.ellipse(-3, s * 7, 9, 5).fill({ color: 0xf2fbff, alpha: 0.7 });
          body.ellipse(4, s * 6, 7, 4).fill({ color: 0xf2fbff, alpha: 0.55 });
        }
        for (const s of [-1, 1]) for (const k of [-6, -1, 4]) glow.circle(k, s * 7, 1.6).fill({ color: GLOW_TEAL });
      } else {
        body.ellipse(0, 0, 34, 9).fill({ color: 0xcfe6ee, alpha: 0.45 }).stroke({ color: 0xeaf8ff, width: 1.2, alpha: 0.6 });
        for (let k = -26; k <= 26; k += 6) body.moveTo(k, 6).lineTo(k - 3, 16).stroke({ color: 0xdcecf2, width: 1, alpha: 0.6 });
        body.poly([30, -4, 52, -16, 34, 2]).fill({ color: 0xf2fbff, alpha: 0.8 });
        glow.circle(48, -13, 4).fill({ color: GLOW_WHITE });
      }
      view.addChild(body);
      this.objects.addChild(view);
      this.light.addChild(glow);
      return { view, glow };
    };
    for (let i = 0; i < EUROPA_CREATURES.moth.count; i++) {
      const x = 1300 + rand() * 4300;
      const { view, glow } = make('moth');
      this.moths.push({ x, y: ceilY(x) + 60 + rand() * 80, vx: (rand() - 0.5) * 40, vy: 0, phase: rand() * 10, view, glow });
    }
    for (let i = 0; i < EUROPA_CREATURES.glasshorn.count; i++) {
      const { view, glow } = make('glasshorn');
      const pool = i % BRINE_POOLS.length;
      this.horns.push({ x: BRINE_POOLS[pool].x - BRINE_POOLS[pool].w / 2 - 80, pool, dir: 1, phase: rand() * 10, view, glow });
    }
  }

  /** Nearest creature to a point (for scanning), within r. */
  nearestCreature(x: number, y: number, r: number): { species: EuropaSpecies; x: number; y: number } | null {
    let best: { species: EuropaSpecies; x: number; y: number } | null = null;
    let bd = r;
    for (const m of this.moths) {
      const d = Math.hypot(m.x - x, m.y - y);
      if (d < bd) {
        bd = d;
        best = { species: 'moth', x: m.x, y: m.y };
      }
    }
    for (const h of this.horns) {
      const hy = floorY(h.x) - 18;
      const d = Math.hypot(h.x - x, hy - y);
      if (d < bd) {
        bd = d;
        best = { species: 'glasshorn', x: h.x, y: hy };
      }
    }
    const b = this.caverns.nearestBellwing(x, y, bd);
    if (b) {
      best = { species: 'bellwing', ...b };
      bd = Math.hypot(b.x - x, b.y - y);
    }
    const v = this.plumes.nearest(x, y, bd);
    if (v) best = v;
    return best;
  }

  // ---------------------------------------------------------------------------
  // Per frame.

  update(
    dt: number,
    save: SaveData,
    cam: { x: number; y: number; zoom: number },
    screen: { w: number; h: number },
    diver: { x: number; y: number; vx?: number; vy?: number; lamp: { x: number; y: number; dirX: number; dirY: number; radius: number; intensity: number; coneCos: number }; facing: number; lampOn: boolean },
    ray: RayLook | null = null,
    gland = false,
  ): void {
    this.time += dt;
    const t = this.time;
    if (this.view.visible) this.iceGround.update(dt);
    const e0 = save.europa;
    const bsig = `${e0?.skylight ? 1 : 0}|${(e0?.brokenFloes ?? []).join(',')}`;
    if (bsig !== this.brokenSig) {
      this.brokenSig = bsig;
      this.brokenFloes = new Set(e0?.brokenFloes ?? []);
      this.drawTerrain();
    }
    this.ray.view.visible = this.ray.glow.visible = !!ray;
    if (ray) this.ray.update(dt, ray);
    this.updateCalf(dt, t, save, diver);
    for (const w of this.wildRays) {
      w.x += w.dir * 60 * dt;
      if (w.x > FLOE_X1 - 300) w.dir = -1;
      if (w.x < FLOE_X0 + 400) w.dir = 1;
      w.view.update(dt, { x: w.x, y: w.y + Math.sin(t * 0.4 + w.phase) * 40, facing: w.dir, pitch: Math.sin(t * 0.4 + w.phase) * 0.2, effort: 0.1, gear: [] });
    }
    for (const k of this.krill) {
      const g = k.g.clear();
      const cx = k.x + Math.sin(t * 0.3 + k.phase) * 140;
      const cy = k.y + Math.cos(t * 0.5 + k.phase) * 40;
      for (let i = 0; i < 28; i++) {
        const a = i * 2.39 + t * (0.6 + (i % 3) * 0.2);
        const r = 10 + (i % 7) * 9;
        g.circle(cx + Math.cos(a) * r * 1.6, cy + Math.sin(a) * r * 0.6, 1.6).fill({ color: GLOW_WHITE, alpha: 0.8 });
      }
      const ki = this.krill.indexOf(k);
      const ks = this.krillSprites[ki];
      // A few krill of each swarm in 3D (creature3d.ts), swimming the same loops as the painted ones.
      if (!this.krill3d[ki] && Creature3D.enabled()) {
        this.krill3d[ki] = [];
        for (let i = 0; i < 6; i++) {
          const c = new Creature3D('europa_krill', { units: 1, tilt: 0.2 });
          this.objects.addChild(c.sprite);
          this.krill3d[ki].push(c);
        }
      }
      this.krill3d[ki]?.forEach((c, i) => {
        const a = i * 2.39 + t * (0.6 + (i % 3) * 0.2);
        const r = 14 + (i % 5) * 10;
        const shown = c.render({ dt, clip: 'Swim', rate: 1.6, heading: -Math.sin(a) >= 0 ? 1 : -1, turnRate: 6, len: 16, x: cx + Math.cos(a) * r * 1.6, y: cy + Math.sin(a) * r * 0.6, glow: 1 });
        if (ks?.[i]) ks[i].visible = !shown;
      });
      if (ks)
        ks.forEach((sp, i) => {
          const a = i * 2.39 + t * (0.6 + (i % 3) * 0.2);
          const r = 14 + (i % 5) * 10;
          sp.position.set(cx + Math.cos(a) * r * 1.6, cy + Math.sin(a) * r * 0.6);
          sp.scale.x = (Math.cos(a) > 0 ? -1 : 1) * Math.abs(sp.scale.y);
        });
    }
    // Biome 3: vents (redrawn when one is rekindled), the kin around the hearth, the black water, the gates.
    const kinState = save.europa?.kin;
    const vsig = (kinState?.vents ?? []).join(',');
    if (vsig !== this.ventSig || !this.ventsDrawn) {
      this.ventsDrawn = true;
      this.ventSig = vsig;
      this.drawVents(kinState?.vents ?? []);
    }
    this.blackWater.alpha = gland ? 0.55 : 0.97;
    this.kinNoteK = Math.max(0, this.kinNoteK - dt * 1.6);
    const kg = this.kinG.clear();
    for (const ks of this.kinSprites) ks.visible = false;
    if (Math.abs(cam.x - HEARTH.x) < 2200 && cam.y > ABYSS.blackTop - 400) {
      const light = kinLight(save);
      const cols = [0x6ff3ff, 0xb07cff, 0xff6ad5, 0xffe7a0];
      for (let i = 0; i < 5; i++) {
        const a = t * 0.18 + (i / 5) * Math.PI * 2;
        const x = HEARTH.x + Math.cos(a) * 170;
        const y = HEARTH.y - 120 + Math.sin(a) * 60 + Math.sin(t * 0.7 + i) * 14;
        // Fading: a flicker that steadies as the vents warm again.
        const flick = 1 - (1 - light) * (0.5 + 0.5 * Math.sin(t * (3 + i) + i * 2));
        const sing = this.kinNote >= 0 && i % 4 === this.kinNote ? this.kinNoteK : 0;
        const al = Math.min(1, light * flick * 0.8 + sing);
        const r = 26 + light * 12;
        const ks = this.kinSprites[i];
        if (ks) {
          ks.visible = true;
          ks.position.set(x, y);
          ks.scale.set(((90 + light * 50) * (1 + sing * 0.3)) / ks.texture.width);
          ks.alpha = Math.min(1, al * 1.1);
          continue;
        }
        kg.ellipse(x, y, r, r * 0.42).stroke({ color: cols[0], width: 2.4, alpha: al });
        kg.ellipse(x, y, r * 0.42, r).stroke({ color: cols[1], width: 2, alpha: al * 0.9 });
        kg.moveTo(x - r, y + r * 0.6).bezierCurveTo(x - r * 0.3, y + r * 1.4, x + r * 0.3, y - r * 0.2, x + r, y + r * 0.5).stroke({ color: cols[2], width: 2, alpha: al * 0.8 });
        kg.circle(x, y, 4 + sing * 6).fill({ color: sing > 0 ? cols[this.kinNote] : 0xe9fdff, alpha: Math.min(1, al + 0.2) });
        kg.circle(x, y, 60).fill({ color: 0x9fe8ff, alpha: 0.05 * light + sing * 0.15 });
      }
    }
    const gg = this.gates.clear();
    for (const gs of this.gateSprites) gs.visible = false;
    if (kinRestored(save)) {
      for (const [gi, p] of [KIN_GATES.hab, KIN_GATES.deep].entries()) {
        const pulse = 0.6 + 0.4 * Math.sin(t * 2);
        const gs = this.gateSprites[gi];
        if (gs) {
          gs.visible = true;
          gs.position.set(p.x, p.y);
          gs.scale.set(160 / gs.texture.height);
          gs.alpha = 0.75 + 0.25 * pulse;
          continue;
        }
        gg.ellipse(p.x, p.y, 44, 70).stroke({ color: 0x6ff3ff, width: 4, alpha: pulse });
        gg.ellipse(p.x, p.y, 34, 58).stroke({ color: 0xb07cff, width: 2.4, alpha: pulse * 0.8 });
        gg.ellipse(p.x, p.y, 40, 64).fill({ color: 0x9fe8ff, alpha: 0.08 });
      }
    }
    const cg = this.current.clear();
    if (Math.abs(cam.x + 600 - (PASSAGE.x0 + PASSAGE.x1) / 2) < 2200) {
      for (let i = 0; i < 40; i++) {
        const span = PASSAGE.x1 - PASSAGE.x0;
        const x = PASSAGE.x1 - ((i * 211 + t * 420) % span);
        const y = PASSAGE.roof + 30 + ((i * 53) % 260);
        cg.moveTo(x, y).lineTo(x + 40, y).stroke({ color: 0xbfe8f0, width: 1.4, alpha: 0.25 });
      }
    }
    // Background: a near-black ocean, a little lighter under the ice.
    if (screen.w !== this.bgW || screen.h !== this.bgH) {
      this.bgW = screen.w;
      this.bgH = screen.h;
      this.bg.clear().rect(0, 0, screen.w, screen.h).fill(BG_GRAD);
    }

    this.drawPod(dt);
    this.updateColdTank(save, t, dt);
    this.caverns.update(dt, t, save);
    this.plumes.update(t, save.playSeconds, save);
    this.updateZones(cam, screen);
    this.updateParallaxAndWater(dt, t, cam, screen, diver, ray);
    if (this.backdrop3d) {
      // Where the 3D background shows, the painted layers and the code-drawn silhouettes, flocks
      // and motes fade out (Colin, Dec 4, 2026).
      const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
      const camCX = cam.x + screen.w / (2 * cam.zoom);
      const camCY = cam.y + screen.h / (2 * cam.zoom);
      const cover = this.view.visible ? this.backdrop3d.update(t, camCX, camCY, cam.zoom, screen.w, screen.h, dpr) : 0;
      // Its sea's underside replaces europaSea3d's (which still draws the sea from above, under the sky).
      if (this.sea3d) this.sea3d.below.alpha = 1 - cover;
      this.zoneBack.alpha = 1 - cover;
      this.zoneFront.alpha = 1 - cover;
      this.zoneBack.visible = this.zoneBack.alpha > 0.01;
      this.zoneFront.visible = this.zoneFront.alpha > 0.01;
    }
    if (this.terrain3d && this.view.visible) {
      const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
      this.terrain3d.update(t, cam.x + screen.w / (2 * cam.zoom), cam.y + screen.h / (2 * cam.zoom), cam.zoom, screen.w, screen.h, dpr);
    }
    this.updateBase3D(save, cam, screen);
    this.world.scale.set(cam.zoom);
    this.world.position.set(-cam.x * cam.zoom, -cam.y * cam.zoom);
    this.far.position.set(cam.x * 0.35, cam.y * 0.2);
    // Jupiter drifts slowly across the sky as Kestrel crosses the floe field (and stays out of sight under the shelf, behind the ice).
    // Its centre stays a little above the view's middle (never below the horizon line), clipped to the sky.
    this.jupiter.position.set(cam.x * 0.88 + 2000, Math.min(-80, cam.y + 200) + 300);

    // Pickups: twinkling 4-point star sparkles + Earth-style pull-in animation on collection!
    for (const s of EUROPA_SPOTS) {
      const v = this.spotViews.get(s.id) as (Container & { glint?: Sprite; star?: Graphics; phase?: number }) | undefined;
      if (!v) continue;
      const pull = this.spotPulls.get(s.id);
      if (pull) {
        pull.t += dt / 0.26;
        const p = Math.min(1, pull.t);
        const ease = p * p;
        v.visible = true;
        v.position.set(pull.sx + (pull.tx - pull.sx) * ease, pull.sy + (pull.ty - pull.sy) * ease);
        v.scale.set(1 - ease * 0.8);
        if (v.glint) v.glint.visible = false;
        if (v.star) v.star.visible = false;
        if (p >= 1) {
          this.spotPulls.delete(s.id);
          v.visible = false;
          v.position.set(s.x, s.y);
          v.scale.set(1);
        }
        continue;
      }
      const here = isPresent(save, s);
      v.visible = here;
      if (here && v.scale.x !== 1) {
        v.position.set(s.x, s.y);
        v.scale.set(1);
      }
      if (v.glint) {
        v.glint.visible = here;
        v.glint.alpha = 0.14 + 0.10 * Math.sin(t * 2 + s.x);
      }
      if (v.star) {
        const beat = (t + (v.phase ?? 0)) % 3.2;
        const tw = beat < 0.52 ? Math.sin((beat / 0.52) * Math.PI) : 0;
        v.star.visible = here && tw > 0.02;
        v.star.alpha = tw;
        v.star.scale.set(0.5 + tw * 0.85);
        v.star.rotation = t * 0.85;
      }
    }
    // Render radial sparkle bursts on Europa pickup collection.
    const bg = this.burstG.clear();
    for (let i = this.pickupBursts.length - 1; i >= 0; i--) {
      const b = this.pickupBursts[i];
      b.age += dt;
      if (b.age >= 0.42) {
        this.pickupBursts.splice(i, 1);
        continue;
      }
      const u = b.age / 0.42;
      const a = (1 - u) * 0.9;
      bg.circle(b.x, b.y, 6 + u * 26).stroke({ color: b.col, width: 1.6 * (1 - u), alpha: a * 0.65 });
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2 + u * 0.5;
        const r = 4 + u * 28;
        bg.circle(b.x + Math.cos(ang) * r, b.y + Math.sin(ang) * r, 2.2 * (1 - u * 0.6)).fill({ color: b.col, alpha: a });
      }
    }
    // Glyphs pulse; once read, they settle to a steady glow.
    GLYPHS.forEach((gl, i) => {
      const read = save.europa?.scans.includes(`glyph_${gl.id}`);
      this.glyphGlow[i].alpha = read ? 0.45 : 0.55 + 0.45 * Math.sin(t * 1.6 + i);
    });

    // Rime moths flutter along under the ice and drift toward the lamp.
    for (const m of this.moths) {
      const toLamp = diver.lampOn && Math.hypot(diver.x - m.x, diver.y - m.y) < 360;
      const tx = toLamp ? diver.x + diver.facing * 60 : m.x + Math.sin(t * 0.3 + m.phase) * 80;
      const ty = toLamp ? diver.y - 30 : ceilY(m.x) + 70 + Math.sin(t * 0.5 + m.phase) * 30;
      m.vx += ((tx - m.x) * 0.4 - m.vx) * Math.min(1, dt * 1.2);
      m.vy += ((ty - m.y) * 0.4 - m.vy) * Math.min(1, dt * 1.2);
      m.x = Math.max(150, Math.min(ICE_WALL_X - 120, m.x + m.vx * dt));
      m.y = Math.max(ceilY(m.x) + 24, Math.min(floorY(m.x) - 30, m.y + m.vy * dt));
      const flap = Math.sin(t * 9 + m.phase);
      m.view.position.set(m.x, m.y);
      m.c3 ??= Creature3D.enabled() ? new Creature3D('europa_moth', { units: 2, tilt: 0.45 }) : undefined;
      const mothSp = Math.hypot(m.vx, m.vy);
      if (m.c3?.renderIn(m.view, { dt, clip: 'Swim', rate: Math.min(2, 0.8 + mothSp / 90), heading: m.vx < 0 ? -1 : 1, turnRate: 4, len: 40, x: 0, y: 0, glow: m.glow.alpha })) m.view.scale.set(1);
      else m.view.scale.set(m.vx < 0 ? -1 : 1, 0.75 + 0.25 * flap);
      m.glow.position.set(m.x, m.y);
      m.glow.scale.set(m.vx < 0 ? -1 : 1, 1);
      m.glow.alpha = 0.7 + 0.3 * Math.sin(t * 2 + m.phase);
    }
    // Glasshorns walk slowly back and forth along a brine pool's edge.
    for (const h of this.horns) {
      const p = BRINE_POOLS[h.pool];
      const x0 = p.x - p.w / 2 - 170;
      const x1 = p.x + p.w / 2 + 170;
      h.x += h.dir * 14 * dt;
      if (h.x > x1) h.dir = -1;
      if (h.x < x0) h.dir = 1;
      const y = floorY(h.x) - 14 + Math.sin(t * 2 + h.phase) * 1.5;
      h.view.position.set(h.x, y);
      h.c3 ??= Creature3D.enabled() ? new Creature3D('europa_glasshorn', { units: 4, tilt: 0.18, turn: 0.4 }) : undefined;
      if (h.c3?.renderIn(h.view, { dt, clip: 'Walk', rate: 0.45, heading: h.dir, turnRate: 1.2, len: 140, x: 0, y: 14, feet: true, glow: 1 })) h.view.scale.set(1);
      else h.view.scale.set(h.dir, 1);
      h.glow.position.set(h.x, y);
      h.glow.scale.set(h.dir, 1);
    }

    // Built pieces on the hab (and the air bell under the icicle forest), redrawn when they change.
    const e = save.europa;
    const sig = `${e?.built.join(',')}|${e?.welding?.id ?? ''}|${e?.finale?.sent ? 's' : ''}|${(e?.base?.pieces ?? []).map((p) => `${p.kind}${p.gx},${p.gy}:${p.progress === undefined ? 'b' : Math.floor(p.progress * 20)}`).join(';')}`;
    if (sig !== this.modSig) {
      this.modSig = sig;
      this.drawModules(save);
    }
    const sp = this.weldSpark.clear();
    const framing = e?.base?.pieces.find((p) => p.progress !== undefined);
    const haul = e?.haul;
    const isWelding = !haul && !!(e?.welding || framing);
    if (!this.kd13d) {
      this.kd13d = Vehicle3D.forKD1();
      if (this.kd13d) this.actors.addChild(this.kd13d.sprite);
    }
    let kdTargetX = diver.x - diver.facing * 64;
    let kdTargetY = diver.y - 44 + Math.sin(t * 2.1) * 7;
    if (isWelding) {
      const fr = framing ? pieceRect(framing) : null;
      const spot = e?.welding ? fittingSpot(save, e.welding.id) : null;
      const at = fr ? { x: fr.x + fr.w / 2, y: fr.y + fr.h / 2 } : e!.welding!.id === 'bell' ? BELL_AT : e!.welding!.id === 'songcrystal' ? { x: SONG_CRYSTAL_X, y: ceilY(SONG_CRYSTAL_X) + 190 } : spot ? { x: spot.cx, y: spot.cy } : { x: LANDER.x + 150, y: ceilY(LANDER.x) + 100 };
      kdTargetX = at.x + Math.sin(t * 2.0) * 34;
      kdTargetY = at.y - 26 + Math.cos(t * 2.9) * 14;
    }
    let kdAlpha = 1;
    if (haul) {
      const toHab = Math.sign(LANDER.x - diver.x) || 1;
      const outbound = Math.min(1, Math.max(0, save.playSeconds - haul.sentAt));
      const inbound = Math.min(1, Math.max(0, 1 - (haul.homeAt - save.playSeconds)));
      kdAlpha = Math.max(1 - outbound, inbound);
      kdTargetX += toHab * 340 * (1 - inbound);
      if (this.kd1Away && inbound > 0) {
        this.kd1Pos.x = kdTargetX;
        this.kd1Pos.y = kdTargetY;
      }
    }
    this.kd1Away = kdAlpha === 0;
    const kdBlend = 1 - Math.exp(-(isWelding ? 3.8 : 2.6) * dt);
    const prevKdX = this.kd1Pos.x;
    this.kd1Pos.x += (kdTargetX - this.kd1Pos.x) * kdBlend;
    this.kd1Pos.y += (kdTargetY - this.kd1Pos.y) * kdBlend;
    const kdDx = this.kd1Pos.x - prevKdX;
    if (Math.abs(kdDx) > 0.4) this.kd1Pos.facing = kdDx > 0 ? 1 : -1;
    else if (!isWelding) this.kd1Pos.facing = diver.facing;
    if (this.kd13d?.ready) {
      this.kd13d.sprite.visible = kdAlpha > 0;
      this.kd13d.sprite.alpha = kdAlpha;
      this.kd13d.sprite.position.set(this.kd1Pos.x, this.kd1Pos.y);
      this.kd13d.render(dt, {
        face: this.kd1Pos.facing,
        pitch: Math.max(-0.25, Math.min(0.25, (kdTargetY - this.kd1Pos.y) * 0.004)),
        size: 62,
        time: t,
        mods: isWelding ? new Set(['Mod_WeldArm']) : undefined,
      });
    } else if (isWelding) {
      sp.circle(this.kd1Pos.x, this.kd1Pos.y, 8).fill({ color: BRASS, alpha: 0.9 });
    }
    if (isWelding) {
      // Crisp tiny golden welding arc + spark streaks from KD-1's torch (no giant yellow circle!).
      const sx = this.kd1Pos.x + this.kd1Pos.facing * 14;
      const sy = this.kd1Pos.y + 10;
      const flick = 0.65 + 0.35 * Math.sin(t * 47);
      sp.circle(sx, sy, 2.5 + flick * 2).fill({ color: 0xfff6d4, alpha: 0.95 });
      for (let k = 0; k < 5; k++) {
        const ang = ((t * 17 + k * 1.43) % (Math.PI * 2));
        const len = 5 + ((k * 7 + t * 29) % 10);
        sp.moveTo(sx, sy).lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len).stroke({ color: k % 2 ? 0xffe498 : 0xffaa44, width: 1.3, alpha: 0.85 * flick });
      }
    }

    // Use the same helmet pose and gear profile as the Earth swim frame.
    const lamp = diver.lamp;
    const rayPitch = ray?.pitch ?? 0;
    const rayFacing = ray?.facing ?? diver.facing;
    const lampX = gland && ray ? ray.x + 100 * rayFacing : lamp.x;
    const lampY = gland && ray ? ray.y - 16 : lamp.y;
    const bdx = gland ? rayFacing * Math.cos(rayPitch) : lamp.dirX;
    const bdy = gland ? Math.sin(rayPitch) : lamp.dirY;
    const beamLen = gland ? 900 : lamp.radius * 0.82;
    const coneCos = gland ? 0.78 : Math.cos(Math.acos(lamp.coneCos) * 0.56);
    const lampLit = gland || lamp.intensity > 0.01;
    const strength = gland ? 0.42 : lamp.intensity * 0.16;
    this.beam.visible = this.halo.visible = lampLit;
    this.beam.position.set(lampX, lampY);
    this.beam.width = beamLen;
    this.beam.height = 2 * beamLen * Math.tan(Math.acos(coneCos));
    this.beam.rotation = Math.atan2(bdy, bdx);
    this.beam.alpha = strength;
    this.beam.tint = gland ? 0xd8fff4 : 0xffebc7;
    this.halo.position.set(lampX, lampY);
    this.halo.scale.set((gland ? 210 : 96) / 128);
    this.halo.alpha = strength * 0.32;
    this.aura.position.set(diver.x, diver.y);
    this.aura.scale.set(210 / 128);
    this.aura.alpha = 0.12;

    // Drifting ice motes pick up the same cone as the beam.
    const dg = this.dust.clear();
    for (let i = 0; i < 84; i++) {
      const x = cam.x + ((i * 173.3 + t * (6 + (i % 4) * 2)) % 1680) - 200;
      const y = cam.y + ((i * 97.1 + t * (3.5 + (i % 3) * 1.5)) % 1040);
      let boost = 0;
      if (lampLit) {
        const dx = x - lampX;
        const dy = y - lampY;
        const dist = Math.hypot(dx, dy);
        if (dist < beamLen * 0.85 && dist > 10) {
          const align = (dx * bdx + dy * bdy) / dist;
          if (align > coneCos) boost = ((align - coneCos) / (1 - coneCos)) * (1 - dist / (beamLen * 0.85));
        }
      }
      const r = (1.1 + (i % 3) * 0.45) * (1 + boost * 0.85);
      const col = boost > 0.15 ? (gland ? 0xd8fff4 : 0xfff4d6) : 0xdff4ff;
      dg.circle(x, y, r).fill({ color: col, alpha: 0.22 + boost * 0.65 });
    }
  }

  /**
   * The 3D base (base3d.ts): rebuild its model when the layout changes, and draw it for this frame.
   * The paintings it stands for (the hab, the hulls, collars and anchors) step aside once it shows.
   */
  /** Keep the 3D base's model up to date with the base (also from inside, where the rooms draw it). */
  syncBase3D(save: SaveData): void {
    const o = cellXY(0, 0);
    this.base3d?.setLayout(baseLayout(save.europa?.base?.pieces ?? []), (gx) => (ceilY(o.x + gx * BASE_CELL) - o.y) / BASE_CELL);
  }

  private updateBase3D(save: SaveData, cam: { x: number; y: number; zoom: number }, screen: { w: number; h: number }): void {
    const b3 = this.base3d;
    if (!b3) return;
    this.syncBase3D(save);
    const o = cellXY(0, 0);
    const shown = b3.ready;
    // (Back from inside, where the rooms borrowed its layer: redraw, which takes it back.)
    if (shown !== this.base3dShown || (shown && this.view.visible && b3.inner.parent !== this.modules)) {
      this.base3dShown = shown;
      this.modSig = '';
      if (this.habSprite) this.habSprite.visible = !shown;
      this.habLights.visible = !shown;
      if (this.habG) for (const c of this.habG.children) c.visible = !shown && !this.habSprite;
    }
    if (!shown || !this.view.visible) return;
    const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
    b3.render(
      { ox: o.x, oy: o.y, sx: BASE_CELL, sy: BASE_CELL, sz: BASE_CELL },
      cam.x + screen.w / (2 * cam.zoom),
      cam.y + screen.h / (2 * cam.zoom),
      cam.zoom,
      screen.w,
      screen.h,
      dpr,
      false,
    );
  }

  private drawModules(save: SaveData): void {
    // (The 3D base's two layers are kept, not destroyed.)
    this.base3dMade?.inner.removeFromParent();
    this.base3dMade?.outer.removeFromParent();
    for (const c of this.modules.removeChildren()) destroyTree(c);
    this.baseLights.clear();
    const e = save.europa;
    if (!e) return;
    const top = ceilY(LANDER.x) + 30;
    const g = new Graphics();
    const building = (id: string) => e.built.includes(id as 'still') || e.welding?.id === id;
    const A = this.art?.europa;
    const paint = (t: Texture, x: number, y: number, h: number, ay: number, alpha: number) => {
      const sp = new Sprite(t);
      sp.anchor.set(0.5, ay);
      sp.scale.set(h / t.height);
      sp.position.set(x, y);
      sp.alpha = alpha;
      this.modules.addChild(sp);
    };
    if (building('still') && A?.still) paint(A.still, LANDER.x + 168, top + 24, 130, 0, e.built.includes('still') ? 1 : 0.5);
    else if (building('still')) {
      const alpha = e.built.includes('still') ? 1 : 0.5;
      const x = LANDER.x + 150;
      g.roundRect(x - 10, top + 30, 56, 90, 20).fill({ color: STEEL, alpha }).stroke({ color: INK, width: 2, alpha });
      for (const y of [top + 50, top + 95]) g.rect(x - 10, y, 56, 6).fill({ color: BRASS, alpha });
      g.moveTo(x + 18, top + 120).lineTo(x + 18, top + 150).stroke({ color: BRASS, width: 4, alpha });
      g.circle(x + 18, top + 72, 9).fill({ color: AMBER, alpha: 0.8 * alpha });
      const t = new Text({ text: 'BS-1', style: { fontFamily: 'monospace', fontSize: 9, fill: BRASS_HI } });
      t.anchor.set(0.5);
      t.position.set(x + 18, top + 108);
      t.alpha = alpha;
      g.addChild(t);
    }
    // Phase 7: the song crystal, hung from the ice in a brass cradle just past the base's east end.
    if (building('songcrystal')) {
      const done = e.built.includes('songcrystal') && !e.finale?.sent;
      const alpha = e.built.includes('songcrystal') ? (e.finale?.sent ? 0.35 : 1) : 0.5;
      const x = SONG_CRYSTAL_X;
      const ice = ceilY(x);
      const y = ice + 190;
      // Colin's painting brings its own chain and cradle: a chain up to the ice. Drawn: a brass V.
      if (A?.song_crystal_great) {
        for (let cy = ice; cy < y - 150; cy += 12) g.roundRect(x - 3, cy, 6, 10, 3).stroke({ color: BRASS, width: 2, alpha });
      } else g.moveTo(x - 30, ice).lineTo(x, y - 70).lineTo(x + 30, ice).stroke({ color: BRASS, width: 3, alpha });
      const tex = A?.song_crystal_great ?? A?.song_crystal;
      if (tex && !e.finale?.sent) paint(tex, x, y + 60, A?.song_crystal_great ? 220 : 150, 1, alpha);
      else if (!e.finale?.sent) {
        g.poly([x, y - 80, x + 26, y - 20, x + 18, y + 55, x - 18, y + 55, x - 26, y - 20]).fill({ color: 0xe8f4ff, alpha: 0.55 * alpha }).stroke({ color: INK, width: 2, alpha });
        g.moveTo(x, y - 80).lineTo(x, y + 55).stroke({ color: 0xffffff, width: 1.5, alpha: 0.5 * alpha });
      }
      // Brass bands KD-1 welded round it, and the kin's four colours turning inside.
      if (!A?.song_crystal_great) for (const yy of [y - 30, y + 20]) g.rect(x - 28, yy, 56, 6).fill({ color: BRASS, alpha }).stroke({ color: INK, width: 1, alpha });
      // The kin's colours turning inside. The painting has its own rings, so only a faint halo round it.
      if (done && A?.song_crystal_great) this.baseLights.circle(x, y - 50, 70).fill({ color: 0xb07cff, alpha: 0.07 });
      else if (done) for (const [k, c] of [0x6ff3ff, 0xb07cff, 0xff6ad5, 0xffe7a0].entries()) this.baseLights.circle(x + (k % 2 ? 9 : -9), y - 20 + k * 18, 22).fill({ color: c, alpha: 0.28 });
      const t = new Text({ text: 'SC-1', style: { fontFamily: 'monospace', fontSize: 9, fill: BRASS_HI } });
      t.anchor.set(0.5);
      t.position.set(x, y + 72);
      t.alpha = alpha;
      g.addChild(t);
    }
    // The base (Colin, Nov 28, 2026): rooms and corridors on the grid under the ice; the
    // workshops, rooms, cold tank and ray pen are fittings inside them, seen through their windows.
    this.drawBase(save, g, paint);
    if (building('bell')) {
      const alpha = e.built.includes('bell') ? 1 : 0.5;
      const { x, y } = BELL_AT;
      g.moveTo(x, ceilY(x)).lineTo(x, y).stroke({ color: BRASS, width: 3, alpha });
      if (A?.bell) {
        // The painting's rim (its bottom) is the dome's rim, 140 across.
        const k = 150 / A.bell.width;
        paint(A.bell, x, y + 66, A.bell.height * k, 1, alpha);
        this.modules.addChildAt(g, 0);
        return;
      }
      g.moveTo(x - 70, y + 60)
        .arc(x, y + 60, 70, Math.PI, 0)
        .fill({ color: 0x9fd6e8, alpha: 0.18 * alpha })
        .stroke({ color: BRASS, width: 4, alpha });
      for (const k of [-50, 0, 50]) g.circle(x + k, y + 60 - Math.sqrt(70 * 70 - k * k), 3).fill({ color: BRASS_HI, alpha });
      g.moveTo(x - 70, y + 60).lineTo(x + 70, y + 60).stroke({ color: 0xdff4ff, width: 2, alpha: 0.6 * alpha });
    }
    this.modules.addChild(g);
  }

  /** The base's pieces: hull modules with windows, corridors joining them, anchors up to the ice. */
  private drawBase(save: SaveData, g: Graphics, paint: (t: Texture, x: number, y: number, h: number, ay: number, alpha: number) => void): void {
    const e = save.europa!;
    const pieces = e.base?.pieces ?? [];
    // In 3D (base3d.ts), the model is the hulls, collars, anchors and the rooms' insides: the
    // insides go under the fittings' paintings and the hulls over them, so the fittings stand in
    // the rooms. Only the frames KD-1 is still welding are drawn here.
    const b3 = this.base3dMade?.ready ? this.base3dMade : null;
    if (b3) this.modules.addChild(b3.inner);
    if (!pieces.length) {
      if (b3) this.modules.addChild(b3.outer);
      return;
    }
    const A = this.art?.europa;
    // The hulls go behind the paintings of the fittings (which paint() adds after this).
    g = new Graphics();
    this.modules.addChild(g);
    // Colin's painted hulls (Nov 28, 2026) go on top of the fittings: their windows are see-through.
    const tops: Sprite[] = [];
    const hullSprite = (tex: Texture, p: BasePiece, rotate = false) => {
      const r = hullRect(p);
      const sp = new Sprite(tex);
      sp.anchor.set(0.5);
      sp.position.set(r.x + r.w / 2, r.y + r.h / 2);
      if (rotate) {
        sp.rotation = Math.PI / 2;
        sp.width = r.h;
        sp.height = r.w;
      } else {
        sp.width = r.w;
        sp.height = r.h;
      }
      tops.push(sp);
    };
    const label = (text: string, x: number, y: number, alpha: number) => {
      const t = new Text({ text, style: { fontFamily: 'monospace', fontSize: 9, fill: BRASS_HI } });
      t.anchor.set(0.5);
      t.position.set(x, y);
      t.alpha = alpha;
      g.addChild(t);
    };
    const filled = (gx: number, gy: number) => {
      const o = cellOwner(save, gx, gy);
      return o === 'hab' || (o && o.progress === undefined) ? o : null;
    };
    // Anchors: every built piece in the top row is bolted to the ice by a pair of heavy columns.
    for (const p of pieces) {
      const r = pieceRect(p);
      const built = p.progress === undefined;
      if (p.gy !== 0 || (b3 && built)) continue;
      for (const fx of BASE_KINDS[p.kind].w > 1 ? [0.22, 0.78] : [0.5]) {
        const x = r.x + r.w * fx;
        const ice = ceilY(x);
        if (ice >= r.y - 4) continue;
        const al = built ? 1 : 0.35;
        if (A?.ice_anchor_column) {
          const span = r.y - ice + 14;
          const tileH = 56;
          for (let y = ice - 6; y < ice - 6 + span; y += tileH) {
            const segH = Math.min(tileH, ice - 6 + span - y);
            const csp = new Sprite(A.ice_anchor_column);
            csp.anchor.set(0.5, 0);
            csp.position.set(x, y);
            csp.width = 18;
            csp.height = segH + 1;
            csp.alpha = al;
            this.modules.addChild(csp);
          }
          if (A.ice_anchor_foot) {
            const fsp = new Sprite(A.ice_anchor_foot);
            fsp.anchor.set(0.5, 0.25);
            fsp.position.set(x, ice - 5);
            fsp.width = 32;
            fsp.height = 15;
            fsp.alpha = al;
            this.modules.addChild(fsp);
          }
        } else {
          g.rect(x - 7, ice - 10, 14, r.y - ice + 16).fill({ color: 0x5a646c, alpha: al }).stroke({ color: INK, width: 1.5, alpha: al });
          g.rect(x - 5, ice - 10, 3, r.y - ice + 16).fill({ color: 0x9aa6ad, alpha: 0.5 * al });
          // Brass bands, and a broad foot frozen into the ice.
          for (let y = ice + 18; y < r.y - 6; y += 26) g.rect(x - 9, y, 18, 5).fill({ color: BRASS, alpha: al });
          g.roundRect(x - 13, ice - 6, 26, 10, 3).fill({ color: BRASS, alpha: al }).stroke({ color: INK, width: 1, alpha: al });
        }
      }
    }
    // Riveted pressure tunnels connecting every built piece both vertically AND horizontally (including to the Petrel Hab!).
    const drawnHoriz = new Set<string>();
    for (const p of pieces) {
      if (p.progress !== undefined || b3) continue;
      const d = BASE_KINDS[p.kind];
      for (let i = 0; i < d.w; i++) {
        const gx = p.gx + i;
        const gy = p.gy + d.h;
        const below = filled(gx, gy);
        if (!below || below === p) continue;
        const { x, y } = cellXY(gx, gy);
        const cx = x + BASE_CELL / 2;
        if (A?.base_connector) {
          const tsp = new Sprite(A.base_connector);
          tsp.anchor.set(0.5, 0.5);
          tsp.position.set(cx, y);
          tsp.width = 34;
          tsp.height = 62;
          this.modules.addChild(tsp);
        } else {
          g.rect(cx - 13, y - 30, 26, 60).fill({ color: 0x5a646c }).stroke({ color: INK, width: 1.5 });
          g.rect(cx - 9, y - 30, 4, 60).fill({ color: 0x9aa6ad, alpha: 0.45 });
          for (const yy of [y - 22, y + 16]) g.roundRect(cx - 16, yy, 32, 7, 2).fill(BRASS).stroke({ color: INK, width: 1 });
        }
      }
      // Crisp riveted horizontal pressure tunnels to neighbours on left and right (including the Petrel Hab!).
      for (let j = 0; j < d.h; j++) {
        for (const side of [-1, 1] as const) {
          const nx = side < 0 ? p.gx - 1 : p.gx + d.w;
          const ny = p.gy + j;
          const nbr = filled(nx, ny);
          if (!nbr || nbr === p) continue;
          const seamX = side < 0 ? cellXY(p.gx, ny).x : cellXY(nx, ny).x;
          const key = `${Math.round(seamX)},${ny}`;
          if (drawnHoriz.has(key)) continue;
          drawnHoriz.add(key);
          const cy = cellXY(p.gx, ny).y + BASE_CELL / 2;
          const conn = new Graphics();
          if (nbr === 'hab') {
            // Connect cleanly from the room's side flange into the Petrel Hab's rounded waist bulkhead!
            const fromX = seamX - side * 24;
            const toX = LANDER.x - side * 116;
            const habY = ceilY(LANDER.x) + 106;
            const midX = (fromX + toX) * 0.5;
            // Outer dark outline, riveted gunmetal body, and metallic specular ridge along the curved pressure collar
            conn.moveTo(fromX, cy).bezierCurveTo(midX, cy, midX, habY, toX, habY)
              .stroke({ color: INK, width: 28, cap: 'butt' });
            conn.moveTo(fromX, cy).bezierCurveTo(midX, cy, midX, habY, toX, habY)
              .stroke({ color: 0x4b565e, width: 23, cap: 'butt' });
            conn.moveTo(fromX, cy - 4.5).bezierCurveTo(midX, cy - 4.5, midX, habY - 4.5, toX, habY - 4.5)
              .stroke({ color: 0x8ea0aa, width: 4.5, alpha: 0.55, cap: 'butt' });
            conn.moveTo(fromX, cy + 6.5).bezierCurveTo(midX, cy + 6.5, midX, habY + 6.5, toX, habY + 6.5)
              .stroke({ color: 0x1e252a, width: 4, alpha: 0.5, cap: 'butt' });
            // Crisp riveted brass flange collars at the room end and Hab bulkhead socket
            for (const [fx, fy] of [[seamX - side * 6, cy], [toX + side * 6, habY]] as const) {
              conn.roundRect(fx - 4.5, fy - 16, 9, 32, 2.5).fill(BRASS).stroke({ color: INK, width: 1.4 });
              conn.rect(fx - 2, fy - 14, 2.2, 28).fill({ color: BRASS_HI, alpha: 0.55 });
              for (const ry of [-10, 0, 10]) conn.circle(fx, fy + ry, 1.5).fill(INK);
            }
          } else {
            // Straight crisp riveted gunmetal-and-brass pressure tunnel between two side-by-side base rooms
            conn.rect(seamX - 38, cy - 13, 76, 26).fill({ color: 0x4b565e }).stroke({ color: INK, width: 1.8 });
            conn.rect(seamX - 38, cy - 9, 76, 5).fill({ color: 0x8ea0aa, alpha: 0.5 });
            conn.rect(seamX - 38, cy + 6, 76, 5).fill({ color: 0x1e252a, alpha: 0.45 });
            for (const xx of [seamX - 18, seamX + 10]) {
              conn.roundRect(xx, cy - 16, 8, 32, 2.5).fill(BRASS).stroke({ color: INK, width: 1.4 });
              conn.rect(xx + 1.5, cy - 14, 2, 28).fill({ color: BRASS_HI, alpha: 0.55 });
              for (const ry of [-10, 0, 10]) conn.circle(xx + 4, cy + ry, 1.4).fill(INK);
            }
          }
          // Add behind all room hulls so the ends tuck cleanly underneath the rooms without clipping windows!
          this.modules.addChildAt(conn, 0);
        }
      }
    }
    for (const p of pieces) {
      const d = BASE_KINDS[p.kind];
      const r = pieceRect(p);
      const built = p.progress === undefined;
      if (!built) {
        // KD-1's frame going up: brass ribs, filling in as the weld goes on.
        const k = p.progress ?? 0;
        g.roundRect(r.x, r.y, r.w, r.h, 18).stroke({ color: BRASS_HI, width: 2, alpha: 0.5 });
        const ribs = Math.max(2, Math.round((r.w / 28) * k));
        for (let i = 0; i <= ribs; i++) {
          const x = r.x + (i / Math.max(1, Math.round(r.w / 28))) * r.w;
          if (x > r.x + r.w) break;
          g.moveTo(x, r.y).lineTo(x, r.y + r.h).stroke({ color: BRASS, width: 3, alpha: 0.7 });
        }
        g.roundRect(r.x, r.y, r.w * k, r.h, 18).fill({ color: STEEL, alpha: 0.35 });
        label(`${d.code} · ${Math.round(k * 100)}%`, r.x + r.w / 2, r.y + r.h + 10, 0.9);
        continue;
      }
      if (p.kind === 'corridor' && b3) {
        this.baseLights.circle(r.x + r.w / 2, r.y + r.h / 2, 12).fill({ color: AMBER, alpha: 0.3 });
        continue;
      }
      if (p.kind === 'corridor') {
        // A tube from the middle out to each joined side (a junction where several join).
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        const arms: [number, number][] = [];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (filled(p.gx + dx, p.gy + dy)) arms.push([dx, dy]);
        if (!arms.length) arms.push([1, 0], [-1, 0]);
        // Painted: a straight tube, turned upright when it only joins above and below.
        const across = arms.some(([dx]) => dx !== 0);
        const upright = arms.some(([, dy]) => dy !== 0);
        if (A?.base_corridor && !(across && upright)) {
          hullSprite(A.base_corridor, p, upright);
          this.baseLights.circle(cx, cy, 10).fill({ color: AMBER, alpha: 0.35 });
          continue;
        }
        const R = 30;
        g.roundRect(cx - R, cy - R, R * 2, R * 2, 18).fill(STEEL).stroke({ color: INK, width: 2 });
        for (const [dx, dy] of arms) {
          const x0 = dx > 0 ? cx : dx < 0 ? cx - 62 : cx - R;
          const y0 = dy > 0 ? cy : dy < 0 ? cy - 62 : cy - R;
          const w = dx ? 62 : R * 2;
          const h = dy ? 62 : R * 2;
          g.rect(x0, y0, w, h).fill(STEEL).stroke({ color: INK, width: 2 });
          // A brass collar where it meets its neighbour.
          if (dx) g.rect(cx + dx * 56 - 4, cy - R - 4, 8, R * 2 + 8).fill(BRASS);
          else g.rect(cx - R - 4, cy + dy * 56 - 4, R * 2 + 8, 8).fill(BRASS);
        }
        g.rect(cx - R + 2, cy - R + 4, R * 2 - 4, 6).fill({ color: STEEL_LIGHT, alpha: 0.45 });
        g.circle(cx, cy, 9).fill(BRASS).circle(cx, cy, 6).fill({ color: 0x3a2a14 });
        this.baseLights.circle(cx, cy, 5).fill({ color: AMBER, alpha: 0.7 });
        continue;
      }
      // A room: Colin's painted hull, or a drawn riveted gunmetal hull with brass bands and a big window.
      const hullTex = A?.[`base_${p.kind}` as EuropaArtKey];
      if (b3) {
        /* the 3D hull */
      } else if (hullTex) hullSprite(hullTex, p);
      else {
      g.roundRect(r.x, r.y, r.w, r.h, 22).fill(STEEL).stroke({ color: INK, width: 3 });
      g.roundRect(r.x + 8, r.y + 6, r.w - 16, 14, 7).fill({ color: STEEL_LIGHT, alpha: 0.45 });
      for (const fx of d.w > 1 ? [0, 0.5, 1] : [0, 1]) if (fx > 0 && fx < 1) g.rect(r.x + r.w * fx - 5, r.y, 10, r.h).fill(BRASS);
      for (let k = 0; k * 22 < r.w - 20; k++) g.circle(r.x + 16 + k * 22, r.y + r.h - 8, 1.8).fill(BRASS_HI);
      // Brass collars on each side that joins a neighbour.
      for (let i = 0; i < d.w; i++)
        for (let j = 0; j < d.h; j++)
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const nx = p.gx + i + dx;
            const ny = p.gy + j + dy;
            if (nx >= p.gx && nx < p.gx + d.w && ny >= p.gy && ny < p.gy + d.h) continue;
            if (!filled(nx, ny)) continue;
            const { x, y } = cellXY(p.gx + i, p.gy + j);
            if (dx) g.rect(dx > 0 ? x + BASE_CELL - 10 : x - 2, y + 30, 12, 52).fill(BRASS).stroke({ color: INK, width: 1.5 });
            else g.rect(x + 30, dy > 0 ? y + BASE_CELL - 10 : y - 2, 52, 12).fill(BRASS).stroke({ color: INK, width: 1.5 });
          }
      }
      const w = windowRect(p);
      // Inside: warm lamplight (cool blue for the tank room, sea water in the moon pool's floor).
      const inside = p.kind === 'tankroom' ? 0x1c3a48 : p.kind === 'greenhouse' ? 0x2a4a30 : p.kind === 'moonpool' ? 0x16323e : 0x4a3418;
      if (b3) {
        /* the 3D room's inside shows through */
      } else if (hullTex) {
        // Behind the painted window: the room's back wall, lit, with a floor line.
        g.rect(w.x - 4, w.y - 4, w.w + 8, w.h + 8).fill(inside);
        g.rect(w.x - 4, w.y + w.h - 5, w.w + 8, 9).fill({ color: 0x1a1612 });
        for (let k = 1; k < 4; k++) g.rect(w.x + (w.w * k) / 4 - 1, w.y - 4, 2, w.h).fill({ color: 0x000000, alpha: 0.18 });
      } else g.roundRect(w.x, w.y, w.w, w.h, 14).fill(inside).stroke({ color: BRASS, width: 4 });
      if (p.kind === 'greenhouse' && !b3) for (let k = 1; k < 4; k++) g.moveTo(w.x + (w.w * k) / 4, w.y).lineTo(w.x + (w.w * k) / 4, w.y + w.h).stroke({ color: BRASS, width: 1.5, alpha: 0.6 });
      if (p.kind === 'moonpool' && !hullTex) {
        g.ellipse(w.x + w.w / 2, w.y + w.h - 8, w.w / 2 - 10, 9).fill({ color: 0x0a2430 }).stroke({ color: 0x9fd6e8, width: 2, alpha: 0.6 });
      }
      this.baseLights.roundRect(w.x + 4, w.y + 4, w.w - 8, w.h - 8, 12).fill({ color: p.kind === 'tankroom' || p.kind === 'moonpool' ? 0x9fd6e8 : AMBER, alpha: 0.12 });
      // The fittings, seen through the window.
      for (const fit of d.holds ?? []) {
        const has = e.built.includes(fit);
        const welding = e.welding?.id === fit;
        if (!has && !welding) continue;
        const spot = fittingSpot(save, fit);
        if (!spot) continue;
        const alpha = has ? 1 : 0.5;
        if (fit === 'pen') continue; // the moon pool's calf and egg are drawn live
        const tex = fit === 'bigtank' ? A?.cold_tank : A?.[(fit === 'tank' ? 'cold_tank' : fit) as EuropaArtKey];
        const h = Math.min(spot.h - 4, fit === 'tank' || fit === 'bigtank' ? spot.h - 2 : spot.w * 1.25);
        if (tex) {
          const scale = Math.min(h / tex.height, (spot.w - 4) / tex.width);
          paint(tex, spot.cx, spot.y + spot.h - 2 - tex.height * scale, tex.height * scale, 0, alpha);
        } else this.drawFittingCode(g, fit, spot, alpha);
      }
      if (!hullTex && !b3) label(d.code, r.x + r.w / 2, r.y + r.h + 10, 1);
    }
    for (const sp of tops) this.modules.addChild(sp);
    if (b3) this.modules.addChild(b3.outer);
  }

  /** The code-drawn fittings (until there's a painting of one). */
  private drawFittingCode(g: Graphics, fit: EuropaModuleId, s: { x: number; y: number; w: number; h: number; cx: number; cy: number }, alpha: number): void {
    const { cx: x, cy: y } = s;
    if (fit === 'warmtank') {
      // A round brass-banded tank of steaming warm water, glowing amber.
      g.roundRect(s.x + 8, s.y + 6, s.w - 16, s.h - 10, 16).fill({ color: 0xffb070, alpha: 0.28 * alpha }).stroke({ color: 0xb8913e, width: 2.5, alpha });
      for (const yy of [s.y + 6, s.y + s.h - 12]) g.roundRect(s.x + 4, yy, s.w - 8, 7, 3).fill({ color: BRASS, alpha });
      g.circle(x, y + 6, 4).fill({ color: 0xc8682e, alpha });
      return;
    }
    if (fit === 'tank' || fit === 'bigtank') {
      g.roundRect(s.x + 6, s.y + 4, s.w - 12, s.h - 8, 14).fill({ color: 0x9fd6e8, alpha: 0.2 * alpha }).stroke({ color: 0xdff4ff, width: 2, alpha: 0.6 * alpha });
      for (const yy of [s.y + 2, s.y + s.h - 10]) g.roundRect(s.x + 2, yy, s.w - 4, 8, 4).fill({ color: BRASS, alpha });
    } else if (fit === 'kiln') {
      g.roundRect(x - 24, y - 26, 48, 52, 10).fill({ color: STEEL, alpha }).stroke({ color: INK, width: 2, alpha });
      g.roundRect(x - 12, y - 10, 24, 16, 5).fill({ color: 0xcfefff, alpha: 0.85 * alpha });
    } else if (fit === 'loom') {
      g.rect(x - 24, y - 26, 48, 50).stroke({ color: BRASS, width: 3, alpha });
      for (let k = 0; k < 5; k++) g.moveTo(x - 20 + k * 10, y - 22).lineTo(x - 20 + k * 10, y + 20).stroke({ color: 0xb8e0c8, width: 1.5, alpha: 0.8 * alpha });
    } else if (fit === 'press') {
      g.rect(x - 22, y - 4, 44, 28).fill({ color: STEEL, alpha }).stroke({ color: INK, width: 2, alpha });
      g.rect(x - 3, y - 28, 6, 24).fill({ color: BRASS, alpha });
    } else if (fit === 'garden') {
      for (let k = 0; k < 4; k++) g.moveTo(x - 18 + k * 12, y + 24).quadraticCurveTo(x - 22 + k * 12, y, x - 14 + k * 12, y - 22).stroke({ color: 0xb8e0c8, width: 2.5, alpha: 0.9 * alpha });
    } else if (fit === 'crib') {
      for (let k = 0; k < 5; k++) g.poly([x - 24 + k * 10, y - 22, x - 18 + k * 10, y - 22, x - 21 + k * 10, y + 4 - (k % 3) * 6]).fill({ color: ICE_HI, alpha: 0.85 * alpha });
    } else if (fit === 'pan') {
      for (let k = 0; k < 3; k++) g.roundRect(x - 24, y - 22 + k * 16, 48, 9, 4).fill({ color: 0xe8e4d8, alpha: 0.8 * alpha }).stroke({ color: INK, width: 1.5, alpha });
    }
  }

  /** Spawn a crisp fountain of icy water droplets when Kestrel surfaces on Europa (open leads or inside the Air Bell). */
  splash(x: number, y: number, power = 0.6): void {
    const count = Math.max(8, Math.round(14 * power));
    for (let i = 0; i < count; i++) {
      const spread = (i / (count - 1) - 0.5) * 2.1 + (Math.random() - 0.5) * 0.35;
      const spd = (90 + Math.random() * 140) * (0.65 + power * 0.55);
      this.splashDrops.push({
        x: x + spread * 14,
        y: y + 2,
        vx: spread * spd * 0.72,
        vy: -spd * (0.75 + Math.random() * 0.45),
        age: 0,
        r: 1.8 + Math.random() * 2.4,
      });
    }
  }

  /** Is (x, y) inside the built air bell's dome? */
  static inBell(save: SaveData, x: number, y: number): boolean {
    if (!save.europa?.built.includes('bell')) return false;
    return Math.hypot(x - BELL_AT.x, y - (BELL_AT.y + 60)) < 68 && y < BELL_AT.y + 62;
  }
}
