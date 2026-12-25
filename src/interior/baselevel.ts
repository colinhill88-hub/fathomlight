import { iceTexture, loadIceArt } from '../art/iceArt';
import { loadRiverArt, riverTexture } from '../art/riverArt';
import { loadVillageArt, villageTexture } from '../art/villageArt';
import { openRecipes, pressRecipe, recipeText, spareCopper, type PressMakes } from '../game/factory';
import { cargo, ease, type Shipment } from '../world/petrelCargo';
import { Container, FillGradient, Graphics, Rectangle, Sprite, Text, type Renderer, type Texture } from 'pixi.js';
import { EarthBase3D } from '../scene/earthBase3d';
import { DC, bolts, ceilingBeam, floorGrime, hazard, paintedWall, pipeRun, pipeUp, rivet, skirting, wallPanels } from './detail';
import type { Light } from '../fx/lighting';
import { T, type AddLamp, type InteriorAct, type InteriorHooks } from './interior';
import { isTankKind, BaseLayout, CELL, GRID_BASE, GRID_X0, collarsOf, isDone, PieceKind, PIECES, pieceCode, Placed, shapeOf } from '../game/base';
import type { CreatureData, MaterialId, PlantId, SaveData, SavedLine, SubModule } from '../game/state';
import { KS1_LIFT, KS1_SIZE, Vehicle3D } from '../actors/vehicle3d';
import { RiderView } from '../actors/riders';
import { riders } from '../game/riders';
import { ks1Frame } from '../game/sub';
import { Critter } from '../actors/critters';
import { traitsOf } from '../game/traits';
import { MATERIALS } from '../game/state';
import { careFactor, HATCH_CAP, isSleepy, tankDataFor } from '../game/creatures';
import { whorlPreview } from '../game/whorlPreview';
import { WHORLS_PER_PIECE } from '../game/factory';
import { drawCase, drawLoad, ITEM_COLOURS, pointAlong } from '../world/linegfx';
import { drawPlant, TankLife } from '../world/tanklife';
import { HelperBots, type HelperPlaces } from '../world/helperBots';
import type { TankArt } from '../art/tankArt';
import { getPropArt } from '../art/propArt';
import { getCreatureArt } from '../art/creatureArt';
import { drawHabitatFrame, drawObservationCrown, drawPressureRib } from '../world/habitatFrame';
import { drawDockClamp } from '../world/moonpool';
import { HousingOcean } from './housingOcean';
import { HousingHull } from './housingHull';
import type { OceanRegistration, OceanSource } from './oceanCapture';
import { mulberry32, WORLD_SEED } from '../rng';
import { groundY } from '../world/terrain';
import { destroyTree } from '../scene/destroyTree';
import { petrelDone, PETREL_DELIVERIES, worksValue } from '../game/petrel';
import { PaintedDomes } from './paintedDome';
import { PAINTED_KINDS, PAINTED_ROOMS, PaintedShells, paintedKindOf, paintedTint } from './paintedRoom';
import { acquire, release } from './roomArt';

/**
 * The walkable base (after the Corvina on foot, Colin's choices): everything
 * indoors, machines included, built automatically from the pieces on the
 * build grid, so the rooms always match the layout.
 *
 *  - One grid cell becomes 8 × 6 tiles (320 × 240 units, about 4.3 m × 3.2 m).
 *    A 2 × 2 dome is a two-level hall; a 1 × 1 corridor is a short passage.
 *  - Joined side collars become doorways at floor level, through both walls
 *    (the thick chrome-flanged collar between two pieces).
 *  - Joined up/down collars become ladder shafts through floor and ceiling.
 *    Pieces two or more cells tall have a grating mezzanine and a ladder.
 *  - A frame still being welded is not a room yet: its doorway stays sealed.
 *  - You come in through a dome's airlock.
 *
 * Map letters: X water outside the hull, # hull, = grating, H ladder,
 * P the moon pool's water (the dock's lower deck), space = open air.
 */

/** Which painted wall and floor a kind of room gets (Nov 29, 2026). */
export type WallFamily = 'living' | 'passage' | 'works' | 'lab' | 'stores' | 'wet';
const FAMILY: Record<PieceKind, WallFamily> = {
  dome: 'living', bedroom: 'living',
  corridor: 'passage', junction: 'passage', shaft: 'passage', bracket: 'passage',
  workshop: 'works', press: 'works', recomp: 'works', crane: 'works', works: 'works', turbine: 'works', thermal: 'works',
  lab: 'lab', signal: 'lab', lantern: 'lab',
  storage: 'stores', sorter: 'stores', filter: 'stores', feeder: 'stores',
  tank: 'wet', gtank: 'wet', dock: 'wet', hatch: 'wet', farm: 'wet',
};
export const wallFamily = (k: PieceKind): WallFamily => FAMILY[k] ?? 'passage';
/** Each family's light, as a gentle tint on the painted props standing in it. */
const ROOM_TINT: Record<WallFamily, number> = { living: 0xf2e6d4, passage: 0xe6ecee, works: 0xeee0ca, lab: 0xe4eef0, stores: 0xece4d4, wet: 0xd8ecea };
/** The floor strip a family walks on (undefined: the default grating). */
export function familyDeck(f: WallFamily): Texture | undefined {
  const i = getPropArt().interior;
  return f === 'living' ? i.deck_wood : f === 'works' || f === 'stores' ? i.deck_plate : f === 'wet' ? i.deck_wet : undefined;
}

export const CW = 8;
export const CH = 6;
/** Milestone 9: creatures and plants in the indoor tanks are drawn this much bigger than outside. */
export const TANK_SCALE = 1.45;
/** The pool sights along the lower foundations. Dry decks can look farther down the same view. */
export const OCEAN_POOL_DEPTH = 138;

/** "2 eggs, 1 young" for the Hatchery's prompt; "cradles empty" when there are none. */
function nurseryCount(list: { stage: string }[]): string {
  const eggs = list.filter((q) => q.stage === 'egg').length;
  const young = list.length - eggs;
  const parts = [eggs ? `${eggs} egg${eggs === 1 ? '' : 's'}` : '', young ? `${young} young` : ''].filter(Boolean);
  return parts.length ? parts.join(', ') : 'cradles empty';
}

function habitatStations(left: number, width: number) {
  return { consoleX: left + width * 0.31, trayX: left + width * 0.68 };
}

export interface Room {
  piece: Placed;
  kind: PieceKind;
  /** Top-left tile and size in tiles. */
  tx0: number;
  ty0: number;
  tw: number;
  th: number;
  /** Size in grid cells. */
  w: number;
  h: number;
}

export interface BaseLevel {
  map: string[];
  rooms: Room[];
  /** Doorways in side walls (tile of the wall, floor tile row), and whether they're sealed. */
  doors: { tx: number; floorTy: number; dir: 'L' | 'R'; sealed: boolean; other: Placed }[];
  /** Ladder holes in floors and ceilings that are sealed (the piece beyond is a frame). */
  hatches: { tx: number; ty: number; other: Placed }[];
  /** Open collars on the outside of the base: drawn as portholes onto the water. */
  ports: { x: number; y: number }[];
  airlocks: { id: number; x: number; y: number }[];
  /** Lift pads at both ends of a shaft taller than 3 cells (part 2). */
  lifts: { x: number; y: number; toX: number; toY: number; up: boolean }[];
  /** Changes when the rooms change (a piece finished, added or removed). */
  signature: string;
  exterior: OceanRegistration;
}

export function baseSignature(layout: BaseLayout): string {
  return layout.pieces
    .filter(isDone)
    .map((p) => `${p.id}:${p.kind}:${p.gx},${p.gy},${p.rot}`)
    .join('|');
}

function poolLadderTile(room: Room): number {
  return room.tx0 + Math.round(room.tw * 0.80);
}

export function buildBaseLevel(layout: BaseLayout, livingBases = false): BaseLevel | null {
  const done = layout.pieces.filter(isDone);
  if (!done.some((p) => p.kind === 'dome')) return null;
  let gx0 = Infinity;
  let gx1 = -Infinity;
  let gy0 = Infinity;
  let gy1 = -Infinity;
  for (const p of done) {
    const s = shapeOf(p);
    gx0 = Math.min(gx0, p.gx);
    gx1 = Math.max(gx1, p.gx + s.w);
    gy0 = Math.min(gy0, p.gy);
    gy1 = Math.max(gy1, p.gy + s.h);
  }
  // A little water all round.
  const M = 3;
  const W = (gx1 - gx0) * CW + M * 2;
  const H = (gy1 - gy0) * CH + M * 2;
  const m: string[][] = [];
  for (let y = 0; y < H; y++) m.push(new Array(W).fill('X'));
  const col = (gx: number) => (gx - gx0) * CW + M;
  /** Top tile row of grid row gy (gy counts up from the seabed). */
  const row = (gy: number) => (gy1 - 1 - gy) * CH + M;
  const set = (tx: number, ty: number, c: string) => {
    if (ty >= 0 && ty < H && tx >= 0 && tx < W) m[ty][tx] = c;
  };
  const rooms: Room[] = [];
  for (const p of done) {
    const s = shapeOf(p);
    const r: Room = { piece: p, kind: p.kind, tx0: col(p.gx), ty0: row(p.gy + s.h - 1), tw: s.w * CW, th: s.h * CH, w: s.w, h: s.h };
    rooms.push(r);
    for (let ty = r.ty0; ty < r.ty0 + r.th; ty++) for (let tx = r.tx0; tx < r.tx0 + r.tw; tx++) set(tx, ty, '#');
    for (let ty = r.ty0 + 1; ty < r.ty0 + r.th - 1; ty++) for (let tx = r.tx0 + 1; tx < r.tx0 + r.tw - 1; tx++) set(tx, ty, ' ');
    if (r.h > 1) {
      if (p.kind === 'dock') {
        // The dock: a catwalk along the top deck, the moon pool below it.
        for (let tx = r.tx0 + 1; tx < r.tx0 + r.tw - 1; tx++) {
          set(tx, r.ty0 + CH - 1, '#');
          for (let ty = r.ty0 + CH; ty < r.ty0 + r.th - 1; ty++) set(tx, ty, 'P');
        }
        if (livingBases) {
          const tx = poolLadderTile(r);
          for (let ty = r.ty0 + CH - 1; ty < r.ty0 + CH + 3; ty++) set(tx, ty, 'H');
        }
      } else if (!(livingBases && (p.kind === 'tank' || p.kind === 'gtank'))) {
        // A grating mezzanine on each upper level, and a ladder up the left side.
        // (A living habitat is one tall aquarium seen from the floor: no mezzanine,
        // so nothing suggests a second deck in front of the glass.)
        for (let k = 1; k < r.h; k++) for (let tx = r.tx0 + 1; tx < r.tx0 + r.tw - 1; tx++) set(tx, r.ty0 + k * CH - 1, '=');
        // The ladder tops out at the highest mezzanine, so you step off onto it.
        for (let ty = r.ty0 + CH - 1; ty < r.ty0 + r.th - 1; ty++) set(r.tx0 + 2, ty, 'H');
      }
    }
  }
  const doors: BaseLevel['doors'] = [];
  const hatches: BaseLevel['hatches'] = [];
  const ports: BaseLevel['ports'] = [];
  for (const r of rooms) {
    for (const c of collarsOf(r.piece)) {
      const other = layout.collarPartner(c);
      const floorTy = row(c.gy) + CH - 1;
      if (c.dir === 'L' || c.dir === 'R') {
        const tx = c.dir === 'L' ? col(c.gx) : col(c.gx) + CW - 1;
        if (!other) {
          ports.push({ x: (c.dir === 'L' ? tx + 1 : tx) * T, y: (floorTy - 2) * T });
          continue;
        }
        const open = isDone(other);
        doors.push({ tx, floorTy, dir: c.dir, sealed: !open, other });
        if (open) for (let ty = floorTy - 3; ty < floorTy; ty++) set(tx, ty, ' ');
      } else {
        const lx = col(c.gx) + CW / 2;
        if (!other) continue;
        if (!isDone(other)) {
          hatches.push({ tx: lx, ty: c.dir === 'U' ? r.ty0 : floorTy, other });
          continue;
        }
        if (c.dir === 'U') for (let ty = r.ty0; ty < floorTy; ty++) set(lx, ty, 'H');
        else set(lx, floorTy, 'H');
      }
    }
  }
  // Shafts taller than 3 cells get a lift at each end (the ladder is slow over a long climb).
  const lifts: BaseLevel['lifts'] = [];
  const roomOf = (id: number) => rooms.find((q) => q.piece.id === id)!;
  const upOf = (p: Placed) => {
    for (const c of collarsOf(p)) {
      if (c.dir !== 'U') continue;
      const o = layout.collarPartner(c);
      if (o && isDone(o)) return { o, c };
    }
    return null;
  };
  const hasBelow = (p: Placed) => collarsOf(p).some((c) => c.dir === 'D' && !!layout.collarPartner(c) && isDone(layout.collarPartner(c)!));
  for (const p of done) {
    if (hasBelow(p)) continue;
    const first = upOf(p);
    if (!first) continue;
    let cells = shapeOf(p).h;
    let top = p;
    let n = first;
    const seen = new Set([p.id]);
    for (;;) {
      if (seen.has(n.o.id)) break;
      seen.add(n.o.id);
      cells += shapeOf(n.o).h;
      top = n.o;
      const nx = upOf(n.o);
      if (!nx) break;
      n = nx;
    }
    if (cells <= 3) continue;
    const rb = roomOf(p.id);
    const rt = roomOf(top.id);
    const lxB = rb.tx0 + (first.c.gx - p.gx) * CW + CW / 2;
    const lxT = rt.tx0 + (first.c.gx - top.gx) * CW + CW / 2;
    const yB = (rb.ty0 + rb.th - 1) * T;
    const yT = (rt.ty0 + rt.th - 1) * T;
    const xB = (lxB + 2) * T + T / 2;
    const xT = (lxT + 2) * T + T / 2;
    lifts.push({ x: xB, y: yB, toX: xT, toY: yT, up: true });
    lifts.push({ x: xT, y: yT, toX: xB, toY: yB, up: false });
  }
  const airlocks = rooms
    .filter((r) => r.kind === 'dome')
    .map((r) => ({ id: r.piece.id, x: (r.tx0 + r.tw / 2) * T, y: (r.ty0 + r.th - 1) * T }));
  const sx = CELL / (CW * T);
  const sy = CELL / (CH * T);
  const exterior = { x: GRID_X0 + gx0 * CELL - M * T * sx, y: GRID_BASE - gy1 * CELL - M * T * sy, sx, sy };
  return { map: m.map((l) => l.join('')), rooms, doors, hatches, ports, airlocks, lifts, signature: baseSignature(layout), exterior };
}

// ---------------------------------------------------------------------------
// The rooms' art and what you can do in them.

/** P27a: the rack's painted plates, tinted for the press's other parts. */
const RACK_TINT: Partial<Record<PressMakes, number>> = { glass: 0xf4e2a4, weave: 0xb4c46c };
/** Where the press's recipe selector hangs, in from the room's left wall. */
const RECIPE_X = 120;

// Cache recipe order once for the three material stations on the lathe.
const worksInputs = PETREL_DELIVERIES.map(d => Object.keys(d.recipe) as MaterialId[]);

/** What the base rooms ask of the game. */
export interface BaseCtx {
  save: SaveData;
  layout: BaseLayout;
  livingCreatures: boolean;
  livingBases: boolean;
  housingOcean: boolean;
  basinBackdrop?: Texture;
  tankArt?: TankArt;
  panorama?: (registration: OceanRegistration) => OceanSource;
  oceanSurround?: (registration: OceanRegistration) => OceanSource;
  modularHousing: boolean;
  /** For the rooms in 3D (earthBase3d.ts): bakes each room's painted wall. */
  renderer?: Renderer;
  carried(): number;
  storageText(): string;
  unload(pieceId: number): void;
  /** What putting the jar's creature in would say, or null with an empty jar. */
  jarLabel(tankId: number): string | null;
  deposit(tankId: number): void;
  trayCount(tankId: number): number;
  takeCopper(id: number): void;
  setRecipe(id: number, makes: PressMakes): void;
  takeTray(tankId: number): void;
  tend(tankId: number): void;
  station(id: number): void;
  /** Beyond Earth: the Petrel works' panel. */
  shipment(): Shipment | undefined;
  works(id: number): void;
  dock(id: number): void;
  build(): void;
  exit(domeId: number): void;
  recompress(): void;
  restInBed?(): void;
  /** Conveyors and feed pipes, and the live flow on each (part 2). */
  lines(): SavedLine[];
  flow(id: number): { phase: number; moved: number; item: MaterialId | null } | null;
  /** Ride a lift: put the walker at the other end. */
  lift(x: number, y: number): void;
  /** The moon pool: is the sub berthed in this dock, and climbing down into it. */
  subDocked(dockId: number): boolean;
  boardSub(): void;
  /** Echo whorls fitted to a machine, and how many are spare. */
  whorlsFitted(id: number): number;
  whorlsFree(): number;
  /** Fit (+1) or take out (-1) an Echo whorl, right here at the machine's console. */
  fitWhorl(id: number, step: 1 | -1): void;
  /** A one-line status for a machine. */
  status(p: Placed): string;
  /** P52: a room that power holds back offers the cure. Null when power is not what stops it. */
  powerOffer(p: Placed): string | null;
  fixPower(id: number): void;
  /** Who in this tank waits for something ("Jasper is hungry"), or null. */
  tankWaits(id: number): string | null;
  /** Live machine readings for the art. */
  pressStroke(id: number): number;
  /** The spider ticks' wheel: is one free to run in it, and how long it still turns. */
  wheel(): { on: boolean; spin: number };
  feederLevels(id: number): { hopper: number; mash: number; run: boolean };
  stationBusy(id: number): boolean;
  storedFrac(): number;
  /** Milestone 9: the Hatchery's panel, and the Kelp farm's crop and tray. */
  hatchery(id: number): void;
  nursery(): CreatureData[];
  farmCrop(id: number): { name: string; grow: 'fibre' | 'resin' | PlantId; progress: number; tray: number; cap: number };
  openGreenhouse(id: number): void;
  farmTake(id: number): void;
  /** Milestone 10: the Signal array's console (status, and reading the latest decoded fragment). */
  signalLabel(): { ok: boolean; text: string };
  signalRead(): void;
  /** 0..1 decoding progress, or -1 when idle (for the screen). */
  signalProgress(): number;
}

const SUB_MOD_TAGS: Record<SubModule, string> = {
  cargo: 'Mod_Cargo',
  lights: 'Mod_Lights',
  grabber: 'Mod_Grabber',
  booster: 'Mod_Booster',
  sdome: 'Mod_SDome',
  tractor: 'Mod_Tractor',
  ballast: 'Mod_Ballast',
  habitat: 'Mod_Habitat',
  drill: 'Mod_Drill',
};
let dockedSub3dCache: Vehicle3D | null | undefined;
let dockedRiders: RiderView | undefined;

const COL = {
  wall: 0x2f363b,
  wallLight: 0x3a4247,
  wallDark: 0x22282c,
  seam: 0x1a1e21,
  chrome: 0xa4b0b7,
  chromeHi: 0xe4ecf0,
  chromeDark: 0x4a545a,
  gold: 0xc9a13a,
  lime: 0xc6f03a,
  limeDim: 0x6f8a1e,
  red: 0xd8392e,
  white: 0xd8dde0,
  glassSea: 0x0c3440,
  sand: 0xb7a47a,
};

const dockWater = new FillGradient({
  type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: 0x417b7c }, { offset: 0.27, color: 0x214c59 }, { offset: 1, color: 0x102b39 }],
});

const workBayWall = new FillGradient({
  type: 'linear', start: { x: 0.08, y: 0 }, end: { x: 0.38, y: 1 },
  colorStops: [{ offset: 0, color: 0x31484a }, { offset: 0.3, color: 0x647e72 },
    { offset: 0.72, color: 0x526e68 }, { offset: 1, color: 0x253839 }],
});

const SIGNAL_DISH_HEIGHT = 248;

function signalScreenY(top: number, bottom: number, painted: boolean): number {
  // The glass is centered 62% of the painted sprite's height above its foot.
  return painted ? bottom - SIGNAL_DISH_HEIGHT * 0.62 : top + (bottom - top) * 0.42;
}

function sign(text: string, x: number, y: number, size = 13, color = 0xd8dde0, alpha = 0.7): Text {
  const t = new Text({
    text,
    style: {
      fontFamily: '"Trebuchet MS", "Segoe UI", system-ui, sans-serif',
      fontSize: size,
      fill: color,
      fontWeight: 'bold',
      letterSpacing: 2.2,
      dropShadow: { color: 0x051012, alpha: 0.85, blur: 2, distance: 1, angle: Math.PI / 2 },
    },
    resolution: 3,
  });
  t.anchor.set(0.5);
  t.position.set(x, y);
  t.alpha = alpha;
  return t;
}

/** A gold circuit trace across a panel: right angles and a node at each end. */
function trace(g: Graphics, x0: number, y0: number, len: number, rand: () => number, alpha = 0.7): void {
  let x = x0;
  let y = y0;
  g.moveTo(x, y);
  for (let k = 0; k < 4; k++) {
    if (k % 2 === 0) x += len * (0.2 + rand() * 0.3);
    else y += (rand() < 0.5 ? -1 : 1) * (6 + rand() * 14);
    g.lineTo(x, y);
  }
  g.stroke({ color: COL.gold, width: 1.4, alpha });
  g.circle(x0, y0, 2).fill({ color: COL.gold, alpha });
  g.circle(x, y, 2).fill({ color: COL.gold, alpha });
}

interface Spot {
  room: Room;
  x: number;
  y: number;
  r: number;
  what: 'airlock' | 'planner' | 'unload' | 'tank' | 'habitat' | 'habitat-tray' | 'station' | 'dock' | 'recomp' | 'info' | 'sealed' | 'lift' | 'board' | 'tune' | 'hatch' | 'farm' | 'farmtray' | 'signal' | 'rest' | 'works' | 'recipe';
  other?: Placed;
  to?: { x: number; y: number };
  up?: boolean;
}

/** The rooms in 3D: one WebGL canvas, shared by every visit inside (browsers allow only a few). */
let rooms3dShared: EarthBase3D | null | undefined;

export class BaseHooks implements InteriorHooks {
  readonly style = 'base' as const;
  /**
   * The rooms in 3D (Colin, Dec 5, 2026: "do the earth base next. all the parts, inside and out"):
   * each room's painted wall stands back in the hull, with its deck, ceiling and sides running back
   * to it from the cut the walker stands in (earthBase3d.ts buildRoom). Retired in P10i: null unless
   * `?base3d=on` (and WebGL2), so the walls stay painted flat.
   */
  readonly backdrop3d?: Container;
  private readonly rooms3d: EarthBase3D | null = null;
  private readonly ocean?: HousingOcean;
  private readonly surroundSource?: OceanSource;
  readonly oceanSurround?: Sprite;
  readonly housingHull?: HousingHull;
  private readonly roomFixtures = new Graphics();
  /** The painted Habitat Dome (A5-01d), for every dome here; null leaves the drawn one. */
  private readonly painted: PaintedDomes | null = null;
  /** The painted one-story rooms (paintedRoom.ts: the Lab, Filter pump and Workshop). */
  private readonly shells: PaintedShells | null = null;
  /** The pieces of a painted room that move or come and go, by room: the press ram and rack, the farm's harvest. */
  private readonly liveParts = new Map<number, { ram?: Sprite; plates?: Sprite[]; harvest?: Sprite; rotor?: Sprite }>();
  private readonly paintedRooms: Room[] = [];
  private readonly paintedBack: Container | null = null;
  get shellBack(): Container | undefined { return this.paintedBack ?? undefined; }
  get shellFront(): Container | undefined { return this.painted?.front; }
  /** A painted room brings its own walls, decks and ladder, so its tiles aren't drawn. */
  tileHidden(tx: number, ty: number): boolean {
    const r = this.paintedRooms.find((q) => tx >= q.tx0 && tx < q.tx0 + q.tw && ty >= q.ty0 && ty < q.ty0 + q.th);
    // The dome's painting has its ladder; a one-story room's ladder is still the drawn one, over its painting.
    return !!r && (r.kind === 'dome' || this.level.map[ty][tx] !== 'H');
  }
  get oceanBackdrop(): Container | undefined { return this.ocean?.root; }

  walkLampGain(x: number, y: number): number {
    if (!this.ocean) return 1;
    let gain = 1;
    for (const tank of this.tanks) {
      if (y < tank.y + 28 || y > tank.y + tank.h + 42) continue;
      const distance = Math.max(0, tank.x - x, x - tank.x - tank.w);
      gain = Math.min(gain, 0.26 + 0.74 * Math.min(1, distance / 150));
    }
    if (gain > 0.64 && this.level.rooms.some((r) => (r.kind === 'dock' || (this.ctx.panorama && r.kind === 'corridor')) &&
      x >= r.tx0 * T && x <= (r.tx0 + r.tw) * T &&
      y >= r.ty0 * T && y <= (r.ty0 + r.th) * T)) gain = 0.64;
    return gain;
  }
  spawn: { x: number; y: number };
  private spots: Spot[] = [];
  private screens: Light[] = [];
  private tanks: { room: Room; x: number; y: number; w: number; h: number }[] = [];
  private turbines: { x: number; y: number; r: number; id: number; rotor?: Sprite }[] = [];
  private storageCrates = new Map<number, Container[]>();
  private dockedSubMods = new Set<string>();
  private lastAnimTime = 0;
  /**
   * Milestone 9 (Colin, after the interior art pass): the tanks indoors show
   * the very same creatures and plants as the tanks outside, swimming the
   * same way, drawn bigger for the room's window.
   */
  readonly tankLife: TankLife;
  private readonly routeLookDown: number;
  /** Conveyors and feed pipes, routed through the rooms' ceilings (part 2). */
  private routes: { id: number; kind: 'belt' | 'pipe'; tier: number; pts: [number, number][]; len: number }[] = [];

  constructor(
    readonly level: BaseLevel,
    private readonly ctx: BaseCtx,
    domeId: number | null,
  ) {
    this.ocean = ctx.housingOcean ? new HousingOcean(ctx.basinBackdrop, ctx.panorama?.(level.exterior)) : undefined;
    this.surroundSource = ctx.oceanSurround?.(level.exterior);
    if (this.surroundSource) this.oceanSurround = new Sprite({ label: 'Exterior ocean around housing' });
    if (ctx.renderer) {
      if (rooms3dShared === undefined) rooms3dShared = EarthBase3D.create();
      this.rooms3d = rooms3dShared;
      if (this.rooms3d) {
        this.rooms3d.clear();
        this.backdrop3d = new Container({ label: 'the rooms in 3D' });
        this.rooms3d.sprite.removeFromParent();
        this.backdrop3d.addChild(this.rooms3d.sprite);
      }
    }
    // The painting needs the live sea behind its windows, and flat rooms (not ?base3d=on).
    // Art that isn't ready yet leaves this visit drawn, rather than swapping under Kestrel's feet.
    const domes = level.rooms.filter((q) => q.kind === 'dome');
    const paintable = !!ctx.modularHousing && !!this.surroundSource && !this.rooms3d;
    const paint = paintable && domes.length ? acquire('dome') : undefined;
    if (paint) {
      this.painted = new PaintedDomes(paint);
      for (const r of domes) {
        this.paintedRooms.push(r);
        const open = (tx: number) => level.doors.some((d) => d.tx === tx && !d.sealed);
        const covered = Array.from({ length: r.w }, (_, k) => ctx.layout.pieceAt(r.piece.gx + k, r.piece.gy + r.h)).some(Boolean);
        this.painted.add(r.piece.id, r.tx0 * T, r.ty0 * T, { openLeft: open(r.tx0), openRight: open(r.tx0 + r.tw - 1), covered });
      }
    }
    for (const kind of PAINTED_KINDS) {
      const rooms = level.rooms.filter((q) => paintedKindOf(q) === kind);
      const art = paintable && rooms.length ? acquire(kind) : undefined;
      if (!art) continue;
      this.shells ??= new PaintedShells();
      this.shells.hold(kind);
      for (const r of rooms) {
        this.paintedRooms.push(r);
        const open = (tx: number) => level.doors.some((d) => d.tx === tx && d.floorTy >= r.ty0 && d.floorTy < r.ty0 + r.th && !d.sealed);
        this.shells.add(kind, art, r.piece.id, r.tx0 * T, r.ty0 * T, { left: open(r.tx0), right: open(r.tx0 + r.tw - 1) });
        const x = r.tx0 * T, y = r.ty0 * T;
        if (kind === 'press') {
          const parts = PAINTED_ROOMS.press.parts;
          const ram = this.shells.part(kind, art, parts.ram, x, y);
          const plates = Array.from({ length: 8 }, (_, k) => {
            const s = this.shells!.part(kind, art, parts.plate, x, y);
            s.y = y + PAINTED_ROOMS.press.rack - parts.plate.h - k * PAINTED_ROOMS.press.plateStep;
            s.visible = false;
            return s;
          });
          this.liveParts.set(r.piece.id, { ram, plates });
        } else if (kind === 'turbine') {
          const rotor = this.shells.part(kind, art, PAINTED_ROOMS.turbine.parts.rotor, x, y);
          rotor.anchor.set(0.5);
          rotor.position.set(x + PAINTED_ROOMS.turbine.hub[0], y + PAINTED_ROOMS.turbine.hub[1]);
          this.liveParts.set(r.piece.id, { rotor });
        } else if (kind === 'farm') {
          const harvest = this.shells.part(kind, art, PAINTED_ROOMS.farm.parts.harvest, x, y);
          harvest.anchor.set(0, 1);
          harvest.y += PAINTED_ROOMS.farm.parts.harvest.h;
          harvest.visible = false;
          this.liveParts.set(r.piece.id, { harvest });
        }
      }
    }
    this.syncKeepsakes();
    if (this.paintedRooms.length) {
      this.paintedBack = new Container({ label: 'painted rooms' });
      for (const layer of [this.painted?.back, this.shells?.view]) if (layer) this.paintedBack.addChild(layer);
    }
    if (ctx.modularHousing) this.housingHull = new HousingHull(level, ctx.layout, T, new Set(this.paintedRooms.map((r) => r.piece.id)),
      new Set(this.paintedRooms.filter((r) => r.kind !== 'dome').map((r) => r.piece.id)),
      new Map(this.paintedRooms.flatMap((r) => {
        const hatch = (PAINTED_ROOMS as Record<string, { hatch?: { ceil: number; floor: number } }>)[paintedKindOf(r)]?.hatch;
        return hatch ? [[r.piece.id, hatch] as const] : [];
      })));
    const habitat = level.rooms.find((r) => r.kind === 'tank' || r.kind === 'gtank');
    const dock = level.rooms.find((r) => r.kind === 'dock');
    this.routeLookDown = this.seabedSightline(habitat ?? dock ?? level.rooms[0]);
    const a = level.airlocks.find((q) => q.id === domeId) ?? level.airlocks[0];
    this.spawn = { x: a.x, y: a.y };
    for (const r of level.rooms) this.planRoom(r);
    this.tankLife = new TankLife({
      boxOf: (p) => {
        const t = this.tanks.find((q) => q.room.piece.id === p.id);
        return t ? { x: t.x + 8, y: t.y + 10, w: t.w - 16, h: t.h - 16 } : null;
      },
      scale: TANK_SCALE,
      clumps: true,
      glass: false,
      livingCreatures: ctx.livingCreatures,
      livingBases: ctx.livingBases,
      tankArt: ctx.tankArt,
    });
    this.extraLit.addChild(this.habitatForeground);
    for (const l of level.lifts) this.spots.push({ room: level.rooms[0], x: l.x, y: l.y, r: 40, what: 'lift', to: { x: l.toX, y: l.toY }, up: l.up });
    ctx.lines().forEach((l, i) => {
      const pts = this.routeLine(l, i % 4);
      if (!pts || pts.length < 2) return;
      let len = 0;
      for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      this.routes.push({ id: l.id, kind: l.kind, tier: l.tier ?? 1, pts, len });
    });
  }

