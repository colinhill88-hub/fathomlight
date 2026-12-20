import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { EuropaArtKey } from '../art/europaArt';
import type { Light } from '../fx/lighting';
import { BEACON_AT } from '../game/europa';
import { drawEel, drawSnail } from './ventLife';
import { Creature3D } from '../actors/creature3d';
import type { SaveData } from '../game/state';
import { mulberry32 } from '../rng';
import { canvasTexture, softGlow } from './softLight';
import { floorY, HEARTH, PLUME_ERUPT, PLUME_PERIOD, PLUMES, plumeEruption } from '../world/europaTerrain';
import { destroyTree } from './destroyTree';

/** A continuous plume that fans out, drifts sideways and fades into the water or sky. */
function jetTexture(aboveIce: boolean): Texture {
  return canvasTexture(96, 256, (ctx) => {
    const pixels = ctx.createImageData(96, 256);
    for (let y = 0; y < 256; y++) {
      const u = 1 - y / 255;
      const spread = 0.11 + (aboveIce ? u * 0.64 : Math.pow(u, 0.7) * 0.42);
      const drift = u * (0.27 * Math.sin(u * 9) + 0.07 * Math.sin(u * 27));
      const lengthFade = Math.min(1, (1 - u) * 9) * (aboveIce ? 1 : Math.min(1, u * 28 + 0.5));
      for (let x = 0; x < 96; x++) {
        const side = Math.abs((x / 95) * 2 - 1 - drift) / spread;
        const turbulence = 0.81 + 0.12 * Math.sin(u * 33 + x * 0.17) + 0.07 * Math.sin(u * 85 - x * 0.13);
        const alpha = Math.pow(Math.max(0, 1 - side), 1.6) * lengthFade * turbulence;
        const i = (y * 96 + x) * 4;
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 255;
        pixels.data[i + 3] = 255 * alpha;
      }
    }
    ctx.putImageData(pixels, 0, 0);
  });
}

/**
 * Biome 5, the plume fields, drawn (Nov 29, 2026): each vent's chimney on the seabed, the shimmer
 * of warm water rising in its column (a rumble and a glow just before it erupts, a roaring white
 * column while it does), the geyser spraying up out of its fissure into space, the fissures' water
 * line, and the landing beacon bobbing in the third crater once it's built. Code-drawn; Colin's
 * paintings swap in through `applyArt`.
 */
export class PlumesView {
  private readonly vents = new Graphics();
  private readonly ventSprites = new Container();
  private readonly columns = new Graphics();
  private readonly jets: { water: Sprite; spray: Sprite; heat: Sprite }[] = [];
  private readonly beacon = new Container();
  private readonly beaconGlow = new Graphics();
  private art: Partial<Record<EuropaArtKey, Texture>> | undefined;
  private readonly specks: { p: number; u: number; dx: number; s: number }[] = [];

  /** The vents' creatures (Nov 29, 2026): snails on the chimneys, eels round the kin's hearth. */
  private readonly snails: { x: number; y: number; view: Container; c3?: Creature3D }[] = [];
  private readonly eels: { x: number; y: number; cx: number; cy: number; phase: number; g: Graphics; glow: Graphics; sprite: Sprite | null; c3?: Creature3D }[] = [];
  private lastT = -1;
  /** The vents' heat and the beacon's lamp, for the shared lighting. */
  readonly lights: Light[] = [];

  private readonly lightLayer: Container;
  /** The painted eels' glow sheets (added light), following them. */
  private eelGlows: Sprite[] = [];

