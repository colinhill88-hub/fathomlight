import { Container, Graphics, MeshPlane, Sprite, Text, type Texture } from 'pixi.js';
import { HousingHull } from './housingHull';
import type { Light } from '../fx/lighting';
import { europaArt, type EuropaArtKey } from '../art/europaArt';
import { materialFill } from '../art/worldArt';
import { getPropArt } from '../art/propArt';
import { T, type InteriorAct, type InteriorHooks } from './interior';
import type { OceanRegistration, OceanSource } from './oceanCapture';
import { paintedWall } from './detail';
import { drawBellwing } from '../scene/bellwing';
import { drawEel, drawSnail } from '../scene/ventLife';
import { Creature3D } from '../actors/creature3d';
import { familyDeck } from './baselevel';
import type { Base3D } from '../scene/base3d';
import {
  BASE_CELL,
  BASE_KINDS,
  BASE_X0,
  BASE_Y0,
  EUROPA_MAT,
  EUROPA_MODULES,
  EUROPA_PART,
  EUROPA_PARTS,
  HAB_CELLS,
  ROOM_MAKES,
  calfFed,
  type BaseKind,
  type BasePiece,
  type EuropaModuleId,
  type TankSpecies,
} from '../game/europa';
import { viewHasWork, type EuropaRoomView, type EuropaView } from '../game/europaRooms';
import type { SaveData } from '../game/state';
import { destroyTree } from '../scene/destroyTree';

/**
 * The Europa base on foot (stage 2, Colin, Nov 28, 2026: "yes, walk inside"). The same walker and
 * tile engine as Earth's base (src/interior/interior.ts, style 'base'), with a map built from the
 * hab and the pieces on the Europa grid (src/game/europa.ts):
 *
 *  - one grid cell becomes 8 × 6 tiles, as on Earth;
 *  - the hab is a two-level room (its console, Linnea's jar, and its moon pool, the way out);
 *  - rooms side by side get a doorway at floor level; rooms above and below get a ladder;
 *  - two-cell-tall pieces (the hab, the tank room) have a grating floor between their levels;
 *  - a frame KD-1 is still welding is not a room yet.
 *
 * The fittings stand in their rooms: the workshops and growing rooms along the floor, the cold
 * tank on the tank room's upper level and its extension below, the calf in the moon pool.
 */

export const CW = 8;
export const CH = 6;
const M = 3;

type RoomKind = BaseKind | 'hab';
export interface EuropaRoom {
  kind: RoomKind;
  piece: BasePiece | null;
  gx: number;
  gy: number;
  w: number;
  h: number;
  /** Top-left tile (the hull) and size in tiles. */
  tx0: number;
  ty0: number;
  tw: number;
  th: number;
}

export interface EuropaLevel {
  map: string[];
  rooms: EuropaRoom[];
  signature: string;
  spawn: { x: number; y: number };
  /** Where the level sits in the world (level units to world units), for the ocean around the hull. */
  exterior: OceanRegistration;
  /** Doorways between rooms side by side (the x of the joint, the floor's row) and ladders between rooms stacked (the x, the lower room's top), for the hull's joints. */
  doors: { x: number; floorTy: number }[];
  ladders: { x: number; y: number }[];
}

export const europaBaseSignature = (save: SaveData): string =>
  (save.europa?.base?.pieces ?? [])
    .filter((p) => p.progress === undefined)
    .map((p) => `${p.id}:${p.kind}:${p.gx},${p.gy}`)
    .join('|');

export function buildEuropaLevel(save: SaveData): EuropaLevel {
  const built = (save.europa?.base?.pieces ?? []).filter((p) => p.progress === undefined);
  const units: Omit<EuropaRoom, 'tx0' | 'ty0' | 'tw' | 'th'>[] = [
    { kind: 'hab', piece: null, gx: HAB_CELLS.c0, gy: HAB_CELLS.r0, w: HAB_CELLS.c1 - HAB_CELLS.c0 + 1, h: HAB_CELLS.r1 - HAB_CELLS.r0 + 1 },
    ...built.map((p) => ({ kind: p.kind, piece: p, gx: p.gx, gy: p.gy, w: BASE_KINDS[p.kind].w, h: BASE_KINDS[p.kind].h })),
  ];
  const gx0 = Math.min(...units.map((u) => u.gx));
  const gx1 = Math.max(...units.map((u) => u.gx + u.w));
  const gy0 = Math.min(...units.map((u) => u.gy));
  const gy1 = Math.max(...units.map((u) => u.gy + u.h));
  const W = (gx1 - gx0) * CW + M * 2;
  const H = (gy1 - gy0) * CH + M * 2;
  const m: string[][] = [];
  for (let y = 0; y < H; y++) m.push(new Array(W).fill('X'));
  const col = (gx: number) => (gx - gx0) * CW + M;
  const row = (gy: number) => (gy - gy0) * CH + M;
  const set = (tx: number, ty: number, c: string) => {
    if (ty >= 0 && ty < H && tx >= 0 && tx < W) m[ty][tx] = c;
  };
  const rooms: EuropaRoom[] = units.map((u) => ({ ...u, tx0: col(u.gx), ty0: row(u.gy), tw: u.w * CW, th: u.h * CH }));
  for (const r of rooms) {
    for (let ty = r.ty0; ty < r.ty0 + r.th; ty++) for (let tx = r.tx0; tx < r.tx0 + r.tw; tx++) set(tx, ty, '#');
    for (let ty = r.ty0 + 1; ty < r.ty0 + r.th - 1; ty++) for (let tx = r.tx0 + 1; tx < r.tx0 + r.tw - 1; tx++) set(tx, ty, ' ');
    // A grating floor on each upper level, and a ladder up the left side to it.
    for (let k = 1; k < r.h; k++) for (let tx = r.tx0 + 1; tx < r.tx0 + r.tw - 1; tx++) set(tx, r.ty0 + k * CH - 1, '=');
    if (r.h > 1) for (let ty = r.ty0 + CH - 1; ty < r.ty0 + r.th - 1; ty++) set(r.tx0 + 2, ty, 'H');
  }
  // Which room holds a cell.
  const at = (gx: number, gy: number) => rooms.find((r) => gx >= r.gx && gx < r.gx + r.w && gy >= r.gy && gy < r.gy + r.h);
  const doors: EuropaLevel['doors'] = [];
  const ladders: EuropaLevel['ladders'] = [];
  for (const r of rooms)
    for (let i = 0; i < r.w; i++)
      for (let j = 0; j < r.h; j++) {
        const gx = r.gx + i;
        const gy = r.gy + j;
        // A doorway into the room to the east (each pair once).
        const east = at(gx + 1, gy);
        if (east && east !== r) {
          const floorTy = row(gy) + CH - 1;
          for (const tx of [col(gx) + CW - 1, col(gx + 1)]) for (let ty = floorTy - 3; ty < floorTy; ty++) set(tx, ty, ' ');
          doors.push({ x: col(gx + 1) * T, floorTy });
        }
        // A ladder down into the room below.
        const below = at(gx, gy + 1);
        if (below && below !== r) {
          const lx = col(gx) + CW / 2;
          const floorTy = row(gy) + CH - 1;
          set(lx, floorTy, 'H');
          ladders.push({ x: lx * T + T / 2, y: row(gy + 1) * T });
          for (let ty = row(gy + 1); ty < row(gy + 1) + CH - 1; ty++) set(lx, ty, 'H');
        }
      }
  const hab = rooms[0];
  const spawn = { x: (hab.tx0 + hab.tw / 2 + 3) * T, y: (hab.ty0 + hab.th - 1) * T };
  // One cell is CW x CH tiles inside, and BASE_CELL square outside.
  const sx = BASE_CELL / (CW * T);
  const sy = BASE_CELL / (CH * T);
  const exterior = { x: BASE_X0 + gx0 * BASE_CELL - M * T * sx, y: BASE_Y0 + gy0 * BASE_CELL - M * T * sy, sx, sy };
  return { map: m.map((l) => l.join('')), rooms, signature: europaBaseSignature(save), spawn, exterior, doors, ladders };
}

