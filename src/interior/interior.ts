import { materialFill, type WorldArt } from '../art/worldArt';
import { getPropArt } from '../art/propArt';
import { perf } from '../dev/perf';
import { BlurFilter, Container, Graphics, RenderTexture, Renderer, Sprite, Text, type Texture } from 'pixi.js';
import type { Light } from '../fx/lighting';
import { Walker } from '../actors/walker';
import { deckTread, lampFixture, rivet } from './detail';
import { InteriorLighting } from './light';
import { mulberry32, WORLD_SEED } from '../rng';
import { drawSurveyDecks } from './corvinaArt';
import { drawFulmarDecks, traceFulmarGlazing } from './fulmarArt';
import { drawEngineDoor, drawEngineRoom } from './engineArt';
import { drawNacreVault, traceNacreOpening } from '../world/nacreVault';
import { drawHabitatFrame } from '../world/habitatFrame';
import { HousingOcean } from './housingOcean';
import type { OceanSource } from './oceanCapture';
import type { HousingHull } from './housingHull';
import { destroyTree } from '../scene/destroyTree';
import { WreckPaint } from './wreckRooms';

/**
 * Dry interiors on foot (after milestone 8 part 2, Colin's direction): a
 * separate space you enter through a hatch, with gravity, platforms and a
 * grapple that hops you up to anchor rings. Built from a tile map (40 units a
 * tile, see src/interior/corvina.ts). Reusable for later interiors (the base,
 * the sanctum's ruins).
 */

export const T = 40;
export const BASE_ZOOM_MIN = 0.64;
export const BASE_ZOOM_MAX = 2.8;
const HEART_UPPER_VAULTS = [[9, 595, 328, -0.065], [22, 430, 264, 0.08], [35, 424, 290, -0.08],
  [46, 352, 318, 0.07], [58, 557, 308, 0.06], [74, 595, 320, -0.05]];
export const GRAVITY = 1900;
export const MAX_FALL = 950;
export const WALK = 270;
/** Holding Shift (or the pad's left bumper) on foot: a sprint (Colin, after the terrain pass). */
export const SPRINT = 430;
export const ACCEL_GROUND = 2200;
export const ACCEL_AIR = 1200;
export const JUMP_V = 660;
const COYOTE = 0.1;
const BUFFER = 0.13;
const HALF_W = 13;
const HEIGHT = 84;
const GRAPPLE_RANGE = 420;
/**
 * The grapple (Colin, before milestone 11): the harpoon comes off the back,
 * fires its spear into the ring, and you swing on the line as a pendulum,
 * with momentum, letting go (jump) to fly across gaps too wide to jump.
 */
const GRAPPLE_DRAW = 0.24;
const GRAPPLE_FLY = 0.16;
const GRAPPLE_REEL = 0.24;
/** The hands on the line, above the feet. */
const GRIP = 100;
/** Pushing left or right on the line pumps the swing (units/s²); up and down climb it. */
const SWING_PUMP = 720;
const SWING_CLIMB = 220;
const SWING_MAX = 1050;
const VENT_CYCLE = 3.2;
const VENT_BURST = 1.0;
/** Climbing speed on a ladder (the base on foot), and faster while holding Shift/sprint. */
export const CLIMB = 210;
export const CLIMB_FAST = 360;
/** The lighting shader adds up at most this many lights; the nearest win. */
const MAX_LIGHTS = 72;

/** Something to hold Collect at (or tap, for the grapple). */
export interface InteriorAct {
  key: string;
  label: string;
  seconds: number;
  /** It only opens something: a tap does it, no hold. */
  tap?: true;
  done: () => void;
}

/** A ceiling lamp: with its drawn fitting, on a painted fitting (`glow`), or light alone (`bare`). */
export type AddLamp = (x: number, y: number, zone: number, style?: 'glow' | 'bare') => void;

/**
 * A level's own rules and art, for interiors built by code rather than from
 * a hand-drawn map with letters (the walkable base). The Corvina uses none.
 */
export interface InteriorHooks {
  /** Where the walker steps in. */
  spawn: { x: number; y: number };
  /** 'base': clean charcoal hull rooms over black water, not a rusting wreck. */
  style: 'base';
  /** Things to do where the walker stands: an action, a line of information, or nothing. */
  act(x: number, y: number): InteriorAct | string | null;
  /** Extra art over the tiles, drawn once: lit, unlit (emissive) and glow layers, and signs. */
  decorate(g: Graphics, e: Graphics, gl: Graphics, addLamp: AddLamp, addText: (t: Text) => void, phase: 'back' | 'front', wallTexture?: Texture): void;
  /** Moving art, every frame. */
  /** view: the world rectangle on screen, so far-off rooms can be skipped (milestone 12). */
  animate(d: Graphics, de: Graphics, time: number, view?: { x0: number; y0: number; x1: number; y1: number }): void;
  /** Is a room (lamp zone) powered? */
  powered(zone: number): boolean;
  /** Extra lights (screens, glowing tanks). */
  lights(): Light[];
  /** The floor's painted strip for a tile (a room's own deck: wood, tread plate, wet), or the default grating. */
  deckAt?(tx: number, ty: number): Texture | undefined;
  /** Local cutaway scenery behind the player and any ladder rungs. */
  readonly oceanBackdrop?: Container;
  readonly oceanSurround?: Container;
  readonly housingHull?: HousingHull;
  /** A painted room's layers (paintedDome.ts), and the tiles it draws itself. */
  readonly shellBack?: Container;
  readonly shellFront?: Container;
  tileHidden?(tx: number, ty: number): boolean;
  /** Is this point behind one of the front layer's bars (where unlit dots mustn't shine through)? */
  frontCovers?(x: number, y: number): boolean;
  walkLampGain?(x: number, y: number): number;
  /**
   * Milestone 9: real actors (the creatures in the tanks), added to the lit,
   * emissive and glow layers when the level is entered, and taken away
   * again (detach) when it is left or rebuilt.
   */
  attach?(lit: Container, emissive: Container, glow: Container): void;
  detach?(): void;
  /** Move the actors, every frame (x0..x1: the camera's view in level units). */
  tick?(dt: number, time: number, x0: number, x1: number): void;
  /**
   * Scenery over the hull's shell, under the tiles (the rooms in 3D, earthBase3d.ts), and a call each
   * frame with the camera: its centre and zoom (CSS px per level unit) and the view's CSS size.
   */
  readonly backdrop3d?: Container;
  render3d?(cx: number, cy: number, zoom: number, cssW: number, cssH: number): void;
}

/** Milestone 9: the camera holds on something (a tank being tended), beside a panel on the right. */
export interface InteriorFocus {
  x: number;
  y: number;
  /** View height to frame it, in level units. */
  h: number;
  /** Width of the panel on the right, in CSS px: the focus is centred in what is left. */
  panelPx: number;
  /** P26c: frame it dead centre, even past the level's edge (first contact, whose vignette covers the edge). */
  centred?: boolean;
  /** Presentation multiplier for close inspection views with reflective glass. */
  lampGain?: number;
}

/**
 * Milestone 10: what a hand-drawn map's letters mean, so the same system
 * runs other wrecks than the Corvina (the Fulmar deep station). Finds are
 * the digits 1-9 and '$'.
 */
export interface InteriorOptions {
  /** Collect labels for the finds, by map letter. */
  labels?: Record<string, string>;
  /** A sign painted above one find (its letter), e.g. 'SURVEY LAB' over '1'. */
  sign?: { ch: string; text: string };
  /**
   * Milestone 11: the sanctum's heart. 'sanctum' draws pale luminous stone in
   * the Choir's colours instead of a rusting wreck; it is always powered (its
   * lift runs on light), falling into its light pool ('~') only puts you back
   * where you last stood, and doors (by letter) open once a find is taken.
   */
  style?: 'wreck' | 'fulmar' | 'sanctum' | 'engine';
  powered?: boolean;
  gates?: Record<string, string>;
  /** Moving art and lights of the level's own (the Choir rising, in the heart). */
  animate?: (d: Graphics, de: Graphics, time: number) => void;
  lights?: () => Light[];
  /** Finds that need no 'taken' marker drawn (they are drawn by the level's own art). */
  plainFinds?: boolean;
  /** The Collect label at the way out (S). */
  exitLabel?: string;
  /** Phase 19: the room light's ambient level (darker or warmer than a powered wreck). */
  ambient?: [number, number, number];
  /** Phase 19: extra map letters that are things to use (e.g. 'E', the engine room door); `spotAct` says what. */
  spots?: string;
  spotAct?: (ch: string, ev: InteriorEvent[]) => InteriorAct | string | null;
  /** Phase 19: a fight in this level (src/interior/combatLayer.ts). */
  combat?: InteriorCombat;
}

/**
 * Phase 19: fights on foot inside an infested wreck section. The interior
 * calls it each frame: `steer` before movement (bracing holds Kestrel
 * still), `step` after it (machines, the net, knocks), `draw` into the lit
 * layer behind and in front of Kestrel, the unlit (emissive) layer and the
 * glow layer, and `lights` for the shader.
 */
export interface InteriorCombat {
  steer(inp: InteriorInput, walker: Walker, dt: number): InteriorInput;
  /** A machine has just knocked him over. */
  readonly tumbling: boolean;
  step(dt: number, walker: Walker, ev: InteriorEvent[]): void;
  draw(back: Graphics, front: Graphics, emissive: Graphics, glow: Graphics, time: number): void;
  lights(): Light[];
  detach?(): void;
  /** Something to hold Collect at in the fight; while there is one it beats every other prompt. */
  act?(walker: Walker): InteriorAct | null;
}
const CORVINA_LABELS: Record<string, string> = {
  '1': 'Take the sonar test logs',
  '2': 'Take the pressure suit drawings',
  '3': "Read the Corvina's log",
  $: 'Open the salvage crate',
};
const isFind = (c: string) => c === '$' || (c >= '1' && c <= '9');

export interface InteriorState {
  /** Breakers thrown, in the order they appear in the map. */
  breakers: boolean[];
  /** Finds and one-off pickups already taken (by map letter). */
  taken: string[];
}

export type InteriorEvent =
  | { type: 'exit' }
  | { type: 'breaker'; index: number; power: boolean }
  | { type: 'find'; id: string }
  | { type: 'hurt'; amount: number; why: 'steam' | 'bilge' }
  | { type: 'lift' }
  | { type: 'grapple' }
  | { type: 'land'; hard: boolean }
  | { type: 'jump' }
  /** Phase 19: a door to another level was used (its map letter). */
  | { type: 'door'; ch: string };

interface Spot {
  ch: string;
  tx: number;
  ty: number;
  x: number;
  y: number;
}

export interface InteriorInput {
  moveX: number;
  moveY: number;
  jump: boolean;
  /** Held: run faster on foot. */
  sprint?: boolean;
  collect: boolean;
  /** P10d: this hold already went through a door (input.ts). */
  doorsLocked?: boolean;
  lamp: boolean;
  sealVisor?: boolean;
}

/** How wide one repeat of the painted deck rail is at a given height, so it keeps its real
 * proportions (it used to be squeezed to 96 wide, flattening it; art audit, Nov 28, 2026). */
function deckRepeat(tex: Texture, height: number): number {
  return (height * tex.width) / Math.max(1, tex.height);
}

export class Interior {
  /** Phase 14: the walker's head on screen in CSS px (updated each frame). */
  heroPx = { x: 0, y: 0 };
  readonly view = new Container();
  readonly walker: Walker;
  active = false;
  /** The Collect button's label and hold progress, and a banner. */
  label: string | null = null;
  progress = 0;
  banner = '';
  /** Phase 13: `label` only explains (nothing happens on Collect). */
  labelInfo = false;
  /** The label's action takes a tap, not a hold. */
  labelTap = false;
  lampOn = true;
  private lampGain = 1;

  private map: string[] = [];
  private W = 0;
  private H = 0;
  private sceneRT = RenderTexture.create({ width: 4, height: 4 });
  private lighting: InteriorLighting;
  private litRoot = new Container();
  private litCam = new Container();
  private emissiveCam = new Container();
  private glowCam = new Container();
  private glowRT = RenderTexture.create({ width: 4, height: 4 });
  private glowSprite: Sprite;
  private overlay = new Graphics();
  private dynamic = new Graphics();
  private dynEmissive = new Graphics();
  /** Phase 19: glowing things that move (rivets, bolts, sparks), redrawn each frame. */
  private dynGlow = new Graphics();
  private static_ = new Graphics();
  private baseScenery = new Container();
  private baseSkin = new Container();
  private baseTrim = new Container();
  private baseExterior = new Container();
  private baseLadders = new Graphics();
  private facilityOcean?: HousingOcean;
  /** A wreck's layers: its drawn wall in static_, then live water, paintings, and the tiles over them. */
  private wreckTiles = new Graphics();
  private wallEm = new Graphics();
  private wallGlow = new Graphics();
  private wreck = new WreckPaint(T, [this.wallEm, this.wallGlow], () => {
    // A level with no view out (the engine room) still needs water behind a painted window.
    if (!this.facilityOcean) this.baseScenery.addChild((this.facilityOcean = new HousingOcean()).root);
    return this.facilityOcean;
  });
  private emissiveStatic = new Graphics();
  private glowStatic = new Graphics();
  private lamps: { light: Light; core: Graphics; halo: Graphics; zone: number }[] = [];
  private hooks: InteriorHooks | null = null;
  private climbing = false;
  private texts: Text[] = [];
  private emergency: Light[] = [];
  private headLamp: Light = { x: 0, y: 0, radius: 620, intensity: 1.6, color: [1, 0.95, 0.8], dirX: 1, dirY: 0, coneCos: 0.82, coneSoft: 0.14, haze: 0.12 };
  private spots: Spot[] = [];
  private anchors: { x: number; y: number }[] = [];
  private vents: { x: number; y: number; phase: number; hitAt: number }[] = [];
  private time = 0;
  private cam = { x: 0, y: 0 };
  private viewH = 560;
  private viewNow = 560;
  /** Seconds left of the gentler push-in after stepping through from the water. */
  private settling = 0;
  private baseZoom = 1;
  private lookAhead = 0;
  /** Milestone 9: hold the camera on something while a panel is open (tending a tank). */
  focus: InteriorFocus | null = null;
  private actorLit = new Container();
  private actorEm = new Container();
  private actorGlow = new Container();
  private cssW = 1;
  private cssH = 1;
  private coyote = 0;
  private sprinting = false;
  private splashes: { x: number; y: number; vx: number; vy: number; life: number }[] = [];
  private splashClock = 0;
  private buffer = 0;
  private jumpWas = false;
  private collectWas = false;
  private lampWas = false;
  private dropTimer = 0;
  /**
   * Riding a lift (Colin, before milestone 11: no more blinking from deck to
   * deck). In the Corvina the gate slides up, you step into the car, the gate
   * shuts, the car's lamp comes on and it runs along its shaft to the other
   * stop. In the base the car rises or sinks between the ends of a long climb.
   */
  private ride: {
    steps: ('call' | 'open' | 'in' | 'close' | 'move' | 'open2' | 'out' | 'close2')[];
    i: number;
    t: number;
    carX0: number;
    carX1: number;
    y0: number;
    y1: number;
    inX: number;
    outX: number;
    gate0: { x: number; y: number } | null;
    gate1: { x: number; y: number } | null;
    width: number;
    walkFrom: number;
  } | null = null;
  /** Where the Corvina's lift car waits (its floor y), between rides. */
  private carY: number | null = null;
  private carLight: Light = { x: 0, y: 0, radius: 260, intensity: 0, color: [1, 0.92, 0.7], haze: 0.05 };
  private gateOpen: [number, number] = [0, 0];
  private grapple: { to: number; phase: 'draw' | 'fly' | 'swing' | 'reel'; t: number; len: number; want: number; maxLen: number; from: { x: number; y: number } } | null = null;
  /** After letting go of a swing: the flight keeps its speed for a while. */
  private flingT = 0;
  /** Only with the grapple line built (set by the game). */
  canGrapple = true;
  private grappleTarget = -1;
  private holdKey = '';
  private needRelease = false;
  private lastSafe = { x: 0, y: 0 };
  private fallFrom = 0;
  private state: InteriorState = { breakers: [], taken: [] };
  private doorG = new Graphics();
  private breakerG = new Graphics();
  private takenG = new Graphics();
  private shownKey = '';
  private opts: InteriorOptions = {};

  /** Phase 23: put an extra actor (a creature's three layers) into the level, beside Kestrel; and take it out. */
  addActor(lit: Container, emissive: Container, glow: Container): void {
    this.actorLit.addChild(lit);
    this.actorEm.addChild(emissive);
    this.actorGlow.addChild(glow);
  }
  removeActor(lit: Container, emissive: Container, glow: Container): void {
    this.actorLit.removeChild(lit);
    this.actorEm.removeChild(emissive);
    this.actorGlow.removeChild(glow);
  }

