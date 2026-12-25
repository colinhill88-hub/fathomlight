import { Container, FillGradient, Graphics, Sprite, type Texture } from 'pixi.js';
import { mulberry32 } from '../rng';
import { surfaceWave } from '../fx/surface';
import { drawDockBrace, POOL_SURFACE_Y } from '../world/moonpool';
import type { OceanImage, OceanSource } from './oceanCapture';
import { destroyTree } from '../scene/destroyTree';
import { getCreatureArt } from '../art/creatureArt';
import { getWildArt } from '../art/wildArt';

type Rect = { x: number; y: number; w: number; h: number };
type Camera = { x0: number; y0: number; x1: number; y1: number };
type Glazing = {
  clear?: boolean;
  tone?: 'deep' | 'violet';
  outline?: (g: Graphics) => Graphics;
  lookDown?: number;
};

const sea = new FillGradient({
  type: 'linear', start: { x: 0.28, y: 0 }, end: { x: 0.52, y: 1 },
  colorStops: [{ offset: 0, color: 0x3c7791 }, { offset: 0.45, color: 0x244b61 }, { offset: 1, color: 0x0b263b }],
});
const floodedSea = new FillGradient({
  type: 'linear', start: { x: 0.45, y: 0 }, end: { x: 0.45, y: 1 },
  colorStops: [{ offset: 0, color: 0x2d616d }, { offset: 0.48, color: 0x215365 }, { offset: 1, color: 0x071523 }],
});
const deepSea = new FillGradient({
  type: 'linear', start: { x: 0.73, y: 0.08 }, end: { x: 0.29, y: 0.88 },
  colorStops: [{ offset: 0, color: 0x314751 }, { offset: 0.42, color: 0x152730 }, { offset: 1, color: 0x090f1a }],
});
const violetSea = new FillGradient({
  type: 'linear', start: { x: 0.21, y: 0 }, end: { x: 0.67, y: 1 },
  colorStops: [{ offset: 0, color: 0x2b2c50 }, { offset: 0.42, color: 0x191a39 }, { offset: 1, color: 0x101022 }],
});
const depthFade = new FillGradient({
  type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 },
  colorStops: [{ offset: 0, color: 'rgba(6, 17, 28, 0)' }, { offset: 1, color: 'rgba(4, 11, 19, 0.9)' }],
});
const dockBeam = new FillGradient({
  type: 'linear', start: { x: 0.2, y: 0 }, end: { x: 0.7, y: 1 },
  colorStops: [{ offset: 0, color: 'rgba(199, 234, 214, 0.56)' }, { offset: 0.45, color: 'rgba(119, 203, 196, 0.20)' }, { offset: 1, color: 'rgba(58, 157, 162, 0)' }],
});

/** One small, clipped view. Positions are in the same level units as the cutaway. */
class OceanAperture {
  readonly root = new Container();
  readonly scene = new Container();
  private readonly ridge = new Container();
  private readonly moving = new Graphics();
  private readonly flakes: { x: number; y: number; phase: number; size: number }[] = [];
  private readonly fish: { x: number; y: number; speed: number; size: number; dir: number; phase: number }[] = [];
  private readonly sprite?: Sprite;
  private readonly live = new Sprite();
  /** P56: painted weed and fish outside the glass; without the paintings they are drawn each frame. */
  private readonly weeds: Sprite[] = [];
  private readonly swimmers: Sprite[] = [];