  attach(lit: Container, emissive: Container, glow: Container): void {
    lit.addChild(this.roomFixtures, this.tankLife.view, this.extraLit);
    emissive.addChild(this.tankLife.emissive, this.extraEm);
    glow.addChild(this.tankLife.glow, this.extraGlow);
    this.tankLife.sync(this.ctx.save, this.ctx.layout);
    this.extraLit.addChild(this.bots.view);
    this.extraEm.addChild(this.bots.glow);
  }
  /** The machines won over in the wrecks, at work in the rooms. */
  private readonly bots = new HelperBots();
  private helperPlaces(): HelperPlaces {
    const tank = this.tanks.find((t) => t.room.kind === 'gtank') ?? this.tanks[0];
    const b = tank && this.box(tank.room);
    return {
      // The lower glass is behind the consoles: it keeps to the open part.
      glass: tank ? { x: tank.x + 10, y: tank.y + 10, w: tank.w - 20, h: Math.max(90, tank.h - (this.ctx.livingBases ? 90 : 24)) } : null,
      presses: this.level.rooms.filter((r) => r.kind === 'press').map((r) => {
        const p = this.box(r);
        const painted = this.paintedRooms.includes(r);
        const [ax, ay] = PAINTED_ROOMS.press.anvil;
        return { x: painted ? r.tx0 * T + ax : p.cx, y: painted ? r.ty0 * T + ay - 66 : p.bottom - 120, busy: this.powered(r.piece.id) && this.ctx.pressStroke(r.piece.id) > 0 };
      }),
      // The wheel has the bare wall between the Grand Tank's glass and the next door.
      deck: b ? { x0: b.ox, x1: b.ox + b.ow, y: b.bottom, tray: habitatStations(b.ox, b.ow).trayX, wheel: tank.room.kind === 'gtank' ? b.ox + b.ow - 122 : null } : null,
      wheel: this.ctx.wheel(),
    };
  }
  /** Milestone 9: the Hatchery's eggs and young (real creatures) and the farm's crops. */
  private extraLit = new Container();
  private habitatForeground = new Container();
  private extraEm = new Container();
  private extraGlow = new Container();
  private nest = new Map<number, { c: Critter; stage: string }>();
  private crops = new Map<number, { key: string; plants: Container[] }>();

  /**
   * The Echo whorl socket plate on the wall by a machine's whorl console (after
   * the terrain pass): two sockets that glow when a whorl is fitted, and blink
   * softly while a spare is waiting to go in.
   */
  private tuneCache?: { id: number; n: number; step: number; until: number; label: string };
  private tuneLabel(p: Placed, n: number, step: -1 | 1): string {
    const t = performance.now();
    const prev = this.tuneCache;
    if (prev && prev.id === p.id && prev.n === n && prev.step === step && t < prev.until) return prev.label;
    const { benefit } = whorlPreview(this.ctx.save, this.ctx.layout, p, step);
    // In the room: what it does, and for a tank what it costs. The build view has the rest.
    const label = [step > 0 ? 'Fit Echo whorl' : 'Remove whorl', isTankKind(p.kind) ? `makes ×${1 + n + step}, eats ×${careFactor(1 + n + step)}` : benefit].join(' · ');
    this.tuneCache = { id: p.id, n, step, until: t + 500, label };
    return label;
  }

  private whorlPlates = new Map<number, { em: Graphics; key: string; count: number; fittedAt: number }>();
  private syncWhorlPlates(time: number): void {
    for (const sp of this.spots) {
      if (sp.what !== 'tune') continue;
      const id = sp.room.piece.id;
      let pl = this.whorlPlates.get(id);
      const x = sp.x;
      const y = sp.y - 122;
      if (!pl) {
        const g = new Graphics();
        g.roundRect(x - 26, y - 15, 52, 30, 6).fill({ color: COL.wallDark });
        g.roundRect(x - 26, y - 15, 52, 30, 6).stroke({ color: COL.chrome, width: 2 });
        g.rect(x - 22, y - 12, 44, 2).fill({ color: COL.chromeHi, alpha: 0.35 });
        for (const dx of [-11, 11]) {
          g.circle(x + dx, y + 1, 8).fill({ color: 0x15191b });
          g.circle(x + dx, y + 1, 8).stroke({ color: COL.chromeDark, width: 2 });
        }
        g.moveTo(x, y - 15).lineTo(x, y - 34).stroke({ color: COL.gold, width: 1.6, alpha: 0.7 });
        this.extraLit.addChild(g);
        const em = new Graphics();
        this.extraEm.addChild(em);
        pl = { em, key: '', count: -1, fittedAt: -10 };
        this.whorlPlates.set(id, pl);
      }
      const n = this.ctx.whorlsFitted(id);
      if (n > pl.count && pl.count >= 0) pl.fittedAt = time;
      pl.count = n;
      const flash = Math.max(0, 1 - (time - pl.fittedAt) / 0.85);
      const spare = this.ctx.whorlsFree() > 0;
      const blink = spare && n < WHORLS_PER_PIECE ? 0.35 + 0.35 * Math.sin(time * 3) : 0;
      const key = `${n}:${Math.round(blink * 12)}:${Math.round(flash * 24)}`;
      if (key === pl.key) continue;
      pl.key = key;
      const em = pl.em.clear();
      [-11, 11].forEach((dx, i) => {
        if (i < n) {
          em.circle(x + dx, y + 1, 10).fill({ color: 0x8ff4ff, alpha: 0.2 });
          if (flash && i === n - 1) em.circle(x + dx, y + 1, 7 + 30 * (1 - flash)).stroke({ color: 0xc8fcff, width: 2, alpha: flash });
          em.circle(x + dx, y + 1, 6).fill({ color: 0x8ff4ff, alpha: 0.9 });
          em.circle(x + dx - 2, y - 1, 2).fill({ color: 0xffffff, alpha: 0.8 });
        } else if (i === n && blink > 0) em.circle(x + dx, y + 1, 6.5).stroke({ color: COL.lime, width: 1.6, alpha: blink });
      });
    }
  }

  /** The four cradles in a Hatchery room, where its eggs and young sit. */
  private cradles(r: Room): { x: number; y: number }[] {
    const b = this.box(r);
    const out: { x: number; y: number }[] = [];
    for (let i = 0; i < HATCH_CAP; i++) out.push({ x: b.ox + 80 + i * ((b.ow - 260) / (HATCH_CAP - 1)), y: b.bottom - 76 });
    return out;
  }
  /** The farm's planter tiers (y of each trough top). */
  private farmTiers(r: Room): number[] {
    const b = this.box(r);
    return [b.bottom - 96, b.bottom - 22];
  }

  private syncNest(time: number, dt: number): void {
    const rooms = this.level.rooms.filter((r) => r.kind === 'hatch').sort((a, b) => a.piece.id - b.piece.id);
    const slots = rooms.flatMap((r) => this.cradles(r).map((q) => ({ ...q, on: this.powered(r.piece.id) })));
    const list = this.ctx.nursery();
    const keep = new Set<number>();
    list.forEach((c, i) => {
      const q = slots[i];
      if (!q) return;
      keep.add(c.id);
      let n = this.nest.get(c.id);
      if (!n || n.stage !== c.stage) {
        n?.c.destroy();
        const cr = new Critter(c.species, c.stage, c.id, traitsOf(c), this.ctx.livingCreatures);
        this.extraLit.addChild(cr.view);
        this.extraEm.addChild(cr.emissive);
        this.extraGlow.addChild(cr.glow);
        n = { c: cr, stage: c.stage };
        this.nest.set(c.id, n);
      }
      // Eggs rest in the bowl; the young circle slowly under the bell.
      const egg = c.stage === 'egg';
      const ph = time * 0.8 + c.id;
      const x = egg ? q.x : q.x + Math.sin(ph) * 12;
      const y = egg ? q.y + 12 : q.y - 6 + Math.sin(ph * 1.7) * 4;
      n.c.update(dt, time, x, y, egg ? 0 : Math.cos(ph) * 12, 0, { vigour: q.on ? 0.9 : 0.4, sleepy: isSleepy(this.ctx.save, c) ? 0.6 : 0, size: egg ? 1.2 : 1.05 });
    });
    for (const [id, n] of this.nest)
      if (!keep.has(id)) {
        n.c.destroy();
        this.nest.delete(id);
      }
  }

  private syncCrops(time: number): void {
    const hasTroughArt = !!getPropArt().interior.farm_trough;
    for (const r of this.level.rooms) {
      if (r.kind !== 'farm') continue;
      if (hasTroughArt || this.paintedRooms.includes(r)) {
        // Painted farm_trough planters already depict lush kelp & foliage; skip the procedural zigzag ribbons.
        const old = this.crops.get(r.piece.id);
        if (old) {
          old.plants.forEach((p) => destroyTree(p));
          this.crops.delete(r.piece.id);
        }
        continue;
      }
      const f = this.ctx.farmCrop(r.piece.id);
      const plant: PlantId = f.grow === 'fibre' ? 'kelp' : f.grow === 'resin' ? 'bladder' : f.grow;
      let cr = this.crops.get(r.piece.id);
      if (!cr || cr.key !== plant) {
        cr?.plants.forEach((p) => destroyTree(p));
        const b = this.box(r);
        const plants: Container[] = [];
        for (const ty of this.farmTiers(r))
          for (let x = b.ox + 140; x < b.ox + b.ow - 130; x += 52) {
            const p = drawPlant(plant);
            p.position.set(x + ((x * 13) % 9), ty + 3);
            this.extraLit.addChildAt(p, 0);
            plants.push(p);
          }
        cr = { key: plant, plants };
        this.crops.set(r.piece.id, cr);
      }
      // The crop grows as the farm works towards the next harvest, and sways in the pumped water.
      const on = this.powered(r.piece.id);
      const sc = (plant === 'kelp' ? 0.95 : 1.5) * (0.6 + 0.4 * f.progress);
      cr.plants.forEach((p, i) => {
        p.scale.set(i % 2 ? -sc : sc, sc);
        p.skew.x = on ? Math.sin(time * 0.9 + i * 1.3) * 0.08 : 0;
      });
    }
  }
  private detached = false;
  detach(): void {
    if (this.detached) return;
    this.detached = true;
    dockedRiders?.view.removeFromParent();
    dockedRiders?.emissive.removeFromParent();
    if (dockedSub3dCache?.sprite.parent) dockedSub3dCache.sprite.parent.removeChild(dockedSub3dCache.sprite);
    this.tankLife.destroy();
    // destroyTree: destroy() alone would leave its props and their contact shadows parentless, each
    // holding Pixi render data until the renderer's own GC finds them (P10i.1).
    destroyTree(this.roomFixtures);
    for (const n of this.nest.values()) n.c.destroy();
    this.nest.clear();
    this.crops.clear();
    this.bots.destroy();
    this.ocean?.clear();
    this.ocean?.root.destroy();
    this.oceanSurround?.destroy();
    this.housingHull?.destroy();
    if (this.painted) {
      this.painted.destroy();
      release('dome');
    }
    this.shells?.destroy();
    this.paintedBack?.destroy();
    for (const c of [this.extraLit, this.extraEm, this.extraGlow]) destroyTree(c);
  }
  private syncKeepsakes(): void {
    const save = this.ctx.save;
    const stage = petrelDone(save);
    this.painted?.survey(stage === PETREL_DELIVERIES.length ? 2 : save.scans.length ? 1 : 0, save.drone === 'active');
    const load = this.ctx.shipment();
    const fitting = load && save.playSeconds - load.start < 1;
    this.shells?.showKeepsakes(save, fitting ? stage - 1 : stage);
  }

  private syncClock = 0;
  tick(dt: number, time: number, x0: number, x1: number): void {
    this.painted?.update((id) => this.powered(id));
    this.shells?.update((id) => this.powered(id));
    if (this.detached) return;
    this.syncClock -= dt;
    if (this.syncClock <= 0) {
      this.syncClock = 0.4;
      this.syncKeepsakes();
      this.tankLife.sync(this.ctx.save, this.ctx.layout);
    }
    this.tankLife.update(dt, time, this.ctx.save, x0, x1);
    this.syncNest(time, dt);
    this.syncCrops(time);
    this.syncWhorlPlates(time);
    this.bots.update(dt, time, this.ctx.save, this.helperPlaces());
  }
  /** Milestone 9: where the camera frames a room while its panel is open (the Hatchery). */
  roomFocus(id: number): { x: number; y: number; h: number } | null {
    const r = this.level.rooms.find((q) => q.piece.id === id);
    if (!r) return null;
    const b = this.box(r);
    return { x: b.cx, y: b.bottom - 90, h: 340 };
  }
  /** Re-read the tanks now (a creature was added, moved or a plant planted). */
  syncTanks(): void {
    if (!this.detached) this.tankLife.sync(this.ctx.save, this.ctx.layout);
  }
  /** Milestone 9: where the camera frames a tank while it is tended indoors. */
  tankFocus(id: number): { x: number; y: number; h: number } | null {
    const t = this.tanks.find((q) => q.room.piece.id === id);
    if (!t) return null;
    if (this.ctx.panorama) {
      const b = this.box(t.room);
      return { x: b.cx, y: t.y + t.h / 2 + 20, h: Math.max(382, b.ow * 0.68, t.h + 150) };
    }
    return { x: t.x + t.w / 2, y: t.y + t.h / 2 + 20, h: Math.max(320, t.h + 150) };
  }

  /** Where to step in when climbing up out of the sub into a dock. */
  dockSpawn(dockId: number): { x: number; y: number } | null {
    const r = this.level.rooms.find((q) => q.piece.id === dockId);
    if (!r) return null;
    const b = this.box(r);
    return { x: b.cx + 130, y: b.floor(0) };
  }

  moonpoolLadder(dockId: number): { x: number; y: number } | null {
    const r = this.level.rooms.find((q) => q.kind === 'dock' && q.piece.id === dockId);
    return r ? { x: (poolLadderTile(r) + 0.5) * T, y: this.box(r).floor(0) + 2 * T } : null;
  }

  /** Where Kestrel climbs down into a berthed KS-1 in the left Sub Berth bay. */
  subBerthPos(dockId: number): { x: number; y: number } | null {
    const r = this.level.rooms.find((q) => q.kind === 'dock' && q.piece.id === dockId);
    if (!r) return null;
    const b = this.box(r);
    return { x: b.ox + b.ow * 0.36, y: b.floor(0) + 2.2 * T };
  }

  moonpoolAt(x: number, y: number): Placed | undefined {
    return this.level.rooms.find((r) => {
      if (r.kind !== 'dock' || Math.abs(x - (poolLadderTile(r) + 0.5) * T) >= T / 2) return false;
      const top = this.box(r).floor(0);
      return y >= top - 2 && y <= top + 2.5 * T;
    })?.piece;
  }

  /** The ceiling height of one level of a room (0 = the top level), plus a lane offset. */
  private laneY(r: Room, k: number, lane: number): number {
    return (k === 0 ? r.ty0 + 1 : r.ty0 + k * CH) * T + 24 + lane * 9;
  }
  private levelOf(r: Room, gy: number): number {
    return r.piece.gy + r.h - 1 - gy;
  }
  /** Where a line meets a machine, indoors: its port, scaled up from the outside art. */
  private portX(r: Room, kind: 'belt' | 'pipe', dir: 'in' | 'out'): number {
    const cx = (r.tx0 + r.tw / 2) * T;
    const k = (CW * T) / 112;
    if (r.kind === 'tank' || r.kind === 'gtank') return cx + (kind === 'pipe' ? 28 : -28) * k;
    if (r.kind === 'press') return cx + (dir === 'in' ? -62 : 62) * k;
    return cx + (kind === 'belt' ? -22 : 22) * k;
  }
  /** Pieces joined end to end, from one to another (through doorways and shafts). */
  private piecePath(from: number, to: number): Placed[] | null {
    const layout = this.ctx.layout;
    const byId = new Map(layout.pieces.map((p) => [p.id, p]));
    const prev = new Map<number, number>([[from, -1]]);
    const queue = [from];
    while (queue.length) {
      const id = queue.shift()!;
      if (id === to) break;
      for (const n of layout.links.get(id) ?? []) {
        const q = byId.get(n);
        if (!q || !isDone(q) || prev.has(n)) continue;
        prev.set(n, id);
        queue.push(n);
      }
    }
    if (!prev.has(to)) return null;
    const out: Placed[] = [];
    for (let id = to; id !== -1; id = prev.get(id)!) out.push(byId.get(id)!);
    return out.reverse();
  }
  /**
   * A line's route indoors: out of its machine, up to the ceiling, along the
   * ceilings of every room between (through the walls at doorways, up and
   * down the shafts), and into the other machine.
   */
  private routeLine(l: SavedLine, lane: number): [number, number][] | null {
    const path = this.piecePath(l.from, l.to);
    if (!path) return null;
    const rooms = path.map((p) => this.level.rooms.find((r) => r.piece.id === p.id)!);
    if (rooms.some((r) => !r)) return null;
    const pts: [number, number][] = [];
    const push = (x: number, y: number) => {
      const t = pts[pts.length - 1];
      if (!t || t[0] !== x || t[1] !== y) pts.push([x, y]);
    };
    const wallX = (r: Room) => (r.tx0 + 1) * T + 10;
    let k = 0;
    const goLevel = (r: Room, to: number) => {
      if (k === to) return;
      push(wallX(r), this.laneY(r, k, lane));
      push(wallX(r), this.laneY(r, to, lane));
      k = to;
    };
    push(this.portX(rooms[0], l.kind, 'out'), this.laneY(rooms[0], 0, lane));
    for (let i = 0; i + 1 < path.length; i++) {
      const P = path[i];
      const Q = path[i + 1];
      const rP = rooms[i];
      const rQ = rooms[i + 1];
      const c = collarsOf(P).find((q) => this.ctx.layout.collarPartner(q)?.id === Q.id);
      if (!c) return null;
      const kP = this.levelOf(rP, c.gy);
      const kQ = this.levelOf(rQ, c.dir === 'U' ? c.gy + 1 : c.dir === 'D' ? c.gy - 1 : c.gy);
      goLevel(rP, kP);
      const tx = rP.tx0 + (c.gx - P.gx) * CW;
      if (c.dir === 'L' || c.dir === 'R') {
        const xb = c.dir === 'R' ? (tx + CW) * T : tx * T;
        push(xb, this.laneY(rP, kP, lane));
        push(xb, this.laneY(rQ, kQ, lane));
      } else {
        const sx = (tx + CW / 2) * T + T - 7;
        push(sx, this.laneY(rP, kP, lane));
        push(sx, this.laneY(rQ, kQ, lane));
      }
      k = kQ;
    }
    const last = rooms[rooms.length - 1];
    goLevel(last, 0);
    push(this.portX(last, l.kind, 'in'), this.laneY(last, 0, lane));
    return pts;
  }

  /** A room's open area and floor heights, in units. */
  private box(r: Room) {
    const ox = (r.tx0 + 1) * T;
    const oy = (r.ty0 + 1) * T;
    const ow = (r.tw - 2) * T;
    const oh = (r.th - 2) * T;
    /** Floor height of level k from the top (0 = top level). */
    const floor = (k: number) => (r.ty0 + (k + 1) * CH - 1) * T;
    return { ox, oy, ow, oh, floor, bottom: floor(r.h - 1), cx: ox + ow / 2 };
  }

  /** Fixed sightline to the bottom edge of the bay. It does not track the walking camera. */
  private seabedSightline(r: Room): number {
    const b = this.box(r);
    const { x, y, sx, sy } = this.level.exterior;
    const tank = r.kind === 'tank' || r.kind === 'gtank';
    const sampleX = tank ? b.ox + b.ow * 0.80 : b.cx;
    const seaFloor = groundY(x + sampleX * sx);
    const atSill = y + (b.floor(0) - (tank ? 79 : 67)) * sy + OCEAN_POOL_DEPTH;
    return Math.max(0, Math.min(650, (seaFloor - atSill) / sy));
  }

  private planRoom(r: Room): void {
    const b = this.box(r);
    const id = r.piece.id;
    const add = (x: number, y: number, what: Spot['what'], rad = 46) => this.spots.push({ room: r, x, y, r: rad, what });
    switch (r.kind) {
      case 'dome':
        add(b.cx, b.bottom, 'airlock', 56);
        add(b.ox + b.ow - 90, b.floor(0), 'planner', 60);
        break;
      case 'bedroom':
        add(b.ox + 165, b.floor(0), 'rest', 88);
        break;
      case 'storage':
      case 'sorter':
        add(b.cx, b.bottom, 'unload', 120);
        break;
      case 'tank':
      case 'gtank': {
        const top = b.oy + 14;
        const bot = b.bottom - 22;
        const serviceBay = this.ctx.panorama ? 170 : this.ocean ? 76 : 0;
        const x = b.ox + (this.ctx.panorama ? 27 : 30);
        this.tanks.push({ room: r, x, y: top, w: b.ow - 60 - serviceBay, h: bot - top });
        if (this.ctx.livingBases) {
          const { consoleX, trayX } = habitatStations(b.ox, b.ow);
          add(consoleX, b.bottom, 'habitat', 100);
          add(trayX, b.bottom, 'habitat-tray', 100);
        } else {
          add(b.cx, b.bottom, 'tank', b.ow / 2 - 20);
          if (r.h > 1) add(b.cx, b.floor(0), 'tank', b.ow / 2 - 60);
        }
        break;
      }
      case 'lab':
      case 'workshop':
        add(b.cx, b.bottom, 'station', 110);
        break;
      case 'dock':
        // 4-wide Moon Pool: Dock Controls on far left, KS-1 Sub Berth left-center, Diver Swim-Up Ladder on the right.
        add(b.ox + 92, b.floor(0), 'dock', 68);
        if (this.ctx.subDocked(id)) add(b.ox + b.ow * 0.36, b.floor(0), 'board', 82);
        break;
      case 'recomp':
        add(b.ox + b.ow * 0.62, b.bottom, 'recomp', 70);
        add(b.ox + 70, b.bottom, 'info', 60);
        break;
      case 'thermal':
        add(b.cx, b.bottom, 'info', 120);
        break;
      case 'works':
        add(b.cx, b.bottom, 'works', 130);
        break;
      case 'turbine':
        if (this.paintedRooms.includes(r)) this.turbines.push({ x: r.tx0 * T + PAINTED_ROOMS.turbine.hub[0], y: r.ty0 * T + PAINTED_ROOMS.turbine.hub[1], r: 60, id });
        else this.turbines.push({ x: b.ox + 140, y: b.floor(0) - 92, r: 64, id });
        add(b.cx, b.bottom, 'info', 120);
        break;
      case 'corridor':
        break;
      case 'hatch':
        add(b.ox + b.ow - 70, b.bottom, 'hatch', 90);
        add(b.cx - 60, b.bottom, 'hatch', 150);
        break;
      case 'farm':
        add(b.ox + 60, b.bottom, 'farm', 60);
        add(b.ox + b.ow - 60, b.bottom, 'farmtray', 60);
        add(b.cx, b.bottom, 'info', 120);
        break;
      case 'signal':
        add(b.cx, b.bottom, 'signal', 160);
        break;
      case 'press':
        // Over the painting the rack is on the right: one spot reaches it and the press.
        if (this.paintedRooms.includes(r)) add(b.ox + 420, b.bottom, 'info', 170);
        else add(b.cx, b.bottom, 'info', 130);
        if (openRecipes(this.ctx.save).length > 1) add(b.ox + RECIPE_X, b.bottom, 'recipe', 70);
        break;
      default:
        add(b.cx, b.bottom, 'info', 130);
    }
    // Fit Echo whorls right here (the socket plate on the wall above), once any have been found.
    if (PIECES[r.kind].whorls && this.ctx.save.whorls.length > 0) add(b.ox + b.ow - 56, r.kind === 'feeder' || r.kind === 'press' ? b.bottom : b.bottom, 'tune', 40);
    for (const d of this.level.doors)
      if (d.sealed && d.tx >= r.tx0 && d.tx < r.tx0 + r.tw && d.floorTy >= r.ty0 && d.floorTy < r.ty0 + r.th)
        this.spots.push({ room: r, x: (d.dir === 'L' ? d.tx + 1 : d.tx) * T, y: d.floorTy * T, r: 60, what: 'sealed', other: d.other });
  }

  deckAt(tx: number, ty: number): Texture | undefined {
    const r = this.level.rooms.find((q) => tx >= q.tx0 && tx < q.tx0 + q.tw && ty >= q.ty0 && ty < q.ty0 + q.th);
    return r ? familyDeck(wallFamily(r.kind)) : undefined;
  }

  /**
   * So the painted fittings sit in their rooms rather than on top of them (Colin, Nov 29, 2026):
   * every painted prop standing on a floor gets a soft contact shadow under it and a
   * tint toward its room's light.
   */
  private groundProps(roots: Container[]): void {
    const i = getPropArt().interior;
    const props = new Set<Texture>();
    for (const [k, t] of Object.entries(i)) if (t && !k.startsWith('wall_') && !k.startsWith('deck_') && k !== 'ladder_rung') props.add(t);
    const found: Sprite[] = [];
    const walk = (c: Container) => {
      for (const ch of c.children) {
        if (ch instanceof Sprite && props.has(ch.texture) && ch.anchor.y >= 0.95) found.push(ch);
        else if (ch.children?.length) walk(ch as Container);
      }
    };
    for (const r of roots) walk(r);
    for (const spr of found) {
      const parent = spr.parent;
      if (!parent) continue;
      const room = this.roomAt(spr.x, spr.y - 4);
      if (room) spr.tint = ROOM_TINT[wallFamily(room.kind)];
      const w = Math.abs(spr.width) * 0.9;
      const sh = new Graphics();
      for (const [k, a] of [[1, 0.16], [0.75, 0.16], [0.5, 0.18]] as const) sh.ellipse(spr.x - (spr.anchor.x - 0.5) * Math.abs(spr.width), spr.y - 2, (w / 2) * k + 6, 7 * k + 2).fill({ color: 0x0a0806, alpha: a });
      parent.addChildAt(sh, parent.getChildIndex(spr));
    }
  }

  powered(zone: number): boolean {
    return this.ctx.layout.powered.has(zone);
  }

  lights(): Light[] {
    const on = this.screens.filter((l) => {
      const z = (l as Light & { zone?: number }).zone;
      return z === undefined || this.powered(z);
    });
    const off = (id: number) => this.powered(id);
    return on.concat(this.painted?.lights(off) ?? [], this.shells?.lights(off) ?? []);
  }

