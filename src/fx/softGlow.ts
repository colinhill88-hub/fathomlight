import { stillContext } from '../art/stillCanvas';
import { Container, FillGradient, Rectangle, Sprite, Texture, type TextureSource } from 'pixi.js';

const cache = new Map<string, FillGradient>();

/**
 * Smooth radial glow fill that fades cleanly to 0 at its outer edge so
 * creature halos and radiant auras blend softly into the water instead of
 * showing hard geometric discs or ovals.
 */
export function softGlowFill(color: number, alpha = 0.5): FillGradient {
  const a = Math.round(alpha * 100) / 100;
  const key = `${color.toString(16)}_${a}`;
  let g = cache.get(key);
  if (g) return g;
  const r = (color >> 16) & 255;
  const gr = (color >> 8) & 255;
  const b = color & 255;
  const rgba = (k: number) => `rgba(${r},${gr},${b},${(a * k).toFixed(3)})`;
  g = new FillGradient({
    type: 'radial',
    center: { x: 0.5, y: 0.5 },
    innerRadius: 0,
    outerCenter: { x: 0.5, y: 0.5 },
    outerRadius: 0.5,
    colorStops: [
      { offset: 0, color: rgba(1) },
      { offset: 0.36, color: rgba(0.62) },
      { offset: 0.72, color: rgba(0.18) },
      { offset: 1, color: `rgba(${r},${gr},${b},0)` },
    ],
  });
  cache.set(key, g);
  return g;
}

interface SharedGlowAtlas {
  source: TextureSource;
  halo: Texture;
  dot: Texture;
  streak: Texture;
}

let glowAtlas: SharedGlowAtlas | null | undefined;

/**
 * Shared sprite sheet for creature soft halos and emissive dots/streaks.
 * Every halo, aura, and puffcap dot shares this single TextureSource so Pixi
 * batches them into one draw call instead of allocating per-colour FillGradients.
 */
function getSharedGlowAtlas(): SharedGlowAtlas | null {
  if (glowAtlas !== undefined) return glowAtlas;
  glowAtlas = null;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 128;
  const ctx = stillContext(c);
  if (!ctx) return null;

  // 0..128 x 0..128: smooth white radial halo matching softGlowFill stops
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.36, 'rgba(255,255,255,0.62)');
  grad.addColorStop(0.72, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // 136..168 x 8..40: crisp anti-aliased white emissive dot (32x32, r=12)
  ctx.beginPath();
  ctx.arc(152, 24, 12, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // 136..168 x 48..96: crisp anti-aliased white emissive streak (32x48, vertical capsule)
  ctx.beginPath();
  ctx.moveTo(152, 58);
  ctx.lineTo(152, 86);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.stroke();

  const source = Texture.from(c).source;
  glowAtlas = {
    source,
    halo: new Texture({ source, frame: new Rectangle(0, 0, 128, 128) }),
    dot: new Texture({ source, frame: new Rectangle(136, 8, 32, 32) }),
    streak: new Texture({ source, frame: new Rectangle(136, 48, 32, 48) }),
  };
  return glowAtlas;
}

/** Shared white radial halo Sprite tinted to `color` with base opacity `alpha`. */
export function softGlowSprite(color: number, alpha: number, rx: number, ry = rx, cx = 0, cy = 0): Sprite {
  const atlas = getSharedGlowAtlas();
  const sp = new Sprite(atlas ? atlas.halo : Texture.EMPTY);
  sp.anchor.set(0.5);
  sp.position.set(cx, cy);
  sp.width = rx * 2;
  sp.height = ry * 2;
  sp.tint = color;
  sp.alpha = alpha;
  return sp;
}

/** Container holding a shared radial halo Sprite so callers can freely modulate alpha/scale/position. */
export function addSoftGlowHalo(parent: Container, color: number, alpha: number, rx: number, ry = rx, cx = 0, cy = 0): Sprite {
  const sp = softGlowSprite(color, alpha, rx, ry, cx, cy);
  parent.addChild(sp);
  return sp;
}

/** Shared crisp emissive dot Sprite (radius in local units) on the same TextureSource as halos. */
export function emissiveDotSprite(color: number, x: number, y: number, radius: number, alpha = 1): Sprite {
  const atlas = getSharedGlowAtlas();
  const sp = new Sprite(atlas ? atlas.dot : Texture.EMPTY);
  sp.anchor.set(0.5);
  sp.position.set(x, y);
  // Circle radius is 12 px inside a 32x32 frame -> full frame size = radius * (32 / 12)
  const sz = radius * (32 / 12);
  sp.width = sz;
  sp.height = sz;
  sp.tint = color;
  sp.alpha = alpha;
  return sp;
}

/** Shared crisp emissive streak Sprite connecting (x0, y0) to (x1, y1) with stroke width `width`. */
export function emissiveStreakSprite(color: number, x0: number, y0: number, x1: number, y1: number, width: number, alpha = 1): Sprite {
  const atlas = getSharedGlowAtlas();
  const sp = new Sprite(atlas ? atlas.streak : Texture.EMPTY);
  sp.anchor.set(0.5);
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  sp.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5);
  sp.rotation = Math.atan2(dy, dx) - Math.PI * 0.5;
  // Capsule stroke width is 10 px inside 32 px wide frame; length is 28+10=38 px inside 48 px tall frame
  sp.width = width * (32 / 10);
  sp.height = (len + width) * (48 / 38);
  sp.tint = color;
  sp.alpha = alpha;
  return sp;
}

