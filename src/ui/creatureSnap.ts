import { Application, BlurFilter, Container, Rectangle, type Renderer } from 'pixi.js';
import { Creature3D, type CreatureModel } from '../actors/creature3d';
import { Critter } from '../actors/critters';
import type { SpeciesId } from '../game/state';
import { SIZE_SCALE, type Traits } from '../game/traits';
import { destroyTree } from '../scene/destroyTree';

/*
 * Phase 20: portraits of creatures for the collection book, creature cards and
 * the hatching reveal. They are the real creature rigs (src/actors/critters.ts),
 * the same ones that swim in the tanks, drawn once into a small picture by a
 * little renderer of their own (like the Field kit's Kestrel), then cached.
 *
 * Pictures are made a few at a time so opening the book never stalls a frame.
 * Use `snapImg(...)` for an <img> tag; it fills itself in when its picture is ready.
 */

const W = 160;
const H = 120;
/** Picture pixels per unit: sharp on a creature card at twice the density. */
const DENSITY = 2.5;
/** How long a portrait waits for its 3D model before settling for the 2D body. */
const MODEL_WAIT_MS = 6000;

let starting: Promise<Renderer | null> | null = null;
/** The game's own renderer (P10i): portraits draw off screen with it, so they need no WebGL context of their own. */
let shared: Renderer | null = null;

export function useSnapRenderer(r: Renderer): void {
  shared = r;
}
const cache = new Map<string, string>();
const queue: { key: string; species: SpeciesId; stage: 'young' | 'grown' | 'egg'; traits: Traits; since?: number }[] = [];
let pumping = false;

function start(): Promise<Renderer | null> {
  if (starting) return starting;
  starting = (async () => {
    if (shared) return shared;
    // Pages without the game (the dev zoo) still get a little renderer of their own.
    try {
      const a = new Application();
      await a.init({ preference: 'webgl', backgroundAlpha: 0, antialias: true, width: W, height: H, resolution: 2, autoStart: false });
      return a.renderer;
    } catch (err) {
      console.warn('Creature portraits unavailable', err);
      return null;
    }
  })();
  return starting;
}

export function snapKey(species: SpeciesId, t: Traits, stage: 'young' | 'grown' | 'egg' = 'grown'): string {
  return `${species}:${t.colour}:${t.pattern}:${t.radiant ? 1 : 0}:${stage}:${t.size ?? ''}${t.shape ?? 0}${t.heirloom ? 'h' : ''}${t.choir ? 'c' : ''}`;
}

/** The picture's address if it is ready (a data URL), else null (and it is queued). */
export function snapUrl(species: SpeciesId, t: Traits, stage: 'young' | 'grown' | 'egg' = 'grown'): string | null {
  const key = snapKey(species, t, stage);
  const hit = cache.get(key);
  if (hit) return hit;
  if (!queue.some((q) => q.key === key)) queue.push({ key, species, stage, traits: { colour: t.colour, pattern: t.pattern, radiant: t.radiant, size: t.size, shape: t.shape, heirloom: t.heirloom, choir: t.choir } });
  void pump();
  return null;
}

/** An <img> for a creature: filled in now if its picture is cached, or as soon as it is drawn. */
export function snapImg(species: SpeciesId, t: Traits, cls = '', stage: 'young' | 'grown' | 'egg' = 'grown', alt = ''): string {
  const url = snapUrl(species, t, stage);
  const key = snapKey(species, t, stage);
  return `<img class="snap ${cls}" data-snap="${key}" alt="${alt.replace(/"/g, '')}" ${url ? `src="${url}"` : 'src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" data-wait="1"'} draggable="false">`;
}

