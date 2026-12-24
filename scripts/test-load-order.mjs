/**
 * state.ts must load before everything that reads it. When it imported a file that led back to it, the
 * built game copied TRUSTED_BOND before it was set, so no creature ever knew Kestrel (Dec 23, 2026).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';

const file = (from, to) => {
  const at = path.resolve(path.dirname(from), to);
  return [at + '.ts', at + '/index.ts', at].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
};
/** Files loaded at run time: type-only imports are dropped by the build. */
const loads = (f) => [...fs.readFileSync(f, 'utf8').matchAll(/^(?:import|export)\s+(type\s+)?([^;]*?)\s*from\s+'(\.[^']+)'/gm)]
  .filter(([, type, what]) => !type && !(/^\{[^}]*\}$/.test(what) && what.slice(1, -1).split(',').every((n) => !n.trim() || n.trim().startsWith('type '))))
  .map(([, , , to]) => file(f, to)).filter((d) => d?.endsWith('.ts'));

const state = path.resolve('src/game/state.ts');
const from = new Map(loads(state).map((d) => [d, state]));
for (const [f] of from) for (const d of loads(f)) if (!from.has(d)) from.set(d, f);
const loop = [];
if (from.has(state)) for (let f = state; loop.length < 20 && !(loop.length && f === state); f = from.get(f)) loop.unshift(path.basename(f));
assert.deepEqual(loop, [], `state.ts loads a file that leads back to it: ${loop.join(' -> ')}`);

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
try {
  const S = await server.ssrLoadModule('/src/game/state.ts');
  const C = await server.ssrLoadModule('/src/game/creatures.ts');
  assert.equal(C.KNOWS_KESTREL, S.TRUSTED_BOND);
  assert.ok(S.TRUSTED_BOND > 0);
  console.log('load order ok');
} finally {
  await server.close();
}