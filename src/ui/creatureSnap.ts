import { Application, BlurFilter, Container, Rectangle, type Renderer } from 'pixi.js';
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

let starting: Promise<Renderer | null> | null = null;
/** The game's own renderer (P10i): portraits draw off screen with it, so they need no WebGL context of their own. */
let shared: Renderer | null = null;

export function useSnapRenderer(r: Renderer): void {
  shared = r;
}
const cache = new Map<string, string>();
const queue: { key: string; species: SpeciesId; stage: 'young' | 'grown' | 'egg'; traits: Traits }[] = [];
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
  return `<img class="snap ${cls}" data-snap="${key}" alt="${alt.replace(/"/g, '')}" ${url ? `src="${url}"` : 'src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-wait="1"'} draggable="false">`;
}

async function pump(): Promise<void> {
  if (pumping) return;
  pumping = true;
  const a = await start();
  while (queue.length && a) {
    const job = queue.shift()!;
    try {
      cache.set(job.key, draw(a, job.species, job.stage, job.traits));
    } catch (err) {
      console.warn('Creature portrait failed', err);
      cache.set(job.key, 'data:image/gif;base64,R0lGODlhAQABAAAAACw=');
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

function draw(renderer: Renderer, species: SpeciesId, stage: 'young' | 'grown' | 'egg', t: Traits): string {
  const critter = new Critter(species, stage, 7, { ...t, gen: 2 }, true);
  const host = new Container();
  // The glow layer is soft halos meant for the game's bloom pass: blur it here instead.
  critter.glow.blendMode = 'add';
  critter.glow.alpha = t.radiant || t.choir ? 0.9 : 0.45;
  critter.glow.filters = [new BlurFilter({ strength: 10, quality: 3 })];
  host.addChild(critter.glow, critter.view, critter.emissive);
  // A calm side-on pose, facing right, needs fully met.
  critter.face = 1;
  for (let i = 0; i < 8; i++) critter.update(1 / 30, 1.2 + i / 30, 0, 0, 12, 0, { vigour: 1, sick: 0, size: 1 });
  const b = critter.view.getBounds();
  // The rig is drawn at its size (tiny or giant); fit an ordinary one, so the size still shows.
  const k = t.size ? SIZE_SCALE[t.size] : 1;
  const fit = Math.min((W * 0.7) / Math.max(1, b.width / k), (H * 0.66) / Math.max(1, b.height / k));
  const s = Math.min(fit, (W * 0.96) / Math.max(1, b.width), (H * 0.92) / Math.max(1, b.height));
  host.scale.set(s);
  host.position.set(W / 2 - (b.x + b.width / 2) * s, H / 2 - (b.y + b.height / 2) * s);
  // Off screen: extract draws the frame into a texture of its own, never onto the game's screen.
  const frame = new Container();
  frame.addChild(host);
  const canvas = renderer.extract.canvas({ target: frame, frame: new Rectangle(0, 0, W, H), resolution: 2 }) as HTMLCanvasElement;
  const url = canvas.toDataURL('image/png');
  // Critter.destroy frees its 3D model's atlas cell too; destroying the frame alone kept it (P10i.1).
  critter.destroy();
  destroyTree(frame);
  return url;
}
