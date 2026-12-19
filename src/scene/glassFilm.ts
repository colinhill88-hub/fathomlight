import { Sprite, Texture } from 'pixi.js';

/** Small alpha map shared by the picture and progress meter. No GPU readback. */
export class GlassFilm {
  readonly sprite: Sprite;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pixels: ImageData;
  private total = 0;
  private left = 0;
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
    if (soil < .014) return;
    let seed = tank + 1;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const data = this.pixels.data;
    // Irregular translucent blooms kept clear of the top bar and tool tray.
    for (let i = 0; i < 3 + Math.floor(soil * 18); i++) {
      const cx = w * (.07 + ((i * .382 + rand() * .12) % .86));
      const cy = h * (.28 + rand() * .38);
      const r = Math.min(w, h) * (.10 + rand() * .085);
      for (let y = Math.floor(h * .21); y < h * .73; y++) {
        for (let x = Math.max(0, Math.floor(cx - 2*r)); x < Math.min(w, cx + 2*r); x++) {
          const dx = (x - cx) / (1.45*r), dy = (y - cy) / r;
          const grain = rand();
          const density = 1 - dx*dx - dy*dy + .14*Math.sin(x*.43 + y*.22) + .18*Math.cos(y*.48 - x*.17);
          if (density <= 0) continue;
          const p = (y*w + x)*4;
          const a = Math.round(Math.min(1, density*2) * (85 + grain*92));
          if (a <= data[p+3]) continue;
          this.total += a - data[p+3];
          data.set([63 + 48*grain, 93 + 46*grain, 66 + 16*grain, a], p);
        }
      }
    }
    this.left = this.total;
  }

  get remaining(): number { return this.total ? this.left / this.total : 0; }

  draw(width: number, height: number, washing: boolean): void {
    this.sprite.visible = this.left > 0;
    if (!this.left) return;
    this.sprite.width = width;
    this.sprite.height = height;
    this.sprite.alpha = washing ? .86 : .12;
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
    const { width: w, height: h, data } = this.pixels;
    const sx = w / this.sprite.width, sy = h / this.sprite.height;
    const dx = bx - ax, dy = by - ay, length2 = dx*dx + dy*dy || 1;
    const x0 = Math.max(0, Math.floor((Math.min(ax,bx)-radius)*sx));
    const y0 = Math.max(0, Math.floor((Math.min(ay,by)-radius)*sy));
    const x1 = Math.min(w, Math.ceil((Math.max(ax,bx)+radius)*sx));
    const y1 = Math.min(h, Math.ceil((Math.max(ay,by)+radius)*sy));
    const before = this.left;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const p = (y*w+x)*4+3;
      if (!data[p]) continue;
      const u = (x+.5)/sx-ax, v = (y+.5)/sy-ay;
      const t = Math.max(0, Math.min(1, (u*dx+v*dy)/length2));
      const d = Math.hypot(u-t*dx, v-t*dy)/radius;
      if (d >= 1) continue;
      const removed = Math.ceil(data[p]*Math.min(1, (1-d)*6));
      data[p] -= removed;
      this.left -= removed;
    }
    if (this.left === before) return false;
    if (this.remaining <= .045) this.left = 0;
    this.dirty = true;
    return true;
  }

  destroy(): void { this.sprite.destroy({ texture: true, textureSource: true }); }
}
