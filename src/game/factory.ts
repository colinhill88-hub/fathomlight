import { BaseLayout, CELL, isDone, isStoreKind, isTankKind, PieceKind, PIECES, pieceRect, Placed } from './base';
import { fineOf, settleFine, spendFine } from './fine';
import { ks1Done } from './sub';
import { CARRY_SECONDS, HAUL_SECONDS, helperCount, pressBoost, WHEEL_COAST, WHEEL_WATTS } from './helpers';
import { MachineData, MATERIAL_ORDER, MATERIALS, MaterialId, SaveData, TankData } from './state';

/**
 * Factory groundwork (milestone 5): moving materials between base pieces at
 * real rates, and the first production line, the auto feeder. No drawing
 * here, just the rules. Every rate is one constant below, easy to tune.
 *
 * Different kinds of material move by different means:
 *  - Conveyors carry solid items (scrap, copper, quartz, kelp fibre), counted
 *    in items per minute.
 *  - Feed pipes carry fluids (feed mash now; filtered water and the like
 *    later), counted in litres per minute.
 *  - Corridors still join pieces for power and access (src/game/base.ts).
 *
 * A line runs from one piece's output port to another piece's input port.
 * It leaves the top of the first piece, runs across above them and drops
 * into the top of the second, so the player draws it with two taps.
 *
 * The first chain:
 *   storage pod --conveyor (kelp fibre)--> auto feeder --feed pipe (mash)--> creature tanks
 * The auto feeder presses kelp fibre into feed mash. Each creature tank keeps
 * a small trough of mash, and its creatures eat from it whenever they get
 * peckish, so they no longer need feeding by hand.
 *
 * Echo whorls (found out in the world) fit into a tank or a machine. One
 * doubles what it makes, two triple it, and what it uses goes up just as
 * much: a tank's creatures eat and foul the water faster, a feeder presses
 * more fibre. So a whorl only pays off when its inputs keep up.
 */

export type LineKind = 'belt' | 'pipe';

/** One tier of a line: its Kestrel stencil code, capacity and cost. */
export interface TierDef {
  /** Stencil code (CB-1, CB-2, FL-1, FL-2). Tiers use Kestrel codes, never "Mk". */
  code: string;
  /** Capacity, per minute. */
  rate: number;
  /** Materials per cell of length: one of `k` for every `per` cells (rounded up). */
  cost: { k: MaterialId; per: number }[];
}

export interface LineDef {
  kind: LineKind;
  name: string;
  /** What it carries, in a few words. */
  carries: string;
  unit: string;
  /** Tier 1 first. Higher tiers move more and cost hull plating (milestone 5 part 2). */
  tiers: TierDef[];
}

export const LINES: Record<LineKind, LineDef> = {
  belt: {
    kind: 'belt',
    name: 'Conveyor',
    carries: 'solid items',
    unit: 'items/min',
    tiers: [
      {
        code: 'CB-1',
        rate: 4,
        cost: [
          { k: 'scrap', per: 2 },
          { k: 'copper', per: 4 },
        ],
      },
      {
        code: 'CB-2',
        rate: 10,
        cost: [
          { k: 'scrap', per: 2 },
          { k: 'copper', per: 4 },
          { k: 'plate', per: 4 },
        ],
      },
    ],
  },
  pipe: {
    kind: 'pipe',
    name: 'Feed pipe',
    carries: 'feed mash and other fluids',
    unit: 'L/min',
    tiers: [
      {
        code: 'FL-1',
        rate: 10,
        cost: [
          { k: 'copper', per: 2 },
          { k: 'fibre', per: 4 },
        ],
      },
      {
        code: 'FL-2',
        rate: 25,
        cost: [
          { k: 'copper', per: 2 },
          { k: 'fibre', per: 4 },
          { k: 'plate', per: 4 },
        ],
      },
    ],
  },
};

/** A line's tier, 1-based (old saves have none: tier 1). */
export function tierOf(l: { kind: LineKind; tier?: number }): number {
  return Math.max(1, Math.min(LINES[l.kind].tiers.length, l.tier ?? 1));
}
export function tierDef(kind: LineKind, tier: number): TierDef {
  const t = LINES[kind].tiers;
  return t[Math.max(0, Math.min(t.length - 1, tier - 1))];
}
/** What a line can carry per minute. */
export function lineRate(l: { kind: LineKind; tier?: number }): number {
  return tierDef(l.kind, tierOf(l)).rate;
}
/** The stencil code of a line: CB-1, CB-2, FL-1, FL-2. */
export function lineCode(l: { kind: LineKind; tier?: number }): string {
  return tierDef(l.kind, tierOf(l)).code;
}

/** The longest line, in cells. */
export const MAX_LINE_CELLS = 30;

// ---- The auto feeder ----
/** Kelp fibre pressed per minute, before Echo whorls. */
export const FEEDER_RATE = 0.6;
/** Litres of feed mash from one kelp fibre. */
export const MASH_PER_FIBRE = 12;
/** Kelp fibre the hopper holds. */
export const HOPPER_CAP = 4;
/** Litres the feeder's mash tank holds. */
export const FEEDER_MASH_CAP = 24;
/** Litres a creature tank's feed trough holds. */
export const TROUGH_CAP = 12;
/** How much one litre of mash fills a creature's Fed need (1 = full). */
export const MASH_FED = 0.5;
/** Creatures top up from the trough once Fed drops below this. */
export const EAT_BELOW = 0.95;

// ---- The plate press (milestone 5 part 2) ----
/**
 * Hull plating made per minute, before Echo whorls: one stroke every 80 seconds.
 * Pacing (Nov 27, 2026): was 0.5 (every 2 minutes); plating was the route's biggest wait
 * (KS-1's 12 plating took 24 minutes on one press). See docs/pacing-audit.md.
 */
export const PRESS_RATE = 0.75;
/** What one plate takes. */
export const PLATE_RECIPE: Partial<Record<MaterialId, number>> = { scrap: 2, copper: 1 };
/** What the press's hoppers (the main input, then the second) and output rack hold. */
export const PRESS_MAIN_CAP = 6;
export const PRESS_SECOND_CAP = 3;
export const PRESS_PLATE_CAP = 4;

