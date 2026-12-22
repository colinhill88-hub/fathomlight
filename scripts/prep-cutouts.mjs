// Cut the painted props and creatures out of their white backgrounds and write what the game loads to src/art/cut/.
// Usage: node scripts/prep-cutouts.mjs [quality 0..1]     (Node 22 and Chrome). The rules are in src/dev/cutouts.ts.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'src/art/cut');
const quality = Number(process.argv[2] ?? 0.92);
const vite = await createServer({ root, logLevel: 'error', server: { port: 5391, strictPort: true, hmr: false } });
await vite.listen();
const profile = mkdtempSync(join(tmpdir(), 'fl-cut-'));
const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=9391', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let code = 0;
try {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await new Promise((r) => setTimeout(r, 150));
    try { target = (await (await fetch('http://127.0.0.1:9391/json')).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let n = 0;
  const waiting = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { waiting.get(d.id)(d); waiting.delete(d.id); } };
  const send = (method, params) => new Promise((r) => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.error || r.result.exceptionDetails) throw new Error(JSON.stringify(r.error ?? r.result.exceptionDetails.exception?.description));
    return r.result.result.value;
  };
  await send('Page.navigate', { url: 'http://localhost:5391/zoo.html?art=procedural' });
  await new Promise((r) => setTimeout(r, 1500));
  const ids = await ev(`import('/src/dev/cutouts.ts').then((m) => { window.cut = m; return m.list(); })`);
  const sizes = {};
  const totals = {};
  rmSync(out, { recursive: true, force: true });
  for (let i = 0; i < ids.length; i += 8) {
    for (const c of await ev(`Promise.all(${JSON.stringify(ids.slice(i, i + 8))}.map((id) => window.cut.make(id, ${quality})))`)) {
      const file = join(out, `${c.id}.webp`);
      mkdirSync(dirname(file), { recursive: true });
      const bytes = Buffer.from(c.data, 'base64');
      writeFileSync(file, bytes);
      sizes[c.id] = [c.width, c.height];
      totals[dirname(c.id)] = (totals[dirname(c.id)] ?? 0) + bytes.length;
    }
  }
  writeFileSync(join(out, 'sizes.json'), `{\n${Object.keys(sizes).sort().map((k) => `  ${JSON.stringify(k)}: [${sizes[k]}]`).join(',\n')}\n}\n`);
  for (const [g, b] of Object.entries(totals)) console.log(`${g.padEnd(16)} ${(b / 1024).toFixed(0).padStart(6)} KB`);
  console.log(`${ids.length} pictures, ${(Object.values(totals).reduce((a, b) => a + b, 0) / 1048576).toFixed(2)} MB`);
} catch (err) {
  console.error(err);
  code = 1;
}
proc.kill();
await vite.close();
await new Promise((r) => setTimeout(r, 500));
try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome still closing */ }
process.exit(code);
