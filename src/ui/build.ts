import {
  BaseLayout,
  POWER_DRAW,
  POWER_MAKE,
  TURBINE_LIMIT,
  canAfford,
  available,
  CELL,
  cellAt,
  GRID_BASE,
  SITE,
  GRID_COLS,
  GRID_ROWS,
  GRID_X0,
  isDone,
  isStoreKind,
  isTankKind,
  buyPiece,
  missingFor,
  pieceCost,
  costKg,
  RECON_NOTE,
  releasePiece,
  PIECE_ORDER,
  RETIRED_PIECES,
  PIECES,
  PieceKind,
  pieceCode,
  pieceRect,
  Placed,
  shapeOf,
} from '../game/base';
import { isKey } from '../controls/bindings';
import { MATERIAL_ORDER, MATERIALS, MaterialId, SaveData } from '../game/state';
import { GEAR, RESEARCH } from '../game/gear';
import {
  Factory, accepts, SORT_INPUTS, sortRule,
  FEEDER_MASH_CAP,
  bedsOf, FARM_TRAY,
  FEEDER_RATE,
  feederStatus,
  HOPPER_CAP,
  lineCode,
  lineCost,
  lineRate,
  lineRoute,
  lineLane,
  newLineLane,
  portPoint,
  LineKind,
  LINES,
  linkProblem,
  machineData,
  MASH_PER_FIBRE,
  mashPerCreature,
  PRESS_COPPER_CAP,
  PRESS_PLATE_CAP,
  PRESS_RATE,
  PRESS_SCRAP_CAP,
  pressStatus,
  stuckInTray,
  tierDef,
  tierOf,
  TRAY_CAP,
  trayCount,
  TROUGH_CAP,
  upgradeCost,
  whorlMult,
  whorlsFree,
  WHORLS_PER_PIECE,
} from '../game/factory';
import { creaturesIn, HUNGER_RATE, makeRate, payCost, SPECIES, tankNumber } from '../game/creatures';
import { MATERIAL_ICONS } from './hud';
import { WHORL_ICON } from '../world/whorl';

/**
 * Build mode (milestone 3): lay out the base at the Kestrel site.
 *
 * Touch: tap Build (hammer, top right) near the site. Pick a piece on the
 * bottom bar; it appears at the nearest spot where it fits. Drag anywhere to
 * slide it (it snaps cell by cell), or tap where you want it. Tap the tick
 * to build. With no piece picked, tap a built piece to select it and remove
 * it (all materials come back).
 * Keyboard: B opens and closes, 1-6 pick a piece, arrows or WASD move it,
 * R rotates, Enter or Space builds, Esc lets go of the piece, Tab selects
 * built pieces, Delete or X removes the selected one.
 * Mouse: the piece follows the pointer; click to build, right-click to let go.
 * Gamepad: View/Back opens and closes, LB/RB pick, d-pad moves, A builds,
 * Y rotates, B lets go or closes, X removes.
 */

/** The build bar's categories: structure is what joins a base together, modules is what it does. */
type BarTab = 'all' | 'modules' | 'structure';
const BAR_TABS: [BarTab, string][] = [
  ['all', 'All'],
  ['modules', 'Modules'],
  ['structure', 'Structure'],
];
const STRUCTURE: PieceKind[] = ['corridor', 'shaft', 'junction', 'bracket'];
/** Every card: a retired piece's stays hidden unless this save decoded it. */
const CARDS: PieceKind[] = [...PIECE_ORDER, ...RETIRED_PIECES];
const TAB_OF = Object.fromEntries(CARDS.map((k) => [k, STRUCTURE.includes(k) ? 'structure' : 'modules'])) as Record<PieceKind, BarTab>;

/** Small side-view icons for the palette, drawn as SVG. */
const PIECE_ICONS: Record<PieceKind, string> = {
  works:
    '<svg viewBox="0 0 40 32"><rect x="0" y="14" width="4" height="7" fill="#5b6467"/><rect x="36" y="14" width="4" height="7" fill="#5b6467"/><rect x="3" y="9" width="34" height="20" rx="4" fill="#2c3236"/><rect x="3" y="13" width="34" height="2" fill="#c9a24a"/><rect x="3" y="24" width="34" height="2" fill="#c9a24a"/><circle cx="12" cy="20" r="3.4" fill="#ffcf80"/><circle cx="28" cy="20" r="3.4" fill="#ffcf80"/><path d="M20 2l4 7h-8z" fill="#a4b0b7"/><rect x="18.6" y="8" width="2.8" height="12" fill="#a4b0b7"/><path d="M15 21l5-3 5 3-5 3z" fill="#c9a24a"/></svg>',
  thermal:
    '<svg viewBox="0 0 40 32"><rect x="12" y="1" width="16" height="30" rx="3" fill="#2c3236"/><rect x="9" y="6" width="3" height="5" fill="#a4b0b7"/><rect x="28" y="6" width="3" height="5" fill="#a4b0b7"/><rect x="9" y="21" width="3" height="5" fill="#a4b0b7"/><rect x="28" y="21" width="3" height="5" fill="#a4b0b7"/><circle cx="20" cy="16" r="7" fill="#a4b0b7"/><circle cx="20" cy="16" r="5" fill="#ff7a2a"/><circle cx="20" cy="16" r="2.2" fill="#ffe0a0"/><rect x="15" y="4" width="10" height="2" fill="#c6f03a"/><rect x="15" y="26" width="10" height="2" fill="#c6f03a"/></svg>',
  lantern:
    '<svg viewBox="0 0 40 32"><rect x="1" y="13" width="38" height="6" fill="#2c3236"/><rect x="17" y="1" width="6" height="30" fill="#2c3236"/><circle cx="20" cy="16" r="11" fill="none" stroke="#b8c0d8" stroke-width="4"/><circle cx="20" cy="16" r="6" fill="#a27cff" opacity=".7"/><circle cx="20" cy="16" r="3" fill="#5ff0ff"/><circle cx="20" cy="16" r="1.4" fill="#f4fbff"/></svg>',
  signal:
    '<svg viewBox="0 0 40 32"><rect x="0" y="23" width="4" height="6" fill="#5b6467"/><rect x="36" y="23" width="4" height="6" fill="#5b6467"/><rect x="3" y="18" width="34" height="13" rx="3" fill="#5b6467"/><rect x="8" y="22" width="24" height="5" rx="1" fill="#ffd98a"/><rect x="19" y="8" width="2.5" height="10" fill="#a4b0b7"/><path d="M8 5q12 10 24 0" stroke="#a8822e" stroke-width="3" fill="none"/><circle cx="20" cy="3" r="2" fill="#ffe0a0"/></svg>',
  shaft:
    '<svg viewBox="0 0 40 32"><rect x="13" y="1" width="14" height="30" rx="3" fill="#2c3236"/><rect x="11" y="1" width="18" height="3" fill="#a4b0b7"/><rect x="11" y="28" width="18" height="3" fill="#a4b0b7"/><rect x="13" y="11" width="14" height="1.5" fill="#a4b0b7"/><rect x="13" y="20" width="14" height="1.5" fill="#a4b0b7"/><circle cx="20" cy="8" r="2.4" fill="#c6f03a"/><circle cx="20" cy="16" r="2.4" fill="#c6f03a"/><circle cx="20" cy="24" r="2.4" fill="#c6f03a"/></svg>',
  junction:
    '<svg viewBox="0 0 40 32"><rect x="1" y="12" width="38" height="8" fill="#2c3236"/><rect x="16" y="1" width="8" height="30" fill="#2c3236"/><rect x="11" y="7" width="18" height="18" rx="4" fill="#4a545a"/><circle cx="20" cy="16" r="5" fill="#a4b0b7"/><circle cx="20" cy="16" r="3" fill="#6f8a1e"/><rect x="0" y="10" width="2.5" height="12" fill="#a4b0b7"/><rect x="37.5" y="10" width="2.5" height="12" fill="#a4b0b7"/></svg>',
  bracket:
    '<svg viewBox="0 0 40 32"><rect x="1" y="2" width="7" height="28" rx="1" fill="#6a6f6c"/><circle cx="4.5" cy="8" r="1.6" fill="#a4b0b7"/><circle cx="4.5" cy="24" r="1.6" fill="#a4b0b7"/><rect x="8" y="12" width="30" height="8" fill="#2c3236"/><rect x="21" y="1" width="8" height="30" fill="#2c3236"/><path d="M8 26l12-6v6zM8 6l12 6V6z" fill="#4a545a"/><rect x="37" y="10" width="2.5" height="12" fill="#a4b0b7"/></svg>',
  hatch:
    '<svg viewBox="0 0 40 32"><rect x="0" y="13" width="4" height="7" fill="#5b6467"/><rect x="36" y="13" width="4" height="7" fill="#5b6467"/><rect x="3" y="5" width="34" height="23" rx="9" fill="#5b6467"/><rect x="7" y="11" width="26" height="11" rx="4" fill="#262d30"/><ellipse cx="12" cy="16" rx="3" ry="3.4" fill="#ffd890"/><ellipse cx="20" cy="16" rx="3" ry="3.4" fill="#ffd890"/><ellipse cx="28" cy="16" rx="3" ry="3.4" fill="#ffd890"/><circle cx="12" cy="17" r="1.4" fill="#f2f6c8"/><circle cx="20" cy="17" r="1.4" fill="#f2f6c8"/><circle cx="28" cy="17" r="1.4" fill="#f2f6c8"/><rect x="5" y="24" width="30" height="1.5" fill="#c9a13a"/></svg>',
  farm:
    '<svg viewBox="0 0 40 32"><rect x="0" y="13" width="4" height="7" fill="#5b6467"/><rect x="36" y="13" width="4" height="7" fill="#5b6467"/><rect x="3" y="4" width="34" height="25" rx="3" fill="#24292c"/><rect x="6" y="8" width="28" height="15" fill="#163a30"/><rect x="6" y="6" width="28" height="2" fill="#c6f03a"/><path d="M10 23c2-5-2-9 1-14M16 23c2-6-2-8 1-12M22 23c2-5-2-9 1-14M28 23c2-6-2-8 1-12" stroke="#7a8a3a" stroke-width="2" fill="none"/><rect x="6" y="22" width="28" height="3" fill="#5a4a32"/></svg>',
  revive:
    '<svg viewBox="0 0 40 32"><rect x="0" y="16" width="4" height="7" fill="#5b6467"/><rect x="36" y="16" width="4" height="7" fill="#5b6467"/><path d="M8 14q12-14 24 0z" fill="#86b3ae" opacity=".4"/><path d="M8 14q12-14 24 0" stroke="#a4b0b7" stroke-width="1.5" fill="none"/><rect x="3" y="13" width="34" height="15" rx="5" fill="#5b6467"/><rect x="8" y="17" width="24" height="7" rx="3.5" fill="#a8822e"/><rect x="10" y="19" width="20" height="3" rx="1.5" fill="#fff0c0"/></svg>',
  recomp:
    '<svg viewBox="0 0 40 32"><rect x="2" y="8" width="36" height="20" rx="10" fill="#7a6a4a"/><rect x="6" y="8" width="3" height="20" fill="#a8822e"/><rect x="31" y="8" width="3" height="20" fill="#a8822e"/><circle cx="20" cy="18" r="6" fill="#0f2a33"/><circle cx="20" cy="18" r="6" fill="none" stroke="#e8c870" stroke-width="1.6"/><rect x="14" y="3" width="12" height="5" rx="1" fill="#5b6467"/></svg>',
  crane:
    '<svg viewBox="0 0 40 32"><rect x="6" y="24" width="28" height="7" rx="1" fill="#5b6467"/><rect x="12" y="6" width="5" height="18" fill="#a8822e"/><path d="M14 6l22 4v2L14 9z" fill="#a8822e"/><path d="M33 12v8" stroke="#3b4448" stroke-width="1.2"/><path d="M30 20h6l-3 4z" fill="#8a9496"/><rect x="18" y="18" width="12" height="6" rx="1" fill="#6a4a38"/></svg>',
  gtank:
    '<svg viewBox="0 0 40 32"><rect x="2" y="3" width="36" height="26" fill="#1f4a4c"/><rect x="2" y="3" width="36" height="10" fill="#3d7470" opacity=".6"/><path d="M2 25q9-2 18 0t18 0v4H2z" fill="#b7a47a"/><path d="M8 20c3-3 7-3 9 0-2 3-6 3-9 0zm9 0l3-2v4z" fill="#d27a86"/><path d="M24 15c2-2 5-2 7 0-2 2-5 2-7 0z" fill="#c88a5a"/><rect x="19" y="3" width="2" height="24" fill="#5b6467"/><rect x="0" y="1" width="40" height="3.5" rx="1" fill="#a8402e"/><rect x="0" y="27" width="40" height="3.5" rx="1" fill="#a8402e"/><rect x="0" y="4.5" width="40" height="1.5" fill="#c88a2a"/></svg>',
  sorter:
    '<svg viewBox="0 0 40 32"><rect x="7" y="4" width="26" height="25" rx="4" fill="#5b6467"/><rect x="7" y="8" width="26" height="2" fill="#c88a2a"/><rect x="7" y="25" width="26" height="2" fill="#c88a2a"/><rect x="10" y="12" width="4" height="5" fill="#2c3a3f"/><rect x="15" y="12" width="4" height="5" fill="#2c3a3f"/><rect x="20" y="12" width="4" height="5" fill="#2c3a3f"/><rect x="25" y="12" width="4" height="5" fill="#2c3a3f"/><rect x="12" y="18" width="4" height="5" fill="#2c3a3f"/><rect x="17" y="18" width="4" height="5" fill="#2c3a3f"/><rect x="22" y="18" width="4" height="5" fill="#2c3a3f"/><rect x="1" y="14" width="6" height="5" fill="#5b6467"/><rect x="33" y="14" width="6" height="5" fill="#5b6467"/></svg>',
  lab: '<svg viewBox="0 0 40 32"><rect x="1" y="15" width="6" height="6" fill="#5b6467"/><rect x="33" y="15" width="6" height="6" fill="#5b6467"/><rect x="6" y="4" width="28" height="24" rx="8" fill="#5b6467"/><circle cx="20" cy="16" r="8.5" fill="#a88a4a"/><circle cx="20" cy="16" r="7" fill="#14242a"/><rect x="21" y="12" width="5" height="4" fill="#d8f0a0"/><rect x="14" y="16" width="2" height="4" fill="#9aa84a"/><rect x="17" y="16" width="2" height="4" fill="#d8a060"/><rect x="6" y="24" width="28" height="2.5" fill="#b8923f"/><rect x="27" y="0" width="1.6" height="5" fill="#3b4448"/></svg>',
  workshop: '<svg viewBox="0 0 40 32"><rect x="0" y="14" width="4" height="6" fill="#5b6467"/><rect x="36" y="14" width="4" height="6" fill="#5b6467"/><rect x="3" y="5" width="34" height="23" rx="5" fill="#5b6467"/><rect x="3" y="5" width="34" height="4" rx="2" fill="#b8923f"/><rect x="12" y="12" width="16" height="14" fill="#182226"/><rect x="12" y="11" width="16" height="2.5" fill="#3b4448"/><path d="M20 13l3 6-4 4" stroke="#8a9496" stroke-width="1.6" fill="none"/><circle cx="19" cy="23" r="1.4" fill="#fff0c0"/><rect x="5" y="12" width="5" height="1.2" fill="#3b4448"/><rect x="5" y="15" width="5" height="1.2" fill="#3b4448"/><rect x="5" y="18" width="5" height="1.2" fill="#3b4448"/></svg>',
  dome:
    '<svg viewBox="0 0 40 32"><path d="M6 20a14 15 0 0 1 28 0z" fill="#86b3ae" opacity=".55"/><path d="M6 20a14 15 0 0 1 28 0" fill="none" stroke="#3b4448" stroke-width="2"/><path d="M20 5v15M13 7c-1 4-1 9 0 13M27 7c1 4 1 9 0 13" stroke="#3b4448" stroke-width="1.3" fill="none"/><rect x="3" y="19" width="34" height="9" rx="2" fill="#5b6467"/><rect x="3" y="22" width="34" height="2.5" fill="#b8923f"/><circle cx="10" cy="26" r="1.4" fill="#ffd9a0"/><circle cx="20" cy="26" r="1.4" fill="#ffd9a0"/><circle cx="30" cy="26" r="1.4" fill="#ffd9a0"/></svg>',
  bedroom:
    '<svg viewBox="0 0 40 32"><rect x="2" y="4" width="36" height="24" rx="5" fill="#465256" stroke="#b8923f" stroke-width="1.6"/><rect x="6" y="7" width="28" height="8" rx="3" fill="#234f56"/><rect x="6" y="18" width="14" height="6" rx="1.5" fill="#8c6a3c"/><rect x="6" y="17" width="5" height="2.5" rx="1" fill="#e8e2d0"/><rect x="23" y="17" width="11" height="1.8" fill="#c9a24a"/><rect x="23" y="21" width="11" height="1.8" fill="#c9a24a"/><circle cx="26" cy="15.5" r="1.4" fill="#ffd98a"/><circle cx="31" cy="15.5" r="1.4" fill="#9ef0b8"/></svg>',
  corridor:
    '<svg viewBox="0 0 40 32"><rect x="2" y="10" width="36" height="13" fill="#5b6467"/><rect x="2" y="15" width="36" height="2.5" fill="#b8923f"/><rect x="9" y="9" width="3" height="15" fill="#3b4448"/><rect x="19" y="9" width="3" height="15" fill="#3b4448"/><rect x="29" y="9" width="3" height="15" fill="#3b4448"/><rect x="0" y="7" width="3" height="19" rx="1" fill="#3b4448"/><rect x="37" y="7" width="3" height="19" rx="1" fill="#3b4448"/></svg>',
  turbine:
    '<svg viewBox="0 0 40 32"><circle cx="20" cy="10" r="9" fill="none" stroke="#3b4448" stroke-width="2.4"/><path d="M20 10l1-7 1 7zM20 10l6 4-7-2zM20 10l-6 4 6-5z" fill="#b8923f"/><circle cx="20" cy="10" r="2" fill="#8a9496"/><rect x="18.5" y="18" width="3" height="5" fill="#5b6467"/><rect x="10" y="22" width="20" height="9" rx="2" fill="#b8923f"/></svg>',
  storage:
    '<svg viewBox="0 0 40 32"><rect x="12" y="3" width="16" height="26" rx="6" fill="#5b6467"/><rect x="12" y="8" width="16" height="2.5" fill="#b8923f"/><circle cx="18" cy="18" r="3" fill="none" stroke="#a8402e" stroke-width="1.4"/><rect x="23" y="13" width="2.5" height="9" fill="#c9a24a"/><rect x="4" y="13" width="8" height="7" fill="#5b6467"/><rect x="28" y="13" width="8" height="7" fill="#5b6467"/></svg>',
  tank:
    '<svg viewBox="0 0 40 32"><rect x="3" y="8" width="34" height="18" fill="#1f4a4c"/><rect x="3" y="8" width="34" height="7" fill="#3d7470" opacity=".6"/><path d="M3 23q8-2 17 0t17 0v3H3z" fill="#b7a47a"/><path d="M14 17c3-3 7-3 9 0-2 3-6 3-9 0zm9 0l3-2v4z" fill="#d27a86"/><rect x="1" y="5" width="38" height="4" rx="1" fill="#a8402e"/><rect x="1" y="25" width="38" height="4" rx="1" fill="#a8402e"/></svg>',
  feeder:
    '<svg viewBox="0 0 40 32"><path d="M8 1h18l-4 9h-10z" fill="#5b6467"/><path d="M12 3h10l-2 5h-6z" fill="#b8923f"/><rect x="9" y="10" width="20" height="9" rx="2" fill="#b8923f"/><circle cx="15" cy="14.5" r="3.4" fill="#8a9496"/><rect x="9" y="19" width="20" height="12" rx="2" fill="#5b6467"/><rect x="13" y="21" width="4" height="8" fill="#9aa84a"/><rect x="29" y="2" width="3" height="22" fill="#8a6a3a"/><rect x="2" y="23" width="7" height="6" fill="#5b6467"/></svg>',
  press:
    '<svg viewBox="0 0 40 32"><rect x="1" y="14" width="4" height="6" fill="#5b6467"/><rect x="35" y="14" width="4" height="6" fill="#5b6467"/><path d="M3 3h11l-2 9H5z" fill="#5b6467"/><rect x="5" y="5" width="3" height="6" fill="#7a685a"/><rect x="9" y="5" width="3" height="6" fill="#5f9a72"/><rect x="13" y="7" width="3" height="18" fill="#3b4448"/><rect x="25" y="7" width="3" height="18" fill="#3b4448"/><rect x="11" y="3" width="19" height="6" rx="1" fill="#b8923f"/><rect x="19" y="9" width="3" height="5" fill="#aab4b5"/><rect x="15" y="14" width="11" height="4" fill="#3b4448"/><rect x="16" y="20" width="9" height="2" fill="#8e9a9c"/><rect x="29" y="16" width="8" height="2" fill="#8e9a9c"/><rect x="29" y="19" width="8" height="2" fill="#8e9a9c"/><rect x="2" y="24" width="36" height="6" rx="1" fill="#3b4448"/><rect x="3" y="26" width="34" height="1.5" fill="#b8923f"/></svg>',
  dock:
    '<svg viewBox="0 0 40 32"><rect x="3" y="15" width="3" height="16" fill="#3b4448"/><rect x="34" y="15" width="3" height="16" fill="#3b4448"/><rect x="2" y="3" width="36" height="13" rx="5" fill="#5b6467"/><rect x="3" y="7" width="34" height="2" fill="#b8923f"/><rect x="14" y="9" width="12" height="7" fill="#0f2a33"/><circle cx="7" cy="11" r="2" fill="#ffd9a0"/><circle cx="33" cy="11" r="2" fill="#ffd9a0"/><path d="M12 22h17q3 0 3 3t-3 3H12q-3 0-3-3t3-3z" fill="#b8923f"/><path d="M15 22a5 5 0 0 1 10 0z" fill="#86b3ae"/><rect x="9" y="25" width="23" height="1.5" fill="#a8402e"/></svg>',
  filter:
    '<svg viewBox="0 0 40 32"><rect x="2" y="12" width="7" height="8" fill="#5b6467"/><rect x="31" y="12" width="7" height="8" fill="#5b6467"/><rect x="17" y="1" width="6" height="6" fill="#5b6467"/><rect x="9" y="6" width="22" height="22" rx="4" fill="#5b6467"/><rect x="9" y="8" width="22" height="2.5" fill="#b8923f"/><circle cx="18" cy="19" r="6" fill="#262d30"/><path d="M18 19l1-5 1 5zM18 19l5 2-5 0zM18 19l-4 3 3-4z" fill="#aab4b5"/><circle cx="27" cy="15" r="2" fill="#a88a4a"/></svg>',
};

