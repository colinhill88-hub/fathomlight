// Turn an approved one-story room painting into its runtime WebP (src/art/rooms/<name>.webp).
// Usage: node scripts/prep-painted-room.mjs <name> <master.png> [review.png]     (Node 22 and Chrome)
//
// To add a room: trace its spec below in master pixels, run this, and copy the printed block into
// PAINTED_ROOMS in src/interior/paintedRoom.ts. The painting is cut along `outline` (so its painted
// sea goes), the `windows` are punched clear for the live ocean, and it is resampled so that the
// hull (hull[0]..hull[1]) is exactly the room's width, with the `walk` row on the room's floor.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOMS = {
  lab: {
    cells: 1,
    hull: [63, 1258],
    walk: 790,
    /** Master px per room unit, up and down. Near the sideways scale (3.73), so circles stay round. */
    rise: 3.5,
    outline: [
      // The hull (traced a pixel or two inside its dark edge), then the two port collars on its sides.
      'M160 154 L1160 154 Q1190 155 1206 178 Q1220 200 1227 224 Q1248 252 1254 290 Q1257 305 1257 335'
      + ' L1256 795 Q1256 826 1235 848 Q1220 858 1185 858 L135 858 Q100 858 86 845 Q67 826 65 795'
      + ' L66 335 Q68 290 76 265 L96 220 Q104 196 116 181 Q135 156 160 154 Z',
      'M66 424 Q44 424 30 448 Q17 474 17 531 Q17 590 30 615 Q44 639 66 640 Z',
      'M1255 424 Q1278 424 1292 448 Q1305 474 1305 531 Q1305 590 1292 615 Q1278 639 1255 640 Z',
    ],
    windows: [[310, 474, 36], [1046, 475, 36]],
    /** Master points the runtime needs in room units: lamps, then one sea light per window. */
    points: { ceilingLamp: [683, 318], deskLamp: [540, 512], windowLeft: [310, 474], windowRight: [1046, 475], plotter: [915, 578] },
  },
  filter: {
    cells: 1,
    hull: [61, 1274],
    walk: 785,
    rise: 3.5,
    outline: [
      'M160 149 L1160 149 Q1200 152 1226 176 Q1250 200 1262 232 Q1272 265 1273 315 L1273 793 Q1272 815 1260 827 Q1245 842 1205 843'
      + ' L120 843 Q90 843 76 829 Q63 815 62 793 L62 322 Q63 265 77 224 Q92 188 122 164 Q140 150 160 149 Z',
      'M63 445 Q52 447 49 462 L49 575 Q52 590 63 592 Z',
      'M1272 437 Q1290 445 1293 462 L1293 575 Q1290 590 1272 592 Z',
    ],
    windows: [[672, 371, 35]],
    points: { ceilingLamp: [671, 268], window: [672, 371], gaugeLamp: [710, 501], leftTop: [407, 440], leftBed: [407, 590], rightTop: [940, 440], rightBed: [940, 590] },
  },
  workshop: {
    cells: 2,
    hull: [98, 1687],
    walk: 568,
    /** Lower than the others: it keeps this wide painting's sideways stretch to 7%. */
    rise: 2.65,
    outline: [
      'M262 70 L1540 71 Q1582 77 1611 100 Q1641 126 1659 163 Q1678 205 1684 262 L1686 540 Q1686 575 1670 598 Q1650 618 1620 620'
      + ' L170 621 Q135 618 118 602 Q99 580 98 540 L99 254 Q102 215 112 186 Q126 152 152 128 Q180 98 205 83 Q232 70 262 70 Z',
      'M100 278 Q82 280 73 303 Q66 325 66 355 Q66 395 72 412 Q82 433 100 436 Z',
      'M1685 278 Q1704 280 1712 303 Q1722 325 1722 355 Q1722 400 1716 420 Q1705 436 1685 438 Z',
    ],
    windows: [[555, 305, 32], [1216, 305, 32]],
    points: { ceilingLamp: [910, 185], leftLamp: [772, 285], rightLamp: [1015, 283], windowLeft: [555, 305], windowRight: [1216, 305], spark: [900, 412] },
  },
};