/**
 * P27a: one press, three recipes, each joining what two species make. Two of the main input and one of the second make
 * one part. Glass and weave are softer work than plate, so they press twice as fast. Glass opens with KS-1's windows, and weave with the Petrel works.
 */
export type PressMakes = 'plate' | NonNullable<MachineData['makes']>;
export interface PressRecipe {
  makes: PressMakes;
  main: MaterialId;
  second: MaterialId;
  /** Batches per minute, before Echo whorls. */
  rate: number;
}
export const PRESS_MAIN = 2;
export const PRESS_SECOND = 1;
export const PRESS_RECIPES: Record<PressMakes, PressRecipe> = {
  plate: { makes: 'plate', main: 'scrap', second: 'copper', rate: PRESS_RATE },
  glass: { makes: 'glass', main: 'quartz', second: 'brass', rate: PRESS_RATE * 2 },
  weave: { makes: 'weave', main: 'fibre', second: 'moss', rate: PRESS_RATE * 2 },
};
/**
 * P50: a press on a line that drew itself stops for more once this many of its parts are stored, so it never eats all
 * the brass or quartz unasked. As many as anything asks for at once. A line drawn by hand has no limit.
 */
export const PRESS_STOCK: Record<PressMakes, number> = { plate: 16, glass: 10, weave: 10 };
/** The same for what creatures and farms make: it stops at this many of one kind, and leaves some shelves free. */
export const RAW_STOCK = 24;
const SHELVES_FREE = 8;
export const plenty = (save: SaveData, k: MaterialId): boolean => !(k in PRESS_STOCK) && save.stored[k] >= RAW_STOCK;
function stocked(save: SaveData, id: number): boolean {
  const r = pressRecipe(save.machines[String(id)]);
  return save.stored[r.makes] >= PRESS_STOCK[r.makes];
}
export function pressRecipe(m: MachineData | undefined): PressRecipe {
  return PRESS_RECIPES[m?.makes ?? 'plate'] ?? PRESS_RECIPES.plate;
}
/** The recipes a press can be set to now. */
export function openRecipes(save: SaveData): PressRecipe[] {
  if (save.sanctum?.contact) return Object.values(PRESS_RECIPES);
  return ks1Done(save) > 0 ? [PRESS_RECIPES.plate, PRESS_RECIPES.glass] : [PRESS_RECIPES.plate];
}
/** "2 quartz + 1 brass" */
export function recipeText(r: PressRecipe): string {
  return `${PRESS_MAIN} ${r.main} + ${PRESS_SECOND} ${r.second}`;
}
/** What a machine holds, by material. */
export function heldIn(m: MachineData | undefined, k: MaterialId): number {
  return (m as Partial<Record<MaterialId, number>> | undefined)?.[k] ?? 0;
}
export function hold(m: MachineData, k: MaterialId, by: number): void {
  (m as Partial<Record<MaterialId, number>>)[k] = heldIn(m, k) + by;
}

/** Set what a press makes. What it holds goes back to storage, so nothing is lost. */
export function setPressRecipe(save: SaveData, id: number, makes: PressMakes): boolean {
  const m = machineData(save, id);
  const old = pressRecipe(m);
  if (old.makes === makes || !openRecipes(save).some((r) => r.makes === makes)) return false;
  for (const k of [old.main, old.second, old.makes]) {
    save.stored[k] += heldIn(m, k);
    hold(m, k, -heldIn(m, k));
  }
  m.press = 0;
  if (makes === 'plate') delete m.makes;
  else m.makes = makes;
  return true;
}

/** Will the next batch be all fine pieces? It makes two parts, once the rack has room for both. */
export function fineBatch(save: SaveData, m: MachineData): boolean {
  const r = pressRecipe(m);
  return heldIn(m, r.makes) + 2 <= PRESS_PLATE_CAP && fineOf(save, r.main) >= PRESS_MAIN && fineOf(save, r.second) >= PRESS_SECOND;
}

/** Room for the second input only for complete batches of the main one already in the hopper. */
function secondCapacity(m: MachineData): number {
  return Math.min(PRESS_SECOND_CAP, Math.floor(heldIn(m, pressRecipe(m).main) / PRESS_MAIN) * PRESS_SECOND);
}

/** Older saves can hold copper with no scrap to go with it. */
export function spareCopper(m: MachineData | undefined): number {
  return m && pressRecipe(m).second === 'copper' ? Math.max(0, (m.copper ?? 0) - secondCapacity(m)) : 0;
}

// ---- Creature tank output (milestone 5 part 2) ----
/** Items a tank's output tray holds. When it is full its creatures pause making. */
export const TRAY_CAP = 4;

export function trayCount(td: TankData | undefined): number {
  return td?.out ? MATERIAL_ORDER.reduce((a, k) => a + (td.out![k] ?? 0), 0) : 0;
}

// ---- Milestone 9: the Kelp farm ----
/** Seconds of growing per kelp fibre (before Echo whorls). */
export const FARM_SECONDS = 150;
/** Kelp fibre its tray holds; a full tray pauses it. */
export const FARM_TRAY = 4;
/** Seconds per plant cutting, and how many of each kind the base keeps ready. */
export const CUTTING_SECONDS = 200;
export const CUTTING_CAP = 3;
/**
 * After milestone 12: the farm can also grow bladder kelp for its resin (once
 * bladder kelp is scanned). Nothing else makes resin except the wild kelp in
 * the forest, and the breeding wing (Grand tanks, Hatcheries, sorting pods,
 * more farms) is built from it. Slower than fibre.
 */
export const RESIN_SECONDS = 240;
export type Crop = NonNullable<MachineData['grow']> | 'oxygen';
export type Bed = { crop: Crop; progress: number };
export function strain(c: Crop) {
  return c === 'oxygen' ? 2 : c === 'resin' || c === 'bladder' ? 1 : 0;
}
export const OXYGEN_SECONDS = 45;