  constructor(private readonly renderer: Renderer, paintedFace?: Texture, paintedSuit?: Texture, private readonly art?: WorldArt,
    redesigned = false, compact = false, private readonly livingBases = false, fidelity = false) {
    this.walker = new Walker(paintedFace, paintedSuit, redesigned, compact, fidelity);
    this.lighting = new InteriorLighting(this.sceneRT);
    this.glowSprite = new Sprite(this.glowRT);
    this.glowSprite.blendMode = 'add';
    this.glowSprite.filters = [new BlurFilter({ strength: 10, quality: 3 })];
    this.litRoot.addChild(this.litCam);
    this.baseSkin.addChild(this.static_, this.baseScenery, this.wreck.root, this.wreckTiles);
    this.litCam.addChild(this.baseSkin, this.baseTrim, this.baseLadders, this.doorG, this.breakerG, this.takenG, this.dynamic, this.actorLit, this.walker.view, this.front);
    this.emissiveCam.addChild(this.wallEm, this.emissiveStatic, this.dynEmissive, this.actorEm, this.walker.lens, this.overlay);
    this.glowCam.addChild(this.wallGlow, this.glowStatic, this.actorGlow, this.dynGlow);
    this.view.addChild(this.baseExterior, this.lighting.view, this.emissiveCam, this.glowSprite);
    this.view.visible = false;
  }

  get power(): boolean {
    if (this.opts.powered) return true;
    return this.state.breakers.length > 0 && this.state.breakers.every(Boolean);
  }
  private get sanctum(): boolean {
    return this.opts.style === 'sanctum' && !this.hooks;
  }
  /** Milestone 11: a door letter shut until its find is taken. */
  private gateShut(c: string): boolean {
    const f = this.opts.gates?.[c];
    return !!f && !this.state.taken.includes(f);
  }

  /** Graphics session G2 settings for the lighting here (set by the game from the preset and the Settings toggles). */
  look = { shadowLights: 0, shadowSteps: 0, relief: 0, fidelity: false };

  resize(cssW: number, cssH: number, res: number, edges: boolean): void {
    this.cssW = cssW;
    this.cssH = cssH;
    if (edges !== this.sceneRT.source.antialias) {
      const old = this.sceneRT;
      this.sceneRT = RenderTexture.create({ width: cssW, height: cssH, resolution: res, antialias: edges });
      this.lighting.setScene(this.sceneRT);
      old.destroy(true);
    } else this.sceneRT.resize(cssW, cssH, res);
    this.glowRT.resize(cssW, cssH, res * 0.5);
  }

  // ---------------------------------------------------------------------------
  // Tiles.

  private ch(tx: number, ty: number): string {
    if (ty < 0 || ty >= this.H || tx < 0 || tx >= this.W) return '#';
    const c = this.map[ty][tx];
    return c === 'c' && this.broken.has(ty * this.W + tx) ? ' ' : c;
  }

  /** Loose crates a boss has smashed (by tile), and each crate's drawing. */
  private broken = new Set<number>();
  private crates = new Map<number, Container | Graphics>();

  /** Break the crate at this point, if there is one: its middle, or null. */
  smash(x: number, y: number): { x: number; y: number } | null {
    const tx = Math.floor(x / T);
    const ty = Math.floor(y / T);
    if (this.ch(tx, ty) !== 'c') return null;
    const key = ty * this.W + tx;
    this.broken.add(key);
    const art = this.crates.get(key);
    if (art) art.visible = false;
    this.shadows();
    return { x: tx * T + T / 2, y: ty * T + T / 2 };
  }

  /** What casts shadows: the walls and whatever crates still stand. */
  private shadows(): void {
    // A painted room's frame is drawn over its wall tiles, so those cast no shadows (they'd speckle it).
    const hidden = this.hooks?.tileHidden;
    this.lighting?.setOccupancy(hidden || this.broken.size
      ? this.map.map((row, ty) => [...row].map((c, tx) => (hidden?.call(this.hooks, tx, ty) || this.broken.has(ty * this.W + tx) ? ' ' : c)).join(''))
      : this.map, T);
  }