export interface BuildDeps {
  save: SaveData;
  layout: BaseLayout;
  /** Screen (CSS px) to world units, using the current camera. */
  toWorld(sx: number, sy: number): { x: number; y: number };
  /** Called after the base changed (a piece placed or removed). */
  changed(fresh: number[]): void;
  toast(text: string, kind?: 'item' | 'scan' | 'big' | 'warn'): void;
  refreshInventory(): void;
  /** Storage capacity of the base. */
  capacity(): number;
  /** Is the build drone repaired? Nothing can be built without it. */
  droneReady(): boolean;
  /** Seconds until KD-1 is back from a delivery run, or null if it is here. Building waits for it. */
  droneAway(): number | null;
  /** The frame the drone is welding right now, if any. */
  welding(): Placed | null;
  /** Milestone 5: the machines and lines, for readouts. */
  factory: Factory;
  /** The conveyor or pipe drawn near a world point, if any. */
  lineAt(x: number, y: number, reach: number): number | null;
  /** The drawn path of a line. */
  lineRoute(id: number): [number, number][] | null;
  /** Called after lines or fitted whorls changed. */
  linesChanged(): void;
  saveRoutes(): void;
  /** Open the whole-base rates overview (milestone 5 part 2). */
  showRates(): void;
}

/** The build camera: where it looks (world centre) and how much height it shows. */
export interface BuildCam {
  x: number;
  y: number;
  h: number;
}

/** Said whenever the build drone is still missing. */
export const NO_DRONE =
  'Needs the build drone. Repair the small drone near the survey sled wreck, on the slope just east of it in the sand channel past the coral garden. It is labelled Build drone KD-1.';

interface Ghost {
  kind: PieceKind;
  rot: number;
  gx: number;
  gy: number;
}

/** How far above a piece's port its marker floats (world units), at marker scale 1. */
const MARK_LIFT = 30;
/** A port marker's radius at marker scale 1 (world units). */
const MARK_R = 12;

/** A port marker: where it is drawn (x, y) and the port it stands over (px, py). */
export interface PortMarker {
  piece: Placed;
  kind: LineKind;
  x: number;
  y: number;
  px: number;
  py: number;
  out: boolean;
  in: boolean;
}

export class BuildMode {
  active = false;
  ghost: Ghost | null = null;
  selected: Placed | null = null;
  /** A selected conveyor or pipe (milestone 5). */
  selectedLine: number | null = null;
  /**
   * Drawing a conveyor or pipe. The anchor end is the piece it was started
   * from (either end, milestone 5 part 2); the other end is the piece tapped
   * next. `tier` is the line tier being drawn (CB-1 / CB-2, FL-1 / FL-2).
   */
  link: { kind: LineKind; from: number | null; to: number | null; anchor: 'from' | 'to'; tier: number } | null = null;
  /** The tier last drawn, per kind, so the next line starts on it. */
  private lastTier: Record<LineKind, number> = { belt: 1, pipe: 1 };
  /** Where the build camera looks. main.ts follows it while building. */
  cam: BuildCam = { x: 0, y: 0, h: 860 };
  /** Can the build button be used right now (the diver is at the site)? */
  available = false;

  private btn = document.getElementById('build-btn') as HTMLButtonElement;
  private bar = document.getElementById('build-bar')!;
  private info = document.getElementById('build-info')!;
  private titleEl = document.getElementById('build-title')!;
  private placeBtn = document.getElementById('build-place') as HTMLButtonElement;
  private rotateBtn = document.getElementById('build-rotate') as HTMLButtonElement;
  private cancelBtn = document.getElementById('build-cancel') as HTMLButtonElement;
  private removeBtn = document.getElementById('build-remove') as HTMLButtonElement;
  private fitBtn = document.getElementById('build-fit') as HTMLButtonElement;
  private beltBtn = document.getElementById('build-belt') as HTMLButtonElement;
  private pipeBtn = document.getElementById('build-pipe') as HTMLButtonElement;
  private beltInBtn = document.getElementById('build-belt-in') as HTMLButtonElement;
  private pipeInBtn = document.getElementById('build-pipe-in') as HTMLButtonElement;
  private tierBtn = document.getElementById('build-tier') as HTMLButtonElement;
  private sortBtn = document.getElementById('build-sort')!;
  private upgradeBtn = document.getElementById('build-upgrade') as HTMLButtonElement;
  private ratesBtn = document.getElementById('build-rates') as HTMLButtonElement;
  private whorlAddBtn = document.getElementById('build-whorl-add') as HTMLButtonElement;
  private whorlTakeBtn = document.getElementById('build-whorl-take') as HTMLButtonElement;
  private cards = new Map<PieceKind, HTMLButtonElement>();
  /** The build bar's category tabs, and the row of cards that scrolls beside them. */
  private tabBtns = new Map<BarTab, HTMLButtonElement>();
  private cardRow = document.createElement('div');
  private arrowPrev!: HTMLButtonElement;
  private arrowNext!: HTMLButtonElement;
  /** Show the row's arrow buttons only where there are more cards to scroll to. */
  private updateArrows(): void {
    const r = this.cardRow;
    const max = r.scrollWidth - r.clientWidth;
    // The row rests a padding's width in at either end (scroll snapping), so allow for it.
    this.arrowPrev.classList.toggle('show', max > 20 && r.scrollLeft > 20);
    this.arrowNext.classList.toggle('show', max > 20 && r.scrollLeft < max - 20);
  }
  private tab: BarTab = 'all';
  private removeArmed = 0;
  private reason: string | null = null;
  /** Touch points on the screen, for pinch and pan. */
  private touches = new Map<number, { x: number; y: number }>();
  private pinch: { d0: number; h0: number; wx: number; wy: number } | null = null;
  private pan: { id: number; sx: number; sy: number; cx: number; cy: number } | null = null;

  // Dragging the ghost with a finger (relative, so the finger never hides it).
  private drag: { id: number; sx: number; sy: number; wx: number; wy: number; t: number; moved: boolean; mouse: boolean } | null = null;
  /** After milestone 12: a line being dragged out of a port marker, and where the pointer is (world). */
  private portDrag: { id: number; moved: boolean; sx: number; sy: number } | null = null;
  dragPoint: { x: number; y: number } | null = null;
  /** Where the pointer dragging a line is on screen (CSS px), for panning at the screen's edges. */
  private dragScreen: { x: number; y: number } | null = null;
  /** Why the piece under a dragged line can't take it (shown in the info box). */
  private hoverWhy: string | null = null;
  /** Unsnapped centre of the ghost while dragging. */
  private float = { x: 0, y: 0 };
  private padPrev: boolean[] = [];
  private padRepeat = 0;