/** What the rooms ask of the game. */
export interface EuropaBaseCtx {
  save(): SaveData;
  art(): Partial<Record<EuropaArtKey, Texture>> | undefined;
  /** Open the hab console, Linnea's lines, or one room's controls. */
  openPanel(view: EuropaView): void;
  openTank(): void;
  /** Out into the water, by the hab's moon pool or the moon pool room's. */
  exit(via: 'hab' | 'moonpool'): void;
  /** The ocean around the hull, captured from the Europa scene (as Earth's base does). */
  oceanSurround?: (registration: OceanRegistration) => OceanSource;
  /** The base in 3D (base3d.ts), shared with the scene outside, its model brought up to date. */
  base3d?: () => Base3D | null;
}

interface Station {
  x0: number;
  x1: number;
  /** Floor y (the walker's feet). */
  y: number;
  act: () => InteriorAct | string | null;
}

const HAB_WALL = 0x5a4632;
const WALLS: Record<RoomKind, number> = {
  hab: HAB_WALL,
  corridor: 0x3e4a52,
  workshop: 0x5a4430,
  greenhouse: 0x3c5038,
  tankroom: 0x2e4a5a,
  moonpool: 0x2c4450,
};

/** One floor's height in level units (the walker's feet to the ceiling). */
const FLOOR_H = (CH - 2) * T;

export class EuropaBaseHooks implements InteriorHooks {
  readonly style = 'base' as const;
  readonly spawn: { x: number; y: number };
  private readonly stations: Station[] = [];
  private readonly sprites = new Container();
  /** The hull round the rooms, drawn as on Earth (Colin, Nov 29, 2026: more consistent than the cropped paintings). */
  readonly housingHull: HousingHull;
  private readonly swimmers = new Container();
  private tankBox: { x0: number; x1: number; y0: number; y1: number } | null = null;
  private calfSprite: Sprite | Graphics | null = null;
  private calfBox: { x: number; y: number; w: number } | null = null;
  /** The warm tank's glass (its snails and eels swim in it). */
  private warmBox: { x0: number; x1: number; y0: number; y1: number } | null = null;
  /** Linnea's jar upstairs in the hab, so the real painted Linnea swims around live inside it! */
  private jarBox: { x: number; y: number; rx: number; ry: number } | null = null;
  private linnea: { box: Container; mesh: MeshPlane; rest: Float32Array; c3: Creature3D | null } | null = null;
  private readonly warmLife = new Container();
  private swimSig = '';
  /** The tanks' creatures in 3D (creature3d.ts), standing in for their paintings once loaded. */
  private readonly swim3d = new Map<Container, { c3: Creature3D; w: number; walk: boolean }>();
  private readonly warm3d: Creature3D[] = [];
  private readonly warm3dLayer = new Container();
  private warmSig = '';
  private readonly extra: Light[] = [];
  /** The ocean outside, seen around the rooms (Colin, Nov 29, 2026: "we need to be able to see the ocean outside the base when you're standing inside"). */
  readonly oceanSurround?: Sprite;
  private readonly surroundSource?: OceanSource;

  /**
   * The rooms in 3D (Colin, Dec 5, 2026: "work seamlessly inside and out"): the same model as
   * outside, its near half cut away, so the doorways are its collars and the ladders run up its
   * hatches. Decided on the way in (the walls are drawn once): until the kit has loaded, the
   * paintings stay.
   */
  readonly backdrop3d?: Container;
  private readonly use3d: boolean;

