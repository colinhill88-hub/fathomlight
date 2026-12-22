/**
 * Cuts the painted props and creatures out of their white backgrounds, once, ahead of time.
 *
 * The paintings in `src/art/<group>/` are the masters. `node scripts/prep-cutouts.mjs` opens this
 * module in Chrome and writes what the game loads to `src/art/cut/`, already cut out, cropped and at
 * the size it is drawn. Run it again after adding or changing a painting. Nothing here ships.
 */
import { stillContext } from '../art/stillCanvas';
import { cutOutWhite, loadImage } from '../art/creatureArt';

const masters = import.meta.glob<string>(
  '../art/{kestrel,vehicles,base,wrecks,interior,decor,foes,pickups,bottom,landmarks,sky,creatures}/*.{webp,jpg,png}',
  { eager: true, import: 'default', query: '?url&no-inline' },
);
const backdrops = import.meta.glob<string>('../art/{sunlit-shallows,kelp-forest,wreck-shelf}/*.png', { eager: true, import: 'default', query: '?url&no-inline' });

/** The longest side each group is drawn at, in pixels. */
const MAX_DIM: Record<string, number> = {
  kestrel: 320, vehicles: 384, base: 512, wrecks: 960, interior: 384, decor: 220, foes: 320, pickups: 180, bottom: 200, landmarks: 512, sky: 384, creatures: 320,
};

/**
 * Art whose pale areas are paint, not background: the cut-out must not treat enclosed white
 * there as holes (it punched dark gashes in the pale sanctum and shallows shelves, panes out of
 * the revive dome, a hole in the jar and specks in the lantern's nacre ring; art audit, Nov 28, 2026).
 */
const KEEP_PALE = new Set([
  'kestrel/head', 'kestrel/jar', 'landmarks/shelf_sanctum', 'landmarks/shelf_shallows', 'base/revive',
  'vehicles/sub_choir_trim', 'sky/sun', 'sky/moon', 'sky/gull_body', 'sky/gull_wing',
  'landmarks/whorl', 'landmarks/sanctum_plinth', 'landmarks/sanctum_lift', 'landmarks/sanctum_callstone', 'landmarks/sanctum_ledge', 'interior/wreck_plans_tube',
]);
/** Only large pockets are background here (the lantern's open centre, not the specks in its nacre; the filter vat's frame, not a pale patch in its glass). */
const BIG_POCKETS_ONLY: Record<string, number> = { 'base/lantern': 400, 'interior/filter_vat': 4000, 'landmarks/nacre_vault': 600, 'interior/wreck_anchor_ring': 300, 'landmarks/fulmar_hatch_open': 300 };
/** Creature parts with tattered webbing or loops, where enclosed pure-white holes should also become clear. Other creatures keep theirs. */
const WEBBED = new Set(['creatures/angler_tail', 'creatures/angler_fin']);

/** Eggs with gaps between their stalks. Smaller white patches are highlights. */
const GAPS = new Set(['creatures/egg_puffcap', 'creatures/egg_snail']);

/** Backdrops that still have white paper between their leaves. */
const WHITE_LEFT = new Set(['sunlit-shallows/reef-mid']);

/** Clear those patches where they lie: the backdrop keeps its frame and its soft edges. */
function clearWhite(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  const low = (i: number): number => Math.min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
  const seen = new Uint8Array(w * h);
  const gone: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || px[start * 4 + 3] < 200 || low(start) < 236) continue;
    const patch = [start];
    seen[start] = 1;
    for (let k = 0; k < patch.length; k++) {
      const i = patch[k];
      for (const n of [i - 1, i + 1, i - w, i + w]) {
        if (n < 0 || n >= w * h || seen[n] || px[n * 4 + 3] < 200 || low(n) < 222) continue;
        seen[n] = 1;
        patch.push(n);
      }
    }
    // Smaller specks are light on the rock.
    if (patch.length >= 24) gone.push(...patch);
  }
  const out = new Uint8Array(w * h);
  for (const i of gone) out[i] = 1;
  // The leaves' edges were painted into the white: take the white back out of them.
  for (const i of gone) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const n = i + dy * w + dx;
        if (n < 0 || n >= w * h || out[n]) continue;
        out[n] = 2;
        const keep = Math.max(0, Math.min(1, (244 - low(n)) / 110));
        for (let c = 0; c < 3; c++) if (keep > 0.05) px[n * 4 + c] = Math.max(0, (px[n * 4 + c] - 255 * (1 - keep)) / keep);
        px[n * 4 + 3] *= keep;
      }
    }
  }
  for (const i of gone) px[i * 4 + 3] = 0;
  ctx.putImageData(data, 0, 0);
}