  constructor(
    private readonly host: HTMLElement,
    private readonly deps: BuildDeps,
  ) {
    // Tap, then tap: the bar lists the pieces a line can go to; tapping one chooses it.
    this.info.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('[data-link-target]')) e.stopPropagation();
    });
    this.info.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-link-target]');
      if (b) this.chooseTarget(Number(b.dataset.linkTarget));
    });
    // Category tabs (All / Modules / Structure) stand beside a row of cards that scrolls sideways.
    const tabs = document.createElement('div');
    tabs.className = 'bar-tabs';
    tabs.setAttribute('role', 'tablist');
    for (const [id, label] of BAR_TABS) {
      const t = document.createElement('button');
      t.type = 'button';
      t.className = 'bar-tab';
      t.textContent = label;
      t.setAttribute('role', 'tab');
      t.addEventListener('pointerdown', (e) => e.stopPropagation());
      t.addEventListener('click', () => this.setTab(id));
      tabs.appendChild(t);
      this.tabBtns.set(id, t);
    }
    this.cardRow.className = 'bar-cards';
    // On a PC (after the terrain pass: Colin couldn't reach the cards off the right edge),
    // the row scrolls with the mouse wheel, by dragging it, and with arrow buttons at each end.
    const rowWrap = document.createElement('div');
    rowWrap.className = 'bar-row';
    const arrow = (dir: -1 | 1) => {
      const a = document.createElement('button');
      a.type = 'button';
      a.className = `bar-arrow ${dir < 0 ? 'prev' : 'next'}`;
      a.setAttribute('aria-label', dir < 0 ? 'Scroll pieces left' : 'Scroll pieces right');
      a.textContent = dir < 0 ? '‹' : '›';
      a.addEventListener('pointerdown', (e) => e.stopPropagation());
      a.addEventListener('click', () => this.cardRow.scrollBy({ left: dir * Math.max(162, this.cardRow.clientWidth * 0.75), behavior: 'smooth' }));
      return a;
    };
    this.arrowPrev = arrow(-1);
    this.arrowNext = arrow(1);
    rowWrap.append(this.arrowPrev, this.cardRow, this.arrowNext);
    this.bar.append(tabs, rowWrap);
    this.cardRow.addEventListener(
      'wheel',
      (e) => {
        if (this.cardRow.scrollWidth <= this.cardRow.clientWidth) return;
        e.preventDefault();
        e.stopPropagation();
        const unit = e.deltaMode === 1 ? 30 : 1;
        const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        this.cardRow.scrollBy({ left: d * unit });
      },
      { passive: false },
    );
    // Click-drag the row with a mouse; a drag of more than a few pixels doesn't pick a card.
    let rowDrag: { x: number; left: number; moved: boolean } | null = null;
    this.cardRow.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      rowDrag = { x: e.clientX, left: this.cardRow.scrollLeft, moved: false };
    }, { capture: true });
    window.addEventListener('pointermove', (e) => {
      if (!rowDrag) return;
      const dx = e.clientX - rowDrag.x;
      if (Math.abs(dx) > 6) rowDrag.moved = true;
      if (rowDrag.moved) {
        this.cardRow.style.scrollSnapType = 'none';
        this.cardRow.scrollLeft = rowDrag.left - dx;
      }
    });
    window.addEventListener('pointerup', () => {
      if (rowDrag?.moved) {
        // Swallow the click that ends the drag.
        const stop = (ev: Event) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        window.addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
      }
      rowDrag = null;
      this.cardRow.style.scrollSnapType = '';
    });
    this.cardRow.addEventListener('scroll', () => this.updateArrows(), { passive: true });
    window.addEventListener('resize', () => this.updateArrows());
    for (const kind of CARDS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'piece-card';
      b.dataset.kind = kind;
      this.cardRow.appendChild(b);
      this.cards.set(kind, b);
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', () => this.pick(this.ghost?.kind === kind ? null : kind));
    }
    this.btn.addEventListener('click', () => this.toggle());
    const tap = (el: HTMLElement, fn: () => void) => {
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.addEventListener('click', fn);
    };
    tap(this.placeBtn, () => this.place());
    tap(this.rotateBtn, () => this.rotate());
    tap(this.cancelBtn, () => (this.ghost ? this.pick(null) : this.close()));
    tap(this.removeBtn, () => this.remove());
    tap(this.fitBtn, () => this.fit());
    tap(this.beltBtn, () => this.startLink('belt', 'from'));
    tap(this.pipeBtn, () => this.startLink('pipe', 'from'));
    tap(this.beltInBtn, () => this.startLink('belt', 'to'));
    tap(this.pipeInBtn, () => this.startLink('pipe', 'to'));
    tap(this.tierBtn, () => this.cycleTier());
    tap(this.sortBtn, () => this.sortingPanel());
    tap(this.upgradeBtn, () => this.upgradeLine());
    tap(this.ratesBtn, () => this.deps.showRates());
    tap(this.whorlAddBtn, () => this.fitWhorl(1));
    tap(this.whorlTakeBtn, () => this.fitWhorl(-1));

    host.addEventListener('pointerdown', (e) => this.down(e));
    host.addEventListener('pointermove', (e) => this.move(e));
    host.addEventListener('pointerup', (e) => this.up(e));
    host.addEventListener('pointercancel', (e) => {
      this.drag = null;
      this.pan = null;
      if (this.portDrag?.id === e.pointerId) {
        this.endPortDrag();
        this.link = null;
        this.refresh();
      }
      this.touches.delete(e.pointerId);
      if (this.touches.size < 2) this.pinch = null;
    });
    host.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    host.addEventListener('contextmenu', (e) => {
      if (this.active) {
        e.preventDefault();
        this.pick(null);
      }
    });
    window.addEventListener('keydown', (e) => this.key(e));
  }

  toggle(): void {
    if (this.active) this.close();
    else if (this.available) this.open();
  }

  open(): void {
    if (this.active) return;
    // After milestone 12: KD-1 is out ferrying the dive bag home, and building is its main job.
    const away = this.deps.droneAway();
    if (away !== null) {
      this.deps.toast(`KD-1 is out on a delivery run: building waits until it's back (about ${away} s).`, 'warn');
      return;
    }
    this.active = true;
    this.selected = null;
    this.selectedLine = null;
    this.link = null;
    this.ghost = null;
    this.fit(true);
    document.body.classList.add('building');
    this.btn.setAttribute('aria-pressed', 'true');
    this.refresh();
  }

  close(): void {
    if (!this.active) return;
    this.active = false;
    this.ghost = null;
    this.selected = null;
    this.selectedLine = null;
    this.link = null;
    document.body.classList.remove('build-linking');
    this.drag = null;
    this.pan = null;
    this.pinch = null;
    this.endPortDrag();
    this.touches.clear();
    document.body.classList.remove('building');
    this.btn.setAttribute('aria-pressed', 'false');
  }

  /** Pick a piece to place (null lets go of it). It appears at the nearest spot where it fits. */
  private setTab(t: BarTab): void {
    this.tab = t;
    this.refresh();
    this.cardRow.scrollTo?.({ left: 0 });
  }

  pick(kind: PieceKind | null): void {
    if (kind && PIECES[kind].blueprint && !this.deps.save.blueprints.includes(PIECES[kind].blueprint!)) return;
    this.selected = null;
    this.selectedLine = null;
    this.link = null;
    if (!kind) {
      this.ghost = null;
      this.refresh();
      return;
    }
    const prev = this.ghost;
    const rot = prev && prev.kind === kind ? prev.rot : 0;
    this.ghost = { kind, rot, gx: 0, gy: 0 };
    this.snapToBest(prev ? this.ghostCentre(prev) : null);
    // Picked by a key or the pad from another tab: show it, and bring its card into view.
    if (this.tab !== 'all' && TAB_OF[kind] !== this.tab) this.tab = TAB_OF[kind];
    this.refresh();
    try {
      this.cards.get(kind)?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
    } catch {
      /* no scrolling: fine */
    }
  }

  private ghostCentre(g: Ghost): { x: number; y: number } {
    const r = pieceRect(g);
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  }

  /** Move the ghost to the valid spot nearest a point (or the middle of the base). */
  private snapToBest(near: { x: number; y: number } | null): void {
    const g = this.ghost;
    if (!g) return;
    const layout = this.deps.layout;
    // Near the middle of the view (the site is big: start where you are looking).
    const target = near ?? { x: this.cam.x, y: this.cam.y };
    let best: { gx: number; gy: number } | null = null;
    let bestD = Infinity;
    for (const s of layout.validSpots(g.kind, g.rot)) {
      const c = this.ghostCentre({ ...g, ...s });
      // Prefer low spots a little, so the base grows along the seabed.
      const d = Math.hypot(c.x - target.x, c.y - target.y) + s.gy * 40;
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    // Nowhere for this rotation (a cliff bracket wants rock on one side): try the others.
    if (!best && PIECES[g.kind].shapes.length > 1) {
      for (let k = 1; k < PIECES[g.kind].shapes.length && !best; k++) {
        const rot = (g.rot + k) % PIECES[g.kind].shapes.length;
        for (const sp of layout.validSpots(g.kind, rot)) {
          const c = this.ghostCentre({ ...g, rot, ...sp });
          const d = Math.hypot(c.x - target.x, c.y - target.y) + sp.gy * 40;
          if (d < bestD) {
            bestD = d;
            best = sp;
            g.rot = rot;
          }
        }
      }
    }
    if (best) {
      g.gx = best.gx;
      g.gy = best.gy;
    } else this.moveGhostTo(target.x, target.y);
    this.float = this.ghostCentre(g);
    this.keepInView(pieceRect(g));
  }

  /** Put the ghost's centre as near a world point as the grid allows. */
  private moveGhostTo(x: number, y: number): void {
    const g = this.ghost;
    if (!g) return;
    const s = shapeOf(g);
    g.gx = Math.max(0, Math.min(GRID_COLS - s.w, Math.round((x - GRID_X0) / CELL - s.w / 2)));
    g.gy = Math.max(0, Math.min(GRID_ROWS - s.h, Math.round((GRID_BASE - y) / CELL - s.h / 2)));
  }

  rotate(): void {
    const g = this.ghost;
    if (!g || PIECES[g.kind].shapes.length < 2) return;
    g.rot = (g.rot + 1) % PIECES[g.kind].shapes.length;
    const at = this.ghostCentre(g);
    const ok = !this.deps.layout.check(g);
    if (!ok) this.snapToBest(at);
    this.refresh();
  }

  place(): void {
    if (this.link) {
      this.buildLink();
      return;
    }
    const g = this.ghost;
    if (!g) return;
    const { save, layout } = this.deps;
    const why = layout.check(g);
    if (why) {
      this.deps.toast(why, 'warn');
      return;
    }
    if (!this.deps.droneReady()) {
      this.deps.toast(NO_DRONE, 'warn');
      return;
    }
    // P10c: one price for preview and payment; a discount is spent now and the frame remembers what it cost.
    const bought = buyPiece(save, g.kind);
    if (!bought) {
      this.deps.toast(`Not enough materials for a ${PIECES[g.kind].name.toLowerCase()}`, 'warn');
      return;
    }
    const id = save.nextPieceId++;
    // Placed as a frame: the build drone welds it together over time.
    const placed: Placed = { id, kind: g.kind, gx: g.gx, gy: g.gy, rot: g.rot, progress: 0, ...bought };
    layout.set([...layout.pieces, placed]);
    save.pieces = layout.pieces;
    const def = PIECES[g.kind];
    const queued = layout.frames().length;
    this.deps.toast(
      `Frame placed: ${def.name.toLowerCase()}${bought.recon ? ' (Kestrel reconstruction parts)' : ''}. The drone will weld it (about ${def.buildTime} s)${queued > 1 ? `, after ${queued - 1} other frame${queued > 2 ? 's' : ''}` : ''}. You can swim off meanwhile.`,
      'big',
    );
    this.deps.changed([id]);
    this.deps.refreshInventory();
    // Keep the same piece in hand for the next one, if there is enough for it.
    if (canAfford(pieceCost(g.kind, save).cost, save.bag, save.stored)) this.snapToBest(this.ghostCentre(g));
    else this.ghost = null;
    this.refresh();
  }

  /** Put materials back: into storage while there is room, the rest carried. */
  private refund(cost: Partial<Record<MaterialId, number>>): void {
    const { save } = this.deps;
    let room = this.deps.capacity() - MATERIAL_ORDER.reduce((a, k) => a + save.stored[k], 0);
    for (const k of MATERIAL_ORDER) {
      const n = cost[k] ?? 0;
      const s = Math.max(0, Math.min(room, n));
      save.stored[k] += s;
      save.bag[k] += n - s;
      room -= s;
    }
  }

  remove(): void {
    const p = this.selected;
    const lineId = this.selectedLine;
    if (!p && lineId === null) return;
    if (Date.now() - this.removeArmed > 3000) {
      this.removeArmed = Date.now();
      this.refresh();
      return;
    }
    this.removeArmed = 0;
    const { save, layout } = this.deps;
    if (!p) {
      // A conveyor or pipe: its materials come back.
      const l = save.lines.find((q) => q.id === lineId);
      this.selectedLine = null;
      if (l) {
        this.refund(this.lineCostOf(l));
        save.lines = save.lines.filter((q) => q.id !== l.id);
        this.deps.toast(`Removed: ${LINES[l.kind].name}. Materials returned.`);
        this.deps.linesChanged();
        this.deps.refreshInventory();
      }
      this.refresh();
      return;
    }
    if (p.kind === 'dock' && save.sub && (save.sub.dock === p.id && (save.sub.stage === 'frame' || save.sub.docked))) {
      this.deps.toast(save.sub.stage === 'frame' ? 'The submersible is being built in this dock. It has to stay until it is finished.' : 'The submersible is berthed here. Drive it out first.', 'warn');
      this.refresh();
      return;
    }
    if (p.kind === 'dock' && save.sub && layout.pieces.filter((q) => q.kind === 'dock').length === 1) {
      this.deps.toast('This is the only Moon pool dock: the sub needs one to come home to. Build another first.', 'warn');
      this.refresh();
      return;
    }
    if (isTankKind(p.kind) && save.creatures.some((c) => c.tank === p.id)) {
      this.deps.toast('Creatures live in this tank. Move them to another tank or release them first (tap Tend at the tank).', 'warn');
      this.refresh();
      return;
    }
    const extra = this.removePiece(p);
    this.deps.toast(`Removed: ${PIECES[p.kind].name}${isDone(p) ? '' : ' frame'}${extra ? ` (${extra})` : ''}. Materials returned.`);
    this.selected = null;
    this.deps.changed([]);
    this.deps.linesChanged();
    this.deps.refreshInventory();
    this.refresh();
  }

  /**
   * Take a piece away and give back everything in it: its cost, its lines,
   * what a machine or tray holds, and fitted whorls. Returns a note for the
   * toast ("2 lines with it"). Used by Remove, and when a piece ends up
   * inside rock after a terrain change (the terraces, after milestone 6).
   */
  removePiece(p: Placed): string {
    const { save, layout } = this.deps;
    // Its lines go too, and come back as materials.
    const lines = save.lines.filter((l) => l.from === p.id || l.to === p.id);
    for (const l of lines) this.refund(this.lineCostOf(l));
    save.lines = save.lines.filter((l) => !lines.includes(l));
    // What a machine holds goes back too (a feeder's fibre, a press's scrap,
    // copper and plates, a tank's output tray); fitted whorls come off.
    const m = save.machines[String(p.id)];
    if (m) this.refund({ fibre: Math.floor(m.fibre), scrap: m.scrap ?? 0, copper: m.copper ?? 0, plate: m.plate ?? 0 });
    const tray = save.tankData[String(p.id)]?.out;
    if (tray) this.refund(tray);
    delete save.machines[String(p.id)];
    // Milestone 7: a Workshop's job gives its materials back; a Lab's gives back its data finds.
    const job = save.jobs[String(p.id)];
    if (job) {
      const [what, id] = job.id.split(':');
      if (what === 'build') this.refund(GEAR[id as keyof typeof GEAR].cost);
      else for (const f of RESEARCH[id as keyof typeof RESEARCH].finds) if (!save.finds.includes(f)) save.finds.push(f);
      delete save.jobs[String(p.id)];
    }
    const whorls = save.fitted[String(p.id)] ?? 0;
    delete save.fitted[String(p.id)];
    layout.set(layout.pieces.filter((q) => q.id !== p.id));
    save.pieces = layout.pieces;
    // Everything comes back: into storage while there is room (so the dive
    // bag does not suddenly weigh a tonne), the rest carried. Only what was paid
    // (P10c); an unwelded reconstruction frame gives its discount back too.
    this.refund(releasePiece(save, p));
    // If a storage pod went, what no longer fits is handed back to carry.
    const cap = this.deps.capacity();
    let over = MATERIAL_ORDER.reduce((a, k) => a + save.stored[k], 0) - cap;
    for (const k of MATERIAL_ORDER) {
      if (over <= 0) break;
      const n = Math.min(over, save.stored[k]);
      save.stored[k] -= n;
      save.bag[k] += n;
      over -= n;
    }
    const extra = [lines.length ? `${lines.length} line${lines.length > 1 ? 's' : ''} with it` : '', whorls ? `${whorls} whorl${whorls > 1 ? 's' : ''} taken out` : '']
      .filter(Boolean)
      .join(', ');
    return extra;
  }

  // ---- Conveyors and feed pipes (milestone 5) ----

  private lineCostOf(l: { id: number; kind: LineKind; from: number; to: number; tier?: number }): Partial<Record<MaterialId, number>> {
    return lineCost(l.kind, this.lineCells(l), tierOf(l));
  }

  private piece(id: number | null | undefined): Placed | undefined {
    return id === null || id === undefined ? undefined : this.deps.layout.pieces.find((p) => p.id === id);
  }

  /**
   * Start drawing a conveyor or pipe at the selected piece. `anchor` says
   * which end the selected piece is: 'from' (Conveyor to…) or 'to'
   * (Conveyor from…).
   */
  startLink(kind: LineKind, anchor: 'from' | 'to' = 'from', fit = true): void {
    const p = this.selected;
    if (!p) return;
    this.link = { kind, from: anchor === 'from' ? p.id : null, to: anchor === 'to' ? p.id : null, anchor, tier: this.bestTier(kind) };
    this.selectedLine = null;
    if (fit) this.fitLink();
    this.refresh();
  }

  /**
   * Tap, then tap (Colin, Dec 2, 2026: connecting on a phone). When a line starts, the view widens
   * just enough to show where it starts and every piece it could go to (it never zooms in), so the
   * far end is a tap away instead of a drag across a big base.
   */
  private fitLink(): void {
    const a = this.linkAnchor();
    if (!a) return;
    const rects = [a, ...this.dropTargets().map((t) => t.piece)].map((q) => pieceRect(q));
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const r of rects) {
      x0 = Math.min(x0, r.x);
      y0 = Math.min(y0, r.y - 60);
      x1 = Math.max(x1, r.x + r.w);
      y1 = Math.max(y1, r.y + r.h);
    }
    const W = window.innerWidth;
    const H = window.innerHeight;
    const c = this.cam;
    // The free band of the screen, between the info box at the top and the build bar at the bottom
    // (a short phone screen has less of it).
    const short = H < 520;
    const top = short ? 0.48 : 0.22;
    const bot = short ? 0.92 : 0.76;
    const needH = Math.max((y1 - y0) / (bot - top), ((x1 - x0) / 0.9) * (H / W));
    const vw = (c.h * W) / H;
    const inView = x0 >= c.x - vw / 2 && x1 <= c.x + vw / 2 && y0 >= c.y + (top - 0.5) * c.h && y1 <= c.y + (bot - 0.5) * c.h;
    if (inView) return;
    c.h = Math.max(c.h, needH);
    c.x = (x0 + x1) / 2;
    // The pieces' middle sits in the middle of the free band.
    c.y = (y0 + y1) / 2 - ((top + bot) / 2 - 0.5) * c.h;
    this.clampCam();
  }

  /** Choose the far end of the line being drawn (a tap on a piece, or on its name in the bar). */
  private chooseTarget(id: number): void {
    const l = this.link;
    const a = this.linkAnchor();
    const t = this.dropTargets().find((q) => q.piece.id === id);
    if (!l || !a || !t) return;
    if (t.anchor !== l.anchor) this.link = { ...l, anchor: t.anchor, from: t.anchor === 'from' ? a.id : t.piece.id, to: t.anchor === 'to' ? a.id : t.piece.id };
    else this.setLinkOther(t.piece.id);
    this.refresh();
  }

  /** The tier to start a new line on: the last one drawn, if it is unlocked. */
  private bestTier(kind: LineKind): number {
    return this.tierUnlocked(kind, this.lastTier[kind]) ? this.lastTier[kind] : 1;
  }

  /** Higher tiers need hull plating, so they show once the base has made some. */
  private tierUnlocked(kind: LineKind, tier: number): boolean {
    if (tier <= 1) return true;
    const { save } = this.deps;
    return tier <= LINES[kind].tiers.length && (save.bag.plate + save.stored.plate > 0 || save.lines.some((l) => tierOf(l) >= tier));
  }

  /** Switch the tier of the line being drawn (CB-1 ⇄ CB-2, FL-1 ⇄ FL-2). */
  cycleTier(): void {
    const l = this.link;
    if (!l) return;
    const n = LINES[l.kind].tiers.length;
    l.tier = (l.tier % n) + 1;
    this.lastTier[l.kind] = l.tier;
    this.refresh();
  }

  /** The two ends of the line being drawn (the unknown one is undefined). */
  private linkEnds(): { from?: Placed; to?: Placed } {
    const l = this.link;
    return l ? { from: this.piece(l.from), to: this.piece(l.to) } : {};
  }

  /** The piece the line was started from. */
  private linkAnchor(): Placed | undefined {
    const l = this.link;
    return l ? this.piece(l[l.anchor]) : undefined;
  }

  /** Why a line between the anchor and `p` can't be built, or null if it can. */
  private linkWhy(p: Placed): string | null {
    const l = this.link;
    const a = this.linkAnchor();
    if (!l || !a) return 'Pick a piece';
    const { save, layout } = this.deps;
    return l.anchor === 'from' ? linkProblem(save, layout, l.kind, a, p) : linkProblem(save, layout, l.kind, p, a);
  }

  /** Set the other end of the line being drawn (null clears it). */
  private setLinkOther(id: number | null): void {
    const l = this.link;
    if (!l) return;
    if (l.anchor === 'from') l.to = id;
    else l.from = id;
  }

  /** The other end of the line being drawn, if chosen. */
  private linkOther(): number | null {
    const l = this.link;
    return l ? (l.anchor === 'from' ? l.to : l.from) : null;
  }

  /** Pieces the line being drawn could join to the anchor. */
  private linkTargets(): Placed[] {
    const a = this.linkAnchor();
    if (!a) return [];
    return this.deps.layout.pieces.filter((p) => p.id !== a.id && !this.linkWhy(p));
  }

  /** World units per CSS pixel in the build camera. */
  private wpp(): number {
    return this.cam.h / window.innerHeight;
  }

  private isTouch(): boolean {
    return document.body.classList.contains('touch');
  }

  /**
   * How big port markers are drawn (1 = 12 world units across the radius).
   * Sized on screen, so they stay a thumb's size on a phone however far out the view is.
   */
  markScale(): number {
    return Math.max(0.9, this.wpp() * (this.isTouch() ? 1.3 : 1));
  }

  /**
   * After milestone 12: the port markers build mode shows on every finished
   * piece that takes or sends lines (one per kind: amber conveyors, teal
   * pipes), and which way they go. Drag from one to another piece to connect.
   */
  portMarkers(): PortMarker[] {
    const out: PortMarker[] = [];
    const s = this.markScale();
    const lift = 14 + 16 * s;
    // Markers on one piece stand at least this far apart, so neither hides the other.
    const gap = MARK_R * s * 2.5;
    for (const p of this.deps.layout.pieces) {
      if (!isDone(p)) continue;
      const ports = PIECES[p.kind].ports;
      if (!ports) continue;
      const mine: PortMarker[] = [];
      for (const kind of ['belt', 'pipe'] as const) {
        const o = !!ports[kind === 'belt' ? 'beltOut' : 'pipeOut'];
        const i = !!ports[kind === 'belt' ? 'beltIn' : 'pipeIn'];
        if (!o && !i) continue;
        // A press takes in and sends out at opposite ends: two markers.
        if (p.kind === 'press' && o && i) {
          const a = portPoint(p, kind, 'in');
          const b = portPoint(p, kind, 'out');
          mine.push({ piece: p, kind, x: a.x, y: a.y - lift, px: a.x, py: a.y, out: false, in: true }, { piece: p, kind, x: b.x, y: b.y - lift, px: b.x, py: b.y, out: true, in: false });
          continue;
        }
        const pt = portPoint(p, kind, o ? 'out' : 'in');
        mine.push({ piece: p, kind, x: pt.x, y: pt.y - lift, px: pt.x, py: pt.y, out: o, in: i });
      }
      out.push(...mine);
    }
    // Spread markers that would overlap (on one piece, or neighbours seen from far out) sideways.
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (let i = 0; i < out.length; i++)
        for (let j = i + 1; j < out.length; j++) {
          const a = out[i];
          const b = out[j];
          if (Math.abs(a.y - b.y) >= gap) continue;
          const dx = b.x - a.x;
          if (Math.abs(dx) >= gap - 0.01) continue;
          // Ties keep the conveyor marker on the left.
          const dir = dx > 0.01 || (Math.abs(dx) <= 0.01 && a.kind === 'belt') ? 1 : -1;
          const push = (gap - Math.abs(dx)) / 2;
          a.x -= dir * push;
          b.x += dir * push;
          moved = true;
        }
      if (!moved) break;
    }
    return out;
  }

  /** The port marker under a world point, if any (a thumb-sized reach on a phone). */
  private markerAt(x: number, y: number): PortMarker | null {
    const reach = Math.max((this.isTouch() ? 30 : 18) * this.wpp(), MARK_R * this.markScale() * 1.3);
    let best: PortMarker | null = null;
    let bd = reach;
    for (const m of this.portMarkers()) {
      const d = Math.hypot(m.x - x, m.y - y);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    return best;
  }

  /** Which ends a line of this kind can have at a piece: 'from' if it sends, 'to' if it takes. */
  private endsOf(p: Placed, kind: LineKind): ('from' | 'to')[] {
    const ports = PIECES[p.kind].ports;
    const out: ('from' | 'to')[] = [];
    if (ports?.[kind === 'belt' ? 'beltOut' : 'pipeOut']) out.push('from');
    if (ports?.[kind === 'belt' ? 'beltIn' : 'pipeIn']) out.push('to');
    return out;
  }

  /**
   * Every piece the line being drawn could go to, and which end the anchor
   * would be. A piece that sends and takes the same kind (storage) can go
   * either way, so it is tried both ways (the way it was started first).
   */
  private dropTargets(): { piece: Placed; anchor: 'from' | 'to' }[] {
    const l = this.link;
    const a = this.linkAnchor();
    if (!l || !a) return [];
    const { save, layout } = this.deps;
    const dirs = this.endsOf(a, l.kind).sort((p, q) => (p === l.anchor ? -1 : 0) - (q === l.anchor ? -1 : 0));
    const out: { piece: Placed; anchor: 'from' | 'to' }[] = [];
    for (const dir of dirs)
      for (const p of layout.pieces) {
        if (p.id === a.id || out.some((t) => t.piece.id === p.id)) continue;
        const why = dir === 'from' ? linkProblem(save, layout, l.kind, a, p) : linkProblem(save, layout, l.kind, p, a);
        if (!why) out.push({ piece: p, anchor: dir });
      }
    return out;
  }

  /**
   * Where a line aimed at a world point would land: the target nearest the
   * point, measured to the piece's outline or its port marker, within a
   * forgiving reach (so a finger doesn't have to cover the piece exactly).
   * Over a piece that can't take the line, nothing (and hoverWhy says why).
   */
  private dropAt(x: number, y: number): { piece: Placed; anchor: 'from' | 'to' } | null {
    const l = this.link;
    const a = this.linkAnchor();
    this.hoverWhy = null;
    if (!l || !a) return null;
    const targets = this.dropTargets();
    // A target's own marker wins (markers float above their piece, over whatever is above it).
    const markers = this.portMarkers();
    // A thumb can cover both feeder ports. Rank only compatible destinations during a drag.
    if (this.isTouch()) {
      let nearest: typeof targets[number] | undefined;
      let distance = 32 * this.wpp();
      for (const port of markers) {
        if (port.kind !== l.kind) continue;
        const target = targets.find(t => t.piece.id === port.piece.id && (t.anchor === 'from' ? port.in : port.out));
        const d = Math.hypot(port.x - x, port.y - y);
        if (target && d < distance) {
          nearest = target;
          distance = d;
        }
      }
      if (nearest) return nearest;
    }
    const m = this.markerAt(x, y);
    const onMarker = m && m.kind === l.kind ? targets.find((q) => q.piece.id === m.piece.id) : undefined;
    if (onMarker) return onMarker;
    const c = cellAt(x, y);
    const under = this.deps.layout.pieceAt(c.gx, c.gy);
    if (under) {
      const t = targets.find((q) => q.piece.id === under.id);
      if (t) return t;
      if (under.id !== a.id) {
        this.hoverWhy = this.linkWhy(under);
        return null;
      }
    }
    const k = this.wpp();
    const s = this.markScale();
    let best: { piece: Placed; anchor: 'from' | 'to' } | null = null;
    let bd = (this.isTouch() ? 48 : 28) * k;
    for (const t of targets) {
      const r = pieceRect(t.piece);
      let d = Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));
      for (const m of markers) if (m.piece.id === t.piece.id && m.kind === l.kind) d = Math.min(d, Math.max(0, Math.hypot(m.x - x, m.y - y) - MARK_R * s));
      if (d < bd - 1e-6) {
        bd = d;
        best = t;
      }
    }
    return best;
  }

  /** Aim the line being drawn at a world point: snap its other end to the target there, if any. */
  private aimAt(x: number, y: number): void {
    const l = this.link;
    const a = this.linkAnchor();
    if (!l || !a) return;
    const why = this.hoverWhy;
    const drop = this.dropAt(x, y);
    const before = `${l.anchor}|${l.from}|${l.to}`;
    if (drop) {
      if (drop.anchor !== l.anchor) this.link = { ...l, anchor: drop.anchor, from: drop.anchor === 'from' ? a.id : drop.piece.id, to: drop.anchor === 'to' ? a.id : drop.piece.id };
      else this.setLinkOther(drop.piece.id);
    } else this.setLinkOther(null);
    const l2 = this.link!;
    if (before !== `${l2.anchor}|${l2.from}|${l2.to}` || why !== this.hoverWhy) this.refresh();
  }

  /** Let go of a line being dragged (the line itself, if any, stays waiting for a tap). */
  private endPortDrag(): void {
    const pd = this.portDrag;
    if (pd) {
      try {
        if (this.host.hasPointerCapture?.(pd.id)) this.host.releasePointerCapture(pd.id);
      } catch {
        /* already released */
      }
    }
    this.portDrag = null;
    this.dragPoint = null;
    this.dragScreen = null;
    this.hoverWhy = null;
  }

  /**
   * Every frame: while a line is dragged near the screen's edge, the view
   * pans that way, so a piece off screen can still be reached.
   */
  tick(dt: number): void {
    if (!this.active || !this.portDrag || !this.dragScreen || !this.link) return;
    const { x, y } = this.dragScreen;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const band = this.isTouch() ? 52 : 40;
    const push = (v: number, lo: number, hi: number) => (v < lo + band ? -Math.min(1, (lo + band - v) / band) : v > hi - band ? Math.min(1, (v - (hi - band)) / band) : 0);
    const ex = push(x, 0, W);
    const ey = push(y, 0, H);
    if (!ex && !ey) return;
    const speed = this.cam.h * 0.9 * dt;
    this.panBy(ex * speed, ey * speed);
    const w = this.deps.toWorld(x, y);
    this.dragPoint = w;
    this.aimAt(w.x, w.y);
  }

  /**
   * What the line being drawn would look like and cost, for the overlay.
   * `other` is the piece its far end has snapped to; `drag` is the rubber
   * band from the anchor's marker to the pointer while it is dragged.
   */
  linkPreview(): {
    from: Placed;
    other: Placed | null;
    targets: Placed[];
    route: [number, number][] | null;
    ok: boolean;
    drag?: { x0: number; y0: number; x1: number; y1: number; kind: LineKind };
  } | null {
    const l = this.link;
    const anchor = this.linkAnchor();
    if (!l || !anchor) return null;
    const { from, to } = this.linkEnds();
    const { save } = this.deps;
    const route = from && to ? lineRoute(from, to, l.kind, newLineLane(save, this.deps.layout, l.kind, from, to)).pts : null;
    let drag: { x0: number; y0: number; x1: number; y1: number; kind: LineKind } | undefined;
    if (this.dragPoint) {
      const want = l.anchor === 'from' ? 'out' : 'in';
      const ms = this.portMarkers().filter((m) => m.piece.id === anchor.id && m.kind === l.kind);
      const m = ms.find((q) => q[want]) ?? ms[0];
      const pt = m ?? { x: portPoint(anchor, l.kind, want).x, y: portPoint(anchor, l.kind, want).y - MARK_LIFT };
      drag = { x0: pt.x, y0: pt.y, x1: this.dragPoint.x, y1: this.dragPoint.y, kind: l.kind };
    }
    const other = this.piece(this.linkOther()) ?? null;
    // While dragging, storage can go either way, so light up both kinds of target.
    const targets = this.portDrag ? this.dropTargets().map((t) => t.piece) : this.linkTargets();
    return { from: anchor, other, targets, route, ok: !this.reason, drag };
  }

  private buildLink(): void {
    const l = this.link;
    const { from, to } = this.linkEnds();
    if (!l || !from || !to) return;
    const { save, layout } = this.deps;
    const why = linkProblem(save, layout, l.kind, from, to);
    if (why) {
      this.deps.toast(why, 'warn');
      return;
    }
    const cells = lineRoute(from, to, l.kind, newLineLane(save, layout, l.kind, from, to)).cells;
    const cost = lineCost(l.kind, cells, l.tier);
    if (!payCost(save, cost)) {
      this.deps.toast(`Not enough materials for this ${LINES[l.kind].name.toLowerCase()}`, 'warn');
      return;
    }
    const line = { id: save.nextLineId++, kind: l.kind, from: from.id, to: to.id, tier: l.tier };
    save.lines.push(line);
    const def = LINES[l.kind];
    this.deps.toast(
      `${lineCode(line)} ${def.name.toLowerCase()} built: ${pieceCode(layout, from)} to ${pieceCode(layout, to)} (${cells} cell${cells > 1 ? 's' : ''}). It moves up to ${lineRate(line)} ${def.unit}.`,
      'big',
    );
    if (!save.tips.includes('lines')) {
      save.tips.push('lines');
      setTimeout(
        () =>
          this.deps.toast(
            'Tap a conveyor or pipe to see how much it moves per minute. Conveyors carry whatever the far end needs: kelp fibre to a feeder, scrap and copper to a plate press, anything to storage.',
            'big',
          ),
        2600,
      );
    }
    this.link = null;
    this.deps.linesChanged();
    this.deps.refreshInventory();
    this.refresh();
  }

  /** Cells a built line covers (for refunds and upgrades). */
  private lineCells(l: { id: number; kind: LineKind; from: number; to: number }): number {
    const route = this.deps.lineRoute(l.id);
    if (route) {
      let len = 0;
      for (let i = 1; i < route.length; i++) len += Math.abs(route[i][0] - route[i - 1][0]) + Math.abs(route[i][1] - route[i - 1][1]);
      return Math.max(1, Math.ceil(len / CELL));
    }
    const a = this.piece(l.from);
    const b = this.piece(l.to);
    return a && b ? lineRoute(a, b, l.kind, lineLane(this.deps.save, this.deps.layout, l)).cells : 1;
  }

  /** Upgrade the selected line to the next tier (CB-1 → CB-2, FL-1 → FL-2), paying the difference. */
  upgradeLine(): void {
    const { save, layout } = this.deps;
    const l = save.lines.find((q) => q.id === this.selectedLine);
    if (!l) return;
    const tier = tierOf(l);
    if (tier >= LINES[l.kind].tiers.length) return;
    const cost = upgradeCost(l.kind, this.lineCells(l), tier);
    if (!payCost(save, cost)) {
      const missing = MATERIAL_ORDER.filter((k) => (cost[k] ?? 0) > save.bag[k] + save.stored[k]).map((k) => MATERIALS[k].name.toLowerCase());
      this.deps.toast(`Need more ${missing.join(' and ')}${missing.includes('hull plating') ? ' (made by a plate press)' : ''}`, 'warn');
      return;
    }
    l.tier = tier + 1;
    this.lastTier[l.kind] = tier + 1;
    void layout;
    this.deps.toast(`Upgraded to ${lineCode(l)}: it now moves up to ${lineRate(l)} ${LINES[l.kind].unit}`, 'big');
    this.deps.linesChanged();
    this.deps.refreshInventory();
    this.refresh();
  }

  /** Fit (+1) or take out (-1) an Echo whorl on the selected piece. */
  fitWhorl(step: 1 | -1): void {
    if (this.selected) this.fitWhorlOn(this.selected, step);
  }

  /** Fit (+1) or take out (-1) an Echo whorl on a piece (also used from the console inside the base). */
  fitWhorlOn(p: Placed, step: 1 | -1): void {
    if (!PIECES[p.kind].whorls) return;
    const { save } = this.deps;
    const k = String(p.id);
    const n = save.fitted[k] ?? 0;
    if (step > 0) {
      if (n >= WHORLS_PER_PIECE) return this.deps.toast(`Two whorls is the most one piece can hold`, 'warn');
      if (!whorlsFree(save)) return this.deps.toast('No spare Echo whorls. They are rare: look in hidden corners of the reef.', 'warn');
      save.fitted[k] = n + 1;
    } else {
      if (!n) return;
      if (n > 1) save.fitted[k] = n - 1;
      else delete save.fitted[k];
    }
    const m = whorlMult(save, p.id);
    this.deps.toast(
      step > 0
        ? `Echo whorl fitted: the ${PIECES[p.kind].name.toLowerCase()} works ×${m} as fast, and uses its ${isTankKind(p.kind) ? 'feed (and fouls the water)' : 'kelp fibre'} ×${m} as fast too`
        : `Echo whorl taken out (×${m} now)`,
      'big',
    );
    this.deps.linesChanged();
    this.refresh();
  }

  // ---- Camera (milestone 5: the site is big) ----

  /** The most height the camera may show: the whole site with a margin. */
  private maxH(): number {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const siteW = SITE.x1 - SITE.x0 + 500;
    const siteH = SITE.y1 + 300;
    const whole = Math.max(siteH, (siteW * H) / W) * 1.1;
    // Phones stop a little short of the whole site (it still shows almost all
    // of its width), which keeps the frame rate up; a PC sees everything.
    return document.body.classList.contains('touch') ? Math.min(2800, whole) : whole;
  }

  private clampCam(): void {
    const c = this.cam;
    c.h = Math.max(320, Math.min(this.maxH(), c.h));
    c.x = Math.max(SITE.x0 - 100, Math.min(SITE.x1 + 100, c.x));
    c.y = Math.max(-150, Math.min(SITE.y1 + 150, c.y));
  }

  /**
   * Frame what is built so far (with room around it for the next pieces),
   * or the shelf by the buoy if nothing is built yet.
   */
  fit(quiet = false): void {
    const { layout } = this.deps;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const p of layout.pieces) {
      const r = pieceRect(p);
      x0 = Math.min(x0, r.x);
      y0 = Math.min(y0, r.y - 60);
      x1 = Math.max(x1, r.x + r.w);
      y1 = Math.max(y1, r.y + r.h);
    }
    if (!layout.pieces.length) {
      // Nothing built yet: show the whole trench, wall to shelf.
      x0 = SITE.x0 + CELL * 1.5;
      x1 = SITE.x1 - CELL * 1.5;
      y0 = SITE.y0 + CELL;
      y1 = SITE.y1 - CELL * 0.6;
    }
    x0 -= CELL * 1.5;
    x1 += CELL * 1.5;
    y0 -= CELL;
    y1 += CELL * 0.6;
    const W = window.innerWidth;
    const H = window.innerHeight;
    // Leave room for the info box at the top and the piece bar at the bottom.
    const useH = 0.66;
    this.cam.h = Math.max(860, (y1 - y0) / useH, ((x1 - x0) * H) / W);
    this.cam.x = (x0 + x1) / 2;
    // The middle of the usable band sits a little above the screen's middle.
    this.cam.y = (y0 + y1) / 2 + this.cam.h * 0.04;
    this.clampCam();
    if (!quiet) this.refresh();
  }

  /** Pan so a rectangle (a piece being placed) is on screen. */
  private keepInView(r: { x: number; y: number; w: number; h: number }): void {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const c = this.cam;
    const vw = (c.h * W) / H;
    const mx = Math.min(vw * 0.3, 220);
    const top = c.y - c.h * 0.32;
    const bot = c.y + c.h * 0.28;
    if (r.x < c.x - vw / 2 + mx) c.x = r.x - mx + vw / 2;
    if (r.x + r.w > c.x + vw / 2 - mx) c.x = r.x + r.w + mx - vw / 2;
    if (r.y < top) c.y += r.y - top;
    if (r.y + r.h > bot) c.y += r.y + r.h - bot;
    this.clampCam();
  }

  /** World point under a screen point, using where the camera is heading. */
  private camWorld(sx: number, sy: number): { x: number; y: number } {
    const H = window.innerHeight;
    const W = window.innerWidth;
    const k = this.cam.h / H;
    return { x: this.cam.x + (sx - W / 2) * k, y: this.cam.y + (sy - H / 2) * k };
  }

  /** Zoom by a factor, keeping the world point under a screen point still. */
  private zoomAt(sx: number, sy: number, factor: number): void {
    const w = this.camWorld(sx, sy);
    const H = window.innerHeight;
    const W = window.innerWidth;
    this.cam.h *= factor;
    this.clampCam();
    const k = this.cam.h / H;
    this.cam.x = w.x - (sx - W / 2) * k;
    this.cam.y = w.y - (sy - H / 2) * k;
    this.clampCam();
  }

  private wheel(e: WheelEvent): void {
    if (!this.active) return;
    e.preventDefault();
    const d = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
    this.zoomAt(e.clientX, e.clientY, Math.exp(Math.max(-0.5, Math.min(0.5, d * 0.0016))));
  }

  // ---- Pointer ----

  private down(e: PointerEvent): void {
    if (!this.active) return;
    const mouse = e.pointerType === 'mouse';
    // Middle mouse button: pan the view.
    if (mouse && e.button === 1) {
      e.preventDefault();
      this.pan = { id: e.pointerId, sx: e.clientX, sy: e.clientY, cx: this.cam.x, cy: this.cam.y };
      return;
    }
    if (mouse && e.button !== 0) return;
    if (!mouse) {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size === 2) {
        // Two fingers: pinch to zoom and drag to pan. Cancels the one-finger gesture.
        const [a, b] = [...this.touches.values()];
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const w = this.camWorld(mid.x, mid.y);
        this.pinch = { d0: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), h0: this.cam.h, wx: w.x, wy: w.y };
        this.drag = null;
        this.pan = null;
        // A second finger while dragging a line: zoom and pan instead; the line waits for a tap on its far end.
        if (this.portDrag) {
          this.endPortDrag();
          this.setLinkOther(null);
          this.refresh();
        }
        return;
      }
      if (this.touches.size > 2) return;
    }
    const w = this.deps.toWorld(e.clientX, e.clientY);
    // After milestone 12: press on a port marker and drag to another piece to draw a line.
    if (!this.ghost) {
      const m = this.markerAt(w.x, w.y);
      // With a line already waiting, a marker on a piece it can go to is a tap on that piece (handled in up()).
      const waitingFor = m && this.link && this.linkAnchor()?.id !== m.piece.id && this.dropTargets().some((t) => t.piece.id === m.piece.id);
      if (m && !waitingFor) {
        // Pressing the waiting line's own marker again picks it back up to drag.
        const same = !!this.link && this.link.kind === m.kind && this.linkAnchor()?.id === m.piece.id;
        if (!same) {
          this.selected = m.piece;
          this.selectedLine = null;
          // No refitting the view here: this press may become a drag (a tap fits it on release).
          this.startLink(m.kind, m.out ? 'from' : 'to', false);
        }
        this.setLinkOther(null);
        this.portDrag = { id: e.pointerId, moved: false, sx: e.clientX, sy: e.clientY };
        this.dragPoint = { x: w.x, y: w.y };
        this.dragScreen = { x: e.clientX, y: e.clientY };
        // Keep the drag even if the pointer crosses the build bar or the info box.
        try {
          this.host.setPointerCapture(e.pointerId);
        } catch {
          /* not capturable: fine */
        }
        this.markTip();
        this.refresh();
        return;
      }
    }
    this.drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, wx: w.x, wy: w.y, t: performance.now(), moved: false, mouse };
    if (this.ghost) this.float = this.ghostCentre(this.ghost);
    else this.pan = { id: e.pointerId, sx: e.clientX, sy: e.clientY, cx: this.cam.x, cy: this.cam.y };
  }

  private move(e: PointerEvent): void {
    if (!this.active) return;
    if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pinch && this.touches.size >= 2) {
      const [a, b] = [...this.touches.values()];
      const d = Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.cam.h = this.pinch.h0 * (this.pinch.d0 / d);
      this.clampCam();
      const k = this.cam.h / window.innerHeight;
      this.cam.x = this.pinch.wx - (mid.x - window.innerWidth / 2) * k;
      this.cam.y = this.pinch.wy - (mid.y - window.innerHeight / 2) * k;
      this.clampCam();
      return;
    }
    const pd = this.portDrag;
    if (pd && pd.id === e.pointerId && this.link) {
      if (Math.hypot(e.clientX - pd.sx, e.clientY - pd.sy) > 8) pd.moved = true;
      const w = this.deps.toWorld(e.clientX, e.clientY);
      this.dragPoint = { x: w.x, y: w.y };
      this.dragScreen = { x: e.clientX, y: e.clientY };
      this.aimAt(w.x, w.y);
      return;
    }
    const pan = this.pan;
    if (pan && pan.id === e.pointerId) {
      const moved = Math.hypot(e.clientX - pan.sx, e.clientY - pan.sy) > 8;
      if (this.drag && this.drag.id === e.pointerId && moved) this.drag.moved = true;
      if (moved || !this.drag) {
        const k = this.cam.h / window.innerHeight;
        this.cam.x = pan.cx - (e.clientX - pan.sx) * k;
        this.cam.y = pan.cy - (e.clientY - pan.sy) * k;
        this.clampCam();
      }
      return;
    }
    if (e.pointerType === 'mouse' && this.ghost) {
      // The ghost follows the mouse.
      const w = this.deps.toWorld(e.clientX, e.clientY);
      const before = `${this.ghost.gx},${this.ghost.gy}`;
      this.moveGhostTo(w.x, w.y);
      if (before !== `${this.ghost.gx},${this.ghost.gy}`) this.refresh();
      return;
    }
    if (e.pointerType === 'mouse' && this.link && !this.drag) {
      // Hovering near a piece previews the line to it.
      const w = this.deps.toWorld(e.clientX, e.clientY);
      this.aimAt(w.x, w.y);
      return;
    }
    const d = this.drag;
    if (!d || d.id !== e.pointerId || d.mouse) return;
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 8) d.moved = true;
    if (!d.moved || !this.ghost) return;
    // Slide the ghost by how far the finger moved (in world units).
    const w = this.deps.toWorld(e.clientX, e.clientY);
    const x = this.float.x + (w.x - d.wx);
    const y = this.float.y + (w.y - d.wy);
    const before = `${this.ghost.gx},${this.ghost.gy}`;
    this.moveGhostTo(x, y);
    if (before !== `${this.ghost.gx},${this.ghost.gy}`) {
      this.keepInView(pieceRect(this.ghost));
      this.refresh();
    }
  }

  private up(e: PointerEvent): void {
    this.touches.delete(e.pointerId);
    if (this.pinch) {
      if (this.touches.size < 2) this.pinch = null;
      this.drag = null;
      this.pan = null;
      return;
    }
    if (this.pan?.id === e.pointerId) this.pan = null;
    const pd = this.portDrag;
    if (pd && pd.id === e.pointerId) {
      // Some touch devices coalesce the final move. Resolve the actual release point.
      if (pd.moved && e.pointerType === 'touch') {
        const end = this.deps.toWorld(e.clientX, e.clientY);
        this.aimAt(end.x, end.y);
      }
      const why = this.hoverWhy;
      this.endPortDrag();
      if (!this.active || !this.link) return;
      // Dropped on (or near) a piece that can take it: build the line. Anywhere else, or a
      // tap on the marker, leaves the line waiting for a tap on its far end.
      if (this.linkOther() !== null) this.place();
      else if (pd.moved && why) this.deps.toast(why, 'warn');
      // A tap on the marker (no drag): show every piece the line can go to, for the second tap.
      else if (!pd.moved) this.fitLink();
      this.refresh();
      return;
    }
    const d = this.drag;
    if (!this.active || !d || d.id !== e.pointerId) return;
    this.drag = null;
    if (d.moved) return;
    // A tap (or click).
    const w = this.deps.toWorld(e.clientX, e.clientY);
    if (this.ghost) {
      if (d.mouse) {
        this.place();
        return;
      }
      this.moveGhostTo(w.x, w.y);
      this.float = this.ghostCentre(this.ghost);
      this.refresh();
      return;
    }
    const c = cellAt(w.x, w.y);
    const hit = this.deps.layout.pieceAt(c.gx, c.gy) ?? null;
    if (this.link) {
      // Choose the other end of the line: a tap on or near a piece that lights up (or its marker).
      this.aimAt(w.x, w.y);
      if (this.linkOther() !== null) {
        // On a computer, a click on a valid target builds straight away.
        if (d.mouse) this.place();
        return;
      }
      const anchor = this.linkAnchor();
      const why = this.hoverWhy;
      // A tap on empty water or on the piece it started from lets go of the line.
      if (!hit || (anchor && hit.id === anchor.id)) {
        this.link = null;
        this.hoverWhy = null;
        this.refresh();
        return;
      }
      if (why) this.deps.toast(why, 'warn');
      return;
    }
    // Lines are thin: prefer one under the tap, then a piece.
    const k = this.cam.h / window.innerHeight;
    const line = this.deps.lineAt(w.x, w.y, Math.max(14, 22 * k));
    this.selectedLine = line !== null && (!hit || this.deps.lineAt(w.x, w.y, Math.max(8, 10 * k)) !== null) ? line : null;
    this.selected = this.selectedLine === null ? hit : null;
    this.removeArmed = 0;
    this.refresh();
  }

  // ---- Keyboard and gamepad ----

  private key(e: KeyboardEvent): void {
    if (e.repeat && !['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd', '=', '+', '-', 'q', 'e'].includes(e.key.toLowerCase())) return;
    const k = e.key.toLowerCase();
    if (isKey('build', k)) {
      this.toggle();
      return;
    }
    if (!this.active) return;
    const idx = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].indexOf(k);
    const step = (this.cam.h * 0.12);
    if (idx >= 0) this.pick(PIECE_ORDER[idx]);
    else if (k === 'arrowleft') this.nudge(-1, 0);
    else if (k === 'arrowright') this.nudge(1, 0);
    else if (k === 'arrowup') this.nudge(0, 1);
    else if (k === 'arrowdown') this.nudge(0, -1);
    else if (k === 'a') this.panBy(-step, 0);
    else if (k === 'd') this.panBy(step, 0);
    else if (k === 'w') this.panBy(0, -step);
    else if (k === 's') this.panBy(0, step);
    else if (isKey('buildZoomIn', k)) this.zoomAt(window.innerWidth / 2, window.innerHeight / 2, 1 / 1.2);
    else if (isKey('buildZoomOut', k)) this.zoomAt(window.innerWidth / 2, window.innerHeight / 2, 1.2);
    else if (isKey('buildFit', k)) this.fit();
    else if ((isKey('buildBelt', k) || isKey('buildPipe', k)) && this.selected && !this.ghost) {
      // C / P draw a conveyor / pipe out of the selected piece; with Shift (or
      // when the piece only takes one in), into it.
      const kind: LineKind = isKey('buildBelt', k) ? 'belt' : 'pipe';
      const ports = PIECES[this.selected.kind].ports;
      const out = ports?.[kind === 'belt' ? 'beltOut' : 'pipeOut'];
      const inn = ports?.[kind === 'belt' ? 'beltIn' : 'pipeIn'];
      if (inn && (e.shiftKey || !out)) this.startLink(kind, 'to');
      else if (out) this.startLink(kind, 'from');
    } else if (isKey('buildUpgrade', k)) {
      if (this.link) this.cycleTier();
      else this.upgradeLine();
    } else if (isKey('buildRates', k)) this.deps.showRates();
    else if (isKey('buildRotate', k)) this.rotate();
    else if (isKey('buildPlace', k)) this.place();
    else if (k === 'escape') {
      if (this.link) {
        this.link = null;
        this.refresh();
      } else if (this.ghost) this.pick(null);
      else this.close();
    } else if (k === 'tab') this.cycleSelection();
    else if (k === 'delete' || k === 'backspace' || k === 'x') this.remove();
    else return;
    e.preventDefault();
  }

  private panBy(dx: number, dy: number): void {
    this.cam.x += dx;
    this.cam.y += dy;
    this.clampCam();
  }

  private nudge(dx: number, dy: number): void {
    const g = this.ghost;
    if (!g) {
      this.panBy(dx * this.cam.h * 0.12, -dy * this.cam.h * 0.12);
      return;
    }
    const s = shapeOf(g);
    g.gx = Math.max(0, Math.min(GRID_COLS - s.w, g.gx + dx));
    g.gy = Math.max(0, Math.min(GRID_ROWS - s.h, g.gy + dy));
    this.float = this.ghostCentre(g);
    this.keepInView(pieceRect(g));
    this.refresh();
  }

  private cycleSelection(step = 1): void {
    const ps = [...this.deps.layout.pieces].sort((a, b) => a.gx - b.gx || a.gy - b.gy);
    if (!ps.length) return;
    this.ghost = null;
    this.link = null;
    this.selectedLine = null;
    const i = this.selected ? ps.findIndex((p) => p.id === this.selected!.id) : -1;
    this.selected = ps[(i + step + ps.length) % ps.length];
    this.keepInView(pieceRect(this.selected));
    this.removeArmed = 0;
    this.refresh();
  }

  /** Poll the gamepad (call every frame). */
  pollPad(dt: number): void {
    const pad = (navigator.getGamepads?.() ?? []).find((p) => !!p);
    if (!pad) return;
    const btn = (i: number) => !!pad.buttons[i]?.pressed;
    const pressed = (i: number) => btn(i) && !this.padPrev[i];
    if (pressed(8)) this.toggle();
    if (this.active) {
      if (pressed(0)) this.place();
      if (pressed(1)) {
        if (this.link) {
          this.link = null;
          this.refresh();
        } else if (this.ghost) this.pick(null);
        else this.close();
      }
      if (pressed(3)) this.rotate();
      if (pressed(2)) this.remove();
      const cur = this.ghost ? PIECE_ORDER.indexOf(this.ghost.kind) : -1;
      if (pressed(5)) this.pick(PIECE_ORDER[(cur + 1) % PIECE_ORDER.length]);
      if (pressed(4)) this.pick(PIECE_ORDER[(cur - 1 + PIECE_ORDER.length) % PIECE_ORDER.length]);
      // Triggers zoom; the right stick pans.
      const lt = pad.buttons[6]?.value ?? 0;
      const rt = pad.buttons[7]?.value ?? 0;
      if (lt > 0.1 || rt > 0.1) this.zoomAt(window.innerWidth / 2, window.innerHeight / 2, Math.exp((lt - rt) * dt * 1.6));
      const rx = pad.axes[2] ?? 0;
      const ry = pad.axes[3] ?? 0;
      if (Math.abs(rx) > 0.2 || Math.abs(ry) > 0.2) this.panBy(rx * this.cam.h * dt, ry * this.cam.h * dt);
      // D-pad, or the stick with a repeat delay.
      let dx = (btn(15) ? 1 : 0) - (btn(14) ? 1 : 0);
      let dy = (btn(12) ? 1 : 0) - (btn(13) ? 1 : 0);
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      if (Math.abs(ax) > 0.6) dx = Math.sign(ax);
      if (Math.abs(ay) > 0.6) dy = -Math.sign(ay);
      if (dx || dy) {
        this.padRepeat -= dt;
        if (this.padRepeat <= 0) {
          this.nudge(dx, dy);
          this.padRepeat = this.padRepeat < -0.5 ? 0.18 : 0.32;
        }
      } else this.padRepeat = 0;
    }
    this.padPrev = pad.buttons.map((b) => b.pressed);
  }

  // ---- Interface ----

  /** Show or hide the Build button (only near the Kestrel site). */
  setAvailable(ok: boolean): void {
    if (ok === this.available) return;
    this.available = ok;
    this.btn.classList.toggle('show', ok);
    if (!ok && this.active) this.close();
  }

  /** Why the ghost cannot go where it is, or null if it can. */
  ghostState(): { ok: boolean } | null {
    if (!this.ghost) return null;
    return { ok: !this.reason };
  }

  private sortingPanel(): void {
    const { save, layout } = this.deps;
    const panel = document.createElement('dialog');
    panel.id = 'sorting-panel';
    panel.setAttribute('aria-label', 'Sorting Pod routes');
    panel.innerHTML = `
      <header><strong>Sorting Pod</strong><button type="button">Done</button></header>
      <p>Reserves stop outgoing storage belts. You and Petrel Works can still use that stock.</p>
      <nav></nav>
      <label>Send first to<select></select></label>
      <div class="reserve">Keep in storage <button aria-label="Decrease reserve">−</button><output></output><button aria-label="Increase reserve">+</button></div>
      <label class="overflow"><input type="checkbox">Use other machines if full or offline</label>
      <small></small>`;
    const select = panel.querySelector('select')!;
    const overflow = panel.querySelector('input')!;
    const count = panel.querySelector('output')!;
    const [done, minus, plus] = panel.querySelectorAll('button');
    const tabs = panel.querySelector('nav')!;
    let key: MaterialId = 'fibre';
    const outlets = new Set(layout.pieces.filter(p => isStoreKind(p.kind)).map(p => p.id));
    const targets = new Set(save.lines.filter(l => l.kind === 'belt' && outlets.has(l.from)).map(l => l.to));
    const show = (k: MaterialId) => {
      key = k;
      const rule = sortRule(save, k);
      for (const tab of tabs.querySelectorAll('button')) tab.setAttribute('aria-pressed', String(tab.value === k));
      select.replaceChildren(new Option('Any compatible machine', ''));
      for (const p of layout.pieces) {
        if (isStoreKind(p.kind) || !accepts(p.kind, k)) continue;
        if (!targets.has(p.id)) continue;
        select.add(new Option(pieceCode(layout, p) + ' · ' + PIECES[p.kind].name, String(p.id)));
      }
      if (rule.to !== null && !Array.from(select.options).some(o => o.value === String(rule.to)))
        select.add(new Option('Disconnected machine', String(rule.to)));
      select.value = String(rule.to ?? '');
      count.value = String(rule.reserve);
      minus.disabled = !rule.reserve;
      plus.disabled = rule.reserve >= 99;
      overflow.checked = !select.value || rule.overflow;
      overflow.disabled = !select.value;
      panel.querySelector('small')!.textContent = select.options.length === 1
        ? 'Connect a belt from storage to a ' + (k === 'fibre' ? 'feeder.' : 'plate press.')
        : save.stored[k] + ' in storage · ' + Math.max(0, save.stored[k] - rule.reserve) + ' available to send';
    };
    const apply = (delta = 0) => {
      (save.sorting ??= {})[key] = {
        reserve: Math.max(0, Math.min(99, Number(count.value) + delta)),
        to: select.value ? Number(select.value) : null,
        overflow: overflow.checked,
      };
      this.deps.saveRoutes();
      show(key);
    };
    for (const k of SORT_INPUTS) {
      const tab = document.createElement('button');
      tab.textContent = MATERIALS[k].name;
      tab.value = k;
      tab.onclick = () => show(k);
      tabs.append(tab);
    }
    minus.onclick = () => apply(-1);
    plus.onclick = () => apply(1);
    select.onchange = overflow.onchange = () => apply();
    done.onclick = () => panel.close();
    panel.onclose = () => panel.remove();
    panel.onkeydown = e => e.stopPropagation();
    panel.onpointerdown = e => e.stopPropagation();
    document.body.append(panel);
    show(key);
    panel.showModal();
  }

  private pieceDetails(p: Placed): string {
    const { save, layout, factory } = this.deps;
    const out: string[] = [];
    const m = whorlMult(save, p.id);
    const fitted = save.fitted[String(p.id)] ?? 0;
    const whorlNote = fitted ? ` · ${WHORL_ICON}×${m}` : '';
    const ins = save.lines.filter((l) => l.to === p.id).map((l) => `${lineCode(l)} in`);
    const outs = save.lines.filter((l) => l.from === p.id).map((l) => `${lineCode(l)} out`);
    // An unpowered machine's power note explains the stop. Tanks and storage keep their contents.
    if (!layout.powered.has(p.id) && (p.kind === 'farm' || p.kind === 'feeder' || p.kind === 'press')) return '';
    if (p.kind === 'farm') {
      const md = machineData(save, p.id);
      const beds = bedsOf(md);
      const ripe = beds.filter(b => b && b.progress >= 1).length;
      out.push(`<span class="rate">${beds.filter(Boolean).length}/6 planted · ${ripe} ripe · Tray ${md.fibre}/${FARM_TRAY} fibre · ${md.resin ?? 0}/${FARM_TRAY} resin</span>`);
      if (md.fibre >= FARM_TRAY || (md.resin ?? 0) >= FARM_TRAY) out.push('<span class="why">Tray full. Collect the harvest or connect a conveyor.</span>');
    } else if (p.kind === 'feeder') {
      const md = machineData(save, p.id);
      const state = factory.feederState.get(p.id);
      let status = feederStatus(state);
      if (state === 'no-input') {
        const sources = save.lines.filter(l => l.kind === 'belt' && l.to === p.id).map(l => this.piece(l.from));
        const powered = sources.filter(src => src && layout.powered.has(src.id));
        const farm = powered.length === 1 && powered[0]?.kind === 'farm' ? powered[0] : null;
        if (sources.length && !powered.length) status = 'Conveyor stopped. Finish and power its source.';
        else if (farm) {
          const crop = machineData(save, farm.id);
          status = crop.fibre > 0 ? 'Fibre ready. Waiting for the conveyor.'
            : bedsOf(crop).some(b => b?.crop === 'fibre') ? `Waiting for kelp harvest · ${Math.floor(crop.press * 100)}% grown`
            : 'Plant fibre in the connected farm.';
        }
      }
      const rate = FEEDER_RATE * m * layout.powerRate(p.id);
      if (!save.lines.some(l => l.from === p.id && l.kind === 'pipe'))
        out.push('<span class="why">No feed pipe. Connect the feeder to a tank to deliver mash.</span>');
      out.push(`<span class="${state === 'running' || state === 'full' ? 'ok' : 'why'}">${status}</span>`);
      if (this.isTouch()) out.push(`<span class="rate">Hopper ${md.fibre}/${HOPPER_CAP} · Mash ${Math.round(md.mash)}/${FEEDER_MASH_CAP} L</span>`);
      else out.push(
        `<span class="rate">${pieceCode(layout, p)} presses up to ${fmt(rate)} kelp fibre/min → ${fmt(rate * MASH_PER_FIBRE)} L/min${whorlNote} · hopper ${Math.floor(md.fibre)}/${HOPPER_CAP} · mash ${Math.round(md.mash)}/${FEEDER_MASH_CAP} L</span>`,
      );
    } else if (p.kind === 'press') {
      const md = machineData(save, p.id);
      const state = factory.pressState.get(p.id);
      const rate = PRESS_RATE * m * layout.powerRate(p.id);
      out.push(`<span class="${state === 'running' || state === 'full' ? 'ok' : 'why'}">${pressStatus(state, save, p.id)}</span>`);
      out.push(
        `<span class="rate">${pieceCode(layout, p)} · 2 scrap + 1 copper → 1 plating · up to ${fmt(rate)}/min${whorlNote} · hopper ${md.scrap ?? 0}/${PRESS_SCRAP_CAP} scrap, ${
          md.copper ?? 0
        }/${PRESS_COPPER_CAP} copper · rack ${md.plate ?? 0}/${PRESS_PLATE_CAP}${state === 'running' ? ` · next ${Math.round(md.press * 100)}%` : ''}</span>`,
      );
    } else if (isTankKind(p.kind)) {
      const td = save.tankData[String(p.id)];
      const cs = creaturesIn(save, p.id).filter((c) => c.stage !== 'egg');
      const eat = cs.length * mashPerCreature(HUNGER_RATE) * m;
      let make = 0;
      const kinds = new Set<string>();
      for (const c of cs) {
        const r = makeRate(save, layout, c).perMin;
        if (r > 0) {
          make += r;
          kinds.add(SPECIES[c.species].makes === 'fibre' ? 'kelp fibre' : SPECIES[c.species].makes);
        }
      }
      const pipes = save.lines.filter((l) => l.kind === 'pipe' && l.to === p.id).length;
      const belt = save.lines.some((l) => l.kind === 'belt' && l.from === p.id);
      const tray = trayCount(td);
      out.push(
        `<span class="rate">Tank ${tankNumber(layout, p.id)}: ${cs.length} creature${cs.length === 1 ? '' : 's'} · ${
          pipes ? `${pipes} feed pipe${pipes === 1 ? '' : 's'} · trough ${Math.round(td?.mash ?? 0)}/${TROUGH_CAP} L · needs ${fmt(eat)} L/min` : 'fed by hand (no feed pipe)'
        } · makes ${make > 0 ? `${fmt(make)}/min ${[...kinds].join(' + ')}` : 'nothing yet'}${whorlNote}</span>`,
      );
      out.push(
        `<span class="${tray >= TRAY_CAP ? 'why' : 'rate'}">Output tray ${tray}/${TRAY_CAP}${
          belt ? ' · a conveyor carries it off' : ' · no conveyor out: swim up to take it, or tap Conveyor to…'
        }${tray >= TRAY_CAP ? belt ? ' · full, new output can ship if there is room' : ' · full, making paused' : ''}</span>`,
      );
      const stuck = stuckInTray(save, layout, p.id);
      if (stuck.length)
        out.push(
          `<span class="why">No conveyor here takes its ${stuck.map((k) => MATERIALS[k].name.toLowerCase()).join(' or ')}: run another conveyor from this tank to a storage pod</span>`,
        );
    } else if (isStoreKind(p.kind)) {
      if (p.kind === 'sorter') out.push('<span class="rate">Tap Routes to set priorities and reserves. Direct machine belts take priority over incoming storage.</span>');
      const total = MATERIAL_ORDER.reduce((a, k) => a + save.stored[k], 0);
      out.push(`<span class="rate">Base storage ${total}/${this.deps.capacity()}</span>`);
    }
    if (!this.isTouch() && (ins.length || outs.length)) out.push(`<span class="rate">Lines: ${[...ins, ...outs].join(', ')}</span>`);
    if (PIECES[p.kind].whorls && fitted) out.push(`<span class="rate">${fitted} Echo whorl${fitted > 1 ? 's' : ''} fitted: works ×${m}, and uses its inputs ×${m}</span>`);
    return out.join('');
  }

  refresh(): void {
    // While a line is being drawn, phones put the card bar away to show more of the base (style.css).
    document.body.classList.toggle('build-linking', this.active && !!this.link);
    requestAnimationFrame(() => this.updateArrows());
    const { save, layout, factory } = this.deps;
    if (this.selected && !layout.pieces.includes(this.selected)) this.selected = layout.pieces.find((p) => p.id === this.selected!.id) ?? null;
    if (this.selectedLine !== null && !save.lines.some((l) => l.id === this.selectedLine)) this.selectedLine = null;
    if (this.link && !this.linkAnchor()) this.link = null;
    const have = available(save.bag, save.stored);
    for (const [kind, card] of this.cards) {
      const def = PIECES[kind];
      // Milestone 7 part 2: pieces with a blueprint only show once the Lab has decoded it.
      card.hidden = !!def.blueprint && !save.blueprints.includes(def.blueprint);
      card.classList.toggle('tab-off', this.tab !== 'all' && TAB_OF[kind] !== this.tab);
      const price = pieceCost(kind, save);
      const afford = canAfford(price.cost, save.bag, save.stored);
      const cost = MATERIAL_ORDER.filter((k) => price.cost[k])
        .map((k) => {
          const need = price.cost[k]!;
          return `<span class="cost ${have[k] >= need ? '' : 'short'}">${MATERIAL_ICONS[k]}${have[k]}/${need}</span>`;
        })
        .join('');
      const recon = price.recon ? `<small class="recon" title="${RECON_NOTE}">Kestrel parts · was ${costKg(def.cost)} kg</small>` : '';
      const html = `${PIECE_ICONS[kind]}<div><b>${def.name}</b><div class="costs">${cost}<span class="time">${def.buildTime} s</span></div>${recon}</div>`;
      if (card.innerHTML !== html) card.innerHTML = html;
      card.classList.toggle('short', !afford);
      card.setAttribute('aria-pressed', String(this.ghost?.kind === kind));
    }
    for (const [id, t] of this.tabBtns) {
      t.setAttribute('aria-selected', String(id === this.tab));
      t.classList.toggle('on', id === this.tab);
    }
    const g = this.ghost;
    const drone = this.deps.droneReady();
    const link = this.link;
    const { from: linkFrom, to: linkTo } = this.linkEnds();
    const linkAnchor = this.linkAnchor();
    let linkCost: Partial<Record<MaterialId, number>> = {};
    let linkCells = 0;
    if (link && linkFrom && linkTo) {
      linkCells = lineRoute(linkFrom, linkTo, link.kind, newLineLane(save, this.deps.layout, link.kind, linkFrom, linkTo)).cells;
      linkCost = lineCost(link.kind, linkCells, link.tier);
    }
    if (link) {
      this.reason = !linkFrom || !linkTo
        ? 'No far end yet'
        : linkProblem(save, layout, link.kind, linkFrom, linkTo) ??
          (MATERIAL_ORDER.some((k) => have[k] < (linkCost[k] ?? 0)) ? `Need more ${MATERIAL_ORDER.filter((k) => have[k] < (linkCost[k] ?? 0)).map((k) => MATERIALS[k].plural.toLowerCase()).join(' and ')}` : null);
    } else this.reason = g ? (drone ? layout.check(g) : 'Needs the build drone first (lost by the survey sled wreck)') : null;
    if (g && !this.reason && !canAfford(pieceCost(g.kind, save).cost, save.bag, save.stored)) {
      const missing = missingFor(pieceCost(g.kind, save).cost, save.bag, save.stored).map((k) => MATERIALS[k].plural.toLowerCase());
      this.reason = `Need more ${missing.join(' and ')}`;
      // P13k: say where quartz is. These are the real spawn spots (src/world/pickups.ts), measured from the Kestrel buoy.
      if (missing.includes('quartz')) this.reason += '. Quartz is pale crystal on the reef rock: about 7 m west of the buoy, or 18 m and 30 m east along the reef.';
    }
    const sel = this.selected;
    const ports = sel ? PIECES[sel.kind].ports : undefined;
    this.placeBtn.hidden = !g && !link;
    this.placeBtn.disabled = !!this.reason;
    this.rotateBtn.hidden = !g || PIECES[g.kind].shapes.length < 2;
    this.removeBtn.hidden = (!sel && this.selectedLine === null) || !!g || !!link;
    this.removeBtn.textContent = Date.now() - this.removeArmed < 3000 ? 'Tap again to remove' : 'Remove';
    this.removeBtn.classList.toggle('armed', Date.now() - this.removeArmed < 3000);
    this.cancelBtn.setAttribute('aria-label', g ? 'Put the piece back' : link ? 'Stop drawing the line' : 'Close build mode');
    const showTools = !!sel && !g && !link;
    this.sortBtn.hidden = !(showTools && sel.kind === 'sorter' && isDone(sel));
    this.beltBtn.hidden = !(showTools && ports?.beltOut);
    this.pipeBtn.hidden = !(showTools && ports?.pipeOut);
    this.beltInBtn.hidden = !(showTools && ports?.beltIn);
    this.pipeInBtn.hidden = !(showTools && ports?.pipeIn);
    // Tier switch while drawing (shown once a higher tier can be afforded or exists).
    const tiers = link ? LINES[link.kind].tiers : [];
    this.tierBtn.hidden = !link || !this.tierUnlocked(link.kind, 2);
    if (link) {
      const html = tiers.map((t, i) => `<b class="${i + 1 === link.tier ? 'on' : ''}">${t.code}</b>`).join('');
      if (this.tierBtn.innerHTML !== html) this.tierBtn.innerHTML = html;
      this.tierBtn.setAttribute('aria-label', `Line tier: ${tiers[link.tier - 1].code}. Tap to switch.`);
    }
    // Upgrade a selected line.
    const selLine = this.selectedLine !== null ? save.lines.find((q) => q.id === this.selectedLine) : undefined;
    const canUp = !!selLine && !g && !link && tierOf(selLine) < LINES[selLine.kind].tiers.length;
    this.upgradeBtn.hidden = !canUp;
    if (selLine && canUp) {
      const cost = upgradeCost(selLine.kind, this.lineCells(selLine), tierOf(selLine));
      const next = tierDef(selLine.kind, tierOf(selLine) + 1);
      const html = `<span>Upgrade to ${next.code}</span>${MATERIAL_ORDER.filter((k) => cost[k])
        .map((k) => `<span class="cost ${have[k] >= cost[k]! ? '' : 'short'}">${MATERIAL_ICONS[k]}${cost[k]}</span>`)
        .join('')}`;
      if (this.upgradeBtn.innerHTML !== html) this.upgradeBtn.innerHTML = html;
    }
    this.ratesBtn.hidden = !layout.pieces.length || !!g || !!link;
    const canWhorl = showTools && !!sel && !!PIECES[sel.kind].whorls && isDone(sel) && (save.whorls.length > 0 || !!save.fitted[String(sel.id)]);
    const fittedHere = sel ? save.fitted[String(sel.id)] ?? 0 : 0;
    this.whorlAddBtn.hidden = !canWhorl || fittedHere >= WHORLS_PER_PIECE || whorlsFree(save) === 0;
    this.whorlTakeBtn.hidden = !canWhorl || fittedHere === 0;
    const free = whorlsFree(save);
    this.whorlAddBtn.innerHTML = `${WHORL_ICON}<span>Fit whorl (${free} spare)</span>`;
    this.whorlTakeBtn.innerHTML = `${WHORL_ICON}<span>Take out whorl</span>`;

    let text = '';
    if (link && linkAnchor) {
      const def = LINES[link.kind];
      const td = tierDef(link.kind, link.tier);
      const costTxt = MATERIAL_ORDER.filter((k) => linkCost[k])
        .map((k) => `<span class="cost ${have[k] >= linkCost[k]! ? '' : 'short'}">${MATERIAL_ICONS[k]}${linkCost[k]}</span>`)
        .join(' ');
      const aName = `${PIECES[linkAnchor.kind].name.toLowerCase()} (${pieceCode(layout, linkAnchor)})`;
      text = `<b>${td.code} ${def.name.toLowerCase()}</b> (${def.carries}, up to ${td.rate} ${def.unit}) ${link.anchor === 'from' ? 'from' : 'into'} the ${aName}.`;
      if (linkFrom && linkTo) {
        const other = link.anchor === 'from' ? linkTo : linkFrom;
        text += ` ${link.anchor === 'from' ? 'To' : 'From'} the ${PIECES[other.kind].name.toLowerCase()} (${pieceCode(layout, other)}): ${linkCells} cell${linkCells > 1 ? 's' : ''} · ${costTxt}`;
      }
      const touch = this.isTouch();
      text +=
        !linkFrom || !linkTo
          ? this.hoverWhy
            ? `<span class="why">${this.hoverWhy}</span>`
            : this.portDrag
              ? `<span class="ok">Drag onto a piece that lights up${touch ? ' (near it is close enough; the view pans at the edges)' : ''}</span>`
              : `<span class="ok">${touch ? 'Tap' : 'Click'} a piece that lights up, or drag from the marker. ${touch ? 'Tap' : 'Click'} empty water to cancel.</span>`
          : this.reason
            ? `<span class="why">${this.reason}</span>`
            : this.portDrag
              ? '<span class="ok">Let go to connect (no welding needed)</span>'
              : '<span class="ok">Tap ✓ to build it (no welding needed)</span>';
      if ((!linkFrom || !linkTo) && !this.dropTargets().length)
        text += `<span class="why">Nothing here can ${link.anchor === 'from' ? 'take it' : 'feed it'} yet.</span>`;
      // The pieces it can go to, nearest first, by name: tap one instead of hunting for it.
      if (!this.portDrag) {
        const ac = pieceRect(linkAnchor);
        const chosen = this.linkOther();
        const chips = this.dropTargets()
          .map((t) => {
            const r = pieceRect(t.piece);
            return { t, d: Math.hypot(r.x + r.w / 2 - (ac.x + ac.w / 2), r.y + r.h / 2 - (ac.y + ac.h / 2)) };
          })
          .sort((p, q) => p.d - q.d)
          .slice(0, 8)
          .map(({ t }) => {
            const from = t.anchor === 'from' ? linkAnchor : t.piece;
            const to = t.anchor === 'from' ? t.piece : linkAnchor;
            const cells = lineRoute(from, to, link.kind, newLineLane(save, layout, link.kind, from, to)).cells;
            return `<button type="button" class="link-target${chosen === t.piece.id ? ' on' : ''}" data-link-target="${t.piece.id}">${pieceCode(layout, t.piece)} · ${PIECES[t.piece.kind].name} · ${cells} cell${cells > 1 ? 's' : ''}</button>`;
          })
          .join('');
        if (chips) text += `<div class="link-targets">${chips}</div>`;
      }
    } else if (g) {
      text = `<b>${PIECES[g.kind].name}</b>: ${PIECES[g.kind].job}${POWER_MAKE[g.kind] ? ` <span class="rate">Makes ${POWER_MAKE[g.kind]} W</span>` : POWER_DRAW[g.kind] ? ` <span class="rate">Draws ${POWER_DRAW[g.kind]} W</span>` : ''}`;
      if (!layout.check(g)) {
        const p = layout.placementPower(g, save.nextPieceId);
        const side = { L: 'Left', R: 'Right', U: 'Top', D: 'Bottom' };
        const joins = p.joins.map(j => `${side[j.dir]} → ${pieceCode(layout, j.other)}${isDone(j.other) ? '' : ' (frame)'}`);
        const balance = p.make === 0 ? (p.draw ? `No supply · ${p.draw} W needed` : 'No power source')
          : p.margin < 0 ? `${-p.margin} W short · ${Math.round(100 * p.make / p.draw)}% speed`
          : `${p.margin} W spare`;
        text = `<b>${PIECES[g.kind].name}</b> · ${joins.join(' · ') || 'First piece'}
          <span class="${p.make && p.margin >= 0 && !p.idle ? 'ok' : 'why'}">After welding · ${p.idle ? 'Turbine limit reached · ' : ''}${balance}</span>`;
      }
      if (pieceCost(g.kind, save).recon) text += `<span class="ok">${RECON_NOTE}</span>`;
      if (this.reason) text += `<span class="why">${this.reason}</span>`;
      else text += '<span class="rate">✓ Place frame</span>';
    } else if (this.selectedLine !== null) {
      const l = save.lines.find((q) => q.id === this.selectedLine)!;
      const def = LINES[l.kind];
      const a = this.piece(l.from);
      const b = this.piece(l.to);
      const fl = factory.flows.get(l.id);
      const rate = fl?.rate ?? 0;
      const cap = lineRate(l);
      const what = l.kind === 'belt' ? (fl?.item ? MATERIALS[fl.item].name.toLowerCase() : 'nothing yet') : 'feed mash';
      const maxed = (fl?.busy ?? 0) > 0.8 && rate > cap * 0.75;
      text = `<b>${lineCode(l)} ${def.name.toLowerCase()}</b>: ${a ? pieceCode(layout, a) : '?'} → ${b ? pieceCode(layout, b) : '?'}<span class="rate">Moving ${fmt(rate)} ${
        l.kind === 'belt' ? 'items' : 'L'
      }/min (${what}) · can carry ${cap} ${def.unit} (${Math.round((rate / cap) * 100)}% used)</span>${
        maxed && tierOf(l) < def.tiers.length ? `<span class="why">Running flat out: upgrading to ${tierDef(l.kind, tierOf(l) + 1).code} would move more</span>` : ''
      }`;
    } else if (sel && !isDone(sel)) {
      const pct = Math.floor((sel.progress ?? 0) * 100);
      const left = Math.ceil((1 - (sel.progress ?? 0)) * PIECES[sel.kind].buildTime);
      const busy = this.deps.welding();
      text = `<b>${PIECES[sel.kind].name} frame</b>: ${PIECES[sel.kind].job}<span class="${busy?.id === sel.id ? 'ok' : 'why'}">${
        busy?.id === sel.id ? `Drone welding: ${pct}% · about ${left} s left` : `Waiting for the drone · ${pct}% welded`
      }</span>`;
    } else if (sel) {
      const details = this.pieceDetails(sel);
      const job = this.isTouch() && (details || !layout.powered.has(sel.id)) ? '' : ': ' + PIECES[sel.kind].job;
      text = `<b>${PIECES[sel.kind].name}</b>${job}${this.powerNote(sel)}${details}`;
    } else if (!drone) {
      text = `Plan freely, but nothing can be built yet.<span class="why">${NO_DRONE}</span>`;
    } else if (!layout.pieces.length) {
      text = 'Pick a piece below. Start with a <b>Dome habitat</b> and a <b>Current turbine</b> side by side; their collars join. The drone welds each frame.';
    } else {
      const unpowered = layout.pieces.filter((p) => isDone(p) && !layout.powered.has(p.id)).length;
      const frames = layout.frames().length;
      text = `Pick a piece to add, or tap a piece or line to select it. ${
        document.body.classList.contains('touch') ? 'Drag to look around, pinch to zoom.' : 'Drag or WASD to look around, wheel to zoom, F to fit.'
      }${frames ? `<span class="ok">${frames} frame${frames > 1 ? 's' : ''} waiting for the drone</span>` : ''}${
        unpowered ? `<span class="why">${unpowered} piece${unpowered > 1 ? 's have' : ' has'} no power</span>` : ''
      }${layout.nets.some((n) => n.rate < 1) ? '<span class="why">Short of power: machines run slower. Add a power source (tap one to see its watts).</span>' : ''}`;
    }
    if (!this.link && !g && drone) text += this.lineGuide();
    if (this.info.innerHTML !== text) this.info.innerHTML = text;
    // Milestone 12: the power meter in the title.
    const tot = layout.powerTotals();
    const short = layout.nets.some((n) => n.rate < 1);
    const title = `Building · ${layout.nets.length > 1 ? 'All grids' : 'Kestrel site'} <span class="pw${short ? ' short' : ''}">⚡ ${tot.draw} / ${tot.make} W</span>`;
    if (this.titleEl.innerHTML !== title) this.titleEl.innerHTML = title;
  }

  /** After milestone 12: the first time a port marker is used, say how lines work. */
  private markTip(): void {
    const { save } = this.deps;
    if (save.tips.includes('portdrag')) return;
    save.tips.push('portdrag');
    this.deps.toast('Drag to a piece that lights up and let go to connect. Amber markers are conveyors (solid items), teal ones are feed pipes (mash). ▲ sends out, ▼ takes in.', 'big');
  }

  /**
   * After milestone 12: a short first-time guide to lines, shown once the base
   * has pieces that can be joined. Each step shows until it is done.
   */
  lineGuide(): string {
    const { save, layout } = this.deps;
    if (save.tips.includes('lineguide-done')) return '';
    const done = (k: PieceKind) => layout.pieces.some((p) => p.kind === k && isDone(p));
    const has = (kind: LineKind, a: (k: PieceKind) => boolean, b: (k: PieceKind) => boolean) =>
      save.lines.some((l) => {
        const f = this.piece(l.from);
        const t = this.piece(l.to);
        return l.kind === kind && !!f && !!t && a(f.kind) && b(t.kind);
      });
    if (!done('feeder') || !done('storage') || !layout.pieces.some((p) => isTankKind(p.kind) && isDone(p))) return '';
    const steps = [
      { ok: has('belt', isStoreKind, (k) => k === 'feeder'), text: 'Drag from the storage pod\'s amber ▲ marker to the auto feeder: a conveyor carries kelp fibre to it.' },
      { ok: has('pipe', (k) => k === 'feeder', isTankKind), text: 'Drag from the auto feeder\'s teal ▲ marker to the Sanctuary tank: a feed pipe fills its trough with mash.' },
      { ok: has('belt', isTankKind, isStoreKind), text: 'Drag from the tank\'s amber ▲ marker to storage: what its creatures make is carried away.' },
    ];
    const i = steps.findIndex((st) => !st.ok);
    if (i < 0) {
      save.tips.push('lineguide-done');
      this.deps.toast('Your first production line is running: fibre to the feeder, mash to the tank, and what the creatures make back to storage. Tap a line to see its rate.', 'big');
      return '';
    }
    return `<span class="guide">Lines ${i + 1}/3: ${steps[i].text}</span>`;
  }

  /** One line about a finished piece's power. */
  private powerNote(sel: Placed): string {
    const layout = this.deps.layout;
    const net = layout.netFor(sel.id);

    if (layout.idleTurbine(sel)) return `<span class="why">Idle: the Kestrel current only drives ${TURBINE_LIMIT} turbines. Build a core generator for more power.</span>`;
    if (!net) {
      const waiting = layout.pieces.some(p => !isDone(p) && layout.links.get(sel.id)?.includes(p.id));
      return waiting ? '<span class="why">No power. An unfinished collar cannot carry power until welded.</span>'
        : '<span class="why">No power. Connect this grid to a working generator.</span>';
    }
    const make = POWER_MAKE[sel.kind];
    if (this.isTouch() && net.rate === 1) return ` · ${net.make - net.draw} W spare on this grid`;
    const own = make ? `Makes ${make} W · ` : POWER_DRAW[sel.kind] ? `Draws ${POWER_DRAW[sel.kind]} W · ` : '';
    if (net.rate < 1)
      return `<span class="why">${own}Short of power: this network draws ${net.draw} W but makes ${net.make} W, so its machines run at ${Math.round(net.rate * 100)}% speed</span>`;
    return `<span class="ok">${own}This grid · ${net.make - net.draw} W spare (${net.draw} of ${net.make} W used)</span>`;
  }
}

/** A rate for the readouts: 0.25, 1.5, 12. */
function fmt(n: number): string {
  if (n === 0) return '0';
  if (n < 1) return n.toFixed(2).replace(/0$/, '');
  if (n < 10) return n.toFixed(1).replace(/\.0$/, '');
  return String(Math.round(n));
}
