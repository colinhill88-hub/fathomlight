import { Container, FillGradient, Graphics } from 'pixi.js';
import { CELL, collarsOf, isDone, type BaseLayout } from '../game/base';
import type { BaseLevel, Room } from './baselevel';
import { destroyTree } from '../scene/destroyTree';

const skin = new FillGradient({
  type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: 0x3b4948 }, { offset: 0.25, color: 0x263335 },
    { offset: 0.68, color: 0x1a2426 }, { offset: 1, color: 0x0f171b }],
});
const cast = new FillGradient({
  type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: 0x7c8478 }, { offset: 0.28, color: 0x4b5753 },
    { offset: 0.72, color: 0x2a3536 }, { offset: 1, color: 0x182022 }],
});
const brassTrim = new FillGradient({
  type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: 0xc29e58 }, { offset: 0.48, color: 0x8a6d38 }, { offset: 1, color: 0x4a3b1f }],
});
const spill = new FillGradient({
  type: 'linear', start: { x: 0.52, y: 0 }, end: { x: 0.49, y: 1 },
  colorStops: [{ offset: 0, color: 'rgba(147,220,204,.27)' },
    { offset: 0.46, color: 'rgba(95,177,169,.11)' }, { offset: 1, color: 'rgba(74,137,149,0)' }],
});

/** The lit wall of an open doorway sleeve: the passage rooms' teal, a little darker towards the floor. */
const passageWall = new FillGradient({
  type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: 0x3a7872 }, { offset: 0.55, color: 0x2d5f5b }, { offset: 1, color: 0x22403f }],
});

// Painted deck surfaces extend in front of the walk line. Match the near lip
// at either end of the short passage without moving the walkable tiles.
const deckLip = (kind?: string) => kind === 'shaft' ? 21 : kind === 'dome' ? 17 : 14;
const threshold = new FillGradient({
  type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: 0x645238 }, { offset: 0.4, color: 0xb29a70 },
    { offset: 0.86, color: 0x9b8159 }, { offset: 1, color: 0x594832 }],
});

type Box ={ l: number; r: number; t: number; b: number };

/** Shell profiles live in the registered indoor tile coordinates. The playable cavity fits inside them. */
function shell(g: Graphics, b: Box, shoulder: number, heel: number, radius: number): Graphics {
  const { l, r, t, b: y } = b;
  return g.moveTo(l + shoulder, t)
    .lineTo(r - shoulder, t).quadraticCurveTo(r - radius, t, r, t + shoulder)
    .lineTo(r, y - heel).quadraticCurveTo(r - radius * 0.15, y, r - heel, y)
    .lineTo(l + heel, y).quadraticCurveTo(l + radius * 0.15, y, l, y - heel)
    .lineTo(l, t + shoulder).quadraticCurveTo(l + radius, t, l + shoulder, t).closePath();
}

/** Render-only hull, skins and wet-side lights. There is no dependency back into the level map. */
export class HousingHull {
  readonly mask = new Graphics();
  readonly shell = new Graphics();
  readonly trim = new Graphics();
  readonly waterLight = new Container();
  private readonly lamps: { id: number; beam: Graphics }[] = [];

  /**
   * `shelled` rooms bring their own painted hull: no skin or casing is drawn for them. `framed` ones
   * (paintedRoom.ts) also have painted doorways, so the joints into them stop short and leave those showing.
   */
  constructor(level: BaseLevel | null, private readonly layout: BaseLayout | null, tile: number,
    private readonly shelled: ReadonlySet<number> = new Set(), private readonly framed: ReadonlySet<number> = new Set(),
    /** Painted rooms with a hatch in the ceiling and floor: how far a joint reaches in to clear it (paintedRoom.ts `hatch`). */
    private readonly hatches: ReadonlyMap<number, { ceil: number; floor: number }> = new Map()) {
    if (level && layout) this.buildEarth(level, layout, tile);
  }

