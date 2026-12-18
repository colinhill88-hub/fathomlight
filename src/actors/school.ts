import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { Light } from '../fx/lighting';
import { softGlowFill } from '../fx/softGlow';
import { mobileProfile } from '../presets';
import { mulberry32 } from '../rng';
import { isSolid } from '../world/terrain';
import type { WaterMotion } from '../scene/waterMotion';
import { Creature3D } from './creature3d';
import { Silverbar } from './silverbar';

/**
 * Silverbars: small schooling fish of the shallows. Silver with one dark
 * band behind the gill and a yellowish tail. The school drifts between spots
 * in its home area; each fish keeps its own place in the school, wobbles
 * around it and scatters when the diver swims through, then regroups.
 */

const rand = mulberry32(0x5b17);

export type AmbientSpecies = 'silverbar' | 'anthias' | 'perch' | 'jelly' | 'lanternfish' | 'fangfish';

export interface SchoolLightConfig {
  radius: number;
  intensity: number;
  haze?: number;
}

/**
 * Shared live-animated 3D pose pool for Trench glass fangfish schools.
 * Lazily created only when the Trench ground loads, and destroyed + model GPU buffers
 * released when leaving the Trench. All schools share N phase-staggered atlas cells
 * (6 desktop / 4 mobile) so draw calls and atlas memory stay tightly bounded.
 */
class Fangfish3DPool {
  private poses: Creature3D[] = [];
  private cellWorld = 58;
  private lastTickTime = -Infinity;
  private active = false;

  get count(): number {
    return this.poses.length;
  }

  get ready(): boolean {
    return this.active && this.poses.length > 0 && this.poses[0].ready;
  }

  get worldSize(): number {
    return this.cellWorld;
  }

  setEnabled(on: boolean): void {
    const want = on && Creature3D.enabled();
    if (want === this.active) return;
    this.active = want;
    if (want) {
      const n = mobileProfile ? 4 : 6;
      const units = mobileProfile ? 1 : 2;
      for (let i = 0; i < n; i++) {
        this.poses.push(new Creature3D('fangfish', { units, turn: 0.28, tilt: 0.08 }));
      }
    } else {
      for (const p of this.poses) p.destroy();
      this.poses = [];
      Creature3D.releaseModel('fangfish');
    }
  }

  tick(dt: number, time: number): void {
    if (!this.ready || time === this.lastTickTime) return;
    this.lastTickTime = time;
    const n = this.poses.length;
    const screenPx = mobileProfile ? 62 : 112;
    for (let i = 0; i < n; i++) {
      const p = this.poses[i];
      const phase = ((time * 0.62 + i / n) % 1 + 1) % 1;
      if (p.render({ dt, clip: 'Swim', phase, heading: 1, len: 46, x: 0, y: 0, screenPx, glow: 1.75 })) {
        const tw = p.sprite.texture.width;
        if (tw > 0) this.cellWorld = p.sprite.scale.y * tw;
      }
    }
  }

  texture(slot: number): Texture | null {
    if (!this.ready) return null;
    const p = this.poses[slot % this.poses.length];
    return p && p.sprite.visible && p.sprite.texture !== Texture.EMPTY ? p.sprite.texture : null;
  }
}

const fangfishPool = new Fangfish3DPool();

/** Lazy-load or release the 3D glass fangfish GLB in sync with the Trench textures. */
export function setFangfish3DEnabled(enabled: boolean): void {
  fangfishPool.setEnabled(enabled);
}

/** Diagnostic helper: true when the 3D fangfish model is resident in GPU memory. */
export function isFangfish3DLoaded(): boolean {
  return Creature3D.isModelLoaded('fangfish');
}

interface Fish {
  g: Container;
  fallback?: Container;
  sprite3d?: Sprite;
  tail?: Graphics;
  silverbar?: Silverbar;
  isJelly?: boolean;
  isFangfish?: boolean;
  slot?: number;
  mirror: number;
  baseScale: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ox: number;
  oy: number;
  phase: number;
  face: number;
}

