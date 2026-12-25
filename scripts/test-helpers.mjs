/**
 * The catch net and the machines it brings home (run from test-progression.mjs): when each can be
 * caught, getting it home, and what each does there. The chases run on the real foe rules.
 */
import assert from 'node:assert/strict';

const DT = 1 / 60;

export async function runHelperChecks(server) {
  const load = (p) => server.ssrLoadModule(p);
  const [H, combat, foes, state, care, { BaseLayout }, fac] = await Promise.all([
    load('/src/game/helpers.ts'), load('/src/game/combat.ts'), load('/src/game/foes.ts'), load('/src/game/state.ts'),
    load('/src/game/creatures.ts'), load('/src/game/base.ts'), load('/src/game/factory.ts'),
  ]);

  // ---- In the wreck ----
  const world = { tile: 40, solid: (_x, y) => y >= 440, clear: () => true };
  const fight = (kind) => {
    const f = new foes.FoeField(world, [0]);
    f.reset([{ id: `${kind}1`, kind, x: 500, y: 440, room: 0 }]);
    const hero = { x: 340, y: 440, face: 1, onGround: true, braced: false, braceAge: 0, grace: 0 };
    const all = [];
    const step = (secs, each) => {
      for (let t = 0; t < secs; t += DT) {
        if (each?.(f.foes[0]) === 'stop') return true;
        const ev = [];
        f.step(DT, hero, ev);
        all.push(...ev);
        hero.braceAge += DT;
      }
      return false;
    };
    return { f, hero, all, step, cues: () => all.filter((e) => e.type === 'cue').map((e) => e.cue) };
  };

  // No machine ends up in the bilge, where he couldn't fetch it: not where it starts, and not after him.
  const [{ FULMAR_MAP, fulmarLayout }, { ENGINE_MAP, engineLayout }] = await Promise.all([load('/src/interior/fulmar.ts'), load('/src/interior/engineRoom.ts')]);
  for (const [name, map, lay] of [['Fulmar', FULMAR_MAP, fulmarLayout(FULMAR_MAP)], ['engine room', ENGINE_MAP, engineLayout(ENGINE_MAP)]]) {
    const at = (x, y) => map[Math.floor(y / 40)]?.[Math.floor(x / 40)] ?? '#';
    const wet = (x, y) => at(x, y) === '~';
    const real = { tile: 40, solid: (x, y) => at(x, y) === '#' || at(x, y) === 'c', clear: () => true, wet };
    for (const s of lay.spawns.filter((q) => q.kind !== 'keeper')) {
      const f = new foes.FoeField(real, lay.roomStarts);
      if (s.kind !== 'drone') assert.ok(real.solid(s.x, s.y + 5), `${name}: ${s.id} starts on a floor`);
      for (const way of [-1, 1]) {
        f.reset([s]);
        const foe = f.foes[0];
        const hero = { x: s.x, y: s.y, face: -way, onGround: true, braced: false, braceAge: 0, grace: 0 };
        for (let t = 0; t < 12; t += DT) {
          // Always just past it, wherever that leads.
          hero.x = Math.max(f.roomStarts[foe.room] + 5, Math.min(foe.x + way * 170, (f.roomStarts[foe.room + 1] ?? map[0].length * 40) - 5));
          f.step(DT, hero, []);
          assert.ok(!wet(foe.x, foe.y - 5), `${name}: ${s.id} keeps out of the bilge going ${way > 0 ? 'right' : 'left'} (${Math.round(foe.x)})`);
        }
        foe.state = 'caught';
        for (let t = 0; t < 5; t += DT) f.step(DT, hero, []);
        assert.ok(!f.overWater(foe.x, foe.y), `${name}: ${s.id} lies on a floor once caught (${Math.round(foe.x)}, ${Math.round(foe.y)})`);
      }
    }
  }

  // Each machine has its moment. At any other the net slides off.
  const can = (kind, st, o = {}) => foes.catchable(Object.assign(foes.makeFoe({ id: 'q', kind, x: 0, y: 0, room: 0 }), { state: st }, o));
  for (const [kind, yes, no] of [
    ['tick', ['flipped'], ['walk', 'tell', 'lunge', 'caught']],
    ['spider', ['lunge', 'flipped'], ['walk', 'tell', 'caught']],
    ['drone', ['cool', 'flipped'], ['hover', 'aim', 'caught']],
    ['keeper', [], ['idle', 'walk', 'windSlam', 'slam', 'windCharge', 'charge', 'stuck', 'stagger', 'recover', 'roar']],
  ]) {
    for (const st of yes) assert.ok(can(kind, st), `${kind}: the net holds it in ${st}`);
    for (const st of no) assert.ok(!can(kind, st), `${kind}: it slides off in ${st}`);
  }

  // The big ones are too strong for it. Only the keeper's legs can be tangled, as it charges with one switch off.
  assert.ok(can('keeper', 'charge', { round: 2 }) && !can('keeper', 'walk', { round: 2 }) && !can('keeper', 'charge', { round: 3 }) && !can('keeper', 'charge', { round: 2, boss: 'warden' }));

  for (const kind of ['tick', 'spider']) {
    // A steady brace leaves it on its back, where it falls.
    const a = fight(kind);
    a.hero.braced = true;
    a.hero.braceAge = 1;
    assert.ok(a.step(8, (f) => f.state === 'flipped' && 'stop'), `${kind}: a braced lunge leaves it on its back`);
    assert.ok(a.cues().includes('tipped'));
    const foe = a.f.foes[0];
    const fell = foe.x;
    // It can't come home without the net.
    a.hero.x = foe.x - 40;
    assert.equal(a.f.netted(a.hero), null);
    a.hero.x = foe.x - 150;
    a.f.throwNet();
    assert.ok(a.step(1, (f) => f.state === 'caught' && 'stop'), `${kind}: the net holds it`);
    assert.ok(a.cues().includes('throw') && a.cues().includes('caught'));
    a.step(15);
    assert.equal(foe.state, 'caught', 'It stays under the net for the rest of the visit');
    assert.ok(Math.abs(foe.x - fell) < 40, `${kind}: it stops where it falls (${foe.x - fell})`);
    a.hero.x = foe.x + 200;
    assert.equal(a.f.netted(a.hero), null, 'Too far away to reach');
    a.hero.x = foe.x - 40;
    assert.equal(a.f.netted(a.hero), foe);
    const ev = [];
    a.f.mend(foe, ev);
    assert.equal(a.f.foes.length, 0);
    assert.equal(ev[0].cue, 'mended');
    // It keeps up with Kestrel, and the net leaves it alone now.
    a.hero.x = 1200;
    a.step(6);
    assert.ok(Math.abs(foe.x - 1200) < 120, `${kind}: it follows him (${foe.x})`);
    a.f.throwNet();
    a.step(1);
    assert.equal(foe.state, 'follow');

    // Left alone, it gets up and carries on.
    const b = fight(kind);
    b.hero.braced = true;
    b.hero.braceAge = 1;
    b.step(8, (f) => f.state === 'flipped' && 'stop');
    b.step(H.DOWN.braced + 0.1);
    assert.notEqual(b.f.foes[0].state, 'flipped', `${kind}: it gets up again`);

    // Jumped (no brace), it lands on its back behind him: he turns and nets it. No guard plate needed.
    const c = fight(kind);
    c.step(8, (f) => {
      if (f.state === 'lunge') c.hero.y = 250;
      return f.state === 'flipped' && 'stop';
    });
    c.hero.y = 440;
    c.hero.x = c.f.foes[0].x + 130;
    c.hero.face = 1;
    c.f.throwNet();
    assert.ok(c.step(1, (f) => f.state === 'caught' && 'stop'), `${kind}: netted behind him`);
    assert.ok(Math.cos(c.f.aim) < 0);
  }

  // Thrown too early it slides off, he reels it in, and the wide net is back sooner.
  for (const wide of [false, true]) {
    const a = fight('tick');
    a.f.wide = wide;
    a.hero.grace = 99;
    a.step(0.4);
    a.f.throwNet();
    a.step(3, () => a.cues().includes('slip') && 'stop');
    assert.ok(a.cues().includes('slip') && a.f.foes[0].state !== 'caught');
    assert.equal(a.f.ready, false);
    let wait = 0;
    while (!a.f.ready && wait < 3) { a.step(DT); wait += DT; }
    assert.ok(Math.abs(wait - (wide ? combat.NET_WIDE.again : combat.NET.again)) < 0.05, `back in his hand after ${wait}`);
  }
  assert.ok(combat.NET_WIDE.radius > combat.NET.radius && combat.NET_WIDE.range > combat.NET.range);

  // A drone: its own bolt, sent back by a perfect brace, brings it down.
  const d = fight('drone');
  const down = d.step(12, (f) => {
    const s = d.f.shots.find((q) => !q.returned);
    d.hero.braced = !!s && Math.abs(s.x - d.hero.x) < 90;
    if (!d.hero.braced) d.hero.braceAge = 0;
    return f.state === 'flipped' && 'stop';
  });
  assert.ok(down, 'A returned bolt brings the drone down');
  const drone = d.f.foes[0];
  d.hero.braced = false;
  d.step(1);
  assert.ok(drone.y > 415 && drone.y < 440, `It lies on the floor (${drone.y})`);
  d.step(H.DOWN.perfect);
  d.step(3);
  assert.ok(drone.y < 330, 'Left alone, it flies again');
  // And the plain way: net it out of the air while its vents are open. It drops to where he can reach it.
  const e = fight('drone');
  e.hero.grace = 99;
  assert.ok(e.step(12, (f) => {
    if (f.state === 'cool') {
      e.hero.x = f.x - 180;
      e.f.throwNet();
    }
    return f.state === 'caught' && 'stop';
  }), 'A cooling drone is netted out of the air');
  e.step(1.5);
  e.hero.x = e.f.foes[0].x - 30;
  assert.equal(e.f.netted(e.hero), e.f.foes[0], 'and can be reached on the floor');

  // ---- Who lives at home ----
  const save = state.freshSave(0, 0);
  assert.deepEqual(H.helpersOf(save), []);
  const one = H.winOver(save, 'tick', 't0');
  assert.ok(one && one.name);
  assert.equal(H.winOver(save, 'tick', 't0'), null, 'The same machine only once');
  H.winOver(save, 'drone', 'd2');
  H.winOver(save, 'spider', 'fp3');
  assert.equal(new Set(H.helpersOf(save).map((h) => h.name)).size, 3);
  assert.equal(H.HELPER_ROOM, 6);
  assert.ok(H.helperRoom(save), 'Three used to be the limit');
  for (const id of ['d3', 'd4', 'd5']) assert.ok(H.winOver(save, 'drone', id));
  assert.equal(new Set(H.helpersOf(save).map((h) => h.name)).size, 6, 'Six different names');
  assert.ok(!H.helperRoom(save));
  assert.equal(H.winOver(save, 'drone', 'd9'), null, 'Room for six');
  // The Hull Keeper has a place of its own, whoever else is home. There is only one.
  assert.ok(H.helperRoom(save, 'keeper'));
  const big = H.winOver(save, 'keeper', 'h5');
  assert.equal(big?.name, 'Hoist');
  assert.ok(!H.helperRoom(save, 'keeper') && H.winOver(save, 'keeper', 'h6') === null);
  assert.equal(H.smallHelpers(save), 6);
  assert.equal(H.cleanHelpers(JSON.parse(JSON.stringify(save.helpers))).list.length, 7, 'and the save keeps it');
  assert.equal(H.letGo(save, big.id).kind, 'keeper');
  const spawns = ['t0', 't1', 'd2'].map((id) => ({ id, kind: 'tick', x: 0, y: 0, room: 0 }));
  assert.deepEqual(H.stillWild(save, spawns).map((s) => s.id), ['t1'], 'The ones at home are gone from the wreck');
  const old = one.name;
  assert.equal(H.letGo(save, one.id).name, old);
  assert.deepEqual(H.stillWild(save, spawns).map((s) => s.id), ['t0', 't1'], 'Let go, it is back in the wreck');
  assert.ok(H.winOver(save, 'tick', 't1').id > one.id);

  // The save: a round trip, an old save, and rubbish.
  const back = state.SaveFile ? null : H.cleanHelpers(JSON.parse(JSON.stringify(save.helpers)));
  if (back) assert.deepEqual(back, save.helpers);
  assert.equal(H.cleanHelpers(undefined), undefined);
  assert.equal(H.cleanHelpers({ list: 'x' }), undefined);
  assert.deepEqual(H.cleanHelpers({ list: [null, { id: 1, kind: 'warden', name: 'X', from: 'h1' }, { id: 4, kind: 'tick', name: 'Pip', from: 't0' }, { id: 4, kind: 'tick', name: 'Two', from: 't9' }], nextId: 2 }),
    { list: [{ id: 4, kind: 'tick', name: 'Pip', from: 't0' }], nextId: 5 });

  // ---- Their work ----
  const base = () => {
    const layout = new BaseLayout([{ id: 2, kind: 'gtank', gx: 4, gy: 0, rot: 0 }, { id: 5, kind: 'press', gx: 10, gy: 0, rot: 0 }]);
    for (const id of [2, 5]) layout.powered.add(id);
    layout.powerRate = () => 1;
    const s = state.freshSave(0, 0);
    s.tankData[2] = { water: 1, plant: 'coral', glassSoil: 0.6 };
    return { s, layout };
  };
  // The glass: film builds up on its own, and a rust tick takes it off and keeps it off.
  const g = base();
  care.tickCare(g.s, g.layout, 60);
  assert.ok(g.s.tankData[2].glassSoil > 0.6);
  H.winOver(g.s, 'tick', 't0');
  for (let i = 0; i < H.SCRUB_SECONDS; i++) care.tickCare(g.s, g.layout, 1);
  assert.ok(g.s.tankData[2].glassSoil < 0.01, 'The scrubber clears the glass');
  assert.equal(H.glassBonus(0.6), 0);
  assert.equal(H.glassBonus(0.1), H.CLEAR_BONUS);
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => Math.round(H.glassBonus(0.1, n) * 100)), [10, 15, 20, 25, 25], 'Each other scrubber adds a little, up to three');
  const c = { id: 9, species: 'glowfin', tank: 2, stage: 'grown', fed: 1, comfort: 1, growth: 1, make: 0, bond: 0, traits: { colour: 0, pattern: 0, gen: 1 } };
  g.s.creatures.push(c);
  const clear = care.makeRate(g.s, g.layout, c);
  g.s.tankData[2].glassSoil = 0.9;
  const dull = care.makeRate(g.s, g.layout, c);
  assert.ok(dull.perMin > 0 && Math.abs(clear.perMin / dull.perMin - (1 + H.CLEAR_BONUS)) < 1e-6, 'Clear glass: everything makes 10% more');

  // The press: each drone is 30% faster.
  const strokes = (n) => {
    const { s, layout } = base();
    for (let i = 0; i < n; i++) H.winOver(s, 'drone', `d${i}`);
    s.machines[5] = { fibre: 0, mash: 0, press: 0, scrap: 6, copper: 3, plate: 0 };
    new fac.Factory().tick(s, layout, 5, () => 0);
    return s.machines[5].press;
  };
  const p0 = strokes(0);
  assert.ok(p0 > 0 && Math.abs(strokes(1) / p0 - 1.3) < 1e-6 && Math.abs(strokes(2) / p0 - 1.6) < 1e-6);

  // The spider: a piece to storage every 15 seconds, fullest first, never past the storage limit.
  const w = base();
  H.winOver(w.s, 'spider', 'fp0');
  w.s.tankData[2].out = { quartz: 3 };
  w.s.machines[5] = { fibre: 0, mash: 0, press: 0, plate: 1 };
  const f = new fac.Factory();
  const run = (secs, room = () => 99) => {
    for (let t = 0; t < secs; t++) f.tick(w.s, w.layout, 1, room);
  };
  run(H.CARRY_SECONDS);
  assert.equal(w.s.stored.quartz, 1);
  run(H.CARRY_SECONDS * 3 + 1);
  assert.equal(w.s.stored.quartz, 3);
  assert.equal(w.s.stored.plate, 1);
  assert.equal(w.s.tankData[2].out.quartz, undefined);
  w.s.tankData[2].out = { quartz: 2 };
  run(60, () => 0);
  assert.equal(w.s.tankData[2].out.quartz, 2, 'Storage full: it leaves things where they are');
  run(2);
  assert.equal(w.s.stored.quartz, 4, 'and has not saved up a burst');
  // The wheel: a spider with nothing to carry runs in it. One wheel, a few watts, for a live grid only.
  const grid = () => {
    const layout = new BaseLayout([{ id: 1, kind: 'turbine', gx: 46, gy: 11, rot: 0 }, { id: 2, kind: 'gtank', gx: 47, gy: 11, rot: 0 }]);
    const s = state.freshSave(0, 0);
    s.pieces = layout.pieces;
    s.tankData[2] = { water: 1, out: {} };
    const f = new fac.Factory();
    return { s, layout, f, run: (secs, room = () => 99) => { for (let t = 0; t < secs * 2; t++) f.tick(s, layout, 0.5, room); }, make: () => layout.netFor(2)?.make ?? 0 };
  };
  const wh = grid();
  const plain = wh.make();
  assert.ok(plain > 0, 'The turbine and the tank are joined');
  wh.run(3);
  assert.equal(wh.make(), plain, 'No spider, no wheel');
  H.winOver(wh.s, 'spider', 'fp0');
  wh.run(1);
  assert.equal(wh.make(), plain + H.WHEEL_WATTS);
  H.winOver(wh.s, 'spider', 'fp1');
  wh.run(1);
  assert.equal(wh.make(), plain + H.WHEEL_WATTS, 'There is one wheel');
  // It outlives any other change to the base, and a forecast counts it too.
  wh.layout.set(wh.layout.pieces);
  assert.equal(wh.make(), plain + H.WHEEL_WATTS);
  const spotFor = wh.layout.validSpots('storage', 0).find((q) => wh.layout.placementPower({ kind: 'storage', rot: 0, ...q }, 9).make > 0);
  assert.ok(spotFor, 'A storage pod fits beside them');
  assert.equal(wh.layout.placementPower({ kind: 'storage', rot: 0, ...spotFor }, 9).make, plain + H.WHEEL_WATTS);
  H.letGo(wh.s, H.helpersOf(wh.s)[1].id);
  // One short errand: the heavy wheel is still turning when the spider is back.
  assert.ok(H.WHEEL_COAST > H.CARRY_SECONDS + 1);
  wh.s.tankData[2].out = { quartz: 1 };
  for (let t = 0; t < 40; t++) {
    wh.run(1);
    assert.equal(wh.make(), plain + H.WHEEL_WATTS, 'One errand never dips the power');
  }
  assert.ok(!wh.s.tankData[2].out.quartz, 'and it did go');
  // Work that never ends: the wheel runs down, and stays down.
  wh.s.tankData[2].out = { quartz: 90 };
  wh.run(H.CARRY_SECONDS + H.WHEEL_COAST + 5);
  for (let t = 0; t < 60; t++) {
    wh.run(1);
    assert.equal(wh.make(), plain, 'A busy spider makes no power');
  }
  H.winOver(wh.s, 'spider', 'fp1');
  for (let t = 0; t < 90; t++) wh.run(1);
  assert.equal(wh.make(), plain, 'nor do two, with work for both');
  // Full storage: nothing can be carried, so it runs.
  wh.run(H.CARRY_SECONDS + 2, () => 0);
  assert.equal(wh.make(), plain + H.WHEEL_WATTS);
  wh.s.helpers.list = [];
  wh.run(H.WHEEL_COAST + 1);
  assert.equal(wh.make(), plain, 'Let go, the wheel stops');
  // It never starts a dark base.
  const dark = grid();
  dark.layout.set(dark.layout.pieces.filter((q) => q.kind !== 'turbine'));
  H.winOver(dark.s, 'spider', 'fp0');
  dark.run(3);
  assert.equal(dark.layout.nets.length, 0);
  assert.equal(dark.layout.powerRate(2), 0);
  assert.equal(dark.f.wheel.on, false);

  // The Hull Keeper: one plating every two minutes, and with no room for it, one waits at the door.
  const k = base();
  const kf = new fac.Factory();
  const haul = (secs, room = () => 99) => {
    for (let t = 0; t < secs; t++) kf.tick(k.s, k.layout, 1, room);
  };
  const plates = k.s.stored.plate;
  haul(H.HAUL_SECONDS * 2);
  assert.equal(k.s.stored.plate, plates, 'Nothing without it');
  H.winOver(k.s, 'keeper', 'h5');
  haul(H.HAUL_SECONDS * 3 + 1);
  assert.equal(k.s.stored.plate, plates + 3);
  haul(H.HAUL_SECONDS * 4, () => 0);
  assert.equal(k.s.stored.plate, plates + 3, 'Storage full: it waits');
  haul(3);
  assert.equal(k.s.stored.plate, plates + 4, 'then brings one, not four');
  console.log('Catch net: each machine\'s moment, misses, coming home, room for six, saves, glass, press, carrying and the wheel passed.');
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    await runHelperChecks(server);
  } finally {
    await server.close();
  }
}
