/**
 * Beyond Earth (Nov 27, 2026): Node checks for Europa's rules (src/game/europa.ts) and shape
 * (src/world/europaTerrain.ts). Run from scripts/test-progression.mjs, or on its own:
 *   node scripts/test-europa.mjs
 */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export async function runEuropaChecks(server) {
  const [state, E, T, terrain] = await Promise.all([
    server.ssrLoadModule('/src/game/state.ts'),
    server.ssrLoadModule('/src/game/europa.ts'),
    server.ssrLoadModule('/src/world/europaTerrain.ts'),
    server.ssrLoadModule('/src/world/terrain.ts'),
  ]);
  const R = await server.ssrLoadModule('/src/game/rayCall.ts');
  const fresh = () => {
    const s = state.freshSave(0, 0);
    s.sanctum.contact = true;
    s.petrel = { done: 5, parts: 0, progress: 0 };
    return s;
  };

  // The shape: open water between the ice and the seabed everywhere a diver can be, walls at both ends.
  for (let x = 200; x < T.ICE_WALL_X - 300; x += 50) assert.ok(T.floorY(x) - T.ceilY(x) > 120, `Room to swim at x ${x}`);
  assert.ok(T.europaSolid(30, 600) && T.europaSolid(T.EUROPA_W - 30, 600), 'Walls at both ends');
  const sp = T.habSpawn();
  assert.ok(!T.europaSolid(sp.x, sp.y), 'Kestrel comes out of the hab into open water');
  assert.ok(T.habAir(T.LANDER.x, T.ceilY(T.LANDER.x) + 150), 'There is air under the hab');
  for (const s of E.EUROPA_SPOTS) assert.ok(!T.europaSolid(s.x, s.y + (s.kind === 'rime' ? 8 : -6)), `${s.id} can be reached`);
  for (const g of E.GLYPHS) assert.ok(!T.europaSolid(g.x, g.y), `Glyph ${g.id} is in open water`);

  // A called floe ray finds its way round ice, never through it, and gives up when it can't.
  {
    const solid = (x, y) => T.europaSolid(x, y) || T.europaSolid(x + 80, y) || T.europaSolid(x - 80, y) || T.europaSolid(x, y - 26) || T.europaSolid(x, y + 26);
    const call = (ray, tx, ty, isSolid = solid) => {
      const c = R.newRayCall();
      for (let t = 0; t < 60; t += 1 / 60) {
        const got = R.stepRayCall(ray, c, tx, ty + 40, 1 / 60, isSolid);
        assert.ok(!isSolid(ray.x, ray.y), 'The ray stays out of the ice');
        if (got !== 'coming') return got;
      }
      return 'never';
    };
    for (const [from, to] of [[[1300, 800], [5600, 700]], [[9600, 160], [12600, 160]], [[12600, 700], [9600, 200]]])
      assert.equal(call({ x: from[0], y: from[1] }, to[0], to[1]), 'here', `Called from ${from} to ${to}, the ray arrives`);
    assert.equal(call({ x: 0, y: 0 }, 1000, 0, (x) => x > 400), 'lost', 'Behind a solid wall, it gives up');
  }

  // KD-1 keeps the old load separate from anything Kestrel gathers during the delivery.
  {
    const s = fresh();
    s.playSeconds = 20.5;
    const bag = E.europaBag(s);
    bag.rime = 3;
    bag.shard = 1;
    assert.equal(E.loadCargo(s), 4);
    assert.equal(bag.rime, 0);
    assert.equal(s.europa.stores.rime, 0, 'Nothing is stored until it gets there');
    bag.rime = 1;
    assert.equal(E.dropCargo(s), 4);
    assert.equal(s.europa.stores.rime, 3);
    assert.equal(bag.rime, 1);
    assert.equal(E.dropCargo(s), 0);

    // What KD-1 welds next: the base's frames before the fitting, and welding it through finishes it.
    assert.equal(E.europaWeld(s), null);
    s.europa.base = { pieces: [{ id: 1, kind: 'workshop', gx: 0, gy: 0, progress: 0 }], nextId: 2 };
    s.europa.welding = { id: 'bell', progress: 0 };
    E.europaWeld(s).progress = 1;
    assert.equal(E.tickBase(s, 0)?.kind, 'workshop');
    const fit = E.europaWeld(s);
    assert.ok(Math.abs(fit.rect.x + fit.rect.w / 2 - E.BELL_AT.x) < 1, 'Then the bell, where it will hang');
    fit.progress = 1;
    assert.equal(E.tickEuropa(s, 0), 'bell');
    assert.equal(E.europaWeld(s), null);
  }

  // The solidity hook: while set, isSolid() is Europa's; cleared, Earth's again.
  const earthAt = terrain.isSolid(sp.x, sp.y);
  terrain.setSolidOverride(T.europaSolid);
  assert.equal(terrain.isSolid(sp.x, sp.y), false);
  assert.equal(terrain.isSolid(30, 600), true);
  terrain.setSolidOverride(null);
  assert.equal(terrain.isSolid(sp.x, sp.y), earthAt, 'Earth terrain is untouched once the hook is cleared');

  // Launch needs the whole ship.
  {
    const s = fresh();
    assert.ok(E.canLaunch(s));
    s.petrel.done = 4;
    assert.ok(!E.canLaunch(s), 'No launch before the ship is whole');
  }

  // Arriving, gathering (regrow), glyphs, building, and the trip home.
  {
    const s = fresh();
    assert.equal(E.arrive(s), true, 'First arrival');
    assert.equal(E.arrive(s), false, 'Not the first any more');
    assert.ok(s.europa.here && s.europa.scans.includes('eu_ice'));
    const brine = E.EUROPA_SPOTS.find((q) => q.kind === 'brine');
    assert.ok(E.takeSpot(s, brine));
    assert.ok(!E.takeSpot(s, brine), 'A taken spot is gone…');
    s.playSeconds += E.EUROPA_REGROW;
    assert.ok(E.takeSpot(s, brine), '…until it grows back');
    // Carried in the dive bag like on Earth (Colin, Nov 28, 2026), and unloaded at the hab.
    assert.equal(s.europa.bag.brine, 2);
    assert.equal(s.europa.stores.brine, 0, 'Nothing reaches the hab until it is unloaded');
    assert.equal(state.carriedKg(s), 2 * E.EUROPA_MAT.brine.kg, 'It weighs in the bag');
    assert.equal(E.unloadEuropa(s), 2);
    assert.equal(s.europa.stores.brine, 2);
    assert.equal(s.europa.bag.brine, 0);
    // A full bag takes no more; Earth's ore in it counts too.
    s.bag.ore = 6;
    s.europa.bag.rime = 2;
    const rime = E.EUROPA_SPOTS.find((q) => q.kind === 'rime');
    assert.ok(!E.euBagHasRoom(s, 'brine') && !E.takeSpot(s, E.EUROPA_SPOTS.find((q) => q.kind === 'brine' && q.id !== brine.id)), 'No room for 2 kg of brine at 21 + 2 kg');
    assert.ok(E.takeSpot(s, rime), 'One more rime still fits (24 kg)');
    // The ray's saddle pouch makes room while riding.
    s.europa.ray = { trust: 3, x: 0, y: 0, riding: true, learned: ['saddle'], gear: ['saddle'] };
    assert.ok(E.euBagHasRoom(s, 'brine'), 'The pouch carries more');
    s.europa.ray = undefined;
    s.bag.ore = 0;
    s.europa.bag = { rime: 0, brine: 0, frond: 0 };

    assert.match(E.startModule(s, 'still'), /glyph/, 'Pieces must be learned from a glyph first');
    assert.ok(E.readGlyph(s, E.GLYPHS.find((g) => g.id === 'still')));
    assert.ok(s.europa.learned.includes('still'));
    assert.match(E.startModule(s, 'still'), /Still needs/);
    s.europa.stores = { rime: 10, brine: 10, frond: 10 };
    assert.equal(E.startModule(s, 'still'), null);
    assert.match(E.startModule(s, 'still'), /welding/);
    let done = null;
    for (let i = 0; i < 100 && !done; i++) done = E.tickEuropa(s, 1);
    assert.equal(done, 'still');
    assert.deepEqual(E.fuelCost(s), E.FUEL_COST_STILL, 'The still halves the fuel');

    const before = { ...s.europa.stores };
    assert.equal(E.flyHome(s), null);
    assert.equal(s.europa.here, false);
    assert.equal(s.europa.stores.brine, before.brine - E.FUEL_COST_STILL.brine, 'The trip home costs Europa brine');
    assert.ok(E.canLaunch(s), 'Flying back out is free');
  }

  // Never stranded: one sweep of the spots near the hab pays for the trip home (before the still).
  {
    const near = E.EUROPA_SPOTS.filter((q) => Math.abs(q.x - T.LANDER.x) < 3500);
    const have = { rime: 0, brine: 0, frond: 0 };
    for (const q of near) have[q.kind]++;
    for (const [k, n] of Object.entries(E.FUEL_COST)) assert.ok(have[k] >= n, `Enough ${k} near the hab for the fuel home`);
  }

  // Saves: Europa survives a save and load, and malformed fields are dropped.
  {
    const s = fresh();
    E.arrive(s);
    s.europa.stores.rime = 4;
    s.europa.built = ['bell', 'nonsense'];
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    store.set('fathomlight.save.v1', JSON.stringify(s));
    const loaded = state.loadSave(0, 0).data;
    assert.equal(loaded.europa.here, true);
    assert.equal(loaded.europa.stores.rime, 4);
    assert.deepEqual(loaded.europa.built, ['bell'], 'Unknown pieces are dropped');
    delete s.europa;
    store.set('fathomlight.save.v1', JSON.stringify(s));
    assert.equal(state.loadSave(0, 0).data.europa, undefined, 'Saves that never went load as before');
    delete globalThis.localStorage;
  }

  // The floe ray: befriended with fronds, its gear unlocked one piece at a time.
  {
    const s = fresh();
    E.arrive(s);
    assert.equal(E.offerFrond(s), 'no-frond', 'It wants frost fronds');
    s.europa.stores.frond = 10;
    for (let i = 1; i < E.RAY_TRUST; i++) assert.equal(E.offerFrond(s), 'trusting');
    assert.equal(E.offerFrond(s), 'trusts');
    assert.ok(E.rayTrusts(s));
    assert.deepEqual(s.europa.ray.learned, ['saddle'], 'Only the saddle unlocks with trust');
    assert.match(E.startGear(s, 'bladder'), /Not learned/, 'The bladder needs its glyph');
    E.readGlyph(s, E.GLYPHS.find((g) => g.id === 'bladder'));
    assert.ok(s.europa.ray.learned.includes('bladder'));
    assert.ok(!s.europa.ray.learned.includes('crest') && !s.europa.ray.learned.includes('gland'), 'The crest and gland wait for their own glyphs');
    s.europa.stores = { rime: 20, brine: 20, frond: 20 };
    assert.equal(E.startGear(s, 'saddle'), null);
    assert.match(E.startGear(s, 'bladder'), /vat/, 'One thing grows at a time');
    let got = null;
    for (let i = 0; i < 100 && !got; i++) got = E.tickRayGear(s, 1);
    assert.equal(got, 'saddle');
    assert.ok(E.hasRayGear(s, 'saddle'));
    // The passage: only a ridden ray with an air bladder crosses.
    s.europa.ray.riding = true;
    assert.ok(!E.canCrossPassage(s));
    // The animals' loop (Nov 29, 2026): the bladder is grown from a rime moth's frost scale.
    assert.match(E.startGear(s, 'bladder'), /frost scale/);
    E.productsOf(s).scale = 1;
    assert.equal(E.startGear(s, 'bladder'), null);
    assert.equal(s.europa.products.scale, 0, 'The scale is used up');
    for (let i = 0; i < 100 && !E.hasRayGear(s, 'bladder'); i++) E.tickRayGear(s, 1);
    assert.ok(E.canCrossPassage(s));
    // The crest breaks the skylight and thin floes; nothing breaks without it.
    assert.equal(E.breakIce(s, 'skylight'), false, 'No crest, no breaking');
    E.readGlyph(s, E.GLYPHS.find((g) => g.id === 'crest'));
    assert.equal(E.startGear(s, 'crest'), null);
    for (let i = 0; i < 100 && !E.hasRayGear(s, 'crest'); i++) E.tickRayGear(s, 1);
    assert.equal(E.breakIce(s, 'skylight'), true);
    assert.equal(E.breakIce(s, 'skylight'), false, 'Only once');
    assert.equal(E.breakIce(s, 'thin-a'), true);
    T.setEuropaBroken(true, ['thin-a']);
    assert.equal(T.ceilY(T.SKYLIGHT.x), T.OPEN, 'The skylight opens to the surface');
    assert.ok(T.openToSky(T.FLOES.find((f) => f.id === 'thin-a').x), 'A broken floe is open water');
    T.setEuropaBroken(false, []);
    // Saves keep the ray (never riding on load).
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    store.set('fathomlight.save.v1', JSON.stringify(s));
    const loaded = state.loadSave(0, 0).data;
    assert.equal(loaded.europa.ray.trust, E.RAY_TRUST);
    assert.deepEqual(loaded.europa.ray.gear, ['saddle', 'bladder', 'crest']);
    assert.equal(loaded.europa.ray.riding, false);
    assert.equal(loaded.europa.skylight, true);
    delete globalThis.localStorage;
  }

  // The floe field and the passage: open to the sky between floes, solid floes, a roofed passage.
  {
    const mid = (T.PASSAGE.x0 + T.PASSAGE.x1) / 2;
    assert.ok(T.inPassage(mid));
    assert.ok(!T.europaSolid(mid, (T.PASSAGE.roof + T.PASSAGE.floor) / 2), 'The passage is open water');
    assert.ok(T.europaSolid(mid, 600), 'with ice above it');
    const f = T.FLOES.find((q) => !q.thin);
    assert.ok(T.europaSolid(f.x, 20), 'Floes are solid');
    const lead = (T.FLOES[0].x + T.FLOES[0].w / 2 + T.FLOES[1].x - T.FLOES[1].w / 2) / 2;
    assert.ok(T.openToSky(lead) && !T.europaSolid(lead, 40), 'A lead between floes reaches the surface');
    for (const g of E.GLYPHS) assert.ok(!T.europaSolid(g.x, g.y), `Glyph ${g.id} is reachable`);
  }

  // Biome 3: the warm deep's shape, and the kin.
  {
    const mid = (T.ABYSS.x0 + T.ABYSS.x1) / 2;
    for (const y of [1200, 2700, 3800]) assert.ok(!T.europaSolid(mid, y), `The abyss is open water at y ${y}`);
    assert.ok(T.inBlackWater(mid, 2700) && !T.inBlackWater(mid, 3800), 'Black water halfway down, warm water below');
    assert.ok(T.inWarmDeep(T.HEARTH.x, T.HEARTH.y));
    assert.ok(!T.europaSolid(T.HEARTH.x, T.HEARTH.y - 80), 'Kestrel can reach the hearth');
    for (const v of T.DEAD_VENTS) assert.ok(!T.europaSolid(v.x, T.floorY(v.x) - 180), `Vent ${v.id} can be reached`);

    const s = fresh();
    E.arrive(s);
    s.europa.stores = { rime: 30, brine: 30, frond: 30 };
    assert.match(E.ventNeeds(s, 'v1'), /song/, 'The song comes first');
    assert.match(E.makeCore(s), /kin/);
    assert.equal(E.meetKin(s), true);
    assert.equal(E.meetKin(s), false, 'Once');
    assert.match(E.makeCore(s), /still/, 'Cores need the Brine still');
    s.europa.built.push('still');
    assert.equal(E.makeCore(s), null);
    assert.equal(E.makeCore(s), null);
    assert.equal(E.makeCore(s), null);
    assert.equal(s.europa.kin.cores, 3);
    assert.equal(E.ventNeeds(s, 'v1'), null, 'The near vent takes only a core');
    assert.ok(E.rekindle(s, 'v1'));
    assert.ok(!E.rekindle(s, 'v1'), 'Once');
    s.bag.ore = 2;
    assert.match(E.ventNeeds(s, 'v2'), /Earth/, 'The far vents need Earth’s vent ore');
    s.bag.ore = 2 * E.EARTH_ORE_PER_VENT;
    assert.ok(E.rekindle(s, 'v2') && E.rekindle(s, 'v3'));
    assert.equal(s.bag.ore, 0, 'The ore comes out of the dive bag');
    assert.ok(E.kinRestored(s));
    assert.equal(E.kinLight(s), 1);
    // Saves keep the kin.
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    store.set('fathomlight.save.v1', JSON.stringify(s));
    const loaded = state.loadSave(0, 0).data;
    assert.deepEqual(loaded.europa.kin, { met: true, vents: ['v1', 'v2', 'v3'], cores: 0 });
    delete globalThis.localStorage;
    assert.equal(E.linneaEuropa(s).length, 2);
  }

  // The supply line: order from Earth's storage, a pod lands after the flight, its ore lights a far vent.
  {
    const s = fresh();
    E.arrive(s);
    s.stored.ore = 10;
    s.stored.copper = 3;
    assert.equal(E.podCapacity(s), E.SUPPLY_LEVELS[0].kg, 'The pod starts at the first level');
    assert.ok(E.sendPod(s, {}), 'An empty order is refused');
    assert.ok(E.sendPod(s, { ore: 4 }), 'Four ore (14 kg) is too heavy for the first pod');
    assert.ok(E.sendPod(s, { ore: 11 }), 'More than Earth has is refused');
    assert.equal(E.sendPod(s, { ore: 2 }), null, 'Two ore fit');
    assert.equal(s.stored.ore, 8, 'Taken from Earth storage when sent');
    assert.ok(E.sendPod(s, { ore: 1 }), 'One pod at a time');
    s.playSeconds += E.POD_FLIGHT - 1;
    assert.equal(E.tickSupply(s), null, 'Not landed yet');
    s.playSeconds += 1;
    assert.deepEqual(E.tickSupply(s), { ore: 2 }, 'Lands when due');
    assert.equal(s.europa.supply.cargo.ore, 2);
    assert.equal(E.tickSupply(s), null, 'Lands once');
    // Upgrading costs Europa materials.
    assert.ok(E.upgradeSupply(s), 'Needs materials');
    s.europa.stores = { rime: 20, brine: 20, frond: 20 };
    assert.equal(E.upgradeSupply(s), null);
    assert.equal(E.podCapacity(s), E.SUPPLY_LEVELS[1].kg);
    assert.equal(E.sendPod(s, { ore: 5 }), null, 'A bigger pod carries five');
    s.playSeconds += E.POD_FLIGHT;
    E.tickSupply(s);
    assert.equal(E.oreAtHand(s), 7);
    // The crate's ore lights a far vent (the bag's is untouched while the crate has enough).
    const k = E.kinOf(s);
    k.met = true;
    k.cores = 2;
    s.bag.ore = 1;
    assert.equal(E.ventNeeds(s, 'v2'), null);
    assert.ok(E.rekindle(s, 'v2'));
    assert.equal(s.europa.supply.cargo.ore, 3);
    assert.equal(s.bag.ore, 1);
    // Three in the crate and one in the bag make up the next vent's four.
    assert.ok(E.rekindle(s, 'v3'));
    assert.equal(s.europa.supply.cargo.ore, 0);
    assert.equal(s.bag.ore, 0);
    // Saves keep the line, a pod in flight included; a malformed one never blocks a load.
    E.sendPod(s, { copper: 3 });
    const store = new Map();
    globalThis.localStorage = { getItem: (k2) => store.get(k2) ?? null, setItem: (k2, v) => store.set(k2, String(v)), removeItem: (k2) => store.delete(k2) };
    store.set('fathomlight.save.v1', JSON.stringify(s));
    let loaded = state.loadSave(0, 0).data;
    assert.equal(loaded.europa.supply.level, 2);
    assert.deepEqual(loaded.europa.supply.pod.items, { copper: 3 });
    store.set('fathomlight.save.v1', JSON.stringify({ ...s, europa: { ...s.europa, supply: { level: 'x', pod: { arriveAt: 'soon' }, cargo: { ore: -4, bogus: 3 } } } }));
    loaded = state.loadSave(0, 0).data;
    assert.deepEqual(loaded.europa.supply, { level: 1, pod: undefined, cargo: {} });
    delete globalThis.localStorage;
  }

  // The cold tank (Colin, Nov 28, 2026): young caught in the jar grow up, make materials and breed.
  {
    for (const y of E.YOUNG_SPOTS) assert.ok(!T.europaSolid(y.x, y.y), `Young ${y.id} is in open water`);
    const s = fresh();
    E.arrive(s);
    const moth = E.YOUNG_SPOTS.find((y) => y.species === 'moth');
    assert.ok(E.catchYoung(s, moth), 'No tank yet, nowhere to keep it');
    s.europa.built.push('tank');
    s.jar = { species: 'ray' };
    assert.ok(E.catchYoung(s, moth), 'An Earth creature in the jar would freeze');
    s.jar = null;
    assert.equal(E.catchYoung(s, moth), null);
    assert.equal(s.europa.jar, 'moth');
    assert.ok(!E.youngPresent(s, moth), 'Caught, it is gone for a while');
    assert.ok(E.catchYoung(s, E.YOUNG_SPOTS.find((y) => y.id === 'moth-b')), 'One in the jar at a time');
    assert.equal(E.releaseToTank(s), 'moth');
    assert.equal(s.europa.jar, undefined);
    const t = s.europa.coldTank;
    assert.equal(t.creatures.length, 1);
    assert.equal(E.tankFed(s), 1, 'A new tank starts fed…');
    assert.equal(E.tankChill(s), 1, '…and cold');
    // Phase 2 care (Nov 28, 2026): fed and cold make a lone moth content (two needs of three): it grows at full speed.
    s.playSeconds += E.TANK_GROW;
    assert.deepEqual(E.tickColdTank(s).grew, ['moth'], 'Grown in TANK_GROW while content');
    assert.ok(t.creatures[0].grown);
    // It makes rime while content, and stops once the feed has run down (lonely and hungry is one need of three).
    s.playSeconds += E.TANK_MAKE * 10;
    E.tickColdTank(s);
    assert.ok(t.tray.rime >= 1 && t.tray.rime < E.TRAY_MAX, `It made some rime, then stopped hungry (${t.tray.rime})`);
    assert.ok(E.tankFed(s) === 0 && !E.isContent(s, t.creatures[0]));
    // Feeding takes a frost frond; chilling a rime crystal.
    assert.ok(E.feedTank(s), 'Feeding needs a frond in the stores');
    s.europa.stores = { rime: 5, brine: 5, frond: 5 };
    assert.equal(E.feedTank(s), null);
    assert.equal(E.chillTank(s), null);
    assert.deepEqual(s.europa.stores, { rime: 4, brine: 5, frond: 4, shard: 0 });
    assert.ok(E.isContent(s, t.creatures[0]), 'Fed and cold again: content');
    s.playSeconds += E.TANK_MAKE * 10;
    E.tickColdTank(s);
    assert.equal(t.tray.rime, E.TRAY_MAX, 'Content again: the tray fills and stops');
    // (It made frost scales too, its own product: the tray's count includes them.)
    assert.equal(E.takeTray(s), E.TRAY_MAX + (s.europa.products?.scale ?? 0));
    assert.equal(s.europa.stores.rime, 4 + E.TRAY_MAX);
    // A neglected young grows at a quarter speed.
    {
      const s2 = fresh();
      E.arrive(s2);
      s2.europa.built.push('tank');
      s2.europa.jar = 'krill';
      E.releaseToTank(s2);
      const t2 = s2.europa.coldTank;
      t2.fedAt = t2.chillAt = s2.playSeconds - 10 * 3600;
      s2.playSeconds += E.TANK_GROW;
      E.tickColdTank(s2);
      const g = t2.creatures[0].growth;
      assert.ok(Math.abs(g - 0.25) < 0.02, `Hungry, warm and alone: a quarter speed (${g})`);
    }
    // Two content grown moths breed young, up to the tank's size; bred young can carry a look.
    t.creatures.push({ id: t.nextId++, species: 'moth', born: s.playSeconds - E.TANK_GROW, lastMake: s.playSeconds, grown: true, growth: 1, make: 0, trait: 'radiant' });
    let born = 0;
    for (let i = 0; i < 20; i++) {
      E.feedTank(s);
      E.chillTank(s);
      s.europa.stores = { rime: 9, brine: 9, frond: 9 };
      s.playSeconds += E.TANK_LAY;
      born += E.tickColdTank(s, () => 0.01).born.length;
    }
    assert.equal(t.creatures.length, E.TANK_SIZE, 'Breeding stops when the tank is full');
    assert.ok(born >= E.TANK_SIZE - 2);
    assert.ok(t.creatures.some((c) => c.trait === 'radiant' && c.id > 2), 'A radiant parent can pass it on');
    // Inheritance: plain parents mostly have plain young; radiance stays rare.
    let radiant = 0;
    for (let i = 0; i < 1000; i++) if (E.inheritTrait({ trait: undefined }, { trait: undefined }) === 'radiant') radiant++;
    assert.ok(radiant > 10 && radiant < 90, `Radiant young are rare (${radiant} in 1000)`);
    // Saves keep the tank; a malformed one never blocks a load.
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    store.set('fathomlight.save.v1', JSON.stringify(s));
    let loaded = state.loadSave(0, 0).data;
    assert.equal(loaded.europa.coldTank.creatures.length, E.TANK_SIZE);
    assert.ok(loaded.europa.coldTank.creatures.some((c) => c.trait === 'radiant'), 'Traits are saved');
    assert.equal(typeof loaded.europa.coldTank.fedAt, 'number', 'So is the last feed');
    assert.ok(loaded.europa.built.includes('tank'));
    store.set('fathomlight.save.v1', JSON.stringify({ ...s, europa: { ...s.europa, jar: 'shark', coldTank: { creatures: [{ species: 'dragon' }, { species: 'krill', born: 'x' }], tray: { rime: 99 } } } }));
    loaded = state.loadSave(0, 0).data;
    assert.equal(loaded.europa.jar, undefined);
    assert.equal(loaded.europa.coldTank.creatures.length, 1);
    assert.equal(loaded.europa.coldTank.tray.rime, 3);
    delete globalThis.localStorage;
  }

  // Phase 2: floe ray calves (the pen, courting, the egg case, feeding, the pack ray) and Linnea's requests.
  {
    const s = fresh();
    E.arrive(s);
    s.europa.ray = { trust: 3, x: 9800, y: 500, riding: false, learned: ['saddle'], gear: ['saddle'] };
    assert.ok(E.courtRays(s), 'No pen yet');
    s.europa.built.push('pen');
    assert.ok(E.courtRays(s), 'Kestrel has to be riding');
    s.europa.ray.riding = true;
    assert.equal(E.courtRays(s), null);
    assert.equal(s.europa.ray.calf.stage, 'egg');
    assert.ok(E.courtRays(s), 'One calf at a time');
    s.playSeconds += E.CALF_HATCH;
    assert.equal(E.tickRayCalf(s), 'hatched');
    // It only grows while fed.
    s.playSeconds += 600;
    E.tickRayCalf(s);
    assert.equal(s.europa.ray.calf.growth, 0, 'Unfed, the calf does not grow');
    assert.ok(E.feedCalf(s), 'Feeding needs fronds');
    s.europa.stores = { rime: 0, brine: 0, frond: 40 };
    for (let i = 0; i < 10 && s.europa.ray.calf.stage !== 'grown'; i++) {
      assert.equal(E.feedCalf(s), null);
      s.playSeconds += E.CALF_FEED_LASTS * 0.8;
      E.tickRayCalf(s);
    }
    assert.equal(s.europa.ray.calf.stage, 'grown', 'Fed, the calf grows up');
    assert.ok(s.europa.stores.frond < 40, 'It ate fronds');
    s.europa.ray.riding = false;
    assert.equal(state.bagLimits(s).max, state.BAG_MAX_KG + E.RAY_PACK.max, 'Off the ray, the pack ray still carries some of the load');
    assert.ok(E.hasPackRay(s));
    // Linnea's requests, in order; each met pays into the hab's stores.
    s.europa.built.push('tank');
    assert.equal(E.currentRequest(s).id, 'moths');
    assert.equal(E.claimRequest(s), 'Not yet.');
    s.europa.coldTank = { creatures: [1, 2].map((id) => ({ id, species: 'moth', born: 0, grown: true, lastMake: 0, growth: 1, make: 0 })), tray: { rime: 0, brine: 0, frond: 0 }, lastLay: {}, nextId: 3 };
    const fr = s.europa.stores.frond;
    assert.deepEqual(E.claimRequest(s), { frond: 3, brine: 2 });
    assert.equal(s.europa.stores.frond, fr + 3);
    assert.equal(E.currentRequest(s).id, 'trio', 'On to the next');
    // Saves keep the calf and the requests; a malformed calf never blocks a load.
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    store.set('fathomlight.save.v1', JSON.stringify(s));
    let loaded = state.loadSave(0, 0).data;
    assert.equal(loaded.europa.ray.calf.stage, 'grown');
    assert.equal(loaded.europa.requestsDone, 1);
    assert.ok(loaded.europa.built.includes('pen'));
    store.set('fathomlight.save.v1', JSON.stringify({ ...s, europa: { ...s.europa, ray: { ...s.europa.ray, calf: { stage: 'dragon' } } } }));
    loaded = state.loadSave(0, 0).data;
    assert.equal(loaded.europa.ray.calf, undefined);
    delete globalThis.localStorage;
  }

  // Phase 3: workshops make parts, parts build rooms, rooms grow materials; the tank extension.
  {
    const s = fresh();
    E.arrive(s);
    s.europa.stores = { rime: 30, brine: 30, frond: 30 };
    // The rooms they go in (the base is checked on its own below).
    s.europa.base = { pieces: [{ id: 1, kind: 'workshop', gx: 7, gy: 0 }, { id: 2, kind: 'greenhouse', gx: 9, gy: 0 }, { id: 3, kind: 'tankroom', gx: 3, gy: 0 }], nextId: 4 };
    assert.ok(E.queuePart(s, 'glass', 1), 'No kiln yet');
    const weld = (id) => {
      if (!s.europa.learned.includes(id)) s.europa.learned.push(id);
      assert.equal(E.startModule(s, id), null, `Start ${id}`);
      E.tickEuropa(s, E.EUROPA_MODULES[id].seconds + 1);
      assert.ok(s.europa.built.includes(id), `${id} built`);
    };
    weld('kiln');
    assert.ok(!s.europa.learned.includes('garden'), 'The garden needs the loom too');
    weld('loom');
    assert.ok(s.europa.learned.includes('garden'), 'Kiln and loom: the core draws the frond garden');
    // Parts: the materials are taken when the workshop is set going, and it works on the play clock.
    assert.equal(E.queuePart(s, 'glass', 3), null);
    assert.equal(s.europa.stores.rime, 30 - 9 - 4 - 2, 'Three ice glass take nine rime (after the kiln and loom)');
    assert.equal(E.queuePart(s, 'weave', 2), null);
    s.playSeconds += E.EUROPA_PART.glass.seconds * 3 + 1;
    const made = E.tickProduction(s).made;
    assert.equal(made.filter((p) => p === 'glass').length, 3);
    assert.equal(s.europa.parts.glass, 3);
    assert.equal(s.europa.parts.weave, 2);
    // A room is built from parts.
    s.europa.parts.glass = 1;
    assert.match(E.startModule(s, 'garden'), /ice glass/, 'Short of parts');
    s.europa.parts.glass = 3;
    weld('garden');
    assert.equal(s.europa.parts.glass, 1, 'The garden took two ice glass');
    // The garden grows fronds by itself, up to the cap.
    const f0 = s.europa.stores.frond;
    s.playSeconds += E.ROOM_MAKES.garden.every * 4 + 1;
    E.tickProduction(s);
    assert.equal(s.europa.stores.frond, f0 + 4, 'A frond every 5 minutes');
    s.europa.stores.frond = E.ROOM_STORE_CAP;
    s.playSeconds += E.ROOM_MAKES.garden.every * 4;
    E.tickProduction(s);
    assert.equal(s.europa.stores.frond, E.ROOM_STORE_CAP, 'It rests when the stores are full');
    // The tank extension: room for 10.
    s.europa.built.push('tank');
    weld('press');
    assert.ok(s.europa.learned.includes('bigtank') && s.europa.learned.includes('crib') && s.europa.learned.includes('pan'));
    s.europa.parts = { glass: 9, weave: 9, salt: 9 };
    assert.equal(E.tankSize(s), E.TANK_SIZE);
    weld('bigtank');
    assert.equal(E.tankSize(s), 10);
    // Saves keep it all; a malformed queue never blocks a load.
    E.queuePart(s, 'salt', 2);
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    store.set('fathomlight.save.v1', JSON.stringify(s));
    let loaded = state.loadSave(0, 0).data;
    assert.ok(loaded.europa.built.includes('bigtank') && loaded.europa.built.includes('garden'));
    assert.equal(loaded.europa.queue.salt.n, 2);
    assert.equal(loaded.europa.parts.glass, 5, 'Nine, less the four the extension took');
    store.set('fathomlight.save.v1', JSON.stringify({ ...s, europa: { ...s.europa, parts: 'lots', queue: { glass: { n: 'x' }, magic: { n: 3 } }, roomProg: { nope: 0.5 } } }));
    loaded = state.loadSave(0, 0).data;
    assert.equal(loaded.europa.parts, undefined);
    assert.deepEqual(loaded.europa.queue, {});
    assert.deepEqual(loaded.europa.roomProg, {});
    delete globalThis.localStorage;
  }

  // The base (Nov 28, 2026): rooms and corridors on a grid beside the hab; fittings go inside rooms.
  {
    const s = fresh();
    E.arrive(s);
    s.europa.stores = { rime: 60, brine: 30, frond: 30 };
    assert.ok(E.baseKindLearned(s, 'corridor') && !E.baseKindLearned(s, 'workshop'), 'Corridors from the start; rooms once their fittings are drawn');
    assert.equal(E.placeBase(s, 'workshop', 7, 0), 'Not learned yet.');
    s.europa.learned.push('kiln');
    // The grid: the hab's cells, the edges, and joining up.
    assert.equal(E.cellOwner(s, 5, 1), 'hab');
    assert.match(E.canPlace(s, 'corridor', 5, 0), /already/);
    assert.match(E.canPlace(s, 'workshop', 20, 0), /fit/);
    assert.match(E.canPlace(s, 'corridor', 10, 0), /join/);
    assert.equal(E.canPlace(s, 'corridor', 7, 1), null, 'Beside the hab');
    assert.equal(E.canPlace(s, 'corridor', 5, 2), null, 'Under the hab');
    // The hab centred on its shaft.
    const habMid = E.cellXY(5, 0).x + E.BASE_CELL / 2;
    assert.ok(Math.abs(habMid - T.LANDER.x) < 1, 'Columns 4-6 are centred on the hab');
    // Every cell hangs below the ice and above the seabed.
    for (let gx = 0; gx < E.BASE_COLS; gx++) {
      const { x, y } = E.cellXY(gx, 0);
      for (const xx of [x, x + E.BASE_CELL]) {
        assert.ok(T.ceilY(xx) < y, `Row 0 is under the ice at x ${xx}`);
        assert.ok(T.floorY(xx) > E.cellXY(gx, E.BASE_ROWS - 1).y + E.BASE_CELL + 120, `Swimming room under the base at x ${xx}`);
      }
    }
    // Placing takes materials; KD-1 welds one frame at a time.
    assert.equal(E.startModule(s, 'kiln'), 'Build a workshop on the base first: it goes inside one.');
    assert.equal(E.placeBase(s, 'workshop', 7, 0), null);
    assert.equal(s.europa.stores.rime, 54);
    assert.equal(E.placeBase(s, 'corridor', 9, 0), null, 'A second piece queues, joined to the first');
    assert.match(E.startModule(s, 'kiln'), /workshop/, 'Not while the workshop is still a frame');
    assert.equal(E.tickBase(s, 10), null);
    const done = E.tickBase(s, E.BASE_KINDS.workshop.seconds);
    assert.equal(done?.kind, 'workshop');
    assert.equal(E.tickBase(s, 1), null, 'Then the corridor');
    assert.equal(E.tickBase(s, 20)?.kind, 'corridor');
    assert.equal(E.startModule(s, 'kiln'), null, 'The kiln goes in the workshop');
    const sp = E.fittingSpot(s, 'kiln');
    const win = E.windowRect(done);
    assert.ok(sp.x >= win.x && sp.x + sp.w <= win.x + win.w + 0.01 && sp.y >= win.y, 'The kiln shows through the workshop window');
    // Old saves: fittings built before the base move into rooms beside the hab, for free.
    const old = fresh();
    E.arrive(old);
    old.europa.built = ['still', 'kiln', 'loom', 'press', 'garden', 'tank', 'bigtank', 'pen'];
    old.europa.learned = [...old.europa.built];
    const moved = E.moveFittingsIndoors(old);
    assert.deepEqual(moved.sort(), ['greenhouse', 'moonpool', 'tankroom', 'workshop']);
    for (const f of old.europa.built) if (E.roomKindFor(f)) assert.ok(E.fittingSpot(old, f), `${f} has a room`);
    const cells = new Set();
    for (const p of old.europa.base.pieces) {
      assert.equal(p.progress, undefined, 'Built at once');
      const d = E.BASE_KINDS[p.kind];
      for (let i = 0; i < d.w; i++) for (let j = 0; j < d.h; j++) {
        const key = `${p.gx + i},${p.gy + j}`;
        assert.ok(!cells.has(key), 'No overlaps');
        cells.add(key);
      }
    }
    assert.deepEqual(E.moveFittingsIndoors(old), [], 'Only once');
    // Stage 2: the base on foot. Every room is reachable from the hab, by doors and ladders.
    const L = await server.ssrLoadModule('/src/interior/europaBaseLevel.ts');
    const level = L.buildEuropaLevel(old);
    assert.equal(level.rooms.length, 1 + old.europa.base.pieces.length, 'The hab and every room');
    assert.equal(L.reachableRooms(level), level.rooms.length, 'Every room can be walked to');
    assert.ok(level.map.every((r) => r.length === level.map[0].length), 'A rectangular map');
    const habOnly = L.buildEuropaLevel(fresh());
    assert.equal(habOnly.rooms.length, 1, 'Before any rooms: just the hab');
    assert.equal(L.reachableRooms(habOnly), 1);
    // A frame still being welded is not a room yet.
    const welding = structuredClone(old);
    welding.europa.base.pieces.push({ id: 99, kind: 'corridor', gx: 8, gy: 0, progress: 0.5 });
    assert.equal(L.buildEuropaLevel(welding).rooms.length, level.rooms.length);
    // Saves keep the base, and drop broken pieces.
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    s.europa.base.pieces.push({ id: 9, kind: 'castle', gx: 1, gy: 1 }, { id: 10, kind: 'corridor', gx: 40, gy: 0 });
    store.set('fathomlight.save.v1', JSON.stringify(s));
    const loaded = state.loadSave(0, 0).data;
    assert.deepEqual(loaded.europa.base.pieces.map((p) => p.kind), ['workshop', 'corridor']);
    assert.ok(loaded.europa.base.nextId >= 3);
    delete globalThis.localStorage;
  }

  // Biome 4, the crystal caverns (Nov 29, 2026).
  {
    const s = fresh();
    E.arrive(s);
    T.setEuropaBroken(false, [], []);
    // Room to swim (and for the ray) all the way through, between the cliff and the east end.
    for (let x = 14200; x < 17860; x += 25) assert.ok(T.floorY(x) - T.ceilY(x) > 250, `Room in the caverns at x ${x}`);
    // Biome 5 (Nov 29, 2026): on through the plume fields, with the fissures open to the sky.
    for (let x = 17860; x < 21880; x += 25) {
      const c = T.ceilY(x);
      if (c !== T.OPEN) assert.ok(T.floorY(x) - c > 250, `Room in the plume fields at x ${x}`);
    }
    for (const p of T.PLUMES) {
      assert.ok(T.openToSky(p.x), `${p.id}'s fissure is open to the sky`);
      assert.equal(T.plumeAt(p.x, 600), p);
      // It erupts part of each cycle, and sleeps the rest.
      let on = 0;
      for (let t = 0; t < T.PLUME_PERIOD; t += 0.1) if (T.plumeEruption(p, t) >= 0) on++;
      if (p.great) assert.ok([0, 1.3, 4.9, 7.7, 9.99].every((t) => T.plumeEruption(p, t) >= 0), 'The great plume never sleeps');
      else assert.ok(Math.abs(on / (T.PLUME_PERIOD * 10) - T.PLUME_ERUPT / T.PLUME_PERIOD) < 0.03, 'Eruptions last as long as they should');
    }
    assert.ok(T.europaSolid(T.PLUME_FIELD.x1 + 100, 800), 'The world ends past the plume fields');
    // The seals block the way until they are opened.
    for (const seal of T.SEALS) {
      const y = (T.ceilY(seal.x) + T.floorY(seal.x)) / 2;
      assert.ok(T.europaSolid(seal.x, y), `${seal.id} is shut`);
    }
    T.setEuropaBroken(false, [], ['mouth', 's1', 's2', 'crack']);
    for (const seal of T.SEALS) assert.ok(!T.europaSolid(seal.x, (T.ceilY(seal.x) + T.floorY(seal.x)) / 2), `${seal.id} open`);
    for (const c of E.CRYSTALS) assert.ok(!T.europaSolid(c.x, c.y), 'A singing crystal is in open water');
    for (const y of E.YOUNG_SPOTS) assert.ok(!T.europaSolid(y.x, y.y), `${y.id} can be reached`);
    assert.ok(T.caveAir(T.CAVE_AIR.x, T.ceilY(T.CAVE_AIR.x) + 30), 'Air under the hall’s vault');
    assert.ok(!T.caveAir(T.CAVE_AIR.x, T.floorY(T.CAVE_AIR.x) - 30), 'But not down by the floor');
    // The crystals before each seal ring all four notes, once each.
    for (const seal of ['s1', 's2']) assert.deepEqual(E.CRYSTALS.filter((c) => c.seal === seal).map((c) => c.note).sort(), [0, 1, 2, 3]);
    // Each seal's crystals lie between the seal before it and the seal itself.
    const sx = Object.fromEntries(T.SEALS.map((q) => [q.id, q.x]));
    for (const c of E.CRYSTALS) assert.ok(c.x > (c.seal === 's1' ? sx.mouth : sx.s1) && c.x < sx[c.seal], 'Crystals sit in the chamber before their seal');
    // The tune glyphs match the tunes.
    for (const g of E.GLYPHS.filter((q) => q.tune)) assert.deepEqual(g.tune.notes, E.TUNES[g.tune.seal]);
    T.setEuropaBroken(false, [], []);
    // The mouth opens only once the kin are whole.
    assert.match(E.singMouth(s), /kin/);
    E.kinOf(s).vents = ['v1', 'v2', 'v3'];
    assert.equal(E.singMouth(s), null);
    assert.ok(E.sealOpen(s, 'mouth'));
    // A tune: a wrong note starts it over (or counts as the first note, if it is).
    let p = 0;
    for (const n of [2, 0]) p = E.ringNote(s, 's1', p, n).progress;
    assert.equal(p, 2);
    let r = E.ringNote(s, 's1', p, 1);
    assert.ok(r.wrong && r.progress === 0, 'Wrong note: back to the start');
    r = E.ringNote(s, 's1', 1, 2);
    assert.ok(r.wrong && r.progress === 1, 'A wrong note that is the first note counts as the start');
    p = 0;
    for (const n of E.TUNES.s1) r = E.ringNote(s, 's1', p, n), (p = r.progress);
    assert.ok(r.opened && E.sealOpen(s, 's1'), 'The whole tune opens the first seal');
    p = 0;
    for (const n of E.TUNES.s2) r = E.ringNote(s, 's2', p, n), (p = r.progress);
    assert.ok(r.opened && E.sealOpen(s, 's2'), 'The second tune, with its repeated note, opens the second');
    assert.ok(!E.openCrack(s), 'The crack stays shut until the memory is heard');
    assert.ok(E.hearMemory(s) && !E.hearMemory(s), 'The memory is heard once');
    assert.ok(E.openCrack(s) && E.sealOpen(s, 'crack') && !E.openCrack(s), 'The memory opens the crack, once');
    // The landing beacon and the Petrel's hop.
    assert.match(E.hopPetrel(s), /beacon/);
    assert.ok(E.GLYPHS.some((g) => g.module === 'beacon' && g.x > T.PLUME_FIELD.x0), 'The beacon is learned in the plume fields');
    assert.ok(!T.europaSolid(E.BEACON_AT.x, E.BEACON_AT.y + 40), 'The beacon floats in open water');
    assert.ok(T.openToSky(E.BEACON_AT.x), 'Under the open sky');
    s.europa.built.push('beacon');
    s.europa.stores.brine = 0;
    assert.match(E.hopPetrel(s), /fuel/);
    s.europa.stores.brine = 3;
    assert.equal(E.hopPetrel(s), null);
    assert.equal(s.europa.stores.brine, 2);
    s.europa.built = s.europa.built.filter((b) => b !== 'beacon');
    // Song shards: a new material, carried and stored like the rest.
    assert.ok(!E.EUROPA_SPOTS.some((q) => q.kind === 'shard'), 'Song shards come only from bellwings (none lying about)');
    E.europaBag(s).shard = 1;
    assert.equal(state.carriedKg(s), 0.5);
    E.unloadEuropa(s);
    assert.equal(s.europa.stores.shard, 1);
    // Bellwings in the cold tank make shards.
    assert.equal(E.TANK_MAKES.bellwing, 'shard');
    // The resonator: learned from its glyph, built from shards (no room needed: it stands in the gate).
    assert.equal(E.roomKindFor('resonator'), null);
    s.europa.learned.push('resonator');
    s.europa.stores = { rime: 10, brine: 0, frond: 0, shard: 6 };
    s.europa.parts = { glass: 2 };
    assert.equal(E.startModule(s, 'resonator'), null);
    // Saves keep the caverns, and drop what isn't a seal.
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    store.set('fathomlight.save.v1', JSON.stringify({ ...s, europa: { ...s.europa, caverns: { seals: ['mouth', 's1', 'nope', 's1'], memory: true } } }));
    const loaded = state.loadSave(0, 0).data;
    assert.deepEqual(loaded.europa.caverns, { seals: ['mouth', 's1'], memory: true });
    assert.equal(loaded.europa.stores.shard, 6 - 6);
    delete globalThis.localStorage;
    // An old save (no shards anywhere) loads with none.
    const old = fresh();
    E.arrive(old);
    delete old.europa.stores.shard;
    store.set('fathomlight.save.v1', JSON.stringify(old));
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    assert.equal(state.loadSave(0, 0).data.europa.stores.shard, 0);
    delete globalThis.localStorage;
  }

  // The animals' loop (Colin, Nov 29, 2026): animals make products, products grow the gear onward.
  {
    const s = fresh();
    E.arrive(s);
    s.europa.built.push('tank');
    const t = E.coldTankOf(s);
    const now = s.playSeconds;
    // Two grown, content moths (fed, cold and with company) make rime and frost scales.
    t.creatures = [1, 2].map((id) => ({ id, species: 'moth', born: 0, grown: true, lastMake: 0, growth: 1, make: 0 }));
    t.fedAt = t.chillAt = t.lastTick = now;
    s.playSeconds = now + E.PRODUCT_EVERY + 1;
    E.tickColdTank(s, () => 0.99);
    assert.equal(t.trayP.scale, 2, 'Each moth made a frost scale');
    assert.ok(E.takeTray(s) >= 2);
    assert.equal(s.europa.products.scale, 2, 'The tray’s products go to the hab’s shelf');
    // Glasshorns make horn lenses, krill make oil; bellwings only shards (their product).
    assert.equal(E.TANK_PRODUCT.glasshorn, 'lens');
    assert.equal(E.TANK_PRODUCT.krill, 'oil');
    assert.equal(E.TANK_PRODUCT.bellwing, undefined);
    // The glow gland is grown round two horn lenses.
    const r = E.rayOf(s);
    r.learned.push('gland');
    s.europa.stores = { rime: 9, brine: 9, frond: 9, shard: 0 };
    assert.match(E.startGear(s, 'gland'), /horn lens/);
    // Krill oil grows the calf a quarter of the way at once.
    s.europa.built.push('pen');
    r.calf = { stage: 'calf', growth: 0.2, lastTick: s.playSeconds };
    assert.match(E.feedCalfOil(s), /krill/);
    s.europa.products.oil = 1;
    assert.equal(E.feedCalfOil(s), null);
    assert.ok(Math.abs(r.calf.growth - 0.45) < 1e-9);
    // The warm tank: vent snails and hearth eels can't be caught without it.
    const snail = E.YOUNG_SPOTS.find((y) => y.species === 'snail');
    const eel = E.YOUNG_SPOTS.find((y) => y.species === 'eel');
    assert.match(E.catchYoung(s, snail), /warm tank/);
    s.europa.built.push('warmtank');
    assert.equal(E.catchYoung(s, snail), null);
    assert.equal(E.releaseToTank(s), 'snail', 'Into the warm tank, not the cold one');
    assert.equal(E.coldTankOf(s).creatures.length, 2);
    assert.equal(E.catchYoung(s, eel), null);
    assert.equal(E.releaseToTank(s), 'eel');
    const w = E.warmTankOf(s);
    assert.equal(w.creatures.length, 2);
    // Kept warm, they grow up and make pearls and cores; left cold, they make nothing.
    for (const c of w.creatures) {
      c.growth = 1;
      c.grown = true;
    }
    w.fedAt = w.lastTick = s.playSeconds;
    s.playSeconds += E.WARM_MAKE + 1;
    const made = E.tickWarmTank(s).made;
    assert.deepEqual(made.sort(), ['core', 'pearl']);
    const cores0 = E.kinOf(s).cores;
    assert.equal(E.takeWarmTray(s), 2);
    assert.equal(s.europa.products.pearl, 1);
    assert.equal(E.kinOf(s).cores, cores0 + 1);
    s.playSeconds += E.WARM_LASTS * 2;
    w.tray = { pearl: 0, core: 0 };
    E.tickWarmTank(s);
    const before = w.tray.pearl + w.tray.core;
    s.playSeconds += E.WARM_MAKE * 2;
    E.tickWarmTank(s);
    assert.equal(w.tray.pearl + w.tray.core, before, 'A cold warm tank makes nothing');
    // Heat plating: three pearls and a kindling core; it's the way past the great plume.
    r.learned.push('plating');
    r.growing = undefined;
    s.europa.products.pearl = 3;
    E.kinOf(s).cores = 0;
    assert.match(E.startGear(s, 'plating'), /kindling core/);
    E.kinOf(s).cores = 1;
    assert.equal(E.startGear(s, 'plating'), null);
    assert.equal(s.europa.products.pearl, 0);
    assert.ok(E.GLYPHS.some((g) => g.gear === 'plating'), 'Plating is learned from a glyph');
    const great = T.PLUMES.find((p) => p.great);
    const oldest = E.GLYPHS.find((g) => g.id === 'plumes');
    assert.ok(great && oldest.x > great.x, 'The oldest glyph lies past the great plume');
    // Saves keep it all.
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    s.europa.jar = 'eel';
    store.set('fathomlight.save.v1', JSON.stringify(s));
    const loaded = state.loadSave(0, 0).data;
    assert.equal(loaded.europa.warmTank.creatures.length, 2);
    assert.equal(loaded.europa.jar, 'eel');
    assert.deepEqual(loaded.europa.products, s.europa.products);
    assert.ok(loaded.europa.ray.gear.length >= 0 && loaded.europa.ray.growing?.id === 'plating');
    delete globalThis.localStorage;
  }

  // Phase 6 (Nov 29, 2026): the supply line both ways.
  {
    const s = fresh();
    E.arrive(s);
    s.europa.stores = { rime: 10, brine: 10, frond: 10, shard: 8 };
    s.europa.parts = { glass: 4, weave: 5, salt: 3 };
    s.europa.products = { scale: 3, lens: 0, oil: 0, pearl: 0 };
    // Send Europa's goods home: weighed, taken from the hab, landing in the Petrel works.
    assert.match(E.sendHome(s, {}), /Choose/);
    assert.match(E.sendHome(s, { shard: 30 }), /carries|only/);
    assert.equal(E.sendHome(s, { weave: 4, scale: 2 }), null, '4 kg of weave and 1 kg of scales fit the 10 kg pod');
    assert.equal(s.europa.parts.weave, 1);
    assert.equal(s.europa.products.scale, 1);
    assert.match(E.sendHome(s, { shard: 1 }), /away/, 'One pod');
    s.playSeconds += E.POD_FLIGHT + 1;
    E.tickSupply(s);
    assert.deepEqual(s.europa.home.goods, { weave: 4, scale: 2 });
    // The lining: Europa's goods plus Earth's materials, and more air on both worlds.
    const air0 = state.maxOxygen(s);
    s.stored.fibre = 3;
    s.stored.resin = 0;
    assert.match(E.makeHome(s, 'lining'), /resin/);
    s.stored.resin = 2;
    assert.equal(E.makeHome(s, 'lining'), null);
    assert.equal(state.maxOxygen(s), air0 + E.LINING_AIR);
    assert.match(E.makeHome(s, 'lining'), /Already/);
    // The bag frame: shards and salt bricks, and a bigger bag.
    const bag0 = state.bagLimits(s).max;
    assert.match(E.makeHome(s, 'frame'), /song shards/);
    assert.equal(E.sendHome(s, { shard: 6, salt: 2 }), null);
    s.playSeconds += E.POD_FLIGHT + 1;
    E.tickSupply(s);
    s.stored.brass = 3;
    s.stored.copper = 5;
    assert.equal(E.makeHome(s, 'frame'), null);
    assert.equal(state.bagLimits(s).max, bag0 + E.FRAME_KG);
    // Copper coils: wound on Earth, brought out by the pod, and the pieces they build.
    assert.match(E.sendPod(s, {}, 1), /only 0 copper coils/);
    s.stored.brass = 1;
    assert.equal(E.windCoil(s), null);
    assert.equal(s.stored.copper, 0);
    assert.match(E.windCoil(s), /copper/);
    s.stored.copper = 6;
    s.stored.brass = 2;
    assert.equal(E.windCoil(s), null);
    assert.equal(E.windCoil(s), null);
    assert.equal(s.europa.home.coils, 3);
    assert.ok(!s.europa.learned.includes('warmext'));
    assert.equal(E.sendPod(s, {}, 3), null);
    assert.equal(s.europa.home.coils, 0);
    s.playSeconds += E.POD_FLIGHT + 1;
    E.tickSupply(s);
    assert.equal(s.europa.coils, 3);
    assert.ok(s.europa.learned.includes('warmext') && s.europa.learned.includes('coilworks'), 'The coils come with their drawings');
    // Coil-heated workshops: parts twice as fast.
    s.europa.built.push('kiln');
    assert.equal(E.startModule(s, 'coilworks'), null);
    assert.equal(s.europa.coils, 0);
    E.tickEuropa(s, E.EUROPA_MODULES.coilworks.seconds + 1);
    assert.ok(s.europa.built.includes('coilworks'));
    s.europa.stores.rime = 10;
    s.europa.prodTick = s.playSeconds;
    assert.equal(E.queuePart(s, 'glass', 1), null);
    s.playSeconds += E.EUROPA_PART.glass.seconds / 2 + 1;
    assert.deepEqual(E.tickProduction(s).made, ['glass'], 'Half the time with the coils');
    // The warm tank extension needs coils too; built, the warm tank holds 8.
    s.europa.built.push('warmtank');
    s.europa.learned.push('warmtank');
    assert.match(E.startModule(s, 'warmext'), /copper coils/);
    s.europa.coils = 2;
    assert.equal(E.startModule(s, 'warmext'), null);
    E.tickEuropa(s, E.EUROPA_MODULES.warmext.seconds + 1);
    assert.equal(E.warmSize(s), 8);
    // Saves keep it all, including a pod in flight with goods or coils.
    s.europa.home.coils = 1;
    assert.equal(E.sendHome(s, { rime: 1 }), null);
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    store.set('fathomlight.save.v1', JSON.stringify(s));
    const loaded = state.loadSave(0, 0).data;
    assert.deepEqual(loaded.europa.home.made.sort(), ['frame', 'lining']);
    assert.equal(loaded.europa.home.coils, 1);
    assert.deepEqual(loaded.europa.supply.pod.home, { rime: 1 });
    assert.ok(loaded.europa.built.includes('warmext') && loaded.europa.built.includes('coilworks'));
    delete globalThis.localStorage;
  }

  // Phase 7 (Nov 29, 2026): Europa's ending: the kin ask, the song crystal, the great plume, the Choir answers.
  {
    const s = fresh();
    E.arrive(s);
    assert.equal(E.kinCanAsk(s), false, 'Not before the oldest glyph');
    s.europa.scans.push('glyph_plumes');
    assert.equal(E.kinCanAsk(s), true);
    assert.equal(E.kinAsk(s), true);
    assert.ok(s.europa.learned.includes('songcrystal'), 'The core draws the song crystal');
    assert.equal(E.kinAsk(s), false, 'They ask once');
    assert.match(E.linneaEuropa(s).join(' '), /carry their song/);
    // The big build: stores, parts, something from every creature, and Earth's coils.
    s.europa.built.push('kiln', 'loom', 'saltpan');
    s.europa.stores = { rime: 10, brine: 10, frond: 10, shard: 10 };
    s.europa.parts = { glass: 5, weave: 5, salt: 5 };
    s.europa.coils = 3;
    s.europa.products = { scale: 2, lens: 2, oil: 2, pearl: 1 };
    assert.ok(E.startModule(s, 'songcrystal'), 'It needs a pearl from every creature');
    s.europa.products.pearl = 2;
    s.europa.coils = 2;
    assert.ok(E.startModule(s, 'songcrystal'), 'And three copper coils');
    s.europa.coils = 3;
    assert.equal(E.startModule(s, 'songcrystal'), null);
    assert.deepEqual(s.europa.products, { scale: 0, lens: 0, oil: 0, pearl: 0 });
    assert.equal(s.europa.coils, 0);
    E.tickEuropa(s, E.EUROPA_MODULES.songcrystal.seconds + 1);
    assert.ok(s.europa.built.includes('songcrystal'));
    // Only the plated ray can carry it into the great plume.
    assert.match(E.sendSong(s), /ray/);
    s.europa.ray = { trust: 5, x: 0, y: 0, riding: true, learned: [], gear: ['bladder'] };
    assert.match(E.sendSong(s), /plating/);
    s.europa.ray.gear.push('plating');
    assert.equal(E.choirAnswers(s), false, 'The Choir can’t answer a song not sent');
    assert.equal(E.sendSong(s), null);
    assert.match(E.sendSong(s), /already/);
    assert.match(E.linneaEuropa(s).join(' '), /Choir/);
    // The Choir answers once, and saves keep the ending.
    assert.equal(E.choirAnswers(s), true);
    assert.equal(E.choirAnswers(s), false);
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    store.set('fathomlight.save.v1', JSON.stringify({ ...s, europa: { ...s.europa, finale: { ...s.europa.finale, bogus: 3 } } }));
    const loaded = state.loadSave(0, 0).data;
    assert.deepEqual(loaded.europa.finale, { asked: true, sent: true, answered: true });
    assert.ok(loaded.europa.built.includes('songcrystal'));
    delete globalThis.localStorage;
  }

  // Linnea always has something to say.
  {
    const s = fresh();
    E.arrive(s);
    assert.equal(E.linneaEuropa(s).length, 2);
  }

  // ---- Late-game automation (Nov 30, 2026): the tank extension tends the tank; standing pod orders ----
  {
    const s = fresh();
    const e = E.europaOf(s);
    const t = E.coldTankOf(s);
    t.creatures.push({ id: 1, species: 'moth', born: 0, lastMake: 0 });
    e.stores.frond = 5;
    e.stores.rime = 5;
    s.playSeconds = E.FEED_LASTS * 0.9;
    t.fedAt = 0;
    t.chillAt = s.playSeconds - E.CHILL_LASTS * 0.8;
    assert.deepEqual(E.autoTendTank(s), { fed: false, chilled: false }, 'No extension, no tending');
    e.built.push('bigtank');
    assert.deepEqual(E.autoTendTank(s), { fed: true, chilled: true }, 'The extension feeds and chills when low');
    assert.equal(e.stores.frond, 4);
    assert.equal(e.stores.rime, 4);
    assert.deepEqual(E.autoTendTank(s), { fed: false, chilled: false }, 'Not again while topped up');
    // Standing orders: only at the biggest pod; sent again when the pod lands, while Earth has it.
    const sp = E.supplyOf(s);
    s.stored.copper = 10;
    assert.equal(E.canStand(s), false);
    sp.level = E.SUPPLY_LEVELS.length;
    assert.equal(E.canStand(s), true);
    assert.equal(E.sendPod(s, { copper: 3 }), null);
    sp.standing = { copper: 3 };
    s.playSeconds = sp.pod.arriveAt;
    E.tickSupply(s);
    assert.ok(sp.pod && sp.pod.items.copper === 3, 'The standing order goes out again');
    assert.equal(s.stored.copper, 4);
    s.playSeconds = sp.pod.arriveAt;
    E.tickSupply(s);
    s.playSeconds = sp.pod.arriveAt;
    E.tickSupply(s);
    assert.equal(sp.pod, undefined, 'It stops when Earth runs out');
    assert.equal(sp.cargo.copper, 9);
  }

  // Each room opens its own controls (Dec 2026): in every save state, every control that applies is
  // in exactly one view, and a station in the base opens that view. The hab console is the fallback.
  {
    const Rm = await server.ssrLoadModule('/src/game/europaRooms.ts');
    const L = await server.ssrLoadModule('/src/interior/europaBaseLevel.ts');
    const VIEWS = ['hab', 'linnea', 'workshop', 'greenhouse', 'tankroom', 'moonpool'];
    const SPOT = { workshop: [7, 0], greenhouse: [7, 1], tankroom: [3, 0], moonpool: [4, 2] };
    // The hooks' hull needs a canvas, so lay out the stations on a bare object (plan() is all they need).
    const stationsOf = (s, ctx) => {
      const hooks = Object.create(L.EuropaBaseHooks.prototype);
      hooks.ctx = ctx;
      hooks.stations = [];
      hooks.level = L.buildEuropaLevel(s);
      for (const r of hooks.level.rooms) hooks.plan(r);
      return hooks;
    };
    const FITTINGS = Object.keys(E.EUROPA_MODULES);
    const ROOM_FITS = { workshop: ['kiln', 'loom', 'press', 'coilworks'], greenhouse: ['garden', 'crib', 'pan'], tankroom: ['tank', 'bigtank'], moonpool: ['pen', 'warmtank', 'warmext'] };
    const make = ({ rooms = [], welding = [], learned = [], built = [], ray = false, kin = false }) => {
      const s = fresh();
      E.arrive(s);
      const e = E.europaOf(s);
      e.learned = [...learned, ...built];
      e.built = [...built];
      let id = 1;
      for (const k of rooms) E.baseOf(s).pieces.push({ id: id++, kind: k, gx: SPOT[k][0], gy: SPOT[k][1] });
      for (const k of welding) E.baseOf(s).pieces.push({ id: id++, kind: k, gx: SPOT[k][0], gy: SPOT[k][1], progress: 0.4 });
      if (ray) {
        const r = E.rayOf(s);
        r.trust = E.RAY_TRUST;
        r.learned = ['saddle', 'bladder'];
        r.gear = ['saddle'];
      }
      if (kin) E.kinOf(s).met = true;
      return s;
    };
    const states = {
      'fresh arrival': make({}),
      'nothing learned, every room built': make({ rooms: Object.keys(SPOT) }),
      'ray trusted, no rooms': make({ ray: true }),
      'ray trusted, moon pool built': make({ ray: true, rooms: ['moonpool'] }),
      'ray trusted, moon pool only welding': make({ ray: true, welding: ['moonpool'] }),
      'everything learned, no rooms': make({ learned: FITTINGS, ray: true, kin: true }),
      'old save: fittings built, no rooms': make({ built: FITTINGS, ray: true, kin: true }),
      'everything built': make({ rooms: Object.keys(SPOT), built: FITTINGS, ray: true, kin: true }),
    };
    states['everything built, rooms half-welded'] = make({ built: FITTINGS, ray: true, kin: true, welding: Object.keys(SPOT) });
    for (const room of Object.keys(SPOT)) {
      states[`${room} alone, its fittings learned`] = make({ rooms: [room], learned: [...ROOM_FITS[room], 'still', 'beacon'], ray: true });
      states[`${room} alone, its fittings built`] = make({ rooms: [room], built: ROOM_FITS[room], ray: true });
      states[`${room} alone, fittings built elsewhere`] = make({ rooms: [room], built: FITTINGS.filter((f) => !ROOM_FITS[room].includes(f)), learned: ROOM_FITS[room], ray: true });
    }
    states['tank built in the tank room, extension learned'] = make({ rooms: ['tankroom'], built: ['tank'], learned: ['bigtank'] });
    states['moon pool built, pen learned, warm tank built'] = make({ rooms: ['moonpool'], built: ['warmtank'], learned: ['pen'] });

    for (const [name, s] of Object.entries(states)) {
      const e = s.europa;
      const say = (m) => `${name}: ${m}`;
      // Walk the stations the base really has, and see which views they open.
      const opened = new Set();
      const ctx = { save: () => s, art: () => undefined, openPanel: (v) => opened.add(v), openTank: () => opened.add('tankview'), exit: () => {} };
      const hooks = stationsOf(s, ctx);
      for (const st of hooks.stations) {
        const a = st.act();
        if (a && typeof a === 'object') a.done();
        else assert.equal(typeof a, 'string', say('a station says something or opens something'));
      }
      assert.ok(opened.has('hab') && opened.has('linnea'), say('the hab console and Linnea are always there'));
      const content = Object.fromEntries(VIEWS.map((v) => [v, Rm.europaViewContent(s, v)]));
      for (const v of VIEWS) {
        const c = content[v];
        if (opened.has(v)) assert.ok(c.sections.length > 0, say(`${v} is not empty`));
        else assert.equal(c.sections.length, 0, say(`${v} shows nothing when no station opens it`));
        if (!['hab', 'linnea'].includes(v)) assert.equal(c.sections.length > 0, opened.has(v), say(`${v}: a station opens it exactly when it has something`));
      }
      // Where each section is.
      const where = (sec) => VIEWS.filter((v) => content[v].sections.includes(sec));
      const once = (sec, want, why) => assert.deepEqual(where(sec), want ? [want] : [], say(`${sec} ${why}`));
      const hasRoom = (k) => (e.base?.pieces ?? []).some((p) => p.kind === k && p.progress === undefined);
      const roomOrHab = (k) => (hasRoom(k) ? k : 'hab');
      for (const sec of ['stores', 'base', 'supply', 'flyhome']) once(sec, 'hab', 'is at the hab console');
      once('linnea', 'linnea', 'is Linnea');
      once('wish', e.built.includes('tank') ? 'linnea' : null, 'is Linnea’s, once there is a tank');
      once('kin', e.kin?.met ? 'hab' : null, 'is at the hab console');
      once('beacon', e.built.includes('beacon') ? 'hab' : null, 'is at the hab console');
      once('makes', EUROPA_PARTS_BUILT(e) ? roomOrHab('workshop') : null, 'is in the workshop, or the hab without one');
      once('tank', e.built.includes('tank') ? roomOrHab('tankroom') : null, 'is in the tank room, or the hab without one');
      once('pen', e.built.includes('pen') ? roomOrHab('moonpool') : null, 'is in the moon pool, or the hab without one');
      once('warm', e.built.includes('warmtank') ? roomOrHab('moonpool') : null, 'is in the moon pool, or the hab without one');
      once('ray', e.ray?.trust > 0 ? roomOrHab('moonpool') : null, 'gear is in the moon pool, or the hab until there is one');
      // Every fitting: its card, its line at the hab, or its place in the built list.
      for (const f of FITTINGS) {
        const cards = VIEWS.filter((v) => content[v].cards.includes(f));
        const listed = VIEWS.filter((v) => content[v].built.includes(f));
        const home = Rm.homeRoomOf(f);
        const view = home && hasRoom(home) ? home : 'hab';
        if (e.built.includes(f)) {
          assert.deepEqual(cards, [], say(`${f} is built, so no card`));
          assert.deepEqual(listed, f === 'tank' || f === 'pen' ? [] : [view], say(`${f} is listed where its controls are`));
        } else if (e.learned.includes(f)) {
          assert.deepEqual(cards, [view], say(`${f} has its build card in ${view}`));
          assert.equal(content.hab.pointers.includes(f), view !== 'hab', say(`${f} has a line at the hab only when its card is in a room`));
        } else assert.ok(!cards.length && !listed.length && !content.hab.pointers.includes(f), say(`${f} is not learned: nowhere`));
      }
      assert.ok(content.hab.sections.includes('cards') === (content.hab.cards.length > 0 || !e.learned.length), say('the hab shows the empty-hand line only with nothing learned'));
    }

    // Spot checks on the cases that matter most.
    const rayEarly = Rm.europaViewContent(states['ray trusted, no rooms'], 'hab');
    assert.ok(rayEarly.sections.includes('ray'), 'The ray gear is at the hab console until a moon pool is built');
    assert.ok(!Rm.europaViewContent(states['ray trusted, moon pool built'], 'hab').sections.includes('ray'), 'then it moves to the moon pool');
    assert.ok(Rm.europaViewContent(states['ray trusted, moon pool built'], 'moonpool').sections.includes('ray'));
    assert.ok(Rm.europaViewContent(states['ray trusted, moon pool only welding'], 'hab').sections.includes('ray'), 'a moon pool still being welded is not a room yet');
    assert.equal(Rm.viewOfFitting(states['everything built'], 'warmext'), 'moonpool');
    assert.equal(Rm.viewOfFitting(states['everything built'], 'coilworks'), 'workshop');
    assert.equal(Rm.viewOfFitting(states['everything built'], 'songcrystal'), 'hab');
    assert.equal(Rm.viewOfFitting(states['old save: fittings built, no rooms'], 'kiln'), 'hab');
    assert.match(Rm.whereToBuild(states['fresh arrival'], 'kiln'), /place one at the hab/);
    assert.equal(Rm.whereToBuild(states['everything built'], 'kiln'), 'in the workshop');
    assert.equal(Rm.whereToBuild(states['fresh arrival'], 'still'), 'at the hab’s console');

    // An empty bay for a learned fitting opens its room's controls, to build it there.
    {
      const s = make({ rooms: ['greenhouse'], learned: ['garden'] });
      const opened = [];
      const hooks = stationsOf(s, { save: () => s, art: () => undefined, openPanel: (v) => opened.push(v), openTank: () => {}, exit: () => {} });
      const acts = hooks.stations.map((st) => st.act()).filter((a) => a && typeof a === 'object' && /Room for the frond garden/.test(a.label));
      assert.equal(acts.length, 1);
      assert.match(acts[0].label, /build it here/);
      acts[0].done();
      assert.deepEqual(opened, ['greenhouse']);
    }
  }
}

/** Is a workshop built (so there are parts to make)? */
function EUROPA_PARTS_BUILT(e) {
  return ['kiln', 'loom', 'press'].some((m) => e.built.includes(m));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { middlewareMode: true, watch: null }, appType: 'custom' });
  try {
    await runEuropaChecks(server);
    console.log('Europa checks passed.');
  } finally {
    await server.close();
  }
}
