import { Container } from 'pixi.js';
import { Critter } from './critters';
import type { PointLight } from '../world/scenery';
import { SPECIES_GLOW } from '../game/choirSong';
import { HUM_STEP, humPhrase, type HumNote } from '../game/hum';
import type { CreatureData } from '../game/state';
import { RADIANT_LIGHT, traitsOf } from '../game/traits';
import { isSolid } from '../world/terrain';

/**
 * Milestone 9 and P28b: a grown creature that trusts Kestrel leaves the
 * specimen jar and swims beside him (game/companions.ts says who), humming its
 * pattern now and then with a pulse of light. A glowfin's glow gets through the
 * lightless water under the kelp caves' junction, where even the dive light
 * dies; the others give a small light of their own.
 */
export const ESCORT_RADIUS = 340;
/** Seconds between a companion's hums. */
const HUM_EVERY = 17;

export class Escort {
  readonly view = new Container();
  readonly emissive = new Container();
  readonly glow = new Container();
  readonly light: PointLight = { x: 0, y: 0, radius: ESCORT_RADIUS, intensity: 0, color: [1, 0.92, 0.62] };
  private critter: Critter | null = null;
  private key = '';
  private glowfin = false;
  private phrase: HumNote[] = [];
  /** Seconds into its phrase, or negative: seconds until the next one. */
  private hum = -5;
  private next = 0;
  private pulse = 0;
  /** Plays one note of its phrase. */
  onHum: (note: HumNote) => void = () => {};
  x = 0;
  y = 0;
  private vx = 0;
  private vy = 0;
  private fade = 0;

  constructor(private readonly living = false) {}

  /** Is a creature out with the diver? */
  get active(): boolean {
    return !!this.critter;
  }

  /** Swim with this creature, or with none. */
  sync(c: CreatureData | null, diverX: number, diverY: number): void {
    const key = c ? `${c.id}` : '';
    if (key === this.key) return;
    this.key = key;
    this.critter?.destroy();
    this.critter = null;
    if (!c) return;
    const traits = traitsOf(c);
    this.glowfin = c.species === 'glowfin';
    this.phrase = humPhrase(c.species, traits.pattern);
    this.hum = -5;
    this.next = 0;
    this.critter = new Critter(c.species, 'grown', c.id, traits, this.living);
    this.view.addChild(this.critter.view);
    this.emissive.addChild(this.critter.emissive);
    this.glow.addChild(this.critter.glow);
    this.light.radius = ESCORT_RADIUS * (this.glowfin ? 1 : 0.6) * (traits.radiant ? RADIANT_LIGHT : 1);
    const glow = SPECIES_GLOW[c.species];
    this.light.color = [(glow >> 16) / 255, ((glow >> 8) & 255) / 255, (glow & 255) / 255];
    this.x = diverX;
    this.y = diverY - 20;
    this.vx = this.vy = 0;
    this.fade = 0;
  }

  /** How far its light reaches into lightless water (0 unless a glowfin is out). */
  get reach(): number {
    return this.critter && this.glowfin ? this.light.radius * this.fade : 0;
  }

  /** Hum now, without waiting its turn. */
  sing(): void {
    this.hum = 0;
    this.next = 0;
  }

  update(dt: number, time: number, diverX: number, diverY: number, face: number, show: boolean): void {
    const c = this.critter;
    this.fade += ((c && show ? 1 : 0) - this.fade) * Math.min(1, dt * 2.5);
    this.pulse = Math.max(0, this.pulse - dt * 1.6);
    this.light.intensity = (this.glowfin ? 1.35 : 0.6) * this.fade * (1 + 0.45 * this.pulse);
    if (!c) return;
    c.setVisible(show);
    if (show) this.hum += dt;
    while (this.next < this.phrase.length && this.hum >= (this.phrase[this.next].step - this.phrase[0].step) * HUM_STEP) {
      this.onHum(this.phrase[this.next++]);
      this.pulse = 1;
    }
    if (this.next >= this.phrase.length && this.hum >= 0) {
      this.hum = -HUM_EVERY;
      this.next = 0;
    }
    // A lazy orbit above the diver's shoulder, clear of the drone, which keeps behind him.
    const tx = diverX + face * 8 + Math.sin(time * 0.9) * 24;
    // Under a low roof it tucks in close, so it never swims through rock.
    const up = [82, 58, 34, 14].find((h) => !isSolid(tx, diverY - h - 26)) ?? 0;
    const ty = diverY - up + Math.sin(time * 1.4 + 1) * Math.min(10, up / 4);
    // Far behind (a respawn, leaving the sub): it catches up at once.
    if (Math.hypot(tx - this.x, ty - this.y) > 500) {
      this.x = tx;
      this.y = ty;
      this.vx = this.vy = 0;
    }
    const k = 1 - Math.exp(-2.2 * dt);
    this.vx += ((tx - this.x) * 3 - this.vx) * k;
    this.vy += ((ty - this.y) * 3 - this.vy) * k;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.light.x = this.x;
    this.light.y = this.y - 8;
    c.update(dt, time, this.x, this.y, this.vx, this.vy, { vigour: 1 + 0.35 * this.pulse, sick: 0, size: 1.15 });
  }
}
