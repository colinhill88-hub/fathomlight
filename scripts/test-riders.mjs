/** Riders in KS-1 (Dec 22, 2026): who may ride, what each species does, and what it costs at home. Run: node scripts/test-riders.mjs */
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const load = (p) => server.ssrLoadModule(p);
  const state = await load('/src/game/state.ts');
  const sub = await load('/src/game/sub.ts');
  const r = await load('/src/game/riders.ts');
  const care = await load('/src/game/creatures.ts');

  const dock = { id: 5, kind: 'dock', gx: 30, gy: 3, rot: 0 };
  const creature = (id, species, o = {}) => ({ id, species, tank: 3, stage: 'grown', growth: 1, fed: 1, comfort: 1, make: 0, bond: 1, ...o });
  const ALL = ['glowfin', 'puffcap', 'ray', 'crab', 'shrimp', 'snail', 'eel', 'horse'];
  /** A sailing KS-1, berthed, with one of every species in the tank (ids 1 to 8). */
  const fresh = () => {
    const s = state.freshSave(0, 0);
    sub.startSub(s, dock);
    s.sub.stage = 'built';
    s.creatures = ALL.map((sp, i) => creature(i + 1, sp));
    return s;
  };
  const id = (sp) => ALL.indexOf(sp) + 1;
  /** Aboard and away, with these species riding. */
  const out = (...species) => {
    const s = fresh();
    for (const sp of species) assert.ok(r.seatRider(s, id(sp)), `${sp} takes a seat`);
    s.sub.docked = false;
    s.sub.aboard = true;
    return s;
  };

  // Who may ride: grown, trusting, in the tank or the reserve; all eight species.
  {
    const s = fresh();
    assert.equal(r.eligibleRiders(s).length, 8, 'Crab and snail may ride too');
    assert.deepEqual(Object.keys(r.RIDER_PERK).sort(), [...ALL].sort());
    s.creatures = [creature(1, 'ray', { bond: state.TRUSTED_BOND - 0.01 }), creature(2, 'eel', { stage: 'young' }), creature(3, 'crab', { bond: undefined }), creature(4, 'snail', { bond: state.TRUSTED_BOND })];
    s.reserve = [creature(5, 'horse', { tank: -2 })];
    s.nursery = [creature(6, 'shrimp', { tank: -1 })];
    assert.deepEqual(r.eligibleRiders(s).map((c) => c.id), [4, 5]);
    assert.equal(r.seatRider(s, 1), false);
    assert.equal(r.seatRider(s, 6), false);
    assert.ok(r.seatRider(s, 5), 'From the reserve');
  }
  // Two seats, one of a species, changed only while she is berthed and sailing.
  {
    const s = fresh();
    s.creatures.push(creature(20, 'ray'));
    assert.ok(r.seatRider(s, id('ray')));
    assert.equal(r.seatRider(s, 20), false, 'One of each species');
    assert.equal(r.seatRider(s, id('ray')), false);
    assert.ok(r.seatRider(s, id('eel')));
    assert.equal(r.seatRider(s, id('crab')), false, 'Two at most');
    assert.ok(r.leaveRider(s, id('ray')));
    assert.deepEqual(s.sub.riders, [id('eel')]);
    s.sub.docked = false;
    assert.equal(r.seatRider(s, id('crab')), false);
    assert.equal(r.leaveRider(s, id('eel')), false);
    s.sub.docked = true;
    s.sub.stage = 'frame';
    assert.equal(r.seatRider(s, id('crab')), false, 'Not before she sails');
  }
  // A rider who is gone or no longer eligible is ignored, then dropped.
  {
    const s = out('ray', 'eel');
    s.creatures = s.creatures.filter((c) => c.id !== id('ray'));
    assert.deepEqual(r.riders(s).map((c) => c.species), ['eel']);
    assert.equal(r.speedFactor(s), 1);
    r.pruneRiders(s);
    assert.deepEqual(s.sub.riders, [id('eel')]);
    s.creatures.find((c) => c.id === id('eel')).bond = 0;
    care.tickCare(s, { pieces: [], powered: new Set(), links: new Map(), count: () => 0, powerRate: () => 1 }, 1);
    assert.equal(s.sub.riders, undefined, 'The care tick drops them');
  }
  // Perks need the diver aboard and her undocked.
  {
    const s = out('ray', 'puffcap');
    assert.deepEqual([r.speedFactor(s), r.airFactor(s)], [1.25, 0.5]);
    s.sub.aboard = false;
    assert.deepEqual([r.speedFactor(s), r.airFactor(s)], [1, 1]);
    s.sub.aboard = true;
    s.sub.docked = true;
    assert.deepEqual([r.speedFactor(s), r.airFactor(s)], [1, 1]);
  }
  // Each perk's numbers, and the better of rider and module, never both.
  {
    assert.equal(r.airFactor(out()), 1);
    const air = out('puffcap');
    air.sub.modules = ['habitat'];
    assert.equal(r.airFactor(air), 0.25);
    assert.deepEqual([r.knockFactor(out('snail')), r.knockFactor(out())], [0.5, 1]);
    assert.deepEqual([r.currentFactor(out('horse')), r.currentFactor(out())], [0.2, 1]);
    const trim = out('horse');
    trim.sub.modules = ['ballast'];
    assert.equal(r.currentFactor(trim), 0.2);

    const crab = out('crab');
    crab.sub.hull = 0.5;
    r.patchHull(crab, 3);
    assert.ok(Math.abs(crab.sub.hull - 0.51) < 1e-9, '1% every 3 s');
    crab.sub.aboard = false;
    r.patchHull(crab, 3);
    assert.ok(Math.abs(crab.sub.hull - 0.52) < 1e-9, 'Whenever she is out');
    r.patchHull(crab, 10000);
    assert.equal(crab.sub.hull, 0.75);
    crab.sub.hull = 0.9;
    r.patchHull(crab, 10);
    assert.equal(crab.sub.hull, 0.9, 'Never takes hull away');
    crab.sub.hull = 0;
    r.patchHull(crab, 10);
    assert.equal(crab.sub.hull, 0, 'A breach is for the dock');
    crab.sub.hull = 0.5;
    crab.sub.docked = true;
    r.patchHull(crab, 10);
    assert.equal(crab.sub.hull, 0.5);

    const eel = out('eel');
    const charge = { ready: 0 };
    assert.equal(r.eelShock(eel, charge, 100), true);
    assert.equal(r.eelShock(eel, charge, 119.9), false);
    assert.equal(r.eelShock(eel, charge, 120), true);
    assert.equal(r.eelShock(out(), { ready: 0 }, 5), false);

    const fin = out('glowfin');
    assert.equal(r.glowfinMarking(fin, 4), true);
    assert.equal(r.glowfinMarking(fin, 6.6), false);
    assert.equal(r.glowfinMarking(fin, 8.1), true);
    assert.equal(r.glowfinMarking(out(), 4), false);
    assert.ok(Math.abs(r.GLOWFIN_REACH / 75 - 25) < 1, 'About 25 m');

    assert.equal(r.perk(out('shrimp'), 'shrimp'), true);
    const [red, green, blue] = r.SHRIMP_LIGHT.color;
    assert.ok(red > green && green > blue, 'A warm lantern');
    assert.ok(r.SHRIMP_LIGHT.radius > 800);
    assert.equal(sub.isSubSilent({ lightsOn: false, thrusting: false, drilling: false, speed: 0 }), true, 'Her lantern is not her floodlights');
  }
  // The first trip is told once per save.
  {
    const s = fresh();
    r.seatRider(s, id('ray'));
    assert.equal(r.firstRide(s), null, 'Not while berthed');
    s.sub.docked = false;
    s.sub.aboard = true;
    assert.deepEqual(r.firstRide(s).map((c) => c.species), ['ray']);
    assert.equal(r.firstRide(s), null);
    assert.equal(r.firstRide(out()), null, 'No riders, nothing to say');
  }
  // A rider makes nothing at home while she is out, and everything as usual when she is berthed.
  {
    const layout = { pieces: [{ id: 3, kind: 'gtank', gx: 0, gy: 0, rot: 0 }], powered: new Set([3]), links: new Map(), count: () => 0, powerRate: () => 1 };
    const run = (docked, riding) => {
      const s = fresh();
      s.creatures = [creature(id('ray'), 'ray'), creature(id('eel'), 'eel')];
      care.tankDataFor(s, 3).plant = 'grass';
      care.tankDataFor(s, 3).sanctuaryPlants = ['grass', 'lumen'];
      if (riding) r.seatRider(s, id('ray'));
      s.sub.docked = docked;
      care.tickCare(s, layout, 30);
      const [ray, eel] = s.creatures;
      return { ray: ray.make, eel: eel.make, fed: ray.fed, s };
    };
    const away = run(false, true);
    assert.equal(away.ray, 0, 'Nothing while she is out');
    assert.ok(away.eel > 0, 'Others carry on');
    assert.ok(away.fed < 1, 'It still gets hungry');
    assert.equal(away.s.creatures.length, 2, 'Still in its tank');
    assert.equal(care.makeRate(away.s, layout, away.s.creatures[0]).perMin, 0);
    assert.match(care.careExplain(away.s, layout, away.s.creatures[0]).text, /Riding in KS-1/);
    assert.deepEqual(care.treatRecipients(away.s, 3, away.s.creatures, 'mineral').map((c) => c.species), ['eel']);
    const home = run(true, true);
    assert.equal(home.ray, run(true, false).ray);
    assert.ok(home.ray > 0);
    assert.ok(run(false, false).ray > 0, 'No riders, no cost');
  }
  // Saves: the riders come back, an old save has none, and a bad field is dropped.
  {
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    const reload = (s) => {
      store.set('fathomlight.save.v1', JSON.stringify(s));
      return state.loadSave(0, 0).data.sub;
    };
    const s = fresh();
    r.seatRider(s, id('ray'));
    r.seatRider(s, id('eel'));
    assert.deepEqual(reload(s).riders, [id('ray'), id('eel')]);
    delete s.sub.riders;
    assert.equal(reload(s).riders, undefined);
    for (const bad of [[1, 2, 3], ['1'], [1.5], 'ray', { 0: 1 }]) {
      s.sub.riders = bad;
      assert.equal(reload(s).riders, undefined, JSON.stringify(bad));
    }
    delete globalThis.localStorage;
  }
  console.log('Riders: eligibility, seats, every perk, the cost at home and saves pass');
} finally {
  await server.close();
}