/** Room walls and floors tile, so they are resized and trimmed but not cut out. */
function tileStrip(img: HTMLImageElement, key: string, maxDim: number): HTMLCanvasElement {
  // The room walls are seen big, one copy per cell: they keep more detail than the props.
  const lim = key.startsWith('wall_') && key !== 'wall_bulkhead' ? 1024 : maxDim;
  const sc = Math.min(1, lim / Math.max(img.naturalWidth, img.naturalHeight));
  const tw = Math.max(1, Math.round(img.naturalWidth * sc));
  const th = Math.max(1, Math.round(img.naturalHeight * sc));
  const tmp = document.createElement('canvas');
  tmp.width = tw;
  tmp.height = th;
  const ctx = stillContext(tmp)!;
  ctx.drawImage(img, 0, 0, tw, th);
  let y0 = 0;
  let y1 = th - 1;
  if (key.startsWith('deck_')) {
    // Trim any pure-white top/bottom margins from horizontal deck strips so they tile cleanly.
    const px = ctx.getImageData(0, 0, tw, th).data;
    const rowIsWhite = (y: number): boolean => {
      let whiteCount = 0;
      for (let x = 0; x < tw; x++) {
        const o = (y * tw + x) * 4;
        if (px[o] >= 242 && px[o + 1] >= 242 && px[o + 2] >= 242) whiteCount++;
      }
      return whiteCount >= tw * 0.85;
    };
    while (y0 < y1 && rowIsWhite(y0)) y0++;
    while (y1 > y0 && rowIsWhite(y1)) y1--;
  }
  const ch = Math.max(1, y1 - y0 + 1);
  const out = document.createElement('canvas');
  out.width = tw;
  out.height = ch;
  stillContext(out)!.drawImage(tmp, 0, y0, tw, ch, 0, 0, tw, ch);
  return out;
}

const idOf = (path: string): string => path.replace('../art/', '').replace(/\.\w+$/, '');

export interface Cut { id: string; width: number; height: number; data: string }

async function encode(id: string, canvas: HTMLCanvasElement, quality: number): Promise<Cut> {
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error(id))), 'image/webp', quality));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { id, width: canvas.width, height: canvas.height, data: btoa(s) };
}

/** What to make, in order. Where two files share a name, `.webp` wins over `.jpg` over `.png`. */
export function list(): string[] {
  return [...new Set([...Object.keys(masters), ...Object.keys(backdrops)].map(idOf))].sort();
}

export async function make(id: string, quality: number): Promise<Cut> {
  const plate = backdrops[`../art/${id}.png`];
  if (plate) {
    const img = await loadImage(plate);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = stillContext(c)!;
    ctx.drawImage(img, 0, 0);
    if (WHITE_LEFT.has(id)) clearWhite(ctx, c.width, c.height);
    return encode(id, c, quality);
  }
  const url = ['webp', 'jpg', 'png'].map((e) => masters[`../art/${id}.${e}`]).find(Boolean)!;
  const [group, key] = id.split('/');
  const img = await loadImage(url);
  if (group === 'interior' && /^(wall|deck)_/.test(key)) return encode(id, tileStrip(img, key, MAX_DIM[group]), quality);
  const holes = group === 'creatures' ? (WEBBED.has(id) ? 6 : GAPS.has(id) ? 40 : false) : KEEP_PALE.has(id) ? false : (BIG_POCKETS_ONLY[id] ?? true);
  return encode(id, cutOutWhite(img, MAX_DIM[group], holes), quality);
}