  /** The grapple is out (the array warden hears it). */
  get grappleOut(): boolean {
    return !!this.grapple;
  }
  /** Solid for everything (steel, crates, a shut powered door). */
  private solidTile(tx: number, ty: number): boolean {
    const c = this.ch(tx, ty);
    return c === '#' || c === 'c' || c === 'X' || c === 'P' || c === 'G' || (c === 'D' && !this.power) || this.gateShut(c);
  }
  /** A ladder tile ('H'). Its top tile holds you up like a grating. */
  private ladder(tx: number, ty: number): boolean {
    return this.ch(tx, ty) === 'H';
  }
  private ladderTop(tx: number, ty: number): boolean {
    return this.ladder(tx, ty) && !this.ladder(tx, ty - 1);
  }
  /** A ladder tile that holds you up: its top, or where it passes through a floor you can walk along. */
  private ladderFloor(tx: number, ty: number): boolean {
    if (!this.ladder(tx, ty)) return false;
    if (this.ladderTop(tx, ty)) return true;
    return [tx - 1, tx + 1].some((x) => '#='.includes(this.ch(x, ty)) && !this.solidTile(x, ty - 1) && !this.solidTile(x, ty - 2));
  }
  private rectHits(x0: number, y0: number, x1: number, y1: number): boolean {
    for (let ty = Math.floor(y0 / T); ty <= Math.floor((y1 - 0.01) / T); ty++)
      for (let tx = Math.floor(x0 / T); tx <= Math.floor((x1 - 0.01) / T); tx++) if (this.solidTile(tx, ty)) return true;
    return false;
  }
  /** Phase 19: is this point inside something solid (for the net and machines)? */
  solidAt(x: number, y: number): boolean {
    return this.solidTile(Math.floor(x / T), Math.floor(y / T));
  }
  /** Bilge water here. */
  wetAt(x: number, y: number): boolean {
    return this.ch(Math.floor(x / T), Math.floor(y / T)) === '~';
  }
  lineClear(ax: number, ay: number, bx: number, by: number): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 12);
    for (let k = 1; k < n; k++) {
      const x = ax + ((bx - ax) * k) / n;
      const y = ay + ((by - ay) * k) / n;
      if (this.solidTile(Math.floor(x / T), Math.floor(y / T))) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------------------

  /** Build a level and step into it at its 'S' tile. */
  enter(map: string[], state: InteriorState, hooks: InteriorHooks | null = null, opts: InteriorOptions | null = null, ocean?: OceanSource): void {
    const nextCombat = opts?.combat;
    if (this.opts.combat && this.opts.combat !== nextCombat) this.opts.combat.detach?.();
    if (opts) this.opts = opts;
    else if (!hooks) this.opts = { labels: CORVINA_LABELS, sign: { ch: '1', text: 'SURVEY LAB' } };
    else this.opts = {};
    if (this.hooks && this.hooks !== hooks) {
      this.baseSkin.mask = null;
      // (Shared with the scene outside, so taken away, not destroyed.)
      this.hooks.backdrop3d?.removeFromParent();
      this.hooks.shellBack?.removeFromParent();
      this.hooks.shellFront?.removeFromParent();
      this.hooks.detach?.();
    }
    this.hooks = hooks;
    hooks?.attach?.(this.actorLit, this.actorEm, this.actorGlow);
    if (hooks?.oceanBackdrop) this.baseScenery.addChild(hooks.oceanBackdrop);
    if (hooks?.oceanSurround) this.baseExterior.addChild(hooks.oceanSurround);
    // A painted room's two layers: behind everything, and just in front of Kestrel (under the grapple).
    if (hooks?.shellBack) this.litCam.addChildAt(hooks.shellBack, 0);
    if (hooks?.shellFront) this.litCam.addChildAt(hooks.shellFront, this.litCam.getChildIndex(this.walker.view) + 1);
    // (Over the hull's shell, which the next lines put under it, and under the tiles.)
    if (hooks?.backdrop3d) this.baseSkin.addChildAt(hooks.backdrop3d, 0);
    if (hooks?.housingHull) {
      const hull = hooks.housingHull;
      this.baseExterior.addChild(hull.waterLight);
      this.baseSkin.addChildAt(hull.shell, 0);
      this.baseTrim.addChild(hull.trim, hull.mask);
      this.baseSkin.mask = hull.mask;
    }
    this.clearFacilityOcean();
    if (ocean) {
      const plate = this.sanctum ? this.art?.plates.sanctum : this.opts.style === 'fulmar' ? this.art?.plates.trench : this.art?.plates.shelf;
      this.facilityOcean = new HousingOcean(plate, ocean);
      this.baseScenery.addChild(this.facilityOcean.root);
    }
    this.focus = null;
    this.viewNow = this.viewH * this.baseZoom;
    this.lookAhead = 0;
    this.lampGain = 1;
    this.climbing = false;
    this.map = map;
    this.W = map[0].length;
    this.H = map.length;
    this.state = state;
    this.spots = [];
    this.anchors = [];
    this.vents = [];
    // A new wreck: its lift car waits at its lowest stop, and nothing is mid-ride.
    this.carY = null;
    this.ride = null;
    this.gateOpen = [0, 0];
    for (let ty = 0; ty < this.H; ty++)
      for (let tx = 0; tx < this.W; tx++) {
        const c = map[ty][tx];
        const x = tx * T + T / 2;
        const y = ty * T + T / 2;
        if (c === 'o') this.anchors.push({ x, y });
        else if (c === 'v') this.vents.push({ x, y: ty * T + T, phase: ((tx * 7) % 10) / 10 * VENT_CYCLE, hitAt: -9 });
        else if ('SBU'.includes(c) || isFind(c) || (this.opts.spots?.includes(c) ?? false)) this.spots.push({ ch: c, tx, ty, x, y: ty * T + T });
      }
    const nb = this.spots.filter((s) => s.ch === 'B').length;
    while (this.state.breakers.length < nb) this.state.breakers.push(false);
    this.broken.clear();
    this.buildStatic();
    this.shadows();
    const s = hooks ? hooks.spawn : this.spots.find((p) => p.ch === 'S')!;
    const w = this.walker;
    w.x = s.x;
    w.y = s.y;
    w.vx = w.vy = 0;
    w.visor = 0;
    w.visorTarget = 1;
    w.face = 1;
    w.onGround = true;
    w.pose = 'stand';
    // Just in through the hatch or the airlock: stand up from a crouch, then lift the face plate.
    w.arrive(9);
    this.lastSafe = { x: w.x, y: w.y };
    this.frameWalker({ x: 0.5, y: this.hooks ? 0.62 : 0.5 });
    this.dropGrapple();
    this.active = true;
    this.view.visible = true;
    this.shownKey = '';
  }

  /**
   * Rebuild the level around the walker without moving them (the base
   * changed while you were inside: a piece finished, power came or went).
   */
  reload(map: string[], hooks: InteriorHooks): void {
    const w = this.walker;
    const keep = { x: w.x, y: w.y, vx: w.vx, vy: w.vy, face: w.face, visor: w.visor,
      cam: { ...this.cam }, viewNow: this.viewNow, lookAhead: this.lookAhead, safe: { ...this.lastSafe } };
    this.enter(map, this.state, hooks);
    Object.assign(w, { x: keep.x, y: keep.y, vx: keep.vx, vy: keep.vy, face: keep.face, visor: keep.visor });
    this.cam = keep.cam;
    this.viewNow = keep.viewNow;
    this.lookAhead = keep.lookAhead;
    this.lastSafe = keep.safe;
  }
  /** Is there room to stand here (no hull in the way)? */
  standable(x: number, y: number): boolean {
    return !this.rectHits(x - HALF_W, y - HEIGHT, x + HALF_W, y - 1);
  }
  /** Put the walker somewhere (coming back in from a panel). */
  place(x: number, y: number, face: number): void {
    const w = this.walker;
    w.x = x;
    w.y = y;
    w.vx = w.vy = 0;
    w.face = face;
    w.visor = w.visorTarget = 1;
    w.onGround = true;
    w.pose = 'stand';
    w.arrive();
    this.lastSafe = { x, y };
    this.climbing = false;
    this.dropGrapple();
    this.lookAhead = 0;
    this.frameWalker({ x: 0.5, y: this.hooks ? 0.62 : 0.5 });
  }

  mountLadder(x: number, y: number, face: number, screen: { x: number; y: number }, previousView: number): void {
    this.place(x, y, face);
    this.climbing = true;
    this.walker.onGround = false;
    this.walker.pose = 'climb';
    this.walker.visor = this.walker.visorTarget = 0;
    this.lastSafe = { x, y: y - 2 * T };
    this.frameWalker(screen, previousView);
  }

  /** Just in from the water: keep facing the way Kestrel swam in, still rising from the crouch. */
  turnWalker(face: number): void {
    this.walker.face = face < 0 ? -1 : 1;
    this.walker.arrive(9);
  }

  /** Seed the new room at the subject's screen position before easing into its usual framing. */
  frameWalker(screen: { x: number; y: number }, previousView?: number): void {
    this.settling = 0;
    if (previousView !== undefined) {
      this.settling = 0.7;
      this.viewNow = Math.max(this.viewH * BASE_ZOOM_MIN, Math.min(this.viewH * BASE_ZOOM_MAX, previousView));
    }
    const { x, y } = this.walker;
    this.cam.x = x - Math.max(0.16, Math.min(0.84, screen.x)) * this.viewNow * this.cssW / this.cssH;
    this.cam.y = y - HEIGHT / 2 - Math.max(0.20, Math.min(0.84, screen.y)) * this.viewNow;
  }

  adjustBaseZoom(factor: number): void {
    this.baseZoom = Math.max(BASE_ZOOM_MIN, Math.min(BASE_ZOOM_MAX, this.baseZoom * factor));
  }

  resetBaseZoom(): void {
    this.baseZoom = 1;
  }

  walkerScreenPosition(): { x: number; y: number } {
    const w = this.walker;
    return { x: (w.x - this.cam.x) * this.cssH / (this.viewNow * this.cssW), y: (w.y - HEIGHT / 2 - this.cam.y) / this.viewNow };
  }

  get cameraHeight(): number {
    return this.viewNow;
  }

  /** The room signs in view, as boxes on the screen (CSS pixels). */
  signsOnScreen(more: Text[] = []): { x0: number; y0: number; x1: number; y1: number }[] {
    return [...this.texts, ...more].filter((t) => t.visible && t.alpha > 0.1).map((t) => {
      const b = t.getBounds();
      return { x0: b.minX, y0: b.minY, x1: b.maxX, y1: b.maxY };
    }).filter((b) => b.x1 > 0 && b.x0 < this.cssW && b.y1 > 0 && b.y0 < this.cssH);
  }

  /** Point at the save's own state lists (they're changed in place). */
  syncState(breakers: boolean[], taken: string[]): void {
    this.state.breakers = breakers;
    this.state.taken = taken;
  }

  leave(): void {
    this.opts.combat?.detach?.();
    this.opts = {};
    this.baseSkin.mask = null;
    this.hooks?.shellBack?.removeFromParent();
    this.hooks?.shellFront?.removeFromParent();
    this.hooks?.detach?.();
    this.hooks = null;
    this.wreck.clear();
    this.clearFacilityOcean();
    this.focus = null;
    this.active = false;
    this.view.visible = false;
    this.label = null;
    this.banner = '';
  }

  private clearFacilityOcean(): void {
    this.facilityOcean?.clear();
    this.facilityOcean?.root.destroy();
    this.facilityOcean = undefined;
  }

  // ---------------------------------------------------------------------------
  // Drawing the level once.

  private buildStatic(): void {
    this.wreck.clear();
    const back = this.static_.clear();
    // destroyTree, not destroy(): a child container's own children (the props' contact shadows) would
    // otherwise be left parentless and holding their drawings (P10i.1).
    for (const ch of this.static_.removeChildren()) destroyTree(ch);
    const g = this.wreckTiles.clear();
    for (const ch of g.removeChildren()) destroyTree(ch);
    const wallEm = this.wallEm.clear();
    const wallGlow = this.wallGlow.clear();
    this.baseLadders.clear();
    for (const ch of this.baseLadders.removeChildren()) destroyTree(ch);
    const e = this.emissiveStatic.clear();
    const gl = this.glowStatic.clear();
    for (const l of this.lamps) {
      l.core.destroy();
      l.halo.destroy();
    }
    this.lamps = [];
    this.emergency = [];
    this.crates.clear();
    let seed = WORLD_SEED ^ 0x77aa;
    const rand = mulberry32(seed++);
    const R = (a: number, b: number) => a + rand() * (b - a);
    const PW = this.W * T;
    const PH = this.H * T;
    for (const t of this.texts) t.destroy();
    this.texts = [];
    const base = this.hooks?.style === 'base';
    if (base) {
      this.buildBaseStatic(back, e, gl, rand);
      this.shownKey = '';
      return;
    }
    if (this.sanctum) {
      this.buildSanctumStatic(back, g, e, gl, rand);
      this.drawFacilityViews(back, 'sanctum');
      this.wreck.show('heart', PW, PH);
      this.shownKey = '';
      return;
    }
    // Back wall: riveted plates, ribs, pipes and a few portholes onto the black water.
    const steel = this.art?.materials[this.opts.style === 'fulmar' ? 'fulmar' : 'corvina'];
    const listening = this.livingBases && this.opts.style === 'fulmar';
    const engine = this.opts.style === 'engine';
    const survey = this.livingBases && !listening && !engine;
    if (engine) drawEngineRoom(back, wallEm, wallGlow, T, PW, PH, this.map, g);
    else if (survey) drawSurveyDecks(back, T, PW, PH);
    else if (listening) drawFulmarDecks(back, T, PW, PH);
    else this.drawWreckWalls(back, wallEm, steel, PW, PH, rand);
    // Blend painted riveted bulkhead texture with warm shipwreck rust patina over wreck walls.
    const wreckBulkhead = getPropArt().interior.wall_bulkhead;
    if (wreckBulkhead) {
      back.rect(0, 0, PW, PH).fill(materialFill(wreckBulkhead, 0x8a6d56, 0.36, 320, 240));
    }
    this.drawFacilityViews(back, listening ? 'fulmar' : 'corvina');
    this.wreck.show(engine ? 'engine' : this.opts.style === 'fulmar' ? 'fulmar' : 'corvina', PW, PH);
    const deckGrate = getPropArt().interior.deck_grate;
    const crateTex = getPropArt().interior.crate;
    const ia = getPropArt().interior;
    /** A painted fixture sprite on the static layer, sized by height (or width when `byWidth`). */
    const fixture = (tex: Texture | undefined, x: number, y: number, size: number, ax: number, ay: number, byWidth = false): boolean => {
      if (!tex) return false;
      const spr = new Sprite(tex);
      spr.anchor.set(ax, ay);
      spr.scale.set(size / Math.max(1, byWidth ? tex.width : tex.height));
      spr.position.set(x, y);
      g.addChild(spr);
      return true;
    };
    // Tiles retain their exact collision shapes and interaction hardware.
    for (let ty = 0; ty < this.H; ty++) {
      for (let tx = 0; tx < this.W; tx++) {
        const c = this.map[ty][tx];
        const x = tx * T;
        const y = ty * T;
        if (c === '#') {
          const metal = survey ? 0x4c5753 : listening ? 0x444c47 : 0x4a5052;
          g.rect(x, y, T + 0.5, T + 0.5).fill({ color: metal });
          if (wreckBulkhead) g.rect(x, y, T + 0.5, T + 0.5).fill(materialFill(wreckBulkhead, 0x7c6858, 0.65, 220, 165));
          else if (steel) g.rect(x, y, T + 0.5, T + 0.5).fill(materialFill(steel, metal, 0.67, 860, 520));
          // (Under a crate too: a boss may smash it away.)
          if (!this.solidTileStatic(tx, ty - 1) || this.ch(tx, ty - 1) === 'c') {
            if (deckGrate) {
              g.rect(x, y, T + 0.5, 13).fill(materialFill(deckGrate, 0x7c6e60, 1, deckRepeat(deckGrate, 15), 15, 0, y));
              g.rect(x, y + 12, T + 0.5, 2).fill({ color: 0x161a1c, alpha: 0.85 });
            } else {
              g.rect(x, y, T + 0.5, 6).fill({ color: survey ? 0x8d8b77 : listening ? 0x8c8270 : 0x6e7476 });
              g.rect(x, y + 6, T + 0.5, 2).fill({ color: 0x2c3234 });
              for (let k = 6; k < T; k += 12) g.circle(x + k, y + 3, 1.2).fill({ color: 0x2c3234 });
            }
          }
          if (!this.solidTileStatic(tx, ty + 1)) g.rect(x, y + T - 4, T + 0.5, 4).fill({ color: 0x2c3234 });
          if (rand() < 0.15) g.rect(x + R(4, 30), y + 8, 2, R(10, 28)).fill({ color: 0x6a3a22, alpha: 0.5 });
        } else if (c === 'c') {
          if (crateTex) {
            const spr = new Sprite(crateTex);
            spr.anchor.set(0.5, 1);
            // Match the full T×T solid tile collision box so Kestrel's boots rest flush on the crate top!
            spr.width = T;
            spr.height = T;
            spr.position.set(x + T / 2, y + T);
            spr.tint = 0xbaa892;
            g.addChild(spr);
            this.crates.set(ty * this.W + tx, spr);
          } else {
            const box = new Graphics();
            box.roundRect(x + 2, y + 2, T - 4, T - 4, 3).fill({ color: 0x5a4a38 });
            box.rect(x + 2, y + T / 2 - 2, T - 4, 4).fill({ color: 0x3a3028 });
            box.moveTo(x + 4, y + 4).lineTo(x + T - 4, y + T - 4).stroke({ color: 0x3a3028, width: 2 });
            g.addChild(box);
            this.crates.set(ty * this.W + tx, box);
          }
        } else if (c === '=') {
          if (deckGrate) {
            g.rect(x, y, T + 0.5, 10).fill(materialFill(deckGrate, 0x7a6c5e, 1, 96, 12, 0, y));
            g.rect(x, y + 9, T + 0.5, 2).fill({ color: 0x161a1c, alpha: 0.85 });
          } else {
            g.rect(x, y, T + 0.5, 7).fill({ color: 0x6a6e70 });
            for (let k = 3; k < T; k += 8) g.rect(x + k, y + 2, 4, 3).fill({ color: 0x23292b });
            g.rect(x, y + 7, T + 0.5, 2).fill({ color: 0x2c3234 });
          }
          if (tx % 4 === 0) g.moveTo(x + 4, y + 9).lineTo(x + 4, y + 26).stroke({ color: 0x3b3a36, width: 2 });
        } else if (c === '~') {
          g.rect(x, y, T + 0.5, T + 0.5).fill({ color: 0x0e2a30 });
          if (this.ch(tx, ty - 1) !== '~') e.rect(x, y, T + 0.5, 3).fill({ color: 0x2a6a70, alpha: 0.6 });
        } else if (c === 'o') {
          if (!fixture(ia.wreck_anchor_ring, x + T / 2, y - 2, 34, 0.5, 0)) {
            g.rect(x + T / 2 - 3, y, 6, T / 2 - 6).fill({ color: 0x5a554c });
            g.circle(x + T / 2, y + T / 2, 9).stroke({ color: 0xa8822e, width: 4 });
          }
        } else if (c === 'v') {
          if (!fixture(ia.wreck_vent, x + T / 2, y + T + 1, T - 6, 0.5, 1, true)) {
            g.roundRect(x + 6, y + T - 10, T - 12, 10, 2).fill({ color: 0x3a3e40 });
            for (let k = 10; k < T - 8; k += 6) g.rect(x + k, y + T - 8, 3, 6).fill({ color: 0x151a1c });
          }
        } else if (c === 'S') {
          // The hatch you came down by: a ladder up to the light.
          for (let ly = 0; ly <= ty; ly++) {
            const yy = ly * T;
            g.rect(x + 8, yy, 4, T).fill({ color: 0x6a6e70 });
            g.rect(x + T - 12, yy, 4, T).fill({ color: 0x6a6e70 });
            g.rect(x + 8, yy + 18, T - 16, 3).fill({ color: 0x8a8e90 });
          }
          gl.rect(x - 10, 0, T + 20, T * 2).fill({ color: 0x4a7a86, alpha: 0.5 });
          this.emergency.push({ x: x + T / 2, y: T, radius: 360, intensity: 0.7, color: [0.5, 0.75, 0.85] });
        } else if (c === 'L') {
          // The lift shaft: a dark recess with guide rails down each side and a few struts.
          g.rect(x, y, T + 0.5, T + 0.5).fill({ color: 0x15191b });
          if (this.ch(tx - 1, ty) !== 'L') g.rect(x + 2, y, 5, T + 0.5).fill({ color: 0x5a554c });
          if (this.ch(tx + 1, ty) !== 'L') g.rect(x + T - 7, y, 5, T + 0.5).fill({ color: 0x5a554c });
          if (ty % 3 === 0) g.rect(x, y + 4, T + 0.5, 3).fill({ color: 0x2a2e30 });
        } else if (c === 'G') {
          // The gate's frame (the gate itself slides, drawn each frame).
          g.rect(x + 2, y, T - 4, T + 0.5).fill({ color: 0x1c2123 });
          g.rect(x, y, 4, T + 0.5).fill({ color: 0x6a6e70 });
          g.rect(x + T - 4, y, 4, T + 0.5).fill({ color: 0x6a6e70 });
          if (this.ch(tx, ty - 1) !== 'G') g.rect(x - 2, y - 6, T + 4, 6).fill({ color: 0xc9a24a });
        } else if (c === 'U') {
          // A call panel beside the gate, with a brass plate (painted: at the lift's live status jewel).
          if (!fixture(ia.wreck_call_panel, x + 12, y + T - 25, 30, 0.5, 0.5)) {
            g.roundRect(x + 4, y - 38, 16, 24, 3).fill({ color: 0x3a3e40 });
            g.rect(x + 4, y - 38, 16, 4).fill({ color: 0xc9a24a });
          }
          g.roundRect(x - 2, y + T - 8, T + 4, 8, 2).fill({ color: 0x8a8e90 });
        } else if (c === 'B') {
          if (!fixture(ia.wreck_breaker, x + T / 2, y + T / 2, T - 4, 0.5, 0.5)) {
            g.roundRect(x + 6, y + 4, T - 12, T - 8, 3).fill({ color: 0x4a4e50 });
            g.rect(x + 6, y + 4, T - 12, 5).fill({ color: 0xc9a24a });
          }
        } else if (c === 'H') {
          // Milestone 10: a ladder in a wreck: two rails and rungs.
          g.rect(x + 8, y, 4, T + 0.5).fill({ color: 0x6a6e70 });
          g.rect(x + T - 12, y, 4, T + 0.5).fill({ color: 0x6a6e70 });
          for (let k = 6; k < T; k += 13) g.rect(x + 8, y + k, T - 16, 3).fill({ color: 0x8a8e90 });
        } else if (c >= '1' && c <= '9') {
          // A desk with something on it (its top sits where the finds rest, 18 above the floor).
          if (!fixture(ia.wreck_desk, x + T / 2, y + T + 1, 20, 0.5, 1)) {
            g.rect(x - 14, y + T - 18, T + 28, 6).fill({ color: 0x5a4a38 });
            g.rect(x - 10, y + T - 12, 5, 12).fill({ color: 0x3a3028 });
            g.rect(x + T + 5, y + T - 12, 5, 12).fill({ color: 0x3a3028 });
          }
        } else if (c === '$') {
          if (!fixture(ia.wreck_salvage_crate, x + T / 2, y + T + 1, T - 6, 0.5, 1)) {
            g.roundRect(x + 2, y + 10, T - 4, T - 10, 3).fill({ color: 0x6a4a38 });
            g.rect(x + 2, y + 10, T - 4, 5).fill({ color: 0xa8402e });
          }
        } else if (c === 'E') drawEngineDoor(g, e, x, y, T);
      }
    }
    // Ceiling lamps on every deck (they light when the power is back), and dim red emergency lamps.
    for (let ty = 1; ty < this.H; ty++)
      for (let tx = 2; tx < this.W - 2; tx += 7) {
        if (!this.solidTileStatic(tx, ty - 1) || this.solidTileStatic(tx, ty) || this.map[ty][tx] === '~') continue;
        const x = tx * T + T / 2;
        const y = ty * T + 4;
        if (!fixture(ia.wreck_lamp, x, y - 5, 30, 0.5, 0, true)) g.roundRect(x - 12, y - 4, 24, 7, 2).fill({ color: 0x3a3e40 });
        const core = new Graphics().roundRect(x - 9, y + 1, 18, 3, 1).fill({ color: 0xfff0c8 });
        const halo = new Graphics().ellipse(x, y + 10, 40, 16).fill({ color: 0xffd890 });
        this.emissiveCam.addChild(core);
        this.glowCam.addChild(halo);
        this.lamps.push({ light: { x, y: y + 24, radius: 300, intensity: 0, color: [1, 0.9, 0.72], haze: 0.04 }, core, halo, zone: 0 });
        if ((tx / 7) % 3 === 0) {
          e.circle(x + 18, y, 2.2).fill({ color: 0xd8492e });
          this.emergency.push({ x: x + 18, y: y + 10, radius: 220, intensity: 0.6, color: [1, 0.32, 0.22] });
        }
      }
    // The lab's sign.
    const sg = this.opts.sign;
    const lab = sg ? this.spots.find((p) => p.ch === sg.ch) : null;
    if (lab && sg) {
      const t = new Text({ text: sg.text, style: { fontFamily: 'monospace', fontSize: 14, fill: 0xd8d0b8, fontWeight: 'bold', letterSpacing: 3 } });
      t.alpha = 0.6;
      t.position.set(lab.x - 40, lab.y - 4 * T);
      this.litCam.addChild(t);
      this.texts.push(t);
    }
    this.shownKey = '';
  }

  private drawFacilityViews(g: Graphics, site: 'corvina' | 'fulmar' | 'sanctum'): void {
    const ocean = this.facilityOcean;
    if (!ocean) return;
    ocean.clear();
    if (site === 'fulmar') {
      const area = { x: 13 * T - 295, y: 8 * T - 258, w: 588, h: 210 };
      ocean.add('panorama', area, undefined, {
        clear: true, tone: 'deep', outline: (mask) => traceFulmarGlazing(mask, 295, 258),
      });
      return;
    }
    if (site === 'sanctum') {
      for (const [tx, w, h, lean] of HEART_UPPER_VAULTS) {
        const sill = 9 * T - 12;
        const width = w * 0.79;
        const height = h * 0.84;
        const half = width * 0.34;
        const rise = height * 0.8;
        const area = { x: tx * T + w * 0.018 - half, y: sill - rise, w: half * 2, h: rise };
        ocean.add('panorama', area, undefined, {
          clear: true, tone: 'violet', outline: (mask) => traceNacreOpening(mask, half, rise, width, height, lean),
        });
      }
      return;
    }
    // Each opening stops at the next curved hull rib (4 + 10n tiles).
    for (const [left, right] of [[6, 13.7], [15.25, 23.7], [48, 53.7], [55.25, 63.7], [65.25, 73.7], [75.25, 82.3]]) {
      const aperture = { x: left * T, y: 2.1 * T, w: (right - left) * T, h: 3.45 * T };
      drawHabitatFrame(g, aperture, 8);
      g.moveTo(aperture.x, aperture.y + aperture.h + 8).lineTo(aperture.x + aperture.w, aperture.y + aperture.h + 8)
        .stroke({ color: 0xad6550, width: 4, alpha: 0.76 });
      ocean.add('panorama', aperture, undefined, { clear: true });
    }
  }
  private drawWreckWalls(g: Graphics, e: Graphics, steel: Texture | undefined, PW: number, PH: number, rand: () => number): void {
    const R = (a: number, b: number) => a + rand() * (b - a);
    g.rect(0, 0, PW, PH).fill({ color: 0x23292b });
    if (steel) g.rect(0, 0, PW, PH).fill(materialFill(steel, 0x23292b, 0.74, 1050, 620));
    for (let y = 0; y < PH; y += 120)
      for (let x = 0; x < PW; x += 160) {
        g.rect(x + 2, y + 2, 156, 116).fill({ color: rand() < 0.5 ? 0x283033 : 0x262c2e, alpha: steel ? 0.42 : 1 });
        for (let k = 8; k < 156; k += 22) g.circle(x + k, y + 6, 1.4).fill({ color: 0x3a4245 });
      }
    for (let x = 0; x < PW; x += 240) g.rect(x, 0, 18, PH).fill({ color: 0x1c2123 });
    for (const py of [3, 13, 23]) {
      g.rect(0, py * T + 6, PW, 9).fill({ color: 0x3b3a36 });
      g.rect(0, py * T + 6, PW, 3).fill({ color: 0x5a554c, alpha: 0.6 });
      for (let x = 60; x < PW; x += 300) g.rect(x, py * T + 2, 10, 17).fill({ color: 0x6a4a2e });
    }
    for (let x = 140; x < PW; x += 420) {
      const y = 3 * T;
      g.circle(x, y + 40, 18).fill({ color: 0x5a554c });
      g.circle(x, y + 40, 13).fill({ color: 0x061014 });
      e.circle(x, y + 40, 12).fill({ color: 0x0c2a33, alpha: 0.9 });
    }
    // Rust and grime streaks.
    for (let i = 0; i < (PW * PH) / 9000; i++) {
      const x = R(0, PW);
      const y = R(0, PH);
      g.rect(x, y, R(1, 3), R(10, 60)).fill({ color: 0x5a3a28, alpha: R(0.1, 0.3) });
    }
  }

  private solidTileStatic(tx: number, ty: number): boolean {
    const c = this.ch(tx, ty);
    return c === '#' || c === 'c';
  }

  /** Back the dry rooms and enclosed moonpool. Only the cutaway's exterior is open water. */
  private drawDryBacking(g: Graphics): void {
    for (let ty = 0; ty < this.H; ty++) {
      let start = 0;
      while (start < this.W) {
        while (start < this.W && this.map[ty][start] === 'X') start++;
        const left = start;
        while (start < this.W && this.map[ty][start] !== 'X') start++;
        if (start > left) g.rect(left * T, ty * T, (start - left) * T, T).fill(0x06141a);
      }
    }
  }

  private drawBaseVoid(g: Graphics, PW: number, PH: number, rand: () => number): void {
    // Black water outside the hull, with drifting specks and faint light from above.
    // The camera can see beyond a small base's tile map at the widest zoom.
    const margin = 1600;
    const waterWidth = PW + margin * 2;
    g.rect(-margin, -margin, waterWidth, PH + margin * 2).fill({ color: 0x06141a });
    g.rect(-margin, -margin, waterWidth, margin).fill({ color: 0x0b2630, alpha: 0.5 });
    for (let y = 0; y < PH; y += 80) g.rect(-margin, y, waterWidth, 80).fill({ color: 0x0b2630, alpha: 0.5 * Math.max(0, 1 - y / PH) });
    for (let i = 0; i < (PW * PH) / 14000; i++) g.circle(rand() * PW, rand() * PH, 0.6 + rand() * 1.4).fill({ color: 0x9ec8c8, alpha: 0.08 + rand() * 0.12 });
    // Far off in the black water: the basin's rock floor and the base's own legs, barely there.
    {
      let x = 0;
      const ridge: number[] = [0, PH];
      while (x <= PW) {
        ridge.push(x, PH - 70 - rand() * 90);
        x += 60 + rand() * 80;
      }
      ridge.push(PW, PH);
      g.poly(ridge).fill({ color: 0x0a1c22, alpha: 0.9 });
      for (let lx = 200 + rand() * 300; lx < PW; lx += 500 + rand() * 400) {
        g.rect(lx - 7, PH * 0.45, 14, PH * 0.55).fill({ color: 0x0b2028, alpha: 0.85 });
        for (let y = PH * 0.5; y < PH; y += 90) g.moveTo(lx - 7, y).lineTo(lx + 7, y + 45).stroke({ color: 0x0e2a33, width: 2, alpha: 0.8 });
      }
    }
  }

  /**
   * The walkable base (after the Corvina on foot): charcoal hull rooms with
   * chrome trim and gold power lines, hanging in black water. The rooms'
   * own art comes from the level's hooks.
   */
  private buildBaseStatic(g: Graphics, _e: Graphics, gl: Graphics, rand: () => number): void {
    const PW = this.W * T;
    const PH = this.H * T;
    const modular = !!this.hooks?.housingHull;
    if (this.hooks?.oceanSurround && !modular) this.drawDryBacking(g);
    else if (!this.hooks?.oceanSurround) this.drawBaseVoid(g, PW, PH, rand);
    const addLamp: AddLamp = (x, y, zone, style) => {
      if (!style) lampFixture(g, x, y);
      const core = new Graphics();
      // The halo sits on the lamp itself (it used to hang below it, like a smudge in mid-air).
      const halo = new Graphics();
      if (style !== 'bare') {
        core.roundRect(x - 14, y + 2, 28, 3, 1.5).fill({ color: 0xf4ffd8 });
        halo.ellipse(x, y + 4, 30, 8).fill({ color: 0xe8f0c0 });
      }
      this.emissiveCam.addChild(core);
      this.glowCam.addChild(halo);
      this.lamps.push({ light: { x, y: y + 30, radius: 330, intensity: 0, color: [0.95, 0.97, 0.86], haze: 0.03 }, core, halo, zone });
    };
    const addText = (t: Text) => {
      this.litCam.addChildAt(t, this.litCam.getChildIndex(this.baseLadders) + 1);
      this.texts.push(t);
    };
    // Inside the walkable base, pass `g` for static overlays so every room fixture & light sits behind Kestrel.
    this.hooks!.decorate(g, g, gl, addLamp, addText, 'back', this.art?.materials.kestrel);
    const hull = (tx: number, ty: number) => {
      const c = this.ch(tx, ty);
      return c === '#' || c === 'P';
    };
    for (let ty = 0; ty < this.H; ty++)
      for (let tx = 0; tx < this.W; tx++) {
        const c = this.map[ty][tx];
        const x = tx * T;
        const y = ty * T;
        if (this.hooks!.tileHidden?.(tx, ty)) continue;
        if (c === '#') {
          g.rect(x, y, T + 0.5, T + 0.5).fill({ color: 0x2a2f33 });
          const open = (dx: number, dy: number) => {
            const n = this.ch(tx + dx, ty + dy);
            return n !== '#' && n !== 'X' && n !== 'P';
          };
          // Outer skin facing the water: darker, with a chrome seam.
          const outside = (dx: number, dy: number) => this.ch(tx + dx, ty + dy) === 'X';
          if (!modular) {
            if (outside(0, -1)) g.rect(x, y, T + 0.5, 4).fill({ color: 0x9aa6ad });
            if (outside(0, 1)) g.rect(x, y + T - 4, T + 0.5, 4).fill({ color: 0x14181b });
            if (outside(-1, 0)) g.rect(x, y, 3, T + 0.5).fill({ color: 0x9aa6ad, alpha: 0.7 });
            if (outside(1, 0)) g.rect(x + T - 3, y, 3, T + 0.5).fill({ color: 0x14181b });
          }
          // Floors: painted riveted steel deck grate when available, procedural chrome-capped tread otherwise.
          const deckGrate = this.hooks?.deckAt?.(tx, ty) ?? getPropArt().interior.deck_grate;
          if (open(0, -1)) {
            if (deckGrate) {
              g.rect(x, y, T + 0.5, 16).fill(materialFill(deckGrate, 0x6a787e, 1, deckRepeat(deckGrate, 18), 18, 0, y));
              g.rect(x, y, T + 0.5, 1.5).fill({ color: 0xd8d2b8, alpha: 0.45 });
              g.rect(x, y + 15, T + 0.5, 1.5).fill({ color: 0x15191c, alpha: 0.85 });
            } else {
              g.rect(x, y, T + 0.5, 7).fill({ color: 0x8e9aa2 });
              g.rect(x, y, T + 0.5, 2).fill({ color: 0xdfe7ec, alpha: 0.7 });
              g.rect(x, y + 7, T + 0.5, 2).fill({ color: 0x15191c });
              g.rect(x, y + 13, T + 0.5, 1.6).fill({ color: 0xc9a13a, alpha: 0.75 });
              deckTread(g, x, T + 0.5, y + 1.5);
              // Under the deck: the plate's edge and its bolts.
              g.rect(x, y + 16, T + 0.5, 1).fill({ color: 0x3e464b });
              if (tx % 2 === 0) rivet(g, x + 20, y + 24, 1.1);
            }
          }
          // Ceilings and walls facing a room: a dark lip with a bolted strip.
          if (open(0, 1)) {
            g.rect(x, y + T - 5, T + 0.5, 5).fill({ color: 0x14181b });
            g.rect(x, y + T - 9, T + 0.5, 4).fill({ color: 0x353d42 });
            rivet(g, x + 10, y + T - 7, 1);
            rivet(g, x + 30, y + T - 7, 1);
          }
          if (open(1, 0)) g.rect(x + T - 4, y, 4, T + 0.5).fill({ color: 0x1b1f22 });
          if (open(-1, 0)) g.rect(x, y, 4, T + 0.5).fill({ color: 0x3a4146 });
          if (rand() < 0.08) g.rect(x + 6 + rand() * 24, y + 14, 8, 1).fill({ color: 0x3e464b });
        } else if (c === 'P') {
          // The moon pool: dark water in the dock's lower deck.
          g.rect(x, y, T + 0.5, T + 0.5).fill({ color: 0x0a2c34 });
          if (!hull(tx, ty - 1) && this.ch(tx, ty - 1) !== 'P') g.rect(x, y, T + 0.5, 3).fill({ color: 0x3aa0a8, alpha: 0.5 });
        } else if (c === '=') {
          const deckGrate = this.hooks?.deckAt?.(tx, ty) ?? getPropArt().interior.deck_grate;
          if (deckGrate) {
            g.rect(x, y, T + 0.5, 10).fill(materialFill(deckGrate, 0x6a787e, 1, deckRepeat(deckGrate, 12), 12, 0, y));
            g.rect(x, y + 9, T + 0.5, 2).fill({ color: 0x15191c, alpha: 0.85 });
          } else {
            g.rect(x, y, T + 0.5, 7).fill({ color: 0x7c878e });
            for (let k = 3; k < T; k += 8) g.rect(x + k, y + 2, 4, 3).fill({ color: 0x15191c });
            g.rect(x, y + 7, T + 0.5, 2).fill({ color: 0x15191c });
          }
          if (tx % 3 === 0) g.moveTo(x + 4, y + 9).lineTo(x + 4, y + 22).stroke({ color: 0x3a4146, width: 2 });
        }
        if (c === 'H') this.drawLadder(this.hooks!.oceanBackdrop ? this.baseLadders : g, x, y);
      }
    this.hooks!.decorate(g, g, gl, addLamp, addText, 'front');
  }

  /**
   * Milestone 11: the sanctum's heart. Pale, nacre-smooth stone lit from
   * inside by veins of cyan, violet and magenta; ledges of solid light; rings
   * of light to grapple; a pool of light at the bottom of its chasm; a lift
   * shaft that is a column of light. Crystal lamps glow in the ceilings.
   */
  private buildSanctumStatic(back: Graphics, g: Graphics, e: Graphics, gl: Graphics, rand: () => number): void {
    const PW = this.W * T;
    const PH = this.H * T;
    const R = (a: number, b: number) => a + rand() * (b - a);
    const CH = [0x5ff0ff, 0xa27cff, 0xff5ad8];
    // Far back: a violet dark, with great faint rings and drifting motes.
    const stone = this.art?.materials.heart;
    back.rect(0, 0, PW, PH).fill({ color: 0x0e0c22 });
    if (stone) back.rect(0, 0, PW, PH).fill(materialFill(stone, 0x0e0c22, 0.52, 1380, 920));
    for (let y = 0; y < PH; y += 80) back.rect(0, y, PW, 80).fill({ color: 0x1a1640, alpha: 0.5 * Math.sin((y / PH) * Math.PI) });
    for (let i = 0; i < 7; i++) {
      const x = R(0, PW);
      const y = R(PH * 0.2, PH * 0.8);
      const r = R(120, 320);
      back.ellipse(x, y, r * 0.35, r).stroke({ color: 0x2a2858, width: R(6, 14), alpha: 0.7 });
      this.wallEm.ellipse(x, y, r * 0.35 - 4, r - 4).stroke({ color: CH[i % 3], width: 1, alpha: 0.25 });
    }
    for (let i = 0; i < (PW * PH) / 9000; i++) this.wallEm.circle(R(0, PW), R(0, PH), R(0.6, 1.6)).fill({ color: CH[i % 3], alpha: R(0.15, 0.45) });
    if (this.livingBases) this.drawHeartVaults(back);
    const solid = (tx: number, ty: number) => this.solidTileStatic(tx, ty);
    for (let ty = 0; ty < this.H; ty++)
      for (let tx = 0; tx < this.W; tx++) {
        const c = this.map[ty][tx];
        const x = tx * T;
        const y = ty * T;
        if (c === '#') {
          g.rect(x, y, T + 0.5, T + 0.5).fill({ color: 0x2f2b58 });
          if (stone) g.rect(x, y, T + 0.5, T + 0.5).fill(materialFill(stone, 0x6a62a4, 0.62, 990, 630));
          if (rand() < 0.4) g.ellipse(x + R(8, 32), y + R(8, 32), R(6, 14), R(3, 7)).fill({ color: 0x5a5490, alpha: 0.22 });
          // Faces onto the air: a nacre lip and a glowing seam.
          if (!solid(tx, ty - 1)) {
            g.rect(x, y, T + 0.5, 7).fill({ color: 0xc8cce0 });
            g.rect(x, y + 7, T + 0.5, 2).fill({ color: 0x3a3c58 });
            e.rect(x, y + 11, T + 0.5, 1.4).fill({ color: CH[(tx >> 2) % 3], alpha: 0.6 });
          }
          if (!solid(tx, ty + 1)) {
            g.rect(x, y + T - 5, T + 0.5, 5).fill({ color: 0x3a3c58 });
            e.rect(x, y + T - 8, T + 0.5, 1).fill({ color: CH[(tx >> 3) % 3], alpha: 0.35 });
          }
          if (!solid(tx - 1, ty)) g.rect(x, y, 4, T + 0.5).fill({ color: 0x9a9eb8 });
          if (!solid(tx + 1, ty)) g.rect(x + T - 4, y, 4, T + 0.5).fill({ color: 0x3a3c58 });
          // A vein here and there.
          if (rand() < 0.07) {
            let vx = x + R(4, 36);
            let vy = y + R(4, 36);
            e.moveTo(vx, vy);
            for (let k = 0; k < 3; k++) {
              vx += R(-10, 10);
              vy += R(-10, 10);
              e.lineTo(vx, vy);
            }
            e.stroke({ color: CH[Math.floor(rand() * 3)], width: 1, alpha: 0.6 });
          }
        } else if (c === '=') {
          // A ledge of solid light (drawn once per contiguous run using the painted bridge sprite).
          if (this.ch(tx - 1, ty) !== '=') {
            let run = 1;
            while (this.ch(tx + run, ty) === '=') run++;
            const spanW = run * T;
            const ledgeTex = getPropArt().landmarks.sanctum_ledge;
            if (ledgeTex) {
              const lsp = new Sprite(ledgeTex);
              lsp.anchor.set(0.5, 0);
              lsp.position.set(x + spanW / 2, y - 2);
              const s = (spanW + 12) / Math.max(1, ledgeTex.width);
              lsp.scale.set(s);
              g.addChild(lsp);
              gl.rect(x, y - 4, spanW, 18).fill({ color: 0x5ff0ff, alpha: 0.35 });
            } else {
              e.roundRect(x, y, spanW + 0.5, 6, 3).fill({ color: 0xc8f4ff, alpha: 0.85 });
              gl.rect(x, y - 4, spanW + 0.5, 14).fill({ color: 0x5ff0ff, alpha: 0.45 });
            }
          }
        } else if (c === '~') {
          g.rect(x, y, T + 0.5, T + 0.5).fill({ color: 0x2a1a5a });
          if (this.ch(tx, ty - 1) !== '~') {
            e.rect(x, y, T + 0.5, 4).fill({ color: 0xe8dcff, alpha: 0.9 });
            gl.rect(x, y - 30, T + 0.5, 60).fill({ color: 0xa27cff, alpha: 0.5 });
          }
        } else if (c === 'o') {
          e.circle(x + T / 2, y + T / 2, 10).stroke({ color: 0xc8f4ff, width: 3 });
          gl.circle(x + T / 2, y + T / 2, 22).fill({ color: 0x5ff0ff, alpha: 0.5 });
        } else if (c === 'S') {
          // The glowing arch you came in by.
          g.moveTo(x - 20, y + T).lineTo(x - 20, y - 40).quadraticCurveTo(x + T / 2, y - 100, x + T + 20, y - 40).lineTo(x + T + 20, y + T).closePath().fill({ color: 0x14102c });
          e.moveTo(x - 20, y + T).lineTo(x - 20, y - 40).quadraticCurveTo(x + T / 2, y - 100, x + T + 20, y - 40).lineTo(x + T + 20, y + T).stroke({ color: 0x5ff0ff, width: 2.4 });
          gl.ellipse(x + T / 2, y, 60, 70).fill({ color: 0xa27cff, alpha: 0.4 });
        } else if (c === 'L') {
          // The lift's shaft: a column of light.
          g.rect(x, y, T + 0.5, T + 0.5).fill({ color: 0x1c1846 });
          if (this.ch(tx - 1, ty) !== 'L') e.rect(x + 3, y, 2, T + 0.5).fill({ color: 0x5ff0ff, alpha: 0.6 });
          if (this.ch(tx + 1, ty) !== 'L') e.rect(x + T - 5, y, 2, T + 0.5).fill({ color: 0x5ff0ff, alpha: 0.6 });
          if (this.ch(tx - 1, ty) === 'L' && this.ch(tx + 1, ty) === 'L') gl.rect(x, y, T + 0.5, T + 0.5).fill({ color: 0x5ff0ff, alpha: 0.18 });
        } else if (c === 'G') {
          g.rect(x + 2, y, T - 4, T + 0.5).fill({ color: 0x1c1846 });
        } else if (c === 'U') {
          // A call stone: a carved pale-nacre pedestal with a glowing cyan crystal.
          const callTex = getPropArt().landmarks.sanctum_callstone;
          if (callTex) {
            const csp = new Sprite(callTex);
            csp.anchor.set(0.5, 1);
            csp.position.set(x + T / 2, y + T + 1);
            const s = 54 / Math.max(1, callTex.height);
            csp.scale.set(s);
            g.addChild(csp);
            gl.circle(x + T / 2, y + T - 38, 18).fill({ color: 0x5ff0ff, alpha: 0.32 });
          } else {
            g.roundRect(x + 8, y + T - 34, 16, 34, 4).fill({ color: 0x9a9eb8 });
            g.roundRect(x - 2, y + T - 8, T + 4, 8, 2).fill({ color: 0xc8cce0 });
          }
        } else if (c >= '1' && c <= '9') {
          // A plinth of pale stone with a ring of light on top.
          const plinthTex = getPropArt().landmarks.sanctum_plinth;
          if (plinthTex) {
            const psp = new Sprite(plinthTex);
            psp.anchor.set(0.5, 1);
            psp.position.set(x + T / 2, y + T + 1);
            psp.width = T + 18;
            psp.height = 38;
            g.addChild(psp);
          } else {
            g.roundRect(x - 6, y + T - 26, T + 12, 26, 5).fill({ color: 0x9a9eb8 });
            g.roundRect(x - 6, y + T - 26, T + 12, 5, 3).fill({ color: 0xc8cce0 });
          }
          e.ellipse(x + T / 2, y + T - 30, 14, 4).stroke({ color: c === '9' ? 0xff5ad8 : 0xa27cff, width: 2 });
          gl.ellipse(x + T / 2, y + T - 34, 30, 16).fill({ color: c === '9' ? 0xff5ad8 : 0xa27cff, alpha: 0.5 });
        }
      }
    // Crystal lamps in the ceilings, always lit.
    for (let ty = 1; ty < this.H; ty++)
      for (let tx = 3; tx < this.W - 2; tx += 9) {
        if (!solid(tx, ty - 1) || solid(tx, ty) || '~LG'.includes(this.map[ty][tx])) continue;
        const x = tx * T + T / 2;
        const y = ty * T + 2;
        const col = CH[(tx + ty) % 3];
        g.poly([x - 10, y, x + 10, y, x, y + 14]).fill({ color: 0x9a9eb8 });
        const core = new Graphics().poly([x - 5, y + 2, x + 5, y + 2, x, y + 12]).fill({ color: 0xf4fbff });
        const halo = new Graphics().ellipse(x, y + 10, 36, 20).fill({ color: col });
        this.emissiveCam.addChild(core);
        this.glowCam.addChild(halo);
        const rgb: [number, number, number] = [((col >> 16) & 255) / 255, ((col >> 8) & 255) / 255, (col & 255) / 255];
        this.lamps.push({ light: { x, y: y + 24, radius: 340, intensity: 0, color: rgb, haze: 0.06 }, core, halo, zone: 0 });
      }
  }

  private drawHeartVaults(g: Graphics): void {
    // The foreground tile silhouettes still define each walkway and the chasm.
    const upperFloor = 9 * T;
    const lowerFloor = 28 * T;
    for (const [tx, w, h, lean] of HEART_UPPER_VAULTS) {
      drawNacreVault(g, tx * T, upperFloor, w, h, lean);
    }
    g.poly([29 * T, upperFloor, 33 * T, upperFloor, 36 * T, 31 * T, 29 * T, 31 * T])
      .fill({ color: 0x242840, alpha: 0.79 });
    g.poly([49 * T, upperFloor, 53 * T, upperFloor, 53 * T, 31 * T, 47 * T, 31 * T])
      .fill({ color: 0x302c4b, alpha: 0.72 });
    // The Choir chamber has a darker central recess around the answering plinth.
    g.moveTo(7 * T, lowerFloor).lineTo(7.9 * T, 20 * T).quadraticCurveTo(11 * T, 13.1 * T, 14 * T, 12.7 * T)
      .quadraticCurveTo(19.2 * T, 13.5 * T, 21 * T, 21.1 * T).lineTo(21 * T, lowerFloor).closePath()
      .fill({ color: 0x17172f, alpha: 0.84 });
    for (const [tx, w, h] of [[7, 420, 540], [14, 460, 620], [21, 420, 540], [37, 470, 620], [45, 400, 542], [65, 360, 350], [77, 360, 350]]) {
      drawNacreVault(g, tx * T, lowerFloor, w, h, (tx % 5 - 2) * 0.052);
    }
  }

  /** Milestone 11: the sanctum's doors (song-locks) and the pool's shimmer, each frame. */
  private animateSanctum(d: Graphics, de: Graphics): void {
    void d;
    const t = this.time;
    for (let ty = 0; ty < this.H; ty++)
      for (let tx = 0; tx < this.W; tx++) {
        const c = this.map[ty][tx];
        if (!this.opts.gates?.[c]) continue;
        const x = tx * T;
        const y = ty * T;
        if (this.gateShut(c)) {
          de.rect(x + 10, y, T - 20, T + 0.5).fill({ color: 0xa27cff, alpha: 0.55 + 0.15 * Math.sin(t * 2.2 + ty) });
          de.rect(x + 17, y, 6, T + 0.5).fill({ color: 0xe8dcff, alpha: 0.7 });
        } else if (this.ch(tx, ty - 1) !== c) de.rect(x + 6, y, T - 12, 3).fill({ color: 0xa27cff, alpha: 0.6 });
      }
  }

  private drawLadder(g: Graphics, x: number, y: number): void {
    const ladderTex = getPropArt().interior.ladder_rung;
    if (ladderTex) {
      const spr = new Sprite(ladderTex);
      spr.width = T - 10;
      spr.height = T + 0.5;
      spr.position.set(x + 5, y);
      g.addChild(spr);
      return;
    }
    g.rect(x + 7, y, 4, T + 0.5).fill({ color: 0xaeb9c0 });
    g.rect(x + T - 11, y, 4, T + 0.5).fill({ color: 0x8e9aa2 });
    for (const k of [8, 28]) {
      g.rect(x + 9, y + k, T - 18, 3).fill({ color: 0xc8d2d8 });
      g.rect(x + 9, y + k + 3, T - 18, 1).fill({ color: 0x15191c, alpha: 0.6 });
    }
  }

  /** Doors, breakers and taken things, redrawn only when they change. */
  private redrawState(): void {
    const key = `${this.state.breakers.join()}|${this.state.taken.join()}`;
    if (key === this.shownKey) return;
    this.shownKey = key;
    const p = this.power;
    const d = this.doorG.clear();
    for (let ty = 0; ty < this.H; ty++)
      for (let tx = 0; tx < this.W; tx++) {
        if (this.map[ty][tx] !== 'D') continue;
        const x = tx * T;
        const y = ty * T;
        if (!p) {
          d.rect(x + 4, y, T - 8, T + 0.5).fill({ color: 0x7a7068 });
          d.rect(x + 4, y + T / 2 - 2, T - 8, 4).fill({ color: 0xc9a24a });
        } else d.rect(x + 4, y, T - 8, 6).fill({ color: 0x7a7068 });
      }
    const b = this.breakerG.clear();
    let i = 0;
    for (const s of this.spots) {
      if (s.ch !== 'B') continue;
      const on = this.state.breakers[i++];
      const x = s.tx * T;
      const y = s.ty * T;
      b.rect(x + T / 2 - 2, y + (on ? 10 : 20), 4, 12).fill({ color: 0xd8d0c0 });
      b.circle(x + T - 11, y + 13, 3).fill({ color: on ? 0x9ae070 : 0xd8492e });
    }
    for (const ch of this.takenG.removeChildren()) destroyTree(ch);
    const tk = this.takenG.clear();
    const ia = getPropArt().interior;
    const findSpr = (tex: Texture | undefined, fx: number, fy: number, size: number, byWidth = false): boolean => {
      if (!tex) return false;
      const spr = new Sprite(tex);
      spr.anchor.set(0.5, 1);
      spr.scale.set(size / Math.max(1, byWidth ? tex.width : tex.height));
      spr.position.set(fx, fy);
      tk.addChild(spr);
      return true;
    };
    for (const s of this.opts.plainFinds ? [] : this.spots) {
      if (!isFind(s.ch) || this.state.taken.includes(s.ch)) continue;
      const x = s.x;
      const y = s.y - 18;
      if ((this.opts.style === 'engine' || this.opts.style === 'fulmar') && (s.ch === '1' || s.ch === '2' || s.ch === '3')) {
        // Repeatable salvage crate in the Engine Room & Fulmar: brass-bound chest with warm glint.
        if (!findSpr(ia.wreck_salvage_crate, x, y + 18, 30)) {
          tk.roundRect(x - 14, y - 6, 28, 22, 3).fill({ color: 0x4a3c28 });
          tk.roundRect(x - 14, y - 6, 28, 22, 3).stroke({ color: 0xb68b3a, width: 2 });
          tk.rect(x - 14, y + 2, 28, 2.5).fill({ color: 0x7c6028 });
          tk.roundRect(x - 4, y - 1, 8, 9, 1.5).fill({ color: 0xdcb45a });
          tk.circle(x, y + 3, 1.6).fill({ color: 0x262018 });
        }
      } else if (s.ch === '1') {
        if (!findSpr(ia.wreck_terminal, x, y + 4, 24))
          tk.roundRect(x - 10, y - 10, 20, 14, 2).fill({ color: 0x3a3e40 }).roundRect(x - 7, y - 8, 14, 9, 1).fill({ color: 0x9ab070 });
      } else if (s.ch === '2') {
        if (!findSpr(ia.wreck_plans_tube, x, y + 3, 34, true)) tk.roundRect(x - 16, y - 6, 32, 8, 4).fill({ color: 0xd8d0b8 });
      } else if (s.ch === '3' || s.ch === '7') {
        // Open brass-clasped Ship's Logbook resting on the desk.
        if (!findSpr(ia.logbook, x, y + 6, 38, true)) {
          // Lectern base & brass pedestal.
          tk.roundRect(x - 14, y + 6, 28, 4, 1.5).fill({ color: 0x3b352e }).stroke({ color: 0x161412, width: 1.2 });
          tk.rect(x - 3, y - 4, 6, 10).fill({ color: 0x9c7b38 }).stroke({ color: 0x261d0e, width: 1 });
          // Oxblood leather hardcover boards with brass corner clasps.
          tk.poly([x - 19, y - 6, x, y - 2, x + 19, y - 6, x + 17, y + 2, x, y + 5, x - 17, y + 2])
            .fill({ color: 0x6b2820 }).stroke({ color: 0x1d1210, width: 1.6 });
          for (const cx of [x - 17, x + 17]) tk.circle(cx, y - 4, 2.1).fill({ color: 0xd8b158 });
          // Splayed cream parchment pages & sepia handwritten log lines.
          tk.poly([x - 16, y - 7, x - 1, y - 4, x - 1, y + 1, x - 15, y - 1]).fill({ color: 0xf2e6c8 }).stroke({ color: 0x8a7554, width: 0.9 });
          tk.poly([x + 1, y - 4, x + 16, y - 7, x + 15, y - 1, x + 1, y + 1]).fill({ color: 0xede0be }).stroke({ color: 0x8a7554, width: 0.9 });
          for (let row = 0; row < 3; row++) {
            const ly = y - 5.2 + row * 2.1;
            tk.moveTo(x - 13, ly).lineTo(x - 3.5, ly + 1.2).moveTo(x + 3.5, ly + 1.2).lineTo(x + 13, ly)
              .stroke({ color: 0x5c4632, width: 0.85, alpha: 0.72 });
          }
          // Frayed crimson silk ribbon bookmark draping over the bottom spine.
          tk.moveTo(x, y - 2).lineTo(x + 2, y + 8).lineTo(x - 1, y + 6.5).stroke({ color: 0xc2382e, width: 2, cap: 'round' });
        }
      } else if (s.ch === '4' || s.ch === '5') {
        if (!findSpr(ia.wreck_pattern_spool, x, y + 4, 22))
          tk.circle(x, y - 3, 7).stroke({ color: 0xc9a24a, width: 2.4 }).circle(x, y - 3, 2).fill({ color: 0x4a4e50 });
      } else if (s.ch === '6') {
        if (!findSpr(ia.wreck_plans_tube, x, y + 3, 34, true)) tk.roundRect(x - 16, y - 6, 32, 8, 4).fill({ color: 0xd8d0b8 });
      } else tk.rect(x - 8, y - 6, 16, 4).fill({ color: 0xa8822e });
    }
    if (!this.hooks)
      for (const l of this.lamps) {
        l.core.visible = l.halo.visible = p;
        l.light.intensity = p ? 1.0 : 0;
      }
  }

  // ---------------------------------------------------------------------------
  // The frame.

  update(dt: number, inp: InteriorInput, paused: boolean): InteriorEvent[] {
    const ev: InteriorEvent[] = [];
    if (!this.active) return ev;
    this.time += dt;
    const w = this.walker;
    this.redrawState();
    const jumpPressed = inp.jump && !this.jumpWas;
    const collectTap = inp.collect && !this.collectWas;
    if (inp.lamp && !this.lampWas) this.lampOn = !this.lampOn;
    this.jumpWas = inp.jump;
    this.collectWas = inp.collect;
    this.lampWas = inp.lamp;
    if (paused) {
      this.render(dt);
      return ev;
    }
    // Phase 19: bracing behind the guard plate holds Kestrel where he stands.
    if (this.opts.combat) inp = this.opts.combat.steer(inp, w, dt);
    if (this.ride) {
      this.updateRide(dt, ev);
      this.label = null;
      this.progress = 0;
      this.banner = '';
      this.render(dt);
      return ev;
    }

    // ---- Grapple target: the best anchor in range with a clear line, ahead and above first ----
    this.grappleTarget = -1;
    if (!this.grapple && !this.climbing && this.canGrapple) {
      const hx = w.x;
      const hy = w.y - 60;
      let best = Infinity;
      this.anchors.forEach((a, i) => {
        const d = Math.hypot(a.x - hx, a.y - hy);
        if (d < 50 || d > GRAPPLE_RANGE || !this.lineClear(hx, hy, a.x, a.y)) return;
        const dir = Math.abs(inp.moveX) > 0.2 ? Math.sign(inp.moveX) : w.face;
        const score = d + ((a.x - hx) * dir >= -20 ? 0 : 300) + (a.y < hy ? 0 : 200);
        if (score < best) {
          best = score;
          this.grappleTarget = i;
        }
      });
    }

    // ---- Things to hold Collect at ----
    let act: { key: string; label: string; seconds: number; tap?: true; done: () => void; breaker?: boolean } | null = null;
    let info = '';
    if (this.hooks) {
      const r = this.hooks.act(w.x, w.y);
      if (typeof r === 'string') info = r;
      else if (r) act = r;
    }
    const near = (s: Spot, r = 50) => Math.abs(w.x - s.x) < r && Math.abs(w.y - s.y) < 70;
    let bi = 0;
    for (const s of this.spots) {
      const idx = s.ch === 'B' ? bi++ : -1;
      if (!near(s)) continue;
      if (s.ch === 'S') act = { key: 'exit', label: this.opts.exitLabel ?? 'Climb out through the hatch', seconds: 0.8, done: () => ev.push({ type: 'exit' }) };
      else if (s.ch === 'B' && !this.state.breakers[idx])
        act = {
          key: 'b' + idx,
          label: 'Throw the breaker',
          seconds: 1.2,
          breaker: true,
          done: () => {
            this.state.breakers[idx] = true;
            ev.push({ type: 'breaker', index: idx, power: this.power });
          },
        };
      else if (s.ch === 'U') {
        if (!this.power) info = 'The lift is dead: no power';
        else {
          const other = this.spots.find((o) => o.ch === 'U' && o !== s)!;
          act = {
            key: 'lift',
            label: other.y < s.y ? 'Take the lift up' : 'Take the lift down',
            seconds: 0.6,
            done: () => {
              const carX = s.x + 3 * T;
              const top = Math.min(s.y, other.y);
              const here = this.carY ?? Math.max(s.y, other.y);
              this.ride = {
                steps: [...(Math.abs(here - s.y) > 2 ? (['call'] as const) : []), 'open', 'in', 'close', 'move', 'open2', 'out', 'close2'],
                i: 0,
                t: 0,
                carX0: carX,
                carX1: carX,
                y0: s.y,
                y1: other.y,
                inX: carX,
                outX: other.x,
                gate0: { x: (s.tx + 1) * T, y: s.y },
                gate1: { x: (other.tx + 1) * T, y: other.y },
                width: 3 * T - 8,
                walkFrom: s.x,
              };
              this.callFrom = here;
              void top;
              ev.push({ type: 'lift' });
            },
          };
        }
      } else if (this.opts.spotAct && this.opts.spots?.includes(s.ch)) {
        const r = this.opts.spotAct(s.ch, ev);
        if (typeof r === 'string') info = r;
        else if (r) act = r;
      } else if (isFind(s.ch) && !this.state.taken.includes(s.ch))
        act = {
          key: 'f' + s.ch,
          label: this.opts.labels?.[s.ch] ?? 'Take it',
          seconds: 1.2,
          done: () => {
            this.state.taken.push(s.ch);
            ev.push({ type: 'find', id: s.ch });
          },
        };
    }
    // A fight's own prompt (a speaker, a loose shield) wins while its boss is awake.
    act = this.opts.combat?.act?.(w) ?? act;
    if (!act && this.grappleTarget >= 0 && !this.grapple) {
      const to = this.grappleTarget;
      act = {
        key: 'grapple',
        label: 'Fire the grapple',
        seconds: 0,
        done: () => {
          this.grapple = { to, phase: 'draw', t: 0, len: 0, want: 0, maxLen: 0, from: { x: 0, y: 0 } };
          w.spear = 'reach';
        },
      };
    }
    this.labelTap = act?.key === 'grapple' || !!act?.tap;
    if (act && (act.key === 'grapple' || act.tap)) {
      if (collectTap && (!act.tap || w.onGround)) {
        if (act.tap) this.needRelease = true;
        act.done();
      }
      this.progress = 0;
    } else if (act) {
      if (act.key !== this.holdKey) this.progress = 0;
      // After an action completes, Collect must be let go before the next one starts.
      // P10d: so must a hold that already came through a door, before it can use another.
      const door = act.key === 'exit' || act.key === 'airlock' || act.key === 'engine';
      if (inp.collect && w.onGround && !this.needRelease && !(door && inp.doorsLocked)) {
        this.progress += dt / act.seconds;
        if (this.progress >= 1) {
          this.progress = 0;
          this.needRelease = true;
          act.done();
          act = null;
        }
      } else this.progress = Math.max(0, this.progress - dt);
    } else this.progress = 0;
    if (!inp.collect) this.needRelease = false;
    this.holdKey = act?.key ?? '';
    // Holding Collect: going out shuts the face plate first; anything else, the near hand works at it.
    const leaving = act?.key === 'exit' || act?.key === 'airlock';
    const holding = !!act && act.key !== 'grapple' && inp.collect && w.onGround && this.progress > 0;
    w.visorTarget = inp.sealVisor || (holding && leaving) ? 0 : 1;
    w.working += ((holding && !leaving ? 1 : 0) - w.working) * Math.min(1, dt * 10);
    if (!holding && w.working < 0.005) w.working = 0;
    w.breakerPull = holding && act?.breaker ? this.progress : 0;
    this.label = act ? act.label : info || null;
    this.labelInfo = !act && !!info;

    // ---- Movement ----
    if (!this.grapple) w.hangTo = null;
    if (this.grapple) this.updateGrapple(dt, inp, jumpPressed, collectTap, ev);
    else if (this.climbing) this.updateClimb(dt, inp, jumpPressed, ev);
    else this.updateWalk(dt, inp, jumpPressed, ev);

    // ---- Hazards ----
    for (const v of this.vents) {
      const c = (this.time + v.phase) % VENT_CYCLE;
      const on = c < VENT_BURST;
      if (on && Math.abs(w.x - v.x) < 22 && w.y > v.y - 3 * T && w.y - HEIGHT < v.y && this.time - v.hitAt > VENT_CYCLE * 0.8) {
        v.hitAt = this.time;
        w.vy = -520;
        w.vx = (w.x < v.x ? -1 : 1) * 260;
        this.dropGrapple();
        ev.push({ type: 'hurt', amount: 0.08, why: 'steam' });
      }
    }
    if (this.ch(Math.floor(w.x / T), Math.floor((w.y - 10) / T)) === '~') {
      // The sanctum's pool of light only lifts you back out; the bilge stings.
      // Nor does it when a machine knocked him in: they never hurt him.
      if (!this.sanctum && !this.opts.combat?.tumbling) ev.push({ type: 'hurt', amount: 0.1, why: 'bilge' });
      w.x = this.lastSafe.x;
      w.y = this.lastSafe.y;
      w.vx = w.vy = 0;
      this.dropGrapple();
    }

    // ---- Phase 19: the machines and the net ----
    this.opts.combat?.step(dt, w, ev);

    // ---- Banners ----
    this.banner = '';
    this.render(dt);
    return ev;
  }

  private updateWalk(dt: number, inp: InteriorInput, jumpPressed: boolean, ev: InteriorEvent[]): void {
    const w = this.walker;
    // The sprint carries on through a jump, but only starts from the floor.
    if (w.onGround) this.sprinting = !!inp.sprint && Math.abs(inp.moveX) > 0.5;
    const target = inp.moveX * (this.sprinting ? SPRINT : WALK);
    const a = w.onGround ? ACCEL_GROUND : ACCEL_AIR;
    this.flingT = w.onGround ? 0 : Math.max(0, this.flingT - dt);
    if (this.flingT > 0 && Math.abs(w.vx) > Math.abs(target) && (target === 0 || Math.sign(target) === Math.sign(w.vx))) {
      // Flung off a swing: the flight keeps its speed (a little air drag), unless you push against it.
      w.vx *= 1 - 0.35 * dt;
    } else if (Math.abs(target - w.vx) < a * dt) w.vx = target;
    else w.vx += Math.sign(target - w.vx) * a * dt;
    if (Math.abs(inp.moveX) > 0.15) w.face = inp.moveX > 0 ? 1 : -1;
    // Jump: a short grace after leaving a ledge, and a remembered press just before landing.
    this.coyote = w.onGround ? COYOTE : Math.max(0, this.coyote - dt);
    this.buffer = jumpPressed ? BUFFER : Math.max(0, this.buffer - dt);
    this.dropTimer = Math.max(0, this.dropTimer - dt);
    if (this.buffer > 0 && this.coyote > 0) {
      if (inp.moveY > 0.5 && this.onGrating()) this.dropTimer = 0.25;
      else {
        w.vy = -JUMP_V;
        ev.push({ type: 'jump' });
      }
      this.buffer = 0;
      this.coyote = 0;
    }
    // Let go of jump early for a lower hop.
    if (!inp.jump && w.vy < -260) w.vy += GRAVITY * 1.6 * dt;
    w.vy = Math.min(MAX_FALL, w.vy + GRAVITY * dt);
    // Move and collide, one axis at a time.
    w.x += w.vx * dt;
    if (this.rectHits(w.x - HALF_W, w.y - HEIGHT, w.x + HALF_W, w.y - 1)) {
      if (w.vx > 0) w.x = Math.floor((w.x + HALF_W) / T) * T - HALF_W - 0.01;
      else if (w.vx < 0) w.x = Math.ceil((w.x - HALF_W) / T) * T + HALF_W + 0.01;
      w.vx = 0;
    }
    const prevY = w.y;
    w.y += w.vy * dt;
    const ground = w.onGround;
    w.onGround = false;
    if (w.vy > 0) {
      // Landing on solid tiles, or on a grating from above.
      const ty = Math.floor(w.y / T);
      const hitSolid = this.rectHits(w.x - HALF_W, w.y - 1, w.x + HALF_W, w.y);
      let hitGrate = false;
      if (this.dropTimer <= 0 && prevY <= ty * T + 1)
        for (let tx = Math.floor((w.x - HALF_W) / T); tx <= Math.floor((w.x + HALF_W - 0.01) / T); tx++) if (this.ch(tx, ty) === '=' || this.ladderFloor(tx, ty)) hitGrate = true;
      if (hitSolid || hitGrate) {
        w.y = ty * T;
        if (this.fallFrom && w.y - this.fallFrom > 260) ev.push({ type: 'land', hard: w.y - this.fallFrom > 420 });
        w.vy = 0;
        w.onGround = true;
      }
    } else if (w.vy < 0 && this.rectHits(w.x - HALF_W, w.y - HEIGHT, w.x + HALF_W, w.y - HEIGHT + 1)) {
      w.y = (Math.floor((w.y - HEIGHT) / T) + 1) * T + HEIGHT + 0.01;
      w.vy = 0;
    }
    if (ground && !w.onGround) this.fallFrom = w.y;
    if (w.onGround) {
      this.fallFrom = 0;
      // Remember solid footing away from the bilge and vents, to come back to after a fall.
      const below = this.ch(Math.floor(w.x / T), Math.floor((w.y + 4) / T));
      if ((below === '#' || below === 'c' || below === '=' || below === 'H') && !this.vents.some((v) => Math.abs(v.x - w.x) < 60)) this.lastSafe = { x: w.x, y: w.y };
    }
    w.pose = !w.onGround ? (w.vy < 0 ? 'jump' : 'fall') : Math.abs(w.vx) > 20 ? 'walk' : 'stand';
    // Ladders: push up on one to climb it, or down while standing on its top.
    const ltx = Math.floor(w.x / T);
    const lc = ltx * T + T / 2;
    {
      const onBody = this.ladder(ltx, Math.floor((w.y - 10) / T)) || this.ladder(ltx, Math.floor((w.y - 50) / T));
      const footTy = Math.floor((w.y + 2) / T);
      if (inp.moveY < -0.5 && onBody) this.climbing = true;
      else if (inp.moveY > 0.5 && w.onGround && this.ladderFloor(ltx, footTy) && Math.abs(inp.moveX) < 0.5) {
        this.climbing = true;
        w.y += 6;
      }
      if (this.climbing) {
        w.x = lc;
        w.vx = w.vy = 0;
        w.onGround = false;
      }
    }
  }

  private updateClimb(dt: number, inp: InteriorInput, jumpPressed: boolean, ev: InteriorEvent[]): void {
    const w = this.walker;
    const tx = Math.floor(w.x / T);
    w.x += (tx * T + T / 2 - w.x) * Math.min(1, dt * 12);
    if (Math.abs(inp.moveX) > 0.2) w.face = inp.moveX > 0 ? 1 : -1;
    const dir = Math.abs(inp.moveY) > 0.25 ? Math.sign(inp.moveY) : 0;
    // Step off sideways where the ladder passes a floor.
    if (Math.abs(inp.moveX) > 0.6 && dir === 0) {
      // Anywhere within a step of the floor counts, whichever side it is on.
      const row = Math.round(w.y / T);
      const side = tx + Math.sign(inp.moveX);
      for (const ty of [row, row + (w.y > row * T ? 1 : -1)]) {
        if (Math.abs(w.y - ty * T) > 34 || !this.ladderFloor(tx, ty) || !'#='.includes(this.ch(side, ty)) || this.solidTile(side, ty - 1) || this.solidTile(side, ty - 2)) continue;
        w.y = ty * T;
        this.climbing = false;
        w.onGround = true;
        return;
      }
    }
    w.vx = 0;
    w.vy = dir * (inp.sprint ? CLIMB_FAST : CLIMB);
    const ny = w.y + w.vy * dt;
    w.pose = 'climb';
    w.climbPhase += (w.vy * dt) / 26;
    if (jumpPressed) {
      // Hop off sideways.
      this.climbing = false;
      w.vy = -380;
      w.vx = (Math.abs(inp.moveX) > 0.2 ? Math.sign(inp.moveX) : w.face) * 240;
      this.fallFrom = w.y;
      ev.push({ type: 'jump' });
      return;
    }
    if (dir < 0) {
      // Up: stop under a ceiling; step off the top onto the floor above.
      if (this.rectHits(w.x - HALF_W, ny - HEIGHT, w.x + HALF_W, ny - HEIGHT + 1)) return;
      const topTy = Math.floor((w.y - 1) / T);
      if (this.ladderTop(tx, topTy) && ny <= topTy * T) {
        w.y = topTy * T;
        w.vy = 0;
        this.climbing = false;
        w.onGround = true;
        w.pose = 'stand';
        return;
      }
      w.y = ny;
    } else if (dir > 0) {
      // Down: land on the floor at the bottom.
      if (this.rectHits(w.x - HALF_W, ny - 1, w.x + HALF_W, ny)) {
        w.y = Math.floor(ny / T) * T;
        this.climbing = false;
        w.onGround = true;
        w.pose = 'stand';
        return;
      }
      w.y = ny;
    }
    // Climbed off the bottom of the ladder into open air: let go.
    // (Feet still on the top rung are not open air: the step-off above finishes the climb.)
    if (!this.ladder(tx, Math.floor((w.y - 1) / T)) && !this.ladder(tx, Math.floor((w.y - 10) / T)) && !this.ladder(tx, Math.floor((w.y - 50) / T))) {
      this.climbing = false;
      this.fallFrom = w.y;
    }
    w.onGround = false;
  }

  private onGrating(): boolean {
    const w = this.walker;
    const ty = Math.floor((w.y + 2) / T);
    for (let tx = Math.floor((w.x - HALF_W) / T); tx <= Math.floor((w.x + HALF_W - 0.01) / T); tx++) if (this.ch(tx, ty) === '=') return true;
    return false;
  }

  private updateGrapple(dt: number, inp: InteriorInput, jumpPressed: boolean, collectTap: boolean, ev: InteriorEvent[]): void {
    const w = this.walker;
    const g = this.grapple!;
    const a = this.anchors[g.to];
    g.t += dt;
    if (g.phase === 'draw' || g.phase === 'fly' || g.phase === 'reel') {
      // Reaching back for the harpoon, firing it, and reeling the spear back in: the
      // walker moves as usual meanwhile (a little slower while aiming).
      this.updateWalk(dt, { ...inp, moveX: g.phase === 'reel' ? inp.moveX : inp.moveX * 0.4 }, g.phase === 'reel' && jumpPressed, ev);
      w.hangTo = g.phase === 'reel' ? null : a;
      if (g.phase === 'draw') {
        if (g.t > GRAPPLE_DRAW * 0.45) w.spear = 'hand';
        if (g.t >= GRAPPLE_DRAW) {
          g.phase = 'fly';
          g.t = 0;
          ev.push({ type: 'grapple' });
        }
      } else if (g.phase === 'fly') {
        if (g.t >= GRAPPLE_FLY) {
          // The spear bites and the line reels in hard, lifting you off your feet: short
          // enough that the bottom of the swing clears the floor under the ring.
          const gx = w.x;
          const gy = w.y - GRIP;
          const d = Math.hypot(gx - a.x, gy - a.y);
          let floor = a.y + T;
          while (floor < this.H * T && !this.solidTile(Math.floor(a.x / T), Math.floor(floor / T)) && !'=~'.includes(this.ch(Math.floor(a.x / T), Math.floor(floor / T)))) floor += T / 2;
          floor = Math.floor(floor / T) * T;
          g.maxLen = Math.max(60, Math.min(GRAPPLE_RANGE, floor - a.y - GRIP - 48));
          g.len = Math.max(60, d);
          g.want = Math.max(60, Math.min(g.maxLen, d - 18));
          g.phase = 'swing';
          g.t = 0;
          w.onGround = false;
          this.climbing = false;
        }
      } else if (g.t >= GRAPPLE_REEL) {
        this.dropGrapple();
        w.spear = 'back';
      }
      return;
    }
    // ---- Swinging: a pendulum on the line ----
    if (jumpPressed || collectTap) {
      // Let go: carry momentum cleanly, with an Ori-style slingshot arc when jumping off.
      if (jumpPressed) {
        w.vy = Math.min(w.vy, 90) - 305;
        w.vx = w.vx * 1.15 + inp.moveX * 90;
      }
      this.flingT = 1.1;
      this.releaseLine(g);
      return;
    }
    if (Math.abs(inp.moveX) > 0.15) w.face = inp.moveX > 0 ? 1 : -1;
    if (inp.moveY < -0.5) g.want = Math.max(60, g.want - SWING_CLIMB * dt);
    else if (inp.moveY > 0.5) g.want = Math.min(g.maxLen, g.want + SWING_CLIMB * dt);
    // The line reels in fast towards the length wanted, and pays out at climbing speed.
    g.len = g.len > g.want ? Math.max(g.want, g.len - 760 * dt) : Math.min(g.want, g.len + SWING_CLIMB * dt);
    let vx = w.vx + inp.moveX * SWING_PUMP * dt;
    let vy = w.vy + GRAVITY * dt;
    const drag = 1 - 0.12 * dt;
    vx *= drag;
    vy *= drag;
    let nx = w.x + vx * dt;
    let ny = w.y + vy * dt;
    // The line: the hands can't get further from the ring than its length.
    const dx = nx - a.x;
    const dy = ny - GRIP - a.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > g.len) {
      const ux = dx / d;
      const uy = dy / d;
      nx = a.x + ux * g.len;
      ny = a.y + uy * g.len + GRIP;
      const vr = vx * ux + vy * uy;
      if (vr > 0) {
        vx -= vr * ux;
        vy -= vr * uy;
      }
    }
    const sp = Math.hypot(vx, vy);
    if (sp > SWING_MAX) {
      vx *= SWING_MAX / sp;
      vy *= SWING_MAX / sp;
    }
    // Walls and floors: slide along them; touching the floor lets go of the line.
    const hit = (x: number, y: number) => this.rectHits(x - HALF_W, y - HEIGHT, x + HALF_W, y - 1);
    if (hit(nx, ny)) {
      if (!hit(nx, w.y)) {
        if (vy > 0) {
          w.x = nx;
          w.vx = vx;
          w.vy = 0;
          w.onGround = true;
          this.releaseLine(g);
          return;
        }
        ny = w.y;
        vy = 0;
      } else if (!hit(w.x, ny)) {
        nx = w.x;
        vx = -vx * 0.25;
      } else {
        nx = w.x;
        ny = w.y;
        vx = vy = 0;
      }
    }
    w.x = nx;
    w.y = ny;
    w.vx = vx;
    w.vy = vy;
    w.onGround = false;
    w.pose = 'hang';
    w.hangTo = a;
    // The body hangs along the line.
    const bx = w.x - a.x;
    const by = w.y - GRIP - a.y;
    w.swingAngle = Math.atan2(-bx, Math.max(1, by));
    this.fallFrom = w.y;
  }

  /**
   * The harpoon in the hand, its line and the spear: flying out to the ring,
   * stuck in it while you swing, and reeling back when you let go.
   */
  private drawGrapple(g: NonNullable<Interior['grapple']>): void {
    const w = this.walker;
    const a = this.anchors[g.to];
    const f = this.front;
    const swinging = g.phase === 'swing';
    // Where the hands are: on the line while swinging, else the near hand.
    const hand = swinging ? { x: w.x - Math.sin(w.swingAngle ?? 0) * 0, y: w.y - GRIP } : w.hand();
    if (swinging) {
      const bx = w.x - a.x;
      const by = w.y - GRIP - a.y;
      const d = Math.hypot(bx, by) || 1;
      hand.x = a.x + (bx / d) * Math.min(d, g.len);
      hand.y = a.y + (by / d) * Math.min(d, g.len);
    }
    if (g.phase === 'draw' && w.spear !== 'hand') return;
    // Aim: from the hand to the ring (reeling, back towards the hand).
    let tip = { x: a.x, y: a.y };
    if (g.phase === 'draw') tip = { x: hand.x + (a.x - hand.x) * 0.04, y: hand.y + (a.y - hand.y) * 0.04 };
    else if (g.phase === 'fly') {
      const k = Math.min(1, g.t / GRAPPLE_FLY);
      tip = { x: hand.x + (a.x - hand.x) * k, y: hand.y + (a.y - hand.y) * k };
    } else if (g.phase === 'reel') {
      const k = Math.min(1, g.t / GRAPPLE_REEL);
      const e = k * k;
      tip = { x: g.from.x + (hand.x - g.from.x) * e, y: g.from.y + (hand.y - g.from.y) * e };
    }
    const ang = Math.atan2(tip.y - hand.y, tip.x - hand.x);
    const cx = Math.cos(ang);
    const cy = Math.sin(ang);
    // The line (slack reeling back, taut otherwise).
    if (g.phase !== 'draw') {
      if (g.phase === 'reel') {
        const mx = (hand.x + tip.x) / 2;
        const my = (hand.y + tip.y) / 2 + 14 * (1 - g.t / GRAPPLE_REEL);
        f.moveTo(hand.x, hand.y).quadraticCurveTo(mx, my, tip.x, tip.y).stroke({ color: 0xd8c890, width: 1.6 });
      } else f.moveTo(hand.x, hand.y).lineTo(tip.x, tip.y).stroke({ color: 0xd8c890, width: 2 });
    }
    // The painted harpoon launcher in the hand, pointing at the ring (falls back to procedural stock/barrel).
    const harpoonTex = getPropArt().kestrel.harpoon;
    if (harpoonTex) {
      if (!this.grappleHarpoonSpr) {
        this.grappleHarpoonSpr = new Sprite(harpoonTex);
        this.grappleHarpoonSpr.anchor.set(0.36, 0.54);
        f.addChild(this.grappleHarpoonSpr);
      } else if (this.grappleHarpoonSpr.texture !== harpoonTex) {
        this.grappleHarpoonSpr.texture = harpoonTex;
      }
      const sc = 46 / Math.max(1, harpoonTex.width);
      this.grappleHarpoonSpr.scale.set(sc, cx < 0 ? -sc : sc);
      this.grappleHarpoonSpr.position.set(hand.x, hand.y);
      this.grappleHarpoonSpr.rotation = ang;
      this.grappleHarpoonSpr.visible = true;
    } else {
      const sx = hand.x - cx * 6;
      const sy = hand.y - cy * 6;
      f.moveTo(sx - cx * 10, sy - cy * 10).lineTo(sx + cx * 8, sy + cy * 8).stroke({ color: 0xd8dde0, width: 5, cap: 'round' });
      f.moveTo(sx + cx * 8, sy + cy * 8).lineTo(sx + cx * 18, sy + cy * 18).stroke({ color: 0x4d5d77, width: 2.2 });
    }
    // The spear: a chrome shaft and barbed head.
    const back = 16;
    f.moveTo(tip.x - cx * back, tip.y - cy * back).lineTo(tip.x, tip.y).stroke({ color: 0x8e979c, width: 1.6 });
    f.poly([tip.x + cx * 6, tip.y + cy * 6, tip.x - cy * 3.2, tip.y + cx * 3.2, tip.x + cy * 3.2, tip.y - cx * 3.2]).fill({ color: 0xd6e0ee });
  }
  private front = new Graphics();
  private grappleHarpoonSpr: Sprite | null = null;
  private sanctumLiftSpr: Sprite | null = null;
  private callFrom = 0;
  /** Ride a lift from where the walker stands to (x, y): the base's lifts (no gates, the car comes to you). */
  startRide(x: number, y: number): void {
    const w = this.walker;
    this.dropGrapple();
    this.climbing = false;
    this.ride = { steps: ['close', 'move', 'open2'], i: 0, t: 0, carX0: w.x, carX1: x, y0: w.y, y1: y, inX: w.x, outX: x, gate0: null, gate1: null, width: 92, walkFrom: w.x };
    this.callFrom = w.y;
  }
  get riding(): boolean {
    return !!this.ride;
  }

  private updateRide(dt: number, ev: InteriorEvent[]): void {
    const w = this.walker;
    const r = this.ride!;
    const step = r.steps[r.i];
    r.t += dt;
    const moveDur = Math.max(1.4, Math.abs(r.y1 - r.y0) / 240);
    // Stepping in and out takes as long as the walk (at an easy 150 a second).
    if ((step === 'in' || step === 'out') && r.t <= dt) r.walkFrom = w.x;
    const walkDur = Math.max(0.25, Math.abs((step === 'in' ? r.inX : r.outX) - r.walkFrom) / 150);
    const dur = step === 'move' ? moveDur : step === 'call' ? Math.max(1, Math.abs(this.callFrom - r.y0) / 320) : step === 'in' || step === 'out' ? walkDur : 0.42;
    const k = Math.min(1, r.t / dur);
    const ease = k * k * (3 - 2 * k);
    w.vy = 0;
    w.onGround = true;
    w.pose = 'stand';
    w.vx = 0;
    // The walker steps in and out; otherwise stands still on the car's floor.
    const walkTo = (x: number) => {
      const nx = r.walkFrom + (x - r.walkFrom) * k;
      w.vx = (nx - w.x) / Math.max(0.001, dt);
      if (k < 1) {
        w.pose = 'walk';
        w.face = x > r.walkFrom ? 1 : -1;
      } else w.vx = 0;
      w.x = nx;
    };
    if (step === 'call') this.carY = this.callFrom + (r.y0 - this.callFrom) * ease;
    else if (step === 'open') this.gateOpen[0] = ease;
    else if (step === 'in') walkTo(r.inX);
    else if (step === 'close') {
      if (r.gate0) this.gateOpen[0] = 1 - ease;
      this.carLit = ease;
    } else if (step === 'move') {
      w.y = r.y0 + (r.y1 - r.y0) * ease;
      w.x = r.carX0 + (r.carX1 - r.carX0) * ease;
      this.carY = w.y;
      // A little judder as the car runs.
      w.y += Math.sin(this.time * 31) * 0.6 * Math.sin(Math.PI * k);
    } else if (step === 'open2') {
      if (r.gate1) this.gateOpen[1] = ease;
      this.carLit = 1 - ease * 0.6;
    } else if (step === 'out') walkTo(r.outX);
    else if (step === 'close2') this.gateOpen[1] = 1 - ease;
    if (k >= 1) {
      if (step === 'move') {
        w.y = r.y1;
        ev.push({ type: 'lift' });
      }
      r.i++;
      r.t = 0;
      if (r.i >= r.steps.length) {
        this.ride = null;
        this.carLit = 0.4;
        this.gateOpen = [0, 0];
        this.lastSafe = { x: w.x, y: w.y };
        this.fallFrom = 0;
        if (!r.gate0) this.carLit = 0;
      }
    }
  }
  private carLit = 0;

  /** The lift car, its cable and the gates (Corvina), drawn behind and in front of the walker. */
  private drawLift(d: Graphics, de: Graphics, f: Graphics): void {
    const r = this.ride;
    const ups = this.spots.filter((s) => s.ch === 'U');
    let carX: number | null = null;
    let floorY = 0;
    let width = 3 * T - 8;
    let shaftTop = 0;
    if (ups.length === 2) {
      // The Corvina: the car always shows, waiting at a stop when no one rides it.
      carX = ups[0].x + 3 * T;
      if (this.carY === null) this.carY = Math.max(ups[0].y, ups[1].y);
      floorY = this.carY;
      shaftTop = Math.min(ups[0].y, ups[1].y) - 3 * T;
    }
    if (r && !r.gate0) {
      carX = this.walker.x;
      floorY = this.walker.y;
      width = r.width;
      shaftTop = Math.min(r.y0, r.y1) - 3 * T - 40;
    }
    // Gates: riveted cast-iron & tarnished-brass diamond lattice sliding up into a heavy lintel.
    if (ups.length === 2)
      ups.forEach((u) => {
        const open = r ? (r.gate0 && Math.abs(r.gate0.y - u.y) < 2 ? this.gateOpen[0] : r.gate1 && Math.abs(r.gate1.y - u.y) < 2 ? this.gateOpen[1] : 0) : 0;
        const gx = (u.tx + 1) * T;
        const top = u.y - 3 * T;
        const h = 3 * T * (1 - open);
        if (this.sanctum) {
          // A curtain of light that draws up like a veil.
          de.rect(gx + 8, top, T - 16, h).fill({ color: 0x5ff0ff, alpha: 0.35 });
          de.rect(gx + 18, top, 4, h).fill({ color: 0xe8fbff, alpha: 0.6 });
        } else {
          // Overhead gate lintel & side tracks.
          f.rect(gx, top - 6, T, 8).fill({ color: 0x3b4043 });
          f.rect(gx, top - 6, T, 2).fill({ color: 0xb89448, alpha: 0.85 });
          f.rect(gx + 1, top + 2, 3, 3 * T - 2).fill({ color: 0x2c3134 });
          f.rect(gx + T - 4, top + 2, 3, 3 * T - 2).fill({ color: 0x2c3134 });
          if (h > 4) {
            // Subtle dark-iron gate backing + vertical pickets.
            f.rect(gx + 4, top, T - 8, h).fill({ color: 0x1c2225, alpha: 0.36 });
            for (let b = 0; b < 4; b++) {
              const bx = gx + 7 + b * 8;
              f.rect(bx, top, 2.6, h).fill({ color: 0x6f777c });
              f.rect(bx, top, 0.9, h).fill({ color: 0xa2acb2, alpha: 0.65 });
            }
            // Cross-braced brass scissor-gate lattice.
            const step = 22;
            for (let yy = top + 6; yy < top + h - 8; yy += step) {
              const y2 = Math.min(top + h - 6, yy + step);
              f.moveTo(gx + 6, yy).lineTo(gx + T - 6, y2).stroke({ color: 0x9b7a38, width: 1.3, alpha: 0.72 });
              f.moveTo(gx + T - 6, yy).lineTo(gx + 6, y2).stroke({ color: 0x9b7a38, width: 1.3, alpha: 0.72 });
            }
            // Heavy brass-trimmed bottom bumper bar with rivets.
            f.rect(gx + 2, top + h - 7, T - 4, 7).fill({ color: 0x4b473e });
            f.rect(gx + 2, top + h - 7, T - 4, 2.2).fill({ color: 0xc9a24a });
            f.circle(gx + 7, top + h - 3, 1.3).fill({ color: 0xd9b664 });
            f.circle(gx + T - 7, top + h - 3, 1.3).fill({ color: 0xd9b664 });
          }
        }
        // Call panel housing + glowing status jewel (green when waiting here, amber when elsewhere).
        const here = this.carY !== null && Math.abs(this.carY - u.y) < 2;
        const lampCol = !this.power ? 0x3a2020 : here ? 0x9ae070 : 0xd8902e;
        if (!this.sanctum && !getPropArt().interior.wreck_call_panel) {
          d.roundRect(u.x - T / 2 + 5, u.y - 36, 14, 22, 2.5).fill({ color: 0x363b3e });
          d.roundRect(u.x - T / 2 + 5, u.y - 36, 14, 22, 2.5).stroke({ color: 0x9e7d3a, width: 1.2 });
          d.circle(u.x - T / 2 + 12, u.y - 19, 2.2).fill({ color: 0xb89448 });
        }
        if (this.power) de.circle(u.x - T / 2 + 12, u.y - 28, 6.5).fill({ color: lampCol, alpha: 0.22 });
        de.circle(u.x - T / 2 + 12, u.y - 28, 3).fill({ color: lampCol });
      });
    if (carX === null) {
      this.carLight.intensity = 0;
      return;
    }
    const half = width / 2;
    const ch = 3 * T - 10;
    const top = floorY - ch;
    if (this.sanctum) {
      // The sanctum's lift: a carved disc of pale nacre stone riding the column of light, with a cyan glow ring.
      const liftTex = getPropArt().landmarks.sanctum_lift;
      if (liftTex) {
        if (!this.sanctumLiftSpr) {
          this.sanctumLiftSpr = new Sprite(liftTex);
          this.sanctumLiftSpr.anchor.set(0.5, 0);
          this.front.addChild(this.sanctumLiftSpr);
        } else if (this.sanctumLiftSpr.texture !== liftTex) {
          this.sanctumLiftSpr.texture = liftTex;
        }
        const s = (width + 14) / Math.max(1, liftTex.width);
        this.sanctumLiftSpr.scale.set(s);
        this.sanctumLiftSpr.position.set(carX, floorY - 3);
        this.sanctumLiftSpr.visible = true;
      } else {
        d.ellipse(carX, floorY + 2, half + 6, 8).fill({ color: 0x9a9eb8 });
        f.ellipse(carX, floorY - 1, half + 2, 5).fill({ color: 0xc8cce0 });
      }
      de.ellipse(carX, floorY + 6, half, 4).stroke({ color: 0x5ff0ff, width: 2, alpha: 0.9 });
      de.ellipse(carX, floorY - 40, half - 8, 50).stroke({ color: 0xa27cff, width: 1.2, alpha: 0.25 + 0.5 * this.carLit });
      this.carLight.x = carX;
      this.carLight.y = floorY - 30;
      this.carLight.color = [0.5, 0.8, 1];
      this.carLight.intensity = 0.6 + 0.6 * this.carLit;
      return;
    }
    // Shaft guide rails & wall brackets behind the car.
    const railBot = floorY + 22;
    for (const side of [-1, 1]) {
      const rx = carX + side * (half + 4);
      d.rect(rx - 2.5, shaftTop, 5, railBot - shaftTop).fill({ color: 0x2c3337, alpha: 0.9 });
      d.rect(rx - 0.8, shaftTop, 1.6, railBot - shaftTop).fill({ color: 0x677278, alpha: 0.75 });
      for (let by = shaftTop + 20; by < railBot; by += 48) {
        d.rect(rx - 5, by - 2, 10, 4).fill({ color: 0x444b4f });
        d.circle(rx, by, 1.2).fill({ color: 0x8e989e });
      }
    }
    // Overhead hoist headframe & twin spinning brass pulley sheaves.
    const sheaveY = shaftTop + 10;
    d.rect(carX - half - 6, shaftTop - 4, width + 12, 8).fill({ color: 0x3b4043 });
    d.rect(carX - half - 6, shaftTop - 4, width + 12, 2).fill({ color: 0xa48542, alpha: 0.75 });
    const sheaveAng = floorY * 0.045;
    for (const sx of [carX - 11, carX + 11]) {
      d.circle(sx, sheaveY, 9.5).fill({ color: 0x32373a });
      d.circle(sx, sheaveY, 9.5).stroke({ color: 0xb89347, width: 2.2 });
      for (let sp = 0; sp < 4; sp++) {
        const a = sheaveAng + sp * (Math.PI / 2);
        d.moveTo(sx, sheaveY).lineTo(sx + Math.cos(a) * 7.5, sheaveY + Math.sin(a) * 7.5).stroke({ color: 0x8f7337, width: 1.4 });
      }
      d.circle(sx, sheaveY, 2.4).fill({ color: 0xd4b05c });
    }
    // Twin braided steel hoist cables down to the roof shackles.
    for (const cx of [carX - 11, carX + 11]) {
      d.moveTo(cx, sheaveY + 8).lineTo(cx, top - 16).stroke({ color: 0x4c5458, width: 3 });
      d.moveTo(cx - 0.6, sheaveY + 8).lineTo(cx - 0.6, top - 16).stroke({ color: 0x9aa4aa, width: 1.1 });
    }
    // Back of the car: riveted cast-iron lower wainscot + upper brass diamond lattice.
    const wainscotH = Math.round(ch * 0.44);
    const wainscotY = floorY - wainscotH;
    d.rect(carX - half, top, width, ch).fill({ color: 0x202629, alpha: 0.92 });
    // Upper brass diamond safety mesh.
    const meshStep = 18;
    for (let mx = carX - half; mx < carX + half; mx += meshStep) {
      d.moveTo(mx, top + 4).lineTo(Math.min(carX + half, mx + meshStep), wainscotY).stroke({ color: 0x6f5a30, width: 1.1, alpha: 0.55 });
      d.moveTo(Math.min(carX + half, mx + meshStep), top + 4).lineTo(mx, wainscotY).stroke({ color: 0x6f5a30, width: 1.1, alpha: 0.55 });
    }
    // Vertical brass cage ribs.
    for (let x = carX - half + 14; x < carX + half - 6; x += 18) {
      d.rect(x, top + 4, 2.2, ch - 10).fill({ color: 0x434b4e });
      d.rect(x + 0.5, top + 4, 0.8, ch - 10).fill({ color: 0x8e743c, alpha: 0.55 });
    }
    // Lower riveted cast-iron wainscot plate + brass belt rail.
    d.rect(carX - half, wainscotY, width, wainscotH).fill({ color: 0x2c3337, alpha: 0.96 });
    d.rect(carX - half + 4, wainscotY + 6, width - 8, wainscotH - 12).stroke({ color: 0x465056, width: 1.2 });
    d.rect(carX - half, wainscotY - 2, width, 4).fill({ color: 0x9e7d3a });
    for (let rx = carX - half + 8; rx < carX + half - 4; rx += 14) {
      d.circle(rx, wainscotY + 9, 1.3).fill({ color: 0x6d777d });
      d.circle(rx, floorY - 10, 1.3).fill({ color: 0x6d777d });
    }
    // Arched riveted canopy roof, brass cornice, and twin shock-spring hoist shackles.
    d.roundRect(carX - half - 4, top - 11, width + 8, 13, 3).fill({ color: 0x3b4043 });
    d.rect(carX - half - 4, top - 11, width + 8, 3).fill({ color: 0xc9a24a, alpha: 0.9 });
    d.rect(carX - half - 2, top - 1, width + 4, 2.4).fill({ color: 0x8b6c30 });
    for (let rx = carX - half + 4; rx < carX + half; rx += 14) {
      d.circle(rx, top - 5, 1.4).fill({ color: 0x8f999f });
    }
    // Hoist crosshead beam & spring shackles.
    d.roundRect(carX - 18, top - 20, 36, 10, 3).fill({ color: 0x363b3e });
    d.roundRect(carX - 18, top - 20, 36, 10, 3).stroke({ color: 0x9e7d3a, width: 1.4 });
    d.circle(carX - 11, top - 15, 2.2).fill({ color: 0xd4b05c });
    d.circle(carX + 11, top - 15, 2.2).fill({ color: 0xd4b05c });
    // Foreground: heavy riveted deck apron with hazard stripes, flanged iron posts, brass waist rail.
    f.rect(carX - half - 4, floorY - 7, width + 8, 12).fill({ color: 0x4b5155 });
    f.rect(carX - half - 4, floorY - 7, width + 8, 2.4).fill({ color: 0xc9a24a });
    // Industrial hazard chevrons along the under-deck apron.
    for (let hx = carX - half; hx < carX + half - 6; hx += 14) {
      f.poly([hx, floorY + 5, hx + 6, floorY + 5, hx + 10, floorY - 2, hx + 4, floorY - 2]).fill({ color: 0xb6892e, alpha: 0.65 });
    }
    // Left & right flanged corner stanchions with brass rivets.
    for (const sx of [carX - half - 4, carX + half - 2]) {
      f.rect(sx, top - 6, 6, ch + 5).fill({ color: 0x454c50 });
      f.rect(sx + 1, top - 6, 1.5, ch + 5).fill({ color: 0x869096, alpha: 0.7 });
      for (let ry = top + 4; ry < floorY - 8; ry += 18) {
        f.circle(sx + 3, ry, 1.3).fill({ color: 0xc9a24a });
      }
    }
    // Ornate tarnished-brass waist handrail + turned posts.
    const railY = floorY - 46;
    f.rect(carX - half + 1, railY, width - 2, 4).fill({ color: 0xb89347 });
    f.rect(carX - half + 1, railY, width - 2, 1.4).fill({ color: 0xe6c87a, alpha: 0.85 });
    for (const px of [carX - half + 18, carX, carX + half - 18]) {
      f.rect(px - 1.4, railY + 4, 2.8, 39).fill({ color: 0x7e6430 });
      f.circle(px, railY + 2, 2.6).fill({ color: 0xd4b05c });
    }
    // Overhead brass cage lantern dome (glows warm tungsten while riding).
    const lit = this.power || !!this.hooks ? this.carLit : 0;
    d.roundRect(carX - 9, top + 1, 18, 5, 2).fill({ color: 0x8e7032 });
    if (lit > 0.05) {
      de.circle(carX, top + 10, 22).fill({ color: 0xffd78a, alpha: 0.14 * lit });
      de.circle(carX, top + 9, 10).fill({ color: 0xfff0c8, alpha: 0.35 * lit });
    }
    de.ellipse(carX, top + 8, 6.5, 4.5).fill({ color: lit > 0.05 ? 0xfff2cc : 0x4a4e50, alpha: 0.45 + 0.55 * lit });
    f.ellipse(carX, top + 8, 7, 5).stroke({ color: 0x9e7d3a, width: 1.2 });
    this.carLight.x = carX;
    this.carLight.y = top + 14;
    this.carLight.color = [1, 0.92, 0.7];
    this.carLight.intensity = 1.25 * lit;
  }

  /** Stop grappling at once (a vent's blast, the bilge, being put somewhere): the harpoon is back on the pack. */
  private dropGrapple(): void {
    this.grapple = null;
    this.walker.spear = 'back';
    this.walker.swingAngle = null;
  }

  /** Let go of the line: the spear pulls free and reels back to the harpoon. */
  private releaseLine(g: NonNullable<Interior['grapple']>): void {
    const a = this.anchors[g.to];
    g.phase = 'reel';
    g.t = 0;
    g.from = { x: a.x, y: a.y };
    this.walker.swingAngle = null;
    this.walker.hangTo = null;
    if (!this.walker.onGround) this.walker.pose = this.walker.vy < 0 ? 'jump' : 'fall';
  }

  // ---------------------------------------------------------------------------

  private render(dt: number): void {
    const w = this.walker;
    w.animate(dt);
    w.hideCoveredDots(this.hooks?.frontCovers?.bind(this.hooks));
    // Camera: follow with a little look-ahead, clamped to the level.
    const f = this.focus;
    // Milestone 9: tending a tank, the camera eases in on it (beside the care panel).
    const previousH = this.viewNow;
    const targetH = f?.h ?? (this.viewH * this.baseZoom);
    this.viewNow += (targetH - previousH) * (1 - Math.exp(-(f ? 4 : this.settling > 0 ? 5 : 8) * dt));
    const viewH = this.viewNow;
    const zoom = this.cssH / viewH;
    const viewW = this.cssW / zoom;
    let lx = w.x + w.face * 120 + w.vx * 0.2 - viewW / 2;
    // In the base the floor sits low on screen (rooms are what you look at, not the water below).
    let ly = this.hooks ? w.y - viewH * 0.7 : w.y - 60 - viewH / 2;
    if (this.hooks) {
      const lead = Math.min(90, viewW * 0.13);
      const moving = this.climbing ? 0 : Math.max(-lead, Math.min(lead, w.vx * 0.35));
      this.lookAhead += (moving - this.lookAhead) * (1 - Math.exp(-5 * dt));
      lx = w.x + this.lookAhead - viewW / 2;
    }
    // Scaling around the torso keeps the reference point steady as a wheel or panel changes zoom.
    const scale = viewH / previousH - 1;
    this.cam.x += (this.cam.x - w.x) * scale;
    this.cam.y += (this.cam.y - (w.y - HEIGHT / 2)) * scale;
    if (f) {
      lx = f.x - viewW / 2 + f.panelPx / zoom / 2;
      ly = f.y - viewH / 2;
    }
    const k = 1 - Math.exp(-(f ? 3.5 : 5) * dt);
    this.cam.x += (lx - this.cam.x) * k;
    this.cam.y += (ly - this.cam.y) * k;
    const maxX = this.W * T - viewW;
    const maxY = this.H * T - viewH;
    // Just in from the water, the level's edges take hold gradually, so Kestrel doesn't jump on screen.
    const hold = f?.centred ? 0 : 1 - this.settling / 0.7;
    this.settling = Math.max(0, this.settling - dt);
    this.cam.x += ((maxX < 0 ? maxX / 2 : Math.max(0, Math.min(maxX, this.cam.x))) - this.cam.x) * hold * hold;
    this.cam.y += ((maxY < 0 ? maxY / 2 : Math.max(0, Math.min(maxY, this.cam.y))) - this.cam.y) * hold * hold;
    // Phase 14: where the walker's head is on screen, for reward moments.
    this.heroPx = { x: (w.x - this.cam.x) * zoom, y: (w.y - HEIGHT - this.cam.y) * zoom };
    for (const c of [this.baseExterior, this.litCam, this.emissiveCam, this.glowCam]) {
      c.scale.set(zoom);
      c.position.set(-this.cam.x * zoom, -this.cam.y * zoom);
    }
    this.wreck.update(dt);
    this.facilityOcean?.update(this.time, { x0: this.cam.x, y0: this.cam.y, x1: this.cam.x + viewW, y1: this.cam.y + viewH });
    // Steam, the bilge's surface, the grapple line and its target.
    const d = this.dynamic.clear();
    const de = this.dynEmissive.clear();
    for (const v of this.vents) {
      const c = (this.time + v.phase) % VENT_CYCLE;
      if (c < VENT_BURST) {
        const f = 1 - c / VENT_BURST;
        for (let i = 0; i < 9; i++) {
          const yy = v.y - ((i / 9 + c * 2) % 1) * 3 * T;
          d.circle(v.x + Math.sin(i * 3 + this.time * 6) * 8, yy, 10 + (v.y - yy) * 0.12).fill({ color: 0xc8d0d0, alpha: 0.25 * f });
        }
      } else if (c > VENT_CYCLE - 0.6) d.circle(v.x, v.y - 6, 6).fill({ color: 0xc8d0d0, alpha: 0.2 });
    }
    const o = this.overlay.clear();
    if (this.grappleTarget >= 0 && !this.grapple) {
      const a = this.anchors[this.grappleTarget];
      const r = 22 + Math.sin(this.time * 6) * 3;
      o.circle(a.x, a.y, r).stroke({ color: 0xffc860, width: 2, alpha: 0.9 });
    }
    this.front.clear();
    if (this.grappleHarpoonSpr) this.grappleHarpoonSpr.visible = false;
    if (this.sanctumLiftSpr) this.sanctumLiftSpr.visible = false;
    if (this.grapple) this.drawGrapple(this.grapple);
    if (this.sanctum) this.animateSanctum(d, de);
    else if (this.livingBases && !this.hooks && this.power) this.animateWreckInstruments(de, viewW, viewH);
    if (this.opts.animate) this.opts.animate(d, de, this.time);
    const dg = this.dynGlow.clear();
    // Underwater-style golden pickup sparkles & warm shimmer motes on all untaken interior finds (including Corvina's logbook!).
    if (!this.opts.plainFinds && !this.hooks) {
      for (const s of this.spots) {
        if (!isFind(s.ch) || this.state.taken.includes(s.ch)) continue;
        const fx = s.x;
        const fy = s.y - 24;
        const ph = s.x * 0.037 + s.y * 0.019;
        const pulse = 0.55 + 0.45 * Math.sin(this.time * 4.4 + ph);
        const glint = Math.pow(0.5 + 0.5 * Math.sin(this.time * 3.1 + ph * 1.7), 3);
        const isLog = s.ch === '3' || s.ch === '7';
        const r = (isLog ? 9 : 6.5) * (0.65 + glint * 0.65);
        dg.circle(fx, fy + 2, isLog ? 32 : 24).fill({ color: 0xffd268, alpha: (isLog ? 0.34 : 0.24) * pulse });
        // Crisp 4-point golden star glint.
        de.moveTo(fx - r, fy).lineTo(fx + r, fy).moveTo(fx, fy - r).lineTo(fx, fy + r)
          .stroke({ color: 0xfff0b2, width: 1.6, alpha: 0.45 + glint * 0.55, cap: 'round' });
        de.circle(fx, fy, 2.2 + glint * 1.4).fill({ color: 0xffffff, alpha: 0.65 + glint * 0.35 });
        // Rising drifting golden sparkle motes like underwater pickups.
        for (let k = 0; k < (isLog ? 3 : 2); k++) {
          const t = ((this.time * 0.65 + ph + k * 0.37) % 1);
          const mx = fx + Math.sin(t * 6.2 + k * 2.4 + ph) * (10 + k * 4);
          const my = fy + 6 - t * 28;
          const ma = Math.sin(t * Math.PI) * 0.85;
          de.circle(mx, my, 1.3 + (k % 2) * 0.6).fill({ color: 0xffe698, alpha: ma });
        }
      }
    }
    if (this.opts.combat) this.opts.combat.draw(d, this.front, de, dg, this.time);
    if (this.hooks) {
      de.clear();
      // Pass `d` for both lit and indicator overlays so moving base gauges/lights stay behind Kestrel.
      this.hooks.animate(d, d, this.time, { x0: this.cam.x, y0: this.cam.y, x1: this.cam.x + viewW, y1: this.cam.y + viewH });
      this.hooks.tick?.(dt, this.time, this.cam.x, this.cam.x + viewW);
      this.hooks.render3d?.(this.cam.x + viewW / 2, this.cam.y + viewH / 2, zoom, viewW * zoom, viewH * zoom);
    }
    this.drawLift(d, de, this.front);
    // Wet wreck footstep droplets kicking up behind Kestrel's boots inside Fulmar & Corvina.
    if (!this.hooks && !this.sanctum) {
      this.splashClock = Math.max(0, this.splashClock - dt);
      if (w.onGround && Math.abs(w.vx) > 95 && this.splashClock <= 0 && this.splashes.length < 24) {
        this.splashClock = this.sprinting ? 0.09 : 0.16;
        const dir = Math.sign(w.vx);
        const count = this.sprinting ? 3 : 2;
        for (let k = 0; k < count; k++) {
          this.splashes.push({
            x: w.x - dir * (4 + Math.random() * 6),
            y: w.y - 2,
            vx: -dir * (35 + Math.random() * 55) + (Math.random() - 0.5) * 18,
            vy: -(48 + Math.random() * 52),
            life: 1,
          });
        }
      }
      for (let i = this.splashes.length - 1; i >= 0; i--) {
        const sp = this.splashes[i];
        sp.life -= dt * 2.8;
        if (sp.life <= 0) {
          this.splashes.splice(i, 1);
          continue;
        }
        sp.vy += 320 * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        d.circle(sp.x, sp.y, 1.45).fill({ color: 0xbad6d2, alpha: sp.life * 0.65 });
      }
    }
    // Lights: lamps (with power), the emergency lamps, and the helmet lamp's beam.
    // The beam starts at the shoulder lamp (the same lamp as the diver's).
    w.lampOn = this.lampOn;
    const lamp = w.lampPoint();
    this.headLamp.x = lamp.x;
    this.headLamp.y = lamp.y;
    this.headLamp.dirX = w.face * 0.97;
    this.headLamp.dirY = 0.24;
    const lampGain = this.focus?.lampGain ?? this.hooks?.walkLampGain?.(w.x, w.y) ?? 1;
    this.lampGain += (lampGain - this.lampGain) * (1 - Math.exp(-dt * 8));
    this.headLamp.intensity = this.lampOn ? 1.6 * this.lampGain : 0;
    if (this.hooks)
      for (const l of this.lamps) {
        const on = this.hooks.powered(l.zone);
        l.core.visible = l.halo.visible = on;
        l.light.intensity = on ? 1.05 : 0;
      }
    // Cull by the visible footprint; a lamp stays lit across room boundaries.
    const cx = this.cam.x + viewW / 2;
    const cy = this.cam.y + viewH / 2;
    const pool = [this.carLight, ...this.lamps.map((l) => l.light), ...(this.hooks ? this.hooks.lights() : this.power ? [] : this.emergency), ...(this.opts.lights ? this.opts.lights() : []), ...(this.opts.combat ? this.opts.combat.lights() : [])].filter(
      (l) => l.intensity > 0 && Math.abs(l.x - cx) < viewW / 2 + l.radius && Math.abs(l.y - cy) < viewH / 2 + l.radius,
    );

    // G2: only the helmet lamp casts dynamic wall shadows so room lamps never
    // snap wall-occlusion on and off when Kestrel runs past doorways.
    this.headLamp.shadow = true;
    for (const l of pool) l.shadow = false;
    const budget = MAX_LIGHTS - 1;
    let lights: Light[];
    if (this.hooks) {
      // At wide zoom, fade only the outermost lights as they approach the
      // shader limit. Distance reaches 1 exactly at the view culling boundary.
      const ranked = pool.map(l => ({ l, distance: Math.max(
        Math.abs(l.x - cx) / (viewW / 2 + l.radius),
        Math.abs(l.y - cy) / (viewH / 2 + l.radius),
      ) })).sort((a, b) => a.distance - b.distance);
      const edge = ranked[budget]?.distance ?? 1;
      lights = [this.headLamp];
      for (let i = 0; i < Math.min(budget, ranked.length); i++) {
        const { l, distance } = ranked[i];
        const t = Math.min(1, (edge - distance) / 0.12);
        lights.push(t === 1 ? l : { ...l, intensity: l.intensity * t * t * (3 - 2 * t) });
      }
    } else {
      pool.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
      lights = [this.headLamp, ...pool.slice(0, budget)];
    }
    const zoomLift = this.hooks ? Math.min(1, Math.max(0, (this.viewNow / this.viewH - 1.15) / 1.4)) * 0.18 : 0;
    this.lighting.update({
      time: this.time,
      camX: this.cam.x,
      camY: this.cam.y,
      viewW,
      viewH,
      cssW: this.cssW,
      cssH: this.cssH,
      ambient: this.opts.ambient && !this.hooks ? this.opts.ambient : this.hooks ? [0.3 + zoomLift, 0.32 + zoomLift, 0.34 + zoomLift] : this.sanctum ? [0.26, 0.25, 0.38] : this.power ? [0.5, 0.48, 0.46] : [0.27, 0.29, 0.33],
      lights,
      shadowLights: this.look.shadowLights,
      shadowSteps: this.look.shadowSteps,
      relief: this.look.relief,
      fidelity: this.look.fidelity,
    });
    perf.lights = lights.length;
    perf.pass('lit', () => this.renderer.render({ container: this.litRoot, target: this.sceneRT, clear: true, clearColor: [0, 0, 0, 0] }));
    perf.pass('glow', () => this.renderer.render({ container: this.glowCam, target: this.glowRT, clear: true, clearColor: [0, 0, 0, 0] }));
  }

  private animateWreckInstruments(g: Graphics, viewW: number, viewH: number): void {
    const fulmar = this.opts.style === 'fulmar';
    const y = fulmar ? 3 * T + 24 : 6.5 * T - 24;
    if (y < this.cam.y - 32 || y > this.cam.y + viewH + 32) return;
    const stations = fulmar ? [74, 78, 82, 86, 90] : [53, 69, 83];
    for (const station of stations) {
      const x = station * T;
      if (x < this.cam.x - 128 || x > this.cam.x + viewW + 32) continue;
      const start = x + (fulmar ? 26 : 21);
      const hue = fulmar ? 0xedbd73 : 0xa8bfad;
      g.moveTo(start, y + 3);
      for (let k = 1; k <= 9; k++) {
        const wave = Math.sin(station + k * 0.91 + this.time * 2.4) * Math.sin(k / 9 * Math.PI);
        g.lineTo(start + k * 4, y + 3 + wave * 4);
      }
      g.stroke({ color: hue, width: 1.35, alpha: 0.59 });
    }
  }

  /** For tests and the sound: where the walker is. */
  /** Phase 13 (control helper): hanging on the grapple line. */
  get swinging(): boolean {
    return !!this.grapple && this.grapple.phase === 'swing';
  }
  /** Phase 13 (control helper): a ladder at the walker's feet or body. */
  get nearLadder(): boolean {
    const w = this.walker;
    const tx = Math.floor(w.x / T);
    return this.ladder(tx, Math.floor((w.y - 10) / T)) || this.ladder(tx, Math.floor((w.y - 50) / T)) || this.ladder(tx, Math.floor((w.y + 10) / T));
  }
  get pos(): { x: number; y: number; onGround: boolean; climbing: boolean } {
    return { x: this.walker.x, y: this.walker.y, onGround: this.walker.onGround, climbing: this.climbing };
  }
}
