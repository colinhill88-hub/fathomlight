/** Eggs in bottles: the link, who can send, opening once, old saves. */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const [B, state, creatures, collection, achievements] = await Promise.all(['bottle', 'state', 'creatures', 'collection', 'achievements'].map((f) => server.ssrLoadModule(`/src/game/${f}.ts`)));
  const kinds = Object.keys(creatures.SPECIES);
  // Every look of every species survives the trip.
  for (const species of kinds)
    for (let colour = 0; colour < 4; colour++)
      for (let pattern = 0; pattern < 3; pattern++)
        for (let shape = 0; shape < 3; shape++)
          for (const size of [undefined, 'tiny', 'giant']) {
            const b = { id: 0xfedcba98, species, colour, pattern, shape, ...(size ? { size } : {}) };
            assert.deepEqual(B.decodeBottle(B.encodeBottle(b)), b);
          }
  // Links already sent must keep opening: this one is fixed for good.
  const ray = { id: 77, species: 'ray', colour: 3, pattern: 2, shape: 1 };
  const code = B.encodeBottle(ray);
  assert.match(code, /^ExsAAABN/);
  assert.deepEqual(B.decodeBottle(code), ray);
  // Damaged links are refused, not guessed at.
  let caught = 0;
  let tried = 0;
  for (let i = 0; i < 8; i++)
    for (const ch of 'AQgw05_-zZ')
      if (ch !== code[i]) {
        tried++;
        if (!B.decodeBottle(code.slice(0, i) + ch + code.slice(i + 1))) caught++;
      }
  assert.ok(caught / tried > 0.95, `${caught}/${tried}`);
  for (const bad of ['', 'x', code + 'A', code.slice(1), '<script>', 'AAAAAAAAAA', '__________']) assert.equal(B.decodeBottle(bad), null, bad);
  assert.deepEqual(B.bottleCodes('#egg=' + code), [code]);
  assert.deepEqual(B.bottleCodes(`I put an egg in a bottle for you. https://example.test/game/#egg=${code}\nBye`), [code], 'A whole pasted message works');
  assert.deepEqual(B.bottleCodes('#other'), []);
  assert.deepEqual(B.bottleCodes(''), []);
  // New game carries every floating bottle over.
  const two = [ray, { id: 78, species: 'crab', colour: 0, pattern: 1, shape: 0 }];
  assert.deepEqual(B.bottleCodes(B.bottleHash(two)).map(B.decodeBottle), two);

  // Sending: grown and trusting, one bottle each.
  const mine = state.freshSave(0, 0);
  const c = { id: 5, species: 'glowfin', tank: 1, stage: 'grown', growth: 1, fed: 1, comfort: 1, make: 0, bond: 0.2, traits: { colour: 3, pattern: 2, gen: 6, radiant: true, choir: true, heirloom: true, shape: 2, size: 'giant' } };
  mine.creatures.push(c);
  assert.equal(B.bottleFor(mine, c), null, 'It has to trust him');
  c.bond = 0.8;
  const first = B.bottleFor(mine, c);
  assert.deepEqual(B.bottleFor(mine, c), first, 'One creature, one bottle');
  assert.equal(B.bottleFor(mine, { ...c, stage: 'young' }), null);
  const link = B.encodeBottle(first);
  assert.equal(B.bottleArrives(mine, link), 'yours');

  // A friend's new game, with no tank yet.
  const theirs = state.freshSave(0, 0);
  assert.equal(B.openBottle(theirs), null);
  assert.equal(B.bottleArrives(theirs, link), 'floating');
  assert.equal(B.bottleArrives(theirs, link), 'floating');
  assert.equal(theirs.bottles.waiting.length, 1, 'The same link twice is one bottle');
  const egg = B.openBottle(theirs);
  assert.equal(egg.stage, 'egg');
  assert.deepEqual(theirs.gifts, [egg], 'It waits for a tank');
  assert.deepEqual([egg.traits.colour, egg.traits.pattern, egg.traits.shape, egg.traits.size], [3, 2, 2, 'giant']);
  assert.ok(!egg.traits.radiant && !egg.traits.choir && !egg.traits.heirloom, 'What is earned at home stays home');
  // It is not one of their own: no "bred at the base" goal, and the book says where it came from.
  assert.equal(egg.traits.gen, 1);
  assert.ok(!achievements.checkAchievements(theirs).some((a) => a.id === 'first-brood'));
  egg.stage = 'grown';
  collection.record(theirs, egg);
  assert.match(collection.sourceText(theirs.book['glowfin:3:2']), /friend/);
  assert.equal(B.bottleArrives(theirs, link), 'opened');
  assert.equal(theirs.bottles.waiting.length, 0);
  assert.equal(B.bottleArrives(theirs, 'nonsense!!'), 'unreadable');
  const plain = (id) => B.encodeBottle({ id, species: 'crab', colour: 0, pattern: 0, shape: 0 });
  for (let i = 1; i <= B.BOTTLES_WAITING; i++) assert.equal(B.bottleArrives(theirs, plain(1000 + i)), 'floating');
  assert.equal(B.bottleArrives(theirs, plain(2000)), 'full');
  // With a tank built, it goes straight in.
  theirs.pieces.push({ id: 9, kind: 'gtank', gx: 0, gy: 0, rot: 0 });
  assert.equal(B.openBottle(theirs).tank, 9);

  // Saves: a round trip, an old one, and rubbish.
  assert.deepEqual(B.cleanBottles(JSON.parse(JSON.stringify(theirs.bottles))), theirs.bottles);
  assert.equal(B.cleanBottles(undefined), undefined);
  assert.deepEqual(
    B.cleanBottles({ waiting: [null, { id: 3, species: 'shark', colour: 0, pattern: 0, shape: 0 }], opened: ['x', 4], sent: { a: 1, 7: 9, 8: -1 } }),
    { waiting: [], opened: [4], sent: { 7: 9 } },
  );
  console.log('Eggs in bottles: links, sending, opening once and saves passed.');
} finally {
  await server.close();
}