  constructor(readonly level: EuropaLevel, private readonly ctx: EuropaBaseCtx) {
    this.spawn = level.spawn;
    this.use3d = !!ctx.base3d?.()?.ready;
    if (this.use3d) this.backdrop3d = new Container({ label: 'the rooms in 3D' });
    this.surroundSource = ctx.oceanSurround?.(level.exterior);
    if (this.surroundSource) this.oceanSurround = new Sprite({ label: 'Europa outside the hull' });
    this.housingHull = HousingHull.forRooms(level.rooms, level.doors, level.ladders, T);
    for (const r of level.rooms) this.plan(r);
  }

  /** Where the walker stands on a room's ground floor (and upper floor, for two-level rooms). */
  private floorY(r: EuropaRoom, level = 0): number {
    return (r.ty0 + r.th - 1 - level * CH) * T;
  }
  private span(r: EuropaRoom): { x0: number; x1: number } {
    return { x0: (r.tx0 + 1) * T, x1: (r.tx0 + r.tw - 1) * T };
  }
  /** The room exit back into the water. */
  exitPoint(via: 'hab' | 'moonpool'): { x: number; y: number } | null {
    const r = this.level.rooms.find((q) => q.kind === via);
    if (!r) return null;
    return { x: (r.tx0 + r.tw / 2) * T, y: this.floorY(r) };
  }

  /** The stations along each room's floors: what Kestrel can use where. */
  private plan(r: EuropaRoom): void {
    const save = () => this.ctx.save();
    const { x0, x1 } = this.span(r);
    const w = x1 - x0;
    if (r.kind === 'hab') {
      const y = this.floorY(r);
      // The console on the west side, the moon pool in the middle, Linnea's jar upstairs.
      this.stations.push({ x0: x0 + w * 0.08, x1: x0 + w * 0.38, y, act: () => ({ key: 'eu-console', label: 'Use the hab console (stores, base, supply line)', seconds: 0.4, done: () => this.ctx.openPanel('hab') }) });
      this.stations.push({ x0: x0 + w * 0.42, x1: x0 + w * 0.6, y, act: () => ({ key: 'eu-out', label: 'Dive out through the hab’s moon pool', seconds: 0.6, done: () => this.ctx.exit('hab') }) });
      this.stations.push({ x0: x0 + w * 0.55, x1: x0 + w * 0.95, y: this.floorY(r, 1), act: () => ({ key: 'eu-linnea', label: 'Talk to Linnea', seconds: 0.4, done: () => this.ctx.openPanel('linnea') }) });
      return;
    }
    const holds = BASE_KINDS[r.kind as BaseKind].holds;
    if (r.kind === 'tankroom') {
      // The upper level: the direct view of the tank once there is one. The lower level, and the room before the tank, open the room's controls.
      this.stations.push({
        x0: x0 + w * 0.35,
        x1: x1,
        y: this.floorY(r, 1),
        act: () => (save().europa?.built.includes('tank') ? { key: 'eu-tank', label: 'Look into the cold tank', seconds: 0.4, done: () => this.ctx.openTank() } : this.roomAct('tankroom', 'tank')),
      });
      this.stations.push({ x0: x0 + w * 0.35, x1: x1, y: this.floorY(r, 0), act: () => this.roomAct('tankroom', 'bigtank', 'Use the tank room (care, tray, let one go)') });
      return;
    }
    if (r.kind === 'moonpool') {
      const y = this.floorY(r);
      this.stations.push({
        x0: x0 + w * 0.05,
        x1: x0 + w * 0.3,
        y,
        act: () => {
          const s = save();
          const c = s.europa?.built.includes('pen') ? s.europa.ray?.calf : undefined;
          const note = c?.stage === 'calf' ? `the calf is fed ${Math.round(calfFed(s) * 100)}%` : c?.stage === 'egg' ? `the egg case is ${Math.floor(c.growth * 100)}% to hatching` : c?.stage === 'grown' ? 'the pen is empty, your pack ray swims with you' : 'empty';
          return this.roomAct('moonpool', 'pen', s.europa?.built.includes('pen') ? `Ray pen (${note}): use the moon pool` : 'Use the moon pool (ray pen, ray gear)');
        },
      });
      this.stations.push({ x0: x0 + w * 0.36, x1: x0 + w * 0.8, y, act: () => ({ key: 'eu-pool-out', label: 'Dive out through the moon pool', seconds: 0.6, done: () => this.ctx.exit('moonpool') }) });
      // The warm tank (Nov 29, 2026), by the far wall.
      this.stations.push({ x0: x0 + w * 0.82, x1: x1, y, act: () => this.roomAct('moonpool', 'warmtank') });
      return;
    }
    if (!holds) return;
    // Workshops and growing rooms: one fitting in each third of the floor.
    holds.forEach((fit, i) => {
      const sw = w / holds.length;
      this.stations.push({ x0: x0 + i * sw, x1: x0 + (i + 1) * sw, y: this.floorY(r), act: () => this.roomAct(r.kind as EuropaRoomView, fit) });
    });
  }

  /**
   * A station in a room: it opens that room's controls (the hab console has the rest), and says
   * what its fitting is doing. A room with nothing to show is an empty bay.
   */
  private roomAct(view: EuropaRoomView, fit: EuropaModuleId, fallback?: string): InteriorAct | string {
    const s = this.ctx.save();
    if (!viewHasWork(s, view)) return 'An empty bay';
    const e = s.europa;
    const place = BASE_KINDS[view].name.toLowerCase();
    const d = EUROPA_MODULES[fit];
    let label = fallback ?? `Use the ${place}`;
    if (e?.built.includes(fit)) {
      const part = EUROPA_PARTS.find((p) => EUROPA_PART[p].maker === fit);
      const room = ROOM_MAKES[fit];
      let what = '';
      if (part) {
        const q = e.queue?.[part];
        what = q && q.n > 0 ? `making ${q.n} ${EUROPA_PART[part].plural.toLowerCase()} · ${Math.floor(q.progress * 100)}%` : 'idle';
      }
      if (room) what = e.stores[room.mat] >= 40 ? 'resting, the stores are full' : `${Math.floor((e.roomProg?.[fit] ?? 0) * 100)}% to the next ${EUROPA_MAT[room.mat].name.toLowerCase()}`;
      if (fit === 'bigtank' || fit === 'warmtank') what = '';
      if (what) label = `${d.name} (${what}): use the ${place}`;
      else if (!fallback && fit !== 'pen') label = `${d.name}: use the ${place}`;
    } else if (e?.welding?.id === fit) label = `${d.name}: KD-1 is welding · ${Math.floor((e.welding.progress ?? 0) * 100)}%`;
    else if (e?.learned.includes(fit)) label = `Room for the ${d.name.toLowerCase()}: build it here`;
    return { key: `eu-${fit}`, label, seconds: 0.4, done: () => this.ctx.openPanel(view) };
  }

