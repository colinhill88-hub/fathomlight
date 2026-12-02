import { FillGradient } from 'pixi.js';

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
