import { bedsOf, machineData, strain } from '../game/factory';
import type { SaveData } from '../game/state';
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { release, type RoomLayers } from './roomArt';
import type { Light } from '../fx/lighting';

/**
 * Painted one-story rooms (A5-03c: the Lab; A5-03d: the Filter pump and Workshop; A5-03e: the Plate
 * press, Kelp farm and Revival pool; A5-03f: the Storage and Sorting pods, the first with a ceiling and floor
 * hatch: `hatch` is how far a joint to a room above or below must reach to cover that painted hatch). One painting per kind, behind everything in the room:
 * walls, equipment, floor and hull in one layer, its windows clear so the live ocean shows through.
 * Nothing in a one-story room passes in front of Kestrel, so there is no front layer. Render only:
 * tiles, ladders, doors and interaction spots are unchanged.
 *
 * `scripts/prep-painted-room.mjs` makes each image and prints these numbers, in room units from the
 * room's top left (a cell is 320 × 240, floor at 200). Paint outside the room's sides (port collars)
 * is drawn only on a side with no doorway. `parts` are pieces the game moves or shows (a ram, a plate,
 * cut kelp), kept in a strip under the painting: x, y is where each sits in the room, ax, ay where it
 * is in the image.
 */
// These passage paintings share the same pressure shell and registered openings.
const passage = {
  cells: 1, left: -11, top: 41, width: 341, height: 184,
  lamps: [[48, 77, 'bare'], [267, 77, 'bare']],
  sea: [[90, 83], [229, 83]],
  hatch: { ceil: 80, floor: 14 },
} as const;

