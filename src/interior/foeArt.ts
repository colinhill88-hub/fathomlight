import type { Graphics } from 'pixi.js';
import { BOSS, DRONE, KEEPER, SPEAKER, TICK, WARDEN } from '../game/combat';
import { windTime, type Foe, type Speaker } from '../game/foes';

/**
 * Phase 19: the hull keeper's machines, drawn in code each frame (original
 * designs, wreck colours: rust, charcoal, chrome, brass; their eyes and
 * telegraphs in red and hot gold, never the Choir's colours).
 *
 *  - lit: the body (lit by the lamps), emissive: eyes, torches and the
 *    keeper's core (they glow in the dark), glow: soft bloom behind those.
 *
 * Every attack's tell is drawn to be read at a glance: the tick crouches,
 * shakes and its eye flares; the drone's torch builds gold and its sighting
 * line goes solid and blinks when it locks; the keeper raises its hammer
 * arm (slam) or rears back venting steam (charge), and its core blazes
 * when the net will hold it.
 */

const RUST = 0x6e3e26;
const RUST_DARK = 0x46281a;
const PLATE = 0x4a4642;
const CHAR = 0x26292a;
const CHROME = 0x8e979c;
const BRASS = 0xa8822e;
const RED = 0xff3a22;
const HOT = 0xffc23a;

export function drawFoe(f: Foe, g: Graphics, e: Graphics, gl: Graphics, time: number): void {
  if (f.kind === 'tick' || f.kind === 'spider') drawTick(f, g, e, gl, time);
  else if (f.kind === 'drone') drawDrone(f, g, e, gl, time);
  else drawKeeper(f, g, e, gl, time);
}

/**
 * Emissive & telegraph-only overlay for painted foe sprites (eyes, drone
 * laser sight & torch charge, keeper vulnerable core & warning flares).
 */
export function drawFoeFx(f: Foe, e: Graphics, gl: Graphics, time: number, body3d = false): void {
  const s = f.face;
  if (f.won) {
    // A friend: one warm amber eye, and no warnings.
    const ex = f.x + (f.kind === 'spider' ? 18 : 15) * s;
    const ey = f.y - (f.kind === 'drone' ? 2 : f.kind === 'spider' ? 18 : 14);
    e.circle(ex, ey, 2.4).fill({ color: 0xffb347, alpha: 0.9 });
    gl.circle(ex, ey, 11).fill({ color: 0xffb347, alpha: 0.2 });
    return;
  }
  if (f.kind === 'tick' || f.kind === 'spider') {
    if (f.dead) return;
    const tell = f.state === 'tell' ? Math.min(1, f.t / TICK.tell) : 0;
    const flipped = f.state === 'flipped' || f.state === 'caught';
    const ex = f.x + (f.kind === 'spider' ? 18 : 15) * s;
    const ey = f.y - (flipped ? 8 : f.kind === 'spider' ? 18 : 14);
    const col = f.kind === 'spider' ? HOT : RED;
    const hot = flipped ? 0.25 : 0.65 + tell * 0.35 + (f.state === 'lunge' ? 0.35 : 0);
    e.circle(ex, ey, 2.4 + tell * 1.6).fill({ color: col, alpha: Math.min(1, hot) });
    if (f.kind === 'spider') e.circle(ex - 4 * s, ey - 3, 1.6 + tell).fill({ color: RED, alpha: Math.min(1, hot) });
    if (tell > 0 || f.state === 'lunge') gl.circle(ex, ey, 11 + tell * 14).fill({ color: col, alpha: 0.35 + 0.3 * tell });
    return;
  }
  if (f.kind === 'drone') {
    if (f.dead) return;
    const x = f.x;
    const y = f.y;
    const charge = f.state === 'aim' ? Math.min(1, f.t / (DRONE.track + DRONE.lock)) : 0;
    const locked = f.state === 'aim' && f.t >= DRONE.track;
    const cool = f.state === 'cool';
    if (f.state === 'aim') {
      const a = Math.atan2(f.aimY - y, f.aimX - x);
      const len = Math.hypot(f.aimX - x, f.aimY - y) + 40;
      const blink = locked ? (Math.sin(time * 40) > 0 ? 1 : 0.35) : 0.5;
      if (locked) e.moveTo(x, y + 10).lineTo(x + Math.cos(a) * len, y + 10 + Math.sin(a) * len).stroke({ color: RED, width: 1.8, alpha: 0.9 * blink });
      else
        for (let k = 0; k < len; k += 16) {
          const k2 = Math.min(len, k + 8);
          e.moveTo(x + Math.cos(a) * k, y + 10 + Math.sin(a) * k).lineTo(x + Math.cos(a) * k2, y + 10 + Math.sin(a) * k2).stroke({ color: RED, width: 1.2, alpha: 0.55 * blink });
        }
      e.circle(f.aimX, f.aimY, locked ? 5 : 3).stroke({ color: RED, width: 1.4, alpha: 0.85 * blink });
    }
    if (cool) {
      e.circle(x - 4 * s, y - 2, 6).fill({ color: HOT, alpha: 0.65 + 0.25 * Math.sin(time * 14) });
      gl.circle(x - 4 * s, y - 2, 16).fill({ color: 0xff8a2a, alpha: 0.42 });
    }
    if (charge > 0) {
      const tx = x + 16 * s;
      const ty = y + 16;
      e.circle(tx, ty, 2 + charge * 4).fill({ color: HOT, alpha: 0.6 + 0.4 * charge });
      gl.circle(tx, ty, 8 + charge * 20).fill({ color: 0xffa83a, alpha: 0.25 + 0.35 * charge });
    }
    const out = f.state === 'caught' || f.state === 'flipped';
    e.circle(x + 15 * s, y - 2, 3.2).fill({ color: RED, alpha: locked ? 1 : out ? 0.25 : 0.78 });
    if (out) return;
    gl.circle(x + 15 * s, y - 2, 9).fill({ color: RED, alpha: locked ? 0.55 : 0.24 });
    return;
  }
  // Hull Keeper emissive core + visor warning flare.
  if (f.dead) return;
  // The core shows once the shield is off, and blazes while the hammer is stuck.
  const open = f.shield === 'gone' && f.state === 'stuck';
  const warn = f.state === 'windSlam' || f.state === 'windCharge' || f.state === 'charge' || f.state === 'smash' || f.state === 'roar';
  const coreX = f.x + 2 * s;
  const coreY = f.y - 68;
  const pulse = 0.5 + 0.5 * Math.sin(time * (open ? 12 : 3));
  // Behind a shield the closed core doesn't show.
  if (open || f.shield === 'gone' || f.shield === 'none') e.circle(coreX, coreY, open ? 13 : 7).fill({ color: open ? HOT : 0xff7a22, alpha: open ? 0.85 + 0.15 * pulse : 0.4 });
  // The roar: hot rings off the whole body.
  if (f.state === 'roar') {
    for (let i = 0; i < 3; i++) {
      const k = (f.t * 1.6 + i / 3) % 1;
      e.ellipse(f.x, f.y - 66, 50 + k * 130, 56 + k * 90).stroke({ color: HOT, width: 3, alpha: 0.8 * (1 - k) });
    }
  }
  // Listening beside a speaker: rings run in to its horns.
  if (f.rapt)
    for (let i = 0; i < 3; i++) {
      const k = 1 - ((time * 1.1 + i / 3) % 1);
      e.ellipse(f.x, f.y - 128, 18 + k * 46, 10 + k * 26).stroke({ color: HOT, width: 2.2, alpha: 0.75 * (1 - k) });
    }
  if (open) {
    gl.circle(coreX, coreY, 40 + pulse * 12).fill({ color: 0xff9a2a, alpha: 0.5 });
    e.circle(coreX, coreY, 18 + pulse * 3).stroke({ color: HOT, width: 2.2, alpha: 0.78 });
  }
  // The 3D body has its own lit eyes, higher up: only the warning glow is added to those.
  const eyeX = body3d ? f.x + 3 - 3 * s : f.x + 6 * s;
  const eyeY = f.y - (body3d ? 141 : 102);
  if (!body3d) e.rect(eyeX - 7, eyeY - 2, 14, 3.6).fill({ color: RED, alpha: warn ? 1 : 0.75 });
  if (warn) gl.ellipse(eyeX, eyeY, 26, 12).fill({ color: RED, alpha: 0.45 + 0.3 * Math.sin(time * 30) });
  if (f.flash > 0) e.circle(coreX, coreY, 22).fill({ color: 0xffffff, alpha: f.flash * 0.65 });
}

