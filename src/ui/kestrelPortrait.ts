import type { JarLook, KitLook } from '../actors/diver';
import { Kestrel3D, type Kestrel3DPose, type Kestrel3DSide, type KestrelSpot } from '../actors/kestrel3d';
import type { KitPart } from '../actors/walker';
import type { Portrait } from './kitPortrait';

/*
 * The Field kit's portrait: the same 3D Kestrel the game draws, wearing exactly what the save has.
 *
 * Pointing at a card (hover, tap or the gamepad) picks out that one piece of him: he turns to show it, the
 * view moves closer, everything else goes into shade and the piece glows gold. Dragging turns him by hand.
 *
 * It borrows the game's own WebGL context (kestrel3d.ts) and draws into a plain canvas, only while the
 * Field kit is open and the world behind it stands still.
 */

interface Look {
  /** What to light: '' is Kestrel himself. */
  tags: readonly string[];
  /** The side it is seen best from (radians; 0 is his face, positive his left side, pi his back). */
  yaw: number;
  zoom: number;
  spot: KestrelSpot;
  /** How far he holds his arms out, so they don't cover it. */
  arms?: number;
}
/** Model space: x to his right, y up, z forward. */
const at = (joint: KestrelSpot['joint'], x: number, y: number, z: number): KestrelSpot => ({ joint, at: [x, y, z] });
const deg = Math.PI / 180;

const LOOKS: Record<KitPart, Look> = {
  suit: { tags: ['Gear_PSuit1', 'Gear_PSuit2'], yaw: 32 * deg, zoom: 1.05, spot: at('Hips', 0, 0.78, 0) },
  tanks: { tags: ['Gear_Tank0', 'Gear_Tank1', 'Gear_Tank2', 'Gear_Tank3', 'Gear_Tank4'], yaw: 152 * deg, zoom: 1.55, spot: at('Chest', 0, 0.98, -0.25) },
  harpoon: { tags: ['Gear_Spear'], yaw: 172 * deg, zoom: 1.4, spot: at('Chest', 0, 1.04, -0.36) },
  thruster: { tags: ['Gear_Thruster1', 'Gear_Thruster2', 'Gear_Dash'], yaw: 146 * deg, zoom: 1.75, spot: at('Hips', 0, 0.71, -0.2), arms: 0.3 },
  light: { tags: ['Gear_Lamp', 'Gear_Light'], yaw: -14 * deg, zoom: 2, spot: at('Chest', 0.13, 1.17, 0.2) },
  boots: { tags: ['Gear_Boots'], yaw: 38 * deg, zoom: 1.9, spot: at('Hips', 0, 0.2, 0.04) },
  visor: { tags: ['Gear_Visor'], yaw: 16 * deg, zoom: 1.9, spot: at('Head', 0, 1.42, 0.2) },
  cowl: { tags: ['Gear_Cowl'], yaw: 66 * deg, zoom: 1.55, spot: at('Head', 0, 1.33, 0) },
  flare: { tags: ['Gear_Flare'], yaw: -58 * deg, zoom: 2, spot: at('ForeR', 0.4, 0.74, 0.03) },
  dart: { tags: ['Gear_Dart'], yaw: -78 * deg, zoom: 2, spot: at('ForeR', 0.38, 0.79, 0.02) },
  jar: { tags: ['Gear_Jar', 'Gear_JarPet'], yaw: 38 * deg, zoom: 1.95, spot: at('Hips', -0.2, 0.67, 0.18), arms: 0.24 },
  satchel: { tags: ['Gear_Satchel'], yaw: -112 * deg, zoom: 1.9, spot: at('Hips', 0.25, 0.68, -0.04), arms: 0.34 },
  resonator: { tags: ['Gear_Resonator'], yaw: 142 * deg, zoom: 1.5, spot: at('Chest', -0.05, 1.22, -0.38) },
  rivet: { tags: ['Gear_Net1', 'Gear_Net2', 'Gear_Guard'], yaw: 78 * deg, zoom: 1.95, spot: at('ForeL', -0.41, 0.77, 0.02) },
  cutter: { tags: ['Gear_Cutter'], yaw: 70 * deg, zoom: 1.85, spot: at('LegL', -0.22, 0.54, 0.01), arms: 0.42 },
  sonar: { tags: ['Gear_Sonar'], yaw: -34 * deg, zoom: 1.95, spot: at('Hips', 0.19, 0.7, 0.16), arms: 0.24 },
};
const WHOLE: KestrelSpot = at('Hips', 0, 0.8, 0);
/** Standing at ease, turned a little to his right. */
const REST_YAW = 34 * deg;
/** Half the height of the view when all of him is in it (the model is 1.48 units tall). */
const HALF = 0.86;

const TURN = Math.PI * 2;
/** The nearest turn to `a` that faces the way `to` does. */
const nearest = (a: number, to: number): number => to + Math.round((a - to) / TURN) * TURN;

export class KestrelPortrait implements Portrait {
  readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private readonly model = new Kestrel3D();
  private readonly still = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  private kit: KitLook | null = null;
  private jar: JarLook | null = null;
  private part: KitPart | null = null;
  private lit: ReadonlySet<string> | null = null;
  private raf = 0;
  private last = 0;
  private time = 0;
  private yaw = REST_YAW;
  private yawTo = REST_YAW;
  private zoom = 1;
  private shade = 0;
  private arms = 0.16;
  private centre: [number, number, number] | null = null;
  /** Seconds until he turns right round once, so his back shows too. */
  private turnIn = 7;
  private drag: { id: number; x: number } | null = null;