// Keep the original plant and its fraction on the first visit, including unpowered farms.
export function bedsOf(m: MachineData): (Bed | null)[] {
  return m.beds ??= [{ crop: m.grow ?? 'fibre', progress: m.press }, null, null, null, null, null];
}

export function harvestBed(save: SaveData, m: MachineData, index: number): boolean {
  const beds = bedsOf(m);
  const bed = beds[index];
  if (!bed || bed.progress < 1) return false;
  const crop = bed.crop;
  if (crop === 'oxygen') {
    save.oxygenCulture = true;
    beds[index] = null;
  } else {
    if (crop === 'fibre' || crop === 'resin') {
      if ((m[crop] ?? 0) >= FARM_TRAY) return false;
      m[crop] = (m[crop] ?? 0) + 1;
    } else {
      if ((save.cuttings[crop] ?? 0) >= CUTTING_CAP) return false;
      save.cuttings[crop] = (save.cuttings[crop] ?? 0) + 1;
    }
    bed.progress = 0;
  }
  return true;
}

export function lampShare(count: number): number {
  return 0.1 + 0.9 / Math.max(1, count);
}

export function growBeds(save: SaveData, m: MachineData, seconds: number, belt: boolean, harvested?: (item: MaterialId) => void): void {
  const beds = bedsOf(m);
  // Regular crops share lamp output. A full rack tops out at 1.5x the original farm.
  let count = 0;
  for (const b of beds) if (b && b.crop !== 'oxygen' && b.progress < 1) count++;
  const share = seconds * lampShare(count);
  let lead: Bed | undefined;
  for (let i = 0; i < beds.length; i++) {
    const b = beds[i];
    if (!b) continue;
    const c = b.crop;
    const inc = c === 'oxygen' ? seconds / OXYGEN_SECONDS :
      share / (c === 'fibre' ? FARM_SECONDS : c === 'resin' ? RESIN_SECONDS : CUTTING_SECONDS);
    b.progress = Math.min(1, b.progress + inc);
    if (belt && b.progress >= 1 && (c === 'fibre' || c === 'resin') && harvestBed(save, m, i)) harvested?.(c);
    if (c !== 'oxygen' && (!lead || c === 'fibre' && lead.crop !== 'fibre' || c === lead.crop && b.progress > lead.progress)) lead = b;
  }
  // Summary for older readouts and the procedural fallback.
  m.grow = lead && lead.crop !== 'oxygen' ? lead.crop : undefined;
  m.press = lead?.progress ?? 0;
}

/** After milestone 12: mash the Hatcheries' shared trough holds, per Hatchery. */
export const NURSERY_TROUGH = 12;

// ---- Echo whorls ----
export const WHORLS_PER_PIECE = 2;

/** Output (and input) multiplier from the whorls fitted to a piece: ×1, ×2 or ×3. */
export function whorlMult(save: SaveData, pieceId: number): number {
  return 1 + Math.min(WHORLS_PER_PIECE, save.fitted[String(pieceId)] ?? 0);
}

/** Whorls found but not fitted to anything. */
export function whorlsFree(save: SaveData): number {
  const used = Object.values(save.fitted).reduce((a, b) => a + b, 0);
  return Math.max(0, save.whorls.length - used);
}

export function machineData(save: SaveData, id: number): MachineData {
  const k = String(id);
  if (!save.machines[k]) save.machines[k] = { fibre: 0, mash: 0, press: 0 };
  const m = save.machines[k];
  m.scrap ??= 0;
  m.copper ??= 0;
  m.plate ??= 0;
  return m;
}

/** Where a line leaves or enters a piece: a port anchored cleanly into its top hopper/rack/manifold. */
export function portPoint(p: Placed, kind: LineKind, dir: 'in' | 'out'): { x: number; y: number } {
  const r = pieceRect(p);
  const cx = r.x + r.w / 2;
  if (isTankKind(p.kind)) return { x: cx + (kind === 'pipe' ? 28 : -28), y: r.y + 15 };
  if (p.kind === 'press') {
    return dir === 'in'
      ? { x: cx - 72, y: r.y + 24 }
      : { x: cx + 76, y: r.y + 38 };
  }
  if (p.kind === 'feeder') {
    return kind === 'belt'
      ? { x: cx - 10, y: r.y + 24 }
      : { x: cx + 24, y: r.y + 16 };
  }
  return { x: cx + (kind === 'belt' ? -22 : 22), y: r.y + 18 };
}

/** Room between two lanes: a conveyor is 10 wide and a pipe 9, so runs never touch. */
export const LANE_GAP = 13;
/** How far above the higher port the first lane runs. */
const LANE_RISE = 30;

/**
 * The path of a line: up out of the first piece, across on its lane, and down into the second.
 * `lane` is 0, 1, 2... (laneOf), each LANE_GAP higher, so runs that share a stretch never overlap.
 */
export function lineRoute(a: Placed, b: Placed, kind: LineKind, lane = 0): { pts: [number, number][]; cells: number } {
  const p = portPoint(a, kind, 'out');
  const q = portPoint(b, kind, 'in');
  const y = Math.min(p.y, q.y) - LANE_RISE - lane * LANE_GAP;
  const pts: [number, number][] = [
    [p.x, p.y],
    [p.x, y],
    [q.x, y],
    [q.x, q.y],
  ];
  const len = Math.abs(y - p.y) + Math.abs(q.x - p.x) + Math.abs(y - q.y);
  return { pts, cells: Math.max(1, Math.ceil(len / CELL)) };
}

type LaneLine = { id: number; kind: LineKind; from: number; to: number };
type Rooms = Pick<BaseLayout, 'pieces'>;

/**
 * Lanes for every line in the base (Colin, Dec 2, 2026: runs on the same level overlapped). Lines take
 * lanes in the order they were built; each takes the lowest lane on which its horizontal run, and its
 * climbs, keep clear of every run already placed. `extra` is a line being drawn (not built yet).
 */
