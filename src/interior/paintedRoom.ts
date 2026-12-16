import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { release, type RoomLayers } from './roomArt';
import type { Light } from '../fx/lighting';

/**
 * Painted one-story rooms (A5-03c: the Lab; A5-03d: the Filter pump and Workshop). One painting per kind, behind everything in the room:
 * walls, equipment, floor and hull in one layer, its windows clear so the live ocean shows through.
 * Nothing in a one-story room passes in front of Kestrel, so there is no front layer. Render only:
 * tiles, ladders, doors and interaction spots are unchanged.
 *
 * `scripts/prep-painted-room.mjs` makes each image and prints these numbers, in room units from the
 * room's top left (a cell is 320 × 240, floor at 200). Paint outside the room's sides (port collars)
 * is drawn only on a side with no doorway.
 */
export const PAINTED_ROOMS = {
  lab: {
    cells: 1, left: -13, top: 18, width: 346, height: 202,
    /** The ceiling lamp and the desk lamp: 'bare' only casts light ('glow' would draw a bar over the painted lamp). */
    lamps: [[166, 65, 'bare'], [128, 121, 'bare']],
    /** Sea light through the two portholes when there is no power. */
    sea: [[66, 110], [263, 110]],
    /** The plotter's printing slot, where the decoding beacon blinks. */
    beacon: [228, 139],
  },
  filter: {
    cells: 1, left: -4, top: 18, width: 330, height: 199,
    lamps: [[161, 52, 'bare']],
    sea: [[161, 82]],
    /** Each glass vessel's water: its middle, surface and filter bed, where the bubbles rise. */
    vessels: [[91, 101, 144], [232, 101, 144]],
    /** The control panel's right-hand lamp. */
    gauge: [171, 119],
  },
  workshop: {
    cells: 2, left: -13, top: 12, width: 668, height: 208,
    lamps: [[327, 55, 'bare'], [271, 93, 'bare'], [369, 92, 'bare']],
    sea: [[184, 101], [450, 101]],
    /** Where the work on the bench is welded. */
    spark: [323, 141],
  },
} as const;
export type PaintedKind = keyof typeof PAINTED_ROOMS;
export const PAINTED_KINDS = Object.keys(PAINTED_ROOMS) as PaintedKind[];

const CELL_W = 320;
/** As paintedDome.ts: held back a little under the lamps, and cooler and darker without power. */
const POWERED = 0xd2ccc4;
const UNPOWERED = 0x93a4bd;

/** The painted one-story rooms of one level. */
export class PaintedShells {
  readonly view = new Container({ label: 'painted rooms, behind' });
  private readonly rooms: { id: number; sprites: Sprite[]; sea: Light[] }[] = [];
  private readonly held: PaintedKind[] = [];

  /** `art` must have come from `acquire(kind)`, once per kind; `destroy` releases it. */
  hold(kind: PaintedKind): void {
    this.held.push(kind);
  }

  add(kind: PaintedKind, art: RoomLayers, id: number, x: number, y: number, open: { left: boolean; right: boolean }): void {
    const spec = PAINTED_ROOMS[kind];
    const roomW = CELL_W * spec.cells;
    const source = art.back.source;
    const px = source.pixelWidth / spec.width;
    const sprites: Sprite[] = [];
    // A slice of the painting between two room x's, as a frame of the shared texture.
    const slice = (x0: number, x1: number) => {
      const frame = new Rectangle((x0 - spec.left) * px, 0, (x1 - x0) * px, source.pixelHeight);
      const s = new Sprite(new Texture({ source, frame }));
      s.position.set(x + x0, y + spec.top);
      s.width = x1 - x0;
      s.height = spec.height;
      sprites.push(s);
      this.view.addChild(s);
    };
    slice(0, roomW);
    if (!open.left) slice(spec.left, 0);
    if (!open.right) slice(roomW, spec.left + spec.width);
    const sea = spec.sea.map(([lx, ly]): Light => ({ x: x + lx, y: y + ly, radius: 230, intensity: 0.55, color: [0.5, 0.82, 0.95] }));
    this.rooms.push({ id, sprites, sea });
  }

  update(powered: (id: number) => boolean): void {
    for (const r of this.rooms) {
      const tint = powered(r.id) ? POWERED : UNPOWERED;
      for (const s of r.sprites) s.tint = tint;
    }
  }

  lights(powered: (id: number) => boolean): Light[] {
    return this.rooms.flatMap((r) => (powered(r.id) ? [] : r.sea));
  }

  destroy(): void {
    for (const r of this.rooms) for (const s of r.sprites) {
      const frame = s.texture;
      s.destroy();
      frame.destroy(false); // the frame only; the image is roomArt's
    }
    this.view.destroy();
    this.rooms.length = 0;
    for (const kind of this.held.splice(0)) release(kind);
  }
}
