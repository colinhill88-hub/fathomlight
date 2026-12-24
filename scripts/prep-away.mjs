// Cut the paintings of a place the giant swims to (P40, P42) from their white backgrounds and write what the game loads.
// Usage: node scripts/prep-away.mjs <ice|river> <folder>   (Node 22 and Chrome)
// The folder holds that place's paintings as .png, named as in NAMES below. See docs/art/SOURCES.md.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NAMES = {
  ice: ['voyage', 'roof', 'floor', 'far', 'beluga', 'seal', 'plants', 'mouth', 'wall', 'toy'],
  river: ['voyage', 'floor', 'far', 'shore', 'manatee', 'heron', 'mangrove', 'plants', 'boat', 'thicket', 'toy', 'strays', 'hatchling', 'pail'],
};
const [place, dir] = process.argv.slice(2);
const names = NAMES[place];
if (!names || !dir) throw new Error('Usage: node scripts/prep-away.mjs <ice|river> <folder>');
const out = join(fileURLToPath(new URL('..', import.meta.url)), 'src/world', place);
mkdirSync(out, { recursive: true });

/** Runs in the page. */
async function prep(src, place) {
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const load = async (s) => { const i = new Image(); i.src = s; await i.decode(); return i; };
  const files = {};
  const write = (name, c, w, q = 0.86) => {
    const h = Math.round((c.height * w) / c.width), s = canvas(w, h), g = s.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(c, 0, 0, w, h);
    files[name] = { data: s.toDataURL('image/webp', q).split(',')[1], w, h };
  };
  /** White joined to the edge of the picture goes clear; with `gaps`, so do white patches inside. */
  const cut = (img, gaps = false) => {
    const W = img.width, H = img.height, c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, W, H), p = d.data, out = new Uint8Array(W * H), low = (i) => Math.min(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]);
    const stack = [];
    const push = (i) => { if (!out[i] && low(i) > 238) { out[i] = 1; stack.push(i); } };
    for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
    for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
    if (gaps) for (let i = 0; i < W * H; i++) if (low(i) > 246) push(i);
    while (stack.length) {
      const i = stack.pop(), x = i % W;
      if (x) push(i - 1);
      if (x < W - 1) push(i + 1);
      if (i >= W) push(i - W);
      if (i < W * (H - 1)) push(i + W);
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (out[i]) { p[i * 4 + 3] = 0; continue; }
      let edge = false;
      for (let k = -2; k <= 2 && !edge; k++) for (let j = -2; j <= 2; j++) if (x + j >= 0 && x + j < W && y + k >= 0 && y + k < H && out[(y + k) * W + x + j]) { edge = true; break; }
      if (!edge) continue;
      const a = Math.max(0, Math.min(1, (250 - low(i)) / 70));
      for (let k = 0; k < 3; k++) p[i * 4 + k] = a > 0.02 ? Math.max(0, (p[i * 4 + k] - 255 * (1 - a)) / a) : 0;
      p[i * 4 + 3] = a * 255;
    }
    g.putImageData(d, 0, 0);
    return c;
  };
  /** The part of the picture that is not clear, between two columns. */
  const crop = (c, x0 = 0, x1 = c.width) => {
    const p = c.getContext('2d').getImageData(x0, 0, x1 - x0, c.height), w = x1 - x0;
    let l = w, r = 0, t = c.height, b = 0;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < w; x++) if (p.data[(y * w + x) * 4 + 3] > 40) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
    const s = canvas(r - l + 1, b - t + 1);
    s.getContext('2d').drawImage(c, x0 + l, t, s.width, s.height, 0, 0, s.width, s.height);
    return s;
  };
  const whole = async (n) => { const i = await load(src[n]), c = canvas(i.width, i.height); c.getContext('2d').drawImage(i, 0, 0); return c; };
  /** Clear towards the edges, in shares of the width and the height. */
  const soften = (c, fx, fy) => {
    const g = c.getContext('2d');
    g.globalCompositeOperation = 'destination-in';
    for (const [x, y, f] of [[c.width, 0, fx], [0, c.height, fy]]) {
      const l = g.createLinearGradient(0, 0, x, y);
      for (const [at, a] of [[0, 0], [f, 1], [1 - f, 1], [1, 0]]) l.addColorStop(at, `rgba(0,0,0,${a})`);
      g.fillStyle = l;
      g.fillRect(0, 0, c.width, c.height);
    }
    return c;
  };

  /** The paintings came out warm. Cold water: each brightness gets a colour from `ramp`, and `keep` of its own stays. */
  const cold = (c, ramp, keep) => {
    const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      if (!p[i + 3]) continue;
      const l = (p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11) / 255;
      let k = 1;
      while (k < ramp.length - 1 && ramp[k][0] < l) k++;
      const [a, ca] = ramp[k - 1], [b, cb] = ramp[k], t = Math.max(0, Math.min(1, (l - a) / (b - a)));
      for (let j = 0; j < 3; j++) p[i + j] = p[i + j] * keep + (ca[j] + (cb[j] - ca[j]) * t) * (1 - keep);
    }
    g.putImageData(d, 0, 0);
    return c;
  };
  const water = [[0, [8, 24, 33]], [0.3, [16, 44, 56]], [0.62, [34, 74, 88]], [0.85, [66, 112, 124]], [1, [104, 146, 154]]];
  const ice = [[0, [22, 42, 52]], [0.35, [62, 96, 108]], [0.7, [150, 182, 188]], [1, [226, 236, 238]]];

  /** The top of a painted sea floor, clear towards its foot. */
  const topOf = (floor) => {
    const band = canvas(floor.width, Math.round(floor.width * 0.17)), g = band.getContext('2d');
    g.drawImage(floor, 0, 0);
    g.globalCompositeOperation = 'destination-in';
    const fade = g.createLinearGradient(0, band.height * 0.62, 0, band.height);
    fade.addColorStop(0, '#000'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fade; g.fillRect(0, 0, band.width, band.height);
    return band;
  };
  /** Separate things standing in one row. `at` says where each ends, as a share of the width (even shares without it). */
  const row = async (name, parts, width, q, at = parts.map((_, i) => (i + 1) / parts.length)) => {
    const sheet = cut(await load(src[name]), true);
    parts.forEach((n, i) => write(n, crop(sheet, Math.round(sheet.width * (at[i - 1] ?? 0)), Math.round(sheet.width * at[i])), width, q));
  };

  write('voyage', await whole('voyage'), 1280, 0.84);
  if (place === 'river') {
    write('far', soften(await whole('far'), 0.12, 0.07), 1024, 0.84);
    write('floor', topOf(crop(cut(await load(src.floor)))), 1400);
    write('shore', crop(cut(await load(src.shore), true)), 1400);
    write('manatee', crop(cut(await load(src.manatee))), 560, 0.9);
    await row('heron', ['heron', 'heronfly'], 300, 0.9);
    write('mangrove', crop(cut(await load(src.mangrove), true)), 640, 0.88);
    await row('plants', ['seagrass', 'oyster', 'seedling', 'reeds'], 200, 0.88, [0.26, 0.51, 0.71, 1]);
    write('boat', crop(cut(await load(src.boat), true)), 560, 0.88);
    // Without the water painted round its foot.
    const roots = await whole('thicket'), dry = canvas(roots.width, Math.round(roots.height * 0.86));
    dry.getContext('2d').drawImage(roots, 0, 0);
    write('thicket', crop(cut(dry, true)), 512);
    write('toy', crop(cut(await load(src.toy), true)), 96, 0.92);
    await row('strays', ['ray', 'puffer', 'octopus'], 200, 0.9, [0.385, 0.68, 1]);
    write('hatchling', crop(cut(await load(src.hatchling))), 260, 0.9);
    write('pail', crop(cut(await load(src.pail), true)), 120, 0.9);
    return files;
  }
  write('far', soften(cold(await whole('far'), water, 0.06), 0.12, 0.07), 1024, 0.84);
  write('roof', cold(crop(cut(await load(src.roof))), ice, 0.3), 1400);
  write('floor', topOf(crop(cut(await load(src.floor)))), 1400);
  write('beluga', crop(cut(await load(src.beluga))), 640, 0.9);
  write('seal', crop(cut(await load(src.seal))), 480, 0.9);
  await row('plants', ['coral', 'sponge', 'kelp', 'white'], 200, 0.88);
  write('mouth', crop(cut(await load(src.mouth))), 420);
  write('wall', cold(crop(cut(await load(src.wall))), ice, 0.25), 512);
  write('toy', crop(cut(await load(src.toy), true)), 96, 0.92);
  return files;
}

