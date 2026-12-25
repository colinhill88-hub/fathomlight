/** P40, the giant's first trip: what it eats, where it may go, who settles there, the ice itself, and old saves. */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const load = (f) => server.ssrLoadModule(`/src/${f}.ts`);
  const [F, T, S, H, hill, linnea, goals, keep, W] = await Promise.all(['game/factory', 'game/trip', 'game/sea', 'game/homes', 'game/hill', 'game/linnea', 'game/storygoal', 'game/keepsakes', 'world/terrain'].map(load));
  const stored = (n) => ({ scrap: n, copper: n, quartz: n, fibre: n, resin: n, brass: n, moss: n, bloom: n, ore: n });
  const look = { colour: 1, pattern: 0, gen: 2 };
  let id = 1;
  const friend = (save, species = 'ray') => S.goHome(save, { id: id++, species, stage: 'grown' }, `N${id}`, look, false);
  const awake = () => ({ stored: stored(40), tips: [], hill: hill.fitHill({ shed: 4, eye: true }) });

  // Asleep, it neither eats nor swims.
  const early = { stored: stored(99), tips: [] };
  assert.equal(T.feed(early), 0);
  assert.equal(T.setOff(early, 'ice'), false);
  assert.equal(early.trip, undefined);

  const save = awake();
  assert.ok(hill.eyeOpen(save), 'the test save has an open eye');

  // It eats from the biggest piles, never the last of anything, and never what the press makes.
  assert.equal(T.setOff(save, 'ice'), false, 'not on an empty stomach');
  const before = Object.values(save.stored).reduce((a, b) => a + b, 0);
  let took = 0;
  for (let i = 0; i < 9; i++) took += T.feed(save);
  assert.equal(took, T.MEAL);
  assert.equal(before - Object.values(save.stored).reduce((a, b) => a + b, 0), T.MEAL);
  for (const k of T.FOOD) assert.ok(save.stored[k] >= T.KEEP_BACK, k);
  // P53: what the lines leave on the shelves by themselves is a first meal and a snack, with every pile still there.
  const shelves = { ...save, trip: undefined, stored: stored(F.RAW_STOCK) };
  assert.ok(T.spareCount(shelves) >= T.MEAL + T.SNACK, `${T.spareCount(shelves)} spare on full shelves`);
  const heaps = { ...save, trip: undefined, stored: { ...stored(T.KEEP_BACK), moss: 45, ore: 45, bloom: 45 } };
  let ate = 0;
  for (let i = 0; i < 9; i++) ate += T.feed(heaps);
  assert.equal(ate, T.MEAL, 'pods full of moss, ore and bloom are a meal');
  const poor = { ...save, trip: undefined, stored: stored(T.KEEP_BACK) };
  assert.equal(T.feed(poor), 0);

  // Out for a meal, home for nothing.
  assert.ok(T.setOff(save, 'ice'));
  assert.ok(T.isAway(save));
  assert.equal(T.fed(save), 0);
  assert.equal(T.feed(save), 0, 'it does not eat on holiday');
  assert.equal(T.setOff(save, 'river'), false, 'one place at a time');

  // P53: back to a place it knows for nothing, a snack for each new one, and nothing at all once it knows them all.
  {
    const s = awake();
    assert.equal(T.mealFor(s), T.MEAL);
    assert.ok(!T.readyToSwim(s) && T.PLACES.every((p) => T.wantsFor(s, p) === T.MEAL));
    // An older save that had fed it for a second trip keeps what it ate, for the next two places.
    s.trip = T.fitTrip({ been: true, fed: T.MEAL }, true);
    assert.ok(T.PLACES.every((p) => T.canSwim(s, p)));
    assert.ok(T.setOff(s, 'river') && T.headHome(s));
    assert.equal(s.trip.fed, T.MEAL - T.SNACK);
    delete s.trip.fed;
    assert.equal(T.mealFor(s), T.SNACK);
    assert.ok(T.readyToSwim(s) && T.hungry(s), 'it would go back where it has been, and still eat for somewhere new');
    assert.equal(T.setOff(s, 'village'), false, 'not to a new place on an empty stomach');
    assert.equal(T.feed(s, 5), 5);
    assert.ok(T.setOff(s, 'ice') && T.headHome(s), 'a place it knows costs nothing');
    assert.equal(T.wantsFor(s, 'village'), T.SNACK - 5, 'and what it has eaten still counts');
    assert.equal(T.feed(s, 99), T.SNACK - 5, 'it takes no more than it wants');
    assert.ok(T.setOff(s, 'village') && T.headHome(s));
    const kept = JSON.stringify(s.stored);
    for (const p of T.PLACES) assert.ok(!T.wantsFor(s, p) && T.setOff(s, p) && T.headHome(s), p);
    assert.equal(T.feed(s), 0);
    assert.equal(JSON.stringify(s.stored), kept);
  }

  // Friends let go now settle under the ice, and count for nothing at home.
  const home = S.seaSteps(save);
  assert.deepEqual(T.holesOpen(save), [true, false, false, false, false]);
  assert.equal(T.tripHint(save), 'ice-arrive');
  const seen = [];
  for (let n = 1; n <= 6; n++) {
    const said = S.preview(save, { species: 'crab', stage: 'grown' });
    const g = friend(save, 'crab');
    assert.deepEqual(g, said);
    seen.push(`${g.stretch.id}${g.after}`);
    assert.equal(T.tripHint(save), 'ice-see');
    // No hole opens before he has swum in and seen it.
    const [a, b] = g.stretch.see;
    const holes = T.holesOpen(save).filter(Boolean).length;
    assert.ok(S.swimIn(save, (a + b) / 2));
    assert.ok(T.holesOpen(save).filter(Boolean).length >= holes);
  }
  assert.deepEqual(seen, ['thin1', 'thin2', 'thin3', 'old1', 'old2', 'old3']);
  assert.deepEqual(T.holesOpen(save), [true, true, true, true, true]);
  assert.equal(S.seaSteps(save), home, 'the home sea is untouched');
  assert.ok(!S.isAwayWater(friend(save, 'crab').stretch.id), 'once both are whole, they go home as before');
  assert.ok(T.songDue(save));
  save.trip.sung = true;
  assert.ok(!T.songDue(save));
  assert.ok(keep.KEEPSAKES.find((k) => k.id === 'mini_whale').earned(save));
  assert.ok(T.headHome(save));
  assert.ok(!T.isAway(save) && save.trip.been && save.trip.sung);
  assert.equal(T.headHome(save), false);

  // Linnea is there, and the goal line has something to say for each hint.
  const away = { trip: { at: 'ice', been: true }, tips: [], sea: undefined };
  assert.equal(linnea.linneaPlan(away).spot, 'ice');
  assert.ok(linnea.LINNEA_SPOTS.ice.x < W.WORLD_X0);
  for (const h of ['ice-arrive', 'ice-friend', 'ice-see', 'ice-more']) {
    const g = goals.goalFor(away, h);
    assert.ok(g?.title, h);
    if (g.x !== undefined) assert.ok(g.x < W.WORLD_X0, h);
  }

  // Saves: old ones have no trip, odd ones are repaired, and a sleeper is never away.
  assert.equal(T.fitTrip(undefined, true), undefined);
  assert.equal(T.fitTrip('x', true), undefined);
  assert.equal(T.fitTrip({ at: 'ice' }, false), undefined);
  assert.deepEqual(T.fitTrip({ at: 'moon', fed: 1e9, sung: 'yes' }, true), { fed: T.MEAL });
  assert.deepEqual(T.fitTrip({ at: 'ice', fed: NaN }, true), { at: 'ice', been: true });
  assert.deepEqual(T.fitTrip(JSON.parse(JSON.stringify(save.trip)), true), save.trip);

  // ---- The ice itself ----
  const { ICE, ICE_HOLES, HOLE_HALF, PASSAGE, PACK, isSolid, iceRoof, groundY, ice, WORLD_X0 } = W;
  assert.equal(ICE_HOLES.length, T.HOLE_RULES.length);
  /** Everywhere a body this big can get to from a point, on a 20 px grid. */
  const flood = (from, r, x0, x1) => {
    const C = 20, cols = Math.ceil((x1 - x0) / C), rows = 130, been = new Uint8Array(cols * rows);
    const free = (i, j) => { const x = x0 + i * C, y = j * C; for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (y + b > 0 && isSolid(x + a, y + b)) return false; return true; };
    const s = Math.round((from.x - x0) / C) + Math.round(from.y / C) * cols, stack = [s];
    been[s] = 1;
    while (stack.length) {
      const k = stack.pop(), i = k % cols, j = (k - i) / cols;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const p = i + a, q = j + b, n = p + q * cols; if (p >= 0 && q >= 0 && p < cols && q < rows && !been[n] && free(p, q)) { been[n] = 1; stack.push(n); } }
    }
    return (x, y) => !!been[Math.round((x - x0) / C) + Math.round(y / C) * cols];
  };
  ice.away = true;
  for (const [who, r] of [['Kestrel', 26], ['KS-1', 62]]) {
    ice.open = [true, true, true, true, true];
    const all = flood(PASSAGE.ice.out, r, ICE.x0 - 200, WORLD_X0);
    ICE_HOLES.forEach((x, i) => assert.ok(all(x, 20), `${who} can come up at hole ${i}`));
    for (const s of ['thin', 'old']) assert.ok(all(H.HOME_SITES[s].x, groundY(H.HOME_SITES[s].x) - 120), `${who} reaches the ${s} home`);
    ice.open = [true, false, false, false, false];
    const few = flood(PASSAGE.ice.out, r, ICE.x0 - 200, WORLD_X0);
    ICE_HOLES.forEach((x, i) => assert.equal(few(x, 20), i === 0, `${who}, hole ${i}`));
    // Nobody swims through the rock between the two waters, or out past the ends.
    assert.ok(!all(-5640, 1030) && !all(ICE.x0 - 20, 1000));
  }
  // There is water between the ice and the floor everywhere, and room to swim in it.
  for (let x = ICE.x0 + 260; x < ICE.x1 - 260; x += 20) assert.ok(groundY(x) - iceRoof(x) > 420, `room at ${x}: ${groundY(x) - iceRoof(x)}`);
  // Homes stand on level ground, away from a hole, inside their own water.
  for (const s of ['thin', 'old']) {
    const { x } = H.HOME_SITES[s];
    assert.equal(S.stretchAt(x).id, s);
    assert.ok(Math.abs(groundY(x - 90) - groundY(x + 90)) < 26, `${s} home is level`);
    assert.ok(ICE_HOLES.every((h) => Math.abs(h - x) > 450), s);
  }
  // Both ends of the passage are open water, and the pack ice stands only while the base is away.
  for (const p of [PASSAGE.home.out, PASSAGE.ice.out]) assert.ok(!isSolid(p.x, p.y), JSON.stringify(p));
  const wall = (PACK.x0 + PACK.x1) / 2;
  assert.ok(isSolid(wall, 300));
  ice.away = false;
  assert.ok(!isSolid(wall, 300));
  ice.open = [true, false, false, false, false];
  console.log('trip: ok');
} finally {
  await server.close();
}
