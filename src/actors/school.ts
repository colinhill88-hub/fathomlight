import { getCreatureArt } from '../art/creatureArt';
import { getWildArt } from '../art/wildArt';
import { Container, Graphics, Rectangle, Sprite, Texture, type TextureSource } from 'pixi.js';
import type { Light } from '../fx/lighting';
import { softGlowSprite } from '../fx/softGlow';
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
 * Shared cyclic 3D sprite-sheet pool for Trench glass fangfish schools.
 * Lazily loads `fangfish.glb` when the Trench ground loads, bakes one cyclic
 * `Swim` strip (32 frames desktop in 1024×512 / 16 frames mobile in 512×512)
 * via a single `Creature3D` instance, then immediately releases the 3D atlas
 * cell so steady-state rendering adds zero per-frame WebGL2 atlas draws and
 * every fish sprite across all visible schools batches on one TextureSource.
 * Leaving the Trench destroys the baked sheet and releases the GLB buffers.
 */
class Fangfish3DPool {
  private baker: Creature3D | null = null;
  private sheetCanvas: HTMLCanvasElement | null = null;
  private sheetCtx: CanvasRenderingContext2D | null = null;
  private sheetSource: TextureSource | null = null;
  private frames: Texture[] = [];
  private baked = 0;
  private bakeDone = false;
  private cellWorld = 58;
  private lastTickTime = -Infinity;
  private currentTime = 0;
  private active = false;

  get ready(): boolean {
    return this.active && this.frames.length > 0;
  }

  get worldSize(): number {
    return this.cellWorld;
  }

  setEnabled(on: boolean): void {
    const want = on && Creature3D.enabled();
    if (want === this.active) return;
    this.active = want;
    if (want) {
      this.baked = 0;
      this.bakeDone = false;
      this.lastTickTime = -Infinity;
      this.baker = new Creature3D('fangfish', { units: 2, turn: 0.28, tilt: 0.08 });
    } else {
      for (const f of this.frames) f.destroy(false);
      this.frames = [];
      this.sheetSource?.destroy();
      this.sheetSource = null;
      this.sheetCanvas = null;
      this.sheetCtx = null;
      this.baker?.destroy();
      this.baker = null;
      this.baked = 0;
      this.bakeDone = false;
      Creature3D.releaseModel('fangfish');
    }
  }

  tick(_dt: number, time: number): void {
    this.currentTime = time;
    if (!this.active || this.bakeDone || !this.baker?.ready || time === this.lastTickTime) return;
    this.lastTickTime = time;
    const cols = mobileProfile ? 4 : 8;
    const rows = 4;
    const total = cols * rows;
    const cellPx = 128;
    if (!this.sheetCanvas) {
      if (typeof document === 'undefined') return;
      const c = document.createElement('canvas');
      c.width = cols * cellPx;
      c.height = rows * cellPx;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      this.sheetCanvas = c;
      this.sheetCtx = ctx;
      this.sheetSource = Texture.from(c).source;
    }
    const ctx = this.sheetCtx;
    const src = this.sheetSource;
    if (!ctx || !src) return;
    const screenPx = mobileProfile ? 62 : 112;
    const batch = 4;
    let didBake = false;
    for (let k = 0; k < batch && this.baked < total; k++) {
      const idx = this.baked;
      const phase = idx / total;
      if (!this.baker.render({ dt: 0, clip: 'Swim', phase, heading: 1, len: 46, x: 0, y: 0, screenPx, glow: 1.75 })) {
        break;
      }
      const tex = this.baker.sprite.texture;
      const tw = tex.width;
      if (tw > 0) this.cellWorld = this.baker.sprite.scale.y * tw;
      const res = tex.source.resource as CanvasImageSource | undefined;
      if (!res || tw <= 0) break;
      const fr = tex.frame;
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const dx = col * cellPx;
      const dy = row * cellPx;
      ctx.clearRect(dx, dy, cellPx, cellPx);
      ctx.drawImage(res, fr.x, fr.y, fr.width, fr.height, dx, dy, cellPx, cellPx);
      this.frames.push(new Texture({ source: src, frame: new Rectangle(dx, dy, cellPx, cellPx) }));
      this.baked++;
      didBake = true;
    }
    if (didBake) src.update();
    if (this.baked >= total) {
      this.bakeDone = true;
      // Release the single 3D atlas slot immediately; steady-state cost is 0 offscreen draws.
      this.baker.releaseSlot();
    }
  }

