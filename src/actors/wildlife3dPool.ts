import { Rectangle, Texture, type Sprite, type TextureSource } from 'pixi.js';
import type { BiomeGroundId } from '../art/biomeGround';
import type { SpeciesId } from '../game/state';
import { lowProfile, mobileProfile } from '../presets';
import { Creature3D, type CreatureModel } from './creature3d';

/**
 * Shared looping 3D sprite-sheet pool for keepable Earth wildlife & tank/Sanctuary
 * creatures (`glowfin`, `puffcap`, `ray`, `crab`, `shrimp`, `snail`, `eel`, `horse`).
 *
 * Instead of re-rendering every visible 3D creature into the WebGL2 atlas every frame
 * (6–10 offscreen draws per critter), each `(species, look, shape, pattern, clip)` variant actually on
 * screen is baked on demand into one shared 2D canvas sheet (16 frames × 256 px desktop;
 * 12 frames × 128 px on phones, 96 px on Low). Once a strip finishes baking, its temporary `Creature3D`
 * baker and WebGL2 atlas slot are destroyed immediately, so steady-state rendering costs
 * 0 offscreen 3D draw calls and every baked critter batches on one Pixi TextureSource.
 *
 * Strips and unused GLB models are released when their biome is left, when the Sanctuary
 * closes, or after going untouched for several seconds. Predators, Linnea, robots,
 * Petrel and UFO actors stay on live `Creature3D`.
 */

/** Big enough that a grown creature is not stretched on a 1080p screen, or in the care camera on a phone. */
const CELL_PX = lowProfile ? 96 : mobileProfile ? 128 : 256;
const FRAMES = mobileProfile ? 12 : 16;
const SHEET_W = CELL_PX * FRAMES; // 1152 Low, 1536 phones, 4096 desktop
const INIT_ROWS = 4;
const GROW_ROWS = 4;
const MAX_ROWS = mobileProfile ? 32 : 16; // that many strips at once
const BAKE_BUDGET_PER_FRAME = mobileProfile ? 6 : 8;
const STALE_MS = 5000;
const DPR = typeof devicePixelRatio === 'number' ? Math.min(2, Math.max(1, devicePixelRatio)) : 1;

const BIOME_SPECIES: Partial<Record<BiomeGroundId, readonly SpeciesId[]>> = {
  grotto: ['puffcap'],
  meadow: ['ray'],
  forest: ['crab', 'shrimp'],
  trench: ['snail', 'eel', 'horse'],
};

export interface WildlifeBakeSpec {
  len: number;
  x: number;
  y: number;
  tilt: number;
  turn?: number;
  floor?: boolean;
}

export interface WildlifeLookOpts {
  hue?: number;
  sat?: number;
  val?: number;
}

export interface BakedSample {
  texture: Texture;
  cellWorld: number;
  offsetX: number;
  offsetY: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  duration: number;
}

interface Strip {
  key: string;
  species: SpeciesId;
  look: number;
  clip: string;
  form: { shape: number; pattern: number };
  spec: WildlifeBakeSpec;
  row: number;
  frames: Texture[];
  baked: number;
  done: boolean;
  duration: number;
  cellWorld: number;
  offsetX: number;
  offsetY: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  lastUsed: number;
  baker: Creature3D | null;
}

class Wildlife3DSheetPool {
  private sheetCanvas: HTMLCanvasElement | null = null;
  private sheetCtx: CanvasRenderingContext2D | null = null;
  private sheetSource: TextureSource | null = null;
  private capacityRows = 0;
  private strips = new Map<string, Strip>();
  private rowOwners: (Strip | null)[] = [];
  private budgetFrame = -1;
  private budgetUsed = 0;
  private frameSeq = 0;
  private frameScheduled = false;
  private lastReap = 0;
  /** The sprites showing a frame, so none is left holding one that has been destroyed. */
  private holders = new Map<Sprite, Strip>();

