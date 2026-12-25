import { Container, Graphics } from 'pixi.js';
import { Critter } from './critters';
import { MAX_RIDERS } from '../game/riders';
import type { CreatureData } from '../game/state';
import { traitsOf } from '../game/traits';

/**
 * The creatures riding in KS-1, each at its own porthole along her side (the rules: src/game/riders.ts).
 * Local space is KS-1's own, at her usual size, +x the bow: the ports match PORTS in scripts/build_ks1_hd.py. They are the
 * same rigs that swim in the tanks, so they need no drawing or WebGL context of their own.
 */
const PORTS = [
  { x: -15, y: -10 },
  { x: -54, y: -10 },
];
const R = 17;

interface Seat {
  key: string;
  critter: Critter | null;
  /** Lit parts: the cabin behind, the rider, the glass and its brass ring. */
  body: Container;
  hold: Container;
  /** The rider's own lights, clipped to the same glass. */
  shine: Container;
  lamp: Graphics;
}

function clip(): Graphics {
  return new Graphics().circle(0, 0, R - 1).fill({ color: 0xffffff });
}

function seat(): Seat {
  const body = new Container();
  const back = new Graphics();
  back.circle(0, 0, R).fill({ color: 0x122326 });
  back.ellipse(0, 4, R * 0.8, R * 0.6).fill({ color: 0x5a5034, alpha: 0.55 });
  const hold = new Container();
  const mask = clip();
  hold.mask = mask;
  const glass = new Graphics();
  glass.moveTo(-R * 0.68, -R * 0.15).quadraticCurveTo(-R * 0.55, -R * 0.62, -R * 0.05, -R * 0.72).stroke({ color: 0xffffff, width: 2, alpha: 0.3, cap: 'round' });
  glass.circle(0, 0, R + 0.6).stroke({ color: 0x6c5324, width: 3.6 });
  glass.circle(0, 0, R + 0.2).stroke({ color: 0xd0aa58, width: 1.6 });
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    glass.circle(Math.cos(a) * (R + 0.6), Math.sin(a) * (R + 0.6), 0.9).fill({ color: 0xf0d890 });
  }
  body.addChild(back, mask, hold, glass);
  const shine = new Container();
  const shineMask = clip();
  shine.mask = shineMask;
  shine.addChild(shineMask);
  const lamp = new Graphics();
  for (const [r, a] of [[R * 1.9, 0.12], [R * 1.25, 0.18], [R * 0.7, 0.3]]) lamp.circle(0, 0, r).fill({ color: 0xffc070, alpha: a });
  lamp.visible = false;
  return { key: '', critter: null, body, hold, shine, lamp };
}

export class RiderView {
  readonly view = new Container();
  readonly emissive = new Container();
  readonly glow = new Container();
  private seats: Seat[] = [];

  /**
   * face: -1..1, passing through a thin edge-on as she turns. lantern: the riding shrimp is lighting the water.
   */
  update(dt: number, time: number, riders: CreatureData[], face: number, pitch: number, lantern = false): void {
    for (const layer of [this.view, this.emissive, this.glow]) layer.visible = riders.length > 0;
    for (let i = 0; i < MAX_RIDERS; i++) {
      const c = riders[i];
      let s = this.seats[i];
      if (!s) {
        if (!c) continue;
        s = this.seats[i] = seat();
        this.view.addChild(s.body);
        this.emissive.addChild(s.shine);
        this.glow.addChild(s.lamp);
      }
      const key = c ? `${c.id}:${c.species}` : '';
      if (key !== s.key) {
        s.key = key;
        s.critter?.destroy();
        s.critter = c ? new Critter(c.species, 'grown', c.id, traitsOf(c), true) : null;
        if (s.critter) {
          s.hold.addChild(s.critter.view);
          s.shine.addChild(s.critter.emissive);
        }
      }
      s.body.visible = s.shine.visible = !!c;
      s.lamp.visible = !!c && lantern && c.species === 'shrimp';
      if (!c || !s.critter) continue;
      const sign = Math.sign(face) || 1;
      const tilt = pitch * sign;
      const px = PORTS[i].x * face;
      const py = PORTS[i].y;
      const x = px * Math.cos(tilt) - py * Math.sin(tilt);
      const y = px * Math.sin(tilt) + py * Math.cos(tilt);
      for (const part of [s.body, s.shine, s.lamp]) {
        part.position.set(x, y);
        part.rotation = tilt;
        part.scale.set(Math.max(0.12, Math.abs(face)), 1);
      }
      const bob = Math.sin(time * 1.7 + i * 2.4) * 1.3;
      s.critter.update(dt, time + i * 3, 0, bob, sign * 14, 0, { vigour: 1, size: 2 });
      s.critter.fitInHabitat({ x: -R * 1.1, y: -R * 1.1 + bob, w: R * 2.2, h: R * 2.2 }, 0);
    }
  }
}
