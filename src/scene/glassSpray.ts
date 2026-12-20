import { Assets, Graphics, Sprite, Texture } from 'pixi.js';
import nozzleUrl from '../art/tanks/washer.webp?url&no-inline';

/** The fan lands at the pointer. Keep the handle on the near side of the glass. */
export class GlassSpray {
  readonly nozzle = new Sprite(Texture.EMPTY);
  private loading = false;
  private flecks: { x: number; y: number; age: number; vx: number; vy: number }[] = [];

  constructor() {
    this.nozzle.visible = false;
    this.nozzle.anchor.set(0, .5);
  }

  prepare(): void {
    if (this.loading) return;
    this.loading = true;
    void Assets.load<Texture>(nozzleUrl).then(t => { this.nozzle.texture = t; })
      .catch(() => { this.loading = false; }); // The jet still works without the handle.
  }

  lift(x: number, y: number, scale: number, strength: number): void {
    for (let i = 0; i < 1 + strength * 3 && this.flecks.length < 28; i++) {
      const drift = Math.random() * 2 - 1;
      this.flecks.push({ x: x + drift * scale * 21, y, age: 0,
        vx: drift * scale * 48, vy: -(25 + Math.random() * 50) * scale });
    }
  }

  reset(): void {
    this.nozzle.visible = false;
    this.flecks.length = 0;
  }

  draw(g: Graphics, dt: number, time: number, scale: number, width: number,
       x: number, y: number, radius: number, active: boolean, down: boolean): void {
    for (let i = this.flecks.length - 1; i >= 0; i--) {
      const f = this.flecks[i];
      f.age += dt * 1.9;
      if (f.age >= 1) { this.flecks.splice(i, 1); continue; }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      g.ellipse(f.x, f.y, 2.5 * scale, 1.3 * scale).fill({ color: 0x99ae59, alpha: .9 * (1 - f.age) });
    }
    this.nozzle.visible = active && this.nozzle.texture !== Texture.EMPTY;
    if (!active) return;
    const lean = Math.max(-.68, Math.min(.68, (width * .5 - x) / (125 * scale)));
    const nx = x + lean * scale * 43, ny = y + scale * 46;
    this.nozzle.position.set(nx, ny);
    this.nozzle.rotation = Math.atan2(ny - y, nx - x);
    this.nozzle.width = 68 * scale;
    this.nozzle.height = 12 * scale;
    if (!down) {
      g.ellipse(x, y, radius, radius * .68).stroke({ color: 0xffedbd, width: scale, alpha: .6 });
      return;
    }
    g.poly([nx, ny, x - radius, y, x, y - radius * .28, x + radius, y])
      .fill({ color: 0xd2f1ed, alpha: .19 });
    for (let i = 0; i < 11; i++) {
      const u = i / 5 - 1, step = (time * 6 + i * .618) % 1;
      const dx = x + u * radius - nx, dy = y - (1 - u*u) * radius * .22 - ny;
      g.moveTo(nx + dx * step, ny + dy * step)
        .lineTo(nx + dx * step * .43, ny + dy * step * .43)
        .stroke({ color: 0xf5ffff, width: scale * 1.3, alpha: .52 });
      g.circle(nx + dx * (1 + step * .14), ny + dy * (1 + step * .26), scale * (1 + step))
        .fill({ color: 0xe7fff9, alpha: .86 * (1 - step) });
    }
  }
}
