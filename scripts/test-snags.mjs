// Everyday snags (P52): a room short of power and a courting pair that waits each say so, and what they offer cures it.
// Run with node scripts/test-snags.mjs. No browser, real saves or graphics context.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' });
try {
  const load = (f) => server.ssrLoadModule(`/src/game/${f}.ts`);
  const [S, B, P, C, M] = await Promise.all(['state', 'base', 'power', 'creatures', 'mates'].map(load));

  // ---- Power ----
  /** A dome with turbines on its left, and a shaft of junctions on its right with rooms on both sides. */
  const base = (turbines, rooms) => {
    const save = S.freshSave(0, 0);
    const put = (kind, gx, gy) => {
      const p = { id: save.nextPieceId++, kind, gx, gy, rot: 0 };
      const why = new B.BaseLayout(save.pieces).check(p);
      assert.equal(why, null, `${kind} at ${gx},${gy}`);
      save.pieces.push(p);
    };
    put('dome', 24, 5);
    for (let i = 0; i < turbines; i++) put('turbine', 23 - i, 5);
    let y = 4;
    while (rooms.length) {
      put('junction', 26, ++y);
      put(rooms.shift(), 27, y);
      if (y > 6 && rooms.length) put(rooms.shift(), 24, y);
    }
    for (const k of S.MATERIAL_ORDER) save.stored[k] = 50;
    return { save, layout: new B.BaseLayout(save.pieces) };
  };
  const presses = (n) => Array(n).fill('press');
  const id = (save, kind) => save.pieces.find((p) => p.kind === kind).id;
  /** Build what is offered where it is offered. */
  const cure = (save, layout, at) => {
    const { kind } = P.powerFix(save, layout, at);
    const spot = P.joinSpot(layout, at, kind);
    assert.ok(spot, `a place for the ${kind}`);
    assert.equal(layout.check({ kind, ...spot }), null);
    save.pieces = [...save.pieces, { id: save.nextPieceId++, kind, ...spot }];
    return new B.BaseLayout(save.pieces);
  };

  const small = base(1, presses(1));
  assert.equal(P.powerFix(small.save, small.layout, id(small.save, 'press')), null, 'enough power: nothing to say');

  let { save, layout } = base(1, presses(5));
  const press = id(save, 'press');
  const before = layout.powerRate(press);
  assert.ok(before < 1 && before > 0, 'short');
  assert.equal(P.powerFix(save, layout, press).kind, 'turbine');
  assert.match(P.powerSays(save, layout, press).text, /^Short of power: \d+% speed$/);
  assert.equal(P.powerSays(save, layout, press).label, 'Add a current turbine');
  // Every room on the grid can ask, and what it is offered helps the whole grid.
  for (const p of save.pieces) {
    const mine = { ...save, pieces: [...save.pieces] };
    assert.ok(cure(mine, layout, p.id).powerRate(press) > before, `asked from the ${p.kind}`);
  }
  // Pressed until it stops asking, it ends with enough.
  let steps = 0;
  while (P.powerFix(save, layout, press)?.kind) {
    layout = cure(save, layout, press);
    assert.ok(++steps < 4);
  }
  assert.equal(layout.powerRate(press), 1);

  // A frame on its way is not offered twice.
  ({ save, layout } = base(1, presses(5)));
  const spot = P.joinSpot(layout, press, 'turbine');
  save.pieces.push({ id: save.nextPieceId++, kind: 'turbine', progress: 0.2, ...spot });
  layout = new B.BaseLayout(save.pieces);
  assert.equal(P.powerFix(save, layout, press).coming, true);
  assert.equal(P.powerSays(save, layout, press).label, null);
  assert.match(P.powerSays(save, layout, press).text, /being welded/);

  // The current drives three turbines. Then it is the generator, or where to learn of it.
  ({ save, layout } = base(3, presses(13)));
  const last = id(save, 'press');
  assert.ok(layout.powerRate(last) < 1);
  assert.equal(P.powerFix(save, layout, last).kind, null);
  assert.match(P.powerSays(save, layout, last).text, /Corvina/);
  save.blueprints.push('thermal');
  assert.equal(P.powerFix(save, layout, last).kind, 'thermal');
  // Short of parts for the big one, he is offered what he can pay for.
  ({ save, layout } = base(1, presses(5)));
  save.blueprints.push('thermal');
  save.stored.plate = 0;
  assert.equal(P.powerFix(save, layout, press).kind, 'turbine');

  // A dark room offers a turbine too.
  ({ save, layout } = base(0, presses(1)));
  assert.equal(P.powerSays(save, layout, id(save, 'press')).text, 'No power');
  assert.equal(cure(save, layout, id(save, 'press')).powerRate(id(save, 'press')), 1);

  // ---- Courting ----
  const tank = () => {
    const b = base(1, ['gtank']);
    const t = id(b.save, 'gtank');
    const td = C.tankDataFor(b.save, t);
    td.water = 1;
    const pair = [1, 2].map(() => Object.assign(C.newCreature(b.save, 'glowfin', 'grown', t), { fed: 0.9, comfort: 0.9 }));
    b.save.creatures = pair;
    td.pairs = { glowfin: pair.map((c) => c.id) };
    td.breed = { glowfin: 0.4 };
    td.plant = C.SPECIES.glowfin.plant;
    return { ...b, t, td, a: pair[0], b: pair[1] };
  };
  let w = tank();
  assert.ok(C.tankHasPlant(w.td, C.SPECIES.glowfin.plant));
  assert.equal(M.courtHold(w.save, w.layout, w.t), null, 'a happy pair needs nothing');
  assert.equal(M.tankWaits(w.save, w.layout, w.t), null);

  // Hungry: any number of treats from the hand leaves them waiting. The meal it offers does not.
  w.a.fed = 0.45;
  for (let i = 0; i < 6; i++) {
    w.save.playSeconds += 60;
    C.handFeed(w.save, w.a);
  }
  assert.ok(!C.isHappy(w.save, w.a), 'treats stop at half full');
  let hold = M.courtHold(w.save, w.layout, w.t);
  assert.equal(hold.c, w.a);
  assert.equal(hold.want.act, 'meal');
  assert.equal(hold.text, `Courting waits: ${C.creatureName(w.a)} is hungry`);
  assert.equal(M.tankWaits(w.save, w.layout, w.t), `${C.creatureName(w.a)} is hungry`);
  // Its mate's card says the same, about the one that waits.
  assert.equal(M.courtship(w.save, w.layout, w.b).text, hold.text);
  assert.ok(C.dropFood(w.save, w.t, 'flakes').ok);
  assert.equal(M.courtHold(w.save, w.layout, w.t), null);
  // Even from the hungriest a creature gets, one meal is enough.
  w.a.fed = C.HUNGER_FLOOR;
  C.dropFood(w.save, w.t, 'flakes');
  assert.ok(C.isHappy(w.save, w.a));

  w.td.water = 0.3;
  assert.equal(M.courtHold(w.save, w.layout, w.t).want.act, 'water');
  C.cleanTank(w.save, w.t);
  assert.equal(M.courtHold(w.save, w.layout, w.t), null);

  w.td.plant = null;
  w.a.comfort = 0.5;
  assert.equal(M.courtHold(w.save, w.layout, w.t).want.act, 'plants');

  // It is told once, when it happens, and keeps its progress.
  w = tank();
  const told = () => C.tickCare(w.save, w.layout, 1).filter((e) => e.type === 'court-paused');
  assert.equal(told().length, 0);
  w.a.fed = C.HAPPY_AT + 0.0001;
  const kept = w.td.breed.glowfin;
  assert.deepEqual(told().map((e) => e.c.id), [w.a.id]);
  assert.equal(told().length, 0, 'not again while it waits');
  assert.ok(w.td.breed.glowfin >= kept);

  console.log('snags: rooms short of power and waiting pairs say so, and what they offer cures it');
} finally {
  await server.close();
}