  act(x: number, y: number): InteriorAct | string | null {
    for (const st of this.stations) if (x >= st.x0 && x <= st.x1 && Math.abs(y - st.y) < 30) return st.act();
    return null;
  }

  /** The floors: wood in the hab, tread plate in the workshop, wet plates by the water (Earth's decks). */
  deckAt(tx: number, ty: number): Texture | undefined {
    const r = this.level.rooms.find((q) => tx >= q.tx0 && tx < q.tx0 + q.tw && ty >= q.ty0 && ty < q.ty0 + q.th);
    if (!r) return undefined;
    return familyDeck(r.kind === 'hab' ? 'living' : r.kind === 'workshop' ? 'works' : r.kind === 'tankroom' || r.kind === 'moonpool' ? 'wet' : 'passage');
  }

  powered(): boolean {
    return true;
  }

  lights(): Light[] {
    return this.extra;
  }

  decorate(g: Graphics, _e: Graphics, gl: Graphics, addLamp: (x: number, y: number, zone: number) => void, addText: (t: Text) => void, phase: 'back' | 'front'): void {
    const bulkhead = getPropArt().interior.wall_bulkhead;
    const A = this.ctx.art();
    if (this.use3d) {
      // The model is the walls, the passages and the windows: only the lamps and glows here.
      if (phase === 'front') return;
      for (const r of this.level.rooms) {
        const x0 = (r.tx0 + 1) * T;
        const y0 = (r.ty0 + 1) * T;
        const w = (r.tw - 2) * T;
        const h = (r.th - 2) * T;
        for (let i = 0; i < r.w; i++) for (let j = 0; j < r.h; j++) addLamp(x0 + (i + 0.5) * (w / r.w), (r.ty0 + j * CH + 1) * T + 2, 0);
        if (r.kind === 'greenhouse') for (let k = 0; k < 6; k++) gl.rect(x0 + 20 + k * (w - 40) / 5 - 2, y0 + 6, 4, h - 10).fill({ color: 0x9fe8a8, alpha: 0.05 });
        if (r.kind === 'tankroom') gl.rect(x0, y0, w, h).fill({ color: 0x9fd6e8, alpha: 0.05 });
        if (r.kind === 'hab') {
          gl.circle(x0 + w * 0.8, this.floorY(r, 1) - 34, 46).fill({ color: 0xffd8a0, alpha: 0.08 });
          const cx = x0 + w * 0.22;
          const fy = this.floorY(r);
          gl.roundRect(cx - 44, fy - 66, 88, 34, 4).fill({ color: 0x8fffc0, alpha: 0.08 });
        }
      }
      return;
    }
    if (phase === 'back') {
      // The doorways between rooms (open tiles outside every room's inside): a short passage, with
      // the corridor's wall in it and a brass frame round the opening.
      const map = this.level.map;
      const inside = (tx: number, ty: number) => this.level.rooms.some((r) => tx > r.tx0 && tx < r.tx0 + r.tw - 1 && ty > r.ty0 && ty < r.ty0 + r.th - 1);
      const passage = A?.inside_corridor;
      for (let ty = 0; ty < map.length; ty++)
        for (let tx = 0; tx < map[ty].length; tx++) {
          const c = map[ty][tx];
          if (c === '#' || c === 'X' || inside(tx, ty)) continue;
          const x = tx * T;
          const y = ty * T;
          g.rect(x, y, T + 0.5, T + 0.5).fill({ color: WALLS.corridor });
          // One copy of the corridor's wall per doorway's height (a doorway is three tiles tall, its top row 5 mod 6).
          const top = (ty - ((((ty - 5) % CH) + CH) % CH)) * T;
          if (passage) g.rect(x, y, T + 0.5, T + 0.5).fill(materialFill(passage, 0xffffff, 0.9, (3 * T * passage.width) / passage.height, 3 * T, 0, top));
          // Brass jambs where the passage meets a room's hull, and a lintel over it.
          if (map[ty - 1]?.[tx] === '#') g.rect(x, y, T + 0.5, 7).fill({ color: 0xb8913e });
          for (const dx of [-1, 1]) if (inside(tx + dx, ty)) g.rect(dx < 0 ? x : x + T - 5, y, 5, T + 0.5).fill({ color: 0x8a6d32 });
        }
    }
    for (const r of this.level.rooms) {
      const x0 = (r.tx0 + 1) * T;
      const y0 = (r.ty0 + 1) * T;
      const w = (r.tw - 2) * T;
      const h = (r.th - 2) * T;
      if (phase === 'front') {
        if ((r.kind === 'hab' || r.kind === 'moonpool') && !this.ctx.art()?.prop_hatch) {
          // The moon pool in the floor: open water, a brass rim.
          const cx = r.kind === 'hab' ? x0 + w * 0.51 : x0 + w * 0.58;
          const fy = this.floorY(r);
          const pw = r.kind === 'hab' ? 150 : 260;
          g.rect(cx - pw / 2, fy, pw, 18).fill({ color: 0x0a2a34 });
          g.rect(cx - pw / 2, fy, pw, 3).fill({ color: 0x9fd6e8, alpha: 0.55 });
          for (const sx of [-1, 1]) g.rect(cx + (sx * pw) / 2 - (sx > 0 ? 6 : 0), fy - 40, 6, 40).fill({ color: 0xb8913e });
          g.rect(cx - pw / 2, fy - 42, pw, 5).fill({ color: 0xb8913e });
          gl.ellipse(cx, fy + 6, pw / 2, 14).fill({ color: 0x9fd6e8, alpha: 0.12 });
        }
        continue;
      }
      // The back wall: Colin's painted wall for the room, one copy per cell and level; drawn
      // riveted panels otherwise (warm, or cold blue in the tank room).
      g.rect(x0, y0, w, h).fill({ color: WALLS[r.kind] });
      const wall = A?.[`inside_${r.kind}` as EuropaArtKey];
      if (wall) {
        for (let j = 0; j < r.h; j++) {
          const top = (r.ty0 + j * CH + (j === 0 ? 1 : 0)) * T;
          const bottom = (r.ty0 + (j + 1) * CH - 1) * T;
          // Every other copy mirrored, and each level out of step, so the repeats don't line up.
          paintedWall(g, wall, x0, top, w, bottom - top, w / r.w, j + r.gx);
        }
      } else if (bulkhead) g.rect(x0, y0, w, h).fill(materialFill(bulkhead, WALLS[r.kind], 0.45, 320, 240));
      // Portholes onto the dark ice-water outside.
      const holes = wall ? 0 : r.kind === 'corridor' ? 1 : r.w + 1;
      for (let k = 0; k < holes; k++) {
        const px = x0 + ((k + 0.5) / holes) * w;
        const py = y0 + 56;
        if (r.kind === 'hab' && k === holes - 1) continue;
        g.circle(px, py, 24).fill({ color: 0xb8913e }).circle(px, py, 19).fill({ color: 0x0c1c26 });
        g.circle(px - 6, py - 6, 5).fill({ color: 0x9fd6e8, alpha: 0.35 });
      }
      // A lamp on each cell's ceiling (and each level's).
      for (let i = 0; i < r.w; i++) for (let j = 0; j < r.h; j++) addLamp(x0 + (i + 0.5) * (w / r.w), (r.ty0 + j * CH + 1) * T + 2, 0);
      if (r.kind === 'greenhouse') for (let k = 0; k < 6; k++) gl.rect(x0 + 20 + k * (w - 40) / 5 - 2, y0 + 6, 4, h - 10).fill({ color: 0x9fe8a8, alpha: 0.05 });
      if (r.kind === 'tankroom') gl.rect(x0, y0, w, h).fill({ color: 0x9fd6e8, alpha: 0.05 });
      if (r.kind === 'hab') {
        // Linnea's jar by the upstairs porthole, glowing a little (painted Linnea swims inside it live!).
        const jx = x0 + w * 0.8;
        const jy = this.floorY(r, 1);
        if (!A?.prop_jar && !A?.prop_jar_empty) {
          g.roundRect(jx - 26, jy - 70, 52, 70, 12).fill({ color: 0x9fd6e8, alpha: 0.35 }).stroke({ color: 0xb8913e, width: 3 });
        }
        gl.circle(jx, jy - 34, 46).fill({ color: 0xffd8a0, alpha: 0.08 });
        // The console: a brass desk with gauges and a green screen (painted: a sprite, see buildSprites).
        const cx = x0 + w * 0.22;
        const fy = this.floorY(r);
        if (!A?.prop_console) g.roundRect(cx - 60, fy - 78, 120, 78, 8).fill({ color: 0x3a2c1c }).stroke({ color: 0xb8913e, width: 3 });
        if (!A?.prop_console) g.roundRect(cx - 44, fy - 66, 88, 34, 4).fill({ color: 0x163a2a });
        gl.roundRect(cx - 44, fy - 66, 88, 34, 4).fill({ color: 0x8fffc0, alpha: A?.prop_console ? 0.08 : 0.18 });
        if (!A?.prop_console) for (const k of [-30, 0, 30]) g.circle(cx + k, fy - 16, 7).fill({ color: 0xe8c878 }).circle(cx + k, fy - 16, 5).fill({ color: 0x2a2014 });
      }
      if (wall) continue;
      const label = r.kind === 'hab' ? 'PETREL · HAB' : `${BASE_KINDS[r.kind].name.toUpperCase()} · ${BASE_KINDS[r.kind].code}`;
      const t = new Text({ text: label, style: { fontFamily: 'monospace', fontSize: 12, fontWeight: 'bold', fill: 0xe8c878, letterSpacing: 2 } });
      t.anchor.set(0.5, 0);
      t.position.set(x0 + w / 2, y0 + 8);
      t.alpha = 0.75;
      addText(t);
    }
  }

