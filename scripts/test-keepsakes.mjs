/** Crew Quarters keepsakes: earned by deeds, once each. Run: node scripts/test-keepsakes.mjs */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export async function runKeepsakeChecks(server) {
  const [state, K] = await Promise.all(['state', 'keepsakes'].map((id) => server.ssrLoadModule(`/src/game/${id}.ts`)));
  const fresh = () => state.freshSave(0, 0);
  const ids = (list) => list.map((k) => k.id);

  assert.equal(K.KEEPSAKES.length, 14);
  assert.equal(new Set(ids(K.KEEPSAKES)).size, 14);
  assert.deepEqual(K.earnKeepsakes(fresh()), [], 'A new game has earned nothing');

  // Each deed earns its own, once.
  const deeds = {
    beacon_lamp: (s) => s.pieces.push({ id: 1, kind: 'bedroom', gx: 0, gy: 0, rot: 0 }),
    mini_anchor: (s) => s.tips.push(K.INSIDE_CORVINA),
    mini_buoy: (s) => (s.orders = { offer: [], done: 1, nextId: 3 }),
    mini_sled: (s) => s.finds.push('recorder'),
    mini_fulmar: (s) => (s.fulmar.open = true),
    mini_whale: (s) => (s.trip = { been: true, sung: true }),
    mini_manatee: (s) => (s.trip = { ...s.trip, river: true, grazed: true }),
    mini_octopus: (s) => (s.trip = { ...s.trip, village: true, tag: 3, bell: true }),
    fig_spider: (s) => (s.defeatedFoes = ['spider']),
  };
  for (const [id, deed] of Object.entries(deeds)) {
    const s = fresh();
    deed(s);
    assert.deepEqual(ids(K.earnKeepsakes(s)), [id], id);
    assert.deepEqual(s.roomDecor, [id]);
    assert.deepEqual(K.earnKeepsakes(s), [], `${id} is given once`);
  }
  const building = fresh();
  building.pieces.push({ id: 1, kind: 'bedroom', gx: 0, gy: 0, rot: 0, progress: .5 });
  assert.deepEqual(K.earnKeepsakes(building), [], 'Unfinished Crew Quarters earn nothing');
  const mender = fresh();
  mender.helpers = { list: [{ id: 1, kind: 'tick', name: 'Pip', from: 'Corvina' }], nextId: 2 };
  assert.deepEqual(ids(K.earnKeepsakes(mender)), ['fig_tick'], 'A mended machine counts');

  // An older save gets everything it has done in one go, keeps what it bought, and says it in one short line.
  const old = fresh();
  old.roomDecor = ['fig_spider'];
  for (const deed of Object.values(deeds)) deed(old);
  old.sub = { ...(old.sub ?? {}), stage: 'built' };
  const got = K.earnKeepsakes(old);
  assert.deepEqual(ids(got).sort(), ['beacon_lamp', 'mini_anchor', 'mini_buoy', 'mini_fulmar', 'mini_manatee', 'mini_octopus', 'mini_sled', 'mini_sub', 'mini_whale']);
  assert.equal(old.roomDecor.length, 10);
  assert.equal(K.keepsakeLine(got), '9 keepsakes for your quarters, for all you have done');
  assert.equal(K.keepsakeLine(got.slice(0, 1)), `A keepsake for your quarters: ${got[0].name}`);
  assert.match(K.keepsakeLine(got.slice(0, 2)), /^Keepsakes for your quarters: .+, .+$/);
  assert.deepEqual(K.earnKeepsakes(old), []);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom' });
  try {
    await runKeepsakeChecks(server);
    console.log('Keepsake checks passed.');
  } finally {
    await server.close();
  }
}
