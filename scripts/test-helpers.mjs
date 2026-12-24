/**
 * The machines won over in the wrecks (run from test-progression.mjs): stopping one without
 * breaking it, mending it, and what each does at home. The fights run on the real foe rules.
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

  for (const kind of ['tick', 'spider']) {
    // A steady brace leaves it on its back, whole.
    const a = fight(kind);
    a.hero.braced = true;
    a.hero.braceAge = 1;
    assert.ok(a.step(8, () => a.f.foes[0].spare && 'stop'), `${kind}: a braced lunge leaves it down but whole`);
    assert.ok(a.cues().includes('spared'));
    const foe = a.f.foes[0];
    const fell = foe.x;
    a.step(1.2);
    assert.ok(Math.abs(foe.x - fell) < 30, `${kind}: it stops where it falls (${foe.x - fell})`);
    a.hero.x = foe.x + 200;
    assert.equal(a.f.mendable(a.hero), null, 'Too far away to mend');
    a.hero.x = foe.x - 40;
    assert.equal(a.f.mendable(a.hero), foe);
    const ev = [];
    a.f.mend(foe, ev);
    assert.equal(a.f.foes.length, 0);
    assert.equal(ev[0].cue, 'mended');
    // It keeps up with Kestrel, and nothing can hurt it now.
    a.hero.x = 1200;
    a.step(6);
    assert.ok(Math.abs(foe.x - 1200) < 120, `${kind}: it follows him (${foe.x})`);
    a.f.shoot();
    a.step(1);
    assert.ok(!foe.dead);

    // Left alone, it gets up and fights on.
    const b = fight(kind);
    b.hero.braced = true;
    b.hero.braceAge = 1;
    b.step(8, (f) => f.spare && 'stop');
    b.step(H.DOWN.braced + 0.1);
    assert.ok(!b.f.foes[0].spare && b.f.foes[0].state !== 'flipped', `${kind}: it gets up again`);

    // Jumped over (no brace), it lands on its back for a moment but can't be mended.
    const c = fight(kind);
    let seen = false;
    c.step(8, (f) => {
      if (f.state === 'lunge') c.hero.y = 250;
      if (f.state === 'flipped') {
        seen = true;
        assert.ok(!f.spare);
        return 'stop';
      }
    });
    assert.ok(seen);
  }

  // A drone: its own bolt, sent back by a perfect brace, brings it down whole.
  const d = fight('drone');
  const down = d.step(12, () => {
    const s = d.f.shots.find((q) => q.from === 'drone');
    d.hero.braced = !!s && Math.abs(s.x - d.hero.x) < 90;
    if (!d.hero.braced) d.hero.braceAge = 0;
    return d.f.foes[0].spare && 'stop';
  });
  assert.ok(down, 'A returned bolt brings the drone down');
  const drone = d.f.foes[0];
  assert.ok(!drone.dead && drone.hp > 0);
  d.hero.braced = false;
  d.step(1);
  assert.ok(drone.y > 415 && drone.y < 440, `It lies on the floor (${drone.y})`);
  d.hero.x = drone.x - 30;
  assert.equal(d.f.mendable(d.hero), drone, 'and can be reached there');
  d.step(H.DOWN.perfect);
  d.step(3);
  assert.ok(drone.y < 330, 'Left alone, it flies again');
  // Shooting one that is down breaks it for good, as before.
  const e = fight('tick');
  e.hero.braced = true;
  e.hero.braceAge = 1;
  e.step(8, (f) => f.spare && 'stop');
  e.hero.braced = false;
  e.hero.x = e.f.foes[0].x - 120;
  for (let i = 0; i < 4; i++) {
    e.f.shoot();
    e.step(0.4);
  }
  assert.ok(e.f.foes[0].dead && !e.f.foes[0].spare && !e.f.mendable({ x: e.f.foes[0].x, y: 440 }));

  // ---- Who lives at home ----
  const save = state.freshSave(0, 0);
  assert.deepEqual(H.helpersOf(save), []);
  const one = H.winOver(save, 'tick', 't0');
  assert.ok(one && one.name);
  assert.equal(H.winOver(save, 'tick', 't0'), null, 'The same machine only once');
  H.winOver(save, 'drone', 'd2');
  H.winOver(save, 'spider', 'fp3');
  assert.equal(new Set(H.helpersOf(save).map((h) => h.name)).size, 3);
  assert.ok(!H.helperRoom(save));
  assert.equal(H.winOver(save, 'drone', 'd9'), null, 'Room for three');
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
  assert.deepEqual(H.cleanHelpers({ list: [null, { id: 1, kind: 'keeper', name: 'X', from: 'h1' }, { id: 4, kind: 'tick', name: 'Pip', from: 't0' }, { id: 4, kind: 'tick', name: 'Two', from: 't9' }], nextId: 2 }),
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
  console.log('Won-over machines: braced and returned hits, mending, home limit, saves, glass, press and carrying passed.');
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