async function pump(): Promise<void> {
  if (pumping) return;
  pumping = true;
  const a = await start();
  while (queue.length && a) {
    const job = queue.shift()!;
    try {
      const late = job.since !== undefined && performance.now() - job.since > MODEL_WAIT_MS;
      const waiting = job.since !== undefined && !late && !Creature3D.isModelLoaded(job.species as CreatureModel);
      const url = waiting ? null : draw(a, job.species, job.stage, job.traits, late);
      if (!url) {
        // Its model is on the way (drawing asked for it): try again after the others.
        job.since ??= performance.now();
        queue.push(job);
        await new Promise((r) => setTimeout(r, 60));
        continue;
      }
      cache.set(job.key, url);
    } catch (err) {
      console.warn('Creature portrait failed', err);
      cache.set(job.key, 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7');
    }
    for (const img of document.querySelectorAll<HTMLImageElement>(`img[data-snap="${job.key}"]`)) {
      img.src = cache.get(job.key)!;
      img.removeAttribute('data-wait');
    }
    // A few per frame.
    if (queue.length % 3 === 0) await new Promise((r) => requestAnimationFrame(() => r(null)));
  }
  pumping = false;
}

/** The rectangle that is really painted. A 3D body sits in a much larger clear square. */
function painted(renderer: Renderer, host: Container): Rectangle {
  const b = host.getLocalBounds();
  const k = 128 / Math.max(1, b.width, b.height);
  const canvas = renderer.extract.canvas({ target: host, frame: new Rectangle(b.x, b.y, b.width, b.height), resolution: k }) as HTMLCanvasElement;
  const { width, height } = canvas;
  const px = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (px[(y * width + x) * 4 + 3] > 40) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
  return x1 < x0 ? new Rectangle(b.x, b.y, b.width, b.height) : new Rectangle(b.x + x0 / k, b.y + y0 / k, (x1 + 1 - x0) / k, (y1 + 1 - y0) / k);
}

/** The picture, or null while the creature's 3D model is still loading (unless `anyway`). */
function draw(renderer: Renderer, species: SpeciesId, stage: 'young' | 'grown' | 'egg', t: Traits, anyway: boolean): string | null {
  const critter = new Critter(species, stage, 7, { ...t, gen: 2 }, true);
  const host = new Container();
  const solid = new Container();
  // The glow layer is soft halos meant for the game's bloom pass: blur it here instead.
  critter.glow.blendMode = 'add';
  critter.glow.alpha = t.radiant || t.choir ? 0.9 : 0.45;
  critter.glow.filters = [new BlurFilter({ strength: 10, quality: 3 })];
  solid.addChild(critter.view, critter.emissive);
  host.addChild(critter.glow, solid);
  // A calm side-on pose, facing right, needs fully met.
  critter.face = 1;
  for (let i = 0; i < 8; i++) critter.update(1 / 30, 1.2 + i / 30, 0, 0, 12, 0, { vigour: 1, sick: 0, size: 1 });
  if (!anyway && stage !== 'egg' && Creature3D.enabled() && !critter.modelled) {
    critter.destroy();
    destroyTree(host);
    return null;
  }
  const b = painted(renderer, solid);
  // The rig is drawn at its size (tiny or giant); fit an ordinary one, so the size still shows.
  const k = t.size ? SIZE_SCALE[t.size] : 1;
  const fit = Math.min((W * 0.84) / Math.max(1, b.width / k), (H * 0.8) / Math.max(1, b.height / k));
  const s = Math.min(fit, (W * 0.96) / Math.max(1, b.width), (H * 0.92) / Math.max(1, b.height));
  host.scale.set(s);
  host.position.set(W / 2 - (b.x + b.width / 2) * s, H / 2 - (b.y + b.height / 2) * s);
  // Off screen: extract draws the frame into a texture of its own, never onto the game's screen.
  const frame = new Container();
  frame.addChild(host);
  const canvas = renderer.extract.canvas({ target: frame, frame: new Rectangle(0, 0, W, H), resolution: DENSITY }) as HTMLCanvasElement;
  const url = canvas.toDataURL('image/png');
  // Critter.destroy frees its 3D model's atlas cell too; destroying the frame alone kept it (P10i.1).
  critter.destroy();
  destroyTree(frame);
  return url;
}
