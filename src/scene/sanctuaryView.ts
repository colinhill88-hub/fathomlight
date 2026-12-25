import { GlassSpray } from './glassSpray';
import '../ui/tank.css';
import { loadAquascape } from '../art/tankArt';
import { GlassFilm } from './glassFilm';
import { GlassCrawler } from '../world/helperBots';
import { helpersOf } from '../game/helpers';
import { PETREL_STAGES } from '../game/petrel';
import { trustHint } from '../game/trustgear';
import { SPECIES_GLOW } from '../game/choirSong';
import { divesWith } from '../game/companions';
import { farewell, preview } from '../game/sea';
import { COURT_FED, courtHold, courtship, matesFor, stopCourting, wantOf, type Want } from '../game/mates';
import { snapImg } from '../ui/creatureSnap';
import { HUM_STEP, HUM_STEPS, humBar, hummers, humPhrase, type HumNote } from '../game/hum';
import { Container, FillGradient, Graphics, Sprite, type Texture } from 'pixi.js';
import { Critter } from '../actors/critters';
import { Creature3D } from '../actors/creature3d';
import { releaseWildlifeSheets } from '../actors/wildlife3dPool';
import type { WorldArt } from '../art/worldArt';
import { getPropArt } from '../art/propArt';
import type { BaseLayout } from '../game/base';
import {
  isHappy,
  isSleepy,
  breedPairInTank,
  chosenPair,
  comfortTarget,
  contentment,
  creatureName,
  creaturesIn,
  cleanTank,
  careExplain,
  dropFood,
  type FoodKind,
  type TreatResult,
  glassDirt,
  handFeedWait,
  HAPPY_AT,
  KNOWS_KESTREL,
  playWait,
  playWith,
  sparkleTank,
  treatRecipients,
  vigour,
  gatherAllIntoSanctuary,
  fitNote,
  moveCreature,
  formatTankRoom,
  tankCapacity,
  handFeed,
  PLANTS,
  PLANT_ORDER,
  SPECIES,
  tankDataFor,
  tankHarmony,
  tankHasPlant,
  warmEggInTank,
  fineShare,
  growSeconds,
  makeRate,
} from '../game/creatures';
import { pendingPlant, plantInSanctuary } from '../game/firstrescue';
import type { CreatureData, MaterialId, PlantId, SaveData } from '../game/state';
import { MATERIALS } from '../game/state';
import { COLOURS, PATTERNS, traitsOf } from '../game/traits';
import { happyRing } from '../ui/happyRing';
import { icon } from '../ui/icons';
import { destroyTree } from './destroyTree';
import { isRidingOut } from '../game/riders';

/**
 * Mobile tank zoom (Colin, Nov 26, 2026): on touch screens the tank scene is laid
 * out as if on a desktop monitor about this many CSS pixels tall, then scaled down
 * to fit, so a phone sees the same roomy tank as a PC. The HTML HUD is not scaled.
 */
const TANK_VIRTUAL_H = 1080;
/** Cap on the virtual width, so very wide phones don't shrink the creatures further. */
const TANK_VIRTUAL_MAX_W = 2560;

/** How much to shrink the tank scene for this screen (1 = no zoom; desktops always 1). */
export function tankZoom(cssW: number, cssH: number, touch: boolean): number {
  if (!touch) return 1;
  return Math.min(1, Math.max(cssH / TANK_VIRTUAL_H, cssW / TANK_VIRTUAL_MAX_W));
}

/**
 * Grand Sanctuary Tank (Colin, Nov 25, 2026):
 * Continuous painted habitat with live creature rigs, hand-feeding, touch and
 * and clickable sparkling material drops.
 */

export interface SanctuaryHooks {
  onSave(): void;
  /** A message; `merge` folds messages of one group that arrive together into one line (hud.toast). */
  onToast(msg: string, merge?: { group: string; item: string; summary: (items: string[]) => string }): void;
  onJet(on: boolean, impact?: number): void;
  onNote(kind: 'answer' | 'wash' | 'greet' | 'trust' | 'shine' | 'lagoon' | 'canopy', root?: number): void;
  onSound(kind: 'feed' | 'pickup' | 'bubble' | 'ui'): void;
  /** P28b: one note of a resident's hum, panned to where it swims (-1..1). */
  onHum(note: HumNote, pan: number): void;
  onOpenClassic(tankId: number): void;
  /** The jar, from the tank's own toolbar (Colin, Dec 2, 2026). What the jar holds ("Vesper, glowfin"), or null. */
  jarLabel(): string | null;
  /** Carry this creature in the jar. Null when done, or why not. */
  toJar(c: CreatureData): string | null;
  /** Let this creature go home, for good. */
  goHome(c: CreatureData): void;
  /** Put the jar's creature into this tank. */
  fromJar(tankId: number): void;
  /** P52: out to Build, with the generator this tank needs in hand. */
  fixPower(tankId: number): void;
  /** The catch's one like or dislike, and whether this tank suits it. */
  jarFit(tankId: number): { text: string; good: boolean } | null;
  onClose(): void;
}

type SwimmerBehavior = 'shelter' | 'open' | 'curious' | 'feeding' | 'play' | 'roaming' | 'foraging' | 'gasping';
/** P10: below this a need shows in how a creature swims (hungry: foraging the sand; dirty water: gulping at the surface). */
const NEED_SHOWS_BELOW = 0.45;

interface SwimFish {
  data: CreatureData;
  critter: Critter;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  retarget: number;
  z: number;
  phase: number;
  notice: number;
  feeding: number;
  behavior: SwimmerBehavior;
  restTimer: number;
  greetCooldown: number;
  /** P28b: 1 as it hums a note, fading. */
  hum: number;
  stuckTime: number;
  lastCheckX: number;
  lastCheckY: number;
}

type TreatKind = FoodKind;

interface FoodFlake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  wob: number;
  kind: TreatKind;
  /** P10: a treat morsel meant for one creature (its effect was applied when it was paid for). */
  for?: number;
  res?: TreatResult;
  hand?: { knowsNow: boolean; age: number };
}

const PLAY_TIME = 0.9;
/** P28c: a press this long near a creature becomes a touch (ms)... */
const HOLD_MS = 300;
/** ...but one let go this soon was a slow tap, not a touch (ms). It is well short of PLAY_TIME. */
const TAP_MS = 500;
/** A finger hides what is under it, so Kestrel's light floats this far clear of it and creatures come to that (screen px). */
const CLEAR_OF_THUMB = 92;
/** A press that slides further than this is no tap (screen px). */
const TAP_SLIDE = 14;
/** How many residents the Reef Shelter cove holds at once before others wait outside. */
const SHELTER_ROOM = 6;

/** Trust as four hearts, filled as far as it goes. */
function hearts(bond: number): string {
  const pct = Math.round(Math.min(1, bond) * 100);
  return `<span class="tk-hearts" role="img" aria-label="Trust ${pct}%" title="Trust ${pct}%">♥♥♥♥<i style="width:${pct}%">♥♥♥♥</i></span>`;
}

/** Three small z's, rising from a sleeper. */
function drawSleep(g: Graphics, x: number, y: number, unit: number, t: number): void {
  for (let i = 0; i < 3; i++) {
    const k = (t * 0.2 + i / 3) % 1;
    const r = (1.8 + 2.6 * k) * unit;
    const cx = x + (12 * k + Math.sin(k * 6) * 2) * unit;
    const cy = y - 36 * k * unit;
    const z = () => g.moveTo(cx - r, cy - r).lineTo(cx + r, cy - r).lineTo(cx - r, cy + r).lineTo(cx + r, cy + r);
    const alpha = Math.sin(k * Math.PI);
    z().stroke({ color: 0x0c1c20, width: 3.2 * unit, alpha: 0.5 * alpha, cap: 'round', join: 'round' });
    z().stroke({ color: 0xffeec8, width: 1.4 * unit, alpha: 0.95 * alpha, cap: 'round', join: 'round' });
  }
}

/** A heart in the water over a creature, filled to `level` with its trust. */
function drawHeart(g: Graphics, x: number, y: number, r: number, level: number, alpha: number): void {
  const all: [number, number][] = [];
  for (let i = 0; i < 28; i++) {
    const t = (i / 28) * Math.PI * 2;
    all.push([16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]);
  }
  const put = (pts: [number, number][]) => pts.flatMap(([px, py]) => [x + (px * r) / 16, y + (py * r) / 16]);
  g.poly(put(all)).fill({ color: 0x0c1c20, alpha: 0.55 * alpha });
  const top = 17 - 29 * Math.max(0, Math.min(1, level));
  const full: [number, number][] = [];
  all.forEach((a, i) => {
    const b = all[(i + 1) % all.length];
    if (a[1] >= top) full.push(a);
    if (a[1] >= top !== b[1] >= top) full.push([a[0] + ((b[0] - a[0]) * (top - a[1])) / (b[1] - a[1]), top]);
  });
  if (full.length > 2) g.poly(put(full)).fill({ color: 0xff9db8, alpha });
  g.poly(put(all)).stroke({ color: 0xffdfe6, width: Math.max(1.2, r * 0.14), alpha: 0.9 * alpha });
}

interface SparklePop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: number;
  size: number;
}

interface TankDrop {
  mat: MaterialId;
  x: number;
  y: number;
  phase: number;
  spr: Container;
}


type ToolMode = 'play' | 'scrub' | 'flora' | 'jar';

interface CourtshipDance {
  idA: number;
  idB: number;
  cx: number;
  cy: number;
  t: number;
  dur: number;
}

export class SanctuaryView {
  readonly view = new Container();
  private readonly worldContainer = new Container();
  private nursery?: Texture;
  private readonly bgLayer = new Container();
  private readonly midDepthLayer = new Container();
  private readonly rayLayer = new Graphics();
  private readonly floraBack = new Container();
  private readonly seabed = new Container();
  private readonly dropLayer = new Container();
  private readonly fishLayer = new Container();
  private readonly fishEmissive = new Container();
  private readonly fishGlow = new Container();
  private readonly fgDepthLayer = new Container();
  private bgGrad: FillGradient | null = null;
  private readonly fxLayer = new Graphics();
  private readonly vignetteLayer = new Graphics();

  private readonly hudEl: HTMLDivElement;
  private readonly topStatsEl: HTMLDivElement;
  private readonly inspectorEl: HTMLDivElement;
  private readonly trayEl: HTMLDivElement;
  private readonly scrubBarEl: HTMLDivElement;

  /** P28b: the tank's song. The step it is on (negative while it waits to start), and this bar's notes. */
  private humAt = 0;
  private humStep = -1;
  private humNotes: (HumNote & { id: number })[] = [];

  private activeTankId: number | null = null;
  private save: SaveData | null = null;
  private layout: BaseLayout | null = null;
  private cssW = 1280;
  private cssH = 720;
  /** Screen pixels per tank pixel (below 1 on touch screens; see TANK_VIRTUAL_H). */
  private zoom = 1;
  private isTouch = false;
  /** Adaptive Sanctuary camera zoom & focus inside the virtual tank coordinate space. */
  private camScale = 1;
  private camX = 640;
  private camY = 360;
  private camTargetScale = 1;
  private camTargetX = 640;
  private camTargetY = 360;

  private inspClock = 0;
  /** P52: what a courting pair waits for, over the dock, and the creature it is about. */
  private readonly waitEl: HTMLDivElement;
  private waitClock = 0;
  private waitFor: number | null = null;
  private bigger = 1;
  /** The creature whose card asks "Let it go home?". */
  private homeAsk: number | null = null;
  private screenW = 0;
  private screenH = 0;
  private time = 0;
  private zenMode = false;
  private tool: ToolMode = 'play';
  private treat: TreatKind = 'flakes';
  private selectedFishId: number | null = null;
  /** P28c: the creature a mate is being chosen for, from its card. */
  private mateFor: number | null = null;
  /** The one press being followed. `on` is the creature under it when it landed; `at` is event time, `seen` page time. */
  private press: { id: number; x: number; y: number; cx: number; cy: number; at: number; seen: number; still: boolean; hold: boolean; mouse: boolean; on?: number } | null = null;
  /** No tray refresh before this time, so a chip is never rebuilt under a finger. */
  private trayHold = 0;
  private courtship: CourtshipDance | null = null;
  private pointer = { x: -999, y: -999, px: -999, py: -999, active: false, down: false };

  private swimmers: SwimFish[] = [];
  private foods: FoodFlake[] = [];
  /** P10: the last water tap's outcome, for automated checks. */
  private lastDrop: { ok: boolean; kind?: FoodKind; reason?: string } | null = null;
  private pops: SparklePop[] = [];
  /** A still touch invites a greeting. */
  private touchPoint = { x: 0, y: 0, speed: 0, on: false };
  private chase = new Map<number, number>();
  private initialFilm = 0;
  private readonly spray = new GlassSpray();
  private washPointer?: number;
  private lastLift = -1;
  private washVisit?: { x: number; y: number; until: number; id: number };
  private washPending = false;
  private paintingRequest = 0;
  private touchId?: number;
  private hintTimer = 0;
  /** The Feed tool's four foods are out. The other tools always show theirs. */
  private trayOpen = false;
  /** What would raise the tank's score, under its stars. */
  private tipOpen = false;
  /** The card shows everything it knows, not only what matters now. */
  private more = false;
  /** A heart over a creature that has just grown to trust Kestrel more, filling from the old trust to the new. */
  private heart: { id: number; from: number; to: number; t: number } | null = null;
  private film?: GlassFilm;
  /** The won-over rust ticks, scrubbing the glass. */
  private readonly crawlers = new Map<number, GlassCrawler>();
  private readonly crawlLayer = new Container();
  private shineSweep = 0;
  private scrubCelebrated = false;
  private parX = 0;
  private parY = 0;
  private drops: TankDrop[] = [];
  private seabedBuiltW = 0;
  private seabedBuiltH = 0;
  // Keep stage and tank by value: both can change on the same creature object.
  private population: { data: CreatureData; stage: CreatureData['stage']; tank: CreatureData['tank'] }[] = [];
  private output: Partial<Record<MaterialId, number>> = {};
  private nonEggs: SwimFish[] = [];

  constructor(
    _worldArt: WorldArt | undefined,
    private readonly hooks: SanctuaryHooks,
    _terrain: { sand?: Texture; rock?: Texture },
  ) {
    this.view.visible = false;
    // 'screen' blend saturates softly instead of clipping to harsh white-out flashes when 35+ glowing creatures overlap!
    this.fishGlow.blendMode = 'screen';
    this.fishGlow.alpha = 0.45;
    this.worldContainer.addChild(
      this.bgLayer,
      this.midDepthLayer,
      this.rayLayer,
      this.floraBack,
      this.seabed,
      this.dropLayer,
      this.fishLayer,
      this.fishEmissive,
      this.fishGlow,
      this.fgDepthLayer,
      this.crawlLayer,
      this.fxLayer,
      this.spray.nozzle,
    );
    this.view.addChild(this.worldContainer, this.vignetteLayer);

    // Sleek brass-and-glass full-screen HUD overlay.
    this.hudEl = document.createElement('div');
    this.hudEl.id = 'sanctuary-hud';
    this.hudEl.hidden = true;
    this.hudEl.innerHTML = `
      <div class="tk-top">
        <button type="button" class="tk-stars" data-act="stars" data-role="stats"></button>
        <div class="tk-corner">
          <button type="button" class="tk-round" data-act="gather" title="Bring every creature here" hidden></button>
          <button type="button" class="tk-round" data-act="zen" title="Just watch (H)" aria-label="Just watch">${icon('zen')}</button>
          <button type="button" class="tk-round" data-act="classic" title="Everyone here, and their care" aria-label="Habitat Console">${icon('console')}</button>
          <button type="button" class="tk-round" data-act="close" title="Leave (Esc)" aria-label="Exit">${icon('close')}</button>
        </div>
      </div>
      <div class="tk-meter" data-role="scrub-bar" hidden><i></i></div>
      <div class="tk-card" data-role="inspector" hidden></div>
      <div class="tk-foot">
        <div class="tk-want" data-role="wait" hidden></div>
        <div class="tk-hint" data-role="hint"></div>
        <div class="tk-tray" data-role="tray" hidden></div>
        <div class="tk-dock">
          <button type="button" class="tk-tool" data-tool="play" aria-label="Feed">${icon('flakes')}<span>Feed</span></button>
          <button type="button" class="tk-tool" data-tool="scrub" aria-label="Wash the glass">${icon('scrub')}<span>Wash</span></button>
          <button type="button" class="tk-tool" data-tool="flora" aria-label="Plants">${icon('flora')}<span>Plants</span></button>
          <button type="button" class="tk-tool" data-tool="jar" aria-label="Jar and reserve">${icon('jar')}<span>Jar</span></button>
          <button type="button" class="tk-tool" data-act="scape">${icon('scape')}</button>
        </div>
      </div>
    `;
    document.body.appendChild(this.hudEl);
    this.waitEl = this.hudEl.querySelector<HTMLDivElement>('[data-role="wait"]')!;
    this.topStatsEl = this.hudEl.querySelector<HTMLDivElement>('[data-role="stats"]')!;
    this.inspectorEl = this.hudEl.querySelector<HTMLDivElement>('[data-role="inspector"]')!;
    this.trayEl = this.hudEl.querySelector<HTMLDivElement>('[data-role="tray"]')!;
    this.scrubBarEl = this.hudEl.querySelector<HTMLDivElement>('[data-role="scrub-bar"]')!;

    this.bindEvents();
  }

