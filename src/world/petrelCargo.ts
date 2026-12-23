import type { Graphics } from 'pixi.js';
import { getPropArt } from '../art/propArt';
import type { PetrelDelivery } from '../game/petrel';

/** Visual receipt only. The simulation has already paid for and counted the delivery. */
export interface Shipment {
  delivery: PetrelDelivery;
  works: number;
  start: number;
}

export function cargo(g: Graphics, delivery: PetrelDelivery, x: number, bottom: number, width: number, height: number): void {
  const texture = getPropArt().interior[`petrel_${delivery.id}`];
  if (texture) {
    const scale = Math.min(width / texture.width, height / texture.height);
    const w = texture.width * scale, h = texture.height * scale;
    g.rect(x - w / 2, bottom - h, w, h).fill({ texture, textureSpace: 'local' });
    return;
  }
  const w = width * .8, h = height * .72;
  g.roundRect(x - w / 2, bottom - h, w, h, 3).fill(0x735338).stroke({ color: 0xf0c479, width: 1.5 });
  g.rect(x - 2, bottom - h, 4, h).fill(0xd1a456);
}

export function ease(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}
