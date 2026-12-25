import { Rectangle, Texture } from 'pixi.js';
import { artNear, streamTexture } from './artStream';
import sheet from './wild/machine.json';

/**
 * P57: old machinery in the open water, painted: the boom gate and its post, the air relay and its
 * float, the rusted strongbox and KD-1's lost cargo cradle. One picture (scripts/prep-wild.mjs machines).
 * With `?art=procedural` there is none, and the code-drawn versions are used.
 */
const files = import.meta.glob<string>('./wild/machine.webp', { eager: true, import: 'default', query: '?url&no-inline' });

export type MachineArt = Record<keyof typeof sheet.frames, Texture>;

let active: MachineArt | undefined;

export function getMachineArt(): MachineArt | undefined {
  return active;
}

export function loadMachineArt(): void {
  const url = files['./wild/machine.webp'];
  if (!url) return;
  const [w, h] = sheet.size;
  const source = streamTexture(url, w, h, { near: artNear(7000, 14500), mipmaps: true }).source;
  active = Object.fromEntries(Object.entries(sheet.frames).map(([n, [x, y, fw, fh]]) => [n, new Texture({ source, frame: new Rectangle(x, y, fw, fh) })])) as MachineArt;
}