  constructor(readonly kind: 'port' | 'pool' | 'service' | 'panorama', private readonly area: Rect, basin?: Texture,
    private readonly waterline = 0, private readonly glazing: Glazing = {}) {
    const { x, y, w, h } = area;
    const pool = kind === 'pool';
    this.root.position.set(x, y);
    const mask = new Graphics();
    if (glazing.outline) {
      glazing.outline(mask).fill(0xffffff);
    } else if (kind === 'panorama') {
      const shoulder = Math.min(32, w * 0.13);
      mask.moveTo(0, h - 10).lineTo(0, 25).quadraticCurveTo(shoulder * 0.38, 5, shoulder, 0).lineTo(w - shoulder, 0)
        .quadraticCurveTo(w - shoulder * 0.38, 5, w, 25).lineTo(w, h - 10).lineTo(w - 13, h).lineTo(13, h).closePath().fill(0xffffff);
    } else mask.roundRect(0, 0, w, h, pool ? 1 : 6).fill(0xffffff);
    this.root.addChild(this.scene, mask);
    this.scene.mask = mask;
    const base = this.scene.addChild(new Graphics());
    const { tone, clear } = glazing;
    base.rect(0, 0, w, h).fill(pool ? floodedSea : tone === 'deep' ? deepSea : tone === 'violet' ? violetSea : sea);
    if (basin && !tone) {
      this.sprite = this.scene.addChild(new Sprite({ texture: basin, alpha: pool ? 0.74 : 0.94, tint: 0xd8eee8 }));
      this.sprite.width = Math.max(w + 140, 260);
      this.sprite.height = this.sprite.width * basin.height / basin.width;
    }
    this.scene.addChild(this.ridge);
    const stone = this.ridge.addChild(new Graphics());
    const Y = (v: number) => v * h;
    if (!tone && !clear && !basin) {
      // The smaller legacy ports retain the original backdrop.
      stone.moveTo(-24, Y(0.76)).lineTo(w * 0.16, Y(0.49)).lineTo(w * 0.22, Y(0.29)).lineTo(w * 0.34, Y(0.22))
        .lineTo(w * 0.46, Y(0.46)).lineTo(w * 0.52, Y(0.73)).lineTo(w * 0.66, Y(0.62)).lineTo(w * 0.81, Y(0.38))
        .lineTo(w + 28, Y(0.65)).lineTo(w + 28, h + 6).lineTo(-24, h + 6).closePath()
        .fill({ color: 0x173e50, alpha: pool ? 0.52 : 0.7 });
      stone.poly([-24, Y(0.76), w * 0.22, Y(0.29), w * 0.34, Y(0.22), w * 0.25, Y(0.59), w * 0.17, Y(0.81), -24, h])
        .fill({ color: 0x51818c, alpha: 0.35 });
      stone.moveTo(w * 0.42, Y(0.92)).lineTo(w * 0.65, Y(0.73)).lineTo(w * 0.83, Y(0.64)).lineTo(w + 32, Y(0.79))
        .lineTo(w + 32, h + 6).lineTo(w * 0.4, h + 6).closePath().fill({ color: 0x132e40, alpha: 0.74 });
    }

    this.live.visible = false;
    this.live.alpha = pool ? 0.40 : 0.84;
    this.live.tint = pool ? 0x62a4b4 : tone === 'deep' ? 0x627786 : tone === 'violet' ? 0x9390bd : 0x739faf;
    this.scene.addChild(this.live);
    const outside = this.scene.addChild(new Container());

    const near = this.scene.addChild(new Graphics());
    if (pool) {
      const s = w / 385;
      const roof = waterline - POOL_SURFACE_Y * s;
      for (const side of [-1, 1]) {
        const pylon = w / 2 + side * 151 * s;
        near.moveTo(pylon - side * 11, waterline - 18).lineTo(pylon + side * 9, h + 9)
          .stroke({ color: 0x152e39, width: 24 });
        drawDockBrace(near, w / 2, roof, side, s);
        const lampX = w / 2 + side * w * 0.235;
        near.moveTo(lampX - 9, waterline + 6).lineTo(lampX + 9, waterline + 6)
          .quadraticCurveTo(lampX + side * 25, waterline + 51, lampX + side * 104 + 44, h)
          .lineTo(lampX + side * 104 - 54, h).closePath().fill(dockBeam);
        near.roundRect(lampX - 11, waterline + 2, 22, 6, 2).fill({ color: 0xcae0be, alpha: 0.88 });
      }
      near.rect(0, waterline + 16, w, h - waterline - 16).fill(depthFade);
    } else if (kind === 'port') {
      for (const side of [-1, 1]) {
        const px = w * (side < 0 ? 0.115 : 0.885);
        near.moveTo(px, -7).lineTo(px + side * 19, h + 8).stroke({ color: 0x162f3a, width: 19 });
        near.moveTo(px - side * 4, -7).lineTo(px + side * 15, h + 8).stroke({ color: 0x739e9c, width: 3, alpha: 0.62 });
        drawDockBrace(near, w / 2, -212, side, 1.85);
      }
      near.moveTo(10, 11).bezierCurveTo(w * 0.16, 0, w * 0.37, 11, w * 0.52, 8)
        .stroke({ color: 0xadcecd, width: 2, alpha: 0.24, cap: 'round' });
      for (const x of [w * 0.34, w * 0.66]) {
        near.rect(x - 5, 0, 10, h).fill(0x3b5060);
        near.rect(x - 4, 0, 2, h).fill({ color: 0xa9a888, alpha: 0.65 });
      }
    } else if (glazing.outline) {
      glazing.outline(near).stroke({ color: tone === 'violet' ? 0x9994b8 : 0xb1ac90, width: 4, alpha: 0.57 });
    } else if (kind === 'panorama') {
      near.moveTo(7, 27).quadraticCurveTo(18, 8, Math.min(39, w * 0.21), 7).lineTo(w - 28, 7)
        .stroke({ color: 0xbddee0, width: 2.4, alpha: 0.38, cap: 'round' });
      near.moveTo(3, h - 13).lineTo(16, h - 5).lineTo(w - 16, h - 5).lineTo(w - 3, h - 13)
        .stroke({ color: 0x7ac4c4, width: 3.2, alpha: 0.27 });
      if (!clear && w > 240) for (const fraction of (w > 510 ? [0.31, 0.69] : [0.51])) {
        const x = w * fraction;
        const skew = x < w / 2 ? 12 : -12;
        near.poly([x - skew - 5, 0, x - skew + 6, 0, x + 6, h, x - 5, h]).fill(0x344a4e);
        near.moveTo(x - skew - 4, 0).lineTo(x - 4, h).stroke({ color: 0x9aab9d, width: 2, alpha: 0.56 });
      }
    }
    this.scene.addChild(this.moving);
    const rand = mulberry32(Math.round(x * 9151 + y * 7717));
    for (let i = 0, n = pool ? 19 : kind === 'port' ? 13 : 6; i < n; i++) {
      this.flakes.push({ x: rand(), y: rand(), phase: rand() * 7, size: 0.7 + rand() * 1.7 });
    }
    if (kind === 'panorama' || kind === 'port') {
      const fishCount = w > 220 ? 5 : 2;
      for (let i = 0; i < fishCount; i++) {
        this.fish.push({
          x: rand(),
          y: 0.24 + rand() * 0.52,
          speed: 7 + rand() * 9,
          size: 3.2 + rand() * 2.6,
          dir: rand() < 0.5 ? 1 : -1,
          phase: rand() * 6.28,
        });
      }
      this.paintOutside(outside, tone === 'deep' ? 0x4f6672 : tone === 'violet' ? 0x6c6a94 : 0x86aeb0);
    }
  }

