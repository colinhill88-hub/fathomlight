import type { Graphics } from 'pixi.js';
import { foeBox, type Foe } from '../game/foes';

/**
 * The catch net, drawn in code: folded in Kestrel's hand, open in the air on its line,
 * and lying over a machine. Tarred hemp with brass weights round the rim. Each cord is
 * drawn lit by the room (`g`) and once more faintly glowing (`e`), so it reads in a dark wreck.
 */

const CORD = 0xb59d6c;
const TAR = 0x2c2217;
const BRASS = 0xd9a640;

type Pt = [number, number];

function cord(g: Graphics, e: Graphics, pts: Pt[], width: number, alpha: number): void {
  const flat = pts.flat();
  g.poly(flat, false).stroke({ color: TAR, width: width + 1.6, alpha: alpha * 0.8, cap: 'round', join: 'round' });
  g.poly(flat, false).stroke({ color: CORD, width, alpha, cap: 'round', join: 'round' });
  e.poly(flat, false).stroke({ color: CORD, width: width * 0.8, alpha: alpha * 0.16, cap: 'round', join: 'round' });
}
function weight(g: Graphics, e: Graphics, x: number, y: number, r: number, alpha: number): void {
  g.circle(x, y, r).fill({ color: BRASS, alpha }).stroke({ color: TAR, width: 1, alpha });
  e.circle(x - r * 0.25, y - r * 0.3, r * 0.4).fill({ color: 0xffe9b0, alpha: alpha * 0.6 });
}

/** Folded over his hand, ready to throw. */
export function drawBundle(g: Graphics, e: Graphics, x: number, y: number, face: number): void {
  for (let i = 0; i < 3; i++) {
    const pts: Pt[] = [];
    for (let k = 0; k <= 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      pts.push([x + face * (2 + i * 2) + Math.cos(a) * (6 + i * 1.5), y + 5 + i * 2 + Math.sin(a) * (9 + i * 2)]);
    }
    cord(g, e, pts, 1.3, 1);
  }
  for (const u of [-6, 1, 8]) weight(g, e, x + u * face, y + 20 + Math.abs(u) * 0.3, 2.4, 1);
}

/** Open in the air, mouth first, its line running back to his hand. */
export function drawNet(g: Graphics, e: Graphics, at: { x: number; y: number }, dir: { x: number; y: number }, r: number, hand: { x: number; y: number }, alpha = 1): void {
  const d = Math.hypot(dir.x, dir.y) || 1;
  const ux = dir.x / d;
  const uy = dir.y / d;
  const tail: Pt = [at.x - ux * r * 1.25, at.y - uy * r * 1.25];
  const mx = (tail[0] + hand.x) / 2;
  const my = (tail[1] + hand.y) / 2 + 10;
  cord(g, e, [tail, [(tail[0] + mx) / 2, (tail[1] + my) / 2 + 3], [mx, my], [(hand.x + mx) / 2, (hand.y + my) / 2 + 3], [hand.x, hand.y]], 1.1, alpha);
  const N = 10;
  const rim: Pt[] = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const p = Math.cos(a) * r;
    const q = Math.sin(a) * r * 0.34;
    rim.push([at.x - uy * p + ux * q, at.y + ux * p + uy * q]);
  }
  // Bellied out, like a bag with the wind in it.
  const along = (i: number, k: number): Pt => {
    const w = Math.sin((k * Math.PI) / 2);
    const [x, y] = rim[i % N];
    const ax = tail[0] + (at.x - tail[0]) * k;
    const ay = tail[1] + (at.y - tail[1]) * k;
    return [ax + (x - at.x) * w, ay + (y - at.y) * w];
  };
  for (let i = 0; i < N; i++) cord(g, e, [0, 0.25, 0.5, 0.75, 1].map((k) => along(i, k)), 1, alpha);
  for (const k of [0.34, 0.67, 1]) cord(g, e, [...rim, rim[0]].map((_, i) => along(i, k)), k === 1 ? 1.7 : 1, alpha);
  for (const [x, y] of rim) weight(g, e, x, y, 2.5, alpha);
}