  render3d(cx: number, cy: number, zoom: number, cssW: number, cssH: number): void {
    const b3 = this.use3d && this.backdrop3d ? this.ctx.base3d?.() : null;
    if (!b3) return;
    // (Borrowed from the scene outside, which takes it back when Kestrel leaves.)
    if (b3.inner.parent !== this.backdrop3d) this.backdrop3d!.addChild(b3.inner);
    const r = this.level.rooms[0];
    const map = { ox: (r.tx0 - r.gx * CW) * T, oy: (r.ty0 - r.gy * CH) * T, sx: CW * T, sy: CH * T, sz: CW * T };
    b3.render(map, cx, cy, zoom, cssW, cssH, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, true);
  }

  /** The fittings (painted, or drawn), the tank's swimmers and the calf. */
  attach(lit: Container): void {
    lit.addChild(this.sprites, this.swimmers, this.warmLife, this.warm3dLayer);
    this.buildSprites();
  }

  detach(): void {
    this.housingHull.destroy();
    this.oceanSurround?.parent?.removeChild(this.oceanSurround);
    this.oceanSurround?.destroy();
    this.sprites.parent?.removeChild(this.sprites);
    this.swimmers.parent?.removeChild(this.swimmers);
    for (const r of this.swim3d.values()) r.c3.destroy();
    this.swim3d.clear();
    for (const c of this.warm3d.splice(0)) c.destroy();
    this.warmSig = '-';
    destroyTree(this.sprites);
    destroyTree(this.swimmers);
  }

