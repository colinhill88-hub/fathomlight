import { Container, Rectangle, Sprite, Texture, type TextureSource } from 'pixi.js';
import { softGlowSprite } from '../fx/softGlow';
import type { Light } from '../fx/lighting';
import { mobileProfile } from '../presets';
import { mulberry32 } from '../rng';
import { groundY, isSolid } from '../world/terrain';
import { Creature3D, type Creature3DOptions, type CreatureModel } from './creature3d';

/**
 * P12z: ambient bioluminescent life of the deep Trench around the Fulmar and the Sanctum approach:
 * siphonophores, vampire squid, pyrosomes and sea pens. Scenery only: never scanned, collected or saved.
 *
 * Each species is a sculpted, rigged and animated Blender model (`src/art/creatures3d/*.glb`). When the Trench
 * biome loads, one `Creature3D` per species bakes its looping clip into one shared sprite sheet (one
 * TextureSource, so every instance batches into a single draw), then gives its atlas cell back. Leaving the
 * Trench destroys the sheet and releases the models. With `?creatures3d=off` (or no WebGL2, or `?art=procedural`
 * where the biome ground never loads) a small canvas-drawn 2D version stands in.
 */

type Kind = 'siphonophore' | 'squid' | 'pyrosome' | 'seapen';

interface Spec {
  kind: Kind;
  model: CreatureModel;
  clip: string;
  frames: number;
  framesMobile: number;
  /** Parent (world) units per model unit. */
  scale: number;
  /** Loops per second of the baked clip. */
  rate: number;
  /** CSS pixels the bake renders across (desktop, mobile): picks the cell size. */
  px: [number, number];
  opts: Creature3DOptions;
  /** Brightness of the model's lights over the loop. */
  glowAt: (ph: number) => number;
}

/** 0 -> 1 -> 0 over the squid's cloak pulse (matches `build_vampire_squid.py`). */
function pulseEnv(ph: number): number {
  const s = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  return s(0.42, 0.58, ph) * (1 - s(0.6, 0.9, ph));
}

const SPECS: Record<Kind, Spec> = {
  siphonophore: {
    kind: 'siphonophore', model: 'siphonophore', clip: 'Drift', frames: 16, framesMobile: 10, scale: 215, rate: 0.4, px: [480, 240],
    opts: { turn: 0.3, tilt: 0.1 }, glowAt: () => 0.8,
  },
  squid: {
    kind: 'squid', model: 'vampire_squid', clip: 'Pulse', frames: 20, framesMobile: 12, scale: 172, rate: 0.2, px: [240, 120],
    opts: { turn: 0.5, tilt: 0.34 }, glowAt: (ph) => 0.9 + 1.1 * pulseEnv(ph),
  },
  pyrosome: {
    kind: 'pyrosome', model: 'pyrosome', clip: 'Roll', frames: 28, framesMobile: 18, scale: 134, rate: 0.13, px: [260, 130],
    opts: { turn: 0.4, tilt: 0.1 }, glowAt: (ph) => 0.55 + 0.1 * Math.sin(ph * Math.PI * 2),
  },
  seapen: {
    kind: 'seapen', model: 'sea_pen', clip: 'Sway', frames: 16, framesMobile: 10, scale: 108, rate: 0.17, px: [240, 120],
    opts: { turn: 0.28, tilt: 0.05 }, glowAt: () => 0.9,
  },
};
const KINDS: Kind[] = ['siphonophore', 'squid', 'pyrosome', 'seapen'];

/** Baked frames of one species in the shared sheet. */
interface Baked {
  frames: Texture[];
  /** World units per sheet pixel. */
  unit: number;
  anchorX: number;
  anchorY: number;
}

interface Block {
  kind: Kind;
  canvas: HTMLCanvasElement;
  fw: number;
  fh: number;
  cols: number;
  n: number;
  /** Anchor in the frame (0..1) and world units per frame pixel. */
  ax: number;
  ay: number;
  unit: number;
  x: number;
  y: number;
}

interface Stage {
  spec: Spec;
  baker: Creature3D;
  frames: HTMLCanvasElement[];
  cellWorld: number;
  S: number;
}

