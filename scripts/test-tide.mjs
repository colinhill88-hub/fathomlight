/** P42, the river mouth: the tide, where it can be walked and swum, what lies in the mud, who settles there, and old saves. */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const load = (f) => server.ssrLoadModule(`/src/${f}.ts`);
  const [Tide, T, S, H, hill, linnea, goals, keep, W, place, state] = await Promise.all(['game/tide', 'game/trip', 'game/sea', 'game/homes', 'game/hill', 'game/linnea', 'game/storygoal', 'game/keepsakes', 'world/terrain', 'world/west', 'game/state'].map(load));
  const { TIDE, TIDE_CYCLE, TIDE_FALL, seaLevel, tidePhase, tideRun } = Tide;
  const { groundY, groundIn, isSolid, waterTop, setWest, PASSAGE, RIVER_BAR, RIVER_POOLS, WORLD_X0, ICE, ice } = W;

  // ---- The tide ----
  assert.equal(seaLevel(0), 0, 'it is high water when the base arrives');
  assert.equal(seaLevel(TIDE.high + TIDE.ebb + 1), TIDE_FALL);
  let last = seaLevel(0);
  for (let t = 0; t <= TIDE_CYCLE * 2; t += 0.25) {
    const y = seaLevel(t);
    assert.ok(y >= 0 && y <= TIDE_FALL && Math.abs(y - last) < 5, `no jump at ${t}`);
    last = y;
    const { phase, left } = tidePhase(t);
    assert.ok(left > 0 && left <= TIDE[phase]);
    if (tideRun(t)) assert.equal(tideRun(t) > 0 ? 'ebb' : 'flood', phase, 'out towards the sea, and back');
    else assert.ok(phase === 'high' || phase === 'low' || left === TIDE[phase]);
  }

  // ---- The save ----
  let id = 1;
  const friend = (save) => S.goHome(save, { id: id++, species: 'ray', stage: 'grown' }, `N${id}`, { colour: 1, pattern: 0, gen: 2 }, false);
  const stored = (n) => ({ scrap: n, copper: n, quartz: n, fibre: n, resin: n, brass: n });
  const save = { stored: stored(40), tips: [], playSeconds: 5000.7, hill: hill.fitHill({ shed: 4, eye: true }) };
  while (!T.readyToSwim(save)) assert.ok(T.feed(save));
  assert.ok(T.setOff(save, 'river'));
  setWest('river');
  assert.deepEqual(save.trip, { at: 'river', river: true, since: 5000 });
  assert.ok(T.beenThere(save, 'river') && !T.beenThere(save, 'ice'));
  assert.equal(seaLevel(T.tideTime(save)), 0);

  // Friends settle there, near water first, and count for nothing at home or under the ice.
  const home = S.seaSteps(save);
  assert.equal(T.tripHint(save), 'river-arrive');
  assert.equal(linnea.linneaPlan(save).spot, 'river');
  const seen = [];
  const finds = [T.mudLeft(save).length];
  for (let n = 1; n <= 6; n++) {
    const g = friend(save);
    seen.push(`${g.stretch.id}${g.after}`);
    assert.equal(T.tripHint(save), 'river-see');
    assert.ok(S.swimIn(save, (g.stretch.see[0] + g.stretch.see[1]) / 2));
    finds.push(T.mudLeft(save).length);
  }
  assert.deepEqual(seen, ['flats1', 'flats2', 'flats3', 'roots1', 'roots2', 'roots3']);
  assert.deepEqual(finds, [3, 5, 7, 9, 9, 9, 9], 'living flats hold more');
  assert.equal(S.seaSteps(save), home);
  assert.ok(!T.iceWhole(save) && !T.songDue(save) && T.grazeDue(save));
  assert.ok(!S.isAwayWater(friend(save).stretch.id), 'once both are whole, they go home as before');
  assert.ok(!keep.KEEPSAKES.find((k) => k.id === 'mini_manatee').earned(save));
  save.trip.grazed = true;
  assert.ok(!T.grazeDue(save) && keep.KEEPSAKES.find((k) => k.id === 'mini_manatee').earned(save));

  // What lies in the mud: raw material only, once each tide.
  const got = [];
  for (const i of T.mudLeft(save)) got.push(T.digMud(save, i));
  assert.equal(got.length, 9);
  assert.ok(got.every((k) => T.FOOD.includes(k)));
  assert.ok(new Set(got).size >= 5, 'a mix');
  assert.equal(T.mudLeft(save).length, 0);
  assert.equal(T.digMud(save, 0), null);
  const mid = T.fitTrip(JSON.parse(JSON.stringify(save.trip)), true);
  assert.deepEqual(mid, save.trip, 'it is all still dug after a reload');
  save.playSeconds += TIDE_CYCLE;
  assert.equal(T.mudLeft(save).length, 9, 'the next tide fills them');
  // One tide's worth never pays for a trip by itself.
  assert.ok(9 * T.MUD_PIECES < T.MEAL / 2);

  // Home again: what it was, and nothing left over that would move the tide.
  assert.ok(T.headHome(save));
  assert.deepEqual(save.trip, { river: true, grazed: true });
  assert.equal(T.digMud(save, 0), null);
  assert.equal(T.fitTrip({ at: 'river' }, false), undefined);
  assert.deepEqual(T.fitTrip({ at: 'river', since: -4, dug: ['x', 1] }, true), { at: 'river', river: true });

  // The goal line has something to say for each hint, and points into this water.
  const away = { trip: { at: 'river', river: true }, tips: [], sea: undefined };
  for (const h of ['arrive', 'friend', 'see', 'more']) {
    const g = goals.goalFor(away, `river-${h}`);
    assert.ok(g?.title, h);
    if (g.x !== undefined) assert.ok(g.x < WORLD_X0, h);
  }

  // ---- The ground ----
  ice.away = true;
  const low = TIDE_FALL;
  assert.ok(!isSolid(PASSAGE.river.out.x, PASSAGE.river.out.y));
  assert.ok(PASSAGE.river.out.y > low + 150, 'he comes out under water at any tide');
  // The mud is dry at low water, and he can swim over it at high.
  let dry = 0;
  for (let x = -9290; x <= -7340; x += 10) {
    const y = groundY(x);
    assert.ok(y > 200, `room to swim at ${x}`);
    if (y < low) dry++;
    // Nothing on the flats is too steep to walk.
    assert.ok(Math.abs(groundY(x + 5) - groundY(x - 5)) / 10 < 6, `walkable at ${x}`);
  }
  assert.ok(dry > 110, `mostly dry: ${dry} of 196`);
  for (const [x, , , deep] of RIVER_POOLS) assert.ok(groundY(x) - low > deep * 0.55, `the pool at ${x} keeps its water`);
  T.MUD_SPOTS.forEach((x, i) => {
    for (const at of [x - 30, x, x + 30]) assert.ok(groundY(at) < low - 6 && groundY(at) > 250, `find ${i} is uncovered`);
    assert.ok(T.MUD_SPOTS.every((o, k) => k === i || Math.abs(o - x) > 70), `find ${i} has room`);
  });
  // The bank of oysters: over it only near high water, and never up it on foot.
  const mid0 = (RIVER_BAR.x0 + RIVER_BAR.x1) / 2;
  assert.ok(groundY(mid0) > 120 && groundY(mid0) < low - 100);
  for (const x of [RIVER_BAR.x0 + 7, RIVER_BAR.x1 - 7]) assert.ok(Math.abs(groundY(x + 3) - groundY(x - 3)) / 6 > 9, 'too steep to climb');
  let over = 0;
  for (let t = 0; t < TIDE_CYCLE; t++) if (groundY(mid0) - seaLevel(t) > 74) over++;
  assert.ok(over > 50 && over < TIDE_CYCLE * 0.6, `open ${over} s of ${TIDE_CYCLE}`);
  // Homes and Linnea keep to water that never runs out.
  for (const s of ['flats', 'roots']) {
    const { x } = H.HOME_SITES[s];
    assert.equal(S.stretchAt(x).id, s);
    assert.ok(Math.abs(groundY(x - 90) - groundY(x + 90)) < 26, `${s} home is level`);
    assert.ok(groundY(x) - low > 380, s);
  }
  const L = linnea.LINNEA_SPOTS.river;
  assert.ok(groundY(L.x) - L.lift - low > 120, 'Linnea stays under');
  // The surface moves only here.
  place.west.level = 200;
  assert.equal(waterTop(-7000), 200);
  assert.equal(waterTop(500), 0);

  // ---- One place at a time ----
  const river = groundY(-7420);
  assert.equal(groundIn('river', -7420), river);
  setWest('ice');
  assert.equal(place.west.level, 0);
  assert.notEqual(groundY(-7420), river, 'the old ground is forgotten');
  assert.equal(groundIn('ice', -7420), groundY(-7420));
  assert.equal(groundIn('river', -7420), river);
  assert.equal(groundIn(null, 900), groundY(900));
  assert.equal(S.stretchAt(-7420).id, 'thin');
  assert.ok(isSolid(-7000, 60) && ICE.x0 < -13000, 'the ice has its roof back');
  setWest('river');
  assert.equal(S.stretchAt(-7420).id, 'flats');
  setWest('ice');
  ice.away = false;
  assert.ok(state.loadSave, 'the rules load beside the save');
  console.log('tide: ok');
} finally {
  await server.close();
}
