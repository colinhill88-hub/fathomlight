// P33b: the hill the base stands on. Its steps fit the build grid, older bases move onto it whole, and the
// save from before is kept. Run on its own: node scripts/test-hill.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

export async function runHillChecks(server) {
  const [B, T, state, hill, sea] = await Promise.all(['/src/game/base.ts', '/src/world/terrain.ts', '/src/game/state.ts', '/src/game/hill.ts', '/src/game/sea.ts'].map((f) => server.ssrLoadModule(f)));
  const rock = (gx) => {
    let n = 0;
    while (n < B.GRID_ROWS && !B.cellOpen(gx, n)) n++;
    return n;
  };
  const heights = Array.from({ length: B.GRID_COLS }, (_, gx) => rock(gx));

  // The hill: a wide flat top, never more than one row up or down at a time, with sand at both ends.
  assert.deepEqual(heights.slice(20, 31), Array(11).fill(5), 'eleven flat columns on top');
  for (let gx = 12; gx < 37; gx++) assert.ok(Math.abs(heights[gx + 1] - heights[gx]) <= 1, `one row at a time at ${gx}`);
  assert.deepEqual([heights[10], heights[11], heights[43]], [1, 1, 1], 'loose sand past the tail and the head');
  assert.ok(B.OPEN_CELLS >= 400, 'more room than the old floor had');
  // Nothing is built in front of the head, and there is room above it.
  for (let gx = 37; gx < 41; gx++) assert.equal(heights[gx], 4, `the head fills column ${gx}`);
  assert.equal(B.cellOpen(40, 4), true);
  // What lies in the basin is on the ground, not in it.
  assert.equal(T.isSolid(T.WALL_NOOK.x, T.groundY(T.WALL_NOOK.x) - 20), false);
  assert.ok(Math.abs(T.groundY(T.WALL_NOOK.x) - T.WALL_NOOK.y) < 12, 'the nook is on its ledge');

  // Older bases move as one piece.
  const row = (x0, n, gy) => Array.from({ length: n }, (_, i) => ({ kind: 'turbine', gx: x0 + i, gy, rot: 0 }));
  for (const [name, base] of [['the old floor', row(24, 10, 3)], ['with a wing on the old steps', [...row(24, 10, 3), ...row(24, 14, 5)]], ['tall', [...row(24, 10, 3), ...row(26, 6, 9)]]]) {
    const move = B.settleShift(base);
    assert.ok(move, name);
    const after = base.map((p) => ({ ...p, gx: p.gx + move.dx, gy: p.gy + move.dy }));
    assert.ok(after.every((p) => B.cellOpen(p.gx, p.gy)), `${name}: nothing in rock`);
    assert.ok(after.some((p) => B.onSeabed(p.gx, p.gy)), `${name}: it stands on something`);
  }
  assert.deepEqual(B.settleShift(row(48, 8, 11)), { dx: 0, dy: 0 }, 'a base on the shelf stays where it is');
  assert.deepEqual(B.settleShift([]), { dx: 0, dy: 0 });

  // The save from before is kept as it was, offered in the menu, and never replaced by a newer one.
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  try {
    const old = state.freshSave(0, 0);
    assert.equal(old.site, 3, 'a new game starts on the hill');
    old.site = 2;
    old.savedAt = 5;
    old.pieces = [{ id: 1, kind: 'dome', gx: 24, gy: 3, rot: 0 }];
    const raw = JSON.stringify(old);
    store.set('fathomlight.save.v1', raw);
    const { data } = state.loadSave(0, 0);
    assert.equal(store.get('fathomlight.save.before-hill'), raw);
    assert.ok(state.listBackups().some((b) => b.slot === 'ground'));
    data.site = 3;
    state.writeSave(data);
    state.loadSave(0, 0);
    assert.equal(store.get('fathomlight.save.before-hill'), raw, 'a save already on the hill leaves the copy alone');
    assert.equal(state.restoreBackup('ground'), true);
    assert.equal(store.get('fathomlight.save.v1'), raw);
  } finally {
    delete globalThis.localStorage;
  }
  // The hill loosens as the sea recovers: one stage at a time, only with Kestrel there, and the eye last.
  {
    const s = state.freshSave(0, 0);
    /** Give the sea this many steps, filling one stretch after another. */
    const recover = (steps) => {
      s.sea = { n: {}, shown: {}, friends: [] };
      for (const x of sea.STRETCHES) {
        const k = Math.min(sea.STEPS, steps);
        s.sea.n[x.id] = k ? x.at[k - 1] : 0;
        s.sea.shown[x.id] = k;
        steps -= k;
      }
    };
    recover(0);
    assert.equal(hill.stir(s, true, true), null, 'nothing moves under a faded sea');
    assert.equal(hill.rockScan(s), 'warmrock');
    s.scans.push('warmrock');
    assert.equal(hill.rockScan(s), null, 'the second reading waits');
    recover(sea.SEA_STEPS);
    assert.equal(hill.stir(s, false, false), null, 'it waits for Kestrel');
    for (let i = 1; i <= hill.SHED_AT.length; i++) {
      assert.equal(hill.stir(s, true, true), 'shed');
      assert.equal(hill.shedSeen(s), i);
    }
    assert.equal(hill.stir(s, true, false), null, 'the eye opens only when he is close');
    assert.equal(hill.rockScan(s), 'notrock');
    recover(hill.EYE_AT - 1);
    assert.equal(hill.stir(s, true, true), null, 'not before enough of the sea is back');
    recover(hill.EYE_AT);
    // P47: its trips belong to the ship's story, so it sleeps until the Choir has been heard.
    assert.equal(hill.stir(s, true, true), null, 'not before first contact');
    s.sanctum.contact = true;
    assert.equal(hill.stir(s, true, true), 'eye');
    assert.equal(hill.stir(s, true, true), null, 'once');
    s.scans.push('notrock');
    assert.equal(hill.rockScan(s), 'sleeper');
    assert.ok(hill.EYE_AT < sea.SEA_STEPS, 'it does not need every stretch whole');
    // Saves keep it, and nonsense is dropped.
    assert.deepEqual(hill.fitHill(JSON.parse(JSON.stringify(s.hill))), { shed: 4, eye: true });
    assert.deepEqual(hill.fitHill({ shed: 99 }), { shed: 4 });
    for (const bad of [undefined, null, 'x', {}, { shed: -2 }, { shed: 'a' }]) assert.equal(hill.fitHill(bad), undefined);
  }
  console.log('Hill checks passed');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom' });
  try {
    await runHillChecks(server);
  } finally {
    await server.close();
  }
}