  private buildSprites(): void {
    const save = this.ctx.save();
    const e = save.europa;
    const A = this.ctx.art();
    // So the paintings sit in their rooms rather than on top of them (Colin, Nov 29, 2026): a soft
    // contact shadow on the floor under each, and a tint toward the room's own light.
    const shadows = new Graphics();
    this.sprites.addChild(shadows);
    const ground = (cx: number, floor: number, w: number) => {
      for (const [k, a] of [[1, 0.16], [0.75, 0.16], [0.5, 0.18]] as const) shadows.ellipse(cx, floor - 1, (w / 2) * k + 6, 7 * k + 2).fill({ color: 0x0a0806, alpha: a });
    };
    let tint = 0xffffff;
    const put = (fit: EuropaModuleId, key: EuropaArtKey, cx: number, floor: number, maxW: number, maxH: number): { x0: number; x1: number; y0: number; y1: number } | null => {
      const has = e?.built.includes(fit);
      const welding = e?.welding?.id === fit;
      if (!has && !welding) return null;
      const tex = A?.[key];
      if (tex) {
        const sp = new Sprite(tex);
        sp.anchor.set(0.5, 1);
        sp.scale.set(Math.min(maxW / tex.width, maxH / tex.height));
        sp.position.set(cx, floor);
        sp.alpha = has ? 1 : 0.45;
        sp.tint = tint;
        ground(cx, floor, sp.width * 0.9);
        this.sprites.addChild(sp);
        return { x0: cx - sp.width / 2, x1: cx + sp.width / 2, y0: floor - sp.height, y1: floor };
      }
      const gfx = new Graphics();
      gfx.roundRect(cx - maxW / 2 + 10, floor - maxH * 0.8, maxW - 20, maxH * 0.8, 12).fill({ color: fit === 'tank' || fit === 'bigtank' ? 0x9fd6e8 : 0x4a5258, alpha: fit === 'tank' || fit === 'bigtank' ? 0.3 : 1 }).stroke({ color: 0xb8913e, width: 3 });
      const t = new Text({ text: EUROPA_MODULES[fit].code, style: { fontFamily: 'monospace', fontSize: 11, fill: 0xe8c878 } });
      t.anchor.set(0.5);
      t.position.set(cx, floor - maxH * 0.4);
      gfx.addChild(t);
      gfx.alpha = has ? 1 : 0.45;
      this.sprites.addChild(gfx);
      return { x0: cx - maxW / 2 + 10, x1: cx + maxW / 2 - 10, y0: floor - maxH * 0.8, y1: floor };
    };
    // Colin's painted props, when there are any: the hab's console and bunk, and the moon pools' hatches.
    const prop = (key: EuropaArtKey, cx: number, floor: number, maxW: number, maxH: number, sink = 0) => {
      const tex = A?.[key];
      if (!tex) return;
      const sp = new Sprite(tex);
      sp.anchor.set(0.5, 1);
      sp.scale.set(Math.min(maxW / tex.width, maxH / tex.height));
      sp.position.set(cx, floor + sink);
      sp.tint = tint;
      if (!sink) ground(cx, floor, sp.width * 0.85);
      this.sprites.addChild(sp);
    };
    const ROOM_LIGHT: Partial<Record<string, number>> = { hab: 0xf2e4d0, workshop: 0xeedcc4, greenhouse: 0xdcead8, tankroom: 0xd6e4ee, moonpool: 0xd8e6e8 };
    for (const r of this.level.rooms) {
      const { x0, x1 } = this.span(r);
      const w = x1 - x0;
      tint = ROOM_LIGHT[r.kind] ?? 0xffffff;
      if (r.kind === 'hab') {
        prop('prop_console', x0 + w * 0.22, this.floorY(r), 200, FLOOR_H - 30);
        prop('prop_bunk', x0 + w * 0.3, this.floorY(r, 1), 260, FLOOR_H - 40);
        const jarKey: EuropaArtKey = A?.prop_jar_empty ? 'prop_jar_empty' : 'prop_jar';
        const jx = x0 + w * 0.8;
        const jy = this.floorY(r, 1);
        prop(jarKey, jx, jy, 120, FLOOR_H - 22);
        if (A?.prop_jar_empty) {
          const jarH = FLOOR_H - 22;
          this.jarBox = { x: jx, y: jy - jarH * 0.50, rx: 22, ry: jarH * 0.16 };
        }
        prop('prop_hatch', x0 + w * 0.51, this.floorY(r), 190, 80, 18);
      }
      if (r.kind === 'moonpool') prop('prop_hatch', x0 + w * 0.58, this.floorY(r), 300, 90, 18);
    }
    for (const r of this.level.rooms) {
      if (r.kind === 'hab' || r.kind === 'corridor') continue;
      const { x0, x1 } = this.span(r);
      const w = x1 - x0;
      tint = ROOM_LIGHT[r.kind] ?? 0xffffff;
      if (r.kind === 'tankroom') {
        this.tankBox = put('tank', 'cold_tank', x0 + w * 0.62, this.floorY(r, 1), w * 0.6, FLOOR_H - 20);
        put('bigtank', 'cold_tank', x0 + w * 0.62, this.floorY(r), w * 0.55, FLOOR_H - 50);
        continue;
      }
      if (r.kind === 'moonpool') {
        if (e?.built.includes('pen')) this.calfBox = { x: x0 + w * 0.58, y: this.floorY(r) - 8, w: 240 };
        this.warmBox = put('warmtank', 'warmtank', x0 + w * 0.92, this.floorY(r), w * 0.14, FLOOR_H - 40);
        continue;
      }
      const holds = BASE_KINDS[r.kind].holds ?? [];
      holds.forEach((fit, i) => {
        const sw = w / holds.length;
        put(fit, fit as EuropaArtKey, x0 + (i + 0.5) * sw, this.floorY(r), sw - 24, FLOOR_H - 34);
      });
    }
  }

