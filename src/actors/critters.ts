import { Container, FillGradient, Graphics, Sprite, Texture } from 'pixi.js';
import { getCreatureArt } from '../art/creatureArt';
import { addSoftGlowHalo, emissiveDotSprite, emissiveStreakSprite } from '../fx/softGlow';
import { mulberry32 } from '../rng';
import type { SpeciesId } from '../game/state';
import { SIZE_SCALE, traitsOf, type Traits } from '../game/traits';
import { GlowfinRig } from './glowfinRig';
import { DappleRayRig } from './dappleRayRig';
import { CinderRig, LanternShrimpRig, PuffcapRig, ShoreRig, TinkerRig, type Stroke } from './shoreCreatureRigs';
import { batchAll } from './animkit';
import { ChimeHorseRig, EEL_LOOKS, HORSE_LOOKS, KilnEelRig } from './deepCreatureRigs';
import { Creature3D, type CreatureModel } from './creature3d';
import { mobileProfile } from '../presets';
import { wildlife3dPool } from './wildlife3dPool';
import { destroyTree } from '../scene/destroyTree';

/**
 * The 3D model for each species (creature3d.ts): its length and middle in rig units (where
 * the 2D drawing's body was), how far it tilts its back toward the camera, whether it walks
 * on the floor, and its clips.
 */
const MODEL3D: Record<SpeciesId, {
  len: number; x: number; y: number; tilt: number; turn?: number; floor?: boolean; move: string; units?: 1 | 2;
  /** Where its soft 2D glow sits on the 3D body, as fractions of `len` from its middle (the lure, the tail light). */
  halo: [number, number];
  /** Where heirloom and Choir marks lie on it (the same way), and how big against the 2D ones. */
  mark: [number, number, number];
}> = {
  glowfin: { len: 50, x: -2, y: 0, tilt: 0.1, move: 'Swim', halo: [0.39, -0.1], mark: [-0.1, 0.02, 0.62] },
  puffcap: { len: 35, x: 0, y: 2, tilt: 0.12, move: 'Swim', halo: [0, -0.1], mark: [0, -0.33, 0.42] },
  ray: { len: 57, x: -6, y: 0, tilt: 0.36, turn: 0.28, move: 'Swim', halo: [-0.46, -0.1], mark: [0.1, -0.02, 0.8] },
  crab: { len: 43, x: 0, y: 9, tilt: 0.3, turn: 0.76, floor: true, move: 'Walk', halo: [0, -0.05], mark: [-0.1, -0.13, 0.62] },
  shrimp: { len: 48, x: 0, y: 0, tilt: 0.12, move: 'Swim', halo: [0, 0], mark: [0, -0.02, 0.62] },
  snail: { len: 37, x: 0, y: 4, tilt: 0.16, floor: true, move: 'Crawl', halo: [-0.16, -0.08], mark: [-0.17, -0.09, 0.6] },
  eel: { len: 64, x: 0, y: 0, tilt: 0.12, move: 'Swim', halo: [0, 0], mark: [-0.12, 0, 0.8] },
  horse: { len: 19, x: 0, y: 0, tilt: 0.08, move: 'Swim', halo: [0, 0], mark: [-0.05, 0.1, 0.62] },
};

/** Colour traits on the 3D models: hue shift (radians), saturation and value for looks 0..3. */
const LOOK3D: Record<SpeciesId, { hue?: number; sat?: number; val?: number }[]> = {
  glowfin: [{}, { hue: -2.5, sat: 0.85 }, { hue: 0.85, sat: 1.05, val: 1.05 }, { sat: 0.12, val: 1.3 }],
  puffcap: [{}, { hue: -0.36, sat: 1.05 }, { hue: 0.45, sat: 0.85, val: 1.08 }, { hue: 2.2, sat: 0.6 }],
  ray: [{}, { sat: 0.3, val: 0.85 }, { hue: 0.55, sat: 0.75, val: 0.72 }, { hue: 3.4, sat: 0.55, val: 0.6 }],
  crab: [{}, { hue: 0.62, sat: 0.7, val: 0.75 }, { hue: -0.22, sat: 1.05, val: 0.75 }, { hue: 3.3, sat: 0.5, val: 0.9 }],
  shrimp: [{}, { hue: -0.35, sat: 1.2 }, { hue: 3.2, sat: 0.45, val: 1.1 }, { hue: 0.3, sat: 1.2 }],
  snail: [{}, { hue: 0.25, sat: 1.4, val: 1.1 }, { sat: 0.35 }, { hue: 0.2, sat: 1.4, val: 1.25 }],
  eel: [{ sat: 0.75, val: 0.8 }, { hue: -0.12, sat: 1.6, val: 1.2 }, { sat: 0.12, val: 1.35 }, { hue: 0.3, sat: 1.7, val: 1.75 }],
  horse: [{ sat: 0.45, val: 1.08 }, { hue: -0.55, sat: 0.75 }, { hue: -0.08, sat: 0.75, val: 0.5 }, { hue: -0.12, sat: 1.35, val: 1.08 }],
};

/**
 * The keepable creatures of the sunlit shallows, drawn with code
 * (milestone 4). The same drawings are used out in the wild and inside the
 * creature tanks.
 *
 * Colin's direction (DESIGN.md, Art direction): creatures near the surface
 * are cute and gentle, with no teeth, but visually interesting. So these are
 * round and soft with friendly eyes, bold patterns and small warm glows,
 * while keeping realistic shading. Glow stays warm: cyan, violet and magenta
 * belong to the Choir.
 *
 *  - Glowfin: a round striped fish with a big dark eye and a glowing lure.
 *  - Puffcap: a small peach jelly with a frilled rim, glowing polka dots and
 *    two dark eye spots, so it seems to look at you.
 *  - Dapple ray: a palm-sized sandy ray with dappled rings on its back,
 *    big eyes on little bumps and rippling wing edges.
 *  - Glowfin eggs: a clutch of see-through eggs, each with a curled fry and
 *    a dot of an eye inside.
 *
 * Each creature has three layers, like everything else in the game: the
 * body (lit by the scene), emissive (crisp shining bits) and glow (soft
 * halos). The emissive and glow layers copy the body's position, turn and
 * facing every frame.
 */

/** Glowfin colours (milestone 9 traits): coral, tide blue, kelp gold and the rare moonpale. */
const GLOWFIN_LOOKS = [
  { body: 0xd27a86, stripe: 0x9a4a5c, belly: 0xf0c2b8, fin: 0xb85f70, lure: 0xfff2a8 },
  { body: 0x78a6c8, stripe: 0x45708f, belly: 0xc8dde6, fin: 0x5e8aad, lure: 0xf3f7b0 },
  { body: 0xd6ad52, stripe: 0x93712a, belly: 0xf4e2b4, fin: 0xbf9036, lure: 0xfff0a0 },
  { body: 0xe6e2da, stripe: 0x9c94aa, belly: 0xffffff, fin: 0xc6bfd0, lure: 0xfffbe2 },
];
/**
 * The other species' colours are a tint over their drawing (index 0 is the
 * drawing as it is). Glow stays warm in every colour: cyan, violet and
 * magenta belong to the Choir.
 */
const BODY_TINTS: Record<SpeciesId, number[]> = {
  glowfin: [0xffffff, 0xffffff, 0xffffff, 0xffffff],
  puffcap: [0xffffff, 0xffc4d2, 0xfff2a0, 0xb4eedc],
  ray: [0xffffff, 0xa6b2c2, 0xbad49a, 0x5c6482],
  crab: [0xffffff, 0xc4d494, 0xffa494, 0x98b6ea],
  shrimp: [0xffffff, 0xff9a92, 0xd2ecff, 0xffdc6a],
  snail: [0xffffff, 0xe8b080, 0xc8c4bc, 0xffd890],
  // Phase 22: the new species draw their own colours (EEL_LOOKS, HORSE_LOOKS), so no tint.
  eel: [0xffffff, 0xffffff, 0xffffff, 0xffffff],
  horse: [0xffffff, 0xffffff, 0xffffff, 0xffffff],
};

/** Phase 22: the core of each species' body (living rigs, grown), where heirloom and Choir marks go. */
const CORE: Partial<Record<SpeciesId, { x: number; y: number; w: number; h: number }>> = {
  glowfin: { x: 1, y: -2, w: 38, h: 30 },
  puffcap: { x: 0, y: -12, w: 58, h: 28 },
  ray: { x: 0, y: -1, w: 38, h: 12 },
  crab: { x: -3, y: -15, w: 40, h: 20 },
  shrimp: { x: 4, y: -1, w: 40, h: 18 },
  snail: { x: -8, y: -22, w: 30, h: 36 },
  eel: { x: 0, y: 0, w: 44, h: 13 },
  horse: { x: 0, y: -2, w: 16, h: 30 },
};