  constructor(objects: Container, light: Container) {
    this.lightLayer = light;
    objects.addChild(this.vents, this.ventSprites, this.columns, this.beacon);
    const waterTex = jetTexture(false);
    const sprayTex = jetTexture(true);
    for (const p of PLUMES) {
      const water = new Sprite(waterTex);
      const spray = new Sprite(sprayTex);
      const heat = new Sprite(softGlow());
      for (const jet of [water, spray]) {
        jet.anchor.set(0.5, 1);
        jet.tint = 0xd8f5ff;
        jet.position.set(p.x, jet === water ? floorY(p.x) - 62 : 0);
        jet.visible = false;
        objects.addChildAt(jet, objects.getChildIndex(this.columns));
      }
      heat.anchor.set(0.5);
      heat.tint = 0xffa052;
      heat.position.set(p.x, floorY(p.x) - 62);
      light.addChild(heat);
      this.jets.push({ water, spray, heat });
    }
    light.addChild(this.beaconGlow);
    // Snails cling to the sides of the first three chimneys (the great plume's is too hot even for them).
    for (const [i, p] of PLUMES.filter((q) => !('great' in q && q.great)).entries())
      for (const side of i === 1 ? [-1] : [-1, 1]) {
        const view = new Container();
        view.addChild(drawSnail(new Graphics(), 20));
        const x = p.x + side * 44;
        const y = floorY(p.x) - 26;
        view.position.set(x, y);
        view.scale.x = side;
        objects.addChild(view);
        this.snails.push({ x, y, view });
      }
    for (let i = 0; i < 3; i++) {
      const g = new Graphics();
      const glow = new Graphics();
      objects.addChild(g);
      light.addChild(glow);
      this.eels.push({ x: 0, y: 0, cx: HEARTH.x + (i - 1) * 180, cy: HEARTH.y - 140 - i * 30, phase: i * 2.1, g, glow, sprite: null });
    }
    const rand = mulberry32(0x91a7e);
    for (let i = 0; i < 160; i++) this.specks.push({ p: i % PLUMES.length, u: rand(), dx: (rand() - 0.5) * 2, s: 0.6 + rand() * 0.8 });
    this.drawVents();
    this.drawBeacon();
  }

  /** The chimneys: crusted mounds of mineral with a dark mouth, and the fissures' water line. */
  private drawVents(): void {
    const g = this.vents.clear();
    for (const c of this.ventSprites.removeChildren()) c.destroy();
    const ventTex = this.art?.plume_vent;
    for (const p of PLUMES) {
      const fy = floorY(p.x);
      if (ventTex) {
        const sp = new Sprite(ventTex);
        sp.anchor.set(0.5, 0.88);
        sp.position.set(p.x, fy + 20);
        sp.width = 148;
        sp.height = 104;
        this.ventSprites.addChild(sp);
      } else {
        g.poly([p.x - 70, fy + 30, p.x - 34, fy - 40, p.x - 18, fy - 62, p.x + 18, fy - 62, p.x + 34, fy - 40, p.x + 70, fy + 30]).fill({ color: 0x3a2f2a }).stroke({ color: 0x1a1412, width: 2 });
        for (const k of [-1, 1]) g.poly([p.x + k * 34, fy - 40, p.x + k * 56, fy - 6, p.x + k * 44, fy + 10]).fill({ color: 0x6a5446, alpha: 0.8 });
        g.ellipse(p.x, fy - 62, 18, 6).fill({ color: 0x120c0a });
        g.ellipse(p.x, fy - 62, 22, 8).stroke({ color: 0xd88a4a, width: 2, alpha: 0.6 });
      }
    }
  }

  /** The landing beacon: a brass buoy with a lamp mast, floating in the crater. */
  private drawBeacon(): void {
    for (const c of this.beacon.removeChildren()) destroyTree(c);
    const tex = this.art?.beacon;
    if (tex) {
      const sp = new Sprite(tex);
      sp.anchor.set(0.5, 0.75);
      sp.scale.set(150 / tex.height);
      this.beacon.addChild(sp);
      return;
    }
    const g = new Graphics();
    g.ellipse(0, 6, 34, 16).fill({ color: 0xb8913e }).stroke({ color: 0x2a2014, width: 2 });
    g.rect(-34, 2, 68, 8).fill({ color: 0x8a6d32 });
    g.rect(-4, -70, 8, 70).fill({ color: 0x5a646c }).stroke({ color: 0x2a2014, width: 1.5 });
    g.roundRect(-12, -92, 24, 24, 6).fill({ color: 0xffd890 }).stroke({ color: 0xb8913e, width: 3 });
    for (const k of [-1, 1]) g.moveTo(0, -30).lineTo(k * 26, 4).stroke({ color: 0x8a6d32, width: 2 });
    this.beacon.addChild(g);
  }

  /** Phase 7: the song crystal's light, rising up the great plume and out into space. */
  private songT = -1;
  private readonly song = new Graphics();
  songRise(): void {
    this.songT = 0;
    if (!this.song.parent) this.lightLayer.addChild(this.song);
  }

