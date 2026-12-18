import { Container, MeshSimple, FillGradient, Graphics, Sprite, type Texture } from 'pixi.js';
import { loadNursery, paintNursery, paintVista, type Nursery } from '../art/nursery';
import { Critter } from '../actors/critters';
import { Creature3D } from '../actors/creature3d';
import { releaseWildlifeSheets } from '../actors/wildlife3dPool';
import type { WorldArt } from '../art/worldArt';
import { getPropArt } from '../art/propArt';
import type { BaseLayout } from '../game/base';
import {
  breedMinutes,
  breedPairInTank,
  chosenPair,
  comfortTarget,
  COMFORT_HAPPY,
  contentment,
  hatcheries,
  SPECIES_ORDER,
  creatureName,
  creaturesIn,
  decorSlots,
  careExplain,
  dropFood,
  FOOD_LABEL,
  type FoodKind,
  type TreatResult,
  glassDirt,
  handFeedWait,
  BOND_PER_FEED,
  KNOWS_KESTREL,
  playWait,
  playWith,
  sparkleTank,
  treatWait,
  treatRecipients,
  vigour,
  gatherAllIntoSanctuary,
  handFeed,
  PLANTS,
  PLANT_ORDER,
  SPECIES,
  tankDataFor,
  tankHarmony,
  tankHasPlant,
  warmEggInTank,
} from '../game/creatures';
import { recordContractEvent } from '../game/contracts';
import { DECOR, DECOR_ORDER } from '../game/collection';
import { pendingPlant, plantInSanctuary } from '../game/firstrescue';
import type { CreatureData, DecorId, MaterialId, PlantId, SaveData } from '../game/state';
import { MATERIALS } from '../game/state';
import { COLOURS, PATTERNS, traitsOf } from '../game/traits';
import { drawDecor } from '../world/tankDecor';
import { happyColour, happyRing } from '../ui/happyRing';
import { icon } from '../ui/icons';
import { drawPlant } from '../world/tanklife';
import { destroyTree } from './destroyTree';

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
 * P10j framing: the camera holds the unlocked wings, from the left glass to the right edge of the
 * last one, plus a sliver of the next wing's silt curtain. It widens as wings unlock.
 */
const FRAME_SPILL = 0.04;
/** How far down the screen the reef floor sits, clear of the toolbars. */
const FLOOR_AT = 0.76;
/** The same on short (phone) screens, where the toolbars take more of the height. */
const FLOOR_AT_SHORT = 0.67;
/**
 * Grand Sanctuary Tank (Colin, Nov 25, 2026):
 * A full-screen, ocean-fidelity living aquarium rendered with PixiJS painted
 * backdrops, sculpted biome seabed, swaying painted kelp & reef flora,
 * drag-and-drop painted decorations, full-detail animated creature rigs,
 * click-to-feed, cursor glass play,
 * and clickable sparkling material drops.
 */

export interface SanctuaryHooks {
  onSave(): void;
  /** A message; `merge` folds messages of one group that arrive together into one line (hud.toast). */
  onToast(msg: string, merge?: { group: string; item: string; summary: (items: string[]) => string }): void;
  onSound(kind: 'feed' | 'pickup' | 'bubble' | 'ui'): void;
  onOpenClassic(tankId: number): void;
  /** The jar, from the tank's own toolbar (Colin, Dec 2, 2026). What the jar holds ("Vesper, glowfin"), or null. */
  jarLabel(): string | null;
  /** Carry this creature in the jar. Null when done, or why not. */
  toJar(c: CreatureData): string | null;
  /** Put the jar's creature into this tank. */
  fromJar(tankId: number): void;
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
}

/** Seconds a creature must chase close behind the lure before it counts as play. */
const PLAY_TIME = 2.2;
/** How many residents the Reef Shelter cove holds at once before others wait outside. */
const SHELTER_ROOM = 6;

interface AlgaePatch {
  x: number;
  y: number;
  r: number;
  alpha: number;
  maxAlpha: number;
  color: number;
  /** Offsets and sizes of the smudges that make up its ragged shape. */
  blobs: { dx: number; dy: number; r: number }[];
}

interface BiomeWing {
  id: 'shallows' | 'kelp' | 'trench' | 'sanctum';
  name: string;
  hint: string;
  u0: number;
  u1: number;
  plates: (keyof WorldArt['plates'])[];
  unlocked: boolean;
}

interface DecorSocket {
  id: string;
  wing: BiomeWing['id'];
  tier: 'ledge' | 'terrace' | 'floor';
  nx: number;
  ny: number;
  x: number;
  y: number;
  w: number;
  unlocked: boolean;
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

interface PlacedDecorItem {
  id: DecorId;
  nx: number;
  ny: number;
  flip: boolean;
  view: Container;
  glow?: Graphics;
}

type ToolMode = 'play' | 'lure' | 'scrub' | 'breed' | 'decor' | 'flora' | 'jar';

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
  private nursery?: Nursery;
  private loadingNursery = false;
  private blades: ReturnType<typeof paintNursery> = [];
  private readonly bgLayer = new Container();
  private readonly midDepthLayer = new Container();
  private readonly rayLayer = new Graphics();
  private readonly floraBack = new Container();
  private readonly seabed = new Container();
  private readonly shelterArt = new Container();
  private readonly shelfLayer = new Container();
  private readonly decorLayer = new Container();
  private readonly dropLayer = new Container();
  private readonly fishLayer = new Container();
  private readonly fishEmissive = new Container();
  private readonly fishGlow = new Container();
  private readonly fgDepthLayer = new Container();
  private bgGrad: FillGradient | null = null;
  private veils: FillGradient[] = [];
  private readonly veilLayer = new Graphics();
  private readonly fxLayer = new Graphics();
  private readonly vignetteLayer = new Graphics();

  private readonly hudEl: HTMLDivElement;
  private readonly topStatsEl: HTMLDivElement;
  private readonly inspectorEl: HTMLDivElement;
  private readonly trayEl: HTMLDivElement;
  private readonly lockPlaquesEl: HTMLDivElement;
  private readonly scrubBarEl: HTMLDivElement;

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

  private unlockedMaxU = 0.26;
  private inspClock = 0;
  private screenW = 0;
  private screenH = 0;
  private time = 0;
  private zenMode = false;
  private tool: ToolMode = 'play';
  private treat: TreatKind = 'flakes';
  private selectedFishId: number | null = null;
  private breedFirstId: number | null = null;
  private courtship: CourtshipDance | null = null;
  private draggingDecor: PlacedDecorItem | null = null;
  private pointer = { x: -999, y: -999, px: -999, py: -999, active: false, down: false };

  private swimmers: SwimFish[] = [];
  private placedDecor: PlacedDecorItem[] = [];
  private kelpStalks: { spr: Sprite; baseX: number; baseY: number; phase: number; amp: number }[] = [];
  private plantNodes: { node: Container; phase: number }[] = [];
  private foods: FoodFlake[] = [];
  /** P10: the last water tap's outcome, for automated checks. */
  private lastDrop: { ok: boolean; kind?: FoodKind; reason?: string } | null = null;
  private pops: SparklePop[] = [];
  /** Kestrel's lure (the Play tool): where it hangs, how fast it moves, and each creature's chase so far. */
  private lure = { x: 0, y: 0, speed: 0, on: false };
  private chase = new Map<number, number>();
  private pointerMouse = true;
  private scrubStartWater = 1;
  private hintTimer = 0;
  private algae: AlgaePatch[] = [];
  private wings: BiomeWing[] = [];
  private sockets: DecorSocket[] = [];
  private hoverSocket: DecorSocket | null = null;
  private shineSweep = 0;
  private scrubCelebrated = false;
  private parX = 0;
  private parY = 0;
  private drops: TankDrop[] = [];
  private backdropSprites: Sprite[] = [];
  private seabedBuiltW = 0;
  private seabedBuiltH = 0;
  private lastSig = '';
  private populationSig = '';

  constructor(
    private readonly worldArt: WorldArt | undefined,
    private readonly hooks: SanctuaryHooks,
    private readonly terrain: { sand?: Texture; rock?: Texture },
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
      this.shelterArt,
      this.shelfLayer,
      this.decorLayer,
      this.dropLayer,
      this.fishLayer,
      this.fishEmissive,
      this.fishGlow,
      this.fgDepthLayer,
      this.veilLayer,
      this.fxLayer,
    );
    this.view.addChild(this.worldContainer, this.vignetteLayer);

    // Sleek brass-and-glass full-screen HUD overlay.
    this.hudEl = document.createElement('div');
    this.hudEl.id = 'sanctuary-hud';
    this.hudEl.hidden = true;
    this.hudEl.innerHTML = `
      <div class="sanct-top">
        <div class="sanct-title-card">
          <div class="sanct-eyebrow">Grand Sanctuary tank</div>
          <div class="sanct-stats" data-role="stats"></div>
        </div>
        <div class="sanct-actions">
          <button type="button" class="sanct-btn" data-act="zen" title="Hide the HUD to watch the tank (H)">${icon('zen')}<span>Hide HUD</span></button>
          <button type="button" class="sanct-btn" data-act="gather" title="Bring creatures from all tanks into this Sanctuary" hidden>${icon('gather')}<span>Gather all</span></button>
          <button type="button" class="sanct-btn" data-act="classic" title="Toggle Habitat Console (Roster, Harmony, Feed, Jar & Release)">${icon('console')}<span>Console</span></button>
          <button type="button" class="sanct-btn sanct-close" data-act="close" title="Return to base (Esc)">${icon('exit')}<span>Exit</span></button>
        </div>
      </div>
      <button type="button" class="sanct-zen-exit" data-act="zen" hidden>${icon('zen')}<span>Show HUD (H)</span></button>
      <div class="sanct-locks" data-role="locks"></div>
      <div class="sanct-inspector" data-role="inspector" hidden></div>
      <div class="sanct-bottom">
        <div class="sanct-scrub-meter" data-role="scrub-bar" hidden></div>
        <div class="sanct-tray" data-role="tray" hidden></div>
        <div class="sanct-toolbar">
          <button type="button" class="sanct-tool active" data-tool="play">${icon('feed')}<span>Feed</span></button>
          <button type="button" class="sanct-tool" data-tool="lure">${icon('lure')}<span>Play</span></button>
          <button type="button" class="sanct-tool" data-tool="scrub">${icon('scrub')}<span>Scrub glass</span></button>
          <button type="button" class="sanct-tool" data-tool="breed">${icon('breed')}<span>Pair &amp; breed</span></button>
          <button type="button" class="sanct-tool" data-tool="decor">${icon('decor')}<span>Decor</span></button>
          <button type="button" class="sanct-tool" data-tool="flora">${icon('flora')}<span>Flora</span></button>
          <button type="button" class="sanct-tool" data-tool="jar">${icon('jar')}<span>Jar</span></button>
          <span class="sanct-hint" data-role="hint">Click water to toss treats · Click eggs to warm &amp; hatch</span>
        </div>
      </div>
    `;
    document.body.appendChild(this.hudEl);
    this.topStatsEl = this.hudEl.querySelector<HTMLDivElement>('[data-role="stats"]')!;
    this.inspectorEl = this.hudEl.querySelector<HTMLDivElement>('[data-role="inspector"]')!;
    this.trayEl = this.hudEl.querySelector<HTMLDivElement>('[data-role="tray"]')!;
    this.lockPlaquesEl = this.hudEl.querySelector<HTMLDivElement>('[data-role="locks"]')!;
    this.scrubBarEl = this.hudEl.querySelector<HTMLDivElement>('[data-role="scrub-bar"]')!;

