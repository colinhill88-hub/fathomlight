import { Container, Graphics, NineSliceSprite, Sprite, Text, type Texture } from 'pixi.js';
import type { Light } from '../fx/lighting';
import type { EuropaArtKey } from '../art/europaArt';
import { materialFill } from '../art/worldArt';
import { getPropArt } from '../art/propArt';
import { T, type InteriorAct, type InteriorHooks } from './interior';
import type { OceanRegistration, OceanSource } from './oceanCapture';
import { paintedWall } from './detail';
import { drawBellwing } from '../scene/bellwing';
import { drawEel, drawSnail } from '../scene/ventLife';
import { familyDeck } from './baselevel';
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
  HULL_WINDOWS,
  ROOM_MAKES,
  calfFed,
  type BaseKind,
  type BasePiece,
  type EuropaModuleId,
  type TankSpecies,
} from '../game/europa';
import type { SaveData } from '../game/state';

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
        }
        // A ladder down into the room below.
        const below = at(gx, gy + 1);
        if (below && below !== r) {
          const lx = col(gx) + CW / 2;
          const floorTy = row(gy) + CH - 1;
          set(lx, floorTy, 'H');
          for (let ty = row(gy + 1); ty < row(gy + 1) + CH - 1; ty++) set(lx, ty, 'H');
        }
      }
  const hab = rooms[0];
  const spawn = { x: (hab.tx0 + hab.tw / 2 + 3) * T, y: (hab.ty0 + hab.th - 1) * T };
  // One cell is CW x CH tiles inside, and BASE_CELL square outside.
  const sx = BASE_CELL / (CW * T);
  const sy = BASE_CELL / (CH * T);
  const exterior = { x: BASE_X0 + gx0 * BASE_CELL - M * T * sx, y: BASE_Y0 + gy0 * BASE_CELL - M * T * sy, sx, sy };
  return { map: m.map((l) => l.join('')), rooms, signature: europaBaseSignature(save), spawn, exterior };
}

/** What the rooms ask of the game. */
export interface EuropaBaseCtx {
  save(): SaveData;
  art(): Partial<Record<EuropaArtKey, Texture>> | undefined;
  openConsole(): void;
  openTank(): void;
  feedCalf(): void;
  /** Out into the water, by the hab's moon pool or the moon pool room's. */
  exit(via: 'hab' | 'moonpool'): void;
  /** The ocean around the hull, captured from the Europa scene (as Earth's base does). */
  oceanSurround?: (registration: OceanRegistration) => OceanSource;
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
  /** The painted hulls round the rooms, and the mask that keeps the inside clear. */
  private readonly hulls = new Container();
  private readonly hullMask = new Graphics();
  private readonly swimmers = new Container();
  private tankBox: { x0: number; x1: number; y0: number; y1: number } | null = null;
  private calfSprite: Sprite | Graphics | null = null;
  private calfBox: { x: number; y: number; w: number } | null = null;
  /** The warm tank's glass (its snails and eels swim in it). */
  private warmBox: { x0: number; x1: number; y0: number; y1: number } | null = null;
  private readonly warmLife = new Container();
  private swimSig = '';
  private readonly extra: Light[] = [];
  /** The ocean outside, seen around the rooms (Colin, Nov 29, 2026: "we need to be able to see the ocean outside the base when you're standing inside"). */
  readonly oceanSurround?: Sprite;
  private readonly surroundSource?: OceanSource;