  /**
   * Europa's base (Colin, Nov 29, 2026: "I prefer these code drawn perimeters as opposed to the cropped
   * art ... Let's do that for Europa as well"): the same shells round its rooms, joints at its doorways
   * and ladders. Rooms are in tiles; `doors` are the x of a doorway (between two rooms) and its floor
   * row; `ladders` the x and the top of the room below.
   */
  static forRooms(rooms: { kind: string; tx0: number; ty0: number; tw: number; th: number }[], doors: { x: number; floorTy: number }[], ladders: { x: number; y: number }[], tile: number): HousingHull {
    const h = new HousingHull(null, null, tile);
    for (const r of rooms) {
      const x = r.tx0 * tile;
      const y = r.ty0 * tile;
      const w = r.tw * tile;
      const ht = r.th * tile;
      const tube = r.kind === 'corridor';
      h.drawSkin({ l: x + (tube ? 24 : 18), r: x + w - (tube ? 24 : 18), t: y + (tube ? 26 : 5), b: y + ht - (tube ? 22 : 12) }, tube ? 31 : 39, tube ? 30 : 39, 15);
    }
    for (const d of doors) {
      const top = (d.floorTy - 3) * tile;
      h.drawJoint({ l: d.x - 34, r: d.x + 34, t: top - 15, b: d.floorTy * tile + 27 }, false);
    }
    for (const l of ladders) h.drawJoint({ l: l.x - 46, r: l.x + 46, t: l.y - 35, b: l.y + 38 }, true);
    return h;
  }

  private buildEarth(level: BaseLevel, layout: BaseLayout, tile: number): void {
    for (const room of level.rooms) {
      const x = room.tx0 * tile;
      const y = room.ty0 * tile;
      const w = room.tw * tile;
      const h = room.th * tile;
      // (A shelled room still needs its part of the mask, so its lines and lamps aren't clipped.)
      if (this.shelled.has(room.piece.id)) this.mask.rect(x + 1, y + 1, w - 2, h - 1).fill(0xffffff); // (inset: a neighbour's wall tiles overlap by half a unit)
      else this.drawModule(room, x, y, w, h);
      this.drawSaddles(room, x, y, w, h, tile);
      if (room.kind === 'dock' || room.kind === 'tank' || room.kind === 'gtank' || room.kind === 'dome') {
        const bottom = y + h - 13;
        for (const k of room.kind === 'dock' ? [0.26, 0.73] : [0.55]) this.drawLamp(room.piece.id, x + w * k, bottom);
      }
      for (const c of collarsOf(room.piece)) {
        if (c.dir !== 'U') continue;
        const other = layout.collarPartner(c);
        if (!other || !isDone(other)) continue;
        // The ladder is centred in tile CW / 2, half a tile right of the cell seam.
        const cx = x + (c.gx - room.piece.gx + 0.5) * w / room.w + tile / 2;
        // A painted hatch is cleared by a joint that reaches past it, in this room and in the one above.
        const down = this.hatches.get(room.piece.id)?.ceil ?? (this.framed.has(room.piece.id) ? 26 : 38);
        this.drawJoint({ l: cx - 46, r: cx + 46, t: y - 35 - (this.hatches.get(other.id)?.floor ?? 0), b: y + down }, true);
      }
    }
    for (const d of level.doors) {
      const x = (d.tx + (d.dir === 'R' ? 1 : 0)) * tile;
      const top = (d.floorTy - 3) * tile;
      if (!d.sealed && d.dir === 'R') {
        const from = level.rooms.find((q) => q.tx0 + q.tw - 1 === d.tx && d.floorTy >= q.ty0 && d.floorTy < q.ty0 + q.th);
        // (A painted dome leaves its doorway open on this side too, so the sleeve stops short of its frame.)
        const reach = (id?: number) => (id !== undefined && this.shelled.has(id) ? 12 : 34);
        this.drawPassage({ l: x - reach(from?.piece.id), r: x + reach(d.other.id), t: top - 15, b: d.floorTy * tile + 27 },
          deckLip(from?.kind), deckLip(d.other.kind));
      }
      else if (d.sealed) {
        const side = d.dir === 'R' ? 1 : -1;
        this.drawJoint({ l: x + (side > 0 ? -40 : -4), r: x + (side > 0 ? 4 : 40), t: top - 12, b: d.floorTy * tile + 19 }, false, true);
      }
    }
    this.update();
  }

  update(): void {
    if (!this.layout) return;
    for (const { id, beam } of this.lamps) beam.visible = this.layout.powered.has(id);
  }

  destroy(): void {
    this.mask.destroy();
    this.shell.destroy();
    this.trim.destroy();
    destroyTree(this.waterLight);
  }

