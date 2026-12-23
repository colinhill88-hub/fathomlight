import { Container, Graphics } from 'pixi.js';
import { BUOY_X } from './terrain';

/** Where a friend's bottle floats: at the surface, a short swim from where a new game begins. */
export const BOTTLE_X = BUOY_X + 250;
const WATERLINE = 52;

/** A corked green-glass bottle with a warm egg inside, bobbing at the surface. */
export class DriftBottle {
  readonly view = new Container();
  readonly glow = new Graphics();
  private readonly body = new Container();
  x = BOTTLE_X;
  y = WATERLINE;

  constructor() {
    const g = new Graphics();
    // The egg and its little bed of weed, then the glass over them.
    g.ellipse(-8, 7, 17, 5).fill({ color: 0x5f7a3a });
    g.ellipse(-8, 1, 9, 7.5).fill({ color: 0xf4c98a });
    g.ellipse(-10, -1.5, 4.5, 3).fill({ color: 0xfff0cf, alpha: 0.9 });
    g.moveTo(-30, -9)
      .quadraticCurveTo(-34, 0, -30, 9)
      .quadraticCurveTo(-26, 13, -16, 13)
      .lineTo(8, 13)
      .quadraticCurveTo(20, 12, 24, 5.5)
      .lineTo(37, 4.5)
      .lineTo(37, -4.5)
      .lineTo(24, -5.5)
      .quadraticCurveTo(20, -12, 8, -13)
      .lineTo(-16, -13)
      .quadraticCurveTo(-26, -13, -30, -9)
      .fill({ color: 0x86b79a, alpha: 0.34 })
      .stroke({ color: 0x24423a, width: 2.2, alpha: 0.95 });
    g.moveTo(-24, -8.5).quadraticCurveTo(-8, -11, 9, -9).stroke({ color: 0xf2fff2, width: 2.2, alpha: 0.75, cap: 'round' });
    g.moveTo(-25, 9.5).quadraticCurveTo(-6, 11.5, 8, 10).stroke({ color: 0x1f3a33, width: 1.6, alpha: 0.4, cap: 'round' });
    g.roundRect(34.5, -5.4, 4, 10.8, 1.6).fill({ color: 0x9dc4a8, alpha: 0.7 }).stroke({ color: 0x24423a, width: 1.4 });
    g.roundRect(37, -4, 9, 8, 2).fill({ color: 0xb98a55 }).stroke({ color: 0x5d4023, width: 1.4 });
    // A twist of twine round the neck.
    for (const x of [27, 29.6, 32.2]) g.moveTo(x, -5.6).lineTo(x - 1, 5.6).stroke({ color: 0xd8c08c, width: 1.7 });
    this.body.addChild(g);
    this.view.addChild(this.body);
    this.view.visible = this.glow.visible = false;
  }

  update(time: number, here: boolean): void {
    this.view.visible = this.glow.visible = here;
    if (!here) return;
    this.x = BOTTLE_X + Math.sin(time * 0.31) * 16;
    this.y = WATERLINE + Math.sin(time * 1.25) * 4;
    this.body.position.set(this.x, this.y);
    this.body.rotation = -0.3 + Math.sin(time * 0.9) * 0.13;
    const p = 0.6 + 0.4 * Math.sin(time * 1.7);
    this.glow.clear();
    this.glow.circle(this.x - 7, this.y + 2, 46).fill({ color: 0xffc46b, alpha: 0.1 + 0.08 * p });
    this.glow.circle(this.x - 7, this.y + 2, 20).fill({ color: 0xffdf9e, alpha: 0.2 + 0.16 * p });
  }
}