export function laneMap(save: SaveData, layout: Rooms, extra?: LaneLine): Map<number, number> {
  const byId = new Map(layout.pieces.map((p) => [p.id, p]));
  const placed: { y: number; x0: number; x1: number }[] = [];
  const out = new Map<number, number>();
  const all: LaneLine[] = [...save.lines].sort((a, b) => a.id - b.id);
  if (extra) all.push(extra);
  for (const l of all) {
    const a = byId.get(l.from);
    const b = byId.get(l.to);
    if (!a || !b) continue;
    const p = portPoint(a, l.kind, 'out');
    const q = portPoint(b, l.kind, 'in');
    const base = Math.min(p.y, q.y) - LANE_RISE;
    const x0 = Math.min(p.x, q.x) - 6;
    const x1 = Math.max(p.x, q.x) + 6;
    let k = 0;
    for (; k < 40; k++) {
      const y = base - k * LANE_GAP;
      // Two runs on (nearly) the same level that share a stretch would lie on top of each other.
      // (Lines crossing at right angles are fine: they read as one passing over the other.)
      const clash = placed.some((o) => Math.abs(o.y - y) < LANE_GAP - 0.5 && o.x0 < x1 && x0 < o.x1);
      if (!clash) break;
    }
    const y = base - k * LANE_GAP;
    placed.push({ y, x0, x1 });
    out.set(l.id, k);
  }
  return out;
}

/** A built line's lane. */
export function lineLane(save: SaveData, layout: BaseLayout, line: LaneLine): number {
  return laneMap(save, layout).get(line.id) ?? 0;
}

/** The lane a new line from `from` to `to` would take. */
export function newLineLane(save: SaveData, layout: Rooms, kind: LineKind, from: Placed, to: Placed): number {
  return laneMap(save, layout, { id: Number.MAX_SAFE_INTEGER, kind, from: from.id, to: to.id }).get(Number.MAX_SAFE_INTEGER) ?? 0;
}

export function lineCost(kind: LineKind, cells: number, tier = 1): Partial<Record<MaterialId, number>> {
  const out: Partial<Record<MaterialId, number>> = {};
  for (const c of tierDef(kind, tier).cost) out[c.k] = (out[c.k] ?? 0) + Math.ceil(cells / c.per);
  return out;
}

/** What upgrading a line to the next tier costs: the difference between the two. */
export function upgradeCost(kind: LineKind, cells: number, tier: number): Partial<Record<MaterialId, number>> {
  const a = lineCost(kind, cells, tier);
  const b = lineCost(kind, cells, tier + 1);
  const out: Partial<Record<MaterialId, number>> = {};
  for (const k of MATERIAL_ORDER) if ((b[k] ?? 0) > (a[k] ?? 0)) out[k] = (b[k] ?? 0) - (a[k] ?? 0);
  return out;
}

/** Solid materials a piece can send out on a conveyor (null: anything it holds). */
function sends(kind: PieceKind, m?: MachineData): MaterialId[] | null {
  if (kind === 'storage' || kind === 'sorter' || kind === 'tank' || kind === 'gtank') return null;
  if (kind === 'press') return [pressRecipe(m).makes];
  if (kind === 'farm') return ['fibre', 'resin'];
  return [];
}
/** Solid materials a piece takes in from a conveyor (null: anything). */
function takes(kind: PieceKind, m?: MachineData): MaterialId[] | null {
  if (kind === 'storage' || kind === 'sorter') return null;
  if (kind === 'feeder') return ['fibre'];
  if (kind === 'press') return [pressRecipe(m).main, pressRecipe(m).second];
  return [];
}

/** Does a conveyor into this kind of piece accept this material? (A press: only what its recipe uses.) */
export function accepts(kind: PieceKind, k: MaterialId, m?: MachineData): boolean {
  const t = takes(kind, m);
  return t === null || t.includes(k);
}

/** Why a tray with a line to storage is full: enough of it stored, no room, or more made than the line carries. */
export function trayFull(save: SaveData, out: Partial<Record<MaterialId, number>> | undefined, capacity: number): { enough: boolean; text: string } {
  const kinds = MATERIAL_ORDER.filter((k) => out?.[k]);
  const enough = kinds.length > 0 && kinds.every((k) => plenty(save, k));
  return { enough, text: enough ? `Enough ${kinds.map((k) => MATERIALS[k].name.toLowerCase()).join(' and ')} stored` : capacity - MATERIAL_ORDER.reduce((a, k) => a + save.stored[k], 0) <= SHELVES_FREE ? 'Tray full: storage has no room' : 'Tray full: its line can’t keep up' };
}

/** Materials waiting in a tank's tray that none of its conveyors can carry anywhere. */
export function stuckInTray(save: SaveData, layout: BaseLayout, tankId: number): MaterialId[] {
  const out = save.tankData[String(tankId)]?.out;
  if (!out) return [];
  const targets = save.lines.filter((l) => l.kind === 'belt' && l.from === tankId).map((l) => layout.pieces.find((p) => p.id === l.to));
  if (!targets.length) return [];
  return MATERIAL_ORDER.filter((k) => out[k] && !targets.some((t) => t && accepts(t.kind, k, save.machines[t.id])));
}

const PORT_NAME = (kind: LineKind, dir: 'in' | 'out') => (kind === 'belt' ? (dir === 'in' ? 'beltIn' : 'beltOut') : dir === 'in' ? 'pipeIn' : 'pipeOut');

