// Cut the two side rock walls of the walking-window painting (src/art/tanks/bare.webp) into the
// Sanctuary's midground walls, src/art/nursery/wall-{left,right}.webp. Usage (Node 22 and Chrome):
//   node scripts/prep-sanctuary-walls.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Outlines in bare.webp pixels (1024 x 572), a little inside each wall's painted edge. */
const WALLS = {
  'wall-left': [[0, 0], [95, 0], [91, 85], [114, 160], [184, 182], [180, 250], [205, 320], [276, 336], [270, 362],
    [248, 395], [350, 440], [388, 490], [330, 505], [255, 530], [120, 572], [0, 572]],
  'wall-right': [[866, 0], [1024, 0], [1024, 572], [930, 572], [840, 522], [690, 488], [674, 478], [712, 440],
    [770, 432], [816, 385], [900, 370], [896, 325], [868, 296], [834, 284], [836, 260], [912, 240], [918, 170],
    [942, 125], [892, 65]],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'walls-'));
const proc = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', '--remote-debugging-port=9351', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
let target;
for (let i = 0; i < 100 && !target; i++) {
  await sleep(150);
  try { target = (await (await fetch('http://127.0.0.1:9351/json')).json()).find((t) => t.type === 'page'); } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
const reply = new Promise((r) => (ws.onmessage = (m) => r(JSON.parse(m.data))));
const file = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const src = 'data:image/webp;base64,' + readFileSync(file('src/art/tanks/bare.webp')).toString('base64');
ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { awaitPromise: true, returnByValue: true, expression: `(async () => {
  const im = new Image(); im.src = ${JSON.stringify(src)}; await im.decode();
  return Object.entries(${JSON.stringify(WALLS)}).map(([name, pts]) => {
    const xs = pts.map((p) => p[0]), x0 = Math.min(...xs), w = Math.max(...xs) - x0;
    const c = document.createElement('canvas'); c.width = w; c.height = im.height;
    const x = c.getContext('2d');
    // A soft edge: the outline is filled through a small blur, then the painting goes into it.
    x.filter = 'blur(2px)';
    x.beginPath(); pts.forEach(([px, py], i) => i ? x.lineTo(px - x0, py) : x.moveTo(px - x0, py)); x.fill();
    x.filter = 'none';
    x.globalCompositeOperation = 'source-in';
    x.drawImage(im, -x0, 0);
    // Fade the painting's own straight edges (the top and the outer side), which show in wide views.
    x.globalCompositeOperation = 'destination-out';
    const fade = (gx0, gy0, gx1, gy1) => {
      const g = x.createLinearGradient(gx0, gy0, gx1, gy1);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, w, im.height);
    };
    fade(0, 0, 0, im.height * 0.2);
    if (name === 'wall-left') fade(0, 0, w * 0.16, 0); else fade(w, 0, w * 0.84, 0);
    return [name, w, im.height, c.toDataURL('image/webp', 0.86)];
  });
})()` } }));
for (const [name, w, h, url] of (await reply).result.result.value) {
  writeFileSync(file(`src/art/nursery/${name}.webp`), Buffer.from(url.split(',')[1], 'base64'));
  console.log(name, `${w} x ${h}`);
}
proc.kill();
await sleep(500);
try { rmSync(profile, { recursive: true, force: true }); } catch {}