function drawFish(kind: AmbientSpecies = 'silverbar'): { g: Container; fallback?: Container; tail?: Graphics; isJelly?: boolean; isFangfish?: boolean } {
  const g = new Container();
  const body = new Graphics();
  if (kind === 'fangfish') {
    // Translucent 2D fallback for Glass Fangfish (?art=procedural, ?creatures3d=off, or while GLB loads).
    // Strictly pale lime / chartreuse / warm white bioluminescence (no cyan, violet or magenta).
    const fb = new Container();
    const tail = new Graphics();
    tail.moveTo(0, 0).lineTo(-9.5, -7.2).lineTo(-4.0, 0).lineTo(-9.5, 7.2).closePath()
      .fill({ color: 0x566962, alpha: 0.42 })
      .stroke({ color: 0x9eb2a6, width: 0.6, alpha: 0.5 });
    tail.x = -12;
    // Ribbon fins (dorsal spines, swept rear fins, trailing pelvic ribbons)
    body.moveTo(2, -5.5).lineTo(-5, -10.5).lineTo(-2.5, -4.8).lineTo(-9.5, -9.2).lineTo(-7, -3.5)
      .stroke({ color: 0x96aaa0, width: 0.9, alpha: 0.52 });
    body.moveTo(0, 4.8).lineTo(-8, 11.2).lineTo(-2.5, 4.4)
      .fill({ color: 0x4e6058, alpha: 0.36 });
    // Glassy translucent body silhouette & gaping underbite jaw
    body.moveTo(-12.5, 0).quadraticCurveTo(-4, -5.8, 6.5, -6.4)
      .quadraticCurveTo(12.2, -5.0, 14.5, 0.2).lineTo(8.5, 1.5)
      .lineTo(15.0, 2.8).quadraticCurveTo(11.5, 6.0, 5.5, 5.4)
      .quadraticCurveTo(-4, 5.2, -12.5, 1.0).closePath()
      .fill({ color: 0x3b4a45, alpha: 0.48 })
      .stroke({ color: 0x8ea498, width: 0.85, alpha: 0.65 });
    // Delicate inner bone spine & fine ribs
    body.moveTo(-11.5, 0.2).lineTo(7.5, -0.4).stroke({ color: 0xdbe3d4, width: 1.0, alpha: 0.78 });
    for (const rx of [-7.5, -4.5, -1.5, 1.5, 4.2]) {
      body.moveTo(rx, 0).lineTo(rx - 1.4, 3.6).stroke({ color: 0xd0d8c8, width: 0.65, alpha: 0.62 });
    }
    // Faint warm organ mass behind gill
    body.ellipse(4.5, 1.2, 2.4, 1.7).fill({ color: 0xc4a272, alpha: 0.34 });
    // Needle teeth in gaping underbite
    for (const tx of [10.0, 12.0, 13.8]) {
      body.moveTo(tx, -0.2).lineTo(tx - 0.4, 1.8).stroke({ color: 0xf4f2e6, width: 0.7, alpha: 0.9 });
      body.moveTo(tx + 0.4, 3.2).lineTo(tx, 1.2).stroke({ color: 0xf4f2e6, width: 0.7, alpha: 0.9 });
    }
    // Oversized glowing pale-lime eye with dark pupil
    body.circle(9.2, -1.8, 2.7).fill({ color: 0xc8ff5e, alpha: 0.95 });
    body.circle(9.5, -1.8, 1.35).fill({ color: 0x080c0a, alpha: 0.98 });
    // Belly photophore row (pale lime / chartreuse)
    for (const [px, py] of [[-8.5, 2.2], [-5.8, 2.8], [-3.0, 3.4], [-0.2, 3.8], [2.6, 4.0], [5.2, 4.0]] as const) {
      body.circle(px, py, 1.05).fill({ color: 0xd6ff78, alpha: 0.95 });
    }
    // Curled chin lure stalk + glowing warm-white/pale-lime bulb
    body.moveTo(12.2, 4.2).bezierCurveTo(10.8, 7.6, 13.4, 9.6, 12.6, 12.2)
      .stroke({ color: 0xc2e278, width: 0.85, alpha: 0.85 });
    body.circle(12.8, 12.6, 1.75).fill({ color: 0xf4ffd4, alpha: 0.98 });
    fb.addChild(tail, body);
    g.addChild(fb);
    return { g, fallback: fb, tail, isFangfish: true };
  }
  if (kind === 'jelly') {
    // Delicate translucent pulsing Moon Jelly drifter (smooth dome bell + glowing clover core + wispy silk tentacles).
    const domePts: number[] = [];
    for (let i = 0; i <= 20; i++) {
      const a = Math.PI + (i / 20) * Math.PI;
      domePts.push(Math.cos(a) * 8.5, 1 + Math.sin(a) * 6.5);
    }
    domePts.push(4.5, 2.2, 0, 1.4, -4.5, 2.2);
    body.poly(domePts)
      .fill({ color: 0xf6e6c8, alpha: 0.44 })
      .stroke({ color: 0xffd592, width: 0.9, alpha: 0.68 });
    body.ellipse(0, -1.6, 5.2, 2.6).fill({ color: 0xfff8e2, alpha: 0.36 });
    body.circle(-1.6, -1.4, 1.3).fill({ color: 0xffe4a4, alpha: 0.52 });
    body.circle(1.6, -1.4, 1.3).fill({ color: 0xffe4a4, alpha: 0.52 });
    const tail = new Graphics();
    for (const [tx, len, w] of [[-4.8, 11, 0.7], [-1.8, 15, 0.85], [1.8, 14, 0.85], [4.8, 10.5, 0.7]] as const) {
      tail.moveTo(tx, 1.4).bezierCurveTo(tx + 1.8, len * 0.4, tx - 1.8, len * 0.75, tx + 0.6, len)
        .stroke({ color: 0xffe2ac, width: w, alpha: 0.52, cap: 'round' });
    }
    g.addChild(tail, body);
    return { g, tail, isJelly: true };
  }
  const tail = new Graphics();
  if (kind === 'anthias') {
    // Golden Reef Anthias: warm coral-peach body with forked golden lyretail.
    body.ellipse(0, 0, 8.5, 3.6).fill({ color: 0xe67c52 });
    body.ellipse(0.5, 1.4, 6.8, 1.7).fill({ color: 0xffc684, alpha: 0.85 });
    body.ellipse(-0.5, -1.8, 6.5, 1.4).fill({ color: 0xc24838, alpha: 0.75 });
    body.circle(5.5, -0.6, 0.9).fill({ color: 0x181210 });
    tail.moveTo(0, 0).lineTo(-6, -4.4).lineTo(-3.5, 0).lineTo(-6, 4.4).closePath().fill({ color: 0xf2b84c });
  } else if (kind === 'perch') {
    // Striped Kelp Perch: olive-brass reef fish with vertical kelp camouflage bars.
    body.ellipse(0, 0, 9.5, 4.1).fill({ color: 0x7b8c52 });
    body.ellipse(0.5, 1.8, 7.5, 1.8).fill({ color: 0xd4d29a, alpha: 0.78 });
    for (const bx of [-3, 0.5, 3.5]) body.rect(bx, -3.5, 1.6, 7).fill({ color: 0x2e3b24, alpha: 0.75 });
    body.circle(6.2, -0.7, 0.95).fill({ color: 0x141612 });
    tail.moveTo(0, 0).lineTo(-5.5, -3.8).lineTo(-4.2, 0).lineTo(-5.5, 3.8).closePath().fill({ color: 0x9aa454 });
  } else if (kind === 'lanternfish') {
    // Abyssal Lanternfish: sleek deep-slate body with warm-gold bioluminescent photophore dots.
    body.ellipse(0, 0, 8, 3.0).fill({ color: 0x2c3c48 });
    body.ellipse(0.5, -1.2, 6, 1.2).fill({ color: 0x4c6878, alpha: 0.65 });
    for (const px of [-4, -1.5, 1, 3.5]) body.circle(px, 1.4, 0.95).fill({ color: 0xffd878, alpha: 0.95 });
    body.circle(5.2, -0.4, 1.0).fill({ color: 0xffe8a0, alpha: 0.9 });
    tail.moveTo(0, 0).lineTo(-4.8, -3.0).lineTo(-3.6, 0).lineTo(-4.8, 3.0).closePath().fill({ color: 0x486272 });
  } else {
    body.ellipse(0, 0, 9, 3.4).fill({ color: 0xb9c4c2 });
    body.ellipse(1, 1.4, 7, 1.6).fill({ color: 0xe6ece6, alpha: 0.8 });
    body.ellipse(0, -1.6, 7.5, 1.4).fill({ color: 0x6f7f84, alpha: 0.8 });
    body.rect(1.5, -3.2, 2.2, 6.4).fill({ color: 0x2a3236, alpha: 0.85 });
    body.circle(6, -0.6, 0.9).fill({ color: 0x141414 });
    tail.moveTo(0, 0).lineTo(-5, -3.4).lineTo(-4, 0).lineTo(-5, 3.4).closePath().fill({ color: 0xc9b46a });
  }
  tail.x = -8;
  g.addChild(tail, body);
  return { g, tail };
}

