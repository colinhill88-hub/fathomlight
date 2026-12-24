import { Container, Graphics, Sprite } from 'pixi.js';
import type { Light } from '../fx/lighting';
import { getPropArt } from '../art/propArt';
import { isSolid } from './terrain';

/**
 * After milestone 12: the moving parts of the new suit attachments and sub
 * modules, drawn and timed in one place:
 *  - flares from the flare launcher: they fly ahead, sink, land and burn for
 *    90 s, each with its own warm red light;
 *  - marks for the Echo visor (lime) and the sonar dome (teal), drawn on top
 *    of everything so they show through rock;
 *  - the tractor beam, and sparks from the drill nose.
 */

interface Flare {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  life: number;
  landed: boolean;
  light: Light;
}

export const FLARE_SECONDS = 90;

export class GearFx {
  /** Shining parts (drawn unlit). */
  readonly emissive = new Container();
  /** Marks drawn over everything, after the post pass. */
  readonly overlay = new Container();
  readonly lights: Light[] = [];
  private flares: Flare[] = [];
  private flareSprites = new Map<Flare, Sprite>();
  private sparks: { x: number; y: number; vx: number; vy: number; t: number }[] = [];
  private fx = new Graphics();
  private marks = new Graphics();

  constructor() {
    this.emissive.addChild(this.fx);
    this.overlay.addChild(this.marks);
  }

  fireFlare(x: number, y: number, face: number): void {
    const light: Light = { x, y, radius: 470, intensity: 0, color: [1, 0.42, 0.28], haze: 0.35 };
    this.flares.push({ x, y, vx: face * 560, vy: -90, rot: face > 0 ? -0.2 : Math.PI + 0.2, spin: face * (7 + Math.random() * 4), life: FLARE_SECONDS, landed: false, light });
    this.lights.push(light);
    // At most six burn at once: the oldest goes out.
    while (this.flares.length > 6) this.dropFlare(this.flares[0]);
  }

  private dropFlare(f: Flare): void {
    this.flares = this.flares.filter((q) => q !== f);
    const i = this.lights.indexOf(f.light);
    if (i >= 0) this.lights.splice(i, 1);
    const sp = this.flareSprites.get(f);
    if (sp) {
      sp.destroy();
      this.flareSprites.delete(f);
    }
  }

  /** Sparks where the drill bites (call each frame while drilling). */
  drillSparks(x: number, y: number): void {
    for (let i = 0; i < 2; i++) this.sparks.push({ x, y, vx: (Math.random() - 0.5) * 320, vy: -Math.random() * 220, t: 0 });
  }

