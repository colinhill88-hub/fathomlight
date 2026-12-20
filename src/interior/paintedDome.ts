import { Container, Mesh, MeshGeometry, Sprite, Rectangle, Texture } from 'pixi.js';
import type { RoomLayers } from './roomArt';
import type { Light } from '../fx/lighting';

/**
 * The painted Habitat Dome (A5-01d): two layers of one painting round the dome room. The back layer
 * (walls, windows, ladder, rear rail) sits behind everything in the room; the front layer (hull
 * frame, deck beam, front rail) sits in front of Kestrel. The windows are clear, so the live ocean
 * outside the housing shows through them. Render only: tiles, ladders and doors are unchanged.
 *
 * The painting is 2048 × 1536 with the upper walkline at y 750 and the lower at y 1280, which is
 * 2.208 px a level unit for the 240-unit deck spacing. Its ladder (x 545), airlock (x 1024) and
 * planner (x 1455) sit right at that scale too, but its side bays are wider than the room (the
 * painted interior would be about 720 units against 560). So each layer is a mesh whose columns
 * narrow only the bays outside the ladder and the planner.
 */

/** The painted area each runtime file was cropped to, in master pixels (see docs/art/SOURCES.md). */
const BACK = { x: 214, y: 172, w: 1620, h: 1148 };
const FRONT = { x: 88, y: 116, w: 1872, h: 1260 };

/** Master x to room units from the room's left edge (the room is 640 wide), straight between points. */
const COLUMNS: [number, number][] = [
  [88, -37], [180, -12], [228, 0], [488, 74], [1024, 320], [1455, 510], [1822, 640], [1868, 655], [1960, 685],
];
const PX_PER_UNIT = 530 / 240;
/** The upper walkline, in the painting and from the room's top. */
const DECK_PX = 750;
const DECK_Y = 200;
/** The painted crown's top. */
const CROWN_PX = 116;
/** A covered crown is pressed from this row up: high enough to leave the rails and everything below alone. */
const SQUASH_PX = 600;
/** Where the crown stops when another piece sits on top of the dome (the drawn hull's old height). */
const COVERED_TOP = -23;
/** A doorway is the three tiles above the lower floor. */
const DOOR_PX: [number, number] = [1015, 1280];

