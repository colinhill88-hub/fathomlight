import { stillContext } from '../art/stillCanvas';
import { ImageSource, Texture } from 'pixi.js';
import domeDetails from '../art/rooms/dome-details.webp?url&no-inline';
import specimens from '../art/rooms/lab-samples.webp?url&no-inline';
import salvage from '../art/rooms/salvage-bin.webp?url&no-inline';
import samples from '../art/rooms/workshop-samples.webp?url&no-inline';
import sketch from '../art/rooms/voyage-sketch.webp?url&no-inline';
import model from '../art/rooms/works-model.webp?url&no-inline';
import domeBack from '../art/habitat/dome_back.webp?url&no-inline';
import domeFront from '../art/habitat/dome_front.webp?url&no-inline';
import labBack from '../art/rooms/lab.webp?url&no-inline';
import filterBack from '../art/rooms/filter.webp?url&no-inline';
import workshopBack from '../art/rooms/workshop.webp?url&no-inline';
import pressBack from '../art/rooms/press.webp?url&no-inline';
import garden from '../art/rooms/greenhouse.webp?url&no-inline';
import farmBack from '../art/rooms/farm.webp?url&no-inline';
import reviveBack from '../art/rooms/revive.webp?url&no-inline';
import storageBack from '../art/rooms/storage.webp?url&no-inline';
import sorterBack from '../art/rooms/sorter.webp?url&no-inline';
import feederBack from '../art/rooms/feeder.webp?url&no-inline';
import recompBack from '../art/rooms/recomp.webp?url&no-inline';
import worksBack from '../art/rooms/works.webp?url&no-inline';
import lanternBack from '../art/rooms/lantern.webp?url&no-inline';
import bracketBack from '../art/rooms/bracket.webp?url&no-inline';
import junctionBack from '../art/rooms/junction.webp?url&no-inline';
import turbineBack from '../art/rooms/turbine.webp?url&no-inline';
import thermalBack from '../art/rooms/thermal.webp?url&no-inline';
import vcorridorBack from '../art/rooms/vcorridor.webp?url&no-inline';
import shaftBack from '../art/rooms/shaft.webp?url&no-inline';
import craneBack from '../art/rooms/crane.webp?url&no-inline';
import dockBack from '../art/rooms/dock.webp?url&no-inline';
import signalBack from '../art/rooms/signal.webp?url&no-inline';
import bedroomBack from '../art/rooms/bedroom.webp?url&no-inline';
import gtankBack from '../art/rooms/gtank.webp?url&no-inline';

/**
 * The painted rooms' textures, held only while they're wanted (A5-01d.1).
 *
 * Each kind of room has one painted layer behind it (and the dome one in front), shared by every room of that kind. They load
 * when Kestrel comes near (`update`), so they're ready before he reaches a door, and they're let go
 * once he has been well away for a while and no level is drawing them. A level never swaps art in
 * the middle of a visit: whatever is ready when it's built is what it draws (`acquire`).
 *
 * To add a painted one-story room: scripts/prep-painted-room.mjs, its file here, and its entry in
 * paintedRoom.ts.
 */
const FILES = {
  dome: { back: domeBack, front: domeFront, detail: domeDetails },
  lab: { back: labBack, detail: specimens },
  filter: { back: filterBack },
  workshop: { back: workshopBack, detail: samples },
  press: { back: pressBack },
  farm: { back: farmBack, detail: garden },
  revive: { back: reviveBack },
  storage: { back: storageBack },
  sorter: { back: sorterBack },
  feeder: { back: feederBack },
  recomp: { back: recompBack },
  works: { back: worksBack, detail: model },
  lantern: { back: lanternBack },
  bracket: { back: bracketBack },
  junction: { back: junctionBack },
  turbine: { back: turbineBack },
  thermal: { back: thermalBack },
  corridor: { back: junctionBack }, // shares junction's texture (see SAME)
  vcorridor: { back: vcorridorBack },
  shaft: { back: shaftBack },
  crane: { back: craneBack, detail: salvage },
  dock: { back: dockBack },
  signal: { back: signalBack },
  bedroom: { back: bedroomBack, detail: sketch },
  gtank: { back: gtankBack },
};
export type RoomArtKind = keyof typeof FILES;
export const ROOM_ART_KINDS = Object.keys(FILES) as RoomArtKind[];
export interface RoomLayers { back: Texture; front?: Texture; detail?: Texture }

/** How long unused art is kept once nothing is near it, and how long a failed load waits to retry. */
const KEEP_SECONDS = 20;
const RETRY_SECONDS = 30;

/** Kinds that paint with another kind's file: one loaded copy and one release count between them (P13j). */
const SAME: Partial<Record<RoomArtKind, RoomArtKind>> = { corridor: 'junction' };
const canon = (kind: RoomArtKind): RoomArtKind => SAME[kind] ?? kind;
const TWINNED = new Set<RoomArtKind>(Object.values(SAME));