  /** Is this point behind a painted room's front bars (paintedDome.ts)? */
  frontCovers(x: number, y: number): boolean {
    return this.painted?.covers(x, y) ?? false;
  }

  machineOffset(id: number, x: number, y: number) {
    const r = this.level.rooms.find(room => room.piece.id === id);
    return r && { x: (r.tx0 + r.tw / 2) * T - x, y: (r.ty0 + r.th / 2) * T - y };
  }

  /** Signs that hang in front of the rooms, beside those given to the interior itself. */
  frontSigns(): Text[] {
    return this.habitatForeground.children.filter((c): c is Text => c instanceof Text);
  }

  /** The way to the nearest room of a kind, floor first. Nothing once he is in it, or when there is none. */
  roomWay(kind: Placed['kind'], x: number, y: number): '' | '◂' | '▸' | '▴' | '▾' {
    let best: { dx: number; dy: number } | null = null;
    for (const r of this.level.rooms) {
      if (r.piece.kind !== kind) continue;
      const gap = (at: number, from: number, size: number) => at < from * T ? from * T - at : at > (from + size) * T ? (from + size) * T - at : 0;
      // His feet stand on the deck: measure from just above it, or the room below counts as his.
      const d = { dx: gap(x, r.tx0, r.tw), dy: gap(y - T / 2, r.ty0, r.th) };
      if (!best || Math.hypot(d.dx, d.dy) < Math.hypot(best.dx, best.dy)) best = d;
    }
    if (!best) return '';
    return best.dy ? (best.dy < 0 ? '▴' : '▾') : best.dx ? (best.dx < 0 ? '◂' : '▸') : '';
  }

  /** P27a: a brass selector on the press room's wall: one lamp per open recipe, in its part's colour. */
  private recipeDial(d: Graphics, x: number, y: number, id: number, on: boolean): void {
    const open = openRecipes(this.ctx.save);
    if (open.length < 2) return;
    const now = pressRecipe(this.ctx.save.machines[id]);
    const w = open.length * 19 + 8;
    d.roundRect(x - w / 2, y - 14, w, 28, 5).fill(0x242925).stroke({ color: 0x8f723c, width: 2 });
    open.forEach((r, i) => {
      const cx = x - w / 2 + 13.5 + i * 19;
      const lit = r === now;
      d.circle(cx, y, 8).fill(0x12181a).stroke({ color: lit ? 0xffdb87 : 0x5c4a28, width: lit ? 2.2 : 1.4 });
      d.circle(cx, y, 5.4).fill({ color: ITEM_COLOURS[r.makes][lit ? 1 : 0], alpha: lit ? (on ? 1 : 0.55) : 0.3 });
    });
  }

  private roomAt(x: number, y: number): Room | null {
    for (const r of this.level.rooms) if (x >= r.tx0 * T && x < (r.tx0 + r.tw) * T && y > r.ty0 * T && y <= (r.ty0 + r.th) * T) return r;
    return null;
  }

  act(x: number, y: number): InteriorAct | string | null {
    const c = this.ctx;
    let best: Spot | null = null;
    let bd = Infinity;
    for (const s of this.spots) {
      const d = Math.abs(x - s.x);
      if (d < s.r && Math.abs(y - s.y) < 30 && d < bd) {
        bd = d;
        best = s;
      }
    }
    if (!best) {
      const r = this.roomAt(x, y);
      if (r && r.kind === 'corridor' && r.piece.rot % 2 === 1) return null;
      return null;
    }
    const p = best.room.piece;
    const on = this.powered(p.id);
    const code = pieceCode(c.layout, p);
    // P11: plating can be lifted off the press rack by hand, with no second conveyor.
    const plates = p.kind === 'press' && best.what === 'info' ? c.trayCount(p.id) : 0;
    if (plates) return { key: `rack-`+p.id, label: `Take `+plates+` `+MATERIALS[pressRecipe(c.save.machines[p.id]).makes].name.toLowerCase()+` from the rack`, seconds: 0.5, done: () => c.takeTray(p.id) };
    if (p.kind === 'press' && best.what === 'info' && spareCopper(c.save.machines[p.id])) {
      return { key: 'copper-' + p.id, label: 'Recover spare copper', seconds: 0.5, done: () => c.takeCopper(p.id) };
    }
    const cure = ['info', 'unload', 'recomp', 'hatch', 'signal'].includes(best.what) ? c.powerOffer(p) : null;
    if (cure) return { key: 'power-' + p.id, label: cure, seconds: 0, tap: true, done: () => c.fixPower(p.id) };
    const waits = best.what === 'tank' || best.what === 'habitat' ? c.tankWaits(p.id) : null;
    switch (best.what) {
      case 'airlock':
        return { key: 'airlock', label: 'Go out through the airlock', seconds: 0.8, done: () => c.exit(p.id) };
      case 'planner':
        return { key: 'planner', label: 'Plan the base (build view)', seconds: 0, tap: true, done: () => c.build() };
      case 'unload': {
        const n = c.carried();
        if (!on) return `${code}: no power`;
        if (!n) return c.storageText();
        return { key: 'unload', label: `Unload ${n} item${n === 1 ? '' : 's'} into storage`, seconds: 0.5, done: () => c.unload(p.id) };
      }
      case 'tank': {
        const jar = c.jarLabel(p.id);
        if (jar) return { key: 'jar', label: jar, seconds: 0.6, done: () => c.deposit(p.id) };
        const n = c.trayCount(p.id);
        if (n && Math.abs(x - best.x) < 80) return { key: 'tray', label: `Take ${n} from the output tray`, seconds: 0.5, done: () => c.takeTray(p.id) };
        return { key: 'tend', label: `Tend ${code}${waits ? `: ${waits}` : ''}`, seconds: 0, tap: true, done: () => c.tend(p.id) };
      }
      case 'habitat':
        return { key: `habitat-${p.id}`, label: `Manage Habitat${waits ? `: ${waits}` : ''}`, seconds: 0, tap: true, done: () => c.tend(p.id) };
      case 'habitat-tray': {
        const count = c.trayCount(p.id);
        return count > 0
          ? { key: `habitat-tray-${p.id}`, label: `Collect Items (${count})`, seconds: 0.35, done: () => c.takeTray(p.id) }
          : 'Collection tray empty';
      }
      case 'station':
        return { key: 'station', label: `Use the ${p.kind === 'lab' ? 'Lab' : 'Workshop'} (${code})`, seconds: 0, tap: true, done: () => c.station(p.id) };
      case 'dock':
        return { key: 'dock', label: `Dock controls (${code})`, seconds: 0, tap: true, done: () => c.dock(p.id) };
      case 'works':
        return { key: 'works', label: `Use the Petrel works (${code})`, seconds: 0, tap: true, done: () => c.works(p.id) };
      case 'recomp':
        if (!on) return `${code}: no power`;
        return { key: 'recomp', label: 'Cycle chamber: Acclimated buff (12m: +25% O₂, +15% speed, +10m depth) & 2-hit suit seal', seconds: 1.6, done: () => c.recompress() };
      case 'rest':
        return { key: 'rest', label: 'Rest in Quarters (restore suit & advance sky)', seconds: 0.8, done: () => c.restInBed?.() };
      case 'lift': {
        const to = best.to!;
        return {
          key: 'lift' + (best.up ? 'u' : 'd'),
          label: best.up ? 'Take the lift up' : 'Take the lift down',
          seconds: 0.5,
          done: () => c.lift(to.x, to.y),
        };
      }
      case 'board':
        return { key: 'board', label: 'Climb down into KS-1', seconds: 1, done: () => c.boardSub() };
      case 'tune': {
        // Fitted straight from the console (Colin, after the terrain pass): fit one while there
        // is room and a spare; once full (or out of spares), the same console takes one out.
        const free = c.whorlsFree();
        const n = c.whorlsFitted(p.id);
        if (!isDone(p)) return `${code} is still a frame: whorls fit once it is built`;
        if (n < WHORLS_PER_PIECE && free > 0)
          return { key: 'tune+' + n, label: this.tuneLabel(p, n, 1), seconds: 0.8, done: () => c.fitWhorl(p.id, 1) };
        if (n > 0) return { key: 'tune-' + n, label: this.tuneLabel(p, n, -1), seconds: 0.8, done: () => c.fitWhorl(p.id, -1) };
        return `${code}: no spare Echo whorls. They hide in quiet corners of the reef.`;
      }
      case 'recipe': {
        const open = openRecipes(c.save);
        const now = pressRecipe(c.save.machines[p.id]);
        const next = open[(open.indexOf(now) + 1) % open.length];
        return { key: 'recipe-' + next.makes, label: `Set it to ${MATERIALS[next.makes].name.toLowerCase()}: ${recipeText(next)}`, seconds: 0.6, done: () => c.setRecipe(p.id, next.makes) };
      }
      case 'sealed':
        return `Sealed hatch: ${PIECES[best.other!.kind].name.toLowerCase()} beyond is still a frame`;
      case 'hatch':
        if (!on) return `${code}: no power. The eggs are cooling: join it to a current turbine.`;
        return { key: 'hatch', label: `Use the Creature room (${code}): ${nurseryCount(c.nursery())}`, seconds: 0, tap: true, done: () => c.hatchery(p.id) };
      case 'farm':
        return { key: 'farm', label: 'Tend greenhouse', seconds: 0, tap: true, done: () => c.openGreenhouse(p.id) };
      case 'farmtray': {
        const f = c.farmCrop(p.id);
        if (f.tray > 0) return { key: 'ftray', label: `Take harvest (${f.tray})`, seconds: 0.4, done: () => c.farmTake(p.id) };
        return 'Tray empty. Harvest at the left console or connect a conveyor.';
      }
      case 'signal': {
        if (!on) return `${code}: no power. Join it to a current turbine.`;
        const l = c.signalLabel();
        return l.ok ? { key: 'signal', label: l.text, seconds: 0, tap: true, done: () => c.signalRead() } : l.text;
      }
      default:
        return c.status(p);
    }
  }

  // -------------------------------------------------------------------------

