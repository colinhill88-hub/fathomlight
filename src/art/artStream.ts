import { stillContext } from './stillCanvas';
import { Texture, TextureSource } from 'pixi.js';
import { mobileProfile } from '../presets';

/**
 * Paintings that arrive after the game has started.
 *
 * `streamTexture` answers at once with a clear texture of the painting's real size, so scenery can be
 * built and laid out straight away. The painting fills it in when the file lands. Paintings near
 * Kestrel come first (`near`), and Continue on the title screen waits for those only.
 */
interface Job {
  url: string;
  near: boolean;
  fill(image: HTMLImageElement): void;
  tries: number;
}

export interface StreamOptions {
  /** Needed where the save opens: loaded first, and the title waits for it. */
  near?: boolean;
  mipmaps?: boolean;
  /** Tiles (walls, floors and rock). */
  repeat?: boolean;
  /** Pixels per texture unit. */
  resolution?: number;
  /** Turn the decoded picture into the canvas to show (the same size). */
  paint?: (image: HTMLImageElement, width: number, height: number) => HTMLCanvasElement;
}

/** More than this at once only makes the first ones slower. */
const AT_ONCE = 12;
const queue: Job[] = [];
let running = 0;
let nearAll = 0;
let nearLeft = 0;
let allLeft = 0;
let waiting: { near: boolean; done: () => void }[] = [];

function plain(image: HTMLImageElement, width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  stillContext(c)!.drawImage(image, 0, 0, width, height);
  return c;
}

function settle(near: boolean, weight = 1): void {
  allLeft -= weight;
  if (near) nearLeft -= weight;
  const ready = waiting.filter((w) => (w.near ? nearLeft === 0 : allLeft === 0));
  if (!ready.length) return;
  waiting = waiting.filter((w) => !ready.includes(w));
  for (const w of ready) w.done();
}

async function run(job: Job): Promise<void> {
  const image = new Image();
  image.decoding = 'async';
  image.fetchPriority = job.near ? 'high' : 'low';
  image.src = job.url;
  try {
    await image.decode();
    job.fill(image);
  } catch (error) {
    // A dropped connection: let the game go on, and keep trying quietly.
    if (job.tries === 0) console.warn(`Artwork ${job.url} has not loaded. Trying again.`, error);
    if (job.tries === 1) settle(job.near);
    job.tries++;
    if (job.tries <= 8) setTimeout(() => { queue.push(job); pump(); }, Math.min(30000, 600 * 2 ** job.tries));
    return;
  }
  if (job.tries < 2) settle(job.near);
}

function pump(): void {
  while (running < AT_ONCE && queue.length) {
    const at = queue.findIndex((j) => j.near);
    const [job] = queue.splice(Math.max(0, at), 1);
    running++;
    void run(job).finally(() => {
      running--;
      pump();
    });
  }
}

/** A texture of `width` × `height` pixels that shows the picture at `url` once it has loaded. */
export function streamTexture(url: string, width: number, height: number, o: StreamOptions = {}): Texture {
  const resolution = o.resolution ?? 1;
  const source = new TextureSource({ width: width / resolution, height: height / resolution, resolution, autoGenerateMipmaps: !!o.mipmaps });
  if (o.repeat) source.style.addressMode = 'repeat';
  const near = !!o.near;
  allLeft++;
  if (near) {
    nearAll++;
    nearLeft++;
  }
  queue.push({
    url,
    near,
    tries: 0,
    fill: (image) => {
      if (source.destroyed) return;
      // Phones and Low keep the picture itself: the browser can drop its pixels once they're on the GPU.
      const asIs = mobileProfile && !o.paint && image.naturalWidth === width && image.naturalHeight === height;
      source.resource = asIs ? image : (o.paint ?? plain)(image, width, height);
      source.uploadMethodId = 'image';
      source.autoGarbageCollect = true;
      source.update();
    },
  });
  queueMicrotask(pump);
  return new Texture({ source });
}

/** Something else the title should wait for, counting as much as `weight` paintings. */
export function waitForNear(done: Promise<unknown>, weight: number): void {
  nearAll += weight;
  nearLeft += weight;
  allLeft += weight;
  const over = (): void => settle(true, weight);
  done.then(over, over);
}

/** How much of the art near Kestrel is in, 0 to 1. */
export function nearArtProgress(): number {
  return nearAll ? 1 - nearLeft / nearAll : 1;
}

/** Resolves when the art near Kestrel (or all of it) has loaded, or has failed twice. */
export function artLoaded(which: 'near' | 'all'): Promise<void> {
  const left = which === 'near' ? nearLeft : allLeft;
  return left === 0 ? Promise.resolve() : new Promise((done) => waiting.push({ near: which === 'near', done }));
}

// Where the save opens. Set before any art is asked for.
let placeX = 0;
/** Is the base (or part of it) close to where the save opens? */
let placeBase = false;

export function setArtPlace(x: number, hasBase: boolean): void {
  placeX = x;
  placeBase = hasBase;
}

/** Does this stretch of the world come within a screen or two of where the save opens? */
export function artNear(x0: number, x1: number): boolean {
  return placeX > x0 - 2500 && placeX < x1 + 2500;
}

/** Does the save open beside its base? */
export function artAtBase(): boolean {
  return placeBase;
}