export const PAINTED_ROOMS = {
  bracket: passage,
  lantern: passage,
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
  press: {
    cells: 2, left: -12, top: 7, width: 662, height: 212,
    lamps: [[104, 72, 'bare'], [438, 72, 'bare']],
    sea: [[156, 97], [435, 97]],
    /** The two cylinders the ram hangs from, where their painted stubs end, and how far it drops to the anvil. */
    rods: [247, 327], rodTop: 113, stroke: 15,
    /** The top of the anvil. */
    anvil: [287, 150],
    /** The rack's shelf, and the step from one stacked plate to the next. */
    rack: 177, plateStep: 8,
    parts: { ram: { x: 232, y: 113, w: 111, h: 23, ax: 0, ay: 216 }, plate: { x: 475, y: 105, w: 100, h: 15, ax: 115, ay: 216 } },
  },
  farm: {
    cells: 2, left: -12, top: 7, width: 663, height: 212,
    lamps: [[164, 60, 'bare'], [321, 60, 'bare'], [462, 60, 'bare']],
    sea: [[85, 65], [552, 65]],
    /** The middle of the growth bar, under the seed console's screens. */
    progress: [70, 139],
    parts: { harvest: { x: 547, y: 144, w: 33, h: 10, ax: 0, ay: 216 } },
  },
  storage: {
    cells: 1, left: -12, top: 39, width: 342, height: 181,
    lamps: [[48, 76, 'bare'], [268, 76, 'bare']],
    sea: [[90, 82], [227, 82]],
    /** Where the cases sit: the columns on each rack, each shelf's top, and the size of a case. */
    crates: { cols: [68, 88, 108, 212, 232, 252], rows: [98, 121, 144, 169], w: 17, h: 15 },
    /** The capacity meter's top left, on the middle wall. */
    meter: [128, 100],
    /** How far a joint must reach down from the ceiling, and up from the floor, to clear the painted hatches. */
    hatch: { ceil: 78, floor: 16 },
  },
  sorter: {
    cells: 1, left: -18, top: 50, width: 355, height: 170,
    lamps: [[79, 93, 'bare'], [112, 93, 'bare'], [207, 93, 'bare'], [239, 93, 'bare']],
    sea: [[15, 94], [304, 94]],
    crates: { cols: [47, 80, 113, 207, 239, 272], rows: [124, 155, 185], w: 22, h: 17 },
    meter: [148, 100],
    hatch: { ceil: 88, floor: 14 },
  },
  recomp: {
    cells: 2, left: -16, top: -2, width: 671, height: 227,
    lamps: [[136, 64, 'bare'], [208, 41, 'bare'], [440, 31, 'bare'], [522, 50, 'bare']],
    sea: [[109, 58], [550, 58]],
    /** The chamber's porthole: the glow the game draws behind it. */
    chamber: [397, 126],
  },
  works: {
    cells: 2, left: -15, top: 4, width: 678, height: 228,
    lamps: [[371, 27, 'bare'], [338, 98, 'bare']],
    sea: [[173, 61], [290, 79]],
    /** The ceiling hatch over the left cell: a joint to a room above reaches this far down (floor: none). */
    hatch: { ceil: 48, floor: 0 },
  },
  // One source per full-size brass lamp. The small fittings already have painted spill.
  junction: passage,
  /** The Moon pool dock (A5-03m): the pool bays are cleared for the live water; `console` is the painted dock console's screen. */
  dock: {
    cells: 4, left: -46, top: 0, width: 1379, height: 465,
    lamps: [[44, 97, 'bare'], [171, 96, 'bare'], [451, 126, 'bare'], [734, 111, 'bare'], [1225, 97, 'bare'], [192, 343, 'bare']],
    sea: [[461, 306], [1000, 306]],
    console: [184, 140],
    /** The two water bays (Sub Berth, Diver Entry Well), as the cleared holes in room units. */
    bays: [
      [[259, 281], [704, 281], [698, 331], [730, 383], [739, 488], [207, 488], [217, 414], [244, 344]],
      [[926, 281], [1075, 281], [1079, 344], [1089, 412], [1094, 488], [923, 488]],
    ] as [number, number][][],
  },
  /** The Crew quarters (A5-03o): bunk, window, gallery shelf and desk are painted; owned decor is placed over the shelf (343-597) and side tables. */
  bedroom: {
    cells: 3, left: 0, top: 0, width: 960, height: 480,
    lamps: [[147, 95, 'bare'], [184, 132, 'bare'], [712, 139, 'bare'], [608, 340, 'bare']],
    sea: [[66, 136], [174, 336]],
  },
  /** The Signal array (A5-03n): the decoder ring is painted on the lower story; `screen` is the middle of its glass, where the live Choir patterns play. */
  signal: {
    cells: 2, left: 0, top: 0, width: 640, height: 480,
    lamps: [[59, 120, 'bare'], [583, 120, 'bare']],
    sea: [[137, 118], [491, 117], [24, 159], [614, 159]],
    screen: [322, 371],
  },
  /** The Sanctuary tank room (A5-03p2): the painted opening is cleared (the `hole0` polygon, 67..717 by 54..418) for the live tank; the right-hand wall bay is plain, with the HABITAT and COLLECTION stations drawn live below. */
  gtank: {
    cells: 3, left: 5, top: 12, width: 944, height: 457,
    lamps: [[795, 139, 'bare']],
    sea: [[895, 235]],
  },
  /** The Salvage crane (A5-03l): the gantry beam is painted; the trolley, cable and hook are drawn live. */
  crane: {
    cells: 2, left: 0, top: 4, width: 640, height: 470,
    lamps: [[58, 120, 'bare'], [585, 120, 'bare']],
    sea: [[138, 117], [492, 117], [28, 147], [612, 147]],
  },
  /** The Riser shaft (A5-03k): three stories in one cell column; hatches painted in every floor. */
  shaft: {
    cells: 1, left: 1, top: 1, width: 318, height: 722,
    lamps: [[70, 75, 'bare'], [245, 75, 'bare'], [36, 303, 'bare'], [279, 298, 'bare'], [248, 492, 'bare']],
    sea: [[66, 119], [61, 337], [254, 342]],
    hatch: { ceil: 64, floor: 22 },
  },
  /** Corridors (A5-03i): the side-to-side one wears the junction's painting, the up/down one its own (`paintedKindOf`). */
  corridor: passage,
  vcorridor: {
    cells: 1, left: -11, top: 41, width: 341, height: 184,
    lamps: [[48, 77, 'bare'], [267, 77, 'bare']],
    sea: [[90, 83], [229, 83], [18, 120], [299, 119]],
    hatch: { ceil: 80, floor: 14 },
  },
  /** The power rooms (A5-03i): `rotor` is the propeller, a piece of the painting turned about `hub`. */
  turbine: {
    cells: 1, left: 0, top: 2, width: 320, height: 471,
    lamps: [[42, 95, 'bare']],
    sea: [[18, 105], [164, 125]],
    hub: [164, 131],
    parts: { rotor: { x: 104, y: 71, w: 120, h: 120, ax: 0, ay: 475 } },
  },
  /** `core` is the painted viewport: [x, y, radius]. */
  thermal: {
    cells: 1, left: 0, top: 3, width: 320, height: 470,
    lamps: [[42, 95, 'bare']],
    sea: [[18, 106]],
    core: [157, 140, 30],
  },
  /** Two decks in one cell (A5-03g). `hopper` is the painted sight window, `mash` the vat porthole: [x, y, radius]. */
  feeder: {
    cells: 1, left: 0, top: 2, width: 320, height: 471,
    lamps: [[42, 95, 'bare']],
    sea: [[81, 95], [22, 105], [55, 310]],
    hopper: { x: 140, y: 104, w: 48, h: 48 },
    mash: [164, 364, 23],
  },
  revive: {
    cells: 2, left: -12, top: 9, width: 664, height: 211,
    lamps: [[212, 56, 'bare'], [323, 56, 'bare'], [416, 56, 'bare']],
    sea: [[115, 66], [552, 66]],
    /** The middle of the pool's surface. */
    water: [321, 124],
  },
} as const;
export type PaintedKind = keyof typeof PAINTED_ROOMS;
/** The painted kind of a room: a corridor turned upright is the up/down one. */
export const paintedKindOf = (r: { kind: string } & ({ rot: number } | { piece: { rot: number } })): string =>
  r.kind === 'corridor' && ('piece' in r ? r.piece.rot : r.rot) % 2 === 1 ? 'vcorridor' : r.kind;