  decorate(g: Graphics, e: Graphics, gl: Graphics, addLamp: AddLamp, addText: (t: Text) => void, phase: 'back' | 'front', wallTexture?: Texture): void {
    const rand = mulberry32(WORLD_SEED ^ 0x5eba5e);
    if (phase === 'back') {
      this.screens = [];
      this.storageCrates.clear();
      this.roomFixtures.clear();
      for (const child of this.roomFixtures.removeChildren()) destroyTree(child);
      this.ocean?.clear();
      if (dockedSub3dCache?.sprite.parent === this.habitatForeground) {
        this.habitatForeground.removeChild(dockedSub3dCache.sprite);
      }
      dockedRiders?.view.removeFromParent();
      dockedRiders?.emissive.removeFromParent();
      for (const child of this.habitatForeground.removeChildren()) destroyTree(child);
      if (this.rooms3d && this.ctx.renderer) {
        // In 3D, the rooms' walls are drawn apart, baked and stood back in the hull (earthBase3d.ts).
        const walls = new Graphics();
        for (const r of this.level.rooms) this.drawRoom(r, walls, e, gl, addLamp, addText, rand, wallTexture);
        // (The machines and fittings hung on the walls stay where they were, in front.)
        for (const c of [...walls.children]) g.addChild(c);
        this.bakeRooms(walls, this.ctx.renderer, this.rooms3d);
        walls.destroy();
      } else for (const r of this.level.rooms) this.drawRoom(r, g, e, gl, addLamp, addText, rand, wallTexture);
      this.groundProps([g, this.roomFixtures, this.habitatForeground, this.extraLit]);
      return;
    }
    // Doorways: chrome flanges round each one, or a shut hatch where the next piece is a frame.
    for (const d of this.level.doors) {
      // A painted room has its own door frame; a sealed one still shows its hatch.
      if (!d.sealed && this.tileHidden(d.tx, d.floorTy)) continue;
      const x = (d.dir === 'L' ? d.tx : d.tx) * T;
      const top = (d.floorTy - 3) * T;
      const h = 3 * T;
      if (d.sealed) {
        const fx = d.dir === 'L' ? x + T : x;
        g.roundRect(fx - 10, top - 6, 20, h + 6, 6).fill({ color: COL.chromeDark });
        g.roundRect(fx - 7, top, 14, h, 4).fill({ color: COL.wallDark });
        g.rect(fx - 7, top + h / 2 - 2, 14, 4).fill({ color: COL.gold, alpha: 0.8 });
        e.circle(fx, top - 14, 3).fill({ color: COL.red });
        gl.circle(fx, top - 14, 9).fill({ color: COL.red, alpha: 0.5 });
      } else {
        // A thick flange where this wall meets the next room's.
        g.rect(x, top - 10, T, 10).fill({ color: COL.chrome });
        g.rect(x, top - 10, T, 3).fill({ color: COL.chromeHi, alpha: 0.8 });
        const edge = d.dir === 'L' ? x + 2 : x + T - 8;
        g.rect(edge, top - 10, 6, h + 10).fill({ color: COL.chromeDark });
        g.rect(x, top, T, h).fill({ color: COL.wallDark, alpha: 0.5 });
        for (let k = 8; k < h; k += 24) g.rect(x + 4, top + k, T - 8, 2).fill({ color: COL.seam, alpha: 0.6 });
      }
    }
    for (const h of this.level.hatches) {
      const x = h.tx * T;
      const y = h.ty * T;
      g.rect(x - 6, y + 10, T + 12, 18).fill({ color: COL.chromeDark });
      g.rect(x - 2, y + 16, T + 4, 4).fill({ color: COL.gold, alpha: 0.8 });
      e.circle(x + T / 2, y + 6, 2.5).fill({ color: COL.red });
    }
    this.drawRoutes(g, e);
    for (const l of this.level.lifts) {
      g.roundRect(l.x - 30, l.y - 8, 60, 8, 3).fill({ color: COL.chrome });
      g.rect(l.x - 30, l.y - 8, 60, 2).fill({ color: COL.chromeHi, alpha: 0.8 });
      g.roundRect(l.x - 22, l.y - 112, 44, 104, 6).fill({ color: COL.wallDark, alpha: 0.85 });
      g.roundRect(l.x - 22, l.y - 112, 44, 104, 6).stroke({ color: COL.chromeDark, width: 2 });
      g.rect(l.x - 22, l.y - 112, 44, 5).fill({ color: COL.chrome });
      const dir = l.up ? -1 : 1;
      for (let k = 0; k < 3; k++) {
        const cy = l.y - 62 + dir * (k * 14 - 14);
        e.moveTo(l.x - 10, cy - dir * 6).lineTo(l.x, cy + dir * 6).lineTo(l.x + 10, cy - dir * 6).stroke({ color: COL.lime, width: 2.5, alpha: 0.5 + 0.15 * k });
      }
      e.rect(l.x + 16, l.y - 108, 3, 3).fill({ color: COL.red });
    }
    // Open collars on the outside: recessed riveted brass-bezel portholes onto the water (behind Kestrel).
    // (Not with the painted walls, which have their own: Colin, Nov 29, 2026.)
    for (const p of getPropArt().interior.wall_passage ? [] : this.level.ports) {
      g.circle(p.x, p.y, 23).fill({ color: 0x192224 });
      g.circle(p.x, p.y, 21.5).fill({ color: 0x7b6334 }).stroke({ color: 0x3b2d14, width: 1.6 });
      g.circle(p.x, p.y, 19).stroke({ color: 0xc8a962, width: 1.1, alpha: 0.72 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.25;
        g.circle(p.x + Math.cos(a) * 19.8, p.y + Math.sin(a) * 19.8, 1.5).fill({ color: 0x382a12 });
        g.circle(p.x + Math.cos(a) * 19.8 - 0.4, p.y + Math.sin(a) * 19.8 - 0.4, 0.6).fill({ color: 0xe6ca84, alpha: 0.85 });
      }
      g.circle(p.x, p.y, 16.5).fill({ color: 0x102730 });
      g.circle(p.x, p.y - 2, 14.5).fill({ color: 0x215564, alpha: 0.85 });
      g.circle(p.x - 2, p.y - 5, 10).fill({ color: 0x3c848c, alpha: 0.45 });
      const ga0 = Math.PI * 1.1;
      g.moveTo(p.x + Math.cos(ga0) * 13, p.y + Math.sin(ga0) * 13)
        .arc(p.x, p.y, 13, ga0, Math.PI * 1.55)
        .stroke({ color: 0xcbe8e2, width: 1.8, alpha: 0.42, cap: 'round' });
      g.circle(p.x, p.y, 16.5).stroke({ color: 0x0b161a, width: 1.8 });
    }
  }

  /** Conveyors and feed pipes along the ceilings, with a junction box where they meet a machine. */
  private drawRoutes(g: Graphics, _e: Graphics): void {
    for (const r of this.routes) {
      const belt = r.kind === 'belt';
      const w = belt ? 9 : 6;
      for (let i = 1; i < r.pts.length; i++) {
        const [ax, ay] = r.pts[i - 1];
        const [bx, by] = r.pts[i];
        const x0 = Math.min(ax, bx);
        const y0 = Math.min(ay, by);
        const horiz = Math.abs(by - ay) < 0.5;
        const len = horiz ? Math.abs(bx - ax) : Math.abs(by - ay);
        if (belt) {
          // A weathered dark belt on a riveted cast-iron cradle with brass rollers.
          if (horiz) {
            g.rect(x0, ay - w / 2 - 2.5, len, w + 5).fill({ color: 0x141b1d });
            g.rect(x0, ay - w / 2 - 1.5, len, w + 3).fill({ color: 0x333e40 });
            g.rect(x0, ay - w / 2, len, w).fill({ color: 0x1b1e1c });
            g.rect(x0, ay - w / 2 + 0.5, len, 1.5).fill({ color: 0x5c5a50, alpha: 0.75 });
            for (let x = x0 + 6; x < x0 + len - 3; x += 16) {
              g.circle(x, ay + w / 2 + 2, 1.9).fill({ color: 0x1a2224 });
              g.circle(x - 0.3, ay + w / 2 + 1.7, 1.0).fill({ color: 0xb69452 });
            }
          } else {
            g.rect(ax - w / 2 - 2.5, y0, w + 5, len).fill({ color: 0x141b1d });
            g.rect(ax - w / 2 - 1.5, y0, w + 3, len).fill({ color: 0x333e40 });
            g.rect(ax - w / 2, y0, w, len).fill({ color: 0x1b1e1c });
            for (let y = y0 + 6; y < y0 + len - 3; y += 16) {
              g.circle(ax + w / 2 + 2, y, 1.9).fill({ color: 0x1a2224 });
              g.circle(ax + w / 2 + 1.7, y - 0.3, 1.0).fill({ color: 0xb69452 });
            }
          }
        } else if (horiz) {
          // Tarnished brass pipe matching CT-1's brass conduit, with riveted dark-iron collars.
          g.rect(x0, ay - w / 2 - 1.2, len, w + 2.4).fill({ color: 0x161e20 });
          g.rect(x0, ay - w / 2, len, w).fill({ color: 0x9c7b38 });
          g.rect(x0, ay - w / 2 + 0.8, len, 1.8).fill({ color: 0xe6ca80, alpha: 0.6 });
          g.rect(x0, ay + w / 2 - 1.8, len, 1.8).fill({ color: 0x453518, alpha: 0.65 });
          for (let x = x0 + 14; x < x0 + len - 4; x += 60) {
            g.roundRect(x - 1, ay - w / 2 - 2.2, 6, w + 4.4, 1.2).fill({ color: 0x3b4646 }).stroke({ color: 0x141c1e, width: 1 });
            g.circle(x + 2, ay, 0.9).fill({ color: 0xd2b068 });
          }
        } else {
          g.rect(ax - w / 2 - 1.2, y0, w + 2.4, len).fill({ color: 0x161e20 });
          g.rect(ax - w / 2, y0, w, len).fill({ color: 0x9c7b38 });
          g.rect(ax - w / 2 + 0.8, y0, 1.8, len).fill({ color: 0xe6ca80, alpha: 0.6 });
          g.rect(ax + w / 2 - 1.8, y0, 1.8, len).fill({ color: 0x453518, alpha: 0.65 });
          for (let y = y0 + 14; y < y0 + len - 4; y += 60) {
            g.roundRect(ax - w / 2 - 2.2, y - 1, w + 4.4, 6, 1.2).fill({ color: 0x3b4646 }).stroke({ color: 0x141c1e, width: 1 });
            g.circle(ax, y + 2, 0.9).fill({ color: 0xd2b068 });
          }
        }
        if (i > 1) {
          g.circle(ax, ay, w / 2 + 2.6).fill({ color: 0x3b4646 }).stroke({ color: 0x141c1e, width: 1.2 });
          g.circle(ax - 0.6, ay - 0.6, 1.4).fill({ color: 0xd6b66e, alpha: 0.85 });
        }
      }
      // Drops into the machines at each end (clean riveted cast-iron & brass collar).
      for (const [px, py] of [[r.pts[0][0], r.pts[0][1]], [r.pts[r.pts.length - 1][0], r.pts[r.pts.length - 1][1]]] as const) {
        g.rect(px - 3.5, py, 7, 34).fill({ color: 0x161e20 });
        g.rect(px - 2.5, py, 5, 34).fill({ color: belt ? 0x333e40 : 0x8a6d32 });
        g.roundRect(px - 10, py + 30, 20, 10, 2.5).fill({ color: 0x3b4646 }).stroke({ color: 0x141c1e, width: 1.2 });
        g.rect(px - 9, py + 31, 18, 2).fill({ color: 0xb6944e, alpha: 0.78 });
      }
    }
  }

  /** Each room's decks (or its one tall space): the openings the 3D rooms stand behind. */
  private decks(r: Room): { top: number; bottom: number }[] {
    const b = this.box(r);
    const tall = (this.ctx.livingBases && (r.kind === 'tank' || r.kind === 'gtank' || r.kind === 'dock')) || r.h === 1;
    if (tall) return [{ top: b.oy, bottom: b.bottom }];
    const out: { top: number; bottom: number }[] = [];
    for (let k = 0; k < r.h; k++) out.push({ top: k === 0 ? b.oy : b.floor(k - 1) + T, bottom: b.floor(k) });
    return out;
  }

  /** Bake each room's walls (drawn apart, in `walls`) and stand them back in the 3D rooms. */
  private bakeRooms(walls: Graphics, renderer: Renderer, rooms: EarthBase3D): void {
    const RES = 1.5;
    let n = 0;
    for (const r of this.level.rooms) {
      const b = this.box(r);
      const deck = familyDeck(wallFamily(r.kind));
      for (const d of this.decks(r)) {
        try {
          const out = renderer.extract.pixels({ target: walls, frame: new Rectangle(b.ox, d.top, b.ow, d.bottom - d.top), resolution: RES });
          rooms.setRoom(n++, b.ox, b.ox + b.ow, d.top, d.bottom, out.pixels, out.width, out.height, deck);
        } catch (err) {
          console.warn('A room could not be baked for 3D.', err);
        }
      }
    }
  }

  render3d(cx: number, cy: number, zoom: number, cssW: number, cssH: number): void {
    if (this.detached || !this.rooms3d) return;
    this.rooms3d.render(cx, cy, zoom, cssW, cssH, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, true, true);
  }

  private drawRoom(r: Room, g: Graphics, e: Graphics, gl: Graphics, addLamp: AddLamp, addText: (t: Text) => void, rand: () => number, wallTexture?: Texture): void {
    const b = this.box(r);
    const id = r.piece.id;
    const code = pieceCode(this.ctx.layout, r.piece);
    // Back wall: the painted wall for this kind of room (Nov 29, 2026), one copy per cell and level,
    // every other one mirrored; otherwise bevelled, riveted charcoal plates (prefers wall_bulkhead).
    const painted = getPropArt().interior[`wall_${wallFamily(r.kind)}`];
    const shelled = this.paintedRooms.includes(r);
    if (shelled && r.kind !== 'dome') {
      // A one-story painting is this room's walls, floor and equipment; its own lamps give the light.
      for (const [x, y, style] of PAINTED_ROOMS[paintedKindOf(r) as keyof typeof PAINTED_ROOMS].lamps) addLamp(r.tx0 * T + x, r.ty0 * T + y, id, style);
    } else if (shelled) {
      // The painted layers are this room's walls, floors and ladder. The upper deck keeps its light
      // without a fitting (it is all windows); the lower one lights the painting's two ceiling lamps.
      for (let c = 0; c < r.w; c++) addLamp((r.tx0 + c * CW + 5.5) * T, b.oy + 16, id, 'bare');
      for (const x of [320, 517]) addLamp(r.tx0 * T + x, r.ty0 * T + 242, id, 'glow');
    } else if (painted) {
      g.rect(b.ox, b.oy, b.ow, b.oh).fill({ color: DC.wall });
      const tall = this.ctx.livingBases && (r.kind === 'tank' || r.kind === 'gtank');
      if (tall) paintedWall(g, painted, b.ox, b.oy, b.ow, b.bottom - b.oy, CW * T, r.piece.gx);
      else for (let k = 0; k < r.h; k++) {
        const top = k === 0 ? b.oy : b.floor(k - 1) + T;
        paintedWall(g, painted, b.ox, top, b.ow, b.floor(k) - top, CW * T, k + r.piece.gx);
      }
    } else wallPanels(g, b.ox, b.oy, b.ow, b.oh, rand, getPropArt().interior.wall_bulkhead ?? wallTexture);
    // A conduit along the wall, under the line lanes, where the machines leave the wall clear.
    const conduit = r.kind === 'storage' || r.kind === 'sorter' || r.kind === 'lab' || r.kind === 'workshop' || r.kind === 'filter' || r.kind === 'dock';
    // A living habitat is one tall aquarium over a single floor (its bottom deck); the dock keeps its catwalk deck.
    const tallTank = this.ctx.livingBases && (r.kind === 'tank' || r.kind === 'gtank');
    const decks = this.ctx.livingBases && r.kind === 'dock' ? 1 : r.h;
    for (let k = tallTank ? r.h - 1 : 0; !shelled && k < decks; k++) {
      const f = b.floor(k);
      const ceil = k === 0 || tallTank ? b.oy : b.floor(k - 1) + T;
      if (this.ctx.livingBases && r.kind !== 'dome' && r.kind !== 'dock' && r.kind !== 'corridor' && r.kind !== 'tank' && r.kind !== 'gtank') {
        const height = f - ceil;
        if (getPropArt().interior.wall_bulkhead) {
          // Painted riveted bulkhead wall is already tiled behind this room — add only subtle warm depth vignette.
          g.rect(b.ox, ceil, b.ow, 18).fill({ color: 0x0d1517, alpha: 0.42 });
          g.rect(b.ox, f - 24, b.ow, 24).fill({ color: 0x0e1719, alpha: 0.34 });
        } else {
          g.rect(b.ox, ceil, b.ow, height).fill(workBayWall);
          g.rect(b.ox, f - 32, b.ow, 27).fill({ color: 0x283d3c, alpha: 0.71 });
          for (let x = b.ox + 8; x < b.ox + b.ow - 17; x += CW * T) {
            drawPressureRib(g, x, ceil + 10, height - 23, 12);
          }
          g.rect(b.ox + 19, ceil + 46, b.ow - 38, 2).fill({ color: 0xb79b69, alpha: 0.5 });
        }
      }
      // Grime gathers along the floor; a skirting plate; a gold line at waist height.
      floorGrime(g, b.ox, b.ow, f, rand);
      skirting(g, b.ox, b.ow, f);
      const tankWindow = this.ctx.livingBases && (r.kind === 'tank' || r.kind === 'gtank');
      const circuit = g;
      const dockWindow = this.ocean && r.kind === 'dock';
      const panoramicWall = this.ctx.panorama && (r.kind === 'dome' || r.kind === 'corridor' || r.kind === 'lab' || r.kind === 'workshop');
      const circuitY = f - (tankWindow ? 12 : 92);
      // (Painted walls have their own pipes and fittings: no drawn circuit line or conduit over them.)
      if (!dockWindow && !panoramicWall && !painted) {
        circuit.rect(b.ox, circuitY, b.ow, 1.6).fill({ color: COL.gold, alpha: 0.55 });
        for (let x = b.ox + 40; x < b.ox + b.ow - 40; x += 150) trace(circuit, x, circuitY, 90, rand, tankWindow ? 0.18 : 0.45);
      }
      if (conduit && !painted && f - ceil > 180) pipeRun(g, b.ox, b.ox + b.ow, ceil + 66, 3.5, DC.steel, DC.chrome, rand);
      // Sleek recessed dark-iron ceiling trim when painted walls are active (else legacy grey girder).
      if (getPropArt().interior.wall_bulkhead) {
        g.rect(b.ox, ceil, b.ow, 5).fill({ color: 0x1a2224 });
        g.rect(b.ox, ceil + 4, b.ow, 1.4).fill({ color: 0x8c6e38, alpha: 0.52 });
      } else {
        ceilingBeam(g, b.ox, b.ow, ceil, rand);
      }
      for (let c = 0; c < r.w; c++) addLamp((r.tx0 + c * CW + 5.5) * T, ceil + 16, id);
    }
    // The room's stencil code, high on the back wall.
    // (The Hatchery's goes over its console instead: its first heat lamp hangs here.)
    if (r.kind !== 'corridor' && r.kind !== 'hatch') addText(sign(code, b.ox + 70, b.oy + 26, 13));
    // Only the drawn wall has a fitting for the stencil lamp.
    if (!shelled) {
      g.circle(b.ox + 22, b.oy + 26, 3).fill({ color: COL.red });
      gl.circle(b.ox + 22, b.oy + 26, 8).fill({ color: COL.red, alpha: 0.35 });
    }

    const bot = b.bottom;
    // (Colin, Nov 29, 2026: the painted walls have their own windows, so the drawn ones go.)
    if (this.ctx.panorama && this.ocean && !painted && !shelled && (r.kind === 'lab' || r.kind === 'workshop')) {
      const glass = { x: b.ox + 24, y: b.oy + 22, w: b.ow - 48, h: bot - b.oy - 110 };
      drawHabitatFrame(g, glass, 9);
      this.ocean.add('panorama', glass);
    }
    switch (r.kind) {
      case 'bedroom': {
        // Spacious 3×2 Crew Quarters: upper panoramic loft with bunk, Beacon Lamp & ceiling mobile; lower Collector's Gallery with 3-tier display shelf.
        const fixtures = this.ctx.panorama ? this.roomFixtures : g;
        const propArt = getPropArt();
        const intArt = propArt.interior;
        const owned = new Set(this.ctx.save.roomDecor ?? []);
        const f0 = b.floor(0);
        // Panoramic upper observation window looking out into the reef/sky.
        if (this.ctx.panorama && this.ocean && !painted) {
          const glass = { x: b.ox + 34, y: b.oy + 22, w: b.ow - 68, h: f0 - b.oy - 82 };
          drawHabitatFrame(g, glass, 10);
          this.ocean.add('panorama', glass, undefined, { lookDown: this.seabedSightline(r) });
        }
        // Cozy woven rug & riveted timber bunk bed on the upper loft (left).
        // (Painted: the bunk, rug, bedside table, shelf and gallery are in the painting; owned decor is still placed on them.)
        if (!shelled) fixtures.roundRect(b.ox + 78, f0 - 4, 230, 5, 2).fill({ color: 0x5c3c2e, alpha: 0.9 });
        if (!shelled) fixtures.rect(b.ox + 88, f0 - 3, 210, 2).fill({ color: 0xc9a24a, alpha: 0.65 });
        if (shelled) {
          // nothing: the painted bunk
        } else if (intArt.bunk) {
          const spr = new Sprite(intArt.bunk);
          spr.anchor.set(0.5, 1);
          spr.scale.set(174 / Math.max(1, intArt.bunk.width));
          spr.position.set(b.ox + 165, f0);
          fixtures.addChild(spr);
        } else {
          fixtures.roundRect(b.ox + 85, f0 - 44, 156, 20, 4).fill({ color: COL.chromeDark });
          fixtures.roundRect(b.ox + 90, f0 - 54, 146, 14, 4).fill({ color: 0x4a5258 });
          fixtures.roundRect(b.ox + 92, f0 - 58, 34, 10, 4).fill({ color: 0xd8d0c0 });
        }
        addText(sign('CREW QUARTERS', b.cx, b.oy + 14, 9.5, 0xe5c397, 0.9));

        // Bedside table (upper loft, beside the bunk) — hosts the functional Survey Beacon Table Lamp!
        const nightX = shelled ? r.tx0 * T + 190 : b.ox + 292;
        if (!shelled) fixtures.roundRect(nightX - 24, f0 - 38, 48, 38, 3).fill({ color: 0x3b2d22 }).stroke({ color: 0x9e7d3a, width: 1.4 });
        if (!shelled) fixtures.rect(nightX - 26, f0 - 40, 52, 5).fill({ color: 0xb89347 });
        if (owned.has('beacon_lamp')) {
          const bTex = shelled ? undefined : propArt.landmarks.beacon;
          if (bTex) {
            const lampSpr = new Sprite(bTex);
            lampSpr.anchor.set(0.5, 1);
            lampSpr.scale.set(44 / Math.max(1, bTex.height));
            lampSpr.position.set(nightX, f0 - 39);
            fixtures.addChild(lampSpr);
          } else if (!shelled) {
            fixtures.roundRect(nightX - 6, f0 - 66, 12, 26, 3).fill({ color: 0x5c686e });
          }
          e.circle(nightX, f0 - 76, 6).fill({ color: 0xffe49c, alpha: 0.95 });
          gl.circle(nightX, f0 - 76, 38).fill({ color: 0xffc862, alpha: 0.36 });
          this.screens.push({ x: nightX, y: f0 - 74, radius: 240, intensity: 0.72, color: [1, 0.82, 0.45], zone: id } as Light);
        }

        // Clever enemy figurine placement #1: Hull Keeper Cast-Bronze Statuette on a loft display pedestal!
        if (owned.has('fig_keeper')) {
          const pedX = shelled ? r.tx0 * T + 861 : b.ox + b.ow - 128;
          if (!shelled) fixtures.roundRect(pedX - 24, f0 - 34, 48, 34, 3).fill({ color: 0x2b3438 }).stroke({ color: 0xb89347, width: 1.5 });
          if (!shelled) fixtures.rect(pedX - 28, f0 - 36, 56, 5).fill({ color: 0xc9a24a });
          const kTex = propArt.foes.keeper;
          if (kTex) {
            const ks = new Sprite(kTex);
            ks.anchor.set(0.5, 1);
            ks.scale.set(58 / Math.max(1, kTex.height));
            ks.position.set(pedX, f0 - 35);
            ks.tint = 0xe8c78a;
            fixtures.addChild(ks);
          }
          addText(sign('HULL KEEPER', pedX, f0 - 14, 6.5, 0xe5c397, 0.85));
        }

        // Clever enemy figurine placement #2: Weld Drone suspended from the upper ceiling beam on brass wire!
        if (owned.has('fig_drone')) {
          const dx = b.cx + 58;
          const dy = b.oy + 76;
          fixtures.moveTo(dx, b.oy + 12).lineTo(dx, dy - 16).stroke({ color: 0xb89347, width: 1.4, alpha: 0.85 });
          const dTex = propArt.foes.drone;
          if (dTex) {
            const ds = new Sprite(dTex);
            ds.anchor.set(0.5, 0.5);
            ds.scale.set(42 / Math.max(1, dTex.width));
            ds.position.set(dx, dy);
            fixtures.addChild(ds);
          }
        }

        // Lower deck: Built-in 3-tier walnut & tarnished-brass Collector's Display Shelf!
        // Painted: the shelf is in the painting (x 343-597, boards at y 326, 357 and 371); decor spreads over its narrower width.
        const shX = shelled ? r.tx0 * T + 343 : b.cx - 210;
        const shW = shelled ? 254 : 420;
        const shTop = shelled ? r.ty0 * T + 288 : bot - 168;
        const spread = shW / 420;
        if (!shelled) fixtures.roundRect(shX, shTop, shW, 162, 6).fill({ color: 0x261f1a, alpha: 0.94 }).stroke({ color: 0x9e7d3a, width: 2.2 });
        if (!shelled) fixtures.rect(shX + 4, shTop + 4, shW - 8, 12).fill({ color: 0x4b3828 });
        addText(sign('COLLECTOR’S DISPLAY SHELF', shelled ? shX + shW / 2 : b.cx, shTop - 10, 9, 0xe5c397, 0.9));
        const tiers = shelled ? [r.ty0 * T + 326, r.ty0 * T + 357, r.ty0 * T + 371] : [bot - 114, bot - 62, bot - 14];
        for (const ty of shelled ? [] : tiers) {
          fixtures.rect(shX + 8, ty, shW - 16, 7).fill({ color: 0x5c4430 });
          fixtures.rect(shX + 8, ty, shW - 16, 2).fill({ color: 0xc9a24a, alpha: 0.8 });
        }
        // Recycled-art shelf collectibles placed cleanly across the 3 display tiers.
        const placeTrinket = (tex: Texture | undefined, tx0: number, ty: number, maxH: number, tint = 0xffffff) => {
          const tx = shX + (tx0 - shX) * spread;
          // Small brass museum stand underneath each collectible.
          fixtures.roundRect(tx - 16, ty - 4, 32, 4, 1.5).fill({ color: 0xb89347 });
          if (tex) {
            const s = new Sprite(tex);
            s.anchor.set(0.5, 1);
            const sc = Math.min(maxH / Math.max(1, tex.height), 82 / Math.max(1, tex.width));
            s.scale.set(sc);
            s.position.set(tx, ty - 3);
            s.tint = tint;
            fixtures.addChild(s);
          }
        };
        if (owned.has('mini_anchor')) placeTrinket(propArt.decor.anchor, shX + 68, tiers[0], 42);
        if (owned.has('mini_buoy')) placeTrinket(propArt.landmarks.mooring_buoy, shX + 160, tiers[0], 42);
        if (owned.has('mini_whale')) {
          void loadIceArt('toy');
          placeTrinket(iceTexture('toy'), shX + 210, tiers[1], 46);
        }
        if (owned.has('mini_manatee')) {
          void loadRiverArt('toy');
          placeTrinket(riverTexture('toy'), shX + 380, tiers[1], 46);
        }
        if (owned.has('mini_octopus')) {
          void loadVillageArt('toy');
          placeTrinket(villageTexture('toy'), shX + 210, tiers[2], 48);
        }
        if (owned.has('mini_sled')) placeTrinket(propArt.landmarks.sled, shX + 265, tiers[0], 40);
        if (owned.has('mini_sub')) placeTrinket(propArt.vehicles.sub, shX + 356, tiers[0], 38);
        if (owned.has('mini_corvina')) placeTrinket(propArt.wrecks.corvina, shX + 122, tiers[1], 42);
        if (owned.has('mini_fulmar')) placeTrinket(propArt.wrecks.fulmar, shX + 296, tiers[1], 42);

        // Clever enemy figurine placement #3: Rust Tick perched cheekily on the lower-right shelf lip!
        if (owned.has('fig_tick')) placeTrinket(propArt.foes.tick, shX + shW - 54, tiers[2], 34);
        // Clever enemy figurine placement #4: Abyssal Spider poised on the upper-left shelf cornice!
        if (owned.has('fig_spider')) placeTrinket(getCreatureArt().spider, shX + 44, shTop + 2, 36);

        break;
      }
      case 'dome': {
        // Upper level: the glass dome itself, a lime-tinted window onto the sea, with chrome ribs.
        const f0 = b.floor(0);
        const wx = b.cx;
        const wy = f0 - 18;
        const rx = b.ow / 2 - 40;
        const ry = f0 - b.oy - 30;
        if (shelled) {
        } else if (this.ctx.panorama && this.ocean) {
          const glass = { x: b.ox + 25, y: b.oy + 25, w: b.ow - 50, h: f0 - b.oy - 55 };
          if (!painted) drawHabitatFrame(g, glass, 12);
          if (!painted) this.ocean.add('panorama', glass, undefined, { lookDown: this.seabedSightline(r) });
          // Lower side bays leave the pressure door and bunk at the center of the room.
          if (!painted) for (const x of [b.ox + 29, b.ox + b.ow - 128]) {
            const bay = { x, y: f0 + T + 59, w: 99, h: 84 };
            drawHabitatFrame(g, bay, 9);
            this.ocean.add('panorama', bay);
          }
          addText(sign('OBSERVATION DECK', wx, f0 - 22, 11, 0xe5ca9b, 0.9));
        } else if (this.ctx.livingBases) {
          drawObservationCrown(g, e, gl, { x: wx - rx, y: wy - ry + 23, w: rx * 2, h: ry - 23 });
          const shelf = f0 - 63;
          g.roundRect(b.ox + 80, shelf, 154, 12, 5).fill(0x5f6f64);
          g.roundRect(b.ox + 89, shelf - 10, 135, 13, 5).fill(0xad805d);
          g.rect(b.ox + 90, shelf + 12, 7, 50).fill(0x3f5355);
          g.rect(b.ox + 217, shelf + 12, 7, 50).fill(0x3f5355);
          addText(sign('OBSERVATION DECK', wx, b.oy + 31, 11, 0xd5bb8e));
        } else {
          const half = (ax: number, ay: number) => {
            const pts: number[] = [];
            for (let i = 0; i <= 32; i++) {
              const t = (i / 32) * Math.PI;
              pts.push(wx + Math.cos(t) * ax, wy - Math.sin(t) * ay);
            }
            return pts;
          };
          g.poly(half(rx + 8, ry + 8)).fill({ color: COL.chrome });
          g.poly(half(rx, ry)).fill({ color: COL.glassSea });
          g.poly(half(rx, ry)).fill({ color: 0x3a7a3a, alpha: 0.75 });
          g.poly(half(rx * 0.8, ry * 0.6)).fill({ color: 0x2a5a2a, alpha: 0.3 });
          for (const k of [-0.6, -0.3, 0, 0.3, 0.6]) g.rect(wx + k * rx - 2, wy - ry * Math.sqrt(1 - k * k), 4, ry * Math.sqrt(1 - k * k)).fill({ color: COL.chromeDark });
          g.rect(wx - rx - 8, wy - 4, rx * 2 + 16, 8).fill({ color: COL.chrome });
          e.moveTo(wx - rx * 0.7, wy - ry * 0.55).quadraticCurveTo(wx - rx * 0.2, wy - ry * 0.95, wx + rx * 0.3, wy - ry * 0.9).stroke({ color: 0xe8ffc0, width: 4, alpha: 0.18 });
        }
        // The base planner: painted drafting table when available, procedural fallback otherwise.
        const fixtures = this.ctx.panorama ? this.roomFixtures : g;
        const intArt = getPropArt().interior;
        const px = b.ox + b.ow - 90;
        if (intArt.planner) {
          const spr = new Sprite(intArt.planner);
          spr.anchor.set(0.5, 1);
          spr.scale.set(118 / Math.max(1, intArt.planner.width));
          spr.position.set(px, f0);
          fixtures.addChild(spr);
        } else {
          fixtures.roundRect(px - 44, f0 - 46, 88, 12, 3).fill({ color: COL.chromeDark });
          fixtures.rect(px - 6, f0 - 34, 12, 34).fill({ color: COL.wallDark });
          for (let i = 0; i < 6; i++) e.rect(px - 40 + i * 16, f0 - 50, 10, 4).fill({ color: COL.lime, alpha: 0.5 });
        }
        addText(sign('BASE PLANNER', px, f0 - 72, 9, 0xc6f03a, 0.85));
        this.screens.push({ x: px, y: f0 - 60, radius: 160, intensity: 0.5, color: [0.75, 0.95, 0.35], zone: id } as Light);
        // Lower level: the airlock, a bunk, and a galley console.
        const ax = b.cx;
        const ay = bot - 64;
        // The painted shell includes the door. The exit trigger lives in the room layout.
        if (shelled) break;
        if (this.ctx.livingBases && !intArt.airlock) {
          fixtures.roundRect(b.ox + 44, bot - 157, b.ow - 88, 144, 36).fill({ color: 0x475650, alpha: 0.88 });
          fixtures.roundRect(b.ox + 59, bot - 144, b.ow - 118, 111, 26).fill({ color: 0x292f31, alpha: 0.78 });
          fixtures.moveTo(b.ox + 72, bot - 146).lineTo(b.ox + b.ow - 72, bot - 146)
            .stroke({ color: 0x9d8464, width: 4, alpha: 0.81 });
          const y = bot - 115;
          for (const x of [b.ox + 120, b.ox + b.ow - 120]) {
            fixtures.roundRect(x - 38, y - 16, 76, 32, 12).fill(0x746a54);
            fixtures.roundRect(x - 28, y - 9, 56, 18, 6).fill(0x4b5f57);
            e.roundRect(x - 22, y - 6, 44, 12, 4).fill({ color: 0xd5ae78, alpha: 0.45 });
            gl.ellipse(x, y, 51, 27).fill({ color: 0xd5a674, alpha: 0.18 });
          }
        }
        if (intArt.airlock) {
          const spr = new Sprite(intArt.airlock);
          spr.anchor.set(0.5, 0.5);
          spr.scale.set(114 / Math.max(1, intArt.airlock.width));
          spr.position.set(ax, ay);
          fixtures.addChild(spr);
          fixtures.circle(ax, ay, 41).stroke({ color: COL.lime, width: 1.8, alpha: 0.45 });
        } else {
          fixtures.circle(ax, ay, 54).fill({ color: COL.chrome });
          fixtures.circle(ax, ay, 54).stroke({ color: COL.chromeDark, width: 3 });
          fixtures.circle(ax, ay, 42).fill({ color: COL.wallDark });
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            fixtures.circle(ax + Math.cos(a) * 48, ay + Math.sin(a) * 48, 2.4).fill({ color: COL.chromeDark });
          }
          fixtures.moveTo(ax - 28, ay).lineTo(ax + 28, ay).moveTo(ax, ay - 28).lineTo(ax, ay + 28).stroke({ color: COL.chrome, width: 5 });
          fixtures.circle(ax, ay, 10).fill({ color: COL.chrome });
          e.circle(ax, ay, 44).stroke({ color: COL.lime, width: 2, alpha: 0.6 });
          for (const [hx, hy] of [[-40, -40], [40, -40], [-40, 40], [40, 40]]) rivet(fixtures, ax + hx, ay + hy, 1.6);
        }
        addText(sign('AIRLOCK', ax, ay - 70, 10));
        hazard(fixtures, ax - 60, bot - 6, 120, 6);
        // Airlock dive-gear bench & suit locker on the left (the bunk now lives in Crew Quarters BR-1).
        if (shelled) {
          // Against the painting's dark wainscot: a lighter steel body, a brass top and pulls, and
          // the name on a plate of its own.
          fixtures.roundRect(b.ox + 84, bot - 30, 100, 30, 4).fill({ color: 0x567072 }).stroke({ color: 0xe0c078, width: 1.8 });
          fixtures.rect(b.ox + 85, bot - 31, 98, 5).fill({ color: 0xf0d48c });
          for (let i = 0; i < 3; i++) {
            const x = b.ox + 94 + i * 30;
            fixtures.roundRect(x, bot - 21, 22, 16, 2).fill({ color: 0x23343a }).stroke({ color: 0x93aaa6, width: 1 });
            fixtures.rect(x + 6, bot - 17, 10, 2.5).fill({ color: 0xf0d48c });
          }
          // (On the wall layer: the fixtures are drawn over the signs.)
          g.roundRect(b.ox + 90, bot - 47, 88, 14, 3).fill({ color: 0x14201f, alpha: 0.92 }).stroke({ color: 0xc9a95e, width: 1 });
          addText(sign('GEAR BENCH', b.ox + 134, bot - 40, 8, 0xffefc4, 1));
        } else {
          fixtures.roundRect(b.ox + 84, bot - 30, 100, 30, 4).fill({ color: 0x2a3438 }).stroke({ color: 0x8f723c, width: 1.4 });
          fixtures.rect(b.ox + 86, bot - 30, 96, 4).fill({ color: 0xb89347, alpha: 0.75 });
          for (let i = 0; i < 3; i++) fixtures.roundRect(b.ox + 94 + i * 30, bot - 21, 22, 16, 2).fill({ color: 0x1a2226 });
          addText(sign('GEAR BENCH', b.ox + 134, bot - 38, 8, 0xc8b88a, 0.72));
        }
        // Console on the right with two screens.
        const cx2 = b.ox + b.ow - 120;
        if (intArt.galley) {
          const spr = new Sprite(intArt.galley);
          spr.anchor.set(0.5, 1);
          spr.scale.set(132 / Math.max(1, intArt.galley.width));
          spr.position.set(cx2, bot);
          fixtures.addChild(spr);
        } else {
          fixtures.roundRect(cx2 - 50, bot - 70, 100, 70, 4).fill({ color: COL.wallDark });
          fixtures.rect(cx2 - 50, bot - 70, 100, 3).fill({ color: COL.chrome });
          fixtures.rect(cx2 - 42, bot - 62, 38, 24).fill({ color: 0x0c1418 });
          fixtures.rect(cx2 + 4, bot - 62, 38, 24).fill({ color: 0x0c1418 });
          // Screen bezels, a row of keys and the console's bolted side panels.
          fixtures.rect(cx2 - 43, bot - 63, 40, 26).stroke({ color: DC.chromeDark, width: 1.4 });
          fixtures.rect(cx2 + 3, bot - 63, 40, 26).stroke({ color: DC.chromeDark, width: 1.4 });
          for (let i = 0; i < 8; i++) fixtures.rect(cx2 - 40 + i * 10, bot - 30, 7, 4).fill({ color: i % 3 ? 0x4a5258 : 0x6f8a1e });
          bolts(fixtures, cx2 - 46, bot - 18, cx2 + 46, bot - 18, 23, 1);
        }
        this.screens.push({ x: cx2, y: bot - 60, radius: 180, intensity: 0.45, color: [0.7, 0.95, 0.4], zone: id } as Light);
        break;
      }
      case 'corridor': {
        if (shelled) break; // the painted passage (side to side, or up and down) has its own walls and windows
        if (this.ctx.livingBases) {
          const y = b.oy + 45;
          const upright = r.piece.rot % 2 === 1;
          const inset = upright ? 37 : 21;
          const port = this.ctx.panorama ? { x: b.ox + inset, y: b.oy + 19, w: b.ow - inset * 2, h: bot - b.oy - 47 }
            : upright ? { x: b.cx - 34, y, w: 68, h: 108 } : { x: b.cx - 72, y, w: 144, h: 82 };
          if (!getPropArt().interior.wall_bulkhead) {
            g.rect(b.ox, b.oy + 16, b.ow, b.oh - 29).fill({ color: 0x4f7067, alpha: 0.68 });
            g.rect(b.ox, bot - 48, b.ow, 35).fill(0x314b4a);
            for (const x of [b.ox + 8, b.ox + b.ow - 26]) drawPressureRib(g, x, b.oy + 12, b.oh - 20, 18);
          }
          if (painted) {
            // (The painted passage wall has its own porthole.)
          } else if ((drawHabitatFrame(g, port, 9), this.ctx.panorama)) this.ocean?.add('panorama', port, undefined, { clear: true, lookDown: this.routeLookDown });
          else {
            g.roundRect(port.x + 2, port.y + 2, port.w - 4, port.h - 4, 5).fill(0x234b50);
            g.moveTo(port.x + 8, port.y + port.h * 0.74).quadraticCurveTo(b.cx, port.y + port.h * 0.42,
              port.x + port.w - 6, port.y + port.h * 0.49).stroke({ color: 0x83a8a0, width: 9, alpha: 0.16 });
            if (upright) drawPressureRib(g, port.x, port.y + port.h / 2, port.w, 7, true);
            else drawPressureRib(g, b.cx - 4, port.y, port.h, 8);
          }
          if (!getPropArt().interior.wall_bulkhead) {
            for (const x of [b.ox + 39, b.ox + b.ow - 56]) {
              g.roundRect(x, bot - 44, 17, 4, 2).fill({ color: 0xffcf93, alpha: 0.9 });
              gl.ellipse(x + 8, bot - 41, 23, 19).fill({ color: 0xffc081, alpha: 0.33 });
            }
          }
          addText(sign(code, b.cx, bot - 30, 11, 0xe6c49b, 0.84));
          break;
        }
        if (r.piece.rot % 2 === 0) {
          // A tube: chrome ribs, and a round window in the middle.
          for (let x = b.ox + 20; x < b.ox + b.ow; x += 60) {
            g.rect(x, b.oy, 8, b.oh).fill({ color: COL.chromeDark });
            g.rect(x, b.oy, 2, b.oh).fill({ color: COL.chromeHi, alpha: 0.4 });
          }
          g.circle(b.cx, b.oy + 60, 26).fill({ color: COL.chrome });
          g.circle(b.cx, b.oy + 60, 20).fill({ color: COL.glassSea });
          g.circle(b.cx, b.oy + 60, 19).fill({ color: 0x3a7a3a, alpha: 0.7 });
          e.circle(b.cx - 6, b.oy + 54, 5).fill({ color: COL.lime, alpha: 0.35 });
        } else {
          for (let y = b.oy + 20; y < b.oy + b.oh; y += 50) g.rect(b.ox, y, b.ow, 6).fill({ color: COL.chromeDark });
        }
        break;
      }
      case 'shaft': {
        if (shelled) break; // the three stories, lamps and hatches are in the painting
        // Chrome bands up the shaft, like an upright corridor, with a gold conduit down the wall
        // beside the ladder, and a lime level marker at each floor (all behind Kestrel on g).
        for (let y = b.oy + 20; y < b.oy + b.oh; y += 50) g.rect(b.ox, y, b.ow, 6).fill({ color: COL.chromeDark });
        g.rect(b.ox + b.ow - 14, b.oy, 8, b.oh).fill({ color: COL.wallDark });
        g.rect(b.ox + b.ow - 11, b.oy, 2, b.oh).fill({ color: 0xe8b040, alpha: 0.65 });
        for (let k = 0; k < r.h; k++) {
          const fy = b.floor(k);
          g.rect(b.ox + 8, fy - 14, 22, 4).fill({ color: COL.chrome });
          g.rect(b.ox + 10, fy - 13, 18, 2).fill({ color: COL.lime, alpha: 0.75 });
          addText(sign(`L${r.h - k}`, b.ox + 56, fy - 22, 9, 0xc6f03a, 0.65));
        }
        break;
      }
      case 'thermal': {
        if (shelled) break; // the casing, viewport and pipework are in the painting
        // Milestone 12: the core generator's room. Riveted tarnished-brass core viewport (behind Kestrel on g).
        const y = b.floor(0) - 92;
        g.circle(b.cx, y, 72).fill({ color: 0x161f22 });
        g.circle(b.cx, y, 70).fill({ color: 0x3b4546 }).stroke({ color: 0x12191b, width: 2.2 });
        g.circle(b.cx, y, 66).stroke({ color: 0x8f723c, width: 5.5 });
        g.circle(b.cx, y, 58).fill({ color: 0x3a1408 });
        g.circle(b.cx, y, 52).fill({ color: 0xff6a1a, alpha: 0.78 });
        g.circle(b.cx - 8, y + 6, 30).fill({ color: 0xffa040, alpha: 0.85 });
        g.circle(b.cx + 6, y - 8, 12).fill({ color: 0xffe0a0 });
        gl.circle(b.cx, y, 110).fill({ color: 0xff7a2a, alpha: 0.35 });
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          g.circle(b.cx + Math.cos(a) * 66, y + Math.sin(a) * 66, 2.5).fill({ color: 0x2b2110 });
          g.circle(b.cx + Math.cos(a) * 66 - 0.5, y + Math.sin(a) * 66 - 0.5, 1.1).fill({ color: 0xe6ca80, alpha: 0.85 });
        }
        for (let k = 0; k < 8; k++) {
          g.rect(b.cx - 120, y - 60 + k * 16, 30, 6).fill({ color: 0x222b2c }).stroke({ color: 0x101618, width: 1 });
          g.rect(b.cx + 90, y - 60 + k * 16, 30, 6).fill({ color: 0x222b2c }).stroke({ color: 0x101618, width: 1 });
        }
        break;
      }
      case 'works': {
        // Beyond Earth: the Petrel works. A brass parts lathe, a rack of finished girders and heat tiles,
        // a cut-away model of the Petrel on its stand, and the cargo hoist that lifts parts to the platform.
        const fy = b.floor(0);
        if (shelled) {
          // The lathe, model, rack and hoist are all in the painting; the lathe keeps its work light.
          this.screens.push({ x: r.tx0 * T + 250, y: fy - 70, radius: 150, intensity: 0.42, color: [1, 0.78, 0.42], zone: id } as Light);
          break;
        }
        // Colin's painted props (Nov 28, 2026) when loaded; the drawn ones otherwise.
        const IA = getPropArt().interior;
        const prop = (t: Texture, x: number, h: number) => {
          const spr = new Sprite(t);
          spr.anchor.set(0.5, 1);
          spr.scale.set(h / Math.max(1, t.height));
          spr.position.set(x, fy);
          g.addChild(spr);
        };
        const hx = b.ox + b.ow - 58;
        const mx = b.cx + 40;
        const my = fy - 40;
        const lx = b.cx - 60;
        // (The painted hoist carries its own TO PLATFORM plaque.)
        if (IA.works_hoist) prop(IA.works_hoist, hx - 10, Math.min(fy - b.oy, 240));
        if (IA.works_model) {
          prop(IA.works_model, mx, 130);
          gl.circle(mx, fy - 72, 30).fill({ color: 0xffc46a, alpha: 0.25 });
        }
        if (IA.works_lathe) prop(IA.works_lathe, lx, 96);
        if (!IA.works_hoist) {
          // Cargo hoist shaft on the east wall, with its chain running up out of the room.
          g.rect(hx - 22, b.oy, 44, fy - b.oy).fill({ color: COL.wallDark }).stroke({ color: COL.seam, width: 2 });
          for (let y = b.oy + 10; y < fy - 10; y += 26) g.rect(hx - 22, y, 44, 3).fill({ color: COL.gold, alpha: 0.7 });
          g.moveTo(hx, b.oy).lineTo(hx, fy - 60).stroke({ color: 0x8a7444, width: 3 });
          g.roundRect(hx - 18, fy - 60, 36, 26, 3).fill({ color: 0x6e5424 }).stroke({ color: 0x161d20, width: 1.6 });
          addText(sign('TO PLATFORM ▲', hx, b.oy + 22, 8, 0xe8c878, 0.75));
        }
        // Girder and tile rack on the west wall.
        for (let k = 0; k < 4; k++) {
          g.rect(b.ox + 26, fy - 30 - k * 22, 70, 7).fill({ color: 0x58656b }).stroke({ color: 0x161d20, width: 1 });
          for (let x = b.ox + 32; x < b.ox + 92; x += 12) g.circle(x, fy - 26.5 - k * 22, 1.2).fill({ color: 0xe8c878 });
        }
        for (let k = 0; k < 3; k++) g.roundRect(b.ox + 104 + k * 16, fy - 18, 13, 13, 2).fill({ color: 0x8a7656 }).stroke({ color: 0x161d20, width: 1 });
        if (!IA.works_model) {
          // The cut-away model of the Petrel on a brass stand, at the back of the room.
          g.rect(mx - 26, my, 52, 8).fill({ color: 0xb8913e }).stroke({ color: 0x161d20, width: 1.4 });
          g.rect(mx - 4, my - 6, 8, 6).fill({ color: 0x6e5424 });
          g.poly([mx - 13, my - 6, mx - 15, my - 60, mx - 9, my - 82, mx, my - 94, mx + 9, my - 82, mx + 15, my - 60, mx + 13, my - 6]).fill({ color: 0x2f373b }).stroke({ color: 0x161d20, width: 1.6 });
          g.rect(mx - 14, my - 36, 28, 3).fill({ color: 0xb8913e });
          g.rect(mx - 15, my - 62, 30, 3).fill({ color: 0xb8913e });
          g.circle(mx, my - 50, 4).fill({ color: 0xffc46a });
          gl.circle(mx, my - 50, 26).fill({ color: 0xffc46a, alpha: 0.3 });
        }
        if (!IA.works_lathe) {
          // The lathe bench in the middle.
          g.roundRect(lx - 70, fy - 46, 140, 46, 5).fill({ color: COL.wallDark }).stroke({ color: COL.seam, width: 1.6 });
          g.rect(lx - 70, fy - 46, 140, 4).fill({ color: COL.gold });
          g.roundRect(lx - 48, fy - 74, 60, 26, 6).fill({ color: 0xb8913e }).stroke({ color: 0x161d20, width: 1.6 });
          g.circle(lx - 30, fy - 61, 8).fill({ color: 0x6e5424 }).stroke({ color: 0x161d20, width: 1.2 });
          g.rect(lx + 12, fy - 64, 44, 6).fill({ color: COL.chrome });
          g.circle(lx + 50, fy - 61, 5).fill({ color: 0x2f373b });
          for (const gx of [lx - 60, lx - 46]) {
            g.circle(gx, fy - 24, 7).fill({ color: COL.chrome });
            g.circle(gx, fy - 24, 5).fill({ color: 0xd8d4c4 });
          }
        }
        this.screens.push({ x: lx, y: fy - 70, radius: 150, intensity: 0.42, color: [1, 0.78, 0.42], zone: id } as Light);
        addText(sign('PETREL WORKS', b.cx - 60, b.oy + 26, 11, 0xe8c878, 0.75));
        break;
      }
      case 'lantern': {
        if (shelled) break; // Nacre and pearl are part of the painted wall.
        // Milestone 11: the Choir lantern's room. Carved nacre stone ring on the back wall (behind Kestrel on g).
        g.circle(b.cx, b.oy + 62, 36).fill({ color: 0x8f723c }).stroke({ color: 0x2a2110, width: 2 });
        g.circle(b.cx, b.oy + 62, 32).fill({ color: 0xb8c0d8 }).stroke({ color: 0x454a60, width: 1.5 });
        for (const r of [26, 21]) g.circle(b.cx, b.oy + 62, r).stroke({ color: 0x5a5e78, width: 1.2 });
        g.circle(b.cx, b.oy + 62, 17).fill({ color: 0x14102c });
        g.circle(b.cx, b.oy + 62, 14).fill({ color: 0xa27cff, alpha: 0.7 });
        g.circle(b.cx, b.oy + 62, 8).fill({ color: 0x5ff0ff, alpha: 0.9 });
        g.circle(b.cx, b.oy + 62, 3).fill({ color: 0xf4fbff });
        gl.circle(b.cx, b.oy + 62, 50).fill({ color: 0xa27cff, alpha: 0.4 });
        break;
      }
      case 'junction': {
        // (Its drawn conduit manifold box was removed: Colin, Nov 29, 2026.)
        break;
      }
      case 'turbine': {
        if (shelled) {
          // The housing, propeller and generator are in the painting; the generator keeps its green work light.
          this.screens.push({ x: r.tx0 * T + 180, y: r.ty0 * T + 390, radius: 200, intensity: 0.48, color: [0.78, 0.96, 0.36], zone: id } as Light);
          break;
        }
        // Upper level: heavy cast-iron & tarnished-brass riveted turbine housing onto a deep recessed water cavity.
        const t = this.turbines.find((q) => q.id === id)!;
        g.circle(t.x, t.y, t.r + 16).fill({ color: 0x161f22 });
        g.circle(t.x, t.y, t.r + 14).fill({ color: 0x3b4546 }).stroke({ color: 0x12191b, width: 2.2 });
        g.circle(t.x, t.y, t.r + 11).stroke({ color: 0x8f723c, width: 5.5 });
        g.circle(t.x, t.y, t.r + 13.5).stroke({ color: 0xcba860, width: 1.2, alpha: 0.75 });
        g.circle(t.x, t.y, t.r + 8).stroke({ color: 0x2a2110, width: 1.6 });
        // Recessed deep-ocean water cavity with layered depth shading.
        g.circle(t.x, t.y, t.r).fill({ color: 0x0b1f27 });
        g.circle(t.x, t.y - 6, t.r * 0.88).fill({ color: 0x18424f, alpha: 0.82 });
        g.circle(t.x - 8, t.y - 14, t.r * 0.62).fill({ color: 0x2a6975, alpha: 0.45 });
        // Subtle recessed intake grille bars inside the water tunnel behind the impeller.
        for (let k = -2; k <= 2; k++) {
          const gy = t.y + k * 20;
          const half = Math.sqrt(Math.max(0, t.r * t.r - (k * 20) * (k * 20))) - 3;
          g.moveTo(t.x - half, gy).lineTo(t.x + half, gy).stroke({ color: 0x0b1a20, width: 2.5, alpha: 0.45 });
        }
        g.circle(t.x, t.y, t.r).stroke({ color: 0x091317, width: 3.5 });
        // 12 raised tarnished-brass rivets around the turbine bezel.
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const rx = t.x + Math.cos(a) * (t.r + 11);
          const ry = t.y + Math.sin(a) * (t.r + 11);
          g.circle(rx, ry, 2.7).fill({ color: 0x2b2110 });
          g.circle(rx - 0.6, ry - 0.6, 1.3).fill({ color: 0xe6ca80, alpha: 0.9 });
        }
        const sx = b.ox + b.ow - 12;
        g.rect(sx - 9, b.oy, 18, b.oh).fill({ color: 0x1d2526 }).stroke({ color: 0x101618, width: 1.2 });
        // Drawn on the back wall (g) so Kestrel always walks cleanly in front of the brass power conduit.
        g.rect(sx - 3.5, b.oy, 7, b.oh).fill({ color: 0xb68b3e, alpha: 0.9 });
        g.rect(sx - 1.5, b.oy, 2.2, b.oh).fill({ color: 0xf0d284, alpha: 0.55 });
        gl.rect(sx - 8, b.oy, 16, b.oh).fill({ color: 0xffb030, alpha: 0.08 });
        for (let y = b.oy + 30; y < b.oy + b.oh; y += 70) {
          g.roundRect(sx - 12, y, 24, 9, 2).fill({ color: 0x455050 }).stroke({ color: 0x141c1e, width: 1.2 });
          g.circle(sx - 7, y + 4.5, 1.3).fill({ color: 0xc9a860 });
          g.circle(sx + 7, y + 4.5, 1.3).fill({ color: 0xc9a860 });
        }
        // Lower level: weathered riveted cast-iron & brass capacitor cabinet with recessed warm-amber vacuum cells.
        const cx0 = b.ox + 110;
        const cw = b.ow - 140;
        const cy0 = bot - 120;
        g.roundRect(cx0, cy0, cw, 120, 6).fill({ color: 0x222b2c }).stroke({ color: 0x101618, width: 2.2 });
        g.roundRect(cx0 + 3, cy0 + 3, cw - 6, 114, 4).stroke({ color: 0x876b38, width: 1.6, alpha: 0.85 });
        g.rect(cx0 + 2, cy0 + 2, cw - 4, 8).fill({ color: 0x4a5554 });
        g.rect(cx0 + 2, cy0 + 2, cw - 4, 2).fill({ color: 0x8e9a92, alpha: 0.5 });
        for (let i = 0; i < 5; i++) {
          const gy = cy0 + 18 + i * 18;
          g.roundRect(cx0 + 14, gy, cw - 28, 11, 3).fill({ color: 0x101718 }).stroke({ color: 0x3b4444, width: 1 });
          g.roundRect(cx0 + 16, gy + 2, cw - 32, 7, 2).fill({ color: 0x9bb83c, alpha: 0.58 });
          g.rect(cx0 + 18, gy + 3, cw - 36, 2).fill({ color: 0xe4f598, alpha: 0.55 });
        }
        for (const [rx, ry] of [[cx0 + 7, cy0 + 7], [cx0 + cw - 7, cy0 + 7], [cx0 + 7, bot - 7], [cx0 + cw - 7, bot - 7]]) {
          g.circle(rx, ry, 2.1).fill({ color: 0x141b1c });
          g.circle(rx - 0.5, ry - 0.5, 0.9).fill({ color: 0xd2b068 });
        }
        gl.rect(cx0 + 12, cy0 + 16, cw - 24, 92).fill({ color: 0xb8d840, alpha: 0.14 });
        // Cable trunking from the generator up to the turbine's hub.
        pipeUp(g, b.ox + 140, b.floor(0) + T, bot - 120, 5, 0x263032, 0x7b6334);
        this.screens.push({ x: b.cx + 30, y: bot - 70, radius: 200, intensity: 0.48, color: [0.78, 0.96, 0.36], zone: id } as Light);
        break;
      }
      case 'storage':
      case 'sorter': {
        // Weathered riveted cast-iron & brass shelving racks for painted crates (the painting has its own).
        if (!shelled) for (let k = 0; k < 3; k++) {
          const sy = bot - 40 - k * 46;
          g.rect(b.ox + 16, sy, b.ow - 32, 5).fill({ color: 0x3b4646 }).stroke({ color: 0x141b1d, width: 1 });
          g.rect(b.ox + 16, sy, b.ow - 32, 1.5).fill({ color: 0x8f723c, alpha: 0.72 });
        }
        if (!shelled) for (const x of [b.ox + 18, b.ox + b.ow - 24]) {
          g.rect(x, bot - 150, 6, 150).fill({ color: 0x263032 }).stroke({ color: 0x12191b, width: 1 });
          for (let y = bot - 144; y < bot - 6; y += 12) g.circle(x + 3, y, 1.1).fill({ color: 0xb6944e, alpha: 0.75 });
        }
        // Subtle diagonal bracing behind the shelves.
        if (!shelled) {
          g.moveTo(b.ox + 24, bot - 46).lineTo(b.ox + 70, bot - 132).moveTo(b.ox + b.ow - 24, bot - 46).lineTo(b.ox + b.ow - 70, bot - 132).stroke({ color: 0x263032, width: 2, alpha: 0.65 });
          hazard(g, b.ox + 16, bot - 6, 40, 6);
          hazard(g, b.ox + b.ow - 56, bot - 6, 40, 6);
        }
        // Clean Kestrel-spec brushed dark-steel & tarnished-brass waterproof supply cases on the racks.
        {
          const crates: Container[] = [];
          // Over the painting the cases sit where its shelves and cubbies are, filling from the lowest row up.
          const slots = shelled ? PAINTED_ROOMS[r.kind as 'storage' | 'sorter'].crates : null;
          const perShelf = slots ? slots.cols.length : 5;
          const x0 = b.ox + 34;
          const usableW = Math.max(40, b.ow - 102);
          const slotW = usableW / perShelf;
          const bodyCols = [0x334044, 0x3b463e, 0x434038];
          const bandCols = [0x9e7d3a, 0x7b8f54, 0xb89347];
          for (let shelf = 0; shelf < (slots ? slots.rows.length : 3); shelf++) {
            const sy = slots ? r.ty0 * T + slots.rows[slots.rows.length - 1 - shelf] : bot - 40 - shelf * 46;
            const ch = slots ? slots.h : shelf === 2 ? 28 : 31;
            const cw = slots ? slots.w : Math.min(44, slotW - 8);
            for (let col = 0; col < perShelf; col++) {
              const cx = slots ? r.tx0 * T + slots.cols[col] : x0 + slotW * (col + 0.5);
              const idx = shelf * perShelf + col;
              const cg = new Graphics();
              const colBody = bodyCols[idx % bodyCols.length];
              const colBand = bandCols[idx % bandCols.length];
              // Shelf contact shadow.
              cg.rect(-cw / 2 - 1, -2, cw + 2, 3).fill({ color: 0x0c1214, alpha: 0.55 });
              // Brushed dark-steel case body + dark bevel border.
              cg.roundRect(-cw / 2, -ch, cw, ch, 3).fill({ color: colBody }).stroke({ color: 0x1b2326, width: 1.2 });
              // Subtle top lid bevel & specular highlight.
              cg.roundRect(-cw / 2 + 1, -ch + 1, cw - 2, 7, 2).fill({ color: 0x556469, alpha: 0.55 });
              cg.rect(-cw / 2 + 1, -ch + 7.5, cw - 2, 1.4).fill({ color: 0x182022, alpha: 0.85 });
              // Molded reinforcement ribs.
              for (const rx of [-cw * 0.24, 0, cw * 0.24]) {
                cg.rect(rx - 1.2, -ch + 11, 2.4, ch - 15).fill({ color: 0x242e31, alpha: 0.7 });
              }
              // Stencilled cargo stripe & twin tarnished-brass clasps.
              cg.rect(-cw / 2 + 3, -ch + 12, cw - 6, 3).fill({ color: colBand, alpha: 0.78 });
              for (const lx of [-cw * 0.28, cw * 0.28]) {
                cg.roundRect(lx - 2.2, -ch + 5.5, 4.4, 6, 1).fill({ color: 0xc9a24a }).stroke({ color: 0x2a2010, width: 0.8 });
              }
              // Recessed brass corner bumpers.
              for (const sx of [-1, 1]) {
                cg.rect(sx > 0 ? cw / 2 - 4 : -cw / 2, -ch, 4, 4).fill({ color: 0x9e7d3a, alpha: 0.8 });
                cg.rect(sx > 0 ? cw / 2 - 4 : -cw / 2, -4, 4, 4).fill({ color: 0x9e7d3a, alpha: 0.8 });
              }
              cg.position.set(cx, sy);
              cg.visible = false;
              g.addChild(cg);
              crates.push(cg);
            }
          }
          this.storageCrates.set(id, crates);
        }
        if (r.kind === 'sorter' && !shelled) addText(sign('SORTING BAYS', b.ox + b.ow - 90, b.oy + 26, 9, 0xc6f03a, 0.7));
        break;
      }
      case 'tank':
      case 'gtank': {
        const t = this.tanks.find((q) => q.room === r)!;
        const trim = this.ctx.panorama ? this.roomFixtures : g;
        if (this.ctx.panorama && this.ocean && !painted && !shelled) {
          for (let k = 0; k < r.h; k++) {
            const floor = b.floor(k);
            const x = t.x + t.w + 34;
            const glass = { x, y: floor - 149, w: b.ox + b.ow - 24 - x, h: 123 };
            drawPressureRib(g, x - 19, glass.y - 6, glass.h + 20, 8);
            drawHabitatFrame(g, glass, 10);
            this.ocean.add('panorama', glass, undefined, { clear: true, lookDown: this.routeLookDown });
            trim.roundRect(glass.x - 5, floor - 23, glass.w + 10, 6, 2).fill(0x675f4e);
            e.roundRect(glass.x + 6, floor - 21, glass.w - 12, 2, 1).fill({ color: 0xe5b174, alpha: 0.57 });
          }
        }
        if (this.ctx.livingBases) drawHabitatFrame(trim, t, 17);
        else {
          g.roundRect(t.x - 14, t.y - 14, t.w + 28, t.h + 28, 12).fill({ color: COL.chrome });
          g.roundRect(t.x - 14, t.y - 14, t.w + 28, 4, 2).fill({ color: COL.chromeHi, alpha: 0.7 });
          g.roundRect(t.x, t.y, t.w, t.h, 6).fill({ color: COL.glassSea });
          g.roundRect(t.x, t.y, t.w, t.h, 6).fill({ color: 0x2a8a98, alpha: 1 });
          g.rect(t.x, t.y, t.w, 26).fill({ color: 0x4ab0b0, alpha: 0.18 });
        }
        trim.roundRect(t.x, t.y + t.h - 24, t.w, 24, 6).fill({ color: 0xb09a6e, alpha: 0.9 });
        for (let i = 0; i < t.w / 18; i++) trim.circle(t.x + rand() * t.w, t.y + t.h - 20 + rand() * 14, 2 + rand() * 4).fill({ color: 0x6a5a42, alpha: 0.8 });
        // Vertical frame bars every few metres.
        if (!this.ctx.livingBases) for (let x = t.x + 160; x < t.x + t.w - 40; x += 160) g.rect(x - 4, t.y - 14, 8, t.h + 28).fill({ color: COL.chromeDark });
        gl.roundRect(t.x + 20, t.y + 20, t.w - 40, t.h - 40, 30).fill({ color: 0x1a8080, alpha: 0.12 });
        // The frame is bolted all round; a level scale by the glass.
        bolts(trim, t.x - 7, t.y - 7, t.x + t.w + 7, t.y - 7, 26, 1.2);
        bolts(trim, t.x - 7, t.y + t.h + 7, t.x + t.w + 7, t.y + t.h + 7, 26, 1.2);
        for (let y = t.y + 10; y < t.y + t.h - 10; y += 12) trim.rect(t.x - 12, y, y % 36 < 12 ? 7 : 4, 1.4).fill({ color: COL.chromeHi, alpha: 0.6 });
        // A railing in front (one along the floor of a living habitat, which has no upper deck).
        for (let k = this.ctx.livingBases ? r.h - 1 : 0; k < r.h; k++) {
          const f = b.floor(k);
          // (A painted room's wall bay beside the glass has no railing across it.)
          const x0 = shelled ? t.x - 10 : b.ox + 10, x1 = shelled ? t.x + t.w + 10 : b.ox + b.ow - 10;
          g.rect(x0, f - 40, x1 - x0, 4).fill({ color: COL.chrome });
          for (let x = x0 + 10; x < x1; x += 60) g.rect(x, f - 40, 3, 40).fill({ color: COL.chromeDark });
        }
        if (this.ctx.livingBases) {
          if (this.ocean && !this.ctx.panorama && !painted && !shelled) {
            const service = { x: t.x + t.w + 39, y: t.y + 16, w: 41, h: Math.min(102, t.h - 40) };
            drawHabitatFrame(g, service, 7);
            this.ocean.add('service', service);
            // A contained warm grow light marks the aquarium and leaves the sea pane cool.
          }
          if (this.ocean) {
            trim.roundRect(t.x + 22, t.y - 11, t.w - 44, 7, 3).fill({ color: 0xc8995d, alpha: 0.83 });
            e.roundRect(t.x + 26, t.y - 9, t.w - 52, 2.5, 1.2).fill({ color: 0xffd2a1, alpha: 0.57 });
          }
          const { consoleX, trayX } = habitatStations(b.ox, b.ow);
          const floor = bot;
          const interiorArt = getPropArt().interior;
          if (interiorArt.console_habitat) {
            const spr = new Sprite(interiorArt.console_habitat);
            spr.anchor.set(0.5, 0.99);
            const sc = 92 / Math.max(1, interiorArt.console_habitat.height);
            spr.scale.set(sc);
            spr.position.set(consoleX, floor + 2);
            this.habitatForeground.addChild(spr);
            this.habitatForeground.addChild(sign('HABITAT', consoleX, floor - 46, 9.5, 0xf2d99a, 0.98));
          } else {
            const controls = this.habitatForeground.addChild(new Graphics());
            controls.poly([consoleX - 53, floor - 71, consoleX + 53, floor - 71, consoleX + 42, floor - 35, consoleX - 42, floor - 35]).fill(0x24363b);
            controls.roundRect(consoleX - 23, floor - 37, 46, 37, 7).fill(0x34494a);
            controls.roundRect(consoleX - 44, floor - 65, 88, 22, 5).fill(0x0d2e34);
            controls.moveTo(consoleX - 52, floor - 71).lineTo(consoleX + 52, floor - 71).stroke({ color: 0x789d96, width: 3 });
            this.habitatForeground.addChild(sign('HABITAT', consoleX, floor - 54, 13, 0xb5e5d9, 0.95));
          }
          if (interiorArt.tray_collection) {
            const spr = new Sprite(interiorArt.tray_collection);
            spr.anchor.set(0.5, 0.99);
            const sc = 140 / Math.max(1, interiorArt.tray_collection.width);
            spr.scale.set(sc);
            spr.position.set(trayX, bot + 2);
            this.habitatForeground.addChild(spr);
            this.habitatForeground.addChild(sign('COLLECTION', trayX, bot - 28, 9.5, 0xf2d99a, 0.98));
          } else {
            const controls = this.habitatForeground.addChild(new Graphics());
            controls.roundRect(trayX - 62, bot - 32, 124, 32, 6).fill(0x513c30);
            controls.poly([trayX - 69, bot - 39, trayX + 69, bot - 39, trayX + 57, bot - 21, trayX - 57, bot - 21]).fill(0x98714e);
            controls.roundRect(trayX - 56, bot - 36, 112, 12, 4).fill(0x352b28);
            this.habitatForeground.addChild(sign('COLLECTION', trayX, bot - 11, 12, 0xffd7a1, 0.95));
          }
        }
        // Broad, power-linked daylight across the Grand Sanctuary, independent of Kestrel's room.
        if (r.kind === 'gtank' && this.ctx.livingBases) {
          this.screens.push({ x: t.x + t.w * .5, y: t.y + t.h * .46, radius: t.w * .87,
            intensity: .86, color: [.86, .97, .89], zone: id } as Light);
        } else this.screens.push({ x: t.x + t.w / 2, y: t.y + t.h * (this.ocean ? 0.33 : 0.5), radius: Math.max(t.w, t.h) * 0.7,
          intensity: this.ocean ? 0.51 : 0.45, color: this.ocean ? [0.65, 0.79, 0.68] : [0.3, 0.75, 0.8] });
        break;
      }
      case 'filter': {
        if (shelled) break; // the vessels and pump are in the painting
        const filterVatTex = getPropArt().interior.filter_vat;
        if (filterVatTex) {
          for (const cx of [b.ox + 68, b.ox + b.ow - 68]) {
            const spr = new Sprite(filterVatTex);
            spr.anchor.set(0.5, 1);
            spr.scale.set(138 / Math.max(1, filterVatTex.height));
            spr.position.set(cx, bot);
            g.addChild(spr);
          }
          g.roundRect(b.cx - 26, bot - 58, 52, 58, 6).fill({ color: COL.wallDark });
          g.circle(b.cx, bot - 34, 13).fill({ color: COL.chrome });
          g.rect(b.ox + 92, bot - 96, b.ow - 184, 5).fill({ color: COL.chromeDark });
          break;
        }
        // Two glass columns of lime-tinted water and a pump between them.
        for (const x of [b.ox + 50, b.ox + b.ow - 90]) {
          g.roundRect(x - 4, bot - 154, 48, 154, 8).fill({ color: COL.chrome });
          g.roundRect(x, bot - 146, 40, 138, 6).fill({ color: 0x14302a });
        }
        g.roundRect(b.cx - 30, bot - 70, 60, 70, 6).fill({ color: COL.wallDark });
        g.circle(b.cx, bot - 40, 16).fill({ color: COL.chrome });
        g.rect(b.ox + 90, bot - 120, b.ow - 140, 8).fill({ color: COL.chromeDark });
        // Column bands and caps, the pump motor's cooling fins, and the pipes into the columns.
        for (const x of [b.ox + 50, b.ox + b.ow - 90]) {
          for (const y of [bot - 130, bot - 80, bot - 30]) g.rect(x - 6, y, 52, 5).fill({ color: COL.chromeDark });
          g.roundRect(x - 2, bot - 164, 44, 12, 4).fill({ color: COL.chrome });
          rivet(g, x + 6, bot - 158, 1.2);
          rivet(g, x + 34, bot - 158, 1.2);
          for (let y = bot - 140; y < bot - 14; y += 10) g.rect(x + 3, y, 3, 1.2).fill({ color: COL.lime, alpha: 0.3 });
        }
        for (let i = 0; i < 6; i++) g.rect(b.cx - 22 + i * 8, bot - 66, 3, 14).fill({ color: DC.grime });
        g.circle(b.cx, bot - 40, 9).fill({ color: COL.chromeDark });
        g.circle(b.cx, bot - 40, 3).fill({ color: COL.chrome });
        pipeRun(g, b.ox + 94, b.cx - 30, bot - 46, 4, DC.copper, DC.copperHi, rand);
        pipeRun(g, b.cx + 30, b.ox + b.ow - 94, bot - 46, 4, DC.copper, DC.copperHi, rand);
        hazard(g, b.cx - 30, bot - 6, 60, 6);
        break;
      }
      case 'feeder': {
        if (shelled) break; // the hopper, the vat, the deck and the pipe between are in the painting
        // Upper level: painted riveted feed hopper (or procedural fallback). Lower level: painted mash mixing vat (or procedural fallback).
        const f0 = b.floor(0);
        const hx0 = b.ox + 80;
        const hx1 = b.ox + b.ow - 30;
        const fCx = (hx0 + hx1) / 2;
        const hopTex = getPropArt().interior.feeder_hopper;
        const mashTex = getPropArt().interior.feeder_mash;
        pipeUp(g, fCx, f0 - 38, bot - 142, 6, 0x263032, 0x7b6334);
        if (hopTex) {
          // Dark recessed interior behind the hopper's open sight-glass window.
          g.poly([fCx - 24, f0 - 116, fCx + 24, f0 - 116, fCx + 13, f0 - 54, fCx - 13, f0 - 54]).fill({ color: 0x11181a });
          const hSpr = new Sprite(hopTex);
          hSpr.anchor.set(0.5, 1);
          const sc = 144 / Math.max(1, hopTex.height);
          hSpr.scale.set(sc);
          hSpr.position.set(fCx + 9, f0 - 18);
          this.roomFixtures.addChild(hSpr);
        } else {
          g.poly([hx0, f0 - 150, hx1, f0 - 150, hx1 - 40, f0 - 40, hx0 + 40, f0 - 40])
            .fill({ color: 0x1e2729 }).stroke({ color: 0x101618, width: 2 });
          g.poly([hx0 + 4, f0 - 146, hx1 - 4, f0 - 146, hx1 - 42, f0 - 44, hx0 + 42, f0 - 44])
            .fill({ color: 0x141b1d });
          g.roundRect(hx0 - 2, f0 - 153, hx1 - hx0 + 4, 7, 2).fill({ color: 0x8f723c }).stroke({ color: 0x1a150c, width: 1.2 });
          for (let i = 1; i < 5; i++) {
            const yy = f0 - 150 + i * 22;
            const inset = (i * 22 * 40) / 110;
            g.rect(hx0 + inset, yy, hx1 - hx0 - inset * 2, 3).fill({ color: 0x455052 });
          }
        }
        if (mashTex) {
          // Dark recessed interior + vertical brass agitator shaft behind the mash vat's open sight-glass window.
          g.roundRect(fCx - 42, bot - 102, 84, 64, 8).fill({ color: 0x0e1913 });
          g.rect(fCx - 2, bot - 102, 4, 62).fill({ color: 0x6f592e });
          const mSpr = new Sprite(mashTex);
          mSpr.anchor.set(0.5, 1);
          const sc = 156 / Math.max(1, mashTex.height);
          mSpr.scale.set(sc);
          mSpr.position.set(fCx + 7, bot + 2);
          this.roomFixtures.addChild(mSpr);
        } else {
          g.roundRect(b.ox + 80, bot - 150, b.ow - 110, 150, 10).fill({ color: 0x333e40 }).stroke({ color: 0x121a1c, width: 2.2 });
          g.roundRect(b.ox + 83, bot - 147, b.ow - 116, 144, 8).stroke({ color: 0x8f723c, width: 1.5, alpha: 0.85 });
          g.roundRect(b.ox + 88, bot - 142, b.ow - 126, 134, 8).fill({ color: 0x162418 });
          for (const yy of [bot - 110, bot - 50]) {
            g.rect(b.ox + 82, yy, b.ow - 114, 5).fill({ color: 0x2a3335 });
            bolts(g, b.ox + 90, yy + 2.5, b.ox + b.ow - 40, yy + 2.5, 30, 1);
          }
          g.roundRect(b.ox + b.ow - 80, bot - 96, 18, 40, 4).fill({ color: 0x223c1e }).stroke({ color: 0x8f723c, width: 1.8 });
          hazard(g, b.ox + 80, bot - 6, b.ow - 110, 6);
        }
        addText(sign('MASH', fCx, bot - 160, 9, 0xd8c882, 0.85));
        break;
      }
      case 'press': {
        if (shelled) break; // the press, stock and rack are in the painting
        // Indoor hydraulic plate press (painted press_frame when loaded; live ram stamps in animate) + riveted plate rack on the right.
        const px = b.ox + 160;
        const pressTex = getPropArt().interior.press_frame;
        if (pressTex) {
          const spr = new Sprite(pressTex);
          spr.anchor.set(0.5, 1);
          const sc = Math.min(204 / Math.max(1, pressTex.width), (bot - b.oy - 10) / Math.max(1, pressTex.height));
          spr.scale.set(sc);
          spr.position.set(px, bot);
          g.addChild(spr);
        } else {
          g.rect(px - 80, b.oy + 10, 14, bot - b.oy - 10).fill({ color: COL.chromeDark });
          g.rect(px + 66, b.oy + 10, 14, bot - b.oy - 10).fill({ color: COL.chromeDark });
          g.rect(px - 86, b.oy + 10, 172, 22).fill({ color: COL.chrome });
          g.rect(px - 70, bot - 26, 140, 26).fill({ color: COL.wallDark });
          g.rect(px - 70, bot - 26, 140, 4).fill({ color: COL.gold, alpha: 0.8 });
          for (const cx of [px - 73, px + 73]) {
            for (let y = b.oy + 40; y < bot - 30; y += 22) g.rect(cx - 7, y, 14, 2).fill({ color: COL.chrome, alpha: 0.5 });
            g.rect(cx - 7, b.oy + 32, 2, bot - b.oy - 60).fill({ color: COL.chromeHi, alpha: 0.25 });
          }
          for (const cx of [px - 40, px + 40]) {
            g.roundRect(cx - 9, b.oy + 32, 18, 42, 4).fill({ color: COL.chromeDark });
            g.rect(cx - 9, b.oy + 32, 4, 42).fill({ color: COL.chrome, alpha: 0.5 });
            g.rect(cx - 11, b.oy + 70, 22, 4).fill({ color: COL.chrome });
          }
          bolts(g, px - 82, b.oy + 21, px + 82, b.oy + 21, 20, 1.4);
          bolts(g, px - 64, bot - 12, px + 64, bot - 12, 16, 1.2);
          hazard(g, px - 70, bot - 30, 140, 4);
        }
        // Weathered cast-iron & tarnished-brass plate stacking rack on the right.
        for (const x of [b.ox + b.ow - 172, b.ox + b.ow - 44]) {
          g.rect(x, bot - 124, 5, 124).fill({ color: 0x263032 }).stroke({ color: 0x12191b, width: 1 });
        }
        for (let k = 0; k < 4; k++) {
          const sy = bot - 20 - k * 30;
          g.rect(b.ox + b.ow - 170, sy, 130, 5).fill({ color: 0x3b4646 }).stroke({ color: 0x141b1d, width: 1 });
          g.rect(b.ox + b.ow - 170, sy, 130, 1.5).fill({ color: 0x8f723c, alpha: 0.72 });
        }
        break;
      }
      case 'dock': {
        // The catwalk's railing, a winch gantry over the pool, and the pool's lip.
        const f0 = b.floor(0);
        if (shelled && this.ctx.livingBases) {
          // The hall, gantry, tanks and pool walls are in the painting; its water bays are holes, so the live water shows there.
          if (this.ocean) {
            // One live pool per painted water bay, cut to the bay's own outline.
            for (const bay of PAINTED_ROOMS.dock.bays) {
              const wx = bay.map(([x]) => r.tx0 * T + x), x0 = Math.min(...wx), x1 = Math.max(...wx);
              const y0 = f0 + T;
              const flat = bay.flatMap(([x, y]) => [r.tx0 * T + x - x0, r.ty0 * T + y - y0]);
              this.ocean.add('pool', { x: x0, y: y0, w: x1 - x0, h: bot - y0 }, T, { outline: (m) => m.poly(flat) });
            }
          }
          const ladder = poolLadderTile(r) * T;
          addText(sign('DOCK CONTROLS', r.tx0 * T + PAINTED_ROOMS.dock.console[0], f0 - 92, 10, 0xe5c397, 0.9));
          addText(sign('KS-1 SUB BERTH', b.ox + b.ow * 0.36, f0 - 49, 10, 0xe5c397, 0.86));
          addText(sign('↙ DIVER ENTRY', ladder + 3 * T, f0 - 38, 9.5, 0x9ef5d8, 0.95));
          break;
        }
        if (this.ctx.livingBases) {
          const roof = b.oy + 26;
          const poolY = f0 + 2 * T;
          g.rect(b.ox, f0 + T, b.ow, poolY - f0 - T).fill(0x20383c);
          g.rect(b.ox, poolY, b.ow, bot - poolY).fill(dockWater);
          for (const x of [b.ox + 26, b.cx - 245, b.cx + 221, b.ox + b.ow - 47]) {
            g.poly([x, f0 + T, x + 18, f0 + T, x + 11, bot, x - 7, bot]).fill({ color: 0x263f44, alpha: 0.8 });
          }
          g.rect(b.ox, poolY, b.ow, 3).fill({ color: 0xb7e2cc, alpha: 0.55 });
          if (!getPropArt().interior.wall_bulkhead) {
            g.rect(b.ox, roof, b.ow, f0 - roof).fill(0x2a4747);
            for (const x of [b.ox + 20, b.cx - 230, b.cx + 206, b.ox + b.ow - 42]) {
              drawPressureRib(g, x, roof - 6, f0 - roof + 6, 22);
            }
          }
          const port = this.ctx.panorama ? { x: b.ox + 42, y: roof - 5, w: b.ow - 84, h: f0 - roof - 38 }
            : this.ocean ? { x: b.ox + 87, y: roof + 1, w: b.ow - 174, h: f0 - roof - 44 }
            : { x: b.cx - 195, y: roof + 22, w: 390, h: 90 };
          if (!painted) drawHabitatFrame(g, port, 10);
          if (this.ocean) {
            if (!painted) this.ocean.add('port', port, undefined, { lookDown: this.routeLookDown });
            const poolTop = f0 + T;
            this.ocean.add('pool', { x: b.ox + 17, y: poolTop, w: b.ow - 34, h: bot - poolTop }, poolY - poolTop);
          } else {
            g.roundRect(port.x, port.y, port.w, port.h, 5).fill(0x193d44);
            g.moveTo(port.x + 5, port.y + 48).bezierCurveTo(b.cx - 68, port.y + 24, b.cx + 60, port.y + 64, port.x + port.w - 4, port.y + 35)
              .stroke({ color: 0x6a9690, width: 12, alpha: 0.22 });
            for (const x of [b.cx - 69, b.cx + 61]) drawPressureRib(g, x, port.y, port.h, 8);
          }
          if (!getPropArt().interior.wall_bulkhead) {
            drawPressureRib(g, b.cx - 243, roof - 1, 486, 12, true);
          }
          const subX = b.ox + b.ow * 0.36;
          const divX = b.ox + b.ow * 0.67;
          // Riveted steel & tarnished-brass vertical divider pier in the flooded lower bay separating Sub Berth from Diver Entry Well.
          g.rect(divX - 16, f0 + 8, 32, bot - f0 - 8).fill({ color: 0x263638 });
          g.rect(divX - 16, f0 + 8, 4, bot - f0 - 8).fill({ color: 0x162224 });
          g.rect(divX + 12, f0 + 8, 4, bot - f0 - 8).fill({ color: 0x162224 });
          g.moveTo(divX, f0 + 18).lineTo(divX, bot - 12).stroke({ color: 0xb89347, width: 2.4, alpha: 0.8 });
          for (let ry = f0 + 28; ry < bot - 16; ry += 28) {
            rivet(g, divX - 9, ry, 1.5);
            rivet(g, divX + 9, ry, 1.5);
          }
          e.roundRect(divX - 6, poolY + 12, 12, 4, 2).fill({ color: 0x9ef5d8, alpha: 0.9 });
          gl.ellipse(divX, poolY + 14, 22, 14).fill({ color: 0x7ce6c4, alpha: 0.28 });

          for (const x of [subX - 118, subX + 118]) {
            g.roundRect(x - 19, roof, 38, 16, 4).fill(0x8f7253);
            g.moveTo(x, roof + 16).lineTo(x, f0 - 50).stroke({ color: 0x88998d, width: 2 });
            g.circle(x, f0 - 50, 6).stroke({ color: 0xb7af8d, width: 3 });
          }
          g.rect(b.ox + 3, f0 - 38, b.ow - 6, 4).fill({ color: 0x9c977b, alpha: 0.8 });
          for (let x = b.ox + 28; x < b.ox + b.ow - 20; x += 90) g.rect(x, f0 - 38, 4, 38).fill(0x536762);
          const ladder = poolLadderTile(r) * T;
          for (const [x, w] of [[b.ox, ladder - b.ox], [ladder + T, b.ox + b.ow - ladder - T]]) {
            g.rect(x, f0 - 8, w, 8).fill(0x789084);
            g.rect(x, f0 - 8, w, 2).fill(0xc7a775);
          }
          for (const x of [subX - 150, divX, ladder + T / 2]) {
            e.roundRect(x - 13, f0 - 13, 26, 5, 2).fill(x > divX ? 0x9ef5d8 : 0xffc887);
            gl.ellipse(x, f0 - 8, 32, 19).fill({ color: x > divX ? 0x7ce6c4 : 0xffbc7d, alpha: 0.34 });
          }
          if (this.ocean) for (const x of [b.ox + 43, subX - 120, subX + 90, divX + 24, b.ox + b.ow - 79]) {
            g.roundRect(x, f0 - 22, 36, 10, 3).fill(0x574e3b);
            e.roundRect(x + 4, f0 - 19, 28, 3.5, 1.5).fill({ color: 0xf6c991, alpha: 0.7 });
          }
          const dockConX = b.ox + 92;
          const dockConTex = getPropArt().interior.hatch_console ?? getPropArt().interior.console_habitat;
          if (dockConTex) {
            const spr = new Sprite(dockConTex);
            spr.anchor.set(0.5, 1);
            spr.scale.set(86 / Math.max(1, dockConTex.height));
            spr.position.set(dockConX, f0 + 2);
            this.roomFixtures.addChild(spr);
          } else {
            g.roundRect(dockConX - 24, f0 - 66, 48, 66, 4).fill({ color: 0x354244 }).stroke({ color: 0x8f723c, width: 1.8 });
            g.roundRect(dockConX - 17, f0 - 58, 34, 22, 3).fill({ color: 0x162b22 }).stroke({ color: 0x8f723c, width: 1.2 });
          }
          addText(sign('DOCK CONTROLS', dockConX, f0 - 92, 10, 0xe5c397, 0.9));
          addText(sign('KS-1 SUB BERTH', subX, f0 - 49, 10, 0xe5c397, 0.86));
          addText(sign('↙ DIVER ENTRY', ladder + 3 * T, f0 - 38, 9.5, 0x9ef5d8, 0.95));
          break;
        }
        g.rect(b.ox, f0 - 40, b.ow, 4).fill({ color: COL.chrome });
        for (let x = b.ox + 20; x < b.ox + b.ow; x += 70) g.rect(x, f0 - 40, 3, 40).fill({ color: COL.chromeDark });
        g.rect(b.ox + 40, b.oy + 8, b.ow - 80, 14).fill({ color: COL.chrome });
        for (const x of [b.cx - 120, b.cx + 120]) {
          g.rect(x - 1.5, b.oy + 22, 3, f0 - b.oy - 60).fill({ color: COL.chromeDark });
          g.circle(x, f0 - 36, 7).stroke({ color: COL.chrome, width: 3 });
        }
        addText(sign('MOON POOL', b.cx, f0 + 28, 11, 0x9ae0e0, 0.6));
        // The gantry's bolted beam, winch drums, and stripes along the catwalk's edge.
        bolts(g, b.ox + 46, b.oy + 15, b.ox + b.ow - 46, b.oy + 15, 30, 1.3);
        for (const x of [b.cx - 120, b.cx + 120]) {
          g.circle(x, b.oy + 30, 9).fill({ color: COL.chromeDark });
          g.circle(x, b.oy + 30, 5).fill({ color: COL.chrome });
        }
        hazard(g, b.ox, f0 - 6, b.ow, 4);
        break;
      }
      case 'lab': {
        if (shelled) break; // the bench and its instruments are in the painting
        const fixtures = this.ctx.panorama ? this.roomFixtures : g;
        const labBenchTex = getPropArt().interior.lab_bench;
        if (labBenchTex) {
          const spr = new Sprite(labBenchTex);
          spr.anchor.set(0.5, 1);
          spr.scale.set(220 / Math.max(1, labBenchTex.width));
          spr.position.set(b.cx, bot);
          fixtures.addChild(spr);
        } else {
          // A scanner table with a lime hologram, and wall screens.
          fixtures.roundRect(b.cx - 70, bot - 50, 140, 50, 6).fill({ color: COL.wallDark });
          fixtures.rect(b.cx - 70, bot - 50, 140, 4).fill({ color: COL.chrome });
          for (let i = 0; i < 3; i++) {
            fixtures.rect(b.cx - 62 + i * 44, bot - 40, 38, 30).stroke({ color: DC.bevelLo, width: 1.2 });
            fixtures.rect(b.cx - 49 + i * 44, bot - 28, 12, 3).fill({ color: COL.chrome });
          }
          for (let i = 0; i < 6; i++) {
            fixtures.roundRect(b.ox + 110 + i * 12, b.oy + 64, 6, 20, 3).fill({ color: [0x6f8a1e, 0x2a7080, 0xb06a3a][i % 3], alpha: 0.8 });
          }
          fixtures.rect(b.ox + 104, b.oy + 82, 78, 4).fill({ color: COL.chromeDark });
        }
        if (!labBenchTex) {
          for (const x of [b.ox + 20, b.ox + b.ow - 80]) {
            fixtures.rect(x, b.oy + 50, 60, 40).fill({ color: 0x0c1418 });
            fixtures.rect(x - 3, b.oy + 47, 66, 46).stroke({ color: COL.chromeDark, width: 2.4 });
            fixtures.rect(x + 26, b.oy + 93, 8, 10).fill({ color: COL.chromeDark });
          }
        }
        this.screens.push({ x: b.cx, y: bot - 80, radius: 220, intensity: 0.55, color: [0.7, 1, 0.35], zone: id } as Light);
        break;
      }
      case 'workshop': {
        if (shelled) break; // the benches and tools are in the painting
        const fixtures = this.ctx.panorama ? this.roomFixtures : g;
        const wsBenchTex = getPropArt().interior.workshop_bench;
        if (wsBenchTex) {
          const spr = new Sprite(wsBenchTex);
          spr.anchor.set(0.5, 1);
          spr.scale.set(270 / Math.max(1, wsBenchTex.width));
          spr.position.set(b.cx, bot);
          fixtures.addChild(spr);
        } else {
          fixtures.rect(b.cx - 10, b.oy, 20, 30).fill({ color: COL.chromeDark });
          // A fabricator bench with a robot arm (it works in animate), and tool racks.
          fixtures.roundRect(b.cx - 140, bot - 44, 280, 44, 6).fill({ color: COL.wallDark });
          fixtures.rect(b.cx - 140, bot - 44, 280, 4).fill({ color: COL.chrome });
          for (let k = 0; k < 5; k++) fixtures.rect(b.ox + 30 + k * 18, b.oy + 50, 4, 40 + (k % 2) * 14).fill({ color: COL.chrome });
          // A pegboard of tools (a wrench, a hammer, a saw), the bench's vice and drawers.
          fixtures.rect(b.ox + b.ow - 180, b.oy + 40, 140, 90).fill({ color: 0x3a3428 });
          for (let y = b.oy + 48; y < b.oy + 126; y += 10) for (let x = b.ox + b.ow - 172; x < b.ox + b.ow - 44; x += 10) fixtures.circle(x, y, 1).fill({ color: DC.grime });
          const tx = b.ox + b.ow - 160;
          fixtures.rect(tx, b.oy + 52, 4, 46).fill({ color: COL.chrome });
          fixtures.circle(tx + 2, b.oy + 52, 6).stroke({ color: COL.chrome, width: 3 });
          fixtures.rect(tx + 34, b.oy + 56, 4, 44).fill({ color: 0x6a4a2e });
          fixtures.rect(tx + 26, b.oy + 52, 20, 9).fill({ color: COL.chromeDark });
          fixtures.poly([tx + 66, b.oy + 54, tx + 104, b.oy + 54, tx + 104, b.oy + 66, tx + 66, b.oy + 78]).fill({ color: COL.chrome });
          fixtures.rect(tx + 100, b.oy + 52, 8, 16).fill({ color: COL.red, alpha: 0.85 });
          fixtures.roundRect(b.cx + 90, bot - 60, 34, 16, 3).fill({ color: COL.chromeDark });
          fixtures.rect(b.cx + 100, bot - 74, 14, 14).fill({ color: COL.chrome });
          for (let i = 0; i < 4; i++) fixtures.rect(b.cx - 130 + i * 50, bot - 30, 40, 22).stroke({ color: DC.bevelLo, width: 1.2 });
        }
        break;
      }
      case 'recomp': {
        if (shelled) {
          // The chamber, console, cylinders and bench are in the painting; its porthole keeps the lime light.
          const [cx, cy] = PAINTED_ROOMS.recomp.chamber;
          this.screens.push({ x: r.tx0 * T + cx, y: r.ty0 * T + cy, radius: 160, intensity: 0.48, color: [0.75, 1, 0.4], zone: id } as Light);
          break;
        }
        // A pressure chamber: painted cylinder when available, procedural fallback otherwise.
        const recompTex = getPropArt().interior.recomp_chamber;
        if (recompTex) {
          const rcx = b.ox + b.ow * 0.56;
          const spr = new Sprite(recompTex);
          spr.anchor.set(0.5, 1);
          spr.scale.set(250 / Math.max(1, recompTex.width));
          spr.position.set(rcx, bot);
          g.addChild(spr);
          this.screens.push({ x: rcx, y: bot - 62, radius: 160, intensity: 0.48, color: [0.75, 1, 0.4], zone: id } as Light);
          break;
        }
        // A pressure chamber: a chrome cylinder with gold bands and a round door, lime light inside.
        const cx = b.ox + b.ow * 0.62;
        g.roundRect(cx - 90, b.oy + 14, 180, bot - b.oy - 14, 60).fill({ color: COL.chrome });
        g.roundRect(cx - 80, b.oy + 22, 160, bot - b.oy - 30, 54).fill({ color: COL.wallDark });
        for (const y of [b.oy + 50, bot - 40]) g.rect(cx - 90, y, 180, 8).fill({ color: COL.gold });
        g.circle(cx, (b.oy + bot) / 2, 40).fill({ color: COL.chromeDark });
        g.circle(cx, (b.oy + bot) / 2, 30).fill({ color: COL.glassSea });
        this.screens.push({ x: cx, y: (b.oy + bot) / 2, radius: 160, intensity: 0.5, color: [0.75, 1, 0.4], zone: id } as Light);
        g.roundRect(b.ox + 40, bot - 80, 60, 80, 4).fill({ color: COL.wallDark });
        // The door's locking wheel, bolts round the bands, gauges on the control box.
        const dy = (b.oy + bot) / 2;
        g.circle(cx, dy, 46).stroke({ color: COL.chromeDark, width: 3 });
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          rivet(g, cx + Math.cos(a) * 36, dy + Math.sin(a) * 36, 1.6);
        }
        for (const y of [b.oy + 54, bot - 36]) bolts(g, cx - 84, y, cx + 84, y, 21, 1.1);
        for (const yy of [bot - 64, bot - 40]) {
          g.circle(b.ox + 58, yy, 7).fill({ color: COL.chrome });
          g.circle(b.ox + 58, yy, 5).fill({ color: 0xd8d4c4 });
          g.moveTo(b.ox + 58, yy).lineTo(b.ox + 61, yy - 3).stroke({ color: COL.red, width: 1 });
        }
        pipeUp(g, b.ox + 86, b.oy + 20, bot - 80, 4, DC.copper, DC.copperHi);
        break;
      }
      case 'hatch': {
        // Milestone 9: an incubator bench of glass cradles under warm lamps, and a console.
        const cr = this.cradles(r);
        const intArt = getPropArt().interior;
        g.roundRect(b.ox + 30, bot - 46, b.ow - 170, 46, 6).fill({ color: COL.wallDark });
        g.rect(b.ox + 30, bot - 46, b.ow - 170, 5).fill({ color: COL.chrome });
        bolts(g, b.ox + 38, bot - 30, b.ox + b.ow - 150, bot - 30, 26, 1.2);
        for (const q of cr) {
          if (intArt.hatch_cradle) {
            const spr = new Sprite(intArt.hatch_cradle);
            spr.anchor.set(0.5, 1);
            spr.scale.set(116 / Math.max(1, intArt.hatch_cradle.height));
            spr.position.set(q.x, bot - 44);
            g.addChild(spr);
          } else {
            // A chrome stand, a shallow bowl of warm water, and a glass bell over it.
            g.rect(q.x - 4, q.y + 16, 8, bot - 46 - q.y - 16).fill({ color: COL.chromeDark });
            g.ellipse(q.x, q.y + 16, 34, 7).fill({ color: COL.chrome });
            g.ellipse(q.x, q.y + 13, 30, 5).fill({ color: 0x1a3a3a });
            g.moveTo(q.x - 30, q.y + 13).bezierCurveTo(q.x - 32, q.y - 40, q.x + 32, q.y - 40, q.x + 30, q.y + 13).stroke({ color: COL.chromeHi, width: 1.6, alpha: 0.5 });
            g.moveTo(q.x - 22, q.y - 8).quadraticCurveTo(q.x - 16, q.y - 26, q.x - 4, q.y - 28).stroke({ color: 0xffffff, width: 2, alpha: 0.18 });
            // A heat lamp hanging over each cradle.
            g.rect(q.x - 1.5, b.oy + 40, 3, q.y - 48 - b.oy - 40).fill({ color: COL.chromeDark });
            g.poly([q.x - 14, q.y - 48, q.x + 14, q.y - 48, q.x + 8, q.y - 58, q.x - 8, q.y - 58]).fill({ color: COL.chrome });
            e.ellipse(q.x, q.y - 47, 10, 2.4).fill({ color: 0xffd890, alpha: 0.9 });
          }
          gl.ellipse(q.x, q.y - 10, 34, 40).fill({ color: 0xffc070, alpha: 0.16 });
          this.screens.push({ x: q.x, y: q.y - 20, radius: 120, intensity: 0.55, color: [1, 0.8, 0.5], zone: id } as Light);
        }
        // The console: a screen of egg readouts and a warm keypad.
        const kx = b.ox + b.ow - 70;
        if (intArt.hatch_console) {
          const spr = new Sprite(intArt.hatch_console);
          spr.anchor.set(0.5, 1);
          spr.scale.set(106 / Math.max(1, intArt.hatch_console.height));
          spr.position.set(kx, bot);
          g.addChild(spr);
        } else {
          g.roundRect(kx - 40, bot - 96, 80, 96, 6).fill({ color: COL.wallDark });
          g.roundRect(kx - 32, bot - 88, 64, 40, 3).fill({ color: 0x0c1418 });
          for (let i = 0; i < 6; i++) e.rect(kx - 26 + (i % 3) * 18, bot - 82 + Math.floor(i / 3) * 16, 12, 9).fill({ color: 0xffd890, alpha: 0.35 + (i % 2) * 0.2 });
          for (let i = 0; i < 4; i++) rivet(g, kx - 30 + i * 20, bot - 38, 1.6);
        }
        hazard(g, b.ox + 30, bot - 6, b.ow - 170, 6);
        addText(sign(code, kx, bot - 130, 13));
        addText(sign('CREATURE ROOM', kx, bot - 110, 9, 0xffd890, 0.75));
        break;
      }
      case 'farm': {
        if (shelled) break; // the planters, seed console and tray are in the painting
        // Milestone 9: two tiers of planter troughs under lime grow lamps, a seed console and a tray hatch.
        const troughTex = getPropArt().interior.farm_trough;
        for (const ty of this.farmTiers(r)) {
          if (troughTex) {
            const spr = new Sprite(troughTex);
            spr.anchor.set(0.5, 0.85);
            const targetW = b.ow - 216;
            const sc = Math.min(targetW / Math.max(1, troughTex.width), 70 / Math.max(1, troughTex.height));
            spr.scale.set(sc);
            spr.position.set(b.cx, ty + 14);
            g.addChild(spr);
          } else {
            g.rect(b.ox + 110, ty, b.ow - 220, 14).fill({ color: COL.chromeDark });
            g.rect(b.ox + 114, ty + 2, b.ow - 228, 8).fill({ color: 0x4a3a28 });
            g.rect(b.ox + 110, ty, b.ow - 220, 2).fill({ color: COL.chromeHi, alpha: 0.5 });
            bolts(g, b.ox + 116, ty + 12, b.ox + b.ow - 116, ty + 12, 30, 1);
          }
          // The lamp rail over the tier.
          g.rect(b.ox + 110, ty - 70, b.ow - 220, 5).fill({ color: COL.chrome });
          for (let x = b.ox + 130; x < b.ox + b.ow - 120; x += 60) {
            e.rect(x - 14, ty - 65, 28, 3).fill({ color: COL.lime, alpha: 0.85 });
            gl.ellipse(x, ty - 40, 26, 30).fill({ color: COL.lime, alpha: 0.08 });
          }
          this.screens.push({ x: b.cx, y: ty - 40, radius: b.ow * 0.5, intensity: 0.5, color: [0.75, 1, 0.45], zone: id } as Light);
        }
        for (const x of [b.ox + 104, b.ox + b.ow - 116]) g.rect(x, b.oy + 30, 12, bot - b.oy - 30).fill({ color: COL.chromeDark });
        // Seed console (left) and riveted dark-steel & brass harvest tray bin (right).
        const sx = b.ox + 56;
        g.roundRect(sx - 34, bot - 84, 68, 84, 5).fill({ color: 0x263032 }).stroke({ color: 0x9e7d3a, width: 1.5 });
        g.roundRect(sx - 26, bot - 76, 52, 30, 3).fill({ color: 0x0c1418 }).stroke({ color: 0x4a5a5e, width: 1 });
        for (let i = 0; i < 3; i++) rivet(g, sx - 22 + i * 22, bot - 12, 1.3);
        addText(sign('CROP', sx, bot - 96, 9, 0xc6f03a, 0.8));
        const tx = b.ox + b.ow - 56;
        // Heavy riveted harvest chute & slatted collection bin matching the base's dark-steel/brass aesthetic.
        g.roundRect(tx - 34, bot - 66, 68, 66, 5).fill({ color: 0x2b3438 }).stroke({ color: 0x9e7d3a, width: 1.8 });
        g.rect(tx - 34, bot - 66, 68, 6).fill({ color: 0xb89347, alpha: 0.85 });
        g.roundRect(tx - 28, bot - 57, 56, 34, 3).fill({ color: 0x10181b }).stroke({ color: 0x5c686d, width: 1.2 });
        // Brass corner brackets & vertical reinforcement ribs on the lower apron.
        for (const cx2 of [tx - 31, tx + 27]) g.rect(cx2, bot - 62, 4, 58).fill({ color: 0x3f4a4e });
        for (let i = 0; i < 4; i++) {
          const rx = tx - 24 + i * 16;
          g.rect(rx - 1.5, bot - 20, 3, 14).fill({ color: 0x1c2427 });
          rivet(g, rx, bot - 6, 1.3);
        }
        // Subtle brass nameplate above the harvest bin.
        g.roundRect(tx - 20, bot - 82, 40, 12, 2).fill({ color: 0x262f32 }).stroke({ color: 0x9e7d3a, width: 1 });
        addText(sign('TRAY', tx, bot - 76, 8.5, 0xe2c374, 0.92));
        hazard(g, b.ox + 110, bot - 6, b.ow - 220, 6);
        break;
      }
      case 'signal': {
        // Milestone 10: the decoder: a big round pattern screen in a brass ring, receiver racks either side.
        const signalTex = shelled ? undefined : getPropArt().interior.signal_dish;
        // Painted: the ring, racks and pedestal are in the painting; only the live rings and glow are drawn.
        const sy = shelled ? r.ty0 * T + PAINTED_ROOMS.signal.screen[1] : signalScreenY(b.oy, bot, !!signalTex);
        if (signalTex) {
          const spr = new Sprite(signalTex);
          spr.anchor.set(0.5, 1);
          spr.scale.set(SIGNAL_DISH_HEIGHT / Math.max(1, signalTex.height));
          spr.position.set(b.cx, bot);
          g.addChild(spr);
        } else if (!shelled) {
          g.circle(b.cx, sy, 104).fill({ color: 0xa8822e });
          g.circle(b.cx, sy, 94).fill({ color: 0x081014 });
          bolts(g, b.cx - 96, sy - 100, b.cx + 96, sy - 100, 12, 1.2);
          for (let k = 0; k < 24; k++) {
            const a = (k / 24) * Math.PI * 2;
            g.moveTo(b.cx + Math.cos(a) * 96, sy + Math.sin(a) * 96).lineTo(b.cx + Math.cos(a) * 102, sy + Math.sin(a) * 102).stroke({ color: 0x5a4418, width: 1.4 });
          }
          g.roundRect(b.cx - 60, bot - 70, 120, 70, 8).fill({ color: COL.chromeDark });
          g.roundRect(b.cx - 50, bot - 62, 100, 26, 4).fill({ color: 0x0c1418 });
        }
        if (!signalTex && !shelled) {
          for (const x of [b.ox + 70, b.ox + b.ow - 70]) {
            g.roundRect(x - 34, bot - 200, 68, 200, 6).fill({ color: COL.wallDark });
            for (let k = 0; k < 8; k++) {
              g.rect(x - 26, bot - 190 + k * 22, 52, 14).fill({ color: 0x14181b });
              e.rect(x - 22, bot - 186 + k * 22, 6 + ((k * 13) % 30), 3).fill({ color: 0xffc860, alpha: 0.6 });
            }
          }
        }
        addText(sign('SIGNAL ARRAY · DECODER', b.cx, b.oy + 28, 11.5, 0xffe098, 0.95));
        // Clear luminous decoder ring & beacon glow so the Signal Array decoder stands out unmistakably.
        e.circle(b.cx, sy, 46).stroke({ color: 0xffd878, width: 2.2, alpha: 0.75 });
        e.circle(b.cx, sy, 28).stroke({ color: 0xffeab0, width: 1.4, alpha: 0.55 });
        if (!shelled) e.roundRect(b.cx - 38, bot - 54, 76, 8, 3).fill({ color: 0xffd470, alpha: 0.85 });
        gl.circle(b.cx, sy, shelled ? 56 : 68).fill({ color: 0xffc860, alpha: 0.24 });
        this.screens.push({ x: b.cx, y: sy, radius: 340, intensity: 0.78, color: [1, 0.85, 0.6], zone: id } as Light);
        break;
      }
      case 'crane': {
        // Upper level: the gantry beam and trolley. Lower: the cradle where salvage is broken down.
        const f0 = b.floor(0);
        const gantryTex = shelled ? undefined : getPropArt().interior.crane_gantry;
        const trolleyTex = getPropArt().interior.crane_trolley;
        if (gantryTex) {
          const gsp = new Sprite(gantryTex);
          gsp.anchor.set(0.5, 0);
          gsp.scale.set((b.ow - 36) / Math.max(1, gantryTex.width));
          gsp.position.set(b.cx, b.oy + 14);
          g.addChild(gsp);
        } else if (!shelled) {
          g.rect(b.ox + 20, b.oy + 20, b.ow - 40, 22).fill({ color: COL.chrome });
          for (let x = b.ox + 30; x < b.ox + b.ow - 30; x += 30) g.poly([x, b.oy + 22, x + 15, b.oy + 40, x + 30, b.oy + 22]).stroke({ color: COL.chromeDark, width: 2 });
        }
        if (trolleyTex) {
          const tsp = new Sprite(trolleyTex);
          tsp.anchor.set(0.5, 0);
          tsp.scale.set(78 / Math.max(1, trolleyTex.width));
          tsp.position.set(b.cx, b.oy + 42);
          g.addChild(tsp);
        } else if (shelled) {
          // The painted beam is the rail: a small live trolley rides under it, with the cable down to the hook.
          g.roundRect(b.cx - 30, b.oy + 42, 60, 30, 4).fill({ color: COL.wallDark });
          g.rect(b.cx - 26, b.oy + 50, 52, 3).fill({ color: DC.grime, alpha: 0.8 });
          for (const x of [b.cx - 20, b.cx + 20]) g.circle(x, b.oy + 44, 5).fill({ color: COL.chrome });
        } else {
          g.roundRect(b.cx - 30, b.oy + 42, 60, 30, 4).fill({ color: COL.wallDark });
          g.rect(b.cx - 1.5, b.oy + 72, 3, f0 - b.oy - 100).fill({ color: COL.chromeDark });
          for (const x of [b.cx - 20, b.cx + 20]) g.circle(x, b.oy + 44, 5).fill({ color: COL.chrome });
          g.rect(b.cx - 26, b.oy + 50, 52, 3).fill({ color: DC.grime, alpha: 0.8 });
          g.roundRect(b.cx - 10, f0 - 30, 20, 16, 3).fill({ color: COL.chrome });
          g.moveTo(b.cx + 8, f0 - 8).arc(b.cx, f0 - 8, 8, 0, Math.PI).stroke({ color: COL.chromeDark, width: 3.5 });
        }
        const cradleTex = getPropArt().interior.crane_cradle;
        if (shelled) {
          // the painted cradle stands in the room
        } else if (cradleTex) {
          const spr = new Sprite(cradleTex);
          spr.anchor.set(0.5, 1);
          spr.scale.set(256 / Math.max(1, cradleTex.width));
          spr.position.set(b.cx, bot);
          g.addChild(spr);
        } else {
          g.roundRect(b.cx - 120, bot - 30, 240, 30, 6).fill({ color: COL.wallDark });
          g.rect(b.cx - 120, bot - 30, 240, 4).fill({ color: COL.gold, alpha: 0.8 });
          for (const x of [b.cx - 110, b.cx + 96]) g.rect(x, bot - 52, 14, 22).fill({ color: COL.chromeDark });
          bolts(g, b.cx - 112, bot - 20, b.cx + 112, bot - 20, 28, 1.2);
          hazard(g, b.cx - 120, bot - 6, 240, 6);
        }
        break;
      }
    }
  }

  // -------------------------------------------------------------------------

  animate(d: Graphics, de: Graphics, time: number, view?: { x0: number; y0: number; x1: number; y1: number }): void {
    const c = this.ctx;
    const dt = this.lastAnimTime > 0 ? Math.min(0.05, Math.max(0.001, time - this.lastAnimTime)) : 1 / 60;
    this.lastAnimTime = time;
    let sub3dShown = false;
    // Milestone 12: only draw what is near the screen (a big base has many rooms and lines).
    const M = 300;
    const near = (x0: number, y0: number, x1: number, y1: number) => !view || (x1 > view.x0 - M && x0 < view.x1 + M && y1 > view.y0 - M && y0 < view.y1 + M);
    if (view) {
      this.housingHull?.update();
      this.ocean?.update(time, view);
      if (this.surroundSource && this.oceanSurround) {
        const { texture, rect } = this.surroundSource({ x: view.x0, y: view.y0, w: view.x1 - view.x0, h: view.y1 - view.y0 }, time);
        this.oceanSurround.texture = texture;
        this.oceanSurround.position.set(rect.x, rect.y);
        this.oceanSurround.width = rect.w;
        this.oceanSurround.height = rect.h;
      }
    }
    if (c.livingBases && !this.ocean) for (const r of this.level.rooms) {
      if (r.kind !== 'dock') continue;
      const b = this.box(r);
      const y = b.floor(0) + 2 * T;
      if (!near(b.ox, y, b.ox + b.ow, y + 40)) continue;
      for (let i = 0; i < 7; i++) {
        const x = b.ox + ((i * 139 + time * (8 + i % 3 * 3)) % (b.ow - 95));
        const lift = Math.sin(i * 1.9 + time * 1.2) * 2;
        de.moveTo(x, y + 2).quadraticCurveTo(x + 37, y + lift, x + 83, y + 2)
          .stroke({ color: 0xc4edde, width: 2, alpha: 0.19, cap: 'round' });
      }
    }
    // Things riding the lines: bundles of material on belts (their colour), soft pulses in pipes.
    for (const r of this.routes) {
      const fl = c.flow(r.id);
      if (!fl || (r.kind === 'belt' ? fl.phase >= 1 : fl.moved <= 0)) continue;
      if (view) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const [px, py] of r.pts) {
          if (px < x0) x0 = px;
          if (px > x1) x1 = px;
          if (py < y0) y0 = py;
          if (py > y1) y1 = py;
        }
        if (!near(x0, y0, x1, y1)) continue;
      }
      if (r.kind === 'belt') {
        drawLoad(d, r.pts, r.len, fl.phase, fl.item!);
      } else {
        const off = fl.phase * 60;
        for (let dd = off; dd < r.len; dd += 60) {
          const [x, y] = pointAlong(r.pts, dd);
          de.circle(x, y, 3.4).fill({ color: 0xd8e6a0, alpha: 0.75 });
        }
      }
    }
    // Moving ocean water shimmer & rising micro-bubbles inside every round brass porthole (behind Kestrel on d).
    for (const p of this.level.ports) {
      if (!near(p.x - 24, p.y - 24, p.x + 24, p.y + 24)) continue;
      const seed = p.x * 0.017 + p.y * 0.023;
      // Two gentle drifting underwater caustic wave bands clipped cleanly inside the 14px glass opening.
      for (let i = 0; i < 2; i++) {
        const wy = p.y - 5 + i * 7 + Math.sin(time * 1.45 + seed + i * 2.1) * 2.6;
        const dy = wy - p.y;
        const half = Math.sqrt(Math.max(0, 14 * 14 - dy * dy)) - 1.5;
        if (half > 3) {
          const shift = Math.sin(time * 1.1 + seed + i * 1.7) * 2.2;
          d.moveTo(p.x - half, wy)
            .quadraticCurveTo(p.x + shift, wy - 2.4, p.x + half, wy)
            .stroke({ color: 0x9ce2dc, width: 1.6, alpha: 0.28 + i * 0.08, cap: 'round' });
        }
      }
      // Two tiny rising bubbles drifting lazily across the glass.
      for (let b = 0; b < 2; b++) {
        const frac = ((time * (0.28 + b * 0.12) + seed + b * 0.47) % 1 + 1) % 1;
        const by = p.y + 11 - frac * 22;
        const bx = p.x + Math.sin(time * 1.8 + seed + b * 3.1) * 5.5 + (b ? 3 : -3);
        if (Math.hypot(bx - p.x, by - p.y) < 13) {
          d.circle(bx, by, 1.1 + b * 0.35).fill({ color: 0xd8f5ee, alpha: 0.42 * Math.sin(frac * Math.PI) });
        }
      }
    }
    // Turbines: weathered cast-bronze & steel curved impeller blades turning behind recessed glass.
    const turbineRotorTex = getPropArt().base.turbine_rotor;
    for (const t of this.turbines) {
      const a0 = time * 1.45;
      // A painted turbine turns its own propeller (a piece of the painting), tinted with the room.
      const spin = this.liveParts.get(t.id)?.rotor;
      if (spin) {
        spin.rotation = a0;
        spin.tint = paintedTint(this.ctx.layout.powered.has(t.id));
        continue;
      }
      // Subtle swirling water current arcs inside the cavity.
      for (let i = 0; i < 3; i++) {
        const wa = a0 * 0.7 + (i / 3) * Math.PI * 2;
        const wr = t.r * 0.72;
        d.moveTo(t.x + Math.cos(wa) * wr, t.y + Math.sin(wa) * wr)
          .arc(t.x, t.y, wr, wa, wa + 0.85)
          .stroke({ color: 0x7ac4c4, width: 1.4, alpha: 0.18, cap: 'round' });
      }
      if (turbineRotorTex) {
        if (!t.rotor) {
          const rsp = new Sprite(turbineRotorTex);
          rsp.anchor.set(0.5);
          rsp.position.set(t.x, t.y);
          rsp.width = t.r * 1.92;
          rsp.height = t.r * 1.92;
          this.roomFixtures.addChild(rsp);
          t.rotor = rsp;
        }
        if (t.rotor) t.rotor.rotation = a0;
      } else {
        for (let i = 0; i < 4; i++) {
          const a = a0 + (i / 4) * Math.PI * 2;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const P = (u: number, v: number) => [t.x + ca * u - sa * v, t.y + sa * u + ca * v];
          // Shaded back-face & weathered bronze-gunmetal blade body with crisp dark ink outline.
          d.poly([...P(13, -7), ...P(t.r * 0.55, -18), ...P(t.r - 5, -9), ...P(t.r - 7, 5), ...P(14, 7)])
            .fill({ color: 0x5c5540 }).stroke({ color: 0x161c1d, width: 1.8 });
          // Sunlit tarnished-brass leading bevel.
          d.poly([...P(15, -6), ...P(t.r * 0.55, -16), ...P(t.r - 7, -8), ...P(t.r * 0.58, -5), ...P(15, -1)])
            .fill({ color: 0xb69452, alpha: 0.65 });
          // Shaded trailing lower face.
          d.poly([...P(14, 0), ...P(t.r - 7, -1), ...P(t.r - 8, 5), ...P(14, 7)])
            .fill({ color: 0x262e30, alpha: 0.72 });
        }
        // Riveted tarnished-brass central spinner hub.
        d.circle(t.x, t.y, 16.5).fill({ color: 0x2c2414 }).stroke({ color: 0x111718, width: 2 });
        d.circle(t.x, t.y, 14).fill({ color: 0x8f713a });
        d.circle(t.x - 2, t.y - 2, 9).fill({ color: 0xc9a85c, alpha: 0.7 });
        d.circle(t.x, t.y, 6).fill({ color: 0x3b3322 }).stroke({ color: 0x181c1d, width: 1.4 });
        d.circle(t.x - 1.5, t.y - 1.5, 2.2).fill({ color: 0xf0d998, alpha: 0.85 });
        for (let i = 0; i < 6; i++) {
          const ra = a0 + (i / 6) * Math.PI * 2;
          d.circle(t.x + Math.cos(ra) * 10.5, t.y + Math.sin(ra) * 10.5, 1.3).fill({ color: 0x241d10 });
        }
      }
      // Subtle glass reflection crescent across the upper-left of the porthole.
      const gr = t.r - 5;
      const ta0 = Math.PI * 1.12;
      d.moveTo(t.x + Math.cos(ta0) * gr, t.y + Math.sin(ta0) * gr)
        .arc(t.x, t.y, gr, ta0, Math.PI * 1.58)
        .stroke({ color: 0xd2ece6, width: 2.2, alpha: 0.24, cap: 'round' });
    }
    for (const r of this.level.rooms) {
      const b = this.box(r);
      if (!near(b.ox, b.oy, b.ox + b.ow, b.oy + b.oh)) continue;
      const on = this.powered(r.piece.id);
      const bot = b.bottom;
      const id = r.piece.id;
      if (r.kind === 'works') {
        const save = c.save;
        const next = PETREL_DELIVERIES[petrelDone(save)];
        const load = c.shipment();
        const age = load?.works === id ? save.playSeconds - load.start : Infinity;
        const painted = this.paintedRooms.includes(r);
        const x = r.tx0 * T, y = r.ty0 * T;
        const lathe = painted ? x + 222 : b.cx - 60;
        const stand = painted ? x + 372 : b.cx + 40;
        const hoist = painted ? x + 530 : b.ox + b.ow - 68;
        const bench = painted ? y + 147 : b.floor(0) - 65;
        const foot = painted ? y + 191 : b.floor(0) - 8;
        if (next) {
          // One case per ingredient. The brass strip shows how much of the batch is ready.
          const inputs = worksInputs[petrelDone(save)];
          for (let i = 0; i < inputs.length; i++) {
            const k = inputs[i];
            const fraction = Math.min(1, worksValue(save, k) / next.recipe[k]!);
            const cx = lathe - 50 + 50 * i;
            const cy = bench + 32;
            d.roundRect(cx - 12, cy - 12, 24, 16, 2).fill(0x242925);
            if (fraction > 0) {
              drawCase(d, cx, cy - 1, k);
              d.rect(cx - 10, cy + 1, 20 * fraction, 2).fill(fraction === 1 ? 0xffdb87 : 0xc48948);
            }
          }
          const progress = save.petrel?.progress ?? 0;
          if (progress > 0 && age >= 1 && on) {
            const feed = ease(progress * 24);
            if (feed < 1) {
              for (let i = 0; i < inputs.length; i++) {
                drawCase(d, lathe + (i - 1) * 50 * (1 - feed), bench - 12 * feed, inputs[i]);
              }
            } else cargo(d, next, lathe, bench, 46, 34);
            d.roundRect(lathe - 23, bench + 5, 46, 5, 2).fill(0x292b26);
            d.rect(lathe - 22, bench + 6, 44 * progress, 3).fill(0xffce6d);
          }
        }
        if (load && age >= 0 && age < 2.4) {
          const travel = ease(age / 1.45);
          const lift = ease((age - 1.45) / .95);
          const px = lathe + (hoist - lathe) * travel;
          const py = bench - 66 * Math.sin(Math.PI * travel) - (bench - y - 47) * lift;
          cargo(d, load.delivery, px, py, 48, 36);
          if (age > .55 && age < 1.55) {
            const pulse = Math.sin((age - .55) * Math.PI);
            de.ellipse(stand, foot, 26 + 6 * pulse, 5).fill({ color: 0xffca76, alpha: pulse * .7 });
          }
        }
      } else if (r.kind === 'dock') {
        // Dancing water-light caustic reflections shimmering up onto the Moon Pool ceiling.
        for (let k = 0; k < 5; k++) {
          const cx = b.ox + 56 + k * ((b.ow - 112) / 4) + Math.sin(time * 1.4 + k * 1.3) * 14;
          const cy = b.oy + 22 + Math.cos(time * 1.7 + k * 1.9) * 5;
          d.ellipse(cx, cy, 24 + Math.sin(time * 2.1 + k) * 6, 4.5).fill({ color: 0xa8e0d4, alpha: 0.09 + 0.04 * Math.sin(time * 2.3 + k) });
        }
        // Subtle live status pulse on the painted Dock Control console at (b.ox + 96, f0).
        const f0 = b.floor(0);
        const docked = c.subDocked(id);
        d.circle(this.paintedRooms.includes(r) ? r.tx0 * T + PAINTED_ROOMS.dock.console[0] : b.ox + 112, this.paintedRooms.includes(r) ? r.ty0 * T + PAINTED_ROOMS.dock.console[1] : f0 - 54, 2.8).fill({ color: on ? (docked ? 0x9ef0b8 : 0xffc860) : 0x6b5638, alpha: on ? 0.72 + 0.22 * Math.sin(time * 2.8) : 0.45 });
      }
      if (r.kind === 'dock') {
        // Large mirrored hydraulic docking clamps gripping KS-1 in the left Sub Berth bay (swing open when undocked!).
        const sx = b.ox + b.ow * 0.36;
        const mountY = b.floor(0) + 12;
        const docked = c.subDocked(id);
        const clampTex = getPropArt().base.dock_clamp;
        if (clampTex) {
          const sc = 122 / Math.max(1, clampTex.width);
          const pawlCol = docked ? 0x6ce89c : 0xffbe55;
          for (const side of [-1, 1]) {
            const label = `dock-clamp-${id}-${side}`;
            let csp = this.roomFixtures.children.find((ch): ch is Sprite => ch instanceof Sprite && ch.label === label);
            if (!csp) {
              csp = new Sprite(clampTex);
              csp.label = label;
              csp.anchor.set(0.14, 0.22);
              this.roomFixtures.addChild(csp);
            }
            csp.position.set(sx + side * 124, mountY + 2);
            csp.scale.set(side < 0 ? sc : -sc, sc);
            const targetRot = docked ? (side < 0 ? 0.10 : -0.10) : (side < 0 ? -0.34 : 0.34);
            csp.rotation += (targetRot - csp.rotation) * 0.14;
            de.circle(sx + side * 120, mountY + 6, 3.6).fill({ color: pawlCol, alpha: 0.9 });
          }
        } else {
          for (const side of [-1, 1]) drawDockClamp(d, sx, mountY, side, 1.65, docked, de);
        }
      }
      // On the stocks she stands here too, as far as she is built.
      const onStocks = c.save.sub?.stage === 'frame' && c.save.sub.dock === id;
      if (r.kind === 'dock' && (onStocks || c.subDocked(id))) {
        // KS-1 berthed in the left Sub Berth bay of the 4-wide Moon Pool.
        const sy = bot - 30;
        const sx = b.ox + b.ow * 0.36;
        if (dockedSub3dCache === undefined) dockedSub3dCache = Vehicle3D.forKS1();
        if (dockedSub3dCache?.ready) {
          const oldSpr = this.habitatForeground.children.find((ch) => ch.label === `docked-sub-${id}`);
          if (oldSpr) oldSpr.visible = false;
          this.dockedSubMods.clear();
          const savedSub = c.save.sub;
          if (savedSub) {
            for (const m of savedSub.modules) this.dockedSubMods.add(SUB_MOD_TAGS[m]);
            if (savedSub.plating) this.dockedSubMods.add('Mod_Plating');
            if (c.save.sanctum.contact) this.dockedSubMods.add('Mod_Choir');
          }
          if (dockedSub3dCache.sprite.parent !== this.habitatForeground) {
            this.habitatForeground.addChild(dockedSub3dCache.sprite);
          }
          dockedSub3dCache.sprite.visible = true;
          dockedSub3dCache.sprite.position.set(sx, sy - 26 + (onStocks ? 0 : Math.sin(time * 1.4) * 2.2));
          dockedSub3dCache.render(dt, {
            face: 1,
            pitch: onStocks ? 0 : Math.sin(time * 0.9) * 0.015,
            size: KS1_SIZE * 0.92,
            time,
            mods: this.dockedSubMods,
            ...(onStocks && { build: ks1Frame(c.save) }),
          });
          // Creatures riding in her stay at the portholes while she is berthed.
          dockedRiders ??= new RiderView();
          this.habitatForeground.addChild(dockedRiders.view);
          dockedRiders.view.position.copyFrom(dockedSub3dCache.sprite.position);
          dockedRiders.view.position.y += KS1_LIFT * 0.92;
          dockedRiders.view.scale.set(0.92);
          // Their own lights sit with them: this layer is already drawn over the room's dark.
          this.habitatForeground.addChild(dockedRiders.emissive);
          dockedRiders.emissive.position.copyFrom(dockedRiders.view.position);
          dockedRiders.emissive.scale.copyFrom(dockedRiders.view.scale);
          dockedRiders.update(dt, time, riders(c.save), 1, 0);
          sub3dShown = true;
        } else if (!onStocks) {
          const subTex = getPropArt().vehicles.sub;
          if (subTex) {
            let subSpr = this.habitatForeground.children.find((ch): ch is Sprite => ch instanceof Sprite && ch.label === `docked-sub-${id}`);
            if (!subSpr) {
              subSpr = new Sprite(subTex);
              subSpr.label = `docked-sub-${id}`;
              subSpr.anchor.set(0.5, 0.62);
              this.habitatForeground.addChild(subSpr);
            }
            subSpr.visible = true;
            subSpr.scale.set(220 / Math.max(1, subTex.width));
            subSpr.position.set(sx, sy - 14 + Math.sin(time * 1.4) * 2.2);
            de.circle(sx + 94, sy - 12, 3.6).fill({ color: 0xfff0b0, alpha: 0.85 });
          } else {
            d.roundRect(sx - 100, sy - 36, 200, 44, 18).fill({ color: 0x2c3236 });
            d.roundRect(sx - 100, sy - 36, 200, 10, 5).fill({ color: 0x4a545a });
            d.rect(sx - 70, sy - 14, 140, 2).fill({ color: COL.gold });
            d.poly([sx - 40, sy - 36, sx - 26, sy - 62, sx + 26, sy - 62, sx + 40, sy - 36]).fill({ color: 0x4a6a14 });
            d.poly([sx - 30, sy - 36, sx - 20, sy - 56, sx + 6, sy - 56, sx + 2, sy - 36]).fill({ color: COL.lime, alpha: 0.6 });
            de.circle(sx + 96, sy - 16, 4).fill({ color: 0xfff0b0 });
            de.circle(sx - 94, sy - 12, 3).fill({ color: COL.red });
          }
        }
      } else if (r.kind === 'dock') {
        const subSpr = this.habitatForeground.children.find((ch) => ch.label === `docked-sub-${id}`);
        if (subSpr) subSpr.visible = false;
        if (dockedRiders) dockedRiders.view.visible = dockedRiders.emissive.visible = false;
      }
      if (r.kind === 'signal' && on) {
        // The pattern screen: slow rings while listening, the Choir's own colours while a fragment decodes.
        const painted = this.paintedRooms.includes(r);
        const sy = painted ? r.ty0 * T + PAINTED_ROOMS.signal.screen[1] : signalScreenY(b.oy, bot, !!getPropArt().interior.signal_dish);
        const pr = c.signalProgress();
        // The painted glass is about half the size of the drawn dish, so the rings stay inside it.
        const reach = painted ? 44 : 82;
        for (let k = 0; k < 4; k++) {
          const u = (time * (pr >= 0 ? 0.35 : 0.12) + k / 4) % 1;
          const col = pr >= 0 ? [0x4ad8e8, 0x9a6af0, 0xe060c8, 0x4ad8e8][k] : 0xffc860;
          de.circle(b.cx, sy, 6 + u * reach).stroke({ color: col, width: 1.6, alpha: 0.55 * (1 - u) });
        }
        if (pr >= 0) de.rect(b.cx - 46, painted ? bot - 12 : bot - 54, 92 * pr, 6).fill({ color: 0x9ad0e0, alpha: 0.85 });
      }
      if (r.kind === 'farm' && this.paintedRooms.includes(r)) {
        const f = c.farmCrop(id);
        const harvest = this.liveParts.get(id)?.harvest;
        if (harvest) {
          // The cut crop heaps up in the painted bin: kelp green, or amber for resin.
          harvest.visible = f.tray > 0;
          harvest.height = PAINTED_ROOMS.farm.parts.harvest.h * (0.5 + 0.5 * Math.min(1, f.tray / Math.max(1, f.cap)));
          harvest.tint = f.grow === 'resin' ? 0xffb060 : paintedTint(on);
        }
        const [gx, gy] = PAINTED_ROOMS.farm.progress;
        if (on) de.rect(r.tx0 * T + gx - 22, r.ty0 * T + gy, 44 * f.progress, 4).fill({ color: COL.lime, alpha: 0.85 });
      } else if (r.kind === 'hatch' && on) {
        // Warm rising incubation bubbles & soft golden glow motes over the Hatchery cradle.
        const eggs = c.nursery().length;
        const nMotes = eggs > 0 ? 10 : 5;
        for (let k = 0; k < nMotes; k++) {
          const u = ((time * (eggs > 0 ? 0.26 : 0.14) + k * 0.17) % 1);
          const mx = b.cx - 32 + ((k * 19) % 64) + Math.sin(time * 1.6 + k * 1.3) * 5;
          const my = bot - 54 - u * 56;
          de.circle(mx, my, 1.2 + (k % 3) * 0.45).fill({ color: 0xffe296, alpha: (1 - u) * (eggs > 0 ? 0.65 : 0.3) });
        }
      } else if (r.kind === 'farm' && on) {
        const f = c.farmCrop(id);
        const tx = b.ox + b.ow - 56;
        for (let k = 0; k < Math.min(4, f.tray); k++) d.roundRect(tx - 24 + k * 12, bot - 50, 10, 22, 2).fill({ color: 0xc8a050 });
        de.rect(b.ox + 34, bot - 72, 44 * f.progress, 4).fill({ color: COL.lime, alpha: 0.85 });
      }
      if (r.kind === 'dome' && on) {
        // Only the fallback includes the galley. Both versions retain the planner.
        if (!this.painted) {
          const cx2 = b.ox + b.ow - 120;
          if (!getPropArt().interior.galley) {
            d.rect(cx2 - 42, bot - 62, 38, 24).fill({ color: 0x9ad040, alpha: 0.55 + 0.1 * Math.sin(time * 3) });
            d.rect(cx2 + 4, bot - 62, 38, 24).fill({ color: 0xc6f03a, alpha: 0.45 });
            for (let k = 0; k < 4; k++) d.rect(cx2 - 38, bot - 58 + k * 5, 10 + ((time * 20 + k * 7) % 24), 2).fill({ color: 0x0c1418, alpha: 0.6 });
          } else {
            // Subtle live CRT glow pulse aligned to galley.webp's two recessed monitors (behind Kestrel on d).
            const pulse = 0.22 + 0.06 * Math.sin(time * 2.6);
            d.roundRect(cx2 - 34, bot - 52, 26, 17, 3).fill({ color: 0xc6f03a, alpha: pulse });
            d.roundRect(cx2 + 8, bot - 52, 26, 17, 3).fill({ color: 0xc6f03a, alpha: pulse * 0.85 });
          }
        }
        const px = b.ox + b.ow - 90;
        const f0 = b.floor(0);
        if (getPropArt().interior.planner) {
          // Subtle warm-lime tabletop glass glow instead of blocky floating bars.
          d.ellipse(px, f0 - 44, 34, 6).fill({ color: COL.lime, alpha: 0.14 + 0.05 * Math.sin(time * 2.2) });
        } else {
          for (let i = 0; i < 5; i++) d.rect(px - 36 + i * 16, f0 - 84 + Math.sin(time * 2 + i) * 4, 10, 26).fill({ color: COL.lime, alpha: 0.22 });
        }
      } else if (r.kind === 'storage' || r.kind === 'sorter') {
        // Painted crates fill the racks cleanly as storage fills; procedural rectangles only when crate art is absent.
        const frac = c.storedFrac();
        const paintedCrates = this.storageCrates.get(id);
        if (paintedCrates) {
          const shown = frac > 0 ? Math.max(1, Math.round(frac * paintedCrates.length)) : 0;
          for (let k = 0; k < paintedCrates.length; k++) paintedCrates[k].visible = k < shown;
        } else if (on) {
          const n = Math.round(frac * 24);
          for (let k = 0; k < Math.min(24, n); k++) {
            const shelf = Math.floor(k / 8);
            const x = b.ox + 26 + (k % 8) * ((b.ow - 52) / 8);
            d.roundRect(x, bot - 40 - shelf * 46 - 30, (b.ow - 52) / 8 - 4, 30, 3).fill({ color: [0x5a4a38, 0x6e5440, 0x8a8a7a, 0x4a6a4a][k % 4] });
          }
        }
        if (on) {
          // Recessed riveted brass-bezel storage capacity meter (on the middle wall of a painted pod).
          const [mx, my] = this.paintedRooms.includes(r) ? PAINTED_ROOMS[r.kind as 'storage' | 'sorter'].meter : [b.ox + b.ow - 52, b.oy + 48];
          const [ox, oy] = this.paintedRooms.includes(r) ? [r.tx0 * T, r.ty0 * T] : [0, 0];
          d.roundRect(ox + mx, oy + my, 24, 64, 3).fill({ color: 0x263032 }).stroke({ color: 0x8f723c, width: 1.6 });
          d.rect(ox + mx + 3, oy + my + 3, 18, 58).fill({ color: 0x10181a });
          if (frac > 0.01) d.rect(ox + mx + 5, oy + my + 59 - 54 * frac, 14, 54 * frac).fill({ color: 0x9bb83c, alpha: 0.85 });
        }
      } else if (r.kind === 'tank' || r.kind === 'gtank') {
        this.drawTank(r, d, de, time, on);
      } else if (r.kind === 'filter' && on && this.paintedRooms.includes(r)) {
        // Bubbles rise through the painted vessels, and the panel's lamp stays lit.
        const spec = PAINTED_ROOMS.filter;
        for (const [vx, top, bed] of spec.vessels) for (let i = 0; i < 6; i++) {
          const by = bed - ((time * 30 + i * 17) % (bed - top));
          d.circle(r.tx0 * T + vx - 12 + ((i * 9) % 24), r.ty0 * T + by, 1.7).fill({ color: 0xf4fff0, alpha: 0.75 });
        }
        de.circle(r.tx0 * T + spec.gauge[0], r.ty0 * T + spec.gauge[1], 2.2).fill({ color: COL.lime, alpha: 0.65 + 0.25 * Math.sin(time * 3) });
      } else if (r.kind === 'filter' && on) {
        const hasVat = !!getPropArt().interior.filter_vat;
        for (const cx of [b.ox + 68, b.ox + b.ow - 68]) {
          if (!hasVat) d.roundRect(cx - 18, bot - 146, 40, 138, 6).fill({ color: 0x5a8a1e, alpha: 0.6 });
          for (let i = 0; i < 6; i++) {
            const bx = hasVat ? cx - 12 + ((i * 9) % 18) : cx - 10 + ((i * 11) % 20);
            const by = hasVat ? bot - 36 - ((time * 42 + i * 17) % 62) : bot - 48 - ((time * 50 + i * 21) % 80);
            d.circle(bx, by, 1.9).fill({ color: 0xe0ff90, alpha: 0.65 });
          }
        }
        d.circle(b.cx, bot - (hasVat ? 34 : 40), 5.5).fill({ color: COL.lime, alpha: 0.85 });
      } else if (r.kind === 'feeder' && this.paintedRooms.includes(r)) {
        // The painting's two sight windows: kelp fibre settles in the hopper's, mash churns in the vat's porthole.
        const lv = c.feederLevels(id);
        const spec = PAINTED_ROOMS.feeder;
        const churning = lv.run && on;
        const ox = r.tx0 * T, oy = r.ty0 * T;
        const [mx, my, mr] = spec.mash;
        const mh = 2 * mr * Math.max(0, Math.min(1, lv.mash));
        if (mh > 1) {
          const level = my + mr - mh;
          const pts: number[] = [];
          for (let a = 0; a <= 32; a++) {
            const t = Math.PI * a / 32;
            const yy = my + Math.sin(t) * mr;
            const xx = Math.cos(t) * mr;
            if (yy >= level) pts.push(ox + mx + xx, oy + yy);
          }
          if (pts.length >= 6) {
            d.poly(pts).fill({ color: 0x3b581e, alpha: 0.94 });
            const surface = Math.sqrt(Math.max(0, mr * mr - (level - my) * (level - my)));
            const wob = Math.sin(time * (churning ? 4.4 : 1.8)) * (churning ? 1.4 : 0.6);
            d.moveTo(ox + mx - surface, oy + level + wob).lineTo(ox + mx + surface, oy + level - wob).stroke({ color: 0xbfe268, width: 2, alpha: 0.88, cap: 'round' });
            for (let k = 0; k < 6; k++) {
              const frac = (k * 0.37 + time * (churning ? 0.32 : 0.09)) % 1;
              const by = my + mr - 3 - frac * Math.max(1, mh - 6);
              const bx = mx + Math.sin(k * 2.3 + time * 1.7) * mr * 0.55;
              if (Math.hypot(bx, by - my) < mr - 3) d.circle(ox + bx, oy + by, 1.3 + (k % 3) * 0.4).fill({ color: 0xcbe87a, alpha: 0.5 * (1 - frac * 0.4) });
            }
          }
        }
        const hop = spec.hopper;
        const fill = Math.max(0, Math.min(1, lv.hopper));
        if (fill > 0.01) {
          const hh = (hop.h - 4) * fill;
          const top = oy + hop.y + hop.h - 2 - hh;
          d.rect(ox + hop.x + 2, top, hop.w - 4, hh).fill({ color: 0x8a6424, alpha: 0.94 });
          d.rect(ox + hop.x + 2, top, hop.w - 4, hh * 0.45).fill({ color: 0xc2983e, alpha: 0.82 });
          for (let k = 0; k < 10; k++) {
            const flow = (k * 0.29 + (churning ? time * 0.26 : 0)) % 1;
            const py = top + 2 + flow * Math.max(1, hh - 4);
            d.ellipse(ox + hop.x + 6 + ((k * 13) % (hop.w - 12)), py, 2, 1.1).fill({ color: k % 2 ? 0xf0d686 : 0x6b4b18, alpha: 0.78 });
          }
          d.moveTo(ox + hop.x + 2, top + 0.5).lineTo(ox + hop.x + hop.w - 2, top + 0.5).stroke({ color: 0xf4dc8e, width: 1.6, alpha: 0.85 });
        }
        if (churning) d.circle(ox + 300, oy + 330, 3).fill({ color: COL.lime });
      } else if (r.kind === 'feeder') {
        const lv = c.feederLevels(id);
        const fCx = b.ox + 80 + (b.ow - 110) / 2;
        const intArt = getPropArt().interior;
        const hasMashArt = !!intArt.feeder_mash;
        const hasHopArt = !!intArt.feeder_hopper;
        const churning = lv.run && on;
        // ---- Lower Mash Mixing Vat: layered kelp-mash liquid, undulating wave surface, churning brass paddles & rising bubbles ----
        const mL = hasMashArt ? fCx - 37 : b.ox + 90;
        const mW = hasMashArt ? 74 : b.ow - 130;
        const mBot = hasMashArt ? bot - 42 : bot - 10;
        const mMaxH = hasMashArt ? 56 : 130;
        const mh = Math.max(0, mMaxH * Math.max(0, Math.min(1, lv.mash)));
        if (mh > 2) {
          const mTop = mBot - mh;
          // Deep shaded kelp-mash body with layered depth gradient bands.
          d.roundRect(mL, mTop + 2, mW, Math.max(1, mh - 2), 4).fill({ color: 0x3b581e, alpha: 0.92 });
          d.roundRect(mL + 2, mTop + 2, mW - 4, Math.max(1, mh * 0.58), 3).fill({ color: 0x5c8028, alpha: 0.72 });
          d.roundRect(mL + 3, mTop + 2, mW - 6, Math.max(1, mh * 0.24), 2).fill({ color: 0x7ea438, alpha: 0.6 });
          // Spinning central brass mixer shaft + churning paddle blades inside the mash.
          const spin = churning ? time * 3.8 : 0.6;
          const armW = Math.cos(spin) * (mW * 0.34);
          d.rect(fCx - 1.5, mTop + 1, 3, mh - 3).fill({ color: 0x8f743c, alpha: 0.85 });
          for (const py of [mBot - mh * 0.28, mBot - mh * 0.62]) {
            if (py > mTop + 4 && py < mBot - 4) {
              d.moveTo(fCx - armW, py).lineTo(fCx + armW, py).stroke({ color: 0xb89648, width: 3.2, alpha: 0.88, cap: 'round' });
              d.circle(fCx, py, 2.5).fill({ color: 0xd8b868, alpha: 0.9 });
            }
          }
          // Drifting kelp-pulp flecks & rising fermentation bubbles.
          for (let k = 0; k < 10; k++) {
            const frac = ((k * 0.37 + time * (churning ? 0.32 : 0.09)) % 1);
            const by = mBot - 3 - frac * (mh - 6);
            const bx = mL + 7 + ((k * 23 + Math.sin(time * 2.1 + k * 1.9) * 5) % (mW - 14));
            if (k % 2 === 0) {
              d.circle(bx, by, 1.4 + (k % 3) * 0.55).fill({ color: 0xcbe87a, alpha: 0.48 * (1 - frac * 0.4) });
            } else {
              d.ellipse(bx, by, 2.4, 1.1).fill({ color: 0x2d4316, alpha: 0.58 });
            }
          }
          // Live undulating frothy surface meniscus.
          const segs = 9;
          for (let s = 0; s <= segs; s++) {
            const sx = mL + 1 + (s / segs) * (mW - 2);
            const sy = mTop + Math.sin(time * (churning ? 4.4 : 1.8) + s * 0.85) * (churning ? 2.1 : 0.9);
            if (s === 0) d.moveTo(sx, sy);
            else d.lineTo(sx, sy);
          }
          d.stroke({ color: 0xbfe268, width: 2.6, alpha: 0.88, cap: 'round' });
        }
        // Subtle diagonal glass highlight streak over the mash sight window.
        if (hasMashArt) {
          d.moveTo(mL + 8, mBot - mMaxH + 5).lineTo(mL + 22, mBot - 8).stroke({ color: 0xeaf6e0, width: 2.2, alpha: 0.14, cap: 'round' });
        }
        // ---- Upper Feed Hopper: tapered layered golden kelp-fibre grain & animated settling pellets ----
        const f0 = b.floor(0);
        const fillFrac = Math.max(0, Math.min(1, lv.hopper));
        if (fillFrac > 0.01) {
          const yBot = hasHopArt ? f0 - 57 : f0 - 45;
          const hMax = hasHopArt ? 54 : 98;
          const yTop = yBot - hMax * fillFrac;
          const halfBot = hasHopArt ? 10 : (b.ow - 196) / 2;
          const halfTopMax = hasHopArt ? 21 : (b.ow - 122) / 2;
          const halfTop = halfBot + (halfTopMax - halfBot) * fillFrac;
          const lxBot = fCx - halfBot;
          const rxBot = fCx + halfBot;
          const lxTop = fCx - halfTop;
          const rxTop = fCx + halfTop;
          // Deep toasted-ochre base + warm golden-fibre upper layer.
          d.poly([lxTop, yTop, rxTop, yTop, rxBot, yBot, lxBot, yBot]).fill({ color: 0x8a6424, alpha: 0.94 });
          const midY = yTop + (yBot - yTop) * 0.58;
          const halfMid = halfBot + (halfTop - halfBot) * 0.42;
          d.poly([lxTop, yTop, rxTop, yTop, fCx + halfMid, midY, fCx - halfMid, midY]).fill({ color: 0xc2983e, alpha: 0.82 });
          // Individual kelp-fibre pellets & chaff strands settling downward when feeding.
          for (let k = 0; k < 14; k++) {
            const flow = ((k * 0.29 + (churning ? time * 0.26 : 0)) % 1);
            const py = yTop + 3 + flow * Math.max(1, yBot - yTop - 6);
            const rowHalf = halfBot + (halfTop - halfBot) * (1 - flow) - 3;
            if (rowHalf <= 2) continue;
            const px = fCx + Math.sin(k * 2.7 + 0.5) * rowHalf * 0.85;
            const col = k % 3 === 0 ? 0xf0d686 : k % 3 === 1 ? 0x6b4b18 : 0xdcb456;
            d.ellipse(px, py, 2.2, 1.2).fill({ color: col, alpha: 0.78 });
          }
          // Softly mounded sunlit fibre crest at the top of the fill.
          d.moveTo(lxTop + 1, yTop + 1)
            .quadraticCurveTo(fCx, yTop - 3.5 * fillFrac, rxTop - 1, yTop + 1)
            .stroke({ color: 0xf4dc8e, width: 2.6, alpha: 0.88, cap: 'round' });
        }
        if (hasHopArt) {
          d.moveTo(fCx - 12, f0 - 108).lineTo(fCx - 5, f0 - 64).stroke({ color: 0xfff8e2, width: 2, alpha: 0.14, cap: 'round' });
        }
        if (churning) d.circle(b.ox + b.ow - 50, bot - 170, 4).fill({ color: COL.lime });
      } else if (r.kind === 'press' && this.paintedRooms.includes(r)) {
        this.recipeDial(d, b.ox + RECIPE_X + 16, bot - 146, id, on);
        const spec = PAINTED_ROOMS.press;
        const live = this.liveParts.get(id);
        const stroke = on ? c.pressStroke(id) : 0;
        const run = stroke > 0;
        const x = r.tx0 * T, y = r.ty0 * T;
        const drop = stroke * spec.stroke;
        if (live?.ram) {
          live.ram.y = y + spec.parts.ram.y + drop;
          live.ram.tint = paintedTint(on);
          for (const rx of spec.rods) if (drop > 0.5) d.rect(x + rx - 7, y + spec.rodTop, 14, drop + 1).fill({ color: 0x434a48 }).stroke({ color: 0x141b1d, width: 1 });
        }
        const held = c.trayCount(id);
        live?.plates?.forEach((s, k) => {
          s.visible = k < held;
          s.tint = (on && RACK_TINT[pressRecipe(c.save.machines[id]).makes]) || paintedTint(on);
        });
        const [ax, ay] = spec.anvil;
        if (run && stroke > 0.76) {
          const k = (stroke - 0.76) / 0.24;
          for (const side of [-1, 1]) {
            for (let i = 0; i < 3; i++) {
              const q = (k + i * 0.22) % 1;
              d.circle(x + ax + side * (46 + q * 30), y + ay + 8 - q * 26 - i * 4, 3 + q * 7).fill({ color: 0xdfeae4, alpha: (1 - q) * 0.16 });
            }
          }
        }
        if (run && stroke > 0.94) de.ellipse(x + ax, y + ay, 26, 2).fill({ color: 0xffd080, alpha: 0.4 });
      } else if (r.kind === 'press') {
        this.recipeDial(d, b.ox + RECIPE_X + 16, bot - 146, id, on);
        const px = b.ox + 160;
        const stroke = on ? c.pressStroke(id) : 0;
        const run = stroke > 0;
        const intArt = getPropArt().interior;
        const hasPressArt = !!intArt.press_frame;
        const topY = b.oy + (hasPressArt ? 52 : 32);
        const ramY = topY + stroke * (bot - topY - (hasPressArt ? 68 : 78));
        const ramTex = intArt.press_ram;
        if (ramTex) {
          let rSpr = this.roomFixtures.children.find((ch): ch is Sprite => ch instanceof Sprite && ch.label === `press-ram-${id}`);
          if (!rSpr) {
            rSpr = new Sprite(ramTex);
            rSpr.label = `press-ram-${id}`;
            rSpr.anchor.set(0.5, 0.96);
            const sc = 94 / Math.max(1, ramTex.width);
            rSpr.scale.set(sc);
            this.roomFixtures.addChild(rSpr);
          }
          const beamY = bot - 122;
          const platenY = bot - 76 + stroke * 34;
          rSpr.position.set(px, platenY);
          // Hydraulic steel piston shaft connecting the overhead crossbeam down into the painted ram collar.
          const shaftTop = beamY;
          const shaftBot = platenY - rSpr.height * 0.72;
          if (shaftBot > shaftTop) {
            d.rect(px - 8, shaftTop, 16, shaftBot - shaftTop).fill({ color: 0x5c6868 }).stroke({ color: 0x141b1d, width: 1.4 });
            d.rect(px - 4.5, shaftTop, 3.5, shaftBot - shaftTop).fill({ color: 0xb8c4c0, alpha: 0.5 });
          }
        } else {
          const ramW = hasPressArt ? 84 : 120;
          const ramH = hasPressArt ? 24 : 40;
          d.rect(px - 8, topY, 16, Math.max(0, ramY - topY)).fill({ color: 0x5c6868 }).stroke({ color: 0x141b1d, width: 1.4 });
          d.roundRect(px - ramW / 2, ramY, ramW, ramH, 3).fill({ color: 0x2a3436 }).stroke({ color: 0x12191b, width: 1.8 });
          d.rect(px - ramW / 2 + 2, ramY + ramH - 5, ramW - 4, 4).fill({ color: 0xb69244 });
        }
        if (run && stroke > 0.76) {
          // Billowing hydraulic steam venting from both sides of the anvil as the press stamps down.
          const k = (stroke - 0.76) / 0.24;
          for (const side of [-1, 1]) {
            for (let i = 0; i < 3; i++) {
              const p = (k + i * 0.22) % 1;
              const sx = px + side * (36 + p * 34);
              const sy = bot - 38 - p * 26 - i * 4;
              d.circle(sx, sy, 4 + p * 8).fill({ color: 0xdfeae4, alpha: (1 - p) * 0.24 });
            }
          }
        }
        if (run && stroke > 0.94) de.circle(px, bot - 34, 10).fill({ color: 0xffd080, alpha: 0.72 });
      } else if (r.kind === 'lab' && on) {
        const busy = c.stationBusy(id);
        // Over the painting the rings show only while something is being decoded.
        const shelled = this.paintedRooms.includes(r);
        for (let i = 0; i < (shelled && !busy ? 0 : 5); i++) d.ellipse(b.cx, bot - 70 - i * 12, 50 - i * 8, 6).stroke({ color: COL.lime, width: 1.5, alpha: busy ? 0.5 : 0.2 });
        if (busy) {
          // Live sweeping brass instrument needle & warm decoding beacon on the lab bench.
          const scanY = bot - 66 - ((time * 24) % 48);
          d.moveTo(b.cx - 34, scanY).lineTo(b.cx + 34, scanY).stroke({ color: 0xe2f498, width: 1.4, alpha: 0.55 });
          const [bx, by] = shelled ? PAINTED_ROOMS.lab.beacon : [202, 142];
          de.circle(r.tx0 * T + bx, r.ty0 * T + by, 3.2).fill({ color: 0xffc860, alpha: 0.6 + 0.4 * Math.sin(time * 7) });
        }
        if (!shelled && !getPropArt().interior.lab_bench) {
          for (const x of [b.ox + 20, b.ox + b.ow - 80]) {
            d.rect(x, b.oy + 50, 60, 40).fill({ color: 0x5a8a1e, alpha: 0.5 });
            if (busy) d.rect(x + 4, b.oy + 54 + ((time * 30) % 32), 52, 3).fill({ color: COL.lime, alpha: 0.8 });
          }
        }
      } else if (r.kind === 'workshop') {
        const busy = on && c.stationBusy(id);
        const shelled = this.paintedRooms.includes(r);
        if (shelled || getPropArt().interior.workshop_bench) {
          // Cohesive live VFX on the painted workbench: warm acetylene torch flame & welding sparks while building.
          if (busy) {
            const tx = shelled ? r.tx0 * T + PAINTED_ROOMS.workshop.spark[0] : b.cx + 38;
            const ty = shelled ? r.ty0 * T + PAINTED_ROOMS.workshop.spark[1] : bot - 66;
            const flick = 0.72 + 0.28 * Math.sin(time * 27);
            de.circle(tx, ty, 5.5 * flick).fill({ color: 0xffd070, alpha: 0.75 });
            de.circle(tx, ty, 2.8 * flick).fill({ color: 0xfff8dc, alpha: 0.95 });
            for (let k = 0; k < 5; k++) {
              const sp = (time * 3.8 + k * 0.21) % 1;
              const ang = -2.3 + k * 0.38 + Math.sin(time * 11 + k) * 0.18;
              de.circle(tx + Math.cos(ang) * sp * 26, ty + Math.sin(ang) * sp * 18 + sp * sp * 18, 1.35).fill({ color: 0xffbe54, alpha: 1 - sp });
            }
          }
        } else {
          const a = busy ? Math.sin(time * 3) * 0.6 : 0.2;
          const ax = b.cx;
          const ay = b.oy + 30;
          const ex = ax + Math.sin(a) * 60;
          const ey = ay + Math.cos(a) * 60;
          const tx = ex + Math.sin(a * 1.6 + 1) * 46;
          const ty = ey + Math.cos(a * 1.6 + 1) * 46;
          d.moveTo(ax, ay).lineTo(ex, ey).stroke({ color: COL.chrome, width: 9, cap: 'round' });
          d.moveTo(ex, ey).lineTo(tx, ty).stroke({ color: COL.white, width: 7, cap: 'round' });
          d.circle(ex, ey, 7).fill({ color: COL.chromeDark });
          if (busy && Math.sin(time * 17) > 0.2) {
            de.circle(tx, ty + 4, 5).fill({ color: 0xfff0b0 });
            for (let k = 0; k < 4; k++) {
              const sp = ((time * 4.5 + k * 0.27) % 1);
              const ang = -0.7 + k * 0.48 + Math.sin(time * 9 + k) * 0.2;
              de.circle(tx + Math.cos(ang) * sp * 22, ty + 4 + Math.sin(ang) * sp * 16 + sp * sp * 14, 1.4).fill({ color: 0xffc662, alpha: 1 - sp });
            }
          }
        }
      } else if (r.kind === 'dome' && on) {
        // Gentle sunlit dust motes drifting across the Observation Deck windows.
        const f0 = b.floor(0);
        for (let k = 0; k < 12; k++) {
          const mx = b.ox + 26 + (((k * 47 + time * (5 + (k % 3) * 2)) % Math.max(40, b.ow - 52)));
          const my = b.oy + 34 + ((k * 31) % Math.max(30, f0 - b.oy - 54)) + Math.sin(time * 0.9 + k * 1.7) * 6;
          d.circle(mx, my, 1.1 + (k % 2) * 0.5).fill({ color: 0xfff0c8, alpha: 0.18 + 0.12 * Math.sin(time * 1.4 + k) });
        }
      } else if (r.kind === 'thermal' && this.paintedRooms.includes(r)) {
        // The painted viewport breathes a little over its own glow.
        const [cx, cy, cr] = PAINTED_ROOMS.thermal.core;
        const pulse = on ? 0.1 + 0.05 * Math.sin(time * 2.2) : 0.03;
        de.circle(r.tx0 * T + cx, r.ty0 * T + cy, cr + 8).fill({ color: 0xffa040, alpha: pulse });
      } else if (r.kind === 'recomp' && on) {
        if (this.paintedRooms.includes(r)) {
          const [cx, cy] = PAINTED_ROOMS.recomp.chamber;
          d.circle(r.tx0 * T + cx, r.ty0 * T + cy, 17).fill({ color: 0x8ac030, alpha: 0.26 + 0.08 * Math.sin(time * 2) });
        } else if (getPropArt().interior.recomp_chamber) {
          d.circle(b.ox + b.ow * 0.56 - 2, bot - 61, 14).fill({ color: 0x8ac030, alpha: 0.28 + 0.08 * Math.sin(time * 2) });
        } else {
          const cx = b.ox + b.ow * 0.62;
          d.circle(cx, (b.oy + bot) / 2, 28).fill({ color: 0x8ac030, alpha: 0.35 + 0.1 * Math.sin(time * 2) });
        }
      } else if (r.kind === 'crane') {
        const f0 = b.floor(0);
        const sway = Math.sin(time * 0.8) * 6;
        const hookTex = getPropArt().interior.crane_hook;
        if (hookTex) {
          const cableTop = b.oy + 94;
          const hookY = f0 - 6;
          d.moveTo(b.cx, cableTop).lineTo(b.cx + sway, hookY + 4).stroke({ color: 0x3b4246, width: 3 });
          d.moveTo(b.cx - 0.6, cableTop).lineTo(b.cx + sway - 0.6, hookY + 4).stroke({ color: 0x8d979c, width: 1 });
          const label = `crane-hook-${r.piece.id}`;
          let hsp = this.roomFixtures.children.find((ch): ch is Sprite => ch instanceof Sprite && ch.label === label);
          if (!hsp) {
            hsp = new Sprite(hookTex);
            hsp.label = label;
            hsp.anchor.set(0.5, 0);
            this.roomFixtures.addChild(hsp);
          } else if (hsp.texture !== hookTex) {
            hsp.texture = hookTex;
          }
          hsp.scale.set(46 / Math.max(1, hookTex.height));
          hsp.position.set(b.cx + sway, hookY);
          hsp.rotation = -sway * 0.014;
        } else {
          d.moveTo(b.cx, f0 - 28).lineTo(b.cx + sway, f0 + 20).stroke({ color: COL.chromeDark, width: 2 });
          d.poly([b.cx + sway - 8, f0 + 20, b.cx + sway + 8, f0 + 20, b.cx + sway, f0 + 34]).fill({ color: COL.chrome });
        }
        // Painted bins share the global salvage queue. Keep the drawn fallback.
        if (this.shells?.hasSalvage(id)) continue;
        const q = c.save.craneQueue;
        for (let k = 0; k < Math.min(3, q); k++) d.roundRect(b.cx - 90 + k * 64, bot - (this.paintedRooms.includes(r) ? 100 : 70), 52, 40, 6).fill({ color: [0x5a4a38, 0x6a5a48, 0x4a4038][k] });
      }
    }
    if (!sub3dShown && dockedSub3dCache) dockedSub3dCache.sprite.visible = false;
    if (!sub3dShown && dockedRiders) dockedRiders.view.visible = dockedRiders.emissive.visible = false;
  }

  private drawTank(r: Room, d: Graphics, de: Graphics, time: number, on: boolean): void {
    const t = this.tanks.find((q) => q.room === r)!;
    if (this.ctx.livingBases) {
      const b = this.box(r);
      const { consoleX, trayX } = habitatStations(b.ox, b.ow);
      de.circle(consoleX + 37, b.bottom - 54, 2.7).fill({ color: on ? 0x96e3c7 : 0xc08955, alpha: 0.91 });
      const count = this.ctx.trayCount(r.piece.id);
      if (count) {
        for (let i = 0; i < Math.min(count, 5); i++) {
          const x = trayX - 37 + i * 17;
          d.poly([x - 6, b.bottom - 35, x - 3, b.bottom - 47, x + 5, b.bottom - 51, x + 9, b.bottom - 40, x + 6, b.bottom - 35]).fill(0xb49871);
        }
      }
      de.circle(trayX + 58, b.bottom - 29, 3.2).fill({ color: count ? 0xffc770 : 0x695944, alpha: count ? 0.85 + 0.15 * Math.sin(time * 1.6) : 0.65 });
    }
    // Bubbles from the filter inlet, when powered.
    if (on && !this.ctx.livingBases) for (let i = 0; i < 8; i++) de.circle(t.x + t.w - 30 + Math.sin(time * 2 + i) * 4, t.y + t.h - 20 - ((time * 50 + i * 37) % (t.h - 30)), 2 + (i % 3)).fill({ color: 0xc8ffff, alpha: 0.35 });
    // Living tank juice: drifting kelp-mash feed drops & dreamy golden shimmer motes in thriving tanks.
    if (on) {
      const hasLife = this.ctx.save.creatures.some((cr) => cr.tank === r.piece.id);
      const td = tankDataFor(this.ctx.save, r.piece.id);
      if (hasLife && (td.mash ?? 0) > 0.1) {
        for (let k = 0; k < 5; k++) {
          const u = ((time * 0.14 + k * 0.23) % 1);
          const fx = t.x + t.w * 0.24 + ((k * 43) % Math.max(40, t.w * 0.52)) + Math.sin(time * 1.4 + k * 2.1) * 8;
          const fy = t.y + 14 + u * (t.h - 36);
          d.ellipse(fx, fy, 2.2, 1.3).fill({ color: 0xaad454, alpha: (1 - u) * 0.55 });
        }
      }
      if (hasLife && td.water > 0.7 && (td.decor?.length ?? 0) >= 2) {
        for (let k = 0; k < 7; k++) {
          const u = ((time * 0.11 + k * 0.17) % 1);
          const sx = t.x + 24 + ((k * 59) % Math.max(40, t.w - 48)) + Math.sin(time * 1.1 + k) * 10;
          const sy = t.y + t.h - 18 - u * (t.h - 36);
          de.circle(sx, sy, 1.4 + (k % 2) * 0.6).fill({ color: 0xffe89e, alpha: Math.sin(u * Math.PI) * 0.52 });
        }
      }
    }

  }
}