  animate(d: Graphics, de: Graphics, time: number, view?: { x0: number; y0: number; x1: number; y1: number }): void {
    if (this.jarBox) {
      const { x: jx, y: jy, rx, ry } = this.jarBox;
      // Soft rising micro-bubbles & curved glass highlight in front of painted Linnea inside her jar.
      for (let b = 0; b < 4; b++) {
        const u = ((time * 0.36 + b * 0.25) % 1);
        const bx = jx - rx * 0.7 + b * (rx * 0.48) + Math.sin(time * 2.1 + b * 2.3) * 3.5;
        const by = jy + ry * 1.4 - u * (ry * 2.9);
        de.circle(bx, by, 1.4 + (b % 2) * 0.7).stroke({ color: 0xdff8ff, width: 0.9, alpha: (1 - u) * 0.65 });
      }
      d.moveTo(jx - rx * 1.55, jy - ry * 1.35)
        .quadraticCurveTo(jx - rx * 1.68, jy, jx - rx * 1.52, jy + ry * 1.25)
        .stroke({ color: 0xffffff, width: 2.2, alpha: 0.20, cap: 'round' });
    }
    if (!this.surroundSource || !this.oceanSurround || !view) return;
    const { texture, rect } = this.surroundSource({ x: view.x0, y: view.y0, w: view.x1 - view.x0, h: view.y1 - view.y0 }, time);
    this.oceanSurround.texture = texture;
    this.oceanSurround.position.set(rect.x, rect.y);
    this.oceanSurround.width = rect.w;
    this.oceanSurround.height = rect.h;
  }