  private drawModule(room: Room, x: number, y: number, w: number, h: number): void {
    if (room.kind === 'dock') {
      // A dry observation deck above a narrower, separately framed wet berth.
      this.drawSkin({ l: x + 48, r: x + w - 48, t: y + 211, b: y + h - 23 }, 57, 67, 16, true);
      this.drawSkin({ l: x + 18, r: x + w - 18, t: y - 12, b: y + 247 }, 54, 33, 26);
      return;
    }
    const tube = room.kind === 'corridor' || room.kind === 'shaft';
    const dome = room.kind === 'dome';
    const habitat = room.kind === 'tank' || room.kind === 'gtank' || room.kind === 'farm';
    const b = { l: x + (tube ? 24 : 18), r: x + w - (tube ? 24 : 18),
      t: y + (tube ? 26 : dome ? -23 : habitat ? -10 : 5), b: y + h - (tube ? 22 : 12) };
    this.drawSkin(b, dome ? 86 : tube ? 31 : habitat ? 48 : 39, dome ? 55 : tube ? 30 : 39, dome ? 33 : 15);
    if (dome) {
      this.trim.moveTo(b.l + 105, b.t + 13).lineTo(b.r - 105, b.t + 13)
        .stroke({ color: 0x486367, width: 3.5, cap: 'round' });
      for (const side of [-1, 1]) {
        const px = x + w / 2 + side * w * 0.36;
        this.trim.moveTo(px, b.t + 6).lineTo(px + side * 30, y + 33)
          .stroke({ color: 0x7c9892, width: 10, alpha: 0.52, cap: 'round' });
      }
    }
  }

  private drawSkin(b: Box, shoulder: number, heel: number, radius: number, wet = false): void {
    shell(this.mask, b, shoulder, heel, radius).fill(0xffffff);
    shell(this.shell, b, shoulder, heel, radius).fill(skin);
    const g = this.trim;
    // Heavy cast-iron outer pressure casing + subtle weathered tarnished-brass inner trim seam.
    shell(g, b, shoulder, heel, radius).stroke({ color: 0x111a1d, width: 11 });
    shell(g, b, shoulder, heel, radius).stroke({ fill: cast, width: 6.5 });
    shell(g, b, shoulder, heel, radius).stroke({ fill: brassTrim, width: 1.6, alpha: 0.72 });
    const { l, r, t, b: y } = b;
    if (!wet) {
      g.moveTo(l + 6, t + shoulder).quadraticCurveTo(l + radius, t + 7, l + shoulder + 2, t + 7)
        .lineTo(r - shoulder - 2, t + 7).quadraticCurveTo(r - radius, t + 7, r - 6, t + shoulder)
        .stroke({ fill: cast, width: 7.5, cap: 'round' });
      g.moveTo(l + shoulder + 8, t + 5).lineTo(r - shoulder - 8, t + 5)
        .stroke({ color: 0x9aa494, width: 1.2, alpha: 0.36, cap: 'round' });
    }
    g.moveTo(l + 7, y - heel).quadraticCurveTo(l + heel * 0.52, y - 6, l + heel + 3, y - 5)
      .lineTo(r - heel - 3, y - 5).quadraticCurveTo(r - heel * 0.52, y - 6, r - 7, y - heel)
      .stroke({ color: 0x2a3738, width: 5.5, cap: 'round' });
    // Rivet row along the top and bottom hull flange plates.
    const topSpan = (r - shoulder - 14) - (l + shoulder + 14);
    const topCount = Math.max(2, Math.floor(topSpan / 34));
    for (let i = 0; i <= topCount; i++) {
      const rx = l + shoulder + 14 + (topSpan * i) / topCount;
      g.circle(rx, t + 7.2, 2.0).fill(0x1b2325);
      g.circle(rx - 0.5, t + 6.7, 0.85).fill({ color: 0xc2a464, alpha: 0.8 });
    }
    const botSpan = (r - heel - 16) - (l + heel + 16);
    const botCount = Math.max(2, Math.floor(botSpan / 40));
    for (let i = 0; i <= botCount; i++) {
      const rx = l + heel + 16 + (botSpan * i) / botCount;
      g.circle(rx, y - 5.2, 1.8).fill(0x161f21);
      g.circle(rx - 0.4, y - 5.6, 0.7).fill({ color: 0x988964, alpha: 0.65 });
    }
  }