/** Spots that stay clear: the Fulmar hatches and dome, the Sanctum door. [x, y, radius] */
const BERTHS: readonly (readonly [number, number, number])[] = [
  [31720, 7040, 200],
  [32080, 7145, 190],
  [32360, 7330, 230],
  [31470, 7050, 250],
];

interface Inst {
  kind: Kind;
  sprite: Sprite;
  halo: Sprite | null;
  pool: Sprite | null;
  light: Light | null;
  /** movement area (free-swimmers) */
  area: { x0: number; x1: number; y0: number; y1: number } | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  retarget: number;
  face: number;
  phase: number;
  size: number;
  /** Sea pens: rest lean in radians about the seated root. */
  lean: number;
  speed: number;
  baseIntensity: number;
  lightRadius: number;
}

interface Placement {
  kind: Kind;
  x: number;
  y: number;
  area?: { x0: number; x1: number; y0: number; y1: number };
  size?: number;
}

const PLACEMENTS: Placement[] = [
  // Siphonophores drifting in mid-water above the approaches
  { kind: 'siphonophore', x: 30900, y: 6700, area: { x0: 30560, x1: 31250, y0: 6520, y1: 6880 }, size: 1.0 },
  { kind: 'siphonophore', x: 32100, y: 6760, area: { x0: 31880, x1: 32300, y0: 6560, y1: 6900 }, size: 0.82 },
  // Vampire squid gliding low over each end of the debris field
  { kind: 'squid', x: 30820, y: 7040, area: { x0: 30540, x1: 31140, y0: 6900, y1: 7180 }, size: 1.0 },
  { kind: 'squid', x: 32120, y: 6820, area: { x0: 31860, x1: 32280, y0: 6700, y1: 6940 }, size: 0.88 },
  // Pyrosomes turning slowly
  { kind: 'pyrosome', x: 30700, y: 6860, area: { x0: 30560, x1: 30900, y0: 6700, y1: 7050 }, size: 1.0 },
  { kind: 'pyrosome', x: 31560, y: 6660, area: { x0: 31260, x1: 31900, y0: 6540, y1: 6760 }, size: 0.9 },
  { kind: 'pyrosome', x: 32220, y: 6980, area: { x0: 32060, x1: 32300, y0: 6820, y1: 6960 }, size: 0.8 },
];
/**
 * Sea pens planted on the Trench floor through the debris field: [x, size, lean (radians, + leans right)].
 * Irregular clusters with lone strays between them; each cluster shares one warm light. The floor gives y.
 */
const PEN_CLUSTERS: [number, number, number][][] = [
  [[30742, 0.72, -0.11], [30781, 1.14, 0.03], [30820, 0.86, 0.13]],
  [[30975, 0.95, 0.07]],
  [[31104, 1.06, -0.05], [31139, 0.68, 0.12]],
  [[31362, 0.6, -0.12]],
  [[31566, 1.2, 0.02], [31603, 0.78, -0.1], [31641, 0.55, 0.14]],
  [[31905, 0.9, -0.06]],
  [[32024, 1.02, 0.09], [32061, 1.28, -0.02], [32094, 0.7, 0.12]],
  [[32238, 0.84, -0.09]],
];

export class TrenchGlow {
  /** Baked sprites (one texture source, so one batch). Goes in the emissive layer. */
  readonly view = new Container({ label: 'trenchGlow' });
  /** Soft halos and sea-pen floor pools (shared glow atlas). Goes in the glow layer. */
  readonly glow = new Container({ label: 'trenchGlowHalos' });
  /** A small light per creature and per sea-pen cluster. */
  readonly lights: Light[] = [];

  private readonly insts: Inst[] = [];
  private baked: Partial<Record<Kind, Baked>> = {};
  private sheetCanvas: HTMLCanvasElement | null = null;
  private sheetSource: TextureSource | null = null;
  private biome = false;
  private stages: Stage[] = [];
  private blocks: Block[] = [];
  private stageIdx = 0;
  private doneBake = false;
  private fallback: Partial<Record<Kind, Texture>> = {};
  private fallbackSource: TextureSource | null = null;
  private mode: 'off' | '3d' | '2d' = 'off';
  private readonly clusterLights: Light[] = [];
  private layout: string[] = [];