export const PAINTED_KINDS = Object.keys(PAINTED_ROOMS) as PaintedKind[];

const CELL_W = 320;
/** As paintedDome.ts: held back a little under the lamps, and cooler and darker without power. */
const POWERED = 0xd2ccc4;
const UNPOWERED = 0x93a4bd;
/** The tint of a painted room, for the pieces of it the level draws itself. */
export const paintedTint = (powered: boolean): number => (powered ? POWERED : UNPOWERED);
export interface Part { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly ax: number; readonly ay: number }

/** Finished ship stage, salvage slot, or a persistent scan or gear unlock. */
type DetailKey = 'visor' | 'cowl' | 'cvlog' | 'kelp' | 'coral' | 'vents' | number | { load: number };

export class PaintedShells {
  private readonly salvage = new Set<number>();

  hasSalvage(id: number): boolean { return this.salvage.has(id); }

  private readonly racks: { id: number; plants: Sprite[] }[] = [];
  private readonly details: { sprite: Sprite; key: DetailKey }[] = [];

  showKeepsakes(save: SaveData, stage: number): void {
    for (const { id, plants } of this.racks) {
      const beds = bedsOf(machineData(save, id));
      plants.forEach((sprite, i) => {
        const bed = beds[i];
        sprite.visible = !!bed;
        if (!bed) return;
        const t = sprite.texture;
        const x = strain(bed.crop) * t.frame.width;
        if (t.frame.x !== x) {
          t.frame.x = x;
          t.updateUvs();
          t.update();
        }
        sprite.width = 44 + 72 * bed.progress;
        sprite.height = 6 + 32 * bed.progress;
      });
    }
    for (const { sprite, key } of this.details) {
      sprite.visible = typeof key === 'number' ? stage === key
        : typeof key === 'object' ? save.craneQueue >= key.load
        : key === 'visor' || key === 'cowl' ? save.gear.includes(key) : save.scans.includes(key);
    }
  }