/** A rust tick: a domed shell of riveted hull plate on six scrap-rod legs, one red sensor eye. */
function drawTick(f: Foe, g: Graphics, e: Graphics, gl: Graphics, time: number): void {
  if (f.dead) return;
  const s = f.face;
  const tell = f.state === 'tell' ? Math.min(1, f.t / TICK.tell) : 0;
  const flipped = f.state === 'flipped';
  const jitter = tell > 0 ? Math.sin(time * 70) * 1.6 * tell : 0;
  const x = f.x + jitter;
  const lift = flipped ? 0 : f.state === 'lunge' ? 4 : 8 - tell * 5;
  const by = f.y - lift;
  const X = (dx: number) => x + dx * s;
  const legPh = time * (Math.abs(f.vx) > 20 ? 18 : 3);
  if (!flipped) {
    // Legs: three a side, scuttling.
    for (let i = 0; i < 3; i++) {
      const hx = -8 + i * 8;
      const sw = Math.sin(legPh + i * 2.1) * 5;
      const kx = hx + 4 + sw;
      g.moveTo(X(hx), by - 6).lineTo(X(kx), by - 12 + tell * 4).lineTo(X(kx + 5 - tell * 3), f.y).stroke({ color: 0x2a2624, width: 2.2, cap: 'round' });
    }
  }
  // The shell: domed (upside down when flipped).
  const dir = flipped ? 1 : -1;
  const lean = f.state === 'lunge' ? -0.25 : tell * 0.18;
  const top = by - 6 + dir * 18;
  g.moveTo(X(-TICK.halfW), by - 6).quadraticCurveTo(X(-6 + lean * 20), top + (flipped ? 0 : lean * 10), X(TICK.halfW - 2), by - 8).lineTo(X(TICK.halfW - 4), by - 3).lineTo(X(-TICK.halfW + 2), by - 3).closePath()
    .fill({ color: RUST });
  g.moveTo(X(-TICK.halfW + 3), by - 8).quadraticCurveTo(X(-6), top + 4 * -dir, X(TICK.halfW - 6), by - 10).stroke({ color: 0x9a6a48, width: 1.5, alpha: 0.7 });
  // Plate seams and rivets.
  g.moveTo(X(-2), by - 6).lineTo(X(-4), top + 3 * -dir).stroke({ color: RUST_DARK, width: 1.2 });
  for (const rx of [-10, -2, 6]) g.circle(X(rx), by - 7 + dir * 5, 1).fill({ color: 0xc8a888 });
  // Bolt mandibles at the front.
  g.moveTo(X(TICK.halfW - 4), by - 5).lineTo(X(TICK.halfW + 4 + tell * 2), by - 2 - Math.sin(time * 9) * 1.2).stroke({ color: CHROME, width: 2 });
  if (flipped) {
    // On its back, legs kicking at the air.
    for (let i = 0; i < 3; i++) {
      const hx = -8 + i * 8;
      const sw = Math.sin(time * 22 + i * 1.7) * 5;
      g.moveTo(X(hx), by - 6).lineTo(X(hx + sw), by - 20).lineTo(X(hx + sw * 1.5 + 3), by - 26).stroke({ color: 0x2a2624, width: 2, cap: 'round' });
    }
  }
  // The eye: a dull red, flaring through the tell.
  const ex = X(TICK.halfW - 7);
  const ey = by - 9 + (flipped ? 2 : 0);
  const hot = flipped ? 0.25 : 0.55 + tell * 0.45 + (f.state === 'lunge' ? 0.45 : 0);
  e.circle(ex, ey, 2.4 + tell * 1.6).fill({ color: RED, alpha: Math.min(1, hot) });
  if (tell > 0 || f.state === 'lunge') gl.circle(ex, ey, 10 + tell * 14).fill({ color: RED, alpha: 0.35 + 0.3 * tell });
  if (f.flash > 0) g.moveTo(X(-TICK.halfW), by - 6).quadraticCurveTo(X(-6), top, X(TICK.halfW - 2), by - 8).closePath().fill({ color: 0xffe0b0, alpha: f.flash * 0.7 });
}

