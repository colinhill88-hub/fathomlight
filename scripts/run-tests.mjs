// Every check at once, a few at a time: `npm test`. GitHub runs this before the live game changes (.github/workflows/tests.yml).
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';

const LIMIT = 180_000; // A check that hangs counts as failed.
const checks = ['review-earth.mjs', 'pacing-model.mjs', ...readdirSync('scripts').filter((f) => /^test-.*\.mjs$/.test(f)).sort()];

const run = (file) =>
  new Promise((done) => {
    const from = Date.now();
    const child = spawn(process.execPath, [`scripts/${file}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    let late = false;
    for (const pipe of [child.stdout, child.stderr]) pipe.on('data', (d) => (said = (said + d).slice(-4000)));
    const timer = setTimeout(() => {
      late = true;
      child.kill('SIGKILL');
    }, LIMIT);
    child.on('close', (code) => {
      clearTimeout(timer);
      done({ file, ok: code === 0 && !late, said: late ? `${said}\nStopped after ${LIMIT / 1000} s.` : said, seconds: (Date.now() - from) / 1000 });
    });
  });

const waiting = [...checks];
const results = [];
await Promise.all(
  Array.from({ length: Math.max(2, Math.min(8, availableParallelism())) }, async () => {
    for (let file = waiting.shift(); file; file = waiting.shift()) {
      const r = await run(file);
      results.push(r);
      console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.file} ${r.seconds.toFixed(1)} s`);
    }
  }),
);

const failed = results.filter((r) => !r.ok);
for (const r of failed) console.error(`\n--- ${r.file}\n${r.said.trim()}`);
console.log(`\n${results.length} checks, ${failed.length} failed`);
if (failed.length || results.length !== checks.length || checks.length < 30) process.exit(1);