const input = Object.fromEntries(names.map((n) => [n, `data:image/png;base64,${readFileSync(join(dir, `${n}.png`)).toString('base64')}`]));
const profile = mkdtempSync(join(tmpdir(), 'fl-ice-'));
const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=9393', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
try {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await new Promise((r) => setTimeout(r, 150));
    try { target = (await (await fetch('http://127.0.0.1:9393/json')).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const answer = new Promise((r) => (ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d); }));
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(${prep})(${JSON.stringify(input)}, ${JSON.stringify(place)})`, awaitPromise: true, returnByValue: true } }));
  const d = await answer;
  if (d.error || d.result.exceptionDetails) throw new Error(JSON.stringify(d.error ?? d.result.exceptionDetails.exception?.description));
  const files = d.result.result.value;
  let total = 0;
  for (const [n, f] of Object.entries(files)) {
    const bytes = Buffer.from(f.data, 'base64');
    total += bytes.length;
    writeFileSync(join(out, `${n}.webp`), bytes);
    console.log(`${n.padEnd(8)} ${f.w}x${f.h}  ${(bytes.length / 1024).toFixed(0)} KB`);
  }
  writeFileSync(join(out, 'sizes.json'), `{\n${Object.entries(files).map(([n, f]) => `  "${n}": [${f.w}, ${f.h}]`).join(',\n')}\n}\n`);
  console.log(`${(total / 1024).toFixed(0)} KB in all`);
} finally {
  proc.kill();
  await new Promise((r) => setTimeout(r, 400));
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome still closing */ }
}