  applyArt(art: Partial<Record<EuropaArtKey, Texture>>): void {
    this.art = art;
    this.drawVents();
    this.drawBeacon();
    if (art.snail)
      for (const s of this.snails) {
        for (const c of [...s.view.children]) if (c !== s.c3?.sprite) c.destroy();
        const sp = new Sprite(art.snail);
        sp.anchor.set(0.5, 0.6);
        sp.scale.set(30 / art.snail.width);
        s.view.addChild(sp);
        // Its glow sheet, as added light, lined up with the body.
        if (art.snail_glow) {
          const gs = new Sprite(art.snail_glow);
          gs.anchor.set(0.5, 0.6);
          gs.scale.set((30 / art.snail_glow.width) * s.view.scale.x, 30 / art.snail_glow.width);
          gs.position.set(s.x, s.y);
          this.lightLayer.addChild(gs);
        }
      }
    if (art.eel)
      for (const e of this.eels) {
        const sp = new Sprite(art.eel);
        sp.anchor.set(0.5);
        sp.scale.set(90 / art.eel.width);
        e.g.parent?.addChild(sp);
        e.sprite = sp;
        if (art.eel_glow) {
          const gs = new Sprite(art.eel_glow);
          gs.anchor.set(0.5);
          gs.scale.set(90 / art.eel_glow.width);
          this.lightLayer.addChild(gs);
          this.eelGlows.push(gs);
        }
      }
  }