  get active(): boolean {
    return this.activeTankId !== null;
  }

  get tankId(): number | null {
    return this.activeTankId;
  }

  private showHabitat(): void {
    if (!this.save || this.activeTankId === null) return;
    const canopy = tankDataFor(this.save, this.activeTankId).aquascape === 'canopy';
    const name = canopy ? 'Kelp Canopy' : 'Sunlit Lagoon';
    const scape = this.hudEl.querySelector<HTMLElement>('[data-act="scape"]')!;
    scape.title = `Scenery: ${name}`;
    scape.setAttribute('aria-label', scape.title);
    const request = ++this.paintingRequest;
    void loadAquascape(canopy ? 'canopy' : 'lagoon').then(art => {
      if (request !== this.paintingRequest) return;
      this.nursery = art;
      this.seabedBuiltW = 0;
    }).catch(err => console.warn('Habitat unavailable', err));
  }

  // One familiar resident can welcome Kestrel. This is a visit, not a care action:
  // no bond, cooldown, Petrel credit or save mutation.
  private welcome?: { id: number; x: number; y: number; until: number; answered: boolean };
  private lastWelcomeAt = -Infinity;
  private touchAnswered = false;
  private hoverUntil = 0;

  private beginWelcome(): void {
    this.welcome = undefined;
    if (!this.save || this.activeTankId === null || this.tool !== 'play' ||
        performance.now() - this.lastWelcomeAt < 15000 ||
        tankDataFor(this.save, this.activeTankId).water < NEED_SHOWS_BELOW) return;
    let friend: SwimFish | undefined;
    let best = -Infinity;
    for (const s of this.swimmers) {
      const c = s.data;
      if (c.stage === 'egg' || (c.bond ?? 0) < KNOWS_KESTREL || isSleepy(this.save, c) || c.fed < NEED_SHOWS_BELOW) continue;
      const score = (c.bond ?? 0) - Math.abs(s.x - this.camX) / this.cssW;
      if (score > best) { friend = s; best = score; }
    }
    if (!friend) return;
    // Approach from its own swimming lane. A snail stays on the sand.
    const floor = this.homeZone(friend.data.species).floor;
    const run = floor ? 50 : friend.data.species === 'puffcap' ? 68 : 105;
    const x = friend.x + (friend.x < this.camX ? run : -run);
    const y = floor ? this.floorY(x) - 12 : Math.max(this.ceiling() + 14,
      Math.min(this.floorY(x) - 32, friend.y + Math.max(-42, Math.min(42, this.camY - friend.y))));
    this.welcome = { id: friend.data.id, x, y, until: this.time + 5, answered: false };
  }

  private voice(c: CreatureData): number {
    const stage = PETREL_STAGES.findIndex(s => s.keys.some(k => k.species === c.species));
    // Keep the ship theme's roots, with a stable pitch for each individual.
    return ([329.63, 392, 440, 493.88, 587.33][stage] ?? 440) * [1, 1.125, 1.25][c.id % 3];
  }

  private greet(c: CreatureData, trusted: boolean): string {
    this.hooks.onNote(trusted ? 'trust' : 'greet', this.voice(c));
    return this.trustMessage(c);
  }

  private trustMessage(c: CreatureData): string {
    const index = PETREL_STAGES.findIndex(s => s.keys.some(k => k.species === c.species));
    return '♥ ' + creatureName(c) + ' knows Kestrel! ' + (index >= 0 ? 'Petrel insight · ' + PETREL_STAGES[index].name : '');
  }

  open(save: SaveData, layout: BaseLayout, tankId: number, cssW: number, cssH: number): void {
    this.save = save;
    this.layout = layout;
    this.activeTankId = tankId;
    this.applyZoom(cssW, cssH);
    cssW = this.cssW;
    cssH = this.cssH;
    this.tool = save.jar && !save.creatures.length && !save.tips.includes('care') ? 'jar' : 'play';
    this.zenMode = false;
    this.trayOpen = false;
    this.tipOpen = false;
    this.more = false;
    this.heart = null;
    this.hudEl.classList.remove('zen');
    this.selectedFishId = null;
    this.mateFor = null;
    this.courtship = null;
    this.foods = [];
    this.pops = [];
    this.chase.clear();
    this.touchPoint.on = false;
    this.humAt = -4;
    this.humStep = -1;
    this.humNotes = [];
    this.showHabitat();
    this.view.visible = true;
    // Discard only notifications queued before entering the tank.
    document.querySelectorAll('#toasts .toast').forEach(el => el.remove());
    this.hudEl.hidden = false;
    this.inspectorEl.hidden = true;
    this.trayEl.hidden = true;
    this.buildEnvironment(cssW, cssH);
    this.seedAlgae();
    this.syncToolbar();
    this.syncTankContents(true);
    this.updateCamera(0, true);
    this.pointer.active = false;
    this.hoverUntil = 0;
    this.beginWelcome();
    this.refreshHud();
  }

  close(): void {
    if (!this.active) return;
    this.endGesture();
    this.spray.reset();
    this.washVisit = undefined;
    this.film?.destroy();
    this.film = undefined;
    this.paintingRequest++;
    this.activeTankId = null;
    this.selectedFishId = null;
    this.view.visible = false;
    this.hudEl.hidden = true;
    this.clearDynamicNodes();
    this.bgGrad?.destroy();
    this.bgGrad = null;
    releaseWildlifeSheets(true);
    Creature3D.compactAtlas();
    this.hooks.onClose();
  }

  /** Works out the zoom for this screen and sets the tank's virtual size (this.cssW/H). */
  private applyZoom(screenW: number, screenH: number): void {
    const touch = document.body.classList.contains('touch') || !!window.matchMedia?.('(pointer: coarse)').matches;
    this.isTouch = touch;
    this.screenW = screenW;
    this.screenH = screenH;
    this.zoom = tankZoom(screenW, screenH, touch);
    this.view.scale.set(this.zoom);
    this.cssW = screenW / this.zoom;
    this.cssH = screenH / this.zoom;
  }

  /** Convert CSS client coordinates into virtual tank coordinates, accounting for adaptive camera zoom/pan. */
  private screenToTank(clientX: number, clientY: number): { x: number; y: number } {
    const scale = Math.max(1e-4, this.zoom * this.camScale);
    return {
      x: this.camX + (clientX - this.screenW * 0.5) / scale,
      y: this.camY + (clientY - this.screenH * 0.5) / scale,
    };
  }

  /** Convert virtual tank coordinates into CSS screen coordinates. */
  private tankToScreen(x: number, y: number): { x: number; y: number } {
    const scale = this.zoom * this.camScale;
    return {
      x: this.screenW * 0.5 + (x - this.camX) * scale,
      y: this.screenH * 0.5 + (y - this.camY) * scale,
    };
  }

  /** A tap or brush radius given in screen pixels, in tank pixels (keeps fingers' reach the same at every zoom level). */
  private reach(screenPx: number): number {
    return screenPx / Math.max(1e-4, this.zoom * this.camScale);
  }

  /** Reef Shelter cove bounds in virtual tank pixels (Sunlit Reef left rock arch). */
  private shelterBounds(): { x0: number; x1: number; y0: number; y1: number; cx: number; cy: number } {
    const x0 = this.cssW * 0.055;
    const x1 = this.cssW * 0.175;
    const cx = (x0 + x1) * 0.5;
    const y0 = Math.max(this.cssH * 0.50, this.ceiling());
    const y1 = Math.max(y0 + 48, this.floorY(cx) - 20);
    return { x0, x1, y0, y1, cx, cy: (y0 + y1) * 0.52 };
  }

  /** Sunlit Open Swimming Area bounds in virtual tank pixels (clear lane beside the shelter). */
  private openBounds(): { x0: number; x1: number; y0: number; y1: number; cx: number; cy: number } {
    const x0 = this.cssW * 0.19;
    const x1 = this.cssW * 0.56;
    const y0 = Math.max(this.cssH * 0.18, this.ceiling());
    const y1 = Math.max(this.cssH * 0.54, y0 + this.cssH * 0.1);
    return { x0, x1, y0, y1, cx: (x0 + x1) * 0.5, cy: (y0 + y1) * 0.5 };
  }

  /** The framed part of the tank, in tank pixels: the reef floor near the foot of the screen. */
  private frameBox(): { scale: number; x: number; y: number; w: number; h: number; top: number } {
    const w = this.cssW, h = this.cssH;
    return { scale: 1, x: w / 2, y: h / 2, w, h, top: 0 };
  }

  /** The highest a swimmer goes, so that residents stay in the framed view. */
  private ceiling(): number {
    return 66;
  }

  /** Fit the entire habitat. */
  private updateCamera(dt: number, snap = false): void {
    const w = this.cssW;
    const h = this.cssH;
    const f = this.frameBox();
    this.camTargetScale = f.scale;
    this.camTargetX = f.x;
    this.camTargetY = f.y;

    if (snap || dt <= 0) {
      this.camScale = this.camTargetScale;
      this.camX = this.camTargetX;
      this.camY = this.camTargetY;
    } else {
      const ks = 1 - Math.exp(-dt * 2.4);
      const kp = 1 - Math.exp(-dt * 1.9);
      this.camScale += (this.camTargetScale - this.camScale) * ks;
      this.camX += (this.camTargetX - this.camX) * kp;
      this.camY += (this.camTargetY - this.camY) * kp;
      // Keep current center strictly clamped at current scale so no void edges ever show.
      const curHalfW = (w * 0.5) / this.camScale;
      const curHalfH = (h * 0.5) / this.camScale;
      this.camX = Math.max(curHalfW, Math.min(w - curHalfW, this.camX));
      this.camY = Math.max(curHalfH, Math.min(h - curHalfH, this.camY));
    }

    this.worldContainer.scale.set(this.camScale);
    this.worldContainer.position.set(w * 0.5 - this.camX * this.camScale, h * 0.5 - this.camY * this.camScale);
  }

  /** The closest creature to (x, y) within r tank pixels that passes the filter. */
  private nearestSwimmer(x: number, y: number, r: number, ok: (s: SwimFish) => boolean): SwimFish | null {
    let best: SwimFish | null = null;
    let bestD = r;
    for (const sw of this.swimmers) {
      if (!ok(sw)) continue;
      const d = Math.hypot(sw.x - x, sw.y - y);
      if (d < bestD) {
        bestD = d;
        best = sw;
      }
    }
    return best;
  }

  private clearDynamicNodes(): void {
    // Critter.destroy also frees its 3D model's atlas cell, which would otherwise keep it alive (P10i.1).
    for (const f of this.swimmers) f.critter.destroy();
    this.swimmers = [];
    for (const dr of this.drops) destroyTree(dr.spr);
    this.drops = [];
    this.population = [];
    this.output = {};
    this.nonEggs = [];
  }