  constructor() {
    const rnd = mulberry32(9312);
    this.view.visible = false;
    this.glow.visible = false;
    const mk = (p: Placement, pen = false): Inst => {
      const sprite = new Sprite(Texture.EMPTY);
      sprite.visible = false;
      this.view.addChild(sprite);
      const cfg: Record<Kind, { halo: number; haloR: number; light: [number, number, number]; lr: number; li: number }> = {
        siphonophore: { halo: 0xffc060, haloR: 120, light: [1, 0.74, 0.32], lr: 240, li: 0.62 },
        squid: { halo: 0xffbb55, haloR: 80, light: [1, 0.66, 0.26], lr: 190, li: 0.5 },
        pyrosome: { halo: 0xb8f050, haloR: 90, light: [0.74, 1, 0.32], lr: 220, li: 0.64 },
        seapen: { halo: 0xffc860, haloR: 40, light: [1, 0.76, 0.34], lr: 190, li: 0.0 },
      };
      const c = cfg[p.kind];
      let halo: Sprite | null = null;
      let pool: Sprite | null = null;
      let light: Light | null = null;
      if (pen) {
        pool = softGlowSprite(0xffc460, 0.3, 66 * (p.size ?? 1), 15 * (p.size ?? 1));
        pool.visible = false;
        this.glow.addChild(pool);
      } else {
        halo = softGlowSprite(c.halo, 0.13, c.haloR);
        halo.visible = false;
        this.glow.addChild(halo);
        light = { x: p.x, y: p.y, radius: c.lr, intensity: 0, color: c.light, haze: 0.01 };
        this.lights.push(light);
      }
      const area = p.area ?? null;
      const inst: Inst = {
        kind: p.kind, sprite, halo, pool, light, area,
        x: p.x, y: p.y, vx: 0, vy: 0, tx: p.x, ty: p.y, retarget: 2 + rnd() * 5,
        face: rnd() < 0.5 ? -1 : 1, phase: rnd(), size: p.size ?? 1, lean: 0,
        speed: p.kind === 'squid' ? 30 : p.kind === 'siphonophore' ? 15 : 9,
        baseIntensity: c.li, lightRadius: c.lr,
      };
      return inst;
    };
    for (const p of PLACEMENTS) {
      const inst = mk(p);
      if (inst.area) this.pickTarget(inst, rnd);
      this.insts.push(inst);
    }
    // Sea pens: planted on the floor in irregular clusters; each cluster shares one warm light.
    for (const cluster of PEN_CLUSTERS) {
      for (const [x, size, lean] of cluster) {
        // roots sink a little into the silt (more for the bigger pens), so the red base is seated
        const y = groundY(x) + 2 + 2 * size;
        const inst = mk({ kind: 'seapen', x, y, size }, true);
        inst.lean = lean;
        if (inst.pool) {
          // lay the pool along the floor under the root
          inst.pool.rotation = Math.atan2(groundY(x + 26) - groundY(x - 26), 52);
        }
        this.insts.push(inst);
      }
      const lx = cluster.reduce((a, p) => a + p[0], 0) / cluster.length;
      const l: Light = { x: lx, y: groundY(lx) - 46, radius: 150 + 30 * cluster.length, intensity: 0, color: [1, 0.74, 0.32], haze: 0.01 };
      this.clusterLights.push(l);
      this.lights.push(l);
    }
  }

  // -- lazy-load / release with the Trench biome -----------------------------------------------------

  setBiome(on: boolean): void {
    if (on === this.biome) return;
    this.biome = on;
    if (on) {
      if (Creature3D.enabled()) this.beginBake();
    } else {
      this.releaseBaked();
    }
  }

