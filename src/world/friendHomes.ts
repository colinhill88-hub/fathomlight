import { Container, Graphics, Sprite } from 'pixi.js';
import { getPropArt } from '../art/propArt';
import { HOME_SITES, homeBuilt, homeOpen, homeShare } from '../game/homes';
import type { SaveData } from '../game/state';
import { isHere, placeOf, WATERS, type StretchId } from '../game/sea';
import type { PointLight } from './scenery';
import { groundIn } from './terrain';

/**
 * P38: the homes Kestrel builds for his friends (rules in src/game/homes.ts). First a ring of shells the
 * friends lay on the sand, then brass ribs that fill with plate from the ground up as parts arrive, then the
 * whole painted home with its lamp lit.
 */
const WIDTH = 236;
/** Where the lamp and the two round windows are in the painting, as shares of its width and height. */
const LAMP = [0.374, 0.434];
const PANES = [[0.275, 0.495], [0.734, 0.495]];

interface Built {
  id: StretchId;
  x: number;
  y: number;
  view: Container;
  shells: Graphics;
  ribs: Graphics;
  body: Container;
  cover: Graphics;
  height: number;
  glow: Graphics;
  light: PointLight;
  /** As drawn: it rises to the real share while Kestrel watches. */
  share: number;
  /** The share its plating was last drawn at. */
  drawn: number;
}

export class FriendHomes {
  readonly view = new Container({ label: 'friend-homes' });
  readonly emissive = new Container();
  readonly glow = new Container();
  readonly lights: PointLight[] = [];
  private readonly all: Built[] = [];

  constructor(save: SaveData) {
    WATERS.forEach(({ id }, i) => {
      const { x } = HOME_SITES[id];
      const bed = (at: number) => groundIn(placeOf(id), at);
      const y = Math.max(bed(x - 80), bed(x), bed(x + 80));
      const face = i % 2 ? -1 : 1;
      const view = new Container();
      const shells = new Graphics();
      for (let k = 0; k < 15; k++) {
        const a = (k / 15) * Math.PI * 2;
        const sx = Math.cos(a) * 104;
        const sy = bed(x + sx) - y + Math.sin(a) * 9 + 1;
        const r = 5 + ((k * 7) % 4);
        shells.moveTo(sx - r, sy).arc(sx, sy, r, Math.PI, 0).closePath().fill(k % 3 ? 0xe9dcc0 : 0xd9a58c).stroke({ color: 0x5d4a3c, width: 1.2 });
        for (const q of [-0.45, 0, 0.45]) shells.moveTo(sx, sy).lineTo(sx + q * r * 1.5, sy - r * 0.8).stroke({ color: 0x8d7561, width: 0.8 });
      }
      const art = getPropArt().landmarks.friend_home;
      const height = art ? (WIDTH * art.height) / art.width : 160;
      const ribs = new Graphics();
      for (const w of [0.4, 0.22])
        ribs.ellipse(0, 0, WIDTH * w, height * 0.88).stroke({ color: 0x33291a, width: 9 }).ellipse(0, 0, WIDTH * w, height * 0.88).stroke({ color: 0x77603a, width: 5 });
      ribs.moveTo(0, -height * 0.88).lineTo(0, 0).stroke({ color: 0x33291a, width: 9 }).moveTo(0, -height * 0.88).lineTo(0, 0).stroke({ color: 0x77603a, width: 5 });
      const ground = new Graphics().rect(-WIDTH, -height * 1.2, WIDTH * 2, height * 1.2).fill(0xffffff);
      const frame = new Container();
      frame.addChild(ribs, ground);
      ribs.mask = ground;
      const body = new Container();
      if (art) {
        const s = new Sprite(art);
        s.anchor.set(0.5, 0.97);
        s.scale.set((WIDTH / art.width) * face, WIDTH / art.width);
        body.addChild(s);
      } else {
        // Without the painting: a plain riveted dome with a round door.
        const dome = new Graphics()
          .moveTo(-96, 0).bezierCurveTo(-96, -190, 96, -190, 96, 0).closePath().fill(0x9c6146).stroke({ color: 0xa78343, width: 7 })
          .moveTo(-74, 0).lineTo(-74, -52).arc(-36, -52, 38, Math.PI, 0).lineTo(2, 0).closePath().fill(0x33291d).stroke({ color: 0xa78343, width: 6 })
          .circle(50, -74, 17).fill(0xf2b04e).stroke({ color: 0xa78343, width: 5 });
        dome.scale.x = face;
        body.addChild(dome);
      }
      const cover = new Graphics();
      body.addChild(cover);
      body.mask = cover;
      view.addChild(shells, frame, body);
      view.position.set(x, y + 4);
      const glow = new Graphics();
      const at = ([u, v]: number[]) => [(u - 0.5) * WIDTH * face, (v - 0.97) * height] as const;
      const [lx, ly] = at(LAMP);
      glow.circle(lx, ly, 34).fill({ color: 0xffb04a, alpha: 0.16 }).circle(lx, ly, 14).fill({ color: 0xffd48a, alpha: 0.4 });
      for (const p of PANES) glow.circle(...at(p), 15).fill({ color: 0xffb04a, alpha: 0.2 });
      glow.position.copyFrom(view.position);
      const light: PointLight = { x: x + lx, y: y + ly, radius: 300, intensity: 0, color: [1, 0.78, 0.45] };
      this.view.addChild(view);
      this.glow.addChild(glow);
      this.lights.push(light);
      this.all.push({ id, x, y, view, shells, ribs, body, cover, height, glow, light, share: homeShare(save, id), drawn: -1 });
    });
  }

  /** Built, and Kestrel has watched the last plate go on. */
  stands(save: SaveData, id: StretchId): boolean {
    return homeBuilt(save, id) && this.all.find((o) => o.id === id)!.share >= 1;
  }

  /** The home beside (x, y), if a home stands or could stand there. */
  near(save: SaveData, x: number, y: number, reach: number): { id: StretchId; x: number; y: number } | null {
    const h = this.all.find((o) => isHere(o.id) && Math.hypot(o.x - x, o.y - 70 - y) < reach);
    return h && homeOpen(save, h.id) ? { id: h.id, x: h.x, y: h.y } : null;
  }

  update(save: SaveData, dt: number, time: number, viewX0: number, viewX1: number): void {
    for (const h of this.all) {
      const seen = homeOpen(save, h.id) && isHere(h.id) && h.x > viewX0 - 200 && h.x < viewX1 + 200;
      const built = homeBuilt(save, h.id);
      const want = homeShare(save, h.id);
      h.share = seen ? Math.min(want, h.share + dt / 2.5) : want;
      const lit = built && h.share >= 1;
      h.view.visible = seen;
      h.glow.visible = seen && lit;
      const flicker = 0.9 + 0.1 * Math.sin(time * 2.3 + h.x);
      h.light.intensity = seen && lit ? 0.75 * flicker : 0;
      if (!seen) continue;
      h.glow.alpha = flicker;
      h.shells.visible = !built;
      h.ribs.visible = h.share > 0 && h.share < 1;
      h.body.visible = h.share > 0;
      // Plated from the ground up.
      if (h.drawn === h.share) continue;
      h.drawn = h.share;
      const up = h.height * 1.1 * h.share;
      h.cover.clear().rect(-WIDTH, 12 - up, WIDTH * 2, up + 12).fill(0xffffff);
    }
  }
}