  constructor() {
    this.canvas.className = 'fk-rig';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', "Kestrel, wearing the kit you've found");
    this.canvas.addEventListener('pointerdown', (e) => {
      this.drag = { id: e.pointerId, x: e.clientX };
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.drag?.id !== e.pointerId) return;
      this.yaw = this.yawTo = this.yaw + (e.clientX - this.drag.x) * 0.012;
      this.drag.x = e.clientX;
      this.turnIn = 12;
    });
    const drop = (e: PointerEvent) => {
      if (this.drag?.id === e.pointerId) this.drag = null;
    };
    this.canvas.addEventListener('pointerup', drop);
    this.canvas.addEventListener('pointercancel', drop);
  }

  setKit(kit: KitLook, jar: JarLook | null): void {
    this.kit = kit;
    this.jar = jar;
    this.choose();
  }

  highlight(part: KitPart | null): void {
    if (part === this.part) return;
    this.part = part;
    this.choose();
    this.yawTo = nearest(this.yaw, part ? LOOKS[part].yaw : REST_YAW);
    this.turnIn = 7;
  }

  private choose(): void {
    // With no pressure suit the card is about the suit he stands in.
    if (this.part) this.lit = new Set(this.part === 'suit' && !this.kit?.psuit ? [''] : LOOKS[this.part].tags);
  }

  show(): void {
    if (this.raf) return;
    this.last = performance.now();
    this.yaw = this.yawTo = REST_YAW;
    this.turnIn = 7;
    this.drag = null;
    const step = (now: number) => {
      this.raf = requestAnimationFrame(step);
      this.frame(Math.min(0.05, Math.max(0, now - this.last) / 1000));
      this.last = now;
    };
    this.raf = requestAnimationFrame(step);
  }

  hide(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Fit the canvas to its frame, in real pixels. Returns their size, or null while it isn't laid out. */
  private fit(): { w: number; h: number } | null {
    const box = this.canvas.parentElement?.getBoundingClientRect();
    if (!box || box.width < 10) return null;
    const css = Math.round(Math.min(box.width * 1.25, Number.parseFloat(getComputedStyle(this.canvas).maxHeight) || 300));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(box.width * dpr);
    const h = Math.round(css * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.canvas.style.width = `${Math.round(box.width)}px`;
      this.canvas.style.height = `${css}px`;
    }
    return { w, h };
  }

  private frame(dt: number): void {
    const size = this.fit();
    if (!size || !this.kit) return;
    this.time += dt;
    const look = this.part ? LOOKS[this.part] : null;
    this.turnIn -= dt;
    if (!look && !this.drag && this.turnIn <= 0 && !this.still?.matches) {
      this.yawTo += TURN;
      this.turnIn = 16;
    }
    // Quick to what is asked for, slow when he turns round of his own accord.
    const ease = (rate: number) => (this.still?.matches ? 1 : 1 - Math.exp(-rate * dt));
    const far = this.yawTo - this.yaw;
    this.yaw += look || Math.abs(far) < 0.6 ? far * ease(8) : Math.sign(far) * Math.min(Math.abs(far), dt * 1.1);
    this.zoom += ((look?.zoom ?? 1) - this.zoom) * ease(7);
    this.shade += ((look ? 1 : 0) - this.shade) * ease(look ? 9 : 6);
    this.arms += ((look?.arms ?? 0.16) - this.arms) * ease(7);

    const { ctx } = this;
    ctx.clearRect(0, 0, size.w, size.h);
    this.model.portrait(ctx, size.w / 2, size.h / 2, Math.max(size.w, size.h), dt, this.pose(), () => {
      const want = this.model.spot(look?.spot ?? WHOLE);
      const c = (this.centre ??= want);
      const k = ease(7);
      for (let i = 0; i < 3; i++) c[i] += (want[i] - c[i]) * k;
      return {
        yaw: this.yaw,
        half: HALF / this.zoom,
        centre: c,
        lit: look || this.shade > 0.02 ? this.lit : null,
        // The suit goes all the way round him: its far side stays hidden.
        ghost: this.part === 'suit' ? 0 : 0.4,
        shade: this.shade,
        pulse: 0.5 + 0.5 * Math.sin(this.time * 4.2),
      };
    });
  }

  /** Standing at ease and breathing. */
  private pose(): Kestrel3DPose {
    const breath = Math.sin(this.time * 1.5);
    const side = (k: number): Kestrel3DSide => ({
      hip: 0, knee: 0, ankle: 0, fin: 0, shoulder: -0.05 + 0.02 * breath * k, elbow: -0.2 - 0.015 * breath, wrist: -0.05, flare: this.arms + 0.01 * breath,
    });
    return {
      mode: 'walk', face: 1, size: 186, x: 0, y: 0, anchor: 'hips', body: 0, lean: 0,
      spine: 0.006 * breath, chest: -0.012 * breath, head: 0.01 + 0.02 * Math.sin(this.time * 0.7),
      near: side(1), far: side(-1), time: this.time, kit: this.kit ?? undefined, jarred: !!this.jar,
    };
  }
}