/** The middle of what a container holds, in its own space. */
function middleOf(c: Container): { x: number; y: number } {
  const b = c.getLocalBounds();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/**
 * Colin (after Session B): depth. Two soft radial gradients shared by every creature: a shadow
 * on the underside and a light on top, so flat-coloured bodies read as round. They fade to
 * nothing at their edges, so they never show as a hard shape past the body.
 */
let shadeGradients: { under: FillGradient; over: FillGradient } | null = null;
function shades(): { under: FillGradient; over: FillGradient } {
  return (shadeGradients ??= {
    under: new FillGradient({
      type: 'radial', center: { x: 0.5, y: 0.5 }, innerRadius: 0, outerCenter: { x: 0.5, y: 0.5 }, outerRadius: 0.5, textureSpace: 'local',
      colorStops: [{ offset: 0, color: 'rgba(8, 18, 30, 0.42)' }, { offset: 0.55, color: 'rgba(8, 18, 30, 0.22)' }, { offset: 1, color: 'rgba(8, 18, 30, 0)' }],
    }),
    over: new FillGradient({
      type: 'radial', center: { x: 0.5, y: 0.5 }, innerRadius: 0, outerCenter: { x: 0.5, y: 0.5 }, outerRadius: 0.5, textureSpace: 'local',
      colorStops: [{ offset: 0, color: 'rgba(255, 250, 235, 0.32)' }, { offset: 0.5, color: 'rgba(255, 250, 235, 0.12)' }, { offset: 1, color: 'rgba(255, 250, 235, 0)' }],
    }),
  });
}

/** Blend two 0xRRGGBB colours (0 = a, 1 = b). */
function lerpColour(a: number, b: number, k: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) + ((((b >> s) & 255) - ((a >> s) & 255)) * k));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Multiply two 0xRRGGBB tints. */
function mulTint(a: number, b: number): number {
  const ch = (s: number) => Math.round((((a >> s) & 255) * ((b >> s) & 255)) / 255);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

export type Stage = 'egg' | 'young' | 'grown';

/** How wide each painted clutch is, in rig units. */
const EGG_WIDTH: Record<SpeciesId, number> = { glowfin: 40, puffcap: 28, ray: 42, crab: 36, shrimp: 48, snail: 36, eel: 42, horse: 42 };

export interface CritterPose {
  /** 0..1 how lively and bright (needs met). */
  vigour: number;
  /** 0..1 how sleepy (dim, slow, drooping). */
  sleepy?: number;
  /** Extra scale (wild adults are drawn bigger). */
  size?: number;
  /** Existing nearby activity, used only to pose fins and appendages. */
  notice?: number;
  resting?: boolean;
  /** Clearance in rig units. Only supplied for a ray in the wild. */
  floorGap?: number;
  curious?: number;
  current?: number;
  floorSlope?: number;
  feeding?: number;
}

export class Critter {
  readonly view = new Container();
  readonly emissive = new Container();
  readonly glow = new Container();
  /** Where the creature is pointing (1 right, -1 left). */
  face = 1;
  private faceAnim = 1;
  private turnCooldown = 0;
  private smoothRot = 0;
  private phase: number;
  private parts: Record<string, Container> = {};
  private body = new Container();
  private look: number;
  readonly traits: Traits;
  private tint = 0xffffff;
  private aura: Container | null = null;
  private glowfinRig?: GlowfinRig;
  private rayRig?: DappleRayRig;
  private shoreRig?: ShoreRig;
  private eggs?: Container;
  private eggsPainted = false;
  /** Shared baked 3D sprite (wildlife3dPool), with live Creature3D fallback if the sheet is full. */
  private sprite3d?: Sprite;
  private c3?: Creature3D;
  private c3Shown = false;
  private c3Clip = '';
  private c3Phase = 0;
  private haloMid?: { x: number; y: number };
  private readonly c3Bounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  readonly stroke: Stroke = { x: 0, y: 0, vx: 0, vy: 0, radius: 0, strength: 0 };
  private readonly eye = { x: 0, y: 0 };

  constructor(
    readonly species: SpeciesId,
    readonly stage: Stage,
    seed: number,
    traits?: Traits,
    living = false,
  ) {
    const r = mulberry32(seed * 977 + 13);
    this.phase = r() * 10;
    this.c3Phase = (this.phase * 0.17) % 1;
    // Milestone 9: colour and glow pattern are inherited traits (wild ones are fixed by the seed).
    this.traits = traits ?? traitsOf({ id: seed });
    this.look = Math.max(0, Math.min(3, this.traits.colour));
    this.tint = BODY_TINTS[species][this.look] ?? 0xffffff;
    this.view.addChild(this.body);
    if (stage === 'egg') {
      if (living) this.drawLivingEggs();
      else this.drawEggs(r);
    } else if (species === 'glowfin') this.drawGlowfin(living);
    else if (species === 'eel' || species === 'horse' || (living && species !== 'ray')) {
      // Phase 22: the kiln eel and the chime seahorse only have their jointed rigs (both creature modes).
      const young = stage === 'young';
      const shape = this.traits.shape ?? 0;
      const rig = this.shoreRig =
        species === 'eel' ? new KilnEelRig(young, this.traits.pattern, this.phase, shape, EEL_LOOKS[this.look])
        : species === 'horse' ? new ChimeHorseRig(young, this.traits.pattern, this.phase, shape, HORSE_LOOKS[this.look])
        : new { puffcap: PuffcapRig, crab: TinkerRig, shrimp: LanternShrimpRig, snail: CinderRig }[species as 'puffcap' | 'crab' | 'shrimp' | 'snail'](young, this.traits.pattern, this.phase, shape);
      this.body.addChild(rig.view);
      this.emissive.addChild(rig.markings);
      this.glow.addChild(rig.halo);
      this.parts.dots = rig.markings;
      this.parts.halo = rig.halo;
      batchAll(rig.view);
    } else if (species === 'puffcap') this.drawPuffcap();
    else if (species === 'crab') this.drawCrab(r);
    else if (species === 'shrimp') this.drawShrimp();
    else if (species === 'snail') this.drawSnail();
    else this.drawRay(living);
    if (stage !== 'egg' && !this.shoreRig) this.drawPattern();
    if (stage !== 'egg' && living && !getCreatureArt()[species]) this.drawShade();
    if (stage !== 'egg' && (this.traits.heirloom || this.traits.choir)) this.drawMarks();
    if (stage !== 'egg' && this.traits.radiant) {
      // Radiant: a wider, brighter glow, and a soft radial aura around the whole body.
      this.parts.halo.scale.set(1.5);
      const core = CORE[this.species] ?? { x: 0, y: -2, w: 36, h: 24 };
      const k = this.stage === 'young' ? 0.7 : 1;
      const rx = Math.max(30, core.w * k * 1.15);
      const ry = Math.max(24, core.h * k * 1.15);
      this.aura = new Container();
      addSoftGlowHalo(this.aura, 0xfff0c0, 0.45, rx, ry, core.x * k, core.y * k);
      this.glow.addChildAt(this.aura, 0);
    }
    if (stage !== 'egg' && Creature3D.enabled()) {
      const sp = new Sprite(Texture.EMPTY);
      sp.anchor.set(0.5);
      sp.visible = false;
      this.sprite3d = sp;
      this.body.addChild(sp);
    }
  }

  /** Is the 3D model showing (rather than the 2D body that stands in until it loads)? */
  get modelled(): boolean {
    return this.c3Shown;
  }

  /** Draw the 3D model for this frame; while it shows, the 2D body and its crisp lights hide. */
  private render3d(dt: number, speed: number, pose: CritterPose, slow: number, fx: number): void {
    const sp3d = this.sprite3d;
    if (!sp3d) return;
    const cfg = MODEL3D[this.species];
    // Moving or still (with a little hysteresis so it does not flicker between clips).
    const moving = this.c3Clip === cfg.move ? speed > 4 : speed > 9;
    const rest = this.species === 'ray' && pose.resting;
    const clip = this.species === 'puffcap' ? 'Swim' : moving && !rest ? cfg.move : 'Idle';
    this.c3Clip = clip;
    const rate = clip === 'Idle' ? 1 : this.species === 'puffcap' ? 0.8 + speed / 120 : Math.min(2.2, 0.55 + speed / 55);
    const effectiveRate = rate * slow * (0.75 + 0.25 * pose.vigour);

    let shown = false;
    let activeSprite: Sprite = sp3d;
    // Directional creatures render live through their brief head-on turn (|faceAnim| < 0.82),
    // then return to the shared baked sheet and release their atlas slot. Puffcaps are radially
    // symmetric domes and stay on the baked sheet at full round width at all times.
    const turningLive = this.species !== 'puffcap' && Math.abs(this.faceAnim) < 0.82;
    // The meadow adult outgrows the shared sheet. Let the live atlas scale with desktop zoom.
    const form = { shape: this.traits.shape ?? 0, pattern: this.traits.pattern };
    const largeRay = !mobileProfile && this.species === 'ray' && this.stage === 'grown' && (pose.size ?? 1) >= 2;
    const res = largeRay ? 'full' : wildlife3dPool.sample(this.species, this.look, form, clip, cfg, LOOK3D[this.species][this.look], this.c3Phase, sp3d);

    if (turningLive || res === 'full') {
      if (!this.c3) {
        this.c3 = new Creature3D(this.species as CreatureModel, { tilt: cfg.tilt, turn: cfg.turn, look: LOOK3D[this.species][this.look], form, units: cfg.units });
        this.body.addChild(this.c3.sprite);
      }
      if (this.c3.ready) {
        sp3d.visible = false;
        if (sp3d.texture !== Texture.EMPTY) wildlife3dPool.drop(sp3d);
        activeSprite = this.c3.sprite;
        shown = this.c3.render({
          dt, clip, rate: effectiveRate,
          heading: this.faceAnim, flip: fx, len: cfg.len, x: cfg.x, y: cfg.y, feet: cfg.floor,
          glow: 0.35 + 0.75 * pose.vigour,
        });
        if (shown) {
          this.c3Bounds.minX = this.c3.bounds.minX;
          this.c3Bounds.minY = this.c3.bounds.minY;
          this.c3Bounds.maxX = this.c3.bounds.maxX;
          this.c3Bounds.maxY = this.c3.bounds.maxY;
        }
      }
    }

    if (!shown && typeof res === 'object') {
      this.c3Phase = (this.c3Phase + (dt * effectiveRate) / Math.max(0.1, res.duration)) % 1;
      if (this.c3 && !turningLive) {
        this.c3.releaseSlot();
        this.c3.sprite.visible = false;
      }
      if (sp3d.texture !== res.texture) sp3d.texture = res.texture;
      const sc = res.cellWorld / Math.max(1, res.texture.width);
      // Undo the parent's horizontal turn-squash so baked 3D bodies keep their true width.
      const undoSquash = 1 / Math.max(0.06, Math.abs(fx));
      sp3d.scale.set(sc * undoSquash, sc);
      sp3d.position.set(res.offsetX, res.offsetY);
      sp3d.visible = true;
      activeSprite = sp3d;
      this.c3Bounds.minX = res.bounds.minX;
      this.c3Bounds.minY = res.bounds.minY;
      this.c3Bounds.maxX = res.bounds.maxX;
      this.c3Bounds.maxY = res.bounds.maxY;
      shown = true;
    } else if (!shown) {
      sp3d.visible = false;
      if (sp3d.texture !== Texture.EMPTY) wildlife3dPool.drop(sp3d);
      if (this.c3) this.c3.sprite.visible = false;
    }

    if (shown) {
      // The soft glow and the marks were drawn for the 2D body: lay them on this one.
      const bx = (this.c3Bounds.minX + this.c3Bounds.maxX) / 2;
      const by = (this.c3Bounds.minY + this.c3Bounds.maxY) / 2;
      const halo = this.parts.halo;
      if (halo) {
        this.haloMid ??= middleOf(halo);
        halo.rotation = 0;
        halo.position.set(bx + cfg.halo[0] * cfg.len - this.haloMid.x * halo.scale.x, by + cfg.halo[1] * cfg.len - this.haloMid.y * halo.scale.y);
      }
      const core = CORE[this.species] ?? { x: 0, y: 0 };
      const k = this.stage === 'young' ? 0.7 : 1;
      const s = cfg.mark[2] / k;
      for (const m of [this.heirloomMarks, this.choirMarks]) {
        if (!m) continue;
        m.rotation = 0;
        m.scale.set(s);
        m.position.set(bx + cfg.mark[0] * cfg.len - core.x * k * s, by + cfg.mark[1] * cfg.len - core.y * k * s);
      }
      for (const m of [this.choirAura, this.parts.sheen, this.aura]) {
        if (!m) continue;
        m.rotation = 0;
        m.scale.set(1);
        m.position.set(bx - core.x * k, by - core.y * k);
      }
    }
    if (shown !== this.c3Shown || shown) {
      this.c3Shown = shown;
      for (const ch of this.body.children) if (ch !== activeSprite) ch.visible = !shown;
      for (const ch of this.emissive.children) if (ch !== this.heirloomMarks && ch !== this.choirMarks) ch.visible = !shown;
    }
  }

  /**
   * Phase 22: an heirloom wears fine pearl-gold scrollwork over its body and a soft
   * gold sheen. Phase 23: a Choir-touched one carries the Choir's own colours (the one
   * exception to the colour rule): shimmering bands of cyan, violet and magenta over its
   * body, and a halo that slowly turns through them.
   */
  /** Colin (after Session B): shading for depth, over the core of the body (see `shades`). */
  private drawShade(): void {
    const core = CORE[this.species] ?? { x: 0, y: 0, w: 36, h: 24 };
    const k = this.stage === 'young' ? 0.7 : 1;
    const cx = core.x * k;
    const cy = core.y * k;
    const w = core.w * k;
    const h = core.h * k;
    const { under, over } = shades();
    const g = new Graphics();
    // The underside in shadow (light comes from the surface above)...
    g.ellipse(cx, cy + h * 0.32, w * 0.62, h * 0.5).fill(under);
    // ...and a soft light across the top of the back.
    g.ellipse(cx - w * 0.06, cy - h * 0.3, w * 0.46, h * 0.32).fill(over);
    this.body.addChild(g);
  }

  /**
   * Colin (after Session B): how far back in its tank it swims (0 front .. 1 back). Further
   * back it is drawn bluer and dimmer, as if through more water (the tank sets it, and its size).
   */
  fog = 0;
  private heirloomMarks?: Graphics;
  private choirMarks?: Graphics;
  private choirAura?: Container;
  private choirAuraSprite?: Sprite;
  private drawMarks(): void {
    // The core of the body (not its tentacles, feelers or tail), in rig units.
    const core = CORE[this.species] ?? { x: 0, y: 0, w: 36, h: 24 };
    const k = this.stage === 'young' ? 0.7 : 1;
    const cx = core.x * k;
    const cy = core.y * k;
    const w = core.w * k;
    const h = core.h * k;
    if (this.traits.heirloom) {
      const g = (this.heirloomMarks = new Graphics());
      // A scroll along the body: a long curl with little leaves, like engraving on old silver.
      g.moveTo(cx - w * 0.32, cy).bezierCurveTo(cx - w * 0.15, cy - h * 0.22, cx + w * 0.05, cy + h * 0.2, cx + w * 0.22, cy - h * 0.04)
        .stroke({ color: 0xfff0c8, width: 1.5, alpha: 0.95, cap: 'round' });
      for (const [u, dir] of [[-0.24, -1], [-0.08, 1], [0.08, -1], [0.18, 1]] as const) {
        const x = cx + w * u;
        const y = cy + Math.sin(u * 9) * h * 0.08;
        g.moveTo(x, y).quadraticCurveTo(x + 3, y + dir * 4, x + 5.5, y + dir * 2).stroke({ color: 0xfff0c8, width: 1.1, alpha: 0.9, cap: 'round' });
      }
      // A little rosette, the line's mark.
      const rx = cx + w * 0.24;
      const ry = cy - h * 0.05;
      for (let i = 0; i < 6; i++) g.circle(rx + Math.cos((i / 6) * Math.PI * 2) * 2.2, ry + Math.sin((i / 6) * Math.PI * 2) * 2.2, 1.1).fill({ color: 0xfff0c8 });
      g.circle(rx, ry, 1.2).fill({ color: 0xffffff });
      // Pearly, warmer colouring.
      this.tint = mulTint(this.tint, 0xfff3e2);
      for (let i = 0; i < 6; i++) g.circle(cx - w * 0.3 + (i * w * 0.6) / 5, cy - h * 0.3 + ((i * 37) % 7) * h * 0.06, 0.8).fill({ color: 0xfff6dc });
      this.emissive.addChild(g);
      const sheen = new Container();
      addSoftGlowHalo(sheen, 0xf6e2b0, 0.34, w * 0.85, h * 0.85, cx, cy);
      this.glow.addChildAt(sheen, 0);
      this.parts.sheen = sheen;
    }
    if (this.traits.choir) {
      const g = (this.choirMarks = new Graphics());
      const C = [0x5ff0ff, 0xa27cff, 0xff5ad8];
      // Three fine curved bands over the body, like the Choir's rings seen edge-on.
      for (let i = 0; i < 3; i++) {
        const x = cx - w * 0.2 + i * w * 0.2;
        g.moveTo(x - w * 0.04, cy - h * 0.36).quadraticCurveTo(x + w * 0.07, cy, x - w * 0.04, cy + h * 0.36).stroke({ color: C[i], width: 1.3, alpha: 0.9, cap: 'round' });
      }
      for (let i = 0; i < 5; i++) g.circle(cx - w * 0.28 + i * w * 0.14, cy - h * 0.4 + (i % 2) * h * 0.1, 0.9).fill({ color: C[i % 3] });
      this.emissive.addChild(g);
      const aura = (this.choirAura = new Container());
      this.choirAuraSprite = addSoftGlowHalo(aura, 0xffffff, 0.4, w * 0.95, h * 1.0, cx, cy);
      this.glow.addChildAt(aura, 0);
      // A paler, faintly lilac body, as if lit from inside by the Choir.
      this.tint = mulTint(this.tint, 0xe6dcff);
    }
  }

  /** Milestone 9: the glow pattern trait (pattern 0 is the one each species was first drawn with). */
  private drawPattern(): void {
    const p = this.traits.pattern;
    if (!p) return;
    const sp = this.species;
    const d = this.parts.dots as Graphics;
    if (sp === 'glowfin') {
      d.clear();
      if (p === 1) for (const [x, y] of [[-12, -4], [-7, 3], [-3, -6], [1, 4], [4, -2], [-10, 6], [-15, 0]] as const) d.circle(x, y, 1).fill({ color: 0xf6f0b0 });
      else for (const x of [-10, -4, 2]) d.moveTo(x + 0.6, -9).quadraticCurveTo(x + 3.4, 0, x + 0.6, 9).stroke({ color: 0xf6f0b0, width: 0.9 });
    } else if (sp === 'puffcap') {
      const dc = this.parts.dots;
      dc.removeChildren().forEach((ch) => ch.destroy());
      if (p === 1) for (let i = 0; i < 9; i++) dc.addChild(emissiveDotSprite(0xfff2c0, -16 + i * 4, 3.6, 1));
      else for (let i = 0; i < 7; i++) {
        const a = Math.PI + (i / 6) * Math.PI;
        dc.addChild(emissiveStreakSprite(0xfff2c0, Math.cos(a) * 4, -5 + Math.sin(a) * 3, Math.cos(a) * 14, -3 + Math.sin(a) * 10, 0.9));
      }
    } else if (sp === 'ray') {
      const g = new Graphics();
      if (p === 1) for (const [x, y, rad] of [[-12, -1, 1.4], [-6, 2, 1.1], [-2, -3, 1.5], [4, 1, 1.2], [-15, 3, 0.9], [8, -3, 0.9]] as const) g.circle(x, y, rad).fill({ color: 0xfff0c0 });
      else {
        // Luminous ring markings nestled across the ray's dappled back.
        for (const [x, y, rx, ry] of [[-9, -2.5, 3.2, 2.2], [-1.5, -4.5, 3.8, 2.5], [6, -2.5, 3, 2], [-3.5, 1.5, 2.8, 1.9], [3.5, 0.8, 2.5, 1.7]] as const) {
          g.ellipse(x, y, rx, ry).stroke({ color: 0xfff0c0, width: 1.1, alpha: 0.92 });
        }
      }
      this.emissive.addChild(g);
      this.parts.dots = g;
    } else if (sp === 'crab') {
      if (p === 1) for (const [x, y] of [[-8, -5], [-3, -8], [3, -7], [7, -4], [-1, -3]] as const) d.circle(x, y, 0.9).fill({ color: 0xffc860 });
      else {
        const tips = new Graphics().circle(14.4, -3.2, 1.3).fill({ color: 0xffc860 }).circle(13.8, -1.8, 1).fill({ color: 0xffc860 });
        tips.position.copyFrom(this.parts.claw.position);
        this.emissive.addChild(tips);
        this.parts.tips = tips;
      }
    } else if (sp === 'snail') {
      d.clear();
      if (p === 1) for (let i = 0; i < 6; i++) d.circle(-12 + i * 5, 3.2, 0.9).fill({ color: 0xffa040 });
      else
        for (let k = 0; k < 18; k++) {
          const a = k * 0.55;
          const r = 9.5 - k * 0.42;
          d.circle(-2 + Math.cos(a) * r, -9 + Math.sin(a) * r * 0.9, 0.7).fill({ color: 0xffa040 });
        }
    } else if (sp === 'shrimp') {
      d.clear();
      if (p === 1) for (let i = 0; i < 6; i++) {
        const x = 10 - i * 4.4;
        const y = -Math.sin((i / 6) * Math.PI * 0.8) * 3 - 1;
        d.moveTo(x - 1.2, y - 4 + i * 0.4).lineTo(x - 1.2, y + 4 - i * 0.4).stroke({ color: 0xffd070, width: 0.8 });
      }
      else {
        for (let i = 0; i < 3; i++) d.circle(9 - i * 4.4, 2, 0.7).fill({ color: 0xffd070 });
        d.circle(-19, 0.5, 2.4).fill({ color: 0xffd070 });
      }
    }
  }

  /** Base scale for this species and stage. */
  private baseScale(): number {
    if (this.stage === 'egg') return 1;
    const young = this.stage === 'young';
    if (this.species === 'glowfin') return young ? 0.62 : 0.88;
    if (this.species === 'puffcap') return young ? 0.85 : 1.3;
    if (this.species === 'crab') return young ? 0.8 : 1.15;
    if (this.species === 'shrimp') return young ? 0.75 : 1.05;
    if (this.species === 'snail') return young ? 0.8 : 1.2;
    if (this.species === 'eel') return young ? 0.85 : 1.1;
    if (this.species === 'horse') return young ? 0.85 : 1.2;
    return young ? 0.85 : 1.25;
  }

  // ---- Glowfin ----
  private drawGlowfin(living: boolean): void {
    const L = GLOWFIN_LOOKS[this.look];
    const young = this.stage === 'young';
    if (living) {
      this.glowfinRig = new GlowfinRig(L, young, this.phase, this.traits.shape ?? 0);
      this.body.addChild(this.glowfinRig.body);
    } else this.drawOriginalGlowfin();
    const anchor = this.glowfinRig?.lure;
    const lure = new Graphics().circle(0, 0, young && living ? 2.1 : 2.6).fill({ color: L.lure });
    lure.position.set(anchor?.x ?? 21, anchor?.y ?? -17);
    // A row of tiny lume dots along the side (shows on grown fish).
    const dots = new Graphics();
    for (let i = 0; i < 5; i++) dots.circle(-12 + i * 5, 1.5, 0.8).fill({ color: 0xf6f0b0 });
    this.emissive.addChild(lure, dots);
    this.parts.dots = dots;
    const halo = new Container();
    addSoftGlowHalo(halo, L.lure, 0.85, 18);
    halo.position.copyFrom(lure.position);
    this.glow.addChild(halo);
    this.parts.halo = halo;
    this.parts.lure = lure;
  }

  private drawOriginalGlowfin(): void {
    const L = GLOWFIN_LOOKS[this.look];
    const young = this.stage === 'young';
    const tail = new Graphics();
    // A soft fan tail with ray lines.
    tail.moveTo(0, 0).bezierCurveTo(-6, -10, -14, -12, -15, -8).quadraticCurveTo(-10, 0, -15, 8).bezierCurveTo(-14, 12, -6, 10, 0, 0).fill({ color: L.fin, alpha: 0.9 });
    for (const a of [-0.5, 0, 0.5]) tail.moveTo(-1, 0).lineTo(-12, a * 16).stroke({ color: L.stripe, width: 0.8, alpha: 0.6 });
    tail.x = -15;
    const g = new Graphics();
    // Rounded dorsal fin (lobes, not spikes).
    g.moveTo(-10, -8).bezierCurveTo(-8, -17, 2, -18, 6, -9).closePath().fill({ color: L.fin });
    g.moveTo(-6, -10).lineTo(-4, -15).moveTo(0, -10).lineTo(1, -15).stroke({ color: L.stripe, width: 0.8, alpha: 0.6 });
    // Round body with a soft belly.
    g.ellipse(0, 0, 18, 11.5).fill({ color: L.body });
    g.ellipse(1, 5, 14, 5.5).fill({ color: L.belly, alpha: 0.75 });
    g.ellipse(-2, -6, 12, 3).fill({ color: 0xffffff, alpha: 0.12 });
    // Curved stripes.
    for (const x of [-10, -4, 2]) g.moveTo(x, -10.5).quadraticCurveTo(x + 3, 0, x, 10.5).stroke({ color: L.stripe, width: 2.2, alpha: 0.75 });
    // Scale texture.
    for (let i = 0; i < 10; i++) {
      const sx = -12 + (i % 5) * 5;
      const sy = -2 + Math.floor(i / 5) * 5;
      g.moveTo(sx + Math.cos(0.2) * 2, sy + Math.sin(0.2) * 2)
        .arc(sx, sy, 2, 0.2, Math.PI - 0.2)
        .stroke({ color: L.stripe, width: 0.5, alpha: 0.35 });
    }
    // Gill line, a blush and a small closed smile: no teeth.
    g.moveTo(6, -7).quadraticCurveTo(9, 0, 6, 7).stroke({ color: L.stripe, width: 1, alpha: 0.6 });
    g.ellipse(12, 4, 3, 1.8).fill({ color: 0xff9a9a, alpha: 0.35 });
    g.moveTo(15.5, 3).quadraticCurveTo(17, 4.6, 18.2, 3.2).stroke({ color: 0x5a2a2a, width: 0.8, alpha: 0.7 });
    // Big friendly eye with two catchlights.
    const er = young ? 5 : 4.2;
    g.circle(11, -2.5, er + 1).fill({ color: L.belly, alpha: 0.6 });
    g.circle(11, -2.5, er).fill({ color: 0x161214 });
    g.circle(12.2, -3.9, er * 0.38).fill({ color: 0xffffff, alpha: 0.9 });
    g.circle(9.8, -1.2, er * 0.16).fill({ color: 0xffffff, alpha: 0.7 });
    // Lure stalk.
    g.moveTo(10, -9).bezierCurveTo(12, -19, 19, -22, 21, -17).stroke({ color: L.stripe, width: 1.3 });
    // Pectoral fin (animated).
    const pec = new Graphics();
    pec.moveTo(0, 0).bezierCurveTo(-3, 4, -8, 6, -9, 3).quadraticCurveTo(-5, 1, 0, 0).fill({ color: L.fin, alpha: 0.85 });
    pec.position.set(4, 3);
    this.body.addChild(tail, g, pec);
    this.parts.tail = tail;
    this.parts.pec = pec;
  }

  // ---- Puffcap ----
  private drawPuffcap(): void {
    const bell = new Graphics();
    // Bell: translucent peach, a deeper inner bell and three apricot lobes.
    bell.moveTo(-17, 2).bezierCurveTo(-18, -16, 18, -16, 17, 2).closePath().fill({ color: 0xf2d2b6, alpha: 0.82 });
    bell.moveTo(-12, 1).bezierCurveTo(-12, -10, 12, -10, 12, 1).closePath().fill({ color: 0xf7e2cc, alpha: 0.5 });
    for (const x of [-6, 0, 6]) bell.ellipse(x, -4, 3.2, 3.8).fill({ color: 0xe3956a, alpha: 0.7 });
    bell.ellipse(-6, -10, 6, 2.4).fill({ color: 0xffffff, alpha: 0.35 });
    // Frilled rim.
    for (let i = 0; i < 9; i++) {
      const x = -16 + i * 4;
      bell.ellipse(x, 2.5, 2.4, 1.6).fill({ color: 0xe8b894, alpha: 0.9 });
    }
    // Two dark eye spots (ocelli) on the rim, so it seems to look at you.
    bell.circle(-5, -0.5, 1.6).fill({ color: 0x2a1a18 });
    bell.circle(5, -0.5, 1.6).fill({ color: 0x2a1a18 });
    bell.circle(-4.5, -1, 0.5).fill({ color: 0xffffff, alpha: 0.8 });
    bell.circle(5.5, -1, 0.5).fill({ color: 0xffffff, alpha: 0.8 });
    const tent = new Graphics();
    this.body.addChild(tent, bell);
    this.parts.bell = bell;
    this.parts.tent = tent;
    // Glowing polka dots on the bell (shared sprite texture for batching).
    const dots = new Container();
    for (const [x, y, r] of [[-11, -5, 1.4], [-8, -11, 1.2], [-2, -12.5, 1.3], [4, -11.5, 1.1], [10, -8, 1.4], [12, -3, 1], [-13, -1, 0.9]] as const)
      dots.addChild(emissiveDotSprite(0xfff2c0, x, y, r));
    this.emissive.addChild(dots);
    this.parts.dots = dots;
    const halo = new Container();
    addSoftGlowHalo(halo, 0xffd9a0, 0.5, 26, 18, 0, -5);
    this.glow.addChild(halo);
    this.parts.halo = halo;
  }

  // ---- Dapple ray ----
  private drawRay(living: boolean): void {
    if (living) {
      this.rayRig = new DappleRayRig(this.stage === 'young', this.phase, this.traits.shape ?? 0);
      this.body.addChild(this.rayRig.view);
    } else {
      const disc = new Graphics();
      const tail = new Graphics();
      this.body.addChild(tail, disc);
      this.parts.disc = disc;
      this.parts.tail = tail;
    }
    const tip = new Graphics().circle(0, 0, 1.4).fill({ color: 0xfff0c0 });
    this.emissive.addChild(tip);
    this.parts.tip = tip;
    const halo = new Container();
    addSoftGlowHalo(halo, 0xffe0a0, 0.6, 10);
    this.glow.addChild(halo);
    this.parts.halo = halo;
  }

  /** Redraw the ray's disc with a ripple running along its wing edges. */
  private paintRay(time: number, speed: number, droop: number): void {
    const d = this.parts.disc as Graphics;
    d.clear();
    const rx = 21;
    const ry = 7.5;
    const pts: number[] = [];
    const amp = 2.2 + Math.min(1, speed / 60) * 2;
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const ex = Math.cos(a) * rx;
      // The wing edges (top and bottom of the outline, seen from the side-above) ripple from front to back.
      const edge = Math.abs(Math.sin(a));
      const wave = Math.sin(ex * 0.25 - time * (4 + speed * 0.05) + this.phase) * amp * edge;
      pts.push(ex, Math.sin(a) * ry + wave - edge * droop);
    }
    d.poly(pts).fill({ color: 0xc8b08a });
    // Darker far edge and paler belly rim, for depth.
    d.ellipse(0, -3, 17, 3).fill({ color: 0x9c845e, alpha: 0.35 });
    d.ellipse(0, 5, 17, 2).fill({ color: 0xf0e2c4, alpha: 0.5 });
    // Dapples: dark spots with pale rings.
    for (const [x, y, r] of [[-12, -1, 2.4], [-6, 2, 1.8], [-2, -3, 2.6], [4, 1, 2], [-15, 3, 1.4], [8, -3, 1.3], [-9, -4, 1.2]] as const) {
      d.circle(x, y, r + 1).fill({ color: 0xf2e6c8, alpha: 0.55 });
      d.circle(x, y, r).fill({ color: 0x7a5a3c, alpha: 0.85 });
    }
    // Head bumps with big eyes on top.
    for (const ex of [11, 15.5]) {
      d.ellipse(ex, -5.5, 3.2, 2.8).fill({ color: 0xbca27a });
      d.circle(ex, -6, 2.3).fill({ color: 0x1a1612 });
      d.circle(ex + 0.8, -6.9, 0.8).fill({ color: 0xffffff, alpha: 0.9 });
    }
    // A small smile at the front edge.
    d.moveTo(17, 1.5).quadraticCurveTo(19, 3, 20.5, 1.2).stroke({ color: 0x5a4030, width: 0.8, alpha: 0.6 });
  }

  // ---- Tinker crab (milestone 7, kelp forest: curious but wary) ----
  private drawCrab(r: () => number): void {
    const legs = new Graphics();
    const shell = new Graphics();
    // Carapace: a low dome, mottled rust-brown, with a paler rim.
    shell.moveTo(-15, 2).bezierCurveTo(-15, -12, 15, -12, 15, 2).quadraticCurveTo(0, 6, -15, 2).fill({ color: 0x8a5a3a });
    shell.moveTo(-13, 1).bezierCurveTo(-12, -8, 12, -8, 13, 1).stroke({ color: 0xc08a5a, width: 1, alpha: 0.6 });
    shell.ellipse(-4, -6, 7, 2.4).fill({ color: 0xffffff, alpha: 0.12 });
    for (let i = 0; i < 6; i++) shell.circle(-10 + r() * 20, -6 + r() * 6, 0.8 + r() * 1.2).fill({ color: 0x5a3422, alpha: 0.7 });
    // What it has glued to its back: metal flakes, a bit of shell, a curl of kelp.
    const flakes = [0x8e9a9c, 0x7a685a, 0xa8402e, 0xa9b4b6];
    for (let i = 0; i < 5; i++) {
      const x = -11 + i * 5 + r() * 2;
      const y = -9 - r() * 3 + Math.abs(x) * 0.12;
      const w = 2.4 + r() * 2.2;
      const a = (r() - 0.5) * 1.2;
      shell.poly([x - w * Math.cos(a), y - w * Math.sin(a) - 1, x + w * Math.cos(a), y + w * Math.sin(a) - 2, x + w * 0.6, y + 1.6, x - w, y + 1.2]).fill({ color: flakes[i % 4] });
      shell.moveTo(x - w * 0.6, y - 1).lineTo(x + w * 0.5, y - 1.6).stroke({ color: 0xffffff, width: 0.5, alpha: 0.35 });
    }
    shell.moveTo(4, -11).quadraticCurveTo(7, -18, 3, -21).stroke({ color: 0x7a6a30, width: 1.6, cap: 'round' });
    shell.circle(3, -21, 1.6).fill({ color: 0xa8923e });
    // Eye stalks with small dark eyes; the shine on them is emissive (they catch the lamp).
    for (const ex of [8, 12]) {
      shell.moveTo(ex - 1, -4).lineTo(ex + 1, -11).stroke({ color: 0x8a5a3a, width: 1.4 });
      shell.circle(ex + 1, -12, 1.9).fill({ color: 0x1a1210 });
    }
    // A small mouth line under the front: no grin, just a hint of mouthparts.
    shell.moveTo(13, 1).lineTo(15.5, 2.2).stroke({ color: 0x4a2a1a, width: 0.7, alpha: 0.7 });
    // Claws (animated) with a few tiny teeth on the inner edge.
    const claw = new Graphics();
    claw.moveTo(0, 0).lineTo(5, -2).stroke({ color: 0x8a5a3a, width: 2.4, cap: 'round' });
    claw.ellipse(8, -3, 4.2, 2.8).fill({ color: 0x9a6440 });
    claw.moveTo(10, -5).quadraticCurveTo(14, -6, 14.5, -3.4).lineTo(11.5, -3).closePath().fill({ color: 0x9a6440 });
    claw.moveTo(10, -1).quadraticCurveTo(13.5, 0, 14, -2.2).lineTo(11.5, -2.6).closePath().fill({ color: 0x7a4a30 });
    for (const tx of [11.6, 12.6, 13.5]) claw.poly([tx, -3.3, tx + 0.4, -2.6, tx + 0.8, -3.3]).fill({ color: 0xe8d8c0, alpha: 0.85 });
    claw.position.set(10, 1);
    this.body.addChild(legs, claw, shell);
    this.parts.legs = legs;
    this.parts.claw = claw;
    const eyes = new Graphics();
    for (const ex of [9, 13]) eyes.circle(ex + 0.4, -12.6, 0.7).fill({ color: 0xffc860 });
    this.emissive.addChild(eyes);
    this.parts.dots = eyes;
    const halo = new Graphics();
    for (const ex of [9, 13]) halo.circle(ex, -12, 4).fill({ color: 0xffb040, alpha: 0.6 });
    this.glow.addChild(halo);
    this.parts.halo = halo;
  }

  // ---- Lantern shrimp (milestone 7) ----
  private drawShrimp(): void {
    const g = new Graphics();
    // A see-through curved body in segments, with the gut line showing.
    const segs = 6;
    for (let i = 0; i < segs; i++) {
      const x = 10 - i * 4.4;
      const y = -Math.sin((i / segs) * Math.PI * 0.8) * 3 - 1;
      const rad = 5.2 - i * 0.55;
      g.ellipse(x, y, 3.2, rad).fill({ color: 0xf0c8a0, alpha: 0.45 });
      g.ellipse(x, y - rad * 0.4, 2.6, rad * 0.4).fill({ color: 0xffffff, alpha: 0.15 });
      g.moveTo(x - 1.5 + Math.cos(-1.1) * rad, y + Math.sin(-1.1) * rad)
        .arc(x - 1.5, y, rad, -1.1, 1.1)
        .stroke({ color: 0xe8a070, width: 0.6, alpha: 0.55 });
    }
    g.moveTo(10, -1).quadraticCurveTo(0, -4, -14, 0).stroke({ color: 0xc8704a, width: 0.8, alpha: 0.5 });
    // Head with a short rostrum, one big dark eye, and long antennae.
    g.ellipse(13, -2, 5, 4.4).fill({ color: 0xf0c8a0, alpha: 0.55 });
    g.moveTo(16, -4).lineTo(22, -6).stroke({ color: 0xe8b08a, width: 1, alpha: 0.8 });
    g.circle(15, -4, 2.2).fill({ color: 0x1a1210 });
    g.circle(15.7, -4.8, 0.7).fill({ color: 0xffffff, alpha: 0.85 });
    // Tail fan.
    g.moveTo(-15, 0).lineTo(-22, -4).lineTo(-21, 1).lineTo(-23, 5).closePath().fill({ color: 0xf0c8a0, alpha: 0.55 });
    const feelers = new Graphics();
    const legs = new Graphics();
    this.body.addChild(legs, g, feelers);
    this.parts.feelers = feelers;
    this.parts.legs = legs;
    // A row of amber lights down its side.
    const dots = new Graphics();
    for (let i = 0; i < 5; i++) dots.circle(9 - i * 4.4, 2 - Math.sin((i / 6) * Math.PI * 0.8) * 3, 0.9).fill({ color: 0xffd070 });
    this.emissive.addChild(dots);
    this.parts.dots = dots;
    const halo = new Container();
    addSoftGlowHalo(halo, 0xffc060, 0.45, 22, 10, 0, 1);
    this.glow.addChild(halo);
    this.parts.halo = halo;
  }

  // ---- Cinder snail (milestone 10, the trench's vent field) ----
  private drawSnail(): void {
    const foot = new Graphics();
    const shell = new Graphics();
    // The coiled shell: dark iron with mineral crust, its whorls outlined.
    shell.circle(-2, -9, 10.5).fill({ color: 0x3a3634 });
    shell.circle(-2, -9, 10.5).stroke({ color: 0x5a524c, width: 1.4 });
    for (let k = 0; k < 3; k++) shell.circle(-2 + k * 1.2, -9 - k * 0.6, 7.5 - k * 2.4).stroke({ color: 0x24201e, width: 1.2, alpha: 0.9 });
    shell.ellipse(-5, -15, 5, 2).fill({ color: 0xffffff, alpha: 0.12 });
    for (const [x, y] of [[-9, -6], [-6, -16], [3, -15], [6, -6]] as const) shell.circle(x, y, 1.6).fill({ color: 0x6a5a4a, alpha: 0.8 });
    // The foot: a long scaly sole with iron scales overlapping along it.
    foot.moveTo(-14, 3).quadraticCurveTo(-4, -3, 12, -2).quadraticCurveTo(17, -1, 17, 2).quadraticCurveTo(4, 5, -14, 3).fill({ color: 0x5a4e46 });
    for (let i = 0; i < 7; i++) foot.ellipse(-11 + i * 4, 0.5, 2.6, 2).fill({ color: i % 2 ? 0x2e2a28 : 0x3e3834 });
    // Small eye stalks; their tips catch the lamp.
    foot.moveTo(13, -2).lineTo(16, -8).moveTo(15, -2).lineTo(19, -7).stroke({ color: 0x5a4e46, width: 1.1 });
    foot.circle(16, -8.6, 1.1).fill({ color: 0x1a1210 }).circle(19, -7.6, 1.1).fill({ color: 0x1a1210 });
    this.body.addChild(foot, shell);
    this.parts.foot = foot;
    this.parts.shell = shell;
    // Seams of warm ember light along the whorls.
    const dots = new Graphics();
    dots.arc(-2, -9, 10.5, -2.6, 0.2).stroke({ color: 0xffa040, width: 1 });
    dots.moveTo(-0.8 + Math.cos(0.4) * 5.1, -9.6 + Math.sin(0.4) * 5.1)
      .arc(-0.8, -9.6, 5.1, 0.4, 3.4)
      .stroke({ color: 0xffa040, width: 0.9 });
    this.emissive.addChild(dots);
    this.parts.dots = dots;
    const halo = new Container();
    addSoftGlowHalo(halo, 0xff8030, 0.45, 22, 16, -2, -8);
    this.glow.addChild(halo);
    this.parts.halo = halo;
  }

  // ---- Eggs ----
  private drawPaintedEggs(tex: Texture): void {
    this.eggsPainted = true;
    this.eggs = new Container();
    const sprite = new Sprite(tex);
    // The same painting again, faint and unlit: the clutch glows a little from inside.
    const inner = new Sprite(tex);
    for (const s of [sprite, inner]) {
      s.anchor.set(0.5, 1);
      s.position.y = 3;
      s.scale.set(EGG_WIDTH[this.species] / tex.width);
    }
    inner.alpha = 0.3;
    this.eggs.addChild(sprite);
    this.body.addChild(new Graphics().ellipse(0, 2, EGG_WIDTH[this.species] * 0.46, 3).fill({ color: 0x1d2a2a, alpha: 0.4 }), this.eggs);
    this.parts.dots = new Container();
    this.parts.dots.addChild(inner);
    this.emissive.addChild(this.parts.dots);
    const halo = new Container();
    addSoftGlowHalo(halo, 0xffc788, 0.48, 28, 20, 0, -8);
    this.parts.halo = halo;
    this.glow.addChild(halo);
  }

  private drawLivingEggs(): void {
    const painted = getCreatureArt()[`egg_${this.species}`];
    if (painted) return this.drawPaintedEggs(painted);
    const g = new Graphics();
    const em = new Graphics();
    const embryo = new Graphics();
    this.eggs = new Container();
    const sp = this.species;
    const colours: Record<SpeciesId, number> = { glowfin: 0x97a87c, puffcap: 0xda8a8e, ray: 0xad7955, crab: 0xb87563, shrimp: 0xd5a587, snail: 0xc37b50, eel: 0xb06a40, horse: 0xe8d6b0 };
    const colour = colours[sp];
    g.ellipse(0, 2, 17, 3).fill({ color: 0x56493f, alpha: 0.55 });
    if (sp === 'ray') {
      g.moveTo(-18, 0).quadraticCurveTo(-14, -8, -17, -17).quadraticCurveTo(0, -22, 15, -16)
        .quadraticCurveTo(12, -9, 18, 0).quadraticCurveTo(0, -5, -18, 0).fill(0x624b44)
        .moveTo(-13, -13).quadraticCurveTo(0, -18, 12, -13).quadraticCurveTo(8, -7, 13, -4)
        .quadraticCurveTo(0, -7, -13, -4).fill({ color: colour, alpha: 0.87 });
      for (const sign of [-1, 1]) g.moveTo(sign * 14, -14).quadraticCurveTo(sign * 22, -21, sign * 23, -14)
        .moveTo(sign * 15, -2).quadraticCurveTo(sign * 22, 2, sign * 24, -2).stroke({ color: 0x9d785c, width: 1.7 });
      embryo.moveTo(-9, -9).quadraticCurveTo(0, -19, 8, -9).quadraticCurveTo(0, -5, -9, -9).fill(0xd9ab7c)
        .moveTo(-4, -9).quadraticCurveTo(-9, -6, -12, -8).stroke({ color: 0xd7a684, width: 1.1 });
      em.circle(4, -10, 1.15).fill(0xffcd89);
    } else {
      const count = sp === 'shrimp' ? 7 : sp === 'crab' ? 8 : sp === 'puffcap' ? 3 : 5;
      for (let i = 0; i < count; i++) {
        const x = (i - (count - 1) * 0.5) * (sp === 'puffcap' ? 9 : 5);
        const rise = Math.sin((i + 0.5) / count * Math.PI);
        const y = sp === 'puffcap' ? -8 - rise * 12 : -4 - rise * 5 + i % 2 * 3;
        if (sp === 'puffcap') g.moveTo(x * 0.4, 1).quadraticCurveTo(x - 3, y + 9, x, y).stroke({ color: 0xba8583, width: 2.3 });
        const rx = sp === 'puffcap' ? 6.6 : sp === 'glowfin' ? 5.8 : 4.2;
        const ry = sp === 'snail' ? 7 : sp === 'puffcap' ? 4.1 : 4.7;
        g.ellipse(x, y, rx, ry).fill({ color: colour, alpha: 0.92 })
          .ellipse(x - 1, y - 1.5, rx * 0.73, ry * 0.57).fill({ color: 0xf1d8a6, alpha: 0.5 });
        embryo.moveTo(x - rx * 0.45, y + 0.8).quadraticCurveTo(x - 0.5, y + ry * 0.69, x + rx * 0.42, y - 0.6)
          .stroke({ color: 0x755456, width: 1.5, alpha: 0.84 });
        em.circle(x + 0.9, y - 0.9, 1.2).fill({ color: 0xffcf92, alpha: 0.78 });
      }
    }
    this.eggs.addChild(embryo);
    this.body.addChild(g, this.eggs);
    this.emissive.addChild(em);
    this.parts.dots = em;
    const halo = new Container();
    addSoftGlowHalo(halo, 0xffc788, 0.48, 26, 18, 0, -6);
    this.parts.halo = halo;
    this.glow.addChild(this.parts.halo);
  }

  private drawEggs(r: () => number): void {
    if (this.species === 'ray') return this.drawEggCase();
    if (this.species === 'puffcap') return this.drawPolyp();
    const g = new Graphics();
    const em = new Graphics();
    // Milestone 9: crab and shrimp clutches (laid in the Hatchery) are amber and coral, not glowfin green.
    const egg = this.species === 'crab' ? 0xe8a060 : this.species === 'shrimp' ? 0xf0c890 : this.species === 'snail' ? 0xd8a070 : 0xd8e890;
    const spots: [number, number, number][] = [];
    for (let i = 0; i < 8; i++) {
      const a = r() * Math.PI;
      const d = Math.sqrt(r()) * 9;
      spots.push([Math.cos(a) * d * 1.3, -Math.sin(a) * d * 0.8 - 3, 3.6 + r() * 1.4]);
    }
    spots.sort((a, b) => a[1] - b[1]);
    g.ellipse(0, 1, 13, 3).fill({ color: 0x3a3a28, alpha: 0.35 });
    for (const [x, y, rad] of spots) {
      g.circle(x, y, rad).fill({ color: egg, alpha: 0.55 });
      g.circle(x, y, rad).stroke({ color: 0xf2f6c8, width: 0.7, alpha: 0.7 });
      // A curled fry inside, with a dot of an eye.
      const fryR = rad * 0.5;
      g.moveTo(x + Math.cos(0.6) * fryR, y + 0.3 + Math.sin(0.6) * fryR)
        .arc(x, y + 0.3, fryR, 0.6, Math.PI * 1.6)
        .stroke({ color: 0x8a7a40, width: 0.9, alpha: 0.75 });
      g.circle(x + rad * 0.25, y - rad * 0.25, 0.8).fill({ color: 0x141414 });
      g.circle(x - rad * 0.35, y - rad * 0.4, rad * 0.25).fill({ color: 0xffffff, alpha: 0.45 });
      em.circle(x, y, rad * 0.45).fill({ color: 0xf0f6b0, alpha: 0.6 });
    }
    this.body.addChild(g);
    this.emissive.addChild(em);
    this.parts.dots = em;
    const halo = new Container();
    addSoftGlowHalo(halo, 0xf0f6b0, 0.5, 24, 16, 0, -3);
    this.glow.addChild(halo);
    this.parts.halo = halo;
  }

  /** Milestone 9: a dapple ray egg case, a leathery pouch with curling tendrils and a curled ray inside. */
  private drawEggCase(): void {
    const g = new Graphics();
    const em = new Graphics();
    g.ellipse(0, 2, 15, 3).fill({ color: 0x3a3a28, alpha: 0.35 });
    for (const [x, y, sx] of [[-12, -10, -1], [12, -10, 1], [-12, 0, -1], [12, 0, 1]] as const)
      g.moveTo(x, y).bezierCurveTo(x + sx * 5, y - 4, x + sx * 7, y + 3, x + sx * 4, y + 6).stroke({ color: 0x5a4a30, width: 1.2 });
    g.roundRect(-12, -12, 24, 13, 4).fill({ color: 0x6a5434, alpha: 0.92 });
    g.roundRect(-10, -10, 20, 9, 3).fill({ color: 0xa88a58, alpha: 0.45 });
    g.ellipse(-1, -6, 6, 2.4).fill({ color: 0xc8b08a, alpha: 0.7 });
    g.circle(3.5, -7, 0.8).fill({ color: 0x1a1612 });
    g.ellipse(-4, -10, 5, 1).fill({ color: 0xffffff, alpha: 0.2 });
    em.ellipse(-1, -6, 3, 1.2).fill({ color: 0xffe0a0, alpha: 0.5 });
    this.body.addChild(g);
    this.emissive.addChild(em);
    this.parts.dots = em;
    const halo = new Container();
    addSoftGlowHalo(halo, 0xffe0a0, 0.4, 24, 14, 0, -5);
    this.glow.addChild(halo);
    this.parts.halo = halo;
  }

  /** Milestone 9: a puffcap polyp, a little stalked cluster of buds that will bud off a young bell. */
  private drawPolyp(): void {
    const g = new Graphics();
    const em = new Graphics();
    g.ellipse(0, 1, 11, 3).fill({ color: 0x3a3a28, alpha: 0.35 });
    for (const [x, h] of [[-6, 11], [0, 16], [6, 12], [-2, 8]] as const) {
      g.moveTo(x, 0).quadraticCurveTo(x - 2, -h * 0.5, x, -h).stroke({ color: 0xe8c8a8, width: 1.6 });
      g.ellipse(x, -h - 2, 3.4, 2.8).fill({ color: 0xf2d2b6, alpha: 0.9 });
      g.ellipse(x, -h - 0.5, 3.6, 1).fill({ color: 0xe8b894 });
      em.circle(x, -h - 2.6, 1).fill({ color: 0xfff2c0 });
    }
    this.body.addChild(g);
    this.emissive.addChild(em);
    this.parts.dots = em;
    const halo = new Container();
    addSoftGlowHalo(halo, 0xffd9a0, 0.45, 20, 14, 0, -12);
    this.glow.addChild(halo);
    this.parts.halo = halo;
  }

  /** Move and animate. vx, vy: current velocity (sets facing and tilt). */
  update(dt: number, time: number, x: number, y: number, vx: number, vy: number, pose: CritterPose): void {
    this.stroke.strength = 0;
    const sleepy = pose.sleepy ?? 0;
    const vig = pose.vigour;
    const slow = 1 - sleepy * 0.6;
    const feeding = pose.feeding ?? 0;
    const t = time * slow + this.phase;
    // Phase 22: a tiny or giant one is drawn smaller or bigger (eggs are eggs).
    const s = this.baseScale() * (pose.size ?? 1) * (this.stage !== 'egg' && this.traits.size ? SIZE_SCALE[this.traits.size] : 1);
    const sp = Math.hypot(vx, vy);
    // Turn hysteresis + cooldown: commit to reversing only on intentional horizontal speed,
    // preventing jitter-flipping when many creatures cruise or slow near targets.
    if (this.turnCooldown > 0) this.turnCooldown = Math.max(0, this.turnCooldown - dt);
    const turnThresh = 12;
    if (this.turnCooldown <= 0) {
      if (vx > turnThresh && this.face !== 1) {
        this.face = 1;
        this.turnCooldown = 0.85;
      } else if (vx < -turnThresh && this.face !== -1) {
        this.face = -1;
        this.turnCooldown = 0.85;
      }
    }
    // Smooth 3D-like banking turn (~0.45s eased squash-through instead of a harsh 2D snap-flip).
    this.faceAnim += (this.face - this.faceAnim) * Math.min(1, dt * 3.2);
    const fx = Math.abs(this.faceAnim) < 0.06 ? 0.06 * this.face : this.faceAnim;
    const bankDip = 1 - (1 - Math.abs(this.faceAnim)) * 0.05;
    let rot = 0;
    let bob = 0;
    let sx = s;
    let sy = s * bankDip;
    if (this.stage === 'egg') {
      // Eggs only pulse gently.
      sy = s * (1 + Math.sin(t * 1.5) * 0.02);
      if (this.eggs) this.eggs.scale.y = 1 + Math.sin(t * 3) * (0.07 + 0.06 * vig) * (this.eggsPainted ? 0.25 : 1);
    } else if (this.shoreRig) {
      const rig = this.shoreRig;
      const ground = this.species === 'crab' || this.species === 'snail';
      // A crawler reverses over its planted legs rather than spinning edge-on.
      const slope = (pose.floorSlope ?? 0) * this.face;
      rig.update({ dt, time: t, speed: sp * slow, notice: pose.notice ?? 0, curious: pose.curious ?? 0,
        flow: (pose.current ?? 0) * this.face, floor: slope, feeding });
      rot = (rig.angle + (ground ? 0 : Math.atan2(vy, Math.abs(vx) + 30) * 0.25)) * this.face;
      bob = rig.offset;
      this.parts.dots.alpha = (this.stage === 'young' ? 0.64 : 1) * (0.36 + vig * 0.64);
      this.parts.halo.alpha = (0.4 + 0.2 * Math.sin(t * 2.1)) * vig;
      if (this.species === 'puffcap' && this.traits.radiant) {
        rig.halo.scale.set(rig.halo.scale.x * 1.7, rig.halo.scale.y * 1.7);
      }
      this.positionStroke(rig.stroke, x, y + bob, sx * fx, sy, rot);
    } else if (this.species === 'glowfin') {
      rot = Math.atan2(vy, Math.abs(vx) + 20) * 0.5 * this.face + sleepy * 0.25 * this.face;
      bob = Math.sin(t * 1.7) * 2;
      if (this.glowfinRig) {
        this.glowfinRig.update(dt, sp, pose.notice ?? 0, sleepy, 0, feeding);
        this.parts.lure.position.copyFrom(this.glowfinRig.lure);
        this.parts.halo.position.copyFrom(this.glowfinRig.lure);
        if (this.glowfinRig.feedStroke.strength) this.positionStroke(this.glowfinRig.feedStroke, x, y + bob, sx * fx, sy, rot);
      } else {
        this.parts.tail.rotation = Math.sin(t * (5 + sp * 0.08)) * 0.35;
        this.parts.pec.rotation = Math.sin(t * 6) * 0.4;
      }
      this.parts.dots.alpha = this.stage === 'grown' ? vig : 0.35 * vig;
      const lp = 0.75 + 0.25 * Math.sin(t * 3);
      this.parts.lure.alpha = 0.4 + 0.6 * vig;
      this.parts.halo.alpha = 0.75 * vig * lp;
    } else if (this.species === 'puffcap') {
      // Pulse: the bell squeezes, then relaxes; it rises a little on each squeeze.
      const p = Math.sin(t * 2.4);
      sx = s * (1 + p * 0.07);
      sy = s * (1 - p * 0.08);
      bob = -Math.max(0, p) * 3;
      rot = Math.sin(t * 0.7) * 0.12 + sleepy * 0.3;
      const tg = this.parts.tent as Graphics;
      tg.clear();
      // Curly tentacles, and two frilly ribbons in the middle.
      for (let i = 0; i < 6; i++) {
        const bx = -14 + i * 5.6;
        const len = 14 + (i % 2) * 6;
        tg.moveTo(bx, 3);
        for (let k = 1; k <= 6; k++) {
          const yy = 3 + (k / 6) * len * (1 + p * 0.1);
          tg.lineTo(bx + Math.sin(t * 2 + k * 0.9 + i) * 2.4 * (k / 6), yy);
        }
        tg.stroke({ color: 0xe8b894, width: 1.1, alpha: 0.75 });
      }
      for (const ox of [-2.5, 2.5]) {
        tg.moveTo(ox, 3);
        for (let k = 1; k <= 8; k++) tg.lineTo(ox + Math.sin(t * 1.6 + k * 0.8 + ox) * 3.4, 3 + k * 2.6);
        tg.stroke({ color: 0xf0c8a8, width: 2.6, alpha: 0.7 });
      }
      this.parts.dots.alpha = 0.35 + 0.65 * vig;
      this.parts.halo.alpha = 0.55 * vig * (0.8 + 0.2 * p);
    } else if (this.species === 'crab') {
      // Scuttles: legs tick, claws pick at things, the body sways a little.
      const walk = Math.min(1, sp / 30);
      bob = Math.abs(Math.sin(t * 9)) * walk * -1;
      rot = sleepy * 0.2;
      const lg = this.parts.legs as Graphics;
      lg.clear();
      for (let i = 0; i < 4; i++) {
        const bx = -9 + i * 5;
        const ph = Math.sin(t * 9 + i * 1.7) * walk;
        lg.moveTo(bx, 0).lineTo(bx - 3 + ph * 2, 5).lineTo(bx - 6 + ph * 3, 9).stroke({ color: 0x7a4a30, width: 1.4, cap: 'round', join: 'round' });
      }
      this.parts.claw.rotation = Math.sin(t * 1.3) * 0.15 + (Math.sin(t * 0.37) > 0.6 ? Math.sin(t * 12) * 0.12 : 0);
      if (this.parts.tips) {
        this.parts.tips.rotation = this.parts.claw.rotation;
        this.parts.tips.alpha = 0.5 + 0.5 * vig;
      }
      this.parts.dots.alpha = 0.5 + 0.5 * vig;
      this.parts.halo.alpha = 0.35 * vig;
    } else if (this.species === 'snail') {
      // Creeps: the foot ripples and the shell rocks a little with each wave.
      const walk = Math.min(1, sp / 16);
      const w = Math.sin(t * 5) * walk;
      this.parts.shell.rotation = w * 0.04 + sleepy * 0.15;
      this.parts.shell.y = Math.abs(w) * -0.6;
      this.parts.foot.scale.x = 1 + w * 0.04;
      rot = sleepy * 0.1;
      const p = 0.7 + 0.3 * Math.sin(t * 1.3);
      this.parts.dots.alpha = (this.stage === 'grown' ? 0.4 + 0.6 * vig : 0.3 * vig) * p;
      this.parts.halo.alpha = (this.stage === 'grown' ? 0.5 : 0.2) * vig * p;
    } else if (this.species === 'shrimp') {
      // Swims with flicks of its swimmerets; antennae trail and wave.
      rot = Math.atan2(vy, Math.abs(vx) + 25) * 0.5 * this.face + sleepy * 0.25;
      bob = Math.sin(t * 2.1) * 1.4;
      const fg = this.parts.feelers as Graphics;
      fg.clear();
      for (const [k, len] of [
        [0, 30],
        [1, 24],
      ] as const) {
        fg.moveTo(16, -5);
        for (let j = 1; j <= 6; j++) fg.lineTo(16 + (j / 6) * len, -6 - j * 1.4 + Math.sin(t * 2 + j * 0.8 + k) * 2.4 * (j / 6));
        fg.stroke({ color: 0xe8b08a, width: 0.6, alpha: 0.75 });
      }
      const lg = this.parts.legs as Graphics;
      lg.clear();
      for (let i = 0; i < 5; i++) {
        const bx = 8 - i * 4;
        const ph = Math.sin(t * 14 + i * 0.9);
        lg.moveTo(bx, 3).lineTo(bx - 1.5 + ph * 1.2, 7).stroke({ color: 0xf0c8a0, width: 0.8, alpha: 0.7 });
      }
      const p = 0.75 + 0.25 * Math.sin(t * 2.6);
      this.parts.dots.alpha = (0.35 + 0.65 * vig) * p;
      this.parts.halo.alpha = 0.5 * vig * p;
    } else {
      // Ray: glides level, tilting a little with its climb.
      rot = Math.atan2(vy, Math.abs(vx) + 30) * 0.4 * this.face;
      bob = Math.sin(t * 1.3) * 1.5;
      if (this.rayRig) {
        const rig = this.rayRig;
        rig.update(dt, sp * slow, pose.resting ?? false, (pose.floorGap ?? Infinity) / s, vy, pose.notice ?? 0, pose.current ?? 0);
        rot = (rot + (rig.bank * 0.21 + feeding * 0.23) * this.face) * (1 - rig.rest * 0.9);
        bob *= 1 - rig.rest * 0.95;
        this.parts.tip.position.copyFrom(rig.tip);
        this.parts.halo.position.copyFrom(rig.tip);
        this.positionStroke(rig.stroke, x, y + bob, sx * fx, sy, rot);
      } else {
        this.paintRay(t, sp, sleepy * 3);
        const tg = this.parts.tail as Graphics;
        tg.clear();
        tg.moveTo(-18, 0);
        let tx = -18;
        let ty = 0;
        for (let k = 1; k <= 8; k++) {
          tx = -18 - k * 3.4;
          ty = Math.sin(t * 3 - k * 0.6) * k * 0.35 + k * 0.3 * sleepy;
          tg.lineTo(tx, ty);
        }
        tg.stroke({ color: 0xa88e68, width: 1.4 });
        tg.moveTo(tx + 3, ty - 2).lineTo(tx, ty).lineTo(tx + 3, ty + 2).stroke({ color: 0xa88e68, width: 1.2 });
        this.parts.tip.position.set(tx, ty);
        this.parts.halo.position.set(tx, ty);
      }
      this.parts.tip.alpha = this.stage === 'grown' ? 0.4 + 0.6 * vig : 0.25 * vig;
      this.parts.halo.alpha = this.stage === 'grown' ? 0.6 * vig : 0.15;
      if (this.parts.dots) this.parts.dots.alpha = (this.stage === 'grown' ? 0.5 + 0.5 * vig : 0.3 * vig) * (0.8 + 0.2 * Math.sin(t * 1.4));
    }
    if (this.stage === 'egg') {
      this.parts.dots.alpha = 0.4 + 0.4 * vig * (0.8 + 0.2 * Math.sin(t * 2));
      this.parts.halo.alpha = 0.35 * vig;
    }
    // Sleepy creatures dim.
    const grey = Math.round(255 - sleepy * 90);
    const tint = (grey << 16) | (Math.round(grey * 1.0) << 8) | Math.min(255, grey + 10);
    let bodyTint = sleepy > 0.01 ? mulTint(tint, this.tint) : this.tint;
    if (this.fog > 0.01) {
      bodyTint = mulTint(bodyTint, lerpColour(0xffffff, 0x86aab8, this.fog));
      this.emissive.alpha = this.glow.alpha = 1 - this.fog * 0.35;
    }
    this.body.tint = bodyTint;
    if (this.aura) this.aura.alpha = 0.35 * vig * (0.75 + 0.25 * Math.sin(t * 1.1));
    if (this.heirloomMarks) {
      this.heirloomMarks.alpha = (0.55 + 0.35 * Math.sin(t * 0.9)) * (0.4 + 0.6 * vig);
      if (this.parts.sheen) this.parts.sheen.alpha = 0.6 * vig;
    }
    if (this.choirMarks && this.choirAura) {
      // The halo turns slowly through cyan, violet and magenta; the bands shimmer.
      const C = [0x5ff0ff, 0xa27cff, 0xff5ad8];
      const u = (time * 0.25 + this.phase) % 3;
      const i = Math.floor(u);
      if (this.choirAuraSprite) this.choirAuraSprite.tint = lerpColour(C[i], C[(i + 1) % 3], u - i);
      this.choirAura.alpha = (0.5 + 0.25 * Math.sin(t * 1.6)) * (0.4 + 0.6 * vig);
      this.choirMarks.alpha = (0.6 + 0.4 * Math.sin(t * 2.3)) * (0.4 + 0.6 * vig);
    }
    const bp = this.shoreRig?.bodyPose ?? this.rayRig?.bodyPose;
    if (bp) {
      for (const m of [this.heirloomMarks, this.choirMarks, this.choirAura, this.parts.sheen, this.aura, this.rayRig ? this.parts.dots : undefined]) {
        if (!m) continue;
        m.position.set(bp.x, bp.y);
        m.rotation = bp.rotation;
        m.scale.set(bp.scaleX, bp.scaleY);
      }
    }
    if (this.sprite3d && this.view.visible) this.render3d(dt, sp, pose, slow, fx);
    this.smoothRot += (rot - this.smoothRot) * Math.min(1, dt * 5.2);
    if (this.traits.radiant && this.stage !== 'egg') this.parts.halo.alpha = Math.min(0.85, this.parts.halo.alpha * 1.15);
    for (const c of [this.view, this.emissive, this.glow]) {
      c.position.set(x, y + bob);
      c.scale.set(sx * (this.stage === 'egg' ? 1 : fx), sy);
      c.rotation = this.smoothRot;
    }
  }

  /** Keep the animated silhouette inside a habitat window while leaving its swim path intact. */
  fitInHabitat(box: { x: number; y: number; w: number; h: number }, inset: number): void {
    const v = this.view;
    const b = this.c3Shown ? this.c3Bounds : v.getLocalBounds();
    const cos = Math.cos(v.rotation);
    const sin = Math.sin(v.rotation);
    const ax = cos * v.scale.x;
    const ay = sin * v.scale.x;
    const bx = -sin * v.scale.y;
    const by = cos * v.scale.y;
    const left = Math.min(ax * b.minX, ax * b.maxX) + Math.min(bx * b.minY, bx * b.maxY);
    const right = Math.max(ax * b.minX, ax * b.maxX) + Math.max(bx * b.minY, bx * b.maxY);
    const top = Math.min(ay * b.minX, ay * b.maxX) + Math.min(by * b.minY, by * b.maxY);
    const bottom = Math.max(ay * b.minX, ay * b.maxX) + Math.max(by * b.minY, by * b.maxY);
    const scale = Math.min(1, (box.w - inset * 2) / (right - left), (box.h - inset * 2) / (bottom - top));
    const x = Math.max(box.x + inset - left * scale, Math.min(box.x + box.w - inset - right * scale, v.x));
    const y = Math.max(box.y + inset - top * scale, Math.min(box.y + box.h - inset - bottom * scale, v.y));
    this.stroke.x = x + (this.stroke.x - v.x) * scale;
    this.stroke.y = y + (this.stroke.y - v.y) * scale;
    for (const layer of [v, this.emissive, this.glow]) {
      layer.position.set(x, y);
      layer.scale.set(layer.scale.x * scale, layer.scale.y * scale);
    }
  }

  private positionStroke(stroke: Stroke, x: number, y: number, sx: number, sy: number, angle: number): void {
    if (!stroke.strength) return;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    this.stroke.x = x + stroke.x * sx * c - stroke.y * sy * s;
    this.stroke.y = y + stroke.x * sx * s + stroke.y * sy * c;
    this.stroke.vx = stroke.vx * Math.sign(sx) * c - stroke.vy * s;
    this.stroke.vy = stroke.vx * Math.sign(sx) * s + stroke.vy * c;
    this.stroke.radius = stroke.radius;
    this.stroke.strength = stroke.strength;
  }

  eyeshine(): { x: number; y: number } | undefined {
    const eye = this.shoreRig?.eye ?? this.rayRig?.eye;
    if (!eye) return undefined;
    const { x, y, rotation, scale } = this.view;
    const dx = eye.x * scale.x;
    const dy = eye.y * scale.y;
    const c = Math.cos(rotation);
    const s = Math.sin(rotation);
    this.eye.x = x + dx * c - dy * s;
    this.eye.y = y + dx * s + dy * c;
    return this.eye;
  }

  setVisible(v: boolean): void {
    this.view.visible = this.emissive.visible = this.glow.visible = v;
  }

  /** Immediately release this critter's 3D atlas slot while its tank is hidden or suspended. */
  release3d(): void {
    if (this.c3) {
      this.c3.destroy();
      this.c3 = undefined;
    }
    if (this.sprite3d) {
      this.sprite3d.visible = false;
      wildlife3dPool.drop(this.sprite3d);
    }
  }

  destroy(): void {
    if (this.sprite3d) wildlife3dPool.drop(this.sprite3d);
    this.c3?.destroy();
    destroyTree(this.view);
    destroyTree(this.emissive);
    destroyTree(this.glow);
  }
}