  /** Diagnostics: baked frame counts, sheet size, mode. */
  stats(): { mode: string; baked: boolean; sheet: [number, number] | null; frames: Record<string, number>; loaded: boolean[]; instances: number; lights: number; pos: { kind: string; x: number; y: number; vis: boolean }[]; layout: string[] } {
    return {
      mode: this.mode,
      baked: this.doneBake,
      sheet: this.sheetCanvas ? [this.sheetCanvas.width, this.sheetCanvas.height] : null,
      frames: Object.fromEntries(KINDS.map((k) => [k, this.baked[k]?.frames.length ?? 0])),
      loaded: KINDS.map((k) => Creature3D.isModelLoaded(SPECS[k].model)),
      instances: this.insts.length,
      lights: this.lights.length,
      layout: this.layout,
      pos: this.insts.map((i) => ({ kind: i.kind, x: Math.round(i.x), y: Math.round(i.y), vis: i.sprite.visible })),
    };
  }

  private beginBake(): void {
    this.releaseBaked();
    this.doneBake = false;
    this.stageIdx = 0;
    this.stages = [];
    this.blocks = [];
  }

  private releaseBaked(): void {
    for (const st of this.stages) {
      st.baker.destroy();
      for (const c of st.frames) c.width = c.height = 0;
    }
    this.stages = [];
    for (const b of this.blocks) b.canvas.width = b.canvas.height = 0;
    this.blocks = [];
    for (const k of KINDS) {
      for (const f of this.baked[k]?.frames ?? []) f.destroy(false);
      Creature3D.releaseModel(SPECS[k].model);
    }
    this.baked = {};
    this.layout = [];
    this.sheetSource?.destroy();
    this.sheetSource = null;
    if (this.sheetCanvas) this.sheetCanvas.width = this.sheetCanvas.height = 0;
    this.sheetCanvas = null;
    this.doneBake = false;
    this.stageIdx = 0;
    for (const i of this.insts) {
      i.sprite.visible = false;
      i.sprite.texture = Texture.EMPTY;
    }
  }

  /** Bake one species at a time (4 frames per tick), then crop, pack and publish the shared sheet. */
  private tickBake(): void {
    if (this.doneBake || typeof document === 'undefined') return;
    if (this.stageIdx >= KINDS.length) {
      this.pack();
      return;
    }
    const spec = SPECS[KINDS[this.stageIdx]];
    let st = this.stages[this.stageIdx];
    if (!st) {
      st = { spec, baker: new Creature3D(spec.model, { ...spec.opts, maxUnits: mobileProfile ? 4 : 8 }), frames: [], cellWorld: 0, S: 0 };
      this.stages[this.stageIdx] = st;
    }
    if (!st.baker.ready) return;
    const total = mobileProfile ? spec.framesMobile : spec.frames;
    const screenPx = mobileProfile ? spec.px[1] : spec.px[0];
    for (let k = 0; k < 4 && st.frames.length < total; k++) {
      const idx = st.frames.length;
      const phase = idx / total;
      const ok = st.baker.render({
        dt: 0, clip: spec.clip, phase, heading: 1, scale: spec.scale, x: 0, y: 0, screenPx, glow: spec.glowAt(phase),
        len: 1,
      });
      const tex = st.baker.sprite.texture;
      const res = tex.source.resource as CanvasImageSource | undefined;
      if (!ok || !res || tex.width <= 0) return;
      const S = tex.width;
      st.S = S;
      st.cellWorld = Math.abs(st.baker.sprite.scale.y) * S;
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const fr = tex.frame;
      ctx.drawImage(res, fr.x, fr.y, fr.width, fr.height, 0, 0, S, S);
      st.frames.push(c);
    }
    if (st.frames.length >= total) {
      this.cropStage(st);
      st.baker.destroy();
      for (const c of st.frames) c.width = c.height = 0;
      st.frames = [];
      this.stageIdx++;
    }
  }