/** A weld drone: a round armoured hull under two rotor pods, a torch beneath, vents that open to cool. */
function drawDrone(f: Foe, g: Graphics, e: Graphics, gl: Graphics, time: number): void {
  if (f.dead) return;
  const s = f.face;
  const reel = f.state === 'reel';
  const x = f.x + (reel ? Math.sin(time * 40) * 2 : 0);
  const y = f.y;
  const X = (dx: number) => x + dx * s;
  const charge = f.state === 'aim' ? Math.min(1, f.t / (DRONE.track + DRONE.lock)) : 0;
  const locked = f.state === 'aim' && f.t >= DRONE.track;
  const cool = f.state === 'cool';
  // The sighting line (in the emissive layer, so it reads in the dark).
  if (f.state === 'aim') {
    const a = Math.atan2(f.aimY - y, f.aimX - x);
    const len = Math.hypot(f.aimX - x, f.aimY - y) + 40;
    const blink = locked ? (Math.sin(time * 40) > 0 ? 1 : 0.35) : 0.5;
    if (locked) e.moveTo(x, y + 10).lineTo(x + Math.cos(a) * len, y + 10 + Math.sin(a) * len).stroke({ color: RED, width: 1.8, alpha: 0.9 * blink });
    else
      for (let k = 0; k < len; k += 16) {
        const k2 = Math.min(len, k + 8);
        e.moveTo(x + Math.cos(a) * k, y + 10 + Math.sin(a) * k).lineTo(x + Math.cos(a) * k2, y + 10 + Math.sin(a) * k2).stroke({ color: RED, width: 1.2, alpha: 0.55 * blink });
      }
    e.circle(f.aimX, f.aimY, locked ? 5 : 3).stroke({ color: RED, width: 1.4, alpha: 0.85 * blink });
  }
  // Rotor pods with spinning blades (a blur).
  for (const px of [-13, 13]) {
    g.rect(X(px) - 2, y - 20, 4, 8).fill({ color: CHAR });
    const w = 14 * Math.abs(Math.cos(time * 30 + px));
    g.ellipse(X(px), y - 22, w + 3, 2).fill({ color: 0x8a8e90, alpha: 0.55 });
  }
  // The hull.
  g.circle(x, y, DRONE.halfW).fill({ color: PLATE });
  g.circle(x, y, DRONE.halfW).stroke({ color: CHAR, width: 2 });
  g.moveTo(X(-DRONE.halfW + 3), y - 4).quadraticCurveTo(x, y - DRONE.halfW - 2, X(DRONE.halfW - 3), y - 4).stroke({ color: CHROME, width: 2, alpha: 0.6 });
  g.ellipse(X(-4), y + 6, 12, 5).fill({ color: RUST, alpha: 0.6 });
  // Side vents: shut slats, or open and glowing while it cools (the opening).
  for (const k of [-1, 1]) {
    const vx = x + k * (DRONE.halfW - 4);
    if (cool) {
      g.rect(vx - 4, y - 8, 8, 16).fill({ color: 0x120c08 });
      e.rect(vx - 3, y - 6, 6, 12).fill({ color: HOT, alpha: 0.6 + 0.3 * Math.sin(time * 14) });
      gl.circle(vx, y, 14).fill({ color: 0xff8a2a, alpha: 0.4 });
    } else for (let i = 0; i < 3; i++) g.rect(vx - 4, y - 7 + i * 5, 8, 2.4).fill({ color: CHAR });
  }
  // The torch underneath, pointing where it aims (or down), and the eye.
  const ta = f.state === 'aim' ? Math.atan2(f.aimY - y, f.aimX - x) : Math.PI / 2;
  const tx = x + Math.cos(ta) * 22;
  const ty = y + Math.sin(ta) * 22;
  g.moveTo(x + Math.cos(ta) * 12, y + Math.sin(ta) * 12).lineTo(tx, ty).stroke({ color: CHROME, width: 5, cap: 'round' });
  g.circle(tx, ty, 3).fill({ color: BRASS });
  if (charge > 0) {
    e.circle(tx, ty, 2 + charge * 4).fill({ color: HOT, alpha: 0.6 + 0.4 * charge });
    gl.circle(tx, ty, 8 + charge * 20).fill({ color: 0xffa83a, alpha: 0.25 + 0.35 * charge });
  }
  e.circle(X(9), y - 3, 3).fill({ color: RED, alpha: locked ? 1 : 0.75 });
  gl.circle(X(9), y - 3, 8).fill({ color: RED, alpha: locked ? 0.5 : 0.2 });
  if (cool) for (let i = 0; i < 3; i++) g.circle(x + Math.sin(time * 3 + i) * 10, y - 26 - ((time * 40 + i * 12) % 30), 4 + i).fill({ color: 0xc8c8c0, alpha: 0.18 });
  if (f.flash > 0) g.circle(x, y, DRONE.halfW).fill({ color: 0xffe0b0, alpha: f.flash * 0.7 });
  if (f.ping > 0) g.circle(x, y, DRONE.halfW + 2).stroke({ color: 0xffffff, width: 1.5, alpha: f.ping * 0.6 });
}