export class School {
  readonly view = new Container();
  /** Optional soft school-level bioluminescent halo (drawn in glowCam). */
  readonly glow?: Container;
  /** Optional single cheap light per school (never per fish). */
  readonly light?: Light;
  /** Middle of the school, for the scanner. */
  cx: number;
  cy: number;
  private tx = 0;
  private ty = 0;
  private retarget = 0;
  private fish: Fish[] = [];
  private readonly flow = { x: 0, y: 0, silt: 0, energy: 0 };
  private wakeDelay = 0;
  private readonly lightBaseIntensity: number;
  private readonly glowPhase: number;
  private readonly halo?: Graphics;

  constructor(
    count: number,
    private readonly area: { x0: number; x1: number; y0: number; y1: number },
    private readonly living = false,
    private readonly random = rand,
    visualSize = 1,
    private readonly species: AmbientSpecies = 'silverbar',
    lightCfg?: SchoolLightConfig,
  ) {
    this.cx = (area.x0 + area.x1) / 2;
    this.cy = (area.y0 + area.y1) / 2;
    this.glowPhase = this.random() * Math.PI * 2;
    this.lightBaseIntensity = lightCfg?.intensity ?? 0.95;
    if (this.species === 'fangfish') {
      // One cheap local pale-lime/warm-white light + subtle halo per school (never per fish, never cyan/violet/magenta).
      this.light = {
        x: this.cx,
        y: this.cy,
        radius: lightCfg?.radius ?? 290,
        intensity: this.lightBaseIntensity,
        color: [0.85, 0.92, 0.70],
        haze: lightCfg?.haze ?? 0.01,
      };
      this.glow = new Container();
      const halo = new Graphics();
      halo.circle(0, 0, 118).fill(softGlowFill(0xdcecb6, 0.14));
      halo.position.set(this.cx, this.cy);
      this.halo = halo;
      this.glow.addChild(halo);
    }
    this.pickTarget();
    const useSilverbarRig = living && this.species === 'silverbar';
    for (let i = 0; i < count; i++) {
      const drawn = useSilverbarRig ? { g: new Container(), tail: undefined, isJelly: false, isFangfish: false, fallback: undefined } : drawFish(this.species);
      const { g, tail, isJelly, isFangfish, fallback } = drawn;
      const a = this.random() * Math.PI * 2;
      const r = Math.sqrt(this.random());
      const size = (0.85 + this.random() * 0.35) * visualSize;
      const spreadX = isJelly ? 95 : isFangfish ? 86 : 70;
      const spreadY = isJelly ? 52 : isFangfish ? 46 : 34;
      let sprite3d: Sprite | undefined;
      if (isFangfish) {
        sprite3d = new Sprite(Texture.EMPTY);
        sprite3d.anchor.set(0.5);
        sprite3d.visible = false;
        g.addChild(sprite3d);
      }
      const f: Fish = {
        g,
        fallback,
        sprite3d,
        tail,
        isJelly,
        isFangfish,
        slot: i,
        mirror: 1,
        baseScale: size,
        ox: Math.cos(a) * r * spreadX,
        oy: Math.sin(a) * r * spreadY,
        x: this.cx,
        y: this.cy,
        vx: 0,
        vy: 0,
        phase: this.random() * 10,
        face: 1,
      };
      f.x += f.ox;
      f.y += f.oy;
      // Ensure no fish or jelly ever spawns stuck inside solid rock.
      for (let tries = 0; tries < 24 && isSolid(f.x, f.y); tries++) {
        f.y = Math.max(40, f.y - 20);
      }
      g.scale.set(size);
      if (useSilverbarRig) f.silverbar = new Silverbar(g, f.phase, size);
      this.view.addChild(g);
      this.fish.push(f);
    }
  }

