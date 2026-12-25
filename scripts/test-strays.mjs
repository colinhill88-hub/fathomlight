/** P43, the strays at the river mouth: where they lie, where they want to go, whether there is time, and what they give back. */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const load = (f) => server.ssrLoadModule(`/src/${f}.ts`);
  const [Tide, T, St, W, B] = await Promise.all(['game/tide', 'game/trip', 'game/strays', 'world/terrain', 'game/magboots'].map(load));
  const { TIDE, TIDE_CYCLE, TIDE_FALL, seaLevel } = Tide;
  const { groundIn, RIVER_BAR, RIVER_POOLS } = W;
  const { STRAYS } = St;
  const bed = (x) => groundIn('river', x);
  assert.equal(STRAYS.length, T.STRAY_COUNT);

  STRAYS.forEach((s) => {
    // Its puddle is dry land at low water and under the sea at high.
    for (const x of [s.at - 50, s.at, s.at + 50]) assert.ok(bed(x) < TIDE_FALL - 10 && bed(x) > 250, `${s.id} lies on the flat`);
    // The water it wants is there even then, and it does not lie in it already.
    assert.ok(!St.wantsIt(s, s.at));
    const mid = (s.to[0] + s.to[1]) / 2;
    assert.ok(bed(mid) - TIDE_FALL > 90, `${s.id} has water to go to`);
    assert.equal(St.looks(s, s.at), Math.sign(mid - s.at));
    // The bank is never in the way: it cannot be climbed at low water.
    const [a, b] = [Math.min(s.at, mid), Math.max(s.at, mid)];
    assert.ok(b < RIVER_BAR.x0 || a > RIVER_BAR.x1, `${s.id} is on the right side of the bank`);
    // There is time for it: walking all the way takes less than the mud stays dry, with some to spare for getting there.
    let dry = 0;
    for (let t = 0; t < TIDE_CYCLE; t += 0.5) if (seaLevel(t) > bed(s.at) + 5) dry += 0.5;
    const edge = mid > s.at ? s.to[0] : s.to[1];
    const walk = Math.abs(edge - s.at) / B.ASHORE.walk;
    assert.ok(dry >= TIDE.low && walk < dry * 0.5, `${s.id}: ${walk.toFixed(0)} s of ${dry} s`);
  });
  // Out of every pool on foot, at low water, without a hop: up both sides, but never up the bank.
  W.setWest('river');
  W.ice.away = true;
  const solid = (x, y) => y >= bed(x);
  const walk = (x, dir, seconds) => {
    const b = { x, y: bed(x) - B.MAG.foot, vx: 0, vy: 0, onFloor: true };
    for (let t = 0; t < seconds; t += 1 / 60) B.magStep(b, dir, false, 1 / 60, solid, true);
    return b.x;
  };
  for (const [x, half] of RIVER_POOLS)
    for (const dir of [-1, 1]) {
      let edge = x;
      while (bed(edge) > TIDE_FALL + 60) edge += dir;
      assert.ok((walk(edge, dir, 3) - x) * dir > half, `up the side of the pool at ${x}`);
    }
  assert.ok(walk(RIVER_BAR.x1 + 60, -1, 4) > RIVER_BAR.x1 - 30 && walk(RIVER_BAR.x0 - 60, 1, 4) < RIVER_BAR.x0 + 30, 'the bank still stops him');

  // The first three each get a pool of their own.
  const pools = STRAYS.slice(0, 3).map((s) => RIVER_POOLS.findIndex(([x]) => St.wantsIt(s, x)));
  assert.ok(new Set(pools).size === 3 && !pools.includes(-1));

  // ---- One after the other, and only there ----
  const save = { stored: { scrap: 90, copper: 90, quartz: 4, fibre: 90, resin: 90, brass: 90 }, bag: {}, playSeconds: 1000, tips: [], trip: { at: 'river', river: true, since: 900 } };
  assert.equal(St.strayNow({ ...save, trip: { river: true } }), null);
  assert.equal(St.strayNow({ ...save, trip: { at: 'ice' } }), null);
  const ringed = () => T.MUD_SPOTS.filter((_, i) => T.tended(save, i)).length;
  const seen = [ringed()];
  for (const s of STRAYS) {
    assert.equal(St.strayNow(save), s);
    assert.equal(St.bringHome(save, s.at), null, 'not back on the mud');
    assert.equal(St.bringHome(save, (s.to[0] + s.to[1]) / 2), s);
    seen.push(ringed());
  }
  assert.deepEqual(seen, [0, 3, 6, 9, 9]);
  assert.ok(St.strayNow(save) === null && St.hatchlingStays(save));

  // They find what the base has least of, still raw material, and one tide of it is still well short of a meal.
  assert.equal(T.mudHolds(save, 0), 'quartz');
  save.stored.resin = 1;
  assert.equal(T.mudHolds(save, 4), 'resin');
  assert.ok(T.FOOD.includes(T.mudHolds(save, 8)));
  save.bag.resin = 50;
  assert.equal(T.mudHolds(save, 4), 'quartz', 'what he carries counts too');
  assert.ok(T.MUD_SPOTS.reduce((n, _, i) => n + T.mudPieces(save, i), 0) < T.MEAL * 0.7);

  // Kept through a reload and the way home; odd values are dropped.
  assert.equal(T.fitTrip(JSON.parse(JSON.stringify(save.trip)), true).strays, 4);
  assert.ok(T.headHome(save) && St.hatchlingStays(save));
  assert.equal(T.fitTrip({ river: true, strays: 99 }, true).strays, 4);
  for (const bad of [-1, 1.5, 'x', null]) assert.equal(T.fitTrip({ river: true, strays: bad }, true).strays, undefined);
  console.log('strays: ok');
} finally {
  await server.close();
}
