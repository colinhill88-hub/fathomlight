// Cut the paintings of a place the giant swims to (P40, P42, P46) from their white backgrounds and write what the game loads.
// Usage: node scripts/prep-away.mjs <ice|river|village> <folder>   (Node 22 and Chrome)
// The folder holds that place's paintings as .png, named as in NAMES below. See docs/art/SOURCES.md.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NAMES = {
  ice: ['voyage', 'roof', 'floor', 'far', 'beluga', 'seal', 'plants', 'mouth', 'wall', 'toy', 'star'],
  river: ['voyage', 'floor', 'far', 'shore', 'manatee', 'heron', 'mangrove', 'plants', 'boat', 'thicket', 'toy', 'strays', 'hatchling', 'pail'],
  village: ['voyage', 'floor', 'far', 'dam', 'cottage', 'croft', 'bakery', 'school', 'tower', 'room-cottage', 'room-croft', 'room-bakery', 'room-school', 'room-tower', 'octopus', 'octoswim', 'things', 'plants', 'tree', 'catshark', 'sunfish', 'toy'],
};
const [place, dir] = process.argv.slice(2);
const names = NAMES[place];
if (!names || !dir) throw new Error('Usage: node scripts/prep-away.mjs <ice|river|village> <folder>');
const out = join(fileURLToPath(new URL('..', import.meta.url)), 'src/world', place);
mkdirSync(out, { recursive: true });
// P46: the houses' rooms and the places where their walls have fallen in, in pixels of the paintings written here.
const plan = join(out, 'houses.json');
const houses = existsSync(plan) ? JSON.parse(readFileSync(plan, 'utf8')) : null;