  /** Weed rooted under the sill and small perch, both in the colour of the water. */
  private paintOutside(layer: Container, water: number): void {
    const { w, h } = this.area;
    const wild = getWildArt();
    if (wild) {
      const plants = [...wild.bladder, ...wild.grass];
      for (let i = 0, n = w > 240 ? 4 : 2; i < n; i++) {
        const texture = plants[(i * 3 + Math.round(Math.abs(this.area.x) / 40)) % plants.length];
        const sp = layer.addChild(new Sprite({ texture, tint: water, alpha: 0.82 }));
        sp.anchor.set(0.5, 0.96);
        const scale = (h * (0.3 + (i % 2) * 0.12)) / texture.height;
        sp.scale.set(i % 2 ? -scale : scale, scale);
        sp.position.set(w * (i % 2 === 0 ? 0.08 + i * 0.07 : 0.92 - i * 0.06), h + 3);
        this.weeds.push(sp);
      }
    }
    const perch = getCreatureArt().fish_perch;
    if (perch) for (const f of this.fish) {
      const sp = layer.addChild(new Sprite({ texture: perch, tint: water, alpha: 0.62 }));
      sp.anchor.set(0.5);
      const scale = (f.size * 3.8) / perch.width;
      sp.scale.set(scale * f.dir, scale);
      this.swimmers.push(sp);
    }
  }