/** Can a line of this kind run from one piece to another? Null if yes, else why not. */
export function linkProblem(save: SaveData, layout: Rooms, kind: LineKind, from: Placed, to: Placed): string | null {
  const nameA = PIECES[from.kind].name.toLowerCase();
  const nameB = PIECES[to.kind].name.toLowerCase();
  const line = LINES[kind].name.toLowerCase();
  const outLimit = PIECES[from.kind].ports?.[PORT_NAME(kind, 'out')] ?? 0;
  const inLimit = PIECES[to.kind].ports?.[PORT_NAME(kind, 'in')] ?? 0;
  if (from.id === to.id) return 'Pick another piece';
  if (!outLimit) return `A ${nameA} has nothing to send down a ${line}`;
  if (!inLimit) return `A ${nameB} can't take a ${line} in`;
  if (isStoreKind(from.kind) && isStoreKind(to.kind)) return 'Storage pods already share everything they hold';
  if (kind === 'belt') {
    const s = sends(from.kind, save.machines[from.id]);
    const t = takes(to.kind, save.machines[to.id]);
    if (s && t && !s.some((k) => t.includes(k)))
      return `A ${nameA} sends ${s.map((k) => MATERIALS[k].name.toLowerCase()).join(', ')}; a ${nameB} has no use for it`;
  }
  if (save.lines.some((l) => l.kind === kind && l.from === from.id && l.to === to.id)) return 'These two are already linked';
  const outs = save.lines.filter((l) => l.kind === kind && l.from === from.id).length;
  const ins = save.lines.filter((l) => l.kind === kind && l.to === to.id).length;
  if (outs >= outLimit) return `That ${nameA} already has ${outs === 1 ? 'a' : outs} ${line}${outs === 1 ? '' : 's'} out`;
  if (ins >= inLimit) return `That ${nameB} already has ${ins === 1 ? 'a' : ins} ${line}${ins === 1 ? '' : 's'} in`;
  const { cells } = lineRoute(from, to, kind, newLineLane(save, layout, kind, from, to));
  if (cells > MAX_LINE_CELLS) return `Too far: ${cells} cells (a line can be up to ${MAX_LINE_CELLS})`;
  return null;
}

/** Live numbers for one line, for the build-mode readouts. Not saved. */
export interface LineFlow {
  /** Part-way towards the next item (belts). */
  acc: number;
  /** Amount moved this tick. */
  moved: number;
  /** Smoothed rate, per minute. */
  rate: number;
  /** 0..1 phase of the items or pulses drawn moving along it. */
  phase: number;
  /** The material last carried (belts), for the readouts and the bundles drawn on it. */
  item: MaterialId | null;
  /** Smoothed share of its capacity it is being asked for (1 = flat out or more). */
  busy: number;
}

/** What a machine is doing right now, for the readouts. */
export type MachineState = 'running' | 'no-power' | 'frame' | 'no-input' | 'full' | 'no-belt' | 'no-out' | 'stocked';
/** Kept for older call sites. */
export type FeederState = MachineState;

/** Materials a Sorting pod can route: what the feeder and the open press recipes take. */
export function sortInputs(save: SaveData): MaterialId[] {
  return save.sanctum?.contact ? ['fibre', 'scrap', 'copper', 'quartz', 'brass', 'moss'] : ['fibre', 'scrap', 'copper'];
}

export function sortRule(save: SaveData, k: MaterialId) {
  const rule = save.sorting?.[k];
  return {
    reserve: Number.isSafeInteger(rule?.reserve) ? Math.min(99, Math.max(0, rule!.reserve)) : 0,
    to: Number.isSafeInteger(rule?.to) ? rule!.to : null,
    overflow: rule?.overflow !== false,
  };
}

export type FactoryCue = 'dispatch' | 'arrival' | 'pump' | 'mash' | 'plate';

export class Factory {
  harvested?: (item: MaterialId) => void;
  delivered?: (kind: 'feed' | 'plate') => void;
  cue?: (kind: FactoryCue, piece: Placed, item?: MaterialId) => void;
  readonly flows = new Map<number, LineFlow>();
  /** What each auto feeder or plate press is doing. */
  readonly feederState = new Map<number, MachineState>();
  readonly pressState = new Map<number, MachineState>();
  /** Smoothed fibre pressed per minute, per feeder. */
  readonly pressRate = new Map<number, number>();
  /** A short press-stroke animation timer per plate press (seconds since the last plate). */
  readonly stroke = new Map<number, number>();

  /** The spider ticks' clock, and the last thing one carried (n counts up, for the art). */
  private carryT = 0;
  private haulT = 0;
  /** Seconds each spider that is out carrying still has to go. */
  private errands: number[] = [];
  /** The spiders' wheel: is one of them free to run in it, and how long it still turns. */
  readonly wheel = { on: false, spin: 0 };
  fetched: { from: number; item: MaterialId; n: number } = { from: 0, item: 'scrap', n: 0 };

  flow(id: number): LineFlow {
    let f = this.flows.get(id);
    if (!f) {
      f = { acc: 0, moved: 0, rate: 0, phase: 1, item: null, busy: 0 };
      this.flows.set(id, f);
    }
    return f;
  }

