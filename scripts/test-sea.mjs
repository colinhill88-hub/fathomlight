/** The sea recovering: who counts, where they go, the steps, what is kept, old saves. */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const [S, creatures] = await Promise.all(['sea', 'creatures'].map((f) => server.ssrLoadModule(`/src/game/${f}.ts`)));
  const look = { colour: 1, pattern: 0, gen: 2 };
  let id = 1;
  const go = (save, species, stage = 'grown', knows = false) => S.goHome(save, { id: id++, species, stage }, `N${id}`, look, knows);

  // Every kind has exactly one home, and the stretches meet without gaps.
  for (const sp of creatures.SPECIES_ORDER) assert.equal(S.STRETCHES.filter((s) => s.who.includes(sp)).length, 1, sp);
  for (let i = 1; i < S.STRETCHES.length; i++) assert.equal(S.STRETCHES[i].x0, S.STRETCHES[i - 1].x1);
  for (const s of S.STRETCHES) assert.equal(s.at[0], 1, 'the first friend always shows');

  // An old save has no field: everything beyond the reef is faded, the reef never is.
  const save = {};
  assert.equal(S.seaSteps(save), 0);
  assert.equal(S.fadeAt(2000, () => 1), 0);
  assert.equal(S.fadeAt(7700, () => 1), 1);
  assert.ok(Math.abs(S.fadeAt(6800, () => 1) - 1) < 1e-9, 'no clear stripe on a border');
  assert.equal(S.regrowAt(save, 7700), 1);
  assert.equal(S.swimIn(save, 7700), null);

  // Only grown ones count.
  assert.equal(go(save, 'ray', 'egg'), null);
  assert.equal(go(save, 'ray', 'young'), null);
  assert.equal(save.sea, undefined);

  // Three rays bring the meadow back, a step each time.
  for (let n = 1; n <= 3; n++) {
    const said = S.preview(save, { species: 'ray', stage: 'grown' });
    const g = go(save, 'ray');
    assert.deepEqual(g, said, 'the button tells the truth');
    assert.deepEqual([g.stretch.id, g.before, g.after], ['meadow', n - 1, n]);
  }
  assert.equal(S.regrowAt(save, 7700), 0.5);

  // The change waits until Kestrel swims in, and plays once.
  assert.equal(S.shownStep(save, 'meadow'), 0);
  assert.equal(S.swimIn(save, 2000), null);
  const seen = S.swimIn(save, 7700);
  assert.deepEqual([seen.stretch.id, seen.from, seen.to], ['meadow', 0, 3]);
  assert.equal(S.swimIn(save, 7700), null);

  // The forest waits for open water: not the dark tunnel into it, nor the caves beyond.
  const kelp = {};
  go(kelp, 'crab');
  assert.equal(S.swimIn(kelp, 9200), null);
  assert.equal(S.swimIn(kelp, 16500), null);
  assert.equal(S.swimIn(kelp, 10400).stretch.id, 'forest');
  for (const s of S.STRETCHES) assert.ok(s.see[0] >= s.x0 && s.see[1] <= s.x1, s.id);

  // A whole stretch sends its kind on to the shelf, until that is whole too.
  for (let n = 1; n <= 5; n++) assert.equal(go(save, 'ray').stretch.id, 'shelf');
  assert.equal(S.stepOf(save, 'shelf'), 3);
  assert.equal(go(save, 'ray').stretch.id, 'meadow');
  assert.equal(S.preview(save, { species: 'ray', stage: 'grown' }).more, 0);

  // Names: eight kept a stretch, four out, and those that know Kestrel stay.
  const many = {};
  go(many, 'crab', 'grown', true);
  const old = many.sea.friends[0].id;
  for (let i = 0; i < 4; i++) go(many, 'crab');
  many.sea.n.shelf = 5;
  for (let i = 0; i < 20; i++) go(many, 'crab');
  assert.equal(many.sea.friends.filter((f) => f.at === 'forest').length, S.NAMES_KEPT);
  const out = S.friendsOut(many).filter((f) => f.at === 'forest');
  assert.equal(out.length, S.FRIENDS_OUT);
  assert.equal(out[0].id, old, 'an old friend is never dropped');

  // The whole sea can be brought back with the kinds there are.
  const all = {};
  for (let i = 0; i < 40; i++) for (const sp of creatures.SPECIES_ORDER) go(all, sp);
  assert.equal(S.seaSteps(all), S.SEA_STEPS);

  // Letting everyone go is never a dead end: the wild gives a new pair.
  assert.equal(creatures.wildAllowed({ wildCaught: { ray: 9 }, creatures: [], nursery: [] }, 'ray'), true);

  // Saves: a round trip is exact, damage is dropped.
  assert.deepEqual(S.fitSea(JSON.parse(JSON.stringify(all.sea))), all.sea);
  assert.equal(S.fitSea(undefined), undefined);
  assert.deepEqual(S.fitSea({ n: { meadow: -2, forest: 'x', moon: 3, drop: 2.7 }, friends: [null, { id: 1 }] }), { n: { drop: 2 }, shown: {}, friends: [] });

  console.log('sea ok');
} finally {
  await server.close();
}