    this.bindEvents();
  }

  get active(): boolean {
    return this.activeTankId !== null;
  }

  get tankId(): number | null {
    return this.activeTankId;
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
    this.hudEl.classList.remove('zen');
    this.selectedFishId = null;
    this.breedFirstId = null;
    this.courtship = null;
    this.draggingDecor = null;
    this.foods = [];
    this.pops = [];
    this.chase.clear();
    this.lure.on = false;
    if (!this.nursery && !this.loadingNursery) {
      this.loadingNursery = true;
      void loadNursery().then(art => {
        this.nursery = art;
        this.seabedBuiltW = 0;
      }).catch(err => console.warn('Using original Sanctuary paintings', err))
        .finally(() => { this.loadingNursery = false; });
    }
    this.view.visible = true;
    // Discard only notifications queued before entering the tank.
    document.querySelectorAll('#toasts .toast').forEach(el => el.remove());
    this.hudEl.hidden = false;
    this.inspectorEl.hidden = true;
    this.trayEl.hidden = true;
    this.buildEnvironment(cssW, cssH);
    // (After the wings are known: the algae and drops go where this view can reach them.)
    this.seedAlgae();
    this.syncToolbar();
    this.syncTankContents(true);
    this.updateCamera(0, true);
    this.refreshHud();
  }

  close(): void {
    if (!this.active) return;
    this.activeTankId = null;
    this.draggingDecor = null;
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
    const x1 = this.cssW * Math.max(0.28, Math.min(0.56, this.unlockedMaxU - 0.03));
    const y0 = Math.max(this.cssH * 0.18, this.ceiling());
    const y1 = Math.max(this.cssH * 0.54, y0 + this.cssH * 0.1);
    return { x0, x1, y0, y1, cx: (x0 + x1) * 0.5, cy: (y0 + y1) * 0.5 };
  }

  /** Share of the tank's width the camera shows (1 = the whole Grand Sanctuary). */
  private frameSpan(): number {
    return Math.min(1, this.unlockedMaxU + FRAME_SPILL);
  }

  /** The framed part of the tank, in tank pixels: the reef floor near the foot of the screen. */
  private frameBox(): { scale: number; x: number; y: number; w: number; h: number; top: number } {
    const span = this.frameSpan();
    const w = this.cssW * span;
    const h = this.cssH * span;
    const top = Math.max(0, Math.min(this.cssH - h, this.floorY(this.cssW * 0.18) - h * (this.screenH <= 480 ? FLOOR_AT_SHORT : FLOOR_AT)));
    return { scale: 1 / span, x: w / 2, y: top + h / 2, w, h, top };
  }

  /** The highest a swimmer goes, so that residents stay in the framed view. */
  private ceiling(): number {
    if (this.frameSpan() >= 1) return 66;
    const f = this.frameBox();
    return f.top + f.h * 0.2;
  }

  /** Ease the camera onto the framed wings. */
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
    this.syncLockPlaquePositions();
  }
  /** Keep uncharted wing plaques aligned with their silt veils across all zoom levels. */
  private syncLockPlaquePositions(): void {
    const plaques = this.lockPlaquesEl.querySelectorAll<HTMLElement>('.sanct-lock-plaque');
    if (!plaques.length) return;
    // The first wing lying beyond the frame keeps its plaque at the right edge, so the way to unlock it still shows.
    let pinned = false;
    for (const el of plaques) {
      const midU = Number(el.dataset.midu ?? 0.5);
      const pt = this.tankToScreen(this.cssW * midU, this.cssH * 0.46);
      const pct = (pt.x / Math.max(1, this.screenW)) * 100;
      const edge: boolean = !pinned && pt.x >= this.screenW * 0.95;
      pinned ||= edge;
      el.classList.toggle('edge', edge);
      el.style.left = edge ? '' : `${pct.toFixed(1)}%`;
      el.style.display = edge || (pt.x > this.screenW * 0.05 && pt.x < this.screenW * 0.95) ? '' : 'none';
    }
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
    for (const d of this.placedDecor) {
      destroyTree(d.view);
      d.glow?.destroy();
    }
    this.placedDecor = [];
    for (const dr of this.drops) destroyTree(dr.spr);
    this.drops = [];
    for (const p of this.plantNodes) destroyTree(p.node);
    this.plantNodes = [];
    this.lastSig = '';
  }

  /** Sculpted organic seabed height at screen X (left sunlit reef, center sandy clearing, right warm vent terrace). */
  private floorY(x: number): number {
    const u = x / Math.max(1, this.cssW);
    const base = this.cssH * 0.85;
    const leftReef = -Math.exp(-Math.pow((u - 0.14) / 0.16, 2)) * this.cssH * 0.08;
    const rightVent = -Math.exp(-Math.pow((u - 0.86) / 0.17, 2)) * this.cssH * 0.10;
    const wave = Math.sin(u * Math.PI * 5.2) * 10 + Math.sin(u * Math.PI * 11.4 + 1.2) * 4;
    return base + leftReef + rightVent + wave;
  }

  private computeWings(): BiomeWing[] {
    const scans = new Set(this.save?.scans ?? []);
    const species = new Set((this.save?.creatures ?? []).map((c) => c.species));
    const hasAny = (ids: string[]) => ids.some((id) => scans.has(id));
    return [
      { id: 'shallows', name: 'Sunlit reef', hint: '', u0: 0, u1: 0.26, plates: ['basin', 'meadow'], unlocked: true },
      {
        id: 'kelp',
        name: 'Kelp forest & grotto',
        hint: 'Scan the Kelp Forest or Grotto to unlock',
        u0: 0.26,
        u1: 0.52,
        plates: ['grotto-mid', 'forest-east'],
        unlocked: hasAny(['forest', 'gkelp', 'crab', 'shrimp', 'kcaves', 'cave']) || species.has('crab') || species.has('shrimp'),
      },
      {
        id: 'trench',
        name: 'Wreck shelf & deep trench',
        hint: 'Scan the Wreck Shelf or Trench Vents to unlock',
        u0: 0.52,
        u1: 0.78,
        plates: ['shelf', 'trench-mid'],
        unlocked: hasAny(['wshelf', 'corvina', 'trench', 'vents', 'snail', 'eel', 'fulmar']) || species.has('snail') || species.has('eel'),
      },
      {
        id: 'sanctum',
        name: 'Choir sanctum alcove',
        hint: 'Scan the Sanctum or Chime Seahorse to unlock',
        u0: 0.78,
        u1: 1.0,
        plates: ['sanctum'],
        unlocked: hasAny(['sdoor', 'shall', 'slock', 'sheart', 'horse', 'contact']) || species.has('horse'),
      },
    ];
  }

  private buildEnvironment(w: number, h: number): void {
    this.seabedBuiltW = w;
    this.seabedBuiltH = h;
    this.wings = this.computeWings();
    this.unlockedMaxU = this.wings.reduce((m, wg) => (wg.unlocked ? Math.max(m, wg.u1) : m), 0.26);
    this.bgLayer.removeChildren().forEach((c) => destroyTree(c));
    this.backdropSprites = [];
    this.floraBack.removeChildren().forEach((c) => destroyTree(c));
    this.shelfLayer.removeChildren().forEach((c) => destroyTree(c));
    this.fgDepthLayer.removeChildren().forEach((c) => destroyTree(c));
    this.kelpStalks = [];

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
    if (this.nursery) paintVista(this.nursery, this.bgLayer, this.midDepthLayer, w, h);
    // 2. Layered hand-painted watercolor world vistas for all 4 biome wings!
    for (const wing of this.wings) {
      if (this.nursery && wing.id === 'shallows') continue;
      const cx = w * ((wing.u0 + wing.u1) / 2);
      const wingW = w * (wing.u1 - wing.u0) + 120;
      const tex = wing.plates.map((k) => this.worldArt?.plates[k]).find(Boolean);
      if (!tex) continue;
      const spr = new Sprite(tex);
      spr.anchor.set(0.5, 0.5);
      const sc = Math.max(wingW / Math.max(1, tex.width), (h * 0.96) / Math.max(1, tex.height));
      spr.scale.set(sc);
      spr.position.set(cx, h * 0.48);
      spr.alpha = this.nursery ? (wing.unlocked ? 0.34 : 0.1) : (wing.unlocked ? 0.56 : 0.22);
      this.bgLayer.addChild(spr);
      this.backdropSprites.push(spr);
    }

    // Darker midground rock on both sides of the cove, as the walking window has (cut from its painting).
    if (this.nursery) {
      for (const [tex, u, side] of [[this.nursery['wall-left'], -0.012, 0], [this.nursery['wall-right'], 0.306, 1]] as const) {
        const wall = new Sprite(tex);
        wall.anchor.set(side, 1);
        wall.position.set(w * u, this.floorY(w * u) + h * 0.05);
        wall.height = h * 0.42;
        wall.width = wall.height * (tex.width / tex.height);
        wall.tint = 0x8aa597;
        this.midDepthLayer.addChild(wall);
      }
    }

    const rock = this.terrain.rock;
    if (rock) {
      for (const [u, height] of [[0.18, 0.37], [0.48, 0.28], [0.72, 0.43], [0.93, 0.31]]) {
        if (this.nursery && u < 0.6) continue;
        const ridge = new Sprite(rock);
        ridge.anchor.set(0.5, 0.83);
        ridge.position.set(w * u, this.floorY(w * u) + 16);
        ridge.width = w * 0.54;
        ridge.height = h * height;
        ridge.tint = 0x698e94;
        ridge.alpha = 0.54;
        this.midDepthLayer.addChild(ridge);
      }
    }

    // 3. Background painted swaying kelp stalks & biome reef flora.
    const kelpTexs = this.worldArt?.forestKelp ?? [];
    if (kelpTexs.length) {
      const spots = [0.04, 0.11, 0.21, 0.30, 0.37, 0.44, 0.50, 0.84, 0.94];
      for (const [i, u] of spots.entries()) {
        const wing = this.wings.find((wg) => u >= wg.u0 && u <= wg.u1);
        if (this.nursery && u < 0.34) continue;
        const tex = kelpTexs[i % kelpTexs.length];
        const spr = new Sprite(tex);
        spr.anchor.set(0, 0.5);
        spr.rotation = -Math.PI / 2;
        const kh = h * (u > 0.25 && u < 0.53 ? 0.52 + (i % 3) * 0.12 : 0.34 + (i % 3) * 0.12);
        spr.width = kh;
        spr.height = 40 + (i % 3) * 14;
        const bx = w * u;
        const by = this.floorY(bx) + 14;
        spr.position.set(bx, by);
        spr.alpha = wing?.unlocked ? 0.78 : 0.22;
        this.floraBack.addChild(spr);
        this.kelpStalks.push({ spr, baseX: bx, baseY: by, phase: i * 1.37, amp: 0.05 + (i % 3) * 0.018 });
      }
    }

    // Painted seabed coral tufts & ambient seabed animals (sea lilies, sponges, sea pens) for lush visual depth!
    const reefTexs = this.worldArt?.reef ?? [];
    const bottomArt = getPropArt().bottom;
    const bottomKeys = ['lily', 'sponge', 'worm', 'star', 'pen'] as const;
    for (let i = 0; i < 10; i++) {
      const u = 0.06 + (i / 9) * 0.88;
      const wing = this.wings.find((wg) => u >= wg.u0 && u <= wg.u1);
      if (this.nursery && u < 0.32) continue;
      const bx = w * u;
      const by = this.floorY(bx) + 6;
      const rTex = reefTexs[i % Math.max(1, reefTexs.length)];
      if (rTex && i % 2 === 0) {
        const spr = new Sprite(rTex);
        spr.anchor.set(0.5, 0.9);
        const sc = (74 + (i % 3) * 18) / Math.max(1, rTex.width);
        spr.scale.set(sc);
        spr.position.set(bx, by);
        spr.alpha = wing?.unlocked ? 0.84 : 0.22;
        this.floraBack.addChild(spr);
      } else {
        const bTex = bottomArt[bottomKeys[i % bottomKeys.length]];
        if (bTex) {
          const spr = new Sprite(bTex);
          spr.anchor.set(0.5, 0.92);
          const sc = (54 + (i % 3) * 14) / Math.max(1, bTex.width);
          spr.scale.set(sc);
          spr.position.set(bx, by);
          spr.alpha = wing?.unlocked ? 0.86 : 0.24;
          this.floraBack.addChild(spr);
        }
      }
    }

    // Follow the same floor as swimmers and sockets with a single painted strip.
    for (const old of this.seabed.removeChildren()) old.destroy();
    const texture = this.nursery?.sand ?? this.terrain.sand ?? this.worldArt?.materials.silt;
    if (texture) {
      const spans = 64;
      const vertices = new Float32Array((spans + 1) * 4);
      const uvs = new Float32Array(vertices.length);
      const indices = new Uint32Array(spans * 6);
      for (let i = 0; i <= spans; i++) {
        const u = i / spans;
        const x = u * (w + 80) - 40;
        // Run the sand behind the inner arch feet. Keep the contact line for crawlers unchanged.
        const rise = this.nursery ? 0.039 * h * Math.exp(-(((x / w - 0.104) / 0.066) ** 2)) : 0;
        vertices.set([x, this.floorY(x) - rise, x, h + 20], i * 4);
        uvs.set([u, this.nursery ? 0.105 : 0, u, 1], i * 4);
        const k = i * 2;
        if (i < spans) indices.set([k, k + 2, k + 1, k + 2, k + 3, k + 1], i * 6);
      }
      const bed = new MeshSimple({ texture, vertices, uvs, indices });
      bed.autoUpdate = false;
      bed.tint = this.nursery ? 0xd5e7d8 : 0x83b8ae;
      const geometry = bed.geometry;
      bed.once('destroyed', () => geometry.destroy(true));
      this.seabed.addChild(bed);
    }

    // 4a-0. Prototype Reef Shelter cove (warm mossy-olive rock arch matching docs/revival/reference/shallows.png; no cyan/violet/magenta).
    if (this.nursery) {
      for (const old of this.shelterArt.removeChildren()) old.destroy();
      this.blades = paintNursery(this.nursery, this.shelterArt, this.fgDepthLayer, w, h, x => this.floorY(x));
    } else this.buildReefShelter(w);

    // 4a. Tiered biome rock ledges & grounded snap sockets (3 tiers per biome: Upper Ledge, Mid Terrace, Seabed Floor)!
    const wingBy = new Map(this.wings.map((wg) => [wg.id, wg]));
    const socketDefs: { id: string; wing: BiomeWing['id']; tier: DecorSocket['tier']; nx: number; ny?: number; w: number }[] = [
      // Wing 1: Sunlit Reef & Shallows
      { id: 'sh-ledge', wing: 'shallows', tier: 'ledge', nx: 0.085, ny: 0.57, w: 126 },
      { id: 'sh-terrace', wing: 'shallows', tier: 'terrace', nx: 0.195, ny: 0.70, w: 118 },
      { id: 'sh-floor', wing: 'shallows', tier: 'floor', nx: 0.14, w: 110 },
      // Wing 2: Kelp Forest & Grotto
      { id: 'kp-ledge', wing: 'kelp', tier: 'ledge', nx: 0.335, ny: 0.54, w: 132 },
      { id: 'kp-terrace', wing: 'kelp', tier: 'terrace', nx: 0.455, ny: 0.68, w: 120 },
      { id: 'kp-floor', wing: 'kelp', tier: 'floor', nx: 0.39, w: 114 },
      // Wing 3: Wreck Shelf & Deep Trench
      { id: 'tr-ledge', wing: 'trench', tier: 'ledge', nx: 0.59, ny: 0.58, w: 128 },
      { id: 'tr-terrace', wing: 'trench', tier: 'terrace', nx: 0.71, ny: 0.71, w: 122 },
      { id: 'tr-floor', wing: 'trench', tier: 'floor', nx: 0.645, w: 114 },
      // Wing 4: Choir Sanctum Alcove
      { id: 'sa-ledge', wing: 'sanctum', tier: 'ledge', nx: 0.85, ny: 0.55, w: 128 },
      { id: 'sa-terrace', wing: 'sanctum', tier: 'terrace', nx: 0.935, ny: 0.69, w: 116 },
      { id: 'sa-floor', wing: 'sanctum', tier: 'floor', nx: 0.89, w: 112 },
    ];
    const shelfArt = getPropArt().landmarks;
    const shelfKeyByWing: Record<BiomeWing['id'], 'shelf_shallows' | 'shelf_kelp' | 'shelf_trench' | 'shelf_sanctum'> = {
      shallows: 'shelf_shallows',
      kelp: 'shelf_kelp',
      trench: 'shelf_trench',
      sanctum: 'shelf_sanctum',
    };
    this.sockets = socketDefs.map((d) => {
      const x = w * d.nx;
      const y = d.ny !== undefined ? h * d.ny : this.floorY(x) - 2;
      const unlocked = !!wingBy.get(d.wing)?.unlocked;
      if (d.tier !== 'floor' && !(this.nursery && d.wing === 'shallows')) {
        const tex = shelfArt[shelfKeyByWing[d.wing]];
        if (rock) {
          const support = new Sprite(rock);
          support.anchor.set(0.5, 0.15);
          support.position.set(x, y + 12);
          support.width = d.w * (d.tier === 'ledge' ? 1.22 : 1.42);
          support.height = (this.floorY(x) - y + 25) / 0.73;
          if (d.tier === 'terrace') support.scale.x *= -1;
          support.tint = d.wing === 'trench' ? 0x706881 : 0xa4bcb1;
          support.alpha = unlocked ? 1 : 0.34;
          this.seabed.addChild(support);
        }
        if (tex) {
          const spr = new Sprite(tex);
          spr.anchor.set(0.5, 0.06);
          const targetW = d.w * 1.24;
          const sc = targetW / Math.max(1, tex.width);
          spr.scale.set(d.tier === 'terrace' ? -sc : sc, sc);
          spr.position.set(x, y - 2);
          spr.alpha = unlocked ? 0.96 : 0.34;
          this.shelfLayer.addChild(spr);
        }
      }
      return { id: d.id, wing: d.wing, tier: d.tier, nx: d.nx, ny: y / Math.max(1, h), x, y, w: d.w, unlocked };
    });

    // 4b. Soft-focus foreground framing kelp & corner rock overhangs for rich 3D parallax depth!
    if (!this.nursery && kelpTexs.length) {
      for (const u of [0.02, 0.98]) {
        const spr = new Sprite(kelpTexs[0]);
        spr.anchor.set(0, 0.5);
        spr.rotation = -Math.PI / 2;
        spr.width = h * 0.42;
        spr.height = 56;
        spr.position.set(w * u, h + 20);
        spr.tint = 0x162c2b;
        spr.alpha = 0.55;
        this.fgDepthLayer.addChild(spr);
      }
    }

    // 4c. Misty greyed-out unexplored biome veils + engraved brass plaques for locked wings!
    const vl = this.veilLayer.clear();
    for (const haze of this.veils) haze.destroy();
    this.veils = [];
    const plaques: string[] = [];
    for (const wing of this.wings) {
      if (wing.unlocked) continue;
      const x0 = w * wing.u0;
      const ww = w * (wing.u1 - wing.u0);
      // A curtain of drifting silt (Colin, Nov 29, 2026: prettier than a flat dark box). Feathered
      // edges where it meets the open water, lit from above, deepening toward the seabed.
      const open = (u: number) => this.wings.some((o) => o.unlocked && (Math.abs(o.u1 - u) < 1e-6 || Math.abs(o.u0 - u) < 1e-6));
      const featherL = open(wing.u0);
      const featherR = open(wing.u1);
      const haze = new FillGradient({
        type: 'linear', textureSpace: 'local',
        start: { x: 0, y: 0 }, end: { x: 1, y: 0 },
        colorStops: [
          ...(featherL ? [{ offset: 0, color: 'rgba(26,59,63,0)' }] : []),
          { offset: featherL ? 0.32 : 0, color: 'rgba(26,59,63,0.64)' },
          { offset: featherR ? 0.68 : 1, color: 'rgba(26,59,63,0.64)' },
          ...(featherR ? [{ offset: 1, color: 'rgba(26,59,63,0)' }] : []),
        ],
      });
      this.veils.push(haze);
      vl.rect(x0, 0, ww, h).fill(haze);
      const midU = (wing.u0 + wing.u1) / 2;
      const leftPct = midU * 100;
      plaques.push(`
        <div class="sanct-lock-plaque" data-midu="${midU.toFixed(4)}" style="left:${leftPct.toFixed(1)}%">
          <div class="sanct-lock-tag">${icon('lock')} Uncharted wing</div>
          <strong>${wing.name}</strong>
          <span>${wing.hint}</span>
        </div>
      `);
    }
    this.lockPlaquesEl.innerHTML = plaques.join('');

    // 5. Subtle riveted brass-and-glass aquarium frame bezel around the viewport edges.
    const vg = this.vignetteLayer.clear();
    vg.rect(0, 0, w, 12).fill({ color: 0x081316, alpha: 0.78 });
    vg.rect(0, h - 12, w, 12).fill({ color: 0x081316, alpha: 0.78 });
    vg.rect(0, 0, 12, h).fill({ color: 0x081316, alpha: 0.78 });
    vg.rect(w - 12, 0, 12, h).fill({ color: 0x081316, alpha: 0.78 });
    vg.roundRect(10, 10, w - 20, h - 20, 12).stroke({ color: 0xece8df, width: 1, alpha: 0.14 });
  }

  private buildReefShelter(w: number): void {
    const sb = this.shelterBounds();
    const baseL = this.floorY(sb.x0 - w * 0.012) + 16;
    const baseR = this.floorY(sb.x1 + w * 0.015) + 16;
    for (const old of this.shelterArt.removeChildren()) old.destroy();
    const archTex = getPropArt().decor.arch;
    if (archTex) {
      const spr = new Sprite(archTex);
      spr.anchor.set(0.5, 0.94);
      const span = sb.x1 - sb.x0 + 96;
      spr.scale.set(span / Math.max(1, archTex.width));
      spr.position.set(sb.cx, Math.max(baseL, baseR));
      spr.tint = 0x86a48e;
      spr.alpha = 0.96;
      this.shelterArt.addChild(spr);
      return;
    }

  }

  private syncTankContents(force = false): void {
    if (!this.save || !this.layout || this.activeTankId === null) return;
    const td = tankDataFor(this.save, this.activeTankId);
    const list = creaturesIn(this.save, this.activeTankId);
    const plants = this.activePlants(td);
    const decor = this.activeDecorList(td);
    const outSig = Object.entries(td.out ?? {}).map(([k, v]) => `${k}:${v}`).join(',');
    const sig = `${list.map((c) => `${c.id}:${c.stage}`).join(',')}|${plants.join(',')}|${decor.map((d) => `${d.id}@${d.nx.toFixed(2)},${d.ny.toFixed(2)},${d.flip}`).join(';')}|${outSig}`;
    if (!force && sig === this.lastSig) return;
    this.lastSig = sig;

    // 1. Sync placed biome flora clusters: shelter plants cluster in/around the Reef Shelter cove,
    // while open-water plants (kelp, seagrass) frame the sunlit open swimming lane.
    for (const p of this.plantNodes) destroyTree(p.node);
    this.plantNodes = [];
    const plantSpots: Record<PlantId, number[]> = {
      coral: [0.095, 0.145, 0.215],
      lumen: [0.115, 0.34, 0.62],
      bladder: [0.135, 0.36, 0.46],
      kelp: [0.225, 0.285, 0.41],
      grass: [0.205, 0.265, 0.345],
    };
    for (const [i, pid] of plants.entries()) {
      const spots = plantSpots[pid];
      for (let k = 0; k < spots.length; k++) {
        const node = drawPlant(pid);
        const u = Math.min(Math.max(0.06, spots[k]), Math.max(0.24, this.unlockedMaxU - 0.02));
        const px = this.cssW * u;
        const py = this.floorY(px) + 4;
        const sc = 1.65 + (k % 2) * 0.35;
        node.scale.set(sc);
        node.position.set(px, py);
        this.floraBack.addChild(node);
        this.plantNodes.push({ node, phase: i * 2.1 + k * 1.4 });
      }
    }

    // 2. Sync painted decorations (preserving drag positions in td.sanctuaryDecor).
    for (const d of this.placedDecor) {
      destroyTree(d.view);
      d.glow?.destroy();
    }
    this.placedDecor = [];
    for (const item of decor) {
      const built = drawDecor(item.id);
      const px = item.nx * this.cssW;
      const py = item.ny * this.cssH;
      const sc = 1.7;
      built.view.scale.set(item.flip ? -sc : sc, sc);
      built.view.position.set(px, py);
      this.decorLayer.addChild(built.view);
      if (built.glow) {
        built.glow.scale.set(sc);
        built.glow.position.set(px, py);
        this.fishGlow.addChild(built.glow);
      }
      this.placedDecor.push({ ...item, view: built.view, glow: built.glow });
    }

    // 3. Sync full-detail animated Critter rigs.
    const existing = new Map(this.swimmers.map((s) => [s.data.id, s]));
    const nextSwimmers: SwimFish[] = [];
    for (const c of list) {
      const old = existing.get(c.id);
      if (old && old.data.stage === c.stage) {
        old.data = c;
        nextSwimmers.push(old);
        existing.delete(c.id);
        continue;
      }
      const critter = new Critter(c.species, c.stage, c.id, traitsOf(c), true);
      const z = c.stage === 'egg' ? 0.12 : ((c.id * 0.6180339) % 1);
      critter.fog = z * 0.38;
      // Compact showcase scale so dozens of creatures fill the Sanctuary like a living reef!
      const sc = (c.stage === 'egg' ? 0.82 : 0.72) * (1 - z * 0.28);
      critter.view.scale.set(sc);
      critter.emissive.scale.set(sc);
      critter.glow.scale.set(sc);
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

    // 4. Sync clickable sparkling material drops from td.out!
    for (const dr of this.drops) destroyTree(dr.spr);
    this.drops = [];
    const pickups = getPropArt().pickups;
    let dIdx = 0;
    for (const [mat, qty] of Object.entries(td.out ?? {}) as [MaterialId, number][]) {
      const count = Math.min(4, Math.max(0, Math.floor(qty ?? 0)));
      for (let k = 0; k < count; k++) {
        const u = this.frameSpan() >= 1 ? 0.14 + ((dIdx * 0.23 + 0.09) % 0.72) : 0.06 + ((dIdx * 0.37 + 0.3) % 1) * (this.unlockedMaxU - 0.08);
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
    const unlockedMax = this.unlockedMaxU;
    const top = this.ceiling() / Math.max(1, this.cssH);
    const inFrame = (y0: number, y1: number) => {
      const lo = Math.max(y0, top);
      return { y0: lo, y1: Math.max(y1, lo + 0.08) };
    };
    const clampX = (x0: number, x1: number) => {
      const hi = Math.max(0.24, Math.min(x1, unlockedMax - 0.02));
      const lo = Math.min(x0, hi - 0.14);
      return { x0: Math.max(0.05, lo), x1: hi };
    };
    switch (sp) {
      case 'puffcap': return { ...clampX(0.18, 0.72), ...inFrame(0.16, 0.46) };
      case 'ray': return { ...clampX(0.16, 0.78), ...inFrame(0.22, 0.60) };
      case 'glowfin': return { ...clampX(0.055, 0.36), ...inFrame(0.36, 0.74) };
      case 'crab': return { ...clampX(0.08, 0.54), y0: 0.78, y1: 0.86, floor: true };
      case 'shrimp': return { ...clampX(0.08, 0.58), ...inFrame(0.44, 0.78) };
      case 'snail': return { ...clampX(0.10, 0.80), y0: 0.78, y1: 0.86, floor: true };
      case 'eel': return { ...clampX(0.08, 0.78), ...inFrame(0.52, 0.80) };
      case 'horse': return { ...clampX(0.20, 0.94), ...inFrame(0.26, 0.68) };
    }
  }

  private activePlants(td: ReturnType<typeof tankDataFor>): PlantId[] {
    const out: PlantId[] = [];
    for (const p of [td.plant, td.plant2, ...(td.sanctuaryPlants ?? [])]) {
      if (p && !out.includes(p)) out.push(p);
    }
    return out;
  }

  private activeDecorList(td: ReturnType<typeof tankDataFor>): { id: DecorId; nx: number; ny: number; flip: boolean }[] {
    if (td.sanctuaryDecor?.length) {
      return td.sanctuaryDecor.map((d) => ({ id: d.id, nx: d.x, ny: d.y, flip: !!d.flip }));
    }
    const base = td.decor ?? [];
    if (!base.length) return [];
    const seeded = base.map((id, i) => {
      const nx = 0.14 + ((i + 0.5) / base.length) * 0.72;
      const ny = (this.floorY(nx * this.cssW) - 4) / Math.max(1, this.cssH);
      return { id, nx, ny, flip: i % 2 === 1 };
    });
    td.sanctuaryDecor = seeded.map((d) => ({ id: d.id, x: d.nx, y: d.ny, flip: d.flip }));
    return seeded;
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

    // The header and Gather button count creatures. Deposits, transfers, releases and hatching
    // can happen outside this view (the Habitat Console, the care tick), so watch the population.
    const population = this.save?.creatures.map((c) => `${c.id}:${c.stage}:${c.tank}`).join() ?? '';
    if (population !== this.populationSig) {
      this.populationSig = population;
      // A newcomer can unlock its wing while the tank is open: repaint, and the camera eases wider.
      if (this.computeWings().some((wg, i) => wg.unlocked !== this.wings[i]?.unlocked)) {
        this.buildEnvironment(cssW, cssH);
        this.syncTankContents(true);
      }
      this.refreshHud();
    }

    // Refresh the inspector live when open so comfort & behavior feedback stays accurate.
    if (this.selectedFishId !== null && !this.inspectorEl.hidden && this.save) {
      this.inspClock += dt;
      if (this.inspClock >= 0.55) {
        this.inspClock = 0;
        const c = this.save.creatures.find((x) => x.id === this.selectedFishId);
        if (c) this.showInspector(c);
      }
    }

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
    // Gentle swaying kelp & planted biome flora.
    for (const blade of this.blades) {
      blade.spr.rotation = blade.lean + Math.sin(this.time * 0.91 + blade.phase) * 0.065;
    }
    for (const k of this.kelpStalks) {
      k.spr.rotation = -Math.PI / 2 + Math.sin(this.time * 1.15 + k.phase) * k.amp;
    }
    for (const p of this.plantNodes) {
      p.node.skew.x = Math.sin(this.time * 1.4 + p.phase) * 0.06;
    }

    // Update drifting food flakes.
    const nextFoods: FoodFlake[] = [];
    for (const f of this.foods) {
      f.life -= dt;
      if (f.life <= 0) continue;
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

    // The Play tray's counts change as creatures rest; refresh it now and then.
    if (Math.floor(this.time / 2) !== Math.floor((this.time - dt) / 2)) {
      if (this.tool === 'lure') this.renderLureTray();
      else if (this.tool === 'breed') this.renderBreedTray();
      else if (this.tool === 'play') this.renderTreatTray();
    }
    // Kestrel's lure follows the pointer (on touch screens, only while a finger is down).
    const lureWas = this.lure.on;
    this.lure.on = this.tool === 'lure' && this.pointer.active && (this.pointer.down || this.pointerMouse);
    if (this.lure.on) {
      const tx = this.pointer.x;
      const ty = Math.min(this.floorY(this.pointer.x) - 20, Math.max(70, this.pointer.y));
      if (!lureWas) {
        this.lure.x = tx;
        this.lure.y = ty;
      }
      const k = Math.min(1, dt * 9);
      const mx = (tx - this.lure.x) * k;
      const my = (ty - this.lure.y) * k;
      this.lure.x += mx;
      this.lure.y += my;
      this.lure.speed += (Math.hypot(mx, my) / Math.max(dt, 1e-3) - this.lure.speed) * Math.min(1, dt * 6);
    } else this.lure.speed = 0;

    // Update full-detail swimming creatures!
    const w = this.cssW;
    const h = this.cssH;
    const ceil = this.ceiling();
    const right = w * this.frameSpan();
    const tdNow = this.save && this.activeTankId !== null ? tankDataFor(this.save, this.activeTankId) : null;
    const sb = this.shelterBounds();
    const ob = this.openBounds();
    const activeNonEggs = this.swimmers.filter((q) => q.data.stage !== 'egg');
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
        s.critter.update(dt, this.time, s.x + wob, s.y, 0, 0, { vigour: 1, sick: 0 });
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
        s.critter.update(dt, this.time, s.x, s.y, s.vx, s.vy, { vigour: 1, sick: 0, notice: 1, curious: 1, feeding: 0 });
        continue;
      }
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
      // Kestrel's lure: creatures with energy to play chase it (shy puffcaps only come to a still one).
      let lureHere = false;
      if (!targetFood && this.lure.on && this.save && playWait(this.save, s.data) <= 0) {
        const ldx = this.lure.x - s.x;
        const ld = Math.hypot(ldx, this.lure.y - s.y);
        const shy = s.data.species === 'puffcap';
        if (ld < 320 && (!shy || this.lure.speed < 45)) {
          lureHere = true;
          s.behavior = 'play';
          s.restTimer = 0;
          s.tx = this.lure.x + Math.cos(this.time * 2 + s.phase) * 18;
          s.ty = zone.floor ? this.floorY(this.lure.x) - 10 : Math.min(this.floorY(this.lure.x) - 28, this.lure.y + 14);
          s.notice = 1;
          curious = 1;
          const close = zone.floor ? Math.abs(ldx) < 70 : ld < 72;
          const lively = shy ? this.lure.speed < 45 : this.lure.speed > 55;
          const t = Math.max(0, (this.chase.get(s.data.id) ?? 0) + (close && lively ? dt : -dt * 0.6));
          this.chase.set(s.data.id, t);
          if (t >= PLAY_TIME) this.finishPlay(s);
        }
      }
      if (!lureHere && this.chase.has(s.data.id)) {
        const t = (this.chase.get(s.data.id) ?? 0) - dt * 0.6;
        if (t <= 0) this.chase.delete(s.data.id);
        else this.chase.set(s.data.id, t);
      }
      let playerNear = false;
      if (lureHere) {
        // (steering set above)
      } else if (targetFood) {
        s.behavior = 'feeding';
        s.restTimer = 0;
        s.tx = targetFood.x;
        s.ty = targetFood.y;
        s.notice = 1;
        if (bestFd < 24) {
          const kind = targetFood.kind;
          targetFood.life = 0;
          s.feeding = 1;
          // P10: bites are only for show. dropFood already charged the drop and applied its one
          // effect, so a bite never adds food, comfort or a second treat effect.
          const res = targetFood.res;
          if (res === 'grew') this.spawnPops(s.x, s.y - 10, 9, 0x92f4a8);
          else if (res === 'tonic') this.spawnPops(s.x, s.y - 10, 11, 0xfff0b2);
          else if (res === 'nudged' || res === 'made') this.spawnPops(s.x, s.y - 10, res === 'made' ? 16 : 9, 0xffc66e);
          else this.spawnPops(s.x, s.y - 10, kind === 'flakes' ? 6 : 3, kind === 'flakes' ? 0x9ef5d0 : 0xc8d4d0);
          this.hooks.onSound('bubble');
        }
      } else if (this.pointer.active && this.tool === 'play') {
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

      if (!targetFood && !lureHere && !playerNear && (s.retarget <= 0 || Math.hypot(s.tx - s.x, s.ty - s.y) < 34)) {
        // Habitat preference behavior: when its preferred plant is present, strongly favor its preferred space
        // (Reef Shelter cove vs. sunlit Open Swimming Area), with calm rests in shelter and unhurried open-lane sweeps.
        const fav = this.favoriteDecorFor(s.data.species);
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
        } else if (fav && roll < 0.30) {
          s.tx = Math.max(52, Math.min(right - 52, fav.view.x + (Math.random() - 0.5) * 68));
          s.ty = zone.floor ? this.floorY(s.tx) - 10 : Math.max(ceil + 10, Math.min(this.floorY(s.tx) - 24, fav.view.y - 26 - Math.random() * 44));
          s.behavior = hasPrefPlant ? (spDef.habitat === 'shelter' ? 'shelter' : 'open') : 'roaming';
          s.retarget = 5.0 + Math.random() * 5.0;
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
      } else if (!targetFood && !lureHere && !playerNear && s.feeding <= 0.05) {
        if (s.behavior === 'foraging' || s.behavior === 'gasping') {
          // Keep showing the need until the next cast; it clears once fed or the water is clean.
        } else if (hasPrefPlant && spDef.habitat === 'shelter' && inShelterNow) s.behavior = 'shelter';
        else if (hasPrefPlant && spDef.habitat === 'open' && inOpenNow) s.behavior = 'open';
        else if (!hasPrefPlant) s.behavior = 'roaming';
      }

      if (coveCount > SHELTER_ROOM && inShelterNow && !targetFood && !lureHere && !playerNear && !inCove(s.tx, s.ty)) {
        s.restTimer = 0;
        s.behavior = 'roaming';
        s.vx += 36 * dt;
      }
      const dx = s.tx - s.x;
      const dy = s.ty - s.y;
      const dist = Math.hypot(dx, dy) || 1;
      const resting = s.restTimer > 0 && !targetFood && !lureHere && !playerNear;
      const accel = targetFood || lureHere ? 150 : resting ? 18 : zone.floor ? 42 : 46;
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
      const maxSp = targetFood ? 140 : lureHere ? (zone.floor ? 82 : 145) : resting ? 20 : needy ? 30 : s.data.species === 'puffcap' ? 34 : zone.floor ? 42 : 66;
      const sp = Math.hypot(s.vx, s.vy);
      if (sp > maxSp) {
        s.vx *= maxSp / sp;
        s.vy *= maxSp / sp;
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
      // P10: dirty water and sickness dim it too (creatures.vigour), not only hunger and comfort.
      const glow = this.save ? Math.min(comfortVigour, vigour(this.save, s.data) / (s.data.stage === 'grown' ? 1 : 0.8)) : comfortVigour;
      s.critter.update(dt, this.time, s.x, s.y, s.vx, s.vy, {
        vigour: Math.max(0.3, glow),
        sick: s.data.sickness > 0 ? 0.6 : 0,
        notice: s.notice,
        curious,
        feeding: s.feeding,
        size: 0.86 + s.z * 0.22,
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
    // Silt drifting slowly down through the curtains over the uncharted wings.
    for (const wing of this.wings) {
      if (wing.unlocked) continue;
      const x0 = w * wing.u0;
      const ww = w * (wing.u1 - wing.u0);
      for (let i = 0; i < 26; i++) {
        const seed = i * 37.7 + wing.u0 * 100;
        const u = (this.time * (0.012 + (i % 5) * 0.004) + seed * 0.013) % 1;
        const mx = x0 + ((seed * 7.3) % ww) + Math.sin(this.time * 0.6 + seed) * 10;
        const my = u * h;
        fx.circle(mx, my, 1.2 + (i % 3) * 0.8).fill({ color: 0xcfe2dc, alpha: Math.sin(u * Math.PI) * 0.32 });
      }
    }



    // Render PowerWash-style organic algae & mineral biofilm smudges (wiped cleanly in Scrub Glass mode!).
    // Algae on the glass: ragged clusters of small smudges, heavier toward the frame. Only as much as the water is dirty.
    const vis = this.tool === 'scrub' ? 0.5 : 0.28;
    for (const al of this.algae) {
      if (al.alpha <= 0.02) continue;
      for (const b of al.blobs) {
        fx.circle(al.x + b.dx, al.y + b.dy, b.r).fill({ color: al.color, alpha: al.alpha * vis * 0.55 });
      }
      fx.circle(al.x, al.y, al.r * 0.34).fill({ color: 0x2f5a3a, alpha: al.alpha * vis * 0.45 });
    }
    if (this.tool === 'scrub' && this.pointer.active) {
      // PowerWash sponge ring cursor with active foam sheen!
      const r = this.reach(this.pointer.down ? 44 : 38);
      fx.circle(this.pointer.x, this.pointer.y, r).fill({ color: 0xd8fff8, alpha: this.pointer.down ? 0.14 : 0.06 })
        .stroke({ color: 0xb8f8e8, width: 2.5, alpha: 0.85 });
    }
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
      fx.circle(f.x, f.y, f.size).fill({ color: col, alpha: Math.min(1, f.life * 0.5) });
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

    // Egg hatch-progress halos + Pair & Breed partner highlight rings!
    const breedFirst = this.breedFirstId !== null ? this.swimmers.find((s) => s.data.id === this.breedFirstId) : null;
    for (const s of this.swimmers) {
      if (s.data.stage === 'egg') {
        const prog = Math.max(0.06, Math.min(1, s.data.growth));
        const ready = prog >= 0.75;
        const pulse = 0.6 + 0.4 * Math.sin(this.time * (ready ? 7 : 3.2) + s.phase);
        fx.circle(s.x, s.y, 22).stroke({ color: 0xffe08a, width: 1.5, alpha: 0.25 });
        fx.moveTo(s.x, s.y - 22).arc(s.x, s.y, 22, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2)
          .stroke({ color: ready ? 0x9ef5c8 : 0xffd670, width: 3.2, alpha: 0.72 + 0.28 * pulse, cap: 'round' });
      } else if (this.tool === 'breed' && s.data.stage === 'grown') {
        if (s.data.id === this.breedFirstId) {
          fx.circle(s.x, s.y, 34 + Math.sin(this.time * 6) * 3).stroke({ color: 0xffa6be, width: 2.8, alpha: 0.92 });
        } else if (breedFirst && s.data.species === breedFirst.data.species) {
          fx.circle(s.x, s.y, 30 + Math.sin(this.time * 5 + s.phase) * 3).stroke({ color: 0xffd278, width: 2.2, alpha: 0.8 });
        } else if (!breedFirst && s.data.fed >= 0.55) {
          fx.circle(s.x, s.y, 26).stroke({ color: 0xffe49c, width: 1.3, alpha: 0.36 });
        }
      }
    }

    // Pair & Breed: a soft pink thread between each courting pair.
    if (this.tool === 'breed' && this.save && this.activeTankId !== null) {
      for (const sp of SPECIES_ORDER) {
        const pair = chosenPair(this.save, this.activeTankId, sp);
        if (!pair) continue;
        const a = this.swimmers.find((q) => q.data.id === pair[0].id);
        const b = this.swimmers.find((q) => q.data.id === pair[1].id);
        if (!a || !b) continue;
        const mx = (a.x + b.x) / 2;
        const my = Math.min(a.y, b.y) - 40;
        fx.moveTo(a.x, a.y).quadraticCurveTo(mx, my, b.x, b.y).stroke({ color: 0xffa6be, width: 2, alpha: 0.5 });
        fx.circle(mx, (a.y + b.y) / 2 - 20 + Math.sin(this.time * 3) * 3, 4).fill({ color: 0xffb8c6, alpha: 0.85 });
      }
    }

    // Kestrel's lure: a brass bob with a glowing glass bead on a fine line from above, and each chaser's progress.
    if (this.lure.on) {
      const lx = this.lure.x;
      const ly = this.lure.y;
      fx.moveTo(lx + Math.sin(this.time * 1.3) * 6, 0).lineTo(lx, ly - 14).stroke({ color: 0xe8dcb8, width: 1.2, alpha: 0.55 });
      fx.circle(lx, ly, 30 + Math.sin(this.time * 5) * 4).fill({ color: 0xffe9a8, alpha: 0.12 });
      fx.circle(lx, ly, 13).fill({ color: 0xffeeb0, alpha: 0.88 }).stroke({ color: 0x8a6424, width: 2.5 });
      fx.circle(lx - 3.5, ly - 3.5, 4).fill({ color: 0xffffff, alpha: 0.9 });
      fx.moveTo(lx - 7, ly - 14).lineTo(lx + 7, ly - 14).stroke({ color: 0xb08a3c, width: 4, cap: 'round' });
      fx.moveTo(lx, ly + 13).bezierCurveTo(lx - 12, ly + 26, lx - 5, ly + 38, lx - 15 + Math.sin(this.time * 6) * 5, ly + 46)
        .stroke({ color: 0xf2b8c6, width: 3, alpha: 0.8, cap: 'round' });
    }
    for (const [id, t] of this.chase) {
      const sw = this.swimmers.find((q) => q.data.id === id);
      if (!sw || t <= 0.05) continue;
      const pr = Math.min(1, t / PLAY_TIME);
      const ry = sw.y - 34;
      fx.circle(sw.x, ry, 9).fill({ color: 0x0c1c20, alpha: 0.45 });
      fx.moveTo(sw.x, ry - 9).arc(sw.x, ry, 9, -Math.PI / 2, -Math.PI / 2 + pr * Math.PI * 2).stroke({ color: 0xffa6be, width: 3, alpha: 0.95, cap: 'round' });
    }

    // Render glowing geography snap-sockets whenever Arrange Decor mode is active!
    if (this.tool === 'decor') {
      const pulse = 0.55 + 0.45 * Math.sin(this.time * 4.5);
      for (const sk of this.sockets) {
        if (!sk.unlocked) continue;
        const occ = this.socketOccupied(sk, this.draggingDecor?.id);
        const hovered = this.hoverSocket?.id === sk.id;
        if (occ && !hovered) continue;
        const col = hovered ? 0xffe488 : 0x9ef5d8;
        const alpha = hovered ? 0.95 : 0.42 + pulse * 0.28;
        fx.ellipse(sk.x, sk.y - 2, hovered ? 36 : 26, hovered ? 9 : 6.5)
          .fill({ color: col, alpha: hovered ? 0.26 : 0.12 })
          .stroke({ color: col, width: hovered ? 2.6 : 1.6, alpha });
        if (hovered) {
          fx.moveTo(sk.x - 7, sk.y - 18).lineTo(sk.x, sk.y - 10).lineTo(sk.x + 7, sk.y - 18)
            .stroke({ color: 0xfff0b2, width: 2.2, alpha: 0.95, cap: 'round', join: 'round' });
        }
      }
    }

    // Subtle selection ring around inspected creature or dragged decoration.
    if (this.selectedFishId !== null) {
      const sel = this.swimmers.find((s) => s.data.id === this.selectedFishId);
      if (sel && this.save) {
        // The selected creature's happiness ring, as in the console and the inspector.
        const r = 34 + Math.sin(this.time * 5) * 2;
        const v = sel.data.stage === 'egg' ? 1 : contentment(this.save, sel.data).value;
        const col = v >= 0.85 ? 0xa9c7a1 : v >= 0.5 ? 0xd8c9a6 : 0xdc9a7e;
        fx.circle(sel.x, sel.y, r).stroke({ color: 0xffffff, width: 3, alpha: 0.16 });
        fx.moveTo(sel.x, sel.y - r).arc(sel.x, sel.y, r, -Math.PI / 2, -Math.PI / 2 + v * Math.PI * 2).stroke({ color: col, width: 3, alpha: 0.9, cap: 'round' });
      }
    }
    if (this.draggingDecor) {
      fx.circle(this.draggingDecor.view.x, this.draggingDecor.view.y - 24, 42)
        .stroke({ color: 0x9ef5d8, width: 2.2, alpha: 0.85 });
    }
  }

  private spawnPops(x: number, y: number, n: number, color: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 25 + Math.random() * 65;
      this.pops.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, life: 0.55 + Math.random() * 0.4, max: 0.95, color, size: 2.2 + Math.random() * 2.2 });
    }
  }

  private refreshHud(): void {
    if (!this.save || !this.layout || this.activeTankId === null) return;
    const list = creaturesIn(this.save, this.activeTankId);
    const eggs = list.filter((c) => c.stage === 'egg').length;
    const h = tankHarmony(this.save, this.activeTankId);
    const stars = '★'.repeat(h.stars) + '☆'.repeat(Math.max(0, 5 - h.stars));
    this.topStatsEl.innerHTML = `
      <span class="sanct-stars" title="Harmony: the tank's score">${stars}</span>
      <span>${list.length - eggs} creature${list.length - eggs === 1 ? '' : 's'}${eggs > 0 ? ` · ${eggs} egg${eggs === 1 ? '' : 's'}` : ''}</span>
      ${h.nextTip ? `<span class="sanct-tip">${h.nextTip}</span>` : ''}
    `;
    const otherFish = this.save.creatures.filter((c) => c.tank !== this.activeTankId).length;
    const gatherBtn = this.hudEl.querySelector<HTMLButtonElement>('[data-act="gather"]')!;
    gatherBtn.hidden = otherFish === 0;
    if (otherFish > 0) gatherBtn.innerHTML = `${icon('gather')}<span>Gather all (${otherFish})</span>`;
  }

  private socketOccupied(sk: DecorSocket, ignoreId?: DecorId): boolean {
    return this.placedDecor.some((d) => d.id !== ignoreId && Math.hypot(d.view.x - sk.x, d.view.y - sk.y) < 22);
  }

  private nearestOpenSocket(x: number, y: number, ignoreId?: DecorId): DecorSocket | null {
    let best: DecorSocket | null = null;
    let bestD = Infinity;
    for (const sk of this.sockets) {
      if (!sk.unlocked || this.socketOccupied(sk, ignoreId)) continue;
      const d = Math.hypot(sk.x - x, sk.y - y);
      if (d < bestD) {
        bestD = d;
        best = sk;
      }
    }
    return best;
  }

  private seedAlgae(): void {
    this.algae = [];
    this.scrubCelebrated = false;
    if (!this.save || this.activeTankId === null) return;
    const td = tankDataFor(this.save, this.activeTankId);
    this.scrubStartWater = td.water;
    const dirt = glassDirt(this.save, this.activeTankId);
    const count = Math.round(dirt * 46);
    const tones = [0x4c7c4e, 0x5d8e56, 0x3e6e58, 0x6a965c];
    // Spread over the framed glass, at sizes that keep their old look on screen when the frame is close.
    const f = this.frameBox();
    const k = Math.min(1, this.frameSpan() * 1.7);
    for (let i = 0; i < count; i++) {
      const perimeter = i < count * 0.72;
      let x: number;
      let y: number;
      if (perimeter) {
        const edge = i % 4;
        x = edge === 0 ? (28 + Math.random() * 165) * k : edge === 1 ? f.w - (28 + Math.random() * 165) * k : 70 * k + Math.random() * (f.w - 140 * k);
        y = edge === 2 ? (55 + Math.random() * 125) * k : edge === 3 ? f.h - (70 + Math.random() * 145) * k : 90 * k + Math.random() * (f.h - 180 * k);
      } else {
        x = 140 * k + Math.random() * (f.w - 280 * k);
        y = 120 * k + Math.random() * (f.h - 250 * k);
      }
      y += f.top;
      const ma = 0.65 + Math.random() * 0.35;
      const r = (22 + Math.random() * 34) * k;
      const blobs = Array.from({ length: 7 + Math.floor(Math.random() * 6) }, () => {
        const a = Math.random() * Math.PI * 2;
        const d = Math.random() * r * 0.85;
        return { dx: Math.cos(a) * d, dy: Math.sin(a) * d * 0.8, r: r * (0.16 + Math.random() * 0.26) };
      });
      this.algae.push({ x, y, r, alpha: ma, maxAlpha: ma, color: tones[i % tones.length], blobs });
    }
    this.updateScrubMeter();
  }

  private cleanPercent(): number {
    if (!this.algae.length) return 100;
    let total = 0;
    let left = 0;
    for (const al of this.algae) {
      total += al.maxAlpha;
      left += al.alpha;
    }
    if (total <= 0.01) return 100;
    return Math.min(100, Math.round((1 - left / total) * 100));
  }

  private updateScrubMeter(): void {
    const show = this.tool === 'scrub';
    this.scrubBarEl.hidden = !show;
    if (!show) return;
    const pct = this.cleanPercent();
    this.scrubBarEl.innerHTML = `
      <span>${icon('scrub')} ${this.algae.length ? 'Clean glass' : 'The glass is spotless'}</span>
      <div class="sanct-scrub-track"><i style="width:${pct}%"></i></div>
      <strong>${pct}%</strong>
    `;
  }

  private favoriteDecorFor(sp: CreatureData['species']): PlacedDecorItem | undefined {
    const prefs: Record<CreatureData['species'], DecorId[]> = {
      crab: ['helmet', 'anchor', 'chest', 'wheel'],
      eel: ['arch', 'coralarch', 'amphora', 'cairn'],
      horse: ['kelplantern', 'lantern', 'coralarch', 'belljar'],
      glowfin: ['chest', 'amphora', 'bell', 'astrolabe'],
      shrimp: ['driftwood', 'clam', 'cairn', 'floats'],
      snail: ['cairn', 'driftwood', 'anchor', 'amphora'],
      puffcap: ['floats', 'bell', 'kelplantern'],
      ray: ['arch', 'wheel', 'clam'],
    };
    const want = prefs[sp];
    const matches = this.placedDecor.filter((d) => want.includes(d.id));
    if (!matches.length) return undefined;
    return matches[Math.floor(Math.random() * matches.length)];
  }

  private toggleZen(): void {
    this.zenMode = !this.zenMode;
    this.hudEl.classList.toggle('zen', this.zenMode);
    const exitBtn = this.hudEl.querySelector<HTMLButtonElement>('.sanct-zen-exit')!;
    exitBtn.hidden = !this.zenMode;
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
    this.trayEl.innerHTML = `<span class="sanct-lure-stat" title="Each drop costs 1 kelp fibre">${icon('flakes')} <b>${fibre}</b> fibre · 1 per drop</span>` + opts.map((o) => {
      const n = helps(o.id);
      return `<button type="button" class="sanct-chip ${this.treat === o.id ? 'on' : ''}${n && fibre ? '' : ' dim'}" data-treat="${o.id}" title="${o.tip} · 1 kelp fibre">${icon(o.icon)}<span>${o.label} <small>1 fibre · ${n ? `${n} ready` : 'none ready'}</small></span></button>`;
    }).join('');
  }

  private syncToolbar(): void {
    this.hudEl.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === this.tool);
    });
    const hint = this.hudEl.querySelector<HTMLElement>('[data-role="hint"]')!;
    if (this.tool === 'play') {
      hint.textContent = 'Tap the water to drop food (1 kelp fibre) · tap a creature to hand-feed it free';
      this.renderTreatTray();
      this.trayEl.hidden = false;
    } else if (this.tool === 'lure') {
      hint.textContent = 'Lead the lure; a creature that keeps close learns to trust Kestrel';
      this.renderLureTray();
      this.trayEl.hidden = false;
    } else if (this.tool === 'scrub') {
      hint.textContent = this.algae.length
        ? 'Sweep away the algae · at 100% the water stays clean longer'
        : 'The glass is clean';
      this.trayEl.hidden = true;
    } else if (this.tool === 'breed') {
      hint.textContent = this.breedFirstId !== null
        ? 'Now pick its partner'
        : 'Pick two grown creatures of one species to court';
      this.renderBreedTray();
      this.trayEl.hidden = false;
    } else if (this.tool === 'jar') {
      this.renderJarTray();
      this.trayEl.hidden = false;
    } else if (this.tool === 'decor') {
      hint.textContent = 'Drag decor onto a glowing ledge · right-click to flip';
      this.renderDecorTray();
      this.trayEl.hidden = false;
    } else {
      const gift = this.save ? pendingPlant(this.save) : null;
      hint.textContent = gift ? `Tap ${PLANTS[gift].name} to plant your free cutting` : 'Plant what each species likes';
      this.renderFloraTray();
      this.trayEl.hidden = false;
    }
    this.markFloraGift();
    this.updateScrubMeter();
    hint.classList.add('flash');
    window.clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => hint.classList.remove('flash'), 5000);
  }

  /** P10e: the Flora tool glows while the free cutting waits to be planted. */
  private markFloraGift(): void {
    this.hudEl.querySelector('.sanct-tool[data-tool="flora"]')?.classList.toggle('reward', !!this.save && !!pendingPlant(this.save));
  }

  /** The Jar tool's tray (Dec 2, 2026): what the jar holds, and putting it into this tank. */
  private renderJarTray(): void {
    const held = this.hooks.jarLabel();
    this.hudEl.querySelector<HTMLElement>('[data-role="hint"]')!.textContent = held
      ? 'Choose “Put it in the tank” to settle your catch.' : 'Tap a creature to carry it in the jar';
    this.trayEl.innerHTML = held
      ? `<span class="sanct-lure-stat">${icon('jar')} ${held}</span><button type="button" class="sanct-chip" data-act="from-jar">Put it in the tank</button>`
      : '<div class="sanct-tray-empty">The jar is empty. Tap a creature to carry it.</div>';
  }

  /** The Pair & Breed tray: each courting pair and how long until its egg. */
  private renderBreedTray(): void {
    if (!this.save || !this.layout || this.activeTankId === null) return;
    const hatch = hatcheries(this.layout).length > 0;
    const rows = SPECIES_ORDER.map((sp) => {
      const pair = chosenPair(this.save!, this.activeTankId!, sp);
      if (!pair) return '';
      return `<span class="sanct-lure-stat">${icon('breed')} <b>${creatureName(pair[0])} & ${creatureName(pair[1])}</b>: egg in about ${breedMinutes(this.save!, this.activeTankId!, sp, hatch)} min</span>`;
    }).filter(Boolean);
    this.trayEl.innerHTML = rows.length ? rows.join('') : '<div class="sanct-tray-empty">No courting pairs yet.</div>';
  }

  /** The Play tool's tray: who knows Kestrel, and who has the energy to play. */
  private renderLureTray(): void {
    if (!this.save || this.activeTankId === null) return;
    const here = creaturesIn(this.save, this.activeTankId).filter((c) => c.stage !== 'egg');
    const knows = here.filter((c) => (c.bond ?? 0) >= KNOWS_KESTREL).length;
    const ready = here.filter((c) => playWait(this.save!, c) <= 0).length;
    this.trayEl.innerHTML = here.length
      ? `<span class="sanct-lure-stat">♥ <b>${knows}</b> of ${here.length} know Kestrel</span><span class="sanct-lure-stat">${icon('lure')} <b>${ready}</b> ready to play</span>`
      : '<div class="sanct-tray-empty">No one here to play with yet.</div>';
  }

  /** A creature chased the lure to the end: bond, a happy leap, and a word about it. */
  private finishPlay(s: SwimFish): void {
    this.chase.delete(s.data.id);
    if (!this.save) return;
    const res = playWith(this.save, s.data);
    if (!res) return;
    s.vy -= 140;
    this.spawnPops(s.x, s.y - 14, 16, 0xffa6be);
    this.spawnPops(s.x, s.y - 14, 8, 0xffe490);
    this.hooks.onSound('pickup');
    const name = creatureName(s.data);
    if (res.knowsNow) this.hooks.onToast(`♥ ${name} knows Kestrel now! It's more content, and pairs from it get better odds of rare young.`);
    else
      this.hooks.onToast(`♥ ${name} played with the lure (trust ${Math.round(res.bond * 100)}%)`, {
        group: 'play',
        item: name,
        summary: (it) => `♥ ${it.slice(0, -1).join(', ')} and ${it[it.length - 1]} played with the lure`,
      });
    this.hooks.onSave();
    if (this.tool === 'lure') this.renderLureTray();
    if (this.selectedFishId === s.data.id) this.showInspector(s.data);
  }

  private renderDecorTray(): void {
    if (!this.save || !this.layout || this.activeTankId === null) return;
    const td = tankDataFor(this.save, this.activeTankId);
    const spare = this.save.decor ?? {};
    const placedIds = new Set((td.sanctuaryDecor ?? []).map((d) => d.id));
    const available = DECOR_ORDER.filter((id) => placedIds.has(id) || (spare[id] ?? 0) > 0);
    const slots = decorSlots(this.save, this.layout, this.activeTankId);
    if (!available.length) {
      this.trayEl.innerHTML = `<div class="sanct-tray-empty">No decorations unlocked yet — earn them from the Collection Book, Linnea, or the Supply Buoy (EX-1)!</div>`;
      return;
    }
    this.trayEl.innerHTML = available.map((id) => {
      const placed = placedIds.has(id);
      return `<button type="button" class="sanct-chip ${placed ? 'on' : ''}" data-decor="${id}">
        ${placed ? '✓ ' : '+ '}${DECOR[id].name}
      </button>`;
    }).join('') + `<span class="sanct-slot-pill">${placedIds.size}/${slots} placed</span>`;
  }

  private renderFloraTray(): void {
    if (!this.save || this.activeTankId === null) return;
    const td = tankDataFor(this.save, this.activeTankId);
    this.trayEl.innerHTML = PLANT_ORDER.map((pid) => {
      const has = tankHasPlant(td, pid);
      const def = PLANTS[pid];
      const cuttings = this.save!.cuttings[pid] ?? 0;
      const costTxt = cuttings > 0
        ? `free cutting${cuttings > 1 ? ` ×${cuttings}` : ''}`
        : Object.entries(def.cost).map(([m, n]) => `${n} ${MATERIALS[m as MaterialId].name.toLowerCase()}`).join(', ');
      return `<button type="button" class="sanct-chip ${has ? 'on' : ''}${pendingPlant(this.save!) === pid && !has ? ' reward' : ''}" data-flora="${pid}" ${has ? 'disabled' : ''}>
        ${has ? '✓ ' : '+ '}${def.name}${has ? '' : ` (${costTxt})`}
      </button>`;
    }).join('');
  }

  private showInspector(c: CreatureData, firstTreat = false): void {
    this.selectedFishId = c.id;
    this.markFloraGift();
    const sp = SPECIES[c.species];
    const gift = this.save && c.stage !== 'egg' && pendingPlant(this.save) === sp.plant ? PLANTS[sp.plant].name : null;
    const tr = traitsOf(c);
    const col = COLOURS[c.species][tr.colour];
    const pat = PATTERNS[c.species][tr.pattern];
    const mood = this.save && c.stage !== 'egg' ? contentment(this.save, c) : null;
    const ct = this.save && this.layout && c.stage !== 'egg' ? comfortTarget(this.save, this.layout, c) : null;
    const sw = this.swimmers.find((q) => q.data.id === c.id);
    const welcome = this.save?.tips.includes('first-meal-pending') && c.stage !== 'egg';
    const comfortPct = Math.round(c.comfort * 100);
    const targetPct = ct ? Math.round(ct.target * 100) : comfortPct;
    const floraNote = ct?.notes[0] ?? null;
    const needs = ct?.notes.slice(1).filter((n) => !n.good) ?? [];
    // Power is the last diagnostic added by comfortTarget and affects the whole tank.
    if (needs.length && this.layout && !this.layout.powered.has(c.tank)) needs.unshift(needs.pop()!);
    const habitGood = ct ? ct.target >= COMFORT_HAPPY : true;
    const why = this.save && this.layout ? careExplain(this.save, this.layout, c) : null;
    const handWait = this.save ? handFeedWait(this.save, c) : 0;
    const behaviorText = sw
      ? {
          shelter: 'Resting in the reef shelter',
          open: 'Gliding through the open swim lane',
          curious: (c.bond ?? 0) >= KNOWS_KESTREL ? 'Greeting Kestrel at the glass' : 'Watching Kestrel curiously',
          feeding: 'Darting in for a treat',
          play: 'Chasing Kestrel’s lure',
          roaming: habitGood ? 'Cruising the Sanctuary' : `Unsettled — wants ${PLANTS[sp.plant].name.toLowerCase()}`,
          foraging: 'Hungry: nosing the sand for scraps',
          gasping: 'Gulping at the surface: the water is dirty',
        }[sw.behavior]
      : '';
    this.inspectorEl.hidden = false;
    // Dock the inspector on the opposite side of the inspected creature so it stays unobstructed.
    const swScreenX = sw ? this.tankToScreen(sw.x, sw.y).x : this.screenW * 0.5;
    this.inspectorEl.classList.toggle('insp-right', !!welcome || swScreenX < this.screenW * 0.48);
    const previousNeeds = this.inspectorEl.querySelector('.sanct-insp-habitat');
    const scrollTop = previousNeeds?.getAttribute('data-resident') === String(c.id) ? previousNeeds.scrollTop : 0;
    this.inspectorEl.innerHTML = `
      ${welcome ? '<strong class="sanct-welcome">Kestrel’s first resident</strong>' : firstTreat ? '<strong class="sanct-welcome">Treat accepted ♥</strong>' : ''}
      <div class="sanct-insp-head">
        <strong>${creatureName(c)}</strong>
        <span>${sp.name} · ${c.stage}</span>
        <button type="button" class="sanct-insp-x" data-act="insp-close">✕</button>
      </div>
      <div class="sanct-insp-sub">${col}, ${pat}${tr.radiant ? ' · ✨ Radiant' : ''}${tr.choir ? ' · ✦ Choir-touched' : ''}</div>
      ${mood ? `<div class="sanct-insp-happy">${happyRing(mood.value, 34, true)}<span><b style="color:${happyColour(mood.value)}">${mood.label}</b>${(c.bond ?? 0) >= KNOWS_KESTREL ? ' · knows Kestrel ♥' : ''}</span></div>` : ''}
      ${ct ? `<div data-resident="${c.id}" class="sanct-insp-habitat ${habitGood ? 'good' : 'need'}"><span>${floraNote ? (floraNote.good ? '✓ ' : '✗ ') + floraNote.text : ''}</span>${needs.map(n => `<span class="insp-need">✗ ${n.text}</span>`).join('')}<small>Comfort ${comfortPct}%${targetPct !== comfortPct ? ` → ${targetPct}%` : ''} · ${behaviorText}</small></div>` : ''}
      ${gift ? `<button type="button" class="sanct-chip sanct-gift reward" data-tool="flora">${icon('flora')}<span>Plant your free ${gift.toLowerCase()} <small>Open Flora · it raises comfort</small></span></button>` : ''}
      ${why ? `<div class="sanct-care-why">⏸ ${why.text}<small>${why.fix}</small></div>` : ''}
      ${this.save && c.stage !== 'egg' ? `<div class="sanct-insp-bars">Trust ${Math.round(Math.min(1, c.bond ?? 0) * 100)}% · ${playWait(this.save, c) > 0 ? `resting after play (${playWait(this.save, c)} s)` : 'ready to play'} · ${treatWait(this.save, c) > 0 ? `special treat in ${treatWait(this.save, c)} s` : 'ready for a special treat'}</div>` : ''}
      ${c.stage !== 'egg' ? `<div class="sanct-insp-btns">
        <button type="button" class="sanct-chip${welcome ? ' on' : ''}" data-act="treat"${handWait ? ` disabled title="Still nibbling the last treat"` : ''}>${icon('treat')}<span>${welcome ? 'Hand-feed a free first meal' : handWait ? `Hand-feed again in ${handWait} s` : 'Hand-feed a treat'} <small>${welcome ? 'free' : (c.bond ?? 0) >= 1 ? 'free · full trust' : `free · trust +${Math.round(Math.min(BOND_PER_FEED, 1 - (c.bond ?? 0)) * 100)}%`}</small></span></button>
      </div>` : ''}
    `;
    if (scrollTop) this.inspectorEl.querySelector('.sanct-insp-habitat')?.scrollTo(0, scrollTop);
  }

  private bindEvents(): void {
    this.hudEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act], [data-tool], [data-decor], [data-flora], [data-treat]');
      if (!btn || !this.save || !this.layout || this.activeTankId === null) return;
      e.stopPropagation();
      const act = btn.dataset.act;
      if (act === 'close') { this.close(); return; }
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
      if (act === 'insp-close') {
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
          if (err) this.hooks.onToast(`${err}. Play with the lure meanwhile to build trust.`);
          else {
            const bond = c.bond ?? 0;
            const knowsNow = bondBefore < KNOWS_KESTREL && bond >= KNOWS_KESTREL;
            const sw = this.swimmers.find((x) => x.data.id === c.id);
            if (sw) {
              // P10 bond response, with the existing swim and pops: it darts to the glass to take the
              // treat, then (once it trusts Kestrel) leaps as it does after chasing the lure.
              sw.feeding = 1;
              sw.notice = 1;
              sw.behavior = 'feeding';
              sw.restTimer = 0;
              sw.greetCooldown = 0;
              sw.tx = Math.max(52, Math.min(this.cssW - 52, sw.x + (this.camX - sw.x) * 0.25));
              sw.ty = Math.max(this.ceiling() + 10, Math.min(this.floorY(sw.tx) - 24, sw.y - 16));
              this.spawnPops(sw.x, sw.y - 12, 10, 0xffe488);
              if (bond >= KNOWS_KESTREL) {
                sw.vy -= knowsNow ? 140 : 70;
                this.spawnPops(sw.x, sw.y - 14, knowsNow ? 16 : 6, 0xffa6be);
              }
            }
            const name = creatureName(c);
            this.hooks.onToast(
              firstTreat
                ? `${name} takes its first meal from Kestrel's glove (free) · trust ${Math.round(bond * 100)}%`
                : knowsNow
                  ? `♥ ${name} knows Kestrel now! It will swim over to greet him, it's more content, and pairs from it get better odds of rare young.`
                  : `♥ ${name} takes the treat · trust ${Math.round(bond * 100)}%`,
            );
            this.hooks.onSound(knowsNow ? 'pickup' : 'feed');
            this.hooks.onSave();
            this.showInspector(c, firstTreat);
          }
        }
        return;
      }
      if (btn.dataset.tool) {
        // In short landscape layouts the inspector and the tool tray share space.
        if (this.screenH <= 480) {
          this.inspectorEl.hidden = true;
          this.selectedFishId = null;
        }
        this.tool = btn.dataset.tool as ToolMode;
        this.breedFirstId = null;
        this.draggingDecor = null;
        this.hooks.onSound('ui');
        this.syncToolbar();
        return;
      }
      if (btn.dataset.decor) {
        const id = btn.dataset.decor as DecorId;
        const td = tankDataFor(this.save, this.activeTankId);
        td.sanctuaryDecor ??= [];
        const bag = (this.save.decor ??= {});
        const idx = td.sanctuaryDecor.findIndex((d) => d.id === id);
        if (idx >= 0) {
          td.sanctuaryDecor.splice(idx, 1);
          td.decor = td.sanctuaryDecor.map((d) => d.id);
          bag[id] = (bag[id] ?? 0) + 1;
        } else {
          const slots = decorSlots(this.save, this.layout, this.activeTankId);
          if (td.sanctuaryDecor.length >= slots) {
            this.hooks.onToast(`Sanctuary decor limit (${slots}) reached — remove one first.`);
            return;
          }
          if ((bag[id] ?? 0) <= 0) return;
          const sk = this.nearestOpenSocket(this.camX, Math.min(this.cssH * 0.78, this.camY + this.cssH * 0.14));
          if (!sk) {
            this.hooks.onToast('All display ledges in your unlocked biomes are full — scan new biomes to open more tiers!');
            return;
          }
          bag[id] = (bag[id] ?? 1) - 1;
          if (bag[id]! <= 0) delete bag[id];
          td.sanctuaryDecor.push({ id, x: sk.nx, y: sk.ny, flip: false });
          td.decor = td.sanctuaryDecor.map((d) => d.id);
        }
        this.hooks.onSound('ui');
        this.hooks.onSave();
        this.syncTankContents(true);
        this.renderDecorTray();
        this.refreshHud();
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
      if (!this.active) return;
      this.pointerMouse = e.pointerType === 'mouse';
      const pt = this.screenToTank(e.clientX, e.clientY);
      const ex = pt.x;
      const ey = pt.y;
      this.pointer.px = this.pointer.x;
      this.pointer.py = this.pointer.y;
      this.pointer.x = ex;
      this.pointer.y = ey;
      this.pointer.active = true;
      if (this.draggingDecor && this.save && this.activeTankId !== null) {
        const snap = this.nearestOpenSocket(ex, ey, this.draggingDecor.id);
        this.hoverSocket = snap;
        const x = snap ? snap.x : Math.max(48, Math.min(this.cssW - 48, ex));
        const y = snap ? snap.y : Math.max(this.cssH * 0.45, Math.min(this.floorY(x) + 8, ey));
        this.draggingDecor.nx = x / Math.max(1, this.cssW);
        this.draggingDecor.ny = y / Math.max(1, this.cssH);
        this.draggingDecor.view.position.set(x, y);
        this.draggingDecor.glow?.position.set(x, y);
      } else if (this.pointer.down && this.tool === 'scrub' && this.save && this.activeTankId !== null) {
        // PowerWash-style tactile glass-scrubbing minigame!
        let wiped = false;
        for (const al of this.algae) {
          if (al.alpha <= 0.02) continue;
          if (Math.hypot(al.x - ex, al.y - ey) < al.r + this.reach(44)) {
            al.alpha = Math.max(0, al.alpha - 0.24);
            wiped = true;
            if (al.alpha <= 0.02) {
              al.alpha = 0;
              this.spawnPops(al.x, al.y, 10, 0xb8fff4);
              this.foods.push({ x: al.x, y: al.y, vx: (Math.random() - 0.5) * 18, vy: 18, life: 12, size: 2.2, wob: Math.random() * 10, kind: 'flakes' });
            }
          }
        }
        if (wiped) {
          const pct = this.cleanPercent();
          const td = tankDataFor(this.save, this.activeTankId);
          td.water = Math.max(td.water, this.scrubStartWater + (1 - this.scrubStartWater) * (pct / 100));
          this.spawnPops(ex, ey, 3, 0xe8fffc);
          this.updateScrubMeter();
          if (pct >= 100 && !this.scrubCelebrated) {
            this.scrubCelebrated = true;
            this.shineSweep = 1;
            sparkleTank(this.save, this.activeTankId);
            this.spawnPops(this.cssW * 0.5, this.cssH * 0.45, 28, 0xffe490);
            this.hooks.onToast('Sparkling clean! The water will stay clean twice as long for 10 minutes.');
            this.hooks.onSound('pickup');
          }
          this.hooks.onSave();
          this.refreshHud();
        }
      }
    });

    window.addEventListener('pointerup', () => {
      if (!this.active) return;
      this.pointer.down = false;
      if (this.draggingDecor && this.save && this.activeTankId !== null) {
        const td = tankDataFor(this.save, this.activeTankId);
        const rec = td.sanctuaryDecor?.find((d) => d.id === this.draggingDecor!.id);
        if (rec) {
          rec.x = this.draggingDecor.nx;
          rec.y = this.draggingDecor.ny;
        }
        if (this.hoverSocket) {
          this.spawnPops(this.hoverSocket.x, this.hoverSocket.y - 8, 8, 0xffe490);
          this.hooks.onSound('ui');
        }
        this.draggingDecor = null;
        this.hoverSocket = null;
        this.hooks.onSave();
      }
    });

    window.addEventListener('pointerdown', (e) => {
      if (!this.active || !this.save || this.activeTankId === null) return;
      if ((e.target as HTMLElement).closest('#sanctuary-hud')) return;
      const pt = this.screenToTank(e.clientX, e.clientY);
      const x = pt.x;
      const y = pt.y;
      this.pointer.x = x;
      this.pointer.y = y;
      this.pointer.down = true;
      this.pointer.active = true;
      this.pointerMouse = e.pointerType === 'mouse';

      if (this.tool === 'decor') {
        // Pick up a placed decoration to drag it (right-click flips it!).
        for (const d of this.placedDecor) {
          if (Math.hypot(d.view.x - x, (d.view.y - 26) - y) < this.reach(52)) {
            if (e.button === 2) {
              d.flip = !d.flip;
              const sc = Math.abs(d.view.scale.y);
              d.view.scale.set(d.flip ? -sc : sc, sc);
              const td = tankDataFor(this.save, this.activeTankId);
              const rec = td.sanctuaryDecor?.find((r) => r.id === d.id);
              if (rec) rec.flip = d.flip;
              this.hooks.onSave();
            } else {
              this.draggingDecor = d;
            }
            return;
          }
        }
        return;
      }

      // 0. Clicking any nesting egg on the seabed gently warms it (+26% progress) or hatches it when ready!
      {
        const sw = this.nearestSwimmer(x, y, this.reach(34), (s) => s.data.stage === 'egg');
        if (sw) {
          const res = warmEggInTank(this.save, sw.data.id);
          if (res.hatched && res.egg) {
            this.spawnPops(sw.x, sw.y - 8, 22, 0x9ef5d0);
            this.hooks.onToast(`A young ${SPECIES[res.egg.species].name.toLowerCase()} hatched right in the Sanctuary!`);
            if (recordContractEvent(this.save, 'hatch', 1)) this.hooks.onToast('Field Contract complete! Claim your reward at Supply Buoy EX-1.');
            this.hooks.onSound('pickup');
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

      // 0b. In Pair & Breed mode: click two grown creatures of the same species to trigger a courtship dance & lay an egg!
      if (this.tool === 'breed') {
        {
          const sw = this.nearestSwimmer(x, y, this.reach(38), (s) => s.data.stage !== 'egg');
          if (sw) {
            if (sw.data.stage !== 'grown') {
              this.hooks.onToast(`${creatureName(sw.data)} is still young — only grown creatures can pair!`);
              return;
            }
            if (this.breedFirstId === null || this.breedFirstId === sw.data.id) {
              this.breedFirstId = sw.data.id;
              this.spawnPops(sw.x, sw.y - 10, 8, 0xffb2c6);
              this.hooks.onSound('ui');
              this.syncToolbar();
              return;
            }
            const firstSw = this.swimmers.find((q) => q.data.id === this.breedFirstId);
            const res = breedPairInTank(this.save, this.activeTankId, this.breedFirstId, sw.data.id);
            this.breedFirstId = null;
            this.syncToolbar();
            if (!res.ok) {
              this.hooks.onToast(res.why);
              return;
            }
            const cx = firstSw ? (firstSw.x + sw.x) / 2 : sw.x;
            const cy = Math.max(this.ceiling() + 40, Math.min(this.floorY(cx) - 50, firstSw ? (firstSw.y + sw.y) / 2 : sw.y));
            this.courtship = { idA: firstSw?.data.id ?? sw.data.id, idB: sw.data.id, cx, cy, t: 0, dur: 2.3 };
            this.spawnPops(cx, cy, 16, 0xffb8c6);
            this.hooks.onToast(`${creatureName(firstSw?.data ?? sw.data)} and ${creatureName(sw.data)} are courting. Their ${SPECIES[res.species].eggName} will be laid here in about ${res.minutes} min.`);
            this.hooks.onSound('pickup');
            this.hooks.onSave();
            this.syncTankContents(true);
            this.refreshHud();
            return;
          }
        }
        this.breedFirstId = null;
        this.syncToolbar();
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
            this.hooks.onToast(`Collected +1 ${MATERIALS[dr.mat].name} into base storage`, {
              group: 'tank-drops',
              item: MATERIALS[dr.mat].name,
              summary: (it) => {
                const n = new Map<string, number>();
                for (const m of it) n.set(m, (n.get(m) ?? 0) + 1);
                return `Collected ${[...n].map(([m, k]) => `+${k} ${m}`).join(', ')} into base storage`;
              },
            });
            this.hooks.onSound('pickup');
            this.hooks.onSave();
            this.syncTankContents(true);
            return;
          }
        }
      }

      if (this.tool === 'lure') return;
      // The Jar tool: tap a creature (not an egg) to carry it.
      if (this.tool === 'jar') {
        const sw = this.nearestSwimmer(x, y, this.reach(40), (q) => q.data.stage !== 'egg');
        if (!sw) return;
        const why = this.hooks.toJar(sw.data);
        if (why) this.hooks.onToast(why);
        else {
          this.spawnPops(sw.x, sw.y - 8, 12, 0xece8df);
          this.hooks.onSound('pickup');
          this.syncTankContents(true);
          this.refreshHud();
        }
        this.renderJarTray();
        return;
      }
      if (this.tool === 'scrub') {
        return;
      }

      // 2. Check clicking on a creature to inspect it!
      {
        const sw = this.nearestSwimmer(x, y, this.reach(36), () => true);
        if (sw) {
          this.showInspector(sw.data);
          this.hooks.onSound('ui');
          return;
        }
      }

      // 3. Otherwise: drop the selected food where you tapped. P10: it is paid for and its effect
      // applied first (dropFood); a refused drop spawns nothing and only explains what to do.
      const drop = dropFood(this.save, this.activeTankId, this.treat);
      this.lastDrop = drop.ok ? { ok: true, kind: drop.kind } : { ok: false, reason: drop.reason };
      if (!drop.ok) {
        this.hooks.onToast(`${drop.reason}. ${drop.recovery}`);
        this.hooks.onSound('ui');
        this.renderTreatTray();
        return;
      }
      this.selectedFishId = null;
      this.inspectorEl.hidden = true;
      const sinkVy = this.treat === 'mineral' ? 54 : this.treat === 'growth' ? 36 : this.treat === 'shimmer' ? 14 : 24;
      const popCol = this.treat === 'growth' ? 0x7cf09e : this.treat === 'shimmer' ? 0xfff2b8 : this.treat === 'mineral' ? 0xe89c4c : 0xffe290;
      // Flakes: a loose shower anyone may nibble. Treats: one morsel for each creature it worked on.
      const morsels: (number | undefined)[] = drop.kind === 'flakes' ? Array.from({ length: 7 }, () => undefined) : drop.treats.map((t) => t.id);
      for (const id of morsels) {
        this.foods.push({
          x: x + (Math.random() - 0.5) * 32,
          y: y + (Math.random() - 0.5) * 16,
          vx: (Math.random() - 0.5) * 28,
          vy: sinkVy + Math.random() * 18,
          life: id === undefined ? 15 : 24,
          size: this.treat === 'mineral' ? 3.2 : 2.6 + Math.random() * 1.6,
          wob: Math.random() * 10,
          kind: this.treat,
          for: id,
          res: id === undefined ? undefined : drop.treats.find((t) => t.id === id)?.res,
        });
      }
      this.spawnPops(x, y, 6, popCol);
      this.hooks.onSound('feed');
      if (drop.kind !== 'flakes') {
        const made = drop.treats.filter((t) => t.res === 'made').length;
        this.hooks.onToast(`${FOOD_LABEL[drop.kind]}: −1 kelp fibre · worked on ${drop.treats.length}${made ? ` · ${made} material${made === 1 ? '' : 's'} ready` : ''}`);
        if (made) this.syncTankContents(true);
      } else this.hooks.onToast(`Kelp flakes: −1 kelp fibre · ${drop.fed.length} fed`);
      this.hooks.onSave();
      this.renderTreatTray();
      this.refreshHud();
    });

    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.key === 'Escape') {
        if (document.body.classList.contains('caring')) return;
        e.preventDefault();
        e.stopPropagation();
        this.close();
      } else if (e.key.toLowerCase() === 'h') {
        e.preventDefault();
        this.toggleZen();
      }
    });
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
      decorCount: this.placedDecor.length,
      nurseryReady: !!this.nursery && this.blades.length > 0,
      shelterBox: this.shelterBounds(),
      openBox: this.openBounds(),
      foods: this.foods.length,
      lastDrop: this.lastDrop,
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