  /** Union alpha bounds over the loop, then lay the frames out in a grid block of cropped frames. */
  private cropStage(st: Stage): void {
    const S = st.S;
    let x0 = S, y0 = S, x1 = 0, y1 = 0;
    for (const c of st.frames) {
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) continue;
      const d = ctx.getImageData(0, 0, S, S).data;
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          if (d[(y * S + x) * 4 + 3] > 10) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
    }
    if (x1 <= x0 || y1 <= y0) {
      x0 = 0; y0 = 0; x1 = S - 1; y1 = S - 1;
    }
    const pad = 2;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
    x1 = Math.min(S - 1, x1 + pad); y1 = Math.min(S - 1, y1 + pad);
    const cw = x1 - x0 + 1;
    const ch = y1 - y0 + 1;
    // Fit the whole sheet to a modest budget by shrinking all frames a little where needed.
    const native = S / Math.max(1, st.cellWorld); // baked pixels per world unit
    const sc = Math.max(0.3, Math.min(1, (mobileProfile ? 0.8 : 1.15) / native));
    const fw = Math.max(8, Math.round(cw * sc));
    const fh = Math.max(8, Math.round(ch * sc));
    const n = st.frames.length;
    const cols = Math.max(1, Math.round(Math.sqrt((n * fh) / fw)));
    const rows = Math.ceil(n / cols);
    const canvas = document.createElement('canvas');
    canvas.width = cols * fw;
    canvas.height = rows * fh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingQuality = 'high';
    st.frames.forEach((c, i) => {
      ctx.drawImage(c, x0, y0, cw, ch, (i % cols) * fw, Math.floor(i / cols) * fh, fw, fh);
    });
    const spec = st.spec;
    const worldPerPx = st.cellWorld / S; // world units per cell pixel
    this.blocks.push({
      kind: spec.kind, canvas, fw, fh, cols, n,
      ax: (S / 2 - x0) / cw,
      ay: spec.kind === 'seapen' ? (y1 + 1 - y0) / ch : (S / 2 - y0) / ch,
      unit: worldPerPx * (cw / fw),
      x: 0, y: 0,
    });
    // (the sea pen stands on its bounding-box bottom, so anchor y = 1 - a pixel of the red base)
    if (spec.kind === 'seapen') this.blocks[this.blocks.length - 1].ay = 1;
  }

  private pack(): void {
    const blocks = this.blocks;
    // Shelf-pack every frame (tallest first) into one sheet.
    const items: { b: Block; i: number; x: number; y: number }[] = [];
    for (const b of blocks) for (let i = 0; i < b.n; i++) items.push({ b, i, x: 0, y: 0 });
    items.sort((p, q) => q.b.fh - p.b.fh || blocks.indexOf(p.b) - blocks.indexOf(q.b));
    const area = items.reduce((a, it) => a + it.b.fw * it.b.fh, 0);
    const W = Math.max(Math.max(...blocks.map((b) => b.fw)), Math.ceil(Math.sqrt(area / 0.86)));
    let x = 0;
    let y = 0;
    let shelf = 0;
    for (const it of items) {
      if (x + it.b.fw > W) {
        x = 0;
        y += shelf;
        shelf = 0;
      }
      it.x = x;
      it.y = y;
      x += it.b.fw;
      shelf = Math.max(shelf, it.b.fh);
    }
    const H = y + shelf;
    this.layout = blocks.map((b) => `${b.kind} ${b.n}x ${b.fw}x${b.fh}`);
    const sheet = document.createElement('canvas');
    sheet.width = W;
    sheet.height = H;
    const ctx = sheet.getContext('2d');
    if (!ctx) return;
    for (const it of items) {
      const b = it.b;
      ctx.drawImage(b.canvas, (it.i % b.cols) * b.fw, Math.floor(it.i / b.cols) * b.fh, b.fw, b.fh, it.x, it.y, b.fw, b.fh);
    }
    const source = Texture.from(sheet).source;
    this.sheetCanvas = sheet;
    this.sheetSource = source;
    for (const b of blocks) {
      const frames: Texture[] = new Array(b.n);
      for (const it of items) if (it.b === b) frames[it.i] = new Texture({ source, frame: new Rectangle(it.x, it.y, b.fw, b.fh) });
      this.baked[b.kind] = { frames, unit: b.unit, anchorX: b.ax, anchorY: b.ay };
      b.canvas.width = b.canvas.height = 0;
    }
    this.blocks = [];
    this.doneBake = true;
    this.releaseBakers();
  }
  private releaseBakers(): void {
    for (const st of this.stages) st.baker.releaseSlot();
  }

  // -- 2D fallback -----------------------------------------------------------------------------------

  private fallbackTexture(kind: Kind): Texture {
    if (!this.fallbackSource) this.buildFallback();
    return this.fallback[kind] ?? Texture.EMPTY;
  }

  /** Canvas-drawn stand-ins (`?creatures3d=off`, `?art=procedural`): amber, gold, lime and deep red only. */
  private buildFallback(): void {
    if (typeof document === 'undefined') return;
    const W = 512;
    const H = 320;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    if (!g) return;
    // siphonophore: a chain of amber bells with a few trailing threads
    const sx = 0, sy = 0;
    g.save();
    g.translate(sx, sy);
    for (let i = 0; i < 11; i++) {
      const x = 14 + i * 20;
      const y = 40 + Math.sin(i * 0.7) * 10;
      g.strokeStyle = 'rgba(255,200,120,0.55)';
      g.lineWidth = 1;
      for (let j = -2; j <= 2; j++) {
        g.beginPath();
        g.moveTo(x + j * 2, y + 6);
        g.quadraticCurveTo(x + j * 3 - 6, y + 26, x + j * 4 - 12, y + 42 + (i % 3) * 5);
        g.stroke();
      }
      const gr = g.createRadialGradient(x, y, 1, x, y, 11);
      gr.addColorStop(0, 'rgba(255,236,170,0.95)');
      gr.addColorStop(0.5, 'rgba(240,170,60,0.85)');
      gr.addColorStop(1, 'rgba(150,90,25,0.55)');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(x, y, 12, 9, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    // vampire squid: red cloak with a gold dot on each point
    g.save();
    g.translate(60, 170);
    g.fillStyle = '#7a1612';
    g.beginPath();
    g.moveTo(34, 0);
    for (let k = 0; k <= 8; k++) {
      const a = -Math.PI * 0.5 + (Math.PI * k) / 8;
      g.lineTo(34 - 52 * Math.cos(a) * 0.75 - 6, 48 * Math.sin(a) + (k % 2 ? 0 : 4) * 0);
    }
    g.closePath();
    g.fill();
    g.fillStyle = '#4a0a0c';
    g.beginPath();
    g.ellipse(36, 0, 24, 18, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffd36a';
    for (let k = 0; k <= 4; k++) {
      const a = -Math.PI * 0.5 + (Math.PI * k) / 4;
      g.beginPath();
      g.arc(34 - 52 * Math.cos(a) * 0.75 - 6, 48 * Math.sin(a), 3, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    // pyrosome: lime tube of bumps, dark open mouth
    g.save();
    g.translate(220, 130);
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        const x = 8 + i * 15 + (j % 2) * 7;
        const y = 16 + j * 14;
        const gr = g.createRadialGradient(x, y, 1, x, y, 9);
        gr.addColorStop(0, 'rgba(250,244,170,0.92)');
        gr.addColorStop(1, 'rgba(150,176,84,0.5)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(x, y, 8.5, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.fillStyle = '#2a2010';
    g.beginPath();
    g.ellipse(100, 30, 6, 21, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,236,170,0.85)';
    g.lineWidth = 1.5;
    g.stroke();
    g.restore();
    // sea pen: a stalk with pairs of amber fronds
    g.save();
    g.translate(430, 300);
    g.strokeStyle = '#a8681e';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -120);
    g.stroke();
    for (let i = 0; i < 16; i++) {
      const y = -30 - i * 5.5;
      const len = 6 + 26 * Math.sin(Math.PI * (i / 15) ** 0.8);
      g.strokeStyle = i % 3 === 0 ? '#ffe08a' : '#e8b040';
      g.lineWidth = 2;
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(0, y);
        g.quadraticCurveTo(s * len * 0.6, y - len * 0.2, s * len * 0.8, y - len * 0.7);
        g.stroke();
      }
    }
    g.fillStyle = '#a4301c';
    g.beginPath();
    g.ellipse(0, -1, 11, 6, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    const src = Texture.from(c).source;
    this.fallbackSource = src;
    const rect = (x: number, y: number, w: number, h: number) => new Texture({ source: src, frame: new Rectangle(x, y, w, h) });
    this.fallback.siphonophore = rect(0, 0, 240, 100);
    this.fallback.squid = rect(0, 100, 130, 150);
    this.fallback.pyrosome = rect(210, 125, 130, 70);
    this.fallback.seapen = rect(395, 170, 80, 135);
  }

  // -- behaviour -------------------------------------------------------------------------------------

  private pickTarget(i: Inst, rnd: () => number): void {
    const a = i.area;
    if (!a) return;
    for (let k = 0; k < 14; k++) {
      const tx = a.x0 + rnd() * (a.x1 - a.x0);
      const ty = a.y0 + rnd() * (a.y1 - a.y0);
      if (!this.blocked(tx, ty, 90) && !isSolid(tx, ty) && !isSolid(tx, ty + 60) && !isSolid(tx, ty - 60)) {
        i.tx = tx;
        i.ty = ty;
        break;
      }
    }
    i.retarget = 7 + rnd() * 8;
  }

  private blocked(x: number, y: number, pad = 0): boolean {
    for (const [bx, by, br] of BERTHS) if (Math.hypot(x - bx, y - by) < br + pad) return true;
    return false;
  }

  private readonly rnd = mulberry32(9313);

  update(dt: number, time: number, diverX: number, diverY: number, viewX0: number, viewX1: number, viewY0: number, viewY1: number): void {
    const near = viewX1 > 30300 && viewX0 < 32700;
    const want3d = this.biome && Creature3D.enabled();
    let mode: 'off' | '3d' | '2d' = 'off';
    if (near) mode = want3d ? (this.doneBake ? '3d' : 'off') : '2d';
    if (want3d && near && !this.doneBake) this.tickBake();
    if (mode !== this.mode) {
      this.mode = mode;
      this.view.visible = mode !== 'off';
      this.glow.visible = mode !== 'off';
    }
    if (mode === 'off') {
      for (const l of this.lights) l.intensity = 0;
      return;
    }
    const sheets = mode === '3d';
    for (const i of this.insts) {
      const spec = SPECS[i.kind];
      // ---- movement
      if (i.area) {
        i.retarget -= dt;
        const dx = i.tx - i.x;
        const dy = i.ty - i.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 40 || i.retarget <= 0) this.pickTarget(i, this.rnd);
        let sp = i.speed;
        if (i.kind === 'squid') sp *= 0.55 + 1.5 * pulseEnvAt(((time * spec.rate + i.phase) % 1 + 1) % 1);
        let ax = (dx / d) * sp;
        let ay = (dy / d) * sp * 0.7 + Math.sin(time * 0.5 + i.phase * 9) * 3;
        // polite berth from Kestrel and clear of hatches, the dome and the Sanctum door
        const kx = i.x - diverX;
        const ky = i.y - diverY;
        const kd = Math.hypot(kx, ky);
        const berth = i.kind === 'squid' ? 230 : 190;
        if (kd < berth) {
          const k = (1 - kd / berth) * 60;
          ax += (kx / (kd || 1)) * k;
          ay += (ky / (kd || 1)) * k;
        }
        for (const [bx, by, br] of BERTHS) {
          const ex = i.x - bx;
          const ey = i.y - by;
          const ed = Math.hypot(ex, ey);
          if (ed < br + 60) {
            const k = (1 - ed / (br + 60)) * 80;
            ax += (ex / (ed || 1)) * k;
            ay += (ey / (ed || 1)) * k;
          }
        }
        i.vx += (ax - i.vx) * Math.min(1, dt * 0.9);
        i.vy += (ay - i.vy) * Math.min(1, dt * 0.9);
        const nx = i.x + i.vx * dt;
        const ny = i.y + i.vy * dt;
        if (!isSolid(nx, ny) && !isSolid(nx, ny + 40) && !isSolid(nx, ny - 40)) {
          i.x = nx;
          i.y = ny;
        } else {
          i.vx *= -0.5;
          i.vy *= -0.5;
          this.pickTarget(i, this.rnd);
        }
        if (Math.abs(i.vx) > 4) i.face += ((i.vx > 0 ? 1 : -1) - i.face) * Math.min(1, dt * 1.6);
      }
      // ---- visibility
      const reach = 260 * i.size;
      const vis = i.x > viewX0 - reach && i.x < viewX1 + reach && i.y > viewY0 - reach && i.y < viewY1 + reach;
      i.sprite.visible = vis;
      if (i.halo) i.halo.visible = vis;
      if (i.pool) i.pool.visible = vis;
      if (!vis) {
        if (i.light) i.light.intensity = 0;
        continue;
      }
      const ph = ((time * spec.rate + i.phase) % 1 + 1) % 1;
      const sp = i.sprite;
      if (sheets) {
        const b = this.baked[i.kind];
        if (!b || !b.frames.length) {
          sp.visible = false;
          continue;
        }
        sp.texture = b.frames[Math.floor(ph * b.frames.length) % b.frames.length];
        sp.anchor.set(b.anchorX, b.anchorY);
        const k = b.unit * i.size;
        const flip = i.kind === 'seapen' ? (i.phase < 0.5 ? 1 : -1) : i.face < 0 ? -1 : 1;
        const squash = i.kind === 'seapen' ? flip : Math.max(0.35, Math.abs(i.face)) * flip;
        sp.scale.set(k * squash, k);
        sp.alpha = 1;
        sp.rotation = i.kind === 'seapen' ? i.lean : Math.max(-0.2, Math.min(0.2, i.vy * 0.004)) * flip;
      } else {
        const tex = this.fallbackTexture(i.kind);
        sp.texture = tex;
        if (i.kind === 'seapen') sp.anchor.set(0.5, 0.97);
        else sp.anchor.set(0.5);
        const base = (spec.scale / 215) * 1.3 * i.size;
        const flip = i.face < 0 ? -1 : 1;
        const wob = Math.sin(time * 1.2 + i.phase * 9);
        let sxx = base * flip;
        let syy = base;
        if (i.kind === 'squid') { const pe = pulseEnvAt(ph); sxx *= 1 - 0.18 * pe; syy *= 1 + 0.14 * pe; }
        if (i.kind === 'siphonophore') syy *= 1 + 0.06 * wob;
        sp.scale.set(sxx, syy);
        sp.skew.x = i.kind === 'seapen' ? 0.07 * wob : 0;
        sp.rotation = i.kind === 'seapen' ? i.lean : 0;
      }
      sp.position.set(i.x, i.y);
      if (i.halo) {
        i.halo.position.set(i.x, i.y);
        const pulseG = i.kind === 'squid' ? 0.6 + 0.9 * pulseEnvAt(ph) : 1;
        i.halo.alpha = 0.13 * pulseG;
      }
      if (i.pool) {
        // warm pool on the silt under each sea pen, breathing with the light wave
        const wave = 0.8 + 0.2 * Math.sin(ph * Math.PI * 2 * 2 - 1);
        i.pool.position.set(i.x, i.y - 1 - 2 * i.size);
        i.pool.alpha = 0.32 * wave;
      }
      if (i.light) {
        const g = i.kind === 'squid' ? 0.55 + 0.75 * pulseEnvAt(ph) : 0.85 + 0.15 * Math.sin(time * 0.7 + i.phase * 6);
        i.light.x = i.x;
        i.light.y = i.y;
        i.light.intensity = i.baseIntensity * g;
      }
    }
    // sea-pen cluster lights: only while one of their pens is on screen
    for (const l of this.clusterLights) {
      const on = l.x > viewX0 - 160 && l.x < viewX1 + 160;
      l.intensity = on ? 0.5 * (0.88 + 0.12 * Math.sin(time * 0.45 + l.x * 0.01)) : 0;
    }
  }
}

function pulseEnvAt(ph: number): number {
  return pulseEnv(ph);
}