/** Output pixels per room unit (phones take two thirds of this: src/interior/roomArt.ts). */
const DENSITY = 3;
const CELL_W = 320;
const FLOOR_Y = 200;

const [name, source, review] = process.argv.slice(2);
const spec = ROOMS[name];
if (!spec || !source) throw new Error(`usage: node scripts/prep-painted-room.mjs <${Object.keys(ROOMS).join('|')}> <master.png> [review.png]`);

/** Runs in the page. */
async function cut(spec, url, DENSITY, CELL_W, FLOOR_Y) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const kx = (CELL_W * spec.cells) / (spec.hull[1] - spec.hull[0]);
  const ky = 1 / spec.rise;
  const ux = (px) => (px - spec.hull[0]) * kx;
  const uy = (py) => FLOOR_Y + (py - spec.walk) * ky;
  // The outline's own numbers give the crop.
  const nums = spec.outline.join(' ').match(/-?\d+(\.\d+)?/g).map(Number);
  const xs = nums.filter((_, i) => i % 2 === 0), ys = nums.filter((_, i) => i % 2 === 1);
  const left = Math.floor(ux(Math.min(...xs))), top = Math.floor(uy(Math.min(...ys)));
  const width = Math.ceil(ux(Math.max(...xs))) - left, height = Math.ceil(uy(Math.max(...ys))) - top;
  const c = Object.assign(document.createElement('canvas'), { width: width * DENSITY, height: height * DENSITY });
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.setTransform(kx * DENSITY, 0, 0, ky * DENSITY, (ux(0) - left) * DENSITY, (uy(0) - top) * DENSITY);
  const path = new Path2D(spec.outline.join(' '));
  g.fillStyle = g.createPattern(img, 'no-repeat');
  g.fill(path); // filled, not clipped, so the edge is anti-aliased
  g.globalCompositeOperation = 'destination-out';
  for (const [x, y, r] of spec.windows) {
    const soft = g.createRadialGradient(x, y, r - 3, x, y, r);
    soft.addColorStop(0, '#000');
    soft.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = soft;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const points = Object.fromEntries(Object.entries(spec.points).map(([k, [x, y]]) => [k, [Math.round(ux(x)), Math.round(uy(y))]]));
  // Review sheet: on magenta, which shows any stray painted sea or a hole that shouldn't be there.
  const s = Object.assign(document.createElement('canvas'), { width: c.width + 40, height: c.height + 40 });
  const sg = s.getContext('2d');
  sg.fillStyle = '#a0207a';
  sg.fillRect(0, 0, s.width, s.height);
  sg.drawImage(c, 20, 20);
  return { webp: c.toDataURL('image/webp', 0.9), sheet: s.toDataURL('image/png'), size: [c.width, c.height], meta: { left, top, width, height }, points };
}

// A throwaway headless Chrome for its canvas.
const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9347;
const profile = mkdtempSync(join(tmpdir(), 'paint-'));
const proc = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
try {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await new Promise((r) => setTimeout(r, 150));
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {}
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const url = `data:image/png;base64,${readFileSync(source).toString('base64')}`;
  const expression = `(${cut})(${[spec, url, DENSITY, CELL_W, FLOOR_Y].map((v) => JSON.stringify(v)).join(',')})`;
  const reply = await new Promise((res) => {
    ws.onmessage = (m) => res(JSON.parse(m.data));
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
  });
  const out = reply.result?.result?.value;
  if (!out) throw new Error(JSON.stringify(reply.result?.exceptionDetails ?? reply));
  const dest = fileURLToPath(new URL('../src/art/rooms/', import.meta.url));
  mkdirSync(dest, { recursive: true });
  const bytes = Buffer.from(out.webp.split(',')[1], 'base64');
  writeFileSync(join(dest, `${name}.webp`), bytes);
  if (review) writeFileSync(review, Buffer.from(out.sheet.split(',')[1], 'base64'));
  console.log(`${name}.webp ${out.size.join('x')}, ${bytes.length} bytes`);
  console.log(`  ${name}: ${JSON.stringify(out.meta)}`);
  console.log(`  points ${JSON.stringify(out.points)}`);
  ws.close();
} finally {
  proc.kill();
  await new Promise((r) => setTimeout(r, 500));
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
