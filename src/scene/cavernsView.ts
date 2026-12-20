import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { EuropaArtKey } from '../art/europaArt';
import type { Light } from '../fx/lighting';
import { CRYSTALS, CRYSTAL_GATE, sealOpen } from '../game/europa';
import type { SaveData } from '../game/state';
import { mulberry32 } from '../rng';
import { CAVE_AIR, CAVERNS, ceilY, floorY, SEALS } from '../world/europaTerrain';
import { drawBellwing } from './bellwing';
import { Creature3D } from '../actors/creature3d';
import { softGlow } from './softLight';
import { destroyTree } from './destroyTree';

/** A colour halfway to white (a crystal's tint). */
const pastel = (c: number): number => {
  const ch = (s: number) => Math.round(((c >> s) & 255) * 0.55 + 255 * 0.45);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

const rgb = (c: number): [number, number, number] => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];

/** The four notes' colours (cold, deep, warm, kin), as in the kin's song. */
export const NOTE_COLOR = [0x6ff3ff, 0xb07cff, 0xff6ad5, 0xffe7a0];

/**
 * Biome 4, the crystal caverns, drawn (Nov 29, 2026): crystal clusters on the roof and floor, the
 * four singing crystals before each seal (lit in their note's colour, flaring when rung), the
 * seals of singing ice, the bellwings drifting among the columns, the air dome's shimmer, the
 * memory chamber's glow, and the crystal gate (once the resonator is built). Code-drawn; Colin's
 * paintings swap in through `applyArt`.
 */
export class CavernsView {
  private readonly deco = new Graphics();
  /** Code-drawn crystal points and columns, hidden once the painted cave (art/europaGround.ts) is in. */
  private readonly points = new Graphics();
  private readonly seals = new Container();
  private readonly crystals: { view: Container; glow: Sprite; flash: number }[] = [];
  private readonly bells: { x: number; y: number; home: number; phase: number; view: Container; body: Graphics | null; glow: Container; c3?: Creature3D }[] = [];
  private readonly gate = new Container();
  private readonly gateGlow = new Graphics();
  private readonly memoryGlow = new Graphics();
  private sealSig = '-';
  /** The crystals', bellwings' and memory chamber's light, for the shared lighting. */
  readonly lights: Light[] = [];
  private art: Partial<Record<EuropaArtKey, Texture>> | undefined;

  constructor(objects: Container, light: Container) {
    objects.addChild(this.points, this.deco, this.seals, this.gate);
    light.addChild(this.gateGlow, this.memoryGlow);
    this.drawDeco();
    for (const c of CRYSTALS) {
      const view = new Container();
      view.position.set(c.x, c.y);
      view.addChild(this.crystalShape(c.note));
      objects.addChild(view);
      const glow = new Sprite(softGlow());
      glow.anchor.set(0.5);
      glow.tint = NOTE_COLOR[c.note];
      glow.blendMode = 'add';
      glow.position.set(c.x, c.y);
      light.addChild(glow);
      this.crystals.push({ view, glow, flash: 0 });
    }
    const rand = mulberry32(0xbe11);
    for (let i = 0; i < 4; i++) {
      const home = 15950 + i * 300 + rand() * 120;
      const view = new Container();
      const body = drawBellwing(new Graphics(), 40);
      view.addChild(body);
      objects.addChild(view);
      const glow = new Graphics();
      for (const [r, a] of [[48, 0.04], [32, 0.06], [18, 0.1]] as const) glow.circle(0, 0, r).fill({ color: 0x9ff3ff, alpha: a });
      light.addChild(glow);
      this.bells.push({ x: home, y: (ceilY(home) + floorY(home)) / 2, home, phase: rand() * 10, view, body, glow });
    }
  }

  /** A singing crystal: a tall cluster of prisms, tinted toward its note. */
  private crystalShape(note: number): Graphics {
    const g = new Graphics();
    const col = NOTE_COLOR[note];
    for (const [dx, h, w] of [[-14, 70, 14], [0, 100, 18], [15, 62, 12], [-26, 40, 10]] as const) {
      g.poly([dx - w / 2, 40, dx + w / 2, 40, dx + w / 2, 40 - h * 0.8, dx, 40 - h, dx - w / 2, 40 - h * 0.8]).fill({ color: 0xdff4ff, alpha: 0.55 }).stroke({ color: col, width: 2, alpha: 0.85 });
      g.poly([dx - w / 2, 40, dx - w / 8, 40, dx - w / 8, 40 - h * 0.85, dx - w / 2, 40 - h * 0.8]).fill({ color: 0xffffff, alpha: 0.25 });
    }
    g.ellipse(0, 40, 36, 8).fill({ color: col, alpha: 0.3 });
    return g;
  }

  setPainted(on: boolean): void {
    this.points.visible = !on;
  }