  /**
   * Run the base's machines and lines forward by dt seconds of play.
   * room() says how many more items fit in the base's storage.
   */
  tick(
    save: SaveData,
    layout: BaseLayout,
    dt: number,
    room: (k?: MaterialId) => number = () => 0,
    produce?: (ship: (tankId: number, material: MaterialId) => boolean) => void,
  ): void {
    if (dt <= 0) return;
    settleFine(save);
    const byId = new Map(layout.pieces.map((p) => [p.id, p]));
    // Lines and fitted whorls whose pieces are gone go too (removing a piece
    // refunds its lines in build mode; this is a safety net).
    save.lines = save.lines.filter((l) => byId.has(l.from) && byId.has(l.to));
    for (const k of Object.keys(save.fitted)) if (!byId.has(Number(k)) || !save.fitted[k]) delete save.fitted[k];
    for (const k of Object.keys(save.machines)) if (!byId.has(Number(k))) delete save.machines[k];
    for (const l of save.lines) this.flow(l.id).moved = 0;
    const on = (p: Placed) => isDone(p) && layout.powered.has(p.id);
    // Milestone 12: a network short of power runs its machines and lines slower.
    const pw = (p: Placed) => layout.powerRate(p.id);

    // ---- Conveyors: each carries what its source has and its target wants ----
    const has = (p: Placed, k: MaterialId): boolean => {
      if (isStoreKind(p.kind)) return save.stored[k] > 0;
      if (isTankKind(p.kind)) return (save.tankData[String(p.id)]?.out?.[k] ?? 0) > 0;
      if (p.kind === 'press') {
        const m = machineData(save, p.id);
        if (k === pressRecipe(m).makes) return heldIn(m, k) > 0;
        // Older saves can have unmatched copper. Send it back on the output belt.
        return k === 'copper' && spareCopper(m) > 0;
      }
      if (p.kind === 'farm') return k === 'fibre' ? machineData(save, p.id).fibre > 0 : k === 'resin' && (machineData(save, p.id).resin ?? 0) > 0;
      return false;
    };
    /** How full the target is of k (0..1), or null if it has no room or no use for it. */
    const want = (p: Placed, k: MaterialId): number | null => {
      if (isStoreKind(p.kind)) return room(k) > 0 ? 0 : null;
      if (p.kind === 'feeder') return k === 'fibre' && machineData(save, p.id).fibre < HOPPER_CAP ? machineData(save, p.id).fibre / HOPPER_CAP : null;
      if (p.kind === 'press') {
        const m = machineData(save, p.id);
        const r = pressRecipe(m);
        const n = heldIn(m, k);
        if (k === r.main) return n < PRESS_MAIN_CAP ? n / PRESS_MAIN_CAP : null;
        if (k === r.second) return n < secondCapacity(m) ? n / PRESS_SECOND_CAP : null;
      }
      return null;
    };
    // Shared stock needs a single policy across all storage outlets.
    const sorting = save.sorting && layout.pieces.some(p => p.kind === 'sorter' && isDone(p));
    const dispatch = (dst: Placed, k: MaterialId) => {
      if (!sorting || !save.sorting?.[k]) return true;
      const rule = save.sorting[k]!;
      if (save.stored[k] <= (Number.isSafeInteger(rule.reserve) ? Math.min(99, rule.reserve) : 0)) return false;
      if (!Number.isSafeInteger(rule.to) || rule.to === dst.id) return true;
      if (rule.overflow === false) return false;
      const preferred = byId.get(rule.to!);
      if (!preferred || !on(preferred) || want(preferred, k) === null) return true;
      return !save.lines.some(line => {
        if (line.kind !== 'belt' || line.to !== preferred.id) return false;
        const source = byId.get(line.from)!;
        return isStoreKind(source.kind) && on(source);
      });
    };
    // A sorter catches overflow. Leave materials for a direct machine belt
    // while its powered hopper has space, even if that belt is still charging.
    // P50: a line that drew itself to storage is overflow too.
    const canRoute = (src: Placed, dst: Placed, k: MaterialId, auto = false) =>
      isStoreKind(src.kind) ? !(auto && dst.kind === 'press' && stocked(save, dst.id)) && dispatch(dst, k) : auto && src.kind !== 'press' && isStoreKind(dst.kind) && (plenty(save, k) || room(k) <= SHELVES_FREE) ? false : (dst.kind !== 'sorter' && !auto) || !save.lines.some(line => {
        if (line.kind !== 'belt' || line.from !== src.id) return false;
        const target = byId.get(line.to)!;
        return !isStoreKind(target.kind) && on(target) && want(target, k) !== null;
      });
    const take = (p: Placed, k: MaterialId) => {
      if (isStoreKind(p.kind)) save.stored[k]--;
      else if (isTankKind(p.kind)) {
        const o = save.tankData[String(p.id)]!.out!;
        o[k] = (o[k] ?? 0) - 1;
        if (!o[k]) delete o[k];
      } else if (p.kind === 'press') {
        hold(machineData(save, p.id), k, -1);
      } else if (p.kind === 'farm') {
        const m = machineData(save, p.id);
        if (k === 'resin') m.resin = (m.resin ?? 0) - 1;
        else m.fibre--;
      }
    };
    const give = (p: Placed, k: MaterialId) => {
      if (isStoreKind(p.kind)) save.stored[k]++;
      else if (p.kind === 'feeder') machineData(save, p.id).fibre++;
      else if (p.kind === 'press') hold(machineData(save, p.id), k, 1);
    };
    for (const l of save.lines) {
      if (l.kind !== 'belt') continue;
      const fl = this.flow(l.id);
      const src = byId.get(l.from)!;
      const dst = byId.get(l.to)!;
      let pick: MaterialId | null = null;
      const powered = on(src) && on(dst);
      if (powered && !(isStoreKind(src.kind) && isStoreKind(dst.kind))) {
        let best = Infinity;
        for (const k of MATERIAL_ORDER) {
          if (!has(src, k) || !canRoute(src, dst, k, l.auto)) continue;
          const w = want(dst, k);
          if (w !== null && w < best) {
            best = w;
            pick = k;
          }
        }
      }
      fl.busy += ((pick ? 1 : 0) - fl.busy) * Math.min(1, dt / 20);
      const capacity = powered ? (lineRate(l) / 60) * dt * Math.min(pw(src), pw(dst)) : 0;
      if (!pick) {
        // A belt with a blocked tray can use its next slot for freshly made output.
        const spare = produce && isTankKind(src.kind) && trayCount(save.tankData[src.id]) >= TRAY_CAP ? capacity : 0;
        fl.acc = Math.min(fl.acc + spare, 1);
        continue;
      }
      fl.acc += capacity;
      while (fl.acc >= 1 && pick) {
        fl.acc -= 1;
        take(src, pick);
        give(dst, pick);
        if (pick === 'plate' && src.kind === 'press' && isStoreKind(dst.kind)) this.delivered?.('plate');
        fl.moved += 1;
        fl.item = pick;
        // Pick again for the next item this tick (rare: only on long ticks).
        const k: MaterialId = pick;
        pick = has(src, k) && canRoute(src, dst, k, l.auto) && want(dst, k) !== null ? k : null;
      }
    }

    // ---- Won-over spider ticks: fetch what waits in trays and racks, fullest first ----
    const spiders = helperCount(save, 'spider');
    this.carryT = spiders ? this.carryT + dt * spiders : 0;
    this.errands = this.errands.map((t) => t - dt).filter((t) => t > 0);
    while (this.carryT >= CARRY_SECONDS) {
      let best: { p: Placed; k: MaterialId; n: number } | null = null;
      for (const p of layout.pieces) {
        if (!isDone(p) || !(isTankKind(p.kind) || p.kind === 'press' || p.kind === 'farm')) continue;
        for (const k of MATERIAL_ORDER) {
          if (!has(p, k) || room(k) <= 0) continue;
          const n = isTankKind(p.kind) ? trayCount(save.tankData[p.id]) : p.kind === 'press' ? heldIn(save.machines[p.id], k) : k === 'resin' ? (save.machines[p.id]?.resin ?? 0) : (save.machines[p.id]?.fibre ?? 0);
          if (!best || n > best.n) best = { p, k, n };
        }
      }
      if (!best) {
        this.carryT = CARRY_SECONDS - 0.001;
        break;
      }
      this.carryT -= CARRY_SECONDS;
      take(best.p, best.k);
      save.stored[best.k]++;
      // A second over, so that a spider with one errand after another never counts as free in between.
      this.errands.push(CARRY_SECONDS + 1);
      this.fetched = { from: best.p.id, item: best.k, n: this.fetched.n + 1 };
    }

    // ---- With nothing to carry, one runs in the wheel ----
    if (spiders || this.wheel.spin > 0) {
      const tank = layout.pieces.find((p) => p.kind === 'gtank' && layout.netFor(p.id));
      this.wheel.on = !!tank && spiders > this.errands.length;
      this.wheel.spin = this.wheel.on ? WHEEL_COAST : Math.max(0, this.wheel.spin - dt);
      layout.setWheel(tank && this.wheel.spin > 0 ? tank.id : null, WHEEL_WATTS);
    }

    // ---- The Hull Keeper drags a slab home. With no room for it, it waits at the door. ----
    this.haulT = helperCount(save, 'keeper') ? Math.min(HAUL_SECONDS, this.haulT + dt) : 0;
    if (this.haulT >= HAUL_SECONDS && room('plate') > 0) {
      this.haulT = 0;
      save.stored.plate++;
    }

    // ---- Milestone 9: Kelp farms grow fibre into their tray, or plant cuttings ----
    for (const f of layout.pieces) {
      if (f.kind !== 'farm' || !on(f)) continue;
      const m = machineData(save, f.id);
      growBeds(save, m, whorlMult(save, f.id) * dt * pw(f),
        save.lines.some(l => l.kind === 'belt' && l.from === f.id), this.harvested);
    }

    // ---- Auto feeders: press fibre into mash, pump it down feed pipes ----
    for (const f of layout.pieces) {
      if (f.kind !== 'feeder') continue;
      const m = machineData(save, f.id);
      const mult = whorlMult(save, f.id);
      const belts = save.lines.some((l) => l.kind === 'belt' && l.to === f.id);
      let state: MachineState = 'running';
      let pressed = 0;
      if (!isDone(f)) state = 'frame';
      else if (!on(f)) state = 'no-power';
      else if (m.fibre < 1) state = belts ? 'no-input' : 'no-belt';
      else if (m.mash > FEEDER_MASH_CAP - MASH_PER_FIBRE) state = 'full';
      else {
        m.press += ((FEEDER_RATE * mult) / 60) * dt * pw(f);
        if (m.press >= 1) {
          m.press -= 1;
          m.fibre--;
          m.mash += MASH_PER_FIBRE;
          pressed = 1;
          this.cue?.('mash', f);
        }
      }
      this.feederState.set(f.id, state);
      const pr = this.pressRate.get(f.id) ?? 0;
      this.pressRate.set(f.id, pr + ((pressed / dt) * 60 - pr) * Math.min(1, dt / 40));
      // Pump mash down the feed pipes, sharing it between them.
      const pipes = save.lines.filter((l) => l.kind === 'pipe' && l.from === f.id);
      for (let i = 0; i < pipes.length; i++) {
        const l = pipes[i];
        const fl = this.flow(l.id);
        const t = byId.get(l.to)!;
        // After milestone 12: a feed pipe into a Hatchery fills the young's shared trough.
        if (t.kind === 'hatch' && on(f) && isDone(t)) {
          const capN = NURSERY_TROUGH * layout.pieces.filter((q) => q.kind === 'hatch' && isDone(q)).length;
          const share = m.mash / (pipes.length - i);
          const cap = (lineRate(l) / 60) * dt * pw(f);
          const room = capN - (save.nurseryMash ?? 0);
          const give = Math.max(0, Math.min(cap, room, share));
          fl.busy += ((room > cap * 1.01 && share > cap * 1.01 ? 1 : 0) - fl.busy) * Math.min(1, dt / 20);
          save.nurseryMash = (save.nurseryMash ?? 0) + give;
          m.mash -= give;
          fl.moved += give;
          continue;
        }
        if (!on(f) || !isTankKind(t.kind) || !isDone(t)) {
          fl.busy += (0 - fl.busy) * Math.min(1, dt / 20);
          continue;
        }
        const td = (save.tankData[String(t.id)] ??= { water: 1, plant: null });
        const share = m.mash / (pipes.length - i);
        const cap = (lineRate(l) / 60) * dt * pw(f);
        const room = TROUGH_CAP - (td.mash ?? 0);
        const give = Math.max(0, Math.min(cap, room, share));
        // Busy = the trough wanted at least the pipe's full flow and the feeder had it.
        fl.busy += ((room > cap * 1.01 && share > cap * 1.01 ? 1 : 0) - fl.busy) * Math.min(1, dt / 20);
        if (give <= 0) continue;
        td.mash = (td.mash ?? 0) + give;
        m.mash -= give;
        fl.moved += give;
      }
    }

    // ---- Presses: 2 of one material + 1 of another -> 1 part, or 2 from an all-fine batch ----
    for (const p of layout.pieces) {
      if (p.kind !== 'press') continue;
      const m = machineData(save, p.id);
      const mult = whorlMult(save, p.id);
      const feeds = save.lines.filter((l) => l.kind === 'belt' && l.to === p.id);
      const beltOut = save.lines.some((l) => l.kind === 'belt' && l.from === p.id);
      const r = pressRecipe(m);
      const enough = heldIn(m, r.main) >= PRESS_MAIN && heldIn(m, r.second) >= PRESS_SECOND;
      let state: MachineState = 'running';
      if (!isDone(p)) state = 'frame';
      else if (!on(p)) state = 'no-power';
      else if (heldIn(m, r.makes) >= PRESS_PLATE_CAP) state = beltOut ? 'full' : 'no-out';
      else if (!enough) state = !feeds.length ? 'no-belt' : feeds.every((l) => l.auto) && stocked(save, p.id) ? 'stocked' : 'no-input';
      else {
        m.press += ((r.rate * mult * pressBoost(save)) / 60) * dt * pw(p);
        if (m.press >= 1) {
          m.press -= 1;
          const fine = fineBatch(save, m);
          if (fine) {
            spendFine(save, r.main, PRESS_MAIN);
            spendFine(save, r.second, PRESS_SECOND);
            this.harvested?.(r.makes);
          }
          hold(m, r.main, -PRESS_MAIN);
          hold(m, r.second, -PRESS_SECOND);
          hold(m, r.makes, fine ? 2 : 1);
          this.stroke.set(p.id, 0);
          this.cue?.('plate', p, r.makes);
        }
      }
      this.pressState.set(p.id, state);
      this.stroke.set(p.id, (this.stroke.get(p.id) ?? 99) + dt);
    }

    // Use the same belt budget and destination checks as tray deliveries.
    produce?.((tankId, material) => {
      for (const line of save.lines) {
        if (line.kind !== 'belt' || line.from !== tankId) continue;
        const src = byId.get(line.from)!;
        const dst = byId.get(line.to)!;
        const flow = this.flow(line.id);
        if (flow.acc < 1 || !on(src) || !on(dst) || !canRoute(src, dst, material, line.auto) || want(dst, material) === null) continue;
        flow.acc--;
        give(dst, material);
        flow.moved++;
        flow.item = material;
        flow.busy += (1 - flow.busy) * Math.min(1, dt / 20);
        return true;
      }
      return false;
    });

    for (const l of save.lines) {
      const fl = this.flow(l.id);
      // Visual receipts only. Inventory already moved, including direct tray bypass.
      const before = fl.phase;
      if (l.kind === 'belt') {
        fl.phase = fl.moved ? 0 : Math.min(1, before + dt / (tierOf(l) > 1 ? 1.6 : 2.4));
        if (fl.moved) this.cue?.('dispatch', byId.get(l.from)!, fl.item!);
        else if (before < 1 && fl.phase === 1) this.cue?.('arrival', byId.get(l.to)!, fl.item!);
      } else if (fl.moved > 0) {
        fl.phase = (before + dt * (tierOf(l) > 1 ? 1.2 : 0.7)) % 1;
        if (before === 1) {
          if (isTankKind(byId.get(l.to)!.kind)) this.delivered?.('feed');
          this.cue?.('pump', byId.get(l.from)!);
        }
      } else fl.phase = 1;
      fl.rate += ((fl.moved / dt) * 60 - fl.rate) * Math.min(1, dt / 30);
      if (fl.rate < 0.005) fl.rate = 0;
    }
    for (const id of [...this.flows.keys()]) if (!save.lines.some((l) => l.id === id)) this.flows.delete(id);
  }
}