  private ensureFrameCounter(): void {
    if (this.frameScheduled) return;
    this.frameScheduled = true;
    const bump = () => {
      this.frameScheduled = false;
      this.frameSeq++;
      this.budgetUsed = 0;
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(bump);
    else queueMicrotask(bump);
  }

  private ensureSheet(minRows: number): boolean {
    if (typeof document === 'undefined') return false;
    if (!this.sheetCanvas) {
      const rows = Math.max(INIT_ROWS, Math.min(MAX_ROWS, minRows));
      const c = document.createElement('canvas');
      c.width = SHEET_W;
      c.height = rows * CELL_PX;
      const ctx = c.getContext('2d');
      if (!ctx) return false;
      this.sheetCanvas = c;
      this.sheetCtx = ctx;
      this.sheetSource = Texture.from(c).source;
      // Creatures are mostly shown smaller than their frames: smaller copies keep their edges smooth.
      if (!lowProfile) this.sheetSource.autoGenerateMipmaps = true;
      this.capacityRows = rows;
      this.rowOwners = new Array(rows).fill(null);
      return true;
    }
    if (minRows <= this.capacityRows) return true;
    const nextRows = Math.min(MAX_ROWS, Math.max(minRows, this.capacityRows + GROW_ROWS));
    if (nextRows <= this.capacityRows) return false;
    // Preserve already-baked rows across vertical resize without re-baking.
    const tmp = document.createElement('canvas');
    tmp.width = this.sheetCanvas.width;
    tmp.height = this.sheetCanvas.height;
    const tctx = tmp.getContext('2d');
    if (tctx) tctx.drawImage(this.sheetCanvas, 0, 0);
    this.sheetCanvas.height = nextRows * CELL_PX;
    this.sheetCtx = this.sheetCanvas.getContext('2d');
    if (this.sheetCtx) {
      this.sheetCtx.clearRect(0, 0, this.sheetCanvas.width, this.sheetCanvas.height);
      this.sheetCtx.drawImage(tmp, 0, 0);
    }
    this.capacityRows = nextRows;
    while (this.rowOwners.length < nextRows) this.rowOwners.push(null);
    if (this.sheetSource) {
      this.sheetSource.resize(SHEET_W, nextRows * CELL_PX);
      this.sheetSource.update();
    }
    for (const st of this.strips.values()) {
      for (const f of st.frames) f.updateUvs();
    }
    return true;
  }

  private allocRow(now: number): number {
    if (!this.ensureSheet(INIT_ROWS)) return -1;
    for (let r = 0; r < this.capacityRows; r++) {
      if (!this.rowOwners[r]) return r;
    }
    // Reclaim any strip unused for > 1.5 s before growing.
    let oldest: Strip | null = null;
    for (const st of this.strips.values()) {
      if (now - st.lastUsed > 1500 && (!oldest || st.lastUsed < oldest.lastUsed)) oldest = st;
    }
    if (oldest) {
      const r = oldest.row;
      this.freeStrip(oldest);
      return r;
    }
    // Grow vertically if under MAX_ROWS.
    if (this.capacityRows < MAX_ROWS && this.ensureSheet(this.capacityRows + GROW_ROWS)) {
      for (let r = 0; r < this.capacityRows; r++) {
        if (!this.rowOwners[r]) return r;
      }
    }
    return -1;
  }

  private freeStrip(st: Strip): void {
    this.strips.delete(st.key);
    if (this.rowOwners[st.row] === st) this.rowOwners[st.row] = null;
    for (const [sprite, held] of this.holders) if (held === st) this.drop(sprite);
    for (const f of st.frames) f.destroy(false);
    st.frames = [];
    st.baker?.destroy();
    st.baker = null;
    if (this.sheetCtx) {
      this.sheetCtx.clearRect(0, st.row * CELL_PX, SHEET_W, CELL_PX);
    }
  }

  /** This sprite shows no frame any more. */
  drop(sprite: Sprite): void {
    this.holders.delete(sprite);
    if (!sprite.destroyed) sprite.texture = Texture.EMPTY;
  }

  private maybeReleaseModel(species: SpeciesId): void {
    for (const st of this.strips.values()) {
      if (st.species === species) return;
    }
    Creature3D.releaseModel(species as CreatureModel);
  }

  private destroySheetIfEmpty(): void {
    if (this.strips.size > 0) return;
    this.sheetSource?.destroy();
    this.sheetSource = null;
    this.sheetCanvas = null;
    this.sheetCtx = null;
    this.capacityRows = 0;
    this.rowOwners = [];
  }

  /**
   * Sample a baked looping frame for `(species, look, form, clip)` at `phase` (0..1).
   * `sprite` is what will show it.
   * Returns:
   * - `BakedSample` when at least one baked frame is ready to draw
   * - `'loading'` while the GLB model is still downloading
   * - `'full'` if every sheet row is occupied (caller falls back to live Creature3D)
   */
  sample(
    species: SpeciesId,
    look: number,
    form: { shape: number; pattern: number },
    clip: string,
    spec: WildlifeBakeSpec,
    lookOpts: WildlifeLookOpts | undefined,
    phase: number,
    sprite: Sprite,
  ): BakedSample | 'loading' | 'full' {
    if (!Creature3D.enabled()) return 'loading';
    this.ensureFrameCounter();
    const now = performance.now();
    if (now - this.lastReap > 2000) {
      this.lastReap = now;
      this.reapStale(now, STALE_MS);
    }

    const one = `${species}:${look}:${form.shape}${form.pattern}:`;
    const key = one + clip;
    let st = this.strips.get(key);
    if (!st) {
      const row = this.allocRow(now);
      // No room for both its clips: it keeps the one it has.
      if (row < 0) st = [...this.strips.values()].find((o) => o.key.startsWith(one));
      if (row < 0 && !st) return 'full';
      st ??= {
        key,
        species,
        look,
        clip,
        form,
        spec,
        row,
        frames: [],
        baked: 0,
        done: false,
        duration: 1.4,
        cellWorld: spec.len * 1.4,
        offsetX: spec.x,
        offsetY: spec.y,
        bounds: { minX: spec.x - spec.len * 0.5, minY: spec.y - spec.len * 0.4, maxX: spec.x + spec.len * 0.5, maxY: spec.y + spec.len * 0.4 },
        lastUsed: now,
        baker: new Creature3D(species as CreatureModel, { tilt: spec.tilt, turn: spec.turn, look: lookOpts, form, units: mobileProfile ? 2 : 4 }),
      };
      if (row >= 0) {
        this.strips.set(key, st);
        this.rowOwners[row] = st;
      }
    }
    st.lastUsed = now;

    if (!st.done && st.baker?.ready) {
      this.bakeStep(st);
    }

    const count = st.frames.length;
    if (count === 0) return 'loading';
    this.holders.set(sprite, st);
    const norm = ((phase % 1) + 1) % 1;
    const idx = Math.floor(norm * count) % count;
    return {
      texture: st.frames[idx],
      cellWorld: st.cellWorld,
      offsetX: st.offsetX,
      offsetY: st.offsetY,
      bounds: st.bounds,
      duration: st.duration,
    };
  }

  private bakeStep(st: Strip): void {
    const baker = st.baker;
    const ctx = this.sheetCtx;
    const src = this.sheetSource;
    if (!baker || !ctx || !src) return;
    if (this.budgetFrame !== this.frameSeq) {
      this.budgetFrame = this.frameSeq;
      this.budgetUsed = 0;
    }
    // Always allow frame 0 to bake immediately so newly shown creatures / portrait snaps don't stall.
    const remaining = Math.max(st.baked === 0 ? 1 : 0, BAKE_BUDGET_PER_FRAME - this.budgetUsed);
    if (remaining <= 0) return;

    const dur = baker.duration(st.clip) || baker.duration('Idle') || 1.4;
    st.duration = Math.max(0.2, dur);
    // Drawn at twice the size and shrunk into the sheet: a 512 px slot on desktop, 256 px on phones, 128 px on Low.
    const screenPx = (lowProfile ? 128 : mobileProfile ? 256 : 512) / DPR;
    const dy = st.row * CELL_PX;
    const batch = Math.min(remaining, FRAMES - st.baked);
    let didBake = false;

    for (let k = 0; k < batch && st.baked < FRAMES; k++) {
      const idx = st.baked;
      const phase = idx / FRAMES;
      if (!baker.render({
        dt: 0,
        clip: st.clip,
        phase,
        heading: 1,
        len: st.spec.len,
        x: st.spec.x,
        y: st.spec.y,
        feet: st.spec.floor,
        screenPx,
        glow: 1.1,
      })) {
        break;
      }
      const tex = baker.sprite.texture;
      const tw = tex.width;
      const res = tex.source.resource as CanvasImageSource | undefined;
      if (!res || tw <= 0) break;
      if (idx === 0) {
        st.cellWorld = baker.sprite.scale.y * tw;
        st.offsetX = baker.sprite.x;
        st.offsetY = baker.sprite.y;
        st.bounds.minX = baker.bounds.minX;
        st.bounds.minY = baker.bounds.minY;
        st.bounds.maxX = baker.bounds.maxX;
        st.bounds.maxY = baker.bounds.maxY;
      }
      const fr = tex.frame;
      const dx = idx * CELL_PX;
      ctx.clearRect(dx, dy, CELL_PX, CELL_PX);
      ctx.drawImage(res, fr.x, fr.y, fr.width, fr.height, dx, dy, CELL_PX, CELL_PX);
      st.frames.push(new Texture({ source: src, frame: new Rectangle(dx, dy, CELL_PX, CELL_PX) }));
      st.baked++;
      this.budgetUsed++;
      didBake = true;
    }

    if (didBake) src.update();
    if (st.baked >= FRAMES) {
      st.done = true;
      // Immediately release the baker & its WebGL2 atlas slot: steady-state offscreen draws = 0.
      baker.destroy();
      st.baker = null;
    }
  }

  reapStale(now = performance.now(), maxAgeMs = STALE_MS): void {
    const expiredSpecies = new Set<SpeciesId>();
    for (const st of [...this.strips.values()]) {
      if (now - st.lastUsed > maxAgeMs) {
        expiredSpecies.add(st.species);
        this.freeStrip(st);
      }
    }
    if (expiredSpecies.size) {
      for (const sp of expiredSpecies) this.maybeReleaseModel(sp);
      this.destroySheetIfEmpty();
      Creature3D.compactAtlas();
    }
  }

  /** Release baked sheets & GLB models for species belonging to a biome that was just left. */
  releaseBiome(id: BiomeGroundId): void {
    const species = BIOME_SPECIES[id];
    if (!species?.length) return;
    const now = performance.now();
    const removed = new Set<SpeciesId>();
    for (const sp of species) {
      for (const st of [...this.strips.values()]) {
        // Only release if not actively rendered this moment (e.g. inside Sanctuary or tanks).
        if (st.species === sp && now - st.lastUsed > 400) {
          this.freeStrip(st);
          removed.add(sp);
        }
      }
    }
    for (const sp of removed) this.maybeReleaseModel(sp);
    this.destroySheetIfEmpty();
    if (removed.size) Creature3D.compactAtlas();
  }

  /** Release all idle wildlife strips (e.g. closing Sanctuary). */
  releaseIdle(maxAgeMs = 400): void {
    this.reapStale(performance.now(), maxAgeMs);
  }

  /** Force-release every cached wildlife strip and destroy the shared sheet immediately. */
  releaseAll(): void {
    const species = new Set<SpeciesId>();
    for (const st of [...this.strips.values()]) {
      species.add(st.species);
      this.freeStrip(st);
    }
    for (const sp of species) this.maybeReleaseModel(sp);
    this.destroySheetIfEmpty();
    Creature3D.compactAtlas();
  }

  /** Periodic lightweight maintenance (called from Wildlife.update) so empty biomes release promptly. */
  tick(): void {
    if (this.strips.size === 0) return;
    const now = performance.now();
    if (now - this.lastReap > 1500) {
      this.lastReap = now;
      this.reapStale(now, STALE_MS);
    }
  }

  /** Diagnostic snapshot for automated verification. */
  stats(): {
    strips: number;
    done: number;
    sheetWidth: number;
    sheetHeight: number;
    cellPx: number;
    framesPerStrip: number;
    keys: string[];
    loadedModels: SpeciesId[];
  } {
    const allSpecies: SpeciesId[] = ['glowfin', 'puffcap', 'ray', 'crab', 'shrimp', 'snail', 'eel', 'horse'];
    return {
      strips: this.strips.size,
      done: [...this.strips.values()].filter((s) => s.done).length,
      sheetWidth: this.sheetCanvas?.width ?? 0,
      sheetHeight: this.sheetCanvas?.height ?? 0,
      cellPx: CELL_PX,
      framesPerStrip: FRAMES,
      keys: [...this.strips.keys()],
      loadedModels: allSpecies.filter((sp) => Creature3D.isModelLoaded(sp as CreatureModel)),
    };
  }
}

export const wildlife3dPool = new Wildlife3DSheetPool();

export function releaseWildlifeBiome(id: BiomeGroundId): void {
  wildlife3dPool.releaseBiome(id);
}

export function releaseWildlifeSheets(force = false): void {
  if (force) wildlife3dPool.releaseAll();
  else wildlife3dPool.releaseIdle();
}

export function tickWildlife3d(): void {
  wildlife3dPool.tick();
}

export function wildlife3dStats() {
  return wildlife3dPool.stats();
}