  /** Crystal clusters along the roof and floor, the cliff's face, and frost in the throats. */
  private drawDeco(): void {
    let g = this.points;
    const rand = mulberry32(0xc4c4);
    for (let x = 14150; x < CAVERNS.x1 - 60; x += 40 + rand() * 70) {
      const tint = NOTE_COLOR[Math.floor(rand() * 4)];
      for (const fromRoof of [true, false]) {
        if (rand() < 0.35) continue;
        const base = fromRoof ? ceilY(x) - 4 : floorY(x) + 4;
        const n = 2 + Math.floor(rand() * 3);
        for (let k = 0; k < n; k++) {
          const dx = (rand() - 0.5) * 30;
          const len = 18 + rand() * (fromRoof ? 70 : 55);
          const w = 5 + rand() * 7;
          const tip = fromRoof ? base + len : base - len;
          const lean = (rand() - 0.5) * 16;
          g.poly([x + dx - w, base, x + dx + w, base, x + dx + lean, tip]).fill({ color: 0xcfeaf6, alpha: 0.75 }).stroke({ color: tint, width: 1.2, alpha: 0.45 });
        }
      }
    }
    // The memory chamber: a ring of tall columns.
    for (let k = -3; k <= 3; k++) {
      const x = CAVERNS.memory + k * 85;
      const top = ceilY(x);
      const bot = floorY(x);
      if (Math.abs(k) === 3) g.rect(x - 9, top, 18, bot - top).fill({ color: 0xbfe0ee, alpha: 0.35 });
    }
    // The air dome's surface, a silver line under the vault.
    g = this.deco;
    for (let x = CAVE_AIR.x - CAVE_AIR.half; x < CAVE_AIR.x + CAVE_AIR.half; x += 8) g.moveTo(x, ceilY(x) + 70).lineTo(x + 8, ceilY(x + 8) + 70);
    g.stroke({ color: 0xdff4ff, width: 2, alpha: 0.55 });
  }

  /** Colin's paintings, when there are any (the crystals, seals, bellwings and the resonator gate). */
  applyArt(art: Partial<Record<EuropaArtKey, Texture>>): void {
    this.art = art;
    if (art.bellwing) {
      for (const b of this.bells) {
        b.body?.destroy();
        b.body = null;
        const sp = new Sprite(art.bellwing);
        sp.anchor.set(0.5);
        sp.scale.set(60 / art.bellwing.width);
        b.view.addChild(sp);
        // Its glow sheet, as added light, lined up with the body.
        if (art.bellwing_glow) {
          const parent = b.glow.parent;
          const gs = new Sprite(art.bellwing_glow);
          gs.anchor.set(0.5);
          gs.scale.set(60 / art.bellwing_glow.width);
          if (parent) parent.addChildAt(gs, parent.getChildIndex(b.glow));
          b.glow.destroy();
          b.glow = gs;
        }
      }
    }
    if (art.song_crystal) {
      for (const c of this.crystals) {
        c.view.removeChildren().forEach((ch) => ch.destroy());
        const sp = new Sprite(art.song_crystal);
        sp.anchor.set(0.5, 0.8);
        sp.scale.set(120 / art.song_crystal.height);
        // The painting is clear and neutral: each crystal is washed toward its note's colour.
        sp.tint = pastel(NOTE_COLOR[CRYSTALS[this.crystals.indexOf(c)].note]);
        c.view.addChild(sp);
      }
    }
    this.sealSig = '-';
  }

  /** A crystal rang: it flares. */
  ring(i: number): void {
    if (this.crystals[i]) this.crystals[i].flash = 1;
  }