/** Plain-language status of an auto feeder. */
export function feederStatus(state: MachineState | undefined): string {
  switch (state) {
    case 'frame':
      return 'Waiting for the drone';
    case 'no-power':
      return 'No power';
    case 'no-belt':
      return 'Not linked to storage';
    case 'no-input':
      return 'Waiting for kelp fibre';
    case 'full':
      return 'Full';
    default:
      return 'Working';
  }
}

/** Plain-language status of a plate press. */
export function pressStatus(state: MachineState | undefined, save?: SaveData, id?: number): string {
  if (state === 'no-input' && save && id !== undefined) {
    const m = save.machines[id];
    const r = pressRecipe(m);
    const item = heldIn(m, r.main) < PRESS_MAIN ? r.main : r.second;
    const reserve = save.sorting?.[item]?.reserve ?? 0;
    const fromStorage = reserve > 0 && save.pieces.some(p => p.kind === 'sorter' && isDone(p))
      && save.lines.some(l => l.kind === 'belt' && l.to === id && save.pieces.some(p => p.id === l.from && isStoreKind(p.kind)));
    if (fromStorage && save.stored[item] > 0 && save.stored[item] <= reserve)
      return 'All stored ' + item + ' is reserved. Lower it in Sorting pod, Routes.';
    return item === r.main ? `Waiting for ${PRESS_MAIN} ${r.main} before taking ${r.second}` : `Waiting for ${PRESS_SECOND} ${r.second}`;
  }
  const m = id === undefined ? undefined : save?.machines[id];
  const r = pressRecipe(m);
  switch (state) {
    case 'frame':
      return 'Waiting for the drone';
    case 'no-power':
      return 'No power';
    case 'no-belt':
      return 'Not linked to storage';
    case 'no-input':
      return `Waiting for ${r.main} and ${r.second}`;
    case 'no-out':
      return 'Full: take it inside, or put storage near';
    case 'stocked':
      return `Enough for now: ${save?.stored[r.makes] ?? PRESS_STOCK[r.makes]} stored`;
    case 'full':
      return 'Full: storage has no room';
    default:
      return `Pressing ${MATERIALS[r.makes].name.toLowerCase()}${save && m && fineBatch(save, m) ? ' from fine materials: 2 from this batch' : ''}`;
  }
}

/** Litres of mash a creature eats per minute (at ×1). */
export function mashPerCreature(hungerRate: number): number {
  return (hungerRate * 60) / MASH_FED;
}
