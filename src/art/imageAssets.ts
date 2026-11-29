import { Assets, Texture } from 'pixi.js';

/** Load a bundled image and check the pixel grid expected by its consumers. */
export async function loadImageTexture(url: string, width: number, height: number): Promise<Texture> {
  const texture = await Assets.load<Texture>(url);
  const { pixelWidth, pixelHeight } = texture.source;
  if (pixelWidth !== width || pixelHeight !== height) {
    throw new Error(`Expected ${width} × ${height} at ${url}, received ${pixelWidth} × ${pixelHeight}`);
  }
  return texture;
}

/**
 * Softly feather the outer edges of a rectangular backdrop plate to transparent
 * using a cubic smoothstep alpha curve so adjacent biome plates blend together
 * without any faint vertical or horizontal seams.
 */
export function featherTextureEdges(texture: Texture, sideFrac = 0.18, vertFrac = 0.08): Texture {
  const res = texture.source.resource as CanvasImageSource | undefined;
  const w = texture.source.pixelWidth;
  const h = texture.source.pixelHeight;
  if (!res || !w || !h || typeof document === 'undefined') return texture;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return texture;

  ctx.drawImage(res, 0, 0, w, h);
  ctx.globalCompositeOperation = 'destination-in';

  // Horizontal smoothstep feather (left & right edges)
  if (sideFrac > 0) {
    const f = Math.min(0.45, sideFrac);
    const hg = ctx.createLinearGradient(0, 0, w, 0);
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = t * t * (3 - 2 * t);
      hg.addColorStop(f * t, `rgba(255,255,255,${a.toFixed(4)})`);
    }
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = 1 - t * t * (3 - 2 * t);
      hg.addColorStop(1 - f + f * t, `rgba(255,255,255,${a.toFixed(4)})`);
    }
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, w, h);
  }

  // Vertical smoothstep feather (top & bottom edges)
  if (vertFrac > 0) {
    const f = Math.min(0.35, vertFrac);
    const vg = ctx.createLinearGradient(0, 0, 0, h);
    const steps = 5;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = t * t * (3 - 2 * t);
      vg.addColorStop(f * t, `rgba(255,255,255,${a.toFixed(4)})`);
    }
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = 1 - t * t * (3 - 2 * t);
      vg.addColorStop(1 - f + f * t, `rgba(255,255,255,${a.toFixed(4)})`);
    }
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  }

  const out = Texture.from(canvas);
  out.source.style.addressMode = 'clamp-to-edge';
  out.source.style.scaleMode = 'linear';
  return out;
}

/** Validate the encoded PNG before Pixi decodes it and loses the original color type. */
export async function loadRgbaPngTexture(url: string, width: number, height: number, resolution: number): Promise<Texture> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not fetch ${url} (HTTP ${response.status})`);

  const png = await response.blob();
  const header = new DataView(await png.slice(0, 26).arrayBuffer());
  if (header.byteLength < 26
    || header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a
    || header.getUint32(8) !== 13 || header.getUint32(12) !== 0x49484452
    || header.getUint32(16) !== width || header.getUint32(20) !== height
    || header.getUint8(24) !== 8 || header.getUint8(25) !== 6) {
    throw new Error(`Expected a ${width} × ${height} 8-bit RGBA PNG at ${url}`);
  }

  const src = URL.createObjectURL(png);
  try {
    return await Assets.load<Texture>({ src, parser: 'texture', data: { resolution } });
  } finally {
    URL.revokeObjectURL(src);
  }
}
