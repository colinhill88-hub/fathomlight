import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { icon } from '../ui/icons';
import { drawBellwing } from './bellwing';
import { Creature3D } from '../actors/creature3d';
import { europaArt } from '../art/europaArt';
import {
  EUROPA_CREATURES,
  EUROPA_MAT,
  EUROPA_MATS,
  TANK_GROW,
  TANK_LAY,
  TANK_MAKE,
  TANK_MAKES,
  tankSize,
  TANK_TRAITS,
  TRAY_MAX,
  FEED_COST,
  CHILL_COST,
  growthOf,
  isGrown,
  needsOf,
  tankChill,
  tankFed,
  canAfford,
  type EuropaMat,
  type TankCreature,
  type TankSpecies,
} from '../game/europa';
import type { SaveData } from '../game/state';
import { tankZoom } from './sanctuaryView';

/**
 * Europa's cold tank, full screen (Colin, Nov 28, 2026): like Earth's sanctuary tank, opened from
 * the tank beside the hab or from the hab's console. Icy water under an ice ceiling, Colin's
 * painted moths, glasshorns and krill swimming in it (the young smaller), the tray's materials
 * lying on the floor to be tapped up, and a card for any creature tapped. The rules are in
 * src/game/europa.ts; this only shows them. It uses the sanctuary's HUD styles and phone zoom.
 */
export interface ColdTankHooks {
  save(): SaveData;
  /** Tapped a material on the floor: take it into the hab's stores. */
  takeOne(mat: EuropaMat): void;
  takeAll(): void;
  /** Feed or chill the tank; true if it happened (it costs from the hab's stores). */
  feed(): boolean;
  chill(): boolean;
  /** Let this creature go back into the sea (Dec 4, 2026), freeing its place. */
  letGo(id: number): void;
  onClose(): void;
}
/** Tints for a bred young's look (on Colin's painted creatures). */
const TRAIT_TINT: Record<string, number> = { frost: 0x8fb8ff, green: 0x9ff0d0, radiant: 0xffffff };

interface Swimmer {
  id: number;
  species: TankSpecies;
  view: Container;
  glow: Container;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  facing: number;
  /** Krill: the little swarm's members. */
  swarm?: Sprite[];
  /** The 3D model (creature3d.ts), or the krill swarm's models, and the body's size. */
  c3?: Creature3D[];
  size: number;
}
interface Drop {
  mat: EuropaMat;
  x: number;
  y: number;
  view: Container;
}

const ICE = 0xbfe0ee;
const GLOW = 0xdff6ff;
const TEAL = 0x9fe8d8;
const fmt = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

const ICE_LIGHT = [
  { x: 0.12, width: 0.32, depth: 0.87, angle: -0.24, alpha: 0.09 },
  { x: 0.36, width: 0.23, depth: 0.69, angle: 0.17, alpha: 0.07 },
  { x: 0.58, width: 0.42, depth: 1.12, angle: -0.11, alpha: 0.12 },
  { x: 0.88, width: 0.24, depth: 0.79, angle: 0.24, alpha: 0.08 },
];

function iceLightTexture(): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const falloff = ctx.createRadialGradient(64, 64, 0, 64, 64, 63);
  falloff.addColorStop(0, 'rgba(207,239,255,1)');
  falloff.addColorStop(0.35, 'rgba(207,239,255,0.67)');
  falloff.addColorStop(0.72, 'rgba(207,239,255,0.19)');
  falloff.addColorStop(1, 'rgba(207,239,255,0)');
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 128, 128);
  return Texture.from(canvas);
}

export class ColdTankView {
  readonly view = new Container();
  private readonly back = new Container();
  private readonly shafts: Sprite[];
  private readonly deco = new Container();
  private readonly dropLayer = new Container();
  private readonly fishLayer = new Container();
  private readonly glowLayer = new Container();
  private readonly fx = new Graphics();
  private readonly frost = new Graphics();
  private readonly hud: HTMLDivElement;
  private readonly statsEl: HTMLDivElement;
  private readonly inspector: HTMLDivElement;
  private readonly trayEl: HTMLDivElement;
  private open_ = false;
  private zoom = 1;
  private w = 1280;
  private h = 720;
  private time = 0;
  private swimmers: Swimmer[] = [];
  private drops: Drop[] = [];
  private sig = '';
  private dropSig = '';
  private selected: number | null = null;
  /** The creature whose "Let it go" waits for its second click. */
  private letGoAsk: number | null = null;
  private pointer = { x: -999, y: -999, on: false };
  private specks: { x: number; y: number; s: number; v: number }[] = [];
  /** Food drifting down after a feed, and the frost bursting from the chiller after a chill. */
  private food: { x: number; y: number; vy: number; eaten: boolean }[] = [];
  private frostT = -1;

