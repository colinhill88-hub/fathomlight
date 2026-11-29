import { Graphics } from 'pixi.js';

/**
 * Biome 4's creature, the bellwing (Nov 29, 2026), drawn by code until Colin paints it: a bell of
 * clear crystal with a lit rim and a fringe of glassy threads. `w` is its width; it hangs from
 * its centre. `beat` (0..1) squeezes the bell as it swims.
 */
export function drawBellwing(g: Graphics, w: number, beat = 0, alpha = 1): Graphics {
  const r = w / 2;
  const sq = 1 - 0.12 * beat;
  // The fringe first, behind the bell.
  for (let k = -3; k <= 3; k++) {
    const x = (k / 3) * r * 0.8 * sq;
    g.moveTo(x, r * 0.15).quadraticCurveTo(x + r * 0.15 * Math.sin(k + beat * 3), r * 0.7, x - r * 0.05, r * 1.05).stroke({ color: 0xdaf2ff, width: Math.max(1, w / 50), alpha: 0.55 * alpha });
  }
  // The bell: a dome, faintly blue, with a bright rim and an inner glint.
  g.moveTo(-r * sq, r * 0.2)
    .bezierCurveTo(-r * sq, -r * 0.95, r * sq, -r * 0.95, r * sq, r * 0.2)
    .quadraticCurveTo(0, r * 0.38, -r * sq, r * 0.2)
    .fill({ color: 0xbfe6f6, alpha: 0.45 * alpha })
    .stroke({ color: 0xeefaff, width: Math.max(1.2, w / 34), alpha: 0.8 * alpha });
  g.ellipse(-r * 0.3 * sq, -r * 0.35, r * 0.18, r * 0.32).fill({ color: 0xffffff, alpha: 0.35 * alpha });
  g.ellipse(0, r * 0.22, r * 0.75 * sq, r * 0.1).fill({ color: 0x9ff3ff, alpha: 0.5 * alpha });
  return g;
}