/**
 * The hull keeper: a hunched loader of rusted plate on two piston legs, a
 * curved scoop-shield on its front arm, a hammer arm behind, a slit of red
 * eye, and a furnace core in its chest that only shows when the shield drops.
 */
function drawKeeper(f: Foe, g: Graphics, e: Graphics, gl: Graphics, time: number): void {
  const s = f.face;
  const dead = f.dead;
  const windS = f.state === 'windSlam' ? Math.min(1, f.t / windTime(f, KEEPER.windSlam)) : f.state === 'smash' ? Math.min(1, f.t / WARDEN.smashAfter) : 0;
  const windC = f.state === 'windCharge' ? Math.min(1, f.t / windTime(f, KEEPER.windCharge)) : 0;
  const open = f.state === 'stuck' || f.state === 'stagger';
  const charging = f.state === 'charge';
  const slam = f.state === 'slam';
  const sink = dead ? Math.min(1, f.deadT * 1.5) * 26 : 0;
  const shake = (windC > 0 ? Math.sin(time * 60) * 1.4 * windC : 0) + (f.state === 'stagger' ? Math.sin(time * 30) * 2 : 0);
  const x = f.x + shake;
  const y = f.y;
  const X = (dx: number) => x + dx * s;
  const lean = (charging ? 0.2 : 0) - windC * 0.22 + (open ? 0.12 : 0) + (dead ? 0.3 : 0);
  const hip = y - 34 + sink * 0.4;
  const walkPh = Math.abs(f.vx) > 5 ? time * 8 : 0;
  // Legs: thick pistons and broad feet.
  for (const k of [-1, 1]) {
    const lx = k * 18;
    const step = Math.sin(walkPh + (k > 0 ? 0 : Math.PI)) * 6;
    g.roundRect(X(lx + step) - 8, hip, 16, y - hip - 8, 4).fill({ color: CHAR });
    g.rect(X(lx + step) - 3, hip + 4, 6, y - hip - 14).fill({ color: CHROME, alpha: 0.7 });
    g.roundRect(X(lx + step) - 14, y - 10, 28, 10, 3).fill({ color: PLATE });
  }
  // The body: a heavy hunched box, leaning.
  const bodyTop = hip - 78 + sink;
  const tilt = (dx: number, dy: number) => [X(dx + (hip - dy) * -lean * 0.5), dy] as const;
  const p1 = tilt(-36, hip);
  const p2 = tilt(30, hip);
  const p3 = tilt(36, bodyTop + 14);
  const p4 = tilt(14, bodyTop);
  const p5 = tilt(-30, bodyTop + 6);
  g.poly([p1[0], p1[1], p2[0], p2[1], p3[0], p3[1], p4[0], p4[1], p5[0], p5[1]]).fill({ color: dead ? 0x2e2a28 : RUST });
  g.poly([p1[0], p1[1], p2[0], p2[1], p3[0], p3[1], p4[0], p4[1], p5[0], p5[1]]).stroke({ color: RUST_DARK, width: 3 });
  // Riveted plate lines.
  for (let k = 0; k < 3; k++) {
    const a = tilt(-30, hip - 18 - k * 20);
    const b = tilt(30, hip - 18 - k * 20);
    g.moveTo(a[0], a[1]).lineTo(b[0], b[1]).stroke({ color: RUST_DARK, width: 1.5, alpha: 0.8 });
    for (let r = -24; r <= 24; r += 12) {
      const c = tilt(r, hip - 18 - k * 20);
      g.circle(c[0], c[1] - 3, 1.2).fill({ color: 0xc8a888, alpha: 0.7 });
    }
  }
  // The core in the chest (a furnace grille): dull behind the shield, blazing when open.
  const core = tilt(8, hip - 44);
  g.circle(core[0], core[1], 13).fill({ color: 0x1a1210 });
  if (!dead) {
    const pulse = 0.5 + 0.5 * Math.sin(time * (open ? 12 : 3));
    e.circle(core[0], core[1], open ? 11 : 6).fill({ color: open ? HOT : 0xa83a1a, alpha: open ? 0.8 + 0.2 * pulse : 0.35 });
    if (open) {
      gl.circle(core[0], core[1], 34 + pulse * 10).fill({ color: 0xff9a2a, alpha: 0.45 });
      e.circle(core[0], core[1], 16 + pulse * 3).stroke({ color: HOT, width: 2, alpha: 0.7 });
    }
  }
  for (let k = -1; k <= 1; k++) g.moveTo(core[0] - 9, core[1] + k * 5).lineTo(core[0] + 9, core[1] + k * 5).stroke({ color: 0x2a2624, width: 1.6 });
  // The hammer arm behind: raised through the slam's wind-up, down after.
  const sh = tilt(-18, bodyTop + 20);
  const armA = slam ? 1.2 : dead ? 1.4 : -0.3 - windS * 2.1 + (open ? 0.9 : 0);
  const elx = sh[0] + Math.cos(armA - Math.PI / 2) * 34 * s;
  const ely = sh[1] - Math.sin(-(armA - Math.PI / 2)) * 34;
  g.moveTo(sh[0], sh[1]).lineTo(elx, ely).stroke({ color: CHAR, width: 10, cap: 'round' });
  g.roundRect(elx - 13, ely - 11, 26, 22, 4).fill({ color: PLATE });
  g.roundRect(elx - 13, ely - 11, 26, 6, 3).fill({ color: BRASS, alpha: 0.6 });
  // (The shield is drawn over every version of the body by drawBossGear.)
  // The eye slit and its warning lamp.
  const eye = tilt(20, bodyTop + 14);
  if (!dead) {
    const warn = windS > 0 || windC > 0 || charging;
    e.rect(eye[0] - 9, eye[1] - 2, 18, 4).fill({ color: RED, alpha: warn ? 1 : 0.7 });
    if (warn) gl.ellipse(eye[0], eye[1], 26, 12).fill({ color: RED, alpha: 0.4 + 0.3 * Math.sin(time * 30) });
    const lamp = tilt(-6, bodyTop + 2);
    const on = warn ? Math.sin(time * (windS > 0 ? 24 : 16)) > 0 : false;
    g.circle(lamp[0], lamp[1] - 4, 4).fill({ color: 0x3a3c3b });
    e.circle(lamp[0], lamp[1] - 4, 3).fill({ color: on ? RED : 0x5a1a10, alpha: on ? 1 : 0.6 });
    if (on) gl.circle(lamp[0], lamp[1] - 4, 18).fill({ color: RED, alpha: 0.4 });
  }
  // Steam from the back while it rears to charge, and while charging.
  if (windC > 0 || charging) {
    const bx = X(-34);
    for (let i = 0; i < 6; i++) {
      const k = ((time * 3 + i / 6) % 1);
      g.circle(bx - s * k * 40, hip - 40 - k * 30, 6 + k * 12).fill({ color: 0xd8d8d0, alpha: 0.28 * (1 - k) });
    }
  }
  if (dead) for (let i = 0; i < 4; i++) {
    const k = ((time * 0.5 + i / 4) % 1);
    g.circle(x + Math.sin(i * 2 + time) * 10, bodyTop - k * 80, 8 + k * 14).fill({ color: 0x2a2826, alpha: 0.35 * (1 - k) });
  }
  if (f.flash > 0) e.circle(core[0], core[1], 20).fill({ color: 0xffffff, alpha: f.flash * 0.6 });
  if (f.ping > 0) g.circle(core[0], core[1], 24).stroke({ color: 0xffffff, width: 3, alpha: f.ping * 0.7 });
}