/** At most one room starts decoding every START_GAP_MS (about three frames), and at most one texture goes to the GPU a frame (P13j). */
const START_GAP_MS = 50;
let lastStart = -Infinity;
let frameNo = 0;
const uploads: { texture: Texture; done: () => void }[] = [];
let pumping = false;

function pump(): void {
  if (pumping) return;
  pumping = true;
  const step = () => {
    const next = uploads.shift();
    if (next) {
      if (!next.texture.destroyed) options?.upload(next.texture);
      next.done();
    }
    if (uploads.length) requestAnimationFrame(step);
    else pumping = false;
  };
  requestAnimationFrame(step);
}

/** Resolves once this texture has had its turn on the GPU, one a frame in the order asked. */
function queueUpload(texture: Texture): Promise<void> {
  return new Promise((done) => {
    uploads.push({ texture, done });
    pump();
  });
}

interface Entry {
  layers?: RoomLayers;
  loading: boolean;
  users: number;
  idle: number;
  wait: number;
  /** The last frame `update` ran for this entry (a kind and its twin both call it). */
  stamp: number;
}

const entries = new Map<RoomArtKind, Entry>();
let options: { small: boolean; upload: (texture: Texture) => void } | null = null;

/** Turn painted rooms on. `small` takes them at two thirds size; `upload` puts a texture on the GPU ahead of its first draw. */
export function enableRoomArt(o: NonNullable<typeof options>): void {
  if (!options) {
    const tick = () => {
      frameNo++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  options = o;
}

async function decode(url: string, scale: number): Promise<HTMLImageElement | HTMLCanvasElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  if (scale >= 1) return img;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  stillContext(canvas)!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function load(kind: RoomArtKind, e: Entry): Promise<void> {
  const o = options!;
  e.loading = true;
  try {
    const scale = o.small ? 2 / 3 : 1;
    const files: { back: string; front?: string; detail?: string } = FILES[kind];
    const [back, front, detail] = await Promise.all([
      decode(files.back, scale),
      files.front ? decode(files.front, scale) : undefined,
      // A missing keepsake must never cost the room its painting.
      files.detail ? decode(files.detail, scale).catch(() => undefined) : undefined,
    ]);
    // Sources of their own, outside Pixi's global cache, so destroying one really lets it go.
    const texture = (resource: HTMLImageElement | HTMLCanvasElement) =>
      new Texture({ source: new ImageSource({ resource, autoGenerateMipmaps: true }) });
    e.layers = { back: texture(back), front: front && texture(front), detail: detail && texture(detail) };
    // One upload a frame across every room, so loads never add up to a hitch.
    for (const t of [e.layers.back, e.layers.front, e.layers.detail]) {
      if (t) await queueUpload(t);
    }
  } catch (err) {
    e.wait = RETRY_SECONDS;
    console.warn(`The painted ${kind} could not be loaded; the drawn one stays.`, err);
  }
  e.loading = false;
}

/** The layers, if they're ready now; the caller must `release` them when it stops drawing them. */
export function acquire(kind: RoomArtKind): RoomLayers | undefined {
  const e = entries.get(canon(kind));
  if (!e?.layers) return undefined;
  e.users++;
  return e.layers;
}

export function release(kind: RoomArtKind): void {
  const e = entries.get(canon(kind));
  if (e && e.users > 0) e.users--;
}

/**
 * Once a frame. `near`: a room of this kind is close enough that it should be ready. `far`: none is
 * close enough to keep it. (Between the two it stays as it is, so swimming about doesn't reload it.)
 */
export function update(kind: RoomArtKind, dt: number, near: boolean, far: boolean): void {
  if (!options) return;
  const key = canon(kind);
  const twin = TWINNED.has(key);
  let e = entries.get(key);
  if (!e) {
    if (!near) return;
    entries.set(key, (e = { loading: false, users: 0, idle: 0, wait: 0, stamp: -1 }));
  }
  const first = e.stamp !== frameNo;
  e.stamp = frameNo;
  if (first) e.wait = Math.max(0, e.wait - dt);
  // One room starts at a time, a few frames apart; the others wait their turn.
  if (near && !e.layers && !e.loading && e.wait === 0 && performance.now() - lastStart >= START_GAP_MS) {
    lastStart = performance.now();
    void load(key, e);
  }
  // A kind and its twin both report each frame: the entry is idle only if neither wants it.
  if (first) e.idle = far && e.users === 0 ? e.idle + dt : 0;
  else if (!far) e.idle = 0;
  if (twin && first) return;
  if (e.layers && !e.loading && e.idle >= KEEP_SECONDS) {
    e.layers.back.destroy(true);
    e.layers.front?.destroy(true);
    e.layers.detail?.destroy(true);
    e.layers = undefined;
  }
}