  /**
   * marks: points to flag (Echo visor lime, sonar dome teal). beam: the
   * tractor beam from the sub's chin to a material, or null.
   */
  update(dt: number, time: number, marks: { x: number; y: number; teal?: boolean; young?: boolean }[], beam: { x0: number; y0: number; x1: number; y1: number } | null, zoom: number): void {
    const g = this.fx.clear();
    const flareTex = getPropArt().kestrel.flare;
    for (const f of [...this.flares]) {
      f.life -= dt;
      if (f.life <= 0) {
        this.dropFlare(f);
        continue;
      }
      if (!f.landed) {
        f.vx *= Math.exp(-1.6 * dt);
        f.vy += 260 * dt;
        f.vy *= Math.exp(-0.8 * dt);
        f.rot += f.spin * dt;
        f.spin *= Math.exp(-1.2 * dt);
        const nx = f.x + f.vx * dt;
        const ny = f.y + f.vy * dt;
        if (isSolid(nx, ny + 4)) {
          f.landed = true;
          f.vx = f.vy = 0;
          f.rot = -0.18 + ((f.x % 7) - 3) * 0.08;
        } else {
          f.x = nx;
          f.y = ny;
        }
      }
      const fade = Math.min(1, f.life / 6) * Math.min(1, (FLARE_SECONDS - f.life) / 0.3);
      const flick = 0.85 + 0.15 * Math.sin(time * 23 + f.x) + 0.08 * Math.sin(time * 41);
      const tipX = f.x + Math.cos(f.rot) * 9;
      const tipY = f.y + Math.sin(f.rot) * 9;
      f.light.x = tipX;
      f.light.y = tipY - 6;
      f.light.intensity = 1.5 * fade * flick;

      // Painted vintage red-and-brass flare canister (or procedural fallback).
      if (flareTex) {
        let sp = this.flareSprites.get(f);
        if (!sp) {
          sp = new Sprite(flareTex);
          sp.anchor.set(0.5, 0.5);
          this.emissive.addChildAt(sp, 0);
          this.flareSprites.set(f, sp);
        }
        sp.scale.set(22 / Math.max(1, flareTex.width));
        sp.position.set(f.x, f.y);
        sp.rotation = f.rot;
        sp.alpha = Math.min(1, fade * 1.4);
      } else {
        g.roundRect(f.x - 7, f.y - 2.5, 14, 5, 2).fill({ color: 0x8a2a20 });
      }

      // Multi-layered burning magnesium flame + crisp star-glint rays at the nozzle tip.
      g.circle(tipX, tipY, 13 * flick).fill({ color: 0xff4c2c, alpha: 0.28 * fade });
      g.circle(tipX, tipY, 7.5 * flick).fill({ color: 0xff8244, alpha: 0.52 * fade });
      g.circle(tipX, tipY, 3.6 * flick).fill({ color: 0xfff5d8, alpha: 0.96 * fade });
      const ray = 7.5 * flick;
      for (let i = 0; i < 4; i++) {
        const a = f.rot + i * (Math.PI / 4) + Math.sin(time * 19 + i) * 0.15;
        g.moveTo(tipX - Math.cos(a) * ray, tipY - Math.sin(a) * ray)
          .lineTo(tipX + Math.cos(a) * ray, tipY + Math.sin(a) * ray)
          .stroke({ color: 0xffe4a8, width: 1.1, alpha: 0.55 * fade, cap: 'round' });
      }

      // Crackling ember sparks + rising sizzle bubble column.
      for (let k = 0; k < 4; k++) {
        const u = ((time * 2.2 + k * 0.27 + f.x * 0.03) % 1);
        const sa = -Math.PI / 2 + Math.sin(k * 2.3 + time * 5) * 0.9;
        const sx = tipX + Math.cos(sa) * u * 16;
        const sy = tipY + Math.sin(sa) * u * 18;
        g.circle(sx, sy, 1.3 * (1 - u * 0.5)).fill({ color: k % 2 === 0 ? 0xffe898 : 0xff7640, alpha: (1 - u) * 0.85 * fade });
      }
      const nBub = f.landed ? 5 : 3;
      for (let k = 0; k < nBub; k++) {
        const u = ((time * 0.72 + k / nBub) % 1);
        const bx = tipX + Math.sin(time * 3.4 + k * 1.9) * (3 + u * 5);
        const by = tipY - 6 - u * (f.landed ? 54 : 26);
        g.circle(bx, by, 1.2 + u * 1.1).stroke({ color: 0xffe0c4, width: 0.9, alpha: (1 - u) * 0.52 * fade });
      }
    }
    for (const sp of [...this.sparks]) {
      sp.t += dt;
      sp.vy += 500 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      g.circle(sp.x, sp.y, 1.6).fill({ color: 0xffd080, alpha: Math.max(0, 1 - sp.t / 0.5) });
      if (sp.t > 0.5) this.sparks = this.sparks.filter((q) => q !== sp);
    }
    if (beam) {
      const w = 6 + 2 * Math.sin(time * 9);
      g.moveTo(beam.x0, beam.y0).lineTo(beam.x1, beam.y1).stroke({ color: 0xc6f03a, width: w, alpha: 0.25 });
      g.moveTo(beam.x0, beam.y0).lineTo(beam.x1, beam.y1).stroke({ color: 0xf0ffc0, width: 1.6, alpha: 0.8 });
      g.circle(beam.x1, beam.y1, 14 + 4 * Math.sin(time * 7)).stroke({ color: 0xc6f03a, width: 2, alpha: 0.7 });
    }
    // Marks: small diamonds that keep a steady size on screen.
    const m = this.marks.clear();
    const s = 6 / Math.max(0.2, zoom);
    const pulse = 0.75 + 0.25 * Math.sin(time * 3);
    for (const p of marks) {
      const col = p.teal ? 0x5fe0ff : p.young ? 0xffd890 : 0xc6f03a;
      m.poly([p.x, p.y - s, p.x + s, p.y, p.x, p.y + s, p.x - s, p.y]).stroke({ color: col, width: 1.6 / Math.max(0.2, zoom), alpha: 0.85 * pulse });
      m.circle(p.x, p.y, s * 0.25).fill({ color: col, alpha: 0.9 });
    }
  }

  /** Flares burning now (for the HUD). */
  get burning(): number {
    return this.flares.length;
  }
}
