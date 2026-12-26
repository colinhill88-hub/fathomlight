import { Rectangle, Texture } from 'pixi.js';
import { artNear, streamTexture } from './artStream';
import machine from './wild/machine.json';
import shelf from './wild/shelf.json';
import door from './wild/door.json';
import scrap from './wild/scrap.json';
import heart from './wild/heart.json';
import trench from './wild/trench.json';
import iron from './wild/iron.json';

/**
 * Old machinery and stonework in the open water, painted, one picture for each stretch of the sea:
 *  - machine (P57): the boom gate and its post, the air relay and its float, the rusted strongbox and
 *    KD-1's lost cargo cradle,
 *  - shelf (P58): the wreck shelf's flow vane and hinge, heavy salvage, round hatches, shelter rocks
 *    and hidden locker,
 *  - door (P59): the Sanctum's stone door shut and open, the light in its grooves, and the rings
 *    round the song-locks,
 *  - scrap (P60): the shelf's scattered plates, ribs, chain and cable, the silt slump over the hidden
 *    hollow, and the drill seam with its grotto's crystals,
 *  - heart (P61): the shell of the Sanctum's heart, the light in its grooves, and the lens of light in
 *    each song-lock,
 *  - trench (P62): the crushed probe, two vent chimneys, the mineral plug of the cleft, the smoke over
 *    the vents, and the hot light in the chimneys' cracks (`vent_light` fits the older vent painting),
 *  - iron (P63): the old lamp post of the black chamber, and the two sides of a chain link.
 * Made by scripts/prep-wild.mjs. With `?art=procedural` there are none, and the code-drawn versions
 * are used.
 */
const files = import.meta.glob<string>('./wild/{machine,shelf,door,scrap,heart,trench,iron}.webp', { eager: true, import: 'default', query: '?url&no-inline' });

type Named<T extends { frames: object }> = Record<keyof T['frames'], Texture>;
export type MachineArt = Named<typeof machine>;
export type ShelfArt = Named<typeof shelf>;
export type DoorArt = Named<typeof door>;
export type ScrapArt = Named<typeof scrap>;
export type HeartArt = Named<typeof heart>;
export type TrenchArt = Named<typeof trench>;
export type IronArt = Named<typeof iron>;

let machineArt: MachineArt | undefined;
let shelfArt: ShelfArt | undefined;
let doorArt: DoorArt | undefined;
let scrapArt: ScrapArt | undefined;
let heartArt: HeartArt | undefined;
let trenchArt: TrenchArt | undefined;
let ironArt: IronArt | undefined;

export const getMachineArt = (): MachineArt | undefined => machineArt;
export const getShelfArt = (): ShelfArt | undefined => shelfArt;
export const getDoorArt = (): DoorArt | undefined => doorArt;
export const getScrapArt = (): ScrapArt | undefined => scrapArt;
export const getHeartArt = (): HeartArt | undefined => heartArt;
export const getTrenchArt = (): TrenchArt | undefined => trenchArt;
export const getIronArt = (): IronArt | undefined => ironArt;

function load<T extends { size: number[]; frames: object }>(name: string, sheet: T, near: boolean): Named<T> | undefined {
  const url = files[`./wild/${name}.webp`];
  if (!url) return undefined;
  const source = streamTexture(url, sheet.size[0], sheet.size[1], { near, mipmaps: true }).source;
  const frames = Object.entries(sheet.frames as Record<string, number[]>);
  return Object.fromEntries(frames.map(([n, [x, y, w, h]]) => [n, new Texture({ source, frame: new Rectangle(x, y, w, h) })])) as Named<T>;
}

export function loadMachineArt(): void {
  machineArt = load('machine', machine, artNear(7000, 14500));
  shelfArt = load('shelf', shelf, artNear(18500, 27000));
  doorArt = load('door', door, artNear(29000, 32800));
  scrapArt = load('scrap', scrap, artNear(18500, 28000));
  heartArt = load('heart', heart, artNear(29000, 32800));
  trenchArt = load('trench', trench, artNear(26500, 32800));
  ironArt = load('iron', iron, artNear(0, 3500) || artNear(16500, 19500));
}