/** The shield's outline, hanging from its top edge: x is forward, y down. */
const PLATE_SHAPE: [number, number][] = [[-20, 0], [12, -3], [23, 17], [27, 40], [22, 63], [9, 80], [-14, 76], [-21, 58], [-23, 38], [-21, 16]];

/** Where the keeper's shield hangs from, and how far it swings out. */
export function shieldHang(f: Foe, time: number): { x: number; y: number; a: number } {
  const jammed = f.state === 'stuck' || f.state === 'stagger';
  const loose = f.shield === 'loose';
  return { x: f.x + (loose ? 14 : 2) * f.face, y: f.y - 106 + (jammed ? 4 : 0), a: loose ? 0.22 + Math.sin(time * 3.2) * 0.12 : jammed ? 0.16 : 0 };
}

/** Where the warden's two listening horns sit on its head: `k` is the side, `a` how far each leans out. */
export function hornHang(f: Foe): { x: number; y: number; k: number; a: number; keen: number }[] {
  const sweep = f.state === 'sweep' ? Math.sin(f.t * 2.6) : 0;
  const keen = f.heard < 0.4 ? 1 : 0;
  // The head sits a little to the right of the body's middle, whichever way it faces.
  const x = f.x + 12 - 5 * f.face;
  const slump = f.dead ? 0.7 * Math.min(1, f.deadT) : 0;
  return [-1, 1].map((k) => ({ x: x + k * 11, y: f.y - 138 + slump * 8, k, a: slump - keen * 0.3 + k * sweep * 0.35, keen }));
}

/** The keeper's heavy shield, hung at (px, py), facing `s`, swung `a` radians out from hanging straight. */
export function drawPlate(g: Graphics, px: number, py: number, s: number, a: number): void {
  const at = (x: number, y: number): [number, number] => [px + s * (x * Math.cos(a) + y * Math.sin(a)), py - x * Math.sin(a) + y * Math.cos(a)];
  const poly = PLATE_SHAPE.flatMap(([x, y]) => at(x, y));
  g.poly(poly).fill({ color: 0x5a5450 }).stroke({ color: 0x1d1a18, width: 3.5 });
  g.poly(poly).stroke({ color: CHROME, width: 1.4, alpha: 0.8 });
  // A hazard band and rivets.
  g.poly([...at(-22, 52), ...at(25, 52), ...at(23, 62), ...at(-20, 62)]).fill({ color: BRASS });
  for (let x = -16; x < 20; x += 11) g.poly([...at(x, 52), ...at(x + 5, 52), ...at(x + 1, 62), ...at(x - 4, 62)]).fill({ color: CHAR });
  for (const [x, y] of [[-15, 8], [8, 7], [19, 30], [-17, 32], [-13, 70], [6, 72]] as const) g.circle(...at(x, y), 2.2).fill({ color: 0xd8c8a8 });
}

