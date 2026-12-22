// Turn a wreck wall painting into its runtime WebP (src/art/wrecks/rooms/<name>.webp).
// Usage: node scripts/prep-wreck-room.mjs <in.png> <name> [--width 2048] [--windows] [--white 244] [--lift 1]     (Node 22 and Chrome)
//
// With --windows, large enclosed areas of near-pure white become see-through (the live ocean shows
// there), and each one's rectangle is printed: paste the `sea` line into src/interior/wreckRooms.ts.
// --white lowers how pale a window may shade to at its edges (it always starts from near-pure white).
// --lift brightens the shadows and middle tones of a dark painting (1.3 is a clear lift, 1 leaves it).
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const windows = args.includes('--windows');
const number = (flag, otherwise) => (args.includes(flag) ? Number(args[args.indexOf(flag) + 1]) : otherwise);
const width = number('--width', 2048);
const white = number('--white', 244);
const lift = number('--lift', 1);
const [source, name] = args.filter((a, i) => !a.startsWith('--') && !['--width', '--white', '--lift'].includes(args[i - 1]));
if (!source || !name || !(width > 0) || !(white > 0) || !(lift > 0)) throw new Error('usage: node scripts/prep-wreck-room.mjs <in.png> <name> [--width 2048] [--windows]');

/** Runs in the page. */
async function prep(url, width, windows, white, lift) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const c = Object.assign(document.createElement('canvas'), { width, height: Math.round((img.height * width) / img.width) });
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  const rects = [];
  let edged = 0;
  if (windows) {
    const W = c.width, H = c.height;
    const data = g.getImageData(0, 0, W, H);
    const p = data.data;
    const low = (i) => Math.min(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]);
    const seen = new Uint8Array(W * H);
    const cut = new Uint8Array(W * H);
    const stack = [];
    for (let start = 0; start < W * H; start++) {
      if (seen[start] || low(start) < 244) continue;
      const area = [];
      let x0 = W, y0 = H, x1 = 0, y1 = 0, border = false;
      seen[start] = 1;
      stack.push(start);
      while (stack.length) {
        const i = stack.pop();
        const x = i % W, y = (i - x) / W;
        area.push(i);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1) border = true;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
          if (j >= 0 && j < W * H && !seen[j] && low(j) >= white) { seen[j] = 1; stack.push(j); }
        }
      }
      // A speck (a highlight, a paper label) isn't a window.
      if (area.length < W * H * 0.0004 || Math.min(x1 - x0, y1 - y0) < W * 0.008) continue;
      if (border) { edged++; continue; }
      for (const i of area) cut[i] = 1;
      rects.push([x0, y0, x1 + 1, y1 + 1]);
    }
    // Two more pixels round each window take the pale blend of white and paint with them.
    const ring = (from, value) => {
      const grown = [];
      for (const i of from) {
        const x = i % W;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
          if (j >= 0 && j < W * H && !cut[j]) { cut[j] = value; grown.push(j); }
        }
      }
      return grown;
    };
    let edge = [];
    for (let i = 0; i < W * H; i++) if (cut[i]) edge.push(i);
    edge = ring(ring(edge, 1), 1);
    // Then a soft step into the paint.
    const soft = ring(edge, 2);
    ring(soft, 3);
    for (let i = 0; i < W * H; i++) if (cut[i]) p[i * 4 + 3] = cut[i] === 1 ? 0 : cut[i] === 2 ? 85 : 170;
    g.putImageData(data, 0, 0);
  }
  if (lift !== 1) {
    const data = g.getImageData(0, 0, c.width, c.height);
    const curve = Uint8ClampedArray.from({ length: 256 }, (_, v) => Math.round(255 * (v / 255) ** (1 / lift)));
    for (let i = 0; i < data.data.length; i++) if (i % 4 !== 3) data.data[i] = curve[data.data[i]];
    g.putImageData(data, 0, 0);
  }
  const f = (v, of) => Number((v / of).toFixed(4));
  const sea = rects.map(([x0, y0, x1, y1]) => [f(x0 - 2, c.width), f(y0 - 2, c.height), f(x1 - x0 + 4, c.width), f(y1 - y0 + 4, c.height)]);
  return { webp: c.toDataURL('image/webp', 0.86), size: [c.width, c.height], sea, edged };
}

// A throwaway headless Chrome for its canvas.
const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = mkdtempSync(join(tmpdir(), 'wreck-'));
const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
try {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await new Promise((r) => setTimeout(r, 150));
    try {
      const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
      target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
    } catch {}
  }
  if (!target) throw new Error('Chrome did not start (set CHROME to its path)');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const type = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.webp': 'webp' }[extname(source).toLowerCase()] ?? 'png';
  const url = `data:image/${type};base64,${readFileSync(source).toString('base64')}`;
  const expression = `(${prep})(${[url, width, windows, white, lift].map((v) => JSON.stringify(v)).join(',')})`;
  const reply = await new Promise((res) => {
    ws.onmessage = (m) => res(JSON.parse(m.data));
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
  });
  const out = reply.result?.result?.value;
  if (!out) throw new Error(JSON.stringify(reply.result?.exceptionDetails ?? reply));
  const dest = fileURLToPath(new URL('../src/art/wrecks/rooms/', import.meta.url));
  mkdirSync(dest, { recursive: true });
  const bytes = Buffer.from(out.webp.split(',')[1], 'base64');
  writeFileSync(join(dest, `${name}.webp`), bytes);
  console.log(`${name}.webp ${out.size.join('x')}, ${bytes.length} bytes`);
  if (windows) console.log(out.sea.length ? `  sea: ${JSON.stringify(out.sea)}` : '  no windows found');
  if (out.edged) console.log(`  ${out.edged} white area(s) touch the picture's edge and were left as they are`);
  ws.close();
} finally {
  proc.kill();
  await new Promise((r) => setTimeout(r, 500));
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
