import { WashMask } from './washMask';
import { Sprite, Texture } from 'pixi.js';

/** Small alpha map shared by the picture and progress meter. No GPU readback. */
export class GlassFilm {
  readonly sprite: Sprite;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pixels: ImageData;
  readonly mask: WashMask;
  private dirty = true;
  private lastPatch?: { x: number; y: number };

  get hint() { return this.lastPatch; }

  constructor(width: number, height: number, soil: number, tank: number) {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 384 / Math.max(width, height));
    const w = canvas.width = Math.ceil(width * scale);
    const h = canvas.height = Math.ceil(height * scale);
    this.ctx = canvas.getContext('2d')!;
    this.pixels = this.ctx.createImageData(w, h);
    this.sprite = new Sprite(Texture.from(canvas));
    this.sprite.width = width;
    this.sprite.height = height;
    this.mask = new WashMask(this.pixels, soil, tank);
  }

  get remaining(): number { return this.mask.remaining; }

  draw(width: number, height: number, washing: boolean): void {
    this.sprite.visible = this.remaining > 0;
    if (!this.remaining) return;
    this.sprite.width = width;
    this.sprite.height = height;
    this.sprite.alpha = washing ? .94 : .12;
    if (!this.dirty) return;
    // Guide the final pass to real residue, even when two islands remain.
    this.lastPatch = undefined;
    if (washing && this.remaining < .15) {
      const { data, width, height } = this.pixels;
      let strongest = 3;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > data[strongest]) strongest = i;
      }
      const pixel = strongest >>> 2;
      this.lastPatch = { x: (pixel % width + .5) / width, y: (Math.floor(pixel / width) + .5) / height };
    }
    this.ctx.putImageData(this.pixels, 0, 0);
    this.sprite.texture.source.update();
    this.dirty = false;
  }

  wipe(ax: number, ay: number, bx: number, by: number, radius: number): boolean {
    const hit = this.mask.wipe(ax, ay, bx, by, radius, this.sprite.width, this.sprite.height);
    if (hit) this.dirty = true;
    return hit;
  }

  destroy(): void { this.sprite.destroy({ texture: true, textureSource: true }); }
}