  tick(dt: number, time: number): void {
    const save = this.ctx.save();
    const e = save.europa;
    // The tank's swimmers, behind the glass's middle.
    const tank = e?.built.includes('tank') ? e.coldTank : undefined;
    const sig = tank ? tank.creatures.map((c) => c.species[0] + (c.grown ? 'G' : 'y')).join('') : '';
    if (sig !== this.swimSig) {
      this.swimSig = sig;
      for (const r of this.swim3d.values()) r.c3.destroy();
      this.swim3d.clear();
      for (const c of this.swimmers.removeChildren()) destroyTree(c);
      const A = this.ctx.art();
      for (const c of tank?.creatures ?? []) {
        const tex = A?.[c.species as TankSpecies];
        const w = (c.species === 'glasshorn' ? 46 : c.species === 'moth' ? 30 : c.species === 'bellwing' ? 26 : 16) * (c.grown ? 1 : 0.6);
        // Each in its own view, so the 3D model can stand in for its painting.
        const v = new Container();
        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5);
          sp.scale.set(w / tex.width);
          v.addChild(sp);
        } else if (c.species === 'bellwing') v.addChild(drawBellwing(new Graphics(), w));
        else v.addChild(new Graphics().ellipse(0, 0, w / 2, w / 5).fill({ color: 0xe8f4fa }));
        this.swimmers.addChild(v);
        if (Creature3D.enabled()) {
          const sp = c.species as TankSpecies;
          this.swim3d.set(v, { c3: new Creature3D(`europa_${sp}`, { units: sp === 'krill' ? 1 : 2, tilt: sp === 'moth' ? 0.45 : 0.2 }), w, walk: sp === 'glasshorn' });
        }
      }
      this.calfSprite = null;
      this.linnea?.c3?.destroy();
      this.linnea = null;
    }
    const b = this.tankBox;
    if (b) {
      const cx = (b.x0 + b.x1) / 2;
      const cy = b.y0 + (b.y1 - b.y0) * 0.5;
      const rx = (b.x1 - b.x0) * 0.26;
      const ry = (b.y1 - b.y0) * 0.24;
      this.swimmers.children.forEach((v, i) => {
        if (v === this.calfSprite || v === this.linnea?.box) return;
        const a = time * (0.35 + (i % 3) * 0.12) + i * 1.9;
        v.position.set(cx + Math.sin(a) * rx, cy + Math.cos(a * 1.3) * ry);
        v.scale.x = (Math.cos(a) > 0 ? -1 : 1) * Math.abs(v.scale.y);
        const r = this.swim3d.get(v as Container);
        r?.c3.renderIn(v as Container, { dt, clip: r.walk ? 'Walk' : 'Swim', rate: 0.8, heading: Math.cos(a) > 0 ? 1 : -1, flip: v.scale.x, len: r.w, x: 0, y: 0, glow: 1 });
      });
    }
    // Bend the painted tail in the jar, keeping the face and upper body on their original pose.
    if (this.jarBox) {
      const lTex = europaArt()?.europa.linnea_full;
      if (lTex) {
        if (!this.linnea) {
          const mesh = new MeshPlane({ texture: lTex, verticesX: 17, verticesY: 9 });
          mesh.pivot.set(lTex.width / 2, lTex.height / 2);
          const rest = new Float32Array(mesh.geometry.getBuffer('aPosition').data);
          // Her 3D model (Dec 4, 2026) stands in for the painting once it loads.
          const box = new Container();
          box.addChild(mesh);
          this.swimmers.addChild(box);
          this.linnea = { box, mesh, rest, c3: Creature3D.enabled() ? new Creature3D('linnea', { units: 1, turn: 0.5, tilt: 0.2 }) : null };
        }
        const { box, mesh, rest, c3 } = this.linnea;
        const positions = mesh.geometry.getBuffer('aPosition');
        for (let i = 0; i < rest.length; i += 2) {
          const u = rest[i] / lTex.width;
          const v = rest[i + 1] / lTex.height;
          const root = 0.43 + 0.12 * Math.max(0, (v - 0.6) / 0.4);
          const tail = Math.max(0, Math.min(1, (root - u) / 0.30));
          const bend = tail * tail * (3 - 2 * tail);
          positions.data[i + 1] = rest[i + 1] + Math.sin(time * 4.2 - u * 7 + v * 1.8) * lTex.height * 0.15 * bend;
        }
        positions.update();
        const { x: jx, y: jy, rx, ry } = this.jarBox;
        const ph = time * 0.65;
        const dx = Math.sin(ph) * rx;
        const dy = Math.sin(ph * 2.0) * ry + Math.cos(time * 1.7) * 2.5;
        const vx = Math.cos(ph) * rx;
        const vy = Math.cos(ph * 2.0) * ry * 2.0;
        const baseSc = 48 / Math.max(1, lTex.width);
        const breath = 1 + Math.sin(time * 3.6) * 0.035;
        box.position.set(jx + dx, jy + dy);
        mesh.scale.set((vx >= 0 ? 1 : -1) * baseSc * breath, baseSc / breath);
        mesh.rotation = Math.max(-0.22, Math.min(0.22, (vy / 95) * (vx >= 0 ? 1 : -1)));
        c3?.renderIn(box, { dt, clip: 'Swim', rate: 0.55, heading: vx >= 0 ? 1 : -1, turnRate: 3, len: 50, x: 0, y: 0 });
        if (c3?.ready) box.rotation = mesh.rotation * 0.7;
      }
    }
    // The warm tank's snails crawling on the glass, and its eels winding round inside.
    const wb = this.warmBox;
    const wc = wb ? (e?.warmTank?.creatures ?? []) : [];
    while (this.warmLife.children.length > wc.length) this.warmLife.removeChildAt(this.warmLife.children.length - 1).destroy();
    while (this.warmLife.children.length < wc.length) this.warmLife.addChild(new Graphics());
    const wsig = wb ? wc.map((c) => c.species).join(',') : '';
    if (wsig !== this.warmSig) {
      this.warmSig = wsig;
      for (const c of this.warm3d.splice(0)) c.destroy();
      if (wb && Creature3D.enabled()) {
        for (const c of wc) {
          const c3 = new Creature3D(c.species === 'snail' ? 'europa_snail' : 'europa_eel', { units: 2, tilt: 0.15 });
          this.warm3dLayer.addChild(c3.sprite);
          this.warm3d.push(c3);
        }
      }
    }
    if (wb)
      wc.forEach((c, i) => {
        const g = this.warmLife.children[i] as Graphics;
        const k = c.grown ? 1 : 0.6;
        const a = time * 0.5 + i * 1.7;
        g.clear();
        if (c.species === 'snail') drawSnail(g, 16 * k);
        else drawEel(g, 46 * k, time + i);
        g.position.set((wb.x0 + wb.x1) / 2 + Math.sin(a) * (wb.x1 - wb.x0) * 0.22, wb.y0 + (wb.y1 - wb.y0) * (0.4 + 0.25 * Math.cos(a * 1.3)));
        const snail = c.species === 'snail';
        const heading = Math.cos(a) >= 0 ? 1 : -1;
        g.visible = !this.warm3d[i]?.render({ dt, clip: snail ? 'Crawl' : 'Swim', rate: snail ? 0.4 : 0.9, heading, turnRate: 3, len: (snail ? 22 : 50) * k, x: g.x, y: g.y, glow: 1 });
      });
    // The calf (or its egg case) in the moon pool's water.
    const c = e?.ray?.calf;
    const cb = this.calfBox;
    if (cb && c && c.stage !== 'grown') {
      if (!this.calfSprite) {
        const tex = this.ctx.art()?.floe_ray;
        if (tex && c.stage === 'calf') {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5);
          this.calfSprite = sp;
        } else this.calfSprite = new Graphics().roundRect(-24, -12, 48, 26, 10).fill({ color: 0x5a6a62 }).stroke({ color: 0x2a3430, width: 2 }).ellipse(0, 1, 11, 6).fill({ color: 0xdff6ff, alpha: 0.4 });
        this.swimmers.addChild(this.calfSprite);
      }
      const s = this.calfSprite;
      if (c.stage === 'calf' && s instanceof Sprite) {
        const a = time * 0.6;
        s.scale.set((50 + 50 * c.growth) / s.texture.width);
        if (-Math.sin(a) < 0) s.scale.x *= -1;
        s.position.set(cb.x + Math.cos(a) * (cb.w / 2 - 50), cb.y - 2 + Math.sin(a * 1.4) * 3);
      } else s.position.set(cb.x, cb.y - 4 + Math.sin(time * 1.2) * 2);
    }
  }
}

/** For tests: the doors and ladders connect every room to the hab. */
export function reachableRooms(level: EuropaLevel): number {
  const H = level.map.length;
  const W = level.map[0].length;
  const open = (tx: number, ty: number) => ty >= 0 && ty < H && tx >= 0 && tx < W && level.map[ty][tx] !== '#' && level.map[ty][tx] !== 'X';
  const start = { tx: Math.floor(level.spawn.x / T), ty: Math.floor(level.spawn.y / T) - 1 };
  const seen = new Set<string>();
  const q = [start];
  while (q.length) {
    const p = q.pop()!;
    const k = `${p.tx},${p.ty}`;
    if (seen.has(k) || !open(p.tx, p.ty)) continue;
    seen.add(k);
    q.push({ tx: p.tx + 1, ty: p.ty }, { tx: p.tx - 1, ty: p.ty }, { tx: p.tx, ty: p.ty + 1 }, { tx: p.tx, ty: p.ty - 1 });
  }
  return level.rooms.filter((r) => seen.has(`${r.tx0 + 1},${r.ty0 + r.th - 2}`) || seen.has(`${r.tx0 + Math.floor(r.tw / 2)},${r.ty0 + r.th - 2}`)).length;
}

