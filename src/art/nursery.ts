import { Assets, Container, Sprite, Texture } from 'pixi.js';

const files = import.meta.glob<string>('./nursery/*.webp', { eager: true, import: 'default', query: '?url&no-inline' });
const names = ['distance', 'mid-reef', 'grotto', 'terrace', 'sand', 'left', 'right', 'ribbon', 'narrow', 'torn', 'coral', 'sponge', 'grass', 'rubble', 'wall-left', 'wall-right'] as const;
export type Nursery = Record<typeof names[number], Texture>;

/** Reuse the same Pixi textures on subsequent visits. A failed load leaves the existing tank intact. */
export async function loadNursery(): Promise<Nursery> {
  const entries = await Promise.all(names.map(async name =>
    [name, await Assets.load<Texture>(files[`./nursery/${name}.webp`])] as const));
  return Object.fromEntries(entries) as Nursery;
}

function paint(layer: Container, texture: Texture, x: number, y: number, width: number, height: number, foot = 1) {
  const spr = new Sprite(texture);
  spr.anchor.set(0.5, foot);
  spr.position.set(x, y);
  spr.width = width;
  spr.height = height;
  layer.addChild(spr);
  return spr;
}

export function paintVista(art: Nursery, bg: Container, mid: Container, w: number, h: number) {
  // Extra bleed keeps the glass filled through the full parallax range.
  paint(bg, art.distance, w * 0.5, h + 14, w + 52, h + 28);
  const bridge = paint(mid, art['mid-reef'], w * 0.185, h * 0.87, w * 0.55, h * 0.78, 0.77);
  bridge.alpha = 0.63;
}

export function paintNursery(art: Nursery, reef: Container, front: Container, w: number, h: number, floor: (x: number) => number) {
  // The painted tops line up with saved sh-ledge and sh-terrace locations.
  const shelf = paint(reef, art.terrace, w * 0.219, h * 0.70, w * 0.163, h * 0.235, 0.37);
  shelf.tint = 0xe2f4e7;
  const grotto = paint(reef, art.grotto, w * 0.104, h * 0.57, w * 0.204, h * 0.347, 0.22);
  grotto.tint = 0xeff9ec;

  const detail = (tex: Texture, u: number, size: number, foot: number, lift = 0) => {
    const x = w * u;
    const spr = paint(reef, tex, x, floor(x) + h * lift, h * size, h * size, foot);
    spr.tint = 0xc6e2d7;
  };
  detail(art.grass, 0.034, 0.109, 0.98, 0.02);
  detail(art.rubble, 0.057, 0.107, 0.67, 0.023);
  detail(art.coral, 0.159, 0.088, 0.98, 0.017);
  detail(art.sponge, 0.255, 0.075, 0.98, 0.018);
  detail(art.grass, 0.284, 0.072, 0.98, 0.008);
  detail(art.rubble, 0.218, 0.086, 0.67, 0.013);

  const blades: { spr: Sprite; lean: number; phase: number }[] = [];
  for (const [u, side] of [[0.018, 1], [0.278, -1]]) {
    for (const [i, tex] of [art.ribbon, art.narrow, art.torn].entries()) {
      const x = u * w + side * (i - 1) * 8;
      const length = h * [0.43, 0.55, 0.34][i] * (side > 0 ? 1 : 0.76);
      const spr = paint(reef, tex, x, floor(x) + 4, length, length * 0.126);
      spr.anchor.set(0, 0.5);
      spr.tint = 0xacc3a6;
      spr.alpha = 0.86;
      const lean = -Math.PI / 2 + side * (i - 0.72) * 0.31;
      spr.rotation = lean;
      blades.push({ spr, lean, phase: i * 1.45 + side });
    }
  }
  paint(front, art.left, w * 0.072, h * 1.04, w * 0.27, h * 0.25, 0.85).tint = 0x73989a;
  paint(front, art.right, w * 0.93, h * 1.04, w * 0.26, h * 0.24, 0.85).tint = 0x668998;
  return blades;
}
