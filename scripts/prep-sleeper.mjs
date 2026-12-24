// Fit the two paintings of the hill (src/world/sleeper.ts) to the ground line and write what the game loads.
// Usage: node scripts/prep-sleeper.mjs <folder>   (Node 22 and Chrome)
// The folder holds under-west.png, under-east.png, hill-west.png, hill-east.png (halves of one wide picture on
// white, overlapping) and eye.png (the head's half again, with the eye open). See docs/art/SOURCES.md.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = process.argv[2];
const out = join(root, 'src/world/sleeper');
mkdirSync(out, { recursive: true });
const vite = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const T = await vite.ssrLoadModule('/src/world/terrain.ts');
const P = { x0: -3660, x1: 22, y0: 940, y1: 1640 }; // PAINTED in src/world/sleeper.ts
const EYE = { x: -408, y: 1378, w: 350, h: 262 };
const W = 4096, H = 768;
const ground = Array.from({ length: W }, (_, i) => T.groundY(P.x0 + ((i + 0.5) / W) * (P.x1 - P.x0)));
const floor = T.BASIN_FLOOR;
const span = [T.GIANT.x0 - 30, T.GIANT.head.x1 + 6];
await vite.close();

/** Runs in the page: join, cut from white, and slide every column so its top edge lies on the ground. */
async function fit({ parts, eye, ground, floor, span, P, EYE, W, H }) {
  const load = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; };
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  // The halves were 1120 px of a 2080 px picture, the second from 960.
  const at = [0, 960 / 2080], wide = 1120 / 2080, seam = [1000 / 2080, 1080 / 2080];
  // `end`: where the nose (or the boulder) ends in the picture. Its last quarter is stretched to end at the ground's nose.
  const join = async ([west, east], end) => {
    const c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(await load(west), at[0] * W, 0, wide * W, H);
    const e = canvas(W, H), h = e.getContext('2d');
    h.drawImage(await load(east), at[1] * W, 0, wide * W, H);
    h.globalCompositeOperation = 'destination-in';
    const fade = h.createLinearGradient(seam[0] * W, 0, seam[1] * W, 0);
    fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, '#000');
    h.fillStyle = fade; h.fillRect(0, 0, W, H);
    g.drawImage(e, 0, 0);
    const from = 0.74 * W, to = column(span[1] - 6), s = canvas(W, H), k = s.getContext('2d', { willReadFrequently: true });
    k.fillStyle = '#fff'; k.fillRect(0, 0, W, H);
    k.drawImage(c, 0, 0, from, H, 0, 0, from, H);
    k.drawImage(c, from, 0, end * W - from, H, from, 0, to - from, H);
    return k.getImageData(0, 0, W, H);
  };
  const lum = (d, i) => Math.min(d[i], d[i + 1], d[i + 2]);
  const row = (y) => ((y - P.y0) / (P.y1 - P.y0)) * H;
  const column = (x) => ((x - P.x0) / (P.x1 - P.x0)) * W;
  /** The body's top edge: the first long dark run in each column, so thin plants don't count, then smoothed. */
  const edge = (img) => {
    const top = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      let run = 0; top[x] = NaN;
      for (let y = 0; y < H; y++) {
        run = lum(img.data, (y * W + x) * 4) < 205 ? run + 1 : 0;
        if (run >= 34) { top[x] = y - 33; break; }
      }
    }
    return top.map((_, x) => {
      const near = [];
      for (let k = -26; k <= 26; k += 2) { const v = top[Math.max(0, Math.min(W - 1, x + k))]; if (v === v) near.push(v); }
      near.sort((a, b) => a - b);
      return near.length ? near[Math.floor(near.length * 0.6)] : NaN;
    });
  };
  const lay = (img, top) => {
    const c = canvas(W, H), g = c.getContext('2d'), res = g.createImageData(W, H);
    const foot = row(floor + 6), x0 = column(span[0]), x1 = column(span[1]);
    let moved = 0, most = 0;
    // How far each column is off the ground, eased along the hill so nothing in the picture bends.
    const off = Float32Array.from(ground, (y, x) => (top[x] === top[x] ? Math.min(top[x], foot - 6) - row(y) - 1 : 0));
    const ease = off.map((_, x) => { let s = 0, n = 0; for (let k = -110; k <= 110; k += 5) { const q = x + k; if (q > x0 && q < x1) { s += Math.max(-60, Math.min(60, off[q])); n++; } } return n ? s / n : 0; });
    for (let x = 0; x < W; x++) {
      const want = row(ground[x]) + 1;
      const t = want + ease[x];
      moved += Math.abs(t - want) / W; most = Math.max(most, Math.abs(t - want));
      const side = Math.max(0, Math.min(1, (x - x0) / 60)) * Math.max(0, Math.min(1, (x1 - x) / 24));
      for (let y = 0; y < H; y++) {
        // Above the edge everything moves with it; below, the shift eases out.
        const depth = Math.min(1, Math.max(0, y - want) / Math.max(1, Math.min(230, foot - want)));
        const sy = y + ease[x] * (1 - depth * depth * (3 - 2 * depth));
        const y0 = Math.max(0, Math.min(H - 2, Math.floor(sy))), f = Math.max(0, Math.min(1, sy - y0));
        const a = (y0 * W + x) * 4, b = a + W * 4, o = (y * W + x) * 4;
        let r = img.data[a] * (1 - f) + img.data[b] * f, gr = img.data[a + 1] * (1 - f) + img.data[b + 1] * f, bl = img.data[a + 2] * (1 - f) + img.data[b + 2] * f;
        let alpha = Math.max(0, Math.min(1, (238 - Math.min(r, gr, bl)) / 46));
        if (y > want + 60 && y < foot - 40 && x > x0 + 150 && x < x1 - 90) alpha = 1;
        else if (alpha > 0.02 && alpha < 1) { // take the white out of soft edges
          r = Math.max(0, (r - 255 * (1 - alpha)) / alpha); gr = Math.max(0, (gr - 255 * (1 - alpha)) / alpha); bl = Math.max(0, (bl - 255 * (1 - alpha)) / alpha);
        }
        alpha *= side * Math.max(0, Math.min(1, (foot - y) / 10));
        res.data[o] = r; res.data[o + 1] = gr; res.data[o + 2] = bl; res.data[o + 3] = alpha * 255;
      }
    }
    g.putImageData(res, 0, 0);
    return { c, moved, most };
  };
  const save = (c, w, h, q) => { const s = canvas(w, h), g = s.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); return s.toDataURL('image/webp', q); };
  const files = {}, notes = [];
  const END = { under: 0.961, hill: 0.982 };
  const under = await join(parts.under, END.under), top = edge(under);
  for (const [name, img, line] of [['under', under, top], ['hill', await join(parts.hill, END.hill), null]]) {
    const l = lay(img, line ?? edge(img));
    notes.push(`${name}: columns moved ${l.moved.toFixed(1)} px on average, ${l.most.toFixed(0)} at most`);
    files[`${name}-desktop`] = save(l.c, W, H, 0.86);
    files[`${name}-mobile`] = save(l.c, 2048, 384, 0.84);
  }
  if (eye) {
    // Laid with the closed picture's edge, so the open eye lands exactly on the closed one.
    const l = lay(await join([parts.under[0], eye], END.under), top);
    const cut = canvas(512, 384), g = cut.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(l.c, column(EYE.x - EYE.w / 2), row(EYE.y - EYE.h / 2), (EYE.w / (P.x1 - P.x0)) * W, (EYE.h / (P.y1 - P.y0)) * H, 0, 0, 512, 384);
    files['eye-desktop'] = save(cut, 512, 384, 0.9);
    files['eye-mobile'] = save(cut, 256, 192, 0.88);
  }
  return { files, notes };
}