  private startFeed(): void {
    for (let i = 0; i < 26; i++) this.food.push({ x: this.w * (0.2 + Math.random() * 0.6), y: 20 + Math.random() * 60, vy: 25 + Math.random() * 30, eaten: false });
  }
  private startChill(): void {
    this.frostT = 0;
  }
  private hudSig = '';

  constructor(private readonly hooks: ColdTankHooks) {
    this.view.visible = false;
    this.glowLayer.blendMode = 'add';
    const light = iceLightTexture();
    this.shafts = ICE_LIGHT.map(() => new Sprite({ texture: light, anchor: { x: 0.5, y: 0.38 } }));
    this.view.addChild(this.back, ...this.shafts, this.deco, this.dropLayer, this.fishLayer, this.glowLayer, this.fx, this.frost);
    this.hud = document.createElement('div');
    this.hud.id = 'coldtank-hud';
    this.hud.className = 'sanct-hud-like';
    this.hud.hidden = true;
    this.hud.innerHTML = `
      <div class="sanct-top">
        <div class="sanct-title-card">
          <div class="sanct-eyebrow">Cold tank CT-1 · Europa</div>
          <div class="sanct-stats" data-role="stats"></div>
        </div>
        <div class="sanct-actions">
          <button type="button" class="sanct-btn" data-act="feed" title="Feed the tank: a frost frond from the hab's stores">${icon('flora')}<span>Feed</span></button>
          <button type="button" class="sanct-btn" data-act="chill" title="Chill the tank: a rime crystal from the hab's stores">${icon('chill')}<span>Chill</span></button>
          <button type="button" class="sanct-btn sanct-close" data-act="close" title="Back to the hab (Esc)">${icon('exit')}<span>Exit</span></button>
        </div>
      </div>
      <div class="sanct-inspector" data-role="inspector" hidden></div>
      <div class="sanct-bottom"><div class="sanct-tray" data-role="tray"></div></div>`;
    document.body.appendChild(this.hud);
    this.statsEl = this.hud.querySelector('[data-role="stats"]')!;
    this.inspector = this.hud.querySelector('[data-role="inspector"]')!;
    this.trayEl = this.hud.querySelector('[data-role="tray"]')!;
    this.hud.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'close') this.close();
      if (b.dataset.act === 'take') this.hooks.takeAll();
      if (b.dataset.act === 'feed' && this.hooks.feed()) this.startFeed();
      if (b.dataset.act === 'chill' && this.hooks.chill()) this.startChill();
      if (b.dataset.act === 'insp-x') this.selected = null;
      const ask = this.letGoAsk;
      this.letGoAsk = null;
      if (b.dataset.act === 'letgo' && this.selected !== null) {
        if (ask === this.selected) {
          this.hooks.letGo(this.selected);
          const s = this.swimmers.find((q) => q.id === this.selected);
          if (s) this.puff(s.x, s.y, GLOW);
          this.selected = null;
        } else this.letGoAsk = this.selected;
      }
      this.hudSig = '';
    });
    window.addEventListener('keydown', (e) => {
      if (this.open_ && e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.open_) return;
      this.pointer = { x: e.clientX / this.zoom, y: e.clientY / this.zoom, on: true };
    });
    window.addEventListener('pointerdown', (e) => {
      if (!this.open_ || (e.target as HTMLElement).closest('#coldtank-hud .sanct-title-card, #coldtank-hud .sanct-actions, #coldtank-hud .sanct-inspector, #coldtank-hud .sanct-tray')) return;
      const x = e.clientX / this.zoom;
      const y = e.clientY / this.zoom;
      this.pointer = { x, y, on: true };
      // A creature right under the finger wins (glasshorns walk among the tray's materials).
      let best: Swimmer | null = null;
      let bd = 70 / this.zoom;
      for (const s of this.swimmers) {
        const dd = Math.hypot(s.x - x, s.y - y);
        if (dd < bd) {
          bd = dd;
          best = s;
        }
      }
      const r = 44 / this.zoom;
      const d = this.drops.find((q) => Math.hypot(q.x - x, q.y - 14 - y) < r);
      if (d && (!best || Math.hypot(d.x - x, d.y - 14 - y) < bd)) {
        this.hooks.takeOne(d.mat);
        this.puff(d.x, d.y - 10, TEAL);
        this.hudSig = '';
        return;
      }
      this.selected = best ? best.id : null;
      this.letGoAsk = null;
      if (best) this.puff(best.x, best.y, GLOW);
      this.hudSig = '';
    });
  }

  get active(): boolean {
    return this.open_;
  }

  open(cssW: number, cssH: number): void {
    this.open_ = true;
    this.selected = null;
    this.pointer.on = false;
    this.sig = '-';
    this.dropSig = '-';
    this.hudSig = '';
    this.layout(cssW, cssH);
    this.view.visible = true;
    this.hud.hidden = false;
    document.body.classList.add('sanctuary-open', 'coldtank-open');
  }

  close(): void {
    if (!this.open_) return;
    this.open_ = false;
    this.view.visible = false;
    this.hud.hidden = true;
    document.body.classList.remove('sanctuary-open', 'coldtank-open');
    for (const s of this.swimmers) {
      for (const c of s.c3 ?? []) c.destroy();
      s.view.destroy({ children: true });
      s.glow.destroy({ children: true });
    }
    this.swimmers = [];
    for (const d of this.drops) d.view.destroy({ children: true });
    this.drops = [];
    this.hooks.onClose();
  }

  /** Size the tank to the screen (phones see more of it, as on Earth), and draw what doesn't move. */
  private layout(cssW: number, cssH: number): void {
    const touch = document.body.classList.contains('touch') || !!window.matchMedia?.('(pointer: coarse)').matches;
    this.zoom = tankZoom(cssW, cssH, touch);
    this.view.scale.set(this.zoom);
    this.w = cssW / this.zoom;
    this.h = cssH / this.zoom;
    const { w, h } = this;
    for (const c of this.back.removeChildren()) c.destroy({ children: true });
    for (const c of this.deco.removeChildren()) c.destroy({ children: true });
    const art = europaArt()?.europa;
    // Water: Colin's under-the-ice painting when it's loaded, darkened to tank water; a cold gradient otherwise.
    const water = new Graphics();
    for (let i = 0; i < 24; i++) {
      const k = i / 23;
      const c = (Math.round(0x12 + (0x05 - 0x12) * k) << 16) | (Math.round(0x34 + (0x12 - 0x34) * k) << 8) | Math.round(0x4c + (0x20 - 0x4c) * k);
      water.rect(0, (h * i) / 24, w, h / 24 + 1).fill({ color: c });
    }
    this.back.addChild(water);
    const cover = (tex: Texture | undefined, alpha: number, tint: number, anchorY = 0.5) => {
      if (!tex) return null;
      const sp = new Sprite(tex);
      const k = Math.max(w / tex.width, h / tex.height);
      sp.scale.set(k);
      sp.anchor.set(0.5, anchorY);
      sp.position.set(w / 2, anchorY === 0.5 ? h / 2 : anchorY === 0 ? 0 : h);
      sp.alpha = alpha;
      sp.tint = tint;
      return sp;
    };
    const bg = cover(art?.ice_bg, 0.55, 0x8aa6b8);
    if (bg) this.back.addChild(bg);
    // The ice roof with its icicles, and the silt floor (painted midground, or drawn).
    const mid = cover(art?.ice_mid, 0.9, 0xb8d0dc);
    if (mid) this.deco.addChild(mid);
    else {
      const g = new Graphics();
      g.rect(0, 0, w, h * 0.08).fill({ color: 0x9fc4d8 });
      for (let x = 0; x < w; x += 26 + ((x * 7) % 30)) {
        const len = 30 + ((x * 13) % 90);
        g.poly([x - 10, h * 0.08, x + 10, h * 0.08, x + 1, h * 0.08 + len]).fill({ color: ICE, alpha: 0.9 });
      }
      this.deco.addChild(g);
    }
    const floor = new Graphics();
    const fy = this.floorY();
    floor.rect(0, fy, w, h - fy).fill({ color: 0x1a2a30 });
    for (let x = 0; x < w; x += 8) floor.rect(x, fy + Math.sin(x * 0.02) * 3, 8, 4).fill({ color: 0x3e5660, alpha: 0.8 });
    this.deco.addChild(floor);
    // Frost fronds and rime crystals growing on the floor (Colin's painted pickups, or drawn).
    for (let i = 0; i < 9; i++) {
      const x = w * (0.04 + i * 0.115) + Math.sin(i * 3.1) * 30;
      const kind = i % 3 === 1 ? 'rime' : 'frond';
      const tex = art?.[kind];
      if (tex) {
        const sp = new Sprite(tex);
        sp.anchor.set(0.5, 0.92);
        sp.scale.set((kind === 'frond' ? 90 : 60) / Math.max(tex.width, tex.height));
        sp.position.set(x, fy + 6);
        sp.alpha = 0.85;
        sp.tint = 0xc8dce6;
        this.deco.addChild(sp);
      } else {
        const g = new Graphics();
        for (let k = 0; k < 3; k++) g.poly([x + k * 7 - 4, fy + 2, x + k * 7 + 4, fy + 2, x + k * 7 + Math.sin(i + k), fy - 18 - ((i * 5 + k * 9) % 22)]).fill({ color: ICE, alpha: 0.55 });
        this.deco.addChild(g);
      }
    }
    const fr = this.frost.clear();
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * 0.5;
      fr.rect(0, 0, w, h).stroke({ color: 0xe8f6ff, width: 2 + i * 6, alpha: 0.05 - a * 0.08 > 0 ? 0.05 - a * 0.08 : 0.004 });
    }
    // Brass rims top and bottom, like the tank seen from outside.
    fr.rect(0, 0, w, 10).fill({ color: 0x8a6d38 }).rect(0, h - 10, w, 10).fill({ color: 0x8a6d38 });
    this.specks = Array.from({ length: 90 }, (_, i) => ({ x: (i * 197) % w, y: (i * 89) % h, s: 0.8 + (i % 4) * 0.5, v: 6 + (i % 5) * 3 }));
  }

  /** The tank's floor: high enough that the tray bar at the bottom never covers what lies on it. */
  private floorY(): number {
    return Math.min(this.h * 0.86, this.h - 130 / this.zoom);
  }

  /** A little burst of light where something was tapped. */
  private puffs: { x: number; y: number; t: number; c: number }[] = [];
  private puff(x: number, y: number, c: number): void {
    this.puffs.push({ x, y, t: 0, c });
  }

  /** Rebuild the swimmers when who's in the tank changes. */
  private syncSwimmers(save: SaveData): void {
    const t = save.europa?.coldTank;
    const cs = t?.creatures ?? [];
    const sig = cs.map((c) => `${c.id}${isGrown(save, c) ? 'G' : 'y'}${c.trait ?? ''}`).join(',');
    if (sig === this.sig) return;
    this.sig = sig;
    const keep = new Map(this.swimmers.map((s) => [s.id, s]));
    for (const s of this.swimmers) {
      for (const c of s.c3 ?? []) c.destroy();
      s.view.destroy({ children: true });
      s.glow.destroy({ children: true });
    }
    this.swimmers = [];
    const art = europaArt()?.europa;
    cs.forEach((c, i) => {
      const old = keep.get(c.id);
      const grown = isGrown(save, c);
      const size = (c.species === 'glasshorn' ? 230 : c.species === 'moth' ? 120 : c.species === 'bellwing' ? 130 : 52) * (grown ? 1 : 0.6);
      const view = new Container();
      const glow = new Container();
      if (c.trait) view.tint = TRAIT_TINT[c.trait];
      const tex = art?.[c.species];
      const gtex = art?.[`${c.species}_glow` as 'moth_glow'];
      let swarm: Sprite[] | undefined;
      const one = (t: Texture | undefined, w: number, into: Container) => {
        if (t) {
          const sp = new Sprite(t);
          sp.anchor.set(0.5);
          sp.scale.set(w / t.width);
          into.addChild(sp);
          return sp;
        }
        const g = c.species === 'bellwing' ? drawBellwing(new Graphics(), w * 0.7) : new Graphics().ellipse(0, 0, w / 2, w / 5).fill({ color: ICE }).circle(w / 3, -w / 12, Math.max(1.5, w / 30)).fill({ color: GLOW });
        into.addChild(g);
        return null;
      };
      if (c.species === 'krill') {
        swarm = [];
        for (let k = 0; k < 7; k++) {
          const sp = one(tex, size, view);
          if (sp) swarm.push(sp);
        }
      } else {
        one(tex, size, view);
        if (gtex) one(gtex, size, glow);
      }
      this.fishLayer.addChild(view);
      this.glowLayer.addChild(glow);
      const x = old?.x ?? this.w * (0.15 + ((i * 0.37) % 0.7));
      const y = old?.y ?? (c.species === 'glasshorn' ? this.floorY() - size * 0.2 : c.species === 'moth' ? this.h * (0.2 + ((i * 0.13) % 0.3)) : this.h * (0.45 + ((i * 0.11) % 0.2)));
      const c3 = !Creature3D.enabled() ? undefined
        : c.species === 'krill' ? Array.from({ length: 7 }, () => new Creature3D('europa_krill', { units: 2, tilt: 0.2 }))
        : [new Creature3D(`europa_${c.species}`, { units: 4, tilt: c.species === 'moth' ? 0.45 : c.species === 'bellwing' ? 0.3 : 0.18, turn: 0.4 })];
      this.swimmers.push({ id: c.id, species: c.species, view, glow, x, y, vx: old?.vx ?? (i % 2 ? 30 : -30), vy: 0, phase: old?.phase ?? i * 1.7, facing: old?.facing ?? 1, swarm, c3, size });
    });
  }

  /** The tray's materials, lying on the floor (a tap takes one). */
  private syncDrops(save: SaveData): void {
    const tray = save.europa?.coldTank?.tray;
    const sig = tray ? EUROPA_MATS.map((k) => tray[k]).join(',') : '';
    if (sig === this.dropSig) return;
    this.dropSig = sig;
    for (const d of this.drops) d.view.destroy({ children: true });
    this.drops = [];
    if (!tray) return;
    const art = europaArt()?.europa;
    let slot = 0;
    for (const k of EUROPA_MATS)
      for (let n = 0; n < tray[k]; n++) {
        // On the right of the floor, away from where the glasshorns walk, each in a soft glow.
        const x = this.w * (0.5 + slot * 0.06);
        const y = this.floorY() + 6;
        const view = new Container();
        view.addChild(new Graphics().ellipse(0, -10, 34, 22).fill({ color: GLOW, alpha: 0.1 }).ellipse(0, -10, 20, 13).fill({ color: GLOW, alpha: 0.12 }));
        const tex = art?.[k];
        if (tex) {
          const sp = new Sprite(tex);
          sp.anchor.set(0.5, 0.9);
          sp.scale.set(54 / Math.max(tex.width, tex.height));
          view.addChild(sp);
        } else view.addChild(new Graphics().poly([-10, 0, 10, 0, 0, -22]).fill({ color: k === 'rime' ? ICE : k === 'brine' ? 0xe8e4d8 : k === 'shard' ? 0xe8dcff : 0xb8e0c8 }));
        view.position.set(x, y);
        this.dropLayer.addChild(view);
        this.drops.push({ mat: k, x, y, view });
        slot++;
      }
  }

  update(dt: number, cssW: number, cssH: number): void {
    if (!this.open_) return;
    if (Math.abs(cssW / this.zoom - this.w) > 1 || Math.abs(cssH / this.zoom - this.h) > 1) {
      this.layout(cssW, cssH);
      this.sig = '-';
      this.dropSig = '-';
    }
    this.time += dt;
    const t = this.time;
    const save = this.hooks.save();
    this.syncSwimmers(save);
    this.syncDrops(save);
    const { w, h } = this;
    const fy = this.floorY();
    // Diffuse, overlapping light from the ice ceiling, fading before the tank floor.
    for (let i = 0; i < ICE_LIGHT.length; i++) {
      const { x, width, depth, angle, alpha } = ICE_LIGHT[i];
      const shaft = this.shafts[i];
      const sway = Math.sin(t * 0.25 + i * 1.7);
      shaft.position.set(w * (x + 0.018 * sway), h * 0.11);
      shaft.rotation = angle + 0.035 * sway;
      shaft.width = w * width;
      shaft.height = h * depth;
      shaft.alpha = alpha * (1 + 0.22 * Math.sin(t * 0.52 + i * 2));
    }
    // Drifting specks of ice.
    const fx = this.fx.clear();
    for (const s of this.specks) {
      s.y += s.v * dt;
      s.x += Math.sin(t * 0.4 + s.y * 0.01) * 6 * dt;
      if (s.y > h) s.y = 0;
      fx.circle(s.x, s.y, s.s).fill({ color: GLOW, alpha: 0.35 });
    }
    for (const p of this.puffs) {
      p.t += dt;
      fx.circle(p.x, p.y, 10 + p.t * 90).stroke({ color: p.c, width: 2, alpha: Math.max(0, 0.6 - p.t) });
    }
    this.puffs = this.puffs.filter((p) => p.t < 0.6);
    // Food sinks; the nearest creature swims to it and eats it.
    for (const f of this.food) {
      f.y += f.vy * dt;
      f.x += Math.sin(t * 2 + f.y * 0.05) * 10 * dt;
      fx.circle(f.x, f.y, 2.6).fill({ color: 0xb8e8c8, alpha: 0.9 });
      for (const sw of this.swimmers) if (Math.hypot(sw.x - f.x, sw.y - f.y) < 36) f.eaten = true;
      if (f.y > this.floorY()) f.eaten = true;
    }
    this.food = this.food.filter((f) => !f.eaten);
    // The chiller's frost: a cold ring spreading across the glass.
    if (this.frostT >= 0) {
      this.frostT += dt;
      const k = this.frostT / 1.4;
      fx.rect(0, 0, w, h).fill({ color: 0xdff4ff, alpha: Math.max(0, 0.22 * (1 - k)) });
      for (let i = 0; i < 6; i++) fx.circle(w / 2, h * 0.45, 60 + k * w * 0.6 - i * 30).stroke({ color: 0xe8f8ff, width: 2, alpha: Math.max(0, 0.5 * (1 - k)) });
      if (k >= 1) this.frostT = -1;
    }

    for (const s of this.swimmers) {
      s.phase += dt;
      if (s.species === 'glasshorn') {
        // Walks the floor, slowly, turning at the glass.
        const meal = this.food.length ? this.food.reduce((a, f) => (Math.abs(f.x - s.x) < Math.abs(a.x - s.x) ? f : a)) : null;
        // Toward the nearest food, at a brisk walk (a fixed pace, never compounding).
        if (meal) s.vx = Math.sign(meal.x - s.x || 1) * 60;
        else if (Math.abs(s.vx) > 40) s.vx = Math.sign(s.vx) * 30;
        s.x += s.vx * 0.6 * dt;
        if (s.x < w * 0.08 || s.x > w * 0.92) s.vx = -s.vx;
        s.y = fy - 30 + Math.sin(s.phase * 3) * 1.5;
        s.facing = s.vx >= 0 ? 1 : -1;
      } else {
        // Moths flutter high and come to the lamp; krill swirl in mid-water.
        // Food first (they all come to eat), then the pointer's lamp for the moths, else their own wandering.
        let near: { x: number; y: number } | null = null;
        for (const f of this.food) if (!near || Math.hypot(f.x - s.x, f.y - s.y) < Math.hypot(near.x - s.x, near.y - s.y)) near = f;
        const lure = !!near || (s.species === 'moth' && this.pointer.on && Math.hypot(this.pointer.x - s.x, this.pointer.y - s.y) < 420);
        const tx = near ? near.x : lure ? this.pointer.x : w * 0.5 + Math.sin(s.phase * 0.21 + s.id) * w * 0.38;
        const ty = near ? near.y : lure ? this.pointer.y : (s.species === 'moth' ? h * 0.28 : h * 0.55) + Math.sin(s.phase * 0.33 + s.id * 2) * h * 0.12;
        s.vx += ((tx - s.x) * 0.6 - s.vx) * dt * (lure ? 1.6 : 0.5);
        s.vy += ((ty - s.y) * 0.6 - s.vy) * dt * (lure ? 1.6 : 0.5);
        s.x += s.vx * dt;
        s.y += s.vy * dt + (s.species === 'moth' ? Math.sin(s.phase * 6) * 12 * dt : 0);
        if (Math.abs(s.vx) > 4) s.facing = s.vx >= 0 ? 1 : -1;
      }
      s.view.position.set(s.x, s.y);
      s.glow.position.set(s.x, s.y);
      // The painted creatures face left; flip them to face the way they swim.
      const flip = -s.facing;
      if (s.swarm) {
        s.swarm.forEach((sp, k) => {
          const a = s.phase * (1.2 + (k % 3) * 0.3) + k * 0.9;
          sp.position.set(Math.cos(a) * (14 + k * 4), Math.sin(a * 1.3) * (8 + k * 2));
          sp.scale.x = Math.abs(sp.scale.y) * (Math.cos(a) > 0 ? -1 : 1);
        });
      } else {
        for (const c of s.view.children) c.scale.x = Math.abs(c.scale.y) * flip;
        for (const c of s.glow.children) c.scale.x = Math.abs(c.scale.y) * flip;
      }
      // In 3D: the same paths, the models swimming (or walking) them.
      if (s.swarm || s.species === 'krill') {
        s.c3?.forEach((c, k) => {
          const a = s.phase * (1.2 + (k % 3) * 0.3) + k * 0.9;
          if (c.sprite.parent !== s.view) s.view.addChild(c.sprite);
          const shown = c.render({ dt, clip: 'Swim', rate: 1.5, heading: -Math.sin(a) >= 0 ? 1 : -1, turnRate: 6, len: s.size * 0.9,
            x: Math.cos(a) * (14 + k * 4), y: Math.sin(a * 1.3) * (8 + k * 2), glow: 1 });
          for (const ch of s.view.children) if (ch !== c.sprite && !s.c3!.some((q) => q.sprite === ch)) ch.visible = !shown;
        });
      } else if (s.c3?.[0]) {
        const walk = s.species === 'glasshorn';
        const sp = Math.hypot(s.vx, s.vy);
        s.c3[0].renderIn(s.view, {
          dt, clip: walk ? 'Walk' : 'Swim', rate: walk ? 0.6 : Math.min(2, 0.7 + sp / 120), heading: s.facing, turnRate: 3,
          len: s.size * (walk ? 0.85 : 0.75), x: 0, y: walk ? 30 : 0, feet: walk, glow: 0.7 + 0.3 * s.glow.alpha,
        });
      }
      s.glow.alpha = 0.6 + 0.4 * Math.sin(t * 1.5 + s.id);
      // The selected creature wears a soft ring.
      if (s.id === this.selected) fx.circle(s.x, s.y, s.species === 'glasshorn' ? 90 : 56).stroke({ color: 0xffe29a, width: 2, alpha: 0.6 + 0.3 * Math.sin(t * 4) });
    }
    for (const d of this.drops) {
      d.view.y = d.y + Math.sin(t * 1.5 + d.x) * 2;
      (d.view.children[0] as Graphics).alpha = 0.6 + 0.4 * Math.sin(t * 2.4 + d.x);
    }
    this.refreshHud(save);
  }

  private refreshHud(save: SaveData): void {
    const tank = save.europa?.coldTank;
    const cs = tank?.creatures ?? [];
    const grown = cs.filter((c) => isGrown(save, c)).length;
    const fed = Math.round(tankFed(save) * 100);
    const cold = Math.round(tankChill(save) * 100);
    const warn = (v: number) => (v <= 25 ? ' style="color:#ffb070"' : '');
    const stats = `<span>${cs.length} of ${tankSize(save)}</span><span>${grown} grown</span><span>${cs.length - grown} young</span><span${warn(fed)}>Fed ${fed}%</span><span${warn(cold)}>Cold ${cold}%</span>`;
    const feedBtn = this.hud.querySelector<HTMLButtonElement>('[data-act="feed"]');
    const chillBtn = this.hud.querySelector<HTMLButtonElement>('[data-act="chill"]');
    if (feedBtn) feedBtn.disabled = !cs.length || !canAfford(save, FEED_COST);
    if (chillBtn) chillBtn.disabled = !canAfford(save, CHILL_COST);
    const tray = tank ? EUROPA_MATS.filter((k) => tank.tray[k] > 0) : [];
    const trayHtml = tray.length
      ? `${tray.map((k) => `<span class="sanct-chip on">${tank!.tray[k]} ${EUROPA_MAT[k].plural.toLowerCase()}</span>`).join('')}<button type="button" class="sanct-btn" data-act="take">Take it all</button>`
      : `<span class="sanct-tray-empty">${grown ? `Grown creatures make materials into the tray every ${TANK_MAKE / 60} minutes (up to ${TRAY_MAX} of each). Tap one on the floor to take it.` : cs.length ? 'Your young are growing. Grown, they make materials that settle on the floor here.' : 'The tank is empty. Catch young in your specimen jar and bring them to the hab.'}</span>`;
    let insp = '';
    const c = cs.find((q) => q.id === this.selected);
    if (c) insp = this.card(save, c);
    const sig = stats + trayHtml + insp;
    if (sig === this.hudSig) return;
    this.hudSig = sig;
    this.statsEl.innerHTML = stats;
    this.trayEl.innerHTML = trayHtml;
    this.inspector.hidden = !insp;
    this.inspector.innerHTML = insp;
  }

  /** The card for a tapped creature: its look, its needs, how it's growing, what it makes, and its kind's breeding. */
  private card(save: SaveData, c: TankCreature): string {
    const tank = save.europa!.coldTank!;
    const def = EUROPA_CREATURES[c.species];
    const grown = isGrown(save, c);
    const need = needsOf(save, c);
    const rate = need.met >= 2 ? 1 : need.met === 1 ? 0.5 : 0.25;
    const mat = EUROPA_MAT[TANK_MAKES[c.species]].plural.toLowerCase();
    const speed = c.trait === 'radiant' ? 1.5 : 1;
    const line = grown
      ? need.met < 2
        ? `Grown, but not content enough to make ${mat}.`
        : tank.tray[TANK_MAKES[c.species]] >= TRAY_MAX
          ? `Grown. Makes ${mat}: the tray is full of them, take some.`
          : `Grown. Makes ${mat}: the next in ${fmt(((1 - (c.make ?? 0)) * TANK_MAKE) / speed)}.`
      : `Young: ${Math.min(99, Math.floor(growthOf(save, c) * 100))}% grown, about ${fmt(((1 - growthOf(save, c)) * TANK_GROW) / rate)} to go${rate < 1 ? ' (slower: it isn’t content)' : ''}. Then it makes ${mat}.`;
    const tick = (ok: boolean, yes: string, no: string) => `<span style="color:${ok ? '#bff0c8' : '#ffb070'}">${ok ? '✓' : '✗'} ${ok ? yes : no}</span>`;
    const needs = [tick(need.fed, 'fed', 'hungry'), tick(need.cold, 'cold', 'too warm'), tick(need.company, 'has company', 'lonely for its kind')].join(' · ');
    const kin = tank.creatures.filter((q) => q.species === c.species && q.grown && needsOf(save, q).met >= 2).length;
    const prog = tank.layProg?.[c.species] ?? 0;
    const breed =
      kin >= 2
        ? tank.creatures.length >= tankSize(save)
          ? 'Two content grown of its kind would breed, but the tank is full.'
          : `Two content grown of its kind: a young is due in about ${fmt((1 - prog) * TANK_LAY)}.`
        : 'Two content grown of its kind will breed young.';
    const look = c.trait ? `<div class="sanct-insp-bars">${TANK_TRAITS[c.trait].name}: ${TANK_TRAITS[c.trait].text}</div>` : '';
    return `<div class="sanct-insp-head"><strong>${def.name}</strong><span>${c.trait ? `${TANK_TRAITS[c.trait].name.toLowerCase()} · ` : ''}${grown ? 'grown' : 'young'}</span><button type="button" class="sanct-insp-x" data-act="insp-x" aria-label="Close">✕</button></div>
      <div class="sanct-insp-sub">${needs}</div>
      <div class="sanct-insp-sub">${line}</div>${look}<div class="sanct-insp-bars">${breed}</div>
      <div class="sanct-insp-sub"><button type="button" class="sanct-btn sanct-letgo${this.letGoAsk === c.id ? ' sure' : ''}" data-act="letgo">${this.letGoAsk === c.id ? 'Sure? Let it go' : 'Let it go'}</button></div>`;
  }
}