/**
 * What tells a boss's state apart, drawn over whichever body it has (3D,
 * painted or drawn): the keeper's shield (up, or hanging by its hinge), its three
 * switches and the pips for those still on, or the warden's listening horns and how
 * little charge it has.
 */
export function drawBossGear(f: Foe, g: Graphics, e: Graphics, gl: Graphics, time: number, painted = false): void {
  if (f.dead) {
    if (f.boss) drawAsleep(f, e, gl, time);
    return;
  }
  const s = f.face;
  if (f.boss === 'warden') {
    // Two brass ear-horns that lift to a sound and swing while it searches.
    for (const { x, y, k, a, keen } of hornHang(f)) {
      const reach = painted ? 36 : 26;
      const tx = x + k * Math.sin(0.75 + a) * reach;
      const ty = y - Math.cos(0.75 + a) * reach;
      if (!painted) {
        g.moveTo(x, y).lineTo(tx, ty).stroke({ color: CHAR, width: 5, cap: 'round' });
        g.poly([tx - k * 4, ty + 9, tx + k * 15, ty - 4, tx - k * 3, ty - 12]).fill({ color: BRASS }).stroke({ color: 0x261d0e, width: 1.6 });
      }
      if (keen) {
        e.circle(tx, ty, 3).fill({ color: HOT, alpha: 0.95 });
        gl.circle(tx, ty, 12).fill({ color: 0xffa83a, alpha: 0.35 });
      }
    }
  } else if (f.shield !== 'gone') {
    const loose = f.shield === 'loose';
    const { x: px, y: py, a } = shieldHang(f, time);
    if (!painted) drawPlate(g, px, py, s, a);
    const at = (x: number, y: number): [number, number] => [px + s * (x * Math.cos(a) + y * Math.sin(a)), py - x * Math.sin(a) + y * Math.cos(a)];
    if (loose) {
      const crack: [number, number][] = [[-6, 0], [4, 16], [-8, 30], [6, 44], [-2, 58], [8, 78]];
      g.moveTo(...at(...crack[0]));
      for (const p of crack.slice(1)) g.lineTo(...at(...p));
      g.stroke({ color: 0x100c0a, width: 4 });
      e.moveTo(...at(...crack[0]));
      for (const p of crack.slice(1)) e.lineTo(...at(...p));
      e.stroke({ color: 0xff8a2a, width: 1.3, alpha: 0.85 });
    }
    if (loose) {
      // The one hinge still holding it: this is what the grapple takes.
      const pulse = 0.5 + 0.5 * Math.sin(time * 8);
      g.circle(px, py, 9).fill({ color: CHAR });
      e.circle(px, py, 5.5 + pulse * 1.5).fill({ color: HOT });
      e.circle(px, py, 11 + pulse * 4).stroke({ color: HOT, width: 2, alpha: 0.8 });
      gl.circle(px, py, 24 + pulse * 8).fill({ color: 0xff9a2a, alpha: 0.5 });
    }
    if (f.ping > 0) g.poly(PLATE_SHAPE.flatMap((p) => at(...p))).stroke({ color: 0xffffff, width: 3, alpha: f.ping * 0.8 });
  }
  if (f.boss === 'warden') {
    // A battery with one weak cell left, blinking: it wants its charger.
    const y = f.y - 200;
    e.roundRect(f.x - 21, y - 9, 38, 18, 3).fill({ color: 0x14100a, alpha: 0.85 }).stroke({ color: 0x8a6a2a, width: 2 });
    e.rect(f.x + 17, y - 4, 4, 8).fill({ color: 0x8a6a2a });
    if (Math.sin(time * 5) > -0.3) {
      e.rect(f.x - 17, y - 5, 8, 10).fill({ color: RED });
      gl.circle(f.x - 13, y, 14).fill({ color: RED, alpha: 0.35 });
    }
  } else drawSwitches(f, g, e, gl, time);
  // Pips: switches still on.
  const y = f.y - 174;
  for (let i = 0; i < (f.boss ? 0 : BOSS.rounds); i++) {
    const x = f.x + (i - (BOSS.rounds - 1) / 2) * 24;
    const d = [x, y - 11, x + 9, y, x, y + 11, x - 9, y];
    e.poly(d).fill({ color: 0x14100a, alpha: 0.85 }).stroke({ color: 0x8a6a2a, width: 2 });
    if (i < BOSS.rounds - f.round + 1) {
      e.poly([x, y - 7, x + 5.5, y, x, y + 7, x - 5.5, y]).fill({ color: HOT });
      gl.circle(x, y, 11).fill({ color: 0xffa83a, alpha: 0.3 });
    }
  }
  // Where it last heard him: a soft amber ring that fades as the sound does.
  if (f.boss === 'warden' && f.heard < 2 && (f.state === 'seek' || f.state === 'windSlam' || f.state === 'windCharge' || f.state === 'charge')) {
    const fade = 1 - f.heard / 2;
    const ripple = (time * 1.4) % 1;
    e.circle(f.hearX, f.hearY - 36, 20).stroke({ color: HOT, width: 2.4, alpha: 0.75 * fade });
    e.circle(f.hearX, f.hearY - 36, 20 + ripple * 22).stroke({ color: HOT, width: 1.6, alpha: 0.6 * fade * (1 - ripple) });
    gl.circle(f.hearX, f.hearY - 36, 30).fill({ color: 0xffa83a, alpha: 0.25 * fade });
  }
}

