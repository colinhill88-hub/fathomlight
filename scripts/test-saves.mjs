/** Save protection: unreadable saves are kept, automatic copies roll, full storage is reported. Run last from test-progression.mjs. */
import assert from 'node:assert/strict';

const KEY = 'fathomlight.save.v1';

export async function runSaveChecks(server) {
  const state = await server.ssrLoadModule('/src/game/state.ts');
  const store = new Map();
  let room = Infinity;
  const size = () => [...store.values()].reduce((n, v) => n + v.length, 0);
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      if (size() - (store.get(k)?.length ?? 0) + v.length > room) throw new Error('QuotaExceededError');
      store.set(k, v);
    },
    removeItem: (k) => store.delete(k),
  };
  try {
    const played = (raw) => JSON.parse(raw).playSeconds;
    const world = (seconds) => Object.assign(state.freshSave(0, 0), { playSeconds: seconds });

    // Nothing stored: a new game, with nothing to protect.
    assert.deepEqual([state.loadSave(0, 0).loaded, state.loadSave(0, 0).unreadable], [false, undefined]);

    // Automatic copies: recent within 10 minutes, older 10 to 70 minutes behind it.
    const s = world(0);
    for (let t = 5; t <= 3 * 3600; t += 5) {
      s.playSeconds = t;
      assert.equal(state.writeSave(s), true);
    }
    const recent = played(store.get('fathomlight.save.recent'));
    const older = played(store.get('fathomlight.save.older'));
    assert.ok(s.playSeconds - recent <= state.RECENT_SECONDS + 5, `recent copy at ${recent}`);
    const gap = recent - older;
    assert.ok(gap >= state.RECENT_SECONDS - 5 && gap <= state.OLDER_SECONDS + state.RECENT_SECONDS + 5, `older copy ${gap} s behind`);
    // The copies are told apart by when they were saved; the loop above ran within one moment.
    for (const [k, at] of [['recent', 2000], ['older', 1000]]) {
      const key = `fathomlight.save.${k}`;
      store.set(key, JSON.stringify({ ...JSON.parse(store.get(key)), savedAt: at }));
    }

    // Every kind of unreadable save: kept as it was, reported, and never written over.
    for (const bad of ['{"v":1,"playSec', JSON.stringify({ ...s, v: 2 }), JSON.stringify({ ...s, pieces: [null] }), 'null']) {
      store.set(KEY, bad);
      const got = state.loadSave(0, 0);
      assert.deepEqual([got.loaded, got.unreadable], [false, true]);
      assert.equal(state.writeSave(got.data), false, 'Autosave is held');
      assert.equal(store.get(KEY), bad, 'The save is untouched');
      assert.equal(state.saveFailed(), false, 'Holding is not a storage fault');
      assert.equal(state.unreadableSave(), bad);
      assert.deepEqual(state.listBackups().map((b) => b.slot), ['recent', 'older'], 'Both copies are offered, newest first');
    }

    // Starting again moves it aside; saving resumes and the old world's copies survive the new game's first minutes.
    const bad = store.get(KEY);
    assert.equal(state.setAsideUnreadable(), true);
    assert.equal(store.get('fathomlight.save.unreadable'), bad);
    const n = world(0);
    for (let t = 5; t < 590; t += 5) {
      n.playSeconds = t;
      assert.equal(state.writeSave(n), true);
    }
    assert.equal(played(store.get('fathomlight.save.recent')), recent);
    for (let t = 590; t < 1900; t += 5) state.writeSave(Object.assign(n, { playSeconds: t }));
    assert.ok(played(store.get('fathomlight.save.older')) >= older, 'The old world stays as the older copy');

    // No room to set it aside: still held, still untouched.
    store.set(KEY, 'x'.repeat(4000));
    assert.equal(state.loadSave(0, 0).unreadable, true);
    store.delete('fathomlight.save.unreadable');
    room = size() + 10;
    assert.equal(state.setAsideUnreadable(), false);
    assert.equal(state.writeSave(n), false);
    assert.equal(store.get(KEY).length, 4000);
    room = Infinity;
    assert.equal(state.setAsideUnreadable(), true);

    // Full storage: the oldest copy gives way first, then the failure is reported, then it clears.
    state.writeSave(n);
    room = size() + 5;
    n.tips = ['y'.repeat(200)];
    assert.equal(state.writeSave(n), true);
    assert.equal(store.has('fathomlight.save.older'), false);
    n.tips = ['y'.repeat(20000)];
    assert.equal(state.writeSave(n), false);
    assert.equal(state.saveFailed(), true);
    assert.equal(JSON.parse(store.get(KEY)).v, 1, 'The last good save is still whole');
    room = Infinity;
    assert.equal(state.writeSave(n), true);
    assert.equal(state.saveFailed(), false);

    // New game keeps the old world as the backup.
    n.tips = ['mine'];
    state.writeSave(n);
    state.clearSave();
    assert.equal(store.has(KEY), false);
    assert.deepEqual(JSON.parse(store.get('fathomlight.save.backup')).tips, ['mine']);

    // Going back: the copy returns, the current save becomes the backup, and saving locks until the reload.
    state.writeSave(world(42));
    assert.equal(state.restoreBackup('backup'), true);
    assert.deepEqual(JSON.parse(store.get(KEY)).tips, ['mine']);
    assert.equal(played(store.get('fathomlight.save.backup')), 42);
    assert.equal(state.writeSave(world(1)), false, 'Locked until the reload');
  } finally {
    delete globalThis.localStorage;
  }
}