  /** Sculpted organic seabed height at screen X (left sunlit reef, center sandy clearing, right warm vent terrace). */
  private floorY(x: number): number {
    const u = x / Math.max(1, this.cssW);
    // On the open sand, above the tool tray: a crab or snail must be easy to tap (P26b).
    const base = this.cssH * 0.755;
    const leftReef = -Math.exp(-Math.pow((u - 0.14) / 0.16, 2)) * this.cssH * 0.08;
    const rightVent = -Math.exp(-Math.pow((u - 0.86) / 0.17, 2)) * this.cssH * 0.10;
    const wave = Math.sin(u * Math.PI * 5.2) * 10 + Math.sin(u * Math.PI * 11.4 + 1.2) * 4;
    return base + leftReef + rightVent + wave;
  }
  private buildEnvironment(w: number, h: number): void {
    this.seabedBuiltW = w;
    this.seabedBuiltH = h;
    this.bgLayer.removeChildren().forEach((c) => destroyTree(c));
    this.floraBack.removeChildren().forEach((c) => destroyTree(c));
    this.fgDepthLayer.removeChildren().forEach((c) => destroyTree(c));

    // 1. Deep painted ocean gradient behind the 4 biome watercolor plates (transitions sunlit teal -> deep trench -> pale sanctum).
    this.bgGrad?.destroy();
    const grad = new FillGradient(0, 0, w, h);
    this.bgGrad = grad;
    grad.addColorStop(0, 0x22686e);
    grad.addColorStop(0.45, 0x13424a);
    grad.addColorStop(0.78, 0x0b222c);
    grad.addColorStop(1, 0x0d2834);
    const bgRect = new Graphics().rect(-40, -20, w + 80, h + 40).fill(grad);
    this.bgLayer.addChild(bgRect);

    for (const old of this.midDepthLayer.removeChildren()) old.destroy();
    if (this.nursery) {
      const lagoon = new Sprite(this.nursery);
      lagoon.position.set(-16, -8);
      lagoon.width = w + 32;
      lagoon.height = h + 16;
      this.bgLayer.addChild(lagoon);
    }

    // 5. Subtle riveted brass-and-glass aquarium frame bezel around the viewport edges.
    const vg = this.vignetteLayer.clear();
    vg.rect(0, 0, w, 12).fill({ color: 0x081316, alpha: 0.78 });
    vg.rect(0, h - 12, w, 12).fill({ color: 0x081316, alpha: 0.78 });
    vg.rect(0, 0, 12, h).fill({ color: 0x081316, alpha: 0.78 });
    vg.rect(w - 12, 0, 12, h).fill({ color: 0x081316, alpha: 0.78 });
    vg.roundRect(10, 10, w - 20, h - 20, 12).stroke({ color: 0xece8df, width: 1, alpha: 0.14 });
  }
  private syncTankContents(force = false): void {
    if (!this.save || !this.layout || this.activeTankId === null) return;
    const td = tankDataFor(this.save, this.activeTankId);
    const all = this.save.creatures;
    let changed = all.length !== this.population.length;
    for (let i = 0; !changed && i < all.length; i++) {
      const c = all[i], prev = this.population[i];
      changed = prev.data !== c || prev.stage !== c.stage || prev.tank !== c.tank;
    }
    if (changed) {
      this.population = all.map(data => ({ data, stage: data.stage, tank: data.tank }));
      this.refreshHud();
    }
    // No per-frame population strings, resident lists or material entry arrays.
    if (!force && !changed && !this.outputChanged(td.out)) return;
    this.output = { ...td.out };
    // Whoever is out riding in KS-1 is still counted, but not on show.
    const list = creaturesIn(this.save, this.activeTankId).filter((c) => !isRidingOut(this.save!, c));
    // A few creatures are shown larger than a full tank of them, and all of them larger on a phone, where the whole tank is small.
    this.bigger = (this.isTouch ? 1.55 : 1) * (1 + 0.35 * Math.max(0, 1 - (list.length - 1) / 12));

    // 3. Sync full-detail animated Critter rigs.
    const existing = new Map(this.swimmers.map((s) => [s.data.id, s]));
    const nextSwimmers: SwimFish[] = [];
    for (const c of list) {
      const old = existing.get(c.id);
      if (old && old.critter.stage === c.stage) {
        old.data = c;
        nextSwimmers.push(old);
        existing.delete(c.id);
        continue;
      }
      const critter = new Critter(c.species, c.stage, c.id, traitsOf(c), true);
      const z = c.stage === 'egg' ? 0.12 : ((c.id * 0.6180339) % 1);
      critter.fog = z * 0.38;
      this.fishLayer.addChild(critter.view);
      this.fishEmissive.addChild(critter.emissive);
      this.fishGlow.addChild(critter.glow);

      const zone = this.homeZone(c.species);
      const spDef = SPECIES[c.species];
      const hasPref = tankHasPlant(td, spDef.plant);
      const sb = this.shelterBounds();
      const ob = this.openBounds();
      let x = this.cssW * (zone.x0 + Math.random() * (zone.x1 - zone.x0));
      let y = c.stage === 'egg' || zone.floor
        ? this.floorY(x) - 10
        : this.cssH * (zone.y0 + Math.random() * (zone.y1 - zone.y0));
      let behavior: SwimFish['behavior'] = 'roaming';
      if (c.stage !== 'egg' && !zone.floor && hasPref) {
        if (spDef.habitat === 'open') {
          x = ob.x0 + Math.random() * Math.max(30, ob.x1 - ob.x0);
          y = ob.y0 + Math.random() * Math.max(30, ob.y1 - ob.y0);
          behavior = 'open';
        } else if (nextSwimmers.filter((q) => q.behavior === 'shelter').length < SHELTER_ROOM) {
          x = sb.x0 + 18 + Math.random() * Math.max(24, sb.x1 - sb.x0 - 36);
          y = sb.y0 + 14 + Math.random() * Math.max(24, sb.y1 - sb.y0 - 24);
          behavior = 'shelter';
        }
      }
      nextSwimmers.push({
        data: c,
        critter,
        x,
        y,
        vx: (Math.random() < 0.5 ? -1 : 1) * (18 + Math.random() * 18),
        vy: 0,
        tx: x,
        ty: y,
        retarget: 1.5 + Math.random() * 3.5,
        z,
        phase: c.id * 1.93,
        notice: 0,
        feeding: 0,
        behavior,
        restTimer: 0,
        greetCooldown: 0,
        hum: 0,
        stuckTime: 0,
        lastCheckX: x,
        lastCheckY: y,
      });
    }
    // Stable depth-lane layering (back-to-front): interleave each creature's body + emissive
    // together inside fishLayer so foreground fish (like Puffcaps) cleanly occlude background
    // fish AND their glowing spots/lures with zero bleed-through or flashing!
    nextSwimmers.sort((a, b) => a.z - b.z);
    const crowdGlow = Math.max(0.30, Math.min(1, 14 / Math.max(1, nextSwimmers.length)));
    for (const sw of nextSwimmers) {
      this.fishLayer.addChild(sw.critter.view, sw.critter.emissive);
      this.fishGlow.addChild(sw.critter.glow);
      const laneAlpha = 0.86 + sw.z * 0.14;
      sw.critter.view.alpha = laneAlpha;
      sw.critter.emissive.alpha = laneAlpha;
      sw.critter.glow.alpha = crowdGlow * (0.55 + sw.z * 0.45);
    }
    for (const stale of existing.values()) stale.critter.destroy();
    this.swimmers = nextSwimmers;
    this.nonEggs = nextSwimmers.filter(s => s.data.stage !== 'egg');

    // 4. Sync clickable sparkling material drops from td.out!
    for (const dr of this.drops) destroyTree(dr.spr);
    this.drops = [];
    const pickups = getPropArt().pickups;
    let dIdx = 0;
    for (const [mat, qty] of Object.entries(td.out ?? {}) as [MaterialId, number][]) {
      const count = Math.min(4, Math.max(0, Math.floor(qty ?? 0)));
      for (let k = 0; k < count; k++) {
        const u = 0.14 + ((dIdx * 0.23 + 0.09) % 0.72);
        const dx = this.cssW * u;
        const dy = this.floorY(dx) - 24 - (dIdx % 3) * 14;
        const box = new Container();
        const halo = new Graphics().circle(0, 0, 22).fill({ color: 0xffd878, alpha: 0.34 })
          .circle(0, 0, 13).stroke({ color: 0xfff0b8, width: 1.8, alpha: 0.85 });
        box.addChild(halo);
        const tex: Texture | undefined = mat === 'plate' ? pickups.scrap : pickups[mat as keyof typeof pickups];
        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5);
          sp.scale.set(28 / Math.max(1, Math.max(tex.width, tex.height)));
          box.addChild(sp);
        } else {
          box.addChild(new Graphics().circle(0, 0, 8).fill({ color: 0xffe290 }));
        }
        box.position.set(dx, dy);
        this.dropLayer.addChild(box);
        this.drops.push({ mat, x: dx, y: dy, phase: dIdx * 1.3, spr: box });
        dIdx++;
      }
    }
  }

  private homeZone(sp: CreatureData['species']): { x0: number; x1: number; y0: number; y1: number; floor?: boolean } {
    const top = this.ceiling() / Math.max(1, this.cssH);
    const inFrame = (y0: number, y1: number) => {
      const lo = Math.max(y0, top);
      return { y0: lo, y1: Math.max(y1, lo + 0.08) };
    };
    const rangeX = (x0: number, x1: number) => ({ x0, x1 });
    switch (sp) {
      case 'puffcap': return { ...rangeX(0.18, 0.72), ...inFrame(0.16, 0.46) };
      case 'ray': return { ...rangeX(0.16, 0.78), ...inFrame(0.22, 0.60) };
      case 'glowfin': return { ...rangeX(0.055, 0.36), ...inFrame(0.36, 0.74) };
      case 'crab': return { ...rangeX(0.08, 0.54), y0: 0.78, y1: 0.86, floor: true };
      case 'shrimp': return { ...rangeX(0.08, 0.58), ...inFrame(0.44, 0.78) };
      case 'snail': return { ...rangeX(0.10, 0.80), y0: 0.78, y1: 0.86, floor: true };
      case 'eel': return { ...rangeX(0.08, 0.78), ...inFrame(0.52, 0.80) };
      case 'horse': return { ...rangeX(0.20, 0.94), ...inFrame(0.26, 0.68) };
    }
  }

  private outputChanged(out: Partial<Record<MaterialId, number>> | undefined): boolean {
    for (const k in out) if (out[k as MaterialId] !== this.output[k as MaterialId]) return true;
    for (const k in this.output) if (out?.[k as MaterialId] !== this.output[k as MaterialId]) return true;
    return false;
  }

  /** P28b: the residents hum their patterns, each brightening as it sings. */
  private stepHum(dt: number): void {
    for (const s of this.swimmers) s.hum = Math.max(0, s.hum - dt * 1.4);
    if (!this.save || this.activeTankId === null) return;
    this.humAt += dt / HUM_STEP;
    const step = Math.floor(this.humAt);
    if (step < 0 || step === this.humStep) return;
    this.humStep = step;
    const beat = step % HUM_STEPS;
    if (beat === 0) {
      const save = this.save;
      const voices = hummers(creaturesIn(save, this.activeTankId).filter((c) => !isRidingOut(save, c)), (c) => isHappy(save, c));
      this.humNotes = humBar(voices, step / HUM_STEPS).flatMap((v) => humPhrase(v.species, v.pattern).map((n) => ({ ...n, id: v.id })));
    }
    for (const n of this.humNotes) {
      if (n.step !== beat) continue;
      const s = this.swimmers.find((q) => q.data.id === n.id);
      if (!s) continue;
      s.hum = 1;
      this.hooks.onHum(n, Math.max(-0.7, Math.min(0.7, (s.x / Math.max(1, this.cssW) - 0.5) * 1.4)));
    }
  }

  update(dt: number, cssW: number, cssH: number): void {
    if (!this.active) return;
    this.time += dt;
    if (cssW !== this.screenW || cssH !== this.screenH) this.applyZoom(cssW, cssH);
    cssW = this.cssW;
    cssH = this.cssH;
    if (Math.abs(cssW - this.seabedBuiltW) > 4 || Math.abs(cssH - this.seabedBuiltH) > 4) {
      this.buildEnvironment(cssW, cssH);
      this.syncTankContents(true);
      this.updateCamera(0, true);
    } else {
      this.syncTankContents(false);
    }
    this.updateCamera(dt, false);

    // Refresh the inspector live when open so comfort & behavior feedback stays accurate.
    if (this.selectedFishId !== null && !this.inspectorEl.hidden && this.save) {
      this.inspClock += dt;
      if (this.inspClock >= 0.55) {
        this.inspClock = 0;
        const c = this.save.creatures.find((x) => x.id === this.selectedFishId);
        if (c) this.showInspector(c);
      }
    }

    this.waitClock += dt;
    if (this.waitClock >= 0.5) this.refreshWait();
    this.stepHum(dt);

    // Smooth mouse-driven 3D aquarium depth parallax!
    const targetParX = this.pointer.active ? (this.pointer.x / Math.max(1, cssW) - 0.5) * 2 : 0;
    const targetParY = this.pointer.active ? (this.pointer.y / Math.max(1, cssH) - 0.5) * 2 : 0;
    this.parX += (targetParX - this.parX) * Math.min(1, dt * 4);
    this.parY += (targetParY - this.parY) * Math.min(1, dt * 4);
    this.bgLayer.position.set(-this.parX * 14, -this.parY * 6);
    this.midDepthLayer.position.set(-this.parX * 26, -this.parY * 10);
    this.floraBack.position.set(-this.parX * 8, -this.parY * 3);
    this.fgDepthLayer.position.set(this.parX * 20, this.parY * 7);

    // Animated sunlight shafts & surface caustics .
    const rg = this.rayLayer.clear();
    const rayAlpha = 0.14;
    const rayCol = 0x9ef2dc;
    for (let i = 0; i < 6; i++) {
      const bx = this.cssW * (0.1 + i * 0.17) + Math.sin(this.time * 0.35 + i * 1.4) * 34;
      const topW = 48 + (i % 3) * 24;
      const botW = topW * 2.4;
      const slant = 95 + (i % 2) * 35;
      rg.poly([bx - topW / 2, 0, bx + topW / 2, 0, bx + slant + botW / 2, this.cssH * 0.86, bx + slant - botW / 2, this.cssH * 0.86])
        .fill({ color: rayCol, alpha: rayAlpha * (0.65 + 0.35 * Math.sin(this.time * 0.7 + i * 2.1)) });
    }

    // Update drifting food flakes.
    const nextFoods: FoodFlake[] = [];
    for (const f of this.foods) {
      f.life -= dt;
      if (f.life <= 0) continue;
      if (f.hand) {
        const eater = this.swimmers.find(s => s.data.id === f.for);
        if (!eater) continue;
        f.hand.age += dt;
        // The last few centimetres drift into the mouth, even for a stationary grazer.
        const pull = 1 - Math.exp(-dt * (f.hand.age > .55 ? 9 : .55));
        f.x += (eater.x - f.x) * pull;
        f.y += (eater.y - f.y) * pull;
        nextFoods.push(f);
        continue;
      }
      f.x += (f.vx + Math.sin(this.time * 3.2 + f.wob) * 14) * dt;
      f.y += f.vy * dt;
      f.vx *= Math.max(0, 1 - dt * 1.8);
      const fy = this.floorY(f.x) - 6;
      if (f.y > fy) {
        f.y = fy;
        f.vy = 0;
      }
      nextFoods.push(f);
    }
    this.foods = nextFoods;

    // Advance live courtship spiral dance if active!
    if (this.courtship) {
      this.courtship.t += dt;
      if (Math.random() < dt * 14) {
        const a = Math.random() * Math.PI * 2;
        const r = 18 + Math.random() * 28;
        this.spawnPops(this.courtship.cx + Math.cos(a) * r, this.courtship.cy + Math.sin(a) * r, 1, Math.random() < 0.5 ? 0xffb8c6 : 0xffe490);
      }
      if (this.courtship.t >= this.courtship.dur) {
        this.spawnPops(this.courtship.cx, this.courtship.cy, 20, 0xffe490);
        this.courtship = null;
      }
    }

    // The trays' counts change as creatures rest; refresh them now and then.
    if (Math.floor(this.time / 2) !== Math.floor((this.time - dt) / 2) && this.time >= this.trayHold) {
      if (this.mateFor !== null) this.renderMateTray();
      else if (this.tool === 'play') this.renderTreatTray();
    }
    const touchWas = this.touchPoint.on;
    // Holding near a creature is a touch, whichever tool is in hand. The first one close enough answers.
    this.touchPoint.on = !!this.press?.hold && performance.now() - this.press.seen >= HOLD_MS;
    if (this.touchPoint.on) {
      this.touchId ??= this.press!.on ?? this.nearestSwimmer(this.pointer.x, this.pointer.y, this.reach(155), (q) => q.data.stage !== 'egg')?.data.id;
      const caller = this.swimmers.find((q) => q.data.id === this.touchId);
      const floor = !!caller && this.homeZone(caller.data.species).floor;
      const clear = this.press!.mouse ? 0 : this.reach(CLEAR_OF_THUMB);
      // Over the thumb for swimmers. Beside it on the sand, and near the surface, towards the middle.
      const beside = clear > 0 && (floor || this.pointer.y - clear < 70);
      const tx = this.pointer.x + (beside ? (this.pointer.x < cssW / 2 ? clear : -clear) : 0);
      const ty = floor ? this.floorY(tx) - 30 : Math.min(this.floorY(tx) - 20, Math.max(70, this.pointer.y - (beside ? 0 : clear)));
      if (!touchWas) {
        this.touchPoint.x = this.pointer.x;
        this.touchPoint.y = this.pointer.y;
      }
      const k = Math.min(1, dt * 9);
      const mx = (tx - this.touchPoint.x) * k;
      const my = (ty - this.touchPoint.y) * k;
      this.touchPoint.x += mx;
      this.touchPoint.y += my;
      this.touchPoint.speed += (Math.hypot(mx, my) / Math.max(dt, 1e-3) - this.touchPoint.speed) * Math.min(1, dt * 6);
    } else this.touchPoint.speed = 0;

    // Update full-detail swimming creatures!
    const w = this.cssW;
    const h = this.cssH;
    const ceil = this.ceiling();
    const right = w;
    const tdNow = this.save && this.activeTankId !== null ? tankDataFor(this.save, this.activeTankId) : null;
    const sb = this.shelterBounds();
    const ob = this.openBounds();
    if (this.welcome && (this.time >= this.welcome.until || this.tool !== 'play' ||
        this.pointer.down || this.foods.length || this.selectedFishId !== null ||
        (tdNow?.water ?? 1) < NEED_SHOWS_BELOW)) this.welcome = undefined;
    // A passing finger interests one nearby resident, and only briefly. A stationary
    // mouse or a released touch must not pull a whole school out of its habitat.
    const visit = this.tool === 'scrub' && this.washVisit && this.time < this.washVisit.until
      ? this.washVisit : undefined;
    const watcher = !this.welcome && this.pointer.active && this.tool === 'play' && this.time < this.hoverUntil
      ? this.nearestSwimmer(this.pointer.x, this.pointer.y, 260, sw => sw.data.stage !== 'egg'
          && !(this.save && isSleepy(this.save, sw.data)) && sw.data.fed >= NEED_SHOWS_BELOW && (tdNow?.water ?? 1) >= NEED_SHOWS_BELOW)
      : null;
    const activeNonEggs = this.nonEggs;
    // The cove only fits a few at once. Others visit, then wait their turn in their home waters.
    const inCove = (x: number, y: number) => x >= sb.x0 && x <= sb.x1 && y >= sb.y0 - 12 && y <= sb.y1 + 14;
    // Reserve places while travelling too. Passing through and following food remain unrestricted.
    let coveCount = 0;
    for (const q of activeNonEggs) if (inCove(q.x, q.y) || inCove(q.tx, q.ty)) coveCount++;
    for (const s of this.swimmers) {
      const zone = this.homeZone(s.data.species);
      if (s.data.stage === 'egg') {
        const ey = this.floorY(s.x) - 10;
        const wob = s.data.growth > 0.65 ? Math.sin(this.time * 12 + s.phase) * (2.5 * s.data.growth) : 0;
        s.y = ey;
        s.critter.update(dt, this.time, s.x + wob, s.y, 0, 0, { vigour: 1, size: this.bigger });
        continue;
      }
      // If currently performing a courtship spiral dance, orbit smoothly around the meeting center!
      if (this.courtship && (s.data.id === this.courtship.idA || s.data.id === this.courtship.idB)) {
        const isA = s.data.id === this.courtship.idA;
        const ang = this.courtship.t * 4.4 + (isA ? 0 : Math.PI);
        const rad = 42 * (1 - 0.35 * Math.sin((this.courtship.t / this.courtship.dur) * Math.PI));
        const tx = this.courtship.cx + Math.cos(ang) * rad;
        const ty = this.courtship.cy + Math.sin(ang) * (rad * 0.65);
        s.vx = (tx - s.x) * 6;
        s.vy = (ty - s.y) * 6;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.critter.update(dt, this.time, s.x, s.y, s.vx, s.vy, { vigour: 1, notice: 1, curious: 1, feeding: 0, size: this.bigger });
        continue;
      }
      const drowsy = !!this.save && isSleepy(this.save, s.data);
      const spDef = SPECIES[s.data.species];
      const hasPrefPlant = !!tdNow && tankHasPlant(tdNow, spDef.plant);
      s.retarget -= dt;
      s.restTimer = Math.max(0, s.restTimer - dt);
      s.greetCooldown = Math.max(0, s.greetCooldown - dt);
      s.feeding = Math.max(0, s.feeding - dt * 1.6);

      // 1. Seek nearest food flake OR playful bubble ring!
      let targetFood: FoodFlake | null = null;
      let bestFd = 320;
      for (const fl of this.foods) {
        if (fl.life <= 0) continue;
        if (fl.hand && fl.for === s.data.id) { targetFood = fl; break; }
        // A treat morsel is for the creature it was paid for; that one finds it from anywhere.
        if (fl.for !== undefined && fl.for !== s.data.id) continue;
        const d = Math.hypot(fl.x - s.x, fl.y - s.y) - (fl.for !== undefined ? 10000 : 0);
        if (d < bestFd) {
          bestFd = d;
          targetFood = fl;
        }
      }
      if (targetFood) bestFd = Math.hypot(targetFood.x - s.x, targetFood.y - s.y);
      let curious = 0;
      let touchHere = false;
      if (!targetFood && this.touchPoint.on && this.touchId === s.data.id && this.save) {
        const ldx = this.touchPoint.x - s.x;
        const ld = Math.hypot(ldx, this.touchPoint.y - s.y);
        const shy = s.data.species === 'puffcap';
        if (ld < 320 + this.reach(CLEAR_OF_THUMB) && (!shy || this.touchPoint.speed < 45)) {
          touchHere = true;
          s.behavior = 'play';
          s.restTimer = 0;
          // A ray banks across the hand, a puffcap bobs, bottom dwellers stay grounded.
          const sweep = s.data.species === 'ray' ? 36 : zone.floor ? 6 : 15;
          const bob = shy ? 15 : s.data.species === 'horse' ? 9 : 4;
          s.tx = Math.max(48, Math.min(right - 48, this.touchPoint.x + Math.cos(this.time * 1.6 + s.phase) * sweep));
          s.ty = zone.floor ? this.floorY(s.tx) - 12 : Math.max(ceil, Math.min(this.floorY(s.tx) - 28,
            this.touchPoint.y + 14 + Math.sin(this.time * 2 + s.phase) * bob));
          s.notice = 1;
          curious = 1;
          const close = zone.floor ? Math.abs(ldx) < 70 : ld < 72;
          const lively = this.touchPoint.speed < 75;
          // The animal can always respond. Only the reward has a cooldown.
          const resting = playWait(this.save, s.data) > 0;
          const t = Math.max(0, (this.chase.get(s.data.id) ?? 0) + (close && lively ? dt : -dt * 0.6));
          if (!this.touchAnswered && !resting) {
            this.chase.set(s.data.id, t);
            if (t >= PLAY_TIME) {
              this.touchAnswered = true;
              this.finishPlay(s);
            }
          } else if (!this.touchAnswered && close && lively && s.greetCooldown <= 0) {
            this.touchAnswered = true;
            s.greetCooldown = 4;
            this.hooks.onNote('answer', this.voice(s.data));
          }
        }
      }
      if (!touchHere && this.chase.has(s.data.id)) {
        const t = (this.chase.get(s.data.id) ?? 0) - dt * 0.6;
        if (t <= 0) this.chase.delete(s.data.id);
        else this.chase.set(s.data.id, t);
      }
      let playerNear = false;
      if (touchHere) {
        // (steering set above)
      } else if (targetFood) {
        s.behavior = 'feeding';
        s.restTimer = 0;
        s.tx = targetFood.x;
        s.ty = targetFood.y;
        s.notice = 1;
        if (bestFd < 24 && (!targetFood.hand || targetFood.hand.age >= .32)) {
          const kind = targetFood.kind;
          targetFood.life = 0;
          s.feeding = 1;
          // P10: bites are only for show. dropFood already charged the drop and applied its one
          // effect, so a bite never adds food, comfort or a second treat effect.
          if (targetFood.hand) {
            const { knowsNow } = targetFood.hand;
            this.spawnPops(s.x, s.y - 10, knowsNow ? 8 : 3, 0xffe488);
            s.vx *= .28;
            if (!zone.floor) s.vy = s.data.species === 'puffcap' ? -40 : -16;
            s.greetCooldown = 4;
            this.greet(s.data, knowsNow);
            if (knowsNow) this.hooks.onToast(this.trustMessage(s.data));
          } else {
            const res = targetFood.res;
            if (res === 'grew') this.spawnPops(s.x, s.y - 10, 9, 0x92f4a8);
            else if (res === 'tonic') this.spawnPops(s.x, s.y - 10, 11, 0xfff0b2);
            else if (res === 'nudged' || res === 'made') this.spawnPops(s.x, s.y - 10, res === 'made' ? 16 : 9, 0xffc66e);
            else this.spawnPops(s.x, s.y - 10, kind === 'flakes' ? 6 : 3, kind === 'flakes' ? 0x9ef5d0 : 0xc8d4d0);
            this.hooks.onSound('bubble');
          }
        }
      } else if (this.welcome?.id === s.data.id && !drowsy && s.data.fed >= NEED_SHOWS_BELOW) {
        const hello = this.welcome;
        playerNear = true;
        s.behavior = 'curious';
        s.restTimer = 0;
        s.tx = hello.x;
        s.ty = hello.y;
        s.notice = Math.min(1, s.notice + dt * 2);
        curious = s.notice;
        s.retarget = 0;
        if (!hello.answered && Math.hypot(s.tx - s.x, s.ty - s.y) < 35) {
          hello.answered = true;
          hello.until = this.time + 1.2;
          this.lastWelcomeAt = performance.now();
          s.greetCooldown = 5;
          this.hooks.onNote('answer', this.voice(s.data));
          this.spawnPops(s.x, s.y - 12, 3, 0xffe490);
        }
      } else if (!targetFood && !this.welcome && s.data.id === visit?.id && visit) {
        playerNear = true;
        s.behavior = 'curious';
        s.notice = Math.min(1, s.notice + dt * 2);
        curious = s.notice;
        s.tx = Math.max(52, Math.min(right - 52, visit.x));
        s.ty = Math.max(ceil + 6, Math.min(this.floorY(s.tx) - 32, visit.y));
      } else if (s === watcher) {
        // 2. Gentle "Tap the Glass" cursor curiosity & bonded greeting!
        const pd = Math.hypot(this.pointer.x - s.x, this.pointer.y - s.y);
        const bonded = (s.data.bond ?? 0) >= KNOWS_KESTREL;
        const detectR = bonded ? 260 : 210;
        if (pd < detectR) {
          playerNear = true;
          curious = Math.min(1, (1 - pd / detectR) * (bonded ? 0.95 : 0.78));
          s.notice = Math.min(1, s.notice + dt * 2.6);
          s.behavior = 'curious';
          if (s.data.species === 'puffcap' && !bonded) {
            // Shy puffcaps pulse gently back if not yet bonded with Kestrel.
            if (pd > 18) {
              s.vx += ((s.x - this.pointer.x) / pd) * 28 * dt;
              s.vy += ((s.y - this.pointer.y) / pd) * 24 * dt;
            }
          } else if (!zone.floor && pd > 36) {
            // Calmly turn and drift toward the glass near the pointer to greet Kestrel.
            const offsetR = bonded ? 56 : 82;
            s.tx = Math.max(52, Math.min(right - 52, this.pointer.x + Math.cos(s.phase) * offsetR));
            s.ty = Math.max(ceil + 6, Math.min(this.floorY(s.tx) - 32, this.pointer.y + Math.sin(s.phase) * 38));
            if (bonded && pd < 160 && s.greetCooldown <= 0) {
              s.greetCooldown = 6.5;
              this.spawnPops(s.x, s.y - 12, 4, 0xffe490);
            }
          }
        } else {
          s.notice = Math.max(0, s.notice - dt * 1.5);
        }
      } else {
        s.notice = Math.max(0, s.notice - dt * 1.5);
      }

      const inShelterNow = inCove(s.x, s.y);
      const inOpenNow = s.x >= ob.x0 && s.x <= ob.x1 && s.y >= ob.y0 - 12 && s.y <= ob.y1 + 18;

      if (!targetFood && !touchHere && !playerNear && (s.retarget <= 0 || Math.hypot(s.tx - s.x, s.ty - s.y) < 34)) {
        // Habitat preference behavior: when its preferred plant is present, strongly favor its preferred space
        // (Reef Shelter cove vs. sunlit Open Swimming Area), with calm rests in shelter and unhurried open-lane sweeps.
        const roll = Math.random();
        const reserved = inShelterNow || inCove(s.tx, s.ty);
        const coveRoom = reserved ? coveCount <= SHELTER_ROOM : coveCount < SHELTER_ROOM;
        const waterNow = tdNow?.water ?? 1;
        if (s.data.fed < NEED_SHOWS_BELOW && s.data.fed <= waterNow) {
          // Hungry: noses along the sand for scraps, in short slow casts.
          s.tx = Math.max(60, Math.min(right - 60, s.x + (Math.random() - 0.5) * 220));
          s.ty = this.floorY(s.tx) - (zone.floor ? 10 : 26);
          s.behavior = 'foraging';
          s.restTimer = 0;
          s.retarget = 2.2 + Math.random() * 1.8;
        } else if (waterNow < NEED_SHOWS_BELOW && !zone.floor) {
          // Dirty water: hangs near the surface, gulping.
          s.tx = Math.max(60, Math.min(right - 60, s.x + (Math.random() - 0.5) * 160));
          s.ty = ceil + 16 + Math.random() * 26;
          s.behavior = 'gasping';
          s.restTimer = 0;
          s.retarget = 3 + Math.random() * 2.5;
        } else if (hasPrefPlant && spDef.habitat === 'shelter' && coveRoom && roll < 0.68) {
          s.tx = sb.x0 + 18 + Math.random() * Math.max(24, sb.x1 - sb.x0 - 36);
          s.ty = zone.floor ? this.floorY(s.tx) - 10 : sb.y0 + 14 + Math.random() * Math.max(24, sb.y1 - sb.y0 - 24);
          s.behavior = 'shelter';
          s.restTimer = inShelterNow ? 2.6 + Math.random() * 2.4 : 0;
          s.retarget = 5.2 + Math.random() * 4.8;
        } else if (hasPrefPlant && spDef.habitat === 'open' && !zone.floor && roll < 0.72) {
          let candX = ob.x0 + Math.random() * Math.max(36, ob.x1 - ob.x0);
          for (let tries = 0; tries < 4 && Math.abs(candX - s.x) < Math.min(140, (ob.x1 - ob.x0) * 0.45); tries++) {
            candX = ob.x0 + Math.random() * Math.max(36, ob.x1 - ob.x0);
          }
          s.tx = candX;
          s.ty = ob.y0 + Math.random() * Math.max(30, ob.y1 - ob.y0);
          s.behavior = 'open';
          s.restTimer = 0;
          s.retarget = 5.5 + Math.random() * 5.5;
        } else {
          // Roaming / patrol sweep (shorter and more restless when habitat needs aren't met yet).
          const zMin = Math.max(52, w * zone.x0);
          const zMax = Math.min(w - 52, w * zone.x1);
          let candX = zMin + Math.random() * Math.max(32, zMax - zMin);
          for (let tries = 0; tries < 4 && Math.abs(candX - s.x) < Math.min(150, (zMax - zMin) * 0.45); tries++) {
            candX = zMin + Math.random() * Math.max(32, zMax - zMin);
          }
          s.tx = candX;
          s.ty = zone.floor ? this.floorY(s.tx) - 10 : Math.max(ceil + 6, Math.min(this.floorY(s.tx) - 24, h * (zone.y0 + Math.random() * (zone.y1 - zone.y0))));
          s.behavior = hasPrefPlant ? (inShelterNow ? 'shelter' : inOpenNow ? 'open' : 'roaming') : 'roaming';
          s.restTimer = 0;
          s.retarget = hasPrefPlant ? 5.5 + Math.random() * 6.0 : 2.8 + Math.random() * 2.6;
        }
        if (inCove(s.tx, s.ty)) {
          if (!coveRoom) {
            s.tx = sb.x1 + 32 + Math.random() * 60;
            if (zone.floor) s.ty = this.floorY(s.tx) - 10;
            s.behavior = 'roaming';
            s.restTimer = 0;
          } else if (!reserved) coveCount++;
        }
      } else if (!targetFood && !touchHere && !playerNear && s.feeding <= 0.05) {
        if (s.behavior === 'foraging' || s.behavior === 'gasping') {
          // Keep showing the need until the next cast; it clears once fed or the water is clean.
        } else if (hasPrefPlant && spDef.habitat === 'shelter' && inShelterNow) s.behavior = 'shelter';
        else if (hasPrefPlant && spDef.habitat === 'open' && inOpenNow) s.behavior = 'open';
        else if (!hasPrefPlant) s.behavior = 'roaming';
      }

      if (coveCount > SHELTER_ROOM && inShelterNow && !targetFood && !touchHere && !playerNear && !inCove(s.tx, s.ty)) {
        s.restTimer = 0;
        s.behavior = 'roaming';
        s.vx += 36 * dt;
      }
      const dx = s.tx - s.x;
      const dy = s.ty - s.y;
      const dist = Math.hypot(dx, dy) || 1;
      const resting = s.restTimer > 0 && !targetFood && !touchHere && !playerNear;
      // A phone's finger is further off in tank pixels, so a caller swims faster to it.
      const eager = touchHere && this.isTouch ? 2 : 1;
      const accel = targetFood || touchHere ? 150 * eager : resting ? 18 : zone.floor ? 42 : 46;
      s.vx += (dx / dist) * accel * dt;
      s.vy += (dy / dist) * (zone.floor ? 28 : accel * 0.65) * dt;

      // Soft wall & floor steering cushion so swimmers turn smoothly before tank edges and never get trapped.
      if (s.x < 78) s.vx += (78 - s.x) * 1.4 * dt;
      else if (s.x > right - 78) s.vx -= (s.x - (right - 78)) * 1.4 * dt;
      if (!zone.floor) {
        const floorLimit = this.floorY(s.x) - 24;
        if (s.y < ceil + 20) s.vy += (ceil + 20 - s.y) * 1.4 * dt;
        else if (s.y > floorLimit) s.vy -= (s.y - floorLimit) * 1.8 * dt;
      }

      // Soft boids-style separation between nearby swimmers on similar depth lanes so 35+ fish fan out gracefully.
      if (!zone.floor && !targetFood && !resting) {
        let sepX = 0;
        let sepY = 0;
        for (let oi = 0; oi < activeNonEggs.length; oi++) {
          const other = activeNonEggs[oi];
          if (other === s) continue;
          const ox = s.x - other.x;
          if (ox > 64 || ox < -64) continue;
          if (Math.abs(other.z - s.z) > 0.32) continue;
          const oy = s.y - other.y;
          if (oy > 64 || oy < -64) continue;
          const od2 = ox * ox + oy * oy;
          if (od2 > 1 && od2 < 4096) {
            const od = Math.sqrt(od2);
            const push = (1 - od / 64) * 34;
            sepX += (ox / od) * push;
            sepY += (oy / od) * push;
          }
        }
        s.vx += sepX * dt;
        s.vy += sepY * dt;
      }

      const needy = s.behavior === 'foraging' || s.behavior === 'gasping';
      // Ease to a stop at the glass instead of repeatedly overshooting the hand.
      const nearGlass = touchHere || (playerNear && this.welcome?.id === s.data.id);
      const maxSp = targetFood ? 140 : touchHere ? (zone.floor ? 82 : 145) * eager : resting ? 20 : needy ? 30 : s.data.species === 'puffcap' ? 34 : zone.floor ? 42 : 66;
      const sp = Math.hypot(s.vx, s.vy);
      const limit = (nearGlass ? Math.min(maxSp, 5 + (zone.floor ? Math.abs(dx) : dist) * 1.7) : maxSp) * (drowsy ? 0.4 : 1);
      if (sp > limit) {
        s.vx *= limit / sp;
        s.vy *= limit / sp;
      }
      s.vx *= Math.max(0, 1 - dt * 0.65);
      s.vy *= Math.max(0, 1 - dt * 0.72);
      s.x = Math.max(48, Math.min(right - 48, s.x + s.vx * dt));
      const fy = this.floorY(s.x) - 12;
      if (zone.floor) {
        s.y = fy;
        s.vy = 0;
      } else {
        s.y = Math.max(ceil, Math.min(fy - 8, s.y + s.vy * dt));
      }

      // Stuck-swimmer watchdog: if a non-resting swimmer barely moves for 2.5s, redirect it cleanly to open water.
      if (!resting && !playerNear) {
        const moved = Math.hypot(s.x - s.lastCheckX, s.y - s.lastCheckY);
        if (moved < 5) {
          s.stuckTime += dt;
          if (s.stuckTime > 2.5) {
            s.stuckTime = 0;
            s.tx = ob.cx + (Math.random() - 0.5) * 90;
            s.ty = zone.floor ? this.floorY(s.tx) - 10 : ob.cy;
            s.retarget = 3.5;
          }
        } else {
          s.stuckTime = 0;
          s.lastCheckX = s.x;
          s.lastCheckY = s.y;
        }
      } else {
        s.stuckTime = 0;
        s.lastCheckX = s.x;
        s.lastCheckY = s.y;
      }

      const comfortVigour = Math.max(0.35, Math.min(1, s.data.fed * 0.55 + s.data.comfort * 0.45));
      // P10: dirty water and sleepiness dim it too (creatures.vigour), not only hunger and comfort.
      const glow = this.save ? Math.min(comfortVigour, vigour(this.save, s.data) / (s.data.stage === 'grown' ? 1 : 0.8)) : comfortVigour;
      s.critter.update(dt, this.time, s.x, s.y, s.vx, s.vy, {
        vigour: Math.max(drowsy ? 0.2 : 0.3, glow) + s.hum * 0.4,
        sleepy: drowsy ? 0.6 : 0,
        notice: s.notice,
        curious,
        feeding: s.feeding,
        size: (0.86 + s.z * 0.22) * this.bigger,
        floorGap: Math.max(0, fy - s.y),
      });
    }

    // Bobbing glowing collectible drops.
    for (const dr of this.drops) {
      dr.spr.position.set(dr.x, dr.y + Math.sin(this.time * 2.8 + dr.phase) * 5);
      dr.spr.rotation = Math.sin(this.time * 1.9 + dr.phase) * 0.08;
    }

    // Render food flakes, ambient rising tank bubbles, and sparkle pops.
    const fx = this.fxLayer.clear();
    // Soft ambient tank micro-bubbles rising from the right vent & left kelp.
    for (let i = 0; i < 18; i++) {
      const seed = i * 67.3;
      const u = ((this.time * (0.09 + (i % 4) * 0.025) + seed * 0.17) % 1);
      const bx = (i < 8 ? w * 0.87 : w * (0.12 + (i % 7) * 0.11)) + Math.sin(this.time * 1.8 + seed) * 14;
      const by = this.floorY(bx) - u * (h * 0.82);
      fx.circle(bx, by, 1.8 + (i % 3) * 1.1).stroke({ color: 0xdaf8f2, width: 1, alpha: Math.sin(u * Math.PI) * 0.35 });
    }
    // A soft ring opens from each creature as it hums.
    for (const s of this.swimmers)
      if (s.hum > 0) fx.circle(s.x, s.y, 16 + 34 * (1 - s.hum)).stroke({ color: SPECIES_GLOW[s.data.species], width: 2, alpha: 0.38 * s.hum });
    this.crawl(dt);
    this.film?.draw(this.cssW, this.cssH, this.tool === 'scrub');
    const hint = this.film?.hint;
    if (hint && this.tool === 'scrub' && this.film?.remaining && !this.pointer.down) {
      const pulse = .5 + .5 * Math.sin(this.time * 4);
      fx.circle(hint.x * this.cssW, hint.y * this.cssH, this.reach(19 + 5 * pulse))
        .stroke({ color: 0xffedbd, width: this.reach(1.5), alpha: .75 - pulse * .4 });
    }
    this.spray.draw(fx, dt, this.time, this.reach(1), this.cssW, this.pointer.x, this.pointer.y,
      this.reach(38), this.tool === 'scrub' && this.pointer.active && !!this.film?.remaining
        && (!this.isTouch || this.pointer.down), this.pointer.down);
    // 100% Sparkling Clean celebratory diagonal glass shine sweep!
    if (this.shineSweep > 0) {
      this.shineSweep = Math.max(0, this.shineSweep - dt * 1.15);
      const p = 1 - this.shineSweep;
      const sx = -200 + p * (this.cssW + 460);
      fx.poly([sx, 0, sx + 120, 0, sx - 80, this.cssH, sx - 200, this.cssH])
        .fill({ color: 0xfff8dc, alpha: Math.sin(p * Math.PI) * 0.32 });
    }

    for (const f of this.foods) {
      const col = f.kind === 'growth' ? 0x7cf09e : f.kind === 'shimmer' ? 0xfff2b8 : f.kind === 'mineral' ? 0xe89c4c : 0xf4cf72;
      fx.circle(f.x, f.y, f.size).fill({ color: col, alpha: f.hand ? 1 : Math.min(1, f.life * 0.5) });
      fx.circle(f.x - 1, f.y - 1, f.size * 0.45).fill({ color: 0xffffff, alpha: 0.85 });
    }
    const keptPops: SparklePop[] = [];
    for (const p of this.pops) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy -= 28 * dt;
      const a = p.life / p.max;
      fx.circle(p.x, p.y, p.size * a).fill({ color: p.color, alpha: a });
      keptPops.push(p);
    }
    this.pops = keptPops;

    // P52: who sleeps, and who a courting pair waits for.
    if (this.save) for (const s of this.swimmers) {
      if (s.data.stage === 'egg') continue;
      const top = s.y - (this.isTouch ? 30 : 20);
      if (isSleepy(this.save, s.data)) drawSleep(fx, s.x + 8, top, this.reach(1), this.time + s.phase);
      else if (s.data.id === this.waitFor) drawHeart(fx, s.x, top - this.reach(10), this.reach(9), 0.35 + 0.1 * Math.sin(this.time * 2), 0.9);
    }

    // Egg hatch-progress halos, and a ring on each possible mate.
    const suitor = this.mateFor !== null ? this.swimmers.find((s) => s.data.id === this.mateFor) : undefined;
    for (const s of this.swimmers) {
      if (s.data.stage === 'egg') {
        const prog = Math.max(0.06, Math.min(1, s.data.growth));
        const ready = prog >= 0.75;
        const pulse = 0.6 + 0.4 * Math.sin(this.time * (ready ? 7 : 3.2) + s.phase);
        fx.circle(s.x, s.y, 22).stroke({ color: 0xffe08a, width: 1.5, alpha: 0.25 });
        fx.moveTo(s.x, s.y - 22).arc(s.x, s.y, 22, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2)
          .stroke({ color: ready ? 0x9ef5c8 : 0xffd670, width: 3.2, alpha: 0.72 + 0.28 * pulse, cap: 'round' });
      } else if (s === suitor) {
        fx.circle(s.x, s.y, 34 + Math.sin(this.time * 6) * 3).stroke({ color: 0xffa6be, width: 2.8, alpha: 0.92 });
      } else if (suitor && s.data.stage === 'grown' && s.data.species === suitor.data.species && s.data.fed >= COURT_FED) {
        fx.circle(s.x, s.y, 30 + Math.sin(this.time * 5 + s.phase) * 3).stroke({ color: 0xffd278, width: 2.4, alpha: 0.85 });
      }
    }

    // A soft pink thread between a courting pair, while one of them is looked at.
    const looked = suitor ?? (this.selectedFishId !== null ? this.swimmers.find((s) => s.data.id === this.selectedFishId) : undefined);
    if (looked && this.save && this.activeTankId !== null) {
      const pair = chosenPair(this.save, this.activeTankId, looked.data.species);
      const [a, b] = pair?.some((p) => p.id === looked.data.id) ? pair.map((p) => this.swimmers.find((q) => q.data.id === p.id)) : [];
      if (a && b) {
        const mx = (a.x + b.x) / 2;
        fx.moveTo(a.x, a.y).quadraticCurveTo(mx, Math.min(a.y, b.y) - 40, b.x, b.y).stroke({ color: 0xffa6be, width: 2, alpha: 0.5 });
        fx.circle(mx, (a.y + b.y) / 2 - 20 + Math.sin(this.time * 3) * 3, 4).fill({ color: 0xffb8c6, alpha: 0.85 });
      }
    }

    if (this.touchPoint.on) {
      const lx = this.touchPoint.x;
      const ly = this.touchPoint.y;
      const pulse = (this.time * 0.85) % 1;
      fx.circle(lx, ly, this.reach(12 + pulse * 28)).stroke({ color: 0xffedc5, width: 2, alpha: 0.65 * (1 - pulse) });
      fx.circle(lx, ly, this.reach(13)).fill({ color: 0xffe6a8, alpha: 0.22 });
      // It dims once the creature is there, so the creature is what shows.
      if (!this.touchAnswered && (this.chase.get(this.touchId ?? -1) ?? 0) < 0.05) fx.circle(lx, ly, this.reach(6)).fill({ color: 0xfff4d2, alpha: 0.9 });
      // A few bubbles rise from the finger to it, so it is plainly the hand's.
      for (let i = 0; i < 3 && !this.press?.mouse; i++) {
        const k = (this.time * 0.7 + i / 3) % 1;
        fx.circle(this.pointer.x + (lx - this.pointer.x) * k, this.pointer.y + (ly - this.pointer.y) * k, this.reach(2.6)).fill({ color: 0xfff0c8, alpha: 0.6 * Math.sin(k * Math.PI) });
      }
    }
    for (const [id, t] of this.chase) {
      const sw = this.swimmers.find((q) => q.data.id === id);
      if (!sw || t <= 0.05) continue;
      const pr = Math.min(1, t / PLAY_TIME);
      const r = this.reach(17);
      const ry = sw.y - (this.isTouch ? 44 : 22) - r;
      drawHeart(fx, sw.x, ry, this.reach(9), sw.data.bond ?? 0, 1);
      fx.moveTo(sw.x, ry - r).arc(sw.x, ry, r, -Math.PI / 2, -Math.PI / 2 + pr * Math.PI * 2).stroke({ color: 0xffa6be, width: this.reach(3), alpha: 0.95, cap: 'round' });
    }
    if (this.heart) {
      const h = this.heart;
      h.t += dt;
      const sw = this.swimmers.find((q) => q.data.id === h.id);
      if (!sw || h.t > 2.6) this.heart = null;
      else {
        const k = Math.max(0, Math.min(1, (h.t - 0.2) / 0.7));
        drawHeart(fx, sw.x, sw.y - (this.isTouch ? 44 : 22) - this.reach(17) - h.t * 4, this.reach(12 + 4 * Math.sin(k * Math.PI)), h.from + (h.to - h.from) * k, Math.min(1, (2.6 - h.t) * 2));
      }
    }

    // Subtle selection ring around inspected creature or dragged decoration.
    if (this.selectedFishId !== null) {
      const sel = this.swimmers.find((s) => s.data.id === this.selectedFishId);
      if (sel && this.save) {
        // The selected creature's happiness ring, as in the console and the inspector.
        const r = (this.isTouch ? 58 : 34) + Math.sin(this.time * 5) * 2;
        const v = sel.data.stage === 'egg' ? 1 : contentment(this.save, sel.data).value;
        const col = v >= 0.85 ? 0xa9c7a1 : v >= 0.5 ? 0xd8c9a6 : 0xdc9a7e;
        fx.circle(sel.x, sel.y, r).stroke({ color: 0xffffff, width: 3, alpha: 0.16 });
        fx.moveTo(sel.x, sel.y - r).arc(sel.x, sel.y, r, -Math.PI / 2, -Math.PI / 2 + v * Math.PI * 2).stroke({ color: col, width: 3, alpha: 0.9, cap: 'round' });
      }
    }
  }

  private spawnPops(x: number, y: number, n: number, color: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 25 + Math.random() * 65;
      this.pops.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, life: 0.55 + Math.random() * 0.4, max: 0.95, color, size: 2.2 + Math.random() * 2.2 });
    }
  }

  private endGesture(): void {
    if (this.washPointer !== undefined) {
      this.hooks.onJet(false);
      this.washPointer = undefined;
    }
    this.pointer.down = false;
    this.press = null;
    this.touchId = undefined;
    this.touchAnswered = false;
    this.chase.clear();
    if (this.washPending) {
      this.washPending = false;
      this.hooks.onSave();
      this.syncToolbar();
    }
  }

  /** A line with its button: "Courting waits: Jasper is hungry [Feed all]". */
  private wantLine(text: string, want: Want | null, id: number): string {
    return `<p class="need">${text}</p>${want?.act ? `<button type="button" class="tk-chip on" data-act="want" data-want="${want.act}" data-id="${id}">${want.label}</button>` : ''}`;
  }
  private refreshWait(): void {
    this.waitClock = 0;
    const hold = this.save && this.layout && this.activeTankId !== null && this.mateFor === null
      ? courtHold(this.save, this.layout, this.activeTankId) : null;
    this.waitFor = hold?.c.id ?? null;
    const html = hold ? this.wantLine(`♥ ${hold.text}`, hold.want, hold.c.id) : '';
    // Only when it changes, so a tap is never lost to a redraw.
    if (this.waitEl.innerHTML !== html) this.waitEl.innerHTML = html;
    this.waitEl.hidden = !hold;
  }

  private refreshHud(): void {
    this.refreshWait();
    if (!this.save || !this.layout || this.activeTankId === null) return;
    const list = creaturesIn(this.save, this.activeTankId);
    const h = tankHarmony(this.save, this.activeTankId);
    this.topStatsEl.title = 'Harmony: the tank’s score';
    this.topStatsEl.innerHTML = `<span><b>${'★'.repeat(h.stars)}<i>${'★'.repeat(Math.max(0, 5 - h.stars))}</i></b> ${formatTankRoom(list.length, tankCapacity(this.layout, this.activeTankId, this.save))}</span>${this.tipOpen ? `<small>${h.nextTip ?? 'As good as a tank gets.'}</small>` : ''}`;
    const otherFish = this.save.creatures.filter((c) => c.tank !== this.activeTankId).length;
    const gatherBtn = this.hudEl.querySelector<HTMLButtonElement>('[data-act="gather"]')!;
    gatherBtn.hidden = otherFish === 0;
    if (otherFish > 0) gatherBtn.innerHTML = `${icon('gather')}<small>${otherFish}</small>`;
  }

  /** Rust ticks at home crawl over the glass, and wipe the film where they go. */
  private crawl(dt: number): void {
    const ticks = this.save ? helpersOf(this.save).filter((h) => h.kind === 'tick') : [];
    for (const [id, c] of this.crawlers)
      if (!ticks.some((h) => h.id === id)) {
        c.destroy();
        this.crawlers.delete(id);
      }
    for (const h of ticks) {
      let c = this.crawlers.get(h.id);
      if (!c) {
        c = new GlassCrawler(h.id * 104729 + 3);
        this.crawlers.set(h.id, c);
        this.crawlLayer.addChild(c.view);
      }
      const from = c.brush;
      c.update(dt, this.time, { x: 0, y: this.reach(70), w: this.cssW, h: Math.max(120, this.cssH - this.reach(200)) }, this.reach(118));
      const to = c.brush;
      if (this.save && this.activeTankId !== null && this.film?.remaining && this.film.wipe(from.x, from.y, to.x, to.y, this.reach(46))) {
        tankDataFor(this.save, this.activeTankId).glassSoil = Math.min(glassDirt(this.save, this.activeTankId), this.initialFilm * this.film.remaining);
        this.updateScrubMeter();
      }
    }
  }

  private seedAlgae(): void {
    this.film?.destroy();
    this.film = undefined;
    this.shineSweep = 0;
    this.scrubCelebrated = false;
    if (!this.save || this.activeTankId === null) return;
    this.initialFilm = glassDirt(this.save, this.activeTankId);
    this.film = new GlassFilm(this.cssW, this.cssH, this.initialFilm, this.activeTankId);
    this.worldContainer.addChildAt(this.film.sprite, this.worldContainer.getChildIndex(this.fxLayer));
    this.updateScrubMeter();
  }

  private updateScrubMeter(): void {
    const show = this.tool === 'scrub' && !!this.film?.remaining;
    this.scrubBarEl.hidden = !show;
    if (show) this.scrubBarEl.querySelector<HTMLElement>('i')!.style.width = `${Math.round(100 * (1 - (this.film?.remaining ?? 0)))}%`;
  }

  private toggleZen(): void {
    this.zenMode = !this.zenMode;
    this.hudEl.classList.toggle('zen', this.zenMode);
    this.hooks.onSound('ui');
  }

  private renderTreatTray(): void {
    const opts: { id: TreatKind; icon: string; label: string; tip: string }[] = [
      { id: 'flakes', icon: 'flakes', label: 'Kelp flakes', tip: 'The everyday meal: feeds everyone in the tank once' },
      { id: 'growth', icon: 'growth', label: 'Growth pellets', tip: 'Young creatures grow faster (once every 90 s each)' },
      { id: 'shimmer', icon: 'shimmer', label: 'Shimmer spores', tip: 'Better odds of rare young for a while (once every 90 s each)' },
      { id: 'mineral', icon: 'grit', label: 'Mineral grit', tip: 'Grown creatures make their next material sooner (once every 90 s each)' },
    ];
    // P10: every drop costs 1 kelp fibre, shown up front with how many it would help right now.
    const fibre = this.save ? this.save.bag.fibre + this.save.stored.fibre : 0;
    const here = this.save && this.activeTankId !== null ? creaturesIn(this.save, this.activeTankId).filter((c) => c.stage !== 'egg') : [];
    const helps = (k: TreatKind) => k === 'flakes' ? here.filter((c) => c.fed < 0.95).length : treatRecipients(this.save!, this.activeTankId!, here, k).length;
    this.trayEl.innerHTML = opts.map((o) => {
      const n = helps(o.id);
      const on = this.treat === o.id;
      return `<button type="button" class="tk-chip${on ? ' on' : ''}${n && fibre ? '' : ' dim'}" data-treat="${o.id}" title="${o.tip}" aria-label="${o.label}">${icon(o.icon)}${on ? `<span>${o.label}</span>` : ''}</button>`;
    }).join('') + `<span class="tk-stock" title="Kelp fibre: each drop costs 1">${icon('growth')} ${fibre}</span>`;
  }

  private syncToolbar(): void {
    this.hudEl.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => {
      b.classList.toggle('active', this.mateFor === null && b.dataset.tool === this.tool);
    });
    this.trayEl.hidden = false;
    if (this.mateFor !== null) {
      this.say('Tap a glowing partner');
      this.renderMateTray();
    } else if (this.tool === 'play') {
      this.say(this.known('play') ? '' : this.isTouch ? 'Tap the water to feed. Hold near a creature to make a friend.' : 'Click the water to feed. Hold near a creature to make a friend.');
      this.renderTreatTray();
      this.trayEl.hidden = !this.trayOpen;
    } else if (this.tool === 'scrub') {
      this.say(!this.film?.remaining ? 'The glass is clean' : this.known('scrub') ? '' : 'Hold and sweep over the glass');
      if (!this.save || this.activeTankId === null) return;
      const quality = tankDataFor(this.save, this.activeTankId).water;
      this.trayEl.hidden = quality >= .99;
      this.trayEl.innerHTML = `<button type="button" class="tk-chip" data-act="filter"><span>Filter water ${Math.round(quality * 100)}%</span></button>`;
    } else if (this.tool === 'jar') this.renderJarTray();
    else {
      const gift = this.save ? pendingPlant(this.save) : null;
      this.say(gift ? `Your free ${PLANTS[gift].name.toLowerCase()} is ready to plant` : '');
      this.renderFloraTray();
    }
    this.markFloraGift();
    this.updateScrubMeter();
  }

  /** One short line over the dock, for a few seconds. How to use a tool is only said until it has been used. */
  private say(text: string): void {
    const hint = this.hudEl.querySelector<HTMLElement>('[data-role="hint"]')!;
    window.clearTimeout(this.hintTimer);
    if (text) hint.textContent = text;
    hint.classList.toggle('on', !!text);
    if (text) this.hintTimer = window.setTimeout(() => hint.classList.remove('on'), 5000);
  }
  private known(tool: ToolMode): boolean {
    return !!this.save?.tips.includes(`tank-${tool}`);
  }
  private learn(tool: ToolMode): void {
    if (this.save && !this.known(tool)) this.save.tips.push(`tank-${tool}`);
  }

  /** P10e: the Flora tool glows while the free cutting waits to be planted. */
  private markFloraGift(): void {
    this.hudEl.querySelector('.tk-tool[data-tool="flora"]')?.classList.toggle('reward', !!this.save && !!pendingPlant(this.save));
  }

  /** The Jar tool's tray (Dec 2, 2026): what the jar holds, and putting it into this tank. */
  private renderJarTray(): void {
    const held = this.hooks.jarLabel();
    this.say(held || this.known('jar') ? '' : 'Tap a creature to carry it');
    const fit = held && this.activeTankId !== null ? this.hooks.jarFit(this.activeTankId) : null;
    this.trayEl.innerHTML = held
      ? `<button type="button" class="tk-chip on" data-act="from-jar"${fit ? ` title="${fit.text}"` : ''}>${icon('jar')}<span>Put ${held.replace(/^Jar[^:]*: /, '')} in the tank</span></button>`
      : '';
    // The reserve (P26b): who rests there, and whether each would suit this tank.
    const resting = this.save?.reserve ?? [];
    this.trayEl.hidden = !held && !resting.length;
    if (!this.save || !this.layout || this.activeTankId === null || !resting.length) return;
    const id = this.activeTankId;
    const full = creaturesIn(this.save, id).length >= tankCapacity(this.layout, id, this.save);
    this.trayEl.innerHTML += `<span class="tk-stock">${full ? 'Tank full' : 'Resting'}</span>${resting
      .map((c) => {
        const suits = fitNote(this.save!, id, c.species);
        return `<button type="button" class="tk-chip" data-act="wake" data-id="${c.id}" title="${SPECIES[c.species].name}: ${suits.text}"${full ? ' disabled' : ''}><span class="tk-face">${snapImg(c.species, traitsOf(c), 'mini', c.stage === 'grown' ? 'grown' : 'young', '')}</span><span>${creatureName(c)}${suits.good ? '' : ' <em>✗</em>'}</span></button>`;
      })
      .join('')}`;
  }

  /** P28c: who could court the chosen creature, and what their young might look like. */
  private renderMateTray(): void {
    const c = this.save?.creatures.find((x) => x.id === this.mateFor && x.tank === this.activeTankId && x.stage === 'grown');
    if (!this.save || !c) {
      this.leaveMates();
      return;
    }
    const name = creatureName(c);
    const kind = SPECIES[c.species].name.toLowerCase();
    const mates = matesFor(this.save, c);
    const hungry = c.fed < COURT_FED;
    const resting = this.save.reserve?.find((r) => r.species === c.species && r.stage === 'grown');
    const lead = hungry ? `<b>${name}</b> is hungry. Feed it first.`
      : mates.some((m) => !m.wait) ? `A mate for <b>${name}</b>`
      : mates.length ? `No ${kind} here is ready for <b>${name}</b> yet`
      : resting ? `<b>${creatureName(resting)}</b> could be ${name}’s mate. Bring it back from the Jar.`
      : `No other ${kind} here for <b>${name}</b> yet`;
    this.trayEl.innerHTML = `<button type="button" class="tk-chip" data-act="mate-cancel" aria-label="Back">${icon('close')}</button>${mates.some((m) => !m.wait) && !hungry ? '' : `<span class="tk-stock">${lead}</span>`}${mates.map((m) => {
      const when = m.wait ?? `${m.minutes} min`;
      const young = m.wait ? '' : m.young.map((y) =>
        `<span class="tk-young${y.fresh ? ' fresh' : ''}" title="${PATTERNS[c.species][y.traits.pattern]}${y.fresh ? ', new to your book' : ''}">${snapImg(c.species, y.traits, 'mini', 'grown', '')}<small>${Math.round(y.chance * 100)}%</small></span>`).join('');
      return `<button type="button" class="tk-chip tk-mate${m.mine ? ' on' : ''}" data-act="mate" data-id="${m.c.id}" title="Egg in ${m.minutes} min${m.unsettled ? ' once both are happy' : ''}"${m.wait || hungry ? ' disabled' : ''}><span>${creatureName(m.c)} <small>${when}${m.touched && !m.wait ? ' · Choir-touched' : ''}</small></span>${young}</button>`;
    }).join('')}${mates.some((m) => m.mine) ? '<button type="button" class="tk-chip" data-act="mate-stop">Stop</button>' : ''}`;
  }

  /** Stop choosing, and go back to the tool in hand. */
  private leaveMates(): void {
    this.mateFor = null;
    this.syncToolbar();
  }

  /** The chosen two dance, and the tank's breeding timer does the rest. */
  private court(mateId: number): void {
    if (!this.save || this.activeTankId === null || this.mateFor === null) return;
    const [first, second] = [this.mateFor, mateId].map((id) => this.save!.creatures.find((c) => c.id === id));
    if (!first || !second) return this.leaveMates();
    if (chosenPair(this.save, this.activeTankId, first.species)?.every((p) => p === first || p === second)) return this.leaveMates();
    const res = breedPairInTank(this.save, this.activeTankId, first.id, second.id);
    if (!res.ok) {
      this.hooks.onToast(res.why);
      return;
    }
    this.leaveMates();
    const [a, b] = [first, second].map((c) => this.swimmers.find((q) => q.data.id === c.id));
    if (a && b) {
      const cx = (a.x + b.x) / 2;
      const cy = Math.max(this.ceiling() + 40, Math.min(this.floorY(cx) - 50, (a.y + b.y) / 2));
      this.courtship = { idA: first.id, idB: second.id, cx, cy, t: 0, dur: 2.3 };
      this.spawnPops(cx, cy, 16, 0xffb8c6);
    }
    const happy = isHappy(this.save, first) && isHappy(this.save, second);
    this.hooks.onToast(`${creatureName(first)} and ${creatureName(second)} are courting. ${happy
      ? `Their ${SPECIES[res.species].eggName} will be laid here in about ${res.minutes} min.` : 'Their egg waits until both are fed and happy.'}`);
    this.hooks.onSound('pickup');
    this.hooks.onSave();
    this.refreshHud();
  }

  /** Reward one creature per touch. */
  private finishPlay(s: SwimFish): void {
    this.chase.delete(s.data.id);
    if (!this.save) return;
    const before = s.data.bond ?? 0;
    const res = playWith(this.save, s.data);
    if (!res) return;
    s.greetCooldown = 4;
    s.notice = 1;
    this.spawnPops(s.x, s.y - 14, res.knowsNow ? 9 : 4, 0xffe490);
    this.heart = { id: s.data.id, from: before, to: res.bond, t: 0 };
    this.learn('play');
    const greeting = this.greet(s.data, res.knowsNow);
    if (res.knowsNow) this.hooks.onToast(greeting);
    this.hooks.onSave();
    if (this.selectedFishId === s.data.id) this.showInspector(s.data);
  }

  private renderFloraTray(): void {
    if (!this.save || this.activeTankId === null) return;
    const td = tankDataFor(this.save, this.activeTankId);
    this.trayEl.innerHTML = PLANT_ORDER.map((pid) => {
      const has = tankHasPlant(td, pid);
      const def = PLANTS[pid];
      const cuttings = this.save!.cuttings[pid] ?? 0;
      const costTxt = cuttings > 0
        ? 'free'
        : Object.entries(def.cost).map(([m, n]) => `${n} ${MATERIALS[m as MaterialId].name.toLowerCase()}`).join(', ');
      return `<button type="button" class="tk-chip${has ? ' on' : ''}${pendingPlant(this.save!) === pid && !has ? ' reward' : ''}" data-flora="${pid}" ${has ? 'disabled' : ''}>
        <span>${has ? '✓ ' : ''}${def.name}${has ? '' : ` <small>${costTxt}</small>`}</span>
      </button>`;
    }).join('');
  }

  private showInspector(c: CreatureData, firstTreat = false): void {
    this.selectedFishId = c.id;
    if (this.homeAsk !== c.id) this.homeAsk = null;
    this.markFloraGift();
    const sp = SPECIES[c.species];
    const gift = this.save && c.stage !== 'egg' && pendingPlant(this.save) === sp.plant ? PLANTS[sp.plant].name : null;
    const tr = traitsOf(c);
    const col = COLOURS[c.species][tr.colour];
    const pat = PATTERNS[c.species][tr.pattern];
    const mood = this.save && c.stage !== 'egg' ? contentment(this.save, c) : null;
    const ct = this.save && this.layout && c.stage !== 'egg' ? comfortTarget(this.save, this.layout, c) : null;
    const welcome = this.save?.tips.includes('first-meal-pending') && c.stage !== 'egg';
    const comfortPct = Math.round(c.comfort * 100);
    const targetPct = ct ? Math.round(ct.target * 100) : comfortPct;
    const floraNote = ct?.notes[0] ?? null;
    const needs = ct?.notes.slice(1).filter((n) => !n.good) ?? [];
    // Power is the last diagnostic added by comfortTarget and affects the whole tank.
    if (needs.length && this.layout && !this.layout.powered.has(c.tank)) needs.unshift(needs.pop()!);
    const why = this.save && this.layout ? careExplain(this.save, this.layout, c) : null;
    const handWait = this.save ? handFeedWait(this.save, c) : 0;
    const lesson = this.save?.sanctum?.contact && (c.bond ?? 0) >= KNOWS_KESTREL
      ? PETREL_STAGES.find(stage => stage.keys.some(key => key.species === c.species)) : undefined;
    const teach = this.save && c.stage !== 'egg' ? trustHint(this.save, c.species) : null;
    const love = this.save && this.layout ? courtship(this.save, this.layout, c) : null;
    const make = this.save && this.layout && c.stage === 'grown' ? makeRate(this.save, this.layout, c).perMin : 0;
    // Minutes to grown at this trust. While something pauses growth, the why line says so instead.
    const grow = c.stage === 'young' && !why ? Math.max(1, Math.ceil(((1 - c.growth) * growSeconds(c)) / 60)) : 0;
    const fine = this.save && make ? Math.round(fineShare(this.save, c) * 100) : 0;
    this.inspectorEl.hidden = false;
    if (this.save && this.homeAsk === c.id) {
      const last = ![...this.save.creatures, ...(this.save.reserve ?? [])].some((o) => o.id !== c.id && o.species === c.species);
      const [where, ...more] = farewell(this.save, c, creatureName(c), (c.bond ?? 0) >= KNOWS_KESTREL, last);
      this.inspectorEl.innerHTML = `
        <div class="tk-who"><strong>Let ${creatureName(c)} go home?</strong><button type="button" class="tk-bare" data-act="insp-close" aria-label="Close">${icon('close')}</button></div>
        <p>${where}</p>
        ${more.map((t) => `<p class="soft">${t}</p>`).join('')}
        <div class="tk-acts">
          <button type="button" class="tk-chip on" data-act="home-yes"><span>Go home, ${creatureName(c)}</span></button>
          <button type="button" class="tk-chip" data-act="home-no"><span>Stay a while</span></button>
        </div>`;
      return;
    }
    const home = this.save && !welcome ? preview(this.save, c) : null;
    const scroll = this.inspectorEl.querySelector('.tk-more')?.scrollTop ?? 0;
    const act = (id: string, pic: string, word: string, title: string, off = false, on = false) =>
      `<button type="button" class="tk-tool${on ? ' active' : ''}" data-act="${id}" title="${title}" aria-label="${title}"${off ? ' disabled' : ''}>${icon(pic)}<span>${word}</span></button>`;
    const wants = floraNote && !floraNote.good ? floraNote.text : needs[0]?.text;
    const want = this.save && this.layout && !welcome ? wantOf(this.save, this.layout, love && !love.ok ? courtHold(this.save, this.layout, c.tank)?.c ?? c : c) : null;
    const wantId = love && !love.ok ? this.waitFor ?? c.id : c.id;
    const say = welcome ? 'Kestrel’s first friend. Feed it by hand.' : love && !love.ok ? `♥ ${love.text}` : why ? this.need(c, wants) : love ? `♥ ${love.text}` : teach ? `♥ ${teach}` : '';
    const facts = !this.more ? [] : [
      `${col}, ${pat}${tr.radiant ? ' · Radiant' : ''}${tr.choir ? ' · Choir-touched' : ''}`,
      why ? why.text : '',
      ...(floraNote ? [floraNote, ...needs] : needs).map((n) => `${n.good ? '✓' : '✗'} ${n.text}`),
      ct ? `Comfort ${comfortPct}%${targetPct !== comfortPct ? `, heading to ${targetPct}%` : ''}` : '',
      c.stage !== 'egg' ? `Trust ${Math.round(Math.min(1, c.bond ?? 0) * 100)}%` : '',
      teach && say !== `♥ ${teach}` ? teach : '',
      lesson ? `Petrel · ${lesson.name} · 20% less build time` : '',
      grow ? `Grown in about ${grow} min${(c.bond ?? 0) < 1 ? '. Trust speeds it up' : ''}` : '',
      make ? `Makes ${make.toFixed(2)} ${MATERIALS[sp.makes].name.toLowerCase()} a minute, ${fine}% fine` : '',
    ].filter(Boolean);
    this.inspectorEl.innerHTML = `
      <div class="tk-who">
        ${mood ? `<span title="${mood.label}">${happyRing(mood.value, 26)}</span>` : ''}
        <strong>${creatureName(c)}</strong><small>${c.stage === 'grown' ? '' : `${c.stage} `}${sp.name.toLowerCase()}</small>
        ${c.stage !== 'egg' ? hearts(c.bond ?? 0) : ''}
        <button type="button" class="tk-bare${this.more ? ' on' : ''}" data-act="more" aria-label="More about ${creatureName(c)}">${icon('more')}</button>
        <button type="button" class="tk-bare" data-act="insp-close" aria-label="Close">${icon('close')}</button>
      </div>
      ${gift && !welcome ? `<button type="button" class="tk-chip reward" data-tool="flora">${icon('flora')}<span>Plant its free ${gift.toLowerCase()}</span></button>` : want ? `<div class="tk-want">${this.wantLine(say, want, wantId)}</div>` : say ? `<p${why && !welcome ? ' class="need"' : ''}>${say}</p>` : ''}
      ${facts.length ? `<div class="tk-more">${facts.map((f) => `<p>${f}</p>`).join('')}</div>` : ''}
      ${c.stage !== 'egg' ? `<div class="tk-acts">
        ${act('treat', 'treat', handWait ? `${handWait} s` : 'Feed', welcome ? 'Hand-feed a first meal' : 'Hand-feed: free, and it builds trust', !!handWait, !!welcome || firstTreat)}
        ${divesWith(c) ? act('dive', 'gather', 'Dive', 'Dive together: it swims beside Kestrel') : ''}
        ${c.stage === 'grown' && !welcome ? act('mates', 'breed', 'Mate', love ? 'Change mate' : 'Find a mate') : ''}
        ${welcome ? '' : act('rest', 'rest', 'Rest', 'Rest in the reserve: no care needed')}
        ${home ? act('home', 'home', 'Home', `Go home to ${home.stretch.name}`) : ''}
      </div>` : ''}
    `;
    if (scroll) this.inspectorEl.querySelector('.tk-more')?.scrollTo(0, scroll);
  }

  /** What holds a creature back, in a few words. The card's details have the rest. */
  private need(c: CreatureData, wants?: string): string {
    if (!this.save || !this.layout) return '';
    if (!this.layout.powered.has(c.tank)) return 'No power here';
    if (c.fed < HAPPY_AT) return 'Hungry';
    if (tankDataFor(this.save, c.tank).water < HAPPY_AT) return 'The water is murky';
    return wants ?? 'Still settling in';
  }

  private bindEvents(): void {
    // The live refresh rebuilds the inspector's buttons: hold it off during a press, or the tap is lost.
    this.inspectorEl.addEventListener('pointerdown', () => (this.inspClock = -1));
    this.trayEl.addEventListener('pointerdown', () => (this.trayHold = this.time + 1.5));
    this.hudEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act], [data-tool], [data-flora], [data-treat]');
      if (!btn || !this.save || !this.layout || this.activeTankId === null) return;
      e.stopPropagation();
      const act = btn.dataset.act;
      if (act === 'close') { this.close(); return; }
      if (act === 'stars') {
        this.tipOpen = !this.tipOpen;
        this.refreshHud();
        return;
      }
      if (act === 'more' && this.selectedFishId !== null) {
        this.more = !this.more;
        const c = this.save.creatures.find((x) => x.id === this.selectedFishId);
        if (c) this.showInspector(c);
        return;
      }
      if (act === 'zen') {
        this.toggleZen();
        return;
      }
      if (btn.dataset.treat) {
        this.treat = btn.dataset.treat as TreatKind;
        this.hooks.onSound('ui');
        this.renderTreatTray();
        return;
      }
      if (act === 'gather') {
        const moved = gatherAllIntoSanctuary(this.save, this.layout, this.activeTankId);
        this.hooks.onToast(moved > 0 ? `Gathered ${moved} creature${moved === 1 ? '' : 's'} into the Grand Sanctuary!` : 'All creatures are already here.');
        this.hooks.onSound('pickup');
        this.hooks.onSave();
        this.syncTankContents(true);
        this.refreshHud();
        return;
      }
      if (act === 'classic') {
        this.hooks.onOpenClassic(this.activeTankId);
        return;
      }
      if (act === 'from-jar') {
        const first = !this.save.tips.includes('care') && this.save.creatures.length === 0;
        const hadGift = pendingPlant(this.save);
        this.hooks.fromJar(this.activeTankId);
        this.syncTankContents(true);
        this.refreshHud();
        // P10e: the arrival that brought a free cutting is welcomed too (after an egg went in first).
        const gift = hadGift ? null : pendingPlant(this.save);
        const resident = (first && this.save.creatures.find(c => c.tank === this.activeTankId)) ||
          (gift && this.save.creatures.find(c => c.tank === this.activeTankId && c.stage !== 'egg' && SPECIES[c.species].plant === gift));
        this.markFloraGift();
        if (resident) {
          // Leave the capture tool before inviting a tap on the new arrival.
          this.tool = 'play';
          this.syncToolbar();
          if (resident.stage !== 'egg') this.showInspector(resident);
          this.updateCamera(0, true);
        } else this.renderJarTray();
        return;
      }
      if (act === 'wake' || (act === 'rest' && this.selectedFishId !== null)) {
        const cid = act === 'wake' ? Number(btn.dataset.id) : this.selectedFishId!;
        const c = [...this.save.creatures, ...(this.save.reserve ?? [])].find((x) => x.id === cid);
        const fit = c && act === 'wake' ? fitNote(this.save, this.activeTankId, c.species) : null;
        const why = moveCreature(this.save, this.layout, cid, act === 'wake' ? this.activeTankId : 'reserve');
        if (why || !c) this.hooks.onToast(why ?? 'It has moved already.');
        else {
          this.hooks.onToast(act === 'rest' ? `${creatureName(c)} rests in the reserve. Find it again under Jar.`
            : `${creatureName(c)} is back in the tank.${fit && !fit.good ? ` ${fit.text}.` : ''}`);
          this.hooks.onSound('pickup');
          this.hooks.onSave();
          this.syncTankContents(true);
          this.refreshHud();
          this.selectedFishId = null;
          this.inspectorEl.hidden = true;
        }
        if (this.tool === 'jar') this.renderJarTray();
        return;
      }
      if ((act === 'home' || act === 'home-no' || act === 'home-yes') && this.selectedFishId !== null) {
        const c = this.save.creatures.find((x) => x.id === this.selectedFishId);
        if (act === 'home-yes' && c && this.homeAsk === c.id) {
          const sw = this.swimmers.find((q) => q.data.id === c.id);
          if (sw) this.spawnPops(sw.x, sw.y, 14, 0xbfe8d0);
          this.hooks.goHome(c);
          this.hooks.onSound('bubble');
          this.homeAsk = null;
          this.selectedFishId = null;
          this.inspectorEl.hidden = true;
          this.syncTankContents(true);
          this.refreshHud();
          return;
        }
        this.homeAsk = act === 'home' && c ? c.id : null;
        this.hooks.onSound('ui');
        if (c) this.showInspector(c);
        return;
      }
      if (act === 'dive' && this.selectedFishId !== null) {
        const c = this.save.creatures.find((x) => x.id === this.selectedFishId);
        const why = c ? this.hooks.toJar(c) : 'It has moved already.';
        if (why) this.hooks.onToast(why);
        else {
          this.hooks.onSound('pickup');
          this.syncTankContents(true);
          this.refreshHud();
          this.selectedFishId = null;
          this.inspectorEl.hidden = true;
        }
        if (this.tool === 'jar') this.renderJarTray();
        return;
      }
      if (act === 'mates' && this.selectedFishId !== null) {
        this.mateFor = this.selectedFishId;
        this.selectedFishId = null;
        this.inspectorEl.hidden = true;
        this.hooks.onSound('ui');
        this.syncToolbar();
        this.trayEl.scrollLeft = 0;
        return;
      }
      if (act === 'mate') {
        this.court(Number(btn.dataset.id));
        return;
      }
      if (act === 'mate-stop' || act === 'mate-cancel') {
        const c = this.save.creatures.find((x) => x.id === this.mateFor);
        if (c && act === 'mate-stop' && stopCourting(this.save, c)) {
          this.hooks.onToast(`${creatureName(c)} has stopped courting.`);
          this.hooks.onSave();
        }
        this.hooks.onSound('ui');
        this.leaveMates();
        if (c) this.showInspector(c);
        return;
      }
      if (act === 'insp-close') {
        this.homeAsk = null;
        this.selectedFishId = null;
        this.inspectorEl.hidden = true;
        return;
      }
      if (act === 'treat' && this.selectedFishId !== null) {
        const c = this.save.creatures.find((x) => x.id === this.selectedFishId);
        if (c) {
          const firstTreat = this.save.tips.includes('first-meal-pending');
          const bondBefore = c.bond ?? 0;
          const err = handFeed(this.save, c);
          if (err) this.hooks.onToast(`${err}`);
          else {
            const bond = c.bond ?? 0;
            const knowsNow = bondBefore < KNOWS_KESTREL && bond >= KNOWS_KESTREL;
            const sw = this.swimmers.find((x) => x.data.id === c.id);
            if (sw) {
              // handFeed has already applied the meal. Leaving early cannot lose or repeat it.
              this.welcome = undefined;
              const floor = this.homeZone(c.species).floor;
              const step = floor ? 32 : bondBefore >= KNOWS_KESTREL ? 60 : 40;
              const x = sw.x + (sw.x < this.cssW / 2 ? step : -step);
              const y = floor ? this.floorY(x) - 12 : Math.max(this.ceiling(), sw.y - 22);
              this.foods.push({ x, y, vx: 0, vy: 0, size: this.reach(5), life: 3,
                wob: 0, kind: 'flakes', for: c.id, hand: { knowsNow, age: 0 } });
              sw.restTimer = 0;
              sw.notice = 1;
            } else this.greet(c, knowsNow);
            this.heart = { id: c.id, from: bondBefore, to: bond, t: 0 };
            if (firstTreat) this.hooks.onToast(creatureName(c) + " takes a first meal from Kestrel's glove");
            this.hooks.onSave();
            this.showInspector(c, firstTreat);
          }
        }
        return;
      }
      if (act === 'scape') {
        const td = tankDataFor(this.save, this.activeTankId);
        td.aquascape = td.aquascape === 'canopy' ? 'lagoon' : 'canopy';
        this.showHabitat();
        this.hooks.onNote(td.aquascape);
        this.hooks.onSave();
        return;
      }
      if (act === 'want') {
        const id = Number(btn.dataset.id);
        const tank = this.activeTankId;
        if (btn.dataset.want === 'power') {
          this.close();
          this.hooks.fixPower(tank);
        } else if (btn.dataset.want === 'plants') {
          this.selectedFishId = null;
          this.inspectorEl.hidden = true;
          this.mateFor = null;
          this.tool = 'flora';
          this.hooks.onSound('ui');
          this.syncToolbar();
        } else if (btn.dataset.want === 'water') {
          const error = cleanTank(this.save, tank);
          if (error) this.hooks.onToast(error);
          else {
            this.hooks.onSound('bubble');
            this.hooks.onSave();
            this.syncToolbar();
            this.refreshHud();
          }
        } else {
          // A meal for everyone, dropped over the one that waits.
          const s = this.swimmers.find((q) => q.data.id === id);
          const x = s?.x ?? this.cssW / 2;
          this.giveFood(x, Math.max(this.ceiling() + 14, (s?.y ?? this.cssH / 2) - 90), 'flakes');
        }
        const c = this.selectedFishId !== null ? this.save?.creatures.find((q) => q.id === this.selectedFishId) : undefined;
        if (c) this.showInspector(c);
        return;
      }
      if (act === 'filter') {
        const error = cleanTank(this.save, this.activeTankId);
        if (error) this.hooks.onToast(error);
        else {
          this.hooks.onSound('bubble');
          this.hooks.onSave();
          this.syncToolbar();
          this.refreshHud();
        }
        return;
      }
      if (btn.dataset.tool) {
        this.inspectorEl.hidden = true;
        this.selectedFishId = null;
        this.endGesture();
        const next = btn.dataset.tool as ToolMode;
        const again = next === this.tool && this.mateFor === null && btn.classList.contains('tk-tool');
        this.trayOpen = next === 'play' && again && !this.trayOpen;
        this.tool = again ? 'play' : next;
        if (this.tool === 'scrub') this.spray.prepare();
        this.mateFor = null;
        this.hooks.onSound('ui');
        this.syncToolbar();
        return;
      }
      if (btn.dataset.flora) {
        const pid = btn.dataset.flora as PlantId;
        const td = tankDataFor(this.save, this.activeTankId);
        // P10e: show what the planting does for the residents that wanted it.
        const layout = this.layout;
        const fans = this.save.creatures.filter((c) => c.tank === this.activeTankId && c.stage !== 'egg' && SPECIES[c.species].plant === pid);
        const before = fans.length ? comfortTarget(this.save, layout, fans[0]).target : 0;
        const gift = pendingPlant(this.save) === pid;
        const res = plantInSanctuary(this.save, td, pid);
        if (res === 'already') return;
        if (res === 'short') {
          this.hooks.onToast(`Need ${Object.entries(PLANTS[pid].cost).map(([m, n]) => `${n} ${MATERIALS[m as MaterialId].name.toLowerCase()}`).join(', ')} to plant ${PLANTS[pid].name}.`);
          return;
        }
        const better = fans.length
          ? ` ${creatureName(fans[0])}’s comfort: ${Math.round(fans[0].comfort * 100)}% now, heading to ${Math.round(comfortTarget(this.save, layout, fans[0]).target * 100)}% (was ${Math.round(before * 100)}%).`
          : '';
        this.hooks.onToast(`Planted ${PLANTS[pid].name}${res === 'cutting' ? ' from a free cutting' : ' in the Grand Sanctuary'}!${better}`);
        this.hooks.onSound('pickup');
        this.hooks.onSave();
        this.syncTankContents(true);
        this.syncToolbar();
        this.refreshHud();
        const sel = gift ? fans[0] : this.inspectorEl.hidden ? undefined : this.save.creatures.find((x) => x.id === this.selectedFishId);
        if (sel) this.showInspector(sel);
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.active || (this.washPointer !== undefined && e.pointerId !== this.washPointer)) return;
      if (this.press) {
        if (e.pointerId !== this.press.id) return;
        if (Math.hypot(e.clientX - this.press.cx, e.clientY - this.press.cy) > TAP_SLIDE) this.press.still = false;
      }
      const pt = this.screenToTank(e.clientX, e.clientY);
      const ex = pt.x;
      const ey = pt.y;
      this.pointer.px = this.pointer.x;
      this.pointer.py = this.pointer.y;
      this.hoverUntil = this.time + 1.8;
      this.pointer.x = ex;
      this.pointer.y = ey;
      this.pointer.active = true;
      if (this.pointer.down && this.tool === 'scrub') wipe(ex, ey);
    });

    const wipe = (ex: number, ey: number) => {
      if (this.save && this.activeTankId !== null) {
        const { px, py } = this.pointer;
        const film = this.film;
        if (!film) return;
        const cleared = film.mask.cleared;
        if (film.wipe(px, py, ex, ey, this.reach(38))) {
          const td = tankDataFor(this.save, this.activeTankId);
          td.glassSoil = this.initialFilm * film.remaining;
          if (this.time - this.lastLift >= .035) {
            this.lastLift = this.time;
            this.hooks.onJet(true, film.mask.impact);
            this.spray.lift(ex, ey, this.reach(1), film.mask.impact);
          }
          if (film.mask.cleared > cleared) {
            if (film.remaining) {
              const scale = [523, 587, 659, 784, 880, 1046];
              this.hooks.onNote('wash', scale[cleared % scale.length]);
              this.spawnPops(ex, ey, 6, 0xffe490);
            }
            const friend = this.nearestSwimmer(ex, ey, this.reach(185), sw =>
              sw.data.stage !== 'egg' && !this.homeZone(sw.data.species).floor &&
              !(this.save && isSleepy(this.save, sw.data)) && sw.data.fed >= NEED_SHOWS_BELOW && td.water >= NEED_SHOWS_BELOW);
            if (friend) this.washVisit = { x: ex, y: ey, until: this.time + 1.7, id: friend.data.id };
          }
          this.updateScrubMeter();
          if (!film.remaining && !this.scrubCelebrated) {
            this.hooks.onJet(false);
            this.scrubCelebrated = true;
            this.learn('scrub');
            this.shineSweep = 1;
            sparkleTank(this.save, this.activeTankId);
            this.spawnPops(this.cssW * 0.5, this.cssH * 0.45, 28, 0xffe490);
            this.hooks.onToast('Crystal clear!');
            this.hooks.onNote('shine');
          }
          this.washPending = true;
        }
      }
    };

    const release = (e: PointerEvent) => {
      if (this.washPointer !== undefined && e.pointerId !== this.washPointer) return;
      const press = this.press;
      if (press && e.pointerId !== press.id) return;
      this.endGesture();
      if (press?.still && e.type === 'pointerup' && e.timeStamp - press.at <= TAP_MS) tap(press.x, press.y, press.on);
    };
    // Caught first, so a card that swallows the release cannot leave a press held.
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.endGesture(); });
    window.addEventListener('blur', () => this.endGesture());

    window.addEventListener('pointerdown', (e) => {
      // A second finger never interrupts the first (a new first finger does: its release may have been lost).
      if (this.washPointer !== undefined || (this.press && !e.isPrimary) || e.button > 0) return;
      if (!this.active || !this.save || this.activeTankId === null) return;
      // Only the tank itself: never a card, drawer or button lying over it.
      if (!(e.target instanceof HTMLCanvasElement)) return;
      const pt = this.screenToTank(e.clientX, e.clientY);
      const x = pt.x;
      const y = pt.y;
      this.pointer.x = x;
      this.pointer.y = y;
      this.pointer.down = true;
      this.pointer.active = true;
      if (this.tool === 'scrub' && this.mateFor === null) {
        this.washPointer = e.pointerId;
        if (this.film?.remaining) this.hooks.onJet(true);
        this.pointer.px = x;
        this.pointer.py = y;
        wipe(x, y);
        return;
      }
      // Quick: a tap, answered on release. Held near a creature: a touch (see update). An egg is only tapped.
      const on = this.nearestSwimmer(x, y, this.reach(38), () => true)?.data;
      this.touchId = undefined;
      this.touchAnswered = false;
      this.press = { id: e.pointerId, x, y, cx: e.clientX, cy: e.clientY, at: e.timeStamp, seen: performance.now(),
        still: true, hold: this.mateFor === null && on?.stage !== 'egg', mouse: e.pointerType === 'mouse', on: on?.id };
    });

    const tap = (x: number, y: number, on?: number) => {
      if (!this.active || !this.save || this.activeTankId === null) return;
      // What was under the finger when it landed. It may have swum on since, and another may have swum in.
      const hit = this.swimmers.find((q) => q.data.id === on);
      const fish = hit?.data.stage === 'egg' ? undefined : hit;

      // 0. Clicking any nesting egg on the seabed gently warms it (+26% progress) or hatches it when ready!
      {
        const sw = this.nearestSwimmer(x, y, this.reach(34), (s) => s.data.stage === 'egg');
        if (sw) {
          const res = warmEggInTank(this.save, sw.data.id);
          if (res.hatched && res.egg) {
            this.spawnPops(sw.x, sw.y - 8, 22, 0x9ef5d0);
            this.hooks.onToast(`A young ${SPECIES[res.egg.species].name.toLowerCase()} hatched right in the Sanctuary!`);            this.hooks.onSound('pickup');
          } else {
            this.spawnPops(sw.x, sw.y - 6, 9, 0xffe28a);
            this.hooks.onSound('bubble');
          }
          this.hooks.onSave();
          this.syncTankContents(true);
          this.refreshHud();
          return;
        }
      }

      // 0b. Choosing a mate: tap one of its kind. Another creature opens its card, and open water goes back.
      if (this.mateFor !== null) {
        const suitor = this.save.creatures.find((c) => c.id === this.mateFor);
        const sw = fish;
        if (sw && suitor && sw.data.id !== suitor.id && sw.data.species === suitor.species) {
          if (sw.data.stage !== 'grown') this.hooks.onToast(`${creatureName(sw.data)} is still young. Only grown creatures can pair.`);
          else this.court(sw.data.id);
          return;
        }
        this.leaveMates();
        if (sw) this.showInspector(sw.data);
        this.hooks.onSound('ui');
        return;
      }

      // 1. Check clickable glowing tank drops first!
      for (let i = 0; i < this.drops.length; i++) {
        const dr = this.drops[i];
        if (Math.hypot(dr.x - x, dr.y - y) < this.reach(34)) {
          const td = tankDataFor(this.save, this.activeTankId);
          const qty = td.out?.[dr.mat] ?? 0;
          if (qty > 0) {
            this.save.stored[dr.mat] = (this.save.stored[dr.mat] ?? 0) + 1;
            td.out![dr.mat] = qty - 1;
            if (td.out![dr.mat]! <= 0) delete td.out![dr.mat];
            this.spawnPops(dr.x, dr.y, 14, 0xffe488);
            this.hooks.onToast(`+1 ${MATERIALS[dr.mat].name.toLowerCase()}`, {
              group: 'tank-drops',
              item: MATERIALS[dr.mat].name,
              summary: (it) => {
                const n = new Map<string, number>();
                for (const m of it) n.set(m, (n.get(m) ?? 0) + 1);
                return [...n].map(([m, k]) => `+${k} ${m.toLowerCase()}`).join(', ');
              },
            });
            this.hooks.onSound('pickup');
            this.hooks.onSave();
            this.syncTankContents(true);
            return;
          }
        }
      }

      // The Jar tool: tap a creature (not an egg) to carry it.
      if (this.tool === 'jar') {
        const sw = fish;
        if (!sw) return;
        const why = this.hooks.toJar(sw.data);
        if (why) this.hooks.onToast(why);
        else {
          this.learn('jar');
          this.spawnPops(sw.x, sw.y - 8, 12, 0xece8df);
          this.hooks.onSound('pickup');
          this.syncTankContents(true);
          this.refreshHud();
        }
        this.renderJarTray();
        return;
      }

      // 2. Check clicking on a creature to inspect it!
      {
        const sw = hit;
        if (sw) {
          this.showInspector(sw.data);
          this.hooks.onSound('ui');
          return;
        }
      }

      // Open water puts the card away first.
      if (!this.inspectorEl.hidden) {
        this.selectedFishId = null;
        this.homeAsk = null;
        this.inspectorEl.hidden = true;
        return;
      }

      // Only the Feed tool feeds: a tap on the water while planting must not spend kelp fibre.
      if (this.tool !== 'play') return;

      // 3. Otherwise: drop the selected food where you tapped.
      if (!this.giveFood(x, y, this.treat)) return;
      this.selectedFishId = null;
      this.inspectorEl.hidden = true;
    };

    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.key === 'Escape') {
        if (document.body.classList.contains('caring')) return;
        e.preventDefault();
        e.stopPropagation();
        if (this.mateFor !== null) this.leaveMates();
        else this.close();
      } else if (e.key.toLowerCase() === 'h') {
        e.preventDefault();
        this.toggleZen();
      }
    });
  }

  /**
   * Drop food at a point. P10: it is paid for and its effect applied first (dropFood); a refused drop spawns nothing
   * and only explains what to do. True when it fell.
   */
  private giveFood(x: number, y: number, kind: TreatKind): boolean {
    if (!this.save || this.activeTankId === null) return false;
    const drop = dropFood(this.save, this.activeTankId, kind);
    this.lastDrop = drop.ok ? { ok: true, kind: drop.kind } : { ok: false, reason: drop.reason };
    const tray = () => this.tool === 'play' && this.mateFor === null && this.renderTreatTray();
    if (!drop.ok) {
      this.hooks.onToast(`${drop.reason}. ${drop.recovery}`);
      this.hooks.onSound('ui');
      tray();
      return false;
    }
    const sinkVy = kind === 'mineral' ? 54 : kind === 'growth' ? 36 : kind === 'shimmer' ? 14 : 24;
    const popCol = kind === 'growth' ? 0x7cf09e : kind === 'shimmer' ? 0xfff2b8 : kind === 'mineral' ? 0xe89c4c : 0xffe290;
    // Flakes: a loose shower anyone may nibble. Treats: one morsel for each creature it worked on.
    const morsels: (number | undefined)[] = drop.kind === 'flakes' ? Array.from({ length: 7 }, () => undefined) : drop.treats.map((t) => t.id);
    for (const id of morsels) {
      this.foods.push({
        x: x + (Math.random() - 0.5) * 32,
        y: y + (Math.random() - 0.5) * 16,
        vx: (Math.random() - 0.5) * 28,
        vy: sinkVy + Math.random() * 18,
        life: id === undefined ? 15 : 24,
        size: kind === 'mineral' ? 3.2 : 2.6 + Math.random() * 1.6,
        wob: Math.random() * 10,
        kind,
        for: id,
        res: id === undefined ? undefined : drop.treats.find((t) => t.id === id)?.res,
      });
    }
    this.spawnPops(x, y, 6, popCol);
    this.hooks.onSound('feed');
    if (drop.kind !== 'flakes' && drop.treats.some((t) => t.res === 'made')) this.syncTankContents(true);
    this.hooks.onSave();
    tray();
    this.refreshHud();
    return true;
  }

  /** Refresh live Sanctuary contents & HUD after an action in the integrated Hab Console drawer. */
  sync(): void {
    if (!this.active) return;
    this.syncTankContents(true);
    this.refreshHud();
  }

  /** The Hab Console picked a creature: ring it in the tank too. */
  select(id: number | null): void {
    if (!this.active) return;
    this.selectedFishId = id;
  }

  /** Reflect whether the integrated Hab Console drawer is currently open. */
  setConsoleOpen(open: boolean): void {
    const btn = this.hudEl.querySelector<HTMLButtonElement>('[data-act="classic"]');
    btn?.classList.toggle('active', open);
    btn?.setAttribute('aria-pressed', open ? 'true' : 'false');
  }

  /** Read-only snapshot for automated framing, tap-target and habitat behavior checks. */
  debugSnapshot() {
    return {
      active: this.active,
      tankId: this.activeTankId,
      camScale: this.camScale,
      camTargetScale: this.camTargetScale,
      camX: this.camX,
      camY: this.camY,
      zoom: this.zoom,
      isTouch: this.isTouch,
      screenW: this.screenW,
      screenH: this.screenH,
      cssW: this.cssW,
      cssH: this.cssH,
      count: this.swimmers.length,
      decorCount: this.save && this.activeTankId !== null ? tankDataFor(this.save, this.activeTankId).decor?.length ?? 0 : 0,
      nurseryReady: !!this.nursery,
      shelterBox: this.shelterBounds(),
      openBox: this.openBounds(),
      foods: this.foods.length,
      lastDrop: this.lastDrop,
      mateFor: this.mateFor,
      touching: this.touchPoint.on ? (this.touchId ?? -1) : null,
      swimmers: this.swimmers.map((s) => {
        const pt = this.tankToScreen(s.x, s.y);
        return {
          id: s.data.id,
          name: creatureName(s.data),
          species: s.data.species,
          stage: s.data.stage,
          x: s.x,
          y: s.y,
          screenX: pt.x,
          screenY: pt.y,
          behavior: s.behavior,
          comfort: s.data.comfort,
          fed: s.data.fed,
          bond: s.data.bond ?? 0,
          notice: s.notice,
          feeding: s.feeding,
        };
      }),
    };
  }
}