/** The keeper's knife switches: two on its back, and one on its chest that the shield covers. */
function drawSwitches(f: Foe, g: Graphics, e: Graphics, gl: Graphics, time: number): void {
  const s = f.face;
  const reach = f.state === 'stuck' || f.state === 'stagger';
  for (let i = 0; i < BOSS.rounds; i++) {
    const chest = i === BOSS.rounds - 1;
    if (chest && f.shield !== 'gone') continue;
    const x = f.x + (chest ? 30 : -34) * s;
    const y = f.y - (chest ? 66 : 62 + i * 30);
    const on = f.round <= i + 1;
    const now = on && f.round === i + 1 && reach;
    g.roundRect(x - 10, y - 12, 20, 24, 4).fill({ color: 0x2a2624 }).stroke({ color: BRASS, width: 2 });
    // The lever: up while it is on.
    const up = on ? -1 : 1;
    g.moveTo(x, y).lineTo(x - (chest ? -5 : 5) * s, y + up * 11).stroke({ color: CHROME, width: 4, cap: 'round' });
    const kx = x - (chest ? -5 : 5) * s;
    const ky = y + up * 11;
    if (!on) {
      g.circle(kx, ky, 4.5).fill({ color: 0x5a4a30 });
      continue;
    }
    const pulse = 0.5 + 0.5 * Math.sin(time * (now ? 10 : 3) + i);
    e.circle(kx, ky, 4.8).fill({ color: HOT, alpha: now ? 1 : 0.75 });
    gl.circle(kx, ky, now ? 26 + pulse * 10 : 10).fill({ color: 0xff9a2a, alpha: now ? 0.55 : 0.25 });
    if (now) e.circle(x, y, 19 + pulse * 6).stroke({ color: HOT, width: 2.6, alpha: 0.9 });
  }
}

/** The warden asleep on its charger: a soft green breath, and the cells over its head filling up. */
function drawAsleep(f: Foe, e: Graphics, gl: Graphics, time: number): void {
  const breath = 0.5 + 0.5 * Math.sin(time * 1.3);
  const k = Math.min(1, f.deadT / 1.2);
  gl.ellipse(f.x, f.y - 66, 54, 40).fill({ color: 0xc6f03a, alpha: k * (0.1 + 0.12 * breath) });
  const y = f.y - 196;
  e.roundRect(f.x - 21, y - 9, 38, 18, 3).fill({ color: 0x14100a, alpha: 0.85 * k }).stroke({ color: 0x8a6a2a, width: 2, alpha: k });
  e.rect(f.x + 17, y - 4, 4, 8).fill({ color: 0x8a6a2a, alpha: k });
  const cells = Math.min(3, 1 + Math.floor(f.deadT / 1.4));
  for (let i = 0; i < 3; i++) if (i < cells) e.rect(f.x - 17 + i * 11, y - 5, 8, 10).fill({ color: 0xc6f03a, alpha: k * (i === cells - 1 ? 0.55 + 0.45 * breath : 0.9) });
}

/** The warden's charging dock: a cradle on the deck under an arch of cable, its lamp calling until it is home. */
export function drawDock(x: number, y: number, home: boolean, g: Graphics, e: Graphics, gl: Graphics, time: number): void {
  // The arch.
  for (const k of [-1, 1]) {
    g.roundRect(x + k * 66 - 9, y - 168, 18, 168, 4).fill({ color: 0x33373a }).stroke({ color: 0x14100d, width: 2.5 });
    g.rect(x + k * 66 - 5, y - 160, 3, 150).fill({ color: CHROME, alpha: 0.45 });
    for (let i = 0; i < 4; i++) g.circle(x + k * 66 + 3, y - 146 + i * 38, 2).fill({ color: 0xc8a888, alpha: 0.7 });
    g.roundRect(x + k * 66 - 15, y - 14, 30, 14, 3).fill({ color: 0x25282a });
  }
  g.roundRect(x - 82, y - 184, 164, 22, 6).fill({ color: 0x3e4346 }).stroke({ color: 0x14100d, width: 2.5 });
  for (let i = -3; i <= 3; i++) g.poly([x + i * 22 - 8, y - 181, x + i * 22 + 2, y - 181, x + i * 22 - 4, y - 165, x + i * 22 - 14, y - 165]).fill({ color: 0xa8822e, alpha: 0.75 });
  // A coil of charging cable on each side, reaching for its shoulders once it is home.
  for (const k of [-1, 1]) {
    const tipX = home ? x + k * 24 : x + k * 44;
    const tipY = home ? y - 96 : y - 112 + Math.sin(time * 1.1 + k) * 3;
    g.moveTo(x + k * 40, y - 164).bezierCurveTo(x + k * 58, y - 140, x + k * 30, y - 128, tipX, tipY).stroke({ color: 0x17120e, width: 7, cap: 'round' });
    g.moveTo(x + k * 40, y - 164).bezierCurveTo(x + k * 58, y - 140, x + k * 30, y - 128, tipX, tipY).stroke({ color: 0x7a5a30, width: 3, cap: 'round' });
    g.roundRect(tipX - 5, tipY - 4, 10, 12, 3).fill({ color: BRASS });
  }
  // The cradle, with brass contacts.
  g.poly([x - 74, y, x - 58, y - 9, x + 58, y - 9, x + 74, y]).fill({ color: 0x3a3e40 }).stroke({ color: 0x14100d, width: 2 });
  for (const k of [-1, 1]) g.roundRect(x + k * 30 - 14, y - 13, 28, 5, 2).fill({ color: BRASS });
  const lit = home ? 0xc6f03a : 0xffa83a;
  const beat = home ? 0.75 + 0.2 * Math.sin(time * 1.3) : Math.max(0, Math.sin(time * 2.6)) ** 2;
  e.circle(x, y - 173, 7).fill({ color: lit, alpha: 0.35 + 0.65 * beat });
  gl.circle(x, y - 173, 40).fill({ color: lit, alpha: 0.12 + 0.35 * beat });
  gl.ellipse(x, y - 12, 74, 16).fill({ color: lit, alpha: 0.08 + 0.2 * beat });
  if (!home) for (let i = 0; i < 2; i++) {
    const r = ((time * 0.5 + i / 2) % 1);
    e.circle(x, y - 173, 12 + r * 30).stroke({ color: lit, width: 1.6, alpha: 0.4 * (1 - r) });
  }
}

