import { Assets, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { Creature3D } from './creature3d';
import { mobileProfile } from '../presets';
import { mulberry32, WORLD_SEED } from '../rng';
import { FOREST, groundY, isSolid } from '../world/terrain';
import { surfaceWave } from '../fx/surface';
import type { SurfaceMotion } from '../fx/surfaceMotion';

/**
 * Stelly, the friendly spotted male shark of the Kelp Forest.
 *
 * He roams the full length of the Kelp Forest (x ≈ 10050–14800) on long, calm paths:
 * weaving between depths and between the near and far kelp stalks, alternating glides
 * with rhythmic tail beats, and turning smoothly in 3D at the forest ends using his
 * Turn animation. He is never aggressive, never damages or blocks Kestrel or the KS-1
 * sub, and gives Kestrel a gentle, respectful swerve when he swims close.
 *
 * Every 45–90 seconds he rises to the waterline (y = 0) and cruises along it so his
 * nicked dorsal fin — and a sliver of his spotted back — breaks the surface with a
 * delicate V-wake and ripples, before diving back into the canopy.
 *
 * His 3D GLB + painted albedo texture (1024 desktop / 512 mobile) lazy-load when the
 * Kelp Forest becomes active and release when leaving, just like Trench assets.
 * When `?creatures3d=off` is active, he falls back to a baked side-view sprite.
 */

const fallbackFiles = import.meta.glob<string>('../art/creatures/stelly.webp', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

export type StellyMode = 'cruise' | 'turning' | 'rising' | 'surfacing' | 'diving';

interface WakeMark {
  x: number;
  dir: number;
  age: number;
  maxAge: number;
  spread: number;
}

interface RippleRing {
  x: number;
  r: number;
  speed: number;
  age: number;
  maxAge: number;
}

const X_MIN = FOREST.x0 + 210; // 10260: clear of East Cliff face
const X_MAX = FOREST.x1 - 240; // 14560: clear of Kelp Caves wall
const STELLY_LEN = 240; // ~3.2 m in world units (75 wu = 1 m)
const MIN_FLOOR_CLEAR = 118;
const MIN_CRUISE_Y = 175;
const SURFACE_BODY_OFFSET = 27; // rides deeper so only his nicked dorsal fin (and at most a thin sliver of back) breaks the waterline

export class Stelly {
  /** Lit body view (reparented between back-of-near-kelp and front creature layers). */
  readonly view = new Container({ label: 'stelly' });
  /** Unlit surface V-wake, foam and ripples drawn at the waterline when his fin breaks through. */
  readonly emissive = new Container({ label: 'stelly-surface-fx' });

  x = 12150;
  y = 460;
  vx = 68;
  vy = 0;
  /** Target horizontal facing: +1 right, -1 left. */
  face = 1;
  /** Smooth 3D heading (-1 left .. +1 right). */
  heading = 1;
  mode: StellyMode = 'cruise';
  clip: 'Swim' | 'Glide' | 'Turn' | 'Surface' = 'Swim';
  /** Which kelp depth lane Stelly currently swims in ('back' = behind near kelp, 'front' = in front). */
  layer: 'back' | 'front' = 'front';
  active = false;

  private readonly rand = mulberry32(WORLD_SEED ^ 0x57e11);
  private rig: Creature3D | null = null;
  private bodyPivot = new Container({ label: 'stelly-pivot' });
  private fallbackSprite: Sprite | null = null;
  private fallbackTex: Texture | null = null;
  private fallbackLoading = false;
  private wakeG = new Graphics();

  private backParent: Container | null = null;
  private frontParent: Container | null = null;

  // Roam & gait timers
  private targetY = 460;
  private depthTimer = 5;
  private gait: 'swim' | 'glide' = 'swim';
  private gaitTimer = 5.5;
  private turnTimer = 0;
  private turnDuration = 2.1;
  private turnTargetFace = 1;
  private surfaceIn = 34; // first surfacing arrives ~34 s after load, then every 45–90 s
  private surfaceLeft = 0;
  private pitch = 0;
  private depthScale = 1;
  private wakeClock = 0;
  private rippleClock = 0;
  private strikeClock = 0;
  private wasFinUp = false;
  private swerveBias = 0;
  private swerveSign = -1;
  private laneHold = 0;
  private wakeMarks: WakeMark[] = [];
  private ripples: RippleRing[] = [];

  constructor() {
    this.view.addChild(this.bodyPivot);
    this.emissive.addChild(this.wakeG);
    this.view.visible = false;
    this.emissive.visible = false;
  }

  private R(a: number, b: number): number {
    return a + this.rand() * (b - a);
  }

  /** Register the two scene containers so Stelly can weave behind near kelp and in front of it. */
  attachLayers(backParent: Container, frontParent: Container): void {
    this.backParent = backParent;
    this.frontParent = frontParent;
    this.applyLayer(this.layer);
  }

  private applyLayer(next: 'back' | 'front'): void {
    this.layer = next;
    const target = next === 'back' ? this.backParent : this.frontParent;
    if (target && this.view.parent !== target) {
      target.addChild(this.view);
    }
  }

  /** Lazy-load Stelly's 3D GLB + texture when entering Kelp Forest, and release GPU assets when leaving. */
  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    if (active) {
      if (Creature3D.enabled()) {
        this.rig = new Creature3D('stelly', {
          units: mobileProfile ? 2 : 4,
          maxUnits: mobileProfile ? 4 : 8,
          turn: 0.28,
          tilt: 0.06,
        });
      }
      this.ensureFallback();
      this.applyLayer(this.layer);
    } else {
      if (this.rig) {
        this.rig.destroy();
        this.rig = null;
      }
      Creature3D.releaseModel('stelly');
      if (this.fallbackSprite) {
        this.fallbackSprite.removeFromParent();
        this.fallbackSprite.destroy();
        this.fallbackSprite = null;
      }
      if (this.fallbackTex) {
        this.fallbackTex.destroy(true);
        this.fallbackTex = null;
      }
      this.fallbackLoading = false;
      this.wakeMarks.length = 0;
      this.ripples.length = 0;
      this.wakeG.clear();
      this.view.visible = false;
      this.emissive.visible = false;
    }
  }

  /** True if Stelly's 3D model is currently resident in GPU memory. */
  is3DLoaded(): boolean {
    return Creature3D.isModelLoaded('stelly');
  }

  /** Scanner anchor point on Stelly's mid-body (returns empty when outside the forest). */
  scanPoints(): { x: number; y: number }[] {
    if (!this.active) return [];
    // Provide nose, mid-torso, and tail-root points so scanning a 3.2 m shark feels natural from any angle.
    return [
      { x: this.x, y: this.y - 6 },
      { x: this.x + this.face * 55, y: this.y - 4 },
      { x: this.x - this.face * 55, y: this.y - 4 },
    ];
  }

  /** Helper for tests/verification: move Stelly cleanly to a spot and heading. */
  place(x: number, y: number, dir = 1, mode: StellyMode = 'cruise'): void {
    this.x = Math.max(X_MIN, Math.min(X_MAX, x));
    const maxY = groundY(this.x) - MIN_FLOOR_CLEAR;
    this.y = mode === 'surfacing' ? y : Math.max(20, Math.min(maxY, y));
    this.targetY = this.y;
    this.face = dir >= 0 ? 1 : -1;
    this.heading = this.face;
    this.vx = this.face * 68;
    this.vy = 0;
    this.mode = mode;
    this.pitch = 0;
    this.swerveBias = 0;
    this.wakeMarks.length = 0;
    this.ripples.length = 0;
    if (mode === 'surfacing') {
      this.surfaceLeft = 14;
      this.surfaceIn = 65;
      this.applyLayer('front');
    } else if (mode === 'turning') {
      this.turnTargetFace = -this.face;
      this.turnTimer = 0.01;
      this.turnDuration = 2.1;
    }
  }

  /** Helper for tests/verification: trigger Stelly's surfacing pass right away. */
  forceSurface(atX?: number): void {
    if (atX !== undefined) {
      this.x = Math.max(X_MIN + 260, Math.min(X_MAX - 260, atX));
    }
    this.mode = 'surfacing';
    this.y = SURFACE_BODY_OFFSET;
    this.targetY = SURFACE_BODY_OFFSET;
    this.vx = this.face * 64;
    this.vy = 0;
    this.swerveBias = 0;
    this.wakeMarks.length = 0;
    this.ripples.length = 0;
    this.surfaceLeft = 15;
    this.surfaceIn = 65;
    this.applyLayer('front');
  }

  private ensureFallback(): void {
    if (this.fallbackSprite || this.fallbackLoading) return;
    const url = fallbackFiles['../art/creatures/stelly.webp'];
    if (!url) return;
    this.fallbackLoading = true;
    void Assets.load<Texture>(url)
      .then((tex) => {
        this.fallbackLoading = false;
        if (!this.active) {
          tex.destroy(true);
          return;
        }
        this.fallbackTex = tex;
        const sp = new Sprite(tex);
        sp.anchor.set(0.5, 0.52);
        const s = STELLY_LEN / Math.max(1, tex.width * 0.88);
        sp.scale.set(s, s);
        this.fallbackSprite = sp;
        this.bodyPivot.addChild(sp);
      })
      .catch(() => {
        this.fallbackLoading = false;
      });
  }

  private waveAt(x: number, time: number, surfaceMotion?: SurfaceMotion): number {
    return surfaceMotion ? surfaceMotion.height(x, time) : surfaceWave(x, time);
  }

  private pickCruiseDepth(x: number): number {
    const floor = groundY(Math.max(X_MIN, Math.min(X_MAX, x)));
    const safeMax = Math.max(MIN_CRUISE_Y + 60, floor - MIN_FLOOR_CLEAR - 30);
    // Natural mix: sometimes gliding high among sunlit kelp canopy, sometimes mid-forest, sometimes low near the cobble floor.
    const r = this.rand();
    if (r < 0.30) return this.R(MIN_CRUISE_Y, Math.min(400, safeMax));
    if (r < 0.72) return this.R(380, Math.min(760, safeMax));
    return this.R(Math.max(MIN_CRUISE_Y, safeMax - 220), safeMax);
  }

  private startTurn(nextFace: number): void {
    if (this.mode === 'turning') return;
    this.mode = 'turning';
    this.turnTargetFace = nextFace;
    this.turnTimer = 0;
    this.turnDuration = this.R(1.9, 2.4);
    // Pick a fresh depth for the return leg across the forest.
    this.targetY = this.pickCruiseDepth(this.x + nextFace * 500);
  }

  update(
    dt: number,
    time: number,
    diverX: number,
    diverY: number,
    subX: number,
    subY: number,
    aboardSub: boolean,
    viewX0: number,
    viewX1: number,
    surfaceMotion?: SurfaceMotion,
  ): void {
    const step = Math.min(dt, 0.05);
    const waveY = this.waveAt(this.x, time, surfaceMotion);
    const floorY = groundY(Math.max(X_MIN, Math.min(X_MAX, this.x)));
    const safeBottom = floorY - MIN_FLOOR_CLEAR;

    // 1. Gait alternation (few rhythmic tail beats, then serene glide)
    this.gaitTimer -= step;
    if (this.gaitTimer <= 0) {
      if (this.gait === 'swim') {
        this.gait = 'glide';
        this.gaitTimer = this.R(4.0, 7.5);
      } else {
        this.gait = 'swim';
        this.gaitTimer = this.R(4.2, 6.8);
      }
    }

    // 2. Surfacing countdown (every 45–90 s while cruising)
    if (this.mode === 'cruise') {
      this.surfaceIn -= step;
      if (this.surfaceIn <= 0 && this.x > X_MIN + 350 && this.x < X_MAX - 350) {
        this.mode = 'rising';
        this.surfaceLeft = this.R(11, 16);
        // Always surface in the front layer so his fin & wake sit cleanly in front of kelp tops.
        this.applyLayer('front');
      }
    }

    // 3. Occasional subtle kelp-layer weaving while cruising underwater (when clear of surface)
    this.laneHold = Math.max(0, this.laneHold - step);
    if (this.mode === 'cruise' && this.laneHold <= 0 && this.y > 240) {
      if (this.rand() < step * 0.045) {
        this.applyLayer(this.layer === 'front' ? 'back' : 'front');
        this.laneHold = this.R(14, 24);
      }
    }

    // 4. Respectful berth around Kestrel (and KS-1 sub) in ALL modes including surfacing:
    //    gentle vertical swerve (always ducking smoothly underneath when near the surface), never colliding or blocking
    const px = aboardSub ? subX : diverX;
    const py = aboardSub ? subY : diverY;
    const dpx = this.x - px;
    const dpy = this.y - py;
    const distToPlayer = Math.hypot(dpx, dpy);
    const berthRadius = aboardSub ? 290 : 240;
    const nearSurfaceMode = this.mode === 'surfacing' || this.mode === 'rising';
    // When near the surface, only duck downward if Kestrel is actually near Stelly's depth (not far below watching!)
    const needsBerth = distToPlayer < berthRadius && (!nearSurfaceMode || py < this.y + 115);
    if (needsBerth) {
      const k = 1 - distToPlayer / berthRadius;
      if (nearSurfaceMode) {
        // At or near the waterline, always duck downward beneath Kestrel rather than rising into the air
        this.swerveSign = 1;
      } else if (this.swerveBias < 0.08) {
        const roomAbove = py - MIN_CRUISE_Y;
        const roomBelow = safeBottom - py;
        if (Math.abs(dpy) > 22) this.swerveSign = dpy >= 0 ? 1 : -1;
        else this.swerveSign = roomAbove > roomBelow ? -1 : 1;
      }
      const swerveRate = nearSurfaceMode ? 4.8 : 2.8;
      this.swerveBias += (k - this.swerveBias) * Math.min(1, step * swerveRate);
    } else {
      this.swerveBias += (0 - this.swerveBias) * Math.min(1, step * 1.6);
    }

    // 5. State machine for horizontal & vertical motion + clip selection
    let wantVx = this.face * (this.gait === 'swim' ? 76 : 52);
    let wantVy = 0;

    if (this.mode === 'turning') {
      this.turnTimer += step;
      const u = Math.min(1, this.turnTimer / this.turnDuration);
      const ease = u * u * (3 - 2 * u);
      const fromFace = -this.turnTargetFace;
      this.heading = fromFace + (this.turnTargetFace - fromFace) * ease;
      // Slow gracefully through the apex of the turn, then glide out in the new direction
      wantVx = this.heading * 58;
      wantVy = Math.sin(u * Math.PI) * 16 + (this.targetY - this.y) * 0.25;
      this.clip = 'Turn';
      if (u >= 1) {
        this.face = this.turnTargetFace;
        this.heading = this.face;
        this.mode = 'cruise';
        this.gait = 'swim';
        this.gaitTimer = this.R(3.5, 5.5);
        // Often swap kelp depth lane on turnaround so each pass weaves naturally through the forest
        if (this.rand() < 0.55) {
          this.applyLayer(this.layer === 'front' ? 'back' : 'front');
          this.laneHold = 14;
        }
      }
    } else if (this.mode === 'rising') {
      const berthDip = this.swerveBias > 0.01 ? Math.max(this.swerveBias * 145, (py + 125 - (waveY + SURFACE_BODY_OFFSET)) * this.swerveBias) : 0;
      const surfY = Math.min(safeBottom, waveY + SURFACE_BODY_OFFSET + berthDip);
      const dy = surfY - this.y;
      wantVx = this.face * 74;
      wantVy = Math.max(-54, Math.min(48, dy * 0.45));
      this.clip = 'Surface';
      // Turn back early if approaching a forest wall during rise
      if ((this.face > 0 && this.x > X_MAX - 280) || (this.face < 0 && this.x < X_MIN + 280)) {
        this.startTurn(-this.face);
      } else if (this.swerveBias < 0.12 && this.y <= surfY + 14) {
        this.mode = 'surfacing';
      }
    } else if (this.mode === 'surfacing') {
      const baseSurfY = waveY + SURFACE_BODY_OFFSET;
      // Keep a respectful berth from Kestrel even while surfaced by smoothly dipping underneath when close
      const berthDip = this.swerveBias > 0.01 ? Math.max(this.swerveBias * 150, (py + 125 - baseSurfY) * Math.min(1, this.swerveBias * 1.4)) : 0;
      const surfY = Math.min(safeBottom, baseSurfY + berthDip);
      this.surfaceLeft -= step;
      wantVx = this.face * ((this.gait === 'swim' ? 68 : 54) + this.swerveBias * 14);
      // Track live wave height smoothly (or dip gently below Kestrel when close)
      wantVy = Math.max(-52, Math.min(68, (surfY - this.y) * 4.0));
      this.clip = this.swerveBias > 0.25 || this.gait === 'swim' ? 'Swim' : 'Glide';
      // End surfacing pass gently if time is up or nearing a forest wall
      if (
        this.surfaceLeft <= 0 ||
        (this.face > 0 && this.x > X_MAX - 240) ||
        (this.face < 0 && this.x < X_MIN + 240)
      ) {
        this.mode = 'diving';
        this.targetY = this.R(360, Math.min(720, safeBottom));
        this.surfaceIn = this.R(45, 90);
      }
    } else if (this.mode === 'diving') {
      const dy = this.targetY - this.y;
      wantVx = this.face * 74;
      wantVy = Math.max(18, Math.min(54, dy * 0.45));
      this.clip = 'Swim';
      if (this.y >= this.targetY - 24 || this.y >= safeBottom - 30) {
        this.mode = 'cruise';
        this.gait = 'glide';
        this.gaitTimer = this.R(4.5, 7.0);
      }
    } else {
      // Normal Kelp Forest roaming cruise
      this.depthTimer -= step;
      if (this.depthTimer <= 0 || Math.abs(this.targetY - this.y) < 28) {
        this.targetY = this.pickCruiseDepth(this.x + this.face * 420);
        this.depthTimer = this.R(6.5, 12.0);
      }
      // Gentle sinusoidal weaving + smooth pull toward target depth + respectful swerve around Kestrel
      const weave = Math.sin(time * 0.42 + this.x * 0.0025) * 14;
      const swerveOffset = this.swerveBias * this.swerveSign * 145;
      const desiredY = Math.max(MIN_CRUISE_Y, Math.min(safeBottom, this.targetY + swerveOffset));
      wantVy = Math.max(-44, Math.min(44, (desiredY - this.y) * 0.48 + weave));
      // When swerving gently past Kestrel, add a subtle forward glide so he flows smoothly around him
      wantVx = this.face * ((this.gait === 'swim' ? 76 : 52) + this.swerveBias * 18);
      this.clip = this.swerveBias > 0.35 || this.gait === 'swim' ? 'Swim' : 'Glide';

      // Smoothly reverse direction at forest ends
      if (this.face > 0 && this.x >= X_MAX - 160) this.startTurn(-1);
      else if (this.face < 0 && this.x <= X_MIN + 160) this.startTurn(1);
    }

    // 6. Smooth velocity & position integration with terrain safety
    const accel = this.mode === 'surfacing' ? 3.2 : 1.75;
    const k = 1 - Math.exp(-accel * step);
    this.vx += (wantVx - this.vx) * k;
    this.vy += (wantVy - this.vy) * k;

    const nx = Math.max(X_MIN - 60, Math.min(X_MAX + 60, this.x + this.vx * step));
    const nFloor = groundY(Math.max(X_MIN, Math.min(X_MAX, nx)));
    const minY = this.mode === 'surfacing' || this.mode === 'rising' ? waveY + SURFACE_BODY_OFFSET - 4 : MIN_CRUISE_Y - 25;
    const maxY = nFloor - MIN_FLOOR_CLEAR;
    let ny = Math.max(minY, Math.min(maxY, this.y + this.vy * step));

    // Extra solid rock guard (never clips into outcrops or walls)
    if (isSolid(nx + this.face * 70, ny) || isSolid(nx, ny + 36)) {
      ny = Math.max(minY, ny - 45 * step);
      this.vy = Math.min(this.vy, -18);
    }
    this.x = nx;
    this.y = ny;

    // Keep heading smoothly tracking face outside explicit Turn animation
    if (this.mode !== 'turning') {
      this.heading += (this.face - this.heading) * Math.min(1, step * 2.4);
    }

    // Subtle body pitch following swim angle (clamped & calmed during turns/surfacing)
    const speedH = Math.max(30, Math.abs(this.vx));
    let wantPitch = Math.atan2(this.vy, speedH) * (this.heading >= 0 ? 1 : -1);
    wantPitch = Math.max(-0.26, Math.min(0.26, wantPitch));
    if (this.mode === 'surfacing') {
      // Follow gentle ocean wave slope with a light trim (~2 deg) when clear of Kestrel so only
      // the nicked dorsal fin breaks the surface while the head, back and upper tail lobe stay submerged.
      if (this.swerveBias > 0.25) {
        wantPitch = Math.max(-0.22, Math.min(0.22, wantPitch));
      } else {
        const wSlope = (this.waveAt(this.x + 24, time, surfaceMotion) - this.waveAt(this.x - 24, time, surfaceMotion)) / 48;
        const trim = -0.038 * (this.heading >= 0 ? 1 : -1);
        wantPitch = Math.max(-0.10, Math.min(0.10, trim + wSlope * 0.40));
      }
    } else if (this.mode === 'turning') {
      wantPitch *= 0.35;
    }
    this.pitch += (wantPitch - this.pitch) * Math.min(1, step * 3.5);

    // Subtle depth scale when swimming behind near kelp (0.93x) vs front lane (1.0x)
    const wantDepthScale = this.layer === 'back' ? 0.93 : 1.0;
    this.depthScale += (wantDepthScale - this.depthScale) * Math.min(1, step * 2.2);

    // 7. Surface V-wake & ripples whenever his nicked dorsal fin breaks the waterline
    // Model bounding center sits behind the dorsal fin (center.x = -0.203, dorsal mid x ≈ +0.10 -> ~+22 wu ahead of center)
    const finX = this.x + this.heading * 21 * this.depthScale;
    const finTipY = this.y - 40.5 * this.depthScale;
    const finWaveY = this.waveAt(finX, time, surfaceMotion);
    const finUp = this.active && finTipY < finWaveY - 3;

    if (finUp) {
      if (!this.wasFinUp) {
        // Gentle breach ripple when dorsal fin first parts the surface
        surfaceMotion?.strike(finX, 0.32, this.vx * 0.5);
        this.ripples.push({ x: finX, r: 6, speed: 38, age: 0, maxAge: 1.5 });
      }
      this.wakeClock -= step;
      if (this.wakeClock <= 0) {
        this.wakeClock = 0.085;
        this.wakeMarks.push({
          x: finX,
          dir: this.heading >= 0 ? 1 : -1,
          age: 0,
          maxAge: 1.55,
          spread: 0,
        });
        if (this.wakeMarks.length > 26) this.wakeMarks.shift();
      }
      this.rippleClock -= step;
      if (this.rippleClock <= 0) {
        this.rippleClock = 0.55;
        this.ripples.push({ x: finX, r: 5, speed: 28, age: 0, maxAge: 1.35 });
        if (this.ripples.length > 10) this.ripples.shift();
      }
      this.strikeClock -= step;
      if (this.strikeClock <= 0) {
        this.strikeClock = 0.72;
        surfaceMotion?.strike(finX, 0.16, this.vx * 0.4);
      }
    }
    this.wasFinUp = finUp;

    // 8. Visibility & rendering (skip offscreen atlas work when far from camera)
    const onScreen = this.active && this.x > viewX0 - 340 && this.x < viewX1 + 340;
    this.view.visible = onScreen;
    this.emissive.visible = onScreen && (finUp || this.wakeMarks.length > 0 || this.ripples.length > 0);

    if (onScreen) {
      this.view.position.set(this.x, this.y);
      this.bodyPivot.rotation = this.pitch;
      this.bodyPivot.scale.set(this.depthScale, this.depthScale);

      const rate = this.clip === 'Swim' ? 0.92 : this.clip === 'Glide' ? 0.65 : this.clip === 'Turn' ? 0.95 : 0.85;
      const shown3d =
        !!this.rig &&
        this.rig.renderIn(this.bodyPivot, {
          dt: step,
          clip: this.clip,
          rate,
          heading: this.heading,
          len: STELLY_LEN,
          x: 0,
          y: 0,
        });

      if (!shown3d && this.fallbackSprite) {
        this.fallbackSprite.visible = true;
        const baseS = STELLY_LEN / Math.max(1, (this.fallbackTex?.width ?? 512) * 0.88);
        // Smooth horizontal scale turn for 2D fallback (never an instant jump)
        const sx = Math.abs(this.heading) < 0.08 ? 0.08 * (this.heading < 0 ? -1 : 1) : this.heading;
        this.fallbackSprite.scale.set(baseS * sx, baseS);
      }
    } else if (this.rig) {
      this.rig.releaseSlot();
    }

    // 9. Draw V-wake & surface ripples along live wave height
    this.updateWakeGraphics(step, time, finUp, finX, finWaveY, surfaceMotion);
  }

  private updateWakeGraphics(
    dt: number,
    time: number,
    finUp: boolean,
    finX: number,
    finWaveY: number,
    surfaceMotion?: SurfaceMotion,
  ): void {
    const g = this.wakeG;
    g.clear();

    for (const w of this.wakeMarks) {
      w.age += dt;
      w.spread += dt * 15;
    }
    this.wakeMarks = this.wakeMarks.filter((w) => w.age < w.maxAge);

    for (const r of this.ripples) {
      r.age += dt;
      r.r += r.speed * dt;
      r.speed *= 1 - dt * 1.1;
    }
    this.ripples = this.ripples.filter((r) => r.age < r.maxAge);

    if (!this.emissive.visible) return;

    // Trailing V-wake ribbons (contrast shadow line + seafoam crest spreading behind the fin!)
    if (this.wakeMarks.length >= 2) {
      for (const arm of [-1, 1]) {
        for (let i = 1; i < this.wakeMarks.length; i++) {
          const a = this.wakeMarks[i - 1];
          const b = this.wakeMarks[i];
          const life = Math.max(0, 1 - b.age / b.maxAge);
          if (life <= 0.02) continue;
          const ya = this.waveAt(a.x, time, surfaceMotion) + arm * (1.8 + a.spread * 0.30);
          const yb = this.waveAt(b.x, time, surfaceMotion) + arm * (1.8 + b.spread * 0.30);
          const alpha = life * life * (arm < 0 ? 0.62 : 0.85);
          g.moveTo(a.x, ya + 2.0)
            .lineTo(b.x, yb + 2.0)
            .stroke({ color: 0x265461, width: 2.2 + (1 - life) * 1.4, alpha: alpha * 0.68, cap: 'round' });
          g.moveTo(a.x, ya)
            .lineTo(b.x, yb)
            .stroke({ color: 0xeefaf4, width: 1.5 + (1 - life) * 1.2, alpha, cap: 'round' });
        }
      }
      // Subtle seafoam trail along center of wake
      for (const w of this.wakeMarks) {
        const life = Math.max(0, 1 - w.age / w.maxAge);
        if (life <= 0.05) continue;
        const wy = this.waveAt(w.x, time, surfaceMotion);
        g.ellipse(w.x, wy + 1.8, 5.5 + w.spread * 0.38, 1.8 + w.spread * 0.10).fill({
          color: 0xe4f7f0,
          alpha: life * life * 0.42,
        });
      }
    }

    // Expanding horizontal surface ripple ellipses around the breaking dorsal fin
    for (const r of this.ripples) {
      const life = Math.max(0, 1 - r.age / r.maxAge);
      if (life <= 0.02) continue;
      const ry = this.waveAt(r.x, time, surfaceMotion);
      g.ellipse(r.x, ry + 2.0, r.r, Math.max(1.8, r.r * 0.15)).stroke({
        color: 0x2a5c68,
        width: 2.0,
        alpha: life * 0.45,
      });
      g.ellipse(r.x, ry + 1.0, r.r, Math.max(1.6, r.r * 0.14)).stroke({
        color: 0xf0fcf7,
        width: 1.5,
        alpha: life * 0.72,
      });
    }

    // Crisp bow wave & collar foam right where Stelly's dorsal fin cuts the water surface
    if (finUp) {
      const dir = this.heading >= 0 ? 1 : -1;
      const bx = finX + dir * 12;
      const by = this.waveAt(bx, time, surfaceMotion);
      g.moveTo(finX - dir * 18, finWaveY + 3.0)
        .quadraticCurveTo(finX, finWaveY + 0.6, bx + dir * 7, by + 2.8)
        .stroke({ color: 0x265461, width: 3.4, alpha: 0.65, cap: 'round' });
      g.moveTo(finX - dir * 18, finWaveY + 1.4)
        .quadraticCurveTo(finX, finWaveY - 1.4, bx + dir * 7, by + 1.2)
        .stroke({ color: 0xf6fffb, width: 2.4, alpha: 0.90, cap: 'round' });
      g.ellipse(finX - dir * 2, finWaveY + 1.5, 17, 3.2).fill({ color: 0xddf4ed, alpha: 0.44 });
    }
  }

  destroy(): void {
    this.setActive(false);
    this.view.destroy({ children: true });
    this.emissive.destroy({ children: true });
  }
}
