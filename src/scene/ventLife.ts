import { Graphics } from 'pixi.js';

/**
 * The warm tank's creatures (Nov 29, 2026), drawn by code until Colin paints them. A vent snail:
 * a fist-sized spiral shell crusted orange, with a soft grey foot. `w` is its width.
 */
export function drawSnail(g: Graphics, w: number, alpha = 1): Graphics {
  const r = w / 2;
  g.ellipse(0, r * 0.55, r * 1.1, r * 0.3).fill({ color: 0x8a8f8c, alpha });
  g.circle(-r * 0.1, 0, r * 0.8).fill({ color: 0xc8682e, alpha }).stroke({ color: 0x3a1c0c, width: Math.max(1, w / 18), alpha });
  // The spiral, and a hot glint where the pearl grows.
  g.circle(-r * 0.1, 0, r * 0.5).stroke({ color: 0x7a3a14, width: Math.max(1, w / 20), alpha });
  g.circle(-r * 0.1, 0, r * 0.22).stroke({ color: 0x7a3a14, width: Math.max(1, w / 22), alpha });
  g.circle(-r * 0.05, -r * 0.05, r * 0.1).fill({ color: 0xffd8a0, alpha });
  for (const k of [-1, 1]) g.moveTo(r * 0.8, r * 0.35).lineTo(r * 1.15, r * 0.1 * k - r * 0.15).stroke({ color: 0x8a8f8c, width: Math.max(1, w / 24), alpha });
  return g;
}

/**
 * A hearth eel: a long deep-red ribbon with an ember line down its back, its body waving by `t`.
 * `len` is its length; it faces right.
 */
export function drawEel(g: Graphics, len: number, t: number, alpha = 1): Graphics {
  const n = 12;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    pts.push([len * (u - 0.5), Math.sin(u * 6 + t * 4) * len * 0.07 * u]);
  }
  for (let i = 0; i < n; i++) {
    const w = len * 0.09 * (1 - Math.abs(i / n - 0.65));
    g.moveTo(pts[i][0], pts[i][1]).lineTo(pts[i + 1][0], pts[i + 1][1]).stroke({ color: 0x8a1e14, width: Math.max(1.5, w), alpha, cap: 'round' });
  }
  for (let i = 1; i < n; i++) g.circle(pts[i][0], pts[i][1] - len * 0.02, Math.max(0.8, len * 0.012)).fill({ color: 0xffa040, alpha });
  const [hx, hy] = pts[n];
  g.circle(hx, hy, len * 0.05).fill({ color: 0xa82a1c, alpha });
  g.circle(hx + len * 0.02, hy - len * 0.015, Math.max(0.8, len * 0.012)).fill({ color: 0xffe0a0, alpha });
  return g;
}