  private drawJoint(b: Box, vertical: boolean, sealed = false): void {
    const { l, r, t, b: y } = b;
    this.mask.roundRect(l, t, r - l, y - t, 10).fill(0xffffff);
    this.shell.roundRect(l, t, r - l, y - t, 10).fill(0x212c2e);
    const g = this.trim;
    g.roundRect(l, t, r - l, y - t, 10).stroke({ color: 0x121b1e, width: 5.5 });
    g.roundRect(l + 1.5, t + 1.5, r - l - 3, y - t - 3, 9).stroke({ fill: cast, width: 2.8 });
    g.roundRect(l + 2.5, t + 2.5, r - l - 5, y - t - 5, 8).stroke({ fill: brassTrim, width: 1.0, alpha: 0.65 });
    if (vertical) {
      for (const v of [t + 6, y - 12]) {
        g.roundRect(l - 4, v, r - l + 8, 8, 3).fill(cast).stroke({ color: 0x161f22, width: 1.2 });
        for (let rx = l + 4; rx <= r - 4; rx += 16) {
          g.circle(rx, v + 4, 1.4).fill(0x1b2325);
          g.circle(rx - 0.3, v + 3.6, 0.55).fill(0xb89a58);
        }
      }
    } else {
      for (const px of [l + 6, r - 12]) {
        g.roundRect(px, t + 5, 6, y - t - 10, 2.5).fill(cast).stroke({ color: 0x151e20, width: 1.1 });
        for (let py = t + 14; py <= y - 14; py += 20) {
          g.circle(px + 3, py, 1.5).fill(0x192224);
          g.circle(px + 2.6, py - 0.4, 0.55).fill(0xc4a460);
        }
      }
      if (sealed) g.roundRect((l + r) / 2 - 4, t + 7, 8, 4, 1.6).fill(0xe4b262);
    }
  }

  /**
   * P15b: an open side doorway reads as one passage between two rooms: a lit sleeve in the corridor's
   * wall colour (not a shut slab), a threshold plate at the floor line, and the same thin jambs and
   * lintel every time. `b.b` is 27 below the floor surface.
   */
  private drawPassage(b: Box, leftLip: number, rightLip: number): void {
    const { l, r, t, b: y } = b;
    const floor = y - 27;
    this.mask.roundRect(l, t, r - l, y - t, 6).fill(0xffffff);
    this.shell.roundRect(l, t, r - l, y - t, 6).fill(passageWall);
    const g = this.trim;
    // Hull below the floor, and the lintel above the opening.
    g.rect(l, floor, r - l, y - floor).fill(0x1c2729);
    g.rect(l, t, r - l, 7).fill(cast);
    g.rect(l, t + 7, r - l, 1.5).fill({ color: 0x0f171a, alpha: 0.7 });
    const a = l - 3, z = r + 3;
    const nearL = floor + leftLip, nearR = floor + rightLip;
    g.poly([a, floor - 6, z, floor - 6, z, nearR, a, nearL]).fill(threshold);
    g.poly([a, nearL, z, nearR, z, nearR + 6, a, nearL + 6]).fill(cast);
    g.moveTo(a, nearL).lineTo(z, nearR).stroke({ color: 0xb59859, width: 1.3 });
    for (const x of [l + 2, r - 2]) {
      g.circle(x, floor + 5, 1.25).fill(0x574833);
      g.circle(x, floor + 4.6, 0.65).fill(0xdbc18c);
    }
    // Slim jambs with a rivet or two, where each room's wall meets the sleeve.
    for (const px of [l, r - 4]) {
      g.rect(px, t, 4, floor - t).fill(cast);
      g.rect(px + (px === l ? 3 : 0), t, 1, floor - t).fill({ color: 0x0f171a, alpha: 0.6 });
      for (const py of [t + 24, (t + floor) / 2, floor - 22]) g.circle(px + 2, py, 1.1).fill({ color: 0xb89a58, alpha: 0.8 });
    }
  }

  private drawSaddles(room: Room, x: number, y: number, w: number, h: number, tile: number): void {
    const step = w / room.w;
    for (let k = 0; k < room.w; k++) {
      if (this.layout?.pieceAt(room.piece.gx + k, room.piece.gy - 1)) continue;
      for (const u of [22 / CELL, 1 - 22 / CELL]) {
        const px = x + (k + u) * step;
        const py = this.shelled.has(room.piece.id)
          ? y + h - tile + deckLip(room.kind) + 7
          : y + h - (room.kind === 'corridor' ? tile * 0.59 : tile * 0.45);
        this.trim.poly([px - 22, py - 7, px + 22, py - 7, px + 15, py + 12, px - 15, py + 12]).fill(cast);
        this.trim.rect(px - 10, py + 10, 20, 4).fill(0x33494d);
      }
    }
  }

  private drawLamp(id: number, x: number, y: number): void {
    const beam = new Graphics().moveTo(x - 7, y).lineTo(x + 8, y)
      .quadraticCurveTo(x + 39, y + 56, x + 96, y + 143)
      .lineTo(x - 64, y + 143).quadraticCurveTo(x - 20, y + 50, x - 7, y).closePath().fill(spill)
      .roundRect(x - 10, y - 1, 20, 7, 3).fill(0x5f7c74)
      .roundRect(x - 6, y + 2, 12, 2.5, 1).fill(0xaed6bd);
    this.waterLight.addChild(beam);
    this.lamps.push({ id, beam });
  }
}