  readonly view = new Container({ label: 'painted rooms, behind' });
  private readonly rooms: { id: number; sprites: Sprite[]; lowerY: number; sea: Light[] }[] = [];
  /** Every live piece handed out by `part`, to free with the rest. */
  private readonly loose: Sprite[] = [];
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
    // A little more reflected light below the machinery catwalks. Split the
    // existing texture at the deck beam; no new shader light or texture upload.
    const split = ['feeder', 'thermal', 'turbine', 'signal', 'crane'].includes(kind);
    const slice = (x0: number, x1: number, top: number = spec.top, bottom = spec.top + spec.height) => {
      const frame = new Rectangle((x0 - spec.left) * px, (top - spec.top) * px, (x1 - x0) * px, (bottom - top) * px);
      const s = new Sprite(new Texture({ source, frame }));
      s.position.set(x + x0, y + top);
      s.width = x1 - x0;
      s.height = bottom - top;
      sprites.push(s);
      this.view.addChild(s);
    };
    // Inset hulls (notably the Sanctuary and shaft) don't cover the whole cell.
    // Sampling outside their frame stretched the edge pixels into the joint.
    const left = Math.max(0, spec.left);
    const right = Math.min(roomW, spec.left + spec.width);
    if (split) {
      slice(left, right, spec.top, 222);
      slice(left, right, 222);
    } else slice(left, right);
    // (A room whose hull has no port collar beyond its sides has nothing more to slice.)
    if (!open.left && spec.left < 0) slice(spec.left, 0);
    if (!open.right && spec.left + spec.width > roomW) slice(roomW, spec.left + spec.width);
    if (art.detail) {
      // Own only subframes. The room loader owns the shared texture across visits.
      const detail = art.detail;
      const frame = (left: number, top: number, width: number, height: number,
        cx: number, floor: number, w: number, h: number, key?: DetailKey) => {
        const crop = new Rectangle(left, top, width, height);
        const sprite = new Sprite(new Texture({ source: detail.source, frame: crop }));
        sprite.anchor.set(0.5, 1);
        sprite.position.set(x + cx, y + floor);
        sprite.width = w;
        sprite.height = h;
        if (key !== undefined) this.details.push({ sprite, key });
        sprites.push(sprite);
        this.view.addChild(sprite);
        return sprite;
      };
      if (kind === 'farm') {
        // Replace only the glass inside the brass seals. Lower strip holds three strains.
        const k = detail.height / 272;
        const plants: Sprite[] = [];
        for (const floor of [113, 177]) {
          frame(0, 0, detail.width, 108 * k, 317, floor, 380, 43);
          for (const cx of [192, 317, 442]) {
            plants.push(frame(0, 110 * k, detail.width / 3, 162 * k, cx, floor - 2, 44, 6));
          }
        }
        this.racks.push({ id, plants });
      } else if (kind === 'lab') {
        // Replace the top shelf only. The roof rib separates kelp from the other jars.
        const k = detail.width / 624;
        frame(0, 0, 420 * k, detail.height, 123, 86, 73, 21);
        const scans = ['kelp', 'coral', 'vents'] as const;
        scans.forEach((key, i) => {
          frame((426 + 66 * i) * k, 2 * k, 60 * k, 116 * k, [100, 130, 147][i], 86, 11, 21, key);
        });
      } else if (kind === 'crane') {
        this.salvage.add(id);
        // Two bins between the cradle jaws, with a third stacked in the middle.
        for (const [i, cx, bottom] of [[1, 290, 371], [2, 350, 371], [3, 320, 341]]) {
          frame(0, 0, detail.width, detail.height, cx, bottom, 58, 48, { load: i });
        }
      } else if (kind === 'workshop') {
        const k = detail.width / 420;
        frame(0, 0, 156 * k, detail.height, 123, 149, 43, 60, 'visor');
        frame(162 * k, 24 * k, 252 * k, 168 * k, 540, 147, 56, 37, 'cowl');
      } else if (kind === 'bedroom') {
        // Between the desk lamp and the bookcase, clear of the collectible shelves.
        frame(0, 0, detail.width, detail.height, 671, 350, 108, 56, 'cvlog');
      } else if (kind === 'works') {
        // Empty wall behind the brass stand, then one launch-platform miniature.
        const step = detail.width / 6;
        for (let i = 0; i <= 5; i++) {
          frame(i * step, 0, step, detail.height, 372, 187, 78, 157, i || undefined);
        }
      }
    }
    const sea = spec.sea.map(([lx, ly]): Light => ({ x: x + lx, y: y + ly, radius: 230, intensity: 0.55, color: [0.5, 0.82, 0.95] }));
    this.rooms.push({ id, sprites, sea, lowerY: split ? y + 222 : Infinity });
  }

  /** One more copy of a painting's live piece, at its place in the room whose top left is x, y. */
  part(kind: PaintedKind, art: RoomLayers, part: Part, x: number, y: number): Sprite {
    const source = art.back.source;
    const px = source.pixelWidth / PAINTED_ROOMS[kind].width;
    const s = new Sprite(new Texture({ source, frame: new Rectangle(part.ax * px, part.ay * px, part.w * px, part.h * px) }));
    s.position.set(x + part.x, y + part.y);
    s.width = part.w;
    s.height = part.h;
    this.loose.push(s);
    return this.view.addChild(s);
  }

  update(powered: (id: number) => boolean): void {
    for (const r of this.rooms) {
      const tint = powered(r.id) ? POWERED : UNPOWERED;
      for (const s of r.sprites) s.tint = tint === POWERED && s.y >= r.lowerY ? 0xfff4e7 : tint;
    }
  }

  lights(powered: (id: number) => boolean): Light[] {
    return this.rooms.flatMap((r) => (powered(r.id) ? [] : r.sea));
  }

  destroy(): void {
    for (const s of [...this.loose.splice(0), ...this.rooms.flatMap((r) => r.sprites)]) {
      const frame = s.texture;
      s.destroy();
      frame.destroy(false); // the frame only; the image is roomArt's
    }
    this.view.destroy();
    this.rooms.length = 0;
    for (const kind of this.held.splice(0)) release(kind);
  }
}
