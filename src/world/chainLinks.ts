import { Container, Sprite } from 'pixi.js';
import { getIronArt } from '../art/machineArt';

/**
 * P63: a chain of painted links, face on and edge on by turns, laid along a bent line. Lay it again each
 * frame if its ends move: the links are kept. `pitch` is the way from one link to the next.
 */
export class ChainLinks {
  readonly view = new Container();
  private readonly links: Sprite[] = [];

  /** Nothing without the paintings: the caller draws its own. */
  static make(pitch: number): ChainLinks | undefined {
    return getIronArt() ? new ChainLinks(pitch) : undefined;
  }

  private constructor(private readonly pitch: number) {}

  /** From (x0, y0) to (x1, y1), pulled towards (cx, cy). */
  lay(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number): void {
    const art = getIronArt();
    if (!art) return;
    const long = (Math.hypot(x1 - x0, y1 - y0) + Math.hypot(cx - x0, cy - y0) + Math.hypot(x1 - cx, y1 - cy)) / 2;
    const n = Math.max(2, Math.round(long / this.pitch));
    while (this.links.length < n) {
      const sp = new Sprite(this.links.length % 2 ? art.link_side : art.link_face);
      sp.anchor.set(0.5);
      this.links.push(this.view.addChild(sp));
    }
    const at = (t: number, a: number, c: number, b: number) => (1 - t) * (1 - t) * a + 2 * t * (1 - t) * c + t * t * b;
    for (const [i, sp] of this.links.entries()) {
      sp.visible = i < n;
      if (i >= n) continue;
      const t = (i + 0.5) / n;
      sp.position.set(at(t, x0, cx, x1), at(t, y0, cy, y1));
      sp.rotation = Math.atan2(at(t + 0.01, y0, cy, y1) - at(t - 0.01, y0, cy, y1), at(t + 0.01, x0, cx, x1) - at(t - 0.01, x0, cx, x1)) - Math.PI / 2;
      sp.scale.set((this.pitch * 1.45) / sp.texture.height);
    }
  }
}