  /** The nearest bellwing (for scanning). */
  nearestBellwing(x: number, y: number, r: number): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let bd = r;
    for (const b of this.bells) {
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < bd) {
        bd = d;
        best = { x: b.x, y: b.y };
      }
    }
    return best;
  }

  update(dt: number, t: number, save: SaveData): void {
    // The seals: redrawn when one opens.
    const sig = SEALS.map((s) => (sealOpen(save, s.id) ? 1 : 0)).join('');
    if (sig !== this.sealSig) {
      this.sealSig = sig;
      for (const c of this.seals.removeChildren()) destroyTree(c);
      for (const s of SEALS) {
        if (sealOpen(save, s.id)) continue;
        const top = ceilY(s.x);
        const bot = floorY(s.x);
        const tex = this.art?.song_seal;
        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5, 0);
          sp.width = 110;
          sp.height = bot - top + 20;
          sp.position.set(s.x, top - 10);
          this.seals.addChild(sp);
          continue;
        }
        const g = new Graphics();
        g.roundRect(s.x - 40, top - 6, 80, bot - top + 12, 16).fill({ color: 0xbfe6f6, alpha: 0.55 }).stroke({ color: 0xeefaff, width: 3, alpha: 0.8 });
        for (let y = top + 20; y < bot - 10; y += 34) g.moveTo(s.x - 30, y).lineTo(s.x + 30, y + 14).stroke({ color: 0xffffff, width: 1.4, alpha: 0.4 });
        for (let k = 0; k < 4; k++) g.circle(s.x, top + ((k + 1) * (bot - top)) / 5, 6).fill({ color: NOTE_COLOR[k], alpha: 0.8 });
        this.seals.addChild(g);
      }
    }
    this.lights.length = 0;
    // The singing crystals: a slow breath of light, and a flare when rung.
    this.crystals.forEach((c, i) => {
      c.flash = Math.max(0, c.flash - dt * 1.4);
      c.glow.alpha = 0.26 + 0.06 * Math.sin(t * 1.3 + i) + c.flash * 0.6;
      c.glow.scale.set(1 + c.flash * 0.6);
      c.view.scale.set(1 + c.flash * 0.08);
      const at = CRYSTALS[i];
      this.lights.push({ x: at.x, y: at.y, radius: 400 + c.flash * 220, intensity: 0.85 + 0.12 * Math.sin(t * 1.3 + i) + c.flash * 1.4, color: rgb(NOTE_COLOR[at.note]), haze: 0.1 });
    });
    // Bellwings: a slow pulse up and down among the gallery's columns, drifting along.
    for (const b of this.bells) {
      const beat = (Math.sin(t * 1.8 + b.phase) + 1) / 2;
      b.x = b.home + Math.sin(t * 0.15 + b.phase) * 140;
      const mid = (ceilY(b.x) + floorY(b.x)) / 2;
      b.y = mid + Math.sin(t * 0.4 + b.phase) * 120 - beat * 10;
      b.view.position.set(b.x, b.y);
      b.c3 ??= Creature3D.enabled() ? new Creature3D('europa_bellwing', { units: 2, tilt: 0.3 }) : undefined;
      const drift = Math.cos(t * 0.15 + b.phase);
      if (b.c3?.renderIn(b.view, { dt, clip: 'Swim', rate: 0.9, heading: drift >= 0 ? 1 : -1, turnRate: 1.5, len: 54, x: 0, y: 0, glow: 0.7 + 0.5 * beat })) {
        b.view.scale.set(1);
      } else {
        b.view.scale.set(1, 1 - 0.1 * beat);
        if (b.body) drawBellwing(b.body.clear(), 40, beat);
      }
      b.glow.position.set(b.x, b.y);
      b.glow.alpha = 0.6 + 0.4 * beat;
      this.lights.push({ x: b.x, y: b.y, radius: 190, intensity: 0.35 + 0.35 * beat, color: [0.62, 0.95, 1], haze: 0.06 });
    }
    // The memory chamber glows once the way to it is open, brighter once its song has been heard.
    const mg = this.memoryGlow.clear();
    if (sealOpen(save, 's2')) mg.circle(CAVERNS.memory, (ceilY(CAVERNS.memory) + floorY(CAVERNS.memory)) / 2, 260).fill({ color: 0xbfe6ff, alpha: (save.europa?.caverns?.memory ? 0.14 : 0.08) + 0.04 * Math.sin(t) });
    if (sealOpen(save, 's2')) this.lights.push({ x: CAVERNS.memory, y: (ceilY(CAVERNS.memory) + floorY(CAVERNS.memory)) / 2, radius: 620, intensity: save.europa?.caverns?.memory ? 0.75 : 0.5, color: [0.74, 0.88, 1], haze: 0.06 });
    // The crystal gate: by the hab and in the hall, once the resonator is built.
    const built = !!save.europa?.built.includes('resonator');
    this.gate.visible = built;
    const gg = this.gateGlow.clear();
    if (built) {
      if (!this.gate.children.length) {
        for (const at of [CRYSTAL_GATE.hab, CRYSTAL_GATE.hall]) {
          const tex = this.art?.resonator;
          if (tex) {
            const sp = new Sprite(tex);
            sp.anchor.set(0.5);
            sp.scale.set(170 / tex.height);
            sp.position.set(at.x, at.y);
            this.gate.addChild(sp);
          } else {
            const g = new Graphics();
            g.ellipse(at.x, at.y, 60, 80).stroke({ color: 0xdff4ff, width: 8, alpha: 0.85 });
            for (let k = 0; k < 12; k++) {
              const a = (k / 12) * Math.PI * 2;
              const x = at.x + Math.cos(a) * 60;
              const y = at.y + Math.sin(a) * 80;
              g.poly([x - 5, y, x + 5, y, x + Math.cos(a) * 16, y + Math.sin(a) * 20]).fill({ color: NOTE_COLOR[k % 4], alpha: 0.8 });
            }
            this.gate.addChild(g);
          }
        }
      }
      for (const at of [CRYSTAL_GATE.hab, CRYSTAL_GATE.hall]) gg.ellipse(at.x, at.y, 52, 72).fill({ color: 0xbfe6ff, alpha: 0.12 + 0.06 * Math.sin(t * 2) });
    }
  }
}