  texture(slot: number): Texture | null {
    const count = this.frames.length;
    if (!this.active || count === 0) return null;
    const phases = mobileProfile ? 4 : 6;
    const phase = ((this.currentTime * 0.62 + (slot % phases) / phases) % 1 + 1) % 1;
    return this.frames[Math.floor(phase * count) % count];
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

interface FangfishFallbackSheet {
  body: Texture;
  tail: Texture;
  bodyW: number;
  bodyH: number;
  tailW: number;
  tailH: number;
}

let fangfishFallbackCache: FangfishFallbackSheet | null = null;

/**
 * Lazily baked 2D procedural sprite sheet for Glass Fangfish (?creatures3d=off,
 * ?art=procedural, or brief load window). Never built while 3D is active.
 * Body and forked tail share one TextureSource so an entire fallback school
 * batches into a single Pixi draw call instead of 2 unbatched Graphics per fish.
 */
function getFangfishFallbackArt(): FangfishFallbackSheet | null {
  if (fangfishFallbackCache) return fangfishFallbackCache;
  if (typeof document === 'undefined') return null;
  const s = 2; // 2x supersampled for crisp lines
  const bodyW = 40;
  const bodyH = 32;
  const tailW = 16;
  const tailH = 20;
  const c = document.createElement('canvas');
  c.width = (bodyW + tailW) * s;
  c.height = bodyH * s;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  // --- Body cell (origin at (20, 15) in world units) ---
  ctx.save();
  ctx.scale(s, s);
  ctx.translate(20, 15);
  // Dorsal ribbon spines
  ctx.beginPath();
  ctx.moveTo(2, -5.5); ctx.lineTo(-5, -10.5); ctx.lineTo(-2.5, -4.8);
  ctx.lineTo(-9.5, -9.2); ctx.lineTo(-7, -3.5);
  ctx.strokeStyle = 'rgba(150,170,160,0.52)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  // Ventral trailing fin
  ctx.beginPath();
  ctx.moveTo(0, 4.8); ctx.lineTo(-8, 11.2); ctx.lineTo(-2.5, 4.4); ctx.closePath();
  ctx.fillStyle = 'rgba(78,96,88,0.36)';
  ctx.fill();
  // Glassy translucent body silhouette & gaping underbite jaw
  ctx.beginPath();
  ctx.moveTo(-12.5, 0);
  ctx.quadraticCurveTo(-4, -5.8, 6.5, -6.4);
  ctx.quadraticCurveTo(12.2, -5.0, 14.5, 0.2);
  ctx.lineTo(8.5, 1.5);
  ctx.lineTo(15.0, 2.8);
  ctx.quadraticCurveTo(11.5, 6.0, 5.5, 5.4);
  ctx.quadraticCurveTo(-4, 5.2, -12.5, 1.0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(59,74,69,0.48)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(142,164,152,0.65)';
  ctx.lineWidth = 0.85;
  ctx.stroke();
  // Delicate inner bone spine & fine ribs
  ctx.beginPath();
  ctx.moveTo(-11.5, 0.2); ctx.lineTo(7.5, -0.4);
  ctx.strokeStyle = 'rgba(219,227,212,0.78)';
  ctx.lineWidth = 1.0;
  ctx.stroke();
  ctx.beginPath();
  for (const rx of [-7.5, -4.5, -1.5, 1.5, 4.2]) {
    ctx.moveTo(rx, 0); ctx.lineTo(rx - 1.4, 3.6);
  }
  ctx.strokeStyle = 'rgba(208,216,200,0.62)';
  ctx.lineWidth = 0.65;
  ctx.stroke();
  // Faint warm organ mass behind gill
  ctx.beginPath();
  ctx.ellipse(4.5, 1.2, 2.4, 1.7, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(196,162,114,0.34)';
  ctx.fill();
  // Needle teeth in gaping underbite
  ctx.beginPath();
  for (const tx of [10.0, 12.0, 13.8]) {
    ctx.moveTo(tx, -0.2); ctx.lineTo(tx - 0.4, 1.8);
    ctx.moveTo(tx + 0.4, 3.2); ctx.lineTo(tx, 1.2);
  }
  ctx.strokeStyle = 'rgba(244,242,230,0.9)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  // Oversized glowing pale-lime eye with dark pupil
  ctx.beginPath();
  ctx.arc(9.2, -1.8, 2.7, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(200,255,94,0.95)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(9.5, -1.8, 1.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8,12,10,0.98)';
  ctx.fill();
  // Belly photophore row (pale lime / chartreuse)
  ctx.fillStyle = 'rgba(214,255,120,0.95)';
  for (const [px, py] of [[-8.5, 2.2], [-5.8, 2.8], [-3.0, 3.4], [-0.2, 3.8], [2.6, 4.0], [5.2, 4.0]] as const) {
    ctx.beginPath();
    ctx.arc(px, py, 1.05, 0, Math.PI * 2);
    ctx.fill();
  }
  // Curled chin lure stalk + glowing warm-white/pale-lime bulb
  ctx.beginPath();
  ctx.moveTo(12.2, 4.2);
  ctx.bezierCurveTo(10.8, 7.6, 13.4, 9.6, 12.6, 12.2);
  ctx.strokeStyle = 'rgba(194,226,120,0.85)';
  ctx.lineWidth = 0.85;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(12.8, 12.6, 1.75, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(244,255,212,0.98)';
  ctx.fill();
  ctx.restore();

  // --- Tail cell (origin at (bodyW + 13, 10) in world units) ---
  ctx.save();
  ctx.scale(s, s);
  ctx.translate(bodyW + 13, 10);
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(-9.5, -7.2); ctx.lineTo(-4.0, 0); ctx.lineTo(-9.5, 7.2); ctx.closePath();
  ctx.fillStyle = 'rgba(86,105,98,0.42)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(158,178,166,0.5)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.restore();

  const source = Texture.from(c).source;
  fangfishFallbackCache = {
    body: new Texture({ source, frame: new Rectangle(0, 0, bodyW * s, bodyH * s) }),
    tail: new Texture({ source, frame: new Rectangle(bodyW * s, 0, tailW * s, tailH * s) }),
    bodyW,
    bodyH,
    tailW,
    tailH,
  };
  return fangfishFallbackCache;
}

function buildFangfishFallback(): { fallback: Container; tail: Container } | null {
  const art = getFangfishFallbackArt();
  if (!art) return null;
  const fallback = new Container();
  const tail = new Sprite(art.tail);
  tail.anchor.set(13 / art.tailW, 10 / art.tailH);
  tail.width = art.tailW;
  tail.height = art.tailH;
  tail.position.set(-12, 0);
  const body = new Sprite(art.body);
  body.anchor.set(20 / art.bodyW, 15 / art.bodyH);
  body.width = art.bodyW;
  body.height = art.bodyH;
  fallback.addChild(tail, body);
  return { fallback, tail };
}

interface JellySheet {
  bell: Texture;
  tentacles: Texture[];
  bellW: number;
  bellH: number;
  tentW: number;
  tentH: number;
  /** Where the jelly's middle is on the bell, and on the trailing arms, in the same units. */
  bellAt: readonly [number, number];
  tentAt: readonly [number, number];
}

let jellySheetCache: JellySheet | null = null;

/**
 * Lazily baked 2D sprite sheet for ambient Moon Jelly schools.
 * Packs the translucent dome bell and 8 sinusoidal tentacle-wave frames onto
 * one TextureSource so every visible jelly batches into a single Pixi draw call.
 */
function getJellyArt(): JellySheet | null {
  if (jellySheetCache) return jellySheetCache;
  const wild = getWildArt();
  if (wild) {
    // P55: painted, the same size on screen as the drawn one below.
    const unit = 18.5 / wild.jellyBell.width;
    const bellH = wild.jellyBell.height * unit, tentW = wild.jellyArms[0].width * unit;
    jellySheetCache = {
      bell: wild.jellyBell, tentacles: wild.jellyArms, bellW: 18.5, bellH, tentW, tentH: wild.jellyArms[0].height * unit,
      bellAt: [9.25, bellH - 2.6], tentAt: [tentW / 2, -0.8],
    };
    return jellySheetCache;
  }
  if (typeof document === 'undefined') return null;
  const s = 3; // 3x supersampled for delicate 0.7..0.9px bell rim & wispy tentacles
  const bellW = 22;
  const bellH = 14;
  const tentW = 20;
  const tentH = 20;
  const tentFrames = 8;
  const cellW = Math.max(bellW, tentW) * s;
  const cellH = Math.max(bellH, tentH) * s;
  const c = document.createElement('canvas');
  c.width = cellW * (1 + tentFrames);
  c.height = cellH;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  // --- Cell 0: translucent dome bell + glowing clover core (origin at (11, 8.5) in world units) ---
  ctx.save();
  ctx.scale(s, s);
  ctx.translate(11, 8.5);
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) {
    const a = Math.PI + (i / 20) * Math.PI;
    const px = Math.cos(a) * 8.5;
    const py = 1 + Math.sin(a) * 6.5;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.lineTo(4.5, 2.2);
  ctx.lineTo(0, 1.4);
  ctx.lineTo(-4.5, 2.2);
  ctx.closePath();
  ctx.fillStyle = 'rgba(246,230,200,0.44)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,213,146,0.68)';
  ctx.lineWidth = 0.9;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, -1.6, 5.2, 2.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,248,226,0.36)';
  ctx.fill();

  ctx.fillStyle = 'rgba(255,228,164,0.52)';
  for (const cx of [-1.6, 1.6]) {
    ctx.beginPath();
    ctx.arc(cx, -1.4, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // --- Cells 1..8: 4 wispy silk Bezier tentacles waving through a full cycle ---
  const strands = [[-4.8, 11, 0.7], [-1.8, 15, 0.85], [1.8, 14, 0.85], [4.8, 10.5, 0.7]] as const;
  for (let k = 0; k < tentFrames; k++) {
    const phase = (k / tentFrames) * Math.PI * 2;
    ctx.save();
    ctx.translate((1 + k) * cellW, 0);
    ctx.scale(s, s);
    ctx.translate(10, 2);
    ctx.strokeStyle = 'rgba(255,226,172,0.52)';
    ctx.lineCap = 'round';
    for (let i = 0; i < strands.length; i++) {
      const [tx, len, w] = strands[i];
      const w1 = Math.sin(phase + i * 0.9) * 1.1;
      const w2 = Math.cos(phase + i * 0.9) * 1.3;
      const w3 = Math.sin(phase + i * 0.9 - 1.1) * 1.1;
      ctx.beginPath();
      ctx.moveTo(tx, 1.4);
      ctx.bezierCurveTo(tx + 1.8 + w1, len * 0.4, tx - 1.8 + w2, len * 0.75, tx + 0.6 + w3, len);
      ctx.lineWidth = w;
      ctx.stroke();
    }
    ctx.restore();
  }

  const source = Texture.from(c).source;
  const bell = new Texture({ source, frame: new Rectangle(0, 0, bellW * s, bellH * s) });
  const tentacles: Texture[] = [];
  for (let k = 0; k < tentFrames; k++) {
    tentacles.push(new Texture({ source, frame: new Rectangle((1 + k) * cellW, 0, tentW * s, tentH * s) }));
  }
  jellySheetCache = { bell, tentacles, bellW, bellH, tentW, tentH, bellAt: [11, 8.5], tentAt: [10, 2] };
  return jellySheetCache;
}

interface Fish {
  g: Container;
  fallback?: Container;
  sprite3d?: Sprite;
  tail?: Container;
  jellyTail?: Sprite;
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

/**
 * The painted shoaling fish: length nose to tail in rig units, and where the tail joins the body
 * (fractions of the painting), so it can beat.
 */
const PAINTED_FISH = {
  anthias: { length: 30, joint: 0.28, rootY: 0.56 },
  perch: { length: 28, joint: 0.18, rootY: 0.52 },
  lanternfish: { length: 28, joint: 0.16, rootY: 0.52 },
} as const;
const paintedFrames = new Map<string, { source: unknown; tail: Texture; body: Texture }>();

function drawPaintedFish(kind: keyof typeof PAINTED_FISH, tex: Texture): { g: Container; tail: Container } {
  const { length, joint, rootY } = PAINTED_FISH[kind];
  const w = tex.width;
  const h = tex.height;
  let frames = paintedFrames.get(kind);
  if (frames?.source !== tex.source) {
    const cut = Math.round(w * joint);
    // The tail runs a little under the body, so no gap opens as it swings.
    frames = {
      source: tex.source,
      tail: new Texture({ source: tex.source, frame: new Rectangle(0, 0, cut + Math.round(w * 0.03), h) }),
      body: new Texture({ source: tex.source, frame: new Rectangle(cut, 0, w - cut, h) }),
    };
    paintedFrames.set(kind, frames);
  }
  const scale = length / w;
  const x = (joint - 0.5) * length;
  const tail = new Sprite(frames.tail);
  tail.anchor.set((w * joint) / frames.tail.width, rootY);
  tail.scale.set(scale);
  tail.position.set(x, (rootY - 0.5) * h * scale);
  const body = new Sprite(frames.body);
  body.anchor.set(0, 0.5);
  body.scale.set(scale);
  body.position.x = x;
  // Kestrel's lamp is strong: at full brightness their colours burn out to white in its beam.
  tail.tint = body.tint = 0xb4b4b4;
  const g = new Container();
  g.addChild(tail, body);
  return { g, tail };
}

function drawFish(kind: AmbientSpecies = 'silverbar'): { g: Container; fallback?: Container; tail?: Container; jellyTail?: Sprite; isJelly?: boolean; isFangfish?: boolean } {
  const g = new Container();
  if (kind === 'fangfish') {
    // 2D fallback is built lazily only if 3D is unavailable (?creatures3d=off / ?art=procedural).
    return { g, isFangfish: true };
  }
  if (kind === 'jelly') {
    const art = getJellyArt();
    if (art) {
      const tail = new Container();
      const jellyTail = new Sprite(art.tentacles[0]);
      jellyTail.anchor.set(art.tentAt[0] / art.tentW, art.tentAt[1] / art.tentH);
      jellyTail.width = art.tentW;
      jellyTail.height = art.tentH;
      tail.addChild(jellyTail);
      const bell = new Sprite(art.bell);
      bell.anchor.set(art.bellAt[0] / art.bellW, art.bellAt[1] / art.bellH);
      bell.width = art.bellW;
      bell.height = art.bellH;
      g.addChild(tail, bell);
      return { g, tail, jellyTail, isJelly: true };
    }
    return { g, isJelly: true };
  }
  if (kind === 'anthias' || kind === 'perch' || kind === 'lanternfish') {
    const painted = getCreatureArt()[`fish_${kind}`];
    if (painted) return drawPaintedFish(kind, painted);
  }
  const body = new Graphics();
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
  /** P33: 0..1, how many of the school are about (the sea recovering, src/game/sea.ts). */
  abundance = 1;
  private tx = 0;
  private ty = 0;
  private retarget = 0;
  private fish: Fish[] = [];
  private readonly flow = { x: 0, y: 0, silt: 0, energy: 0 };
  private wakeDelay = 0;
  private readonly lightBaseIntensity: number;
  private readonly glowPhase: number;
  private readonly halo?: Container;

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
      const halo = new Container();
      halo.addChild(softGlowSprite(0xdcecb6, 0.14, 118));
      halo.position.set(this.cx, this.cy);
      this.halo = halo;
      this.glow.addChild(halo);
    }
    this.pickTarget();
    const useSilverbarRig = living && this.species === 'silverbar';
    for (let i = 0; i < count; i++) {
      const drawn = useSilverbarRig ? { g: new Container(), tail: undefined, jellyTail: undefined, isJelly: false, isFangfish: false, fallback: undefined } : drawFish(this.species);
      const { g, tail, jellyTail, isJelly, isFangfish, fallback } = drawn;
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
        jellyTail,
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
      if (useSilverbarRig) {
        f.silverbar = new Silverbar(g, f.phase, size);
        g.tint = 0xc0c0c0;
      }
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
    const visible = visX && visY && this.abundance > 0;
    const about = Math.ceil(this.fish.length * this.abundance);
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
      f.g.visible = (f.slot ?? 0) < about;
      if (!f.g.visible) continue;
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
          if (f.fallback) {
            f.fallback.removeFromParent();
            f.fallback.destroy({ children: true });
            f.fallback = undefined;
            f.tail = undefined;
          }
        } else {
          if (f.sprite3d) {
            f.sprite3d.visible = false;
            if (f.sprite3d.texture !== Texture.EMPTY) f.sprite3d.texture = Texture.EMPTY;
          }
          if (!f.fallback) {
            const built = buildFangfishFallback();
            if (built) {
              f.fallback = built.fallback;
              f.tail = built.tail;
              f.g.addChild(built.fallback);
            }
          }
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
        if (f.jellyTail) {
          const frames = getJellyArt()?.tentacles;
          if (frames && frames.length) {
            const wPhase = ((time * 0.55 + f.phase * 0.37) % 1 + 1) % 1;
            const tex = frames[Math.floor(wPhase * frames.length) % frames.length];
            if (f.jellyTail.texture !== tex) f.jellyTail.texture = tex;
          }
        }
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