  constructor(readonly level: EuropaLevel, private readonly ctx: EuropaBaseCtx) {
    this.spawn = level.spawn;
    this.surroundSource = ctx.oceanSurround?.(level.exterior);
    if (this.surroundSource) this.oceanSurround = new Sprite({ label: 'Europa outside the hull' });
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
      this.stations.push({ x0: x0 + w * 0.08, x1: x0 + w * 0.38, y, act: () => ({ key: 'eu-console', label: 'Use the hab console (Linnea is here)', seconds: 0.4, done: () => this.ctx.openConsole() }) });
      this.stations.push({ x0: x0 + w * 0.42, x1: x0 + w * 0.6, y, act: () => ({ key: 'eu-out', label: 'Dive out through the hab’s moon pool', seconds: 0.6, done: () => this.ctx.exit('hab') }) });
      this.stations.push({ x0: x0 + w * 0.55, x1: x0 + w * 0.95, y: this.floorY(r, 1), act: () => ({ key: 'eu-linnea', label: 'Talk to Linnea (the hab console)', seconds: 0.4, done: () => this.ctx.openConsole() }) });
      return;
    }
    const holds = BASE_KINDS[r.kind as BaseKind].holds;
    if (r.kind === 'tankroom') {
      for (const [fit, level] of [['tank', 1], ['bigtank', 0]] as const)
        this.stations.push({
          x0: x0 + w * 0.35,
          x1: x1,
          y: this.floorY(r, level),
          act: () => (save().europa?.built.includes(fit) ? { key: `eu-${fit}`, label: 'Look into the cold tank', seconds: 0.4, done: () => this.ctx.openTank() } : this.emptyNote(fit)),
        });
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
          if (!s.europa?.built.includes('pen')) return this.emptyNote('pen');
          const c = s.europa.ray?.calf;
          if (c?.stage === 'calf') return { key: 'eu-calf', label: `Feed the calf two frost fronds (fed ${Math.round(calfFed(s) * 100)}%)`, seconds: 0.6, done: () => this.ctx.feedCalf() };
          if (c?.stage === 'egg') return `The egg case, tethered under the water: ${Math.floor(c.growth * 100)}% to hatching`;
          if (c?.stage === 'grown') return 'The pen is empty: your pack ray swims with you now';
          return 'The ray pen: ride your floe ray to a wild one in the floe field to court';
        },
      });
      this.stations.push({ x0: x0 + w * 0.36, x1: x0 + w * 0.8, y, act: () => ({ key: 'eu-pool-out', label: 'Dive out through the moon pool', seconds: 0.6, done: () => this.ctx.exit('moonpool') }) });
      // The warm tank (Nov 29, 2026), by the far wall.
      this.stations.push({
        x0: x0 + w * 0.82,
        x1: x1,
        y,
        act: () => (save().europa?.built.includes('warmtank') ? { key: 'eu-warmtank', label: 'Tend the warm tank (the hab console)', seconds: 0.4, done: () => this.ctx.openConsole() } : this.emptyNote('warmtank')),
      });
      return;
    }
    if (!holds) return;
    // Workshops and growing rooms: one fitting in each third of the floor.
    holds.forEach((fit, i) => {
      const sw = w / holds.length;
      this.stations.push({ x0: x0 + i * sw, x1: x0 + (i + 1) * sw, y: this.floorY(r), act: () => this.fittingAct(fit) });
    });
  }

  private emptyNote(fit: EuropaModuleId): string {
    const s = this.ctx.save();
    return s.europa?.learned.includes(fit) ? `Room for the ${EUROPA_MODULES[fit].name.toLowerCase()}: build it at the hab console` : 'An empty bay';
  }

  private fittingAct(fit: EuropaModuleId): InteriorAct | string {
    const s = this.ctx.save();
    const e = s.europa;
    if (!e?.built.includes(fit)) return e?.welding?.id === fit ? `KD-1 is welding the ${EUROPA_MODULES[fit].name.toLowerCase()} · ${Math.floor((e.welding.progress ?? 0) * 100)}%` : this.emptyNote(fit);
    const d = EUROPA_MODULES[fit];
    const part = EUROPA_PARTS.find((p) => EUROPA_PART[p].maker === fit);
    let what = '';
    if (part) {
      const q = e.queue?.[part];
      what = q && q.n > 0 ? `making ${q.n} ${EUROPA_PART[part].plural.toLowerCase()} · ${Math.floor(q.progress * 100)}%` : 'idle';
    }
    const room = ROOM_MAKES[fit];
    if (room) what = e.stores[room.mat] >= 40 ? 'resting, the stores are full' : `${Math.floor((e.roomProg?.[fit] ?? 0) * 100)}% to the next ${EUROPA_MAT[room.mat].name.toLowerCase()}`;
    return { key: `eu-${fit}`, label: `${d.name} (${what})`, seconds: 0.4, done: () => this.ctx.openConsole() };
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
        // Linnea's jar by the upstairs porthole, glowing a little.
        const jx = x0 + w * 0.8;
        const jy = this.floorY(r, 1);
        // (Painted, from prop_jar: a sprite, see buildSprites.)
        if (!A?.prop_jar) {
          g.roundRect(jx - 26, jy - 70, 52, 70, 12).fill({ color: 0x9fd6e8, alpha: 0.35 }).stroke({ color: 0xb8913e, width: 3 });
          g.ellipse(jx, jy - 26, 13, 8).fill({ color: 0xf0b49a });
          g.circle(jx - 9, jy - 31, 6).fill({ color: 0xf5c2ac });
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

  /** The fittings (painted, or drawn), the tank's swimmers and the calf. */
  attach(lit: Container): void {
    lit.addChild(this.hulls, this.hullMask, this.sprites, this.swimmers, this.warmLife);
    this.buildHulls();
    this.buildSprites();
  }

  /**
   * The hulls, seen from inside (Colin, Nov 29, 2026: "the base pieces on Europa need the textures
   * that we made with the exterior art around the perimeter, viewable from the inside. Just like we
   * have on Earth."). Each room's painted hull is laid round it as a nine-slice frame: the corners
   * keep their shape, the edges stretch, and the painting's window lines up with the room's inside.
   * A mask of the map's hull and water tiles keeps the inside, the doorways and the ladder shafts
   * clear, so only the shell around the rooms shows.
   */
  private buildHulls(): void {
    const A = this.ctx.art();
    const m = this.hullMask.clear();
    const map = this.level.map;
    for (let ty = 0; ty < map.length; ty++)
      for (let tx = 0; tx < map[ty].length; tx++) {
        const c = map[ty][tx];
        if (c === '#' || c === 'X') m.rect(tx * T, ty * T, T + 0.5, T + 0.5);
      }
    m.fill(0xffffff);
    this.hulls.mask = m;
    // Behind the paintings: the hull tiles as riveted gunmetal, with brass collar rings where two
    // rooms join (they show where the paintings' rounded corners leave a gap).
    const back = new Graphics();
    for (let ty = 0; ty < map.length; ty++)
      for (let tx = 0; tx < map[ty].length; tx++) if (map[ty][tx] === '#') back.rect(tx * T, ty * T, T + 0.5, T + 0.5);
    back.fill(0x7a858a);
    for (let ty = 0; ty < map.length; ty++)
      for (let tx = 0; tx + 1 < map[ty].length; tx++) {
        // Two hull columns side by side: a joint between two rooms.
        if (map[ty][tx] !== '#' || map[ty][tx + 1] !== '#') continue;
        const inA = this.level.rooms.find((r) => tx >= r.tx0 && tx < r.tx0 + r.tw && ty >= r.ty0 && ty < r.ty0 + r.th);
        const inB = this.level.rooms.find((r) => tx + 1 >= r.tx0 && tx + 1 < r.tx0 + r.tw && ty >= r.ty0 && ty < r.ty0 + r.th);
        if (!inA || !inB || inA === inB) continue;
        const x = (tx + 1) * T;
        back.rect(x - 22, ty * T, 44, T + 0.5).fill(0x939ea2);
        back.rect(x - 22, ty * T, 6, T + 0.5).fill(0xb8913e);
        back.rect(x + 16, ty * T, 6, T + 0.5).fill(0xb8913e);
        back.circle(x, ty * T + T / 2, 3).fill(0xd8b870);
      }
    this.hulls.addChildAt(back, 0);
    for (const r of this.level.rooms) {
      // The hab's own painting is a capsule on its mount, no good as a frame: it wears the workshop's hull.
      const kind: BaseKind = r.kind === 'hab' ? 'workshop' : r.kind;
      const tex = A?.[`base_${kind}` as EuropaArtKey];
      if (!tex) continue;
      // The window's place in the painting (or, without one, a band round the edge; the mask hides the middle).
      const f = kind === 'corridor' ? [0.16, 0.84, 0.3, 0.72] : HULL_WINDOWS[kind] ?? [0.12, 0.88, 0.3, 0.7];
      const L = f[0] * tex.width;
      const R = (1 - f[1]) * tex.width;
      const Tp = f[2] * tex.height;
      const B = (1 - f[3]) * tex.height;
      // The room's inside (within its one-tile hull ring), in level units.
      const ix = (r.tx0 + 1) * T;
      const iy = (r.ty0 + 1) * T;
      const iw = (r.tw - 2) * T;
      const ih = (r.th - 2) * T;
      // The frame's thickness: as the painting is at about the scale of a cell (one cell is CW tiles wide).
      const s = (CW * T * Math.min(2, Math.max(1, r.w)) * 1.05) / tex.width;
      const ns = new NineSliceSprite({ texture: tex, leftWidth: L, rightWidth: R, topHeight: Tp, bottomHeight: B });
      ns.width = L + R + iw / s;
      ns.height = Tp + B + ih / s;
      ns.scale.set(s);
      ns.position.set(ix - L * s, iy - Tp * s);
      this.hulls.addChild(ns);
    }
  }

  detach(): void {
    this.hulls.mask = null;
    this.hulls.destroy({ children: true });
    this.hullMask.destroy();
    this.oceanSurround?.parent?.removeChild(this.oceanSurround);
    this.oceanSurround?.destroy();
    this.sprites.parent?.removeChild(this.sprites);
    this.swimmers.parent?.removeChild(this.swimmers);
    this.sprites.destroy({ children: true });
    this.swimmers.destroy({ children: true });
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
        prop('prop_jar', x0 + w * 0.8, this.floorY(r, 1), 120, FLOOR_H - 22);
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

  animate(_d: Graphics, _de: Graphics, time: number, view?: { x0: number; y0: number; x1: number; y1: number }): void {
    if (!this.surroundSource || !this.oceanSurround || !view) return;
    const { texture, rect } = this.surroundSource({ x: view.x0, y: view.y0, w: view.x1 - view.x0, h: view.y1 - view.y0 }, time);
    this.oceanSurround.texture = texture;
    this.oceanSurround.position.set(rect.x, rect.y);
    this.oceanSurround.width = rect.w;
    this.oceanSurround.height = rect.h;
  }

  tick(_dt: number, time: number): void {
    const save = this.ctx.save();
    const e = save.europa;
    // The tank's swimmers, behind the glass's middle.
    const tank = e?.built.includes('tank') ? e.coldTank : undefined;
    const sig = tank ? tank.creatures.map((c) => c.species[0] + (c.grown ? 'G' : 'y')).join('') : '';
    if (sig !== this.swimSig) {
      this.swimSig = sig;
      for (const c of this.swimmers.removeChildren()) c.destroy({ children: true });
      const A = this.ctx.art();
      for (const c of tank?.creatures ?? []) {
        const tex = A?.[c.species as TankSpecies];
        const w = (c.species === 'glasshorn' ? 46 : c.species === 'moth' ? 30 : c.species === 'bellwing' ? 26 : 16) * (c.grown ? 1 : 0.6);
        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5);
          sp.scale.set(w / tex.width);
          this.swimmers.addChild(sp);
        } else if (c.species === 'bellwing') this.swimmers.addChild(drawBellwing(new Graphics(), w));
        else this.swimmers.addChild(new Graphics().ellipse(0, 0, w / 2, w / 5).fill({ color: 0xe8f4fa }));
      }
      this.calfSprite = null;
    }
    const b = this.tankBox;
    if (b) {
      const cx = (b.x0 + b.x1) / 2;
      const cy = b.y0 + (b.y1 - b.y0) * 0.5;
      const rx = (b.x1 - b.x0) * 0.26;
      const ry = (b.y1 - b.y0) * 0.24;
      this.swimmers.children.forEach((v, i) => {
        if (v === this.calfSprite) return;
        const a = time * (0.35 + (i % 3) * 0.12) + i * 1.9;
        v.position.set(cx + Math.sin(a) * rx, cy + Math.cos(a * 1.3) * ry);
        v.scale.x = (Math.cos(a) > 0 ? -1 : 1) * Math.abs(v.scale.y);
      });
    }
    // The warm tank's snails crawling on the glass, and its eels winding round inside.
    const wb = this.warmBox;
    const wc = wb ? (e?.warmTank?.creatures ?? []) : [];
    while (this.warmLife.children.length > wc.length) this.warmLife.removeChildAt(this.warmLife.children.length - 1).destroy();
    while (this.warmLife.children.length < wc.length) this.warmLife.addChild(new Graphics());
    if (wb)
      wc.forEach((c, i) => {
        const g = this.warmLife.children[i] as Graphics;
        const k = c.grown ? 1 : 0.6;
        const a = time * 0.5 + i * 1.7;
        g.clear();
        if (c.species === 'snail') drawSnail(g, 16 * k);
        else drawEel(g, 46 * k, time + i);
        g.position.set((wb.x0 + wb.x1) / 2 + Math.sin(a) * (wb.x1 - wb.x0) * 0.22, wb.y0 + (wb.y1 - wb.y0) * (0.4 + 0.25 * Math.cos(a * 1.3)));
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