const url = (f) => `data:image/png;base64,${readFileSync(join(dir, f)).toString('base64')}`;
let eye = null;
try { eye = url('eye.png'); } catch { /* not painted yet */ }
const input = { parts: { under: [url('under-west.png'), url('under-east.png')], hill: [url('hill-west.png'), url('hill-east.png')] }, eye, ground, floor, span, P, EYE, W, H };
const profile = mkdtempSync(join(tmpdir(), 'fl-hill-'));
const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=9392', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
try {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await new Promise((r) => setTimeout(r, 150));
    try { target = (await (await fetch('http://127.0.0.1:9392/json')).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const answer = new Promise((r) => (ws.onmessage = (m) => r(JSON.parse(m.data))));
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(${fit})(${JSON.stringify(input)})`, awaitPromise: true, returnByValue: true } }));
  const { result } = await answer;
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'failed in the page');
  const { files, notes } = result.result.value;
  for (const [name, data] of Object.entries(files)) {
    const bytes = Buffer.from(data.split(',')[1], 'base64');
    writeFileSync(join(out, `${name}.webp`), bytes);
    console.log(name, Math.round(bytes.length / 1024), 'KB');
  }
  console.log(notes.join('\n'));
  ws.close();
} finally {
  proc.kill();
  await new Promise((r) => setTimeout(r, 400));
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome still closing */ }
}