/** Lying over a machine. It struggles for a moment, then gives up. A big one tears it off. */
export function drawWrapped(f: Foe, g: Graphics, e: Graphics, time: number): void {
  if (f.netT < 0) return;
  const b = foeBox(f);
  const big = f.kind === 'keeper';
  const lands = Math.min(1, f.netT / 0.14);
  let half = (b[2] - b[0]) / 2 + (big ? 30 : 9);
  // The big ones are drawn taller than the room they take up.
  let top = b[1] - (big ? 44 : f.kind === 'drone' ? 4 : 1);
  let bottom = big ? b[3] - 34 : b[3];
  let alpha = 1;
  let fight = Math.max(0, 1 - f.netT / 1.3) * (big ? 5 : 3.2);
  if (big && f.dead) {
    // It folds down under this one, and sleeps.
    const k = Math.min(1, f.deadT / 1.05);
    half += k * 14;
    top += k * 16;
    bottom = b[3];
  } else if (big) {
    const off = Math.max(0, (f.netT - 0.55) / 0.55);
    if (off >= 1) return;
    half *= 1 + off * 0.9;
    top -= off * 40;
    alpha = 1 - off;
    fight = 6;
  } else if (Math.sin(time * 0.9 + f.homeX) > 0.93) fight += 1.4;
  if (alpha <= 0) return;
  top -= (bottom - top) * (1 - lands) * 0.5;
  // Draped: k 0 runs along the machine's back, lumpy, and k 1 along the floor in front of it, where the weights lie.
  const at = (u: number, k: number): Pt => {
    const jig = Math.sin(time * 27 + u * 4 + k * 3) * fight * (1 - k);
    const lump = Math.sin(u * 7 + f.homeX) * 2.2 + Math.sin(u * 13 + 1) * 1.2;
    const back = top + (bottom - top) * Math.pow(Math.abs(u), 3.2) + lump * (1 - Math.abs(u));
    const sag = Math.sin(u * 11 + k * 6) * 1.1 * k * (1 - k) * 4;
    return [f.x + u * half * (0.84 + 0.16 * k) * (0.75 + 0.25 * lands) + jig * 0.7, back + (bottom - back) * k + sag - Math.abs(jig) * 0.5];
  };
  const M = big ? 9 : 7;
  const us = Array.from({ length: M }, (_, i) => (i / (M - 1)) * 2 - 1);
  const w = big ? 1.5 : 1.05;
  // Diamond mesh: every cord runs slantwise from the back to the floor.
  const rows = big ? [0, 0.2, 0.4, 0.6, 0.8, 1] : [0, 0.34, 0.68, 1];
  for (let i = 0; i < M; i++)
    for (const way of [1, -1]) {
      const pts: Pt[] = [];
      rows.forEach((k, r) => {
        const j = i + (way * r) / 2;
        if (j >= 0 && j <= M - 1) pts.push(at((j / (M - 1)) * 2 - 1, k));
      });
      if (pts.length > 1) cord(g, e, pts, w, alpha);
    }
  cord(g, e, us.map((u) => at(u, 0)), w * 1.3, alpha);
  cord(g, e, us.map((u) => at(u, 1)), w * 1.6, alpha);
  for (const u of us) {
    const [x, y] = at(u, 1);
    weight(g, e, x, y - 1, big ? 3.6 : 2.4, alpha);
  }
}

/** Knocked over: three brass stars going round his head. */
export function drawStars(e: Graphics, x: number, y: number, time: number, alpha: number): void {
  for (let i = 0; i < 3; i++) {
    const a = time * 6 + (i / 3) * Math.PI * 2;
    const sx = x + Math.cos(a) * 21;
    const sy = y + Math.sin(a) * 6;
    const r = 3.4 + Math.sin(a) * 0.9;
    const pts: number[] = [];
    for (let k = 0; k < 8; k++) {
      const q = (k / 8) * Math.PI * 2 + time;
      const rr = k % 2 ? r * 0.42 : r;
      pts.push(sx + Math.cos(q) * rr, sy + Math.sin(q) * rr);
    }
    e.poly(pts).fill({ color: 0xffd98a, alpha });
  }
}
