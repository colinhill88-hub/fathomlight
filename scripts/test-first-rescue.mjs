/*
 * P10e: the protected first rescue and the free first planting. Seeded saves, no browser.
 * Run from scripts/test-progression.mjs, or alone: node scripts/test-first-rescue.mjs
 */
import assert from 'node:assert/strict';

export async function runFirstRescueChecks(server) {
  const [state, care, rescue, { BaseLayout }, { firstDiveCue }] = await Promise.all(
    ['/src/game/state.ts', '/src/game/creatures.ts', '/src/game/firstrescue.ts', '/src/game/base.ts', '/src/game/firstdive.ts'].map((p) => server.ssrLoadModule(p)),
  );

  const oldStorage = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  try {
    const TANK = 3;
    const fresh = () => {
      const save = state.freshSave(0, 0);
      rescue.initFirstRescue(save);
      save.kit.jar = true;
      return save;
    };
    const reload = (save) => {
      state.writeSave(save);
      const back = state.loadSave(0, 0).data;
      rescue.initFirstRescue(back);
      return back;
    };
    const blackout = (save, cause = 'air') => {
      const lost = [];
      const kept = rescue.emptyJarForBlackout(save, cause, (j) => lost.push(j));
      return { kept, lost };
    };
    /** What depositJar does with the jar's creature. */
    const deposit = (save) => {
      const j = save.jar;
      if (j.keep) {
        j.keep.tank = TANK;
        save.creatures.push(j.keep);
      } else care.newCreature(save, j.species, j.stage === 'egg' ? 'egg' : 'young', TANK, j.traits);
      care.takeFromJar(save);
      const gift = rescue.settleResident(save, j, care.tankDataFor(save, TANK));
      if (!save.tips.includes('care')) save.tips.push('care');
      return gift;
    };
    const catchWild = (save, species = 'puffcap', stage = 'young') => assert.ok(care.putInJar(save, { species, stage }));

    // ---- Blackout before the first deposit, across reload ----
    let save = fresh();
    catchWild(save);
    let out = blackout(save);
    assert.equal(out.kept?.species, 'puffcap');
    assert.equal(out.lost.length, 0);
    assert.equal(save.jar.species, 'puffcap');
    save = reload(save);
    assert.equal(save.jar.species, 'puffcap', 'The rescue survives a reload');
    assert.ok(blackout(save).kept, 'Protected again until it is deposited');
    assert.equal(care.releaseFromJar(save).species, 'puffcap', 'Releasing by hand still works');
    catchWild(save, 'ray');
    assert.equal(blackout(save).kept?.species, 'ray', 'Nothing was deposited, so the next rescue is the first');

    // With the satchel, only the first of two wild catches is protected.
    save.gear.push('satchel');
    catchWild(save, 'puffcap');
    out = blackout(save);
    assert.equal(out.kept.species, 'ray');
    assert.deepEqual(out.lost.map((j) => j.species), ['puffcap']);
    assert.equal(save.jar2, null);

    // A suit blackout is not an oxygen blackout.
    out = blackout(save, 'suit');
    assert.equal(out.kept, null);
    assert.equal(out.lost.length, 1);
    assert.equal(save.jar, null);

    // ---- After the first deposit: normal consequences, whatever happens to the resident ----
    catchWild(save);
    deposit(save);
    const exploits = {
      reload: () => (save = reload(save)),
      'resident released': () => (save.creatures = []),
      'resident taken back into the jar': () => {
        care.newCreature(save, 'puffcap', 'young', TANK);
        const [c] = save.creatures.splice(0, 1);
        care.putInJar(save, { species: c.species, stage: c.stage, keep: c });
      },
    };
    for (const [name, act] of Object.entries(exploits)) {
      act();
      if (!save.jar) catchWild(save);
      if (save.jar.keep) care.putInJar(save, { species: 'ray', stage: 'young' });
      out = blackout(save);
      assert.equal(out.kept, null, `No protection after: ${name}`);
      assert.ok(out.lost.length >= 1);
    }
    save.creatures = [];
    save = reload(save);
    catchWild(save);
    assert.equal(blackout(save).kept, null, 'An emptied habitat stays unprotected after reload');

    // ---- The free planting: the species' own plant, once, never planted for the player ----
    for (const species of care.SPECIES_ORDER) {
      const s = fresh();
      catchWild(s, species);
      const gift = deposit(s);
      const plant = care.SPECIES[species].plant;
      assert.deepEqual(gift, { plant, already: false }, species);
      assert.deepEqual(s.cuttings, { [plant]: 1 });
      assert.equal(care.tankHasPlant(care.tankDataFor(s, TANK), plant), false, 'Nothing is planted automatically');
    }

    save = fresh();
    catchWild(save);
    assert.equal(deposit(save).plant, 'kelp', 'A puffcap brings a ribbon kelp cutting');
    catchWild(save, 'ray');
    assert.equal(deposit(save), null, 'A repeated deposit gives nothing');
    save = reload(save);
    assert.equal(rescue.pendingPlant(save), 'kelp', 'The reward survives reload');
    assert.equal(save.cuttings.kelp, 1);
    catchWild(save);
    assert.equal(deposit(save), null);
    assert.deepEqual(save.cuttings, { kelp: 1 });

    // An unpowered test tank is enough: planting still raises what comfort settles at.
    const layout = new BaseLayout([{ kind: 'gtank', gx: 47, gy: 11, id: TANK, rot: 0 }]);
    const puffcap = save.creatures[0];
    const before = care.comfortTarget(save, layout, puffcap).target;
    assert.equal(firstDiveCue({ ...save, creatures: [puffcap] }, 0).id, 'plant');

    // Another plant is paid for and leaves the gift waiting.
    const td = care.tankDataFor(save, TANK);
    assert.equal(rescue.plantInSanctuary(save, td, 'coral'), 'short');
    save.bag.quartz = 1;
    assert.equal(rescue.plantInSanctuary(save, td, 'coral'), 'paid');
    assert.equal(save.bag.quartz, 0);
    assert.equal(rescue.pendingPlant(save), 'kelp');

    // Free planting: no materials taken, even when they are carried.
    save.bag.fibre = 2;
    assert.equal(rescue.plantInSanctuary(save, td, 'kelp'), 'cutting');
    assert.equal(save.bag.fibre, 2);
    assert.equal(save.cuttings.kelp, 0);
    assert.equal(rescue.pendingPlant(save), null);
    assert.ok(Math.abs(care.comfortTarget(save, layout, puffcap).target - before - 0.3) < 1e-9, 'The favourite plant adds 30% comfort');
    assert.equal(rescue.plantInSanctuary(save, td, 'kelp'), 'already');
    assert.equal(save.bag.fibre, 2, 'A repeated planting costs nothing and does nothing');

    // Normal cost afterwards, and no second reward after reload.
    assert.equal(rescue.plantInSanctuary(save, td, 'grass'), 'paid');
    assert.equal(save.bag.fibre, 1);
    save = reload(save);
    assert.ok(care.tankHasPlant(care.tankDataFor(save, TANK), 'kelp'));
    catchWild(save);
    assert.equal(deposit(save), null);
    assert.equal(rescue.pendingPlant(save), null);

    // A Kelp farm's cutting is used the same way (Flora used to charge materials anyway).
    save.cuttings.bladder = 1;
    assert.equal(rescue.plantInSanctuary(save, care.tankDataFor(save, TANK), 'bladder'), 'cutting');

    // ---- Eggs ----
    save = fresh();
    catchWild(save, 'glowfin', 'egg');
    assert.equal(deposit(save), null, 'An egg brings no cutting');
    catchWild(save);
    assert.equal(blackout(save).kept, null, 'but it is a deposited resident');
    save = reload(save);
    catchWild(save);
    assert.equal(deposit(save).plant, 'kelp', 'The first non-egg deposit brings it');

    // Already planted by hand: the cutting is kept spare, with nothing left to nag about.
    save = fresh();
    care.tankDataFor(save, TANK).plant = 'kelp';
    catchWild(save);
    assert.deepEqual(deposit(save), { plant: 'kelp', already: true });
    assert.equal(rescue.pendingPlant(save), null);

    // ---- Older saves ----
    const older = (mutate) => {
      const s = state.freshSave(0, 0);
      s.kit.jar = true;
      mutate(s);
      delete s.firstPlant;
      return reload(s);
    };
    for (const [name, mutate] of Object.entries({
      'with a resident': (s) => care.newCreature(s, 'puffcap', 'young', TANK),
      'whose residents were all released': (s) => s.tips.push('care'),
      'with only a dormant one': (s) => (s.dormant.ray = 1),
      'with a named creature in the jar': (s) => (s.jar = { species: 'ray', stage: 'young', keep: { id: 9, species: 'ray', stage: 'young', tank: TANK } }),
    })) {
      const s = older(mutate);
      assert.ok(s.tips.includes(rescue.SETTLED), `Established ${name}: no protection`);
      assert.equal(s.firstPlant, 'done', `Established ${name}: no cutting`);
      assert.deepEqual(s.cuttings, {});
    }
    const eggOnly = older((s) => {
      care.newCreature(s, 'glowfin', 'egg', TANK);
      s.tips.push('care');
    });
    assert.ok(eggOnly.tips.includes(rescue.SETTLED));
    assert.equal(eggOnly.firstPlant, undefined, 'An egg-only save still gets the cutting later');
    const early = older((s) => (s.jar = { species: 'puffcap', stage: 'young' }));
    assert.ok(blackout(early).kept, 'A save that never deposited is protected');
    assert.equal(older((s) => (s.firstPlant = undefined)).firstPlant, undefined);
    const damaged = state.freshSave(0, 0);
    damaged.firstPlant = 'nonsense';
    assert.equal(reload(damaged).firstPlant, 'done');

    // ---- The guide: the bag is still pointed at while the rescue is in the jar ----
    save = fresh();
    save.drone = 'active';
    catchWild(save);
    save.dropped = { x: 3200, y: 510, items: { scrap: 2 } };
    blackout(save);
    assert.equal(firstDiveCue(save, 0).id, 'bag');
    save.dropped = null;
    assert.notEqual(firstDiveCue(save, 0).id, 'bag');
  } finally {
    globalThis.localStorage = oldStorage;
  }
  console.log('First rescue checks passed.');
}

if (import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href) {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom' });
  try {
    await runFirstRescueChecks(server);
  } finally {
    await server.close();
  }
}