/** Runs in the page. */
async function prep(src, place, houses) {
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

  /**
   * A house in three layers: the walls that always stand (with the gaps where they have fallen in), the front that
   * fades while Kestrel is inside, and the room behind it. All cut along the same lines the game bumps into.
   */
  const house = async (name, width, room) => {
    const art = crop(cut(await load(src[name]), true)), h = Math.round((art.height * width) / art.width);
    const face = canvas(width, h), g = face.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(art, 0, 0, width, h);
    const plan = houses?.[name];
    if (!plan) return write(name, face, width, 0.88);
    // Fallen stone is ragged: each straight run is broken up a little, the same way every time.
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
    const ragged = plan.gaps.map((pts) => pts.flatMap(([x, y], i) => {
      const [x2, y2] = pts[(i + 1) % pts.length], n = Math.max(1, Math.round(Math.hypot(x2 - x, y2 - y) / 17));
      return Array.from({ length: n }, (_, k) => (k ? [x + ((x2 - x) * k) / n + rnd() * 13, y + ((y2 - y) * k) / n + rnd() * 13] : [x, y]));
    }));
    const path = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
    /** A stroke of shadow and a paler worn edge along a cut, only on what is painted. */
    const edge = (g, pts, inside) => {
      g.save();
      g.globalCompositeOperation = 'source-atop';
      g.lineJoin = 'round';
      for (const [w, c] of inside ? [[46, 'rgba(8,10,12,.28)'], [26, 'rgba(8,10,12,.3)']] : [[17, 'rgba(214,196,160,.3)'], [5, 'rgba(24,19,15,.8)']]) { path(g, pts); g.lineWidth = w; g.strokeStyle = c; g.stroke(); }
      g.restore();
    };
    const only = (pts, how) => {
      const c = canvas(width, h), q = c.getContext('2d');
      q.drawImage(face, 0, 0);
      q.globalCompositeOperation = how;
      path(q, pts);
      q.fill();
      return c;
    };
    // What always stands: everything but the room and the gaps.
    const rim = only(plan.room, 'destination-out'), r = rim.getContext('2d');
    r.globalCompositeOperation = 'destination-out';
    for (const gap of ragged) { path(r, gap); r.fill(); }
    r.globalCompositeOperation = 'source-over';
    for (const gap of ragged) edge(r, gap, false);
    // The front: the room's own patch, without the gaps.
    const front = only(plan.room, 'destination-in'), f = front.getContext('2d');
    f.globalCompositeOperation = 'destination-out';
    for (const gap of ragged) { path(f, gap); f.fill(); }
    f.globalCompositeOperation = 'source-over';
    for (const gap of ragged) edge(f, gap, false);
    // The room, as wide as the walls, darker towards them.
    const back = canvas(width, h), b = back.getContext('2d'), pic = await load(src[room]);
    const xs = plan.room.map((p) => p[0]), ys = plan.room.map((p) => p[1]), [x0, x1, y0, y1] = [Math.min(...xs) - 14, Math.max(...xs) + 14, Math.min(...ys) - 6, Math.max(...ys) + 6];
    const [cx, cy, cr, cb] = (plan.crop ?? [0, 0, 1, 1]).map((v, i) => v * (i % 2 ? pic.height : pic.width)), pw = cr - cx, ph = cb - cy;
    const k = Math.max((x1 - x0) / pw, (y1 - (plan.top ?? y0)) / ph);
    b.imageSmoothingQuality = 'high';
    if (plan.top) { b.fillStyle = '#2a2622'; b.fillRect(x0, y0, x1 - x0, y1 - y0); }
    b.drawImage(pic, cx, cy, pw, ph, (x0 + x1) / 2 - (pw * k) / 2, y1 - ph * k, pw * k, ph * k);
    if (plan.top) { b.globalAlpha = 0.9; b.drawImage(art, 0, 0, art.width, art.height * 0.3, x0, y0, x1 - x0, plan.top - y0 + 8); b.globalAlpha = 1; b.fillStyle = 'rgba(24,20,17,.62)'; b.fillRect(x0, y0, x1 - x0, plan.top - y0); b.fillStyle = '#3a2c20'; b.fillRect(x0, plan.top - 9, x1 - x0, 15); }
    b.fillStyle = 'rgba(30,34,34,.24)'; b.fillRect(0, 0, width, h);
    const keep = canvas(width, h), m = keep.getContext('2d');
    for (const pts of [plan.room, ...ragged]) { path(m, pts); m.fill(); }
    b.globalCompositeOperation = 'destination-in';
    b.drawImage(keep, 0, 0);
    b.drawImage(face, 0, 0);
    b.globalCompositeOperation = 'source-over';
    edge(b, plan.room, true);
    write(`${name}`, rim, width, 0.88);
    write(`${name}_front`, front, width, 0.88);
    write(`${name}_room`, back, Math.round(width * 0.8), 0.84);
  };

  write('voyage', await whole('voyage'), 1280, 0.84);
  if (place === 'village') {
    write('far', soften(await whole('far'), 0.12, 0.07), 1024, 0.84);
    write('floor', topOf(crop(cut(await load(src.floor)))), 1400);
    // Without the water painted along its foot.
    const wall = await whole('dam'), dry = canvas(wall.width, Math.round(wall.height * 0.84));
    dry.getContext('2d').drawImage(wall, 0, 0);
    write('dam', crop(cut(dry)), 512);
    await house('cottage', 800, 'room-cottage');
    await house('croft', 720, 'room-croft');
    await house('bakery', 860, 'room-bakery');
    await house('school', 1100, 'room-school');
    await house('tower', 380, 'room-tower');
    await row('octopus', ['octoswim', 'octosit', 'octowave'], 300, 0.9);
    // Its swimming pose comes from another sheet, where it swims to the left.
    const swims = crop(cut(await load(src.octoswim), true), 0, Math.round((await load(src.octoswim)).width * 0.36)), turned = canvas(swims.width, swims.height), q = turned.getContext('2d');
    q.scale(-1, 1);
    q.drawImage(swims, -swims.width, 0);
    write('octoswim', turned, 340, 0.9);
    await row('things', ['bell', 'clapper', 'well', 'barrel', 'chest'], 260, 0.9, [0.26, 0.355, 0.61, 0.77, 1]);
    await row('plants', ['anemone', 'lettuce', 'oarweed', 'pinkfan'], 200, 0.88, [0.27, 0.5, 0.73, 1]);
    write('tree', crop(cut(await load(src.tree), true)), 600, 0.88);
    write('catshark', crop(cut(await load(src.catshark))), 420, 0.9);
    write('sunfish', crop(cut(await load(src.sunfish))), 400, 0.9);
    write('toy', crop(cut(await load(src.toy), true)), 96, 0.92);
    return files;
  }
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
  write('star', crop(cut(await load(src.star))), 260, 0.9);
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
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(${prep})(${JSON.stringify(input)}, ${JSON.stringify(place)}, ${JSON.stringify(houses)})`, awaitPromise: true, returnByValue: true } }));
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