  /** The nearest vent creature (for scanning). */
  nearest(x: number, y: number, r: number): { species: 'snail' | 'eel'; x: number; y: number } | null {
    let best: { species: 'snail' | 'eel'; x: number; y: number } | null = null;
    let bd = r;
    for (const s of this.snails) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) {
        bd = d;
        best = { species: 'snail', x: s.x, y: s.y };
      }
    }
    for (const e of this.eels) {
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bd) {
        bd = d;
        best = { species: 'eel', x: e.x, y: e.y };
      }
    }
    return best;
  }

  update(t: number, play: number, save: SaveData): void {
    this.lights.length = 0;
    const g = this.columns.clear();
    for (const [i, p] of PLUMES.entries()) {
      const k = plumeEruption(p, play);
      const fy = floorY(p.x) - 62;
      // How soon it erupts again (0..1 over the last 1.5 s): the vent glows and the water shivers.
      const until = PLUME_PERIOD - (((play + p.phase) % PLUME_PERIOD) + PLUME_PERIOD) % PLUME_PERIOD;
      const warn = k < 0 ? Math.max(0, 1 - until / 1.5) : 0;
      const { water, spray, heat } = this.jets[i];
      heat.alpha = 0.15 + warn * 0.26 + (k >= 0 ? 0.24 : 0);
      heat.scale.set(1 + warn * 0.35);
      this.lights.push({ x: p.x, y: fy - 10, radius: 520 + warn * 120, intensity: 0.75 + warn * 0.8 + (k >= 0 ? 0.7 : 0), color: [1, 0.66, 0.36], haze: 0.12 });
      water.visible = spray.visible = k >= 0;
      if (k >= 0) {
        const fade = Math.min(1, k * 6, (1 - k) * 4);
        const swell = 1 + Math.sin(t * 5 + i) * 0.12;
        water.width = p.half * 3.2 * swell;
        water.height = fy + 12;
        water.alpha = fade * 0.68;
        spray.width = p.half * 4 * swell;
        spray.height = Math.max(1, fade * 620);
        spray.alpha = 0.64 * fade;
        for (let n = 0; n < 60; n++) {
          const a = -Math.PI / 2 + Math.sin(n * 1.7) * 0.5;
          const r = (40 + ((n * 37 + t * 320) % 700)) * fade;
          g.circle(p.x + Math.cos(a) * r * 0.6, Math.sin(a) * r, 2 + (n % 5)).fill({ color: 0xf4fbff, alpha: 0.6 * fade * (1 - r / 760) });
        }
      }
      // Warm water always rising a little in the column: specks drifting up.
      for (const s of this.specks) {
        if (s.p !== i) continue;
        const v = k >= 0 ? 1.6 : 0.18;
        const u = (s.u + t * v * 0.08 * s.s) % 1;
        const y = fy - u * (fy + 20);
        g.circle(p.x + s.dx * p.half * 0.8 + Math.sin(t * 2 + s.u * 9) * 6, y, 1.6 * s.s).fill({ color: 0xffe2c4, alpha: (k >= 0 ? 0.7 : 0.35) * (1 - u * 0.6) });
      }
    }
    // The song rising (phase 7): a bright note climbing the great plume, out past the ice, fading into the sky.
    const sg = this.song.clear();
    if (this.songT >= 0) {
      this.songT += 1 / 60;
      const great = PLUMES.find((q) => 'great' in q && q.great)!;
      const y = floorY(great.x) - 100 - this.songT * 420;
      const fade = Math.max(0, 1 - Math.max(0, this.songT - 4) / 3);
      for (const [r, a] of [[60, 0.12], [30, 0.3], [12, 0.9]] as const) sg.circle(great.x, y, r).fill({ color: 0xf4e8ff, alpha: a * fade });
      for (let k = 0; k < 4; k++) sg.circle(great.x + Math.sin(t * 3 + k * 1.6) * 30, y + 40 + k * 30, 5).fill({ color: [0x6ff3ff, 0xb07cff, 0xff6ad5, 0xffe7a0][k], alpha: 0.8 * fade });
      if (fade <= 0) this.songT = -1;
    }
    const dt = this.lastT < 0 ? 0 : Math.max(0, Math.min(0.05, t - this.lastT));
    this.lastT = t;
    // The snails in 3D (creature3d.ts), creeping a little on their chimneys.
    for (const s of this.snails) {
      s.c3 ??= Creature3D.enabled() ? new Creature3D('europa_snail', { units: 2, tilt: 0.2 }) : undefined;
      s.c3?.renderIn(s.view, { dt, clip: 'Crawl', rate: 0.25, heading: s.view.scale.x, flip: s.view.scale.x, len: 30, x: 0, y: 2, glow: 0.8 + 0.2 * Math.sin(t * 1.3 + s.x) });
    }
    // Eels winding slow loops round the hearth, their ember lines glowing.
    for (const e of this.eels) {
      const a = t * 0.35 + e.phase;
      const nx = e.cx + Math.cos(a) * 150;
      const ny = e.cy + Math.sin(a * 1.7) * 40;
      const face = -Math.sin(a) >= 0 ? 1 : -1;
      e.x = nx;
      e.y = ny;
      if (!e.c3 && Creature3D.enabled()) {
        e.c3 = new Creature3D('europa_eel', { units: 2, tilt: 0.12 });
        e.g.parent?.addChild(e.c3.sprite);
      }
      if (e.c3?.render({ dt, clip: 'Swim', rate: 0.9, heading: face, turnRate: 2.5, len: 92, x: nx, y: ny, glow: 0.8 + 0.25 * Math.sin(t * 2 + e.phase) })) {
        e.g.clear();
        if (e.sprite) e.sprite.visible = false;
      } else if (e.sprite) {
        e.sprite.position.set(nx, ny);
        e.sprite.scale.x = face * Math.abs(e.sprite.scale.y);
        e.g.clear();
      } else {
        drawEel(e.g.clear(), 80, t + e.phase);
        e.g.position.set(nx, ny);
        e.g.scale.x = face;
      }
      e.glow.clear();
      const gs = this.eelGlows[this.eels.indexOf(e)];
      if (gs) {
        gs.position.set(nx, ny);
        gs.scale.x = face * Math.abs(gs.scale.y);
        gs.alpha = 0.75 + 0.25 * Math.sin(t * 2 + e.phase);
      } else for (const [r, a] of [[40, 0.04], [24, 0.07], [12, 0.12]] as const) e.glow.circle(nx, ny, r).fill({ color: 0xff8a40, alpha: a });
    }
    // The beacon, once it's built: bobbing in the crater, its lamp blinking.
    const built = !!save.europa?.built.includes('beacon');
    this.beacon.visible = built;
    const bg = this.beaconGlow.clear();
    if (built) {
      const bob = Math.sin(t * 1.4) * 5;
      this.beacon.position.set(BEACON_AT.x, BEACON_AT.y - 30 + bob);
      this.beacon.rotation = Math.sin(t * 0.9) * 0.05;
      const on = Math.sin(t * 3) > -0.2;
      this.lights.push({ x: BEACON_AT.x, y: BEACON_AT.y - 110 + bob, radius: 300, intensity: on ? 0.9 : 0.2, color: [1, 0.85, 0.56], haze: 0.15 });
      bg.circle(BEACON_AT.x, BEACON_AT.y - 110 + bob, on ? 60 : 30).fill({ color: 0xffd890, alpha: on ? 0.35 : 0.15 });
    }
  }
}

/** How long one eruption lasts, for the HUD's warning. */
export const PLUME_SECONDS = PLUME_ERUPT;