function roomX(px: number): number {
  let i = 1;
  while (i < COLUMNS.length - 1 && px > COLUMNS[i][0]) i++;
  const [a, b] = [COLUMNS[i - 1], COLUMNS[i]];
  return a[1] + ((px - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
}

function roomY(py: number, covered: boolean): number {
  const even = (v: number) => DECK_Y + (v - DECK_PX) / PX_PER_UNIT;
  if (!covered || py >= SQUASH_PX) return even(py);
  return COVERED_TOP + ((py - CROWN_PX) / (SQUASH_PX - CROWN_PX)) * (even(SQUASH_PX) - COVERED_TOP);
}

/**
 * The front layer's bars that Kestrel passes behind (painting pixels: the rail and the deck beam),
 * so his unlit lamp and nozzle dots, which are drawn after the lit room, can be hidden behind them.
 */
const OCCLUDERS: [number, number, number, number][] = [
  [493, 622, 755, 636], [493, 688, 755, 700], [494, 624, 509, 752], [609, 624, 625, 752], [737, 624, 753, 752],
  [508, 613, 573, 628], [508, 669, 573, 686], [563, 613, 574, 691], [188, 776, 1858, 828],
];

/** Sea light through the windows of a dome with no power: [x, y, radius, intensity] in room units. */
const SEA_LIGHT: [number, number, number, number][] = [
  [180, 70, 300, 0.62], [460, 70, 300, 0.62], [170, 340, 250, 0.42], [470, 340, 250, 0.42],
];

export interface DomeShape {
  /** A doorway leads out on this side: the frame across it and the outer port collar are left off. */
  openLeft: boolean;
  openRight: boolean;
  /** A piece sits on top of the dome. */
  covered: boolean;
}

/** Geometry is shared by every visit with the same shape, so room changes allocate nothing new. */
const cache = new Map<string, MeshGeometry>();

function geometry(crop: typeof BACK, shape: DomeShape, front: boolean): MeshGeometry {
  const openLeft = front && shape.openLeft;
  const openRight = front && shape.openRight;
  const key = `${front}|${openLeft}|${openRight}|${shape.covered}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const within = (v: number, lo: number, hi: number) => v > lo && v < hi;
  const xs = [crop.x, ...COLUMNS.map((c) => c[0]).filter((v) => within(v, crop.x, crop.x + crop.w)), crop.x + crop.w];
  const ys = [crop.y, ...[SQUASH_PX, DOOR_PX[0], DOOR_PX[1]].filter((v) => within(v, crop.y, crop.y + crop.h)), crop.y + crop.h];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const py of ys) for (const px of xs) {
    positions.push(roomX(px), roomY(py, shape.covered));
    uvs.push((px - crop.x) / crop.w, (py - crop.y) / crop.h);
  }
  for (let j = 0; j < ys.length - 1; j++)
    for (let i = 0; i < xs.length - 1; i++) {
      const doorway = ys[j] >= DOOR_PX[0] && ys[j + 1] <= DOOR_PX[1];
      if (openLeft && (xs[i + 1] <= 180 || (doorway && xs[i + 1] <= 228))) continue;
      if (openRight && (xs[i] >= 1868 || (doorway && xs[i] >= 1822))) continue;
      const a = j * xs.length + i;
      const b = a + xs.length;
      indices.push(a, a + 1, b + 1, a, b + 1, b);
    }
  const geo = new MeshGeometry({ positions: new Float32Array(positions), uvs: new Float32Array(uvs), indices: new Uint32Array(indices) });
  cache.set(key, geo);
  return geo;
}

/** The painting is far paler than the drawn walls, so it is held back a little under the same lamps. */
const POWERED = 0xd2ccc4;
/** Cooler for an unpowered dome: the painted lamps stop reading as lit. */
const UNPOWERED = 0xb4c4d8;

/** The painted layers for every dome in one level. */
export class PaintedDomes {
  readonly back = new Container({ label: 'painted dome, behind the room' });
  readonly front = new Container({ label: 'painted dome, in front of Kestrel' });
  private readonly domes: { id: number; x: number; y: number; back: Mesh; chart?: Sprite; socket?: Sprite; front: Mesh; bars: number[][]; sea: Light[] }[] = [];

  private readonly detailFrames: Texture[] = [];

  constructor(private readonly art: RoomLayers) {
    if (art.detail) {
      const { source, height } = art.detail;
      for (const left of [0, height, height * 2]) {
        this.detailFrames.push(new Texture({ source, frame: new Rectangle(left, 0, height, height) }));
      }
    }
  }

  survey(stage: 0 | 1 | 2, repaired: boolean): void {
    for (const { chart, socket } of this.domes) {
      if (socket) socket.visible = repaired;
      if (!chart) continue;
      chart.visible = stage > 0;
      if (stage) chart.texture = this.detailFrames[stage - 1];
    }
  }

  add(id: number, x: number, y: number, shape: DomeShape): void {
    const back = new Mesh({ geometry: geometry(BACK, shape, false), texture: this.art.back });
    const front = new Mesh({ geometry: geometry(FRONT, shape, true), texture: this.art.front! });
    back.position.set(x, y);
    front.position.set(x, y);
    this.back.addChild(back);
    this.front.addChild(front);
    const bars = OCCLUDERS.map(([x0, y0, x1, y1]) => [x + roomX(x0), y + roomY(y0, shape.covered), x + roomX(x1), y + roomY(y1, shape.covered)]);
    const sea = SEA_LIGHT.map(([lx, ly, radius, intensity]): Light => ({ x: x + lx, y: y + ly, radius, intensity, color: [0.5, 0.82, 0.95] }));
    // Centre between the ladder and the first rib, above the wood trim.
    const chart = this.detailFrames.length ? new Sprite(this.detailFrames[0]) : undefined;
    if (chart) {
      chart.anchor.set(0.5);
      chart.position.set(x + roomX(BACK.x + 488), y + roomY(BACK.y + 813, shape.covered));
      chart.width = chart.height = 78;
      this.back.addChild(chart);
    }
    // Charging socket between the lower wall lamp and the hanging fern.
    const socket = this.detailFrames[2] && new Sprite(this.detailFrames[2]);
    if (socket) {
      socket.anchor.set(0.5);
      socket.position.set(x + roomX(BACK.x + 1175), y + roomY(BACK.y + 842, shape.covered));
      socket.width = socket.height = 53;
      this.back.addChild(socket);
    }
    this.domes.push({ id, x, y, back, front, chart, socket, bars, sea });
  }

  update(powered: (id: number) => boolean): void {
    for (const d of this.domes) {
      d.back.tint = d.front.tint = powered(d.id) ? POWERED : UNPOWERED;
      if (d.chart) d.chart.tint = d.back.tint;
      if (d.socket) d.socket.tint = d.back.tint;
    }
  }

  /** The sea light in whichever domes have no power. */
  lights(powered: (id: number) => boolean): Light[] {
    return this.domes.flatMap((d) => (powered(d.id) ? [] : d.sea));
  }

  /** Is this point behind a painted bar of a front layer? */
  covers(x: number, y: number): boolean {
    return this.domes.some((d) => d.bars.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1));
  }

  /** The geometry is shared and stays; the textures belong to roomArt.ts. */
  destroy(): void {
    for (const frame of this.detailFrames) frame.destroy(false);
    for (const c of [this.back, this.front]) {
      for (const m of c.removeChildren()) m.destroy();
      c.destroy();
    }
    this.domes.length = 0;
  }
}