/** A chunky rusted speaker cabinet: cone, tweeter and an amber lamp on top. */
export function drawSpeaker(c: Speaker, g: Graphics, e: Graphics, gl: Graphics, time: number, painted = false): void {
  const { x, y } = c;
  const blare = c.state === 'blare';
  const spent = c.state === 'spent';
  const jolt = blare ? Math.sin(time * 50) * 1.3 : 0;
  const w = SPEAKER.halfW;
  const h = SPEAKER.height;
  const cy = y - (painted ? 52 : 32);
  if (!painted) {
    g.rect(x - w + 4, y - 6, 8, 6).rect(x + w - 12, y - 6, 8, 6).fill({ color: CHAR });
    g.roundRect(x - w + jolt, y - h, w * 2, h - 5, 5).fill({ color: spent ? 0x3a2a22 : RUST }).stroke({ color: 0x15100d, width: 3 });
    g.roundRect(x - w + 4 + jolt, y - h + 4, w * 2 - 8, h - 13, 3).stroke({ color: CHROME, width: 2, alpha: 0.75 });
    for (const dx of [-w + 6, w - 6]) for (const dy of [-h + 7, -12]) g.circle(x + dx + jolt, y + dy, 2).fill({ color: 0xc8a888 });
    // Tweeter and the big cone.
    g.circle(x + jolt, y - h + 19, 8).fill({ color: CHAR }).stroke({ color: CHROME, width: 1.6 });
    const beat = blare ? 1 + Math.sin(time * 22) * 0.12 : 1;
    g.circle(x + jolt, cy, 17).fill({ color: 0x141211 }).stroke({ color: CHROME, width: 2.6 });
    g.circle(x + jolt, cy, 11 * beat).stroke({ color: 0x4a4642, width: 2 });
    g.circle(x + jolt, cy, 5.5 * beat).fill({ color: spent ? 0x2a2624 : 0x7a706a });
  }
  if (spent) g.moveTo(x - 12, cy - 9).lineTo(x + 2, cy + 1).lineTo(x - 3, cy + 6).lineTo(x + 12, cy + 12).stroke({ color: 0x050403, width: 3 });
  // The lamp.
  if (!painted) g.rect(x - 7 + jolt, y - h - 4, 14, 5).fill({ color: CHAR });
  const on = blare ? (Math.sin(time * 14) > -0.3 ? 1 : 0.45) : spent ? 0 : 0.6;
  if (!painted) g.roundRect(x - 5 + jolt, y - h - 12, 10, 9, 4).fill({ color: 0x4a3010 });
  if (on > 0) {
    // (The painted lamp only needs light inside its glass.)
    if (painted) e.ellipse(x + jolt, y - h - 7, 2.6, 4).fill({ color: HOT, alpha: on });
    else e.roundRect(x - 5 + jolt, y - h - 12, 10, 9, 4).fill({ color: HOT, alpha: on });
    gl.circle(x, y - h - 8, blare ? 30 : 12).fill({ color: 0xffa83a, alpha: blare ? 0.5 * on : 0.3 });
  }
  if (blare) {
    for (let i = 0; i < 3; i++) {
      const k = (time * 1.5 + i / 3) % 1;
      const r = 26 + k * 54;
      for (const side of [0, Math.PI]) {
        e.moveTo(x + Math.cos(side - 0.7) * r, cy + Math.sin(side - 0.7) * r).arc(x, cy, r, side - 0.7, side + 0.7).stroke({ color: HOT, width: 3, alpha: 0.85 * (1 - k) });
      }
    }
  }
  if (spent) {
    for (let i = 0; i < 3; i++) {
      const k = (time * 0.6 + i / 3) % 1;
      g.circle(x + Math.sin(i * 2 + time) * 5, y - h - 6 - k * 34, 4 + k * 7).fill({ color: 0x8a8884, alpha: 0.3 * (1 - k) });
    }
    // Filling back up: when the lamp comes on again it can be used.
    g.rect(x - w, y - h - 20, w * 2, 3).fill({ color: CHAR });
    e.rect(x - w, y - h - 20, w * 2 * Math.min(1, c.t / SPEAKER.recover), 3).fill({ color: BRASS, alpha: 0.8 });
  }
}