  inView(camera: Camera): boolean {
    const { x, y, w, h } = this.area;
    return x + w >= camera.x0 && x <= camera.x1 && y + h >= camera.y0 && y <= camera.y1;
  }

  sampledBottom(camera: Camera): number {
    return Math.min(camera.y1, this.area.y + this.area.h) + (this.glazing.lookDown ?? 0);
  }

  sampledTop(camera: Camera): number {
    return Math.max(camera.y0, this.area.y) + (this.glazing.lookDown ?? 0);
  }

  update(time: number, camera: Camera, image?: OceanImage): void {
    const { x, y, w, h } = this.area;
    this.root.visible = this.inView(camera);
    if (!this.root.visible) return;
    // When the painted watercolor basin vista is loaded, let it shine cleanly through dry windows
    // instead of smearing the low-res exterior ocean capture on top of it.
    const showLive = !!image && (!this.sprite || this.kind === 'pool');
    this.live.visible = showLive;
    if (showLive && image) {
      this.live.texture = image.texture;
      this.live.position.set(image.rect.x - x, image.rect.y - y - (this.glazing.lookDown ?? 0));
      this.live.width = image.rect.w;
      this.live.height = image.rect.h;
    }
    const travel = (camera.x0 + camera.x1) / 2 - (x + w / 2);
    this.ridge.x = Math.max(-14, Math.min(14, travel * 0.045));
    if (this.sprite) {
      const shift = Math.max(-44, Math.min(44, travel * 0.14));
      this.sprite.position.set((w - this.sprite.width) / 2 + shift, (h - this.sprite.height) * 0.42);
    }
    const g = this.moving.clear();
    const pool = this.kind === 'pool';
    for (const p of this.flakes) {
      const px = (p.x * w + time * (4 + p.size * 1.9)) % w;
      const py = (pool ? this.waterline + 9 : 5) + p.y * (h - (pool ? this.waterline + 14 : 13)) + Math.sin(time * 0.9 + p.phase) * 4;
      const beam = Math.abs(Math.abs(px - w / 2) - w * (0.235 + p.y * 0.10));
      const gain = pool ? (1 - p.y) * (beam < w * 0.11 ? 0.8 : 0.29) : this.glazing.tone === 'deep' ? 0.17 + 0.22 * (px / w) : 0.36;
      g.ellipse(px, py, p.size * 1.45, p.size).fill({ color: 0xb9e2d7, alpha: gain });
    }
    if (this.kind === 'panorama' && !this.glazing.clear) {
      for (let i = 0; i < 3; i++) {
        const px = w * (0.13 + i * 0.25) + Math.sin(time * 0.48 + i) * 17;
        g.moveTo(px, 4).quadraticCurveTo(px + 4, h * 0.3, px + w * 0.14, h * 0.72)
          .stroke({ color: 0xc2e6da, width: 4 + i * 2, alpha: 0.13 * (0.7 + 0.3 * Math.sin(time * 0.8 + i)), cap: 'round' });
      }
    }
    // Gentle swaying kelp fronds & distant fish silhouettes gliding behind the window glass (always behind Kestrel).
    if (this.kind === 'panorama' || this.kind === 'port') {
      this.weeds.forEach((sp, i) => { sp.skew.x = -Math.sin(time * 1.15 + i * 1.9) * 0.07; });
      const kelpCount = this.weeds.length ? 0 : w > 240 ? 4 : 2;
      for (let i = 0; i < kelpCount; i++) {
        const kx = w * (i % 2 === 0 ? 0.08 + i * 0.07 : 0.92 - i * 0.06);
        const kh = h * (0.28 + (i % 2) * 0.12);
        const sway = Math.sin(time * 1.15 + i * 1.9) * 8;
        g.moveTo(kx, h + 2)
          .quadraticCurveTo(kx + sway * 0.5, h - kh * 0.55, kx + sway, h - kh)
          .stroke({ color: 0x2b5c49, width: 4.2, alpha: 0.48, cap: 'round' });
        g.moveTo(kx + 1, h + 2)
          .quadraticCurveTo(kx + sway * 0.5 + 1, h - kh * 0.55, kx + sway + 0.5, h - kh)
          .stroke({ color: 0x6ba068, width: 1.4, alpha: 0.32, cap: 'round' });
      }
      for (const [i, f] of this.fish.entries()) {
        const span = w + 36;
        const raw = ((f.x * span + time * f.speed * f.dir) % span + span) % span;
        const fx = raw - 18;
        const fy = f.y * h + Math.sin(time * 1.6 + f.phase) * 3.5;
        const s = f.size;
        const d = f.dir;
        const painted = this.swimmers[i];
        if (painted) {
          painted.position.set(fx, fy);
          painted.skew.y = Math.sin(time * 7.5 + f.phase) * 0.09;
          continue;
        }
        const wag = Math.sin(time * 7.5 + f.phase) * s * 0.45;
        g.ellipse(fx, fy, s * 1.4, s * 0.62).fill({ color: 0x1c4a54, alpha: 0.42 });
        g.poly([fx - d * s * 1.2, fy, fx - d * s * 2.2, fy - s * 0.65 + wag, fx - d * s * 2.2, fy + s * 0.65 + wag])
          .fill({ color: 0x1c4a54, alpha: 0.38 });
      }
    }
    if (pool) {
      const left = w * 0.24;
      const right = w * 0.76;
      const wave = (px: number) => this.waterline + surfaceWave(x + px, time) * 0.36;
      g.moveTo(left, wave(left));
      for (let i = 1; i <= 28; i++) {
        const px = left + (right - left) * i / 28;
        g.lineTo(px, wave(px));
      }
      g.stroke({ color: 0x091f2a, width: 5, alpha: 0.67, cap: 'round' });
      g.moveTo(left, wave(left) - 1);
      for (let i = 1; i <= 28; i++) {
        const px = left + (right - left) * i / 28;
        g.lineTo(px, wave(px) - 1);
      }
      g.stroke({ color: 0xc4e9d4, width: 1.9, alpha: 0.72, cap: 'round' });
      for (let i = 0; i < 5; i++) {
        const px = left + 16 + ((time * 12 + i * 82) % (right - left - 41));
        g.moveTo(px, wave(px) + 3).quadraticCurveTo(px + 9, wave(px + 9) + 1, px + 18, wave(px + 18) + 4)
          .stroke({ color: 0xbce3da, width: 1.1, alpha: 0.35, cap: 'round' });
      }
    }
  }
}

export class HousingOcean {
  readonly root = new Container();
  readonly views: OceanAperture[] = [];

  constructor(private readonly basin?: Texture, private readonly source?: OceanSource) {}

  add(kind: OceanAperture['kind'], area: Rect, waterline?: number, glazing?: Glazing): void {
    const view = new OceanAperture(kind, area, this.basin, waterline, glazing);
    this.views.push(view);
    this.root.addChild(view.root);
  }

  update(time: number, camera: Camera): void {
    let image: OceanImage | undefined;
    if (this.source) {
      let top = Infinity;
      let bottom = -Infinity;
      for (const view of this.views) {
        if (!view.inView(camera)) continue;
        top = Math.min(top, view.sampledTop(camera));
        bottom = Math.max(bottom, view.sampledBottom(camera));
      }
      if (bottom > top) {
        image = this.source({ x: camera.x0, y: top, w: camera.x1 - camera.x0, h: bottom - top }, time);
      }
    }
    for (const view of this.views) view.update(time, camera, image);
  }

  clear(): void {
    for (const view of this.views) destroyTree(view.root);
    this.views.length = 0;
  }
}