  private pickTarget(): void {
    const a = this.area;
    for (let i = 0; i < 12; i++) {
      this.tx = a.x0 + this.random() * (a.x1 - a.x0);
      this.ty = a.y0 + this.random() * (a.y1 - a.y0);
      if (!isSolid(this.tx, this.ty) && !isSolid(this.tx, this.ty + 36) && !isSolid(this.tx, this.ty - 36)) break;
    }
    this.retarget = 6 + this.random() * 6;
  }

  /** Number of fish currently rendering 3D vs 2D fallback (diagnostic). */
  get count(): number {
    return this.fish.length;
  }

  update(
    dt: number,
    time: number,
    diverX: number,
    diverY: number,
    viewX0: number,
    viewX1: number,
    water?: WaterMotion,
    viewY0?: number,
    viewY1?: number,
  ): void {
    // The school drifts slowly towards its current target.
    this.retarget -= dt;
    const dx = this.tx - this.cx;
    const dy = this.ty - this.cy;
    const d = Math.hypot(dx, dy);
    if (d < 30 || this.retarget <= 0) this.pickTarget();
    const driftX = this.species === 'fangfish' ? 28 : 38;
    const driftY = this.species === 'fangfish' ? 18 : 22;
    this.cx += (dx / (d || 1)) * driftX * dt;
    this.cy += (dy / (d || 1)) * driftY * dt;
    const heading = Math.sign(dx) || 1;

    const visX = this.cx > viewX0 - 340 && this.cx < viewX1 + 340;
    const visY = viewY0 === undefined || viewY1 === undefined || (this.cy > viewY0 - 340 && this.cy < viewY1 + 340);
    const visible = visX && visY;
    this.view.visible = visible;
    if (this.glow) this.glow.visible = visible;
    if (this.species === 'fangfish' && visible) fangfishPool.tick(dt, time);
    const waterY = this.living && visible && water ? water.sample(this.cx, this.cy, this.flow).y : 0;
    this.wakeDelay = Math.max(0, this.wakeDelay - dt);

    let sumX = 0;
    let sumY = 0;

    for (const f of this.fish) {
      // Each fish wants to be at its place in the school, plus a slow wobble.
      const wx = this.cx + f.ox + Math.sin(time * 0.7 + f.phase) * 14;
      const wy = this.cy + f.oy + Math.sin(time * 0.9 + f.phase * 1.7) * 8;
      let ax = (wx - f.x) * 1.4;
      let ay = (wy - f.y) * 1.4;
      // Dynamic reactive behavior around Kestrel:
      // - Close range (< 95): part smoothly around her in a shimmering bait-ball split.
      // - Mid range (95..265): curiously swirl and school gracefully around her flank!
      const fx = f.x - diverX;
      const fy = f.y - diverY;
      const fd = Math.hypot(fx, fy);
      // Fast passes part the school ahead of the visor. Fish behind the
      // swimmer can already regroup. Keep the usual orbit at cruising speed.
      const bow = water?.bow;
      const rush = bow && bow.power > 0.42 && fd < 200
        ? (bow.power - 0.42) / 0.58 * Math.min(1, Math.max(0, (fx * bow.dx + fy * bow.dy) / 64)) : 0;
      const closeR = f.isJelly ? 120 : 95 + 92 * rush;
      if (fd < closeR) {
        const k = (1 - fd / closeR) * (f.isJelly ? 460 : 880);
        if (bow && rush && !f.isJelly) {
          const side = Math.sign(fy * bow.dx - fx * bow.dy) || 1;
          ax -= bow.dy * side * k * rush;
          ay += bow.dx * side * k * rush;
        }
        ax += (fx / (fd || 1)) * k;
        ay += (fy / (fd || 1)) * k;
      } else if (fd < 265 && !f.isJelly) {
        const ux = fx / (fd || 1);
        const uy = fy / (fd || 1);
        const orbitPull = (1 - fd / 265) * 145;
        // Swirl tangentially around Kestrel + gently hold a comfortable ~125px companion ring.
        const swirlDir = (f.phase % 2) > 1 ? 1 : -1;
        ax += (-uy * swirlDir * 1.15 + (125 - fd) * 0.008 * ux) * orbitPull;
        ay += (ux * swirlDir * 0.85 + (125 - fd) * 0.008 * uy) * orbitPull;
      }
      f.vx += ax * dt;
      f.vy += ay * dt;
      const sp = Math.hypot(f.vx, f.vy);
      const max = f.isJelly ? (fd < 120 ? 120 : 55) : fd < 105 ? 250 : fd < 265 ? 145 : 92;
      if (sp > max) {
        f.vx *= max / sp;
        f.vy *= max / sp;
      }
      f.vx *= 1 - Math.min(1, dt * 1.2);
      f.vy *= 1 - Math.min(1, dt * 1.2);
      const nx = f.x + f.vx * dt;
      const ny = f.y + f.vy * dt;
      if (!isSolid(nx, ny) && ny > 20) {
        f.x = nx;
        f.y = ny;
      } else if (isSolid(f.x, f.y)) {
        // If ever clipped into rock, gently lift straight up into open water.
        f.y = Math.max(30, f.y - 120 * dt);
        f.vy = -40;
      } else {
        f.vy -= 40;
      }
      sumX += f.x;
      sumY += f.y;
      if (!visible) continue;
      if (f.vx > 6) f.face = 1;
      else if (f.vx < -6) f.face = -1;
      else if (Math.abs(f.vx) < 2) f.face = heading;
      f.g.position.set(f.x, f.y);
      if (f.silverbar) {
        f.silverbar.update(f.g, dt, f.vx, f.vy, f.face, Math.min(1, sp / 130), waterY);
        if (water && !this.wakeDelay && fd < 266 && sp > 125) {
          const tip = f.silverbar.tailTip;
          water.disturb({ x: tip.x, y: tip.y, vx: -f.vx * 0.35, vy: -f.vy * 0.35, radius: 32, strength: 0.28 });
          this.wakeDelay = 0.38;
        }
      } else if (f.isFangfish) {
        f.mirror += (f.face - f.mirror) * Math.min(1, dt * 8);
        const side = f.mirror < 0 ? -1 : 1;
        const turnSquash = Math.max(0.32, Math.abs(f.mirror));
        const tex3d = f.sprite3d ? fangfishPool.texture(f.slot ?? 0) : null;
        if (f.sprite3d && tex3d) {
          if (f.sprite3d.texture !== tex3d) f.sprite3d.texture = tex3d;
          const ws = fangfishPool.worldSize;
          f.sprite3d.width = ws;
          f.sprite3d.height = ws;
          f.sprite3d.visible = true;
          if (f.fallback) f.fallback.visible = false;
        } else {
          if (f.sprite3d) f.sprite3d.visible = false;
          if (f.fallback) f.fallback.visible = true;
          if (f.tail) f.tail.rotation = Math.sin(time * (6.5 + Math.min(sp, 180) * 0.045) + f.phase) * 0.36;
        }
        f.g.scale.set(f.baseScale * side * turnSquash, f.baseScale);
        f.g.rotation = Math.atan2(f.vy, Math.abs(f.vx) + 18) * 0.55 * side;
      } else if (f.isJelly && f.tail) {
        const pulse = Math.sin(time * 2.8 + f.phase);
        f.g.scale.set(f.baseScale * (1 + pulse * 0.10), f.baseScale * (1 - pulse * 0.08));
        f.g.rotation = Math.max(-0.35, Math.min(0.35, f.vx * 0.005));
        f.tail.scale.y = 0.88 + 0.16 * Math.sin(time * 2.8 + f.phase - 0.7);
      } else if (f.tail) {
        f.g.scale.set(f.baseScale * f.face, f.baseScale);
        f.g.rotation = Math.atan2(f.vy, Math.abs(f.vx) + 15) * 0.6 * f.face;
        f.tail.rotation = Math.sin(time * (8 + Math.min(sp, 200) * 0.06) + f.phase) * 0.4;
      }
    }
    // Keep the single school-level bioluminescent light & halo centered on the living shoal.
    if (this.light) {
      const n = this.fish.length || 1;
      const lx = sumX / n;
      const ly = sumY / n;
      const breath = 0.93 + 0.07 * Math.sin(time * 1.15 + this.glowPhase);
      this.light.x = lx;
      this.light.y = ly;
      this.light.intensity = this.lightBaseIntensity * breath;
      if (this.halo) {
        this.halo.position.set(lx, ly);
        this.halo.scale.set(0.95 + 0.06 * breath);
      }
    }
  }
}
