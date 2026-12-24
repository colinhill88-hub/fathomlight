/** Homes for friends (P38): when one can stand, what it takes, who works from it, what it sends, old saves. */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const [H, S, state, home, factory, T] = await Promise.all(
    ['game/homes', 'game/sea', 'game/state', 'game/homecoming', 'game/factory', 'world/terrain'].map((f) => server.ssrLoadModule(`/src/${f}.ts`)),
  );
  const empty = () => Object.fromEntries(state.MATERIAL_ORDER.map((k) => [k, 0]));
  const fresh = () => ({ bag: empty(), stored: empty(), tips: [], playSeconds: 5000 });
  let id = 1;
  const go = (save, species, knows = false) => S.goHome(save, { id: id++, species, stage: 'grown' }, `N${id}`, { colour: 1, pattern: 0, gen: 2 }, knows);
  const makes = (s) => ({ ray: 'copper', glowfin: 'quartz', puffcap: 'fibre' })[s];
  const lots = () => 99;

  // Every stretch has a level site in its open water, and asks for pressed plate and at most two other things.
  for (const s of S.STRETCHES) {
    const site = H.HOME_SITES[s.id];
    assert.ok(site.x > s.see[0] && site.x < s.see[1], `${s.id} stands where it is seen`);
    const ground = [-90, -45, 0, 45, 90].map((d) => T.groundY(site.x + d));
    assert.ok(Math.max(...ground) - Math.min(...ground) < 40, `${s.id} is level`);
    const kinds = Object.keys(site.parts);
    assert.ok(site.parts.plate > 0 && kinds.length <= 3, s.id);
  }
  // The first two can be built before KS-1 opens glass, and weave waits for the last ones.
  for (const at of ['drop', 'meadow']) assert.ok(!('glass' in H.HOME_SITES[at].parts) && !('weave' in H.HOME_SITES[at].parts), at);
  assert.ok(factory.PRESS_RECIPES.glass && !('weave' in H.HOME_SITES.forest.parts));

  // Grey water: nothing to build, and nothing leaves the bag.
  const save = fresh();
  save.bag.plate = 10;
  assert.equal(H.homeOpen(save, 'meadow'), false);
  assert.deepEqual(H.giveParts(save, 'meadow'), { moved: 0, done: false });
  assert.equal(save.bag.plate, 10);

  // One friend home, but he has not seen the change yet; then he has.
  go(save, 'ray');
  assert.equal(H.homeOpen(save, 'meadow'), false);
  S.swimIn(save, 7700);
  assert.equal(H.homeOpen(save, 'meadow'), true);

  // Parts go over in as many trips as he likes, never more than it needs.
  save.bag = { ...empty(), plate: 5, scrap: 3 };
  assert.deepEqual(H.giveParts(save, 'meadow'), { moved: 5, done: false });
  assert.deepEqual([save.bag.plate, save.bag.scrap], [0, 3]);
  assert.equal(H.partsText(H.partsLeft(save, 'meadow')), '3 hull plating and 6 copper nodules');
  assert.ok(Math.abs(H.homeShare(save, 'meadow') - 5 / 14) < 1e-9);
  assert.deepEqual(H.tickHomes(save, 9999, lots, makes), [], 'half a home sends nothing');
  save.bag = { ...empty(), plate: 9, copper: 7 };
  assert.deepEqual(H.giveParts(save, 'meadow'), { moved: 9, done: true });
  assert.deepEqual([save.bag.plate, save.bag.copper], [6, 1]);
  assert.equal(H.homeShare(save, 'meadow'), 1);
  assert.deepEqual(H.giveParts(save, 'meadow'), { moved: 0, done: false }, 'built once');

  // One friend sends one piece of its own material every HOME_SECONDS; one that knows him is faster.
  assert.equal(H.tickHomes(save, H.HOME_SECONDS - 1, lots, makes).length, 0);
  assert.equal(H.tickHomes(save, 2, lots, makes)[0].item, 'copper');
  assert.equal(save.stored.copper, 1);
  const slow = H.homeRate(save, 'meadow');
  go(save, 'ray', true);
  assert.equal(H.homeRate(save, 'meadow'), slow * 2.5);

  // Full storage: they wait, and nothing piles up behind the door.
  const held = save.stored.copper;
  assert.equal(H.tickHomes(save, 99999, () => 0, makes).length, 0);
  assert.equal(save.stored.copper, held);
  assert.equal(H.tickHomes(save, 0.001, lots, makes).length, 1);

  // Mixed company takes turns, and a full bay does not stop the others.
  const mix = fresh();
  go(mix, 'glowfin');
  go(mix, 'puffcap');
  S.swimIn(mix, 5600);
  mix.bag = { ...empty(), plate: 6, fibre: 8 };
  assert.ok(H.giveParts(mix, 'drop').done);
  const sent = H.tickHomes(mix, H.HOME_SECONDS * 2, lots, makes).map((s) => s.item).sort();
  assert.deepEqual(sent, ['fibre', 'fibre', 'quartz', 'quartz']);
  assert.ok(H.tickHomes(mix, H.HOME_SECONDS * 2, (k) => (k === 'quartz' ? 0 : 9), makes).every((s) => s.item === 'fibre'));
  // No more than HOME_BEDS work, however many live there.
  for (let i = 0; i < 12; i++) mix.sea.friends.push({ ...mix.sea.friends[0], id: 900 + i });
  assert.equal(H.residents(mix, 'drop').length, H.HOME_BEDS);

  // The button that lets one go says a home is waiting, and only when it is.
  const c = { species: 'ray', stage: 'grown', bond: 9 };
  assert.ok(S.farewell(save, c, 'Moss', true, false).some((l) => l.includes('A home is waiting')));
  assert.ok(!S.farewell(fresh(), c, 'Moss', true, false).some((l) => l.includes('A home is waiting')));

  // The report on coming home counts what they sent, even when the base made nothing.
  const back = { ...fresh(), pieces: [], diveOutput: { seconds: 400, made: {}, sea: 7 } };
  assert.ok(home.homecoming(back).includes('7 pieces sent home by friends'));

  // Saved and read back whole; oddities are dropped; a save from before has none.
  const kept = S.fitSea(JSON.parse(JSON.stringify(save.sea)));
  assert.equal(kept.homes.meadow.done, true);
  assert.equal(S.fitSea({ n: { meadow: 1 }, shown: { meadow: 1 }, friends: [] }).homes, undefined);
  const odd = S.fitSea({ n: {}, shown: {}, friends: [], homes: { meadow: { given: { plate: -4, copper: 2 }, t: 7, n: 'x' }, moon: { done: true } } });
  assert.deepEqual(odd.homes, { meadow: { given: { copper: 2 } } });
  console.log('homes: ok');
} finally {
  await server.close();
}
